// Số liệu cho máy chủ MCP riêng (VST.mcp): các việc Claude gọi được (chỉ đọc; riêng draw.js ghi lớp hình lên Đồ thị kỹ thuật). Hàm thuần + tải số từ API finfo VNDirect (cùng nguồn trang web đang dùng).
// File này có ba công cụ đầu (kết quả quý, giá và định giá, số cuối phiên) và phần dùng chung; vĩ mô, chỉ báo, tâm lý, dải định giá ở more.js;
// Xếp hạng cơ bản, danh mục giả lập của tài khoản quản trị ở mine.js; đọc nến và vẽ lên đồ thị ở draw.js; chứng quyền, phái sinh VN30 ở cw.js.
//   VST.mcp.tools                     danh sách công cụ (tên, mô tả, lược đồ tham số) để index.ts trả cho tools/list; thêm công cụ mới = thêm một dòng vào TOOLS hoặc VST.mcp.add([…]).
//   VST.mcp.kit                       hàm dùng chung cho more.js, mine.js.
//   VST.mcp.host                      index.ts gắn vào: { rest(đường dẫn) → dòng, file(bucket, tên) → ArrayBuffer, rpc(tên, tham số), sign(chữ) }: đọc cơ sở dữ liệu, rpc chỉ ba hàm jarvis_*; trình duyệt không có.
//   VST.mcp.call(tên, tham số, now?)  → Promise<đối tượng JSON>. Tham số sai → ném Error có .user = true (câu báo cho người dùng).
// Quy ước trả lời: luôn có `nguon`, ngày / quý của số liệu; số nào nguồn không có thì để null VÀ ghi vào `thieu`, không ước lượng thay.
// Chạy được ở Deno (index.ts), Node (tests/mcp-data.test.js) và trình duyệt (tests/mcp-preview.html). Cần VST.exchanges, VST.universe, VST.flow (thiếu universe thì bỏ phần ngành).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const HOSTS = ['https://api-finfo.vndirect.com.vn/v4/', 'https://finfo-api.vndirect.com.vn/v4/'];
  const SOURCE = 'VNDirect (API finfo), cùng nguồn với web ThảoChi Stock';
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

  // ---------- Tiện ích ----------
  const iso = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
  const vnNow = function (now) { const d = new Date(now + 7 * HOUR); return { date: iso(now + 7 * HOUR), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
  const addDays = function (day, n) { return iso(Date.parse(day + 'T00:00:00Z') + n * DAY); };
  const num = function (v) { return v == null || v === '' || !isFinite(+v) ? null : +v; };
  const rnd = function (v, d) { if (v == null || !isFinite(v)) return null; const k = Math.pow(10, d == null ? 2 : d), r = Math.round(v * k) / k; return r === 0 ? 0 : r; };
  const ty = function (v, d) { return v == null ? null : rnd(v / 1e9, d == null ? 1 : d); };
  const chg = function (a, b) { return a == null || b == null || !(b > 0) ? null : rnd((a / b - 1) * 100, 1); };
  const bad = function (msg) { const e = new Error(msg); e.user = true; return e; };
  const day10 = function (v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

  // ---------- Gọi VNDirect: hai tên miền, giữ trong bộ nhớ theo hạn ----------
  const cache = new Map(), busy = new Map();
  async function pull(url) {
    const c = new AbortController(), t = setTimeout(function () { c.abort(); }, 15000);
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: c.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!j || !Array.isArray(j.data)) throw new Error('dữ liệu lạ');
      return j;
    } finally { clearTimeout(t); }
  }
  async function pages(path) {
    let err = null;
    for (const h of HOSTS) {
      try {
        const j = await pull(h + path), n = Math.min(+j.totalPages || 1, 5); let rows = j.data;
        for (let p = 2; p <= n; p++) rows = rows.concat((await pull(h + path + '&page=' + p)).data);
        return rows;
      } catch (e) { err = e; }
    }
    throw err;
  }
  function get(table, q, extra, ttl) {
    const path = table + '?q=' + encodeURIComponent(q) + (extra || ''), hit = cache.get(path);
    if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.rows);
    if (busy.has(path)) return busy.get(path);
    const p = pages(path).then(function (rows) {
      cache.set(path, { at: Date.now(), rows: rows });
      while (cache.size > 80) cache.delete(cache.keys().next().value);
      return rows;
    }).finally(function () { busy.delete(path); });
    busy.set(path, p);
    return p;
  }
  // Giữ kết quả một việc trong bộ nhớ theo hạn; các lượt hỏi cùng lúc dùng chung một lượt làm; lỗi thì không giữ.
  const kept = new Map();
  function memo(key, ttl, make) {
    const hit = kept.get(key);
    if (hit && (hit.busy || Date.now() - hit.at < ttl)) return hit.p;
    const e = { at: Date.now(), busy: true }; e.p = Promise.resolve().then(make);
    e.p.then(function () { e.at = Date.now(); e.busy = false; }, function () { if (kept.get(key) === e) kept.delete(key); });
    kept.delete(key); kept.set(key, e);
    while (kept.size > 60) kept.delete(kept.keys().next().value);
    return e.p;
  }
  // Chạy việc cho từng phần tử, tối đa n việc cùng lúc; trả kết quả theo thứ tự (lỗi thì phần tử đó là Error).
  async function pool(list, n, work) {
    const out = new Array(list.length); let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async function () { while (next < list.length) { const i = next++; try { out[i] = await work(list[i], i); } catch (e) { out[i] = e instanceof Error ? e : new Error(String(e)); } } }));
    return out;
  }
  // Phần phụ hỏng thì phần còn lại vẫn trả: ghi vào `thieu`.
  function soft(p, missing, label) { return p.then(function (r) { if (!r.length) missing.push(label + ': nguồn chưa có số'); return r; }, function () { missing.push(label + ': không tải được từ nguồn'); return []; }); }

  // ---------- Tham số ----------
  function symbol(v) {
    const s = String(v == null ? '' : v).trim().toUpperCase();
    if (!/^[A-Z0-9]{3}$/.test(s)) throw bad('Mã cổ phiếu phải gồm 3 ký tự, ví dụ HPG. Đã nhận: "' + s.slice(0, 20) + '".');
    return s;
  }
  function symbols(v) {
    const l = (Array.isArray(v) ? v : String(v == null ? '' : v).split(/[\s,;]+/)).filter(function (x) { return String(x).trim(); }).map(symbol);
    const u = Array.from(new Set(l));
    if (!u.length) throw bad('Cần ít nhất một mã cổ phiếu.');
    if (u.length > 20) throw bad('Mỗi lần hỏi tối đa 20 mã.');
    return u;
  }
  function count(v, def, max) { const n = v == null || v === '' ? def : Math.round(+v); if (!(n >= 1 && n <= max)) throw bad('Số lượng phải từ 1 đến ' + max + '.'); return n; }

  // ---------- 1. Kết quả quý ----------
  const FORMS = { 102: 'ngân hàng', 112: 'ngân hàng', 90: 'chứng khoán', 202: 'chứng khoán', 412: 'bảo hiểm', 2: 'doanh nghiệp', 12: 'doanh nghiệp' };
  const INCOME = '2,90,102,412,12,112,202';
  const qName = function (d) { return 'Q' + Math.ceil(+d.slice(5, 7) / 3) + '/' + d.slice(0, 4); };
  // Ngày cuối quý cách quý của ngày d (cuối quý) k quý về trước.
  function qBack(d, k) { const n = +d.slice(0, 4) * 4 + Math.ceil(+d.slice(5, 7) / 3) - 1 - k; return iso(Date.UTC(Math.floor(n / 4), (((n % 4) + 4) % 4) * 3 + 3, 0)); }
  function qParse(v) {
    if (v == null || v === '') return null;
    const s = String(v).trim().toUpperCase(), m = /^(?:QUÝ|QUY|Q)?\s*([1-4])\s*[\/\-. ]\s*(20\d\d)$/.exec(s), w = /^(20\d\d)\s*[\/\-. ]?\s*Q([1-4])$/.exec(s);
    const q = m ? +m[1] : w ? +w[2] : 0, y = m ? +m[2] : w ? +w[1] : 0;
    if (!q) throw bad('Quý ghi dạng Q3/2026. Đã nhận: "' + s.slice(0, 20) + '".');
    return iso(Date.UTC(y, q * 3, 0));
  }
  // Mục chính theo loại báo cáo: [khóa, mã mục].
  const MAIN = {
    bank: [['thu_nhap_lai_thuan', 421900], ['tong_thu_nhap_hoat_dong', 421701], ['chi_phi_hoat_dong', 22200], ['chi_phi_du_phong', 422900], ['loi_nhuan_truoc_thue', 23800], ['loi_nhuan_sau_thue', 23003], ['loi_nhuan_sau_thue_cong_ty_me', 23000]],
    other: [['doanh_thu_thuan', 21001], ['loi_nhuan_gop', 23100], ['loi_nhuan_truoc_thue', 23800], ['loi_nhuan_sau_thue', 23003], ['loi_nhuan_sau_thue_cong_ty_me', 23000]],
  };
  const perShare = function (name) { return /trên cổ phiếu/i.test(name); };

  // rows: bản ghi financial_statements một mã; names: bản ghi financial_models. Hàm thuần.
  function buildQuarter(sym, rows, names, o) {
    const val = {}, when = {}, model = {};
    rows.forEach(function (r) {
      const d = day10(r.fiscalDate), v = num(r.numericValue); if (!d || v == null || String(r.code).toUpperCase() !== sym) return;
      (val[d] = val[d] || {})[+r.itemCode] = v; model[d] = +r.modelType;
      const c = day10(r.createdDate), m = day10(r.modifiedDate);
      if (c && (!when[d] || c < when[d].c)) when[d] = { c: c, m: when[d] ? when[d].m : null };
      if (m && when[d] && (!when[d].m || m > when[d].m)) when[d].m = m;
    });
    const have = Object.keys(val).sort().reverse();
    if (!have.length) throw bad('Nguồn không có báo cáo quý nào của mã ' + sym + '. Kiểm tra lại mã.');
    const last = o.quarter || have[0], missing = [], notes = [];
    if (!val[last]) throw bad('Nguồn chưa có báo cáo ' + qName(last) + ' của ' + sym + '. Quý mới nhất đang có: ' + qName(have[0]) + '.');
    const due = qBack(vnNow(o.now).date, 1);
    if (!o.quarter && last < due) missing.push('Báo cáo ' + qName(due) + ': nguồn chưa có, đang dùng ' + qName(last));
    const at = function (d, code) { return val[d] && val[d][code] != null ? val[d][code] : null; };
    const sum = function (ds, code) { let s = 0; for (const d of ds) { const v = at(d, code); if (v == null) return null; s += v; } return s; };
    const list = function (from, k) { const out = []; for (let i = 0; i < k; i++) out.push(qBack(from, i)); return out; };
    const yoy = qBack(last, 4), prev = qBack(last, 1), form = FORMS[model[last]] || 'doanh nghiệp', qs = list(last, o.n);
    [prev, yoy].forEach(function (d) { if (!val[d]) missing.push('Báo cáo ' + qName(d) + ': không so sánh được với quý này'); });
    const ytdN = Math.ceil(+last.slice(5, 7) / 3), gap = function (a, b) { return a != null && b != null && !(b > 0) ? (b < 0 ? 'kỳ so sánh âm nên không tính %' : 'kỳ so sánh bằng 0 nên không tính %') : undefined; };

    const chinh = {};
    (form === 'ngân hàng' ? MAIN.bank : MAIN.other).forEach(function (m) {
      const c = m[1], a = at(last, c); if (a == null) { missing.push(m[0] + ' ' + qName(last)); return; }
      const p = at(prev, c), y = at(yoy, c), l = sum(list(last, ytdN), c), l0 = sum(list(yoy, ytdN), c), t = sum(list(last, 4), c), t0 = sum(list(yoy, 4), c);
      chinh[m[0]] = { quy_nay: ty(a), quy_truoc: ty(p), so_quy_truoc_pct: chg(a, p), cung_ky: ty(y), so_cung_ky_pct: chg(a, y), luu_y: gap(a, y) || gap(a, p),
        luy_ke_nam: ty(l), luy_ke_cung_ky: ty(l0), luy_ke_so_cung_ky_pct: chg(l, l0), bon_quy_gan_nhat: ty(t), bon_quy_so_cung_ky_pct: chg(t, t0) };
    });
    const rev = at(last, form === 'ngân hàng' ? 421701 : 21001), rev0 = at(yoy, form === 'ngân hàng' ? 421701 : 21001), pct = function (a, b) { return a != null && b > 0 ? rnd(a / b * 100, 1) : null; }, tyLe = {};
    if (form === 'ngân hàng') { tyLe.chi_phi_tren_thu_nhap_pct = pct(at(last, 22200), rev); tyLe.cung_ky_chi_phi_tren_thu_nhap_pct = pct(at(yoy, 22200), rev0); }
    else { tyLe.bien_loi_nhuan_gop_pct = pct(at(last, 23100), rev); tyLe.cung_ky_bien_loi_nhuan_gop_pct = pct(at(yoy, 23100), rev0); tyLe.bien_loi_nhuan_sau_thue_pct = pct(at(last, 23003), rev); tyLe.cung_ky_bien_loi_nhuan_sau_thue_pct = pct(at(yoy, 23003), rev0); }

    const maxLevel = form === 'bảo hiểm' ? 1 : 2, seen = {}, bang = [];
    names.filter(function (x) { return +x.modelType === model[last] && +x.displayLevel <= maxLevel; }).sort(function (a, b) { return +a.displayOrder - +b.displayOrder; }).forEach(function (x) {
      const c = +x.itemCode, name = String(x.itemVnName || '').replace(/\s+/g, ' ').trim();
      if (seen[c] || !name || !qs.some(function (d) { return at(d, c); })) return; seen[c] = 1;
      const ps = perShare(name), cell = function (d) { const v = at(d, c); return ps && v === 0 ? null : v; }, f = ps ? function (v) { return rnd(v, 0); } : function (v) { return ty(v); }; // lãi trên cổ phiếu = 0 nghĩa là nguồn chưa có
      bang.push({ muc: name + (ps ? ' (đồng)' : ''), so: qs.map(function (d) { const v = cell(d); return v == null ? null : f(v); }), so_quy_truoc_pct: chg(cell(last), cell(prev)), so_cung_ky_pct: chg(cell(last), cell(yoy)) });
      if (ps && cell(last) == null) missing.push(name + ' ' + qName(last));
    });
    if (!bang.length) missing.push('Bảng chi tiết: nguồn không trả tên các mục');
    qs.forEach(function (d) { if (!val[d]) missing.push('Báo cáo ' + qName(d)); });
    notes.push('Nguồn không ghi báo cáo là hợp nhất hay riêng lẻ, đã soát xét hay chưa.');
    return { ma: sym, quy: qName(last), loai_bao_cao: form, don_vi: 'tỷ đồng', ngay_nguon_ghi_nhan: when[last] ? when[last].c : null, ngay_nguon_sua_gan_nhat: when[last] && when[last].m !== when[last].c ? when[last].m : undefined,
      so_chinh: chinh, ty_le: tyLe, bang_chi_tiet: { cot: qs.map(qName), dong: bang }, thieu: missing, luu_y: notes, nguon: SOURCE };
  }
  async function quarter(a, now) {
    const s = symbol(a.ma), q = qParse(a.quy), n = count(a.so_quy, 5, 12), from = qBack(q || vnNow(now).date, Math.max(n + 4, 9));
    const rows = await get('financial_statements', 'code:' + s + '~reportType:QUARTER~modelType:' + INCOME + '~fiscalDate:gte:' + from, '&size=2000', HOUR);
    const names = await get('financial_models', 'modelType:' + INCOME, '&size=1000&fields=modelType,itemCode,itemVnName,displayOrder,displayLevel', DAY).catch(function () { return []; });
    return buildQuarter(s, rows, names, { quarter: q, n: n, now: now });
  }

  // ---------- 2. Giá và định giá ----------
  const PRICE = '&fields=code,date,time,floor,basicPrice,ceilingPrice,floorPrice,open,high,low,close,nmVolume,nmValue,ptVolume,ptValue';
  const RATIO = { 51003: 'cap', 51006: 'pe', 51012: 'pb', 51033: 'dy', 51001: 'hi', 51002: 'lo', 52007: 'v20', 1000003: 'm1', 1000004: 'm3', 1000037: 'ytd', 1000006: 'y1', 1000041: 'pe1', 1000043: 'pe5', 51035: 'bvps' };
  const state = function (day, now) { const t = vnNow(now); return day < t.date || t.min >= 15 * 60 + 15 ? 'đã chốt phiên' : 'đang trong phiên, số tạm tính'; };
  const exOf = function (s, floor, day) { const e = VST.exchanges ? VST.exchanges.of(s, floor, day) : String(floor || '').toLowerCase(); return e === 'hose' || e === 'hsx' ? 'HOSE' : e === 'hnx' ? 'HNX' : 'UPCoM'; };
  const traded = function (r) { return +r.nmVolume > 0 || +r.ptVolume > 0; };

  function buildPrices(syms, prices, ratios, foreign, now) {
    const by = {}, rt = {}, fr = {}, today = vnNow(now).date;
    prices.forEach(function (r) { const d = day10(r.date); if (d) (by[r.code] = by[r.code] || []).push(Object.assign({}, r, { date: d })); });
    ratios.forEach(function (r) { const k = RATIO[+r.itemCode], d = day10(r.reportDate); if (k && num(r.value) != null) { const m = rt[r.code] = rt[r.code] || {}; if (!m[k] || m[k].d < d) m[k] = { v: +r.value, d: d }; } });
    foreign.forEach(function (r) { fr[r.code + '|' + day10(r.tradingDate)] = r; });
    return syms.map(function (s) {
      const l = (by[s] || []).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), miss = [];
      const p = l.find(traded) || l.find(function (r) { return r.date < today; }) || l[0];
      if (!p) return { ma: s, thieu: ['Không có giá trong 14 ngày gần nhất: sai mã, đã hủy niêm yết hoặc tạm ngừng giao dịch'] };
      const x = rt[s] || {}, v = function (k) { return x[k] ? x[k].v : null; }, f = fr[s + '|' + p.date], ref = num(p.basicPrice), c = num(p.close);
      const pc = function (k) { return v(k) == null ? null : rnd(v(k) * 100, 1); };
      if (v('pe') == null) miss.push('P/E: nguồn không có (thường do 4 quý gần nhất lỗ)'); if (v('pb') == null) miss.push('P/B'); if (v('cap') == null) miss.push('vốn hóa'); if (!f) miss.push('khối ngoại');
      const stale = l[0] && l[0].date > p.date && l[0].date < today ? 'Các phiên sau ' + p.date + ' không có khớp lệnh.' : undefined;
      return { ma: s, san: exOf(s, p.floor, p.date), phien: p.date, trang_thai: state(p.date, now), luu_y: stale,
        gia_dong: rnd(c * 1000, 0), tham_chieu_dong: rnd(ref * 1000, 0), thay_doi_dong: rnd((c - ref) * 1000, 0), thay_doi_pct: ref > 0 ? rnd((c / ref - 1) * 100) : null, cao_nhat_dong: rnd(num(p.high) * 1000, 0), thap_nhat_dong: rnd(num(p.low) * 1000, 0),
        kl_khop_lenh_cp: num(p.nmVolume), gtgd_khop_lenh_ty: ty(num(p.nmValue)), gtgd_thoa_thuan_ty: ty(num(p.ptValue)), gtgd_khop_lenh_tb20_ty: ty(v('v20')),
        von_hoa_ty: ty(v('cap'), 0), pe: rnd(v('pe')), pb: rnd(v('pb')), pe_tb_1_nam: rnd(v('pe1')), pe_tb_5_nam: rnd(v('pe5')), gia_tri_so_sach_dong: rnd(v('bvps'), 0), co_tuc_tren_gia_pct: pc('dy'), ngay_dinh_gia: x.pe ? x.pe.d : x.pb ? x.pb.d : null,
        thay_doi_1_thang_pct: pc('m1'), thay_doi_3_thang_pct: pc('m3'), tu_dau_nam_pct: pc('ytd'), thay_doi_1_nam_pct: pc('y1'), cao_nhat_52_tuan_dong: rnd(v('hi'), 0), thap_nhat_52_tuan_dong: rnd(v('lo'), 0),
        khoi_ngoai_rong_ty: f ? ty(num(f.netVal)) : null, thieu: miss };
    });
  }
  async function price(a, now) {
    const l = symbols(a.ma), t = vnNow(now), from = addDays(t.date, -14), miss = [], live = t.min >= 9 * 60 && t.min < 15 * 60 + 30 ? MIN : 10 * MIN;
    const r = await Promise.all([
      get('stock_prices', 'code:' + l.join(',') + '~date:gte:' + from, '&sort=date&size=400' + PRICE, live),
      soft(pages('ratios/latest?filter=itemCode:' + Object.keys(RATIO).join(',') + '&where=code:' + l.join(',') + '&order=reportDate&size=' + l.length * 20), miss, 'Định giá'),
      soft(get('foreigns', 'code:' + l.join(',') + '~tradingDate:gte:' + from, '&sort=tradingDate&size=400', live), miss, 'Khối ngoại'),
    ]);
    return { don_vi: 'giá: đồng; giá trị: tỷ đồng; thay đổi: %', co_phieu: buildPrices(l, r[0], r[1], r[2], now), thieu: miss,
      luu_y: ['P/E, P/B tính tới ngay_dinh_gia, thường chậm một phiên so với giá.', 'Thay đổi 1 tháng, 3 tháng, từ đầu năm, 1 năm và mức cao thấp 52 tuần do nguồn tính trên giá đã điều chỉnh cổ tức, chia tách; mức cao thấp 52 tuần có thể tính theo giá đóng cửa nên khác giá cao thấp trong phiên.'], nguon: SOURCE };
  }

  // ---------- 3. Số cuối phiên cho bản tin ----------
  const INDEX = [['VNINDEX', 'VN-Index'], ['VN30', 'VN30'], ['HNX', 'HNX-Index'], ['UPCOM', 'UPCoM-Index']], BOARDS = { VNINDEX: 'HOSE', HNX: 'HNX', UPCOM: 'UPCoM' }, TOTALS = { STOCK_HOSE: 'HOSE', STOCK_HNX: 'HNX', STOCK_UPCOM: 'UPCoM' };

  function buildSession(d, now) {
    const miss = d.missing || [], day = d.day, notes = [];
    const ix = {}; d.index.forEach(function (r) { const k = day10(r.date); if (k) (ix[r.code] = ix[r.code] || {})[k] = r; });
    const chiSo = INDEX.map(function (m) {
      const r = ix[m[0]] && ix[m[0]][day];
      if (!r || !(+r.close > 0) || (!(+r.nmValue > 0) && !(+r.ptValue > 0))) { miss.push(m[1] + (m[0] === 'HNX' && day > '2026-12-23' ? ': ngừng tính sau phiên 23/12/2026, cổ phiếu HNX chuyển sang HOSE từ 28/12/2026' : '')); return null; }
      return { ten: m[1], diem: rnd(+r.close), thay_doi_diem: rnd(+r.change), thay_doi_pct: rnd(+r.pctChange), mo_cua: rnd(+r.open), cao_nhat: rnd(+r.high), thap_nhat: rnd(+r.low), kl_khop_lenh_trieu_cp: rnd(+r.nmVolume / 1e6, 1), gtgd_khop_lenh_ty: ty(+r.nmValue), gtgd_thoa_thuan_ty: ty(+r.ptValue), tong_gtgd_ty: ty(+r.nmValue + +r.ptValue) };
    }).filter(Boolean);

    // Thanh khoản khớp lệnh ba sàn: so phiên trước và trung bình 20 phiên trước đó.
    const days = Object.keys(ix.VNINDEX || {}).filter(function (k) { return +ix.VNINDEX[k].nmValue > 0; }).sort(), i = days.indexOf(day);
    const total = function (k, f) { return Object.keys(BOARDS).reduce(function (s, c) { const r = ix[c] && ix[c][k]; return s + (r ? +r[f] || 0 : 0); }, 0); };
    const back = days.slice(Math.max(0, i - 20), i), avg = back.length === 20 ? back.reduce(function (s, k) { return s + total(k, 'nmValue'); }, 0) / 20 : null, nm = total(day, 'nmValue'), pt = total(day, 'ptValue');
    const thanhKhoan = { gtgd_khop_lenh_ty: ty(nm), gtgd_thoa_thuan_ty: ty(pt), tong_gtgd_ty: ty(nm + pt), so_phien_truoc_pct: i > 0 ? chg(nm, total(days[i - 1], 'nmValue')) : null, so_tb20_phien_pct: chg(nm, avg), pham_vi: 'ba sàn, phần trăm so theo khớp lệnh' };
    if (avg == null) miss.push('Trung bình 20 phiên');

    // Cổ phiếu cả ba sàn.
    const st = d.prices.map(function (r) { return { s: r.code, ex: exOf(r.code, r.floor, day), ref: num(r.basicPrice), c: num(r.close), hi: num(r.ceilingPrice), lo: num(r.floorPrice), v: +r.nmValue || 0, on: +r.nmVolume > 0 }; }).filter(function (r) { return /^[A-Z0-9]{3}$/.test(r.s) && r.ref > 0 && r.c > 0; });
    const live = st.filter(function (r) { return r.on; }), key = function (v) { return Math.round(v * 1000); }, doRong = {};
    ['HOSE', 'HNX', 'UPCoM'].forEach(function (ex) {
      const l = live.filter(function (r) { return r.ex === ex; }); if (!l.length) return;
      const n = function (f) { return l.filter(f).length; };
      doRong[ex] = { tang: n(function (r) { return key(r.c) > key(r.ref); }), giam: n(function (r) { return key(r.c) < key(r.ref); }), dung_gia: n(function (r) { return key(r.c) === key(r.ref); }), tran: n(function (r) { return r.hi > 0 && key(r.c) >= key(r.hi); }), san: n(function (r) { return r.lo > 0 && key(r.c) <= key(r.lo); }) };
    });
    const row = function (r) { return { ma: r.s, san: r.ex, gia_dong: Math.round(r.c * 1000), thay_doi_pct: rnd((r.c / r.ref - 1) * 100), gtgd_ty: ty(r.v) }; };
    const pctOf = function (r) { return r.c / r.ref - 1; }, liquid = live.filter(function (r) { return r.v >= d.min * 1e9; }), top = d.top;
    const manh = { dieu_kien: 'cổ phiếu ba sàn có giá trị khớp lệnh từ ' + d.min + ' tỷ đồng', tang: liquid.filter(function (r) { return pctOf(r) > 0; }).sort(function (a, b) { return pctOf(b) - pctOf(a) || b.v - a.v; }).slice(0, top).map(row), giam: liquid.filter(function (r) { return pctOf(r) < 0; }).sort(function (a, b) { return pctOf(a) - pctOf(b) || b.v - a.v; }).slice(0, top).map(row) };
    const lon = live.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, top).map(row);

    // Tác động lên VN-Index: điểm = VN-Index tham chiếu × (giá − tham chiếu) × số cổ phiếu / tổng vốn hóa HOSE theo giá tham chiếu (như js/impact.js).
    // Số cổ phiếu = vốn hóa / giá đóng cửa của chính ngày có vốn hóa.
    let tacDong = null; const vni = ix.VNINDEX && ix.VNINDEX[day];
    if (d.caps && Object.keys(d.caps).length > 200 && vni) {
      const idx0 = +vni.close - +vni.change, hose = st.filter(function (r) { return r.ex === 'HOSE' && d.caps[r.s] > 0; }), den = hose.reduce(function (s, r) { return s + r.ref * d.caps[r.s]; }, 0);
      const im = hose.map(function (r) { return { ma: r.s, diem: idx0 * (r.c - r.ref) * d.caps[r.s] / den }; }), sum = im.reduce(function (s, x) { return s + x.diem; }, 0);
      const cut = function (dir) { return im.filter(function (x) { return x.diem * dir > 0.005; }).sort(function (a, b) { return dir * (b.diem - a.diem); }).slice(0, top).map(function (x) { return { ma: x.ma, diem: rnd(x.diem) }; }); };
      // Cộng mọi mã phải gần bằng mức thay đổi thật của chỉ số, lệch nhiều thì bỏ để khỏi đưa số sai.
      if (Math.abs(sum - +vni.change) <= Math.max(0.6, Math.abs(+vni.change) * 0.06)) tacDong = { keo_tang: cut(1), keo_giam: cut(-1), tong_moi_ma_diem: rnd(sum), ghi_chu: 'ước tính từ vốn hóa, có thể lệch vài phần trăm điểm so với số của Sở' };
      else miss.push('Mã tác động VN-Index: phép tính lệch ' + rnd(sum - +vni.change) + ' điểm so với chỉ số nên không đưa ra');
    } else miss.push('Mã tác động VN-Index: chưa có vốn hóa');

    // Ngành (phân ngành của web, bình quân theo giá trị giao dịch).
    let nganh = null; const info = VST.universe && VST.universe.info;
    if (info && VST.flow) {
      const l = VST.flow.sectorAgg(live.filter(function (r) { return info[r.s]; }).map(function (r) { return { sector: info[r.s].sector, value: r.v, pct: pctOf(r) * 100 }; })).filter(function (g) { return g.value > 0 && g.pct != null; }), all = l.reduce(function (s, g) { return s + g.value; }, 0);
      nganh = l.sort(function (a, b) { return b.pct - a.pct; }).map(function (g) { return { nganh: g.sector, thay_doi_pct: rnd(g.pct), gtgd_ty: ty(g.value, 0), ty_trong_gtgd_pct: rnd(g.value / all * 100, 1), so_ma_tang: g.up, so_ma_giam: g.down }; });
    } else miss.push('Ngành');

    // Khối ngoại, tự doanh.
    const fday = {}; let etf = null;
    d.foreignTotal.forEach(function (r) { const k = day10(r.tradingDate); if (!k) return; if (TOTALS[r.code]) (fday[k] = fday[k] || {})[TOTALS[r.code]] = r; else if (r.code === 'VNINDEX' && k === day) etf = num(r.netVal); });
    const net = function (k, f) { return Object.keys(fday[k] || {}).reduce(function (s, e) { return s + (+fday[k][e][f] || 0); }, 0); }, some = function (k) { return !!fday[k] && (net(k, 'buyVal') > 0 || net(k, 'sellVal') > 0); };
    let ngoai = null;
    if (some(day)) {
      const sign = Math.sign(net(day, 'netVal')); let run = 0; for (let j = i; j >= 0 && some(days[j]) && Math.sign(net(days[j], 'netVal')) === sign; j--) run++;
      const f = d.foreign.filter(function (r) { return /^[A-Z0-9]{3}$/.test(r.code) && num(r.netVal); }).sort(function (a, b) { return b.netVal - a.netVal; }), g = function (r) { return { ma: r.code, rong_ty: ty(+r.netVal) }; };
      ngoai = { mua_ty: ty(net(day, 'buyVal')), ban_ty: ty(net(day, 'sellVal')), rong_ty: ty(net(day, 'netVal')), theo_san_rong_ty: {}, rong_hose_gom_etf_chung_quyen_ty: ty(etf), so_phien_lien_tiep_cung_chieu: run, mua_rong_nhieu_nhat: f.filter(function (r) { return r.netVal > 0; }).slice(0, top).map(g), ban_rong_nhieu_nhat: f.filter(function (r) { return r.netVal < 0; }).slice(-top).reverse().map(g), pham_vi: 'cổ phiếu, gồm cả thỏa thuận' };
      Object.keys(fday[day]).forEach(function (e) { if (+fday[day][e].buyVal || +fday[day][e].sellVal) ngoai.theo_san_rong_ty[e] = ty(+fday[day][e].netVal); });
    } else miss.push('Khối ngoại');
    let tuDoanh = null; const pi = d.prop.filter(function (r) { return r.code === 'VNINDEX' && (+r.buyingVal || +r.sellingVal); })[0];
    if (pi) {
      const quy = d.prop.filter(function (r) { return r.type === 'ETF' && String(r.floor || 'HOSE').toUpperCase() === 'HOSE'; }), l = d.prop.filter(function (r) { return /^[A-Z0-9]{3}$/.test(r.code) && num(r.netVal); }).sort(function (a, b) { return b.netVal - a.netVal; }), g = function (r) { return { ma: r.code, rong_ty: ty(+r.netVal) }; };
      tuDoanh = { san: 'HOSE', mua_ty: ty(+pi.buyingVal), ban_ty: ty(+pi.sellingVal), rong_ty: ty(+pi.netVal), rong_gom_etf_ty: quy.length ? ty(+pi.netVal + quy.reduce(function (s, r) { return s + (+r.netVal || 0); }, 0)) : null, pham_vi: 'cổ phiếu HOSE, gồm cả thỏa thuận; báo chí thường ghi số gồm ETF', mua_rong_nhieu_nhat: l.filter(function (r) { return r.netVal > 0; }).slice(0, 5).map(g), ban_rong_nhieu_nhat: l.filter(function (r) { return r.netVal < 0; }).slice(-5).reverse().map(g) };
    } else miss.push('Tự doanh: nguồn thường có sau 16 giờ');

    notes.push('Độ rộng chỉ đếm cổ phiếu có khớp lệnh trong phiên, không gồm ETF và chứng quyền. Số tăng đã gồm mã trần, số giảm đã gồm mã sàn.');
    return { phien: day, trang_thai: state(day, now), chi_so: chiSo, thanh_khoan: thanhKhoan, do_rong: doRong, khoi_ngoai: ngoai, tu_doanh: tuDoanh, tac_dong_vnindex: tacDong, tang_giam_manh: manh, gia_tri_giao_dich_lon_nhat: lon, nganh: nganh,
      don_vi: 'điểm; giá trị: tỷ đồng; giá: đồng; thay đổi: %', thieu: miss, luu_y: notes, nguon: SOURCE };
  }

  async function session(a, now) {
    const t = vnNow(now), want = a.ngay == null || a.ngay === '' ? null : day10(a.ngay);
    if (a.ngay && !want) throw bad('Ngày ghi dạng 2026-12-25.');
    if (want && want > t.date) throw bad('Ngày ' + want + ' chưa tới.');
    const top = count(a.so_ma, 10, 30), min = a.gtgd_toi_thieu_ty == null || a.gtgd_toi_thieu_ty === '' ? 5 : +a.gtgd_toi_thieu_ty;
    if (!(min >= 0 && min <= 1000)) throw bad('Giá trị giao dịch tối thiểu phải từ 0 đến 1000 tỷ đồng.');
    const live = !want || want === t.date ? (t.min >= 9 * 60 && t.min < 18 * 60 ? MIN : 10 * MIN) : 6 * HOUR, end = want || t.date;
    const index = await get('vnmarket_prices', 'code:' + INDEX.map(function (x) { return x[0]; }).join(',') + '~date:gte:' + addDays(end, -45) + '~date:lte:' + end, '&sort=date&size=300&fields=code,date,open,high,low,close,change,pctChange,nmVolume,nmValue,ptVolume,ptValue', live);
    const days = index.filter(function (r) { return r.code === 'VNINDEX' && +r.nmValue > 0; }).map(function (r) { return day10(r.date); }).sort(), day = days[days.length - 1];
    if (!day) throw bad('Nguồn chưa có phiên nào tới ngày ' + end + '.');
    if (want && day !== want) throw bad('Ngày ' + want + ' không có phiên giao dịch. Phiên gần nhất trước đó: ' + day + '.');
    const missing = [], before = days[days.length - 2];
    const capRows = function (k) { return get('ratios', 'itemCode:51003~reportDate:' + k, '&size=3000&fields=code,value', live).catch(function () { return []; }); };
    const r = await Promise.all([
      get('stock_prices', 'type:STOCK~date:' + day, '&sort=code&size=3000' + PRICE, live),
      soft(get('foreigns', 'code:' + Object.keys(TOTALS).join(',') + ',VNINDEX~tradingDate:gte:' + addDays(day, -45) + '~tradingDate:lte:' + day, '&sort=tradingDate&size=400', live), missing, 'Tổng khối ngoại'),
      soft(get('foreigns', 'type:STOCK~tradingDate:' + day, '&size=3000&fields=code,netVal', live), missing, 'Khối ngoại từng mã'),
      soft(get('proprietary_trading', 'date:' + day, '&size=1000&fields=code,type,floor,buyingVal,sellingVal,netVal', live), missing, 'Tự doanh từng mã'),
      capRows(day),
    ]);
    // Vốn hóa của phiên đang chạy thường chưa có: dùng phiên trước, chia cho giá đóng cửa phiên đó để ra số cổ phiếu.
    const caps = {}; let cr = r[4], cp = r[0];
    if (cr.length < 300 && before) { cr = await capRows(before); cp = cr.length < 300 ? [] : await get('stock_prices', 'type:STOCK~date:' + before, '&sort=code&size=3000' + PRICE, 6 * HOUR).catch(function () { return []; }); }
    const close = {}; cp.forEach(function (x) { if (+x.close > 0) close[x.code] = +x.close; });
    cr.forEach(function (x) { if (close[x.code] && +x.value > 0) caps[x.code] = +x.value / (close[x.code] * 1000); });
    return buildSession({ day: day, index: index, prices: r[0], foreignTotal: r[1], foreign: r[2], prop: r[3], caps: caps, missing: missing, top: top, min: min }, now);
  }

  // ---------- Danh sách công cụ ----------
  const str = function (d) { return { type: 'string', description: d }; };
  const TOOLS = [
    { name: 'ket_qua_quy', title: 'Kết quả kinh doanh theo quý', run: quarter,
      description: 'Kết quả kinh doanh quý của một cổ phiếu Việt Nam: doanh thu (hoặc thu nhập hoạt động với ngân hàng), lợi nhuận trước thuế, sau thuế, so với quý trước, cùng kỳ, lũy kế từ đầu năm, bốn quý gần nhất, kèm bảng các mục của báo cáo. Đơn vị tỷ đồng.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['ma'], properties: { ma: str('Mã cổ phiếu 3 ký tự, ví dụ VCB'), quy: str('Quý cần xem, dạng Q3/2026. Bỏ trống: quý mới nhất nguồn có'), so_quy: { type: 'integer', minimum: 1, maximum: 12, description: 'Số quý trong bảng chi tiết, mặc định 5' } } } },
    { name: 'gia_dinh_gia', title: 'Giá, thanh khoản và định giá', run: price,
      description: 'Giá phiên gần nhất, thay đổi, thanh khoản, vốn hóa, P/E, P/B, mức cao thấp 52 tuần, khối ngoại của một hoặc nhiều cổ phiếu Việt Nam (tối đa 20 mã một lần).',
      inputSchema: { type: 'object', additionalProperties: false, required: ['ma'], properties: { ma: str('Một hoặc nhiều mã, cách nhau dấu phẩy, ví dụ HPG, SSI, VCB') } } },
    { name: 'so_cuoi_phien', title: 'Số liệu cuối phiên cho bản tin', run: session,
      description: 'Bộ số một phiên của thị trường Việt Nam để viết bản tin: chỉ số, thanh khoản, độ rộng, khối ngoại, tự doanh, mã tác động VN-Index, mã tăng giảm mạnh, giá trị giao dịch lớn nhất, ngành. Mặc định phiên gần nhất; trong giờ giao dịch là số tạm tính.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { ngay: str('Ngày của phiên, dạng 2026-12-25. Bỏ trống: phiên gần nhất'), so_ma: { type: 'integer', minimum: 1, maximum: 30, description: 'Số mã trong mỗi danh sách, mặc định 10' }, gtgd_toi_thieu_ty: { type: 'number', minimum: 0, maximum: 1000, description: 'Chỉ xếp hạng tăng giảm các mã có giá trị khớp lệnh từ mức này (tỷ đồng), mặc định 5' } } } },
  ];
  const GUIDE = 'Số liệu từ web ThảoChi Stock: cổ phiếu và thị trường Việt Nam, chỉ báo kỹ thuật, định giá, tâm lý thị trường, vĩ mô, hàng hóa, chứng quyền, phái sinh VN30, cùng Xếp hạng cơ bản và danh mục giả lập của chủ web. Khi viết từ số liệu này: dùng đúng số và đơn vị đã trả, ghi ngày hoặc kỳ của số liệu; mục nằm trong "thieu" hoặc có giá trị null là nguồn không có, nói rõ là thiếu, không tự điền hay ước lượng; "trang_thai" là đang trong phiên thì nói rõ số tạm tính; đọc "luu_y" trước khi kết luận. Chọn công cụ: một cổ phiếu Việt Nam (lãnh đạo, cổ đông, sự kiện, tin, dòng tiền, khối ngoại, sổ lệnh, báo cáo) là ho_so_ma; đang trong giờ giao dịch mà hỏi tiền đang vào ngành nào, mã nào có biến động, lệnh lớn là trong_phien; cả thị trường (độ rộng, nhiệt kế, ngành, RRG, RS, bảng giá, thỏa thuận) là thi_truong; bản tin soạn sẵn là ban_tin; phân tích sâu một mã (mùa vụ, rủi ro, vì sao tăng giảm, kiểm trước khi mua, định giá) là phan_tich_ma; nhiều mã là phan_tich_nhieu_ma; máy tính vị thế, tích sản là tinh_toan; chạy thử chiến lược là chay_chien_luoc; Mỹ, coin, Forex và vàng là thi_truong_the_gioi, ho_so_the_gioi; danh mục theo dõi, ghi chú, cảnh báo, chiến lược đã lưu của chủ web là cua_toi. Một công cụ có nhiều mục: xem cac_muc_khac trong kết quả rồi gọi thêm, đừng nói web không có khi chưa xem danh sách mục. Chứng quyền: chung_quyen để tra hoặc lọc mã, ban_tin_cw lấy đủ bộ số viết bản tin trong một lượt, phai_sinh cho chênh lệch với VN30, kỳ hạn, khối lượng mở. Giá quá khứ: doc_nen có giá mã Việt Nam từ ngày lên sàn, đọc đúng khoảng chủ web hỏi, không đọc thừa (so_nam, tu_ngay, den_ngay, tu_len_san), không hỏi thì đọc ngắn; đoạn dài dùng nến tuần, tháng. Vẽ lên Đồ thị kỹ thuật của chủ web: doc_nen để đọc nến, doc_net_ve để xem nét đang có, rồi ve_do_thi kèm y_kien (bài kỹ thuật và cơ bản hiện cạnh đồ thị); bài cũ đọc bằng doc_y_kien; luu_y_kien chỉ khi chủ web bảo lưu câu trả lời lên web; chỉ vẽ nét có ý nghĩa, không vẽ đường ngang ở một mức giá, không xóa nét của chủ web khi chưa hỏi.';
  const card = function (t) { return { name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: Object.assign({ title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }, t.annotations) }; };
  VST.mcp = {
    guide: GUIDE, build: { quarter: buildQuarter, prices: buildPrices, session: buildSession }, qBack: qBack, qParse: qParse,
    tools: TOOLS.map(card), host: null,
    kit: { SOURCE: SOURCE, MIN: MIN, HOUR: HOUR, DAY: DAY, iso: iso, vnNow: vnNow, addDays: addDays, num: num, rnd: rnd, ty: ty, chg: chg, bad: bad, day10: day10, get: get, pages: pages, soft: soft, symbol: symbol, symbols: symbols, count: count, state: state, str: str, memo: memo, pool: pool, PRICE: PRICE },
    add: function (list) { list.forEach(function (t) { TOOLS.push(t); VST.mcp.tools.push(card(t)); }); },
    has: function (name) { return TOOLS.some(function (t) { return t.name === name; }); },
    call: function (name, args, now) {
      const t = TOOLS.find(function (x) { return x.name === name; }), a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
      if (!t) return Promise.reject(bad('Không có công cụ "' + String(name).slice(0, 40) + '".'));
      return Promise.resolve().then(function () { return t.run(a, now || Date.now()); });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
