// Kiểm thử số liệu báo cáo danh mục theo dõi (js/watch-report.js, công cụ cua_toi của MCP). Chạy: `node tests/watch-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['config', 'indicators', 'overview', 'pe-bands', 'snowflake', 'tech-report', 'symbol-report', 'watch-report'].forEach((f) => require('../js/' + f + '.js'));
require('./sample-report.js');
const W = VST.watchReport;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const bad = /undefined|NaN|Infinity|\[object/;
const S = VST.sampleWatch(18);
test('18 mã: xếp theo điểm giảm dần, không có giá trị hỏng', () => {
  const r = W.build(S), h = JSON.stringify(r);
  assert.strictEqual(r.rows.length, 18);
  for (let i = 1; i < 18; i++) assert.ok(r.rows[i - 1].score >= r.rows[i].score);
  assert.ok(!bad.test(h), (h.match(/.{40}(undefined|NaN|Infinity|\[object).{20}/) || [])[0]);
  assert.deepStrictEqual(r.missing, ['XYZ']); assert.ok(r.ix);
  if (process.env.SHOW) console.log(r.text, r.rows.map((x) => x.symbol + ' ' + x.state + ' ' + x.score + ' ' + x.tags.map((t) => t[1]).join('|')));
});
test('mã thiếu nến bị đưa vào danh sách thiếu; không có mã nào đủ thì trả null', () => {
  const r = W.build({ items: [S.items[0], { symbol: 'NEW', bars: S.items[1].bars.slice(-30) }], index: S.index });
  assert.deepStrictEqual([r.rows.length, r.missing], [1, ['NEW']]);
  assert.strictEqual(W.build({ items: [{ symbol: 'NEW', bars: [] }] }), null);
});
test('quá 30 mã thì chỉ xét 30 mã đầu', () => {
  const it = Array.from({ length: 33 }, (_, i) => Object.assign({}, S.items[i % 18], { symbol: 'S' + i }));
  const r = W.build({ items: it, index: null });
  assert.deepStrictEqual([r.rows.length, r.extra, r.ix], [30, 3, null]);
});
test('cảnh báo khi danh mục dồn vào một ngành', () => {
  const it = S.items.slice(0, 5).map((x) => Object.assign({}, x, { industry: 'Ngân hàng' }));
  assert.ok(W.build({ items: it, index: S.index }).text.includes('nghiêng về ngành Ngân hàng với 5 mã'));
});
test('mã đang nắm: tổng lãi lỗ, nhận xét dưới giá vốn và gần cắt lỗ', () => {
  const it = S.items.slice(0, 4).map((x) => Object.assign({}, x));
  const c0 = it[0].bars[it[0].bars.length - 1].close, c1 = it[1].bars[it[1].bars.length - 1].close;
  it[0].hold = { qty: 1000, avg: c0 * 0.9, stop: c0 * 0.98, target: null, pnl: 2.5e6, pct: 0.1 };
  it[1].hold = { qty: 2000, avg: c1 * 1.1, stop: null, target: c1 * 1.2, pnl: -4e6, pct: -0.09 };
  const r = W.build({ items: it, index: S.index });
  assert.strictEqual(r.held.length, 2);
  assert.ok(r.text.startsWith('Đang nắm 2 mã, lãi lỗ tạm tính −1,50 triệu đồng sau phí, ' + it[1].symbol + ' dưới giá vốn. ' + it[0].symbol + ' cách mức cắt lỗ'), r.text);
  assert.strictEqual(W.build({ items: S.items.slice(0, 4), index: S.index }).held.length, 0);
});
test('từ lúc theo dõi: xếp theo % và câu nhận xét', () => {
  const it = S.items.slice(0, 4).map((x) => Object.assign({}, x)), last = (x) => x.bars[x.bars.length - 1].close;
  it[0].since = { close: last(it[0]) / 1.2, label: '01/12' };
  it[2].since = { close: last(it[2]) / 0.9, label: '10/12' };
  const r = W.build({ items: it, index: S.index });
  assert.deepStrictEqual(r.since.map((x) => x.symbol), [it[0].symbol, it[2].symbol]);
  assert.ok(r.text.includes('So với giá lúc đưa vào danh mục, 1/2 mã đang cao hơn, tốt nhất ' + it[0].symbol + ' +20,0%, kém nhất ' + it[2].symbol + ' −10,0%.'), r.text);
  assert.strictEqual(W.build({ items: S.items.slice(0, 4), index: S.index }).since.length, 0);
});
test('ghi chú của bạn', () => {
  const it = S.items.slice(0, 3).map((x) => Object.assign({}, x)); it[1].note = 'Chờ vượt đỉnh <cũ>';
  const r = W.build({ items: it, index: S.index });
  assert.deepStrictEqual(r.rows.map((x) => x.note).filter(Boolean), ['Chờ vượt đỉnh <cũ>']);
});
console.log(n + ' kiểm thử đạt');
