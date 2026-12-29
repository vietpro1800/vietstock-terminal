// Ba công cụ đọc kết quả tính sẵn cả thị trường (bảng daily_scan do supabase/functions/vst-daily ghi một lần sau mỗi phiên): loc_ma, diem_mua, mau_hinh.
// Lọc mã chạy bằng chính js/scan.js của web trên chỉ số đã lưu; điểm mua và mẫu hình đã tính xong lúc ghi. Chỉ đọc phiên đã có phần 'xong'. Kiểm thử: node tests/mcp-scan.test.js
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, M = VST.mcp, K = M.kit, rnd = K.rnd, bad = K.bad, str = K.str;
  const SRC = 'Tính sẵn sau giờ đóng cửa bằng chính bộ máy của web ThảoChi Stock, giá VNDirect đã điều chỉnh cổ tức và chia tách';
  const SAN = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' }, EARN = { acc: 'tăng, nhanh hơn quý trước', up: 'tăng, chậm hơn quý trước', turn: 'từ lỗ thành lãi', dip: 'giảm dưới 20%', drop: 'giảm trên 20%', loss: 'lỗ' };
  const norm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim(); };
  const int = function (d, max) { return { type: 'integer', minimum: 1, maximum: max, description: d }; };
  function rest(q) { if (!M.host || !M.host.rest) throw bad('Công cụ này đọc kho dữ liệu của web nên chỉ chạy trên máy chủ.'); return M.host.rest('daily_scan?select=' + q); }

  // Phiên cần đọc: phiên đã đủ mới nhất, hoặc đúng ngày được hỏi. → { day, at, sum, days }
  function session(ngay) {
    let d = null; if (ngay != null && ngay !== '') { d = K.day10(ngay); if (!d) throw bad('Ngày ghi dạng 2026-12-28.'); }
    return K.memo('scan-days', 5 * K.MIN, function () { return rest('day,at,body&part=eq.xong&order=day.desc&limit=40'); }).then(function (l) {
      if (!l.length) throw bad('Chưa có phiên nào được tính sẵn.');
      const x = d ? l.find(function (r) { return r.day === d; }) : l[0]; if (!x) throw bad('Không có kết quả tính sẵn cho ngày ' + d + '. Các phiên đang có: ' + l.map(function (r) { return r.day; }).join(', ') + '.');
      return { day: x.day, at: x.at, sum: JSON.parse(x.body) };
    });
  }
  const parts = function (s, like) { return K.memo('scan ' + s.day + ' ' + s.at + ' ' + like, 6 * K.HOUR, function () { return rest('part,body&day=eq.' + s.day + '&part=' + like).then(function (l) { return l.map(function (r) { return { part: r.part, o: JSON.parse(r.body) }; }); }); }); };
  const quant = function (s) { return parts(s, 'eq.quant').then(function (l) { if (!l.length) throw new Error('thiếu phần Quant'); return l[0].o; }); };
  function head(s, now) {
    const t = K.vnNow(now), old = t.min >= 17 * 60 + 30 ? t.date : null, vn = new Date(Date.parse(s.at) + 7 * K.HOUR).toISOString();
    return { phien: s.day, tinh_luc: vn.slice(0, 10) + ' ' + vn.slice(11, 16), moi_nhat: old && s.day < old && new Date(old + 'T00:00:00Z').getUTCDay() % 6 ? 'Phiên hôm nay chưa có (ngày nghỉ hoặc chưa tính xong).' : undefined };
  }
  const info = function (s) { return VST.universe.info[s] || {}; }, dong = function (v) { return v == null ? null : rnd(v * 1000, 0); };

  // ---------- 1. Lọc mã ----------
  // Bảng chỉ số cả thị trường → dòng đúng dạng js/scan.js cần (m), ghép điểm từ phần Quant như markEdge của js/scan-page.js.
  function table(s) {
    return K.memo('scan-table ' + s.day + ' ' + s.at, 6 * K.HOUR, function () {
      return Promise.all([parts(s, 'like.c*'), quant(s)]).then(function (got) {
        const rows = [], miss = [], edge = {}; got[1].rows.forEach(function (r) { edge[r[0]] = r; });
        if (got[0].length < s.sum.c) throw new Error('thiếu phần lọc mã');
        got[0].forEach(function (p) {
          const f = p.o.f; p.o.x.forEach(function (x) { miss.push(x); });
          p.o.r.forEach(function (r) {
            const v = {}; f.forEach(function (k, i) { v[k] = r[i + 1]; }); const e = edge[r[0]], u = info(r[0]);
            rows.push({ symbol: r[0], exchange: u.exchange, sector: u.sector || '', m: Object.assign(v, { chg: { 5: v.c5, 20: v.c20, 60: v.c60, 120: v.c120 }, ma: { 20: v.ma20, 50: v.ma50, 200: v.ma200 }, prevHigh: { 20: v.ph20, 50: v.ph50 }, edge: e ? e[1] : null, edgeKind: e ? e[2] : null, edgeLate: !!e && !!e[4], edgeNext: !!v.edgeNext }) });
          });
        });
        return { rows: rows, miss: miss };
      });
    });
  }
  const SORT = { gtgd: ['value20', 'GTGD trung bình 20 phiên'], diem: ['edge', 'điểm Mạnh mà êm'], tang: ['chg1', '% thay đổi phiên'], giam: ['chg1', '% thay đổi phiên, giảm mạnh trước', 1], tang_20_phien: ['c20', '% 20 phiên'], rsi_thap: ['rsi', 'RSI, thấp trước', 1], rsi_cao: ['rsi', 'RSI, cao trước'], khoi_luong: ['volRatio', 'khối lượng so với trung bình 20 phiên'], gan_dinh: ['fromHigh52', 'gần đỉnh 52 tuần'], pe_thap: ['pe', 'P/E, thấp trước', 1] };
  const VN = function (c) { return c.id + ' (' + c.label + (c.params.length ? ': ' + c.params.map(function (p) { return p.key + (p.options ? ' = ' + p.options.map(function (o) { return o[0]; }).join(' | ') : ''); }).join(', ') : '') + ')'; };
  // Đọc mau_loc + tieu_chi vào f (dùng chung với world.js). → các tiêu chí tự ghép
  function readFilters(a, f, world) {
    const S = VST.scan;
    if (a.mau_loc) { const p = S.PRESETS.find(function (x) { return x.id === a.mau_loc; }); if (!p) throw bad('Không có mẫu lọc "' + String(a.mau_loc).slice(0, 30) + '". Các mẫu: ' + S.PRESETS.map(function (x) { return x.id; }).join(', ') + '.'); Object.assign(f, p.filters); }
    const own = a.tieu_chi && typeof a.tieu_chi === 'object' && !Array.isArray(a.tieu_chi) ? a.tieu_chi : {};
    Object.keys(own).forEach(function (id) {
      const c = S.criterion(id); if (!c) throw bad('Không có tiêu chí "' + id.slice(0, 30) + '". Các tiêu chí: ' + S.CRITERIA.map(function (x) { return x.id; }).join(', ') + '.');
      const v = own[id] && typeof own[id] === 'object' ? own[id] : {}, k = Object.keys(v).find(function (y) { return !c.params.some(function (p) { return p.key === y; }); }); if (k) throw bad('Tiêu chí ' + VN(c) + ' không có tham số "' + k.slice(0, 20) + '".');
      c.params.forEach(function (p) { if (p.options && v[p.key] != null && !p.options.some(function (o) { return o[0] === String(v[p.key]); })) throw bad('Giá trị "' + String(v[p.key]).slice(0, 20) + '" không dùng được. ' + VN(c)); }); f[id] = v;
    });
    if (world) Object.keys(f).forEach(function (id) { const c = S.criterion(id); if (c.only === 'vn') throw bad('Tiêu chí ' + id + ' chỉ có ở chứng khoán Việt Nam.'); });
    return own;
  }
  const readable = function (f) { const S = VST.scan; return Object.keys(f).map(function (id) { const c = S.criterion(id), v = S.normalize(id, f[id]); return c.label + (c.params.length ? ': ' + c.params.map(function (p) { const o = p.options && p.options.find(function (y) { return y[0] === v[p.key]; }); return p.label + ' ' + (o ? o[1] : v[p.key] == null ? 'không đặt' : v[p.key]); }).join(', ') : ''); }); };
  async function scan(a, now) {
    const S = VST.scan, s = await session(a.ngay), t = await table(s), miss = [], f = {};
    const own = readFilters(a, f);
    let l = t.rows;
    if (a.san) { const x = norm(a.san); if (!SAN[x]) throw bad('Sàn là HOSE, HNX hoặc UPCoM.'); l = l.filter(function (r) { return r.exchange === x; }); }
    if (a.nganh) { const q = norm(a.nganh); l = l.filter(function (r) { return norm(r.sector).indexOf(q) >= 0; }); if (!l.length) throw bad('Không có ngành "' + String(a.nganh).slice(0, 30) + '". Các ngành: ' + Array.from(new Set(t.rows.map(function (r) { return r.sector; }).filter(Boolean))).sort().join(', ') + '.'); }
    if (a.ma) { const w = K.symbols(a.ma); l = l.filter(function (r) { return w.indexOf(r.symbol) >= 0; }); w.forEach(function (x) { if (!l.some(function (r) { return r.symbol === x; })) miss.push(x + ': không có trong bảng của phiên này'); }); }
    if (!a.ma && !Object.keys(f).length && a.gtgd_tu == null) f.liquidity = { min: 5 };
    if (a.gtgd_tu != null) f.liquidity = { min: +a.gtgd_tu };
    const so = SORT[a.sap_xep || (f.edge || f.buyPoint ? 'diem' : 'gtgd')]; if (!so) throw bad('sap_xep là một trong: ' + Object.keys(SORT).join(', ') + '.');
    const hit = S.run(l, f, 0), val = function (r) { const v = r.m[so[0]]; return v == null || (so[0] === 'pe' && v <= 0) ? null : v; };
    hit.sort(function (x, y) { const p = val(x), q = val(y); return (p == null ? 1 : 0) - (q == null ? 1 : 0) || (so[2] ? p - q : q - p) || (x.symbol < y.symbol ? -1 : 1); });
    const n = K.count(a.so_dong, 20, 60), kinds = (await quant(s)).kinds;
    const dieu_kien = readable(f);
    if (!a.ma && t.miss.length) miss.push(t.miss.length + ' mã không đủ giá để tính (mới niêm yết hoặc ngừng giao dịch), ví dụ ' + t.miss.slice(0, 10).join(', '));
    const fact = a.mau_loc && !Object.keys(own).length ? S.fact('p:' + a.mau_loc) : null;
    return Object.assign(head(s, now), { dieu_kien: dieu_kien, xep_theo: so[1], da_xet: l.length, so_ma_dat: hit.length, do_tren_qua_khu: fact ? fact.text : undefined,
      ma: hit.slice(0, n).map(function (r) { const m = r.m; return { ma: r.symbol, san: SAN[r.exchange] || null, nganh: r.sector || null, gia_dong: dong(m.price), thay_doi_pct: rnd(m.chg1), pct_5_phien: rnd(m.c5, 1), pct_20_phien: rnd(m.c20, 1), pct_60_phien: rnd(m.c60, 1), gtgd_tb20_ty: rnd(m.value20, 1), kl_so_tb20_lan: rnd(m.volRatio), rsi14: rnd(m.rsi, 1), so_ma20_pct: K.chg(m.price, m.ma20), so_ma50_pct: K.chg(m.price, m.ma50), so_ma200_pct: K.chg(m.price, m.ma200), macd_tren_tin_hieu: m.macd == null || m.signal == null ? null : m.macd > m.signal, cach_dinh_52_tuan_pct: rnd(m.fromHigh52, 1),
        diem_manh_ma_em: m.edge, trang_thai_quant: m.edgeKind && kinds[m.edgeKind] ? kinds[m.edgeKind].ten : null, lai_quy: m.earn ? EARN[m.earn] + (m.earnG != null ? ' (' + (m.earnG > 0 ? '+' : '') + rnd(m.earnG * 100, 0) + '% so cùng kỳ)' : '') : null, pe: rnd(m.pe, 1) }; }),
      thieu: miss, luu_y: ['Điểm Mạnh mà êm chỉ có ở mã từ khoảng 5 tỷ đồng mỗi phiên và có ít nhất 121 phiên giá.', 'Đây là kết quả lọc theo số đã chốt của phiên, không phải khuyến nghị mua bán.'], nguon: SRC + '; bộ lọc: ' + 'trang Lọc mã' });
  }

  // ---------- 2. Điểm mua Quant ----------
  async function buy(a, now) {
    const s = await session(a.ngay), q = await quant(s), miss = [], name = function (k) { return k && q.kinds[k] ? q.kinds[k].ten : null; }, ngay = function (r) { return { gia_dong: dong(r.g), thay_doi_pct: r.tg }; };
    const measured = function (d) { return d ? 'sau 10 phiên hơn mức chung ' + d[0] + '% (2014–2021), ' + d[1] + '% (từ 2022), chưa trừ phí; hơn ở ' + d[2] + '/13 năm' : undefined; };
    const row = function (r) {
      const x = r.st; return Object.assign({ ma: r.s, nganh: info(r.s).sector || null, loai: name(r.k), diem: r.d, uu_tien: r.k === 'cheap' ? 'đang thử' : r.sau ? 'để sau' : r.hang >= 2 ? 'xếp sau vì lãi quý hoặc P/E' : 'xem trước', kl_so_tb20_lan: r.kl, ly_do: r.ly, vi_sao_uu_tien: r.vi.length ? r.vi : undefined, lai_quy: r.lai, dinh_gia: r.pe, sat_tran: r.tran ? true : undefined }, ngay(r),
        x ? { lan_bao: x[3] === 'first' ? 'báo lần đầu trong 20 phiên' : 'đã báo từ trước' + (x[2] != null ? ', từ điểm mua đầu đến nay ' + (x[2] > 0 ? '+' : '') + x[2] + '%' : '') } : {});
    };
    const out = Object.assign(head(s, now), { ro_da_cham: q.scanned });
    if (a.ma) {
      const w = K.symbols(a.ma), at = {}; q.rows.forEach(function (r) { at[r[0]] = r; });
      out.ma = w.map(function (x) {
        const r = at[x], b = q.buy.concat(q.watch, q.chase).find(function (y) { return y.s === x; }); if (!r) { miss.push(x + ': không có điểm (dưới 5 tỷ đồng mỗi phiên, ít hơn 121 phiên giá, hoặc không giao dịch)'); return null; }
        const o = { ma: x, diem: r[1], trang_thai: name(r[2]) || 'không có điểm mua', diem_tung_phan: {} }; q.parts.forEach(function (p, i) { o.diem_tung_phan[p] = r[5 + i]; }); if (b) Object.assign(o, row(b));
        const l = q.mai.filter(function (g) { return g.ma.some(function (y) { return y.s === x; }); }).map(function (g) { return g.ten; }); if (l.length) o.tieu_chi_ngay_mai = l; return o;
      }).filter(Boolean);
    } else {
      const n = K.count(a.so_dong, 10, 30), show = a.nhom || 'tat_ca'; if (['tat_ca', 'hom_nay', 'ngay_mai', 'so_diem_mua'].indexOf(show) < 0) throw bad('nhom là tat_ca, hom_nay, ngay_mai hoặc so_diem_mua.');
      if (show === 'so_diem_mua') return Object.assign(head(s, now), { so_diem_mua: await K.scoreLedger(a.ngay), thieu: [], luu_y: ['Thống kê trên giá quá khứ, chưa phải kết quả giao dịch thật.'], nguon: SRC });
      if (show !== 'ngay_mai') Object.assign(out, { so_diem_mua: q.buyTotal, diem_mua: q.buy.slice(0, n).map(row), cho_vuot_dinh: { tong: q.watchTotal, ma: q.watch.slice(0, 5).map(function (r) { return Object.assign({ ma: r.s, loai: name(r.k), diem: r.d }, ngay(r)); }) }, dung_duoi: { tong: q.chaseTotal, ma: q.chase.slice(0, 8).map(function (r) { return r.s; }) } });
      if (show !== 'hom_nay') out.mua_gi_ngay_mai = q.mai.map(function (g) { return { tieu_chi: g.ten, cach_loc: g.mo_ta, do_tren_qua_khu: measured(g.do), so_ma: g.tong, ma: g.ma.slice(0, n).map(function (r) { return Object.assign({ ma: r.s, diem: r.d }, ngay(r), { ly_do: r.ly }); }) }; });
      const used = {}; q.buy.concat(q.watch).forEach(function (r) { used[r.k] = 1; }); out.giai_thich = {}; Object.keys(used).forEach(function (k) { if (q.kinds[k]) out.giai_thich[q.kinds[k].ten] = { y_nghia: q.kinds[k].mo_ta, do_tren_qua_khu: measured(q.kinds[k].do) }; });
    }
    return Object.assign(out, { luat_ban: 'Bán khi điểm xuống dưới ' + q.sell.diem + ' hoặc lỗ hơn ' + q.sell.lo + '% so với giá vốn.', thieu: miss, luu_y: ['Cùng luật với tab Hôm nay và Mua gì ngày mai của trang Quant; không có vùng mua hay mục tiêu giá.', 'Số đo quá khứ là trung bình của nhiều lệnh, từng mã có thể lỗ.', 'Trang web tính lại lúc mở nên có thể lệch vài điểm nếu nguồn giá sửa số sau giờ đóng cửa.'], nguon: SRC });
  }

  // ---------- 3. Mẫu hình ----------
  const STATE = { forming: 'đang hình thành, chờ phá vỡ', live: 'đã báo, còn hiệu lực', target: 'đã chạm mục tiêu', stop: 'đã chạm mức hỏng' };
  const VERDICT = { edge: 'có lợi thế', weak: 'nghiêng về có', none: 'không rõ', against: 'ngược kỳ vọng', few: 'ít dữ liệu' }, EXIT = { plan: 'theo hình: cắt lỗ, mục tiêu, hết hạn giữ', trail: 'cắt lỗ dời theo đỉnh (3 ATR)', time: 'giữ đủ 20 phiên rồi bán' }, WHY = { target: 'chạm mục tiêu', stop: 'cắt lỗ', trail: 'cắt lỗ dời', time: 'hết hạn giữ' };
  const extra = function (s, k) { return parts(s, 'eq.' + k).then(function (l) { return l.length ? l[0].o : null; }, function () { return null; }); };
  const pc = function (v, d) { return v == null || !isFinite(v) ? null : rnd(v * 100, d == null ? 2 : d); }, day = function (k) { return new Date(k * 86400000).toISOString().slice(0, 10); };
  // Tab "Mẫu nào hiệu quả": thống kê cả thị trường.
  async function patternStats(a, s, now) {
    const X = s.sum, st = await extra(s, 'tkmau'); if (!st) throw bad('Phiên ' + s.day + ' chưa có thống kê mẫu hình (phần này có từ phiên 29/12/2026).');
    const g = {}; X.nhom.forEach(function (y) { g[y[0]] = y[1]; }); const h = K.count(a.giu_phien, 10, 20); if ([5, 10, 20].indexOf(h) < 0) throw bad('giu_phien là 5, 10 hoặc 20.');
    const one = function (q) { return q ? { so_lan: q.n, ty_le_tang_pct: pc(q.up, 0), trung_binh_pct: pc(q.avg), hon_thi_truong_pct: pc(q.ex), t: rnd(q.t, 1) } : null; }, V = { edge: 0, weak: 1, none: 2, against: 3, few: 4 };
    const rows = Object.keys(st.byId).filter(function (id) { return X.mau[id] && (!a.nhom || X.mau[id][1] === a.nhom); }).map(function (id) { const x = st.byId[id], q = x.h[h], v = VST.patterns.verdict(id, x, h), m = X.mau[id]; return { v: v, z: m[2] * (q.t || 0), o: Object.assign({ mau: m[0], nhom: g[m[1]], chieu: m[2] > 0 ? 'tăng' : 'giảm', danh_gia: VERDICT[v] }, one(q), { nua_dau_pct: pc(q.ex1), nua_sau_pct: pc(q.ex2), khi_thi_truong_tot: one(x.rg.up[h]), khi_thi_truong_xau: one(x.rg.dn[h]) }) }; });
    rows.sort(function (x, y) { return V[x.v] - V[y.v] || y.z - x.z; }); const R = st.regime;
    return Object.assign(head(s, now), { tinh_tren: st.symbols + ' mã sôi động, từ ' + day(st.from) + ' đến ' + day(st.to), cach_tinh: 'mua giá mở cửa phiên sau, bán đóng cửa sau ' + h + ' phiên, chưa trừ phí; hơn thị trường = so với trung bình các mã cùng ngày', thi_truong_hien_nay: R.now ? (R.now === 'up' ? 'tốt' : 'xấu') + ': ' + pc(R.share, 0) + '% số mã trên MA50' : null, mua_bat_ky: one(st.base[h]), mau: rows.map(function (r) { return r.o; }),
      so_mau_bao_tang_cung_luc: st.conf.map(function (c, i) { return Object.assign({ so_mau: i < 2 ? String(i + 1) : '3 trở lên' }, one(c[h])); }), thieu: [], luu_y: ['Trang web tính trên khoảng thời gian chọn ở trang (mặc định dài hơn), ở đây khoảng 14 tháng gần nhất nên số có thể lệch.', 'Thử nhiều mẫu thì luôn có vài mẫu đẹp do may.'], nguon: SRC + '; bộ quét: trang Quét mẫu hình' });
  }
  // Tab "Chạy thử": danh mục mua theo mẫu hình, thiết lập mặc định của trang.
  async function patternTrial(a, s, now) {
    const X = s.sum, t = await extra(s, 'thu'); if (!t) throw bad('Phiên ' + s.day + ' chưa có phần chạy thử mẫu hình (phần này có từ phiên 29/12/2026).');
    const nm = function (id) { return X.mau[id] ? X.mau[id][0] : id; };
    return Object.assign(head(s, now), { luat: 'Vốn 1 tỷ đồng, tối đa ' + t.cfg.maxPos + ' mã, giữ tối đa ' + t.cfg.hold + ' phiên, điểm tín hiệu từ ' + t.cfg.minScore + ', GTGD trung bình 20 phiên từ 10 tỷ, phí 0,15% và trượt giá 0,1% mỗi chiều, thuế bán 0,1%, hàng về T+2', so_ma: t.ma,
      bo_luat: t.runs.map(function (r) { const m = r.m; return { mua_khi: r.ten, tu: day(r.tu), tong_lai_pct: pc(m.total, 1), vn_index_pct: pc(m.bench, 1), sut_sau_nhat_pct: pc(m.dd, 1), sharpe: rnd(m.sharpe), so_lenh: m.n, thang_pct: pc(m.winRate, 0), lai_lo_gop: rnd(m.pf), hai_nua_pct: m.halves.map(function (y) { return { danh_muc: pc(y.ret, 1), vn_index: pc(y.bench, 1) }; }), hon_chon_ma_ngau_nhien_pct: pc(r.luck, 0), nam_lenh_tot_nhat_chiem_pct_lai: pc(m.top5, 0),
        cac_cach_ban: r.kieu.map(function (y) { return { ban: EXIT[y.exit], chi_mua_khi_vn_index_tren_ma50: y.trend, tong_lai_pct: pc(y.total, 1), sut_pct: pc(y.dd, 1), so_lenh: y.n }; }), tung_thang_pct: r.thang.map(function (y) { return { thang: y.ym, pct: pc(y.ret, 1) }; }), mau_dang_chon: r.chon ? r.chon.map(nm) : undefined,
        lenh_gan_day: r.lenh.map(function (y) { return { ma: y[0], mau: nm(y[1]), mua: K.dayOf(y[2]), ban: K.dayOf(y[3]), lai_pct: y[4], vi_sao: WHY[y[5]] || y[5] }; }), dang_giu: r.mo.map(function (y) { return { ma: y[0], mau: nm(y[1]), mua: K.dayOf(y[2]), lai_pct: y[3], so_phien: y[4] }; }) }; }),
      thieu: [], luu_y: ['Chỉ khoảng 14 tháng, danh sách mã là các mã sôi động hôm nay nên có thiên lệch.', 'hon_chon_ma_ngau_nhien_pct dưới 80 thì chưa chắc nhờ mẫu hình.'], nguon: SRC + '; trang Quét mẫu hình, tab Chạy thử' });
  }
  async function pattern(a, now) {
    const s = await session(a.ngay), see = K.oneOf(a.xem, ['tin_hieu', 'thong_ke', 'chay_thu'], 'tin_hieu', 'xem'); if (see === 'thong_ke') return patternStats(a, s, now); if (see === 'chay_thu') return patternTrial(a, s, now);
    const X = s.sum, stat = await extra(s, 'tkmau'), list = await parts(s, 'like.m*'), miss = [], n = K.count(a.so_dong, 30, 100), days = K.count(a.so_phien, 3, 10); if (list.length < X.m) throw new Error('thiếu phần mẫu hình');
    let ids = null; if (a.mau) { const q = norm(a.mau); ids = Object.keys(X.mau).filter(function (id) { return norm(id) === q || norm(X.mau[id][0]).indexOf(q) >= 0; }); if (!ids.length) throw bad('Không có mẫu "' + String(a.mau).slice(0, 30) + '". Các mẫu: ' + Object.keys(X.mau).map(function (id) { return X.mau[id][0]; }).join(', ') + '.'); }
    const g = {}; X.nhom.forEach(function (y) { g[y[0]] = y[1]; }); if (a.nhom && !g[a.nhom]) throw bad('nhom là một trong: ' + X.nhom.map(function (y) { return y[0] + ' (' + y[1] + ')'; }).join(', ') + '.');
    if (a.chieu && ['tang', 'giam'].indexOf(a.chieu) < 0) throw bad('chieu là tang hoặc giam.'); if (a.trang_thai && ['dang_hinh_thanh', 'da_bao'].indexOf(a.trang_thai) < 0) throw bad('trang_thai là dang_hinh_thanh hoặc da_bao.');
    const w = a.ma ? K.symbols(a.ma) : null, min = a.gtgd_tu == null ? (w ? 0 : 5) : +a.gtgd_tu, hits = [], dem = {};
    const scale = VST.config.patterns.vn.scale; list.forEach(function (p) { p.o.r.forEach(function (r) {
      if (w ? w.indexOf(r[0]) < 0 : !(r[1] >= min)) return;
      r[2].forEach(function (h) {
        const m = X.mau[h[0]]; if (!m || (ids && ids.indexOf(h[0]) < 0) || (a.nhom && m[1] !== a.nhom) || (a.chieu && (a.chieu === 'tang' ? 1 : -1) !== m[2]) || (a.trang_thai && (a.trang_thai === 'dang_hinh_thanh') !== !!h[1]) || (!h[1] && h[3] >= days)) return;
        dem[m[0]] = (dem[m[0]] || 0) + 1; hits.push([r, stat && stat.byId[h[0]] ? h.slice(0, 13).concat(VST.patterns.confidence({ id: h[0], shape: h[4], vol: h[5], trend: h[6], dir: m[2] }, stat.byId[h[0]], scale).score) : h, m]);
      });
    }); });
    if (w) w.forEach(function (x) { if (!hits.some(function (h) { return h[0][0] === x; })) miss.push(x + ': không có mẫu nào khớp (chỉ quét mã khớp lệnh từ 1 tỷ đồng trong phiên)'); });
    hits.sort(function (x, y) { return y[1][13] - x[1][13] || y[0][1] - x[0][1]; });
    return Object.assign(head(s, now), { da_quet: X.hot + ' mã khớp lệnh từ 1 tỷ đồng trong phiên', loc: 'tín hiệu trong ' + days + ' phiên gần nhất' + (min ? ', GTGD trung bình 20 phiên từ ' + min + ' tỷ đồng' : ''), so_tin_hieu: hits.length, dem_theo_mau: Object.keys(dem).sort(function (x, y) { return dem[y] - dem[x]; }).slice(0, 25).map(function (k) { return { mau: k, so: dem[k] }; }),
      tin_hieu: hits.slice(0, n).map(function (y) { const r = y[0], h = y[1], m = y[2]; return { ma: r[0], nganh: info(r[0]).sector || null, mau: m[0], nhom: g[m[1]], chieu: m[2] > 0 ? 'tăng' : 'giảm', trang_thai: STATE[h[7]], ngay_bao: h[1] ? null : h[2], so_phien_truoc: h[1] ? null : h[3], tu_luc_bao_pct: h[11], muc_pha_vo_dong: dong(h[8]), con_cach_muc_pha_vo_pct: h[12], diem_tin_cay: h[13], thong_ke_mau: stat && stat.byId[h[0]] ? VERDICT[VST.patterns.verdict(h[0], stat.byId[h[0]], 10)] : undefined, hinh_dang: h[4], khoi_luong: h[5], xu_huong: h[6], gtgd_tb20_ty: r[1] }; }),
      thieu: miss, luu_y: [stat ? 'Điểm tin cậy đã gồm thống kê cả thị trường khoảng 14 tháng; trang web tính trên khoảng dài hơn nên có thể khác vài điểm.' : 'Điểm tin cậy ở phiên này chấm từ hình dạng, khối lượng, xu hướng, chưa gồm thống kê cả thị trường.', 'Mẫu hình không phải khuyến nghị mua bán.'], nguon: SRC + '; bộ quét: trang Quét mẫu hình' });
  }

  Object.assign(K, { readFilters: readFilters, readable: readable, scanSession: session, scanTable: table, scanQuant: quant, scanParts: parts });
  const crit = VST.scan.CRITERIA.map(VN).join('; ');
  M.add([
    { name: 'loc_ma', title: 'Lọc cổ phiếu cả thị trường', run: scan,
      description: 'Lọc khoảng 1.500 cổ phiếu Việt Nam theo mẫu lọc hoặc tiêu chí tự chọn, trên số đã chốt của một phiên (tính sẵn sau giờ đóng cửa). Trả giá, thanh khoản, RSI, đường trung bình, đỉnh 52 tuần, điểm Mạnh mà êm, lãi quý, P/E của từng mã. Không đặt gì thì lấy mã từ 5 tỷ đồng mỗi phiên.',
      inputSchema: K.obj({ mau_loc: { type: 'string', enum: VST.scan.PRESETS.map(function (p) { return p.id; }), description: 'Mẫu lọc có sẵn: ' + VST.scan.PRESETS.map(function (p) { return p.id + ' = ' + p.label; }).join('; ') }, tieu_chi: { type: 'object', additionalProperties: { type: 'object' }, description: 'Tiêu chí tự chọn, phải đạt tất cả, dạng {"rsi":{"min":0,"max":30},"aboveMa":{"ma":"200"}}. Các tiêu chí: ' + crit },
        san: { type: 'string', enum: ['HOSE', 'HNX', 'UPCoM'], description: 'Chỉ một sàn' }, nganh: str('Chỉ một ngành ICB cấp 2, ví dụ Ngân hàng'), ma: str('Chỉ xem các mã này, cách nhau dấu phẩy'), gtgd_tu: { type: 'number', minimum: 0, description: 'GTGD trung bình 20 phiên tối thiểu, tỷ đồng' }, sap_xep: { type: 'string', enum: Object.keys(SORT), description: 'Thứ tự: ' + Object.keys(SORT).map(function (k) { return k + ' = ' + SORT[k][1]; }).join('; ') }, so_dong: int('Số mã trả về, mặc định 20', 60), ngay: str('Phiên cần xem, dạng 2026-12-28, trong 30 ngày gần đây. Bỏ trống: phiên mới nhất') }) },
    { name: 'diem_mua', title: 'Điểm mua Quant', run: buy,
      description: 'Danh sách mã báo điểm mua của trang Quant (tab Hôm nay và Mua gì ngày mai) sau một phiên: loại điểm mua, điểm Mạnh mà êm 0 đến 100, lý do, mã nên xem trước hay để sau, kết quả đo trên quá khứ. Có mã thì trả điểm của riêng các mã đó.',
      inputSchema: K.obj({ ma: str('Chỉ xem điểm của các mã này, cách nhau dấu phẩy'), nhom: { type: 'string', enum: ['tat_ca', 'hom_nay', 'ngay_mai', 'so_diem_mua'], description: 'Phần cần xem, mặc định hôm nay và ngày mai; so_diem_mua: 60 phiên qua mua theo web thì mã nào còn giữ được, đã bán, lãi lỗ so cả rổ' }, so_dong: int('Số mã mỗi danh sách, mặc định 10', 30), ngay: str('Phiên cần xem, dạng 2026-12-28. Bỏ trống: phiên mới nhất') }) },
    { name: 'mau_hinh', title: 'Quét mẫu hình kỹ thuật', run: pattern,
      description: 'Tín hiệu mẫu hình giá, phá đỉnh đáy, khối lượng, giao cắt đường trung bình, phân kỳ, nến Nhật (67 mẫu) của các cổ phiếu Việt Nam có thanh khoản, khung ngày, sau một phiên: mẫu vừa báo và mẫu đang hình thành.',
      inputSchema: K.obj({ xem: { type: 'string', enum: ['tin_hieu', 'thong_ke', 'chay_thu'], description: 'tin_hieu (mặc định): mẫu đang có; thong_ke: mẫu nào hiệu quả trên cả thị trường; chay_thu: danh mục mua theo mẫu hình lãi lỗ ra sao' }, giu_phien: { type: 'integer', enum: [5, 10, 20], description: 'thong_ke: giữ bao nhiêu phiên (10)' }, ma: str('Chỉ các mã này, cách nhau dấu phẩy'), mau: str('Tên mẫu, ví dụ hai đáy, cốc tay cầm, phá đỉnh 52 tuần'), nhom: { type: 'string', enum: ['price', 'brk', 'vol', 'ma', 'div', 'candle'], description: 'Nhóm: price mẫu giá, brk phá đỉnh đáy, vol khối lượng, ma giao cắt đường trung bình, div phân kỳ, candle nến' }, chieu: { type: 'string', enum: ['tang', 'giam'], description: 'Mẫu báo tăng hay giảm' }, trang_thai: { type: 'string', enum: ['dang_hinh_thanh', 'da_bao'], description: 'Chỉ mẫu đang hình thành hoặc đã báo' },
        so_phien: int('Tín hiệu báo trong bao nhiêu phiên gần nhất, mặc định 3', 10), gtgd_tu: { type: 'number', minimum: 0, description: 'GTGD trung bình 20 phiên tối thiểu, tỷ đồng, mặc định 5' }, so_dong: int('Số tín hiệu trả về, mặc định 30', 100), ngay: str('Phiên cần xem, dạng 2026-12-28. Bỏ trống: phiên mới nhất') }) },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
