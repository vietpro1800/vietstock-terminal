// Kiểm thử tương quan (js/correl.js): node tests/correl.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'correl.js'));
const C = globalThis.VST.correl;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈ ' + b + ', nhận ' + a); }
function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const r0 = rng(5);
const g = () => Math.sqrt(-2 * Math.log(r0() + 1e-12)) * Math.cos(2 * Math.PI * r0());
const T0 = Date.UTC(2026, 0, 5) / 1000; // thứ Hai
function bars(rets, skip) { let c = 100; const o = []; rets.forEach((x, i) => { c *= 1 + x; if (!skip || !skip(i)) o.push({ time: T0 + i * 86400, close: c }); }); return o; }

const N = 600;
const m = Array.from({ length: N }, () => g() * 0.01);
const e1 = Array.from({ length: N }, () => g() * 0.01), e2 = Array.from({ length: N }, () => g() * 0.01);
const A = m.map((x, i) => 1.5 * x + e1[i] * 0.5), B = m.map((x, i) => x + e2[i] * 0.4), Z = e1.map((x, i) => (i ? m[i - 1] : 0) + e2[i] * 0.2);

test('sample: tuần bắt đầu thứ Hai, lấy giá cuối kỳ', function () {
  const s = C.sample(bars([0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01]), 'W');
  eq(s.length, 2); near(s[0].c, 100 * Math.pow(1.01, 7), 1e-9);
  eq(C.sample(bars(m), 'M').length, 20);
});

test('pair: khớp theo ngày cả hai có, lợi suất bắc qua ngày thiếu', function () {
  const p = C.pair(C.sample(bars([0, 0.1, 0.1, 0.1]), 'D'), C.sample(bars([0, 0.1, 0.1, 0.1], (i) => i === 2), 'D'));
  eq(p.a.length, 2); near(p.a[1], 0.21, 1e-9); near(p.b[1], 0.21, 1e-9);
});

test('pearson / spearman', function () {
  near(C.pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1); near(C.pearson([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  near(C.spearman([1, 2, 3, 4], [1, 8, 27, 1000]), 1); eq(C.pearson([1, 1, 1], [1, 2, 3]), null);
  near(C.pearson([1, 2, 3, 4, 5], [2, 1, 4, 3, 5]), 0.8);
});

test('matrix đối xứng, đường chéo 1, xếp thứ tự đưa mã giống nhau cạnh nhau', function () {
  const S = { A: C.sample(bars(A), 'D'), X: C.sample(bars(e2), 'D'), B: C.sample(bars(B), 'D'), M: C.sample(bars(m), 'D') };
  const x = C.matrix(S, ['A', 'X', 'B', 'M']);
  eq(x.m[0][0], 1); eq(x.m[0][2], x.m[2][0]);
  if (!(x.m[0][3] > 0.9)) throw new Error('A theo M: ' + x.m[0][3]);
  const o = C.order(x.m);
  eq(o.length, 4); eq(o.slice().sort().join(), '0,1,2,3');
  const pos = o.indexOf(1);
  if (pos !== 0 && pos !== 3) throw new Error('mã độc lập phải đứng ở mép: ' + o);
});

test('regress: beta, R², beta chiều tăng / giảm', function () {
  const r = C.regress(A, m, 250);
  near(r.beta, 1.5, 0.06); if (!(r.r2 > 0.85)) throw new Error('R2 ' + r.r2);
  near(r.up.beta, 1.5, 0.15); near(r.down.beta, 1.5, 0.15); near(r.idio, 0.005 * Math.sqrt(250), 0.01);
  if (!(Math.abs(r.beta - 1.5) < 4 * r.se)) throw new Error('sai số chuẩn');
});

test('rolling khớp tính trực tiếp', function () {
  const p = { days: m.map((x, i) => i), a: A, b: m };
  const r = C.rolling(p, 60);
  eq(r.length, N - 59); near(r[100][1], C.pearson(A.slice(100, 160), m.slice(100, 160)), 1e-9);
  near(C.rolling(p, 60, 'beta')[100][1], C.regress(A.slice(100, 160), m.slice(100, 160)).beta, 1e-9);
});

test('lags: Z đi sau M một kỳ', function () {
  const l = C.lags({ a: Z, b: m, days: [] }, 3);
  const best = l.slice().sort((x, y) => y.r - x.r)[0];
  eq(best.k, 1); if (!(best.r > 0.9)) throw new Error('r ' + best.r);
});

test('align: chỉ giữ kỳ mọi mã có', function () {
  const a = C.align({ A: C.sample(bars(A), 'D'), B: C.sample(bars(B, (i) => i % 10 === 3), 'D') }, ['A', 'B']);
  eq(a.ret.A.length, a.ret.B.length); eq(a.days.length, 540 - 1);
});

test('basket: trung bình lợi suất', function () {
  const b = C.basket([C.sample(bars([0, 0.1, 0]), 'D'), C.sample(bars([0, 0.02, 0.04]), 'D')], 2);
  near(b[1].c, 106); near(b[2].c, 106 * 1.02);
});

test('tree: cây nối giữ các cặp giống nhau nhất', function () {
  const M = [[1, 0.9, 0.2, 0.1], [0.9, 1, 0.8, 0.3], [0.2, 0.8, 1, 0.7], [0.1, 0.3, 0.7, 1]];
  const t = C.tree(M);
  eq(t.edges.length, 3); near(t.edges.reduce((a, e) => a + e.r, 0), 2.4);
  if (t.root !== 1 && t.root !== 2) throw new Error('gốc ' + t.root);
  if (t.pos.some((p) => Math.hypot(p.x, p.y) > 1.0001)) throw new Error('ngoài vòng');
  eq(C.tree([[1]]), null);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
