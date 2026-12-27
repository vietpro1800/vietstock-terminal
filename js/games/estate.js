// Cờ tỷ phú xuyên Việt (thuần): bàn 40 ô, đất theo nhóm màu, bến và ga, điện nước, thuế, thẻ Cơ hội / Khí vận, ra đảo.
// Bàn, tên ô, giá, thẻ đều tự đặt cho ThảoChi Stock. Chỉ tính điểm trong ván. Xúc xắc và thẻ rút ở nơi cầm trịch (rng truyền vào), trình duyệt chỉ vẽ lại.
globalThis.VST = globalThis.VST || {};
(function () {
  const START = 1500, SALARY = 200, FINE = 50, ISLAND = 10, GOISLE = 30, REST = 20, SIZE = 40, MAX_H = 5, MAX_TRADE = 3, CAP = 90;
  const ROUNDS = [20, 40, 0]; // 0 = chơi tới khi còn một người (chặn ở CAP vòng)
  const RENT_X = [1, 5, 14, 32, 43, 56]; // tiền thuê theo số nhà 0–4, 5 = khách sạn (nhân với tiền thuê đất trống)
  const GO_RENT = [0, 25, 60, 120, 220], POWER_X = [0, 4, 10];
  const GROUPS = [
    { name: 'Đất Mũi', color: '#9a5b34', house: 50 }, { name: 'Miền sông nước', color: '#58bfe8', house: 50 },
    { name: 'Cao nguyên', color: '#e25aa8', house: 100 }, { name: 'Biển xanh', color: '#f08a24', house: 100 },
    { name: 'Di sản', color: '#e23b3b', house: 150 }, { name: 'Hang động', color: '#f4cf2f', house: 150 },
    { name: 'Đông Tây Bắc', color: '#2fa84f', house: 200 }, { name: 'Đô thành', color: '#3558d6', house: 200 },
  ];
  const land = (g, name, price) => ({ k: 'land', g: g, name: name, price: price, base: Math.max(3, Math.round(price * (0.045 + price * 0.00019))) });
  const go = (name, art) => ({ k: 'go', name: name, price: 180, art: art });
  const BOARD = [
    { k: 'start', name: 'Bắt đầu' },
    land(0, 'Đất Mũi', 60), land(0, 'Bạc Liêu', 70), { k: 'luck', name: 'Khí vận' }, go('Bến xe Miền Tây', 'bus'),
    land(1, 'Cần Thơ', 100), { k: 'tax', name: 'Thuế đất', v: 150 }, land(1, 'Bến Tre', 110), { k: 'chance', name: 'Cơ hội' }, land(1, 'Mỹ Tho', 120),
    { k: 'isle', name: 'Đảo hoang' },
    land(2, 'Pleiku', 140), { k: 'power', name: 'Điện gió', price: 150, art: 'wind' }, land(2, 'Buôn Ma Thuột', 150), land(2, 'Đà Lạt', 170), { k: 'luck', name: 'Khí vận' },
    land(3, 'Phan Rang', 180), go('Ga Sài Gòn', 'train'), land(3, 'Mũi Né', 190), land(3, 'Nha Trang', 210),
    { k: 'rest', name: 'Quán trà đá' },
    land(4, 'Quy Nhơn', 220), { k: 'chance', name: 'Cơ hội' }, land(4, 'Hội An', 230), land(4, 'Huế', 250), go('Cảng Đà Nẵng', 'ship'),
    land(5, 'Phong Nha', 260), { k: 'power', name: 'Nhà máy nước', price: 150, art: 'water' }, land(5, 'Sầm Sơn', 270), land(5, 'Tràng An', 290),
    { k: 'goisle', name: 'Ra đảo' },
    land(6, 'Cát Bà', 300), { k: 'luck', name: 'Khí vận' }, land(6, 'Hạ Long', 310), land(6, 'Sa Pa', 330), go('Sân bay Nội Bài', 'plane'),
    { k: 'chance', name: 'Cơ hội' }, land(7, 'Bến Nghé', 360), { k: 'tax', name: 'Phí cầu đường', v: 100 }, land(7, 'Hồ Gươm', 400),
  ];
  const DEEDS = BOARD.map((b, i) => (b.price ? i : -1)).filter((i) => i >= 0);
  const GROUP = GROUPS.map((_, g) => DEEDS.filter((i) => BOARD[i].g === g));
  const STOPS = DEEDS.filter((i) => BOARD[i].k === 'go'), POWERS = DEEDS.filter((i) => BOARD[i].k === 'power');

  // Thẻ. cash: cộng / trừ | go: tới ô | next: tới bến ga kế tiếp | back: lùi | isle: ra đảo | key: giữ thẻ thuyền về | each: thu (+) hay mừng (−) mỗi người | fix: [mỗi nhà, mỗi khách sạn].
  const CHANCE = [
    { s: 'Bắt được chuyến xe đêm, về thẳng Bắt đầu nhận lương.', go: 0 },
    { s: 'Săn được vé rẻ, đi tới bến ga kế tiếp.', next: 1 },
    { s: 'Bạn bè rủ săn mây, lên Đà Lạt ngay.', go: 14 },
    { s: 'Hẹn thả đèn hoa đăng ở Hội An.', go: 23 },
    { s: 'Đi ngắm vịnh, tới Hạ Long.', go: 33 },
    { s: 'Quên đồ dọc đường, quay lại 3 ô.', back: 3 },
    { s: 'Thuyền gặp bão, dạt ra Đảo hoang.', isle: 1 },
    { s: 'Quen bác lái đò: giữ thẻ Thuyền về, dùng khi kẹt ngoài đảo.', key: 1 },
    { s: 'Buổi bán hàng trực tuyến chốt đơn liên tục.', cash: 150 },
    { s: 'Chạy quá tốc độ, nộp phạt.', cash: -40 },
    { s: 'Cho thuê mặt bằng dịp lễ.', cash: 80 },
    { s: 'Bão lớn quét qua: sửa mỗi nhà 30, mỗi khách sạn 110.', fix: [30, 110] },
  ];
  const LUCK = [
    { s: 'Tết đến, mỗi người lì xì cho bạn 30.', each: 30 },
    { s: 'Quay số cuối năm của phường trúng giải nhất.', cash: 100 },
    { s: 'Nhổ răng khôn.', cash: -50 },
    { s: 'Đóng học phí cho con.', cash: -100 },
    { s: 'Đám cưới bạn thân, mừng mỗi người 20.', each: -20 },
    { s: 'Bà ngoại gửi quà quê lên bán giúp.', cash: 60 },
    { s: 'Quán phở của bạn đông khách.', cash: 120 },
    { s: 'Được hoàn thuế.', cash: 40 },
    { s: 'Nhặt được bản đồ thủy triều: giữ thẻ Thuyền về, dùng khi kẹt ngoài đảo.', key: 1 },
    { s: 'Lên nhầm tàu, ra tận Đảo hoang.', isle: 1 },
    { s: 'Về quê ăn giỗ, đi thẳng tới Bắt đầu.', go: 0 },
    { s: 'Sơn sửa cuối năm: mỗi nhà 25, mỗi khách sạn 90.', fix: [25, 90] },
  ];
  const CARDS = { chance: CHANCE, luck: LUCK };

  const fill = (n, f) => Array.from({ length: n }, f);
  const r5 = (x) => Math.round(x / 5) * 5, r10 = (x) => Math.round(x / 10) * 10;
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  function create(o) {
    const n = o.n || 4;
    const st = { n: n, cash: fill(n, () => START), pos: fill(n, () => 0), jail: fill(n, () => 0), keys: fill(n, () => 0), dead: fill(n, () => false), deadAt: [], own: {},
      turn: 0, first: 0, phase: 'roll', offer: null, auc: null, trade: null, debts: [], dbl: 0, again: false, tn: 0, ask: {}, dice: null, pot: 0,
      round: 1, rounds: ROUNDS.indexOf(o.rounds) >= 0 ? o.rounds : 40,
      deck: { chance: shuffle(CHANCE.map((_, i) => i), o.rng), luck: shuffle(LUCK.map((_, i) => i), o.rng) },
      order: [], delta: fill(n, () => 0), over: false, ev: [] };
    st.first = o.leader != null && o.leader >= 0 ? o.leader % n : Math.floor(o.rng() * n);
    st.turn = st.first;
    return st;
  }

  // ---------- Tra cứu ----------
  const alive = (st) => fill(st.n, (_, i) => i).filter((i) => !st.dead[i]);
  const mates = (i) => (BOARD[i].k === 'land' ? GROUP[BOARD[i].g] : BOARD[i].k === 'go' ? STOPS : POWERS);
  const holdings = (st, s) => DEEDS.filter((i) => st.own[i] && st.own[i].p === s);
  const countOf = (st, i, p) => mates(i).filter((j) => st.own[j] && st.own[j].p === p).length;
  const fullGroup = (st, i, p) => BOARD[i].k === 'land' && countOf(st, i, p) === mates(i).length;
  const houseCost = (i) => GROUPS[BOARD[i].g].house;
  const mortOf = (i) => r5(BOARD[i].price / 2), liftOf = (i) => r5(BOARD[i].price * 0.55);
  // Tiền thuê đất ở mức h (0–5); đủ nhóm mà chưa xây thì gấp đôi.
  function landRent(i, h, full) { const b = BOARD[i].base; return h ? r5(b * RENT_X[h]) : b * (full ? 2 : 1); }
  function rentOf(st, i, sum) {
    const o = st.own[i], b = BOARD[i];
    if (!o || o.m) return 0;
    if (b.k === 'land') return landRent(i, o.h, fullGroup(st, i, o.p));
    if (b.k === 'go') return GO_RENT[countOf(st, i, o.p)];
    return POWER_X[countOf(st, i, o.p)] * (sum || 7);
  }
  const worth = (st, i) => { const o = st.own[i]; return o ? (o.m ? BOARD[i].price - mortOf(i) : BOARD[i].price) + (o.h ? o.h * houseCost(i) : 0) : 0; };
  const assets = (st, s) => (st.dead[s] ? 0 : st.cash[s] + holdings(st, s).reduce((a, i) => a + worth(st, i), 0));
  // Bán hết nhà, cầm hết đất thì gom được bao nhiêu.
  const canRaise = (st, s) => st.cash[s] + holdings(st, s).reduce((a, i) => { const o = st.own[i]; return a + (o.m ? 0 : mortOf(i)) + (o.h ? o.h * houseCost(i) / 2 : 0); }, 0);
  const who = (st) => (st.over ? -1 : st.debts.length ? st.debts[0].s : st.trade ? st.trade.t : st.auc ? st.auc.s : st.turn);
  const built = (st, i) => BOARD[i].k === 'land' && mates(i).some((j) => st.own[j] && st.own[j].h > 0);

  // Vì sao chưa làm được (chuỗi rỗng = làm được).
  function whyNot(st, s, k, i) {
    const o = st.own[i];
    if (!o || o.p !== s) return 'Ô này không phải của bạn.';
    const g = mates(i);
    if (k === 'build') {
      if (BOARD[i].k !== 'land') return 'Ô này không xây nhà được.';
      if (!fullGroup(st, i, s)) return 'Cần đủ cả nhóm màu mới xây được.';
      if (g.some((j) => st.own[j].m)) return 'Nhóm này còn đất đang cầm cố.';
      if (o.h >= MAX_H) return 'Đã có khách sạn.';
      if (g.some((j) => st.own[j].h < o.h)) return 'Xây đều các ô cùng màu trước.';
      if (st.cash[s] < houseCost(i)) return 'Chưa đủ tiền.';
    } else if (k === 'raze') {
      if (!o.h) return 'Ô này chưa có nhà.';
      if (g.some((j) => st.own[j].h > o.h)) return 'Bán nhà ở ô cao hơn trước.';
    } else if (k === 'mort') {
      if (o.m) return 'Đất đang cầm cố rồi.';
      if (built(st, i)) return 'Bán hết nhà trong nhóm trước.';
    } else if (k === 'lift') {
      if (!o.m) return 'Đất không bị cầm cố.';
      if (st.cash[s] < liftOf(i)) return 'Chưa đủ tiền.';
    }
    return '';
  }

  // ---------- Nước đi ----------
  function act(st, seat, move, rng) {
    if (st.over) return { err: 'Ván đã xong.' };
    if (who(st) !== seat) return { err: 'Chưa đến lượt bạn.' };
    const mv = move || {}, k = mv.k, ev = [], i = Math.floor(+mv.i);
    const done = () => { flow(st, ev); return { ev: ev }; };

    if (st.debts.length) {
      if (k === 'raze' || k === 'mort') { const e = manage(st, seat, k, i, ev); return e ? { err: e } : done(); }
      if (k === 'auto') { for (let g = 0; g < 200 && st.debts.length && st.debts[0].s === seat && st.cash[seat] < st.debts[0].v; g++) { const m = cheapest(st, seat); if (!m) break; manage(st, seat, m.k, m.i, ev); } return done(); }
      if (k === 'bust') { bust(st, seat, st.debts[0].to, ev); return done(); }
      return { err: 'Bạn đang thiếu tiền: bán nhà hoặc cầm cố đất trước.' };
    }
    if (st.trade) {
      const t = st.trade;
      if (k !== 'yes' && k !== 'no') return { err: 'Trả lời lời đề nghị trước.' };
      if (k === 'yes') { const bad = tradeErr(st, t); if (bad) return { err: bad }; }
      st.trade = null;
      ev.push({ t: 'deal2', s: t.t, o: t.f, y: k === 'yes' ? 1 : 0, gl: t.gl, gc: t.gc, wl: t.wl, wc: t.wc });
      if (k === 'yes') swap(st, t);
      return done();
    }
    if (st.auc) {
      const a = st.auc;
      if (k === 'bid') {
        const v = Math.floor(+mv.v);
        if (!(v >= (a.bid ? a.bid + 10 : a.min))) return { err: 'Giá phải cao hơn.' };
        if (v > st.cash[seat]) return { err: 'Bạn không đủ tiền.' };
        a.bid = v; a.by = seat;
        ev.push({ t: 'bid', s: seat, i: a.i, v: v });
      } else if (k === 'pass') {
        const at = a.in.indexOf(seat);
        a.in.splice(at, 1);
        ev.push({ t: 'fold', s: seat, i: a.i });
        aucNext(st, at, ev);
        return done();
      } else return { err: 'Đang đấu giá: trả giá hoặc bỏ.' };
      aucNext(st, a.in.indexOf(seat) + 1, ev);
      return done();
    }
    if (k === 'build' || k === 'raze' || k === 'mort' || k === 'lift') { const e = manage(st, seat, k, i, ev); return e ? { err: e } : (st.phase === 'end' && !useful(st, seat) ? (st.phase = 'moved', done()) : { ev: ev }); }
    if (k === 'trade') {
      if (st.phase === 'buy') return { err: 'Mua hay bỏ ô này đã rồi mới đổi đất.' };
      if (st.tn >= MAX_TRADE) return { err: 'Mỗi lượt chỉ đề nghị đổi ' + MAX_TRADE + ' lần.' };
      const list = (x) => Array.from(new Set(Array.isArray(x) ? x.slice(0, 28).map(Number) : []));
      const t = { f: seat, t: Math.floor(+mv.t), gl: list(mv.gl), gc: Math.max(0, Math.floor(+mv.gc) || 0), wl: list(mv.wl), wc: Math.max(0, Math.floor(+mv.wc) || 0) };
      const bad = tradeErr(st, t);
      if (bad) return { err: bad };
      st.tn++; st.trade = t; st.ask[seat + '>' + t.t] = st.round;
      ev.push(Object.assign({ t: 'ask', s: seat, o: t.t }, { gl: t.gl, gc: t.gc, wl: t.wl, wc: t.wc }));
      return { ev: ev };
    }
    if (st.phase === 'buy') {
      const f = st.offer;
      if (k === 'buy') {
        if (st.cash[seat] < f.v) return { err: 'Chưa đủ tiền: cầm cố bớt đất hoặc bỏ qua.' };
        take(st, seat, f.i, f.v, ev);
        st.offer = null; st.phase = 'moved';
        return done();
      }
      if (k === 'skip') { st.offer = null; st.phase = 'moved'; auction(st, f.i, ev); return done(); }
      return { err: 'Mua hay bỏ ô này?' };
    }
    if (st.phase === 'end') {
      if (k !== 'end') return { err: 'Bạn đã đi rồi, xây nhà hoặc bấm Xong lượt.' };
      st.phase = 'next';
      return done();
    }
    // phase roll
    if (k === 'bail' || k === 'key') {
      if (!st.jail[seat]) return { err: 'Bạn không ở trên đảo.' };
      if (k === 'key') { if (!st.keys[seat]) return { err: 'Bạn không có thẻ Thuyền về.' }; st.keys[seat]--; } else {
        if (st.cash[seat] < FINE) return { err: 'Chưa đủ tiền thuê thuyền.' };
        give(st, seat, -1, FINE, 'Thuê thuyền về', ev);
      }
      st.jail[seat] = 0;
      ev.push({ t: 'free', s: seat, w: k });
      return { ev: ev };
    }
    if (k !== 'roll') return { err: 'Nước đi không hợp lệ.' };
    const a = 1 + Math.floor(rng() * 6), b = 1 + Math.floor(rng() * 6);
    st.dice = [a, b];
    ev.push({ t: 'dice', s: seat, d: [a, b] });
    st.again = false; st.phase = 'moved';
    if (st.jail[seat]) {
      if (a === 1 || a === 6 || b === 1 || b === 6) { st.jail[seat] = 0; ev.push({ t: 'free', s: seat, w: 'dice' }); } else if (st.jail[seat] < 3) {
        st.jail[seat]++;
        ev.push({ t: 'stay', s: seat, l: 4 - st.jail[seat] });
        st.phase = 'next';
        return done();
      } else { st.jail[seat] = 0; ev.push({ t: 'free', s: seat, w: 'late' }); charge(st, seat, FINE, -1, 'Thuê thuyền về', ev); if (st.dead[seat]) return done(); }
    } else if (a === b) {
      st.dbl++;
      if (st.dbl >= 3) { jail(st, seat, ev, 'Đổ đôi 3 lần liền'); return done(); }
      st.again = true;
    }
    walk(st, seat, a + b, ev);
    arrive(st, seat, ev, rng, a + b, 0);
    return done();
  }
  const moved = (st, seat, from, to, k, ev) => { st.pos[seat] = to; ev.push({ t: 'move', s: seat, from: from, to: to, k: k }); };
  function salary(st, seat, ev) { st.cash[seat] += SALARY; ev.push({ t: 'cash', s: seat, v: SALARY, w: 'Qua Bắt đầu' }); }
  function walk(st, seat, k, ev) { // k > 0 đi tới, < 0 đi lùi (lùi không nhận lương)
    const from = st.pos[seat], to = (from + k + SIZE) % SIZE;
    moved(st, seat, from, to, k, ev);
    if (k > 0 && to < from) salary(st, seat, ev);
  }
  function arrive(st, seat, ev, rng, sum, depth) {
    const i = st.pos[seat], b = BOARD[i], o = st.own[i];
    if (b.price) {
      if (!o) { if (st.cash[seat] + 0 >= b.price || canRaise(st, seat) >= b.price) { st.offer = { i: i, v: b.price }; st.phase = 'buy'; } else auction(st, i, ev); } else if (o.p !== seat && !o.m) charge(st, seat, rentOf(st, i, sum), o.p, 'Thuê ' + b.name, ev);
      return;
    }
    if (b.k === 'tax') charge(st, seat, b.v, -1, b.name, ev);
    else if (b.k === 'goisle') jail(st, seat, ev, '');
    else if (b.k === 'rest') { if (st.pot) { const v = st.pot; st.pot = 0; st.cash[seat] += v; ev.push({ t: 'pot', s: seat, v: v }); } } else if (b.k === 'chance' || b.k === 'luck') {
      const d = st.deck[b.k], id = d.shift(), c = CARDS[b.k][id];
      ev.push({ t: 'card', s: seat, c: b.k, id: id });
      d.push(id);
      if (c.key) { st.keys[seat]++; return; }
      if (c.cash > 0) { st.cash[seat] += c.cash; ev.push({ t: 'cash', s: seat, v: c.cash, w: '' }); }
      if (c.cash < 0) charge(st, seat, -c.cash, -1, b.name, ev);
      if (c.fix) { const v = holdings(st, seat).reduce((a, j) => { const h = st.own[j].h || 0; return a + (h === MAX_H ? c.fix[1] : h * c.fix[0]); }, 0); if (v) charge(st, seat, v, -1, 'Sửa nhà', ev); }
      if (c.each) alive(st).forEach((p) => { if (p !== seat && !st.dead[seat]) { if (c.each > 0) charge(st, p, c.each, seat, 'Lì xì', ev); else charge(st, seat, -c.each, p, 'Mừng cưới', ev); } });
      if (c.isle) jail(st, seat, ev, '');
      if (depth > 1) return;
      if (c.go != null) { walk(st, seat, ((c.go - i + SIZE) % SIZE) || SIZE, ev); arrive(st, seat, ev, rng, sum, depth + 1); }
      if (c.back) { walk(st, seat, -c.back, ev); arrive(st, seat, ev, rng, sum, depth + 1); }
      if (c.next) { let j = i; do j = (j + 1) % SIZE; while (BOARD[j].k !== 'go'); walk(st, seat, (j - i + SIZE) % SIZE, ev); arrive(st, seat, ev, rng, sum, depth + 1); }
    }
  }
  function jail(st, seat, ev, why) {
    const from = st.pos[seat];
    st.pos[seat] = ISLAND; st.jail[seat] = 1; st.again = false;
    ev.push({ t: 'jail', s: seat, from: from, w: why });
  }
  function take(st, seat, i, v, ev) { st.cash[seat] -= v; st.own[i] = { p: seat, h: 0, m: 0 }; ev.push({ t: 'buy', s: seat, i: i, v: v }); }
  // Chuyển tiền thật (đã chắc đủ). to = -1: vào hũ trà đá.
  function give(st, s, to, v, why, ev) { st.cash[s] -= v; if (to >= 0) st.cash[to] += v; else st.pot += v; ev.push({ t: 'pay', s: s, o: to, v: v, w: why }); }
  function charge(st, s, v, to, why, ev) {
    if (st.dead[s] || !v) return;
    if (to >= 0 && st.dead[to]) to = -1;
    if (st.cash[s] >= v && !st.debts.some((d) => d.s === s)) give(st, s, to, v, why, ev);
    else if (canRaise(st, s) < v) bust(st, s, to, ev);
    else { st.debts.push({ s: s, v: v, to: to, w: why }); ev.push({ t: 'owe', s: s, v: v, o: to }); }
  }
  function bust(st, s, to, ev) {
    let v = st.cash[s];
    const list = holdings(st, s);
    list.forEach((i) => { const o = st.own[i]; if (o.h) { v += o.h * houseCost(i) / 2; o.h = 0; } });
    st.cash[s] = 0; st.dead[s] = true; st.deadAt.push(s);
    if (to >= 0 && !st.dead[to]) { st.cash[to] += v; list.forEach((i) => { st.own[i].p = to; }); } else { to = -1; list.forEach((i) => { delete st.own[i]; }); }
    st.debts = st.debts.filter((d) => d.s !== s).map((d) => (d.to === s ? Object.assign(d, { to: -1 }) : d));
    if (st.turn === s) { st.again = false; st.offer = null; st.phase = 'next'; }
    ev.push({ t: 'dead', s: s, o: to, v: v });
  }
  function manage(st, seat, k, i, ev) {
    const e = whyNot(st, seat, k, i);
    if (e) return e;
    const o = st.own[i];
    let v;
    if (k === 'build') { v = houseCost(i); st.cash[seat] -= v; o.h++; } else if (k === 'raze') { v = houseCost(i) / 2; st.cash[seat] += v; o.h--; } else if (k === 'mort') { v = mortOf(i); st.cash[seat] += v; o.m = 1; } else { v = liftOf(i); st.cash[seat] -= v; o.m = 0; }
    ev.push({ t: k, s: seat, i: i, v: v, h: o.h });
    return '';
  }
  // Bán hay cầm thứ ít thiệt nhất.
  function cheapest(st, s) {
    const h = holdings(st, s);
    const free = h.filter((i) => !st.own[i].m && !built(st, i)).sort((a, b) => (fullGroup(st, a, s) - fullGroup(st, b, s)) || (countOf(st, a, s) - countOf(st, b, s)) || (BOARD[a].price - BOARD[b].price));
    if (free.length && !fullGroup(st, free[0], s)) return { k: 'mort', i: free[0] };
    const up = h.filter((i) => !whyNot(st, s, 'raze', i)).sort((a, b) => BOARD[a].price - BOARD[b].price || st.own[b].h - st.own[a].h);
    if (free.length) return { k: 'mort', i: free[0] };
    return up.length ? { k: 'raze', i: up[0] } : null;
  }

  // ---------- Đấu giá ----------
  function auction(st, i, ev) {
    const min = Math.max(10, r10(BOARD[i].price * 0.5)), list = [];
    for (let d = 1; d <= st.n; d++) { const s = (st.turn + d) % st.n; if (!st.dead[s] && st.cash[s] >= min) list.push(s); }
    if (!list.length) return;
    st.auc = { i: i, bid: 0, min: min, by: -1, in: list, s: list[0] };
    ev.push({ t: 'auc', i: i, v: min, in: list.slice() });
  }
  function aucNext(st, at, ev) {
    const a = st.auc;
    // Ai không theo nổi mức kế tiếp thì tự rời.
    const next = a.bid ? a.bid + 10 : a.min;
    let k = at;
    for (let j = a.in.length - 1; j >= 0; j--) if (a.in[j] !== a.by && st.cash[a.in[j]] < next) { a.in.splice(j, 1); if (j < k) k--; }
    if (a.by >= 0 && a.in.length <= 1) { st.auc = null; ev.push({ t: 'won', s: a.by, i: a.i, v: a.bid }); take(st, a.by, a.i, a.bid, ev); return; }
    if (!a.in.length) { st.auc = null; ev.push({ t: 'unsold', i: a.i }); return; }
    a.s = a.in[k % a.in.length];
    if (a.s === a.by) a.s = a.in[(k + 1) % a.in.length];
  }

  // ---------- Đổi đất ----------
  function tradeErr(st, t) {
    if (!(t.t >= 0 && t.t < st.n) || t.t === t.f || st.dead[t.t]) return 'Chọn một người đang chơi.';
    if (!t.gl.length && !t.wl.length) return 'Chọn ít nhất một ô đất.';
    if ((!t.gl.length && !t.gc) || (!t.wl.length && !t.wc)) return 'Hai bên đều phải có phần.';
    const bad = (l, p) => l.some((i) => !st.own[i] || st.own[i].p !== p);
    if (bad(t.gl, t.f) || bad(t.wl, t.t)) return 'Có ô không còn thuộc người đó.';
    if (t.gl.concat(t.wl).some((i) => built(st, i))) return 'Nhóm đã xây nhà thì không đổi được, bán nhà trước.';
    if (st.cash[t.f] < t.gc || st.cash[t.t] < t.wc) return 'Không đủ tiền cho lời đề nghị này.';
    return '';
  }
  function swap(st, t) {
    st.cash[t.f] += t.wc - t.gc; st.cash[t.t] += t.gc - t.wc;
    t.gl.forEach((i) => { st.own[i].p = t.t; }); t.wl.forEach((i) => { st.own[i].p = t.f; });
  }

  // ---------- Dòng chảy của lượt ----------
  // Sau khi đi, có việc gì đáng để dừng lại không (xây được nhà, chuộc được đất).
  const useful = (st, s) => holdings(st, s).some((i) => !whyNot(st, s, 'build', i) || !whyNot(st, s, 'lift', i));
  function flow(st, ev) {
    while (st.debts.length) {
      const d = st.debts[0];
      if (st.cash[d.s] < d.v) { if (canRaise(st, d.s) < d.v) { bust(st, d.s, d.to, ev); continue; } break; }
      st.debts.shift();
      give(st, d.s, d.to, d.v, d.w, ev);
    }
    if (alive(st).length <= 1) return finish(st, ev);
    if (st.debts.length || st.trade || st.auc || st.phase === 'buy') return;
    if (st.phase === 'moved') {
      if (st.dead[st.turn]) st.phase = 'next';
      else if (st.again) { st.again = false; st.phase = 'roll'; ev.push({ t: 'again', s: st.turn }); return; } else if (useful(st, st.turn)) { st.phase = 'end'; return; } else st.phase = 'next';
    }
    if (st.phase === 'next') nextTurn(st, ev);
  }
  function nextTurn(st, ev) {
    st.phase = 'roll'; st.dbl = 0; st.again = false; st.tn = 0; st.offer = null;
    for (let guard = 0; guard <= st.n; guard++) {
      st.turn = (st.turn + 1) % st.n;
      if (st.turn === st.first) {
        st.round++;
        if (st.round > (st.rounds || CAP)) { st.round = st.rounds || CAP; return finish(st, ev); }
        ev.push({ t: 'round', r: st.round });
      }
      if (!st.dead[st.turn]) return;
    }
  }
  function finish(st, ev) {
    const seats = fill(st.n, (_, i) => i);
    st.order = seats.filter((s) => !st.dead[s]).sort((a, b) => assets(st, b) - assets(st, a)).concat(st.deadAt.slice().reverse());
    const pts = { 2: [2, -2], 3: [3, 0, -3], 4: [4, 1, -1, -4] }[st.n];
    st.order.forEach((s, i) => { st.delta[s] = pts[i]; });
    st.over = true; st.turn = -1; st.offer = null; st.auc = null; st.trade = null; st.debts = [];
    ev.push({ t: 'over' });
  }

  // ---------- Máy chơi: 1 dễ, 2 vừa, 3 khó ----------
  // Giá trị phần đất của s: đất lẻ, thêm cho nhóm gần đủ và đủ (đủ mới xây được nhà).
  function landValue(st, own, s) {
    let v = 0;
    const has = (i) => own[i] && own[i].p === s;
    GROUP.forEach((g, k) => {
      const mine = g.filter(has), sum = g.reduce((a, i) => a + BOARD[i].price, 0);
      mine.forEach((i) => { v += BOARD[i].price * (own[i].m ? 0.5 : 1); });
      if (mine.length === g.length) v += sum * (k === 0 ? 0.9 : 1.25); else if (mine.length === g.length - 1) v += sum * 0.16;
    });
    const s4 = STOPS.filter(has).length, p2 = POWERS.filter(has).length;
    return v + s4 * 180 + [0, 0, 60, 190, 360][s4] + p2 * 140 + (p2 === 2 ? 60 : 0);
  }
  function after(st, t) { const own = {}; DEEDS.forEach((i) => { if (st.own[i]) own[i] = { p: st.own[i].p, m: st.own[i].m }; }); t.gl.forEach((i) => { own[i].p = t.t; }); t.wl.forEach((i) => { own[i].p = t.f; }); return own; }
  // Lợi của từng bên nếu đổi; bên kia mạnh lên thì mình cũng thiệt một phần.
  function gains(st, t) {
    const now = st.own, nw = after(st, t), df = landValue(st, nw, t.f) - landValue(st, now, t.f), dt = landValue(st, nw, t.t) - landValue(st, now, t.t), fear = alive(st).length > 2 ? 0.25 : 0.6;
    return { f: df + t.wc - t.gc - fear * Math.max(0, dt), t: dt + t.gc - t.wc - fear * Math.max(0, df) };
  }
  // Tiền nên giữ lại: theo tiền thuê có thể phải trả trong 2–12 ô tới.
  function reserve(st, s, lv) {
    if (lv === 1) return 0;
    if (lv === 2) return 200;
    let sum = 0, top = 0;
    for (let d = 2; d <= 12; d++) {
      const i = (st.pos[s] + d) % SIZE, o = st.own[i];
      if (o && o.p !== s) { const r = rentOf(st, i, d); sum += r * (6 - Math.abs(7 - d)) / 36; top = Math.max(top, r); }
    }
    return Math.max(70, Math.round(sum * 1.4 + top * 0.35));
  }
  function bidMax(st, s, i, lv, rng) {
    const own = {}; DEEDS.forEach((j) => { if (st.own[j]) own[j] = st.own[j]; });
    const before = landValue(st, own, s); own[i] = { p: s, m: 0 };
    let v = landValue(st, own, s) - before;
    if (lv === 3) alive(st).forEach((p) => { if (p !== s && BOARD[i].k === 'land' && countOf(st, i, p) === mates(i).length - 1) v += BOARD[i].price * 0.5; }); // chặn người sắp đủ nhóm
    v *= lv === 1 ? 0.55 + rng() * 0.3 : lv === 2 ? 0.85 : 0.95;
    return Math.floor(Math.min(v, st.cash[s] - (lv === 1 ? 0 : reserve(st, s, lv) * 0.6)));
  }
  function findTrade(st, s, lv, rng) {
    let best = null;
    const mine = holdings(st, s).filter((i) => !built(st, i));
    alive(st).forEach((p) => {
      if (p === s) return;
      const key = s + '>' + p;
      if (st.ask[key] != null && st.round - st.ask[key] < 4) return;
      const theirs = holdings(st, p).filter((i) => !built(st, i));
      theirs.forEach((w) => {
        if (BOARD[w].k === 'power' || !countOf(st, w, s)) return;
        const need = countOf(st, w, s) === mates(w).length - 1;
        if (!need && BOARD[w].k === 'land') return;
        [null].concat(mine.filter((g) => mates(g) !== mates(w))).forEach((g) => {
          const t = { f: s, t: p, gl: g == null ? [] : [g], gc: 0, wl: [w], wc: 0 }, x = gains(st, t);
          const c = Math.ceil((30 - x.t) / 10) * 10;
          if (c > 0) t.gc = c; else t.wc = Math.min(-c, Math.floor(st.cash[p] * 0.4 / 10) * 10);
          if (!t.gl.length && !t.gc) return;
          if (t.gc > st.cash[s] - (lv === 3 ? 100 : 200)) return;
          const y = gains(st, t);
          if (y.f > 40 && y.t >= 20 && (!best || y.f > best.v)) best = { v: y.f, m: { k: 'trade', t: p, gl: t.gl, gc: t.gc, wl: t.wl, wc: t.wc } };
        });
      });
    });
    return best && best.m;
  }
  function bot(st, seat, rng, level) {
    const lv = level || 3, R = rng || (() => 0.5), cash = st.cash[seat];
    if (st.debts.length) return { k: 'auto' };
    if (st.trade) { const g = gains(st, st.trade).t; return { k: g > (lv === 1 ? -40 : lv === 2 ? 0 : 15) ? 'yes' : 'no' }; }
    if (st.auc) {
      const a = st.auc, next = a.bid ? a.bid + 10 : a.min, top = bidMax(st, seat, a.i, lv, () => 0.5);
      if (next > top) return { k: 'pass' };
      return { k: 'bid', v: Math.min(top, a.bid ? a.bid + (top - a.bid > 90 ? 30 : 10) : a.min) };
    }
    if (st.phase === 'buy') {
      const f = st.offer;
      if (cash < f.v) {
        if (lv === 3 && countOf(st, f.i, seat) === mates(f.i).length - 1 && BOARD[f.i].k === 'land') { const m = holdings(st, seat).filter((i) => !whyNot(st, seat, 'mort', i) && mates(i) !== mates(f.i))[0]; if (m != null) return { k: 'mort', i: m }; }
        return { k: 'skip' };
      }
      if (lv === 1) return { k: R() < 0.6 ? 'buy' : 'skip' };
      if (lv === 2) return { k: cash - f.v >= 120 ? 'buy' : 'skip' };
      const key = countOf(st, f.i, seat) > 0 || alive(st).some((p) => p !== seat && countOf(st, f.i, p) === mates(f.i).length - 1);
      return { k: cash - f.v >= reserve(st, seat, 3) * (key ? 0.2 : 0.55) ? 'buy' : 'skip' };
    }
    // Lượt của mình: xây, chuộc, đổi đất, rồi mới đổ.
    const keep = reserve(st, seat, lv);
    const can = holdings(st, seat).filter((i) => !whyNot(st, seat, 'build', i) && cash - houseCost(i) >= keep);
    if (can.length && (lv > 1 || R() < 0.35)) {
      const score = (i) => { const h = st.own[i].h; return (landRent(i, h + 1) - (h ? landRent(i, h) : BOARD[i].base * 2)) / houseCost(i); };
      return { k: 'build', i: lv === 1 ? can[Math.floor(R() * can.length)] : can.sort((a, b) => score(b) - score(a))[0] };
    }
    const lift = holdings(st, seat).filter((i) => !whyNot(st, seat, 'lift', i) && cash - liftOf(i) >= keep + (fullGroup(st, i, seat) ? 0 : 250));
    if (lift.length) return { k: 'lift', i: lift.sort((a, b) => fullGroup(st, b, seat) - fullGroup(st, a, seat))[0] };
    if (lv > 1 && st.tn === 0 && R() < (lv === 3 ? 0.8 : 0.08)) { const t = findTrade(st, seat, lv, R); if (t) return t; }
    if (st.phase === 'end') return { k: 'end' };
    if (st.jail[seat]) {
      const free = DEEDS.filter((i) => !st.own[i]).length;
      if (st.keys[seat] && (free > 6 || lv < 3)) return { k: 'key' };
      if (lv === 3 && free > 10 && cash > 400) return { k: 'bail' };
    }
    return { k: 'roll' };
  }

  function view(st) {
    return { n: st.n, cash: st.cash, pos: st.pos, jail: st.jail, keys: st.keys, dead: st.dead, own: st.own, turn: st.turn, who: who(st), phase: st.phase, offer: st.offer, auc: st.auc, trade: st.trade,
      debts: st.debts, tn: st.tn, dice: st.dice, pot: st.pot, round: st.round, rounds: st.rounds, order: st.order, delta: st.delta, over: st.over, first: st.first, assets: fill(st.n, (_, i) => assets(st, i)) };
  }
  // Áp một sự kiện lên bản sao trạng thái công khai (trình duyệt vẽ lần lượt từng bước).
  function apply(v, e) {
    const s = e.s;
    if (e.t === 'dice') v.dice = e.d;
    else if (e.t === 'move') v.pos[s] = e.to;
    else if (e.t === 'cash') v.cash[s] += e.v;
    else if (e.t === 'pot') { v.cash[s] += e.v; v.pot = 0; }
    else if (e.t === 'pay') { v.cash[s] -= e.v; if (e.o >= 0) v.cash[e.o] += e.v; else v.pot += e.v; }
    else if (e.t === 'buy') { v.cash[s] -= e.v; v.own[e.i] = { p: s, h: 0, m: 0 }; }
    else if (e.t === 'build') { v.cash[s] -= e.v; v.own[e.i].h = e.h; }
    else if (e.t === 'raze') { v.cash[s] += e.v; v.own[e.i].h = e.h; }
    else if (e.t === 'mort') { v.cash[s] += e.v; v.own[e.i].m = 1; }
    else if (e.t === 'lift') { v.cash[s] -= e.v; v.own[e.i].m = 0; }
    else if (e.t === 'card') { if (CARDS[e.c][e.id].key) v.keys[s]++; }
    else if (e.t === 'jail') { v.pos[s] = ISLAND; v.jail[s] = 1; }
    else if (e.t === 'stay') v.jail[s]++;
    else if (e.t === 'free') { v.jail[s] = 0; if (e.w === 'key') v.keys[s]--; }
    else if (e.t === 'deal2') { if (e.y) swap(v, { f: e.o, t: s, gl: e.gl, gc: e.gc, wl: e.wl, wc: e.wc }); }
    else if (e.t === 'dead') {
      DEEDS.forEach((i) => { const o = v.own[i]; if (o && o.p === s) { o.h = 0; if (e.o >= 0) o.p = e.o; else delete v.own[i]; } });
      v.cash[s] = 0; v.dead[s] = true; if (e.o >= 0) v.cash[e.o] += e.v;
    } else if (e.t === 'round') v.round = e.r;
  }

  const ANIM = {
    dice: 1150, move: (e) => (Math.abs(e.k) > 12 ? 1500 : 260 + 145 * Math.abs(e.k)), cash: 650, pot: 1100, pay: 850, buy: 800, build: 620, raze: 450, mort: 450, lift: 450, card: 2100, jail: 1300, stay: 800, free: 700,
    owe: 500, auc: 800, bid: 480, fold: 280, won: 700, unsold: 500, ask: 700, deal2: 1000, dead: 1500, again: 250, round: 60, over: 300,
  };
  globalThis.VST.estate = {
    id: 'cp', name: 'Cờ tỷ phú xuyên Việt', min: 2, max: 4, ANIM, BOARD, GROUPS, GROUP, CARDS, ROUNDS, SIZE, DEEDS, STOPS, POWERS, START, SALARY, FINE, ISLAND, GOISLE, REST, MAX_H, MAX_TRADE, GO_RENT, POWER_X,
    create, act, view, apply, whyNot, rentOf, landRent, mates, holdings, countOf, fullGroup, houseCost, mortOf, liftOf, assets, worth, canRaise, tradeErr, built, gains,
    turn: who,
    turnMs: (st) => (st.auc ? 20000 : st.trade ? 30000 : 45000),
    hand: () => null,
    bot: bot,
    interrupt: () => null,
    result: (st) => (st.over ? { delta: st.delta, order: st.order, leader: st.order[0] } : null),
  };
})();
