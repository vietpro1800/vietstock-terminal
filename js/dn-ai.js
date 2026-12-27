/* Đế Chế Việt (tên cũ Dựng Nước) — máy chơi. Chạy trong trận (mỗi giây một lần cho mỗi máy), chỉ ra lệnh như người chơi, tất định.
   Trạng thái nằm ở pl.A (JSON) nên lưu / nối lại được. Máy biết trước bản đồ; mức dễ khai thác chậm hơn người, mức Khó và Rất khó nhanh hơn 5% và 25%. */
(function (root) {
  'use strict';
  const req = typeof require === 'function';
  const D = req ? require('./dn-data.js') : root.DN.data, M = req ? require('./dn-map.js') : root.DN.map, P = req ? require('./dn-path.js') : root.DN.path, X = req ? require('./dn-sim.js') : root.DN.sim;
  const S = X.S;
  /* vil: số dân mong muốn theo đời; every: nghĩ mỗi mấy giây; wave: quân đợt đầu; first: giây sớm nhất đi đánh; age: số dân đủ để lên đời; tech: mức mua công nghệ; army: trần quân */
  const LV = [null,
    { n: 'Rất dễ', vil: [0, 9, 12, 15, 18], every: 4, wave: 5, first: 1100, up: [0, 9, 12, 15], tech: 0, army: 10, grow: 2 },
    { n: 'Dễ', vil: [0, 13, 18, 22, 25], every: 3, wave: 7, first: 840, up: [0, 12, 17, 21], tech: 1, army: 17, grow: 3 },
    { n: 'Vừa', vil: [0, 18, 26, 32, 36], every: 2, wave: 12, first: 600, up: [0, 17, 24, 30], tech: 2, army: 40, grow: 4 },
    { n: 'Khó', vil: [0, 21, 32, 40, 44], every: 1, wave: 14, first: 520, up: [0, 20, 28, 36], tech: 3, army: 60, grow: 5 },
    { n: 'Rất khó', vil: [0, 23, 36, 44, 48], every: 1, wave: 15, first: 480, up: [0, 21, 30, 38], tech: 3, army: 80, grow: 5 }];
  const MIX = {
    inf: { club: 3, sling: 1, sword: 5, phal: 3, stone: 1, priest: 1, balls: 1, bow: 1 },
    arch: { bow: 5, club: 2, carch: 3, sword: 1, harch: 4, stone: 1, balls: 1, earch: 1, phal: 1 },
    cav: { scout: 2, club: 2, cav: 6, chariot: 2, bow: 2, eleph: 2, stone: 1, harch: 1, sling: 1 },
  };
  const TECHS = {
    2: ['axe', 'club2', 'gold1', 'farm1', 'tools', 'leatherI', 'watch', 'leatherA', 'quarry', 'leatherC'],
    3: ['wheel', 'saw', 'bow2', 'sword2', 'farm2', 'bronze', 'scaleI', 'noble', 'bow3', 'shield1', 'arch', 'scaleA', 'scaleC', 'tower2', 'logis', 'faith', 'fish2', 'warship2'],
    4: ['sword3', 'cav2', 'phal2', 'metal', 'stone2', 'trades', 'coin', 'chain', 'chainC', 'shield2', 'farm3', 'ballis', 'aim', 'alch', 'aristo', 'cav3', 'phal3', 'shield3', 'sword4', 'harch2', 'eleph2', 'chariot2', 'balls2', 'siegecraft', 'stone3', 'tower3', 'warship3'],
  };

  function think(w, p) {
    const pl = w.pl[p], L = LV[Math.max(1, Math.min(5, pl.ai))], out = [], T = Math.floor(w.t / X.TPS);
    let A = pl.A;
    if (!A) {
      if (!pl.hum) pl.exp.fill(1); A = pl.A = { n: 0, plan: ['inf', 'arch', 'cav'][M.rnd(w, 3)], wave: L.wave, mode: 'home', tgt: 0, tm: 0, bad: {}, sc: 0 };
      if (X.banned(pl, 'cav') && A.plan === 'cav') A.plan = 'arch';
    }
    A.n++; if (A.n % L.every) return out;
    const res = Object.assign({}, pl.res), cmd = (c) => { out.push(c); };
    const can = (c) => { for (const k in c) if (res[k] < c[k]) return false; return true; };
    const spend = (c) => { for (const k in c) res[k] -= c[k]; };

    // Kiểm kê
    const V = [], army = [], ships = [], fish = [], tr = [], priests = [], cnt = {}, bl = {}, un = {}, prod = [];
    for (const u of w.U) { if (u.p !== p) continue; cnt[u.t] = (cnt[u.t] || 0) + 1; if (u.inn) continue; if (u.t === 'vil') V.push(u); else if (u.t === 'fish') fish.push(u); else if (u.t === 'trans') tr.push(u); else if (u.t === 'priest') priests.push(u); else if (D.U[u.t].water) { if (u.t !== 'trade') ships.push(u); } else if (!D.U[u.t].relic) army.push(u); }
    for (const b of w.B) { if (b.p !== p) continue; if (b.ok) { (bl[b.t] = bl[b.t] || []).push(b); if (b.t !== 'house' && b.t !== 'farm') prod.push(b); } else (un[b.t] = un[b.t] || []).push(b); }
    const nb = (t) => (bl[t] ? bl[t].length : 0), nu = (t) => (un[t] ? un[t].length : 0), all = (t) => nb(t) + nu(t);
    const queued = (t) => { let n = 0; prod.forEach((b) => b.q.forEach((q) => { if (q.k === t) n++; })); return n; };
    const tc = bl.tc && bl.tc[0], home = tc ? [tc.x + 1, tc.y + 1] : (prod[0] ? [prod[0].x + 1, prod[0].y + 1] : pl.home);
    if (tc) pl.home = home;
    if (!V.length && !tc && army.length < 3) { cmd({ k: 'resign' }); return out; }
    if (T > 900 && pl.lat && w.t - pl.lat[2] < 300 && army.length + ships.length < 2 && V.length < 4 && !tc) { cmd({ k: 'resign' }); return out; }

    const busyB = {}; V.forEach((u) => { if (u.o.k === 'build') busyB[u.o.id] = (busyB[u.o.id] || 0) + 1; });
    // Người rảnh nhất gần (x, y): ưu tiên đứng chơi, rồi người chặt gỗ.
    const pick = (x, y, n) => {
      const a = V.filter((u) => u.o.k === 'idle' || u.o.k === 'gather').map((u) => ({ u: u, d: Math.abs(Math.floor(u.x / S) - x) + Math.abs(Math.floor(u.y / S) - y) + (u.o.k === 'idle' ? -30 : u.o.rt === 'tree' ? 0 : u.o.rt === 'farm' ? 25 : 8) + (u.amt > 5 ? 4 : 0) }));
      a.sort((q, r) => q.d - r.d || q.u.i - r.u.i); return a.slice(0, n).map((q) => q.u);
    };
    const nearBld = (x, y, sz) => { // chừa lối đi quanh nhà
      const N = w.N; for (let j = -1; j <= sz; j++) for (let i = -1; i <= sz; i++) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= N || b >= N) return true; const e = w.occ[b * N + a]; if (e && w.E[e] && w.E[e].k === 'b') return true; } return false;
    };
    const place = (t, cx, cy, r0, r1, tight) => {
      const sz = D.B[t].sz, off = M.rnd(w, 4);
      for (let r = r0; r <= r1; r++) {
        const c = []; for (let i = -r; i <= r; i++) { c.push([i, -r], [i, r], [-r, i], [r, i]); }
        const st = M.rnd(w, c.length); let tries = 0;
        for (let k = 0; k < c.length; k += (r > 5 ? 2 : 1)) { const q = c[(k + st) % c.length], x = cx + q[0] - (sz >> 1), y = cy + q[1] - (sz >> 1); if (x < 2 || y < 2 || x + sz > w.N - 2 || y + sz > w.N - 2) continue; if (!X.canPlace(w, p, t, x, y)) continue; if (!tight && nearBld(x, y, sz)) continue; if (++tries > 40) break; return [x, y]; }
      }
      return off < 9 ? null : null;
    };
    const build = (t, cx, cy, r0, r1, n, tight) => {
      if (X.whyBuild(w, p, t) || !can(pl.st[t].cost)) return false; if (A.bad[t] && T < A.bad[t]) return false;
      const c = place(t, cx, cy, r0, r1, tight); if (!c) { A.bad[t] = T + 25; return false; }
      const us = pick(c[0], c[1], n || 1); if (!us.length) return false; const c1 = P.compAt(w.P, X.tile(w, us[0].x, us[0].y), 0, pl.team); if (!t.startsWith('dock') && P.compAt(w.P, c[1] * w.N + c[0], 0, pl.team) !== c1) { A.bad[t] = T + 10; return false; }
      spend(pl.st[t].cost); cmd({ k: 'build', b: t, x: c[0], y: c[1], ids: us.map((u) => u.i), bk: 1 }); us.forEach((u) => V.splice(V.indexOf(u), 1)); return true;
    };
    // Nhà dở không ai xây thì cử người.
    Object.keys(un).forEach((t) => un[t].forEach((b) => { if (!busyB[b.i] && t !== 'wall') { const us = pick(b.x, b.y, t === 'wonder' ? 10 : 1); if (us.length) { cmd({ k: 'act', id: b.i, ids: us.map((u) => u.i) }); us.forEach((u) => V.splice(V.indexOf(u), 1)); } } }));

    // ---- Phòng thủ ----
    const under = pl.lat && w.t - pl.lat[2] < 120 && Math.abs(pl.lat[0] - home[0]) + Math.abs(pl.lat[1] - home[1]) < 45;
    if (under && army.length) {
      const free = army.filter((u) => u.o.k === 'idle' || (A.mode !== 'war' && u.o.k !== 'attack' && u.o.k !== 'amove') || (A.mode === 'war' && Math.abs(Math.floor(u.x / S) - home[0]) + Math.abs(Math.floor(u.y / S) - home[1]) < 40 && u.o.k !== 'attack'));
      if (free.length && A.n % (L.every * 3) === 0) cmd({ k: 'amove', ids: free.map((u) => u.i), x: pl.lat[0] * S + 512, y: pl.lat[1] * S + 512 });
    }
    if (under && L.tech > 0 && !army.length && V.length > 6) { // cả làng ra đánh vài tên lẻ
      const e = w.U.find((u) => X.foe(w, p, u.p) && u.t !== 'priest' && Math.abs(Math.floor(u.x / S) - home[0]) + Math.abs(Math.floor(u.y / S) - home[1]) < 16);
      if (e && !V.some((u) => u.o.k === 'attack' && u.o.id === e.i)) { const us = pick(Math.floor(e.x / S), Math.floor(e.y / S), 5); cmd({ k: 'act', id: e.i, ids: us.map((u) => u.i) }); us.forEach((u) => V.splice(V.indexOf(u), 1)); }
    }

    // ---- Kinh tế ----
    const nV = (cnt.vil || 0), goalV = L.vil[pl.age], qV = queued('vil');
    const next = pl.age < 4 ? 'age' + (pl.age + 1) : null, ageing = Object.keys(pl.busy).some((k) => /^age/.test(k));
    let saving = false;
    if (next && tc && !ageing) {
      const y = X.whyTech(w, p, next), c = D.T[next].cost;
      if (!y && nV >= L.up[pl.age]) { if (can(c)) { spend(c); cmd({ k: 'tech', id: tc.i, u: next }); } else saving = true; }
    }
    if (saving) { const c = D.T[next].cost; for (const k in c) res[k] -= c[k]; }
    if (bl.tc) bl.tc.forEach((b) => { if (nV + qV < goalV && b.q.length < 1 + (L.tech > 1 ? 1 : 0) && pl.pop + 1 <= pl.cap + 1) { const c = pl.st.vil.cost; if (can(c) || (saving && nV < L.up[pl.age] + 4 && pl.res.f >= c.f)) { spend(c); cmd({ k: 'train', id: b.i, u: 'vil', n: 1 }); } } });
    const popMax = w.opt.popMax || 100, slack = pl.cap - pl.pop;
    if (pl.cap < popMax && slack < 4 + pl.age * 2 && nu('house') < (slack < 2 && pl.age > 1 ? 2 : 1)) { const c = pl.st.house.cost; if (pl.res.w >= c.w) { const keep = res.w; res.w = Math.max(res.w, pl.res.w); if (!build('house', home[0], home[1], 5, 14, 1)) res.w = keep; else res.w = Math.min(res.w, keep - c.w); } }

    // Đánh qua biển: để dành gỗ đóng thuyền chở quân.
    let keepW = 0; if (A.sea && pl.age >= 2 && nb('dock') && (cnt.trans || 0) + queued('trans') < (army.length > 8 ? 2 : 1)) { keepW = pl.st.trans.cost.w; res.w -= keepW; }
    // Dân làm gì
    const job = { f: 0, w: 0, s: 0, g: 0 }; let farmers = 0;
    w.U.forEach((u) => { if (u.p !== p || u.t !== 'vil') return; const o = u.o; let r = null; if (o.k === 'gather') r = o.rt === 'farm' ? 'f' : D.R[o.rt] ? D.R[o.rt].res : null; else if (o.k === 'attack' && o.hunt) r = 'f'; else if (o.k === 'build' && o.back) r = D.R[o.back.rt] ? D.R[o.back.rt].res : 'f'; else if (o.k === 'build' && o.thenFarm) r = 'f'; if (r) job[r]++; if (o.rt === 'farm' || o.thenFarm) farmers++; });
    let W = pl.age === 1 ? { f: 58, w: 42, s: 0, g: 0 } : pl.age === 2 ? { f: 48, w: 32, s: 6, g: 14 } : pl.age === 3 ? { f: 44, w: 24, s: 5, g: 27 } : { f: 42, w: 20, s: 5, g: 33 };
    if (pl.age === 1 && all('barracks') && nV > 12) W = { f: 66, w: 34, s: 0, g: 0 };
    if (saving) { const c = D.T[next].cost; if (pl.res.f < c.f) W.f += 20; if (c.g && pl.res.g < c.g) W.g += 20; }
    D.RES.forEach((r) => { if (pl.res[r] > 700) W[r] = Math.floor(W[r] / 2); if (pl.res[r] > 1500) W[r] = Math.floor(W[r] / 4); if (pl.res[r] < 40 && W[r]) W[r] += 8; });
    const sumW = W.f + W.w + W.s + W.g || 1, gone = A.gone || (A.gone = {});
    const HX = home[0], HY = home[1];
    const src = {}; // nguồn gần nhà cho từng tài nguyên, tính một lần
    const find = (u, ts, R) => { const k = ts.join() + R; if (src[k] === undefined) src[k] = X.findRes(w, u, ts, HX, HY, R); return src[k]; };
    const nBush = () => { let n = 0; const e = V[0] && find(V[0], ['berry'], 18); if (!e) return 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = e.x + i, y = e.y + j; if (x < 0 || y < 0 || x >= w.N || y >= w.N) continue; const q = w.E[w.occ[y * w.N + x]]; if (q && q.t === 'berry') n++; } return n; };
    let berryN = 0, huntN = 0; V.forEach((u) => { if (u.o.rt === 'berry') berryN++; else if (u.o.rt === 'meat' || u.o.hunt) huntN++; });
    const bushes = nBush() * 1 + 1; let builtFarm = 0;
    const send = (u, r) => { // giao dân u đi kiếm r; trả true nếu được
      if (r === 'f') {
        if (bushes > 1 && berryN < Math.min(8, bushes + 1)) { const e = find(u, ['berry'], 18); if (e) { berryN++; cmd({ k: 'act', id: e.i, ids: [u.i] }); return true; } }
        const m = huntN < (L.tech > 1 ? 7 : 3) ? find(u, ['meat'], 20) : null; if (m) { huntN++; cmd({ k: 'act', id: m.i, ids: [u.i] }); return true; }
        if (huntN < (L.tech > 1 ? 6 : 3)) { let best = null, bd = (nb('storage') ? 20 : 15) * (nb('storage') ? 20 : 15); for (const a of w.U) if (!a.p && D.U[a.t].food && !D.U[a.t].hunt) { if (D.U[a.t].angry && nV < 12) continue; const x = Math.floor(a.x / S) - HX, y = Math.floor(a.y / S) - HY, d = x * x + y * y; if (d < bd && P.comp(w.P, 0, pl.team)[X.tile(w, a.x, a.y)] === P.compAt(w.P, X.tile(w, u.x, u.y), 0, pl.team)) { bd = d; best = a; } } if (best) { const n = D.U[best.t].angry ? 4 : 2; huntN += n; const us = [u].concat(V.filter((q) => q !== u && q.o.k === 'idle').slice(0, n - 1)); cmd({ k: 'act', id: best.i, ids: us.map((q) => q.i) }); us.forEach((q) => { if (q !== u && V.indexOf(q) >= 0) V.splice(V.indexOf(q), 1); }); return true; } }
        const sf = find(u, ['sfish'], 16); if (sf && (A.sf || 0) < 4) { A.sf = (A.sf || 0) + 1; cmd({ k: 'act', id: sf.i, ids: [u.i] }); return true; }
        if (bl.farm || un.farm) { const f = (bl.farm || []).find((b) => !b.fw && !b.tk); if (f) { f.tk = 1; cmd({ k: 'act', id: f.i, ids: [u.i] }); return true; } }
        if (!X.whyBuild(w, p, 'farm') && builtFarm < 2 && pl.res.w >= pl.st.farm.cost.w) { const g = (bl.granary || []).concat(bl.tc || []); g.sort((a, b) => fcount(a) - fcount(b) || a.i - b.i); for (const b of g.slice(0, 3)) { if (fcount(b) > 7) continue; const c = place('farm', b.x + (b.sz >> 1), b.y + (b.sz >> 1), 2, 6, true); if (c) { builtFarm++; spend(pl.st.farm.cost); cmd({ k: 'build', b: 'farm', x: c[0], y: c[1], ids: [u.i] }); return true; } } if (pl.res.w > 200 && all('granary') < 4 && !nu('granary')) build('granary', HX, HY, 7, 13, 1); }
        return false;
      }
      const ts = r === 'w' ? ['tree'] : r === 's' ? ['stone'] : ['gold']; if (gone[r] && T < gone[r]) return false;
      let e = null; const D0 = (bl.storage || []).concat(r === 'w' && bl.tc ? bl.tc : []); // gần kho trước
      let bd = 1e9; for (const b of D0.slice(0, 6)) { const k = ts[0] + b.i; if (src[k] === undefined) src[k] = X.findRes(w, u, ts, b.x, b.y, 9); const q = src[k]; if (q) { const d = (q.x - b.x) * (q.x - b.x) + (q.y - b.y) * (q.y - b.y) + ((b.x - HX) * (b.x - HX) + (b.y - HY) * (b.y - HY)) / 8; if (d < bd) { bd = d; e = q; } } }
      if (!e) e = find(u, ts, 45); if (!e) { gone[r] = T + 60; return false; } cmd({ k: 'act', id: e.i, ids: [u.i] }); return true;
    };
    const fcount = (b) => { let n = 0; w.B.forEach((f) => { if (f.p === p && f.t === 'farm' && Math.abs(f.x - b.x) < 8 && Math.abs(f.y - b.y) < 8) n++; }); return n; };
    const idle = V.filter((u) => u.o.k === 'idle'), tot = Math.max(1, job.f + job.w + job.s + job.g + idle.length);
    A.sf = 0; w.U.forEach((u) => { if (u.p === p && u.o.rt === 'sfish') A.sf++; });
    const lack = () => D.RES.filter((r) => W[r] > 0).sort((a, b) => (job[a] * sumW / W[a] - job[b] * sumW / W[b]) || (a < b ? -1 : 1));
    idle.slice(0, 8).forEach((u) => { if (V.indexOf(u) < 0) return; for (const r of lack()) if (send(u, r)) { job[r]++; return; } });
    if (A.n % (L.every * 6) === 0 && !idle.length && V.length > 6) { // chuyển bớt người
      const o = lack(), a = o[0], z = o[o.length - 1]; if (a !== z && job[z] * sumW / W[z] > job[a] * sumW / W[a] + tot / 4 + 1) { const u = V.find((q) => q.o.k === 'gather' && q.amt < 3 && q.o.rt !== 'farm' && D.R[q.o.rt] && D.R[q.o.rt].res === z) || V.find((q) => q.o.k === 'gather' && q.o.rt !== 'farm' && D.R[q.o.rt] && D.R[q.o.rt].res === z); if (u) send(u, a); }
    }
    // Kho cạnh chỗ làm
    if (A.n % (L.every * 2) === 0) {
      const far = { w: [], s: [], g: [], f: [] }; V.forEach((u) => { if (u.o.k !== 'gather' || u.o.rt === 'farm' || u.o.rt === 'sfish') return; const r = D.R[u.o.rt] && D.R[u.o.rt].res; const e = w.E[u.o.id]; if (r && e) far[r].push(e); });
      const lim = pl.age === 1 ? 2 : 5 + pl.age;
      for (const r of ['w', 'g', 's', 'f']) {
        const L2 = far[r]; if (L2.length < (r === 'w' ? 3 : 2)) continue; const e = L2[L2.length >> 1], tt = r === 'f' && e.t === 'berry' ? 'granary' : 'storage';
        let near = 1e9; w.B.forEach((b) => { if (b.p === p && D.B[b.t].drop && D.B[b.t].drop.indexOf(r) >= 0) near = Math.min(near, Math.max(Math.abs(b.x + 1 - e.x), Math.abs(b.y + 1 - e.y))); });
        if (near > 6 && !nu(tt) && (all(tt) < lim || tt === 'granary')) { if (build(tt, e.x, e.y, 1, 5, 1, true)) break; }
      }
    }
    if (!all('storage')) { const e = V[0] && find(V[0], ['tree'], 20); if (e) build('storage', e.x, e.y, 1, 6, 2, true); }
    if (!all('granary')) { const e = V[0] && find(V[0], ['berry'], 18); if (e) build('granary', e.x, e.y, 1, 6, 2, true); else build('granary', HX, HY, 5, 10, 2); }
    if (!tc && V.length && !all('tc')) build('tc', HX, HY, 0, 12, Math.min(8, V.length));

    // ---- Công trình quân sự, lên đời ----
    const plan = A.plan, mil = army.length + priests.length, sea = A.sea;
    const want = [];
    if (nV >= 8) want.push(['barracks', 1]);
    if (pl.age >= 2) { want.push(['market', 1]); want.push([plan === 'arch' ? 'archery' : 'stable', 1]); if (nV > 18) want.push([plan === 'arch' ? 'stable' : 'archery', 1]); if (nV > 24 && L.tech > 1) want.push([plan === 'inf' ? 'barracks' : plan === 'arch' ? 'archery' : 'stable', 2]); }
    if (pl.age >= 3) { want.push(['gov', 1]); want.push(['siege', 1]); if (plan === 'inf') want.push(['academy', 1]); want.push(['temple', 1]); if (nV > 28) { want.push(['academy', 1]); want.push([plan === 'inf' ? 'barracks' : plan === 'arch' ? 'archery' : 'stable', 3]); if (L.tech > 1) want.push(['tc', 2]); } }
    let nBuild = 0; Object.keys(un).forEach((t) => { if (t !== 'house' && t !== 'farm' && t !== 'wall') nBuild += un[t].length; });
    for (const q of want) { if (nBuild >= (pl.age > 2 ? 3 : 2)) break; if (all(q[0]) >= q[1] || X.whyBuild(w, p, q[0])) continue; const keep = saving && D.AGE_NEED[next].indexOf(q[0]) < 0; if (keep && !can(pl.st[q[0]].cost)) continue; if (build(q[0], HX, HY, 6, 16, q[0] === 'tc' ? 4 : 2)) nBuild++; else if (!can(pl.st[q[0]].cost)) break; }
    if (L.tech > 1 && pl.age >= 2 && pl.tech.watch && all('tower') < pl.age * 2 && pl.res.s > 200 && A.n % (L.every * 10) === 0) build('tower', HX, HY, 5, 9, 2);
    if (L.tech > 2 && pl.age === 4 && !all('wonder') && res.w > 1500 && res.s > 1100 && res.g > 1500 && w.opt.wonder !== 0) build('wonder', HX, HY, 7, 18, 12);
    // Đổi hàng khi thừa / thiếu
    if (nb('market') && L.tech > 0 && A.n % (L.every * 5) === 0) { const rich = ['w', 'f', 's'].find((r) => res[r] > 900); if (rich && res.g < 300) cmd({ k: 'swap', r: rich, s: -1 }); else if (pl.res.w < 130 && gone.w && T < gone.w && pl.res.g > w.mk.w * 5 / 4 + 40) cmd({ k: 'swap', r: 'w', s: 1 }); else if (gone.w && T < gone.w && pl.res.s > 260 && pl.res.g < 250) cmd({ k: 'swap', r: 's', s: -1 }); else if (res.g > 1100) { const poor = ['f', 'w'].find((r) => pl.res[r] < 150); if (poor) cmd({ k: 'swap', r: poor, s: 1 }); } }

    // ---- Công nghệ ----
    if (L.tech && !(saving && pl.age < 3)) {
      let bought = 0;
      for (let a = 2; a <= pl.age && bought < 1; a++) for (const k of TECHS[a]) {
        const t = D.T[k]; if (pl.tech[k] || pl.busy[k] || !bl[t.at]) continue; if (L.tech === 1 && (A.n + p) % 20) break; if (X.whyTech(w, p, k)) continue;
        const lv = (t.e || []).find((e) => e[0] === 'lv'); if (lv && (cnt[lv[1]] || 0) < 2 && (t.cost.f || 0) > 100) continue;
        const big = (t.cost.f || 0) + (t.cost.g || 0) + (t.cost.w || 0) > 1200; const c = {}; for (const r in t.cost) c[r] = Math.floor(t.cost[r] * (big ? 130 : 115) / 100) + (mil < 6 && under ? 200 : 0);
        const b = bl[t.at].find((q) => q.q.length < 2 && !(q.t === 'tc')); if (!b || !can(c)) continue; spend(t.cost); cmd({ k: 'tech', id: b.i, u: k }); bought++; break;
      }
    }

    // ---- Luyện quân ----
    const capArmy = Math.min(L.army, popMax - goalV + 4);
    const early = pl.age === 1 ? (L.tech > 1 ? 3 : 2) : 999;
    if (mil < capArmy && mil < early && pl.pop < popMax) {
      const mix = MIX[plan]; let k = 0;
      prod.forEach((b) => {
        if (b.q.length > (pl.res.f > 600 ? 1 : 0) || b.t === 'tc' || b.t === 'dock' || k > 6) return;
        let best = null, bv = 1e9;
        Object.keys(D.U).forEach((t) => { const u = D.U[t]; if (u.from !== b.t || X.whyUnit(w, p, t)) return; if (t === 'club' && pl.age > 2 && !X.whyUnit(w, p, 'sword') && pl.res.g > 40) return; const wt = t === 'priest' ? (L.tech > 1 && cnt.priest < 3 || !cnt.priest ? 1 : 0) : t === 'stone' || t === 'balls' ? 2 : (mix[t] || 0); if (!wt) return; const n = ((cnt[t] || 0) + queued(t)) * 100 / wt; if (n < bv && can(pl.st[t].cost)) { bv = n; best = t; } });
        if (best) { k++; spend(pl.st[best].cost); cmd({ k: 'train', id: b.i, u: best, n: 1 }); }
      });
    }

    // ---- Biển ----
    res.w += keepW;
    if (w.water > 150 && pl.ai > 1) navy(w, p, pl, A, L, { T, cmd, can, spend, build, place, fish, ships, tr, army, cnt, bl, un, all, nb, queued, home, nV, res, pick, V });

    // ---- Đánh ----
    war(w, p, pl, A, L, { T, cmd, army, priests, home, tr, ships, nV });
    return out;
  }

  const foes = (w, p) => w.pl.filter((q) => q.i && !q.dead && X.foe(w, p, q.i));
  function war(w, p, pl, A, L, K) {
    const F = foes(w, p); if (!F.length) return; const H = K.home;
    let t = A.tgt && F.find((q) => q.i === A.tgt);
    if (!t) { let bd = 1e9; F.forEach((q) => { const h = q.home || [0, 0], d = (h[0] - H[0]) * (h[0] - H[0]) + (h[1] - H[1]) * (h[1] - H[1]) + q.k.maxpop * 6; if (d < bd) { bd = d; t = q; } }); A.tgt = t.i; }
    const tm = pl.team, cH = P.compAt(w.P, H[1] * w.N + H[0], 0, tm);
    const spot = (x, y, cc) => { // mục tiêu gần (x, y) nhất, cùng vùng đất
      let best = null, bd = 1e12; const a = P.comp(w.P, 0, tm);
      w.B.forEach((b) => { if (b.p !== t.i || D.B[b.t].cls.indexOf('wall') >= 0 || b.t === 'dock') return; const q = P.nearest(w.P, b.x + 1, b.y + 1, 0, tm, cc, 4); if (q < 0) return; const d = (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) + (b.t === 'house' || b.t === 'farm' ? 250 : 0); if (d < bd) { bd = d; best = [b.x + 1, b.y + 1]; } });
      if (!best) w.U.forEach((u) => { if (u.p !== t.i || D.U[u.t].water || u.inn) return; if (a[X.tile(w, u.x, u.y)] !== cc) return; const ux = Math.floor(u.x / S), uy = Math.floor(u.y / S), d = (ux - x) * (ux - x) + (uy - y) * (uy - y); if (d < bd) { bd = d; best = [ux, uy]; } });
      return best;
    };
    const force = K.army.concat(K.priests), n = K.army.length;
    const tgt = spot(H[0], H[1], cH); A.sea = !tgt && w.water > 150 ? 1 : 0;
    if (A.sea) { invade(w, p, pl, A, L, K, t, spot); return; }
    if (!tgt) { A.tgt = 0; return; }
    if (A.mode === 'home') {
      const dx = tgt[0] - H[0], dy = tgt[1] - H[1], d = Math.max(1, Math.abs(dx) + Math.abs(dy)), rx = H[0] + Math.trunc(dx * 9 / d), ry = H[1] + Math.trunc(dy * 9 / d);
      if (n >= A.wave && K.T >= L.first) { A.mode = 'war'; A.n0 = n; A.t0 = K.T; K.cmd({ k: 'amove', ids: force.map((u) => u.i), x: tgt[0] * S + 512, y: tgt[1] * S + 512 }); return; }
      if (A.n % (L.every * 5) === 0) { const q = P.nearest(w.P, rx, ry, 0, tm, cH, 8); const f = force.filter((u) => u.o.k === 'idle' && Math.abs(Math.floor(u.x / S) - rx) + Math.abs(Math.floor(u.y / S) - ry) > 9); if (f.length && q >= 0) K.cmd({ k: 'move', ids: f.map((u) => u.i), x: (q % w.N) * S + 512, y: Math.floor(q / w.N) * S + 512 }); }
      return;
    }
    // đang đánh
    if (n < Math.max(2, Math.floor(A.n0 * 35 / 100)) && K.T - A.t0 > 40 && !(pl.pop > 40 && t.pop < 12)) { A.mode = 'home'; A.wave = Math.min(L.army - 4, Math.max(L.wave, A.wave + L.grow)); const f = force.map((u) => u.i); if (f.length) K.cmd({ k: 'move', ids: f, x: H[0] * S + 512, y: (H[1] + 4) * S + 512 }); return; }
    if (A.n % (L.every * 4) === 0) {
      const f = force.filter((u) => u.o.k === 'idle' && u.t !== 'priest'); if (f.length) {
        const near = f.filter((u) => Math.abs(Math.floor(u.x / S) - H[0]) + Math.abs(Math.floor(u.y / S) - H[1]) < 18), far = f.filter((u) => near.indexOf(u) < 0);
        if (far.length) { const u = far[0], q = spot(Math.floor(u.x / S), Math.floor(u.y / S), cH); if (q) K.cmd({ k: 'amove', ids: far.map((z) => z.i), x: q[0] * S + 512, y: q[1] * S + 512 }); }
        if (near.length >= Math.min(6, A.wave)) K.cmd({ k: 'amove', ids: near.map((z) => z.i), x: tgt[0] * S + 512, y: tgt[1] * S + 512 });
      }
      priestWork(w, p, K);
    }
  }
  function priestWork(w, p, K) {
    K.priests.forEach((u) => { if (u.o.k !== 'idle' && u.o.k !== 'move' && u.o.k !== 'heal' || u.fa < 1000) return; let best = null, bd = 144 * S * S; w.U.forEach((e) => { if (!X.foe(w, p, e.p) || D.U[e.t].cls.indexOf('mil') < 0 || e.t === 'priest' || e.inn || D.U[e.t].water) return; const d = (e.x - u.x) * (e.x - u.x) + (e.y - u.y) * (e.y - u.y); if (d < bd && X.sees(w, p, X.tile(w, e.x, e.y))) { bd = d; best = e; } }); if (best) K.cmd({ k: 'act', id: best.i, ids: [u.i] }); else if (u.o.k === 'idle' && K.army.length) { const a = K.army[0]; if (Math.abs(a.x - u.x) + Math.abs(a.y - u.y) > 8 * S) K.cmd({ k: 'move', ids: [u.i], x: a.x, y: a.y }); } });
  }

  // ---------- Thuyền ----------
  function navy(w, p, pl, A, L, K) {
    const N = w.N, F = foes(w, p); const sea = A.sea;
    if (!K.all('dock')) {
      if (K.nV >= 9 && (A.dk || 0) < K.T) { A.dk = K.T + 20; dockAt(w, p, pl, A, K); }
      return;
    }
    const docks = K.bl.dock; if (!docks) return; const d0 = docks[0];
    if (K.nV > 22 && K.all('dock') < 2 && (sea || pl.age > 2) && (A.dk || 0) < K.T && K.res.w > 250) { A.dk = K.T + 30; dockAt(w, p, pl, A, K); }
    const nf = (K.cnt.fish || 0) + K.queued('fish'), wantF = Math.min(L.tech > 1 ? 8 : 4, 2 + pl.age * 2);
    docks.forEach((d) => {
      if (d.q.length) return;
      const need = (t, n) => (K.cnt[t] || 0) + K.queued(t) < n && !X.whyUnit(w, p, t) && K.can(pl.st[t].cost);
      const go = (t) => { K.spend(pl.st[t].cost); K.cmd({ k: 'train', id: d.i, u: t, n: 1 }); };
      if (nf < wantF && !A.nofish && need('fish', wantF)) { go('fish'); return; }
      if (sea && pl.age >= 2 && need('trans', K.army.length > 8 ? 2 : 1)) { go('trans'); return; }
      const foeShips = F.some((q) => w.U.some((u) => u.p === q.i && D.U[u.t].water && D.U[u.t].cls.indexOf('mil') >= 0));
      const max = sea ? 4 + pl.age * 3 : foeShips ? 6 : 2; if (pl.age >= 4 && sea && need('cship', 4)) { go('cship'); return; } if (pl.age >= 3 && sea && need('fire', 2)) { go('fire'); return; } if (pl.age >= 2 && L.tech > 0 && need('war', max)) go('war');
    });
    K.fish.filter((u) => u.o.k === 'idle').slice(0, 3).forEach((u) => { const e = X.findRes(w, u, ['dfish', 'sfish'], d0.x + 1, d0.y + 1, 40); if (e) K.cmd({ k: 'act', id: e.i, ids: [u.i] }); else A.nofish = 1; });
    // tàu chiến: giữ bến, đủ đông thì đi phá bến và thuyền địch
    if (A.n % (L.every * 4) === 0 && K.ships.length) {
      const id = K.ships.filter((u) => u.o.k === 'idle').map((u) => u.i); if (id.length && (K.ships.length >= 3 + pl.age || A.fleet)) { A.fleet = K.ships.length > 2 ? 1 : 0; const u = w.E[id[0]], c = P.compAt(w.P, X.tile(w, u.x, u.y), 1, pl.team); let best = null, bd = 1e12;
        w.B.forEach((b) => { if (!X.foe(w, p, b.p)) return; const q = P.nearest(w.P, b.x + 1, b.y + 1, 1, pl.team, c, 7); if (q < 0) return; const x = b.x - Math.floor(u.x / S), y = b.y - Math.floor(u.y / S), d = x * x + y * y - (b.t === 'dock' ? 900 : 0); if (d < bd) { bd = d; best = [q % N, Math.floor(q / N)]; } });
        w.U.forEach((e) => { if (!X.foe(w, p, e.p) || !D.U[e.t].water) return; const x = Math.floor((e.x - u.x) / S), y = Math.floor((e.y - u.y) / S), d = x * x + y * y - 400; if (d < bd) { bd = d; best = [Math.floor(e.x / S), Math.floor(e.y / S)]; } });
        if (best) K.cmd({ k: 'amove', ids: id, x: best[0] * S + 512, y: best[1] * S + 512 }); }
    }
  }
  function dockAt(w, p, pl, A, K) {
    const N = w.N, H = K.home; if (X.whyBuild(w, p, 'dock') || !K.can(pl.st.dock.cost)) return; const cH = P.compAt(w.P, H[1] * N + H[0], 0, pl.team), a = P.comp(w.P, 0, pl.team), wa = P.comp(w.P, 1, pl.team), size = {}; for (let i = 0; i < wa.length; i++) size[wa[i]] = (size[wa[i]] || 0) + 1;
    for (let r = 5; r < 34; r++) for (let k = 0; k < 8 * r; k++) {
      const s = Math.floor(k / (2 * r)), t = k % (2 * r) - r, x = H[0] + (s === 0 ? t : s === 1 ? r : s === 2 ? -t : -r), y = H[1] + (s === 0 ? -r : s === 1 ? t : s === 2 ? r : -t);
      if (x < 2 || y < 2 || x > N - 5 || y > N - 5 || w.terr[y * N + x] < 5 || size[wa[y * N + x]] < 120 || !X.canPlace(w, p, 'dock', x, y)) continue;
      let ok = false; for (let j = -1; j <= 3 && !ok; j++) for (let i = -1; i <= 3; i++) if (a[(y + j) * N + x + i] === cH) { ok = true; break; } if (!ok) continue;
      const us = K.pick(x, y, 2); if (!us.length) return; K.spend(pl.st.dock.cost); K.cmd({ k: 'build', b: 'dock', x: x, y: y, ids: us.map((u) => u.i), bk: 1 }); us.forEach((u) => K.V.splice(K.V.indexOf(u), 1)); return;
    }
    A.dk = K.T + 300;
  }
  // Đổ bộ: tập trung quân ở bờ cạnh thuyền chở, chở sang đảo địch.
  function invade(w, p, pl, A, L, K, t, spot) {
    const N = w.N, tm = pl.team, cH = P.compAt(w.P, K.home[1] * N + K.home[0], 0, tm), a = P.comp(w.P, 0, tm);
    const homeA = K.army.filter((u) => a[X.tile(w, u.x, u.y)] === cH), away = K.army.filter((u) => a[X.tile(w, u.x, u.y)] !== cH);
    if (A.n % (L.every * 3) === 0 && away.length) { const f = away.filter((u) => u.o.k === 'idle'); if (f.length) { const u = f[0], q = spot(Math.floor(u.x / S), Math.floor(u.y / S), a[X.tile(w, u.x, u.y)]); if (q) K.cmd({ k: 'amove', ids: f.map((z) => z.i), x: q[0] * S + 512, y: q[1] * S + 512 }); } }
    if (!K.tr.length) return;
    K.tr.forEach((s) => {
      if (s.o.k === 'unload') return;
      const full = s.load.length, sx = Math.floor(s.x / S), sy = Math.floor(s.y / S), cw = P.compAt(w.P, X.tile(w, s.x, s.y), 1, tm);
      if (full >= Math.min(10, A.wave) || (full >= 4 && !homeA.some((u) => u.o.k === 'board' || u.o.k === 'idle') && A.n % 20 === 0)) { // tìm bờ đổ quân gần nhà địch
        const h = t.home; let best = null, bd = 1e9;
        for (let r = 3; r < 40 && !best; r += 1) for (let k = 0; k < 24; k++) { const x = h[0] + Math.trunc(M.cosT(k * 4 / 3 | 0) * r / 1000), y = h[1] + Math.trunc(M.sinT(k * 4 / 3 | 0) * r / 1000); if (x < 2 || y < 2 || x > N - 3 || y > N - 3) continue; const wa = P.comp(w.P, 1, tm); if (wa[y * N + x] !== cw) continue; let land = false; for (let j = -2; j <= 2 && !land; j++) for (let i = -2; i <= 2; i++) { const q = (y + j) * N + x + i; if (a[q] && a[q] === P.compAt(w.P, h[1] * N + h[0], 0, tm)) { land = true; break; } } if (land) { const d = (x - sx) * (x - sx) + (y - sy) * (y - sy) + M.rnd(w, 60); if (d < bd) { bd = d; best = [x, y]; } } }
        if (best) { K.cmd({ k: 'unload', ids: [s.i], x: best[0] * S + 512, y: best[1] * S + 512 }); s.lz = 1; return; }
      }
      if (s.o.k !== 'idle') return; const d = w.B.find((b) => b.p === p && b.t === 'dock' && b.ok); if (!d) return;
      if (full < 10 && homeA.length >= Math.min(6, L.wave) && K.T >= L.first) {
        // chỗ nước sát bờ gần bến
        const wa = P.comp(w.P, 1, tm); let q = null, bd = 1e9; for (let j = -7; j < 10; j++) for (let i = -7; i < 10; i++) { const x = d.x + i, y = d.y + j; if (x < 1 || y < 1 || x > N - 2 || y > N - 2 || wa[y * N + x] !== cw) continue; if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some((v) => a[(y + v[1]) * N + x + v[0]] === cH)) continue; const e = (x - sx) * (x - sx) + (y - sy) * (y - sy); if (e < bd) { bd = e; q = [x, y]; } }
        if (q && bd > 4) { K.cmd({ k: 'move', ids: [s.i], x: q[0] * S + 512, y: q[1] * S + 512 }); return; }
        const f = homeA.filter((u) => u.o.k !== 'board').slice(0, 10 - full); if (f.length && A.n % (L.every * 3) === 0) K.cmd({ k: 'act', id: s.i, ids: f.map((u) => u.i) });
      } else if (full === 0 && Math.abs(sx - d.x) + Math.abs(sy - d.y) > 14) K.cmd({ k: 'move', ids: [s.i], x: d.x * S + 512, y: d.y * S + 512 });
    });
  }
  const api = { think, LV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.ai = api;
})(typeof self !== 'undefined' ? self : globalThis);
