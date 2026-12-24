// Kiểm thử cảnh báo giá chạy nền ở khung (js/shell-alerts.js): node tests/shell-alerts.test.js
const path = require('path'), assert = require('assert');
const store = {}, toasts = [], listeners = {};
let watchCb = null, watched = null;
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.document = { getElementById: (id) => (id === 'shell-frames' ? {} : null), documentElement: { classList: { contains: () => false } } };
globalThis.addEventListener = (t, f) => { listeners[t] = f; };
let binanceUrl = null, binanceRows = [];
globalThis.VST = { shell: { toast: (t) => toasts.push(t) }, SsiBoardFeed: class { watch(syms, cb) { watched = syms; watchCb = cb; } },
  http: { fetchJson: async (u) => { binanceUrl = u; return binanceRows; } },
  usUniverse: {}, assets: { us: () => ({}) },
  UsSource: class { async quotes(syms) { usAsked = syms; return usQuotes; } } };
let usAsked = null, usQuotes = {};
store['vst.us.alerts.v1'] = JSON.stringify([{ id: 'u1', symbol: 'AAPL', op: 'gte', value: 200, created: 1 }]);
store['vst.crypto.alerts.v1'] = JSON.stringify([{ id: 'c1', symbol: 'BTC', op: 'pctUp', value: 5, created: 1 }]);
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
(async function () {
  await new Promise((r) => setTimeout(r, 10)); // lượt hỏi giá coin đầu tiên (lúc khởi động) đã chạy
  assert.ok(/BTCUSDT/.test(decodeURIComponent(binanceUrl)), 'hỏi Binance cặp BTCUSDT');
  console.log('✓ coin: hỏi giá Binance cho coin có cảnh báo chờ'); n++;
  binanceRows = [{ symbol: 'BTCUSDT', lastPrice: '90000', priceChangePercent: '6.2' }];
  const before = toasts.length;
  await VST.shellAlerts.pollCrypto();
  const c = JSON.parse(store['vst.crypto.alerts.v1'])[0];
  assert.strictEqual(c.firedPrice, 90000);
  assert.strictEqual(toasts.length, before + 1);
  assert.ok(/coin/.test(toasts[toasts.length - 1]));
  console.log('✓ coin: tăng 24h vượt mức → báo, ghi firedAt'); n++;
  assert.deepStrictEqual(usAsked, ['AAPL'], 'hỏi giá Mỹ các mã có cảnh báo chờ');
  usQuotes = { AAPL: { price: 201.5, prev: 198 } };
  await VST.shellAlerts.pollUs(true);
  assert.strictEqual(JSON.parse(store['vst.us.alerts.v1'])[0].firedPrice, 201.5);
  assert.ok(/Mỹ/.test(toasts[toasts.length - 1]));
  console.log('✓ Mỹ: giá vượt mức → báo, ghi firedAt'); n++;
  console.log(n + '/8 đạt');
})();
