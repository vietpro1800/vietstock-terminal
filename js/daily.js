// Trang "Hôm nay" (daily.html) — hàm thuần (VST.daily), không đụng DOM hay mạng.
// Bộ lọc điểm mua trong phiên cho kiểu mua nhanh, giữ ngắn: mỗi lần mở trang / F5 lấy nến ngày mới nhất (kể cả phiên
// đang chạy, khối lượng quy ra ước tính cả phiên), chấm điểm từng mã theo: khối lượng đột biến so với TB 20 phiên,
// vượt đỉnh gần, tăng giá mạnh và đóng gần giá cao nhất phiên, nhóm ngành đang hút tiền, xu hướng (giá trên MA20,
// MA20 trên MA50), đủ thanh khoản. Trả về top mã đang báo điểm mua kèm lý do. Không có vùng mua, cắt lỗ, mục tiêu.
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

  // ---------- Luật điểm mua ----------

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
    // Hạng "Theo dõi": bù cho đủ `min` mã khi ít mã đạt điểm mua.
    watchVolMult: 1.3,
    watchMinValue: 5e9,
    sectorTop: 3,         // số nhóm hút tiền mạnh nhất
    sectorMinSymbols: 3,  // nhóm cần ít nhất 3 mã có giao dịch
    min: 5,
    max: 10,
    // Kiểm chứng nội bộ (không hiện trên trang): mua giá đóng cửa, bán khi lãi 6% / lỗ 3% / giữ đủ 4 phiên, T+2.
    maxHold: 4,
    takeProfit: 0.06,
    stopLoss: 0.03,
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

  function reasons(m, sector, sectorHot, sectorIn) {
    const out = [];
    if (m.breakout55) out.push('Vượt đỉnh 55 phiên');
    else if (m.breakout) out.push('Vượt đỉnh 20 phiên');
    out.push('KL gấp ' + m.volRatio.toFixed(1).replace('.', ',') + ' lần TB 20 phiên');
    if (sectorHot) out.push('Nhóm ' + sector + ' đang hút tiền');
    else if (sectorIn) out.push('Nhóm ' + sector + ' có tiền vào');
    if (m.closePos >= 0.8) out.push('Giá sát mức cao nhất phiên');
    if (m.trendUp) out.push('Xu hướng tăng (MA20 trên MA50)');
    return out;
  }

  // Dòng tiền theo ngành ở phiên t (nến cuối): GTGD phiên so với TB 20 phiên trước (cộng cả ngành), % giá bình quân
  // theo thanh khoản. data: { symbols, bars }; sectorOf(mã) → tên ngành. in: mọi ngành có tiền vào (≥ 3 mã, GTGD trên
  // TB, giá tăng), xếp theo GTGD/TB giảm dần; hot: 3 ngành đầu của in. Trả về { rows, hot, in }.
  function sectorFlow(data, sectorOf, t, opts) {
    const p = Object.assign({}, BUY, opts || {});
    const acc = {};
    data.symbols.forEach(function (s) {
      const sec = sectorOf(s);
      const bars = data.bars[s];
      if (!sec || !bars || !bars.length) return;
      const i = bars.length - 1;
      if (bars[i].time !== t || i < p.avgN) return;
      let av = 0;
      for (let j = i - p.avgN; j < i; j++) av += barValue(bars[j]);
      av /= p.avgN;
      if (!(av > 0)) return;
      const prev = bars[i - 1].close;
      const ch = prev > 0 ? bars[i].close / prev - 1 : 0;
      const a = acc[sec] || (acc[sec] = { sector: sec, value: 0, avg: 0, wch: 0, n: 0 });
      a.value += barValue(bars[i]);
      a.avg += av;
      a.wch += av * ch;
      a.n++;
    });
    const rows = Object.keys(acc).map(function (k) {
      const a = acc[k];
      return { sector: a.sector, ratio: a.value / a.avg, change: a.wch / a.avg, n: a.n };
    });
    rows.sort(function (a, b) { return b.ratio - a.ratio || b.change - a.change || (a.sector < b.sector ? -1 : 1); });
    const inflow = rows.filter(function (r) { return r.n >= p.sectorMinSymbols && r.change > 0 && r.ratio >= 1; })
      .map(function (r) { return r.sector; });
    return { rows: rows, hot: inflow.slice(0, p.sectorTop), in: inflow };
  }

  // Top mã đang báo điểm mua ở phiên mới nhất. data: { symbols, bars } (phiên đang chạy đã quy KL cả phiên);
  // sectorOf(mã), exchangeOf(mã). Mã đạt điểm mua (tier 'buy') xếp trước, tối đa `max`; chưa đủ `min` mã thì bù mã
  // "Theo dõi" (tier 'watch'); trong mỗi hạng xếp theo điểm giảm dần. Chỉ xét mã có nến cuối là phiên mới nhất.
  // Trả về { picks: [{ symbol, sector, price, change, volRatio, value, score, reasons, tier }], buy, watch, t, flow }.
  function buyPoints(data, sectorOf, exchangeOf, opts) {
    const p = Object.assign({}, BUY, opts || {});
    let t = 0;
    data.symbols.forEach(function (s) {
      const b = data.bars[s];
      if (b && b.length) t = Math.max(t, b[b.length - 1].time);
    });
    const flow = sectorFlow(data, sectorOf, t, p);
    const buy = [], watch = [];
    data.symbols.forEach(function (s) {
      const bars = data.bars[s];
      if (!bars || !bars.length || bars[bars.length - 1].time !== t) return;
      const m = metricsAt(bars, bars.length - 1, exchangeOf(s), p);
      if (!m || !(m.buy || m.watch)) return;
      const sec = sectorOf(s) || '';
      const hot = flow.hot.indexOf(sec) >= 0;
      const inn = !hot && flow.in.indexOf(sec) >= 0;
      (m.buy ? buy : watch).push({
        symbol: s, sector: sec, price: bars[bars.length - 1].close, change: m.change, volRatio: m.volRatio,
        value: m.value, score: score(m, hot, inn), reasons: reasons(m, sec, hot, inn), tier: m.buy ? 'buy' : 'watch',
      });
    });
    const order = function (a, b) { return b.score - a.score || b.value - a.value || (a.symbol < b.symbol ? -1 : 1); };
    buy.sort(order);
    watch.sort(order);
    let picks = buy.slice(0, p.max);
    if (picks.length < p.min) picks = picks.concat(watch.slice(0, p.min - picks.length));
    return { picks: picks, buy: buy.length, watch: watch.length, t: t, flow: flow };
  }

  // ---------- Kiểm chứng nội bộ (để chỉnh luật, không hiện trên trang) ----------

  // Một lệnh: mua giá đóng cửa phiên i, bán ở giá đóng cửa khi lãi ≥ takeProfit, lỗ ≥ stopLoss hoặc giữ đủ maxHold
  // phiên (T+2: chỉ bán từ phiên thứ 2 sau ngày mua), có phí và thuế. Lệnh chưa đóng tính theo giá cuối (open: true).
  function simulate(bars, i, p, costs) {
    const entry = bars[i].close * (1 + costs.buyFee);
    const settle = costs.settleDays == null ? 2 : costs.settleDays;
    for (let k = i + 1; k < bars.length; k++) {
      const r = bars[k].close / bars[i].close - 1;
      if (k - i >= settle && (r >= p.takeProfit || r <= -p.stopLoss || k - i >= p.maxHold)) {
        return { ret: bars[k].close * (1 - costs.sellFee - costs.sellTax) / entry - 1, exitIndex: k, open: false };
      }
    }
    const last = bars.length - 1;
    return { ret: bars[last].close * (1 - costs.sellFee - costs.sellTax) / entry - 1, exitIndex: Infinity, open: true };
  }

  // Mỗi phiên từ nến `from`: mã đạt điểm mua (không xét nhóm ngành) thì mua theo simulate, mỗi mã 1 lệnh một lúc.
  // Trả về { trades, open, winRate, avgRet }.
  function check(data, exchangeOf, opts) {
    const p = Object.assign({}, BUY, opts || {});
    const costs = p.costs || bt.DEFAULT_COSTS;
    const list = [];
    data.symbols.forEach(function (s) {
      const bars = data.bars[s] || [];
      let busy = -1;
      for (let i = Math.max(p.from || 0, 1); i < bars.length; i++) {
        if (i <= busy) continue;
        const m = metricsAt(bars, i, exchangeOf(s), p);
        if (!m || !m.buy) continue;
        const tr = simulate(bars, i, p, costs);
        busy = tr.exitIndex;
        list.push(tr);
      }
    });
    const closed = list.filter(function (tr) { return !tr.open; });
    return {
      trades: list.length,
      open: list.length - closed.length,
      winRate: closed.length ? closed.filter(function (tr) { return tr.ret > 0; }).length / closed.length : null,
      avgRet: list.length ? list.reduce(function (a, tr) { return a + tr.ret; }, 0) / list.length : null,
    };
  }

  // Kiểm chứng sát thực tế hơn (hiện trên tab Hôm nay): tín hiệu theo giá đóng cửa phiên i, mua ở giá mở cửa phiên i + 1
  // (cộng trượt giá; mở cửa ở trần thì coi như không mua được), cổ phiếu về chiều T+2 nên sớm nhất bán ở giá đóng cửa
  // phiên i + 3; bán khi lãi ≥ takeProfit, lỗ ≥ stopLoss hoặc đã giữ maxHold phiên; sàn trắng bên mua thì chờ phiên sau.
  // Lãi lỗ sau phí, thuế, trượt giá. index: nến VN-Index (tùy chọn) → lãi so với VN-Index cùng thời gian giữ.
  // opts: như BUY + { from (chỉ số nến bắt đầu xét), costs, slippage, index }.
  // Trả về { trades, open, blocked, winRate, avgRet, medianRet, profitFactor, avgAlpha, avgHold, high, low }
  // (high / low: thống kê riêng nhóm điểm ≥ 70 / dưới 70, điểm tính không có phần nhóm ngành).
  function replay(data, exchangeOf, opts) {
    const p = Object.assign({}, BUY, opts || {});
    const costs = Object.assign({}, bt.DEFAULT_COSTS, p.costs || {});
    const slip = p.slippage == null ? 0.001 : p.slippage;
    const settle = costs.settleDays == null ? 2 : costs.settleDays;
    const idx = p.index && p.index.length ? p.index : null;
    const idxMap = new Map();
    if (idx) idx.forEach(function (b, k) { idxMap.set(vnDay(b.time), k); });
    const idxUp = idx ? idx.map(function (b, k) { const m = sma(idx, k, 50); return m == null ? null : b.close > m; }) : null;
    const list = [];
    let blocked = 0;
    data.symbols.forEach(function (s) {
      const bars = data.bars[s] || [];
      const ex = exchangeOf(s);
      let busy = -1;
      for (let i = Math.max(p.from || 0, 1); i < bars.length - 1; i++) {
        if (i <= busy) continue;
        const m = metricsAt(bars, i, ex, p);
        if (!m || !m.buy) continue;
        const k = i + 1, ref = bars[i].close;
        if (bars[k].open >= ref * (1 + limitAt(p, ex, bars[k].time)) * 0.995) { blocked++; continue; }
        const entry = bars[k].open * (1 + slip);
        const paid = entry * (1 + costs.buyFee);
        let exit = -1;
        for (let j = k + settle; j < bars.length; j++) {
          const b = bars[j], pc = bars[j - 1].close;
          const locked = b.close <= pc * (1 - limitAt(p, ex, b.time)) * 1.005 && b.high - b.low <= b.close * 1e-6;
          const r = b.close / entry - 1;
          if ((r >= p.takeProfit || r <= -p.stopLoss || j - k >= p.maxHold) && !locked) { exit = j; break; }
        }
        const j = exit >= 0 ? exit : bars.length - 1;
        const ret = bars[j].close * (1 - slip) * (1 - costs.sellFee - costs.sellTax) / paid - 1;
        let alpha = null;
        if (idx) {
          const a = idxMap.get(vnDay(bars[k].time)), b2 = idxMap.get(vnDay(bars[j].time));
          if (a != null && b2 != null && idx[a].open > 0) alpha = ret - (idx[b2].close / idx[a].open - 1);
        }
        const si = idx ? idxMap.get(vnDay(bars[i].time)) : null;
        list.push({ symbol: s, time: bars[i].time, ret: ret, alpha: alpha, hold: j - k, open: exit < 0, score: score(m, false, false),
          mUp: si != null ? idxUp[si] : null });
        busy = j;
      }
    });
    const stats = function (arr) {
      const closed = arr.filter(function (t) { return !t.open; });
      const rets = closed.map(function (t) { return t.ret; }).sort(function (a, b) { return a - b; });
      const al = closed.filter(function (t) { return t.alpha != null; });
      let gp = 0, gl = 0;
      rets.forEach(function (r) { if (r > 0) gp += r; else gl -= r; });
      return {
        trades: closed.length, open: arr.length - closed.length,
        winRate: rets.length ? rets.filter(function (r) { return r > 0; }).length / rets.length : null,
        avgRet: rets.length ? rets.reduce(function (a, r) { return a + r; }, 0) / rets.length : null,
        medianRet: rets.length ? (rets.length % 2 ? rets[(rets.length - 1) / 2] : (rets[rets.length / 2 - 1] + rets[rets.length / 2]) / 2) : null,
        profitFactor: gl > 0 ? gp / gl : (gp > 0 ? Infinity : null),
        avgAlpha: al.length ? al.reduce(function (a, t) { return a + t.alpha; }, 0) / al.length : null,
        avgHold: closed.length ? closed.reduce(function (a, t) { return a + t.hold; }, 0) / closed.length : null,
      };
    };
    const out = stats(list);
    out.blocked = blocked;
    out.high = stats(list.filter(function (t) { return t.score >= 70; }));
    out.low = stats(list.filter(function (t) { return t.score < 70; }));
    out.up = stats(list.filter(function (t) { return t.mUp === true; }));     // VN-Index trên MA50 ở phiên tín hiệu
    out.down = stats(list.filter(function (t) { return t.mUp === false; }));
    out.list = list;
    return out;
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
    return { close: c, ma20: ma20, ma50: ma50, ret20: ret20, level: level, label: label, time: index[i].time };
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
    sectorFlow: sectorFlow,
    buyPoints: buyPoints,
    simulate: simulate,
    check: check,
    replay: replay,
    marketState: marketState,
  };
})(typeof window !== 'undefined' ? window : globalThis);
