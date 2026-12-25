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
  FxSource: class { async live() { return { rates: fxRates, at: Date.parse('2026-12-24T03:00:00Z'), src: 'coinbase' }; }
    async goldTicker() { return { price: goldNow }; }
    async ecb() { return { series: { dates: ['2026-12-22', '2026-12-23'], rates: { EUR: [0.95, 0.95], JPY: [150, 150] } } }; }
    async goldHistory() { return { points: [[Date.parse('2026-12-22T00:00:00Z'), 2600], [Date.parse('2026-12-23T00:00:00Z'), 2600]] }; } },
  UsSource: class { async quotes(syms) { usAsked = syms; return usQuotes; } },
  journalHolds: { get: () => holdMap, onChange(f) { jhCb = f; } } };
const holdMap = {};
let jhCb = null;
let usAsked = null, usQuotes = {}, fxRates = { USD: 1, EUR: 0.95, JPY: 150 }, goldNow = 2610;
store['vst.forex.alerts.v1'] = JSON.stringify([{ id: 'f1', symbol: 'EURUSD', op: 'gte', value: 1.1, created: 1 },
  { id: 'f2', symbol: 'XAUUSD', op: 'pctUp', value: 1, created: 2 }]);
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
require(path.join(__dirname, '..', 'js', 'forex.js'));
require(path.join(__dirname, '..', 'js', 'shell-alerts.js'));
globalThis.setInterval = realSetInterval;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓', name); }

test('pending: mã có cảnh báo chưa kích hoạt, không trùng', function () {
  assert.deepStrictEqual(VST.shellAlerts.pending([{ symbol: 'A' }, { symbol: 'B', firedAt: 1 }, { symbol: 'A' }, null]), ['A']);
});
test('holdHits: vị thế mua chạm cắt lỗ / chốt lời, bán khống ngược lại', function () {
  const H = VST.shellAlerts.holdHits;
  assert.deepStrictEqual(H({ side: 1, stop: 50, target: 60 }, 55), []);
  assert.deepStrictEqual(H({ side: 1, stop: 50, target: 60 }, 49.9), [{ kind: 'stop', level: 50 }]);
  assert.deepStrictEqual(H({ side: 1, stop: 50, target: 60 }, 60), [{ kind: 'target', level: 60 }]);
  assert.deepStrictEqual(H({ side: -1, stop: 60, target: 50 }, 61), [{ kind: 'stop', level: 60 }]);
  assert.deepStrictEqual(H({ side: 1 }, 10), []);
  assert.deepStrictEqual(H(null, 10), []);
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
test('chứng quyền: theo dõi chung luồng, giá nghìn đồng × 1000 so với mức đặt bằng đồng', function () {
  store['vst.warrants.alerts.v1'] = JSON.stringify([{ id: 'w1', symbol: 'CVHM2628', op: 'gte', value: 1200, created: 1 }]);
  listeners.storage({ key: 'vst.warrants.alerts.v1' });
  assert.deepStrictEqual(watched, ['SSI', 'CVHM2628']);
  const n0 = toasts.length;
  watchCb({ symbol: 'CVHM2628', price: 1.15, pct: 0 });
  assert.ok(!JSON.parse(store['vst.warrants.alerts.v1'])[0].firedAt);
  watchCb({ symbol: 'CVHM2628', price: 1.25, pct: 2 });
  const w = JSON.parse(store['vst.warrants.alerts.v1'])[0];
  assert.strictEqual(w.firedPrice, 1250);
  assert.strictEqual(toasts.length, n0 + 1);
  assert.ok(/chứng quyền/.test(toasts[toasts.length - 1]));
  assert.deepStrictEqual(watched, ['SSI'], 'đã báo thì thôi theo dõi');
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
  // Forex: EUR/USD = 1/0,95 ≈ 1,0526 < 1,1; vàng +0,38% so với phiên trước < 1%.
  await VST.shellAlerts.pollFx();
  let fx = JSON.parse(store['vst.forex.alerts.v1']);
  assert.ok(!fx[0].firedAt && !fx[1].firedAt, 'chưa tới mức');
  fxRates = { USD: 1, EUR: 0.9, JPY: 150 }; goldNow = 2650; // EUR/USD ≈ 1,111; vàng +1,92%
  const bf = toasts.length;
  await VST.shellAlerts.pollFx();
  fx = JSON.parse(store['vst.forex.alerts.v1']);
  assert.ok(Math.abs(fx[0].firedPrice - 1 / 0.9) < 1e-9, 'EUR/USD vượt 1,1');
  assert.strictEqual(fx[1].firedPrice, 2650, 'vàng tăng quá 1% so với phiên trước');
  assert.strictEqual(toasts.length, bf + 1);
  assert.ok(/EUR\/USD/.test(toasts[toasts.length - 1]) && /XAU\/USD/.test(toasts[toasts.length - 1]));
  console.log('✓ Forex & Vàng: giá / % vượt mức → báo, ghi firedAt'); n++;
  // Nhật ký lệnh: mã đang nắm có cắt lỗ / chốt lời được theo dõi; chạm cắt lỗ báo một lần trong ngày.
  holdMap.MWG = { sym: 'MWG', side: 1, qty: 500, stop: 40, target: 55 };
  jhCb();
  assert.ok(watched.indexOf('MWG') >= 0, 'theo dõi mã đang nắm');
  const t0 = toasts.length;
  watchCb({ symbol: 'MWG', price: 45, change: 0, pct: 0 });
  assert.strictEqual(toasts.length, t0);
  watchCb({ symbol: 'MWG', price: 39.5, change: -1, pct: -2 });
  assert.strictEqual(toasts.length, t0 + 1);
  assert.ok(/Nhật ký lệnh: MWG chạm cắt lỗ 40,00/.test(toasts[toasts.length - 1]));
  watchCb({ symbol: 'MWG', price: 39, change: -1, pct: -2 });
  assert.strictEqual(toasts.length, t0 + 1, 'không báo lại trong ngày');
  console.log('✓ Nhật ký lệnh: chạm cắt lỗ → báo một lần'); n++;
  const log = JSON.parse(store['vst.alertlog.v1']);
  assert.ok(log.items.length >= 2 && /MWG chạm cắt lỗ/.test(log.items[0].text) && log.items[0].t > 0, 'mỗi thông báo được ghi vào nhật ký, mới nhất lên đầu');
  const now = Date.parse('2026-12-25T03:00:00Z'), old = { t: now - 4 * 86400000, text: 'cũ' };
  const many = Array.from({ length: 70 }, (_, i) => ({ t: now - i * 1000, text: 'x' + i }));
  const L = VST.shellAlerts.logPush(many.concat(old), { t: now + 1, text: 'mới' }, now);
  assert.deepStrictEqual([L.length, L[0].text, L.some((x) => x.text === 'cũ')], [60, 'mới', false]);
  console.log('✓ nhật ký thông báo: ghi lại, giữ 60 dòng trong 3 ngày'); n++;
  console.log(n + '/13 đạt');
})();
