// Bàn cờ 3D (WebGL2) cho Cờ vua, Cờ tướng, Cờ vây: quân cờ dựng bằng công thức ngay trong trang (tiện tròn quanh trục, đầu mã nặn bằng hàm khoảng cách),
// đèn, bóng đổ, gỗ sơn bóng. Không dùng thư viện, tệp hình hay mẫu 3D nào. Nhận khung hình như duel-art.js; chỉ vẽ khi được gọi.
window.VST = window.VST || {};
(function () {
  const A = VST.duelArt;

  // ---------- Dựng khối ----------
  function Mesh() { this.v = []; this.i = []; }
  Mesh.prototype.add = function (p, n) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2]); return this.v.length / 6 - 1; };
  Mesh.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  Mesh.prototype.join = function (m, dx, dy, dz) { const o = this.v.length / 6; for (let k = 0; k < m.v.length; k += 6) this.v.push(m.v[k] + (dx || 0), m.v[k + 1] + (dy || 0), m.v[k + 2] + (dz || 0), m.v[k + 3], m.v[k + 4], m.v[k + 5]); m.i.forEach((x) => this.i.push(x + o)); return this; };
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  // Đường viền [bán kính, cao, gãy]: nối cong qua các điểm, điểm có dấu gãy thì thành cạnh sắc.
  function curve(P) {
    const out = [];
    let s = 0;
    for (let e = 1; e < P.length; e++) {
      if (!P[e][2] && e < P.length - 1) continue;
      const Q = P.slice(s, e + 1), pts = [];
      const at = (i) => Q[Math.max(0, Math.min(Q.length - 1, i))];
      const n = Q.length === 2 ? 1 : 5;
      for (let i = 0; i < Q.length - 1; i++) for (let k = 0; k < n; k++) {
        const t = k / n, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
        const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
        pts.push([Math.max(0, f(0)), f(1)]);
      }
      pts.push([Q[Q.length - 1][0], Q[Q.length - 1][1]]);
      out.push(pts); s = e;
    }
    return out;
  }
  // Tiện tròn quanh trục đứng.
  function lathe(P, seg) {
    const m = new Mesh(); seg = seg || 40;
    curve(P).forEach((pts) => {
      const N = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return norm(b[1] - a[1], -(b[0] - a[0]), 0); });
      const base = m.v.length / 6;
      pts.forEach((p, i) => { for (let k = 0; k <= seg; k++) { const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); m.add([p[0] * c, p[1], p[0] * s], [N[i][0] * c, N[i][1], N[i][0] * s]); } });
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k; m.quad(a, a + seg + 1, a + seg + 2, a + 1); }
    });
    return m;
  }
  function box(x, y, z, sx, sy, sz) {
    const m = new Mesh(), h = [sx / 2, sy / 2, sz / 2];
    for (let a = 0; a < 3; a++) for (let s = -1; s < 2; s += 2) {
      const n = [0, 0, 0]; n[a] = s;
      const u = (a + 1) % 3, v = (a + 2) % 3, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const p = [0, 0, 0]; p[a] = s * h[a]; p[u] = i * h[u]; p[v] = j * h[v]; return m.add([p[0] + x, p[1] + y, p[2] + z], n); });
      if (s > 0) m.quad(q[0], q[1], q[2], q[3]); else m.quad(q[3], q[2], q[1], q[0]);
    }
    return m;
  }
  function ball(r, x, y, z, seg) { const P = []; for (let i = 0; i <= 10; i++) { const t = -Math.PI / 2 + Math.PI * i / 10; P.push([Math.cos(t) * r, Math.sin(t) * r]); } return new Mesh().join(lathe(P, seg || 16), x, y, z); }
  // Khối theo hàm khoảng cách f(x, y, z) < 0 (lưới bề mặt), pháp tuyến lấy từ độ dốc của hàm.
  function solid(f, lo, hi, st) {
    const nx = Math.ceil((hi[0] - lo[0]) / st) + 1, ny = Math.ceil((hi[1] - lo[1]) / st) + 1, nz = Math.ceil((hi[2] - lo[2]) / st) + 1;
    const D = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), m = new Mesh();
    const ix = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[ix(i, j, k)] = f(lo[0] + i * st, lo[1] + j * st, lo[2] + k * st);
    const E = []; for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) if (!(a >> b & 1)) E.push([a, a | 1 << b]);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let n = 0, sx = 0, sy = 0, sz = 0;
      for (const [a, b] of E) {
        const da = D[ix(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))], db = D[ix(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))];
        if (da < 0 === db < 0) continue;
        const t = da / (da - db); n++;
        sx += (a & 1) + t * ((b & 1) - (a & 1)); sy += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); sz += (a >> 2) + t * ((b >> 2) - (a >> 2));
      }
      if (!n) continue;
      const p = [lo[0] + (i + sx / n) * st, lo[1] + (j + sy / n) * st, lo[2] + (k + sz / n) * st], e = 0.004;
      id[ix(i, j, k)] = m.add(p, norm(f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)));
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const d = D[ix(i, j, k)] < 0;
      const go = (d2, a, b, c, e) => { if (d === d2) return; if (d) m.quad(a, b, c, e); else m.quad(e, c, b, a); };
      go(D[ix(i + 1, j, k)] < 0, id[ix(i, j - 1, k - 1)], id[ix(i, j, k - 1)], id[ix(i, j, k)], id[ix(i, j - 1, k)]);
      go(D[ix(i, j + 1, k)] < 0, id[ix(i - 1, j, k - 1)], id[ix(i - 1, j, k)], id[ix(i, j, k)], id[ix(i, j, k - 1)]);
      go(D[ix(i, j, k + 1)] < 0, id[ix(i - 1, j - 1, k)], id[ix(i, j - 1, k)], id[ix(i, j, k)], id[ix(i - 1, j, k)]);
    }
    return m;
  }
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  function capsule(p, a, b, ra, rb) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2]; const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t); }
  const ell = (p, c, r) => { const k = Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]); return (k - 1) * Math.min(r[0], r[1], r[2]); };

  // Chân đế chung của quân cờ vua: bán kính R.
  const foot = (R) => [[0, 0, 1], [R, 0, 1], [R, 0.045], [R * 0.985, 0.075], [R * 0.9, 0.1, 1], [R * 0.9, 0.115, 1], [R * 0.93, 0.135], [R * 0.86, 0.175], [R * 0.72, 0.205, 1]];
  const MODEL = {
    p1() { return lathe(foot(0.285).concat([[0.165, 0.27], [0.115, 0.39], [0.1, 0.475, 1], [0.165, 0.5, 1], [0.172, 0.515], [0.16, 0.535, 1], [0.105, 0.55, 1], [0.142, 0.6], [0.158, 0.665], [0.142, 0.735], [0.09, 0.785], [0, 0.805]])); },
    p4() {
      const m = lathe(foot(0.325).concat([[0.21, 0.29], [0.18, 0.42], [0.178, 0.56], [0.2, 0.62, 1], [0.255, 0.645, 1], [0.255, 0.79, 1], [0.185, 0.79, 1], [0.185, 0.735, 1], [0, 0.735]]));
      for (let k = 0; k < 6; k++) { // sáu mấu tường thành
        const a0 = (k + 0.17) / 6 * Math.PI * 2, a1 = (k + 0.83) / 6 * Math.PI * 2, n = 6, y0 = 0.785, y1 = 0.885, r0 = 0.182, r1 = 0.256;
        for (let i = 0; i < n; i++) {
          const s = a0 + (a1 - a0) * i / n, t = a0 + (a1 - a0) * (i + 1) / n, P = (r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)], O = (a, g) => [g * Math.cos(a), 0, g * Math.sin(a)];
          m.quad(m.add(P(r1, s, y0), O(s, 1)), m.add(P(r1, s, y1), O(s, 1)), m.add(P(r1, t, y1), O(t, 1)), m.add(P(r1, t, y0), O(t, 1)));
          m.quad(m.add(P(r0, t, y0), O(t, -1)), m.add(P(r0, t, y1), O(t, -1)), m.add(P(r0, s, y1), O(s, -1)), m.add(P(r0, s, y0), O(s, -1)));
          m.quad(m.add(P(r0, s, y1), [0, 1, 0]), m.add(P(r0, t, y1), [0, 1, 0]), m.add(P(r1, t, y1), [0, 1, 0]), m.add(P(r1, s, y1), [0, 1, 0]));
        }
        [[a0, -1], [a1, 1]].forEach(([a, g]) => { const n2 = [-Math.sin(a) * g, 0, Math.cos(a) * g], P = (r, y) => m.add([r * Math.cos(a), y, r * Math.sin(a)], n2); const q = [P(r0, y0), P(r0, y1), P(r1, y1), P(r1, y0)]; if (g < 0) m.quad(q[0], q[1], q[2], q[3]); else m.quad(q[3], q[2], q[1], q[0]); });
      }
      return m;
    },
    p3() {
      const m = lathe(foot(0.315).concat([[0.175, 0.29], [0.115, 0.46], [0.1, 0.62], [0.105, 0.675, 1], [0.185, 0.7, 1], [0.19, 0.715], [0.178, 0.735, 1], [0.13, 0.75, 1], [0.135, 0.765, 1], [0.085, 0.785, 1], [0.1, 0.8]]));
      const c = Math.cos(0.62), s = Math.sin(0.62);
      m.join(solid((x, y, z) => { const p = [x, y, z], w = (y - 1.0) * c - x * s, u = (y - 1.0) * s + x * c; const b = ell(p, [0, 0.935, 0], [0.142, 0.185, 0.142]); return Math.max(b, -Math.max(Math.abs(w) - 0.017, -(u - 0.0))); }, [-0.17, 0.73, -0.17], [0.17, 1.14, 0.17], 0.0125));
      return m.join(ball(0.042, 0, 1.145, 0));
    },
    p5() {
      const m = lathe(foot(0.35).concat([[0.2, 0.31], [0.13, 0.52], [0.112, 0.74], [0.12, 0.8, 1], [0.205, 0.83, 1], [0.21, 0.846], [0.198, 0.866, 1], [0.14, 0.882, 1], [0.146, 0.9, 1], [0.108, 0.92, 1], [0.125, 1.0], [0.175, 1.11], [0.212, 1.165, 1], [0.19, 1.172, 1], [0.13, 1.14], [0.12, 1.165], [0.085, 1.215], [0, 1.235]]));
      for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; m.join(ball(0.036, Math.cos(a) * 0.198, 1.182, Math.sin(a) * 0.198, 10)); }
      return m.join(ball(0.05, 0, 1.265, 0));
    },
    p6() {
      const m = lathe(foot(0.36).concat([[0.21, 0.32], [0.145, 0.54], [0.125, 0.78], [0.132, 0.85, 1], [0.22, 0.88, 1], [0.225, 0.897], [0.212, 0.918, 1], [0.15, 0.935, 1], [0.156, 0.955, 1], [0.118, 0.975, 1], [0.135, 1.06], [0.175, 1.18], [0.195, 1.235], [0.18, 1.262, 1], [0.12, 1.29], [0.06, 1.315], [0.045, 1.33, 1], [0, 1.33]]));
      const rb = (p, c, h, r) => { const q = [0, 1, 2].map((i) => Math.abs(p[i] - c[i]) - h[i] + r); return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0) - r; };
      return m.join(solid((x, y, z) => { const p = [x, y, z], w = 0.024 + 0.32 * Math.abs(y - 1.41) * 0.35, v = 0.024 + Math.abs(x) * 0.13; return Math.min(rb(p, [0, 1.41, 0], [w, 0.095, 0.024], 0.01), rb(p, [0, 1.425, 0], [0.078, v, 0.024], 0.01)); }, [-0.1, 1.29, -0.05], [0.1, 1.53, 0.05], 0.011));
    },
    p2() {
      const m = lathe(foot(0.32).concat([[0.225, 0.215], [0.215, 0.235, 1], [0, 0.235]]));
      const f = (x, y, z) => {
        const p = [x, y, z * 1.18], az = [x, y, Math.abs(z) * 1.18];
        let d = capsule(p, [0.03, 0.22, 0], [0.085, 0.45, 0], 0.205, 0.17);              // ngực, thân dưới
        d = smin(d, capsule(p, [0.085, 0.45, 0], [0.06, 0.72, 0], 0.17, 0.125), 0.07);    // cổ
        d = smin(d, capsule(p, [-0.03, 0.33, 0], [0.0, 0.42, 0], 0.17, 0.15), 0.08);      // ức
        d = smin(d, capsule(p, [0.06, 0.72, 0], [0.005, 0.815, 0], 0.125, 0.115), 0.05);  // gáy
        let h = capsule(p, [-0.005, 0.8, 0], [-0.24, 0.635, 0], 0.108, 0.07);             // đầu
        h = smin(h, ell(p, [-0.03, 0.735, 0], [0.12, 0.115, 0.098]), 0.05);               // má
        h = smin(h, ell(p, [-0.255, 0.615, 0], [0.066, 0.06, 0.07]), 0.04);               // mõm
        h = Math.max(h, -capsule(p, [-0.34, 0.592, -0.2], [-0.34, 0.592, 0.2], 0.001, 0.001) + 0.0);
        d = smin(d, h, 0.045);
        d = smin(d, capsule(az, [0.035, 0.88, 0.05], [0.028, 0.99, 0.052], 0.036, 0.008), 0.025); // tai
        // bờm: gờ mỏng chạy từ trán xuống lưng
        let b = 9;
        [[0.05, 0.93, 0.055], [0.115, 0.86, 0.06], [0.165, 0.77, 0.064], [0.2, 0.67, 0.067], [0.222, 0.57, 0.068], [0.232, 0.47, 0.066], [0.228, 0.38, 0.06]].forEach((c) => { b = Math.min(b, ell([x, y, z], [c[0], c[1], 0], [c[2] * 1.05, c[2] * 1.15, 0.042])); });
        d = smin(d, b, 0.022);
        d = smax(d, -ell(az, [-0.095, 0.79, 0.112], [0.036, 0.02, 0.026]), 0.012);          // hốc mắt
        d = Math.min(d, ell(az, [-0.092, 0.79, 0.092], [0.021, 0.019, 0.017]));             // mắt
        d = smax(d, -ell(az, [-0.292, 0.645, 0.062], [0.014, 0.012, 0.022]), 0.01);         // mũi
        d = smax(d, -capsule(az, [-0.34, 0.585, 0.05], [-0.2, 0.62, 0.09], 0.009, 0.006), 0.008); // miệng
        d = smax(d, -capsule(az, [-0.105, 0.655, 0.115], [-0.03, 0.62, 0.125], 0.012, 0.02), 0.03); // khóe hàm
        return Math.max(d, 0.225 - y);
      };
      return m.join(solid(f, [-0.36, 0.2, -0.24], [0.33, 1.03, 0.24], 0.0145));
    },
    disc() { const R = 0.445, h = 0.2; return lathe([[0, 0, 1], [R * 0.93, 0, 1], [R * 0.985, 0.03], [R, 0.075], [R, h - 0.07], [R * 0.985, h - 0.025], [R * 0.95, h - 0.004], [R * 0.92, h, 1], [0, h]], 56); },
    stone() { const P = []; for (let i = 0; i <= 14; i++) { const t = -Math.PI / 2 + Math.PI * i / 14; P.push([Math.pow(Math.cos(t), 0.8) * 0.475, 0.145 + Math.sin(t) * 0.145]); } P[0][0] = 0; P[14][0] = 0; return lathe(P, 36); },
  };
  // Quân cao được hạ bớt để ít che ô phía sau.
  const LOW = { p3: 0.92, p5: 0.87, p6: 0.85 }, HIGH = { 1: 0.8, 2: 1.0, 3: 1.08, 4: 0.88, 5: 1.14, 6: 1.28 };

  // ---------- Bộ đổ bóng ----------
  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 iP; layout(location=3) in vec4 iC; layout(location=4) in vec4 iM;
  uniform mat4 vp, lv; out vec3 wp, wn, op; out vec4 sp, col, mt;
  void main(){ float c=cos(iM.x), s=sin(iM.x); mat3 R=mat3(c,0.,-s, 0.,1.,0., s,0.,c); vec3 q=R*(p*iP.w)+iP.xyz; wp=q; wn=R*n; op=p; col=iC; mt=iM; sp=lv*vec4(q+wn*.012,1.); gl_Position=vp*vec4(q,1.); }`;
  const LIB = `precision highp float; precision highp sampler2DShadow;
  uniform vec3 eye, sun; uniform sampler2DShadow sh; uniform float shPx;
  float shadow(vec4 s){ vec3 c=s.xyz/s.w*.5+.5; if(c.z>1.||c.x<0.||c.y<0.||c.x>1.||c.y>1.) return 1.; float a=0.; for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) a+=texture(sh, vec3(c.xy+vec2(i,j)*shPx*1.35, c.z-.0016)); return a/25.; }
  float win(vec3 d, vec3 c, vec3 u, vec2 h){ vec3 v=cross(c,u); float k=dot(d,c); if(k<.05) return 0.; vec2 q=vec2(dot(d,u),dot(d,v))/k; vec2 e=smoothstep(h+.09,h-.09,abs(q)); return e.x*e.y; }
  vec3 envMap(vec3 d){ vec3 c=mix(vec3(.16,.12,.09), vec3(.50,.53,.60), smoothstep(-.35,.75,d.y)); c+=vec3(1.9,1.8,1.6)*win(d, normalize(vec3(-.55,.75,.35)), normalize(vec3(.6,.6,-.3)), vec2(.36,.52)); c+=vec3(.8,.9,1.1)*win(d, normalize(vec3(.8,.5,.2)), normalize(vec3(-.2,.1,1.)), vec2(.5,.3)); return c; }
  float ggx(float nh,float a){ float a2=a*a, d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
  vec3 lit(vec3 base, vec3 N, vec3 P, float rough, float coat, float sha){ vec3 V=normalize(eye-P), L=sun, H=normalize(V+L); float nl=max(dot(N,L),0.), nv=max(dot(N,V),.02), nh=max(dot(N,H),0.); vec3 amb=mix(vec3(.30,.24,.19), vec3(.62,.66,.74), N.y*.5+.5);
    vec3 c=base*(amb*.62 + vec3(1.95,1.80,1.55)*nl*sha); float f=.04+.96*pow(1.-nv,5.); vec3 R=reflect(-V,N); c+=envMap(R)*f*coat*mix(1.,.55,rough); c+=vec3(1.9,1.8,1.6)*ggx(nh,rough)*.09*nl*sha*coat; return c; }
  vec3 tone(vec3 c){ c*=.60; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }`;
  // mt: x góc xoay, y loại (0 trơn, 1 gỗ, 2 quân cờ tướng), z ô chữ, w độ nhám
  const FS = '#version 300 es\n' + LIB + `
  in vec3 wp, wn, op; in vec4 sp, col, mt; uniform sampler2D tx; out vec4 o;
  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
  void main(){ vec3 N=normalize(wn), b=col.rgb; float r=mt.w, k2=1.;
    if(mt.y>.5){ vec2 g=vec2(op.x*9.+op.y*1.6+mt.z*3.1, op.z*9.-op.y*.8+mt.z*5.7); float w=noise(g*.55)*2.+noise(vec2(g.x*6.,op.y*2.+g.y*.6))*.5; float k=.5+.5*sin(w*7.); b*=mix(.86,1.08,k); }
    if(mt.y>1.5 && op.y>.19){ float q=floor(mt.z+.5); vec2 uv=vec2(op.x,op.z)/.92+.5; vec2 cell=vec2(mod(q,4.),floor(q/4.)); vec2 t=(cell+uv)/4.; float m=texture(tx,t).r; float e=1./1024.; vec2 gd=vec2(textureLod(tx,t+vec2(e,0.),1.).r-textureLod(tx,t-vec2(e,0.),1.).r, textureLod(tx,t+vec2(0.,e),1.).r-textureLod(tx,t-vec2(0.,e),1.).r);
      vec3 T=normalize(cross(vec3(0,1,0),vec3(0,0,1))); float cs=cos(mt.x), sn=sin(mt.x); vec3 g3=vec3(gd.x*cs+gd.y*sn,0.,-gd.x*sn+gd.y*cs); N=normalize(N+g3*.55); vec3 ink=q<7.5?vec3(.50,.006,.010):vec3(.006,.010,.018); m=smoothstep(.25,.7,m); b=mix(b,ink,m); k2=1.-m*.7; }
    float s=shadow(sp); float ao=smoothstep(-.02,.22,wp.y)*.4+.6; vec3 c=lit(b,N,wp,r,k2,s)*ao; o=vec4(tone(c),1.)*col.a; }`;
  const BV = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 t; uniform mat4 vp, lv; out vec3 wp, wn; out vec2 uv; out vec4 sp;
  void main(){ wp=p; wn=n; uv=t; sp=lv*vec4(p+n*.01,1.); gl_Position=vp*vec4(p,1.); }`;
  const BF = '#version 300 es\n' + LIB + `
  in vec3 wp, wn; in vec2 uv; in vec4 sp; uniform sampler2D tx; uniform vec3 side; out vec4 o;
  void main(){ vec3 N=normalize(wn); vec3 b=N.y>.5&&uv.x>=0.?pow(texture(tx,uv).rgb,vec3(2.2)):side*(.8+.25*sin(wp.x*23.+wp.y*40.+sin(wp.z*9.)*2.)); float s=mix(.30,1.,shadow(sp)); o=vec4(tone(lit(b,N,wp,.42,.55,s)),1.); }`;
  // Dấu trên mặt bàn: k 0 ô đầy, 1 chấm, 2 vòng, 3 quầng, 4 bóng tiếp xúc, 5 ô vuông nhỏ, 6 bốn góc, 7 chữ thập dài
  const MV = `#version 300 es
  layout(location=0) in vec2 p; layout(location=2) in vec4 iP; layout(location=3) in vec4 iC; uniform mat4 vp; out vec2 q; out vec4 col; flat out float k;
  void main(){ q=p*2.; col=iC; k=iP.w; gl_Position=vp*vec4(iP.x+p.x*2.*iP.z, k==4.?.004:.007, iP.y+p.y*2.*iP.z, 1.); }`;
  const MF = `#version 300 es
  precision highp float; in vec2 q; in vec4 col; flat in float k; out vec4 o;
  void main(){ float r=length(q), w=fwidth(r)+.002, a=0.; vec2 b=abs(q);
    if(k<.5){ float m=max(b.x,b.y); a=smoothstep(.5+w,.5-w,m)*(.72+.6*smoothstep(.2,.5,m)*m); } else if(k<1.5) a=smoothstep(.15+w,.15-w,r); else if(k<2.5) a=smoothstep(.47+w,.47-w,r)*smoothstep(.385-w,.385+w,r); else if(k<3.5) a=pow(max(0.,1.-r/.72),1.3); else if(k<4.5) a=pow(max(0.,1.-r/.5),.9); else if(k<5.5) a=smoothstep(.145+w,.145-w,max(b.x,b.y)); else if(k<6.5){ float m=max(b.x,b.y); a=smoothstep(.49+w,.49-w,m)*smoothstep(.43-w,.43+w,m)*smoothstep(.27-w,.27+w,min(b.x,b.y)); } else a=smoothstep(.03+w,.03-w,min(b.x,b.y))*smoothstep(1.,.96,max(b.x,b.y));
    a*=col.a; o=vec4(col.rgb*a,a); }`;
  const SV = `#version 300 es
  layout(location=0) in vec3 p; layout(location=2) in vec4 iP; layout(location=4) in vec4 iM; uniform mat4 vp; void main(){ float c=cos(iM.x), s=sin(iM.x); vec3 q=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)*iP.w+iP.xyz; gl_Position=vp*vec4(q,1.); }`;
  const SF = '#version 300 es\nprecision mediump float; void main(){}';

  // ---------- Ma trận ----------
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (f, as, n, z) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / as, 0, 0, 0, 0, t, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0]); };
  const ortho = (s, n, z) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (z - n), 0, 0, 0, -(z + n) / (z - n), 1]);
  function look(e, c, u) { const f = norm(c[0] - e[0], c[1] - e[1], c[2] - e[2]), s = norm(f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]), v = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]]; const d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]); return new Float32Array([s[0], v[0], -f[0], 0, s[1], v[1], -f[1], 0, s[2], v[2], -f[2], 0, d(s), d(v), -d(f), 1]); }
  const rgb = (c) => { const h = [1, 3, 5].map((i) => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2)); return h; };
  const raw = (c) => { const m = /^#(..)(..)(..)$/.exec(c); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16) / 255) : [1, 1, 1]; };

  const meshCache = {};
  const FOV = 24 * Math.PI / 180;

  // canvas → bộ vẽ, hoặc null nếu máy không có WebGL2. o: { tilt (độ nghiêng, 90 = nhìn thẳng), viet }
  function create(canvas, game, N, o) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!o.keep, powerPreference: 'default' });
    if (!gl) return null;
    const g = A.spec(game, N), z = A.size(g), OX = (g.c - 1) / 2, OZ = (g.r - 1) / 2, thick = game === 'vy' ? 0.62 : 0.42;
    let W = 1, H = 1, tilt = o.tilt || 54, flip = false, viet = !!o.viet, vp = null, eye = [0, 9, 9], lost = false, dead = false, last = null;
    const S = {};
    function program(v, f) {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p: p, u: u };
    }
    function instanced(vao) {
      const b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
      return b;
    }
    function upload(m) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, m.fv, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.fi, gl.STATIC_DRAW);
      const b = instanced(vao); gl.bindVertexArray(null);
      return { vao: vao, n: m.fi.length, b: b };
    }
    const mesh = (k) => S.m[k] || (S.m[k] = upload(meshCache[k] || (meshCache[k] = (function () { const m = MODEL[k](), y = LOW[k]; if (y) for (let i = 0; i < m.v.length; i += 6) { m.v[i + 1] *= y; const n = norm(m.v[i + 3], m.v[i + 4] / y, m.v[i + 5]); m.v[i + 3] = n[0]; m.v[i + 4] = n[1]; m.v[i + 5] = n[2]; } return { fv: new Float32Array(m.v), fi: new Uint32Array(m.i) }; })())));
    function texture(cv, clamp) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    }
    const maxTex = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
    function boardTex() { if (S.bt) gl.deleteTexture(S.bt); S.bt = texture(A.board(game, N, Math.floor(maxTex / Math.max(z.w, z.h)), flip)); }
    function glyphTex() { if (game !== 'ct') return; if (S.gt) gl.deleteTexture(S.gt); S.gt = texture(A.atlas(256, viet)); }
    function init() {
      S.m = {}; S.bt = S.gt = null;
      S.main = program(VS, FS); S.board = program(BV, BF); S.mark = program(MV, MF); S.shp = program(SV, SF);
      // Mặt bàn, vát cạnh, thành bàn
      const hw = z.w / 2, hh = z.h / 2, bv = 0.05, V = [], I = [];
      const quad = (P, n, T) => { const b = V.length / 8; P.forEach((p, i) => V.push(p[0], p[1], p[2], n[0], n[1], n[2], T ? T[i][0] : -1, T ? T[i][1] : -1)); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
      const e = bv / z.w, e2 = bv / z.h, a = hw - bv, c = hh - bv;
      quad([[-a, 0, -c], [-a, 0, c], [a, 0, c], [a, 0, -c]], [0, 1, 0], [[e, e2], [e, 1 - e2], [1 - e, 1 - e2], [1 - e, e2]]);
      [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([nx, nz]) => {
        const L = nx ? hh : hw, l = L - bv, D = nx ? hw : hh, P = (s, y, d) => (nx ? [nx * d, y, -nx * s] : [nz * s, y, nz * d]);
        quad([P(-l, 0, D - bv), P(-L, -bv, D), P(L, -bv, D), P(l, 0, D - bv)], norm(nx, 1, nz)); quad([P(-L, -bv, D), P(-L, -thick, D), P(L, -thick, D), P(L, -bv, D)], [nx, 0, nz]);
      });
      S.bv = gl.createVertexArray(); gl.bindVertexArray(S.bv); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, f]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, f); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); S.bn = I.length;
      S.qv = gl.createVertexArray(); gl.bindVertexArray(S.qv); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      S.qb = instanced(S.qv); gl.bindVertexArray(null);
      // Bản đồ bóng
      S.sz = Math.min(2048, maxTex); S.st = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, S.st); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S.sz, S.sz);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      S.sf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, S.sf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, S.st, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      S.sun = norm(-0.46, 1, -0.36);
      const r = Math.hypot(hw, hh) + 0.4; S.lv = mul(ortho(r, 1, 40), look([S.sun[0] * 18, S.sun[1] * 18, S.sun[2] * 18], [0, 0, 0], [0, 0, -1]));
      boardTex(); glyphTex();
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    // Đặt máy nhìn sao cho cả bàn (và quân cao ở hàng xa) vừa khung.
    function corners() { const h = game === 'cv' ? 1.05 : 0.25, w = z.w / 2, d = z.h / 2; return [[-0.6, game === 'cv' ? 1.34 : 0, -OZ], [0.6, game === 'cv' ? 1.34 : 0, -OZ], [-w, -thick, d], [w, -thick, d], [-w, 0, -d], [w, 0, -d], [-w + 0.6, h, -d + 0.7], [w - 0.6, h, -d + 0.7], [-w, 0, d], [w, 0, d]]; }
    const proj = (m, p) => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w]; };
    function camera(asp) {
      const t = tilt * Math.PI / 180, P = persp(FOV, asp, 1, 200), pts = corners();
      let lo = 4, hi = 160, cz = 0, best = null;
      for (let k = 0; k < 26; k++) {
        const d = (lo + hi) / 2;
        let ok = true, m, e;
        for (let j = 0; j < 4; j++) { // kéo tâm nhìn để khoảng trống trên dưới bằng nhau
          e = [0, Math.sin(t) * d, Math.cos(t) * d + cz]; m = mul(P, look(e, [0, 0, cz], t > 1.5 ? [0, 0, -1] : [0, 1, 0]));
          let a = 9, b = -9; pts.forEach((p) => { const q = proj(m, p); a = Math.min(a, q[1]); b = Math.max(b, q[1]); });
          cz -= (a + b) / 2 * d * Math.tan(FOV / 2) / Math.max(0.5, Math.sin(t));
        }
        pts.forEach((p) => { const q = proj(m, p); if (Math.abs(q[0]) > 0.985 || Math.abs(q[1]) > 0.985) ok = false; });
        if (ok) { hi = d; best = [m, e]; } else lo = d;
      }
      return best;
    }
    // Tỷ lệ cao / rộng vừa khít bàn ở độ nghiêng hiện tại.
    function ratio() {
      let lo = 0.4, hi = 1.6;
      for (let k = 0; k < 12; k++) { const r = (lo + hi) / 2, c = camera(1 / r); let mx = 0; corners().forEach((p) => { mx = Math.max(mx, Math.abs(proj(c[0], p)[0])); }); if (mx > 0.965) hi = r; else lo = r; }
      return (lo + hi) / 2;
    }
    function resize(w, h, d) {
      W = w; H = h; const dpr = d || Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const c = camera(w / h); vp = c[0]; eye = c[1];
    }
    const COL = game === 'cv' ? [rgb('#f4dfb4'), rgb('#4a2a1c')] : game === 'ct' ? [rgb('#f3cf94'), rgb('#e0ad6b')] : [rgb('#101113'), rgb('#f4f1e8')];
    const ROT = { 2: -0.42 };
    function draw(f) {
      last = f;
      if (lost || dead || !vp) return;
      const by = {}, ao = [], marks = [];
      f.pieces.forEach((p) => {
        const k = game === 'cv' ? 'p' + p.t : game === 'ct' ? 'disc' : 'stone', c = COL[p.c], X = p.x - OX, Z = p.y - OZ, h = (p.h || 0) * 0.55, s = p.s || 1, al = p.a == null ? 1 : p.a;
        const jit = game === 'vy' ? ((p.id || 0) * 0.618 % 1 - 0.5) * 0.03 : 0;
        const list = al < 1 ? (by.ghost || (by.ghost = [])) : (by[k] || (by[k] = []));
        const row = [X + jit, h, Z + jit * 0.7, s, c[0], c[1], c[2], al, game === 'cv' ? (ROT[p.t] || 0) + (p.t === 2 && p.c ? 0 : 0) : p.r || 0, game === 'cv' ? 1 : game === 'ct' ? 2 : 0, game === 'ct' ? p.t - 1 + 8 * p.c : (p.id || 0) % 7, game === 'vy' ? (p.c ? 0.32 : 0.46) : game === 'cv' ? (p.c ? 0.26 : 0.3) : 0.36];
        if (al < 1) list.push([k, row]); else list.push.apply(list, row);
        const w = game === 'cv' ? 0.72 : 0.94;
        ao.push(X, Z, w * s * (1 + h * 0.5), 4, 0.06, 0.025, 0, 0.62 * al / (1 + h * 5), 0, 0, 0, 0);
      });
      const KIND = { sq: 0, dot: 1, ring: 2, glow: 3, box: 5, corner: 6, line: 7 }, over = [];
      f.marks.forEach((m) => { const c = raw(m.col); (m.top ? over : marks).push(m.x - OX, m.y - OZ, m.k === 'line' ? g.c : m.s || 1, KIND[m.k], c[0], c[1], c[2], m.a == null ? 1 : m.a, 0, 0, 0, 0); });
      Object.keys(by).forEach((k) => { if (k === 'ghost') return; const m = mesh(k); m.c = by[k].length / 12; gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(by[k]), gl.DYNAMIC_DRAW); });
      const keys = Object.keys(by).filter((k) => k !== 'ghost');
      // bóng đổ
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.sf); gl.viewport(0, 0, S.sz, S.sz); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      gl.useProgram(S.shp.p); gl.uniformMatrix4fv(S.shp.u.vp, false, S.lv);
      gl.disable(gl.CULL_FACE);
      keys.forEach((k) => { const m = mesh(k); gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, m.c); });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const use = (P, t) => { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.vp, false, vp); if (P.u.lv) gl.uniformMatrix4fv(P.u.lv, false, S.lv); if (P.u.eye) gl.uniform3fv(P.u.eye, eye); if (P.u.sun) gl.uniform3fv(P.u.sun, S.sun); if (P.u.shPx) gl.uniform1f(P.u.shPx, 1 / S.sz); if (P.u.sh) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.st); gl.uniform1i(P.u.sh, 1); } if (P.u.tx) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t || S.bt); gl.uniform1i(P.u.tx, 0); } };
      use(S.board, S.bt); gl.uniform3fv(S.board.u.side, rgb(game === 'cv' ? '#4a2a18' : game === 'ct' ? '#c08d4e' : '#d3a45c'));
      gl.bindVertexArray(S.bv); gl.drawElements(gl.TRIANGLES, S.bn, gl.UNSIGNED_SHORT, 0);
      const decals = (arr) => { if (!arr.length) return; use(S.mark); gl.enable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(S.qv); gl.bindBuffer(gl.ARRAY_BUFFER, S.qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, arr.length / 12); gl.depthMask(true); gl.disable(gl.BLEND); };
      decals(marks.concat(ao));
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      use(S.main, S.gt || S.bt);
      keys.forEach((k) => { const m = mesh(k); gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, m.c); });
      if (by.ghost) { gl.enable(gl.BLEND); by.ghost.forEach(([k, row]) => { const m = mesh(k); gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(row), gl.DYNAMIC_DRAW); gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, 1); }); gl.disable(gl.BLEND); }
      if (over.length) { gl.disable(gl.DEPTH_TEST); decals(over); gl.enable(gl.DEPTH_TEST); }
      gl.bindVertexArray(null);
    }
    // Điểm chạm (tọa độ trong khung) → chỗ trên mặt bàn, tính cả phần lẻ.
    function free(a, b) {
      const nx = a / W * 2 - 1, ny = 1 - b / H * 2, inv = (Y) => { // giao với mặt phẳng y = Y: giải hai phương trình của phép chiếu
        const m = vp, A1 = m[0] - nx * m[3], B1 = m[8] - nx * m[11], C1 = -((m[4] - nx * m[7]) * Y + m[12] - nx * m[15]), A2 = m[1] - ny * m[3], B2 = m[9] - ny * m[11], C2 = -((m[5] - ny * m[7]) * Y + m[13] - ny * m[15]), D = A1 * B2 - A2 * B1;
        return [(C1 * B2 - C2 * B1) / D, (A1 * C2 - A2 * C1) / D];
      };
      const p = inv(game === 'cv' ? 0 : 0.1);
      return { x: p[0] + OX, y: p[1] + OZ };
    }
    const where = (c, r, y) => { const q = proj(vp, [c - OX, y || 0, r - OZ]); return { x: (q[0] + 1) / 2 * W, y: (1 - q[1]) / 2 * H, w: q[2] }; };
    function pick(a, b) {
      const p = free(a, b), c = Math.round(p.x), r = Math.round(p.y), ok = c >= 0 && r >= 0 && c < g.c && r < g.r && Math.abs(p.x - c) < 0.62 && Math.abs(p.y - r) < 0.62;
      let hit = null, near = 1e9;
      if (game === 'cv' && last && tilt < 80) last.pieces.forEach((q) => { // chạm trúng thân quân cao
        const u = where(q.x, q.y, 0.05), v = where(q.x, q.y, HIGH[q.t]), k = where(q.x + 0.3, q.y, 0.3), rad = Math.abs(k.x - u.x);
        const t = Math.max(0, Math.min(1, ((b - u.y) * (v.y - u.y)) / ((v.y - u.y) * (v.y - u.y) || 1))), dx = Math.abs(a - (u.x + (v.x - u.x) * t)), dy = Math.abs(b - (u.y + (v.y - u.y) * t));
        if (dx < rad * (1 - t * 0.35) && dy < rad * 0.6 && u.w < near) { near = u.w; hit = { x: Math.round(q.x), y: Math.round(q.y) }; }
      });
      return ok || hit ? { x: ok ? c : -1, y: ok ? r : -1, piece: hit } : null;
    }
    const onLost = (e) => { e.preventDefault(); lost = true; }, onBack = () => { lost = false; init(); if (last) draw(last); };
    canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack);
    try { init(); } catch (e) { console.warn('Bàn 3D không chạy được, dùng bàn phẳng:', e.message); return null; }
    return {
      kind: '3d', resize, ratio, draw, pick, free, where,
      set(k, v) { if (k === 'flip') { if (flip !== v) { flip = v; boardTex(); } } else if (k === 'viet') { viet = v; glyphTex(); } else if (k === 'tilt') tilt = v; else if (k === 'font') { boardTex(); glyphTex(); } },
      destroy() { dead = true; canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
      gl: gl, mul: mul,
      // Chụp từng quân cờ vua nhìn ngang thành ảnh nhỏ, cho bàn phẳng và khay quân bị bắt.
      shot(t, c, px) {
        canvas.width = canvas.height = px; W = H = px; tilt = 24;
        const el = 0.6, e = [0, 0.55 + 5.2 * Math.sin(el), 5.2 * Math.cos(el)]; eye = e; vp = mul(persp((t > 4 ? 14.6 : 13.6) * Math.PI / 180, 1, 1, 30), look(e, [0, 0.5 + (HIGH[t] - 1) * 0.34, 0], [0, 1, 0]));
        const bn = S.bn, sv = S.lv; S.bn = 0; S.lv = mul(ortho(1.6, 1, 40), look([S.sun[0] * 18, S.sun[1] * 18, S.sun[2] * 18], [0, 0, 0], [0, 0, -1]));
        const m = mesh('p' + t); gl.bindFramebuffer(gl.FRAMEBUFFER, S.sf); gl.viewport(0, 0, S.sz, S.sz); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); void m;
        draw({ pieces: [{ t: t, c: c, x: OX, y: OZ, s: t === 1 ? 1.14 : t === 6 ? 0.92 : t === 5 ? 0.96 : 1 }], marks: [], solo: true }); S.bn = bn; S.lv = sv;
        const out = document.createElement('canvas'); out.width = out.height = px; out.getContext('2d').drawImage(canvas, 0, 0); return out;
      },
    };
  }
  let sprites = null;
  function chessSprites() {
    if (sprites) return sprites;
    const cv = document.createElement('canvas'), r = create(cv, 'cv', 8, { keep: true });
    if (!r) return null;
    sprites = {};
    for (let c = 0; c < 2; c++) for (let t = 1; t <= 6; t++) sprites[t + 8 * c] = r.shot(t, c, 192);
    r.destroy();
    return sprites;
  }
  VST.duel3d = { create, chessSprites, MODEL };
})();
