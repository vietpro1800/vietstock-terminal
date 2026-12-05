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

  // Ký quỹ trả đủ (cổ phiếu) hay một phần (phái sinh).
  function leveraged(costs) { return costs.margin < 1; }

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

  function crossUp(a, b, i) {
    return i > 0 && a[i] != null && b[i] != null && a[i - 1] != null && b[i - 1] != null &&
      a[i - 1] <= b[i - 1] && a[i] > b[i];
  }
  function crossDown(a, b, i) { return crossUp(b, a, i); }

  const STRATEGIES = {
    maCross: {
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

  function defaultParams(id) {
    const out = {};
    STRATEGIES[id].params.forEach(function (d) { out[d.key] = d.def; });
    return out;
  }

  // ---------- Mô phỏng ----------

  // opts: { strategy, params, capital, costs, startIndex, stopLoss, takeProfit, signals?, direction? }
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
      sig = st.signals(bars, params);
    }
    const sl = opts.stopLoss > 0 ? opts.stopLoss : 0;
    const tp = opts.takeProfit > 0 ? opts.takeProfit : 0;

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
        const sp = sellProceeds(bar.open, pos.shares, costs, pos);
        cash += sp.net;
        trades.push({
          entryIndex: pos.index, entryTime: bars[pos.index].time, entryPrice: pos.price,
          exitIndex: i, exitTime: bar.time, exitPrice: bar.open,
          shares: pos.shares, buyFee: pos.fee, sellFee: sp.fee, tax: sp.tax,
          cost: pos.cost, proceeds: sp.net,
          pnl: sp.net - pos.cost, pnlPct: (sp.net - pos.cost) / pos.cost,
          sessions: i - pos.index, reason: pending.close, open: false, side: pos.side > 0 ? 'long' : 'short',
        });
        pos = null;
        exitReason = null;
      }
      if (pending && pending.open && !pos) {
        const shares = maxShares(cash, bar.open, costs);
        if (shares > 0) {
          const bc = buyCost(bar.open, shares, costs);
          cash -= bc.total;
          pos = { index: i, price: bar.open, shares: shares, cost: bc.total, fee: bc.fee, deposit: bc.deposit, side: pending.open };
        }
      }
      pending = null;

      // 2) Định giá cuối phiên.
      equity.push({ time: bar.time, value: cash + (pos ? markValue(pos, bar.close, costs) : 0) });

      // 3) Xét tín hiệu theo giá đóng cửa. Lệnh đặt ở phiên cuối không khớp trong mô phỏng: trả về là `pending`.
      if (pos) {
        const long = pos.side > 0;
        const against = long ? sig.exit[i] : sig.entry[i]; // tín hiệu ngược chiều vị thế
        if (!exitReason) {
          if (sl && (long ? bar.close <= pos.price * (1 - sl) : bar.close >= pos.price * (1 + sl))) exitReason = 'stop';
          else if (tp && (long ? bar.close >= pos.price * (1 + tp) : bar.close <= pos.price * (1 - tp))) exitReason = 'take';
          else if (against) exitReason = 'signal';
        }
        if (exitReason && canSell(pos.index, i + 1, costs.settleDays)) {
          pending = { close: exitReason, open: dir === 'both' && against ? -pos.side : 0 };
        }
      } else if (sig.entry[i] && dir !== 'short') {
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
        shares: pos.shares, buyFee: pos.fee, sellFee: 0, tax: 0, cost: pos.cost, proceeds: value,
        pnl: value - pos.cost, pnlPct: (value - pos.cost) / pos.cost,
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
  function metrics(equity, trades) {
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

    // Sharpe năm hóa từ lợi nhuận ngày (lãi suất phi rủi ro = 0).
    const rets = [];
    for (let i = 1; i < values.length; i++) if (values[i - 1] > 0) rets.push(values[i] / values[i - 1] - 1);
    if (rets.length > 1) {
      const mean = rets.reduce(function (a, b) { return a + b; }, 0) / rets.length;
      const sd = Math.sqrt(rets.reduce(function (a, r) { return a + (r - mean) * (r - mean); }, 0) / (rets.length - 1));
      if (sd > 0) out.sharpe = (mean / sd) * Math.sqrt(252);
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

  VST.backtest = {
    PRICE_UNIT: PRICE_UNIT,
    DEFAULT_COSTS: DEFAULT_COSTS,
    STRATEGIES: STRATEGIES,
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
