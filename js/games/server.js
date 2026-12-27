// Người cầm trịch của các trò chơi: phòng, chỗ ngồi, lượt đi, hết giờ, máy đánh thay. Thuần (kho lưu, giờ, số ngẫu nhiên truyền vào).
// Chơi online: chạy trong edge function vst-games, kho là Supabase. Chơi với máy: chạy ngay trong trang, kho là bộ nhớ.
// room = phần công khai (mọi tài khoản có mục Trò chơi đọc được); state = trạng thái ván có bài của mọi người, không bao giờ trả ra ngoài
// trừ hand của chính người hỏi.
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  const ENGINES = { tl: V.tienlen, ph: V.phom, ty: V.tycoon, cp: V.estate };
  Object.keys(ENGINES).forEach((k) => { if (!ENGINES[k]) delete ENGINES[k]; });
  // Ba môn cờ hai người (js/games/duel.js): có đồng hồ riêng, không để máy đi thay.
  [V.chess, V.xiangqi, V.go].forEach((E) => { if (E) ENGINES[E.id] = E; });
  const BOT_NAMES = ['Máy Tí', 'Máy Sửu', 'Máy Dần', 'Máy Mão', 'Máy Thìn', 'Máy Tỵ', 'Máy Ngọ', 'Máy Mùi'];
  const TURN_MS = { tl: 25000, ph: 30000, ty: 35000, cp: 45000 };
  const NEXT_MS = 25000;       // xong ván thì chờ ngần này rồi tự chia ván mới
  const KEEP_EV = 60, MAX_EV = 160;
  const SAY = ['Chào cả nhà!', 'Nhanh lên nào!', 'Hay quá!', 'Đen thôi!', 'Chặt đẹp!', 'Xin thua.', 'Ván nữa nhé?', 'Chờ mình chút.'];
  const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  class GameError extends Error {}
  const fail = (msg) => { throw new GameError(msg); };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // Thời gian trình duyệt cần để vẽ một loạt sự kiện; máy chủ cộng vào hạn lượt để không ai bị mất giờ vì chờ xem.
  function stepMs(game, e, left) {
    const a = (ENGINES[game].ANIM || {})[e.t], base = (typeof a === 'function' ? a(e) : a) || 300;
    return left > 14 ? Math.max(120, Math.round(base * 14 / left)) : base;
  }
  function animMs(game, ev) {
    return ev.reduce((s, e, i) => s + stepMs(game, e, ev.length - i), 0);
  }

  // o: { store, rng, now, uuid, timed (false = chơi với máy, không giới hạn giờ) }
  function make(o) {
    const store = o.store, rng = o.rng, now = o.now || Date.now;
    const timed = o.timed !== false;

    const seatOf = (room, uid) => room.seats.findIndex((s) => s.uid === uid);
    const live = (s) => !s.bot && !s.away;
    const autoSeat = (room, i) => { const s = room.seats[i]; return !s || s.bot || s.away; };

    // Đọc phòng → fn(room, state) sửa tại chỗ → ghi nếu chưa ai ghi trước (version); đụng nhau thì làm lại.
    async function mutate(id, fn) {
      for (let k = 0; k < 6; k++) {
        const r = await store.load(id);
        if (!r) fail('Phòng không còn nữa.');
        const room = clone(r.room), state = r.state ? clone(r.state) : null;
        const ctx = { room: room, state: state, scores: [], remove: false, same: false };
        await fn(ctx);
        if (ctx.same) return ctx;
        if (ctx.remove) { await store.remove(id); return ctx; }
        const ver = room.version;
        room.version = ver + 1;
        if (await store.save(room, ctx.state, ver, ctx.scores)) return ctx;
      }
      fail('Phòng đang bận, thử lại sau giây lát.');
    }

    function push(ctx, ev) {
      const v = ctx.room.view;
      ev.forEach((e) => { v.seq++; e.n = v.seq; v.ev.push(e); });
      ctx.fresh = (ctx.fresh || []).concat(ev);
    }
    function trim(ctx) {
      const v = ctx.room.view, keep = Math.min(MAX_EV, Math.max(ENGINES[ctx.room.game].duel ? 16 : KEEP_EV, (ctx.fresh || []).length));
      if (v.ev.length > keep) v.ev = v.ev.slice(-keep);
    }

    // Cho máy đi đến khi tới lượt một người đang có mặt, rồi đặt hạn giờ.
    function settle(ctx) {
      const room = ctx.room, E = ENGINES[room.game];
      let st = ctx.state;
      if (E.duel) { settleDuel(ctx, E, st); return; }
      const auto = (i) => autoSeat(room, i);
      if (!room.seats.some(live)) { room.deadline = null; room.view.paused = true; publish(ctx); return; }
      room.view.paused = false;
      let fast = 0; // chuỗi máy đi quá dài (mọi người thật đã xong ván): bớt tính để không tốn máy chủ
      for (let k = 0; k < 6000 && !E.result(st); k++) {
        const it = E.interrupt(st, auto);
        const s = it ? it.s : E.turn(st);
        if (!it && !auto(s)) break;
        const r = E.act(st, s, it ? it.m : E.bot(st, s, rng, room.opts.level === 3 && ++fast > 14 ? 2 : room.opts.level), rng);
        if (r.err) fail('Máy đánh lỗi: ' + r.err);
        push(ctx, r.ev);
      }
      closeDeal(ctx);
      const wait = E.result(st) ? NEXT_MS : E.turnMs ? E.turnMs(st) : TURN_MS[room.game];
      room.deadline = timed ? now() + wait + animMs(room.game, ctx.fresh || []) : null;
      publish(ctx);
    }
    // Cờ hai người: người vắng vẫn bị trừ giờ; cả hai cùng vắng thì đồng hồ dừng. Máy (chỉ khi chơi một mình) nghĩ ở ngoài, xem duel-bot.js.
    function settleDuel(ctx, E, st) {
      const room = ctx.room, was = room.view.paused, stop = !room.seats.some(live);
      if (stop && !was) E.spend(st, now()); else if (!stop && was) E.resume(st, now());
      room.view.paused = stop;
      closeDeal(ctx);
      room.deadline = stop ? null : E.deadline(st);
      publish(ctx);
    }
    function publish(ctx) {
      ctx.room.view.g = ENGINES[ctx.room.game].view(ctx.state);
      trim(ctx);
    }
    // Ván vừa xong: cộng điểm phòng; phòng có từ 2 người thật thì ghi bảng thành tích.
    function closeDeal(ctx) {
      const room = ctx.room, res = ENGINES[room.game].result(ctx.state);
      if (!res || room.view.counted === room.view.deal) return;
      room.view.counted = room.view.deal;
      const humans = room.seats.filter((s) => !s.bot).length;
      room.seats.forEach((s, i) => {
        s.score = (s.score || 0) + res.delta[i];
        if (!s.bot && humans >= 2) ctx.scores.push({ user_id: s.uid, name: s.name, game: room.game, win: !res.draw && res.order[0] === i ? 1 : 0, points: res.delta[i] });
      });
      room.view.leader = res.leader;
    }
    function deal(ctx) {
      const room = ctx.room, E = ENGINES[room.game];
      const v = room.view;
      v.deal = (v.deal || 0) + 1;
      ctx.state = E.create({ rng: rng, n: room.seats.length, rounds: room.opts.rounds, leader: v.leader == null ? null : v.leader, opts: room.opts, now: now(), solo: room.seats.some((s) => s.bot) });
      v.again = [];
      const first = ctx.state.ev; ctx.state.ev = [];
      push(ctx, [{ t: 'deal', d: v.deal, l: E.turn(ctx.state) }].concat(first));
      settle(ctx);
    }
    function out(ctx, uid) {
      const room = ctx.room, me = seatOf(room, uid);
      return {
        room: room, me: me, now: now(),
        hand: me >= 0 && ctx.state && room.status === 'play' ? ENGINES[room.game].hand(ctx.state, me) : null,
      };
    }
    const newRoom = (id, code, game, user, opts) => ({
      id: id, code: code, game: game, status: 'wait', host: user.uid, opts: opts, version: 0, deadline: null, updated: now(),
      seats: [{ uid: user.uid, name: user.name, bot: false, away: false, score: 0 }],
      view: { seq: 0, ev: [], deal: 0, counted: 0, leader: null, paused: false, g: null },
    });
    function fillBots(room) {
      const used = room.seats.map((s) => s.name);
      while (room.seats.length < room.opts.size) {
        const name = BOT_NAMES.find((n) => used.indexOf(n) < 0) || 'Máy';
        used.push(name);
        room.seats.push({ uid: null, name: name, bot: true, away: false, score: 0 });
      }
    }
    function passHost(room) {
      const s = room.seats.find(live) || room.seats.find((x) => !x.bot);
      if (s) room.host = s.uid;
    }

    const actions = {
      async list(user) {
        const rooms = await store.list(user.uid);
        return { rooms: rooms, scores: await store.scores(), now: now() };
      },
      async create(user, a) {
        const E = ENGINES[a.game];
        if (!E) fail('Không có game này.');
        const size = Math.max(E.min, Math.min(E.max, Math.floor(+a.size) || E.max));
        const rounds = !E.ROUNDS ? undefined : a.rounds != null && E.ROUNDS.indexOf(+a.rounds) >= 0 ? +a.rounds : E.ROUNDS[1];
        if ((await store.tidy(user.uid)) === false) fail('Đang có quá nhiều phòng, chờ bớt rồi tạo lại.');
        for (let k = 0; k < 8; k++) {
          let code = '';
          for (let i = 0; i < 5; i++) code += CODE[Math.floor(rng() * CODE.length)];
          const level = [1, 2, 3].indexOf(+a.level) >= 0 ? +a.level : 3;
          const room = newRoom(o.uuid(), code, a.game, user, Object.assign({ size: size, rounds: rounds, level: level }, E.duel ? E.options(a) : {}));
          if (await store.create(room)) return { room: room, me: 0, hand: null, now: now() };
        }
        fail('Chưa tạo được phòng, thử lại nhé.');
      },
      async join(user, a) {
        const id = a.id || (await store.idOf(String(a.code || '').trim().toUpperCase()));
        if (!id) fail('Không thấy phòng có mã này.');
        return out(await mutate(id, (c) => {
          const room = c.room, i = seatOf(room, user.uid);
          if (i >= 0) { back(c, i); return; }
          const seat = { uid: user.uid, name: user.name, bot: false, away: false, score: 0 };
          if (room.status === 'wait') {
            if (room.seats.length >= room.opts.size) fail('Phòng đã đủ người.');
            room.seats.push(seat);
            return;
          }
          // Phòng đang chơi: ngồi vào chỗ của máy.
          const b = room.seats.findIndex((s) => s.bot);
          if (b < 0) fail('Phòng đã đủ người.');
          room.seats[b] = seat;
          push(c, [{ t: 'sit', s: b, name: user.name }]);
          settle(c);
        }), user.uid);
      },
      async get(user, a) {
        const r = await store.load(a.id);
        if (!r) fail('Phòng không còn nữa.');
        return out({ room: r.room, state: r.state }, user.uid);
      },
      async back(user, a) {
        return out(await mutate(a.id, (c) => {
          const i = seatOf(c.room, user.uid);
          if (i < 0) fail('Bạn không ngồi trong phòng này.');
          back(c, i);
        }), user.uid);
      },
      async start(user, a) {
        return out(await mutate(a.id, (c) => {
          if (c.room.host !== user.uid) fail('Chỉ chủ phòng bắt đầu được.');
          if (c.room.status !== 'wait') { c.same = true; return; }
          if (ENGINES[c.room.game].duel && !o.solo && c.room.seats.length < 2) fail('Chờ thêm một người vào phòng rồi bắt đầu.');
          fillBots(c.room);
          c.room.status = 'play';
          deal(c);
        }), user.uid);
      },
      async act(user, a) {
        return out(await mutate(a.id, (c) => {
          const i = seatOf(c.room, user.uid), E = ENGINES[c.room.game];
          if (i < 0) fail('Bạn không ngồi trong phòng này.');
          if (c.room.status !== 'play') fail('Ván chưa bắt đầu.');
          c.room.seats[i].away = false;
          if (E.duel && c.room.view.paused) { E.resume(c.state, now()); c.room.view.paused = false; }
          const r = E.act(c.state, i, a.move || {}, rng, now());
          if (r.err) fail(r.err);
          push(c, r.ev);
          settle(c);
        }), user.uid);
      },
      // Hết giờ: bất kỳ ai trong phòng báo, máy chủ tự kiểm giờ rồi cho máy đi thay (hoặc chia ván mới).
      async tick(user, a) {
        return out(await mutate(a.id, (c) => {
          const room = c.room;
          if (seatOf(room, user.uid) < 0) fail('Bạn không ngồi trong phòng này.');
          if (room.status !== 'play' || !room.deadline || now() < room.deadline) { c.same = true; return; }
          if (ENGINES[room.game].duel) { push(c, ENGINES[room.game].flag(c.state, now())); settle(c); return; }
          if (ENGINES[room.game].result(c.state)) { deal(c); return; }
          const s = ENGINES[room.game].turn(c.state);
          room.seats[s].away = true;
          push(c, [{ t: 'away', s: s }]);
          settle(c);
        }), user.uid);
      },
      async next(user, a) {
        return out(await mutate(a.id, (c) => {
          if (seatOf(c.room, user.uid) < 0) fail('Bạn không ngồi trong phòng này.');
          if (c.room.status !== 'play' || !ENGINES[c.room.game].result(c.state)) { c.same = true; return; }
          const me = seatOf(c.room, user.uid), v = c.room.view;
          c.room.seats[me].away = false;
          if (ENGINES[c.room.game].duel && !c.room.seats.some((s) => s.bot)) {
            // Hai người thật: đối thủ đã rời thì về phòng chờ, còn ở lại thì chờ cả hai bấm Ván mới.
            if (c.room.seats.some((s) => s.away)) { c.room.seats = c.room.seats.filter((s) => !s.away); c.room.status = 'wait'; c.room.host = user.uid; c.room.deadline = null; v.ev = []; v.again = []; v.leader = null; return; }
            if ((v.again || []).indexOf(me) < 0) v.again = (v.again || []).concat(me);
            if (v.again.length < 2) return;
          }
          deal(c);
        }), user.uid);
      },
      async say(user, a) {
        return out(await mutate(a.id, (c) => {
          const i = seatOf(c.room, user.uid), k = Math.floor(+a.k);
          if (i < 0) fail('Bạn không ngồi trong phòng này.');
          if (!SAY[k]) fail('Không có câu này.');
          const last = c.room.view.say;
          if (last && last.s === i && now() - last.at < 1500) { c.same = true; return; }
          c.room.view.say = { s: i, k: k, at: now() };
        }), user.uid);
      },
      async leave(user, a) {
        await mutate(a.id, (c) => {
          const room = c.room, i = seatOf(room, user.uid);
          if (i < 0) { c.same = true; return; }
          if (room.status === 'wait') {
            room.seats.splice(i, 1);
            if (!room.seats.length) { c.remove = true; return; }
          } else {
            // Đang chơi dở: giữ chỗ, máy đánh thay; ván đã xong thì trả chỗ cho máy.
            const over = !!ENGINES[room.game].result(c.state), duel = ENGINES[room.game].duel;
            if (over && duel) {
              room.seats[i].away = true;
              if (!room.seats.some(live)) { c.remove = true; return; }
            } else if (over) {
              const used = room.seats.map((s) => s.name);
              room.seats[i] = { uid: null, name: BOT_NAMES.find((n) => used.indexOf(n) < 0) || 'Máy', bot: true, away: false, score: room.seats[i].score };
              if (!room.seats.some((s) => !s.bot)) { c.remove = true; return; }
            } else room.seats[i].away = true;
            push(c, [{ t: 'leave', s: i, name: user.name }]);
            if (over) { if (!room.seats.some(live)) { room.deadline = null; room.view.paused = true; } trim(c); } else settle(c);
          }
          if (room.host === user.uid) passHost(room);
        });
        return { ok: true };
      },
    };
    // Quay lại chỗ của mình; phòng đang dừng vì không còn ai thì chạy tiếp.
    function back(c, i) {
      const room = c.room, s = room.seats[i];
      if (!s.away) { c.same = true; return; }
      s.away = false;
      if (room.status !== 'play') return;
      push(c, [{ t: 'back', s: i }]);
      if (room.view.paused || !room.deadline && !ENGINES[room.game].result(c.state)) settle(c); else trim(c);
    }

    // user: { uid, name } đã được xác thực. Lỗi luật chơi → { err }.
    async function call(user, a) {
      const f = a && Object.prototype.hasOwnProperty.call(actions, a.a) ? actions[a.a] : null;
      if (!f) return { err: 'Yêu cầu không hợp lệ.' };
      try { return await f(user, a); } catch (e) {
        if (e instanceof GameError) return { err: e.message };
        throw e;
      }
    }
    // Nước của máy ở ván cờ chơi một mình (duel-bot.js nghĩ xong mới gọi). Không nằm trong call nên bên ngoài không gọi được; phòng đã đổi thì bỏ.
    async function bot(id, version, move) {
      try {
        return await mutate(id, (c) => {
          const E = ENGINES[c.room.game], i = c.room.seats.findIndex((s) => s.bot);
          if (c.room.version !== version || !E.duel || i < 0 || c.room.view.paused || E.result(c.state)) { c.same = true; return; }
          const r = E.act(c.state, i, move, rng, now());
          if (r.err) fail(r.err);
          push(c, r.ev);
          settle(c);
        });
      } catch (e) { if (e instanceof GameError) return { err: e.message }; throw e; }
    }
    return { call: call, bot: bot };
  }

  // Kho trong bộ nhớ (chơi với máy, xem thử, kiểm thử). onSave(room) báo khi phòng đổi.
  function memoryStore(o) {
    o = o || {};
    const rooms = new Map(), states = new Map(), scores = new Map();
    const say = (room) => { if (o.onSave) o.onSave(clone(room)); };
    return {
      rooms: rooms, states: states, table: scores,
      async load(id) { return rooms.has(id) ? { room: clone(rooms.get(id)), state: states.has(id) ? clone(states.get(id)) : null } : null; },
      async idOf(code) { for (const r of rooms.values()) if (r.code === code) return r.id; return null; },
      async create(room) { for (const r of rooms.values()) if (r.code === room.code) return false; rooms.set(room.id, clone(room)); say(room); return true; },
      async save(room, state, ver, add) {
        const cur = rooms.get(room.id);
        if (!cur || cur.version !== ver) return false;
        rooms.set(room.id, clone(room));
        if (state) states.set(room.id, clone(state));
        (add || []).forEach((s) => {
          const k = s.user_id + '|' + s.game, x = scores.get(k) || { user_id: s.user_id, name: s.name, game: s.game, plays: 0, wins: 0, points: 0 };
          x.plays++; x.wins += s.win; x.points += s.points; x.name = s.name; scores.set(k, x);
        });
        say(room);
        return true;
      },
      async remove(id) { const r = rooms.get(id); rooms.delete(id); states.delete(id); if (r) say(Object.assign({}, r, { gone: true })); },
      async list(uid) {
        return Array.from(rooms.values()).filter((r) => r.status !== 'done').map((r) => ({ id: r.id, code: r.code, game: r.game, status: r.status, host: r.host, opts: r.opts, seats: r.seats, version: r.version }));
      },
      async scores() { return Array.from(scores.values()); },
      async tidy(uid) { for (const r of Array.from(rooms.values())) if (r.status === 'wait' && r.host === uid && r.seats.length <= 1) { rooms.delete(r.id); states.delete(r.id); } },
    };
  }

  V.gameServer = { make, memoryStore, ENGINES, TURN_MS, NEXT_MS, SAY, BOT_NAMES, stepMs, animMs };
})();
