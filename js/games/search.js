// Máy đánh cho Cờ vua và Cờ tướng: tìm nước theo chiều sâu tăng dần (alpha-beta, bảng ghi nhớ, thử bỏ lượt, giảm chiều sâu nước cuối danh sách, tìm yên).
// Dùng chung cho mọi thế cờ có: gen, make, unmake, makeNull, inCheck, evaluate, moveScore, gain, badCap, drawn, heavy, key, h1, h2. Thuần, chạy trong Web Worker.
globalThis.VST = globalThis.VST || {};
(function () {
  const MATE = 30000, INF = 32000, MAXP = 64;
  const RED = []; // số tầng bớt cho nước thứ n ở chiều sâu d
  for (let d = 0; d < 64; d++) { RED[d] = new Uint8Array(128); for (let n = 1; n < 128; n++) RED[d][n] = d < 3 ? 0 : Math.max(0, Math.floor(0.3 + Math.log(d) * Math.log(n) / 2.1)); }

  function Search(bits) {
    const SZ = 1 << (bits || 19), MASK = SZ - 1;
    const tk = new Int32Array(SZ), tm = new Int32Array(SZ), ts = new Int16Array(SZ), td = new Int8Array(SZ), tf = new Uint8Array(SZ);
    const ML = [], MS = [];
    for (let i = 0; i <= MAXP + 40; i++) { ML.push(new Int32Array(280)); MS.push(new Int32Array(280)); }
    let hist, k1, k2, p, nodes, stop, tEnd, maxNodes;
    const now = typeof performance !== 'undefined' ? () => performance.now() : Date.now;

    function next(L, S, i, n) { // đưa nước điểm cao nhất còn lại lên vị trí i
      let b = i;
      for (let j = i + 1; j < n; j++) if (S[j] > S[b]) b = j;
      if (b !== i) { const m = L[b], s = S[b]; L[b] = L[i]; S[b] = S[i]; L[i] = m; S[i] = s; }
      return L[i];
    }
    const drawVal = (v, ply) => (v >= 20000 ? MATE - 100 - ply : v <= -20000 ? ply - MATE + 100 : 0);

    function quiet(al, be, ply) {
      if ((++nodes & 1023) === 0 && (now() > tEnd || nodes > maxNodes)) stop = true;
      if (stop) return 0;
      const ev = p.evaluate();
      if (ev >= be || ply >= MAXP + 30) return ev;
      if (ev > al) al = ev;
      let best = ev;
      const L = ML[ply], S = MS[ply], n = p.gen(L, true);
      for (let i = 0; i < n; i++) S[i] = p.moveScore(L[i]);
      for (let i = 0; i < n; i++) {
        const m = next(L, S, i, n);
        if (ev + p.gain(m) + 180 < al || p.badCap(m)) continue;
        if (!p.make(m)) continue;
        const v = -quiet(-be, -al, ply + 1);
        p.unmake();
        if (stop) return 0;
        if (v > best) { best = v; if (v > al) { al = v; if (v >= be) break; } }
      }
      return best;
    }

    function find(d, al, be, ply, nul) {
      const x = p.drawn();
      if (x !== null) return drawVal(x, ply);
      const chk = p.inCheck();
      if (chk) d++;
      if (d <= 0) return quiet(al, be, ply);
      if ((++nodes & 1023) === 0 && (now() > tEnd || nodes > maxNodes)) stop = true;
      if (stop) return 0;
      if (ply >= MAXP) return p.evaluate();
      const pv = be - al > 1, h = p.h1 & MASK;
      let tt = 0;
      if (tk[h] === p.h2 && tf[h]) {
        tt = tm[h];
        if (!pv && td[h] >= d) {
          let v = ts[h];
          if (v > MATE - 500) v -= ply; else if (v < 500 - MATE) v += ply;
          const f = tf[h];
          if (f === 1 || f === 2 && v >= be || f === 3 && v <= al) return v;
        }
      }
      const ev = chk ? -INF : p.evaluate();
      if (!pv && !chk && be < MATE - 500 && be > 500 - MATE) {
        if (d <= 4 && ev - 85 * d >= be) return ev; // đang hơn quá nhiều
        if (nul && d >= 3 && ev >= be && p.heavy()) {
          p.makeNull();
          const v = -find(d - 3 - (d >> 2), -be, 1 - be, ply + 1, false);
          p.unmake();
          if (stop) return 0;
          if (v >= be) return v > MATE - 500 ? be : v;
        }
        if (d <= 2 && ev + 260 * d < al) { const v = quiet(al, be, ply); if (v <= al) return v; }
      }
      const L = ML[ply], S = MS[ply], n = p.gen(L, false), a1 = k1[ply], a2 = k2[ply];
      for (let i = 0; i < n; i++) {
        const m = L[i];
        if (m === tt) { S[i] = 1e9; continue; }
        const c = p.moveScore(m);
        S[i] = c > 0 ? (p.badCap(m) ? c - 3e7 : c + 5e7) : m === a1 ? 4e7 : m === a2 ? 3.9e7 : hist[p.side * p.keys + p.key(m)];
      }
      let best = -INF, bm = 0, cnt = 0, a0 = al;
      for (let i = 0; i < n; i++) {
        const m = next(L, S, i, n), q = p.moveScore(m) <= 0, hk = p.side * p.keys + p.key(m);
        if (q && !pv && !chk && d <= 3 && cnt > 3 + d * d * 3 && best > 500 - MATE) continue; // nước yên xếp cuối ở tầng thấp
        if (!p.make(m)) continue;
        cnt++;
        let v;
        const gc = p.inCheck();
        if (q && !gc && !chk && d <= 3 && ev + 110 * d + 60 <= al && best > 500 - MATE && cnt > 1) { p.unmake(); continue; }
        if (cnt === 1) v = -find(d - 1, -be, -al, ply + 1, true);
        else {
          let r = q && !chk && !gc && cnt > 3 ? RED[d > 63 ? 63 : d][cnt > 127 ? 127 : cnt] : 0;
          if (pv && r) r--;
          v = -find(d - 1 - r, -al - 1, -al, ply + 1, true);
          if (v > al && r) v = -find(d - 1, -al - 1, -al, ply + 1, true);
          if (v > al && v < be) v = -find(d - 1, -be, -al, ply + 1, true);
        }
        p.unmake();
        if (stop) return 0;
        if (v > best) {
          best = v; bm = m;
          if (v > al) {
            al = v;
            if (v >= be) {
              if (q) {
                if (k1[ply] !== m) { k2[ply] = k1[ply]; k1[ply] = m; }
                hist[hk] += d * d;
                if (hist[hk] > 3e7) for (let j = 0; j < hist.length; j++) hist[j] >>= 1;
              }
              break;
            }
          }
        }
      }
      if (!cnt) return chk || p.noMove ? ply - MATE : 0;
      if (best === -INF) return al;
      let sv = best;
      if (sv > MATE - 500) sv += ply; else if (sv < 500 - MATE) sv -= ply;
      if (tk[h] !== p.h2 || d >= td[h] - 2 || best < be && best > a0) { tk[h] = p.h2; tm[h] = bm || tt; ts[h] = sv; td[h] = d > 120 ? 120 : d; tf[h] = best >= be ? 2 : best > a0 ? 1 : 3; }
      return best;
    }

    // o: { time (ms), depth, nodes, noise (điểm cộng ngẫu nhiên cho mỗi nước gốc), rng } → { m, v, depth, nodes, list }
    function think(pos, o) {
      p = pos; nodes = 0; stop = false; tEnd = now() + (o.time || 1000); maxNodes = o.nodes || Infinity;
      hist = new Int32Array(2 * p.keys); k1 = new Int32Array(MAXP + 2); k2 = new Int32Array(MAXP + 2);
      tf.fill(0);
      const rng = o.rng || Math.random, root = pos.legalMoves().map((m) => ({ m: m, v: -INF, s: pos.moveScore(m) })).sort((a, b) => b.s - a.s);
      if (!root.length) return { m: 0, v: 0, depth: 0, nodes: 0, list: [] };
      if (root.length === 1 && !o.noise) return { m: root[0].m, v: 0, depth: 0, nodes: 0, list: root };
      if (o.noise) {
        // Mức thấp: chấm đủ mọi nước ở chiều sâu nhỏ rồi cộng nhiễu, nên có lúc chọn nước kém.
        const d = o.depth || 1;
        for (let k = 1; k <= d; k++) for (const r of root) { p.make(r.m); const v = -find(k - 1, -INF, INF, 1, true); p.unmake(); if (stop) break; r.v = v; }
        const deck = root.map((r) => ({ m: r.m, v: r.v + (Math.abs(r.v) > MATE - 500 ? 0 : (rng() + rng() - 1) * o.noise) })).sort((a, b) => b.v - a.v);
        return { m: deck[0].m, v: root.find((r) => r.m === deck[0].m).v, depth: d, nodes: nodes, list: deck };
      }
      let best = root[0].m, val = 0, dep = 0;
      const t0 = now();
      for (let d = 1; d <= (o.depth || 40); d++) {
        let lo = d > 4 ? val - 35 : -INF, hi = d > 4 ? val + 35 : INF, bv = -INF, bm = 0;
        for (;;) {
          let al = lo; bv = -INF; bm = 0;
          for (let i = 0; i < root.length; i++) {
            const m = root[i].m;
            p.make(m);
            let v;
            if (i === 0) v = -find(d - 1, -hi, -al, 1, true);
            else { v = -find(d - 1, -al - 1, -al, 1, true); if (v > al && !stop) v = -find(d - 1, -hi, -al, 1, true); }
            p.unmake();
            if (stop) break;
            if (v > bv) { bv = v; bm = m; root[i].v = v; if (v > al) { al = v; if (i) { const x = root.splice(i, 1)[0]; root.unshift(x); } if (v >= hi) break; } }
          }
          if (stop) { if (bm && bv > lo && bv > -INF) { best = root[0].m; val = bv; } break; }
          if (bv <= lo && lo > -INF) lo = bv < val - 250 ? -INF : lo - 120; else if (bv >= hi && hi < INF) hi = bv > val + 250 ? INF : hi + 120; else break;
        }
        if (stop) break;
        best = bm; val = bv; dep = d;
        if (Math.abs(val) > MATE - 500 && d > MATE - Math.abs(val)) break;
        if (now() - t0 > (o.time || 1000) * 0.55) break; // không kịp xong tầng sau
      }
      return { m: best, v: val, depth: dep, nodes: nodes, list: root };
    }
    return { think: think };
  }
  globalThis.VST.gameSearch = { Search, MATE };
})();
