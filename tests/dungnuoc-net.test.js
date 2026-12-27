// Dựng Nước chơi mạng: 2 tới 4 máy qua đường truyền giả (trễ, mất tin, rớt mạng), mọi máy phải ra cùng một trận.
const assert = require('assert'), path = require('path');
let T = 1e6; Date.now = () => T; const tm = []; global.setInterval = (f, ms) => { const q = { f, ms, at: T + ms }; tm.push(q); return q; }; global.clearInterval = (q) => { const i = tm.indexOf(q); if (i >= 0) tm.splice(i, 1); };
const R = (f) => require(path.join(__dirname, '..', 'js', f)); const Net = R('dn-net.js'), X = R('dn-sim.js');
const tick0 = () => new Promise((r) => setImmediate(r));
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
function hub(o) { const L = []; let q = []; return { L, o, n: 0, by: {}, bus() { const b = { on: null, dead: 0, close() { L.splice(L.indexOf(b), 1); }, send(m) { if (b.dead) return; const h = hubOf(b); h.n += L.length; h.by[m.k] = (h.by[m.k] || 0) + 1; const s = JSON.stringify(m); assert(s.length < 256000, 'tin quá 256 KB: ' + m.k); L.forEach((c) => { if (c !== b) q.push({ at: T + (o.lag || 60) + Math.floor(rnd() * (o.jit || 0)), c, s, k: m.k }); }); } }; L.push(b); b.h = this; return b; }, pump() { const now = q.filter((m) => m.at <= T); q = q.filter((m) => m.at > T); now.forEach((m) => { if (m.c.dead || L.indexOf(m.c) < 0 || (o.loss && rnd() < o.loss)) return; if (m.c.on) m.c.on(JSON.parse(m.s)); }); } }; }
const hubOf = (b) => b.h;
function peer(h, uid, name) { const b = h.bus(); const p = { b, ev: [], frozen: 0 }; p.n = new Net(b, { uid, name }, { on: (t, a) => p.ev.push([t, a]) }); p.iv = tm[tm.length - 1]; return p; }
async function run(h, ps, sec, f) { for (let i = 0; i < sec * 20; i++) { T += 50; h.pump(); for (const q of tm.slice()) if (q.at <= T && !ps.some((p) => p.iv === q && p.frozen)) { q.at = T + q.ms; q.f(); } if (f) f(i); ps.forEach((p) => { if (p.frozen || p.n.closed) return; let k = p.n.lag() > 30 ? 60 : 2; while (k-- > 0 && p.n.step()); }); await tick0(); } }
const OPT = { type: 'plain', size: 'S', start: 'high', age: 2, pop: 100, relics: 1, reveal: 0, speed: 1.5 };
// Mỗi người ra lệnh lung tung cho quân mình.
const act = (p) => { const n = p.n, w = n.w; if (!w || n.closed || p.frozen || rnd() > 0.15) return; const me = n.seat, us = w.U.filter((u) => u.p === me && !u.inn); if (!us.length) return; const u = us[Math.floor(rnd() * us.length)], tc = w.B.find((b) => b.p === me && b.t === 'tc'), a = rnd(); if (a < 0.3 && tc) n.cmd({ k: 'train', id: tc.i, u: 'vil', n: 1 }); else if (a < 0.6) n.cmd({ k: 'move', ids: [u.i], x: Math.floor(rnd() * w.N) * 1024, y: Math.floor(rnd() * w.N) * 1024 }); else { const e = w.E[Math.floor(rnd() * w.E.length)]; if (e && e.k === 'r') n.cmd({ k: 'act', id: e.i, ids: [u.i] }); else n.cmd({ k: 'build', b: 'house', x: Math.floor(u.x / 1024) + 2, y: Math.floor(u.y / 1024) + 2, ids: [u.i] }); } };
// So mọi máy ở cùng một lượt.
async function same(h, ps, label) { const L = ps.filter((p) => !p.frozen && !p.n.closed); await run(h, L, 3); const host = L.find((p) => p.n.host); assert(host, label + ': không có chủ nhịp'); assert.equal(L.filter((p) => p.n.host).length, 1, label + ': hai chủ nhịp'); const at = Math.min(...L.map((p) => p.n.top)); assert(at > 0, label + ': chưa chạy'); const hs = L.map((p) => p.n.hash[at]); assert(hs[0] !== undefined && hs.every((q) => q === hs[0]), label + ': lệch ở lượt ' + at + ' ' + hs); L.forEach((p) => assert(p.n.lag() < 30, label + ': còn chậm ' + p.n.lag())); }
(async () => {
  // 1. Ba người và một máy, mạng trễ bình thường
  let h = hub({ lag: 60, jit: 40 }), a = peer(h, 'A', 'An'), b = peer(h, 'B', 'Bình'), c = peer(h, 'C', 'Chi'), all = [a, b, c];
  a.n.create(Object.assign({}, OPT), 'vanlang'); b.n.join('roma'); c.n.join('champa'); await run(h, all, 3); assert.equal(a.n.room.seats.length, 3); assert.equal(b.n.room.seats.length, 3); a.n.addAI(3); b.n.setSeat(b.n.mySeat(), { civ: 'hylap', team: 1 }); await run(h, all, 1); assert.equal(a.n.room.seats[b.n.mySeat()].civ, 'hylap'); assert.equal(c.n.room.seats.length, 4);
  a.n.go(); await run(h, all, 3); assert(all.every((p) => p.n.w && p.n.phase === 'play'), 'cả ba phải vào trận'); assert.deepEqual(all.map((p) => p.n.seat).sort(), [1, 2, 3]);
  const n0 = h.n, t0 = T; await run(h, all, 60, () => all.forEach(act)); console.log('3 người: ' + Math.round((h.n - n0) * 1000 / (T - t0)) + ' tin/giây,', a.n.w.t, 'nhịp, chờ', b.n.stat.stall); await same(h, all, 'thường'); assert(a.n.w.pl[2].st && a.n.w.U.length > 12); assert.equal(b.n.stat.resync + a.n.stat.resync, 0);
  // 2. Bị lệch thì tự sửa
  b.n.w.pl[2].res.f += 5; await run(h, all, 25, () => all.forEach(act)); assert(a.n.stat.resync >= 1, 'phải phát hiện lệch'); await same(h, all, 'sau khi lệch');
  // 3. Tải lại trang: cùng tài khoản, máy khác
  b.frozen = 1; b.b.dead = 1; await run(h, all, 26, () => all.forEach(act)); assert(a.n.lost[a.n.room.seats.findIndex((s) => s.uid === 'B')], 'B mất kết nối'); assert(a.n.w.pl[2].ai > 0 || a.n.w.pl[2].dead, 'máy chơi hộ'); let b2 = peer(h, 'B', 'Bình'); b2.n.join('roma'); all = [a, c, b2]; await run(h, all, 12, () => all.forEach(act)); assert(b2.n.w, 'B vào lại'); assert.equal(b2.n.seat, 2); assert.equal(a.n.w.pl[2].ai, 0); await same(h, all, 'B vào lại');
  // 4. Chủ nhịp rớt, người khác thay, rồi chủ cũ mở lại máy
  a.frozen = 1; await run(h, all, 40, () => all.forEach(act)); await same(h, [b2, c], 'chủ nhịp rớt'); a.frozen = 0; await run(h, all, 15, () => all.forEach(act)); await same(h, all, 'chủ cũ quay lại'); assert(!a.n.host);
  // 5. Chủ nhịp thoát hẳn: tính là đầu hàng
  const hs = all.find((p) => p.n.host), seat = hs.n.seat; hs.n.close(); all = all.filter((p) => p !== hs); await run(h, all, 8); assert(all[0].n.w.pl[seat].dead, 'thoát là đầu hàng'); await same(h, all, 'chủ nhịp thoát'); all.forEach((p) => p.n.close());
  // 6. Mạng xấu: trễ 250 ms, mất 5% tin
  h = hub({ lag: 200, jit: 100, loss: 0.05 }); a = peer(h, 'A', 'An'); b = peer(h, 'B', 'Bình'); all = [a, b]; a.n.create(Object.assign({}, OPT, { type: 'coast' }), 'vanlang'); b.n.join('roma'); await run(h, all, 5); a.n.go(); await run(h, all, 60, () => all.forEach(act)); await same(h, all, 'mạng xấu'); console.log('mạng xấu: chờ', b.n.stat.stall, 'lần, sửa lệch', a.n.stat.resync); assert(a.n.w.t > 700); all.forEach((p) => p.n.close());
  // 7. Mã sai: báo không có phòng
  h = hub({}); a = peer(h, 'A', 'An'); a.n.join('roma'); await run(h, [a], 14); assert(a.ev.some((e) => e[0] === 'none'));
  console.log('dungnuoc-net: đạt'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
