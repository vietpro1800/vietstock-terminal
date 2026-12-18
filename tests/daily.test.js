// Kiểm thử js/daily.js: danh sách chiến lược, thời gian phiên, KL ước tính, xếp hạng, lọc mã hôm nay.
// Chạy: `node tests/daily.test.js`.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/indicators.js'));
    require(path.join(__dirname, '../js/backtest.js'));
    require(path.join(__dirname, '../js/quant.js'));
    require(path.join(__dirname, '../js/daily.js'));
  }
  const d = window.VST.daily;
  const bt = window.VST.backtest;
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

  function mk(closes, start, vol) {
    return closes.map(function (c, i) {
      const o = i ? closes[i - 1] : c;
      return { time: (start || T0) + i * DAY, open: o, close: c, high: Math.max(o, c) * 1.01, low: Math.min(o, c) * 0.99, volume: vol || 1e6 };
    });
  }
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

  test('Danh sách chiến lược: Backtest bỏ phái sinh/trong ngày, thư viện, chiến lược đã lưu', function () {
    const list = d.strategies([
      { id: 'a1', name: 'Của tôi', config: { mode: 'preset', strategy: 'maCross', params: bt.defaultParams('maCross') } },
      { id: 'bad', name: 'Hỏng', config: null },
    ]);
    const btIds = Object.keys(bt.STRATEGIES).filter(function (k) { return !bt.STRATEGIES[k].derivativeOnly && !bt.STRATEGIES[k].intraday; });
    eq(list.filter(function (s) { return s.source === 'backtest'; }).length, btIds.length, 'số chiến lược Backtest');
    ok(list.some(function (s) { return s.source === 'library' && s.kind === 'signal'; }), 'có chiến lược quy tắc nổi tiếng');
    list.filter(function (s) { return s.kind === 'factor'; }).forEach(function (s) {
      Object.keys(s.weights).forEach(function (k) { if (s.weights[k] > 0) ok(window.VST.quant.HISTORY_FACTORS.indexOf(k) >= 0, 'nhân tố có lịch sử: ' + k); });
    });
    const mine = list.filter(function (s) { return s.source === 'saved'; });
    eq(mine.length, 1, 'chỉ chiến lược lưu hợp lệ');
    eq(mine[0].id, 'saved:a1');
    const ids = list.map(function (s) { return s.id; });
    eq(new Set(ids).size, ids.length, 'id không trùng');
  });

  test('Thời gian phiên: phần phiên đã qua và bỏ nến phiên chưa chốt', function () {
    eq(d.sessionFraction(T0 + 8 * H), 0);
    near(d.sessionFraction(T0 + 10 * H), 60 / 255);
    near(d.sessionFraction(T0 + 12 * H), 150 / 255, 'nghỉ trưa');
    near(d.sessionFraction(T0 + 14 * H), 210 / 255);
    eq(d.sessionFraction(T0 + 14.9 * H), 1);
    const bars = mk([10, 11, 12]);
    const day2 = bars[2].time;
    eq(d.completedBars(bars, day2 + 10 * H).length, 2, 'trong phiên bỏ nến hôm nay');
    eq(d.completedBars(bars, day2 + 15.5 * H).length, 3, 'sau 15:00 giữ nến hôm nay');
    eq(d.completedBars(bars, day2 + DAY + 10 * H).length, 3, 'nến cuối là hôm qua');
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
  });

  test('Rổ thanh khoản và lợi nhuận theo khung', function () {
    const bars = { A: mk(walk(100, 3, 0), T0, 1e6), B: mk(walk(100, 5, 0), T0, 1e3), C: mk(walk(30, 7, 0), T0, 1e7) };
    const syms = d.liquidSymbols(bars, 1e8, 60);
    eq(syms.join(','), 'A', 'B thanh khoản thấp, C thiếu phiên');
    const eqv = [];
    for (let i = 0; i < 30; i++) eqv.push({ time: T0 + i * DAY, value: 100 + i });
    const r = d.windowReturns(eqv);
    near(r.w, 129 / 124 - 1);
    near(r.m, 129 / 108 - 1);
    near(r.y, 129 / 100 - 1);
  });

  test('Xếp hạng: điểm theo thứ hạng 3 khung, chiến lược không giao dịch xếp cuối', function () {
    const rows = [
      { id: 'a', ret: { w: 0.01, m: 0.05, y: 0.3 }, trades: 5, open: 0, error: '' },
      { id: 'b', ret: { w: 0.05, m: -0.02, y: 0.1 }, trades: 5, open: 1, error: '' },
      { id: 'c', ret: { w: -0.01, m: 0.01, y: -0.1 }, trades: 3, open: 0, error: '' },
      { id: 'z', ret: { w: 0, m: 0, y: 0 }, trades: 0, open: 0, error: '' },
      { id: 'e', ret: { w: null, m: null, y: null }, trades: 0, open: 0, error: 'lỗi' },
    ];
    const r = d.rank(rows);
    eq(r.map(function (x) { return x.id; }).join(','), 'a,b,c,z,e');
    eq(r[0].score, 91.7, 'a: tuần giữa, tháng và năm đầu');
    ok(r[0].steady && !r[1].steady, 'chỉ a lãi cả 3 khung');
    eq(r[3].score, null);
  });

  test('Lọc mã: tín hiệu mua mới bật, ưu tiên tín hiệu mới, thêm chiến lược khi chưa đủ', function () {
    const n = 80;
    const flat = new Array(n).fill(10);
    const mkSig = function (onAt) {
      return function (bars) {
        const e = bars.map(function (b, i) { return onAt.indexOf(i) >= 0 || (onAt.length && i >= onAt[0] && onAt.indexOf(-1) >= 0); });
        return { entry: e, exit: bars.map(function () { return false; }) };
      };
    };
    const bars = { A: mk(flat), B: mk(flat), C: mk(flat), D: mk(flat.slice(0, n - 1)) };
    bars.A[n - 1].close = 11;
    const data = { symbols: ['A', 'B', 'C', 'D'], bars: bars, index: null };
    // Giả lập signalFn bằng chiến lược quy tắc riêng: thay tạm VST.quant.signalFn.
    const Q = window.VST.quant;
    const orig = Q.signalFn;
    const table = {
      s1: { A: [n - 1], B: [n - 3, n - 2, n - 1] },
      s2: { B: [n - 1], C: [n - 6, n - 5, n - 4, n - 3, n - 2, n - 1] },
      s3: { C: [n - 1], D: [n - 2] },
    };
    Q.signalFn = function (def) {
      const t = table[def.id];
      return { fn: function (b) {
        const sym = Object.keys(bars).filter(function (k) { return bars[k] === b; })[0];
        return mkSig((t[sym] || []))(b);
      } };
    };
    try {
      const strats = [{ id: 's1', def: { id: 's1' }, score: 90 }, { id: 's2', def: { id: 's2' }, score: 80 }, { id: 's3', def: { id: 's3' }, score: 70 }];
      const r = d.picks(strats, data, { max: 10, min: 2, freshMax: 3, use: 1 });
      eq(r.used.join(','), 's1', 'đủ 2 mã thì không thêm chiến lược');
      eq(r.picks.map(function (p) { return p.symbol; }).join(','), 'A,B');
      eq(r.picks[0].fresh, 1);
      eq(r.picks[1].fresh, 3);
      near(r.picks[0].change, 0.1);
      const r2 = d.picks(strats, data, { max: 10, min: 3, freshMax: 3, use: 1 });
      eq(r2.used.join(','), 's1,s2,s3', 'chưa đủ 3 mã thì thêm s2, s3');
      // B: s1 (3 phiên) + s2 (mới) → fresh 1, 2 chiến lược; C: s2 quá 3 phiên, s3 mới; D: nến cuối cũ → bỏ.
      eq(r2.picks.map(function (p) { return p.symbol; }).join(','), 'B,A,C');
      eq(r2.picks[0].strategies.join(','), 's1,s2');
    } finally {
      Q.signalFn = orig;
    }
  });

  test('Đánh giá một chiến lược thật trên dữ liệu giả lập không lỗi', function () {
    const syms = ['A', 'B', 'C', 'D'];
    const bars = {};
    syms.forEach(function (s, i) { bars[s] = mk(walk(300, 3 + i * 7, 0.001 * (i - 1)), T0, 5e6); });
    const data = { symbols: syms, bars: bars, index: mk(walk(300, 99, 0.0005), T0, 1e8) };
    const list = d.strategies([]);
    const one = list.filter(function (s) { return s.source === 'backtest'; })[0];
    const row = d.evaluate(one, data, { start: T0 + 100 * DAY, costs: bt.DEFAULT_COSTS });
    eq(row.error, '', 'không lỗi');
    ok(row.ret.y != null, 'có lợi nhuận 1 năm');
  });

  // ---------- Ngắn hạn ----------

  // 30 phiên đi ngang giá 10, KL 1 triệu; phiên cuối theo tham số.
  function base(lastClose, lastVol) {
    const b = mk(new Array(29).fill(10).concat([lastClose]), T0, 1e6);
    b[29].volume = lastVol;
    return b;
  }

  test('Mã nổ: tăng từ 3% hoặc vượt đỉnh 20 phiên, KL gấp 2, GTGD từ 10 tỷ, trên MA20', function () {
    const x = d.burstAt(base(10.5, 3e6), 29);
    ok(x.ok, 'tăng 5%, KL gấp 3, GTGD 31,5 tỷ');
    near(x.volRatio, 3);
    ok(x.breakout, 'vượt đỉnh 20 phiên (10,1)');
    ok(!d.burstAt(base(10.5, 1.5e6), 29).ok, 'KL chỉ gấp 1,5');
    ok(d.burstAt(base(10.5, 1.5e6), 29, Object.assign({}, d.SHORT, { volMult: 1 })).ok, 'nới KL thì đạt');
    const small = mk(new Array(29).fill(1).concat([1.05]), T0, 1e6);
    small[29].volume = 3e6;
    ok(!d.burstAt(small, 29).ok, 'GTGD 3,15 tỷ < 10 tỷ');
    eq(d.burstAt(base(10.5, 3e6), 10), null, 'chưa đủ 20 phiên');
  });

  test('Dòng tiền theo ngành: GTGD so với TB 20 phiên và % giá, chọn nhóm vừa hút tiền vừa tăng', function () {
    const bars = {
      A1: base(10.5, 3e6), A2: base(10.2, 2e6), A3: base(10, 1e6),
      B1: base(9.5, 4e6), B2: base(9.5, 4e6), B3: base(9.5, 4e6),
      C1: base(10.1, 1e6), C2: base(10.1, 1e6), C3: base(10.1, 1e6),
    };
    const sec = function (s) { return s[0]; };
    const data = { symbols: Object.keys(bars), bars: bars };
    const f = d.sectorFlow(data, sec, bars.A1[29].time);
    eq(f.rows[0].sector, 'B', 'B hút tiền nhất nhưng giảm giá');
    ok(f.hot.indexOf('B') < 0, 'B giảm giá nên không chọn');
    eq(f.hot.join(','), 'A,C');
    const a = f.rows.filter(function (r) { return r.sector === 'A'; })[0];
    near(a.ratio, (31.5e9 + 20.4e9 + 10e9) / 30e9);
    eq(a.up, 2);
    const r = d.burstPicks(data, sec, f, { min: 1, max: 10 });
    eq(r.picks.map(function (p) { return p.symbol; }).join(','), 'A1,A2', 'A1 tăng 5%, A2 vượt đỉnh 20 phiên; A3 đứng giá');
    eq(r.picks[0].sector, 'A');
    const r2 = d.burstPicks(data, sec, { rows: f.rows, hot: ['C'] }, { min: 1, max: 10 });
    eq(r2.extra.join(','), 'A', 'nhóm hút tiền không có mã nổ thì lấy thêm nhóm đang tăng');
    ok(r2.picks[0].extra, 'đánh dấu nhóm thêm');
  });

  test('Lệnh ngắn hạn: chốt lời, cắt lỗ, giữ tối đa, T+2', function () {
    const costs = { buyFee: 0, sellFee: 0, sellTax: 0, settleDays: 2 };
    const p = d.SHORT;
    const up = mk([10, 10.7, 10.8, 10.9, 11]);
    const t1 = d.simulate(up, 0, p, costs);
    eq(t1.exitIndex, 2, 'lãi 7% ở phiên 1 nhưng T+2 nên bán phiên 2');
    near(t1.ret, 0.08);
    const flat = mk([10, 10.1, 10.1, 10.1, 10.1, 10.1]);
    eq(d.simulate(flat, 0, p, costs).exitIndex, 4, 'giữ đủ 4 phiên');
    const down = mk([10, 9.9, 9.6]);
    eq(d.simulate(down, 0, p, costs).exitIndex, 2, 'cắt lỗ 4%');
    ok(d.simulate(mk([10, 10.1]), 0, p, costs).open, 'chưa đủ phiên thì lệnh còn mở');
  });

  test('Kiểm chứng ngắn hạn chạy trên dữ liệu giả lập và nhóm hút tiền là tập con', function () {
    const syms = [];
    const bars = {};
    for (let k = 0; k < 12; k++) {
      const s = 'S' + k;
      syms.push(s);
      const cl = walk(200, 3 + k * 11, 0.001);
      bars[s] = cl.map(function (c, i) {
        const o = i ? cl[i - 1] : c;
        return { time: T0 + i * DAY, open: o, close: c, high: Math.max(o, c), low: Math.min(o, c), volume: (c > o * 1.02 ? 6e6 : 2e6) };
      });
    }
    const sec = function (s) { return 'N' + (Number(s.slice(1)) % 3); };
    const c = d.shortCheck({ symbols: syms, bars: bars }, sec, { start: T0 + 50 * DAY });
    ok(c.all.y.trades > 0, 'có lệnh');
    ok(c.hot.y.trades <= c.all.y.trades, 'nhóm hút tiền ít lệnh hơn');
    ok(c.all.w.trades <= c.all.m.trades && c.all.m.trades <= c.all.y.trades, 'khung dài có nhiều lệnh hơn');
  });

  const failed = results.filter(function (r) { return !r.ok; });
  if (isNode) {
    results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' bài kiểm tra đạt.');
    process.exitCode = failed.length ? 1 : 0;
  }
})();
