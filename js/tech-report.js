// Báo cáo phân tích kỹ thuật chi tiết (hàm thuần, không DOM, không mạng; chạy được trong Node).
//   VST.techReport.analyze(bars, opts) → số liệu + nhận định theo luật (không phải mô hình định lượng).
//   VST.techReport.render(report)      → chuỗi HTML trang báo cáo (kèm biểu đồ SVG), in ra PDF bằng trình duyệt.
// bars: nến ngày [{time, open, high, low, close, volume}] tăng dần, giá nghìn đồng (VndirectSource).
// opts: { symbol, name, exchange, index: nến VN-Index, company (số liệu FiinPro của mã), row (kết quả chấm điểm),
//         review (đoạn đánh giá ngắn), foreign: [{time, net}] giá trị mua ròng khối ngoại (đồng) nếu có, cfg }.
//   Mã chưa có file FiinPro: bỏ company, row; fund = { pe, pb, eps, bvps, roe, cap, note } (VST.prAny.fund) cho bảng chỉ tiêu tài chính nếu có.
//   Chỉ số (VN-Index, VN30…): isIndex: true, symbol = tên hiện trên báo cáo, code = mã; đơn vị là điểm, không trần / sàn, không kế hoạch mua bán
//   như cổ phiếu mà nói theo tỷ trọng; index = null nếu chính là VN-Index. Các trang do js/index-report.js dựng (cần nạp file này), market = số liệu toàn thị trường
//   (VST.indexReport.build); câu nhận định dùng chung đổi chữ của cổ phiếu sang chữ của chỉ số ở indexWords().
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
  // Phần KL cả phiên đã khớp nếu nến cuối (time giây) là phiên đang chạy hôm nay theo giờ VN (đường KL trong ngày VST.VOL_CURVE);
  // phiên đã xong / ngày khác / không có đường KL → 1. Dùng để KL phiên cuối so với bình quân 20 phiên cùng giờ.
  function liveShare(time, nowMs) {
    const curve = VST.VOL_CURVE;
    if (!curve || !(time > 0)) return 1;
    const now = new Date(nowMs + 7 * 3600000);
    if (new Date(time * 1000 + 7 * 3600000).toISOString().slice(0, 10) !== now.toISOString().slice(0, 10)) return 1;
    const m = now.getUTCHours() * 60 + now.getUTCMinutes();
    if (m >= curve[curve.length - 1][0]) return 1;
    if (m <= curve[0][0]) return 0;
    for (let k = 1; k < curve.length; k++) {
      const a = curve[k - 1], c = curve[k];
      if (m <= c[0]) return a[1] + (c[1] - a[1]) * (m - a[0]) / (c[0] - a[0]);
    }
    return 1;
  }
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
    const nowMs = opts.now != null ? opts.now * 1000 : Date.now();
    const share = liveShare(b.time, nowMs);
    // Trong phiên: KL so với bình quân 20 phiên cùng giờ; mới đầu phiên (< 10% KL) chưa so.
    const volRatio = avgVol20 && share >= 0.1 ? b.volume / share / avgVol20 : null;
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
    // Sàn vào phiên kế tiếp: mã HNX chuyển sang HOSE từ 28/12/2026 (VST.exchanges).
    const nextEx = VST.exchanges && opts.symbol ? VST.exchanges.next(opts.symbol, opts.exchange || 'hose', bars[bars.length - 1].time) : opts.exchange || 'HOSE';
    const isIndex = !!opts.isIndex;
    const lim = !isIndex && VST.priceboard ? VST.priceboard.priceLimits(close, nextEx) : { ceil: null, floor: null };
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
        rsi: last(I.rsi(ic, 14)), volRatio: (function () {
          const avg = mean(iv.slice(m - 21, m - 1)), sh = liveShare(ib[m - 1].time, nowMs);
          return avg && sh >= 0.1 ? iv[m - 1] / sh / avg : null;
        })(),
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
          ['Xác nhận', 'giá dao động trong vùng ' + fmt(keySup ? keySup.p : buyLo) + ' – ' + fmt(kc1 ? kc1.p : close) + ', các nhịp chỉnh được giữ tại ' + (s1 ? fmt(s1.p) : '') + (s2 ? ' hoặc ' + fmt(s2.p) : '') + (rsi >= 60 ? ', RSI hạ về vùng 50–60.' : rsi < 45 ? ', RSI hồi dần về vùng 45–50.' : ', RSI giữ quanh vùng 45–60.')],
          ['Ý nghĩa', 'nhịp nghỉ để tiêu hóa mức biến động gần đây; tái tạo dư địa động lượng mà không phá cấu trúc đáy.'],
          ['Phủ định', 'đóng cửa trên ' + fmt(kc1 ? kc1.p : close) + ' kèm khối lượng lớn (chuyển sang kịch bản 1) hoặc dưới ' + fmt(keySup ? keySup.p : buyLo) + ' (chuyển sang kịch bản 3).'],
        ] },
      { cls: 'neg', title: 'KỊCH BẢN 3 — ' + (state.id === 'up' || state.id === 'pullback' ? 'ĐIỀU CHỈNH SÂU' : 'HỒI PHỤC THẤT BẠI'), prob: pb3,
        rows: [
          ['Xác nhận', 'đóng cửa dưới ' + (keySup ? fmt(keySup.p) + (keySup.ma ? ' (' + keySup.ma + ')' : '') : fmt(buyLo)) + ' với khối lượng tăng.'],
          ['Mục tiêu giảm', supP.slice(supP.indexOf(keySup) + 1, supP.indexOf(keySup) + 4).map((x) => fmt(x.p)).join(' — ') || (keySup && win[250].lo >= keySup.p * 0.999 ? 'phía dưới chưa có mốc tham chiếu gần; tạm tính 1,5 ATR là quanh ' + fmt(keySup.p - 1.5 * atr) : fmt(win[250].lo)) + '.'],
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

    // ---- P/E, P/B lịch sử (giá đóng cửa / EPS 4 quý, BVPS cuối kỳ đã công bố) ----
    const valHist = co ? valuationHistory(bars, co, cfg.histLagDays == null ? 45 : cfg.histLagDays) : null;

    // ---- Khối ngoại (nếu có dữ liệu) ----
    let foreign = null;
    const fRows = normalizeForeign(opts.foreign, bars);
    if (fRows.length) {
      const f = fRows.slice(-10);
      const sum = f.reduce((s, x) => s + (x.net || 0), 0);
      const buys = f.filter((x) => x.net > 0).length;
      const top = f.slice().sort((a, z) => Math.abs(z.net) - Math.abs(a.net))[0];
      const last3 = f.slice(-3).reduce((s, x) => s + (x.net || 0), 0);
      foreign = { rows: f, n: f.length, sum: sum, buys: buys, top: top, last3: last3, from: f[0].time, to: f[f.length - 1].time,
        source: opts.foreignSource || '', stale: f[f.length - 1].time < b.time - 5 * 86400 };
    }

    // ---- Nhịp giá gần nhất (cho đoạn kết luận): đỉnh 60 phiên → đáy sau đỉnh; nền 20 phiên trước 3 phiên gần nhất ----
    let legHiI = Math.max(0, n - 60);
    for (let i = legHiI; i < n; i++) if (H[i] > H[legHiI]) legHiI = i;
    let legLoI = legHiI;
    for (let i = legHiI; i < n; i++) if (L[i] < L[legLoI]) legLoI = i;
    const baseFrom = Math.max(0, n - 23), baseTo = n - 3;
    const leg = { hi: H[legHiI], hiT: bars[legHiI].time, lo: L[legLoI], loT: bars[legLoI].time, loAgo: n - 1 - legLoI,
      drop: L[legLoI] / H[legHiI] - 1, bounce: close / L[legLoI] - 1,
      baseHi: Math.max.apply(null, H.slice(baseFrom, baseTo)), baseLo: Math.min.apply(null, L.slice(baseFrom, baseTo)) };

    return {
      leg: leg,
      ind: (function () {
        const m = I.macd(C), d = I.dmi(H, L, C, 14);
        const hist = (i) => (m.macd[i] != null && m.signal[i] != null ? m.macd[i] - m.signal[i] : null);
        // Số phiên kể từ lần MACD cắt đường tín hiệu gần nhất (trong 10 phiên); dấu = chiều cắt.
        let cross = null;
        for (let i = n - 1; i > Math.max(0, n - 11); i--) {
          const h1 = hist(i), h0 = hist(i - 1);
          if (h1 == null || h0 == null) break;
          if (h1 > 0 && h0 <= 0) { cross = { dir: 1, ago: n - 1 - i }; break; }
          if (h1 < 0 && h0 >= 0) { cross = { dir: -1, ago: n - 1 - i }; break; }
        }
        return { sma5: last(I.sma(C, 5)), sma100: n >= 100 ? last(I.sma(C, 100)) : null,
          macd: m.macd[n - 1], macdSig: m.signal[n - 1], hist: hist(n - 1), histPrev: hist(n - 2), macdCross: cross,
          rsiPrev: rsiA[n - 6], adx: d.adx[n - 1], pdi: d.plus[n - 1], mdi: d.minus[n - 1] };
      })(),
      isIndex: isIndex, code: opts.code || opts.symbol, fund: opts.fund || null, market: opts.market || null,
      symbol: opts.symbol, name: opts.name || '', exchange: opts.exchange || '', date: b.time,
      created: opts.created != null ? opts.created : Math.floor(Date.now() / 1000), // ngày xuất báo cáo (Unix giây)
      bar: b, prev: pb, close: close, chg1: chg1, streak: streak, streakStart: bars[streakStart],
      ma20: ma20, ma50: ma50, ma200: ma200, rsi: rsi, rsiZone: rsiZone, atr: atr,
      avgVol20: avgVol20, volRatio: volRatio, volLive: share < 1, avgValue20: avgValue20, candlePos: candlePos,
      perf: perf, win: win, lastHighs: lastHighs, lastLows: lastLows, lowerHighs: lowerHighs, higherHighs: higherHighs, higherLow: higherLow,
      lim: lim, band: band, res: res, sup: sup, kc1: kc1, supP: supP, state: state, stance: stance, plan: plan, idx: idx,
      scenarios: scenarios, pbStat: pbStat, foreign: foreign, valHist: valHist,
      texts: opts.texts || null, // { concl, thesis }: đoạn người dùng đã sửa (thay bản tự động)
      row: opts.row || null, review: opts.review || null, valuation: opts.valuation || null, company: co || null, broker: co && co.kind === 'sec' && VST.brokerFund ? VST.brokerFund.info(co, close) : null, brand: opts.brand || null,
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
    const S = r.symbol, out = [], dm = r.isIndex ? 2 : 3;
    const up = r.chg1 > 0;
    // (1) Nhịp hiện tại.
    let s;
    if (r.streak >= 2 && r.streakStart) {
      const g = r.close / r.streakStart.close - 1;
      s = S + ' đang ở phiên thứ ' + r.streak + ' của một nhịp ' + (up ? 'hồi' : 'giảm') + (Math.abs(g) >= 0.07 ? ' mạnh' : '') + ': giá ' +
        (up ? 'tăng' : 'giảm') + ' từ ' + fmt(r.streakStart.close) + ' (' + dateOf(r.streakStart.time) + ') ' + (up ? 'lên' : 'xuống') + ' ' + fmt(r.close) + ', tương đương ' + pct(g) + '';
    } else {
      s = 'Phiên ' + dateOf(r.date, true) + ', ' + S + ' ' + (r.chg1 > 0 ? 'tăng' : r.chg1 < 0 ? 'giảm' : 'đứng giá') + ' ' + apct(r.chg1) + (r.chg1 > 0 ? ' lên ' : ' về ') + fmt(r.close);
    }
    const above = [], below = [];
    [['MA20', r.ma20], ['MA50', r.ma50]].forEach(function (m) { if (m[1]) (r.close >= m[1] ? above : below).push(m[0] + ' (' + fmt(m[1], dm) + ')'); });
    if (above.length && up) s += ', và đã lấy lại ' + joinList(above);
    else if (below.length) s += ', giá đang nằm dưới ' + joinList(below);
    s += '.';
    if (r.volRatio) {
      s += r.volLive ? ' Khối lượng trong phiên đang ở mức ' + fmt(r.volRatio) + ' lần bình quân 20 phiên tính cùng giờ'
        : ' Khối lượng đi kèm ở mức ' + fmt(r.volRatio) + ' lần bình quân 20 phiên';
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
    if (r.idx && r.idx.ma20 && r.idx.close < r.idx.ma20) lims.push('chỉ số chung chưa xác nhận — VN-Index nằm dưới MA20' + (r.idx.volRatio ? ' với thanh khoản ' + (r.idx.volRatio < 1 ? 'chỉ ' : '') + 'bằng ' + fmt(r.idx.volRatio) + ' lần bình quân' : ''));
    if (up && lims.length) out.push('Tuy nhiên biên độ tăng tiếp trong ngắn hạn đang bị giới hạn: ' + lims.map((x, i) => '(' + 'i ii iii iv'.split(' ')[i] + ') ' + x).join('; ') + '.');

    // (3) Bản chất xu hướng.
    const peak = r.win[252].full ? r.close / r.win[252].hi - 1 : null;
    const chain = r.lastHighs.map((h) => fmt(h.p)).join(' → ');
    if (!r.ma200) {
      out.push('Về bản chất, mã chưa đủ 200 phiên giao dịch nên chưa xét được xu hướng lớn; trong ngắn hạn giá đang nằm ' + (r.state.id === 'up' ? 'trên' : 'dưới') + ' MA50' + (r.ma50 ? ' (' + fmt(r.ma50, dm) + ')' : '') + '.');
    } else if (r.state.id === 'rebound' || r.state.id === 'down') {
      let t = 'Về bản chất, ' + (r.state.id === 'rebound' ? 'đây là nhịp hồi kỹ thuật bên trong xu hướng giảm lớn, chưa phải tín hiệu đảo chiều.' : 'cổ phiếu vẫn trong xu hướng giảm.');
      t += ' Giá còn thấp hơn MA200 ' + apct(r.close / r.ma200 - 1) + (peak != null ? ' và thấp hơn đỉnh 252 phiên ' + apct(peak) : '');
      t += r.lowerHighs ? '; chuỗi đỉnh vẫn thấp dần (' + chain + ').' : '.';
      t += ' Điều kiện đủ để nói về đảo chiều là chinh phục và giữ được MA200 tại ' + fmt(r.ma200, dm) + '.';
      out.push(t);
    } else if (r.state.id === 'up' || r.state.id === 'pullback') {
      let t = 'Về bản chất, xu hướng lớn vẫn là tăng: giá trên MA200 ' + apct(r.close / r.ma200 - 1) + ', MA50 nằm trên MA200';
      t += r.higherHighs ? ' và chuỗi đỉnh cao dần (' + chain + ').' : '.';
      if (r.state.id === 'pullback') t += ' Nhịp hiện tại là điều chỉnh về gần MA20/MA50 — vùng thường xuất hiện lực đỡ trong xu hướng tăng.';
      out.push(t);
    } else if (r.state.id === 'recover') {
      out.push('Về bản chất, giá đã vượt MA200 (' + fmt(r.ma200, dm) + ') nhưng MA50 vẫn nằm dưới MA200 — xu hướng lớn đang cải thiện, cần giữ vững MA200 để xác nhận đảo chiều.');
    } else {
      out.push('Về bản chất, giá đang dao động quanh MA200 (' + fmt(r.ma200, dm) + '), xu hướng lớn chưa rõ ràng.');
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
    if (r.isIndex) {
      if (p.t1 > r.close && p.stop < r.close) {
        out.push('Hàm ý hành động: từ mức ' + fmt(r.close) + ', dư địa tới mục tiêu gần nhất ' + fmt(p.t1) + ' là ' + apct(p.t1 / r.close - 1) + ', khoảng cách xuống ngưỡng hạ tỷ trọng ' + fmt(p.stop) + ' là ' +
          apct(p.stop / r.close - 1) + (p.rrChase < 1.5 ? '; nâng tỷ trọng cổ phiếu ở vùng ' + fmt(p.buyLo) + ' – ' + fmt(p.buyHi) + ' hợp lý hơn mua đuổi' : '; tương quan này đang nghiêng về phía có lợi') + '.');
      }
    } else if (p.rrChase != null && p.rrPull != null) {
      out.push('Hàm ý hành động: rủi ro/lợi nhuận tại thị giá ' + fmt(r.close) + (p.rrChase < 1.5 ? ' không hấp dẫn' : ' hợp lý') + ' — mua đuổi đạt ' +
        fmt(Math.max(0, p.rrChase)) + 'R tới mục tiêu gần nhất, trong khi mua lùi về ' + fmt(p.mid) + ' đạt ' + fmt(Math.max(0, p.rrPull)) + 'R cho cùng mục tiêu. Chi tiết kịch bản ở Mục VI.');
    }
    return out;
  }

  // ---------- Kết luận kiểu bản tin CTCK (3 đoạn) ----------
  // (1) bối cảnh nhịp giá: từ đâu về đâu, vị trí so với MA, thanh khoản, mốc cần vượt;
  // (2) động lượng (MACD, histogram, RSI) + vùng hỗ trợ / vùng cản + mục tiêu nếu vượt;
  // (3) hành động: vùng canh mua, điều kiện gia tăng tỷ trọng, mục tiêu gần/xa, ngưỡng cắt lỗ.
  // Vùng giá = mốc ± ~0,3 ATR (1–3% giá), làm tròn theo bậc giá; số liệu khớp kế hoạch giao dịch (r.plan).
  function priceStep(p) { return p < 10 ? 0.05 : p < 50 ? 0.1 : p < 600 ? 0.5 : 1; } // từ 600: chỉ số (điểm)
  function rp(v) { const st = priceStep(v); return Math.round(v / st) * st; }
  function fz(v) { return fmt(rp(v), 2).replace(/,?0+$/, ''); }
  function zoneOf(lo, hi, r) {
    const w = Math.min(0.03 * r.close, Math.max(0.01 * r.close, 0.3 * (r.atr || 0)));
    if (hi == null) { lo = lo - w / 2; hi = lo + w; }
    let a = rp(Math.min(lo, hi)), b = rp(Math.max(lo, hi));
    if (b === a) b = rp(a + priceStep(a));
    return { lo: a, hi: b, text: fz(a) + '–' + fz(b) };
  }
  function maNear(r, lo, hi) {
    const I = r.ind || {}, out = [];
    [['MA5', I.sma5], ['MA20', r.ma20], ['MA50', r.ma50], ['MA100', I.sma100], ['MA200', r.ma200]].forEach(function (m) {
      if (m[1] && m[1] >= lo * 0.99 && m[1] <= hi * 1.01) out.push(m[0]);
    });
    return out;
  }
  function conclusion(r) {
    const S = r.symbol, I = r.ind || {}, p = r.plan, lg = r.leg || {};
    const vr = r.volRatio || 0;
    const volTxt = vr >= 1.8 ? 'thanh khoản gia tăng đột biến' : vr >= 1.2 ? 'thanh khoản cải thiện' : vr && vr < 0.7 ? 'thanh khoản còn thấp' : '';
    const kc1 = r.kc1, kc2 = (r.res || []).filter((x) => !x.lim)[1] || null;
    const resZ = kc1 ? zoneOf(kc1.p, kc2 && kc2.p / kc1.p - 1 < 0.035 ? kc2.p : null, r) : null;
    const s1 = r.supP[0] || null, s2 = r.supP[1] || null;
    const supZ = s1 ? zoneOf(s1.p, s2 && 1 - s2.p / s1.p < 0.035 ? s2.p : null, r) : null;
    const below = [['MA20', r.ma20], ['MA50', r.ma50], ['MA200', r.ma200]].filter((m) => m[1] && r.close < m[1]).map((m) => m[0]);
    const above = [['MA20', r.ma20], ['MA50', r.ma50], ['MA100', I.sma100], ['MA200', r.ma200]].filter((m) => m[1] && r.close >= m[1]).map((m) => m[0]);
    // Mục tiêu: các mốc kháng cự phía trên vùng cản (vùng cản đã gộp KC1–KC2 thì bỏ KC2); thiếu thì dùng kế hoạch.
    const tg = (r.res || []).filter((x) => !x.lim && (!resZ || x.p > resZ.hi * 1.01)).map((x) => x.p);
    if (!tg.length) tg.push(p.t1);
    if (tg.length < 2 && p.t2 > tg[0]) tg.push(p.t2);
    const out = [];

    // (1) Bối cảnh.
    let a, why, but;
    const isBreak = r.close > lg.baseHi && vr >= 1.2 && lg.baseHi / lg.baseLo - 1 < 0.15;
    const corr = lg.drop <= -0.08 && lg.loAgo <= 40;
    const legTxt = 'Sau nhịp điều chỉnh từ vùng ' + zoneOf(lg.hi, null, r).text + ' về quanh ' + zoneOf(lg.lo, null, r).text;
    if (r.state.id === 'up' && !isBreak) {
      const nearHi = r.win[20].pos >= 0.85;
      a = S + ' duy trì xu hướng tăng khi giá ' + (nearHi ? 'tiến lên ' : 'giữ quanh ') + fz(r.close) + (above.length ? ', nằm trên các đường ' + joinList(above) : '') + (volTxt ? ' với ' + volTxt : '') + '.';
      why = nearHi ? ' Diễn biến này cho thấy dòng tiền vẫn chủ động nâng đỡ cổ phiếu.' : ' Cấu trúc tăng vẫn được bảo toàn dù đà tăng ngắn hạn đang chậm lại.';
    } else if (isBreak) {
      a = 'Sau giai đoạn tích lũy quanh vùng ' + zoneOf(lg.baseLo, lg.baseHi, r).text + ', ' + S + ' đang cho thấy tín hiệu tích cực khi giá bứt phá khỏi nền tích lũy' +
        (above.length ? ' và vượt lên trên ' + joinList(above) : '') + ' với ' + (volTxt || 'thanh khoản gia tăng') + '.';
      why = ' Diễn biến này cho thấy dòng tiền đang quay trở lại, hỗ trợ khả năng hình thành nhịp tăng mới.';
    } else if (corr && lg.bounce >= 0.03) {
      const maPos = r.ma20 ? (r.close >= r.ma20 ? 'vượt lên trên đường MA20' : r.close >= r.ma20 * 0.98 ? 'tiệm cận đường MA20' : 'vẫn nằm dưới đường MA20') : '';
      a = legTxt + ', ' + S + ' đang cho thấy tín hiệu hồi phục khi giá bật tăng lên ' + fz(r.close) + (maPos ? ' và ' + maPos : '') + (volTxt ? ', ' + volTxt : '') + '.';
      why = ' Diễn biến này cho thấy lực cầu bắt đáy đang cải thiện, giúp cổ phiếu từng bước lấy lại trạng thái cân bằng.';
    } else if (corr) {
      a = legTxt + ', ' + S + ' đang có dấu hiệu tìm điểm cân bằng tại vùng hỗ trợ.' +
        (r.chg1 > 0 ? ' Phiên gần nhất, cổ phiếu tăng ' + apct(r.chg1) + ' lên ' + fz(r.close) + ' cho thấy lực cầu bắt đáy có dấu hiệu cải thiện.' : ' Phiên gần nhất, giá đóng cửa tại ' + fz(r.close) + (r.chg1 < 0 ? ', áp lực bán chưa dứt hẳn.' : '.'));
      why = '';
    } else if (r.state.id === 'pullback') {
      a = S + ' đang điều chỉnh trong xu hướng tăng, giá lùi về ' + fz(r.close) + (r.ma50 ? ', gần vùng MA20–MA50' : '') + (vr && vr < 0.9 ? ' với thanh khoản suy giảm — dấu hiệu áp lực bán không quá mạnh' : '') + '.';
      why = ' Xu hướng lớn vẫn được bảo toàn khi giá còn trên MA200.';
    } else {
      a = S + ' đang dao động trong biên độ ' + zoneOf(r.win[20].lo, r.win[20].hi, r).text + ', giá đóng cửa tại ' + fz(r.close) + (volTxt ? ', ' + volTxt : '') + '.';
      why = ' Diễn biến này cho thấy cung cầu đang ở trạng thái giằng co, chưa có xu hướng rõ ràng.';
    }
    if (below.length >= 2 && !isBreak) but = ' Tuy nhiên, giá vẫn nằm dưới ' + joinList(below) + ', do đó nhịp hồi hiện tại cần thêm sự xác nhận' + (resZ ? ' bằng việc vượt vùng kháng cự ' + resZ.text : '') + ' trước khi kỳ vọng đảo chiều xu hướng.';
    else if (resZ && kc1.d < 0.03) but = ' Tuy nhiên, cổ phiếu đang tiến sát vùng kháng cự mạnh ' + resZ.text + ', đây là ngưỡng quan trọng cần vượt qua để củng cố đà tăng.';
    else if (resZ) but = ' Tuy nhiên, ' + S + ' vẫn cần vượt qua vùng kháng cự ' + resZ.text + ' để xác nhận ' + (r.state.id === 'up' ? 'khả năng mở rộng đà tăng.' : 'khả năng đảo chiều xu hướng ngắn hạn.');
    else but = ' Giá đang ở vùng đỉnh, phía trên chưa có kháng cự tham chiếu rõ ràng.';
    out.push(a + why + but);

    // (2) Động lượng + vùng giá.
    let score = 0;
    const parts = [];
    if (I.macd != null && I.macdSig != null) {
      const up = I.macd >= I.macdSig;
      score += up ? 1 : -1;
      const cr = I.macdCross;
      parts.push(cr && cr.dir > 0 ? 'MACD đã cắt lên đường tín hiệu' : cr && cr.dir < 0 ? 'MACD vừa cắt xuống đường tín hiệu' : up ? 'MACD duy trì trên đường tín hiệu' : 'MACD chưa cho tín hiệu đảo chiều rõ ràng');
      if (I.hist != null && I.histPrev != null) {
        const grow = Math.abs(I.hist) > Math.abs(I.histPrev);
        if (I.hist > 0) { parts.push(grow ? 'histogram mở rộng sắc xanh' : 'histogram sắc xanh thu hẹp dần'); score += grow ? 1 : 0; }
        else { parts.push(grow ? 'histogram mở rộng sắc đỏ' : 'histogram sắc đỏ thu hẹp dần'); score += grow ? -1 : 0.5; }
      }
    }
    if (r.rsi != null) {
      const rising = I.rsiPrev != null && r.rsi > I.rsiPrev + 2, falling = I.rsiPrev != null && r.rsi < I.rsiPrev - 2;
      score += r.rsi >= 50 ? 0.5 : -0.5;
      score += rising ? 0.5 : falling ? -0.5 : 0;
      parts.push('RSI ' + (rising ? (r.rsi > 30 ? 'hồi phục lên' : 'nhích lên') : falling ? 'lùi về' : 'ở') + ' quanh ' + fmt(r.rsi, 0) +
        (r.rsi >= 70 ? ' (vùng quá mua) cho thấy đà tăng đã nóng' : r.rsi <= 30 ? ', vẫn trong vùng quá bán' + (rising ? ' nhưng áp lực bán đã có dấu hiệu chững lại' : '') :
          rising && r.rsi < 50 ? ' cho thấy áp lực bán đã giảm, động lượng mua đang dần trở lại' : rising ? ' phản ánh lực mua ngắn hạn được cải thiện' :
          falling ? ' cho thấy động lượng tăng đang suy yếu' : r.rsi >= 50 ? ' phản ánh động lượng tăng còn chiếm ưu thế' : ' cho thấy động lượng còn yếu'));
    }
    const tone = score >= 2 ? 'đang cải thiện theo hướng tích cực' : score >= 0.5 ? 'nghiêng về tích cực' : score > -1 ? 'cho tín hiệu trái chiều' : 'vẫn nghiêng về trạng thái thận trọng';
    let b = 'Các chỉ báo kỹ thuật ' + tone + (parts.length ? ', với ' + joinList(parts) : '') + '.';
    if (supZ) {
      const mas = maNear(r, supZ.lo, supZ.hi);
      b += ' Vùng ' + supZ.text + ' hiện đóng vai trò hỗ trợ gần' + (mas.length >= 2 ? ' (nơi hội tụ ' + joinList(mas) + ')' : mas.length ? ' (trùng ' + mas[0] + ')' : '');
      b += resZ ? ', trong khi ' + resZ.text + ' là vùng cản quan trọng cần vượt qua.' : '.';
    } else if (resZ) b += ' Vùng ' + resZ.text + ' là vùng cản quan trọng cần vượt qua.';
    if (resZ && tg[0]) b += ' Nếu vượt qua khu vực này với thanh khoản duy trì tốt, ' + S + ' có thể ' + (r.state.id === 'up' ? 'mở rộng đà tăng' : 'mở rộng đà hồi phục') + ' lên vùng ' + zoneOf(tg[0], tg[1] && tg[1] / tg[0] - 1 < 0.06 ? tg[1] : null, r).text + '.';
    out.push(b);

    // (3) Hành động.
    const buyZ = zoneOf(p.buyLo, p.buyHi, r);
    const t1 = fz(tg[0]), t2 = tg[1] && rp(tg[1]) > rp(tg[0]) ? fz(tg[1]) : null;
    const hot = r.rsi >= 70 || (kc1 && kc1.d < 0.02);
    let c;
    if (r.isIndex) {
      c = r.stance.cls === 'neg' || score <= -1
        ? 'Nhà đầu tư nên giữ tỷ trọng cổ phiếu ở mức thấp và theo dõi phản ứng của ' + S + ' quanh vùng ' + (supZ || buyZ).text + '.' +
          (resZ ? ' Chỉ nên nâng tỷ trọng cổ phiếu khi chỉ số vượt vùng ' + resZ.text + ' với dòng tiền xác nhận.' : '') + ' Nếu đánh mất mốc ' + fz(p.stop) + ', rủi ro tiếp tục điều chỉnh sẽ gia tăng.'
        : 'Nhà đầu tư có thể nâng dần tỷ trọng cổ phiếu khi ' + S + ' điều chỉnh về vùng ' + buyZ.text + (resZ ? ', nâng thêm khi chỉ số vượt dứt khoát ' + resZ.text + ' kèm thanh khoản cải thiện' : '') + '.' +
          ' Mục tiêu gần hướng tới ' + t1 + (t2 ? ', xa hơn là ' + t2 + (resZ ? ' nếu bứt phá thành công' : '') : '') + '.' + ' Nên hạ tỷ trọng nếu chỉ số đóng cửa dưới ' + fz(p.stop) + '.' +
          (hot ? ' Hạn chế mua đuổi khi thị trường tăng nhanh và tiến sát vùng kháng cự mạnh.' : '');
    } else if (r.stance.cls === 'neg' || score <= -1) {
      c = 'Nhà đầu tư nên ưu tiên theo dõi phản ứng của ' + S + ' quanh vùng ' + (supZ || buyZ).text + ', có thể cân nhắc mua thăm dò khi cổ phiếu giữ vững hỗ trợ và thanh khoản cải thiện.' +
        (resZ ? ' Chỉ nên gia tăng tỷ trọng khi giá vượt vùng ' + resZ.text + ' với dòng tiền xác nhận.' : '') +
        ' Nếu đánh mất vùng ' + fz(p.stop) + ', rủi ro tiếp tục điều chỉnh sẽ gia tăng.';
    } else {
      c = 'Nhà đầu tư có thể canh mua khi ' + S + ' điều chỉnh kiểm định vùng ' + buyZ.text + (r.stance.cls === 'pos' ? '' : ', ưu tiên giải ngân từng phần') +
        (resZ ? ', gia tăng tỷ trọng khi cổ phiếu vượt dứt khoát ' + resZ.text + ' kèm thanh khoản cải thiện' : '') + '.' +
        ' Mục tiêu gần hướng tới ' + t1 + (t2 ? ', xa hơn là ' + t2 + (resZ ? ' nếu bứt phá thành công' : '') : '') + '.' +
        ' Ngưỡng cắt lỗ nếu giá đóng cửa dưới ' + fz(p.stop) + '.';
      if (hot) c += ' Hạn chế mua đuổi khi cổ phiếu tăng nhanh và tiến sát vùng kháng cự mạnh.';
    }
    out.push(c);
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

  // Biểu đồ nến kiểu TradingView (nền trắng, trục giá bên phải, KL mờ phía dưới, MA20/50/200, các mức Fibonacci của
  // nhịp lớn nhất trong khung, nhãn giá hiện tại).
  // Vùng vẽ là SVG co giãn tự do (preserveAspectRatio="none", nét không giãn theo) nên khung biểu đồ cao bao nhiêu cũng
  // lấp kín (trang 1 khi in: kéo dài tới sát chân trang); chữ (trục, Fibonacci, nhãn giá, tiêu đề) là HTML đặt theo %
  // để không bị méo.
  function chartSvg(r) {
    const dp = r.isIndex ? 0 : 2; // chỉ số: trục và mức Fibonacci tròn điểm
    const W = 800, PH = 284, padR = 62, padT = 8, priceH = 222, volTop = 202, volH = 74;
    const bars = r.chart.bars;
    const n = bars.length;
    let hi = -Infinity, lo = Infinity, vmax = 0, hiI = 0, loI = 0;
    bars.forEach((b, i) => {
      if (b.high > hi) { hi = b.high; hiI = i; }
      if (b.low < lo) { lo = b.low; loI = i; }
      vmax = Math.max(vmax, b.volume || 0);
    });
    const fibHi = hi, fibLo = lo;
    [r.chart.ma20, r.chart.ma50, r.chart.ma200].forEach((a) => a.forEach((v) => { if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }));
    const pad = (hi - lo) * 0.06;
    hi += pad; lo -= pad;
    const cw = (W - padR) / n;
    const y = (p) => padT + ((hi - p) / (hi - lo)) * priceH;
    const x = (i) => i * cw + cw / 2;
    const top = (yy) => (yy / PH * 100).toFixed(2) + '%';
    const right = (xx) => ((W - xx) / W * 100).toFixed(2) + '%';
    let g = '', t = '';
    // Lưới + trục giá.
    for (let k = 0; k <= 5; k++) {
      const p = lo + ((hi - lo) * k) / 5, yy = y(p);
      g += '<line class="rp-grid" x1="0" x2="' + (W - padR) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '"/>';
      t += '<span class="rp-axis rp-ya" style="top:' + top(yy) + ';right:0.5%">' + fmt(p, dp) + '</span>';
    }
    // Khối lượng (mờ, phía dưới).
    bars.forEach(function (b, i) {
      if (!vmax) return;
      const vh = ((b.volume || 0) / vmax) * volH, bw = Math.max(1, cw * 0.7);
      g += '<rect class="' + (b.close >= b.open ? 'rp-v-up' : 'rp-v-dn') + '" x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + (volTop + volH - vh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + vh.toFixed(1) + '"/>';
    });
    // Fibonacci của nhịp lớn nhất (đỉnh ↔ đáy trong khung), vẽ từ điểm bắt đầu nhịp tới mép phải.
    const fx = x(Math.min(hiI, loI));
    const up = loI < hiI; // nhịp tăng: 0 ở đỉnh … 1 ở đáy (đo mức hồi), nhịp giảm: ngược lại
    [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach(function (f) {
      const p = up ? fibHi - (fibHi - fibLo) * f : fibLo + (fibHi - fibLo) * f;
      const yy = y(p);
      g += '<line class="rp-fib" x1="' + fx.toFixed(1) + '" x2="' + (W - padR) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '"/>';
      t += '<span class="rp-fibt" style="top:' + top(yy) + ';right:' + right(W - padR - 3) + '">' + f + ' (' + fmt(p, dp) + ')</span>';
    });
    // Nến.
    bars.forEach(function (b, i) {
      const cls = b.close >= b.open ? 'rp-c-up' : 'rp-c-dn';
      const xx = x(i), bw = Math.max(1, cw * 0.62);
      g += '<line class="' + cls + '" x1="' + xx.toFixed(1) + '" x2="' + xx.toFixed(1) + '" y1="' + y(b.high).toFixed(1) + '" y2="' + y(b.low).toFixed(1) + '"/>';
      const yt = y(Math.max(b.open, b.close)), h = Math.max(0.8, Math.abs(y(b.open) - y(b.close)));
      g += '<rect class="' + cls + '" x="' + (xx - bw / 2).toFixed(1) + '" y="' + yt.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
    });
    // MA.
    [['ma20', 'rp-ma20'], ['ma50', 'rp-ma50'], ['ma200', 'rp-ma200']].forEach(function (m) {
      const pts = [];
      r.chart[m[0]].forEach((v, i) => { if (v != null) pts.push(x(i).toFixed(1) + ',' + y(v).toFixed(1)); });
      if (pts.length > 1) g += '<polyline class="' + m[1] + '" points="' + pts.join(' ') + '"/>';
    });
    // Nhãn giá hiện tại.
    const last = bars[n - 1], yl = y(last.close);
    g += '<line class="rp-lastl" x1="0" x2="' + (W - padR) + '" y1="' + yl.toFixed(1) + '" y2="' + yl.toFixed(1) + '"/>';
    t += '<span class="rp-tagt ' + (r.chg1 >= 0 ? 'rp-tag-up' : 'rp-tag-dn') + '" style="top:' + top(yl) + ';right:0;min-width:' + ((padR - 2) / W * 100).toFixed(2) + '%">' + fmt(last.close) + '</span>';
    // Trục thời gian.
    let ax = '';
    for (let k = 0; k < 6; k++) {
      const i = Math.round((k * (n - 1)) / 5);
      ax += '<span class="rp-axis" style="left:' + (x(i) / W * 100).toFixed(2) + '%">' + dateOf(bars[i].time, true).slice(3) + '</span>';
    }
    // Dòng tiêu đề kiểu "HPG · 1D  O… H… L… C… +x (+y%)".
    const ch = last.close - r.prev.close;
    const head = '<div class="rp-chead"><b class="rp-chsym">' + esc(r.symbol) + ' · 1D</b>' +
      ' O<i class="rp-chv">' + fmt(last.open) + '</i> H<i class="rp-chv">' + fmt(last.high) + '</i> L<i class="rp-chv">' + fmt(last.low) + '</i>' +
      ' C<i class="rp-chv">' + fmt(last.close) + '</i> <i class="' + (ch >= 0 ? 'rp-chup' : 'rp-chdn') + '">' + sgn(ch) + ' (' + pct(r.chg1) + ')</i>' +
      ' <i class="rp-ma20t">MA20</i> <i class="rp-ma50t">MA50</i> <i class="rp-ma200t">MA200</i></div>';
    return '<div class="rp-chart" role="img" aria-label="Biểu đồ giá ' + esc(r.symbol) + '">' + head +
      '<div class="rp-plot"><svg viewBox="0 0 ' + W + ' ' + PH + '" preserveAspectRatio="none" aria-hidden="true">' + g + '</svg>' + t + '</div>' +
      '<div class="rp-xaxis">' + ax + '</div></div>';
  }

  // ---------- HTML ----------
  // Bố cục kiểu bản tin chiến lược: dải tiêu đề màu, câu tiêu đề chính, 2 cột (chữ bên trái, bảng số liệu bên phải),
  // ô mã cổ phiếu cỡ lớn + bảng khuyến nghị, bảng chỉ báo kỹ thuật có hành động MUA/BÁN, biểu đồ khối ngoại.
  // In ra PDF: 3 trang Letter (4 trang khi có mục định giá cơ bản); class rp-page ngắt trang khi in.

  function table(head, rows, cls) {
    return '<table class="rp-table' + (cls ? ' ' + cls : '') + '">' + (head ? '<thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' : '') + '<tbody>' +
      rows.map((r) => '<tr' + (r.rowCls ? ' class="' + r.rowCls + '"' : '') + '>' + r.map((c) => '<td' + (c && c.cls ? ' class="' + c.cls + '"' : '') + '>' + (c && c.html != null ? c.html : esc(c)) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
  }
  const tone = (v, d) => ({ cls: 'num ' + (v > 0 ? 'rp-up' : v < 0 ? 'rp-dn' : ''), html: pct(v, d) });
  const num = (html, cls) => ({ cls: 'num' + (cls ? ' ' + cls : ''), html: html });
  const H2 = (t) => '<h2 class="rp-h">' + esc(t) + '</h2>';
  const bullets = (items) => '<ul class="rp-bul">' + items.map((t) => '<li>' + t + '</li>').join('') + '</ul>';

  function headline(r) {
    const base = { rebound: 'HỒI KỸ THUẬT TRONG XU HƯỚNG GIẢM', up: 'XU HƯỚNG TĂNG ĐƯỢC DUY TRÌ', pullback: 'ĐIỀU CHỈNH TRONG XU HƯỚNG TĂNG',
      down: 'ÁP LỰC GIẢM CHƯA DỨT', recover: 'VƯỢT MA200, CHỜ XÁC NHẬN', side: 'GIẰNG CO QUANH MA200' }[r.state.id] || r.state.label;
    return base; // ngắn gọn như mẫu (một dòng); mốc kháng cự gần nhất nằm ở phần chiến lược và tóm tắt
  }

  // Biểu đồ cột mua/bán ròng khối ngoại (tỷ đồng).
  function foreignSvg(f) {
    const rows = f.rows, W = 360, Hh = 170, top = 18, bot = 26, n = rows.length;
    const vals = rows.map((x) => x.net / 1e9);
    const mx = Math.max(1e-9, Math.max.apply(null, vals.map(Math.abs)));
    const zero = top + (Hh - top - bot) / 2, scale = (Hh - top - bot) / 2 / mx;
    const bw = (W - 10) / n;
    let g = '<line class="rp-f-axis" x1="0" x2="' + W + '" y1="' + zero + '" y2="' + zero + '"/>';
    rows.forEach(function (x, i) {
      const v = vals[i], h = Math.abs(v) * scale, xx = 5 + i * bw + bw * 0.18, w = bw * 0.64;
      const y = v >= 0 ? zero - h : zero;
      g += '<rect class="' + (v >= 0 ? 'rp-f-up' : 'rp-f-dn') + '" x="' + xx.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(0.5, h).toFixed(1) + '"/>';
      g += '<text class="rp-f-val" x="' + (xx + w / 2).toFixed(1) + '" y="' + (v >= 0 ? y - 3 : y + h + 9).toFixed(1) + '" text-anchor="middle">' + fmt(v, Math.abs(v) < 10 ? 1 : 0) + '</text>';
      g += '<text class="rp-f-lbl" x="' + (xx + w / 2).toFixed(1) + '" y="' + (Hh - 6) + '" text-anchor="middle">' + dateOf(x.time) + '</text>';
    });
    return '<svg class="rp-fchart" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Giao dịch khối ngoại">' + g + '</svg>';
  }

  // Mục định giá kiểu báo cáo công ty chứng khoán, trả về mảng trang (HTML từng trang):
  //   1. Định giá và khuyến nghị: tổng hợp (tỷ trọng, giá theo phương pháp, đóng góp), chi phí vốn, biên độ, nhận xét.
  //   2. (có DCF) Chiết khấu dòng tiền: WACC + giả định, bảng dự phóng 5 năm, cầu nối EV → giá/cp, độ nhạy 5×5.
  //   3. Định giá so sánh: P/E, P/B, EV/EBITDA, bảng doanh nghiệp cùng ngành, thu nhập thặng dư, Graham, chiết khấu cổ tức.
  function valuationPages(r, o) {
    const v = r.valuation;
    const S = r.symbol;
    const k = (x) => (x == null ? '–' : fmt(x, 0));                 // đồng/cp
    const bn = (x) => (x == null || !isFinite(x) ? '–' : x < 0 ? '(' + fmt(-x / 1e9, 0) + ')' : fmt(x / 1e9, 0)); // tỷ đồng, âm trong ngoặc
    const pc = (x, n) => (x == null || !isFinite(x) ? '–' : fmt(x * 100, n == null ? 1 : n) + '%');
    const xx = (x, n) => (x == null || !isFinite(x) ? '–' : fmt(x, n == null ? 1 : n) + 'x');
    const by = {};
    (v.methods || []).forEach((m) => { by[m.id] = m; });
    const peer = v.peer || {};
    const pages = [];

    // ---- Trang 1: định giá và khuyến nghị ----
    let h = '<div class="rp-vhead">' + H2('Định giá và khuyến nghị');
    if (v.fair != null) {
      h += '<p class="rp-vlead">' + esc(v.verdict || '') + ': giá trị hợp lý ' + esc(k(v.fair)) + ' đồng/cp cho ' + esc(S) +
        (v.upside != null ? ' (' + (v.upside >= 0 ? 'cao hơn' : 'thấp hơn') + ' thị giá ' + esc(fmt(Math.abs(v.upside) * 100, 1)) + '%)' : '') + '</p>';
      // Cách tính (trung bình cộng N phương pháp, biên độ) đã nêu ở đoạn 1 mục Luận điểm đầu tư nên không lặp lại ở đây.
    } else {
      h += '<p>' + esc((v.paragraphs || [])[0] || 'Chưa đủ dữ liệu để định giá.') + '</p>';
    }
    h += '</div>';
    const sumRows = (v.methods || []).map(function (m) {
      return [m.label, num(m.value == null ? '–' : pc(m.wUsed, 1)), num(m.value == null ? '<span class="rp-muted">không áp dụng</span>' : k(m.value)), num(m.value == null ? '–' : k(m.contrib))];
    });
    if (v.fair != null) {
      const tot = [{ html: '<b>Giá trị hợp lý</b>' }, num('<b>100%</b>'), num(''), num('<b class="rp-neu">' + k(v.fair) + '</b>')];
      tot.rowCls = 'rp-total';
      sumRows.push(tot);
      sumRows.push(['Thị giá hiện tại', num(''), num(''), num(k(v.priceVnd))]);
      sumRows.push(['Tiềm năng tăng/giảm', num(''), num(''), tone(v.upside, 1)]);
    }
    const capRows = [
      ['Lãi suất phi rủi ro', num(pc(v.rf))],
      ['Beta' + (v.betaInfo ? ' (điều chỉnh Blume)' : ' (mặc định)'), num(fmt(v.beta, 2))],
      ['Phần bù rủi ro thị trường', num(pc(v.mrp))],
      ['Chi phí vốn chủ sở hữu (CAPM)', num(pc(v.rCapm != null ? v.rCapm : v.r))],
    ];
    if (v.rCapm != null && v.r > v.rCapm) capRows.push(['Chi phí vốn chủ áp dụng (mức sàn)', num('<b>' + pc(v.r) + '</b>')]);
    capRows.push(['Tăng trưởng dài hạn', num(pc(v.g))]);
    capRows.push(['EPS · BVPS (cổ đông công ty mẹ)', num(k(v.eps) + ' · ' + k(v.bvps))]);
    h += '<div class="rp-cols"><div>' + H2('Tổng hợp định giá (đồng/cp)') + table(['Phương pháp', 'Tỷ trọng', 'Giá theo PP', 'Đóng góp'], sumRows, 'rp-kv rp-vsum') +
      '</div><div class="rp-side">' + H2('Chi phí vốn') + table(null, capRows, 'rp-kv') + '</div></div>';
    if (v.fair != null) h += H2('Biên độ định giá (nghìn đồng/cp)') + valuationSvg(v);
    // Luận điểm đầu tư: 3 đoạn (khuyến nghị → cơ sở định giá → rủi ro, hỗ trợ, hành động), xem investmentThesis.
    const thesis = r.texts && r.texts.thesis && r.texts.thesis.length ? r.texts.thesis : investmentThesis(r, o);
    if (thesis.length) h += H2('Luận điểm đầu tư') + thesis.map((t) => '<p>' + esc(t) + '</p>').join('');
    pages.push(h);

    // ---- Trang 2–3: chiết khấu dòng tiền (FCFF + FCFE, bố cục như bản tin CTCK) ----
    const d = v.dcf, fe = v.fcfe;
    const sensTable = (rowsV, gsV, grid, head) => {
      const mid = rowsV.length >> 1, midG = gsV.length >> 1;
      return table([head].concat(gsV.map((g) => pc(g))), rowsV.map((w, i) => [pc(w)].concat(grid[i].map((x, j) =>
        num(x == null ? '–' : (i === mid && j === midG ? '<b class="rp-neu">' + fmt(x / 1000, 1) + '</b>' : fmt(x / 1000, 1)))))), 'rp-kv rp-sens');
    };
    if (d && d.proj && !d.gated) {
      const fy = Math.floor(d.baseYear || 0);
      const annual = !d.baseEnd || d.baseEnd.q === 4;
      const yl = (t) => (annual && fy ? (fy + t) + 'F' : 'Năm ' + t);
      const feOk = fe && fe.value != null;
      // Ô giả định nhập tay: đánh dấu * (key theo VST.valuation.INPUT_LABELS, t = 1..5 hoặc 'L').
      const inRow = (key) => (d.inputs ? d.inputs.rows.find((x) => x.key === key) : null);
      const star = (key, t) => { const x = inRow(key); return x && x.edited[(t === 'L' ? 5 : t) - 1] ? '<sup class="rp-man">*</sup>' : ''; };
      const sStar = (key) => (d.inputs && d.inputs.scalars.some((x) => x.key === key && x.edited) ? '<sup class="rp-man">*</sup>' : '');
      const manNote = d.manual && VST.valuation && VST.valuation.describeEdits ?
        '<p class="rp-src"><sup class="rp-man">*</sup> Giả định nhập tay (thay số tự động): ' + esc(VST.valuation.describeEdits(d.edits, yl)) + '.</p>' : '';
      h = '<div class="rp-vhead">' + H2('Định giá chiết khấu dòng tiền (FCFF và FCFE)') +
        (d.manual ? '<p>Dự phóng 5 năm theo <b>giả định nhập tay</b> của người lập (ô đánh dấu <sup class="rp-man">*</sup>), các ô còn lại suy từ số liệu lịch sử: doanh thu tăng ' +
          pc(d.proj[0].g) + ' năm đầu, ' + pc(d.proj[4].g) + ' ở năm 5; nợ vay tăng cùng doanh thu. ' :
        '<p>Dự phóng 5 năm suy từ số liệu lịch sử (không phải dự báo của chuyên viên): doanh thu tăng ' + pc(d.g1) + ' năm đầu, giảm dần về ' + pc(d.gL) +
        ' ở năm 5; biên EBIT, khấu hao, đầu tư TSCĐ, vốn lưu động giữ theo bình quân lịch sử; nợ vay tăng cùng doanh thu. ') +
        '<b>FCFF</b> chiết khấu bằng WACC, <b>FCFE</b> chiết khấu bằng chi phí vốn chủ. Cột <i>Dài hạn</i> là năm chuẩn hóa để tính giá trị cuối kỳ ' +
        '(tăng trưởng ' + pc(d.gL) + ', đầu tư TSCĐ không thấp hơn khấu hao, nợ vay tăng theo tăng trưởng).' +
        (annual ? '' : ' Năm 1 là 12 tháng kế tiếp sau quý ' + d.baseEnd.q + '/' + d.baseEnd.y + '.') + '</p></div>';
      const wRows = [
        ['Lãi suất phi rủi ro', num(pc(v.rf))],
        ['Beta', num(fmt(v.beta, 2))],
        ['Chi phí vốn chủ sở hữu' + sStar('ke'), num(pc(d.ke))],
        ['Chi phí nợ trước thuế', num(pc(d.kd))],
        ['Tỷ trọng nợ vay / (nợ vay + vốn hóa)', num(pc(d.wD))],
        ['<b>WACC</b>' + sStar('wacc'), num('<b>' + pc(d.wacc) + '</b>')],
        ['Tăng trưởng dài hạn' + sStar('gL'), num(pc(d.gL))],
      ].map((x) => [{ html: x[0] }, x[1]]);
      const aRows = [
        ['Tăng trưởng doanh thu năm 1' + star('yg', 1), num(pc(d.proj[0].g))],
        ['Biên EBIT năm 1' + star('ym', 1), num(pc(d.proj[0].m != null ? d.proj[0].m : d.m))],
        ['Thuế suất hiệu dụng' + sStar('tax'), num(pc(d.tax))],
        ['Khấu hao · Đầu tư TSCĐ / doanh thu năm 1' + star('ydep', 1) + star('ycap', 1), num(pc(d.proj[0].depPct != null ? d.proj[0].depPct : d.depPct) + ' · ' + pc(d.proj[0].capPct != null ? d.proj[0].capPct : d.capexPct))],
        ['Vốn lưu động / doanh thu năm 1' + star('ynwc', 1), num(pc(d.proj[0].nwcPct != null ? d.proj[0].nwcPct : d.nwcPct))],
        ['Nợ vay / doanh thu', num(pc(d.rev0 > 0 ? d.debt / d.rev0 : null))],
        ['Tỷ lệ LNST thuộc công ty mẹ', num(pc(fe && fe.ps != null ? fe.ps : 1, 0))],
      ];
      h += '<div class="rp-cols"><div>' + H2('Chi phí vốn') + table(null, wRows, 'rp-kv') + '</div><div class="rp-side">' + H2('Giả định hoạt động') + table(null, aRows.map((x) => [{ html: x[0] }, x[1]]), 'rp-kv') + '</div></div>';
      // Bảng dự phóng 2 khối (như "Định giá DCF" của bản tin CTCK): 5 năm + cột dài hạn.
      const Pj = d.proj.concat([Object.assign({ t: 'L' }, d.last)]);
      const PE = feOk ? fe.proj.concat([Object.assign({ t: 'L' }, fe.last)]) : Pj;
      const head = ['Chỉ tiêu (tỷ đồng)'].concat(d.proj.map((y) => yl(y.t))).concat(['Dài hạn']);
      const line = (label, src, f, cls) => { const row = [{ html: label }].concat(src.map((y) => num(f(y)))); if (cls) row.rowCls = cls; return row; };
      const sec = (label) => { const row = [{ html: '<b>' + label + '</b>' }].concat(Pj.map(() => num(''))); row.rowCls = 'rp-psec'; return row; };
      const tvRow = (label, val) => { const row = [{ html: label }].concat(Pj.map((y, i) => num(i === Pj.length - 1 ? '<b>' + bn(val) + '</b>' : ''))); return row; };
      const rowsP = [
        sec('Dòng tiền tự do doanh nghiệp (FCFF)'),
        line('Doanh thu', Pj, (y) => bn(y.rev)),
        line('Tăng trưởng doanh thu', Pj, (y) => pc(y.t === 'L' ? d.gL : y.g) + (y.t === 'L' ? sStar('gL') : star('yg', y.t))),
        line('Lợi nhuận trước thuế và lãi vay (EBIT)', Pj, (y) => bn(y.ebit)),
        line('Biên EBIT', Pj, (y) => pc(y.m != null ? y.m : (y.rev > 0 ? y.ebit / y.rev : null)) + (y.t === 'L' ? '' : star('ym', y.t))),
        line('(+) Khấu hao', Pj, (y) => bn(y.dep)),
        line('(−) Thuế', Pj, (y) => bn(-y.tax)),
        line('(+) (Tăng)/giảm vốn lưu động', Pj, (y) => bn(-y.dNwc)),
        line('(−) Đầu tư tài sản cố định', Pj, (y) => bn(-y.capex)),
        line('<b>FCFF</b>', Pj, (y) => '<b>' + bn(y.fcff) + '</b>', 'rp-total'),
        line('Hiện giá FCFF (WACC ' + pc(d.wacc) + ')', d.proj, (y) => bn(y.pv)),
        tvRow('Hiện giá giá trị cuối kỳ', d.pvTv),
      ];
      if (feOk) rowsP.push(
        sec('Dòng tiền thuần cho cổ đông (FCFE)'),
        line('Lợi nhuận sau thuế thuộc cổ đông công ty mẹ', PE, (y) => bn(y.niP)),
        line('(+) Khấu hao', PE, (y) => bn(y.dep)),
        line('(+) (Tăng)/giảm vốn lưu động', PE, (y) => bn(-y.dNwc)),
        line('(−) Đầu tư tài sản cố định', PE, (y) => bn(-y.capex)),
        line('(+) Vay nợ ròng', PE, (y) => bn(y.netB)),
        line('<b>FCFE</b>', PE, (y) => '<b>' + bn(y.fcfe) + '</b>', 'rp-total'),
        line('Hiện giá FCFE (r ' + pc(fe.ke) + ')', fe.proj, (y) => bn(y.pvE)),
        tvRow('Hiện giá giá trị cuối kỳ', fe.pvTv));
      h += H2('Dự phóng dòng tiền') + table(head, rowsP.map((r0) => { if (r0.length < head.length) { while (r0.length < head.length) r0.push(num('')); } return r0; }), 'rp-proj rp-proj2');
      if (fe && !feOk) h += '<p class="rp-muted">FCFE không áp dụng: ' + esc(fe.reason || '') + '.</p>';
      h += manNote;
      pages.push(h);

      // Trang kết quả: FCFE | FCFF cạnh nhau, rồi 2 bảng độ nhạy.
      const n5 = annual && fy ? (fy + 1) + 'F – ' + (fy + 5) + 'F' : '5 năm dự phóng';
      const unitRow = (label, unit, val, cls) => { const row = [{ html: label }, num(unit), num(val)]; if (cls) row.rowCls = cls; return row; };
      const feRows = feOk ? [
        unitRow('Chi phí vốn chủ sở hữu', '%', pc(fe.ke)),
        unitRow('Tăng trưởng dòng tiền sau năm ' + (annual && fy ? fy + 5 : 5), '%', pc(fe.gL)),
        unitRow('Hiện giá dòng tiền giai đoạn ' + n5, 'Tỷ đồng', bn(fe.sumPv)),
        unitRow('Hiện giá giá trị cuối kỳ', 'Tỷ đồng', bn(fe.pvTv)),
        unitRow('(+) Tiền và đầu tư tài chính ngắn hạn', 'Tỷ đồng', bn(fe.cash)),
        unitRow('Giá trị vốn chủ sở hữu', 'Tỷ đồng', bn(fe.eq)),
        unitRow('Số lượng cổ phần', 'Triệu cp', fmt(fe.shares / 1e6, 0)),
        unitRow('<b>Giá trị mỗi cổ phần</b>', 'Đồng/cp', '<b class="rp-neu">' + k(fe.value) + '</b>', 'rp-total'),
      ] : null;
      const ffRows = [
        unitRow('Chi phí sử dụng vốn bình quân (WACC)', '%', pc(d.wacc)),
        unitRow('Tăng trưởng dòng tiền sau năm ' + (annual && fy ? fy + 5 : 5), '%', pc(d.gL)),
        unitRow('Hiện giá dòng tiền giai đoạn ' + n5, 'Tỷ đồng', bn(d.sumPv)),
        unitRow('Hiện giá giá trị cuối kỳ', 'Tỷ đồng', bn(d.pvTv)),
        unitRow('Giá trị doanh nghiệp (EV)', 'Tỷ đồng', bn(d.ev)),
        unitRow('(+) Tiền và đầu tư tài chính ngắn hạn', 'Tỷ đồng', bn(d.cash)),
        unitRow('(−) Nợ vay', 'Tỷ đồng', bn(-d.debt)),
        unitRow('(−) Lợi ích cổ đông không kiểm soát', 'Tỷ đồng', bn(-d.mi)),
        unitRow('Giá trị vốn chủ sở hữu', 'Tỷ đồng', bn(d.eq)),
        unitRow('Số lượng cổ phần', 'Triệu cp', fmt(d.shares / 1e6, 0)),
        unitRow('<b>Giá trị mỗi cổ phần</b>', 'Đồng/cp', '<b class="rp-neu">' + (d.value != null ? k(d.value) : 'âm') + '</b>', 'rp-total'),
      ];
      const hd = ['Chỉ tiêu', 'Đơn vị', 'Giá trị'];
      h = '<div class="rp-vhead">' + H2('Kết quả chiết khấu dòng tiền') + '<p>' +
        (feOk ? 'FCFE cho ' + k(fe.value) + ' đồng/cp' : 'FCFE không áp dụng') + '; FCFF cho ' + (d.value != null ? k(d.value) + ' đồng/cp' : 'giá trị vốn chủ âm') + '.' +
        (feOk && d.value != null ? ' Hai cách chênh nhau ' + fmt(Math.abs(fe.value / d.value - 1) * 100, 1) + '%' +
          (Math.abs(fe.value / d.value - 1) > 0.2 ? ' — khá lớn, cho thấy kết quả nhạy với cấu trúc vốn và chi phí lãi vay.' : '.') : '') + '</p></div>';
      h += '<div class="rp-cols rp-cols-eq"><div>' + H2('Định giá theo FCFE') + (feRows ? table(hd, feRows, 'rp-kv rp-dres') : '<p class="rp-muted">' + esc(fe ? fe.reason || '' : '') + '</p>') +
        '</div><div class="rp-side">' + H2('Định giá theo FCFF') + table(hd, ffRows, 'rp-kv rp-dres') + '</div></div>';
      h += '<div class="rp-cols rp-cols-eq"><div>' + (feOk ? H2('Độ nhạy FCFE (nghìn đồng/cp)') + sensTable(fe.sens.kes, fe.sens.gs, fe.sens.grid, 'r ↓ · g →') : '') +
        '</div><div class="rp-side">' + H2('Độ nhạy FCFF (nghìn đồng/cp)') + sensTable(d.sens.waccs, d.sens.gs, d.sens.grid, 'WACC ↓ · g →') + '</div></div>';
      h += '<p class="rp-src">Giá trị cuối kỳ chiếm ' + pc(d.tvShare, 0) + ' giá trị doanh nghiệp (FCFF)' + (feOk && fe.tvShare != null ? ', ' + pc(fe.tvShare, 0) + ' giá trị dòng tiền (FCFE)' : '') +
        (d.tvShare > 0.75 ? '; kết quả nhạy với giả định dài hạn' : '') + '. Dòng tiền FCFE không tính thu nhập tài chính nên cộng tiền và đầu tư ngắn hạn vào giá trị vốn chủ.</p>';
      pages.push(h);
    } else if (fe && fe.bank && fe.value != null) {
      // Ngân hàng: thu nhập thặng dư 5 năm (cùng dự phóng ROE / tăng trưởng tài sản; giá trị trùng FCFE = LNST − VCSH giữ lại).
      const RI = fe.ri || {};
      h = '<div class="rp-vhead">' + H2('Định giá thu nhập thặng dư (Residual Income)') +
        '<p>Giá trị vốn chủ = vốn chủ sở hữu hiện tại + hiện giá phần <b>thu nhập thặng dư</b> mỗi năm (LNST trừ chi phí vốn chủ tính trên vốn chủ đầu năm). ' +
        'Ngân hàng tạo thêm giá trị khi ROE cao hơn chi phí vốn chủ; vốn chủ tăng cùng tổng tài sản để giữ tỷ lệ an toàn vốn. ' +
        (fe.manual ? 'Dự phóng theo <b>giả định nhập tay</b> của người lập (ô đánh dấu <sup class="rp-man">*</sup>): LNST = ROE từng năm × vốn chủ đầu năm; tổng tài sản tăng ' +
          pc(fe.proj[0].g) + ' năm đầu, ' + pc(fe.proj[4].g) + ' ở năm 5, dài hạn ' + pc(fe.gL) + '. ' :
        'LNST = ROE bình quân ' + pc(fe.roe) + ' × vốn chủ đầu năm; tổng tài sản tăng ' +
        pc(fe.g1) + ' năm đầu (theo lịch sử, không vượt ROE) giảm dần về ' + pc(fe.gL) + '. ') + 'Chiết khấu bằng chi phí vốn chủ ' + pc(fe.ke) + '.</p></div>';
      const bIn = (key, t) => { const x = fe.inputs && fe.inputs.rows.find((r) => r.key === key); return x && x.edited[t - 1] ? '<sup class="rp-man">*</sup>' : ''; };
      const bS = (key) => (fe.inputs && fe.inputs.scalars.some((x) => x.key === key && x.edited) ? '<sup class="rp-man">*</sup>' : '');
      const Pj = fe.proj;
      const line = (label, f, cls) => { const row = [{ html: label }].concat(Pj.map((y) => num(f(y)))); if (cls) row.rowCls = cls; return row; };
      h += H2('Dự phóng thu nhập thặng dư (tỷ đồng)') + table(['Chỉ tiêu'].concat(Pj.map((y) => 'Năm ' + y.t)), [
        line('Vốn chủ sở hữu đầu năm', (y) => bn(y.eq0)),
        line('ROE', (y) => pc(y.roe != null ? y.roe : fe.roe) + bIn('yroe', y.t)),
        line('Lợi nhuận sau thuế', (y) => bn(y.ni)),
        line('(−) Chi phí vốn chủ (r × vốn chủ đầu năm)', (y) => bn(-y.charge)),
        line('<b>Thu nhập thặng dư</b>', (y) => '<b>' + bn(y.ri) + '</b>', 'rp-total'),
        line('Hệ số chiết khấu', (y) => fmt(y.df, 3)),
        line('Hiện giá thu nhập thặng dư', (y) => bn(y.pvRi)),
        line('Tăng trưởng tài sản / vốn chủ', (y) => pc(y.g) + bIn('yga', y.t)),
        line('(−) Lợi nhuận giữ lại', (y) => bn(-y.dEq)),
        line('Cổ tức có thể chia (LNST − giữ lại)', (y) => bn(y.fcfe)),
        line('Vốn chủ sở hữu cuối năm', (y) => bn(y.eq1)),
      ], 'rp-proj');
      const unitRow = (label, unit, val, cls) => { const row = [{ html: label }, num(unit), num(val)]; if (cls) row.rowCls = cls; return row; };
      const res = [
        unitRow('Chi phí vốn chủ sở hữu' + bS('ke'), '%', pc(fe.ke)),
        unitRow('Tăng trưởng dài hạn' + bS('gL'), '%', pc(fe.gL)),
        unitRow('Vốn chủ sở hữu hiện tại', 'Tỷ đồng', bn(RI.e0)),
        unitRow('Hiện giá thu nhập thặng dư 5 năm', 'Tỷ đồng', bn(RI.sumPv)),
        unitRow('Thu nhập thặng dư năm 6', 'Tỷ đồng', bn(RI.ri6)),
        unitRow('Hiện giá giá trị cuối kỳ', 'Tỷ đồng', bn(RI.pvTv)),
        unitRow('Giá trị vốn chủ sở hữu', 'Tỷ đồng', bn(RI.eq)),
        unitRow('Số lượng cổ phần', 'Triệu cp', fmt(fe.shares / 1e6, 0)),
        unitRow('<b>Giá trị mỗi cổ phần</b>', 'Đồng/cp', '<b class="rp-neu">' + k(fe.value) + '</b>', 'rp-total'),
      ];
      h += '<div class="rp-cols"><div>' + H2('Định giá theo thu nhập thặng dư') + table(['Chỉ tiêu', 'Đơn vị', 'Giá trị'], res, 'rp-kv rp-dres') + '</div><div class="rp-side">' +
        H2('Độ nhạy (nghìn đồng/cp)') + sensTable(fe.sens.kes, fe.sens.gs, fe.sens.grid, 'r ↓ · g →') +
        '<p class="rp-src">Giá trị cuối kỳ chiếm ' + pc(fe.riTvShare, 0) + ' giá trị vốn chủ. Thu nhập thặng dư năm 6 = (ROE − r) × vốn chủ cuối năm 5, tăng đều theo g. ' +
        'Cùng giả định, kết quả trùng với chiết khấu dòng tiền cho cổ đông (FCFE = LNST − lợi nhuận giữ lại).</p></div></div>';
      if (fe.manual && VST.valuation && VST.valuation.describeEdits) {
        h += '<p class="rp-src"><sup class="rp-man">*</sup> Giả định nhập tay (thay số tự động): ' + esc(VST.valuation.describeEdits(fe.edits)) + '.</p>';
      }
      pages.push(h);
    }

    // ---- Trang 3: định giá so sánh và các phương pháp khác ----
    h = '<div class="rp-vhead">' + H2('Định giá so sánh') + '<p>Nhóm so sánh: ' + esc(peer.scope || '–') +
      '. Bội số mục tiêu là <b>trung vị</b> của nhóm (bỏ giá trị âm và bất thường), nhân với chỉ tiêu 12 tháng gần nhất của ' + esc(S) + '.</p></div>';
    const relRows = [];
    if (by.pe) relRows.push(['P/E', num(xx(r.row && r.row.pe)), num(xx(peer.pe) + (peer.nPe ? ' <small>(' + peer.nPe + ' mã)</small>' : '')), num('EPS ' + k(v.eps)), num('<b>' + k(by.pe.value) + '</b>')]);
    if (by.pb) relRows.push(['P/B', num(xx(r.row && r.row.pb, 2)), num(xx(peer.pb, 2) + (peer.nPb ? ' <small>(' + peer.nPb + ' mã)</small>' : '')), num('BVPS ' + k(v.bvps)), num('<b>' + k(by.pb.value) + '</b>')]);
    if (by.ev) relRows.push(['EV/EBITDA', num('–'), num(xx(v.ev && v.ev.mult)), num('EBITDA ' + (v.ev && v.ev.ebitda ? bn(v.ev.ebitda) + ' tỷ' : '–')), num('<b>' + k(by.ev.value) + '</b>')]);
    h += table(['Bội số', S + ' hiện tại', 'Trung vị nhóm', 'Chỉ tiêu của ' + S, 'Giá trị (đồng/cp)'], relRows, 'rp-rel');
    if (v.peers && v.peers.rows.length > 1) {
      const pr = v.peers;
      const prow = (x) => {
        const row = [{ html: x.self ? '<b>' + esc(x.symbol) + '</b>' : esc(x.symbol) }, num(x.cap ? fmt(x.cap / 1e9, 0) : '–'), num(xx(x.pe)), num(xx(x.pb, 2))]
          .concat(v.kind === 'bank' ? [] : [num(xx(x.ev))]).concat([num(pc(x.roe)), num(pc(x.m2)), num(pc(x.g))]);
        if (x.self) row.rowCls = 'rp-self';
        return row;
      };
      h += H2('So sánh doanh nghiệp cùng nhóm') + table(['Mã', 'Vốn hóa (tỷ)', 'P/E', 'P/B'].concat(v.kind === 'bank' ? [] : ['EV/EBITDA']).concat(['ROE', pr.cols.m2, pr.cols.g]),
        pr.rows.map(prow).concat([[{ html: '<b>Trung vị nhóm</b>' }, num(''), num('<b>' + xx(peer.pe) + '</b>'), num('<b>' + xx(peer.pb, 2) + '</b>')]
          .concat(v.kind === 'bank' ? [] : [num('<b>' + xx(v.ev && v.ev.mult) + '</b>')]).concat([num(''), num(''), num('')])]), 'rp-peers') +
        '<p class="rp-src">' + (pr.total > pr.rows.length - 1 ? 'Hiển thị ' + (pr.rows.length - 1) + '/' + pr.total + ' mã có vốn hóa lớn nhất của nhóm; trung vị tính trên cả nhóm. ' : '') +
        'ROE, ' + pr.cols.m2 + ', ' + pr.cols.g + ' là bình quân các kỳ trong file.</p>';
    }
    const left = [], right = [];
    if (by.ri) {
      const ri = v.ri || {};
      left.push(H2(v.kind === 'bank' ? 'P/B hợp lý theo ROE' : 'Thu nhập thặng dư (P/B hợp lý theo ROE)') + table(null, [
        ['ROE bình quân', num(pc(ri.roe))],
        ['Chi phí vốn chủ (r)', num(pc(v.r))],
        ['Tăng trưởng dài hạn (g)', num(pc(v.g))],
        ['P/B hợp lý = (ROE − g) / (r − g)', num(ri.pb == null ? '–' : xx(ri.pb, 2) + (ri.capped ? ' <small>(chặn trần)</small>' : ''))],
        ['BVPS (đồng)', num(k(ri.bvps))],
        ['<b>Giá trị (đồng/cp)</b>', num('<b>' + k(by.ri.value) + '</b>')],
      ].map((x) => [{ html: x[0] }, x[1]]), 'rp-kv'));
    }
    if (by.graham) {
      const G = v.graham;
      right.push(H2('Graham có tăng trưởng (bản 1974)') + (G ? table(null, [
        ['EPS 12 tháng (đồng)', num(k(G.eps))],
        ['Tăng trưởng LNST áp dụng (g)', num(fmt(G.gPct, 1) + '%' + (G.gHist != null && Math.abs(G.gHist * 100 - G.gPct) > 0.05 ? ' <small>(thực ' + pc(G.gHist) + ', đã chặn)</small>' : ''))],
        ['Lợi suất trái phiếu DN hạng cao (Y)', num(pc(G.y))],
        ['P/E = (' + fmt(G.base, 1) + ' + ' + fmt(G.k, 0) + 'g) × ' + fmt(G.yRef * 100, 1) + ' / Y', num(xx(G.mult))],
        ['<b>Giá trị (đồng/cp)</b>', num('<b>' + k(by.graham.value) + '</b>')],
      ].map((x) => [{ html: x[0] }, x[1]]), 'rp-kv') : '<p class="rp-muted">' + esc(by.graham.basis) + '</p>'));
    }
    if (left.length || right.length) h += '<div class="rp-cols"><div>' + left.join('') + '</div><div class="rp-side">' + right.join('') + '</div></div>';
    const dd = v.ddm;
    if (dd && dd.value != null) {
      const dS = (key, t) => { const x = dd.inputs && dd.inputs.rows.find((r0) => r0.key === key); return x && x.edited[t - 1] ? '<sup class="rp-man">*</sup>' : ''; };
      h += H2('Chiết khấu cổ tức 2 giai đoạn') + table(['Chỉ tiêu', 'Gốc'].concat(dd.rows.map((y) => 'Năm ' + y.t)), [
        [{ html: 'Tăng trưởng EPS' }, num('')].concat(dd.rows.map((y) => num(pc(y.g != null ? y.g : null) + dS('dg', y.t)))),
        [{ html: 'EPS (đồng)' }, num(k(dd.eps0))].concat(dd.rows.map((y) => num(k(y.eps)))),
        [{ html: 'Tỷ lệ chi trả tiền mặt' }, num(pc(dd.payout, 0))].concat(dd.rows.map((y) => num(pc(y.payout, 0) + dS('dp', y.t)))),
        [{ html: 'Cổ tức/cp (đồng)' }, num(k(dd.dps))].concat(dd.rows.map((y) => num(k(y.dps)))),
        [{ html: 'Giá trị hiện tại' }, num('')].concat(dd.rows.map((y) => num(k(y.pv)))),
      ], 'rp-proj') + '<p class="rp-src">Tổng hiện giá cổ tức 5 năm ' + k(dd.sumPv) + ' + hiện giá giai đoạn ổn định ' + k(dd.pvTv) + ' = <b>' + k(dd.value) +
        ' đồng/cp</b>; chiết khấu ' + pc(dd.r) + (dd.manual ? ', tăng trưởng dài hạn ' + pc(dd.gL) + '.</p><p class="rp-src"><sup class="rp-man">*</sup> Giả định nhập tay (thay số tự động): ' +
        esc(VST.valuation && VST.valuation.describeEdits ? VST.valuation.describeEdits(dd.edits) : '') + '.</p>' :
        ', tăng trưởng lợi nhuận ' + pc(dd.gs) + ' giảm dần về ' + pc(dd.gL) + ', tỷ lệ chi trả tăng dần về mức bền vững 1 − g/ROE.</p>');
    }
    const off = (v.methods || []).filter((m) => m.value == null);
    if (off.length) h += '<p class="rp-src">Không áp dụng: ' + off.map((m) => esc(m.label) + ' — ' + esc(m.basis.replace(/^Không áp dụng: /, ''))).join('; ') + '.</p>';
    pages.push(h);
    return pages;
  }

  function valuationSvg(v) {
    const ms = v.methods.filter((m) => m.value != null);
    const items = ms.map((m) => ({ label: m.label, value: m.value, cls: 'rp-vb' })).concat([{ label: 'Tổng hợp', value: v.fair, cls: 'rp-vb rp-vb-fair' }]);
    const W = 720, L = 150, R = 56, rowH = 24, top = 10, Hh = top + items.length * rowH + 22;
    const mx = Math.max.apply(null, items.map((x) => x.value).concat([v.priceVnd || 0])) * 1.08;
    const X = (x) => L + (W - L - R) * x / mx;
    let g = '';
    for (let t = 0; t <= 4; t++) {
      const xv = mx * t / 4, xx = X(xv);
      g += '<line class="rp-vgrid" x1="' + xx.toFixed(1) + '" x2="' + xx.toFixed(1) + '" y1="' + top + '" y2="' + (Hh - 18) + '"/>' +
        '<text class="rp-vaxis" x="' + xx.toFixed(1) + '" y="' + (Hh - 5) + '" text-anchor="middle">' + fmt(xv / 1000, 0) + '</text>';
    }
    items.forEach(function (it, i) {
      const y = top + i * rowH + 4, w = Math.max(1, X(it.value) - L);
      g += '<text class="rp-vlbl" x="' + (L - 8) + '" y="' + (y + 12) + '" text-anchor="end">' + esc(it.label) + '</text>' +
        '<rect class="' + it.cls + '" x="' + L + '" y="' + y + '" width="' + w.toFixed(1) + '" height="16"/>' +
        '<text class="rp-vval" x="' + (L + w + 5).toFixed(1) + '" y="' + (y + 12) + '">' + fmt(it.value / 1000) + '</text>';
    });
    if (v.priceVnd) {
      const xp = X(v.priceVnd);
      g += '<line class="rp-vprice" x1="' + xp.toFixed(1) + '" x2="' + xp.toFixed(1) + '" y1="' + (top - 4) + '" y2="' + (Hh - 18) + '"/>' +
        '<text class="rp-vptxt" x="' + (xp + 4).toFixed(1) + '" y="' + (top + 4) + '">Thị giá ' + fmt(v.price) + '</text>';
    }
    return '<svg class="rp-vchart" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Biên độ định giá">' + g + '</svg>';
  }

  // Chuỗi P/E, P/B theo ngày từ số liệu FiinPro của mã (co.v): EPS = LNST công ty mẹ (thiếu thì LNST) 4 quý gần nhất
  // (hoặc cả năm), BVPS = VCSH − lợi ích CĐKKS cuối kỳ; mỗi kỳ chỉ dùng sau ngày kết thúc kỳ + lag ngày (giả định công bố),
  // tránh dùng số chưa công bố. Thống kê: trung bình, độ lệch chuẩn, thấp/cao, phân vị hiện tại.
  function valuationHistory(bars, co, lag) {
    if (!co || !co.v || !(co.shares > 0) || !bars || bars.length < 60) return null;
    const v = co.v;
    const niK = v.niP ? 'niP' : 'ni';
    const endOf = (y, q) => Date.UTC(y, q * 3, 0) / 1000 + lag * 86400;
    const pts = (key, flow) => {
      const m = v[key] || {};
      const out = [];
      Object.keys(m).forEach(function (pk) {
        const a = /^(\d{4})$/.exec(pk), b = /^(\d{4})Q([1-4])$/.exec(pk);
        if (a && m[pk] != null) out.push({ t: endOf(+a[1], 4), v: m[pk], ann: true });
        if (b) {
          const y = +b[1], q = +b[2];
          if (!flow) { if (m[pk] != null && m[pk] !== 0) out.push({ t: endOf(y, q), v: m[pk] }); return; }
          let sum = 0;
          for (let i = 0; i < 4; i++) {
            let yy = y, qq = q - i;
            while (qq <= 0) { qq += 4; yy--; }
            const x = m[yy + 'Q' + qq];
            if (x == null) return;
            sum += x;
          }
          out.push({ t: endOf(y, q), v: sum });
        }
      });
      // Cùng mốc: ưu tiên số quý (TTM) hơn số năm.
      out.sort((x, z) => x.t - z.t || (x.ann ? -1 : 1));
      return out;
    };
    const ni = pts(niK, true);
    const eq = pts('eq', false), mi = pts('mi', false);
    const at = (list, t) => { let r = null; for (let i = 0; i < list.length && list[i].t <= t; i++) r = list[i].v; return r; };
    const pe = [], pb = [];
    bars.forEach(function (b) {
      const cap = b.close * 1000 * co.shares;
      const n = at(ni, b.time), e = at(eq, b.time), m = at(mi, b.time);
      if (n > 0 && cap / n <= 100) pe.push({ t: b.time, v: cap / n });
      const ep = e != null && m > 0 && m < e ? e - m : e;
      if (ep > 0 && cap / ep <= 20) pb.push({ t: b.time, v: cap / ep });
    });
    const stat = function (s) {
      if (s.length < 60) return null;
      const xs = s.map((x) => x.v);
      const mean = xs.reduce((a, x) => a + x, 0) / xs.length;
      const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) * (x - mean), 0) / xs.length);
      const now = xs[xs.length - 1];
      return { series: s, mean: mean, sd: sd, now: now, lo: Math.min.apply(null, xs), hi: Math.max.apply(null, xs),
        pctile: xs.filter((x) => x <= now).length / xs.length, from: s[0].t, to: s[s.length - 1].t };
    };
    const out = { pe: stat(pe), pb: stat(pb), lag: lag };
    return out.pe || out.pb ? out : null;
  }

  // Biểu đồ P/E hoặc P/B lịch sử: đường giá trị + trung bình, ±1σ (kiểu Bloomberg trong báo cáo CTCK).
  // Nhãn trục thời gian không đè nhau: mốc 3 tháng, 6 tháng (MM/YY) rồi 1, 2, 5, 10 năm (YYYY), lấy mức dày nhất còn đủ chỗ.
  // t = giây UTC từng điểm, X(i) = hoành độ, [x0, x1] = vùng vẽ (đơn vị SVG, chữ 9–10px).
  function timeTicks(t, X, x0, x1) {
    const mon = t.map((v) => { const d = new Date((v + 7 * 3600) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); });
    let out = [];
    [3, 6, 12, 24, 60, 120].some(function (step) {
      const w = step < 12 ? 27 : 21; // bề rộng chữ "07/26", "2026"
      out = [];
      mon.forEach(function (m, i) {
        if (i ? Math.floor(m / step) === Math.floor(mon[i - 1] / step) : m % step) return;
        const y = Math.floor(m / 12), x = X(i);
        if (x + w / 2 > x1 + 6) return; // sát mép phải, chữ sẽ tràn
        out.push({ x: Math.max(x, x0 + w / 2 - 6), text: step < 12 ? String(m % 12 + 1).padStart(2, '0') + '/' + String(y).slice(2) : String(y) });
      });
      return out.every((k, i) => !i || k.x - out[i - 1].x >= w + 9);
    });
    return out;
  }
  function histSvg(st, label) {
    const W = 360, Hh = 190, L = 34, R = 8, T = 10, B = 24;
    const s = st.series;
    const lo = Math.min(st.lo, st.mean - st.sd), hi = Math.max(st.hi, st.mean + st.sd);
    const pad = (hi - lo) * 0.08 || 1;
    const y0 = lo - pad, y1 = hi + pad;
    // Hoành độ theo ngày, không theo thứ tự điểm: chuỗi đã rút gọn có chỗ dày chỗ thưa, hai đồ thị cạnh nhau sẽ lệch năm.
    const X = (i) => L + (W - L - R) * (s[i].t - s[0].t) / Math.max(1, s[s.length - 1].t - s[0].t);
    const Y = (v) => T + (Hh - T - B) * (1 - (v - y0) / (y1 - y0));
    let g = '';
    for (let k = 0; k <= 4; k++) {
      const val = y0 + (y1 - y0) * k / 4, yy = Y(val);
      g += '<line class="rp-h-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '"/>' +
        '<text class="rp-h-ax" x="' + (L - 4) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end">' + fmt(val, val < 10 ? 1 : 0) + '</text>';
    }
    timeTicks(s.map((p) => p.t), X, L, W - R).forEach(function (k) {
      g += '<text class="rp-h-ax rp-h-tx" x="' + k.x.toFixed(1) + '" y="' + (Hh - 8) + '" text-anchor="middle">' + k.text + '</text>';
    });
    const hl = (v, cls) => '<line class="' + cls + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>';
    g += hl(st.mean + st.sd, 'rp-h-sd') + hl(st.mean - st.sd, 'rp-h-sd') + hl(st.mean, 'rp-h-mean');
    g += '<polyline class="rp-h-line" points="' + s.map((p, i) => X(i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ') + '"/>';
    return '<svg class="rp-hchart" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="' + esc(label) + ' lịch sử">' + g + '</svg>' +
      '<p class="rp-h-leg"><i class="rp-h-k1"></i>' + esc(label) + ' <i class="rp-h-k2"></i>Trung bình <i class="rp-h-k3"></i>±1 độ lệch chuẩn</p>';
  }

  // Trang P/E, P/B lịch sử (cần số liệu FiinPro + nến giá) và trang tóm tắt tài chính (từ định giá).
  function historyPage(r) {
    const h0 = r.valHist;
    if (!h0) return null;
    const v = r.valuation || {};
    const S = r.symbol;
    const row = (name, st, d, unit) => [name, num(fmt(st.now, d) + 'x'), num(fmt(st.mean, d) + 'x'), num(fmt(st.mean + st.sd, d) + 'x'), num(fmt(Math.max(0, st.mean - st.sd), d) + 'x'),
      num(fmt(st.lo, d) + 'x'), num(fmt(st.hi, d) + 'x'), num(fmt(st.pctile * 100, 0) + '%'),
      num(unit > 0 ? '<b>' + fmt(unit * st.mean / st.now, 0) + '</b>' : '–')];
    const priceVnd = r.close * 1000;
    let h = H2('Định giá lịch sử') + '<p>P/E, P/B của ' + esc(S) + ' theo ngày, từ ' + dateOf(Math.min((h0.pe || h0.pb).from, (h0.pb || h0.pe).from), true) +
      ': giá đóng cửa chia EPS 4 quý gần nhất (LNST cổ đông công ty mẹ) và BVPS cuối kỳ. Số liệu mỗi kỳ chỉ được dùng sau ngày kết thúc kỳ ' + h0.lag +
      ' ngày (giả định thời điểm công bố), số cổ phiếu lấy theo hiện tại.</p>';
    h += '<div class="rp-cols rp-cols-eq"><div>' + H2('P/E lịch sử của ' + S) + (h0.pe ? histSvg(h0.pe, 'P/E') : '<p class="rp-muted">Chưa đủ dữ liệu (lợi nhuận âm hoặc thiếu số liệu quý).</p>') +
      '</div><div class="rp-side">' + H2('P/B lịch sử của ' + S) + (h0.pb ? histSvg(h0.pb, 'P/B') : '<p class="rp-muted">Chưa đủ dữ liệu.</p>') + '</div></div>';
    const rows = [];
    if (h0.pe) rows.push(row('P/E', h0.pe, 1, priceVnd));
    if (h0.pb) rows.push(row('P/B', h0.pb, 2, priceVnd));
    h += H2('Thống kê bội số') + table(['Bội số', 'Hiện tại', 'Trung bình', '+1σ', '−1σ', 'Thấp nhất', 'Cao nhất', 'Phân vị', 'Giá tại TB (đ/cp)'], rows, 'rp-proj') +
      '<p class="rp-src">Phân vị: tỷ lệ số phiên có bội số thấp hơn hoặc bằng hiện tại. "Giá tại TB" = thị giá × bội số trung bình / bội số hiện tại — mức giá nếu cổ phiếu quay về bội số trung bình lịch sử.</p>';
    const notes = [];
    if (h0.pe) notes.push('P/E hiện tại ' + fmt(h0.pe.now, 1) + 'x ' + (h0.pe.now < h0.pe.mean - h0.pe.sd ? 'thấp hơn trung bình trừ 1 độ lệch chuẩn — vùng rẻ so với lịch sử' :
      h0.pe.now > h0.pe.mean + h0.pe.sd ? 'cao hơn trung bình cộng 1 độ lệch chuẩn — vùng đắt so với lịch sử' : 'nằm trong biên ±1 độ lệch chuẩn quanh trung bình ' + fmt(h0.pe.mean, 1) + 'x') + '.');
    if (h0.pb) notes.push('P/B hiện tại ' + fmt(h0.pb.now, 2) + 'x, ở phân vị ' + fmt(h0.pb.pctile * 100, 0) + '% của giai đoạn quan sát.');
    if (v.peer && v.peer.pe && h0.pe) notes.push('So với trung vị nhóm so sánh (P/E ' + fmt(v.peer.pe, 1) + 'x' + (v.peer.pb ? ', P/B ' + fmt(v.peer.pb, 2) + 'x' : '') + '), ' + esc(S) + ' đang ' +
      (h0.pe.now < v.peer.pe ? 'được định giá thấp hơn' : 'được định giá cao hơn') + ' về P/E.');
    if (notes.length) h += H2('Nhận xét') + bullets(notes.map(esc));
    return h;
  }

  function finPage(r) {
    const f = r.valuation && r.valuation.fin;
    if (!f) return null;
    const cell = (x, t) => {
      if (x == null) return num('–');
      if (t === 'bn') return num(x < 0 ? '(' + fmt(-x / 1e9, 0) + ')' : fmt(x / 1e9, 0));
      if (t === 'pct') return num(x < 0 ? '<span class="rp-dn">' + fmt(x * 100, 1) + '%</span>' : fmt(x * 100, 1) + '%');
      if (t === 'x') return num(fmt(x, 2));
      return num(fmt(x, 0));
    };
    let h = H2('Tóm tắt tài chính') + '<p>Số liệu báo cáo tài chính hợp nhất' + (f.cols.some((c) => c.p === 'L') ? '; cột TTM là 12 tháng gần nhất (tăng trưởng so với 12 tháng liền trước)' : '') +
      '. Đơn vị tỷ đồng, số âm trong ngoặc.</p>';
    h += '<table class="rp-table rp-fin"><thead><tr><th>Chỉ tiêu</th>' + f.cols.map((c) => '<th>' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      f.sections.map(function (sec) {
        return '<tr class="rp-fin-sec"><td colspan="' + (f.cols.length + 1) + '">' + esc(sec.title) + '</td></tr>' +
          sec.rows.map((rw) => '<tr><td>' + esc(rw.label) + '</td>' + rw.v.map((x) => { const c = cell(x, rw.f); return '<td class="' + c.cls + '">' + c.html + '</td>'; }).join('') + '</tr>').join('');
      }).join('') + '</tbody></table>';
    h += '<p class="rp-src">EPS, BVPS, cổ tức/cp tính theo số cổ phiếu hiện tại và phần cổ đông công ty mẹ; ROE theo VCSH công ty mẹ bình quân, ROA theo tổng tài sản bình quân.</p>';
    return h;
  }

  // Trang "Chất lượng tài sản" (VST.assetQuality qua r.valuation.aq): bảng theo kỳ, so với trung vị nhóm, nhận xét, đánh giá.
  function assetQualityPage(r) {
    const a = r.valuation && r.valuation.aq;
    if (!a || !a.sections || !a.sections.length) return null;
    const bank = a.kind === 'bank';
    const val = (x, f) => {
      if (x == null || !isFinite(x)) return '–';
      if (f === 'bn') return x < 0 ? '(' + fmt(-x / 1e9, 0) + ')' : fmt(x / 1e9, 0);
      if (f === 'pct') return (x < 0 ? '<span class="rp-dn">' : '') + fmt(x * 100, bank && Math.abs(x) < 0.1 ? 2 : 1) + '%' + (x < 0 ? '</span>' : '');
      if (f === 'pp') return (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x) * 100, 1);
      if (f === 'days') return fmt(x, 0);
      if (f === 'x') return fmt(x, 2);
      return fmt(x, 0);
    };
    let h = H2('Chất lượng tài sản') + '<p class="rp-vlead">Đánh giá chất lượng tài sản: ' + esc(a.verdict.label) + '</p><p>' + esc(a.summary) + '</p>';
    h += '<table class="rp-table rp-fin rp-aq"><thead><tr><th>Chỉ tiêu</th>' + a.cols.map((c) => '<th>' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      a.sections.map(function (sec) {
        return '<tr class="rp-fin-sec"><td colspan="' + (a.cols.length + 1) + '">' + esc(sec.title) + '</td></tr>' +
          sec.rows.map((rw) => '<tr><td>' + esc(rw.label) + '</td>' + rw.v.map((x) => '<td class="num">' + val(x, rw.f) + '</td>').join('') + '</tr>').join('');
      }).join('') + '</tbody></table>';
    h += '<p class="rp-src">' + (bank ? 'Số dư cuối quý; chi phí tín dụng và tỷ lệ hình thành nợ xấu năm hoá (× 4) trên dư nợ bình quân. Xử lý nợ ước tính = chi phí dự phòng − tăng số dư dự phòng; nợ xấu hình thành mới = tăng nợ xấu + phần đã xử lý.' :
      'Đơn vị tỷ đồng, ngày hoặc %. Số ngày = số dư bình quân đầu – cuối kỳ / doanh thu (phải thu) hoặc giá vốn (tồn kho, phải trả) × 365; cột TTM theo 12 tháng gần nhất.') + '</p>';
    const left = [];
    if (a.notes && a.notes.length) left.push(H2('Nhận xét') + bullets(a.notes.map(esc)));
    const right = [];
    if (a.peer && a.peer.rows.length) {
      right.push(H2('So với nhóm (' + a.peer.period + ')') + table(['Chỉ tiêu', r.symbol, 'Trung vị'], a.peer.rows.map(function (p) {
        const worse = p.better === 'low' ? p.self > p.med * 1.1 : p.better === 'high' ? p.self < p.med * 0.9 : false;
        const better = p.better === 'low' ? p.self < p.med * 0.9 : p.better === 'high' ? p.self > p.med * 1.1 : false;
        return [p.label, num('<b>' + val(p.self, p.f) + (p.f === 'days' ? ' ngày' : '') + '</b>', worse ? 'rp-dn' : better ? 'rp-up' : ''), num(val(p.med, p.f) + (p.f === 'days' ? ' ngày' : ''))];
      }), 'rp-aq-peer') + '<p class="rp-src">' + esc(a.peer.scope.charAt(0).toUpperCase() + a.peer.scope.slice(1)) + '. Xanh: tốt hơn nhóm, đỏ: kém hơn nhóm (lệch trên 10%).</p>');
    }
    const lim = [];
    if (a.missing && a.missing.length) lim.push('Chưa có trong dữ liệu đã nạp: ' + a.missing.join(', ') + (bank ? '.' : '. Nạp thêm file FiinPro bổ sung có các chỉ tiêu này để hoàn thiện bảng.'));
    if (a.notCovered && a.notCovered.length) lim.push('Ngoài phạm vi số liệu BCTC tổng hợp: ' + a.notCovered.join(', ') + '; cần đọc thuyết minh BCTC.');
    if (lim.length) right.push(H2('Giới hạn dữ liệu') + bullets(lim.map(esc)));
    h += right.length ? '<div class="rp-cols"><div>' + left.join('') + '</div><div class="rp-side">' + right.join('') + '</div></div>' : left.join('');
    return h;
  }

  function brandOf(r) {
    return Object.assign({ logo: '', name: 'ThảoChi Stock', unit: 'Phân tích kỹ thuật', title: 'BÁO CÁO PHÂN TÍCH', tagline: '', notice: '', disclaimer: null }, r.brand || {});
  }
  // Đầu trang 2, 3: tên báo cáo + mã bên trái, số trang bên phải, đường kẻ gradient phía dưới.
  // Chữ chuyển màu dọc xanh lá (20%) → navy như hộp chữ trong mẫu Excel bản tin. Vẽ bằng SVG <text> (CSS background-clip
  // khi in PDF để lại viền mờ quanh khối chữ ở nhiều trình xem). `inner` là các <tspan> đã escape.
  function gradText(inner, end) {
    return '<svg class="rp-gt" aria-hidden="true"><defs><linearGradient id="rp-gt-fill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0.2" stop-color="#00B74F"/><stop offset="1" stop-color="#1D4289"/></linearGradient></defs>' +
      '<text x="' + (end ? '100%' : '0') + '" y="78%"' + (end ? ' text-anchor="end"' : '') + ' fill="url(#rp-gt-fill)">' + inner + '</text></svg>';
  }
  // Đầu trang từ trang 2 (theo mẫu Excel bản tin): "MÃ | BÁO CÁO PHÂN TÍCH" chữ chuyển màu bên trái, ngày xuất báo cáo
  // màu navy bên phải, đường kẻ xanh lá mảnh phía dưới.
  function pageHead(r) {
    const B = brandOf(r), label = r.symbol + ' | ' + B.title;
    return '<div class="rp-runhead"><span aria-label="' + esc(label) + '">' + gradText(esc(r.symbol) + ' | ' + esc(B.title)) + '</span><em>' +
      dateOf(r.created != null ? r.created : r.date, true) + '</em></div>';
  }
  // Chân trang mỗi trang (theo mẫu Excel): đường kẻ xanh lá mảnh, "Tên | ĐƠN VỊ" bên trái và "Trang N" bên phải, chữ chuyển màu.
  // Số trang điền ở render() (đếm theo thứ tự trang).
  function pageFoot(r) {
    const B = brandOf(r), unit = String(B.unit).toUpperCase();
    return '<footer class="rp-foot"><span aria-label="' + esc(B.name + ' | ' + unit) + '">' +
      gradText('<tspan class="rp-gt-b">' + esc(B.name) + ' </tspan><tspan class="rp-gt-bar">|</tspan><tspan> ' + esc(unit) + '</tspan>') +
      '</span><em>' + gradText('Trang @@PAGE@@', true) + '</em></footer>';
  }

  // Tóm tắt cơ bản ngắn cho trang 1 (từ số liệu FiinPro của mã): kết quả quý gần nhất và lũy kế so với cùng kỳ,
  // biên lãi / nợ / ROE (doanh nghiệp) hoặc TOI / LNTT / nợ xấu (ngân hàng), định giá và xếp hạng.
  function fundamentalsBrief(r) {
    const co = r.company;
    const out = [];
    if (!co || !co.v) return out;
    if (co.kind === 'sec') return r.broker ? VST.brokerFund.brief(r.broker) : out;
    const bank = co.kind === 'bank';
    const v = (k, pk) => (co.v[k] && co.v[k][pk] != null ? co.v[k][pk] : null);
    const flowKey = bank ? 'toi' : 'rev';
    const qs = Object.keys(co.v[flowKey] || {}).filter((k) => /Q/.test(k) && v(flowKey, k) != null).sort();
    const bn = (x) => fmt(Math.abs(x) / 1e9, Math.abs(x) < 1e11 ? 1 : 0) + ' tỷ';
    const chg = (a, b) => (a != null && b > 0 && a >= 0 ? ' (' + pct(a / b - 1, 1) + ' svck)' : '');
    const ytd = (k, y, q) => { let t = 0; for (let i = 1; i <= q; i++) { const x = v(k, y + 'Q' + i); if (x == null) return null; t += x; } return t; };
    if (qs.length) {
      const m = /^(\d{4})Q(\d)$/.exec(qs[qs.length - 1]);
      const y = +m[1], q = +m[2], pk = y + 'Q' + q, pk0 = (y - 1) + 'Q' + q;
      const label = 'Quý ' + q + '/' + y;
      if (bank) {
        const toi = v('toi', pk), pbt = v('pbt', pk);
        out.push('<b>' + label + ':</b> tổng thu nhập hoạt động ' + bn(toi) + chg(toi, v('toi', pk0)) +
          (pbt != null ? ', LNTT ' + (pbt < 0 ? 'lỗ ' : '') + bn(pbt) + chg(pbt, v('pbt', pk0)) : '') + '.');
        if (q > 1) {
          const a = ytd('pbt', y, q), b = ytd('pbt', y - 1, q);
          if (a != null) out.push('<b>Lũy kế ' + q * 3 + ' tháng:</b> LNTT ' + bn(a) + chg(a, b) + '.');
        }
        const npl = v('npl', pk), loans = v('loans', pk), casa = v('casa', pk), dep = v('dep', pk);
        const bits = [];
        if (npl != null && loans > 0) bits.push('nợ xấu ' + fmt(npl / loans * 100, 2) + '%');
        if (casa != null && dep > 0) bits.push('CASA ' + fmt(casa / dep * 100, 1) + '%');
        if (loans != null) bits.push('dư nợ ' + fmt(loans / 1e12, 1) + ' nghìn tỷ');
        if (bits.length) out.push('<b>Chất lượng tài sản:</b> ' + bits.join(', ') + '.');
      } else {
        const rev = v('rev', pk), ni = v('ni', pk), gp = v('gp', pk);
        out.push('<b>' + label + ':</b> doanh thu ' + bn(rev) + chg(rev, v('rev', pk0)) +
          (ni != null ? ', LNST ' + (ni < 0 ? 'lỗ ' : '') + bn(ni) + chg(ni, v('ni', pk0)) : '') +
          (gp != null && rev > 0 ? ', biên gộp ' + fmt(gp / rev * 100, 1) + '%' : '') + '.');
        if (q > 1) {
          const a = ytd('rev', y, q), b = ytd('rev', y - 1, q), c = ytd('ni', y, q), d = ytd('ni', y - 1, q);
          if (a != null) out.push('<b>Lũy kế ' + q * 3 + ' tháng:</b> doanh thu ' + bn(a) + chg(a, b) + (c != null ? ', LNST ' + (c < 0 ? 'lỗ ' : '') + bn(c) + chg(c, d) : '') + '.');
        }
        const tl = v('tl', pk), eq = v('eq', pk);
        const bits = [];
        if (tl != null && eq > 0) bits.push('nợ phải trả/VCSH ' + fmt(tl / eq) + ' lần');
        // ROE 4 quý gần nhất = tổng LNST 4 quý / VCSH cuối kỳ.
        let n4 = 0, ok = true;
        for (let i = 0; i < 4; i++) { const yy = q - i > 0 ? y : y - 1, qq = ((q - i - 1 + 8) % 4) + 1; const x = v('ni', yy + 'Q' + qq); if (x == null) { ok = false; break; } n4 += x; }
        if (ok && eq > 0) bits.push('ROE 4 quý ' + fmt(n4 / eq * 100, 1) + '%');
        if (bits.length) out.push('<b>Tài chính:</b> ' + bits.join(', ') + '.');
      }
    }
    // Định giá: tóm tắt phần định giá cơ bản (giá trị hợp lý = trung bình các phương pháp); chỉ số P/E, P/B, xếp hạng nằm
    // ở bảng "Chỉ tiêu tài chính" cột phải. Không có định giá thì giữ câu ngắn cũ.
    const vl = r.valuation;
    if (vl && vl.fair != null) {
      const used = (vl.methods || []).filter((m) => m.value != null);
      out.push('<b>Định giá:</b> giá trị hợp lý <b>' + fmt(vl.fair, 0) + ' đ/cp</b> (trung bình ' + used.length + ' phương pháp)' +
        (vl.upside != null ? ', ' + (vl.upside >= 0 ? 'cao hơn' : 'thấp hơn') + ' thị giá ' + fmt(Math.abs(vl.upside) * 100, 1) + '%' : '') +
        (vl.verdict ? ' — <b>' + esc(vl.verdict) + '</b>' : '') + '.');
    } else {
      const val = [];
      if (r.row && r.row.pe != null) val.push('P/E ' + fmt(r.row.pe, 1));
      if (r.row && r.row.pb != null) val.push('P/B ' + fmt(r.row.pb, 2));
      if (r.row) val.push('xếp hạng cơ bản ' + r.row.rank + ' (' + fmt(r.row.total, 1) + '/100)');
      if (val.length) out.push('<b>Định giá:</b> ' + val.join(', ') + (r.review ? ' — đánh giá chung <b>' + esc(r.review.verdict) + '</b>' : '') + '.');
    }
    return out;
  }

  // Bảng "Chỉ tiêu tài chính" nhỏ ở trang 1 (2 cặp chỉ tiêu – giá trị mỗi hàng): P/E, P/B, EPS, BVPS, ROE, vốn hóa,
  // xếp hạng cơ bản, đánh giá chung. Không có dữ liệu cơ bản thì không hiện.
  function keyFinTable(r) {
    const row = r.row, v = r.valuation;
    if (!row && !v) return fundTable(r);
    const num = (x) => ({ html: x, cls: 'num' });
    const mk = (id) => (row && row.marks && row.marks[id] ? row.marks[id].x : null);
    const eps = v && v.eps != null ? v.eps : row && row.eps, bvps = v && v.bvps != null ? v.bvps : row && row.bvps;
    const roe = mk('roe') != null ? mk('roe') : v && v.hist ? v.hist.roeL : null;
    const f = (x, n, suf) => (x == null || !isFinite(x) ? '–' : fmt(x, n) + (suf || ''));
    const cells = [
      ['P/E', f(row && row.pe, 1, 'x')], ['P/B', f(row && row.pb, 2, 'x')],
      ['EPS (đ)', f(eps, 0)], ['BVPS (đ)', f(bvps, 0)],
      ['ROE', f(roe != null ? roe * 100 : null, 1, '%')], ['Vốn hóa (tỷ)', f(row && row.cap != null ? row.cap / 1e9 : null, 0)],
    ];
    if (row) cells.push(['Xếp hạng', row.rank + ' (' + fmt(row.total, 1) + ')']);
    if (r.review) cells.push(['Đánh giá', esc(r.review.verdict)]);
    else if (v && v.beta != null) cells.push(['Beta', fmt(v.beta, 2)]);
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) {
      const a = cells[i], b = cells[i + 1] || ['', ''];
      rows.push([a[0], num('<b>' + a[1] + '</b>'), b[0], num(b[1] ? '<b>' + b[1] + '</b>' : '')]);
    }
    return H2('Chỉ tiêu tài chính') + table(null, rows, 'rp-kv rp-keyfin');
  }

  // Mã chưa có file FiinPro: số có sẵn trên web (VST.prAny.fund), ghi nguồn; không có số nào thì bỏ hẳn bảng.
  function fundTable(r) {
    // Công ty chứng khoán có file FiinPro: số tính từ file; không tính được P/E, P/B thì dùng số có sẵn trên web.
    const own = r.broker ? VST.brokerFund.fund(r.broker) : null, d = own && (own.pe != null || own.pb != null) ? own : r.fund;
    if (!d) return '';
    const cells = [['P/E', d.pe, 1, 'x'], ['P/B', d.pb, 2, 'x'], ['EPS (đ)', d.eps, 0], ['BVPS (đ)', d.bvps, 0], ['ROE', d.roe != null ? d.roe * 100 : null, 1, '%'], ['Vốn hóa (tỷ)', d.cap != null ? d.cap / 1e9 : null, 0]]
      .filter((c) => c[1] != null && isFinite(c[1])).map((c) => [c[0], '<b>' + fmt(c[1], c[2]) + (c[3] || '') + '</b>']);
    if (!cells.length) return '';
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) rows.push([cells[i][0], num(cells[i][1]), cells[i + 1] ? cells[i + 1][0] : '', num(cells[i + 1] ? cells[i + 1][1] : '')]);
    return H2('Chỉ tiêu tài chính') + table(null, rows, 'rp-kv rp-keyfin') + (d.note ? '<p class="rp-src">' + esc(d.note) + '.</p>' : '');
  }

  // Báo cáo chỉ số: đổi chữ của cổ phiếu ("giá", "cổ phiếu", "thị giá") sang chữ của chỉ số trong phần nhận định dùng chung.
  // "tỷ trọng cổ phiếu", "đánh giá", "định giá", "giá trị" giữ nguyên.
  const INDEX_WORDS = [['Vị trí trong nền giá', 'Vị trí trong biên độ dao động'], ['nền giá tham chiếu', 'vùng điểm tham chiếu'], ['Mức giá', 'Mức điểm'], ['vùng giá', 'vùng điểm'],
    ['đứng giá', 'đứng yên'], ['% thị giá', '% chỉ số']];
  function indexWords(html) {
    INDEX_WORDS.forEach(function (w) { html = html.split(w[0]).join(w[1]); });
    return html.replace(/(tỷ trọng )?([Cc])ổ phiếu/g, (m, keep, c) => (keep ? m : c === 'C' ? 'Chỉ số' : 'chỉ số'))
      .replace(/(\p{L}+ )?(giá|Giá)(?!\p{L})( trị)?/gu, (m, pre, g, tail) => (tail || /^(đánh|định) $/i.test(pre || '') ? m : (pre || '') + (g === 'Giá' ? 'Chỉ số' : 'chỉ số')));
  }

  // Viết hoa chữ cái đầu sau dấu ":" (": giá tăng…" → ": Giá tăng…"), kể cả khi nhãn in đậm "<b>Xác nhận:</b> đóng cửa…".
  // Chỉ sửa phần chữ giữa các thẻ HTML (không đụng thuộc tính); dấu ":" phải đứng cuối đoạn chữ hoặc trước khoảng trắng
  // (giờ "8:30", "https://" không bị ảnh hưởng). Gặp ký tự khác chữ cái trước (số, dấu) thì thôi.
  function capAfterColon(html) {
    let pending = false;
    return html.split(/(<[^>]*>)/).map(function (part) {
      if (!part || part.charAt(0) === '<') return part;
      let out = '';
      for (let k = 0; k < part.length; k++) {
        const ch = part.charAt(k);
        if (pending && !/\s/.test(ch)) {
          pending = false;
          if (/\p{Ll}/u.test(ch) && !/^[^\s]*(@|www\.|:\/\/)/.test(part.slice(k))) { out += ch.toUpperCase(); continue; }
        }
        if (ch === ':' && (k === part.length - 1 || /\s/.test(part.charAt(k + 1)))) pending = true;
        out += ch;
      }
      return out;
    }).join('');
  }

  // Bảng "Chỉ báo kỹ thuật" trang 1 (xu hướng ngày/tuần/tháng + RSI, MACD, ADX, SMA): dùng chung báo cáo kỹ thuật và kết hợp.
  function indicatorTables(r) {
    const I = r.ind || {};
    const words = r.isIndex ? ['TĂNG', 'GIẢM'] : ['MUA', 'BÁN'];
    const act = (buy) => ({ cls: 'num rp-act ' + (buy ? 'rp-up' : 'rp-dn'), html: words[buy ? 0 : 1] });
    const trendRow = (lbl, v) => ({ html: v ? (r.close >= v ? '<b class="rp-up">' + words[0] + '</b>' : '<b class="rp-dn">' + words[1] + '</b>') : '–', cls: 'num rp-act' });
    return H2('Chỉ báo kỹ thuật') +
      table(['', 'Ngày', 'Tuần', 'Tháng'], [['Xu hướng', trendRow('d', r.ma20), trendRow('w', r.ma50), trendRow('m', r.ma200)]], 'rp-ind rp-trend') +
      table(['Chỉ báo', 'Giá trị', r.isIndex ? 'Tín hiệu' : 'Hành động'], [
        ['RSI (14)', num(fmt(r.rsi, 2)), act(r.rsi <= 30 || (r.rsi > 50 && r.rsi < 70))],
        ['MACD (12,26)', num(fmt(I.macd, 2)), act(I.macd > I.macdSig)],
        ['ADX (14)', num(fmt(I.adx, 2)), act(I.pdi > I.mdi)],
        ['SMA5', num(fmt(I.sma5)), act(r.close >= I.sma5)],
        ['SMA20', num(fmt(r.ma20)), act(r.close >= r.ma20)],
        ['SMA50', num(fmt(r.ma50)), act(r.close >= r.ma50)],
        ['SMA100', num(fmt(I.sma100)), I.sma100 ? act(r.close >= I.sma100) : '–'],
        ['SMA200', num(fmt(r.ma200)), r.ma200 ? act(r.close >= r.ma200) : '–'],
      ], 'rp-ind');
  }

  // 3 trang báo cáo kỹ thuật (mỗi phần tử là một <section class="rp-page"> hoàn chỉnh).
  function techPages(r) {
    const p = r.plan, S = esc(r.symbol), kc1 = r.kc1, fi = fundamentalsInfo(r), I = r.ind || {};
    const rec = r.stance.cls === 'pos' ? 'TÍCH CỰC' : r.stance.cls === 'neg' ? 'ĐỨNG NGOÀI' : 'THEO DÕI';
    const upside = p.t1 / r.close - 1;
    let h = '';

    const pages = [];
    // ================= TRANG 1 =================
    h += '<section class="rp-page">' + banner(r);
    h += '<h1 class="rp-title">' + esc(headline(r)) + '</h1>';

    // Chiến lược + ô mã.
    // Trang 1: một lưới 2 cột độc lập (không thẳng hàng theo hàng) — trái: chiến lược, tóm tắt, đồ thị;
    // phải: điểm nhấn, khuyến nghị, chỉ báo xếp sát nhau.
    let L = H2('Chiến lược hành động') +
      table(null, [
        [{ cls: 'rp-tag rp-up', html: 'MUA' }, { html: 'Ưu tiên mua khi giá lùi về vùng <b>' + fmt(p.buyLo) + ' – ' + fmt(p.buyHi) + '</b>' +
          (p.breakout ? '; hoặc mua phá vỡ khi đóng cửa trên <b>' + fmt(p.breakout) + '</b> kèm khối lượng ≥ ' + fmt(p.volReq / 1e6, 1) + ' triệu cp.' : '.') }],
        [{ cls: 'rp-tag rp-dn', html: 'BÁN' }, { html: 'Chốt lời từng phần quanh <b>' + fmt(p.t1) + ' – ' + fmt(p.t2) + '</b>; cắt lỗ nếu đóng cửa dưới <b>' + fmt(p.stop) + '</b>' +
          (p.pivot && r.close < p.pivot.p ? '. Xu hướng lớn chỉ đổi chiều khi vượt ' + p.pivot.label + ' (' + fmt(p.pivot.p) + ').' : '.') }],
      ], 'rp-strategy');
    let R = H2('Điểm nhấn') +
      '<div class="rp-ticker"><div class="rp-tk-sym">' + S + '</div><div class="rp-tk-r"><b class="rp-tk-rec rp-' + r.stance.cls + '">' + rec + '</b>' +
      '<b class="rp-tk-up ' + (upside >= 0 ? 'rp-up' : 'rp-dn') + '">' + (upside >= 0 ? '↑ ' : '↓ ') + apct(upside) + '</b>' +
      '<span>Mục tiêu ' + fmt(p.t1) + '</span></div></div>';

    // Tóm tắt + khuyến nghị.
    // Trang 1 giữ ý chính (nhịp hiện tại, bản chất xu hướng, hàm ý hành động); ý "giới hạn" và "điểm tích cực/trừ" sang trang 2.
    const bold = (t) => esc(t).replace(/^(Mặt tích cực cần ghi nhận:|Hàm ý hành động:|Nền cơ bản là điểm trừ:|Nền cơ bản hỗ trợ:|Tuy nhiên)/, '<b>$1</b>');
    const all = summaryParagraphs(r);
    const isMore = (t) => /^(Tuy nhiên|Mặt tích cực|Nền cơ bản)/.test(t);
    const sum = all.filter((t) => !isMore(t)).map(bold);
    const more = all.filter(isMore).map(bold);
    const brief = fundamentalsBrief(r);
    L += H2('Tóm tắt xu hướng kỹ thuật') + bullets(sum) + (brief.length ? H2('Tóm tắt cơ bản') + bullets(brief) : '');
    R += H2('Khuyến nghị') +
      table(null, [
        ['Quan điểm', num('<b class="rp-' + r.stance.cls + '">' + rec + '</b>')],
        ['Giá hiện tại', num('<b>' + fmt(r.close) + '</b> <small class="' + (r.chg1 >= 0 ? 'rp-up' : 'rp-dn') + '">' + pct(r.chg1) + '</small>')],
        ['Trạng thái', num('<b class="rp-state-' + r.state.id + '">' + esc(r.state.label) + '</b>')],
        ['Giá mục tiêu', num('<b>' + fmt(p.t1) + ' → ' + fmt(p.t2) + '</b>')],
        ['Tiềm năng tăng giá', tone(upside)],
        ['Vùng giải ngân', num(fmt(p.buyLo) + ' – ' + fmt(p.buyHi))],
        [{ cls: 'rp-dn', html: 'Ngưỡng cắt lỗ' }, num('&lt;' + fmt(p.stop), 'rp-dn')],
        ['Tỷ lệ R mua lùi', num(p.rrPull != null ? fmt(Math.max(0, p.rrPull)) + 'R' : '–')],
        p.pivot ? ['Mốc ' + (r.close < p.pivot.p ? 'đổi' : 'giữ') + ' xu hướng', num(p.pivot.label + ' ' + fmt(p.pivot.p))] : ['', ''],
      ], 'rp-kv');

    // Biểu đồ + chỉ báo.
    L += H2('Đồ thị kỹ thuật ' + r.symbol) + chartSvg(r);
    R += indicatorTables(r) + keyFinTable(r);
    h += '<div class="rp-cols rp-fill"><div>' + L + '</div><div class="rp-side">' + R + '</div></div>';
    pages.push(h + pageFoot(r) + '</section>');

    // ================= TRANG 2 =================
    h = '<section class="rp-page">' + pageHead(r);
    // Vị thế xu hướng (chữ) + hiệu suất / so sánh (bảng).
    const b = r.bar;
    const pos = more.slice();
    pos.push('<b>Nến phiên cuối:</b> mở ' + fmt(b.open) + ' — cao ' + fmt(b.high) + ' — thấp ' + fmt(b.low) + ' — đóng ' + fmt(b.close) + '. ' +
      (r.candlePos >= 0.8 ? 'Đóng cửa sát đỉnh nến, bên mua giữ thế chủ động.' : r.candlePos <= 0.2 ? 'Đóng cửa sát đáy nến, bên bán chiếm ưu thế.' : 'Đóng cửa giữa thân nến, hai bên giằng co.') +
      ' Biên độ nến bằng ' + fmt((b.high - b.low) / r.atr, 1) + ' lần ATR14 (ATR14 = ' + fmt(r.atr) + ', ' + apct(r.atr / r.close) + ' thị giá).');
    // (Vị thế so với MA20/50/200 đã có trong bảng chỉ báo trang 1.)
    if (r.lastLows.length === 2) pos.push('<b>Đáy ' + (r.higherLow ? 'sau cao hơn' : 'sau thấp hơn') + ' đáy trước:</b> ' + fmt(r.lastLows[0].p) + ' (' + dateOf(r.lastLows[0].t) + ') → ' + fmt(r.lastLows[1].p) + ' (' + dateOf(r.lastLows[1].t) + ').');
    if (r.lastHighs.length >= 2) pos.push('<b>Chuỗi đỉnh ' + (r.lowerHighs ? 'thấp dần' : r.higherHighs ? 'cao dần' : 'đan xen') + ':</b> ' + r.lastHighs.map((x) => fmt(x.p)).join(' → ') + '.');
    pos.push('<b>Vị trí trong nền giá:</b> ' + fmt(r.win[10].pos * 100, 0) + '% nền 10 phiên, ' + fmt(r.win[20].pos * 100, 0) + '% nền 20 phiên' + (r.win[250].full ? ', ' + fmt(r.win[250].pos * 100, 0) + '% nền 250 phiên' : '') + '.');
    if (r.lim.ceil) pos.push('<b>Biên độ phiên kế tiếp (±' + fmt(r.band * 100, 0) + '%):</b> trần ' + fmt(r.lim.ceil) + ' — sàn ' + fmt(r.lim.floor) + '.');
    const perfRows = r.perf.map((x) => [x.k + ' phiên', x.v == null ? '–' : tone(x.v)]);
    const i = r.idx;
    let side = H2('Hiệu suất') + table(['Khung', 'Thay đổi'], perfRows, 'rp-kv');
    if (i) {
      side += H2('So với VN-Index') + table(['Chỉ tiêu', r.symbol, 'VN-Index'], [
        ['20 phiên', r.perf[2].v == null ? '–' : tone(r.perf[2].v), tone(i.chg20)],
        ['So với MA20', tone(r.close / r.ma20 - 1), i.ma20 ? tone(i.close / i.ma20 - 1) : '–'],
        ['So với MA200', r.ma200 ? tone(r.close / r.ma200 - 1) : '–', i.ma200 ? tone(i.close / i.ma200 - 1) : '–'],
        ['RSI14', num(fmt(r.rsi, 1)), num(fmt(i.rsi, 1))],
        ['KL / BQ20', num(r.volRatio == null ? '–' : fmt(r.volRatio) + '×'), num(i.volRatio == null ? '–' : fmt(i.volRatio) + '×')],
      ], 'rp-kv');
    }
    h += '<div class="rp-cols"><div>' + H2('Vị thế xu hướng') + bullets(pos) +
      (i ? '<p class="rp-note">→ ' + S + ((r.perf[2].v || 0) > (i.chg20 || 0) ? ' mạnh hơn thị trường trong 20 phiên.' : ' chưa mạnh hơn thị trường.') +
        (i.ma20 && i.close < i.ma20 ? ' Chỉ số chung còn dưới MA20 nên nhịp tăng đơn lẻ khó duy trì lâu.' : '') + '</p>' : '') +
      '</div><div>' + side + '</div></div>';

    // Kháng cự – hỗ trợ.
    // Bảng mốc: bỏ giá trần/sàn phiên sau (chỉ là giới hạn biên độ, đã nêu ở phần cấu trúc giá).
    h += '<hr class="rp-rule">' + H2('Các mức kháng cự — hỗ trợ') + table(['Loại', 'Mức giá', 'Khoảng cách', 'Cơ sở'],
      r.res.filter((x) => !x.lim).map((x, k) => [{ cls: 'rp-dn', html: '<b>KC ' + (k + 1) + '</b>' }, num('<b>' + fmt(x.p, x.ma ? 3 : 2) + '</b>'), tone(x.d), x.basis])
        .concat(r.sup.filter((x) => !x.lim).map((x, k) => [{ cls: 'rp-up', html: '<b>HT ' + (k + 1) + '</b>' }, num('<b>' + fmt(x.p, x.ma ? 3 : 2) + '</b>'), tone(x.d), x.basis])), 'rp-levels');
    const near = r.res.filter((x) => x.d < 0.15);
    const lv = [];
    if (near.length >= 3) lv.push('phía trên ' + fmt(near[0].p) + ' có ' + near.length + ' mốc kháng cự trong biên độ ' + fmt(near[near.length - 1].d * 100, 1) + '% — đường đi lên bị chặn nhiều lớp');
    if (r.win[250].full && r.sup.length && r.sup[r.sup.length - 1].p <= r.win[250].lo * 1.005) lv.push('dưới ' + fmt(r.win[250].lo) + ' chưa có nền giá tham chiếu trong 250 phiên');
    if (lv.length) h += '<p class="rp-alert"><b>Lưu ý:</b> ' + esc(lv.join('; ')) + '.</p>';

    // Dòng tiền + khối ngoại.
    const flow = [];
    flow.push('<b>Khối lượng phiên cuối ' + fmt(b.volume, 0) + ' cp</b>, gấp ' + fmt(r.volRatio) + ' lần bình quân 20 phiên (' + fmt(r.avgVol20, 0) + '); giá trị giao dịch bình quân 20 phiên ' + fmt(r.avgValue20 / 1e9, 1) + ' tỷ đồng.');
    const recent = r.chart.bars.slice(-6), upVol = [];
    for (let k = 1; k < recent.length; k++) if (recent[k].close > recent[k - 1].close && recent[k].volume > r.avgVol20) upVol.push(dateOf(recent[k].time));
    if (upVol.length) flow.push('<b>Giá tăng kèm khối lượng trên trung bình</b> ở ' + upVol.length + '/5 phiên gần nhất (' + upVol.join(', ') + ').');
    if (i && i.volRatio) flow.push('<b>' + (r.volRatio > i.volRatio * 1.3 ? 'Dòng tiền vào ' + S + ' mạnh hơn mặt bằng chung' : 'Dòng tiền vào ' + S + ' tương đương mặt bằng chung') + ':</b> ' + fmt(r.volRatio) + '× so với ' + fmt(i.volRatio) + '× của VN-Index.');
    if (kc1) flow.push('<b>Điểm cần quan sát:</b> khối lượng cao mà giá không vượt ' + fmt(kc1.p) + ' là dấu hiệu phân phối.');
    let fside;
    if (r.foreign) {
      const f = r.foreign;
      flow.push('<b>Khối ngoại ' + f.n + ' phiên:</b> ' + (f.sum >= 0 ? 'mua ròng ' : 'bán ròng ') + fmt(Math.abs(f.sum) / 1e9, 1) + ' tỷ đồng (' + f.buys + ' phiên mua ròng); 3 phiên gần nhất ' +
        (f.last3 >= 0 ? 'mua ròng ' : 'bán ròng ') + fmt(Math.abs(f.last3) / 1e9, 1) + ' tỷ' + (f.stale ? ' (số liệu chưa cập nhật tới phiên gần nhất)' : '') + '.');
      fside = H2('Giao dịch NĐTNN (tỷ đồng)') + foreignSvg(f) + '<p class="rp-src rp-src-c">Từ ' + dateOf(f.from) + ' đến ' + dateOf(f.to, true) + '</p>';
    } else {
      flow.push('<span class="rp-muted"><b>Khối ngoại:</b> chưa có dữ liệu.</span>');
      fside = H2('Giao dịch NĐTNN') + '<p class="rp-muted">Chưa có dữ liệu khối ngoại.</p>';
    }
    h += '<div class="rp-cols"><div>' + H2('Dòng tiền') + bullets(flow) + '</div><div>' + fside + '</div></div>';
    pages.push(h + pageFoot(r) + '</section>');

    // ================= TRANG 3 =================
    h = '<section class="rp-page">' + pageHead(r);
    // Nền cơ bản.
    const fr = [];
    if (fi.ni != null) fr.push(['LNST ' + fi.qLabel, num(fmt(fi.ni / 1e9, 0) + ' tỷ'), fi.niYoY != null ? tone(fi.niYoY, 0) : '–']);
    if (fi.ytd != null) fr.push(['LNST ' + fi.ytdLabel, num(fmt(fi.ytd / 1e9, 0) + ' tỷ'), fi.ytdYoY != null ? tone(fi.ytdYoY, 0) : '–']);
    if (r.broker) VST.brokerFund.rows(r.broker).forEach((x) => fr.push([x[0], num(x[1]), x[2] != null ? tone(x[2], 0) : '–']));
    if (r.pbStat) fr.push(['P/B (phân vị 1 năm)', num(fmt(r.pbStat.now)), num(fmt(r.pbStat.pctile * 100, 0) + '%')]);
    if (r.row && r.row.pe != null) fr.push(['P/E', num(fmt(r.row.pe, 1)), '']);
    if (r.valuation && r.valuation.fair) fr.push(['Giá trị hợp lý', num(fmt(r.valuation.fair / 1000)), tone(r.valuation.fair / (r.close * 1000) - 1, 1)]);
    else if (r.row && r.row.iv) fr.push(['Giá trị nội tại', num(fmt(r.row.iv / 1000)), tone(r.close * 1000 / r.row.iv - 1, 1)]);
    if (r.row) fr.push(['Xếp hạng cơ bản', num(r.row.rank + ''), num(fmt(r.row.total, 1) + '/100')]);
    const fl = [];
    if (r.review && r.review.paragraphs && r.review.paragraphs[0]) fl.push(esc(r.review.paragraphs[0]));
    if (r.broker) VST.brokerFund.points(r.broker).forEach((t) => fl.push(t));
    if (fi.niYoY != null) fl.push(fi.niYoY <= -0.2 ? '<b>Tác động kỹ thuật:</b> lợi nhuận suy giảm, nền cơ bản chưa đỡ được đà tăng bền.' : fi.niYoY >= 0.2 ? '<b>Tác động kỹ thuật:</b> lợi nhuận tăng trưởng mạnh, hỗ trợ xu hướng giá.' : '<b>Tác động kỹ thuật:</b> lợi nhuận đi ngang, tác động trung tính.');
    if (r.pbStat && r.ma200) fl.push('<b>Hàm ý định giá:</b> nếu P/B về trung vị một năm (' + fmt(r.pbStat.median) + ') thì thị giá tương ứng khoảng ' + fmt(r.pbStat.priceAtMedian) + ' — ' + (r.pbStat.priceAtMedian > r.ma200 ? 'trên MA200; ràng buộc nằm ở lợi nhuận và cấu trúc giá hơn là định giá.' : 'vẫn dưới MA200.'));
    if (r.review) fl.push('<b>Đánh giá cơ bản chung:</b> ' + esc(r.review.verdict) + '.');
    // Mã chưa có số liệu FiinPro thì bỏ cả khối.
    if (fl.length || fr.length) h += '<div class="rp-cols"><div>' + H2('Nền cơ bản tác động đến kỹ thuật') + (fl.length ? bullets(fl) : '<p class="rp-muted">Chưa có số liệu cơ bản trong file FiinPro đã nạp.</p>') +
      '</div><div>' + H2('Thông tin tài chính') + (fr.length ? table(['Chỉ tiêu', 'Giá trị', 'Thay đổi'], fr, 'rp-kv') : '<p class="rp-muted">–</p>') + '</div></div>';

    // Kịch bản: 3 thẻ.
    h += H2('Ba kịch bản cho các phiên tới') + '<div class="rp-scns">' + r.scenarios.map(function (sc) {
      return '<section class="rp-scn rp-' + sc.cls + '"><header><b>' + esc(sc.title.replace(/^KỊCH BẢN \d — /, '')) + '</b><span>' + sc.prob + '%</span></header>' +
        sc.rows.map((x) => '<p><b>' + esc(x[0]) + ':</b> ' + esc(x[1]) + '</p>').join('') + '</section>';
    }).join('') + '</div><p class="rp-src">Xác suất là ước lượng theo luật (MA20/MA200, RSI, khối lượng, VN-Index), không phải kết quả mô hình định lượng.</p>';

    // Kết luận (3 đoạn kiểu bản tin, xem conclusion) + mốc theo dõi: ngay sau 3 kịch bản ở trang 3 (phần kỹ thuật).
    const watch = [];
    if (kc1) watch.push([num('<b>' + fmt(kc1.p) + '</b>'), 'Kháng cự gần nhất. Đóng cửa trên mức này kèm KL ≥ ' + fmt(r.avgVol20 / 1e6, 1) + ' triệu cp → kịch bản bứt phá.']);
    r.supP.slice(0, 3).forEach(function (x, k) {
      watch.push([num('<b>' + fmt(x.p, x.ma ? 3 : 2) + '</b>' + (x.ma ? ' <small>' + x.ma + '</small>' : '')), k === 0 ? 'Hỗ trợ gần nhất. Lùi về đây là cơ hội mua; đóng cửa dưới là cảnh báo đầu tiên.' : x.ma === 'MA20' ? 'Ranh giới nhịp ngắn hạn. Mất mốc này với KL tăng → kịch bản 3.' : x.basis]);
    });
    if (r.win[250].full) watch.push([num('<b>' + fmt(r.win[250].lo) + '</b>'), 'Đáy 250 phiên — thủng là phá cấu trúc dài hạn.']);
    if (r.ma200 && r.close < r.ma200) watch.push([num('<b>' + fmt(r.ma200, 3) + '</b> <small>MA200</small>'), 'Mốc xác nhận đảo chiều xu hướng lớn.']);
    h += H2('Kết luận và lịch theo dõi') + (r.texts && r.texts.concl && r.texts.concl.length ? r.texts.concl : conclusion(r)).map((t) => '<p>' + esc(t) + '</p>').join('') +
      table(['Mốc theo dõi', 'Ý nghĩa và hành động'], watch, 'rp-watch');
    pages.push(h + pageFoot(r) + '</section>');
    return pages;
  }

  // Dải tiêu đề đầu trang 1 (tên báo cáo, doanh nghiệp, ngày xuất, logo).
  function banner(r) {
    const B = brandOf(r), unit = esc(B.unit).replace(' ', '<br>');
    return '<header class="rp-banner"><div class="rp-banner-l"><div class="rp-banner-t">' + esc(B.title) + '</div>' +
      '<div class="rp-banner-s">' + (B.tagline ? '<b>' + esc(B.tagline) + '</b> · ' : '') + esc(r.name || r.symbol) + (r.isIndex ? '' : ' (' + esc(r.exchange) + ': ' + esc(r.symbol) + ')') + ' · ' + dateOf(r.created != null ? r.created : r.date, true) + '</div></div>' +
      '<div class="rp-banner-r">' + (B.logo ? '<img class="rp-logo" src="' + esc(B.logo) + '" alt="' + esc(B.name) + '">' : '<b>' + esc(B.name) + '</b>') +
      '<i>' + unit + '</i></div></header>';
  }

  // Khuyến nghị theo định giá: tiềm năng (giá trị hợp lý / thị giá − 1) ≥ mốc → nhãn; xét từ trên xuống.
  const VAL_REC = [[0.25, 'MUA', 'pos'], [0.1, 'KHẢ QUAN', 'pos'], [-0.1, 'NẮM GIỮ', 'neu'], [-Infinity, 'BÁN', 'neg']];
  function valuationRec(v, list) {
    const L = list && list.length ? list : VAL_REC;
    if (!v || v.upside == null) return { label: 'CHƯA ĐỦ DỮ LIỆU', cls: 'neu' };
    const x = L.find((t) => v.upside >= (t[0] == null ? -Infinity : t[0])) || L[L.length - 1];
    return { label: x[1], cls: x[2] };
  }

  // ---------- Luận điểm đầu tư (kết luận định giá 3 đoạn kiểu báo cáo CTCK) ----------
  // (1) khuyến nghị + giá trị hợp lý, tiềm năng, cổ tức → tổng lợi nhuận kỳ vọng; cách tính, biên độ, nhóm so sánh vs dòng tiền; vùng tích lũy;
  // (2) cơ sở định giá: P/E, P/B so với trung vị nhóm và lịch sử, bội số ngầm định tại giá trị hợp lý, ROE vs chi phí vốn, độ nhạy DCF;
  // (3) rủi ro / yếu tố hỗ trợ lấy từ số liệu (LNST 12 tháng, dòng tiền, tồn kho, nợ vay, độ phân tán, cổ tức) + hành động.
  // Trả mảng chữ thuần (chưa escape). o: { recs, buyMargin } như valuationCover.
  // Câu ngắn cho trang 1: tổng lợi nhuận kỳ vọng = tiềm năng + lợi suất cổ tức tiền mặt (bỏ trống nếu không có cổ tức).
  function totalReturnNote(r) {
    const v = r.valuation, price = (v && v.priceVnd) || r.close * 1000;
    const dps = v && v.ddm && v.ddm.dps > 0 ? v.ddm.dps : null;
    if (!v || v.upside == null || !(dps / price >= 0.005)) return '';
    return ' Cộng cổ tức tiền mặt (lợi suất ' + fmt(dps / price * 100, 1) + '%), tổng lợi nhuận kỳ vọng khoảng ' + pct(v.upside + dps / price, 1) + '.';
  }
  function investmentThesis(r, o) {
    o = o || {};
    const v = r.valuation;
    if (!v) return [];
    const S = r.symbol;
    if (v.fair == null) return [(v.paragraphs && v.paragraphs[0]) || S + ' chưa đủ dữ liệu để định giá.'];
    const d0 = (x) => fmt(x, 0), p1 = (x) => fmt(x * 100, 1) + '%', xx = (x, n) => fmt(x, n == null ? 1 : n) + 'x';
    const rec = valuationRec(v, o.recs), m = o.buyMargin != null ? o.buyMargin : 0.15;
    const price = v.priceVnd || r.close * 1000, buyBelow = v.fair * (1 - m);
    const by = {};
    (v.methods || []).forEach((x) => { if (x.value != null) by[x.id] = x; });
    const used = Object.keys(by).length;
    // Số liệu tài chính theo nhãn dòng (cột cuối = TTM hoặc năm gần nhất).
    const fin = v.fin;
    const fv = function (label, back) {
      if (!fin) return null;
      for (const sec of fin.sections) for (const row of sec.rows) if (row.label === label) { const i = row.v.length - 1 - (back || 0); return i >= 0 ? row.v[i] : null; }
      return null;
    };
    const lastIsTtm = fin && fin.cols.length && fin.cols[fin.cols.length - 1].p === 'L';
    const out = [];

    // (1) Khuyến nghị.
    const up = v.upside;
    let a = 'Chúng tôi đánh giá ' + S + ' ở mức ' + rec.label + ' với giá trị hợp lý ' + d0(v.fair) + ' đồng/cp, ' +
      (up >= 0 ? 'cao hơn' : 'thấp hơn') + ' thị giá ' + d0(price) + ' đồng khoảng ' + apct(up, 1) + '.';
    const dps = v.ddm && v.ddm.dps > 0 ? v.ddm.dps : fv('Cổ tức tiền mặt/cp (đồng)');
    const yld = dps > 0 && price > 0 ? dps / price : null;
    if (yld >= 0.005) a += ' Cộng cổ tức tiền mặt ' + d0(dps) + ' đồng/cp (lợi suất ' + p1(yld) + '), tổng lợi nhuận kỳ vọng khoảng ' + pct(up + yld, 1) + '.';
    a += ' Giá trị hợp lý là trung bình cộng ' + used + ' phương pháp (tỷ trọng bằng nhau), biên độ ' + d0(v.lo) + ' – ' + d0(v.hi) + ' đồng/cp.';
    const rel = ['pe', 'pb', 'ev', 'graham'].filter((k) => by[k]).map((k) => by[k].value);
    const flow = ['ri', 'dcf', 'fcfe', 'ddm'].filter((k) => by[k]).map((k) => by[k].value);
    if (rel.length && flow.length) {
      const rm = mean(rel), fm = mean(flow), rng = (arr) => (arr.length > 1 ? d0(Math.min.apply(null, arr)) + ' – ' + d0(Math.max.apply(null, arr)) : d0(arr[0]));
      a += ' Nhóm so sánh bội số cho giá trị ' + rng(rel) + ', ' + (Math.abs(rm / fm - 1) < 0.15 ? 'tương đồng với' : rm < fm ? 'thấp hơn' : 'cao hơn') +
        (v.kind === 'bank' ? ' nhóm thu nhập thặng dư' + (by.ddm ? ' và chiết khấu cổ tức' : '') : ' nhóm chiết khấu dòng tiền và thu nhập thặng dư') + ' (' + rng(flow) + ').';
    }
    a += up > m ? ' Vùng tích lũy hợp lý dưới ' + d0(buyBelow) + ' đồng/cp (biên an toàn ' + fmt(m * 100, 0) + '%).'
      : up > 0 ? ' Biên an toàn hiện chưa tới ' + fmt(m * 100, 0) + '%; vùng tích lũy hợp lý dưới ' + d0(buyBelow) + ' đồng/cp.'
        : ' Thị giá đã vượt giá trị hợp lý; chỉ nên mua lại khi giá về dưới ' + d0(buyBelow) + ' đồng/cp.';
    out.push(a);

    // (2) Cơ sở định giá.
    const pe = v.eps > 0 ? price / v.eps : null, pb = v.bvps > 0 ? price / v.bvps : null;
    const peer = v.peer || {}, h0 = r.valHist || {};
    let b = '';
    if (pe || pb) {
      b = S + ' đang giao dịch ở ' + [pe ? 'P/E ' + xx(pe) : null, pb ? 'P/B ' + xx(pb, 2) : null].filter(Boolean).join(' và ');
      const cmp = [];
      if (pe && peer.pe) cmp.push(pe < peer.pe ? 'thấp hơn' : 'cao hơn');
      if (peer.pe || peer.pb) b += ', ' + (cmp[0] || 'so với') + ' trung vị ' + (peer.scope || 'nhóm so sánh') + ' (' + [peer.pe ? xx(peer.pe) : null, peer.pb ? xx(peer.pb, 2) : null].filter(Boolean).join(' và ') + ')';
      const hs = h0.pe || h0.pb, hl = h0.pe ? 'P/E' : 'P/B';
      if (hs) b += '; so với lịch sử, ' + hl + ' hiện tại ' + (hs.now < hs.mean - hs.sd ? 'thấp hơn trung bình trừ 1 độ lệch chuẩn (' + xx(hs.mean, h0.pe ? 1 : 2) + ')' :
        hs.now > hs.mean + hs.sd ? 'cao hơn trung bình cộng 1 độ lệch chuẩn (' + xx(hs.mean, h0.pe ? 1 : 2) + ')' : 'quanh trung bình ' + xx(hs.mean, h0.pe ? 1 : 2)) +
        ', ở phân vị ' + fmt(hs.pctile * 100, 0) + '%';
      b += '.';
      const imp = [v.eps > 0 ? 'P/E ' + xx(v.fair / v.eps) : null, v.bvps > 0 ? 'P/B ' + xx(v.fair / v.bvps, 2) : null].filter(Boolean);
      if (imp.length) {
        const ref = h0.pe && v.eps > 0 ? { now: v.fair / v.eps, mean: h0.pe.mean } : h0.pb && v.bvps > 0 ? { now: v.fair / v.bvps, mean: h0.pb.mean } : null;
        b += ' Tại giá trị hợp lý, bội số ngầm định là ' + joinList(imp) + (ref ? ', ' + (ref.now <= ref.mean ? 'vẫn không vượt' : 'cao hơn') + ' mức trung bình lịch sử' : '') + '.';
      }
    }
    if (v.hist && v.hist.roe != null && v.r) {
      const roeTtm = lastIsTtm ? fv('ROE') : null;
      b += (b ? ' ' : '') + 'ROE bình quân ' + p1(v.hist.roe) + (v.hist.roe > v.r ? ' cao hơn' : ' thấp hơn') + ' chi phí vốn chủ ' + p1(v.r) +
        (v.hist.roe > v.r ? ', doanh nghiệp vẫn tạo thêm giá trị trên vốn' : ', doanh nghiệp chưa tạo thêm giá trị trên vốn') +
        (roeTtm != null && roeTtm < v.hist.roe - 0.03 ? '; tuy vậy ROE 12 tháng gần nhất đã giảm còn ' + p1(roeTtm) : '') + '.';
    }
    const dc = v.dcf && v.dcf.value != null ? v.dcf : null;
    if (dc && dc.sens && dc.sens.grid && dc.sens.grid.length === 5) {
      const loV = dc.sens.grid[4][2], hiV = dc.sens.grid[0][2], step = dc.sens.waccs[4] - dc.sens.waccs[2];
      if (loV != null && hiV != null) b += ' Kết quả DCF nhạy với giả định: WACC thay đổi ±' + fmt(step * 100, 1) + ' điểm % làm giá trị FCFF dao động ' + d0(loV) + ' – ' + d0(hiV) + ' đồng/cp' +
        (dc.tvShare > 0.75 ? ', giá trị cuối kỳ chiếm ' + fmt(dc.tvShare * 100, 0) + '% giá trị doanh nghiệp' : '') + '.';
    }
    if (b) out.push(b);

    // (3) Rủi ro, hỗ trợ, hành động.
    const risk = [], supp = [];
    const ni0 = fv('LNST cổ đông công ty mẹ'), ni1 = fv('LNST cổ đông công ty mẹ', 1);
    const niTxt = lastIsTtm ? '12 tháng gần nhất' : 'năm gần nhất';
    const niChg = ni0 != null && ni1 > 0 ? ni0 / ni1 - 1 : null;
    if (niChg != null && niChg <= -0.15) risk.push('LNST ' + niTxt + ' (' + fmt(ni0 / 1e9, 0) + ' tỷ) giảm ' + apct(niChg, 0) + ' so với ' + (fin.cols[fin.cols.length - 2] || {}).label + ' (' + fmt(ni1 / 1e9, 0) + ' tỷ)');
    else if (niChg != null && niChg >= 0.15) supp.push('LNST ' + niTxt + ' tăng ' + apct(niChg, 0) + ' so với ' + (fin.cols[fin.cols.length - 2] || {}).label);
    const cfo = fv('Dòng tiền kinh doanh (CFO)'), inv = fv('Hàng tồn kho'), inv1 = fv('Hàng tồn kho', 1);
    if (cfo != null && cfo < 0) risk.push('dòng tiền kinh doanh ' + niTxt + ' âm ' + fmt(-cfo / 1e9, 0) + ' tỷ' + (inv > 0 && inv1 > 0 && inv / inv1 - 1 > 0.1 ? ' do hàng tồn kho tăng lên ' + fmt(inv / 1e9, 0) + ' tỷ' : ''));
    else if (v.quality && v.quality.ratio < 0.7) risk.push('dòng tiền kinh doanh chỉ bằng ' + fmt(v.quality.ratio * 100, 0) + '% LNST cộng dồn ' + v.quality.years + ' năm');
    else if (v.quality && v.quality.ratio >= 1) supp.push('lợi nhuận chuyển thành tiền tốt (dòng tiền kinh doanh bằng ' + fmt(v.quality.ratio * 100, 0) + '% LNST ' + v.quality.years + ' năm)');
    const de = v.kind === 'corp' ? fv('Nợ vay / VCSH') : null;
    if (de != null && de >= 1) risk.push('nợ vay cao (' + fmt(de, 2) + ' lần vốn chủ)');
    else if (de != null && de <= 0.5) supp.push('nợ vay thấp (' + fmt(de, 2) + ' lần vốn chủ)');
    if (v.ddm && v.ddm.years >= 4 && v.ddm.of) supp.push('cổ tức tiền mặt đều ' + v.ddm.years + '/' + v.ddm.of + ' năm');
    if (v.spread && v.spread >= 2) risk.push('các phương pháp chênh nhau ' + fmt(v.spread, 1) + ' lần nên độ tin cậy của định giá chưa cao');
    if (!v.betaInfo) risk.push('chưa tính được beta (tạm lấy 1)');
    let c = risk.length ? 'Rủi ro chính là ' + joinList(risk) + '.' : 'Chưa ghi nhận rủi ro lớn từ số liệu tài chính.';
    if (supp.length) c += ' Yếu tố hỗ trợ là ' + joinList(supp) + '.';
    if (niChg != null && niChg <= -0.15) c += ' Nếu lợi nhuận các quý tới không phục hồi, giá trị hợp lý có thể bị điều chỉnh xuống.';
    c += up > 0 ? ' Nhà đầu tư dài hạn có thể tích lũy dưới ' + d0(buyBelow) + ', nắm giữ trong vùng ' + d0(buyBelow) + ' – ' + d0(v.fair) + ' và cân nhắc chốt lời khi giá vượt ' + d0(v.fair) +
      (v.hi > v.fair ? ' (trên ' + d0(v.hi) + ' là vùng đắt)' : '') + '.'
      : ' Nhà đầu tư nên ưu tiên chốt lời hoặc đứng ngoài, chờ giá về dưới ' + d0(buyBelow) + ' đồng/cp.';
    out.push(c);
    return out;
  }

  // Trang 1 báo cáo định giá: cùng bố cục trang 1 báo cáo kỹ thuật (2 cột, đồ thị giá), nội dung xoay quanh định giá.
  //   Trái: chiến lược theo định giá (vùng mua có biên an toàn, vùng chốt lời), tóm tắt định giá, tóm tắt cơ bản, đồ thị.
  //   Phải: ô mã + khuyến nghị theo tiềm năng, bảng khuyến nghị, giá theo từng phương pháp, chỉ tiêu tài chính.
  function valuationCover(r, o) {
    const v = r.valuation, S = esc(r.symbol), k = (x) => (x == null || !isFinite(x) ? '–' : fmt(x, 0));
    const pc = (x) => (x == null || !isFinite(x) ? '–' : fmt(x * 100, 1) + '%');
    const rec = valuationRec(v, o.recs), m = o.buyMargin != null ? o.buyMargin : 0.15;
    const used = (v.methods || []).filter((x) => x.value != null);
    const buyBelow = v.fair != null ? v.fair * (1 - m) : null;
    let h = '<section class="rp-page">' + banner(r);
    const head = v.fair != null
      ? (v.verdict ? v.verdict.toUpperCase() : 'GIÁ TRỊ HỢP LÝ ' + k(v.fair) + ' Đ/CP') + (v.upside != null ? ', ' + (v.upside >= 0 ? 'TIỀM NĂNG TĂNG GIÁ ' : 'GIÁ CAO HƠN GIÁ TRỊ HỢP LÝ ') + apct(v.upside >= 0 ? v.upside : 1 / (1 + v.upside) - 1) : '')
      : 'CHƯA ĐỦ DỮ LIỆU ĐỊNH GIÁ';
    h += '<h1 class="rp-title">' + esc(head) + '</h1>';

    let L = H2('Chiến lược theo định giá') + table(null, v.fair != null ? [
      [{ cls: 'rp-tag rp-up', html: 'MUA' }, { html: 'Tích lũy khi giá dưới <b>' + k(buyBelow) + ' đ/cp</b> (biên an toàn ≥ ' + fmt(m * 100, 0) + '% so với giá trị hợp lý ' + k(v.fair) + ').' }],
      [{ cls: 'rp-tag rp-dn', html: 'BÁN' }, { html: 'Cân nhắc chốt lời khi giá vượt giá trị hợp lý <b>' + k(v.fair) + '</b>; trên cận trên biên độ định giá <b>' + k(v.hi) + '</b> là vùng đắt.' }],
    ] : [[{ cls: 'rp-tag', html: '–' }, { html: 'Chưa đủ số liệu để tính giá trị hợp lý.' }]], 'rp-strategy');
    const sum = [];
    if (v.fair != null) {
      sum.push('<b>Giá trị hợp lý ' + k(v.fair) + ' đ/cp</b> là trung bình cộng ' + used.length + ' phương pháp (tỷ trọng bằng nhau): ' + esc(used.map((x) => x.label).join(', ')) + '.');
      sum.push('<b>Biên độ các phương pháp:</b> ' + k(v.lo) + ' – ' + k(v.hi) + ' đ/cp; thị giá hiện tại ' + k(v.priceVnd) + ' đ/cp.');
    }
    (v.paragraphs || []).slice(1).filter((t) => /^(Kết luận định giá:|Chất lượng lợi nhuận:|Lưu ý)/.test(t))
      .forEach((t) => sum.push(esc(/^Kết luận định giá:/.test(t) ? t.replace(/^(Kết luận định giá: [^.]*\.)/, '$1' + totalReturnNote(r)) : t)
        .replace(/^(Kết luận định giá:|Chất lượng lợi nhuận:|Lưu ý:?)/, '<b>$1</b>')));
    if (!sum.length && v.paragraphs && v.paragraphs[0]) sum.push(esc(v.paragraphs[0]));
    const brief = fundamentalsBrief(r).filter((t) => !/^<b>Định giá:/.test(t));
    L += H2('Tóm tắt định giá') + bullets(sum) + (brief.length ? H2('Tóm tắt cơ bản') + bullets(brief) : '');
    L += H2('Đồ thị giá ' + r.symbol) + chartSvg(r);

    let R = H2('Điểm nhấn') +
      '<div class="rp-ticker"><div class="rp-tk-sym">' + S + '</div><div class="rp-tk-r"><b class="rp-tk-rec rp-' + rec.cls + '">' + esc(rec.label) + '</b>' +
      (v.upside != null ? '<b class="rp-tk-up ' + (v.upside >= 0 ? 'rp-up' : 'rp-dn') + '">' + (v.upside >= 0 ? '↑ ' : '↓ ') + apct(v.upside) + '</b>' : '') +
      '<span>Giá trị hợp lý ' + k(v.fair) + '</span></div></div>';
    const recRows = [
      ['Quan điểm', num('<b class="rp-' + rec.cls + '">' + esc(rec.label) + '</b>')],
      ['Giá hiện tại (đ/cp)', num('<b>' + k(v.priceVnd) + '</b>')],
      ['Giá trị hợp lý (đ/cp)', num('<b>' + k(v.fair) + '</b>')],
      ['Tiềm năng tăng giá', v.upside != null ? tone(v.upside) : num('–')],
      ['Biên độ định giá', num(k(v.lo) + ' – ' + k(v.hi))],
      ['Vùng tích lũy', num(buyBelow != null ? '&lt;' + k(buyBelow) : '–')],
      ['Chi phí vốn chủ', num(pc(v.r))],
      ['Tăng trưởng dài hạn', num(pc(v.g))],
      ['Beta', num(v.beta != null ? fmt(v.beta, 2) : '–')],
    ];
    R += H2('Khuyến nghị') + table(null, recRows, 'rp-kv');
    const mRows = (v.methods || []).map((x) => [x.label, num(x.value == null ? '<span class="rp-muted">–</span>' : k(x.value)),
      x.value == null || !v.priceVnd ? num('–') : tone(x.value / v.priceVnd - 1, 1)]);
    if (mRows.length) R += H2('Giá theo phương pháp (đ/cp)') + table(['Phương pháp', 'Giá', 'So thị giá'], mRows, 'rp-ind');
    R += keyFinTable(r);
    h += '<div class="rp-cols rp-fill"><div>' + L + '</div><div class="rp-side">' + R + '</div></div>';
    return h + pageFoot(r) + '</section>';
  }

  // Khuyến nghị chung báo cáo kết hợp: ma trận [định giá pos/neu/neg][kỹ thuật pos/neu/neg] → [nhãn, màu].
  const MIX_REC = {
    pos: { pos: ['MUA', 'pos'], neu: ['TÍCH LŨY', 'pos'], neg: ['THEO DÕI MUA', 'neu'] },
    neu: { pos: ['NẮM GIỮ', 'neu'], neu: ['NẮM GIỮ', 'neu'], neg: ['GIẢM TỶ TRỌNG', 'neg'] },
    neg: { pos: ['LƯỚT SÓNG NGẮN', 'neu'], neu: ['GIẢM TỶ TRỌNG', 'neg'], neg: ['BÁN', 'neg'] },
  };
  function mixedRec(r, o) {
    const vr = valuationRec(r.valuation, o && o.recs), M = (o && o.mixRecs) || MIX_REC;
    const x = (M[vr.cls] || {})[r.stance.cls] || ['THEO DÕI', 'neu'];
    return { label: x[0], cls: x[1], val: vr };
  }

  // Trang 1 báo cáo kết hợp: bố cục trang 1 kỹ thuật, nhưng khuyến nghị = định giá × xu hướng (mixedRec);
  // chiến lược gộp vùng mua kỹ thuật với giá trị hợp lý; tóm tắt định giá + kỹ thuật + cơ bản; giá tính theo nghìn đồng.
  function mixedCover(r, o) {
    const v = r.valuation, p = r.plan, S = esc(r.symbol), rec = mixedRec(r, o);
    const fairK = v.fair != null ? v.fair / 1000 : null, upside = v.upside;
    const techRec = r.stance.cls === 'pos' ? 'TÍCH CỰC' : r.stance.cls === 'neg' ? 'TIÊU CỰC' : 'TRUNG LẬP';
    const valWord = { pos: 'ĐỊNH GIÁ HẤP DẪN', neu: 'ĐỊNH GIÁ HỢP LÝ', neg: 'ĐỊNH GIÁ ĐẮT' }[rec.val.cls] || 'ĐỊNH GIÁ';
    let h = '<section class="rp-page">' + banner(r);
    h += '<h1 class="rp-title">' + esc(valWord + ', ' + headline(r)) + '</h1>';

    const buyNote = fairK != null ? (p.buyHi <= fairK ? ', thấp hơn giá trị hợp lý ' + fmt(fairK) + ' (biên an toàn ' + apct(1 - p.buyHi / fairK, 1) + ')' : ', đã cao hơn giá trị hợp lý ' + fmt(fairK) + ' — chỉ phù hợp giao dịch ngắn hạn') : '';
    let L = H2('Chiến lược đầu tư') + table(null, [
      [{ cls: 'rp-tag rp-up', html: 'MUA' }, { html: 'Tích lũy vùng <b>' + fmt(p.buyLo) + ' – ' + fmt(p.buyHi) + '</b> (hỗ trợ kỹ thuật)' + esc(buyNote) +
        (p.breakout ? '; hoặc mua phá vỡ khi đóng cửa trên <b>' + fmt(p.breakout) + '</b> kèm khối lượng.' : '.') }],
      [{ cls: 'rp-tag rp-dn', html: 'BÁN' }, { html: 'Mục tiêu ngắn hạn <b>' + fmt(p.t1) + ' – ' + fmt(p.t2) + '</b>' + (fairK != null ? ', mục tiêu theo định giá <b>' + fmt(fairK) + '</b>' : '') +
        '; cắt lỗ nếu đóng cửa dưới <b>' + fmt(p.stop) + '</b>.' }],
    ], 'rp-strategy');
    const used = (v.methods || []).filter((x) => x.value != null);
    const vs = [];
    if (fairK != null) vs.push('<b>Giá trị hợp lý ' + fmt(fairK) + '</b> (nghìn đồng/cp, trung bình ' + used.length + ' phương pháp), ' +
      (upside >= 0 ? 'cao hơn' : 'thấp hơn') + ' thị giá ' + apct(upside) + ' — <b>' + esc(v.verdict || '') + '</b>; biên độ các phương pháp ' + fmt(v.lo / 1000) + ' – ' + fmt(v.hi / 1000) + '.');
    (v.paragraphs || []).slice(1).filter((t) => /^Chất lượng lợi nhuận:/.test(t)).forEach((t) => vs.push(esc(t).replace(/^(Chất lượng lợi nhuận:)/, '<b>$1</b>')));
    const bold = (t) => esc(t).replace(/^(Mặt tích cực cần ghi nhận:|Hàm ý hành động:|Nền cơ bản là điểm trừ:|Nền cơ bản hỗ trợ:|Tuy nhiên)/, '<b>$1</b>');
    const ts = summaryParagraphs(r).filter((t) => !/^(Tuy nhiên|Mặt tích cực|Nền cơ bản)/.test(t)).map(bold);
    const brief = fundamentalsBrief(r).filter((t) => !/^<b>Định giá:/.test(t));
    L += H2('Tóm tắt định giá') + bullets(vs) + H2('Tóm tắt xu hướng kỹ thuật') + bullets(ts) + (brief.length ? H2('Tóm tắt cơ bản') + bullets(brief) : '');
    L += H2('Đồ thị kỹ thuật ' + r.symbol) + chartSvg(r);

    let R = H2('Điểm nhấn') +
      '<div class="rp-ticker"><div class="rp-tk-sym">' + S + '</div><div class="rp-tk-r"><b class="rp-tk-rec rp-' + rec.cls + '">' + esc(rec.label) + '</b>' +
      (upside != null ? '<b class="rp-tk-up ' + (upside >= 0 ? 'rp-up' : 'rp-dn') + '">' + (upside >= 0 ? '↑ ' : '↓ ') + apct(upside) + '</b>' : '') +
      '<span>Giá trị hợp lý ' + (fairK != null ? fmt(fairK) : '–') + '</span></div></div>';
    R += H2('Khuyến nghị') + table(null, [
      ['Quan điểm chung', num('<b class="rp-' + rec.cls + '">' + esc(rec.label) + '</b>')],
      ['Định giá', num('<b class="rp-' + rec.val.cls + '">' + esc(rec.val.label) + '</b>')],
      ['Kỹ thuật', num('<b class="rp-' + r.stance.cls + '">' + techRec + '</b> <small>' + esc(r.state.label) + '</small>')],
      ['Giá hiện tại', num('<b>' + fmt(r.close) + '</b> <small class="' + (r.chg1 >= 0 ? 'rp-up' : 'rp-dn') + '">' + pct(r.chg1) + '</small>')],
      ['Giá trị hợp lý', num('<b>' + (fairK != null ? fmt(fairK) : '–') + '</b>')],
      ['Tiềm năng theo định giá', upside != null ? tone(upside) : num('–')],
      ['Mục tiêu kỹ thuật', num(fmt(p.t1) + ' → ' + fmt(p.t2))],
      ['Vùng giải ngân', num(fmt(p.buyLo) + ' – ' + fmt(p.buyHi))],
      [{ cls: 'rp-dn', html: 'Ngưỡng cắt lỗ' }, num('&lt;' + fmt(p.stop), 'rp-dn')],
    ], 'rp-kv');
    R += indicatorTables(r) + keyFinTable(r);
    h += '<div class="rp-cols rp-fill"><div>' + L + '</div><div class="rp-side">' + R + '</div></div>';
    return h + pageFoot(r) + '</section>';
  }

  // Trang cuối: tuyên bố miễn trừ trách nhiệm + liên hệ (VST.config.powerrank.report.brand.disclaimer).
  function disclaimerPage(r) {
    const D = brandOf(r).disclaimer;
    if (!D || !D.paragraphs || !D.paragraphs.length) return '';
    return '<section class="rp-page rp-disc-page">' + pageHead(r) +
      '<h2 class="rp-disc-t">' + esc(D.title || 'MIỄN TRỪ TRÁCH NHIỆM') + '</h2>' +
      D.paragraphs.map((t) => '<p class="rp-disc">' + esc(t) + '</p>').join('') +
      (D.contactsTitle && D.contacts && D.contacts.length ? '<h2 class="rp-disc-t rp-contact-t">' + esc(D.contactsTitle) + '</h2>' : '') +
      (D.contacts || []).map((c) => '<div class="rp-contact"><b>' + esc(c.title) + '</b>' + (c.lines || []).map((x) => '<span>' + esc(x) + '</span>').join('') + '</div>').join('') +
      pageFoot(r) + '</section>';
  }

  // Mảnh dùng chung cho báo cáo chỉ số (js/index-report.js): cùng bảng, biểu đồ, đầu và chân trang với báo cáo cổ phiếu.
  const KIT = { fmt: fmt, sgn: sgn, pct: pct, apct: apct, esc: esc, dateOf: dateOf, joinList: joinList, table: table, tone: tone, num: num, H2: H2, bullets: bullets, headline: headline, banner: banner,
    pageHead: pageHead, pageFoot: pageFoot, chartSvg: chartSvg, indicatorTables: indicatorTables, foreignSvg: foreignSvg, histSvg: histSvg, summaryParagraphs: summaryParagraphs, conclusion: conclusion, indexWords: indexWords };

  // Loại báo cáo: 'tech' = kỹ thuật (trang 1–3), 'val' = định giá (trang 1 định giá + các trang định giá),
  // 'full' = kết hợp (kỹ thuật + định giá). Không có định giá thì 'val'/'full' lùi về 'tech'.
  const KINDS = ['tech', 'val', 'full'];
  // render(r, { kind, recs, buyMargin, titles: { tech, val, full } }). Trang miễn trừ luôn ở cuối.
  function render(r, opts) {
    const o = opts || {};
    let kind = KINDS.indexOf(o.kind) >= 0 ? o.kind : 'full';
    if (kind !== 'tech' && !r.valuation) kind = 'tech';
    const B = brandOf(r), titles = o.titles || {};
    const title = titles[kind] || (kind === 'val' ? 'BÁO CÁO ĐỊNH GIÁ' : B.title);
    const rr = Object.assign({}, r, { brand: Object.assign({}, B, { title: title }) });
    const vpage = (pg) => '<section class="rp-page">' + pageHead(rr) + pg + pageFoot(rr) + '</section>';
    // Chất lượng tài sản đứng trước các trang định giá (phân tích trước, định giá sau — như bản tin CTCK).
    const valPages = () => [assetQualityPage(rr)].filter(Boolean).concat(valuationPages(rr, o), [historyPage(rr), finPage(rr)].filter(Boolean)).map(vpage);
    let pages = [];
    if (kind === 'tech') pages = rr.isIndex ? VST.indexReport.pages(rr, KIT) : techPages(rr);
    if (kind === 'full') pages = [mixedCover(rr, o)].concat(techPages(rr).slice(1));
    if (kind === 'val') pages = [valuationCover(rr, o)];
    if (kind !== 'tech') pages = pages.concat(valPages());
    // Viết hoa sau dấu ":" (trang miễn trừ giữ nguyên: email, website sau dấu ":").
    let h = capAfterColon(pages.join('')) + disclaimerPage(rr);
    let pg = 0;
    h = h.replace(/@@PAGE@@/g, () => String(++pg));
    return '<article class="rp-paper" data-kind="' + kind + '">' + h + '</article>';
  }

  VST.techReport = { analyze: analyze, render: render, KINDS: KINDS, valuationRec: valuationRec, mixedRec: mixedRec, _: { assetQualityPage: assetQualityPage, investmentThesis: investmentThesis, normalizeForeign: normalizeForeign, capAfterColon: capAfterColon, fmt: fmt, summaryParagraphs: summaryParagraphs, conclusion: conclusion, indexWords: indexWords, fundamentalsInfo: fundamentalsInfo, valuationHistory: valuationHistory } };
})();
