// Quant: backtest cả danh mục nhiều mã, bộ ghép quy tắc không cần viết code, xoay vòng theo nhân tố, kiểm chứng
// (giai đoạn chạy thử / kiểm chứng) và tín hiệu hôm nay. Hàm thuần: không đụng DOM, không gọi mạng; chạy được trong Node.
// Dùng lại VST.backtest (phí, thuế, lô 100, T+2, chỉ số đánh giá) và VST.indicators.
// Giá trong nến tính theo nghìn đồng; tiền tính theo đồng.
(function (root) {
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest;
  const ind = VST.indicators;
  const VN_OFFSET = 7 * 3600;
  const DAY = 86400;

  class QuantError extends Error {
    constructor(message) {
      super(message);
      this.name = 'QuantError';
    }
  }

  // ---------- Bộ ghép quy tắc ----------
  // Toán hạng: { k: loại, n?: chu kỳ, v?: hằng số, m?: hệ số nhân }.
  // Điều kiện: { a: toán hạng, op: 'gt' | 'lt' | 'xup' | 'xdn', b: toán hạng }.
  // Điều kiện theo chiến lược có sẵn (VST.backtest.STRATEGIES, tham số mặc định): { s: id chiến lược, when: 'buy' | 'sell' | 'hold' }
  //   buy = phiên chiến lược báo mua, sell = phiên báo bán, hold = đang ở trạng thái mua (đã báo mua, chưa báo bán).
  // Quy tắc: { entry: { join: 'and' | 'or', conds: [...] }, exit: { join, conds: [...] } }.
  // Mọi giá trị ở phiên i chỉ dùng dữ liệu đến phiên i (đỉnh/đáy N phiên tính trên các phiên TRƯỚC phiên i).
  const OPERANDS = {
    close: { label: 'Giá đóng cửa' },
    open: { label: 'Giá mở cửa' },
    high: { label: 'Giá cao nhất' },
    low: { label: 'Giá thấp nhất' },
    volume: { label: 'Khối lượng' },
    sma: { label: 'SMA', period: 20 },
    ema: { label: 'EMA', period: 20 },
    hh: { label: 'Đỉnh N phiên trước', period: 20 },
    ll: { label: 'Đáy N phiên trước', period: 10 },
    volsma: { label: 'KL TB N phiên trước', period: 20 },
    rsi: { label: 'RSI', period: 14 },
    roc: { label: 'ROC (%)', period: 20 },
    atr: { label: 'ATR', period: 14 },
    bbu: { label: 'Bollinger trên', period: 20 },
    bbl: { label: 'Bollinger dưới', period: 20 },
    macd: { label: 'MACD (12, 26)' },
    macdsig: { label: 'Đường tín hiệu MACD (9)' },
    macdhist: { label: 'Histogram MACD' },
    adx: { label: 'ADX (sức mạnh xu hướng)', period: 14 },
    atrpct: { label: 'ATR / giá (%)', period: 14 },
    value: { label: 'GTGD phiên (tỷ đ)', vol: true },
    valsma: { label: 'GTGD TB N phiên trước (tỷ đ)', period: 20, vol: true },
    slope: { label: 'Độ dốc SMA N so với 20 phiên trước (%)', period: 200 },
    rs: { label: 'Mạnh hơn VN-Index N phiên (điểm %)', period: 60, index: true },
    const: { label: 'Số cố định', isConst: true },
  };
  const OPS = { gt: 'lớn hơn', lt: 'nhỏ hơn', xup: 'cắt lên', xdn: 'cắt xuống' };
  const WHEN = { buy: 'báo mua', sell: 'báo bán', hold: 'đang ở trạng thái mua' };
  const MAX_CONDS = 8;
  const MAX_PERIOD = 400;

  function cleanOperand(o) {
    o = o || {};
    const def = OPERANDS[o.k];
    if (!def) throw new QuantError('Có toán hạng không hợp lệ trong quy tắc.');
    const out = { k: o.k };
    if (def.isConst) {
      const v = Number(o.v);
      if (!isFinite(v)) throw new QuantError('Số cố định trong quy tắc phải là một số.');
      out.v = v;
      return out;
    }
    if (def.period) {
      const n = Math.round(Number(o.n == null || o.n === '' ? def.period : o.n));
      if (!(n >= 1 && n <= MAX_PERIOD)) throw new QuantError(def.label + ': chu kỳ phải từ 1 đến ' + MAX_PERIOD + '.');
      out.n = n;
    }
    if (o.m != null && o.m !== '' && Number(o.m) !== 1) {
      const m = Number(o.m);
      if (!(m > 0 && m <= 100)) throw new QuantError('Hệ số nhân phải lớn hơn 0 và không quá 100.');
      out.m = m;
    }
    return out;
  }

  // Chiến lược có sẵn dùng được trong bộ ghép quy tắc (không phái sinh, không nến trong ngày).
  function ruleStrategyOk(id) {
    const st = bt.STRATEGIES[id];
    return !!st && !st.derivativeOnly && !st.intraday;
  }

  function cleanStrategyCond(c) {
    if (!ruleStrategyOk(c.s)) throw new QuantError('Có chiến lược không hợp lệ trong quy tắc (chỉ dùng được chiến lược cổ phiếu, không phải phái sinh hay trong ngày).');
    return { s: c.s, when: WHEN[c.when] ? c.when : 'buy' };
  }

  function cleanSide(s, label) {
    s = s || {};
    const conds = Array.isArray(s.conds) ? s.conds : [];
    if (!conds.length) throw new QuantError('Cần ít nhất một điều kiện ' + label + '.');
    if (conds.length > MAX_CONDS) throw new QuantError('Mỗi phần tối đa ' + MAX_CONDS + ' điều kiện.');
    return {
      join: s.join === 'or' ? 'or' : 'and',
      conds: conds.map(function (c) {
        if (c && c.s != null) return cleanStrategyCond(c);
        if (!OPS[c && c.op]) throw new QuantError('Có phép so sánh không hợp lệ trong quy tắc.');
        return { a: cleanOperand(c.a), op: c.op, b: cleanOperand(c.b) };
      }),
    };
  }

  function cleanRules(r) {
    r = r || {};
    return { entry: cleanSide(r.entry, 'mua'), exit: cleanSide(r.exit, 'bán') };
  }

  function operandLabel(o) {
    const def = OPERANDS[o.k];
    if (def.isConst) return String(o.v).replace('.', ',');
    let s = def.label + (def.period ? ' ' + o.n : '');
    if (o.m) s = String(o.m).replace('.', ',') + ' × ' + s;
    return s;
  }
  function condLabel(c) {
    if (c.s != null) {
      const st = bt.STRATEGIES[c.s];
      return 'Chiến lược ' + (st ? st.no + '. ' + st.name : c.s) + ' ' + WHEN[c.when];
    }
    return operandLabel(c.a) + ' ' + OPS[c.op] + ' ' + operandLabel(c.b);
  }
  function describeSide(s) {
    return s.conds.map(condLabel)
      .join(s.join === 'or' ? ' HOẶC ' : ' VÀ ');
  }

  // Số phiên lịch sử quy tắc cần trước khi có tín hiệu.
  function rulesLookback(rules) {
    let n = 2;
    ['entry', 'exit'].forEach(function (side) {
      rules[side].conds.forEach(function (c) {
        if (c.s != null) {
          const st = bt.STRATEGIES[c.s];
          if (st) n = Math.max(n, st.lookback(bt.defaultParams(c.s)) + 1);
          return;
        }
        [c.a, c.b].forEach(function (o) {
          if (o.n) n = Math.max(n, o.n + 1);
          if (o.k.indexOf('macd') === 0) n = Math.max(n, 40);
          if (o.k === 'adx') n = Math.max(n, 2 * o.n + 1);
        });
      });
    });
    return n;
  }

  // Tính chuỗi giá trị của một toán hạng trên toàn bộ nến (có bộ nhớ đệm theo khóa).
  function operandSeries(o, bars, cache, ctx) {
    const key = o.k + ':' + (o.n || '') + ':' + (o.v != null ? o.v : '');
    let s = cache[key];
    if (!s) {
      const n = bars.length;
      const close = cache._close || (cache._close = bars.map(function (b) { return b.close; }));
      const col = function (f) { return bars.map(function (b) { return b[f]; }); };
      switch (o.k) {
        case 'close': s = close; break;
        case 'open': case 'high': case 'low': case 'volume': s = col(o.k); break;
        case 'sma': s = ind.sma(close, o.n); break;
        case 'ema': s = ind.ema(close, o.n); break;
        case 'rsi': s = ind.rsi(close, o.n); break;
        case 'roc': s = ind.roc(close, o.n); break;
        case 'atr': s = ind.atr(col('high'), col('low'), close, o.n); break;
        case 'volsma': {
          // KL trung bình n phiên TRƯỚC phiên i (như chiến lược Breakout) để "KL hôm nay > k lần TB" so với nền cũ.
          const v = col('volume');
          s = new Array(n).fill(null);
          let sum = 0;
          for (let i = 0; i < n; i++) {
            if (i >= o.n) s[i] = sum / o.n;
            sum += v[i];
            if (i >= o.n) sum -= v[i - o.n];
          }
          break;
        }
        case 'bbu': s = ind.bollinger(close, o.n, 2).upper; break;
        case 'bbl': s = ind.bollinger(close, o.n, 2).lower; break;
        case 'macd': case 'macdsig': case 'macdhist': {
          const m = cache._macd || (cache._macd = ind.macd(close, 12, 26, 9));
          s = o.k === 'macd' ? m.macd : o.k === 'macdsig' ? m.signal : m.hist;
          break;
        }
        case 'hh': case 'll': {
          // Đỉnh / đáy của n phiên TRƯỚC phiên i (không gồm phiên i) để "giá vượt đỉnh" có nghĩa.
          const src = col(o.k === 'hh' ? 'high' : 'low');
          s = new Array(n).fill(null);
          for (let i = o.n; i < n; i++) {
            let x = src[i - o.n];
            for (let j = i - o.n + 1; j < i; j++) x = o.k === 'hh' ? Math.max(x, src[j]) : Math.min(x, src[j]);
            s[i] = x;
          }
          break;
        }
        case 'adx': s = ind.dmi(col('high'), col('low'), close, o.n).adx; break;
        case 'atrpct': {
          const a = ind.atr(col('high'), col('low'), close, o.n);
          s = a.map(function (v, i) { return v == null || !(close[i] > 0) ? null : v / close[i] * 100; });
          break;
        }
        case 'slope': {
          const m = ind.sma(close, o.n);
          s = m.map(function (v, i) { return v == null || i < 20 || !(m[i - 20] > 0) ? null : (v / m[i - 20] - 1) * 100; });
          break;
        }
        case 'value': s = bars.map(function (b) { return b.close * bt.PRICE_UNIT * b.volume / 1e9; }); break;
        case 'valsma': {
          // GTGD trung bình n phiên TRƯỚC phiên i (tỷ đồng).
          const v = bars.map(function (b) { return b.close * bt.PRICE_UNIT * b.volume / 1e9; });
          s = new Array(n).fill(null);
          let sum = 0;
          for (let i = 0; i < n; i++) {
            if (i >= o.n) s[i] = sum / o.n;
            sum += v[i];
            if (i >= o.n) sum -= v[i - o.n];
          }
          break;
        }
        case 'rs': {
          // % tăng n phiên của mã trừ % tăng n phiên của VN-Index (khớp theo ngày; thiếu VN-Index → null).
          s = new Array(n).fill(null);
          const idx = ctx && ctx.index;
          if (!idx || !idx.length) break;
          const im = new Map();
          idx.forEach(function (b, k) { im.set(Math.floor((b.time + VN_OFFSET) / DAY), k); });
          for (let i = o.n; i < n; i++) {
            const a = im.get(Math.floor((bars[i].time + VN_OFFSET) / DAY)), b0 = im.get(Math.floor((bars[i - o.n].time + VN_OFFSET) / DAY));
            if (a == null || b0 == null || !(bars[i - o.n].close > 0) || !(idx[b0].close > 0)) continue;
            s[i] = (bars[i].close / bars[i - o.n].close - idx[a].close / idx[b0].close) * 100;
          }
          break;
        }
        case 'const': s = new Array(n).fill(o.v); break;
        default: throw new QuantError('Toán hạng không hợp lệ.');
      }
      cache[key] = s;
    }
    if (o.m) return s.map(function (v) { return v == null ? null : v * o.m; });
    return s;
  }

  // Tín hiệu của chiến lược có sẵn (tham số mặc định) dưới dạng chuỗi true/false theo `when`.
  function strategySeries(c, bars, cache, ctx) {
    const key = 's:' + c.s;
    let sig = cache[key];
    if (!sig) {
      const st = bt.STRATEGIES[c.s];
      sig = cache[key] = st.signals(bars, bt.defaultParams(c.s), { index: ctx && ctx.index });
    }
    const n = bars.length;
    const out = new Array(n).fill(false);
    let holding = false;
    for (let i = 0; i < n; i++) {
      const en = !!sig.entry[i], ex = !!sig.exit[i];
      if (c.when === 'buy') out[i] = en && !ex;
      else if (c.when === 'sell') out[i] = ex;
      else {
        if (ex) holding = false;
        else if (en) holding = true;
        out[i] = holding;
      }
    }
    return out;
  }

  function evalSide(side, bars, cache, ctx) {
    const n = bars.length;
    const parts = side.conds.map(function (c) {
      if (c.s != null) return strategySeries(c, bars, cache, ctx);
      const a = operandSeries(c.a, bars, cache, ctx), b = operandSeries(c.b, bars, cache, ctx);
      const out = new Array(n).fill(false);
      for (let i = 0; i < n; i++) {
        const a1 = a[i], b1 = b[i];
        if (a1 == null || b1 == null || isNaN(a1) || isNaN(b1)) continue;
        if (c.op === 'gt') out[i] = a1 > b1;
        else if (c.op === 'lt') out[i] = a1 < b1;
        else if (i > 0) {
          const a0 = a[i - 1], b0 = b[i - 1];
          if (a0 == null || b0 == null) continue;
          out[i] = c.op === 'xup' ? a0 <= b0 && a1 > b1 : a0 >= b0 && a1 < b1;
        }
      }
      return out;
    });
    const res = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      res[i] = side.join === 'or' ? parts.some(function (p) { return p[i]; }) : parts.every(function (p) { return p[i]; });
    }
    return res;
  }

  // Tín hiệu { entry, exit } của bộ quy tắc trên nến. ctx.index = nến VN-Index (cho chiến lược có sẵn cần VN-Index).
  function ruleSignals(rules, bars, ctx) {
    const cache = {};
    return { entry: evalSide(rules.entry, bars, cache, ctx), exit: evalSide(rules.exit, bars, cache, ctx) };
  }

  // Quy tắc có dùng chiến lược cần VN-Index không.
  function rulesNeedIndex(rules) {
    return ['entry', 'exit'].some(function (side) {
      return rules[side].conds.some(function (c) {
        if (c.s == null) return [c.a, c.b].some(function (o) { return o && OPERANDS[o.k] && OPERANDS[o.k].index; });
        return bt.STRATEGIES[c.s] && !!bt.STRATEGIES[c.s].needsIndex;
      });
    });
  }

  // ---------- Cảnh báo thang đo ----------
  // So hai toán hạng khác thang đo (giá với MACD, RSI với giá, khối lượng với giá…) thì điều kiện hầu như luôn đúng
  // hoặc luôn sai. Trả về danh sách câu cảnh báo (tiếng Việt) cho các điều kiện như vậy.
  const SCALE = {
    close: 'price', open: 'price', high: 'price', low: 'price', sma: 'price', ema: 'price', hh: 'price', ll: 'price',
    bbu: 'price', bbl: 'price', volume: 'volume', volsma: 'volume', rsi: 'rsi', roc: 'pct', atr: 'range',
    macd: 'macd', macdsig: 'macd', macdhist: 'macd', adx: 'rsi', atrpct: 'pct', value: 'value', valsma: 'value', rs: 'pct',
  };
  const SCALE_HINT = {
    macd: 'MACD dao động quanh 0: muốn MACD dương thì so với Số cố định 0, muốn MACD cắt lên thì so với Đường tín hiệu MACD.',
    rsi: 'RSI nằm trong khoảng 0–100: thường so với Số cố định như 30 hoặc 70.',
    pct: 'ROC là phần trăm thay đổi giá: thường so với Số cố định như 0 hoặc 5.',
    volume: 'Khối lượng chỉ nên so với khối lượng, ví dụ 1,5 × KL TB 20 phiên trước.',
    range: 'ATR là biên độ giá: so với ATR khác hoặc Số cố định.',
    value: 'GTGD tính theo tỷ đồng: so với GTGD TB hoặc Số cố định như 10.',
  };
  function scaleWarnings(rules) {
    const out = [];
    ['entry', 'exit'].forEach(function (side) {
      ((rules && rules[side] && rules[side].conds) || []).forEach(function (c) {
        if (c.s != null || !c.a || !c.b) return;
        const x = SCALE[c.a.k], y = SCALE[c.b.k];
        if (!x || !y || x === y) return;
        const odd = x === 'price' ? y : x;
        out.push('Điều kiện ' + (side === 'entry' ? 'mua' : 'bán') + ' "' + operandLabel(c.a) + ' ' + OPS[c.op] + ' ' + operandLabel(c.b) +
          '" so hai đại lượng khác thang đo nên hầu như luôn đúng hoặc luôn sai. ' + (SCALE_HINT[odd] || SCALE_HINT[x] || ''));
      });
    });
    return out;
  }

  // ---------- Mẫu chiến lược ----------
  // Mỗi mẫu = một chiến lược có sẵn trong VST.backtest (đẩy được sang Danh mục giả lập) + bộ quy tắc tương đương
  // để mở trong bộ ghép quy tắc và sửa tiếp.
  const P = function (k, n) { return n == null ? { k: k } : { k: k, n: n }; };
  const C = function (v) { return { k: 'const', v: v }; };
  const TEMPLATES = [
    {
      id: 'ma', name: 'Giao cắt MA', strategy: 'maCross', params: { fast: 20, slow: 50, type: 'sma' },
      desc: 'Mua khi SMA 20 cắt lên SMA 50, bán khi cắt xuống.',
      rules: { entry: { join: 'and', conds: [{ a: P('sma', 20), op: 'xup', b: P('sma', 50) }] },
        exit: { join: 'and', conds: [{ a: P('sma', 20), op: 'xdn', b: P('sma', 50) }] } },
    },
    {
      id: 'retest', name: 'Kiểm lại sau vượt đỉnh', strategy: 'retest', params: {},
      desc: 'Mã êm gần đỉnh 1 năm, vừa vượt đỉnh 20 phiên cách đây 1 đến 5 phiên và nay lùi lại chưa quá 6%. Cắt lỗ 7%, giữ tối đa 40 phiên.',
      rules: { entry: { join: 'and', conds: [{ s: 'retest', when: 'buy' }] }, exit: { join: 'and', conds: [{ s: 'retest', when: 'sell' }] } },
    },
    {
      id: 'calm', name: 'Mạnh mà êm', strategy: 'calmHigh', params: {},
      desc: 'Giá cách đỉnh 1 năm không quá 5%, dao động ngày dưới 2,5%, MA50 đi lên. Bán khi thủng MA50.',
      rules: { entry: { join: 'and', conds: [{ s: 'calmHigh', when: 'buy' }] }, exit: { join: 'and', conds: [{ s: 'calmHigh', when: 'sell' }] } },
    },
    {
      id: 'breakout', name: 'Bứt phá nền giá', strategy: 'breakout', params: { lookback: 20, volMult: 1.5, volPeriod: 20, exitLookback: 10 },
      desc: 'Mua khi giá đóng cửa vượt đỉnh 20 phiên trước kèm khối lượng lớn hơn 1,5 lần trung bình, bán khi thủng đáy 10 phiên.',
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('hh', 20) },
        { a: P('volume'), op: 'gt', b: { k: 'volsma', n: 20, m: 1.5 } }] },
      exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('ll', 10) }] } },
    },
    {
      id: 'rsi', name: 'RSI quá bán', strategy: 'rsi', params: { period: 14, buyBelow: 30, sellAbove: 70 },
      desc: 'Mua khi RSI 14 dưới 30 (quá bán), bán khi RSI trên 70.',
      rules: { entry: { join: 'and', conds: [{ a: P('rsi', 14), op: 'lt', b: C(30) }] },
        exit: { join: 'and', conds: [{ a: P('rsi', 14), op: 'gt', b: C(70) }] } },
    },
    {
      id: 'momentum', name: 'Động lượng', strategy: 'roc', params: { period: 60, threshold: 10 },
      desc: 'Mua khi giá tăng hơn 10% so với 60 phiên trước (ROC 60 cắt lên 10), bán khi ROC xuống dưới 0.',
      rules: { entry: { join: 'and', conds: [{ a: P('roc', 60), op: 'xup', b: C(10) }] },
        exit: { join: 'and', conds: [{ a: P('roc', 60), op: 'xdn', b: C(0) }] } },
    },
  ];

  // ---------- Thư viện chiến lược nổi tiếng ----------
  // Chiến lược đã được tác giả, quỹ hoặc nghiên cứu công bố, viết lại bằng bộ ghép quy tắc (kind 'rules') hoặc bằng
  // trọng số nhân tố (kind 'factor'). Không ghi kết quả họ quảng cáo; người dùng tự backtest trên dữ liệu Việt Nam.
  // Mỗi mục: { id, name, kind, author, source, rule, vn, rules?, stopLoss?, takeProfit?, weights?, topN? }.
  const VM = function (n, m) { return { k: 'volsma', n: n, m: m }; };
  const LIBRARY = [
    {
      id: 'trendcombo', kind: 'rules', name: 'Xu hướng có quản lý rủi ro (kết hợp)',
      author: 'Tổng hợp từ Richard Dennis (Turtle), Mebane Faber, Andreas Clenow',
      source: 'Kết hợp các yếu tố được nhiều nghiên cứu ghi nhận: theo xu hướng dài hạn, lọc thị trường chung, chia vốn theo ATR và cắt lỗ theo ATR.',
      rule: 'Mua khi giá vượt đỉnh 50 phiên trước và SMA 50 trên SMA 200. Bán khi giá đóng cửa thủng đáy 20 phiên trước, hoặc thủng giá vốn − 3 ATR. ' +
        'Chỉ mua khi VN-Index trên MA100, bán hết khi VN-Index xuống dưới. Mỗi lệnh rủi ro 1% vốn trên 2 ATR.',
      vn: 'Không phải công thức chắc thắng: mục tiêu là ít lệnh hơn (phí, thuế, T+2 ăn ít hơn), tránh phần lớn các đợt thị trường giảm sâu ' +
        'và giới hạn thua lỗ mỗi lệnh. Đổi lại thường bỏ lỡ đoạn đầu của nhịp hồi và có thể bị "rung" khi VN-Index đi ngang quanh MA100. ' +
        'Nên chạy trên rổ thanh khoản (VN30 hoặc HOSE với GTGD tối thiểu) và xem ô Đánh giá lợi thế, khung Kiểm chứng trước khi dùng.',
      marketMa: 100, marketExit: true, sizing: 'vol', atrStop: 3,
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('hh', 50) }, { a: P('sma', 50), op: 'gt', b: P('sma', 200) }] },
        exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('ll', 20) }] } },
    },
    {
      id: 'turtle1', kind: 'rules', name: 'Turtle hệ thống 1',
      author: 'Richard Dennis và William Eckhardt',
      source: 'Nhóm "Turtle Traders" năm 1983. Quy tắc được Curtis Faith công bố trong sách "Way of the Turtle" (2007).',
      rule: 'Mua khi giá đóng cửa vượt đỉnh 20 phiên trước, bán khi giá đóng cửa thủng đáy 10 phiên trước.',
      vn: 'Bản gốc giao dịch hợp đồng tương lai, có bán khống, cắt lỗ ở 2 lần ATR, chia vốn theo ATR và bỏ qua tín hiệu ngay sau ' +
        'một lần thắng. Ở đây chỉ mua, chia vốn đều và không có các phần đó. Bản gốc vào lệnh khi giá chạm đỉnh trong phiên, ' +
        'ở đây xét giá đóng cửa và khớp ở giá mở cửa phiên sau.',
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('hh', 20) }] },
        exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('ll', 10) }] } },
    },
    {
      id: 'turtle2', kind: 'rules', name: 'Turtle hệ thống 2',
      author: 'Richard Dennis và William Eckhardt',
      source: 'Nhóm "Turtle Traders" năm 1983. Quy tắc được Curtis Faith công bố trong sách "Way of the Turtle" (2007).',
      rule: 'Mua khi giá đóng cửa vượt đỉnh 55 phiên trước, bán khi giá đóng cửa thủng đáy 20 phiên trước.',
      vn: 'Giống hệ thống 1: bản gốc có bán khống, cắt lỗ 2 lần ATR và chia vốn theo ATR, ở đây chỉ mua và chia vốn đều. ' +
        'Chu kỳ dài hơn nên ít lệnh hơn và giữ lâu hơn, phù hợp hơn với phí và T+2 ở Việt Nam.',
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('hh', 55) }] },
        exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('ll', 20) }] } },
    },
    {
      id: 'connors', kind: 'rules', name: 'RSI 2 phiên của Connors',
      author: 'Larry Connors và Cesar Alvarez',
      source: 'Sách "Short Term Trading Strategies That Work" (2008).',
      rule: 'Chỉ mua khi giá trên SMA 200. Mua khi RSI 2 phiên dưới 5, bán khi giá đóng cửa vượt SMA 5.',
      vn: 'Lệnh ở bản gốc thường giữ vài ngày. Ở Việt Nam T+2 nên sớm nhất bán được ở phiên thứ ba, và phí cộng thuế bán cao hơn ' +
        'thị trường Mỹ nhiều, nên lợi thế dễ bị phí ăn mất. Một số tài liệu khác của Connors dùng ngưỡng RSI dưới 10.',
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('sma', 200) }, { a: P('rsi', 2), op: 'lt', b: C(5) }] },
        exit: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('sma', 5) }] } },
    },
    {
      id: 'faber', kind: 'rules', name: 'Theo xu hướng 10 tháng của Faber',
      author: 'Mebane Faber (Cambria)',
      source: 'Bài nghiên cứu "A Quantitative Approach to Tactical Asset Allocation" (2007).',
      rule: 'Giữ khi giá trên đường trung bình 10 tháng, bán khi giá xuống dưới. Ở đây dùng SMA 200 phiên, khoảng 10 tháng.',
      vn: 'Bản gốc chỉ xét giá cuối tháng nên rất ít giao dịch. Bản theo ngày ở đây đổi trạng thái nhiều hơn khi giá dao động quanh ' +
        'SMA 200. Bản gốc áp cho chỉ số và các lớp tài sản, không phải từng cổ phiếu.',
      rules: { entry: { join: 'and', conds: [{ a: P('close'), op: 'gt', b: P('sma', 200) }] },
        exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('sma', 200) }] } },
    },
    {
      id: 'minervini', kind: 'rules', name: 'Trend Template của Minervini',
      author: 'Mark Minervini',
      source: 'Sách "Trade Like a Stock Market Wizard" (2013).',
      rule: 'Mua khi giá trên SMA 50, SMA 50 trên SMA 150, SMA 150 trên SMA 200, SMA 200 đang đi lên, giá cao hơn đáy 52 tuần ít nhất 30% và cách đỉnh ' +
        '52 tuần không quá 25%. Bán khi giá đóng cửa dưới SMA 50, cắt lỗ 8%.',
      vn: 'Sức mạnh giá tương đối (RS từ 70) làm gần đúng bằng "mạnh hơn VN-Index 120 phiên" dương; SMA 200 phải cao hơn 20 phiên ' +
        'trước. Minervini còn chờ nền giá co hẹp (VCP) rồi mới mua, ở đây mua ngay khi đủ điều kiện. Điều kiện bán ' +
        'dưới SMA 50 là cách đơn giản hóa.',
      stopLoss: 8, marketMa: 200,
      rules: { entry: { join: 'and', conds: [
        { a: P('close'), op: 'gt', b: P('sma', 50) },
        { a: P('sma', 50), op: 'gt', b: P('sma', 150) },
        { a: P('sma', 150), op: 'gt', b: P('sma', 200) },
        { a: P('close'), op: 'gt', b: { k: 'll', n: 252, m: 1.3 } },
        { a: P('close'), op: 'gt', b: { k: 'hh', n: 252, m: 0.75 } },
        { a: P('slope', 200), op: 'gt', b: C(0) },
        { a: P('rs', 120), op: 'gt', b: C(0) }] },
      exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('sma', 50) }] } },
    },
    {
      id: 'oneil', kind: 'rules', name: 'Phá nền kiểu CAN SLIM (phần kỹ thuật)',
      author: 'William O\'Neil',
      source: 'Sách "How to Make Money in Stocks" (1988).',
      rule: 'Mua khi giá vượt đỉnh 50 phiên trước, khối lượng cao hơn trung bình 50 phiên ít nhất 40%, giá trên SMA 200 và mạnh hơn VN-Index 120 phiên. ' +
        'Cắt lỗ 8%, chốt lời 25%, hoặc bán khi giá đóng cửa dưới SMA 50.',
      vn: 'Chưa có phần cơ bản C, A, N, S, I (tăng trưởng lợi nhuận quý và năm, sản phẩm mới, cung cầu cổ phiếu, tổ chức mua vào) ' +
        'vì web chưa có lịch sử báo cáo tài chính. Phần M (xu hướng chung của thị trường) làm gần đúng bằng bộ lọc "chỉ mua khi ' +
        'VN-Index trên MA50". "Đỉnh 50 phiên" là cách đơn giản hóa điểm mua của nền giá.',
      stopLoss: 8, takeProfit: 25, marketMa: 50,
      rules: { entry: { join: 'and', conds: [
        { a: P('close'), op: 'gt', b: P('hh', 50) },
        { a: P('volume'), op: 'gt', b: VM(50, 1.4) },
        { a: P('close'), op: 'gt', b: P('sma', 200) },
        { a: P('rs', 120), op: 'gt', b: C(0) }] },
      exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('sma', 50) }] } },
    },
    {
      id: 'weinstein', kind: 'rules', name: 'Giai đoạn 2 của Weinstein',
      author: 'Stan Weinstein',
      source: 'Sách "Secrets for Profiting in Bull and Bear Markets" (1988).',
      rule: 'Mua khi giá trên SMA 150 phiên (khoảng 30 tuần), SMA 150 không đi xuống, giá vượt đỉnh 50 phiên trước kèm khối lượng gấp 2 lần trung bình 20 phiên. ' +
        'Bán khi giá đóng cửa dưới SMA 150.',
      vn: 'Bản gốc dùng đồ thị tuần, giá vượt vùng kháng cự của nền. Ở đây đổi sang đồ thị ngày ' +
        'và dùng "đỉnh 50 phiên" thay cho vùng nền.',
      rules: { entry: { join: 'and', conds: [
        { a: P('close'), op: 'gt', b: P('sma', 150) },
        { a: P('slope', 150), op: 'gt', b: C(0) },
        { a: P('close'), op: 'gt', b: P('hh', 50) },
        { a: P('volume'), op: 'gt', b: VM(20, 2) }] },
      exit: { join: 'and', conds: [{ a: P('close'), op: 'lt', b: P('sma', 150) }] } },
    },
    {
      id: 'antonacci', kind: 'rules', name: 'Động lượng tuyệt đối (Dual Momentum)',
      author: 'Gary Antonacci',
      source: 'Sách "Dual Momentum Investing" (2014).',
      rule: 'Giữ khi lợi nhuận 12 tháng (252 phiên) cao hơn mốc lãi suất phi rủi ro, ở đây đặt 5%. Bán khi xuống dưới mốc này.',
      vn: 'Bản gốc so sánh chỉ số Mỹ, chỉ số quốc tế và trái phiếu (động lượng tương đối) rồi mới so với lãi tín phiếu, và chỉ xét ' +
        'cuối tháng. Ở đây chỉ có phần tuyệt đối cho từng mã. Phần tương đối gần với mẫu "Động lượng 12-1 tháng". Mốc 5% là giả định, ' +
        'bạn chỉnh theo lãi tiết kiệm hiện tại.',
      rules: { entry: { join: 'and', conds: [{ a: P('roc', 252), op: 'gt', b: C(5) }] },
        exit: { join: 'and', conds: [{ a: P('roc', 252), op: 'lt', b: C(5) }] } },
    },
    {
      id: 'appel', kind: 'rules', name: 'Giao cắt MACD của Appel',
      author: 'Gerald Appel',
      source: 'Tạo ra cuối thập niên 1970, trình bày trong sách "Technical Analysis: Power Tools for Active Investors" (2005).',
      rule: 'Mua khi đường MACD (12, 26) cắt lên đường tín hiệu (9), bán khi cắt xuống.',
      vn: 'Đây là bản giao cắt đơn giản nhất. Appel thường kết hợp thêm bộ lọc xu hướng và đồ thị tuần, nên bản này nhiễu nhiều khi ' +
        'thị trường đi ngang. Có thể thêm điều kiện giá trên SMA 200 để lọc.',
      rules: { entry: { join: 'and', conds: [{ a: P('macd'), op: 'xup', b: P('macdsig') }] },
        exit: { join: 'and', conds: [{ a: P('macd'), op: 'xdn', b: P('macdsig') }] } },
    },
    {
      id: 'jt', kind: 'factor', name: 'Động lượng 12-1 tháng',
      author: 'Narasimhan Jegadeesh và Sheridan Titman, sau này AQR',
      source: 'Bài "Returns to Buying Winners and Selling Losers" (Journal of Finance, 1993). AQR dùng lại trong "Value and ' +
        'Momentum Everywhere" (2013).',
      rule: 'Mỗi tháng mua nhóm mã có lợi nhuận 12 tháng cao nhất, bỏ tháng gần nhất.',
      vn: 'Nghiên cứu gốc mua nhóm 10% tốt nhất và bán khống nhóm 10% kém nhất, ở đây chỉ mua top N vì không bán khống được. ' +
        'Rổ VN30 ít mã nên top 10 là một phần ba rổ, khác nhiều so với nhóm 10% của nghiên cứu.',
      weights: { momentum: 100 }, topN: 10,
    },
    {
      id: 'momregime', kind: 'factor', name: 'Động lượng có lọc thị trường',
      author: 'Gary Antonacci; Andreas Clenow',
      source: 'Ý tưởng "chỉ nắm cổ phiếu khi thị trường chung đang tăng" trong "Dual Momentum Investing" (2014) và "Stocks on the Move" (2015).',
      rule: 'Mỗi tháng mua nhóm mã có động lượng 12-1 tháng và xu hướng mượt tốt nhất, chỉ giữ mã có động lượng dương; khi VN-Index dưới SMA 200 thì bán hết và giữ tiền.',
      vn: 'Kết hợp 50% động lượng 12-1 tháng với 50% xu hướng mượt để bớt chọn mã tăng dựng đứng rồi gãy. Bộ lọc thị trường giúp tránh ' +
        'phần lớn các đợt giảm sâu (2018, 2022) nhưng sẽ vào lại chậm sau đáy và có thể bị "rung" nhiều lần khi VN-Index đi ngang quanh SMA 200.',
      weights: { momentum: 50, trend: 50 }, topN: 10, marketMa: 200, marketExit: true, absMomentum: true,
    },
    {
      id: 'clenow', kind: 'factor', name: 'Stocks on the Move của Clenow',
      author: 'Andreas Clenow',
      source: 'Sách "Stocks on the Move" (2015).',
      rule: 'Xếp hạng theo độ dốc hồi quy log giá 90 phiên (quy ra năm) nhân R², mua nhóm đứng đầu.',
      vn: 'Bản gốc đổi danh mục hằng tuần, chỉ mua mới khi chỉ số trên SMA 200, loại mã dưới SMA 100 hoặc có phiên nhảy giá quá 15%, ' +
        'và chia vốn theo ATR. Ở đây đổi hằng tuần, chia vốn đều; đã bật sẵn bộ lọc "chỉ mua mới khi VN-Index trên MA200", ' +
        'loại mã dưới SMA 100 và mã có phiên thay đổi quá 15% trong 90 phiên. Chưa chia vốn theo ATR.',
      weights: { trend: 100 }, topN: 10, marketMa: 200, rebalance: 'week', stockFilter: 'magap',
    },
    {
      id: 'lowvol', kind: 'factor', name: 'Cổ phiếu biến động thấp',
      author: 'David Blitz và Pim van Vliet (Robeco)',
      source: 'Bài "The Volatility Effect: Lower Risk without Lower Return" (2007).',
      rule: 'Mỗi tháng mua nhóm mã có độ biến động thấp nhất.',
      vn: 'Bài gốc đo biến động 3 năm theo tuần và đổi danh mục theo quý, ở đây đo 60 phiên theo ngày và đổi hằng tháng. ' +
        'Mã ít giao dịch có thể trông ít biến động vì giá đứng yên, nên giữ ngưỡng giá trị giao dịch tối thiểu.',
      weights: { lowvol: 100 }, topN: 10,
    },
    {
      id: 'near52', kind: 'factor', name: 'Gần đỉnh 1 năm',
      author: 'Thomas George và Chuan-Yang Hwang',
      source: 'Bài "The 52-Week High and Momentum Investing" (Journal of Finance, 2004).',
      rule: 'Mỗi tháng mua nhóm mã có giá gần đỉnh 52 tuần nhất.',
      vn: 'Bài gốc mua nhóm 30% gần đỉnh nhất, bán khống nhóm 30% xa đỉnh nhất và giữ 6 tháng. Ở đây chỉ mua top N, đổi hằng tháng.',
      weights: { near52: 100 }, topN: 10,
    },
    {
      id: 'calmhigh', kind: 'factor', name: 'Mạnh mà êm',
      author: 'Web ThảoChi Stock, đo trên giá thật 2014 đến 2026',
      source: 'Kết hợp gần đỉnh 52 tuần (George và Hwang), biến động thấp (Blitz và van Vliet) và đảo chiều ngắn hạn (Jegadeesh 1990).',
      rule: 'Mỗi tháng mua nhóm mã có điểm Mạnh mà êm cao nhất, cùng điểm số với tab Hôm nay.',
      vn: 'Điểm và trọng số được chọn trên giai đoạn 2014 đến 2021 rồi kiểm lại trên 2022 đến 2026, nên phần từ 2022 đáng tin hơn. ' +
        'Chỉ dùng được cho chứng khoán Việt Nam.',
      weights: { edge: 100 }, topN: 10,
    },
    {
      id: 'valmom', kind: 'factor', name: 'Giá trị kết hợp động lượng',
      author: 'Clifford Asness, Tobias Moskowitz và Lasse Pedersen (AQR)',
      source: 'Bài "Value and Momentum Everywhere" (Journal of Finance, 2013).',
      rule: 'Kết hợp 50% giá trị và 50% động lượng 12-1 tháng.',
      vn: 'Bài gốc đo giá trị bằng giá trị sổ sách trên giá (B/P). Web chưa có P/B cho cả rổ nên dùng tạm tỷ suất cổ tức, và chỉ có ' +
        'số liệu hiện tại. Vì vậy backtest chỉ chạy phần động lượng, phần giá trị chỉ dùng cho bảng top hôm nay.',
      weights: { momentum: 50, value: 50 }, topN: 10,
    },
    {
      id: 'greenblatt', kind: 'factor', name: 'Magic Formula của Greenblatt',
      author: 'Joel Greenblatt',
      source: 'Sách "The Little Book That Beats the Market" (2005).',
      rule: 'Xếp hạng theo tỷ suất EBIT/EV (rẻ) và tỷ suất sinh lời trên vốn (tốt), mua 20 đến 30 mã đứng đầu, giữ 1 năm.',
      vn: 'Web chưa có EBIT/EV nên phần "rẻ" dùng tạm tỷ suất cổ tức, phần "tốt" dùng ROIC quý gần nhất. Không có lịch sử báo cáo ' +
        'tài chính nên chỉ xếp hạng được danh mục hôm nay, chưa backtest được. Bản gốc loại ngân hàng, bảo hiểm và công ty tiện ích.',
      weights: { roic: 50, value: 50 }, topN: 10,
    },
    {
      id: 'dogs', kind: 'factor', name: 'Cổ tức cao (Dogs of the Dow)',
      author: 'Michael O\'Higgins',
      source: 'Sách "Beating the Dow" (1991).',
      rule: 'Đầu năm mua 10 mã có tỷ suất cổ tức cao nhất trong rổ 30 mã lớn, chia đều vốn, giữ 1 năm.',
      vn: 'Áp sang VN30 thay cho Dow 30. Chỉ có tỷ suất cổ tức hiện tại nên chưa backtest được, chỉ xếp hạng hôm nay. Nhiều công ty ' +
        'Việt Nam trả cổ tức bằng cổ phiếu, phần này có thể không nằm trong tỷ suất cổ tức.',
      weights: { value: 100 }, topN: 10,
    },
  ];

  // Trọng số có nhân tố lịch sử (backtest được) hay không.
  function hasHistoryWeight(weights) {
    return HISTORY_FACTORS.some(function (k) { return Number(weights && weights[k]) > 0; });
  }

  // Chiến lược đã chuẩn hóa → hàm tín hiệu (bars, ctx) → { entry, exit } và số phiên khởi động.
  // def: { mode: 'preset', strategy, params } | { mode: 'rules', rules }.
  function signalFn(def) {
    if (def.mode === 'rules') {
      const rules = cleanRules(def.rules);
      return {
        fn: function (bars, ctx) { return ruleSignals(rules, bars, ctx); },
        lookback: rulesLookback(rules),
        needsIndex: rulesNeedIndex(rules),
      };
    }
    const st = bt.STRATEGIES[def.strategy];
    if (!st) throw new QuantError('Chiến lược không hợp lệ.');
    if (st.derivativeOnly || st.intraday) throw new QuantError('Chiến lược "' + st.no + '. ' + st.name + '" chỉ dùng cho phái sinh, không chạy được trên rổ cổ phiếu.');
    const params = Object.assign(bt.defaultParams(def.strategy), def.params || {});
    const bad = st.validate && st.validate(params);
    if (bad) throw new QuantError(bad);
    return {
      fn: function (bars, ctx) { return st.signals(bars, params, { index: ctx && ctx.index }); },
      lookback: st.lookback(params),
      needsIndex: !!st.needsIndex,
    };
  }

  // ---------- Tiện ích ----------

  function vnYear(t) { return new Date((t + VN_OFFSET) * 1000).getUTCFullYear(); }
  function vnMonth(t) { const d = new Date((t + VN_OFFSET) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  // Kỳ đổi danh mục: 'week' (tuần bắt đầu thứ Hai, giờ VN), 'month', 'quarter'.
  const REBALANCE = ['week', 'month', 'quarter'];
  function periodKey(t, freq) {
    if (freq === 'week') return Math.floor((Math.floor((t + VN_OFFSET) / DAY) + 3) / 7);
    const m = vnMonth(t);
    return freq === 'quarter' ? Math.floor(m / 3) : m;
  }

  // Lịch giao dịch: hợp các ngày có nến trong [start, end], tăng dần.
  function calendar(barsBySym, symbols, start, end) {
    const set = new Set();
    symbols.forEach(function (s) {
      (barsBySym[s] || []).forEach(function (b) { if (b.time >= start && (end == null || b.time <= end)) set.add(b.time); });
    });
    return Array.from(set).sort(function (a, b) { return a - b; });
  }

  function indexMap(bars) {
    const m = new Map();
    bars.forEach(function (b, i) { m.set(b.time, i); });
    return m;
  }

  // Giá trị giao dịch trung bình (đồng) của n phiên kết thúc ở phiên i.
  function avgValue(bars, i, n) {
    if (i < 0) return 0;
    let s = 0, c = 0;
    for (let j = Math.max(0, i - n + 1); j <= i; j++) { s += bars[j].close * bt.PRICE_UNIT * bars[j].volume; c++; }
    return c ? s / c : 0;
  }

  // Mốc "mua đều cả rổ": mỗi phiên chia đều vốn cho mọi mã đủ điều kiện (có nến phiên trước và phiên này, GTGD TB 20 phiên
  // tính đến phiên trước ≥ minValue), lợi nhuận phiên = trung bình lợi nhuận giá đóng cửa các mã đó (mỗi mã kẹp ±40% để bỏ
  // bước nhảy dữ liệu). Chưa trừ phí — mốc này hơi dễ hơn thực tế, nên chiến lược thua mốc là dấu hiệu rõ.
  // opts: { capital, start, end?, minValue }. Trả [{ time, value }] hoặc null khi thiếu dữ liệu.
  function equalWeight(data, opts) {
    const syms = (data.symbols || []).filter(function (s) { return Array.isArray(data.bars[s]) && data.bars[s].length > 1; });
    if (!syms.length) return null;
    const days = calendar(data.bars, syms, opts.start, opts.end);
    if (days.length < 2) return null;
    const minValue = opts.minValue > 0 ? opts.minValue : 0;
    const maps = syms.map(function (s) { return indexMap(data.bars[s]); });
    let value = +opts.capital || 1;
    const out = [{ time: days[0], value: value }];
    for (let d = 1; d < days.length; d++) {
      let sum = 0, n = 0;
      for (let k = 0; k < syms.length; k++) {
        const b = data.bars[syms[k]], i = maps[k].get(days[d]);
        if (i == null || i < 1 || b[i - 1].time < days[d - 1] - 10 * 86400) continue;
        if (minValue && avgValue(b, i - 1, 20) < minValue) continue;
        const p0 = b[i - 1].close, p1 = b[i].close;
        if (!(p0 > 0) || !(p1 > 0)) continue;
        sum += Math.max(-0.4, Math.min(0.4, p1 / p0 - 1)); n++;
      }
      if (n) value *= 1 + sum / n;
      out.push({ time: days[d], value: value });
    }
    return out;
  }

  function drawdownSeries(equity) {
    let peak = -Infinity;
    return equity.map(function (e) {
      if (e.value > peak) peak = e.value;
      return { time: e.time, value: peak > 0 ? -(peak - e.value) / peak : 0 };
    });
  }

  // Lợi nhuận từng năm (giờ VN) của một đường vốn: [{ year, ret }]. Năm đầu tính từ giá trị đầu tiên.
  function yearlyReturns(equity) {
    const out = [];
    if (!equity || equity.length < 2) return out;
    let base = equity[0].value, year = vnYear(equity[0].time), last = base;
    equity.forEach(function (e) {
      const y = vnYear(e.time);
      if (y !== year) {
        out.push({ year: year, ret: base > 0 ? last / base - 1 : null });
        base = last;
        year = y;
      }
      last = e.value;
    });
    out.push({ year: year, ret: base > 0 ? last / base - 1 : null });
    return out;
  }

  // ---------- Khớp lệnh sát thực tế ----------
  // Giá trần / sàn ước tính của phiên i: giá đóng cửa phiên trước × (1 ± biên độ). Giá đã điều chỉnh nên không đúng bước giá,
  // dùng sai số 0,5% để coi là "ở trần" / "ở sàn".
  // band = số, hoặc { cut (giây), before, after } cho mã đổi sàn (VST.exchanges.band: 299 mã HNX 10% thành HOSE 7% từ 28/12/2026).
  const LIMIT_TOL = 0.005;
  function bandAt(band, time) { return band && typeof band === 'object' ? (time >= band.cut ? band.after : band.before) : band; }
  function atCeiling(bars, i, band) {
    band = bandAt(band, bars[i].time);
    if (!(band > 0) || i < 1 || !(bars[i - 1].close > 0)) return false;
    return bars[i].open >= bars[i - 1].close * (1 + band) * (1 - LIMIT_TOL);
  }
  function atFloor(bars, i, band) {
    band = bandAt(band, bars[i].time);
    if (!(band > 0) || i < 1 || !(bars[i - 1].close > 0)) return false;
    return bars[i].open <= bars[i - 1].close * (1 - band) * (1 + LIMIT_TOL);
  }
  // Mở cửa ở sàn và cả phiên không thoát sàn (đóng cửa vẫn ở sàn hoặc cao = thấp): bán không khớp, chờ phiên sau.
  function floorLocked(bars, i, band) {
    band = bandAt(band, bars[i].time);
    if (!atFloor(bars, i, band)) return false;
    const b = bars[i];
    return b.high - b.low <= b.open * 1e-6 || b.close <= bars[i - 1].close * (1 - band) * (1 + LIMIT_TOL);
  }

  // Trạng thái chỉ số so với SMA n phiên theo từng ngày: Map(time → true khi giá đóng cửa trên SMA). n = 0 → null.
  function marketTrend(bars, n) {
    if (!(n > 0) || !Array.isArray(bars) || bars.length < n) return null;
    const sma = ind.sma(bars.map(function (b) { return b.close; }), n);
    const m = new Map();
    bars.forEach(function (b, i) { if (sma[i] != null) m.set(b.time, b.close > sma[i]); });
    return m;
  }
  // Trạng thái chỉ số ở phiên t (dùng phiên gần nhất trước đó nếu chỉ số không có nến đúng ngày). Chưa đủ dữ liệu → true.
  function trendAt(trend, times, t) {
    if (!trend) return true;
    if (trend.has(t)) return trend.get(t);
    let lo = 0, hi = times.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans >= 0 && trend.has(times[ans]) ? trend.get(times[ans]) : true;
  }

  // ---------- Backtest cả danh mục theo tín hiệu ----------
  // data: { symbols, bars: { mã: nến (gồm lịch sử trước start) }, index?: nến VN-Index (cho chiến lược cần VN-Index),
  //   market?: nến chỉ số dùng cho bộ lọc thị trường (mặc định = index) }
  // opts: { def (chiến lược), capital, costs, start, end?, maxPositions, positionPct (0..1 vốn hiện tại mỗi vị thế),
  //   stopLoss, takeProfit, trailStop (tỷ lệ), minValue (GTGD TB 20 phiên tối thiểu, đồng), rankBy: 'momentum' | 'liquidity',
  //   slippage (tỷ lệ trượt giá mỗi chiều), maxParticipation (lệnh mua tối đa tỷ lệ này × GTGD TB 20 phiên trước đó),
  //   bands: { mã: biên độ } (bỏ = không xét trần / sàn), settleAfternoon (T+2 về chiều: bán ở phiên sớm nhất khớp giá đóng cửa),
  //   marketMa (chỉ mua mới khi chỉ số trên SMA n phiên), marketExit (chỉ số dưới SMA thì bán hết),
  //   sizing: 'equal' | 'vol' (theo biến động: mỗi lệnh rủi ro riskPct vốn trên 2 × ATR 20 phiên, tối đa positionPct),
  //   riskPct (mặc định 0,01), atrStop (cắt lỗ khi giá đóng cửa < giá vốn − atrStop × ATR 20 lúc mua; 0 = tắt),
  //   inParts (chia mỗi lệnh mua thành 1–4 phần bằng nhau; mặc định 1), inStep (tỷ lệ: mua phần kế khi giá đóng cửa tăng (> 0) hoặc
  //     giảm (< 0) từng ấy so với lần mua trước), outAt (tỷ lệ lãi để bán bớt; 0 = tắt), outPct (phần bán mỗi lần, tính trên tổng đã mua),
  //     outTimes (1–3 lần, lần k khi lãi k × outAt), outEven (đã bán bớt mà giá đóng cửa về giá vốn thì bán hết) }
  // Mua nhiều lần: giá vốn bình quân; mỗi lần mua tính T+2 riêng, bán hết mà có phần chưa về thì phần đó bán ở phiên sau.
  // Một vị thế (từ lần mua đầu đến lần bán cuối) là một giao dịch; fills = từng lần khớp { t, side, px, shares, reason? }.
  // Quy tắc: tín hiệu theo giá đóng cửa phiên i, khớp ở giá mở cửa phiên kế tiếp của chính mã đó, lô 100, phí, thuế, T+2;
  // cắt lỗ/chốt lời theo giá đóng cửa. Mở cửa ở trần thì không mua được (bỏ tín hiệu), sàn trắng bên mua thì chưa bán được.
  // Vốn dùng chung: mỗi lệnh mua tối đa positionPct × giá trị danh mục phiên trước, tối đa maxPositions mã cùng lúc;
  // nhiều mã có tín hiệu cùng ngày thì ưu tiên theo rankBy.
  function portfolio(data, opts) {
    const costs = Object.assign({}, bt.DEFAULT_COSTS, opts.costs || {});
    const capital = +opts.capital;
    if (!(capital > 0)) throw new QuantError('Vốn ban đầu phải lớn hơn 0.');
    const maxPos = Math.max(1, Math.floor(opts.maxPositions || 1));
    const pct = Math.min(1, Math.max(0.01, opts.positionPct || 1 / maxPos));
    const sl = opts.stopLoss > 0 ? opts.stopLoss : 0;
    const tp = opts.takeProfit > 0 ? opts.takeProfit : 0;
    const trail = opts.trailStop > 0 ? opts.trailStop : 0;
    const minValue = opts.minValue > 0 ? opts.minValue : 0;
    const slip = opts.slippage > 0 ? Math.min(0.05, opts.slippage) : 0;
    const part = opts.maxParticipation > 0 ? opts.maxParticipation : 0;
    const bands = opts.bands || null;
    const afternoon = !!opts.settleAfternoon && costs.settleDays > 0;
    const sf = opts.signals ? null : signalFn(opts.def);
    const mkBars = data.market || data.index || null;
    const trend = marketTrend(mkBars, opts.marketMa);
    const trendTimes = trend ? mkBars.map(function (b) { return b.time; }) : null;
    const mExit = !!(trend && opts.marketExit);
    const volSize = opts.sizing === 'vol';
    const riskPct = opts.riskPct > 0 ? opts.riskPct : 0.01;
    const atrK = opts.atrStop > 0 ? opts.atrStop : 0;
    const needAtr = volSize || atrK > 0;
    const inParts = opts.inStep ? Math.max(1, Math.min(4, Math.floor(opts.inParts || 1))) : 1, inStep = +opts.inStep || 0;
    const outAt = opts.outAt > 0 ? opts.outAt : 0, outPct = Math.min(0.9, Math.max(0.1, opts.outPct || 0.5));
    const outTimes = Math.max(1, Math.min(3, Math.floor(opts.outTimes || 1))), lot = costs.lotSize || 1;

    const syms = data.symbols.filter(function (s) { return Array.isArray(data.bars[s]) && data.bars[s].length > 1; });
    if (!syms.length) throw new QuantError('Không có mã nào đủ dữ liệu để chạy.');
    const info = {};
    syms.forEach(function (s) {
      const bars = data.bars[s];
      let sig = opts.signals ? opts.signals[s] : sf.fn(bars, { index: data.index });
      if (data.scores) sig = byScore(sig, data.scores[s], data.prios && data.prios[s]);
      const closes = bars.map(function (b) { return b.close; });
      info[s] = { bars: bars, map: indexMap(bars), sig: sig, roc: ind.roc(closes, 20), band: bands ? bands[s] || 0 : 0,
        atr: needAtr ? ind.atr(bars.map(function (b) { return b.high; }), bars.map(function (b) { return b.low; }), closes, 20) : null };
    });
    const days = calendar(data.bars, syms, opts.start, opts.end);
    if (days.length < 2) throw new QuantError('Khoảng thời gian đã chọn không có đủ phiên giao dịch.');

    let cash = capital;
    // mã → { index, price (bình quân), shares (đang có), bought, cost (tổng tiền mua), got (đã thu về), deposit, side: 1, exitReason, peak, lots, fills }
    const pos = {};
    let pendAdd = [], pendPart = {}; // mua thêm phần kế; mã → số cổ phiếu bán bớt
    let pendBuy = [];          // [mã] theo thứ tự ưu tiên
    let pendSell = {};         // mã → lý do
    const last = {};           // mã → giá đóng cửa gần nhất
    const trades = [];
    const equity = [];
    const stats = { ceiling: 0, floor: 0, liquidity: 0, market: 0, fees: 0, slippage: 0, exposure: 0 };
    let prevEquity = capital;

    const priority = function (s, i) {
      const x = info[s];
      if (opts.rankBy === 'liquidity') return avgValue(x.bars, i, 20);
      if (opts.rankBy === 'prio' && data.prioRank) { const v = data.prioRank[s] ? data.prioRank[s][i] : NaN; return isNaN(v) ? -Infinity : v; }
      const r = x.roc[i];
      return r == null ? -Infinity : r;
    };

    for (let d = 0; d < days.length; d++) {
      const t = days[d];

      // 1) Khớp lệnh ở giá mở cửa: bán trước, rồi mua.
      // Bán tối đa want cổ phiếu đã về, lô cũ trước. T+2 về tài khoản buổi chiều: phiên sớm nhất chỉ bán được ở phiên chiều → lấy giá đóng cửa.
      const sellLots = function (s, i, want, reason) {
        const x = info[s], p = pos[s], bar = x.bars[i];
        let sold = 0;
        p.lots.forEach(function (l) {
          if (want <= 0 || !bt.canSell(l.index, i, costs.settleDays)) return;
          const n = Math.min(want, l.shares);
          const raw = afternoon && i - l.index <= costs.settleDays ? bar.close : bar.open;
          const px = raw * (1 - slip);
          const dep = p.deposit * n / p.shares;
          const sp = bt.sellProceeds(px, n, costs, { shares: n, price: p.price, deposit: dep, side: 1 });
          stats.fees += sp.fee + sp.tax;
          stats.slippage += (raw - px) * n * costs.unit;
          cash += sp.net;
          p.got += sp.net;
          p.outValue += px * n;
          p.deposit -= dep;
          p.shares = n === p.shares ? 0 : +(p.shares - n).toFixed(6);
          l.shares = +(l.shares - n).toFixed(6);
          want = +(want - n).toFixed(6);
          sold += n;
          const f = p.fills[p.fills.length - 1];
          if (f.side === 'sell' && f.t === bar.time && f.px === px) f.shares += n;
          else p.fills.push({ t: bar.time, side: 'sell', px: px, shares: n, reason: reason });
        });
        p.lots = p.lots.filter(function (l) { return l.shares > 0; });
        return sold;
      };
      Object.keys(pendSell).forEach(function (s) {
        const x = info[s], i = x.map.get(t), p = pos[s];
        if (i == null || !p) return; // mã không giao dịch hôm nay: chờ phiên sau
        if (floorLocked(x.bars, i, x.band)) { stats.floor++; return; } // sàn trắng bên mua: chờ phiên sau
        sellLots(s, i, p.shares, pendSell[s]);
        if (p.shares > 0) return; // phần mua thêm chưa về: bán tiếp phiên sau
        const bar = x.bars[i];
        trades.push({
          symbol: s, entryIndex: p.index, entryTime: x.bars[p.index].time, entryPrice: p.price,
          exitIndex: i, exitTime: bar.time, exitPrice: p.fills.length === 2 ? p.fills[1].px : p.outValue / p.bought, shares: p.bought,
          cost: p.cost, proceeds: p.got, pnl: p.got - p.cost, pnlPct: (p.got - p.cost) / p.cost,
          sessions: i - p.index, reason: pendSell[s], open: false, fills: p.fills,
        });
        delete pos[s];
        delete pendSell[s];
      });
      Object.keys(pendPart).forEach(function (s) {
        const x = info[s], i = x.map.get(t), p = pos[s];
        if (i == null && p) return;
        if (p && floorLocked(x.bars, i, x.band)) { stats.floor++; return; }
        if (p && !p.exitReason && sellLots(s, i, pendPart[s], 'part') > 0) p.outs++;
        delete pendPart[s];
      });
      const budget = prevEquity * pct / inParts;
      const buy = function (s) {
        const x = info[s], i = x.map.get(t), p = pos[s];
        if (i == null) return; // không giao dịch phiên này → bỏ tín hiệu
        if (atCeiling(x.bars, i, x.band)) { stats.ceiling++; return; } // mở cửa ở trần: coi như không mua được
        const bar = x.bars[i];
        const px = bar.open * (1 + slip);
        let alloc = Math.min(cash, budget);
        const a = x.atr ? x.atr[i - 1] : null; // ATR đến phiên tín hiệu (không dùng phiên khớp)
        if (volSize && a > 0) alloc = Math.min(alloc, prevEquity * riskPct / inParts / (2 * a / px));
        if (part) {
          const cap = avgValue(x.bars, i - 1, 20) * part;
          if (cap < alloc) { alloc = cap; stats.liquidity++; }
        }
        const shares = bt.maxShares(alloc, px, costs);
        if (shares <= 0) return;
        const bc = bt.buyCost(px, shares, costs);
        stats.fees += bc.fee;
        stats.slippage += (px - bar.open) * shares * costs.unit;
        cash -= bc.total;
        const fill = { t: bar.time, side: 'buy', px: px, shares: shares };
        if (!p) {
          pos[s] = { index: i, price: px, shares: shares, bought: shares, cost: bc.total, got: 0, outValue: 0, deposit: bc.deposit, side: 1, exitReason: null, peak: px,
            stopPx: atrK && a > 0 ? px - atrK * a : 0, lots: [{ index: i, shares: shares }], buys: 1, outs: 0, lastBuy: px, fills: [fill] };
          return;
        }
        p.price = (p.price * p.shares + px * shares) / (p.shares + shares);
        p.shares += shares;
        p.bought += shares;
        p.cost += bc.total;
        p.deposit += bc.deposit;
        p.lots.push({ index: i, shares: shares });
        p.buys++;
        p.lastBuy = px;
        if (atrK && a > 0) p.stopPx = p.price - atrK * a;
        p.fills.push(fill);
      };
      pendAdd.forEach(function (s) { if (pos[s] && !pos[s].exitReason) buy(s); });
      pendAdd = [];
      pendBuy.forEach(function (s) { if (!pos[s] && Object.keys(pos).length < maxPos) buy(s); });
      pendBuy = [];

      // 2) Định giá cuối phiên.
      let value = cash;
      syms.forEach(function (s) {
        const i = info[s].map.get(t);
        if (i != null) last[s] = info[s].bars[i].close;
      });
      Object.keys(pos).forEach(function (s) { value += bt.markValue(pos[s], last[s], costs); });
      equity.push({ time: t, value: value });
      if (value > 0) stats.exposure += (value - cash) / value;
      prevEquity = value;

      // 3) Tín hiệu theo giá đóng cửa (chỉ mã có nến hôm nay).
      const mUp = trendAt(trend, trendTimes, t);
      const cands = [];
      syms.forEach(function (s) {
        const x = info[s], i = x.map.get(t);
        if (i == null) return;
        const bar = x.bars[i], p = pos[s];
        if (p) {
          if (bar.close > p.peak) p.peak = bar.close;
          if (!p.exitReason) {
            if ((sl && bar.close <= p.price * (1 - sl)) || (p.stopPx && bar.close <= p.stopPx)) p.exitReason = 'stop';
            else if (trail && bar.close <= p.peak * (1 - trail)) p.exitReason = 'trail';
            else if (tp && bar.close >= p.price * (1 + tp)) p.exitReason = 'take';
            else if (x.sig.exit[i]) p.exitReason = data.scores ? 'score' : 'signal';
            else if (mExit && !mUp) p.exitReason = 'market';
            else if (opts.outEven && p.outs && bar.close <= p.price) p.exitReason = 'even';
          }
          if (!p.exitReason) {
            if (outAt && p.outs < outTimes && !pendPart[s] && bar.close >= p.price * (1 + outAt * (p.outs + 1))) {
              const want = Math.min(Math.floor(p.bought * outPct / lot + 1e-9) * lot, p.shares - lot);
              const ready = p.lots.reduce(function (n, l) { return n + (bt.canSell(l.index, i + 1, costs.settleDays) ? l.shares : 0); }, 0);
              if (want > 0 && ready >= want) pendPart[s] = want;
            }
            if (p.buys < inParts && !p.outs && !pendPart[s] && mUp && (inStep > 0 ? bar.close >= p.lastBuy * (1 + inStep) : bar.close <= p.lastBuy * (1 + inStep))) pendAdd.push(s);
          } else delete pendPart[s];
          if (p.exitReason && bt.canSell(p.index, i + 1, costs.settleDays)) pendSell[s] = p.exitReason;
        } else if (x.sig.entry[i] && !x.sig.exit[i]) {
          if (minValue && avgValue(x.bars, i, 20) < minValue) return;
          if (!mUp) { stats.market++; return; }
          cands.push({ s: s, p: priority(s, i) });
        }
      });
      cands.sort(function (a, b) { return b.p - a.p || (a.s < b.s ? -1 : 1); });
      pendBuy = cands.map(function (c) { return c.s; });
    }
    stats.exposure = days.length ? stats.exposure / days.length : 0;

    // Vị thế còn mở: tạm tính theo giá đóng cửa cuối (chưa trừ phí, thuế bán).
    const lastT = days[days.length - 1];
    Object.keys(pos).forEach(function (s) {
      const p = pos[s], x = info[s];
      const li = x.bars.length - 1;
      let ei = li;
      while (ei > 0 && x.bars[ei].time > lastT) ei--;
      const v = Math.round(bt.markValue(p, x.bars[ei].close, costs)) + p.got;
      trades.push({
        symbol: s, entryIndex: p.index, entryTime: x.bars[p.index].time, entryPrice: p.price,
        exitIndex: ei, exitTime: x.bars[ei].time, exitPrice: x.bars[ei].close, shares: p.shares,
        cost: p.cost, proceeds: v, pnl: v - p.cost, pnlPct: (v - p.cost) / p.cost, sessions: ei - p.index,
        reason: 'open', open: true, fills: p.fills, next: pendPart[s] ? 'part' : pendAdd.indexOf(s) >= 0 ? 'add' : null,
        // Mức bán bảo vệ hiện tại (giá đóng cửa dưới mức này thì bán): cao nhất trong cắt lỗ %, cắt lỗ ATR, cắt lỗ động.
        stop: Math.max(sl ? p.price * (1 - sl) : 0, p.stopPx || 0, trail ? p.peak * (1 - trail) : 0, opts.outEven && p.outs ? p.price : 0) || null,
        target: tp ? p.price * (1 + tp) : null,
        pendingExit: p.exitReason || null,
      });
    });
    trades.sort(function (a, b) { return a.entryTime - b.entryTime || (a.symbol < b.symbol ? -1 : 1); });

    return {
      equity: equity, trades: trades, cash: cash, capital: capital,
      pending: { buy: pendBuy.slice(), sell: Object.keys(pendSell), add: pendAdd.slice(), part: Object.keys(pendPart) },
      symbols: syms, lookback: sf ? sf.lookback : 0, stats: stats,
      marketUp: trend ? trendAt(trend, trendTimes, lastT) : null,
    };
  }

  // Sortino năm hóa (lợi nhuận ngày, mốc 0, độ lệch chuẩn phía giảm tính trên mọi phiên).
  function sortino(equity, ppy) {
    if (!equity || equity.length < 3) return null;
    const r = [];
    for (let i = 1; i < equity.length; i++) if (equity[i - 1].value > 0) r.push(equity[i].value / equity[i - 1].value - 1);
    if (r.length < 2) return null;
    const mean = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
    const dd = Math.sqrt(r.reduce(function (a, x) { return a + (x < 0 ? x * x : 0); }, 0) / r.length);
    return dd > 0 ? mean / dd * Math.sqrt(ppy || 252) : null;
  }

  // Bổ sung chỉ số giao dịch vào m (metrics): lãi TB, lỗ TB (% mỗi lệnh đóng), kỳ vọng mỗi lệnh, tỷ lệ lãi/lỗ.
  function tradeStats(m, trades) {
    const closed = (trades || []).filter(function (t) { return !t.open; });
    const wins = closed.filter(function (t) { return t.pnl > 0; }), losses = closed.filter(function (t) { return t.pnl <= 0; });
    const avg = function (a) { return a.length ? a.reduce(function (x, t) { return x + t.pnlPct; }, 0) / a.length : null; };
    m.avgWin = avg(wins);
    m.avgLoss = avg(losses);
    m.expectancy = avg(closed);
    m.payoff = m.avgWin != null && m.avgLoss != null && m.avgLoss < 0 ? m.avgWin / -m.avgLoss : null;
    m.calmar = m.cagr != null && m.maxDrawdown > 0 ? m.cagr / m.maxDrawdown : null;
    // t-stat của lãi trung bình mỗi lệnh: < 2 nghĩa là chưa chắc khác 0 (có thể chỉ do may rủi).
    if (closed.length >= 5) {
      const mu = m.expectancy;
      const sd = Math.sqrt(closed.reduce(function (a, t) { return a + (t.pnlPct - mu) * (t.pnlPct - mu); }, 0) / (closed.length - 1));
      m.tstat = sd > 0 ? mu / sd * Math.sqrt(closed.length) : null;
    } else m.tstat = null;
    return m;
  }

  // Chỉ số tổng hợp của một kết quả: metrics của VST.backtest + số mã đã giao dịch, thời gian giữ TB, Sortino, Calmar,
  // lãi/lỗ TB mỗi lệnh, tỷ lệ thời gian có vốn trên thị trường, phí + thuế + trượt giá đã trả (so với vốn ban đầu).
  // ppy: số phiên một năm (mặc định 252).
  function summary(res, ppy) {
    const m = bt.metrics(res.equity, res.trades, { periodsPerYear: ppy || 252 });
    const closed = res.trades.filter(function (t) { return !t.open; });
    m.symbolsTraded = new Set(res.trades.map(function (t) { return t.symbol; })).size;
    m.avgSessions = closed.length ? closed.reduce(function (a, t) { return a + t.sessions; }, 0) / closed.length : null;
    m.openPositions = res.trades.length - closed.length;
    m.sortino = sortino(res.equity, ppy);
    tradeStats(m, res.trades);
    if (res.stats) {
      m.exposure = res.stats.exposure;
      m.costsPaid = res.stats.fees + res.stats.slippage;
      m.costsPct = res.capital > 0 ? m.costsPaid / res.capital : null;
      m.blocked = { ceiling: res.stats.ceiling, floor: res.stats.floor, liquidity: res.stats.liquidity, market: res.stats.market };
    }
    return m;
  }

  // Chỉ số của đoạn từ `from` trở đi trong một lần chạy (ngoài mẫu khi from = mốc chia): đường vốn cắt từ from
  // (chuẩn hóa lại), lệnh đã đóng mở từ from. Rẻ hơn chạy lại; vị thế mang sang tính theo giá trị tại from.
  function sliceMetrics(res, from, ppy) {
    const eq = res.equity.filter(function (e) { return e.time >= from; });
    const tr = res.trades.filter(function (t) { return t.entryTime >= from; });
    const m = bt.metrics(eq, tr, { periodsPerYear: ppy || 252 });
    m.openPositions = tr.filter(function (t) { return t.open; }).length;
    m.sortino = sortino(eq, ppy);
    tradeStats(m, tr);
    return m;
  }

  // Đánh giá lợi thế sau phí. m: chỉ số cả kỳ; oos: chỉ số ngoài mẫu (có thể null); bench: chỉ số mua và giữ chỉ số (có thể null).
  // Trả { level: 'edge' | 'weak' | 'none' | 'few', label, reasons: [] }.
  // - few: dưới 20 lệnh đóng cả kỳ (hoặc dưới 5 lệnh ngoài mẫu) — chưa đủ để kết luận.
  // - none: lỗ sau phí, hoặc profit factor < 1,1, hoặc ngoài mẫu lỗ.
  // - weak: có lãi nhưng thua mua và giữ chỉ số cả về lợi nhuận năm hóa lẫn Sharpe, hoặc ngoài mẫu Sharpe dưới một nửa cả kỳ.
  // - edge: còn lại.
  // ew (tùy chọn): chỉ số của mốc mua đều cả rổ (equalWeight) — thua cả lợi nhuận lẫn Sharpe thì chỉ là lợi thế yếu.
  function edge(m, oos, bench, ew) {
    const reasons = [];
    if (!m || m.totalReturn == null) return { level: 'none', label: 'Không có giao dịch', reasons: reasons };
    const n = (m.trades || 0);
    if (n < 20) reasons.push('chỉ ' + n + ' lệnh đã đóng (cần từ 20 lệnh)');
    if (oos && (oos.trades || 0) + (oos.openPositions || 0) < 5) reasons.push('dưới 5 lệnh ở giai đoạn kiểm chứng');
    if (reasons.length) return { level: 'few', label: 'Quá ít lệnh', reasons: reasons };
    if ((m.cagr || 0) <= 0) reasons.push('lỗ sau phí, thuế');
    if (m.profitFactor != null && m.profitFactor < 1.1) reasons.push('profit factor dưới 1,1');
    if (oos && (oos.cagr || 0) <= 0) reasons.push('lỗ ở giai đoạn kiểm chứng');
    if (reasons.length) return { level: 'none', label: 'Không có lợi thế', reasons: reasons };
    if (bench && bench.cagr != null && (m.cagr || 0) < bench.cagr && (m.sharpe || 0) < (bench.sharpe || 0)) {
      reasons.push('thua mua và giữ chỉ số cả lợi nhuận lẫn Sharpe');
    }
    if (ew && ew.cagr != null && (m.cagr || 0) < ew.cagr && (m.sharpe || 0) < (ew.sharpe || 0)) {
      reasons.push('thua mua đều cả rổ cả lợi nhuận lẫn Sharpe');
    }
    if (oos && m.sharpe > 0 && (oos.sharpe || 0) < 0.5 * m.sharpe) reasons.push('giai đoạn kiểm chứng kém hơn nhiều');
    if (m.tstat != null && m.tstat < 1.5) reasons.push('lãi mỗi lệnh chưa đủ chắc về thống kê (t = ' + m.tstat.toFixed(1).replace('.', ',') + ')');
    if (reasons.length) return { level: 'weak', label: 'Lợi thế yếu', reasons: reasons };
    return { level: 'edge', label: 'Có lợi thế', reasons: ['lãi sau phí, giữ được ở giai đoạn kiểm chứng'] };
  }

  // Độ đều qua các năm: { years, positive (số năm lãi), beat (số năm hơn mốc so sánh, null nếu không có mốc) }.
  // Năm đầu / cuối chưa trọn năm vẫn tính.
  function consistency(equity, bench) {
    const ys = yearlyReturns(equity);
    const bm = {};
    if (bench) yearlyReturns(bench).forEach(function (y) { bm[y.year] = y.ret; });
    let pos = 0, beat = 0, cmp = 0;
    ys.forEach(function (y) {
      if (y.ret > 0) pos++;
      if (bm[y.year] != null && y.ret != null) { cmp++; if (y.ret > bm[y.year]) beat++; }
    });
    return { years: ys.length, positive: pos, beat: cmp ? beat : null, compared: cmp };
  }

  // Kết quả theo trạng thái thị trường: lợi nhuận ngày của đường vốn chia theo chỉ số trên / dưới SMA n ở phiên trước đó.
  // Trả { n, up: { days, ann }, down: { days, ann } } (ann = lợi nhuận năm hóa hình học, null khi < 20 phiên) hoặc null.
  function regimeSplit(equity, market, n, ppy) {
    const trend = marketTrend(market, n || 200);
    if (!trend || !equity || equity.length < 3) return null;
    const times = market.map(function (b) { return b.time; });
    const acc = { up: { days: 0, log: 0 }, down: { days: 0, log: 0 } };
    for (let i = 1; i < equity.length; i++) {
      if (!(equity[i - 1].value > 0) || !(equity[i].value > 0)) continue;
      const k = trendAt(trend, times, equity[i - 1].time) ? 'up' : 'down';
      acc[k].days++;
      acc[k].log += Math.log(equity[i].value / equity[i - 1].value);
    }
    const ann = function (a) { return a.days >= 20 ? Math.exp(a.log / a.days * (ppy || 252)) - 1 : null; };
    return { n: n || 200, up: { days: acc.up.days, ann: ann(acc.up) }, down: { days: acc.down.days, ann: ann(acc.down) } };
  }

  // Phân tích lệnh đã đóng: theo lý do bán ({ reason, n, avg (lãi% TB), pnl (tổng tiền) }) và theo mã (5 mã lãi nhiều nhất, 5 mã lỗ
  // nhiều nhất), topShare = phần lãi ròng đến từ 3 mã tốt nhất (> 1 nghĩa là các mã khác cộng lại lỗ).
  function breakdown(trades) {
    const closed = (trades || []).filter(function (t) { return !t.open; });
    const r = {}, sy = {};
    closed.forEach(function (t) {
      const a = r[t.reason] || (r[t.reason] = { reason: t.reason, n: 0, sumPct: 0, pnl: 0 });
      a.n++; a.sumPct += t.pnlPct; a.pnl += t.pnl;
      sy[t.symbol] = (sy[t.symbol] || 0) + t.pnl;
    });
    const byReason = Object.keys(r).map(function (k) { const a = r[k]; return { reason: k, n: a.n, avg: a.sumPct / a.n, pnl: a.pnl }; })
      .sort(function (a, b) { return b.n - a.n; });
    const syms = Object.keys(sy).map(function (k) { return { symbol: k, pnl: sy[k] }; }).sort(function (a, b) { return b.pnl - a.pnl; });
    const total = syms.reduce(function (a, x) { return a + x.pnl; }, 0);
    const top3 = syms.slice(0, 3).reduce(function (a, x) { return a + Math.max(0, x.pnl); }, 0);
    return { byReason: byReason, best: syms.slice(0, 5), worst: syms.slice(-5).reverse().filter(function (x) { return x.pnl < 0; }),
      symbols: syms.length, total: total, topShare: total > 0 && syms.length > 3 ? top3 / total : null };
  }

  // Gộp nhiều đường vốn chạy độc lập thành một danh mục chia đều vốn: mỗi đường chuẩn hóa về capital / k ở điểm đầu,
  // khớp theo thời gian (thiếu điểm thì giữ giá trị gần nhất). Trả [{ time, value }].
  function blend(equities, capital) {
    const list = (equities || []).filter(function (e) { return e && e.length > 1; });
    if (!list.length) return [];
    const k = list.length, share = capital / k;
    const set = new Set();
    list.forEach(function (e) { e.forEach(function (p) { set.add(p.time); }); });
    const times = Array.from(set).sort(function (a, b) { return a - b; });
    const ptr = list.map(function () { return 0; }), cur = list.map(function () { return null; });
    return times.map(function (t) {
      let v = 0;
      list.forEach(function (e, j) {
        while (ptr[j] < e.length && e[ptr[j]].time <= t) { cur[j] = e[ptr[j]].value / e[0].value; ptr[j]++; }
        v += share * (cur[j] == null ? 1 : cur[j]);
      });
      return { time: t, value: v };
    });
  }

  // ---------- Monte Carlo trên các lệnh đã đóng ----------
  // Lấy mẫu có hoàn lại `n` lần chuỗi lệnh (cùng số lệnh), mỗi lệnh làm vốn thay đổi fraction × lãi% của lệnh (fraction =
  // tỷ trọng mỗi lệnh). Gần đúng: bỏ qua việc nhiều lệnh chạy song song. Trả về phân vị lợi nhuận cuối, sụt giảm tối đa và
  // xác suất lỗ: { runs, trades, ret: { p5, p50, p95 }, dd: { p50, p95 }, lossProb } hoặc null khi < 10 lệnh.
  function monteCarlo(trades, opts) {
    opts = opts || {};
    const rets = (trades || []).filter(function (t) { return !t.open && isFinite(t.pnlPct); }).map(function (t) { return t.pnlPct; });
    if (rets.length < 10) return null;
    const n = Math.max(100, Math.min(5000, opts.runs || 1000));
    const f = Math.min(1, Math.max(0.01, opts.fraction || 0.1));
    let seed = opts.seed || 12345;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const finals = [], dds = [];
    let losses = 0;
    for (let k = 0; k < n; k++) {
      let eq = 1, peak = 1, dd = 0;
      for (let j = 0; j < rets.length; j++) {
        eq *= 1 + f * rets[Math.floor(rnd() * rets.length)];
        if (eq > peak) peak = eq;
        else if ((peak - eq) / peak > dd) dd = (peak - eq) / peak;
      }
      finals.push(eq - 1);
      dds.push(dd);
      if (eq < 1) losses++;
    }
    finals.sort(function (a, b) { return a - b; });
    dds.sort(function (a, b) { return a - b; });
    const q = function (a, p) { return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
    return { runs: n, trades: rets.length, ret: { p5: q(finals, 0.05), p50: q(finals, 0.5), p95: q(finals, 0.95) },
      dd: { p50: q(dds, 0.5), p95: q(dds, 0.95) }, lossProb: losses / n };
  }

  // ---------- Tối ưu tham số có kiểm chứng (walk-forward) ----------
  // Lưới tham số quanh mặc định cho tối đa 2 tham số số đầu tiên của chiến lược: mặc định × 0,5 / 0,75 / 1 / 1,5 / 2,
  // kẹp trong [min, max], làm tròn theo bước. Trả về [{ tham số }] (luôn có bộ mặc định).
  function optCandidates(strategyId, base) {
    const st = bt.STRATEGIES[strategyId];
    if (!st) throw new QuantError('Chiến lược không hợp lệ.');
    const def = Object.assign(bt.defaultParams(strategyId), base || {});
    const nums = st.params.filter(function (d) { return !d.options && typeof def[d.key] === 'number'; }).slice(0, 2);
    let combos = [Object.assign({}, def)];
    nums.forEach(function (d) {
      const step = d.step || 1;
      const vals = [];
      [0.5, 0.75, 1, 1.5, 2].forEach(function (m) {
        let v = Math.round(def[d.key] * m / step) * step;
        v = Math.max(d.min, Math.min(d.max, +v.toFixed(6)));
        if (vals.indexOf(v) < 0) vals.push(v);
      });
      const next = [];
      combos.forEach(function (c) { vals.forEach(function (v) { const o = Object.assign({}, c); o[d.key] = v; next.push(o); }); });
      combos = next;
    });
    const seen = {};
    return combos.filter(function (c) {
      const k = JSON.stringify(c);
      if (seen[k]) return false;
      seen[k] = 1;
      return !(st.validate && st.validate(c));
    });
  }

  // Lưới cho chiến lược tự ghép: tối đa 2 chu kỳ khác nhau xuất hiện trong quy tắc (vd. SMA 50, đỉnh 20 phiên), mỗi chu kỳ
  // × 0,5 / 0,75 / 1 / 1,5 / 2 (mọi toán hạng cùng chu kỳ đổi cùng nhau). Trả [{ rules, label }] (luôn có bộ gốc).
  function optRuleCandidates(rules) {
    const base = cleanRules(rules);
    const periods = [];
    ['entry', 'exit'].forEach(function (sd) {
      base[sd].conds.forEach(function (c) {
        if (c.s != null) return;
        [c.a, c.b].forEach(function (o) { if (o.n && periods.indexOf(o.n) < 0) periods.push(o.n); });
      });
    });
    const keys = periods.slice(0, 2);
    let combos = [{}];
    keys.forEach(function (n) {
      const vals = [];
      [0.5, 0.75, 1, 1.5, 2].forEach(function (m) { const v = Math.max(2, Math.min(MAX_PERIOD, Math.round(n * m))); if (vals.indexOf(v) < 0) vals.push(v); });
      const next = [];
      combos.forEach(function (c) { vals.forEach(function (v) { const o = Object.assign({}, c); o[n] = v; next.push(o); }); });
      combos = next;
    });
    return combos.map(function (map) {
      const r = JSON.parse(JSON.stringify(base));
      ['entry', 'exit'].forEach(function (sd) {
        r[sd].conds.forEach(function (c) {
          if (c.s != null) return;
          [c.a, c.b].forEach(function (o) { if (o.n && map[o.n] != null) o.n = map[o.n]; });
        });
      });
      return { rules: r, label: keys.map(function (n) { return 'chu kỳ ' + n + ' → ' + map[n]; }).join(', ') || 'gốc' };
    });
  }

  // Chia [start, end] thành parts đoạn bằng nhau; mỗi đoạn kiểm chứng k (k ≥ 1) được tối ưu trên toàn bộ các đoạn trước nó
  // (cửa sổ neo). Trả về [{ trainFrom, trainTo, testFrom, testTo }].
  function wfoSplits(start, end, parts) {
    parts = Math.max(3, Math.min(8, Math.floor(parts || 5)));
    if (!(end - start > 120 * DAY)) throw new QuantError('Khoảng thời gian quá ngắn để tối ưu có kiểm chứng.');
    const step = (end - start) / parts;
    const out = [];
    for (let k = 1; k < parts; k++) {
      out.push({ trainFrom: start, trainTo: Math.floor(start + k * step) - 1,
        testFrom: Math.floor(start + k * step), testTo: k === parts - 1 ? end : Math.floor(start + (k + 1) * step) - 1 });
    }
    return out;
  }

  // Điểm chọn tham số trong giai đoạn huấn luyện: Sharpe, cần ≥ minTrades lệnh (không thì −∞).
  function optScore(m, minTrades) {
    if (!m || m.sharpe == null || (m.trades || 0) + (m.openPositions || 0) < (minTrades || 5)) return -Infinity;
    return m.sharpe;
  }

  // Ghép đường vốn các đoạn kiểm chứng nối tiếp (mỗi đoạn chuẩn hóa nối vào giá trị cuối đoạn trước).
  function chainEquity(segs, capital) {
    const out = [];
    let base = capital;
    segs.forEach(function (eq) {
      if (!eq || !eq.length) return;
      const v0 = eq[0].value;
      eq.forEach(function (e) { out.push({ time: e.time, value: v0 > 0 ? base * e.value / v0 : base }); });
      base = out[out.length - 1].value;
    });
    return out;
  }

  // ---------- Kiểm chứng (giai đoạn chạy thử / kiểm chứng) ----------
  // runFn(from, to) → kết quả có equity, trades. ratio: phần chạy thử (0,5–0,9); folds: số đoạn liên tiếp (2–8).
  // Mỗi đoạn chạy lại từ đầu với cùng số vốn và cùng thiết lập (không tối ưu lại tham số), để xem chiến lược có giữ được
  // kết quả trên dữ liệu nó chưa "thấy" hay không.
  function walkForward(runFn, start, end, opts) {
    opts = opts || {};
    const ratio = Math.min(0.9, Math.max(0.5, opts.ratio || 0.7));
    const folds = Math.min(8, Math.max(2, Math.floor(opts.folds || 4)));
    if (!(end - start > 60 * DAY)) throw new QuantError('Khoảng thời gian quá ngắn để chia giai đoạn kiểm chứng.');
    const split = Math.floor(start + (end - start) * ratio);
    const seg = function (a, b, label) {
      try {
        const r = runFn(a, b);
        return { from: r.equity.length ? r.equity[0].time : a, to: r.equity.length ? r.equity[r.equity.length - 1].time : b,
          label: label, metrics: summary(r, opts.ppy), error: '' };
      } catch (e) {
        return { from: a, to: b, label: label, metrics: null, error: e && e.message ? e.message : 'Lỗi khi chạy.' };
      }
    };
    const inSample = seg(start, split - 1, 'Chạy thử');
    const outSample = seg(split, end, 'Kiểm chứng');
    const parts = [];
    const step = (end - start) / folds;
    for (let k = 0; k < folds; k++) {
      parts.push(seg(Math.floor(start + k * step), Math.floor(start + (k + 1) * step) - (k < folds - 1 ? 1 : 0), 'Đoạn ' + (k + 1)));
    }
    return { ratio: ratio, split: split, inSample: inSample, outSample: outSample, folds: parts, verdict: verdict(inSample, outSample, parts) };
  }

  // Nhận định ngắn: 'ok' (giữ được), 'weak' (suy giảm rõ), 'few' (quá ít giao dịch để kết luận), 'error'.
  function verdict(is, oos, parts) {
    if (!is.metrics || !oos.metrics) return { level: 'error', text: 'Không chạy được một trong hai giai đoạn.' };
    const mi = is.metrics, mo = oos.metrics;
    const positive = parts.filter(function (p) { return p.metrics && p.metrics.totalReturn > 0; }).length;
    const foldText = ' ' + positive + '/' + parts.length + ' đoạn có lãi.';
    if ((mo.trades + mo.openPositions) < 3) {
      return { level: 'few', text: 'Giai đoạn kiểm chứng có dưới 3 giao dịch nên chưa đủ để kết luận.' + foldText };
    }
    const sharpeI = mi.sharpe || 0, sharpeO = mo.sharpe || 0;
    const ok = (mo.cagr || 0) > 0 && (sharpeI <= 0 || sharpeO >= 0.5 * sharpeI) && positive >= Math.ceil(parts.length / 2);
    if (ok) return { level: 'ok', text: 'Kết quả ở giai đoạn kiểm chứng vẫn giữ được so với giai đoạn chạy thử.' + foldText };
    return { level: 'weak', text: 'Kết quả suy giảm rõ ở giai đoạn kiểm chứng hoặc không đều giữa các đoạn: có thể chiến lược chỉ đẹp trên quá khứ.' + foldText };
  }

  // ---------- Xoay vòng theo nhân tố ----------
  // Nhân tố tính được từ lịch sử giá (đúng thời điểm, không nhìn trước): momentum, trend, lowvol, liquidity.
  // Nhân tố từ báo cáo tài chính (value, quality, roic) chỉ có số liệu hiện tại, không có lịch sử → không dùng trong backtest,
  // chỉ dùng để xếp hạng danh mục hôm nay (currentScores).
  const FACTORS = {
    momentum: { label: 'Động lượng', desc: 'Lợi nhuận 12 tháng, bỏ tháng gần nhất', history: true },
    trend: { label: 'Xu hướng mượt', desc: 'Độ dốc hồi quy log giá 90 phiên quy ra năm, nhân R² (cách xếp hạng của Clenow)', history: true },
    lowvol: { label: 'Biến động thấp', desc: 'Độ lệch chuẩn lợi nhuận ngày 60 phiên, thấp hơn là tốt hơn', history: true },
    liquidity: { label: 'Thanh khoản', desc: 'Giá trị giao dịch trung bình 20 phiên', history: true },
    near52: { label: 'Gần đỉnh 1 năm', desc: 'Giá so với đỉnh 250 phiên, càng gần càng tốt', history: true },
    edge: { label: 'Mạnh mà êm', desc: 'Điểm 0–100 của tab Hôm nay: sát đỉnh, ít dao động, chưa tăng nóng, có đà', history: true, vn: true },
    value: { label: 'Giá trị', desc: 'Tỷ suất cổ tức (chỉ có số liệu hiện tại)', history: false },
    quality: { label: 'Chất lượng', desc: 'ROE, ROA, biên lợi nhuận gộp, nợ/vốn chủ thấp (chỉ có số liệu hiện tại)', history: false },
    roic: { label: 'ROIC', desc: 'Lợi nhuận trên vốn đầu tư quý gần nhất (chỉ có số liệu hiện tại)', history: false },
  };
  const HISTORY_FACTORS = Object.keys(FACTORS).filter(function (k) { return FACTORS[k].history; });

  // Độ dốc hồi quy tuyến tính của log giá đóng cửa n phiên đến phiên i, quy ra % năm (252 phiên), nhân R².
  function trendScore(bars, i, n) {
    if (i < n - 1) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    for (let k = 0; k < n; k++) {
      const c = bars[i - n + 1 + k].close;
      if (!(c > 0)) return null;
      const y = Math.log(c);
      sx += k; sy += y; sxx += k * k; sxy += k * y; syy += y * y;
    }
    const vx = n * sxx - sx * sx, vy = n * syy - sy * sy;
    if (!(vx > 0)) return null;
    const slope = (n * sxy - sx * sy) / vx;
    const r2 = vy > 0 ? Math.pow(n * sxy - sx * sy, 2) / (vx * vy) : 0;
    return (Math.exp(slope * 252) - 1) * r2;
  }

  // Giá trị thô của nhân tố giá ở phiên i (null = chưa đủ dữ liệu).
  function priceFactors(bars, i) {
    const out = { momentum: null, trend: null, lowvol: null, liquidity: null, near52: null };
    if (i < 0) return out;
    if (i >= 252 && bars[i - 252].close > 0) out.momentum = bars[i - 21].close / bars[i - 252].close - 1;
    else if (i >= 147 && bars[i - 147].close > 0) out.momentum = bars[i - 21].close / bars[i - 147].close - 1; // lịch sử ngắn: 6 tháng
    out.trend = trendScore(bars, i, 90);
    if (i >= 60) {
      const r = [];
      for (let j = i - 59; j <= i; j++) if (bars[j - 1].close > 0) r.push(bars[j].close / bars[j - 1].close - 1);
      const mean = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
      const sd = Math.sqrt(r.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / Math.max(1, r.length - 1));
      out.lowvol = -sd;
    }
    if (i >= 119) { let h = 0; for (let j = Math.max(0, i - 249); j <= i; j++) if (bars[j].high > h) h = bars[j].high; if (h > 0) out.near52 = bars[i].close / h; }
    const v = avgValue(bars, i, 20);
    out.liquidity = v > 0 ? Math.log(v) : null;
    return out;
  }

  // Nhân tố 'edge' (VST.edge, js/edge.js; chỉ chứng khoán VN): điểm phải chấm cả rổ cùng một phiên. el: [{ s, i }] → { mã: điểm }.
  function edgeFactor(info, el) {
    const E = VST.edge, rows = [], out = {};
    if (!E) return out;
    el.forEach(function (e) {
      const x = info[e.s], q = x.edge || (x.edge = E.series(x.bars)), f = {};
      if (!isFinite(q.hi250[e.i])) return;
      Object.keys(q).forEach(function (k) { if (k !== 'n' && k !== 'ok') f[k] = q[k][e.i]; });
      rows.push({ symbol: e.s, sector: '', f: f });
    });
    if (rows.length >= 5) E.scoreRows(rows).forEach(function (r) { out[r.symbol] = r.score; });
    return out;
  }

  // Z-score theo mặt cắt, cắt ở ±3. values: { mã: số | null }.
  function zscores(values) {
    const keys = Object.keys(values).filter(function (k) { return values[k] != null && isFinite(values[k]); });
    const out = {};
    if (keys.length < 2) { keys.forEach(function (k) { out[k] = 0; }); return out; }
    const xs = keys.map(function (k) { return values[k]; });
    const mean = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (xs.length - 1));
    keys.forEach(function (k) { out[k] = sd > 0 ? Math.max(-3, Math.min(3, (values[k] - mean) / sd)) : 0; });
    return out;
  }

  // Điểm tổng hợp: Σ w·z / Σ w trên các nhân tố mã có số liệu. raw: { factor: { mã: giá trị } }.
  function combine(raw, weights, symbols) {
    const z = {};
    Object.keys(raw).forEach(function (f) { z[f] = zscores(raw[f]); });
    const out = [];
    symbols.forEach(function (s) {
      let sum = 0, w = 0;
      Object.keys(raw).forEach(function (f) {
        const wf = weights[f] || 0;
        if (wf > 0 && z[f][s] != null) { sum += wf * z[f][s]; w += wf; }
      });
      if (w > 0) out.push({ symbol: s, score: sum / w });
    });
    out.sort(function (a, b) { return b.score - a.score || (a.symbol < b.symbol ? -1 : 1); });
    return out;
  }

  // Chuẩn hóa trọng số (0–100), trả về { weights, historyWeights, ignored: [nhân tố không có lịch sử] }.
  function cleanWeights(w) {
    const out = {}, hist = {}, ignored = [];
    Object.keys(FACTORS).forEach(function (f) {
      const v = Math.max(0, Math.min(100, Number(w && w[f]) || 0));
      out[f] = v;
      if (FACTORS[f].history) hist[f] = v;
      else if (v > 0) ignored.push(f);
    });
    return { weights: out, historyWeights: hist, ignored: ignored };
  }

  // Điểm số tài chính hiện tại từ ratios.json (VST.FundamentalSource.getAllRatios): { value, quality, roic: { mã } }.
  function snapshotFactors(ratios, symbols) {
    const value = {}, quality = {}, roic = {};
    const qParts = { roe: {}, roa: {}, grossMargin: {}, debt: {} };
    symbols.forEach(function (s) {
      const r = ratios && ratios[s];
      if (!r) return;
      if (r.dividendYield != null && isFinite(r.dividendYield)) value[s] = r.dividendYield;
      if (r.roic != null && isFinite(r.roic)) roic[s] = r.roic;
      if (r.roe != null) qParts.roe[s] = r.roe;
      if (r.roa != null) qParts.roa[s] = r.roa;
      if (r.grossMargin != null) qParts.grossMargin[s] = r.grossMargin;
      if (r.debtToEquity != null) qParts.debt[s] = -r.debtToEquity;
    });
    const zs = Object.keys(qParts).map(function (k) { return zscores(qParts[k]); });
    symbols.forEach(function (s) {
      const xs = zs.map(function (z) { return z[s]; }).filter(function (v) { return v != null; });
      if (xs.length) quality[s] = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    });
    return { value: value, quality: quality, roic: roic };
  }

  // Lọc mã đủ điều kiện ở phiên t: có nến ở phiên t, đủ 60 phiên lịch sử, GTGD TB 20 phiên ≥ minValue.
  function eligibleAt(info, symbols, t, minValue) {
    const out = [];
    symbols.forEach(function (s) {
      const x = info[s], i = x.map.get(t);
      if (i == null || i < 60) return;
      if (minValue && avgValue(x.bars, i, 20) < minValue) return;
      out.push({ s: s, i: i });
    });
    return out;
  }

  // Lọc từng mã kiểu Clenow ở phiên i: 'ma' = giá đóng cửa trên SMA 100; 'magap' = thêm điều kiện 90 phiên gần nhất không có
  // phiên nào giá đóng cửa thay đổi quá 15% (thường là tin bất thường, động lượng không bền).
  function stockOk(bars, i, mode) {
    if (i == null || i < 100) return false;
    let s = 0;
    for (let j = i - 99; j <= i; j++) s += bars[j].close;
    if (!(bars[i].close > s / 100)) return false;
    if (mode === 'magap') {
      for (let j = Math.max(1, i - 89); j <= i; j++) {
        const pc = bars[j - 1].close;
        if (pc > 0 && Math.abs(bars[j].close / pc - 1) > 0.15) return false;
      }
    }
    return true;
  }

  // Backtest xoay vòng: đầu mỗi tháng chọn top N theo điểm nhân tố tính bằng giá đóng cửa phiên cuối tháng trước,
  // khớp ở giá mở cửa phiên đầu tháng. Bán mã rời top (khi đã qua T+2), giữ nguyên mã còn trong top, mã mới chia đều
  // phần tiền còn lại, tối đa (giá trị danh mục / N) mỗi mã. Lô 100, phí, thuế như backtest.
  // opts: { capital, costs, start, end?, topN, weights, minValue, slippage, maxParticipation, bands, settleAfternoon,
  //   marketMa, marketExit, rebalance ('week' | 'month' | 'quarter', mặc định month), absMomentum (chỉ giữ mã có động lượng
  //   dương, chỗ trống để tiền mặt), stockFilter ('' | 'ma' | 'magap', xem stockOk) } — các tùy chọn khớp lệnh / bộ lọc giống portfolio(). Chỉ số dưới SMA: không mua mã mới (giữ mã còn trong top),
  //   marketExit thì bán hết, giữ tiền đến khi chỉ số trở lại trên SMA (cách của Clenow, Antonacci).
  function rotation(data, opts) {
    const costs = Object.assign({}, bt.DEFAULT_COSTS, opts.costs || {});
    const capital = +opts.capital;
    if (!(capital > 0)) throw new QuantError('Vốn ban đầu phải lớn hơn 0.');
    const topN = Math.max(1, Math.min(30, Math.floor(opts.topN || 10)));
    const cw = cleanWeights(opts.weights);
    if (!Object.keys(cw.historyWeights).some(function (f) { return cw.historyWeights[f] > 0; })) {
      throw new QuantError('Cần đặt trọng số lớn hơn 0 cho ít nhất một nhân tố có lịch sử (động lượng, xu hướng mượt, biến động thấp, thanh khoản).');
    }
    const syms = data.symbols.filter(function (s) { return Array.isArray(data.bars[s]) && data.bars[s].length > 61; });
    if (syms.length < 2) throw new QuantError('Cần ít nhất 2 mã đủ dữ liệu để xoay vòng.');
    const info = {};
    const bands = opts.bands || null;
    syms.forEach(function (s) { info[s] = { bars: data.bars[s], map: indexMap(data.bars[s]), band: bands ? bands[s] || 0 : 0 }; });
    const days = calendar(data.bars, syms, opts.start, opts.end);
    if (days.length < 25) throw new QuantError('Khoảng thời gian đã chọn quá ngắn để xoay vòng hằng tháng.');
    const slip = opts.slippage > 0 ? Math.min(0.05, opts.slippage) : 0;
    const part = opts.maxParticipation > 0 ? opts.maxParticipation : 0;
    const afternoon = !!opts.settleAfternoon && costs.settleDays > 0;
    const mkBars = data.market || data.index || null;
    const trend = marketTrend(mkBars, opts.marketMa);
    const trendTimes = trend ? mkBars.map(function (b) { return b.time; }) : null;
    const stats = { ceiling: 0, floor: 0, liquidity: 0, market: 0, fees: 0, slippage: 0, exposure: 0 };
    const freq = REBALANCE.indexOf(opts.rebalance) >= 0 ? opts.rebalance : 'month';

    let cash = capital;
    const pos = {};
    const last = {};
    const trades = [];
    const equity = [];
    const rebalances = [];
    let target = null; // danh sách top N chờ khớp ở phiên này
    let prevValue = capital;

    for (let d = 0; d < days.length; d++) {
      const t = days[d];

      // 1) Tái cơ cấu ở giá mở cửa.
      if (target) {
        Object.keys(pos).forEach(function (s) {
          if (target.indexOf(s) >= 0) return;
          const x = info[s], i = x.map.get(t), p = pos[s];
          if (i == null || !bt.canSell(p.index, i, costs.settleDays)) return; // chưa bán được: giữ đến kỳ sau
          if (floorLocked(x.bars, i, x.band)) { stats.floor++; return; }    // sàn trắng bên mua: giữ đến kỳ sau
          const bar = x.bars[i];
          const raw = afternoon && i - p.index <= costs.settleDays ? bar.close : bar.open;
          const px = raw * (1 - slip);
          const sp = bt.sellProceeds(px, p.shares, costs, p);
          stats.fees += sp.fee + sp.tax;
          stats.slippage += (raw - px) * p.shares * costs.unit;
          cash += sp.net;
          trades.push({ symbol: s, entryIndex: p.index, entryTime: x.bars[p.index].time, entryPrice: p.price, exitIndex: i,
            exitTime: bar.time, exitPrice: px, shares: p.shares, cost: p.cost, proceeds: sp.net,
            pnl: sp.net - p.cost, pnlPct: (sp.net - p.cost) / p.cost, sessions: i - p.index, reason: 'rebalance', open: false });
          delete pos[s];
        });
        const fresh = target.filter(function (s) { return !pos[s] && info[s].map.get(t) != null; });
        const cap = prevValue / topN;
        fresh.forEach(function (s, k) {
          const x = info[s], i = x.map.get(t), bar = x.bars[i];
          if (atCeiling(x.bars, i, x.band)) { stats.ceiling++; return; }
          const px = bar.open * (1 + slip);
          let alloc = Math.min(cap, cash / (fresh.length - k));
          if (part) {
            const lim = avgValue(x.bars, i - 1, 20) * part;
            if (lim < alloc) { alloc = lim; stats.liquidity++; }
          }
          const shares = bt.maxShares(alloc, px, costs);
          if (shares <= 0) return;
          const bc = bt.buyCost(px, shares, costs);
          stats.fees += bc.fee;
          stats.slippage += (px - bar.open) * shares * costs.unit;
          cash -= bc.total;
          pos[s] = { index: i, price: px, shares: shares, cost: bc.total, deposit: bc.deposit, side: 1 };
        });
        rebalances[rebalances.length - 1].held = Object.keys(pos).sort();
        target = null;
      }

      // 2) Định giá cuối phiên.
      let value = cash;
      syms.forEach(function (s) { const i = info[s].map.get(t); if (i != null) last[s] = info[s].bars[i].close; });
      Object.keys(pos).forEach(function (s) { value += bt.markValue(pos[s], last[s], costs); });
      equity.push({ time: t, value: value });
      if (value > 0) stats.exposure += (value - cash) / value;
      prevValue = value;

      // 3) Phiên cuối tháng (phiên sau sang tháng mới) hoặc phiên đầu tiên: chấm điểm để khớp ở phiên kế tiếp.
      const next = days[d + 1];
      if (next != null && (d === 0 || periodKey(next, freq) !== periodKey(t, freq))) {
        const el = eligibleAt(info, syms, t, opts.minValue);
        const raw = {};
        HISTORY_FACTORS.forEach(function (k) { raw[k] = {}; });
        el.forEach(function (e) {
          const f = priceFactors(info[e.s].bars, e.i);
          HISTORY_FACTORS.forEach(function (k) { if (k !== 'edge') raw[k][e.s] = f[k]; });
        });
        if (cw.historyWeights.edge > 0) raw.edge = edgeFactor(info, el);
        const ranked = combine(raw, cw.historyWeights, el.map(function (e) { return e.s; }));
        target = ranked.slice(0, topN).map(function (r) { return r.symbol; });
        if (opts.absMomentum) target = target.filter(function (s) { const m = raw.momentum[s]; return m != null && m > 0; });
        if (opts.stockFilter) {
          const iOf = {};
          el.forEach(function (e) { iOf[e.s] = e.i; });
          target = target.filter(function (s) { return stockOk(info[s].bars, iOf[s], opts.stockFilter); });
        }
        const up = trendAt(trend, trendTimes, t);
        if (!up) {
          stats.market++;
          target = opts.marketExit ? [] : target.filter(function (s) { return !!pos[s]; });
        }
        rebalances.push({ time: next, picks: target.slice(), eligible: el.length, held: null, marketDown: !up });
      }
    }

    const lastT = days[days.length - 1];
    Object.keys(pos).forEach(function (s) {
      const p = pos[s], x = info[s];
      let ei = x.bars.length - 1;
      while (ei > 0 && x.bars[ei].time > lastT) ei--;
      const v = Math.round(bt.markValue(p, x.bars[ei].close, costs));
      trades.push({ symbol: s, entryIndex: p.index, entryTime: x.bars[p.index].time, entryPrice: p.price, exitIndex: ei,
        exitTime: x.bars[ei].time, exitPrice: x.bars[ei].close, shares: p.shares, cost: p.cost, proceeds: v,
        pnl: v - p.cost, pnlPct: (v - p.cost) / p.cost, sessions: ei - p.index, reason: 'open', open: true });
    });
    trades.sort(function (a, b) { return a.entryTime - b.entryTime || (a.symbol < b.symbol ? -1 : 1); });
    stats.exposure = days.length ? stats.exposure / days.length : 0;
    return { equity: equity, trades: trades, rebalances: rebalances, ignored: cw.ignored, symbols: syms, capital: capital, cash: cash,
      stats: stats, marketUp: trend ? trendAt(trend, trendTimes, lastT) : null };
  }

  // Xếp hạng hôm nay (phiên cuối có dữ liệu): nhân tố giá + nhân tố tài chính hiện tại (snapshot).
  // Trả về [{ symbol, score, factors: { tên: giá trị thô } }].
  function currentScores(data, opts) {
    const cw = cleanWeights(opts.weights);
    const syms = data.symbols.filter(function (s) { return Array.isArray(data.bars[s]) && data.bars[s].length > 61; });
    const info = {};
    syms.forEach(function (s) { info[s] = { bars: data.bars[s], map: indexMap(data.bars[s]) }; });
    let lastT = 0;
    syms.forEach(function (s) { lastT = Math.max(lastT, info[s].bars[info[s].bars.length - 1].time); });
    // Mã có nến trong 5 ngày gần nhất được coi là đang giao dịch.
    const el = [];
    syms.forEach(function (s) {
      const b = info[s].bars, i = b.length - 1;
      if (lastT - b[i].time > 5 * DAY || i < 60) return;
      if (opts.minValue && avgValue(b, i, 20) < opts.minValue) return;
      el.push({ s: s, i: i });
    });
    const raw = {};
    Object.keys(FACTORS).forEach(function (k) { raw[k] = {}; });
    const facts = {};
    el.forEach(function (e) {
      const f = priceFactors(info[e.s].bars, e.i);
      HISTORY_FACTORS.forEach(function (k) { if (k !== 'edge') raw[k][e.s] = f[k]; });
      facts[e.s] = { momentum: f.momentum, trend: f.trend, volatility: f.lowvol == null ? null : -f.lowvol,
        value20: avgValue(info[e.s].bars, e.i, 20) };
    });
    if (cw.weights.edge > 0) raw.edge = edgeFactor(info, el);
    const snap = opts.snapshot || {};
    el.forEach(function (e) {
      ['value', 'quality', 'roic'].forEach(function (k) {
        const v = snap[k] ? snap[k][e.s] : null;
        if (v != null) raw[k][e.s] = v;
        facts[e.s][k] = v != null ? v : null;
      });
    });
    // Cùng bộ lọc như backtest xoay vòng: chỉ giữ mã có động lượng dương / qua bộ lọc từng mã.
    const iOf = {};
    el.forEach(function (e) { iOf[e.s] = e.i; });
    return combine(raw, cw.weights, el.map(function (e) { return e.s; })).filter(function (r) {
      if (opts.absMomentum && !(raw.momentum[r.symbol] > 0)) return false;
      if (opts.stockFilter && !stockOk(info[r.symbol].bars, iOf[r.symbol], opts.stockFilter)) return false;
      return true;
    }).map(function (r) {
      return { symbol: r.symbol, score: r.score, factors: facts[r.symbol] };
    });
  }

  // Lọc theo điểm (VST.edge.SELL): data.scores = VST.edge.scoreHistory. Chỉ mua khi điểm phiên đó ≥ RULE.top; bán khi điểm < SELL.score, thay cho luật bán
  // của chiến lược (cắt lỗ 7% nằm ở stopLoss). Phiên không chấm được điểm (NaN): không mua, không bán.
  // prios (tùy chọn): bỏ thêm mã nên để sau (độ ưu tiên dưới E.PRIO.cut).
  function byScore(sig, scores, prios) {
    const E = VST.edge, n = sig.entry.length;
    if (!E || !scores) return { entry: new Array(n).fill(false), exit: new Array(n).fill(false) };
    return { entry: Array.from(sig.entry, function (x, i) { return !!x && scores[i] >= E.RULE.top && !(prios && prios[i] < E.PRIO.cut); }), exit: Array.from(sig.entry, function (_, i) { return scores[i] < E.SELL.score; }) };
  }

  // ---------- Tín hiệu hôm nay ----------
  // Mã có tín hiệu mua / bán ở phiên cuối (trong `maxAgeDays` ngày gần nhất). Trả về { buy: [mã], sell: [mã], time }.
  // minValue (tùy chọn): bỏ tín hiệu mua của mã có GTGD TB 20 phiên dưới mức này, như backtest.
  function todaySignals(def, data, maxAgeDays, minValue) {
    const sf = signalFn(def);
    let lastT = 0;
    data.symbols.forEach(function (s) { const b = data.bars[s]; if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time); });
    const buy = [], sell = [];
    data.symbols.forEach(function (s) {
      const b = data.bars[s];
      if (!b || b.length < 2 || lastT - b[b.length - 1].time > (maxAgeDays || 5) * DAY) return;
      let sig = sf.fn(b, { index: data.index });
      if (data.scores) sig = byScore(sig, data.scores[s], data.prios && data.prios[s]);
      const i = b.length - 1;
      if (sig.entry[i] && !sig.exit[i]) { if (!(minValue > 0) || avgValue(b, i, 20) >= minValue) buy.push(s); }
      else if (sig.exit[i] && !(data.scores && sig.exit[i - 1])) sell.push(s); // luật điểm: chỉ báo phiên vừa rơi xuống dưới 70
    });
    return { buy: buy, sell: sell, time: lastT };
  }

  // Kế hoạch lệnh cho một mã vừa báo mua (khớp ở phiên sau): khối lượng đề xuất và mức cắt lỗ dự kiến theo cùng thiết lập
  // với backtest. opts: { equity (giá trị danh mục hiện tại), positionPct, sizing, riskPct, stopLoss, atrStop, costs, band }.
  // Trả { price, shares, value, stop, ceiling } hoặc null (giá ≤ 0). ceiling = giá trần ước tính phiên sau (mở cửa ở trần thì
  // backtest coi như không mua được).
  function orderPlan(bars, opts) {
    const i = bars.length - 1;
    const b = bars[i];
    if (!b || !(b.close > 0)) return null;
    const costs = Object.assign({}, bt.DEFAULT_COSTS, opts.costs || {});
    const eqv = opts.equity > 0 ? opts.equity : 0;
    let budget = eqv * Math.min(1, Math.max(0.01, opts.positionPct || 0.1));
    const atr = (opts.sizing === 'vol' || opts.atrStop > 0)
      ? ind.atr(bars.map(function (x) { return x.high; }), bars.map(function (x) { return x.low; }), bars.map(function (x) { return x.close; }), 20)[i] : null;
    if (opts.sizing === 'vol' && atr > 0) budget = Math.min(budget, eqv * (opts.riskPct || 0.01) / (2 * atr / b.close));
    const shares = bt.maxShares(budget, b.close, costs);
    const stops = [];
    if (opts.stopLoss > 0) stops.push(b.close * (1 - opts.stopLoss));
    if (opts.atrStop > 0 && atr > 0) stops.push(b.close - opts.atrStop * atr);
    const band = bandAt(opts.band, b.time + 5 * 86400); // phiên sau: từ nến 23/12/2026 phiên kế là 28/12 trên HOSE
    return { price: b.close, shares: shares, value: shares * b.close * costs.unit, stop: stops.length ? Math.max.apply(null, stops) : null,
      ceiling: band > 0 ? b.close * (1 + band) : null };
  }

  // ---------- Chiến lược đã lưu ----------
  // all = toàn bộ cổ phiếu. hnx giữ cho chiến lược đã lưu: từ 28/12/2026 là nhóm 299 mã chuyển từ HNX sang HOSE.
  const UNIVERSES = ['symbol', 'vn30', 'hose', 'hnx', 'upcom', 'all'];
  const PERIODS = [1, 3, 5];
  const MARKET_MAS = [0, 50, 100, 200];

  // Chuẩn hóa cấu hình lưu (Supabase cột config hoặc localStorage). Lỗi → QuantError.
  function normalizeConfig(raw) {
    raw = raw || {};
    const out = { v: 1, mode: raw.mode === 'rules' ? 'rules' : 'preset' };
    if (out.mode === 'rules') out.rules = cleanRules(raw.rules);
    else {
      const st = bt.STRATEGIES[raw.strategy];
      if (!st) throw new QuantError('Chưa chọn chiến lược hợp lệ.');
      const params = bt.defaultParams(raw.strategy);
      st.params.forEach(function (d) {
        const v = raw.params ? raw.params[d.key] : undefined;
        if (v == null || v === '') return;
        if (d.options) { if (d.options.some(function (o) { return o[0] === v; })) params[d.key] = v; return; }
        const n = Number(v);
        if (!isFinite(n) || n < d.min || n > d.max) throw new QuantError(d.label + ' phải trong khoảng ' + d.min + '–' + d.max + '.');
        params[d.key] = n;
      });
      const bad = st.validate && st.validate(params);
      if (bad) throw new QuantError(bad);
      out.strategy = raw.strategy;
      out.params = params;
    }
    out.universe = UNIVERSES.indexOf(raw.universe) >= 0 ? raw.universe : 'vn30';
    if (out.universe === 'symbol') {
      const s = String(raw.symbol || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(s)) throw new QuantError('Nhập mã cổ phiếu hợp lệ, ví dụ HPG.');
      out.symbol = s;
    }
    const capital = Math.round(Number(raw.capital));
    if (!(capital >= 1e6 && capital <= 1e12)) throw new QuantError('Vốn ban đầu từ 1 triệu đến 1.000 tỷ đồng.');
    out.capital = capital;
    const maxPos = Math.round(Number(raw.maxPositions));
    out.maxPositions = out.universe === 'symbol' ? 1 : (maxPos >= 1 && maxPos <= 30 ? maxPos : 10);
    const pp = Number(raw.positionPct);
    out.positionPct = out.universe === 'symbol' ? 100 : (pp >= 1 && pp <= 100 ? pp : 10);
    const pct = function (v, label, max) {
      if (v == null || v === '') return 0;
      const n = Number(v);
      if (!isFinite(n) || n < 0 || n > max) throw new QuantError(label + ' phải từ 0 đến ' + max + '%.');
      return n;
    };
    out.stopLoss = pct(raw.stopLoss, 'Cắt lỗ', 99);
    out.byScore = Number(raw.byScore) === 2 ? 2 : raw.byScore && raw.byScore !== '0' ? 1 : 0; // 2 = bỏ thêm mã nên để sau; // lọc theo điểm (chỉ chứng khoán VN); để trống cắt lỗ thì lấy 7% như VST.edge.SELL
    if (out.byScore && !out.stopLoss) out.stopLoss = 7;
    out.takeProfit = pct(raw.takeProfit, 'Chốt lời', 1000);
    out.trailStop = pct(raw.trailStop, 'Cắt lỗ động', 99);
    out.marketMa = MARKET_MAS.indexOf(Number(raw.marketMa)) >= 0 ? Number(raw.marketMa) : 0;
    out.marketExit = !!(out.marketMa && raw.marketExit && raw.marketExit !== '0');
    out.sizing = raw.sizing === 'vol' ? 'vol' : 'equal';
    const ak = raw.atrStop == null || raw.atrStop === '' ? 0 : Number(raw.atrStop);
    if (!isFinite(ak) || ak < 0 || ak > 10) throw new QuantError('Cắt lỗ theo ATR phải từ 0 đến 10 lần.');
    out.atrStop = ak;
    // Mua bán từng phần: để mặc định thì mua một lần, bán một lần.
    const ip = Math.round(Number(raw.inParts));
    out.inParts = ip >= 2 && ip <= 4 ? ip : 1;
    const is = raw.inStep == null || raw.inStep === '' ? 5 : Number(raw.inStep);
    if (out.inParts > 1 && !(isFinite(is) && Math.abs(is) >= 0.5 && Math.abs(is) <= 50)) throw new QuantError('Mua phần kế khi giá đổi từ 0,5 đến 50% (số âm: khi giá giảm).');
    out.inStep = out.inParts > 1 ? is : 0;
    if (out.inStep < 0 && out.stopLoss && -out.inStep >= out.stopLoss) throw new QuantError('Mua thêm khi giảm ' + -out.inStep + '% nhưng cắt lỗ ' + out.stopLoss + '%: chưa kịp mua thêm đã cắt lỗ. Giảm bước mua thêm hoặc nới cắt lỗ.');
    out.outAt = pct(raw.outAt, 'Bán bớt khi lãi', 1000);
    const op = Number(raw.outPct), ot = Math.round(Number(raw.outTimes));
    out.outPct = out.outAt ? (op >= 10 && op <= 90 ? op : 50) : 0;
    out.outTimes = out.outAt ? (ot >= 1 && ot <= 3 ? ot : 1) : 0;
    out.outEven = !!(out.outAt && raw.outEven && raw.outEven !== '0');
    out.period = PERIODS.indexOf(Number(raw.period)) >= 0 ? Number(raw.period) : 3;
    const mv = Number(raw.minValue);
    out.minValue = mv >= 0 && mv <= 1000 ? mv : 5;
    out.rankBy = raw.rankBy === 'liquidity' ? 'liquidity' : raw.rankBy === 'prio' && out.byScore ? 'prio' : 'momentum'; // prio: VST.edge.prioRows, chỉ khi lọc theo điểm
    return out;
  }

  function describe(cfg) {
    const risk = [];
    if (cfg.byScore) risk.push('chỉ mua mã từ 80 điểm' + (cfg.byScore === 2 ? ' và không thuộc nhóm để sau' : '') + ', bán khi điểm dưới 70');
    if (cfg.trailStop) risk.push('cắt lỗ động ' + cfg.trailStop + '%');
    if (cfg.atrStop) risk.push('cắt lỗ ' + cfg.atrStop + ' ATR');
    if (cfg.sizing === 'vol') risk.push('chia vốn theo biến động');
    if (cfg.inParts > 1) risk.push('mua ' + cfg.inParts + ' phần, phần kế khi giá ' + (cfg.inStep > 0 ? 'tăng ' : 'giảm ') + Math.abs(cfg.inStep) + '%');
    if (cfg.outAt) risk.push('bán bớt ' + cfg.outPct + '% khi lãi ' + cfg.outAt + '%' + (cfg.outTimes > 1 ? ' (tối đa ' + cfg.outTimes + ' lần)' : '') + (cfg.outEven ? ', về giá vốn thì bán hết' : ''));
    if (cfg.marketMa) risk.push('chỉ mua khi chỉ số trên MA' + cfg.marketMa + (cfg.marketExit ? ', bán hết khi thủng' : ''));
    const tail = risk.length ? ' Quản lý rủi ro: ' + risk.join(', ') + '.' : '';
    if (cfg.mode === 'rules') return 'Mua: ' + describeSide(cfg.rules.entry) + '. Bán: ' + describeSide(cfg.rules.exit) + '.' + tail;
    const st = bt.STRATEGIES[cfg.strategy];
    return st.no + '. ' + st.name + ' (' + st.params.map(function (d) { return d.label + ' ' + cfg.params[d.key]; }).join(', ') + ')' + (tail ? '.' + tail : '');
  }

  // Cấu hình danh mục giả lập (paper_portfolios.config, js/paper.js) từ chiến lược có sẵn. Chiến lược tự ghép → null.
  function toPaperConfig(cfg, symbols, startDate, capital) {
    if (cfg.mode !== 'preset') return null;
    return {
      strategy: cfg.strategy, params: Object.assign({}, cfg.params), symbols: symbols.slice(),
      capital: capital, start: startDate, stopLoss: cfg.stopLoss || 0, takeProfit: cfg.takeProfit || 0, direction: 'long',
      trailStop: cfg.trailStop || 0, atrStop: cfg.atrStop || 0, marketMa: cfg.marketMa || 0, marketExit: !!cfg.marketExit,
    };
  }

  VST.quant = {
    QuantError: QuantError,
    OPERANDS: OPERANDS,
    OPS: OPS,
    WHEN: WHEN,
    MAX_CONDS: MAX_CONDS,
    ruleStrategyOk: ruleStrategyOk,
    rulesNeedIndex: rulesNeedIndex,
    scaleWarnings: scaleWarnings,
    condLabel: condLabel,
    TEMPLATES: TEMPLATES,
    LIBRARY: LIBRARY,
    FACTORS: FACTORS,
    HISTORY_FACTORS: HISTORY_FACTORS,
    hasHistoryWeight: hasHistoryWeight,
    trendScore: trendScore,
    UNIVERSES: UNIVERSES,
    MARKET_MAS: MARKET_MAS,
    REBALANCE: REBALANCE,
    cleanRules: cleanRules,
    cleanOperand: cleanOperand,
    ruleSignals: ruleSignals,
    rulesLookback: rulesLookback,
    describeSide: describeSide,
    operandLabel: operandLabel,
    signalFn: signalFn,
    portfolio: portfolio,
    equalWeight: equalWeight,
    summary: summary,
    monteCarlo: monteCarlo,
    consistency: consistency,
    regimeSplit: regimeSplit,
    breakdown: breakdown,
    blend: blend,
    stockOk: stockOk,
    optCandidates: optCandidates,
    optRuleCandidates: optRuleCandidates,
    wfoSplits: wfoSplits,
    optScore: optScore,
    chainEquity: chainEquity,
    sortino: sortino,
    sliceMetrics: sliceMetrics,
    edge: edge,
    marketTrend: marketTrend,
    atCeiling: atCeiling,
    floorLocked: floorLocked,
    drawdownSeries: drawdownSeries,
    yearlyReturns: yearlyReturns,
    walkForward: walkForward,
    priceFactors: priceFactors,
    zscores: zscores,
    combine: combine,
    cleanWeights: cleanWeights,
    snapshotFactors: snapshotFactors,
    rotation: rotation,
    currentScores: currentScores,
    todaySignals: todaySignals,
    orderPlan: orderPlan,
    normalizeConfig: normalizeConfig,
    describe: describe,
    toPaperConfig: toPaperConfig,
    avgValue: avgValue,
  };
})(typeof window !== 'undefined' ? window : globalThis);
