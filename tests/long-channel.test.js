// Kiểm thử js/long-channel.js: node tests/long-channel.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'long-channel.js'));
const L = globalThis.VST.longChannel;
let pass = 0, fail = 0;
function test(n, f) { try { f(); pass++; } catch (e) { fail++; console.error('✗ ' + n + ': ' + e.message); } }
const near = (a, b, e) => { if (!(Math.abs(a - b) <= e)) throw new Error(a + ' ≠ ' + b); };
const ok = (c, m) => { if (!c) throw new Error(m || 'sai'); };
const T0 = Date.UTC(2010, 0, 4) / 1000, N = 5000;
const mk = (f) => Array.from({ length: N }, (_, i) => ({ time: T0 + i * 86400, close: f(i) }));
const wave = (i) => Math.cos(i / 1250 * 2 * Math.PI) * 0.3; // đủ 4 chu kỳ nên không làm nghiêng đường xu hướng
test('weekly: mỗi tuần một điểm, giá cuối tuần', () => { const w = L.weekly(mk((i) => i + 1)); ok(w.length === Math.ceil(N / 7)); ok(w[0][1] === 7); });
test('exp: tìm lại mức tăng 12% mỗi năm', () => {
  const f = L.fit(L.weekly(mk((i) => 100 * Math.pow(1.12, i / 365.25) * Math.exp(wave(i)))), 'exp');
  near(f.growth, 0.12, 0.01); ok(f.bands[0] < f.bands[2] && f.bands[2] < f.bands[4]); ok(f.r2 > 0.8);
});
test('power: khớp luật lũy thừa', () => { const f = L.fit(L.weekly(mk((i) => 1e-12 * Math.pow(366 + i, 5))), 'power'); near(f.b, 5, 0.05); near(f.dev, 0, 0.02); });
test('past: giá dao động quanh xu hướng thì rẻ về sau lãi hơn đắt', () => {
  const p = L.past(L.weekly(mk((i) => 100 * Math.pow(1.1, i / 365.25) * Math.exp(wave(i)))), 'exp', 52, 4);
  const lo = p.zones[0].n ? p.zones[0] : p.zones[1], hi = p.zones[4].n ? p.zones[4] : p.zones[3];
  ok(lo.mean > hi.mean, lo.mean + ' ' + hi.mean);
});
test('past: không dùng dữ liệu tương lai', () => {
  const b = mk((i) => 100 * Math.exp(wave(i) + i * 0.0003)), a = L.past(L.weekly(b), 'exp', 52, 4).points, c = L.past(L.weekly(b.slice(0, 3500)), 'exp', 52, 4).points;
  for (let i = 0; i < c.length; i++) near(a[i].p, c[i].p, 1e-12);
});
test('chuỗi ngắn trả null', () => ok(L.fit(L.weekly(mk((i) => i + 1).slice(0, 300)), 'exp') === null));
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
