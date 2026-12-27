// Kiểm thử 3 game (js/games/*.js): luật Tiến lên, Phỏm, Cờ tỷ phú; phòng chơi, giấu bài, sai lượt, hết giờ, vào lại. node tests/games.test.js
const path = require('path');
['cards', 'tienlen', 'phom', 'tycoon', 'estate', 'server'].forEach((f) => require(path.join(__dirname, '..', 'js', 'games', f + '.js')));
const V = globalThis.VST, C = V.cards, TL = V.tienlen, PH = V.phom, TY = V.tycoon, CP = V.estate, GS = V.gameServer;

let pass = 0, fail = 0;
const jobs = [];
function test(name, fn) { jobs.push([name, fn]); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
function ok(x, msg) { if (!x) throw new Error(msg || 'sai'); }
// '3s 10h 2d' → số lá
const R = { 3: 0, 4: 1, 5: 2, 6: 3, 7: 4, 8: 5, 9: 6, 10: 7, J: 8, Q: 9, K: 10, A: 11, 2: 12 }, S = { s: 0, c: 1, d: 2, h: 3 };
const L = (t) => t.trim().split(/\s+/).map((x) => R[x.slice(0, -1)] * 4 + S[x.slice(-1)]);
const type = (t) => { const m = TL.classify(L(t)); return m ? m.type + m.n : null; };
const beat = (a, b) => TL.beats(TL.classify(L(a)), TL.classify(L(b)));

// ---------- Tiến lên ----------
test('TL: nhận dạng bộ', function () {
  eq(type('3s'), 'single1'); eq(type('5s 5h'), 'pair2'); eq(type('9s 9c 9d'), 'triple3'); eq(type('9s 9c 9d 9h'), 'four4');
  eq(type('3s 4d 5c'), 'straight3'); eq(type('10s Js Qd Kh Ah'), 'straight5');
  eq(type('Kh As 2d'), null, 'sảnh có 2'); eq(type('As 2d 3c'), null); eq(type('3s 4s'), null);
  eq(type('5s 5c 6s 6d 7c 7h'), 'dt6'); eq(type('5s 5c 6s 6d'), null); eq(type('Ks Kc As Ad 2c 2h'), null, 'đôi thông có 2');
  eq(type('5s 5c 6s 6d 8c 8h'), null);
});
test('TL: đè bài và chặt', function () {
  ok(beat('4s', '3h')); ok(!beat('3s', '3h')); ok(beat('3h', '3s')); ok(beat('2h', '2d')); ok(!beat('5s 5c', '4s'));
  ok(beat('6s 6h', '6c 6d')); ok(!beat('6c 6d', '6s 6h'));
  ok(beat('4s 5s 6h', '4c 5c 6d')); ok(!beat('4s 5s 6h 7s', '3c 4c 5d'), 'sảnh khác độ dài');
  ok(beat('4s 4c 5s 5d 6c 6h', '2h'), '3 đôi thông chặt 2'); ok(beat('5s 5c 5d 5h', '2h'));
  ok(!beat('4s 4c 5s 5d 6c 6h', '2h 2s'), '3 đôi thông không chặt đôi 2'); ok(beat('5s 5c 5d 5h', '2h 2s'));
  ok(beat('5s 5c 5d 5h', '4s 4c 5s 5d 6c 6h'), 'tứ quý chặt 3 đôi thông'); ok(!beat('5s 5c 5d 5h', 'Ah'), 'tứ quý không chặt át');
  ok(beat('4s 4c 5s 5d 6c 6h 7s 7d', '9s 9c 9d 9h'), '4 đôi thông chặt tứ quý'); ok(!beat('5s 5c 5d 5h', '2s 2c 2h'), 'không chặt ba con 2');
});
test('TL: tới trắng', function () {
  eq(TL.instant(L('3s 4s 5s 6s 7s 8s 9s 10s Js Qs Ks As 3h')), 'Sảnh rồng');
  eq(TL.instant(L('2s 2c 2d 2h 3s 5s 6s 8s 9s Js Qs Ks Ac')), 'Tứ quý 2');
  eq(TL.instant(L('3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc 4d')), 'Sáu đôi');
  eq(TL.instant(L('3s 3c 4s 4c 5s 5c 6s 6c 7s 7c 9d Jd Kd')), 'Năm đôi thông');
  eq(TL.instant(L('3s 3c 4s 4c 5s 5c 6s 6c 8s 9c 10d Jd Kd')), '');
});
const small = (hands, leader) => TL.create({ hands: hands.map(L), leader: leader });
test('TL: ván đầu phải ra 3 bích, sai lượt bị từ chối', function () {
  const st = small(['3s 5s 9d 9h', '4s 6s 8d Kd', '4c 6c 8c Kc', '5h 7h 7c Ah'], null);
  eq(st.turn, 0);
  ok(/3 bích/.test(TL.act(st, 0, { k: 'play', c: L('5s') }).err));
  ok(/lượt/.test(TL.act(st, 1, { k: 'play', c: L('4s') }).err));
  ok(TL.act(st, 0, { k: 'play', c: L('9s') }).err, 'lá không có trong tay');
  ok(TL.act(st, 0, { k: 'pass' }).err, 'cầm cái không được bỏ');
  ok(!TL.act(st, 0, { k: 'play', c: L('3s') }).err); eq(st.turn, 1);
  ok(TL.act(st, 1, { k: 'play', c: [12, 12] }).err, 'lá trùng');
});
test('TL: bỏ lượt hết vòng thì người đè cuối cầm cái, về nhất và ăn điểm', function () {
  const st = small(['5s Ah', '6s 7s', '6c 8c', '6d 9d'], 0);
  TL.act(st, 0, { k: 'play', c: L('Ah') });
  [1, 2, 3].forEach((s) => ok(!TL.act(st, s, { k: 'pass' }).err));
  eq(st.turn, 0); eq(st.table, null);
  const r = TL.act(st, 0, { k: 'play', c: L('5s') });
  ok(r.ev.some((e) => e.t === 'finish'));
  eq(st.cong, [1, 2, 3], 'ba người chưa đánh lá nào đều cóng'); ok(st.over);
  eq(st.delta, [3 + 6, 1 - 2, -1 - 2, -3 - 2]);
});
test('TL: chặt 2 rồi bị chặt chồng thì người bị chặt cuối trả hết', function () {
  const st = small(['2h 3s 3c 4s', '5s 5c 5d 5h 9s 9c', '6s 6c 7s 7c 8s 8c 9d 9h Ks', '10s Jd Qc'], 0);
  TL.act(st, 0, { k: 'play', c: L('2h') });
  ok(!TL.act(st, 1, { k: 'play', c: L('5s 5c 5d 5h') }).err);
  eq(st.pot, { v: 2, from: 0, to: 1 });
  const r = TL.act(st, 2, { k: 'play', c: L('6s 6c 7s 7c 8s 8c 9d 9h') });
  ok(!r.err, r.err); eq(st.pot, { v: 6, from: 1, to: 2 });
  TL.act(st, 3, { k: 'pass' }); TL.act(st, 0, { k: 'pass' }); TL.act(st, 1, { k: 'pass' });
  eq(st.turn, 2); eq(st.delta, [0, -6, 6, 0]);
});
test('TL: đã bỏ lượt vẫn chặt được bằng 4 đôi thông', function () {
  const st = small(['3s 4s 2h', 'As Ks Qs', '6s 6c 7s 7c 8s 8c 9d 9h 3h', '10s Jd Qc'], 0);
  TL.act(st, 0, { k: 'play', c: L('4s') }); TL.act(st, 1, { k: 'play', c: L('As') });
  TL.act(st, 2, { k: 'pass' }); TL.act(st, 3, { k: 'pass' }); TL.act(st, 0, { k: 'play', c: L('2h') });
  eq(st.turn, 1);
  ok(TL.act(st, 3, { k: 'play', c: L('10s') }).err);
  const it = TL.interrupt(st, () => true);
  eq(it && it.s, 2); ok(!TL.act(st, it.s, it.m).err);
  eq(st.table.by, 2); eq(st.turn, 0 === st.turn ? 0 : st.turn);
});
test('TL: thối 2 trả cho người nhất', function () {
  const st = small(['3s', '4s', '5s', '2h 2s'], 0);
  st.played = [true, true, true, true];
  [0, 1, 2].forEach((x) => ok(!TL.act(st, x, { k: 'play', c: st.hands[x].slice() }).err));
  eq(st.out[3], 3); eq(st.delta[3], -3 - 3); eq(st.delta[0], 3 + 3); eq(st.delta.reduce((a, b) => a + b, 0), 0);
});
test('TL: view không lộ bài khi ván chưa xong', function () {
  const st = TL.create({ rng: C.seeded(1), leader: 0 }), v = TL.view(st);
  eq(v.open, null); ok(JSON.stringify(v).length < 500); ok(!('hands' in v));
});

// ---------- Phỏm ----------
test('Phỏm: ghép phỏm và điểm', function () {
  eq(PH.val(L('As')[0]), 1); eq(PH.val(L('2s')[0]), 2); eq(PH.val(L('10s')[0]), 10); eq(PH.val(L('Ks')[0]), 13);
  eq(PH.melds(L('As 2s 3s')).length, 1); eq(PH.melds(L('Qs Ks As')).length, 0, 'át chỉ đứng đầu dây'); eq(PH.melds(L('5s 5c 5d 5h')).length, 5);
  const a = PH.arrange(L('5s 5c 5d 6s 7s 9h Kc'), []);
  eq(a.pts, 5 + 5 + 9 + 13, 'dây 5-6-7 bích còn ít điểm lẻ hơn ba con 5');
});
test('Phỏm: lá ăn phải nằm trong phỏm riêng', function () {
  ok(PH.canEat(L('5s 6s 9h'), [], L('7s')[0])); ok(!PH.canEat(L('5s 6s 9h'), [], L('8s')[0]));
  ok(!PH.canEat(L('5s 6s 7s 9h'), L('7s'), L('8s')[0]), 'hai lá ăn chung một phỏm'); ok(PH.canEat(L('5s 6s 7s 9h 9c'), L('7s'), L('9s')[0]));
  eq(PH.legal(L('5s 6s 7s 9h 10c'), L('7s')).map(C.label), ['9♥', '10♣']);
});
test('Phỏm: ù khi 9 lá vào phỏm, ù khan', function () {
  ok(PH.isWin(L('5s 6s 7s 9h 9c 9d As 2s 3s Kc'), [])); ok(!PH.isWin(L('5s 6s 7s 9h 9c 9d As 2s 4s Kc'), []));
  ok(PH.noPairs(L('As 4s 7s 10s Ks 2c 5c 8c Jc'))); ok(!PH.noPairs(L('As 3s 7s 10s Ks 2c 5c 8c Jc')));
});
test('Phỏm: ăn trả điểm, đền khi cho ăn 3 cây', function () {
  const st = PH.create({ n: 2, rng: C.seeded(1), leader: 0, stock: L('4h 6h 8h 10h Qh 2h 7d'),
    hands: ['3s 6s 9s Qs 2c Kc 8c Jd 4d 4c', '3c 3d 9c 9d Qc Qd 5h 6d Kh'].map(L) });
  eq(st.turn, 0); eq(st.phase, 'discard');
  ok(PH.act(st, 0, { k: 'draw' }).err); ok(PH.act(st, 1, { k: 'draw' }).err);
  PH.act(st, 0, { k: 'discard', c: L('3s')[0] });
  ok(!PH.act(st, 1, { k: 'eat' }).err); eq(st.delta, [-1, 1]);
  ok(PH.act(st, 1, { k: 'discard', c: L('3c')[0] }).err, 'không được phá phỏm đã ăn');
  PH.act(st, 1, { k: 'discard', c: L('Kh')[0] });
  PH.act(st, 0, { k: 'draw' }); PH.act(st, 0, { k: 'discard', c: L('9s')[0] });
  PH.act(st, 1, { k: 'eat' }); eq(st.delta, [-3, 3]); PH.act(st, 1, { k: 'discard', c: L('6d')[0] });
  PH.act(st, 0, { k: 'draw' }); PH.act(st, 0, { k: 'discard', c: L('Qs')[0] });
  const r = PH.act(st, 1, { k: 'eat' });
  ok(st.over, 'ăn cây thứ 3 là ù'); eq(st.win, 'Ù'); eq(r.ev.find((e) => e.t === 'u').pay, 0); eq(st.delta, [-6 - 5, 6 + 5]);
});
test('Phỏm: view không lộ bài, sự kiện bốc không ghi lá', function () {
  const st = PH.create({ n: 4, rng: C.seeded(3), leader: 0 });
  const r0 = PH.act(st, 0, PH.bot(st, 0)); ok(!r0.err);
  const r = PH.act(st, 1, { k: 'draw' });
  eq(Object.keys(r.ev[0]).sort(), ['s', 't']);
  const v = PH.view(st); eq(v.rest, [null, null, null, null]); eq(typeof v.stock, 'number'); ok(!('hands' in v));
});

// ---------- Cờ tỷ phú ----------
const dice = (list) => { let i = 0; return () => list[i++ % list.length]; };
const d = (n) => (n - 0.5) / 6;
test('Cờ: mua, thu cổ tức, nâng hạng, đủ ngành thì cổ tức tăng', function () {
  const st = TY.create({ n: 2, rng: () => 0, rounds: 10 }); // ghế 0 đi trước
  const c0 = st.cash.slice(); eq(c0[1] - c0[0], TY.LATER);
  ok(TY.act(st, 1, { k: 'roll' }, dice([0])).err); ok(TY.act(st, 0, { k: 'buy' }, dice([0])).err);
  st.pos[0] = 28 - 2; TY.act(st, 0, { k: 'roll' }, dice([d(1), d(2)])); // tới ô 1, qua vạch
  eq(st.pos[0], 1); eq(st.offer, { k: 'buy', i: 1, v: 100 }); eq(st.cash[0], c0[0] + TY.SALARY);
  TY.act(st, 0, { k: 'buy' }); eq(st.own[1], { p: 0, l: 1 }); eq(st.turn, 1);
  st.pos[1] = 26; TY.act(st, 1, { k: 'roll' }, dice([d(1), d(2)]));
  eq(st.cash[1], c0[1] + TY.SALARY - TY.feeOf(st, 1), 'trả cổ tức'); eq(st.turn, 0);
  const before = TY.feeOf(st, 1); st.own[3] = { p: 0, l: 1 }; ok(TY.feeOf(st, 1) > before);
  st.pos[0] = 26; TY.act(st, 0, { k: 'roll' }, dice([d(1), d(2)])); eq(st.offer.k, 'up'); TY.act(st, 0, { k: 'buy' }); eq(st.own[1].l, 2);
});
test('Cờ: thiếu điểm thì tự bán công ty, hết thì phá sản', function () {
  const st = TY.create({ n: 2, rng: () => 0, rounds: 10 });
  st.own[1] = { p: 1, l: 3 }; st.own[3] = { p: 1, l: 3 }; st.own[5] = { p: 0, l: 1 }; st.cash[0] = 0; st.pos[0] = 0;
  const need = TY.feeOf(st, 3); ok(need > 105);
  const r = TY.act(st, 0, { k: 'roll' }, dice([d(1), d(2)]));
  ok(r.ev.some((e) => e.t === 'sell' && e.f)); ok(r.ev.some((e) => e.t === 'dead')); ok(st.over); eq(st.order, [1, 0]); eq(st.delta, [-2, 2]);
});
test('Cờ: vẽ lại theo sự kiện khớp với máy chủ', function () {
  const rng = C.seeded(11);
  for (let g = 0; g < 60; g++) {
    const st = TY.create({ n: 2 + g % 3, rng: rng, rounds: 10 }), v = JSON.parse(JSON.stringify(TY.view(st)));
    while (!st.over) { const r = TY.act(st, st.turn, TY.bot(st, st.turn), rng); ok(!r.err, r.err); r.ev.forEach((e) => TY.apply(v, e)); }
    eq([v.cash, v.pos, v.own, v.idx, v.dead], [st.cash, st.pos, st.own, st.idx, st.dead]);
  }
});

// ---------- Cờ tỷ phú xuyên Việt ----------
const cp = (o) => { const st = CP.create(Object.assign({ n: 3, rng: C.seeded(2), rounds: 40, leader: 0 }, o)); return st; };
const roll = (st, s, a, b) => CP.act(st, s, { k: 'roll' }, dice([d(a), d(b), 0]));
const own = (st, p, list, h) => list.forEach((i) => { st.own[i] = { p: p, h: h || 0, m: 0 }; });
test('Cờ 3D: bàn đủ 40 ô, 8 nhóm màu, 4 bến ga, 2 nhà máy, 4 góc', function () {
  eq(CP.BOARD.length, 40); eq(CP.GROUP.map((g) => g.length), [2, 3, 3, 3, 3, 3, 3, 2]); eq(CP.STOPS.length, 4); eq(CP.POWERS.length, 2);
  eq([0, 10, 20, 30].map((i) => CP.BOARD[i].k), ['start', 'isle', 'rest', 'goisle']);
  eq(CP.BOARD.filter((b) => b.k === 'chance').length, 3); eq(CP.BOARD.filter((b) => b.k === 'luck').length, 3); eq(CP.BOARD.filter((b) => b.k === 'tax').length, 2);
  CP.BOARD.forEach((b, i) => { if (b.k === 'land') for (let h = 0; h < 5; h++) ok(CP.landRent(i, h + 1) > CP.landRent(i, h), b.name); });
  // Thẻ đưa tới đúng nơi thẻ nói.
  CP.CARDS.chance.forEach((c) => { if (c.go) ok(c.s.indexOf(CP.BOARD[c.go].name) >= 0, c.s); });
});
test('Cờ 3D: ra đảo chỉ về được khi có mặt 1 hoặc 6, quá 3 lượt thì trả tiền', function () {
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
    const st = cp(); st.pos[0] = 10; st.jail[0] = 1; roll(st, 0, a, b);
    const free = [a, b].some((x) => x === 1 || x === 6);
    eq(st.jail[0] === 0 && st.dead[0] === false, free, a + '-' + b);
    if (!free) { eq(st.pos[0], 10); eq(st.jail[0], 2); eq(st.turn, 1); } else ok(!st.again || st.turn !== 0, 'đổ đôi khi về đảo không được đi thêm');
  }
  const st = cp(); st.pos[0] = 10; st.jail[0] = 3; const x = roll(st, 0, 2, 3); eq(st.jail[0], 0); ok(x.ev.some((e) => e.t === 'pay' && e.v === CP.FINE)); ok(x.ev.some((e) => e.t === 'move' && e.to === 15));
  const s2 = cp(); s2.pos[0] = 10; s2.jail[0] = 1; ok(CP.act(s2, 0, { k: 'key' }).err); s2.keys[0] = 1; ok(!CP.act(s2, 0, { k: 'key' }).err); eq([s2.jail[0], s2.keys[0], s2.phase], [0, 0, 'roll']);
  const s3 = cp(); s3.pos[0] = 25; roll(s3, 0, 2, 3); eq([s3.pos[0], s3.jail[0], s3.cash[0]], [10, 1, CP.START], 'ô Ra đảo');
});
test('Cờ 3D: đổ đôi đi tiếp, ba lần đôi thì ra đảo, qua Bắt đầu nhận lương', function () {
  const st = cp(); own(st, 0, CP.DEEDS);
  roll(st, 0, 2, 2); eq([st.turn, st.phase], [0, 'roll']); roll(st, 0, 5, 5); eq(st.turn, 0); roll(st, 0, 3, 3); eq([st.pos[0], st.jail[0], st.phase], [10, 1, 'end']); ok(CP.act(st, 0, { k: 'roll' }).err);
  const s2 = cp(); own(s2, 0, CP.DEEDS); s2.pos[0] = 38; const c = s2.cash[0]; roll(s2, 0, 1, 2); eq([s2.pos[0], s2.cash[0]], [1, c + CP.SALARY]);
});
test('Cờ 3D: mua, trả tiền thuê, đủ nhóm gấp đôi, xây đều rồi lên khách sạn', function () {
  const st = cp({ n: 2 }); roll(st, 0, 1, 1 + 4); eq(st.pos[0], 6); // thuế
  eq(st.pot, 150);
  const a = cp({ n: 2 }); roll(a, 0, 2, 3); eq(a.offer, { i: 5, v: 100 }); ok(CP.act(a, 0, { k: 'roll' }).err); CP.act(a, 0, { k: 'buy' }); eq(a.own[5], { p: 0, h: 0, m: 0 }); eq(a.cash[0], CP.START - 100);
  roll(a, 1, 2, 3); eq(a.cash[1], CP.START - CP.landRent(5, 0, false));
  own(a, 0, CP.GROUP[1]); eq(CP.rentOf(a, 5), 2 * CP.landRent(5, 0, false));
  ok(!CP.act(a, 0, { k: 'build', i: 5 }).err); ok(/đều/.test(CP.act(a, 0, { k: 'build', i: 5 }).err)); ok(/Bán hết nhà/.test(CP.act(a, 0, { k: 'mort', i: 7 }).err));
  a.cash[0] = 5000; for (let k = 0; k < 14; k++) { const i = CP.GROUP[1].find((j) => !CP.whyNot(a, 0, 'build', j)); ok(!CP.act(a, 0, { k: 'build', i: i }).err); }
  eq(CP.GROUP[1].map((i) => a.own[i].h), [5, 5, 5]); ok(CP.act(a, 0, { k: 'build', i: 5 }).err);
  ok(CP.act(a, 0, { k: 'build', i: 11 }).err, 'đất không phải của mình');
});
test('Cờ 3D: không mua thì đấu giá, ai trả cao nhất được', function () {
  const st = cp(); roll(st, 0, 2, 3); CP.act(st, 0, { k: 'skip' });
  eq([st.auc.min, st.auc.s, CP.turn(st)], [50, 1, 1]); ok(CP.act(st, 0, { k: 'bid', v: 60 }).err, 'chưa tới lượt trả giá'); ok(CP.act(st, 1, { k: 'bid', v: 40 }).err);
  CP.act(st, 1, { k: 'bid', v: 50 }); ok(CP.act(st, 2, { k: 'bid', v: 55 }).err); CP.act(st, 2, { k: 'bid', v: 90 }); CP.act(st, 0, { k: 'pass' }); CP.act(st, 1, { k: 'pass' });
  eq([st.own[5].p, st.cash[2], st.auc, st.turn], [2, CP.START - 90, null, 1]);
  const s2 = cp(); roll(s2, 0, 2, 3); CP.act(s2, 0, { k: 'skip' }); [1, 2, 0].forEach((s) => ok(!CP.act(s2, s, { k: 'pass' }).err)); eq([s2.own[5], s2.turn], [undefined, 1]);
});
test('Cờ 3D: đổi đất chỉ khi hai bên đồng ý, không đổi hộ được', function () {
  const st = cp(); own(st, 0, [1]); own(st, 1, [2]);
  ok(CP.act(st, 0, { k: 'trade', t: 1, gl: [2], wl: [1] }).err); ok(CP.act(st, 0, { k: 'trade', t: 1, gl: [1], wl: [2], gc: 99999 }).err); ok(CP.act(st, 0, { k: 'trade', t: 0, gl: [1], wc: 5 }).err);
  ok(!CP.act(st, 0, { k: 'trade', t: 1, gl: [], gc: 100, wl: [2], wc: 0 }).err); eq(CP.turn(st), 1); ok(CP.act(st, 0, { k: 'yes' }).err); ok(CP.act(st, 1, { k: 'roll' }).err);
  CP.act(st, 1, { k: 'yes' }); eq([st.own[2].p, st.cash[0], st.cash[1], CP.turn(st), st.phase], [0, CP.START - 100, CP.START + 100, 0, 'roll']);
  CP.act(st, 0, { k: 'trade', t: 1, gl: [1], gc: 0, wl: [], wc: 50 }); CP.act(st, 1, { k: 'no' }); eq(st.own[1].p, 0);
});
test('Cờ 3D: thiếu tiền thì cầm cố rồi trả; hết cách thì phá sản, đất về chủ nợ', function () {
  const st = cp(); own(st, 1, CP.GROUP[7], 5); own(st, 0, [5, 11]); st.cash[0] = 100; st.pos[0] = 32; const need = CP.rentOf(st, 37);
  st.own[37].h = 0; st.own[39].h = 0; const r = CP.rentOf(st, 37); st.cash[0] = r - 60;
  roll(st, 0, 2, 3); eq([st.debts.length, CP.turn(st)], [1, 0]); ok(CP.act(st, 0, { k: 'end' }).err); const c1 = st.cash[1];
  ok(!CP.act(st, 0, { k: 'mort', i: 11 }).err); eq([st.debts.length, st.own[11].m, st.cash[1]], [0, 1, c1 + r]);
  const s2 = cp(); own(s2, 1, CP.GROUP[7], 5); own(s2, 0, [5, 11]); s2.cash[0] = 100; s2.pos[0] = 32; const x = roll(s2, 0, 2, 3); ok(need > 1000);
  ok(x.ev.some((e) => e.t === 'dead')); eq([s2.dead[0], s2.own[5].p, s2.own[11].p, s2.cash[0], s2.turn], [true, 1, 1, 0, 1]);
});
test('Cờ 3D: vẽ lại theo sự kiện khớp với máy chủ, tiền không bao giờ âm', function () {
  const rng = C.seeded(11);
  for (let g = 0; g < 40; g++) {
    const st = CP.create({ n: 2 + g % 3, rng: rng, rounds: [20, 40, 0][g % 3] }), v = JSON.parse(JSON.stringify(CP.view(st)));
    while (!st.over) { const s = CP.turn(st), r = CP.act(st, s, CP.bot(st, s, rng, 1 + (g + s) % 3), rng); ok(!r.err, r.err); r.ev.forEach((e) => CP.apply(v, e)); ok(st.cash.every((x) => x >= 0 && x % 1 === 0)); }
    ['cash', 'pos', 'own', 'jail', 'keys', 'dead', 'pot'].forEach((f) => eq(v[f], st[f], f));
  }
});
test('phòng Cờ 3D: hai người chơi với hai máy tới hết ván, mọi lượt chờ đúng người', async function () {
  const w = world(6), a = await w.call('an', { a: 'create', game: 'cp', level: 2, rounds: 20 }), id = a.room.id; eq(a.room.opts.rounds, 20);
  await w.call('binh', { a: 'join', id: id }); await w.call('an', { a: 'start', id: id });
  let k = 0, max = 0;
  for (; k < 900; k++) {
    const st = w.store.states.get(id); if (st.over) break;
    const s = CP.turn(st); ok(s === 0 || s === 1); ok((await w.call(['binh', 'an'][s], { a: 'act', id: id, move: { k: 'roll' } })).err);
    const r = await w.call(['an', 'binh'][s], { a: 'act', id: id, move: CP.bot(st, s, () => 0.5, 2) }); ok(!r.err, r.err); ok(r.room.deadline > w.now()); ok(!('deck' in r.room.view.g), 'không lộ thứ tự thẻ');
    max = Math.max(max, JSON.stringify(r.room).length + JSON.stringify(st).length);
  }
  ok(w.store.states.get(id).over, 'chưa xong'); ok(max < 30000, 'cỡ ' + max);
});

test('mức khó thắng mức dễ, và không cần bài thật của người khác', function () {
  const rng = C.seeded(5); let p = 0;
  for (let g = 0; g < 24; g++) {
    const st = TL.create({ rng: rng, leader: g % 4 });
    while (!st.over) { const it = TL.interrupt(st, () => true), s = it ? it.s : st.turn; TL.act(st, s, it ? it.m : TL.bot(st, s, rng, s % 2 ? 3 : 1, 40)); }
    p += st.delta[1] + st.delta[3];
  }
  ok(p > 0, 'điểm ' + p);
  // Tráo bài của người khác mà không đổi phần công khai → máy vẫn chọn y như cũ.
  const a = TL.create({ rng: C.seeded(8), leader: 0 }), b = JSON.parse(JSON.stringify(a));
  if (!a.over) { b.hands = [a.hands[0], a.hands[2], a.hands[3], a.hands[1]]; eq(TL.bot(a, 0, C.seeded(1), 3), TL.bot(b, 0, C.seeded(1), 3)); }
  const x = PH.create({ n: 3, rng: C.seeded(8), leader: 0 }), y = JSON.parse(JSON.stringify(x)); y.hands = [x.hands[0], x.hands[2], x.hands[1]]; y.stock.reverse();
  if (!x.over) eq(PH.bot(x, 0, C.seeded(1), 3), PH.bot(y, 0, C.seeded(1), 3));
});

// ---------- Máy tự chơi hết ván ----------
test('máy tự chơi 300 ván mỗi game, không kẹt, tổng điểm bằng 0', function () {
  const rng = C.seeded(77);
  [TL, PH, TY, CP].forEach((E) => {
    let leader = null;
    for (let g = 0; g < (E === PH ? 120 : E === CP ? 60 : 300); g++) {
      const n = E === TL ? 4 : 2 + g % 3, st = E.create({ n: n, rng: rng, leader: leader, rounds: E === CP ? [20, 40, 0][g % 3] : 10 });
      let k = 0;
      while (!E.result(st)) {
        const it = E.interrupt(st, () => true), s = it ? it.s : E.turn(st);
        const r = E.act(st, s, it ? it.m : E.bot(st, s, rng, g % 20 ? 1 + g % 2 : 3), rng);
        ok(!r.err, E.id + ': ' + r.err); ok(++k < 6000, E.id + ' kẹt');
      }
      const res = E.result(st); leader = res.leader;
      eq(res.delta.reduce((a, b) => a + b, 0), 0, E.id); eq(new Set(res.order).size, n);
    }
  });
});

// ---------- Phòng chơi ----------
function world(seed) {
  let t = 1e6, id = 0;
  const store = GS.memoryStore();
  const srv = GS.make({ store: store, rng: C.seeded(seed || 1), now: () => t, uuid: () => 'r' + ++id });
  const U = (x) => ({ uid: x, name: x.toUpperCase() });
  return { store: store, call: (u, a) => srv.call(U(u), a), add: (ms) => { t += ms; }, now: () => t };
}
async function room2(w, game) {
  const a = await w.call('an', { a: 'create', game: game || 'tl', level: 2 });
  const b = await w.call('binh', { a: 'join', code: a.room.code.toLowerCase() });
  ok(!b.err, b.err); eq(b.me, 1);
  return a.room.id;
}
const cards = (x) => JSON.stringify(x);
test('phòng: tạo, vào bằng mã, chủ phòng bắt đầu, máy lấp chỗ trống', async function () {
  const w = world(), id = await room2(w);
  ok((await w.call('binh', { a: 'start', id: id })).err, 'không phải chủ phòng');
  const r = await w.call('an', { a: 'start', id: id });
  eq(r.room.seats.map((s) => s.bot), [false, false, true, true]); eq(r.hand.length <= 13, true); ok(r.room.deadline > w.now());
  ok((await w.call('la', { a: 'act', id: id, move: { k: 'pass' } })).err, 'người ngoài không đi được');
  ok((await w.call('an', { a: 'join', code: 'ZZZZZ' })).err); ok((await w.call('an', { a: 'constructor' })).err); ok((await w.call('an', null)).err);
});
test('phòng: không ai đọc được bài người khác qua bất kỳ câu trả lời nào', async function () {
  for (const game of ['tl', 'ph']) {
    const w = world(5), id = await room2(w, game);
    await w.call('an', { a: 'start', id: id });
    for (let k = 0; k < 200; k++) {
      const st = w.store.states.get(id), rm = w.store.rooms.get(id), E = GS.ENGINES[game];
      if (E.result(st)) break;
      const A = await w.call('an', { a: 'get', id: id }), B = await w.call('binh', { a: 'get', id: id }), X = await w.call('la', { a: 'get', id: id });
      eq(A.hand, st.hands[0]); eq(B.hand, st.hands[1]); eq(X.hand, null); eq(X.me, -1);
      ok(!('state' in A) && !('hands' in A.room.view.g));
      // Lá xuất hiện trong phần công khai chỉ được là lá đã đánh / đã ăn / đã hạ, không phải lá còn giấu trên tay.
      const text = JSON.stringify(rm.view, (key, v) => (['n', 's', 'o', 'v', 'l', 'seq', 'count', 'turn', 'by', 'd', 'delta', 'from', 'done', 'stock', 'r', 'deal', 'counted', 'leader', 'lead', 'must'].indexOf(key) >= 0 ? undefined : v));
      const shown = new Set((text.match(/\d+/g) || []).map(Number));
      if (game === 'ph') { const known = new Set([].concat.apply([], st.eaten)); st.hands.forEach((h, i) => h.forEach((c) => { if (!known.has(c) && !(st.rest[i] || []).includes(c)) ok(!shown.has(c), 'lộ lá ' + C.label(c)); })); } else st.hands.forEach((h) => h.forEach((c) => ok(!rm.view.ev.some((e) => (e.c || []).indexOf(c) >= 0), 'lộ lá')));
      const s = E.turn(st), who = ['an', 'binh'][s], other = ['binh', 'an'][s];
      const bad = await w.call(other, { a: 'act', id: id, move: E.bot(st, s, () => 0.99, 2) });
      ok(bad.err, 'đi hộ lượt người khác');
      const r = await w.call(who, { a: 'act', id: id, move: E.bot(st, s, () => 0.99, 2) });
      ok(!r.err, r.err);
    }
    ok(GS.ENGINES[game].result(w.store.states.get(id)), game + ' chưa xong');
  }
});
test('phòng: hết giờ máy đánh thay, quay lại đi tiếp được; báo hết giờ sớm không ăn thua', async function () {
  const w = world(9), id = await room2(w);
  const r = await w.call('an', { a: 'start', id: id });
  const s = r.room.view.g.turn, who = ['an', 'binh'][s], other = ['binh', 'an'][s], ver = r.room.version;
  eq((await w.call(other, { a: 'tick', id: id })).room.version, ver, 'chưa hết giờ');
  w.add(120000);
  const t = await w.call(other, { a: 'tick', id: id });
  eq(t.room.seats[s].away, true); ok(t.room.version > ver); ok(t.room.view.g.turn === 1 - s || t.room.view.g.over);
  const b = await w.call(who, { a: 'back', id: id }); eq(b.room.seats[s].away, false); eq(b.hand.length, w.store.states.get(id).hands[s].length);
});
test('phòng: mọi người vắng thì ván dừng, vào lại thì chạy tiếp', async function () {
  const w = world(9), id = await room2(w, 'ty');
  await w.call('an', { a: 'start', id: id });
  await w.call('an', { a: 'leave', id: id });
  let r = await w.call('binh', { a: 'get', id: id }); eq(r.room.host, 'binh'); eq(r.room.view.g.turn, 1); eq(r.room.view.paused, false);
  await w.call('binh', { a: 'leave', id: id });
  r = await w.call('la', { a: 'get', id: id }); eq(r.room.view.paused, true); eq(r.room.deadline, null);
  r = await w.call('an', { a: 'join', id: id }); eq(r.me, 0); eq(r.room.view.paused, false); ok(r.room.deadline); eq(r.room.view.g.turn, 0);
});
test('phòng: người thứ ba vào giữa ván ngồi thay máy, đủ người thật thì từ chối', async function () {
  const w = world(4), id = await room2(w, 'ph');
  await w.call('an', { a: 'start', id: id });
  const c = await w.call('chi', { a: 'join', id: id }); eq(c.me, 2); ok(Array.isArray(c.hand));
  eq((await w.call('dung', { a: 'join', id: id })).me, 3); ok((await w.call('em', { a: 'join', id: id })).err);
});
test('phòng: xong ván cộng điểm, ván mới do người nhất đi trước, thành tích chỉ ghi khi có 2 người thật', async function () {
  for (const humans of [1, 2]) {
    const w = world(21);
    const a = await w.call('an', { a: 'create', game: 'tl', level: 2 }), id = a.room.id;
    if (humans === 2) await w.call('binh', { a: 'join', id: id });
    await w.call('an', { a: 'start', id: id });
    const play = async () => { for (let k = 0; k < 300; k++) { const st = w.store.states.get(id); if (st.over) return; const s = st.turn; const r = await w.call(['an', 'binh'][s], { a: 'act', id: id, move: TL.bot(st, s, () => 0.99, 2) }); ok(!r.err, r.err); } };
    await play();
    const rm = w.store.rooms.get(id), st = w.store.states.get(id);
    eq(rm.seats.map((s) => s.score), st.delta); eq(w.store.table.size, humans === 2 ? 2 : 0);
    w.add(200000);
    const n = await w.call('an', { a: 'tick', id: id }); eq(n.room.view.deal, 2);
    if (!w.store.states.get(id).over && n.room.view.ev.find((e) => e.t === 'play' && e.n > rm.view.seq)) eq(n.room.view.ev.find((e) => e.t === 'play' && e.n > rm.view.seq).s, st.out[0]);
  }
});
test('phòng: hai lệnh cùng lúc không làm hỏng ván', async function () {
  const w = world(3), id = await room2(w);
  await w.call('an', { a: 'start', id: id });
  const st = w.store.states.get(id), who = ['an', 'binh'][st.turn], mv = TL.bot(st, st.turn, () => 0.99, 2);
  const r = await Promise.all([1, 2, 3].map(() => w.call(who, { a: 'act', id: id, move: mv })));
  eq(r.filter((x) => !x.err).length, 1, 'chỉ một lệnh được nhận');
});
test('phòng chờ: chủ phòng rời thì chuyển chủ, người cuối rời thì xóa phòng', async function () {
  const w = world(3), id = await room2(w);
  await w.call('an', { a: 'leave', id: id }); eq(w.store.rooms.get(id).host, 'binh');
  await w.call('binh', { a: 'leave', id: id }); eq(w.store.rooms.size, 0);
});
test('chỉ giữ ván hiện tại: phần công khai của phòng luôn nhỏ', async function () {
  const w = world(8), id = await room2(w, 'ty');
  await w.call('an', { a: 'start', id: id });
  let max = 0;
  for (let k = 0; k < 400; k++) {
    const st = w.store.states.get(id); if (st.over) break;
    await w.call(['an', 'binh'][st.turn], { a: 'act', id: id, move: TY.bot(st, st.turn) });
    max = Math.max(max, JSON.stringify(w.store.rooms.get(id)).length + JSON.stringify(st).length);
  }
  ok(w.store.states.get(id).over); ok(max < 24000, 'cỡ ' + max);
});

(async function () {
  for (const [name, fn] of jobs) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
