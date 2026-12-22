// Kiểm thử Mùa altcoin (js/altseason.js) và kho giá coin VST.CoinCloseSource (data.js): node tests/altseason.test.js
globalThis.window = globalThis;
const path = require('path'), assert = require('assert');
['assets.js', 'altseason.js', 'data.js'].forEach((f) => require(path.join(__dirname, '..', 'js', f)));
const V = globalThis.VST, A = V.altseason, tests = [], test = (n, f) => tests.push([n, f]);
const dates = Array.from({ length: 200 }, (x, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
const line = (g) => dates.map((d, i) => 100 * Math.pow(1 + g, i));
const store = (gs) => { const s = { dates: dates, syms: { BTC: { ex: 'top20', c: line(0.002) } } }; gs.forEach((g, i) => { s.syms['C' + i] = { ex: 'rest', c: line(g) }; }); return s; };

test('chỉ số = tỷ lệ altcoin hơn Bitcoin, xếp vùng đúng', () => {
  const r = A.compute(store(Array.from({ length: 20 }, (x, i) => (i < 16 ? 0.004 : 0.001))), { n: 90 });
  assert.strictEqual(r.now, 80); assert.strictEqual(r.zone.id, 'alt');
  assert.strictEqual(r.rows.length, 20); assert.ok(r.rows[0].d > 0 && r.rows[19].d < 0);
  assert.ok(r.basket[r.basket.length - 1] > 100);
  assert.deepStrictEqual([0, 25, 25.1, 50, 74, 75, 100].map((v) => A.zone(v).id), ['btc', 'btc', 'mid', 'lean', 'lean', 'alt', 'alt']);
});
test('không dùng dữ liệu tương lai: cắt chuỗi thì các ngày cũ giữ nguyên', () => {
  const s = store(Array.from({ length: 20 }, (x, i) => i * 0.0003)), c = { dates: dates.slice(0, 150), syms: {} };
  Object.keys(s.syms).forEach((k) => { c.syms[k] = { ex: s.syms[k].ex, c: s.syms[k].c.slice(0, 150) }; });
  const a = A.compute(s, { n: 90, days: 110 }), b = A.compute(c, { n: 90, days: 60 });
  b.dates.forEach((d, i) => assert.strictEqual(b.value[i], a.value[a.dates.indexOf(d)]));
});
test('dưới 15 coin đủ giá, thiếu Bitcoin hoặc quá ít ngày thì không tính', () => {
  assert.strictEqual(A.compute(store([0.1, 0.2]), { n: 90 }), null);
  assert.strictEqual(A.compute({ dates: dates, syms: {} }, {}), null);
  assert.strictEqual(A.compute({ dates: dates.slice(0, 50), syms: store([0.1]).syms }, { n: 90 }), null);
});
test('các đợt: gộp ngày liền nhau, bỏ đợt dưới 5 ngày', () => {
  const v = [80, 80, 50].concat(Array(6).fill(90), Array(3).fill(50), Array(8).fill(10));
  const l = A.spells({ value: v, dates: v.map((x, i) => dates[i]) });
  assert.deepStrictEqual(l.map((x) => [x.id, x.days]), [['alt', 6], ['btc', 8]]);
});
test('kho giá coin: chỉ ngày UTC đã chốt, dùng lại trong ngày, coin thiếu trên Binance bị bỏ', async () => {
  const m = {}, kv = { get: async (k) => m[k], set: async (k, v) => { m[k] = v; } }, now = Date.UTC(2026, 11, 22, 18);
  let calls = 0;
  const src = { getHistoryBatch: async (l) => { calls++; const o = {}; l.forEach((s, i) => { o[s] = s === 'LEOUSDT' ? { error: new Error('x') } : { bars: Array.from({ length: 30 }, (x, k) => ({ time: Date.UTC(2026, 11, 22 - k) / 1000, close: i + k + 1 })) }; }); return o; } };
  const list = ['BTC', 'LEO'].concat(Array.from({ length: 22 }, (x, i) => 'A' + i)).map((s) => ({ symbol: s, chart: s === 'BTC' ? 'BTCUSD' : s + 'USDT', ex: 'top20' }));
  const c = new V.CoinCloseSource({ src: src, kv: kv }), st = await c.load(list, null, now);
  assert.strictEqual(st.dates[st.dates.length - 1], '2026-12-21');
  assert.strictEqual(st.syms.BTC.c[st.syms.BTC.c.length - 1], 2);
  assert.ok(!st.syms.LEO && st.miss.LEO);
  await c.load(list, null, now); assert.strictEqual(calls, 1);
  await c.load(list, null, now + 86400000); assert.strictEqual(calls, 2);
  await assert.rejects(() => new V.CoinCloseSource({ src: { getHistoryBatch: async () => ({}) }, kv: { get: async () => null, set: async () => {} } }).load(list, null, now));
});
(async () => { let f = 0; for (const [n, t] of tests) { try { await t(); } catch (e) { f++; console.error('✗ ' + n + '\n  ' + (e.stack || e)); } } console.log(f ? f + ' kiểm thử lỗi' : tests.length + ' kiểm thử đạt'); process.exit(f ? 1 : 0); })();
