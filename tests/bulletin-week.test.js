// Kiểm thử bản tin tuần (js/bulletin-week.js). Chạy: `node tests/bulletin-week.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/bulletin.js');
require('../js/bulletin-week.js');
const W = VST.bulletinWeek, B = VST.bulletin;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
// 120 phiên thứ Hai–Sáu kết thúc thứ Ba 22/12/2026.
const dates = [];
for (let t = Date.UTC(2026, 11, 22); dates.length < 120; t -= 86400000) { const w = new Date(t).getUTCDay(); if (w && w < 6) dates.unshift(new Date(t).toISOString().slice(0, 10)); }
const mk = (k) => dates.map((d, i) => { const c = (1300 + i * 2 + Math.sin(i / 5) * 20) * k; return { time: Date.parse(d) / 1000 + 7200, open: c - 1, high: c + 5 * k, low: c - 5 * k, close: c, volume: 1 }; });
const syms = {}, shares = {}, info = {}, SEC = ['Ngân hàng', 'Thép', 'Dầu khí', 'Bán lẻ', 'Công nghệ', 'Điện'];
for (let j = 0; j < 180; j++) {
  const s = 'M' + j;
  syms[s] = { ex: j < 130 ? 'hose' : j < 160 ? 'hnx' : 'upcom', c: dates.map((d, i) => 20 + j / 10 + i * (j % 3 ? 0.05 : -0.03) + (j % 6) * (i > 112 ? 0.4 : 0)) };
  shares[s] = 1e8 + j * 1e6; info[s] = { sector: SEC[j % 6] };
}
const src = (o) => Object.assign({
  indices: [{ name: 'VN-Index', bars: mk(1) }, { name: 'VN30', bars: mk(1.1) }], store: { dates: dates, syms: syms }, shares: shares, info: info,
  daily: dates.slice(-20).map((d, i) => ({ date: d, ex: { hose: { value: 20e12 + i * 1e11 }, hnx: { value: 1e12 }, upcom: { value: 1e12 } } })),
  foreign: dates.slice(-20).map((d, i) => ({ date: d, net: i % 4 ? -2e11 : 1e11, buy: 1e12, sell: 1.2e12 })), liquid: Object.keys(syms).slice(0, 100), live: false, offset: 0 }, o || {});
const bad = /undefined|NaN|Infinity|null|\*\*/;

test('tuần chưa xong: từ thứ Hai 21/12 đến 22/12, so với giá đóng cửa thứ Sáu 18/12', () => {
  const d = W.collect(src()), b = mk(1);
  assert.deepStrictEqual([d.from, d.date, d.sessions, d.done], ['2026-12-21', '2026-12-22', 2, false]);
  assert.ok(Math.abs(d.indices[0].chg - (b[119].close - b[117].close)) < 1e-9);
  const r = W.build(d);
  assert.ok(r.title === 'Bản tin tuần 21/12 đến 22/12/2026' && r.blocks[r.blocks.length - 1].head === 'Chiến lược các phiên tới');
});
test('tuần trước: đủ 5 phiên 14/12 đến 18/12, đủ 6 mục, không có giá trị hỏng', () => {
  const d = W.collect(src({ offset: 1 })), r = W.build(d);
  assert.deepStrictEqual([d.from, d.date, d.sessions, d.done, d.prevSessions], ['2026-12-14', '2026-12-18', 5, true, 5]);
  assert.strictEqual(d.bars[d.bars.length - 1].time, mk(1)[117].time);
  assert.deepStrictEqual(r.blocks.map((x) => x.id), ['index', 'breadth', 'sector', 'foreign', 'tech', 'plan']);
  ['full', 'para', 'list'].forEach((m) => assert.ok(!bad.test(B.toText(r, m)), B.toText(r, m)));
  assert.strictEqual(B.toText(r, 'para').split('\n\n').length, 3);
  if (process.env.SHOW) console.log(B.toText(r, 'full'), '\n', r.plan);
});
test('GTGD bình quân, khối ngoại cả tuần cộng đúng', () => {
  const d = W.collect(src({ offset: 1 }));
  const v = src().daily.filter((x) => x.date >= '2026-12-14' && x.date <= '2026-12-18').map((x) => x.ex.hose.value + 2e12);
  assert.ok(Math.abs(d.value.today - v.reduce((a, b) => a + b, 0) / 5) < 1);
  const f = src().foreign.filter((x) => x.date >= '2026-12-14' && x.date <= '2026-12-18');
  assert.strictEqual(d.foreign.net, f.reduce((a, x) => a + x.net, 0));
  assert.strictEqual(d.foreign.n, 5);
});
test('tác động cộng lại không vượt mức thay đổi theo vốn hóa, độ rộng đủ mã', () => {
  const d = W.collect(src({ offset: 1 }));
  assert.strictEqual(['hose', 'hnx', 'upcom'].reduce((a, k) => a + d.breadth[k].up + d.breadth[k].down + d.breadth[k].flat, 0), 180);
  assert.ok(d.impact.up[0].points >= d.impact.up[1].points && d.impact.down.every((x) => x.points < 0));
});
test('thiếu kho giá, thanh khoản, khối ngoại: bỏ mục, không đoán; tỷ trọng cần ≥ 3 điều kiện', () => {
  const r = W.build(W.collect(src({ store: null, daily: null, foreign: null })));
  assert.deepStrictEqual(r.blocks.map((x) => x.id), ['index', 'tech']);
  assert.strictEqual(W.collect(src({ indices: [{ name: 'VN-Index', bars: [] }] })), null);
});
test('kho giá chưa có phiên cuối tuần thì không lấy độ rộng phiên khác thay', () => {
  const s = src(); s.store = { dates: dates.slice(0, -1), syms: syms };
  assert.strictEqual(W.collect(s).breadth, undefined);
});
console.log(n + ' kiểm thử đạt');
