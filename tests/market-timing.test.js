// Kiểm thử nhịp thị trường (js/market-timing.js). Chạy: `node tests/market-timing.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/market-timing.js');
const M = VST.marketTiming;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
// [% thay đổi, khối lượng] → nến
function mk(list, p) { p = p || 1000; let t = 0; return list.map((x) => { const o = p; p *= 1 + x[0]; t += 86400; return { time: t, open: o, high: Math.max(o, p) * 1.001, low: Math.min(o, p) * 0.999, close: p, volume: x[1] }; }); }
const down = Array(10).fill([-0.01, 100]);
test('ngày bùng nổ theo đà cần từ ngày thứ 4, tăng ≥ 1,2% và khối lượng cao hơn', () => {
  const early = M.run(mk(down.concat([[0.005, 100], [0.02, 200], [0.001, 100]])));
  assert.strictEqual(early.days[11].state, 'corr'); // ngày 2: chưa đủ
  const ok = M.run(mk(down.concat([[0.005, 100], [0.002, 100], [0.001, 100], [0.015, 150]])));
  assert.ok(ok.days[13].ftd && ok.days[13].state === 'up' && ok.events[0].why.includes('ngày 4'));
  const weak = M.run(mk(down.concat([[0.005, 100], [0.002, 100], [0.001, 100], [0.015, 90]])));
  assert.strictEqual(weak.days[13].state, 'corr');
});
test('thủng đáy thì đếm lại nhịp hồi', () => {
  const r = M.run(mk(down.concat([[0.005, 100], [0.002, 100], [-0.03, 100], [0.004, 100], [0.015, 150]])));
  assert.strictEqual(r.days[14].state, 'corr');
  assert.strictEqual(r.days[14].rally, 2);
});
const base = down.concat([[0.005, 100], [0.002, 100], [0.001, 100], [0.015, 150]]);
test('5 ngày phân phối → chịu áp lực; hết hiệu lực sau 25 phiên', () => {
  const l = base.slice();
  for (let i = 0; i < 5; i++) l.push([0.004, 100], [-0.003, 120]);
  const r = M.run(mk(l)), e = r.days[r.days.length - 1];
  assert.deepStrictEqual([e.dist, e.state], [5, 'press']);
  const r2 = M.run(mk(l.concat(Array(26).fill([0.001, 90])))), z = r2.days[r2.days.length - 1];
  assert.strictEqual(z.dist, 0);
  assert.strictEqual(z.state, 'up');
});
test('chỉ số tăng 5% từ ngày phân phối thì ngày đó hết hiệu lực; giảm quá 10% từ đỉnh thì điều chỉnh', () => {
  const r = M.run(mk(base.concat([[-0.003, 200]], Array(8).fill([0.008, 100]))));
  assert.strictEqual(r.days[r.days.length - 1].dist, 0);
  const f = M.run(mk(base.concat(Array(30).fill([0.005, 100]), Array(8).fill([-0.015, 100]))));
  assert.strictEqual(f.days[f.days.length - 1].state, 'corr');
});
test('không dùng dữ liệu tương lai; thống kê có giá trị hợp lệ', () => {
  let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const b = mk(Array.from({ length: 700 }, () => [(rnd() + rnd() + rnd() - 1.5) * 0.02 + 0.0003, 100 + rnd() * 80]));
  const all = M.run(b), cut = M.run(b.slice(0, 400));
  for (let i = 0; i < 400; i++) assert.deepStrictEqual([all.days[i].state, all.days[i].dist, all.days[i].ftd], [cut.days[i].state, cut.days[i].dist, cut.days[i].ftd]);
  const st = M.stats(all);
  assert.strictEqual(st.up.n + st.press.n + st.corr.n, 650);
  assert.ok(st.timed.dd <= 0 && st.hold.dd <= 0 && Math.abs(st.hold.ret - (b[699].close / b[50].close - 1)) < 1e-9);
  assert.strictEqual(M.stats(M.run(b.slice(0, 90))), null);
});
console.log(n + ' kiểm thử đạt');
