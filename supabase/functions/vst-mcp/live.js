// Công cụ MCP: trong_phien (thẻ Radar của trang Tổng quan, khung Tiền đang vào của trang Dòng tiền), tính ngay lúc hỏi: không lịch chạy, không ghi cơ sở dữ liệu.
// Nạp sau own.js. Cách tính là js/flow.js, js/radar.js và ngưỡng ở VST.config (flow, overview.radar) như web. Khác web một chỗ: SSI không nhận kết nối của máy chủ nên giá đi theo nến 1 phút của VNDirect,
// bảng giá và lệnh khớp thật lấy của Vietcap (web.js). Đo 29/12/2026: 60 mã nến phút mất 0,5 giây, bảng giá 60 mã 0,6 giây. Kiểm thử: node tests/mcp-live.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, rnd = K.rnd, bad = K.bad, ty = K.ty, str = K.str, dong = K.dong, F = VST.flow, R = VST.radar;
  const info = function (s) { return VST.universe.info[s] || {}; }, sec = function (day) { return Date.parse(day + 'T00:00:00Z') / 1000 - 7 * 3600; }; // 0 giờ VN của ngày, giây UTC
  const hm = function (t) { const m = F.minuteOfDay(t); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  // Phiên đang xét: hôm nay nếu đã mở cửa mà chưa chốt, không thì phiên đã chốt gần nhất. rows = giá cả sàn của phiên đã chốt gần nhất.
  async function session(now) {
    const t = K.vnNow(now), l = await K.lastDay(now), open = VST.marketClock.isTradingDay(now) && l.date < t.date && t.min >= 9 * 60 + 15;
    return { live: open, day: open ? t.date : l.date, rows: l.rows, last: l.date, state: VST.overview.session(now), waiting: !open && l.date < t.date && VST.marketClock.isTradingDay(now) };
  }
  // Nến 1 phút, nến ngày từng mã: giữ trong bộ nhớ, trong phiên 45 giây.
  const minute = new Map(), daily = new Map();
  async function load(store, syms, day, ttl, get) {
    const need = syms.filter(function (s) { const h = store.get(s); return !h || h.day !== day || Date.now() - h.at > ttl; });
    const got = await K.pool(need, 12, get); need.forEach(function (s, i) { if (!(got[i] instanceof Error)) store.set(s, { day: day, at: Date.now(), v: got[i] }); }); while (store.size > 700) store.delete(store.keys().next().value);
    const o = {}; let n = 0; syms.forEach(function (s) { const h = store.get(s); if (h && h.day === day) { o[s] = h.v; n++; } }); return { by: o, n: n };
  }
  const minutes = function (syms, S) { const t0 = sec(S.day); return load(minute, syms, S.day, S.live ? 45000 : 6 * K.HOUR, function (s) { return K.src.hist.getHistoryRange(s, t0 + 8.5 * 3600, t0 + 15.2 * 3600, '1'); }); };
  const board = function (syms) { return VST.SsiBoardFeed.snapshot(syms).catch(function () { return {}; }); };
  const top = function (S, pick, n) { return Object.keys(S.rows).filter(function (s) { return info(s).sector && S.rows[s].value > 0 && !S.rows[s].halted && pick(s, S.rows[s]); }).sort(function (x, y) { return S.rows[y].value - S.rows[x].value; }).slice(0, n); };
  function markOf(v, label) { if (v == null || v === '') return null; const m = /^(\d{1,2})[:hg](\d{2})?$/.exec(String(v).trim().toLowerCase()); if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw bad(label + ' ghi dạng giờ, ví dụ 10:30.'); return +m[1] * 60 + +(m[2] || 0); }

  const STEP = [600, 630, 660, 690, 810, 840, 870, 885]; // mốc chia dòng tiền trong phiên: 10:00 … 14:30, 14:45
  // ---------- Tiền đang vào (js/flow-page.js: load, itemsAt, renderHot) ----------
  async function flowing(a, now, S, miss) {
    const c = VST.config.flow, san = K.oneOf(a.san, ['tat_ca', 'hose', 'upcom'], 'tat_ca', 'san'), w = K.numOf(a.cua_so_phut, c.windowMin, 1, 240, 'cua_so_phut'), at = markOf(a.moc, 'moc'), k = K.count(a.so_dong, 8, 25);
    const syms = top(S, function (s, r) { return san === 'tat_ca' || (info(s).exchange || r.exchange) === san; }, c.symbols), g = await Promise.all([minutes(syms, S), S.live ? board(syms) : {}]), q = g[1], ser = {}, ref = {}, key = F.dayKey(sec(S.day) + 3600);
    if (g[0].n < syms.length * 0.6) throw new Error('nguồn nến 1 phút chỉ trả ' + g[0].n + '/' + syms.length + ' mã'); if (g[0].n < syms.length) miss.push('Tiền đang vào: thiếu nến phút của ' + (syms.length - g[0].n) + ' mã');
    const nowI = S.live ? F.indexOfTime(now / 1000) : F.N - 1; let noRef = 0;
    syms.forEach(function (s) {
      const x = ser[s] = F.series(g[0].by[s], key), r = S.rows[s], v = q[s];
      if (S.live) { ref[s] = v && v.ref > 0 ? v.ref : v && v.price > 0 ? v.price - v.change : (noRef++, r.close); if (x && v && !v.est && v.totalVol > 0) F.push(x, nowI, v.price, v.totalVol); }
      else { ref[s] = r.ref; if (x) { const n = r.value / F.at(x.val, F.N - 1); if (n > 0.5 && n < 2) F.scale(x, n); } }
    });
    if (noRef > syms.length / 2) miss.push('Tiền đang vào: chưa có giá tham chiếu hôm nay, % thay đổi so với giá đóng cửa phiên trước (lệch ở mã vừa chia cổ tức)');
    const i = at == null ? nowI : Math.min(nowI, F.indexOfMinute(at)), from = Math.max(0, i - w); if (i <= 0) throw bad('Chưa đủ thời gian để so sánh, hỏi lại sau 9:16.');
    const items = function (j) { return syms.map(function (s) { const x = ser[s], val = x ? F.at(x.val, j) : NaN, px = x ? F.at(x.px, j) : NaN, it = { sym: s, sector: info(s).sector, value: val > 0 ? val : 0, px: px, pct: px > 0 && ref[s] > 0 ? (px / ref[s] - 1) * 100 : null }; if (q[s] && q[s].foreign) { it.fBuy = q[s].foreign.buyVal; it.fSell = q[s].foreign.sellVal; } return it; }); };
    const A = items(from), B = items(i), agg = F.sectorAgg(B), win = F.flowWindow(F.sectorAgg(A), agg), each = B.map(function (b, j) { return { s: b.sym, sector: b.sector, v: Math.max(0, b.value - A[j].value), pct: b.pct, move: A[j].px > 0 && b.px > 0 ? (b.px / A[j].px - 1) * 100 : null }; }).sort(function (x, y) { return y.v - x.v; });
    const one = function (x) { return { ma: x.s, tien_vao_ty: ty(x.v), thay_doi_ca_phien_pct: rnd(x.pct), thay_doi_trong_khung_pct: rnd(x.move) }; }, steps = []; for (const e of STEP) { const p = steps.length ? F.indexOfMinute(steps[steps.length - 1].m) : 0, j = Math.min(i, F.indexOfMinute(e)); if (j <= p) break; const r = F.flowWindow(p ? F.sectorAgg(items(p)) : [], F.sectorAgg(items(j))), sum = r.reduce(function (n, x) { return n + x.value; }, 0); steps.push({ m: e, tu: p ? F.label(p) : '09:00', den: F.label(j), tong_ty: ty(sum, 0), dan_dau: r.slice(0, 3).map(function (x) { return x.sector + ' ' + Math.round(x.share) + '%'; }) }); }
    const fr = agg.filter(function (x) { return x.hasForeign; }).sort(function (x, y) { return y.net - x.net; });
    return { tu: F.label(from), den: F.label(i), so_ma: syms.length, tong_tien_vao_ty: ty(win.reduce(function (n, x) { return n + x.value; }, 0)),
      nganh: win.slice(0, k).map(function (r) { return { nganh: r.sector, tien_vao_ty: ty(r.value), ty_trong_pct: rnd(r.share, 1), thay_doi_ca_phien_pct: rnd(r.pct), ma_nhieu_tien_nhat: each.filter(function (x) { return x.sector === r.sector && x.v > 0; }).slice(0, 3).map(one) }; }), ma: each.filter(function (x) { return x.v > 0; }).slice(0, k * 2).map(one), tung_nua_gio: steps.map(function (x) { return { tu: x.tu, den: x.den, tong_ty: x.tong_ty, dan_dau: x.dan_dau }; }),
      khoi_ngoai_theo_nganh: fr.length && at == null ? fr.filter(function (x) { return Math.abs(x.net) >= 1e8; }).map(function (x) { return { nganh: x.sector, mua_ty: ty(x.fBuy), ban_ty: ty(x.fSell), rong_ty: ty(x.net) }; }) : undefined,
      cach_tinh: 'tien_vao = giá trị khớp tăng thêm trong khung giờ (cả lệnh mua lẫn bán), của ' + syms.length + ' mã giá trị giao dịch lớn nhất phiên trước, như trang Dòng tiền; xem cột thay đổi để biết tiền vào lúc giá lên hay xuống' };
  }

  // ---------- Radar (js/overview-page.js: pickRadarSymbols, loadRadarBase, onQuote) ----------
  const KIND = { value: 'gtgd', 'speed-up': 'tang_toc', 'speed-down': 'giam_toc', 'zone-demand': 'vung_cau', 'zone-supply': 'vung_can', 'active-buy': 'mua_chu_dong', 'active-sell': 'ban_chu_dong', 'big-buy': 'lenh_lon', 'big-sell': 'lenh_lon', big: 'lenh_lon' };
  const REAL = 40, WHOLE = 3; // số mã nhiều tiền nhất được xem từng lệnh thật; hỏi tối đa WHOLE mã thì xem từng lệnh cả phiên
  // Chạy lại một chuỗi khớp qua đúng lớp Radar của web. steps: [[ms, tin giá]]; keep(kind) = loại sự kiện được lấy.
  function replay(cfg, sym, base, steps, keep, out) { const r = new R.Radar(cfg); r.setBaseline(sym, base); steps.forEach(function (x) { r.push(x[1], x[0], { quiet: VST.overview.session(x[0]).id !== 'open' }).forEach(function (e) { if (keep(e.kind)) out.push(e); }); }); return r; }
  async function radar(a, now, S, miss) {
    const c = VST.config.overview.radar, noBig = Object.assign({}, c, { big: Object.assign({}, c.big, { minValue: Infinity }) }), asked = a.ma ? K.symbols(a.ma) : null, kinds = a.loai ? K.choose(a.loai, Array.from(new Set(Object.values(KIND))), []) : null, since = markOf(a.tu_luc, 'tu_luc'), n = K.count(a.so_dong, 40, 150);
    let syms = asked; if (!syms) { const own = K.ownCopies ? await K.ownCopies('theo_doi').catch(function () { return []; }) : []; syms = Array.from(new Set(VST.config.priceboard.groups[0].symbols.concat(own.length && Array.isArray(own[0].body.vn) ? own[0].body.vn : [], top(S, function () { return true; }, c.max)))).filter(function (s) { return VST.universe.info[s]; }).slice(0, c.max); }
    const day0 = sec(S.day), today = F.dayKey(day0 + 3600), end = Math.min(now, (day0 + 14.75 * 3600) * 1000), g = await Promise.all([minutes(syms, S), load(daily, syms, S.day, 6 * K.HOUR, function (s) { return K.bars(s, K.addDays(S.day, -c.days), now); }), S.live ? board(syms) : {}]);
    if (g[0].n < syms.length * 0.6) throw new Error('nguồn nến 1 phút chỉ trả ' + g[0].n + '/' + syms.length + ' mã'); if (g[0].n < syms.length) miss.push('Radar: thiếu nến phút của ' + syms.filter(function (s) { return !g[0].by[s]; }).slice(0, 10).join(', '));
    const ev = [], base = {}, busy = [], win = c.active.windowMs, m = K.vnNow(now).min, fresh = S.day === K.vnNow(now).date, stop = !fresh || m >= 870 ? (day0 + 14.5 * 3600) * 1000 : m >= 690 && m < 780 ? (day0 + 11.5 * 3600) * 1000 : now; // stop: lúc khớp lệnh liên tục gần nhất
    syms.forEach(function (s) {
      const b = base[s] = g[1].by[s] ? R.baseline(g[1].by[s], c, today) : null, l = (g[0].by[s] || []).filter(function (x) { return F.dayKey(x.time) === today && x.close > 0; }); let sum = 0, late = 0;
      const steps = l.map(function (x) { sum += x.volume || 0; const t = (x.time + 59) * 1000; if (t > stop - win - 60000 && t <= stop + 60000) late += (x.volume || 0) * x.close * 1000; return [Math.min(t, now), { symbol: s, price: x.close, totalVol: sum }]; });
      replay(noBig, s, b, steps, function (k) { return k !== 'active-buy' && k !== 'active-sell'; }, ev); const q = g[2][s]; if (stop === now && q && !q.est && q.totalVol > sum) late += (q.totalVol - sum) * q.price * 1000; busy.push([s, late]);
    });
    const noBase = syms.filter(function (s) { return !base[s]; }).length; if (noBase) miss.push('Radar: ' + noBase + ' mã chưa đủ nến ngày làm mốc nên không xét khối lượng đột biến, vùng cầu cản');
    // Lệnh lớn, mua bán chủ động: cần từng lệnh khớp thật.
    const whole = asked && asked.length <= WHOLE, real = whole ? asked : fresh ? busy.filter(function (x) { return x[1] >= c.big.minValue; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, REAL).map(function (x) { return x[0]; }) : [], from = whole ? day0 : (stop - win) / 1000; let lost = 0; const cut = [];
    if (real.length) (await K.pool(real, 8, function (s) { return K.ticks(s, now, from); })).forEach(function (t, i) {
      if (t instanceof Error) { lost++; return; } const s = real[i], steps = []; let sum = 0; t.forEach(function (x) { if (F.dayKey(x.time) !== today) return; sum += x.vol; if (x.time >= from) steps.push([x.time * 1000, { symbol: s, price: x.price, vol: x.vol, totalVol: sum, side: x.side }]); }); if (!steps.length) { if (whole) lost++; return; } if (whole && F.minuteOfDay(steps[0][0] / 1000) > 565) cut.push(s + ' từ ' + hm(steps[0][0] / 1000)); // mã quá nhiều lệnh: hết giờ lật trang
      replay(c, s, base[s], steps, function (k) { return /^(active|big)/.test(k); }, ev);
    });
    if (cut.length) miss.push('Radar: chỉ kịp lấy từng lệnh của ' + cut.join(', ')); if (lost) miss.push('Radar: chưa lấy được từng lệnh khớp của ' + lost + ' mã nên thiếu lệnh lớn, mua bán chủ động ở các mã đó'); if (!whole && !fresh) miss.push('Radar: từng lệnh khớp chỉ có trong ngày giao dịch, nên phiên cũ không có lệnh lớn, mua bán chủ động');
    const list = ev.filter(function (e) { return (!kinds || kinds.indexOf(KIND[e.kind]) >= 0) && (since == null || F.minuteOfDay(e.time / 1000) >= since); }).sort(function (x, y) { return y.time - x.time || x.symbol.localeCompare(y.symbol); }), count = {}, per = {};
    list.forEach(function (e) { count[KIND[e.kind]] = (count[KIND[e.kind]] || 0) + 1; per[e.symbol] = (per[e.symbol] || 0) + 1; });
    // Lệnh kê lớn: chỉ có ảnh chụp lúc hỏi, xét bằng đúng phép so của Radar.
    let walls = null; if (S.live) { walls = []; const r = new R.Radar(c); syms.forEach(function (s) { const q = g[2][s]; if (!q || q.est) return; r.setBaseline(s, base[s]); r.push(q, now, { quiet: true }); const w = r.st[s] ? r.st[s].walls : {}; Object.keys(w).forEach(function (k) { walls.push({ ma: s, phia: w[k].side === 'bid' ? 'kê mua (đỡ giá)' : 'kê bán (chặn giá)', gia_dong: dong(w[k].price), khoi_luong: w[k].vol, gia_tri_ty: ty(w[k].value) }); }); });
      if (!Object.keys(g[2]).length) { walls = null; miss.push('Radar: bảng giá không trả lời nên chưa có lệnh kê lớn'); } else walls.sort(function (x, y) { return y.gia_tri_ty - x.gia_tri_ty; }).splice(30); }
    return { den_luc: hm(end / 1000), so_ma_quet: syms.length, so_su_kien: list.length, dem_theo_loai: count, ma_nhieu_su_kien: Object.keys(per).sort(function (x, y) { return per[y] - per[x]; }).slice(0, 8).map(function (s) { return { ma: s, so_su_kien: per[s] }; }),
      su_kien: list.slice(0, n).map(function (e) { return { luc: hm(e.time / 1000), ma: e.symbol, loai: e.label, noi_dung: e.text }; }), lenh_ke_lon_luc_nay: walls || undefined, tung_lenh_that: real.length ? { so_ma: real.length - lost, tu_luc: hm(Math.max(from, day0 + 9 * 3600)) } : undefined,
      cach_tinh: 'Cùng ngưỡng với thẻ Radar trên web, quét lại từ đầu phiên theo từng phút nên không sót lúc web không mở; web xét từng lệnh nên giờ có thể lệch một phút, vài sự kiện chỉ có ở một bên. Lệnh lớn, mua bán chủ động: ' + (whole ? 'cả phiên, theo từng lệnh thật.' : 'trong ' + Math.round(win / 60000) + ' phút khớp liên tục gần nhất (tới ' + hm(stop / 1000) + '), ở các mã đang nhiều tiền nhất; hỏi tối đa ' + WHOLE + ' mã thì có cả phiên.') };
  }

  const MUC = { tien_dang_vao: ['Tiền đang vào', flowing], radar: ['Radar', radar] }, names = Object.keys(MUC);
  async function run(a, now) {
    const ask = K.choose(a.muc, names, names), S = await session(now), miss = [], t = K.vnNow(now), out = await K.parts(ask.map(function (k) { return [k, MUC[k][0], function () { return MUC[k][1](a, now, S, miss); }]; }), miss);
    return Object.assign({ hoi_luc: t.date + ' ' + hm(now / 1000), phien: S.day, trang_thai: S.live ? S.state.label + (S.state.live ? ', số tạm tính' : '') : S.waiting ? 'Phiên ' + t.date + ' chưa đủ số, đây là phiên ' + S.day : 'Phiên đã chốt' }, out, { cac_muc_khac: names.filter(function (x) { return ask.indexOf(x) < 0; }), thieu: miss,
      luu_y: ['Nến 1 phút của nguồn chậm khoảng 1 đến 2 phút so với bảng điện; tính lúc hỏi, hỏi lại sau một phút là có số mới.', 'Lệnh kê xuất hiện rồi bị hủy hay bị ăn hết chỉ thấy được khi mở trang Tổng quan trong phiên; ở đây chỉ có lệnh kê lớn đúng lúc hỏi.'], nguon: 'VNDirect (nến 1 phút, nến ngày), Vietcap (bảng giá, lệnh khớp); cách tính của trang Dòng tiền và thẻ Radar, web ThảoChi Stock' });
  }
  M.sections = Object.assign(M.sections || {}, { trong_phien: names });
  M.add([{ name: 'trong_phien', title: 'Đang diễn ra trong phiên', run: run,
    description: 'Chứng khoán Việt Nam ngay lúc này trong giờ giao dịch (hoặc xem lại phiên gần nhất): tien_dang_vao = ngành và mã đang hút tiền trong 15 phút qua, dòng tiền từng nửa giờ, khối ngoại theo ngành; radar = sự kiện của khoảng 120 mã từ đầu phiên (khối lượng đột biến, tăng tốc, giảm tốc, về vùng cầu, chạm vùng cản, lệnh lớn, mua bán chủ động áp đảo) và lệnh kê lớn lúc này.',
    inputSchema: K.obj({ muc: str('tien_dang_vao, radar. Bỏ trống: cả hai'), cua_so_phut: { type: 'integer', minimum: 1, maximum: 240, description: 'tien_dang_vao: số phút nhìn lại, mặc định 15' }, moc: str('tien_dang_vao: xem tại một giờ đã qua của phiên, ví dụ 10:30'), san: str('tien_dang_vao: tat_ca, hose, upcom'), ma: str('radar: chỉ các mã này, cách nhau dấu phẩy; tối đa 3 mã thì có cả lệnh lớn, mua bán chủ động từ đầu phiên'), loai: str('radar: ' + Array.from(new Set(Object.values(KIND))).join(', ')), tu_luc: str('radar: chỉ sự kiện từ giờ này, ví dụ 13:00'), so_dong: { type: 'integer', minimum: 1, maximum: 150, description: 'Số dòng tối đa của danh sách' } }) }]);
})(typeof window !== 'undefined' ? window : globalThis);
