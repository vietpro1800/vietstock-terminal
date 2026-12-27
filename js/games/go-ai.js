// Máy đánh Cờ vây: tìm kiếm cây Monte Carlo (đánh thử nhiều nghìn ván tới hết bàn, cộng thống kê "nước đi sớm muộn" RAVE và điểm khởi đầu theo hình cờ, đọc chinh).
// Thuần, chạy trong Web Worker; nhiều worker cùng nghĩ một thế rồi cộng số lượt thử lại (merge). Cần js/games/go.js.
globalThis.VST = globalThis.VST || {};
(function () {
  const go = globalThis.VST.go, Board = go.Board, PASS = go.PASS;
  const now = typeof performance !== 'undefined' ? () => performance.now() : Date.now;

  // Chuỗi r của bên a đang còn một khí và tới lượt a: có bị bắt chết theo thế chinh không?
  let budget = 0;
  const pool = [];
  const grab = (o) => (pool.pop() || new Board(o.N)).copy(o);
  function doomed(bd, p, a, deep) {
    if (--budget < 0 || deep > 60) return false;
    const r = bd.ch[p];
    // bắt ngược quân đang vây?
    let s = r;
    do {
      for (let i = 0; i < 4; i++) { const q = s + bd.d4[i]; if (bd.b[q] === 3 - a && bd.atari(bd.ch[q]) && bd.legal(bd.lib1(bd.ch[q]), a)) { const t = grab(bd); t.play(bd.lib1(bd.ch[q]), a); const L = t.libs(t.ch[p], 3).length, live = L > 2 || L === 2 && !hunted(t, p, a, deep + 1); pool.push(t); if (live) return false; } }
      s = bd.nx[s];
    } while (s !== r);
    const e = bd.lib1(r);
    if (!bd.legal(e, a)) return true;
    const t = grab(bd); t.play(e, a);
    const n = t.libs(t.ch[p], 3).length;
    const res = n < 2 ? true : n > 2 ? false : hunted(t, p, a, deep + 1);
    pool.push(t);
    return res;
  }
  // Chuỗi của a còn đúng hai khí, tới lượt địch: địch có nước bắt chết theo thế chinh không? Trả nước đó hoặc 0.
  function hunted(bd, p, a, deep) {
    const L = bd.libs(bd.ch[p], 3);
    if (L.length !== 2) return 0;
    for (let i = 0; i < 2; i++) {
      if (!bd.legal(L[i], 3 - a)) continue;
      const t = grab(bd); t.play(L[i], 3 - a);
      const r = t.ch[L[i]], ok = t.b[p] === a && t.atari(t.ch[p]) && !(t.atari(r) && t.sz[r] > 2) && doomed(t, p, a, deep + 1);
      pool.push(t);
      if (ok) return L[i];
    }
    return 0;
  }

  // pos: V.go.Pos; o: { sims, time, seed } → { list: [{ m, v, w }], sims, own }
  function search(pos, o) {
    const N = pos.N, A = pos.bd.A, W = N + 2, root = pos.bd, me = pos.side + 1, komi = pos.komi;
    if (pool.length && pool[0].N !== N) pool.length = 0;
    go.setSeed(o.seed || Math.floor(Math.random() * 2147483647) + 1);
    const CAP = N > 13 ? 900000 : 600000, EXP = N > 9 ? 6 : 3;
    const mv = new Int16Array(CAP), kid = new Int32Array(CAP), kn = new Int16Array(CAP);
    const vs = new Float32Array(CAP), ws = new Float32Array(CAP), rv = new Float32Array(CAP), rw = new Float32Array(CAP), pv = new Float32Array(CAP), pw = new Float32Array(CAP);
    let used = 1;
    const bad = new Set();
    const own = new Int32Array(A), bd = new Board(N), log = new Uint8Array(A), dist = new Uint8Array(A), extra = new Float32Array(A), wins = new Float32Array(A);
    const line = (p) => { const y = p / W | 0, x = p % W; return Math.min(x, y, N + 1 - x, N + 1 - y); };
    // Khoảng cách tới nước vừa đi, đi xuyên qua cùng một chuỗi không tốn bước.
    function spread(b, from) {
      dist.fill(0);
      if (from <= 0) return;
      let cur = [from], d = 1;
      dist[from] = 1;
      while (cur.length && d < 5) {
        const nxt = [];
        for (let i = 0; i < cur.length; i++) { // cùng chuỗi
          const p = cur[i];
          if (b.b[p] === 1 || b.b[p] === 2) { let s = b.nx[p]; while (s !== p) { if (!dist[s]) { dist[s] = d; cur.push(s); } s = b.nx[s]; } }
        }
        d++;
        for (const p of cur) for (let i = 0; i < 4; i++) { const q = p + b.d4[i]; if (b.b[q] !== 3 && !dist[q]) { dist[q] = d; nxt.push(q); } }
        cur = nxt;
      }
    }
    function near(b, p, r) { const y = p / W | 0, x = p % W; for (let j = Math.max(1, y - r); j <= Math.min(N, y + r); j++) for (let i = Math.max(1, x - r); i <= Math.min(N, x + r); i++) if (b.b[j * W + i]) return true; return false; }
    function expand(n, b, c) {
      if (used + b.en + 1 > CAP) return false;
      spread(b, b.last);
      extra.fill(0); wins.fill(0);
      // Chuỗi còn một, hai khí ở gần: bắt, cứu, chinh.
      const seen = new Set(), all = n === 0;
      for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) {
        const p = y * W + x, k = b.b[p];
        if (k !== 1 && k !== 2) continue;
        const r = b.ch[p];
        if (seen.has(r) || !all && !dist[p]) continue;
        seen.add(r);
        if (b.atari(r)) {
          const e = b.lib1(r), big = b.sz[r] > 1;
          budget = 300;
          if (k !== c) { const f = !b.legal(e, k) || doomed(b, r, k, 0) ? 0.55 : 1; extra[e] += (big ? 34 : 18) * f; wins[e] += (big ? 34 : 18) * f; } else {
            if (!doomed(b, r, k, 0)) { extra[e] += big ? 28 : 16; wins[e] += big ? 28 : 16; let s = r; do { for (let i = 0; i < 4; i++) { const q = s + b.d4[i]; if (b.b[q] === 3 - c && b.atari(b.ch[q])) { const t = b.lib1(b.ch[q]); extra[t] += 26; wins[t] += 26; } } s = b.nx[s]; } while (s !== r); } else extra[e] += 24;
          }
        } else if (b.lc[r] < 9 && b.libs(r, 3).length === 2) {
          budget = 300;
          const h = hunted(b, r, k, 0);
          if (h) {
            const v = b.sz[r] > 1 ? 26 : 12;
            if (k !== c) { extra[h] += v; wins[h] += v; } else for (const l of b.libs(r, 2)) { extra[l] += v * 0.7; wins[l] += v * 0.7; }
          }
        }
      }
      const at = used;
      let cnt = 0;
      for (let i = 0; i < b.en; i++) {
        const p = b.em[i];
        if (!b.legal(p, c) || b.eye(p, c) || n === 0 && bad.has(p)) continue;
        let v = 10 + extra[p], w = 5 + wins[p];
        if (b.shape(p, c)) { v += 10; w += 10; }
        if (b.selfAtari(p, c)) { v += 14; }
        const d = dist[p];
        if (d === 2) { v += 24; w += 24 * 0.92; } else if (d === 3) { v += 20; w += 20 * 0.92; } else if (d === 4) { v += 8; w += 7.6; }
        const l = line(p);
        if (l < 5 && !near(b, p, N > 9 ? 3 : 2)) {
          if (l < 3) v += l === 1 ? 24 : 14; else { v += 12; w += 12; }
        } else if (l === 1 && !d) v += 6;
        if (N > 9 && b.en > N * N - N * 2) { // khai cuộc: chiếm góc trống
          const y = p / W | 0, x = p % W, cx = Math.min(x, N + 1 - x), cy = Math.min(y, N + 1 - y);
          if (cx < 6 && cy < 6 && cx + cy > 6 && cx > 2 && cy > 2 && cx + cy < 9 && !near(b, p, 4)) { v += 40; w += 40; }
        }
        const q = used + cnt;
        mv[q] = p; kid[q] = 0; kn[q] = 0; vs[q] = ws[q] = rv[q] = rw[q] = 0; pv[q] = v; pw[q] = w;
        cnt++;
      }
      if (!cnt) { mv[used] = PASS; kid[used] = 0; kn[used] = 0; vs[used] = ws[used] = rv[used] = rw[used] = 0; pv[used] = 10; pw[used] = 5; cnt = 1; }
      kid[n] = at; kn[n] = cnt; used += cnt;
      return true;
    }
    for (let i = 0; i < root.en; i++) if (pos.check(pos.mv(root.em[i])) !== true) bad.add(root.em[i]);
    expand(0, root, me);
    const path = new Int32Array(1024), t1 = now() + (o.time || 1e9), max = o.sims || 1e9;
    let sims = 0, margin = 0;
    while (sims < max && ((sims & 31) || now() < t1)) {
      sims++;
      bd.copy(root); log.fill(0);
      let n = 0, c = me, d = 0, pass = pos.passes;
      path[d++] = 0;
      while (kn[n] && d < 1000) {
        const a = kid[n], z = a + kn[n];
        let best = -1, bi = a;
        for (let i = a; i < z; i++) {
          const v = vs[i] + pv[i], e = (ws[i] + pw[i]) / v, r = rv[i];
          let x = e;
          if (r > 0) { const bt = r / (r + v + v * r / 3000); x = bt * (rw[i] / r) + (1 - bt) * e; }
          if (x > best) { best = x; bi = i; }
        }
        n = bi;
        const p = mv[n];
        if (p !== PASS && !bd.legal(p, c)) { vs[n] += 5; break; } // hiếm: cướp
        bd.play(p, c);
        if (p === PASS) { pass++; } else { pass = 0; if (!log[p]) log[p] = c; }
        path[d++] = n; c = 3 - c;
        if (pass > 1) break;
        if (!kn[n] && vs[n] >= EXP) expand(n, bd, c);
      }
      if (pass < 2) bd.run(c, log);
      const ar = bd.area(own) - komi;
      margin += ar;
      // Thắng tính 1, cộng chút xíu theo cách biệt để tàn cuộc vẫn đi nước có lợi.
      const bw = (ar > 0 ? 1 : 0) * 0.97 + 0.015 + Math.max(-0.015, Math.min(0.015, ar / (N * N) * 0.03));
      let k = me; // bên đi ở nút path[i]
      for (let i = 0; i < d; i++) {
        const q = path[i], res = k === 1 ? bw : 1 - bw;
        if (i) { vs[q]++; ws[q] += 1 - res; } else vs[0]++; // nước vào nút q do bên kia của k đi
        const a = kid[q], z = a + kn[q];
        for (let j = a; j < z; j++) { const p = mv[j]; if (p !== PASS && log[p] === k) { rv[j]++; rw[j] += res; } }
        k = 3 - k;
      }
    }
    const list = [];
    for (let i = kid[0]; i < kid[0] + kn[0]; i++) list.push({ m: pos.mv(mv[i]), v: vs[i], w: ws[i] });
    list.sort((a, b) => b.v - a.v);
    return { list: list.slice(0, 40), sims: sims, own: Array.from(own), margin: margin };
  }
  function merge(all) {
    if (all.length === 1) return all[0];
    const by = new Map(), own = all[0].own.map((_, i) => all.reduce((s, r) => s + r.own[i], 0));
    all.forEach((r) => r.list.forEach((x) => { const y = by.get(x.m) || { m: x.m, v: 0, w: 0 }; y.v += x.v; y.w += x.w; by.set(x.m, y); }));
    return { list: Array.from(by.values()).sort((a, b) => b.v - a.v), sims: all.reduce((s, r) => s + r.sims, 0), own: own, margin: all.reduce((s, r) => s + r.margin, 0) };
  }
  // Chọn nước cuối cùng: đi, bỏ lượt, hoặc xin thua. o: { noise (0–1: hay chọn nước kém), rng, resign }
  function choose(pos, r, o) {
    o = o || {};
    const N = pos.N, me = pos.side + 1, sg = me === 1 ? 1 : -1, pass = N * N, top = r.list[0];
    if (!top || top.m === pass) return { m: pass, wr: 0.5 };
    const wr = top.v ? top.w / top.v : 0.5;
    // Bàn đã phân định: mọi ô trống còn đi được đều chắc chắn thuộc một bên, và không còn quân nào tranh chấp.
    const settled = (m) => Math.abs(r.own[pos.at(m)]) / r.sims > 0.88;
    let open = 0;
    if (pos.n > N * 2) for (let m = 0; m < N * N; m++) if (!settled(m)) open++;
    if (pos.n > N * 2 && !open) return { m: pass, wr: wr };
    if (pos.passes && r.margin / r.sims * sg > 2 && wr > 0.8) return { m: pass, wr: wr }; // đối phương bỏ lượt và mình đang hơn
    if (o.resign && wr < 0.05 && pos.n > N * N * 0.35 && top.v > 200) return { m: pass, wr: wr, resign: true };
    let pick = top;
    if (o.noise) {
      const rng = o.rng || Math.random, L = r.list.filter((x) => x.v >= Math.max(2, top.v * (1 - o.noise)));
      pick = L[Math.floor(rng() * rng() * L.length)] || top;
    }
    // Đi vào đất đã chắc của mình là phí nước: chọn nước khác còn tranh chấp nếu có.
    if (r.own[pos.at(pick.m)] * sg / r.sims > 0.93) pick = r.list.find((x) => x.m !== pass && x.v > 5 && r.own[pos.at(x.m)] * sg / r.sims <= 0.93) || pick;
    return { m: pick.m, wr: wr };
  }
  globalThis.VST.goAI = { search, merge, choose, doomed: (bd, p, a) => { budget = 2000; return doomed(bd, p, a, 0); }, hunted: (bd, p, a) => { budget = 2000; return hunted(bd, p, a, 0); } };
})();
