// Kiểm thử js/live-study.js (đo báo trong phiên trên nến 15 phút). Chạy: node tests/live-study.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'exchanges', 'universe', 'indicators', 'backtest', 'daily', 'edge', 'formula', 'quant', 'my-strategies', 'live-study'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const L = VST.liveStudy, VN = 7 * 3600, DAY = 86400; let seed = 5; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const T0 = Math.floor(1780000000 / DAY) * DAY, MIN = [540, 555, 570, 585, 600, 615, 630, 645, 660, 675, 780, 795, 810, 825, 840, 855, 870, 885];
// Mỗi phiên 18 nến 15 phút, nến ngày gộp từ đó; giá 15 phút chưa điều chỉnh (gấp đôi nến ngày). shape(d) → đường giá trong ngày.
function make(n, n15, shape) {
  const D = [], M = []; let p = 20;
  for (let i = 0; i < n; i++) {
    const t = T0 + i * DAY, path = shape(i, p), c = path.map((x) => x[0]), v = path.map((x) => x[1]);
    D.push({ time: t, open: p, high: Math.max(p, ...c), low: Math.min(p, ...c), close: c[17], volume: v.reduce((a, b) => a + b, 0) });
    if (i >= n - n15) c.forEach((x, k) => M.push({ time: t - VN + MIN[k] * 60, open: 2 * (k ? c[k - 1] : p), high: 2 * Math.max(x, k ? c[k - 1] : p), low: 2 * Math.min(x, k ? c[k - 1] : p), close: 2 * x, volume: v[k] }));
    p = c[17];
  }
  return { D: D, M: M };
}
const walk = (i, p) => { let q = p; return MIN.map(() => { q *= 1 + (rnd() - 0.5) * 0.006; return [q, 1e5 * (0.6 + rnd())]; }); };
const a = make(200, 60, walk), ss = L.sessions(a.M, a.D), d0 = Math.floor((a.D[199].time + VN) / DAY), s0 = ss[d0];
assert.strictEqual(Object.keys(ss).length, 60); assert.ok(Math.abs(s0[17].close - a.D[199].close) < 1e-9 && Math.abs(s0[17].high - a.D[199].high) < 1e-9 && Math.abs(s0[17].vol - a.D[199].volume) < 1, 'số cả phiên khớp nến ngày');
assert.strictEqual(L.upTo(s0, 630).m, 630); assert.strictEqual(L.upTo(s0, 550), null); assert.strictEqual(L.upTo(s0, 700).m, 690);

(async function () {
  const cfg = (code) => ({ mode: 'formula', code: code, universe: 'all', capital: 1e8, minValue: 0 }), syms = VST.universe.all.filter((s) => VST.universe.info[s].exchange === 'hose').slice(0, 25);
  const world = (shape) => { const bars = {}, m = {}; syms.forEach((s) => { const x = make(200, 60, shape); bars[s] = x.D; m[s] = x.M; }); return { mk: { data: { symbols: syms, bars: bars }, index: null }, m: m }; };
  // Bước ngẫu nhiên: mua sớm không hơn đợi; càng cuối ngày càng nhiều mã giữ được tín hiệu; không báo lại mã đã báo phiên trước.
  const w = world(walk), r = await L.study(cfg('mua = close > ma(close, 20)\nban = close < ma(close, 20)'), w.mk, w.m);
  assert.strictEqual(r.sessions, 60); assert.ok(r.marks[0].hold < r.marks[4].hold && r.marks[4].hold > 0.8, JSON.stringify(r.marks.map((x) => x.hold))); assert.ok(Math.abs(r.marks[1].t) < 3); assert.strictEqual(L.verdict(r).cls, 'ref');
  assert.ok(r.marks.every((x) => x.half[0].n + x.half[1].n === x.n && x.kept > x.lost));
  // Không nhìn trước: sửa phần sau 10:30 thì số lần báo lúc 9:45 và 10:30 không đổi khi điều kiện chỉ dùng giá tới lúc đó (so với giá đóng cửa hôm trước).
  const code = 'mua = close > close[1] * 1.004\nban = close < 0', r1 = await L.study(cfg(code), w.mk, w.m);
  const w2 = { mk: { data: { symbols: syms, bars: {} }, index: null }, m: {} }; syms.forEach((s) => { w2.m[s] = w.m[s]; w2.mk.data.bars[s] = w.mk.data.bars[s]; });
  let cnt = 0; syms.forEach((s) => { const D = w.mk.data.bars[s], z = L.sessions(w.m[s], D); for (let i = 26; i < D.length; i++) { const l = z[Math.floor((D[i].time + VN) / DAY)]; if (l && L.upTo(l, 630).close > D[i - 1].close * 1.004 && !(D[i - 1].close > D[i - 2].close * 1.004)) cnt++; } });
  assert.strictEqual(r1.marks[1].n, cnt);
  // Có quán tính thật (tăng tới 10:30 thì tăng tiếp): phải nhận ra. Đảo chiều thật: phải khuyên đợi.
  const drift = (g) => (i, p) => { let q = p; const up = rnd() < 0.3; return MIN.map((m, k) => { q *= 1 + (rnd() - 0.5) * 0.004 + (up ? (k < 6 ? 0.003 : g) : -0.0003); return [q, 1e5]; }); };
  const u = world(drift(0.0015)), ru = await L.study(cfg(code), u.mk, u.m); assert.strictEqual(L.verdict(ru).cls, 'up', JSON.stringify(ru.marks[1]));
  const v = world(drift(-0.0015)), rv = await L.study(cfg(code), v.mk, v.m); assert.strictEqual(L.verdict(rv).cls, 'down');
  assert.strictEqual(L.verdict({ marks: [{}, { n: 5, days: 3 }] }).cls, 'dim'); assert.ok(L.html(ru).indexOf('10:30') > 0);
  assert.strictEqual(L.basket(cfg(code), w.mk).length, 25);
  console.log('đạt');
})().catch((e) => { console.error(e); process.exit(1); });
