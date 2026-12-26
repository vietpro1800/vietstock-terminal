// Kiểm thử js/study-alerts.js (cảnh báo theo chỉ báo).
const assert = require('assert');
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-super.js'));
require(path.join(__dirname, '..', 'js', 'chart-studies.js'));
const SA = require(path.join(__dirname, '..', 'js', 'study-alerts.js'));
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }

test('clean: bỏ cảnh báo sai, giữ trường hợp lệ', function () {
  assert.strictEqual(SA.clean({ symbol: 'fpt', study: 'rsi', plot: 'rsi', op: 'up', value: 70, tf: 'D' }).symbol, 'FPT');
  assert.strictEqual(SA.clean({ symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'xx', value: 70, tf: 'D' }), null);
  assert.strictEqual(SA.clean({ symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 'a', tf: 'D' }), null);
  assert.strictEqual(SA.clean({ symbol: 'FPT', study: '<x>', plot: 'rsi', op: 'up', value: 70, tf: 'D' }), null);
  const a = SA.clean({ symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 70, tf: 'D', params: { len: 14, '<b>': 1 }, market: 'zz', label: '<RSI>' });
  assert.deepStrictEqual(a.params, { len: 14 });
  assert.strictEqual(a.market, 'vn');
  assert.strictEqual(a.label, 'RSI');
});
test('check: cắt lên / cắt xuống / ≥ / ≤, đã báo hay hết hạn thì thôi', function () {
  const a = (op) => SA.clean({ symbol: 'FPT', study: 'rsi', plot: 'rsi', op: op, value: 70, tf: 'D' });
  assert.strictEqual(SA.check(a('up'), 68, 71), true);
  assert.strictEqual(SA.check(a('up'), 71, 72), false);
  assert.strictEqual(SA.check(a('up'), NaN, 72), false);
  assert.strictEqual(SA.check(a('down'), 72, 70), true);
  assert.strictEqual(SA.check(a('gte'), NaN, 70), true);
  assert.strictEqual(SA.check(a('lte'), NaN, 71), false);
  assert.strictEqual(SA.check(Object.assign(a('gte'), { firedAt: 1 }), 1, 80), false);
  assert.strictEqual(SA.check(Object.assign(a('gte'), { until: 1000 }), 1, 80, 2000), false);
});
test('evaluate: RSI trên nến thật cắt lên mức', function () {
  const bars = [];
  for (let i = 0; i < 40; i++) { const c = 100 - i * 0.5; bars.push({ time: i * 86400, open: c, high: c + 1, low: c - 1, close: c, volume: 1000 }); }
  // Nến cuối tăng mạnh: RSI vọt lên.
  for (let i = 40; i < 46; i++) { const c = 80 + (i - 39) * 4; bars.push({ time: i * 86400, open: c, high: c + 1, low: c - 1, close: c, volume: 1000 }); }
  const S = globalThis.VST.chartStudies;
  const r = S.compute('rsi', bars, {});
  const key = Object.keys(r[r.length - 1])[0];
  const prev = r[r.length - 2][key], cur = r[r.length - 1][key];
  assert.ok(cur > prev);
  const lvl = (prev + cur) / 2;
  const a = SA.clean({ symbol: 'FPT', study: 'rsi', plot: key, op: 'up', value: lvl, tf: 'D' });
  const e = SA.evaluate(a, bars, S);
  assert.strictEqual(e.fire, true);
  assert.ok(Math.abs(e.val - cur) < 1e-9);
  assert.strictEqual(SA.evaluate(Object.assign({}, a, { op: 'down' }), bars, S).fire, false);
});
test('pendingFor, normalize, describe', function () {
  const L = SA.normalize([
    { symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 70, tf: 'D', id: 'a', label: 'RSI' },
    { symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 70, tf: 'D', id: 'a', label: 'RSI' },
    { symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 30, tf: '60', id: 'b' },
    { symbol: 'HPG', study: 'rsi', plot: 'rsi', op: 'up', value: 30, tf: 'D', id: 'c', firedAt: 5 },
  ]);
  assert.strictEqual(L.length, 3);
  assert.deepStrictEqual(SA.pendingFor(L, 'FPT', 'D').map((a) => a.id), ['a']);
  assert.strictEqual(SA.pendingFor(L, 'HPG', 'D').length, 0);
  assert.ok(/FPT RSI \(Ngày\) cắt lên 70/.test(SA.describe(L[0], 'Ngày')));
});
test('markFired: ghi một lần, lần sau không ghi nữa', function () {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  SA.save([{ symbol: 'FPT', study: 'rsi', plot: 'rsi', op: 'up', value: 70, tf: 'D', id: 'x' }]);
  assert.strictEqual(SA.markFired('x', 71, 123), true);
  assert.strictEqual(SA.markFired('x', 72, 124), false);
  assert.strictEqual(SA.load()[0].firedAt, 123);
  delete globalThis.localStorage;
});
console.log(n + ' bài kiểm thử đạt.');
