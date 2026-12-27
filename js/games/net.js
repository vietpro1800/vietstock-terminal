// Đường nối của trang Trò chơi: chơi với máy (máy chủ thu nhỏ chạy ngay trong trang) và chơi online (edge function vst-games + realtime Supabase).
// Hai bên cùng giao diện: call(yêu cầu) → { room, me, hand, now } | { err }, list(), watch(id, cb), watchLobby(cb).
window.VST = window.VST || {};
(function () {
  const KEY = 'vst.games.local.v1';
  const cryptoRng = function () { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
  const uuid = function () { return crypto.randomUUID ? crypto.randomUUID() : 'l' + Date.now() + Math.floor(Math.random() * 1e9); };

  // Chơi với máy. o: { key (localStorage, null = không lưu), rng, timed, store (dùng chung cho trang xem thử), user }
  function local(o) {
    o = o || {};
    const key = o.key === undefined ? KEY : o.key;
    const subs = o.subs || new Set();
    const store = o.store || VST.gameServer.memoryStore({ onSave: function (room) { subs.forEach((f) => f(room)); persist(room); } });
    const srv = o.srv || VST.gameServer.make({ store: store, rng: o.rng || cryptoRng, uuid: uuid, timed: !!o.timed, solo: true });
    const user = o.user || { uid: 'me', name: 'Bạn' };
    function persist(room) {
      if (!key) return;
      try {
        if (room.gone || room.status !== 'play') { if (room.gone) localStorage.removeItem(key); return; }
        localStorage.setItem(key, JSON.stringify({ v: 1, room: room, state: store.states.get(room.id) }));
      } catch (e) { /* hết chỗ lưu: chơi tiếp, chỉ không nhớ khi tải lại */ }
    }
    const bot = VST.duelBot && !o.store ? VST.duelBot.attach(store, srv, subs) : null; // máy của các môn cờ nghĩ trong Web Worker
    if (key) {
      try {
        const x = JSON.parse(localStorage.getItem(key) || 'null');
        if (x && x.v === 1 && x.room && x.state && VST.gameServer.ENGINES[x.room.game]) { store.rooms.set(x.room.id, x.room); store.states.set(x.room.id, x.state); if (bot) bot.restore(x.room.id); }
      } catch (e) { /* bản lưu hỏng: bỏ */ }
    }
    return {
      kind: 'local', user: user, store: store, srv: srv, subs: subs,
      call: function (a) { return srv.call(user, a); },
      list: async function () { return { rooms: await store.list(user.uid), scores: await store.scores() }; },
      watch: function (id, cb) { const f = function (room) { if (room.id === id) setTimeout(function () { cb(room); }, 0); }; subs.add(f); return function () { subs.delete(f); }; },
      watchLobby: function (cb) { const f = function () { setTimeout(cb, 0); }; subs.add(f); return function () { subs.delete(f); }; },
    };
  }

  // Chơi online. user = { uid, name }; client = supabase-js của VST.auth.
  const ROW = 'id, code, game, status, host, opts, seats, version, deadline, updated_at';
  function fromRow(r) {
    return Object.assign({}, r, { deadline: r.deadline ? Date.parse(r.deadline) : null, updated: r.updated_at ? Date.parse(r.updated_at) : 0 });
  }
  function online(client, user) {
    const cfg = VST.config.supabase, url = cfg.url + '/functions/v1/vst-games';
    async function call(a) {
      const s = await client.auth.getSession();
      const token = s && s.data && s.data.session && s.data.session.access_token;
      if (!token) return { err: 'Phiên đăng nhập đã hết, hãy tải lại trang.' };
      const ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, 15000);
      try {
        const res = await fetch(url, { method: 'POST', signal: ctrl.signal, body: JSON.stringify(a),
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: cfg.publishableKey, 'x-region': 'ap-southeast-1' } });
        const j = await res.json().catch(function () { return null; });
        if (j && j.err) return j;
        if (!res.ok || !j) return { err: res.status === 403 ? 'Tài khoản chưa được mở mục Trò chơi.' : 'Máy chủ trò chơi đang bận, thử lại sau giây lát.', net: true };
        return j;
      } catch (e) {
        return { err: 'Mất kết nối, kiểm tra mạng rồi thử lại.', net: true };
      } finally { clearTimeout(timer); }
    }
    async function list() {
      const since = new Date(Date.now() - 6 * 3600000).toISOString();
      const [r, s] = await Promise.all([
        client.from('game_rooms').select(ROW).gt('updated_at', since).order('updated_at', { ascending: false }).limit(30),
        client.from('game_scores').select('user_id, name, game, plays, wins, points').order('points', { ascending: false }).limit(60),
      ]);
      if (r.error || s.error) throw (r.error || s.error);
      return { rooms: r.data.map(fromRow), scores: s.data };
    }
    // Realtime theo RLS; mất kênh thì hỏi lại phiên bản 5 giây/lần, còn kênh thì 20 giây/lần cho chắc.
    function watch(id, cb) {
      let ok = false, dead = false, seen = 0;
      const got = function (row) { if (dead || !row) return; seen = Math.max(seen, row.version || 0); cb(fromRow(row)); };
      const ch = client.channel('game-room-' + id + '-' + Math.floor(Math.random() * 1e6))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_rooms', filter: 'id=eq.' + id }, function (p) {
          if (p.eventType === 'DELETE') { if (!dead) cb({ id: id, gone: true }); return; }
          if (p.new && p.new.view) got(p.new); else poll(true);
        })
        .subscribe(function (st) { ok = st === 'SUBSCRIBED'; if (ok) poll(true); });
      let last = 0;
      async function poll(now) {
        if (dead || document.hidden || (!now && Date.now() - last < (ok ? 20000 : 5000))) return;
        last = Date.now();
        const v = await client.from('game_rooms').select('version').eq('id', id).maybeSingle();
        if (dead || v.error) return;
        if (!v.data) { cb({ id: id, gone: true }); return; }
        if (v.data.version <= seen) return;
        const r = await client.from('game_rooms').select('*').eq('id', id).maybeSingle();
        if (!r.error && r.data) got(r.data);
      }
      const t = setInterval(poll, 2500);
      const vis = function () { if (!document.hidden) poll(true); };
      document.addEventListener('visibilitychange', vis);
      return function () { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); client.removeChannel(ch); };
    }
    function watchLobby(cb) {
      const ch = client.channel('game-lobby-' + Math.floor(Math.random() * 1e6))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_rooms' }, function (p) {
          // Trong ván thì phòng đổi liên tục: sảnh chỉ cần biết khi số người hoặc trạng thái đổi.
          const r = p.new || {}, sig = p.eventType + (r.id || '') + r.status + (r.seats || []).map(function (s) { return s.uid || '-'; }).join();
          if (sig === watchLobby.sig && p.eventType === 'UPDATE') return;
          watchLobby.sig = sig; cb();
        }).subscribe();
      return function () { client.removeChannel(ch); };
    }
    return { kind: 'online', duel: !!(VST.config.games || {}).duel, user: user, call: call, list: list, watch: watch, watchLobby: watchLobby };
  }

  VST.gameNet = { local: local, online: online };
})();
