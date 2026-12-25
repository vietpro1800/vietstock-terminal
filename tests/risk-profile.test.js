// Kiểm thử hồ sơ rủi ro: node tests/risk-profile.test.js
'use strict';
const assert = require('assert');
require('../js/risk-profile.js');
const R = globalThis.VST.riskProfile;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-9 : e), a + ' ≠ ' + b);
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const mk = (c) => c.map((v, i) => ({ time: 1e9 + i * 86400, open: v, high: v, low: v, close: v }));
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
const gbm = (N, sd, seed) => { const r = rng(seed); let p = 100; return mk(Array.from({ length: N }, () => (p *= Math.exp(gauss(r) * sd)))); };

t('VaR 95% của chuỗi chuẩn ≈ −1,645σ, ES sâu hơn VaR', () => {
  const v = R.varOf(gbm(6000, 0.01, 4), 1, 0.05);
  near(v.var, -0.01645, 0.001); assert.ok(v.es < v.var && v.worst < v.es); assert.strictEqual(R.varOf(gbm(50, 0.01, 1), 1, 0.05), null);
});
t('Hình phân bố: chuỗi chuẩn có đuôi ≈ 0; thêm vài cú sốc thì đuôi dày', () => {
  const a = R.shape(gbm(6000, 0.01, 9)); assert.ok(Math.abs(a.kurt) < 0.3 && Math.abs(a.skew) < 0.15); near(a.sd, 0.01, 3e-4);
  const b = gbm(3000, 0.01, 9).map((x) => x.close); for (let k = 1; k < 20; k++) for (let i = k * 150; i < b.length; i++) b[i] *= 0.92;
  const s = R.shape(mk(b)); assert.ok(s.kurt > 3 && s.big > s.bigNormal && s.skew < 0);
});
t('Các đợt sụt giảm: đỉnh, đáy, ngày về lại đỉnh; đợt đang diễn ra', () => {
  const d = R.drawdowns(mk([100, 110, 88, 99, 110, 120, 114, 121, 60, 80]), 0.1);
  assert.strictEqual(d.length, 2);
  near(d[0].depth, 60 / 121 - 1); assert.strictEqual(d[0].open, true); near(d[0].now, 80 / 121 - 1);
  near(d[1].depth, 0.8 - 1); assert.deepStrictEqual([d[1].down, d[1].up], [1, 2]);
  const u = R.underwater(mk([100, 110, 88])); near(u[2][1], -0.2);
});
t('Biến động trượt khớp công thức; nón biến động', () => {
  const b = gbm(900, 0.015, 3), v = R.volSeries(b, 20, 250), r = R.rets(b).slice(-20), m = r.reduce((a, c) => a + c, 0) / 20;
  near(v[v.length - 1][1], Math.sqrt(r.reduce((a, c) => a + (c - m) ** 2, 0) / 19 * 250), 1e-9);
  const c = R.volCone(b, 250); assert.strictEqual(c.length, 5); c.forEach((x) => assert.ok(x.min <= x.med && x.med <= x.max && x.rank >= 0 && x.rank <= 1));
});
t('EWMA chỉ dùng dữ liệu trước phiên dự báo', () => {
  const r = R.rets(gbm(300, 0.01, 8)), a = R.ewma(r), b = R.ewma(r.slice(0, 200));
  for (let i = 0; i <= 200; i++) near(a[i], b[i]);
});
t('Vùng giá sắp tới: trung tâm quanh giá hiện tại, rộng ra theo thời gian, xác suất chạm hợp lý', () => {
  const b = gbm(3000, 0.012, 14), p = b[b.length - 1].close, c = R.cone(b, { days: 20, target: p * 1.05, stop: p * 0.95 });
  near(c.q[50][20], 0, 0.015); assert.ok(c.q[95][20] > c.q[95][5] && c.q[5][20] < c.q[5][5]); near(c.q[95][0], 0);
  assert.ok(c.touch.target > 0.15 && c.touch.target < 0.6); near(c.touch.targetFirst + c.touch.stopFirst + c.touch.neither, 1, 1e-9);
  assert.ok(R.cone(b, { days: 20, target: p * 1.02 }).touch.target > c.touch.target);
  const q = R.cone(b, { days: 1, limit: 0.005 }); assert.ok(q.q[95][1] <= 0.0051);
  assert.strictEqual(R.cone(gbm(50, 0.01, 1), {}), null);
});
t('Dải dự báo phủ gần 90% số phiên; bỏ lỡ phiên tốt nhất làm lãi giảm', () => {
  const c = R.coverage(gbm(4000, 0.01, 77)); near(c.rate, 0.9, 0.03);
  const m = R.missing(gbm(1500, 0.01, 5)); m.rows.forEach((x) => assert.ok(x.best < m.all && x.worst > m.all));
});
t('Vùng giá cổ phiếu Việt Nam nới dần quanh trung vị', () => {
  const b = gbm(1500, 0.02, 9), a = R.cone(b, { days: 20, paths: 2000, target: b[b.length - 1].close * 1.1 }), w = R.cone(b, { days: 20, paths: 2000, wide: true, target: b[b.length - 1].close * 1.1 }), L = (c, p, d) => Math.log(1 + c.q[p][d]) - Math.log(1 + c.q[50][d]);
  near(L(w, 95, 20) / L(a, 95, 20), 1.3, 1e-9); near(L(w, 25, 20) / L(a, 25, 20), 1.1, 1e-9); near(L(w, 5, 1) / L(a, 5, 1), 1, 1e-9); assert.strictEqual(w.q[50][20], a.q[50][20]); assert.ok(w.touch.target > a.touch.target);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
