// Kiểm thử cặp mã: node tests/pairs.test.js
'use strict';
const assert = require('assert');
require('../js/pairs.js');
const P = globalThis.VST.pairs;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-9 : e), a + ' ≠ ' + b);
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const g = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
// Cặp có quan hệ thật: log A = β log B + nhiễu quay về (AR(1) hệ số phi).
function coint(N, beta, phi, seed) { const r = rng(seed), a = [], b = []; let lb = 3, e = 0; for (let i = 0; i < N; i++) { lb += g(r) * 0.012; e = phi * e + g(r) * 0.01; b.push(Math.exp(lb)); a.push(Math.exp(1 + beta * lb + e)); } return [a, b]; }
function indep(N, seed) { const r = rng(seed), a = [], b = []; let x = 3, y = 3; for (let i = 0; i < N; i++) { x += g(r) * 0.012; y += g(r) * 0.012; a.push(Math.exp(x)); b.push(Math.exp(y)); } return [a, b]; }

t('Tìm lại β và nửa chu kỳ của cặp có quan hệ thật; kiểm định mạnh', () => {
  const [a, b] = coint(2000, 0.8, 0.93, 5), r = P.analyze(a, b, { mode: 'fit', w: 60 });
  near(r.beta, 0.8, 0.03); assert.strictEqual(r.grade, 3); near(r.adf.half, Math.log(0.5) / Math.log(0.93), 3);
});
t('Hai chuỗi độc lập: ít khi bị coi là có quan hệ', () => {
  let hit = 0; for (let s = 1; s <= 60; s++) { const [a, b] = indep(700, s * 7); if (P.analyze(a, b, { mode: 'fit', w: 60 }).grade >= 2) hit++; }
  assert.ok(hit <= 8, 'nhận nhầm ' + hit + '/60');
});
t('z-score khớp cách tính thẳng, chỉ dùng dữ liệu tới phiên đó', () => {
  const [a, b] = coint(300, 1, 0.9, 2), s = P.spread(a, b, 'ratio').s, z = P.zscore(s, 50).z, z2 = P.zscore(s.slice(0, 200), 50).z;
  assert.strictEqual(z[48], null);
  const w = s.slice(150, 200), m = w.reduce((x, y) => x + y) / 50, sd = Math.sqrt(w.reduce((x, y) => x + (y - m) ** 2, 0) / 50);
  near(z[199], (s[199] - m) / sd, 1e-6); near(z2[199], z[199], 1e-9);
});
t('Backtest: cặp quay về thật thì luân phiên hơn giữ mỗi mã một nửa; mua – bán khống có lãi, giao dịch trễ 1 phiên', () => {
  const [a, b] = coint(2500, 1, 0.95, 9), s = P.spread(a, b, 'ratio').s;
  const r = P.backtest(a, b, s, { w: 60, enter: 1.5, exit: 0.3, stop: 4, fee: 0.001 }), e = r.curve[r.curve.length - 1], h = r.base[r.base.length - 1];
  assert.ok(e > h * 1.1, e + ' vs ' + h); assert.ok(r.trades > 5 && r.curve.length === 2440);
  const q = P.backtest(a, b, s, { w: 60, enter: 1.5, exit: 0.3, stop: 4, fee: 0.0005, short: true });
  assert.ok(P.perf(q.curve, 250).sharpe > 0.7, JSON.stringify(P.perf(q.curve, 250))); assert.ok(q.held < 1);
  const f = P.backtest(a, b, s, { w: 60, enter: 1.5, exit: 0.3, stop: 4, fee: 0.01 }); assert.ok(f.curve[f.curve.length - 1] < e);
});
t('Không nhìn trước: thay đổi phiên cuối không đổi đường vốn trước đó', () => {
  const [a, b] = coint(500, 1, 0.9, 4), a2 = a.slice(); a2[499] *= 1.2;
  const o = { w: 60, enter: 1.5, exit: 0.3, stop: 4 }, x = P.backtest(a, b, P.spread(a, b, 'ratio').s, o).curve, y = P.backtest(a2, b, P.spread(a2, b, 'ratio').s, o).curve;
  for (let i = 0; i < x.length - 1; i++) near(x[i], y[i], 1e-12);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
