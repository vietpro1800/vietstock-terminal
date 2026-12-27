// Kiểm thử js/quant.js: bộ ghép quy tắc, backtest danh mục, xoay vòng nhân tố, kiểm chứng, cấu hình lưu.
// Chạy: `node tests/quant.test.js`.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/indicators.js'));
    require(path.join(__dirname, '../js/backtest.js'));
    require(path.join(__dirname, '../js/edge.js'));
    require(path.join(__dirname, '../js/quant.js'));
  }
  const q = window.VST.quant;
  const bt = window.VST.backtest;
  const results = [];
  const DAY = 86400;
  const T0 = 1640970000; // 01/01/2022 0h giờ VN

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + expected + ', nhận ' + actual);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }
  function throws(fn, re) {
    try { fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; }
    throw new Error('mong đợi báo lỗi');
  }

  // Nến từ chuỗi giá đóng cửa; mở cửa = đóng cửa phiên trước. Ngày liên tiếp (bỏ qua cuối tuần cho đơn giản).
  function mk(closes, start, vol) {
    return closes.map(function (c, i) {
      const o = i ? closes[i - 1] : c;
      return { time: (start || T0) + i * DAY, open: o, close: c, high: Math.max(o, c), low: Math.min(o, c), volume: vol || 1e6 };
    });
  }
  function flags(n, idx) { const a = new Array(n).fill(false); idx.forEach(function (i) { a[i] = true; }); return a; }
  // Chuỗi giá giả lập có xu hướng + dao động, hạt giống cố định.
  function walk(n, seed, drift) {
    let x = seed, p = 20;
    const out = [];
    for (let i = 0; i < n; i++) {
      x = (x * 9301 + 49297) % 233280;
      p = Math.max(1, p * (1 + drift + (x / 233280 - 0.5) * 0.04));
      out.push(Math.round(p * 100) / 100);
    }
    return out;
  }

  test('Lọc theo điểm: chỉ mua phiên từ 80 điểm, bán khi điểm dưới 70, bỏ luật bán của chiến lược', function () {
    const b = mk(new Array(30).fill(10)), f = (v) => new Float64Array(30).fill(v), sc = f(75); sc[5] = 79; sc[10] = 85; sc[20] = 69; sc[25] = NaN;
    const opt = { signals: { AAA: { entry: flags(30, [5, 10, 25]), exit: flags(30, [14]) } }, capital: 1e9, maxPositions: 1, positionPct: 1, start: b[0].time };
    const r = q.portfolio({ symbols: ['AAA'], bars: { AAA: b }, scores: { AAA: sc } }, opt).trades;
    eq(r.length, 1); eq(r[0].entryIndex, 11); eq(r[0].exitIndex, 21); eq(r[0].reason, 'score');
    eq(q.portfolio({ symbols: ['AAA'], bars: { AAA: b } }, opt).trades[0].entryIndex, 6);
    const pr = f(60); pr[10] = 40; eq(q.portfolio({ symbols: ['AAA'], bars: { AAA: b }, scores: { AAA: sc }, prios: { AAA: pr } }, opt).trades.length, 0);
    eq(q.normalizeConfig({ strategy: 'retest', capital: 1e8, byScore: 1, rankBy: 'prio' }).rankBy + q.normalizeConfig({ strategy: 'retest', capital: 1e8, rankBy: 'prio' }).rankBy, 'priomomentum');
    const b2 = mk(new Array(30).fill(10)), s2 = f(85), one = { entry: flags(30, [10]), exit: flags(30, []) }, two = { symbols: ['AAA', 'BBB'], bars: { AAA: b, BBB: b2 }, scores: { AAA: s2, BBB: s2 }, prioRank: { AAA: f(30), BBB: f(90) } };
    eq(q.portfolio(two, Object.assign({}, opt, { signals: { AAA: one, BBB: one }, rankBy: 'prio' })).trades[0].symbol, 'BBB');
    const last = f(60), drop = f(75); drop[29] = 65;
    eq(q.todaySignals({ mode: 'preset', strategy: 'retest', params: {} }, { symbols: ['AAA', 'BBB'], bars: { AAA: b, BBB: b }, scores: { AAA: last, BBB: drop } }).sell.join(), 'BBB');
    const c = q.normalizeConfig({ strategy: 'retest', universe: 'vn30', capital: 1e8, byScore: '1' }); eq(c.byScore + '|' + c.stopLoss, '1|7'); ok(/80 điểm/.test(q.describe(c)));
    eq(q.normalizeConfig({ strategy: 'retest', capital: 1e8, byScore: true, stopLoss: 5 }).stopLoss, 5); eq(q.normalizeConfig({ strategy: 'retest', capital: 1e8 }).byScore, 0);
  });

  // ---------- Bộ ghép quy tắc ----------

  test('Độ dốc SMA, nhân tố gần đỉnh 1 năm và Mạnh mà êm', function () {
    const mk = function (g, w) { const o = []; for (let i = 0; i < 400; i++) { const c = 20 * Math.pow(1 + g, i) * (1 + w * Math.sin(i * 1.7)); o.push({ time: 1600000000 + i * 86400, open: c, high: c * (1 + w), low: c * (1 - w), close: c, volume: 1e6 }); } return o; };
    const Q = window.VST.quant, bars = {}, symbols = [];
    for (let k = 0; k < 12; k++) { const s = 'S' + String(k).padStart(2, '0'); symbols.push(s); bars[s] = mk(0.001 - k * 0.0002, 0.002 + k * 0.003); }
    const f = Q.priceFactors(bars.S00, 399); ok(f.near52 > 0.98 && f.near52 <= 1, 'gần đỉnh ' + f.near52); eq(Q.priceFactors(bars.S00, 100).near52, null);
    const top = Q.currentScores({ symbols: symbols, bars: bars }, { weights: { edge: 100 } }).map(function (r) { return r.symbol; });
    if (window.VST.edge) ok(top.indexOf('S00') < 3 && top.indexOf('S11') > 8, top.join());
    const r = Q.rotation({ symbols: symbols, bars: bars }, { capital: 1e9, weights: { near52: 50, edge: 50 }, topN: 3, start: bars.S00[200].time });
    ok(r.trades.length > 0 && r.rebalances.length > 2, 'có đổi danh mục');
    const L = Q.LIBRARY.find(function (l) { return l.id === 'weinstein'; });
    ok(L.rules.entry.conds.some(function (c) { return c.a.k === 'slope'; }) && Q.LIBRARY.every(function (l) { return !l.rules || l.rules.entry.conds.length <= Q.MAX_CONDS; }), 'điều kiện MA không đi xuống');
  });

  test('Quy tắc "giá cắt lên SMA" khớp với tính tay', function () {
    const bars = mk([10, 10, 10, 9, 9, 12, 12, 8]);
    const rules = q.cleanRules({
      entry: { conds: [{ a: { k: 'close' }, op: 'xup', b: { k: 'sma', n: 3 } }] },
      exit: { conds: [{ a: { k: 'close' }, op: 'xdn', b: { k: 'sma', n: 3 } }] },
    });
    const s = q.ruleSignals(rules, bars);
    // SMA3: -, -, 10, 9.67, 9.33, 10, 11, 10.67 → cắt xuống ở phiên 3 (từ bằng sang dưới) và 7, cắt lên ở phiên 5
    eq(s.entry.indexOf(true), 5, 'mua');
    eq(s.entry.filter(Boolean).length, 1);
    eq(s.exit.map(function (v, i) { return v ? i : -1; }).filter(function (i) { return i >= 0; }).join(), '3,7', 'bán');
  });

  test('Đỉnh N phiên trước không gồm phiên hiện tại; hệ số nhân KL', function () {
    const bars = mk([10, 11, 10.5, 10.8, 11.5]);
    bars[4].volume = 3e6;
    const rules = q.cleanRules({
      entry: { join: 'and', conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'hh', n: 3 } },
        { a: { k: 'volume' }, op: 'gt', b: { k: 'volsma', n: 3, m: 1.5 } }] },
      exit: { conds: [{ a: { k: 'close' }, op: 'lt', b: { k: 'll', n: 2 } }] },
    });
    const s = q.ruleSignals(rules, bars);
    eq(s.entry[4], true, 'vượt đỉnh 3 phiên trước (11) với KL lớn');
    eq(s.entry[1], false);
  });

  test('HOẶC / VÀ; điều kiện thiếu dữ liệu không bật tín hiệu', function () {
    const bars = mk([10, 10, 10, 10, 10]);
    const r1 = q.cleanRules({
      entry: { join: 'or', conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'const', v: 5 } }, { a: { k: 'rsi', n: 14 }, op: 'lt', b: { k: 'const', v: 30 } }] },
      exit: { join: 'and', conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'const', v: 5 } }, { a: { k: 'rsi', n: 14 }, op: 'lt', b: { k: 'const', v: 30 } }] },
    });
    const s = q.ruleSignals(r1, bars);
    eq(s.entry.every(Boolean), true, 'HOẶC');
    eq(s.exit.some(Boolean), false, 'VÀ với RSI chưa có');
  });

  test('Kiểm tra quy tắc sai báo lỗi tiếng Việt', function () {
    throws(function () { q.cleanRules({ entry: { conds: [] }, exit: { conds: [] } }); }, /ít nhất một điều kiện/);
    throws(function () { q.cleanRules({ entry: { conds: [{ a: { k: 'xx' }, op: 'gt', b: { k: 'close' } }] }, exit: { conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'close' } }] } }); }, /không hợp lệ/);
    throws(function () { q.cleanOperand({ k: 'sma', n: 0 }); }, /chu kỳ/);
  });

  test('Mẫu chiến lược: quy tắc tương đương cho cùng tín hiệu với chiến lược có sẵn', function () {
    const bars = mk(walk(400, 7, 0.0005));
    // KL dao động + đột biến định kỳ để mẫu Bứt phá có tín hiệu (KL phiên đột biến phải so với TB các phiên TRƯỚC).
    bars.forEach(function (b, i) {
      b.volume = (1e6 + ((i * 7919) % 13) * 2e5) * (i % 11 === 0 ? 3 : 1);
      b.high = Math.max(b.open, b.close) * 1.01; b.low = Math.min(b.open, b.close) * 0.99;
    });
    q.TEMPLATES.forEach(function (tpl) {
      const a = bt.STRATEGIES[tpl.strategy].signals(bars, Object.assign(bt.defaultParams(tpl.strategy), tpl.params), {});
      const b = q.ruleSignals(q.cleanRules(tpl.rules), bars);
      ok(a.entry.some(Boolean) || tpl.rules.entry.conds[0].s, tpl.name + ' phải có ít nhất một tín hiệu mua trong dữ liệu thử');
      eq(JSON.stringify(b.entry), JSON.stringify(a.entry), tpl.name + ' mua');
      eq(JSON.stringify(b.exit), JSON.stringify(a.exit), tpl.name + ' bán');
    });
  });

  test('Không dùng dữ liệu tương lai: tín hiệu phiên i không đổi khi cắt bớt nến', function () {
    const bars = mk(walk(300, 3, 0.001));
    const rules = q.cleanRules({
      entry: { join: 'and', conds: [{ a: { k: 'ema', n: 10 }, op: 'xup', b: { k: 'sma', n: 30 } }, { a: { k: 'macdhist' }, op: 'gt', b: { k: 'const', v: 0 } }] },
      exit: { join: 'or', conds: [{ a: { k: 'close' }, op: 'lt', b: { k: 'bbl', n: 20 } }, { a: { k: 'close' }, op: 'lt', b: { k: 'll', n: 15 } }] },
    });
    const full = q.ruleSignals(rules, bars);
    [120, 200, 260].forEach(function (k) {
      const part = q.ruleSignals(rules, bars.slice(0, k));
      for (let i = 0; i < k; i++) {
        if (part.entry[i] !== full.entry[i] || part.exit[i] !== full.exit[i]) throw new Error('khác ở phiên ' + i + ' khi cắt ' + k);
      }
    });
  });

  // ---------- Backtest danh mục ----------

  test('Một mã, 100% vốn: khớp đúng như VST.backtest.run', function () {
    const bars = mk(walk(250, 11, 0.001));
    const sig = { entry: flags(250, [20, 120]), exit: flags(250, [60, 200]) };
    const a = bt.run(bars, { signals: sig, capital: 1e8, startIndex: 0 });
    const b = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } },
      { signals: { AAA: sig }, capital: 1e8, start: bars[0].time, maxPositions: 1, positionPct: 1 });
    eq(b.trades.length, a.trades.length, 'số giao dịch');
    b.trades.forEach(function (t, i) {
      eq(t.entryTime, a.trades[i].entryTime);
      eq(t.shares, a.trades[i].shares, 'số cổ phiếu');
      eq(Math.round(t.pnl), Math.round(a.trades[i].pnl), 'lãi lỗ');
    });
    eq(Math.round(b.equity[b.equity.length - 1].value), Math.round(a.equity[a.equity.length - 1].value), 'giá trị cuối');
  });

  test('Giới hạn số vị thế và ưu tiên mã có động lượng mạnh hơn', function () {
    const n = 60;
    const up = mk(Array.from({ length: n }, function (_, i) { return 10 + i * 0.3; }));
    const flat = mk(Array.from({ length: n }, function (_, i) { return 10 + (i % 2) * 0.1; }));
    const sigUp = { entry: flags(n, [30]), exit: flags(n, []) };
    const sigFlat = { entry: flags(n, [30]), exit: flags(n, []) };
    const r = q.portfolio({ symbols: ['FLT', 'UPP'], bars: { FLT: flat, UPP: up } },
      { signals: { FLT: sigFlat, UPP: sigUp }, capital: 1e8, start: up[0].time, maxPositions: 1, positionPct: 0.5 });
    eq(r.trades.length, 1, 'chỉ 1 vị thế');
    eq(r.trades[0].symbol, 'UPP', 'ưu tiên ROC cao');
    ok(r.trades[0].cost <= 0.5e8 + 1, 'tối đa 50% vốn');
    eq(r.trades[0].shares % 100, 0, 'lô 100');
  });

  test('T+2: tín hiệu bán ngay phiên mua chờ đến khi cổ phiếu về', function () {
    const bars = mk(Array.from({ length: 20 }, function () { return 10; }));
    const sig = { entry: flags(20, [2]), exit: flags(20, [3]) };
    const r = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } }, { signals: { AAA: sig }, capital: 1e7, start: bars[0].time, maxPositions: 1, positionPct: 1 });
    eq(r.trades[0].entryIndex, 3, 'mua phiên 3');
    ok(r.trades[0].exitIndex - r.trades[0].entryIndex >= 2, 'bán sau ít nhất 2 phiên');
  });

  test('Cắt lỗ theo giá đóng cửa, lọc thanh khoản', function () {
    const closes = [10, 10, 10, 10, 9, 8, 8, 8, 8, 8];
    const bars = mk(closes);
    const sig = { entry: flags(10, [1]), exit: flags(10, []) };
    const r = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } }, { signals: { AAA: sig }, capital: 1e7, start: bars[0].time, maxPositions: 1, positionPct: 1, stopLoss: 0.07 });
    eq(r.trades[0].reason, 'stop');
    const r2 = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } }, { signals: { AAA: sig }, capital: 1e7, start: bars[0].time, maxPositions: 1, positionPct: 1, minValue: 1e12 });
    eq(r2.trades.length, 0, 'thanh khoản thấp bị loại');
  });

  test('Chiến lược có sẵn chạy trên nhiều mã, đường vốn liên tục', function () {
    const data = { symbols: ['AAA', 'BBB', 'CCC'], bars: { AAA: mk(walk(400, 1, 0.001)), BBB: mk(walk(400, 2, 0)), CCC: mk(walk(380, 5, 0.0008), T0 + 20 * DAY) } };
    const r = q.portfolio(data, { def: { mode: 'preset', strategy: 'maCross', params: { fast: 10, slow: 30 } }, capital: 1e8,
      start: T0 + 100 * DAY, maxPositions: 2, positionPct: 0.5 });
    eq(r.equity.length, 300, 'số phiên theo lịch hợp');
    ok(r.trades.length > 0, 'có giao dịch');
    const m = q.summary(r);
    ok(m.maxDrawdown >= 0 && m.maxDrawdown < 1, 'sụt giảm hợp lệ');
    throws(function () { q.portfolio(data, { def: { mode: 'preset', strategy: 'orb' }, capital: 1e8, start: T0 }); }, /phái sinh/);
  });

  test('Sụt giảm và lợi nhuận theo năm', function () {
    const eqv = [{ time: T0, value: 100 }, { time: T0 + 100 * DAY, value: 120 }, { time: T0 + 200 * DAY, value: 90 },
      { time: T0 + 370 * DAY, value: 99 }, { time: T0 + 500 * DAY, value: 110 }];
    const dd = q.drawdownSeries(eqv);
    eq(Math.round(dd[2].value * 1000), -250);
    const y = q.yearlyReturns(eqv);
    eq(y.length, 2);
    eq(y[0].year, 2022);
    eq(Math.round(y[0].ret * 100), -10);
    eq(Math.round(y[1].ret * 1000), 222);
  });

  // ---------- Kiểm chứng ----------

  test('Chia giai đoạn chạy thử / kiểm chứng và các đoạn liên tiếp', function () {
    const data = { symbols: ['AAA', 'BBB'], bars: { AAA: mk(walk(800, 4, 0.0008)), BBB: mk(walk(800, 9, 0.0004)) } };
    const def = { mode: 'preset', strategy: 'maCross', params: { fast: 10, slow: 40 } };
    const start = T0 + 100 * DAY, end = T0 + 799 * DAY;
    const wf = q.walkForward(function (a, b) {
      return q.portfolio(data, { def: def, capital: 1e8, start: a, end: b, maxPositions: 2, positionPct: 0.5 });
    }, start, end, { ratio: 0.7, folds: 4 });
    ok(wf.inSample.metrics && wf.outSample.metrics, 'cả 2 giai đoạn có kết quả');
    ok(wf.inSample.to < wf.outSample.from, 'không chồng lấn');
    eq(wf.folds.length, 4);
    ok(['ok', 'weak', 'few'].indexOf(wf.verdict.level) >= 0, 'có nhận định');
  });

  // ---------- Xoay vòng nhân tố ----------

  test('Z-score và điểm tổng hợp', function () {
    const z = q.zscores({ A: 1, B: 2, C: 3, D: null });
    eq(z.B, 0);
    eq(z.D, undefined);
    const c = q.combine({ momentum: { A: 1, B: 2, C: 3 }, liquidity: { A: 3, B: 2, C: 1 } }, { momentum: 3, liquidity: 1 }, ['A', 'B', 'C']);
    eq(c[0].symbol, 'C');
  });

  test('Xoay vòng hằng tháng chọn mã động lượng mạnh, không quá top N', function () {
    const syms = ['S1', 'S2', 'S3', 'S4', 'S5'];
    const data = { symbols: syms, bars: {} };
    syms.forEach(function (s, k) {
      data.bars[s] = mk(Array.from({ length: 500 }, function (_, i) { return 10 * Math.pow(1 + 0.0004 * k, i) * (1 + 0.01 * Math.sin(i / 3 + k)); }));
    });
    const r = q.rotation(data, { capital: 1e9, start: T0 + 300 * DAY, topN: 2, weights: { momentum: 100, value: 50 } });
    ok(r.rebalances.length >= 5, 'có tái cơ cấu hằng tháng');
    r.rebalances.forEach(function (rb) { ok(rb.picks.length <= 2, 'tối đa top N'); });
    const lastPicks = r.rebalances[r.rebalances.length - 1].picks.slice().sort();
    eq(lastPicks.join(','), 'S4,S5', 'mã tăng mạnh nhất');
    eq(r.ignored.join(','), 'value', 'nhân tố không có lịch sử bị bỏ qua và báo lại');
    throws(function () { q.rotation(data, { capital: 1e9, start: T0 + 300 * DAY, weights: { value: 100 } }); }, /lịch sử/);
  });

  test('Xếp hạng hiện tại dùng cả số liệu tài chính', function () {
    const syms = ['A1', 'A2', 'A3'];
    const data = { symbols: syms, bars: {} };
    syms.forEach(function (s) { data.bars[s] = mk(walk(300, 3, 0.0005)); });
    const snap = q.snapshotFactors({ A1: { dividendYield: 0.01, roe: 0.1 }, A2: { dividendYield: 0.09, roe: 0.3 }, A3: { dividendYield: 0.02, roe: 0.05 } }, syms);
    const r = q.currentScores(data, { weights: { value: 100, quality: 100 }, snapshot: snap });
    eq(r[0].symbol, 'A2');
    eq(r[0].factors.value, 0.09);
  });

  // ---------- Tín hiệu hôm nay, cấu hình ----------

  test('Tín hiệu phiên cuối', function () {
    const a = mk([10, 10, 10, 10, 12]);
    const b = mk([10, 10, 10, 10, 8]);
    const def = { mode: 'rules', rules: {
      entry: { conds: [{ a: { k: 'close' }, op: 'xup', b: { k: 'sma', n: 3 } }] },
      exit: { conds: [{ a: { k: 'close' }, op: 'xdn', b: { k: 'sma', n: 3 } }] } } };
    const s = q.todaySignals(def, { symbols: ['AAA', 'BBB'], bars: { AAA: a, BBB: b } });
    eq(s.buy.join(), 'AAA');
    eq(s.sell.join(), 'BBB');
  });

  test('Chuẩn hóa cấu hình lưu và chuyển sang danh mục giả lập', function () {
    const c = q.normalizeConfig({ mode: 'preset', strategy: 'maCross', params: { fast: '10', slow: 30 }, universe: 'vn30', capital: 2e8, maxPositions: 5, positionPct: 20, stopLoss: 7, period: 5 });
    eq(c.params.fast, 10);
    eq(c.maxPositions, 5);
    const p = q.toPaperConfig(c, ['HPG', 'FPT'], '2026-12-13', 1e8);
    eq(p.strategy, 'maCross');
    eq(p.stopLoss, 7);
    eq(q.toPaperConfig(q.normalizeConfig({ mode: 'rules', rules: q.TEMPLATES[0].rules, capital: 1e8 }), ['HPG'], '2026-12-13', 1e8), null);
    throws(function () { q.normalizeConfig({ mode: 'preset', strategy: 'maCross', capital: 10 }); }, /Vốn/);
    throws(function () { q.normalizeConfig({ mode: 'preset', strategy: 'maCross', universe: 'symbol', symbol: '!', capital: 1e8 }); }, /mã/);
    ok(JSON.stringify(q.normalizeConfig({ mode: 'rules', rules: { entry: { conds: new Array(6).fill(q.TEMPLATES[1].rules.entry.conds[0]) }, exit: { conds: new Array(6).fill(q.TEMPLATES[1].rules.exit.conds[0]) } }, capital: 1e8 })).length < 8000, 'vừa cột config');
  });

  // ---------- Thư viện chiến lược nổi tiếng ----------

  test('Thư viện: 10–20 mục, mỗi mục có nguồn, quy tắc và lưu ý cho Việt Nam', function () {
    ok(q.LIBRARY.length >= 10 && q.LIBRARY.length <= 20, 'số mục ' + q.LIBRARY.length);
    const ids = {};
    q.LIBRARY.forEach(function (it) {
      ok(!ids[it.id], 'trùng id ' + it.id); ids[it.id] = 1;
      ok(it.name && it.author && it.source && it.rule && it.vn, it.id + ' thiếu thông tin');
      ok(it.kind === 'rules' || it.kind === 'factor', it.id + ' loại sai');
      ok(!/%\s*\/\s*năm\s*(trong|lịch sử)|CAGR\s*\d/i.test(it.rule + it.vn), it.id + ' không ghi số hiệu quả quảng cáo');
    });
  });

  test('Thư viện: mẫu theo quy tắc hợp lệ, chạy được trên rổ và có tín hiệu', function () {
    const bars = {};
    const syms = ['AAA', 'BBB', 'CCC', 'DDD'];
    syms.forEach(function (s, k) {
      const b = mk(walk(900, 7 + k * 13, 0.0008 + k * 0.0003));
      b.forEach(function (x, i) { x.volume = i % 9 === 0 ? 3e6 : 1e6; });
      bars[s] = b;
    });
    const index = mk(Array.from({ length: 900 }, function () { return 1000; })); // VN-Index đứng yên cho toán hạng "mạnh hơn VN-Index"
    q.LIBRARY.filter(function (it) { return it.kind === 'rules'; }).forEach(function (it) {
      const rules = q.cleanRules(it.rules);
      eq(JSON.stringify(rules), JSON.stringify(q.cleanRules(rules)), it.id + ' chuẩn hóa ổn định');
      const res = q.portfolio({ symbols: syms, bars: bars, index: index }, {
        def: { mode: 'rules', rules: rules }, capital: 1e9, maxPositions: 4, positionPct: 0.25, start: T0 + 400 * DAY,
        stopLoss: (it.stopLoss || 0) / 100, takeProfit: (it.takeProfit || 0) / 100 });
      ok(res.equity.length > 100, it.id + ' đường vốn');
      let entries = 0;
      syms.forEach(function (s) { entries += q.ruleSignals(rules, bars[s], { index: index }).entry.filter(Boolean).length; });
      ok(entries > 0, it.id + ' không có tín hiệu mua nào');
      ok(q.normalizeConfig({ mode: 'rules', rules: rules, capital: 1e8, stopLoss: it.stopLoss, takeProfit: it.takeProfit }), it.id + ' lưu được');
    });
  });

  test('Thư viện: mẫu nhân tố dùng nhân tố có thật; mẫu chỉ có số liệu tài chính thì không backtest', function () {
    q.LIBRARY.filter(function (it) { return it.kind === 'factor'; }).forEach(function (it) {
      Object.keys(it.weights).forEach(function (k) { ok(q.FACTORS[k], it.id + ' nhân tố lạ ' + k); });
      ok(it.topN >= 2 && it.topN <= 30, it.id + ' topN');
    });
    const g = q.LIBRARY.find(function (it) { return it.id === 'greenblatt'; });
    ok(!q.hasHistoryWeight(g.weights), 'Magic Formula chỉ xếp hạng hôm nay');
    ok(q.hasHistoryWeight(q.LIBRARY.find(function (it) { return it.id === 'clenow'; }).weights), 'Clenow backtest được');
  });

  test('Nhân tố xu hướng mượt (Clenow): giá tăng đều 0,1%/phiên → R² = 1, độ dốc năm ≈ 28,6%', function () {
    const closes = [];
    for (let i = 0; i < 120; i++) closes.push(10 * Math.pow(1.001, i));
    const v = q.trendScore(mk(closes), 119, 90);
    ok(Math.abs(v - (Math.pow(1.001, 252) - 1)) < 1e-6, 'nhận ' + v);
    eq(q.trendScore(mk(closes), 50, 90), null, 'chưa đủ 90 phiên');
    // Cùng mức tăng nhưng lắc mạnh hơn → điểm thấp hơn.
    const noisy = closes.map(function (c, i) { return c * (i % 2 ? 1.04 : 0.96); });
    ok(q.trendScore(mk(noisy), 119, 90) < v, 'R² thấp hơn thì điểm thấp hơn');
  });

  test('Xoay vòng theo xu hướng mượt và xếp hạng hôm nay có ROIC', function () {
    const bars = {}, syms = ['UP', 'FLAT', 'DOWN'];
    bars.UP = mk(walk(500, 3, 0.002));
    bars.FLAT = mk(walk(500, 5, 0));
    bars.DOWN = mk(walk(500, 11, -0.002));
    const res = q.rotation({ symbols: syms, bars: bars }, { capital: 1e9, start: T0 + 300 * DAY, topN: 1, weights: { trend: 100 } });
    ok(res.rebalances.length > 3, 'có đổi danh mục');
    eq(res.rebalances[res.rebalances.length - 1].picks[0], 'UP');
    const snap = q.snapshotFactors({ UP: { roic: 0.05 }, FLAT: { roic: 0.3 }, DOWN: { roic: 0.1 } }, syms);
    const now = q.currentScores({ symbols: syms, bars: bars }, { weights: { roic: 100 }, snapshot: snap });
    eq(now[0].symbol, 'FLAT');
    eq(now[0].factors.roic, 0.3);
    throws(function () { q.rotation({ symbols: syms, bars: bars }, { capital: 1e9, start: T0 + 300 * DAY, topN: 1, weights: { roic: 100 } }); }, /lịch sử/);
  });

  // ---------- Chiến lược có sẵn trong bộ ghép, phạm vi mới, cảnh báo thang đo ----------

  test('Điều kiện theo chiến lược có sẵn khớp tín hiệu của chính chiến lược đó', function () {
    const bars = mk(walk(400, 7, 0.001));
    const sig = bt.STRATEGIES.maCross.signals(bars, bt.defaultParams('maCross'), {});
    const buy = q.ruleSignals(q.cleanRules({ entry: { conds: [{ s: 'maCross', when: 'buy' }] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }), bars);
    let nBuy = 0;
    for (let i = 0; i < bars.length; i++) {
      eq(buy.entry[i], !!sig.entry[i] && !sig.exit[i], 'mua phiên ' + i);
      eq(buy.exit[i], !!sig.exit[i], 'bán phiên ' + i);
      if (buy.entry[i]) nBuy++;
    }
    ok(nBuy > 0, 'có tín hiệu mua');
    // "đang ở trạng thái mua": bật từ phiên báo mua tới trước phiên báo bán.
    const hold = q.ruleSignals(q.cleanRules({ entry: { conds: [{ s: 'maCross', when: 'hold' }] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }), bars);
    let state = false;
    for (let i = 0; i < bars.length; i++) {
      if (sig.exit[i]) state = false; else if (sig.entry[i]) state = true;
      eq(hold.entry[i], state, 'trạng thái phiên ' + i);
    }
  });

  test('Ghép chiến lược có sẵn với chỉ báo bằng VÀ / HOẶC; lookback và mô tả', function () {
    const bars = mk(walk(400, 3, 0.001));
    const base = { s: 'maCross', when: 'hold' };
    const rsi = { a: { k: 'rsi', n: 14 }, op: 'lt', b: { k: 'const', v: 70 } };
    const and = q.ruleSignals(q.cleanRules({ entry: { join: 'and', conds: [base, rsi] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }), bars);
    const or = q.ruleSignals(q.cleanRules({ entry: { join: 'or', conds: [base, rsi] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }), bars);
    const one = q.ruleSignals(q.cleanRules({ entry: { conds: [base] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }), bars);
    for (let i = 0; i < bars.length; i++) {
      if (and.entry[i]) ok(one.entry[i], 'VÀ chặt hơn phiên ' + i);
      if (one.entry[i]) ok(or.entry[i], 'HOẶC rộng hơn phiên ' + i);
    }
    const rules = q.cleanRules({ entry: { conds: [base, rsi] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } });
    ok(q.rulesLookback(rules) >= bt.STRATEGIES.maCross.lookback(bt.defaultParams('maCross')), 'lookback đủ cho chiến lược');
    ok(/Chiến lược \d+\. .* đang ở trạng thái mua/.test(q.describe({ mode: 'rules', rules: rules, universe: 'vn30', capital: 1e8 })), 'mô tả');
    const sf = q.signalFn({ mode: 'rules', rules: rules });
    eq(sf.needsIndex, false);
  });

  test('Chiến lược phái sinh / trong ngày không dùng được trong bộ ghép', function () {
    const bad = Object.keys(bt.STRATEGIES).filter(function (id) { return bt.STRATEGIES[id].derivativeOnly || bt.STRATEGIES[id].intraday; });
    ok(bad.length > 0);
    bad.forEach(function (id) {
      throws(function () { q.cleanRules({ entry: { conds: [{ s: id, when: 'buy' }] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }); }, /chiến lược/i);
    });
    throws(function () { q.cleanRules({ entry: { conds: [{ s: 'khongco', when: 'buy' }] }, exit: { conds: [{ s: 'maCross', when: 'sell' }] } }); });
    const idx = Object.keys(bt.STRATEGIES).find(function (id) { const st = bt.STRATEGIES[id]; return st.needsIndex && !st.derivativeOnly && !st.intraday; });
    if (idx) eq(q.signalFn({ mode: 'rules', rules: { entry: { conds: [{ s: idx, when: 'buy' }] }, exit: { conds: [{ s: idx, when: 'sell' }] } } }).needsIndex, true, 'cần VN-Index');
  });

  test('Phạm vi UPCoM và toàn bộ 3 sàn', function () {
    eq(q.UNIVERSES.indexOf('upcom') >= 0 && q.UNIVERSES.indexOf('all') >= 0, true);
    eq(q.normalizeConfig({ mode: 'preset', strategy: 'maCross', universe: 'upcom', capital: 1e8 }).universe, 'upcom');
    eq(q.normalizeConfig({ mode: 'preset', strategy: 'maCross', universe: 'all', capital: 1e8 }).universe, 'all');
    eq(q.normalizeConfig({ mode: 'preset', strategy: 'maCross', universe: 'xyz', capital: 1e8 }).universe, 'vn30');
  });

  test('Cảnh báo so hai đại lượng khác thang đo', function () {
    const w = q.scaleWarnings({ entry: { conds: [{ a: { k: 'macd' }, op: 'xup', b: { k: 'sma', n: 50 } }] }, exit: { conds: [{ a: { k: 'close' }, op: 'lt', b: { k: 'sma', n: 50 } }] } });
    eq(w.length, 1);
    ok(/MACD/.test(w[0]) && /mua/.test(w[0]));
    eq(q.scaleWarnings({ entry: { conds: [{ a: { k: 'macd' }, op: 'xup', b: { k: 'macdsig' } }, { a: { k: 'rsi', n: 14 }, op: 'lt', b: { k: 'const', v: 30 } }, { s: 'maCross', when: 'buy' }] },
      exit: { conds: [{ a: { k: 'volume' }, op: 'gt', b: { k: 'volsma', n: 20, m: 1.5 } }] } }).length, 0, 'cùng thang đo / số cố định');
    eq(q.scaleWarnings({ entry: { conds: [{ a: { k: 'rsi', n: 14 }, op: 'gt', b: { k: 'close' } }] }, exit: { conds: [] } }).length, 1, 'RSI so với giá');
  });


  // ---------- Khớp lệnh sát thực tế, bộ lọc thị trường, đánh giá lợi thế ----------

  function run1(bars, sig, extra) {
    return q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } },
      Object.assign({ signals: { AAA: sig }, capital: 1e8, start: bars[0].time, maxPositions: 1, positionPct: 1 }, extra || {}));
  }

  test('Mở cửa ở trần thì không mua được (khi có biên độ)', function () {
    const closes = [10, 10, 10, 10.7, 11.4, 11.4, 11.4, 11.4];
    const bars = mk(closes); // phiên 3 mở 10 → đóng 10,7; sửa: phiên 3 mở ở trần
    bars[3].open = 10.7; bars[3].low = 10.7;
    const sig = { entry: flags(8, [2]), exit: flags(8, []) };
    eq(run1(bars, sig).trades.length, 1, 'không biên độ: mua được');
    const r = run1(bars, sig, { bands: { AAA: 0.07 } });
    eq(r.trades.length, 0, 'có biên độ: bỏ tín hiệu');
    eq(r.stats.ceiling, 1);
  });

  test('Sàn trắng bên mua: chưa bán được, bán ở phiên thoát sàn', function () {
    const bars = mk([10, 10, 10, 10, 10, 10, 9.3, 8.65, 8.8, 8.8]);
    bars[6].open = 9.3; bars[6].high = 9.3; bars[6].low = 9.3;
    bars[7].open = 8.65; bars[7].high = 8.65; bars[7].low = 8.65;
    const sig = { entry: flags(10, [1]), exit: flags(10, [5]) };
    eq(run1(bars, sig).trades[0].exitIndex, 6, 'không biên độ: bán phiên 6');
    const r = run1(bars, sig, { bands: { AAA: 0.07 } });
    eq(r.trades[0].exitIndex, 8, 'có biên độ: bán phiên 8');
    eq(r.stats.floor, 2);
  });

  test('T+2 về buổi chiều: bán ở phiên sớm nhất lấy giá đóng cửa', function () {
    const bars = mk([10, 10, 10, 10, 10, 11, 11, 11]);
    const sig = { entry: flags(8, [2]), exit: flags(8, [3]) };
    const a = run1(bars, sig);
    eq(a.trades[0].exitIndex, 5);
    eq(a.trades[0].exitPrice, 10, 'giá mở cửa');
    const b = run1(bars, sig, { settleAfternoon: true });
    eq(b.trades[0].exitIndex, 5);
    eq(b.trades[0].exitPrice, 11, 'giá đóng cửa');
  });

  test('Trượt giá làm giảm lợi nhuận, giới hạn theo thanh khoản', function () {
    const bars = mk(walk(200, 5, 0.002));
    const sig = { entry: flags(200, [10, 80]), exit: flags(200, [50, 150]) };
    const a = run1(bars, sig), b = run1(bars, sig, { slippage: 0.002 });
    ok(b.equity[b.equity.length - 1].value < a.equity[a.equity.length - 1].value, 'trượt giá');
    ok(b.stats.slippage > 0);
    const c = run1(bars, sig, { maxParticipation: 0.001 }); // 0,1% GTGD TB 20 phiên (~20 tỷ) ≈ 20 triệu
    ok(c.trades[0].cost < 3e7, 'lệnh bị giới hạn theo thanh khoản');
    ok(c.stats.liquidity > 0);
  });

  test('Cắt lỗ động theo đỉnh kể từ khi mua', function () {
    const bars = mk([10, 10, 10, 11, 12, 13, 12.2, 11.5, 11, 11]);
    const sig = { entry: flags(10, [1]), exit: flags(10, []) };
    const r = run1(bars, sig, { trailStop: 0.1 });
    eq(r.trades[0].reason, 'trail');
    eq(r.trades[0].exitIndex, 8, 'đóng cửa 11,5 < 13 × 0,9 ở phiên 7, bán phiên 8');
  });

  test('Lọc thị trường: chỉ mua khi chỉ số trên SMA, bán hết khi thủng', function () {
    const n = 40;
    const bars = mk(Array.from({ length: n }, function () { return 10; }));
    const idx = mk(Array.from({ length: n }, function (_, i) { return i < 25 ? 1000 - i * 5 : 900 + (i - 25) * 20; }));
    const sig = { entry: flags(n, [12, 30]), exit: flags(n, []) };
    const r = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars }, market: idx },
      { signals: { AAA: sig }, capital: 1e8, start: bars[0].time, maxPositions: 1, positionPct: 1, marketMa: 10 });
    eq(r.trades.length, 1);
    eq(r.trades[0].entryIndex, 31, 'tín hiệu phiên 12 bị bỏ (chỉ số dưới SMA), mua theo tín hiệu phiên 30');
    eq(r.stats.market, 1);
    const idx2 = mk(Array.from({ length: n }, function (_, i) { return i < 20 ? 1000 + i * 10 : 1190 - (i - 20) * 20; }));
    const sig2 = { entry: flags(n, [12]), exit: flags(n, []) };
    const r2 = q.portfolio({ symbols: ['AAA'], bars: { AAA: bars }, market: idx2 },
      { signals: { AAA: sig2 }, capital: 1e8, start: bars[0].time, maxPositions: 1, positionPct: 1, marketMa: 5, marketExit: true });
    eq(r2.trades[0].reason, 'market');
    ok(!r2.trades[0].open, 'đã bán');
  });

  test('Chỉ số bổ sung, cắt ngoài mẫu, đánh giá lợi thế', function () {
    const bars = mk(walk(300, 9, 0.002));
    const e = [], x = [];
    for (let i = 5; i < 290; i += 12) { e.push(i); x.push(i + 6); }
    const r = run1(bars, { entry: flags(300, e), exit: flags(300, x) }, { slippage: 0.001 });
    const m = q.summary(r);
    ok(m.sortino != null && m.expectancy != null && m.exposure > 0 && m.exposure < 1, 'chỉ số bổ sung');
    ok(m.costsPaid > 0 && m.costsPct > 0, 'phí đã trả');
    const split = bars[200].time;
    const o = q.sliceMetrics(r, split);
    ok(o.trades < m.trades && o.trades > 0, 'lệnh ngoài mẫu');
    eq(q.edge({ totalReturn: 0.1, cagr: 0.05, trades: 8 }, null, null).level, 'few');
    eq(q.edge({ totalReturn: -0.1, cagr: -0.03, trades: 40, profitFactor: 0.8 }, null, null).level, 'none');
    eq(q.edge({ totalReturn: 0.3, cagr: 0.09, trades: 40, profitFactor: 1.4, sharpe: 0.6 }, { cagr: -0.02, trades: 10, sharpe: -0.2 }, null).level, 'none', 'ngoài mẫu lỗ');
    eq(q.edge({ totalReturn: 0.3, cagr: 0.09, trades: 40, profitFactor: 1.4, sharpe: 0.6 }, { cagr: 0.05, trades: 10, sharpe: 0.5 }, { cagr: 0.12, sharpe: 0.8 }).level, 'weak', 'thua chỉ số');
    eq(q.edge({ totalReturn: 0.6, cagr: 0.18, trades: 40, profitFactor: 1.6, sharpe: 1.1 }, { cagr: 0.15, trades: 10, sharpe: 0.9 }, { cagr: 0.12, sharpe: 0.8 }).level, 'edge');
  });

  test('Xoay vòng: chỉ số dưới SMA thì giữ tiền (marketExit)', function () {
    const n = 200, syms = ['A1', 'A2', 'A3'], bars = {};
    syms.forEach(function (s, k) { bars[s] = mk(walk(n, 3 + k, 0.001 * (k + 1))); });
    const idx = mk(Array.from({ length: n }, function (_, i) { return 1000 - i; })); // luôn giảm → luôn dưới SMA
    const r = q.rotation({ symbols: syms, bars: bars, market: idx },
      { capital: 1e8, start: bars.A1[90].time, topN: 2, weights: { momentum: 0, trend: 100 }, marketMa: 20, marketExit: true });
    eq(r.trades.length, 0, 'không mua mã nào');
    ok(r.stats.market > 0);
  });

  test('Chia vốn theo biến động và cắt lỗ theo ATR', function () {
    const n = 80;
    const calm = mk(Array.from({ length: n }, function (_, i) { return 20 + (i % 2) * 0.05; }));
    const wild = mk(Array.from({ length: n }, function (_, i) { return 20 + (i % 2) * 2; }));
    const sig = { entry: flags(n, [40]), exit: flags(n, []) };
    const a = run1(calm, sig, { sizing: 'vol', riskPct: 0.01 });
    const b = run1(wild, sig, { sizing: 'vol', riskPct: 0.01 });
    ok(a.trades[0].cost > b.trades[0].cost * 5, 'mã biến động mạnh mua ít hơn nhiều');
    ok(b.trades[0].cost < 1e8 * 0.2, 'rủi ro 1% vốn / (2 ATR ≈ 20%) ≈ 5% vốn');
    const drop = mk([10, 10, 10.2, 9.8, 10.1, 9.9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9.5, 9, 9, 9, 9]);
    const r = run1(drop, { entry: flags(30, [22]), exit: flags(30, []) }, { atrStop: 2 });
    eq(r.trades[0].reason, 'stop', 'thủng giá vốn − 2 ATR');
  });

  test('t-stat, Monte Carlo, lưới tham số, chia đoạn walk-forward', function () {
    const trades = [];
    for (let k = 0; k < 40; k++) trades.push({ open: false, pnlPct: k % 3 === 0 ? -0.03 : 0.04, pnl: 1 });
    const mc = q.monteCarlo(trades, { runs: 500, fraction: 0.2, seed: 7 });
    ok(mc.ret.p5 <= mc.ret.p50 && mc.ret.p50 <= mc.ret.p95, 'phân vị tăng dần');
    ok(mc.lossProb >= 0 && mc.lossProb <= 1);
    eq(q.monteCarlo(trades.slice(0, 5)), null, 'ít lệnh');
    const sm = q.summary({ equity: [{ time: 0, value: 1 }, { time: DAY * 400, value: 1.2 }], trades: trades.map(function (t, k) { return Object.assign({ symbol: 'A', sessions: 3, entryTime: k }, t); }), capital: 1 });
    ok(sm.tstat > 2, 't-stat cao khi lãi đều: ' + sm.tstat);
    const c = q.optCandidates('maCross');
    ok(c.length >= 10 && c.length <= 25, 'số tổ hợp ' + c.length);
    ok(c.every(function (p) { return p.fast < p.slow; }), 'bỏ tổ hợp sai (MA nhanh ≥ MA chậm)');
    ok(c.some(function (p) { return p.fast === 20 && p.slow === 50; }), 'có bộ mặc định');
    const sp = q.wfoSplits(T0, T0 + 1000 * DAY, 5);
    eq(sp.length, 4);
    eq(sp[0].trainFrom, T0);
    ok(sp[1].trainTo < sp[1].testFrom && sp[3].testTo === T0 + 1000 * DAY);
    const ch = q.chainEquity([[{ time: 1, value: 100 }, { time: 2, value: 110 }], [{ time: 3, value: 50 }, { time: 4, value: 55 }]], 1000);
    eq(Math.round(ch[3].value), 1210, 'nối đường vốn');
  });

  test('Độ đều qua các năm', function () {
    const y = function (yr, m) { return Date.UTC(yr, m, 15) / 1000; };
    const curve = [{ time: y(2022, 0), value: 100 }, { time: y(2022, 11), value: 110 }, { time: y(2023, 11), value: 99 }, { time: y(2024, 11), value: 120 }];
    const bn = [{ time: y(2022, 0), value: 100 }, { time: y(2022, 11), value: 105 }, { time: y(2023, 11), value: 110 }, { time: y(2024, 11), value: 112 }];
    const c = q.consistency(curve, bn);
    eq(c.years, 3); eq(c.positive, 2); eq(c.beat, 2);
  });

  test('Xoay vòng hằng quý ít lệnh hơn hằng tuần, lọc động lượng dương', function () {
    const n = 400, syms = ['B1', 'B2', 'B3', 'B4'], bars = {};
    syms.forEach(function (s, k) { bars[s] = mk(walk(n, 11 + k, k < 2 ? 0.002 : -0.002)); });
    const base = { capital: 1e8, start: bars.B1[300].time, topN: 2, weights: { trend: 50, momentum: 50 } };
    const w = q.rotation({ symbols: syms, bars: bars }, Object.assign({ rebalance: 'week' }, base));
    const qq = q.rotation({ symbols: syms, bars: bars }, Object.assign({ rebalance: 'quarter' }, base));
    ok(w.rebalances.length > qq.rebalances.length, 'tuần ' + w.rebalances.length + ' > quý ' + qq.rebalances.length);
    const a = q.rotation({ symbols: syms, bars: bars }, Object.assign({ absMomentum: true, topN: 4 }, base, { topN: 4 }));
    ok(a.rebalances.some(function (r) { return r.picks.length < 4; }), 'bỏ mã động lượng âm');
  });

  test('Kết quả theo trạng thái thị trường', function () {
    const n = 300;
    const idx = mk(Array.from({ length: n }, function (_, i) { return i < 150 ? 1000 + i * 3 : 1450 - (i - 150) * 3; }));
    const curve = idx.map(function (b, i) { return { time: b.time, value: 100 * Math.pow(1.001, Math.min(i, 160)) }; });
    const r = q.regimeSplit(curve, idx, 50);
    ok(r.up.ann > 0, 'lãi khi chỉ số trên MA');
    ok(r.down.days > 50 && Math.abs(r.down.ann) < 0.05, 'đứng yên khi dưới MA');
    eq(q.regimeSplit(curve, idx.slice(0, 10), 50), null);
  });

  test('Lọc từng mã kiểu Clenow', function () {
    const up = mk(Array.from({ length: 130 }, function (_, i) { return 10 + i * 0.05; }));
    ok(q.stockOk(up, 129, 'ma'), 'trên SMA100');
    ok(!q.stockOk(up, 50, 'ma'), 'chưa đủ 100 phiên');
    const gap = up.map(function (b) { return Object.assign({}, b); });
    gap[120].close = gap[119].close * 1.2;
    ok(q.stockOk(gap, 125, 'ma') && !q.stockOk(gap, 125, 'magap'), 'nhảy giá 20% bị loại');
  });

  test('Phân tích lệnh theo lý do bán và theo mã', function () {
    const tr = [
      { symbol: 'A', reason: 'signal', pnl: 100, pnlPct: 0.1 }, { symbol: 'A', reason: 'stop', pnl: -30, pnlPct: -0.05 },
      { symbol: 'B', reason: 'signal', pnl: -20, pnlPct: -0.02 }, { symbol: 'C', reason: 'signal', pnl: -10, pnlPct: -0.01 },
      { symbol: 'D', reason: 'signal', pnl: -5, pnlPct: -0.01 }, { symbol: 'E', reason: 'take', pnl: 5, pnlPct: 0.02, open: true },
    ];
    const b = q.breakdown(tr);
    eq(b.byReason[0].reason, 'signal'); eq(b.byReason[0].n, 4);
    eq(b.best[0].symbol, 'A'); eq(b.worst[0].symbol, 'B');
    ok(b.topShare > 1, 'các mã khác cộng lại lỗ');
  });

  test('Gộp đường vốn chia đều', function () {
    const a = [{ time: 1, value: 100 }, { time: 2, value: 120 }, { time: 3, value: 150 }];
    const b = [{ time: 1, value: 50 }, { time: 3, value: 25 }];
    const r = q.blend([a, b], 1000);
    eq(r.length, 3);
    eq(r[0].value, 1000);
    eq(r[1].value, 500 * 1.2 + 500 * 1, 'thiếu điểm giữ giá trị trước');
    eq(r[2].value, 500 * 1.5 + 500 * 0.5);
  });

  test('Toán hạng mới: ADX, ATR %, GTGD, mạnh hơn VN-Index', function () {
    const n = 120;
    const bars = mk(Array.from({ length: n }, function (_, i) { return 10 + i * 0.1; }), T0, 2e6);
    const idx = mk(Array.from({ length: n }, function () { return 1000; }));
    const rules = { entry: { join: 'and', conds: [
      { a: { k: 'rs', n: 20 }, op: 'gt', b: { k: 'const', v: 5 } },
      { a: { k: 'adx', n: 14 }, op: 'gt', b: { k: 'const', v: 20 } },
      { a: { k: 'valsma', n: 20 }, op: 'gt', b: { k: 'const', v: 1 } },
      { a: { k: 'atrpct', n: 14 }, op: 'lt', b: { k: 'const', v: 10 } }] },
      exit: { join: 'and', conds: [{ a: { k: 'value' }, op: 'lt', b: { k: 'const', v: 0 } }] } };
    const cr = q.cleanRules(rules);
    ok(q.rulesNeedIndex(cr), 'cần VN-Index');
    const sig = q.ruleSignals(cr, bars, { index: idx });
    ok(sig.entry.some(Boolean), 'có tín hiệu mua khi mã tăng mạnh hơn chỉ số đứng yên');
    const none = q.ruleSignals(cr, bars, {});
    ok(!none.entry.some(Boolean), 'thiếu VN-Index thì không báo');
    eq(q.scaleWarnings(cr).length, 0, 'không cảnh báo thang đo');
  });

  test('Danh mục hôm nay dùng cùng bộ lọc động lượng dương', function () {
    const n = 300, bars = {};
    ['U1', 'U2', 'D1', 'D2'].forEach(function (s, k) { bars[s] = mk(Array.from({ length: n }, function (_, i) { return k < 2 ? 10 + i * 0.05 : 30 - i * 0.05; })); });
    const all = q.currentScores({ symbols: Object.keys(bars), bars: bars }, { weights: { lowvol: 100 } });
    const pos = q.currentScores({ symbols: Object.keys(bars), bars: bars }, { weights: { lowvol: 100 }, absMomentum: true });
    eq(all.length, 4);
    eq(pos.map(function (r) { return r.symbol; }).sort().join(','), 'U1,U2', 'bỏ mã động lượng âm');
  });

  test('Lưới tối ưu cho chiến lược tự ghép', function () {
    const rules = { entry: { join: 'and', conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'hh', n: 20 } }, { a: { k: 'close' }, op: 'gt', b: { k: 'sma', n: 50 } }] },
      exit: { join: 'and', conds: [{ a: { k: 'close' }, op: 'lt', b: { k: 'll', n: 20 } }] } };
    const c = q.optRuleCandidates(rules);
    eq(c.length, 25, '5 × 5 tổ hợp');
    ok(c.some(function (x) { return x.rules.entry.conds[0].b.n === 20 && x.rules.entry.conds[1].b.n === 50; }), 'có bộ gốc');
    ok(c.every(function (x) { return x.rules.entry.conds[0].b.n === x.rules.exit.conds[0].b.n; }), 'cùng chu kỳ đổi cùng nhau');
  });

  test('Kế hoạch lệnh: khối lượng theo tỷ trọng / biến động, cắt lỗ dự kiến', function () {
    const bars = mk(Array.from({ length: 60 }, function (_, i) { return 20 + (i % 2) * 0.4; }));
    const a = q.orderPlan(bars, { equity: 1e9, positionPct: 0.1, stopLoss: 0.07, band: 0.07 });
    eq(a.shares % 100, 0, 'lô 100');
    ok(a.value <= 1e8 && a.value > 0.9e8, 'gần 10% vốn');
    ok(Math.abs(a.stop - a.price * 0.93) < 1e-9 && Math.abs(a.ceiling - a.price * 1.07) < 1e-9);
    const b = q.orderPlan(bars, { equity: 1e9, positionPct: 0.5, sizing: 'vol', atrStop: 2 });
    ok(b.value < 0.5e9, 'theo biến động mua ít hơn tỷ trọng tối đa');
    ok(b.stop < b.price, 'cắt lỗ ATR dưới giá');
  });

  // ---------- Mua bán từng phần ----------
  const FREE = { buyFee: 0, sellFee: 0, sellTax: 0 };
  function flat(list) { return list.map(function (c, i) { return { time: T0 + i * DAY, open: c, close: c, high: c, low: c, volume: 1e6 }; }); }
  function partRun(list, entry, exit, o) {
    return q.portfolio({ symbols: ['AAA'], bars: { AAA: flat(list) } }, Object.assign({ signals: { AAA: { entry: flags(list.length, entry), exit: flags(list.length, exit) } },
      capital: 1e8, costs: FREE, start: T0, maxPositions: 1, positionPct: 1 }, o));
  }
  test('Từng phần: mua phần kế khi giá tăng, giá vốn bình quân, một vị thế là một giao dịch', function () {
    const r = partRun([10, 10, 10.2, 10.6, 10.6, 11, 11, 12, 12], [0], [7], { inParts: 2, inStep: 0.05 });
    eq(r.trades.length, 1); const t = r.trades[0];
    eq(t.fills.map(function (f) { return f.side[0] + f.shares; }).join(' '), 'b5000 b4700 s9700');
    ok(Math.abs(t.entryPrice - (5000 * 10 + 4700 * 10.6) / 9700) < 1e-9, 'giá vốn ' + t.entryPrice);
    eq(t.pnl, 9700 * 12000 - 5000 * 10000 - 4700 * 10600);
    eq(r.equity[r.equity.length - 1].value, 1e8 + t.pnl);
  });
  test('Từng phần: giá không đi đủ bước thì không mua thêm; bước âm mua khi giảm', function () {
    eq(partRun([10, 10, 10.2, 10.3, 10.3, 10.3], [0], [], { inParts: 3, inStep: 0.05 }).trades[0].fills.length, 1);
    const t = partRun([10, 10, 9.6, 9.6, 9.2, 9.2, 9.2, 9.2], [0], [], { inParts: 3, inStep: -0.04 }).trades[0];
    eq(t.fills.length, 3); ok(t.entryPrice < 9.7, 'bình quân xuống');
  });
  test('Từng phần: phần mua thêm chưa về (T+2) thì bán sau, không bán cả lô', function () {
    const t = partRun([10, 10, 10.6, 10.6, 10.6, 10.6, 10.6], [0], [3], { inParts: 2, inStep: 0.05 }).trades[0];
    eq(t.fills.map(function (f) { return f.side[0] + (f.t - T0) / DAY; }).join(' '), 'b1 b3 s4 s5');
    eq(t.open, false); eq(t.shares, t.fills[0].shares + t.fills[1].shares);
  });
  test('Từng phần: bán bớt theo mốc lãi, tròn lô, về giá vốn thì bán hết', function () {
    const o = { outAt: 0.1, outPct: 0.33, outTimes: 2, outEven: true };
    const t = partRun([10, 10, 10, 11, 11, 12, 12, 10, 10, 10], [0], [], o).trades[0];
    eq(t.fills.map(function (f) { return f.side[0] + f.shares + '@' + f.px; }).join(' '), 'b10000@10 s3300@11 s3300@12 s3400@10');
    eq(t.reason, 'even'); eq(t.pnl, 3300 * 1000 + 3300 * 2000);
    const h = partRun([10, 10, 10, 11, 11, 11], [0], [], o).trades[0];
    eq(h.open, true); eq(h.shares, 6700); eq(h.pnl, 10000 * 1000); eq(h.stop, 10);
  });
  test('Từng phần: tiền không tự sinh ra, tắt thì giống hệt cách cũ', function () {
    const bars = { AAA: mk(walk(400, 3, 0.0004)), BBB: mk(walk(400, 5, 0.0002)), CCC: mk(walk(400, 9, 0)) }, data = { symbols: Object.keys(bars), bars: bars };
    const base = { def: { mode: 'preset', strategy: 'maCross', params: {} }, capital: 1e8, start: T0 + 60 * DAY, maxPositions: 3, positionPct: 0.33, stopLoss: 0.07, slippage: 0.001, settleAfternoon: true };
    const r = q.portfolio(data, Object.assign({}, base, { inParts: 3, inStep: 0.02, outAt: 0.05, outPct: 0.4, outTimes: 2 }));
    const pnl = r.trades.reduce(function (a, t) { return a + t.pnl; }, 0);
    ok(Math.abs(1e8 + pnl - r.equity[r.equity.length - 1].value) < 10, 'lệch tiền');
    eq(JSON.stringify(q.portfolio(data, base).equity), JSON.stringify(q.portfolio(data, Object.assign({}, base, { inParts: 1, inStep: 0, outAt: 0 })).equity));
  });
  test('Từng phần: cấu hình lưu, bước mua thêm phải hẹp hơn cắt lỗ', function () {
    const raw = { mode: 'preset', strategy: 'maCross', universe: 'vn30', capital: 1e8 };
    const c = q.normalizeConfig(raw); eq(c.inParts, 1); eq(c.outAt, 0);
    const d = q.normalizeConfig(Object.assign({}, raw, { inParts: '3', inStep: '-4', stopLoss: 8, outAt: '10', outPct: '30', outTimes: '2', outEven: '1' }));
    eq([d.inParts, d.inStep, d.outAt, d.outPct, d.outTimes, d.outEven].join(), '3,-4,10,30,2,true');
    ok(/mua 3 phần/.test(q.describe(d)) && /bán bớt 30%/.test(q.describe(d)));
    throws(function () { q.normalizeConfig(Object.assign({}, raw, { inParts: 2, inStep: -8, stopLoss: 7 })); }, /chưa kịp mua thêm/);
  });

  test('Mua đều cả rổ: trung bình lợi nhuận các mã đủ thanh khoản; thua mốc thì lợi thế yếu', function () {
    const a = mk(Array.from({ length: 40 }, function (_, i) { return 10 * Math.pow(1.01, i); }));
    const b = mk(Array.from({ length: 40 }, function () { return 10; }));
    const ew = q.equalWeight({ symbols: ['A', 'B'], bars: { A: a, B: b } }, { capital: 100, start: a[0].time });
    eq(ew.length, 40);
    ok(Math.abs(ew[1].value - 100.5) < 1e-9, 'phiên đầu +0,5%: ' + ew[1].value);
    const m = { trades: 30, cagr: 0.05, sharpe: 0.6, profitFactor: 1.4, tstat: 2.5, totalReturn: 0.2 };
    eq(q.edge(m, { trades: 10, cagr: 0.04, sharpe: 0.5 }, null, { cagr: 0.1, sharpe: 1 }).level, 'weak');
    eq(q.edge(m, { trades: 10, cagr: 0.04, sharpe: 0.5 }, null, { cagr: 0.02, sharpe: 0.3 }).level, 'edge');
  });

  // ---------- Báo cáo ----------
  const failed = results.filter(function (r) { return !r.ok; });
  if (isNode) {
    results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' bài kiểm tra đạt.');
    process.exitCode = failed.length ? 1 : 0;
  }
})();
