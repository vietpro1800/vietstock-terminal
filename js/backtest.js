// Công cụ backtest chiến lược theo quy tắc thị trường Việt Nam.
// Hàm thuần: không đụng DOM, không gọi mạng. Chạy được cả trên trình duyệt lẫn Node (để kiểm thử).
// Giá trong nến tính theo nghìn đồng; tiền (vốn, phí, lãi/lỗ) tính theo đồng.
(function (root) {
  const VST = root.VST = root.VST || {};
  const ind = VST.indicators;

  const PRICE_UNIT = 1000; // 1 đơn vị giá = 1.000 đồng

  // Phí, thuế và quy tắc mặc định (chỉnh được trên trang).
  // unit: số đồng cho 1 đơn vị giá (cổ phiếu 1.000; HĐTL VN30 100.000 đồng/điểm).
  // margin: tỷ lệ tiền bỏ ra so với giá trị (cổ phiếu 1 = trả đủ; phái sinh = tỷ lệ ký quỹ).
  // feePerUnit: phí cố định mỗi cổ phiếu/hợp đồng mỗi chiều (đồng), cộng thêm vào phí theo %.
  const DEFAULT_COSTS = {
    buyFee: 0.0015,  // phí mua 0,15%
    sellFee: 0.0015, // phí bán 0,15%
    sellTax: 0.001,  // thuế bán 0,1%
    lotSize: 100,    // mua theo lô 100 cổ phiếu
    settleDays: 2,   // T+2: mua phiên k, sớm nhất bán ở phiên k+2
    unit: PRICE_UNIT,
    margin: 1,
    feePerUnit: 0,
    shortable: false, // được bán khống (chỉ phái sinh)
  };

  // Hướng giao dịch (phái sinh): chỉ mua / chỉ bán khống / cả hai (đảo vị thế theo tín hiệu).
  const DIRECTIONS = ['long', 'short', 'both'];
  const DIRECTION_LABELS = { long: 'Chỉ mua (long)', short: 'Chỉ bán khống (short)', both: 'Mua & bán khống (đảo vị thế)' };

  class BacktestError extends Error {
    constructor(message) {
      super(message);
      this.name = 'BacktestError';
    }
  }

  // ---------- Phí, thuế, lô, T+2 ----------

  function costsOf(c) { return Object.assign({}, DEFAULT_COSTS, c || {}); }

  // Hợp đồng tương lai (VST.config.derivatives): mã được hỗ trợ không.
  function isDerivative(symbol, deriv) {
    return !!(deriv && deriv.contracts && deriv.contracts.some(function (c) { return c.symbol === symbol; }));
  }

  // Phí/quy tắc giao dịch theo mã: hợp đồng tương lai → theo hợp đồng, còn lại → cổ phiếu (null = mặc định).
  // Phái sinh: 1 lô = 1 hợp đồng, giá trị = điểm × multiplier, bỏ ra ký quỹ margin × giá trị,
  // phí feePerContract mỗi chiều; thuế ước tính taxRate × giá trị ký quỹ / 2 mỗi chiều; T+0 (đóng vị thế ngay phiên sau).
  function costsFor(symbol, deriv) {
    if (!isDerivative(symbol, deriv)) return null;
    const tax = (deriv.taxRate || 0) * deriv.margin / 2;
    return {
      buyFee: tax, sellFee: tax, sellTax: 0, lotSize: 1, settleDays: 0, shortable: true,
      unit: deriv.multiplier, margin: deriv.margin, feePerUnit: deriv.feePerContract || 0,
    };
  }

  // Ký quỹ trả đủ (cổ phiếu) hay một phần (phái sinh). Tài sản bán khống được (phái sinh, forex, coin) luôn tính
  // lãi/lỗ theo chênh lệch giá trên tiền ký quỹ, kể cả khi không dùng đòn bẩy (margin = 1), để vị thế short đúng chiều.
  function leveraged(costs) { return costs.margin < 1 || !!costs.shortable; }

  // Tiền phải trả khi mua `shares` cổ phiếu/hợp đồng ở giá `price`.
  // value: giá trị theo giá; deposit: tiền bỏ ra (bằng value nếu trả đủ, ký quỹ nếu phái sinh).
  function buyCost(price, shares, costs) {
    costs = costsOf(costs);
    const value = Math.round(price * costs.unit * shares);
    const deposit = leveraged(costs) ? Math.round(value * costs.margin) : value;
    const fee = Math.round(value * costs.buyFee) + shares * costs.feePerUnit;
    return { value: value, deposit: deposit, fee: fee, total: deposit + fee };
  }

  // Tiền thực nhận khi bán: trừ phí bán và thuế bán.
  // Phái sinh cần vị thế `pos` ({ price, deposit }): nhận lại ký quỹ + lãi/lỗ theo chênh lệch giá.
  function sellProceeds(price, shares, costs, pos) {
    costs = costsOf(costs);
    const value = Math.round(price * costs.unit * shares);
    const fee = Math.round(value * costs.sellFee) + shares * costs.feePerUnit;
    const tax = Math.round(value * costs.sellTax);
    const gross = leveraged(costs) && pos ? markValue(pos, price, costs) : value;
    return { value: value, fee: fee, tax: tax, net: gross - fee - tax };
  }

  // Giá trị vị thế theo giá `price` (chưa trừ phí bán). pos: { shares, price (giá vốn), deposit, side (−1 = bán khống) }.
  function markValue(pos, price, costs) {
    if (!leveraged(costs)) return pos.shares * price * costs.unit;
    return pos.deposit + (pos.side < 0 ? -1 : 1) * pos.shares * (price - pos.price) * costs.unit;
  }

  // Số cổ phiếu/hợp đồng tối đa mua được (bội số của lô) sao cho tiền bỏ ra + phí không vượt quá tiền mặt.
  function maxShares(cash, price, costs) {
    costs = costsOf(costs);
    if (!(price > 0) || !(cash > 0)) return 0;
    const lot = costs.lotSize;
    const per = price * costs.unit * lot * (costs.margin + costs.buyFee) + lot * costs.feePerUnit;
    let lots = Math.floor(cash / per);
    while (lots > 0 && buyCost(price, lots * lot, costs).total > cash) lots--;
    return Math.max(lots, 0) * lot;
  }

  // Cổ phiếu mua ở phiên buyIndex có được bán ở phiên sellIndex không.
  function canSell(buyIndex, sellIndex, settleDays) {
    if (settleDays == null) settleDays = DEFAULT_COSTS.settleDays;
    return sellIndex - buyIndex >= settleDays;
  }

  // ---------- Chiến lược ----------
  // Mỗi chiến lược trả về { entry: bool[], exit: bool[] }, tín hiệu tính theo giá đóng cửa phiên i.

  // a, b: mảng hoặc hằng số (ngưỡng).
  function at(x, i) { return typeof x === 'number' ? x : x[i]; }
  function crossUp(a, b, i) {
    if (!(i > 0)) return false;
    const a0 = at(a, i - 1), a1 = at(a, i), b0 = at(b, i - 1), b1 = at(b, i);
    return a0 != null && a1 != null && b0 != null && b1 != null && a0 <= b0 && a1 > b1;
  }
  function crossDown(a, b, i) { return crossUp(b, a, i); }

  const STRATEGIES = {
    maCross: {
      group: 'A', no: 1,
      name: 'MA cắt nhau',
      desc: 'Mua khi đường MA nhanh cắt lên MA chậm, bán khi cắt xuống.',
      params: [
        { key: 'fast', label: 'MA nhanh', def: 20, min: 2, max: 250, step: 1 },
        { key: 'slow', label: 'MA chậm', def: 50, min: 3, max: 400, step: 1 },
        { key: 'type', label: 'Loại MA', def: 'sma', options: [['sma', 'SMA (trung bình đơn giản)'], ['ema', 'EMA (trung bình lũy thừa)']] },
      ],
      lookback: function (p) { return Math.max(p.fast, p.slow); },
      validate: function (p) { if (p.fast >= p.slow) return 'MA nhanh phải nhỏ hơn MA chậm.'; },
      signals: function (bars, p) {
        const c = bars.map(function (b) { return b.close; });
        const f = p.type === 'ema' ? ind.ema(c, p.fast) : ind.sma(c, p.fast);
        const s = p.type === 'ema' ? ind.ema(c, p.slow) : ind.sma(c, p.slow);
        return {
          entry: c.map(function (_, i) { return crossUp(f, s, i); }),
          exit: c.map(function (_, i) { return crossDown(f, s, i); }),
        };
      },
    },

    bottom: {
      group: 'B', no: 26,
      name: 'Bắt đáy',
      desc: 'Mua khi giá dưới MA dài hạn, RSI xuống vùng quá bán trong vài phiên gần đây và MACD cắt lên đường signal. Bán khi MACD cắt xuống signal.',
      params: [
        { key: 'maLong', label: 'MA dài hạn', def: 200, min: 20, max: 400, step: 1 },
        { key: 'rsiPeriod', label: 'Chu kỳ RSI', def: 14, min: 2, max: 50, step: 1 },
        { key: 'rsiLevel', label: 'RSI dưới', def: 30, min: 5, max: 50, step: 1 },
        { key: 'rsiWindow', label: 'RSI quá bán trong (phiên)', def: 5, min: 1, max: 30, step: 1 },
        { key: 'macdFast', label: 'MACD nhanh', def: 12, min: 2, max: 50, step: 1 },
        { key: 'macdSlow', label: 'MACD chậm', def: 26, min: 3, max: 100, step: 1 },
        { key: 'macdSignal', label: 'MACD signal', def: 9, min: 2, max: 50, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.maLong, p.macdSlow + p.macdSignal, p.rsiPeriod + p.rsiWindow); },
      validate: function (p) { if (p.macdFast >= p.macdSlow) return 'MACD nhanh phải nhỏ hơn MACD chậm.'; },
      signals: function (bars, p) {
        const c = bars.map(function (b) { return b.close; });
        const ma = ind.sma(c, p.maLong);
        const r = ind.rsi(c, p.rsiPeriod);
        const m = ind.macd(c, p.macdFast, p.macdSlow, p.macdSignal);
        const entry = c.map(function (close, i) {
          if (ma[i] == null || !(close < ma[i]) || !crossUp(m.macd, m.signal, i)) return false;
          for (let j = Math.max(0, i - p.rsiWindow + 1); j <= i; j++) {
            if (r[j] != null && r[j] < p.rsiLevel) return true;
          }
          return false;
        });
        return { entry: entry, exit: c.map(function (_, i) { return crossDown(m.macd, m.signal, i); }) };
      },
    },

    breakout: {
      group: 'D', no: 33,
      name: 'Breakout',
      desc: 'Mua khi giá đóng cửa vượt đỉnh N phiên trước kèm khối lượng lớn hơn k lần trung bình. Bán khi giá đóng cửa thủng đáy M phiên trước.',
      params: [
        { key: 'lookback', label: 'Đỉnh N phiên', def: 20, min: 2, max: 250, step: 1 },
        { key: 'volMult', label: 'KL > k lần TB', def: 1.5, min: 0, max: 10, step: 0.1 },
        { key: 'volPeriod', label: 'TB khối lượng (phiên)', def: 20, min: 2, max: 100, step: 1 },
        { key: 'exitLookback', label: 'Bán khi thủng đáy M phiên', def: 10, min: 2, max: 250, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.lookback, p.volPeriod, p.exitLookback) + 1; },
      signals: function (bars, p) {
        const n = bars.length;
        const entry = new Array(n).fill(false);
        const exit = new Array(n).fill(false);
        for (let i = 1; i < n; i++) {
          // Đỉnh/đáy và khối lượng trung bình tính trên các phiên TRƯỚC phiên i.
          if (i >= p.lookback && i >= p.volPeriod) {
            let hi = -Infinity;
            for (let j = i - p.lookback; j < i; j++) hi = Math.max(hi, bars[j].high);
            let vol = 0;
            for (let j = i - p.volPeriod; j < i; j++) vol += bars[j].volume;
            vol /= p.volPeriod;
            entry[i] = bars[i].close > hi && bars[i].volume > p.volMult * vol;
          }
          if (i >= p.exitLookback) {
            let lo = Infinity;
            for (let j = i - p.exitLookback; j < i; j++) lo = Math.min(lo, bars[j].low);
            exit[i] = bars[i].close < lo;
          }
        }
        return { entry: entry, exit: exit };
      },
    },

    rsi: {
      group: 'B', no: 17,
      name: 'RSI quá bán / quá mua',
      desc: 'Mua khi RSI xuống dưới ngưỡng quá bán, bán khi RSI lên trên ngưỡng quá mua.',
      params: [
        { key: 'period', label: 'Chu kỳ RSI', def: 14, min: 2, max: 50, step: 1 },
        { key: 'buyBelow', label: 'Mua khi RSI dưới', def: 30, min: 1, max: 99, step: 1 },
        { key: 'sellAbove', label: 'Bán khi RSI trên', def: 70, min: 1, max: 99, step: 1 },
      ],
      lookback: function (p) { return p.period + 1; },
      validate: function (p) { if (p.buyBelow >= p.sellAbove) return 'Ngưỡng mua phải nhỏ hơn ngưỡng bán.'; },
      signals: function (bars, p) {
        const r = ind.rsi(bars.map(function (b) { return b.close; }), p.period);
        return {
          entry: r.map(function (v) { return v != null && v < p.buyBelow; }),
          exit: r.map(function (v) { return v != null && v > p.sellAbove; }),
        };
      },
    },

    supertrend: {
      group: 'A', no: 7,
      name: 'Supertrend',
      desc: 'Mua khi Supertrend chuyển sang xu hướng tăng (giá đóng cửa vượt lên trên đường Supertrend), bán khi chuyển sang xu hướng giảm.',
      params: [
        { key: 'period', label: 'Chu kỳ ATR', def: 10, min: 2, max: 100, step: 1 },
        { key: 'mult', label: 'Hệ số ATR', def: 3, min: 0.5, max: 10, step: 0.1 },
      ],
      lookback: function (p) { return p.period * 3; },
      signals: function (bars, p) {
        const st = ind.supertrend(pick(bars, 'high'), pick(bars, 'low'), pick(bars, 'close'), p.period, p.mult);
        const d = st.dir;
        return {
          entry: d.map(function (v, i) { return i > 0 && d[i - 1] === -1 && v === 1; }),
          exit: d.map(function (v, i) { return i > 0 && d[i - 1] === 1 && v === -1; }),
        };
      },
    },

    macdCross: {
      group: 'A', no: 13,
      name: 'MACD',
      desc: 'Mua khi đường MACD cắt lên đường signal, bán khi cắt xuống. Có thể chỉ mua khi MACD còn dưới 0 (bắt nhịp hồi sớm).',
      params: [
        { key: 'fast', label: 'MACD nhanh', def: 12, min: 2, max: 50, step: 1 },
        { key: 'slow', label: 'MACD chậm', def: 26, min: 3, max: 100, step: 1 },
        { key: 'signal', label: 'Đường signal', def: 9, min: 2, max: 50, step: 1 },
        { key: 'zone', label: 'Điều kiện mua', def: 'any', options: [['any', 'Mọi vị trí'], ['below', 'Chỉ khi MACD dưới 0']] },
      ],
      lookback: function (p) { return p.slow + p.signal; },
      validate: function (p) { if (p.fast >= p.slow) return 'MACD nhanh phải nhỏ hơn MACD chậm.'; },
      signals: function (bars, p) {
        const m = ind.macd(pick(bars, 'close'), p.fast, p.slow, p.signal);
        return {
          entry: m.macd.map(function (v, i) { return crossUp(m.macd, m.signal, i) && (p.zone !== 'below' || v < 0); }),
          exit: m.macd.map(function (_, i) { return crossDown(m.macd, m.signal, i); }),
        };
      },
    },

    dmi: {
      group: 'A', no: 8,
      name: 'DMI / ADX',
      desc: 'Mua khi +DI cắt lên −DI và ADX từ ngưỡng trở lên (xu hướng đủ mạnh), bán khi −DI cắt lên +DI. Ngưỡng ADX = 0 là không lọc.',
      params: [
        { key: 'period', label: 'Chu kỳ DMI', def: 14, min: 2, max: 50, step: 1 },
        { key: 'adxMin', label: 'ADX tối thiểu', def: 20, min: 0, max: 60, step: 1 },
      ],
      lookback: function (p) { return p.period * 3; },
      signals: function (bars, p) {
        const d = ind.dmi(pick(bars, 'high'), pick(bars, 'low'), pick(bars, 'close'), p.period);
        return {
          entry: d.plus.map(function (_, i) {
            return crossUp(d.plus, d.minus, i) && (!(p.adxMin > 0) || (d.adx[i] != null && d.adx[i] >= p.adxMin));
          }),
          exit: d.plus.map(function (_, i) { return crossDown(d.plus, d.minus, i); }),
        };
      },
    },
  };

  function pick(bars, key) { return bars.map(function (b) { return b[key]; }); }

  // ---------- Bộ chiến lược bổ sung (nhóm A–F, đánh số cùng 7 chiến lược trên) ----------

  // Mảng bool độ dài n theo hàm điều kiện.
  function series(n, fn) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = !!fn(i);
    return out;
  }
  // Phiên đầu tiên điều kiện chuyển từ sai sang đúng.
  function turnOn(cond, i) { return i > 0 && cond[i] && !cond[i - 1]; }
  function ohlcv(bars) {
    return { o: pick(bars, 'open'), h: pick(bars, 'high'), l: pick(bars, 'low'), c: pick(bars, 'close'), v: pick(bars, 'volume') };
  }
  // Tín hiệu có nhớ lệnh đang giữ (mức cắt theo chính mẫu hình lúc mua). enter(i) → null | { …mức } ; leave(i, lệnh) → true khi bán.
  // Lệnh nhớ là lệnh đầu tiên sau lần bán gần nhất, chỉ dùng dữ liệu đến phiên i.
  function track(n, enter, leave) {
    const entry = new Array(n).fill(false), exit = new Array(n).fill(false);
    let pos = null;
    for (let i = 0; i < n; i++) {
      if (pos && leave(i, pos)) { exit[i] = true; pos = null; }
      const e = enter(i);
      if (e) { entry[i] = true; if (!pos && !exit[i]) pos = Object.assign({ i: i }, e); }
    }
    return { entry: entry, exit: exit };
  }
  // Giá đóng cửa chỉ số (ctx.index) khớp theo ngày của từng nến; null nếu chưa có.
  function alignIndex(bars, index) {
    const out = new Array(bars.length).fill(null);
    if (!index || !index.length) return null;
    let j = -1;
    for (let i = 0; i < bars.length; i++) {
      while (j + 1 < index.length && index[j + 1].time <= bars[i].time + 43200) j++;
      if (j >= 0) out[i] = index[j].close;
    }
    return out;
  }
  // Ngày/tháng theo giờ VN.
  function vnDate(t) { return new Date((t + 7 * 3600) * 1000); }
  function argExt(arr, from, to, max) {
    let k = -1;
    for (let j = Math.max(0, from); j <= to; j++) {
      if (arr[j] == null) continue;
      if (k < 0 || (max ? arr[j] >= arr[k] : arr[j] <= arr[k])) k = j;
    }
    return k;
  }

  // z-score trượt của chuỗi có thể có null (cần đủ `period` giá trị liên tiếp).
  function basisZ(x, period) {
    return x.map(function (v, i) {
      if (v == null || i < period - 1) return null;
      let s = 0, s2 = 0;
      for (let j = i - period + 1; j <= i; j++) { if (x[j] == null) return null; s += x[j]; s2 += x[j] * x[j]; }
      const m = s / period, sd = Math.sqrt(Math.max(0, (s2 - period * m * m) / (period - 1)));
      return sd > 0 ? (v - m) / sd : null;
    });
  }
  // Phút trong ngày (giờ VN) của thời điểm bắt đầu nến.
  function vnMinute(t) { const d = vnDate(t); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
  function vnDay(t) { return Math.floor((t + 7 * 3600) / 86400); }
  // ORB trên nến trong ngày: vùng = nến bắt đầu trong `range` phút kể từ nến đầu tiên của ngày.
  // flat[i]: nến i kết thúc lúc/ sau giờ chốt → đóng vị thế ở giá mở cửa nến kế tiếp, không mở mới.
  function orbSignals(bars, p) {
    const n = bars.length, tf = +p.tf, cut = Math.floor(+p.cut / 100) * 60 + (+p.cut % 100);
    const entry = new Array(n).fill(false), exit = new Array(n).fill(false), flat = new Array(n).fill(false);
    let day = null, first = 0, hi = -Infinity, lo = Infinity, up = false, down = false;
    for (let i = 0; i < n; i++) {
      const t = bars[i].time, d = vnDay(t), m = vnMinute(t);
      if (d !== day) { day = d; first = m; hi = -Infinity; lo = Infinity; up = false; down = false; }
      if (m + tf >= cut) { flat[i] = true; continue; }
      if (m < first + p.range) { hi = Math.max(hi, bars[i].high); lo = Math.min(lo, bars[i].low); continue; }
      const c = bars[i].close;
      if (!up && c > hi) { entry[i] = true; up = true; }
      if (!down && c < lo) { exit[i] = true; down = true; }
    }
    return { entry: entry, exit: exit, flat: flat };
  }

  const MORE = {
    // ===== A. Theo xu hướng =====
    priceMa: {
      group: 'A', no: 2, name: 'Giá cắt MA',
      desc: 'Mua khi giá đóng cửa cắt lên đường MA, bán khi cắt xuống.',
      params: [
        { key: 'period', label: 'Chu kỳ MA', def: 50, min: 2, max: 400, step: 1 },
        { key: 'type', label: 'Loại MA', def: 'sma', options: [['sma', 'SMA'], ['ema', 'EMA']] },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const ma = p.type === 'ema' ? ind.ema(c, p.period) : ind.sma(c, p.period);
        return { entry: series(c.length, (i) => crossUp(c, ma, i)), exit: series(c.length, (i) => crossDown(c, ma, i)) };
      },
    },
    maRibbon: {
      group: 'A', no: 3, name: '3 đường MA xếp tầng',
      desc: 'Mua khi MA ngắn > MA trung > MA dài và giá trên MA ngắn (xu hướng tăng rõ), bán khi MA ngắn cắt xuống MA trung.',
      params: [
        { key: 'short', label: 'MA ngắn', def: 10, min: 2, max: 100, step: 1 },
        { key: 'mid', label: 'MA trung', def: 30, min: 3, max: 200, step: 1 },
        { key: 'long', label: 'MA dài', def: 60, min: 4, max: 400, step: 1 },
      ],
      lookback: function (p) { return p.long + 1; },
      validate: function (p) { if (!(p.short < p.mid && p.mid < p.long)) return 'Cần MA ngắn < MA trung < MA dài.'; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const a = ind.sma(c, p.short), b = ind.sma(c, p.mid), d = ind.sma(c, p.long);
        const bull = series(c.length, (i) => d[i] != null && a[i] > b[i] && b[i] > d[i] && c[i] > a[i]);
        return { entry: series(c.length, (i) => turnOn(bull, i)), exit: series(c.length, (i) => crossDown(a, b, i)) };
      },
    },
    adaptiveMa: {
      group: 'A', no: 4, name: 'MA thích ứng (Hull / KAMA)',
      desc: 'Đường MA ít trễ (Hull) hoặc tự điều chỉnh theo độ nhiễu (KAMA). Mua khi đường quay đầu đi lên và giá nằm trên, bán khi quay đầu đi xuống.',
      params: [
        { key: 'type', label: 'Loại MA', def: 'hma', options: [['hma', 'Hull MA'], ['kama', 'KAMA (Kaufman)']] },
        { key: 'period', label: 'Chu kỳ', def: 20, min: 4, max: 200, step: 1 },
      ],
      lookback: function (p) { return p.period * 2; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const ma = p.type === 'kama' ? ind.kama(c, p.period) : ind.hma(c, p.period);
        const up = series(c.length, (i) => i > 0 && ma[i] != null && ma[i - 1] != null && ma[i] > ma[i - 1]);
        const down = series(c.length, (i) => i > 0 && ma[i] != null && ma[i - 1] != null && ma[i] < ma[i - 1]);
        return {
          entry: series(c.length, (i) => turnOn(up, i) && c[i] > ma[i]),
          exit: series(c.length, (i) => turnOn(down, i)),
        };
      },
    },
    ichimoku: {
      group: 'A', no: 5, name: 'Ichimoku',
      desc: 'Mua khi Tenkan cắt lên Kijun lúc giá đã trên mây (hoặc giá vượt lên trên mây khi Tenkan > Kijun). Bán khi Tenkan cắt xuống Kijun hoặc giá thủng đáy mây.',
      params: [
        { key: 'tenkan', label: 'Tenkan', def: 9, min: 2, max: 60, step: 1 },
        { key: 'kijun', label: 'Kijun', def: 26, min: 3, max: 120, step: 1 },
        { key: 'spanB', label: 'Senkou B', def: 52, min: 4, max: 240, step: 1 },
      ],
      lookback: function (p) { return p.spanB + p.kijun; },
      validate: function (p) { if (!(p.tenkan < p.kijun && p.kijun < p.spanB)) return 'Cần Tenkan < Kijun < Senkou B.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const k = ind.ichimoku(x.h, x.l, p.tenkan, p.kijun, p.spanB, p.kijun);
        const top = k.spanA.map((a, i) => (a != null && k.spanB[i] != null ? Math.max(a, k.spanB[i]) : null));
        const bot = k.spanA.map((a, i) => (a != null && k.spanB[i] != null ? Math.min(a, k.spanB[i]) : null));
        const n = x.c.length;
        return {
          entry: series(n, (i) => top[i] != null && ((crossUp(k.tenkan, k.kijun, i) && x.c[i] > top[i]) ||
            (crossUp(x.c, top, i) && k.tenkan[i] > k.kijun[i]))),
          exit: series(n, (i) => crossDown(k.tenkan, k.kijun, i) || crossDown(x.c, bot, i)),
        };
      },
    },
    psar: {
      group: 'A', no: 6, name: 'Parabolic SAR',
      desc: 'Mua khi SAR lật xuống dưới giá (chuyển xu hướng tăng), bán khi SAR lật lên trên giá.',
      params: [
        { key: 'step', label: 'Bước tăng tốc', def: 0.02, min: 0.005, max: 0.1, step: 0.005 },
        { key: 'max', label: 'Tăng tốc tối đa', def: 0.2, min: 0.05, max: 0.5, step: 0.01 },
      ],
      lookback: function () { return 10; },
      signals: function (bars, p) {
        const d = ind.psar(pick(bars, 'high'), pick(bars, 'low'), p.step, p.max).dir;
        return {
          entry: series(d.length, (i) => i > 0 && d[i - 1] === -1 && d[i] === 1),
          exit: series(d.length, (i) => i > 0 && d[i - 1] === 1 && d[i] === -1),
        };
      },
    },
    aroon: {
      group: 'A', no: 9, name: 'Aroon',
      desc: 'Mua khi Aroon Up cắt lên Aroon Down và Aroon Up từ ngưỡng trở lên (vừa lập đỉnh mới), bán khi Aroon Up cắt xuống Aroon Down.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 25, min: 5, max: 100, step: 1 },
        { key: 'level', label: 'Aroon Up tối thiểu', def: 70, min: 0, max: 100, step: 5 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const a = ind.aroon(pick(bars, 'high'), pick(bars, 'low'), p.period);
        return {
          entry: series(a.up.length, (i) => crossUp(a.up, a.down, i) && a.up[i] >= p.level),
          exit: series(a.up.length, (i) => crossDown(a.up, a.down, i)),
        };
      },
    },
    vortex: {
      group: 'A', no: 10, name: 'Vortex',
      desc: 'Mua khi VI+ cắt lên VI−, bán khi VI+ cắt xuống VI−.',
      params: [{ key: 'period', label: 'Chu kỳ', def: 14, min: 2, max: 100, step: 1 }],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const v = ind.vortex(x.h, x.l, x.c, p.period);
        return {
          entry: series(x.c.length, (i) => crossUp(v.plus, v.minus, i)),
          exit: series(x.c.length, (i) => crossDown(v.plus, v.minus, i)),
        };
      },
    },
    linreg: {
      group: 'A', no: 11, name: 'Độ dốc hồi quy tuyến tính',
      desc: 'Độ dốc đường hồi quy N phiên (% giá mỗi phiên). Mua khi độ dốc vượt lên ngưỡng, bán khi độ dốc chuyển âm.',
      params: [
        { key: 'period', label: 'Chu kỳ hồi quy', def: 20, min: 5, max: 200, step: 1 },
        { key: 'minSlope', label: 'Mua khi dốc trên (%/phiên)', def: 0.1, min: 0, max: 2, step: 0.05 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const s = ind.linregSlope(pick(bars, 'close'), p.period);
        return {
          entry: series(s.length, (i) => crossUp(s, p.minSlope, i)),
          exit: series(s.length, (i) => crossDown(s, 0, i)),
        };
      },
    },
    heikinAshi: {
      group: 'A', no: 12, name: 'Heikin-Ashi đổi màu',
      desc: 'Mua khi nến Heikin-Ashi chuyển sang tăng đủ N phiên liên tiếp, bán khi chuyển sang giảm đủ N phiên.',
      params: [{ key: 'confirm', label: 'Số nến xác nhận', def: 2, min: 1, max: 5, step: 1 }],
      lookback: function (p) { return p.confirm + 5; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const ha = ind.heikinAshi(x.o, x.h, x.l, x.c);
        const n = x.c.length;
        const run = function (green) {
          const cnt = new Array(n).fill(0);
          for (let i = 0; i < n; i++) {
            const ok = green ? ha.close[i] > ha.open[i] : ha.close[i] < ha.open[i];
            cnt[i] = ok ? (i ? cnt[i - 1] : 0) + 1 : 0;
          }
          return cnt;
        };
        const g = run(true), r = run(false);
        return { entry: series(n, (i) => g[i] === p.confirm), exit: series(n, (i) => r[i] === p.confirm) };
      },
    },
    macdHist: {
      group: 'A', no: 14, name: 'MACD histogram đảo chiều',
      desc: 'Mua sớm khi histogram MACD còn âm nhưng bắt đầu ngóc lên, bán khi histogram còn dương nhưng bắt đầu co lại.',
      params: [
        { key: 'fast', label: 'MACD nhanh', def: 12, min: 2, max: 50, step: 1 },
        { key: 'slow', label: 'MACD chậm', def: 26, min: 3, max: 100, step: 1 },
        { key: 'signal', label: 'Đường signal', def: 9, min: 2, max: 50, step: 1 },
      ],
      lookback: function (p) { return p.slow + p.signal + 2; },
      validate: function (p) { if (p.fast >= p.slow) return 'MACD nhanh phải nhỏ hơn MACD chậm.'; },
      signals: function (bars, p) {
        const h = ind.macd(pick(bars, 'close'), p.fast, p.slow, p.signal).hist;
        const ok = (i) => i > 1 && h[i] != null && h[i - 1] != null && h[i - 2] != null;
        return {
          entry: series(h.length, (i) => ok(i) && h[i] < 0 && h[i] > h[i - 1] && h[i - 1] <= h[i - 2]),
          exit: series(h.length, (i) => ok(i) && h[i] > 0 && h[i] < h[i - 1] && h[i - 1] >= h[i - 2]),
        };
      },
    },
    trix: {
      group: 'A', no: 15, name: 'TRIX',
      desc: 'TRIX = % thay đổi của EMA ba lần (lọc nhiễu mạnh). Mua khi TRIX cắt lên đường signal, bán khi cắt xuống.',
      params: [
        { key: 'period', label: 'Chu kỳ EMA', def: 15, min: 2, max: 60, step: 1 },
        { key: 'signal', label: 'Đường signal', def: 9, min: 2, max: 50, step: 1 },
      ],
      lookback: function (p) { return p.period * 3 + p.signal; },
      signals: function (bars, p) {
        const t = ind.trix(pick(bars, 'close'), p.period, p.signal);
        return {
          entry: series(t.trix.length, (i) => crossUp(t.trix, t.signal, i)),
          exit: series(t.trix.length, (i) => crossDown(t.trix, t.signal, i)),
        };
      },
    },
    tripleScreen: {
      group: 'A', no: 16, name: 'Elder Triple Screen',
      desc: 'Màn 1: xu hướng dài (EMA dài đang đi lên, tương đương EMA 13 tuần). Màn 2: Stochastic ngày cắt lên từ vùng quá bán thì mua. ' +
        'Bán khi EMA dài quay đầu xuống hoặc Stochastic cắt xuống từ vùng quá mua. Màn 3 của bản gốc (đặt lệnh trong phiên khi vượt đỉnh hôm trước) không có vì chỉ dùng nến ngày.',
      params: [
        { key: 'trend', label: 'EMA xu hướng (phiên)', def: 65, min: 10, max: 300, step: 1 },
        { key: 'period', label: 'Chu kỳ Stochastic', def: 14, min: 3, max: 50, step: 1 },
        { key: 'buyBelow', label: 'Mua khi %K dưới', def: 30, min: 5, max: 50, step: 1 },
        { key: 'sellAbove', label: 'Bán khi %K trên', def: 80, min: 50, max: 95, step: 1 },
      ],
      lookback: function (p) { return p.trend + 2; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const e = ind.ema(x.c, p.trend);
        const st = ind.stochastic(x.h, x.l, x.c, p.period, 3, 3);
        const n = x.c.length;
        const up = series(n, (i) => i > 0 && e[i] != null && e[i - 1] != null && e[i] > e[i - 1]);
        return {
          entry: series(n, (i) => up[i] && crossUp(st.k, st.d, i) && st.k[i - 1] < p.buyBelow),
          exit: series(n, (i) => (i > 0 && up[i - 1] && !up[i]) || (crossDown(st.k, st.d, i) && st.k[i - 1] > p.sellAbove)),
        };
      },
    },

    // ===== B. Động lượng, dao động =====
    connors: {
      group: 'B', no: 18, name: 'RSI(2) kiểu Connors',
      desc: 'Chỉ mua khi giá trên MA dài (xu hướng tăng) và RSI rất ngắn hạn quá bán sâu (nhịp điều chỉnh ngắn). Bán khi giá đóng cửa vượt MA ngắn.',
      params: [
        { key: 'rsiPeriod', label: 'Chu kỳ RSI', def: 2, min: 2, max: 10, step: 1 },
        { key: 'buyBelow', label: 'Mua khi RSI dưới', def: 10, min: 1, max: 40, step: 1 },
        { key: 'maTrend', label: 'MA xu hướng', def: 200, min: 20, max: 400, step: 1 },
        { key: 'maExit', label: 'Bán khi vượt MA', def: 5, min: 2, max: 50, step: 1 },
      ],
      lookback: function (p) { return p.maTrend + 1; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const r = ind.rsi(c, p.rsiPeriod), t = ind.sma(c, p.maTrend), e = ind.sma(c, p.maExit);
        return {
          entry: series(c.length, (i) => r[i] != null && t[i] != null && r[i] < p.buyBelow && c[i] > t[i]),
          exit: series(c.length, (i) => e[i] != null && c[i] > e[i]),
        };
      },
    },
    stochastic: {
      group: 'B', no: 19, name: 'Stochastic',
      desc: 'Mua khi %K cắt lên %D từ vùng quá bán, bán khi %K cắt xuống %D từ vùng quá mua.',
      params: [
        { key: 'period', label: 'Chu kỳ %K', def: 14, min: 3, max: 50, step: 1 },
        { key: 'smooth', label: 'Làm mượt %K', def: 3, min: 1, max: 10, step: 1 },
        { key: 'low', label: 'Quá bán dưới', def: 20, min: 5, max: 50, step: 1 },
        { key: 'high', label: 'Quá mua trên', def: 80, min: 50, max: 95, step: 1 },
      ],
      lookback: function (p) { return p.period + p.smooth + 3; },
      validate: function (p) { if (p.low >= p.high) return 'Ngưỡng quá bán phải nhỏ hơn ngưỡng quá mua.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const s = ind.stochastic(x.h, x.l, x.c, p.period, 3, p.smooth);
        return {
          entry: series(x.c.length, (i) => crossUp(s.k, s.d, i) && s.k[i - 1] < p.low),
          exit: series(x.c.length, (i) => crossDown(s.k, s.d, i) && s.k[i - 1] > p.high),
        };
      },
    },
    stochRsi: {
      group: 'B', no: 20, name: 'Stochastic RSI',
      desc: 'Stochastic tính trên RSI (nhạy hơn RSI). Mua khi %K cắt lên %D từ vùng quá bán, bán khi cắt xuống từ vùng quá mua.',
      params: [
        { key: 'rsiPeriod', label: 'Chu kỳ RSI', def: 14, min: 2, max: 50, step: 1 },
        { key: 'period', label: 'Chu kỳ Stochastic', def: 14, min: 3, max: 50, step: 1 },
        { key: 'low', label: 'Quá bán dưới', def: 20, min: 5, max: 50, step: 1 },
        { key: 'high', label: 'Quá mua trên', def: 80, min: 50, max: 95, step: 1 },
      ],
      lookback: function (p) { return p.rsiPeriod + p.period + 6; },
      validate: function (p) { if (p.low >= p.high) return 'Ngưỡng quá bán phải nhỏ hơn ngưỡng quá mua.'; },
      signals: function (bars, p) {
        const s = ind.stochRsi(pick(bars, 'close'), p.rsiPeriod, p.period, 3, 3);
        return {
          entry: series(s.k.length, (i) => crossUp(s.k, s.d, i) && s.k[i - 1] < p.low),
          exit: series(s.k.length, (i) => crossDown(s.k, s.d, i) && s.k[i - 1] > p.high),
        };
      },
    },
    williamsR: {
      group: 'B', no: 21, name: 'Williams %R',
      desc: 'Mua khi %R thoát khỏi vùng quá bán (cắt lên ngưỡng dưới), bán khi rời vùng quá mua (cắt xuống ngưỡng trên).',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 14, min: 3, max: 50, step: 1 },
        { key: 'low', label: 'Quá bán (âm)', def: -80, min: -99, max: -50, step: 1 },
        { key: 'high', label: 'Quá mua (âm)', def: -20, min: -50, max: -1, step: 1 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const w = ind.williamsR(x.h, x.l, x.c, p.period);
        return {
          entry: series(w.length, (i) => crossUp(w, p.low, i)),
          exit: series(w.length, (i) => crossDown(w, p.high, i)),
        };
      },
    },
    cci: {
      group: 'B', no: 22, name: 'CCI',
      desc: 'Bắt đảo chiều: mua khi CCI cắt lên −100, bán khi cắt xuống +100. Theo xu hướng: mua khi CCI vượt +100, bán khi xuống dưới 0.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 20, min: 5, max: 100, step: 1 },
        { key: 'mode', label: 'Cách dùng', def: 'reversal', options: [['reversal', 'Bắt đảo chiều'], ['trend', 'Theo xu hướng']] },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const v = ind.cci(x.h, x.l, x.c, p.period);
        const trend = p.mode === 'trend';
        return {
          entry: series(v.length, (i) => crossUp(v, trend ? 100 : -100, i)),
          exit: series(v.length, (i) => crossDown(v, trend ? 0 : 100, i)),
        };
      },
    },
    roc: {
      group: 'B', no: 23, name: 'ROC / Momentum',
      desc: 'Tốc độ thay đổi giá so với N phiên trước. Mua khi ROC vượt lên ngưỡng, bán khi ROC xuống dưới 0.',
      params: [
        { key: 'period', label: 'So với N phiên trước', def: 12, min: 2, max: 250, step: 1 },
        { key: 'threshold', label: 'Mua khi ROC trên (%)', def: 0, min: -20, max: 50, step: 0.5 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const r = ind.roc(pick(bars, 'close'), p.period);
        return {
          entry: series(r.length, (i) => crossUp(r, p.threshold, i)),
          exit: series(r.length, (i) => crossDown(r, 0, i)),
        };
      },
    },
    rsiDivergence: {
      group: 'B', no: 24, name: 'Phân kỳ RSI',
      desc: 'Mua khi giá tạo đáy thấp hơn đáy trước trong N phiên nhưng RSI tạo đáy cao hơn (phân kỳ dương), RSI còn thấp và giá bắt đầu nhích lên. ' +
        'Bán khi có phân kỳ âm (giá đỉnh cao hơn, RSI đỉnh thấp hơn) và giá bắt đầu giảm, hoặc khi giá đóng cửa thủng đáy của phân kỳ (mẫu hình đã hỏng).',
      params: [
        { key: 'rsiPeriod', label: 'Chu kỳ RSI', def: 14, min: 2, max: 50, step: 1 },
        { key: 'lookback', label: 'So với đáy/đỉnh trong (phiên)', def: 40, min: 10, max: 120, step: 1 },
        { key: 'buyBelow', label: 'RSI đáy dưới', def: 40, min: 10, max: 60, step: 1 },
        { key: 'sellAbove', label: 'RSI đỉnh trên', def: 60, min: 40, max: 90, step: 1 },
      ],
      lookback: function (p) { return p.lookback + p.rsiPeriod + 1; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const r = ind.rsi(c, p.rsiPeriod);
        const ready = (i) => i >= p.lookback && r[i] != null && r[i - p.lookback] != null;
        const bear = function (i) {
          if (!ready(i)) return false;
          const kh = argExt(c, i - 2, i, true), jh = argExt(c, i - p.lookback, i - 5, true);
          return kh >= 0 && jh >= 0 && c[kh] > c[jh] && r[kh] < r[jh] && r[kh] > p.sellAbove && c[i] < c[i - 1];
        };
        const t = track(c.length, function (i) {
          if (!ready(i)) return null;
          const k = argExt(c, i - 2, i, false), j = argExt(c, i - p.lookback, i - 5, false);
          return k >= 0 && j >= 0 && c[k] < c[j] && r[k] > r[j] && r[k] < p.buyBelow && c[i] > c[i - 1] ? { low: c[k] } : null;
        }, (i, q) => c[i] < q.low);
        return { entry: t.entry, exit: series(c.length, (i) => t.exit[i] || bear(i)) };
      },
    },
    ultimate: {
      group: 'B', no: 25, name: 'Ultimate Oscillator',
      desc: 'Dao động kết hợp 3 khung (7, 14, 28 phiên). Mua khi cắt lên ngưỡng quá bán, bán khi cắt xuống ngưỡng quá mua. Bản rút gọn: không xét phân kỳ như Larry Williams, lệnh thua có thể giữ rất lâu nên hãy đặt thêm cắt lỗ.',
      params: [
        { key: 'a', label: 'Chu kỳ ngắn', def: 7, min: 2, max: 30, step: 1 },
        { key: 'b', label: 'Chu kỳ trung', def: 14, min: 3, max: 60, step: 1 },
        { key: 'c', label: 'Chu kỳ dài', def: 28, min: 4, max: 120, step: 1 },
        { key: 'low', label: 'Quá bán dưới', def: 30, min: 10, max: 50, step: 1 },
        { key: 'high', label: 'Quá mua trên', def: 70, min: 50, max: 90, step: 1 },
      ],
      lookback: function (p) { return p.c + 1; },
      validate: function (p) { if (!(p.a < p.b && p.b < p.c)) return 'Cần chu kỳ ngắn < trung < dài.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const u = ind.ultimate(x.h, x.l, x.c, p.a, p.b, p.c);
        return {
          entry: series(u.length, (i) => crossUp(u, p.low, i)),
          exit: series(u.length, (i) => crossDown(u, p.high, i)),
        };
      },
    },

    // ===== C. Biến động, kênh giá =====
    bbReversion: {
      group: 'C', no: 27, name: 'Bollinger: về dải giữa',
      desc: 'Mua khi giá đóng cửa quay lại trên dải dưới Bollinger (sau khi rơi ra ngoài), bán khi giá chạm dải giữa.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 20, min: 5, max: 100, step: 1 },
        { key: 'mult', label: 'Độ lệch chuẩn', def: 2, min: 1, max: 4, step: 0.1 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const b = ind.bollinger(c, p.period, p.mult);
        return {
          entry: series(c.length, (i) => crossUp(c, b.lower, i)),
          exit: series(c.length, (i) => b.mid[i] != null && c[i] >= b.mid[i]),
        };
      },
    },
    bbSqueeze: {
      group: 'C', no: 28, name: 'Bollinger thắt nút',
      desc: 'Độ rộng dải Bollinger hẹp nhất trong nhiều phiên (thị trường tích lũy). Mua khi giá vượt dải trên trong vòng K phiên sau lúc thắt nút, bán khi giá thủng dải giữa.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 20, min: 5, max: 100, step: 1 },
        { key: 'mult', label: 'Độ lệch chuẩn', def: 2, min: 1, max: 4, step: 0.1 },
        { key: 'squeeze', label: 'Hẹp nhất trong (phiên)', def: 120, min: 20, max: 300, step: 1 },
        { key: 'window', label: 'Bứt phá trong K phiên', def: 10, min: 1, max: 40, step: 1 },
      ],
      lookback: function (p) { return p.period + p.squeeze; },
      signals: function (bars, p) {
        const c = pick(bars, 'close');
        const b = ind.bollinger(c, p.period, p.mult);
        const bw = b.mid.map((m, i) => (m ? (b.upper[i] - b.lower[i]) / m : null));
        const minBw = ind.lowest(bw.map((x) => (x == null ? Infinity : x)), p.squeeze);
        const sq = series(c.length, (i) => bw[i] != null && minBw[i] != null && isFinite(minBw[i]) && bw[i] <= minBw[i] * 1.05);
        const recent = series(c.length, (i) => { for (let j = Math.max(0, i - p.window); j <= i; j++) if (sq[j]) return true; return false; });
        return {
          entry: series(c.length, (i) => crossUp(c, b.upper, i) && recent[i]),
          exit: series(c.length, (i) => crossDown(c, b.mid, i)),
        };
      },
    },
    keltner: {
      group: 'C', no: 29, name: 'Bứt phá kênh Keltner',
      desc: 'Kênh EMA ± k × ATR. Mua khi giá đóng cửa vượt cạnh trên, bán khi thủng đường giữa.',
      params: [
        { key: 'period', label: 'Chu kỳ EMA', def: 20, min: 5, max: 100, step: 1 },
        { key: 'mult', label: 'Hệ số ATR', def: 2, min: 0.5, max: 5, step: 0.1 },
        { key: 'atr', label: 'Chu kỳ ATR', def: 10, min: 2, max: 50, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.period, p.atr) + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const k = ind.keltner(x.h, x.l, x.c, p.period, p.mult, p.atr);
        return {
          entry: series(x.c.length, (i) => crossUp(x.c, k.upper, i)),
          exit: series(x.c.length, (i) => crossDown(x.c, k.mid, i)),
        };
      },
    },
    chandelier: {
      group: 'C', no: 30, name: 'Dừng lỗ động ATR (Chandelier)',
      desc: 'Đường dừng lỗ = đỉnh N phiên − k × ATR (khi tăng) / đáy N phiên + k × ATR (khi giảm). Mua khi giá vượt đường dừng của chiều giảm, bán khi thủng đường dừng của chiều tăng.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 22, min: 5, max: 100, step: 1 },
        { key: 'mult', label: 'Hệ số ATR', def: 3, min: 1, max: 6, step: 0.1 },
      ],
      lookback: function (p) { return p.period + 2; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const hh = ind.highest(x.h, p.period), ll = ind.lowest(x.l, p.period), a = ind.atr(x.h, x.l, x.c, p.period);
        const n = x.c.length, dir = new Array(n).fill(null);
        let d = null;
        for (let i = 1; i < n; i++) {
          if (a[i - 1] == null || hh[i - 1] == null) continue;
          const longStop = hh[i - 1] - p.mult * a[i - 1], shortStop = ll[i - 1] + p.mult * a[i - 1];
          if (d == null) d = x.c[i] >= x.c[i - 1] ? 1 : -1;
          else if (d === -1 && x.c[i] > shortStop) d = 1;
          else if (d === 1 && x.c[i] < longStop) d = -1;
          dir[i] = d;
        }
        return {
          entry: series(n, (i) => i > 0 && dir[i - 1] === -1 && dir[i] === 1),
          exit: series(n, (i) => i > 0 && dir[i - 1] === 1 && dir[i] === -1),
        };
      },
    },
    nr7: {
      group: 'C', no: 31, name: 'Bứt phá sau phiên biên độ hẹp (NR7)',
      desc: 'Phiên trước có biên độ cao–thấp hẹp nhất N phiên (nén biến động). Mua khi giá đóng cửa vượt đỉnh phiên đó, bán khi thủng đáy M phiên trước.',
      params: [
        { key: 'period', label: 'Hẹp nhất trong N phiên', def: 7, min: 4, max: 20, step: 1 },
        { key: 'exitLookback', label: 'Bán khi thủng đáy M phiên', def: 10, min: 2, max: 60, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.period, p.exitLookback) + 2; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const range = x.h.map((h, i) => h - x.l[i]);
        const minR = ind.lowest(range, p.period), lowM = ind.lowest(x.l, p.exitLookback);
        return {
          entry: series(range.length, (i) => i > 0 && minR[i - 1] != null && range[i - 1] <= minR[i - 1] && x.c[i] > x.h[i - 1]),
          exit: series(range.length, (i) => i > 0 && lowM[i - 1] != null && x.c[i] < lowM[i - 1]),
        };
      },
    },
    vcp: {
      group: 'C', no: 32, name: 'Nền giá co hẹp (VCP)',
      desc: 'Kiểu Minervini: biến động ngắn hạn co lại so với dài hạn, giá trên MA. Mua khi giá vượt đỉnh của nền, bán khi thủng MA. ' +
        'Bản gốc cần thêm khối lượng nổ ở phiên vượt nền: đặt k > 0 để bật (mặc định tắt).',
      params: [
        { key: 'base', label: 'Độ dài nền (phiên)', def: 50, min: 20, max: 150, step: 1 },
        { key: 'short', label: 'Biến động ngắn (phiên)', def: 10, min: 3, max: 30, step: 1 },
        { key: 'ratio', label: 'Biến động ngắn < k × dài', def: 0.6, min: 0.2, max: 1, step: 0.05 },
        { key: 'ma', label: 'MA xu hướng', def: 50, min: 10, max: 200, step: 1 },
        { key: 'volMult', label: 'KL phiên vượt > k lần TB 50 phiên', def: 0, min: 0, max: 5, step: 0.1 },
      ],
      lookback: function (p) { return Math.max(p.base, p.ma, 50) + 2; },
      validate: function (p) { if (p.short >= p.base) return 'Biến động ngắn phải ít phiên hơn độ dài nền.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const vs = ind.volatility(x.c, p.short), vl = ind.volatility(x.c, p.base);
        const top = ind.highest(x.h, p.base), ma = ind.sma(x.c, p.ma), av = p.volMult > 0 ? ind.sma(x.v, 50) : null;
        return {
          entry: series(x.c.length, (i) => i > 0 && (!av || (av[i - 1] != null && x.v[i] > p.volMult * av[i - 1])) && vs[i - 1] != null && vl[i - 1] && top[i - 1] != null && ma[i] != null &&
            vs[i - 1] < p.ratio * vl[i - 1] && x.c[i] > top[i - 1] && x.c[i] > ma[i]),
          exit: series(x.c.length, (i) => crossDown(x.c, ma, i)),
        };
      },
    },

    // ===== D. Giá và khối lượng =====
    obv: {
      group: 'D', no: 34, name: 'OBV',
      desc: 'Mua khi OBV (khối lượng cân bằng) cắt lên trung bình của nó và giá trên MA cùng chu kỳ, bán khi OBV cắt xuống.',
      params: [{ key: 'period', label: 'Chu kỳ trung bình', def: 20, min: 3, max: 100, step: 1 }],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const o = ind.obv(x.c, x.v), m = ind.sma(o, p.period), ma = ind.sma(x.c, p.period);
        return {
          entry: series(o.length, (i) => crossUp(o, m, i) && ma[i] != null && x.c[i] > ma[i]),
          exit: series(o.length, (i) => crossDown(o, m, i)),
        };
      },
    },
    mfi: {
      group: 'D', no: 35, name: 'MFI (dòng tiền)',
      desc: 'RSI có trọng số khối lượng. Mua khi MFI cắt lên ngưỡng quá bán, bán khi cắt xuống ngưỡng quá mua.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 14, min: 3, max: 50, step: 1 },
        { key: 'low', label: 'Quá bán dưới', def: 20, min: 5, max: 50, step: 1 },
        { key: 'high', label: 'Quá mua trên', def: 80, min: 50, max: 95, step: 1 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const m = ind.mfi(x.h, x.l, x.c, x.v, p.period);
        return {
          entry: series(m.length, (i) => crossUp(m, p.low, i)),
          exit: series(m.length, (i) => crossDown(m, p.high, i)),
        };
      },
    },
    cmf: {
      group: 'D', no: 36, name: 'Chaikin Money Flow',
      desc: 'Mua khi CMF vượt lên ngưỡng dương (tiền vào), bán khi CMF xuống dưới ngưỡng âm (tiền ra).',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 20, min: 3, max: 100, step: 1 },
        { key: 'threshold', label: 'Ngưỡng', def: 0.05, min: 0, max: 0.5, step: 0.01 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const m = ind.cmf(x.h, x.l, x.c, x.v, p.period);
        return {
          entry: series(m.length, (i) => crossUp(m, p.threshold, i)),
          exit: series(m.length, (i) => crossDown(m, -p.threshold, i)),
        };
      },
    },
    vwap: {
      group: 'D', no: 37, name: 'Giá so với VWAP',
      desc: 'VWAP N phiên = giá bình quân theo khối lượng. Mua khi giá đóng cửa cắt lên VWAP, bán khi cắt xuống.',
      params: [{ key: 'period', label: 'Chu kỳ VWAP', def: 20, min: 3, max: 200, step: 1 }],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const w = ind.vwap(x.h, x.l, x.c, x.v, p.period);
        return { entry: series(w.length, (i) => crossUp(x.c, w, i)), exit: series(w.length, (i) => crossDown(x.c, w, i)) };
      },
    },
    pocketPivot: {
      group: 'D', no: 38, name: 'Khối lượng đột biến (pocket pivot)',
      desc: 'Phiên tăng giá có khối lượng lớn hơn mọi phiên giảm trong N phiên trước, giá trên MA xu hướng → mua. Bán khi thủng MA ngắn.',
      params: [
        { key: 'lookback', label: 'So với phiên giảm trong', def: 10, min: 3, max: 30, step: 1 },
        { key: 'trendMa', label: 'MA xu hướng', def: 50, min: 10, max: 200, step: 1 },
        { key: 'exitMa', label: 'Bán khi thủng MA', def: 20, min: 3, max: 100, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.trendMa, p.exitMa, p.lookback) + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const t = ind.sma(x.c, p.trendMa), e = ind.sma(x.c, p.exitMa);
        return {
          entry: series(x.c.length, function (i) {
            if (i < p.lookback || t[i] == null || !(x.c[i] > x.c[i - 1]) || !(x.c[i] > t[i])) return false;
            let maxDown = 0;
            for (let j = i - p.lookback; j < i; j++) if (j > 0 && x.c[j] < x.c[j - 1]) maxDown = Math.max(maxDown, x.v[j]);
            return x.v[i] > maxDown && x.v[i] > 0;
          }),
          exit: series(x.c.length, (i) => crossDown(x.c, e, i)),
        };
      },
    },
    chaikinOsc: {
      group: 'D', no: 39, name: 'Tích lũy/phân phối (Chaikin Oscillator)',
      desc: 'Dao động Chaikin = EMA nhanh − EMA chậm của đường tích lũy/phân phối. Mua khi cắt lên 0 (tích lũy), bán khi cắt xuống 0 (phân phối).',
      params: [
        { key: 'fast', label: 'EMA nhanh', def: 3, min: 2, max: 20, step: 1 },
        { key: 'slow', label: 'EMA chậm', def: 10, min: 3, max: 60, step: 1 },
      ],
      lookback: function (p) { return p.slow + 1; },
      validate: function (p) { if (p.fast >= p.slow) return 'EMA nhanh phải nhỏ hơn EMA chậm.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const a = ind.adl(x.h, x.l, x.c, x.v);
        const f = ind.ema(a, p.fast), s = ind.ema(a, p.slow);
        const osc = f.map((v, i) => (v != null && s[i] != null ? v - s[i] : null));
        return { entry: series(osc.length, (i) => crossUp(osc, 0, i)), exit: series(osc.length, (i) => crossDown(osc, 0, i)) };
      },
    },

    // ===== E. Mẫu hình giá và nến =====
    engulfing: {
      group: 'E', no: 40, name: 'Nến nhấn chìm',
      desc: 'Sau một nhịp giảm, mua khi có nến nhấn chìm tăng (thân nến tăng bao trọn thân nến giảm trước). Bán khi có nến nhấn chìm giảm, giá thủng MA ' +
        'hoặc đóng cửa dưới đáy của mẫu nến (mẫu hình đã hỏng).',
      params: [
        { key: 'exitMa', label: 'Bán khi thủng MA', def: 20, min: 3, max: 200, step: 1 },
        { key: 'fall', label: 'Trước đó giảm trong (phiên, 0 = không xét)', def: 5, min: 0, max: 60, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.exitMa, p.fall + 1) + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const ma = ind.sma(x.c, p.exitMa);
        const bull = (i) => i > 0 && x.c[i - 1] < x.o[i - 1] && x.c[i] > x.o[i] && x.o[i] <= x.c[i - 1] && x.c[i] >= x.o[i - 1];
        const bear = (i) => i > 0 && x.c[i - 1] > x.o[i - 1] && x.c[i] < x.o[i] && x.o[i] >= x.c[i - 1] && x.c[i] <= x.o[i - 1];
        const fell = (i) => !(p.fall > 0) || (i - 1 - p.fall >= 0 && x.c[i - 1] < x.c[i - 1 - p.fall]);
        const t = track(x.c.length, (i) => (bull(i) && fell(i) ? { low: Math.min(x.l[i], x.l[i - 1]) } : null), (i, q) => x.c[i] < q.low);
        return { entry: t.entry, exit: series(x.c.length, (i) => t.exit[i] || bear(i) || crossDown(x.c, ma, i)) };
      },
    },
    hammer: {
      group: 'E', no: 41, name: 'Nến búa / sao băng',
      desc: 'Nến búa (bóng dưới dài ≥ k lần thân) khi giá dưới MA, phiên sau tăng xác nhận → mua. Nến sao băng (bóng trên dài) khi giá trên MA, phiên sau giảm → bán; bán cả khi thủng MA hoặc đóng cửa dưới đáy nến búa.',
      params: [
        { key: 'ma', label: 'MA xu hướng', def: 20, min: 3, max: 200, step: 1 },
        { key: 'ratio', label: 'Bóng nến ≥ k lần thân', def: 2, min: 1, max: 5, step: 0.5 },
      ],
      lookback: function (p) { return p.ma + 2; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const ma = ind.sma(x.c, p.ma);
        const shape = function (j) {
          const range = x.h[j] - x.l[j];
          const body = Math.max(Math.abs(x.c[j] - x.o[j]), range * 0.1);
          return { lower: Math.min(x.o[j], x.c[j]) - x.l[j], upper: x.h[j] - Math.max(x.o[j], x.c[j]), body: body, range: range };
        };
        const hammer = function (j) {
          const s = shape(j);
          return s.range > 0 && ma[j] != null && x.c[j] < ma[j] && s.lower >= p.ratio * s.body && s.upper <= s.body;
        };
        const star = function (j) {
          const s = shape(j);
          return s.range > 0 && ma[j] != null && x.c[j] > ma[j] && s.upper >= p.ratio * s.body && s.lower <= s.body;
        };
        const t = track(x.c.length, (i) => (i > 0 && hammer(i - 1) && x.c[i] > x.c[i - 1] ? { low: x.l[i - 1] } : null), (i, q) => x.c[i] < q.low);
        return {
          entry: t.entry,
          exit: series(x.c.length, (i) => t.exit[i] || (i > 0 && star(i - 1) && x.c[i] < x.c[i - 1]) || crossDown(x.c, ma, i)),
        };
      },
    },
    gap: {
      group: 'E', no: 42, name: 'Gap tăng',
      desc: 'Mua khi giá mở gap tăng (đáy phiên cao hơn đỉnh phiên trước ít nhất x%) và đóng cửa tăng. Bán khi giá lấp gap (đóng cửa dưới đỉnh phiên trước gap) hoặc có gap giảm.',
      params: [{ key: 'minGap', label: 'Gap tối thiểu (%)', def: 0.5, min: 0, max: 10, step: 0.1 }],
      lookback: function () { return 2; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const n = x.c.length, g = p.minGap / 100;
        const entry = new Array(n).fill(false), exit = new Array(n).fill(false);
        let level = null;
        for (let i = 1; i < n; i++) {
          if (x.l[i] > x.h[i - 1] * (1 + g) && x.c[i] > x.o[i]) { entry[i] = true; level = x.h[i - 1]; continue; }
          exit[i] = (level != null && x.c[i] < level) || x.h[i] < x.l[i - 1] * (1 - g);
        }
        return { entry: entry, exit: exit };
      },
    },
    high52: {
      group: 'E', no: 43, name: 'Đỉnh 52 tuần',
      desc: 'Mua khi giá đóng cửa vượt đỉnh cao nhất N phiên (mặc định ~52 tuần), bán khi thủng đáy M phiên trước. Không cần khối lượng như Breakout.',
      params: [
        { key: 'period', label: 'Đỉnh N phiên', def: 250, min: 50, max: 500, step: 1 },
        { key: 'exitLookback', label: 'Bán khi thủng đáy M phiên', def: 20, min: 2, max: 120, step: 1 },
      ],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const hh = ind.highest(x.h, p.period), ll = ind.lowest(x.l, p.exitLookback);
        return {
          entry: series(x.c.length, (i) => i > 0 && hh[i - 1] != null && x.c[i] > hh[i - 1]),
          exit: series(x.c.length, (i) => i > 0 && ll[i - 1] != null && x.c[i] < ll[i - 1]),
        };
      },
    },
    pivot: {
      group: 'E', no: 44, name: 'Pivot point',
      desc: 'Pivot P = (cao + thấp + đóng cửa)/3 của tuần/tháng trước, kháng cự R1 = 2P − thấp. Mua khi giá vượt R1, bán khi thủng P.',
      params: [{ key: 'period', label: 'Pivot theo', def: 'week', options: [['week', 'Tuần trước'], ['month', 'Tháng trước']] }],
      lookback: function (p) { return p.period === 'month' ? 45 : 12; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const n = x.c.length, P = new Array(n).fill(null), R1 = new Array(n).fill(null);
        const keyOf = function (t) {
          const d = vnDate(t);
          if (p.period === 'month') return d.getUTCFullYear() * 12 + d.getUTCMonth();
          return Math.floor((Math.floor((t + 7 * 3600) / 86400) + 3) / 7); // tuần bắt đầu thứ Hai
        };
        let key = null, cur = null, prev = null;
        for (let i = 0; i < n; i++) {
          const k = keyOf(bars[i].time);
          if (k !== key) { prev = cur; cur = { h: x.h[i], l: x.l[i], c: x.c[i] }; key = k; }
          else { cur.h = Math.max(cur.h, x.h[i]); cur.l = Math.min(cur.l, x.l[i]); cur.c = x.c[i]; }
          if (prev) { P[i] = (prev.h + prev.l + prev.c) / 3; R1[i] = 2 * P[i] - prev.l; }
        }
        return { entry: series(n, (i) => crossUp(x.c, R1, i)), exit: series(n, (i) => crossDown(x.c, P, i)) };
      },
    },
    fibo: {
      group: 'E', no: 45, name: 'Hồi về Fibonacci',
      desc: 'Trong nhịp tăng N phiên (đáy trước đỉnh), mua khi giá điều chỉnh chạm vùng Fibonacci (mặc định 50%) và đóng cửa nến tăng. ' +
        'Bán khi giá vượt đỉnh của chính nhịp đó (đạt mục tiêu) hoặc thủng mức 78,6% của nhịp đó.',
      params: [
        { key: 'lookback', label: 'Nhịp tăng trong (phiên)', def: 60, min: 15, max: 250, step: 1 },
        { key: 'zone', label: 'Mức hồi mua (%)', def: 50, min: 23.6, max: 78.6, step: 0.1 },
        { key: 'stop', label: 'Thủng mức (%) thì bán', def: 78.6, min: 50, max: 100, step: 0.1 },
      ],
      lookback: function (p) { return p.lookback + 1; },
      validate: function (p) { if (p.zone >= p.stop) return 'Mức hồi mua phải nhỏ hơn mức bán.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        return track(x.c.length, function (i) {
          if (i < p.lookback) return null;
          const hi = argExt(x.h, i - p.lookback, i - 1, true), lo = argExt(x.l, i - p.lookback, i - 1, false);
          const H = x.h[hi], R = H - x.l[lo];
          if (!(R > 0)) return null;
          const lvl = H - (p.zone / 100) * R, stopLvl = H - (p.stop / 100) * R;
          return lo < hi && x.l[i] <= lvl && x.c[i] > x.o[i] && x.c[i] >= stopLvl && x.c[i] <= H ? { top: H, stop: stopLvl } : null;
        }, (i, q) => x.c[i] > q.top || x.c[i] < q.stop);
      },
    },

    // ===== F. So với thị trường, lịch =====
    relStrength: {
      group: 'F', no: 46, name: 'Sức mạnh tương đối so với VN-Index',
      needsIndex: true,
      desc: 'Đường RS = giá / VN-Index. Mua khi RS cắt lên trung bình của nó (mạnh hơn thị trường) và giá trên MA, bán khi RS cắt xuống.',
      params: [{ key: 'period', label: 'Chu kỳ trung bình', def: 50, min: 5, max: 250, step: 1 }],
      lookback: function (p) { return p.period + 1; },
      signals: function (bars, p, ctx) {
        const c = pick(bars, 'close');
        const idx = alignIndex(bars, ctx && ctx.index);
        if (!idx) return { entry: c.map(() => false), exit: c.map(() => false) };
        const rs = c.map((v, i) => (idx[i] ? v / idx[i] : null));
        const m = ind.smaSkip(rs, p.period), ma = ind.sma(c, p.period);
        return {
          entry: series(c.length, (i) => crossUp(rs, m, i) && ma[i] != null && c[i] > ma[i]),
          exit: series(c.length, (i) => crossDown(rs, m, i)),
        };
      },
    },
    marketFilter: {
      group: 'F', no: 47, name: 'Thuận thị trường (lọc VN-Index)',
      needsIndex: true,
      desc: 'Chỉ mua khi VN-Index trên MA dài (thị trường tốt) và giá cắt lên MA ngắn. Bán khi giá thủng MA ngắn hoặc VN-Index thủng MA dài.',
      params: [
        { key: 'indexMa', label: 'MA của VN-Index', def: 50, min: 5, max: 250, step: 1 },
        { key: 'ma', label: 'MA của mã', def: 20, min: 2, max: 200, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.indexMa, p.ma) + 1; },
      signals: function (bars, p, ctx) {
        const c = pick(bars, 'close');
        const idx = alignIndex(bars, ctx && ctx.index);
        if (!idx) return { entry: c.map(() => false), exit: c.map(() => false) };
        const im = ind.smaSkip(idx, p.indexMa), ma = ind.sma(c, p.ma);
        const good = series(c.length, (i) => im[i] != null && idx[i] > im[i]);
        return {
          entry: series(c.length, (i) => good[i] && ma[i] != null && (crossUp(c, ma, i) || (turnOn(good, i) && c[i] > ma[i]))),
          exit: series(c.length, (i) => crossDown(c, ma, i) || (i > 0 && good[i - 1] && !good[i])),
        };
      },
    },
    seasonal: {
      group: 'F', no: 48, name: 'Hiệu ứng cuối/đầu tháng',
      desc: 'Mua ở phiên đầu tiên từ ngày X của tháng (cuối tháng), bán ở phiên đầu tiên từ ngày Y của tháng sau. Khai thác dòng tiền đầu tháng.',
      params: [
        { key: 'entryDay', label: 'Mua từ ngày', def: 25, min: 15, max: 31, step: 1 },
        { key: 'exitDay', label: 'Bán từ ngày (tháng sau)', def: 5, min: 1, max: 14, step: 1 },
      ],
      lookback: function () { return 2; },
      signals: function (bars, p) {
        const d = bars.map((b) => vnDate(b.time));
        const day = d.map((x) => x.getUTCDate()), mon = d.map((x) => x.getUTCFullYear() * 12 + x.getUTCMonth());
        return {
          entry: series(day.length, (i) => day[i] >= p.entryDay && (i === 0 || mon[i - 1] !== mon[i] || day[i - 1] < p.entryDay)),
          exit: series(day.length, (i) => i > 0 && day[i] >= p.exitDay && day[i] < p.entryDay && (mon[i - 1] !== mon[i] || day[i - 1] < p.exitDay)),
        };
      },
    },
    trendTemplate: {
      group: 'F', no: 49, name: 'CANSLIM kỹ thuật (Trend Template)',
      desc: 'Giá > MA50 > MA150 > MA200, MA200 đi lên, giá cách đỉnh 52 tuần không quá x% và cao hơn đáy 52 tuần ít nhất y%. Mua khi vượt đỉnh N phiên kèm khối lượng lớn, bán khi thủng MA50.',
      params: [
        { key: 'near', label: 'Cách đỉnh 52 tuần tối đa (%)', def: 25, min: 5, max: 50, step: 1 },
        { key: 'above', label: 'Cao hơn đáy 52 tuần tối thiểu (%)', def: 30, min: 0, max: 200, step: 5 },
        { key: 'breakout', label: 'Vượt đỉnh N phiên', def: 20, min: 5, max: 60, step: 1 },
        { key: 'volMult', label: 'KL > k lần TB 50 phiên', def: 1.4, min: 0, max: 5, step: 0.1 },
      ],
      lookback: function () { return 260; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const m50 = ind.sma(x.c, 50), m150 = ind.sma(x.c, 150), m200 = ind.sma(x.c, 200);
        const hh = ind.highest(x.h, 250), ll = ind.lowest(x.l, 250), hb = ind.highest(x.h, p.breakout), av = ind.sma(x.v, 50);
        return {
          entry: series(x.c.length, (i) => i > 20 && m200[i] != null && m200[i - 20] != null && hh[i] != null && hb[i - 1] != null &&
            x.c[i] > m50[i] && m50[i] > m150[i] && m150[i] > m200[i] && m200[i] > m200[i - 20] &&
            x.c[i] >= (1 - p.near / 100) * hh[i] && x.c[i] >= (1 + p.above / 100) * ll[i] && x.c[i] > hb[i - 1] && x.v[i] > p.volMult * (av[i - 1] || 0)),
          exit: series(x.c.length, (i) => crossDown(x.c, m50, i)),
        };
      },
    },
    vote: {
      group: 'F', no: 50, name: 'Bỏ phiếu đa số',
      desc: 'Đếm 5 tín hiệu tăng: giá > MA50, MACD > signal, RSI14 > 50, Supertrend tăng, +DI > −DI. Mua khi số phiếu đạt ngưỡng, bán khi giảm xuống mức thoát.',
      params: [
        { key: 'need', label: 'Mua khi đủ (phiếu)', def: 4, min: 1, max: 5, step: 1 },
        { key: 'exitAt', label: 'Bán khi còn ≤ (phiếu)', def: 2, min: 0, max: 4, step: 1 },
      ],
      lookback: function () { return 60; },
      validate: function (p) { if (p.exitAt >= p.need) return 'Mức thoát phải nhỏ hơn mức mua.'; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        const m50 = ind.sma(x.c, 50), md = ind.macd(x.c, 12, 26, 9), r = ind.rsi(x.c, 14);
        const st = ind.supertrend(x.h, x.l, x.c, 10, 3).dir, dm = ind.dmi(x.h, x.l, x.c, 14);
        const score = x.c.map(function (c, i) {
          if (m50[i] == null || md.signal[i] == null || r[i] == null || st[i] == null || dm.plus[i] == null) return null;
          return (c > m50[i]) + (md.macd[i] > md.signal[i]) + (r[i] > 50) + (st[i] === 1) + (dm.plus[i] > dm.minus[i]);
        });
        return {
          entry: series(score.length, (i) => i > 0 && score[i] != null && score[i] >= p.need && (score[i - 1] == null || score[i - 1] < p.need)),
          exit: series(score.length, (i) => score[i] != null && score[i] <= p.exitAt),
        };
      },
    },
    // ===== G. Phái sinh (chỉ hợp đồng tương lai VN30) =====
    basis: {
      group: 'G', no: 51, name: 'Chênh lệch phái sinh – VN30 (basis)',
      desc: 'Chỉ dùng cho hợp đồng tương lai VN30, nến ngày. Basis = giá HĐTL − chỉ số VN30. Mua khi z-score của basis (so với trung bình N phiên) cắt xuống dưới −k ' +
        '(HĐTL rẻ bất thường so với chỉ số), bán khi z-score cắt lên trên +k (đắt bất thường). Basis nhảy khi chuỗi liên tục chuyển hợp đồng lúc đáo hạn.',
      derivativeOnly: true, needsVn30: true,
      params: [
        { key: 'period', label: 'Chu kỳ trung bình basis', def: 20, min: 5, max: 120, step: 1 },
        { key: 'k', label: 'Ngưỡng z-score (k)', def: 1.5, min: 0.5, max: 4, step: 0.1 },
      ],
      lookback: function (p) { return p.period + 2; },
      signals: function (bars, p, ctx) {
        const n = bars.length;
        const ref = alignIndex(bars, ctx && ctx.vn30);
        if (!ref) return { entry: new Array(n).fill(false), exit: new Array(n).fill(false) };
        const basis = bars.map(function (b, i) { return ref[i] == null ? null : b.close - ref[i]; });
        const z = basisZ(basis, p.period);
        return {
          entry: series(n, (i) => i > 0 && z[i] != null && z[i - 1] != null && z[i] < -p.k && z[i - 1] >= -p.k),
          exit: series(n, (i) => i > 0 && z[i] != null && z[i - 1] != null && z[i] > p.k && z[i - 1] <= p.k),
          basis: basis, z: z,
        };
      },
    },
    orb: {
      group: 'G', no: 52, name: 'Bứt phá vùng giá đầu phiên (ORB)',
      desc: 'Chỉ dùng cho hợp đồng tương lai, chạy trên nến trong ngày. Vùng giá đầu phiên = cao/thấp của N phút đầu tiên. Sau đó mua khi giá đóng cửa vượt đỉnh vùng, ' +
        'bán khi đóng cửa thủng đáy vùng (mỗi chiều tối đa 1 lần/ngày); đóng mọi vị thế trước giờ chốt, không giữ qua đêm.',
      derivativeOnly: true, intraday: true,
      resolution: function (p) { return String(p.tf); },
      params: [
        { key: 'tf', label: 'Khung nến', def: '15', options: [['5', '5 phút'], ['15', '15 phút'], ['30', '30 phút']] },
        { key: 'range', label: 'Vùng đầu phiên (phút)', def: 30, min: 5, max: 120, step: 5 },
        { key: 'cut', label: 'Đóng vị thế lúc', def: '1415', options: [['1400', '14:00'], ['1415', '14:15'], ['1425', '14:25']] },
      ],
      lookback: function () { return 2; },
      validate: function (p) { if (p.range < +p.tf) return 'Vùng đầu phiên phải dài ít nhất bằng 1 nến (' + p.tf + ' phút).'; },
      signals: function (bars, p) { return orbSignals(bars, p); },
    },
    // ===== H. Bổ sung (25/12/2026) =====
    retest: {
      group: 'H', no: 53, name: 'Kiểm lại sau vượt đỉnh',
      desc: 'Bản một mã của điểm mua ở tab Hôm nay: mã gần đỉnh 1 năm, dao động ngày thấp, vừa vượt đỉnh N phiên cách đây 1 đến 5 phiên và nay lùi lại không quá x%. ' +
        'Bán khi lỗ quá mức cắt lỗ tính từ giá đóng cửa phiên báo, hoặc giữ đủ số phiên. Tab Hôm nay lọc kỹ hơn vì còn so điểm với cả thị trường.',
      params: [
        { key: 'lookback', label: 'Vượt đỉnh N phiên', def: 20, min: 5, max: 120, step: 1 },
        { key: 'window', label: 'Vượt cách đây tối đa (phiên)', def: 5, min: 1, max: 20, step: 1 },
        { key: 'drop', label: 'Lùi dưới đỉnh tối đa (%)', def: 6, min: 1, max: 20, step: 0.5 },
        { key: 'near', label: 'Cách đỉnh 1 năm tối đa (%)', def: 10, min: 2, max: 50, step: 1 },
        { key: 'atr', label: 'Dao động ngày (ATR 14) tối đa (%)', def: 3, min: 0.5, max: 10, step: 0.1 },
        { key: 'stop', label: 'Cắt lỗ (%)', def: 7, min: 2, max: 30, step: 0.5 },
        { key: 'hold', label: 'Giữ tối đa (phiên)', def: 40, min: 3, max: 250, step: 1 },
      ],
      lookback: function (p) { return Math.max(250, p.lookback) + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars), top = ind.highest(x.h, p.lookback), yr = ind.highest(x.h, 250), a = ind.atr(x.h, x.l, x.c, 14);
        const brk = series(x.c.length, (i) => i > 0 && top[i - 1] != null && x.c[i] > top[i - 1]);
        return track(x.c.length, function (i) {
          if (brk[i] || yr[i] == null || a[i] == null) return null;
          let ago = 0; for (let k = 1; k <= p.window && !ago; k++) if (brk[i - k]) ago = k;
          return ago && x.c[i] >= (1 - p.drop / 100) * top[i - 1] && x.c[i] >= (1 - p.near / 100) * yr[i] && a[i] / x.c[i] <= p.atr / 100 ? { stop: x.c[i] * (1 - p.stop / 100) } : null;
        }, (i, q) => x.c[i] < q.stop || i - q.i >= p.hold);
      },
    },
    calmHigh: {
      group: 'H', no: 54, name: 'Mạnh mà êm',
      desc: 'Giá sát đỉnh 1 năm nhưng dao động ngày thấp và MA dài đi lên. Mua khi bắt đầu đủ các điều kiện, bán khi thủng MA. ' +
        'Ghép hai hiệu ứng đã được nghiên cứu nhiều: sát đỉnh 52 tuần (George và Hwang) và biến động thấp.',
      params: [
        { key: 'near', label: 'Cách đỉnh 1 năm tối đa (%)', def: 5, min: 1, max: 30, step: 0.5 },
        { key: 'atr', label: 'Dao động ngày (ATR 14) tối đa (%)', def: 2.5, min: 0.5, max: 10, step: 0.1 },
        { key: 'ma', label: 'Bán khi thủng MA', def: 50, min: 10, max: 200, step: 1 },
      ],
      lookback: function (p) { return Math.max(250, p.ma + 20) + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars), yr = ind.highest(x.h, 250), a = ind.atr(x.h, x.l, x.c, 14), m = ind.sma(x.c, p.ma);
        const on = series(x.c.length, (i) => yr[i] != null && a[i] != null && m[i] != null && m[i - 20] != null && x.c[i] >= (1 - p.near / 100) * yr[i] &&
          a[i] / x.c[i] <= p.atr / 100 && m[i] > m[i - 20] && x.c[i] > m[i]);
        return track(x.c.length, (i) => (turnOn(on, i) ? {} : null), (i) => m[i] != null && x.c[i] < m[i]); // chỉ báo bán khi trước đó có báo mua
      },
    },
    ttmSqueeze: {
      group: 'H', no: 55, name: 'TTM Squeeze (John Carter)',
      desc: 'Dải Bollinger chui vào trong kênh Keltner là thị trường nén. Mua ở phiên hết nén khi động lượng dương và đang tăng, bán khi động lượng giảm 2 phiên liền hoặc âm.',
      params: [
        { key: 'period', label: 'Chu kỳ', def: 20, min: 5, max: 100, step: 1 },
        { key: 'bb', label: 'Độ lệch chuẩn Bollinger', def: 2, min: 1, max: 4, step: 0.1 },
        { key: 'kc', label: 'Hệ số ATR Keltner', def: 1.5, min: 0.5, max: 4, step: 0.1 },
        { key: 'min', label: 'Nén ít nhất (phiên)', def: 5, min: 1, max: 40, step: 1 },
      ],
      lookback: function (p) { return p.period * 2 + p.min + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars), n = x.c.length, b = ind.bollinger(x.c, p.period, p.bb), k = ind.keltner(x.h, x.l, x.c, p.period, p.kc, p.period);
        const hh = ind.highest(x.h, p.period), ll = ind.lowest(x.l, p.period), m = ind.sma(x.c, p.period);
        // Động lượng: giá đóng cửa trừ trung bình của (giữa biên độ N phiên, MA N), lấy giá trị cuối đường hồi quy N phiên.
        const d = x.c.map((c, i) => (hh[i] == null || m[i] == null ? null : c - ((hh[i] + ll[i]) / 2 + m[i]) / 2));
        const mom = d.map(function (_, i) {
          if (i < p.period - 1 || d[i - p.period + 1] == null) return null;
          const q = p.period, mx = (q - 1) / 2; let sy = 0, sxy = 0, sxx = 0;
          for (let j = 0; j < q; j++) sy += d[i - q + 1 + j];
          const my = sy / q;
          for (let j = 0; j < q; j++) { sxy += (j - mx) * (d[i - q + 1 + j] - my); sxx += (j - mx) * (j - mx); }
          return my + sxy / sxx * mx;
        });
        const on = series(n, (i) => b.upper[i] != null && k.upper[i] != null && b.upper[i] < k.upper[i] && b.lower[i] > k.lower[i]);
        return {
          entry: series(n, function (i) {
            if (i < p.min + 1 || on[i] || !on[i - 1] || mom[i] == null || mom[i - 1] == null || !(mom[i] > 0 && mom[i] > mom[i - 1])) return false;
            for (let j = 1; j <= p.min; j++) if (!on[i - j]) return false;
            return true;
          }),
          exit: series(n, (i) => i > 1 && mom[i - 2] != null && (mom[i] < 0 || (mom[i] < mom[i - 1] && mom[i - 1] < mom[i - 2]))),
        };
      },
    },
    darvas: {
      group: 'H', no: 56, name: 'Hộp Darvas',
      desc: 'Đỉnh hộp là đỉnh cao nhất N phiên mà 3 phiên sau không vượt, đáy hộp là đáy thấp nhất sau đó mà 3 phiên sau không thủng. Mua khi giá đóng cửa vượt đỉnh hộp, ' +
        'bán khi đóng cửa thủng đáy hộp gần nhất; có hộp mới cao hơn thì mức bán nâng theo.',
      params: [
        { key: 'high', label: 'Đỉnh hộp là đỉnh cao nhất (phiên)', def: 120, min: 20, max: 250, step: 1 },
        { key: 'confirm', label: 'Xác nhận hộp (phiên)', def: 3, min: 2, max: 10, step: 1 },
      ],
      lookback: function (p) { return p.high + p.confirm * 2 + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars), n = x.c.length, hh = ind.highest(x.h, p.high), entry = new Array(n).fill(false), exit = new Array(n).fill(false);
        let top = null, topAt = -1, bot = null, botAt = -1, box = null, stop = null; // box: hộp đã xác nhận { top, bot }
        for (let i = p.high; i < n; i++) {
          if (stop != null && x.c[i] < stop) { exit[i] = true; stop = null; }
          if (box && x.c[i] > box.top) { entry[i] = !exit[i]; if (entry[i]) stop = Math.max(stop || 0, box.bot); box = null; top = null; }
          else if (box && x.c[i] < box.bot) { box = null; top = null; }
          if (box) continue;
          if (top == null || x.h[i] > top) {
            if (hh[i - 1] != null && x.h[i] >= hh[i - 1]) { top = x.h[i]; topAt = i; bot = null; } else if (top != null) { top = null; bot = null; }
          } else if (i - topAt >= p.confirm) {
            if (bot == null) { const k = argExt(x.l, topAt + 1, i, false); bot = x.l[k]; botAt = k; }
            else if (x.l[i] < bot) { bot = x.l[i]; botAt = i; }
            if (i - botAt >= p.confirm) { box = { top: top, bot: bot }; if (stop != null && bot > stop) stop = bot; }
          }
        }
        return { entry: entry, exit: exit };
      },
    },
    holyGrail: {
      group: 'H', no: 57, name: 'Chén Thánh (Linda Raschke)',
      desc: 'Xu hướng mạnh (ADX trên ngưỡng, +DI trên −DI), giá điều chỉnh về chạm EMA rồi đóng cửa vượt đỉnh phiên trước thì mua. Bán khi giá lên lại đỉnh trước nhịp điều chỉnh hoặc đóng cửa thủng đáy nhịp đó.',
      params: [
        { key: 'adx', label: 'ADX tối thiểu', def: 30, min: 10, max: 60, step: 1 },
        { key: 'ema', label: 'Chạm EMA', def: 20, min: 5, max: 100, step: 1 },
        { key: 'window', label: 'Chạm trong vòng (phiên)', def: 3, min: 1, max: 10, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.ema, 28) + 21; },
      signals: function (bars, p) {
        const x = ohlcv(bars), d = ind.dmi(x.h, x.l, x.c, 14), e = ind.ema(x.c, p.ema);
        return track(x.c.length, function (i) {
          if (i < 21 || e[i] == null || !(x.c[i] > x.h[i - 1])) return null;
          let hit = -1, strong = false;
          for (let j = i - 1; j >= i - p.window; j--) if (hit < 0 && e[j] != null && x.l[j] <= e[j]) hit = j;
          for (let j = i - 10; j <= i; j++) if (d.adx[j] != null && d.adx[j] >= p.adx && d.plus[j] > d.minus[j]) strong = true;
          if (hit < 0 || !strong) return null;
          const top = x.h[argExt(x.h, i - 20, i - 1, true)], low = x.l[argExt(x.l, i - p.window, i, false)];
          return x.c[i] < top ? { top: top, low: low } : null;
        }, (i, q) => x.c[i] >= q.top || x.c[i] < q.low);
      },
    },
    double7: {
      group: 'H', no: 58, name: 'Double 7 (Larry Connors)',
      desc: 'Giá trên MA dài. Mua khi giá đóng cửa thấp nhất N phiên, bán khi giá đóng cửa cao nhất N phiên.',
      params: [
        { key: 'n', label: 'Thấp / cao nhất (phiên)', def: 7, min: 2, max: 40, step: 1 },
        { key: 'maTrend', label: 'MA xu hướng', def: 200, min: 20, max: 400, step: 1 },
      ],
      lookback: function (p) { return Math.max(p.maTrend, p.n) + 1; },
      signals: function (bars, p) {
        const c = pick(bars, 'close'), hi = ind.highest(c, p.n), lo = ind.lowest(c, p.n), m = ind.sma(c, p.maTrend);
        return { entry: series(c.length, (i) => m[i] != null && lo[i] != null && c[i] > m[i] && c[i] <= lo[i]), exit: series(c.length, (i) => hi[i] != null && c[i] >= hi[i]) };
      },
    },
    turtleSoup: {
      group: 'H', no: 59, name: 'Bẫy thủng đáy (Turtle Soup)',
      desc: 'Giá thủng đáy N phiên (đáy cũ cách ít nhất 4 phiên) nhưng đóng cửa lại trên đáy cũ: người bán bị kẹt thì mua. Bán khi đóng cửa thủng đáy mới hoặc giữ đủ số phiên.',
      params: [
        { key: 'lookback', label: 'Đáy N phiên', def: 20, min: 5, max: 120, step: 1 },
        { key: 'gap', label: 'Đáy cũ cách ít nhất (phiên)', def: 4, min: 1, max: 20, step: 1 },
        { key: 'hold', label: 'Giữ tối đa (phiên)', def: 10, min: 2, max: 60, step: 1 },
      ],
      lookback: function (p) { return p.lookback + 1; },
      signals: function (bars, p) {
        const x = ohlcv(bars);
        return track(x.c.length, function (i) {
          if (i < p.lookback) return null;
          const k = argExt(x.l, i - p.lookback, i - 1, false);
          return i - k >= p.gap && x.l[i] < x.l[k] && x.c[i] > x.l[k] ? { low: x.l[i] } : null;
        }, (i, q) => x.c[i] < q.low || i - q.i >= p.hold);
      },
    },
    highTight: {
      group: 'H', no: 60, name: 'Cờ sau nhịp tăng mạnh (Qullamaggie)',
      desc: 'Mã vừa tăng mạnh trong vài tháng, sau đó đi ngang hẹp trên MA20 đang lên. Mua khi giá đóng cửa vượt đỉnh đoạn đi ngang, bán khi đóng cửa dưới MA ngắn.',
      params: [
        { key: 'gain', label: 'Tăng từ đáy 60 phiên tối thiểu (%)', def: 30, min: 10, max: 200, step: 5 },
        { key: 'flat', label: 'Đi ngang (phiên)', def: 10, min: 5, max: 40, step: 1 },
        { key: 'depth', label: 'Biên độ đi ngang tối đa (%)', def: 15, min: 3, max: 40, step: 1 },
        { key: 'maExit', label: 'Bán khi dưới MA', def: 20, min: 5, max: 60, step: 1 },
      ],
      lookback: function (p) { return 62 + p.flat; },
      signals: function (bars, p) {
        const x = ohlcv(bars), hh = ind.highest(x.h, p.flat), ll = ind.lowest(x.l, p.flat), lo = ind.lowest(x.l, 60), m = ind.sma(x.c, 20), e = ind.sma(x.c, p.maExit);
        return {
          entry: series(x.c.length, (i) => i > 5 && hh[i - 1] != null && lo[i - 1] != null && m[i - 5] != null && x.c[i] > hh[i - 1] && hh[i - 1] / ll[i - 1] - 1 <= p.depth / 100 &&
            hh[i - 1] / lo[i - 1] - 1 >= p.gain / 100 && m[i] > m[i - 5] && ll[i - 1] >= m[i - 1] * 0.95),
          exit: series(x.c.length, (i) => crossDown(x.c, e, i)),
        };
      },
    },
  };

  // Nhóm chiến lược (thứ tự hiển thị); mỗi chiến lược có group và số thứ tự no (1–60).
  const GROUPS = [
    { id: 'A', name: 'A. Theo xu hướng' },
    { id: 'B', name: 'B. Động lượng, dao động' },
    { id: 'C', name: 'C. Biến động, kênh giá' },
    { id: 'D', name: 'D. Giá và khối lượng' },
    { id: 'E', name: 'E. Mẫu hình giá và nến' },
    { id: 'F', name: 'F. So với thị trường, lịch' },
    { id: 'G', name: 'G. Phái sinh' },
    { id: 'H', name: 'H. Bổ sung: kiểm lại, nén giá, hộp giá' },
  ];
  Object.assign(STRATEGIES, MORE);
  // Sắp lại theo số thứ tự để Object.keys(STRATEGIES) đi đúng nhóm A → G.
  Object.keys(STRATEGIES).sort(function (x, y) { return STRATEGIES[x].no - STRATEGIES[y].no; }).forEach(function (id) {
    const st = STRATEGIES[id];
    delete STRATEGIES[id];
    STRATEGIES[id] = st;
  });

  // Khung nến chiến lược cần: 'D' (ngày) hoặc số phút ('5', '15', '30') với chiến lược trong ngày.
  function resolutionOf(id, params) {
    const st = STRATEGIES[id];
    return st && st.resolution ? st.resolution(Object.assign(defaultParams(id), params || {})) : 'D';
  }

  function defaultParams(id) {
    const out = {};
    STRATEGIES[id].params.forEach(function (d) { out[d.key] = d.def; });
    return out;
  }

  // ---------- Mô phỏng ----------

  // opts: { strategy, params, capital, costs, startIndex, stopLoss, takeProfit, signals?, direction?, index? }
  //   index: nến VN-Index cho chiến lược cần chỉ số (needsIndex), khớp theo ngày.
  //   vn30: nến ngày chỉ số VN30 cho chiến lược basis (needsVn30). Chiến lược derivativeOnly chỉ chạy với phí phái sinh (costs.shortable).
  //   Chiến lược trong ngày (intraday, resolution(params) = khung nến) trả thêm sig.flat: phiên/nến có flat đóng mọi vị thế
  //   (lý do 'eod'), không mở mới.
  //   stopLoss / takeProfit: tỷ lệ (0,07 = 7%), 0 hoặc null = tắt.
  //   signals: truyền sẵn { entry, exit } (dùng trong kiểm thử) thay cho strategy.
  //   direction (chỉ khi costs.shortable, tức phái sinh; cổ phiếu luôn 'long'):
  //     'long'  — tín hiệu mua mở vị thế mua, tín hiệu bán đóng vị thế;
  //     'short' — tín hiệu bán mở vị thế bán khống, tín hiệu mua đóng (mua lại);
  //     'both'  — luôn theo tín hiệu: mua → đóng short + mở long, bán → đóng long + mở short (đảo vị thế).
  // Quy tắc: tín hiệu theo giá đóng cửa phiên i → khớp ở giá mở cửa phiên i+1.
  // Cắt lỗ/chốt lời xét theo giá đóng cửa (vị thế short: cắt lỗ khi giá tăng, chốt lời khi giá giảm), khớp ở giá mở cửa phiên sau.
  // Lệnh bán (mọi lý do) chỉ khớp khi cổ phiếu đã về (T+2); nếu chưa thì hoãn đến phiên được bán đầu tiên.
  // Kết quả có `pending`: lệnh phát sinh ở phiên cuối, sẽ khớp ở giá mở cửa phiên tới
  //   { side: 'buy' } | { side: 'sell', reason } | { side: 'sell', reason, waiting: true } (chờ T+2) | null,
  //   kèm open: 'long' | 'short' (mở vị thế) và close: 'long' | 'short' (đóng vị thế) nếu có.
  //   side = 'buy' khi mở long / đóng short, 'sell' khi đóng long / mở short.
  // Giao dịch có side: 'long' | 'short'.
  function run(bars, opts) {
    const costs = costsOf(opts.costs);
    const capital = +opts.capital;
    if (!(capital > 0)) throw new BacktestError('Vốn ban đầu phải lớn hơn 0.');
    if (!bars || bars.length < 2) throw new BacktestError('Không đủ dữ liệu để chạy backtest.');
    const start = Math.max(0, opts.startIndex || 0);
    if (start > bars.length - 1) throw new BacktestError('Khoảng thời gian đã chọn không có đủ phiên giao dịch.');
    const dir = costs.shortable && DIRECTIONS.indexOf(opts.direction) >= 0 ? opts.direction : 'long';

    let sig = opts.signals;
    if (!sig) {
      const st = STRATEGIES[opts.strategy];
      if (!st) throw new BacktestError('Chiến lược không hợp lệ.');
      const params = Object.assign(defaultParams(opts.strategy), opts.params || {});
      const bad = st.validate && st.validate(params);
      if (bad) throw new BacktestError(bad);
      if (st.derivativeOnly && !costs.shortable) throw new BacktestError('Chiến lược này chỉ dùng cho hợp đồng tương lai (VN30F1M, VN30F2M).');
      if (st.needsVn30 && !(opts.vn30 && opts.vn30.length)) throw new BacktestError('Không tải được chỉ số VN30 nên không tính được chênh lệch (basis).');
      sig = st.signals(bars, params, { index: opts.index, vn30: opts.vn30 });
    }
    const flat = sig.flat || null; // chiến lược trong ngày: đóng vị thế cuối phiên
    const sl = opts.stopLoss > 0 ? opts.stopLoss : 0;
    const tp = opts.takeProfit > 0 ? opts.takeProfit : 0;
    // costs.slippage: trượt giá mỗi chiều (tỷ lệ) — mua cao hơn, bán thấp hơn giá mở cửa (vị thế bán khống ngược lại).
    const slip = costs.slippage > 0 ? Math.min(0.05, costs.slippage) : 0;
    // trailStop: cắt lỗ động theo giá đóng cửa tốt nhất từ khi vào lệnh (tỷ lệ); atrStop: cắt lỗ cách giá vốn k × ATR 20 phiên
    // tính đến phiên tín hiệu.
    const trail = opts.trailStop > 0 ? opts.trailStop : 0;
    const atrK = opts.atrStop > 0 ? opts.atrStop : 0;
    // marketMa: chỉ mở vị thế mua khi chỉ số opts.market (mặc định opts.index) trên SMA n phiên; marketExit: dưới SMA thì đóng.
    const mkt = opts.marketMa > 0 ? (opts.market || opts.index) : null;
    let mUpOf = null;
    if (mkt && mkt.length > opts.marketMa) {
      const ms = ind.sma(mkt.map(function (b) { return b.close; }), opts.marketMa);
      const dayOf = function (t) { return Math.floor((t + 7 * 3600) / 86400); };
      const mm = new Map();
      mkt.forEach(function (b, k) { if (ms[k] != null) mm.set(dayOf(b.time), b.close > ms[k]); });
      let lastUp = true;
      mUpOf = bars.map(function (b) { const d = dayOf(b.time); if (mm.has(d)) lastUp = mm.get(d); return lastUp; });
    }
    // costs.carry: chi phí vay mỗi năm (tỷ lệ) — vị thế mua dùng đòn bẩy trả trên phần vay (giá trị × (1 − ký quỹ)),
    // vị thế bán khống trả trên cả giá trị; tính theo số ngày lịch giữ lệnh, trừ vào tiền mặt mỗi phiên.
    const carryRate = costs.carry > 0 ? Math.min(1, costs.carry) : 0;
    const atr20 = atrK ? ind.atr(bars.map(function (b) { return b.high; }), bars.map(function (b) { return b.low; }), bars.map(function (b) { return b.close; }), 20) : null;

    let cash = capital;
    let pos = null;        // { index, price, shares, cost, fee, deposit, side: 1 (long) | −1 (short) }
    let pending = null;    // { close: lý do, open: 1 | −1 | 0 } — lệnh chờ khớp ở giá mở cửa phiên sau
    let exitReason = null; // lý do đóng vị thế đã phát sinh nhưng còn chờ T+2
    const trades = [];
    const equity = [];

    for (let i = start; i < bars.length; i++) {
      const bar = bars[i];

      // 1) Khớp lệnh chờ ở giá mở cửa: đóng vị thế trước, rồi mở vị thế mới (đảo chiều).
      if (pending && pending.close && pos) {
        const xp = bar.open * (1 - slip * pos.side);
        const sp = sellProceeds(xp, pos.shares, costs, pos);
        cash += sp.net;
        trades.push({
          entryIndex: pos.index, entryTime: bars[pos.index].time, entryPrice: pos.price,
          exitIndex: i, exitTime: bar.time, exitPrice: xp,
          shares: pos.shares, buyFee: pos.fee, sellFee: sp.fee, tax: sp.tax,
          cost: pos.cost, proceeds: sp.net, carry: pos.carry || 0,
          pnl: sp.net - pos.cost - (pos.carry || 0), pnlPct: (sp.net - pos.cost - (pos.carry || 0)) / pos.cost,
          sessions: i - pos.index, reason: pending.close, open: false, side: pos.side > 0 ? 'long' : 'short',
        });
        pos = null;
        exitReason = null;
      }
      if (pending && pending.open && !pos) {
        const ep = bar.open * (1 + slip * pending.open);
        const shares = maxShares(cash, ep, costs);
        if (shares > 0) {
          const bc = buyCost(ep, shares, costs);
          cash -= bc.total;
          const a = atr20 && i > 0 ? atr20[i - 1] : null;
          pos = { index: i, price: ep, shares: shares, cost: bc.total, fee: bc.fee, deposit: bc.deposit, side: pending.open, best: ep,
            stopPx: a > 0 ? ep - pending.open * atrK * a : 0 };
        }
      }
      pending = null;

      // 2) Chi phí vay qua đêm (từ phiên sau phiên mở vị thế), rồi định giá cuối phiên.
      if (carryRate && pos && i > pos.index) {
        const days = Math.max(0, (bar.time - bars[i - 1].time) / 86400);
        const value = pos.shares * bar.close * costs.unit;
        const base = pos.side < 0 ? value : value * (1 - (leveraged(costs) ? costs.margin : 1));
        const c = base * carryRate * days / 365;
        if (c > 0) { cash -= c; pos.carry = (pos.carry || 0) + c; }
      }
      equity.push({ time: bar.time, value: cash + (pos ? markValue(pos, bar.close, costs) : 0) });

      // 3) Xét tín hiệu theo giá đóng cửa. Lệnh đặt ở phiên cuối không khớp trong mô phỏng: trả về là `pending`.
      if (pos) {
        const long = pos.side > 0;
        const against = long ? sig.exit[i] : sig.entry[i]; // tín hiệu ngược chiều vị thế
        if (flat && flat[i]) exitReason = exitReason || 'eod';
        pos.best = long ? Math.max(pos.best, bar.close) : Math.min(pos.best, bar.close);
        if (!exitReason) {
          if (sl && (long ? bar.close <= pos.price * (1 - sl) : bar.close >= pos.price * (1 + sl))) exitReason = 'stop';
          else if (pos.stopPx && (long ? bar.close <= pos.stopPx : bar.close >= pos.stopPx)) exitReason = 'stop';
          else if (trail && (long ? bar.close <= pos.best * (1 - trail) : bar.close >= pos.best * (1 + trail))) exitReason = 'trail';
          else if (tp && (long ? bar.close >= pos.price * (1 + tp) : bar.close <= pos.price * (1 - tp))) exitReason = 'take';
          else if (against) exitReason = 'signal';
          else if (mUpOf && opts.marketExit && long && !mUpOf[i]) exitReason = 'market';
        }
        if (exitReason && canSell(pos.index, i + 1, costs.settleDays)) {
          pending = { close: exitReason, open: dir === 'both' && against && exitReason !== 'eod' ? -pos.side : 0 };
        }
      } else if (flat && flat[i]) {
        // gần hết phiên: không mở vị thế mới
      } else if (sig.entry[i] && dir !== 'short' && !(mUpOf && !mUpOf[i])) {
        pending = { open: 1 };
      } else if (sig.exit[i] && dir !== 'long') {
        pending = { open: -1 };
      }
    }

    // Vị thế còn mở: tính lãi/lỗ tạm theo giá đóng cửa cuối (chưa trừ phí, thuế bán).
    if (pos) {
      const last = bars[bars.length - 1];
      const value = Math.round(markValue(pos, last.close, costs));
      trades.push({
        entryIndex: pos.index, entryTime: bars[pos.index].time, entryPrice: pos.price,
        exitIndex: bars.length - 1, exitTime: last.time, exitPrice: last.close,
        shares: pos.shares, buyFee: pos.fee, sellFee: 0, tax: 0, cost: pos.cost, proceeds: value, carry: pos.carry || 0,
        pnl: value - pos.cost - (pos.carry || 0), pnlPct: (value - pos.cost - (pos.carry || 0)) / pos.cost,
        sessions: bars.length - 1 - pos.index, reason: 'open', open: true, side: pos.side > 0 ? 'long' : 'short',
      });
    }

    let next = null;
    const name = (sd) => (sd > 0 ? 'long' : 'short');
    if (pending) {
      const closing = pending.close && pos ? pos.side : 0;
      const opening = pending.open || 0;
      next = { side: (closing || -opening) > 0 ? 'sell' : 'buy' };
      if (closing) next.reason = pending.close;
      if (opening) next.open = name(opening);
      if (closing) next.close = name(closing);
    } else if (pos && exitReason) {
      next = { side: pos.side > 0 ? 'sell' : 'buy', reason: exitReason, waiting: true, close: name(pos.side) };
    }
    return { equity: equity, trades: trades, cash: cash, capital: capital, pending: next, costs: costs, direction: dir };
  }

  // HTML các <option> chiến lược gom theo nhóm A–F (<optgroup>), dùng cho ô chọn ở các trang. esc: hàm thoát HTML.
  function selectOptions(esc) {
    return GROUPS.map(function (g) {
      const ids = Object.keys(STRATEGIES).filter(function (id) { return STRATEGIES[id].group === g.id; });
      return '<optgroup label="' + esc(g.name) + '">' + ids.map(function (id) {
        return '<option value="' + id + '">' + STRATEGIES[id].no + '. ' + esc(STRATEGIES[id].name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }

  // ---------- Xếp hạng chiến lược ----------

  // Tiêu chí xếp hạng: key trong metrics(), better = 'high' (càng lớn càng tốt) | 'low'.
  const RANK_KEYS = {
    totalReturn: { label: 'Tổng lợi nhuận', better: 'high' },
    cagr: { label: 'Lợi nhuận năm hóa (CAGR)', better: 'high' },
    sharpe: { label: 'Sharpe', better: 'high' },
    maxDrawdown: { label: 'Sụt giảm tối đa', better: 'low' },
    winRate: { label: 'Tỷ lệ thắng', better: 'high' },
    profitFactor: { label: 'Profit factor', better: 'high' },
  };

  // Chạy nhiều chiến lược trên cùng dữ liệu, trả về bảng đã xếp hạng (không ném lỗi: chiến lược lỗi có `error`).
  // opts: như run() (capital, costs, startIndex, stopLoss, takeProfit, direction, index) +
  //   ids: danh sách chiến lược (mặc định tất cả), params: { id: tham số } (thiếu = mặc định), by: khóa RANK_KEYS,
  //   vn30, data: { id: { bars, startIndex } | { error } } — dữ liệu riêng cho chiến lược trong ngày (nến phút).
  // Mỗi dòng: { id, no, group, name, rank, metrics, closed, open, error }. Chiến lược không có giao dịch nào xếp cuối.
  function rank(bars, opts) {
    opts = opts || {};
    const by = RANK_KEYS[opts.by] ? opts.by : 'totalReturn';
    const ids = opts.ids || Object.keys(STRATEGIES);
    const rows = ids.filter(function (id) { return STRATEGIES[id]; }).map(function (id) {
      const st = STRATEGIES[id];
      const row = { id: id, no: st.no, group: st.group, name: st.name, metrics: null, closed: 0, open: false, error: '' };
      try {
        const params = Object.assign(defaultParams(id), (opts.params && opts.params[id]) || {});
        let b = bars, o = { strategy: id, params: params, signals: null };
        if (st.intraday) {
          const d = opts.data && opts.data[id];
          if (!st.derivativeOnly || costsOf(opts.costs).shortable) {
            if (!d || d.error || !d.bars) throw new BacktestError((d && d.error) || 'Chưa có nến trong ngày cho chiến lược này.');
            b = d.bars; o.startIndex = d.startIndex;
          }
        }
        const res = run(b, Object.assign({}, opts, o));
        row.metrics = metrics(res.equity, res.trades, opts);
        row.closed = row.metrics.trades;
        row.open = res.trades.some(function (t) { return t.open; });
      } catch (e) {
        row.error = e && e.name === 'BacktestError' ? e.message : 'Lỗi khi chạy chiến lược.';
      }
      return row;
    });
    sortRank(rows, by);
    return rows;
  }

  // Sắp xếp theo tiêu chí; chiến lược lỗi / chưa giao dịch / thiếu số liệu xếp cuối. Ghi lại `rank`.
  function sortRank(rows, by) {
    const better = RANK_KEYS[by].better;
    const val = function (r) {
      if (!r.metrics || (!r.closed && !r.open)) return null;
      const v = r.metrics[by];
      return v == null || (typeof v === 'number' && isNaN(v)) ? null : v;
    };
    rows.sort(function (a, b) {
      const x = val(a), y = val(b);
      if (x == null && y == null) return a.no - b.no;
      if (x == null) return 1;
      if (y == null) return -1;
      return better === 'high' ? (y - x) || (a.no - b.no) : (x - y) || (a.no - b.no);
    });
    rows.forEach(function (r, i) { r.rank = val(r) == null ? null : i + 1; });
    return rows;
  }

  // ---------- Tối ưu tham số (quét lưới 1–2 tham số số của một chiến lược) ----------
  const OPT_MAX = 400; // tối đa số tổ hợp một lần chạy

  // ranges: [{ key, from, to, step }] (1–2 tham số số, không phải ô chọn). Trả về danh sách tổ hợp { key: giá trị }.
  // Giá trị kẹp trong [min, max] của tham số, tham số nguyên (step ≥ 1) được làm tròn, bỏ giá trị trùng. Sai thì ném BacktestError.
  function optGrid(strategy, ranges) {
    const st = STRATEGIES[strategy];
    if (!st) throw new BacktestError('Chiến lược không tồn tại.');
    if (st.intraday) throw new BacktestError('Chưa tối ưu được chiến lược chạy trên nến trong ngày.');
    ranges = (ranges || []).filter(Boolean);
    if (!ranges.length) throw new BacktestError('Chọn ít nhất 1 tham số để tối ưu.');
    if (ranges.length > 2) throw new BacktestError('Tối ưu tối đa 2 tham số một lần.');
    const axes = ranges.map(function (r) {
      const p = st.params.find(function (x) { return x.key === r.key; });
      if (!p || p.options) throw new BacktestError('Tham số không tối ưu được.');
      const from = Math.max(p.min, Math.min(+r.from, +r.to)), to = Math.min(p.max, Math.max(+r.from, +r.to));
      const step = +r.step;
      if (!isFinite(from) || !isFinite(to) || !(step > 0)) throw new BacktestError('Tham số "' + p.label + '": nhập đủ từ, đến và bước (> 0).');
      const vals = [];
      for (let k = 0; from + k * step <= to + 1e-9; k++) {
        if (vals.length > OPT_MAX) break;
        let v = +(from + k * step).toFixed(6);
        if (p.step >= 1) v = Math.round(v);
        if (vals[vals.length - 1] !== v) vals.push(v);
      }
      return { key: p.key, vals: vals };
    });
    const n = axes.reduce(function (a, x) { return a * x.vals.length; }, 1);
    if (n > OPT_MAX) throw new BacktestError('Quá nhiều tổ hợp (' + n + '), tối đa ' + OPT_MAX + '. Tăng bước hoặc thu hẹp khoảng.');
    let combos = [{}];
    axes.forEach(function (ax) {
      const next = [];
      combos.forEach(function (c) { ax.vals.forEach(function (v) { const o = Object.assign({}, c); o[ax.key] = v; next.push(o); }); });
      combos = next;
    });
    return combos;
  }

  // Chạy chiến lược opts.strategy với mọi tổ hợp của optGrid; opts như run() (params = tham số nền cho các tham số không quét), by: khóa RANK_KEYS.
  // Mỗi dòng: { no, params (chỉ tham số quét), metrics, closed, open, error, rank }; tổ hợp không hợp lệ (validate) ghi lỗi, xếp cuối.
  function optimize(bars, opts, ranges) {
    opts = opts || {};
    const st = STRATEGIES[opts.strategy];
    const combos = optGrid(opts.strategy, ranges);
    const by = RANK_KEYS[opts.by] ? opts.by : 'totalReturn';
    const base = Object.assign(defaultParams(opts.strategy), opts.params || {});
    const rows = combos.map(function (c, i) {
      const row = { no: i + 1, params: c, metrics: null, closed: 0, open: false, error: '' };
      const params = Object.assign({}, base, c);
      const bad = st.validate && st.validate(params);
      if (bad) { row.error = bad; return row; }
      try {
        const res = run(bars, Object.assign({}, opts, { params: params, signals: null }));
        row.metrics = metrics(res.equity, res.trades, opts);
        row.closed = row.metrics.trades;
        row.open = res.trades.some(function (t) { return t.open; });
      } catch (e) {
        row.error = e && e.name === 'BacktestError' ? e.message : 'Lỗi khi chạy chiến lược.';
      }
      return row;
    });
    sortRank(rows, by);
    return rows;
  }

  // Mua và giữ: mua tối đa ở giá mở cửa phiên đầu tiên, giữ đến cuối (cùng phí, lô).
  function buyAndHold(bars, startIndex, capital, costs) {
    costs = costsOf(costs);
    startIndex = startIndex || 0;
    const first = bars[startIndex];
    const shares = maxShares(capital, first.open, costs);
    const bc = buyCost(first.open, shares, costs);
    const cash = capital - (shares ? bc.total : 0);
    const pos = { shares: shares, price: first.open, deposit: shares ? bc.deposit : 0 };
    const equity = [];
    for (let i = startIndex; i < bars.length; i++) {
      equity.push({ time: bars[i].time, value: cash + markValue(pos, bars[i].close, costs) });
    }
    return { equity: equity, shares: shares };
  }

  // Chỉ số (VN-Index) quy đổi về cùng số vốn, căn theo ngày của mã đang backtest.
  function benchmark(indexBars, times, capital) {
    let j = -1;
    let base = null;
    const out = [];
    for (const t of times) {
      while (j + 1 < indexBars.length && indexBars[j + 1].time <= t) j++;
      if (j < 0) continue;
      if (base == null) base = indexBars[j].close;
      out.push({ time: t, value: capital * indexBars[j].close / base });
    }
    return out;
  }

  // ---------- Chỉ số đánh giá ----------

  // Sụt giảm tối đa, trả về số dương (0,25 = giảm 25% từ đỉnh).
  function maxDrawdown(values) {
    let peak = -Infinity;
    let dd = 0;
    for (const v of values) {
      if (v > peak) peak = v;
      if (peak > 0) dd = Math.max(dd, (peak - v) / peak);
    }
    return dd;
  }

  // equity: [{time, value}]; trades: chỉ tính các giao dịch đã đóng.
  // opts.periodsPerYear: số phiên mỗi năm để năm hóa Sharpe (mặc định 252; coin giao dịch cả tuần = 365).
  function metrics(equity, trades, opts) {
    const out = { totalReturn: null, cagr: null, maxDrawdown: null, sharpe: null,
      winRate: null, profitFactor: null, trades: 0, finalValue: null };
    if (!equity || equity.length < 2) return out;
    const values = equity.map(function (e) { return e.value; });
    const first = values[0] > 0 ? values[0] : null;
    const last = values[values.length - 1];
    out.finalValue = last;
    if (first) {
      out.totalReturn = last / first - 1;
      const years = (equity[equity.length - 1].time - equity[0].time) / (365.25 * 86400);
      if (years > 0 && last > 0) out.cagr = Math.pow(last / first, 1 / years) - 1;
    }
    out.maxDrawdown = maxDrawdown(values);

    // Sharpe năm hóa từ lợi nhuận ngày (lãi suất phi rủi ro = 0). Nến trong ngày: lấy giá trị cuối mỗi ngày (giờ VN).
    const daily = [];
    equity.forEach(function (e, i) {
      const d = Math.floor((e.time + 7 * 3600) / 86400);
      if (i > 0 && Math.floor((equity[i - 1].time + 7 * 3600) / 86400) === d) daily[daily.length - 1] = e.value;
      else daily.push(e.value);
    });
    const rets = [];
    for (let i = 1; i < daily.length; i++) if (daily[i - 1] > 0) rets.push(daily[i] / daily[i - 1] - 1);
    if (rets.length > 1) {
      const mean = rets.reduce(function (a, b) { return a + b; }, 0) / rets.length;
      const sd = Math.sqrt(rets.reduce(function (a, r) { return a + (r - mean) * (r - mean); }, 0) / (rets.length - 1));
      if (sd > 0) out.sharpe = (mean / sd) * Math.sqrt((opts && opts.periodsPerYear) || 252);
    }

    if (trades) {
      const closed = trades.filter(function (t) { return !t.open; });
      out.trades = closed.length;
      if (closed.length) {
        let win = 0, gp = 0, gl = 0;
        closed.forEach(function (t) {
          if (t.pnl > 0) { win++; gp += t.pnl; } else gl -= t.pnl;
        });
        out.winRate = win / closed.length;
        out.profitFactor = gl > 0 ? gp / gl : (gp > 0 ? Infinity : null);
      }
    }
    return out;
  }

  // ---------- Kiểm tra dữ liệu ----------

  // Tìm các phiên giá mở cửa hoặc đóng cửa thấp hơn giá đóng cửa phiên trước quá `threshold`
  // (mặc định 7,5% > biên độ sàn HOSE 7%). Thường là dấu hiệu dữ liệu CHƯA điều chỉnh
  // cổ tức bằng cổ phiếu / chia tách (hoặc mã sàn HNX, UPCoM có biên độ rộng hơn).
  function detectGaps(bars, threshold) {
    threshold = threshold || 0.075;
    const out = [];
    for (let i = 1; i < bars.length; i++) {
      const prev = bars[i - 1].close;
      if (!(prev > 0)) continue;
      const drop = 1 - Math.min(bars[i].open, bars[i].close) / prev;
      if (drop > threshold) out.push({ index: i, time: bars[i].time, drop: drop });
    }
    return out;
  }

  // Lợi nhuận theo tháng (kiểu bảng "Returns" của TradingView) từ đường vốn [{ time, value }]: tháng tính theo giờ VN,
  // lợi nhuận tháng = giá trị cuối tháng / giá trị cuối tháng trước − 1 (tháng đầu so với giá trị đầu tiên của đường vốn).
  // Trả [{ year, months: [12 số | null], total }] theo năm tăng dần; total = tích lũy các tháng có số liệu trong năm.
  function monthlyReturns(equity) {
    if (!equity || equity.length < 2) return [];
    const ends = []; // [{ y, m, value }] theo thứ tự thời gian
    equity.forEach(function (e) {
      const d = new Date((e.time + 7 * 3600) * 1000);
      const y = d.getUTCFullYear(), m = d.getUTCMonth();
      const last = ends[ends.length - 1];
      if (last && last.y === y && last.m === m) last.value = e.value;
      else ends.push({ y: y, m: m, value: e.value });
    });
    const byYear = {};
    let prev = equity[0].value;
    ends.forEach(function (x) {
      const row = byYear[x.y] || (byYear[x.y] = { year: x.y, months: [null, null, null, null, null, null, null, null, null, null, null, null], total: null });
      if (prev > 0) {
        const r = x.value / prev - 1;
        row.months[x.m] = r;
        row.total = (row.total == null ? 1 : 1 + row.total) * (1 + r) - 1;
      }
      prev = x.value;
    });
    return Object.keys(byYear).map(Number).sort(function (a, b) { return a - b; }).map(function (y) { return byYear[y]; });
  }

  // CSV (BOM UTF-8 để Excel đọc đúng tiếng Việt, dấu phẩy, ô có dấu phẩy / ngoặc kép / xuống dòng thì bọc ngoặc kép).
  function toCsv(header, rows) {
    const cell = function (v) {
      const t = v == null ? '' : String(v);
      return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    return '\ufeff' + [header].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n');
  }

  VST.backtest = {
    monthlyReturns: monthlyReturns,
    toCsv: toCsv,
    PRICE_UNIT: PRICE_UNIT,
    DEFAULT_COSTS: DEFAULT_COSTS,
    STRATEGIES: STRATEGIES,
    GROUPS: GROUPS,
    RANK_KEYS: RANK_KEYS,
    rank: rank,
    resolutionOf: resolutionOf,
    selectOptions: selectOptions,
    sortRank: sortRank,
    OPT_MAX: OPT_MAX,
    optGrid: optGrid,
    optimize: optimize,
    alignIndex: alignIndex,
    BacktestError: BacktestError,
    buyCost: buyCost,
    sellProceeds: sellProceeds,
    markValue: markValue,
    maxShares: maxShares,
    costsFor: costsFor,
    DIRECTIONS: DIRECTIONS,
    DIRECTION_LABELS: DIRECTION_LABELS,
    isDerivative: isDerivative,
    canSell: canSell,
    defaultParams: defaultParams,
    run: run,
    buyAndHold: buyAndHold,
    benchmark: benchmark,
    maxDrawdown: maxDrawdown,
    metrics: metrics,
    detectGaps: detectGaps,
  };
})(typeof window !== 'undefined' ? window : globalThis);
