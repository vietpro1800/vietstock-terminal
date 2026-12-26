// Biểu đồ SVG nhỏ dùng chung (VST.miniChart): đường, cột, đường mốc, vạch dò theo chuột / ngón tay / phím mũi tên.
// Chỉ vẽ, không tính toán, không mạng. Màu lấy từ lớp CSS (tiền tố mch-) nên tự theo giao diện sáng / tối.
//   const c = VST.miniChart(el, opts); c.update(opts); c.destroy();
// opts = {
//   h: chiều cao px, xs: [giá trị x…] (dùng chung cho mọi chuỗi), num: true nếu x là số (trục tuyến tính, không thì đều nhau),
//   series: [{ type: 'line' | 'bar' | 'dot' (r, text(i)), ys: […], cls, axis: 'l' | 'r', area, base (gốc cột, mặc định 0), clsOf: (y, i) => lớp }],
//   xFmt(x, i), yFmt(y), rFmt(y), hlines: [{ y, cls, label, axis }], vlines: [{ x, cls, label }], tip(i) → HTML, label (aria), empty (câu báo trống)
// }
(function () {
  const VST = (window.VST = window.VST || {});
  const L = 54, B = 20, T = 8;

  function nice(lo, hi, n) {
    const span = hi - lo || Math.abs(hi) || 1, raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / p;
    const step = (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p, out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  const ok = (v) => v != null && isFinite(v);

  VST.miniChart = function (el, opts) {
    let o = opts, w = 0, geo = null, sel = -1;
    el.classList.add('mch');
    el.innerHTML = '<div class="mch-in" tabindex="0" role="img"></div><div class="mch-tip" hidden></div>';
    const box = el.firstChild, tip = el.lastChild;

    function range(axis) {
      let lo = Infinity, hi = -Infinity;
      o.series.forEach(function (s) {
        if ((s.axis || 'l') !== axis) return;
        s.ys.forEach((v) => { if (ok(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
        if (s.type === 'bar') { const b = s.base || 0; lo = Math.min(lo, b); hi = Math.max(hi, b); }
      });
      (o.hlines || []).forEach((h) => { if ((h.axis || 'l') === axis && h.fit !== false && ok(h.y)) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } });
      if (!isFinite(lo)) return null;
      const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.02 || 1;
      return { lo: lo - pad, hi: hi + pad };
    }

    function draw() {
      w = el.clientWidth;
      const H = o.h || 200, n = o.xs.length, rl = range('l'), rr = range('r');
      box.style.height = H + 'px';
      box.setAttribute('aria-label', o.label || 'Biểu đồ');
      tip.hidden = true; geo = null;
      if (!w) return;
      if (!n || !rl) { box.innerHTML = '<p class="mch-empty dim">' + (o.empty || 'Chưa có dữ liệu.') + '</p>'; return; }
      const R = rr ? 48 : 10, iw = Math.max(10, w - L - R), ih = H - T - B;
      const x0 = o.xs[0], x1 = o.xs[n - 1];
      const X = o.num ? (i) => L + (x1 === x0 ? 0 : (o.xs[i] - x0) / (x1 - x0)) * iw : (i) => L + (i + 0.5) * iw / n;
      const XV = (v) => L + (v - x0) / (x1 - x0 || 1) * iw;
      const Yof = (r) => (v) => T + (1 - (v - r.lo) / (r.hi - r.lo)) * ih;
      const Yl = Yof(rl), Yr = rr ? Yof(rr) : null, f1 = (v) => v.toFixed(1);
      let g = '';
      const ticks = nice(rl.lo, rl.hi, Math.max(2, Math.floor(ih / 42))).filter((v) => v >= rl.lo && v <= rl.hi);
      ticks.forEach((v) => { const y = f1(Yl(v)); g += '<line class="mch-grid" x1="' + L + '" x2="' + (w - R) + '" y1="' + y + '" y2="' + y + '"/><text class="mch-t" x="' + (L - 6) + '" y="' + y + '" dy="4" text-anchor="end">' + o.yFmt(v) + '</text>'; });
      if (rr) nice(rr.lo, rr.hi, Math.max(2, Math.floor(ih / 42))).forEach((v) => { if (v >= rr.lo && v <= rr.hi) g += '<text class="mch-t" x="' + (w - R + 6) + '" y="' + f1(Yr(v)) + '" dy="4">' + (o.rFmt || o.yFmt)(v) + '</text>'; });
      const nx = Math.max(2, Math.min(n, Math.floor(iw / 78)));
      if (o.num) nice(x0, x1, nx).forEach((v) => { const x = XV(v); if (x >= L + 8 && x <= w - R - 8) g += '<text class="mch-t" x="' + f1(x) + '" y="' + (H - 5) + '" text-anchor="middle">' + o.xFmt(v) + '</text>'; });
      else if (n <= 24) { const st = Math.ceil(n / nx); for (let i = n - 1; i >= 0; i -= st) g += '<text class="mch-t" x="' + f1(X(i)) + '" y="' + (H - 5) + '" text-anchor="middle">' + o.xFmt(o.xs[i], i) + '</text>'; } // ít cột: ghi cách đều, luôn có cột cuối
      else for (let k = 0; k < nx; k++) { const i = Math.min(n - 1, Math.floor((k + 0.5) * n / nx)); g += '<text class="mch-t" x="' + f1(X(i)) + '" y="' + (H - 5) + '" text-anchor="middle">' + o.xFmt(o.xs[i], i) + '</text>'; }
      let s = '';
      o.series.forEach(function (q) {
        if (q.type === 'dot') { q.ys.forEach((v, i) => { if (ok(v)) s += '<circle class="' + (q.clsOf ? q.clsOf(v, i) : q.cls || '') + '" cx="' + f1(X(i)) + '" cy="' + f1(Yl(v)) + '" r="' + (q.r || 5) + '"/>' + (q.text && q.text(i) ? '<text class="mch-t mch-tl" x="' + f1(X(i) + (X(i) > w - R - 80 ? -8 : 8)) + '" y="' + f1(Yl(v) + 4) + '"' + (X(i) > w - R - 80 ? ' text-anchor="end"' : '') + '>' + q.text(i) + '</text>' : ''); }); return; }
        const Y = q.axis === 'r' ? Yr : Yl, r = q.axis === 'r' ? rr : rl;
        if (!Y) return;
        if (q.type === 'bar') {
          const bw = Math.max(1, iw / n * 0.72), b = Y(Math.min(r.hi, Math.max(r.lo, q.base || 0)));
          q.ys.forEach((v, i) => { if (!ok(v)) return; const y = Y(v); s += '<rect class="' + (q.clsOf ? q.clsOf(v, i) : q.cls || '') + '" x="' + f1(X(i) - bw / 2) + '" y="' + f1(Math.min(y, b)) + '" width="' + f1(bw) + '" height="' + f1(Math.max(0.6, Math.abs(y - b))) + '"/>'; });
          return;
        }
        let d = '', open = false, first = null, last = null;
        q.ys.forEach((v, i) => { if (!ok(v)) { open = !!q.join && open; return; } const p = f1(X(i)) + ' ' + f1(Y(v)); d += (open ? 'L' : 'M') + p; open = true; if (first == null) first = X(i); last = X(i); });
        if (q.area && first != null) { const b = f1(Y(Math.min(r.hi, Math.max(r.lo, q.base || 0)))); s += '<path class="mch-area ' + (q.cls || '') + '" d="' + d + 'L' + f1(last) + ' ' + b + 'L' + f1(first) + ' ' + b + 'Z"/>'; }
        s += '<path class="mch-line ' + (q.cls || '') + '" d="' + d + '"/>';
      });
      (o.hlines || []).forEach(function (h) { const Y = h.axis === 'r' ? Yr : Yl; if (!Y || !ok(h.y)) return; const y = Y(h.y); if (y < T - 1 || y > T + ih + 1) return; s += '<line class="mch-ref ' + (h.cls || '') + '" x1="' + L + '" x2="' + (w - R) + '" y1="' + f1(y) + '" y2="' + f1(y) + '"/>' + (h.label ? '<text class="mch-t mch-tl ' + (h.cls || '') + '" x="' + (w - R - 4) + '" y="' + f1(y - 4) + '" text-anchor="end">' + h.label + '</text>' : ''); });
      let used = [];
      (o.vlines || []).slice().sort((a, b) => a.x - b.x).forEach(function (v) {
        const x = o.num ? XV(v.x) : X(v.x); if (!(x >= L && x <= w - R)) return;
        const right = x > w - R - 90; let row = 0; while (used.some((u) => u.row === row && Math.abs(u.x - x) < 96)) row++; used.push({ x: x, row: row });
        s += '<line class="mch-ref ' + (v.cls || '') + '" x1="' + f1(x) + '" x2="' + f1(x) + '" y1="' + T + '" y2="' + (T + ih) + '"/>' + (v.label ? '<text class="mch-t mch-tl ' + (v.cls || '') + '" x="' + f1(x + (right ? -4 : 4)) + '" y="' + (T + 10 + row * 13) + '"' + (right ? ' text-anchor="end"' : '') + '>' + v.label + '</text>' : '');
      });
      box.innerHTML = '<svg width="' + w + '" height="' + H + '" aria-hidden="true">' + g + s + '<line class="mch-x" x1="0" x2="0" y1="' + T + '" y2="' + (T + ih) + '" visibility="hidden"/></svg>';
      geo = { X: X, n: n, iw: iw, R: R };
    }

    function show(i) {
      if (!geo || !o.tip || i < 0 || i >= geo.n) return;
      sel = i;
      const x = geo.X(i), ln = box.querySelector('.mch-x');
      ln.setAttribute('x1', x); ln.setAttribute('x2', x); ln.setAttribute('visibility', 'visible');
      tip.innerHTML = o.tip(i); tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(w - tw, x > w / 2 ? x - tw - 10 : x + 10)) + 'px';
    }
    function hide() { sel = -1; tip.hidden = true; const ln = box.querySelector('.mch-x'); if (ln) ln.setAttribute('visibility', 'hidden'); }
    function at(e) {
      if (!geo) return;
      const px = e.clientX - box.getBoundingClientRect().left;
      let best = 0, bd = Infinity;
      if (!o.num) best = Math.max(0, Math.min(geo.n - 1, Math.floor((px - L) / geo.iw * geo.n)));
      else for (let i = 0; i < geo.n; i++) { const d = Math.abs(geo.X(i) - px); if (d < bd) { bd = d; best = i; } }
      show(best);
    }
    box.addEventListener('pointermove', at);
    box.addEventListener('pointerdown', at);
    box.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
    box.addEventListener('blur', hide);
    box.addEventListener('keydown', function (e) {
      if (!geo || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault(); e.stopPropagation();
      show(Math.max(0, Math.min(geo.n - 1, (sel < 0 ? geo.n - 1 : sel) + (e.key === 'ArrowLeft' ? -1 : 1))));
    });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { if (el.clientWidth !== w) draw(); }) : null;
    if (ro) ro.observe(el);
    draw();
    return { update: function (x) { o = x; draw(); }, destroy: function () { if (ro) ro.disconnect(); el.innerHTML = ''; } };
  };
  VST.miniChart.nice = nice;
})();
