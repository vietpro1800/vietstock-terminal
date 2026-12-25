// VST.journalHolds.all(): sổ thật (cùng dạng Nhật ký lệnh lưu) → danh sách vị thế mua cho chế độ Đã mua của Kiểm trước khi mua.
const assert = require('assert'), store = {};
global.window = global; global.addEventListener = () => {}; global.document = { querySelector: () => null };
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } };
['config', 'exchanges', 'universe', 'indicators', 'backtest', 'journal'].forEach((f) => require('../js/' + f + '.js'));
const f = (id, sym, side, date, price, qty) => ({ id: id, sym: sym, side: side, date: date, price: price, qty: qty, at: Date.parse(date) });
store['vst.journal.v1'] = JSON.stringify({ fills: [f('a', 'HPG', 'B', '2026-10-01', 20, 1000), f('b', 'HPG', 'S', '2026-10-12', 22, 1000), f('c', 'FPT', 'B', '2026-11-02', 70, 100), f('d', 'FPT', 'B', '2026-11-05', 74, 100)], settings: {} });
require('../js/journal-holds.js');
const J = VST.journalHolds; J.get();
setTimeout(() => {
  const l = J.all(), h = l.filter((x) => x.sym === 'HPG')[0], p = l.filter((x) => x.sym === 'FPT')[0];
  assert.strictEqual(l.length, 2); assert.deepStrictEqual([h.open, h.close, h.px], ['2026-10-01', '2026-10-12', 20]); assert.ok(h.pct > 0.08 && h.pct < 0.1, 'lãi sau phí thuế ' + h.pct);
  assert.deepStrictEqual([p.open, p.close, p.px, p.pct], ['2026-11-02', '', 70, null]); assert.ok(p.pos && p.pos.avgFee > 71.9 && p.pos.rows.length === 2);
  console.log('đạt');
}, 50);
