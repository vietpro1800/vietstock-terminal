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
  // ---------- BẢNG MÀU: mọi màu của phim nằm ở đây, các cảnh chỉ gọi tên ----------
  // up / down / ref / ceil / floor = tăng / giảm / đứng giá / trần / sàn, không dùng vào việc khác. key (keyHi, keyLo: ánh kim) = tiêu đề và số chính; accent, soft = hình không mang nghĩa tăng giảm; core = lõi sáng của đường;
  // bg, bg2 = nền dưới, nền trên (bgMid = màu giữa ở midAt, trống thì theo bg; diag = 1: chuyển màu chéo từ góc trên trái); halo = quầng sáng trên nền; airUp, airDown = quầng khi thị trường tăng, khi giảm mạnh (AIR); veil = màu làm tối sau chữ; m… = quầng dưới của từng cảnh; ma20, ma50, ma200 = ba đường trung bình; bloom = độ tỏa sáng.
  // Bốn bộ màu người xem tự chọn (js/motion-player.js). BASE = giá trị nền, cũng là bộ Navy ánh kim; bộ khác ghi đè.
  const BASE = {
    bgMid: '', midAt: 0.62, diag: 0, white: '#ffffff', logoRed: '#e11e26', bg: '#050b1c', bg2: '#12264f', halo: '#2a56b8', airUp: '#0f8f84', airDown: '#8c1f3f', haloA: 0.34, airMix: 0.5, veil: '#040a1a', panel: '#0d1c3d', plate: '#050d22', bloom: 0.72,
    text: '#f3f5fa', dim: '#a3b1cc', key: '#ecd09a', keyHi: '#fff3d6', keyLo: '#c79f58', core: '#eaf1ff', accent: '#5b86d6', soft: '#a9bfe8', grey: '#64779d', line: '#f3f5fa',
    up: '#3fc48c', down: '#ee6470', ref: '#f0c419', ceil: '#cf7fe6', floor: '#55c8e2', orange: '#ec8f55', lime: '#9cc35a',
    water: '#7fa6ee', water2: '#244a9c', waterTop: '#dbe7ff', glass: '#c7d3ea', globe: '#3f68c4', ring: '#d8a650', ma20: '#e0a94c', ma50: '#6f9bf0', ma200: '#b9a3ec',
    mBreadth: '#2c4a86', mValue: '#2c4a86', mSector: '#2c4a86', mImpact: '#2c4a86', mBuy: '#11695a', mSell: '#7a2540', mFund: '#7a6232',
  };
  const THEMES = {
    navy: { name: 'Navy ánh kim' },
    bac: { name: 'Than chì bạch kim', bg: '#0b0c0f', bg2: '#30343c', halo: '#6d7786', airUp: '#3f8277', airDown: '#85434c', haloA: 0.3, airMix: 0.4, veil: '#08090b', panel: '#20242b', plate: '#101215', bloom: 0.55,
      text: '#f5f6f8', dim: '#a9afb9', key: '#e3e8ef', keyHi: '#ffffff', keyLo: '#9ea8b6', core: '#ffffff', accent: '#8d9bb0', soft: '#c9d1dc', grey: '#6c737e', line: '#f5f6f8',
      up: '#45c08a', down: '#ec6469', ref: '#e8c040', ceil: '#cb82e0', floor: '#5cc6dc', orange: '#e58d5a', lime: '#9dc062',
      water: '#76849a', water2: '#4c5665', waterTop: '#ffffff', glass: '#d3d8e0', globe: '#7f8b9d', ring: '#aebccd', ma20: '#d9ae5c', ma50: '#7fabe8', ma200: '#b3a3d8',
      mBreadth: '#4a515d', mValue: '#4a515d', mSector: '#4a515d', mImpact: '#4a515d', mBuy: '#2f5a50', mSell: '#663a40', mFund: '#565e6b' },
    hong: { name: 'Tím than hồng đồng', bg: '#0f0820', bg2: '#3a2258', halo: '#7a3f9e', airUp: '#237f86', airDown: '#a3274a', haloA: 0.34, airMix: 0.5, veil: '#0c0619', panel: '#2a1845', plate: '#150a29', bloom: 0.72,
      text: '#faf4f6', dim: '#bcadc9', key: '#f2bfa8', keyHi: '#ffe9de', keyLo: '#cf8a72', core: '#fff1ea', accent: '#a08be0', soft: '#cfc0ee', grey: '#7d6c9c', line: '#faf4f6',
      up: '#4fcb9b', down: '#ff6b7f', ref: '#f3c74a', ceil: '#ee7cf2', floor: '#5fd0ea', orange: '#f39a62', lime: '#a9cb6a',
      water: '#c3a6f0', water2: '#5b3a94', waterTop: '#f3e7ff', glass: '#ddd0ea', globe: '#7c5cc4', ring: '#e2957a', ma20: '#ee9f72', ma50: '#a48cf0', ma200: '#8fc0f0',
      mBreadth: '#5a3a86', mValue: '#5a3a86', mSector: '#5a3a86', mImpact: '#5a3a86', mBuy: '#1f6a63', mSell: '#8a2748', mFund: '#8a5548' },
    ngoc: { name: 'Lục ngọc navy', bg: '#0c1f49', bg2: '#1d6b4e', bgMid: '#0f4354', midAt: 0.46, diag: 1, halo: '#2f9a78', airUp: '#2f9a78', airDown: '#7d1f3c', haloA: 0.2, airMix: 0.86, veil: '#071c2c', panel: '#0a2038', plate: '#071a2c', bloom: 0.62,
      text: '#f6fbfa', dim: '#a9c6cb', key: '#f6d78f', keyHi: '#fff8e0', keyLo: '#dcae5c', core: '#ffffff', accent: '#6fa8dc', soft: '#86f2cb', grey: '#6d95a6', line: '#f6fbfa',
      up: '#5cf08a', down: '#ff7a83', ref: '#ffd34d', ceil: '#e58cf5', floor: '#63d9f5', orange: '#ffa566', lime: '#c3e06a',
      water: '#8fc6e8', water2: '#1f5d8c', waterTop: '#e4fbff', glass: '#cfe6ea', globe: '#3f8fb0', ring: '#e6b95f', ma20: '#ff9d4d', ma50: '#7db2ff', ma200: '#c8aef5',
      mBreadth: '#1c4f86', mValue: '#1c4f86', mSector: '#1c4f86', mImpact: '#1c4f86', mBuy: '#1b7a5c', mSell: '#7a2a48', mFund: '#1c4f86' },
  };
  const DEF = 'ngoc', C = {}, setTheme = (k) => { k = THEMES[k] ? k : DEF; Object.assign(C, BASE, THEMES[k]); return k; };
  setTheme(DEF);
  const PAL = Object.keys(BASE).filter((k) => /^#/.test(BASE[k]));
  const AIR = { up: 0.25, down: -1.5 }; // % thay đổi của VN-Index (hoặc của mã) từ đó thì nền ngả màu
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
  // Chữ ánh kim cho tiêu đề, số chính: sáng ở trên, đậm dần xuống chân chữ.
  const metal = (x, s) => { const g = x.createLinearGradient(0, -s * 0.8, 0, s * 0.12); g.addColorStop(0, C.keyHi); g.addColorStop(0.5, C.key); g.addColorStop(1, C.keyLo); return g; };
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
    x.fillStyle = o.c || (o.w >= 800 && o.s >= 60 ? metal(x, o.s) : C.text); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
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
    x.globalAlpha = (o.a == null ? 1 : o.a) * (1 - ex) * cl(e * 1.4); x.fillStyle = o.c || (o.s >= 100 ? metal(x, o.s) : C.text); x.textAlign = 'left';
    let q = sd[1] === 'center' ? -m.w / 2 : sd[1] === 'right' ? -m.w : 0;
    s.split('').forEach(function (ch) { const w = x.measureText(ch).width, g = /\d/.test(ch) ? (m.dw - w) * 0.35 : 0; x.fillText(ch, q + g / 2, 0); q += w + g; });
    x.restore();
    return o.max ? Math.min(o.max, m.w) : m.w;
  }
  // ---------- thương hiệu: logo gốc (ảnh nền trong) | tên bộ phận ----------
  // img = ảnh logo đã tải xong (null = chỉ viết tên), pts = các chấm xếp thành logo ở cảnh kết (logoPts). Logo giữ nguyên màu và tỷ lệ của ảnh.
  const BR = { img: null, w: 0, h: 0, name: 'VPBankS', unit: 'Market Strategy', pts: null };
  // data = điểm ảnh RGBA w × h → lưới chấm phủ kín phần có màu, tối đa max chấm: [x, y, màu].
  function logoPts(data, w, h, max) {
    for (let st = 3; st < 40; st += 0.25) {
      const l = []; for (let y = st / 2; y < h; y += st) for (let q = st / 2; q < w; q += st) { const i = (Math.floor(y) * w + Math.floor(q)) * 4; if (data[i + 3] > 128) l.push([q, y, data[i] - data[i + 1] > 80 ? 'logoRed' : 'white']); }
      if (l.length <= max) return l;
    }
    return [];
  }
  const unit2 = () => { const w = BR.unit.split(' '), k = Math.ceil(w.length / 2); return [w.slice(0, k).join(' '), w.slice(k).join(' ')].filter(Boolean); };
  // Kích thước cả cụm khi logo cao h: bề rộng logo, chỗ vạch, chỗ chữ, bề rộng cả cụm.
  function lock(x, h) { const s = h * 0.33, g = h * 0.2; let lw; if (BR.img) lw = h * BR.w / BR.h; else { font(x, h * 0.5, 800); lw = x.measureText(BR.name).width; } font(x, s, 700); const u = unit2(), uw = Math.max.apply(null, u.map((q) => x.measureText(q).width).concat(0)); return { lw: lw, s: s, bar: lw + g, tx: lw + 2 * g, w: uw ? lw + 2 * g + uw : lw, u: u }; }
  function brand(x, px, py, h, a, b) { // a = độ hiện của logo, b = độ hiện của vạch và tên bộ phận; trả bề rộng cả cụm
    const k = lock(x, h); x.textAlign = 'left'; x.globalAlpha = a;
    if (BR.img) x.drawImage(BR.img, 0, 0, BR.w, BR.h, px, py, k.lw, h); else { font(x, h * 0.5, 800); x.fillStyle = C.white; x.fillText(BR.name, px, py + h * 0.67); }
    x.globalAlpha = b; x.fillStyle = C.white; if (k.u.length) x.fillRect(px + k.bar - 1, py + h * 0.1, Math.max(2, h * 0.018), h * 0.8);
    font(x, k.s, 700); k.u.forEach((q, i) => x.fillText(q, px + k.tx, py + h * (k.u.length > 1 ? 0.44 + i * 0.4 : 0.62)));
    x.globalAlpha = 1; return k.w;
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
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; const bad = meta.air <= AIR.down ? C.airMix : 0, bgg = x.createLinearGradient(0, 0, C.diag ? VW : 0, VH); bgg.addColorStop(0, mixCol(C.bg2, C.airDown, bad)); bgg.addColorStop(C.midAt, C.bgMid ? mixCol(C.bgMid, C.airDown, bad * 0.55) : C.bg); bgg.addColorStop(1, C.bg); x.fillStyle = bgg; x.fillRect(0, 0, VW, VH);
      const mood = mixCol(Q ? Q.mood : S.mood, S.mood, tp), dx = Math.sin(t * 0.22) * 160;
      glow(x, VW / 6 + dx, VH * 0.135, 1150, meta.air >= AIR.up ? C.airUp : meta.air <= AIR.down ? C.airDown : C.halo, C.haloA); glow(x, VW * 0.89 - dx, VH * 0.81, 1050, mood, 0.2);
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
      x.globalAlpha = 0.2 * C.bloom; x.drawImage(b2, 0, 0, b2.width, b2.height, 0, 0, VW, VH);
      x.globalAlpha = 0.24 * C.bloom; x.drawImage(b3, 0, 0, b3.width, b3.height, 0, 0, VW, VH);
      x.globalAlpha = 0.26 * C.bloom; x.drawImage(b4, 0, 0, b4.width, b4.height, 0, 0, VW, VH);
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      if (wide) { // cột trái tối hơn để chữ rõ
        const v = x.createLinearGradient(0, 0, 1040, 0); v.addColorStop(0, rgba(C.veil, 0.88)); v.addColorStop(0.72, rgba(C.veil, 0.7)); v.addColorStop(1, rgba(C.veil, 0)); x.globalAlpha = Q ? mix(Q.last ? 0 : 1, S.last ? 0 : 1, tp) : S.last ? 0 : 1; x.fillStyle = v; x.fillRect(0, 0, 1040, VH); x.globalAlpha = 1;
      } else {
        const v = x.createLinearGradient(0, 0, 0, 620); v.addColorStop(0, rgba(C.veil, 0.62)); v.addColorStop(1, rgba(C.veil, 0)); x.fillStyle = v; x.fillRect(0, 0, W, 620);
        const u = x.createLinearGradient(0, H - 420, 0, H); u.addColorStop(0, rgba(C.veil, 0)); u.addColorStop(1, rgba(C.veil, 0.42)); x.fillStyle = u; x.fillRect(0, H - 420, W, 420);
      }
      x.drawImage(noise, 0, 0, 270, 480, 0, 0, VW, VH);
      // chữ
      if (S.text) S.text(x, lt);
      if (Q && lt < 0.3 && Q.text) { if (wide) { V.head = Q.zones.head; V.foot = Q.zones.foot; } Q.text(x, qt); }
      // đầu khung: vạch tiến độ từng cảnh, logo, ngày phiên
      const M0 = wide ? 100 : 60, top = wide ? 40 : 74, gap = 8, bw = (VW - 2 * M0 - gap * (scenes.length - 1)) / scenes.length;
      scenes.forEach(function (s, i) { const a = M0 + i * (bw + gap); rr(x, a, top, bw, 5, 2.5); x.fillStyle = 'rgba(255,255,255,0.2)'; x.fill(); const p = cl((t - T[i]) / s.len); if (p > 0.02) { rr(x, a, top, Math.max(5, bw * p), 5, 2.5); x.fillStyle = 'rgba(255,255,255,0.88)'; x.fill(); } });
      const hd = S.last ? 1 - on(lt, 0, 0.4) : 1;
      if (hd > 0.01) {
        const bh = 84, by = top + 26, nw = brand(x, M0, by, bh, hd, hd), ty = by + bh * 0.62;
        x.globalAlpha = hd; font(x, 32, 500); x.fillStyle = C.dim; // khung ngang: ngày đứng cạnh logo cho khỏi đè lên hình; pad = chỗ của nút Đóng
        if (wide) x.fillText(meta.right, M0 + nw + 34, ty); else { x.textAlign = 'right'; x.fillText(meta.right, VW - M0 - ((view && view.pad) || 0), ty); } x.textAlign = 'left'; x.globalAlpha = 1;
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
        path(x, [s, e], c, 26 * o.s, 0.25 * a); path(x, [s, e], C.white, 9 * o.s, a);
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

  // Đường trung bình: đường giá bay cùng các dải MA (mỗi dải là dòng chấm chảy theo đường), rồi ba ô Trên / Dưới và một câu tóm.
  // m = { name, dec, d: [ngày], p: [giá], l: [{ k: 20 | 50 | 200, v: [giá trị, null = chưa đủ phiên] }] } (VST.motionData.maOf); chg = thay đổi của phiên để tô đường giá.
  function maScene(m, N, chg) {
    if (!m || !m.l || !m.l.length || m.p.length < 10) return null;
    const L = m.l, n = m.p.length, last = m.p[n - 1], gap = L.map((q) => (last / q.v[n - 1] - 1) * 100), all = m.p.concat.apply(m.p, L.map((q) => q.v.filter((v) => v != null))), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    const X = (i) => mix(-460, 205, i / (n - 1)), Y = (v) => (hi > lo ? mix(270, -330, (v - lo) / (hi - lo)) : 0), at = (a, h) => { const i = Math.max(0, Math.min(n - 2, Math.floor(h))), u = a[i], v = a[i + 1]; return u == null ? v : v == null ? u : mix(u, v, h - i); };
    const st = L.map((q) => { const i = q.v.findIndex((v) => v != null); return i < 0 ? n - 1 : i; }), col = (k) => 'ma' + k, Zd = (j) => 60 + j * 70; // MA càng dài nằm càng sâu phía sau
    const hp = (t) => (n - 1) * E.io(sg(t, 0.4, 3.2)), hm = (t, j) => (n - 1) * E.io(sg(t, 0.55 + j * 0.16, 3.1 + j * 0.12)), NC = Math.round(N * 0.42), up = gap.filter((v) => v > 0).length, W0 = { 1: 'đường MA' + L[0].k, 2: 'cả hai đường', 3: 'cả ba đường' };
    const nm = (f) => L.filter((q, i) => f(gap[i])).map((q) => 'MA' + q.k).join(', ');
    // Câu tóm: không chỉ giá trên hay dưới mà xét cả thứ tự ba đường và hướng của đường dài nhất trong 10 phiên. "Mới" = trong 10 phiên qua còn có phiên đóng cửa ở phía bên kia của ít nhất một đường.
    const B = Math.min(10, n - 1), was = (side) => { for (let i = n - 1 - B; i < n - 1; i++) if (L.some((q) => q.v[i] != null && (m.p[i] - q.v[i]) * side <= 0)) return true; return false; };
    const Q = L[L.length - 1], q0 = Q.v[n - 1 - B], sl = q0 == null ? null : (Q.v[n - 1] / q0 - 1) * 100, dir = sl == null ? 0 : sl > 0.1 ? 1 : sl < -0.1 ? -1 : 0, ends = L.map((q) => q.v[n - 1]), row = (k) => ends.every((v, i) => !i || (ends[i - 1] - v) * k > 0);
    const way = (k) => (L.length < 3 || sl == null ? '' : dir === k && row(k) && !was(k) ? (k > 0 ? ', xu hướng tăng rõ' : ', xu hướng còn yếu') : ', MA200 ' + (!dir ? 'đi ngang' : dir === k ? 'đang đi ' + (k > 0 ? 'lên' : 'xuống') : 'còn đi ' + (k > 0 ? 'xuống' : 'lên')));
    const sum = up === L.length ? (was(1) ? 'Mới vượt ' : 'Trên ') + W0[up] + way(1) : !up ? (was(-1) ? 'Mới thủng ' : 'Dưới ') + W0[L.length] + way(-1) : 'Trên ' + nm((v) => v > 0) + ' nhưng dưới ' + nm((v) => !(v > 0));
    const mid = (h) => { const l = [at(m.p, h)].concat(L.map((q) => at(q.v, h)).filter((v) => v != null)).map(Y); return (Math.min.apply(null, l) + Math.max.apply(null, l)) / 2 - 40; }; // tâm máy quay: giữa đường cao nhất và thấp nhất, cho các đường không chạm tiêu đề
    const cw = (920 - 20 * (L.length - 1)) / L.length;
    return {
      id: 'ma', len: 6.4, mood: C[tone(chg)], swirl: 150, show: 0.4, land: { stage: [0.98, 1390, 556, CX, 890], foot: [0.82, 100, 900, 80, 1735] },
      cam: function (t) { const h = hp(t), k = 1 - on(t, 2.4, 4.0, E.io); return { x: mix(0, X(h) + 60, k * 0.8), y: mix(0, mid(h), k), zoom: mix(1, 1.4, k), yaw: -0.6 * k + 0.02 * Math.sin(t * 0.8), pitch: 0.16 * k, sy: 900 }; },
      dot: function (i, t, o, r) {
        if (i < NC) { const c = (i + 0.5) / NC * (n - 1), q = r[1] * r[1], s = cl((hp(t) - c) / 2 + 1); o.x = X(c); o.y = Y(at(m.p, c)) + 16 + q * 210 + (1 - s) * 160; o.z = Math.sin(c * 0.3 + t * 1.6) * 10; o.r = 3.6; o.c = 'accent'; o.a = s * mix(0.62, 0.05, q); o.d = c / n; return; }
        const j = i % L.length, w = hm(t, j), u = (r[0] + t * 0.035) % 1, c = mix(st[j], n - 1, u), v = at(L[j].v, c), s = cl((w - c) / 2 + 1), z = 1 - on(t, 2.4, 4.0, E.io);
        o.x = X(c); o.y = Y(v == null ? L[j].v[n - 1] : v) + (r[1] - 0.5) * 17; o.z = Zd(j) * z + (r[2] - 0.5) * 34; o.r = 3.4 + r[3] * 1.8; o.c = col(L[j].k); o.a = s * 0.62 * cl(Math.min(u, 1 - u) * 12); o.d = u;
      },
      scene: function (x, t, P, a) {
        const z = 1 - on(t, 2.4, 4.0, E.io);
        const line = (v, h, from, dz) => { const l = []; for (let i = from; i <= Math.floor(h); i++) if (v[i] != null) l.push(P(X(i), Y(v[i]), dz)); if (h > from) l.push(P(X(h), Y(at(v, h)), dz)); return l.filter(Boolean); };
        for (let j = L.length - 1; j >= 0; j--) { const l = line(L[j].v, hm(t, j), st[j], Zd(j) * z), c = C[col(L[j].k)]; x.globalCompositeOperation = 'lighter'; path(x, l, c, 18, 0.16 * a); x.globalCompositeOperation = 'source-over'; path(x, l, c, 5.5, 0.95 * a); }
        const l = line(m.p, hp(t), 0, 0), e = l[l.length - 1], c = C[tone(chg)]; if (!e) return;
        x.globalCompositeOperation = 'lighter'; path(x, l, C.accent, 26, 0.2 * a); glow(x, e.x, e.y, 130 * (1 + 0.2 * Math.sin(t * 6)), t > 3 ? c : C.soft, 0.65 * a); x.globalCompositeOperation = 'source-over';
        path(x, l, C.core, 8, a); x.beginPath(); x.arc(e.x, e.y, 12, 0, 7); x.fillStyle = rgba(C.white, a); x.fill();
      },
      over: function (x, t, P, a) {
        const k = on(t, 3.5, 4.1) * a; if (k <= 0) return;
        // nhãn cuối đường: xếp theo độ cao rồi đẩy nhau ra cho khỏi đè
        const l = [{ s: m.name, v: last, c: C.white, y: Y(last), b: 1 }].concat(L.map((q) => ({ s: 'MA' + q.k, v: q.v[n - 1], c: C[col(q.k)], y: Y(q.v[n - 1]) }))).sort((p, q) => p.y - q.y), G = 92; l.forEach((q) => { q.y0 = q.y; });
        for (let w = 0; w < 60; w++) { for (let i = 1; i < l.length; i++) { const e = G - (l[i].y - l[i - 1].y); if (e > 0) { l[i].y += e / 2; l[i - 1].y -= e / 2; } } l.forEach((q) => { q.y = Math.max(-330, Math.min(330, q.y)); }); }
        l.forEach(function (q) {
          const p = P(X(n - 1), q.y0, 0), e = P(X(n - 1) + 52, q.y, 0); path(x, [{ x: p.x + 14, y: p.y }, { x: e.x, y: e.y }], q.c, 2.5, 0.55 * k);
          x.globalAlpha = k; x.textAlign = 'left'; const px = e.x + 12; font(x, 34, 700); x.fillStyle = q.c; x.fillText(q.s, px, e.y - 8); font(x, 42, q.b ? 800 : 600); x.fillStyle = C.text; const s = nf(q.v, m.dec), w = x.measureText(s).width, mx = V.x1 - 26 - px; x.save(); x.translate(px, e.y + 34); if (w > mx) x.scale(mx / w, mx / w); x.fillText(s, 0, 0); x.restore(); x.globalAlpha = 1;
        });
      },
      text: function (x, t) {
        const out = this.len - 0.3, ex = 1 - on(t, out, out + 0.28);
        txt(x, m.name + ' và đường MA', 80, 310, { s: 78, w: 800, t: t, in: 0.3, out: out, max: 920 }); txt(x, 'So với giá trung bình ' + L.map((q) => q.k).join(', ') + ' phiên', 80, 378, { s: 42, w: 500, c: C.dim, t: t, in: 0.55, out: out, max: 920 });
        L.forEach(function (q, j) {
          const b = 3.7 + j * 0.22, e = on(t, b, b + 0.6, E.out), px = 80 + j * (cw + 20), y = 1345 + (1 - e) * 60, g = gap[j], flat = Math.abs(g) < 0.05, c = C[flat ? 'ref' : g > 0 ? 'up' : 'down'];
          if (e > 0) inZone(x, 'foot', function () {
            x.globalAlpha = ex * cl(e * 1.6); rr(x, px, y, cw, 256, 30); x.fillStyle = rgba(C.panel, 0.88); x.fill(); const h = x.createLinearGradient(0, y, 0, y + 256); h.addColorStop(0, rgba(c, 0.26)); h.addColorStop(1, rgba(c, 0.04)); x.fillStyle = h; x.fill(); x.strokeStyle = rgba(c, 0.75); x.lineWidth = 3; x.stroke();
            x.textAlign = 'center'; const mid = px + cw / 2; font(x, 42, 700); x.fillStyle = C[col(q.k)]; x.fillText('MA' + q.k, mid, y + 62); font(x, 70, 800); x.fillStyle = c; x.fillText(flat ? 'Ngang' : g > 0 ? 'Trên' : 'Dưới', mid, y + 144); font(x, 56, 700); x.fillStyle = C.text; x.fillText(nf(g, 1) + '%', mid, y + 218); x.textAlign = 'left'; x.globalAlpha = 1;
          });
        });
        txt(x, sum, 80, 1718, { s: 52, w: 700, z: 'foot', t: t, in: 4.6, out: out, max: 920 });
      },
    };
  }

  // Kết: các chấm bay về xếp thành logo, rồi logo thật hiện đúng chỗ đó.
  function outro(N, l1, l2) {
    const Hh = 188, y0 = 760, pts = BR.img && BR.pts && BR.pts.length ? BR.pts : null, k = BR.h ? Hh / BR.h : 1;
    let left = null; const x0 = (x) => { if (left == null) left = CX - lock(x, Hh).w / 2; return left; };
    { const c = mk(8, 8).getContext('2d'); x0(c); }
    return {
      id: 'end', len: 3.8, mood: C.accent, last: true, swirl: 320, land: { stage: [0.86, 960, 540, CX, 990] },
      cam: (t) => ({ zoom: mix(0.9, 1, on(t, 0, 1.5, E.ss)), yaw: 0.5 * Math.exp(-t * 2.2) * (1 - on(t, 0.9, 1.5, E.ss)) }),
      dot: function (i, t, o, r) {
        const g = 1 - on(t, 1.45, 1.95, E.ss);
        if (!pts) { const a = i / N * Math.PI * 2 + t * 0.12; o.x = Math.cos(a) * (430 + r[0] * 60); o.y = Math.sin(a) * (430 + r[0] * 60) - 40; o.z = 0; o.r = 3 + r[1] * 2; o.c = 'soft'; o.a = 0.55; return; }
        const p = pts[Math.floor(i * pts.length / N) % pts.length]; o.x = left - CX + p[0] * k; o.y = y0 - CY + p[1] * k; o.z = Math.sin(t * 1.6 + p[0] * 0.02) * 14 * g; o.r = 3.2; o.c = p[2]; o.a = g;
      },
      text: function (x, t) {
        const a = pts ? on(t, 1.35, 1.75, E.ss) : on(t, 0.5, 1.1, E.ss), b = on(t, 1.5, 2.0, E.ss);
        if (a > 0) inZone(x, 'stage', () => brand(x, x0(x), y0, Hh, a, b));
        txt(x, l1, CX, 1130, { s: 48, max: 980, w: 600, c: C.text, al: 'center', t: t, in: 1.7 });
        txt(x, l2, CX, V.wide ? 1520 : 1720, { z: 'stage', max: 1000, s: 34, w: 500, c: C.dim, al: 'center', t: t, in: 2.0, st: 0.02 });
      },
    };
  }

  VST.motionNews = {
    LAND: LAND, THEMES: THEMES, DEFAULT: DEF, base: BASE, logoPts: logoPts,
    theme: setTheme, // đổi bộ màu rồi dựng lại phim từ cùng số liệu (mốc thời gian giữ nguyên); trả khóa đang dùng
    setup: (o) => { if (o.canvas) mk = o.canvas; if (o.font) FONT = o.font; if (o.brand) Object.assign(BR, o.brand); },
    _: { V, inZone, W, H, CX, CY, F, TR, C, E, cl, mix, sg, on, nf, sn, dm, dmy, tone, rgba, shade, rng, glow, rr, poly, path, font, txt, num, film, galaxy, mapper, zoneCol, gauge, maScene, outro, tint: (h, p) => mixCol(h, '#ffffff', p) },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.motionNews;
})(typeof window === 'undefined' ? globalThis : window);
