// Luật Tiến lên miền Nam (thuần): chia bài, kiểm nước đi, chặt, về nhất, tới trắng, cóng, thối 2 và máy đánh. Không chạm giao diện hay mạng.
// Trạng thái st chứa bài của mọi người nên chỉ nằm ở máy chủ (hoặc trong trang khi chơi với máy); người khác chỉ thấy view(st).
globalThis.VST = globalThis.VST || {};
(function () {
  const C = globalThis.VST.cards;
  const TWO = 12;
  const RANK_POINTS = [3, 1, -1, -3];
  const INSTANT = 4;     // tới trắng: mỗi người còn lại trả 4 điểm
  const CONG = 2;        // cóng: trả thêm 2 điểm cho người nhất
  const TYPE_NAMES = { single: 'rác', pair: 'đôi', triple: 'sám', straight: 'sảnh', four: 'tứ quý', dt: 'đôi thông' };

  // Nhận dạng bộ bài: { type, n, top, cards } hoặc null.
  function classify(cards) {
    if (!cards || !cards.length) return null;
    const a = C.asc(cards), n = a.length, r = a.map(C.rank), top = a[n - 1];
    const mk = (type) => ({ type: type, n: n, top: top, cards: a });
    if (r.every((x) => x === r[0])) return n <= 4 ? mk(['single', 'pair', 'triple', 'four'][n - 1]) : null;
    if (r[n - 1] === TWO) return null; // sảnh, đôi thông không được có 2
    if (n >= 3 && r.every((x, i) => i === 0 || x === r[i - 1] + 1)) return mk('straight');
    if (n >= 6 && n % 2 === 0) {
      for (let i = 0; i < n; i += 2) if (r[i] !== r[i + 1] || (i > 0 && r[i] !== r[i - 1] + 1)) return null;
      return mk('dt');
    }
    return null;
  }
  const isTwos = (m) => !!m && C.rank(m.top) === TWO;
  const isBomb = (m) => !!m && (m.type === 'four' || m.type === 'dt');

  // Bộ a có đè được bộ b trên bàn không.
  function beats(a, b) {
    if (!a || !b) return false;
    if (a.type === b.type && a.n === b.n) return a.top > b.top;
    if (b.type === 'single' && isTwos(b)) return isBomb(a);
    if (b.type === 'pair' && isTwos(b)) return a.type === 'four' || (a.type === 'dt' && a.n >= 8);
    if (b.type === 'dt' && a.type === 'dt') return a.n > b.n;
    if (b.type === 'dt' && b.n === 6) return a.type === 'four';
    if (b.type === 'four') return a.type === 'dt' && a.n >= 8;
    return false;
  }
  const isChop = (a, b) => beats(a, b) && isBomb(a) && (isTwos(b) || isBomb(b));
  // Điểm phạt của bộ vừa bị chặt.
  function chopValue(m) {
    if (isTwos(m)) return m.cards.reduce((s, c) => s + (C.isRed(c) ? 2 : 1), 0);
    if (m.type === 'four') return 4;
    return m.n >= 8 ? 5 : 3;
  }

  // Tới trắng: tên kiểu thắng hoặc ''.
  function instant(hand) {
    const cnt = counts(hand);
    if (cnt[TWO] === 4) return 'Tứ quý 2';
    let run = true;
    for (let r = 0; r < TWO; r++) if (!cnt[r]) run = false;
    if (run) return 'Sảnh rồng';
    let streak = 0, pairs = 0;
    for (let r = 0; r < 13; r++) {
      pairs += Math.floor(cnt[r] / 2);
      if (r < TWO) { streak = cnt[r] >= 2 ? streak + 1 : 0; if (streak >= 5) return 'Năm đôi thông'; }
    }
    return pairs >= 6 ? 'Sáu đôi' : '';
  }
  function counts(hand) {
    const cnt = new Array(13).fill(0);
    hand.forEach((c) => { cnt[C.rank(c)]++; });
    return cnt;
  }

  // Ván mới. o: { rng, leader (người nhất ván trước, null = ván đầu), hands (kiểm thử) }.
  function create(o) {
    let hands = o.hands;
    if (!hands) {
      const d = C.shuffle(C.deck(), o.rng);
      hands = [0, 1, 2, 3].map((i) => C.asc(d.slice(i * 13, i * 13 + 13)));
    } else hands = hands.map(C.asc);
    const n = hands.length;
    const first = o.leader == null || o.leader < 0;
    let lead = first ? 0 : o.leader;
    let low = -1;
    if (first) {
      low = Math.min.apply(null, hands.map((h) => h[0]));
      lead = hands.findIndex((h) => h[0] === low);
    }
    const st = { n: n, hands: hands, turn: lead, table: null, passed: fill(n, false), played: fill(n, false), out: [], cong: [],
      must: low, pot: null, delta: fill(n, 0), over: false, win: '', seen: [], ev: [] };
    // Tới trắng: nhiều người cùng có thì người đi trước được tính.
    for (let i = 0; i < n; i++) {
      const s = (lead + i) % n, name = instant(hands[s]);
      if (name) {
        st.over = true; st.win = name; st.out = [s]; st.turn = -1;
        for (let k = 0; k < n; k++) st.delta[k] = k === s ? INSTANT * (n - 1) : -INSTANT;
        for (let k = 1; k < n; k++) st.out.push((s + k) % n);
        st.ev.push({ t: 'instant', s: s, name: name, c: hands[s] });
        st.ev.push({ t: 'over' });
        break;
      }
    }
    return st;
  }
  const fill = (n, v) => Array.from({ length: n }, () => v);
  const active = (st, s) => st.out.indexOf(s) < 0 && st.cong.indexOf(s) < 0;

  // Vì sao chưa đánh được bộ này ('' = đánh được).
  function check(st, seat, cards) {
    if (st.over) return 'Ván đã xong.';
    if (!active(st, seat)) return 'Bạn đã hết bài.';
    if (!C.owns(st.hands[seat], cards)) return 'Bài không hợp lệ.';
    return checkMove(st, seat, cards);
  }
  // Như check nhưng chỉ cần thông tin công khai + lá định đánh (trình duyệt dùng để mờ nút).
  function checkMove(st, seat, cards) {
    const m = classify(cards);
    if (!m) return 'Các lá này không thành bộ.';
    const free4 = !!st.table && st.table.by !== seat && m.type === 'dt' && m.n >= 8 && isChop(m, st.table);
    if (st.turn !== seat && !free4) return 'Chưa đến lượt bạn.';
    if (st.passed[seat] && !free4) return 'Bạn đã bỏ lượt vòng này.';
    if (!st.table) {
      if (st.must >= 0 && m.cards.indexOf(st.must) < 0) return 'Ván đầu phải đánh bộ có ' + C.spoken(st.must) + '.';
      return '';
    }
    return beats(m, st.table) ? '' : 'Bộ này không đè được bài trên bàn.';
  }

  function act(st, seat, move) {
    if (move && move.k === 'pass') return pass(st, seat);
    if (move && move.k === 'play') return play(st, seat, move.c);
    return { err: 'Nước đi không hợp lệ.' };
  }
  function play(st, seat, cards) {
    const err = check(st, seat, cards);
    if (err) return { err: err };
    const m = classify(cards), ev = [];
    const chop = st.table && isChop(m, st.table);
    ev.push({ t: 'play', s: seat, c: m.cards, k: m.type });
    if (chop) {
      const v = chopValue(st.table), y = st.table.by;
      st.pot = { v: v + (st.pot && st.pot.to === y ? st.pot.v : 0), from: y, to: seat };
      ev.push({ t: 'chop', s: seat, o: y, v: st.pot.v });
    }
    st.hands[seat] = C.without(st.hands[seat], m.cards);
    st.table = { type: m.type, n: m.n, top: m.top, cards: m.cards, by: seat };
    st.played[seat] = true;
    st.seen = st.seen.concat(m.cards);
    st.must = -1;
    if (!st.hands[seat].length) finish(st, seat, ev);
    if (!st.over) advance(st, seat, ev);
    return { ev: ev };
  }
  function pass(st, seat) {
    if (st.over) return { err: 'Ván đã xong.' };
    if (st.turn !== seat) return { err: 'Chưa đến lượt bạn.' };
    if (!st.table) return { err: 'Bạn đang cầm cái, phải đánh một bộ.' };
    st.passed[seat] = true;
    const ev = [{ t: 'pass', s: seat }];
    advance(st, seat, ev);
    return { ev: ev };
  }
  function advance(st, seat, ev) {
    const by = st.table.by;
    for (let i = 1; i <= st.n; i++) {
      const c = (seat + i) % st.n;
      if (c === by) { if (active(st, c)) return newTrick(st, c, ev); continue; }
      if (active(st, c) && !st.passed[c]) { st.turn = c; return; }
    }
    // Người vừa đè đã hết bài và mọi người đều bỏ lượt: người ngồi kế tiếp còn bài được cầm cái.
    for (let i = 1; i <= st.n; i++) {
      const c = (by + i) % st.n;
      if (active(st, c)) return newTrick(st, c, ev);
    }
  }
  function newTrick(st, lead, ev) {
    settlePot(st);
    st.table = null;
    st.passed = fill(st.n, false);
    st.turn = lead;
    ev.push({ t: 'trick', s: lead });
  }
  function settlePot(st) {
    if (!st.pot) return;
    st.delta[st.pot.to] += st.pot.v;
    st.delta[st.pot.from] -= st.pot.v;
    st.pot = null;
  }
  function finish(st, seat, ev) {
    st.out.push(seat);
    ev.push({ t: 'finish', s: seat, r: st.out.length });
    if (st.out.length === 1) {
      for (let i = 1; i < st.n; i++) {
        const c = (seat + i) % st.n;
        if (!st.played[c]) { st.cong.push(c); ev.push({ t: 'cong', s: c }); }
      }
    }
    const left = [];
    for (let i = 0; i < st.n; i++) if (active(st, i)) left.push(i);
    if (left.length > 1) return;
    settlePot(st);
    const last = left.concat(st.cong);
    const order = st.out.concat(last);
    const first = order[0];
    order.forEach((s, i) => { st.delta[s] += st.n === 4 ? RANK_POINTS[i] : (i === 0 ? st.n - 1 : -1); });
    st.cong.forEach((s) => { st.delta[s] -= CONG; st.delta[first] += CONG; });
    last.forEach((s) => {
      const twos = st.hands[s].filter((c) => C.rank(c) === TWO);
      const v = twos.reduce((a, c) => a + (C.isRed(c) ? 2 : 1), 0);
      if (v) { st.delta[s] -= v; st.delta[first] += v; ev.push({ t: 'rot', s: s, c: twos, v: v }); }
    });
    st.out = order;
    st.over = true;
    st.turn = -1;
    ev.push({ t: 'over' });
  }

  // ---------- Máy đánh ----------
  // Chỉ dùng bài của chính mình và thông tin công khai (v = view), không nhìn bài người khác.
  function groups(hand) {
    const g = Array.from({ length: 13 }, () => []);
    C.asc(hand).forEach((c) => { g[C.rank(c)].push(c); });
    return g;
  }
  // Mọi cách ra bài đáng xét (mỗi bậc lấy chất nhỏ nhất, riêng lá cao nhất thử mọi chất).
  function options(hand, table) {
    const g = groups(hand), out = [];
    const add = (cards) => { const m = classify(cards); if (m && (!table || beats(m, table))) out.push(m); };
    for (let r = 0; r < 13; r++) {
      const a = g[r];
      a.forEach((c) => add([c]));
      for (let j = 1; j < a.length; j++) add([a[0], a[j]]);
      if (a.length === 4) add([a[1], a[2]]);
      if (a.length >= 3) { add(a.slice(0, 3)); if (a.length === 4) { add(a.slice(1)); add(a); } }
    }
    for (let s = 0; s < TWO; s++) {
      for (let e = s; e < TWO && g[e].length; e++) {
        if (e - s >= 2) {
          const body = [];
          for (let r = s; r < e; r++) body.push(g[r][0]);
          g[e].forEach((c) => add(body.concat(c)));
        }
      }
      for (let e = s; e < TWO && g[e].length >= 2; e++) {
        if (e - s >= 2) {
          const body = [];
          for (let r = s; r < e; r++) body.push(g[r][0], g[r][1]);
          for (let j = 1; j < g[e].length; j++) add(body.concat(g[e][0], g[e][j]));
        }
      }
    }
    return out;
  }
  // Ước lượng số lượt cần để hết bài; lá lẻ nhỏ khó đi hơn lá to.
  // hi (tùy chọn) = những lá chưa thấy ngoài tay mình, để biết lá của mình còn bị đè nhiều hay ít.
  function turnsLeft(hand, hi) {
    return Math.min(split(hand, true, hi), split(hand, false, hi));
  }
  // Nhớ bài: tỷ lệ lá chưa ra còn lớn hơn lá c (0 = không ai đè được nữa).
  function risk(c, hi) {
    let k = 0;
    for (let i = 0; i < hi.length; i++) if (hi[i] > c) k++;
    return hi.length ? k / hi.length : 0;
  }
  function split(hand, straightsFirst, hi) {
    const one = (c) => (hi ? 0.35 + 0.95 * Math.sqrt(risk(c, hi)) : C.rank(c) === TWO ? 0.35 : C.rank(c) >= 10 ? 0.8 : C.rank(c) >= 7 ? 1.05 : 1.2);
    const g = groups(hand);
    let t = 0;
    for (let r = 0; r < 13; r++) if (g[r].length === 4) { t += 0.4; g[r] = []; }
    const takeRuns = () => {
      for (;;) {
        let best = null;
        for (let s = 0; s < TWO; s++) {
          let e = s;
          while (e < TWO && g[e].length) e++;
          if (e - s >= 3 && (!best || e - s > best[1] - best[0])) best = [s, e];
        }
        if (!best) return;
        // Đuôi sảnh dài mà phá đôi thì cắt bớt.
        let s = best[0], e = best[1];
        while (e - s > 3 && g[e - 1].length > 1) e--;
        while (e - s > 3 && g[s].length > 1) s++;
        for (let r = s; r < e; r++) g[r].shift();
        t += 1;
      }
    };
    const takePairs = () => {
      for (let r = 0; r < 13; r++) if (g[r].length >= 2) { t += hi ? 0.4 + 0.75 * Math.sqrt(risk(g[r][1], hi)) : r === TWO ? 0.4 : r > 8 ? 0.8 : 1.05; g[r] = []; }
    };
    if (straightsFirst) { takeRuns(); takePairs(); } else { takePairs(); takeRuns(); }
    for (let r = 0; r < 13; r++) g[r].forEach((c) => { t += one(c); });
    return t;
  }
  // level: 1 dễ (thỉnh thoảng đi bừa, không nhớ bài), 2 vừa (không nhớ bài), 3 khó (nhớ mọi lá đã đánh).
  function bot(v, hand, seat, rng, level) {
    const table = v.table, lv = level || 3;
    const hi = lv >= 3 && v.seen ? C.deck().filter((c) => v.seen.indexOf(c) < 0 && hand.indexOf(c) < 0) : null;
    const others = v.count.map((n, i) => (i === seat || v.gone[i] ? 99 : n));
    const danger = Math.min.apply(null, others);
    let list = options(hand, table);
    if (!table && v.must >= 0) list = list.filter((m) => m.cards.indexOf(v.must) >= 0);
    if (v.turn !== seat || v.passed[seat]) list = list.filter((m) => m.type === 'dt' && m.n >= 8 && isChop(m, table));
    if (!list.length) return { k: 'pass' };
    if (lv === 1 && v.turn === seat && rng() < 0.3) return table && rng() < 0.4 ? { k: 'pass' } : { k: 'play', c: list[Math.floor(rng() * list.length)].cards };
    const now = turnsLeft(hand, hi);
    let best = null;
    list.forEach((m) => {
      const rest = C.without(hand, m.cards);
      let cost = rest.length ? turnsLeft(rest, hi) : -20;
      cost += C.rank(m.top) * (table ? 0.05 : 0.07);
      if (isTwos(m)) cost += rest.length > 5 ? 1.1 * m.n : 0.3;
      if (isBomb(m) && !(table && isChop(m, table)) && rest.length > 0) cost += 1.5;
      if (table && isChop(m, table)) cost -= 2.5;
      if (!table) {
        cost -= m.n * 0.12;
        if (danger === 1 && m.type === 'single' && rest.length) cost += 2.5 - C.rank(m.top) * 0.25;
        if (danger === 2 && m.type === 'pair' && rest.length) cost += 0.8;
      } else if (danger <= 2 && m.type === 'single') cost -= C.rank(m.top) * 0.12;
      if (!best || cost < best.cost) best = { m: m, cost: cost, rest: rest };
    });
    if (table && best.rest.length) {
      const chop = isChop(best.m, table);
      const loss = turnsLeft(best.rest, hi) - now;              // đánh xong tay bài tốt lên (âm) hay xấu đi
      const spend = isTwos(best.m) && best.rest.length > 6 && danger > 4;
      if (!chop && danger > 3 && (loss > 0.25 || spend) && rng() < 0.85) return { k: 'pass' };
      if (!chop && danger <= 3 && loss > 1.6) return { k: 'pass' };
    }
    return { k: 'play', c: best.m.cards };
  }
  // Mức khó: chia thử những lá chưa thấy cho người khác (ngẫu nhiên, đúng số lá mỗi người đang cầm), đánh thử tới hết ván bằng mức vừa,
  // chọn nước có điểm trung bình cao nhất. Không hề đọc bài thật của ai. sims = tổng số ván thử cho một nước.
  function think(v, hand, seat, rng, sims) {
    const table = v.table;
    const base = bot(v, hand, seat, () => 1, 3);
    if (v.turn !== seat) return base;
    let list = options(hand, table);
    if (!table && v.must >= 0) list = list.filter((m) => m.cards.indexOf(v.must) >= 0);
    if (!list.length) return { k: 'pass' };
    const hi = C.deck().filter((c) => v.seen.indexOf(c) < 0 && hand.indexOf(c) < 0);
    const ranked = list.map((m) => { const rest = C.without(hand, m.cards); return { m: m, cost: (rest.length ? turnsLeft(rest, hi) : -20) + C.rank(m.top) * 0.05 - (table ? 0 : m.n * 0.12) + (isTwos(m) ? 0.4 : 0) }; }).sort((a, b) => a.cost - b.cost);
    if (ranked[0].cost < -10) return { k: 'play', c: ranked[0].m.cards };
    const key = (mv) => (mv.k === 'pass' ? 'p' : mv.c.join());
    const cand = [base];
    ranked.slice(0, 4).forEach((x) => { const mv = { k: 'play', c: x.m.cards }; if (!cand.some((y) => key(y) === key(mv))) cand.push(mv); });
    if (table && !cand.some((y) => y.k === 'pass')) cand.push({ k: 'pass' });
    if (cand.length < 2) return base;
    const n = v.count.length, sum = cand.map(() => 0), rounds = Math.max(4, Math.floor((sims || 70) / cand.length));
    for (let k = 0; k < rounds; k++) {
      const pool = C.shuffle(hi, rng), hands = [];
      let at = 0;
      for (let i = 0; i < n; i++) { if (i === seat) hands.push(C.asc(hand)); else { hands.push(C.asc(pool.slice(at, at + v.count[i]))); at += v.count[i]; } }
      cand.forEach((mv, j) => {
        const st = { n: n, hands: hands.slice(), turn: seat, table: table, passed: v.passed.slice(), played: v.played.slice(), out: v.out.slice(), cong: v.cong.slice(),
          must: v.must, pot: null, delta: fill(n, 0), over: false, win: '', seen: [], ev: [] };
        act(st, seat, mv);
        for (let g = 0; g < 200 && !st.over && active(st, seat); g++) act(st, st.turn, bot({ turn: st.turn, table: st.table, passed: st.passed, must: -1, count: st.hands.map((h) => h.length), gone: st.hands.map((_, i) => !active(st, i)) }, st.hands[st.turn], st.turn, () => 1, 2));
        sum[j] += st.over ? st.delta[seat] : st.delta[seat] + RANK_POINTS[st.out.indexOf(seat)];
      });
    }
    let best = 0;
    sum.forEach((x, j) => { if (x > sum[best] + (j ? rounds * 0.05 : 0)) best = j; });
    return cand[best];
  }
  // Người đã bỏ lượt mà có 4 đôi thông vẫn được chặt: máy nào có thì chặt ngay.
  function interrupt(st, isBot) {
    if (st.over || !st.table || !(isTwos(st.table) || isBomb(st.table))) return null;
    for (let i = 1; i < st.n; i++) {
      const s = (st.table.by + i) % st.n;
      if (s === st.turn || !active(st, s) || !isBot(s)) continue;
      const mv = bot(view(st), st.hands[s], s, () => 0);
      if (mv.k === 'play') return { s: s, m: mv };
    }
    return null;
  }

  // Phần công khai (không có bài trên tay ai, trừ khi ván đã xong).
  function view(st) {
    return {
      turn: st.turn, table: st.table, passed: st.passed, played: st.played, must: st.must, seen: st.seen, count: st.hands.map((h) => h.length),
      gone: st.hands.map((_, i) => !active(st, i)), out: st.out, cong: st.cong, over: st.over, win: st.win,
      delta: st.delta, open: st.over ? st.hands : null,
    };
  }

  const ANIM = { play: 900, pass: 550, chop: 900, trick: 500, finish: 900, cong: 700, instant: 2500, rot: 900, over: 300, deal: 900 };
  globalThis.VST.tienlen = {
    id: 'tl', name: 'Tiến lên', min: 4, max: 4, ANIM, TYPE_NAMES, RANK_POINTS,
    create, act, view, interrupt, classify, beats, isChop, chopValue, instant, check, checkMove, options, turnsLeft,
    turn: (st) => st.turn,
    hand: (st, seat) => st.hands[seat],
    bot: (st, seat, rng, level, sims) => (level === 1 || level === 2 ? bot(view(st), st.hands[seat], seat, rng, level) : think(view(st), st.hands[seat], seat, rng, sims)),
    hint: (v, hand, seat) => bot(v, hand, seat, () => 1),
    result: (st) => (st.over ? { delta: st.delta, order: st.out, leader: st.out[0] } : null),
  };
})();
