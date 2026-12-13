// Kiểm thử phần tính của nút "Tự vẽ" (js/chart-auto.js) bằng nến giả lập có hình dạng biết trước:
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

test('danh mục: 11 mục, khóa không trùng, có nhãn tiếng Việt', function () {
  eq(A.ITEMS.length, 11);
  eq(new Set(A.KEYS).size, 11);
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

console.log((fail ? '✗' : '✓') + ' chart-auto: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
