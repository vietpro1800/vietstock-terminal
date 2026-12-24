// Kiểm thử js/daily.js: thời gian phiên, KL ước tính cả phiên, luật điểm mua, chấm điểm, top mã, kiểm chứng nội bộ.
// Chạy: `node tests/daily.test.js`.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/indicators.js'));
    require(path.join(__dirname, '../js/backtest.js'));
    require(path.join(__dirname, '../js/daily.js'));
  }
  const d = window.VST.daily;
  const results = [];
  const DAY = 86400;
  const T0 = 1640970000; // 01/01/2022 0h giờ VN
  const H = 3600;

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + expected + ', nhận ' + actual);
  }
  function near(a, b, msg) { if (Math.abs(a - b) > 1e-9) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
  function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }

  test('joinReasons: từ ý thứ hai viết thường chữ đầu, giữ chữ viết tắt', function () {
    eq(d.joinReasons(['Nền 15 phiên biên độ 5,8%', 'KL 5 phiên bằng 40% TB 50 phiên', 'Cách đỉnh nền 0,3%', 'Nhóm Ngân hàng đang hút tiền']),
      'Nền 15 phiên biên độ 5,8%, KL 5 phiên bằng 40% TB 50 phiên, cách đỉnh nền 0,3%, nhóm Ngân hàng đang hút tiền');
    eq(d.joinReasons([]), ''); eq(d.joinReasons(['Vượt đỉnh 55 phiên']), 'Vượt đỉnh 55 phiên');
  });

  function mk(closes, start, vol) {
    return closes.map(function (c, i) {
      const o = i ? closes[i - 1] : c;
      return { time: (start || T0) + i * DAY, open: o, close: c, high: Math.max(o, c) * 1.01, low: Math.min(o, c) * 0.99, volume: vol || 1e6 };
    });
  }
  // 60 phiên đi ngang ở giá 10 (cao 10,1, thấp 9,9, KL 1 triệu = GTGD 10 tỷ) và phiên cuối tùy chọn.
  function base(last, n) {
    const out = [];
    for (let i = 0; i < (n || 60); i++) out.push({ time: T0 + i * DAY, open: 10, close: 10, high: 10.1, low: 9.9, volume: 1e6 });
    out.push(Object.assign({ time: T0 + out.length * DAY, open: 10 }, last));
    return out;
  }
  function walk(n, seed, drift) {
    let x = seed, p = 20;
    const out = [];
    for (let i = 0; i < n; i++) {
      x = (x * 9301 + 49297) % 233280;
      const r = x / 233280;
      const c = Math.max(1, p * (1 + drift + (r - 0.5) * 0.06));
      out.push({ time: T0 + i * DAY, open: p, close: c, high: Math.max(p, c) * 1.005, low: Math.min(p, c) * 0.995, volume: 2e6 * (0.5 + 2 * r * r) });
      p = c;
    }
    return out;
  }

  test('Thời gian phiên: phần phiên đã qua', function () {
    eq(d.sessionFraction(T0 + 8 * H), 0);
    near(d.sessionFraction(T0 + 10 * H), 60 / 255);
    near(d.sessionFraction(T0 + 12 * H), 150 / 255, 'nghỉ trưa');
    near(d.sessionFraction(T0 + 14 * H), 210 / 255);
    eq(d.sessionFraction(T0 + 14.9 * H), 1);
    ok(!d.sessionDone(T0 + 14.9 * H) && d.sessionDone(T0 + 15 * H), 'chốt phiên lúc 15:00');
  });

  test('Phần KL đã khớp theo đường KL trong ngày (VST.VOL_CURVE)', function () {
    const curve = [[540, 0], [600, 0.2], [690, 0.4], [780, 0.4], [870, 0.9], [885, 0.9]];
    eq(d.sessionFraction(T0 + 8 * H, curve), 0);
    near(d.sessionFraction(T0 + 9.5 * H, curve), 0.1, 'nội suy');
    near(d.sessionFraction(T0 + 12 * H, curve), 0.4, 'nghỉ trưa đứng yên');
    near(d.sessionFraction(T0 + 14.6 * H, curve), 0.9, 'đang chờ ATC');
    eq(d.sessionFraction(T0 + 14.75 * H, curve), 1, 'đã khớp ATC');
    const bars = mk([10, 11, 12], T0, 1000);
    const p = d.projectToday(bars, bars[2].time + 12 * H, 0.15, curve);
    near(p.bars[2].volume, 1000 / 0.4, 'KL đến trưa / 40%');
    near(d.projectToday(bars, bars[2].time + 12 * H, 0.15, null).bars[2].volume, 1000 / (150 / 255), 'null = theo thời gian');
  });

  test('KL phiên đang chạy quy ra ước tính cả phiên, có sàn đầu phiên', function () {
    const bars = mk([10, 11, 12], T0, 1000);
    const day2 = bars[2].time;
    const mid = d.projectToday(bars, day2 + 10 * H, 0.2);
    ok(mid.live, 'đang trong phiên');
    near(mid.bars[2].volume, 1000 / (60 / 255));
    eq(bars[2].volume, 1000, 'không sửa mảng gốc');
    const early = d.projectToday(bars, day2 + 9 * H + 10 * 60, 0.2);
    near(early.bars[2].volume, 1000 / 0.2, 'đầu phiên dùng sàn 20%');
    const after = d.projectToday(bars, day2 + 15.5 * H, 0.2);
    ok(!after.live && after.bars === bars, 'sau phiên giữ nguyên');
    ok(!d.projectToday(bars, day2 + DAY + 10 * H, 0.2).live, 'nến cuối là hôm qua');
  });

  test('Điểm mua: vượt đỉnh 20 phiên, KL gấp 1,5, GTGD từ 10 tỷ, trên MA20', function () {
    const bars = base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 });
    const m = d.metricsAt(bars, bars.length - 1, 'hose');
    near(m.change, 0.03);
    near(m.volRatio, 2);
    near(m.value, 20.6e9);
    ok(m.breakout && m.breakout55 && m.aboveMa && !m.nearCeil, 'vượt đỉnh, trên MA20, chưa sát trần');
    ok(m.buy && !m.watch, 'đạt điểm mua');
    const weak = base({ close: 10.3, high: 10.35, low: 10.0, volume: 1.4e6 });
    const w = d.metricsAt(weak, weak.length - 1, 'hose');
    ok(!w.buy && w.watch, 'KL 1,4 lần: chỉ theo dõi');
    eq(d.metricsAt(bars, 10, 'hose'), null, 'chưa đủ 20 phiên');
  });

  test('Điểm mua không cần vượt đỉnh khi tăng từ 3% và giá ở gần mức cao nhất phiên', function () {
    const mkb = function (high) {
      const b = base({ close: 10.35, high: high, low: 10.0, volume: 2e6 });
      b[50].high = 11; // đỉnh 20 phiên ở 11
      return d.metricsAt(b, b.length - 1, 'hose');
    };
    const good = mkb(10.4);
    ok(!good.breakout && good.buy, 'tăng 3,5%, giá ở 87% biên độ phiên');
    ok(!mkb(10.9).buy, 'giá ở dưới biên độ phiên thì không báo');
  });

  test('Bỏ mã sát trần theo sàn, dưới MA20, quá xa MA20, thanh khoản thấp', function () {
    const ceil = base({ close: 10.69, high: 10.7, low: 10.0, volume: 2e6 });
    ok(!d.metricsAt(ceil, ceil.length - 1, 'hose').buy, 'HOSE +6,9% sát trần 7%');
    ok(d.metricsAt(ceil, ceil.length - 1, 'hnx').buy, 'HNX trần 10% nên vẫn mua được');
    const low = base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 });
    for (let i = 41; i < 60; i++) { low[i].close = 11; low[i].high = 11.1; low[i].low = 10.9; }
    low[59].close = 10.0; low[59].high = 10.1; low[59].low = 9.9;
    ok(!d.metricsAt(low, low.length - 1, 'hose').aboveMa, 'dưới MA20');
    ok(!d.metricsAt(low, low.length - 1, 'hose').buy, 'dưới MA20 không báo');
    const far = base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 });
    for (let i = 0; i < 60; i++) { far[i].close = 8.8; far[i].high = 8.9; far[i].low = 8.7; }
    far[59].close = 10; far[59].high = 10.1; far[59].low = 9.9;
    ok(!d.metricsAt(far, far.length - 1, 'upcom').buy, 'cách MA20 hơn 15%');
    const thin = base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e5 });
    for (let i = 0; i < 60; i++) thin[i].volume = 1e5;
    ok(!d.metricsAt(thin, thin.length - 1, 'hose').buy, 'GTGD 2 tỷ');
  });

  test('Chấm điểm 0–100', function () {
    const full = { volRatio: 6, breakout: true, breakout55: true, change: 0.07, closePos: 1, trendUp: true };
    eq(d.score(full, true, false), 100);
    eq(d.score(full, false, true), 92, 'nhóm có tiền vào');
    eq(d.score({ volRatio: 1.5, breakout: false, breakout55: false, change: 0.03, closePos: 0.7, trendUp: false }, false, false), 24);
  });

  test('Top mã: điểm mua trước, nhóm hút tiền cộng điểm, bù mã theo dõi khi chưa đủ', function () {
    const bars = {
      A: base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 }),
      A2: base({ close: 10, high: 10.1, low: 9.9, volume: 1e6 }),
      A3: base({ close: 10, high: 10.1, low: 9.9, volume: 1e6 }),
      B: base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 }),
      C: base({ close: 10.3, high: 10.35, low: 10.0, volume: 1.4e6 }),
      D: base({ close: 9.9, high: 10.0, low: 9.8, volume: 3e6 }),
      E: base({ close: 10.3, high: 10.35, low: 10.0, volume: 2e6 }, 59), // nến cuối là phiên trước
    };
    const syms = Object.keys(bars);
    const sec = function (s) { return s[0] === 'A' ? 'X' : 'Y' + s; };
    const ex = function () { return 'hose'; };
    const data = { symbols: syms, bars: bars };
    const r = d.buyPoints(data, sec, ex, { min: 5, max: 10 });
    eq(r.flow.hot.join(','), 'X', 'nhóm X hút tiền');
    eq(r.picks.map(function (p) { return p.symbol; }).join(','), 'A,B,C');
    eq(r.picks.map(function (p) { return p.tier; }).join(','), 'buy,buy,watch');
    eq(r.buy, 2);
    eq(r.picks[0].score - r.picks[1].score, 15, 'A hơn B đúng 15 điểm nhóm hút tiền');
    ok(r.picks[0].reasons.indexOf('Nhóm X đang hút tiền') >= 0, 'lý do nhóm hút tiền');
    ok(r.picks[0].reasons[0] === 'Vượt đỉnh 55 phiên', 'lý do vượt đỉnh');
    eq(d.buyPoints(data, sec, ex, { min: 1, max: 10 }).picks.length, 2, 'đủ min thì không bù');
    eq(d.buyPoints(data, sec, ex, { min: 1, max: 1 }).picks[0].symbol, 'A', 'tối đa max mã');
  });

  test('Lệnh kiểm chứng: chốt lời, cắt lỗ, giữ tối đa, T+2', function () {
    const costs = { buyFee: 0, sellFee: 0, sellTax: 0, settleDays: 2 };
    const p = d.BUY;
    const up = mk([10, 10.7, 10.8, 10.9, 11]);
    const t1 = d.simulate(up, 0, p, costs);
    eq(t1.exitIndex, 2, 'lãi 7% ở phiên 1 nhưng T+2 nên bán phiên 2');
    near(t1.ret, 0.08);
    eq(d.simulate(mk([10, 10.1, 10.1, 10.1, 10.1, 10.1]), 0, p, costs).exitIndex, 4, 'giữ đủ 4 phiên');
    eq(d.simulate(mk([10, 9.9, 9.6]), 0, p, costs).exitIndex, 2, 'cắt lỗ 4%');
    ok(d.simulate(mk([10, 10.1]), 0, p, costs).open, 'chưa đủ phiên thì lệnh còn mở');
  });

  test('Kiểm chứng nội bộ chạy trên dữ liệu giả lập', function () {
    const bars = {}, syms = [];
    for (let k = 0; k < 30; k++) { const s = 'S' + k; syms.push(s); bars[s] = walk(300, 17 + k * 13, 0.001); }
    const c = d.check({ symbols: syms, bars: bars }, function () { return 'hose'; }, { minValue: 1e9, minAvgValue: 1e9 });
    ok(c.trades > 0, 'có lệnh');
    ok(c.winRate >= 0 && c.winRate <= 1 && isFinite(c.avgRet), 'tỷ lệ thắng, lãi trung bình hợp lệ');
  });

  test('replay: mua giá mở cửa phiên sau, T+2 bán giá đóng cửa, bỏ khi mở cửa ở trần, so với VN-Index', function () {
    const p = Object.assign({}, d.BUY, { minValue: 1, minAvgValue: 1, from: 21 });
    const closes = [];
    for (let k = 0; k < 21; k++) closes.push(10 + (k % 2) * 0.1);
    closes.push(10.5, 10.6, 10.7, 10.8, 11.3, 11.3, 11.3);
    const bars = mk(closes);
    bars[21].volume = 5e6; bars[21].high = 10.5; bars[21].low = 10.1;
    const idx = mk(closes.map(function () { return 1000; }));
    const r = d.replay({ symbols: ['AAA'], bars: { AAA: bars } }, function () { return 'hose'; }, Object.assign({ index: idx, slippage: 0 }, p));
    eq(r.trades + r.open, 1, 'một lệnh');
    const t = r.list[0];
    ok(t.hold >= 2, 'giữ ít nhất 2 phiên');
    ok(t.alpha != null && Math.abs(t.alpha - t.ret) < 1e-9, 'VN-Index đứng yên nên alpha = lãi');
    eq(r.up.trades + r.down.trades + r.up.open + r.down.open <= 1, true, 'tách theo thị trường');
    const b2 = bars.map(function (b) { return Object.assign({}, b); });
    b2[22].open = 10.5 * 1.07; b2[22].high = b2[22].open;
    const r2 = d.replay({ symbols: ['AAA'], bars: { AAA: b2 } }, function () { return 'hose'; }, p);
    eq(r2.blocked, 1, 'bị chặn vì trần');
  });

  test('marketState: tăng / giảm / chưa đủ dữ liệu', function () {
    ok(d.marketState(mk([1, 2, 3])) === null);
    eq(d.marketState(mk(Array.from({ length: 60 }, function (_, i) { return 1000 + i * 5; }))).level, 'strong');
    eq(d.marketState(mk(Array.from({ length: 60 }, function (_, i) { return 1000 - i * 5; }))).level, 'weak');
  });

  const failed = results.filter(function (r) { return !r.ok; });
  if (isNode) {
    results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' bài kiểm tra đạt.');
    process.exitCode = failed.length ? 1 : 0;
  }
})();
