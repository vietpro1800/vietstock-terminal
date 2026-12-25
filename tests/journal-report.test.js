// Kiểm thử báo cáo giao dịch (js/journal-report.js). Chạy: node tests/journal-report.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'market-clock', 'indicators', 'universe', 'backtest', 'journal', 'journal-review', 'journal-report'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const J = VST.journal, R = VST.journalReport;
const F = (side, sym, date, price, qty, x) => Object.assign({ id: sym + date + side + price, side: side, sym: sym, date: date, at: Date.parse(date), price: price, qty: qty }, x || {});
const fills = [F('B', 'HPG', '2026-10-01', 25, 1000, { stop: 24, setup: 'Vượt đỉnh' }), F('S', 'HPG', '2026-10-10', 27, 1000),
  F('B', 'FPT', '2026-11-03', 100, 500, { stop: 95, setup: 'Về hỗ trợ' }), F('S', 'FPT', '2026-11-20', 96, 500), F('B', 'VNM', '2026-12-01', 60, 1000, { stop: 57 })];
const b = J.build(fills, J.DEF_SET), s = J.stats(b.trades), c = J.curve(b.events, 100e6);
const bad = /undefined|NaN|Infinity|\[object/;
let n = 0;
const d = { period: 'Tất cả', capital: 100e6, stats: s, curve: c, monthly: J.monthly(b.events), groups: J.groups(b.trades, 'setup'), trades: b.trades,
  open: b.open.map((p) => ({ p: p, m: J.mark(p, 62) })), reading: J.reading(s, { curve: c }), created: Date.parse('2026-12-25T03:00:00Z') / 1000 };
const r = R.build(d), h = R.render(r, { logo: 'x.png' });
assert.strictEqual(r.n, 2); assert.strictEqual(r.best[0].sym, 'HPG'); assert.strictEqual(r.worst[0].sym, 'FPT'); n++;
assert.ok(!bad.test(h), (h.match(/.{40}(undefined|NaN|Infinity|\[object).{20}/) || [])[0]); n++;
assert.ok(h.includes('Vị thế đang nắm') && h.includes('VNM') && h.includes('Theo chiến lược') && h.includes('Lãi lỗ từng tháng')); n++;
assert.strictEqual(R.build({ trades: [], open: [] }), null); n++;
const only = R.render(R.build({ trades: [], open: d.open, stats: J.stats([]), curve: J.curve([], 0) }));
assert.ok(!bad.test(only) && only.includes('VNM') && !only.includes('Theo chiến lược')); n++;
const wn = R.render(R.build(Object.assign({}, d, { notes: [{ date: '2026-12-24', text: 'Thị trường giảm\nĐứng ngoài' }] })));
assert.ok(wn.includes('Ghi chú phiên') && wn.includes('24/12/2026') && !bad.test(wn) && !h.includes('Ghi chú phiên')); n++;
console.log(n + ' kiểm thử đạt');
