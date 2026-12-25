// node tests/held-sell.test.js: nhóm mã đang nắm theo luật bán và câu hiện ở Hôm nay, Mua gì ngày mai.
const assert = require('assert');
globalThis.window = globalThis; globalThis.VST = {};
['config', 'exchanges', 'universe', 'indicators', 'edge', 'held-sell'].forEach((f) => require('../js/' + f + '.js'));
const VST = globalThis.VST, H = VST.heldSell, bar = (c) => [{ time: 1, close: c }], row = (score) => ({ score: score });
const real = VST.edge.latest; VST.edge.latest = () => new Map([['HPG', row(60)], ['VNM', row(96)], ['MSB', row(98)], ['IDC', row(71)]]);
const bars = { HPG: bar(20), VNM: bar(53.2), MSB: bar(16), IDC: bar(34), ACE: bar(30) }, p = (x, side) => ({ side: side || 1, avgFee: x });
const g = H.group({ HPG: p(20), VNM: p(56.5), MSB: p(15), IDC: p(34), ACE: p(30), XYZ: p(10), VN30F2701: p(1700), SSI: p(20, -1) }, null, bars);
assert.deepStrictEqual([g.sell, g.near, g.keep, g.none].map((l) => l.map((x) => x.s).join()), ['HPG', 'VNM,IDC', 'MSB', 'ACE,XYZ']);
assert.ok(/nên bán phiên tới<\/b> <button[^>]*>HPG<\/button> \(điểm 60, dưới 70\)/.test(H.html(g, 'next')));
assert.ok(/chạm luật bán/.test(H.html(g, 'live')) && /đợi cuối phiên/.test(H.html(g, 'live')) && !/đợi cuối phiên/.test(H.html(g, '')));
assert.strictEqual(H.html(H.group({}, null, bars), ''), '');
VST.edge.latest = real; console.log('đạt');
