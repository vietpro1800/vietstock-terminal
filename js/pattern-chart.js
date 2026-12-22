// Biểu đồ nến SVG nhỏ có đánh dấu mẫu hình (VST.patternChart.svg), hàm thuần trả chuỗi SVG; dùng ở trang Quét mẫu hình.
// bars: cột số { t, o, h, l, c, v } (VST.patterns.columns); hit: kết quả VST.patterns.pack; o: { w, h, mini, dec, levels }.
// Màu lấy từ lớp CSS ptc-* (css/patterns.css) nên tự đổi theo giao diện sáng / tối.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const r1 = (v) => Math.round(v * 10) / 10;

  function indexOf(t, time) {
    let a = 0, b = t.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (t[m] < time) a = m + 1; else b = m; }
    return a;
  }

  function niceStep(range, n) {
    const raw = range / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }

  // Khoảng nến cần vẽ: đủ thấy cả mẫu hình cộng một đoạn trước đó.
  function range(d, hit, mini) {
    const n = d.t.length, g = (hit && hit.geo) || {};
    const ts = [];
    if (hit) ts.push(hit.t);
    (g.path || []).forEach((q) => ts.push(q[0]));
    (g.lines || []).forEach((q) => ts.push(q[0]));
    if (g.div) ts.push(g.div[0]);
    if (g.from && !g.zone) ts.push(g.from);
    const first = ts.length ? indexOf(d.t, Math.min.apply(null, ts)) : n - 1;
    const want = Math.max(n - first + Math.max(8, Math.round((n - first) * 0.25)), mini ? 45 : 80);
    return Math.max(0, n - Math.min(want, 260));
  }

  function ma(c, p, i) {
    if (i < p - 1) return null;
    let s = 0;
    for (let k = i - p + 1; k <= i; k++) s += c[k];
    return s / p;
  }

  function svg(d, hit, o) {
    o = o || {};
    const W = Math.max(120, o.w || 300), H = Math.max(80, o.h || 160), mini = !!o.mini, dec = o.dec == null ? 2 : o.dec;
    const n = d.t.length;
    if (n < 2) return '';
    const g = (hit && hit.geo) || {}, dir = hit ? hit.dir : 1, from = range(d, hit, mini), cnt = n - from;
    const padR = mini ? 6 : 54, padT = mini ? 10 : 18, padB = mini ? 4 : 18;
    let hasVol = false;
    for (let i = from; i < n && !hasVol; i++) if (d.v[i] > 0) hasVol = true;
    const volH = hasVol ? Math.round((H - padT - padB) * 0.16) : 0, ph = H - padT - padB - volH - (volH ? 6 : 0);
    const free = mini ? 2 : 6; // vài nến trống bên phải
    const bw = (W - 6 - padR) / (cnt + free);
    const X = (i) => 6 + (i - from + 0.5) * bw;
    let lo = Infinity, hi = -Infinity, vm = 0;
    for (let i = from; i < n; i++) { if (d.l[i] < lo) lo = d.l[i]; if (d.h[i] > hi) hi = d.h[i]; if (d.v[i] > vm) vm = d.v[i]; }
    const span0 = hi - lo || hi || 1;
    if (hit && o.levels) [hit.stop, hit.target].forEach((v) => { if (v > lo - 0.45 * span0 && v < hi + 0.45 * span0) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
    if (g.level != null) { lo = Math.min(lo, g.level); hi = Math.max(hi, g.level); }
    const pad = (hi - lo || hi * 0.01 || 1) * 0.06;
    lo -= pad; hi += pad;
    const Y = (v) => padT + ((hi - v) / (hi - lo)) * ph;
    const TX = (t) => X(indexOf(d.t, t));
    const fmt = (v) => v.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const s = [];
    const right = W - padR;

    const tagY = hit && o.levels && !mini ? [hit.target, hit.stop, g.level].filter((v) => v != null && v > lo && v < hi).map(Y) : [];
    if (!mini) {
      const st = niceStep(hi - lo, 4);
      for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) {
        const y = r1(Y(v));
        s.push('<line class="ptc-grid" x1="0" x2="' + right + '" y1="' + y + '" y2="' + y + '"/>');
        if (!tagY.some((q) => Math.abs(q - y) < 13)) s.push('<text class="ptc-ax" x="' + (right + 6) + '" y="' + (y + 3.5) + '">' + fmt(v) + '</text>');
      }
      let lastM = -1, lastX = -60;
      for (let i = from; i < n; i++) {
        const dt = new Date((d.t[i] + 25200) * 1000), m = dt.getUTCMonth();
        if (m !== lastM) {
          const x = X(i);
          if (lastM >= 0 && x - lastX > 42 && x < right - 20) { s.push('<text class="ptc-ax" text-anchor="middle" x="' + r1(x) + '" y="' + (H - 4) + '">T' + (m + 1) + (m === 0 ? '/' + String(dt.getUTCFullYear()).slice(2) : '') + '</text>'); lastX = x; }
          lastM = m;
        }
      }
    }

    // Dải nền: phiên báo (hoặc vùng 15 phiên của mẫu dòng tiền).
    if (hit && !hit.forming) {
      const i1 = indexOf(d.t, hit.t), i0 = g.zone && g.from ? indexOf(d.t, g.from) : i1 - ((g.span || 1) - 1);
      s.push('<rect class="ptc-band ' + (dir > 0 ? 'up' : 'down') + '" x="' + r1(X(Math.max(from, i0)) - bw / 2) + '" y="' + padT + '" width="' + r1((i1 - Math.max(from, i0) + 1) * bw) + '" height="' + (H - padT - padB) + '"/>');
    }

    // Vùng tô mẫu hai cạnh.
    if (g.lines && g.lines.length === 2 && !g.curve) {
      const a = g.lines[0], b = g.lines[1];
      s.push('<polygon class="ptc-fill ' + (dir > 0 ? 'up' : 'down') + '" points="' + [[a[0], a[1]], [a[2], a[3]], [b[2], b[3]], [b[0], b[1]]].map((q) => r1(TX(q[0])) + ',' + r1(Y(q[1]))).join(' ') + '"/>');
    }

    // Khối lượng.
    const up = [], dn = [], ref = [], vu = [], vd = [];
    const cw = Math.max(1, Math.min(9, bw * 0.68));
    const sig = hit ? indexOf(d.t, hit.t) : -1;
    for (let i = from; i < n; i++) {
      const x = X(i), k = d.c[i] > d.o[i] ? 1 : d.c[i] < d.o[i] ? -1 : i > 0 && d.c[i] < d.c[i - 1] ? -1 : i > 0 && d.c[i] > d.c[i - 1] ? 1 : 0;
      const y1 = Y(Math.max(d.o[i], d.c[i])), y2 = Y(Math.min(d.o[i], d.c[i]));
      const path = 'M' + r1(x) + ' ' + r1(Y(d.h[i])) + 'V' + r1(Y(d.l[i])) + 'M' + r1(x - cw / 2) + ' ' + r1(y1) + 'h' + r1(cw) + 'v' + Math.max(0.8, r1(y2 - y1)) + 'h-' + r1(cw) + 'z';
      (k > 0 ? up : k < 0 ? dn : ref).push(path);
      if (volH && vm > 0) {
        const vh = (d.v[i] / vm) * volH, vp = 'M' + r1(x - cw / 2) + ' ' + r1(H - padB) + 'v-' + r1(vh) + 'h' + r1(cw) + 'v' + r1(vh) + 'z';
        if (i === sig && g.bar) s.push('<path class="ptc-vsig" d="' + vp + '"/>');
        else (k < 0 ? vd : vu).push(vp);
      }
    }
    if (vu.length) s.push('<path class="ptc-v up" d="' + vu.join('') + '"/>');
    if (vd.length) s.push('<path class="ptc-v down" d="' + vd.join('') + '"/>');

    // Đường trung bình: đường của mẫu giao cắt, hoặc MA20 + MA50 mờ ở bản lớn.
    const mas = g.ma || (mini ? [] : [20, 50]);
    mas.forEach((p, k) => {
      const pts = [];
      for (let i = from; i < n; i++) { const v = ma(d.c, p, i); if (v != null && v >= lo && v <= hi) pts.push((pts.length ? 'L' : 'M') + r1(X(i)) + ' ' + r1(Y(v))); }
      if (pts.length > 1) s.push('<path class="ptc-ma m' + k + (g.ma ? ' on' : '') + '" d="' + pts.join('') + '"/>');
    });

    if (up.length) s.push('<path class="ptc-c up" d="' + up.join('') + '"/>');
    if (dn.length) s.push('<path class="ptc-c down" d="' + dn.join('') + '"/>');
    if (ref.length) s.push('<path class="ptc-c ref" d="' + ref.join('') + '"/>');

    // Hình vẽ của mẫu.
    const tone = dir > 0 ? 'up' : 'down';
    (g.lines || []).forEach((q) => s.push('<line class="ptc-ln ' + tone + '" x1="' + r1(TX(q[0])) + '" y1="' + r1(Y(q[1])) + '" x2="' + r1(TX(q[2])) + '" y2="' + r1(Y(q[3])) + '"/>'));
    if (g.path && g.path.length > 1) {
      const P = g.path.map((q) => [TX(q[0]), Y(q[1])]);
      let dd = 'M' + r1(P[0][0]) + ' ' + r1(P[0][1]);
      if (g.curve && P.length >= 3) {
        const [a, b, c] = P; // cốc: hai nửa cung bậc ba qua đáy
        const cv = (u, v) => 'C' + u.map((q) => r1(q[0]) + ' ' + r1(q[1])).join(' ') + ' ' + r1(v[0]) + ' ' + r1(v[1]);
        dd += cv([[a[0] + (b[0] - a[0]) * 0.18, a[1] + (b[1] - a[1]) * 0.8], [a[0] + (b[0] - a[0]) * 0.55, b[1]]], b);
        dd += cv([[c[0] - (c[0] - b[0]) * 0.55, b[1]], [c[0] - (c[0] - b[0]) * 0.18, c[1] + (b[1] - c[1]) * 0.8]], c);
        if (P[3]) dd += 'L' + r1(P[3][0]) + ' ' + r1(P[3][1]);
      } else for (let k = 1; k < P.length; k++) dd += 'L' + r1(P[k][0]) + ' ' + r1(P[k][1]);
      s.push('<path class="ptc-path ' + tone + '" d="' + dd + '"/>');
      if (!mini) g.path.forEach((q, k) => {
        s.push('<circle class="ptc-dot ' + tone + '" cx="' + r1(P[k][0]) + '" cy="' + r1(P[k][1]) + '" r="2.5"/>');
        if (!q[2]) return;
        const prev = P[k - 1], next = P[k + 1], low = (!prev || P[k][1] >= prev[1]) && (!next || P[k][1] >= next[1]);
        s.push('<text class="ptc-tx" text-anchor="middle" x="' + r1(Math.max(30, Math.min(right - 24, P[k][0]))) + '" y="' + r1(P[k][1] + (low ? 14 : -7)) + '">' + esc(q[2]) + '</text>');
      });
    }
    if (g.div) {
      s.push('<line class="ptc-div ' + tone + '" x1="' + r1(TX(g.div[0])) + '" y1="' + r1(Y(g.div[1])) + '" x2="' + r1(TX(g.div[2])) + '" y2="' + r1(Y(g.div[3])) + '"/>');
    }
    if (g.level != null) {
      const ft = g.from || (g.path && g.path[0] && g.path[0][0]) || (g.lines && g.lines[0] && g.lines[0][0]);
      const y = r1(Y(g.level)), x0 = g.lines && hit ? r1(X(Math.max(from, sig))) : ft ? r1(TX(ft)) : 6;
      if (y > padT - 2 && y < padT + ph + 2) s.push('<line class="ptc-lv" x1="' + x0 + '" x2="' + right + '" y1="' + y + '" y2="' + y + '"/>');
    }
    if (hit && o.levels && !mini) {
      const tags = [['target', hit.target, 'Mục tiêu'], ['stop', hit.stop, 'Cắt lỗ']];
      if (g.level != null) tags.push(['lv', g.level, hit.forming ? 'Chờ vượt' : 'Phá vỡ']);
      const ys = [];
      tags.forEach((q) => {
        if (!(q[1] > lo && q[1] < hi)) return;
        const y = Y(q[1]);
        if (q[0] !== 'lv') s.push('<line class="ptc-lvl ' + q[0] + '" x1="' + r1(X(Math.max(from, sig))) + '" x2="' + right + '" y1="' + r1(y) + '" y2="' + r1(y) + '"/>');
        let ty = y;
        ys.forEach((v) => { if (Math.abs(v - ty) < 15) ty = v + (ty >= v ? 15 : -15); });
        ys.push(ty);
        s.push('<g class="ptc-tag ' + q[0] + '"><rect x="' + (right + 1) + '" y="' + r1(ty - 7.5) + '" width="' + (padR - 2) + '" height="15" rx="3"/><text x="' + (right + 5) + '" y="' + r1(ty + 3.8) + '">' + fmt(q[1]) + '</text><title>' + q[2] + '</title></g>');
      });
    }
    if (g.mark) {
      const i = indexOf(d.t, g.mark[0]), x = X(i), b = g.mark[2] === 'b', y = Y(b ? d.l[i] : d.h[i]) + (b ? 5 : -5), k = b ? 1 : -1, z = mini ? 4 : 5.5;
      s.push('<path class="ptc-mk ' + tone + '" d="M' + r1(x) + ' ' + r1(y) + 'l' + z + ' ' + k * z * 1.5 + 'h-' + 2 * z + 'z"/>');
    }
    const title = hit && VST.patterns ? VST.patterns.get(hit.id).label : 'Biểu đồ giá';
    return '<svg class="ptc" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title) + '">' + s.join('') + '</svg>';
  }

  VST.patternChart = { svg: svg, range: range, indexOf: indexOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.patternChart;
})(typeof window !== 'undefined' ? window : globalThis);
