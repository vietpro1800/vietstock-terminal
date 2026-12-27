/* Đế Chế Việt (tên cũ Dựng Nước) — vẽ trận đấu bằng WebGL: nền đất vẽ bằng shader, quân và nhà là ảnh dựng sẵn từ mô hình (dn-models.js) gom vào vài tấm lớn.
   Chỉ đọc trận, không bao giờ sửa trận. */
(function (root) {
  'use strict';
  const DN = root.DN, D = DN.data, X = DN.sim, A = DN.art, MD = DN.models, S = X.S, HW = A.HW, HH = A.HH;
  const VS_T = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';
  const FS_T = `precision highp float;varying vec2 v;uniform vec2 res,cam;uniform float zoom,N,time;uniform sampler2D terr,fog,noi;
float ty(vec2 q){q=clamp(q,vec2(0.),vec2(N-1.));return floor(texture2D(terr,(q+.5)/N).r*255./30.+.5);}
vec3 col(float t,vec2 p){
 float a=texture2D(noi,p*.031).r,b=texture2D(noi,p*.17+.3).g,c=texture2D(noi,p*.9).b;
 if(t<.5)return mix(vec3(.30,.40,.15),vec3(.43,.51,.21),a*.75+b*.35)*(.86+.24*c);
 if(t<1.5)return mix(vec3(.52,.47,.25),vec3(.64,.55,.33),a*.7+b*.4)*(.86+.24*c);
 if(t<2.5)return mix(vec3(.74,.65,.43),vec3(.84,.76,.54),b)*(.9+.16*c);
 if(t<3.5)return mix(vec3(.23,.29,.11),vec3(.35,.33,.16),a*.5+b*.6)*(.8+.34*c);
 float w=texture2D(noi,p*.11+vec2(time*.012,time*.008)).r,w2=texture2D(noi,p*.23-vec2(time*.017,-time*.011)).g,g=smoothstep(.62,.8,(w+w2)*.62);
 if(t<4.5)return mix(vec3(.36,.52,.47),vec3(.47,.60,.50),b)+g*.09;
 if(t<5.5)return mix(vec3(.11,.33,.45),vec3(.17,.41,.52),w)+g*.13;
 return mix(vec3(.06,.22,.36),vec3(.09,.28,.42),w)+g*.09;}
void main(){vec2 s=vec2(v.x,-v.y)*res*.5/zoom+cam;vec2 p=vec2(s.x/64.+s.y/32.,s.y/32.-s.x/64.);
 if(p.x<0.||p.y<0.||p.x>N||p.y>N){gl_FragColor=vec4(0.02,0.02,0.025,1.);return;}
 float f=texture2D(fog,p/N).r;if(f<.03){gl_FragColor=vec4(0.02,0.02,0.025,1.);return;}
 vec2 n=vec2(texture2D(noi,p*.21).r,texture2D(noi,p*.21+.5).g)-.5+(vec2(texture2D(noi,p*.83).b,texture2D(noi,p*.83+.4).r)-.5)*.4;
 vec2 q=p-.5+n*.85,i=floor(q),r=q-i;r=smoothstep(.22,.78,r);
 float a=ty(i),b=ty(i+vec2(1,0)),c=ty(i+vec2(0,1)),d=ty(i+vec2(1,1));vec3 k;float sh=0.;
 if(a==b&&b==c&&c==d)k=col(a,p);else{k=mix(mix(col(a,p),col(b,p),r.x),mix(col(c,p),col(d,p),r.x),r.y);
  float w=mix(mix(step(4.5,a),step(4.5,b),r.x),mix(step(4.5,c),step(4.5,d),r.x),r.y);sh=smoothstep(.32,.5,w)*(1.-smoothstep(.5,.72,w));k+=sh*(.16+.1*sin(time*1.6+p.x*2.+p.y));}
 gl_FragColor=vec4(k*(f<.45?f/.45*.5:.5+(f-.45)/.55*.5),1.);}`;
  const VS_S = 'attribute vec2 p;attribute vec2 uv;attribute vec4 c;attribute float k;uniform vec2 res;varying vec2 u;varying vec4 q;varying float t;void main(){u=uv;q=c;t=k;gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0.,1.);}';
  const FS_S = 'precision mediump float;varying vec2 u;varying vec4 q;varying float t;uniform sampler2D s0,s1,s2,s3,s4,s5,s6,s7;void main(){vec4 c;if(t<.5)c=texture2D(s0,u);else if(t<1.5)c=texture2D(s1,u);else if(t<2.5)c=texture2D(s2,u);else if(t<3.5)c=texture2D(s3,u);else if(t<4.5)c=texture2D(s4,u);else if(t<5.5)c=texture2D(s5,u);else if(t<6.5)c=texture2D(s6,u);else c=texture2D(s7,u);gl_FragColor=vec4(c.rgb*q.rgb*c.a*q.a,c.a*q.a);}';
  const AT = 2048;

  function View(canvas, w, me, opt) {
    opt = opt || {}; this.cv = canvas; this.w = w; this.me = me; this.cam = { x: 0, y: 0, z: 1 }; this.sel = new Set(); this.pos = new Map(); this.fx = []; this.seen = new Map(); this.ghost = null; this.box = null; this.marks = []; this.t0 = performance.now(); this.stepAt = 0; this.stepMs = 100; this.fogA = null; this.full = !!opt.full;
    this.dpr = Math.min(2, root.devicePixelRatio || 1); this.q = opt.q || (this.dpr > 1.6 ? 1.7 : this.dpr > 1.1 ? 1.4 : 1.2);
    const gl = this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep }) || canvas.getContext('experimental-webgl'); 
    if (!gl) { this.c2 = canvas.getContext('2d'); if (!this.c2) throw new Error('Trình duyệt này không vẽ được trò chơi.'); this.dpr = 1; this.q = 1.2; this.init2(); this.sync(); this.resize(); return; }
    this.lost = false; canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; });
    this.init(); this.sync(); this.resize();
  }
  const V = View.prototype;
  function noise() {
    const nz = new Uint8Array(256 * 256 * 3); const nv = (x, y, c, s) => { const g = 256 / c, X0 = Math.floor(x / c), Y0 = Math.floor(y / c), fx = x / c - X0, fy = y / c - Y0, h = (a, b) => A.h2((a % g) + s * 97, (b % g) + s * 31), sm = (t) => t * t * (3 - 2 * t), u = sm(fx), v = sm(fy); return (h(X0, Y0) * (1 - u) + h(X0 + 1, Y0) * u) * (1 - v) + (h(X0, Y0 + 1) * (1 - u) + h(X0 + 1, Y0 + 1) * u) * v; };
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) for (let c = 0; c < 3; c++) nz[(y * 256 + x) * 3 + c] = 255 * (nv(x, y, 32, c + 1) * 0.5 + nv(x, y, 16, c + 5) * 0.25 + nv(x, y, 8, c + 9) * 0.15 + nv(x, y, 4, c + 13) * 0.1);
    return nz;
  }
  V.init = function () {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); return o; }, pr = (a, b) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, a)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, b)); gl.linkProgram(p); return p; };
    this.pt = pr(VS_T, FS_T); this.ps = pr(VS_S, FS_S); const U = (p, l) => { const o = {}; l.forEach((n) => { o[n] = gl.getUniformLocation(p, n); }); return o; };
    this.ut = U(this.pt, ['res', 'cam', 'zoom', 'N', 'time', 'terr', 'fog', 'noi']); this.us = U(this.ps, ['res', 's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']);
    this.bq = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bq); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); this.aT = gl.getAttribLocation(this.pt, 'p');
    this.MAX = 6000; this.vb = gl.createBuffer(); this.ib = gl.createBuffer(); this.va = new Float32Array(this.MAX * 4 * 6); this.vc = new Uint8Array(this.va.buffer); const ix = new Uint16Array(this.MAX * 6); for (let i = 0; i < this.MAX; i++) { const o = i * 4; ix.set([o, o + 1, o + 2, o, o + 2, o + 3], i * 6); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.va.byteLength, gl.DYNAMIC_DRAW);
    this.aS = ['p', 'uv', 'c', 'k'].map((n) => gl.getAttribLocation(this.ps, n)); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const N = this.w.N, tex = (u, f) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    this.mkTex = tex; this.tTerr = tex(8 % this.units(), gl.NEAREST); const td = new Uint8Array(N * N); for (let i = 0; i < td.length; i++) td[i] = this.w.terr[i] * 30; gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, td);
    this.tFog = tex(0, gl.LINEAR); this.fogB = new Uint8Array(N * N); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.fogB); this.fogA = null;
    const nz = noise();
    this.tNoi = tex(0, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 256, 256, 0, gl.RGB, gl.UNSIGNED_BYTE, nz);
    this.atl = []; this.spr = new Map(); this.want = new Map(); this.newAtlas(); this.basics();
  };
  V.units = function () { return 8; };
  V.newAtlas = function () { const gl = this.gl, t = this.mkTex(0, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, AT, AT, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.atl.push({ t: t, x: 0, y: 0, h: 0 }); return this.atl.length - 1; };
  V.alloc = function (w, h) {
    let i = this.atl.length - 1, a = this.atl[i]; w += 2; h += 2; if (a.x + w > AT) { a.x = 0; a.y += a.h; a.h = 0; }
    if (a.y + h > AT) { if (this.atl.length >= 8) { // đầy: bỏ hết ảnh cũ, dựng lại dần những ảnh đang cần
      this.atl.forEach((q) => { q.x = q.y = q.h = 0; }); this.atl.forEach((q, k) => { if (k) this.gl.deleteTexture(q.t); }); this.atl.length = 1; this.spr.clear(); this.basics(); i = 0; a = this.atl[0]; } else { i = this.newAtlas(); a = this.atl[i]; } if (a.x + w > AT) { a.x = 0; a.y += a.h; a.h = 0; } }
    const r = [i, a.x + 1, a.y + 1]; a.x += w; if (h > a.h) a.h = h; return r;
  };
  V.add = function (key, im, q) {
    if (this.c2) { const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.d.buffer, im.d.byteOffset, im.w * im.h * 4), im.w, im.h), 0, 0); const s = { cv: c, w: im.w / q, h: im.h / q, ox: im.ox / q, oy: im.oy / q, u0: 0, v0: 0, u1: 1, v1: 1, flat: key[0] === '_' }; this.spr.set(key, s); return s; }
    const p = this.alloc(im.w, im.h), gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.atl[p[0]].t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0); gl.texSubImage2D(gl.TEXTURE_2D, 0, p[1], p[2], im.w, im.h, gl.RGBA, gl.UNSIGNED_BYTE, im.d instanceof Uint8Array ? im.d : new Uint8Array(im.d.buffer));
    const s = { a: p[0], u0: p[1] / AT, v0: p[2] / AT, u1: (p[1] + im.w) / AT, v1: (p[2] + im.h) / AT, w: im.w / q, h: im.h / q, ox: im.ox / q, oy: im.oy / q }; this.spr.set(key, s); return s;
  };
  // Vài hình cơ bản: chấm trắng, vòng chọn, đốm mềm.
  V.basics = function () {
    const mk = (n, f) => { const d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = f((x + 0.5) / n * 2 - 1, (y + 0.5) / n * 2 - 1), o = (y * n + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.max(0, Math.min(255, a * 255)); } return { w: n, h: n, ox: n / 2, oy: n / 2, d: d }; };
    this.white = this.add('_w', mk(4, () => 1), 1); this.white.u0 = this.white.u1 = (this.white.u0 + this.white.u1) / 2; this.white.v0 = this.white.v1 = (this.white.v0 + this.white.v1) / 2;
    this.add('_ring', mk(64, (x, y) => { const r = Math.sqrt(x * x + y * y); return Math.max(0, 1 - Math.abs(r - 0.88) * 14); }), 1); this.add('_soft', mk(32, (x, y) => { const r = Math.sqrt(x * x + y * y); return Math.max(0, 1 - r) * 0.9; }), 1); this.add('_dot', mk(16, (x, y) => (1 - Math.sqrt(x * x + y * y)) * 6), 1);
  };
  const rot = (m, dir) => { if (!dir) return m; const a = dir * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); m.t.forEach((t) => { for (let i = 0; i < 6; i++) { const p = t[i]; t[i] = [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; } }); return m; };
  View.rot = rot;
  V.get = function (key, fn) { const s = this.spr.get(key); if (s) return s; if (!this.want.has(key)) this.want.set(key, fn); return null; };
  V.build = function (ms) { const t = performance.now(); for (const [k, fn] of this.want) { this.want.delete(k); if (!this.spr.has(k)) this.add(k, fn(), this.q); if (performance.now() - t > ms) break; } if (this.want.size > 400) this.want.clear(); };

  V.resize = function () { const c = this.cv, r = c.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * this.dpr)), H = Math.max(1, Math.round(r.height * this.dpr)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } this.W = W; this.H = H; };
  // Đổi toạ độ: ô ↔ điểm trên bản vẽ ↔ điểm màn hình (css).
  V.toScreen = function (x, y) { const z = this.cam.z * this.dpr; return [((x - y) * HW - this.cam.x) * z + this.W / 2, ((x + y) * HH - this.cam.y) * z + this.H / 2]; };
  V.toTile = function (sx, sy) { const r = this.cv.getBoundingClientRect(), z = this.cam.z * this.dpr, ix = ((sx - r.left) * this.dpr - this.W / 2) / z + this.cam.x, iy = ((sy - r.top) * this.dpr - this.H / 2) / z + this.cam.y; return [ix / (2 * HW) + iy / (2 * HH), iy / (2 * HH) - ix / (2 * HW)]; };
  V.center = function (x, y) { this.cam.x = (x - y) * HW; this.cam.y = (x + y) * HH; this.clamp(); };
  V.clamp = function () { const N = this.w.N, c = this.cam; let x = (c.x / HW + c.y / HH) / 2, y = (c.y / HH - c.x / HW) / 2; x = Math.max(0, Math.min(N, x)); y = Math.max(0, Math.min(N, y)); c.x = (x - y) * HW; c.y = (x + y) * HH; };
  V.zoomAt = function (f, sx, sy) { const a = this.toTile(sx, sy); this.cam.z = Math.max(0.35, Math.min(2.2, this.cam.z * f)); const b = this.toTile(sx, sy); this.cam.x += (a[0] - a[1] - b[0] + b[1]) * HW; this.cam.y += (a[0] + a[1] - b[0] - b[1]) * HH; this.clamp(); };

  // Gọi sau mỗi nhịp của trận: ghi lại vị trí để vẽ mượt giữa hai nhịp, và các sự kiện.
  V.sync = function () {
    const w = this.w, P = this.pos; for (const u of w.U) { const p = P.get(u.i); if (p) { p.x0 = p.x1; p.y0 = p.y1; p.x1 = u.x; p.y1 = u.y; p.k = w.t; if (Math.abs(p.x1 - p.x0) + Math.abs(p.y1 - p.y0) > 3 * S) { p.x0 = p.x1; p.y0 = p.y1; } const mv = Math.abs(p.x1 - p.x0) + Math.abs(p.y1 - p.y0); p.s = mv; p.g += mv; } else P.set(u.i, { x0: u.x, y0: u.y, x1: u.x, y1: u.y, k: w.t, s: 0, g: 0 }); }
    if (w.t % 50 === 0) for (const [i, p] of P) if (p.k !== w.t) P.delete(i);
    for (const e of w.ev) this.event(e); this.work();
    if (w.t % 3 === 0 || !this.seenT) { this.seenT = 1; this.remember(); }
    this.fogDirty = true; this.stepAt = performance.now();
  };
  V.vis = function (q) { return this.full || X.sees(this.w, this.me, q); };
  // Nhà địch đã thấy: nhớ hình lần cuối khi bị sương che.
  V.remember = function () { const w = this.w, N = w.N, M = this.seen; for (const b of w.B) { if (b.p === this.me) { M.delete(b.i); continue; } if (this.full || X.seesE(w, this.me, b)) M.set(b.i, { i: b.i, k: 'b', t: b.t, p: b.p, x: b.x, y: b.y, sz: b.sz, ok: b.ok, pr: b.pr, hp: b.hp, age: w.pl[b.p].age, twr: X.v(w.pl[b.p], 'twr'), wal: X.v(w.pl[b.p], 'wal') }); } for (const [i, b] of M) if (!w.E[i] || w.E[i].p === this.me) { let s = false; for (let y = 0; y < b.sz && !s; y++) for (let x = 0; x < b.sz; x++) if (this.vis((b.y + y) * N + b.x + x)) { s = true; break; } if (s) M.delete(i); } };
  V.event = function (e) {
    const w = this.w, now = performance.now(), at = (x, y) => this.vis(X.tile(w, x, y));
    switch (e[0]) {
      case 'die': if (at(e[4], e[5])) this.fx.push({ k: 'corpse', t: e[2], p: e[3], x: e[4] / S, y: e[5] / S, d: e[6], lv: e[7], t0: now, len: D.U[e[2]].food ? 900 : D.U[e[2]].water ? 2200 : 14000 }); break;
      case 'fall': if (this.vis((e[5] + (e[6] >> 1)) * w.N + e[4] + (e[6] >> 1)) || e[3] === this.me) { if (e[2] !== 'farm') this.fx.push({ k: 'rubble', x: e[4], y: e[5], sz: e[6], t0: now, len: 25000 }); for (let i = 0; i < e[6] * 9; i++) this.puff(e[4] + Math.random() * e[6], e[5] + Math.random() * e[6], 0.1, '#8d7f68', 1400 + Math.random() * 900, 26); } break;
      case 'boom': if (at(e[1], e[2])) for (let i = 0; i < 8; i++) this.puff(e[1] / S + (Math.random() - 0.5) * 0.7, e[2] / S + (Math.random() - 0.5) * 0.7, 0.05, '#9a8a6c', 700, 16); break;
      case 'clash': if (at(e[1], e[2])) this.chip(e[1] / S, e[2] / S, 0.55, '#ffe6a8', 3); break;
      case 'gone': if (e[2] === 'tree') this.fx.push({ k: 'stump', x: e[3], y: e[4], t0: now, len: 40000 }); break;
      case 'conv': for (let i = 0; i < 12; i++) this.puff(e[4] / S + (Math.random() - 0.5) * 0.7, e[5] / S + (Math.random() - 0.5) * 0.7, Math.random(), '#ffe27a', 1100, 9, 1); break;
      case 'built': { const b = w.E[e[2]]; if (b && e[1] === this.me) for (let i = 0; i < b.sz * 5; i++) this.puff(b.x + Math.random() * b.sz, b.y + Math.random() * b.sz, 0.1, '#cbb98f', 800, 14); break; }
      default:
    }
    if (this.fx.length > 700) this.fx.splice(0, this.fx.length - 700);
  };
  // Mảnh vụn văng ra khi chặt, đào, xây, trúng đòn: bay lên rồi rơi.
  V.chip = function (x, y, z, c, n) { for (let i = 0; i < n; i++) this.fx.push({ k: 'chip', x: x, y: y, z: z, c: A.hex(c), t0: performance.now(), len: 420 + Math.random() * 260, r: 0.1 + Math.random() * 0.1, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, vz: 1.3 + Math.random() }); };
  const CHIP = { tree: '#d9a765', stone: '#d3d8de', gold: '#ffdf5e', berry: '#c94b52', farm: '#d8c25a', build: '#e3c896', sfish: '#d5efff', dfish: '#d5efff', meat: '#c8574a' };
  V.work = function () {
    const w = this.w; if (!this.shown || w.t === this.wkT) return; this.wkT = w.t;
    for (const q of this.shown) { const u = q[0]; if (!u.an || (u.t !== 'vil' && u.t !== 'fish') || (w.t + u.i) % 7) continue; const o = u.o, k = o.k === 'build' ? 'build' : o.k === 'gather' ? o.rt : ''; if (!CHIP[k]) continue; const e = w.E[o.id], c = e ? X.cxy(e) : [u.x, u.y], dx = c[0] - u.x, dy = c[1] - u.y, l = Math.sqrt(dx * dx + dy * dy) || 1, m = Math.min(l, 480) / l; this.chip((u.x + dx * m) / S, (u.y + dy * m) / S, k === 'farm' || k === 'berry' ? 0.15 : 0.35, CHIP[k], 3); }
    if (w.t % 5 === 0) for (const b of w.B) { if (!b.ok || (b.t !== 'tc' && b.t !== 'house') || (w.t / 5 + b.i) % 4 || !this.vis(b.y * w.N + b.x)) continue; const p = this.toScreen(b.x, b.y); if (p[0] < -60 || p[1] < -60 || p[0] > this.W + 60 || p[1] > this.H + 60 || b.i % 3 === 2) continue; this.puff(b.x + b.sz * 0.45, b.y + b.sz * 0.45, b.sz * 0.62, '#efece6', 2600, 11); }
  };
  V.puff = function (x, y, z, c, len, r, glow) { this.fx.push({ k: 'puff', x: x, y: y, z: z, c: A.hex(c), t0: performance.now(), len: len, r: r, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, g: glow }); };
  V.mark = function (x, y, c) { this.marks.push({ x: x, y: y, c: A.hex(c || '#7dff7a'), t0: performance.now() }); };

  // ---------- Hàng đợi vẽ ----------
  V.quad = function (s, x, y, w, h, c, a, u0, v0, u1, v1) { if (this.c2) { this.quad2(s, x, y, w, h, c, a); return; } if (this.n >= this.MAX) this.flush(); const F = this.va, B = this.vc, o = this.n * 24; const X4 = [x, x + w, x + w, x], Y4 = [y, y, y + h, y + h], Ux = [u0, u1, u1, u0], Vy = [v0, v0, v1, v1]; const r = c ? c[0] : 255, g = c ? c[1] : 255, b = c ? c[2] : 255, l = a == null ? 255 : a * 255; for (let i = 0; i < 4; i++) { const q = o + i * 6, z = q * 4 + 16; F[q] = X4[i]; F[q + 1] = Y4[i]; F[q + 2] = Ux[i]; F[q + 3] = Vy[i]; B[z] = r; B[z + 1] = g; B[z + 2] = b; B[z + 3] = l; F[q + 5] = s.a; } this.n++; };
  // Vẽ ảnh s, gốc ở (x, y) ô, cao z.
  V.put = function (s, x, y, z, c, a, k) { const Z = this.cam.z * this.dpr, m = k || 1, sx = ((x - y) * HW - this.cam.x) * Z + this.W / 2, sy = ((x + y) * HH - (z || 0) * A.ZH - this.cam.y) * Z + this.H / 2; this.quad(s, sx - s.ox * Z * m, sy - s.oy * Z * m, s.w * Z * m, s.h * Z * m, c, a, s.u0, s.v0, s.u1, s.v1); };
  V.rect = function (x, y, w, h, c, a) { const s = this.white; this.quad(s, x, y, w, h, c, a, s.u0, s.v0, s.u0, s.v0); };
  V.line = function (x0, y0, x1, y1, r, c, a) { if (this.c2) { const g = this.c2; g.globalAlpha = a == null ? 1 : a; g.strokeStyle = 'rgb(' + c + ')'; g.lineWidth = r * 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1; return; } if (this.n >= this.MAX) this.flush(); const dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l * r, ny = dx / l * r, s = this.white, F = this.va, B = this.vc, o = this.n * 24, X4 = [x0 + nx, x1 + nx, x1 - nx, x0 - nx], Y4 = [y0 + ny, y1 + ny, y1 - ny, y0 - ny]; for (let i = 0; i < 4; i++) { const q = o + i * 6, z = q * 4 + 16; F[q] = X4[i]; F[q + 1] = Y4[i]; F[q + 2] = s.u0; F[q + 3] = s.v0; B[z] = c[0]; B[z + 1] = c[1]; B[z + 2] = c[2]; B[z + 3] = (a == null ? 1 : a) * 255; F[q + 5] = s.a; } this.n++; };
  V.flush = function () {
    if (!this.n) return; const gl = this.gl; gl.useProgram(this.ps); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform2f(this.us.res, this.W, this.H); for (let i = 0; i < 8; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.atl[Math.min(i, this.atl.length - 1)].t); gl.uniform1i(this.us['s' + i], i); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.va.subarray(0, this.n * 24)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); const a = this.aS; a.forEach((q) => gl.enableVertexAttribArray(q)); gl.vertexAttribPointer(a[0], 2, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(a[1], 2, gl.FLOAT, false, 24, 8); gl.vertexAttribPointer(a[2], 4, gl.UNSIGNED_BYTE, true, 24, 16); gl.vertexAttribPointer(a[3], 1, gl.FLOAT, false, 24, 20); gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0); a.forEach((q) => gl.disableVertexAttribArray(q)); this.n = 0;
  };

  // ---------- Ảnh theo trạng thái ----------
  const color = (w, p) => (D.COLORS[w.pl[p] ? w.pl[p].color : 0] || D.COLORS[0]).c;
  V.unitSprite = function (u, an, f, d, lv, ex, exk) {
    const w = this.w, c = D.U[u.t].wild && u.t !== 'relic' ? '#888888' : color(w, u.p), k = 'u' + u.t + lv + an + f + 'd' + d + c + (exk || ''), q = this.q, sh = !D.U[u.t].water;
    return this.get(k, () => A.render(rot(MD.unit(u.t, lv, an, f, ex), d), q, c, sh)) || this.spr.get('u' + u.t + lv + 'idle0d' + d + c + (exk || '')) || this.get('u' + u.t + lv + 'idle0d' + d + c, () => A.render(rot(MD.unit(u.t, lv, 'idle', 0, {}), d), q, c, sh));
  };
  V.bldSprite = function (b, now) {
    const w = this.w, c = color(w, b.p), age = b.age || w.pl[b.p].age, q = this.q; const twr = (b.twr != null ? b.twr : X.v(w.pl[b.p], 'twr')) + 1, wal = (b.wal != null ? b.wal : X.v(w.pl[b.p], 'wal')) + 1;
    if (!b.ok && b.t !== 'ruin') { const st = Math.min(2, Math.floor(b.pr / (D.B[b.t].bt * 1000) * 3)), k = 's' + (['wall', 'gate', 'tower'].indexOf(b.t) >= 0 ? 'w' : b.t === 'farm' ? 'f' : b.t === 'dock' ? 'd' : 'b') + b.sz + st; return this.get(k, () => A.render(MD.site(b.t, b.sz, st), q, c, 1)); }
    let ex = null, k = 'b' + b.t + c;
    if (b.t === 'wall') { const n = this.wallMask(b); ex = { lv: Math.min(3, wal), n: n, post: (b.x * 3 + b.y * 5) % 5 === 0 }; k += n + 'l' + ex.lv + (ex.post ? 'p' : ''); } else if (b.t === 'gate') { const N = w.N, h = (x, y) => { const e = w.E[w.occ[y * N + x]]; return e && e.k === 'b' && (e.t === 'wall' || e.t === 'gate' || e.t === 'tower'); }; const vert = h(b.x, b.y - 1) || h(b.x, b.y + 1); let open = false; X.near(w, b.x * S + 512, b.y * S + 512, 1200, (u) => { if (u.p && w.pl[u.p].team === w.pl[b.p].team) open = true; }); ex = { lv: Math.min(3, wal), vert: vert, open: open }; k += (vert ? 'v' : 'h') + (open ? 'o' : 'c') + ex.lv; } else if (b.t === 'tower') { ex = { lv: Math.min(4, twr) }; k += ex.lv; } else if (b.t === 'farm') { const g = Math.max(0, Math.min(4, Math.ceil((b.food == null ? 260 : b.food) / 65))); ex = { g: g / 4 }; k = 'farm' + g; } else if (b.t === 'house') { ex = { v: b.i & 1 }; k += age + (age === 1 ? 'v' + (b.i & 1) : ''); } else if (b.t === 'ruin') { ex = { own: b.p > 0 }; k += b.p; } else if (b.t !== 'wonder') k += age;
    void now; return this.get(k, () => A.render(MD.building(b.t, b.t === 'wonder' ? 4 : age, ex), q, c, b.t !== 'farm')) || this.any('b' + b.t + c);
  };
  V.any = function (pre) { for (const [k, s] of this.spr) if (k.startsWith(pre)) return s; return null; };
  V.wallMask = function (b) { const w = this.w, N = w.N; let n = 0; const Q = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]], h = (x, y) => { if (x < 0 || y < 0 || x >= N || y >= N) return false; const e = w.E[w.occ[y * N + x]]; return !!e && e.k === 'b' && (e.t === 'wall' || e.t === 'gate' || e.t === 'tower'); }; Q.forEach((q, i) => { if (!h(b.x + q[0], b.y + q[1])) return; if (i > 3 && (h(b.x + q[0], b.y) || h(b.x, b.y + q[1]))) return; n |= 1 << i; }); return n; };

  // ---------- Một khung hình ----------
  V.draw = function (now) {
    if (this.lost) return; if (this.c2) { this.draw2(now); return; } const gl = this.gl, w = this.w, N = w.N, me = this.me, Z = this.cam.z * this.dpr; this.resize(); this.n = 0; gl.viewport(0, 0, this.W, this.H); const al = Math.max(0, Math.min(1, (now - this.stepAt) / this.stepMs)); this.al = al;
    this.fog(now);
    gl.disable(gl.BLEND); gl.useProgram(this.pt); const u = this.ut; gl.uniform2f(u.res, this.W, this.H); gl.uniform2f(u.cam, this.cam.x, this.cam.y); gl.uniform1f(u.zoom, Z); gl.uniform1f(u.N, N); gl.uniform1f(u.time, (now - this.t0) / 1000 % 1000);
    [['terr', this.tTerr], ['fog', this.tFog], ['noi', this.tNoi]].forEach((q, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, q[1]); gl.uniform1i(u[q[0]], i); }); gl.bindBuffer(gl.ARRAY_BUFFER, this.bq); gl.enableVertexAttribArray(this.aT); gl.vertexAttribPointer(this.aT, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(this.aT);

    this.scene(now, al);
  };
  V.scene = function (now, al) {
    const w = this.w, N = w.N, me = this.me, Z = this.cam.z * this.dpr;
    // vùng nhìn thấy, tính bằng u = x - y, v = x + y
    const hw = this.W / 2 / Z, hh = this.H / 2 / Z, u0 = Math.floor((this.cam.x - hw) / HW) - 3, u1 = Math.ceil((this.cam.x + hw) / HW) + 3, v0 = Math.floor((this.cam.y - hh) / HH) - 3, v1 = Math.ceil((this.cam.y + hh) / HH) + 7;
    const inV = (x, y, m) => { const a = x - y, b = x + y; return a > u0 - (m || 0) && a < u1 + (m || 0) && b > v0 - (m || 0) && b < v1 + (m || 0); };
    const L = [], sprD = [150, 150, 158], F = this.fogB; const lit = (q) => { const f = F[q]; return f > 200 ? null : f > 60 ? sprD : false; };
    const E = w.E, exp = this.full ? null : w.pl[me].exp;
    for (let v = v0; v <= v1; v++) for (let a = u0; a <= u1; a++) { if ((v + a) & 1) continue; const x = (v + a) >> 1, y = (v - a) >> 1; if (x < 0 || y < 0 || x >= N || y >= N) continue; const q = y * N + x, id = w.occ[q] || w.res2[q]; if (!id || (exp && !exp[q])) continue; const e = E[id]; if (e && e.k === 'r') L.push([x + y + 1, 0, e, q]); }
    const flat = []; const addB = (b, mem) => { if (!inV(b.x + b.sz / 2, b.y + b.sz / 2, b.sz + 2)) return; (b.t === 'farm' ? flat : L).push([b.x + b.y + b.sz, 1, b, mem]); };
    for (const b of w.B) if (b.p === me || (!this.full && this.seen.has(b.i) && X.seesE(w, me, b)) || this.full) addB(b, 0); for (const b of this.seen.values()) if (!this.full && !(E[b.i] && X.seesE(w, me, b))) addB(b, 1);
    for (const id of w.M) { const e = E[id]; if (e && inV(e.x, e.y) && (!exp || exp[e.y * N + e.x])) L.push([e.ox / S + e.oy / S - 0.4, 2, e, e.y * N + e.x]); }
    this.shown = [];
    for (const k of w.U) { if (k.inn) continue; const p = this.pos.get(k.i); if (!p) continue; const x = (p.x0 + (p.x1 - p.x0) * al) / S, y = (p.y0 + (p.y1 - p.y0) * al) / S; if (!inV(x, y, 1)) continue; if (k.p !== me && !this.vis(X.tile(w, k.x, k.y))) continue; this.shown.push([k, x, y]); L.push([x + y, 3, k, p, x, y]); }
    const FX = this.fx; let n = 0; for (let i = 0; i < FX.length; i++) { const f = FX[i]; if (now - f.t0 > f.len) continue; FX[n++] = f; if (f.k === 'puff' || f.k === 'chip') continue; if (inV(f.x, f.y, 3)) (f.k === 'corpse' && now - f.t0 < 900 ? L : flat).push([f.x + f.y + (f.sz || 0) - 0.3, 4, f]); } FX.length = n;
    const cmp = (a, b) => a[0] - b[0] || a[1] - b[1]; flat.sort(cmp); L.sort(cmp);
    for (const q of flat) this.item(q, now, lit, al);
    // vòng chọn nằm dưới chân
    const ring = this.spr.get('_ring'); for (const id of this.sel) { const e = E[id]; if (!e) continue; if (e.k === 'u') { const s = this.shown.find((q) => q[0] === e); if (s) { const r = D.U[e.t].r / S * 1.25 * 45 / 32; this.flatRing(ring, s[1], s[2], r, e.p === me ? [255, 255, 255] : [255, 120, 100]); } } else if (e.k === 'b') this.outline(e.x, e.y, e.sz, e.p === me ? [255, 255, 255] : [255, 120, 100], 0.9); else if (e.k === 'r') this.flatRing(ring, e.x + 0.5, e.y + 0.5, 0.65, [255, 240, 140]); }
    for (const m of this.marks) { const t = (now - m.t0) / 500; if (t < 1) this.flatRing(ring, m.x, m.y, 0.75 * (1 - t) + 0.1, m.c, 1 - t * 0.5); } this.marks = this.marks.filter((m) => now - m.t0 < 500);
    for (const q of L) this.item(q, now, lit, al);
    this.shots(now, al); this.puffs(now, inV); if (this.c2) this.shade2(); this.overlays(now); this.flush(); this.build(this.want.size > 60 ? 12 : 7);
  };
  V.flatRing = function (s, x, y, r, c, a) { const Z = this.cam.z * this.dpr, sx = ((x - y) * HW - this.cam.x) * Z + this.W / 2, sy = ((x + y) * HH - this.cam.y) * Z + this.H / 2, w = r * HW * Z, h = r * HH * Z; this.quad(s, sx - w, sy - h, w * 2, h * 2, c, a == null ? 1 : a, s.u0, s.v0, s.u1, s.v1); };
  V.outline = function (x, y, sz, c, a) { const P = [[x, y], [x + sz, y], [x + sz, y + sz], [x, y + sz]].map((p) => this.toScreen(p[0], p[1])), r = Math.max(1, this.dpr * 0.8); for (let i = 0; i < 4; i++) { const q = P[(i + 1) % 4]; this.line(P[i][0], P[i][1], q[0], q[1], r, c, a); } };
  V.fog = function (now) {
    const w = this.w, N = w.N, pl = w.pl[this.me], B = this.fogB; if (!this.fogA) { this.fogA = new Uint8Array(N * N); this.fogDirty = true; this.fogMove = true; B.fill(0); }
    if (this.fogDirty) { this.fogDirty = false; const T = this.fogA, al = []; w.pl.forEach((p, i) => { if (i && i !== this.me && p.team === pl.team && X.v(pl, 'sharev')) al.push(p); }); for (let i = 0; i < T.length; i++) { let v = this.full ? 255 : pl.vis[i] ? 255 : pl.exp[i] ? 116 : 0; if (v < 255 && al.length) for (const p of al) if (p.vis[i]) { v = 255; break; } T[i] = v; } this.fogMove = true; }
    if (!this.fogMove) return; let m = false; const T = this.fogA, dt = Math.min(60, now - (this.fogAt || now)), k = this.fogAt ? Math.max(6, dt * 0.6) : 999; this.fogAt = now; for (let i = 0; i < T.length; i++) { const d = T[i] - B[i]; if (d) { if (Math.abs(d) <= k) B[i] = T[i]; else { B[i] += d > 0 ? k : -k; m = true; } } } this.fogMove = m; if (this.c2) return; const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tFog); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.LUMINANCE, gl.UNSIGNED_BYTE, B);
  };
  V.item = function (it, now, lit, al) {
    const w = this.w, e = it[2], N = w.N, q = this.q; void al;
    if (it[1] === 0) {
      const c = lit(it[3]); if (c === false) return; let s;
      if (e.t === 'tree') { const v = A.h2(e.x * 3 + 1, e.y * 7 + 2) * 1000 | 0, t = w.terr[it[3]], kind = t === 2 ? 5 : t === 1 ? [5, 4, 1, 3, 1, 5][v % 6] : [0, 1, 2, 3, 0, 4][v % 6], n = kind + 6 * (v % 4); s = this.get('t' + n, () => A.render(MD.thing('tree', n, 0), q, null, 1)); if (s) { const sw = e.gt >= w.t - 2 ? Math.sin(now / 60) * 0.03 : 0; this.put(s, e.x + sw, e.y, 0, c); } return; }
      if (e.t === 'sfish' || e.t === 'dfish') { const f = Math.floor(now / 160 + e.i) % 8; s = this.get(e.t + f, () => A.render(MD.thing(e.t, 0, f), q, null, 0)); if (s) this.put(s, e.x, e.y, 0, c, 0.8); return; }
      const full = D.R[e.t].amt, k = e.amt > full * 0.66 ? 2 : e.amt > full * 0.33 ? 1 : 0, v = e.i % 3; s = this.get(e.t + k + 'v' + v, () => A.render(MD.thing(e.t, v, k), q, null, 1)); if (s) this.put(s, e.x, e.y, 0, c); return;
    }
    if (it[1] === 1) {
      const c = it[3] ? [150, 150, 158] : null, s = this.bldSprite(e, now); if (s) this.put(s, e.x, e.y, 0, c); if (it[3]) return;
      const st = w.pl[e.p].st[e.t], r = e.hp / st.hp; if (e.ok && r < 0.6 && e.t !== 'wall' && e.t !== 'farm' && e.t !== 'gate' && e.t !== 'ruin') { const n = r < 0.3 ? 3 : r < 0.45 ? 2 : 1, so = this.spr.get('_soft'); for (let i = 0; i < n * e.sz; i++) { const fx = e.x + 0.4 + A.h2(e.i, i) * (e.sz - 0.6), fy = e.y + 0.4 + A.h2(i, e.i) * (e.sz - 0.6), t = (now / 700 + A.h2(i, 7)) % 1; for (let j = 0; j < 3; j++) { const u = (t + j / 3) % 1; this.put(so, fx, fy, 0.5 + u * 0.7, u < 0.35 ? [255, 190, 60] : u < 0.65 ? [255, 100, 25] : [70, 65, 62], (1 - u) * 0.85, 0.75 - u * 0.25); } } }
      return;
    }
    if (it[1] === 2) { const c = lit(it[3]); if (c === false) return; const full = D.U[e.an].food, k = e.amt > full * 0.7 ? 1 : 0, s = this.get('meat' + e.an + k, () => A.render(MD.thing('meat', e.an, k), q, null, 1)); if (s) this.put(s, e.ox / S - 0.5, e.oy / S - 0.5, 0, c); return; }
    if (it[1] === 4) {
      const f = e, t = now - f.t0, a = Math.min(1, (f.len - t) / 1500);
      if (f.k === 'corpse') { const fr = Math.min(5, Math.floor(t / 110)); if (t > 6500 && !D.U[f.t].water && f.t !== 'stone' && f.t !== 'balls') { const s = this.get('bones', () => A.render(MD.thing('bones', 0, 0), q, null, 1)); if (s) this.put(s, f.x - 0.5, f.y - 0.5, 0, null, a); return; } const s = this.unitSprite({ t: f.t, p: f.p }, 'die', fr, f.d, f.lv, {}, ''); if (s) this.put(s, f.x, f.y, 0, null, a); } else if (f.k === 'rubble') { const s = this.get('rub' + f.sz, () => A.render(MD.rubble(f.sz), q, null, 0)); if (s) this.put(s, f.x, f.y, 0, null, a); } else if (f.k === 'stump') { const s = this.get('stump', () => A.render(MD.thing('stump', 0, 0), q, null, 1)); if (s) this.put(s, f.x, f.y, 0, lit(f.y * N + f.x) || null, a); }
      return;
    }
    // quân
    const p = it[3], x = it[4], y = it[5], t = e.t, lv = w.pl[e.p].st[t].lv; let an = 'idle', f = 0, ex = null, k = ''; const o = e.o, moving = p.s > 12;
    if (moving && !e.an) { an = 'walk'; f = Math.floor((p.g - p.s * (1 - this.al)) / (D.U[t].r > 400 ? 190 : 130)) % 8; } else if (e.an) {
      const ago = w.t - e.at + this.al; if (o.k === 'attack' || o.tg || o.k === 'attack') { const sp = Math.min(10, w.pl[e.p].st[t].rl), g = ago / sp; if (g < 1) { an = 'attack'; f = Math.floor(g * 6) % 6; } } else if (o.k === 'gather' || o.k === 'build') { an = 'work'; f = Math.floor((now / 130 + e.i * 3) % 6); } else if (o.k === 'conv') { an = 'attack'; f = Math.floor((now / 170) % 6); } }
    if (t === 'vil') { const wk = o.k === 'build' ? 'build' : o.k === 'attack' ? (o.hunt ? 'sfish' : 'fight') : o.k === 'gather' ? o.rt : ''; const ld = e.amt > 0 && o.k === 'gather' && o.s === 2 ? (e.src === 'meat' ? 'm' : e.res) : null; ex = { v: e.i % 3 === 0 ? 1 : 0, w: wk, load: ld }; k = ex.v + wk + (ld || ''); if (an === 'attack' && wk === 'sfish') { ex.w = 'fight'; } } else if (e.baby) { ex = { baby: 1 }; k = 'baby'; } else if (t === 'relic') { ex = { own: e.p > 0 }; k = 'o' + (e.p > 0 ? 1 : 0); an = 'idle'; f = 0; }
    const s = this.unitSprite(e, an, f, e.d, lv, ex, k); if (s) { const bob = D.U[t].water ? Math.sin(now / 700 + e.i) * 0.025 : 0; this.put(s, x, y, bob, e.ht && w.t - e.ht < 2 ? [255, 170, 160] : null); }
  };
  V.shots = function (now, al) {
    const w = this.w, Z = this.cam.z * this.dpr; for (const p of w.Pj) { const k = (w.t - p.t0 + al) / Math.max(1, p.t1 - p.t0); if (k > 1.05) continue; const x = (p.x0 + (p.x1 - p.x0) * k) / S, y = (p.y0 + (p.y1 - p.y0) * k) / S; if (!this.vis(X.tile(w, x * S, y * S))) continue; const d = Math.sqrt((p.x1 - p.x0) * (p.x1 - p.x0) + (p.y1 - p.y0) * (p.y1 - p.y0)) / S, h = (p.f === 's' ? 0.45 : 0.16) * d, zz = (q) => 0.55 + (p.h ? 1 : 0) * (1 - q) + 4 * h * q * (1 - q) - 0.35 * q; const at = (q) => { const a = (p.x0 + (p.x1 - p.x0) * q) / S, b = (p.y0 + (p.y1 - p.y0) * q) / S; return [((a - b) * HW - this.cam.x) * Z + this.W / 2, ((a + b) * HH - zz(q) * A.ZH - this.cam.y) * Z + this.H / 2]; };
      if (p.f === 's' || p.f === 'sling') { const key = p.f === 's' ? 'boulder' : 'pebble', s = this.get(key, () => A.render(MD.thing(key, 0, 0), this.q, null, 0)); if (s) this.put(s, x, y, zz(k)); this.put(this.spr.get('_soft'), x, y, 0, [0, 0, 0], 0.35, 0.4); } else { const a = at(k), b = at(Math.min(1, k + 0.02)), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1, n = (p.f === 'balls' ? 22 : 13) * Z; if (p.baby) { this.put(this.spr.get('_dot'), x, y, zz(k), [255, 255, 255]); } else this.line(a[0] - dx / l * n, a[1] - dy / l * n, a[0], a[1], (p.f === 'balls' ? 1.6 : 0.8) * Z, p.f === 'fire' ? [255, 170, 60] : p.f === 'balls' ? [120, 80, 45] : [235, 220, 180]); if (p.f === 'fire') this.put(this.spr.get('_soft'), x, y, zz(k), [255, 140, 30], 0.9, 0.35); } }
  };
  V.puffs = function (now, inV) { const s = this.spr.get('_soft'); const dt = this.spr.get('_dot'); for (const f of this.fx) { if (f.k === 'chip') { if (!inV(f.x, f.y)) continue; const t = (now - f.t0) / 1000; this.put(dt, f.x + f.vx * t, f.y + f.vy * t, Math.max(0, f.z + f.vz * t - 3.4 * t * t), f.c, 1, f.r * 1.5); continue; } if (f.k !== 'puff' || !inV(f.x, f.y)) continue; const t = (now - f.t0) / f.len, z = this.cam.z; void z; this.put(s, f.x + f.vx * t, f.y + f.vy * t, f.z + t * 0.8, f.c, (1 - t) * 0.6, f.r / 16 * (0.5 + t)); } };
  V.overlays = function (now) {
    const w = this.w, me = this.me, Z = this.cam.z * this.dpr, d = this.dpr;
    for (const q of this.shown) { const u = q[0], st = w.pl[u.p].st[u.t]; if (u.t === 'relic' || (!this.sel.has(u.i) && !(u.hp < st.hp && u.p && u.ht && w.t - u.ht < 60))) continue; const p = this.toScreen(q[1], q[2]), bw = Math.max(18, 30 * Z / d) * d * (D.U[u.t].r > 400 ? 1.4 : 1), h = (D.U[u.t].cls.indexOf('eleph') >= 0 ? 74 : D.U[u.t].cls.indexOf('cav') >= 0 || D.U[u.t].cls.indexOf('char') >= 0 ? 58 : D.U[u.t].water ? 56 : 44) * Z, r = Math.max(0, u.hp / st.hp); this.rect(p[0] - bw / 2 - d, p[1] - h - d, bw + 2 * d, 5 * d, [0, 0, 0], 0.7); this.rect(p[0] - bw / 2, p[1] - h, bw * r, 3 * d, r > 0.5 ? [90, 220, 80] : r > 0.25 ? [240, 200, 50] : [235, 70, 50]); if (u.t === 'priest' && u.p === me && u.fa < 1000) this.rect(p[0] - bw / 2, p[1] - h + 4 * d, bw * u.fa / 1000, 2 * d, [120, 170, 255]); }
    for (const b of w.B) { if (!(this.sel.has(b.i) || (b.p === me && !b.ok) || (b.ht && w.t - b.ht < 60 && this.seen.has(b.i)) || (b.p === me && b.ht && w.t - b.ht < 60)) || b.t === 'ruin') continue; const st = w.pl[b.p].st[b.t], p = this.toScreen(b.x + b.sz / 2, b.y + b.sz / 2), bw = (24 + b.sz * 16) * Math.max(0.6, this.cam.z) * d, h = (24 + b.sz * 22) * Z, r = b.ok ? b.hp / st.hp : b.pr / st.bt; this.rect(p[0] - bw / 2 - d, p[1] - h - d, bw + 2 * d, 6 * d, [0, 0, 0], 0.7); this.rect(p[0] - bw / 2, p[1] - h, bw * Math.max(0, Math.min(1, r)), 4 * d, b.ok ? (r > 0.5 ? [90, 220, 80] : r > 0.25 ? [240, 200, 50] : [235, 70, 50]) : [250, 210, 90]); if (b.rl && this.sel.has(b.i) && b.p === me) { const a = this.toScreen(b.x + b.sz / 2, b.y + b.sz / 2), c = this.toScreen(b.rl[0] / S, b.rl[1] / S); this.line(a[0], a[1], c[0], c[1], d * 0.7, [255, 255, 255], 0.45); this.line(c[0], c[1], c[0], c[1] - 26 * Z, 1.1 * d, [120, 85, 50]); const cc = A.hex(color(w, me)); for (let i = 0; i < 6; i++) this.rect(c[0], c[1] - 26 * Z + i * 1.6 * Z, (14 - i * 1.5 + Math.sin(now / 200 + i) * 1.2) * Z, 1.7 * Z, cc); } }
    if (this.ghost) this.drawGhost();
    if (this.box) { const b = this.box, r = this.cv.getBoundingClientRect(), x0 = (Math.min(b[0], b[2]) - r.left) * d, y0 = (Math.min(b[1], b[3]) - r.top) * d, x1 = (Math.max(b[0], b[2]) - r.left) * d, y1 = (Math.max(b[1], b[3]) - r.top) * d; this.rect(x0, y0, x1 - x0, y1 - y0, [160, 255, 160], 0.12); this.line(x0, y0, x1, y0, d, [190, 255, 190]); this.line(x1, y0, x1, y1, d, [190, 255, 190]); this.line(x1, y1, x0, y1, d, [190, 255, 190]); this.line(x0, y1, x0, y0, d, [190, 255, 190]); }
  };
  // Bóng công trình đang chọn chỗ đặt: { b, tiles: [[x, y, ok]] }.
  V.drawGhost = function () { const g = this.ghost, w = this.w, c = color(w, this.me), age = w.pl[this.me].age; for (const t of g.tiles) { this.outline(t[0], t[1], D.B[g.b].sz, t[2] ? [120, 255, 120] : [255, 80, 60], 1); const s = this.bldSprite({ i: 0, t: g.b, p: this.me, x: t[0], y: t[1], sz: D.B[g.b].sz, ok: 1, pr: 1, hp: 1, age: age, food: 260 }, 0); void c; if (s) this.put(s, t[0], t[1], 0, t[2] ? [170, 255, 170] : [255, 120, 110], 0.62); } };

  // ---------- Dự phòng khi máy không có WebGL: vẽ bằng canvas 2D ----------
  V.init2 = function () { this.spr = new Map(); this.want = new Map(); this.atl = []; this.fogB = new Uint8Array(this.w.N * this.w.N); this.nz = noise(); this.chunk = new Map(); this.tintC = new Map(); this.gl = { getExtension: () => null }; this.flush = () => {}; this.basics(); };
  V.quad2 = function (s, x, y, w, h, c, a) {
    const g = this.c2; if (a != null && a <= 0) return; g.globalAlpha = a == null ? 1 : Math.min(1, a); if (s === this.white) { g.fillStyle = 'rgb(' + (c || [255, 255, 255]) + ')'; g.fillRect(x, y, w, h); } else if (s.flat && c) { const k = s.w + '|' + c; let t = this.tintC.get(k); if (!t) { t = document.createElement('canvas'); t.width = s.cv.width; t.height = s.cv.height; const q = t.getContext('2d'); q.drawImage(s.cv, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = 'rgb(' + c + ')'; q.fillRect(0, 0, t.width, t.height); this.tintC.set(k, t); } g.drawImage(t, x, y, w, h); } else g.drawImage(s.cv, x, y, w, h); g.globalAlpha = 1;
  };
  V.tile2 = function (cx, cy) { // một mảng đất 8×8 ô, tính theo đúng công thức của shader (không động)
    const K = 8, W = K * 64, H = K * 32, c = document.createElement('canvas'); c.width = W / 2; c.height = H / 2; const g = c.getContext('2d'), im = g.createImageData(W / 2, H / 2), d = im.data, nz = this.nz, N = this.w.N, terr = this.w.terr; const n = (x, y, k) => { const a = Math.floor(x * 256) & 255, b = Math.floor(y * 256) & 255; return nz[(b * 256 + a) * 3 + k] / 255; }, mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    const T = [[[77, 102, 38], [110, 130, 54]], [[133, 120, 64], [163, 140, 84]], [[189, 166, 110], [214, 194, 138]], [[59, 74, 28], [89, 84, 41]], [[92, 133, 120], [120, 153, 128]], [[28, 84, 115], [43, 105, 133]], [[15, 56, 92], [23, 71, 107]]]; const ty = (x, y) => terr[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))];
    for (let j = 0; j < H / 2; j++) for (let i = 0; i < W / 2; i++) { const ix = (i * 2 + 1 - W / 2) / 64, iy = (j * 2 + 1) / 32, x = ix + iy, y = iy - ix; if (x < -0.05 || y < -0.05 || x > K + 0.05 || y > K + 0.05) continue; const px = cx * K + x, py = cy * K + y; if (px < 0 || py < 0 || px >= N || py >= N) continue; const qx = px + (n(px * 0.21, py * 0.21, 0) - 0.5) * 0.85, qy = py + (n(px * 0.21 + 0.5, py * 0.21 + 0.5, 1) - 0.5) * 0.85, t = ty(Math.floor(qx), Math.floor(qy)), a = n(px * 0.031, py * 0.031, 0), b = n(px * 0.17 + 0.3, py * 0.17 + 0.3, 1), e = n(px * 0.9, py * 0.9, 2), k = mix(T[t][0], T[t][1], t < 4 ? a * 0.75 + b * 0.35 : b), l = t < 4 ? 0.86 + 0.24 * e : 1, o = (j * (W / 2) + i) * 4; d[o] = k[0] * l; d[o + 1] = k[1] * l; d[o + 2] = k[2] * l; d[o + 3] = 255; }
    g.putImageData(im, 0, 0); return c;
  };
  V.draw2 = function (now) {
    this.resize(); const g = this.c2, Z = this.cam.z, K = 8, N = this.w.N, al = Math.max(0, Math.min(1, (now - this.stepAt) / this.stepMs)); this.al = al; this.n = 0; this.fog(now); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#050506'; g.fillRect(0, 0, this.W, this.H); g.imageSmoothingEnabled = true; let made = 0;
    for (let y = 0; y < N / K; y++) for (let x = 0; x < N / K; x++) { const p = this.toScreen(x * K, y * K), w = K * 64 * Z, h = K * 32 * Z; if (p[0] + w / 2 < 0 || p[0] - w / 2 > this.W || p[1] + h < 0 || p[1] > this.H) continue; const k = x + ',' + y; let c = this.chunk.get(k); if (!c) { if (made++ > 3) continue; c = this.tile2(x, y); this.chunk.set(k, c); } g.drawImage(c, p[0] - w / 2 - 0.5, p[1] - 0.5, w + 1, h + 1); }
    this.scene(now, al);
  };
  V.shade2 = function () { const N = this.w.N; if (!this.fc) { this.fc = document.createElement('canvas'); this.fc.width = this.fc.height = N; } const q = this.fc.getContext('2d'), im = q.createImageData(N, N), F = this.fogB; for (let i = 0; i < F.length; i++) im.data[i * 4 + 3] = F[i] < 8 ? 255 : F[i] > 250 ? 0 : Math.max(0, 255 - F[i]) * 0.85; q.putImageData(im, 0, 0); const g = this.c2, Z = this.cam.z, o = this.toScreen(0, 0); g.setTransform(HW * Z, HH * Z, -HW * Z, HH * Z, o[0], o[1]); g.drawImage(this.fc, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); };

  // ---------- Chọn vật dưới ngón tay ----------
  V.pick = function (sx, sy, slop, filt) {
    const r = this.cv.getBoundingClientRect(), x = (sx - r.left) * this.dpr, y = (sy - r.top) * this.dpr, Z = this.cam.z * this.dpr, w = this.w, N = w.N; let best = null, bd = 1e9;
    for (const q of this.shown || []) { const u = q[0]; if (filt && !filt(u)) continue; const p = this.toScreen(q[1], q[2]), big = D.U[u.t].r > 400, h = (big ? 26 : 17) * Z, rx = (big ? 26 : 13) * Z + slop * this.dpr, ry = (big ? 32 : 22) * Z + slop * this.dpr, dx = (x - p[0]) / rx, dy = (y - (p[1] - h)) / ry, d = dx * dx + dy * dy; if (d < 1 && d < bd) { bd = d; best = u; } }
    if (best) return best; const t = this.toTile(sx, sy), at = (a, b) => { const X0 = Math.floor(a), Y0 = Math.floor(b); if (X0 < 0 || Y0 < 0 || X0 >= N || Y0 >= N) return null; const q = Y0 * N + X0; if (!this.full && !w.pl[this.me].exp[q]) return null; const e = w.E[w.occ[q] || w.res2[q]]; if (!e) return null; if (e.k === 'b' && e.p !== this.me && !this.seen.has(e.i)) return null; return filt && !filt(e) ? null : e; };
    let e = at(t[0], t[1]); if (e) return e; for (const id of w.M) { const m = w.E[id]; if (m && Math.abs(m.ox / S - t[0]) < 0.7 && Math.abs(m.oy / S - t[1]) < 0.7 && !(filt && !filt(m))) return m; }
    for (const k of [0.45, 0.9, 1.3]) { e = at(t[0] + k, t[1] + k); if (e && (e.k === 'b' ? D.B[e.t].sz > 1 || k < 1 : e.t === 'tree')) return e; }
    if (slop > 6) for (const k of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { e = at(t[0] + k[0], t[1] + k[1]); if (e && e.k === 'r') return e; } return null;
  };
  V.inBox = function (x0, y0, x1, y1) { const r = this.cv.getBoundingClientRect(), d = this.dpr, a = (Math.min(x0, x1) - r.left) * d, b = (Math.min(y0, y1) - r.top) * d, c = (Math.max(x0, x1) - r.left) * d, e = (Math.max(y0, y1) - r.top) * d; return (this.shown || []).filter((q) => { if (q[0].p !== this.me) return false; const p = this.toScreen(q[1], q[2]), y = p[1] - 14 * this.cam.z * d; return p[0] >= a && p[0] <= c && y >= b && y <= e; }).map((q) => q[0]); };

  // ---------- Bản đồ nhỏ ----------
  const TC = [[92, 118, 48], [150, 130, 76], [205, 184, 128], [58, 82, 34], [96, 140, 128], [38, 92, 128], [24, 66, 104]];
  V.mini = function (cv) {
    const w = this.w, N = w.N, g = cv.getContext('2d'), W = cv.width, H = cv.height; if (!this.mc) { this.mc = document.createElement('canvas'); this.mc.width = this.mc.height = N; this.mi = this.mc.getContext('2d').createImageData(N, N); }
    const d = this.mi.data, F = this.fogA || this.fogB, set = (q, c) => { d[q * 4] = c[0]; d[q * 4 + 1] = c[1]; d[q * 4 + 2] = c[2]; }; for (let i = 0; i < N * N; i++) { const f = F[i], o = i * 4; if (!f) { d[o] = d[o + 1] = d[o + 2] = 8; d[o + 3] = 255; continue; } const e = w.E[w.occ[i]]; let c = TC[w.terr[i]]; if (e && e.k === 'r') c = e.t === 'tree' ? [36, 74, 26] : e.t === 'gold' ? [235, 190, 40] : e.t === 'stone' ? [170, 172, 178] : [190, 60, 60]; const k = f > 200 ? 1 : 0.62; d[o] = c[0] * k; d[o + 1] = c[1] * k; d[o + 2] = c[2] * k; d[o + 3] = 255; }
    const me = this.me, dotB = (b) => { const c = A.hex(color(w, b.p)); for (let y = 0; y < b.sz; y++) for (let x = 0; x < b.sz; x++) set((b.y + y) * N + b.x + x, c); }; for (const b of w.B) if (b.p === me) dotB(b); for (const b of this.seen.values()) dotB(b);
    for (const u of w.U) { if (u.inn || (!u.p && u.t !== 'relic')) continue; const q = X.tile(w, u.x, u.y); if (u.p !== me && !this.vis(q)) continue; const c = u.t === 'relic' ? [255, 225, 90] : A.hex(color(w, u.p)).map((v) => Math.min(255, v + 45)); set(q, c); if (q % N < N - 1) set(q + 1, c); }
    this.mc.getContext('2d').putImageData(this.mi, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false; const s = W / (2 * N), t = H / (2 * N); g.setTransform(s, t, -s, t, W / 2, 0); g.drawImage(this.mc, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    const hw = this.W / 2 / (this.cam.z * this.dpr) / HW, hh = this.H / 2 / (this.cam.z * this.dpr) / HH, cx = this.cam.x / HW * s + W / 2, cy = this.cam.y / HH * t; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, W / 170); g.strokeRect(cx - hw * s, cy - hh * t, hw * 2 * s, hh * 2 * t);
    for (const p of this.pings || []) { const k = (performance.now() - p.t0) / 2500; if (k < 1) { const x = (p.x - p.y) * s + W / 2, y = (p.x + p.y) * t; g.strokeStyle = 'rgba(255,70,50,' + (1 - k) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 3 + (k * 3 % 1) * 16, 0, 6.3); g.stroke(); } }
  };
  V.miniTo = function (cv, sx, sy) { const r = cv.getBoundingClientRect(), N = this.w.N, a = ((sx - r.left) / r.width - 0.5) * 2 * N, b = (sy - r.top) / r.height * 2 * N; return [(a + b) / 2, (b - a) / 2]; };
  V.ping = function (x, y) { (this.pings = this.pings || []).push({ x: x, y: y, t0: performance.now() }); if (this.pings.length > 6) this.pings.shift(); };

  // Ảnh nhỏ (canvas) cho nút bấm.
  const IC = {}; View.icon = function (key, team, size) {
    const k = key + team + size; if (IC[k]) return IC[k]; const p = key.split(':'); let m, sh = 0, f = 1;
    if (p[0] === 'u') m = rot(MD.unit(p[1], Number(p[2] || 1), 'idle', 0, p[1] === 'vil' ? { w: 'tree' } : {}), D.U[p[1]].water ? 0 : 1); else if (p[0] === 'b') { m = MD.building(p[1], Number(p[2] || 1), { lv: Number(p[3] || 1), n: 5, v: 0 }); } else m = MD.thing(p[1], 1, 2);
    void f; const probe = A.render(m, 1, team, sh), q = Math.max(0.3, Math.min(3, (size - 4) / Math.max(probe.w, probe.h))), im = A.render(m, q, team, sh), c = document.createElement('canvas'); c.width = c.height = size; const t = document.createElement('canvas'); t.width = im.w; t.height = im.h; t.getContext('2d').putImageData(new ImageData(im.d, im.w, im.h), 0, 0); c.getContext('2d').drawImage(t, (size - im.w) / 2, (size - im.h) / 2); return (IC[k] = c.toDataURL());
  };
  DN.View = View; DN.colorOf = color;
})(typeof self !== 'undefined' ? self : globalThis);
