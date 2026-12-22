// Hợp đồng tương lai (HĐTL) VN30 — hàm tính thuần, không DOM, không mạng (VST.futures). Chạy được trong Node.
//   lastTradingDay(năm, tháng)  thứ Năm tuần thứ ba của tháng (nghỉ lễ → phiên liền trước, theo VST.marketClock nếu có)
//   contracts(ms)               4 hợp đồng đang niêm yết: tháng gần nhất, tháng kế tiếp, 2 tháng cuối quý gần nhất
//   basisSeries, basisStats     basis = giá HĐTL − VN30 theo phiên / theo phút
//   fairValue                   giá hợp lý theo chi phí vốn: S × e^((r − q) × T)
//   trade, sizing, hedge        máy tính lãi lỗ, số hợp đồng tối đa, phòng hộ danh mục
(function (root) {
  const VST = (root.VST = root.VST || {});
  const DAY = 86400000, VN = 7 * 3600000;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };

  // ---------- Hợp đồng ----------
  // Trả ms 0:00 UTC của ngày giao dịch cuối (dùng như khóa ngày, trục giờ VN).
  function lastTradingDay(year, month) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    let ms = Date.UTC(year, month - 1, 1 + ((4 - first + 7) % 7) + 14);
    const mc = VST.marketClock;
    if (mc && mc.isTradingDay) for (let i = 0; i < 15 && !mc.isTradingDay(ms - VN + 43200000); i++) ms -= DAY;
    return ms;
  }
  // Mã hệ thống KRX: 41I1 + năm (F = 2025, G = 2026, H = 2027, J = 2028…, bỏ I, O, U) + tháng (1–9, A, B, C) + 000.
  const YEARS = 'FGHJKLMNPQRSTVWXYZ';
  function code(year, month, index) { return '41' + (index === 'VN100' ? 'I2' : 'I1') + (YEARS[year - 2025] || '?') + '123456789ABC'[month - 1] + '000'; }
  const ALIAS = ['VN30F1M', 'VN30F2M', 'VN30F1Q', 'VN30F2Q'];

  // Các hợp đồng đang giao dịch lúc ms. Hợp đồng hết hạn sau 14:45 (giờ VN) ngày giao dịch cuối.
  function contracts(ms) {
    const vn = ms + VN, d = new Date(vn);
    let y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    if (vn >= lastTradingDay(y, m) + (14 * 60 + 45) * 60000) { m++; if (m > 12) { m = 1; y++; } }
    const next = (yy, mm) => (mm === 12 ? [yy + 1, 1] : [yy, mm + 1]);
    const list = [[y, m], next(y, m)];
    let q = next(list[1][0], list[1][1]);
    while (list.length < 4) { if (q[1] % 3 === 0) list.push(q); q = next(q[0], q[1]); }
    const today = vn - (vn % DAY);
    return list.map(function (x, i) {
      const last = lastTradingDay(x[0], x[1]);
      return { alias: ALIAS[i], code: code(x[0], x[1]), name: 'VN30F' + pad(x[0] % 100) + pad(x[1]), year: x[0], month: x[1], last: iso(last), days: Math.round((last - today) / DAY) };
    });
  }
  // Số phiên giao dịch còn lại (tính cả hôm nay nếu là ngày giao dịch).
  function sessionsLeft(lastIso, ms) {
    const mc = VST.marketClock, vn = ms + VN, t0 = vn - (vn % DAY), end = Date.parse(lastIso + 'T00:00:00Z');
    let n = 0;
    for (let t = t0; t <= end; t += DAY) { const wd = new Date(t).getUTCDay(); if (mc && mc.isTradingDay ? mc.isTradingDay(t - VN + 43200000) : wd >= 1 && wd <= 5) n++; }
    return n;
  }

  // ---------- Basis ----------
  function fairValue(S, r, q, days) { return S * Math.exp(((r || 0) - (q || 0)) * Math.max(0, days) / 365); }
  // Ghép theo thời điểm nến: [{ time, f, s, basis, pct (basis / chỉ số), vol }]
  function basisSeries(fBars, sBars, daily) {
    const key = daily ? (t) => Math.floor((t * 1000 + VN) / DAY) : (t) => t;
    const by = {};
    (sBars || []).forEach((b) => { by[key(b.time)] = b.close; });
    let lastS = null;
    return (fBars || []).map(function (b) {
      let s = by[key(b.time)];
      if (s == null && !daily) s = lastS; // phút chỉ số không có nến: lấy giá phút trước
      if (s > 0) lastS = s;
      return s > 0 && b.close > 0 ? { time: b.time, f: b.close, s: s, basis: b.close - s, pct: (b.close - s) / s, vol: b.volume || 0 } : null;
    }).filter(Boolean);
  }
  // Basis theo số phiên còn lại tới đáo hạn của hợp đồng tháng gần nhất (chuỗi liên tục F1M):
  // [{ left (0 = đúng ngày đáo hạn), mean, abs (trung bình trị tuyệt đối), n }], chỉ dùng chuỗi theo ngày.
  function byExpiry(series) {
    const g = {};
    series.forEach(function (x) {
      const ms = x.time * 1000, c = contracts(ms - ((ms + VN) % DAY) + 5 * 3600000 + VN)[0], left = sessionsLeft(c.last, ms) - 1;
      if (left < 0) return;
      const q = g[left] || (g[left] = { left: left, sum: 0, abs: 0, n: 0 });
      q.sum += x.basis; q.abs += Math.abs(x.basis); q.n++;
    });
    return Object.keys(g).map((k) => ({ left: g[k].left, mean: g[k].sum / g[k].n, abs: g[k].abs / g[k].n, n: g[k].n })).filter((x) => x.n >= 3).sort((a, b) => b.left - a.left);
  }
  // Ngày đáo hạn trong quá khứ: chỉ số VN30 đi thế nào. bars = nến ngày VN30 (cũ → mới).
  // → { list: [{ date, chg, range, next5 }] mới trước, avg: { chg, abs, range, next5, up }, normal: { abs, range } (các ngày thường cùng giai đoạn) } hoặc null.
  // chg = đóng cửa so hôm trước, range = (cao − thấp) / đóng cửa hôm trước, next5 = 5 phiên sau đó.
  function expiryStudy(bars, count) {
    const at = {}; (bars || []).forEach((b, i) => { at[iso(b.time * 1000 + VN)] = i; });
    if (!bars || bars.length < 60) return null;
    const last = new Date(bars[bars.length - 1].time * 1000 + VN); let y = last.getUTCFullYear(), m = last.getUTCMonth() + 1;
    const list = [], isX = {};
    while (list.length < (count || 36)) {
      const k = iso(lastTradingDay(y, m)), i = at[k];
      if (i >= 1) { const p = bars[i - 1].close, b = bars[i]; isX[i] = 1; list.push({ date: k, chg: b.close / p - 1, range: (b.high - b.low) / p, next5: bars[i + 5] ? bars[i + 5].close / b.close - 1 : null }); }
      if (--m < 1) { m = 12; y--; }
      if (Date.UTC(y, m - 1, 1) < bars[0].time * 1000 - 40 * DAY) break;
    }
    if (list.length < 3) return null;
    const mean = (a) => (a.length ? a.reduce((p, x) => p + x, 0) / a.length : null), from = at[list[list.length - 1].date], nor = [];
    for (let i = from; i < bars.length; i++) if (!isX[i]) nor.push({ abs: Math.abs(bars[i].close / bars[i - 1].close - 1), range: (bars[i].high - bars[i].low) / bars[i - 1].close });
    return { list: list, avg: { chg: mean(list.map((x) => x.chg)), abs: mean(list.map((x) => Math.abs(x.chg))), range: mean(list.map((x) => x.range)), next5: mean(list.filter((x) => x.next5 != null).map((x) => x.next5)), up: list.filter((x) => x.chg > 0).length / list.length },
      normal: { abs: mean(nor.map((x) => x.abs)), range: mean(nor.map((x) => x.range)) } };
  }
  // Thói quen giá của hợp đồng F1 trong quá khứ. bars = nến ngày VN30F1M, spot = nến ngày VN30 (cũ → mới).
  // mode: 'day' (mua mở cửa, bán đóng cửa), 'night' (mua đóng cửa hôm trước, bán mở cửa), 'full' (đóng cửa tới đóng cửa). Bỏ đoạn qua đêm ngay sau ngày đáo hạn vì mã F1 đổi sang kỳ mới.
  // Điều kiện chỉ dùng số liệu biết trước lúc vào lệnh. → { rows: [{ id, label, n, mean (thập phân), up, t, side }], curve: [{ time, day, night, full }] cộng dồn (điểm) }
  function habits(bars, spot, mode, cost) {
    if (!bars || bars.length < 120) return null;
    const isX = {}; { const a = new Date(bars[0].time * 1000 + VN), b = new Date(bars[bars.length - 1].time * 1000 + VN); for (let y = a.getUTCFullYear(), m = a.getUTCMonth() + 1; y * 12 + m <= b.getUTCFullYear() * 12 + b.getUTCMonth() + 1; ) { isX[iso(lastTradingDay(y, m))] = 1; if (++m > 12) { m = 1; y++; } } }
    const day = (b) => iso(b.time * 1000 + VN), sp = {}; (spot || []).forEach((b) => { sp[day(b)] = b.close; });
    const basis = bars.map((b) => { const s = sp[day(b)]; return s ? b.close - s : null; });
    const g = {}, add = (id, r) => { (g[id] = g[id] || []).push(r); }, curve = []; let cd = 0, cn = 0;
    for (let i = 1; i < bars.length; i++) {
      const p = bars[i - 1], b = bars[i], roll = isX[day(p)], night = roll ? null : b.open / p.close - 1, intra = b.close / b.open - 1;
      cd += b.close - b.open; if (!roll) cn += b.open - p.close;
      curve.push({ time: b.time, day: cd, night: cn, full: cd + cn });
      const r = mode === 'night' ? night : mode === 'full' ? (roll ? null : b.close / p.close - 1) : intra; if (r == null || !isFinite(r)) continue;
      add('all', r); add('wd' + new Date(b.time * 1000 + VN).getUTCDay(), r);
      if (i >= 2) { const q = p.close / bars[i - 2].close - 1; if (q > 0.01) add('up1', r); if (q < -0.01) add('dn1', r); }
      if (i > 60) { const a = basis.slice(i - 60, i).filter((x) => x != null), m = a.reduce((x, y) => x + y, 0) / a.length, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / a.length), z = sd > 0 && basis[i - 1] != null ? (basis[i - 1] - m) / sd : 0; if (z > 1.5) add('bz+', r); if (z < -1.5) add('bz-', r); }
      if (i >= 20) { let s = 0; for (let k = i - 20; k < i; k++) s += bars[k].close; add(p.close > s / 20 ? 'ma+' : 'ma-', r); }
      if (mode === 'day' && night != null) { if (night > 0.004) add('gap+', r); if (night < -0.004) add('gap-', r); }
      if (isX[day(b)]) add('exp', r);
    }
    const L = [['all', 'Mọi phiên'], ['wd1', 'Thứ Hai'], ['wd2', 'Thứ Ba'], ['wd3', 'Thứ Tư'], ['wd4', 'Thứ Năm'], ['wd5', 'Thứ Sáu'], ['ma+', 'Hôm trước đóng cửa trên MA20'], ['ma-', 'Hôm trước đóng cửa dưới MA20'], ['up1', 'Sau phiên tăng trên 1%'], ['dn1', 'Sau phiên giảm trên 1%'],
      ['gap+', 'Mở cửa cao hơn trên 0,4%'], ['gap-', 'Mở cửa thấp hơn trên 0,4%'], ['bz+', 'Basis cao bất thường'], ['bz-', 'Basis thấp bất thường'], ['exp', 'Ngày đáo hạn']];
    const px = bars[bars.length - 1].close;
    return { curve: curve, rows: L.filter((x) => g[x[0]] && g[x[0]].length >= 10).map(function (x) {
      const a = g[x[0]], n = a.length, m = a.reduce((p, v) => p + v, 0) / n, sd = Math.sqrt(a.reduce((p, v) => p + (v - m) * (v - m), 0) / (n - 1)), t = sd > 0 ? m / (sd / Math.sqrt(n)) : 0, h = Math.floor(n / 2), avg = (z) => z.reduce((p, v) => p + v, 0) / z.length;
      const same = avg(a.slice(0, h)) * m > 0 && avg(a.slice(h)) * m > 0;
      return { id: x[0], label: x[1], n: n, mean: m, points: m * px, up: a.filter((v) => v > 0).length / n, t: t, side: n >= 30 && Math.abs(t) >= 2 && same && Math.abs(m * px) > (cost || 0) ? (m > 0 ? 'long' : 'short') : null };
    }) };
  }
  // Lưu dần khối lượng mở theo ngày: { 'YYYY-MM-DD': { mã: oi } } (tối đa 120 ngày).
  function addOi(hist, snap) {
    const h = Object.assign({}, hist); if (!snap || !snap.date) return h;
    h[snap.date] = {}; snap.contracts.forEach((c) => { if (c.oi != null) h[snap.date][c.code] = c.oi; });
    Object.keys(h).sort().slice(0, -120).forEach((k) => { delete h[k]; });
    return h;
  }
  // Trung bình, độ lệch chuẩn, z-score, phân vị của basis cuối trong n điểm gần nhất.
  function basisStats(series, n) {
    const a = (n ? series.slice(-n) : series).map((x) => x.basis);
    if (a.length < 5) return null;
    const m = a.reduce((x, y) => x + y, 0) / a.length;
    const sd = Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1));
    const v = a[a.length - 1];
    return { last: v, mean: m, sd: sd, z: sd > 0 ? (v - m) / sd : 0, rank: a.filter((x) => x <= v).length / a.length, min: Math.min.apply(null, a), max: Math.max.apply(null, a),
      positive: a.filter((x) => x > 0).length / a.length, n: a.length };
  }
  function describeBasis(b, S) {
    if (b == null) return '';
    const p = Math.abs(b) / S;
    if (p < 0.001) return 'HĐTL sát chỉ số cơ sở, tâm lý cân bằng.';
    if (b > 0) return p > 0.006 ? 'HĐTL cao hơn hẳn chỉ số: phe mua đang trả thêm nhiều, dễ bị kéo về khi hưng phấn giảm.' : 'HĐTL cao hơn chỉ số: thị trường phái sinh nghiêng về kỳ vọng tăng.';
    return p > 0.006 ? 'HĐTL thấp hơn hẳn chỉ số: phe bán áp đảo hoặc nhu cầu phòng hộ cao; càng gần đáo hạn khoảng cách này càng phải thu hẹp.' : 'HĐTL thấp hơn chỉ số: thị trường phái sinh thận trọng.';
  }

  // ---------- Máy tính ----------
  // o = { side: 'long'|'short', entry, exit, qty, mult, margin (0,2 = 20%), fee (đồng/hợp đồng/chiều), taxRate, call (tỷ lệ tài sản/ký quỹ yêu cầu bị gọi bổ sung) }
  // Thuế mỗi chiều = giá trị hợp đồng × margin / 2 × taxRate. Trả { gross, fees, tax, net, deposit, roe, be, call }
  function trade(o) {
    const sg = o.side === 'short' ? -1 : 1, q = +o.qty, mult = +o.mult || 100000, E = +o.entry, X = +o.exit;
    if (!(q > 0) || !(E > 0)) return null;
    const exit = X > 0 ? X : E;
    const gross = sg * (exit - E) * q * mult;
    const taxOf = (p) => p * q * mult * o.margin / 2 * (o.taxRate || 0);
    const fees = 2 * q * (o.fee || 0), tax = taxOf(E) + taxOf(exit);
    const deposit = E * q * mult * o.margin;
    const cost0 = 2 * q * (o.fee || 0) + 2 * taxOf(E);
    const net = gross - fees - tax;
    // Lỗ làm tài sản ký quỹ còn `call` lần mức ban đầu (bỏ qua thay đổi nhỏ của ký quỹ yêu cầu theo giá).
    const callAt = o.call > 0 && o.call < 1 ? E - sg * deposit * (1 - o.call) / (q * mult) : null;
    return { gross: gross, fees: fees, tax: tax, net: net, deposit: deposit, roe: net / deposit, be: E + sg * cost0 / (q * mult), notional: E * q * mult, call: callAt, zero: E - sg * deposit / (q * mult) };
  }
  // Số hợp đồng: theo ký quỹ (dùng tối đa `use` phần vốn) và theo rủi ro (mất tối đa `risk` phần vốn khi chạm cắt lỗ).
  function sizing(o) {
    const mult = +o.mult || 100000, per = o.price * mult * o.margin;
    if (!(o.capital > 0) || !(per > 0)) return null;
    const byMargin = Math.floor(o.capital * o.use / per);
    const lossPer = o.stop > 0 ? Math.abs(o.price - o.stop) * mult + 2 * (o.fee || 0) : null;
    const byRisk = lossPer > 0 ? Math.floor(o.capital * o.risk / lossPer) : null;
    const n = byRisk == null ? byMargin : Math.min(byMargin, byRisk);
    return { byMargin: byMargin, byRisk: byRisk, n: Math.max(0, n), perMargin: per, lossPer: lossPer, notional: Math.max(0, n) * o.price * mult, leverage: Math.max(0, n) * o.price * mult / o.capital };
  }
  // Phòng hộ: số hợp đồng bán để đưa beta danh mục từ beta về target.
  function hedge(o) {
    const mult = +o.mult || 100000;
    if (!(o.value > 0) || !(o.price > 0)) return null;
    const raw = (o.beta - (o.target || 0)) * o.value / (o.price * mult);
    const n = Math.round(raw);
    const left = o.beta - n * o.price * mult / o.value;
    return { raw: raw, n: n, betaAfter: left, deposit: Math.abs(n) * o.price * mult * o.margin,
      drop: (move) => ({ stocks: o.value * o.beta * move, futures: -n * o.price * mult * move, net: o.value * o.beta * move - n * o.price * mult * move }) };
  }

  // Đọc /stock/exchange/fu của SSI (dán hoặc gọi trong app) → { date, vn30, contracts: [{ code, oi, price, vol, … }] }
  function parseSsi(input) {
    let json = input;
    if (typeof input === 'string') { try { json = JSON.parse(input.slice(input.indexOf('{'), input.lastIndexOf('}') + 1)); } catch (e) { return null; } }
    const list = json && Array.isArray(json.data) ? json.data : null;
    if (!list) return null;
    let date = null, vn30 = null;
    const out = list.filter((o) => o && /^41I1/.test(o.stockSymbol || '')).map(function (o) {
      const d = String(o.tradingDate || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
      if (d && (!date || d > date)) date = d;
      if (+o.vn30Value > 0) vn30 = +o.vn30Value;
      return { code: o.stockSymbol, oi: o.openInterest == null ? null : +o.openInterest, price: +o.matchedPrice || null, ref: +o.refPrice || null, vol: +o.nmTotalTradedQty || 0,
        value: +o.nmTotalTradedValue || 0, bu: +o.stockBUVol || 0, sd: +o.stockSDVol || 0, fBuy: +o.buyForeignQtty || 0, fSell: +o.sellForeignQtty || 0 };
    });
    return out.length ? { date: date, vn30: vn30, contracts: out } : null;
  }

  VST.futures = { ALIAS: ALIAS, lastTradingDay: lastTradingDay, code: code, contracts: contracts, sessionsLeft: sessionsLeft, fairValue: fairValue,
    basisSeries: basisSeries, byExpiry: byExpiry, expiryStudy: expiryStudy, habits: habits, addOi: addOi, basisStats: basisStats, describeBasis: describeBasis, trade: trade, sizing: sizing, hedge: hedge, parseSsi: parseSsi, iso: iso };
  // Khối lượng mở và giao dịch khối ngoại phiên 22/12/2026 (chép từ bảng giá SSI, cùng lý do với js/warrants-data.js).
  VST.futuresSnapshot = { date: '2026-12-22', vn30: 1712.07, contracts: [
    { code: '41I1H1000', oi: 31908, price: 1705, ref: 1708.2, vol: 256554, value: 43733667620000, bu: 123857, sd: 132697, fBuy: 6555, fSell: 5242 },
    { code: '41I1H2000', oi: 222, price: 1705.6, ref: 1705, vol: 413, value: 70218890000, bu: 208, sd: 198, fBuy: 46, fSell: 2 },
    { code: '41I1H3000', oi: 442, price: 1711.9, ref: 1712.4, vol: 55, value: 9376410000, bu: 26, sd: 29, fBuy: 29, fSell: 11 },
    { code: '41I1H6000', oi: 237, price: 1701.1, ref: 1704.1, vol: 88, value: 14958590000, bu: 40, sd: 46, fBuy: 13, fSell: 32 },
  ] };
})(typeof window !== 'undefined' ? window : globalThis);
