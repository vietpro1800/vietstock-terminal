// Kiểm thử js/alloc.js: node tests/alloc.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'alloc.js'));
const A = globalThis.VST.alloc;
let pass = 0, fail = 0;
function test(n, f) { try { f(); pass++; } catch (e) { fail++; console.error('✗ ' + n + ': ' + e.message); } }
const near = (a, b, e) => { if (!(Math.abs(a - b) <= (e == null ? 1e-9 : e))) throw new Error(a + ' ≠ ' + b); };
const ok = (c, m) => { if (!c) throw new Error(m || 'sai'); };
const T = 53, up = { id: 'a', p: Array.from({ length: T }, (_, i) => 1 + i / 52) }, flat = { id: 'b', p: new Array(T).fill(1) }, days = Array.from({ length: T }, (_, i) => i * 7);
test('để yên: đúng bằng tổng từng phần', () => { const r = A.simulate([up, flat], [50, 50], { rule: 'none' }); near(r.curve[52], 1.5); near(r.weights[0], 2 / 3); near(r.n, 0); });
test('dao động qua lại thì cân bằng lại có lợi', () => {
  const z = { p: Array.from({ length: 209 }, (_, i) => (Math.floor(i / 4) % 2 ? 2 : 1)) }, f = { p: new Array(209).fill(1) };
  ok(A.simulate([z, f], [1, 1], { rule: 'month' }).curve[208] > 5 * A.simulate([z, f], [1, 1], { rule: 'none' }).curve[208]);
});
test('ngưỡng lệch: chỉ cân bằng khi vượt', () => { const r = A.simulate([up, flat], [50, 50], { rule: 'band' }); ok(r.n >= 1 && r.n < 6, 'n ' + r.n); ok(r.weights[0] < 0.56); });
test('phí làm giảm kết quả', () => ok(A.simulate([up, flat], [1, 1], { rule: 'month', fee: 0.01 }).curve[52] < A.simulate([up, flat], [1, 1], { rule: 'month' }).curve[52]));
test('stats: sụt giảm, một năm tệ nhất', () => { const s = A.stats([1, 2, 1, 1.5], [0, 7, 14, 21]); near(s.dd, -0.5); near(s.total, 0.5); near(s.under, 14); });
test('sweep: 0% và 100%', () => { const s = A.sweep([up, flat], [1, 1], 0, days, { rule: 'none' }); near(s[0].total, 0); near(s[10].total, 1); ok(s.length === 11); });
test('orders: về đúng tỷ trọng; chỉ mua bằng tiền mới', () => {
  const r = A.orders([80, 20], [50, 50], 0); near(r.rows[0].trade, -30); near(r.rows[1].trade, 30); near(r.drift, 0.3);
  const b = A.orders([80, 20], [50, 50], 40, true); near(b.rows[0].trade, 0); near(b.rows[1].trade, 40); near(b.rows[0].trade + b.rows[1].trade, 40);
  ok(A.orders([0, 0], [1, 1], 0) === null);
});
test('tài sản hai giá (vàng SJC): chịu chênh lệch lúc mua lần đầu và mỗi lần mua thêm, bán thì không', () => {
  const g = { id: 'g', p: new Array(T).fill(100), ask: new Array(T).fill(105) };
  const r = A.simulate([g, flat], [50, 50], { rule: 'none', fee: 0.5 }); near(r.curve[0], 0.5 / 1.05 + 0.5); near(r.curve[52], r.curve[0]);
  near(A.stats(r.curve, days, 1).total, r.curve[0] - 1); near(A.stats(r.curve, days).total, 0);
  // Tài sản kia tăng → phải mua thêm vàng: tốn đúng 5% phần vàng mua thêm (phí tài sản kia = 0).
  const q = A.simulate([g, up], [50, 50], { rule: 'band' }); let one = null;
  for (let k = 1; k < T; k++) if (one == null && Math.abs(q.hist[k][0] - 0.5) > 0.05) { const G = 0.5 / 1.05, U = 0.5 * up.p[k], tot = G + U; one = (tot / 2 - G) * 0.05; near(q.curve[k], tot - one); }
  ok(q.n >= 1 && one > 0 && q.cost >= one - 1e-12);
  // Vàng tăng, chỉ bán bớt vàng: không mất chênh lệch.
  const h = { id: 'h', p: up.p, ask: up.p.map((x) => x * 1.05) }, z = A.simulate([h, flat], [50, 50], { rule: 'half' }); near(z.cost, 0); ok(z.n >= 1);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
