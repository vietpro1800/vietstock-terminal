// Kiểm thử phần tính của nút "AI Art" (js/chart-auto.js) bằng nến giả lập có hình dạng biết trước:
// node tests/chart-auto.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-auto-tools.js'));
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

test('danh mục: 27 mục, khóa không trùng, có nhãn tiếng Việt và nhóm; bộ chọn nhanh chỉ dùng khóa có thật', function () {
  eq(A.ITEMS.length, 27);
  eq(new Set(A.KEYS).size, 27);
  A.ITEMS.forEach((it) => ok(it.label && it.hint && it.g, it.key));
  A.PRESETS.forEach((p) => p.keys.forEach((k) => ok(A.KEYS.indexOf(k) >= 0, k)));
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
    (r.harmonic || []).forEach((p) => { ok(p.points.length === (p.type === 'abcd' || p.status === 'projected' ? 4 : 5)); ok(p.prz.hi > p.prz.lo && p.conf >= 0 && p.conf <= 100); });
  }
});

test('các mục mới có tóm tắt', function () {
  const r = A.analyze(walk(300, 5));
  ['fibExt', 'reg', 'pivot', 'harmonic', 'smc'].forEach((k) => { ok(A.KEYS.indexOf(k) >= 0, k); ok(typeof A.summary(r, k) === 'string', k); });
});

test('mô hình phá vỡ rồi quay lại hẳn thì ghi "phá vỡ hụt", không để là đã phá vỡ', () => {
  let faded = 0;
  for (let s = 1; s <= 120; s++) {
    const bars = walk(300, s * 7), r = A.analyze(bars, { only: ['patterns'] }), c = bars[bars.length - 1].close;
    (r.patterns || []).forEach((p) => {
      const back = (p.dir === 'up' ? 1 : -1) * (c - p.breakout) < -0.5 * r.atr;
      if (p.status === 'faded') { faded++; ok(back && A.STATUS.faded && /quay lại/.test(p.why[0])); }
      if (p.status === 'confirmed' && p.brk < bars.length - 1) ok(!back, p.type);
    });
  }
  ok(faded > 0, 'phải gặp vài lần trong 120 chuỗi');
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
    else { none++; ok(/Chưa có điểm mua|Chưa vẽ lệnh mua/.test(A.summary(r, 'plan'))); }
  }
  ok(none > 0);
});

test('kịch bản: ưu tiên mua khi vượt kháng cự, không gợi ý mua về hỗ trợ khi xu hướng giảm', function () {
  let brk = 0, skip = 0;
  for (let s = 1; s <= 80; s++) {
    const b = walk(300, s), p = A.analyze(b, { only: ['plan'] }).plan, c = b.map((x) => x.close);
    const ma = (e) => c.slice(e - 49, e + 1).reduce((x, y) => x + y, 0) / 50, down = c[299] < ma(299) && ma(299) < ma(289);
    if (p.trade && p.trade.kind === 'pullback') { ok(!down, 'mua về hỗ trợ khi đang giảm, hạt ' + s); ok(!p.alt.some((t) => t.kind === 'breakout' && t.rr >= 1.5)); }
    if (p.trade && p.trade.kind === 'breakout') brk++;
    if (p.skip) { skip++; ok(down && !p.trade); }
  }
  ok(brk > 0 && skip > 0, brk + ' ' + skip);
});

test('chỉnh độ tin cậy theo số đo: thuận xu hướng cao hơn ngược xu hướng, Búa bị hạ', function () {
  const g = { up: [], down: [] };
  for (let s = 1; s <= 60; s++) {
    const r = A.analyze(walk(300, s), { only: ['struct', 'candles', 'volx', 'darvas', 'liq'] });
    if (r.struct) r.struct.events.forEach((e) => { ok(e.conf >= 40 && e.conf <= 70); (e.conf === 70 ? g.up : g.down).push(e); });
    (r.candles || []).forEach((k) => { ok(k.conf >= 0 && k.conf <= 100); if (k.type === 'hammer') ok(k.conf <= 70 && /Búa/.test(k.why.join()), 'Búa ' + k.conf); });
  }
  ok(g.up.length > 10 && g.up.every((e) => /MA50/.test(e.why.join())));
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

// ---------- Công cụ bổ sung (js/chart-auto-tools.js) ----------

const only = (b, k) => A.analyze(b, { only: [k] })[k];

test('cấu trúc thị trường: đỉnh đáy cao dần, thủng đáy gần nhất là CHoCH giảm', function () {
  const up = shape([[0, 50], [12, 60], [22, 55], [36, 68], [46, 62], [60, 76], [70, 70], [80, 78]], { noise: 0.002 });
  const a = only(up, 'struct');
  eq(a.bias, 'up');
  ok(a.labels.every((l) => l.label === 'HH' || l.label === 'HL'), a.labels.map((l) => l.label).join());
  ok(a.hold && a.hold.price < up[up.length - 1].close, 'mốc giữ xu hướng ở dưới giá');
  const b = only(shape([[0, 50], [12, 60], [22, 55], [36, 68], [46, 62], [60, 76], [70, 70], [80, 78], [92, 66]], { noise: 0.002 }), 'struct');
  const e = b.events[b.events.length - 1];
  eq(e.type + e.dir, 'CHoCHdown');
  eq(b.bias, 'down');
});

test('cấu trúc thị trường không dùng dữ liệu tương lai: sự kiện cũ giữ nguyên khi có thêm nến', function () {
  const b = walk(260, 17);
  const long = only(b, 'struct').events, cut = only(b.slice(0, 220), 'struct').events;
  // Cùng cửa sổ 300 nến nên mọi sự kiện của bản ngắn phải có trong bản dài (bản dài chỉ giữ 5 sự kiện cuối).
  const first = long[0].i;
  cut.filter((x) => x.i >= first).forEach((x) => ok(long.some((y) => y.i === x.i && y.type === x.type && y.dir === x.dir), 'mất sự kiện ' + x.i));
});

test('thanh khoản: hai đỉnh bằng nhau chưa bị vượt; phiên quét đáy có râu dài', function () {
  const b = shape([[0, 50], [15, 60], [25, 54], [40, 60], [50, 55], [60, 57]], { noise: 0.001 });
  const x = only(b, 'liq');
  const h = x.eq.find((e) => e.kind === 'high');
  ok(h && Math.abs(h.price - 60) < 0.3 && h.n === 2, JSON.stringify(x.eq));
  const c = shape([[0, 60], [20, 50], [32, 57], [44, 51]], { noise: 0.001 });
  const low = Math.min.apply(null, c.map((q) => q.low));
  c.push({ timestamp: c[c.length - 1].timestamp + 86400000, open: 51, high: 51.5, low: low - 0.8, close: 51.3, volume: 5e5 });
  const w = only(c, 'liq').sweeps;
  ok(w.some((k) => k.i === c.length - 1 && k.dir === 'up'), 'phải thấy quét đáy');
});

test('mốc giá quan trọng: đỉnh / đáy tháng trước đúng, gộp mốc trùng giá', function () {
  const b = walk(300, 21);
  const x = only(b, 'keylv');
  const mo = (t) => { const q = new Date(t + 7 * 3600000); return q.getUTCFullYear() * 12 + q.getUTCMonth(); };
  const cur = mo(b[b.length - 1].timestamp), prev = b.filter((q) => mo(q.timestamp) === cur - 1);
  const hi = Math.max.apply(null, prev.map((q) => q.high));
  const m = x.find((l) => /tháng trước/i.test(l.name) && /đỉnh/i.test(l.name));
  ok(m && Math.abs(m.price - hi) < 1e-9 || x.some((l) => Math.abs(l.price - hi) < 0.1 * A.analyze(b).atr), 'đỉnh tháng trước');
  ok(x.some((l) => /52 tuần/.test(l.name)));
  for (let i = 0; i < x.length; i++) for (let j = 0; j < i; j++) ok(Math.abs(x[i].price - x[j].price) > 1e-6, 'trùng');
});

test('VWAP neo: đúng công thức từ nến neo tới nến cuối; không có khối lượng thì bỏ', function () {
  const b = walk(200, 8);
  only(b, 'avwap').forEach((v) => {
    let pv = 0, q = 0;
    for (let j = v.i; j < b.length; j++) { pv += ((b[j].high + b[j].low + b[j].close) / 3) * b[j].volume; q += b[j].volume; }
    ok(Math.abs(v.value - pv / q) < 1e-9);
  });
  eq(only(b.map((x) => Object.assign({}, x, { volume: 0 })), 'avwap').length, 0);
});

test('chĩa ba Andrews: giá đi trong kênh tăng đều thì tìm được, 3 điểm xen kẽ', function () {
  let n = 0;
  for (let s = 1; s <= 60; s++) {
    const x = only(walk(300, s), 'pitch');
    if (!x) continue;
    n++;
    eq(x.points.length, 3);
    ok(x.points[0].i < x.points[1].i && x.points[1].i < x.points[2].i);
    ok(x.lower < x.median && x.median < x.upper);
    ok(['vstPitchfork', 'vstSchiff', 'vstModSchiff'].indexOf(x.tool) >= 0);
  }
  ok(n > 5, 'quá ít: ' + n);
});

test('hộp Darvas: đi ngang trong hộp rồi vượt lên', function () {
  const b = shape([[0, 40], [20, 50], [24, 47], [30, 49.5], [36, 47.2], [42, 49.4], [48, 47.5], [52, 53]], { noise: 0.001 });
  const x = only(b, 'darvas');
  const h = x.find((q) => q.status === 'up' && Math.abs(q.hi - 50) < 0.5);
  ok(h, JSON.stringify(x));
  ok(b[h.i1].close > h.hi && b[h.i1 - 1].close <= h.hi, 'kết thúc đúng nến phá hộp');
});

test('Wyckoff: nhịp giảm + phiên bán tháo khối lượng lớn + đi ngang + thủng giả + vượt lên', function () {
  const b = shape([[0, 80], [30, 78], [50, 60], [58, 68], [68, 61.5], [80, 67.5], [90, 61.8], [98, 67], [106, 75]], { noise: 0.002 });
  b[49].volume = 9e5; b[49].low = 59; b[104].volume = 5e5;
  b[84].low = 58.6;
  const x = only(b, 'wyckoff');
  ok(x, 'phải tìm thấy');
  eq(x.kind, 'accumulation');
  ['SC', 'AR', 'Spring', 'SOS'].forEach((l) => ok(x.marks.some((m) => m.label === l), l + ' trong ' + x.marks.map((m) => m.label).join()));
});

test('phiên khối lượng đột biến: so với trung bình 20 phiên TRƯỚC, phân loại theo giá', function () {
  const b = walk(100, 3).map((x) => Object.assign(x, { volume: 1e5 }));
  const p = b[79];
  b[80] = { timestamp: b[80].timestamp, open: p.close, high: p.close * 1.08, low: p.close, close: p.close * 1.07, volume: 5e5 };
  const x = only(b, 'volx').find((k) => k.i === 80);
  ok(x, 'phải thấy');
  eq(x.name, 'Bùng nổ mua');
  ok(Math.abs(x.rv - 5) < 1e-9);
});

test('vùng hội tụ: từ 3 họ phương pháp khác nhau, đúng phía so với giá', function () {
  let n = 0;
  for (let s = 1; s <= 30; s++) {
    const b = walk(300, s), close = b[b.length - 1].close, r = A.analyze(b);
    r.conf.forEach((z) => { n++; ok(z.n >= 3 && z.names.length === z.n && z.hi > z.lo); eq(z.kind, (z.lo + z.hi) / 2 >= close ? 'resistance' : 'support'); });
  }
  ok(n > 20, 'quá ít: ' + n);
});

test('Harmonic: Cypher, Shark, AB=CD theo đúng tỷ lệ; X-A-B-C đúng thì chiếu trước vùng D', function () {
  const run = (w) => only(shape(w, { noise: 0.001 }), 'harmonic');
  // Cypher: X 100, A 150, B = A − 0,5·50 = 125, C = X + 1,34·50 = 167, D = C − 0,786·67 = 114,3
  const cy = run([[0, 118], [25, 100], [55, 150], [75, 125], [100, 167], [130, 114.3], [136, 119]]);
  ok(cy.some((p) => p.type === 'cypher'), cy.map((p) => p.type).join());
  // AB=CD: A 100 → B 80, C 90, D 70
  const ab = run([[0, 85], [20, 100], [40, 80], [52, 90], [72, 70], [77, 74]]);
  ok(ab.some((p) => p.type === 'abcd' && p.dir === 'up'), ab.map((p) => p.type).join());
  // Bat thiếu D: X 100, A 150, B 127, C 142 rồi giá đang đi xuống về D = 105,7
  const pj = run([[0, 118], [25, 100], [60, 150], [80, 127], [95, 142], [108, 118]]);
  const q = pj.find((p) => p.status === 'projected');
  ok(q, pj.map((p) => p.type + p.status).join());
  ok(q.prz.hi < 118, 'vùng D ở phía dưới');
});

test('Elliott: mới xong sóng 4 thì chiếu mục tiêu sóng 5 trên đỉnh sóng 3', function () {
  const x = only(shape([[0, 60], [10, 50], [30, 70], [42, 58], [70, 95], [84, 83], [88, 86]], { noise: 0.002 }), 'elliott');
  ok(x, 'phải có');
  eq(x.waves.length, 5);
  ok(x.next && x.next.hi > 95 && x.next.lo < x.next.hi, JSON.stringify(x.next));
});

test('mọi mục: điểm tin cậy trong 0–100, tóm tắt là chữ, vị trí nến hợp lệ (nhiều độ dài, có và không có khối lượng)', function () {
  [30, 45, 90, 300, 800].forEach((n) => [0, 1].forEach((vol) => {
    const b = walk(n, n + 3).map((x) => (vol ? x : Object.assign(x, { volume: 0 })));
    const r = A.analyze(b, { limit: 0.07 });
    A.KEYS.forEach((k) => {
      const c = A.topConf(r, k);
      ok(c == null || (c >= 0 && c <= 100), k + ' ' + c);
      const t = A.summary(r, k);
      ok(typeof t === 'string' && t.length > 0 && !/undefined|NaN|null/.test(t), k + ': ' + t);
    });
    (function scan(o, path) {
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach((q) => {
        const v = o[q];
        if (typeof v === 'number') { ok(!Number.isNaN(v), path + '.' + q); if (/^(i|i0|i1|ci|vi|first|last)$/.test(q)) ok(v >= 0 && v < n && Number.isInteger(v), path + '.' + q + '=' + v); } else scan(v, path + '.' + q);
      });
    })(r, 'r');
  }));
});

test('xếp nhãn: không chồng nhau, giữ thứ tự, bỏ nhãn ưu tiên thấp khi hết chỗ', function () {
  const L = A.layoutLabels;
  const y = L([{ y: 100, pr: 1 }, { y: 101, pr: 1 }, { y: 103, pr: 1 }, { y: 300, pr: 1 }], 400, 17, 20);
  ok(y[1] - y[0] >= 17 - 1e-9 && y[2] - y[1] >= 17 - 1e-9, y.join());
  eq(y[3], 300);
  ok(Math.abs((y[0] + y[1] + y[2]) / 3 - 304 / 3) < 1e-6, 'lệch đều quanh vị trí thật');
  const z = L([{ y: 5, pr: 9 }, { y: 6, pr: 1 }, { y: 7, pr: 5 }], 400, 17, 2);
  eq(z[1], null);
  ok(z[0] >= 8 && z[2] - z[0] >= 17 - 1e-9);
  eq(L([{ y: -5, pr: 9 }, { y: NaN, pr: 9 }], 400, 17, 5).join(), ',');
  const many = L(Array.from({ length: 60 }, (_, i) => ({ y: i * 5, pr: i })), 300, 17, 40).filter((v) => v != null);
  ok(many.every((v) => v >= 8 && v <= 292), 'trong khung');
});

test('đọc nhanh: khớp xu hướng, tín hiệu gần nhất, không có số hỏng', function () {
  let seen = 0;
  for (let s = 1; s <= 40; s++) {
    const r = A.analyze(walk(300, s)), t = A.brief(r, (v) => v.toFixed(2)), all = t.join(' ');
    eq(t.length, 3);
    ok(!/NaN|undefined|null/.test(all), all);
    ok(r.side > 0 ? /^Xu hướng tăng/.test(t[0]) : r.side < 0 ? /^Xu hướng giảm/.test(t[0]) : /chưa rõ/.test(t[0]));
    if (/thuận xu hướng/.test(t[1])) { seen++; ok(r.side > 0 ? /vượt|bùng nổ/.test(t[1]) : /thủng|xả/.test(t[1]), t[1]); }
  }
  ok(seen > 5);
  eq(A.brief(A.analyze(walk(40, 1)), String).length, 0);
});

test('bảng đo sẵn: đúng khóa mục, số hợp lệ, kết luận khớp số', function () {
  require(path.join(__dirname, '..', 'js', 'chart-auto-check.js'));
  const M = globalThis.VST.chartAutoCheck;
  Object.keys(M.MEASURED.rows).forEach((k) => {
    ok(A.KEYS.indexOf(k) >= 0, k);
    const r = M.MEASURED.rows[k], m = M.measured(k);
    ok(r[0] > 100 && r[1] > 0 && r[1] < 100 && r[2] > 0 && r[2] < 100);
    if (r[3]) ok(Math.sign(r[1] - r[2]) === r[3], k);
    ok(m.title.indexOf('%') > 0 && !/NaN|undefined/.test(m.title + m.text));
  });
  eq(M.measured('elliott'), null);
  A.PRESETS.find((p) => p.id === 'momentum').keys.forEach((k) => ok(M.MEASURED.rows[k][1] > M.MEASURED.rows[k][2], k));
});

test('nhãn tại nến: đè nhau thì dời xa nến, quá đông thì bỏ chữ, nhãn ưu tiên cao giữ chỗ', function () {
  const M = A.placeMarks, at = (x, pr) => ({ x: x, y: 100, k: 1, text: 'Búa', pr: pr });
  const y = M([at(50, 10), at(52, 90), at(300, 10)]);
  eq(y[1], 100); eq(y[0], 115); eq(y[2], 100);
  const many = M(Array.from({ length: 9 }, (_, i) => at(50 + i, 50)));
  eq(many.filter((v) => v != null).length, 5);
  const up = M([{ x: 50, y: 100, k: -1, text: 'HH', pr: 1 }, { x: 50, y: 100, k: -1, text: 'BOS', pr: 5 }]);
  eq(up.join(), '85,100');
});

// ---------- Kiểm chứng trên giá quá khứ (js/chart-auto-check.js) ----------

require(path.join(__dirname, '..', 'js', 'chart-auto-check.js'));
const CK = globalThis.VST.chartAutoCheck;

test('kiểm chứng: bước đi ngẫu nhiên thì các mức giá không hơn mốc ngẫu nhiên', function () {
  const rows = {};
  for (let s = 1; s <= 12; s++) CK.run(A, walk(500, s * 7), { rows: rows });
  ['sr', 'keylv', 'pivot', 'trend'].forEach((k) => {
    const v = CK.verdict(rows[k]);
    ok(v && v.n > 50, k + ' quá ít');
    ok(Math.abs(v.p - v.base) < 0.09, k + ' ' + v.p + ' so với ' + v.base + ' (thuật toán đo bị lệch)');
  });
});

test('kiểm chứng: không dùng dữ liệu tương lai (đổi nến cuối không đổi kết quả của phần đã đủ phiên xét)', function () {
  let maxLen = 0;
  const spy = Object.assign({}, A, { analyze: (b, o) => { maxLen = Math.max(maxLen, b[b.length - 1].timestamp); return A.analyze(b, o); } });
  const b = walk(400, 5);
  CK.run(spy, b, {});
  ok(maxLen <= b[b.length - 21].timestamp, 'thuật toán đã thấy nến trong 20 phiên dùng để chấm');
});

test('kiểm chứng: chạy từng đoạn cho cùng kết quả với chạy một mạch; câu mô tả theo số lần', function () {
  const b = walk(420, 11), one = CK.run(A, b, {}), q = CK.runner(A, b, {});
  let n = 0;
  while (!q.next(1)) n++;
  eq(JSON.stringify(q.rows), JSON.stringify(one));
  ok(n > 0 && q.done() === q.total - 1 || q.done() <= q.total);
  eq(CK.verdict({ n: 200, ok: 140, bn: 200, base: 100 }).level, 'better');
  eq(CK.verdict({ n: 200, ok: 60, bn: 200, base: 100 }).level, 'worse');
  eq(CK.verdict({ n: 200, ok: 104, bn: 200, base: 100 }).level, 'same');
  eq(CK.verdict({ n: 10, ok: 9, bn: 10, base: 5 }).level, 'few');
  ok(/đúng 52,0% \(200 lần\), ngẫu nhiên 50,0%/.test(CK.describe({ n: 200, ok: 104, bn: 200, base: 100 })));
});

console.log((fail ? '✗' : '✓') + ' chart-auto: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
