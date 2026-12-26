// Danh mục chỉ báo của Đồ thị kỹ thuật (dashboard.html) — hàm thuần, không đụng DOM, chạy được cả trong Node để kiểm thử.
// Mỗi chỉ báo: id, tên tiếng Việt, nhóm, khung (overlay = vẽ trên khung giá; không thì khung phụ riêng), tham số chỉnh được,
// các đường vẽ (plots) với màu mặc định, mức kẻ ngang (levels), vùng tô (fills) và hàm calc(dữ liệu nến, tham số) → mảng theo từng nến.
// Một chỉ báo có thể thêm nhiều lần (ví dụ EMA 20 và EMA 50): mỗi lần là một "instance" { uid, id, params, colors, hidden }.
// Công thức tính dùng lại VST.indicators (cùng công thức với trang Backtest), phần còn thiếu viết ở đây.
window.VST = window.VST || {};

VST.chartStudies = (function () {
  const I = () => VST.indicators;
  const nulls = (n) => new Array(n).fill(null);

  // Bảng màu mặc định khi thêm chỉ báo (người dùng đổi được trong ô Cài đặt).
  const PALETTE = ['#2962ff', '#ff6d00', '#43a047', '#e91e63', '#9c27b0', '#00bcd4', '#ffb300', '#795548', '#607d8b'];
  const UP = '#089981', DOWN = '#f23645';

  const CATS = [
    { id: 'super', label: 'Siêu chỉ báo' },
    { id: 'ma', label: 'Trung bình động' },
    { id: 'band', label: 'Dải, kênh và xu hướng' },
    { id: 'osc', label: 'Dao động và động lượng' },
    { id: 'volume', label: 'Khối lượng và dòng tiền' },
    { id: 'vol', label: 'Biến động' },
  ];

  const SOURCES = [
    { value: 'close', label: 'Đóng cửa' }, { value: 'open', label: 'Mở cửa' },
    { value: 'high', label: 'Cao nhất' }, { value: 'low', label: 'Thấp nhất' },
    { value: 'hl2', label: '(C+T)/2' }, { value: 'hlc3', label: '(C+T+Đ)/3' }, { value: 'ohlc4', label: '(M+C+T+Đ)/4' },
  ];

  // Tham số: số (min/max/step) hoặc ô chọn (options).
  const num = (key, label, def, min, max, step) => ({ key: key, label: label, def: def, min: min, max: max, step: step || 1 });
  const pick = (key, label, def, options) => ({ key: key, label: label, def: def, options: options });
  const len = (def, label) => num('len', label || 'Độ dài', def, 1, 500);
  const src = () => pick('src', 'Nguồn giá', 'close', SOURCES);
  const line = (key, title, color, o) => Object.assign({ key: key, title: title, color: color, type: 'line', width: 1 }, o);
  const bar = (key, title, color, down) => ({ key: key, title: title, color: color, down: down || DOWN, type: 'bar' });

  // Dữ liệu nến → các mảng cột.
  function columns(list) {
    const n = list.length;
    const c = { open: new Array(n), high: new Array(n), low: new Array(n), close: new Array(n), volume: new Array(n), time: new Array(n) };
    for (let i = 0; i < n; i++) {
      const d = list[i];
      c.open[i] = +d.open; c.high[i] = +d.high; c.low[i] = +d.low; c.close[i] = +d.close;
      c.volume[i] = +d.volume || 0; c.time[i] = d.timestamp != null ? +d.timestamp : (+d.time || 0) * 1000;
    }
    return c;
  }

  function source(c, s) {
    switch (s) {
      case 'open': return c.open;
      case 'high': return c.high;
      case 'low': return c.low;
      case 'hl2': return c.close.map((_, i) => (c.high[i] + c.low[i]) / 2);
      case 'hlc3': return c.close.map((v, i) => (c.high[i] + c.low[i] + v) / 3);
      case 'ohlc4': return c.close.map((v, i) => (c.open[i] + c.high[i] + c.low[i] + v) / 4);
      default: return c.close;
    }
  }

  // ---------- Công thức bổ sung (VST.indicators chưa có) ----------

  function vwma(values, volume, p) {
    const out = nulls(values.length);
    let sv = 0, s = 0;
    for (let i = 0; i < values.length; i++) {
      sv += values[i] * volume[i]; s += volume[i];
      if (i >= p) { sv -= values[i - p] * volume[i - p]; s -= volume[i - p]; }
      if (i >= p - 1) out[i] = s > 0 ? sv / s : values[i];
    }
    return out;
  }

  function dema(values, p) {
    const e1 = I().ema(values, p), e2 = I().ema(e1, p);
    return e1.map((v, i) => (v != null && e2[i] != null ? 2 * v - e2[i] : null));
  }

  function tema(values, p) {
    const e1 = I().ema(values, p), e2 = I().ema(e1, p), e3 = I().ema(e2, p);
    return e1.map((v, i) => (v != null && e2[i] != null && e3[i] != null ? 3 * v - 3 * e2[i] + e3[i] : null));
  }

  // RMA (trung bình Wilder) cho mảng có thể bắt đầu bằng null.
  function shift(values, k) {
    const n = values.length, out = nulls(n);
    for (let i = 0; i < n; i++) { const j = i - k; if (j >= 0 && j < n) out[i] = values[j]; }
    return out;
  }

  // Khóa kỳ theo giờ Việt Nam: 'session' = ngày, 'week' = tuần (thứ Hai), 'month', 'quarter', 'year'.
  function periodKey(ms, anchor) {
    const d = new Date(ms + 7 * 3600 * 1000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    if (anchor === 'year') return y;
    if (anchor === 'quarter') return y * 10 + Math.floor(m / 3);
    if (anchor === 'month') return y * 100 + m;
    const day = Math.floor(d.getTime() / 86400000);
    if (anchor === 'week') return day - ((d.getUTCDay() + 6) % 7);
    return day;
  }

  function anchoredVwap(c, anchor) {
    const n = c.close.length, out = nulls(n);
    let key = null, pv = 0, v = 0;
    for (let i = 0; i < n; i++) {
      const k = periodKey(c.time[i], anchor);
      if (k !== key) { key = k; pv = 0; v = 0; }
      const tp = (c.high[i] + c.low[i] + c.close[i]) / 3;
      pv += tp * c.volume[i]; v += c.volume[i];
      out[i] = v > 0 ? pv / v : tp;
    }
    return out;
  }

  // Khoảng cách điển hình giữa 2 nến (ms) → chọn kỳ cho Pivot / VWAP "Tự động".
  function barSpacing(time) {
    const d = [];
    for (let i = Math.max(1, time.length - 50); i < time.length; i++) d.push(time[i] - time[i - 1]);
    d.sort((a, b) => a - b);
    return d.length ? d[d.length >> 1] : 86400000;
  }

  function autoPeriod(time) {
    const s = barSpacing(time);
    if (s < 20 * 3600000) return 'session';
    if (s < 4 * 86400000) return 'month';
    return 'year';
  }

  // Pivot chuẩn (Floor) tính từ cao/thấp/đóng của kỳ trước, giữ nguyên trong cả kỳ hiện tại.
  function pivots(c, period) {
    const n = c.close.length;
    const keys = ['p', 'r1', 's1', 'r2', 's2', 'r3', 's3'];
    const out = {};
    keys.forEach((k) => { out[k] = nulls(n); });
    const anchor = period === 'auto' ? autoPeriod(c.time) : period;
    let key = null, H = -Infinity, L = Infinity, C = null, cur = null;
    for (let i = 0; i < n; i++) {
      const k = periodKey(c.time[i], anchor);
      if (k !== key) {
        if (key !== null && C != null) {
          const p = (H + L + C) / 3;
          cur = { p: p, r1: 2 * p - L, s1: 2 * p - H, r2: p + (H - L), s2: p - (H - L), r3: H + 2 * (p - L), s3: L - 2 * (H - p) };
        }
        key = k; H = -Infinity; L = Infinity;
      }
      H = Math.max(H, c.high[i]); L = Math.min(L, c.low[i]); C = c.close[i];
      if (cur) keys.forEach((kk) => { out[kk][i] = cur[kk]; });
    }
    return out;
  }

  // ZigZag: nối các đỉnh/đáy đảo chiều ít nhất `dev` %. Giá trị giữa 2 điểm nội suy tuyến tính (vẽ thành đường gấp khúc).
  function zigzag(high, low, dev) {
    const n = high.length, out = nulls(n);
    const piv = zigzagPivots(high, low, dev);
    for (let k = 1; k < piv.length; k++) {
      const a = piv[k - 1], b = piv[k];
      for (let i = a.i; i <= b.i; i++) out[i] = b.i === a.i ? b.v : a.v + ((b.v - a.v) * (i - a.i)) / (b.i - a.i);
    }
    return out;
  }

  // Các điểm xoay của ZigZag [{ i, v }]: điểm cuối là cực trị của nhịp đang chạy (chưa xác nhận).
  function zigzagPivots(high, low, dev) {
    const n = high.length;
    if (n < 2) return [];
    const r = dev / 100;
    const piv = [];
    let dir = 0, hiI = 0, loI = 0, ext = 0, extV = null;
    for (let i = 1; i < n; i++) {
      if (dir === 0) {
        if (high[i] > high[hiI]) hiI = i;
        if (low[i] < low[loI]) loI = i;
        if (hiI > loI && high[hiI] >= low[loI] * (1 + r)) { piv.push({ i: loI, v: low[loI] }); dir = 1; ext = hiI; extV = high[hiI]; }
        else if (loI > hiI && low[loI] <= high[hiI] * (1 - r)) { piv.push({ i: hiI, v: high[hiI] }); dir = -1; ext = loI; extV = low[loI]; }
      } else if (dir === 1) {
        if (high[i] > extV) { ext = i; extV = high[i]; }
        else if (low[i] <= extV * (1 - r)) { piv.push({ i: ext, v: extV }); dir = -1; ext = i; extV = low[i]; }
      } else {
        if (low[i] < extV) { ext = i; extV = low[i]; }
        else if (high[i] >= extV * (1 + r)) { piv.push({ i: ext, v: extV }); dir = 1; ext = i; extV = high[i]; }
      }
    }
    if (dir !== 0) piv.push({ i: ext, v: extV });
    return piv;
  }

  function momentum(values, p) {
    return values.map((v, i) => (i >= p ? v - values[i - p] : null));
  }

  function awesome(c, fast, slow) {
    const hl2 = source(c, 'hl2');
    const a = I().sma(hl2, fast), b = I().sma(hl2, slow);
    return a.map((v, i) => (v != null && b[i] != null ? v - b[i] : null));
  }

  function pvt(close, volume) {
    const out = nulls(close.length);
    let s = 0;
    for (let i = 0; i < close.length; i++) {
      if (i > 0 && close[i - 1]) s += ((close[i] - close[i - 1]) / close[i - 1]) * volume[i];
      out[i] = s;
    }
    return out;
  }

  // Dấu cột histogram: 1 tăng / −1 giảm. MACD tô 4 màu như thường gặp: dương tăng, dương giảm, âm giảm, âm tăng.
  const sign = (v) => (v == null ? 0 : v >= 0 ? 1 : -1);

  // ---------- Siêu chỉ báo: hồ sơ khối lượng / TPO theo phiên, dải băng MA, bong bóng, Squeeze ----------

  // Chia danh sách nến thành các phiên liên tiếp theo kỳ (ngày / tuần / tháng / quý / năm, giờ Việt Nam) → [[đầu, cuối]].
  function sessionRanges(time, anchor) {
    const out = [];
    let key = null;
    for (let i = 0; i < time.length; i++) {
      const k = periodKey(time[i], anchor);
      if (k !== key) { out.push([i, i]); key = k; } else out[out.length - 1][1] = i;
    }
    return out;
  }

  // Kỳ của hồ sơ theo phiên: "Tự động" = ngày với khung trong ngày, tháng với khung ngày, năm với khung tuần / tháng.
  function profilePeriod(time, period) {
    if (period && period !== 'auto') return period;
    const s = barSpacing(time);
    if (s < 20 * 3600000) return 'session';
    if (s < 4 * 86400000) return 'month';
    return 'year';
  }

  // Vùng giá trị: mở rộng từ hàng POC sang phía có giá trị lớn hơn cho tới khi đủ `pct` % tổng.
  function valueArea(tot, poc, pct) {
    const sum = tot.reduce((a, b) => a + b, 0);
    let lo = poc, hi = poc, acc = tot[poc] || 0;
    const need = sum * pct / 100;
    while (acc < need && (lo > 0 || hi < tot.length - 1)) {
      const up = hi < tot.length - 1 ? tot[hi + 1] : -1, dn = lo > 0 ? tot[lo - 1] : -1;
      if (up >= dn) { hi++; acc += up; } else { lo--; acc += dn; }
    }
    return { lo: lo, hi: hi };
  }

  // Hàng có giá trị lớn nhất; bằng nhau thì lấy hàng gần giữa hồ sơ hơn (như TradingView).
  function argmaxMid(tot) {
    let k = 0;
    const mid = (tot.length - 1) / 2;
    for (let r = 1; r < tot.length; r++) {
      if (tot[r] > tot[k] || (tot[r] === tot[k] && Math.abs(r - mid) < Math.abs(k - mid))) k = r;
    }
    return k;
  }

  function priceGrid(c, from, to, rows) {
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i <= to; i++) { if (c.low[i] < lo) lo = c.low[i]; if (c.high[i] > hi) hi = c.high[i]; }
    if (!isFinite(lo) || !isFinite(hi)) return null;
    if (!(hi > lo)) { const d = Math.abs(lo) * 0.001 || 0.001; lo -= d; hi += d; }
    return { lo: lo, step: (hi - lo) / rows, rows: rows };
  }
  const rowOf = (g, v) => Math.max(0, Math.min(g.rows - 1, Math.floor((v - g.lo) / g.step)));

  // Hồ sơ khối lượng của nến from..to: khối lượng mỗi nến chia đều cho các hàng giá nó đi qua (cao → thấp),
  // tách mua (nến tăng) / bán (nến giảm). Trả hàng POC (khối lượng lớn nhất) và vùng giá trị `va` %.
  function volumeProfile(c, from, to, rows, va) {
    const g = priceGrid(c, from, to, rows);
    if (!g) return null;
    const up = new Array(rows).fill(0), down = new Array(rows).fill(0), tot = new Array(rows).fill(0);
    for (let i = from; i <= to; i++) {
      const a = rowOf(g, c.low[i]), b = rowOf(g, c.high[i]);
      const share = (c.volume[i] || 0) / (b - a + 1);
      const arr = c.close[i] >= c.open[i] ? up : down;
      for (let r = a; r <= b; r++) { arr[r] += share; tot[r] += share; }
    }
    const poc = argmaxMid(tot);
    const v = valueArea(tot, poc, va == null ? 70 : va);
    return {
      lo: g.lo, step: g.step, rows: rows, up: up, down: down, tot: tot, poc: poc, vaLo: v.lo, vaHi: v.hi,
      pocPrice: g.lo + (poc + 0.5) * g.step, vah: g.lo + (v.hi + 1) * g.step, val: g.lo + v.lo * g.step,
    };
  }

  // TPO (Market Profile) của nến from..to: mỗi khung con (bracket) là một chữ A, B, C…; mỗi hàng giá giữ danh sách khung con
  // mà giá đi qua. bracket(i) = số thứ tự khung con của nến i (tăng dần). POC = hàng nhiều chữ nhất, vùng giá trị theo số chữ.
  function tpoProfile(c, from, to, rows, bracket, va) {
    const g = priceGrid(c, from, to, rows);
    if (!g) return null;
    const cells = [];
    for (let r = 0; r < rows; r++) cells.push([]);
    let nb = 0;
    for (let i = from; i <= to; i++) {
      const b = bracket(i);
      nb = Math.max(nb, b + 1);
      const r0 = rowOf(g, c.low[i]), r1 = rowOf(g, c.high[i]);
      for (let r = r0; r <= r1; r++) { const row = cells[r]; if (row[row.length - 1] !== b) row.push(b); }
    }
    const tot = cells.map((x) => x.length);
    const poc = argmaxMid(tot);
    const v = valueArea(tot, poc, va == null ? 70 : va);
    // Giá mở cửa / đóng cửa của phiên để đánh dấu như TradingView.
    return {
      lo: g.lo, step: g.step, rows: rows, cells: cells, brackets: nb, poc: poc, vaLo: v.lo, vaHi: v.hi,
      pocPrice: g.lo + (poc + 0.5) * g.step, vah: g.lo + (v.hi + 1) * g.step, val: g.lo + v.lo * g.step,
      open: c.open[from], close: c.close[to],
    };
  }

  // Chữ của khung con thứ k: A…Z rồi a…z, lặp lại.
  function tpoLetter(k) {
    const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    return L[((k % L.length) + L.length) % L.length];
  }

  // Các phiên TPO trên toàn bộ nến. Khung trong ngày: khung con dài `bracket` phút (đánh số liên tục, bỏ giờ nghỉ trưa);
  // khung ngày trở lên: mỗi nến là một khung con trong tháng (hoặc năm).
  function tpoSessions(c, p, from, to) {
    const anchor = profilePeriod(c.time, p.period);
    const spacing = barSpacing(c.time);
    const ms = Math.max(spacing, (p.bracket || 30) * 60000);
    const intraday = spacing < 20 * 3600000;
    const out = [];
    sessionRanges(c.time, anchor).forEach(function (r) {
      if (from != null && (r[1] < from || r[0] > to)) return;
      let key = null, k = -1;
      const map = {};
      for (let i = r[0]; i <= r[1]; i++) {
        const kk = intraday ? Math.floor((c.time[i] - c.time[r[0]]) / ms) : i;
        if (kk !== key) { key = kk; k++; }
        map[i] = k;
      }
      const prof = tpoProfile(c, r[0], r[1], p.rows, (i) => map[i], p.va);
      if (prof) out.push({ from: r[0], to: r[1], prof: prof });
    });
    return out;
  }

  function profileSessions(c, p, from, to) {
    const anchor = profilePeriod(c.time, p.period);
    const out = [];
    sessionRanges(c.time, anchor).forEach(function (r) {
      if (from != null && (r[1] < from || r[0] > to)) return;
      const prof = volumeProfile(c, r[0], r[1], p.rows, p.va);
      if (prof) out.push({ from: r[0], to: r[1], prof: prof });
    });
    return out;
  }

  // Giá trị VAH / POC / VAL của phiên chứa từng nến (để hiện số trên nhãn chỉ báo và trục giá).
  function sessionLevels(n, sessions) {
    const o = { vah: nulls(n), poc: nulls(n), val: nulls(n) };
    sessions.forEach(function (s) {
      for (let i = s.from; i <= s.to; i++) { o.vah[i] = s.prof.vah; o.poc[i] = s.prof.pocPrice; o.val[i] = s.prof.val; }
    });
    return o;
  }

  // Độ dài các đường của dải băng MA: từ `start`, mỗi đường cách nhau `step`, `count` đường (tối đa 12).
  function ribbonLengths(p) {
    const n = Math.max(2, Math.min(12, p.count | 0));
    const out = [];
    for (let k = 0; k < n; k++) out.push(Math.max(1, Math.round(p.start + k * p.step)));
    return out;
  }

  // Fibonacci tự động: 2 điểm xoay ZigZag cuối cùng (điểm cuối = cực trị nhịp đang chạy). Null nếu chưa đủ.
  function autoFib(high, low, dev) {
    const piv = zigzagPivots(high, low, dev);
    if (piv.length < 2) return null;
    return { a: piv[piv.length - 2], b: piv[piv.length - 1] };
  }

  // Các "bong bóng" của dao động quanh mức giữa: mỗi đoạn giữa hai lần cắt mức giữa là một bong bóng,
  // cao bằng điểm xa nhất, đậm nhạt theo khối lượng trung bình của đoạn so với cả chuỗi.
  function bubbles(values, volume, mid) {
    const out = [];
    let cur = null;
    let vs = 0, vn = 0;
    for (let i = 0; i < values.length; i++) { if (values[i] != null) { vs += volume[i] || 0; vn++; } }
    const avg = vn ? vs / vn : 0;
    const close = function () {
      if (!cur) return;
      cur.vol = cur.n ? cur.vsum / cur.n : 0;
      cur.weight = avg > 0 ? Math.max(0.25, Math.min(2.5, cur.vol / avg)) : 1;
      delete cur.vsum; delete cur.n;
      out.push(cur);
    };
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v == null) continue;
      const side = v >= mid ? 1 : -1;
      if (!cur || cur.side !== side) {
        close();
        cur = { side: side, from: i, to: i, peak: v, peakI: i, vsum: 0, n: 0 };
      }
      cur.to = i;
      cur.vsum += volume[i] || 0; cur.n++;
      if (side > 0 ? v > cur.peak : v < cur.peak) { cur.peak = v; cur.peakI = i; }
    }
    close();
    return out;
  }

  // Giá trị cuối của đường hồi quy tuyến tính `len` phần tử gần nhất (như linreg(x, len, 0) của Pine).
  function linregValue(values, len) {
    const n = values.length, out = nulls(n);
    for (let i = len - 1; i < n; i++) {
      let sx = 0, sy = 0, sxy = 0, sxx = 0, ok = true;
      for (let k = 0; k < len; k++) {
        const y = values[i - len + 1 + k];
        if (y == null) { ok = false; break; }
        sx += k; sy += y; sxy += k * y; sxx += k * k;
      }
      if (!ok) continue;
      const d = len * sxx - sx * sx;
      const b = d ? (len * sxy - sx * sy) / d : 0;
      const a = (sy - b * sx) / len;
      out[i] = a + b * (len - 1);
    }
    return out;
  }

  // Squeeze Momentum (theo ý tưởng của LazyBear): "nén" khi dải Bollinger nằm trong kênh Keltner;
  // động lượng = hồi quy của giá − trung bình (giữa kênh Donchian, SMA).
  function squeeze(c, p) {
    const n = c.close.length;
    const bb = I().bollinger(c.close, p.len, p.bb);
    const ma = I().sma(c.close, p.len);
    const tr = c.close.map((_, i) => (i ? Math.max(c.high[i] - c.low[i], Math.abs(c.high[i] - c.close[i - 1]), Math.abs(c.low[i] - c.close[i - 1])) : c.high[i] - c.low[i]));
    const rng = I().sma(tr, p.len);
    const hh = I().highest(c.high, p.len), ll = I().lowest(c.low, p.len);
    const src = c.close.map((v, i) => (hh[i] != null && ll[i] != null && ma[i] != null ? v - ((hh[i] + ll[i]) / 2 + ma[i]) / 2 : null));
    const mom = linregValue(src, p.len);
    const sq = nulls(n), sqS = nulls(n), momS = nulls(n);
    for (let i = 0; i < n; i++) {
      if (bb.upper[i] != null && ma[i] != null && rng[i] != null) {
        const ku = ma[i] + p.kc * rng[i], kl = ma[i] - p.kc * rng[i];
        sq[i] = 0;
        sqS[i] = bb.lower[i] > kl && bb.upper[i] < ku ? -1 : 1; // −1 = đang nén (chấm đỏ)
      }
      if (mom[i] != null) {
        const d = mom[i] >= 0 ? 1 : -1, prev = mom[i - 1];
        momS[i] = prev != null && Math.abs(mom[i]) < Math.abs(prev) ? 2 * d : d;
      }
    }
    return { mom: mom, _s_mom: momS, sq: sq, _s_sq: sqS };
  }

  const PERIODS = [
    { value: 'auto', label: 'Tự động' }, { value: 'session', label: 'Ngày' }, { value: 'week', label: 'Tuần' },
    { value: 'month', label: 'Tháng' }, { value: 'quarter', label: 'Quý' }, { value: 'year', label: 'Năm' },
  ];
  const ONOFF = [{ value: 'on', label: 'Bật' }, { value: 'off', label: 'Tắt' }];

  const SUPER = [
    {
      id: 'tpo', name: 'TPO – Market Profile', short: 'TPO', cat: 'super', overlay: true, custom: 'tpo',
      desc: 'market profile time price opportunity chu thoi gian vung gia tri vah poc val',
      params: [pick('period', 'Phiên', 'auto', PERIODS), num('bracket', 'Khung con (phút, khung trong ngày)', 30, 1, 240),
        num('rows', 'Số hàng giá mỗi phiên', 24, 6, 120), num('va', 'Vùng giá trị %', 70, 10, 100),
        pick('letters', 'Hiện chữ', 'on', ONOFF)],
      plots: [line('vah', 'VAH', '#26a69a'), line('poc', 'POC', '#ff5252', { width: 2 }), line('val', 'VAL', '#26a69a')],
      calc: (c, p) => sessionLevels(c.close.length, tpoSessions(c, p)),
    },
    {
      id: 'svp', name: 'Hồ sơ khối lượng theo phiên', short: 'HSKL', cat: 'super', overlay: true, custom: 'svp',
      desc: 'session volume profile ho so khoi luong theo phien vah poc val',
      params: [pick('period', 'Phiên', 'auto', PERIODS), num('rows', 'Số hàng giá mỗi phiên', 24, 6, 120),
        num('width', 'Độ rộng % phiên', 70, 10, 100), num('va', 'Vùng giá trị %', 70, 10, 100)],
      plots: [line('vah', 'VAH', '#2962ff'), line('poc', 'POC', '#fb8c00', { width: 2 }), line('val', 'VAL', '#2962ff')],
      calc: (c, p) => sessionLevels(c.close.length, profileSessions(c, p)),
    },
    {
      id: 'ribbon', name: 'Dải băng MA + Fibonacci tự động', short: 'Dải băng MA', cat: 'super', overlay: true, custom: 'ribbon',
      desc: 'ma ribbon moving average day bang trung binh fibonacci tu dong auto fib',
      params: [pick('type', 'Loại MA', 'ema', [{ value: 'ema', label: 'EMA' }, { value: 'sma', label: 'SMA' }]),
        num('start', 'Độ dài đầu', 8, 1, 200), num('step', 'Bước', 8, 1, 100), num('count', 'Số đường', 8, 2, 12),
        pick('fib', 'Fibonacci tự động', 'on', ONOFF), num('dev', 'Độ lệch ZigZag %', 5, 0.5, 50, 0.1)],
      plots: [line('f', 'Nhanh', '#e040fb'), line('s', 'Chậm', '#2979ff')],
      calc: (c, p) => {
        const L = ribbonLengths(p), fn = p.type === 'sma' ? I().sma : I().ema, n = c.close.length;
        const o = {};
        L.forEach((len, k) => { o[k === 0 ? 'f' : k === L.length - 1 ? 's' : 'e' + k] = fn(c.close, len); });
        if (p.fib === 'on') {
          const piv = nulls(n);
          zigzagPivots(c.high, c.low, p.dev).forEach((x) => { piv[x.i] = x.v; });
          o.piv = piv;
        }
        return o;
      },
    },
    {
      id: 'bubble', name: 'Dao động bong bóng (RSI)', short: 'Bong bóng', cat: 'super', custom: 'bubble',
      desc: 'bubble oscillator bong bong rsi chu ky khoi luong',
      params: [len(14), src(), num('smooth', 'Làm mượt', 3, 1, 50)],
      plots: [line('v', 'Dao động', '#26c6da', { width: 2 })],
      levels: [70, 50, 30], min: 0, max: 100,
      calc: (c, p) => {
        const r = I().rsi(source(c, p.src), p.len);
        return { v: p.smooth > 1 ? I().smaSkip(r, p.smooth) : r };
      },
    },
    {
      id: 'sqz', name: 'Squeeze Momentum (nén biến động)', short: 'Squeeze', cat: 'super', desc: 'squeeze momentum lazybear ttm nen bien dong bollinger keltner',
      params: [len(20), num('bb', 'Hệ số Bollinger', 2, 0.1, 10, 0.1), num('kc', 'Hệ số Keltner', 1.5, 0.1, 10, 0.1)],
      plots: [bar('mom', 'Động lượng', '#26a69a', '#ef5350'), { key: 'sq', title: 'Nén', color: '#43a047', down: '#f23645', type: 'circle' }],
      levels: [0],
      calc: (c, p) => squeeze(c, p),
    },
  ];

  // ---------- Danh mục ----------

  const maStudy = (id, name, short, fn, def, desc) => ({
    id: id, name: name, short: short, cat: 'ma', overlay: true, desc: desc,
    params: [len(def), src()],
    plots: [line('v', short, PALETTE[0])],
    calc: (c, p) => ({ v: fn(source(c, p.src), p.len, c) }),
  });

  const LIST = [
    maStudy('sma', 'Đường trung bình đơn giản (MA)', 'MA', (v, p) => I().sma(v, p), 20, 'SMA, đường trung bình động'),
    maStudy('ema', 'Đường trung bình hàm mũ (EMA)', 'EMA', (v, p) => I().ema(v, p), 20, 'exponential moving average'),
    maStudy('wma', 'Đường trung bình có trọng số (WMA)', 'WMA', (v, p) => I().wma(v, p), 20, 'weighted'),
    maStudy('hma', 'Đường trung bình Hull (HMA)', 'HMA', (v, p) => I().hma(v, p), 9, 'hull'),
    maStudy('dema', 'EMA kép (DEMA)', 'DEMA', dema, 20, 'double exponential trung bình'),
    maStudy('tema', 'EMA ba lần (TEMA)', 'TEMA', tema, 20, 'triple exponential trung bình'),
    maStudy('vwma', 'Trung bình theo khối lượng (VWMA)', 'VWMA', (v, p, c) => vwma(v, c.volume, p), 20, 'volume weighted moving average'),
    {
      id: 'kama', name: 'Trung bình thích ứng Kaufman (KAMA)', short: 'KAMA', cat: 'ma', overlay: true, desc: 'kaufman adaptive',
      params: [len(10), num('fast', 'Nhanh', 2, 1, 50), num('slow', 'Chậm', 30, 2, 200)],
      plots: [line('v', 'KAMA', PALETTE[5])],
      calc: (c, p) => ({ v: I().kama(c.close, p.len, p.fast, p.slow) }),
    },
    {
      id: 'vwap', name: 'Giá trung bình theo khối lượng (VWAP)', short: 'VWAP', cat: 'ma', overlay: true,
      desc: 'vwap neo theo phiên tuần tháng',
      params: [pick('anchor', 'Neo theo', 'session', [
        { value: 'session', label: 'Phiên (ngày)' }, { value: 'week', label: 'Tuần' }, { value: 'month', label: 'Tháng' },
        { value: 'quarter', label: 'Quý' }, { value: 'year', label: 'Năm' },
      ])],
      plots: [line('v', 'VWAP', '#2196f3', { width: 2 })],
      calc: (c, p) => ({ v: anchoredVwap(c, p.anchor) }),
    },
    {
      id: 'boll', name: 'Dải Bollinger (BB)', short: 'BB', cat: 'band', overlay: true, desc: 'bollinger bands',
      params: [len(20), num('mult', 'Độ lệch chuẩn', 2, 0.1, 10, 0.1), src()],
      plots: [line('upper', 'Trên', '#2196f3'), line('mid', 'Giữa', '#ff6d00'), line('lower', 'Dưới', '#2196f3')],
      fills: [{ a: 'upper', b: 'lower', color: '#2196f3' }],
      calc: (c, p) => { const b = I().bollinger(source(c, p.src), p.len, p.mult); return { upper: b.upper, mid: b.mid, lower: b.lower }; },
    },
    {
      id: 'keltner', name: 'Kênh Keltner (KC)', short: 'KC', cat: 'band', overlay: true, desc: 'keltner channel',
      params: [len(20), num('mult', 'Hệ số ATR', 2, 0.1, 10, 0.1), num('atr', 'Độ dài ATR', 10, 1, 200)],
      plots: [line('upper', 'Trên', '#2196f3'), line('mid', 'Giữa', '#2196f3', { dash: true }), line('lower', 'Dưới', '#2196f3')],
      fills: [{ a: 'upper', b: 'lower', color: '#2196f3' }],
      calc: (c, p) => { const k = I().keltner(c.high, c.low, c.close, p.len, p.mult, p.atr); return { upper: k.upper, mid: k.mid, lower: k.lower }; },
    },
    {
      id: 'donchian', name: 'Kênh Donchian (DC)', short: 'DC', cat: 'band', overlay: true, desc: 'donchian channel',
      params: [len(20)],
      plots: [line('upper', 'Trên', '#2962ff'), line('mid', 'Giữa', '#ff6d00'), line('lower', 'Dưới', '#2962ff')],
      fills: [{ a: 'upper', b: 'lower', color: '#2962ff' }],
      calc: (c, p) => {
        const h = I().highest(c.high, p.len), l = I().lowest(c.low, p.len);
        return { upper: h, lower: l, mid: h.map((v, i) => (v != null && l[i] != null ? (v + l[i]) / 2 : null)) };
      },
    },
    {
      id: 'envelope', name: 'Dải bao (Envelope)', short: 'ENV', cat: 'band', overlay: true, desc: 'envelope',
      params: [len(20), num('pct', 'Phần trăm', 2.5, 0.1, 50, 0.1)],
      plots: [line('upper', 'Trên', '#2962ff'), line('mid', 'Giữa', '#ff6d00'), line('lower', 'Dưới', '#2962ff')],
      calc: (c, p) => {
        const m = I().sma(c.close, p.len), k = p.pct / 100;
        return { mid: m, upper: m.map((v) => (v == null ? null : v * (1 + k))), lower: m.map((v) => (v == null ? null : v * (1 - k))) };
      },
    },
    {
      id: 'ichimoku', name: 'Mây Ichimoku', short: 'Ichimoku', cat: 'band', overlay: true, desc: 'ichimoku kinko hyo',
      params: [num('tenkan', 'Tenkan', 9, 1, 200), num('kijun', 'Kijun', 26, 1, 200), num('spanB', 'Senkou B', 52, 1, 400), num('shift', 'Độ dời', 26, 0, 200)],
      plots: [line('tenkan', 'Tenkan', '#2962ff'), line('kijun', 'Kijun', '#b71c1c'), line('chikou', 'Chikou', '#43a047'),
        line('spanA', 'Senkou A', '#4caf50'), line('spanB', 'Senkou B', '#f44336')],
      fills: [{ a: 'spanA', b: 'spanB', color: '#4caf50', down: '#f44336' }],
      calc: (c, p) => {
        const r = I().ichimoku(c.high, c.low, p.tenkan, p.kijun, p.spanB, p.shift);
        return { tenkan: r.tenkan, kijun: r.kijun, spanA: r.spanA, spanB: r.spanB, chikou: shift(c.close, -p.shift) };
      },
    },
    {
      id: 'psar', name: 'Parabolic SAR', short: 'SAR', cat: 'band', overlay: true, desc: 'parabolic stop and reverse',
      params: [num('step', 'Bước', 0.02, 0.001, 1, 0.001), num('max', 'Tối đa', 0.2, 0.01, 1, 0.01)],
      plots: [{ key: 'v', title: 'SAR', color: UP, down: DOWN, type: 'circle' }],
      calc: (c, p) => { const r = I().psar(c.high, c.low, p.step, p.max); return { v: r.sar, _s_v: r.dir }; },
    },
    {
      id: 'supertrend', name: 'Supertrend', short: 'ST', cat: 'band', overlay: true, desc: 'super trend atr',
      params: [len(10, 'Độ dài ATR'), num('mult', 'Hệ số', 3, 0.1, 20, 0.1)],
      plots: [line('up', 'Tăng', UP, { width: 2 }), line('down', 'Giảm', DOWN, { width: 2 })],
      calc: (c, p) => {
        const r = I().supertrend(c.high, c.low, c.close, p.len, p.mult);
        return { up: r.line.map((v, i) => (r.dir[i] === 1 ? v : null)), down: r.line.map((v, i) => (r.dir[i] === -1 ? v : null)) };
      },
    },
    {
      id: 'pivot', name: 'Điểm xoay chuẩn (Pivot Points)', short: 'Pivot', cat: 'band', overlay: true, desc: 'pivot points standard hỗ trợ kháng cự',
      params: [pick('period', 'Kỳ', 'auto', [
        { value: 'auto', label: 'Tự động' }, { value: 'session', label: 'Ngày' }, { value: 'week', label: 'Tuần' },
        { value: 'month', label: 'Tháng' }, { value: 'quarter', label: 'Quý' }, { value: 'year', label: 'Năm' },
      ])],
      plots: [line('p', 'P', '#ff6d00'), line('r1', 'R1', DOWN), line('s1', 'S1', UP), line('r2', 'R2', DOWN, { dash: true }),
        line('s2', 'S2', UP, { dash: true }), line('r3', 'R3', DOWN, { dash: true }), line('s3', 'S3', UP, { dash: true })],
      calc: (c, p) => pivots(c, p.period),
    },
    {
      id: 'zigzag', name: 'ZigZag', short: 'ZZ', cat: 'band', overlay: true, desc: 'zig zag đỉnh đáy',
      params: [num('dev', 'Độ lệch %', 5, 0.1, 50, 0.1)],
      plots: [line('v', 'ZZ', '#ff9800', { width: 2 })],
      calc: (c, p) => ({ v: zigzag(c.high, c.low, p.dev) }),
    },
    {
      id: 'vp', name: 'Hồ sơ khối lượng (Volume profile)', short: 'VP', cat: 'volume', overlay: true, custom: 'vp',
      desc: 'volume profile vùng giá nhìn thấy',
      params: [num('rows', 'Số vùng giá', 40, 5, 200), num('width', 'Độ rộng %', 22, 5, 60)],
      plots: [], calc: () => ({}),
    },

    // ----- Khung phụ -----
    {
      id: 'vol', name: 'Khối lượng', short: 'KL', cat: 'volume', series: 'volume', desc: 'volume',
      params: [num('ma', 'MA khối lượng (0 = tắt)', 20, 0, 500)],
      plots: [bar('volume', 'KL', UP, DOWN), line('ma', 'MA', '#2962ff')],
      calc: (c, p) => ({
        volume: c.volume, _s_volume: c.close.map((v, i) => (v >= c.open[i] ? 1 : -1)),
        ma: p.ma > 0 ? I().sma(c.volume, p.ma) : nulls(c.volume.length),
      }),
    },
    {
      id: 'rsi', name: 'Chỉ số sức mạnh tương đối (RSI)', short: 'RSI', cat: 'osc', desc: 'relative strength index',
      params: [len(14), src(), num('ma', 'MA của RSI (0 = tắt)', 0, 0, 200)],
      plots: [line('v', 'RSI', '#7e57c2'), line('ma', 'MA', '#ffb300')],
      levels: [70, 50, 30], band: [30, 70], min: 0, max: 100,
      calc: (c, p) => { const r = I().rsi(source(c, p.src), p.len); return { v: r, ma: p.ma > 0 ? I().smaSkip(r, p.ma) : nulls(r.length) }; },
    },
    {
      id: 'macd', name: 'MACD', short: 'MACD', cat: 'osc', desc: 'moving average convergence divergence',
      params: [num('fast', 'Nhanh', 12, 1, 200), num('slow', 'Chậm', 26, 1, 400), num('signal', 'Tín hiệu', 9, 1, 200), src()],
      plots: [bar('hist', 'Hist', '#26a69a', '#ef5350'), line('macd', 'MACD', '#2962ff'), line('signal', 'Tín hiệu', '#ff6d00')],
      levels: [0],
      calc: (c, p) => {
        const m = I().macd(source(c, p.src), p.fast, p.slow, p.signal);
        // Cột yếu dần tô nhạt hơn: _s_hist = 2 / −2 khi độ lớn giảm so với cột trước.
        const s = m.hist.map((v, i) => { const d = sign(v), prev = m.hist[i - 1]; return prev != null && v != null && Math.abs(v) < Math.abs(prev) ? 2 * d : d; });
        return { macd: m.macd, signal: m.signal, hist: m.hist, _s_hist: s };
      },
    },
    {
      id: 'stoch', name: 'Dao động ngẫu nhiên (Stochastic)', short: 'Stoch', cat: 'osc', desc: 'stochastic oscillator',
      params: [num('k', '%K', 14, 1, 200), num('smooth', 'Làm mượt %K', 3, 1, 50), num('d', '%D', 3, 1, 50)],
      plots: [line('k', '%K', '#2962ff'), line('d', '%D', '#ff6d00')],
      levels: [80, 20], band: [20, 80], min: 0, max: 100,
      calc: (c, p) => { const s = I().stochastic(c.high, c.low, c.close, p.k, p.d, p.smooth); return { k: s.k, d: s.d }; },
    },
    {
      id: 'stochrsi', name: 'Stochastic RSI', short: 'StochRSI', cat: 'osc', desc: 'stoch rsi',
      params: [num('rsi', 'Độ dài RSI', 14, 1, 200), num('len', 'Độ dài Stoch', 14, 1, 200), num('k', '%K', 3, 1, 50), num('d', '%D', 3, 1, 50)],
      plots: [line('k', '%K', '#2962ff'), line('d', '%D', '#ff6d00')],
      levels: [80, 20], band: [20, 80], min: 0, max: 100,
      calc: (c, p) => { const s = I().stochRsi(c.close, p.rsi, p.len, p.k, p.d); return { k: s.k, d: s.d }; },
    },
    {
      id: 'cci', name: 'Chỉ số kênh hàng hóa (CCI)', short: 'CCI', cat: 'osc', desc: 'commodity channel index',
      params: [len(20)], plots: [line('v', 'CCI', '#2196f3')], levels: [100, 0, -100], band: [-100, 100],
      calc: (c, p) => ({ v: I().cci(c.high, c.low, c.close, p.len) }),
    },
    {
      id: 'wr', name: 'Williams %R', short: '%R', cat: 'osc', desc: 'williams percent range',
      params: [len(14)], plots: [line('v', '%R', '#7e57c2')], levels: [-20, -50, -80], band: [-80, -20], min: -100, max: 0,
      calc: (c, p) => ({ v: I().williamsR(c.high, c.low, c.close, p.len) }),
    },
    {
      id: 'mfi', name: 'Chỉ số dòng tiền (MFI)', short: 'MFI', cat: 'volume', desc: 'money flow index',
      params: [len(14)], plots: [line('v', 'MFI', '#7e57c2')], levels: [80, 20], band: [20, 80], min: 0, max: 100,
      calc: (c, p) => ({ v: I().mfi(c.high, c.low, c.close, c.volume, p.len) }),
    },
    {
      id: 'uo', name: 'Dao động tổng hợp (Ultimate)', short: 'UO', cat: 'osc', desc: 'ultimate oscillator',
      params: [num('a', 'Ngắn', 7, 1, 100), num('b', 'Vừa', 14, 1, 200), num('c', 'Dài', 28, 1, 400)],
      plots: [line('v', 'UO', '#f44336')], levels: [70, 30], min: 0, max: 100,
      calc: (c, p) => ({ v: I().ultimate(c.high, c.low, c.close, p.a, p.b, p.c) }),
    },
    {
      id: 'ao', name: 'Dao động Awesome (AO)', short: 'AO', cat: 'osc', desc: 'awesome oscillator',
      params: [num('fast', 'Nhanh', 5, 1, 100), num('slow', 'Chậm', 34, 1, 300)],
      plots: [bar('v', 'AO', '#26a69a', '#ef5350')], levels: [0],
      calc: (c, p) => { const v = awesome(c, p.fast, p.slow); return { v: v, _s_v: v.map((x, i) => (v[i - 1] != null && x != null ? (x >= v[i - 1] ? 1 : -1) : 1)) }; },
    },
    {
      id: 'mom', name: 'Động lượng (Momentum)', short: 'MOM', cat: 'osc', desc: 'momentum',
      params: [len(10), src()], plots: [line('v', 'MOM', '#2196f3')], levels: [0],
      calc: (c, p) => ({ v: momentum(source(c, p.src), p.len) }),
    },
    {
      id: 'roc', name: 'Tốc độ thay đổi (ROC)', short: 'ROC', cat: 'osc', desc: 'rate of change',
      params: [len(9), src()], plots: [line('v', 'ROC %', '#2196f3')], levels: [0],
      calc: (c, p) => ({ v: I().roc(source(c, p.src), p.len) }),
    },
    {
      id: 'trix', name: 'TRIX', short: 'TRIX', cat: 'osc', desc: 'triple exponential',
      params: [len(15), num('signal', 'Tín hiệu', 9, 1, 100)],
      plots: [line('v', 'TRIX', '#e91e63'), line('signal', 'Tín hiệu', '#2962ff')], levels: [0],
      calc: (c, p) => { const t = I().trix(c.close, p.len, p.signal); return { v: t.trix, signal: t.signal }; },
    },
    {
      id: 'dmi', name: 'Chỉ báo hướng và ADX (DMI)', short: 'DMI', cat: 'osc', desc: 'directional movement adx do manh xu huong',
      params: [len(14)],
      plots: [line('adx', 'ADX', '#ff6d00', { width: 2 }), line('plus', '+DI', '#2962ff'), line('minus', '−DI', '#f23645')],
      levels: [25],
      calc: (c, p) => { const d = I().dmi(c.high, c.low, c.close, p.len); return { adx: d.adx, plus: d.plus, minus: d.minus }; },
    },
    {
      id: 'aroon', name: 'Aroon', short: 'Aroon', cat: 'osc', desc: 'aroon up down',
      params: [len(14)], plots: [line('up', 'Lên', '#ff6d00'), line('down', 'Xuống', '#2962ff')], levels: [70, 30], min: 0, max: 100,
      calc: (c, p) => { const a = I().aroon(c.high, c.low, p.len); return { up: a.up, down: a.down }; },
    },
    {
      id: 'vortex', name: 'Chỉ báo Vortex (VI)', short: 'VI', cat: 'osc', desc: 'vortex indicator',
      params: [len(14)], plots: [line('plus', 'VI+', '#2962ff'), line('minus', 'VI−', '#f23645')], levels: [1],
      calc: (c, p) => { const v = I().vortex(c.high, c.low, c.close, p.len); return { plus: v.plus, minus: v.minus }; },
    },
    {
      id: 'atr', name: 'Biên độ dao động thực trung bình (ATR)', short: 'ATR', cat: 'vol', desc: 'average true range',
      params: [len(14)], plots: [line('v', 'ATR', '#b71c1c')],
      calc: (c, p) => ({ v: I().atr(c.high, c.low, c.close, p.len) }),
    },
    {
      id: 'hv', name: 'Biến động lịch sử (HV, %/năm)', short: 'HV', cat: 'vol', desc: 'historical volatility',
      params: [len(20), num('year', 'Số nến một năm', 252, 1, 100000)], plots: [line('v', 'HV %', '#2196f3')],
      calc: (c, p) => ({ v: I().volatility(c.close, p.len).map((v) => (v == null ? null : v * Math.sqrt(p.year) * 100)) }),
    },
    {
      id: 'bbp', name: 'Bollinger %B', short: '%B', cat: 'vol', desc: 'bollinger percent b',
      params: [len(20), num('mult', 'Độ lệch chuẩn', 2, 0.1, 10, 0.1)],
      plots: [line('v', '%B', '#26a69a')], levels: [1, 0.5, 0], band: [0, 1],
      calc: (c, p) => {
        const b = I().bollinger(c.close, p.len, p.mult);
        return { v: c.close.map((x, i) => (b.upper[i] != null && b.upper[i] > b.lower[i] ? (x - b.lower[i]) / (b.upper[i] - b.lower[i]) : null)) };
      },
    },
    {
      id: 'bbw', name: 'Độ rộng dải Bollinger (BBW)', short: 'BBW', cat: 'vol', desc: 'bollinger band width',
      params: [len(20), num('mult', 'Độ lệch chuẩn', 2, 0.1, 10, 0.1)],
      plots: [line('v', 'BBW %', '#2962ff')],
      calc: (c, p) => {
        const b = I().bollinger(c.close, p.len, p.mult);
        return { v: b.mid.map((m, i) => (m ? ((b.upper[i] - b.lower[i]) / m) * 100 : null)) };
      },
    },
    {
      id: 'obv', name: 'Khối lượng cân bằng (OBV)', short: 'OBV', cat: 'volume', series: 'volume', desc: 'on balance volume',
      params: [num('ma', 'MA của OBV (0 = tắt)', 0, 0, 500)],
      plots: [line('v', 'OBV', '#2962ff'), line('ma', 'MA', '#ff6d00')],
      calc: (c, p) => { const v = I().obv(c.close, c.volume); return { v: v, ma: p.ma > 0 ? I().sma(v, p.ma) : nulls(v.length) }; },
    },
    {
      id: 'adl', name: 'Tích lũy / Phân phối (A/D)', short: 'A/D', cat: 'volume', series: 'volume', desc: 'accumulation distribution',
      params: [], plots: [line('v', 'A/D', '#999999')],
      calc: (c) => ({ v: I().adl(c.high, c.low, c.close, c.volume) }),
    },
    {
      id: 'cmf', name: 'Dòng tiền Chaikin (CMF)', short: 'CMF', cat: 'volume', desc: 'chaikin money flow',
      params: [len(20)], plots: [line('v', 'CMF', '#43a047')], levels: [0],
      calc: (c, p) => ({ v: I().cmf(c.high, c.low, c.close, c.volume, p.len) }),
    },
    {
      id: 'pvt', name: 'Giá – khối lượng (PVT)', short: 'PVT', cat: 'volume', series: 'volume', desc: 'price volume trend',
      params: [], plots: [line('v', 'PVT', '#2962ff')],
      calc: (c) => ({ v: pvt(c.close, c.volume) }),
    },
  ];

  // Siêu chỉ báo bổ sung ở js/chart-super.js (nạp ngay sau file này): VST.chartSuper(kit) → danh sách chỉ báo cùng dạng.
  const KIT = {
    num: num, pick: pick, len: len, src: src, line: line, bar: bar, nulls: nulls, source: source, I: I, UP: UP, DOWN: DOWN,
    ONOFF: ONOFF, PERIODS: PERIODS, periodKey: periodKey, autoPeriod: autoPeriod, barSpacing: barSpacing,
    zigzagPivots: zigzagPivots, linregValue: linregValue, squeeze: squeeze,
  };
  if (typeof VST.chartSuper === 'function') SUPER.push.apply(SUPER, VST.chartSuper(KIT));
  LIST.unshift.apply(LIST, SUPER); // Siêu chỉ báo đứng đầu danh sách
  const BY_ID = {};
  LIST.forEach((s) => { BY_ID[s.id] = s; });

  function get(id) { return BY_ID[id] || null; }

  function defaults(id) {
    const s = get(id);
    const p = {};
    if (s) s.params.forEach((x) => { p[x.key] = x.def; });
    return p;
  }

  // Ép tham số về giá trị hợp lệ (số trong khoảng, ô chọn thuộc danh sách).
  function cleanParams(id, params) {
    const s = get(id);
    const out = {};
    if (!s) return out;
    s.params.forEach((x) => {
      let v = params ? params[x.key] : undefined;
      if (x.options) {
        out[x.key] = x.options.some((o) => o.value === v) ? v : x.def;
        return;
      }
      v = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
      if (typeof v !== 'number' || !isFinite(v)) v = x.def;
      v = Math.min(x.max, Math.max(x.min, v));
      if (x.step >= 1) v = Math.round(v);
      out[x.key] = v;
    });
    return out;
  }

  // Màu mặc định của từng đường; `slot` xoay bảng màu cho instance thứ 2, 3… của chỉ báo một đường.
  function defaultColors(id, slot) {
    const s = get(id);
    const out = {};
    if (!s) return out;
    s.plots.forEach((pl, i) => {
      out[pl.key] = s.plots.length === 1 && pl.type === 'line' && slot ? PALETTE[(slot + i) % PALETTE.length] : pl.color;
    });
    return out;
  }

  const HEX = /^#[0-9a-f]{6}$/i;

  // Chuẩn hóa một instance (đọc từ localStorage có thể hỏng / thiếu trường). Trả null nếu không dùng được.
  function normalize(inst, uid) {
    if (!inst || !get(inst.id)) return null;
    const colors = defaultColors(inst.id, 0);
    if (inst.colors) Object.keys(colors).forEach((k) => { if (HEX.test(inst.colors[k] || '')) colors[k] = inst.colors[k]; });
    const out = {
      uid: typeof inst.uid === 'string' && /^[a-z0-9_]{1,24}$/i.test(inst.uid) ? inst.uid : uid,
      id: inst.id, params: cleanParams(inst.id, inst.params), colors: colors, hidden: !!inst.hidden,
    };
    // Độ dày nét các đường của chỉ báo (1–4 px, như tab Kiểu của TradingView); không có = độ dày mặc định của từng đường.
    if ([1, 2, 3, 4].indexOf(+inst.width) >= 0) out.width = +inst.width;
    return out;
  }

  function normalizeList(list) {
    const out = [];
    const seen = {};
    (Array.isArray(list) ? list : []).forEach((x, i) => {
      const n = normalize(x, 's' + (i + 1));
      if (!n) return;
      while (seen[n.uid]) n.uid = n.uid + 'x';
      seen[n.uid] = true;
      out.push(n);
    });
    return out;
  }

  let seq = 0;
  // Tạo instance mới. existing: danh sách đang có (để chọn màu khác các instance cùng loại).
  function create(id, existing, params) {
    if (!get(id)) return null;
    const same = (existing || []).filter((x) => x.id === id).length;
    seq++;
    return {
      uid: 's' + Date.now().toString(36) + seq, id: id, params: cleanParams(id, Object.assign(defaults(id), params || {})),
      colors: defaultColors(id, same), hidden: false,
    };
  }

  // Nhãn ngắn hiện trên biểu đồ, ví dụ "EMA 20", "BB 20 2", "RSI 14 (C+T)/2". Nguồn giá chỉ ghi khi khác Đóng cửa.
  function label(inst) {
    const s = get(inst.id);
    if (!s) return inst.id;
    const parts = [];
    s.params.forEach((x) => {
      const v = inst.params[x.key];
      if (x.options) {
        if (x.key === 'src' && v === 'close') return;
        const o = x.options.find((o) => o.value === v);
        parts.push(o ? o.label : String(v));
      } else if (!(v === 0 && (x.def === 0 || /0 = tắt/.test(x.label)))) {
        parts.push(String(v).replace('.', ','));
      }
    });
    return s.short + (parts.length ? ' ' + parts.join(' ') : '');
  }

  // Tính chỉ báo trên danh sách nến (KLineData hoặc nến {time,…}). Trả mảng object theo từng nến (bỏ khóa null).
  // Kết quả tính gần nhất theo chỉ báo + tham số (để lấy hình vẽ thêm mà không tính lại). Khóa '__shapes' không theo từng nến.
  const CACHE = {};
  const sigOf = (list) => {
    const d = list[list.length - 1];
    return list.length + ':' + (d.timestamp != null ? d.timestamp : d.time) + ':' + d.open + ':' + d.high + ':' + d.low + ':' + d.close + ':' + d.volume + ':' + (list[0].timestamp != null ? list[0].timestamp : list[0].time);
  };
  function calcRaw(s, list, params) {
    const p = cleanParams(s.id, params);
    const key = s.id + '|' + JSON.stringify(p), sig = sigOf(list);
    const hit = CACHE[key];
    if (hit && hit.sig === sig) return hit.r;
    const r = s.calc(columns(list), p) || {};
    if (s.shapes) CACHE[key] = { sig: sig, r: r };
    return r;
  }

  // Hình vẽ thêm của chỉ báo (vùng, đường mức, nhãn Mua/Bán…): { boxes, lines, segs, labels } hoặc null.
  function shapes(id, list, params) {
    const s = get(id);
    if (!s || !s.shapes || !list || !list.length) return null;
    return calcRaw(s, list, params).__shapes || null;
  }

  function compute(id, list, params) {
    const s = get(id);
    if (!s || !list || !list.length) return (list || []).map(() => ({}));
    const r = calcRaw(s, list, params);
    const keys = Object.keys(r).filter((k) => k.slice(0, 2) !== '__');
    return list.map((_, i) => {
      const o = {};
      keys.forEach((k) => { const v = r[k][i]; if (v != null && isFinite(v)) o[k] = v; });
      return o;
    });
  }

  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

  // Tìm chỉ báo theo tên / tên tắt / mô tả, không phân biệt dấu.
  function search(q) {
    const t = fold(q).trim();
    if (!t) return LIST.slice();
    const words = t.split(/\s+/);
    // Xếp: tên tắt / mã khớp đúng → chữ gõ có trong tên → chỉ khớp phần mô tả ("rsi" ra RSI trước Bong bóng); cùng mức giữ thứ tự danh sách.
    const rank = (s) => {
      const short = fold(s.short), id = fold(s.id), name = fold(s.name);
      if (short === t || id === t) return 0;
      return words.every((w) => (name + ' ' + short + ' ' + id).indexOf(w) >= 0) ? 1 : 2;
    };
    return LIST.filter((s) => {
      const hay = fold(s.name + ' ' + s.short + ' ' + s.id + ' ' + (s.desc || ''));
      return words.every((w) => hay.indexOf(w) >= 0);
    }).map((s, i) => ({ s: s, r: rank(s), i: i })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.s);
  }

  // Cấu hình chỉ báo cũ (dạng bật/tắt ma20, ma50…) → danh sách instance. maColors: màu MA20/50/200 của giao diện.
  function fromLegacy(on, maColors) {
    const out = [];
    const mc = maColors || {};
    const add = (id, params, colors) => {
      const x = create(id, out, params);
      if (colors) Object.assign(x.colors, colors);
      x.uid = 's' + (out.length + 1);
      out.push(x);
    };
    if (!on) return out;
    if (on.ma20) add('sma', { len: 20 }, mc.ma20 ? { v: mc.ma20 } : null);
    if (on.ma50) add('sma', { len: 50 }, mc.ma50 ? { v: mc.ma50 } : null);
    if (on.ma200) add('sma', { len: 200 }, mc.ma200 ? { v: mc.ma200 } : null);
    if (on.bb) add('boll');
    if (on.vp) add('vp');
    if (on.vol) add('vol', { ma: 0 });
    if (on.rsi) add('rsi');
    if (on.macd) add('macd');
    return out;
  }

  // ---------- Mẫu chỉ báo (như "Indicator templates" của TradingView) ----------
  // Lưu localStorage TPL_KEY: [{ name, studies: [{ id, params, colors, hidden, width? }], at }], tối đa TPL_MAX, tên không trùng (không phân biệt hoa thường).
  const TPL_KEY = 'vst.chart.templates.v1';
  const TPL_MAX = 30;
  const TPL_NAME = 40;
  function tplStudies(list) {
    return normalizeList(list).map((x) => { const o = { id: x.id, params: x.params, colors: x.colors, hidden: !!x.hidden }; if (x.width) o.width = x.width; return o; });
  }
  function cleanTemplates(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (t) {
      if (!t || typeof t.name !== 'string' || out.length >= TPL_MAX) return;
      const name = t.name.trim().replace(/\s+/g, ' ').slice(0, TPL_NAME);
      const studies = tplStudies(t.studies);
      if (!name || !studies.length) return;
      if (out.some((o) => o.name.toLowerCase() === name.toLowerCase())) return;
      out.push({ name: name, studies: studies, at: +t.at || 0 });
    });
    return out;
  }
  // Lưu bộ chỉ báo đang dùng thành mẫu (cùng tên thì ghi đè, mẫu mới lên đầu) → { list, error }.
  function saveTemplate(list, name, studies, now) {
    list = cleanTemplates(list);
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, TPL_NAME);
    if (!name) return { list: list, error: 'Nhập tên mẫu.' };
    const st = tplStudies(studies);
    if (!st.length) return { list: list, error: 'Biểu đồ chưa có chỉ báo nào để lưu.' };
    const rest = list.filter((t) => t.name.toLowerCase() !== name.toLowerCase());
    if (rest.length === list.length && list.length >= TPL_MAX) return { list: list, error: 'Tối đa ' + TPL_MAX + ' mẫu, hãy xóa bớt.' };
    return { list: [{ name: name, studies: st, at: now || Date.now() }].concat(rest), error: null };
  }
  function removeTemplate(list, name) {
    return cleanTemplates(list).filter((t) => t.name !== name);
  }
  // Danh sách chỉ báo để áp lên biểu đồ (uid mới cho từng chỉ báo).
  function applyTemplate(t) {
    const tag = Date.now().toString(36);
    return normalizeList(((t && t.studies) || []).map((x, i) => Object.assign({}, x, { uid: 't' + tag + i })));
  }

  return {
    templates: { KEY: TPL_KEY, MAX: TPL_MAX, clean: cleanTemplates, save: saveTemplate, remove: removeTemplate, apply: applyTemplate },
    CATS: CATS, LIST: LIST, SOURCES: SOURCES, PALETTE: PALETTE,
    get: get, defaults: defaults, cleanParams: cleanParams, defaultColors: defaultColors,
    normalize: normalize, normalizeList: normalizeList, create: create, label: label, compute: compute,
    search: search, fold: fold, fromLegacy: fromLegacy, shapes: shapes, kit: KIT,
    // để kiểm thử
    profileSessions: profileSessions, tpoSessions: tpoSessions, tpoLetter: tpoLetter, ribbonLengths: ribbonLengths,
    autoFib: autoFib, bubbles: bubbles, volumeProfile: volumeProfile, columns: columns,
    _: { zigzag: zigzag, zigzagPivots: zigzagPivots, pivots: pivots, valueArea: valueArea, tpoProfile: tpoProfile, linregValue: linregValue, sessionRanges: sessionRanges, profilePeriod: profilePeriod, anchoredVwap: anchoredVwap, periodKey: periodKey, vwma: vwma, dema: dema, tema: tema, columns: columns },
  };
})();

if (typeof module !== 'undefined') module.exports = VST.chartStudies;
