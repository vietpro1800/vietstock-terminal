// Máy của ba môn cờ: chọn cách nghĩ theo mức, chia việc cho Web Worker để trang không đứng, nối vào ván chơi một mình.
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  // Dễ: nhìn một nước và hay chọn nước kém. Vừa: nhìn ba nước. Khó: nghĩ hết giờ cho phép.
  const CFG = {
    cv: { 1: { depth: 1, noise: 260 }, 2: { depth: 3, noise: 70 }, 3: { time: 1500 } },
    ct: { 1: { depth: 1, noise: 280 }, 2: { depth: 3, noise: 80 }, 3: { time: 1800 } },
    vy: { 1: { sims: 90, noise: 0.85 }, 2: { sims: 900, noise: 0.25 }, 3: { time: 2600 } },
  };
  const ENG = () => ({ cv: V.chess, ct: V.xiangqi, vy: V.go });
  let S = null;
  // Phần chạy trong worker (và trong kiểm thử). q: { game, moves, o, level, seed, ask }
  function solve(q) {
    const E = ENG()[q.game], cfg = Object.assign({}, q.cfg || CFG[q.game][q.level] || CFG[q.game][3]);
    const pos = E.position({ o: q.o || {}, moves: q.moves });
    let s = (q.seed || 1) >>> 0;
    const rng = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (q.game === 'vy') {
      if (pos.N > 9 && cfg.time) cfg.time = pos.N > 13 ? cfg.time * 1.7 : cfg.time * 1.3;
      if (pos.N > 9 && cfg.sims) cfg.sims = Math.round(cfg.sims * (pos.N > 13 ? 1.6 : 1.3));
      return V.goAI.search(pos, { sims: cfg.sims, time: cfg.time, seed: q.seed });
    }
    S = S || V.gameSearch.Search(q.bits || 19);
    if (q.ask === 'draw') { const r = S.think(pos, { time: 350 }); return { v: r.v, side: pos.side }; }
    if (!cfg.noise) { const b = V.duelBook && V.duelBook.pick(q.game, q.moves, pos.legalMoves(), rng); if (b) return { m: b, v: 0, book: true }; }
    const r = S.think(pos, { time: cfg.time || 4000, depth: cfg.depth, noise: cfg.noise, rng: rng });
    return { m: r.m, v: r.v, depth: r.depth, nodes: r.nodes };
  }

  // ---------- Đội worker ----------
  const FILES = ['duel', 'chess', 'xiangqi', 'go', 'go-ai', 'search', 'duel-book', 'duel-bot'];
  const src = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  const crew = [];
  let seq = 0;
  const wait = new Map();
  function hire(n) {
    while (crew.length < n) {
      const w = new Worker(src.replace('duel-bot.js', 'duel-worker.js'));
      w.onmessage = (e) => { const f = wait.get(e.data.id); if (f) { wait.delete(e.data.id); f(e.data.r || { err: e.data.err || 'lỗi' }); } };
      w.onerror = () => { wait.forEach((f, id) => { wait.delete(id); f({ err: 'worker' }); }); };
      crew.push(w);
    }
  }
  const post = (w, q) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); w.postMessage({ id: id, q: q }); });
  // Hỏi máy một nước. Trả { m } hoặc { resign: true }.
  async function think(q) {
    const seed = Math.floor(Math.random() * 2147483647) + 1, cores = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
    const team = q.game === 'vy' && q.level === 3 ? Math.min(4, cores) : 1;
    let all;
    try {
      hire(team);
      all = await Promise.all(crew.slice(0, team).map((w, i) => post(w, Object.assign({ seed: seed + i * 7919 }, q))));
      if (all.some((r) => r.err)) throw new Error('worker');
    } catch (e) { all = [solve(Object.assign({ seed: seed }, q))]; } // không có worker: nghĩ ngay trong trang
    if (q.game !== 'vy' || q.ask) return all[0];
    const r = V.goAI.merge(all), pos = V.go.position({ o: q.o, moves: q.moves });
    return V.goAI.choose(pos, r, { noise: (CFG.vy[q.level] || {}).noise, resign: q.level > 1 });
  }

  // Gắn vào kho ván trong trang: tới lượt máy thì nghĩ rồi đi, có lời xin hòa thì trả lời.
  function attach(store, srv, subs) {
    let busy = '';
    async function look(room) {
      const E = V.gameServer.ENGINES[room.game];
      if (!room || room.gone || room.status !== 'play' || !E || !E.duel || !room.view.g || room.view.paused) return;
      const g = room.view.g, bot = room.seats.findIndex((s) => s.bot), tag = room.id + ':' + room.version;
      if (bot < 0 || g.over || g.score || busy === tag) return;
      const asked = g.offer === 1 - bot, mine = g.turn === bot;
      if (!asked && !mine) return;
      busy = tag;
      const t0 = Date.now(), q = { game: room.game, moves: g.moves, o: g.o, level: room.opts.level };
      let mv;
      if (asked) {
        const r = await think(Object.assign({ ask: 'draw' }, q)), v = r.side === g.side.indexOf(bot) ? r.v : -r.v;
        mv = { k: v < -90 || g.moves.length > 100 && v < 30 ? 'draw' : 'nodraw' };
      } else {
        const r = await think(q);
        mv = r.resign ? { k: 'resign' } : { k: 'mv', m: r.m };
      }
      const rest = (g.moves.length < 2 ? 350 : 650) - (Date.now() - t0);
      if (rest > 0) await new Promise((ok) => setTimeout(ok, rest));
      const r = await srv.bot(room.id, room.version, mv);
      if (r && r.err && mine) await srv.bot(room.id, room.version, { k: 'resign' });
    }
    subs.add((room) => { setTimeout(() => look(room), 0); });
    return { restore: (id) => { const r = store.rooms.get(id), st = store.states.get(id), E = r && V.gameServer.ENGINES[r.game]; if (!E || !E.duel) return; E.resume(st, Date.now()); r.deadline = E.deadline(st); r.view.g = E.view(st); setTimeout(() => look(r), 300); } };
  }
  V.duelBot = { solve, think, attach, CFG, FILES };
})();
