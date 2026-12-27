// Luật Phỏm (tá lả) thuần: chia bài, bốc, ăn, đánh, hạ phỏm, gửi bài, móm, ù và máy đánh. Không chạm giao diện hay mạng.
// Trạng thái st chứa bài của mọi người và nọc nên chỉ nằm ở máy chủ (hoặc trong trang khi chơi với máy); người khác chỉ thấy view(st).
// Luật nhà đã chọn: mỗi người đúng 4 lượt; lượt 4 đánh xong thì máy tự hạ và gửi bài theo cách còn ít điểm nhất.
globalThis.VST = globalThis.VST || {};
(function () {
  const C = globalThis.VST.cards;
  const TURNS = 4;
  const U_POINTS = 5;                 // ù: mỗi người còn lại trả 5
  const PLACE = [0, 1, 2, 3];         // nhì trả 1, ba trả 2, bét trả 3 cho người nhất
  const MOM = 4;                      // móm trả 4
  const EAT = [1, 2, 3];              // ăn cây thứ 1, 2, 3
  const LAST_EAT = 4;                 // ăn cây chốt (người bị ăn đang ở lượt cuối)

  // Bậc theo Phỏm: A = 1 … K = 13 (cũng là điểm của lá).
  const val = (c) => (C.rank(c) + 2) % 13 + 1;
  const order = (a, b) => val(a) - val(b) || C.suit(a) - C.suit(b);
  const points = (cards) => cards.reduce((s, c) => s + val(c), 0);

  // Mọi phỏm có thể ghép từ các lá: ba / bốn lá cùng bậc, hoặc dây ≥ 3 lá liền nhau cùng chất.
  function melds(cards) {
    const out = [], byVal = {}, has = new Map();
    cards.forEach((c) => { (byVal[val(c)] = byVal[val(c)] || []).push(c); has.set(val(c) * 4 + C.suit(c), c); });
    Object.keys(byVal).forEach((k) => {
      const a = byVal[k];
      if (a.length >= 3) {
        if (a.length === 4) { out.push(a.slice()); for (let i = 0; i < 4; i++) out.push(a.filter((_, j) => j !== i)); } else out.push(a.slice());
      }
    });
    for (let s = 0; s < 4; s++) {
      for (let v = 1; v <= 11; v++) {
        const run = [];
        for (let e = v; e <= 13 && has.has(e * 4 + s); e++) { run.push(has.get(e * 4 + s)); if (run.length >= 3) out.push(run.slice()); }
      }
    }
    return out;
  }
  // Cách xếp phỏm tốt nhất: mọi lá đã ăn phải nằm trong phỏm, mỗi phỏm tối đa 1 lá ăn; ít điểm lẻ nhất.
  // Trả { melds, rest, pts } hoặc null nếu không xếp được lá đã ăn.
  function arrange(cards, eaten) {
    const all = melds(cards).filter((m) => m.filter((c) => eaten.indexOf(c) >= 0).length <= 1);
    let best = null;
    const total = points(cards);
    (function go(i, used, cov, pts, pick) {
      if (cov === eaten.length && (!best || pts > best.p || (pts === best.p && pick.length < best.pick.length))) best = { p: pts, pick: pick.slice() };
      for (let j = i; j < all.length; j++) {
        const m = all[j];
        if (m.some((c) => used.has(c))) continue;
        m.forEach((c) => used.add(c));
        pick.push(m);
        go(j + 1, used, cov + (m.some((c) => eaten.indexOf(c) >= 0) ? 1 : 0), pts + points(m), pick);
        pick.pop();
        m.forEach((c) => used.delete(c));
      }
    })(0, new Set(), 0, 0, []);
    if (!best) return null;
    const inMeld = new Set([].concat.apply([], best.pick));
    return { melds: best.pick, rest: cards.filter((c) => !inMeld.has(c)).sort(order), pts: total - best.p };
  }
  // Ù: 9 lá trở lên nằm trong phỏm (lá thứ 10 nếu lẻ thì đánh đi).
  function isWin(cards, eaten) {
    if (cards.length < 10) return null;
    let best = null;
    const all = melds(cards).filter((m) => m.filter((c) => eaten.indexOf(c) >= 0).length <= 1);
    (function go(i, used, cov, pick) {
      if (best) return;
      if (used.size >= 9 && cov === eaten.length) { best = pick.slice(); return; }
      for (let j = i; j < all.length; j++) {
        const m = all[j];
        if (m.some((c) => used.has(c))) continue;
        m.forEach((c) => used.add(c));
        pick.push(m);
        go(j + 1, used, cov + (m.some((c) => eaten.indexOf(c) >= 0) ? 1 : 0), pick);
        pick.pop();
        m.forEach((c) => used.delete(c));
      }
    })(0, new Set(), 0, []);
    return best;
  }
  // Hai lá có thể tiến tới một phỏm (cạ): cùng bậc, hoặc cùng chất cách nhau 1–2 bậc.
  const near = (a, b) => val(a) === val(b) || (C.suit(a) === C.suit(b) && Math.abs(val(a) - val(b)) <= 2);
  function noPairs(cards) {
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) if (near(cards[i], cards[j])) return false;
    return true;
  }

  const fill = (n, f) => Array.from({ length: n }, f);

  // Ván mới. o: { rng, n, leader (người nhất ván trước), hands, stock (kiểm thử) }.
  function create(o) {
    const n = o.n || 4;
    const lead = o.leader == null || o.leader < 0 ? Math.floor(o.rng() * n) : o.leader % n;
    let hands = o.hands, stock = o.stock;
    if (!hands) {
      const d = C.shuffle(C.deck(), o.rng);
      hands = fill(n, (_, i) => d.slice(i * 9, i * 9 + 9));
      hands[lead].push(d[n * 9]);
      stock = d.slice(n * 9 + 1, n * 9 + 1 + n * TURNS - 1); // đủ cho mỗi người 4 lượt
    }
    const st = { n: n, hands: hands.map((h) => h.slice().sort(order)), stock: stock.slice(), turn: lead, lead: lead, phase: 'discard',
      done: fill(n, () => 0), eaten: fill(n, () => []), from: fill(n, () => []), disc: fill(n, () => []), last: null,
      down: fill(n, () => null), rest: fill(n, () => null), sent: [], delta: fill(n, () => 0), order: [], over: false, win: '', ev: [] };
    for (let i = 0; i < n; i++) {
      const s = (lead + i) % n;
      if (noPairs(st.hands[s])) { declareWin(st, s, 'Ù khan', st.ev, []); return st; }
    }
    checkWin(st, lead, st.ev);
    return st;
  }
  function checkWin(st, s, ev) {
    const m = isWin(st.hands[s], st.eaten[s]);
    if (m) declareWin(st, s, 'Ù', ev, m);
    return !!m;
  }
  function declareWin(st, s, name, ev, m) {
    st.over = true; st.win = name; st.turn = -1;
    st.down[s] = m;
    // Cho cùng một người ăn 3 cây rồi người đó ù: người cho ăn đền cả làng.
    const f = st.from[s], pay = f.length === 3 && f.every((x) => x === f[0]) ? f[0] : -1;
    for (let k = 0; k < st.n; k++) {
      if (k === s) st.delta[k] += U_POINTS * (st.n - 1);
      else if (pay < 0) st.delta[k] -= U_POINTS;
      else if (k === pay) st.delta[k] -= U_POINTS * (st.n - 1);
    }
    st.order = [s];
    for (let k = 1; k < st.n; k++) st.order.push((s + k) % st.n);
    ev.push({ t: 'u', s: s, name: name, pay: pay });
    ev.push({ t: 'over' });
  }

  const canEat = (hand, eaten, card) => eaten.length < 3 && !!arrange(hand.concat(card), eaten.concat(card));
  // Các lá được phép đánh: không phải lá đã ăn, đánh xong vẫn đủ phỏm cho mọi lá đã ăn.
  function legal(hand, eaten) {
    return hand.filter((c) => eaten.indexOf(c) < 0 && (!eaten.length || !!arrange(C.without(hand, [c]), eaten)));
  }

  function act(st, seat, move) {
    if (st.over) return { err: 'Ván đã xong.' };
    if (st.turn !== seat) return { err: 'Chưa đến lượt bạn.' };
    const k = move && move.k, ev = [];
    if (k === 'draw') {
      if (st.phase !== 'draw') return { err: 'Bạn đã có đủ bài, hãy đánh một lá.' };
      const c = st.stock.shift();
      st.hands[seat] = st.hands[seat].concat(c).sort(order);
      st.phase = 'discard';
      ev.push({ t: 'draw', s: seat });
      checkWin(st, seat, ev);
      return { ev: ev };
    }
    if (k === 'eat') {
      if (st.phase !== 'draw' || !st.last) return { err: 'Không có lá nào để ăn.' };
      const c = st.last.c, by = st.last.s;
      if (!canEat(st.hands[seat], st.eaten[seat], c)) return { err: st.eaten[seat].length >= 3 ? 'Mỗi người chỉ được ăn 3 cây.' : 'Lá này không ghép được phỏm.' };
      const v = st.done[by] >= TURNS ? LAST_EAT : EAT[st.eaten[seat].length];
      st.hands[seat] = st.hands[seat].concat(c).sort(order);
      st.eaten[seat].push(c); st.from[seat].push(by);
      st.disc[by] = st.disc[by].filter((x) => x !== c);
      st.delta[seat] += v; st.delta[by] -= v;
      st.last = null; st.phase = 'discard';
      ev.push({ t: 'eat', s: seat, o: by, c: c, v: v });
      checkWin(st, seat, ev);
      return { ev: ev };
    }
    if (k === 'discard') {
      const c = move.c;
      if (st.phase !== 'discard') return { err: 'Hãy bốc hoặc ăn trước khi đánh.' };
      if (!Number.isInteger(c) || st.hands[seat].indexOf(c) < 0) return { err: 'Bài không hợp lệ.' };
      if (legal(st.hands[seat], st.eaten[seat]).indexOf(c) < 0) return { err: 'Lá này thuộc phỏm đã ăn, không đánh được.' };
      st.hands[seat] = C.without(st.hands[seat], [c]);
      st.disc[seat].push(c);
      st.last = { c: c, s: seat };
      st.done[seat]++;
      ev.push({ t: 'discard', s: seat, c: c });
      if (st.done[seat] >= TURNS) lay(st, seat, ev);
      const next = (seat + 1) % st.n;
      if (st.done[next] >= TURNS) score(st, ev);
      else { st.turn = next; st.phase = 'draw'; }
      return { ev: ev };
    }
    return { err: 'Nước đi không hợp lệ.' };
  }
  // Hạ phỏm rồi gửi lá lẻ vào phỏm đã hạ (của mình hoặc người hạ trước). Móm thì không được gửi.
  function lay(st, seat, ev) {
    const a = arrange(st.hands[seat], st.eaten[seat]);
    st.down[seat] = a.melds.map((m) => m.slice());
    let rest = a.rest;
    ev.push({ t: 'lay', s: seat, m: st.down[seat].map((m) => m.slice()), mom: !a.melds.length });
    if (a.melds.length) {
      for (let again = true; again;) {
        again = false;
        for (let i = rest.length - 1; i >= 0 && !again; i--) {
          for (let p = 0; p < st.n && !again; p++) {
            (st.down[p] || []).forEach((m) => {
              if (again || !melds(m.concat(rest[i])).some((x) => x.length === m.length + 1)) return;
              m.push(rest[i]); m.sort(order);
              ev.push({ t: 'send', s: seat, o: p, c: rest[i] });
              rest = C.without(rest, [rest[i]]);
              again = true;
            });
          }
        }
      }
    }
    st.rest[seat] = rest;
    st.hands[seat] = rest.slice();
  }
  function score(st, ev) {
    const seats = fill(st.n, (_, i) => (st.lead + i) % st.n); // ai hạ trước đứng trước khi bằng điểm
    const mom = (s) => !st.down[s].length;
    const rank = seats.slice().sort((a, b) => (mom(a) - mom(b)) || (mom(a) ? 0 : points(st.rest[a]) - points(st.rest[b])) || seats.indexOf(a) - seats.indexOf(b));
    rank.forEach((s, i) => {
      if (!i) return;
      const v = mom(s) ? MOM : PLACE[i];
      st.delta[s] -= v; st.delta[rank[0]] += v;
    });
    st.order = rank; st.over = true; st.turn = -1;
    ev.push({ t: 'over' });
  }

  // ---------- Máy đánh ----------
  // Độ "vô dụng" của tay bài: điểm lá lẻ, lá có cạ thì nhẹ hơn (càng gần cuối ván càng ít tin vào cạ).
  function loose(hand, eaten, left, seen) {
    const a = arrange(hand, eaten);
    if (!a) return 1e6;
    let s = -a.melds.length * 30;
    a.rest.forEach((c) => {
      let outs = 0;
      a.rest.forEach((d) => {
        if (c === d || !near(c, d)) return;
        outs += completions(c, d).filter((x) => seen.indexOf(x) < 0 && hand.indexOf(x) < 0).length;
      });
      s += val(c) * (1 - Math.min(0.75, outs * 0.17 * left / 3)) - Math.min(outs, 4) * left * 0.6;
    });
    return s;
  }
  function completions(a, b) {
    const out = [];
    for (let c = 0; c < 52; c++) if (c !== a && c !== b && melds([a, b, c]).length) out.push(c);
    return out;
  }
  // level: 1 dễ (đánh lá lẻ to nhất, hay quên ăn), 2 vừa (lúc tính kỹ, lúc đánh vội), 3 khó (nhớ bài đã ra, tránh móm, tránh cho ăn).
  function bot(v, hand, seat, rng, level) {
    const lv = level === 2 && v.phase === 'discard' && rng && rng() < 0.4 ? 1 : level || 3;
    const eaten = v.eaten[seat];
    const seen = [].concat.apply([], v.disc).concat([].concat.apply([], v.eaten));
    const left = TURNS - v.done[seat] - 1;
    if (v.phase === 'draw') {
      if (v.last && canEat(hand, eaten, v.last.c) && !(lv === 1 && rng && rng() < 0.35)) return { k: 'eat' };
      return { k: 'draw' };
    }
    const next = (seat + 1) % v.count.length;
    let best = null;
    if (lv === 1) {
      const ok = legal(hand, eaten), rest = arrange(hand, eaten).rest.filter((c) => ok.indexOf(c) >= 0);
      return { k: 'discard', c: rest.length ? rest[rest.length - 1] : ok[ok.length - 1] };
    }
    legal(hand, eaten).forEach((c) => {
      const rest = C.without(hand, [c]);
      let cost = left > 0 ? loose(rest, eaten, left, seen) : arrange(rest, eaten).pts - (arrange(rest, eaten).melds.length ? 200 : 0);
      // Tránh cho người sau ăn: lá mà các lá bên cạnh đã lộ hết thì an toàn.
      if (left === 0 && v.done[next] < TURNS) { // lá chốt mà bị ăn thì mất 4 điểm
        const risk = [];
        for (let x = 0; x < 52; x++) if (x !== c && near(c, x) && seen.indexOf(x) < 0 && hand.indexOf(x) < 0) risk.push(x);
        cost += risk.length * 0.8;
      }
      if (!best || cost < best.cost) best = { c: c, cost: cost };
    });
    return { k: 'discard', c: best.c };
  }

  function view(st) {
    return {
      turn: st.turn, phase: st.phase, last: st.last, count: st.hands.map((h) => h.length), stock: st.stock.length, done: st.done, lead: st.lead,
      eaten: st.eaten, disc: st.disc, down: st.down, rest: st.over ? st.hands : st.rest, delta: st.delta, order: st.order, over: st.over, win: st.win,
      pts: st.over && !/^Ù/.test(st.win) ? st.hands.map((h, i) => (st.down[i].length ? points(h) : -1)) : null,
    };
  }

  const ANIM = { draw: 500, eat: 900, discard: 750, lay: 900, send: 450, u: 1800, over: 300, deal: 900 };
  globalThis.VST.phom = {
    id: 'ph', name: 'Phỏm', min: 2, max: 4, ANIM, TURNS,
    create, act, view, val, order, points, melds, arrange, isWin, canEat, legal, noPairs,
    turn: (st) => st.turn,
    hand: (st, seat) => st.hands[seat],
    bot: (st, seat, rng, level) => bot(view(st), st.hands[seat], seat, rng, level),
    hint: (v, hand, seat) => bot(v, hand, seat),
    interrupt: () => null,
    result: (st) => (st.over ? { delta: st.delta, order: st.order, leader: st.order[0] } : null),
  };
})();
