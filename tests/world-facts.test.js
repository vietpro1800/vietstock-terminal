// Kiểm thử js/world-facts.js (kết quả đo chiến lược của Coin, Forex & Vàng, Chứng khoán Mỹ). Chạy: `node tests/world-facts.test.js`.
'use strict';
const path = require('path');
const assert = require('assert');
globalThis.window = globalThis;
['config', 'indicators', 'backtest', 'asset-quant', 'quant', 'world-facts'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const W = VST.worldFacts, S = VST.backtest.STRATEGIES;
let n = 0;
function test(name, fn) { fn(); n++; console.log('  ✓ ' + name); }

test('mỗi dòng đủ 14 số, đúng tên chiến lược, tỷ lệ thắng hợp lệ', () => {
  Object.keys(W.DEFS).forEach((k) => Object.keys(W.DEFS[k].table).forEach((id) => {
    const x = W.DEFS[k].table[id];
    assert.ok(S[id], k + ' ' + id); assert.strictEqual(x.length, 14, k + ' ' + id);
    [1, 8].forEach((i) => assert.ok(x[i] >= 0 && x[i] <= 100, k + ' ' + id));
    x.forEach((v, i) => assert.ok(typeof v === 'number' || (k === 'gold' && (i === 4 || i === 11) && v === null), k + ' ' + id + ' ' + i));
  }));
  Object.keys(W.DEFS).forEach((k) => { const e = W.DEFS[k].extra; if (e) Object.keys(e.table).forEach((id) => { assert.ok(S[id], id); assert.strictEqual(e.table[id].length, 2); }); });
});

test('mọi chiến lược dùng được ở Coin và Mỹ đều có số đo (trừ các chiến lược gần như không có lệnh)', () => {
  const ids = VST.assetQuant.strategies(true);
  assert.deepStrictEqual(ids.filter((id) => !W.get('us', id)), []);
  assert.deepStrictEqual(ids.filter((id) => !W.get('coin', id)).sort(), ['calmHigh', 'gap', 'retest']);
});

test('nhãn: chưa có chiến lược nào được ghi là tốt; mất lợi thế và chưa chắc đúng chỗ', () => {
  Object.keys(W.DEFS).forEach((k) => Object.keys(W.DEFS[k].table).forEach((id) => assert.notStrictEqual(W.get(k, id).verdict, 'edge', k + ' ' + id)));
  assert.strictEqual(W.get('coin', 'ichimoku').verdict, 'faded');
  assert.strictEqual(W.get('fx', 'cci').verdict, 'unsure');
  assert.strictEqual(W.get('fx', 'vortex').verdict, 'none');
  assert.strictEqual(W.get('gold', 'vote').verdict, 'unsure');
  assert.strictEqual(W.get('gold', 'darvas').verdict, 'few');
  assert.strictEqual(W.get('us', 'stochastic').verdict, 'none');
  assert.strictEqual(W.get('coin', 'gap'), null); assert.strictEqual(W.get('xx', 'rsi'), null);
});

test('câu số liệu có cả hai giai đoạn, so với mua rồi giữ', () => {
  const t = W.get('coin', 'priceMa').text;
  ['2017–2021', '2022–2026', '−57,3%', 'Riêng BTC và ETH', '+23,7%'].forEach((x) => assert.ok(t.indexOf(x) >= 0, x + ' | ' + t));
  assert.ok(!/undefined|NaN|null/.test(Object.keys(W.DEFS).map((k) => Object.keys(W.DEFS[k].table).map((id) => W.get(k, id).text + W.get(k, id).desc + W.get(k, id).brief).join('')).join('')));
});

test('loại số đo theo trang và mã', () => {
  assert.strictEqual(W.kindOf('cr', 'BTC'), 'coin'); assert.strictEqual(W.kindOf('us'), 'us');
  assert.strictEqual(W.kindOf('fx', ''), 'fx'); assert.strictEqual(W.kindOf('fx', 'EURUSD'), 'fx');
  assert.strictEqual(W.kindOf('fx', 'xauusd'), 'gold'); assert.strictEqual(W.kindOf('fx', 'XAGUSD'), null);
});
test('bảng đo sẵn: đủ dòng, quá ít lệnh xuống cuối', () => {
  Object.keys(W.DEFS).forEach((k) => {
    const r = W.rows(k); assert.strictEqual(r.length, Object.keys(W.DEFS[k].table).length);
    const i = r.findIndex((f) => f.verdict === 'few'); if (i >= 0) assert.ok(r.slice(i).every((f) => f.verdict === 'few'));
  });
  assert.deepStrictEqual(W.rows('xx'), []);
});
test('Chiến lược nổi tiếng và nhân tố: đúng mã, chưa cái nào được ghi là tốt', () => {
  const Q = VST.quant, ids = Q.LIBRARY.map((x) => x.id);
  Object.keys(W.LIB).forEach((k) => Object.keys(W.LIB[k]).forEach((id) => { assert.ok(ids.indexOf(id) >= 0, id); assert.strictEqual(W.LIB[k][id].length, 14); assert.notStrictEqual(W.lib(k, id).verdict, 'edge'); }));
  ['coin', 'us', 'fx'].forEach((k) => { ['momentum', 'trend', 'lowvol', 'near52'].forEach((f) => assert.ok(Q.FACTORS[f] && W.factor(k, f).text)); assert.strictEqual(W.factor(k, 'top'), null); assert.strictEqual(W.factor(k, 'note'), null); });
  assert.strictEqual(W.factor('coin', 'lowvol').verdict, 'unsure'); assert.strictEqual(W.factor('fx', 'trend').verdict, 'none'); assert.strictEqual(W.lib('fx', 'oneil'), null); assert.ok(/−53,5%/.test(W.lib('coin', 'jt').text));
});
console.log(n + '/' + n + ' đạt');
