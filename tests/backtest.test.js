// Kiểm thử phần tính phí, lô 100, T+2 và mô phỏng trong js/backtest.js.
// Chạy: `node tests/backtest.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/indicators.js'));
    require(path.join(__dirname, '../js/backtest.js'));
  }
  const bt = window.VST.backtest;
  const results = [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + expected + ', nhận ' + actual);
  }
  function near(actual, expected, eps, msg) {
    if (!(Math.abs(actual - expected) <= eps)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + expected + ', nhận ' + actual);
  }

  // Tạo nến giả: mỗi phần tử [open, close], high/low tự suy ra, time cách nhau 1 ngày.
  function mkBars(rows) {
    return rows.map(function (r, i) {
      return { time: 1700000000 + i * 86400, open: r[0], close: r[1], high: Math.max(r[0], r[1]), low: Math.min(r[0], r[1]), volume: 1000 };
    });
  }
  function flags(n, idx) {
    const a = new Array(n).fill(false);
    idx.forEach(function (i) { a[i] = true; });
    return a;
  }

  // ---------- Phí và thuế ----------

  test('Phí mua 0,15% trên giá trị khớp', function () {
    const r = bt.buyCost(25.5, 100);          // 25,5 nghìn × 100 cp = 2.550.000 đ
    eq(r.value, 2550000, 'giá trị');
    eq(r.fee, 3825, 'phí');
    eq(r.total, 2553825, 'tổng tiền trả');
  });

  test('Bán: trừ phí 0,15% và thuế 0,1%', function () {
    const r = bt.sellProceeds(30, 100);       // 3.000.000 đ
    eq(r.fee, 4500, 'phí bán');
    eq(r.tax, 3000, 'thuế bán');
    eq(r.net, 2992500, 'thực nhận');
  });

  test('Phí, thuế chỉnh được', function () {
    const c = { buyFee: 0.001, sellFee: 0.002, sellTax: 0.001 };
    eq(bt.buyCost(10, 1000, c).fee, 10000);
    const s = bt.sellProceeds(10, 1000, c);
    eq(s.fee, 20000);
    eq(s.tax, 10000);
    eq(s.net, 9970000);
  });

  test('Giá lẻ không sinh sai số tiền (làm tròn đến đồng)', function () {
    const r = bt.buyCost(23.45, 300);
    eq(r.value, 7035000);
    eq(Number.isInteger(r.fee), true, 'phí là số nguyên');
  });

  // ---------- Lô 100 ----------

  test('Mua theo lô 100, không vượt quá tiền mặt', function () {
    eq(bt.maxShares(10000000, 25.5), 300); // 10tr / (25.500 × 1,0015) ≈ 391 → 300
    eq(bt.maxShares(10000000, 10), 900);   // ≈ 998 → 900
  });

  test('Đủ tiền đúng 1 lô (tính cả phí) thì mua, thiếu 1 đồng thì không', function () {
    eq(bt.maxShares(2553825, 25.5), 100);
    eq(bt.maxShares(2553824, 25.5), 0);
  });

  // ---------- T+2 ----------

  test('T+2: mua phiên k, chỉ bán được từ phiên k+2', function () {
    eq(bt.canSell(5, 5), false);
    eq(bt.canSell(5, 6), false);
    eq(bt.canSell(5, 7), true);
    eq(bt.canSell(5, 6, 1), true, 'đổi thành T+1');
  });

  test('Vào lệnh ở giá mở cửa phiên sau tín hiệu', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11], [12, 12], [13, 13], [14, 14]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(6, [1]), exit: flags(6, []) } });
    eq(r.trades[0].entryIndex, 2);
    eq(r.trades[0].entryPrice, 11, 'giá mua = giá mở cửa phiên 2');
  });

  test('Tín hiệu bán ngay phiên mua bị hoãn đến T+2', function () {
    // Tín hiệu mua phiên 1 → mua phiên 2. Tín hiệu bán phiên 2 → nếu không có T+2 sẽ bán phiên 3,
    // nhưng phải chờ tới phiên 4.
    const bars = mkBars([[10, 10], [10, 10], [11, 11], [12, 12], [13, 13], [14, 14], [15, 15]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(7, [1]), exit: flags(7, [2]) } });
    eq(r.trades.length, 1);
    eq(r.trades[0].entryIndex, 2);
    eq(r.trades[0].exitIndex, 4, 'bán ở phiên k+2');
    eq(r.trades[0].exitPrice, 13);
    eq(r.trades[0].sessions, 2);
  });

  test('Tín hiệu bán sau khi cổ phiếu đã về thì bán ngay phiên sau', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11], [12, 12], [13, 13], [14, 14], [15, 15]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(7, [1]), exit: flags(7, [4]) } });
    eq(r.trades[0].exitIndex, 5);
  });

  test('Cắt lỗ trong 2 phiên đầu vẫn phải chờ T+2', function () {
    // Mua phiên 1 ở giá 10, phiên 1 đóng cửa 8 (−20%) → cắt lỗ 10% kích hoạt nhưng bán sớm nhất phiên 3.
    const bars = mkBars([[10, 10], [10, 8], [8, 7], [7, 9], [9, 9]]);
    const r = bt.run(bars, { capital: 10e6, stopLoss: 0.1, signals: { entry: flags(5, [0]), exit: flags(5, []) } });
    eq(r.trades[0].entryIndex, 1);
    eq(r.trades[0].exitIndex, 3);
    eq(r.trades[0].reason, 'stop');
    eq(r.trades[0].exitPrice, 7);
  });

  test('Chốt lời theo %', function () {
    const bars = mkBars([[10, 10], [10, 10], [10, 10], [10, 12], [12, 12], [12, 12]]);
    const r = bt.run(bars, { capital: 10e6, takeProfit: 0.15, signals: { entry: flags(6, [0]), exit: flags(6, []) } });
    eq(r.trades[0].reason, 'take');
    eq(r.trades[0].exitIndex, 4);
  });

  test('Lãi/lỗ và tiền mặt cuối cùng đã trừ đủ phí, thuế', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11], [12, 12], [12, 12]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(5, [0]), exit: flags(5, [2]) } });
    const t = r.trades[0];
    eq(t.shares, 900);
    eq(t.cost, 9013500, 'mua 900 cp × 10.000 + phí 13.500');
    eq(t.exitPrice, 12);
    eq(t.proceeds, 10773000, 'bán 10.800.000 − phí 16.200 − thuế 10.800');
    eq(t.pnl, 1759500);
    eq(r.cash, 11759500);
    eq(r.equity[r.equity.length - 1].value, 11759500);
  });

  test('Không mở vị thế ở phiên cuối, vị thế đang mở được đánh dấu', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(3, [0, 2]), exit: flags(3, []) } });
    eq(r.trades.length, 1);
    eq(r.trades[0].open, true);
  });

  test('Lệnh chờ phiên tới: tín hiệu mua ở phiên cuối', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11]]);
    const r = bt.run(bars, { capital: 10e6, signals: { entry: flags(3, [2]), exit: flags(3, []) } });
    eq(r.trades.length, 0);
    eq(r.pending && r.pending.side, 'buy');
  });

  test('Lệnh chờ phiên tới: bán, hoặc chờ T+2', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11], [12, 12]]);
    let r = bt.run(bars, { capital: 10e6, signals: { entry: flags(4, [0]), exit: flags(4, [3]) } });
    eq(r.pending.side, 'sell');
    eq(r.pending.reason, 'signal');
    eq(!!r.pending.waiting, false);
    // Mua ở phiên 1, tín hiệu bán ở phiên 1 → phiên 2 chưa bán được (T+2), lệnh còn chờ.
    r = bt.run(bars.slice(0, 2), { capital: 10e6, signals: { entry: flags(2, [0]), exit: flags(2, [1]) } });
    eq(r.pending.side, 'sell');
    eq(r.pending.waiting, true);
  });

  test('Bắt đầu ở phiên cuối: chưa giao dịch, vẫn có lệnh chờ', function () {
    const bars = mkBars([[10, 10], [10, 10], [11, 11]]);
    const r = bt.run(bars, { capital: 10e6, startIndex: 2, signals: { entry: flags(3, [2]), exit: flags(3, []) } });
    eq(r.equity.length, 1);
    eq(r.equity[0].value, 10e6);
    eq(r.pending.side, 'buy');
  });

  // ---------- Chỉ báo & chiến lược Supertrend, MACD, DMI/ADX ----------

  // Giá giảm đều 30 phiên rồi tăng đều 30 phiên (cao/thấp ±1%).
  function vBars() {
    const c = [];
    for (let i = 0; i < 30; i++) c.push(50 - i);
    for (let i = 0; i < 30; i++) c.push(21 + i);
    return c.map(function (x, i) {
      return { time: 1700000000 + i * 86400, open: x, close: x, high: x * 1.01, low: x * 0.99, volume: 1000 };
    });
  }
  const ind = window.VST.indicators;
  const col = function (bars, k) { return bars.map(function (b) { return b[k]; }); };

  test('ATR: biên độ cố định', function () {
    const h = [11, 11, 11, 11, 11], l = [9, 9, 9, 9, 9], c = [10, 10, 10, 10, 10];
    const a = ind.atr(h, l, c, 3);
    eq(a[2], null);
    near(a[3], 2, 1e-12);
    near(a[4], 2, 1e-12);
  });

  test('Supertrend: giảm rồi tăng thì đổi hướng một lần', function () {
    const b = vBars();
    const st = ind.supertrend(col(b, 'high'), col(b, 'low'), col(b, 'close'), 5, 2);
    eq(st.dir[25], -1, 'đang giảm');
    eq(st.dir[59], 1, 'đang tăng');
    let flips = 0;
    for (let i = 26; i < 60; i++) if (st.dir[i] !== st.dir[i - 1]) flips++;
    eq(flips, 1, 'số lần đổi hướng');
    if (!(st.line[59] < b[59].close)) throw new Error('xu hướng tăng: đường nằm dưới giá');
  });

  test('DMI/ADX: xu hướng tăng thì +DI > −DI, ADX cao', function () {
    const b = vBars();
    const d = ind.dmi(col(b, 'high'), col(b, 'low'), col(b, 'close'), 5);
    if (!(d.minus[25] > d.plus[25])) throw new Error('đoạn giảm: −DI phải lớn hơn');
    if (!(d.plus[59] > d.minus[59])) throw new Error('đoạn tăng: +DI phải lớn hơn');
    if (!(d.adx[59] > 25)) throw new Error('ADX phải cao, nhận ' + d.adx[59]);
  });

  test('Chiến lược Supertrend, MACD, DMI báo mua sau khi giá đảo chiều tăng', function () {
    const b = vBars();
    [['supertrend', { period: 5, mult: 2 }], ['macdCross', { fast: 3, slow: 6, signal: 3 }], ['dmi', { period: 5, adxMin: 0 }]].forEach(function (x) {
      const st = bt.STRATEGIES[x[0]];
      const p = Object.assign(bt.defaultParams(x[0]), x[1]);
      const sig = st.signals(b, p);
      const buy = sig.entry.indexOf(true);
      if (!(buy >= 30 && buy < 45)) throw new Error(st.name + ': phiên mua đầu tiên ' + buy);
      const r = bt.run(b, { capital: 10e6, strategy: x[0], params: x[1] });
      if (!(r.equity[r.equity.length - 1].value > 10e6)) throw new Error(st.name + ': phải có lãi');
    });
  });

  test('MACD: chỉ mua khi MACD dưới 0', function () {
    const b = vBars();
    const p = Object.assign(bt.defaultParams('macdCross'), { fast: 3, slow: 6, signal: 3, zone: 'below' });
    const sig = bt.STRATEGIES.macdCross.signals(b, p);
    const m = ind.macd(col(b, 'close'), 3, 6, 3);
    sig.entry.forEach(function (v, i) { if (v && !(m.macd[i] < 0)) throw new Error('mua khi MACD ≥ 0 ở phiên ' + i); });
  });

  test('DMI: ngưỡng ADX lọc bớt tín hiệu', function () {
    const b = vBars();
    const all = bt.STRATEGIES.dmi.signals(b, { period: 5, adxMin: 0 }).entry.filter(Boolean).length;
    const strict = bt.STRATEGIES.dmi.signals(b, { period: 5, adxMin: 60 }).entry.filter(Boolean).length;
    if (!(strict <= all)) throw new Error('lọc ADX không được tăng số tín hiệu');
  });

  // ---------- Chỉ số ----------

  test('Sụt giảm tối đa', function () {
    near(bt.maxDrawdown([100, 120, 90, 130, 65, 80]), 0.5, 1e-12);
    eq(bt.maxDrawdown([1, 2, 3]), 0);
  });

  test('Tỷ lệ thắng và profit factor', function () {
    const eqCurve = [{ time: 0, value: 100 }, { time: 86400 * 365.25, value: 121 }];
    const m = bt.metrics(eqCurve, [{ pnl: 30 }, { pnl: -10 }, { pnl: 20 }, { pnl: -5, open: true }]);
    eq(m.trades, 3);
    near(m.winRate, 2 / 3, 1e-12);
    near(m.profitFactor, 5, 1e-12);
    near(m.totalReturn, 0.21, 1e-12);
    near(m.cagr, 0.21, 1e-9);
  });

  test('Phát hiện giá rơi bất thường (dữ liệu chưa điều chỉnh)', function () {
    const g = bt.detectGaps(mkBars([[10, 10], [10, 10.5], [7.7, 7.8], [7.8, 7.3]]));
    eq(g.length, 1);
    eq(g[0].index, 2);
  });

  test('Chiến lược MA cắt nhau sinh tín hiệu mua rồi bán', function () {
    const closes = [];
    for (let i = 0; i < 30; i++) closes.push(10);
    for (let i = 0; i < 30; i++) closes.push(10 + i * 0.5);
    for (let i = 0; i < 40; i++) closes.push(24.5 - i * 0.6);
    const bars = mkBars(closes.map(function (c) { return [c, c]; }));
    const r = bt.run(bars, { capital: 10e6, strategy: 'maCross', params: { fast: 5, slow: 20 } });
    eq(r.trades.length >= 1, true, 'có giao dịch');
    eq(r.trades[0].open, false, 'đã bán khi MA cắt xuống');
    eq(r.trades[0].pnl > 0, true, 'giao dịch có lãi');
  });

  // ---------- Hợp đồng tương lai (VN30F1M) ----------
  const DERIV = { multiplier: 100000, margin: 0.2, feePerContract: 20000, taxRate: 0.001,
    contracts: [{ symbol: 'VN30F1M', name: 'x' }] };

  test('Phái sinh: phí, ký quỹ, số hợp đồng tối đa', function () {
    eq(bt.costsFor('HPG', DERIV), null, 'cổ phiếu dùng phí mặc định');
    eq(bt.isDerivative('VN30F1M', DERIV), true);
    const c = bt.costsFor('VN30F1M', DERIV);
    eq(c.lotSize, 1);
    eq(c.settleDays, 0);
    const b = bt.buyCost(1500, 2, c);
    eq(b.value, 300000000);
    eq(b.deposit, 60000000, 'ký quỹ 20%');
    eq(b.fee, 70000, 'thuế 0,01% giá trị + 20.000 đ/HĐ');
    eq(b.total, 60070000);
    eq(bt.maxShares(100e6, 1500, c), 3);
    eq(bt.maxShares(30e6, 1500, c), 0, 'không đủ ký quỹ 1 HĐ');
  });

  test('Phái sinh: lãi/lỗ theo điểm × 100.000 đ, đóng vị thế ngay phiên sau', function () {
    const c = bt.costsFor('VN30F1M', DERIV);
    const bars = mkBars([[1500, 1500], [1500, 1510], [1520, 1530], [1530, 1530]]);
    const r = bt.run(bars, { capital: 100e6, costs: c, signals: { entry: flags(4, [0]), exit: flags(4, [1]) } });
    eq(r.trades.length, 1);
    const t = r.trades[0];
    eq(t.shares, 3);
    eq(t.cost, 90105000);
    eq(t.exitIndex, 2, 'T+0: bán ngay phiên sau tín hiệu');
    eq(t.proceeds, 95894400);
    eq(t.pnl, 5789400);
    eq(r.equity[1].value, 102895000, 'giá trị = tiền + ký quỹ + lãi tạm');
    eq(r.cash, 105789400);
  });

  test('Phái sinh short: lãi khi giá giảm, đóng khi có tín hiệu mua', function () {
    const c = bt.costsFor('VN30F1M', DERIV);
    const bars = mkBars([[1500, 1500], [1500, 1490], [1480, 1470], [1470, 1470]]);
    // Tín hiệu bán ở phiên 0 → mở short phiên 1; tín hiệu mua ở phiên 1 → mua lại phiên 2.
    const r = bt.run(bars, { capital: 100e6, costs: c, direction: 'short', signals: { entry: flags(4, [1]), exit: flags(4, [0]) } });
    eq(r.trades.length, 1);
    const t = r.trades[0];
    eq(t.side, 'short');
    eq(t.shares, 3);
    eq(t.exitIndex, 2);
    // ký quỹ 90.000.000 + 3 × 20 điểm × 100.000 − phí đóng (44.400 + 60.000)
    eq(t.proceeds, 90000000 + 6000000 - 104400);
    eq(r.equity[1].value, 100e6 - 105000 + 3 * 10 * 100000, 'short lãi khi giá giảm');
  });

  test('Phái sinh short: cắt lỗ khi giá tăng; chế độ long bỏ qua tín hiệu bán', function () {
    const c = bt.costsFor('VN30F1M', DERIV);
    const bars = mkBars([[1500, 1500], [1500, 1600], [1610, 1620], [1620, 1620]]);
    const r = bt.run(bars, { capital: 100e6, costs: c, direction: 'short', stopLoss: 0.05, signals: { entry: flags(4, []), exit: flags(4, [0]) } });
    eq(r.trades[0].reason, 'stop');
    eq(r.trades[0].exitIndex, 2);
    if (!(r.trades[0].pnl < 0)) throw new Error('phải lỗ');
    const l = bt.run(bars, { capital: 100e6, costs: c, direction: 'long', signals: { entry: flags(4, []), exit: flags(4, [0]) } });
    eq(l.trades.length, 0);
    const stock = bt.run(bars, { capital: 100e6, direction: 'short', signals: { entry: flags(4, []), exit: flags(4, [0]) } });
    eq(stock.trades.length, 0, 'cổ phiếu không được bán khống');
  });

  test('Phái sinh 2 chiều: đảo vị thế long → short theo tín hiệu, lệnh chờ đúng hướng', function () {
    const c = bt.costsFor('VN30F1M', DERIV);
    const bars = mkBars([[1500, 1500], [1500, 1510], [1510, 1500], [1500, 1490], [1490, 1490]]);
    const r = bt.run(bars, { capital: 100e6, costs: c, direction: 'both', signals: { entry: flags(5, [0]), exit: flags(5, [1]) } });
    eq(r.trades.length, 2);
    eq(r.trades[0].side, 'long');
    eq(r.trades[0].exitIndex, 2);
    eq(r.trades[1].side, 'short');
    eq(r.trades[1].entryIndex, 2, 'mở short cùng phiên đóng long');
    eq(r.trades[1].open, true);
    const p = bt.run(bars, { capital: 100e6, costs: c, direction: 'both', signals: { entry: flags(5, [0, 4]), exit: flags(5, [1]) } }).pending;
    eq(p.side, 'buy');
    eq(p.close, 'short');
    eq(p.open, 'long');
  });

  // ---------- Bộ 60 chiến lược ----------
  // Nến giả ngẫu nhiên có hạt giống (lặp lại được).
  function rndBars(n, seed, base) {
    let r = seed, p = base, t = 1600000000;
    const rnd = function () { r = (r * 9301 + 49297) % 233280; return r / 233280; };
    const out = [];
    for (let i = 0; i < n; i++, t += 86400) {
      const o = p * (1 + (rnd() - 0.5) * 0.01);
      p = p * (1 + (rnd() - 0.48) * 0.04);
      out.push({ time: t, open: o, high: Math.max(o, p) * (1 + rnd() * 0.01), low: Math.min(o, p) * (1 - rnd() * 0.01),
        close: p, volume: Math.round(1e5 * (0.5 + rnd() * 2)) });
    }
    return out;
  }
  const RB = rndBars(700, 11, 25), RI = rndBars(700, 5, 1000), RV = rndBars(700, 7, 25);
  const DCOST = bt.costsFor('VN30F1M', { multiplier: 100000, margin: 0.2, feePerContract: 20000, taxRate: 0.001, contracts: [{ symbol: 'VN30F1M' }] });

  test('60 chiến lược, đánh số 1–60, nhóm A–H theo thứ tự', function () {
    const ids = Object.keys(bt.STRATEGIES);
    eq(ids.length, 60);
    ids.forEach(function (id, k) {
      const st = bt.STRATEGIES[id];
      eq(st.no, k + 1, id);
      if (!bt.GROUPS.some(function (g) { return g.id === st.group; })) throw new Error('nhóm sai: ' + id);
      if (!st.name || !st.desc) throw new Error('thiếu tên/mô tả: ' + id);
      const bad = st.validate && st.validate(bt.defaultParams(id));
      if (bad) throw new Error('tham số mặc định không hợp lệ: ' + id + ' — ' + bad);
    });
    const order = ids.map(function (id) { return bt.STRATEGIES[id].group; }).join('');
    eq(order, order.split('').sort().join(''), 'nhóm liền nhau A → H');
  });

  test('Mọi chiến lược: đủ độ dài, không dùng dữ liệu tương lai, chạy được', function () {
    Object.keys(bt.STRATEGIES).forEach(function (id) {
      const st = bt.STRATEGIES[id], p = bt.defaultParams(id);
      const full = st.signals(RB, p, { index: RI, vn30: RV });
      eq(full.entry.length, RB.length, id + ' entry');
      eq(full.exit.length, RB.length, id + ' exit');
      const k = 520;
      const part = st.signals(RB.slice(0, k), p, { index: RI.slice(0, k), vn30: RV.slice(0, k) });
      for (let i = 0; i < k; i++) {
        if (!!part.entry[i] !== !!full.entry[i] || !!part.exit[i] !== !!full.exit[i]) {
          throw new Error(id + ': tín hiệu phiên ' + i + ' thay đổi khi có thêm dữ liệu sau (nhìn trước tương lai)');
        }
      }
      bt.run(RB, { strategy: id, capital: 100e6, startIndex: 300, index: RI, vn30: RV, costs: st.derivativeOnly ? DCOST : null });
    });
  });

  test('Mẫu nến, phân kỳ, Fibonacci: thủng mức của chính mẫu hình lúc mua thì bán', function () {
    const mk = function (rows) { return rows.map(function (r, i) { return { time: 1600000000 + i * 86400, open: r[0], high: r[1], low: r[2], close: r[3], volume: 1e5 }; }); };
    const flat = [], S = bt.STRATEGIES;
    for (let i = 0; i < 30; i++) flat.push([20 - i * 0.2, 20.1 - i * 0.2, 19.7 - i * 0.2, 19.8 - i * 0.2]); // giảm đều về 14
    const eng = mk(flat.concat([[13.9, 14, 13.4, 13.5], [13.4, 14.3, 13.3, 14.2], [14.2, 14.3, 13.5, 13.6], [13.5, 13.6, 13.0, 13.2]]));
    const e = S.engulfing.signals(eng, bt.defaultParams('engulfing'));
    eq(e.entry[31], true, 'nhấn chìm sau nhịp giảm'); eq(e.exit[32], false); eq(e.exit[33], true, 'đóng cửa dưới đáy mẫu nến 13,3');
    eq(S.engulfing.signals(eng, { exitMa: 20, fall: 0 }).entry[31], true);
    const ham = mk(flat.concat([[14, 14.05, 13.0, 14.02], [14.1, 14.4, 14.0, 14.3], [14.2, 14.3, 13.2, 13.3], [13.2, 13.3, 12.7, 12.8]]));
    const h = S.hammer.signals(ham, bt.defaultParams('hammer'));
    eq(h.entry[31], true, 'nến búa được xác nhận'); eq(h.exit[32], false, 'còn trên đáy nến búa'); eq(h.exit[33], true, 'thủng đáy nến búa 13,0');
  });

  test('Nhóm H: có tín hiệu mua và bán trên chuỗi có xu hướng', function () {
    const need = { retest: 1, calmHigh: 1, ttmSqueeze: 1, darvas: 1, holyGrail: 1, double7: 1, turtleSoup: 1, highTight: 1 }, got = {};
    for (let k = 1; k <= 30; k++) {
      let r = k * 97, p = 20; const bars = [], rnd = function () { r = (r * 9301 + 49297) % 233280; return r / 233280; };
      for (let i = 0; i < 900; i++) { const vol = 0.006 + 0.02 * Math.pow(Math.sin(i / 40 + k), 2), o = p; p *= 1 + (rnd() - 0.46) * vol * 2; bars.push({ time: 1500000000 + i * 86400, open: o, high: Math.max(o, p) * (1 + rnd() * vol / 3), low: Math.min(o, p) * (1 - rnd() * vol / 3), close: p, volume: 1e5 * (1 + rnd()) }); }
      Object.keys(need).forEach(function (id) { const s = bt.STRATEGIES[id].signals(bars, bt.defaultParams(id)), g = got[id] || (got[id] = [0, 0]); g[0] += s.entry.filter(Boolean).length; g[1] += s.exit.filter(Boolean).length; });
    }
    Object.keys(need).forEach(function (id) { if (!(got[id][0] > 0 && got[id][1] > 0)) throw new Error(id + ' ' + got[id]); });
  });

  test('Hộp Darvas: vượt đỉnh hộp thì mua, thủng đáy hộp thì bán', function () {
    const c = []; for (let i = 0; i < 30; i++) c.push(10 + i * 0.05); // đỉnh 11,45
    c.push(12, 11.8, 11.7, 11.6, 11.7, 11.75, 11.8, 12.3, 12.4, 11.5);
    const b = c.map(function (v, i) { return { time: 1600000000 + i * 86400, open: v, high: v + 0.05, low: v - 0.05, close: v, volume: 1e5 }; });
    const s = bt.STRATEGIES.darvas.signals(b, { high: 20, confirm: 3 });
    eq(s.entry.indexOf(true), 37, 'đóng cửa 12,3 trên đỉnh hộp 12,05'); eq(s.exit.indexOf(true), 39, 'đóng cửa 11,5 dưới đáy hộp 11,55');
  });

  test('Chiến lược cần VN-Index: không có chỉ số thì không có tín hiệu', function () {
    ['relStrength', 'marketFilter'].forEach(function (id) {
      const st = bt.STRATEGIES[id];
      eq(st.needsIndex, true);
      const none = st.signals(RB, bt.defaultParams(id), {});
      eq(none.entry.filter(Boolean).length, 0, id);
      const withIdx = st.signals(RB, bt.defaultParams(id), { index: RI });
      if (!withIdx.entry.some(Boolean)) throw new Error(id + ' không có tín hiệu khi có VN-Index');
    });
  });

  test('Gap tăng: mua khi gap, bán khi lấp gap', function () {
    const bars = [
      { time: 1, open: 10, high: 10.2, low: 9.8, close: 10, volume: 1 },
      { time: 2, open: 10.5, high: 10.9, low: 10.4, close: 10.8, volume: 1 }, // gap tăng: đáy 10,4 > đỉnh 10,2
      { time: 3, open: 10.8, high: 10.9, low: 10.5, close: 10.6, volume: 1 },
      { time: 4, open: 10.5, high: 10.5, low: 10.0, close: 10.1, volume: 1 }, // đóng cửa dưới 10,2 → lấp gap
    ];
    const s = bt.STRATEGIES.gap.signals(bars, bt.defaultParams('gap'));
    eq(s.entry.join(), 'false,true,false,false');
    eq(s.exit.join(), 'false,false,false,true');
  });

  test('Hiệu ứng cuối tháng: mua phiên đầu từ ngày 25, bán phiên đầu từ ngày 5 tháng sau', function () {
    const day = function (y, m, d) { return { time: Date.UTC(y, m - 1, d) / 1000 - 7 * 3600 + 2 * 3600, open: 1, high: 1, low: 1, close: 1, volume: 1 }; };
    const bars = [day(2026, 3, 24), day(2026, 3, 26), day(2026, 3, 27), day(2026, 4, 2), day(2026, 4, 6), day(2026, 4, 7)];
    const s = bt.STRATEGIES.seasonal.signals(bars, bt.defaultParams('seasonal'));
    eq(s.entry.join(), 'false,true,false,false,false,false');
    eq(s.exit.join(), 'false,false,false,false,true,false');
  });

  test('Chỉ báo mới: biên giá trị hợp lệ', function () {
    const ind = window.VST.indicators;
    const h = RB.map(function (b) { return b.high; }), l = RB.map(function (b) { return b.low; }), c = RB.map(function (b) { return b.close; });
    const st = ind.stochastic(h, l, c, 14, 3, 3);
    st.k.forEach(function (v) { if (v != null && (v < 0 || v > 100)) throw new Error('%K ngoài 0–100'); });
    ind.williamsR(h, l, c, 14).forEach(function (v) { if (v != null && (v < -100 || v > 0)) throw new Error('%R ngoài −100–0'); });
    eq(ind.highest([1, 3, 2, 5, 4], 2).join(), ',3,3,5,5');
    eq(ind.lowest([1, 3, 2, 5, 4], 3).join(), ',,1,2,2');
    eq(ind.obv([1, 2, 1, 1], [5, 7, 3, 9]).join(), '0,7,4,4');
    const ps = ind.psar([10, 11, 12, 13, 12, 10, 9], [9, 10, 11, 12, 10, 9, 8]);
    eq(ps.dir[3], 1, 'SAR tăng');
    eq(ps.dir[6], -1, 'SAR lật xuống khi giá giảm');
  });

  test('Tối ưu tham số: lưới, kẹp min/max, giới hạn tổ hợp, khớp với run()', function () {
    const g = bt.optGrid('maCross', [{ key: 'fast', from: 5, to: 15, step: 5 }, { key: 'slow', from: 20, to: 40, step: 10 }]);
    eq(g.length, 9);
    eq(JSON.stringify(g[0]), '{"fast":5,"slow":20}');
    eq(bt.optGrid('maCross', [{ key: 'fast', from: 0, to: 3, step: 1 }]).map(function (x) { return x.fast; }).join(), '2,3', 'kẹp theo min');
    ['type'].forEach(function (k) {
      try { bt.optGrid('maCross', [{ key: k, from: 1, to: 2, step: 1 }]); throw new Error('phải lỗi'); } catch (e) { if (e.name !== 'BacktestError') throw e; }
    });
    try { bt.optGrid('maCross', [{ key: 'fast', from: 2, to: 250, step: 1 }, { key: 'slow', from: 3, to: 400, step: 1 }]); throw new Error('phải lỗi'); }
    catch (e) { if (!/Quá nhiều tổ hợp/.test(e.message)) throw e; }
    try { bt.optGrid('maCross', []); throw new Error('phải lỗi'); } catch (e) { if (e.name !== 'BacktestError') throw e; }
    const rows = bt.optimize(RB, { strategy: 'maCross', params: { type: 'sma' }, capital: 100e6, startIndex: 300, by: 'totalReturn' },
      [{ key: 'fast', from: 5, to: 25, step: 10 }, { key: 'slow', from: 10, to: 30, step: 10 }]);
    eq(rows.length, 9);
    const ranked = rows.filter(function (r) { return r.rank != null; });
    for (let i = 1; i < ranked.length; i++) if (ranked[i].metrics.totalReturn > ranked[i - 1].metrics.totalReturn) throw new Error('sai thứ tự');
    const top = ranked[0];
    const direct = bt.run(RB, { strategy: 'maCross', params: Object.assign({ type: 'sma' }, top.params), capital: 100e6, startIndex: 300 });
    eq(top.metrics.finalValue, bt.metrics(direct.equity, direct.trades).finalValue, 'cùng kết quả với run()');
  });

  test('Xếp hạng: đủ 60 dòng, sắp đúng chiều theo từng tiêu chí', function () {
    const rows = bt.rank(RB, { capital: 100e6, startIndex: 300, index: RI });
    eq(rows.length, 60);
    ['basis', 'orb'].forEach(function (id) {
      const r = rows.find(function (x) { return x.id === id; });
      if (!/hợp đồng tương lai/.test(r.error)) throw new Error(id + ': cổ phiếu phải báo chỉ dùng cho phái sinh');
    });
    const ranked = rows.filter(function (r) { return r.rank != null; });
    for (let i = 1; i < ranked.length; i++) {
      if (ranked[i].metrics.totalReturn > ranked[i - 1].metrics.totalReturn) throw new Error('sai thứ tự lợi nhuận');
      eq(ranked[i].rank, i + 1);
    }
    rows.slice(ranked.length).forEach(function (r) { eq(r.rank, null); });
    bt.sortRank(rows, 'maxDrawdown');
    const dd = rows.filter(function (r) { return r.rank != null; }).map(function (r) { return r.metrics.maxDrawdown; });
    for (let i = 1; i < dd.length; i++) if (dd[i] < dd[i - 1]) throw new Error('sụt giảm phải tăng dần');
    const one = bt.rank(RB, { capital: 100e6, startIndex: 300, ids: ['maCross', 'rsi'], params: { maCross: { fast: 5, slow: 20 } } });
    eq(one.length, 2);
    const direct = bt.run(RB, { strategy: 'maCross', params: { fast: 5, slow: 20, type: 'sma' }, capital: 100e6, startIndex: 300 });
    const r = one.find(function (x) { return x.id === 'maCross'; });
    eq(r.metrics.finalValue, bt.metrics(direct.equity, direct.trades).finalValue, 'dùng tham số truyền vào');
  });

  // ---------- Nhóm G: phái sinh ----------
  // Nến 15 phút giờ VN: phiên sáng 9:00–11:30, chiều 13:00–14:45. px(ngày, phút trong ngày) = [mở, cao, thấp, đóng].
  function intraday(days) {
    const out = [];
    days.forEach(function (rows, d) {
      const base = Date.UTC(2026, 0, 5 + d) / 1000 - 7 * 3600;
      rows.forEach(function (r) {
        out.push({ time: base + r[0] * 60, open: r[1], high: r[2], low: r[3], close: r[4], volume: 100 });
      });
    });
    return out;
  }
  const H = function (h, m) { return h * 60 + (m || 0); };

  test('ORB: vùng 30 phút đầu, mua khi vượt đỉnh, bán khi thủng đáy, chốt cuối phiên', function () {
    const bars = intraday([[
      [H(9), 1300, 1305, 1298, 1302], [H(9, 15), 1302, 1306, 1299, 1301], // vùng: cao 1306, thấp 1298
      [H(9, 30), 1301, 1305, 1300, 1304],
      [H(9, 45), 1304, 1310, 1303, 1308],   // vượt 1306 → mua
      [H(10), 1308, 1312, 1307, 1311],      // không lặp tín hiệu
      [H(13), 1311, 1311, 1296, 1297],      // thủng 1298 → tín hiệu bán
      [H(14), 1297, 1299, 1295, 1296],      // nến kết thúc 14:15 = giờ chốt → flat
      [H(14, 15), 1296, 1297, 1294, 1295], [H(14, 30), 1295, 1296, 1294, 1295],
    ]]);
    const s = bt.STRATEGIES.orb.signals(bars, bt.defaultParams('orb'));
    eq(s.entry.map(Number).join(''), '000100000');
    eq(s.exit.map(Number).join(''), '000001000');
    eq(s.flat.map(Number).join(''), '000000111');
    const s5 = bt.STRATEGIES.orb.signals(bars, Object.assign(bt.defaultParams('orb'), { range: 15 }));
    eq(s5.entry.indexOf(true), 3, 'vùng 15 phút: đỉnh 1305, nến 9:30 đóng 1304 chưa vượt');
  });

  test('ORB trong engine: đóng vị thế ở nến sau giờ chốt, không giữ qua đêm, không mở mới cuối phiên', function () {
    const day = [
      [H(9), 1300, 1305, 1298, 1302], [H(9, 15), 1302, 1306, 1299, 1301],
      [H(9, 45), 1304, 1310, 1303, 1308],                 // mua → khớp mở cửa nến sau
      [H(10), 1309, 1312, 1307, 1311],
      [H(14), 1311, 1313, 1310, 1312],                    // flat → đóng ở mở cửa nến 14:15
      [H(14, 15), 1312.5, 1313, 1311, 1312], [H(14, 30), 1312, 1313, 1311, 1312],
    ];
    const bars = intraday([day, day]);
    const res = bt.run(bars, { strategy: 'orb', capital: 100e6, costs: DCOST, direction: 'both' });
    eq(res.trades.length, 2);
    res.trades.forEach(function (t) {
      eq(t.reason, 'eod');
      eq(t.side, 'long');
      eq(t.exitPrice, 1312.5);
      eq(Math.floor((t.entryTime + 25200) / 86400), Math.floor((t.exitTime + 25200) / 86400), 'đóng trong ngày');
    });
    eq(res.pending, null);
  });

  test('Basis: z-score của (HĐTL − VN30), cần VN30 và phí phái sinh', function () {
    const n = 40, fut = [], idx = [];
    for (let i = 0; i < n; i++) {
      const t = 1700000000 + i * 86400, v = 1300 + i;
      const b = i === 30 ? -12 : i === 35 ? 12 : (i % 2 ? 1 : -1); // basis dao động ±1, phiên 30 rẻ bất thường, phiên 35 đắt
      idx.push({ time: t, open: v, high: v, low: v, close: v, volume: 1 });
      fut.push({ time: t, open: v + b, high: v + b, low: v + b, close: v + b, volume: 1 });
    }
    const s = bt.STRATEGIES.basis.signals(fut, bt.defaultParams('basis'), { vn30: idx });
    eq(s.entry.indexOf(true), 30);
    eq(s.exit.indexOf(true), 35);
    eq(bt.STRATEGIES.basis.signals(fut, bt.defaultParams('basis'), {}).entry.some(Boolean), false);
    let msg = '';
    try { bt.run(fut, { strategy: 'basis', capital: 100e6, costs: DCOST }); } catch (e) { msg = e.message; }
    if (!/VN30/.test(msg)) throw new Error('thiếu VN30 phải báo lỗi');
    const res = bt.run(fut, { strategy: 'basis', capital: 100e6, costs: DCOST, vn30: idx });
    eq(res.trades.length, 1);
    eq(res.trades[0].entryIndex, 31);
    eq(res.trades[0].exitIndex, 36);
  });

  test('Sharpe với nến trong ngày: tính theo giá trị cuối mỗi ngày', function () {
    const daily = [100, 101, 99, 103, 104].map(function (v, i) { return { time: 1700000000 + i * 86400, value: v }; });
    const intra = [];
    daily.forEach(function (e) { intra.push({ time: e.time - 3600, value: e.value * 0.97 }, { time: e.time, value: e.value }); });
    intra[0].value = 100;
    eq(bt.metrics(intra, null).sharpe.toFixed(10), bt.metrics(daily, null).sharpe.toFixed(10));
  });

  test('Xếp hạng phái sinh: chiến lược trong ngày dùng dữ liệu riêng (opts.data)', function () {
    const day = [
      [H(9), 1300, 1305, 1298, 1302], [H(9, 15), 1302, 1306, 1299, 1301],
      [H(9, 45), 1304, 1310, 1303, 1308], [H(10), 1309, 1312, 1307, 1311],
      [H(14), 1311, 1313, 1310, 1312], [H(14, 15), 1312.5, 1313, 1311, 1312],
    ];
    const ib = intraday([day, day, day]);
    const rows = bt.rank(RB, { capital: 100e6, startIndex: 300, costs: DCOST, vn30: RV, ids: ['orb', 'basis', 'maCross'],
      data: { orb: { bars: ib, startIndex: 0 } } });
    const orb = rows.find(function (r) { return r.id === 'orb'; });
    eq(orb.error, '');
    eq(orb.closed, 3);
    const miss = bt.rank(RB, { capital: 100e6, startIndex: 300, costs: DCOST, ids: ['orb', 'basis'], data: { orb: { error: 'Không tải được nến 15 phút.' } } });
    eq(miss.find(function (r) { return r.id === 'orb'; }).error, 'Không tải được nến 15 phút.');
    if (!/VN30/.test(miss.find(function (r) { return r.id === 'basis'; }).error)) throw new Error('basis thiếu VN30 phải báo lỗi');
    eq(bt.resolutionOf('orb', { tf: '5' }), '5');
    eq(bt.resolutionOf('maCross'), 'D');
  });

  test('Cổ phiếu: buyCost giữ nguyên (deposit = giá trị)', function () {
    const b = bt.buyCost(25, 100);
    eq(b.deposit, b.value);
    eq(b.total, 2500000 + 3750);
  });

  test('monthlyReturns: lợi nhuận từng tháng theo giờ VN, tổng năm tích lũy', function () {
    // 2025-11-28 00:00 giờ VN, +1%/ngày trong 70 ngày.
    const t0 = Date.UTC(2025, 10, 28) / 1000 - 7 * 3600;
    const eq0 = [];
    let v = 100;
    for (let i = 0; i < 70; i++) { v *= 1.01; eq0.push({ time: t0 + i * 86400, value: v }); }
    const r = bt.monthlyReturns(eq0);
    eq(r.length, 2);
    eq(r[0].year, 2025);
    eq(r[0].months[9], null);
    near(r[0].months[10], 1.01 * 1.01 - 1, 1e-9); // 28→30/11 so với giá trị đầu (101)
    near(r[0].months[11], Math.pow(1.01, 31) - 1, 1e-9);
    near(r[0].total, (1 + r[0].months[10]) * (1 + r[0].months[11]) - 1, 1e-9);
    near(r[1].months[0], Math.pow(1.01, 31) - 1, 1e-9);
    eq(bt.monthlyReturns([{ time: t0, value: 1 }]).length, 0);
  });

  test('toCsv: BOM, bọc ngoặc kép ô có dấu phẩy / ngoặc kép', function () {
    eq(bt.toCsv(['a', 'b'], [['x,y', 'q"z'], [1, null]]), '\ufeffa,b\r\n"x,y","q""z"\r\n1,');
  });

  test('Trượt giá (costs.slippage): mua cao hơn, bán thấp hơn giá mở cửa', function () {
    const bars = mkBars([[10, 10], [10, 10], [10, 11], [11, 11], [11, 11], [12, 12], [12, 12]]);
    const sig = { entry: flags(7, [1]), exit: flags(7, [4]) };
    const a = bt.run(bars, { signals: sig, capital: 1e8 });
    const b = bt.run(bars, { signals: sig, capital: 1e8, costs: { slippage: 0.01 } });
    near(b.trades[0].entryPrice, 10 * 1.01, 1e-9, 'giá mua');
    near(b.trades[0].exitPrice, 12 * 0.99, 1e-9, 'giá bán');
    if (!(b.trades[0].pnl < a.trades[0].pnl)) throw new Error('lãi phải thấp hơn');
  });

  test('Cắt lỗ động và cắt lỗ ATR trong run', function () {
    const rows = [[10, 10], [10, 10], [10, 11], [11, 12], [12, 13], [13, 12.2], [12.2, 11.5], [11.5, 11], [11, 11], [11, 11]];
    const bars = mkBars(rows);
    const sig = { entry: flags(10, [1]), exit: flags(10, []) };
    const r = bt.run(bars, { signals: sig, capital: 1e8, trailStop: 0.1 });
    if (r.trades[0].reason !== 'trail') throw new Error('mong đợi trail, nhận ' + r.trades[0].reason);
    if (r.trades[0].exitIndex !== 7) throw new Error('bán phiên 7, nhận ' + r.trades[0].exitIndex);
    const flat = [];
    for (let k = 0; k < 30; k++) flat.push([10, k % 2 ? 10.2 : 9.8]);
    flat.push([9.8, 9.5], [9.5, 9], [9, 9], [9, 9]);
    const b2 = mkBars(flat);
    const r2 = bt.run(b2, { signals: { entry: flags(34, [25]), exit: flags(34, []) }, capital: 1e8, atrStop: 2 });
    if (r2.trades[0].reason !== 'stop') throw new Error('mong đợi stop theo ATR, nhận ' + r2.trades[0].reason);
  });

  test('Lọc thị trường trong run: không mua khi chỉ số dưới SMA, bán khi thủng (marketExit)', function () {
    const n = 40;
    const rows = []; for (let k = 0; k < n; k++) rows.push([10, 10]);
    const bars = mkBars(rows);
    const idx = mkBars(Array.from({ length: n }, function (_, k) { const v = k < 25 ? 1000 - k * 5 : 900 + (k - 25) * 20; return [v, v]; }));
    const r = bt.run(bars, { signals: { entry: flags(n, [12, 30]), exit: flags(n, []) }, capital: 1e8, index: idx, marketMa: 10 });
    if (r.trades.length !== 1 || r.trades[0].entryIndex !== 31) throw new Error('chỉ mua theo tín hiệu phiên 30, nhận ' + JSON.stringify(r.trades.map(function (t) { return t.entryIndex; })));
    const idx2 = mkBars(Array.from({ length: n }, function (_, k) { const v = k < 20 ? 1000 + k * 10 : 1190 - (k - 20) * 20; return [v, v]; }));
    const r2 = bt.run(bars, { signals: { entry: flags(n, [12]), exit: flags(n, []) }, capital: 1e8, index: idx2, marketMa: 5, marketExit: true });
    if (r2.trades[0].reason !== 'market') throw new Error('mong đợi bán vì thị trường, nhận ' + r2.trades[0].reason);
  });

  test('Chi phí vay (costs.carry): trừ theo ngày cho vị thế đòn bẩy / bán khống, không trừ khi mua không đòn bẩy', function () {
    const n = 30;
    const rows = []; for (let k = 0; k < n; k++) rows.push([100, 100]);
    const bars = mkBars(rows);
    const base = { buyFee: 0, sellFee: 0, sellTax: 0, settleDays: 0, shortable: true, unit: 1, lotSize: 1, feePerUnit: 0 };
    const sig = { entry: flags(n, [2]), exit: flags(n, [22]) };
    const r1 = bt.run(bars, { signals: sig, capital: 10000, costs: Object.assign({ margin: 1, carry: 0.1 }, base) });
    if (Math.abs(r1.trades[0].pnl) > 1e-6) throw new Error('không đòn bẩy không trừ chi phí vay, nhận ' + r1.trades[0].pnl);
    const r2 = bt.run(bars, { signals: sig, capital: 10000, costs: Object.assign({ margin: 0.5, carry: 0.1 }, base) });
    const t = r2.trades[0];
    const days = (bars[t.exitIndex - 1].time - bars[t.entryIndex].time) / 86400;
    const want = t.shares * 100 * 0.5 * 0.1 * days / 365;
    if (!(t.carry > 0) || Math.abs(t.carry - want) > 1e-6 || Math.abs(t.pnl + t.carry) > 1e-6) throw new Error('chi phí vay sai: ' + t.carry + ' / ' + want);
  });

  // ---------- Báo cáo ----------
  const failed = results.filter(function (r) { return !r.ok; });
  if (isNode) {
    results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' bài kiểm tra đạt.');
    process.exitCode = failed.length ? 1 : 0;
  } else {
    const esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    const el = document.getElementById('results');
    el.innerHTML = '<p class="' + (failed.length ? 'down' : 'up') + '">' + (results.length - failed.length) + '/' +
      results.length + ' bài kiểm tra đạt.</p><ul>' + results.map(function (r) {
      return '<li class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') + esc(r.name) +
        (r.ok ? '' : ' — ' + esc(r.err)) + '</li>';
    }).join('') + '</ul>';
  }
})();
