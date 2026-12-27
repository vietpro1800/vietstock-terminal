/* Đế Chế Việt (tên cũ Dựng Nước) — bộ máy trận đấu. Tất định: bước cố định 10 nhịp/giây, chỉ số nguyên, ngẫu nhiên có hạt giống, thay đổi duy nhất từ ngoài là lệnh.
   Hai máy cùng thiết lập + cùng danh sách lệnh theo nhịp → cùng một trận (kiểm bằng checksum). Không DOM. */
(function (root) {
  'use strict';
  const req = typeof require === 'function';
  const D = req ? require('./dn-data.js') : root.DN.data, M = req ? require('./dn-map.js') : root.DN.map, P = req ? require('./dn-path.js') : root.DN.path;
  const S = 1024, TPS = 10; // đơn vị nhỏ mỗi ô, nhịp mỗi giây
  const rnd = (w, n) => M.rnd(w, n);
  const isqrt = (n) => { let r = Math.floor(Math.sqrt(n)); while (r * r > n) r--; while ((r + 1) * (r + 1) <= n) r++; return r; };
  const START = { low: { f: 200, w: 200, s: 150, g: 0 }, std: { f: 250, w: 250, s: 150, g: 50 }, high: { f: 700, w: 700, s: 450, g: 400 }, max: { f: 4000, w: 4000, s: 2500, g: 2500 } };
  const WIN_T = 600 * TPS; // giữ kỳ quan / di vật / phế tích bao lâu thì thắng

  // ---------- Chỉ số ----------
  function classes(t) {
    if (D.B[t]) return D.B[t].cls.concat([t]);
    const u = D.U[t], c = u.cls.concat([t]);
    if (u.lv[0].at === 'p') c.push('missile'); else if (u.lv[0].at === 'm' && c.indexOf('mil') >= 0 && !u.water) c.push('melee');
    if (c.indexOf('cav') >= 0 || c.indexOf('char') >= 0 || c.indexOf('eleph') >= 0) c.push('mount');
    if (c.indexOf('arch') >= 0 && t !== 'sling') c.push('archery');
    return c;
  }
  const CLS = {}; Object.keys(D.U).forEach((k) => { CLS[k] = classes(k); }); Object.keys(D.B).forEach((k) => { CLS[k] = classes(k); });
  function buildStats(w, p) {
    const pl = w.pl[p], st = {}, vars = {};
    const effs = []; if (pl.civ && D.C[pl.civ]) D.C[pl.civ].e.forEach((e) => effs.push(e));
    Object.keys(D.T).forEach((k) => { if (pl.tech[k] && D.T[k].e) D.T[k].e.forEach((e) => effs.push(e)); });
    const lv = {}; effs.forEach((e) => { if (e[0] === 'lv') lv[e[1]] = Math.max(lv[e[1]] || 1, e[2]); else if (e[0] === 'p') vars[e[1]] = (vars[e[1]] || 0) + e[2]; });
    const apply = (s, cl) => {
      effs.forEach((e) => { if (e[0] === '+' && cl.indexOf(e[1]) >= 0 && (s[e[2]] || e[2] === 'ar0' || e[2] === 'ar1')) s[e[2]] += e[3]; });
      effs.forEach((e) => { if (e[0] === '%' && cl.indexOf(e[1]) >= 0) { if (e[2] === 'cost') Object.keys(s.cost).forEach((r) => { s.cost[r] = Math.floor(s.cost[r] * e[3] / 100); }); else s[e[2]] = Math.floor(s[e[2]] * e[3] / 100); } });
    };
    Object.keys(D.U).forEach((k) => {
      const u = D.U[k], L = Math.min(u.lv.length, lv[k] || 1), x = u.lv[L - 1];
      const s = { n: x.n, lv: L, hp: x.hp, atk: x.atk, at: x.at, rl: Math.round(x.rl * TPS), rg: Math.round((x.rg || 0) * S), min: Math.round((x.min || 0) * S), ar0: x.ar[0], ar1: x.ar[1], sp: Math.round(x.sp * S / TPS), los: u.los, r: u.r, bn: x.bn || null, splash: x.splash || 0, conv: x.conv || 100, cost: Object.assign({}, u.cost || {}), tt: (u.tt || 0) * TPS };
      apply(s, CLS[k]); st[k] = s;
    });
    Object.keys(D.B).forEach((k) => {
      const b = D.B[k];
      const s = { n: b.n, hp: b.hp, atk: b.atk || 0, at: b.at || 'p', rl: Math.round((b.rl || 1) * TPS), rg: Math.round((b.rg || 0) * S), min: 0, ar0: b.cls.indexOf('wall') >= 0 || b.cls.indexOf('tower') >= 0 ? 3 : 0, ar1: b.cls.indexOf('wall') >= 0 || b.cls.indexOf('tower') >= 0 ? 12 : 4, los: b.los, cost: Object.assign({}, b.cost), bt: b.bt * TPS * 100, bn: null, splash: 0 };
      apply(s, CLS[k]); st[k] = s;
    });
    pl.st = st; pl.va = vars;
  }
  const v = (pl, k) => pl.va[k] || 0;

  // ---------- Tạo trận ----------
  /* opt: { seed, type, size, players: [{ name, civ, team, color, ai }], start, age, popMax, wonder, relics, ruins, reveal } ; người chơi đánh số từ 1, 0 là rừng. */
  function create(opt) {
    opt = JSON.parse(JSON.stringify(opt));
    const m = opt.map ? M.fromMap(opt.map) : M.generate({ seed: opt.seed, type: opt.type, size: opt.size, players: opt.players.length, teams: opt.players.map((p) => p.team), relics: opt.relics, ruins: opt.ruins });
    const N = m.size;
    const w = { ver: 1, opt: opt, N: N, t: 0, r: opt.seed ^ 0x2545F491, E: [null], U: [], B: [], Pj: [], M: [], pl: [], ev: [], pq: [], over: null, terr: m.terr, water: m.water, stat: [], mk: { f: 100, w: 100, s: 130 } };
    w.pl.push(player(w, { name: 'Rừng', civ: null, team: 0, color: 0 }, 0));
    opt.players.forEach((p, i) => w.pl.push(player(w, p, i + 1)));
    grids(w);
    m.objs.forEach((o) => addRes(w, o.t, o.x, o.y, D.R[o.t].amt));
    w.pl.forEach((p, i) => buildStats(w, i));
    m.starts.forEach((s, i) => {
      if (i >= opt.players.length) return; if (!s || opt.nobase) { const p = i + 1, q = s || { x: N >> 1, y: N >> 1 }; w.pl[p].home = [q.x, q.y]; for (let a = 2; a <= (opt.age || 1); a++) { w.pl[p].tech['age' + a] = 1; w.pl[p].age = a; } buildStats(w, p); return; }
      const p = i + 1, b = addBuilding(w, 'tc', p, s.x - 1, s.y - 1, true);
      w.pl[p].home = [b.x + 1, b.y + 1];
      const vil = w.pl[p].civ === 'thuong' ? 3 : 3;
      for (let k = 0; k < vil; k++) spawn(w, 'vil', p, (s.x - 1 + k) * S + 512, (s.y + 3) * S + 512);
      if (opt.age > 1) for (let a = 2; a <= opt.age; a++) { w.pl[p].tech['age' + a] = 1; w.pl[p].age = a; }
      buildStats(w, p);
    });
    m.animals.forEach((a) => spawn(w, a.t, 0, a.x * S + 512, a.y * S + 512));
    m.relics.forEach((a) => spawn(w, 'relic', 0, a.x * S + 512, a.y * S + 512));
    m.ruins.forEach((a) => addBuilding(w, 'ruin', 0, a.x, a.y, true));
    (m.put || []).forEach((q) => { if (q[1] >= w.pl.length) return; if (D.B[q[0]]) { if (canStand(w, q[0], q[2], q[3])) addBuilding(w, q[0], q[1], q[2], q[3], true); } else if (D.U[q[0]]) spawn(w, q[0], q[1], q[2] * S + 512, q[3] * S + 512); });
    if (opt.reveal) w.pl.forEach((p) => p.exp.fill(1));
    w.nrelic = m.relics.length; w.nruin = m.ruins.length;
    w.ev.length = 0;
    return w;
  }
  // Ô có đặt được nhà vẽ sẵn không (chỉ xét đất trống, không xét tầm nhìn hay điều kiện xây).
  function canStand(w, t, x, y) { const z = D.B[t].sz, N = w.N, wet = t === 'dock'; for (let j = 0; j < z; j++) for (let i = 0; i < z; i++) { const a = x + i, b = y + j; if (a < 1 || b < 1 || a >= N - 1 || b >= N - 1 || w.occ[b * N + a] || (w.terr[b * N + a] > 4) !== wet) return false; } return true; }
  function player(w, p, i) {
    const N = w.N;
    return { i: i, name: p.name, civ: p.civ, team: p.team, color: p.color == null ? i : p.color, ai: p.ai || 0, res: Object.assign({ f: 0, w: 0, s: 0, g: 0 }, START[w.opt.start] || START.std), age: 1, tech: {}, busy: {}, pop: 0, cap: 0, dead: 0,
      reseed: 1, k: { kill: 0, lost: 0, raze: 0, blost: 0, made: 0, f: 0, w: 0, s: 0, g: 0, conv: 0, maxpop: 0 }, hold: {}, A: null, tr: 'w',
      exp: new Uint8Array(N * N), vis: new Uint16Array(N * N) };
  }
  function grids(w) {
    const N = w.N; w.P = P.make(N); w.occ = new Int32Array(N * N); w.res2 = new Int32Array(N * N); w.bk = new Int32Array(N * N); w.bn = null;
    for (let i = 0; i < N * N; i++) w.P.flag[i] = w.terr[i] > 4 ? P.LAND : P.WATER;
  }
  const tile = (w, x, y) => { const N = w.N; let a = Math.floor(x / S), b = Math.floor(y / S); a = a < 0 ? 0 : a >= N ? N - 1 : a; b = b < 0 ? 0 : b >= N ? N - 1 : b; return b * N + a; };
  function addRes(w, t, x, y, amt) {
    const d = D.R[t], e = { i: w.E.length, k: 'r', t: t, x: x, y: y, amt: amt, p: 0 };
    w.E.push(e); const q = y * w.N + x;
    if (d.block) { w.occ[q] = e.i; w.P.flag[q] |= P.OBJ; w.P.ver++; } else if (t !== 'meat') w.res2[q] = e.i;
    return e;
  }
  function dropRes(w, e) {
    const q = e.t === 'meat' ? -1 : e.y * w.N + e.x; e.dead = 1;
    if (q >= 0) { if (w.occ[q] === e.i) { w.occ[q] = 0; w.P.flag[q] &= ~P.OBJ; w.P.ver++; } if (w.res2[q] === e.i) w.res2[q] = 0; }
    if (e.t === 'meat') { const i = w.M.indexOf(e.i); if (i >= 0) w.M.splice(i, 1); }
    w.E[e.i] = null; w.ev.push(['gone', e.i, e.t, e.x, e.y]);
  }
  function spawn(w, t, p, x, y) {
    const st = w.pl[p].st[t], u = { i: w.E.length, k: 'u', t: t, p: p, x: x, y: y, hp: st.hp, d: (w.E.length * 3) & 7, cd: 0, wu: 0, wt: 0, o: { k: 'idle' }, q: [], pa: [], pi: 0, pg: null, ps: 0, vt: -1, sc: 0, mv: 0, an: 0, at: 0 };
    if (t === 'vil') { u.res = null; u.amt = 0; u.pr = 0; } else if (t === 'fish') { u.res = 'f'; u.amt = 0; u.pr = 0; } else if (t === 'priest') u.fa = 1000; else if (t === 'trade') u.amt = 0;
    if (D.U[t].cap) u.load = [];
    w.E.push(u); w.U.push(u); look(w, u, 1); if (p) { w.pl[p].k.made++; countPop(w, p); }
    return u;
  }
  function addBuilding(w, t, p, x, y, done) {
    const d = D.B[t], st = w.pl[p].st[t], b = { i: w.E.length, k: 'b', t: t, p: p, x: x, y: y, sz: d.sz, hp: done ? st.hp : 1, pr: done ? st.bt : 0, ok: done ? 1 : 0, q: [], rl: null, cd: 0, bt: -1, bc: 0 };
    if (d.food) { b.food = d.food + v(w.pl[p], 'farmf'); b.fw = 0; }
    w.E.push(b); w.B.push(b); mark(w, b, 1); lookB(w, b, 1);
    if (done) finished(w, b, true);
    return b;
  }
  function mark(w, b, on) {
    const d = D.B[b.t], N = w.N; if (d.walk) { for (let j = 0; j < b.sz; j++) for (let i = 0; i < b.sz; i++) w.res2[(b.y + j) * N + b.x + i] = on ? b.i : 0; return; }
    for (let j = 0; j < b.sz; j++) for (let i = 0; i < b.sz; i++) {
      const q = (b.y + j) * N + b.x + i; w.occ[q] = on ? b.i : 0;
      if (!on) { w.P.flag[q] &= ~(P.OBJ | P.GATE); } else if (d.gate && b.ok) { w.P.flag[q] = (w.P.flag[q] & ~P.OBJ) | P.GATE; w.P.gate[q] = w.pl[b.p].team; } else { w.P.flag[q] &= ~P.GATE; w.P.flag[q] |= P.OBJ; }
    }
    w.P.ver++;
  }
  function countPop(w, p) {
    const pl = w.pl[p]; let n = 0, cap = 0; const half = v(pl, 'halfpop');
    w.U.forEach((u) => { if (u.p === p && !D.U[u.t].relic) n += half && D.U[u.t].from === 'barracks' ? 1 : 2; });
    w.B.forEach((b) => { if (b.p === p && b.ok && D.B[b.t].pop) cap += D.B[b.t].pop + (b.t === 'house' ? v(pl, 'hpop') : 0); });
    pl.pop = (n + 1) >> 1; pl.cap = Math.min(cap, w.opt.popMax || 100); if (pl.pop > pl.k.maxpop) pl.k.maxpop = pl.pop;
  }

  // ---------- Tầm nhìn ----------
  const CIRC = {};
  function circ(r) { if (CIRC[r]) return CIRC[r]; const a = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) a.push([x, y]); return (CIRC[r] = a); }
  function reveal(w, p, tx, ty, r, on) {
    const N = w.N, pl = w.pl[p], c = circ(r), V = pl.vis, X = pl.exp;
    for (let i = 0; i < c.length; i++) { const x = tx + c[i][0], y = ty + c[i][1]; if (x < 0 || y < 0 || x >= N || y >= N) continue; const q = y * N + x; if (on) { V[q]++; X[q] = 1; } else V[q]--; }
  }
  function look(w, u, on) {
    if (!u.p) return; const N = w.N;
    if (u.vt >= 0) { reveal(w, u.p, u.vt % N, Math.floor(u.vt / N), u.vr, 0); u.vt = -1; }
    if (on && !u.inn) { const q = tile(w, u.x, u.y); u.vt = q; u.vr = w.pl[u.p].st[u.t].los; reveal(w, u.p, q % N, Math.floor(q / N), u.vr, 1); }
  }
  function lookB(w, b, on) { if (!b.p) return; if (b.vr) { reveal(w, b.vp, b.x + (b.sz >> 1), b.y + (b.sz >> 1), b.vr, 0); b.vr = 0; } if (on) { b.vr = b.ok ? w.pl[b.p].st[b.t].los : 2; b.vp = b.p; reveal(w, b.p, b.x + (b.sz >> 1), b.y + (b.sz >> 1), b.vr, 1); } }
  // Người chơi p có thấy ô q không (kể cả đồng minh nếu cả hai có Chữ Viết).
  function sees(w, p, q) {
    const a = w.pl[p]; if (a.vis[q]) return true; if (!v(a, 'sharev')) return false;
    for (let i = 1; i < w.pl.length; i++) if (i !== p && w.pl[i].team === a.team && w.pl[i].vis[q]) return true;
    return false;
  }
  const seesE = (w, p, e) => { if (e.k === 'b') { for (let j = 0; j < e.sz; j++) for (let i = 0; i < e.sz; i++) if (sees(w, p, (e.y + j) * w.N + e.x + i)) return true; return false; } return sees(w, p, e.k === 'u' ? tile(w, e.x, e.y) : e.y * w.N + e.x); };

  // ---------- Khoảng cách, quan hệ ----------
  const foe = (w, a, b) => a !== b && a > 0 && b > 0 && w.pl[a].team !== w.pl[b].team;
  function rectOf(e) { return e.k === 'b' ? [e.x * S, e.y * S, (e.x + e.sz) * S, (e.y + e.sz) * S] : [e.x * S, e.y * S, (e.x + 1) * S, (e.y + 1) * S]; }
  function dist(u, e) {
    if (e.k === 'u') return Math.max(0, isqrt((u.x - e.x) * (u.x - e.x) + (u.y - e.y) * (u.y - e.y)) - D.U[e.t].r);
    const r = rectOf(e), dx = u.x < r[0] ? r[0] - u.x : u.x > r[2] ? u.x - r[2] : 0, dy = u.y < r[1] ? r[1] - u.y : u.y > r[3] ? u.y - r[3] : 0;
    return isqrt(dx * dx + dy * dy);
  }
  const cxy = (e) => e.k === 'u' ? [e.x, e.y] : e.k === 'b' ? [e.x * S + e.sz * 512, e.y * S + e.sz * 512] : [e.x * S + 512, e.y * S + 512];
  function dir8(dx, dy) { const a = Math.abs(dx), b = Math.abs(dy); if (a * 1000 < b * 414) return dy > 0 ? 2 : 6; if (b * 1000 < a * 414) return dx > 0 ? 0 : 4; return dx > 0 ? (dy > 0 ? 1 : 7) : (dy > 0 ? 3 : 5); }
  const face = (u, e) => { const c = cxy(e), dx = c[0] - u.x, dy = c[1] - u.y; if (dx || dy) u.d = dir8(dx, dy); };
  const dom = (u) => (D.U[u.t].water ? 1 : 0);
  const teamOf = (w, u) => w.pl[u.p].team;

  // ---------- Đi lại ----------
  function goal(w, u, x0, y0, x1, y1, adj, fx, fy) {
    const g = u.pg; if (g && u.ps && g[0] === x0 && g[1] === y0 && g[2] === x1 && g[3] === y1 && g[4] === adj && g[5] === fx && g[6] === fy) return;
    u.pg = [x0, y0, x1, y1, adj, fx, fy];
    const N = w.N, s = tile(w, u.x, u.y);
    if (!adj && fx >= 0) { // gần và thẳng: khỏi tìm đường
      const t = tile(w, fx, fy), dx = (t % N) - (s % N), dy = Math.floor(t / N) - Math.floor(s / N);
      if (dx * dx + dy * dy < 100 && P.los(w.P, s, t, dom(u), teamOf(w, u))) { u.pa = []; u.pi = 0; u.ps = 2; return; }
    }
    u.ps = 1; if (!u.pw) { u.pw = 1; w.pq.push(u.i); }
  }
  function solve(w) {
    const PP = w.P; PP.work = 0; let k = 0;
    while (k < w.pq.length && PP.work < 14000) {
      const u = w.E[w.pq[k++]]; if (!u) continue; u.pw = 0; if (u.ps !== 1 || !u.pg || u.inn) continue;
      const g = u.pg, r = P.find(PP, tile(w, u.x, u.y), g[0], g[1], g[2], g[3], g[4], dom(u), teamOf(w, u));
      u.pi = 0; if (r) { u.pa = r; u.ps = 2; if (u.cn) { u.cn = 0; r.unshift(tile(w, u.x, u.y)); } } else { u.pa = []; u.ps = 3; }
    }
    if (k) w.pq.splice(0, k);
  }
  // Một bước theo đường. Trả 1 khi đã tới cuối đường, 0 đang đi / đang chờ đường, -1 không có đường.
  function walk(w, u, speed) {
    if (u.ps === 3) return -1;
    const old = u.pi < u.pa.length;
    if (u.ps === 1 && !old) return 0;
    let sp = speed || w.pl[u.p].st[u.t].sp; const N = w.N, dm = dom(u), tm = teamOf(w, u);
    u.mv = 1;
    while (sp > 0) {
      let tx, ty, last = false;
      if (u.pi < u.pa.length) { const q = u.pa[u.pi]; tx = (q % N) * S + 512; ty = Math.floor(q / N) * S + 512; if (u.pi === u.pa.length - 1 && u.pg[5] >= 0 && u.ps === 2 && q === tile(w, u.pg[5], u.pg[6])) { tx = u.pg[5]; ty = u.pg[6]; } } else {
        if (u.ps === 1) { return 0; }
        if (u.pg && u.pg[5] >= 0 && !P.blocked(w.P, tile(w, u.pg[5], u.pg[6]), dm, tm) && P.los(w.P, tile(w, u.x, u.y), tile(w, u.pg[5], u.pg[6]), dm, tm)) { tx = u.pg[5]; ty = u.pg[6]; last = true; } else { u.mv = 0; return 1; }
      }
      const dx = tx - u.x, dy = ty - u.y, d = isqrt(dx * dx + dy * dy);
      if (dx || dy) u.d = dir8(dx, dy);
      let nx, ny, arr = false;
      if (d <= sp) { nx = tx; ny = ty; sp -= d; arr = true; } else { nx = u.x + Math.trunc(dx * sp / d); ny = u.y + Math.trunc(dy * sp / d); sp = 0; }
      const a = tile(w, u.x, u.y), b = tile(w, nx, ny);
      if (a !== b && P.blocked(w.P, b, dm, tm) && !P.blocked(w.P, a, dm, tm)) { // có vật mới chắn: tìm đường lại
        if (u.rp && w.t - u.rp < 6) { u.mv = 0; return 0; }
        u.rp = w.t; const g = u.pg; u.pg = null; u.pa = []; u.pi = 0; if (g) { goal(w, u, g[0], g[1], g[2], g[3], g[4], g[5], g[6]); if (u.ps === 2) u.pa = [a]; else u.cn = 1; } return 0; // về giữa ô mình trước: đường tính từ giữa ô, đứng lệch thì quẹt góc vật bên cạnh mãi
      }
      u.x = nx; u.y = ny;
      if (arr) { if (last) { u.mv = 0; return 1; } u.pi++; if (u.pi >= u.pa.length && !(u.pg[5] >= 0)) { u.mv = 0; return u.ps === 1 ? 0 : 1; } }
    }
    return 0;
  }
  function goPoint(w, u, x, y) { const q = tile(w, x, y), N = w.N, a = q % N, b = Math.floor(q / N); goal(w, u, a, b, a, b, 0, x, y); return walk(w, u, u.o.sp || 0); }
  // Đi tới cạnh vật e. Đích động thì chỉ tìm đường lại khi nó đã xê dịch.
  function goNear(w, u, e) {
    if (e.k !== 'u') { const z = (e.sz || 1) - 1, wk = e.k === 'b' && D.B[e.t].walk; goal(w, u, e.x, e.y, e.x + z, e.y + z, wk || (e.k === 'r' && !D.R[e.t].block && D.R[e.t].who !== 'v' && dom(u)) ? (dom(u) ? 1 : 0) : 1, -1, -1); return walk(w, u); }
    const q = tile(w, e.x, e.y), N = w.N, a = q % N, b = Math.floor(q / N), g = u.pg;
    if (g && u.ps && u.ge === e.i) { const m = Math.max(Math.abs(g[0] - a), Math.abs(g[1] - b)), far = Math.max(Math.abs(a - Math.floor(u.x / S)), Math.abs(b - Math.floor(u.y / S))); if (m <= (far >> 3) && !(u.ps === 2 && u.pi >= u.pa.length)) return walk(w, u); }
    u.ge = e.i; if (g && u.ps === 3 && w.t % 10) return -1; if (u.ps === 3) u.pg = null;
    goal(w, u, a, b, a, b, dom(u) !== dom(e) ? 1 : 0, e.x, e.y); return walk(w, u);
  }
  const halt = (u) => { u.mv = 0; u.pa = []; u.pi = 0; u.ps = 0; u.pg = null; };

  // ---------- Lệnh trên quân ----------
  function setOrder(w, u, o, queue) {
    if (queue && u.o.k !== 'idle') { if (u.q.length < 30) u.q.push(o); return; }
    u.q = []; begin(w, u, o);
  }
  function begin(w, u, o) { if (u.o.k === 'gather' && u.o.farm) { const b = w.E[u.o.farm]; if (b && b.fw === u.i) b.fw = 0; } u.o = o; u.wu = 0; halt(u); u.an = 0; if (o.k === 'move' || o.k === 'amove' || o.k === 'idle') u.hx = null; }
  function next(w, u) { if (u.q.length) begin(w, u, u.q.shift()); else begin(w, u, { k: 'idle' }); }

  // Kho gần nhất nhận tài nguyên r.
  function dropFor(w, u, r) {
    let best = null, bd = 1e15; const c = P.compAt(w.P, tile(w, u.x, u.y), dom(u), teamOf(w, u)), a = P.comp(w.P, dom(u), teamOf(w, u));
    for (const b of w.B) {
      if (b.p !== u.p || !b.ok) continue; const dr = D.B[b.t].drop; if (!dr || dr.indexOf(r) < 0) continue; if (dom(u) && b.t !== 'dock') continue;
      const m = cxy(b), dx = m[0] - u.x, dy = m[1] - u.y, d = dx * dx + dy * dy; if (d >= bd) continue;
      let ok = false; const N = w.N; for (let j = -1; j <= b.sz && !ok; j++) for (let i = -1; i <= b.sz; i++) { const x = b.x + i, y = b.y + j; if (x < 0 || y < 0 || x >= N || y >= N) continue; if (a[y * N + x] === c) { ok = true; break; } }
      if (ok) { bd = d; best = b; }
    }
    return best;
  }
  // Tài nguyên loại (mảng tên) gần ô (tx, ty) nhất mà tới được.
  function findRes(w, u, types, tx, ty, R) {
    const N = w.N, a = P.comp(w.P, dom(u), teamOf(w, u)), c = P.compAt(w.P, tile(w, u.x, u.y), dom(u), teamOf(w, u));
    let best = null, bd = 1e9;
    const touch = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = x + i, q = y + j; if (p >= 0 && q >= 0 && p < N && q < N && a[q * N + p] === c) return true; } return false; };
    if (types.indexOf('meat') >= 0) for (const id of w.M) { const e = w.E[id]; const d = (e.x - tx) * (e.x - tx) + (e.y - ty) * (e.y - ty); if (d < bd && d <= R * R && touch(e.x, e.y)) { bd = d; best = e; } }
    for (let r = 0; r <= R && r * r < bd; r++) for (let dy = -r; dy <= r; dy++) {
      const y = ty + dy; if (y < 0 || y >= N) continue; const st = Math.abs(dy) === r ? 1 : (r ? 2 * r : 1);
      for (let dx = -r; dx <= r; dx += st) {
        const x = tx + dx; if (x < 0 || x >= N) continue; const q = y * N + x, id = w.occ[q] || w.res2[q]; if (!id) continue;
        const e = w.E[id]; if (!e || e.k !== 'r' || types.indexOf(e.t) < 0 || (u.p && !w.pl[u.p].exp[q])) continue;
        const d = dx * dx + dy * dy + (e.gn > 0 && e.gt >= w.t - 3 ? Math.min(e.gn, 6) * (e.t === 'tree' ? 3 : 1) : 0); if (d < bd && touch(x, y)) { bd = d; best = e; }
      }
    }
    return best;
  }
  const KIND = { tree: ['tree'], berry: ['berry'], stone: ['stone'], gold: ['gold'], sfish: ['sfish'], dfish: ['dfish', 'sfish'], meat: ['meat'] };
  function gatherOrder(e) { return e.k === 'b' ? { k: 'gather', id: e.i, farm: e.i, s: 0, rt: 'farm', tx: e.x + 1, ty: e.y + 1 } : { k: 'gather', id: e.i, s: 0, rt: e.t, tx: e.x, ty: e.y }; }

  function tickGather(w, u) {
    const o = u.o, pl = w.pl[u.p]; const boat = u.t === 'fish';
    if (o.s === 2) { // mang về kho
      let b = w.E[o.dr]; if (!b || !b.ok || b.p !== u.p) { b = dropFor(w, u, u.res); if (!b) { next(w, u); w.ev.push(['nodrop', u.p, u.i]); return; } o.dr = b.i; }
      if (dist(u, b) <= 900 + (boat ? 300 : 0)) {
        halt(u); pl.res[u.res] += u.amt; pl.k[u.res] += u.amt; u.amt = 0; o.s = 0; if (u.q.length) next(w, u); return;
      }
      if (goNear(w, u, b) !== 0 && dist(u, b) > 1300) { o.fail = (o.fail || 0) + 1; u.pg = null; u.ps = 0; if (o.fail > 6) next(w, u); }
      return;
    }
    let e = w.E[o.id];
    if (o.rt === 'farm') {
      if (!e || e.p !== u.p) { nextFarm(w, u); return; }
      if (!e.ok) { begin(w, u, { k: 'build', id: e.i }); return; }
      if (e.fw && e.fw !== u.i) { const f = w.E[e.fw]; if (f && f.o.k === 'gather' && f.o.farm === e.i) { nextFarm(w, u); return; } }
      e.fw = u.i;
    } else if (!e || e.k !== 'r') {
      if (e && e.k === 'u' && !e.p) { begin(w, u, { k: 'attack', id: e.i, hunt: 1 }); return; }
      if (u.amt > 0 && o.moved) { /* còn mang: thử tìm chỗ khác trước */ }
      e = findRes(w, u, KIND[o.rt], o.tx, o.ty, boat ? 22 : 14);
      if (!e && o.rt === 'meat') { const a = nearAnimal(w, u, 10); if (a && u.amt < cap(pl, u)) { begin(w, u, { k: 'attack', id: a.i, hunt: 1 }); return; } }
      if (!e) { if (u.amt > 0) { o.s = 2; o.dr = 0; u.q.unshift({ k: 'idle' }); return; } w.ev.push(['dry', u.p, u.i, o.rt]); next(w, u); return; }
      o.id = e.i; o.tx = e.x; o.ty = e.y; o.moved = 1; u.pg = null; u.ps = 0;
    }
    const r = o.rt === 'farm' ? 'f' : D.R[e.t].res;
    if (u.res !== r) { u.res = r; u.amt = 0; }
    u.src = o.rt;
    const mx = cap(pl, u);
    if (u.amt >= mx) { o.s = 2; o.dr = 0; u.an = 0; halt(u); return; }
    const reach = o.rt === 'farm' ? 0 : boat ? 1100 : 900, dd = dist(u, e);
    if (dd > reach + (u.an ? 350 : 0)) {
      u.an = 0; const g = goNear(w, u, e);
      if (g !== 0 && dist(u, e) > reach + 350) { o.fail = (o.fail || 0) + 1; u.pg = null; u.ps = 0; if (o.fail > 3) { o.fail = 0; const f = o.rt === 'farm' ? null : findRes(w, u, KIND[o.rt], Math.floor(u.x / S), Math.floor(u.y / S), 14); if (f && f.i !== o.id) { o.id = f.i; o.tx = f.x; o.ty = f.y; } else next(w, u); } }
      return;
    }
    if (!u.an) { if (o.rt === 'farm' && !o.sp) { o.sp = 1; } halt(u); face(u, e); u.an = 1; u.at = w.t; }
    if (o.rt === 'farm' && w.t % 60 === (u.i % 60)) u.d = rnd(w, 8);
    if (e.gt !== w.t) { e.gn = e.gt === w.t - 1 ? e.gc || 0 : 1; e.gt = w.t; e.gc = 0; } e.gc = (e.gc || 0) + 1; if (e.gc > (e.gn || 0)) e.gn = e.gc;
    let rate = D.GATHER[o.rt]; const bon = (o.rt === 'tree' ? v(pl, 'g_w') : o.rt === 'stone' ? v(pl, 'g_s') : o.rt === 'gold' ? v(pl, 'g_g') : o.rt === 'farm' ? v(pl, 'g_farm') : o.rt === 'meat' ? v(pl, 'g_hunt') : (o.rt === 'sfish' || o.rt === 'dfish') ? v(pl, 'g_fish') : 0) + v(pl, 'g_all') + [0, -25, -20, -10, 5, 25][pl.ai || 0];
    rate = Math.floor(rate * (100 + bon) / 100); u.pr += rate;
    while (u.pr >= 1000) {
      u.pr -= 1000; u.amt++;
      if (o.rt === 'farm') { if (--e.food <= 0) { farmDone(w, u, e); return; } } else if (--e.amt <= 0) { dropRes(w, e); break; }
      if (u.amt >= mx) break;
    }
  }
  const cap = (pl, u) => (u.t === 'fish' ? D.CARRY.fish + (pl.st.fish.lv > 1 ? 10 : 0) : D.CARRY[u.res || 'f'] + v(pl, 'c_' + (u.res || 'f')));
  function farmDone(w, u, b) {
    const pl = w.pl[u.p], c = pl.st.farm.cost, x = b.x, y = b.y;
    remove(w, b); w.ev.push(['farmend', u.p, x, y]);
    if (pl.reseed && pay(w, u.p, c)) { const n = addBuilding(w, 'farm', u.p, x, y, false); const q = u.q; begin(w, u, { k: 'build', id: n.i, thenFarm: 1 }); u.q = q; } else { u.o = { k: 'gather', s: 2, dr: 0, rt: 'farm', id: 0, tx: x, ty: y }; if (!u.amt) nextFarm(w, u); }
  }
  function nextFarm(w, u) {
    let best = null, bd = 1e15;
    for (const b of w.B) if (b.t === 'farm' && b.p === u.p && (!b.fw || b.fw === u.i || !w.E[b.fw] || w.E[b.fw].o.farm !== b.i)) { const m = cxy(b), d = (m[0] - u.x) * (m[0] - u.x) + (m[1] - u.y) * (m[1] - u.y); if (d < bd && d < 200 * S * S) { bd = d; best = b; } }
    if (best) { const o = best.ok ? gatherOrder(best) : { k: 'build', id: best.i, thenFarm: 1 }; const q = u.q; begin(w, u, o); u.q = q; if (best.ok) best.fw = u.i; } else if (u.amt > 0 && u.res === 'f' && u.o.s !== 2) { u.o = { k: 'gather', s: 2, dr: 0, rt: 'farm', id: 0, tx: 0, ty: 0 }; u.q.unshift({ k: 'idle' }); } else next(w, u);
  }
  function nearAnimal(w, u, R) { let best = null, bd = R * S * R * S; for (const a of w.U) if (!a.p && D.U[a.t].food && a.hp > 0) { const d = (a.x - u.x) * (a.x - u.x) + (a.y - u.y) * (a.y - u.y); if (d < bd) { bd = d; best = a; } } return best; }

  function tickBuild(w, u) {
    const o = u.o, b = w.E[o.id], pl = w.pl[u.p];
    if (!b || b.k !== 'b' || w.pl[b.p].team !== pl.team) { next(w, u); return; }
    const st = w.pl[b.p].st[b.t], repair = b.ok;
    if (repair && b.hp >= st.hp) { afterBuild(w, u, b); return; }
    const walkB = D.B[b.t].walk, R = walkB ? 500 : 900;
    if (dist(u, b) > R + (u.an ? 350 : 0)) {
      u.an = 0; if (goNear(w, u, b) !== 0 && dist(u, b) > 1300) { o.fail = (o.fail || 0) + 1; u.pg = null; u.ps = 0; if (o.fail > 4) next(w, u); } return;
    }
    if (!u.an) { halt(u); face(u, b); u.an = 1; u.at = w.t; }
    if (b.bt !== w.t) { b.bt = w.t; b.bc = 0; } b.bc++;
    if (repair) {
      if (b.bc > 6) return; b.rp = (b.rp || 0) + st.hp * 3; // sửa đầy trong khoảng 1/3 phút mỗi người
      const need = 1000; let h = 0; while (b.rp >= need) { b.rp -= need; h++; }
      if (h) { const half = Math.max(1, Math.floor(st.hp * 2 / Math.max(1, (st.cost.w || 0) + (st.cost.s || 0) + (st.cost.g || 0)))); b.rc = (b.rc || 0) + h; while (b.rc >= half) { b.rc -= half; const r = st.cost.w ? 'w' : 's'; if (pl.res[r] < 1) { w.ev.push(['poor', u.p, r]); next(w, u); return; } pl.res[r]--; } b.hp = Math.min(st.hp, b.hp + h); }
      return;
    }
    const add = Math.floor((b.bc === 1 ? 100 : 40) * (100 + v(pl, 'g_build')) / 100) * (w.fast ? 10 : 1), old = b.pr; b.pr = Math.min(st.bt, b.pr + add);
    b.hp = Math.min(st.hp, b.hp + Math.floor(st.hp * b.pr / st.bt) - Math.floor(st.hp * old / st.bt));
    if (b.pr >= st.bt) { b.ok = 1; b.hp = Math.max(1, b.hp); finished(w, b); afterBuild(w, u, b); }
  }
  function afterBuild(w, u, b) {
    const o = u.o; if (u.q.length) { next(w, u); return; }
    if (b.t === 'farm') { begin(w, u, gatherOrder(b)); return; }
    let best = null, bd = 64 * S * S; for (const c of w.B) if (c.p === u.p && !c.ok && c.i !== b.i) { const m = cxy(c), d = (m[0] - u.x) * (m[0] - u.x) + (m[1] - u.y) * (m[1] - u.y); if (d < bd) { bd = d; best = c; } }
    if (best) { begin(w, u, { k: 'build', id: best.i, back: o.back }); return; }
    const tx = Math.floor(u.x / S), ty = Math.floor(u.y / S); let e = null;
    if (b.t === 'storage') e = findRes(w, u, ['tree', 'gold', 'stone', 'meat'], tx, ty, 8); else if (b.t === 'granary') e = findRes(w, u, ['berry'], tx, ty, 10); else if (b.t === 'dock') e = findRes(w, u, ['sfish'], tx, ty, 8);
    if (o.back) { begin(w, u, o.back); return; }
    if (e) begin(w, u, gatherOrder(e)); else next(w, u);
  }
  function finished(w, b, first) {
    lookB(w, b, 1); if (D.B[b.t].gate) mark(w, b, 1); if (b.p) countPop(w, b.p); if (!first) w.ev.push(['built', b.p, b.i, b.t]);
    if (b.t === 'wonder') w.ev.push(['wonder', b.p]);
  }

  // ---------- Đánh nhau ----------
  function bonus(bn, t) { if (!bn) return 0; let m = 0; const c = CLS[t]; for (const k in bn) if (c.indexOf(k) >= 0 && bn[k] > m) m = bn[k]; return m; }
  function hit(w, sp, st, e, src, pct) {
    if (!e || e.hp <= 0) return; const ts = w.pl[e.p].st[e.t];
    let a = st.atk + bonus(st.bn, e.t); if (st.vil && e.k === 'b' && v(w.pl[sp], 'vilsiege')) a += 14;
    let d = a - (st.at === 'm' ? ts.ar0 : st.at === 'p' ? ts.ar1 : 0); if (st.at === 's' && e.k === 'u') d = a;
    d = Math.max(1, Math.floor(d * (pct || 100) / 100)); if (e.t === 'ruin' || e.t === 'relic') return;
    e.hp -= d; e.ht = w.t; if (sp && e.p && sp !== e.p) { const l = w.pl[e.p]; if (!l.al || w.t - l.al > 60) { l.al = w.t; const c = cxy(e); w.ev.push(['alarm', e.p, c[0], c[1]]); } l.lat = [Math.floor(cxy(e)[0] / S), Math.floor(cxy(e)[1] / S), w.t, sp]; }
    if (e.hp <= 0) { kill(w, e, sp); return; }
    if (src && src.hp > 0 && e.k === 'u') hurt(w, e, src);
  }
  function hurt(w, u, src) {
    const d = D.U[u.t];
    if (!u.p) {
      if (d.flee) { flee(w, u, src); w.U.forEach((a) => { if (a !== u && !a.p && D.U[a.t].flee && Math.abs(a.x - u.x) < 5 * S && Math.abs(a.y - u.y) < 5 * S) flee(w, a, src); }); } else if (d.angry && src.k === 'u' && u.o.k !== 'attack') begin(w, u, { k: 'attack', id: src.i });
      return;
    }
    if (src.k !== 'u') { return; }
    if (u.t === 'vil') { if (!src.p || (u.o.k === 'idle')) { if (u.o.k !== 'attack') { const bk = u.o.k === 'gather' || u.o.k === 'build' ? u.o : null; begin(w, u, { k: 'attack', id: src.i, auto: 1, back: bk }); } } return; }
    if (!w.pl[u.p].st[u.t].atk || u.sc === 2) return;
    if (u.o.k === 'idle' || (u.o.k === 'attack' && u.o.auto && w.E[u.o.id] && w.E[u.o.id].k === 'b')) { if (!u.hx) u.hx = [u.x, u.y]; if (u.sc === 1 && !w.pl[u.p].st[u.t].rg) { if (dist(u, src) > 900) return; } const h = u.hx; begin(w, u, { k: 'attack', id: src.i, auto: 1 }); u.hx = h; }
  }
  function flee(w, u, src) { const dx = u.x - src.x, dy = u.y - src.y, d = isqrt(dx * dx + dy * dy) || 1; const x = u.x + Math.trunc(dx * 6 * S / d) + (rnd(w, 3) - 1) * S, y = u.y + Math.trunc(dy * 6 * S / d) + (rnd(w, 3) - 1) * S, m = 2 * S, L = (w.N - 2) * S; begin(w, u, { k: 'move', x: Math.max(m, Math.min(L, x)), y: Math.max(m, Math.min(L, y)) }); }
  function kill(w, e, by) {
    e.hp = 0;
    if (by && e.p && by !== e.p) { if (e.k === 'u') { w.pl[by].k.kill++; } else w.pl[by].k.raze++; }
    if (e.k === 'u') {
      if (e.p) w.pl[e.p].k.lost++;
      const f = D.U[e.t].food; w.ev.push(['die', e.i, e.t, e.p, e.x, e.y, e.d, w.pl[e.p].st[e.t].lv]);
      remove(w, e);
      if (f) { const q = tile(w, e.x, e.y), m = addRes(w, 'meat', q % w.N, Math.floor(q / w.N), f); m.an = e.t; m.ox = e.x; m.oy = e.y; m.d = e.d; m.bt = w.t; w.M.push(m.i); }
    } else { if (e.p) w.pl[e.p].k.blost++; w.ev.push(['fall', e.i, e.t, e.p, e.x, e.y, e.sz]); remove(w, e); }
  }
  function remove(w, e) {
    e.dead = 1; w.E[e.i] = null;
    if (e.k === 'u') {
      look(w, e, 0); w.U.splice(w.U.indexOf(e), 1);
      if (e.load) e.load.forEach((id) => { const u = w.E[id]; if (u) { w.E[id] = null; u.dead = 1; w.U.splice(w.U.indexOf(u), 1); if (u.p) w.pl[u.p].k.lost++; } });
      if (e.inn) { const s = w.E[e.inn]; if (s) s.load.splice(s.load.indexOf(e.i), 1); }
      if (e.o.farm) { const b = w.E[e.o.farm]; if (b && b.fw === e.i) b.fw = 0; }
    } else {
      lookB(w, e, 0); w.B.splice(w.B.indexOf(e), 1); mark(w, e, 0);
      e.q.forEach((q) => { if (q.r) delete w.pl[e.p].busy[q.k]; });
    }
    if (e.p) countPop(w, e.p);
  }
  function shoot(w, u, st, e, sp) {
    const c = cxy(e), from = cxy(u); let x = c[0], y = c[1];
    if (e.k === 'b') { x = Math.max(e.x * S + 300, Math.min((e.x + e.sz) * S - 300, from[0])); y = Math.max(e.y * S + 300, Math.min((e.y + e.sz) * S - 300, from[1])); }
    const spd = st.at === 's' ? 900 : 1500, d = isqrt((x - from[0]) * (x - from[0]) + (y - from[1]) * (y - from[1])), n = Math.max(1, Math.floor(d / spd));
    const lead = v(w.pl[sp], 'lead');
    if (e.k === 'u' && e.mv && lead && st.at === 's') { const V = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][e.d], s = w.pl[e.p].st[e.t].sp, k = V[0] && V[1] ? 7 : 10; x += Math.trunc(V[0] * s * n * k / 10); y += Math.trunc(V[1] * s * n * k / 10); }
    w.Pj.push({ x0: from[0], y0: from[1], x1: x, y1: y, t0: w.t, t1: w.t + n, id: e.i, p: sp, s: u.i, st: { atk: st.atk, at: st.at, bn: st.bn, splash: st.splash }, f: st.at === 's' ? 's' : u.t === 'balls' || u.t === 'sling' ? u.t : v(w.pl[sp], 'firearrow') ? 'fire' : 'a', h: u.k === 'b' ? 1 : 0, lead: lead ? 1 : 0 });
    w.ev.push(['shot', st.at === 's' ? 'stone' : 'arrow', from[0], from[1], sp]);
  }
  function tickPj(w) {
    const L = w.Pj; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (w.t < p.t1) { L[n++] = p; continue; }
      const src = w.E[p.s];
      if (p.st.splash) {
        w.ev.push(['boom', p.x1, p.y1]); const R = p.st.splash;
        const list = []; near(w, p.x1, p.y1, R + 600, (u) => { const d = isqrt((u.x - p.x1) * (u.x - p.x1) + (u.y - p.y1) * (u.y - p.y1)) - D.U[u.t].r; if (d <= R && u.p) list.push([u, d]); });
        list.forEach((q) => { const same = w.pl[q[0].p].team === w.pl[p.p].team; hit(w, p.p, p.st, q[0], src, (q[1] < R / 2 ? 100 : 60) * (same ? 50 : 100) / 100); });
        const t = w.occ[tile(w, p.x1, p.y1)], b = t ? w.E[t] : null; if (b && b.k === 'b' && foe(w, p.p, b.p)) hit(w, p.p, p.st, b, src); else if (b && b.t === 'tree' && rnd(w, 3) === 0) dropRes(w, b);
      } else {
        const e = w.E[p.id]; if (!e || e.hp <= 0) continue;
        const c = cxy(e); if (e.k === 'u' && !p.lead && Math.abs(c[0] - p.x1) + Math.abs(c[1] - p.y1) > 1100 + D.U[e.t].r) continue;
        hit(w, p.p, p.st, e, src);
      }
    }
    L.length = n;
  }
  // Lưới tìm quân gần: mỗi ô một chuỗi.
  function hashU(w) { const H = w.bk; H.fill(0); for (const u of w.U) { if (u.inn) continue; const q = tile(w, u.x, u.y); u.nx = H[q]; H[q] = u.i; } }
  function near(w, x, y, R, fn) {
    const N = w.N, x0 = Math.max(0, Math.floor((x - R) / S)), x1 = Math.min(N - 1, Math.floor((x + R) / S)), y0 = Math.max(0, Math.floor((y - R) / S)), y1 = Math.min(N - 1, Math.floor((y + R) / S));
    for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) { let i = w.bk[b * N + a], g = 0; while (i && g++ < 200) { const u = w.E[i]; if (!u) break; const nx = u.nx; fn(u); i = nx; } }
  }
  function canHit(w, u, e) { const st = w.pl[u.p].st[u.t]; if (!st.atk) return false; if (st.rg) return true; const du = dom(u); if (e.k === 'u') return dom(e) === du; return true; }
  // Tìm địch để đánh trong tầm R (ô). bld: có xét nhà không.
  function acquire(w, u, R, bld) {
    let best = null, bd = 1e15; const st = w.pl[u.p].st[u.t], isB = u.k === 'b', c = cxy(u);
    near(w, c[0], c[1], R * S, (e) => {
      if (!foe(w, u.p, e.p) || e.hp <= 0 || D.U[e.t].relic) return; if (!isB && !canHit(w, u, e)) return; if (!sees(w, u.p, tile(w, e.x, e.y))) return;
      let d = isqrt((e.x - c[0]) * (e.x - c[0]) + (e.y - c[1]) * (e.y - c[1])); if (st.min && d < st.min) return; if (d > R * S + 600) return;
      if (D.U[e.t].cls.indexOf('mil') < 0) d += 1.5 * S; if (st.splash && e.mv) d += S; if (d < bd || (d === bd && e.i < best.i)) { bd = d; best = e; }
    });
    if (best || !bld) return best;
    for (const e of w.B) { if (!foe(w, u.p, e.p)) continue; let d = dist({ x: c[0], y: c[1] }, e); if (d > R * S) continue; if (D.B[e.t].cls.indexOf('wall') >= 0) d += 12 * S; if (!e.ok) d += 2 * S; if (e.t === 'tower') d -= 2 * S; if (e.t === 'farm') d += 5 * S; if (d < bd && seesE(w, u.p, e)) { bd = d; best = e; } }
    return best;
  }
  // Trả: 0 đang lo, 1 mục tiêu mất
  function tickAttack(w, u, o) {
    const e = w.E[o.id], st = w.pl[u.p].st[u.t];
    if (!e || e.hp <= 0 || e.inn || (u.p && e.p && !foe(w, u.p, e.p))) return 1;
    if (e.p && u.p && o.auto && !seesE(w, u.p, e)) return 1;
    if (o.auto && u.hx && !o.am && Math.abs(u.x - u.hx[0]) + Math.abs(u.y - u.hx[1]) > 13 * S) return 1;
    const R = st.rg || (e.k === 'u' ? u.p || u.t ? D.U[u.t].r + 420 : 700 : 900), d = dist(u, e);
    if (u.wu > 0) { u.mv = 0; if (--u.wu === 0 && d <= R + 700) { if (st.rg && st.rg > 2 * S) shoot(w, u, st, e, u.p); else melee(w, u, st, e); } return 0; }
    if (d <= R + (u.an ? 250 : 0) && !(st.min && d < st.min && e.k === 'u')) {
      if (!u.an) { u.an = 1; } u.mv = 0; u.pa = []; u.pi = 0; u.ps = 0; u.pg = null; face(u, e);
      if (u.cd <= 0) { u.cd = st.rl; u.wu = Math.min(4, st.rl - 1); u.at = w.t; }
      return 0;
    }
    if (st.min && d < st.min) return o.auto ? 1 : 0;
    u.an = 0; if (o.auto && u.sc === 1) return 1;
    const g = goNear(w, u, e); if (g !== 0 && dist(u, e) > R + 250) { o.fail = (o.fail || 0) + 1; if (o.fail > 12) return 1; if (g === 1) { u.pg = null; u.ps = 0; } }
    return 0;
  }
  function melee(w, u, st, e) {
    const s = u.t === 'vil' ? Object.assign({ vil: 1 }, st) : st; w.ev.push(['clash', u.x, u.y, u.t]);
    if (st.splash && e.k === 'u') { const l = []; near(w, u.x, u.y, st.splash + 1200, (a) => { if (a !== e && a.hp > 0 && foe(w, u.p, a.p) && dist(u, a) <= st.splash + 300) l.push(a); }); l.forEach((a) => hit(w, u.p, s, a, u, 50)); }
    hit(w, u.p, s, e, u);
  }

  // ---------- Thầy tế ----------
  function convertTick(w, u, o) {
    const e = w.E[o.id], pl = w.pl[u.p], st = pl.st.priest;
    if (!e || e.hp <= 0 || !foe(w, u.p, e.p) || e.t === 'relic') return 1;
    if (e.k === 'b' && (!v(pl, 'convb') || e.t === 'tc' || e.t === 'wonder' || D.B[e.t].cls.indexOf('wall') >= 0)) { w.ev.push(['nocv', u.p]); return 1; }
    if (e.t === 'priest' && !v(pl, 'convb')) { w.ev.push(['nocv', u.p]); return 1; }
    if (dist(u, e) > st.rg + (u.an ? S : 0)) { u.an = 0; o.n = 0; goNear(w, u, e); return 0; }
    u.mv = 0; if (!u.an) { halt(u); } face(u, e);
    if (u.fa < 1000) { u.an = 0; return 0; }
    if (!u.an) { u.an = 1; u.at = w.t; o.n = 0; w.ev.push(['chant', u.x, u.y, u.p]); }
    o.n++; if (e.k === 'u' && e.p && e.o.k === 'idle' && w.pl[e.p].st[e.t].atk) hurt(w, e, u);
    if (o.n % 60 === 0) w.ev.push(['chant', u.x, u.y, u.p]);
    if (v(pl, 'martyr') && o.mart && o.n > 10) { take(w, e, u.p); kill(w, u, 0); return 0; }
    if (o.n >= 40 && o.n % 10 === 0) {
      let ch = Math.floor(24 * (100 + v(pl, 'convp')) / 100); if (e.k === 'u') ch = Math.floor(ch * w.pl[e.p].st[e.t].conv / 100); else ch = ch >> 1;
      if (rnd(w, 100) < ch) { take(w, e, u.p); u.fa = 0; u.an = 0; return 1; }
    }
    return 0;
  }
  function take(w, e, p) {
    const old = e.p; w.ev.push(['conv', e.i, old, p, cxy(e)[0], cxy(e)[1]]); w.pl[p].k.conv++;
    if (e.k === 'u') { look(w, e, 0); e.p = p; e.hp = Math.min(e.hp, w.pl[p].st[e.t].hp); e.q = []; begin(w, e, { k: 'idle' }); look(w, e, 1); if (e.load) e.load.forEach((i) => { w.E[i].p = p; }); } else { e.q.forEach((q) => { if (q.r) delete w.pl[old].busy[q.k]; }); lookB(w, e, 0); e.p = p; e.q = []; e.hp = Math.min(e.hp, w.pl[p].st[e.t].hp); lookB(w, e, 1); if (D.B[e.t].gate) mark(w, e, 1); }
    countPop(w, old); countPop(w, p);
  }
  function healTick(w, u, o) {
    const e = w.E[o.id]; if (!e || e.k !== 'u' || e.hp <= 0 || w.pl[e.p].team !== w.pl[u.p].team || e.hp >= w.pl[e.p].st[e.t].hp) return 1;
    if (dist(u, e) > 3 * S) { u.an = 0; goNear(w, u, e); return 0; }
    if (!u.an) { halt(u); u.an = 1; u.at = w.t; } face(u, e);
    if (w.t % 3 === 0) e.hp = Math.min(w.pl[e.p].st[e.t].hp, e.hp + 1 + Math.floor(v(w.pl[u.p], 'healp') / 100));
    return 0;
  }

  // ---------- Thuyền ----------
  function tradeTick(w, u, o) {
    const pl = w.pl[u.p]; let home = w.E[o.home], to = w.E[o.id];
    if (!to || to.t !== 'dock') return 1;
    if (!home || home.p !== u.p) { home = null; let bd = 1e15; for (const b of w.B) if (b.t === 'dock' && b.p === u.p && b.ok) { const d = (b.x - u.x / S) * (b.x - u.x / S) + (b.y - u.y / S) * (b.y - u.y / S); if (d < bd) { bd = d; home = b; } } if (!home) return 1; o.home = home.i; }
    if (o.s) { if (dist(u, home) <= 1300) { pl.res.g += u.amt; pl.k.g += u.amt; w.ev.push(['traded', u.p, u.amt]); u.amt = 0; o.s = 0; halt(u); } else goNear(w, u, home); return 0; }
    if (!o.paid) { if (dist(u, home) <= 1300 || o.first) { const r = pl.tr || 'w'; if (pl.res[r] < 20) { if (w.t % 100 === 0) w.ev.push(['poor', u.p, r]); u.mv = 0; return 0; } pl.res[r] -= 20; o.paid = 1; halt(u); } else goNear(w, u, home); return 0; }
    if (dist(u, to) <= 1300) { const d = isqrt((home.x - to.x) * (home.x - to.x) + (home.y - to.y) * (home.y - to.y)); u.amt = Math.min(75, 8 + Math.floor(d * 9 / 10)); o.s = 1; o.paid = 0; halt(u); } else goNear(w, u, to);
    return 0;
  }
  function boardTick(w, u, o) {
    const s = w.E[o.id]; if (!s || !s.load || s.p !== u.p || s.load.length >= D.U[s.t].cap) return 1;
    if (dist(u, s) <= 1900) { look(w, u, 0); u.inn = s.i; s.load.push(u.i); u.q = []; begin(w, u, { k: 'idle' }); w.ev.push(['board', u.p]); return 0; }
    if (goNear(w, u, s) !== 0) { o.fail = (o.fail || 0) + 1; if (o.fail > 150) return 1; }
    return 0;
  }
  function unloadAt(w, s) {
    const N = w.N, a = P.comp(w.P, 0, teamOf(w, s)), sx = Math.floor(s.x / S), sy = Math.floor(s.y / S), t = [];
    for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = sx + dx, y = sy + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue; if (a[y * N + x]) t.push([x, y]); }
    if (!t.length) return false;
    let k = 0; const list = s.load; s.load = [];
    list.forEach((id) => { const u = w.E[id]; if (!u) return; const c = t[k++ % Math.min(t.length, 6)]; u.inn = 0; u.x = c[0] * S + 300 + rnd(w, 400); u.y = c[1] * S + 300 + rnd(w, 400); halt(u); look(w, u, 1); w.ev.push(['land', u.p, u.i]); });
    return true;
  }

  // ---------- Vòng lặp từng quân ----------
  function tickUnit(w, u) {
    if (u.cd > 0) u.cd--; if (u.fa < 1000) u.fa = Math.min(1000, u.fa + 2 + (v(w.pl[u.p], 'faithr') ? 1 : 0));
    const o = u.o, st = w.pl[u.p].st[u.t]; u.mv = 0;
    switch (o.k) {
      case 'idle': idle(w, u, st); break;
      case 'move': { const g = goPoint(w, u, o.x, o.y); if (g) { u.hx = null; next(w, u); } break; }
      case 'amove': {
        if (o.tg) { const r = tickAttack(w, u, o.tg); if (r) { o.tg = null; halt(u); u.an = 0; } else { if (w.t % 8 === u.i % 8 && !u.an) { const e = acquire(w, u, st.los, false); if (e && e.i !== o.tg.id && dist(u, e) < dist(u, w.E[o.tg.id] || e)) { o.tg = { id: e.i, auto: 1, am: 1 }; } } break; } }
        if (w.t % 4 === u.i % 4 && st.atk) { const e = acquire(w, u, st.los, true); if (e) { o.tg = { id: e.i, auto: 1, am: 1 }; halt(u); break; } }
        if (goPoint(w, u, o.x, o.y)) { u.hx = null; next(w, u); } break;
      }
      case 'patrol': {
        if (o.tg) { if (tickAttack(w, u, o.tg)) { o.tg = null; halt(u); u.an = 0; } break; }
        if (w.t % 5 === u.i % 5 && st.atk) { const e = acquire(w, u, st.los, false); if (e) { o.tg = { id: e.i, auto: 1, am: 1 }; halt(u); break; } }
        if (goPoint(w, u, o.s ? o.x0 : o.x, o.s ? o.y0 : o.y)) { o.s = o.s ? 0 : 1; halt(u); } break;
      }
      case 'attack': {
        if (o.auto && !o.back && w.t % 10 === u.i % 10 && w.E[o.id] && w.E[o.id].k === 'b') { const e = acquire(w, u, st.los, false); if (e) { o.id = e.i; u.an = 0; } }
        const tgt = w.E[o.id], tx = tgt ? Math.floor(tgt.x / S) : 0, ty = tgt ? Math.floor(tgt.y / S) : 0; if (tgt && tgt.k === 'u') { o.lx = tx; o.ly = ty; }
        if (tickAttack(w, u, o)) {
          u.an = 0;
          if (o.hunt || (u.t === 'vil' && !o.back && tgt === null && o.lx != null && u.p)) { const e = findRes(w, u, ['meat'], o.lx || Math.floor(u.x / S), o.ly || Math.floor(u.y / S), 4); if (e && u.t === 'vil') { const q = u.q; begin(w, u, gatherOrder(e)); u.q = q; break; } }
          if (o.back) { begin(w, u, o.back); break; }
          if (!o.auto && st.atk && u.p && u.t !== 'vil' && !u.q.length) { const e = acquire(w, u, st.los, true); if (e) { begin(w, u, { k: 'attack', id: e.i, auto: 1 }); u.hx = [u.x, u.y]; break; } }
          if (o.auto && u.hx && !u.q.length) { const e = u.sc === 1 ? null : acquire(w, u, st.los, false), h = u.hx; if (e && Math.abs(u.x - h[0]) + Math.abs(u.y - h[1]) < 11 * S) { begin(w, u, { k: 'attack', id: e.i, auto: 1 }); u.hx = h; } else begin(w, u, { k: 'move', x: h[0], y: h[1] }); break; }
          next(w, u);
        } break;
      }
      case 'gather': tickGather(w, u); break;
      case 'build': tickBuild(w, u); break;
      case 'conv': if (convertTick(w, u, o)) next(w, u); break;
      case 'heal': if (healTick(w, u, o)) { u.an = 0; next(w, u); } break;
      case 'trade': if (tradeTick(w, u, o)) next(w, u); break;
      case 'board': if (boardTick(w, u, o)) next(w, u); break;
      case 'unload': {
        const N = w.N; if (!u.load.length) { next(w, u); break; }
        if (!o.q) { const c = P.compAt(w.P, tile(w, u.x, u.y), 1, teamOf(w, u)), q = P.nearest(w.P, Math.floor(o.x / S), Math.floor(o.y / S), 1, teamOf(w, u), c); if (q < 0) { next(w, u); break; } o.q = 1; o.wx = (q % N) * S + 512; o.wy = Math.floor(q / N) * S + 512; }
        if (goPoint(w, u, o.wx, o.wy)) { if (!unloadAt(w, u)) w.ev.push(['noland', u.p]); next(w, u); } break;
      }
      default: next(w, u);
    }
    if (u.p && !u.dead && !u.inn) { const q = tile(w, u.x, u.y); if (q !== u.vt) look(w, u, 1); }
  }
  function idle(w, u, st) {
    if (!u.p) { wild(w, u, st); return; }
    if (u.t === 'priest') { if (w.t % 10 === u.i % 10) { let best = null; near(w, u.x, u.y, 5 * S, (e) => { if (e !== u && w.pl[e.p].team === w.pl[u.p].team && e.p && !D.U[e.t].water && !D.U[e.t].relic && D.U[e.t].cls.indexOf('siege') < 0 && e.hp < w.pl[e.p].st[e.t].hp && (!best || e.i < best.i)) best = e; }); if (best) begin(w, u, { k: 'heal', id: best.i }); } return; }
    if (!st.atk || u.t === 'vil' || u.sc === 2) return;
    if (w.t % 5 !== u.i % 5) return;
    const R = u.sc === 1 ? Math.floor((st.rg || S) / S) + 1 : st.los, e = acquire(w, u, R, u.sc !== 1 || st.rg > 0);
    if (e) { if (u.sc === 1 && dist(u, e) > (st.rg || 900)) return; const h = u.hx || [u.x, u.y]; begin(w, u, { k: 'attack', id: e.i, auto: 1 }); u.hx = h; }
  }
  function wild(w, u, st) {
    const d = D.U[u.t]; if (d.relic) return;
    if (d.hunt && w.t % 10 === u.i % 10) { let best = null, bd = 1e12; near(w, u.x, u.y, 4 * S, (e) => { if (!e.p || D.U[e.t].water || D.U[e.t].relic) return; const q = (e.x - u.x) * (e.x - u.x) + (e.y - u.y) * (e.y - u.y); if (q < bd) { bd = q; best = e; } }); if (best) { begin(w, u, { k: 'attack', id: best.i, auto: 1 }); u.hx = [u.x, u.y]; return; } }
    if (w.t % 50 === u.i % 50 && rnd(w, 5) === 0) { if (!u.hm) u.hm = [u.x, u.y]; const x = u.hm[0] + (rnd(w, 5) - 2) * S, y = u.hm[1] + (rnd(w, 5) - 2) * S; if (x > S && y > S && x < (w.N - 1) * S && y < (w.N - 1) * S && !P.blocked(w.P, tile(w, x, y), 0, 0)) { const h = u.hm; begin(w, u, { k: 'move', x: x, y: y }); u.hm = h; } }
  }
  // Đẩy nhau ra cho khỏi chồng lên nhau.
  function separate(w) {
    hashU(w); const L = w.U, n = L.length, ax = w.sx || (w.sx = []), ay = w.sy || (w.sy = []);
    for (let k = 0; k < n; k++) {
      const u = L[k]; ax[k] = 0; ay[k] = 0; if (u.inn) continue; const ru = D.U[u.t].r, wu = D.U[u.t].water; let px = 0, py = 0;
      near(w, u.x, u.y, ru + 520, (e) => {
        if (e === u || D.U[e.t].water !== wu) return; if (u.mv && !e.mv && !e.an) { if (e.p === u.p) return; }
        const m = ru + D.U[e.t].r - 60; let dx = u.x - e.x, dy = u.y - e.y; const q = dx * dx + dy * dy; if (q >= m * m) return;
        if (!q) { dx = u.i > e.i ? 7 : -7; dy = (u.i & 1) ? 5 : -5; } const d = isqrt(dx * dx + dy * dy) || 1, f = Math.min(60, (m - d) >> 2) + 4; px += Math.trunc(dx * f / d); py += Math.trunc(dy * f / d);
      });
      const lim = u.an ? 16 : u.mv ? 40 : 70; if (px || py) { const d = isqrt(px * px + py * py); if (d > lim) { px = Math.trunc(px * lim / d); py = Math.trunc(py * lim / d); } }
      ax[k] = px; ay[k] = py;
    }
    for (let k = 0; k < n; k++) {
      const u = L[k]; if (!ax[k] && !ay[k]) continue; const x = u.x + ax[k], y = u.y + ay[k], a = tile(w, u.x, u.y), b = tile(w, x, y);
      if (x < 100 || y < 100 || x > w.N * S - 100 || y > w.N * S - 100) continue; if (a !== b && P.blocked(w.P, b, dom(u), teamOf(w, u))) continue; u.x = x; u.y = y;
    }
  }

  // ---------- Công trình ----------
  function tickBuilding(w, b) {
    const pl = w.pl[b.p]; if (!b.ok || !b.p) return;
    if (pl.st[b.t].atk) {
      if (b.cd > 0) b.cd--; else if (w.t % 3 === b.i % 3) { const st = pl.st[b.t], R = Math.ceil(st.rg / S) + 1; let e = b.tg ? w.E[b.tg] : null; const c = cxy(b); if (!e || e.hp <= 0 || e.k !== 'u' || !foe(w, b.p, e.p) || dist({ x: c[0], y: c[1] }, e) > st.rg + 400 || !sees(w, b.p, tile(w, e.x, e.y))) e = acquire(w, b, R, false); if (e && dist({ x: c[0], y: c[1] }, e) <= st.rg + 400) { b.tg = e.i; b.cd = st.rl; shoot(w, b, st, e, b.p); } else b.tg = 0; }
    }
    const q = b.q[0]; if (!q) return;
    if (!q.r) { // luyện quân
      const half = v(pl, 'halfpop') && b.t === 'barracks';
      if (!q.on) { if (pl.pop + (half ? 0 : 1) > pl.cap || pl.pop >= (w.opt.popMax || 100)) { if (!q.wn) { q.wn = 1; w.ev.push(['full', b.p]); } b.st = 1; return; } q.on = 1; b.st = 0; }
      if (++q.d < q.n) return;
      if (pl.pop >= pl.cap && !half) { if (!q.wn) { q.wn = 1; w.ev.push(['full', b.p]); } b.st = 1; q.d = q.n; return; }
      b.st = 0; const pt = exitTile(w, b, q.k); if (!pt) return;
      b.q.shift(); const u = spawn(w, q.k, b.p, pt[0], pt[1]); w.ev.push(['born', b.p, u.i, q.k]); rally(w, b, u);
    } else { if (++q.d >= q.n) { b.q.shift(); delete pl.busy[q.k]; learn(w, b.p, q.k); } }
  }
  function exitTile(w, b, t) {
    const N = w.N, wt = D.U[t].water ? 1 : 0, tm = w.pl[b.p].team, a = P.comp(w.P, wt, tm); let tx = b.x + 1, ty = b.y + b.sz + 1;
    if (b.rl) { tx = Math.floor(b.rl[0] / S); ty = Math.floor(b.rl[1] / S); }
    let best = null, bd = 1e15, cnt = {}; for (let r = 1; r <= 4 && !best; r++) for (let y = b.y - r; y < b.y + b.sz + r; y++) for (let x = b.x - r; x < b.x + b.sz + r; x++) { if (x > b.x - r && x < b.x + b.sz + r - 1 && y > b.y - r && y < b.y + b.sz + r - 1) continue; if (x < 0 || y < 0 || x >= N || y >= N || !a[y * N + x]) continue; const k = a[y * N + x]; if (cnt[k] == null) { let c = 0; for (let i = 0; i < a.length && c < 60; i++) if (a[i] === k) c++; cnt[k] = c; } const d = (x - tx) * (x - tx) + (y - ty) * (y - ty) + (cnt[k] < 60 ? 100000 : 0); if (d < bd) { bd = d; best = [x * S + 512, y * S + 512]; } }
    return best;
  }
  function rally(w, b, u) {
    if (!b.rl) { return; }
    const e = b.rl[2] ? w.E[b.rl[2]] : null; if (b.rl[2]) { if (e) { smart(w, u, e, false); if (u.o.k !== 'idle') return; } else if (u.t === 'vil' && b.rl[3]) { const f = findRes(w, u, KIND[b.rl[3]] || [b.rl[3]], Math.floor(b.rl[0] / S), Math.floor(b.rl[1] / S), 12); if (f) { begin(w, u, gatherOrder(f)); return; } } }
    begin(w, u, { k: 'move', x: b.rl[0], y: b.rl[1] });
  }
  function learn(w, p, k) {
    const pl = w.pl[p], old = pl.st; pl.tech[k] = 1; const m = /^age(\d)$/.exec(k); if (m) pl.age = Number(m[1]);
    buildStats(w, p);
    w.U.forEach((u) => { if (u.p === p) { const d = pl.st[u.t].hp - old[u.t].hp; if (d) u.hp = Math.max(1, Math.min(pl.st[u.t].hp, u.hp + d)); if (pl.st[u.t].los !== old[u.t].los) look(w, u, 1); } });
    w.B.forEach((b) => { if (b.p === p) { const d = pl.st[b.t].hp - old[b.t].hp; if (d && b.ok) b.hp = Math.min(pl.st[b.t].hp, b.hp + d); } });
    countPop(w, p); w.ev.push([m ? 'age' : 'tech', p, k]);
  }

  // ---------- Trả tiền, điều kiện ----------
  function afford(w, p, c) { const r = w.pl[p].res; for (const k in c) if (r[k] < c[k]) return k; return null; }
  function pay(w, p, c) { if (afford(w, p, c)) return false; const r = w.pl[p].res; for (const k in c) r[k] -= c[k]; return true; }
  function refund(w, p, c, pct) { const r = w.pl[p].res; for (const k in c) r[k] += Math.floor(c[k] * (pct || 100) / 100); }
  const has = (w, p, t) => w.B.some((b) => b.p === p && b.t === t && b.ok);
  const banned = (pl, k) => { const c = D.C[pl.civ]; return !!c && c.no.indexOf(k) >= 0; };
  // null = làm được; chuỗi = lý do chưa làm được (để hiện cho người chơi).
  function whyUnit(w, p, k) {
    const pl = w.pl[p], u = D.U[k]; if (banned(pl, k)) return 'Dân tộc này không có'; if (pl.age < u.age) return 'Cần ' + D.AGES[u.age].n; if (u.need && !pl.tech[u.need]) return 'Cần nghiên cứu ' + D.T[u.need].n; return null;
  }
  function whyTech(w, p, k) {
    const pl = w.pl[p], t = D.T[k]; if (pl.tech[k]) return 'done'; if (banned(pl, k)) return 'Dân tộc này không có'; if (pl.age < t.age) return 'Cần ' + D.AGES[t.age].n; if (pl.busy[k]) return 'busy';
    for (const r of t.req || []) if (!pl.tech[r]) return 'Cần nghiên cứu ' + D.T[r].n;
    if (t.e) for (const e of t.e) if (e[0] === 'lv' && banned(pl, e[1])) return 'Dân tộc này không có';
    if (D.AGE_NEED[k]) { if (Object.keys(pl.busy).some((x) => D.AGE_NEED[x])) return 'busy'; const n = D.AGE_NEED[k].filter((b) => has(w, p, b)).length; if (n < 2) return 'Cần 2 trong các công trình: ' + D.AGE_NEED[k].map((b) => D.B[b].n).join(', ') + ' (đang có ' + n + ')'; }
    return null;
  }
  function whyBuild(w, p, k) {
    const pl = w.pl[p], b = D.B[k]; if (b.neutral) return 'Không xây được'; if (pl.age < b.age) return 'Cần ' + D.AGES[b.age].n; if (b.tech && !pl.tech[b.tech]) return 'Cần nghiên cứu ' + D.T[b.tech].n + ' ở ' + D.B[D.T[b.tech].at].n;
    if (k === 'tc' && !w.B.some((x) => x.p === p && x.t === 'tc')) return null;
    for (const r of b.need || []) if (!has(w, p, r)) return 'Cần có ' + D.B[r].n; return null;
  }
  function canPlace(w, p, k, x, y) {
    const d = D.B[k], N = w.N, ex = p ? w.pl[p].exp : null; let shore = false;
    for (let j = 0; j < d.sz; j++) for (let i = 0; i < d.sz; i++) {
      const a = x + i, b = y + j; if (a < 1 || b < 1 || a >= N - 1 || b >= N - 1) return false; const q = b * N + a; if (ex && !ex[q]) return false; if (w.occ[q] || (w.res2[q] && w.E[w.res2[q]])) return false;
      const t = D.TERR[w.terr[q]]; if (d.shore) { if (!t.water) return false; if (w.terr[q - 1] < 4 || w.terr[q + 1] < 4 || w.terr[q - N] < 4 || w.terr[q + N] < 4) shore = true; } else if (!t.build) return false;
    }
    if (d.shore && !shore) return false;
    let ok = true; near(w, x * S + d.sz * 512, y * S + d.sz * 512, d.sz * 512 + 700, (u) => { if (u.p !== p && u.x > x * S - 200 && u.y > y * S - 200 && u.x < (x + d.sz) * S + 200 && u.y < (y + d.sz) * S + 200 && !D.U[u.t].water === !d.shore) ok = false; });
    return ok;
  }

  // ---------- Lệnh người chơi ----------
  // Chạm vào vật e: tự chọn việc hợp với quân.
  function smart(w, u, e, queue, opt) {
    const st = w.pl[u.p].st[u.t], ds = D.U[u.t]; let o = null;
    if (e.k === 'r') { const who = D.R[e.t].who; if ((u.t === 'vil' && who.indexOf('v') >= 0) || (u.t === 'fish' && who.indexOf('b') >= 0)) o = gatherOrder(e); } else if (e.k === 'b') {
      if (foe(w, u.p, e.p)) { if (u.t === 'priest') o = { k: 'conv', id: e.i }; else if (u.t === 'trade' && e.t === 'dock') o = { k: 'trade', id: e.i, s: 0, first: 0 }; else if (st.atk) o = { k: 'attack', id: e.i }; } else if (e.p && w.pl[e.p].team === w.pl[u.p].team) {
        if (u.t === 'vil') { if (e.t === 'farm' && e.ok && e.p === u.p) o = gatherOrder(e); else if (!e.ok || e.hp < w.pl[e.p].st[e.t].hp) o = { k: 'build', id: e.i, back: u.o.k === 'gather' ? u.o : null }; else if (u.amt > 0 && e.p === u.p && D.B[e.t].drop && D.B[e.t].drop.indexOf(u.res) >= 0) o = { k: 'gather', id: u.o.k === 'gather' ? u.o.id : 0, farm: u.o.farm, s: 2, dr: e.i, rt: u.src || 'tree', tx: Math.floor(u.x / S), ty: Math.floor(u.y / S) }; } else if (u.t === 'fish' && e.t === 'dock' && u.amt > 0 && e.p === u.p) o = { k: 'gather', id: u.o.k === 'gather' ? u.o.id : 0, s: 2, dr: e.i, rt: 'dfish', tx: Math.floor(u.x / S), ty: Math.floor(u.y / S) }; else if (u.t === 'trade' && e.t === 'dock' && e.p !== u.p) o = { k: 'trade', id: e.i, s: 0 };
      }
    } else if (e.k === 'u') {
      if (!e.p) { if (D.U[e.t].food && st.atk) o = { k: 'attack', id: e.i, hunt: u.t === 'vil' ? 1 : 0 }; else if (D.U[e.t].relic) o = { k: 'move', x: e.x, y: e.y }; } else if (foe(w, u.p, e.p)) { if (u.t === 'priest') o = { k: 'conv', id: e.i, mart: opt && opt.mart ? 1 : 0 }; else if (st.atk && D.U[e.t].relic) o = { k: 'move', x: e.x, y: e.y }; else if (st.atk && canHit(w, u, e)) o = { k: 'attack', id: e.i }; } else if (e.i !== u.i) { if (e.load && e.p === u.p && !ds.water) { o = { k: 'board', id: e.i }; } else if (u.t === 'priest' && e.hp < w.pl[e.p].st[e.t].hp && !D.U[e.t].water) o = { k: 'heal', id: e.i }; }
    }
    if (o) setOrder(w, u, o, queue); return !!o;
  }
  const mine = (w, p, ids) => { const a = [], seen = {}; (ids || []).slice(0, 250).forEach((i) => { const u = w.E[i]; if (u && u.k === 'u' && u.p === p && !u.inn && !seen[i]) { seen[i] = 1; a.push(u); } }); return a; };
  // Chia chỗ đứng cho cả nhóm quanh điểm đích.
  function spread(w, L, x, y, mk, queue) {
    if (!L.length) return; const N = w.N;
    if (L.length === 1) { setOrder(w, L[0], mk(L[0], x, y), queue); return; }
    [0, 1].forEach((dm) => {
      const G = L.filter((u) => dom(u) === dm); if (!G.length) return;
      let big = 0; G.forEach((u) => { big = Math.max(big, D.U[u.t].r); }); const gap = big * 2 + 40;
      let mx = 0, my = 0; G.forEach((u) => { mx += u.x; my += u.y; }); mx = Math.floor(mx / G.length); my = Math.floor(my / G.length);
      const tm = teamOf(w, G[0]), slots = [], a = P.comp(w.P, dm, tm); let c0 = a[tile(w, x, y)];
      for (let r = 0; slots.length < G.length && r < 24; r++) for (let j = -r; j <= r && slots.length < G.length * 2; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const px = x + i * gap, py = y + j * gap; if (px < 200 || py < 200 || px > N * S - 200 || py > N * S - 200) continue; const k = a[tile(w, px, py)]; if (!k || (c0 && k !== c0)) continue; slots.push([px, py, i * i + j * j]); }
      if (!slots.length) { G.forEach((u) => setOrder(w, u, mk(u, x, y), queue)); return; }
      slots.sort((p, q) => p[2] - q[2] || p[1] - q[1] || p[0] - q[0]); slots.length = Math.min(slots.length, G.length);
      // giữ vị trí tương đối: quân ở phía nào thì tới chỗ phía đó; quân đánh gần đứng trước
      const dx = x - mx, dy = y - my, dd = isqrt(dx * dx + dy * dy) || 1;
      const key = (px, py) => Math.floor((px * dx + py * dy) / dd), rk = (u) => { const s = w.pl[u.p].st[u.t]; return s.rg ? (s.at === 's' ? 2 : 1) : u.t === 'priest' ? 2 : 0; };
      const us = G.slice().sort((p, q) => rk(p) - rk(q) || key(q.x - mx, q.y - my) - key(p.x - mx, p.y - my) || p.i - q.i); const sl = slots.slice().sort((p, q) => key(q[0] - x, q[1] - y) - key(p[0] - x, p[1] - y) || p[0] - q[0] || p[1] - q[1]);
      const used = new Uint8Array(sl.length);
      us.forEach((u) => { let bi = -1, bd = 1e18, seen = 0; for (let i = 0; i < sl.length && seen < 12; i++) { if (used[i]) continue; seen++; const ex = sl[i][0] - x - (u.x - mx), ey = sl[i][1] - y - (u.y - my), d = ex * ex + ey * ey; if (d < bd) { bd = d; bi = i; } } if (bi < 0) bi = 0; used[bi] = 1; setOrder(w, u, mk(u, sl[bi][0], sl[bi][1]), queue); });
      // tìm đường chung một lượt
      if (!queue && G.length > 6) { const t = P.nearest(w.P, Math.floor(x / S), Math.floor(y / S), dm, tm, c0 || 0); if (t >= 0) { const st = G.map((u) => tile(w, u.x, u.y)), res = P.group(w.P, st, t, dm, tm); G.forEach((u) => { const r = res[tile(w, u.x, u.y)]; if (r && r.length > 3) { u.pre = r.slice(0, -1); const o = u.o, q = tile(w, o.x, o.y); u.pg = [q % N, Math.floor(q / N), q % N, Math.floor(q / N), 0, o.x, o.y]; u.pa = u.pre.concat(P.los(w.P, u.pre[u.pre.length - 1], q, dm, tm) ? [q] : [t]); delete u.pre; u.pi = 0; u.ps = 2; } }); } }
    });
  }
  // ---------- Đổi phe giữa trận ----------
  function setTeam(w, p, tm) { w.pl[p].team = tm; w.B.forEach((b) => { if (b.p === p && D.B[b.t].gate) mark(w, b, 1); }); w.P.ver++; }
  // Máy nhận lời khi đã được cống từ 300 trở lên, hoặc khi còn một phe địch mạnh hơn nó rõ rệt.
  function aiAlly(w, a, p) { const q = w.pl[a]; if (((q.gift || {})[p] || 0) >= 300) return true; const s = score(w, a).all; return w.pl.some((e, i) => i && !e.dead && i !== p && e.team !== q.team && e.team !== w.pl[p].team && score(w, i).all > s * 1.3); }
  function dip(w, p, to, v0) {
    const pl = w.pl[p], t = w.pl[to]; if (!to || to === p || !t || t.dead || w.opt.script) return;
    if (v0 === 'break') { if (t.team !== pl.team) return; let k = 1; while (k < 9 && w.pl.some((q, i) => i && q.team === k)) k++; setTeam(w, p, k); w.ev.push(['unally', p, to]); return; }
    if (t.team === pl.team) return; if (!w.pl.some((q, i) => i && i !== p && !q.dead && q.team !== t.team)) { w.ev.push(['why', p, 'Phải còn ít nhất một phe địch']); return; }
    pl.ask = pl.ask || {}; pl.ask[to] = w.t; if (t.ai ? aiAlly(w, to, p) : t.ask && t.ask[p] && w.t - t.ask[p] < 120 * TPS) { if (t.ask) delete t.ask[p]; delete pl.ask[to]; setTeam(w, p, t.team); w.ev.push(['ally', p, to]); } else w.ev.push(['askally', p, to, t.ai ? 1 : 0]);
  }
  const okXY = (w, x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < w.N * S && y < w.N * S;
  function apply(w, c) {
    const p = c.p, pl = w.pl[p]; if (!pl || !p || pl.dead || w.over) return; const q = !!c.q;
    switch (c.k) {
      case 'move': case 'amove': if (okXY(w, c.x, c.y)) { const L = mine(w, p, c.ids); const sp = c.f && L.length > 1 ? L.reduce((m, u) => Math.min(m, pl.st[u.t].sp), 1e9) : 0; spread(w, L, c.x, c.y, (u, x, y) => { const o = { k: c.k === 'amove' && pl.st[u.t].atk && u.t !== 'vil' ? 'amove' : 'move', x: x, y: y }; if (sp) o.sp = sp; return o; }, q); } break;
      case 'patrol': if (okXY(w, c.x, c.y)) spread(w, mine(w, p, c.ids), c.x, c.y, (u, x, y) => ({ k: 'patrol', x: x, y: y, x0: u.x, y0: u.y, s: 0 }), q); break;
      case 'act': {
        const e = w.E[c.id]; if (!e) break; const L = mine(w, p, c.ids); const rest = [];
        L.forEach((u, n) => { if (e.k === 'b' && e.t === 'farm' && e.p === p && n > 0) { const ff = e.i; if (u.t === 'vil') { nextFarmFor(w, u, ff); return; } } if (!smart(w, u, e, q, c)) rest.push(u); });
        if (rest.length) { const m = cxy(e); spread(w, rest.filter((u) => u.i !== e.i), m[0], m[1], (u, x, y) => ({ k: 'move', x: x, y: y }), q); } break;
      }
      case 'stop': mine(w, p, c.ids).forEach((u) => { u.q = []; begin(w, u, { k: 'idle' }); }); break;
      case 'stance': if (c.v >= 0 && c.v < 3) mine(w, p, c.ids).forEach((u) => { u.sc = c.v | 0; }); break;
      case 'build': {
        if (!D.B[c.b] || whyBuild(w, p, c.b) || !Number.isInteger(c.x) || !Number.isInteger(c.y)) break; const L = mine(w, p, c.ids).filter((u) => u.t === 'vil'); if (!L.length || !canPlace(w, p, c.b, c.x, c.y)) { w.ev.push(['nobuild', p]); break; }
        const no = afford(w, p, pl.st[c.b].cost); if (no) { w.ev.push(['poor', p, no]); break; } pay(w, p, pl.st[c.b].cost); const b = addBuilding(w, c.b, p, c.x, c.y, false); w.ev.push(['place', p, b.i]); L.forEach((u) => setOrder(w, u, { k: 'build', id: b.i, back: c.bk && u.o.k === 'gather' ? u.o : null }, q)); break;
      }
      case 'wall': {
        if (c.b !== 'wall' || whyBuild(w, p, 'wall') || ![c.x, c.y, c.x1, c.y1].every(Number.isInteger)) break; const L = mine(w, p, c.ids).filter((u) => u.t === 'vil'); if (!L.length) break;
        const line = wallLine(c.x, c.y, c.x1, c.y1), made = []; for (const t of line) { if (!canPlace(w, p, 'wall', t[0], t[1])) continue; const no = afford(w, p, pl.st.wall.cost); if (no) { w.ev.push(['poor', p, no]); break; } pay(w, p, pl.st.wall.cost); made.push(addBuilding(w, 'wall', p, t[0], t[1], false)); }
        L.forEach((u, n) => { const ar = n % 2 ? made.slice().reverse() : made; ar.forEach((b, m) => setOrder(w, u, { k: 'build', id: b.i }, q || m > 0)); }); break;
      }
      case 'train': {
        const b = w.E[c.id], n = Math.min(10, Math.max(1, c.n | 0)); if (!b || b.k !== 'b' || b.p !== p || !b.ok || !D.U[c.u] || D.U[c.u].from !== b.t || whyUnit(w, p, c.u)) break;
        for (let i = 0; i < n; i++) { if (b.q.length >= 15) break; const s = pl.st[c.u], no = afford(w, p, s.cost); if (no) { w.ev.push(['poor', p, no]); break; } pay(w, p, s.cost); b.q.push({ k: c.u, d: 0, n: s.tt, c: Object.assign({}, s.cost) }); } break;
      }
      case 'tech': {
        const b = w.E[c.id], t = D.T[c.u]; if (!b || b.k !== 'b' || b.p !== p || !b.ok || !t || t.at !== b.t || b.q.length >= 15) break; const y = whyTech(w, p, c.u); if (y) { if (y !== 'done' && y !== 'busy') w.ev.push(['why', p, y]); break; } const no = afford(w, p, t.cost); if (no) { w.ev.push(['poor', p, no]); break; }
        pay(w, p, t.cost); pl.busy[c.u] = 1; b.q.push({ k: c.u, r: 1, d: 0, n: t.t * TPS, c: Object.assign({}, t.cost) }); break;
      }
      case 'cancel': { const b = w.E[c.id]; if (!b || b.p !== p || !b.q) break; const it = b.q[c.n]; if (!it || b.k !== 'b') break; b.q.splice(c.n, 1); if (it.r) delete pl.busy[it.k]; refund(w, p, it.c); break; }
      case 'rally': { const b = w.E[c.id]; if (b && b.k === 'b' && b.p === p && okXY(w, c.x, c.y)) { const e = c.e ? w.E[c.e] : null; b.rl = [c.x, c.y, e ? e.i : 0, e && e.k === 'r' ? e.t : e && e.k === 'b' && e.t === 'farm' ? 'farm' : 0]; } break; }
      case 'del': { (c.ids || []).slice(0, 60).forEach((i) => { const e = w.E[i]; if (e && e.p === p && (e.k === 'u' || e.k === 'b') && !e.inn) { if (e.k === 'b' && !e.ok) refund(w, p, pl.st[e.t].cost, Math.floor(100 - 100 * e.pr / pl.st[e.t].bt)); kill(w, e, 0); } }); break; }
      case 'unload': if (okXY(w, c.x, c.y)) mine(w, p, c.ids).forEach((u) => { if (u.load && u.load.length) setOrder(w, u, { k: 'unload', x: c.x, y: c.y }, q); }); break;
      case 'trib': { const t = w.pl[c.to], a = c.n | 0; if (!t || !c.to || c.to === p || t.dead || a < 1 || !D.RES_NAMES[c.r] || !has(w, p, 'market')) break; const fee = v(pl, 'freetrib') ? 0 : Math.floor(a / 4); if (pl.res[c.r] < a + fee) { w.ev.push(['poor', p, c.r]); break; } pl.res[c.r] -= a + fee; t.res[c.r] += a; t.gift = t.gift || {}; t.gift[p] = (t.gift[p] || 0) + a; w.ev.push(['trib', p, c.to, c.r, a]); break; }
      case 'swap': { const m = w.mk; if (!has(w, p, 'market') || !m[c.r] || !(c.s === 1 || c.s === -1)) break; if (c.s === 1) { const g = Math.floor(m[c.r] * 125 / 100); if (pl.res.g < g) { w.ev.push(['poor', p, 'g']); break; } pl.res.g -= g; pl.res[c.r] += 100; m[c.r] = Math.min(900, m[c.r] + 4); } else { if (pl.res[c.r] < 100) { w.ev.push(['poor', p, c.r]); break; } pl.res[c.r] -= 100; pl.res.g += Math.floor(m[c.r] * 70 / 100); m[c.r] = Math.max(20, m[c.r] - 4); } break; }
      case 'opt': if (c.o === 'reseed') pl.reseed = c.v ? 1 : 0; else if (c.o === 'tr' && D.RES_NAMES[c.v] && c.v !== 'g') pl.tr = c.v; break;
      case 'dip': dip(w, p, c.to | 0, c.v); break;
      case 'ping': if (okXY(w, c.x, c.y)) w.ev.push(['ping', p, c.x, c.y]); break;
      case 'cheat': if (w.opt.cheat && !pl.ai) { if (c.v === 'res') D.RES.forEach((r) => { pl.res[r] += 1000; }); else if (c.v === 'map') pl.exp.fill(1); else if (c.v === 'fast') w.fast = w.fast ? 0 : 1; else if (c.v === 'baby') { const b = w.B.find((x) => x.p === p && x.t === 'tc'); if (b) { const pt = exitTile(w, b, 'balls'); if (pt) { const u = spawn(w, 'balls', p, pt[0], pt[1]); u.baby = 1; u.hp = pl.st.balls.hp; } } } pl.cheat = 1; } break;
      case 'resign': defeat(w, p, 'resign'); break;
      case 'ctl': pl.ai = Math.max(0, Math.min(5, c.v | 0)); pl.hum = 1; pl.A = null; break; // chơi mạng: máy cầm hộ / trả lại

      default:
    }
  }
  function nextFarmFor(w, u, avoid) { u.q = []; begin(w, u, { k: 'idle' }); const b = w.E[avoid]; if (b && !b.fw) { begin(w, u, gatherOrder(b)); b.fw = u.i; return; } nextFarm(w, u); }
  function wallLine(x0, y0, x1, y1) {
    const out = []; let x = x0, y = y0; const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x1 > x0 ? 1 : -1, sy = y1 > y0 ? 1 : -1; let e = dx - dy; let g = 0;
    out.push([x, y]); while ((x !== x1 || y !== y1) && g++ < 160) { const e2 = 2 * e; if (e2 > -dy && x !== x1) { e -= dy; x += sx; out.push([x, y]); } if (e2 < dx && y !== y1) { e += dx; y += sy; out.push([x, y]); } } return out;
  }

  // ---------- Thắng thua ----------
  function defeat(w, p, why) {
    const pl = w.pl[p]; if (pl.dead) return; pl.dead = w.t || 1; pl.why = why; w.ev.push(['out', p, why]);
    if (why === 'resign') { w.B.slice().forEach((b) => { if (b.p === p && (b.t === 'wonder' || b.t === 'tower')) kill(w, b, 0); }); w.U.slice().forEach((u) => { if (u.p === p && !D.U[u.t].relic) { u.q = []; begin(w, u, { k: 'idle' }); u.sc = 2; } }); }
  }
  function judge(w) {
    if (w.opt.script) return; // màn cốt truyện tự xét thắng thua (dn-story.js)
    const n = w.pl.length, cnt = new Array(n).fill(0), bl = new Array(n).fill(0);
    w.U.forEach((u) => { if (u.p && !D.U[u.t].relic) cnt[u.p] += u.t === 'trade' || u.t === 'fish' ? 0 : 1; }); w.B.forEach((b) => { if (b.p && D.B[b.t].cls.indexOf('bld') >= 0 && ['farm', 'house', 'wall', 'gate', 'tower'].indexOf(b.t) < 0) bl[b.p]++; });
    for (let p = 1; p < n; p++) if (!w.pl[p].dead && !cnt[p] && !bl[p]) defeat(w, p, 'conq'); else if (!w.pl[p].dead && !cnt[p] && !w.B.some((b) => b.p === p && b.ok && (b.t === 'tc')) && w.pl[p].res.f < 50) defeat(w, p, 'conq');
    const alive = {}; for (let p = 1; p < n; p++) if (!w.pl[p].dead) alive[w.pl[p].team] = 1; const T = Object.keys(alive);
    const teams = {}; w.pl.forEach((q, i) => { if (i) teams[q.team] = 1; });
    if (T.length <= 1 && Object.keys(teams).length > 1) { w.over = { team: T.length ? Number(T[0]) : 0, why: 'conq', t: w.t }; w.ev.push(['over', w.over.team, 'conq']); return; }
    // Kỳ quan, di vật, phế tích
    const race = (key, team) => { const h = w.hold || (w.hold = {}); if (!team) { if (h[key]) { w.ev.push(['holdend', key, h[key].team]); delete h[key]; } return; } if (!h[key] || h[key].team !== team) { h[key] = { team: team, t: w.t + WIN_T }; w.ev.push(['hold', key, team]); } else if (w.t >= h[key].t && !w.over) { w.over = { team: team, why: key, t: w.t }; w.ev.push(['over', team, key]); } };
    if (w.opt.wonder !== 0) for (let p = 1; p < n; p++) race('wonder' + p, w.B.some((b) => b.t === 'wonder' && b.ok && b.p === p) && !w.pl[p].dead ? w.pl[p].team : 0);
    const all = (list) => { let t = 0; for (const e of list) { if (!e.p || w.pl[e.p].dead) return 0; const k = w.pl[e.p].team; if (t && t !== k) return 0; t = k; } return t; };
    if (w.nrelic) { const L = w.U.filter((u) => u.t === 'relic'); if (L.length) race('relic', all(L)); }
    if (w.nruin) { const L = w.B.filter((b) => b.t === 'ruin'); if (L.length) race('ruin', all(L)); }
  }
  function capture(w) {
    const grab = (e, x, y, R) => {
      const seen = {}; near(w, x, y, R, (u) => { if (u.p && !D.U[u.t].relic && !w.pl[u.p].dead && !D.U[u.t].water) seen[u.p] = 1; }); const L = Object.keys(seen).map(Number); if (!L.length || seen[e.p]) return;
      if (e.p && L.some((p) => w.pl[p].team === w.pl[e.p].team)) return; const p = L[0]; if (e.k === 'u') { look(w, e, 0); e.p = p; e.q = []; begin(w, e, { k: 'idle' }); look(w, e, 1); } else { lookB(w, e, 0); e.p = p; lookB(w, e, 1); } w.ev.push(['grab', p, e.t]); countPop(w, p);
    };
    w.U.forEach((u) => { if (u.t === 'relic') grab(u, u.x, u.y, 2 * S); }); w.B.forEach((b) => { if (b.t === 'ruin') grab(b, b.x * S + S, b.y * S + S, 3 * S); });
  }
  function score(w, p) { const k = w.pl[p].k, pl = w.pl[p]; const mil = Math.floor(k.kill * 2 + k.raze * 4 + k.conv * 2), eco = Math.floor((k.f + k.w + k.s + k.g) / 25), tech = Object.keys(pl.tech).length * 6 + pl.age * 25, soc = pl.pop + (w.B.some((b) => b.p === p && b.t === 'wonder' && b.ok) ? 100 : 0); return { mil: mil, eco: eco, tech: tech, soc: soc, all: mil + eco + tech + soc }; }

  // ---------- Một nhịp ----------
  function step(w, cmds) {
    w.ev = []; if (w.over) return w; w.t++;
    hashU(w);
    if (cmds) for (const c of cmds) apply(w, c);
    if (w.brain) for (let p = 1; p < w.pl.length; p++) if (w.pl[p].ai && !w.pl[p].dead && (w.t + p * 3) % 10 === 0) { const L = w.brain(w, p); for (const c of L) { c.p = p; apply(w, c); } }
    solve(w);
    const U = w.U.slice(); for (const u of U) if (!u.dead && !u.inn) tickUnit(w, u);
    const B = w.B.slice(); for (const b of B) if (!b.dead) tickBuilding(w, b);
    tickPj(w); separate(w);
    if (w.t % 10 === 0) { capture(w); judge(w); if (w.t % 100 === 0) { ['f', 'w', 's'].forEach((r) => { const m = r === 's' ? 130 : 100; if (w.mk[r] < m) w.mk[r]++; else if (w.mk[r] > m) w.mk[r]--; }); } if (w.t % 300 === 0) w.stat.push(w.pl.slice(1).map((q) => [score(w, q.i).all, q.pop])); for (const id of w.M.slice()) { const m = w.E[id]; if (m && w.t - m.bt > 600 && !(m.gt >= w.t - 20) && --m.amt <= 0) dropRes(w, m); } }
    return w;
  }
  function checksum(w) {
    let h = 2166136261; const f = (x) => { h = Math.imul(h ^ (x | 0), 16777619); }; f(w.t); f(w.r);
    for (const u of w.U) { f(u.i); f(u.x); f(u.y); f(u.hp); f(u.p); f(u.amt || 0); } for (const b of w.B) { f(b.i); f(b.hp); f(b.pr); f(b.p); f(b.q.length); } for (let i = 1; i < w.pl.length; i++) { const r = w.pl[i].res; f(r.f); f(r.w); f(r.s); f(r.g); f(w.pl[i].pop); f(w.pl[i].team); }
    return h >>> 0;
  }

  // ---------- Lưu / mở ----------
  const rle = (a) => { const o = []; let i = 0; while (i < a.length) { let j = i; while (j < a.length && a[j] === a[i]) j++; o.push(a[i], j - i); i = j; } return o; };
  const unrle = (o, a) => { let i = 0; for (let k = 0; k < o.length; k += 2) { a.fill(o[k], i, i + o[k + 1]); i += o[k + 1]; } return a; };
  function save(w) {
    const pl = w.pl.map((p) => { const o = Object.assign({}, p); delete o.st; delete o.va; delete o.vis; o.exp = rle(p.exp); return o; });
    const E = []; w.E.forEach((e) => { if (e) E.push(e); });
    return JSON.stringify({ ver: w.ver, opt: w.opt, N: w.N, t: w.t, r: w.r, n: w.E.length, E: E, U: w.U.map((u) => u.i), B: w.B.map((b) => b.i), Pj: w.Pj, M: w.M, pl: pl, pq: w.pq, over: w.over, terr: rle(w.terr), water: w.water, stat: w.stat, mk: w.mk, hold: w.hold, nrelic: w.nrelic, nruin: w.nruin, fast: w.fast });
  }
  function load(s) {
    const o = typeof s === 'string' ? JSON.parse(s) : s, N = o.N, w = Object.assign({}, o, { ev: [] });
    w.terr = unrle(o.terr, new Uint8Array(N * N)); w.E = new Array(o.n).fill(null); o.E.forEach((e) => { w.E[e.i] = e; }); w.U = o.U.map((i) => w.E[i]); w.B = o.B.map((i) => w.E[i]); delete w.n;
    w.pl = o.pl.map((p) => Object.assign({}, p, { exp: unrle(p.exp, new Uint8Array(N * N)), vis: new Uint16Array(N * N) })); grids(w); w.pl.forEach((p, i) => buildStats(w, i));
    w.E.forEach((e) => { if (e && e.k === 'r' && e.t !== 'meat') { const q = e.y * N + e.x; if (D.R[e.t].block) { w.occ[q] = e.i; w.P.flag[q] |= P.OBJ; } else w.res2[q] = e.i; } });
    w.B.forEach((b) => { mark(w, b, 1); if (b.p && b.vr) { reveal(w, b.vp, b.x + (b.sz >> 1), b.y + (b.sz >> 1), b.vr, 1); } }); w.U.forEach((u) => { if (u.p && u.vt >= 0) reveal(w, u.p, u.vt % N, Math.floor(u.vt / N), u.vr, 1); });
    return w;
  }

  const api = { S, TPS, WIN_T, START, CLS, create, step, apply, checksum, save, load, dist, cxy, rectOf, tile, foe, sees, seesE, afford, has, banned, whyUnit, whyTech, whyBuild, canPlace, wallLine, score, findRes, dropFor, isqrt, near, hashU, spawn, addBuilding, canStand, bonus, cap, v, exitTile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.sim = api;
})(typeof self !== 'undefined' ? self : globalThis);
