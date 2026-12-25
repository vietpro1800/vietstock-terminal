// Kiểm thử js/shell-picks.js (báo điểm mua ở khung ứng dụng). Chạy: node tests/shell-picks.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'indicators', 'edge', 'market-clock', 'shell-picks'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const S = VST.shellPicks, T = VST.marketClock.isTradingDay, at = (s) => Date.parse(s + '+07:00');
assert.deepStrictEqual(S.slot(at('2026-12-28T14:15'), T), { id: 'pre', key: '2026-12-28|pre' });
assert.strictEqual(S.slot(at('2026-12-28T14:14'), T), null); assert.strictEqual(S.slot(at('2026-12-28T14:40'), T), null); assert.strictEqual(S.slot(at('2026-12-28T15:09'), T), null);
assert.strictEqual(S.slot(at('2026-12-28T23:59'), T).key, '2026-12-28|post'); assert.strictEqual(S.slot(at('2026-12-27T14:20'), T), null, 'Chủ nhật'); assert.strictEqual(S.slot(at('2027-01-01T14:20'), T), null, 'Tết Dương lịch');
assert.deepStrictEqual(S.texts('pre', [{ symbol: 'MSB', score: 98 }, { symbol: 'SBT', score: 97 }], [], '14:16'), ['Điểm mua lúc 14:16: MSB 98, SBT 97. Giá còn đổi tới hết phiên: mã đang trên đỉnh lúc này thì khoảng 6 trên 7 lần giữ được.']);
assert.deepStrictEqual(S.texts('post', [{ symbol: 'MSB', score: 98 }], [{ symbol: 'HPG', why: 'điểm 60, dưới 70' }], '15:12'), ['Điểm mua cho phiên sau: MSB 98.', 'Mã đang nắm chạm luật bán: HPG (điểm 60, dưới 70).']);
assert.deepStrictEqual(S.texts('pre', [], [], ''), []);
assert.deepStrictEqual(S.texts('post', [{ symbol: 'MSB', score: 98, prio: 60 }, { symbol: 'SBT', score: 97, prio: 40 }], [], ''), ['Điểm mua cho phiên sau: MSB 98; để sau: SBT 97.']);
assert.deepStrictEqual(S.texts('post', [{ symbol: 'MSB', score: 98 }, { symbol: 'VIB', score: 93, trial: true, good: true }, { symbol: 'NAF', score: 95, prio: 40 }], [], ''), ['Điểm mua cho phiên sau: MSB 98; đang thử: VIB 93; để sau: NAF 95.']);
assert.deepStrictEqual(S.texts('post', [{ symbol: 'SBT', score: 97, prio: 40 }], [], ''), ['Điểm mua cho phiên sau: để sau: SBT 97.']);
assert.deepStrictEqual(S.texts('post', [{ symbol: 'MSB', score: 98, good: true }, { symbol: 'VNM', score: 96, mid: true }, { symbol: 'NAF', score: 95, prio: 40, mid: true }], [], ''), ['Điểm mua cho phiên sau: MSB 98 (lãi quý tăng nhanh dần); xếp sau: VNM 96; để sau: NAF 95.']);
const last = new Map([['HPG', { score: 60 }], ['VNM', { score: 90 }], ['FPT', { score: 90 }]]), b = { HPG: [{ close: 20 }], VNM: [{ close: 60 }], FPT: [{ close: 90 }] };
assert.deepStrictEqual(S.sellList(VST.edge, { HPG: { side: 1, avgFee: 20 }, VNM: { side: 1, avgFee: 60 }, FPT: { side: 1, avgFee: 100 }, SSI: { side: 1, avgFee: 9 }, MBB: { side: -1, avgFee: 9 } }, last, b).map((x) => x.symbol), ['HPG', 'FPT']);
console.log('đạt');
