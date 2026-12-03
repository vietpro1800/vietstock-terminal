// Báo cáo phân tích kỹ thuật chi tiết (hàm thuần, không DOM, không mạng; chạy được trong Node).
//   VST.techReport.analyze(bars, opts) → số liệu + nhận định theo luật (không phải mô hình định lượng).
//   VST.techReport.render(report)      → chuỗi HTML trang báo cáo (kèm biểu đồ SVG), in ra PDF bằng trình duyệt.
// bars: nến ngày [{time, open, high, low, close, volume}] tăng dần, giá nghìn đồng (VndirectSource).
// opts: { symbol, name, exchange, index: nến VN-Index, company (số liệu FiinPro của mã), row (kết quả chấm điểm),
//         review (đoạn đánh giá ngắn), foreign: [{time, net}] giá trị mua ròng khối ngoại (đồng) nếu có, cfg }.
// Bố cục 7 mục: I tóm tắt; II vị thế xu hướng (MA, hiệu suất, cấu trúc giá, so với VN-Index); III kháng cự – hỗ trợ;
// IV dòng tiền; V nền cơ bản; VI ba kịch bản; VII kết luận và mốc theo dõi.
// Luật chính:
//   - Kháng cự/hỗ trợ: đỉnh/đáy nền 10–250 phiên, đóng cửa cao nhất 60 phiên, MA20/50/200, giá trần/sàn phiên sau;
//     các mốc cách nhau < cfg.mergePct % được gộp.
//   - Trạng thái: trên MA200 và MA50 > MA200 → xu hướng tăng; dưới MA200 nhưng trên MA20 → hồi kỹ thuật; …
//   - Vùng mua lùi = HT2 – HT1; cắt lỗ = mốc hỗ trợ kế tiếp − 0,2 ATR; mục tiêu = KC2 → KC3; R = lãi kỳ vọng / rủi ro.
//   - Xác suất kịch bản: gốc 35/40/25, cộng trừ theo MA200, MA20, RSI, khối lượng, VN-Index (ghi rõ là ước lượng theo luật).
window.VST = window.VST || {};

(function () {
  const DEFAULTS = {
    mergePct: 0.35,           // gộp mốc giá cách nhau < 0,35%
    maxLevels: 6,             // tối đa số mốc kháng cự / hỗ trợ
    swing: 5,                 // đỉnh/đáy: cao/thấp nhất trong ±5 phiên
    chartBars: 200,           // số nến trên biểu đồ
    windows: [10, 20, 40, 60, 120, 250],
    perf: [1, 5, 20, 60, 252],
  };

  // ---------- Tiện ích ----------
  function fmt(v, d) {
    if (v == null || !isFinite(v)) return '–';
    const neg = v < 0;
    const s = Math.abs(v).toFixed(d == null ? 2 : d);
    const p = s.split('.');
    return (neg ? '−' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : '');
  }
  function sgn(v, d) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d == null ? 2 : d); }
  function pct(v, d) { return v == null ? '–' : sgn(v * 100, d == null ? 2 : d) + '%'; }
  function apct(v, d) { return v == null ? '–' : fmt(Math.abs(v) * 100, d == null ? 2 : d) + '%'; }
  function dateOf(t, full) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (full ? '/' + d.getUTCFullYear() : '');
  }
  function last(a) { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; }
  function mean(a) { const b = a.filter((x) => x != null && isFinite(x)); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function round5(v) { return Math.round(v / 5) * 5; }
  function joinList(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]; }

  // ---------- Phân tích ----------

  function analyze(bars, opts) {
    opts = opts || {};
    const cfg = Object.assign({}, DEFAULTS, opts.cfg || {});
    if (!bars || bars.length < 60) throw new Error('Cần ít nhất 60 phiên giao dịch để lập báo cáo kỹ thuật.');
    const I = VST.indicators;
    const n = bars.length;
    const C = bars.map((b) => b.close), H = bars.map((b) => b.high), L = bars.map((b) => b.low), V = bars.map((b) => b.volume || 0);
    const ma20a = I.sma(C, 20), ma50a = I.sma(C, 50), ma200a = I.sma(C, 200);
    const rsiA = I.rsi(C, 14), atrA = I.atr(H, L, C, 14);
    const b = bars[n - 1], pb = bars[n - 2];
    const close = b.close;
    const ma20 = ma20a[n - 1], ma50 = ma50a[n - 1], ma200 = ma200a[n - 1];
    const rsi = rsiA[n - 1], atr = atrA[n - 1];
    const prevVols = V.slice(Math.max(0, n - 21), n - 1);
    const avgVol20 = mean(prevVols);
    const volRatio = avgVol20 ? b.volume / avgVol20 : null;
    const avgValue20 = mean(bars.slice(Math.max(0, n - 21), n - 1).map((x) => x.close * 1000 * (x.volume || 0)));

    // Hiệu suất.
    const perf = cfg.perf.map(function (k) { return { k: k, v: n - 1 - k >= 0 ? close / C[n - 1 - k] - 1 : null }; });
    const chg1 = close / pb.close - 1;
    // Chuỗi phiên cùng chiều.
    let streak = 0;
    const dir = Math.sign(close - pb.close);
    for (let i = n - 1; i > 0 && Math.sign(C[i] - C[i - 1]) === dir && dir !== 0; i--) streak++;
    const streakStart = n - 1 - streak; // phiên trước chuỗi

    // Nền giá các khung.
    const win = {};
    cfg.windows.concat([252]).forEach(function (k) {
      const s = Math.max(0, n - k);
      let hi = -Infinity, lo = Infinity, hiI = s, loI = s, hc = -Infinity, hcI = s;
      for (let i = s; i < n; i++) {
        if (H[i] > hi) { hi = H[i]; hiI = i; }
        if (L[i] < lo) { lo = L[i]; loI = i; }
        if (C[i] > hc) { hc = C[i]; hcI = i; }
      }
      win[k] = { k: k, hi: hi, lo: lo, hiT: bars[hiI].time, loT: bars[loI].time, hiClose: hc, hiCloseT: bars[hcI].time, full: n >= k,
        pos: hi > lo ? (close - lo) / (hi - lo) : null };
    });

    // Đỉnh / đáy swing (±swing phiên) trong 260 phiên gần nhất.
    const sw = cfg.swing;
    const highs = [], lows = [];
    for (let i = Math.max(sw, n - 260); i < n; i++) {
      const a = Math.max(0, i - sw), z = Math.min(n - 1, i + sw);
      let isH = true, isL = true;
      for (let j = a; j <= z; j++) {
        if (j === i) continue;
        if (H[j] > H[i] || (H[j] === H[i] && j < i)) isH = false;
        if (L[j] < L[i] || (L[j] === L[i] && j < i)) isL = false;
      }
      if (isH) highs.push({ i: i, p: H[i], t: bars[i].time });
      if (isL) lows.push({ i: i, p: L[i], t: bars[i].time });
    }
    const lastHighs = highs.slice(-4), lastLows = lows.slice(-2);
    const lowerHighs = lastHighs.length >= 3 && lastHighs.every((h, i) => i === 0 || h.p < lastHighs[i - 1].p);
    const higherHighs = lastHighs.length >= 3 && lastHighs.every((h, i) => i === 0 || h.p > lastHighs[i - 1].p);
    const higherLow = lastLows.length === 2 ? lastLows[1].p > lastLows[0].p : null;

    // Giá trần / sàn phiên kế tiếp.
    const lim = VST.priceboard ? VST.priceboard.priceLimits(close, opts.exchange || 'HOSE') : { ceil: null, floor: null };
    const band = lim.ceil ? lim.ceil / close - 1 : null;

    // ---- Mốc kháng cự / hỗ trợ ----
    const cands = [];
    const add = (p, kind, label, side) => { if (p > 0 && isFinite(p)) cands.push({ p: p, kind: kind, label: label, side: side }); };
    cfg.windows.forEach(function (k) {
      if (!win[k].full && k > 20) return;
      add(win[k].hi, 'hi', k, 'r');
      add(win[k].lo, 'lo', k, 's');
    });
    if (win[60].full) add(win[60].hiClose, 'hc', 'Đóng cửa cao nhất 60 phiên (' + dateOf(win[60].hiCloseT) + ')', 'r');
    [[ma20, 'MA20'], [ma50, 'MA50'], [ma200, 'MA200']].forEach(function (m) { if (m[0]) add(m[0], 'ma', m[1], m[0] > close ? 'r' : 's'); });
    if (lim.ceil) add(lim.ceil, 'lim', 'Giá trần phiên kế tiếp', 'r');
    if (lim.floor) add(lim.floor, 'lim', 'Giá sàn phiên kế tiếp', 's');
    add(pb.close, 'pc', 'Đóng cửa phiên ' + dateOf(pb.time), pb.close < close ? 's' : 'r');

    function build(side) {
      const list = cands.filter((c) => (side === 'r' ? c.p > close * 1.001 : c.p < close * 0.999))
        .filter((c) => c.side === side || c.kind === 'ma' || c.kind === 'pc')
        .sort((a, z) => (side === 'r' ? a.p - z.p : z.p - a.p));
      const groups = [];
      list.forEach(function (c) {
        const g = groups[groups.length - 1];
        if (g && Math.abs(c.p / g.p - 1) * 100 < cfg.mergePct) g.items.push(c);
        else groups.push({ p: c.p, items: [c] });
      });
      return groups.slice(0, cfg.maxLevels).map(function (g) {
        const ws = g.items.filter((c) => c.kind === 'hi' || c.kind === 'lo').map((c) => c.label);
        const parts = [];
        if (ws.length) {
          const k0 = ws[0];
          parts.push((side === 'r' ? 'Trần nền ' : 'Đáy nền ') + joinList(ws.map(String)) + ' phiên (' +
            dateOf(side === 'r' ? win[k0].hiT : win[k0].loT) + ')');
        }
        g.items.filter((c) => c.kind !== 'hi' && c.kind !== 'lo').forEach(function (c) {
          if (c.kind === 'ma') parts.push(c.label + (c.label === 'MA200' ? ' — ngưỡng quyết định xu hướng lớn' : c.label === 'MA50' ? ' — hỗ trợ/kháng cự động' : ' — ranh giới nhịp ngắn hạn'));
          else parts.push(c.label);
        });
        const price = g.items.some((c) => c.kind === 'ma') ? g.items.find((c) => c.kind === 'ma').p : g.p;
        return { p: price, d: price / close - 1, basis: parts.join('; '), ma: (g.items.find((c) => c.kind === 'ma') || {}).label || null,
          lim: g.items.every((c) => c.kind === 'lim') };
      });
    }
    const res = build('r'), sup = build('s');
    res.forEach((x, i) => { x.name = 'KC ' + (i + 1); });
    sup.forEach((x, i) => { x.name = 'HT ' + (i + 1); });

    // ---- Trạng thái xu hướng ----
    let state;
    if (ma200 && close > ma200 && ma50 > ma200) state = close >= ma20 ? { id: 'up', label: 'XU HƯỚNG TĂNG', sub: 'giá trên các đường MA' } : { id: 'pullback', label: 'ĐIỀU CHỈNH', sub: 'trong xu hướng tăng' };
    else if (ma200 && close < ma200) state = close > ma20 ? { id: 'rebound', label: 'HỒI KỸ THUẬT', sub: 'trong xu hướng giảm' } : { id: 'down', label: 'XU HƯỚNG GIẢM', sub: 'giá dưới các đường MA' };
    else if (!ma200) state = close > ma50 ? { id: 'up', label: 'TĂNG NGẮN HẠN', sub: 'chưa đủ 200 phiên' } : { id: 'down', label: 'GIẢM NGẮN HẠN', sub: 'chưa đủ 200 phiên' };
    else if (ma200 && close > ma200) state = { id: 'recover', label: 'HỒI PHỤC', sub: 'vừa vượt MA200' };
    else state = { id: 'side', label: 'ĐI NGANG', sub: 'quanh MA200' };
    const rsiZone = rsi == null ? '–' : rsi >= 70 ? 'quá mua' : rsi >= 60 ? 'gần vùng quá mua' : rsi > 40 ? 'trung tính' : rsi > 30 ? 'gần vùng quá bán' : 'quá bán';

    // ---- Kế hoạch giao dịch ----
    // Kế hoạch dùng các mốc thật (bỏ giá trần/sàn phiên sau — chỉ là giới hạn biên độ).
    const resP = res.filter((x) => !x.lim), supP = sup.filter((x) => !x.lim);
    const kc1 = resP[0] || null, s1 = supP[0] || null, s2 = supP[1] || null, s3 = supP[2] || null;
    const buyLo = s2 ? s2.p : s1 ? s1.p - 0.5 * atr : close - atr;
    const buyHi = s1 ? s1.p : close - 0.3 * atr;
    const stopBase = s3 ? s3.p : buyLo - atr;
    const stop = Math.min(stopBase, buyLo) - 0.2 * atr;
    const t1 = resP[1] ? resP[1].p : kc1 ? kc1.p + atr : close + 2 * atr;
    const t2 = resP[2] ? resP[2].p : t1 + atr;
    const pivot = ma200 && (close < ma200 || state.id === 'recover') ? { p: ma200, label: 'MA200' } : ma50 ? { p: ma50, label: 'MA50' } : null;
    const mid = (buyLo + buyHi) / 2;
    const rrChase = close > stop ? (t1 - close) / (close - stop) : null;
    const rrPull = mid > stop ? (t1 - mid) / (mid - stop) : null;
    let stance;
    if (state.id === 'up' && rsi < 70) stance = { cls: 'pos', label: 'TÍCH CỰC — NẮM GIỮ, CANH MUA KHI ĐIỀU CHỈNH' };
    else if (state.id === 'down') stance = { cls: 'neg', label: 'TIÊU CỰC — ĐỨNG NGOÀI, CHỜ TẠO ĐÁY' };
    else stance = { cls: 'neu', label: 'TRUNG LẬP — ƯU TIÊN CHỜ NHỊP LÙI, KHÔNG MUA ĐUỔI' };
    const plan = { buyLo: buyLo, buyHi: buyHi, breakout: kc1 ? kc1.p : null, volReq: avgVol20, stop: stop, t1: t1, t2: t2,
      pivot: pivot, mid: mid, rrChase: rrChase, rrPull: rrPull };

    // ---- VN-Index ----
    let idx = null;
    if (opts.index && opts.index.length > 60) {
      const ib = opts.index, m = ib.length, ic = ib.map((x) => x.close), iv = ib.map((x) => x.volume || 0);
      const i20 = last(I.sma(ic, 20)), i200 = last(I.sma(ic, 200));
      idx = {
        close: ic[m - 1], chg20: m > 20 ? ic[m - 1] / ic[m - 21] - 1 : null, ma20: i20, ma200: i200,
        rsi: last(I.rsi(ic, 14)), volRatio: mean(iv.slice(m - 21, m - 1)) ? iv[m - 1] / mean(iv.slice(m - 21, m - 1)) : null,
      };
    }

    // ---- Kịch bản ----
    let pb1 = 35, pb2 = 40, pb3 = 25;
    if (ma200 && close > ma200) { pb1 += 10; pb3 -= 10; }
    if (ma20 && close < ma20) { pb1 -= 10; pb3 += 10; }
    if (rsi >= 65) { pb1 -= 5; pb2 += 5; }
    const candlePos = b.high > b.low ? (close - b.low) / (b.high - b.low) : 0.5;
    if (volRatio > 1.2 && candlePos > 0.7) { pb1 += 5; pb3 -= 5; }
    if (idx && idx.ma20 && idx.close < idx.ma20) { pb1 -= 5; pb3 += 5; }
    [pb1, pb2, pb3] = [pb1, pb2, pb3].map((x) => Math.max(10, x));
    const tot = pb1 + pb2 + pb3;
    pb1 = round5((pb1 / tot) * 100); pb3 = round5((pb3 / tot) * 100); pb2 = 100 - pb1 - pb3;
    const keySup = supP.find((x) => x.ma === 'MA20') || s2 || s1;
    const scenarios = [
      { cls: 'pos', title: 'KỊCH BẢN 1 — BỨT PHÁ KHÁNG CỰ', prob: pb1,
        rows: [
          ['Xác nhận', kc1 ? 'đóng cửa trên ' + fmt(kc1.p) + ' với khối lượng không thấp hơn bình quân 20 phiên (' + fmt(avgVol20, 0) + ' cp).' : 'giá tiếp tục lập đỉnh mới với khối lượng trên bình quân.'],
          ['Mục tiêu', fmt(t1) + (resP[2] ? ' – ' + fmt(resP[2].p) : '') + (resP[3] ? ', kế tiếp là ' + fmt(resP[3].p) : '') + (pivot && pivot.label === 'MA200' ? '. Nếu động lượng duy trì thì hướng tới MA200 tại ' + fmt(ma200) : '') + '.'],
          ['Phủ định', kc1 ? 'đóng cửa trở lại dưới ' + fmt(kc1.p - 1.5 * atr) + ' (kháng cự ' + fmt(kc1.p) + ' trừ 1,5 ATR).' : 'đóng cửa dưới MA20.'],
        ] },
      { cls: 'neu', title: 'KỊCH BẢN 2 — RUNG LẮC TÍCH LŨY (CƠ SỞ)', prob: pb2,
        rows: [
          ['Xác nhận', 'giá dao động trong vùng ' + fmt(keySup ? keySup.p : buyLo) + ' – ' + fmt(kc1 ? kc1.p : close) + ', các nhịp chỉnh được giữ tại ' + (s1 ? fmt(s1.p) : '') + (s2 ? ' hoặc ' + fmt(s2.p) : '') + ', RSI hạ về vùng 50–60.'],
          ['Ý nghĩa', 'nhịp nghỉ để tiêu hóa mức biến động gần đây; tái tạo dư địa động lượng mà không phá cấu trúc đáy.'],
          ['Phủ định', 'đóng cửa trên ' + fmt(kc1 ? kc1.p : close) + ' kèm khối lượng lớn (chuyển sang kịch bản 1) hoặc dưới ' + fmt(keySup ? keySup.p : buyLo) + ' (chuyển sang kịch bản 3).'],
        ] },
      { cls: 'neg', title: 'KỊCH BẢN 3 — ' + (state.id === 'up' || state.id === 'pullback' ? 'ĐIỀU CHỈNH SÂU' : 'HỒI PHỤC THẤT BẠI'), prob: pb3,
        rows: [
          ['Xác nhận', 'đóng cửa dưới ' + (keySup ? fmt(keySup.p) + (keySup.ma ? ' (' + keySup.ma + ')' : '') : fmt(buyLo)) + ' với khối lượng tăng.'],
          ['Mục tiêu giảm', supP.slice(supP.indexOf(keySup) + 1, supP.indexOf(keySup) + 4).map((x) => fmt(x.p)).join(' — ') || fmt(win[250].lo)],
          ['Phủ định', 'lấy lại và giữ được ' + (s1 ? fmt(s1.p) : fmt(close)) + '.'],
        ] },
    ];
    if (win[250].full) scenarios[2].rows.splice(2, 0, ['Cảnh báo', 'thủng ' + fmt(win[250].lo) + ' nghĩa là phá đáy 250 phiên; phía dưới chưa có nền giá tham chiếu.']);

    // ---- P/B phân vị 1 năm (từ VCSH theo quý trong file FiinPro) ----
    let pbStat = null;
    const co = opts.company;
    if (co && co.shares > 0 && co.v && co.v.eq) {
      const eqPts = Object.keys(co.v.eq).map(function (pk) {
        const m = /^(\d{4})(?:Q([1-4]))?$/.exec(pk);
        if (!m) return null;
        const y = +m[1], q = m[2] ? +m[2] : 4;
        return { t: Date.UTC(y, q * 3, 0) / 1000, eq: co.v.eq[pk] };
      }).filter(Boolean).sort((a, z) => a.t - z.t);
      const series = [];
      bars.slice(-250).forEach(function (bb) {
        let e = null;
        for (let i = eqPts.length - 1; i >= 0; i--) if (eqPts[i].t <= bb.time) { e = eqPts[i].eq; break; }
        if (e > 0) series.push((bb.close * 1000 * co.shares) / e);
      });
      if (series.length >= 60) {
        const now = series[series.length - 1];
        const sorted = series.slice().sort((a, z) => a - z);
        const rank = sorted.filter((x) => x <= now).length / sorted.length;
        const med = sorted[Math.floor(sorted.length / 2)];
        pbStat = { now: now, pctile: rank, median: med, priceAtMedian: close * (med / now) };
      }
    }

    // ---- Khối ngoại (nếu có dữ liệu) ----
    let foreign = null;
    const fRows = normalizeForeign(opts.foreign, bars);
    if (fRows.length) {
      const f = fRows.slice(-10);
      const sum = f.reduce((s, x) => s + (x.net || 0), 0);
      const buys = f.filter((x) => x.net > 0).length;
      const top = f.slice().sort((a, z) => Math.abs(z.net) - Math.abs(a.net))[0];
      const last3 = f.slice(-3).reduce((s, x) => s + (x.net || 0), 0);
      foreign = { n: f.length, sum: sum, buys: buys, top: top, last3: last3, from: f[0].time, to: f[f.length - 1].time,
        source: opts.foreignSource || '', stale: f[f.length - 1].time < b.time - 5 * 86400 };
    }

    return {
      symbol: opts.symbol, name: opts.name || '', exchange: opts.exchange || '', date: b.time,
      bar: b, prev: pb, close: close, chg1: chg1, streak: streak, streakStart: bars[streakStart],
      ma20: ma20, ma50: ma50, ma200: ma200, rsi: rsi, rsiZone: rsiZone, atr: atr,
      avgVol20: avgVol20, volRatio: volRatio, avgValue20: avgValue20, candlePos: candlePos,
      perf: perf, win: win, lastHighs: lastHighs, lastLows: lastLows, lowerHighs: lowerHighs, higherHighs: higherHighs, higherLow: higherLow,
      lim: lim, band: band, res: res, sup: sup, kc1: kc1, supP: supP, state: state, stance: stance, plan: plan, idx: idx,
      scenarios: scenarios, pbStat: pbStat, foreign: foreign,
      row: opts.row || null, review: opts.review || null, company: co || null,
      chart: { bars: bars.slice(-cfg.chartBars), ma20: ma20a.slice(-cfg.chartBars), ma50: ma50a.slice(-cfg.chartBars), ma200: ma200a.slice(-cfg.chartBars) },
    };
  }

  // Chuẩn hóa dữ liệu khối ngoại về { time, net (đồng) }. Nguồn chưa rõ đơn vị (unitUnknown): so GT mua với KL mua × giá
  // đóng cửa cùng ngày để biết đơn vị (đồng / nghìn / triệu / tỷ); không so được thì tính net = KL ròng × giá đóng cửa.
  function normalizeForeign(rows, bars) {
    if (!rows || !rows.length) return [];
    const closeAt = {};
    bars.forEach((x) => { closeAt[dateOf(x.time, true)] = x.close; });
    return rows.map(function (r) {
      if (!r || r.time == null) return null;
      if (!r.unitUnknown && r.net != null && isFinite(r.net)) return { time: r.time, net: r.net };
      const c = closeAt[dateOf(r.time, true)];
      if (r.net != null && r.buyVal > 0 && r.buyVol > 0 && c > 0) {
        const ratio = (r.buyVol * c * 1000) / r.buyVal;
        const scale = Math.pow(1000, Math.max(0, Math.round(Math.log10(ratio) / 3)));
        return { time: r.time, net: r.net * scale };
      }
      if (r.netVol != null && c > 0) return { time: r.time, net: r.netVol * c * 1000 };
      return null;
    }).filter(Boolean).sort((a, z) => a.time - z.time);
  }

  // ---------- Văn bản ----------

  function summaryParagraphs(r) {
    const S = r.symbol, out = [];
    const up = r.chg1 > 0;
    // (1) Nhịp hiện tại.
    let s;
    if (r.streak >= 2 && r.streakStart) {
      const g = r.close / r.streakStart.close - 1;
      s = S + ' đang ở phiên thứ ' + r.streak + ' của một nhịp ' + (up ? 'hồi' : 'giảm') + (Math.abs(g) >= 0.07 ? ' mạnh' : '') + ': giá ' +
        (up ? 'tăng' : 'giảm') + ' từ ' + fmt(r.streakStart.close) + ' (' + dateOf(r.streakStart.time) + ') ' + (up ? 'lên' : 'xuống') + ' ' + fmt(r.close) + ', tương đương ' + pct(g) + '';
    } else {
      s = 'Phiên ' + dateOf(r.date, true) + ', ' + S + ' ' + (r.chg1 > 0 ? 'tăng' : r.chg1 < 0 ? 'giảm' : 'đứng giá') + ' ' + apct(r.chg1) + ' về ' + fmt(r.close);
    }
    const above = [], below = [];
    [['MA20', r.ma20], ['MA50', r.ma50]].forEach(function (m) { if (m[1]) (r.close >= m[1] ? above : below).push(m[0] + ' (' + fmt(m[1], 3) + ')'); });
    if (above.length && up) s += ', và đã lấy lại ' + joinList(above);
    else if (below.length) s += ', giá đang nằm dưới ' + joinList(below);
    s += '.';
    if (r.volRatio) {
      s += ' Khối lượng đi kèm ở mức ' + fmt(r.volRatio) + ' lần bình quân 20 phiên';
      if (r.candlePos >= 0.8) s += ' với nến đóng cửa sát đỉnh — bên mua giữ thế chủ động' + (r.volRatio >= 1.1 ? ', dòng tiền thực sự có mặt.' : '.');
      else if (r.candlePos <= 0.2) s += ', nến đóng cửa sát đáy — áp lực bán vẫn chiếm ưu thế.';
      else s += '.';
    }
    out.push(s);

    // (2) Giới hạn ngắn hạn.
    const lims = [];
    const kc1 = r.kc1;
    if (kc1 && kc1.d < 0.03) lims.push('giá chỉ còn cách kháng cự ' + fmt(kc1.p) + ' đúng ' + apct(kc1.d) + (kc1.basis.indexOf('Trần nền') === 0 ? ', và đây là ' + kc1.basis.split(';')[0].toLowerCase() : ''));
    if (r.rsi >= 60) lims.push('RSI14 đã lên ' + fmt(r.rsi, 1) + (r.win[10].pos >= 0.9 ? ' và giá đứng ở ' + fmt(r.win[10].pos * 100, 0) + '% chiều cao nền 10 phiên' : '') + ', gần như không còn khoảng trống kỹ thuật');
    if (r.idx && r.idx.ma20 && r.idx.close < r.idx.ma20) lims.push('chỉ số chung chưa xác nhận — VN-Index nằm dưới MA20' + (r.idx.volRatio ? ' với thanh khoản chỉ bằng ' + fmt(r.idx.volRatio) + ' lần bình quân' : ''));
    if (up && lims.length) out.push('Tuy nhiên biên độ tăng tiếp trong ngắn hạn đang bị giới hạn: ' + lims.map((x, i) => '(' + 'i ii iii iv'.split(' ')[i] + ') ' + x).join('; ') + '.');

    // (3) Bản chất xu hướng.
    const peak = r.win[252].full ? r.close / r.win[252].hi - 1 : null;
    const chain = r.lastHighs.map((h) => fmt(h.p)).join(' → ');
    if (r.state.id === 'rebound' || r.state.id === 'down') {
      let t = 'Về bản chất, ' + (r.state.id === 'rebound' ? 'đây là nhịp hồi kỹ thuật bên trong xu hướng giảm lớn, chưa phải tín hiệu đảo chiều.' : 'cổ phiếu vẫn trong xu hướng giảm.');
      t += ' Giá còn thấp hơn MA200 ' + apct(r.close / r.ma200 - 1) + (peak != null ? ' và thấp hơn đỉnh 252 phiên ' + apct(peak) : '');
      t += r.lowerHighs ? '; chuỗi đỉnh vẫn thấp dần (' + chain + ').' : '.';
      t += ' Điều kiện đủ để nói về đảo chiều là chinh phục và giữ được MA200 tại ' + fmt(r.ma200, 3) + '.';
      out.push(t);
    } else if (r.state.id === 'up' || r.state.id === 'pullback') {
      let t = 'Về bản chất, xu hướng lớn vẫn là tăng: giá trên MA200 ' + apct(r.close / r.ma200 - 1) + ', MA50 nằm trên MA200';
      t += r.higherHighs ? ' và chuỗi đỉnh cao dần (' + chain + ').' : '.';
      if (r.state.id === 'pullback') t += ' Nhịp hiện tại là điều chỉnh về gần MA20/MA50 — vùng thường xuất hiện lực đỡ trong xu hướng tăng.';
      out.push(t);
    } else if (r.state.id === 'recover') {
      out.push('Về bản chất, giá đã vượt MA200 (' + fmt(r.ma200, 3) + ') nhưng MA50 vẫn nằm dưới MA200 — xu hướng lớn đang cải thiện, cần giữ vững MA200 để xác nhận đảo chiều.');
    } else {
      out.push('Về bản chất, giá đang dao động quanh MA200 (' + fmt(r.ma200, 3) + '), xu hướng lớn chưa rõ ràng.');
    }

    // (4) Điểm tích cực / trừ.
    const pos = [];
    if (r.higherLow && r.lastLows.length === 2) pos.push('cấu trúc đáy đã cải thiện (đáy ' + fmt(r.lastLows[1].p) + ' ngày ' + dateOf(r.lastLows[1].t) + ' cao hơn đáy ' + fmt(r.lastLows[0].p) + ' ngày ' + dateOf(r.lastLows[0].t) + ')');
    const p20 = r.perf.find((x) => x.k === 20).v;
    if (r.idx && r.idx.chg20 != null && p20 != null && p20 - r.idx.chg20 > 0.05) pos.push('sức mạnh tương đối vượt trội thị trường (20 phiên ' + pct(p20) + ' so với ' + pct(r.idx.chg20) + ' của chỉ số)');
    if (r.pbStat && r.pbStat.pctile <= 0.3) pos.push('định giá P/B ' + fmt(r.pbStat.now) + ' chỉ nằm ở phân vị ' + fmt(r.pbStat.pctile * 100, 0) + '% trong một năm');
    let t4 = pos.length ? 'Mặt tích cực cần ghi nhận: ' + pos.join(', ') + '.' : '';
    const f = fundamentalsInfo(r);
    if (f.niYoY != null && f.niYoY <= -0.2) t4 += (t4 ? ' ' : '') + 'Nền cơ bản là điểm trừ: LNST ' + f.qLabel + ' ' + (f.ni < 0 ? 'lỗ' : 'giảm ' + apct(f.niYoY, 0) + ' so với cùng kỳ') + '.';
    else if (f.niYoY != null && f.niYoY >= 0.2) t4 += (t4 ? ' ' : '') + 'Nền cơ bản hỗ trợ: LNST ' + f.qLabel + ' tăng ' + apct(f.niYoY, 0) + ' so với cùng kỳ.';
    if (t4) out.push(t4);

    // (5) Hàm ý hành động.
    const p = r.plan;
    if (p.rrChase != null && p.rrPull != null) {
      out.push('Hàm ý hành động: rủi ro/lợi nhuận tại thị giá ' + fmt(r.close) + (p.rrChase < 1.5 ? ' không hấp dẫn' : ' hợp lý') + ' — mua đuổi đạt ' +
        fmt(Math.max(0, p.rrChase)) + 'R tới mục tiêu gần nhất, trong khi mua lùi về ' + fmt(p.mid) + ' đạt ' + fmt(Math.max(0, p.rrPull)) + 'R cho cùng mục tiêu. Chi tiết kịch bản ở Mục VI.');
    }
    return out;
  }

  // LNST quý gần nhất so với cùng kỳ (từ file FiinPro).
  function fundamentalsInfo(r) {
    const co = r.company;
    const out = { ni: null, niYoY: null, qLabel: '' };
    if (!co || !co.v || !co.v.ni) return out;
    const keys = Object.keys(co.v.ni).filter((k) => /Q/.test(k)).sort();
    if (!keys.length) return out;
    const k = keys[keys.length - 1];
    const m = /^(\d{4})Q(\d)$/.exec(k);
    const ni = co.v.ni[k], ni0 = co.v.ni[(+m[1] - 1) + 'Q' + m[2]];
    out.ni = ni; out.qLabel = 'quý ' + m[2] + '/' + m[1];
    if (ni0 > 0 && ni != null) out.niYoY = ni / ni0 - 1;
    // Lũy kế từ đầu năm.
    let s = 0, s0 = 0, ok = true;
    for (let q = 1; q <= +m[2]; q++) {
      const a = co.v.ni[m[1] + 'Q' + q], z = co.v.ni[(+m[1] - 1) + 'Q' + q];
      if (a == null || z == null) { ok = false; break; }
      s += a; s0 += z;
    }
    if (ok && +m[2] > 1) { out.ytd = s; out.ytdYoY = s0 > 0 ? s / s0 - 1 : null; out.ytdLabel = (+m[2] * 3) + ' tháng ' + m[1]; }
    return out;
  }

  // ---------- Biểu đồ SVG ----------

  function chartSvg(r) {
    const W = 800, Hh = 330, padR = 58, padT = 10, priceH = 240, volTop = 258, volH = 62;
    const bars = r.chart.bars;
    const n = bars.length;
    let hi = -Infinity, lo = Infinity, vmax = 0;
    bars.forEach((b) => { hi = Math.max(hi, b.high); lo = Math.min(lo, b.low); vmax = Math.max(vmax, b.volume || 0); });
    [r.chart.ma20, r.chart.ma50, r.chart.ma200].forEach((a) => a.forEach((v) => { if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }));
    const pad = (hi - lo) * 0.05;
    hi += pad; lo -= pad;
    const cw = (W - padR) / n;
    const y = (p) => padT + ((hi - p) / (hi - lo)) * priceH;
    const x = (i) => i * cw + cw / 2;
    let g = '';
    // Lưới + nhãn giá.
    for (let k = 0; k <= 4; k++) {
      const p = lo + ((hi - lo) * k) / 4, yy = y(p);
      g += '<line class="rp-grid" x1="0" x2="' + (W - padR) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '"/>' +
        '<text class="rp-axis" x="' + (W - padR + 4) + '" y="' + (yy + 3).toFixed(1) + '">' + fmt(p) + '</text>';
    }
    // Mốc KC/HT: đường đứt nét; nhãn được dàn ra để không đè nhau (cách nhau tối thiểu 11px).
    const lv = r.res.slice(0, 3).concat(r.sup.slice(0, 3)).filter((l) => l.p <= hi && l.p >= lo)
      .map((l) => ({ l: l, y: y(l.p), cls: l.name.indexOf('KC') === 0 ? 'rp-lv-r' : 'rp-lv-s' }))
      .sort((a, z) => a.y - z.y);
    let lastY = -Infinity;
    lv.forEach(function (o) {
      const yy = o.y.toFixed(1);
      const ty = Math.max(o.y - 2, lastY + 11);
      lastY = ty;
      g += '<line class="' + o.cls + '" x1="0" x2="' + (W - padR) + '" y1="' + yy + '" y2="' + yy + '"/>' +
        '<text class="rp-lvl ' + o.cls + '" x="' + (W - padR - 4) + '" y="' + ty.toFixed(1) + '" text-anchor="end">' + o.l.name.replace(' ', '') + ' ' + fmt(o.l.p) + '</text>';
    });
    // Nến + khối lượng.
    bars.forEach(function (b, i) {
      const up = b.close >= b.open, cls = up ? 'rp-c-up' : 'rp-c-dn';
      const xx = x(i), bw = Math.max(1, cw * 0.65);
      g += '<line class="' + cls + '" x1="' + xx.toFixed(1) + '" x2="' + xx.toFixed(1) + '" y1="' + y(b.high).toFixed(1) + '" y2="' + y(b.low).toFixed(1) + '"/>';
      const top = y(Math.max(b.open, b.close)), h = Math.max(1, Math.abs(y(b.open) - y(b.close)));
      g += '<rect class="' + cls + '" x="' + (xx - bw / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
      if (vmax > 0) {
        const vh = ((b.volume || 0) / vmax) * volH;
        g += '<rect class="' + cls + ' rp-vol" x="' + (xx - bw / 2).toFixed(1) + '" y="' + (volTop + volH - vh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + vh.toFixed(1) + '"/>';
      }
    });
    // MA.
    [['ma20', 'rp-ma20'], ['ma50', 'rp-ma50'], ['ma200', 'rp-ma200']].forEach(function (m) {
      const pts = [];
      r.chart[m[0]].forEach((v, i) => { if (v != null) pts.push(x(i).toFixed(1) + ',' + y(v).toFixed(1)); });
      if (pts.length > 1) g += '<polyline class="' + m[1] + '" points="' + pts.join(' ') + '"/>';
    });
    // Nhãn thời gian.
    for (let k = 0; k < 5; k++) {
      const i = Math.round((k * (n - 1)) / 4);
      g += '<text class="rp-axis" x="' + x(i).toFixed(1) + '" y="' + (Hh - 2) + '" text-anchor="middle">' + dateOf(bars[i].time, true) + '</text>';
    }
    const legend = '<text class="rp-axis" x="4" y="' + (padT + 10) + '">' + esc(r.symbol) + ' · nến ngày · <tspan class="rp-ma20t">MA20</tspan> · <tspan class="rp-ma50t">MA50</tspan> · <tspan class="rp-ma200t">MA200</tspan></text>';
    return '<svg class="rp-chart" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Biểu đồ giá ' + esc(r.symbol) + '">' + g + legend + '</svg>';
  }

  // ---------- HTML ----------

  function table(head, rows, cls) {
    return '<table class="rp-table' + (cls ? ' ' + cls : '') + '"><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((c) => '<td' + (c && c.cls ? ' class="' + c.cls + '"' : '') + '>' + (c && c.html != null ? c.html : esc(c)) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
  }
  const tone = (v) => ({ cls: v > 0 ? 'rp-up' : v < 0 ? 'rp-dn' : '', html: '<b>' + pct(v) + '</b>' });

  function render(r) {
    const p = r.plan;
    const S = esc(r.symbol);
    const kc1 = r.kc1;
    const fi = fundamentalsInfo(r);
    let h = '';
    // Đầu trang.
    h += '<header class="rp-head"><div class="rp-brand">ThảoChi<span>Stock</span> · Phân tích kỹ thuật</div>' +
      '<h1>BÁO CÁO PHÂN TÍCH KỸ THUẬT — ' + S + '</h1>' +
      '<p class="rp-sub"><b>' + esc(r.name || r.symbol) + ' (' + esc(r.exchange) + ': ' + S + ')</b> — Đơn vị giá: nghìn đồng/cổ phiếu</p>' +
      '<p class="rp-date">Dữ liệu cập nhật đến phiên ' + dateOf(r.date, true) + '</p></header>';
    h += '<figure class="rp-fig">' + chartSvg(r) + '</figure>';
    // Ô chỉ số.
    h += '<div class="rp-kpis">' +
      '<div><span>GIÁ ' + dateOf(r.date) + '</span><b>' + fmt(r.close) + '</b><small class="' + (r.chg1 >= 0 ? 'rp-up' : 'rp-dn') + '">' + pct(r.chg1) + ' phiên</small></div>' +
      '<div><span>TRẠNG THÁI</span><b class="rp-state-' + r.state.id + '">' + esc(r.state.label) + '</b><small>' + esc(r.state.sub) + '</small></div>' +
      '<div><span>RSI (14)</span><b>' + fmt(r.rsi, 1) + '</b><small>' + esc(r.rsiZone) + '</small></div>' +
      '<div><span>KLGD PHIÊN</span><b>' + fmt(r.bar.volume / 1e6, 2) + ' tr</b><small>' + (r.volRatio ? fmt(r.volRatio) + '× BQ 20 phiên' : '') + '</small></div></div>';
    // Quan điểm.
    h += '<section class="rp-view rp-' + r.stance.cls + '"><h3>QUAN ĐIỂM KỸ THUẬT: ' + esc(r.stance.label) + '</h3>' +
      '<p><b>Vùng mua lùi ưu tiên:</b> ' + fmt(p.buyLo) + ' – ' + fmt(p.buyHi) +
      (p.breakout ? ' &nbsp;|&nbsp; <b>Mua phá vỡ:</b> đóng cửa &gt; ' + fmt(p.breakout) + ' kèm KL ≥ ' + fmt(p.volReq / 1e6, 1) + ' triệu cp' : '') + '</p>' +
      '<p><b>Cắt lỗ chặt:</b> ' + fmt(p.stop) + ' &nbsp;|&nbsp; <b>Mục tiêu:</b> ' + fmt(p.t1) + ' → ' + fmt(p.t2) +
      (p.pivot ? ' &nbsp;|&nbsp; <b>Mốc ' + (r.close < p.pivot.p ? 'đổi' : 'giữ') + ' xu hướng:</b> ' + p.pivot.label + ' = ' + fmt(p.pivot.p, 3) : '') + '</p></section>';

    // I.
    h += '<h2>I. TÓM TẮT XU HƯỚNG KỸ THUẬT</h2>' + summaryParagraphs(r).map((t) => '<p>' + esc(t).replace(/^(Mặt tích cực cần ghi nhận:|Hàm ý hành động:|Nền cơ bản là điểm trừ:)/, '<b>$1</b>') + '</p>').join('');

    // II.
    h += '<h2 class="rp-break">II. VỊ THẾ XU HƯỚNG</h2><h4>2.1 So với các đường trung bình động</h4>';
    const maRow = (name, v, txtUp, txtDn) => [name, { html: '<b>' + fmt(v, 3) + '</b>' }, v ? tone(r.close / v - 1) : '–', v ? (r.close >= v ? txtUp : txtDn) : 'Chưa đủ dữ liệu'];
    h += table(['Chỉ báo', 'Giá trị', 'Vị thế của giá', 'Diễn giải'], [
      maRow('MA20', r.ma20, 'Đã lấy lại — xu hướng ngắn hạn hồi phục', 'Nằm dưới — áp lực ngắn hạn còn'),
      maRow('MA50', r.ma50, 'Đã lấy lại — là hỗ trợ động gần nhất', 'Chưa lấy lại — đang là kháng cự động'),
      maRow('MA200', r.ma200, 'Trên MA200 — xu hướng dài hạn tăng', 'Chưa chạm — xu hướng dài hạn vẫn giảm'),
      ['RSI14', { html: '<b>' + fmt(r.rsi, 1) + '</b>' }, { cls: r.rsi >= 60 ? 'rp-warn' : r.rsi <= 40 ? 'rp-dn' : '', html: '<b>' + esc(r.rsiZone) + '</b>' },
        r.rsi >= 60 ? 'Dư địa động lượng còn hẹp' : r.rsi <= 30 ? 'Quá bán — có thể xuất hiện nhịp hồi' : 'Động lượng trung tính'],
      ['ATR14', { html: '<b>' + fmt(r.atr, 4) + '</b>' }, apct(r.atr / r.close) + ' thị giá', 'Một phiên biến động bình thường ≈ ' + fmt(r.atr)],
    ]);
    h += '<h4>2.2 Hiệu suất theo khung thời gian</h4>';
    const notes = {
      1: r.streak >= 2 ? 'Phiên thứ ' + r.streak + ' ' + (r.chg1 > 0 ? 'tăng' : 'giảm') + ' liên tiếp' : '',
      20: r.idx && r.idx.chg20 != null && r.perf[2].v != null ? (r.perf[2].v >= r.idx.chg20 ? 'Vượt trội' : 'Kém') + ' VN-Index ' + fmt(Math.abs(r.perf[2].v - r.idx.chg20) * 100) + ' điểm phần trăm' : '',
      252: r.perf[4].v != null ? 'Xu hướng năm: ' + (r.perf[4].v >= 0 ? 'tăng' : 'giảm') : '',
    };
    h += table(['Khung', 'Thay đổi', 'Ghi chú'], r.perf.map((x) => [x.k + ' phiên', x.v == null ? '–' : tone(x.v), notes[x.k] || '']));

    h += '<h4>2.3 Cấu trúc giá</h4><ul class="rp-list">';
    const b = r.bar;
    h += '<li><b>Nến phiên cuối:</b> mở ' + fmt(b.open) + ' — cao ' + fmt(b.high) + ' — thấp ' + fmt(b.low) + ' — đóng ' + fmt(b.close) + '. ' +
      (r.candlePos >= 0.8 ? 'Đóng cửa sát đỉnh nến, bên mua giữ thế chủ động đến cuối phiên.' : r.candlePos <= 0.2 ? 'Đóng cửa sát đáy nến, bên bán chiếm ưu thế.' : 'Đóng cửa giữa thân nến, hai bên giằng co.') +
      ' Biên độ nến ' + fmt(b.high - b.low) + ', tương đương ' + fmt((b.high - b.low) / r.atr, 1) + ' lần ATR14.</li>';
    if (r.lastLows.length === 2) h += '<li><b>Đáy ' + (r.higherLow ? 'sau cao hơn' : 'sau thấp hơn') + ' đáy trước:</b> ' + fmt(r.lastLows[0].p) + ' (' + dateOf(r.lastLows[0].t) + ') → ' + fmt(r.lastLows[1].p) + ' (' + dateOf(r.lastLows[1].t) + '). ' + (r.higherLow ? 'Thay đổi cấu trúc theo hướng tích cực.' : 'Cấu trúc đáy chưa cải thiện.') + '</li>';
    if (r.lastHighs.length >= 2) h += '<li><b>Chuỗi đỉnh ' + (r.lowerHighs ? 'thấp dần' : r.higherHighs ? 'cao dần' : 'đan xen') + ':</b> ' + r.lastHighs.map((x) => fmt(x.p) + ' (' + dateOf(x.t, true) + ')').join(' → ') + '.' + (r.lowerHighs ? ' Chừng nào chuỗi này chưa bị phá, khung lớn vẫn là giảm.' : '') + '</li>';
    h += '<li><b>Vị trí trong nền giá:</b> ' + fmt(r.win[10].pos * 100, 1) + '% chiều cao nền 10 phiên, ' + fmt(r.win[20].pos * 100, 1) + '% nền 20 phiên' +
      (r.win[250].full ? ' và ' + fmt(r.win[250].pos * 100, 1) + '% nền 250 phiên' : '') + '.</li>';
    if (r.lim.ceil) h += '<li><b>Biên độ phiên kế tiếp (' + esc(r.exchange) + ' ±' + fmt(r.band * 100, 0) + '%):</b> giá trần ' + fmt(r.lim.ceil) + ' — giá sàn ' + fmt(r.lim.floor) + '.</li>';
    h += '</ul>';

    if (r.idx) {
      h += '<h4>2.4 So sánh với thị trường chung</h4>';
      const i = r.idx;
      const p20 = r.perf[2].v;
      h += table(['Chỉ tiêu', S, 'VN-Index', 'Nhận xét'], [
        ['Thay đổi 20 phiên', p20 == null ? '–' : tone(p20), tone(i.chg20), p20 != null && i.chg20 != null ? (p20 > i.chg20 + 0.02 ? S + ' mạnh hơn rõ' : p20 < i.chg20 - 0.02 ? S + ' yếu hơn' : 'Tương đương') : ''],
        ['Vị thế so MA20', tone(r.close / r.ma20 - 1), { cls: i.close >= i.ma20 ? 'rp-up' : 'rp-dn', html: (i.close >= i.ma20 ? 'trên' : 'dưới') + ' (' + fmt(i.ma20) + ')' }, i.close >= i.ma20 ? 'Chỉ số đồng thuận' : 'Chỉ số chưa hồi'],
        ['Vị thế so MA200', r.ma200 ? tone(r.close / r.ma200 - 1) : '–', i.ma200 ? { cls: i.close >= i.ma200 ? 'rp-up' : 'rp-dn', html: (i.close >= i.ma200 ? 'trên' : 'dưới') + ' (' + fmt(i.ma200) + ')' } : '–', ''],
        ['RSI14', fmt(r.rsi, 1), fmt(i.rsi, 1), Math.abs(r.rsi - i.rsi) > 10 ? 'Chênh lệch động lượng lớn' : ''],
        ['Thanh khoản/BQ20', { html: '<b>' + fmt(r.volRatio) + '×</b>' }, { html: '<b>' + fmt(i.volRatio) + '×</b>' }, r.volRatio > i.volRatio * 1.3 ? 'Dòng tiền co cụm vào ' + S : ''],
      ]);
      const stronger = p20 != null && i.chg20 != null && p20 > i.chg20;
      h += '<p class="rp-note">→ ' + S + (stronger ? ' là cổ phiếu mạnh hơn thị trường trong nhịp này.' : ' chưa thể hiện sức mạnh vượt trội so với thị trường.') +
        (i.ma20 && i.close < i.ma20 ? ' Khi chỉ số chung còn nằm dưới MA20' + (i.volRatio < 0.8 ? ' và thanh khoản toàn thị trường thấp' : '') + ', một nhịp tăng đơn lẻ khó duy trì lâu nếu không có chỉ số đi cùng.' : '') + '</p>';
    }

    // III.
    h += '<h2 class="rp-break">III. CÁC MỨC KHÁNG CỰ — HỖ TRỢ</h2>';
    h += table(['Loại', 'Mức giá', 'Khoảng cách', 'Cơ sở'],
      r.res.map((x) => [{ cls: 'rp-dn', html: '<b>' + x.name + '</b>' }, { html: '<b>' + fmt(x.p, x.ma ? 3 : 2) + '</b>' }, { cls: 'rp-dn', html: pct(x.d) }, x.basis])
        .concat(r.sup.map((x) => [{ cls: 'rp-up', html: '<b>' + x.name + '</b>' }, { html: '<b>' + fmt(x.p, x.ma ? 3 : 2) + '</b>' }, { cls: 'rp-up', html: pct(x.d) }, x.basis])), 'rp-levels');
    const near = r.res.filter((x) => x.d < 0.15);
    const lvNote = [];
    if (near.length >= 3) lvNote.push('phía trên ' + fmt(near[0].p) + ' là một cụm kháng cự dày đặc — ' + near.length + ' mốc trong biên độ ' + fmt(near[near.length - 1].d * 100, 1) + '%. Nghĩa là ngay cả khi vượt được ' + fmt(near[0].p) + ', đường đi lên vẫn bị chặn nhiều lớp');
    if (r.win[250].full && r.sup.length && r.sup[r.sup.length - 1].p <= r.win[250].lo * 1.005) lvNote.push('phía dưới ' + fmt(r.win[250].lo) + ' chưa có mốc nền giá nào trong dữ liệu 250 phiên, nên nếu thủng mức này sẽ không có điểm tham chiếu để đặt mục tiêu giảm');
    if (lvNote.length) h += '<p class="rp-alert"><b>Lưu ý về mật độ mốc:</b> ' + esc(lvNote.join('. Ngược lại, ')) + '.</p>';

    // IV.
    h += '<h2>IV. DÒNG TIỀN</h2><ul class="rp-list">';
    h += '<li><b>Khối lượng phiên cuối ' + fmt(b.volume, 0) + ' cổ phiếu</b>, gấp ' + fmt(r.volRatio) + ' lần bình quân 20 phiên (' + fmt(r.avgVol20, 0) + '). Giá trị giao dịch bình quân 20 phiên đạt ' + fmt(r.avgValue20 / 1e9, 2) + ' tỷ đồng.</li>';
    const recent = r.chart.bars.slice(-6);
    const upVol = [];
    for (let i = 1; i < recent.length; i++) if (recent[i].close > recent[i - 1].close && recent[i].volume > r.avgVol20) upVol.push(recent[i]);
    if (upVol.length) h += '<li><b>Giá tăng đi kèm khối lượng trên trung bình</b> ở ' + upVol.length + '/5 phiên gần nhất (' + upVol.map((x) => dateOf(x.time)).join(', ') + ') — tín hiệu tích cực về chất lượng nhịp tăng.</li>';
    if (r.idx && r.idx.volRatio) h += '<li><b>' + (r.volRatio > r.idx.volRatio * 1.3 ? 'Dòng tiền vào ' + S + ' mạnh hơn mặt bằng chung.' : 'Dòng tiền vào ' + S + ' tương đương mặt bằng chung.') + '</b> ' + S + ' giao dịch ở ' + fmt(r.volRatio) + ' lần bình quân, thanh khoản VN-Index phiên cuối bằng ' + fmt(r.idx.volRatio) + ' lần.</li>';
    if (kc1) h += '<li><b>Điểm cần quan sát:</b> giá đang ở gần kháng cự ' + fmt(kc1.p) + '. Nếu khối lượng tiếp tục ở mức cao mà giá không vượt được mốc này, đó là dấu hiệu phân phối chứ không còn là tích lũy.</li>';
    if (r.foreign) {
      const f = r.foreign;
      h += '<li><b>Diễn biến NĐTNN:</b> ' + f.n + ' phiên gần nhất ' + (f.sum >= 0 ? 'mua ròng' : 'bán ròng') + ' ' + fmt(Math.abs(f.sum) / 1e9, 1) + ' tỷ đồng (' + f.buys + ' phiên mua ròng); 3 phiên gần nhất ' +
        (f.last3 >= 0 ? 'mua ròng ' : 'bán ròng ') + fmt(Math.abs(f.last3) / 1e9, 1) + ' tỷ; phiên đáng chú ý ' + dateOf(f.top.time) + ' (' + (f.top.net >= 0 ? '+' : '−') + fmt(Math.abs(f.top.net) / 1e9, 1) + ' tỷ)' +
        ' <span class="rp-muted">(từ ' + dateOf(f.from) + ' đến ' + dateOf(f.to, true) + (f.stale ? ', số liệu chưa cập nhật tới phiên gần nhất' : '') + (f.source ? '; nguồn: ' + esc(f.source) : '') + ')</span>.</li>';
    } else {
      h += '<li class="rp-muted"><b>Diễn biến NĐTNN:</b> chưa có dữ liệu.</li>';
    }
    h += '</ul>';

    // V.
    h += '<h2>V. NỀN CƠ BẢN TÁC ĐỘNG ĐẾN KỸ THUẬT</h2>';
    const fr = [];
    if (fi.ni != null) fr.push(['LNST ' + fi.qLabel, { cls: fi.niYoY != null ? (fi.niYoY >= 0 ? 'rp-up' : 'rp-dn') : fi.ni < 0 ? 'rp-dn' : '', html: '<b>' + fmt(fi.ni / 1e9, 0) + ' tỷ' + (fi.niYoY != null ? ', ' + pct(fi.niYoY, 0) + ' svck' : '') + '</b>' },
      fi.niYoY == null ? (fi.ni < 0 ? 'Lỗ — nền cơ bản chưa hỗ trợ.' : '') : fi.niYoY <= -0.2 ? 'Lợi nhuận suy giảm, triệt tiêu khả năng hình thành đà tăng bền có nền cơ bản đỡ.' : fi.niYoY >= 0.2 ? 'Lợi nhuận tăng trưởng mạnh, hỗ trợ xu hướng giá.' : 'Lợi nhuận đi ngang, tác động trung tính.']);
    if (fi.ytd != null) fr.push(['LNST lũy kế ' + fi.ytdLabel, { cls: fi.ytdYoY >= 0 ? 'rp-up' : 'rp-dn', html: '<b>' + fmt(fi.ytd / 1e9, 0) + ' tỷ' + (fi.ytdYoY != null ? ', ' + pct(fi.ytdYoY, 0) + ' svck' : '') + '</b>' }, '']);
    if (r.row) fr.push(['Xếp hạng cơ bản', { html: '<b>' + r.row.rank + ' — ' + fmt(r.row.total, 1) + '/100</b>' }, r.review ? 'Đánh giá chung: ' + r.review.verdict + '.' : '']);
    if (r.pbStat) fr.push(['Định giá P/B', { cls: r.pbStat.pctile <= 0.3 ? 'rp-up' : r.pbStat.pctile >= 0.7 ? 'rp-dn' : '', html: '<b>' + fmt(r.pbStat.now) + ' — phân vị ' + fmt(r.pbStat.pctile * 100, 0) + '%</b>' },
      (r.pbStat.pctile <= 0.3 ? 'Rẻ' : r.pbStat.pctile >= 0.7 ? 'Đắt' : 'Trung bình') + ' so với lịch sử một năm của chính mã (trung vị ' + fmt(r.pbStat.median) + ').']);
    if (r.row && r.row.iv) fr.push(['Giá trị nội tại', { html: '<b>' + fmt(r.row.iv / 1000) + '</b>' }, 'Giá hiện tại ' + (r.close * 1000 < r.row.iv ? 'thấp' : 'cao') + ' hơn ' + apct(r.close * 1000 / r.row.iv - 1, 1) + '.']);
    if (fr.length) h += table(['Yếu tố', 'Số liệu', 'Tác động kỹ thuật'], fr);
    else h += '<p class="rp-muted">Chưa có số liệu cơ bản của mã trong file FiinPro đã nạp.</p>';
    if (r.pbStat && r.ma200) {
      h += '<p><b>Hàm ý đáng lưu ý.</b> Nếu P/B trở lại trung vị một năm là ' + fmt(r.pbStat.median) + ' thì thị giá tương ứng khoảng ' + fmt(r.pbStat.priceAtMedian) +
        ' — ' + (r.pbStat.priceAtMedian > r.ma200 ? 'trên cả MA200. Ràng buộc của nhịp hiện tại không nằm ở định giá, mà ở lợi nhuận và cấu trúc giá.' : 'vẫn dưới MA200. Định giá chưa phải động lực đủ mạnh để đảo chiều xu hướng.') + '</p>';
    }
    if (r.review && r.review.paragraphs && r.review.paragraphs[0]) h += '<p class="rp-quote"><b>Kết quả kinh doanh:</b> ' + esc(r.review.paragraphs[0]) + '</p>';

    // VI.
    h += '<h2>VI. BA KỊCH BẢN CHO CÁC PHIÊN TỚI</h2><p class="rp-muted"><i>Xác suất dưới đây là ước lượng theo luật dựa trên vị thế so với MA20/MA200, RSI, khối lượng và VN-Index. Đây không phải kết quả của một mô hình định lượng.</i></p>';
    r.scenarios.forEach(function (sc) {
      h += '<section class="rp-scn rp-' + sc.cls + '"><h3>● ' + esc(sc.title) + '<span>Xác suất ' + sc.prob + '%</span></h3>' +
        sc.rows.map((x) => '<p><b>' + esc(x[0]) + ':</b> ' + esc(x[1]) + '</p>').join('') + '</section>';
    });

    // VII.
    h += '<h2>VII. KẾT LUẬN VÀ LỊCH THEO DÕI</h2>';
    const concl = [];
    concl.push(S + ' ' + (r.state.id === 'rebound' ? 'đang có nhịp hồi' + (r.volRatio > 1.1 ? ' chất lượng — giá tăng cùng khối lượng' : '') : r.state.id === 'up' ? 'đang trong xu hướng tăng' : r.state.id === 'pullback' ? 'đang điều chỉnh trong xu hướng tăng' : r.state.id === 'down' ? 'vẫn trong xu hướng giảm' : 'đang đi ngang') +
      (r.state.id === 'recover' ? ' sau khi vượt MA200' : '') + (r.higherLow ? ', cấu trúc đáy cải thiện' : '') + '.' +
      (kc1 && kc1.d < 0.05 ? ' Giá đang dừng ngay dưới mốc cản ' + fmt(kc1.p) + (r.rsi >= 60 ? ', với RSI gần vùng quá mua' : '') + '.' : '') +
      (fi.niYoY != null && fi.niYoY <= -0.2 ? ' Nền cơ bản suy yếu rõ.' : '') +
      (r.ma200 && r.close < r.ma200 ? ' Khung lớn vẫn là xu hướng giảm cho tới khi MA200 bị chinh phục.' : ''));
    h += '<p>' + esc(concl[0]) + '</p>';
    h += '<p><b>Quan điểm là ' + esc(r.stance.label.split(' — ')[0].toLowerCase()) + ':</b> ' + esc(r.stance.label.split(' — ')[1] ? r.stance.label.split(' — ')[1].toLowerCase() : '') +
      '. Vị thế mới nên chờ nhịp lùi về ' + fmt(p.buyLo) + '–' + fmt(p.buyHi) + (p.breakout ? ', hoặc chờ xác nhận phá vỡ ' + fmt(p.breakout) + ' kèm khối lượng' : '') + '.</p>';
    const watch = [];
    if (kc1) watch.push([fmt(kc1.p), kc1.basis.split(';')[0] + '. Đóng cửa trên mức này kèm KL ≥ ' + fmt(r.avgVol20 / 1e6, 1) + ' triệu cp → kích hoạt kịch bản 1.']);
    r.supP.slice(0, 3).forEach(function (x, i) {
      watch.push([fmt(x.p, x.ma ? 3 : 2) + (x.ma ? ' (' + x.ma + ')' : ''), i === 0 ? 'Hỗ trợ gần nhất. Lùi về đây là cơ hội mua; đóng cửa dưới đây là cảnh báo đầu tiên.' : x.ma === 'MA20' ? 'Ranh giới của nhịp ngắn hạn. Mất mốc này với khối lượng tăng → chuyển sang kịch bản 3.' : x.basis]);
    });
    if (r.win[250].full) watch.push([fmt(r.win[250].lo), 'Đáy 250 phiên. Thủng mức này là phá cấu trúc dài hạn.']);
    if (r.ma200 && r.close < r.ma200) watch.push([fmt(r.ma200, 3) + ' (MA200)', 'Mốc xác nhận xu hướng lớn đã đảo chiều. Chưa chạm thì mọi nhịp tăng vẫn chỉ là hồi kỹ thuật.']);
    watch.push(['Khối lượng', 'Khối lượng cao mà giá không vượt kháng cự gần nhất là dấu hiệu phân phối, không phải tích lũy.']);
    h += table(['Mốc theo dõi', 'Ý nghĩa và hành động'], watch, 'rp-watch');
    h += '<p class="rp-disc"><b>KHUYẾN CÁO.</b> Báo cáo được tạo tự động từ dữ liệu giá (VNDirect), số liệu tài chính người dùng nạp (FiinPro) và dữ liệu khối ngoại (kho dữ liệu mở vnstock-js hoặc VNDirect, nếu lấy được) theo luật cố định, ' +
        'phục vụ mục đích tham khảo. Các mức giá, xác suất kịch bản là ước lượng theo luật, không phải kết quả của mô hình định lượng và không cấu thành khuyến nghị mua/bán. ' +
      'Giá lịch sử chưa điều chỉnh cổ tức bằng cổ phiếu/chia tách nên MA dài hạn có thể lệch với mã vừa có sự kiện quyền. Nhà đầu tư chịu trách nhiệm với quyết định của mình.</p>';
    return '<article class="rp-paper">' + h + '</article>';
  }

  VST.techReport = { analyze: analyze, render: render, _: { normalizeForeign: normalizeForeign, fmt: fmt, summaryParagraphs: summaryParagraphs, fundamentalsInfo: fundamentalsInfo } };
})();
