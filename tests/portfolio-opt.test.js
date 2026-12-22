// Kiểm thử tối ưu danh mục (js/portfolio-opt.js): node tests/portfolio-opt.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'portfolio-opt.js'));
const P = globalThis.VST.folio;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈ ' + b + ', nhận ' + a); }
function ok(c, msg) { if (!c) throw new Error(msg); }
const sum = (w) => w.reduce((a, b) => a + b, 0);
const r = P.rng(3), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

// Ước lượng cho sẵn: 2 tài sản không tương quan, biến động 10% và 20%.
const E2 = { syms: ['A', 'B'], mu: [0.08, 0.14], cov: [[0.01, 0], [0, 0.04]], vol: [0.1, 0.2], corr: [[1, 0], [0, 1]], rf: 0.04 };
const FULL = P.bounds(2, 0, 1);
const T = 700, ret = {}, mk = Array.from({ length: T }, () => g() * 0.01);
['A', 'B', 'C', 'D', 'E'].forEach((s, i) => { ret[s] = mk.map((x) => 0.0002 * (i + 1) + x * (0.5 + i * 0.2) + g() * 0.006 * (1 + i * 0.4)); });
const S5 = Object.keys(ret);

test('biến động thấp nhất, nghiệm đóng: w ∝ 1/σ²', () => { const w = P.minVar(E2, FULL); near(w[0], 0.8, 1e-5); near(sum(w), 1); });
test('Sharpe cao nhất, nghiệm đóng: w ∝ (μ − rf)/σ²', () => { const w = P.maxSharpe(E2, FULL); near(w[0], 4 / 6.5, 2e-3); near(P.perf(E2, w).sharpe, Math.sqrt(0.16 + 0.25), 1e-5); });
test('rủi ro cân bằng: phần rủi ro bằng nhau', () => {
  const w = P.riskParity(E2, FULL); near(w[0], 2 / 3, 1e-6);
  const e = P.estimate(ret, S5, { ppy: 250 }); const s = P.riskShare(e, P.riskParity(e, P.bounds(5, 0, 1)));
  s.forEach((x) => near(x, 0.2, 1e-6)); near(sum(s), 1);
});
test('giới hạn tỷ trọng được tôn trọng ở mọi cách chia', () => {
  const e = P.estimate(ret, S5, { ppy: 250, rf: 0.04 }), B = P.bounds(5, 0.05, 0.3);
  P.METHODS.forEach((m) => { const w = m.fn(e, B); near(sum(w), 1, 1e-6, m.id); w.forEach((x) => ok(x >= 0.05 - 1e-6 && x <= 0.3 + 1e-6, m.id + ' vượt giới hạn ' + x)); });
  eq(P.bounds(3, 0, 0.2).hi, 1 / 3, 'trần quá thấp thì nới');
});
test('đường biên đi lên: biến động tăng thì lợi suất tăng, không danh mục ngẫu nhiên nào vượt', () => {
  const e = P.estimate(ret, S5, { ppy: 250, rf: 0.03, mean: 'hist' }), B = P.bounds(5, 0, 1), f = P.frontier(e, B);
  ok(f.length > 12, 'số điểm ' + f.length);
  for (let i = 1; i < f.length; i++) ok(f[i].ret >= f[i - 1].ret - 1e-9 && f[i].vol >= f[i - 1].vol - 1e-9, 'không đơn điệu');
  const top = P.perf(e, P.maxReturn(e, B)); near(f[f.length - 1].ret, top.ret, 0.003);
  const best = P.perf(e, P.maxSharpe(e, B, f)).sharpe, mv = f[0].vol;
  P.cloud(e, B, 800).forEach((p) => { ok(p.sharpe <= best + 1e-6, 'Sharpe ngẫu nhiên vượt'); ok(p.vol >= mv - 1e-6, 'biến động thấp hơn đáy'); });
});
test('co hiệp phương sai: delta trong [0, 1], đường chéo giữ nguyên, đối xứng', () => {
  const s = P.shrinkCov(S5.map((x) => ret[x])); ok(s.delta >= 0 && s.delta <= 1, 'delta ' + s.delta);
  const c = P.covariance(S5.map((x) => ret[x])); near(s.S[2][2], c[2][2] * (T - 1) / T, 1e-12); near(s.S[0][3], s.S[3][0], 1e-15);
});
test('ước lượng lợi suất: co về trung bình làm bớt chênh lệch, CAPM theo beta', () => {
  const h = P.estimate(ret, S5, { ppy: 250, mean: 'hist' }).mu, s = P.estimate(ret, S5, { ppy: 250, mean: 'shrink' }).mu;
  const w = (v) => Math.max(...v) - Math.min(...v); ok(w(s) < w(h), 'chưa co');
  const c = P.estimate(ret, S5, { ppy: 250, mean: 'capm', bench: mk, rf: 0.04, erp: 0.07 }); near(c.beta[4], 1.3, 0.12); near(c.mu[4], 0.04 + c.beta[4] * 0.07);
});
test('HRP: tổng 100%, mã biến động mạnh nhận ít hơn', () => { const e = P.estimate(ret, S5, { ppy: 250 }); const w = P.hrp(e, P.bounds(5, 0, 1)); near(sum(w), 1, 1e-9); ok(w[0] > w[4], 'A phải nhiều hơn E'); });
test('walkForward chỉ dùng dữ liệu quá khứ: đổi tương lai không đổi phần trước', () => {
  const o = { look: 250, step: 60, ppy: 250, methods: ['minvar', 'equal'] };
  const a = P.walkForward(ret, S5, o), r2 = {}; S5.forEach((s) => { r2[s] = ret[s].map((x, i) => (i > 500 ? x * 3 : x)); });
  const b = P.walkForward(r2, S5, o);
  eq(a[0].r.length, T - 250); near(a[0].r[200], b[0].r[200], 1e-15); ok(a[0].stats.vol < a[1].stats.vol, 'biến động thấp nhất phải thấp hơn chia đều');
  eq(P.walkForward(ret, S5, { look: 690, step: 60 }), null);
});
test('Monte Carlo: lợi suất cố định cho kết quả đúng công thức, dải phân vị tăng dần', () => {
  const s = P.simulate(new Array(300).fill(Math.pow(1.12, 1 / 252) - 1), { start: 100, years: 2, ppy: 252, paths: 50 });
  near(s.q[50][24], 125.44, 1e-6); eq(s.pLoss, 0); eq(s.t.length, 25);
  const m = P.simulate(P.series(ret, S5, [0.2, 0.2, 0.2, 0.2, 0.2]), { start: 100, monthly: 5, years: 3, ppy: 250, paths: 400, target: 300 });
  ok(m.q[5][36] < m.q[50][36] && m.q[50][36] < m.q[95][36], 'phân vị'); eq(m.invested[36], 280); ok(m.pTarget >= 0 && m.pTarget <= 1 && m.dd <= 0, 'xác suất');
});
test('lots: tròn lô 100, không vượt vốn', () => {
  const l = P.lots([0.5, 0.3, 0.2], [27500, 98000, 12300], 100e6, 100);
  l.qty.forEach((q) => eq(q % 100, 0)); ok(l.cash >= 0, 'âm tiền'); near(sum(l.value) + l.cash, 100e6, 1e-6); eq(l.qty[0], 1800);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
