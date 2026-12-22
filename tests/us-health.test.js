// Kiểm thử thẻ sức khỏe thị trường Mỹ: kho giá VST.UsCloseSource (data.js), nhóm mã, phiên đã đóng: node tests/us-health.test.js
const path = require('path');
globalThis.window = globalThis;
const js = (f) => require(path.join(__dirname, '..', 'js', f));
['us-universe.js', 'assets.js', 'us-market.js', 'breadth-adv.js', 'rs-rating.js', 'us-health.js', 'data.js'].forEach(js);
const V = globalThis.VST;
const assert = require('assert');
const tests = [];
const test = (n, f) => tests.push([n, f]);
const day = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const kv = () => { const m = {}; return { m: m, get: async (k) => m[k], set: async (k, v) => { m[k] = v; } }; };
const at = (d, h) => Date.parse(d + 'T' + h + ':00Z') / 1000;

test('nhóm mã: S&P 500 và Nasdaq 100 chồng nhau, mã nào cũng thuộc ít nhất một nhóm', function () {
  const l = V.usHealth.members(), a = l.find((x) => x.symbol === 'AAPL');
  assert.strictEqual(a.ex, 'sp500 ndx');
  assert(l.length > 500 && l.every((x) => x.ex));
});
test('phiên New York chỉ coi là đóng từ 16:15', function () {
  assert.strictEqual(V.usHealth.isClosed('2026-12-22', Date.parse('2026-12-22T21:00:00Z')), false); // 16:00
  assert.strictEqual(V.usHealth.isClosed('2026-12-22', Date.parse('2026-12-22T21:20:00Z')), true);
  assert.strictEqual(V.usHealth.isClosed('2026-12-21', Date.parse('2026-12-22T15:00:00Z')), true);
  assert.strictEqual(V.usHealth.isClosed('2026-12-23', Date.parse('2026-12-22T22:00:00Z')), false);
});
test('độ rộng đếm mã ở mọi nhóm của nó, nhóm mặc định vẫn là 3 sàn', function () {
  const st = { dates: [day(0), day(1)], syms: { A: { ex: 'sp500 ndx', c: [1, 2] }, B: { ex: 'sp500', c: [2, 1] }, C: { ex: 'ndx', c: [1, 3] } } };
  const b = V.breadthAdv.counts(st, ['all', 'sp500', 'ndx']).by;
  assert.deepStrictEqual([b.all.adv[1], b.all.dec[1], b.sp500.adv[1], b.sp500.dec[1], b.ndx.adv[1], b.ndx.dec[1]], [2, 1, 1, 1, 2, 0]);
  assert.strictEqual(V.breadthAdv.counts({ dates: st.dates, syms: { X: { ex: 'hose', c: [1, 2] } } }).by.hose.adv[1], 1);
});
test('lọc RS theo nhóm chồng nhau', function () {
  const res = { rows: [{ symbol: 'A', ex: 'sp500 ndx', rs: 90 }, { symbol: 'B', ex: 'sp500', rs: 80 }] };
  assert.deepStrictEqual(V.rsRating.pick(res, { ex: 'ndx' }).map((x) => x.symbol), ['A']);
  assert.strictEqual(V.rsRating.pick(res, { ex: 'sp500' }).length, 2);
});
test('thêm phiên mới từ giá: đúng ngày thì lấy giá khớp, phiên sau đã chạy thì lấy giá đóng cửa trước, lệch giá trước thì tải lại', function () {
  const syms = {}, q = {};
  for (let i = 0; i < 20; i++) { syms['S' + i] = { ex: 'sp500', c: [9, 10] }; q['S' + i] = { price: 11, prev: 10, at: at('2026-12-22', '20:59') }; }
  q.S1 = { price: 12, prev: 11.5, at: at('2026-12-23', '15:00') };
  q.S2 = { price: 5.5, prev: 5, at: at('2026-12-22', '20:59') }; // chia tách 2:1
  const r = V.UsCloseSource.append({ v: 1, built: 1, dates: ['2026-12-18', '2026-12-21'], syms: syms }, '2026-12-22', q);
  assert.deepStrictEqual(r.store.dates, ['2026-12-21', '2026-12-22']);
  assert.deepStrictEqual(r.store.syms.S0.c, [10, 11]);
  assert.strictEqual(r.store.syms.S1.c[1], 11.5);
  assert.deepStrictEqual(r.redo, ['S2']);
  assert.strictEqual(V.UsCloseSource.append({ dates: ['2026-12-21'], syms: syms }, '2026-12-22', { S0: q.S0 }), null);
});
test('tải lần đầu, lần sau dùng kho, thêm 1 phiên không tải lại nến, thiếu nhiều phiên thì tải lại', async function () {
  const cal = []; for (let i = 0; i < 200; i++) cal.push(day(i));
  let batches = 0;
  const src = { getHistoryBatch: async (l) => { batches++; const o = {}; l.forEach((s) => { o[s] = { bars: cal.map((d, i) => ({ time: Date.parse(d) / 1000, close: 10 + i })) }; }); return o; },
    quotes: async (l) => { const o = {}; l.forEach((s) => { o[s] = { price: 500, prev: 10 + 197, at: at(day(198), '20:59') }; }); return o; } };
  const k = kv(), c = new V.UsCloseSource({ src: src, kv: k }), list = [{ symbol: 'A', ex: 'sp500' }, { symbol: 'B', ex: 'ndx' }];
  assert.strictEqual(await c.has(), false);
  const s1 = await c.load(list, cal.slice(0, 198));
  assert.strictEqual(s1.syms.A.c[197], 207);
  assert.strictEqual(await c.has(), true);
  await c.load(list, cal.slice(0, 198));
  assert.strictEqual(batches, 1);
  const s2 = await c.load(list, cal.slice(0, 199));
  assert.strictEqual(batches, 1);
  assert.strictEqual(s2.syms.B.c[s2.syms.B.c.length - 1], 500);
  assert.strictEqual(s2.dates.length, s2.syms.B.c.length);
  k.m['us.close.v1'].dates = k.m['us.close.v1'].dates.map((d, i, a) => a[Math.max(0, i - 5)]);
  await c.load(list, cal);
  assert.strictEqual(batches, 2);
});
test('nguồn lỗi quá nhiều mã thì báo lỗi, không lưu kho thiếu', async function () {
  const k = kv(), c = new V.UsCloseSource({ src: { getHistoryBatch: async () => ({ A: { bars: [{ time: Date.parse(day(1)) / 1000, close: 1 }] } }) }, kv: k });
  await assert.rejects(() => c.load([{ symbol: 'A', ex: 'sp500' }, { symbol: 'B', ex: 'sp500' }], [day(0), day(1)]));
  assert.strictEqual(Object.keys(k.m).length, 0);
});

(async function () {
  let fail = 0;
  for (const [n, f] of tests) { try { await f(); } catch (e) { fail++; console.error('✗ ' + n + '\n  ' + (e.stack || e)); } }
  console.log(fail ? fail + ' kiểm thử lỗi' : tests.length + ' kiểm thử đạt');
  process.exit(fail ? 1 : 0);
})();
