// Bàn Cờ tỷ phú xuyên Việt dựng 3D bằng code (three.js, nạp từ CDN khi mở bàn): mặt bàn vẽ trên canvas, cảnh, nhà, quân cờ, xúc xắc là khối hình học.
// Không dùng ảnh. Máy không có WebGL hoặc không tải được thư viện thì tự chuyển sang bàn phẳng vẽ bằng canvas (cùng giao diện hàm).
window.VST = window.VST || {};
(function () {
  const LIB = 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.min.js';
  const ES = VST.estate, B = ES.BOARD, G = ES.GROUPS;
  const C = 1.6, H = 6.1, BAND = 0.4; // cỡ ô góc, nửa cạnh bàn, bề dày dải màu (đơn vị = bề rộng một ô)
  const PC = ['#3b82f6', '#f97316', '#10b981', '#c061f0'];
  const FONT = "'Be Vietnam Pro', system-ui, sans-serif";

  // Tâm ô, cạnh bàn (0 dưới, 1 trái, 2 trên, 3 phải), hướng vào trong.
  function spot(i) {
    const s = Math.floor(i / 10), k = i % 10, e = H - C / 2, p = H - C - (k - 0.5);
    const inn = [[0, -1], [1, 0], [0, 1], [-1, 0]][s];
    if (!k) return { x: [e, -e, -e, e][s], z: [e, e, -e, -e][s], side: s, corner: true, inn: inn, w: C, d: C };
    return { x: [p, -e, -p, e][s], z: [e, p, -e, -p][s], side: s, corner: false, inn: inn, w: s % 2 ? C : 1, d: s % 2 ? 1 : C };
  }
  function tileAt(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > H + 0.15) return -1;
    for (let i = 0; i < 40; i++) { const s = spot(i); if (Math.abs(x - s.x) <= s.w / 2 + 0.001 && Math.abs(z - s.z) <= s.d / 2 + 0.001) return i; }
    return -1;
  }
  // Chỗ đứng của quân thứ k trong m quân cùng ô (jail: đứng trên đảo).
  function stand(i, k, m, jailed) {
    const s = spot(i), a = m > 1 ? 0.2 : 0;
    const dx = m > 1 ? (k % 2 ? a : -a) : 0, dz = m > 2 ? (k > 1 ? a : -a) : 0;
    if (i === ES.ISLAND) return jailed ? { x: s.x + 0.2 + dx * 0.8, z: s.z - 0.2 + dz * 0.8, y: 0.16 } : { x: s.x - 0.6, z: s.z - 0.5 + k * 0.32, y: 0 };
    if (s.corner) return { x: s.x + dx * 1.3, z: s.z + 0.3 + dz, y: 0 };
    return s.side % 2 ? { x: s.x - s.inn[0] * 0.1 + dx, z: s.z - 0.12 + dz * 0.8, y: 0 } : { x: s.x + dx, z: s.z - s.inn[1] * 0.02 + dz, y: 0 };
  }

  // ---------- Mặt bàn ----------
  function paint(c, u) { // c: canvas 2D đã dời gốc về tâm bàn, 1 đơn vị = u điểm ảnh
    const R = function (x, z, w, d, col) { c.fillStyle = col; c.fillRect((x - w / 2) * u, (z - d / 2) * u, w * u, d * u); };
    const text = function (t, x, z, size, col, max, weight) {
      const words = t.split(' '); let lines = [t];
      c.font = (weight || 700) + ' ' + size * u + 'px ' + FONT;
      if (c.measureText(t).width > max * u && words.length > 1) {
        let best = null; for (let k = 1; k < words.length; k++) { const l = [words.slice(0, k).join(' '), words.slice(k).join(' ')], m = Math.max(c.measureText(l[0]).width, c.measureText(l[1]).width); if (!best || m < best.m) best = { m: m, l: l }; }
        lines = best.l;
      }
      const wide = Math.max.apply(null, lines.map(function (l) { return c.measureText(l).width; })), k = Math.min(1, max * u / wide);
      c.font = (weight || 700) + ' ' + size * k * u + 'px ' + FONT; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
      lines.forEach(function (l, j) { c.fillText(l, x * u, (z + (j - (lines.length - 1) / 2) * size * k * 1.08) * u); });
    };
    const disc = function (x, z, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x * u, z * u, r * u, 0, 7); c.fill(); };
    // Giữa bàn: đồng cỏ, sông, đường mòn.
    const inn = H - C, g0 = c.createRadialGradient(0, 0, 0.5 * u, 0, 0, 6.4 * u);
    g0.addColorStop(0, '#a9d977'); g0.addColorStop(0.7, '#7fc25f'); g0.addColorStop(1, '#5da64f');
    c.fillStyle = '#f3e7c9'; c.fillRect(-H * u, -H * u, 2 * H * u, 2 * H * u);
    c.fillStyle = g0; c.fillRect(-inn * u, -inn * u, 2 * inn * u, 2 * inn * u);
    c.save(); c.beginPath(); c.rect(-inn * u, -inn * u, 2 * inn * u, 2 * inn * u); c.clip();
    const river = function (w, col) { c.strokeStyle = col; c.lineWidth = w * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(-5 * u, -2.6 * u); c.bezierCurveTo(-2.6 * u, -4.2 * u, -2.2 * u, 0.4 * u, -3.2 * u, 1.6 * u); c.bezierCurveTo(-4 * u, 2.8 * u, -1 * u, 3.2 * u, 0.6 * u, 3.7 * u); c.lineTo(5.2 * u, 3.6 * u); c.stroke(); };
    river(0.95, '#d9ecb0'); river(0.74, '#4fb4dd'); river(0.36, '#7fd0ee');
    for (let k = 0; k < 26; k++) { const x = ((k * 73) % 90) / 10 - 4.5, z = ((k * 47) % 88) / 10 - 4.4; disc(x, z, 0.12 + (k % 4) * 0.05, k % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(40,110,40,0.12)'); }
    c.restore();
    disc(0.2, -0.3, 2.05, 'rgba(255,255,255,0.16)'); disc(0.2, -0.3, 1.86, 'rgba(255,255,255,0.12)');
    c.save(); c.translate(0.2 * u, -0.3 * u); c.rotate(-0.12); text('CỜ TỶ PHÚ', 0, -0.2, 0.56, '#ffffff', 3.3, 800); text('XUYÊN VIỆT', 0, 0.36, 0.34, '#fff3b0', 3, 800); c.restore();

    B.forEach(function (b, i) {
      const s = spot(i), out = [-s.inn[0], -s.inn[1]];
      R(s.x, s.z, s.w, s.d, '#fffaf0');
      if (b.k === 'land') {
        const col = G[b.g].color, q = C / 2 - BAND / 2;
        R(s.x + s.inn[0] * q, s.z + s.inn[1] * q, s.side % 2 ? BAND : 1, s.side % 2 ? 1 : BAND, col);
        c.globalAlpha = 0.13; R(s.x - s.inn[0] * BAND / 2, s.z - s.inn[1] * BAND / 2, s.side % 2 ? C - BAND : 1, s.side % 2 ? 1 : C - BAND, col); c.globalAlpha = 1;
      }
      const tx = s.side % 2 ? s.x + out[0] * 0.18 : s.x, tz = s.side % 2 ? s.z + 0.15 : s.z + (s.side === 0 ? 0.49 : -0.46);
      if (b.k === 'land') text(b.name, tx, tz, 0.225, '#2b2118', s.side % 2 ? 1.02 : 0.82);
      if (b.k === 'go' || b.k === 'power') {
        const col = b.k === 'go' ? '#4b5a6b' : '#1f8f8a', q = C / 2 - BAND / 2;
        R(s.x + s.inn[0] * q, s.z + s.inn[1] * q, s.side % 2 ? BAND : 1, s.side % 2 ? 1 : BAND, col);
        text(b.name, tx, tz, 0.205, '#2b2118', s.side % 2 ? 1.02 : 0.82);
      }
      if (b.k === 'chance' || b.k === 'luck') {
        const ch = b.k === 'chance';
        R(s.x, s.z, s.w - 0.08, s.d - 0.08, ch ? '#7c5cf0' : '#12a594');
        disc(s.x, s.z - 0.06, 0.4, 'rgba(255,255,255,0.2)');
        text(ch ? '?' : '★', s.x, s.z - 0.03, 0.72, '#ffffff', 0.9, 800);
      }
      if (b.k === 'tax') {
        [[-0.2, 0.02], [0.18, 0.06], [0, -0.16]].forEach(function (p) { disc(s.x + p[0], s.z + p[1] - 0.12, 0.21, '#b97a11'); disc(s.x + p[0], s.z + p[1] - 0.15, 0.2, '#ffc93c'); disc(s.x + p[0], s.z + p[1] - 0.15, 0.13, '#f0a81f'); });
        text('−' + b.v, s.x, s.z + (s.side === 0 ? 0.42 : 0.38), 0.25, '#c0392b', 0.95, 800);
      }
      if (i === 0) { R(s.x, s.z, C, C, '#e2483d'); text('BẮT ĐẦU', s.x, s.z + 0.55, 0.25, '#ffffff', 1.45, 800); text('+' + ES.SALARY, s.x - 0.02, s.z - 0.52, 0.34, '#ffe27a', 1.4, 800); }
      if (i === ES.ISLAND) { R(s.x, s.z, C, C, '#ecd9a8'); R(s.x + 0.2, s.z - 0.2, C - 0.4, C - 0.4, '#38a9d8'); for (let k = 0; k < 4; k++) { c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 0.03 * u; c.beginPath(); c.arc((s.x + 0.2) * u, (s.z - 0.2) * u, (0.46 + k * 0.07) * u, k, k + 2.2); c.stroke(); } text('THĂM ĐẢO', s.x + 0.12, s.z + 0.6, 0.2, '#7a5a1e', 1.25, 800); }
      if (i === ES.REST) { R(s.x, s.z, C, C, '#cfe8c5'); text('TRÀ ĐÁ', s.x, s.z - 0.62, 0.23, '#2d6a3e', 1.4, 800); }
      if (i === ES.GOISLE) { R(s.x, s.z, C, C, '#2f6fb3'); text('RA ĐẢO', s.x, s.z - 0.6, 0.27, '#ffffff', 1.4, 800); }
      c.strokeStyle = '#c9b48a'; c.lineWidth = 0.028 * u; c.strokeRect((s.x - s.w / 2) * u, (s.z - s.d / 2) * u, s.w * u, s.d * u);
    });
  }
  function boardCanvas(px) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const c = cv.getContext('2d'); c.translate(px / 2, px / 2); paint(c, px / (2 * H));
    return cv;
  }

  // ---------- Khối hình ----------
  function mesher(T) {
    const pos = [], nor = [], col = [], tmp = new T.Object3D(), color = new T.Color();
    const add = function (geo, hex, x, y, z, rx, ry, rz, sx, sy, sz) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      tmp.position.set(x || 0, y || 0, z || 0); tmp.rotation.set(rx || 0, ry || 0, rz || 0); tmp.scale.set(sx || 1, sy || 1, sz || 1); tmp.updateMatrix();
      const p = g.attributes.position.clone().applyMatrix4(tmp.matrix), n = new T.BufferAttribute(new Float32Array(p.count * 3), 3), q = new T.BufferGeometry();
      q.setAttribute('position', p); q.setAttribute('normal', n); q.computeVertexNormals();
      color.set(hex);
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.attributes.normal.getX(i), q.attributes.normal.getY(i), q.attributes.normal.getZ(i)); col.push(color.r, color.g, color.b); }
    };
    const M = {
      box: function (w, h, d, hex, x, y, z, ry, rx, rz) { add(new T.BoxGeometry(w, h, d), hex, x, y + h / 2, z, rx, ry, rz); return M; },
      cyl: function (r1, r2, h, n, hex, x, y, z, rx, rz) { add(new T.CylinderGeometry(r1, r2, h, n), hex, x, y + h / 2, z, rx, 0, rz); return M; },
      ball: function (r, hex, x, y, z, sx, sy, sz) { add(new T.IcosahedronGeometry(r, 1), hex, x, y, z, 0, 0, 0, sx, sy, sz); return M; },
      // Mái dốc hai bên: rộng w (theo x), cao h, sâu d.
      roof: function (w, h, d, hex, x, y, z, ry) { const s = new T.CylinderGeometry(1, 1, 1, 3); s.rotateX(Math.PI / 2); s.rotateZ(Math.PI); s.translate(0, 0.5, 0); add(s, hex, x, y, z, 0, ry, 0, w / 1.732, h / 1.5, d); return M; },
      put: function (geo, hex, x, y, z, rx, ry, rz, sx, sy, sz) { add(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz); return M; },
      geo: function () { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); return g; },
    };
    return M;
  }

  function scenery(T, M) {
    const palm = function (x, z, s) { s = s || 1; for (let k = 0; k < 4; k++) M.cyl(0.035 * s, 0.045 * s, 0.17 * s, 5, '#a9743f', x + k * 0.022 * s, k * 0.155 * s, z); for (let k = 0; k < 6; k++) { const a = k * 1.047; M.put(new T.ConeGeometry(0.075 * s, 0.38 * s, 3), k % 2 ? '#2f9e44' : '#40b058', x + 0.09 * s + Math.cos(a) * 0.15 * s, 0.6 * s, z + Math.sin(a) * 0.15 * s, Math.sin(a) * 1.9, 0, -Math.cos(a) * 1.9); } M.ball(0.04 * s, '#7a4a1f', x + 0.1 * s, 0.58 * s, z + 0.04 * s); };
    const pine = function (x, z, s) { s = s || 1; M.cyl(0.03 * s, 0.04 * s, 0.14 * s, 5, '#7b5230', x, 0, z).cyl(0, 0.19 * s, 0.3 * s, 7, '#1f7a4a', x, 0.12 * s, z).cyl(0, 0.15 * s, 0.26 * s, 7, '#2a8f57', x, 0.28 * s, z).cyl(0, 0.1 * s, 0.2 * s, 7, '#37a568', x, 0.43 * s, z); };
    const tree = function (x, z, s) { s = s || 1; M.cyl(0.03 * s, 0.04 * s, 0.18 * s, 5, '#7b5230', x, 0, z).ball(0.17 * s, '#3fa34d', x, 0.28 * s, z).ball(0.12 * s, '#57b85f', x + 0.09 * s, 0.35 * s, z + 0.05 * s); };
    const karst = function (x, z, s, h) { M.cyl(0.13 * s, 0.34 * s, h, 7, '#8d9a8f', x, 0, z).ball(0.2 * s, '#4f9d58', x, h, z, 1, 0.7, 1).ball(0.17 * s, '#5bab62', x - 0.17 * s, h * 0.66, z + 0.1 * s, 1, 0.6, 1).ball(0.15 * s, '#4a9150', x + 0.18 * s, h * 0.5, z + 0.12 * s, 1, 0.6, 1); };
    const hut = function (x, z, ry, wall, roof, s) { s = s || 1; M.box(0.42 * s, 0.24 * s, 0.32 * s, wall, x, 0, z, ry).roof(0.56 * s, 0.24 * s, 0.42 * s, roof, x, 0.24 * s, z, ry); };
    const boat = function (x, y, z, ry, hull, s) { s = s || 1; M.put(new T.CylinderGeometry(0.13 * s, 0.07 * s, 0.56 * s, 6), hull, x, y + 0.06 * s, z, Math.PI / 2, 0, ry, 1, 1, 0.8); M.put(new T.CylinderGeometry(0.1 * s, 0.1 * s, 0.22 * s, 8, 1, false, 0, Math.PI), '#d9b56a', x, y + 0.11 * s, z, 0, ry, Math.PI / 2); };
    const temple = function (x, z, s) { let w = 0.95 * s, y = 0; ['#c8392b', '#b83227', '#a62c22'].forEach(function (r, k) { M.box(w * 0.72, 0.17 * s, w * 0.5, '#f0d9a8', x, y, z).roof(w * 1.05, 0.2 * s, w * 0.74, r, x, y + 0.17 * s, z); M.box(w * 0.05, 0.17 * s, w * 0.52, '#8e2a1f', x - w * 0.3, y, z).box(w * 0.05, 0.17 * s, w * 0.52, '#8e2a1f', x + w * 0.3, y, z); y += 0.3 * s; w *= 0.68; }); M.cyl(0.012 * s, 0.03 * s, 0.2 * s, 5, '#f4c542', x, y - 0.02, z); };
    const tower = function (x, z, w, h, col, glass) { M.box(w, h, w, col, x, 0, z); for (let y = 0.1; y < h - 0.08; y += 0.13) { M.box(w * 1.03, 0.055, w * 0.78, glass, x, y, z).box(w * 0.78, 0.055, w * 1.03, glass, x, y, z); } M.box(w * 0.5, 0.06, w * 0.5, '#e8edf2', x, h, z); };
    const brolly = function (x, z, a, b) { M.cyl(0.013, 0.013, 0.34, 5, '#ffffff', x, 0, z); for (let k = 0; k < 8; k++) M.put(new T.CylinderGeometry(0, 0.24, 0.13, 1, 1, false, k * Math.PI / 4, Math.PI / 4), k % 2 ? a : b, x, 0.36, z); };
    const E = H - C - 0.5, sx = function (i) { return spot(i).x; }, sz = function (i) { return spot(i).z; };

    // Cạnh dưới (đất mũi, sông nước): đứng phía trong bàn.
    palm(sx(1) + 0.2, E, 1.1); palm(sx(1) - 0.25, E + 0.15, 0.9); palm(sx(2), E - 0.1, 1.15); hut(sx(2) - 0.5, E, 0.2, '#e8c98f', '#a9743f', 1);
    (function (x, z) { M.box(0.78, 0.3, 0.3, '#f4b400', x, 0.07, z).box(0.8, 0.11, 0.31, '#bfe6f7', x, 0.21, z).box(0.8, 0.045, 0.32, '#e2483d', x, 0.1, z); [-0.26, 0.26].forEach(function (d) { M.put(new T.CylinderGeometry(0.075, 0.075, 0.34, 10), '#22262b', x + d, 0.075, z, Math.PI / 2, 0, 0); }); })(sx(4), E + 0.05);
    boat(sx(5) + 0.1, 0.02, E - 0.45, 1.35, '#8a4b25', 1.25); boat(sx(6) - 0.2, 0.02, E - 0.6, 1.7, '#a8572a', 1.05); boat(sx(7), 0.02, E - 0.6, 1.45, '#7d4a2a', 1.2);
    palm(sx(7) - 0.5, E + 0.2, 1); palm(sx(9) + 0.1, E + 0.1, 1.15); hut(sx(8) - 0.2, E + 0.1, -0.15, '#f0dcae', '#c0392b', 0.95); tree(sx(6) + 0.3, E + 0.2, 1);
    // Cạnh trái (cao nguyên, biển xanh).
    [[-0.1, 0.1, 1.2], [0.3, -0.25, 1], [-0.25, -0.5, 1.35], [0.25, -0.95, 1.1], [-0.2, -1.3, 1]].forEach(function (p) { pine(-E + p[0], sz(11) + p[1], p[2]); });
    pine(-E - 0.1, sz(14), 1.2); pine(-E + 0.35, sz(14) + 0.3, 0.95); hut(-E + 0.05, sz(14) - 0.5, 0.5, '#fbeee0', '#c2452f', 0.9);
    M.cyl(0.03, 0.06, 1.05, 8, '#f5f7fa', -E + 0.1, 0, sz(12) - 0.2);
    M.cyl(0.6, 0.72, 0.05, 14, '#f2dd9b', -E + 0.15, 0, sz(16) - 0.1); brolly(-E + 0.1, sz(16), '#e2483d', '#ffffff'); palm(-E + 0.5, sz(16) - 0.35, 0.95);
    (function (x, z) { ['#d23b30', '#2f6fd0', '#2f6fd0'].forEach(function (c, k) { M.box(0.27, 0.25, 0.42, c, x, 0.08, z + (k - 1) * 0.46).box(0.28, 0.08, 0.36, '#d8f0fb', x, 0.2, z + (k - 1) * 0.46).box(0.24, 0.03, 0.42, '#eef2f5', x, 0.33, z + (k - 1) * 0.46); }); M.box(0.42, 0.03, 1.6, '#8b7a65', x, 0, z).box(0.03, 0.05, 1.6, '#5c6670', x - 0.12, 0.02, z).box(0.03, 0.05, 1.6, '#5c6670', x + 0.12, 0.02, z); })(-E + 0.05, sz(17) - 0.15);
    M.cyl(0.62, 0.74, 0.05, 14, '#f2dd9b', -E + 0.15, 0, sz(19) + 0.1); brolly(-E + 0.05, sz(19) + 0.3, '#1e9bd7', '#ffffff'); brolly(-E + 0.45, sz(19) - 0.1, '#f4b400', '#ffffff');
    // Cạnh trên (di sản, hang động): làm phông phía sau bàn, cao được.
    const T0 = -H - 0.62;
    palm(sx(21) - 0.4, T0, 1.2); hut(sx(21) + 0.15, T0, 0, '#f3e2b9', '#b5482f', 1.35);
    ['#ffd54a', '#e2483d', '#f08a24', '#ffd54a'].forEach(function (c, k) { M.ball(0.075, c, sx(23) - 0.45 + k * 0.3, 0.72 + (k % 2) * 0.05, T0 + 0.3, 1, 1.25, 1); });
    hut(sx(23) - 0.28, T0, 0, '#f2c14e', '#9c4a2e', 1.35); hut(sx(23) + 0.32, T0 - 0.05, 0, '#f6d27a', '#8a4029', 1.2); temple(sx(24) + 0.05, T0 - 0.1, 1.25);
    (function (x, z) { M.put(new T.CylinderGeometry(0.2, 0.12, 1.05, 6), '#2c5f8a', x, 0.13, z, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.9); M.box(0.2, 0.2, 0.2, '#ffffff', x + 0.32, 0.22, z).box(0.16, 0.12, 0.2, '#e2483d', x - 0.3, 0.22, z).box(0.16, 0.12, 0.2, '#f4b400', x - 0.12, 0.22, z).box(0.16, 0.12, 0.2, '#2fa84f', x + 0.06, 0.22, z).box(0.16, 0.12, 0.2, '#3558d6', x - 0.2, 0.34, z); })(sx(25), T0 + 0.05);
    karst(sx(26) - 0.2, T0 - 0.1, 1.5, 1.15); karst(sx(26) + 0.45, T0 - 0.2, 1.2, 0.8);
    M.cyl(0.03, 0.03, 0.5, 5, '#8a97a3', sx(27) - 0.16, 0, T0).cyl(0.03, 0.03, 0.5, 5, '#8a97a3', sx(27) + 0.16, 0, T0).cyl(0.03, 0.03, 0.5, 5, '#8a97a3', sx(27), 0, T0 - 0.16).cyl(0.27, 0.27, 0.34, 12, '#35a7c9', sx(27), 0.48, T0).cyl(0, 0.3, 0.16, 12, '#e8edf2', sx(27), 0.82, T0);
    karst(sx(28), T0 - 0.15, 1.35, 0.95); karst(sx(29) - 0.1, T0 - 0.1, 1.7, 1.35); karst(sx(29) + 0.6, T0 - 0.15, 1.3, 0.9);
    // Cạnh phải (vịnh, ruộng bậc thang, đô thành).
    M.cyl(0.95, 0.95, 0.03, 18, '#3fb0dc', E - 0.2, 0, sz(32) + 0.1); karst(E + 0.05, sz(31) + 0.1, 0.95, 0.55); karst(E - 0.45, sz(32) - 0.1, 0.8, 0.45); karst(E + 0.2, sz(33) - 0.15, 1, 0.62);
    boat(E - 0.35, 0.04, sz(32) + 0.55, 0.5, '#7d3f20', 1); M.put(new T.CylinderGeometry(0, 0.2, 0.42, 3), '#d9632b', E - 0.35, 0.36, sz(32) + 0.55, 0, 0.5, 0, 1, 1, 0.2);
    ['#6cb84f', '#8fce5e', '#b9dc62', '#e0d85e', '#8fce5e'].forEach(function (c, k) { M.cyl(0.62 - k * 0.12, 0.66 - k * 0.12, 0.1, 9, c, E, k * 0.095, sz(34)); });
    (function (x, z) { M.put(new T.CylinderGeometry(0.1, 0.1, 0.95, 9), '#ffffff', x, 0.3, z, Math.PI / 2, 0, 0); M.ball(0.1, '#ffffff', x, 0.3, z - 0.47).box(1.05, 0.03, 0.2, '#dbe4ec', x, 0.28, z).box(0.4, 0.03, 0.13, '#dbe4ec', x, 0.32, z + 0.42).box(0.03, 0.24, 0.16, '#e2483d', x, 0.34, z + 0.42).box(0.07, 0.28, 0.07, '#8a97a3', x, 0, z).box(0.55, 0.02, 1.3, '#59636e', x, 0, z); })(E - 0.05, sz(35));
    tower(E + 0.15, sz(37) + 0.1, 0.36, 1.15, '#6d8bb5', '#cfe6fb'); tower(E - 0.35, sz(37) + 0.35, 0.3, 0.75, '#c7a26b', '#fbe6b5'); tower(E - 0.2, sz(37) - 0.3, 0.28, 0.95, '#8aa3a8', '#d7f3f2');
    M.cyl(0.55, 0.55, 0.03, 16, '#3fb48f', E - 0.05, 0, sz(39)).cyl(0.2, 0.24, 0.07, 10, '#6cb84f', E - 0.05, 0.01, sz(39)).box(0.22, 0.2, 0.22, '#e6e0d0', E - 0.05, 0.07, sz(39)).box(0.16, 0.16, 0.16, '#efe9da', E - 0.05, 0.27, sz(39)).roof(0.22, 0.12, 0.22, '#8c8271', E - 0.05, 0.43, sz(39)); tree(E + 0.4, sz(39) + 0.2, 0.9); tree(E - 0.55, sz(39) - 0.3, 0.8);

    // Bốn góc.
    const a = spot(0); M.box(0.09, 0.8, 0.09, '#ffd54a', a.x - 0.55, 0, a.z - 0.05).box(0.09, 0.8, 0.09, '#ffd54a', a.x + 0.55, 0, a.z - 0.05).box(1.3, 0.2, 0.12, '#ffffff', a.x, 0.78, a.z - 0.05); for (let k = 0; k < 8; k++) M.box(0.16, 0.1, 0.13, k % 2 ? '#22262b' : '#ffffff', a.x - 0.57 + k * 0.163, k % 2 ? 0.78 : 0.88, a.z - 0.05);
    const o = spot(ES.ISLAND), ox = o.x + 0.2, oz = o.z - 0.2; M.cyl(0.42, 0.55, 0.16, 11, '#f1d58c', ox, 0, oz).cyl(0.3, 0.4, 0.03, 9, '#8ccf62', ox + 0.05, 0.155, oz - 0.08); palm(ox + 0.27, oz - 0.24, 1.3); hut(ox - 0.2, oz - 0.27, 0.4, '#b98a4e', '#8a6432', 0.62);
    const r = spot(ES.REST); M.cyl(0.02, 0.02, 0.72, 6, '#d6dde3', r.x - 0.25, 0, r.z - 0.2); for (let k = 0; k < 8; k++) M.put(new T.CylinderGeometry(0, 0.52, 0.22, 1, 1, false, k * Math.PI / 4, Math.PI / 4), k % 2 ? '#1f9d55' : '#ffffff', r.x - 0.25, 0.76, r.z - 0.2); M.box(0.36, 0.2, 0.26, '#3b82f6', r.x - 0.3, 0, r.z - 0.1).cyl(0.06, 0.07, 0.13, 8, '#cfd8de', r.x - 0.36, 0.2, r.z - 0.1).cyl(0.03, 0.025, 0.08, 7, '#d8a13a', r.x - 0.2, 0.2, r.z - 0.06); [[0.05, 0.05], [-0.62, 0.05]].forEach(function (p) { M.cyl(0.07, 0.085, 0.12, 7, '#e2483d', r.x + p[0], 0, r.z + p[1]); });
    const q = spot(ES.GOISLE); M.put(new T.CylinderGeometry(0.26, 0.13, 1.1, 6), '#ffffff', q.x, 0.12, q.z - 0.02, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.8); M.box(0.42, 0.2, 0.3, '#2f6fb3', q.x - 0.05, 0.24, q.z - 0.02).box(0.36, 0.1, 0.32, '#d8f0fb', q.x - 0.05, 0.3, q.z - 0.02).box(0.09, 0.07, 0.07, '#e2483d', q.x - 0.13, 0.44, q.z - 0.02).box(0.09, 0.07, 0.07, '#3b82f6', q.x + 0.02, 0.44, q.z - 0.02);
    // Giữa bàn: hai chồng thẻ, cây rải rác.
    M.box(0.95, 0.2, 0.66, '#f4f1ea', 2.55, 0, -1.9, 0.35).box(0.97, 0.05, 0.68, '#7c5cf0', 2.55, 0.2, -1.9, 0.35).box(0.95, 0.2, 0.66, '#f4f1ea', -1.7, 0, 2, 0.3).box(0.97, 0.05, 0.68, '#12a594', -1.7, 0.2, 2, 0.3);
    [[-1.4, -3.3, 1.1], [-0.5, -3.5, 0.9], [1.1, -3.4, 1], [2.9, -3.1, 1.15], [2.8, 0.4, 0.9], [2.6, 2.4, 1], [1.4, 2.8, 0.9], [-2.1, -0.9, 0.85], [0.2, 2.6, 0.8]].forEach(function (p, k) { (k % 3 ? tree : pine)(p[0], p[1], p[2]); });
  }

  function pieces(T) { // bốn quân: nón lá, đèn lồng, thuyền buồm, hoa sen; đứng trên đế màu của người chơi
    return PC.map(function (col, k) {
      const M = mesher(T), dark = new T.Color(col).multiplyScalar(0.62).getStyle();
      M.cyl(0.21, 0.24, 0.07, 18, dark, 0, 0, 0).cyl(0.17, 0.2, 0.05, 18, '#ffffff', 0, 0.07, 0).cyl(0.09, 0.16, 0.22, 14, col, 0, 0.12, 0);
      if (k === 0) M.ball(0.11, '#f3cfa4', 0, 0.42, 0).cyl(0, 0.27, 0.2, 18, '#f5e3ae', 0, 0.44, 0).cyl(0.272, 0.272, 0.015, 18, col, 0, 0.435, 0);
      else if (k === 1) { M.ball(0.17, '#e2483d', 0, 0.52, 0, 1, 1.12, 1).cyl(0.08, 0.08, 0.05, 10, '#ffd54a', 0, 0.68, 0).cyl(0.08, 0.08, 0.05, 10, '#ffd54a', 0, 0.32, 0).cyl(0.01, 0.01, 0.12, 4, '#ffd54a', 0, 0.73, 0); } else if (k === 2) { M.put(new T.CylinderGeometry(0.14, 0.08, 0.46, 6), '#8a4b25', 0, 0.4, 0, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.8); M.cyl(0.012, 0.012, 0.46, 5, '#5b3a1e', 0, 0.42, 0); M.put(new T.CylinderGeometry(0, 0.21, 0.42, 3), '#fff4d6', 0.02, 0.68, 0, 0, 0, 0, 1, 1, 0.18); } else { for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4; M.put(new T.ConeGeometry(0.075, 0.3, 5), j % 2 ? '#ff9ec4' : '#ff7fb0', Math.cos(a) * 0.11, 0.46, Math.sin(a) * 0.11, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); } M.cyl(0.07, 0.05, 0.12, 9, '#ffd54a', 0, 0.38, 0); }
      return M.geo();
    });
  }
  function houseGeo(T, col) { const M = mesher(T); M.box(0.195, 0.2, 0.24, '#fff6e3', 0, 0, 0).roof(0.245, 0.17, 0.3, col, 0, 0.2, 0).box(0.06, 0.11, 0.02, '#8a5a33', 0, 0, 0.125).box(0.035, 0.1, 0.035, '#9b4a34', 0.05, 0.27, -0.06); return M.geo(); }
  function hotelGeo(T, col) {
    const M = mesher(T); M.box(0.62, 0.1, 0.34, '#e9dcc3', 0, 0, 0).box(0.44, 0.78, 0.28, '#fff6e3', 0, 0.1, 0);
    for (let y = 0; y < 5; y++) for (let x = -1; x < 2; x++) M.box(0.085, 0.085, 0.3, y % 2 === (x & 1) ? '#ffd976' : '#7cc3ea', x * 0.135, 0.18 + y * 0.135, 0);
    M.box(0.5, 0.06, 0.34, col, 0, 0.88, 0).box(0.24, 0.13, 0.2, col, 0, 0.94, 0).cyl(0.008, 0.008, 0.24, 4, '#c9d1d8', 0.17, 0.94, 0).box(0.02, 0.09, 0.13, '#e2483d', 0.17, 1.08, 0.07).box(0.2, 0.05, 0.12, col, 0, 0.16, 0.18);
    return M.geo();
  }

  const easeOut = function (t) { return 1 - Math.pow(1 - t, 3); }, inOut = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(2 - 2 * t, 2) / 2; };
  const back = function (t) { const c = 2.2; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  // o: { onTile(i) }. Trả về { set, play, focus, home, resize, destroy, kind }.
  function make3d(T, el, o) {
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.NoToneMapping;
    const cv = renderer.domElement; cv.className = 'cp-canvas'; el.appendChild(cv);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.5, 90), root = new T.Group();
    scene.add(root);
    scene.add(new T.HemisphereLight('#f2f7ff', '#c9b594', 1.7));
    const sun = new T.DirectionalLight('#fff3dc', 1.75); sun.position.set(-6.5, 12, 5.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 32 }); scene.add(sun);
    const vmat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
    const mesh = function (geo, mat, cast) { const m = new T.Mesh(geo, mat || vmat); m.castShadow = cast !== false; m.receiveShadow = true; return m; };

    // Thân bàn và mặt bàn.
    const base = mesher(T); base.box(2 * H + 0.5, 0.5, 2 * H + 1.75, '#7a4a28', 0, -0.56, -0.62).box(2 * H + 0.34, 0.08, 2 * H + 1.6, '#c98d4e', 0, -0.08, -0.62).box(2 * H + 0.2, 0.05, 1.15, '#79b95a', 0, -0.02, -H - 0.62);
    root.add(mesh(base.geo()));
    const tex = new T.CanvasTexture(boardCanvas(2048)); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const topMesh = mesh(new T.PlaneGeometry(2 * H, 2 * H), new T.MeshStandardMaterial({ map: tex, roughness: 0.85 }), false); topMesh.rotation.x = -Math.PI / 2; topMesh.position.y = 0.012; root.add(topMesh);
    const land = mesher(T); scenery(T, land); root.add(mesh(land.geo()));
    // Cánh quạt gió.
    const fan = mesher(T); for (let k = 0; k < 3; k++) { const a = k * 2.094; fan.put(new T.BoxGeometry(0.055, 0.52, 0.02), '#ffffff', Math.sin(a) * 0.27, Math.cos(a) * 0.27, 0, 0, 0, -a); } fan.ball(0.05, '#d5dde4', 0, 0, 0);
    const rotor = mesh(fan.geo()); rotor.position.set(-(H - C - 0.5) + 0.1, 1.08, spot(12).z - 0.12); root.add(rotor);

    // Sở hữu: khung màu của chủ quanh ô; đất cầm cố phủ mờ.
    const frameGeo = function (w, d) { const M = mesher(T), t = 0.07; M.box(w, 0.05, t, '#ffffff', 0, 0.012, d / 2 - t / 2).box(w, 0.05, t, '#ffffff', 0, 0.012, -d / 2 + t / 2).box(t, 0.05, d, '#ffffff', w / 2 - t / 2, 0.012, 0).box(t, 0.05, d, '#ffffff', -w / 2 + t / 2, 0.012, 0); return M.geo(); };
    const frames = [frameGeo(0.97, C - 0.03), frameGeo(C - 0.03, 0.97)], pmat = PC.map(function (c) { return new T.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.25 }); });
    const shade = new T.MeshBasicMaterial({ color: '#1b2330', transparent: true, opacity: 0.42, depthWrite: false });
    const houses = PC.map(function (c) { return houseGeo(T, c); }), hotels = PC.map(function (c) { return hotelGeo(T, c); });
    const plots = B.map(function (b, i) { return b.price ? { i: i, key: '', grp: root.add(new T.Group()) && root.children[root.children.length - 1] } : null; });
    plots.forEach(function (p) { if (p) { const s = spot(p.i); p.grp.position.set(s.x, 0.012, s.z); } });
    function buildPlot(p, w, grow) {
      const key = w ? w.p + '/' + w.h + '/' + w.m : '';
      if (p.key === key) return;
      const old = p.h || 0; p.key = key; p.h = w ? w.h : 0;
      p.grp.clear();
      if (!w) return;
      const s = spot(p.i), f = mesh(frames[s.side % 2], pmat[w.p], false); p.grp.add(f);
      if (w.m) { const c = new T.Mesh(new T.PlaneGeometry(s.w - 0.1, s.d - 0.1), shade); c.rotation.x = -Math.PI / 2; c.position.y = 0.02; p.grp.add(c); }
      const q = C / 2 - BAND / 2;
      const put = function (geo, a, fresh) { const m = mesh(geo); m.position.set(s.inn[0] * q + (s.side % 2 ? 0 : a), 0, s.inn[1] * q + (s.side % 2 ? a : 0)); if (s.side % 2) m.rotation.y = Math.PI / 2 * -s.inn[0]; p.grp.add(m); if (fresh) { m.scale.y = 0.01; run(560, function (t) { m.scale.set(0.7 + 0.3 * easeOut(t), Math.max(0.01, back(t)), 0.7 + 0.3 * easeOut(t)); }); } };
      if (w.h === 5) { put(hotels[w.p], 0, grow && old < 5); if (grow && old < 5) burst(s.x + s.inn[0] * q, s.z + s.inn[1] * q, 16); } else for (let k = 0; k < w.h; k++) { put(houses[w.p], (k - 1.5) * 0.235, grow && k >= old); if (grow && k >= old) burst(s.x + s.inn[0] * q, s.z + s.inn[1] * q, 7); }
    }
    // Hũ tiền ở quán trà đá.
    const coin = new T.CylinderGeometry(0.1, 0.1, 0.045, 14), gold = new T.MeshStandardMaterial({ color: '#ffc93c', roughness: 0.35, metalness: 0.45 }), pot = new T.Group(); pot.position.set(spot(ES.REST).x + 0.42, 0.02, spot(ES.REST).z - 0.18); root.add(pot);
    let potN = -1;
    function setPot(v) { const n = v ? Math.min(18, 2 + Math.round(v / 40)) : 0; if (n === potN) return; potN = n; pot.clear(); for (let k = 0; k < n; k++) { const m = mesh(coin, gold), c = k % 3; m.position.set([0, 0.2, 0.08][c], 0.025 + Math.floor(k / 3) * 0.047, [0, 0.03, 0.2][c]); pot.add(m); } }

    // Quân cờ.
    const geos = pieces(T), toks = [];
    const ring = new T.Mesh(new T.RingGeometry(0.29, 0.37, 28), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.visible = false; root.add(ring);
    function tok(s) { if (!toks[s]) { const m = mesh(geos[s]); m.scale.setScalar(1.12); root.add(m); toks[s] = m; } return toks[s]; }

    // Xúc xắc: khối bo góc, sáu mặt vẽ chấm.
    const FACE = [3, 4, 1, 6, 2, 5], NORM = { 3: [1, 0, 0], 4: [-1, 0, 0], 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1] };
    const PIP = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
    const dmat = FACE.map(function (n) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fffdf7'; x.fillRect(0, 0, 128, 128); PIP[n].forEach(function (p) { x.fillStyle = n === 1 || n === 6 ? '#d32f2f' : '#1f2937'; x.beginPath(); x.arc(64 + p[0] * 32, 64 + p[1] * 32, n === 1 ? 21 : 13.5, 0, 7); x.fill(); }); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return new T.MeshStandardMaterial({ map: t, roughness: 0.32 }); });
    const dgeo = (function () { const g = new T.BoxGeometry(1, 1, 1, 8, 8, 8), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), q = new T.Vector3(), r = 0.17, L = 0.5 - r; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.set(Math.max(-L, Math.min(L, v.x)), Math.max(-L, Math.min(L, v.y)), Math.max(-L, Math.min(L, v.z))); v.sub(q).normalize(); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, q.x + v.x * r, q.y + v.y * r, q.z + v.z * r); } return g; })();
    const dice = [0, 1].map(function () { const m = new T.Mesh(dgeo, dmat); m.castShadow = true; m.scale.setScalar(0.92); m.visible = false; root.add(m); return m; });
    const UP = new T.Vector3(0, 1, 0);
    function faceQ(n, yaw) { return new T.Quaternion().setFromAxisAngle(UP, yaw).multiply(new T.Quaternion().setFromUnitVectors(new T.Vector3().fromArray(NORM[n]), UP)); }
    function placeDice(d, anim, from, ms) {
      dice.forEach(function (m, k) {
        const n = d[k], yaw = 0.35 + ((d[0] * 7 + d[1] * 3 + k * 5) % 9) * 0.16, end = faceQ(n, yaw), tx = k ? 1 : -0.55, tz = k ? 0.05 : -0.55, r = 0.46;
        m.visible = true;
        if (!anim) { m.position.set(tx, r, tz); m.quaternion.copy(end); return; }
        const ax = new T.Vector3(k ? 1 : -0.7, 0.35, k ? 0.6 : 1).normalize(), spin = new T.Quaternion(), dur = ms * (k ? 0.92 : 0.82);
        run(dur, function (t) {
          const e = easeOut(t), hop = t < 0.42 ? Math.sin(Math.PI * (0.5 + t / 0.84)) * 0 + (1 - Math.pow(t / 0.42, 2)) * 3.4 : t < 0.7 ? Math.sin((t - 0.42) / 0.28 * Math.PI) * 1.05 : t < 0.88 ? Math.sin((t - 0.7) / 0.18 * Math.PI) * 0.34 : 0;
          m.position.set(from.x + (tx - from.x) * e, r + hop, from.z + (tz - from.z) * e);
          m.quaternion.copy(end).premultiply(spin.setFromAxisAngle(ax, (1 - Math.min(1, t / 0.9)) * 17));
        });
      });
    }

    // Tiền giấy bay theo vòng cung, mảnh vụn khi xây.
    const bill = (function () { const M = mesher(T); M.box(0.46, 0.022, 0.24, '#3fae5a', 0, 0, 0).box(0.36, 0.03, 0.15, '#c9f0c4', 0, -0.004, 0).cyl(0.05, 0.05, 0.034, 10, '#3fae5a', 0, -0.006, 0); return M.geo(); })();
    function fly(a, b, n, ms) {
      for (let k = 0; k < n; k++) {
        const m = mesh(bill); m.visible = false; root.add(m);
        const d = k / n * 0.4, jx = ((k * 37) % 10 - 5) / 28, jz = ((k * 53) % 10 - 5) / 28;
        run(ms, function (t) {
          const u = Math.max(0, Math.min(1, (t - d) / 0.6)); m.visible = u > 0 && u < 1;
          m.position.set(a.x + (b.x - a.x) * u + jx, 0.45 + Math.sin(u * Math.PI) * 2 + 0.05 * k, a.z + (b.z - a.z) * u + jz); m.rotation.set(u * 7 + k, u * 5, k);
        }, function () { root.remove(m); });
      }
    }
    const chip = new T.BoxGeometry(0.07, 0.07, 0.07), cols = ['#ffd54a', '#ff8a65', '#7cc3ea', '#a5e07a'].map(function (c) { return new T.MeshStandardMaterial({ color: c }); });
    function burst(x, z, n) { for (let k = 0; k < n; k++) { const m = new T.Mesh(chip, cols[k % 4]), a = k / n * 6.28; root.add(m); run(650, function (t) { const e = easeOut(t); m.position.set(x + Math.cos(a) * 0.65 * e, 0.1 + Math.sin(t * Math.PI) * (0.5 + (k % 3) * 0.2), z + Math.sin(a) * 0.65 * e); m.rotation.set(t * 9, t * 7, 0); m.scale.setScalar(1 - t * 0.8); }, function () { root.remove(m); }); } }

    // ---------- Vòng vẽ: chỉ chạy khi có gì đang động ----------
    const jobs = []; let raf = 0, dead = false, st = null, mine = false, last = 0, dirty = true, skip = 0, calm = false;
    function run(ms, step, end) { jobs.push({ t0: 0, ms: Math.max(1, ms), step: step, end: end }); step(0); wake(); }
    function wake() { if (!raf && !dead) { raf = requestAnimationFrame(frame); } }
    function frame(now) {
      raf = 0;
      if (dead) return;
      if (!jobs.length && !dirty && calm && (skip = (skip + 1) % 3)) { wake(); return; } // chỉ chờ người bấm: vẽ 20 hình/giây cho đỡ tốn pin
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
      for (let k = jobs.length - 1; k >= 0; k--) { const j = jobs[k]; if (!j.t0) j.t0 = now; const t = Math.min(1, (now - j.t0) / j.ms); j.step(t); if (t >= 1) { jobs.splice(jobs.indexOf(j), 1); if (j.end) j.end(); } }
      const moving = ease(dt), idle = mine && !document.hidden; calm = idle && !moving;
      if (idle && st) { const k = (Math.sin(now / 260) + 1) / 2; ring.scale.setScalar(1 + k * 0.22); ring.material.opacity = 0.95 - k * 0.45; }
      if (jobs.length || moving || idle) rotor.rotation.z -= dt * 2.4;
      if (jobs.length || dirty) { renderer.shadowMap.needsUpdate = true; dirty = false; }
      renderer.render(scene, cam);
      if (jobs.length || moving || idle) wake();
    }

    // ---------- Máy quay ----------
    let Z0 = -0.35; // tâm nhìn toàn cảnh, tính lại theo khung
    const view = { x: 0, z: Z0, zoom: 1, az: 0 }, want = { x: 0, z: Z0, zoom: 1, az: 0 }, user = { x: 0, z: Z0, zoom: 1, az: 0 };
    let W = 1, Hh = 1, dist = 30, elv = 0.95, follow = false;
    const v3 = new T.Vector3();
    function aim() {
      const d = dist / view.zoom;
      cam.position.set(view.x + Math.sin(view.az) * Math.cos(elv) * d, Math.sin(elv) * d, view.z + Math.cos(view.az) * Math.cos(elv) * d); cam.lookAt(view.x, 0, view.z); cam.updateMatrixWorld();
    }
    function fit() {
      cam.aspect = W / Hh; elv = 0.84; cam.updateProjectionMatrix();
      const keep = Object.assign({}, view), was = Z0; Object.assign(view, { x: 0, z: Z0, zoom: 1, az: 0 });
      const pts = [[-H - 0.25, 0, H + 0.25], [H + 0.25, 0, H + 0.25], [-H - 0.2, 0.6, -H - 1.1], [H + 0.2, 0.6, -H - 1.1], [0, 1.25, -H - 0.9]];
      const span = function () { let x = 0, a = 9, b = -9; aim(); pts.forEach(function (p) { v3.fromArray(p).project(cam); x = Math.max(x, Math.abs(v3.x)); a = Math.min(a, v3.y); b = Math.max(b, v3.y); }); return [x, a, b]; };
      for (let r = 0; r < 12; r++) { // cự ly vừa khung rồi canh giữa theo chiều dọc; khung cao thì nhìn từ trên xuống nhiều hơn cho bàn đầy khung
        let lo = 8, hi = 120; for (let k = 0; k < 22; k++) { dist = (lo + hi) / 2; const s = span(); if (s[0] < 0.985 && (s[2] - s[1]) / 2 < 0.97) hi = dist; else lo = dist; }
        dist = hi; const s = span(), mid = (s[1] + s[2]) / 2; view.z = Z0 = Z0 - mid * dist * Math.tan(cam.fov * Math.PI / 360) / Math.sin(elv);
        if ((s[2] - s[1]) / 2 < 0.93 && elv < 1.2 && r < 9) elv += 0.045;
      }
      [keep, want, user].forEach(function (v) { if (v.z === was) v.z = Z0; }); Object.assign(view, keep); aim();
    }
    function ease(dt) {
      let far = 0; const k = 1 - Math.exp(-dt * 5.5);
      ['x', 'z', 'zoom', 'az'].forEach(function (p) { const d = want[p] - view[p]; if (Math.abs(d) > 0.002) { view[p] += d * k; far = 1; } else view[p] = want[p]; });
      aim(); return !!far;
    }
    const narrow = function () { return W / 13 < 46; };
    function focus(x, z, zoom) { if (user.zoom > 1.05) return; const k = zoom || (narrow() ? 1.85 : 1.16), lim = (H + 0.45) * (1 - 1 / k), cl = function (v) { return Math.max(-lim, Math.min(lim, v)); }; follow = true; Object.assign(want, { x: cl(x), z: cl(z), zoom: k, az: 0 }); wake(); }
    function home() { follow = false; Object.assign(want, user); wake(); }
    function reset() { Object.assign(user, { x: 0, z: Z0, zoom: 1, az: 0 }); home(); }

    // Chạm: một ngón chạm = xem ô; kéo = xoay nhẹ (hoặc dời khi đang phóng to); hai ngón = phóng to; chạm đúp = về toàn cảnh.
    const ptr = new Map(); let moved = 0, pinch = 0, lastTap = 0;
    const ray = new T.Raycaster(), plane = new T.Plane(UP, 0);
    function pick(e) { const r = cv.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); return ray.ray.intersectPlane(plane, v3) ? tileAt(v3.x, v3.z) : -1; }
    cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; pinch = 0; });
    cv.addEventListener('pointermove', function (e) {
      const p = ptr.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (ptr.size === 2) { const a = Array.from(ptr.values()), d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch) { user.zoom = Math.max(1, Math.min(3.4, view.zoom * d / pinch)); if (user.zoom <= 1.02) { user.x = 0; user.z = Z0; } } pinch = d; } else if (moved > 9) {
        if (view.zoom > 1.05) { const k = dist / view.zoom / Hh * 0.56; user.x = Math.max(-H, Math.min(H, view.x - dx * k)); user.z = Math.max(-H, Math.min(H, view.z - dy * k / Math.sin(elv))); user.zoom = view.zoom; } else user.az = Math.max(-0.7, Math.min(0.7, view.az - dx * 0.006));
      } else return;
      Object.assign(view, user); Object.assign(want, user); follow = false; calm = false; wake();
    });
    const up = function (e) {
      if (!ptr.delete(e.pointerId)) return;
      if (ptr.size || moved > 9 || e.type === 'pointercancel') { pinch = 0; return; }
      const now = Date.now(); if (now - lastTap < 280) { lastTap = 0; reset(); return; } lastTap = now;
      const i = pick(e); if (o.onTile) o.onTile(i);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) { e.preventDefault(); user.zoom = Math.max(1, Math.min(3.4, want.zoom * Math.exp(-e.deltaY * 0.0012))); if (user.zoom <= 1.02) { user.x = 0; user.z = Z0; } Object.assign(want, user); wake(); }, { passive: false });

    function resize() { const r = el.getBoundingClientRect(); if (r.width < 10 || r.height < 10) return; W = r.width; Hh = r.height; renderer.setSize(W, Hh, false); fit(); wake(); }
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(el);
    const vis = function () { if (!document.hidden) wake(); }; document.addEventListener('visibilitychange', vis);
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); if (o.onLost) o.onLost(); });

    // Chữ nổi (+200, −120) phía trên một điểm.
    function float(x, z, text, cls) { v3.set(x, 0.9, z).project(cam); const d = document.createElement('span'); d.className = 'cp-float ' + (cls || ''); d.textContent = text; d.style.left = (v3.x + 1) / 2 * W + 'px'; d.style.top = (1 - v3.y) / 2 * Hh + 'px'; el.appendChild(d); setTimeout(function () { d.remove(); }, 1300); }

    const homeOf = function (g, s) { const p = g.pos[s], all = g.pos.map(function (_, j) { return j; }).filter(function (j) { return !g.dead[j] && g.pos[j] === p && !!g.jail[j] === !!g.jail[s]; }); return stand(p, all.indexOf(s), all.length, !!g.jail[s]); };
    function set(g, x) { // đặt mọi thứ đúng trạng thái g; x: { mine, turn, skip (quân đang bay) }
      st = g; x = x || {};
      plots.forEach(function (p) { if (p) buildPlot(p, g.own[p.i], x.grow); });
      setPot(g.pot);
      g.pos.forEach(function (_, s) { const m = tok(s); m.visible = !g.dead[s]; if (g.dead[s] || s === x.skip) return; const h = homeOf(g, s); m.position.set(h.x, h.y + 0.012, h.z); m.rotation.y = 0; });
      toks.forEach(function (m, s) { if (s >= g.pos.length) m.visible = false; });
      if (g.dice && !x.rolling) placeDice(g.dice, false); else if (!g.dice) dice.forEach(function (d) { d.visible = false; });
      const t = x.turn; ring.visible = t >= 0 && !g.dead[t] && x.skip == null; if (ring.visible) { const h = homeOf(g, t); ring.position.set(h.x, h.y + 0.022, h.z); ring.material.color.set(PC[t]); ring.scale.setScalar(1); }
      mine = !!x.mine; dirty = true; wake();
    }
    // Diễn một sự kiện (g = trạng thái SAU sự kiện), dài ms mili giây.
    function play(e, g, ms) {
      const at = function (s) { return s < 0 ? { x: 0.2, z: -0.3 } : homeOf(g, s); }, rest = spot(ES.REST);
      if (e.t === 'dice') { const h = at(e.s); set(g, { turn: e.s, rolling: true }); if (!follow || narrow()) home(); placeDice(e.d, true, { x: h.x * 0.85, z: h.z * 0.85 }, ms); return; }
      if (e.t === 'move' || e.t === 'jail') {
        const n = e.t === 'move' ? Math.abs(e.k) : 1, dir = e.k < 0 ? -1 : 1, m = tok(e.s), end = homeOf(g, e.s), pts = [];
        set(g, { skip: e.s });
        pts.push({ x: m.position.x, y: m.position.y, z: m.position.z });
        if (e.t === 'move') for (let k = 1; k < n; k++) { const p = stand((e.from + dir * k + 40) % 40, 0, 1, false); pts.push(p); }
        pts.push(end);
        const dur = ms * 0.94, hop = e.t === 'jail' ? 3 : n > 12 ? 0.3 : 0.55; let was = -1;
        run(dur, function (t) {
          const f = (e.t === 'jail' ? inOut(t) : t) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f)), u = f - k, a = pts[k], b = pts[k + 1];
          m.position.set(a.x + (b.x - a.x) * inOut(u), (a.y || 0) + ((b.y || 0) - (a.y || 0)) * u + Math.sin(u * Math.PI) * hop + 0.012, a.z + (b.z - a.z) * inOut(u));
          const sq = e.t === 'jail' ? 1 : 1 - 0.16 * Math.max(0, 1 - u * 5) * (t > 0 ? 1 : 0); m.scale.set(1.12 / Math.sqrt(sq), 1.12 * sq, 1.12 / Math.sqrt(sq));
          if (e.t === 'jail') m.rotation.y = t * 12.56;
          if (k !== was) { was = k; focus(b.x, b.z); }
        }, function () { m.scale.setScalar(1.12); m.rotation.y = 0; });
        return;
      }
      set(g, { turn: e.s >= 0 ? e.s : -1, grow: true });
      const num = function (v) { return Math.abs(v).toLocaleString('vi-VN'); };
      if (e.t === 'cash') { const h = at(e.s); fly({ x: 0.2, z: -0.3 }, h, 4, ms); float(h.x, h.z, '+' + num(e.v), 'up'); }
      if (e.t === 'pot') { const h = at(e.s); fly(rest, h, 9, ms); float(h.x, h.z, '+' + num(e.v), 'up'); }
      if (e.t === 'pay') { const h = at(e.s), b = e.o >= 0 ? at(e.o) : rest; fly(h, b, Math.min(9, 3 + Math.round(e.v / 80)), ms); float(h.x, h.z, '−' + num(e.v), 'down'); if (e.o >= 0) setTimeout(function () { if (!dead) float(b.x, b.z, '+' + num(e.v), 'up'); }, ms * 0.55); }
      if (e.t === 'buy') { const s = spot(e.i), h = at(e.s); fly(h, { x: 0.2, z: -0.3 }, 5, ms); burst(s.x, s.z, 10); float(h.x, h.z, '−' + num(e.v), 'down'); }
      if (e.t === 'build') { const s = spot(e.i); focus(s.x, s.z); }
      if (e.t === 'raze' || e.t === 'mort') { const h = at(e.s); float(h.x, h.z, '+' + num(e.v), 'up'); }
      if (e.t === 'lift') { const h = at(e.s); float(h.x, h.z, '−' + num(e.v), 'down'); }
      if (e.t === 'round') home();
    }
    function destroy() { dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); document.removeEventListener('visibilitychange', vis); scene.traverse(function (m) { if (m.geometry) m.geometry.dispose(); }); tex.dispose(); renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); cv.remove(); }
    resize();
    return { kind: '3d', set: set, play: play, home: home, reset: reset, focusTile: function (i) { const s = spot(i); focus(s.x, s.z); }, resize: resize, destroy: destroy, info: function () { return renderer.info.render; } };
  }

  // Bàn phẳng dự phòng.
  function make2d(el, o) {
    const cv = document.createElement('canvas'); cv.className = 'cp-canvas cp-flat'; el.appendChild(cv);
    const base = boardCanvas(1400), c = cv.getContext('2d'); cv.width = cv.height = 1400;
    const u = 1400 / (2 * H); let g = null;
    function draw(x) {
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(base, 0, 0); if (!g) return; c.translate(700, 700);
      ES.DEEDS.forEach(function (i) { const w = g.own[i], s = spot(i); if (!w) return; c.strokeStyle = PC[w.p]; c.lineWidth = 0.1 * u; c.strokeRect((s.x - s.w / 2 + 0.05) * u, (s.z - s.d / 2 + 0.05) * u, (s.w - 0.1) * u, (s.d - 0.1) * u); if (w.m) { c.fillStyle = 'rgba(27,35,48,0.55)'; c.fillRect((s.x - s.w / 2) * u, (s.z - s.d / 2) * u, s.w * u, s.d * u); }
        for (let k = 0; k < (w.h === 5 ? 1 : w.h); k++) { const a = w.h === 5 ? 0 : (k - 1.5) * 0.235, q = C / 2 - BAND / 2, r = w.h === 5 ? 0.34 : 0.19; c.fillStyle = w.h === 5 ? '#fff' : '#fff6e3'; c.fillRect((s.x + s.inn[0] * q + (s.side % 2 ? 0 : a) - r / 2) * u, (s.z + s.inn[1] * q + (s.side % 2 ? a : 0) - r / 2) * u, r * u, r * u); } });
      g.pos.forEach(function (p, s) { if (g.dead[s]) return; const all = g.pos.map(function (_, j) { return j; }).filter(function (j) { return !g.dead[j] && g.pos[j] === p; }), h = stand(p, all.indexOf(s), all.length, !!g.jail[s]); c.fillStyle = PC[s]; c.strokeStyle = '#fff'; c.lineWidth = 0.06 * u; c.beginPath(); c.arc(h.x * u, h.z * u, 0.24 * u, 0, 7); c.fill(); c.stroke(); });
      if (g.dice) g.dice.forEach(function (n, k) { c.fillStyle = '#fffdf7'; c.fillRect((k ? 0.2 : -1) * u, 1 * u, 0.8 * u, 0.8 * u); c.fillStyle = '#1f2937'; c.font = '700 ' + 0.6 * u + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, (k ? 0.6 : -0.6) * u, 1.42 * u); });
      void x;
    }
    cv.addEventListener('click', function (e) { const r = cv.getBoundingClientRect(); if (o.onTile) o.onTile(tileAt(((e.clientX - r.left) / r.width - 0.5) * 2 * H, ((e.clientY - r.top) / r.height - 0.5) * 2 * H)); });
    const no = function () {};
    return { kind: '2d', set: function (x) { g = x; draw(); }, play: function (e, x) { g = x; draw(); }, home: no, reset: no, focusTile: no, resize: no, destroy: function () { cv.remove(); } };
  }

  let lib = null;
  // Trả về Promise của bàn 3D, hoặc bàn phẳng khi không dựng được 3D.
  VST.estateBoard = async function (el, o) {
    o = o || {};
    if (document.fonts && document.fonts.load) await Promise.race([Promise.all(['700 20px ' + FONT, '800 20px ' + FONT].map(function (f) { return document.fonts.load(f, 'Đỗ'); })).catch(function () {}), new Promise(function (r) { setTimeout(r, 1500); })]);
    if (!o.flat) {
      try {
        if (!lib) lib = import(LIB);
        return make3d(await lib, el, o);
      } catch (e) { lib = null; el.dataset.why = String(e && e.message || e); console.warn('Bàn 3D không chạy được, dùng bàn phẳng:', e && e.message); }
    }
    return make2d(el, o);
  };
  VST.estateBoard.parts = { spot: spot, tileAt: tileAt, stand: stand, PC: PC, make3d: make3d };
})();
