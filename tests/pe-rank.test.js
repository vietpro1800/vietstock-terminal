// node tests/pe-rank.test.js: P/E so với thị trường, lùi ngày nghỉ, nhãn và thứ tự cùng lợi nhuận quý.
const assert = require('assert');
globalThis.window = globalThis; globalThis.VST = { escapeHtml: (s) => String(s) };
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
require('../js/pe-rank.js'); require('../js/earnings.js');
const P = globalThis.VST.peRank, R = globalThis.VST.earnings;
(async () => {
  const pe = { AAA: 30, BBB: 5, CCC: -4, DDD: 40, EEE: 25 }; for (let i = 0; i < 400; i++) pe['X' + i.toString(36).toUpperCase().padStart(2, '0')] = 5 + i * 0.05; // giữa: 15
  const days = [], qs = [0, 1, 2, 3, 4, 5, 6].map((k) => R.quarter(Date.now(), k)), B = 1e9, val = { AAA: [150, 110, 100, 0, 100, 100, 100], BBB: [105, 130, 100, 0, 100, 100, 100], DDD: [105, 130, 100, 0, 100, 100, 100], CCC: [105, 130, 100, 0, 100, 100, 100] };
  Object.keys(pe).filter((s) => s[0] === 'X').slice(0, 150).forEach((s) => { val[s] = [100, 100, 100, 0, 100, 100, 100]; });
  let ok = false;
  globalThis.fetch = async (u) => {
    u = decodeURIComponent(u);
    if (/ratios/.test(u)) { const d = u.match(/reportDate:(\d{4}-\d\d-\d\d)/)[1]; if (!ok) throw new Error('mất mạng'); if (days.indexOf(d) < 0) days.push(d); return { ok: true, json: async () => ({ data: days.length < 3 ? [] : Object.keys(pe).map((s) => ({ code: s, value: pe[s] })).concat([{ code: 'ABCD1', value: 3 }]) }) }; }
    const k = qs.indexOf(u.match(/fiscalDate:(\d{4}-\d\d-\d\d)/)[1]); return { ok: true, json: async () => ({ data: Object.keys(val).map((s) => ({ code: s, itemCode: 23000, numericValue: val[s][k] * B })) }) };
  };
  await R.load(); assert.strictEqual(P.info('AAA'), null, 'mất mạng thì không có số'); assert.strictEqual(P.cheap('AAA'), null);
  assert.strictEqual(R.rank('DDD'), 1, 'thiếu P/E thì chỉ xếp theo lợi nhuận quý');
  const real = Date.now; Date.now = () => real() + 120000; ok = true; await R.load(); Date.now = real;
  assert.strictEqual(days.length, 3, 'lùi tới phiên có đủ số'); days.forEach((d) => assert.ok([0, 6].indexOf(new Date(d + 'T00:00:00Z').getUTCDay()) < 0, d));
  assert.deepStrictEqual(['AAA', 'BBB', 'CCC', 'DDD', 'ZZZ', 'ABCD1'].map(P.cheap), [false, true, false, false, null, null]);
  assert.ok(P.info('DDD').pos > 0.99 && P.info('BBB').pos === 0 && P.info('CCC').pos === null);
  assert.ok(/^P\/E 30, đắt hơn \d+% số mã đang có lãi \(mức giữa 15/.test(P.text('AAA')), P.text('AAA')); assert.ok(/không có P\/E/.test(P.text('CCC')));
  assert.deepStrictEqual(['AAA', 'BBB', 'DDD', 'CCC', 'EEE'].map(R.rank), [0.5, 1, 2, 2, 1], 'đắt nhưng lãi tăng nhanh dần vẫn đứng đầu; đắt mà không tăng nhanh dần xếp sau; chưa có lãi quý thì giữ nguyên');
  assert.ok(/Không rẻ, lãi chưa tăng tốc/.test(R.tag('DDD')) && R.tag('BBB') === '' && /Lãi quý tăng nhanh dần/.test(R.tag('AAA')));
  assert.strictEqual(R.best('AAA'), false); assert.strictEqual(R.best('ZZZ'), false); assert.ok(/\+10,5% mỗi năm \(tùy mã mua được, 7,3 đến 15,3%\), mọi mã từ 80 điểm \+3,3%\./.test(R.bestText), R.bestText);
  const t1 = Date.UTC(2026, 11, 25, 7) / 1000, n0 = days.length; assert.strictEqual(P.cheapOn('BBB', t1), null);
  assert.strictEqual(await P.past(t1 - 88 * 86400, t1), 4); assert.deepStrictEqual(days.slice(n0).sort(), ['2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30']);
  assert.deepStrictEqual(['AAA', 'BBB', 'CCC', 'ZZZ'].map((s) => P.cheapOn(s, t1)), [false, true, false, false]); assert.strictEqual(P.cheapOn('BBB', t1 - 200 * 86400), null);
  const n1 = days.length; await P.past(t1 - 88 * 86400, t1); assert.strictEqual(days.length, n1, 'số cũ chỉ tải một lần');
  assert.ok(/2,8%.*10,1%/.test(P.factText));
  console.log('đạt');
})().catch((e) => { console.error(e); process.exit(1); });
