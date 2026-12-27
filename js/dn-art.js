/* Đế Chế Việt (tên cũ Dựng Nước) — hình vẽ. Mọi hình là mô hình 3D nhỏ viết bằng code (khối, trụ, cầu), dựng thành ảnh phẳng góc nhìn chéo bằng bộ dựng phần mềm có z-buffer.
   Không dùng tệp ảnh nào. Chạy được trong Node (trả mảng RGBA) để xem thử. */
(function (root) {
  'use strict';
  const HW = 32, HH = 16, ZH = 38; // nửa rộng, nửa cao một ô, cao 1 đơn vị z (điểm ảnh ở tỷ lệ 1)
  const NX = 0.6124, NZ = 0.5; // hướng về phía người nhìn
  const LX = -0.26, LY = 0.52, LZ = 0.814; // hướng tới nguồn sáng
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  // ---------- Khối ----------
  function Mesh() { this.t = []; this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.st = []; this.mats = []; this.mi = {}; }
  const MP = Mesh.prototype;
  MP.push = function () { this.st.push(this.m.slice()); return this; }; MP.pop = function () { this.m = this.st.pop(); return this; };
  MP.mul = function (b) { const a = this.m, r = new Array(12); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0); this.m = r; return this; };
  MP.move = function (x, y, z) { return this.mul([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]); };
  MP.scale = function (x, y, z) { return this.mul([x, 0, 0, 0, 0, y == null ? x : y, 0, 0, 0, 0, z == null ? x : z, 0]); };
  MP.rz = function (a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); };
  MP.ry = function (a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]); };
  MP.rx = function (a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); };
  MP.mat = function (c) { let i = this.mi[c]; if (i == null) { i = this.mi[c] = this.mats.length; const p = c.split('/'); this.mats.push({ c: p[0], t: p[1] || '' }); } return i; };
  // tam giác: 3 đỉnh [x,y,z], 3 pháp tuyến (hoặc null = phẳng), 3 uv
  MP.tri = function (a, b, c, na, nb, nc, ua, ub, uc, mt) {
    const m = this.m, X = (p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
    const Q = (n) => { const x = m[0] * n[0] + m[1] * n[1] + m[2] * n[2], y = m[4] * n[0] + m[5] * n[1] + m[6] * n[2], z = m[8] * n[0] + m[9] * n[1] + m[10] * n[2], l = Math.sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l]; };
    const A = X(a), B = X(b), C = X(c);
    if (!na) { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; if (n[0] * NX + n[1] * NX + n[2] * NZ < 0) n = [-n[0], -n[1], -n[2]]; na = nb = nc = n; } else { na = Q(na); nb = Q(nb); nc = Q(nc); }
    this.t.push([A, B, C, na, nb, nc, ua, ub, uc, mt]);
  };
  MP.quad = function (a, b, c, d, mt, su, sv) { const m = this.mat(mt), L = (p, q) => Math.sqrt((p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]) + (p[2] - q[2]) * (p[2] - q[2])), u = su || L(a, b), v = sv || L(a, d); this.tri(a, b, c, null, null, null, [0, 0], [u, 0], [u, v], m); this.tri(a, c, d, null, null, null, [0, 0], [u, v], [0, v], m); return this; };
  MP.tri3 = function (a, b, c, mt) { this.tri(a, b, c, null, null, null, [0, 0], [1, 0], [0.5, 1], this.mat(mt)); return this; };
  MP.box = function (x0, y0, z0, x1, y1, z1, mt, top) {
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], mt); this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], mt);
    this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], mt); this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mt);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top || mt); return this;
  };
  MP.cyl = function (x, y, z0, z1, r0, r1, mt, n, cap) {
    n = n || 10; const m = this.mat(mt), h = z1 - z0, nz = (r0 - r1) / (h || 1);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.28319, b = (i + 1) / n * 6.28319, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), na = [ca, sa, nz], nb = [cb, sb, nz], ua = a * r0, ub = b * r0;
      const p = [x + ca * r0, y + sa * r0, z0], q = [x + cb * r0, y + sb * r0, z0], r = [x + cb * r1, y + sb * r1, z1], s = [x + ca * r1, y + sa * r1, z1];
      this.tri(p, q, r, na, nb, nb, [ua, 0], [ub, 0], [ub, h], m); if (r1 > 0.001) this.tri(p, r, s, na, nb, na, [ua, 0], [ub, h], [ua, h], m);
      if (r1 > 0.001 && cap !== 0) this.tri([x, y, z1], s, r, [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0], [0, 0], [0, 0], cap ? this.mat(cap) : m);
    } return this;
  };
  MP.ball = function (x, y, z, rx, ry, rz, mt, n) {
    const m = this.mat(mt); n = n || 8; const k = Math.max(4, n >> 1); if (ry == null) { ry = rz = rx; }
    const P = (i, j) => { const a = i / n * 6.28319, b = j / k * 3.14159 - 1.5708, c = Math.cos(b); return [Math.cos(a) * c, Math.sin(a) * c, Math.sin(b)]; };
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), V = (q) => [x + q[0] * rx, y + q[1] * ry, z + q[2] * rz], N = (q) => [q[0] / rx, q[1] / ry, q[2] / rz], U = (q) => [(q[0] + q[1]) * rx, q[2] * rz]; if (j) this.tri(V(a), V(b), V(c), N(a), N(b), N(c), U(a), U(b), U(c), m); if (j < k - 1) this.tri(V(a), V(c), V(d), N(a), N(c), N(d), U(a), U(c), U(d), m); } return this;
  };
  // Khúc nối 2 điểm (tay, chân, cán giáo).
  MP.limb = function (a, b, ra, rb, mt, n) {
    const m = this.mat(mt); n = n || 6; rb = rb == null ? ra : rb; const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1e-6, w = [d[0] / l, d[1] / l, d[2] / l];
    const t = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]; const q = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]); u = [u[0] / q, u[1] / q, u[2] / q]; const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const N = (i) => { const g = i / n * 6.28319, c = Math.cos(g), s = Math.sin(g); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; };
    for (let i = 0; i < n; i++) { const p = N(i), r = N(i + 1), A = [a[0] + p[0] * ra, a[1] + p[1] * ra, a[2] + p[2] * ra], B = [a[0] + r[0] * ra, a[1] + r[1] * ra, a[2] + r[2] * ra], C = [b[0] + r[0] * rb, b[1] + r[1] * rb, b[2] + r[2] * rb], E = [b[0] + p[0] * rb, b[1] + p[1] * rb, b[2] + p[2] * rb]; this.tri(A, B, C, p, r, r, [0, 0], [ra, 0], [ra, l], m); this.tri(A, C, E, p, r, p, [0, 0], [ra, l], [0, l], m); this.tri(b, E, C, w, w, w, [0, 0], [0, 0], [0, 0], m); this.tri(a, B, A, [-w[0], -w[1], -w[2]], [-w[0], -w[1], -w[2]], [-w[0], -w[1], -w[2]], [0, 0], [0, 0], [0, 0], m); } return this;
  };
  /* Mái dốc 2 bên, sống mái chạy theo trục ax ('x'|'y'); cv: độ cong lên ở hai đầu và võng giữa (mái đình, mái nhà sàn). */
  MP.roof = function (x0, y0, x1, y1, z, h, ax, mt, o, cv, gable) {
    o = o || 0; cv = cv || 0; const seg = cv ? 6 : 1; const P = (s, t, k) => { // s dọc sống 0..1, t ngang -1..1, k cao 0..1
      const up = cv * (2 * s - 1) * (2 * s - 1) * 1.0, sag = cv * 0.35 * Math.sin(k * 3.14159); const e = o * (1 + (cv ? 0.6 * k : 0)); const a = -e + s * (1 + 2 * e);
      if (ax === 'x') { const L = x1 - x0, W = (y1 - y0) / 2 * (1 + o); return [x0 + a * L, (y0 + y1) / 2 + t * W, z + h * k - sag * h * 0.5 + up * h * (0.4 + 0.6 * k) - (1 - k) * o * h * 0.6]; }
      const L = y1 - y0, W = (x1 - x0) / 2 * (1 + o); return [(x0 + x1) / 2 + t * W, y0 + a * L, z + h * k - sag * h * 0.5 + up * h * (0.4 + 0.6 * k) - (1 - k) * o * h * 0.6]; };
    const ks = cv ? [0, 0.35, 0.7, 1] : [0, 1];
    for (let i = 0; i < seg; i++) for (let j = 0; j < ks.length - 1; j++) for (const sd of [-1, 1]) { const s0 = i / seg, s1 = (i + 1) / seg, k0 = ks[j], k1 = ks[j + 1], t0 = sd * (1 - k0), t1 = sd * (1 - k1); this.quad(P(s0, t0, k0), P(s1, t0, k0), P(s1, t1, k1), P(s0, t1, k1), mt); }
    if (gable) { const g0 = ax === 'x' ? [[x0, y0, z], [x0, y1, z], [x0, (y0 + y1) / 2, z + h * (1 - o * 0.3)]] : [[x0, y0, z], [x1, y0, z], [(x0 + x1) / 2, y0, z + h * (1 - o * 0.3)]], g1 = ax === 'x' ? [[x1, y0, z], [x1, y1, z], [x1, (y0 + y1) / 2, z + h * (1 - o * 0.3)]] : [[x0, y1, z], [x1, y1, z], [(x0 + x1) / 2, y1, z + h * (1 - o * 0.3)]]; this.tri3(g0[0], g0[1], g0[2], gable); this.tri3(g1[0], g1[1], g1[2], gable); } return this;
  };
  // Mái 4 dốc (chóp).
  MP.hip = function (x0, y0, x1, y1, z, h, mt, o, k) { o = o || 0; k = k == null ? 0 : k; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = x0 - o, b = y0 - o, c = x1 + o, d = y1 + o, rx = (c - a) / 2 * k, ry = (d - b) / 2 * k; const lo = [[a, b, z], [c, b, z], [c, d, z], [a, d, z]], hi = [[cx - rx, cy - ry, z + h], [cx + rx, cy - ry, z + h], [cx + rx, cy + ry, z + h], [cx - rx, cy + ry, z + h]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(lo[i], lo[j], hi[j], hi[i], mt); } if (k) this.quad(hi[0], hi[1], hi[2], hi[3], mt); return this; };

  // ---------- Vân bề mặt ----------
  const h2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) % 1000 / 1000; };
  function tex(t, u, v) {
    let a, b, r;
    switch (t) {
      case 'brick': r = Math.floor(v / 0.07); a = u / 0.16 + (r & 1) * 0.5; b = a - Math.floor(a); if (v / 0.07 - r < 0.16 || b < 0.09) return 0.72; return 0.9 + h2(Math.floor(a), r) * 0.2;
      case 'stone': r = Math.floor(v / 0.13); a = u / 0.26 + (r & 1) * 0.5; b = a - Math.floor(a); if (v / 0.13 - r < 0.12 || b < 0.07) return 0.66; return 0.88 + h2(Math.floor(a) + 9, r) * 0.22;
      case 'plank': r = Math.floor(v / 0.09); b = v / 0.09 - r; if (b < 0.14) return 0.66; return 0.88 + h2(Math.floor(u * 5), r) * 0.2;
      case 'post': r = Math.floor(u / 0.08); b = u / 0.08 - r; if (b < 0.18) return 0.62; return 0.88 + h2(r, 3) * 0.24;
      case 'thatch': r = Math.floor(v / 0.11); b = v / 0.11 - r; return (0.76 + b * 0.24) * (0.86 + h2(Math.floor(u / 0.022), r) * 0.26);
      case 'tile': r = Math.floor(v / 0.085); a = u / 0.075; b = a - Math.floor(a); return (v / 0.085 - r < 0.2 ? 0.7 : 0.98) * (0.82 + Math.sin(b * 3.14159) * 0.26);
      case 'fur': return 0.88 + h2(Math.floor(u * 60), Math.floor(v * 25)) * 0.2;
      case 'leaf': return 0.72 + h2(Math.floor(u * 28), Math.floor(v * 28)) * 0.5;
      case 'rock': return 0.8 + h2(Math.floor(u * 17), Math.floor(v * 17)) * 0.16 + h2(Math.floor(u * 45), Math.floor(v * 45)) * 0.18;
      case 'soil': return 0.8 + h2(Math.floor(u * 40), Math.floor(v * 40)) * 0.3;
      case 'cloth': return 0.92 + ((Math.floor(u * 40) + Math.floor(v * 40)) & 1) * 0.08;
      case 'metal': return 0.85 + h2(Math.floor(v * 30), 1) * 0.35;
      default: return 1;
    }
  }

  // ---------- Dựng ảnh ----------
  /* Trả { w, h, ox, oy, d } : ảnh RGBA đã cắt sát, (ox, oy) là điểm gốc của vật trong ảnh. q: tỷ lệ; team: màu phe; sh: có bóng đổ. */
  function render(mesh, q, team, sh, opt) {
    const SS = 2, k = q * SS, T = mesh.t; opt = opt || {}; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const px = (p) => (p[0] - p[1]) * HW * k, py = (p) => ((p[0] + p[1]) * HH - p[2] * ZH) * k;
    const shp = (p) => { const z = Math.max(0, p[2]); return [p[0] + 0.32 * z, p[1] - 0.64 * z, 0]; };
    const ext = (X, Y) => { if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; };
    for (const t of T) for (let i = 0; i < 3; i++) { ext(px(t[i]), py(t[i])); if (sh) { const s = shp(t[i]); ext(px(s), py(s)); } }
    if (x1 < x0) return { w: 1, h: 1, ox: 0, oy: 0, d: new Uint8ClampedArray(4) };
    const gx = Math.floor(x0 / SS) - 1, gy = Math.floor(y0 / SS) - 1, w = Math.ceil(x1 / SS) + 1 - gx, h = Math.ceil(y1 / SS) + 1 - gy, W = w * SS, H = h * SS, OX = -gx * SS, OY = -gy * SS;
    const Z = new Float32Array(W * H).fill(-1e9), C = new Uint8ClampedArray(W * H * 3), Sd = sh ? new Uint8Array(W * H) : null;
    const tc = hex(team || '#888888'), cols = mesh.mats.map((m) => (m.c === 'team' ? tc : m.c === 'teamd' ? tc.map((v) => v * 0.62) : m.c === 'teaml' ? tc.map((v) => v * 0.6 + 100) : hex(m.c))), tx = mesh.mats.map((m) => m.t);
    const lit = (n) => { const d = n[0] * LX + n[1] * LY + n[2] * LZ; return 0.5 + 0.62 * Math.max(0, d) + 0.1 * n[2] - (d < 0 ? 0.1 * -d : 0); };
    for (const t of T) {
      const ax = px(t[0]) + OX, ay = py(t[0]) + OY, bx = px(t[1]) + OX, by = py(t[1]) + OY, cx = px(t[2]) + OX, cy = py(t[2]) + OY;
      if (Sd) { const a = shp(t[0]), b = shp(t[1]), c = shp(t[2]); fillS(Sd, W, H, px(a) + OX, py(a) + OY, px(b) + OX, py(b) + OY, px(c) + OX, py(c) + OY); }
      const ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(ar) < 1e-6) continue;
      const za = (t[0][0] + t[0][1]) * NX + t[0][2] * NZ, zb = (t[1][0] + t[1][1]) * NX + t[1][2] * NZ, zc = (t[2][0] + t[2][1]) * NX + t[2][2] * NZ;
      const la = lit(t[3]), lb = lit(t[4]), lc = lit(t[5]), col = cols[t[9]], tt = tx[t[9]], glow = tt === 'glow';
      const X0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), X1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) + 0.5)), Y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) + 0.5)), ia = 1 / ar;
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const X = x + 0.5, Y = y + 0.5, u = ((bx - X) * (cy - Y) - (cx - X) * (by - Y)) * ia, v = ((cx - X) * (ay - Y) - (ax - X) * (cy - Y)) * ia, s = 1 - u - v; if (u < -0.001 || v < -0.001 || s < -0.001) continue;
        const z = u * za + v * zb + s * zc, i = y * W + x; if (z <= Z[i]) continue; Z[i] = z;
        let l = glow ? 1.15 : u * la + v * lb + s * lc; if (tt && !glow) l *= tex(tt, u * t[6][0] + v * t[7][0] + s * t[8][0], u * t[6][1] + v * t[7][1] + s * t[8][1]);
        const j = i * 3; C[j] = col[0] * l; C[j + 1] = col[1] * l; C[j + 2] = col[2] * l;
      }
    }
    // gộp 2×2, viền tối nhẹ, bóng đổ
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0, s = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = (y * 2 + j) * W + x * 2 + i; if (Z[p] > -1e8) { n++; r += C[p * 3]; g += C[p * 3 + 1]; b += C[p * 3 + 2]; } else if (Sd && Sd[p]) s++; }
      const o = (y * w + x) * 4; if (n) { const e = n < 4 ? 0.72 : 1; const a = n / 4, sa = s / 4 * 0.42, A = a + sa; d[o] = r / n * e * a / A; d[o + 1] = g / n * e * a / A; d[o + 2] = b / n * e * a / A; d[o + 3] = A * 255; } else if (s) { d[o] = d[o + 1] = 8; d[o + 2] = 14; d[o + 3] = s / 4 * 107; }
    }
    return { w: w, h: h, ox: -gx, oy: -gy, d: d };
  }
  function fillS(S, W, H, ax, ay, bx, by, cx, cy) {
    const ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(ar) < 1e-6) return; const ia = 1 / ar, X0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), X1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx))), Y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const X = x + 0.5, Y = y + 0.5, u = ((bx - X) * (cy - Y) - (cx - X) * (by - Y)) * ia, v = ((cx - X) * (ay - Y) - (ax - X) * (cy - Y)) * ia; if (u >= 0 && v >= 0 && u + v <= 1) S[y * W + x] = 1; }
  }

  const api = { Mesh, render, HW, HH, ZH, hex, h2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.art = api;
})(typeof self !== 'undefined' ? self : globalThis);
