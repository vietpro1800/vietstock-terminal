// Kiểm thử độ rộng nâng cao (js/breadth-adv.js). Chạy: `node tests/breadth-adv.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/breadth-adv.js');
const B = VST.breadthAdv;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
function rng(s) { return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function mk(D, S, seed) {
  const r = rng(seed), dates = [], syms = {};
  for (let i = 0; i < D; i++) dates.push(new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10));
  for (let s = 0; s < S; s++) {
    let p = 10 + r() * 50; const c = [];
    for (let i = 0; i < D; i++) { p = Math.max(1, Math.round(p * (1 + (r() - 0.5) * 0.05) * 100) / 100); c.push(r() < 0.05 ? null : p); }
    syms['S' + s] = { ex: ['hose', 'hnx', 'upcom'][s % 3], c: c };
  }
  return { dates: dates, syms: syms };
}
const st = mk(300, 60, 7);
const cnt = B.counts(st);

test('đếm tăng / giảm / đỉnh / đáy / MA khớp cách tính thẳng', () => {
  [30, 120, 260, 299].forEach((i) => {
    let a = 0, d = 0, f = 0, up = 0, nn = 0, hi = 0, lo = 0, hi20 = 0;
    Object.values(st.syms).forEach((o) => {
      const cc = []; let last = 0;
      for (let j = 0; j <= i; j++) { if (o.c[j] > 0) last = o.c[j]; if (last) cc.push(last); }
      const t = o.c[i] > 0, prev = cc[cc.length - 2];
      if (t && prev) { if (last > prev) a++; else if (last < prev) d++; else f++; }
      if (cc.length >= 50) { nn++; if (last > cc.slice(-50).reduce((x, y) => x + y, 0) / 50 * (1 + 1e-9)) up++; }
      const w = cc.slice(-250, -1), w20 = cc.slice(-20, -1);
      if (t && cc.length >= 250 && last > Math.max(...w)) hi++;
      if (t && cc.length >= 250 && last < Math.min(...w)) lo++;
      if (t && cc.length >= 20 && last > Math.max(...w20)) hi20++;
    });
    const g = cnt.by.all;
    assert.deepStrictEqual([g.adv[i], g.dec[i], g.flat[i], g.up[50][i], g.n[50][i], g.hi[250][i], g.lo[250][i], g.hi[20][i]], [a, d, f, up, nn, hi, lo, hi20]);
  });
});
test('tổng 3 sàn = HOSE + HNX + UPCoM', () => {
  for (let i = 0; i < 300; i++) assert.strictEqual(cnt.by.all.adv[i], cnt.by.hose.adv[i] + cnt.by.hnx.adv[i] + cnt.by.upcom.adv[i]);
});
test('McClellan = EMA19 − EMA39, chỉ số tổng cộng dồn, 38 phiên đầu trống', () => {
  const s = B.series(cnt, 'all', { hl: 250 });
  let e1 = null, e2 = null, sum = 0, seen = 0;
  for (let i = 0; i < 300; i++) {
    const a = s.adv[i], d = s.dec[i];
    if (a + d) { seen++; const x = (a - d) / (a + d) * 1000; e1 = e1 == null ? x : e1 * 0.9 + x * 0.1; e2 = e2 == null ? x : e2 * 0.95 + x * 0.05; }
    if (seen < 39) { assert.strictEqual(s.mcc[i], null); continue; }
    sum += e1 - e2;
    assert.ok(Math.abs(s.mcc[i] - (e1 - e2)) < 1e-6 && Math.abs(s.sum[i] - sum) < 1e-6);
  }
  assert.strictEqual(s.hi[200], null); // chưa đủ 250 phiên
  assert.ok(s.hi[299] != null);
});
test('không dùng dữ liệu tương lai', () => {
  const cut = { dates: st.dates.slice(0, 270), syms: {} };
  Object.keys(st.syms).forEach((k) => { cut.syms[k] = { ex: st.syms[k].ex, c: st.syms[k].c.slice(0, 270) }; });
  const a = B.series(cnt, 'hose', {}), b = B.series(B.counts(cut), 'hose', {});
  ['ad', 'mcc', 'sum', 'thrust', 'hi', 'lo'].forEach((k) => assert.deepStrictEqual(a[k].slice(0, 270), b[k]));
});
test('phiên đang diễn ra: thêm cột, không sửa bảng gốc', () => {
  const l = B.withLive(st, '2026-06-01', (s) => (s === 'S0' ? 99 : null));
  assert.strictEqual(l.dates.length, 301); assert.strictEqual(l.syms.S0.c[300], 99); assert.strictEqual(l.syms.S1.c[300], null);
  assert.strictEqual(st.dates.length, 300);
  assert.strictEqual(B.withLive(st, '2026-06-01', () => null), st);
});
test('Zweig thrust và phân kỳ', () => {
  assert.deepStrictEqual(B.thrusts([50, 39, 45, 55, 62, 63]), [4]);
  assert.deepStrictEqual(B.thrusts([39].concat(new Array(12).fill(50), [62])), []);
  const ix = [], ad = [];
  for (let i = 0; i < 80; i++) { ix.push(1000 + i); ad.push(i < 50 ? i : 100 - i); }
  assert.strictEqual(B.divergence(ix, ad, 60), 'neg');
  assert.strictEqual(B.divergence(ix, ix, 60), null);
  assert.strictEqual(B.divergence(ix.map((x) => -x), ad.map((x) => -x), 60), 'pos');
});
test('nhận xét có câu chữ, không có "undefined"/"NaN"', () => {
  const s = B.series(cnt, 'all', { hl: 20 });
  const r = B.reading(s, st.dates.map((d, i) => 1000 + i), 'VN-Index');
  assert.ok(r.length >= 3); r.forEach((x) => assert.ok(!/undefined|NaN/.test(x.text)));
  assert.deepStrictEqual(B.reading(B.series(B.counts({ dates: [], syms: {} }), 'all', {}), null, ''), []);
});
console.log(n + ' kiểm thử đạt');
