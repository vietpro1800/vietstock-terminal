// BẢN TIN ĐỘNG: bộ vẽ chuyển động thuần canvas 2D, không thư viện, không mạng (nạp khi bấm "Xem bản tin", js/motion-player.js).
//   const f = VST.motionNews.market(d) | VST.motionNews.symbol(d);   // d: xem js/motion-data.js
//   f.duration (giây), f.marks (mốc đầu từng cảnh), f.draw(ctx, t, { wide, pad })   // cùng t luôn ra cùng hình; canvas cỡ nào cũng được, tỷ lệ 9:16 (dọc) hoặc 16:9 (wide)
// Ý chính: mỗi chấm là một mã, đi suốt phim và tự xếp lại thành từng hình (dải ngân hà → đồ thị → độ rộng → …).
// Mỗi cảnh = { len, cam(t), dot(i, t, o, r), scene(x, t, P) vẽ dưới lớp tỏa sáng, over(x, t, P) nhãn trên hình, text(x, t) chữ, land }. Giữa hai cảnh, chấm và máy quay trượt từ cảnh trước sang cảnh sau.
// Mọi tọa độ viết theo khung dọc 1080 × 1920. Khung ngang 1920 × 1080: hình nằm nửa phải, tiêu đề và số ở cột trái. Chữ thuộc một trong ba vùng (o.z, để trống thì tự đoán theo độ cao):
// 'head' (trên cùng), 'foot' (dưới cùng), 'stage' (nằm trên hình). land = { stage, head, foot } = [hệ số, x, y, x trong khung dọc, y trong khung dọc]: điểm (x, y) khung dọc nằm ở đâu trong khung ngang.
(function (root) {
  const VST = root.VST = root.VST || {};
  const W = 1080, H = 1920, CX = W / 2, CY = H / 2, F = 1500, TR = 1.25;
  const LAND = { stage: [0.9, 1370, 552, CX, 1130], head: [0.82, 100, 330, 80, 310], foot: [0.82, 100, 900, 80, 1700] };
  const V = { wide: false, stage: [1, 0, 0], head: [1, 0, 0], foot: [1, 0, 0], x0: 0, x1: W, y0: 0, y1: H }; // khung đang vẽ: phép dời của ba vùng, mép nhìn thấy theo tọa độ khung dọc
  const ID = [1, 0, 0], fit = (a) => [a[0], a[1] - a[0] * a[3], a[2] - a[0] * a[4]];
  const put = (x, m) => { x.translate(m[1], m[2]); x.scale(m[0], m[0]); };
  const zoneOf = (o, py) => o.z || (py <= 660 && o.al !== 'center' ? 'head' : py >= 1500 ? 'foot' : 'stage');
  const inZone = (x, z, fn) => { x.save(); put(x, V[z]); fn(); x.restore(); };
  // Khung ngang: chữ canh giữa ở cột trái thì canh trái cho thẳng hàng với tiêu đề.
  const side = (o, px, z) => (V.wide && z !== 'stage' && o.al === 'center' ? [80, 'left'] : [px, o.al]);
  const C = { bg: '#02060c', text: '#eef2f8', dim: '#93a1b8', up: '#22c55e', down: '#ef4444', ref: '#eab308', ceil: '#d946ef', floor: '#22d3ee', accent: '#4f8cff', soft: '#8fb4ff', grey: '#5d6f8c', white: '#ffffff', orange: '#f97316', lime: '#84cc16' };
  const PAL = Object.keys(C).filter((k) => k !== 'bg');
  let FONT = '"Be Vietnam Pro", "Inter", "Segoe UI", Roboto, Arial, sans-serif';
  let mk = function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ---------- tiện ích ----------
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), mix = (a, b, p) => a + (b - a) * p, sg = (t, a, b) => cl((t - a) / (b - a));
  const E = {
    io: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2), io5: (p) => (p < 0.5 ? 16 * Math.pow(p, 5) : 1 - Math.pow(-2 * p + 2, 5) / 2),
    out: (p) => 1 - Math.pow(1 - p, 4), expo: (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)), ss: (p) => p * p * (3 - 2 * p),
    back: (p) => 1 + 2.3 * Math.pow(p - 1, 3) + 1.3 * Math.pow(p - 1, 2),
  };
  const on = (t, a, b, e) => (e || E.out)(sg(t, a, b));
  const nf = function (v, d) { const s = Math.abs(v).toFixed(d || 0).split('.'); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return s.join(','); };
  const sn = (v, d, u) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(v, d) + (u || '');
  const dm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7), dmy = (k) => dm(k) + '/' + k.slice(0, 4);
  const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
  const hx = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
  const rgba = (h, a) => { const c = hx(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + cl(a).toFixed(3) + ')'; };
  const shade = (h, k) => '#' + hx(h).map((v) => Math.round(cl(v / 255 * k) * 255).toString(16).padStart(2, '0')).join('');
  function rng(s) { return function () { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- máy quay ----------
  const cam0 = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, sx: CX, sy: CY });
  const camMix = (a, b, p) => { const o = {}; Object.keys(a).forEach((k) => { o[k] = k === 'zoom' ? Math.exp(mix(Math.log(a.zoom), Math.log(b.zoom), p)) : mix(a[k], b[k], p); }); return o; };
  function projector(c) {
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    return function (x, y, z) {
      x -= c.x; y -= c.y; z -= c.z;
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, d = F + z2;
      if (d < 60) return null;
      const s = F / d * c.zoom;
      return { x: c.sx + x1 * s, y: c.sy + y1 * s, s: s, d: d };
    };
  }

  // ---------- vẽ cơ bản ----------
  function glow(x, px, py, r, col, a) {
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(0.35, rgba(col, a * 0.42)); g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r);
  }
  function rr(x, a, b, w, h, r) {
    const k = Math.PI / 2;
    x.beginPath(); x.arc(a + r, b + r, r, 2 * k, 3 * k); x.arc(a + w - r, b + r, r, 3 * k, 4 * k); x.arc(a + w - r, b + h - r, r, 0, k); x.arc(a + r, b + h - r, r, k, 2 * k); x.closePath();
  }
  function poly(x, pts, fill, stroke, lw) {
    if (pts.some((p) => !p)) return;
    x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath();
    if (fill) { x.fillStyle = fill; x.fill(); }
    if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw || 1.5; x.stroke(); }
  }
  function path(x, pts, col, w, a) {
    if (pts.length < 2) return;
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
    x.strokeStyle = rgba(col, a); x.lineWidth = w; x.stroke();
  }
  const font = (x, s, w) => { x.font = (w || 400) + ' ' + s + 'px ' + FONT; };
  // Một dòng chữ: từng chữ trồi lên khỏi vạch rồi đứng yên; hết giờ (o.out) thì mờ dần, trôi lên. Trả bề rộng.
  function txt(x, s, px, py, o) {
    const t = o.t, a = o.in || 0, ex = o.out == null ? 0 : on(t, o.out, o.out + 0.28, E.ss);
    if (t < a || ex >= 1) return 0;
    font(x, o.s, o.w);
    const words = s.split(' '), sp = x.measureText(' ').width || o.s * 0.28, ws = words.map((w) => x.measureText(w).width);
    let tot = ws.reduce((p, w) => p + w, 0) + sp * (words.length - 1), k = 1;
    if (o.max && tot > o.max) { k = o.max / tot; }
    const z = zoneOf(o, py), sd = side(o, px, z);
    x.save(); put(x, V[z]); x.translate(sd[0], py - ex * 36); if (k < 1) x.scale(k, k);
    let q = sd[1] === 'center' ? -tot / 2 : sd[1] === 'right' ? -tot : 0;
    x.fillStyle = o.c || C.text; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    words.forEach(function (w, i) {
      const e = o.fast ? 1 : on(t, a + i * (o.st == null ? 0.055 : o.st), a + i * (o.st == null ? 0.055 : o.st) + 0.6, E.expo);
      if (e > 0.001) {
        x.save();
        if (e < 0.995) { x.beginPath(); x.rect(q - o.s, -o.s * 1.25, ws[i] + 2 * o.s, o.s * 1.62); x.clip(); }
        x.globalAlpha = (o.a == null ? 1 : o.a) * (1 - ex) * cl(e * 1.6);
        x.fillText(w, q, (1 - e) * o.s * 1.25);
        x.restore();
      }
      q += ws[i] + sp;
    });
    x.restore();
    return tot * k;
  }
  // Số: mọi chữ số cùng bề rộng để số đang chạy không rung.
  // Ô chữ số gần đều nhau (đủ để số đang đếm không giật) nhưng số 1 không bị hở hai bên.
  function numW(x, s) { let dw = 0; for (let i = 0; i < 10; i++) dw = Math.max(dw, x.measureText(String(i)).width); return { dw: dw, w: s.split('').reduce((a, ch) => { const w = x.measureText(ch).width; return a + (/\d/.test(ch) ? w + (dw - w) * 0.35 : w); }, 0) }; }
  function num(x, s, px, py, o) {
    const t = o.t, a = o.in || 0, ex = o.out == null ? 0 : on(t, o.out, o.out + 0.28, E.ss);
    if (t < a || ex >= 1) return 0;
    font(x, o.s, o.w || 800);
    const m = numW(x, s), e = on(t, a, a + 0.55, E.expo), zn = zoneOf(o, py), sd = side(o, px, zn), z = (o.pop ? mix(1.35, 1, on(t, a, a + 0.5, E.out)) : 1) * (o.max && m.w > o.max ? o.max / m.w : 1);
    x.save(); put(x, V[zn]); x.translate(sd[0], py - ex * 36); x.scale(z, z);
    x.globalAlpha = (o.a == null ? 1 : o.a) * (1 - ex) * cl(e * 1.4); x.fillStyle = o.c || C.text; x.textAlign = 'left';
    let q = sd[1] === 'center' ? -m.w / 2 : sd[1] === 'right' ? -m.w : 0;
    s.split('').forEach(function (ch) { const w = x.measureText(ch).width, g = /\d/.test(ch) ? (m.dw - w) * 0.35 : 0; x.fillText(ch, q + g / 2, 0); q += w + g; });
    x.restore();
    return o.max ? Math.min(o.max, m.w) : m.w;
  }
  // Biểu tượng web (img/favicon.svg) trong ô s × s; p = tiến độ vẽ.
  const LOGO = { bars: [[18, 14, 50, 13, 22, 16, 'down'], [32, 10, 50, 27, 18, 24, 'up'], [46, 8, 44, 41, 12, 20, 'up']], line: [[10, 52], [26, 42], [36, 46], [54, 30]] };
  function logo(x, px, py, s, a, p) {
    const k = s / 64; p = p == null ? 1 : p;
    x.save(); x.globalAlpha = a; x.translate(px, py); x.scale(k, k);
    rr(x, 0, 0, 64, 64, 14); x.fillStyle = '#0a1420'; x.fill();
    LOGO.bars.forEach(function (b) { const c = b[6] === 'up' ? '#089981' : '#f23645'; x.strokeStyle = c; x.lineCap = 'round'; x.lineWidth = 3; x.beginPath(); x.moveTo(b[0], b[1]); x.lineTo(b[0], b[2]); x.stroke(); rr(x, b[3], b[4], 10, b[5], 2); x.fillStyle = c; x.fill(); });
    x.beginPath(); LOGO.line.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.strokeStyle = '#fdd835'; x.lineWidth = 3.5; x.lineJoin = 'round'; x.stroke();
    x.restore();
  }

  // ---------- khung phim ----------
  function film(meta, scenes) {
    const N = meta.dots, R = rng(meta.seed || 7), T = [];
    let acc = 0; scenes.forEach((s) => { T.push(acc); acc += s.len; });
    const dur = acc;
    const rnd = []; for (let i = 0; i < N; i++) rnd.push([R(), R(), R(), R()]);
    scenes.forEach((s) => { s.R = rnd; });
    const spr = {}; let big = null, b1, b2, b3, b4, noise, stars, bw0 = 0;
    scenes.forEach((s) => { s.zones = {}; Object.keys(LAND).forEach((k) => { s.zones[k] = fit(Object.assign({}, LAND, s.land)[k]); }); });
    function prep() {
      PAL.forEach(function (k) {
        const c = mk(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32), h = C[k];
        g.addColorStop(0, rgba(h, 1)); g.addColorStop(0.3, rgba(h, 1)); g.addColorStop(0.38, rgba(h, 0.45)); g.addColorStop(0.6, rgba(h, 0.12)); g.addColorStop(1, rgba(h, 0));
        x.fillStyle = g; x.fillRect(0, 0, 64, 64); spr[k] = c;
      });
      noise = mk(270, 480); const q = noise.getContext('2d'), r = rng(3);
      for (let i = 0; i < 9000; i++) { q.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)'; q.fillRect(Math.floor(r() * 270), Math.floor(r() * 480), 1, 1); }
      stars = []; for (let i = 0; i < 110; i++) stars.push([(r() - 0.5) * 2600, (r() - 0.5) * 3600, r() * 2200 - 600, r()]);
      big = true;
    }
    function buffers(w, h) { bw0 = w; b1 = mk(w / 2, h / 2); b2 = mk(w / 4, h / 4); b3 = mk(w / 8, h / 8); b4 = mk(Math.round(w / 16), Math.round(h / 16)); }
    const oa = {}, ob = {};
    function draw(x, t, view) {
      const wide = !!(view && view.wide), VW = wide ? H : W, VH = wide ? W : H, base = x.canvas.width / VW;
      if (!big) prep();
      if (bw0 !== VW) buffers(VW, VH);
      V.wide = wide; x.setTransform(base, 0, 0, base, 0, 0);
      t = Math.max(0, Math.min(dur - 1e-4, t));
      let k = 0; while (k < scenes.length - 1 && t >= T[k + 1]) k++;
      const S = scenes[k], lt = t - T[k], Q = k ? scenes[k - 1] : null, qt = Q ? t - T[k - 1] : 0;
      const tp = Q ? sg(lt, 0, TR) : 1;
      let cm = Object.assign(cam0(), S.cam(lt));
      const cut = tp < 1 && S.burst, cq = tp < 1 ? Object.assign(cam0(), Q.cam(qt)) : null; // burst: không trượt máy quay, chấm bay thẳng trên màn hình từ cảnh trước
      if (tp < 1 && !cut) cm = camMix(Object.assign(cam0(), Q.cam(qt)), cm, E.io(tp));
      const P = projector(cm), PQ = cut ? projector(cq) : P;
      const A = Q && tp < 1 ? Q.zones.stage : S.zones.stage, B = S.zones.stage, st = wide ? A.map((v, i) => mix(v, B[i], E.io(tp))) : ID;
      V.stage = st; V.head = wide ? S.zones.head : ID; V.foot = wide ? S.zones.foot : ID;
      V.x0 = -st[1] / st[0]; V.x1 = (VW - st[1]) / st[0]; V.y0 = -st[2] / st[0]; V.y1 = (VH - st[2]) / st[0];
      // nền
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = C.bg; x.fillRect(0, 0, VW, VH);
      const mood = mixCol(Q ? Q.mood : S.mood, S.mood, tp), dx = Math.sin(t * 0.22) * 160;
      glow(x, VW / 6 + dx, VH * 0.135, 1150, '#1d4fd8', 0.26); glow(x, VW * 0.89 - dx, VH * 0.81, 1050, mood, 0.2);
      x.save(); put(x, st);
      x.globalCompositeOperation = 'lighter';
      stars.forEach(function (s) { const p = P(s[0] * 1.3 + cm.x * 0.7, s[1] + cm.y * 0.7, s[2] + cm.z * 0.6); if (!p || p.s > 6) return; const r = 5 * Math.min(2.2, p.s); x.globalAlpha = 0.16 * s[3] + 0.05; x.drawImage(spr.soft, p.x - r, p.y - r, 2 * r, 2 * r); });
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      // hình của cảnh
      if (Q && lt < 0.45 && Q.scene) { x.save(); x.globalAlpha = 1; Q.scene(x, qt, PQ, 1 - on(lt, 0, 0.42, E.ss), cm); x.restore(); }
      if (S.scene) { x.save(); S.scene(x, lt, P, Q ? on(lt, S.show == null ? 0.35 : S.show, (S.show == null ? 0.35 : S.show) + 0.5, E.ss) : 1, cm); x.restore(); }
      // chấm
      for (let i = 0; i < N; i++) {
        const r = rnd[i];
        ob.a = 1; ob.r = 5; ob.c = 'soft'; ob.x = ob.y = ob.z = 0; ob.d = r[0];
        S.dot(i, lt, ob, r);
        let X = ob.x, Y = ob.y, Z = ob.z, rad = ob.r, al = ob.a, c1 = ob.c, c0 = null, pc = 1;
        if (cut) {
          const p = E.io(cl((lt - ob.d * 0.45) / (TR - 0.5))), e = P(X, Y, Z);
          oa.a = 1; oa.r = 5; oa.c = 'soft'; oa.x = oa.y = oa.z = 0; Q.dot(i, qt, oa, r); const g = PQ(oa.x, oa.y, oa.z);
          if (!e || !g) continue;
          const w = Math.sin(Math.PI * p), px = mix(g.x, e.x, p) + w * (r[1] - 0.5) * 900, py = mix(g.y, e.y, p) + w * (r[2] - 0.5) * 900, q = Math.max(1.1, mix(Math.min(9, oa.r * g.s), rad * e.s, p) + w * 5 * r[3]) * 3.1, a = mix(on(lt, 0, 0.2) , al, p);
          if (a > 0.01) { x.globalAlpha = a; x.drawImage(spr[c1], px - q, py - q, 2 * q, 2 * q); }
          continue;
        }
        if (tp < 1) {
          const p = E.io(cl((lt - ob.d * 0.5) / (TR - 0.5 + 0.15)));
          if (p < 1) {
            oa.a = 1; oa.r = 5; oa.c = 'soft'; oa.x = oa.y = oa.z = 0; Q.dot(i, qt, oa, r);
            const w = Math.sin(Math.PI * p), am = (S.swirl == null ? 190 : S.swirl);
            X = mix(oa.x, X, p) + w * am * (r[1] - 0.5) * 2; Y = mix(oa.y, Y, p) + w * am * (r[2] - 0.5) * 1.6; Z = mix(oa.z, Z, p) - w * am * 1.6 * r[3];
            rad = mix(oa.r, rad, p); al = mix(oa.a, al, p) ; c0 = oa.c; pc = p;
          }
        }
        if (al < 0.01) continue;
        const p = P(X, Y, Z); if (!p) continue;
        const q = Math.max(1.1, rad * p.s) * 3.1;
        if (p.x < V.x0 - q || p.x > V.x1 + q || p.y < V.y0 - q || p.y > V.y1 + q) continue;
        const fog = cl(1.35 - Math.max(0, p.d - F) / 2600) * cl((p.d - 60) / 260);
        if (c0 && c0 !== c1 && pc < 1) { x.globalAlpha = al * fog * (1 - pc); x.drawImage(spr[c0], p.x - q, p.y - q, 2 * q, 2 * q); x.globalAlpha = al * fog * pc; } else x.globalAlpha = al * fog;
        x.drawImage(spr[c1], p.x - q, p.y - q, 2 * q, 2 * q);
      }
      x.globalAlpha = 1;
      if (Q && lt < 0.45 && Q.over) { x.save(); Q.over(x, qt, PQ, 1 - on(lt, 0, 0.42, E.ss)); x.restore(); }
      if (S.over) { x.save(); S.over(x, lt, P, Q ? on(lt, 0.35, 0.85, E.ss) : 1); x.restore(); }
      x.restore();
      // tỏa sáng: thu nhỏ rồi cộng lại
      const src = x.canvas; [[b1, src], [b2, b1], [b3, b2], [b4, b3]].forEach(function (a) { const y = a[0].getContext('2d'); y.globalCompositeOperation = 'source-over'; y.globalAlpha = 1; y.drawImage(a[1], 0, 0, a[1].width, a[1].height, 0, 0, a[0].width, a[0].height); });
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.2; x.drawImage(b2, 0, 0, b2.width, b2.height, 0, 0, VW, VH);
      x.globalAlpha = 0.24; x.drawImage(b3, 0, 0, b3.width, b3.height, 0, 0, VW, VH);
      x.globalAlpha = 0.26; x.drawImage(b4, 0, 0, b4.width, b4.height, 0, 0, VW, VH);
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      if (wide) { // cột trái tối hơn để chữ rõ
        const v = x.createLinearGradient(0, 0, 1040, 0); v.addColorStop(0, 'rgba(1,4,9,0.88)'); v.addColorStop(0.72, 'rgba(1,4,9,0.7)'); v.addColorStop(1, 'rgba(1,4,9,0)'); x.globalAlpha = Q ? mix(Q.last ? 0 : 1, S.last ? 0 : 1, tp) : S.last ? 0 : 1; x.fillStyle = v; x.fillRect(0, 0, 1040, VH); x.globalAlpha = 1;
      } else {
        const v = x.createLinearGradient(0, 0, 0, 620); v.addColorStop(0, 'rgba(1,4,9,0.78)'); v.addColorStop(1, 'rgba(1,4,9,0)'); x.fillStyle = v; x.fillRect(0, 0, W, 620);
        const u = x.createLinearGradient(0, H - 420, 0, H); u.addColorStop(0, 'rgba(1,4,9,0)'); u.addColorStop(1, 'rgba(1,4,9,0.7)'); x.fillStyle = u; x.fillRect(0, H - 420, W, 420);
      }
      x.drawImage(noise, 0, 0, 270, 480, 0, 0, VW, VH);
      // chữ
      if (S.text) S.text(x, lt);
      if (Q && lt < 0.3 && Q.text) { if (wide) { V.head = Q.zones.head; V.foot = Q.zones.foot; } Q.text(x, qt); }
      // đầu khung: vạch tiến độ từng cảnh, tên web, ngày phiên
      const M0 = wide ? 100 : 60, top = wide ? 40 : 74, gap = 8, bw = (VW - 2 * M0 - gap * (scenes.length - 1)) / scenes.length;
      scenes.forEach(function (s, i) { const a = M0 + i * (bw + gap); rr(x, a, top, bw, 5, 2.5); x.fillStyle = 'rgba(255,255,255,0.2)'; x.fill(); const p = cl((t - T[i]) / s.len); if (p > 0.02) { rr(x, a, top, Math.max(5, bw * p), 5, 2.5); x.fillStyle = 'rgba(255,255,255,0.88)'; x.fill(); } });
      const hd = S.last ? 1 - on(lt, 0, 0.4) : 1;
      if (hd > 0.01) {
        logo(x, M0, top + 30, 58, hd);
        x.globalAlpha = hd; x.textAlign = 'left'; font(x, 32, 700); x.fillStyle = C.text; x.fillText('ThảoChi Stock', M0 + 74, top + 70); const nw = x.measureText('ThảoChi Stock').width;
        font(x, 32, 500); x.fillStyle = C.dim; // khung ngang: ngày đứng cạnh tên cho khỏi đè lên hình; pad = chỗ của nút Đóng
        if (wide) x.fillText(meta.right, M0 + 74 + nw + 28, top + 70); else { x.textAlign = 'right'; x.fillText(meta.right, VW - M0 - ((view && view.pad) || 0), top + 70); } x.textAlign = 'left'; x.globalAlpha = 1;
      }
      x.setTransform(1, 0, 0, 1, 0, 0);
    }
    return { duration: dur, marks: T, names: scenes.map((s) => s.id || ''), width: W, height: H, draw: draw };
  }
  function mixCol(a, b, p) { const u = hx(a), v = hx(b); return '#' + u.map((q, i) => Math.round(mix(q, v[i], p)).toString(16).padStart(2, '0')).join(''); }

  // ---------- cảnh dùng chung ----------
  // Dải ngân hà mọi mã, màu theo tăng / giảm / đứng giá của chính phiên đó.
  function galaxy(i, n, t, o, r, k) {
    const u = Math.sqrt((i * 0.61803398875) % 1 * 0.97 + 0.03), arm = (i % 3) * 2.0944, a = arm + u * 4.6 + (r[0] - 0.5) * (1.5 - u * 0.7) + t * (0.34 - u * 0.1), R = u * 640 * k;
    o.x = Math.cos(a) * R; o.z = Math.sin(a) * R; o.y = (r[1] - 0.5) * 190 * (1.15 - u) * k; o.r = 3.4 + r[2] * 3.6; o.a = 0.6 + 0.4 * r[3];
  }
  function mapper(series, x0, x1, yTop, yBot) {
    const lo = Math.min.apply(null, series), hi = Math.max.apply(null, series);
    return { x: (i) => mix(x0, x1, i / (series.length - 1)), y: (v) => (hi > lo ? mix(yBot, yTop, (v - lo) / (hi - lo)) : (yTop + yBot) / 2), lo: lo, hi: hi };
  }
  const zoneCol = (v) => (v <= 24 ? 'down' : v <= 44 ? 'orange' : v <= 55 ? 'ref' : v <= 75 ? 'lime' : 'up');
  const ZN = [['down', 0, 24.5], ['orange', 24.5, 44.5], ['ref', 44.5, 55.5], ['lime', 55.5, 75.5], ['up', 75.5, 100]];

  function gauge(fg, N, title, foot) {
    const cy = 130, rings = 7, per = Math.ceil(N / rings);
    const val = (t) => { const p = sg(t, 0.9, 2.5); return Math.min(100, fg.value * (p >= 1 ? 1 : 1 - Math.pow(1 - p, 3) * Math.cos(p * 7))); }; // kim nảy nhẹ quanh số thật
    const past = [['Tháng trước', fg.month], ['Tuần trước', fg.week], ['Phiên trước', fg.prev], ['Phiên này', fg.value]].filter((r) => r[1] != null), np = past.length;
    return {
      id: 'fg', len: 4.8, mood: C[zoneCol(fg.value)], land: { stage: [1.12, 1390, 560, CX, 930], foot: [0.82, 100, 900, 108, 1640] },
      cam: (t) => ({ zoom: mix(1.06, 1, on(t, 0, 5, E.ss)), yaw: 0.16 * Math.exp(-t * 0.9), y: 0 }),
      dot: function (i, t, o, r) {
        const g = Math.floor(i / per), q = (i % per) / (per - 1), v = q * 100, a = Math.PI * (1 + q), R = 330 + g * 19, lit = v <= val(t) + 0.3;
        o.x = Math.cos(a) * R; o.y = cy + Math.sin(a) * R; o.z = 0; o.r = lit ? 6.6 : 4.4; o.c = zoneCol(v); o.a = lit ? 1 : 0.2; o.d = q;
      },
      scene: function (x, t, P, a) {
        const v = val(t), an = Math.PI * (1 + v / 100), c = C[zoneCol(fg.value)], o = P(0, cy, 0), e = P(Math.cos(an) * 296, cy + Math.sin(an) * 296, 0);
        x.globalCompositeOperation = 'lighter'; glow(x, e.x, e.y, 200, c, 0.5 * a); x.globalCompositeOperation = 'source-over';
        const s = P(Math.cos(an) * 205, cy + Math.sin(an) * 205, 0);
        path(x, [s, e], c, 26 * o.s, 0.25 * a); path(x, [s, e], '#ffffff', 9 * o.s, a);
      },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, title, CX, 330, { s: 66, w: 800, al: 'center', z: 'head', t: t, in: 0.35, out: out, max: 940 });
        num(x, nf(fg.value * E.out(sg(t, 0.9, 1.9)), 0), CX, 1075, { s: 210, al: 'center', t: t, in: 0.6, out: out });
        txt(x, fg.label, CX, 1175, { s: 64, w: 700, c: C[zoneCol(fg.value)], al: 'center', t: t, in: 2.1, out: out });
        if (np > 1) past.forEach(function (r, i) {
          const last = i === np - 1, px = CX + (i - (np - 1) / 2) * 248, a = 2.4 + i * 0.14, e = on(t, a, a + 0.7, E.out), h = Math.max(16, 250 * r[1] / 100 * e), ex = 1 - on(t, out, out + 0.28);
          inZone(x, 'foot', function () { x.globalAlpha = ex * cl(e * 2); rr(x, px - 60, 1570 - h, 120, h, 8); x.fillStyle = rgba(C[zoneCol(r[1])], last ? 1 : 0.62); x.fill(); x.globalAlpha = 1; });
          // canh giữa cột: chữ nằm trong vùng dời sẵn nên tự canh, không đổi sang canh trái
          const w = (s, sz, wt) => { font(x, sz, wt); return x.measureText(s).width; };
          num(x, String(r[1]), px - w(String(r[1]), 56, 800) / 2, 1548 - h, { s: 56, z: 'foot', t: t, in: a, out: out });
          txt(x, r[0], px - w(r[0], 36, 500) / 2, 1626, { s: 36, w: 500, c: last ? C.text : C.dim, z: 'foot', t: t, in: a, out: out });
        });
        if (foot) txt(x, foot, V.wide ? 108 : CX, 1716, { s: 36, w: 500, c: C.dim, z: 'foot', al: V.wide ? 'left' : 'center', t: t, in: 3, out: out });
      },
    };
  }

  function outro(N, l1, l2) {
    const S = 7.4, pts = [];
    LOGO.bars.forEach(function (b) { for (let y = b[4] + 0.8; y < b[4] + b[5]; y += 1.35) for (let q = b[3] + 0.8; q < b[3] + 10; q += 1.35) pts.push([q, y, b[6]]); for (let y = b[1]; y < b[2]; y += 0.8) if (y < b[4] || y > b[4] + b[5]) pts.push([b[0], y, b[6]]); });
    for (let k = 0; k < 3; k++) { const a = LOGO.line[k], b = LOGO.line[k + 1], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5); for (let j = 0; j < n; j++) for (let w = -1; w <= 1; w++) pts.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n) + w * 1.1, 'ref']); }
    return {
      id: 'end', len: 3.4, mood: C.accent, last: true, swirl: 320, land: { stage: [0.86, 960, 540, CX, 990] },
      cam: (t) => ({ zoom: mix(0.92, 1.03, on(t, 0, 4.2, E.ss)), yaw: 0.5 * Math.exp(-t * 1.5) }),
      dot: function (i, t, o, r) { const p = pts[Math.floor(i * pts.length / N) % pts.length]; o.x = (p[0] - 32) * S; o.y = (p[1] - 31) * S - 190; o.z = Math.sin(t * 1.6 + p[0] * 0.12) * 14; o.r = 5; o.c = p[2]; },
      text: function (x, t) {
        txt(x, 'ThảoChi Stock', CX, 1160, { s: 104, w: 800, al: 'center', t: t, in: 0.8 });
        txt(x, l1, CX, 1250, { s: 46, max: 980, w: 500, c: C.soft, al: 'center', t: t, in: 1.1 });
        txt(x, l2, CX, V.wide ? 1520 : 1720, { z: 'stage', max: 1000, s: 34, w: 500, c: C.dim, al: 'center', t: t, in: 1.5, st: 0.02 });
      },
    };
  }

  VST.motionNews = {
    LAND: LAND,
    setup: (o) => { if (o.canvas) mk = o.canvas; if (o.font) FONT = o.font; },
    _: { V, inZone, W, H, CX, CY, F, TR, C, E, cl, mix, sg, on, nf, sn, dm, dmy, tone, rgba, shade, rng, glow, rr, poly, path, font, txt, num, logo, film, galaxy, mapper, zoneCol, gauge, outro },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.motionNews;
})(typeof window === 'undefined' ? globalThis : window);
