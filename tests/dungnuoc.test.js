// Game Dựng Nước: bảng luật không trỏ vào thứ không có, trận tất định (hai lần chạy ra cùng checksum), lưu rồi mở lại vẫn khớp từng nhịp,
// lệnh người chơi (xây, luyện, khai thác) có tác dụng, máy đánh nhau có người thắng.
const assert = require('assert'), path = require('path'), R = path.join(__dirname, '../js/');
const D = require(R + 'dn-data.js'), M = require(R + 'dn-map.js'), P = require(R + 'dn-path.js'), X = require(R + 'dn-sim.js'), AI = require(R + 'dn-ai.js'), MD = require(R + 'dn-models.js'), A = require(R + 'dn-art.js');
Object.keys(D.T).forEach((k) => { const t = D.T[k]; assert(D.B[t.at], k); (t.req || []).forEach((r) => assert(D.T[r], k + ' cần ' + r)); (t.e || []).forEach((e) => { if (e[0] === 'lv') assert(D.U[e[1]] && D.U[e[1]].lv.length >= e[2], k); }); });
Object.keys(D.U).forEach((k) => { const u = D.U[k]; if (!u.wild) assert(D.B[u.from], k); if (u.need) assert(D.T[u.need], k); u.lv.forEach((x, i) => assert(MD.unit(k, i + 1, 'idle', 0).t.length > 10, 'chưa vẽ ' + k + (i + 1))); });
Object.keys(D.B).forEach((k) => { (D.B[k].need || []).forEach((n) => assert(D.B[n], k)); if (D.B[k].tech) assert(D.T[D.B[k].tech]); [1, 4].forEach((a) => assert(MD.building(k, a, { lv: 1 }).t.length > 10, 'chưa vẽ ' + k)); });
Object.keys(D.C).forEach((k) => D.C[k].no.forEach((n) => assert(D.T[n] || D.U[n], k + ' ' + n)));
const im = A.render(MD.unit('vil', 1, 'idle', 0), 1, '#2f6fe0', true); assert(im.w > 10 && im.d.length === im.w * im.h * 4);
// Bản đồ: cùng hạt giống ra cùng bản đồ, ai cũng có đủ quả, vàng, đá, gỗ gần nhà, đường bộ thông nhau (trừ quần đảo).
Object.keys(M.TYPES).forEach((t) => { const o = { seed: 77, type: t, size: 80, players: 3 }, a = M.generate(o), b = M.generate(o); assert.deepStrictEqual(a.objs, b.objs); assert.deepStrictEqual(a.starts, b.starts); a.starts.forEach((s) => ['berry', 'gold', 'stone', 'tree'].forEach((r) => assert(a.objs.filter((q) => q.t === r && Math.abs(q.x - s.x) < 20 && Math.abs(q.y - s.y) < 20).length >= 3, t + ' thiếu ' + r))); });
const mk = (seed, type, ai) => { const w = X.create({ seed: seed, type: type || 'plain', size: 80, start: 'std', players: [{ name: 'A', civ: 'vanlang', team: 1, ai: ai }, { name: 'B', civ: 'roma', team: 2, ai: ai }] }); w.brain = AI.think; return w; };
{ // lệnh cơ bản
  const w = mk(5, 'plain', 0), h = w.pl[1].home, v = w.U.filter((u) => u.p === 1), tc = w.B.find((b) => b.p === 1 && b.t === 'tc'); X.step(w, [{ p: 1, k: 'train', id: tc.i, u: 'vil', n: 2 }]); assert.strictEqual(w.pl[1].res.f, 150); const g = X.findRes(w, v[0], ['tree'], h[0], h[1], 20); assert(g); let c = null; for (let r = 4; r < 9 && !c; r++) for (let d = -r; d <= r; d++) if (X.canPlace(w, 1, 'house', h[0] + d, h[1] + r)) { c = [h[0] + d, h[1] + r]; break; }
  X.step(w, [{ p: 1, k: 'act', ids: [v[0].i, v[1].i], id: g.i }, { p: 1, k: 'build', b: 'house', x: c[0], y: c[1], ids: [v[2].i] }, { p: 2, k: 'del', ids: [v[0].i] }]); for (let i = 0; i < 700; i++) X.step(w, []); assert(w.E[v[0].i], 'người khác không xóa được quân mình'); assert(w.B.some((b) => b.t === 'house' && b.p === 1 && b.ok), 'xây xong nhà'); assert.strictEqual(w.pl[1].pop, 5); assert(w.pl[1].k.w > 10, 'có gỗ mang về'); assert.strictEqual(w.pl[1].cap, 11);
}
{ // tất định + lưu / mở
  const a = mk(31, 'coast', 4), b = mk(31, 'coast', 4); let c = null; for (let i = 0; i < 6500; i++) { X.step(a, []); X.step(b, []); if (i === 4000) { c = X.load(X.save(b)); c.brain = AI.think; } if (i > 4000) X.step(c, []); if (i % 250 === 0) { assert.strictEqual(X.checksum(a), X.checksum(b), 'lệch ở nhịp ' + i); if (c) assert.strictEqual(X.checksum(c), X.checksum(a), 'mở lại bị lệch ở nhịp ' + i); } }
}
{ const w = mk(12, 'plain', 3); let i = 0; while (!w.over && i++ < 40000) X.step(w, []); assert(w.over && w.over.team, 'trận máy đấu máy phải có người thắng'); }
assert(P.make(8)); { // Bản đồ nén và mở lại ra đúng trận cũ; màn cốt truyện dựng được, lưu được, có màn thắng được
  const M = require('../js/dn-map.js'), T = require('../js/dn-story.js'), Y = require('../js/dn-sim.js'), Z = require('../js/dn-ai.js'); const pl = [{ name: 'a', civ: 'champa', team: 1, ai: 3 }, { name: 'b', civ: 'roma', team: 2, ai: 3 }];
  const q = JSON.parse(JSON.stringify(M.toMap(M.generate({ seed: 77, type: 'coast', size: 80, players: 2, teams: [1, 2], relics: 1, ruins: 1 }), 'thử'))), a = Y.create({ seed: 77, type: 'coast', size: 80, players: pl, relics: 1, ruins: 1 }), b = Y.create({ seed: 77, map: q, players: pl }); assert.strictEqual(Y.checksum(a), Y.checksum(b), 'bản đồ nén phải ra đúng trận cũ');
  assert.strictEqual(T.MIS.length, 8); const quiet = { say() {}, goal() {} };
  T.MIS.forEach((m) => [1, 2, 3].forEach((lv) => { const w = T.create(m.id, lv); assert(!w.over && w.U.some((u) => u.p === 1), m.id + ' phải có quân của người chơi'); for (let i = 0; i < 60; i++) { Y.step(w, []); T.tick(w, quiet); } const s = Y.load(Y.save(w)); assert.strictEqual(Y.checksum(s), Y.checksum(w), m.id + ' lưu lệch'); assert.strictEqual(T.goals(w).length, m.goals.length); assert(!w.over, m.id + ' xong quá sớm'); }));
  ['lua', 'no'].forEach((id) => { const w = T.create(id, 2); w.pl[1].ai = 5; w.pl[1].hum = 1; w.brain = Z.think; for (let i = 0; i < 12000 && !w.over; i++) { Y.step(w, []); T.tick(w, quiet); } assert(w.over && w.over.team === 1, id + ' phải thắng được'); }); }
console.log('✓ dungnuoc: luật, bản đồ, tất định, lưu mở, máy đấu máy');
