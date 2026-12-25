// Kết quả soát 60 chiến lược của VST.backtest trên giá thật (VST.strategyFacts) — số liệu chép từ tests/strategy-audit.html?mode=strat, chạy 25/12/2026.
// Dữ liệu: nến ngày VNDirect 2013 → 25/12/2026 của 869 mã từng đủ thanh khoản (cả mã đã hủy niêm yết), chỉ xét lúc GTGD TB 20 phiên ≥ 5 tỷ.
// Cách đo: tham số mặc định, mua giá mở cửa phiên sau tín hiệu (+0,1% trượt giá, bỏ khi mở cửa ở trần), bán theo luật của chính chiến lược, T+2, đã trừ phí 0,15% mỗi chiều và thuế 0,1%.
// "hơn mức chung" = lãi mỗi lệnh trừ lãi của cả rổ đủ thanh khoản trong đúng thời gian giữ. t gom theo tuần, từ 2 trở lên mới coi là chắc.
// Đổi quy tắc hay tham số mặc định của một chiến lược thì chạy lại trang trên rồi sửa dòng của nó ở đây.
(function (root) {
  const VST = root.VST = root.VST || {};
  // id: [số lệnh, thắng %, lãi TB %, hơn mức chung %, t, số năm hơn] cho 2014–2021 (8 năm) rồi 2022–2026 (5 năm).
  const T = {
    maCross: [2587, 38, 6.59, 1.96, 1.2, 6, 2851, 29, -1.81, 0.07, 1.3, 2],
    priceMa: [6905, 28, 2.12, 0.18, 0.8, 4, 7845, 22, -0.82, -0.24, -1.4, 2],
    maRibbon: [4073, 39, 4.12, 1.41, 3.0, 8, 3502, 30, -0.70, -0.03, 0, 3],
    adaptiveMa: [13128, 37, 0.97, -0.41, -2.5, 1, 13984, 32, -0.89, -0.72, -6.2, 0],
    ichimoku: [4215, 40, 3.90, 1.18, 3.0, 7, 4045, 30, -0.71, -0.03, -0.3, 2],
    psar: [9501, 42, 1.50, -0.34, -0.9, 1, 10271, 35, -0.82, -0.67, -5.9, 0],
    supertrend: [3101, 41, 5.26, 1.33, 1.8, 5, 2939, 33, -0.43, 0.37, 1.0, 3],
    dmi: [4024, 31, 1.33, -0.40, -0.9, 3, 3868, 26, -1.25, -0.71, -5.5, 0],
    aroon: [3804, 41, 3.73, 0.94, 2.5, 7, 4072, 33, -0.66, 0.22, 0, 3],
    vortex: [11901, 37, 1.21, -0.19, -3.1, 2, 12799, 32, -0.67, -0.41, -4.9, 0],
    linreg: [5057, 42, 3.66, 0.92, 1.8, 7, 5326, 33, -0.36, 0.05, -0.9, 3],
    heikinAshi: [20785, 36, 0.31, -0.62, -8.5, 0, 21208, 32, -0.77, -0.64, -8.4, 0],
    macdCross: [9026, 38, 1.40, -0.40, -2.4, 2, 9682, 32, -0.68, -0.42, -3.2, 1],
    macdHist: [8523, 53, -0.16, -1.44, -9.0, 0, 8664, 48, -2.15, -1.07, -6.1, 0],
    trix: [5454, 44, 2.94, 0.54, 1.1, 6, 5833, 37, -0.49, -0.01, -1.7, 2],
    tripleScreen: [4108, 42, 0.29, -0.74, -6.5, 2, 3595, 34, -1.29, -0.49, -2.7, 0],
    rsi: [1186, 66, 4.98, -2.75, -4.1, 1, 1420, 50, -4.23, -0.97, -1.9, 2],
    connors: [8323, 56, -0.03, -0.42, -4.7, 0, 7026, 51, -0.77, -0.28, -2.5, 0],
    stochastic: [4613, 58, 0.04, -2.36, -8.3, 0, 4800, 49, -3.87, -1.59, -4.9, 0],
    stochRsi: [8113, 53, 0.08, -1.32, -5.9, 0, 8010, 47, -2.51, -1.11, -5.3, 0],
    williamsR: [6410, 56, -0.39, -1.77, -7.4, 0, 6713, 51, -2.96, -1.20, -5.6, 0],
    cci: [4775, 58, 0.47, -1.88, -6.2, 0, 5194, 50, -2.86, -1.09, -5.5, 0],
    roc: [13617, 36, 1.03, -0.20, -2.3, 1, 14863, 31, -0.62, -0.39, -3.2, 1],
    rsiDivergence: [1569, 44, 2.12, -2.14, -3.7, 1, 1699, 43, -2.84, -0.11, -0.5, 2],
    ultimate: [1255, 54, 3.90, -0.30, -0.4, 4, 1188, 43, -6.07, -0.76, -1.1, 1],
    bottom: [687, 45, 2.03, -1.17, -3.3, 2, 1147, 41, -0.98, -0.11, -0.9, 2],
    bbReversion: [3866, 59, -0.62, -1.64, -6.7, 0, 4550, 54, -2.82, -1.09, -4.3, 0],
    bbSqueeze: [1241, 29, 0.78, -0.70, -1.1, 4, 1336, 28, -0.65, -0.85, -2.6, 1],
    keltner: [4283, 37, 2.38, 0.29, 2.2, 6, 3251, 28, -1.47, -0.97, -3.1, 0],
    chandelier: [8704, 38, 1.31, -0.21, -0.3, 3, 7235, 33, -0.91, -0.52, -1.8, 0],
    nr7: [6165, 38, 3.34, 0.62, 1.4, 6, 6428, 30, -1.06, -0.43, -2.2, 2],
    vcp: [780, 35, 4.84, 1.65, 1.6, 7, 519, 31, 0.36, 1.18, 1.3, 3],
    breakout: [3915, 39, 3.71, 0.65, 2.5, 6, 3527, 28, -2.05, -1.06, -2.6, 0],
    obv: [8162, 34, 1.03, -0.20, -1.3, 2, 8627, 29, -0.65, -0.43, -3.2, 1],
    mfi: [1439, 58, 1.21, -3.34, -3.9, 2, 1617, 46, -5.57, -1.45, -3.6, 0],
    cmf: [4903, 41, 2.21, -0.27, -1.8, 1, 4469, 33, -1.92, -0.78, -3.1, 0],
    vwap: [12468, 32, 1.03, -0.26, -2.1, 1, 13487, 28, -0.62, -0.42, -3.9, 0],
    pocketPivot: [8163, 35, 1.78, 0.03, 0.6, 4, 7678, 27, -1.19, -0.72, -3.3, 0],
    chaikinOsc: [10969, 37, 0.43, -0.79, -6.4, 0, 10983, 31, -1.49, -0.92, -10.8, 0],
    engulfing: [7560, 38, 0.13, -0.77, -7.4, 0, 7159, 34, -1.24, -0.69, -7.8, 0],
    hammer: [2640, 42, 1.01, -0.75, -3.4, 1, 3208, 37, -1.41, -0.73, -3.4, 0],
    gap: [2306, 32, 3.02, 0.55, 1.3, 4, 1766, 29, 0.36, -0.06, -2.9, 3],
    high52: [1545, 41, 8.57, 3.22, 3.8, 7, 922, 27, -3.99, 0.19, -0.3, 3],
    pivot: [12040, 35, 0.23, -0.74, -5.7, 0, 11742, 29, -1.21, -1.07, -9.8, 0],
    fibo: [3328, 42, 1.65, -0.73, -2.5, 3, 3334, 30, -3.32, -0.92, -3.0, 0],
    relStrength: [3888, 33, 1.92, -0.28, 0.3, 3, 5778, 25, -1.45, -0.61, -1.0, 0],
    marketFilter: [7156, 36, 1.55, -0.38, -2.6, 1, 11948, 30, -0.69, -0.53, -4.3, 0],
    seasonal: [12951, 52, 0.76, -0.56, -18, 0, 12763, 49, -0.09, -0.58, -20.2, 0],
    trendTemplate: [1948, 38, 5.74, 1.35, 2.2, 7, 1290, 22, -3.05, -0.23, 0.1, 2],
    vote: [6532, 32, 2.65, 0.50, 2.3, 6, 7037, 24, -0.81, -0.31, -2.3, 1],
    retest: [1279, 49, 4.38, 1.60, 2.6, 6, 874, 42, 0.93, 2.33, 3.6, 5],
    calmHigh: [664, 39, 5.36, 2.13, 2.8, 5, 518, 33, 2.48, 3.80, 2.8, 5],
    ttmSqueeze: [1092, 36, 0.20, -0.72, -1.3, 2, 1426, 30, -0.81, -0.79, -3.0, 1],
    darvas: [1222, 41, 5.78, 2.11, 3.4, 7, 821, 25, -3.80, -2.09, -3.5, 0],
    holyGrail: [4099, 48, 0.47, -0.70, -3.8, 2, 3258, 42, -1.57, -0.38, -2.3, 1],
    double7: [9685, 60, 0.21, -0.52, -4.1, 1, 8403, 55, -1.10, -0.23, -2.6, 1],
    turtleSoup: [2211, 40, -0.79, -1.32, -8.3, 0, 2738, 31, -2.07, -0.93, -4.5, 0],
    highTight: [1819, 37, 2.01, 0.25, 0.4, 5, 1192, 28, -1.61, -1.58, -2.9, 0],
  };
  // Chiến lược cần VN-Index chỉ đo được từ 08/2017 (5 năm ở giai đoạn đầu).
  const Y1 = { relStrength: 5, marketFilter: 5 };

  const VERDICTS = {
    edge: { label: 'Tốt nhất khi đo lại', cls: 'up', desc: 'Hơn mức chung ở cả hai giai đoạn và có lãi sau phí từ 2022 trong phép thử. Luật này chọn sau khi đã xem chính dữ liệu đó, nên lợi thế thật về sau có thể nhỏ hơn.' },
    unsure: { label: 'Chưa đủ chắc', cls: 'ref', desc: 'Hơn mức chung ở cả hai giai đoạn nhưng chênh lệch nhỏ hoặc chưa đủ lệnh để tin.' },
    faded: { label: 'Đã mất lợi thế', cls: 'ref', desc: 'Giai đoạn 2014 đến 2021 hơn mức chung rõ, từ 2022 không còn.' },
    none: { label: 'Không có lợi thế', cls: 'down', desc: 'Mua theo chiến lược này không hơn việc mua đều cả rổ trong cùng thời gian.' },
  };

  function get(id) {
    const x = T[id]; if (!x) return null;
    const p = function (k, y) { return { n: x[k], win: x[k + 1], ret: x[k + 2], ex: x[k + 3], t: x[k + 4], years: x[k + 5], of: y }; };
    const a = p(0, Y1[id] || 8), b = p(6, 5);
    const v = a.ex >= 0.5 && a.t >= 2 && b.ex >= 0.5 && b.t >= 2 && b.ret > 0 ? 'edge' : a.ex > 0 && b.ex > 0 && !(a.t >= 2) ? 'unsure' : a.ex >= 0.5 && a.t >= 2 ? 'faded' : 'none';
    return { id: id, a: a, b: b, verdict: v, label: VERDICTS[v].label, cls: VERDICTS[v].cls, desc: VERDICTS[v].desc };
  }
  function num(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace('.', ',') + '%'; }
  // Một câu cho giao diện: "2014–2021: thắng 39%, lãi TB +5,4%, so mức chung +2,1% mỗi lệnh. 2022–2026: …"
  function text(id) {
    const f = get(id); if (!f) return '';
    const s = function (p) { return 'thắng ' + p.win + '%, lãi TB ' + num(p.ret) + ', so mức chung ' + num(p.ex) + ' mỗi lệnh (' + p.n.toLocaleString('vi-VN') + ' lệnh)'; };
    return (Y1[id] ? '2017' : '2014') + '–2021: ' + s(f.a) + '. 2022–2026: ' + s(f.b) + '.';
  }
  // Tín hiệu mua của từng chiến lược, chỉ lấy mã từ 80 điểm (VST.edge), bán theo VST.edge.SELL thay cho luật bán riêng (tests/strategy-audit.html?mode=exit&what=port&money=6, chạy 26/12/2026):
  // danh mục 10 mã, trung bình 4 lần bốc ngẫu nhiên: [lãi %/năm từ 2014, từ 2022, thấp nhất, cao nhất từ 2022]. Mua bất kỳ mã từ 80 điểm: 13,3 | 2,7; bất kỳ mã đủ thanh khoản: 1,3 | −14,6.
  const SCORED = {
    vcp: [10.2, 8.2, 8, 8.6], maCross: [10.4, 8.2, 6.4, 10.4], cmf: [13.9, 7.9, 5.1, 10.2], aroon: [12.4, 7.7, 5.5, 10], pocketPivot: [19.9, 7.3, 4.1, 9.1], calmHigh: [13.4, 7.2, 6.2, 7.8], keltner: [20.2, 6.5, 4.3, 8.4],
    double7: [10.3, 6.5, 1.9, 10], supertrend: [13.6, 6.4, 4.9, 7], breakout: [15.1, 6, 4, 7.1], vote: [16, 5.9, 2.7, 7.5], chandelier: [9.4, 5.8, 3.2, 8], tripleScreen: [8.3, 5.4, 2.6, 7], retest: [19, 5.3, 2.9, 7.8], nr7:
    [13.6, 5.2, 2, 7.3], ichimoku: [12.2, 5.1, 1.1, 7.9], trix: [13.3, 5.1, 2.2, 8.2], seasonal: [10.8, 5, 1.9, 7.6], highTight: [12.8, 4.9, 4.5, 5.6], priceMa: [11, 4.8, 3.8, 6.4], chaikinOsc: [14.6, 4.7, 1.9, 7.6],
    macdCross: [15.6, 4.4, 0.8, 8.7], stochRsi: [9.5, 4.4, 1.9, 8.2], pivot: [18.4, 4.3, 3, 6.3], ttmSqueeze: [6.7, 4.1, 3.8, 4.7], maRibbon: [21.1, 3.7, 0.7, 7.1], trendTemplate: [13.8, 3.2, 2.4, 4.9], obv:
    [11.2, 2.9, 1.3, 5.1], high52: [16.7, 2.9, 1.3, 4.3], bbSqueeze: [7, 2.7, 1.9, 3.4], linreg: [11.8, 2.7, 0.1, 5.6], relStrength: [8.8, 2.7, 0.3, 4.8], darvas: [10.8, 2.5, 1, 3.6], gap: [10.1, 2.5, 1.8, 3.6], bottom:
    [4.2, 1.9, 1.9, 1.9], marketFilter: [7.3, 1.8, -0.1, 4.3], macdHist: [8.1, 1.5, -2.8, 5.7], hammer: [7.9, 1.4, -0.1, 4.2], stochastic: [5.6, 1.4, -0.8, 3.7], heikinAshi: [14.1, 1.3, -0.7, 3.9], connors:
    [7.3, 1.3, -0.5, 2.8], holyGrail: [10.6, 1.2, 0.2, 2.2], roc: [9.7, 1.2, -3.4, 4.4], williamsR: [5.7, 1.1, -1.7, 3.5], vwap: [11.9, 1.1, -0.4, 4.3], cci: [3.9, 0.9, -0.5, 2.2], vortex: [8, 0.4, -1.4, 2.9], psar:
    [13.2, -0.4, -3.8, 2.5], adaptiveMa: [11, -0.5, -4.2, 4.1], dmi: [6.2, -0.6, -1.6, 0.5], rsiDivergence: [2.7, -0.7, -1.2, 0.5], engulfing: [8.8, -0.9, -3.1, 1.9], mfi: [2.6, -1.3, -1.8, -0.6], bbReversion:
    [5.2, -1.4, -2, -0.4], fibo: [3.1, -1.7, -2.9, -0.8], rsi: [-0.1, -2.2, -4, 1], ultimate: [1.5, -4, -4.5, -3.2], turtleSoup: [0.9, -7.3, -7.9, -6.5]
  };
  // → { all, late, lo, hi, good (lần thấp nhất vẫn từ +4% mỗi năm và từ 2014 lãi từ 10%), cls, text } | null
  function scored(id) {
    const x = SCORED[id]; if (!x) return null;
    const good = x[2] >= 4 && x[0] >= 10;
    return { all: x[0], late: x[1], lo: x[2], hi: x[3], good: good, cls: good ? 'up' : x[1] < 0 ? 'down' : 'ref',
      text: 'Chỉ mua mã từ 80 điểm, bán khi điểm dưới 70 hoặc lỗ 7%: từ 2022 ' + num(x[1]) + ' mỗi năm (tùy bốc mã, ' + num(x[2]) + ' đến ' + num(x[3]) + '), từ 2014 ' + num(x[0]) + '.' };
  }

  // Bảng đo sẵn cho tab Xếp hạng chiến lược: [{ id, all, late, lo, hi, good }], lần thấp nhất từ 2022 cao trước.
  function scoredRows() {
    return Object.keys(SCORED).map(function (id) { return Object.assign({ id: id }, scored(id)); })
      .sort(function (a, b) { return (b.good ? 1 : 0) - (a.good ? 1 : 0) || b.late - a.late || b.lo - a.lo; });
  }

  // Trên VN30F1M nến ngày, không đòn bẩy, đã trừ phí và trượt giá (tests/strategy-audit.html?mode=deriv, chạy 26/12/2026): [chỉ mua %/năm 08/2017–2021, từ 2022, mua và bán khống 2017–2021, từ 2022].
  // Giữ hợp đồng: +17,9 | +1,4. Đánh hai chiều chỉ 18/59 chiến lược dương ở cả hai giai đoạn, cỡ như tung đồng xu, nên không gắn nhãn tốt cho chiến lược nào.
  const DERIV_HOLD = [17.9, 1.4], DERIV = {
    maCross: [8, 3, 6, 2], priceMa: [7, 4, 2, 4], maRibbon: [11, 4, 6, 5], adaptiveMa: [15, 3, 11, 1], ichimoku: [-1, 3, -13, 3], psar: [12, 7, 4, 11], supertrend: [9, 0, 2, -4], dmi: [-3, -1, -25, -10],
    aroon: [1, 0, -12, -4], vortex: [14, 6, 9, 7], linreg: [5, 1, -8, -2], heikinAshi: [17, 6, 14, 9], macdCross: [11, 6, 4, 7], macdHist: [3, -2, -12, -8], trix: [10, 2, 5, 0], tripleScreen: [4, -3, -12,
    -14], rsi: [-2, 3, -38, 1], connors: [4, 0, -13, -5], stochastic: [8, 4, -7, 1], stochRsi: [8, 0, -4, -3], williamsR: [3, 0, -13, -6], cci: [0, -3, -17, -10], roc: [10, 2, 2, -1], rsiDivergence: [2,
    -3, -48, -11], ultimate: [-4, 3, -32, -2], bottom: [3, -3, -45, -25], bbReversion: [2, -6, -19, -20], bbSqueeze: [3, 2, -8, -2], keltner: [8, 1, -2, -2], chandelier: [10, 0, 7, -4], nr7: [20, 2, 19,
    -1], vcp: [4, 3, -4, 1], breakout: [4, -1, -19, -5], obv: [3, 9, -9, 15], mfi: [-3, 5, -53, 0], cmf: [6, -1, -5, -5], vwap: [11, 6, 9, 8], pocketPivot: [8, 1, -1, -3], chaikinOsc: [2, -4, -13, -11],
    engulfing: [-1, 5, -21, 2], hammer: [6, 7, -5, 9], gap: [4, 5, -9, 1], high52: [4, 0, -3, -4], pivot: [10, 6, 0, 9], fibo: [5, -3, -7, -13], relStrength: [12, 1, 8, -3], marketFilter: [13, 5, 9, 7],
    seasonal: [10, 5, -2, 6], trendTemplate: [-4, 4, -24, 5], vote: [7, 2, -2, 0], basis: [22, 0, 24, -4], retest: [7, -1, 2, -5], calmHigh: [5, 0, -3, -5], ttmSqueeze: [1, -1, -16, -5], darvas: [1, 4,
    -7, -2], holyGrail: [2, 2, -12, -6], double7: [0, -2, -18, -8], turtleSoup: [3, -2, -13, -12], highTight: [-2, 3, -20, 0]
  };
  // both: đang xem chiều có bán khống. → { cls, text } | null
  function deriv(id, both) {
    if (id === 'orb') return { cls: 'down', text: 'Đánh hai chiều: nửa sau dữ liệu lỗ ở 7 trong 8 cách đặt khung nến và vùng đầu phiên. Nguồn chỉ có nến phút của khoảng 140 phiên nên chưa đủ để tin, nhưng cũng chưa có gì cho thấy là có lãi.' };
    const x = DERIV[id]; if (!x) return null; const k = both ? 2 : 0, up = x[k] > 0 && x[k + 1] > 0;
    return { cls: up ? 'ref' : 'down', text: (both ? 'Mua và bán khống' : 'Chỉ mua') + ' VN30F1M không đòn bẩy: từ 08/2017 đến 2021 ' + num(x[k]) + ' mỗi năm, từ 2022 ' + num(x[k + 1]) + ' (giữ hợp đồng: ' + num(DERIV_HOLD[0]) + ' và ' + num(DERIV_HOLD[1]) + ').' +
      (both && up ? ' Cả 59 chiến lược chỉ có 18 chiến lược dương ở cả hai giai đoạn, cỡ như tung đồng xu, nên đừng coi là chắc.' : '') };
  }

  // Đồng thuận: chiến lược nào trong 10 chiến lược `good` báo mua mã trong 3 phiên gần nhất → [id]. Đo ở mã từ 80 điểm, bán theo VST.edge.SELL (money=8, 8 lần bốc ngẫu nhiên), lãi %/năm từ 2014 | từ 2022:
  // không chiến lược nào 11,1 | 2,3; từ 2 chiến lược 18,1 | 8,2. Riêng điểm mua của tab Hôm nay: không chiến lược nào 17,1 | 1,6; từ 3 chiến lược 18,0 | 7,1.
  // Chỉ xét mã không thuộc nhóm để sau (money=18): từ 2 chiến lược 20,5 | 8,4, còn lại 21,7 | 6,3, hơn 5/13 năm → không coi là lý do chọn mã. Bảy điều kiện khác (điểm từ 90, ưu tiên từ 65, sát đỉnh 1 năm, KL, GTGD, VN-Index trên MA100…) cũng không tách rõ.
  const AGREE = { none: [11.1, 2.3], two: [18.1, 8.2] };
  function agree(bars) {
    const bt = VST.backtest, n = bars ? bars.length : 0; if (!bt || n < 60) return [];
    return Object.keys(SCORED).filter(function (id) {
      if (!scored(id).good || !bt.STRATEGIES[id]) return false;
      let s; try { s = bt.STRATEGIES[id].signals(bars, bt.defaultParams(id), {}); } catch (e) { return false; }
      return !!(s.entry[n - 1] || s.entry[n - 2] || s.entry[n - 3]);
    });
  }

  // Danh mục 10 mã theo từng thẻ của "Chiến lược nổi tiếng" (Quant.LIBRARY, tham số gốc; tests/strategy-audit.html?mode=port&what=lib, chạy 25/12/2026):
  // [lãi %/năm từ 2014, sụt sâu nhất %, lãi %/năm từ 2022]. Mua đều cả rổ đủ thanh khoản: LIB_BASE.
  const LIB_BASE = [-2.6, 73, -12.9];
  const LIB = { trendcombo: [4.5, 45, -8.4], turtle1: [-5, 75, -21], turtle2: [-1, 69, -17.7], connors: [-10, 77, null], faber: [-2.2, 73, null], minervini: [-0.1, 57, -10.3], oneil: [1.7, 42, -9], weinstein: [8.9, 46, 1.8],
    antonacci: [-7.3, 77, null], appel: [-11, 87, null], jt: [-8.5, 85, null], valmom: [-8.5, 85, null], momregime: [-6.5, 78, null], clenow: [-5.5, 68, null], lowvol: [5, 33, -1.4], near52: [11.1, 48, -5.6], calmhigh: [9.9, 33, 0.6] };
  function lib(id) {
    const x = LIB[id]; if (!x) return null;
    const good = x[0] >= 5 && x[2] != null && x[2] > 0;
    return { cagr: x[0], dd: x[1], late: x[2], cls: good ? 'up' : x[0] > 0 ? 'ref' : 'down', label: good ? 'Lãi ở cả hai giai đoạn' : x[0] > 0 ? 'Lãi từ 2014, lỗ từ 2022' : 'Lỗ khi thử lại',
      text: 'Thử với danh mục 10 mã Việt Nam từ 2014: ' + num(x[0]) + ' mỗi năm, có lúc lỗ sâu ' + Math.round(x[1]) + '%' + (x[2] != null ? ', riêng từ 2022 ' + num(x[2]) + ' mỗi năm' : '') + '. Mua đều cả rổ: ' + num(LIB_BASE[0]) + ' mỗi năm.' };
  }

  // Từng nhân tố của tab Xoay vòng nhân tố (mode=port&what=factor, đổi đầu mỗi tháng, top 10): [lãi %/năm từ 2014, sụt sâu nhất %, từ 2022].
  // Mạnh mà êm đổi hằng tuần chỉ còn +4,6 | −7,5; bán hết khi VN-Index dưới MA200: +11,3, sụt 30 | +2,4 (VN-Index chỉ có từ 8/2017).
  const FACTOR = { momentum: [-8.5, 85, -10.8], trend: [-10.9, 85, -19.1], lowvol: [5, 33, -1.4], liquidity: [-7.5, 86, -10.2], near52: [11.1, 48, -5.6], edge: [9.9, 33, 0.6] };
  function factor(id) {
    const x = FACTOR[id]; if (!x) return null;
    return { cls: x[0] > 0 && x[2] > 0 ? 'up' : x[0] > 0 ? 'ref' : 'down', text: 'Từ 2014 ' + num(x[0]) + ' mỗi năm, từ 2022 ' + num(x[2]) };
  }

  // Bảng xếp hạng có báo trước được năm sau không (tests/strategy-audit.html?mode=persist, chạy 25/12/2026, 2017–2026: xếp theo lệnh đã bán trong 3 năm trước, chấm bằng lệnh của năm sau).
  // Một mã: 2.175 lượt mã × năm, chiến lược đầu bảng năm sau −0,2% mỗi lệnh so với trung bình mọi chiến lược trên mã đó (t −1,5). Cả thị trường: tương quan hạng 0,54, dương 10/10 năm, 5 đầu bảng +1,7% mỗi lệnh. VN30: 0,27, dương 8/10 năm.
  function rankNote(universe) {
    if (universe === 'symbol') return { cls: 'down', head: 'Đừng chọn chiến lược theo bảng của một mã.', text: 'Thử lại từ 2017 trên cả thị trường, chiến lược đứng đầu 3 năm qua ở một mã chỉ ' + num(-0.2) + ' mỗi lệnh ở năm sau so với chọn bừa, 100 lần chỉ khoảng 4 lần đứng đầu tiếp. Nên theo nhãn "Tốt nhất khi đo lại", nhãn đó đo trên mọi mã.' };
    if (universe === 'vn30') return { cls: 'ref', head: 'Bảng của VN30 chỉ nên tin vừa phải.', text: 'Từ 2017, thứ hạng 3 năm trước khớp với năm sau ở 8/10 năm, riêng 2022 và 2026 thì ngược lại. Xếp hạng trên toàn thị trường khớp cả 10/10 năm.' };
    if (universe === 'all') return { cls: 'up', head: 'Bảng trên toàn thị trường là bảng đáng tin nhất.', text: 'Từ 2017, thứ hạng 3 năm trước khớp với năm sau ở cả 10/10 năm, 5 chiến lược đầu bảng hơn trung bình mọi chiến lược ' + num(1.7) + ' mỗi lệnh. Hơn chiến lược khác chưa chắc đã lãi sau phí.' };
    return null;
  }

  VST.strategyFacts = { scoredRows: scoredRows, TABLE: T, VERDICTS: VERDICTS, get: get, text: text, SCORED: SCORED, scored: scored, DERIV: DERIV, deriv: deriv, AGREE: AGREE, agree: agree, lib: lib, factor: factor, rankNote: rankNote, date: '25/12/2026' };
})(typeof window !== 'undefined' ? window : globalThis);
