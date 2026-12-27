// Khung chung của 3 môn cờ hai người (Cờ vua, Cờ tướng, Cờ vây): lượt đi, đồng hồ, xin hòa, xin thua, đi lại, tính kết quả.
// Thuần, chạy y hệt trong trang và trong edge function vst-games. Ván chỉ lưu danh sách nước đi; bàn cờ dựng lại từ đó.
// kit: { id, name, sides, options(yêu cầu) → tùy chọn đã kiểm, start(o) → thế cờ, legal(pos, m), play(pos, m), status(pos) → null | { win: 0 | 1 | -1, why },
//        phase(pos) → true khi chờ hai bên chốt điểm, dead(pos), score(pos, dead) }
globalThis.VST = globalThis.VST || {};
(function () {
  const MINUTES = [0, 5, 10, 20, 30], INC = 5000, SCORE_MS = 120000, GRACE = 800;
  const POINTS = 2;

  function make(kit) {
    // Dựng lại thế cờ từ danh sách nước đi (vài trăm nước chỉ mất chưa tới một phần nghìn giây mỗi nước).
    function position(st) {
      const p = kit.start(st.o);
      for (let i = 0; i < st.moves.length; i++) kit.play(p, st.moves[i]);
      return p;
    }
    const sideTurn = (st) => st.moves.length % 2;
    function turn(st) {
      if (st.over) return -1;
      if (st.score) return st.score.ok[0] ? 1 : 0;
      return st.side[sideTurn(st)];
    }
    function create(o) {
      const op = o.opts || {}, now = o.now || 0;
      const first = o.solo && (op.side === 0 || op.side === 1) ? op.side : o.leader === 0 || o.leader === 1 ? o.leader : op.side === 0 || op.side === 1 ? op.side : (o.rng ? Math.floor(o.rng() * 2) : 0);
      const min = MINUTES.indexOf(+op.min) >= 0 ? +op.min : 10;
      return {
        n: 2, o: kit.options(op), moves: [], side: [first, 1 - first], solo: !!o.solo,
        clock: min ? { t: [min * 60000, min * 60000], inc: INC, at: now } : null,
        offer: -1, no: -9, score: null, over: false, win: -1, why: '', order: null, delta: [0, 0], ev: [],
      };
    }
    function finish(st, win, why, ev) {
      st.over = true; st.win = win; st.why = why; st.offer = -1; st.order = win === 1 ? [1, 0] : [0, 1];
      st.delta = win < 0 ? [0, 0] : win === 0 ? [POINTS, -POINTS] : [-POINTS, POINTS];
      ev.push({ t: 'over', w: win, y: why });
    }
    const left = (st, now) => (st.clock ? st.clock.t[sideTurn(st)] - (now - st.clock.at) : Infinity);
    // Trừ giờ người đang nghĩ tới lúc này. Dùng khi đi xong, khi tạm dừng.
    function spend(st, now, inc) {
      const c = st.clock;
      if (!c || st.score) return;
      c.t[sideTurn(st)] = Math.max(0, c.t[sideTurn(st)] - Math.max(0, now - c.at)) + (inc || 0);
      c.at = now;
    }
    function settleScore(st, ev) {
      const r = kit.score(position(st), st.score.dead);
      st.score.r = r;
      finish(st, st.side[r.win], r.why, ev);
    }
    function act(st, seat, m, rng, now) {
      const ev = [];
      now = now || 0;
      if (st.over) return { err: 'Ván đã xong.' };
      if (seat !== 0 && seat !== 1) return { err: 'Chỗ ngồi không hợp lệ.' };
      const me = seat, k = m && m.k;
      if (k === 'resign') { finish(st, 1 - me, 'resign', ev); return { ev: ev }; }
      if (st.score) {
        const s = st.score;
        if (k === 'mark') {
          const g = kit.group(position(st), m.p | 0);
          if (!g.length) return { err: 'Chỗ này không có quân.' };
          const on = s.dead.indexOf(g[0]) < 0;
          s.dead = on ? s.dead.concat(g.filter((x) => s.dead.indexOf(x) < 0)) : s.dead.filter((x) => g.indexOf(x) < 0);
          s.ok = [false, false]; s.r = kit.score(position(st), s.dead); s.at = now;
          if (st.solo) s.ok[1 - me] = true;
          ev.push({ t: 'mark', s: me }); return { ev: ev };
        }
        if (k === 'ok') {
          s.ok[me] = true;
          ev.push({ t: 'ok', s: me });
          if (s.ok[0] && s.ok[1] || st.solo) settleScore(st, ev);
          return { ev: ev };
        }
        if (k === 'resume') { // chưa thống nhất: chơi tiếp, bỏ lượt lại từ đầu
          st.score = null; st.moves.splice(-2); if (st.clock) st.clock.at = now;
          ev.push({ t: 'resume', s: me }); return { ev: ev };
        }
        return { err: 'Đang chờ hai bên chốt điểm.' };
      }
      const mine = turn(st) === me;
      if (mine && st.clock && left(st, now) < -GRACE) { flag(st, ev, now); return { ev: ev }; }
      if (k === 'draw') {
        if (kit.phase) return { err: 'Môn này luôn có thắng thua, không xin hòa.' };
        if (st.offer === 1 - me) { finish(st, -1, 'agree', ev); return { ev: ev }; }
        if (st.offer === me) return { err: 'Đã gửi lời xin hòa, chờ trả lời.' };
        if (st.moves.length < 2) return { err: 'Ván vừa bắt đầu, chưa xin hòa được.' };
        if (st.moves.length - st.no < 6) return { err: 'Vừa bị từ chối, đi thêm vài nước rồi xin lại.' };
        st.offer = me; ev.push({ t: 'draw', s: me }); return { ev: ev };
      }
      if (k === 'nodraw') {
        if (st.offer !== 1 - me) return { err: 'Không có lời xin hòa nào.' };
        st.offer = -1; st.no = st.moves.length; ev.push({ t: 'nodraw', s: me }); return { ev: ev };
      }
      if (k === 'undo') {
        if (!st.solo) return { err: 'Chỉ đi lại được khi chơi với máy.' };
        const min = st.side[0] === me ? 0 : 1; // máy đi trước thì giữ lại nước đầu của máy
        if (st.moves.length <= min) return { err: 'Chưa có nước nào để đi lại.' };
        spend(st, now);
        let n = 0;
        do { st.moves.pop(); n++; } while (turn(st) !== me);
        st.offer = -1; ev.push({ t: 'undo', s: me, c: n }); return { ev: ev };
      }
      if (k !== 'mv') return { err: 'Nước đi không hợp lệ.' };
      if (!mine) return { err: 'Chưa tới lượt bạn.' };
      const mv = Math.floor(+m.m), pos = position(st);
      const bad = kit.legal(pos, mv);
      if (bad !== true) return { err: bad || 'Nước này không đi được.' };
      spend(st, now, st.clock ? st.clock.inc : 0);
      kit.play(pos, mv);
      st.moves.push(mv);
      if (st.offer === 1 - me) { st.offer = -1; st.no = st.moves.length; }
      ev.push({ t: 'mv', s: me, m: mv });
      const r = kit.status(pos);
      if (r) finish(st, r.win < 0 ? -1 : st.side[r.win], r.why, ev);
      else if (kit.phase && kit.phase(pos)) {
        const dead = kit.dead(pos, rng || Math.random);
        st.score = { dead: dead, ok: [false, false], at: now, r: kit.score(pos, dead) };
        if (st.solo) st.score.ok = [true, true]; // chơi với máy: chỉ chờ người bấm
        ev.push({ t: 'score' });
      }
      return { ev: ev };
    }
    // Hết giờ: thua, trừ khi đối phương không còn đủ quân để chiếu hết (cờ vua).
    function flag(st, ev, now) {
      if (st.score) { st.score.ok = [true, true]; settleScore(st, ev); return; }
      const s = sideTurn(st);
      if (st.clock) { st.clock.t[s] = 0; st.clock.at = now; }
      const can = !kit.canWin || kit.canWin(position(st), 1 - s);
      finish(st, can ? st.side[1 - s] : -1, can ? 'time' : 'timedraw', ev);
    }
    function deadline(st) {
      if (st.over) return null;
      if (st.score) return st.solo ? null : st.score.at + SCORE_MS;
      return st.clock ? st.clock.at + st.clock.t[sideTurn(st)] : null;
    }
    function view(st) {
      return { moves: st.moves, side: st.side, o: st.o, solo: st.solo, turn: turn(st), clock: st.clock, offer: st.offer, score: st.score, over: st.over, win: st.win, why: st.why, order: st.order, delta: st.delta, n: 2 };
    }
    return {
      id: kit.id, name: kit.name, min: 2, max: 2, duel: true, kit: kit, ANIM: { mv: 60, over: 300, undo: 40, mark: 20, deal: 60 },
      options: (a) => Object.assign(kit.options(a), { min: MINUTES.indexOf(+a.min) >= 0 ? +a.min : 10, side: a.side === 0 || a.side === 1 ? a.side : -1 }),
      create, act, view, turn, position, deadline, spend,
      flag: (st, now) => { const ev = []; flag(st, ev, now); return ev; },
      resume: (st, now) => { if (st.clock) st.clock.at = now; if (st.score) st.score.at = now; },
      hand: () => null, interrupt: () => null,
      bot: () => { throw new Error('Máy của môn cờ chạy ở duel-bot.js'); },
      result: (st) => (st.over ? { delta: st.delta, order: st.order, leader: st.side[1], draw: st.win < 0 } : null), // ván sau đổi bên
    };
  }

  // Số ngẫu nhiên cố định cho mã băm thế cờ (hai nửa 32 bit).
  function hashKeys(n, seed) {
    let s = seed >>> 0;
    const next = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) | 0; };
    const a = new Int32Array(n), b = new Int32Array(n);
    for (let i = 0; i < n; i++) { a[i] = next(); b[i] = next(); }
    return [a, b];
  }
  globalThis.VST.duel = { make, hashKeys, MINUTES, INC };
})();
