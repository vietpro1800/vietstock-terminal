// Kiểm thử js/drivers.js: node tests/drivers.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'drivers.js'));
const D = globalThis.VST.drivers;
let pass = 0, fail = 0;
function test(n, f) { try { f(); pass++; } catch (e) { fail++; console.error('✗ ' + n + ': ' + e.message); } }
const near = (a, b, e) => { if (!(Math.abs(a - b) <= (e == null ? 1e-9 : e))) throw new Error(a + ' ≠ ' + b); };
const ok = (c, m) => { if (!c) throw new Error(m || 'sai'); };
let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const T0 = Date.UTC(2023, 0, 2) / 1000;
const mk = (rets, off) => { let p = 100; return rets.map((r, i) => { p *= Math.exp(r); return { time: T0 + (i + (off || 0)) * 86400, open: p, close: p }; }); };
const N = 700, M = Array.from({ length: N }, () => g() * 0.01), S = M.map((m) => m + g() * 0.008), O = M.map(() => g() * 0.006);
const Y = M.map((m, i) => 1.2 * m + 0.7 * (S[i] - m) + O[i]);

test('split: tìm lại đúng beta thị trường và ngành', () => {
  const r = D.split(mk(Y), mk(M), D.basketRets([mk(S)]));
  const z = r[r.length - 1];
  near(z.b1, 1.2, 0.12); near(z.b2, 0.7, 0.12);
  r.forEach((x) => near(x.mkt + x.sec + x.own, x.r, 1e-12));
  const sh = D.shares(r); near(sh.mkt + sh.sec + sh.own, 1); ok(sh.mkt > sh.own);
});
test('split: không dùng dữ liệu tương lai', () => {
  const a = D.split(mk(Y), mk(M), null), b = D.split(mk(Y.slice(0, 500)), mk(M.slice(0, 500)), null);
  near(a[480].own, b[480].own, 1e-12);
});
test('windows: ba phần cộng lại bằng mức tăng giảm', () => {
  const w = D.windows(D.split(mk(Y), mk(M), D.basketRets([mk(S)])), [1, 20, 250, 5000]);
  ok(w.length === 3); w.forEach((x) => near(x.mkt + x.sec + x.own, x.total, 1e-9));
});
test('special: bắt được phiên có tin riêng', () => {
  const y2 = Y.slice(); y2[600] += 0.06;
  ok(D.special(D.split(mk(y2), mk(M), null), 3)[0].d === D.dayOf(T0 + 600 * 86400));
});
test('overnight: chỉ dùng phiên thế giới đóng cửa trước phiên VN', () => {
  // VN ngày i chạy theo thế giới ngày i − 1.
  const W = Array.from({ length: N }, () => g() * 0.01), V = W.map((x, i) => (i ? 0.5 * W[i - 1] : 0) + g() * 0.003);
  const rows = D.overnight(mk(V), mk(W)), e = D.effect(rows, 'day');
  near(e.beta, 0.5, 0.05); ok(e.r > 0.75 && e.hit > 0.75, 'r ' + e.r);
  // Thế giới cùng ngày chưa đóng cửa: đổi giá cùng ngày không được đổi kết quả.
  const same = D.effect(D.overnight(mk(W), mk(W)), 'day'); ok(Math.abs(same.r) < 0.12, 'nhìn trước ' + same.r);
});
test('buckets, similar, fresh', () => {
  const W = Array.from({ length: N }, () => g() * 0.01), V = W.map((x, i) => (i ? 0.5 * W[i - 1] : 0) + g() * 0.003);
  const rows = D.overnight(mk(V), mk(W)), b = D.buckets(rows);
  ok(b.length === 5 && b.reduce((a, x) => a + x.n, 0) === rows.length); ok(b[0].day < b[4].day);
  ok(D.similar(rows, 0.02, 40).day.up > 0.8);
  const f = D.fresh(mk(V.slice(0, 500)), mk(W.slice(0, 500))); near(f.x, Math.exp(W[499]) - 1, 1e-9);
  const f2 = D.fresh(mk(V.slice(0, 500)), mk(W.slice(0, 499))); ok(f2 === null, 'chưa có tin mới');
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
