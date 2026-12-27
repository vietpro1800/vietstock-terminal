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
    // Khối lượng theo rủi ro (như ô Tài khoản / Rủi ro của công cụ vị thế TradingView): a = { capital, riskPct, unit (tiền cho 1 đơn vị giá),
    // lot (bội số khối lượng, 0 = được lẻ) }. Mất tối đa capital × riskPct% khi chạm cắt lỗ, không mua quá vốn.
    // → { qty, value, risk, reward } (tiền) | null.
    size: function (side, entry, target, stop, a) {
      if (!a || !(a.capital > 0) || !(a.riskPct > 0) || !(entry > 0) || !(stop > 0)) return null;
      const k = side === 'short' ? -1 : 1, unit = a.unit > 0 ? a.unit : 1, lot = a.lot > 0 ? a.lot : 0;
      const per = Math.abs(entry - stop) * unit;
      if (!(per > 0) || k * (stop - entry) >= 0) return null;
      const round = (q) => (lot ? Math.floor(q / lot) * lot : Math.floor(q * 1e4) / 1e4);
      let qty = round(a.capital * a.riskPct / 100 / per);
      qty = Math.min(qty, round(a.capital / (entry * unit)));
      if (!(qty > 0)) return null;
      return { qty: qty, value: qty * entry * unit, risk: qty * per, reward: qty * k * (target - entry) * unit };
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
    // ---------- Bổ sung cho bộ công cụ mở rộng (hàm thuần, tọa độ điểm ảnh {x, y}) ----------
    // Đường gấp khúc xấp xỉ elip nội tiếp hình chữ nhật 2 góc a, b.
    ellipse: function (a, b, n) {
      n = n || 64;
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
      const out = [];
      for (let k = 0; k <= n; k++) { const t = (k / n) * Math.PI * 2; out.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }); }
      return out;
    },
    // Cung tròn tâm c, bán kính r, từ góc a0 tới a1 (radian, chiều kim đồng hồ trên màn hình).
    arcPoints: function (c, r, a0, a1, n) {
      n = n || Math.max(8, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24)));
      const out = [];
      for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; out.push({ x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) }); }
      return out;
    },
    // Đường cong bậc 2 (q = điểm điều khiển) hoặc bậc 3 (q, q2).
    bezier: function (a, q, b, q2, n) {
      n = n || 40;
      const out = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, u = 1 - t;
        if (q2) out.push({ x: u * u * u * a.x + 3 * u * u * t * q.x + 3 * u * t * t * q2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * q.y + 3 * u * t * t * q2.y + t * t * t * b.y });
        else out.push({ x: u * u * a.x + 2 * u * t * q.x + t * t * b.x, y: u * u * a.y + 2 * u * t * q.y + t * t * b.y });
      }
      return out;
    },
    // Xoắn ốc vàng: đi qua b, tâm a, bán kính nhân φ mỗi 1/4 vòng; từ rất nhỏ tới `turns` vòng ra ngoài.
    goldenSpiral: function (a, b, turns, n) {
      const r0 = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(r0 > 0)) return [];
      const k = Math.log((1 + Math.sqrt(5)) / 2) / (Math.PI / 2), th0 = Math.atan2(b.y - a.y, b.x - a.x);
      const from = -Math.log(r0 / 2) / k, to = Math.PI * 2 * (turns || 1);
      n = n || 240;
      const out = [];
      for (let i = 0; i <= n; i++) {
        const t = from + ((to - from) * i) / n, r = r0 * Math.exp(k * t);
        out.push({ x: a.x + r * Math.cos(th0 + t), y: a.y + r * Math.sin(th0 + t) });
      }
      return out;
    },
    // Tỷ lệ giữa các nhịp của mẫu hình (độ dài theo giá): XABCD → AB/XA, BC/AB, CD/BC, AD/XA.
    legRatio: (a, b, c, d) => { const den = Math.abs(b - a); return den ? Math.abs(d - c) / den : null; },
    // Hệ số góc các tia quạt Gann (giá / thời gian so với đơn vị 1×1).
    GANN: [[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]],
    // Chênh lệch giá, %, và chênh lệch theo bước nhỏ nhất (tick) giữa 2 mức giá.
    priceRange: function (a, b, tick) {
      const diff = b - a;
      return { diff: diff, pct: a ? (diff / a) * 100 : 0, ticks: tick > 0 ? Math.round(diff / tick) : null };
    },
    // Số nến, số ngày, tổng khối lượng giữa 2 nến (gồm cả 2 đầu).
    dateRange: function (list, i0, i1) {
      if (i1 < i0) { const t = i0; i0 = i1; i1 = t; }
      i0 = Math.max(0, i0); i1 = Math.min(list.length - 1, i1);
      let vol = 0;
      for (let i = i0; i <= i1; i++) vol += list[i].volume || 0;
      return { bars: Math.max(0, i1 - i0), days: list.length ? (list[i1].timestamp - list[i0].timestamp) / 86400000 : 0, volume: vol };
    },
    // VWAP neo từ nến `from` tới cuối danh sách (giá điển hình (C + H + L) / 3, trọng số khối lượng).
    anchoredVwap: function (list, from) {
      const out = [];
      let pv = 0, v = 0;
      for (let i = Math.max(0, from); i < list.length; i++) {
        const b = list[i], tp = (b.high + b.low + b.close) / 3, w = b.volume || 0;
        pv += tp * w; v += w;
        out.push({ i: i, v: v > 0 ? pv / v : tp });
      }
      return out;
    },
    // Hồ sơ khối lượng của các nến i0..i1: `rows` hàng giá, mỗi nến chia KL đều cho các hàng nó phủ; vùng giá trị 70%.
    rangeProfile: function (list, i0, i1, rows) {
      if (i1 < i0) { const t = i0; i0 = i1; i1 = t; }
      i0 = Math.max(0, i0); i1 = Math.min(list.length - 1, i1);
      if (i1 < i0) return null;
      let lo = Infinity, hi = -Infinity;
      for (let i = i0; i <= i1; i++) { lo = Math.min(lo, list[i].low); hi = Math.max(hi, list[i].high); }
      if (!(hi > lo)) hi = lo + Math.max(1e-6, Math.abs(lo) * 0.001);
      const step = (hi - lo) / rows, up = new Array(rows).fill(0), down = new Array(rows).fill(0);
      for (let i = i0; i <= i1; i++) {
        const b = list[i];
        const r0 = Math.max(0, Math.min(rows - 1, Math.floor((b.low - lo) / step)));
        const r1 = Math.max(0, Math.min(rows - 1, Math.floor((b.high - lo) / step)));
        const share = (b.volume || 0) / (r1 - r0 + 1), isUp = b.close >= b.open;
        for (let r = r0; r <= r1; r++) { if (isUp) up[r] += share; else down[r] += share; }
      }
      const tot = up.map((u, r) => u + down[r]);
      let poc = 0;
      for (let r = 1; r < rows; r++) if (tot[r] > tot[poc]) poc = r;
      const all = tot.reduce((s, x) => s + x, 0);
      let a = poc, b = poc, sum = tot[poc];
      while (sum < all * 0.7 && (a > 0 || b < rows - 1)) {
        const na = a > 0 ? tot[a - 1] : -1, nb = b < rows - 1 ? tot[b + 1] : -1;
        if (nb >= na) { b++; sum += tot[b]; } else { a--; sum += tot[a]; }
      }
      return { lo: lo, step: step, rows: rows, up: up, down: down, tot: tot, poc: poc, vaLo: a, vaHi: b,
        pocPrice: lo + (poc + 0.5) * step, val: lo + a * step, vah: lo + (b + 1) * step };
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
    // Đường gấp khúc (Path, có mũi tên ở cuối) và Đa giác (Polyline, khép kín): chạm từng điểm, nhấn đúp / Enter / chuột phải để xong
    // (chart.js `_finishMulti` tạo lại hình với các điểm đã chạm). Tối đa 40 điểm.
    {
      name: 'vstPath', totalStep: 41, needDefaultPointFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const a = c[c.length - 2], b = c[c.length - 1], ang = Math.atan2(b.y - a.y, b.x - a.x), L = 9 + 2 * sizeOf(o), w = 0.45;
        const head = [b, { x: b.x - L * Math.cos(ang - w), y: b.y - L * Math.sin(ang - w) }, { x: b.x - L * Math.cos(ang + w), y: b.y - L * Math.sin(ang + w) }];
        return [{ type: 'line', attrs: { coordinates: c }, styles: { color: col, size: sizeOf(o), style: dashOf(o), dashedValue: [4, 4] } },
          { type: 'polygon', attrs: { coordinates: head }, styles: { style: 'fill', color: col, borderColor: col } }];
      },
    },
    {
      // Nến giả lập (như "Ghost Feed" của TradingView): chạm từng điểm (cả vùng tương lai), mỗi nến giữa hai điểm chạm
      // nối theo đường gấp khúc, thân từ mức nến trước tới mức nến này, bóng dài thêm một phần thân. Chỉ để hình dung.
      name: 'vstGhostFeed', totalStep: 41, needDefaultPointFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates;
        if (c.length < 2 || !p.xAxis) return [];
        const bs = p.chart.getBarSpace ? p.chart.getBarSpace() : { gapBar: 6 }, w = Math.max(1, (bs.gapBar || 6));
        const figs = [];
        for (let s2 = 1; s2 < c.length; s2++) {
          // chỉ số nến lấy từ tọa độ x (điểm ở vùng tương lai không có nến để tra theo thời gian)
          const at = (k) => (typeof p.xAxis.convertFromPixel === 'function' ? Math.round(p.xAxis.convertFromPixel(c[k].x)) : idxOf(p.chart, p.overlay.points[k]));
          const ia = at(s2 - 1), ib = at(s2);
          if (!(ib > ia) || ib - ia > 500) continue;
          const yAt = (k) => c[s2 - 1].y + ((c[s2].y - c[s2 - 1].y) * (k - ia)) / (ib - ia);
          for (let k = ia + 1; k <= ib; k++) {
            const yo = yAt(k - 1), yc = yAt(k), x = p.xAxis.convertToPixel(k), up = yc <= yo;
            const body = Math.abs(yc - yo), wick = body * 0.4 + 2, col = tint(up ? defaults.up : defaults.down, 'aa');
            figs.push({ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: x, y: Math.min(yo, yc) - wick }, { x: x, y: Math.max(yo, yc) + wick }] }, styles: { color: col, size: 1 } });
            figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: x - w / 2, y: Math.min(yo, yc), width: w, height: Math.max(1, body) }, styles: { style: 'fill', color: col } });
          }
        }
        return figs;
      },
    },
    {
      name: 'vstPolyline', totalStep: 41, needDefaultPointFigure: true,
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
      // Mẫu thanh (Bars Pattern): chọn đoạn nến bằng 2 điểm; khi vẽ xong chart.js chép nến đoạn đó vào extendData.bars
      // ({ o, h, l, c } tính theo tỉ lệ với giá đóng cửa nến đầu). Bản sao vẽ mờ từ điểm 1 (thời gian, giá), kéo đi đâu cũng được.
      name: 'vstBarsPattern', totalStep: 3, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points, ed = o.extendData, col = colorOf(o);
        if (c.length < 2) return [];
        const bars = ed && Array.isArray(ed.bars) ? ed.bars : null;
        let i0 = pts[0].dataIndex;
        if (i0 == null && p.chart) i0 = calc.indexOf(p.chart.getDataList(), pts[0].timestamp);
        if (!bars || !bars.length || !p.xAxis || !p.yAxis || i0 == null || i0 < 0) {
          return [{ type: 'rect', ignoreEvent: true, attrs: { x: Math.min(c[0].x, c[1].x), y: 0, width: Math.abs(c[1].x - c[0].x), height: p.bounding.height },
            styles: { style: 'fill', color: tint(col, '18') } }];
        }
        const base = pts[0].value;
        const X = (k) => p.xAxis.convertToPixel(i0 + k), Y = (r) => p.yAxis.convertToPixel(base * r);
        const bw = Math.max(1, Math.abs(X(1) - X(0)) * 0.6);
        const up = ed.up || '#26a69a', dn = ed.down || '#ef5350';
        const figs = [];
        bars.forEach((b, k) => {
          const x = X(k), yo = Y(b.o), yc = Y(b.c), clr = b.c >= b.o ? up : dn;
          figs.push({ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: x, y: Y(b.h) }, { x: x, y: Y(b.l) }] }, styles: { color: tint(clr, '99'), size: 1 } });
          figs.push({ type: 'rect', attrs: { x: x - bw / 2, y: Math.min(yo, yc), width: bw, height: Math.max(1, Math.abs(yc - yo)) }, styles: { style: 'fill', color: tint(clr, '88') } });
        });
        return figs;
      },
    },
    {
      // Quạt chĩa ba (Pitchfan): ba tia từ điểm 1 qua điểm 2, trung điểm 2–3 và điểm 3 (thay vì ba đường song song).
      name: 'vstPitchfan', totalStep: 4, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const mid = { x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 }, col = colorOf(o);
        const r1 = extendTo(c[0], c[1], W), r2 = extendTo(c[0], c[2], W), rm = extendTo(c[0], mid, W);
        return [
          { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [c[0], r1, r2] }, styles: { style: 'fill', color: tint(col, '14') } },
          lineFig([seg(c[0], r1), seg(c[0], r2)], o),
          lineFig(seg(c[0], rm), o, { color: col }),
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
        // Khối lượng và tiền lời / lỗ theo vốn và % rủi ro (ChartView gắn p.chart.__vstPos theo thị trường của mã; sửa ở hộp Tọa độ của hình).
        const A = p.chart && p.chart.__vstPos, z = A ? calc.size(side, pts[0].value, pts[1].value, stopV, A) : null;
        const money = (v) => (A && A.cur === 'đ' ? (Math.abs(v) >= 1e9 ? vi(Math.abs(v) / 1e9, 2) + ' tỷ' : vi(Math.abs(v) / 1e6, 1) + ' tr') : '$' + vi(Math.abs(v), Math.abs(v) >= 100 ? 0 : 2));
        const qtyText = z ? ' · ' + (A.lot ? z.qty.toLocaleString('vi-VN') : vi(z.qty, 4)) + (A.cur === 'đ' ? ' CP' : '') : '';
        const box = (y1, y2, col) => ({ type: 'rect', ignoreEvent: true, attrs: { x: L, y: Math.min(y1, y2), width: W, height: Math.abs(y2 - y1) }, styles: { style: 'fill', color: tint(col, '33') } });
        const tUp = c[1].y < c[0].y;
        return [
          box(c[0].y, c[1].y, defaults.up),
          box(c[0].y, stopY, defaults.down),
          lineFig([seg({ x: L, y: c[0].y }, { x: L + W, y: c[0].y })], o, { color: '#787b86', style: 'solid' }),
          text(L + W / 2, c[1].y + (tUp ? -4 : 4), 'Mục tiêu ' + vi(pts[1].value, d) + ' (' + signed(r.targetPct, 2) + '%' + (z ? ', ' + (z.reward >= 0 ? '+' : '−') + money(z.reward) : '') + ')', '#ffffff',
            { bg: tint(defaults.up, 'ee'), align: 'center', baseline: tUp ? 'bottom' : 'top', pad: 5 }),
          text(L + W / 2, stopY + (tUp ? 4 : -4), 'Cắt lỗ ' + vi(stopV, d) + ' (' + signed(r.stopPct, 2) + '%' + (z ? ', −' + money(z.risk) : '') + ')', '#ffffff',
            { bg: tint(defaults.down, 'ee'), align: 'center', baseline: tUp ? 'top' : 'bottom', pad: 5 }),
          text(L + W / 2, c[0].y, (side === 'short' ? 'Bán ' : 'Mua ') + vi(pts[0].value, d) + qtyText + (r.rr != null ? ' · Lời/lỗ ' + vi(r.rr, 2) : ''), '#ffffff',
            { bg: tint('#787b86', 'ee'), align: 'center', baseline: 'middle', pad: 5 }),
        ];
      },
    };
  }
  OVERLAYS.push(positionOverlay('vstLong', 'long'), positionOverlay('vstShort', 'short'));


  // ---------- Bộ công cụ mở rộng (như TradingView) ----------

  const PT = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true };
  const fillFig = (coords, col, a, ev) => ({ type: 'polygon', ignoreEvent: !ev, attrs: { coordinates: coords }, styles: { style: 'fill', color: tint(col, a || '18') } });
  const polyFig = (coords, o, extra) => lineFig({ coordinates: coords }, o, extra);
  const strokeCircle = (c, r, col, o, ev) => ({ type: 'circle', ignoreEvent: !ev, attrs: { x: c.x, y: c.y, r: r },
    styles: { style: 'stroke', borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] } });
  const lvText = (lv) => String(lv).replace('.', ',');
  const ptLabel = (c, s, col, up) => text(c.x, c.y + (up ? -8 : 8), s, '#ffffff', { bg: tint(col, 'dd'), align: 'center', baseline: up ? 'bottom' : 'top', pad: 4, weight: '600' });
  // Nhãn đặt phía trên nếu điểm là đỉnh (cao hơn 2 điểm kề), phía dưới nếu là đáy.
  const isPeak = (c, k) => {
    const a = c[k - 1], b = c[k + 1];
    if (a && b) return c[k].y <= a.y && c[k].y <= b.y ? true : c[k].y >= a.y && c[k].y >= b.y ? false : c[k].y < a.y;
    const nb = a || b;
    return nb ? c[k].y < nb.y : true;
  };
  const midPt = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const valOf = (o, k) => (o.points[k] && o.points[k].value != null ? o.points[k].value : null);
  const ratioTxt = (r) => (r == null || !isFinite(r) ? '' : vi(r, 3));
  const textOf = (o, def) => (o.extendData && typeof o.extendData.text === 'string' && o.extendData.text) || def;
  const idxOf = (chart, pt) => (pt.dataIndex != null ? pt.dataIndex : calc.indexOf(chart.getDataList(), pt.timestamp));

  function pitchforkFrom(origin, c, o, W) {
    const mid = midPt(c[1], c[2]);
    const d = { x: mid.x - origin.x, y: mid.y - origin.y };
    const far = (a) => extendTo(a, { x: a.x + d.x, y: a.y + d.y }, W);
    const col = colorOf(o);
    return [
      fillFig([c[1], far(c[1]), far(c[2]), c[2]], col, '14'),
      lineFig([seg(origin, far(origin)), seg(c[1], far(c[1])), seg(c[2], far(c[2]))], o),
      lineFig([seg(c[1], c[2]), seg(c[0], origin)], o, { style: 'dashed' }),
    ];
  }

  // Mẫu hình nhiều điểm: đường gấp khúc + nhãn tại từng điểm; extra(c, o, p) thêm hình riêng (tỷ lệ, đường cổ…).
  function patternOverlay(name, labels, extra, fill) {
    return Object.assign({
      name: name, totalStep: labels.length + 1,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const figs = [];
        if (fill) fill(c).forEach((poly) => { if (poly.length >= 3) figs.push(fillFig(poly, col, '22')); });
        figs.push(polyFig(c, o));
        c.forEach((pt, k) => { if (labels[k]) figs.push(ptLabel(pt, labels[k], col, isPeak(c, k))); });
        if (extra) extra(c, o, p).forEach((f) => figs.push(f));
        return figs;
      },
    }, PT);
  }

  // Nhãn tỷ lệ ở giữa đoạn nối 2 điểm (nét đứt).
  function ratioLine(a, b, r, o) {
    const m = midPt(a, b), col = colorOf(o);
    const out = [lineFig(seg(a, b), o, { style: 'dashed', color: tint(col, 'aa') })];
    if (r) out.push(text(m.x, m.y, r, col, { bg: tint('#000000', '00'), align: 'center', baseline: 'middle', pad: 2 }));
    return out;
  }

  // Sóng Elliott: chỉ đường gấp khúc + nhãn số / chữ trong ngoặc tròn.
  const elliott = (name, labels) => patternOverlay(name, labels.map((s) => '(' + s + ')'));

  function markerOverlay(name, draw) {
    return { name: name, totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true,
      createPointFigures: function (p) { return p.coordinates.length ? draw(p.coordinates[0], p.overlay, p) : []; } };
  }

  // Cột hồ sơ khối lượng (mua / bán theo giá, vùng giá trị, POC, VAH, VAL) cho các nến i0 … i1, vẽ trong khoảng x0 … x1.
  function profileFigs(p, o, i0, i1, x0, x1) {
    const list = p.chart.getDataList();
    const pr = calc.rangeProfile(list, i0, i1, 24);
    if (!pr) return [];
    const Y = (v) => p.yAxis.convertToPixel(v);
    const w = (x1 - x0) * 0.7;
    const max = Math.max.apply(null, pr.tot) || 1;
    const figs = [{ type: 'rect', attrs: { x: x0, y: Y(pr.lo + pr.rows * pr.step), width: x1 - x0, height: Math.abs(Y(pr.lo) - Y(pr.lo + pr.rows * pr.step)) },
      styles: { style: 'stroke_fill', color: tint(colorOf(o), '0a'), borderColor: tint(colorOf(o), '66'), borderSize: 1, borderStyle: 'dashed', borderDashedValue: [3, 3] } }];
    for (let r = 0; r < pr.rows; r++) {
      const ya = Y(pr.lo + r * pr.step), yb = Y(pr.lo + (r + 1) * pr.step), top = Math.min(ya, yb), h = Math.max(1, Math.abs(ya - yb) - 1);
      const inVa = r >= pr.vaLo && r <= pr.vaHi, a = inVa ? '99' : '44';
      const wu = (pr.up[r] / max) * w, wd = (pr.down[r] / max) * w;
      figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: x0, y: top, width: wu, height: h }, styles: { style: 'fill', color: tint(defaults.up, a) } });
      figs.push({ type: 'rect', ignoreEvent: true, attrs: { x: x0 + wu, y: top, width: wd, height: h }, styles: { style: 'fill', color: tint(defaults.down, a) } });
    }
    const d = precisionOf(p.chart, o, p.yAxis);
    figs.push(lineFig(seg({ x: x0, y: Y(pr.pocPrice) }, { x: x1, y: Y(pr.pocPrice) }), o, { color: '#ff9800', style: 'solid', size: 2 }));
    figs.push(lineFig([seg({ x: x0, y: Y(pr.vah) }, { x: x1, y: Y(pr.vah) }), seg({ x: x0, y: Y(pr.val) }, { x: x1, y: Y(pr.val) })], o, { color: '#2962ff', style: 'dashed' }));
    figs.push(text(x1 + 3, Y(pr.pocPrice), 'POC ' + vi(pr.pocPrice, d), '#ff9800', { baseline: 'middle' }));
    figs.push(text(x1 + 3, Y(pr.vah), 'VAH ' + vi(pr.vah, d), '#2962ff', { baseline: 'middle' }));
    figs.push(text(x1 + 3, Y(pr.val), 'VAL ' + vi(pr.val, d), '#2962ff', { baseline: 'middle' }));
    return figs;
  }

  const MORE = [
    // --- Đường ---
    Object.assign({
      // Góc xu hướng: đoạn thẳng + cung đo góc so với phương ngang (góc trên màn hình, đổi khi thu / phóng).
      name: 'vstTrendAngle', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        const dx = c[1].x - c[0].x, dy = c[1].y - c[0].y;
        const ang = Math.atan2(-dy, Math.abs(dx) || 1e-9);
        const dir = dx >= 0 ? 1 : -1, r = Math.min(40, Math.hypot(dx, dy) * 0.6);
        const a0 = dir > 0 ? 0 : Math.PI, a1 = dir > 0 ? -ang : Math.PI + ang;
        return [
          lineFig(seg(c[0], c[1]), o),
          lineFig(seg(c[0], { x: c[0].x + dir * Math.max(r + 14, 50), y: c[0].y }), o, { style: 'dashed', color: tint(colorOf(o), '99') }),
          polyFig(calc.arcPoints(c[0], r, Math.min(a0, a1), Math.max(a0, a1)), o, { style: 'solid' }),
          text(c[0].x + dir * (r + 6), c[0].y - (ang >= 0 ? 4 : -14), vi((ang * 180) / Math.PI, 1) + '°', colorOf(o), { align: dir > 0 ? 'left' : 'right' }),
        ];
      },
    }, PT),

    // --- Kênh ---
    Object.assign({
      // Kênh đáy (đỉnh) phẳng: đường xu hướng qua 2 điểm đầu + đường ngang qua điểm 3.
      name: 'vstFlatChannel', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const a = { x: c[0].x, y: c[2].y }, b = { x: c[1].x, y: c[2].y };
        return [fillFig([c[0], c[1], b, a], colorOf(o), '18'), lineFig([seg(c[0], c[1]), seg(a, b)], o)];
      },
    }, PT),
    Object.assign({
      // Kênh rời: 2 đường đối xứng (loe ra / thu hẹp), đường thứ hai bắt đầu tại điểm 3.
      name: 'vstDisjointChannel', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const a = { x: c[0].x, y: c[2].y }, b = { x: c[1].x, y: c[2].y - (c[1].y - c[0].y) };
        return [fillFig([c[0], c[1], b, a], colorOf(o), '18'), lineFig([seg(c[0], c[1]), seg(a, b)], o)];
      },
    }, PT),
    Object.assign({
      // Chĩa ba Schiff: gốc dời lên nửa khoảng giá giữa điểm 1 và 2 (cùng thời điểm điểm 1).
      name: 'vstSchiff', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        return pitchforkFrom({ x: c[0].x, y: (c[0].y + c[1].y) / 2 }, c, o, p.bounding.width);
      },
    }, PT),
    Object.assign({
      // Chĩa ba Schiff cải tiến: gốc ở trung điểm điểm 1 – điểm 2.
      name: 'vstModSchiff', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        return pitchforkFrom(midPt(c[0], c[1]), c, o, p.bounding.width);
      },
    }, PT),

    // --- Fibonacci ---
    Object.assign({
      // Kênh Fibonacci: đường gốc qua 2 điểm, điểm 3 định độ rộng 1; kẻ song song tại các mức, kéo tới mép phải.
      name: 'vstFibChannel', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const off = c[2].y - (c[0].y + ((c[1].y - c[0].y) * (c[2].x - c[0].x)) / ((c[1].x - c[0].x) || 1e-9));
        const LV = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
        const figs = [];
        const lineAt = (lv) => { const a = { x: c[0].x, y: c[0].y + off * lv }, b = { x: c[1].x, y: c[1].y + off * lv }; return [a, extendTo(a, b, W)]; };
        for (let k = 0; k < LV.length - 1; k++) {
          const l0 = lineAt(LV[k]), l1 = lineAt(LV[k + 1]);
          figs.push(fillFig([l0[0], l0[1], l1[1], l1[0]], FIB_COLORS[(k + 1) % FIB_COLORS.length], '12'));
        }
        LV.forEach((lv, k) => {
          const l = lineAt(lv), col = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig(seg(l[0], l[1]), o, { color: col, style: 'solid' }));
          figs.push(text(l[0].x - 4, l[0].y, lvText(lv), col, { align: 'right', baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Quạt Fibonacci: từ điểm 1 các tia tới mức Fibonacci của đoạn giá điểm 1 – điểm 2 (tại thời điểm điểm 2).
      name: 'vstFibFan', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        const LV = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const figs = [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') })];
        LV.forEach((lv, k) => {
          const b = { x: c[1].x, y: c[1].y + (c[0].y - c[1].y) * lv }, col = FIB_COLORS[k % FIB_COLORS.length];
          const e = extendTo(c[0], b, W);
          figs.push(lineFig(seg(c[0], e), o, { color: col, style: 'solid' }));
          figs.push(text(c[1].x + 3, b.y, lvText(lv), col, { baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Quạt tốc độ Fibonacci (Fib Speed Resistance Fan): khung từ điểm 1 tới 2; tia từ điểm 1 tới các mức giá ở cạnh phải
      // và tới các mức thời gian ở cạnh trên / dưới (0,25 · 0,382 · 0,5 · 0,618 · 0,75), kéo dài hết vùng nhìn.
      name: 'vstFibSpeedFan', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        const LV = [0.25, 0.382, 0.5, 0.618, 0.75];
        const a = c[0], b = c[1], col0 = colorOf(o);
        const figs = [{ type: 'rect', ignoreEvent: true, attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) },
          styles: { style: 'stroke', borderColor: tint(col0, '66'), borderSize: 1 } }, lineFig(seg(a, extendTo(a, b, W)), o)];
        LV.forEach((lv, k) => {
          const col = FIB_COLORS[(k + 1) % FIB_COLORS.length];
          const pr = { x: b.x, y: a.y + (b.y - a.y) * lv }, tm = { x: a.x + (b.x - a.x) * lv, y: b.y };
          figs.push(lineFig(seg(a, extendTo(a, pr, W)), o, { color: col, style: 'solid' }));
          if (Math.abs(tm.x - a.x) > 0.5) figs.push(lineFig(seg(a, extendTo(a, tm, W)), o, { color: col, style: 'dashed' }));
          figs.push(text(b.x + 3, pr.y, lvText(lv), col, { baseline: 'middle' }));
          figs.push(text(tm.x, b.y + (b.y > a.y ? 12 : -4), lvText(lv), col, { align: 'center' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Thời gian Fibonacci theo xu hướng: đơn vị = khoảng thời gian điểm 1 → 2, kẻ dọc từ điểm 3 tại các mức.
      name: 'vstFibTrendTime', totalStep: 4, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding;
        if (c.length < 2) return [];
        const trend = { style: 'dashed', color: tint(colorOf(o), '99') };
        const figs = [lineFig(seg(c[0], c[1]), o, trend)];
        if (c.length < 3) return figs;
        figs.push(lineFig(seg(c[1], c[2]), o, trend));
        const u = c[1].x - c[0].x;
        if (Math.abs(u) < 2) return figs;
        [0, 0.382, 0.5, 0.618, 1, 1.382, 1.618, 2, 2.618, 3.618, 4.236].forEach((lv, k) => {
          const x = c[2].x + lv * u, col = FIB_COLORS[k % FIB_COLORS.length];
          if (x < -1 || x > b.width + 1) return;
          figs.push(lineFig(seg({ x: x, y: 0 }, { x: x, y: b.height }), o, { color: col, style: 'solid' }));
          figs.push(text(x + 3, b.height - 4, lvText(lv), col));
        });
        return figs;
      },
    }, PT, { needDefaultYAxisFigure: false }),
    Object.assign({
      // Vòng tròn Fibonacci: tâm điểm 1, bán kính = khoảng cách tới điểm 2 × mức.
      name: 'vstFibCircle', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        const R = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y);
        const figs = [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') })];
        [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618].forEach((lv, k) => {
          const col = FIB_COLORS[(k + 1) % FIB_COLORS.length];
          figs.push(strokeCircle(c[0], R * lv, col, o, lv === 1));
          figs.push(text(c[0].x, c[0].y - R * lv - 2, lvText(lv), col, { align: 'center' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Xoắn ốc Fibonacci (xoắn ốc vàng): tâm điểm 1, đi qua điểm 2.
      name: 'vstFibSpiral', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        return [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') }), polyFig(calc.goldenSpiral(c[0], c[1], 1.25), o)];
      },
    }, PT),
    Object.assign({
      // Cung kháng cự Fibonacci: tâm điểm 2, bán kính = khoảng cách điểm 1 – 2 × mức, nửa vòng quay về phía điểm 1.
      name: 'vstFibArc', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        const R = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y), th = Math.atan2(c[0].y - c[1].y, c[0].x - c[1].x);
        const figs = [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') })];
        [0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach((lv, k) => {
          const col = FIB_COLORS[(k + 1) % FIB_COLORS.length], r = R * lv;
          figs.push(polyFig(calc.arcPoints(c[1], r, th - Math.PI / 2, th + Math.PI / 2), o, { color: col, style: 'solid' }));
          figs.push(text(c[1].x + r * Math.cos(th), c[1].y + r * Math.sin(th), lvText(lv), col, { align: 'center', baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Cung kháng cự tốc độ Fibonacci (như "Fib Speed Resistance Arcs" của TradingView): tâm điểm 1, nửa vòng hướng về điểm 2,
      // bán kính = khoảng cách điểm 1 – 2 nhân các mức 0,25 … 1.
      name: 'vstFibSpeedArcs', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        const R = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y), th = Math.atan2(c[1].y - c[0].y, c[1].x - c[0].x);
        const figs = [lineFig(seg(c[0], c[1]), o, { style: 'dashed', color: tint(colorOf(o), '99') })];
        [0.25, 0.382, 0.5, 0.618, 0.75, 1].forEach((lv, k) => {
          const col = FIB_COLORS[(k + 1) % FIB_COLORS.length], r = R * lv;
          figs.push(polyFig(calc.arcPoints(c[0], r, th - Math.PI / 2, th + Math.PI / 2), o, { color: col, style: 'solid' }));
          figs.push(text(c[0].x + r * Math.cos(th), c[0].y + r * Math.sin(th), lvText(lv), col, { align: 'center', baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),
    Object.assign({
      // Nêm Fibonacci: tâm điểm 1, 2 cạnh qua điểm 2 và 3; cung tại các mức của bán kính điểm 1 – 2.
      name: 'vstFibWedge', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const R = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y);
        let a0 = Math.atan2(c[1].y - c[0].y, c[1].x - c[0].x), a1 = Math.atan2(c[2].y - c[0].y, c[2].x - c[0].x);
        if (a1 - a0 > Math.PI) a1 -= Math.PI * 2; else if (a0 - a1 > Math.PI) a1 += Math.PI * 2;
        const e2 = { x: c[0].x + R * Math.cos(a1), y: c[0].y + R * Math.sin(a1) };
        const figs = [fillFig([c[0]].concat(calc.arcPoints(c[0], R, a0, a1)), colorOf(o), '14'), lineFig([seg(c[0], c[1]), seg(c[0], e2)], o)];
        [0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach((lv, k) => {
          const col = FIB_COLORS[(k + 1) % FIB_COLORS.length];
          figs.push(polyFig(calc.arcPoints(c[0], R * lv, a0, a1), o, { color: col, style: 'solid' }));
          figs.push(text(c[0].x + R * lv * Math.cos(a0), c[0].y + R * lv * Math.sin(a0), lvText(lv), col, { baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),

    // --- Gann ---
    Object.assign({
      // Hộp Gann: lưới theo các mức 0 / 0,25 / 0,382 / 0,5 / 0,618 / 0,75 / 1 cả giá lẫn thời gian, kèm 2 đường chéo.
      name: 'vstGannBox', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const LV = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
        const X = (t) => c[0].x + (c[1].x - c[0].x) * t, Y = (t) => c[0].y + (c[1].y - c[0].y) * t;
        const figs = [{ type: 'rect', ignoreEvent: true, attrs: { x: Math.min(c[0].x, c[1].x), y: Math.min(c[0].y, c[1].y), width: Math.abs(c[1].x - c[0].x), height: Math.abs(c[1].y - c[0].y) }, styles: { style: 'fill', color: tint(col, '10') } }];
        LV.forEach((lv, k) => {
          const lc = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig([seg({ x: X(lv), y: c[0].y }, { x: X(lv), y: c[1].y }), seg({ x: c[0].x, y: Y(lv) }, { x: c[1].x, y: Y(lv) })], o, { color: lc, style: 'solid' }));
          figs.push(text(X(lv), Math.max(c[0].y, c[1].y) + 3, lvText(lv), lc, { align: 'center', baseline: 'top' }));
          figs.push(text(Math.min(c[0].x, c[1].x) - 3, Y(lv), lvText(lv), lc, { align: 'right', baseline: 'middle' }));
        });
        figs.push(lineFig([seg(c[0], c[1]), seg({ x: c[0].x, y: c[1].y }, { x: c[1].x, y: c[0].y })], o, { style: 'dashed' }));
        return figs;
      },
    }, PT),
    Object.assign({
      // Hình vuông Gann: chia 1/3 – 2/3 theo cả 2 chiều, đường chéo và các tia từ góc điểm 1.
      name: 'vstGannSquare', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const X = (t) => c[0].x + (c[1].x - c[0].x) * t, Y = (t) => c[0].y + (c[1].y - c[0].y) * t;
        const figs = [{ type: 'rect', attrs: { x: Math.min(c[0].x, c[1].x), y: Math.min(c[0].y, c[1].y), width: Math.abs(c[1].x - c[0].x), height: Math.abs(c[1].y - c[0].y) },
          styles: { style: 'stroke_fill', color: tint(col, '10'), borderColor: col, borderSize: sizeOf(o) } }];
        const grid = [];
        [1 / 3, 2 / 3].forEach((t) => { grid.push(seg({ x: X(t), y: c[0].y }, { x: X(t), y: c[1].y }), seg({ x: c[0].x, y: Y(t) }, { x: c[1].x, y: Y(t) })); });
        figs.push(lineFig(grid, o, { style: 'dashed', color: tint(col, '88') }));
        const fan = [seg(c[0], c[1]), seg({ x: c[0].x, y: c[1].y }, { x: c[1].x, y: c[0].y })];
        [0.25, 1 / 3, 0.5, 2 / 3, 0.75].forEach((t) => { fan.push(seg(c[0], { x: c[1].x, y: Y(t) }), seg(c[0], { x: X(t), y: c[1].y })); });
        figs.push(lineFig(fan, o, { color: tint(col, 'cc') }));
        return figs;
      },
    }, PT),
    Object.assign({
      // Quạt Gann: điểm 2 xác định góc 1×1; các tia 1×8 … 8×1 từ điểm 1 kéo tới mép phải.
      name: 'vstGannFan', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, W = p.bounding.width;
        if (c.length < 2) return [];
        const dx = c[1].x - c[0].x, dy = c[1].y - c[0].y;
        const figs = [];
        calc.GANN.forEach((g, k) => {
          // Tia g[0]×g[1] = g[0] / g[1] lần hệ số góc 1×1 (giá theo thời gian).
          const slope = (dy / (dx || 1e-9)) * (g[0] / g[1]);
          const b = { x: c[0].x + dx, y: c[0].y + slope * dx };
          const e = extendTo(c[0], b, W), col = FIB_COLORS[k % FIB_COLORS.length];
          figs.push(lineFig(seg(c[0], e), o, { color: g[0] === g[1] ? colorOf(o) : col, style: 'solid', size: g[0] === g[1] ? sizeOf(o) + 1 : sizeOf(o) }));
          const lx = c[0].x + dx * 1.6, ly = c[0].y + slope * dx * 1.6;
          figs.push(text(lx, ly, g[0] + '×' + g[1], col, { baseline: 'middle' }));
        });
        return figs;
      },
    }, PT),

    // --- Mẫu hình ---
    patternOverlay('vstXabcd', ['X', 'A', 'B', 'C', 'D'], function (c, o) {
      const v = (k) => c[k].y, figs = [];
      if (c.length >= 3) figs.push.apply(figs, ratioLine(c[0], c[2], ratioTxt(calc.legRatio(v(0), v(1), v(1), v(2))), o));
      if (c.length >= 4) figs.push.apply(figs, ratioLine(c[1], c[3], ratioTxt(calc.legRatio(v(1), v(2), v(2), v(3))), o));
      if (c.length >= 5) {
        figs.push.apply(figs, ratioLine(c[2], c[4], ratioTxt(calc.legRatio(v(2), v(3), v(3), v(4))), o));
        figs.push.apply(figs, ratioLine(c[0], c[4], ratioTxt(calc.legRatio(v(0), v(1), v(1), v(4))), o));
      }
      return figs;
    }, (c) => [c.slice(0, 3), c.slice(2, 5)]),
    patternOverlay('vstCypher', ['X', 'A', 'B', 'C', 'D'], function (c, o) {
      const v = (k) => c[k].y, figs = [];
      if (c.length >= 3) figs.push.apply(figs, ratioLine(c[0], c[2], ratioTxt(calc.legRatio(v(0), v(1), v(1), v(2))), o));
      if (c.length >= 4) figs.push.apply(figs, ratioLine(c[1], c[3], ratioTxt(calc.legRatio(v(0), v(1), v(2), v(3))), o));
      if (c.length >= 5) figs.push.apply(figs, ratioLine(c[2], c[4], ratioTxt(calc.legRatio(v(0), v(3), v(3), v(4))), o));
      return figs;
    }, (c) => [c.slice(0, 3), c.slice(2, 5)]),
    patternOverlay('vstAbcd', ['A', 'B', 'C', 'D'], function (c, o) {
      const v = (k) => c[k].y, figs = [];
      if (c.length >= 3) figs.push.apply(figs, ratioLine(c[0], c[2], ratioTxt(calc.legRatio(v(0), v(1), v(1), v(2))), o));
      if (c.length >= 4) figs.push.apply(figs, ratioLine(c[1], c[3], ratioTxt(calc.legRatio(v(1), v(2), v(2), v(3))), o));
      return figs;
    }),
    patternOverlay('vstHeadShoulders', ['', 'Vai trái', '', 'Đầu', '', 'Vai phải', ''], function (c, o, p) {
      if (c.length < 5) return [];
      const a = c[2], b = c[4];
      return [lineFig(seg(a, extendTo(a, b, p.bounding.width)), o, { style: 'dashed', size: sizeOf(o) + 1 }),
        text(b.x + 6, b.y, 'Đường cổ', colorOf(o), { baseline: 'middle' })];
    }, (c) => (c.length >= 5 ? [c.slice(0, Math.min(c.length, 7))] : [])),
    patternOverlay('vstTrianglePattern', ['A', 'B', 'C', 'D'], function (c, o, p) {
      const figs = [], W = p.bounding.width;
      if (c.length >= 3) figs.push(lineFig(seg(c[0], extendTo(c[0], c[2], Math.min(W, c[2].x + (c[2].x - c[0].x)))), o, { style: 'dashed' }));
      if (c.length >= 4) figs.push(lineFig(seg(c[1], extendTo(c[1], c[3], Math.min(W, c[3].x + (c[3].x - c[1].x)))), o, { style: 'dashed' }));
      return figs;
    }, (c) => (c.length >= 4 ? [[c[0], c[2], c[3], c[1]]] : [])),
    patternOverlay('vstThreeDrives', ['', '1', 'A', '2', 'B', '3', ''], function (c, o) {
      const v = (k) => c[k].y, figs = [];
      if (c.length >= 4) figs.push.apply(figs, ratioLine(c[1], c[3], ratioTxt(calc.legRatio(v(1), v(2), v(2), v(3))), o));
      if (c.length >= 6) figs.push.apply(figs, ratioLine(c[3], c[5], ratioTxt(calc.legRatio(v(3), v(4), v(4), v(5))), o));
      return figs;
    }),
    elliott('vstElliottImpulse', ['0', '1', '2', '3', '4', '5']),
    elliott('vstElliottCorrection', ['0', 'A', 'B', 'C']),
    elliott('vstElliottTriangle', ['0', 'A', 'B', 'C', 'D', 'E']),
    elliott('vstElliottDouble', ['0', 'W', 'X', 'Y']),
    elliott('vstElliottTriple', ['0', 'W', 'X', 'Y', 'X', 'Z']),

    // --- Chu kỳ ---
    Object.assign({
      // Đường chu kỳ: kẻ dọc cách đều nhau (khoảng = điểm 1 → 2), lặp tới hết khung.
      name: 'vstCycleLines', totalStep: 3, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding;
        if (c.length < 2) return [];
        const u = c[1].x - c[0].x;
        if (Math.abs(u) < 3) return [];
        const lines = [];
        for (let k = 0, x = c[0].x; k < 400 && x >= -1 && x <= b.width + 1; k++, x = c[0].x + k * u) lines.push(seg({ x: x, y: 0 }, { x: x, y: b.height }));
        return [lineFig(lines, o)];
      },
    }, PT, { needDefaultYAxisFigure: false }),
    Object.assign({
      // Chu kỳ thời gian: chuỗi bán nguyệt nối tiếp, mỗi cái rộng bằng khoảng điểm 1 → 2, cao theo điểm 2.
      name: 'vstTimeCycles', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding, col = colorOf(o);
        if (c.length < 2) return [];
        const u = c[1].x - c[0].x, h = Math.abs(c[1].y - c[0].y) || Math.abs(u) / 2;
        if (Math.abs(u) < 3) return [];
        const up = c[1].y <= c[0].y ? -1 : 1;
        const figs = [lineFig(seg({ x: 0, y: c[0].y }, { x: b.width, y: c[0].y }), o, { style: 'dashed', color: tint(col, '66') })];
        for (let k = 0; k < 200; k++) {
          const x0 = c[0].x + k * u, x1 = x0 + u;
          if (Math.min(x0, x1) > b.width || Math.max(x0, x1) < 0) break;
          const pts = [];
          for (let j = 0; j <= 24; j++) { const t = j / 24; pts.push({ x: x0 + u * t, y: c[0].y + up * h * Math.sin(Math.PI * t) }); }
          figs.push(fillFig(pts, col, '14'));
          figs.push(polyFig(pts, o));
        }
        return figs;
      },
    }, PT),
    Object.assign({
      // Sóng sin: nửa chu kỳ = khoảng điểm 1 → 2, biên độ = chênh lệch giá 2 điểm, lặp tới hết khung.
      name: 'vstSine', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, b = p.bounding;
        if (c.length < 2) return [];
        const u = c[1].x - c[0].x, A = (c[1].y - c[0].y) / 2, mid = (c[0].y + c[1].y) / 2;
        if (Math.abs(u) < 3) return [lineFig(seg(c[0], c[1]), o)];
        const pts = [];
        const k0 = Math.floor((0 - c[0].x) / Math.abs(u)) * Math.abs(u), x0 = Math.min(c[0].x, c[0].x + k0);
        for (let x = Math.max(-2, x0); x <= b.width + 2; x += 3) pts.push({ x: x, y: mid - A * Math.cos((Math.PI * (x - c[0].x)) / u) });
        return pts.length > 1 ? [polyFig(pts, o)] : [];
      },
    }, PT),

    // --- Hình vẽ ---
    Object.assign({
      name: 'vstEllipse', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const pts = calc.ellipse(c[0], c[1]);
        return [{ type: 'polygon', attrs: { coordinates: pts }, styles: { style: 'stroke_fill', color: tint(col, '22'), borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] } }];
      },
    }, PT),
    Object.assign({
      // Hình chữ nhật xoay: cạnh điểm 1 – 2, điểm 3 định bề rộng (vuông góc).
      name: 'vstRotRect', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const dx = c[1].x - c[0].x, dy = c[1].y - c[0].y, L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L, ny = dx / L, d = (c[2].x - c[0].x) * nx + (c[2].y - c[0].y) * ny;
        const pts = [c[0], c[1], { x: c[1].x + nx * d, y: c[1].y + ny * d }, { x: c[0].x + nx * d, y: c[0].y + ny * d }];
        return [{ type: 'polygon', attrs: { coordinates: pts }, styles: { style: 'stroke_fill', color: tint(col, '22'), borderColor: col, borderSize: sizeOf(o), borderStyle: dashOf(o), borderDashedValue: [4, 4] } }];
      },
    }, PT),
    Object.assign({
      // Cung: 2 đầu là điểm 1, 2; đỉnh cung đi qua điểm 3.
      name: 'vstArc', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const m = midPt(c[0], c[1]), q = { x: 2 * c[2].x - m.x, y: 2 * c[2].y - m.y };
        const pts = calc.bezier(c[0], q, c[1]);
        return [fillFig(pts, col, '22'), polyFig(pts, o)];
      },
    }, PT),
    Object.assign({
      // Đường cong: từ điểm 1 tới điểm 2, uốn theo điểm 3.
      name: 'vstCurve', totalStep: 4,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        const m = midPt(c[0], c[1]), q = { x: 2 * c[2].x - m.x, y: 2 * c[2].y - m.y };
        return [polyFig(calc.bezier(c[0], q, c[1]), o)];
      },
    }, PT),
    Object.assign({
      // Đường cong kép (chữ S): từ điểm 1 tới điểm 2, uốn theo điểm 3 rồi điểm 4.
      name: 'vstDoubleCurve', totalStep: 5,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        if (c.length === 2) return [lineFig(seg(c[0], c[1]), o)];
        return [polyFig(calc.bezier(c[0], c[2], c[1], c[3] || c[2]), o)];
      },
    }, PT),
    {
      // Bút đánh dấu: như bút vẽ tự do nhưng nét to, trong suốt.
      name: 'vstHighlighter', totalStep: 2, drawingMode: 'continuous',
      needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        return [{ type: 'line', attrs: { coordinates: c }, styles: { color: tint(colorOf(o) === defaults.color ? '#ffeb3b' : colorOf(o), '66'), size: 8 + 4 * sizeOf(o), style: 'solid', smooth: false, lineCap: 'round', lineJoin: 'round' } }];
      },
    },
    markerOverlay('vstArrowUp', function (c, o) {
      const col = lineStyle(o).color || defaults.up, s = 7 + 2 * sizeOf(o);
      return [{ type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x + s, y: c.y + s }, { x: c.x + s / 2.5, y: c.y + s }, { x: c.x + s / 2.5, y: c.y + 2.4 * s }, { x: c.x - s / 2.5, y: c.y + 2.4 * s }, { x: c.x - s / 2.5, y: c.y + s }, { x: c.x - s, y: c.y + s }] },
        styles: { style: 'fill', color: col } }];
    }),
    markerOverlay('vstArrowDown', function (c, o) {
      const col = lineStyle(o).color || defaults.down, s = 7 + 2 * sizeOf(o);
      return [{ type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x + s, y: c.y - s }, { x: c.x + s / 2.5, y: c.y - s }, { x: c.x + s / 2.5, y: c.y - 2.4 * s }, { x: c.x - s / 2.5, y: c.y - 2.4 * s }, { x: c.x - s / 2.5, y: c.y - s }, { x: c.x - s, y: c.y - s }] },
        styles: { style: 'fill', color: col } }];
    }),
    markerOverlay('vstArrowLeft', function (c, o) {
      const col = lineStyle(o).color || colorOf(o), s = 7 + 2 * sizeOf(o);
      return [{ type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x + s, y: c.y - s }, { x: c.x + s, y: c.y - s / 2.5 }, { x: c.x + 2.4 * s, y: c.y - s / 2.5 }, { x: c.x + 2.4 * s, y: c.y + s / 2.5 }, { x: c.x + s, y: c.y + s / 2.5 }, { x: c.x + s, y: c.y + s }] },
        styles: { style: 'fill', color: col } }];
    }),
    markerOverlay('vstArrowRight', function (c, o) {
      const col = lineStyle(o).color || colorOf(o), s = 7 + 2 * sizeOf(o);
      return [{ type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x - s, y: c.y - s }, { x: c.x - s, y: c.y - s / 2.5 }, { x: c.x - 2.4 * s, y: c.y - s / 2.5 }, { x: c.x - 2.4 * s, y: c.y + s / 2.5 }, { x: c.x - s, y: c.y + s / 2.5 }, { x: c.x - s, y: c.y + s }] },
        styles: { style: 'fill', color: col } }];
    }),
    Object.assign({
      // Mũi tên đánh dấu (như "Arrow Marker" của TradingView): mũi tên đặc to từ điểm 1 tới điểm 2, chữ ở đuôi.
      name: 'vstArrowMarker', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (c.length < 2) return [];
        const dx = c[1].x - c[0].x, dy = c[1].y - c[0].y, L = Math.hypot(dx, dy);
        if (L < 2) return [];
        const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, w = 4 + sizeOf(o) * 2, hl = Math.min(L * 0.45, 10 + w * 2.2), hw = w * 2.4;
        const b = { x: c[1].x - ux * hl, y: c[1].y - uy * hl };
        const P = (q, k) => ({ x: q.x + nx * k, y: q.y + ny * k });
        const figs = [{ type: 'polygon', attrs: { coordinates: [P(c[0], w / 2), P(b, w / 2), P(b, hw / 2), c[1], P(b, -hw / 2), P(b, -w / 2), P(c[0], -w / 2)] }, styles: { style: 'fill', color: col } }];
        const t = textOf(o, '');
        if (t) figs.push(text(c[0].x - ux * 6, c[0].y - uy * 6, t, defaults.text, { event: true, bg: tint(col, '33'), align: ux > 0 ? 'right' : 'left', baseline: uy > 0 ? 'bottom' : 'top', pad: 5 }));
        return figs;
      },
    }, PT),
    markerOverlay('vstFlag', function (c, o) {
      const col = colorOf(o);
      return [lineFig(seg(c, { x: c.x, y: c.y - 28 }), o, { style: 'solid', size: 2 }),
        { type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y - 28 }, { x: c.x + 18, y: c.y - 22 }, { x: c.x, y: c.y - 16 }] }, styles: { style: 'fill', color: col } }];
    }),

    // --- Chữ và ghi chú ---
    markerOverlay('vstNote', function (c, o) {
      const col = colorOf(o);
      return [{ type: 'circle', attrs: { x: c.x, y: c.y - 10, r: 6 }, styles: { style: 'fill', color: col } },
        lineFig(seg({ x: c.x, y: c.y - 4 }, c), o, { style: 'solid', size: 2 }),
        text(c.x + 10, c.y - 10, textOf(o, 'Ghi chú'), defaults.text, { event: true, bg: tint(col, '33'), baseline: 'middle', pad: 6 })];
    }),
    Object.assign({
      // Chú thích có mũi chỉ: điểm 1 = chỗ được chỉ, điểm 2 = hộp chữ.
      name: 'vstCallout', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o);
        if (!c.length) return [];
        const b = c[1] || { x: c[0].x + 40, y: c[0].y - 40 };
        return [lineFig(seg(c[0], b), o), { type: 'circle', attrs: { x: c[0].x, y: c[0].y, r: 3 }, styles: { style: 'fill', color: col } },
          text(b.x, b.y, textOf(o, 'Chú thích'), '#ffffff', { event: true, bg: tint(col, 'dd'), align: 'center', baseline: 'middle', pad: 6, weight: '600' })];
      },
    }, PT),
    markerOverlay('vstPriceLabel', function (c, o, p) {
      const col = colorOf(o), v = valOf(o, 0);
      if (v == null) return [];
      const d = precisionOf(p.chart, o, p.yAxis);
      return [{ type: 'polygon', ignoreEvent: true, attrs: { coordinates: [c, { x: c.x + 8, y: c.y - 9 }, { x: c.x + 8, y: c.y + 9 }] }, styles: { style: 'fill', color: col } },
        text(c.x + 8, c.y, vi(v, d), '#ffffff', { event: true, bg: col, baseline: 'middle', pad: 5, weight: '600' })];
    }),
    Object.assign({
      // Ghi chú giá: đường từ mức giá (điểm 1) tới hộp chữ (điểm 2) ghi giá và nội dung.
      name: 'vstPriceNote', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, col = colorOf(o), v = valOf(o, 0);
        if (!c.length || v == null) return [];
        const b = c[1] || { x: c[0].x + 60, y: c[0].y - 30 };
        const d = precisionOf(p.chart, o, p.yAxis);
        const t = o.extendData && o.extendData.text ? vi(v, d) + ' · ' + o.extendData.text : vi(v, d);
        return [lineFig(seg(c[0], b), o), { type: 'circle', attrs: { x: c[0].x, y: c[0].y, r: 3 }, styles: { style: 'fill', color: col } },
          text(b.x, b.y, t, '#ffffff', { event: true, bg: tint(col, 'dd'), baseline: 'middle', pad: 5 })];
      },
    }, PT),
    markerOverlay('vstSignpost', function (c, o) {
      const col = colorOf(o), top = c.y - 44;
      return [lineFig(seg(c, { x: c.x, y: top }), o, { style: 'solid' }), { type: 'circle', attrs: { x: c.x, y: c.y, r: 3 }, styles: { style: 'fill', color: col } },
        text(c.x, top, textOf(o, 'Mốc'), '#ffffff', { event: true, bg: tint(col, 'dd'), align: 'center', baseline: 'bottom', pad: 6, weight: '600' })];
    }),
    markerOverlay('vstComment', function (c, o) {
      // Bình luận (như "Comment" của TradingView): bong bóng chữ có đuôi chỉ vào điểm chạm.
      const col = colorOf(o), bg = tint(col, 'dd');
      return [{ type: 'polygon', ignoreEvent: true, attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x + 2, y: c.y - 12 }, { x: c.x + 13, y: c.y - 12 }] }, styles: { style: 'fill', color: bg } },
        text(c.x - 2, c.y - 11, textOf(o, 'Bình luận'), '#ffffff', { event: true, bg: bg, baseline: 'bottom', pad: 8, size: 12 })];
    }),
    markerOverlay('vstPin', function (c, o) {
      // Ghim (như "Pin" của TradingView): đầu ghim tròn có kim, chữ (nếu có) trong bong bóng phía trên.
      const col = colorOf(o), r = 7, cy = c.y - 16;
      const figs = [{ type: 'polygon', attrs: { coordinates: [{ x: c.x, y: c.y }, { x: c.x - r * 0.8, y: cy + r * 0.4 }, { x: c.x + r * 0.8, y: cy + r * 0.4 }] }, styles: { style: 'fill', color: col } },
        { type: 'circle', attrs: { x: c.x, y: cy, r: r }, styles: { style: 'fill', color: col } },
        { type: 'circle', attrs: { x: c.x, y: cy, r: 2.5 }, styles: { style: 'fill', color: '#ffffff' } }];
      const t = textOf(o, '');
      if (t) figs.push(text(c.x, cy - r - 4, t, defaults.text, { event: true, bg: tint(col, '33'), align: 'center', baseline: 'bottom', pad: 6 }));
      return figs;
    }),
    markerOverlay('vstEmoji', function (c, o) {
      return [text(c.x, c.y, textOf(o, '⭐'), defaults.text, { event: true, size: 18 + 6 * sizeOf(o), align: 'center', baseline: 'middle', pad: 2 })];
    }),

    // --- Đo và dự báo ---
    Object.assign({
      // Khoảng giá: chênh lệch giá, % và số bước giá giữa 2 điểm.
      name: 'vstPriceRange', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2 || valOf(o, 0) == null || valOf(o, 1) == null) return [];
        const d = precisionOf(p.chart, o, p.yAxis);
        const r = calc.priceRange(valOf(o, 0), valOf(o, 1), Math.pow(10, -d));
        const col = r.diff >= 0 ? defaults.up : defaults.down;
        const x0 = Math.min(c[0].x, c[1].x), x1 = Math.max(c[0].x, c[1].x), cx = (x0 + x1) / 2, up = c[1].y < c[0].y;
        return [
          { type: 'rect', ignoreEvent: true, attrs: { x: x0, y: Math.min(c[0].y, c[1].y), width: x1 - x0, height: Math.abs(c[1].y - c[0].y) }, styles: { style: 'fill', color: tint(col, '22') } },
          lineFig([seg({ x: x0, y: c[0].y }, { x: x1, y: c[0].y }), seg({ x: x0, y: c[1].y }, { x: x1, y: c[1].y }), seg({ x: cx, y: c[0].y }, { x: cx, y: c[1].y })], o, { color: col, style: 'solid' }),
          { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [{ x: cx, y: c[1].y }, { x: cx - 5, y: c[1].y + (up ? 8 : -8) }, { x: cx + 5, y: c[1].y + (up ? 8 : -8) }] }, styles: { style: 'fill', color: col } },
          text(cx, c[1].y + (up ? -6 : 6), signed(r.diff, d) + ' (' + signed(r.pct, 2) + '%)' + (r.ticks != null ? ' · ' + vi(Math.abs(r.ticks), 0) + ' bước' : ''), '#ffffff',
            { bg: tint(col, 'ee'), align: 'center', baseline: up ? 'bottom' : 'top', pad: 5 }),
        ];
      },
    }, PT),
    Object.assign({
      // Dự báo (như "Forecast" của TradingView): từ điểm nguồn tới điểm mục tiêu; nhãn ghi giá mục tiêu, % thay đổi, số nến.
      // Khi đã có nến tới thời điểm mục tiêu: "Đạt" nếu giá chạm mức mục tiêu trong khoảng đó, không thì "Chưa đạt".
      name: 'vstForecast', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (c.length < 2) return [];
        const list = p.chart.getDataList(), i0 = idxOf(p.chart, o.points[0]), i1 = idxOf(p.chart, o.points[1]);
        const v0 = valOf(o, 0), v1 = valOf(o, 1), d = precisionOf(p.chart, o, p.yAxis);
        if (v0 == null || v1 == null) return [];
        const up = v1 >= v0, pct = v0 ? ((v1 - v0) / v0) * 100 : 0;
        let state = null; // null: chưa tới thời điểm mục tiêu
        const a = Math.max(0, Math.min(i0, i1) + 1), b = Math.max(i0, i1);
        if (b < list.length && a <= b) {
          state = false;
          for (let i = a; i <= b; i++) { const k = list[i]; if (k && (up ? k.high >= v1 : k.low <= v1)) { state = true; break; } }
        }
        const col = state == null ? colorOf(o) : state ? defaults.up : defaults.down;
        const bars = Math.abs(i1 - i0);
        return [
          lineFig(seg(c[0], c[1]), o, { color: col, style: 'dashed' }),
          { type: 'circle', ignoreEvent: true, attrs: { x: c[0].x, y: c[0].y, r: 4 }, styles: { style: 'fill', color: colorOf(o) } },
          { type: 'circle', ignoreEvent: true, attrs: { x: c[1].x, y: c[1].y, r: 5 }, styles: { style: 'stroke_fill', color: tint(col, '55'), borderColor: col, borderSize: 2 } },
          text(c[1].x + 8, c[1].y, vi(v1, d) + ' (' + signed(pct, 2) + '%) · ' + bars + ' nến' + (state == null ? '' : state ? ' · Đạt' : ' · Chưa đạt'), '#ffffff',
            { bg: tint(col, 'ee'), baseline: 'middle', pad: 5 }),
        ];
      },
    }, PT),
    Object.assign({
      // Khoảng thời gian: số nến, số ngày, tổng khối lượng giữa 2 điểm.
      name: 'vstDateRange', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points, col = colorOf(o);
        if (c.length < 2) return [];
        const r = calc.dateRange(p.chart.getDataList(), idxOf(p.chart, pts[0]), idxOf(p.chart, pts[1]));
        const y0 = Math.min(c[0].y, c[1].y), y1 = Math.max(c[0].y, c[1].y), cy = (y0 + y1) / 2, right = c[1].x >= c[0].x;
        const days = Math.round(Math.abs(r.days));
        const vol = r.volume >= 1e6 ? vi(r.volume / 1e6, 2) + ' tr' : vi(r.volume, 0);
        return [
          { type: 'rect', ignoreEvent: true, attrs: { x: Math.min(c[0].x, c[1].x), y: y0, width: Math.abs(c[1].x - c[0].x), height: y1 - y0 }, styles: { style: 'fill', color: tint(col, '22') } },
          lineFig([seg({ x: c[0].x, y: y0 }, { x: c[0].x, y: y1 }), seg({ x: c[1].x, y: y0 }, { x: c[1].x, y: y1 }), seg({ x: c[0].x, y: cy }, { x: c[1].x, y: cy })], o, { style: 'solid' }),
          { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [{ x: c[1].x, y: cy }, { x: c[1].x + (right ? -8 : 8), y: cy - 5 }, { x: c[1].x + (right ? -8 : 8), y: cy + 5 }] }, styles: { style: 'fill', color: col } },
          text((c[0].x + c[1].x) / 2, y1 + 6, r.bars + ' nến' + (days ? ', ' + days + ' ngày' : '') + ' · KL ' + vol, '#ffffff', { bg: tint(col, 'ee'), align: 'center', baseline: 'top', pad: 5 }),
        ];
      },
    }, PT),
    Object.assign({
      // Hồ sơ khối lượng vùng chọn (FRVP): các nến giữa 2 điểm, cột mua / bán theo giá, POC, VAH, VAL.
      name: 'vstFrvp', totalStep: 3, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay, pts = o.points;
        if (c.length < 2 || !p.yAxis) return [];
        return profileFigs(p, o, idxOf(p.chart, pts[0]), idxOf(p.chart, pts[1]), Math.min(c[0].x, c[1].x), Math.max(c[0].x, c[1].x));
      },
    }, PT, { needDefaultYAxisFigure: false }),
    Object.assign({
      // Hồ sơ khối lượng neo (như "Anchored Volume Profile" của TradingView): từ nến được chạm tới nến mới nhất, tự kéo dài khi có nến mới.
      name: 'vstAvp', totalStep: 2, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (!c.length || !p.yAxis || !p.xAxis) return [];
        const list = p.chart.getDataList(), i0 = idxOf(p.chart, o.points[0]), i1 = list.length - 1;
        if (i0 < 0 || i0 > i1) return [];
        const xe = p.xAxis.convertToPixel(i1);
        return profileFigs(p, o, i0, i1, Math.min(c[0].x, xe), Math.max(c[0].x, xe, c[0].x + 20));
      },
    }, PT, { needDefaultYAxisFigure: false }),
    {
      // VWAP neo: từ nến được chạm tới nến cuối.
      name: 'vstAnchoredVwap', totalStep: 2, needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: false,
      createPointFigures: function (p) {
        const c = p.coordinates, o = p.overlay;
        if (!c.length || !p.yAxis || !p.xAxis) return [];
        const list = p.chart.getDataList(), i0 = idxOf(p.chart, o.points[0]);
        if (i0 < 0 || i0 >= list.length) return [];
        const vw = calc.anchoredVwap(list, i0);
        const vr = p.chart.getVisibleRange ? p.chart.getVisibleRange() : { from: 0, to: list.length };
        const pts = vw.filter((x) => x.i >= vr.from - 1 && x.i <= vr.to + 1).map((x) => ({ x: p.xAxis.convertToPixel(x.i), y: p.yAxis.convertToPixel(x.v) }));
        const figs = [];
        if (pts.length > 1) figs.push(polyFig(pts, o, { size: sizeOf(o) + 1 }));
        const last = vw[vw.length - 1];
        if (last && pts.length) {
          const d = precisionOf(p.chart, o, p.yAxis), q = pts[pts.length - 1];
          figs.push(text(q.x + 4, q.y, 'VWAP ' + vi(last.v, d), colorOf(o), { baseline: 'middle' }));
        }
        return figs;
      },
    },
  ];
  MORE.forEach((o) => OVERLAYS.push(o));

  OVERLAYS.forEach((o) => KC.registerOverlay(o));

  return {
    calc: calc, defaults: defaults, FIB_LEVELS: FIB_LEVELS, FIB_EXT_LEVELS: FIB_EXT_LEVELS, FIB_TIME: FIB_TIME,
    names: OVERLAYS.map((o) => o.name), _overlays: OVERLAYS,
  };
})();

if (typeof module !== 'undefined') module.exports = VST.chartDraw;
