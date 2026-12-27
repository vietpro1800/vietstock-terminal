// Kiểm thử tiền lệ giá: node tests/precedent.test.js
'use strict';
const assert = require('assert');
require('../js/precedent.js');
const P = globalThis.VST.precedent;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-9 : e), a + ' ≠ ' + b);
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const mk = (cl, vol) => cl.map((c, i) => ({ time: 1e9 + i * 86400, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: vol ? vol[i] : 100 }));
const walk = (N, seed) => { const r = rng(seed); let p = 100; return Array.from({ length: N }, () => (p *= 1 + (r() - 0.495) * 0.04)); };

t('Đỉnh / đáy 1 năm chỉ tính các phiên trước; khớp cách tính thẳng', () => {
  const c = walk(600, 3), p = P.prep(mk(c));
  for (const i of [250, 300, 455, 599]) { near(p.hi[i], Math.max(...c.slice(i - 250, i))); near(p.lo[i], Math.min(...c.slice(i - 250, i))); }
  assert.strictEqual(p.hi[249], null);
});
t('Tìm sự kiện: giảm x% trong n phiên, mỗi đợt một lần', () => {
  const c = Array(300).fill(100); for (let i = 100; i < 300; i++) c[i] = 90; for (let i = 200; i < 300; i++) c[i] = 80;
  const p = P.prep(mk(c));
  assert.deepStrictEqual(P.find(p, [{ id: 'drop', args: { x: 8, n: 3 } }], 10), [100, 200]);
  assert.strictEqual(P.find(p, [{ id: 'drop', args: { x: 8, n: 3 } }], 1).length, 6);
  assert.deepStrictEqual(P.find(p, [], 1), []);
});
t('Không dùng dữ liệu tương lai: cắt chuỗi không đổi sự kiện đã có', () => {
  const c = walk(900, 11), v = c.map((x, i) => 100 + (i * 37 % 400)), full = P.prep(mk(c, v)), cut = P.prep(mk(c.slice(0, 700), v.slice(0, 700)));
  P.CONDITIONS.forEach((k) => {
    const a = P.find(full, [{ id: k.id }], 5).filter((i) => i < 700), b = P.find(cut, [{ id: k.id }], 5);
    assert.deepStrictEqual(a, b, k.id);
    assert.ok(k.label && k.text(P.cleanArgs(k, {})), k.id);
  });
});
t('Thống kê sau sự kiện: lợi suất, phiên cuối thiếu dữ liệu bị bỏ, mốc so sánh', () => {
  const c = Array.from({ length: 400 }, (_, i) => 100 * Math.pow(1.001, i)), p = P.prep(mk(c));
  const s = P.study(p, [100, 200, 395], {});
  const r5 = s.rows.find((r) => r.h === 5);
  assert.strictEqual(r5.ev.n, 2); near(r5.ev.mean, Math.pow(1.001, 5) - 1); near(r5.base.mean, r5.ev.mean, 1e-12); assert.strictEqual(r5.ev.win, 1);
  near(s.path.find((x) => x.k === 0).s.median, 0); assert.strictEqual(s.events[2].fwd[5], null); near(s.events[0].fwd[1], 0.001);
});
t('Điều kiện: tham số được kẹp, lựa chọn sai về mặc định', () => {
  const c = P.cond('maup'); assert.strictEqual(P.cleanArgs(c, { n: 33 }).n, 200); assert.strictEqual(P.cleanArgs(c, { n: 50 }).n, 50);
  assert.strictEqual(P.cleanArgs(P.cond('drop'), { x: 999, n: 2.6 }).x, 80); assert.strictEqual(P.cleanArgs(P.cond('drop'), { n: 2.6 }).n, 3); assert.strictEqual(P.cond('khong'), null);
});
t('Giai đoạn giống nhất: tìm đúng đoạn đã cấy vào quá khứ, diễn biến sau đó đúng', () => {
  const c = walk(1200, 5), len = 60;
  // Cấy đoạn hiện tại (60 phiên cuối) vào vị trí 400…459, khác mặt bằng giá.
  const f = c[400] / c[1140];
  for (let k = 0; k < len; k++) c[400 + k] = c[1140 + k] * f;
  const bars = mk(c), r = P.analog({ symbol: 'A', bars }, [{ symbol: 'A', bars }], { len, ahead: 30, k: 5 });
  assert.strictEqual(r.matches[0].to, Math.floor((1e9 + 459 * 86400) / 86400));
  near(r.matches[0].dist, 0, 1e-6); near(r.matches[0].next[30], c[489] / c[459] - 1, 1e-9);
  assert.strictEqual(r.now.length, len); near(r.now[len - 1], 0); assert.strictEqual(r.fan.length, 31);
  r.matches.forEach((m) => assert.ok(m.to <= Math.floor((1e9 + (1199 - 60) * 86400) / 86400)));
  for (let i = 0; i < r.matches.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(r.matches[i].to - r.matches[j].to) >= 30);
});
t('Kiểm chứng: chuỗi có chu kỳ thì đoán đúng gần hết, chuỗi ngẫu nhiên thì quanh 50%', () => {
  const s = Array.from({ length: 1500 }, (_, i) => 100 * Math.exp(0.2 * Math.sin(i / 25)));
  const a = P.validate(mk(s), { len: 60, ahead: 20, k: 5 });
  assert.ok(a.hit > 0.9 && a.corr > 0.9, JSON.stringify(a));
  const t0 = Date.now(), b = P.validate(mk(walk(5000, 21)), { len: 60, ahead: 20, k: 8 });
  assert.ok(b.n >= 40 && b.hit > 0.25 && b.hit < 0.75); assert.ok(Date.now() - t0 < 4000);
  assert.strictEqual(P.validate(mk(walk(300, 2)), { len: 60, ahead: 20 }), null);
});
t('Đo gộp cả thị trường: mọi tình huống có số, chỉ trả lời khi dùng tham số mặc định', () => {
  P.CONDITIONS.forEach((c) => { if (!c.state) assert.ok(P.market([{ id: c.id }]), c.id); });
  assert.strictEqual(P.market([{ id: 'low' }]).cls, 'down'); assert.strictEqual(P.market([{ id: 'high' }]).cls, 'up'); assert.strictEqual(P.market([{ id: 'rsilo' }]).cls, 'ref');
  assert.ok(/^2\.381 lần từ 2014: sau 20 phiên so mức chung −2,0% \(2014–2021\), −0,6% \(từ 2022\), hơn ở 2\/13 năm\.$/.test(P.market([{ id: 'low' }]).text));
  assert.strictEqual(P.market([{ id: 'drop', args: { x: 9, n: 3 } }]), null); assert.strictEqual(P.market([{ id: 'low' }, { id: 'below' }]), null); assert.strictEqual(P.market([{ id: 'above' }]), null);
});
t('Công thức tự viết: khớp tình huống có sẵn, mỗi đợt tính phiên đầu, không nằm trong bảng đo gộp', () => {
  globalThis.window = globalThis;
  ['indicators', 'backtest', 'formula'].forEach((f) => require('../js/' + f + '.js'));
  const b = mk(walk(900, 7)), p = P.prep(b); p.own = globalThis.VST.formula.compile('loc = close > ma(close, 50)', 'scan').run(b, {}).pass;
  assert.deepStrictEqual(P.find(p, [{ id: 'own' }], 1).filter((i) => i > 50), P.find(p, [{ id: 'maup', args: { n: 50 } }], 1).filter((i) => i > 50));
  assert.strictEqual(P.CONDITIONS.indexOf(P.OWN), -1); assert.strictEqual(P.market([{ id: 'own' }]), null);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
