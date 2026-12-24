// Kiểm thử cảnh báo giá chạy nền ở khung (js/shell-alerts.js): node tests/shell-alerts.test.js
const path = require('path'), assert = require('assert');
const store = {}, toasts = [], listeners = {};
let watchCb = null, watched = null;
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.document = { getElementById: (id) => (id === 'shell-frames' ? {} : null), documentElement: { classList: { contains: () => false } } };
globalThis.addEventListener = (t, f) => { listeners[t] = f; };
globalThis.VST = { shell: { toast: (t) => toasts.push(t) }, SsiBoardFeed: class { watch(syms, cb) { watched = syms; watchCb = cb; } } };
store['vst.pricealerts.v1'] = JSON.stringify([
  { id: 'a1', symbol: 'HPG', op: 'gte', value: 27, created: 1 },
  { id: 'a2', symbol: 'FPT', op: 'down', value: 100, created: 2 },
  { id: 'a3', symbol: 'VNM', op: 'lte', value: 50, created: 3, firedAt: 5, firedPrice: 49 },
]);
const realSetInterval = setInterval;
globalThis.setInterval = () => 0;
require(path.join(__dirname, '..', 'js', 'price-alerts.js'));
require(path.join(__dirname, '..', 'js', 'shell-alerts.js'));
globalThis.setInterval = realSetInterval;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓', name); }

test('pending: mã có cảnh báo chưa kích hoạt, không trùng', function () {
  assert.deepStrictEqual(VST.shellAlerts.pending([{ symbol: 'A' }, { symbol: 'B', firedAt: 1 }, { symbol: 'A' }, null]), ['A']);
});
test('theo dõi realtime đúng các mã đang chờ', function () {
  assert.deepStrictEqual(watched, ['HPG', 'FPT']);
});
test('giá chạm mức: ghi firedAt, báo trong khung, bỏ mã khỏi danh sách theo dõi', function () {
  watchCb({ symbol: 'HPG', price: 26.5, pct: 1 });
  assert.strictEqual(toasts.length, 0);
  watchCb({ symbol: 'HPG', price: 27.05, pct: 2 });
  const list = JSON.parse(store['vst.pricealerts.v1']);
  assert.strictEqual(list[0].firedPrice, 27.05);
  assert.ok(list[0].firedAt > 0);
  assert.strictEqual(toasts.length, 1);
  assert.ok(/HPG/.test(toasts[0]));
  assert.deepStrictEqual(watched, ['FPT']);
});
test('cắt xuống cần giá trước trên mức', function () {
  watchCb({ symbol: 'FPT', price: 99, pct: -1 });
  assert.ok(!JSON.parse(store['vst.pricealerts.v1'])[1].firedAt, 'tin đầu chưa có giá trước');
  watchCb({ symbol: 'FPT', price: 101, pct: 0 });
  watchCb({ symbol: 'FPT', price: 99.9, pct: -1 });
  assert.ok(JSON.parse(store['vst.pricealerts.v1'])[1].firedAt > 0);
});
test('trang khác sửa danh sách → đọc lại (sự kiện storage)', function () {
  store['vst.pricealerts.v1'] = JSON.stringify([{ id: 'b1', symbol: 'SSI', op: 'gte', value: 30, created: 9 }]);
  listeners.storage({ key: 'vst.pricealerts.v1' });
  assert.deepStrictEqual(watched, ['SSI']);
});
console.log(n + '/5 đạt');
