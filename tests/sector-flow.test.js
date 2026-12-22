// Kiểm thử dòng tiền theo ngành nhiều phiên (js/sector-flow.js, VST.SectorFlowSource). Chạy: `node tests/sector-flow.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['config', 'data', 'sector-flow'].forEach((f) => require('../js/' + f + '.js'));
const F = VST.sectorFlow;
let n = 0;
async function test(name, fn) { await fn(); n++; console.log('✓ ' + name); }
const info = { AAA: { sector: 'Thép' }, BBB: { sector: 'Thép' }, CCC: { sector: 'Ngân hàng' } };
const day = (d, a, b, c) => ({ date: d, s: { AAA: a, BBB: b, CCC: c, ZZZ: [100, 999] } });
(async () => {
  await test('pack: % và GTGD, bỏ mã không khớp', () => {
    const p = F.pack('2026-12-01', { AAA: { symbol: 'AAA', ref: 10, close: 10.5, value: 5e9 }, BBB: { symbol: 'BBB', ref: 10, close: null, value: 0 } });
    assert.deepStrictEqual(p, { date: '2026-12-01', s: { AAA: [500, 5000] } });
    assert.deepStrictEqual(F.pack('x', [{ symbol: 'CCC', ref: 20, price: 19, value: 2e9 }], true), { date: 'x', s: { CCC: [-500, 2000] }, live: true });
  });
  const days = [day('d1', [100, 10], [-100, 30], [0, 50]), day('d2', [200, 20], [100, 5], [-50, 40]), day('d3', [-100, 10], [100, 40], [100, 30])];
  await test('ma trận ngành × phiên, mã ngoài danh sách bị bỏ', () => {
    const m = F.matrix(days, info);
    assert.deepStrictEqual(m.sectors['Thép'], { net: [-20, 25, 30], val: [40, 25, 50] });
    assert.deepStrictEqual(m.sectors['Ngân hàng'].net, [0, -40, 30]);
    assert.deepStrictEqual(m.total, { net: [-20, -15, 60], val: [90, 65, 80] });
  });
  await test('bảng cộng k phiên, tỷ trọng và thay đổi tỷ trọng', () => {
    const t = F.table(F.matrix(days, info), 2);
    assert.strictEqual(t[0].sector, 'Thép'); assert.strictEqual(t[0].net, 55); assert.strictEqual(t[1].net, -10);
    assert.ok(Math.abs(t[0].share - 75 / 145) < 1e-9 && Math.abs(t[0].dShare - (75 / 145 - 40 / 90)) < 1e-9);
  });
  await test('mã hút / mất tiền, chuỗi phiên, đảo chiều, màu', () => {
    const s = F.stocks(days, info, 'Thép', 3, 5);
    assert.deepStrictEqual(s.in.map((x) => [x.symbol, x.net]), [['AAA', 20], ['BBB', 15]]);
    assert.ok(Math.abs(s.in[0].pct - (1.01 * 1.02 * 0.99 - 1)) < 1e-9);
    assert.strictEqual(F.streak([1, -1, 2, 3]), 2); assert.strictEqual(F.streak([-1, -2]), -2); assert.strictEqual(F.streak([]), 0);
    const tn = F.turns({ dates: ['a', 'b'], sectors: { X: { net: [-5, 6], val: [10, 10] }, Y: { net: [1, 1], val: [5, 5] } } }, 1);
    assert.deepStrictEqual(tn.map((x) => x.sector), ['X']);
    assert.strictEqual(F.bucket(9, 10), 'u5'); assert.strictEqual(F.bucket(-3, 10), 'd2'); assert.strictEqual(F.bucket(0, 0), 'na');
  });
  await test('SectorFlowSource: chỉ tải phiên thiếu, lưu kho, phiên lỗi bỏ qua', async () => {
    const store = {}; let calls = [];
    const kv = { get: async (k) => store[k], set: async (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); } };
    const rows = {}; for (let i = 0; i < 120; i++) rows['S' + i] = { symbol: 'S' + i, ref: 10, close: 11, value: 2e9 };
    const snap = { getDay: async (d) => { calls.push(d); if (d === 'd2') throw new Error('x'); return { rows: rows }; } };
    const src = new VST.SectorFlowSource({ kv, snap });
    let r = await src.load(['d1', 'd2', 'd3']);
    assert.deepStrictEqual(r.map((x) => x.date), ['d1', 'd3']);
    calls = []; r = await src.load(['d1', 'd2', 'd3']); assert.deepStrictEqual(calls, ['d2']);
    await assert.rejects(new VST.SectorFlowSource({ kv: { get: async () => null, set: async () => {} }, snap }).load(['d2']));
  });
  console.log(n + ' kiểm thử đạt');
})().catch((e) => { console.error(e); process.exit(1); });
