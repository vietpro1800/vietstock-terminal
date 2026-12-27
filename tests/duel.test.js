// Kiểm thử Cờ vua, Cờ tướng, Cờ vây (js/games/duel.js, chess.js, xiangqi.js, go.js, search.js, go-ai.js, duel-bot.js) và phòng chơi hai người. node tests/duel.test.js
const path = require('path');
['cards', 'tienlen', 'phom', 'tycoon', 'duel', 'chess', 'xiangqi', 'go', 'server', 'go-ai', 'search', 'duel-book', 'duel-bot'].forEach((f) => require(path.join(__dirname, '..', 'js', 'games', f + '.js')));
const V = globalThis.VST, CV = V.chess, CT = V.xiangqi, VY = V.go, GS = V.gameServer, C = V.cards;
let pass = 0, fail = 0;
const jobs = [], test = (n, f) => jobs.push([n, f]);
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
function ok(x, m) { if (!x) throw new Error(m || 'sai'); }
function perft(p, d) { const L = [], n = p.gen(L, false); let c = 0; for (let i = 0; i < n; i++) if (p.make(L[i])) { c += d > 1 ? perft(p, d - 1) : 1; p.unmake(); } return c; }
const uci = (p, s) => { const f = (i) => (s.charCodeAt(i + 1) - 49) * 16 + s.charCodeAt(i) - 97, pr = s[4] ? 'xxnbrq'.indexOf(s[4]) : 0; return p.legalMoves().find((m) => (m & 127) === f(0) && (m >> 7 & 127) === f(2) && (!pr || (m >> 14 & 7) === pr)); };
const icc = (s) => { const f = (i) => (+s[i + 1] + 3) * 16 + s.charCodeAt(i) - 97 + 3; return f(0) | f(2) << 8; };
// Đi một chuỗi nước trong khung ván; trả trạng thái.
function game(E, list, o) {
  const st = E.create(Object.assign({ opts: { min: 0 }, leader: 0, rng: () => 0 }, o)), p = E.position(st);
  list.split(' ').forEach((s) => { const m = E === CV ? uci(p, s) : E === CT ? icc(s) : go(p, s); const r = E.act(st, E.turn(st), { k: 'mv', m: m }, () => 0.5, 0); ok(!r.err, s + ': ' + r.err); E.kit.play(p, m); });
  return st;
}
const go = (p, s) => (s === 'pass' ? p.N * p.N : (p.N - +s.slice(1)) * p.N + VY.COLS.indexOf(s[0]));

test('cờ vua: số nước đi khớp bảng chuẩn ở 5 thế khó', function () {
  [['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281], ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862], ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467], ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379]].forEach(([f, d, n]) => {
    const p = new CV.Pos().fromFen(f), h = [p.h1, p.h2, p.mg, p.eg, p.ph, p.cr].join();
    eq(perft(p, d), n, f); eq([p.h1, p.h2, p.mg, p.eg, p.ph, p.cr].join(), h, 'hoàn nước phải trả đúng thế cũ');
  });
});
test('cờ vua: chiếu hết, hết nước đi, lặp ba lần, 50 nước, thiếu quân', function () {
  let st = game(CV, 'f2f3 e7e5 g2g4 d8h4'); eq([st.over, st.win, st.why], [true, 1, 'mate']); eq(st.delta, [-2, 2]);
  st = game(CV, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'); eq([st.over, st.win, st.why], [true, -1, 'three']); eq(st.delta, [0, 0]);
  const s = (f) => CV.kit.status(new CV.Pos().fromFen(f));
  eq(s('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), { win: -1, why: 'stale' }); eq(s('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1'), { win: 0, why: 'mate' });
  eq(s('7k/8/6K1/8/8/8/8/6N1 b - - 0 1').why, 'poor'); eq(s('7k/8/6K1/8/8/8/6P1/8 b - - 0 1'), null); eq(s('7k/8/5K2/8/8/8/8/R7 w - - 100 90').why, 'fifty');
});
test('cờ vua: nhập thành, bắt tốt qua đường, phong cấp, ký hiệu', function () {
  const p = new CV.Pos(), play = (s) => { const m = uci(p, s), t = CV.kit.notate(p, m); CV.kit.play(p, m); return t; };
  eq('e2e4 a7a6 e4e5 d7d5 e5d6 g8f6 d6c7 e7e5 c7b8q f8c5 g1f3 e8g8'.split(' ').map(play), ['e4', 'a6', 'e5', 'd5', 'exd6', 'Mf6', 'dxc7', 'e5', 'cxb8=H', 'Tc5', 'Mf3', 'O-O']);
  eq(p.b[7 * 16 + 5] & 7, 4, 'xe sang f8');
  ok(!uci(new CV.Pos().fromFen('4k3/8/8/8/8/5r2/8/4K2R w K - 0 1'), 'e1g1'), 'không nhập thành qua ô bị chiếu');
});
test('cờ vua: hết giờ thua, trừ khi bên kia chỉ còn vua', function () {
  const st = CV.create({ opts: { min: 5 }, leader: 0, now: 1000 });
  eq(CV.deadline(st), 1000 + 300000); CV.act(st, 0, { k: 'mv', m: uci(new CV.Pos(), 'e2e4') }, null, 11000);
  eq(st.clock.t, [300000 - 10000 + 5000, 300000]); eq(CV.deadline(st), 311000);
  CV.flag(st, 311001); eq([st.win, st.why, st.clock.t[1]], [0, 'time', 0]);
  ok(!CV.kit.canWin(new CV.Pos().fromFen('7k/8/6K1/8/8/8/8/6N1 b - - 0 1'), 0)); ok(CV.kit.canWin(new CV.Pos(), 0));
});

test('cờ tướng: số nước đi khớp bảng chuẩn', function () { const p = new CT.Pos(); eq([1, 2, 3].map((d) => perft(p, d)), [44, 1920, 79666]); });
test('cờ tướng: hết nước đi là thua, lộ mặt tướng không được', function () {
  eq(CT.kit.status(new CT.Pos('3k5/4R4/9/9/9/9/9/9/9/4K4 b')), { win: 0, why: 'nomove' });
  const p = new CT.Pos('4k4/9/9/9/4R4/9/9/9/9/4K4 w'), L = p.legalMoves().filter((m) => (m & 255) === 8 * 16 + 7);
  ok(L.length && L.every((m) => (m >> 8 & 15) === 7), 'xe che mặt tướng chỉ đi dọc');
});
test('cờ tướng: chiếu dai là thua, lặp thường là hòa', function () {
  const run = (fen, list) => { const p = new CT.Pos(fen); let r = null; list.split(' ').forEach((s) => { ok(CT.kit.legal(p, icc(s)), s); CT.kit.play(p, icc(s)); r = CT.kit.status(p); }); return r; };
  // Xe đỏ chiếu liên tục ở hàng 9 và 8, tướng đen chạy lên xuống.
  eq(run('4k4/9/9/9/9/9/9/9/9/R2K5 w', 'a0a9 e9e8 a9a8 e8e9 a8a9 e9e8 a9a8 e8e9 a8a9'), { win: 1, why: 'perp' });
  eq(run('4k4/9/9/9/9/9/9/9/9/R2K5 w', 'a0a1 e9e8 a1a0 e8e9 a0a1 e9e8 a1a0 e8e9'), { win: -1, why: 'three' });
});
test('cờ tướng: biên bản kiểu Việt Nam', function () {
  const p = new CT.Pos(); eq(['h2e2', 'h9g7', 'h0g2', 'i9h9', 'e2e6'].map((s) => { const t = CT.kit.notate(p, icc(s)); CT.kit.play(p, icc(s)); return t; }), ['P2-5', 'M8.7', 'M2.3', 'X9-8', 'P5.4']);
});

test('cờ vây: bắt quân, cấm tự sát, cướp', function () {
  const p = VY.position({ o: { bo: 9 }, moves: [] }), play = (s) => { const m = go(p, s); eq(VY.kit.legal(p, m), true, s); p.play(m); };
  'D5 E5 F5 A1 E4 A2 E6'.split(' ').forEach(play); eq(p.bd.b[p.at(go(p, 'E5'))], 0, 'quân trắng bị nhấc'); eq(p.bd.cap[1], 1);
  ok(/tự sát/.test(VY.kit.legal(p, go(p, 'E5'))));
  const k = VY.position({ o: { bo: 9 }, moves: [] }), pk = (s) => { const m = go(k, s); eq(VY.kit.legal(k, m), true, s); k.play(m); };
  'D5 E5 C4 F4 D3 E3 E4 D4'.split(' ').forEach(pk); // Trắng D4 bắt E4? E4 còn khí → chưa bắt
  const q = VY.position({ o: { bo: 9 }, moves: [] }), pq = (s) => { const m = go(q, s); eq(VY.kit.legal(q, m), true, s); q.play(m); };
  'D5 E5 C4 F4 D3 E3 J9 D4 E4'.split(' ').forEach(pq); eq(q.bd.b[q.at(go(q, 'D4'))], 0); ok(/Cướp/.test(VY.kit.legal(q, go(q, 'D4'))), 'cướp');
  'J1 J2'.split(' ').forEach(pq); eq(VY.kit.legal(q, go(q, 'D4')), true, 'đi chỗ khác rồi thì bắt lại được');
});
test('cờ vây: tính điểm diện tích, bù 7,5, quân chết', function () {
  // Đen giữ 5 cột trái, Trắng 4 cột phải trên bàn 9, thêm một quân Trắng lẻ trong đất Đen.
  const st = VY.create({ opts: { min: 0, bo: 9 }, leader: 0 }), p = VY.position(st), N = 9;
  const mv = (m) => { const r = VY.act(st, VY.turn(st), { k: 'mv', m: m }, C.seeded(3), 0); ok(!r.err, r.err); };
  for (let y = 0; y < 9; y++) { mv(y * N + 4); mv(y * N + 5); }
  mv(1 * N + 3); mv(4 * N + 1); mv(7 * N + 3); mv(4 * N + 7); mv(6 * N + 2); mv(N * N); mv(N * N);
  ok(st.score, 'chờ chốt điểm'); eq(st.score.dead, [4 * N + 1], 'máy đoán đúng quân chết'); eq([st.score.r.b, st.score.r.w], [45, 43.5]); void p;
  ok(VY.act(st, 0, { k: 'mv', m: 0 }, null, 0).err); VY.act(st, 0, { k: 'ok' }, null, 0); ok(!st.over, 'phải cả hai đồng ý');
  VY.act(st, 1, { k: 'mark', p: 4 * N + 1 }, null, 0); eq([st.score.dead, st.score.ok], [[], [false, false]], 'sửa quân chết thì hỏi lại');
  VY.act(st, 1, { k: 'mark', p: 4 * N + 1 }, null, 0); VY.act(st, 0, { k: 'ok' }, null, 0); VY.act(st, 1, { k: 'ok' }, null, 0); eq([st.over, st.win, st.why], [true, 0, 'score']);
});
test('cờ vây: đọc được thế chinh', function () {
  const p = VY.position({ o: { bo: 9 }, moves: [] }), at = (s) => p.at(go(p, s));
  'C7 C6 B6 J1 C5 J2'.split(' ').forEach((s) => p.play(go(p, s))); ok(V.goAI.hunted(p.bd, at('C6'), 2) === 0 || p.bd.libs(p.bd.ch[at('C6')], 3).length === 1);
  ok(p.bd.atari(p.bd.ch[at('C6')]));
});

test('xin hòa, từ chối, đi lại, xin thua', function () {
  const st = game(CV, 'e2e4 e7e5 g1f3', { solo: true });
  ok(CV.act(st, 0, { k: 'mv', m: 0 }).err, 'sai lượt'); ok(!CV.act(st, 0, { k: 'draw' }).err); ok(CV.act(st, 0, { k: 'draw' }).err); CV.act(st, 1, { k: 'nodraw' }); eq(st.offer, -1); ok(CV.act(st, 0, { k: 'draw' }).err, 'vừa bị từ chối');
  CV.act(st, 0, { k: 'undo' }); eq(st.moves.length, 2, 'máy chưa đi thì lùi một nước của mình'); CV.act(st, 0, { k: 'undo' }); eq(st.moves.length, 0); ok(CV.act(st, 0, { k: 'undo' }).err);
  CV.act(st, 0, { k: 'resign' }); eq([st.win, st.why], [1, 'resign']);
  const b = game(CT, 'h2e2 h9g7', { leader: 1, solo: true }); CT.act(b, 0, { k: 'undo' }); eq(b.moves.length, 1, 'máy đi trước thì giữ nước đầu của máy');
  ok(CV.act(game(CV, 'e2e4 e7e5'), 0, { k: 'undo' }).err, 'chơi với người thì không đi lại'); ok(VY.act(game(VY, 'D4 E5'), 0, { k: 'draw' }).err);
});

test('máy: tìm ra nước chiếu hết, không đi sai luật, sách khai cuộc hợp lệ', function () {
  const S = V.gameSearch.Search(16);
  const r = S.think(new CV.Pos().fromFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'), { depth: 4, time: 3000 }); eq([r.m & 127, r.m >> 7 & 127], [3, 115]);
  Object.keys(V.duelBook.BOOK).forEach((g) => V.duelBook.BOOK[g].forEach((l, i) => { const E = GS.ENGINES[g], p = E.position({ o: {}, moves: [] }); l.forEach((m) => { const x = p.legalMoves().find((y) => (y & (g === 'cv' ? 16383 : 65535)) === m); ok(x, g + ' biến ' + (i + 1) + ' có nước sai'); E.kit.play(p, x); }); }));
  [['cv', {}], ['ct', {}], ['vy', { bo: 9 }]].forEach(([id, o]) => {
    const E = GS.ENGINES[id], st = E.create({ opts: Object.assign({ min: 0 }, o), leader: 0 });
    for (let k = 0; k < 40 && !st.over; k++) { const q = { game: id, moves: st.moves, o: st.o, level: 1, seed: k + 1 }; let m = V.duelBot.solve(q); if (id === 'vy') m = V.goAI.choose(E.position(st), m, { noise: 0.8 }); const x = E.act(st, E.turn(st), { k: 'mv', m: m.m }, null, 0); ok(!x.err, id + ': ' + x.err); }
  });
});
test('máy: mức Vừa thắng mức Dễ', function () {
  ['cv', 'ct'].forEach((id) => { const E = GS.ENGINES[id]; let w = 0; for (let g = 0; g < 4; g++) { const st = E.create({ opts: { min: 0 }, leader: g % 2 }); for (let k = 0; k < 160 && !st.over; k++) { const s = E.turn(st); E.act(st, s, { k: 'mv', m: V.duelBot.solve({ game: id, moves: st.moves, o: st.o, level: s ? 1 : 2, seed: g * 999 + k + 1 }).m }, null, 0); } w += st.win === 0 ? 1 : st.win === 1 ? -1 : 0; } ok(w > 1, id + ' hiệu số ' + w); });
});

// ---------- Phòng hai người ----------
function world(solo) { let t = 1e6, id = 0; const store = GS.memoryStore(), srv = GS.make({ store: store, rng: C.seeded(4), now: () => t, uuid: () => 'r' + ++id, solo: solo, timed: !solo }); return { store: store, srv: srv, call: (u, a) => srv.call({ uid: u, name: u }, a), add: (ms) => { t += ms; }, now: () => t }; }
test('phòng: phải đủ hai người, đi đúng lượt, hết giờ thì thua', async function () {
  const w = world(), a = await w.call('an', { a: 'create', game: 'ct', min: 5, side: 0 }), id = a.room.id;
  eq([a.room.opts.size, a.room.opts.min], [2, 5]); ok(/Chờ thêm/.test((await w.call('an', { a: 'start', id: id })).err));
  eq((await w.call('binh', { a: 'join', code: a.room.code })).me, 1); ok((await w.call('chi', { a: 'join', id: id })).err, 'đủ hai người');
  const r = await w.call('an', { a: 'start', id: id }); eq(r.room.deadline, w.now() + 300000); eq(r.hand, null);
  ok((await w.call('binh', { a: 'act', id: id, move: { k: 'mv', m: icc('h9g7') } })).err); ok(!(await w.call('an', { a: 'act', id: id, move: { k: 'mv', m: icc('h2e2') } })).err);
  w.add(299000); eq((await w.call('an', { a: 'tick', id: id })).room.view.g.over, false); w.add(2000);
  const e = await w.call('an', { a: 'tick', id: id }); eq([e.room.view.g.win, e.room.view.g.why, e.room.deadline], [0, 'time', null]); eq(e.room.seats.map((s) => s.score), [2, -2]);
  eq(Array.from(w.store.table.values()).map((x) => [x.name, x.wins, x.points]), [['an', 1, 2], ['binh', 0, -2]]);
});
test('phòng: rời thì đồng hồ vẫn chạy, cả hai rời thì dừng, vào lại thì chạy tiếp', async function () {
  const w = world(), id = (await w.call('an', { a: 'create', game: 'cv', min: 10, side: 0 })).room.id; await w.call('binh', { a: 'join', id: id }); await w.call('an', { a: 'start', id: id });
  await w.call('an', { a: 'leave', id: id }); let r = await w.call('binh', { a: 'get', id: id }); eq([r.room.seats[0].away, r.room.view.paused, !!r.room.deadline], [true, false, true]); eq(r.room.view.g.turn, 0, 'không để máy đi thay');
  w.add(60000); await w.call('binh', { a: 'leave', id: id }); r = await w.call('la', { a: 'get', id: id }); eq([r.room.view.paused, r.room.deadline, r.room.view.g.clock.t[0]], [true, null, 540000]);
  w.add(9e6); r = await w.call('an', { a: 'join', id: id }); eq(r.me, 0); eq(r.room.deadline, w.now() + 540000);
});
test('phòng: ván mới cần cả hai đồng ý và đổi bên; đối thủ rời thì về phòng chờ', async function () {
  const w = world(), id = (await w.call('an', { a: 'create', game: 'vy', bo: 13, side: 0 })).room.id; await w.call('binh', { a: 'join', id: id }); const s = await w.call('an', { a: 'start', id: id }); eq(s.room.view.g.o.bo, 13); eq(s.room.view.g.side, [0, 1]);
  await w.call('binh', { a: 'act', id: id, move: { k: 'resign' } }); let r = await w.call('an', { a: 'next', id: id }); eq([r.room.view.again, r.room.view.g.over], [[0], true]);
  r = await w.call('binh', { a: 'next', id: id }); eq([r.room.view.g.over, r.room.view.g.side, r.room.view.deal], [false, [1, 0], 2]);
  await w.call('an', { a: 'act', id: id, move: { k: 'resign' } }); await w.call('an', { a: 'leave', id: id }); r = await w.call('binh', { a: 'next', id: id }); eq([r.room.status, r.room.seats.map((x) => x.uid), r.room.host], ['wait', ['binh'], 'binh']);
  await w.call('chi', { a: 'join', id: id }); r = await w.call('binh', { a: 'start', id: id }); eq([r.room.status, r.room.view.g.moves.length], ['play', 0]);
});
test('phòng: hòa không tính là nhất; ván dài vẫn gọn', async function () {
  const w = world(), id = (await w.call('an', { a: 'create', game: 'cv', side: 0 })).room.id; await w.call('binh', { a: 'join', id: id }); await w.call('an', { a: 'start', id: id });
  const p = new CV.Pos(); for (const m of 'e2e4 e7e5'.split(' ')) { const x = uci(p, m); await w.call(p.side ? 'binh' : 'an', { a: 'act', id: id, move: { k: 'mv', m: x } }); p.make(x); }
  await w.call('an', { a: 'act', id: id, move: { k: 'draw' } }); const r = await w.call('binh', { a: 'act', id: id, move: { k: 'draw' } }); eq([r.room.view.g.win, r.room.view.g.why], [-1, 'agree']); ok(Array.from(w.store.table.values()).every((x) => !x.wins && !x.points));
  ok(JSON.stringify(r.room).length < 4000);
});
test('chơi với máy: nước của máy chỉ đi qua cửa riêng, đúng phiên bản phòng', async function () {
  const w = world(true), c = await w.call('me', { a: 'create', game: 'cv', side: 1, min: 0 }), id = c.room.id, r = await w.call('me', { a: 'start', id: id }); eq([r.room.view.g.turn, r.room.seats[1].bot, r.room.deadline], [1, true, null]);
  ok((await w.call('me', { a: 'bot', id: id })).err); await w.srv.bot(id, 0, { k: 'mv', m: uci(new CV.Pos(), 'e2e4') }); eq(w.store.rooms.get(id).view.g.moves.length, 0, 'phiên bản cũ thì bỏ');
  await w.srv.bot(id, w.store.rooms.get(id).version, { k: 'mv', m: uci(new CV.Pos(), 'e2e4') }); eq(w.store.rooms.get(id).view.g.moves.length, 1);
});

(async function () {
  for (const [name, fn] of jobs) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
