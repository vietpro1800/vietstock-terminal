// Biểu đồ nến của trang Luyện đọc đồ thị (VST.practiceChart), vẽ bằng canvas, không phụ thuộc trang.
// Chỉ biết dữ liệu được đưa vào: trang đưa VST.practice.view() (nến tới phiên hiện tại, không có ngày) nên biểu đồ không thể lộ tương lai.
//
//   const ch = VST.practiceChart(el, { onDrag(id, giá), onDrop(id, giá), onHover(i | null), onLine(danh sách nét kẻ) });
//   ch.set({ d: { n, o, h, l, c, v }, ma: [20, 50], bb, rsi, zero: chỉ số gốc 0 của trục, dates: null | [giây], show: số nến nhìn mặc định, marks, levels, geo, band, split, reset });
//     marks:  [{ i, side: 'buy' | 'sell', price }]        levels: [{ id, price, label, cls: 'stop' | 'target' | 'avg' | 'ref' | 'a', drag }]
//     geo:    { path: [[i, giá, nhãn]], curve, lines: [[i, giá, i, giá]], level, div, dots, dir }  hình vẽ mẫu hình    band: [từ, đến] nền tô phiên
//     split:  vạch đứng "phần xem sau"                     reset: true = đưa khung nhìn về mặc định
//   ch.tool('h' | 't' | null) kẻ ngang / kẻ xu hướng, ch.clearLines(), ch.zoom(±1), ch.destroy()
// Kéo ngang để xem lại, con lăn / hai ngón để thu phóng, rê chuột hoặc chạm giữ để đọc số. Màu lấy từ biến CSS chung nên theo sáng / tối.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function niceStep(range, n) {
    const raw = range / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }
  // Khoảng nến đang nhìn: bar = bề rộng một nến, right = số ô trống bên phải nến cuối (âm khi đang xem lại quá khứ).
  function range(n, width, bar, right) {
    const cnt = width / bar, to = n - 1 + right, from = to - cnt + 1;
    return { from: from, to: to, a: Math.max(0, Math.floor(from)), b: Math.min(n - 1, Math.ceil(to)) };
  }
  // Xếp nhãn trục giá không đè nhau: [{ y }] → ty, cách nhau tối thiểu gap.
  function spread(items, gap, lo, hi) {
    const l = items.slice().sort((x, y) => x.y - y.y);
    l.forEach((q, k) => { q.ty = Math.max(q.y, k ? l[k - 1].ty + gap : lo); });
    for (let k = l.length - 1; k >= 0; k--) { const cap = k === l.length - 1 ? hi : l[k + 1].ty - gap; if (l[k].ty > cap) l[k].ty = cap; }
    return items;
  }
  const f2 = (v) => v.toFixed(2).replace('.', ',');
  function vol(v) { return v >= 1e6 ? (v / 1e6).toFixed(2).replace('.', ',') + ' tr' : v >= 1e3 ? Math.round(v / 1e3) + ' k' : String(Math.round(v)); }

  function chart(el, opts) {
    opts = opts || {};
    const I = VST.indicators;
    el.classList.add('prc');
    el.innerHTML = '<canvas class="prc-c" role="img" aria-label="Biểu đồ nến"></canvas><div class="prc-read" aria-hidden="true"></div>';
    const cv = el.firstChild, read = el.lastChild, g = cv.getContext('2d');
    let S = null, L = {}, C = {}, W = 0, H = 0, bar = 8, right = 4, touched = false, cross = null, drag = null, tool = null, tmp = null, lines = [], raf = 0, dead = false;
    const AX = 54, BOT = 18;

    function colors() {
      const cs = getComputedStyle(el), k = (n) => cs.getPropertyValue(n).trim();
      C = { up: k('--up'), down: k('--down'), ref: k('--ref'), grid: k('--grid'), text: k('--text'), dim: k('--text-dim'), accent: k('--accent'), a2: k('--accent-2'), panel: k('--bg-panel'), elev: k('--bg-elev'), border: k('--border-strong'), font: k('--font') || 'sans-serif' };
    }
    function size() {
      const r = el.getBoundingClientRect(), dpr = Math.min(3, root.devicePixelRatio || 1);
      W = Math.max(200, Math.round(r.width)); H = Math.max(160, Math.round(r.height));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const pw = () => W - AX;
    const bars = () => (S && S.show) || (W < 520 ? 55 : W < 900 ? 85 : 120);
    function fit() { bar = clamp(pw() / (bars() + right), 1.1, 24); }

    function set(o) {
      const old = S;
      S = Object.assign({ ma: [], marks: [], levels: [] }, o);
      const d = S.d;
      if (!old || o.reset) { touched = false; right = W < 520 ? 3 : 5; cross = null; if (o.reset) lines = []; fit(); }
      L = { ma: S.ma.map((p) => I.sma(d.c, p)) };
      if (S.bb) L.bb = I.bollinger ? I.bollinger(d.c, 20, 2) : null;
      if (S.rsi) L.rsi = I.rsi(d.c, 14);
      paint();
    }
    function paint() { if (!raf && !dead) raf = requestAnimationFrame(function () { raf = 0; draw(); }); }

    function geomOf() {
      const d = S.d, rs = S.rsi ? Math.round(clamp(H * 0.2, 56, 120)) : 0, top = W < 520 ? 40 : 24, ph = H - BOT - rs - top, vh = Math.round(ph * 0.16);
      const R = range(d.n, pw(), bar, right);
      let lo = Infinity, hi = -Infinity, vm = 0;
      for (let i = R.a; i <= R.b; i++) { lo = Math.min(lo, d.l[i]); hi = Math.max(hi, d.h[i]); vm = Math.max(vm, d.v[i]); }
      if (!(hi > 0)) { lo = 0; hi = 1; }
      const span = hi - lo || hi * 0.02;
      // Mức cắt lỗ / chốt lời / hình vẽ gần vùng giá thì nới khung cho thấy.
      const ext = S.levels.map((q) => q.price); if (S.geo && S.geo.level != null) ext.push(S.geo.level);
      ext.forEach((v) => { if (v > lo - span * 0.5 && v < hi + span * 0.5) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
      const pad = (hi - lo || span) * 0.06; lo -= pad; hi += pad;
      const base = top + ph, plot = ph - vh - 4;
      return { d: d, R: R, lo: lo, hi: hi, vm: vm, top: top, plot: plot, base: base, vh: vh, rs: rs,
        X: (i) => (i - R.from + 0.5) * bar, Y: (v) => top + (hi - v) / (hi - lo) * plot, P: (y) => hi - (y - top) / plot * (hi - lo), I: (x) => Math.round(x / bar + R.from - 0.5) };
    }

    function text(s, x, y, color, align, weight, px) { g.font = (weight || 400) + ' ' + (px || 11) + 'px ' + C.font; g.fillStyle = color; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
    function line(x1, y1, x2, y2, color, w, dash) { g.beginPath(); g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = w || 1; g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); }
    function poly(a, k, color, w, dash) {
      g.beginPath(); g.strokeStyle = color; g.lineWidth = w || 1.4; g.setLineDash(dash || []);
      let on = false;
      for (let i = k.R.a; i <= k.R.b; i++) { const v = a[i]; if (v == null || isNaN(v)) { on = false; continue; } const x = k.X(i), y = k.Y(v); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; }
      g.stroke(); g.setLineDash([]);
    }
    const label = (i) => { if (S.dates) { const t = new Date((S.dates[i] + 25200) * 1000); return ('0' + t.getUTCDate()).slice(-2) + '/' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '/' + String(t.getUTCFullYear()).slice(2); } const k = i - (S.zero || 0); return (k > 0 ? '+' : k < 0 ? '−' : '') + Math.abs(k); };

    function draw() {
      if (!S || dead || !W) return;
      g.clearRect(0, 0, W, H);
      const k = geomOf(), d = k.d, R = k.R, w = pw();
      // Lưới giá và trục ngang.
      const st = niceStep(k.hi - k.lo, k.plot / 52);
      const tags = [];
      for (let v = Math.ceil(k.lo / st) * st; v <= k.hi; v += st) { const y = k.Y(v); line(0, y, w, y, C.grid); tags.push([v, y]); }
      const gap = Math.max(1, Math.round((S.dates ? 74 : 52) / bar)), stp = [5, 10, 20, 40, 60, 120, 240].find((q) => q >= gap) || 480, z = S.zero || 0;
      for (let i = R.a; i <= R.b; i++) if ((i - z) % stp === 0) { const x = k.X(i); if (x < 14 || x > w - 14) continue; line(x, k.top, x, H - BOT, C.grid); text(label(i), x, H - BOT / 2, C.dim, 'center'); }
      g.save(); g.beginPath(); g.rect(0, k.top - 4, w, H - BOT - k.top + 4); g.clip();
      if (S.band) { g.globalAlpha = 0.16; g.fillStyle = S.bandColor ? C[S.bandColor] : C.accent; g.fillRect(k.X(S.band[0]) - bar / 2, k.top, (S.band[1] - S.band[0] + 1) * bar, k.base - k.top); g.globalAlpha = 1; }
      if (S.split != null) { const x = k.X(S.split) - bar / 2; const s = S.splitText || 'Bắt đầu'; line(x, k.top, x, k.base, C.accent, 1.2, [5, 4]); g.font = '600 11px ' + C.font; const over = x + 8 + g.measureText(s).width > w; text(s, x + (over ? -5 : 5), k.top + 8, C.accent, over ? 'right' : 'left', 600); }
      // Khối lượng.
      const cw = clamp(bar * 0.68, 1, 15);
      g.globalAlpha = 0.34;
      for (let i = R.a; i <= R.b; i++) if (k.vm) { const h = d.v[i] / k.vm * k.vh; g.fillStyle = d.c[i] >= d.o[i] ? C.up : C.down; g.fillRect(k.X(i) - cw / 2, k.base - h, cw, h); }
      g.globalAlpha = 1;
      if (L.bb) { const u = L.bb.upper, l = L.bb.lower; if (u) { poly(u, k, C.dim, 1, [3, 3]); poly(l, k, C.dim, 1, [3, 3]); } }
      const mc = [C.ref, C.a2, C.accent];
      L.ma.forEach((a, j) => poly(a, k, mc[j % 3], 1.5));
      // Nến.
      for (let i = R.a; i <= R.b; i++) {
        const x = k.X(i), up = d.c[i] > d.o[i] || (d.c[i] === d.o[i] && i > 0 && d.c[i] >= d.c[i - 1]), y1 = k.Y(Math.max(d.o[i], d.c[i])), y2 = k.Y(Math.min(d.o[i], d.c[i]));
        g.fillStyle = up ? C.up : C.down;
        g.fillRect(Math.round(x) - 0.5, k.Y(d.h[i]), 1, Math.max(1, k.Y(d.l[i]) - k.Y(d.h[i])));
        g.fillRect(x - cw / 2, y1, cw, Math.max(1, y2 - y1));
      }
      if (S.geo) drawGeo(k);
      lines.concat(tmp && tmp.i2 != null ? [tmp] : []).forEach(function (q) {
        if (q.t === 'h') { const y = k.Y(q.p); line(0, y, w, y, C.accent, 1.4); }
        else { const x1 = k.X(q.i1), y1 = k.Y(q.p1), x2 = k.X(q.i2), y2 = k.Y(q.p2), m = x2 === x1 ? 0 : (y2 - y1) / (x2 - x1), xe = x2 >= x1 ? w : 0; line(x1, y1, xe, x2 === x1 ? y2 : y1 + m * (xe - x1), C.accent, 1.4); }
      });
      // Mua bán: tam giác dưới / trên nến.
      S.marks.forEach(function (m) {
        if (m.i < R.a || m.i > R.b) return;
        const buy = m.side === 'buy', x = k.X(m.i), y = buy ? k.Y(d.l[m.i]) + 6 : k.Y(d.h[m.i]) - 6, s = buy ? 1 : -1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6, y + 9 * s); g.lineTo(x - 6, y + 9 * s); g.closePath(); g.fillStyle = buy ? C.up : C.down; g.fill(); g.strokeStyle = C.panel; g.lineWidth = 1.5; g.stroke();
        text(buy ? 'M' : 'B', x, y + 17 * s, buy ? C.up : C.down, 'center', 700);
      });
      g.restore();
      // RSI.
      if (S.rsi && L.rsi) {
        const t0 = k.base + 8, h = k.rs - 12, RY = (v) => t0 + (100 - v) / 100 * h;
        line(0, k.base + 2, W, k.base + 2, C.border);
        [30, 50, 70].forEach((v) => { line(0, RY(v), w, RY(v), C.grid, 1, v === 50 ? [] : [4, 3]); if (v !== 50 || h > 60) text(String(v), w + 6, RY(v), C.dim); });
        g.save(); g.beginPath(); g.rect(0, t0 - 2, w, h + 4); g.clip(); poly(L.rsi, Object.assign({}, k, { Y: RY }), C.a2, 1.5); g.restore();
        text('RSI 14', 6, t0 + 6, C.dim);
      }
      // Các mức giá + nhãn trục, giá cuối.
      const n = d.n, last = d.c[n - 1], up = n < 2 || last >= d.c[n - 2];
      const col = { stop: C.down, target: C.up, avg: C.ref, ref: C.accent, a: C.accent };
      const lv = S.levels.filter((q) => q.price > k.lo && q.price < k.hi).map((q) => ({ q: q, y: k.Y(q.price), color: col[q.cls] || C.accent }));
      if (last > k.lo && last < k.hi) lv.push({ y: k.Y(last), color: up ? C.up : C.down, last: true });
      spread(lv, 17, k.top + 8, k.base - 8);
      tags.forEach((t) => { if (!lv.some((q) => Math.abs(q.ty - t[1]) < 14)) text(f2(t[0]), w + 6, t[1], C.dim); });
      lv.forEach(function (q) {
        if (q.last) line(0, q.y, w, q.y, q.color, 1, [1, 3]);
        else {
          line(0, q.y, w, q.y, q.color, 1.4, q.q.drag ? [] : [5, 4]);
          if (q.q.label) { g.font = '600 11px ' + C.font; const tw = g.measureText(q.q.label).width + 12, x = 6; g.fillStyle = C.panel; g.fillRect(x, q.y - 9, tw, 18); g.strokeStyle = q.color; g.lineWidth = 1; g.strokeRect(x + 0.5, q.y - 8.5, tw - 1, 17); text(q.q.label, x + 6, q.y + 0.5, q.color, 'left', 600); }
        }
        g.fillStyle = q.color; g.fillRect(w + 1, q.ty - 8, AX - 2, 16);
        text(f2(q.last ? last : q.q.price), w + 6, q.ty + 0.5, C.panel, 'left', 700);
      });
      // Vạch dò + dòng đọc số.
      let at = n - 1;
      if (cross) {
        at = clamp(k.I(cross.x), 0, n - 1);
        const x = k.X(at);
        line(x, k.top, x, H - BOT, C.dim, 1, [3, 3]);
        if (cross.y > k.top && cross.y < k.base) { line(0, cross.y, w, cross.y, C.dim, 1, [3, 3]); g.fillStyle = C.elev; g.fillRect(w + 1, cross.y - 8, AX - 2, 16); text(f2(k.P(cross.y)), w + 6, cross.y + 0.5, C.text, 'left', 600); }
        const s = label(at); g.font = '600 11px ' + C.font; const tw = g.measureText(s).width + 12, tx = clamp(x, tw / 2, w - tw / 2); g.fillStyle = C.elev; g.fillRect(tx - tw / 2, H - BOT + 1, tw, BOT - 2); text(s, tx, H - BOT / 2, C.text, 'center', 600);
      }
      const ch = at > 0 ? (d.c[at] / d.c[at - 1] - 1) * 100 : 0, cl = ch > 0 ? 'up' : ch < 0 ? 'down' : 'ref', t = (x, v) => '<span>' + x + ' <b class="' + cl + '">' + v + '</b></span>';
      read.innerHTML = t('M', f2(d.o[at])) + t('C', f2(d.h[at])) + t('T', f2(d.l[at])) + t('Đ', f2(d.c[at])) + '<b class="' + cl + '">' + (ch > 0 ? '+' : ch < 0 ? '−' : '') + f2(Math.abs(ch)) + '%</b>' + (d.v[at] ? '<span>KL <b>' + vol(d.v[at]) + '</b></span>' : '') +
        S.ma.map((p, j) => '<span class="prc-ma' + (j % 3) + '">MA' + p + (L.ma[j][at] != null ? ' ' + f2(L.ma[j][at]) : '') + '</span>').join('') + (S.rsi && L.rsi && L.rsi[at] != null ? '<span>RSI <b>' + Math.round(L.rsi[at]) + '</b></span>' : '');
    }

    function drawGeo(k) {
      const q = S.geo, color = q.dir > 0 ? C.up : C.down;
      if (q.lines && q.lines.length === 2 && !q.curve) {
        const a = q.lines[0], b = q.lines[1]; g.globalAlpha = 0.1; g.fillStyle = color; g.beginPath();
        [[a[0], a[1]], [a[2], a[3]], [b[2], b[3]], [b[0], b[1]]].forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](k.X(p[0]), k.Y(p[1]))); g.closePath(); g.fill(); g.globalAlpha = 1;
      }
      (q.lines || []).concat(q.div ? [q.div] : []).forEach((p) => line(k.X(p[0]), k.Y(p[1]), k.X(p[2]), k.Y(p[3]), color, 2));
      if (q.path && q.path.length > 1) {
        const P = q.path.map((p) => [k.X(p[0]), k.Y(p[1])]);
        g.beginPath(); g.strokeStyle = color; g.lineWidth = 2; g.moveTo(P[0][0], P[0][1]);
        if (q.curve && P.length >= 3) {
          const [a, b, c] = P;
          g.bezierCurveTo(a[0] + (b[0] - a[0]) * 0.18, a[1] + (b[1] - a[1]) * 0.8, a[0] + (b[0] - a[0]) * 0.55, b[1], b[0], b[1]);
          g.bezierCurveTo(c[0] - (c[0] - b[0]) * 0.55, b[1], c[0] - (c[0] - b[0]) * 0.18, c[1] + (b[1] - c[1]) * 0.8, c[0], c[1]);
          P.slice(3).forEach((p) => g.lineTo(p[0], p[1]));
        } else P.slice(1).forEach((p) => g.lineTo(p[0], p[1]));
        g.stroke();
        q.path.forEach(function (p, j) {
          g.beginPath(); g.arc(P[j][0], P[j][1], 3, 0, 7); g.fillStyle = color; g.fill();
          if (!p[2]) return;
          const a = P[j - 1], b = P[j + 1], low = (!a || P[j][1] >= a[1]) && (!b || P[j][1] >= b[1]);
          text(p[2], clamp(P[j][0], 28, pw() - 28), P[j][1] + (low ? 14 : -13), C.text, 'center', 600);
        });
      }
      (q.dots || []).forEach(function (p) { g.beginPath(); g.arc(k.X(p[0]), k.Y(p[1]), 5, 0, 7); g.strokeStyle = C.ref; g.lineWidth = 2; g.stroke(); });
      if (q.level != null) line(0, k.Y(q.level), pw(), k.Y(q.level), C.ref, 1.3, [6, 4]);
    }

    // ---------- Chuột / chạm ----------
    const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const fingers = new Map();
    let pinch = 0, hold = 0;
    function near(p, touch) {
      if (!S) return null;
      const k = geomOf(); let best = null, bd = touch ? 16 : 7;
      S.levels.forEach((q) => { if (!q.drag) return; const y = Math.abs(k.Y(q.price) - p.y); if (y < bd) { bd = y; best = q; } });
      return best;
    }
    function down(e) {
      if (!S || (e.button && e.button !== 0)) return;
      const p = pt(e), touch = e.pointerType !== 'mouse', k = geomOf();
      fingers.set(e.pointerId, p);
      if (fingers.size === 2) { const f = Array.from(fingers.values()); pinch = Math.abs(f[0].x - f[1].x) || 1; drag = null; cross = null; clearTimeout(hold); return; }
      if (tool === 'h') { lines.push({ t: 'h', p: k.P(p.y) }); endTool(); return; }
      if (tool === 't') { tmp = { t: 't', i1: k.I(p.x), p1: k.P(p.y), i2: null, p2: 0 }; drag = { line: true }; capture(e); return; }
      const lv = near(p, touch);
      if (lv) { drag = { lv: lv }; capture(e); e.preventDefault(); return; }
      drag = { x: p.x, right: right, moved: false };
      if (touch) { clearTimeout(hold); hold = setTimeout(function () { if (drag && !drag.moved && !drag.lv) { drag = { read: true }; cross = p; paint(); } }, 260); } else capture(e);
    }
    function capture(e) { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* bỏ qua */ } }
    function move(e) {
      if (!S) return;
      const p = pt(e);
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, p);
      if (fingers.size === 2) { const f = Array.from(fingers.values()), q = Math.abs(f[0].x - f[1].x) || 1; if (Math.abs(q - pinch) > 1) { bar = clamp(bar * q / pinch, 2, 40); pinch = q; touched = true; paint(); } return; }
      const k = geomOf();
      if (drag && drag.lv) { const v = Math.max(0.01, k.P(clamp(p.y, k.top, k.base))); drag.lv.price = v; if (opts.onDrag) opts.onDrag(drag.lv.id, v); paint(); return; }
      if (drag && drag.line && tmp) { tmp.i2 = k.I(p.x); tmp.p2 = k.P(p.y); paint(); return; }
      if (drag && drag.read) { cross = p; paint(); return; }
      if (drag) {
        const dx = p.x - drag.x;
        if (Math.abs(dx) > 4) { drag.moved = true; clearTimeout(hold); }
        if (drag.moved) { right = clamp(drag.right - dx / bar, -(S.d.n - 10), pw() / bar * 0.6); touched = true; cross = null; paint(); return; }
      }
      if (e.pointerType === 'mouse') { cross = p.x < pw() ? p : null; cv.style.cursor = tool ? 'crosshair' : near(p) ? 'ns-resize' : 'crosshair'; paint(); }
    }
    function upp(e) {
      fingers.delete(e.pointerId); clearTimeout(hold);
      if (drag && drag.lv && opts.onDrop) opts.onDrop(drag.lv.id, drag.lv.price);
      if (drag && drag.line) { if (tmp && tmp.i2 != null && tmp.i2 !== tmp.i1) lines.push(tmp); tmp = null; endTool(); }
      if (drag && drag.read) { cross = null; paint(); }
      drag = null;
    }
    function endTool() { tool = null; el.classList.remove('is-tool'); if (opts.onTool) opts.onTool(null, lines.length); paint(); }
    function wheel(e) { if (!S) return; e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) right = clamp(right + e.deltaX / bar, -(S.d.n - 10), pw() / bar * 0.6); else bar = clamp(bar * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 2, 40); touched = true; paint(); }
    // Trình duyệt chỉ nhường cử chỉ dọc khi touchstart bị chặn: chặn lúc chạm đúng mức kéo được hoặc đang kẻ.
    function tstart(e) { if (e.touches.length > 1 || tool || (S && near(pt(e.touches[0]), true))) e.preventDefault(); }
    function tmove(e) { if (drag && (drag.lv || drag.line || drag.read)) e.preventDefault(); }
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', upp); cv.addEventListener('pointercancel', upp);
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !drag) { cross = null; paint(); } });
    cv.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('touchstart', tstart, { passive: false }); cv.addEventListener('touchmove', tmove, { passive: false });
    cv.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch') e.preventDefault(); });

    const ro = root.ResizeObserver ? new root.ResizeObserver(function () { const w0 = W; size(); if (S) { if (!touched || !w0) fit(); draw(); } }) : null;
    if (ro) ro.observe(el);
    colors(); size();
    if (VST.theme && VST.theme.onChange) VST.theme.onChange(function () { setTimeout(function () { colors(); paint(); }, 30); });

    return {
      set: set, el: el,
      tool: function (t) { tool = t; el.classList.toggle('is-tool', !!t); }, clearLines: function () { lines = []; paint(); }, lines: () => lines.length,
      zoom: function (d) { bar = clamp(bar * (d > 0 ? 1.25 : 0.8), 2, 40); touched = true; paint(); },
      now: function () { right = W < 520 ? 3 : 5; touched = false; fit(); paint(); },
      destroy: function () { dead = true; if (ro) ro.disconnect(); el.innerHTML = ''; },
    };
  }

  VST.practiceChart = chart;
  chart.range = range; chart.spread = spread; chart.niceStep = niceStep;
  if (typeof module !== 'undefined' && module.exports) module.exports = chart;
})(typeof window !== 'undefined' ? window : globalThis);
