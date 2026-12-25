// node tests/pick-line.test.js: dòng "Nên xem trước / Xếp sau / Để sau" ở Hôm nay và Mua gì ngày mai.
const assert = require('assert');
globalThis.window = globalThis; globalThis.VST = {};
require('../js/edge.js'); require('../js/pick-line.js');
const P = VST.pickLine, x = (symbol, score, prio) => ({ symbol, score, prio }), l = [x('SBT', 97, 60), x('NAF', 95, 40), x('QNS', 90, null), x('MSB', 98, 60), x('MSB', 98, 60)];
const ids = (o) => [o.first, o.next, o.last].map((g) => g.map((y) => y.symbol).join());
assert.deepStrictEqual(ids(P.split(l)), ['SBT,QNS,MSB', '', 'NAF'], 'chưa có lãi quý: chỉ tách để sau, bỏ mã trùng');
VST.earnings = { rank: (s) => ({ MSB: 0, SBT: 3, NAF: 0 }[s] == null ? 1 : { MSB: 0, SBT: 3, NAF: 0 }[s]), text: (s) => 'lãi ' + s + '.' };
assert.deepStrictEqual(ids(P.split(l)), ['MSB,QNS', 'SBT', 'NAF']);
const h = P.html(l, 'không có'); assert.ok(/^<b class="up">Nên xem trước:<\/b> <span class="dly-nb"><button[^>]*data-sym="MSB" title="Điểm 98\. lãi MSB\.">MSB<\/button>,<\/span> /.test(h) && /Xếp sau:<\/span> <span class="dly-nb"><button[^>]*>SBT/.test(h) && /Để sau:<\/span> <span class="dly-nb"><button[^>]*>NAF/.test(h), h);
assert.ok(/chưa có mã nào nên xem trước/.test(P.html([x('NAF', 95, 40)]))); assert.strictEqual(P.html([], 'không có'), '<b>không có</b>'); assert.strictEqual(P.html([]), '');
VST.earnings.best = (s) => ['SHB', 'MSB', 'AAA', 'BBB', 'CCC'].indexOf(s) >= 0; VST.earnings.bestText = 'số đo';
const last = new Map([['SHB', { symbol: 'SHB', score: 92, kind: 'near' }], ['MSB', { symbol: 'MSB', score: 98, kind: 'retest' }], ['AAA', { symbol: 'AAA', score: 99, kind: null }], ['BBB', { symbol: 'BBB', score: 79, kind: null }], ['CCC', { symbol: 'CCC', score: 90, kind: 'chase' }], ['DDD', { symbol: 'DDD', score: 90, kind: null }]]);
assert.deepStrictEqual(P.watch(last, []).map((y) => y.symbol), ['AAA', 'SHB']); assert.deepStrictEqual(P.watch(last, ['AAA']).map((y) => y.symbol), ['SHB']); assert.deepStrictEqual(P.watch(null), []);
assert.ok(/đáng theo dõi.*data-sym="SHB"/.test(P.html(l, '', P.watch(last, ['AAA'])))); assert.ok(/^<b>không có<\/b> <span class="dly-more">/.test(P.html([], 'không có', P.watch(last, []))));
const tl = [Object.assign(x('VIB', 99), { kind: 'cheap' }), x('MSB', 98, 60), x('NAF', 95, 40)], th = P.html(tl); assert.deepStrictEqual(P.split(tl).trial.map((y) => y.symbol), ['VIB']);
assert.ok(/Nên xem trước:<\/b>.*MSB.*Đang thử:<\/span>.*VIB.*Để sau:<\/span>.*NAF/.test(th), th); assert.ok(/^<b>Phiên này chưa có mã nào nên xem trước\.<\/b>.*Đang thử/.test(P.html(tl.slice(0, 1))));
console.log('đạt');
