// Kiểm thử xếp hạng sức mạnh giá RS (js/rs-rating.js). Chạy: `node tests/rs-rating.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/rs-rating.js');
const R = VST.rsRating;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const N = 330, dates = Array.from({ length: N }, (_, i) => new Date(Date.UTC(2025, 8, 1) + i * 86400000).toISOString().slice(0, 10));
const syms = {}, info = {};
for (let k = 0; k < 100; k++) { syms['S' + k] = { ex: k % 2 ? 'hose' : 'hnx', c: dates.map((d, i) => 10 * Math.pow(1 + (k - 50) * 0.0001, i) * (1 + (i % 2) * 0.0001)) }; info['S' + k] = { sector: k < 50 ? 'Yếu' : 'Khỏe' }; }
const store = { dates: dates, syms: syms };
const index = dates.map((d) => ({ date: d, close: 1000 }));
test('RS từ 1 đến 99, tăng theo lợi suất', () => {
  const r = R.ratings(store, N - 1);
  assert.deepStrictEqual([r.S0, r.S99], [1, 99]);
  for (let k = 1; k < 100; k++) assert.ok(r['S' + k] >= r['S' + (k - 1)]);
});
test('không dùng giá sau phiên đang tính', () => {
  const cut = { dates: dates.slice(0, 200), syms: {} };
  Object.keys(syms).forEach((s) => { cut.syms[s] = { ex: syms[s].ex, c: syms[s].c.slice(0, 200) }; });
  assert.deepStrictEqual(R.ratings(store, 199), R.ratings(cut, 199));
});
test('mã mới < 63 phiên hoặc 20 phiên không đổi giá thì không xếp hạng; mã 100 phiên vẫn có', () => {
  const s = { dates: dates, syms: Object.assign({}, syms, { NEW: { ex: 'hose', c: dates.map((d, i) => (i < N - 40 ? null : 10 + i)) }, MID: { ex: 'hose', c: dates.map((d, i) => (i < N - 100 ? null : 10 + i * 0.1)) }, DEAD: { ex: 'upcom', c: dates.map((d, i) => (i < 200 ? 5 + i * 0.01 : 7)) } }) };
  const r = R.ratings(s, N - 1);
  assert.ok(r.NEW === undefined && r.DEAD === undefined && r.MID > 0);
});
test('mã bằng điểm nhau cùng hạng', () => {
  const s = { dates: dates, syms: Object.assign({}, syms, { TWIN: syms.S70 }) }, r = R.ratings(s, N - 1);
  assert.strictEqual(r.TWIN, r.S70);
});
test('build: ngành khỏe xếp trên, đỉnh RS, lọc theo sàn / thanh khoản, CSV', () => {
  const value = {}; Object.keys(syms).forEach((s, i) => { value[s] = i * 1e9; });
  const b = R.build(store, { info: info, value: value, index: index });
  assert.deepStrictEqual(b.sectors.map((x) => x.sector), ['Khỏe', 'Yếu']);
  assert.strictEqual(b.sectors[0].hist.length, 12);
  const s99 = b.rows.find((x) => x.symbol === 'S99');
  assert.ok(s99.rsHigh && s99.r63 > 0 && Math.abs(s99.off) < 0.01);
  const p = R.pick(b, { view: 'top', ex: 'hose', min: 5e10, max: 5 });
  assert.deepStrictEqual(p.map((x) => x.symbol), ['S99', 'S97', 'S95', 'S93', 'S91']);
  assert.strictEqual(R.pick(b, { view: 'low' })[0].symbol, 'S0');
  const csv = R.toCsv(p, b.date);
  assert.ok(csv.startsWith('\ufeffMã,') && csv.split('\r\n').length === 6 && !/undefined|NaN/.test(csv));
});
test('RS dẫn trước giá: chỉ số rơi mạnh hơn mã', () => {
  const s = { dates: dates, syms: Object.assign({}, syms, { LEAD: { ex: 'hose', c: dates.map((d, i) => (i < 280 ? 20 + i * 0.01 : 22.8 - (i - 280) * 0.03)) } }) };
  const ix = dates.map((d, i) => ({ date: d, close: i < 280 ? 1000 + i : 1280 - (i - 280) * 8 }));
  const b = R.build(s, { info: info, index: ix });
  assert.ok(R.pick(b, { view: 'lead' }).some((x) => x.symbol === 'LEAD'));
  assert.strictEqual(R.build({ dates: dates.slice(0, 50), syms: {} }, {}), null);
});
console.log(n + ' kiểm thử đạt');
