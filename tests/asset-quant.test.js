// Kiểm thử Quant tài sản thế giới (js/asset-quant.js) và lọc coin (js/crypto-scan.js).
// Chạy: `node tests/asset-quant.test.js`.
(function () {
  const path = require('path');
  globalThis.window = globalThis;
  require(path.join(__dirname, '../js/indicators.js'));
  require(path.join(__dirname, '../js/backtest.js'));
  require(path.join(__dirname, '../js/asset-quant.js'));
  require(path.join(__dirname, '../js/crypto-scan.js'));
  const aq = window.VST.assetQuant, cs = window.VST.cryptoScan, bt = window.VST.backtest;
  const results = [];
  function test(name, fn) { try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); } }
  function eq(a, b, m) { if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
  function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
  function near(a, b, eps, m) { if (!(Math.abs(a - b) <= eps)) throw new Error((m ? m + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  const T0 = 1700000000;
  function mk(closes, vol) {
    return closes.map(function (c, i) {
      const o = i ? closes[i - 1] : c;
      return { time: T0 + i * 86400, open: o, high: Math.max(o, c) * 1.002, low: Math.min(o, c) * 0.998, close: c, volume: vol == null ? 1000 : (typeof vol === 'function' ? vol(i) : vol) };
    });
  }

  test('costs: không T+2, bán khống được, phí theo loại, đòn bẩy → ký quỹ', function () {
    const c = aq.costs('coin', { leverage: 5, price: 100000, capital: 10000 });
    eq(c.settleDays, 0); eq(c.shortable, true); eq(c.sellTax, 0); near(c.buyFee, 0.001, 1e-12); near(c.margin, 0.2, 1e-12);
    const f = aq.costs('forex', { price: 1.08, capital: 10000 });
    near(f.buyFee, 0.0001, 1e-12); eq(f.margin, 1);
    eq(aq.costs('forex', { leverage: 7 }).margin, 1, 'đòn bẩy lạ → 1');
    ok(f.lotSize > 0 && f.lotSize * 1.08 <= 10000 / 1e4 + 1e-9, 'lô nhỏ');
  });

  test('strategies: bỏ phái sinh, trong ngày, VN-Index; không KL thì bỏ nhóm D', function () {
    const all = aq.strategies(true), nv = aq.strategies(false);
    ['basis', 'orb'].forEach(function (id) { ok(all.indexOf(id) < 0, id); });
    all.forEach(function (id) { const s = bt.STRATEGIES[id]; ok(!s.needsIndex && !s.intraday && !s.derivativeOnly, id); });
    ok(nv.length < all.length);
    nv.forEach(function (id) { ok(bt.STRATEGIES[id].group !== 'D' && id !== 'trendTemplate', id); });
    ok(all.indexOf('maCross') >= 0 && nv.indexOf('maCross') >= 0);
  });

  test('runOne: bán khống không đòn bẩy có lãi khi giá giảm', function () {
    const closes = [];
    for (let i = 0; i < 120; i++) closes.push(100 * Math.pow(0.995, i));
    const bars = mk(closes);
    // tín hiệu: bán ở phiên 60 (mở short), giữ đến cuối
    const sig = { entry: bars.map(function () { return false; }), exit: bars.map(function (_, i) { return i === 60; }) };
    const c = aq.costs('forex', { price: 70, capital: 10000, fee: 0 });
    const r = bt.run(bars, { signals: sig, capital: 10000, costs: c, direction: 'short', startIndex: 50 });
    const t = r.trades[0];
    eq(t.side, 'short'); ok(t.pnl > 0, 'short lãi khi giá giảm: ' + t.pnl);
    near(t.pnlPct, 1 - closes[119] / closes[60], 0.002, 'lãi ≈ mức giảm');
  });

  test('runOne: khớp phiên sau, không chờ T+2; trạng thái & mua và giữ', function () {
    const closes = [];
    for (let i = 0; i < 300; i++) closes.push(100 + 20 * Math.sin(i / 15) + i * 0.05);
    const bars = mk(closes);
    const res = aq.runOne(bars, { strategy: 'maCross', params: { fast: 5, slow: 20, type: 'sma' }, direction: 'both', days: 200, kind: 'forex', fee: 0 });
    ok(res.metrics.trades >= 3, 'có giao dịch');
    res.trades.filter(function (t) { return !t.open; }).forEach(function (t) { ok(t.sessions >= 1); });
    ok(res.trades.some(function (t) { return t.side === 'short'; }), 'có lệnh short khi chọn cả hai chiều');
    near(res.hold, closes[299] / closes[res.start] - 1, 1e-12);
    const st = aq.stateOf(res);
    ok(['buy', 'sell', 'long', 'short', 'flat'].indexOf(st.tone) >= 0 && st.label);
  });

  test('stateOf: lệnh chờ và vị thế', function () {
    eq(aq.stateOf({ pending: { side: 'buy', open: 'long' } }).tone, 'buy');
    eq(aq.stateOf({ pending: { side: 'sell', open: 'short', close: 'long' } }).label, 'Đảo sang bán');
    eq(aq.stateOf({ pending: { side: 'sell', close: 'long', reason: 'signal' } }).tone, 'sell');
    eq(aq.stateOf({ pending: null, open: { side: 'short', entryTime: 5 } }).tone, 'short');
    eq(aq.stateOf({ pending: null, open: null }).tone, 'flat');
  });

  test('runMany + sortRows + summary: dòng lỗi xếp cuối, không ném lỗi', function () {
    const up = mk(Array.from({ length: 300 }, function (_, i) { return 50 + i * 0.3 + 5 * Math.sin(i / 7); }));
    const rows = aq.runMany([
      { symbol: 'AAA', bars: up }, { symbol: 'BBB', bars: up.slice(0, 10) }, { symbol: 'CCC', error: 'Lỗi tải' },
    ], { strategy: 'maCross', params: { fast: 5, slow: 20 }, days: 200, kind: 'coin' });
    eq(rows.length, 3); ok(rows[0].res); ok(rows[1].error); eq(rows[2].error, 'Lỗi tải');
    const s = aq.sortRows(rows, 'ret', -1);
    eq(s[0].symbol, 'AAA');
    const sm = aq.summary(rows);
    eq(sm.total, 3); eq(sm.ok, 1);
  });

  test('rankAll: chỉ chiến lược dùng được, xếp theo tiêu chí', function () {
    const bars = mk(Array.from({ length: 400 }, function (_, i) { return 30 + i * 0.05 + 3 * Math.sin(i / 9); }), 0);
    const rows = aq.rankAll(bars, { days: 300, kind: 'forex', hasVolume: false, by: 'sharpe' });
    eq(rows.length, aq.strategies(false).length);
    ok(rows.every(function (r) { return bt.STRATEGIES[r.id].group !== 'D'; }));
  });

  test('normalize: thiết lập lạ về mặc định, tham số kẹp', function () {
    const n = aq.normalize({ strategy: 'basis', direction: 'x', period: '9y', feePct: -3, leverage: 4, symbols: ['EURUSD', 'bad sym', 5] }, 'coin');
    eq(n.strategy, 'maCross'); eq(n.direction, 'long'); eq(n.period, '2y'); eq(n.feePct, 0); eq(n.leverage, 1);
    eq(n.symbols.length, 1);
    const m = aq.normalize({ strategy: 'maCross', params: { fast: 1, slow: 9999, type: 'zzz' } }, 'forex');
    eq(m.params.fast, 2); eq(m.params.slow, 400); eq(m.params.type, 'sma'); near(m.feePct, 0.01, 1e-12);
    const o = aq.toRunOpts(Object.assign(m, { stopPct: 5 }));
    eq(o.days, 730); near(o.stopLoss, 0.05, 1e-12);
  });

  test('cryptoScan.metrics: RSI, MA, đột biến KL dùng nến đã đóng, vượt đỉnh', function () {
    const closes = Array.from({ length: 260 }, function (_, i) { return 100 + i; });
    const bars = mk(closes, function (i) { return i === 258 ? 5000 : 1000; });
    const now = (T0 + 259 * 86400) * 1000 + 3600000; // nến cuối đang chạy
    const m = cs.metrics(bars, now);
    eq(Math.round(m.rsi), 100); ok(m.d50 > 0 && m.d200 > 0); near(m.volRatio, 5, 1e-9); eq(m.breakout, true);
    near(m.chg30, closes[259] / closes[229] - 1, 1e-12); ok(m.fromHigh <= 0 && m.fromHigh > -0.01);
    eq(cs.metrics(bars.slice(0, 10)), null);
  });

  test('cryptoScan.run: tiêu chí, thiếu số liệu không đạt, mẫu, needs', function () {
    const rows = [
      { id: 'a', cap: 5e9, vol: 1e8, chg24h: 2, chg7d: 8, m: { rsi: 60, d50: 0.1, d200: 0.2, breakout: true, volRatio: 2, fromHigh: -0.05, vol30: 0.5, chg30: 0.15 }, funding: -0.0001 },
      { id: 'b', cap: 5e8, vol: 1e7, chg24h: -3, chg7d: -9, m: { rsi: 25, d50: -0.1, d200: -0.3, breakout: false, volRatio: 0.8, fromHigh: -0.6, vol30: 1.2, chg30: -0.3 }, funding: 0.0003 },
      { id: 'c', cap: 2e10, vol: 5e8, chg24h: 1, chg7d: 1, m: null, funding: null },
    ];
    const ids = function (f) { return cs.run(rows, f).map(function (r) { return r.id; }).join(','); };
    eq(ids({ capMin: 1 }), 'a,c');
    eq(ids({ rsiMax: 30 }), 'b');
    eq(ids({ aboveMa: 50 }), 'a');
    eq(ids({ belowMa: 200 }), 'b');
    eq(ids({ breakout: true, volRatioMin: 1.5 }), 'a');
    eq(ids({ nearHigh: 10 }), 'a');
    eq(ids({ fundMax: 0 }), 'a');
    eq(ids({ chg30Max: -20 }), 'b');
    eq(ids({ volatMax: 60 }), 'a');
    eq(ids(cs.preset('trend')), 'a');
    eq(ids(cs.preset('oversold')), '', 'b có KL 10 triệu < 20 triệu');
    eq(ids({ bogus: 5 }), 'a,b,c');
    const nd = cs.needs({ capMin: 1, fundMin: 0.01 });
    eq(nd.bars, false); eq(nd.funding, true);
    eq(cs.needs({ above200: true }).bars, true);
    eq(cs.describe('aboveMa', 50), 'Giá trên đường MA50');
    eq(cs.sortRows(rows, 'rsi', -1)[0].id, 'a');
  });

  const fail = results.filter(function (r) { return !r.ok; });
  results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
  console.log('\n' + (results.length - fail.length) + '/' + results.length + ' bài kiểm tra đạt.');
  if (fail.length) process.exitCode = 1;
})();
