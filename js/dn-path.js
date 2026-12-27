/* Đế Chế Việt (tên cũ Dựng Nước) — tìm đường trên lưới ô. A* cho từng quân, một lượt loang từ đích cho cả nhóm, vùng liên thông để biết đi tới được không.
   Mọi phép tính là số nguyên, thứ tự duyệt cố định → máy nào cũng ra cùng một đường. */
(function (root) {
  'use strict';
  const LAND = 1, WATER = 2, OBJ = 4, GATE = 8; // cờ ô: không đi bộ được, không chèo thuyền được, có vật chắn, cổng thành

  function make(N) {
    const n = N * N;
    const P = {
      N: N, flag: new Uint8Array(n), gate: new Int8Array(n), ver: 1,
      g: new Int32Array(n), stamp: new Int32Array(n), par: new Int32Array(n), done: new Int32Array(n), id: 0,
      heap: new Int32Array(n * 4 + 16), hk: new Int32Array(n * 4 + 16), hs: new Int32Array(n * 4 + 16), hn: 0, seq: 0, comps: {}, work: 0,
    };
    return P;
  }
  function blocked(P, i, dom, team) {
    const f = P.flag[i];
    if (f & (dom ? WATER : LAND)) return true;
    if (f & OBJ) return true;
    return !!(f & GATE) && P.gate[i] !== team;
  }
  // Hàng đợi ưu tiên: khóa rồi tới thứ tự vào (để hòa thì luôn chọn giống nhau).
  function push(P, i, k) {
    const H = P.heap, K = P.hk, Q = P.hs; let c = P.hn++; const s = P.seq++;
    while (c > 0) { const p = (c - 1) >> 1; if (K[p] < k || (K[p] === k && Q[p] < s)) break; H[c] = H[p]; K[c] = K[p]; Q[c] = Q[p]; c = p; }
    H[c] = i; K[c] = k; Q[c] = s;
  }
  function pop(P) {
    const H = P.heap, K = P.hk, Q = P.hs, top = H[0], n = --P.hn;
    if (n > 0) {
      const i = H[n], k = K[n], s = Q[n]; let c = 0;
      for (;;) {
        let l = 2 * c + 1; if (l >= n) break;
        if (l + 1 < n && (K[l + 1] < K[l] || (K[l + 1] === K[l] && Q[l + 1] < Q[l]))) l++;
        if (K[l] > k || (K[l] === k && Q[l] > s)) break;
        H[c] = H[l]; K[c] = K[l]; Q[c] = Q[l]; c = l;
      }
      H[c] = i; K[c] = k; Q[c] = s;
    }
    return top;
  }
  // Vùng liên thông theo (đường bộ / nước, đội) — tính lại khi bản đồ đổi.
  function comp(P, dom, team) {
    const key = dom * 16 + team; let c = P.comps[key];
    if (c && c.ver === P.ver) return c.a;
    if (!c) c = P.comps[key] = { ver: 0, a: new Int32Array(P.N * P.N), q: new Int32Array(P.N * P.N) };
    const N = P.N, a = c.a, q = c.q, n = N * N; a.fill(0); let id = 0;
    for (let s = 0; s < n; s++) {
      if (a[s] || blocked(P, s, dom, team)) continue;
      id++; let h = 0, t = 0; q[t++] = s; a[s] = id;
      while (h < t) {
        const i = q[h++], x = i % N;
        if (x > 0 && !a[i - 1] && !blocked(P, i - 1, dom, team)) { a[i - 1] = id; q[t++] = i - 1; }
        if (x < N - 1 && !a[i + 1] && !blocked(P, i + 1, dom, team)) { a[i + 1] = id; q[t++] = i + 1; }
        if (i >= N && !a[i - N] && !blocked(P, i - N, dom, team)) { a[i - N] = id; q[t++] = i - N; }
        if (i < n - N && !a[i + N] && !blocked(P, i + N, dom, team)) { a[i + N] = id; q[t++] = i + N; }
      }
    }
    c.ver = P.ver; return a;
  }
  // Vùng của ô i; ô đang bị chắn (quân kẹt trong nhà vừa xây) thì lấy ô trống sát bên.
  function compAt(P, i, dom, team) {
    const a = comp(P, dom, team); if (a[i]) return a[i];
    const N = P.N, x = i % N, y = (i - x) / N;
    for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= N || v >= N) continue;
      if (a[v * N + u]) return a[v * N + u];
    }
    return 0;
  }
  // Ô trống gần (x, y) nhất thuộc vùng c (c = 0: vùng nào cũng được). -1 nếu không có.
  function nearest(P, x, y, dom, team, c, max) {
    const a = comp(P, dom, team), N = P.N, R = max || N;
    for (let r = 0; r <= R; r++) {
      let best = -1, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) {
        const v = y + dy; if (v < 0 || v >= N) continue;
        const st = Math.abs(dy) === r ? 1 : (r ? 2 * r : 1);
        for (let dx = -r; dx <= r; dx += st) {
          const u = x + dx; if (u < 0 || u >= N) continue;
          const k = a[v * N + u]; if (!k || (c && k !== c)) continue;
          const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = v * N + u; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];

  /* Đường từ ô s tới hình chữ nhật [x0..x1]×[y0..y1]; adj = 1: tới ô kề hình (nhà, cây), 0: tới ô trong hình.
     Trả mảng ô (đã kéo thẳng), rỗng nếu đứng tại chỗ là tới, null nếu không có lối (đã tự nhắm chỗ gần nhất tới được). */
  function find(P, s, x0, y0, x1, y1, adj, dom, team) {
    const N = P.N, cs = compAt(P, s, dom, team), a = comp(P, dom, team);
    if (!cs) return null;
    let ok = false;
    const X0 = Math.max(0, x0 - adj), Y0 = Math.max(0, y0 - adj), X1 = Math.min(N - 1, x1 + adj), Y1 = Math.min(N - 1, y1 + adj);
    for (let y = Y0; y <= Y1 && !ok; y++) for (let x = X0; x <= X1; x++) if (a[y * N + x] === cs) { ok = true; break; }
    let gx0 = X0, gy0 = Y0, gx1 = X1, gy1 = Y1;
    if (!ok) {
      const t = nearest(P, (x0 + x1) >> 1, (y0 + y1) >> 1, dom, team, cs); if (t < 0) return null;
      gx0 = gx1 = t % N; gy0 = gy1 = (t - gx0) / N;
    }
    const id = ++P.id, G = P.g, st = P.stamp, par = P.par, done = P.done;
    const H = (i) => { const x = i % N, y = (i - x) / N; const dx = x < gx0 ? gx0 - x : x > gx1 ? x - gx1 : 0, dy = y < gy0 ? gy0 - y : y > gy1 ? y - gy1 : 0; return dx > dy ? 10 * dx + 4 * dy : 10 * dy + 4 * dx; };
    P.hn = 0; P.seq = 0; G[s] = 0; st[s] = id; par[s] = -1; push(P, s, H(s));
    let end = -1;
    while (P.hn) {
      const i = pop(P); if (done[i] === id) continue; done[i] = id; P.work++;
      const x = i % N, y = (i - x) / N;
      if (x >= gx0 && x <= gx1 && y >= gy0 && y <= gy1 && !blocked(P, i, dom, team)) { end = i; break; }
      const inB = blocked(P, i, dom, team); // kẹt trong vật chắn: cho bước ra
      for (let k = 0; k < 8; k++) {
        const u = x + DX[k], v = y + DY[k]; if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const j = v * N + u; if (done[j] === id) continue;
        if (blocked(P, j, dom, team) && !(inB && G[i] < 60)) continue;
        if (k > 3 && !inB && (blocked(P, y * N + u, dom, team) || blocked(P, v * N + x, dom, team))) continue;
        const c = G[i] + (k > 3 ? 14 : 10) + (inB ? 5 : 0);
        if (st[j] !== id || c < G[j]) { st[j] = id; G[j] = c; par[j] = i; push(P, j, c + H(j)); }
      }
    }
    if (end < 0) return null;
    const path = []; for (let i = end; i !== s && i >= 0; i = par[i]) path.push(i);
    path.reverse();
    return pull(P, s, path, dom, team);
  }
  // Kẻ thẳng giữa 2 ô có vướng gì không (xét mọi ô đường thẳng chạm vào).
  function los(P, a, b, dom, team) {
    const N = P.N, ax = a % N, ay = (a - ax) / N, bx = b % N, by = (b - bx) / N;
    let dx = Math.abs(bx - ax), dy = Math.abs(by - ay), x = ax, y = ay, n = 1 + dx + dy; const sx = bx > ax ? 1 : -1, sy = by > ay ? 1 : -1; let e = dx - dy; dx *= 2; dy *= 2;
    for (; n > 0; n--) {
      if (blocked(P, y * N + x, dom, team)) return false;
      if (e > 0) { x += sx; e -= dy; } else if (e < 0) { y += sy; e += dx; } else {
        if (n > 1 && (blocked(P, y * N + x + sx, dom, team) || blocked(P, (y + sy) * N + x, dom, team))) return false;
        x += sx; y += sy; e += dx - dy; n--;
      }
    }
    return true;
  }
  function pull(P, s, path, dom, team) {
    const out = []; let a = s, i = 0;
    while (i < path.length) {
      let k = i; const m = Math.min(path.length - 1, i + 14);
      for (let j = m; j > i; j -= (j - i > 4 ? 3 : 1)) if (los(P, a, path[j], dom, team)) { k = j; break; }
      out.push(path[k]); a = path[k]; i = k + 1;
    }
    return out;
  }
  /* Một lượt loang từ ô đích t cho nhiều ô xuất phát; trả { ô: đường } . */
  function group(P, starts, t, dom, team) {
    const N = P.N, id = ++P.id, G = P.g, st = P.stamp, par = P.par, done = P.done, need = {}; let left = 0;
    const cs = comp(P, dom, team)[t], out = {};
    starts.forEach((s) => { if (!need[s] && comp(P, dom, team)[s] === cs) { need[s] = 1; left++; } });
    P.hn = 0; P.seq = 0; G[t] = 0; st[t] = id; par[t] = -1; push(P, t, 0);
    while (P.hn && left) {
      const i = pop(P); if (done[i] === id) continue; done[i] = id; P.work++;
      if (need[i]) { need[i] = 0; left--; const path = []; for (let j = par[i]; j >= 0; j = par[j]) path.push(j); out[i] = pull(P, i, path, dom, team); }
      const x = i % N, y = (i - x) / N;
      for (let k = 0; k < 8; k++) {
        const u = x + DX[k], v = y + DY[k]; if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const j = v * N + u; if (done[j] === id || blocked(P, j, dom, team)) continue;
        if (k > 3 && (blocked(P, y * N + u, dom, team) || blocked(P, v * N + x, dom, team))) continue;
        const c = G[i] + (k > 3 ? 14 : 10);
        if (st[j] !== id || c < G[j]) { st[j] = id; G[j] = c; par[j] = i; push(P, j, c); }
      }
    }
    return out;
  }
  const api = { make, blocked, comp, compAt, nearest, find, los, group, LAND, WATER, OBJ, GATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.path = api;
})(typeof self !== 'undefined' ? self : globalThis);
