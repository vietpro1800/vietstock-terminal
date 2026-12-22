// Kiểm thử phần tính của nút "AI Art" (js/chart-auto.js) bằng nến giả lập có hình dạng biết trước:
// node tests/chart-auto.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-auto.js'));
const A = globalThis.VST.chartAuto;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

// Số ngẫu nhiên có hạt giống để kết quả lặp lại được.
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// Nến đi qua các điểm mốc [[vị trí, giá], …], nhiễu nhỏ.
function shape(way, opts) {
  opts = opts || {};
  const r = rng(opts.seed || 7), noise = opts.noise == null ? 0.004 : opts.noise;
  const bars = [], t0 = Date.UTC(2024, 0, 1);
  let prev = way[0][1];
  for (let k = 0; k < way.length - 1; k++) {
    const [i0, p0] = way[k], [i1, p1] = way[k + 1];
    for (let i = i0; i < i1; i++) {
      const next = p0 + ((p1 - p0) * (i + 1 - i0)) / (i1 - i0);
      const o = prev, c = next * (1 + (r() - 0.5) * noise);
      bars.push({ timestamp: t0 + bars.length * 86400000, open: o, high: Math.max(o, c) * (1 + r() * noise), low: Math.min(o, c) * (1 - r() * noise), close: c, volume: 1e5 * (1 + r()) });
      prev = c;
    }
  }
  return bars;
}
function walk(n, seed) {
  const r = rng(seed), bars = [], t0 = Date.UTC(2023, 0, 1);
  let p = 50;
  for (let i = 0; i < n; i++) {
    const o = p;
    p = Math.max(1, p * (1 + (r() - 0.5) * 0.05));
    bars.push({ timestamp: t0 + i * 86400000, open: o, high: Math.max(o, p) * (1 + r() * 0.01), low: Math.min(o, p) * (1 - r() * 0.01), close: p, volume: Math.round(1e5 + r() * 1e6) });
  }
  return bars;
}
const types = (r) => (r.patterns || []).map((p) => p.type);

test('danh mục: 16 mục, khóa không trùng, có nhãn tiếng Việt', function () {
  eq(A.ITEMS.length, 16);
  eq(new Set(A.KEYS).size, 16);
  A.ITEMS.forEach((it) => ok(it.label && it.hint, it.key));
});

test('ít hơn 30 nến: không phân tích, tóm tắt báo cần thêm nến', function () {
  const r = A.analyze(walk(20, 1));
  eq(r.n, 20);
  ok(!r.trend && !r.plan);
  eq(A.summary(r, 'trend'), 'Cần ít nhất 30 nến');
  eq(A.analyze([]).n, 0);
  eq(A.analyze(null).n, 0);
});

test('hai đáy: nhận ra mô hình, mục tiêu = đường cổ + chiều cao', function () {
  const r = A.analyze(shape([[0, 120], [40, 100], [60, 110], [80, 100], [100, 108], [115, 114]]));
  const p = r.patterns.find((x) => x.type === 'doubleBottom');
  ok(p, 'không thấy hai đáy: ' + types(r));
  eq(p.dir, 'up');
  eq(p.status, 'confirmed');
  ok(Math.abs(p.target - (p.breakout + (p.breakout - 100))) < 2.5, 'mục tiêu ' + p.target);
  ok(types(r).indexOf('cupHandle') < 0, 'không được nhầm thành cốc tay cầm');
});

test('vai đầu vai đỉnh: hướng giảm, mục tiêu dưới đường cổ', function () {
  const r = A.analyze(shape([[0, 80], [30, 100], [45, 92], [65, 110], [80, 92], [100, 100], [115, 90], [125, 85]]));
  const p = r.patterns.find((x) => x.type === 'headShoulders');
  ok(p, 'không thấy vai đầu vai: ' + types(r));
  eq(p.dir, 'down');
  ok(p.target < p.breakout);
  eq(p.points.length >= 5, true);
});

test('tam giác tăng: đỉnh phẳng, đáy nâng dần; có cả đường hỗ trợ và kháng cự xu hướng', function () {
  const r = A.analyze(shape([[0, 80], [20, 100], [35, 88], [50, 100], [62, 92], [74, 100], [84, 95], [92, 99.5]], { noise: 0.002 }));
  ok(types(r).indexOf('ascTriangle') >= 0, types(r).join());
  const kinds = r.trend.lines.map((l) => l.kind).sort().join();
  eq(kinds, 'resistance,support');
});

test('cờ tăng: cán cờ dựng đứng rồi điều chỉnh nhẹ', function () {
  const r = A.analyze(shape([[0, 50], [30, 52], [40, 70], [55, 65], [60, 66]], { noise: 0.002 }));
  ok(types(r).indexOf('bullFlag') >= 0, types(r).join());
});

test('sóng Elliott 1-5 rồi a-b-c', function () {
  const r = A.analyze(shape([[0, 50], [20, 70], [30, 60], [60, 95], [72, 82], [90, 100], [100, 90], [108, 96], [118, 85]]));
  ok(r.elliott, 'không thấy sóng');
  eq(r.elliott.dir, 'up');
  eq(r.elliott.waves.length, 6);
  eq(r.elliott.abc.map((w) => w.label).join(''), 'abc');
  const w = r.elliott.waves.map((x) => x.price);
  ok(w[3] > w[1] && w[4] > w[1], 'sóng 4 không chồng lên sóng 1');
});

test('phân kỳ tăng: giá đáy thấp hơn, RSI đáy cao hơn', function () {
  const r = A.analyze(shape([[0, 100], [30, 80], [45, 90], [50, 78], [60, 86]]));
  const v = r.div.find((x) => x.ind === 'rsi');
  ok(v, 'không thấy phân kỳ RSI');
  eq(v.dir, 'bull');
  ok(v.b.price < v.a.price && v.b.val > v.a.val);
});

test('khoảng trống giá tăng chưa lấp', function () {
  const b = shape([[0, 50], [60, 55]], { noise: 0.002 });
  for (let i = 40; i < b.length; i++) ['open', 'high', 'low', 'close'].forEach((k) => { b[i][k] *= 1.08; });
  const r = A.analyze(b);
  const g = r.gaps.find((x) => x.i === 40);
  ok(g, 'không thấy gap');
  eq(g.dir, 'up');
  ok(g.lo >= b[39].high - 1e-9 && g.hi <= b[40].low + 1e-9);
});

test('nến nhấn chìm tăng ở cuối nhịp giảm', function () {
  const b = shape([[0, 60], [50, 50]], { noise: 0.002 });
  const last = b[b.length - 1];
  b.push({ timestamp: last.timestamp + 86400000, open: last.close * 0.995, high: last.close * 1.04, low: last.close * 0.99, close: last.close * 1.035, volume: 3e5 });
  const r = A.analyze(b);
  const k = r.candles.find((x) => x.i === b.length - 1);
  ok(k, 'không thấy tín hiệu nến cuối');
  eq(k.type, 'bullEngulfing');
  eq(k.dir, 'up');
});

test('hồ sơ khối lượng: POC nằm ở vùng giá giao dịch nhiều nhất', function () {
  const b = walk(200, 4);
  for (let i = 120; i < 170; i++) { b[i].volume = 5e7; }
  const lo = Math.min.apply(null, b.slice(120, 170).map((x) => x.low)), hi = Math.max.apply(null, b.slice(120, 170).map((x) => x.high));
  const r = A.analyze(b);
  const mid = (r.vp.poc.lo + r.vp.poc.hi) / 2;
  ok(mid >= lo && mid <= hi, 'POC ' + mid + ' ngoài ' + lo + '–' + hi);
  ok(r.vp.val <= mid && r.vp.vah >= mid);
});

test('kịch bản: mức vượt trên giá, mức thủng dưới giá, lệnh mua có cắt lỗ ≥ 1 ATR', function () {
  [1, 2, 3, 5, 8].forEach((seed) => {
    const r = A.analyze(walk(300, seed));
    const p = r.plan;
    ok(p.up.level > p.close && p.up.target > p.up.level, 'seed ' + seed + ' vượt');
    ok(p.down.level < p.close && p.down.target < p.down.level, 'seed ' + seed + ' thủng');
    if (p.trade) {
      ok(p.trade.target > p.trade.entry && p.trade.stop < p.trade.entry, 'seed ' + seed + ' lệnh');
      ok(p.trade.entry - p.trade.stop >= r.atr - 1e-9, 'seed ' + seed + ' cắt lỗ quá sát');
      ok(Math.abs(p.trade.rr - A.rr(p.trade.entry, p.trade.target, p.trade.stop)) < 1e-9);
    }
  });
  eq(A.rr(100, 110, 95), 2);
  eq(A.rr(100, 110, 100), null);
});

test('hỗ trợ / kháng cự và vùng cung cầu đúng phía so với giá đóng cửa cuối', function () {
  [1, 2, 3].forEach((seed) => {
    const b = walk(300, seed), close = b[b.length - 1].close;
    const r = A.analyze(b);
    r.sr.forEach((z) => { ok(z.lo <= z.hi && z.touches >= 2); ok((z.kind === 'resistance') === ((z.lo + z.hi) / 2 >= close)); });
    r.sd.forEach((z) => ok(z.lo < z.hi && (z.kind === 'demand' || z.kind === 'supply')));
  });
});

test('Fibonacci nối đỉnh và đáy cao / thấp nhất của 150 nến gần nhất', function () {
  const b = walk(400, 6);
  const r = A.analyze(b);
  const tail = b.slice(-150);
  const hi = Math.max.apply(null, tail.map((x) => x.high)), lo = Math.min.apply(null, tail.map((x) => x.low));
  const ends = [r.fib.start.price, r.fib.end.price].sort((x, y) => x - y);
  ok(Math.abs(ends[0] - lo) < 1e-9 && Math.abs(ends[1] - hi) < 1e-9);
});

test('chỉ số nến luôn trong mảng, không lỗi với nhiều độ dài, có tóm tắt cho mọi mục', function () {
  [30, 31, 60, 100, 250, 1000, 3000].forEach((n) => {
    [1, 2].forEach((seed) => {
      const b = walk(n, seed + n);
      const r = A.analyze(b);
      const idx = [];
      (r.trend ? r.trend.lines : []).forEach((l) => idx.push(l.p1.i, l.p2.i));
      (r.patterns || []).forEach((p) => { idx.push(p.end); p.points.forEach((q) => idx.push(q.i)); });
      (r.div || []).forEach((v) => idx.push(v.a.i, v.b.i));
      (r.candles || []).forEach((k) => idx.push(k.i));
      (r.gaps || []).forEach((g) => idx.push(g.i));
      if (r.elliott) r.elliott.waves.concat(r.elliott.abc).forEach((w) => idx.push(w.i));
      idx.forEach((i) => ok(Number.isInteger(i) && i >= 0 && i < n, 'n=' + n + ' chỉ số ' + i));
      A.KEYS.forEach((k) => ok(typeof A.summary(r, k) === 'string', k));
      (r.patterns || []).forEach((p) => ok(isFinite(p.target), 'mục tiêu ' + p.type));
    });
  });
});

test('giá đi ngang tuyệt đối (khối lượng 0) không làm hỏng phân tích', function () {
  const b = [];
  for (let i = 0; i < 80; i++) b.push({ timestamp: i * 86400000, open: 10, high: 10, low: 10, close: 10, volume: 0 });
  const r = A.analyze(b);
  A.KEYS.forEach((k) => ok(typeof A.summary(r, k) === 'string', k));
  ok(!r.patterns.length && !r.candles.length);
});

test('Fibonacci mở rộng: sóng tăng A–B rồi hồi về C cho mục tiêu C + AB × mức', function () {
  const b = shape([[0, 100], [40, 100], [80, 150], [100, 125], [110, 130]], { noise: 0.002 });
  const x = A.analyze(b, { only: ['fibExt'] }).fibExt;
  ok(x, 'phải tìm thấy');
  eq(x.dir, 'up');
  ok(x.b.price > 145 && x.c.price < 130, 'B ~150, C ~125');
  const ab = x.b.price - x.a.price;
  ok(Math.abs(x.levels[2].price - (x.c.price + ab * 1.618)) < 1e-9, 'mức 1,618');
  ok(x.retrace > 0.236 && x.retrace < 0.886);
});

test('kênh hồi quy: xu hướng tăng đều cho kênh tăng, R² cao', function () {
  const b = shape([[0, 50], [160, 90]], { noise: 0.01 });
  const x = A.analyze(b, { only: ['reg'] }).reg;
  ok(x, 'phải có kênh');
  eq(x.dir, 'up');
  ok(x.r2 > 0.8, 'R² ' + x.r2);
  ok(x.upper > x.end && x.lower < x.end);
  ok(x.i1 === b.length - 1 && x.i1 - x.i0 + 1 >= 20);
});

test('Pivot: khung ngày tính theo tháng trước, đúng công thức cổ điển và Camarilla', function () {
  const b = [];
  const t0 = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 70; i++) {
    const c = 20 + (i % 7);
    b.push({ timestamp: t0 + i * 86400000, open: c, high: c + 1, low: c - 1, close: c, volume: 1000 });
  }
  const x = A.analyze(b, { only: ['pivot'] }).pivot;
  ok(x, 'phải có pivot');
  eq(x.period, 'month');
  // Tháng trước của nến cuối (11/3/2026) là tháng 2.
  let H = -Infinity, L = Infinity, C = 0;
  b.forEach((q) => { const m = new Date(q.timestamp + 7 * 3600000).getUTCMonth(); if (m === 1) { H = Math.max(H, q.high); L = Math.min(L, q.low); C = q.close; } });
  const g = (nm) => x.levels.find((q) => q.name === nm).price;
  const P = (H + L + C) / 3;
  ok(Math.abs(g('P') - P) < 1e-9, 'P');
  ok(Math.abs(g('R1') - (2 * P - L)) < 1e-9 && Math.abs(g('S1') - (2 * P - H)) < 1e-9, 'R1/S1');
  ok(Math.abs(g('H3') - (C + 1.1 * (H - L) / 4)) < 1e-9, 'H3');
  ok(g('R3') > g('R2') && g('R2') > g('R1') && g('S1') > g('S2') && g('S2') > g('S3'));
});

test('Pivot: khung phút tính theo ngày trước', function () {
  const b = [], t0 = Date.UTC(2026, 2, 2, 2, 0); // 9:00 giờ VN
  for (let d = 0; d < 3; d++) for (let k = 0; k < 40; k++) {
    const c = 10 + d + k * 0.01;
    b.push({ timestamp: t0 + d * 86400000 + k * 5 * 60000, open: c, high: c + 0.05, low: c - 0.05, close: c, volume: 100 });
  }
  const x = A.analyze(b, { only: ['pivot'] }).pivot;
  ok(x && x.period === 'day', 'kỳ ngày');
  eq(x.from, 80);
  ok(Math.abs(x.prev.close - b[79].close) < 1e-9);
});

test('Order block và FVG: nhịp bứt phá tạo FVG tăng và order block tăng chưa bị phá', function () {
  const b = [];
  const t0 = Date.UTC(2025, 0, 1);
  const push = (o, h, l, c) => b.push({ timestamp: t0 + b.length * 86400000, open: o, high: h, low: l, close: c, volume: 1000 });
  for (let i = 0; i < 60; i++) { const c = 100 + Math.sin(i / 3); push(c, c + 0.5, c - 0.5, c + 0.1); }
  push(100.3, 100.4, 99.4, 99.5); // nến giảm cuối cùng
  push(99.6, 103.2, 99.5, 103); // bứt phá
  push(104, 106.5, 103.9, 106.3); // đáy 103,9 > đỉnh nến 60 (100,4): FVG tăng
  push(108, 110, 107.5, 109.5);
  for (let i = 0; i < 10; i++) push(109.5, 110.5, 108.8, 110);
  const x = A.analyze(b, { only: ['smc'] }).smc;
  ok(x.ob.some((z) => z.kind === 'bull' && z.i === 60), 'order block tăng ở nến giảm cuối');
  ok(x.fvg.some((z) => z.kind === 'bull' && z.lo >= 100.4 && z.hi <= 108.8), 'FVG tăng');
  x.fvg.concat(x.ob).forEach((z) => ok(z.hi > z.lo));
});

test('Order block bị giá đóng cửa xuyên qua thì bỏ', function () {
  const b = [];
  const t0 = Date.UTC(2025, 0, 1);
  const push = (o, h, l, c) => b.push({ timestamp: t0 + b.length * 86400000, open: o, high: h, low: l, close: c, volume: 1000 });
  for (let i = 0; i < 60; i++) { const c = 100 + Math.sin(i / 3); push(c, c + 0.5, c - 0.5, c + 0.1); }
  push(100.3, 100.4, 99.4, 99.5);
  push(99.6, 103.2, 99.5, 103);
  push(104, 106.5, 103.9, 106.3);
  for (let i = 0; i < 6; i++) push(106 - i * 2, 106.5 - i * 2, 104 - i * 2.2, 104.5 - i * 2.2);
  const x = A.analyze(b, { only: ['smc'] }).smc;
  ok(!x.ob.some((z) => z.kind === 'bull' && z.i === 60), 'đã bị phá');
});

test('Harmonic: mô hình Gartley tăng theo đúng tỷ lệ', function () {
  // X=100, A=150 (XA 50), B = A − 0,618·50 = 119,1, C = B + 0,618·AB(30,9) = 138,2, D = A − 0,786·50 = 110,7 (CD/BC = 27,5/19,1 ≈ 1,44)
  const b = shape([[0, 120], [30, 100], [70, 150], [95, 119.1], [115, 138.2], [140, 110.7], [146, 114]], { noise: 0.002 });
  const x = A.analyze(b, { only: ['harmonic'] }).harmonic;
  ok(x.length, 'phải tìm thấy');
  const g = x.find((p) => p.type === 'gartley');
  ok(g, 'Gartley, nhận ' + x.map((p) => p.type).join(','));
  eq(g.dir, 'up');
  eq(g.points.map((p) => p.label).join(''), 'XABCD');
  ok(g.targets[0] > g.points[4].price && g.targets[1] > g.targets[0]);
});

test('Harmonic: giá đi ngẫu nhiên không báo lỗi, tỷ lệ đúng khoảng', function () {
  for (let s = 1; s <= 12; s++) {
    const r = A.analyze(walk(400, s), { only: ['harmonic'] });
    (r.harmonic || []).forEach((p) => { ok(p.points.length === 5); ok(isFinite(p.ratios.xd)); });
  }
});

test('các mục mới có tóm tắt', function () {
  const r = A.analyze(walk(300, 5));
  ['fibExt', 'reg', 'pivot', 'harmonic', 'smc'].forEach((k) => { ok(A.KEYS.indexOf(k) >= 0, k); ok(typeof A.summary(r, k) === 'string', k); });
});

test('mô hình: mục tiêu luôn cùng phía với hướng, điểm hỏng ở phía ngược lại (200 chuỗi ngẫu nhiên)', function () {
  let n = 0;
  for (let s = 1; s <= 200; s++) {
    (A.analyze(walk(300, s * 13), { only: ['patterns'] }).patterns || []).forEach((p) => {
      n++;
      const k = p.dir === 'up' ? 1 : -1;
      ok(k * (p.target - p.breakout) > 0, p.type + ' ' + p.dir + ' mục tiêu ' + p.target + ' phá ' + p.breakout);
      ok(k * (p.breakout - p.stop) > 0, p.type + ' điểm hỏng ' + p.stop + ' phá ' + p.breakout);
      ok(p.target > 0 && p.conf >= 0 && p.conf <= 100 && A.STATUS[p.status], p.type);
    });
  }
  ok(n > 50, 'quá ít mô hình: ' + n);
});

test('tam giác tăng bị thủng xuống: hướng và mục tiêu đổi theo chiều giảm', function () {
  const r = A.analyze(shape([[0, 80], [20, 100], [35, 88], [50, 100], [62, 92], [74, 100], [84, 95], [90, 97], [96, 91]], { noise: 0.002 }), { only: ['patterns'] });
  const p = r.patterns.find((x) => x.type === 'ascTriangle');
  ok(p, 'phải còn nhận ra tam giác: ' + types(r));
  eq(p.dir, 'down');
  ok(p.target < p.breakout, 'mục tiêu ' + p.target);
});

test('hình chữ nhật và mô hình mở rộng', function () {
  const a = A.analyze(shape([[0, 80], [20, 100], [30, 90], [40, 100], [50, 90], [60, 100], [70, 90], [78, 97]], { noise: 0.002 }), { only: ['patterns'] });
  ok(types(a).indexOf('rectangle') >= 0, types(a).join());
  const b = A.analyze(shape([[0, 80], [20, 100], [30, 95], [42, 104], [56, 90], [72, 109], [88, 85], [95, 95]], { noise: 0.002 }), { only: ['patterns'] });
  ok(types(b).indexOf('broadening') >= 0, types(b).join());
});

test('cốc tay cầm và cốc ngược', function () {
  const cup = [[0, 70], [20, 100], [30, 88], [40, 81], [60, 80], [70, 86], [82, 100], [88, 95], [92, 97]];
  const u = A.analyze(shape(cup, { noise: 0.002 }), { only: ['patterns'] });
  const c = u.patterns.find((p) => p.type === 'cupHandle');
  ok(c, types(u).join());
  eq(c.dir, 'up');
  const v = A.analyze(shape(cup.map((x) => [x[0], 180 - x[1]]), { noise: 0.002 }), { only: ['patterns'] });
  const w = v.patterns.find((p) => p.type === 'invCupHandle');
  ok(w, types(v).join());
  ok(w.target < w.breakout && w.stop > w.breakout, 'chiều giảm');
});

test('đường xu hướng: đáy nâng đều 4 lần cho đường 4 lần chạm, độ tin cậy cao hơn đường 2 lần chạm', function () {
  const b = shape([[0, 60], [10, 50], [20, 62], [30, 55], [40, 67], [50, 60], [60, 72], [70, 65], [80, 74]], { noise: 0.002 });
  const l = A.analyze(b, { only: ['trend'] }).trend.lines.find((x) => x.kind === 'support' && !x.minor);
  ok(l && l.touches >= 4, 'chạm ' + (l && l.touches));
  ok(l.conf >= 65, 'độ tin cậy ' + l.conf);
  // Dốc đúng: 5 điểm giá mỗi 20 nến.
  ok(Math.abs((l.p2.price - l.p1.price) / (l.p2.i - l.p1.i) - 0.25) < 0.03);
  const two = A.analyze(shape([[0, 60], [10, 50], [40, 67], [50, 60], [62, 68]], { noise: 0.002 }), { only: ['trend'] }).trend.lines.find((x) => x.kind === 'support');
  ok(!two || two.conf < l.conf);
});

test('đường xu hướng vừa bị thủng được báo riêng, không còn là hỗ trợ', function () {
  const b = shape([[0, 60], [10, 50], [20, 62], [30, 55], [40, 67], [50, 60], [60, 72], [70, 65], [78, 71], [85, 63]], { noise: 0.002 });
  const t = A.analyze(b, { only: ['trend'] }).trend;
  ok(t.broken.some((l) => l.kind === 'support' && l.touches >= 3), 'phải báo thủng');
});

test('giá nhảy do chia tách chưa điều chỉnh: chỉ phân tích phần sau, vị trí nến vẫn đúng', function () {
  const b = walk(260, 9);
  for (let i = 0; i < 100; i++) ['open', 'high', 'low', 'close'].forEach((k) => { b[i][k] *= 2; });
  const r = A.analyze(b, { limit: 0.07 });
  eq(r.jump, 100);
  eq(r.n, 260);
  const hi = Math.max.apply(null, b.slice(100).map((x) => x.high));
  r.sr.forEach((z) => { ok(z.first >= 100 && z.hi <= hi * 1.05); });
  r.trend.lines.forEach((l) => { ok(l.p1.i >= 100); ok(Math.abs(b[l.p1.i][l.kind === 'support' ? 'low' : 'high'] - l.p1.price) < 1e-9, 'điểm neo đúng nến'); });
  ok(!r.gaps.some((g) => g.i === 100), 'không coi là gap');
  ok(Math.abs(r.reg.end) < hi * 1.2, 'giá kênh hồi quy không bị cộng vị trí');
  eq(A.analyze(walk(260, 9), { limit: 0.07 }).jump, undefined);
});

test('kịch bản: lời/lỗ dưới 1,5 thì không vẽ lệnh mua và nói rõ', function () {
  let none = 0;
  for (let s = 1; s <= 60; s++) {
    const r = A.analyze(walk(300, s), { only: ['plan'] });
    if (r.plan.trade) ok(r.plan.trade.rr >= 1.5, 'rr ' + r.plan.trade.rr);
    else { none++; ok(A.summary(r, 'plan').indexOf('Chưa có điểm mua') > 0); }
  }
  ok(none > 0);
});

test('phân kỳ ẩn: giá đáy cao hơn, RSI đáy thấp hơn', function () {
  let n = 0;
  for (let s = 1; s <= 40; s++) (A.analyze(walk(300, s), { only: ['div'] }).div || []).forEach((v) => {
    const k = v.dir === 'bull' ? 1 : -1, dp = k * (v.b.price - v.a.price), dv = k * (v.b.val - v.a.val);
    ok(v.type === 'hidden' ? dp > 0 && dv < 0 : dp < 0 && dv > 0, v.type + ' ' + v.dir);
    if (v.type === 'hidden') n++;
  });
  ok(n > 0);
});

test('mẫu nến: ba lính trắng, xuyên thấu, mây đen, có độ tin cậy và lý do', function () {
  const mk = (tail, p0) => {
    const b = shape(p0, { noise: 0.002 });
    tail.forEach((x) => b.push({ timestamp: b[b.length - 1].timestamp + 86400000, open: x[0], high: x[1], low: x[2], close: x[3], volume: 3e5 }));
    return A.analyze(b, { only: ['candles'] }).candles;
  };
  const dn = [[0, 60], [50, 50]], up = [[0, 40], [50, 50]];
  const c1 = mk([[50, 50.1, 48.9, 49], [48.8, 49.9, 48.7, 49.7]], dn);
  ok(c1.some((x) => x.type === 'piercing'), c1.map((x) => x.type).join());
  const c2 = mk([[50, 51.1, 49.9, 51], [51.2, 51.3, 50.1, 50.3]], up);
  ok(c2.some((x) => x.type === 'darkCloud'), c2.map((x) => x.type).join());
  const c3 = mk([[49.9, 50.65, 49.8, 50.6], [50.6, 51.35, 50.5, 51.3], [51.3, 52.05, 51.2, 52]], dn);
  ok(c3.some((x) => x.type === 'threeSoldiers'), c3.map((x) => x.type).join());
  c1.concat(c2, c3).forEach((x) => ok(x.conf >= 0 && x.conf <= 100 && Array.isArray(x.why) && x.name));
});

console.log((fail ? '✗' : '✓') + ' chart-auto: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
