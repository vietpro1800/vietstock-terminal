// Công cụ vẽ bổ sung cho Đồ thị kỹ thuật (KLineChart v10, Apache-2.0): hình chữ nhật, tròn, tam giác, mũi tên, chữ,
// đường chữ thập, đường thông tin, thước đo, vị thế mua/bán (lời/lỗ), Fibonacci thoái lui / mở rộng / vùng thời gian,
// chĩa ba Andrews, kênh hồi quy. Phần tính toán (VST.chartDraw.calc) là hàm thuần để kiểm thử bằng Node;
// phần đăng ký overlay chỉ chạy khi thư viện biểu đồ đã nạp. Kéo thả cả hình hoặc từng điểm do thư viện xử lý.
window.VST = window.VST || {};

VST.chartDraw = (function () {
  const KC = typeof window !== 'undefined' ? window.klinecharts : null;

  // Mức Fibonacci mặc định (thoái lui: 1 tại điểm đầu, 0 tại điểm cuối; mở rộng: tính từ điểm thứ ba).
  const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];
  const FIB_EXT_LEVELS = [0, 0.382, 0.5, 0.618, 1, 1.272, 1.618, 2, 2.618];
  const FIB_TIME = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
  const FIB_COLORS = ['#787b86', '#e53935', '#fb8c00', '#43a047', '#00897b', '#039be5', '#787b86', '#3949ab', '#8e24aa'];

  // ---------- Hàm thuần ----------

  const calc = {
    fibRetrace: (start, end, level) => end + (start - end) * level,
    fibExtension: (p1, p2, p3, level) => p3 + (p2 - p1) * level,
    // Thay đổi giữa 2 điểm: chênh lệch giá, %, số nến, số ngày.
    measure: function (a, b, barsBetween, msBetween) {
      const diff = b - a;
      return { diff: diff, pct: a ? (diff / a) * 100 : 0, bars: barsBetween, days: msBetween / 86400000 };
    },
    // Vị thế: side 'long' (mua) / 'short' (bán). Trả % tới mục tiêu, % tới cắt lỗ (số âm = lỗ) và tỷ lệ lời/lỗ.
    position: function (side, entry, target, stop) {
      const k = side === 'short' ? -1 : 1;
      const gain = entry ? (k * (target - entry) / entry) * 100 : 0;
      const loss = entry ? (k * (stop - entry) / entry) * 100 : 0;
      return { targetPct: gain, stopPct: loss, rr: loss < 0 ? gain / -loss : null };
    },
    // Hồi quy tuyến tính y = a + b·x (x = 0..n−1) và độ lệch chuẩn phần dư.
    regression: function (values) {
      const n = values.length;
      if (n < 2) return null;
      let sx = 0, sy = 0, sxy = 0, sxx = 0;
      for (let i = 0; i < n; i++) { sx += i; sy += values[i]; sxy += i * values[i]; sxx += i * i; }
      const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
      const a = (sy - b * sx) / n;
      let ss = 0;
      for (let i = 0; i < n; i++) { const e = values[i] - (a + b * i); ss += e * e; }
      return { a: a, b: b, sd: Math.sqrt(ss / n) };
    },
    // Vị trí nến có thời điểm gần nhất (danh sách tăng dần theo timestamp).
    indexOf: function (list, ts) {
      let lo = 0, hi = list.length - 1;
      if (hi < 0 || ts == null) return -1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid].timestamp < ts) lo = mid + 1; else hi = mid;
      }
      if (lo > 0 && Math.abs(list[lo - 1].timestamp - ts) < Math.abs(list[lo].timestamp - ts)) lo--;
      return lo;
    },
  };

  const defaults = { color: '#2962ff', up: '#089981', down: '#f23645', text: '#d1d4dc' };

  if (!KC) return { calc: calc, defaults: defaults, FIB_LEVELS: FIB_LEVELS, FIB_EXT_LEVELS: FIB_EXT_LEVELS, FIB_TIME: FIB_TIME, names: [] };

  // ---------- Vẽ ----------

  const HEX = /^#[0-9a-f]{6}$/i;
  const tint = (c, a) => (HEX.test(c) ? c + a : c);
  const lineStyle = (o) => (o.styles && o.styles.line) || {};
  const colorOf = (o) => lineStyle(o).color || defaults.color;
  const sizeOf = (o) => lineStyle(o).size || 1;
  const dashOf = (o) => (lineStyle(o).style === 'dashed' ? 'dashed' : 'solid');

  function precisionOf(chart, overlay, yAxis) {
    if (!yAxis || yAxis.isInCandle()) { const s = chart.getSymbol(); return s && s.pricePrecision != null ? s.pricePrecision : 2; }
    return chart.getIndicators({ paneId: overlay.paneId }).reduce((p, i) => Math.max(p, i.precision || 0), 0);
  }

  const vi = (v, d) => Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const signed = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + vi(Math.abs(v), d);

  function text(x, y, str, color, o) {
    o = o || {};
    return {
      type: 'text', ignoreEvent: o.event ? false : true,
      attrs: { x: x, y: y, text: str, align: o.align || 'left', baseline: o.baseline || 'bottom' },
      styles: {
        style: 'fill', color: o.fg || color, size: o.size || 11, weight: o.weight || 'normal',
        backgroundColor: o.bg || 'transparent', borderColor: o.bg || 'transparent', borderSize: 0, borderRadius: 2,
        paddingLeft: o.pad != null ? o.pad : 2, paddingRight: o.pad != null ? o.pad : 2, paddingTop: 2, paddingBottom: 2,
      },
    };
  }

  const seg = (a, b) => ({ coordinates: [a, b] });
  const lineFig = (attrs, o, extra) => ({ type: 'line', attrs: attrs, styles: Object.assign({ color: colorOf(o), size: sizeOf(o), style: dashOf(o), dashedValue: [4, 4] }, extra || {}) });

  // Điểm kéo dài từ a qua b tới mép phải (hoặc trái) vùng vẽ.
  function extendTo(a, b, width) {
    const dx = b.x - a.x;
    if (Math.abs(dx) < 1e-6) return { x: b.x, y: b.y };
    const tx = dx > 0 ? width : 0;
    return { x: tx, y: a.y + ((b.y - a.y) * (tx - a.x)) / dx };
  }

  function barsBetween(chart, p0, p1) {
    const list = chart.getDataList();
    const i0 = p0.dataIndex != null ? p0.dataIndex : calc.indexOf(list, p0.timestamp);
    const i1 = p1.dataIndex != null ? p1.dataIndex : calc.indexOf(list, p1.timestamp);
    return i1 - i0;
  }

  const OVERLAYS = [
    {
      name: 'vstRect', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates;
        if (c.length < 2) return [];
        const o = p.overlay, col = colorOf(o);
        return [{
          type: 'rect',
          attrs: { x: Math.min(c[0].x, c[1].x), y: Math.min(c[0].y, c[1].y), width: Math.abs(c[1].x - c[0].x), height: Math.abs(c[1].y - c[0].y) },
          styles: { style: 'stroke_fill', color: tint(col, '22'), borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] },
        }];
      },
    },
    {
      name: 'vstCircle', totalStep: 3, needDefaultPointFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates;
        if (c.length < 2) return [];
        const o = p.overlay, col = colorOf(o);
        return [{
          type: 'circle', attrs: { x: c[0].x, y: c[0].y, r: Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y) },
          styles: { style: 'stroke_fill', color: tint(col, '22'), borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] },
        }];
      },
    },
    {
      name: 'vstTriangle', totalStep: 4, needDefaultPointFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        return [{
          type: 'polygon', attrs: { coordinates: c },
          styles: { style: 'stroke_fill', color: tint(col, '22'), borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] },
        }];
      },
    },
    {
      name: 'vstArrow', totalStep: 3, needDefaultPointFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const ang = Math.atan2(c[1].y - c[0].y, c[1].x - c[0].x), L = 9 + 2 * sizeOf(o), w = 0.45;
        const head = [c[1],
          { x: c[1].x - L * Math.cos(ang - w), y: c[1].y - L * Math.sin(ang - w) },
          { x: c[1].x - L * Math.cos(ang + w), y: c[1].y - L * Math.sin(ang + w) }];
        return [lineFig(seg(c[0], c[1]), o), { type: 'polygon', attrs: { coordinates: head }, styles: { style: 'fill', color: col, borderColor: col } }];
      },
    },
    {
      name: 'vstText', totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (!c.length) return [];
        const t = (o.extendData && o.extendData.text) || 'Chữ';
        const size = 10 + 2 * sizeOf(o);
        return [text(c[0].x, c[0].y, t, colorOf(o), { event: true, size: size, baseline: 'middle', weight: '600', pad: 4 })];
      },
    },
    {
      name: 'vstCrossLine', totalStep: 2, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding;
        if (!c.length) return [];
        return [lineFig([seg({ x: 0, y: c[0].y }, { x: b.width, y: c[0].y }), seg({ x: c[0].x, y: 0 }, { x: c[0].x, y: b.height })], o)];
      },
    },
    {
      name: 'vstInfoLine', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2) return [];
        const figs = [lineFig(seg(c[0], c[1]), o)];
        if (pts[0].value != null && pts[1].value != null) {
          const d = precisionOf(p.chart, o, p.yAxis);
          const m = calc.measure(pts[0].value, pts[1].value, barsBetween(p.chart, pts[0], pts[1]), (pts[1].timestamp || 0) - (pts[0].timestamp || 0));
          const col = m.diff >= 0 ? defaults.up : defaults.down;
          figs.push(text(c[1].x + 6, c[1].y, signed(m.diff, d) + ' (' + signed(m.pct, 2) + '%) · ' + m.bars + ' nến', '#ffffff',
            { bg: tint(col, 'dd'), baseline: 'middle', pad: 4 }));
        }
        return figs;
      },
    },
    {
      // Thước đo: vùng tô xanh (tăng) / đỏ (giảm) giữa 2 điểm, nhãn chênh lệch giá, %, số nến, số ngày.
      name: 'vstMeasure', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2 || pts[0].value == null || pts[1].value == null) return [];
        const d = precisionOf(p.chart, o, p.yAxis);
        const m = calc.measure(pts[0].value, pts[1].value, barsBetween(p.chart, pts[0], pts[1]), (pts[1].timestamp || 0) - (pts[0].timestamp || 0));
        const col = m.diff >= 0 ? defaults.up : defaults.down;
        const x0 = Math.min(c[0].x, c[1].x), y0 = Math.min(c[0].y, c[1].y);
        const w = Math.abs(c[1].x - c[0].x), h = Math.abs(c[1].y - c[0].y);
        const cx = x0 + w / 2;
        const days = Math.round(Math.abs(m.days));
        const below = c[1].y >= c[0].y;
        return [
          { type: 'rect', attrs: { x: x0, y: y0, width: w, height: h }, styles: { style: 'fill', color: tint(col, '2a') } },
          lineFig([seg({ x: cx, y: c[0].y }, { x: cx, y: c[1].y }), seg({ x: c[0].x, y: (c[0].y + c[1].y) / 2 }, { x: c[1].x, y: (c[0].y + c[1].y) / 2 })], o, { color: col, style: 'solid' }),
          text(cx, below ? y0 + h + 6 : y0 - 6, signed(m.diff, d) + ' (' + signed(m.pct, 2) + '%)', '#ffffff',
            { bg: tint(col, 'ee'), align: 'center', baseline: below ? 'top' : 'bottom', pad: 5 }),
          text(cx, below ? y0 + h + 26 : y0 - 26, m.bars + ' nến' + (days ? ', ' + days + ' ngày' : ''), '#ffffff',
            { bg: tint(col, 'ee'), align: 'center', baseline: below ? 'top' : 'bottom', pad: 5 }),
        ];
      },
    },
    {
      name: 'vstFib', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2 || pts[0].value == null || pts[1].value == null) return [];
        const d = precisionOf(p.chart, o, p.yAxis);
        const extend = !(o.extendData && o.extendData.extend === false);
        const x0 = Math.min(c[0].x, c[1].x), x1 = extend ? p.bounding.width : Math.max(c[0].x, c[1].x);
        const figs = [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') })];
        const ys = FIB_LEVELS.map((lv) => c[1].y + (c[0].y - c[1].y) * lv);
        for (let k = 0; k < FIB_LEVELS.length - 1; k++) {
          figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: x0, y: Math.min(ys[k], ys[k + 1]), width: x1 - x0, height: Math.abs(ys[k + 1] - ys[k]) },
            styles: { style: 'fill', color: tint(FIB_COLORS[(k + 1) % FIB_COLORS.length], '14') } });
        }
        FIB_LEVELS.forEach((lv, k) => {
          const col = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig(seg({ x: x0, y: ys[k] }, { x: x1, y: ys[k] }), o, { color: col, style: 'solid' }));
          figs.push(text(x0 + 2, ys[k], String(lv).replace('.', ',') + ' (' + vi(calc.fibRetrace(pts[0].value, pts[1].value, lv), d) + ')', col));
        });
        return figs;
      },
    },
    {
      name: 'vstFibExt', totalStep: 4, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2) return [];
        const trend = { style: 'dashed', color: tint(colorOf(o), '99') };
        const figs = [lineFig(seg(c[0], c[1]), o, trend)];
        if (c.length < 3 || pts[2].value == null) return figs;
        figs.push(lineFig(seg(c[1], c[2]), o, trend));
        const d = precisionOf(p.chart, o, p.yAxis);
        const x0 = c[2].x, x1 = p.bounding.width;
        const dy = c[1].y - c[0].y;
        FIB_EXT_LEVELS.forEach((lv, k) => {
          const y = c[2].y + dy * lv, col = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig(seg({ x: x0, y: y }, { x: x1, y: y }), o, { color: col, style: 'solid' }));
          figs.push(text(x0 + 2, y, String(lv).replace('.', ',') + ' (' + vi(calc.fibExtension(pts[0].value, pts[1].value, pts[2].value, lv), d) + ')', col));
        });
        return figs;
      },
    },
    {
      // Vùng thời gian Fibonacci: khoảng giữa 2 điểm là 1 đơn vị, kẻ dọc tại 0, 1, 2, 3, 5, 8, 13… đơn vị.
      name: 'vstFibTime', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding;
        if (c.length < 2) return [];
        const u = c[1].x - c[0].x;
        if (Math.abs(u) < 2) return [];
        const figs = [];
        FIB_TIME.forEach((n, k) => {
          const x = c[0].x + n * u;
          if (x < -1 || x > b.width + 1) return;
          const col = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig(seg({ x: x, y: 0 }, { x: x, y: b.height }), o, { color: col, style: 'solid' }));
          figs.push(text(x + 3, b.height - 4, String(n), col));
        });
        return figs;
      },
    },
    {
      // Chĩa ba Andrews: đường giữa từ điểm 1 qua trung điểm 2–3, hai nhánh song song qua điểm 2 và 3.
      name: 'vstPitchfork', totalStep: 4, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const mid = { x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 };
        const d = { x: mid.x - c[0].x, y: mid.y - c[0].y };
        const far = (a) => extendTo(a, { x: a.x + d.x, y: a.y + d.y }, W);
        const col = colorOf(o);
        return [
          { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [c[1], far(c[1]), far(c[2]), c[2]] }, styles: { style: 'fill', color: tint(col, '14') } },
          lineFig([seg(c[0], far(c[0])), seg(c[1], far(c[1])), seg(c[2], far(c[2]))], o),
          lineFig(seg(c[1], c[2]), o, { style: 'dashed' }),
        ];
      },
    },
    {
      // Kênh hồi quy tuyến tính trên giá đóng cửa giữa 2 thời điểm, ± 2 độ lệch chuẩn.
      name: 'vstRegression', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2 || !p.yAxis) return [];
        const list = p.chart.getDataList();
        let i0 = pts[0].dataIndex != null ? pts[0].dataIndex : calc.indexOf(list, pts[0].timestamp);
        let i1 = pts[1].dataIndex != null ? pts[1].dataIndex : calc.indexOf(list, pts[1].timestamp);
        let x0 = c[0].x, x1 = c[1].x;
        if (i1 < i0) { const t = i0; i0 = i1; i1 = t; const tx = x0; x0 = x1; x1 = tx; }
        i0 = Math.max(0, i0); i1 = Math.min(list.length - 1, i1);
        if (i1 - i0 < 2) return [lineFig(seg(c[0], c[1]), o, { style: 'dashed' })];
        const r = calc.regression(list.slice(i0, i1 + 1).map((b) => b.close));
        const n = i1 - i0;
        const Y = (v) => p.yAxis.convertToPixel(v);
        const at = (k, off) => [{ x: x0, y: Y(r.a + off) }, { x: x1, y: Y(r.a + r.b * n + off) }];
        const up = at(0, 2 * r.sd), dn = at(0, -2 * r.sd), md = at(0, 0);
        const col = colorOf(o);
        return [
          { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [up[0], up[1], dn[1], dn[0]] }, styles: { style: 'fill', color: tint(col, '18') } },
          lineFig([seg(up[0], up[1]), seg(dn[0], dn[1])], o),
          lineFig(seg(md[0], md[1]), o, { style: 'dashed' }),
        ];
      },
    },
  ];

  // Vị thế mua / bán: điểm 1 = giá vào, điểm 2 = mục tiêu (và mép phải), điểm 3 = cắt lỗ.
  function positionOverlay(name, side) {
    return {
      name: name, totalStep: 4, needDefaultPointFigure: true, needDefaultXAxisFigure: false, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2 || pts[0].value == null || pts[1].value == null) return [];
        const d = precisionOf(p.chart, o, p.yAxis);
        const x0 = c[0].x, x1 = Math.abs(c[1].x - c[0].x) < 12 ? c[0].x + 120 : c[1].x;
        const L = Math.min(x0, x1), W = Math.abs(x1 - x0);
        const stopV = pts[2] && pts[2].value != null ? pts[2].value : pts[0].value - (pts[1].value - pts[0].value) / 2;
        const stopY = c[2] ? c[2].y : c[0].y + (c[0].y - c[1].y) / 2;
        const r = calc.position(side, pts[0].value, pts[1].value, stopV);
        const box = (y1, y2, col) => ({ type: 'rect', ignoreEvent: true, attrs: { x: L, y: Math.min(y1, y2), width: W, height: Math.abs(y2 - y1) }, styles: { style: 'fill', color: tint(col, '33') } });
        const tUp = c[1].y < c[0].y;
        return [
          box(c[0].y, c[1].y, defaults.up),
          box(c[0].y, stopY, defaults.down),
          lineFig([seg({ x: L, y: c[0].y }, { x: L + W, y: c[0].y })], o, { color: '#787b86', style: 'solid' }),
          text(L + W / 2, c[1].y + (tUp ? -4 : 4), 'Mục tiêu ' + vi(pts[1].value, d) + ' (' + signed(r.targetPct, 2) + '%)', '#ffffff',
            { bg: tint(defaults.up, 'ee'), align: 'center', baseline: tUp ? 'bottom' : 'top', pad: 5 }),
          text(L + W / 2, stopY + (tUp ? 4 : -4), 'Cắt lỗ ' + vi(stopV, d) + ' (' + signed(r.stopPct, 2) + '%)', '#ffffff',
            { bg: tint(defaults.down, 'ee'), align: 'center', baseline: tUp ? 'top' : 'bottom', pad: 5 }),
          text(L + W / 2, c[0].y, (side === 'short' ? 'Bán ' : 'Mua ') + vi(pts[0].value, d) + (r.rr != null ? ' · Lời/lỗ ' + vi(r.rr, 2) : ''), '#ffffff',
            { bg: tint('#787b86', 'ee'), align: 'center', baseline: 'middle', pad: 5 }),
        ];
      },
    };
  }
  OVERLAYS.push(positionOverlay('vstLong', 'long'), positionOverlay('vstShort', 'short'));

  OVERLAYS.forEach((o) => KC.registerOverlay(o));

  return {
    calc: calc, defaults: defaults, FIB_LEVELS: FIB_LEVELS, FIB_EXT_LEVELS: FIB_EXT_LEVELS, FIB_TIME: FIB_TIME,
    names: OVERLAYS.map((o) => o.name),
  };
})();

if (typeof module !== 'undefined') module.exports = VST.chartDraw;
