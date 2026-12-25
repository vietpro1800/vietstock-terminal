// node tests/earnings.test.js: lợi nhuận quý, xếp hạng, nhãn, thứ tự trong E.picks.
const assert = require('assert');
globalThis.window = globalThis; globalThis.VST = { escapeHtml: (s) => String(s) };
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
require('../js/earnings.js');
const R = globalThis.VST.earnings, now = Date.UTC(2026, 11, 25);
assert.deepStrictEqual([0, 1, 3, 4].map((k) => R.quarter(now, k)), ['2026-09-30', '2026-06-30', '2025-12-31', '2025-09-30']);
assert.strictEqual(R.quarter(Date.UTC(2026, 11, 31, 18), 0), '2026-12-31', 'giờ VN đã sang năm mới');
const B = 1e9, K = (a, b, p, o) => R.kindOf({ q: '2026-09-30', a: a * B, b: b * B, p: p == null ? null : p * B, o: o == null ? null : o * B });
assert.deepStrictEqual([K(150, 100, 110, 100), K(105, 100, 130, 100), K(70, 100, 100, 100), K(90, 100, 100, 100), K(-5, 100), K(5, -100), K(150, 100, null, null)].map((x) => x.kind), ['acc', 'up', 'drop', 'dip', 'loss', 'turn', 'up']);
(async () => {
  const qs = [0, 1, 2, 3, 4, 5, 6].map((k) => R.quarter(Date.now(), k)), val = { AAA: [150, 110, 100, 0, 100, 100, 100], BBB: [60, 100, 100, 0, 100, 100, 100], CCC: [null, 130, 100, 0, 100, 100, 100] };
  for (let i = 0; i < 120; i++) val['X' + String(i).padStart(2, '0').slice(-2) + (i > 99 ? '' : '')] = [100, 100, 100, 0, 100, 100, 100];
  for (let i = 0; i < 20; i++) val['Y' + String(i).padStart(2, '0')] = [100, 100, 100, 0, 100, 100, 100];
  let n = 0; globalThis.fetch = async (u) => { n++; u = decodeURIComponent(u); const k = qs.indexOf(u.match(/fiscalDate:(\d{4}-\d\d-\d\d)/)[1]); return { ok: true, json: async () => ({ data: Object.keys(val).filter((s) => val[s][k] != null).map((s) => ({ code: s, itemCode: s === 'CCC' ? 23800 : 23000, numericValue: val[s][k] * B })) }) }; };
  assert.strictEqual(R.rank('AAA'), 1, 'chưa có số thì không đổi thứ tự');
  await R.load(); assert.strictEqual(n, 6); await R.load(); assert.strictEqual(n, 6);
  assert.deepStrictEqual(['AAA', 'BBB', 'CCC', 'X01', 'HPG'].map(R.rank), [0, 3, 0, 1, 1]);
  const day = (q, n) => Date.parse(q + 'T00:00:00Z') / 1000 + n * 86400;
  assert.deepStrictEqual([R.accOn('AAA', day(qs[0], 32)), R.accOn('AAA', day(qs[0], 10)), R.accOn('CCC', day(qs[0], 10)), R.accOn('BBB', day(qs[0], 32)), R.accOn('AAA', day(qs[1], 10)), R.accOn('CCC', day(qs[1], 300))], [true, true, true, false, null, null], 'theo số đã có lúc đó');
  assert.strictEqual(R.info('CCC').q, qs[1], 'chưa có quý mới thì dùng quý trước');
  assert.ok(/Lãi quý tăng nhanh dần/.test(R.tag('AAA')) && /Lãi quý giảm 40%/.test(R.tag('BBB')) && R.tag('X01') === '' && R.tag('HPG') === '');
  assert.ok(/lãi 150 tỷ, tăng 50% so cùng kỳ, nhanh hơn quý trước \(tăng 10%\)\./.test(R.text('AAA')), R.text('AAA'));
  console.log('đạt');
})().catch((e) => { console.error(e); process.exit(1); });
