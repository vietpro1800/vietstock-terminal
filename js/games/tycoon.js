// Cờ tỷ phú chứng khoán (thuần): bàn 28 ô, mua công ty (tên đặt ra, không phải công ty thật), nâng hạng, thu cổ tức, chỉ số ngành lên xuống theo tin.
// Thiết kế riêng của ThảoChi Stock. Chỉ tính điểm trong ván. Xúc xắc và tin rút ở máy chủ (rng truyền vào), trình duyệt chỉ vẽ lại.
globalThis.VST = globalThis.VST || {};
(function () {
  const START = 700, LATER = 40, SALARY = 100, DOUBLE = 40, ROUNDS = [10, 15, 25], MAX_LEVEL = 3;
  const FEE = [0, 0.4, 1.1, 2.2], UP_COST = 0.55, FULL = 1.5, SELL = 0.75;
  const IDX_MIN = 50, IDX_MAX = 180;
  const LEVELS = ['', 'Niêm yết', 'Vốn hóa lớn', 'Đầu ngành'];
  const SECTORS = [
    { id: 'bl', name: 'Bán lẻ' }, { id: 'vl', name: 'Vật liệu' }, { id: 'cb', name: 'Cảng biển' },
    { id: 'cn', name: 'Công nghệ' }, { id: 'nl', name: 'Năng lượng' }, { id: 'nh', name: 'Ngân hàng' },
  ];
  const co = (sec, code, name, price) => ({ k: 'co', sec: sec, code: code, name: name, price: price });
  const BOARD = [
    { k: 'open', name: 'Mở cửa phiên' },
    co(0, 'CHOS', 'Chợ Sáng', 100), { k: 'news', name: 'Tin nóng' }, co(0, 'TAPH', 'Tạp Hóa Số', 120), { k: 'fee', name: 'Phí giao dịch' },
    co(1, 'RONG', 'Thép Rồng Lửa', 140), co(1, 'GACH', 'Gạch Trăm Năm', 150),
    { k: 'agm', name: 'Đại hội cổ đông' },
    co(2, 'HAUA', 'Cảng Hải Âu', 160), { k: 'news', name: 'Tin nóng' }, co(2, 'SAOK', 'Tàu Sao Khuya', 180), co(2, 'KHOL', 'Kho Lạnh Bắc Đẩu', 190),
    { k: 'flow', name: 'Khối ngoại' }, co(3, 'DOMD', 'Chip Đom Đóm', 220),
    { k: 'halt', name: 'Hạn chế giao dịch' },
    co(3, 'MAYX', 'Mây Xanh Số', 230), { k: 'news', name: 'Tin nóng' }, co(4, 'DIEU', 'Điện Gió Cánh Diều', 240), co(4, 'SONG', 'Dầu Khí Sóng Ngầm', 260),
    { k: 'fee', name: 'Phí lưu ký' }, co(4, 'NANG', 'Điện Nắng Vàng', 270),
    { k: 'etf', name: 'Cơ cấu quỹ ETF' },
    co(5, 'THOC', 'Ngân hàng Hạt Thóc', 300), { k: 'news', name: 'Tin nóng' }, co(5, 'VONG', 'Ngân hàng Cầu Vồng', 320), { k: 'flow', name: 'Khối ngoại' },
    co(5, 'DABA', 'Ngân hàng Đại Bàng', 350), { k: 'gift', name: 'Ngày trả thưởng' },
  ];
  const SIZE = BOARD.length;
  const COMPANIES = BOARD.map((b, i) => (b.k === 'co' ? i : -1)).filter((i) => i >= 0);

  // Tin nóng. x: [ngành, đổi chỉ số %] | cash: điểm cộng / trừ | per: trừ theo mỗi công ty | each: thu của mỗi người | go: tới ô.
  const NEWS = [
    { s: 'Sức mua cuối năm tăng vọt, cổ phiếu bán lẻ dậy sóng.', x: [0, 25] },
    { s: 'Chợ vắng khách, ngành bán lẻ hụt hơi.', x: [0, -20] },
    { s: 'Khởi công loạt cầu đường, vật liệu cháy hàng.', x: [1, 25] },
    { s: 'Giá quặng rơi mạnh, ngành vật liệu chững lại.', x: [1, -20] },
    { s: 'Tàu xếp hàng chờ vào cảng, cước tăng liên tiếp.', x: [2, 25] },
    { s: 'Bão lớn, cảng biển tạm nghỉ.', x: [2, -20] },
    { s: 'Đơn hàng chip kín tới năm sau.', x: [3, 30] },
    { s: 'Bong bóng công nghệ xì hơi.', x: [3, -25] },
    { s: 'Nắng gió thuận lợi, điện sạch bán được giá.', x: [4, 25] },
    { s: 'Giá dầu lao dốc, ngành năng lượng hạ nhiệt.', x: [4, -20] },
    { s: 'Tín dụng tăng tốc, ngân hàng báo lãi đậm.', x: [5, 20] },
    { s: 'Nợ xấu tăng, ngành ngân hàng bị bán tháo.', x: [5, -20] },
    { s: '{p} chốt lời đúng đỉnh.', cash: 100 },
    { s: '{p} mua đuổi giá trần rồi kẹt hàng.', cash: -80 },
    { s: 'Kiểm toán đột xuất: {p} nộp 25 điểm cho mỗi công ty đang giữ.', per: 25 },
    { s: 'Sinh nhật {p}: mỗi người chơi khác mừng 30 điểm.', each: 30 },
    { s: '{p} được mời dự đại hội cổ đông.', go: 7 },
    { s: '{p} về vạch mở cửa phiên, nhận lương mới.', go: 0 },
  ];

  const fill = (n, f) => Array.from({ length: n }, f);
  const round5 = (x) => Math.max(5, Math.round(x / 5) * 5);

  function create(o) {
    const n = o.n || 4;
    const st = { n: n, cash: fill(n, () => START), pos: fill(n, () => 0), halt: fill(n, () => 0), dead: fill(n, () => false), deadAt: [],
      own: {}, idx: SECTORS.map(() => 100), turn: 0, first: 0, phase: 'roll', offer: null, round: 1, rounds: ROUNDS.indexOf(o.rounds) >= 0 ? o.rounds : 15,
      again: 0, dice: null, order: [], delta: fill(n, () => 0), over: false, ev: [] };
    st.first = o.leader != null && o.leader >= 0 ? o.leader % n : Math.floor(o.rng() * n);
    st.turn = st.first;
    st.cash = fill(n, (_, i) => START + LATER * ((i - st.first + n) % n)); // đi sau được bù điểm
    return st;
  }

  // Giá mua, phí nâng hạng, cổ tức phải trả, giá bán lại của ô công ty (theo chỉ số ngành hiện tại).
  const idxOf = (st, i) => st.idx[BOARD[i].sec] / 100;
  const priceOf = (st, i) => round5(BOARD[i].price * idxOf(st, i));
  const upCost = (st, i) => round5(BOARD[i].price * UP_COST * idxOf(st, i));
  function fullSector(st, i) {
    const o = st.own[i];
    return !!o && COMPANIES.filter((j) => BOARD[j].sec === BOARD[i].sec).every((j) => st.own[j] && st.own[j].p === o.p);
  }
  function feeOf(st, i) {
    const o = st.own[i];
    return o ? round5(BOARD[i].price * FEE[o.l] * idxOf(st, i) * (fullSector(st, i) ? FULL : 1)) : 0;
  }
  function worth(st, i) { // giá trị đang nắm (tính vào tổng tài sản)
    const o = st.own[i];
    return o ? round5(BOARD[i].price * (1 + UP_COST * (o.l - 1)) * idxOf(st, i)) : 0;
  }
  const sellPrice = (st, i) => round5(worth(st, i) * SELL);
  const holdings = (st, s) => COMPANIES.filter((i) => st.own[i] && st.own[i].p === s);
  const assets = (st, s) => (st.dead[s] ? 0 : st.cash[s] + holdings(st, s).reduce((a, i) => a + worth(st, i), 0));
  const alive = (st) => fill(st.n, (_, i) => i).filter((i) => !st.dead[i]);

  function act(st, seat, move, rng) {
    if (st.over) return { err: 'Ván đã xong.' };
    if (st.turn !== seat) return { err: 'Chưa đến lượt bạn.' };
    const k = move && move.k, ev = [];
    if (k === 'sell') {
      const i = move.i;
      if (!st.own[i] || st.own[i].p !== seat) return { err: 'Bạn không giữ công ty này.' };
      sell(st, seat, i, ev);
      return { ev: ev };
    }
    if (k === 'roll') {
      if (st.phase !== 'roll') return { err: 'Bạn đã đổ xúc xắc rồi.' };
      const a = 1 + Math.floor(rng() * 6), b = 1 + Math.floor(rng() * 6);
      st.dice = [a, b];
      ev.push({ t: 'dice', s: seat, d: [a, b] });
      const from = st.pos[seat], to = (from + a + b) % SIZE;
      if (a === b) { st.cash[seat] += DOUBLE; ev.push({ t: 'cash', s: seat, v: DOUBLE, why: 'Đổ đôi' }); }
      moveTo(st, seat, to, ev, a + b);
      land(st, seat, ev, rng, 0);
      if (!st.offer) endTurn(st, ev);
      return { ev: ev };
    }
    if (st.phase !== 'offer') return { err: 'Hãy đổ xúc xắc trước.' };
    if (k === 'skip') { st.offer = null; endTurn(st, ev); return { ev: ev }; }
    if (k === 'buy') {
      const f = st.offer;
      if (st.cash[seat] < f.v) return { err: 'Chưa đủ điểm, bán bớt công ty hoặc bỏ qua.' };
      st.cash[seat] -= f.v;
      if (f.k === 'buy') st.own[f.i] = { p: seat, l: 1 }; else st.own[f.i].l++;
      ev.push({ t: f.k, s: seat, i: f.i, v: f.v, l: st.own[f.i].l });
      st.offer = null;
      endTurn(st, ev);
      return { ev: ev };
    }
    return { err: 'Nước đi không hợp lệ.' };
  }
  function moveTo(st, seat, to, ev, steps) {
    const from = st.pos[seat];
    st.pos[seat] = to;
    ev.push({ t: 'move', s: seat, from: from, to: to, n: steps || 0 });
    if (to < from || (steps && to === from)) {
      st.cash[seat] += SALARY;
      ev.push({ t: 'cash', s: seat, v: SALARY, why: 'Lương phiên mới' });
    }
  }
  function land(st, seat, ev, rng, depth) {
    const i = st.pos[seat], b = BOARD[i];
    if (b.k === 'co') {
      const o = st.own[i];
      if (!o) offer(st, seat, 'buy', i, priceOf(st, i));
      else if (o.p === seat) { if (o.l < MAX_LEVEL) offer(st, seat, 'up', i, upCost(st, i)); }
      else pay(st, seat, feeOf(st, i), o.p, 'Cổ tức ' + b.code, ev);
      return;
    }
    if (b.k === 'fee') {
      const v = i === 4 ? 60 : 20 + 15 * holdings(st, seat).length;
      pay(st, seat, v, -1, b.name, ev);
    } else if (b.k === 'agm') {
      const v = round5(holdings(st, seat).reduce((a, j) => a + feeOf(st, j) * 0.4, 0));
      if (holdings(st, seat).length) { st.cash[seat] += v; ev.push({ t: 'cash', s: seat, v: v, why: 'Cổ tức từ các công ty của mình' }); }
    } else if (b.k === 'halt') {
      st.halt[seat] = 1;
      ev.push({ t: 'halt', s: seat });
    } else if (b.k === 'gift') {
      st.cash[seat] += 80;
      ev.push({ t: 'cash', s: seat, v: 80, why: 'Thưởng cuối năm' });
    } else if (b.k === 'flow') {
      shift(st, Math.floor(rng() * SECTORS.length), 15, 'Khối ngoại mua ròng', ev);
    } else if (b.k === 'etf') {
      let hi = 0, lo = 0;
      st.idx.forEach((v, j) => { if (v > st.idx[hi]) hi = j; if (v <= st.idx[lo]) lo = j; });
      shift(st, hi, -15, 'Quỹ ETF bán bớt', ev);
      if (lo !== hi) shift(st, lo, 25, 'Quỹ ETF mua thêm', ev);
    } else if (b.k === 'news') {
      const id = Math.floor(rng() * NEWS.length), nw = NEWS[id];
      ev.push({ t: 'news', s: seat, id: id });
      if (nw.x) shift(st, nw.x[0], nw.x[1], '', ev);
      if (nw.cash > 0) { st.cash[seat] += nw.cash; ev.push({ t: 'cash', s: seat, v: nw.cash, why: '' }); }
      if (nw.cash < 0) pay(st, seat, -nw.cash, -1, 'Tin nóng', ev);
      if (nw.per && holdings(st, seat).length) pay(st, seat, nw.per * holdings(st, seat).length, -1, 'Kiểm toán', ev);
      if (nw.each) alive(st).forEach((p) => { if (p !== seat) pay(st, p, nw.each, seat, 'Mừng sinh nhật', ev); });
      if (nw.go != null && depth < 1) { moveTo(st, seat, nw.go, ev, 0); land(st, seat, ev, rng, depth + 1); }
    }
  }
  function shift(st, sec, pct, why, ev) {
    const old = st.idx[sec];
    st.idx[sec] = Math.max(IDX_MIN, Math.min(IDX_MAX, old + pct));
    ev.push({ t: 'idx', x: sec, from: old, to: st.idx[sec], why: why });
  }
  function offer(st, seat, k, i, v) {
    // Bán hết công ty khác cũng không đủ thì khỏi hỏi.
    const can = st.cash[seat] + holdings(st, seat).filter((j) => j !== i).reduce((a, j) => a + sellPrice(st, j), 0);
    if (can < v) return;
    st.offer = { k: k, i: i, v: v };
    st.phase = 'offer';
  }
  function sell(st, seat, i, ev) {
    const v = sellPrice(st, i);
    delete st.own[i];
    st.cash[seat] += v;
    ev.push({ t: 'sell', s: seat, i: i, v: v });
    if (st.offer && st.offer.i === i) st.offer = null;
    if (st.phase === 'offer' && !st.offer) endTurn(st, ev);
  }
  // Trả điểm; thiếu thì tự bán công ty (bán ít nhất có thể), hết công ty vẫn thiếu thì phá sản.
  function pay(st, seat, v, to, why, ev) {
    while (st.cash[seat] < v) {
      const h = holdings(st, seat);
      if (!h.length) break;
      const need = v - st.cash[seat];
      const enough = h.filter((i) => sellPrice(st, i) >= need).sort((a, b) => sellPrice(st, a) - sellPrice(st, b));
      const i = enough.length ? enough[0] : h.sort((a, b) => sellPrice(st, b) - sellPrice(st, a))[0];
      const got = sellPrice(st, i);
      delete st.own[i];
      st.cash[seat] += got;
      ev.push({ t: 'sell', s: seat, i: i, v: got, f: 1 });
    }
    const real = Math.min(v, st.cash[seat]);
    st.cash[seat] -= real;
    if (to >= 0) st.cash[to] += real;
    ev.push({ t: 'pay', s: seat, o: to, v: real, why: why });
    if (real < v) {
      st.dead[seat] = true;
      st.deadAt.push(seat);
      st.offer = null;
      ev.push({ t: 'dead', s: seat });
    }
  }
  function endTurn(st, ev) {
    st.phase = 'roll';
    st.offer = null;
    if (alive(st).length <= 1) return finish(st, ev);
    for (let guard = 0; guard < st.n * 3; guard++) {
      st.turn = (st.turn + 1) % st.n;
      if (st.turn === st.first) {
        st.round++;
        if (st.round > st.rounds) { st.round = st.rounds; return finish(st, ev); }
        ev.push({ t: 'round', r: st.round });
      }
      if (st.dead[st.turn]) continue;
      if (st.halt[st.turn]) { st.halt[st.turn] = 0; ev.push({ t: 'miss', s: st.turn }); continue; }
      return;
    }
  }
  function finish(st, ev) {
    const seats = fill(st.n, (_, i) => i);
    st.order = seats.filter((s) => !st.dead[s]).sort((a, b) => assets(st, b) - assets(st, a)).concat(st.deadAt.slice().reverse());
    const pts = { 2: [2, -2], 3: [3, 0, -3], 4: [4, 1, -1, -4] }[st.n];
    st.order.forEach((s, i) => { st.delta[s] = pts[i]; });
    st.over = true; st.turn = -1;
    ev.push({ t: 'over' });
  }

  // level: 1 dễ (mua theo hứng), 2 vừa (giữ lại một khoản cố định), 3 khó (cân nhắc cổ tức phải trả phía trước và việc gom đủ ngành).
  function bot(st, seat, rng, level) {
    const lv = level || 3;
    if (st.phase === 'roll') return { k: 'roll' };
    const f = st.offer;
    if (!f) return { k: 'skip' };
    if (lv === 1 && rng) return { k: st.cash[seat] >= f.v && rng() < 0.55 ? 'buy' : 'skip' };
    if (lv === 2) return { k: st.cash[seat] - f.v >= 200 ? 'buy' : 'skip' };
    // Giữ lại đủ điểm cho cú trả cổ tức đắt nhất có thể gặp trong 2–12 ô tới (nửa mức cao nhất).
    let worst = 0;
    for (let d = 2; d <= 12; d++) {
      const i = (st.pos[seat] + d) % SIZE;
      if (st.own[i] && st.own[i].p !== seat) worst = Math.max(worst, feeOf(st, i));
    }
    const lateGame = st.rounds - st.round <= 1;
    const same = COMPANIES.filter((j) => BOARD[j].sec === BOARD[f.i].sec && j !== f.i);
    const completes = same.every((j) => st.own[j] && st.own[j].p === seat);
    const keep = Math.max(completes ? 30 : 70, worst * (completes ? 0.35 : 0.6));
    if (lateGame && f.k === 'up') return { k: st.cash[seat] >= f.v ? 'buy' : 'skip' };
    return { k: st.cash[seat] - f.v >= keep ? 'buy' : 'skip' };
  }

  function view(st) {
    return { cash: st.cash, pos: st.pos, halt: st.halt, dead: st.dead, own: st.own, idx: st.idx, turn: st.turn, phase: st.phase, offer: st.offer,
      round: st.round, rounds: st.rounds, dice: st.dice, order: st.order, delta: st.delta, over: st.over, n: st.n, first: st.first,
      assets: fill(st.n, (_, i) => assets(st, i)) };
  }
  // Áp một sự kiện lên bản sao trạng thái công khai (trình duyệt dùng để vẽ lần lượt từng bước).
  function apply(v, e) {
    if (e.t === 'dice') v.dice = e.d;
    else if (e.t === 'move') v.pos[e.s] = e.to;
    else if (e.t === 'cash') v.cash[e.s] += e.v;
    else if (e.t === 'buy') { v.cash[e.s] -= e.v; v.own[e.i] = { p: e.s, l: 1 }; }
    else if (e.t === 'up') { v.cash[e.s] -= e.v; if (v.own[e.i]) v.own[e.i].l = e.l; }
    else if (e.t === 'sell') { v.cash[e.s] += e.v; delete v.own[e.i]; }
    else if (e.t === 'pay') { v.cash[e.s] -= e.v; if (e.o >= 0) v.cash[e.o] += e.v; }
    else if (e.t === 'idx') v.idx[e.x] = e.to;
    else if (e.t === 'dead') v.dead[e.s] = true;
    else if (e.t === 'halt') v.halt[e.s] = 1;
    else if (e.t === 'miss') v.halt[e.s] = 0;
    else if (e.t === 'round') v.round = e.r;
  }

  const ANIM = { dice: 800, move: 1100, cash: 700, buy: 900, up: 900, sell: 700, pay: 1000, idx: 800, news: 1700, dead: 1300, halt: 900, miss: 700, round: 300, over: 300 };
  globalThis.VST.tycoon = {
    id: 'ty', name: 'Cờ tỷ phú chứng khoán', min: 2, max: 4, ANIM, BOARD, SECTORS, NEWS, LEVELS, ROUNDS, SIZE, COMPANIES, START, LATER, SALARY, DOUBLE, SELL, FEE, UP_COST, FULL, MAX_LEVEL,
    create, act, view, apply, priceOf, upCost, feeOf, worth, sellPrice, holdings, assets, fullSector,
    turn: (st) => st.turn,
    hand: () => null,
    bot: (st, seat, rng, level) => bot(st, seat, rng, level),
    interrupt: () => null,
    result: (st) => (st.over ? { delta: st.delta, order: st.order, leader: st.order[0] } : null),
  };
})();
