/* Đế Chế Việt (tên cũ Dựng Nước) — chơi mạng. Mọi máy chạy cùng một trận, chỉ gửi lệnh cho nhau (không gửi hình hay vị trí quân).
   Một máy làm chủ nhịp: gom lệnh của mọi người thành từng lượt có số thứ tự rồi phát ra; máy khác chạy theo đúng thứ tự đó.
   Chủ nhịp mất kết nối thì máy còn lại xếp trước nhất làm thay. Ai rớt mạng thì máy chơi hộ, vào lại thì trả quân.
   DN.Net(bus, me): bus = { send(msg), on: hàm nhận msg, close() }; me = { uid, name }. Không dùng DOM, chạy được trong Node (tests/dungnuoc-net.test.js). */
(function (root) {
  'use strict';
  const req = typeof require === 'function';
  const D = req ? require('./dn-data.js') : root.DN.data, X = req ? require('./dn-sim.js') : root.DN.sim, AI = req ? require('./dn-ai.js') : root.DN.ai;
  const CHUNK = 60000, KEEP = 4000, HASH = 25; // cỡ mảnh ảnh trận; số lượt giữ lại; cứ mấy lượt thì đối chiếu một lần
  const now = () => Date.now(), rid = () => Math.random().toString(36).slice(2, 10);

  function Net(bus, me, o) {
    o = o || {}; const N = this; N.bus = bus; N.uid = me.uid; N.name = String(me.name || 'Người chơi').slice(0, 24); N.cid = rid(); N.on = o.on || function () {}; N.phase = 'join';
    N.room = null; N.host = false; N.ep = 0; N.seen = {}; N.hostAt = now(); N.w = null; N.seat = 0; N.turns = new Map(); N.next = 0; N.made = 0; N.tt = 2; N.out = []; N.pend = []; N.hash = {}; N.tk = 0; N.hold = false; N.snap = null; N.lost = {}; N.ready = {}; N.gen = 0; N.closed = false; N.asked = 0; N.stat = { stall: 0, resync: 0 };
    bus.on = (m) => { if (!N.closed && m && typeof m === 'object') N.recv(m); };
    if (bus.me) bus.me(N.cid);
    N.iv = setInterval(() => N.beat(), o.beat || 50);
  }
  Net.X = X;
  const P = Net.prototype;
  P.send = function (k, m) { if (this.closed) return; this.bus.send(Object.assign({ k: k, f: this.cid, u: this.uid, e: this.ep }, m || {})); };
  P.close = function (quiet) { if (this.closed) return; if (!quiet) this.send('bye', { p: this.seat }); this.closed = true; clearInterval(this.iv); this.bus.close(); };
  P.link = function () { if (this.bus.peers && this.room) this.bus.peers(this.room.seats.filter((s) => s.uid && !s.left && s.cid !== this.cid && !this.lost[this.room.seats.indexOf(s)]).map((s) => s.cid)); };
  P.relay = function () { return !!this.bus.all && !this.bus.all(); }; // có người phải đi qua kênh Supabase
  P.led = function () { return this.bus.led ? this.bus.led.d : undefined; };
  P.fire = function (t, a) { this.on(t, a); };

  // ---------- Phòng chờ ----------
  /* room: { opt: {type,size,start,age,pop,relics,reveal,speed}, seats: [{uid,cid,name,civ,team,color} | {ai,civ,team,color,name}], host: cid } */
  P.create = function (opt, civ) { this.host = true; this.ep = 1; this.phase = 'lobby'; this.room = { opt: opt, host: this.cid, seats: [{ uid: this.uid, cid: this.cid, name: this.name, civ: civ, team: 1, color: 1 }] }; this.push(); };
  P.join = function (civ) { this.civ = civ; this.phase = 'join'; this.joinAt = now(); this.hi(); };
  P.hi = function () { this.hiAt = now(); this.send('hi', { name: this.name, civ: this.civ, l: this.led() }); };
  P.push = function () { this.roomAt = now(); this.send('room', { r: this.room, l: this.led() }); this.link(); this.fire('room', this.room); };
  P.mySeat = function () { return this.room ? this.room.seats.findIndex((s) => s.uid === this.uid) : -1; };
  const freeColor = (R) => { for (let c = 1; c < D.COLORS.length; c++) if (!R.seats.some((s) => s.color === c)) return c; return 1; };
  const freeTeam = (R) => { for (let t = 1; t <= 4; t++) if (!R.seats.some((s) => s.team === t)) return t; return 4; };
  P.addAI = function (lv) { const R = this.room; if (!this.host || R.seats.length >= 4) return; R.seats.push({ ai: lv || 3, civ: '', team: freeTeam(R), color: freeColor(R), name: 'Máy' }); this.push(); };
  P.drop = function (i) { const R = this.room, s = R.seats[i]; if (!this.host || !s || s.uid === this.uid) return; R.seats.splice(i, 1); if (s.uid) this.send('kick', { to: s.cid }); this.push(); };
  P.setSeat = function (i, d) { // đổi dân tộc, đội; chủ phòng đổi được cả ghế máy
    const s = this.room && this.room.seats[i]; if (!s) return; if (!this.host) { if (s.uid === this.uid) { Object.assign(s, d); this.send('seat', { d: { civ: s.civ, team: s.team } }); this.fire('room', this.room); } return; }
    if (s.uid && s.uid !== this.uid) return; Object.assign(s, d); this.push();
  };
  P.setOpt = function (d) { if (!this.host) return; Object.assign(this.room.opt, d); this.push(); };
  P.canGo = function () { const R = this.room; if (this.relay() && this.bus.led && this.bus.led.state() === 'full') return 'Tháng này game đã dùng hết phần tin được dành. Chỉ vào trận được khi các máy nối thẳng với nhau'; if (R && this.map && this.map.starts.filter(Boolean).length < R.seats.length) return 'Bản đồ này chỉ có chỗ cho ' + this.map.starts.filter(Boolean).length + ' người chơi'; if (!R || R.seats.length < 2) return 'Cần ít nhất 2 người, hoặc thêm máy'; const t = {}; R.seats.forEach((s) => { t[s.team] = 1; }); return Object.keys(t).length < 2 ? 'Cần ít nhất 2 đội khác nhau' : ''; };
  P.go = function () {
    if (!this.host || this.canGo()) return; const R = this.room, civs = Object.keys(D.C), r = () => civs[Math.floor(Math.random() * civs.length)], names = ['Lạc Hầu', 'Thục Vương', 'Tướng Cao'], op = R.opt, SZ = { S: 80, M: 104, L: 128, X: 152 };
    const n = R.seats.length, size = Math.min(168, (SZ[op.size] || 80) + (n > 2 ? (n - 2) * 12 : 0));
    this.cfg = { seed: Math.floor(Math.random() * 1e9), type: op.type, size: size, start: op.start, age: op.age, popMax: op.pop, map: this.map ? root.DN.useMap(this.map, op.relics, R.seats) : undefined, relics: op.relics, ruins: op.relics, wonder: op.relics, reveal: op.reveal, cheat: 0, players: R.seats.map((s, i) => ({ name: s.uid ? s.name : names[i % 3], civ: s.civ || r(), team: s.team, color: s.color, ai: s.uid ? 0 : s.ai })) };
    this.speed = op.speed || 1.5; this.phase = 'load'; this.ready = {}; this.ready[this.cid] = 1; this.goAt = now(); this.sendGo(); this.begin(X.create(this.cfg), 0);
  };
  P.sendGo = function () { this.goLast = now(); this.send('go', { c: this.cfg, s: this.speed, r: this.room }); };
  P.begin = function (w, n) {
    this.w = w; w.brain = AI.think; this.next = n; this.made = Math.max(this.made, n); this.tk = 0; this.tt = Math.max(2, Math.round(2 * this.speed)); this.seat = this.mySeat() + 1; this.hash = {}; this.top = 0; this.far = n - 1; this.hold = false; if (this.phase !== 'play') this.phase = this.host ? 'load' : 'play'; this.hostAt = now(); this.gen = now(); this.link(); this.fire('start', w);
  };
  P.msTurn = function () { return this.tt * 1000 / X.TPS / this.speed; };

  // ---------- Nhận tin ----------
  P.recv = function (m) {
    if (m.f === this.cid || (m.to && m.to !== this.cid)) return; const t = now(); this.seen[m.f] = t;
    if (m.u) this.seen['u' + m.u] = t; if (m.l && this.bus.led) this.bus.led.merge(m.l);
    switch (m.k) {
      case 'hi': this.onHi(m); return;
      case 'room': if (this.host && m.e <= this.ep) return; if (this.phase === 'join' || this.phase === 'lobby') { const mine = m.r.seats.some((s) => s.cid === this.cid); if (!mine) { if (this.phase === 'lobby') { this.fire('kick'); this.close(true); } return; } this.host = false; this.ep = m.e; this.room = m.r; this.phase = 'lobby'; this.hostAt = t; this.link(); this.fire('room', this.room); } return;
      case 'full': if (this.phase === 'join') this.fire('full'); return;
      case 'kick': this.fire('kick'); this.close(true); return;
      case 'seat': { if (!this.host || this.phase !== 'lobby') return; const s = this.room.seats.find((q) => q.cid === m.f); if (!s || !m.d) return; if (D.C[m.d.civ] || m.d.civ === '') s.civ = m.d.civ; if (m.d.team >= 1 && m.d.team <= 4) s.team = m.d.team | 0; this.push(); return; }
      case 'bye': this.onBye(m); return;
      case 'go': if (this.host || this.phase === 'play') { if (!this.host) this.send('up', {}); return; } if (!m.r.seats.some((s) => s.cid === this.cid)) return; this.ep = m.e; this.room = m.r; this.cfg = m.c; this.speed = m.s; this.begin(X.create(m.c), 0); this.send('up', {}); return;
      case 'stop': if (this.w) this.fire('stop'); return;
      case 'up': this.ready[m.f] = 1; return;
      case 'say': this.fire('say', { u: m.u, m: String(m.m || '').slice(0, 200), team: m.t, sys: m.s, name: this.nameOf(m.u) }); return;
      case 'snap': this.onSnap(m); return;
      default:
    }
    if (!this.w) return;
    switch (m.k) {
      case 'c': if (this.host && Array.isArray(m.c)) { const s = this.room.seats.findIndex((q) => q.uid === m.u); if (s >= 0) m.c.slice(0, 60).forEach((c) => { if (c && typeof c.k === 'string' && c.k !== 'ctl' && c.k !== 'cheat') { c.p = s + 1; this.pend.push(c); } }); } return;
      case 't': if (m.e < this.ep && this.host) this.told(); if (m.e < this.ep || (this.host && m.e === this.ep)) return; if (m.e > this.ep) this.follow(m); this.hostAt = t; this.put(m.n, m.c); return;
      case 'ts': if (m.e < this.ep && !m.x) { if (this.host) this.told(); return; } if (!m.to && !m.x) { if (this.host && m.e === this.ep) return; if (m.e > this.ep) this.follow(m); } if (!this.host) this.hostAt = t; m.L.forEach((c, i) => { if (this.host && this.took && m.n + i >= this.made) { this.made = m.n + i + 1; } this.put(m.n + i, c); }); return;
      case 'who': if (this.host && m.e < this.ep) this.told(); return;
      case 'need': if (this.host) this.giveTurns(m.f, m.n); return;
      case 'hb': if (this.host) this.check(m); return;
      case 'host': if (m.e < this.ep || (m.e === this.ep && this.host && this.cid < m.f)) { return; } this.follow(m); { const L = []; for (let i = m.n; this.turns.has(i); i++) L.push(this.turns.get(i)); if (L.length) this.send('ts', { to: m.f, n: m.n, L: L, x: 1 }); } return;
      default:
    }
  };
  P.told = function () { if (now() - (this.toldAt || 0) < 700) return; this.toldAt = now(); this.send('host', { n: this.made }); };
  P.nameOf = function (u) { const s = this.room && this.room.seats.find((q) => q.uid === u); return s ? s.name : 'Khách'; };
  P.follow = function (m) { this.ep = m.e; this.host = false; this.took = 0; this.hostAt = now(); this.room.host = m.f; this.fire('net', 'ok'); };
  P.onHi = function (m) {
    if (!this.host) return; const R = this.room; let i = R.seats.findIndex((s) => s.uid === m.u);
    if (this.phase === 'lobby') { if (i < 0) { if (R.seats.length >= 4) { this.send('full', { to: m.f }); return; } R.seats.push({ uid: m.u, cid: m.f, name: String(m.name || 'Khách').slice(0, 24), civ: D.C[m.civ] ? m.civ : 'vanlang', team: freeTeam(R), color: freeColor(R) }); } else R.seats[i].cid = m.f; this.push(); return; }
    if (i < 0) { this.send('full', { to: m.f, play: 1 }); return; } if (R.seats[i].cid === m.f && this.snapTo === m.f && now() - this.snapAt < 8000) return;
    R.seats[i].cid = m.f; this.ready[m.f] = 1; this.back(i); this.link(); this.giveSnap(m.f);
  };
  P.back = function (i) { const pl = this.w.pl[i + 1]; if (this.lost[i]) { delete this.lost[i]; this.fire('say', { sys: 1, m: this.room.seats[i].name + ' đã vào lại' }); } if (pl && pl.ai && this.room.seats[i].uid) this.pend.push({ k: 'ctl', p: i + 1, v: 0 }); };
  P.onBye = function (m) {
    if (this.phase === 'lobby') { if (this.host) { const i = this.room.seats.findIndex((s) => s.cid === m.f); if (i > 0) { this.room.seats.splice(i, 1); this.push(); } } else if (this.room && this.room.host === m.f) { this.fire('gone'); this.close(true); } return; }
    if (!this.w) return; const i = this.room.seats.findIndex((s) => s.cid === m.f); if (i < 0) return; this.room.seats[i].left = 1; this.link(); if (this.host) this.pend.push({ k: 'resign', p: i + 1 }); else if (this.room.host === m.f) { this.hostAt = now() - 9001; }
  };

  // ---------- Lượt ----------
  P.put = function (n, c) { if (n < this.next || this.turns.has(n)) return; this.turns.set(n, c || []); if (n > this.far) this.far = n; };
  P.cmd = function (c) { if (!this.w) return; c.p = this.seat; if (this.host) this.pend.push(c); else this.out.push(c); };
  P.make = function (two) { // chủ nhịp đóng một lượt (hai lượt một tin khi phải đi qua kênh)
    const c = this.pend; this.pend = []; const n = this.made++; this.turns.set(n, c); if (two) { this.turns.set(this.made++, []); this.send('ts', { n: n, L: [c, []] }); } else this.send('t', { n: n, c: c }); };
  P.lag = function () { let k = 0; while (this.turns.has(this.next + k) && k < KEEP) k++; return k * this.tt - this.tk; };
  /* Chạy một nhịp nếu đã có lượt. Trả false khi phải chờ. */
  P.step = function () {
    const w = this.w; if (!w || this.phase === 'load') return false; if (this.tk === 0) { if (!this.turns.has(this.next)) { if (!this.hold) { this.hold = true; this.stat.stall++; } return false; } if (this.hold) { if (this.far <= this.next && now() - this.hostAt < 600) return false; this.hold = false; } }
    const c = this.tk === 0 ? this.turns.get(this.next) : []; X.step(w, c.map((q) => Object.assign({}, q))); this.tk++;
    if (this.tk >= this.tt) { this.tk = 0; this.next++; if (this.next % HASH === 0) { this.hash[this.next] = X.checksum(w); delete this.hash[this.next - HASH * 60]; this.top = this.next; } this.turns.delete(this.next - KEEP); }
    return true;
  };
  P.giveTurns = function (to, n) { if (n >= this.made) return; if (!this.turns.has(n)) { this.giveSnap(to); return; } let L = [], sz = 0, a = n; for (let i = n; i < this.made && L.length < 1500; i++) { const c = this.turns.get(i); L.push(c); sz += 6 + (c.length ? JSON.stringify(c).length : 0); if (sz > CHUNK) { this.send('ts', { to: to, n: a, L: L }); a = i + 1; L = []; sz = 0; } } if (L.length) this.send('ts', { to: to, n: a, L: L }); };
  P.check = function (m) { const i = this.room.seats.findIndex((s) => s.uid === m.u); if (i >= 0 && this.lost[i]) this.back(i); if (!m.n || !(m.n in this.hash)) return; if (this.hash[m.n] !== m.h) { if (this.snapTo === m.f && now() - this.snapAt < 9000) return; this.stat.resync++; this.giveSnap(m.f); } };

  // ---------- Ảnh trận: cho người vào lại hoặc bị lệch ----------
  P.giveSnap = function (to) {
    if (this.tk !== 0) { this.wantSnap = to; return; } this.snapTo = to; this.snapAt = now(); const n = this.next, head = { to: to, n: n, s: this.speed, r: this.room, tt: this.tt, id: rid() }, raw = X.save(this.w);
    pack(raw).then((z) => { const q = Math.ceil(z.length / CHUNK); for (let i = 0; i < q; i++) this.send('snap', Object.assign({ i: i, q: q, d: z.slice(i * CHUNK, (i + 1) * CHUNK) }, head)); if (this.host && this.made > n) this.giveTurns(to, n); });
  };
  P.onSnap = function (m) {
    if (this.host || m.e < this.ep) return; if (!this.snap || this.snap.id !== m.id) this.snap = { id: m.id, d: [], c: 0 }; const s = this.snap; if (s.d[m.i] == null) { s.d[m.i] = m.d; s.c++; } if (s.c < m.q) return; this.snap = null;
    unpack(s.d.join('')).then((raw) => { if (this.closed) return; const w = X.load(raw), first = !this.w; this.ep = m.e; this.room = m.r; this.speed = m.s; this.turns.clear(); this.far = m.n - 1; this.phase = 'play'; this.begin(w, m.n); if (!first) this.fire('resync'); });
  };

  // ---------- Đồng hồ ----------
  P.beat = function () {
    const t = now(); if (this.closed) return; const gap = t - (this.beatAt || t); this.beatAt = t;
    if (this.phase === 'join') { if (t - this.joinAt > 12000) { this.fire('none'); this.close(true); } else if (t - this.hiAt > 1500) this.hi(); return; }
    if (this.phase === 'lobby') { if (this.bus.tick && t - (this.lnAt || 0) > 2000) { this.lnAt = t; this.bus.tick(); }
      if (this.host) { if (t - this.roomAt > 8000) { const n0 = this.room.seats.length; this.room.seats = this.room.seats.filter((s) => !s.uid || s.uid === this.uid || t - (this.seen[s.cid] || (this.seen[s.cid] = t)) < 32000); if (n0 !== this.room.seats.length) this.push(); else { this.roomAt = t; this.send('room', { r: this.room, l: this.led() }); } } } else { if (t - (this.hbAt || 0) > 10000) { this.hbAt = t; this.send('hb', {}); } if (t - this.hostAt > 30000) { this.fire('gone'); this.close(true); } }
      return;
    }
    if (!this.w) return; if (t - (this.lnAt || 0) > 2000) { this.lnAt = t; if (this.bus.tick) this.bus.tick(); const rl = this.relay() ? 'relay' : 'direct', q = this.bus.led ? this.bus.led.state() : 'ok'; if (rl !== this.rl && t - (this.stAt || (this.stAt = t)) > 4000) { this.rl = rl; this.fire('net', rl); } if (rl === 'relay' && q !== this.lq) { this.lq = q; if (q === 'near') this.fire('quota', q); if (q === 'full' && this.host) { this.send('stop', {}); this.fire('stop'); return; } } }
    if (this.wantSnap && this.tk === 0) { const q = this.wantSnap; this.wantSnap = null; this.giveSnap(q); }
    if (this.host) {
      if (this.phase === 'load') { const all = this.room.seats.every((s) => !s.uid || this.ready[s.cid]); if (all || t - this.goAt > 12000) { this.phase = 'play'; this.gen = t; } else if (t - this.goLast > 1500) this.sendGo(); return; }
      if (gap > 5000) { this.quiet = t + 1200; this.send('who', {}); } if (this.quiet && t < this.quiet) { this.gen = t; return; } this.quiet = 0; if (this.w.over && this.lag() > 20) return;
      const ms = this.msTurn(); if (t - this.gen > 3000) this.gen = t - 3000; const two = this.relay(); while (t - this.gen >= ms * (two ? 2 : 1)) { this.gen += ms * (two ? 2 : 1); this.make(two); }
      if (t - (this.chkAt || 0) > 1000) { this.chkAt = t; this.room.seats.forEach((s, i) => { if (!s.uid || s.uid === this.uid || this.lost[i] || s.left) return; const a = Math.max(this.seen[s.cid] || 0, this.goAt || 0, this.tookAt || 0); if (t - a > 20000) { this.lost[i] = 1; this.link(); const pl = this.w.pl[i + 1]; if (pl && !pl.dead) { this.pend.push({ k: 'ctl', p: i + 1, v: 3 }); this.say(s.name + ' mất kết nối, máy chơi hộ', 1); } } }); }
      return;
    }
    if (this.out.length) { const c = this.out; this.out = []; this.send('c', { c: c }); }
    if (t - (this.hbAt || 0) > (this.relay() ? 6000 : 4000)) { this.hbAt = t; const n = this.top; this.send('hb', n ? { n: n, h: this.hash[n] } : {}); }
    // Thiếu lượt ở giữa hoặc im lâu: hỏi lại.
    let i = this.next, gapN = -1; while (this.turns.has(i)) i++; if (i < this.far || t - this.hostAt > 1500) gapN = i; if (gapN >= 0 && t - this.asked > 1200) { this.asked = t; this.send('need', { n: gapN }); }
    const q = t - this.hostAt; if (q > 3500 && !this.slow) { this.slow = 1; this.fire('net', 'slow'); } else if (q < 1500 && this.slow) { this.slow = 0; this.fire('net', 'ok'); }
    if (gap > 5000) { this.hostAt = Math.max(this.hostAt, t - 4000); return; } // vừa mở lại máy: đợi tin đã
    if (q > 9000) { // chủ nhịp mất: người xếp trước nhất còn sống làm thay
      const R = this.room, live = R.seats.filter((s) => s.uid && !s.left && s.cid !== R.host && (s.cid === this.cid || t - (this.seen[s.cid] || 0) < 9000)), r = live.findIndex((s) => s.cid === this.cid); if (r >= 0 && q > 9000 + r * 2500) this.take();
    }
  };
  P.take = function () {
    const R = this.room, old = R.seats.findIndex((s) => s.cid === R.host); this.ep++; this.host = true; this.took = 1; this.tookAt = now(); R.host = this.cid; this.link(); let n = this.next; while (this.turns.has(n)) n++; this.made = n; [...this.turns.keys()].forEach((k) => { if (k > n) this.turns.delete(k); }); this.far = n - 1;
    this.send('host', { n: n }); this.quiet = now() + 1000; this.gen = now(); this.phase = 'play'; if (old >= 0 && R.seats[old].left) this.pend.push({ k: 'resign', p: old + 1 }); this.pend = this.pend.concat(this.out); this.out = []; this.slow = 0; this.fire('net', 'host'); };
  P.say = function (m, sys, team) { this.send('say', { m: m, t: team || 0, s: sys ? 1 : 0 }); this.fire('say', { u: this.uid, m: m, name: this.name, sys: sys }); };

  // ---------- Nén ----------
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }, unb = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function pipe(u, T) { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(T)).arrayBuffer()); }
  async function pack(s) { const u = new TextEncoder().encode(s); return typeof CompressionStream === 'function' ? 'z' + b64(await pipe(u, new CompressionStream('gzip'))) : 'r' + b64(u); }
  async function unpack(s) { const u = unb(s.slice(1)); return new TextDecoder().decode(s[0] === 'z' ? await pipe(u, new DecompressionStream('gzip')) : u); }

  // ---------- Đường truyền Supabase Realtime (kênh theo mã phòng) ----------
  function supaBus(client, code, st) {
    const b = { on: null, q: [], up: false }; const ch = client.channel('dn-' + code, { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: 'm' }, (p) => { if (b.on) b.on(p.payload); }).subscribe((s) => { b.up = s === 'SUBSCRIBED'; if (b.up) { const q = b.q; b.q = []; q.forEach(b.send); } if (st) st(s); });
    b.send = (m) => { if (!b.up) { if (m.k !== 't' && b.q.length < 200) b.q.push(m); return; } ch.send({ type: 'broadcast', event: 'm', payload: m }); }; b.close = () => { setTimeout(() => client.removeChannel(ch), 300); }; return b;
  }
  const code = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', u = new Uint32Array(6); (root.crypto || globalThis.crypto).getRandomValues(u); return Array.from(u, (q) => A[q % 32]).join(''); };
  Net.supaBus = supaBus; Net.code = code; Net.pack = pack; Net.unpack = unpack;
  if (typeof module !== 'undefined' && module.exports) module.exports = Net;
  root.DN = root.DN || {}; root.DN.Net = Net;
})(typeof self !== 'undefined' ? self : globalThis);
