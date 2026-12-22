// Kiểm thử chạy thử danh mục theo mẫu hình js/pattern-sim.js: node tests/pattern-sim.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
const P = require(path.join(__dirname, '..', 'js', 'patterns.js'));
const S = require(path.join(__dirname, '..', 'js', 'pattern-sim.js'));

let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function ok(v, msg) { if (!v) throw new Error(msg || 'điều kiện sai'); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈ ' + b + ', nhận ' + a); }

const DAY = 86400;
// 100 phiên giá đứng 10; sửa từng phiên bằng `patch`.
function flat(patch, n) {
  const b = [];
  for (let i = 0; i < (n || 100); i++) b.push(Object.assign({ time: 1700000000 + i * DAY, open: 10, high: 10.1, low: 9.9, close: 10, volume: 1e6 }, (patch || {})[i]));
  const d = P.columns(b);
  d.hasOhlc = true; d.atr = new Float64Array(b.length).fill(0.2);
  return d;
}
const item = (s, d, events) => ({ s: s, d: d, events: events, val: new Float64Array(d.n).fill(1e9) });
const ev = (i, o) => Object.assign({ id: 'vcp', i: i, dir: 1, shape: 80, vol: 80, trend: 80, stop: 9.5, target: 11 }, o);
const base = { capital: 1e8, unit: 1000, maxPos: 2, hold: 20, exit: 'plan', fee: 0.0015, tax: 0.001, slip: 0, settle: 2, lot: 100 };

test('mua mở cửa phiên sau, chạm mục tiêu thì bán, trừ đủ phí và thuế', function () {
  const d = flat({ 41: { open: 10.2, high: 10.4 }, 46: { open: 10.6, high: 11.3, low: 10.5, close: 11.2 } });
  const r = S.run([item('AAA', d, [ev(40)])], base);
  ok(r.trades.length === 1, 'số lệnh ' + r.trades.length);
  const t = r.trades[0];
  near(t.buy, 10.2, 1e-9); near(t.sell, Math.max(10.6, Math.max(11, 10.2 + 0.7)), 1e-9);
  ok(t.why === 'target');
  near(t.ret, (11 * (1 - 0.0025)) / (10.2 * 1.0015) - 1, 1e-9);
  near(r.metrics.end, 1e8 + t.pnl, 1e-3);
});

test('T+2: chạm cắt lỗ ngay hôm sau vẫn chưa bán được, phải chờ hàng về', function () {
  const d = flat({ 42: { low: 9.2, close: 9.3, open: 9.8 }, 43: { open: 9.1, high: 9.3, low: 9, close: 9.2 } });
  const t = S.run([item('AAA', d, [ev(40)])], base).trades[0];
  ok(t.held === 2 && t.why === 'stop', JSON.stringify(t));
  near(t.sell, 9.1, 1e-9, 'mở cửa thủng cắt lỗ thì bán giá mở cửa');
});

test('trong một phiên chạm cả hai mức thì tính là cắt lỗ', function () {
  const d = flat({ 44: { high: 12, low: 9 } });
  ok(S.run([item('AAA', d, [ev(40)])], base).trades[0].why === 'stop');
});

test('trần trắng bên bán không mua được; sàn trắng bên mua không bán được', function () {
  const up = flat({ 41: { open: 10.7, high: 10.7, low: 10.7, close: 10.7 } });
  ok(S.run([item('AAA', up, [ev(40)])], base).trades.length === 0);
  const dn = flat({ 43: { open: 9.3, high: 9.3, low: 9.3, close: 9.3 }, 44: { open: 8.8, high: 9, low: 8.7, close: 8.9 } });
  const t = S.run([item('AAA', dn, [ev(40)])], base).trades[0];
  ok(t.held === 3, 'bán ở phiên giữ ' + t.held); near(t.sell, 8.8, 1e-9);
});

test('hết chỗ thì ưu tiên điểm cao, tối đa maxPos mã, hết hạn giữ thì bán giá đóng cửa', function () {
  const mk = (s, sh) => item(s, flat(), [ev(40, { shape: sh })]);
  const r = S.run([mk('A1', 20), mk('B2', 90), mk('C3', 60)], base);
  ok(r.trades.map((t) => t.s).sort().join() === 'B2,C3', r.trades.map((t) => t.s).join());
  ok(r.trades.every((t) => t.why === 'time' && t.held === 20));
  ok(r.metrics.total < 0, 'giá đứng yên thì lỗ đúng bằng phí');
});

test('lọc theo xu hướng chỉ số, thanh khoản, danh sách mẫu, chiều báo giảm', function () {
  const x = [item('AAA', flat(), [ev(70)])];
  const t = Float64Array.from({ length: 100 }, (_, i) => 1700000000 + i * DAY);
  const ix = (k) => ({ t: t, c: Float64Array.from({ length: 100 }, (_, i) => 1000 + k * i) });
  ok(S.run(x, Object.assign({}, base, { trend: true, index: ix(1) })).trades.length === 1);
  ok(S.run(x, Object.assign({}, base, { trend: true, index: ix(-1) })).trades.length === 0);
  ok(S.run(x, Object.assign({}, base, { minValue: 1e10 })).trades.length === 0);
  ok(S.run(x, Object.assign({}, base, { ids: ['cupHandle'] })).trades.length === 0);
  ok(S.run([item('AAA', flat(), [ev(70, { dir: -1 })])], base).trades.length === 0);
  near(S.run(x, Object.assign({}, base, { index: ix(1) })).metrics.bench, 0.099, 1e-9);
});

test('tự chọn mẫu chỉ dùng kết quả đã biết trước ngày chọn', function () {
  const all = [];
  for (let j = 0; j < 40; j++) { all.push([j, 'tot', 0.03 + 0.01 * (j % 3)], [j, 'xau', -0.02 + 0.01 * (j % 2)], [60 + j, 'xau', 0.2 + 0.01 * (j % 3)]); }
  const a = S.pick(all, 45, null), b = S.pick(all, 99, null);
  ok(a.has('tot') && !a.has('xau'), Array.from(a).join());
  ok(b.has('xau'), 'sau này mẫu xấu thành tốt thì được chọn');
  ok(!S.pick(all, 5, null).size, 'quá ít dữ liệu thì chưa chọn mẫu nào');
});

test('chọn mã ngẫu nhiên: mẫu trúng mã tăng thì hơn mọi lượt ngẫu nhiên; lặp lại cho cùng kết quả', function () {
  const x = [];
  for (let k = 0; k < 30; k++) {
    const p = {};
    if (k < 2) for (let i = 41; i < 100; i++) { const c = 10 + (i - 40) * 0.1; p[i] = { open: c, high: c + 0.05, low: c - 0.05, close: c }; }
    x.push(item('M' + k, flat(p), k < 2 ? [ev(40)] : []));
  }
  const cfg = Object.assign({}, base, { exit: 'time' }), r = S.run(x, cfg);
  ok(r.metrics.total > 0.1, 'lãi ' + r.metrics.total);
  const a = S.luck(x, cfg, r.metrics.total, 20), b = S.luck(x, cfg, r.metrics.total, 20);
  ok(a.beat >= 0.9 && JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a.beat));
});

test('lợi nhuận tháng nhân lại bằng tổng', function () {
  const days = Array.from({ length: 100 }, (_, i) => 20000 + i), eq = days.map((_, i) => 100 * (1 + i / 200));
  near(S.monthly(days, eq, 100).reduce((a, m) => a * (1 + m.ret), 1), eq[99] / 100, 1e-9);
});

console.log(pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
