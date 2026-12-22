// Kiểm thử js/cw-study.js: node tests/cw-study.test.js
global.window = global;
require('../js/warrants.js'); require('../js/cw-study.js');
const C = VST.cwStudy, W = VST.warrants;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('✗ ' + name + '\n   ' + e.message); } }
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
function near(a, b, tol, m) { if (!(Math.abs(a - b) <= tol)) throw new Error((m || '') + ' nhận ' + a + ', cần ' + b); }
const T0 = Date.UTC(2026, 0, 5) / 1000, DAY = 86400;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
function under(n, vol) { let c = 20; const o = []; for (let i = 0; i < n; i++) { const p = c; c *= Math.exp(vol / Math.sqrt(252) * gauss()); o.push({ time: T0 + i * DAY, open: p, high: Math.max(p, c), low: Math.min(p, c), close: c, volume: 1e6 }); } return o; }
const term = (sym, u, k, days) => ({ sym: sym, under: u, strike: k, ratio: 2, type: 'C', maturity: new Date((T0 + days * DAY) * 1000).toISOString().slice(0, 10) });
// Giá chứng quyền sinh từ Black-Scholes (biến động 40%), làm tròn 10 đồng
function cw(t, ub, from) { const px = (S, d) => Math.max(10, Math.round(W.bs({ S: S * 1000, K: t.strike, T: Math.max(1, d) / 365, r: 0.045, sigma: 0.4 }).price / t.ratio / 10) * 10) / 1000; const m = Date.parse(t.maturity) / 1000;
  return ub.slice(from).map((b) => ({ time: b.time, open: px(b.open, (m - b.time) / DAY), close: px(b.close, (m - b.time) / DAY), high: 0, low: 0, volume: 200000 })); }
const N = 220, data = { terms: [], bars: {}, under: {} };
['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].forEach(function (u, k) { data.under[u] = under(N, 0.3); [17000, 20000, 23000, 26000].forEach(function (s, j) { const t = term('C' + u + '26' + k + j, u, s, 300 + j * 40); data.terms.push(t); data.bars[t.sym] = cw(t, data.under[u], 30); }); });
const set = C.build(data, { rate: 0.045 });

test('có quan sát cho mọi mã, mỗi yếu tố thuộc đúng nhóm đã khai báo', function () {
  ok(set.rows.length > 2500, String(set.rows.length)); ok(set.count === 20);
  C.FACTORS.forEach((f) => set.rows.forEach((x) => ok(x.g[f.id] == null || f.groups.some((g) => g[0] === x.g[f.id]), f.id + ' ' + x.g[f.id])));
});
test('đặc điểm không dùng dữ liệu tương lai: cắt chuỗi thì quan sát cũ giữ nguyên', function () {
  const cut = { terms: data.terms, bars: {}, under: {} };
  Object.keys(data.bars).forEach((k) => { cut.bars[k] = data.bars[k].slice(0, 120); }); Object.keys(data.under).forEach((k) => { cut.under[k] = data.under[k].slice(0, 150); });
  const a = C.build(cut, { rate: 0.045 }), key = (x) => x.sym + x.day, m = {}; set.rows.forEach((x) => { m[key(x)] = x; });
  a.rows.forEach((x) => { const y = m[key(x)]; ok(y, 'thiếu ' + key(x)); ok(JSON.stringify(x.g) === JSON.stringify(y.g) && x.iv === y.iv, key(x)); });
});
test('lãi lỗ: mua mở cửa phiên sau + 10 đồng, bán đóng cửa sau N phiên, trừ phí và thuế', function () {
  const r = C.returns(set, { hold: 5, fee: 0.0015, tax: 0.001 }), i = set.rows.findIndex((x) => x.i === 40), x = set.rows[i], b = data.bars[x.sym];
  near(r[i], b[45].close * 1000 * 0.9975 / ((b[41].open * 1000 + 10) * 1.0015) - 1, 1e-12);
  const last = set.rows.findIndex((y) => y.last); ok(r[last] === null, 'phiên cuối chưa có kết quả');
});
test('cắt lỗ thoát ở phiên đầu tiên lỗ quá mức, sớm nhất T+2', function () {
  const b = [1, 1, 0.5, 0.45, 0.9, 1, 1.5].map((c, i) => ({ time: i * DAY, open: 1, close: c, volume: 1 }));
  const s = { rows: [{ sym: 'X', i: 0, avgValue: 1e9 }], bars: { X: b } };
  near(C.returns(s, { hold: 5 })[0], 1000 / 1010 - 1, 1e-12); near(C.returns(s, { hold: 5, stop: 0.3 })[0], 450 / 1010 - 1, 1e-12);
});
test('giá ngẫu nhiên đúng mô hình: không yếu tố nào được coi là lợi thế khi mua gần như công bằng', function () {
  const r = C.returns(set, { hold: 5, fee: 0.0015, tax: 0.001 }), t = C.table(set, r, 5), n = t.reduce((a, f) => a + f.rows.filter((g) => g.v.id === 'edge').length, 0);
  ok(n <= 2, n + ' nhóm bị gọi là có lợi thế'); const all = C.test(set, r, {}, 5); near(all.excess, 0, 1e-12); ok(all.n > 2000);
});
test('kết luận theo luật, phân bố đủ số lần, danh sách hôm nay chỉ có phiên cuối', function () {
  ok(C.verdict({ n: 20, days: 5 }, 5).id === 'few'); ok(C.verdict({ n: 500, days: 90, avg: -0.01 }, 5).id === 'none');
  ok(C.verdict({ n: 500, days: 90, avg: 0.05, excess: 0.02, t: 2.5, half: [0.01, 0.02] }, 5).id === 'edge'); ok(C.verdict({ n: 500, days: 90, avg: 0.05, excess: 0.02, t: 1, half: [0.01, 0.02] }, 5).id === 'weak');
  const h = C.hist([-0.95, -0.6, -0.05, 0, 0.05, 0.69, 0.7, 3]); ok(h.reduce((a, x) => a + x.n, 0) === 8); ok(h[0].n === 1 && h[1].n === 1 && h[13].n === 3, JSON.stringify(h.map((x) => x.n)));
  const now = C.today(set, { days: 'mid' }, 0); ok(now.length > 0 && now.every((x) => x.day === set.session && x.g.days === 'mid'));
});
test('tự tìm bộ điều kiện: phần đo lại nằm sau phần chọn và cách ít nhất thời gian giữ', function () {
  const r = C.returns(set, { hold: 5, fee: 0.0015, tax: 0.001 }), s = C.search(set, r, 5, 10);
  ok(s.from > s.cut + 5, s.from + ' ' + s.cut); ok(s.list.length === 10 && s.tried > 200); ok(s.list.every((x, i) => !i || s.list[i - 1].a.t >= x.a.t));
  const t = C.test(set, r, s.list[0].filter, 5); ok(t.n >= s.list[0].a.n + s.list[0].b.n); ok(t.under != null && Math.abs(t.under) < 0.1);
});
console.log(pass + ' đạt, ' + fail + ' lỗi'); process.exit(fail ? 1 : 0);
