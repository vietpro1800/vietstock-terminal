// Biểu đồ của trang Phòng phân tích (VST.labChart): SVG tự vẽ theo bề rộng khung, có hộp số liệu khi rê chuột / chạm.
//   bars(el, { items: [{ label, sub, v, tip, hl, faded, color }], fmt, h })                 cột 2 phía quanh mức 0
//   lines(el, { series: [{ name, color, pts: [[x, y | null]], w, dash, step }], band, xFmt, xTicks, yFmt, tipX, h, zero, vlines, hlines, log })
//   scatter(el, { cloud: { pts, color }, points: [{ x, y, r, color, label, tip }], lines, xFmt, yFmt, xLabel, yLabel, h, onPick })
//   hist(el, { bins: [{ x0, x1, n }], fmt, h, marks: [{ x, label, color }] })
//   heat({ head, rows: [{ label, cells: [{ v, text, tip, cls }], cls }], max, corner, foot })  → chuỗi HTML bảng nhiệt
//   donut / hbars dạng HTML: hbars([{ label, v, text, color }], { max })
// Màu lấy từ biến CSS nên đổi giao diện sáng / tối không cần vẽ lại. Mọi hàm vẽ lại khi khung đổi bề rộng.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function r1(x) { return Math.round(x * 10) / 10; }

  // Mốc trục "tròn": khoảng 1 / 2 / 2,5 / 5 × 10^k.
  function ticks(lo, hi, n) {
    if (!(hi > lo)) { const p = Math.abs(lo) || 1; lo -= p * 0.5; hi += p * 0.5; }
    const raw = (hi - lo) / Math.max(1, n || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / mag;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function logTicks(lo, hi) {
    const out = [];
    for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++) {
      [1, 2, 5].forEach(function (m) { const v = m * Math.pow(10, k); if (v >= lo && v <= hi) out.push(v); });
    }
    return out.length > 7 ? out.filter(function (v) { return /^1(e|0*$)/.test(String(v)) || String(v)[0] === '1'; }) : out;
  }

  // ---------- Hộp số liệu dùng chung ----------
  let tipEl = null;
  function tip(html, clientX, clientY) {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'lab-tip';
      tipEl.setAttribute('role', 'status');
      document.body.appendChild(tipEl);
    }
    tipEl.innerHTML = html;
    tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let x = clientX + 14, y = clientY - h - 12;
    if (x + w > vw - 6) x = clientX - w - 14;
    if (x < 6) x = Math.max(6, Math.min(vw - w - 6, clientX - w / 2));
    if (y < 6) y = Math.min(vh - h - 6, clientY + 18);
    tipEl.style.left = Math.round(x) + 'px';
    tipEl.style.top = Math.round(y) + 'px';
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  // ---------- Khung vẽ: vẽ lại khi đổi bề rộng ----------
  const live = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  let ro = null;
  function mount(el, draw) {
    if (!el) return;
    const paint = function () {
      const w = Math.floor(el.clientWidth);
      if (w < 40) return; // khung đang ẩn: vẽ khi hiện
      const rec = live.get(el);
      rec.w = w;
      hideTip();
      draw(w);
    };
    if (!live.has(el) && typeof ResizeObserver !== 'undefined') {
      if (!ro) {
        ro = new ResizeObserver(function (list) {
          list.forEach(function (e) {
            const rec = live.get(e.target);
            if (rec && Math.abs(Math.floor(e.target.clientWidth) - rec.w) > 1) requestAnimationFrame(rec.paint);
          });
        });
      }
      live.set(el, { w: 0, paint: paint });
      ro.observe(el);
    } else live.set(el, { w: 0, paint: paint });
    paint();
  }

  // Rê chuột / chạm / kéo ngang trên svg. fn(x, y trong toạ độ svg, sự kiện) ; out() khi rời.
  function hover(svg, fn, out) {
    const at = function (e) {
      const r = svg.getBoundingClientRect();
      fn(e.clientX - r.left, e.clientY - r.top, e);
    };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') out(); });
    svg.addEventListener('pointercancel', out);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('scroll', hideTip, true);
    document.addEventListener('pointerdown', function (e) { if (!(e.target.closest && e.target.closest('.lab-svg, [data-tip]'))) hideTip(); });
    // Phần tử có data-tip (ô bảng nhiệt, thanh ngang): hộp số liệu.
    const over = function (e) {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (t) tip(t.getAttribute('data-tip'), e.clientX, e.clientY);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', over);
    document.addEventListener('pointerout', function (e) { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
  }

  function svgOpen(w, h, label) {
    return '<svg class="lab-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label || 'Biểu đồ') + '">';
  }

  // ---------- Cột 2 phía ----------
  function bars(el, o) {
    mount(el, function (w) {
      const h = o.h || 190, items = o.items || [];
      const fmt = o.fmt || String;
      const vals = items.map(function (x) { return x.v; }).filter(function (v) { return v != null; });
      let lo = Math.min.apply(null, vals.concat(0)), hi = Math.max.apply(null, vals.concat(0));
      if (o.min != null) lo = o.min;
      if (o.max != null) hi = o.max;
      if (hi === lo) hi = lo + 1;
      const showVal = o.values !== false && w / Math.max(1, items.length) >= (o.valueMin || 38);
      const hasSub = items.some(function (x) { return x.sub != null; });
      const padT = showVal ? 18 : 8, padB = (hasSub ? 34 : 20) + (showVal && lo < 0 ? 14 : 0), padR = 4;
      const padL = Math.max(44, 10 + 6.4 * Math.max.apply(null, ticks(lo, hi, 4).map(function (t) { return String(fmt(t)).length; })));
      const H = h - padT - padB;
      const y = function (v) { return padT + (hi - v) / (hi - lo) * H; };
      const bw = (w - padL - padR) / Math.max(1, items.length);
      const tw = Math.min(34, Math.max(2, bw * (items.length > 40 ? 0.85 : 0.66)));
      let s = svgOpen(w, h, o.label);
      ticks(lo, hi, 4).forEach(function (t) {
        s += '<line class="lab-grid' + (t === 0 ? ' zero' : '') + '" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + r1(y(t)) + '" y2="' + r1(y(t)) + '"/>' +
          '<text class="lab-axis" x="' + (padL - 6) + '" y="' + r1(y(t) + 3.5) + '" text-anchor="end">' + esc(fmt(t)) + '</text>';
      });
      const every = Math.max(1, Math.ceil((o.labelMin || 22) / bw));
      items.forEach(function (it, i) {
        const cx = padL + bw * (i + 0.5);
        if (it.v != null) {
          const y0 = y(Math.max(lo, 0)), y1 = y(it.v);
          const top = Math.min(y0, y1), hh = Math.max(1.5, Math.abs(y1 - y0));
          const r = Math.min(4, tw / 2, hh);
          const x0 = cx - tw / 2;
          const col = it.color || (it.v >= 0 ? 'var(--up)' : 'var(--down)');
          // Bo góc ở đầu cột, chân cột vuông ở mức 0.
          const d = it.v >= 0
            ? 'M' + r1(x0) + ' ' + r1(top + hh) + 'V' + r1(top + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'H' + r1(x0 + tw - r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + r1(top + hh) + 'Z'
            : 'M' + r1(x0) + ' ' + r1(top) + 'V' + r1(top + hh - r) + 'q0 ' + r + ' ' + r + ' ' + r + 'H' + r1(x0 + tw - r) + 'q' + r + ' 0 ' + r + ' ' + -r + 'V' + r1(top) + 'Z';
          s += '<path class="lab-bar' + (it.faded ? ' faded' : '') + '" d="' + d + '" fill="' + col + '"/>';
          if (showVal) s += '<text class="lab-val" x="' + r1(cx) + '" y="' + r1(it.v >= 0 ? top - 5 : top + hh + 12) + '" text-anchor="middle">' + esc((o.valFmt || fmt)(it.v)) + '</text>';
        }
        if (i % every === 0) s += '<text class="lab-axis' + (it.hl ? ' hl' : '') + '" x="' + r1(cx) + '" y="' + (h - (hasSub ? 18 : 5)) + '" text-anchor="middle">' + esc(it.label) + '</text>';
        if (it.sub != null && i % every === 0) s += '<text class="lab-sub" x="' + r1(cx) + '" y="' + (h - 4) + '" text-anchor="middle">' + esc(it.sub) + '</text>';
      });
      s += '<rect class="lab-focus" y="' + padT + '" height="' + H + '" width="' + r1(bw) + '" x="-999"/></svg>';
      el.innerHTML = s;
      const svg = el.firstChild, foc = svg.querySelector('.lab-focus');
      hover(svg, function (x, yy, e) {
        const i = Math.floor((x - padL) / bw);
        const it = items[i];
        if (!it || x < padL) { foc.setAttribute('x', -999); hideTip(); return; }
        foc.setAttribute('x', r1(padL + bw * i));
        tip(it.tip || '<b>' + esc(it.label) + '</b><span><i>Giá trị</i>' + esc(it.v == null ? '–' : fmt(it.v)) + '</span>', e.clientX, e.clientY);
      }, function () { foc.setAttribute('x', -999); hideTip(); });
    });
  }

  // ---------- Đường ----------
  function lines(el, o) {
    mount(el, function (w) {
      const h = o.h || 240, series = (o.series || []).filter(function (s) { return s && s.pts && s.pts.length; });
      const yFmt = o.yFmt || String, xFmt = o.xFmt || String;
      const padT = 10, padB = 22, padL = o.padL || 48;
      const endLabels = o.endLabels && w > 420;
      const padR = endLabels ? (o.padR || 64) : 8;
      const W = w - padL - padR, H = h - padT - padB;
      let x0 = Infinity, x1 = -Infinity, lo = Infinity, hi = -Infinity;
      series.forEach(function (s) {
        s.pts.forEach(function (p) {
          if (p[0] < x0) x0 = p[0];
          if (p[0] > x1) x1 = p[0];
          if (p[1] == null || !isFinite(p[1])) return;
          if (p[1] < lo) lo = p[1];
          if (p[1] > hi) hi = p[1];
        });
      });
      (o.bands || (o.band ? [o.band] : [])).forEach(function (b) { b.pts.forEach(function (p) { if (p[1] != null) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[2]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } }); });
      (o.hlines || []).forEach(function (l) { if (l.fit) { lo = Math.min(lo, l.y); hi = Math.max(hi, l.y); } });
      if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (o.min != null) lo = o.min;
      if (o.max != null) hi = o.max;
      if (!isFinite(lo)) { el.innerHTML = '<p class="state-msg is-empty">Chưa có số liệu.</p>'; return; }
      if (!o.log && o.min == null && o.max == null) { const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad; }
      const L = o.log && lo > 0;
      const f = L ? Math.log : function (v) { return v; };
      const X = function (v) { return padL + (x1 > x0 ? (v - x0) / (x1 - x0) : 0.5) * W; };
      const Y = function (v) { return padT + (f(hi) - f(v)) / (f(hi) - f(lo) || 1) * H; };
      let s = svgOpen(w, h, o.label);
      (L ? logTicks(lo, hi) : ticks(lo, hi, Math.max(3, Math.round(H / 46)))).forEach(function (t) {
        s += '<line class="lab-grid' + (t === 0 && !L ? ' zero' : '') + '" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/>' +
          '<text class="lab-axis" x="' + (padL - 6) + '" y="' + r1(Y(t) + 3.5) + '" text-anchor="end">' + esc(yFmt(t)) + '</text>';
      });
      const xt = o.xTicks ? o.xTicks(x0, x1, Math.max(2, Math.floor(W / 74))) : ticks(x0, x1, Math.max(2, Math.floor(W / 74))).map(function (v) { return { x: v, label: xFmt(v) }; });
      let lastX = -99;
      xt.forEach(function (t) {
        const px = X(t.x);
        if (px < padL - 1 || px > w - padR + 1 || px - lastX < 34) return;
        lastX = px;
        const anchor = px > w - 24 ? 'end' : px < padL + 12 ? 'start' : 'middle';
        s += '<text class="lab-axis" x="' + r1(px) + '" y="' + (h - 5) + '" text-anchor="' + anchor + '">' + esc(t.label) + '</text>';
      });
      (o.vlines || []).forEach(function (l) {
        s += '<line class="lab-vline" x1="' + r1(X(l.x)) + '" x2="' + r1(X(l.x)) + '" y1="' + padT + '" y2="' + (h - padB) + '"/>' +
          (l.label ? '<text class="lab-axis" x="' + r1(X(l.x) + 4) + '" y="' + (padT + 9) + '">' + esc(l.label) + '</text>' : '');
      });
      (o.bands || (o.band ? [o.band] : [])).forEach(function (b) {
        const p = b.pts.filter(function (q) { return q[1] != null; });
        if (p.length < 2) return;
        s += '<path class="lab-band" fill="' + b.color + '" style="opacity:' + (b.op || 0.16) + '" d="M' + p.map(function (q) { return r1(X(q[0])) + ' ' + r1(Y(q[2])); }).join('L') + 'L' +
          p.slice().reverse().map(function (q) { return r1(X(q[0])) + ' ' + r1(Y(q[1])); }).join('L') + 'Z"/>';
      });
      (o.hlines || []).forEach(function (l) {
        if (l.y < lo || l.y > hi) return;
        s += '<line class="lab-hline" style="stroke:' + (l.color || 'var(--text-dim)') + '" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + r1(Y(l.y)) + '" y2="' + r1(Y(l.y)) + '"/>' +
          (l.label ? '<text class="lab-axis" x="' + (w - padR - 4) + '" y="' + r1(Y(l.y) - 4) + '" text-anchor="end">' + esc(l.label) + '</text>' : '');
      });
      series.forEach(function (se) {
        let d = '', pen = false;
        se.pts.forEach(function (p) {
          if (p[1] == null || !isFinite(p[1])) { pen = false; return; }
          d += (pen ? 'L' : 'M') + r1(X(p[0])) + ' ' + r1(Y(p[1]));
          pen = true;
        });
        s += '<path class="lab-line' + (se.faded ? ' faded' : '') + '" d="' + d + '" style="stroke:' + se.color + ';stroke-width:' + (se.w || 2) + (se.dash ? ';stroke-dasharray:' + se.dash : '') + '"/>';
        if (se.dots) se.pts.forEach(function (p) { if (p[1] != null) s += '<circle class="lab-dot" cx="' + r1(X(p[0])) + '" cy="' + r1(Y(p[1])) + '" r="3.5" fill="' + se.color + '"/>'; });
      });
      if (endLabels) {
        const ends = series.filter(function (se) { return se.name && !se.noEnd; }).map(function (se) {
          let p = null;
          for (let i = se.pts.length - 1; i >= 0 && !p; i--) if (se.pts[i][1] != null) p = se.pts[i];
          return p && { y: Y(p[1]), x: X(p[0]), se: se };
        }).filter(Boolean).sort(function (a, b) { return a.y - b.y; });
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
        ends.forEach(function (e) {
          s += '<circle cx="' + (w - padR + 6) + '" cy="' + r1(e.y) + '" r="3" fill="' + e.se.color + '"/><text class="lab-end" x="' + (w - padR + 12) + '" y="' + r1(e.y + 3.5) + '">' + esc(e.se.name) + '</text>';
        });
      }
      s += '<line class="lab-cross" x1="-9" x2="-9" y1="' + padT + '" y2="' + (h - padB) + '"/><g class="lab-marks"></g></svg>';
      el.innerHTML = s;
      const svg = el.firstChild, cross = svg.querySelector('.lab-cross'), marks = svg.querySelector('.lab-marks');
      const xsSet = {};
      series.forEach(function (se) { if (!se.noTip) se.pts.forEach(function (p) { xsSet[p[0]] = 1; }); });
      const xs = Object.keys(xsSet).map(Number).sort(function (a, b) { return a - b; });
      const maps = series.map(function (se) { const m = new Map(); se.pts.forEach(function (p) { m.set(p[0], p); }); return m; });
      hover(svg, function (px, py, e) {
        const vx = x0 + (px - padL) / W * (x1 - x0);
        let lo2 = 0, hi2 = xs.length - 1;
        while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (xs[m] < vx) lo2 = m + 1; else hi2 = m; }
        if (lo2 > 0 && Math.abs(xs[lo2 - 1] - vx) < Math.abs(xs[lo2] - vx)) lo2--;
        const xv = xs[lo2];
        if (xv == null) return;
        cross.setAttribute('x1', r1(X(xv))); cross.setAttribute('x2', r1(X(xv)));
        let mk = '', rows = '';
        series.forEach(function (se, i) {
          if (se.noTip) return;
          const p = maps[i].get(xv);
          if (!p || p[1] == null) return;
          mk += '<circle class="lab-dot" cx="' + r1(X(xv)) + '" cy="' + r1(Y(p[1])) + '" r="4" fill="' + se.color + '"/>';
          rows += '<span><i><u style="background:' + se.color + '"></u>' + esc(se.name || '') + '</i>' + esc((se.fmt || o.tipFmt || yFmt)(p[1])) + '</span>';
        });
        marks.innerHTML = mk;
        tip('<b>' + esc((o.tipX || xFmt)(xv)) + '</b>' + rows + (o.tipMore ? o.tipMore(xv) : ''), e.clientX, e.clientY);
      }, function () { cross.setAttribute('x1', -9); cross.setAttribute('x2', -9); marks.innerHTML = ''; hideTip(); });
    });
  }

  // ---------- Phân tán ----------
  function scatter(el, o) {
    mount(el, function (w) {
      const h = o.h || 320, xFmt = o.xFmt || String, yFmt = o.yFmt || String;
      const padT = 12, padB = o.xLabel ? 38 : 22, padL = 52, padR = 12;
      const W = w - padL - padR, H = h - padT - padB;
      const all = [].concat(o.cloud ? o.cloud.pts : [], (o.points || []).map(function (p) { return [p.x, p.y]; }));
      (o.lines || []).forEach(function (l) { if (!l.noFit) l.pts.forEach(function (p) { all.push(p); }); });
      if (!all.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có số liệu.</p>'; return; }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      all.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
      const px = (x1 - x0) * 0.07 || 1, py = (y1 - y0) * 0.09 || 1;
      x0 -= px; x1 += px; y0 -= py; y1 += py;
      if (o.x0 != null) x0 = o.x0;
      const X = function (v) { return padL + (v - x0) / (x1 - x0) * W; };
      const Y = function (v) { return padT + (y1 - v) / (y1 - y0) * H; };
      const clip = 'lc' + Math.random().toString(36).slice(2, 8);
      let s = svgOpen(w, h, o.label) + '<clipPath id="' + clip + '"><rect x="' + padL + '" y="' + padT + '" width="' + W + '" height="' + H + '"/></clipPath>';
      ticks(y0, y1, Math.max(3, Math.round(H / 48))).forEach(function (t) {
        s += '<line class="lab-grid' + (t === 0 ? ' zero' : '') + '" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/><text class="lab-axis" x="' + (padL - 6) + '" y="' + r1(Y(t) + 3.5) + '" text-anchor="end">' + esc(yFmt(t)) + '</text>';
      });
      ticks(x0, x1, Math.max(3, Math.floor(W / 80))).forEach(function (t) {
        s += '<line class="lab-grid' + (t === 0 ? ' zero' : '') + '" y1="' + padT + '" y2="' + (h - padB) + '" x1="' + r1(X(t)) + '" x2="' + r1(X(t)) + '"/><text class="lab-axis" x="' + r1(X(t)) + '" y="' + (h - padB + 14) + '" text-anchor="middle">' + esc(xFmt(t)) + '</text>';
      });
      if (o.xLabel) s += '<text class="lab-axis" x="' + r1(padL + W / 2) + '" y="' + (h - 5) + '" text-anchor="middle">' + esc(o.xLabel) + '</text>';
      if (o.yLabel) s += '<text class="lab-axis" x="' + (padL + 4) + '" y="' + (padT + 4) + '">' + esc(o.yLabel) + '</text>';
      s += '<g clip-path="url(#' + clip + ')">';
      if (o.cloud) s += '<path class="lab-cloud" style="stroke:' + o.cloud.color + ';opacity:' + (o.cloud.op || 0.35) + ';stroke-width:' + (o.cloud.size || 3) + '" d="' + o.cloud.pts.map(function (p) { return 'M' + r1(X(p[0])) + ' ' + r1(Y(p[1])) + 'h0'; }).join('') + '"/>';
      (o.lines || []).forEach(function (l) {
        s += '<path class="lab-line" style="stroke:' + l.color + ';stroke-width:' + (l.w || 2) + (l.dash ? ';stroke-dasharray:' + l.dash : '') + '" d="M' + l.pts.map(function (p) { return r1(X(p[0])) + ' ' + r1(Y(p[1])); }).join('L') + '"/>';
      });
      s += '</g>';
      const boxes = [];
      (o.points || []).forEach(function (p) {
        const cx = X(p.x), cy = Y(p.y), r = p.r || 5;
        s += p.star ? '<path class="lab-star" fill="' + p.color + '" d="' + star(cx, cy, r + 3) + '"/>' : '<circle class="lab-dot" cx="' + r1(cx) + '" cy="' + r1(cy) + '" r="' + r + '" fill="' + p.color + '"/>';
        if (!p.label) return;
        // Nhãn: thử phải, trái, trên, dưới; chỗ nào không đè nhãn khác thì đặt.
        const tw = p.label.length * 6.3 + 4;
        const tries = [[cx + r + 4, cy + 4, 'start'], [cx - r - 4, cy + 4, 'end'], [cx, cy - r - 5, 'middle'], [cx, cy + r + 12, 'middle']];
        for (let k = 0; k < tries.length; k++) {
          const t = tries[k];
          const bx = t[2] === 'start' ? t[0] : t[2] === 'end' ? t[0] - tw : t[0] - tw / 2;
          const b = [bx, t[1] - 10, bx + tw, t[1] + 2];
          if (b[0] < padL - 2 || b[2] > w || b[1] < 0) continue;
          if (boxes.some(function (q) { return b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]; })) continue;
          boxes.push(b);
          s += '<text class="lab-ptlabel" x="' + r1(t[0]) + '" y="' + r1(t[1]) + '" text-anchor="' + t[2] + '">' + esc(p.label) + '</text>';
          break;
        }
      });
      s += '<circle class="lab-ring" r="9" cx="-99" cy="-99"/></svg>';
      el.innerHTML = s;
      const svg = el.firstChild, ring = svg.querySelector('.lab-ring');
      const cand = (o.points || []).filter(function (p) { return p.tip; });
      const cloudTip = o.cloud && o.cloud.tip ? o.cloud.pts : [];
      let hit = null;
      hover(svg, function (px2, py2, e) {
        let best = null, bd = 26 * 26;
        cand.forEach(function (p) { const d = Math.pow(X(p.x) - px2, 2) + Math.pow(Y(p.y) - py2, 2); if (d < bd) { bd = d; best = { x: p.x, y: p.y, tip: p.tip, p: p }; } });
        if (!best) {
          bd = 14 * 14;
          cloudTip.forEach(function (p, i) { const d = Math.pow(X(p[0]) - px2, 2) + Math.pow(Y(p[1]) - py2, 2); if (d < bd) { bd = d; best = { x: p[0], y: p[1], tip: null, i: i }; } });
          if (best) best.tip = o.cloud.tip(best.i);
        }
        hit = best;
        if (!best) { ring.setAttribute('cx', -99); hideTip(); return; }
        ring.setAttribute('cx', r1(X(best.x))); ring.setAttribute('cy', r1(Y(best.y)));
        tip(best.tip, e.clientX, e.clientY);
      }, function () { ring.setAttribute('cx', -99); hideTip(); });
      if (o.onPick) svg.addEventListener('click', function () { if (hit && hit.p) o.onPick(hit.p); });
    });
  }
  function star(cx, cy, r) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.46 : r;
      d += (i ? 'L' : 'M') + r1(cx + q * Math.cos(a)) + ' ' + r1(cy + q * Math.sin(a));
    }
    return d + 'Z';
  }

  // ---------- Phân bố ----------
  function hist(el, o) {
    mount(el, function (w) {
      const h = o.h || 200, bins = o.bins || [], fmt = o.fmt || String;
      if (!bins.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có số liệu.</p>'; return; }
      const padT = 20, padB = 20, padL = 8, padR = 8, W = w - padL - padR, H = h - padT - padB;
      const x0 = bins[0].x0, x1 = bins[bins.length - 1].x1, top = Math.max.apply(null, bins.map(function (b) { return b.n; })) || 1;
      const X = function (v) { return padL + (v - x0) / (x1 - x0) * W; };
      let s = svgOpen(w, h, o.label);
      bins.forEach(function (b) {
        const bx = X(b.x0) + 1, bw = Math.max(1, X(b.x1) - X(b.x0) - 2), bh = b.n / top * H;
        const c = o.color ? o.color(b) : (b.x0 + b.x1) / 2 >= 0 ? 'var(--up)' : 'var(--down)';
        s += '<rect class="lab-bar" x="' + r1(bx) + '" y="' + r1(padT + H - bh) + '" width="' + r1(bw) + '" height="' + r1(bh) + '" rx="' + Math.min(2, bw / 2) + '" fill="' + c + '"/>';
      });
      ticks(x0, x1, Math.max(3, Math.floor(W / 80))).forEach(function (t) { s += '<text class="lab-axis" x="' + r1(X(t)) + '" y="' + (h - 5) + '" text-anchor="' + (X(t) > w - 22 ? 'end' : X(t) < 22 ? 'start' : 'middle') + '">' + esc(fmt(t)) + '</text>'; });
      s += '<line class="lab-grid zero" x1="' + padL + '" x2="' + (w - padR) + '" y1="' + (padT + H) + '" y2="' + (padT + H) + '"/>';
      (o.marks || []).forEach(function (m) {
        if (m.x < x0 || m.x > x1) return;
        const mx = X(m.x);
        s += '<line class="lab-hline" style="stroke:' + (m.color || 'var(--text)') + '" x1="' + r1(mx) + '" x2="' + r1(mx) + '" y1="' + (padT - 6) + '" y2="' + (padT + H) + '"/><text class="lab-val" x="' + r1(mx) + '" y="' + (padT - 9) + '" text-anchor="' + (mx > w - 60 ? 'end' : mx < 60 ? 'start' : 'middle') + '">' + esc(m.label) + '</text>';
      });
      el.innerHTML = s + '</svg>';
      const total = bins.reduce(function (a, b) { return a + b.n; }, 0);
      hover(el.firstChild, function (x, y, e) {
        const v = x0 + (x - padL) / W * (x1 - x0);
        const b = bins.filter(function (q) { return v >= q.x0 && v < q.x1; })[0];
        if (!b) { hideTip(); return; }
        tip('<b>' + esc(fmt(b.x0) + ' … ' + fmt(b.x1)) + '</b><span><i>' + esc(o.unit || 'Số lần') + '</i>' + b.n.toLocaleString('vi-VN') + ' (' + (b.n / total * 100).toFixed(1).replace('.', ',') + '%)</span>', e.clientX, e.clientY);
      }, hideTip);
    });
  }
  // Chia nhóm đều (hàm thuần): giá trị → bins; đuôi ngoài 0,5% – 99,5% gộp vào nhóm biên.
  function binOf(values, n) {
    const v = values.filter(isFinite).slice().sort(function (a, b) { return a - b; });
    if (!v.length) return [];
    let lo = v[Math.floor(v.length * 0.005)], hi = v[Math.min(v.length - 1, Math.ceil(v.length * 0.995))];
    if (!(hi > lo)) { lo -= 0.5; hi += 0.5; }
    const st = ticks(lo, hi, n || 30);
    const step = st.length > 1 ? st[1] - st[0] : (hi - lo) / 10;
    lo = Math.floor(lo / step + 1e-9) * step;
    const k = Math.max(1, Math.ceil((hi - lo) / step - 1e-9));
    const out = [];
    for (let i = 0; i < k; i++) out.push({ x0: lo + i * step, x1: lo + (i + 1) * step, n: 0 });
    v.forEach(function (x) { out[Math.max(0, Math.min(k - 1, Math.floor((x - lo) / step + 1e-9)))].n++; });
    return out;
  }

  // ---------- Bảng nhiệt (HTML) ----------
  // Màu ô: đậm dần theo |v| / max, tăng = --up, giảm = --down (hoặc cặp màu o.pos, o.neg).
  function cellStyle(v, max, pos, neg) {
    if (v == null || !isFinite(v)) return '';
    const a = Math.min(1, Math.abs(v) / (max || 1));
    const pct = v === 0 ? 0 : Math.round(8 + a * 46);
    return 'background:color-mix(in srgb,' + (v >= 0 ? pos || 'var(--up)' : neg || 'var(--down)') + ' ' + pct + '%,var(--lab-cell))';
  }
  function heat(o) {
    let s = '<div class="lab-heat-wrap"><table class="lab-heat"><thead><tr><th scope="col">' + esc(o.corner || '') + '</th>' +
      o.head.map(function (x) { return '<th scope="col"' + (x && x.hl ? ' class="hl"' : '') + '>' + esc(x && x.label != null ? x.label : x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    o.rows.forEach(function (r) {
      s += '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '><th scope="row">' + (r.html || esc(r.label)) + '</th>' + r.cells.map(function (c) {
        if (!c || c.v == null) return '<td class="na">' + (c && c.text ? esc(c.text) : '') + '</td>';
        return '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + ' style="' + cellStyle(c.v, r.max || o.max, o.pos, o.neg) + '"' + (c.tip ? ' data-tip="' + esc(c.tip) + '"' : '') + (c.attr || '') + '>' + esc(c.text) + '</td>';
      }).join('') + '</tr>';
    });
    return s + '</tbody></table></div>';
  }

  // Thanh ngang (HTML): [{ label, v (0…max), text, color, tip }]
  function hbars(items, o) {
    o = o || {};
    const max = o.max || Math.max.apply(null, items.map(function (x) { return Math.abs(x.v) || 0; }).concat(1e-9));
    return '<div class="lab-hbars">' + items.map(function (x) {
      return '<div class="lab-hb"' + (x.tip ? ' data-tip="' + esc(x.tip) + '"' : '') + '><span class="lab-hb-l">' + esc(x.label) + '</span><span class="lab-hb-t"><i style="width:' +
        Math.max(0.5, Math.min(100, Math.abs(x.v) / max * 100)).toFixed(1) + '%;background:' + (x.color || 'var(--accent)') + '"></i></span><b>' + esc(x.text) + '</b></div>';
    }).join('') + '</div>';
  }

  // Mốc trục thời gian theo ngày (số ngày từ 1970): năm hoặc tháng tùy độ dài.
  function dayTicks(x0, x1, n) {
    const out = [];
    const a = new Date(x0 * 86400000), b = new Date(x1 * 86400000);
    const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    const steps = [1, 2, 3, 6, 12, 24, 36, 60, 120];
    const step = steps.filter(function (s) { return months / s <= n; })[0] || 240;
    let y = a.getUTCFullYear(), m = 0;
    for (let guard = 0; guard < 2000; guard++) {
      const d = Date.UTC(y, m, 1) / 86400000;
      if (d > x1) break;
      if (d >= x0) out.push({ x: d, label: step >= 12 ? String(y) : (m + 1) + '/' + String(y).slice(2) });
      m += step;
      y += Math.floor(m / 12); m %= 12;
    }
    return out;
  }

  // Bảng màu phân loại đã kiểm chứng (mù màu, tương phản) — thứ tự cố định, khai báo ở css/lab.css.
  const COLORS = ['var(--lab-c1)', 'var(--lab-c2)', 'var(--lab-c3)', 'var(--lab-c4)', 'var(--lab-c5)', 'var(--lab-c6)', 'var(--lab-c7)', 'var(--lab-c8)'];

  VST.labChart = {
    ticks: ticks, logTicks: logTicks, binOf: binOf, dayTicks: dayTicks, cellStyle: cellStyle, COLORS: COLORS, esc: esc,
    tip: tip, hideTip: hideTip, mount: mount, bars: bars, lines: lines, scatter: scatter, hist: hist, heat: heat, hbars: hbars,
  };
})(typeof window !== 'undefined' ? window : globalThis);
