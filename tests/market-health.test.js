// Kiểm thử Nhiệt kế thị trường (js/market-health.js). Chạy: `node tests/market-health.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['breadth-adv', 'market-timing', 'market-health'].forEach((f) => require('../js/' + f + '.js'));
const H = VST.marketHealth;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
let seed = 3; const r = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const D = 330, dates = Array.from({ length: D }, (_, i) => new Date(Date.UTC(2025, 9, 1) + i * 86400000).toISOString().slice(0, 10));
function world(drift, len) {
  seed = 3;
  const m = dates.map(() => (r() - 0.5) * 0.02 + drift), syms = {};
  for (let k = 0; k < 150; k++) { let p = 20; syms['S' + k] = { ex: k % 3 ? 'hose' : 'hnx', c: m.map((x) => (p *= 1 + x + (r() - 0.5) * 0.02)) }; }
  let c = 1000;
  const index = m.map((x, i) => { const o = c; c *= 1 + x; return { time: Date.parse(dates[i]) / 1000, open: o, high: Math.max(o, c), low: Math.min(o, c), close: c, volume: 1e8 * (1 + r()) }; });
  const e = len || D, cut = {}; Object.keys(syms).forEach((s) => { cut[s] = { ex: syms[s].ex, c: syms[s].c.slice(0, e) }; });
  return { index: index.slice(0, e), series: VST.breadthAdv.series(VST.breadthAdv.counts({ dates: dates.slice(0, e), syms: cut }), 'all', { hl: 250 }), timing: VST.marketTiming.run(index.slice(0, e)) };
}
test('thị trường tăng đều điểm cao, giảm đều điểm thấp; điểm trong 0–100', () => {
  const up = H.build(world(0.004)), dn = H.build(world(-0.004));
  assert.ok(up.last.score >= 70 && up.zone.id === 'hot', String(up.last.score));
  assert.ok(dn.last.score < 30 && dn.zone.id === 'cold', String(dn.last.score));
  up.days.concat(dn.days).forEach((d) => { assert.ok(d.score >= 0 && d.score <= 100); Object.values(d.parts).forEach((v) => assert.ok(v >= 0 && v <= 100)); });
});
test('không dùng số liệu tương lai', () => {
  const a = H.build(world(0.0005)), b = H.build(world(0.0005, 280)), z = b.last;
  assert.strictEqual(a.days.find((d) => d.date === z.date).score, z.score);
});
test('thiếu nhịp thị trường vẫn tính, mô tả đủ 5 phần; thiếu chỉ số trả null', () => {
  const w = world(0.001); w.timing = null;
  const x = H.build(w);
  assert.ok(x.last.parts.timing == null && x.last.score > 0);
  H.PARTS.forEach((p) => assert.ok(!/undefined|NaN|null/.test(H.describe(p[0], H.build(world(0.001)).last))));
  assert.strictEqual(H.build({ index: [], series: w.series }), null);
});
test('ngưỡng vùng', () => assert.deepStrictEqual([100, 70, 69, 50, 49, 30, 29, 0].map((v) => H.zone(v).id), ['hot', 'hot', 'warm', 'warm', 'cool', 'cool', 'cold', 'cold']));
console.log(n + ' kiểm thử đạt');
