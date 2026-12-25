// Tab "Hôm nay" của Quant VN — hàm thuần (VST.daily), không đụng DOM hay mạng: thời gian phiên, quy khối lượng phiên đang
// chạy ra ước tính cả phiên, sát trần, trạng thái VN-Index. Từ 25/12/2026 mã báo mua lấy theo VST.edge (js/edge.js).
// Luật cũ (BUY, metricsAt, score: nổ khối lượng vượt đỉnh thì mua) đã đo trên giá thật là thua mức chung của rổ, chỉ giữ lại
// để tests/strategy-audit.html đối chiếu.
(function (root) {
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest;
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;

  // ---------- Thời gian phiên ----------

  function vnDay(t) { return Math.floor((t + VN_OFFSET) / DAY); }
  function vnMinutes(t) { return Math.floor(((t + VN_OFFSET) % DAY) / 60); }

  // Phiên của ngày `now` đã chốt chưa (sau 15:00 giờ VN).
  function sessionDone(now) { return vnMinutes(now) >= 15 * 60; }

  // Phần khối lượng cả phiên đã khớp (0–1) theo giờ VN: nội suy đường VST.VOL_CURVE (config.js; KL không đều theo giờ,
  // ~43% khớp buổi sáng, ATC ~11%). Không có đường thì tính theo thời gian khớp lệnh 9:00–11:30, 13:00–14:45 (255 phút).
  function curveShare(m, curve) {
    if (m >= curve[curve.length - 1][0]) return 1;
    if (m <= curve[0][0]) return 0;
    for (let k = 1; k < curve.length; k++) {
      const a = curve[k - 1], b = curve[k];
      if (m <= b[0]) return a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]);
    }
    return 1;
  }
  function sessionFraction(now, curve) {
    const m = vnMinutes(now);
    if (curve === undefined) curve = VST.VOL_CURVE;
    if (curve && curve.length > 1) return curveShare(m, curve);
    let done;
    if (m < 9 * 60) done = 0;
    else if (m < 11 * 60 + 30) done = m - 9 * 60;
    else if (m < 13 * 60) done = 150;
    else if (m < 14 * 60 + 45) done = 150 + m - 13 * 60;
    else done = 255;
    return done / 255;
  }

  // Nến có phiên đang diễn ra: thay KL phiên hôm nay bằng KL ước tính cả phiên (KL đến giờ / phần KL đã khớp,
  // tối thiểu `minFrac` để đầu phiên không phóng đại quá). curve: đường KL theo giờ (mặc định VST.VOL_CURVE,
  // null = theo thời gian). Trả về { bars, live, frac }.
  function projectToday(bars, now, minFrac, curve) {
    if (!bars || !bars.length) return { bars: bars, live: false, frac: 1 };
    const last = bars[bars.length - 1];
    if (vnDay(last.time) !== vnDay(now) || sessionDone(now)) return { bars: bars, live: false, frac: 1 };
    const frac = sessionFraction(now, curve);
    if (frac >= 1) return { bars: bars, live: true, frac: 1 };
    const f = Math.max(frac, minFrac == null ? 0.2 : minFrac);
    const out = bars.slice();
    out[out.length - 1] = Object.assign({}, last, { volume: last.volume / f });
    return { bars: out, live: true, frac: frac };
  }

  // ---------- Luật cũ (đối chiếu), sát trần ----------

  const BUY = {
    avgN: 20,             // KL, GTGD trung bình 20 phiên trước
    lookback: 20,         // vượt đỉnh 20 phiên trước
    longLookback: 55,     // thưởng thêm khi vượt đỉnh 55 phiên
    ma: 20,               // giá phải trên MA20
    maLong: 50,           // MA20 trên MA50 = xu hướng tăng
    volMult: 1.5,         // KL (ước tính cả phiên) ≥ 1,5 lần TB 20 phiên
    minValue: 10e9,       // GTGD phiên (ước tính cả phiên) ≥ 10 tỷ đồng
    minAvgValue: 3e9,     // GTGD TB 20 phiên ≥ 3 tỷ đồng
    minChange: 0.03,      // chưa vượt đỉnh thì phải tăng từ 3%…
    closePos: 0.7,        // …và giá đang ở 30% trên cùng của biên độ phiên
    maxExtend: 0.15,      // bỏ mã đã cách MA20 quá 15% (dễ mua đuổi đỉnh)
    ceilFrac: 0.95,       // bỏ mã sát trần (≥ 95% biên độ) vì khó khớp mua
    limits: { hose: 0.07, hnx: 0.10, upcom: 0.15 },
    watchVolMult: 1.3,
    watchMinValue: 5e9,
  };

  function barValue(b) { return b.close * bt.PRICE_UNIT * b.volume; }

  function sma(bars, i, n) {
    if (i - n + 1 < 0) return null;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += bars[j].close;
    return s / n;
  }

  // Biên độ của mã vào ngày của một nến. exchange: tên sàn, hoặc { cut, before, after } cho mã đổi sàn (VST.exchanges.spec).
  function limitAt(p, exchange, time) {
    const e = exchange && typeof exchange === 'object' ? (time >= exchange.cut ? exchange.after : exchange.before) : exchange;
    return p.limits[e] || p.limits.hose;
  }

  // Chỉ số của nến i và mức đạt. null khi chưa đủ 20 phiên trước đó. exchange: 'hose' | 'hnx' | 'upcom' (biên độ trần).
  // Trả về { change, volRatio, value, avgValue, breakout, breakout55, closePos, aboveMa, extend, trendUp, nearCeil,
  // buy, watch }: buy = đạt điểm mua, watch = chưa đạt nhưng đáng theo dõi.
  function metricsAt(bars, i, exchange, p) {
    p = p || BUY;
    const need = Math.max(p.avgN, p.lookback, p.ma);
    if (!bars || i < need || i >= bars.length) return null;
    const b = bars[i], prev = bars[i - 1].close;
    let vs = 0, val = 0, hi = -Infinity, hi55 = -Infinity;
    for (let j = i - p.avgN; j < i; j++) { vs += bars[j].volume; val += barValue(bars[j]); }
    for (let j = i - p.lookback; j < i; j++) hi = Math.max(hi, bars[j].high);
    if (i >= p.longLookback) for (let j = i - p.longLookback; j < i; j++) hi55 = Math.max(hi55, bars[j].high);
    const avgVol = vs / p.avgN;
    const avgValue = val / p.avgN;
    const change = prev > 0 ? b.close / prev - 1 : 0;
    const volRatio = avgVol > 0 ? b.volume / avgVol : 0;
    const range = b.high - b.low;
    const ma = sma(bars, i, p.ma);
    const maL = sma(bars, i, p.maLong);
    const limit = limitAt(p, exchange, b.time);
    const breakout = b.close > hi;
    const m = {
      change: change, volRatio: volRatio, value: barValue(b), avgValue: avgValue,
      breakout: breakout, breakout55: breakout && hi55 > -Infinity && b.close > hi55,
      closePos: range > 0 ? (b.close - b.low) / range : (change > 0 ? 1 : 0),
      aboveMa: ma != null && b.close > ma, extend: ma > 0 ? b.close / ma - 1 : 0,
      trendUp: ma != null && maL != null && ma > maL,
      nearCeil: change >= limit * p.ceilFrac,
    };
    const base = change > 0 && m.aboveMa && !m.nearCeil && m.extend <= p.maxExtend && avgValue >= p.minAvgValue;
    const trigger = breakout || (change >= p.minChange && m.closePos >= p.closePos);
    m.buy = base && trigger && volRatio >= p.volMult && m.value >= p.minValue;
    m.watch = !m.buy && base && volRatio >= p.watchVolMult && m.value >= p.watchMinValue;
    return m;
  }

  // Điểm 0–100: KL đột biến 30 (đủ điểm từ 5 lần), vượt đỉnh 20 phiên 20 (+5 khi vượt cả đỉnh 55 phiên), mức tăng 15
  // (đủ điểm từ 6%), vị trí giá trong biên độ phiên 10, nhóm hút tiền mạnh 15 (nhóm có tiền vào: 7), MA20 > MA50 5.
  function score(m, sectorHot, sectorIn) {
    let s = Math.min(m.volRatio, 5) / 5 * 30;
    if (m.breakout) s += 20;
    if (m.breakout55) s += 5;
    s += Math.max(0, Math.min(m.change, 0.06)) / 0.06 * 15;
    s += m.closePos * 10;
    if (sectorHot) s += 15; else if (sectorIn) s += 7;
    if (m.trendUp) s += 5;
    return Math.round(s);
  }

  // Trạng thái thị trường từ nến VN-Index: { close, ma20, ma50, ret20, level: 'strong' | 'neutral' | 'weak', label }.
  // strong: trên cả MA20 và MA50, MA20 > MA50; weak: dưới cả MA20 và MA50; còn lại neutral.
  function marketState(index) {
    if (!index || index.length < 50) return null;
    const i = index.length - 1, c = index[i].close;
    const ma20 = sma(index, i, 20), ma50 = sma(index, i, 50);
    const ret20 = index[i - 20].close > 0 ? c / index[i - 20].close - 1 : null;
    const level = c > ma20 && c > ma50 && ma20 > ma50 ? 'strong' : c < ma20 && c < ma50 ? 'weak' : 'neutral';
    const label = level === 'strong' ? 'Xu hướng tăng' : level === 'weak' ? 'Xu hướng giảm' : 'Đi ngang / giằng co';
    const ma100 = sma(index, i, 100);
    return { close: c, ma20: ma20, ma50: ma50, ma100: ma100, above100: ma100 == null ? null : c > ma100, ret20: ret20, level: level, label: label, time: index[i].time };
  }

  // Câu về VN-Index và MA100, theo kết quả chạy thử danh mục 10 mã mua theo điểm Kiểm lại (tests/strategy-audit.html?mode=port; chỉ số có từ 8/2017) và đo từng điểm mua (mode=short, mkt).
  function marketNote(ms) {
    if (!ms || ms.above100 == null) return '';
    return ms.above100 ? 'VN-Index trên MA100. Từ 2022 điểm mua vẫn chỉ quanh hòa vốn, nên chọn ít mã, điểm cao.'
      : 'VN-Index dưới MA100: khi chạy thử cả danh mục, không mua mới lúc này giúp lỗ sâu nhất giảm từ 38% còn 26%, nên mua ít hoặc đứng ngoài.';
  }

  // Nối các lý do thành một câu: từ ý thứ hai viết thường chữ đầu ("…, cách đỉnh nền 0,3%"), giữ nguyên chữ viết tắt (KL, OBV, MA20).
  function joinReasons(list) {
    return (list || []).filter(Boolean).map(function (x, i) {
      x = String(x);
      return i && /^\p{Lu}\p{Ll}/u.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x;
    }).join(', ');
  }

  VST.daily = {
    BUY: BUY,
    joinReasons: joinReasons,
    vnDay: vnDay,
    sessionDone: sessionDone,
    sessionFraction: sessionFraction,
    projectToday: projectToday,
    metricsAt: metricsAt,
    score: score,
    marketState: marketState,
    marketNote: marketNote,
  };
})(typeof window !== 'undefined' ? window : globalThis);
