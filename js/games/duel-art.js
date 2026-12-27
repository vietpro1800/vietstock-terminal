// Hình của Cờ vua, Cờ tướng, Cờ vây: mặt bàn gỗ, chữ trên quân cờ tướng (vẽ bằng canvas, không dùng tệp ảnh) và cách vẽ bàn nhìn thẳng (2D).
// Bản 3D ở duel-3d.js dùng lại mặt bàn và chữ của tệp này. Cả hai nhận cùng một khung hình: { pieces: [{ t, c, x, y, h, a, s }], marks: [{ k, x, y, col, a, s }] }
// (x, y: cột, hàng tính từ góc trên trái theo hướng người xem; t loại quân, c bên 0 | 1, h độ nhấc lên, a độ đậm, s cỡ).
window.VST = window.VST || {};
(function () {
  const GAME = {
    cv: { c: 8, r: 8, pad: 0.42, cell: true },
    ct: { c: 9, r: 10, pad: 0.72, cell: false },
    vy: { c: 9, r: 9, pad: 0.8, cell: false },
  };
  const spec = (game, N) => (game === 'vy' ? Object.assign({}, GAME.vy, { c: N, r: N, pad: N > 13 ? 0.95 : 0.85 }) : GAME[game]);
  // Bề rộng, bề cao mặt bàn theo đơn vị ô.
  const size = (g) => ({ w: (g.cell ? g.c : g.c - 1) + g.pad * 2 + (g.cell ? 0 : 0.2), h: (g.cell ? g.r : g.r - 1) + g.pad * 2 + (g.cell ? 0 : 0.2) });

  let sd = 7;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  // Vân gỗ: nền loang nhẹ và nhiều sợi dài uốn lượn.
  function wood(x, w, h, base, dark, light, seed, n) {
    sd = seed;
    const g = x.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? base : mix(base, i % 4 ? light : dark, 0.16));
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < (n || 150); i++) {
      const x0 = rnd() * w, am = 2 + rnd() * w * 0.016, fr = 1 + rnd() * 2.2, ph = rnd() * 7;
      x.strokeStyle = rnd() < 0.62 ? dark : light; x.globalAlpha = 0.04 + rnd() * 0.12; x.lineWidth = 0.5 + rnd() * rnd() * w * 0.007;
      x.beginPath();
      for (let k = 0; k <= 16; k++) { const y = h * k / 16, xx = x0 + Math.sin(k / 16 * fr * 3 + ph) * am + Math.sin(k * 1.3 + ph * 2) * am * 0.12; if (k) x.lineTo(xx, y); else x.moveTo(xx, y); }
      x.stroke();
    }
    x.globalAlpha = 1;
  }
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const p = hex(a), q = hex(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

  const SERIF = '"Noto Serif TC", "Noto Serif CJK TC", "Songti TC", "Noto Serif CJK SC", "Source Han Serif", STKaiti, KaiTi, serif';
  const SANS = '"Be Vietnam Pro", system-ui, sans-serif';
  const HAN = { 1: '帥將', 2: '仕士', 3: '相象', 4: '傌馬', 5: '俥車', 6: '炮砲', 7: '兵卒' };
  const VIET = ['', 'TƯỚNG', 'SĨ', 'TƯỢNG', 'MÃ', 'XE', 'PHÁO', 'CHỐT'];

  // Mặt bàn. flip: người xem ngồi phía bên kia (chỉ đổi số, chữ ở mép). px: điểm ảnh mỗi ô.
  function board(game, N, px, flip, coords) {
    const g = spec(game, N), z = size(g), cv = document.createElement('canvas'), x = cv.getContext('2d');
    cv.width = Math.round(z.w * px); cv.height = Math.round(z.h * px);
    const W = cv.width, H = cv.height, ox = (W - (g.cell ? g.c : g.c - 1) * px) / 2, oy = (H - (g.cell ? g.r : g.r - 1) * px) / 2;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (game === 'cv') {
      wood(x, W, H, '#4a2a18', '#2a150b', '#7a4a2a', 11, 120);
      const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = a.height = b.height = 8 * px;
      wood(a.getContext('2d'), 8 * px, 8 * px, '#e9cfa2', '#c39a62', '#f7e6c4', 21, 170); wood(b.getContext('2d'), 8 * px, 8 * px, '#94603a', '#5e3519', '#bb8356', 33, 170);
      x.fillStyle = '#d9b478'; x.fillRect(ox - px * 0.045, oy - px * 0.045, 8 * px + px * 0.09, 8 * px + px * 0.09);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        // mỗi ô lấy một mảng vân gỗ khác nhau cho giống ghép gỗ thật
        const s = (r + c) % 2 ? b : a, sx = ((c * 3 + r * 5) % 8) * px, sy = ((r * 3 + c) % 8) * px, X = ox + c * px, Y = oy + r * px;
        x.drawImage(s, sx, sy, px, px, X, Y, px, px);
        const v = x.createLinearGradient(X, Y, X + px, Y + px); v.addColorStop(0, 'rgba(255,240,210,0.10)'); v.addColorStop(1, 'rgba(30,10,0,0.10)'); x.fillStyle = v; x.fillRect(X, Y, px, px);
        x.strokeStyle = 'rgba(30,12,2,0.28)'; x.lineWidth = Math.max(1, px * 0.012); x.strokeRect(X, Y, px, px);
      }
      if (coords !== false) {
        x.fillStyle = '#e6c793'; x.font = '600 ' + Math.round(px * 0.2) + 'px ' + SANS;
        for (let i = 0; i < 8; i++) {
          const f = String.fromCharCode(97 + (flip ? 7 - i : i)), r = String(flip ? i + 1 : 8 - i), m = g.pad * px / 2;
          x.fillText(f, ox + (i + 0.5) * px, H - m); x.fillText(r, m, oy + (i + 0.5) * px); x.fillText(f, ox + (i + 0.5) * px, m); x.fillText(r, W - m, oy + (i + 0.5) * px);
        }
      }
      return cv;
    }
    if (game === 'ct') wood(x, W, H, '#dcae6c', '#a9743a', '#f0cd93', 5, 190); else wood(x, W, H, '#e0b56e', '#b98440', '#f3d497', 17, 230);
    const ed = x.createLinearGradient(0, 0, W, H); ed.addColorStop(0, 'rgba(255,240,205,0.16)'); ed.addColorStop(1, 'rgba(70,30,0,0.14)'); x.fillStyle = ed; x.fillRect(0, 0, W, H);
    const ink = game === 'ct' ? '#5b2a10' : '#2c1a0a', lw = Math.max(1, px * (game === 'ct' ? 0.03 : N > 13 ? 0.028 : 0.022));
    const at = (c, r) => [ox + c * px, oy + r * px];
    const line = (c1, r1, c2, r2) => { const p = at(c1, r1), q = at(c2, r2); x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke(); };
    x.strokeStyle = ink; x.lineWidth = lw; x.lineCap = 'square';
    if (game === 'ct') {
      for (let r = 0; r < 10; r++) line(0, r, 8, r);
      for (let c = 0; c < 9; c++) if (c === 0 || c === 8) line(c, 0, c, 9); else { line(c, 0, c, 4); line(c, 5, c, 9); }
      line(3, 0, 5, 2); line(5, 0, 3, 2); line(3, 7, 5, 9); line(5, 7, 3, 9);
      const e = px * 0.11; x.lineWidth = lw * 2.2; x.strokeRect(ox - e, oy - e, 8 * px + 2 * e, 9 * px + 2 * e); x.lineWidth = lw;
      const tick = (c, r) => { const [X, Y] = at(c, r), a = px * 0.075, l = px * 0.16; [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([i, j]) => { if (c + i < 0 || c + i > 8) return; x.beginPath(); x.moveTo(X + i * (a + l), Y + j * a); x.lineTo(X + i * a, Y + j * a); x.lineTo(X + i * a, Y + j * (a + l)); x.stroke(); }); };
      [[1, 2], [7, 2], [1, 7], [7, 7]].concat([0, 2, 4, 6, 8].map((c) => [c, 3]), [0, 2, 4, 6, 8].map((c) => [c, 6])).forEach((p) => tick(p[0], p[1]));
      x.fillStyle = ink; x.globalAlpha = 0.82; x.font = '900 ' + Math.round(px * 0.56) + 'px ' + SERIF;
      const m = oy + 4.5 * px, put = (s, c, up) => { x.save(); x.translate(ox + c * px, m); if (up) x.rotate(Math.PI); x.fillText(s, 0, px * 0.02); x.restore(); };
      put('楚', 1.35); put('河', 2.65); put('漢', 6.65, true); put('界', 5.35, true);
      x.globalAlpha = 1;
      if (coords !== false) { x.font = '600 ' + Math.round(px * 0.2) + 'px ' + SANS; x.globalAlpha = 0.75; for (let i = 0; i < 9; i++) { x.fillText(String(9 - i), ox + i * px, H - px * 0.2); x.fillText(String(i + 1), ox + i * px, px * 0.2); } x.globalAlpha = 1; }
      return cv;
    }
    for (let i = 0; i < N; i++) { x.lineWidth = i === 0 || i === N - 1 ? lw * 1.7 : lw; line(i, 0, i, N - 1); line(0, i, N - 1, i); }
    x.fillStyle = ink;
    stars(N).forEach(([c, r]) => { const p = at(c, r); x.beginPath(); x.arc(p[0], p[1], px * (N > 13 ? 0.12 : 0.095), 0, 7); x.fill(); });
    if (coords !== false) {
      x.font = '600 ' + Math.round(px * (N > 13 ? 0.34 : 0.24)) + 'px ' + SANS; x.globalAlpha = 0.72;
      const C = VST.go.COLS, o = px * (N > 13 ? 0.42 : 0.34);
      for (let i = 0; i < N; i++) { const f = C[flip ? N - 1 - i : i], r = String(flip ? i + 1 : N - i); x.fillText(f, ox + i * px, H - o); x.fillText(f, ox + i * px, o); x.fillText(r, o, oy + i * px); x.fillText(r, W - o, oy + i * px); }
      x.globalAlpha = 1;
    }
    return cv;
  }
  function stars(N) {
    if (N === 9) return [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]];
    const L = N === 13 ? [3, 6, 9] : [3, 9, 15], r = [];
    L.forEach((a) => L.forEach((b) => { if (N === 19 || a === 6 === (b === 6)) r.push([a, b]); }));
    return r;
  }

  // Chữ trên quân cờ tướng: 4 × 4 ô, mỗi ô một quân (kênh đỏ = nét khắc). Quân loại t bên c nằm ở ô (t - 1) + 8 * c.
  let fontReady = null;
  function loadFont() {
    if (fontReady) return fontReady;
    const text = Object.values(HAN).join('') + '楚河漢界', l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@900&display=swap&text=' + encodeURIComponent(text);
    fontReady = new Promise((ok) => {
      const go = () => document.fonts.load('900 64px "Noto Serif TC"', text).then(() => ok(true), () => ok(false));
      l.onload = go; l.onerror = () => ok(false); setTimeout(() => ok(false), 6000);
    });
    document.head.appendChild(l);
    return fontReady;
  }
  function glyph(x, X, Y, S, t, c, viet) { // vẽ nét khắc màu hiện tại vào ô vuông cạnh S
    x.lineWidth = S * 0.026; x.beginPath(); x.arc(X + S / 2, Y + S / 2, S * 0.435, 0, 7); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (viet) { const w = VIET[t]; x.font = '800 ' + S * (w.length > 4 ? 0.215 : w.length > 3 ? 0.265 : w.length > 2 ? 0.32 : 0.4) + 'px ' + SANS; x.fillText(w, X + S / 2, Y + S * 0.515); return; }
    x.font = '900 ' + S * 0.62 + 'px ' + SERIF; x.fillText(HAN[t][c], X + S / 2, Y + S * 0.515);
  }
  function atlas(S, viet) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = S * 4;
    x.fillStyle = '#000'; x.fillRect(0, 0, S * 4, S * 4); x.fillStyle = x.strokeStyle = '#fff';
    for (let c = 0; c < 2; c++) for (let t = 1; t <= 7; t++) { const i = t - 1 + 8 * c; glyph(x, (i % 4) * S, (i >> 2) * S, S, t, c, viet); }
    return cv;
  }

  // ---------- Bàn nhìn thẳng (2D) ----------
  // Quân cờ vua: dùng ảnh chụp quân 3D (sprites) nếu máy vẽ được 3D, không thì hình bóng tự vẽ.
  const SIL = {
    1: 'M50 22a13 13 0 0 1 8 23l7 6-8 3c1 12 5 18 12 25v8H31v-8c7-7 11-13 12-25l-8-3 7-6a13 13 0 0 1 8-23z',
    2: 'M34 87h38c2-26 2-52-18-62l-4-9-6 8C32 30 26 42 21 52l7 8 12-5c4 0 6-2 8-4-1 12-14 18-14 36z',
    3: 'M50 11l5 6-2 4c10 8 14 18 9 28l-6 4 5 4-4 3c1 10 4 15 11 19v8H32v-8c7-4 10-9 11-19l-4-3 5-4-6-4c-5-10-1-20 9-28l-2-4z',
    4: 'M29 20h9v7h7v-7h10v7h7v-7h9v18l-7 6 3 28 7 7v8H26v-8l7-7 3-28-7-6z',
    5: 'M50 8l5 6-3 5 8 12 9-10 4 5-12 25 4 4-5 4c1 11 5 16 12 20v8H28v-8c7-4 11-9 12-20l-5-4 4-4-12-25 4-5 9 10 8-12-3-5z',
    6: 'M46 5h8v6h6v7h-6v6c12 2 18 8 16 18l-10 12 4 4-4 3c1 10 4 14 11 18v8H29v-8c7-4 10-8 11-18l-4-3 4-4-10-12c-2-10 4-16 16-18v-6h-6v-7h6z',
  };
  function flat(canvas, game, N, o) {
    const g = spec(game, N), z = size(g), x = canvas.getContext('2d');
    let W = 0, H = 0, dpr = 1, px = 10, ox = 0, oy = 0, bg = null, key = '', sprites = o.sprites || null, flip = false, viet = !!o.viet;
    const paths = {};
    function resize(w, h, d) {
      dpr = d || Math.min(2, window.devicePixelRatio || 1); W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      px = Math.min(w / z.w, h / z.h); ox = (w - z.w * px) / 2 + (z.w - (g.cell ? g.c - 1 : g.c - 1)) / 2 * px; oy = (h - z.h * px) / 2 + (z.h - (g.r - 1)) / 2 * px;
    }
    function back() {
      const k = [Math.round(px * dpr), flip, viet].join();
      if (k !== key) { key = k; bg = board(game, N, Math.max(8, Math.round(px * dpr)), flip); }
      return bg;
    }
    const X = (c) => ox + c * px, Y = (r) => oy + r * px;
    function mark(m) {
      const cx = X(m.x), cy = Y(m.y), s = (m.s || 1) * px;
      x.globalAlpha = m.a == null ? 1 : m.a; x.fillStyle = x.strokeStyle = m.col;
      if (m.k === 'sq') { x.fillRect(cx - px / 2, cy - px / 2, px, px); } else if (m.k === 'dot') { x.beginPath(); x.arc(cx, cy, s * 0.15, 0, 7); x.fill(); } else if (m.k === 'ring') { x.lineWidth = s * 0.075; x.beginPath(); x.arc(cx, cy, s * 0.45, 0, 7); x.stroke(); } else if (m.k === 'glow') { x.globalAlpha *= 0.75; const q = x.createRadialGradient(cx, cy, s * 0.15, cx, cy, s * 0.62); q.addColorStop(0, m.col); q.addColorStop(1, 'transparent'); x.fillStyle = q; x.fillRect(cx - s, cy - s, 2 * s, 2 * s); } else if (m.k === 'box') { x.fillRect(cx - s * 0.17, cy - s * 0.17, s * 0.34, s * 0.34); } else if (m.k === 'corner') { const a = s * 0.46, l = s * 0.17; x.lineWidth = s * 0.055; [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([i, j]) => { x.beginPath(); x.moveTo(cx + i * a, cy + j * (a - l)); x.lineTo(cx + i * a, cy + j * a); x.lineTo(cx + i * (a - l), cy + j * a); x.stroke(); }); } else if (m.k === 'line') { x.lineWidth = Math.max(1, s * 0.05); x.beginPath(); x.moveTo(X(0), cy); x.lineTo(X(g.c - 1), cy); x.moveTo(cx, Y(0)); x.lineTo(cx, Y(g.r - 1)); x.stroke(); }
      x.globalAlpha = 1;
    }
    function piece(p) {
      const s = px * (p.s || 1) * (1 + (p.h || 0) * 0.12), cx = X(p.x), cy = Y(p.y) - (p.h || 0) * px * 0.16, R = s * 0.47;
      x.save(); x.globalAlpha = p.a == null ? 1 : p.a;
      const sh = 1 + (p.h || 0) * 2.5;
      if (game === 'cv') {
        x.fillStyle = 'rgba(0,0,0,0.28)'; x.beginPath(); x.ellipse(cx + px * 0.03 * sh, cy + s * 0.36 + px * 0.05 * sh, s * 0.3, s * 0.1, 0, 0, 7); x.fill();
        const sp = sprites && sprites[p.t + 8 * p.c];
        if (sp) x.drawImage(sp, cx - s * 0.5, cy - s * 0.54, s, s);
        else {
          x.translate(cx - s * 0.5, cy - s * 0.52); x.scale(s / 100, s / 100);
          const q = paths[p.t] || (paths[p.t] = new Path2D(SIL[p.t])), gr = x.createLinearGradient(25, 0, 75, 0);
          if (p.c) { gr.addColorStop(0, '#5a4236'); gr.addColorStop(1, '#17100c'); } else { gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, '#cfb78e'); }
          x.fillStyle = gr; x.fill(q); x.strokeStyle = p.c ? '#000' : '#5b4326'; x.lineWidth = 2.5; x.lineJoin = 'round'; x.stroke(q);
        }
      } else {
        x.fillStyle = 'rgba(20,8,0,0.34)'; x.beginPath(); x.arc(cx + px * 0.045 * sh, cy + px * 0.07 * sh, R, 0, 7); x.fill();
        if (game === 'vy') {
          const q = x.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R * 1.05);
          if (p.c) { q.addColorStop(0, '#ffffff'); q.addColorStop(0.6, '#f1efe8'); q.addColorStop(1, '#b9b4a6'); } else { q.addColorStop(0, '#7b7f86'); q.addColorStop(0.35, '#2d2f34'); q.addColorStop(1, '#050506'); }
          x.fillStyle = q; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
        } else {
          const q = x.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
          const A = p.c ? ['#f0cf98', '#d9a865', '#a8713a'] : ['#fdebc8', '#efcd96', '#c6935a'];
          q.addColorStop(0, A[0]); q.addColorStop(0.75, A[1]); q.addColorStop(1, A[2]);
          x.fillStyle = q; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
          x.strokeStyle = 'rgba(70,30,5,0.55)'; x.lineWidth = Math.max(1, R * 0.045); x.stroke();
          x.fillStyle = x.strokeStyle = p.c ? '#16202a' : '#b3161b'; glyph(x, cx - R, cy - R, 2 * R, p.t, p.c, viet);
        }
      }
      x.restore();
    }
    return {
      kind: 'flat', resize: resize, ratio: () => z.h / z.w,
      draw(f) {
        x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
        const b = back(), w = z.w * px, h = z.h * px, bx = (W - w) / 2, by = (H - h) / 2, r = px * 0.12;
        x.save(); x.beginPath(); if (x.roundRect) x.roundRect(bx, by, w, h, r); else x.rect(bx, by, w, h); x.clip(); x.drawImage(b, bx, by, w, h); x.restore();
        f.marks.filter((m) => !m.top).forEach(mark); f.pieces.forEach(piece); f.marks.filter((m) => m.top).forEach(mark);
      },
      pick(a, b) { const c = Math.round((a - ox) / px), r = Math.round((b - oy) / px), ok = c >= 0 && r >= 0 && c < g.c && r < g.r && Math.abs(a - X(c)) < px * 0.75 && Math.abs(b - Y(r)) < px * 0.75; return ok ? { x: c, y: r, piece: null } : null; },
      // Vẽ một quân lên canvas vuông (khay quân bị bắt).
      piece(cv, t, c) { const o0 = [px, ox, oy]; const c2 = cv.getContext('2d'); W = cv.width; canvas.width = canvas.height = W; px = W * (game === 'cv' ? 1 : 1.02); ox = oy = W / 2; piece({ t: t, c: c, x: 0, y: 0 }); c2.drawImage(canvas, 0, 0); [px, ox, oy] = o0; },
      free(a, b) { return { x: (a - ox) / px, y: (b - oy) / px }; },
      where(c, r) { return { x: X(c), y: Y(r), px: px }; },
      set(k, v) { if (k === 'flip') flip = v; else if (k === 'viet') viet = v; else if (k === 'sprites') sprites = v; else if (k === 'font') key = ''; },
      destroy() { },
    };
  }
  // Hình nhỏ ở sảnh: góc bàn với vài quân.
  function thumb(cv, game) {
    const S = 2, w = 92 * S, h = 72 * S, x = cv.getContext('2d'), tmp = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const f = flat(tmp, game, 9, {}), P = { cv: [[6, 0, 1, 1.55], [5, 1, 2.2, 0.85], [2, 0, 2.55, 2.1], [1, 1, 1.3, 0.55]], ct: [[4, 1, 0, 0], [5, 1, 2, 0], [1, 0, 1, 1]], vy: [[1, 0, 1, 1], [1, 1, 2, 1], [1, 0, 2, 2], [1, 1, 1, 2], [1, 0, 3, 1], [1, 1, 3, 2]] }[game];
    const cell = game === 'cv' ? 30 * S : game === 'ct' ? 34 * S : 25 * S, b = board(game, 9, cell, false, false), pd = spec(game, 9).pad * cell;
    x.save(); if (x.roundRect) { x.beginPath(); x.roundRect(0, 0, w, h, 10 * S); x.clip(); }
    x.drawImage(b, game === 'cv' ? -pd : -cell * 0.35, game === 'cv' ? -pd : -cell * 0.35);
    P.forEach((p) => { const c = document.createElement('canvas'), s = Math.round(cell * (game === 'cv' ? 1.35 : 0.98)); c.width = c.height = s; f.piece(c, p[0], p[1]); const k = game === 'cv' ? 0 : pd - cell * 0.25; x.drawImage(c, k + p[2] * cell - s / 2 - (game === 'vy' ? cell * 0.35 : 0), k + p[3] * cell - s / 2 - (game === 'vy' ? cell * 0.35 : 0)); });
    x.restore();
  }
  VST.duelArt = { thumb, spec, size, board, atlas, loadFont, flat, glyph, HAN, VIET, mix, wood };
})();
