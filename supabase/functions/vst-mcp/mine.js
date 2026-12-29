// Công cụ MCP đọc phần riêng của chủ web (nạp sau data.js, more.js): Xếp hạng cơ bản từ file FiinPro và danh mục giả lập. Chỉ đọc.
// Chỉ lấy của MỘT tài khoản quản trị đang hoạt động; có hai quản trị trở lên thì từ chối, không đoán. Không bao giờ trả email, id hay dữ liệu của tài khoản khác.
//   Xếp hạng cơ bản: bản đã xử lý shared/<lúc lưu>-v<số>.json.gz trong bucket riêng tư `powerrank` (trang của quản trị tự ghi), chấm lại bằng js/powerrank.js với giá phiên mới nhất.
//   Danh mục giả lập: cấu hình ở bảng paper_portfolios, tính lại giao dịch bằng js/paper.js như trang Danh mục giả lập.
// Kiểm thử: node tests/mcp-more.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit;
  const rnd = K.rnd, bad = K.bad, str = K.str, MIN = K.MIN, HOUR = K.HOUR;
  const host = function () { if (!M.host) throw bad('Phần này đọc kho dữ liệu của web nên chỉ chạy trên máy chủ.'); return M.host; };
  async function owner() {
    const r = await host().rest('profiles?select=id&role=eq.admin&status=eq.active&limit=2');
    if (r.length !== 1) throw bad(r.length ? 'Web đang có nhiều tài khoản quản trị nên không biết lấy số liệu của ai.' : 'Không tìm thấy tài khoản quản trị đang hoạt động.');
    return r[0].id;
  }

  // ---------- 11. Xếp hạng cơ bản ----------
  const KINDS = { doanh_nghiep: 'corp', ngan_hang: 'bank' };
  async function unzip(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  const newest = function (names) { let b = null; names.forEach(function (n) { const m = /^(\d+)-v(\d+)\.json\.gz$/.exec(n); if (m && (!b || +m[1] > b.at || (+m[1] === b.at && +m[2] > b.v))) b = { at: +m[1], v: +m[2], path: 'shared/' + n }; }); return b; };
  async function pack() {
    await owner();
    const cur = newest(await K.memo('pr|list', 5 * MIN, function () { return host().list('powerrank', 'shared'); }));
    if (!cur) throw bad('Chưa có bản xem sẵn của Xếp hạng cơ bản. Mở trang Xếp hạng cơ bản bằng tài khoản quản trị một lần để web tạo bản này.');
    return K.memo('pr|' + cur.path, 24 * HOUR, async function () {
      const j = JSON.parse(await unzip(await host().file('powerrank', cur.path))), o = { at: cur.at };
      Object.keys(KINDS).forEach(function (k) { const id = KINDS[k]; if (j.kinds && j.kinds[id]) o[id] = VST.powerrank.unpackCompanies(j.kinds[id], id); });
      return o;
    });
  }
  // Giá đóng cửa (nghìn đồng) phiên mới nhất của mọi cổ phiếu.
  async function lastPrices(now) {
    const t = K.vnNow(now), ix = await K.get('vnmarket_prices', 'code:VNINDEX~date:gte:' + K.addDays(t.date, -14), '&sort=date&size=20&fields=code,date,nmValue', 5 * MIN), days = ix.filter(function (r) { return +r.nmValue > 0; }).map(function (r) { return K.day10(r.date); }).sort(), day = days[days.length - 1];
    if (!day) throw new Error('không có phiên');
    const rows = await K.get('stock_prices', 'type:STOCK~date:' + day, '&size=3000&fields=code,close', K.state(day, now) === 'đã chốt phiên' ? HOUR : 5 * MIN), p = {};
    rows.forEach(function (r) { if (+r.close > 0) p[r.code] = +r.close; });
    return { day: day, p: p };
  }
  async function scored(id, now) {
    const d = await pack(), pr = await lastPrices(now), cfg = VST.config.powerrank, c = d[id]; if (!c || !c.length) throw bad('Bộ file đang lưu không có phần ' + (id === 'bank' ? 'ngân hàng' : 'doanh nghiệp') + '.');
    const own = id === 'bank' ? { ivFactor: cfg.bank.ivFactor, weights: cfg.bank.weights, listedExchanges: cfg.bank.listedExchanges } : { ivFactor: cfg.ivFactor, weights: cfg.weights, excludeSectors: cfg.excludeSectors };
    const res = await K.memo('pr|score|' + id + '|' + d.at + '|' + pr.day, K.state(pr.day, now) === 'đã chốt phiên' ? 6 * HOUR : 5 * MIN, function () { return VST.powerrank.score(c, Object.assign({ kind: id, prices: pr.p, macro: cfg.macro }, own)); });
    return { companies: c, res: res, day: pr.day, prices: pr.p, at: d.at };
  }
  const FMT = { pct: function (v) { return rnd(v * 100, 1); }, bn: function (v) { return K.ty(v); }, x: function (v) { return rnd(v); }, vnd: function (v) { return rnd(v, 0); }, num: function (v) { return rnd(v, 1); } }, UNIT = { pct: '%', bn: 'tỷ đồng', x: 'lần', vnd: 'đồng', num: '' };
  const vnday = function (ms) { return K.iso(ms + 7 * HOUR); };
  const FLAGS = { annualOnly: 'chỉ có số liệu năm', stale: 'báo cáo cũ hơn quý chung của file', noPrice: 'không có giá', noShares: 'thiếu số cổ phiếu', niParentEst: 'lợi nhuận công ty mẹ là ước tính', niEstimated: 'lợi nhuận sau thuế là ước tính' };
  const NOTE = ['Chấm theo trọng số và điểm vĩ mô mặc định của web. Trọng số, điểm vĩ mô, giả định định giá chỉnh tay trên trang chỉ lưu trong trình duyệt nên không có ở đây, thứ hạng có thể lệch nhẹ so với màn hình.'];
  async function rank(a, now) {
    const s = a.ma == null || a.ma === '' ? null : K.symbol(a.ma);
    if (a.loai && !KINDS[a.loai]) throw bad('loai là doanh_nghiep hoặc ngan_hang.');
    let id = KINDS[a.loai || 'doanh_nghiep'];
    if (s) { const d = await pack(); id = ['bank', 'corp'].find(function (k) { return (d[k] || []).some(function (c) { return c.symbol === s; }); }); if (!id) throw bad('Bộ file FiinPro đang lưu không có mã ' + s + '.'); }
    const x = await scored(id, now), G = VST.powerrank.MODELS[id].GROUPS, per = x.res.period, base = { loai: id === 'bank' ? 'ngân hàng' : 'doanh nghiệp', phien_gia: x.day, trang_thai_gia: K.state(x.day, now), ky_so_lieu: per.quarter ? 'Q' + per.quarter.q + '/' + per.quarter.y : 'năm ' + per.year, ngay_nap_file: vnday(x.at) };
    const row = function (r) { return { hang: r.rank, ma: r.symbol, ten: r.name, san: r.exchange, nganh: r.sector, diem: rnd(r.total, 1), hang_trong_nganh: r.sectorRank + '/' + r.sectorCount, diem_nhom: G.reduce(function (o, g) { o[g.label] = rnd(r.groups[g.id], 1); return o; }, {}), gia_dong: r.price ? rnd(r.price * 1000, 0) : null, gia_tri_noi_tai_dong: rnd(r.iv, 0), pe: rnd(r.pe), pb: rnd(r.pb) }; };
    const src = 'File FiinPro chủ web đã nạp, giá VNDirect; cách chấm của trang Xếp hạng cơ bản, web ThảoChi Stock';
    if (!s) {
      const n = K.count(a.so_ma, 20, 100), from = K.count(a.tu_hang, 1, 5000), q = a.nganh ? String(a.nganh).trim().toLowerCase() : null, all = x.res.rows, secs = Object.keys(x.res.industries), min = a.diem_toi_thieu == null || a.diem_toi_thieu === '' ? null : +a.diem_toi_thieu;
      if (min != null && !(min >= 0 && min <= 100)) throw bad('Điểm tối thiểu từ 0 đến 100.');
      if (q && !secs.some(function (y) { return y.toLowerCase().indexOf(q) >= 0; })) throw bad('Không có ngành "' + String(a.nganh).slice(0, 40) + '". Các ngành: ' + secs.join(', ') + '.');
      const l = all.filter(function (r) { return r.rank >= from && (!q || String(r.sector).toLowerCase().indexOf(q) >= 0) && (min == null || r.total >= min); });
      return Object.assign(base, { tong_so_ma: all.length, so_ma_khop: l.length, bang: l.slice(0, n).map(row), cac_nganh: q ? undefined : secs, thieu: [], luu_y: NOTE.concat('Tổng điểm thang 0 đến 100, điểm nhóm thang 0 đến 10.'), nguon: src });
    }
    const r = x.res.rows.find(function (y) { return y.symbol === s; }), miss = [];
    if (!r) { const e = x.res.excluded.find(function (y) { return y.symbol === s; }); throw bad('Mã ' + s + ' có trong file nhưng không được chấm' + (e && e.reason ? ': ' + e.reason : '') + '.'); }
    const co = x.companies.find(function (c) { return c.symbol === s; }), C = VST.config.powerrank, from = K.addDays(K.vnNow(now).date, -C.valuation.priceDays);
    const two = await Promise.all([K.bars(s, from, now), K.bars('VNINDEX', from, now)]).catch(function () { return null; }), bi = two ? VST.valuation.beta(two[0], two[1], C.valuation.beta) : null; if (!bi) miss.push('Beta: không đủ giá, định giá dùng beta = 1');
    const v = VST.valuation.analyze({ row: r, company: co, companies: x.companies, result: x.res, kind: id, beta: bi && bi.adj, betaInfo: bi, aqCfg: C.assetQuality }, C.valuation), rv = VST.powerrank.review(co, r, x.res, Object.assign({}, C.review, { weights: id === 'bank' ? C.bank.weights : C.weights }));
    const crit = VST.powerrank.MODELS[id].CRITERIA.map(function (c) { const m = r.marks[c.id]; if (!m || m.x == null) { miss.push(c.label); return null; } const f = FMT[c.fmt] || rnd; return { tieu_chi: c.label, nhom: (G.find(function (g) { return g.id === c.group; }) || {}).label, gia_tri: f(m.x), moc_so_sanh: m.base == null ? null : f(m.base), don_vi: UNIT[c.fmt] || undefined, diem: rnd(m.mark, 1) }; }).filter(Boolean);
    return Object.assign(base, { tong_so_ma: x.res.rows.length }, row(r), { ghi_chu_so_lieu: Object.keys(r.flags).filter(function (k) { return r.flags[k] && FLAGS[k]; }).map(function (k) { return FLAGS[k]; }), tieu_chi: crit,
      dinh_gia: { gia_tri_hop_ly_dong: rnd(v.fair, 0), thap_nhat_dong: rnd(v.lo, 0), cao_nhat_dong: rnd(v.hi, 0), chenh_so_gia_pct: v.upside == null ? null : rnd(v.upside * 100, 1), ket_luan: v.verdict, beta: rnd(v.beta), chi_phi_von_chu_pct: rnd(v.r * 100, 1), phuong_phap: v.methods.map(function (m) { return { ten: m.label, gia_tri_dong: rnd(m.value, 0), cach_tinh: m.basis }; }) },
      nhan_xet: rv.paragraphs, thieu: miss, luu_y: NOTE.concat('Điểm tiêu chí thang 0 đến 10 so với trung bình ' + (id === 'bank' ? 'các ngân hàng' : 'ngành') + ' trong file. Giá trị hợp lý là trung bình các phương pháp tính được, không phải giá mục tiêu.'), nguon: src });
  }

  // ---------- 12. Danh mục giả lập ----------
  const REASON = { signal: 'tín hiệu chiến lược', stop: 'cắt lỗ', take: 'chốt lời', eod: 'đóng cuối phiên', open: 'đang nắm giữ', trail: 'cắt lỗ động', market: 'thị trường dưới đường trung bình' };
  function setup(c) {
    const B = VST.backtest, st = B.STRATEGIES[c.strategy], x = [];
    if (c.stopLoss) x.push('cắt lỗ ' + c.stopLoss + '%'); if (c.takeProfit) x.push('chốt lời ' + c.takeProfit + '%'); if (c.trailStop) x.push('cắt lỗ động ' + c.trailStop + '%'); if (c.atrStop) x.push('cắt lỗ ' + c.atrStop + ' ATR'); if (c.marketMa) x.push('chỉ mua khi chỉ số trên MA' + c.marketMa);
    if (c.direction !== 'long') x.push(B.DIRECTION_LABELS[c.direction].toLowerCase());
    return { chien_luoc: st.name, tham_so: st.params.reduce(function (o, d) { const v = c.params[d.key], op = d.options && d.options.find(function (y) { return y[0] === v; }); o[d.label] = op ? op[1] : v; return o; }, {}), quy_tac_them: x.join(', ') || undefined };
  }
  // Danh mục Mỹ: số tiền theo USD nên đổi tên khóa cho khỏi nhầm.
  function inUsd(v) { if (Array.isArray(v)) return v.map(inUsd); if (!v || typeof v !== 'object') return v; const o = {}; Object.keys(v).forEach(function (k) { o[k === 'vn_index_cung_ky_pct' ? 'sp500_cung_ky_pct' : k.replace(/_dong$/, k === 'so_lenh_da_dong' ? '_dong' : '_usd')] = inUsd(v[k]); }); return o; }
  async function paper(a, now) {
    const P = VST.paper, B = VST.backtest, D = VST.config.derivatives, uid = await owner(), rows = await host().rest('paper_portfolios?select=name,config,created_at&user_id=eq.' + encodeURIComponent(uid) + '&order=created_at'), miss = [];
    const isD = function (s) { return B.isDerivative(s, D); }, q = a.ten ? String(a.ten).trim().toLowerCase() : null, isU = function (r) { return !!(r.config && r.config.market === 'us'); }, vn = rows.filter(function (r) { return !isU(r) || !!K.usRs; }), mk = VST.markets && VST.markets.get('us');
    if (!vn.length) return { danh_muc: [], thieu: miss, luu_y: ['Tài khoản quản trị chưa có danh mục giả lập nào.'], nguon: 'Danh mục giả lập, web ThảoChi Stock' };
    const pick = q ? vn.filter(function (r) { return r.name.toLowerCase() === q; }) : vn, l = pick.length ? pick : vn.filter(function (r) { return r.name.toLowerCase().indexOf(q) >= 0; }); if (!l.length) throw bad('Không có danh mục tên "' + String(a.ten).slice(0, 40) + '". Các danh mục: ' + vn.map(function (r) { return r.name; }).join(', ') + '.');
    const sec = Math.floor(now / 1000), one = l.length === 1, items = l.map(function (r) { try { return { r: r, us: isU(r), c: P.normalize(r.config, Object.assign({ maxSymbols: VST.config.paper.maxSymbols, now: sec + 400 * 86400 }, isU(r) ? { market: 'us', minCapital: mk.minCapital, maxCapital: mk.maxCapital } : { isDerivative: isD })) }; } catch (e) { miss.push(r.name + ': cấu hình không hợp lệ (' + e.message + ')'); return null; } }).filter(Boolean).filter(function (x) { if (B.resolutionOf(x.c.strategy, x.c.params) === 'D') return true; miss.push(x.r.name + ': chiến lược trong ngày cần nến phút, chưa đọc được ở đây'); return false; });
    // Một mã tải một lần, từ mốc sớm nhất mà các danh mục cần.
    const from = {}, warm = function (c) { return Math.max(VST.config.backtest.warmupDays, Math.ceil(P.lookback(c) * 1.5) + 30); }, ask = function (s, d) { if (!from[s] || d < from[s]) from[s] = d; };
    items.forEach(function (x) { const d = K.addDays(x.c.start, -warm(x.c)); x.from = d; x.c.symbols.concat(x.us ? 'SPX' : 'VNINDEX', !x.us && B.STRATEGIES[x.c.strategy].needsVn30 && x.c.symbols.some(isD) ? D.underlying : []).forEach(function (s) { ask(s, d); }); });
    const syms = Object.keys(from), got = await K.pool(syms, 6, function (s) { return K.bars(s, from[s], now); }), bars = {}; syms.forEach(function (s, i) { bars[s] = got[i]; });
    const cut = function (s, d) { const b = bars[s], t = K.sec(d); return Array.isArray(b) ? b.filter(function (y) { return y.time >= t; }) : new Error('Không tải được giá.'); }, giaVn = function (s, v) { return isD(s) ? rnd(v) : rnd(v * 1000, 0); }, date = function (t) { return t == null ? null : K.dayOf(t); };
    let last = '';
    const out = items.map(function (x) {
      const c = x.c, set = {}; c.symbols.forEach(function (s) { set[s] = cut(s, x.from); if (Array.isArray(set[s]) && set[s].length) { const d = K.dayOf(set[s][set[s].length - 1].time); if (d > last) last = d; } });
      const u = x.us, ix = cut(u ? 'SPX' : 'VNINDEX', x.from), v3 = bars[D.underlying] ? cut(D.underlying, x.from) : null, s = P.summarize(P.simulate(c, set, Array.isArray(ix) && ix.length ? ix : null, { derivatives: D, vn30: Array.isArray(v3) ? v3 : null, costsFor: u ? function () { return VST.assetQuant.costs('usstock', {}); } : null }));
      s.errors.forEach(function (e) { miss.push(x.r.name + ', ' + e.symbol + ': ' + e.message); });
      const gia = u ? function (y, v) { return rnd(v); } : giaVn; const o = Object.assign({ ten: x.r.name, thi_truong: u ? 'Mỹ' : undefined }, setup(c), { ma: c.symbols, ngay_bat_dau: c.start, von_ban_dau_dong: s.capital, gia_tri_hien_tai_dong: rnd(s.nav, 0), lai_lo_dong: rnd(s.pnl, 0), lai_lo_pct: rnd(s.pnlPct * 100), da_chot_dong: rnd(s.realized, 0), tam_tinh_dong: rnd(s.unrealized, 0), tien_mat_dong: rnd(s.cash, 0), vn_index_cung_ky_pct: s.benchPct == null ? null : rnd(s.benchPct * 100), so_lenh_da_dong: s.trades.length, ty_le_thang_pct: s.winRate == null ? null : rnd(s.winRate * 100, 0),
        dang_nam: s.positions.map(function (p) { return { ma: p.symbol, chieu: p.side === 'short' ? 'bán khống' : 'mua', so_luong: p.shares, gia_vao: gia(p.symbol, p.entryPrice), ngay_vao: date(p.entryTime), gia_hien_tai: gia(p.symbol, p.price), lai_lo_dong: rnd(p.pnl, 0), lai_lo_pct: rnd(p.pnlPct * 100) }; }),
        lenh_cho: s.pendings.map(function (p) { return { ma: p.symbol, lenh: p.side === 'buy' ? 'mua' : 'bán', ly_do: REASON[p.reason] || undefined, ghi_chu: p.waiting ? 'chờ cổ phiếu về tài khoản' : 'khớp ở giá mở cửa phiên tới' }; }) });
      if (s.waiting.length) o.cho_phien_dau = s.waiting; if (s.short.length) o.von_khong_du_mot_lo = s.short;
      const t = s.trades.slice(0, one ? K.count(a.so_lenh, 20, 100) : 3).map(function (y) { return { ma: y.symbol, chieu: y.side === 'short' ? 'bán khống' : 'mua', so_luong: y.shares, ngay_vao: date(y.entryTime), gia_vao: gia(y.symbol, y.entryPrice), ngay_ra: date(y.exitTime), gia_ra: gia(y.symbol, y.exitPrice), lai_lo_dong: rnd(y.pnl, 0), ly_do_ra: REASON[y.reason] || y.reason }; });
      o.lenh_gan_nhat = t;
      if (one) o.loi_nhuan_theo_thang_pct = B.monthlyReturns(s.equity).map(function (y) { return { nam: y.year, thang: y.months.reduce(function (m, v, i) { if (v != null) m['T' + (i + 1)] = rnd(v * 100); return m; }, {}), ca_nam: rnd(y.total * 100) }; });
      return u ? inUsd(o) : o;
    });
    return { phien: last || null, trang_thai: last ? K.state(last, now) : null, don_vi: 'đồng; giá hợp đồng phái sinh: điểm; danh mục Mỹ: USD', danh_muc: out, thieu: miss, luu_y: ['Đây là giao dịch giả lập, web tính lại từ giá quá khứ theo chiến lược đã chọn, đã trừ phí, thuế, chờ T+2; không phải tài khoản chứng khoán thật.', 'Giá đã điều chỉnh cổ tức và chia tách.'].concat(one ? [] : ['Hỏi riêng một danh mục bằng tham số ten để xem nhiều lệnh hơn và lợi nhuận từng tháng.']), nguon: 'Cấu hình danh mục của tài khoản quản trị, giá VNDirect, Yahoo Finance; web ThảoChi Stock' };
  }

  M.build.newest = newest;
  Object.assign(K, { owner: owner, fiin: pack, scored: scored, lastPrices: lastPrices });
  M.add([
    { name: 'xep_hang_co_ban', title: 'Xếp hạng cơ bản (FiinPro)', run: rank,
      description: 'Bảng Xếp hạng cơ bản của chủ web, chấm từ file FiinPro đã nạp: điểm 0 đến 100, hạng, điểm từng nhóm, giá trị nội tại. Có mã thì trả chi tiết một mã: từng tiêu chí so với ngành, định giá nhiều phương pháp, nhận xét. Không có mã thì trả bảng, lọc được theo ngành và điểm.',
      inputSchema: K.obj({ ma: str('Mã cổ phiếu để xem chi tiết. Bỏ trống: bảng xếp hạng'), loai: { type: 'string', enum: Object.keys(KINDS), description: 'Bảng doanh nghiệp (mặc định) hoặc ngân hàng' }, nganh: str('Lọc theo ngành ICB cấp 2, ví dụ Bất động sản'), diem_toi_thieu: { type: 'number', minimum: 0, maximum: 100, description: 'Chỉ lấy mã từ tổng điểm này' }, so_ma: { type: 'integer', minimum: 1, maximum: 100, description: 'Số mã trong bảng, mặc định 20' }, tu_hang: { type: 'integer', minimum: 1, maximum: 5000, description: 'Bắt đầu từ hạng này, mặc định 1' } }) },
    { name: 'danh_muc_gia_lap', title: 'Danh mục giả lập', run: paper,
      description: 'Các danh mục giả lập của chủ web: chiến lược, lãi lỗ so với VN-Index, mã đang nắm, lệnh chờ phiên tới, lệnh đã đóng. Đây là giao dịch giả lập, không phải tài khoản thật.',
      inputSchema: K.obj({ ten: str('Tên một danh mục để xem chi tiết. Bỏ trống: mọi danh mục'), so_lenh: { type: 'integer', minimum: 1, maximum: 100, description: 'Số lệnh đã đóng gần nhất khi xem một danh mục, mặc định 20' } }) },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
