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
  // Chỉ số để so (chỉ báo RS, Tương quan): 'auto' = VN-Index cho cổ phiếu VN, SPY cho cổ phiếu Mỹ, Bitcoin cho coin (opts.benchOf).
  const BENCHES = [
    { value: 'auto', label: 'Tự chọn theo thị trường' }, { value: 'VNINDEX', label: 'VN-Index' }, { value: 'VN30', label: 'VN30' },
    { value: 'HNX', label: 'HNX-Index' }, { value: 'UPCOM', label: 'UPCoM' }, { value: 'SPY', label: 'SPY (Mỹ)' }, { value: 'BTCUSD', label: 'Bitcoin' },
  ];
  // SMA bỏ qua chỗ trống đầu chuỗi (chưa có số): tính từ nến đầu có số.
  function smaGaps(a, L) {
    const out = nulls(a.length);
    let sum = 0, k = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] == null) { sum = 0; k = 0; continue; }
      sum += a[i]; k++;
      if (k > L) sum -= a[i - L];
      if (k >= L) out[i] = sum / L;
    }
    return out;
  }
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
    if (c.__ext) return c.__ext; // chỉ báo trên chỉ báo: nguồn là một đường của chỉ báo khác (compute(..., ext))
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

  // Cao nhất (max = true) / thấp nhất của values trong cửa sổ thời gian span (ms) tính tới mỗi phần tử; hàng đợi đơn điệu, O(n).
  function rollTime(time, values, span, max) {
    const n = values.length, out = nulls(n), q = [];
    for (let i = 0; i < n; i++) {
      const y = values[i];
      if (y != null && isFinite(y)) { while (q.length && (max ? values[q[q.length - 1]] <= y : values[q[q.length - 1]] >= y)) q.pop(); q.push(i); }
      while (q.length && time[i] - time[q[0]] >= span) q.shift();
      out[i] = q.length ? values[q[0]] : null;
    }
    return out;
  }

  // Hồi quy tuyến tính `len` phần tử gần nhất: reg = giá trị cuối của đường, se = sai số chuẩn sqrt(Σ(y − ŷ)² / (len − 2)).
  function stdErr(values, len) {
    const n = values.length, reg = nulls(n), se = nulls(n);
    if (len < 3) return { reg: reg, se: se };
    for (let i = len - 1; i < n; i++) {
      let sx = 0, sy = 0, sxy = 0, sxx = 0, ok = true;
      for (let k = 0; k < len; k++) { const y = values[i - len + 1 + k]; if (y == null) { ok = false; break; } sx += k; sy += y; sxy += k * y; sxx += k * k; }
      if (!ok) continue;
      const d = len * sxx - sx * sx, b = d ? (len * sxy - sx * sy) / d : 0, a = (sy - b * sx) / len;
      let ss = 0;
      for (let k = 0; k < len; k++) { const e = values[i - len + 1 + k] - (a + b * k); ss += e * e; }
      reg[i] = a + b * (len - 1); se[i] = Math.sqrt(ss / (len - 2));
    }
    return { reg: reg, se: se };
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
      ]), num('b1', 'Dải 1 (× độ lệch chuẩn, 0 = tắt)', 0, 0, 10, 0.5), num('b2', 'Dải 2 (× độ lệch chuẩn, 0 = tắt)', 0, 0, 10, 0.5)],
      plots: [line('v', 'VWAP', '#2196f3', { width: 2 }),
        line('u1', 'Trên 1', '#26a69a', { noTitle: true }), line('d1', 'Dưới 1', '#26a69a', { noTitle: true }),
        line('u2', 'Trên 2', '#ff9800', { noTitle: true }), line('d2', 'Dưới 2', '#ff9800', { noTitle: true })],
      calc: (c, p) => {
        // Dải như VWAP của TradingView: VWAP ± k × độ lệch chuẩn theo khối lượng của giá điển hình trong kỳ neo.
        const v = anchoredVwap(c, p.anchor), n = v.length, sd = nulls(n);
        let key = null, sv = 0, sw = 0;
        for (let i = 0; i < n; i++) {
          const k = periodKey(c.time[i], p.anchor);
          if (k !== key) { key = k; sv = 0; sw = 0; }
          const tp = (c.high[i] + c.low[i] + c.close[i]) / 3;
          sv += tp * tp * c.volume[i]; sw += c.volume[i];
          sd[i] = sw > 0 ? Math.sqrt(Math.max(0, sv / sw - v[i] * v[i])) : 0;
        }
        const band = (m, dir) => (m > 0 ? v.map((x, i) => (x == null ? null : x + dir * m * sd[i])) : nulls(n));
        return { v: v, u1: band(p.b1, 1), d1: band(p.b1, -1), u2: band(p.b2, 1), d2: band(p.b2, -1) };
      },
    },
    {
      id: 'boll', name: 'Dải Bollinger (BB)', short: 'BB', cat: 'band', overlay: true, desc: 'bollinger bands',
      params: [len(20), num('mult', 'Độ lệch chuẩn', 2, 0.1, 10, 0.1), src(),
        Object.assign(pick('ma', 'Kiểu đường giữa', 'sma', [{ value: 'sma', label: 'SMA' }, { value: 'ema', label: 'EMA' }, { value: 'rma', label: 'SMMA (RMA)' }, { value: 'wma', label: 'WMA' }, { value: 'vwma', label: 'VWMA' }]), { hideDef: true }),
        num('offset', 'Dịch sang phải (nến)', 0, 0, 50)],
      plots: [line('upper', 'Trên', '#2196f3'), line('mid', 'Giữa', '#ff6d00'), line('lower', 'Dưới', '#2196f3')],
      fills: [{ a: 'upper', b: 'lower', color: '#2196f3' }],
      calc: (c, p) => {
        // Như BB của TradingView: đường giữa theo kiểu MA chọn, độ lệch chuẩn của nguồn giá; mặc định SMA, không dịch (như trước).
        const x = source(c, p.src);
        if ((p.ma || 'sma') === 'sma' && !p.offset) { const b = I().bollinger(x, p.len, p.mult); return { upper: b.upper, mid: b.mid, lower: b.lower }; }
        const mid = p.ma === 'ema' ? I().ema(x, p.len) : p.ma === 'rma' ? rma(x, p.len) : p.ma === 'wma' ? I().wma(x, p.len) : p.ma === 'vwma' ? vwma(x, c.volume, p.len) : I().sma(x, p.len);
        const sd = stdevN(x, p.len);
        const up = zip(mid, sd, (m, d) => m + p.mult * d), dn = zip(mid, sd, (m, d) => m - p.mult * d);
        return { upper: shift(up, p.offset), mid: shift(mid, p.offset), lower: shift(dn, p.offset) };
      },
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
      id: 'vap', name: 'Giá trung bình vùng đang xem', short: 'Giá TB vùng xem', cat: 'ma', overlay: true, custom: 'vap',
      desc: 'visible average price gia trung binh vung nhin thay',
      params: [src()], plots: [line('v', 'Giá TB', '#ff9800')], calc: () => ({}),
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
      // Khối ngoại (cổ phiếu VN, khung ngày): giá trị mua ròng mỗi phiên (tỷ đồng) và lũy kế từ đầu dữ liệu. Số lấy qua VST.ForeignSource
      // (VNDirect, dự phòng vnstock-js) do ChartView tải khi có chỉ báo này, truyền vào c.__fx (ext: 'foreign').
      id: 'foreign', name: 'Khối ngoại mua / bán ròng (tỷ đồng)', short: 'Khối ngoại', cat: 'volume', ext: 'foreign',
      desc: 'khoi ngoai nuoc ngoai foreign net mua ban rong dong tien ngoai',
      params: [num('ma', 'MA của lũy kế (0 = tắt)', 0, 0, 250)],
      plots: [bar('net', 'Ròng', '#26a69a', '#ef5350'), line('cum', 'Lũy kế', '#f5a623'), line('ma', 'MA', '#2962ff')], levels: [0],
      calc: (c, p) => {
        const fx = c.__fx || [], n = c.close.length, net = nulls(n), cum = nulls(n);
        let run = 0, any = false;
        for (let i = 0; i < n; i++) { const v = fx[i]; if (v != null && isFinite(v)) { net[i] = v; run += v; any = true; } if (any) cum[i] = run; } // phiên thiếu số: lũy kế giữ nguyên
        return { net: net, cum: any ? cum : nulls(n), ma: p.ma > 0 && any ? I().sma(cum.map((v) => (v == null ? 0 : v)), p.ma) : nulls(n) };
      },
    },
    {
      // Sức mạnh giá so với chỉ số (đường RS kiểu IBD / "Relative Strength" của TradingView): đóng cửa mã ÷ đóng cửa chỉ số, quy về 100 ở nến
      // đầu có số. Số chỉ số do ChartView tải (opts.getBars, ext: 'bench'), khớp theo ngày (khung ngày trở lên) hoặc đúng thời điểm.
      id: 'rs', name: 'Sức mạnh giá so với chỉ số (đường RS)', short: 'RS', cat: 'osc', ext: 'bench',
      desc: 'relative strength rs line suc manh tuong doi so voi vnindex chi so thi truong manh hon yeu hon',
      params: [pick('bench', 'So với', 'auto', BENCHES), num('ma', 'MA của RS (0 = tắt)', 50, 0, 500)],
      plots: [line('rs', 'RS', '#2962ff'), line('ma', 'MA', '#ff6d00')], levels: [100],
      calc: (c, p) => {
        const bx = c.__fx || [], n = c.close.length, rs = nulls(n);
        let base = null;
        for (let i = 0; i < n; i++) {
          const b = bx[i], v = c.close[i];
          if (b == null || !(b > 0) || !(v > 0)) continue;
          const r = v / b; if (base == null) base = r;
          rs[i] = r / base * 100;
        }
        return { rs: rs, ma: p.ma > 0 ? smaGaps(rs, p.ma) : nulls(n) };
      },
    },
    {
      // Hệ số tương quan Pearson giữa giá mã và chỉ số trong `len` nến (như "Correlation Coefficient" của TradingView): +1 đi cùng, −1 ngược.
      id: 'corr', name: 'Hệ số tương quan với chỉ số', short: 'Tương quan', cat: 'osc', ext: 'bench',
      desc: 'correlation coefficient he so tuong quan pearson so voi vnindex',
      params: [pick('bench', 'So với', 'auto', BENCHES), len(20)],
      plots: [line('v', 'Tương quan', '#26a69a')], levels: [-1, 0, 1],
      calc: (c, p) => {
        const bx = c.__fx || [], n = c.close.length, out = nulls(n), L = Math.max(2, p.len);
        for (let i = L - 1; i < n; i++) {
          let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, k = 0;
          for (let j = i - L + 1; j <= i; j++) {
            const x = c.close[j], y = bx[j];
            if (y == null || !isFinite(y) || !isFinite(x)) { k = -1; break; }
            sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; k++;
          }
          if (k !== L) continue;
          const vx = sxx - sx * sx / L, vy = syy - sy * sy / L;
          if (vx > 0 && vy > 0) out[i] = Math.max(-1, Math.min(1, (sxy - sx * sy / L) / Math.sqrt(vx * vy)));
        }
        return { v: out };
      },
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
  // ---------- Chỉ báo chuẩn bổ sung (theo công thức mặc định của TradingView) ----------
  // Các hàm dưới bỏ qua phần null ở đầu chuỗi (chuỗi dẫn xuất như ROC, chênh lệch giá).
  const diff = (v) => v.map((x, i) => (i > 0 && x != null && v[i - 1] != null ? x - v[i - 1] : null));
  const zip = (a, b, f) => a.map((x, i) => (x != null && b[i] != null ? f(x, b[i], i) : null));
  function rma(values, p) { // Wilder (SMMA): khởi tạo SMA, alpha = 1 / p
    const out = nulls(values.length);
    let prev = null, sum = 0, cnt = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v == null) continue;
      if (prev == null) { sum += v; cnt++; if (cnt === p) { prev = sum / p; out[i] = prev; } }
      else { prev = (prev * (p - 1) + v) / p; out[i] = prev; }
    }
    return out;
  }
  function sumN(values, p) {
    const out = nulls(values.length);
    for (let i = p - 1; i < values.length; i++) {
      let s = 0, ok = true;
      for (let k = i - p + 1; k <= i; k++) { if (values[k] == null) { ok = false; break; } s += values[k]; }
      if (ok) out[i] = s;
    }
    return out;
  }
  function stdevN(values, p) { // độ lệch chuẩn tổng thể như ta.stdev
    const m = I().smaSkip(values, p);
    return values.map((x, i) => {
      if (m[i] == null) return null;
      let s = 0;
      for (let k = i - p + 1; k <= i; k++) s += (values[k] - m[i]) * (values[k] - m[i]);
      return Math.sqrt(s / p);
    });
  }
  function alma(values, p, off, sigma) {
    const m = off * (p - 1), sg = p / sigma, w = [];
    let ws = 0;
    for (let i = 0; i < p; i++) { w[i] = Math.exp(-((i - m) * (i - m)) / (2 * sg * sg)); ws += w[i]; }
    return values.map((x, t) => {
      if (t < p - 1) return null;
      let s = 0;
      for (let i = 0; i < p; i++) { const v = values[t - p + 1 + i]; if (v == null) return null; s += w[i] * v; }
      return s / ws;
    });
  }
  function mcginley(values, p) {
    const e = I().ema(values, p), out = nulls(values.length);
    let prev = null;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v == null) continue;
      if (prev == null) { if (e[i] != null) prev = e[i]; else continue; }
      else prev = prev + (v - prev) / (p * Math.pow(v / prev, 4));
      out[i] = prev;
    }
    return out;
  }
  const swma = (v) => v.map((x, i) => (i >= 3 && x != null && v[i - 1] != null && v[i - 2] != null && v[i - 3] != null ? (v[i - 3] + 2 * v[i - 2] + 2 * v[i - 1] + x) / 6 : null));
  function percentRank(values, p) { // % số giá trị trong p nến trước nhỏ hơn giá trị hiện tại
    return values.map((x, i) => {
      if (x == null || i < p) return null;
      let c = 0;
      for (let k = i - p; k < i; k++) { if (values[k] == null) return null; if (values[k] < x) c++; }
      return (100 * c) / p;
    });
  }
  function streaks(close) {
    const out = [0];
    for (let i = 1; i < close.length; i++) {
      const d = close[i] - close[i - 1], prev = out[i - 1];
      out[i] = d > 0 ? (prev > 0 ? prev + 1 : 1) : d < 0 ? (prev < 0 ? prev - 1 : -1) : 0;
    }
    return out;
  }
  const hl2 = (c) => c.high.map((h, i) => (h + c.low[i]) / 2);
  const hlc3 = (c) => c.high.map((h, i) => (h + c.low[i] + c.close[i]) / 3);
  function oscPct(a, b) { return zip(a, b, (x, y) => (y ? (100 * (x - y)) / y : null)); }

  // Đánh giá kỹ thuật (theo ý tưởng chỉ báo "Technical Ratings" của TradingView): mỗi chỉ báo cho +1 (mua) / −1 (bán) / 0;
  // nhóm trung bình động (SMA, EMA 10–200, VWMA 20, HMA 9, Ichimoku) so giá đóng cửa với đường; nhóm dao động (RSI, Stoch, CCI,
  // ADX, AO, Momentum, MACD, Stoch RSI, Williams %R, Bull Bear Power, UO) theo vùng quá mua / quá bán và hướng.
  // Trả { v: trung bình hai nhóm (hoặc nhóm chọn), ma, osc } trong [−1, 1]; _s_v = ±1 khi mạnh (|v| > 0,5), ±2 khi yếu (cột nhạt).
  function techRating(c, mode) {
    const n = c.close.length, cl = c.close;
    const mas = [10, 20, 30, 50, 100, 200].reduce((a, k) => a.concat([I().sma(cl, k), I().ema(cl, k)]), []).concat([vwma(cl, c.volume, 20), I().hma(cl, 9)]);
    const ich = I().ichimoku(c.high, c.low, 9, 26, 52, 26);
    const rsi = I().rsi(cl, 14), st = I().stochastic(c.high, c.low, cl, 14, 3, 3), cci = I().cci(c.high, c.low, cl, 20);
    const dm = I().dmi(c.high, c.low, cl, 14), ao = awesome(c, 5, 34), mom = momentum(cl, 10), md = I().macd(cl, 12, 26, 9);
    const sr = I().stochRsi(cl, 14, 14, 3, 3), wr = I().williamsR(c.high, c.low, cl, 14), e13 = I().ema(cl, 13), uo = I().ultimate(c.high, c.low, cl, 7, 14, 28);
    const ok = (...xs) => xs.every((x) => x != null && isFinite(x));
    const v = nulls(n), ma = nulls(n), osc = nulls(n), sg = nulls(n);
    for (let i = 1; i < n; i++) {
      const x = cl[i];
      let ms = 0, mn = 0, os = 0, on = 0;
      mas.forEach((m) => { if (ok(m[i])) { ms += x > m[i] ? 1 : x < m[i] ? -1 : 0; mn++; } });
      if (ok(ich.spanA[i], ich.spanB[i], ich.tenkan[i], ich.kijun[i])) {
        const top = Math.max(ich.spanA[i], ich.spanB[i]), bot = Math.min(ich.spanA[i], ich.spanB[i]);
        ms += x > top && ich.tenkan[i] > ich.kijun[i] ? 1 : x < bot && ich.tenkan[i] < ich.kijun[i] ? -1 : 0; mn++;
      }
      const o = (r) => { os += r; on++; };
      if (ok(rsi[i], rsi[i - 1])) o(rsi[i] < 30 && rsi[i] > rsi[i - 1] ? 1 : rsi[i] > 70 && rsi[i] < rsi[i - 1] ? -1 : 0);
      if (ok(st.k[i], st.d[i])) o(st.k[i] < 20 && st.d[i] < 20 && st.k[i] > st.d[i] ? 1 : st.k[i] > 80 && st.d[i] > 80 && st.k[i] < st.d[i] ? -1 : 0);
      if (ok(cci[i], cci[i - 1])) o(cci[i] < -100 && cci[i] > cci[i - 1] ? 1 : cci[i] > 100 && cci[i] < cci[i - 1] ? -1 : 0);
      if (ok(dm.adx[i], dm.adx[i - 1], dm.plus[i], dm.minus[i])) o(dm.adx[i] > 20 && dm.adx[i] > dm.adx[i - 1] ? (dm.plus[i] > dm.minus[i] ? 1 : -1) : 0);
      if (ok(ao[i], ao[i - 1])) o(ao[i] > 0 && ao[i] > ao[i - 1] ? 1 : ao[i] < 0 && ao[i] < ao[i - 1] ? -1 : 0);
      if (ok(mom[i], mom[i - 1])) o(mom[i] > mom[i - 1] ? 1 : mom[i] < mom[i - 1] ? -1 : 0);
      if (ok(md.macd[i], md.signal[i])) o(md.macd[i] > md.signal[i] ? 1 : md.macd[i] < md.signal[i] ? -1 : 0);
      if (ok(sr.k[i], sr.d[i])) o(sr.k[i] < 20 && sr.d[i] < 20 && sr.k[i] > sr.d[i] ? 1 : sr.k[i] > 80 && sr.d[i] > 80 && sr.k[i] < sr.d[i] ? -1 : 0);
      if (ok(wr[i], wr[i - 1])) o(wr[i] < -80 && wr[i] > wr[i - 1] ? 1 : wr[i] > -20 && wr[i] < wr[i - 1] ? -1 : 0);
      if (ok(e13[i], e13[i - 1])) { const b0 = c.high[i] - e13[i] + c.low[i] - e13[i], b1 = c.high[i - 1] - e13[i - 1] + c.low[i - 1] - e13[i - 1]; o(b0 > 0 && b0 > b1 ? 1 : b0 < 0 && b0 < b1 ? -1 : 0); }
      if (ok(uo[i])) o(uo[i] > 70 ? 1 : uo[i] < 30 ? -1 : 0);
      if (mn < 6 || on < 6) continue; // chưa đủ dữ liệu
      ma[i] = ms / mn; osc[i] = os / on;
      v[i] = mode === 'ma' ? ma[i] : mode === 'osc' ? osc[i] : (ma[i] + osc[i]) / 2;
      sg[i] = v[i] > 0.5 ? 1 : v[i] < -0.5 ? -1 : v[i] >= 0 ? 2 : -2; // mạnh (|v| > 0,5) tô đậm, còn lại nhạt
    }
    return { v: v, ma: mode === 'osc' ? nulls(n) : ma, osc: mode === 'ma' ? nulls(n) : osc, _s_v: sg };
  }

  const MORE = [
    maStudy('smma', 'Trung bình làm mượt (SMMA / RMA)', 'SMMA', rma, 7, 'smoothed moving average wilder rma'),
    maStudy('lsma', 'Trung bình bình phương nhỏ nhất (LSMA)', 'LSMA', linregValue, 25, 'least squares moving average linear regression curve hoi quy'),
    maStudy('mcginley', 'Đường McGinley Dynamic', 'McGinley', mcginley, 14, 'mcginley dynamic'),
    {
      id: 'alma', name: 'Trung bình Arnaud Legoux (ALMA)', short: 'ALMA', cat: 'ma', overlay: true, desc: 'arnaud legoux moving average',
      params: [len(9), num('off', 'Độ lệch (offset)', 0.85, 0, 1, 0.01), num('sigma', 'Sigma', 6, 0.1, 50, 0.1), src()],
      plots: [line('v', 'ALMA', PALETTE[3])],
      calc: (c, p) => ({ v: alma(source(c, p.src), p.len, p.off, p.sigma) }),
    },
    {
      id: 'alligator', name: 'Cá sấu Williams (Alligator)', short: 'Alligator', cat: 'ma', overlay: true, desc: 'williams alligator ca sau jaw teeth lips',
      params: [num('jaw', 'Hàm (độ dài)', 13, 1, 200), num('teeth', 'Răng (độ dài)', 8, 1, 200), num('lips', 'Môi (độ dài)', 5, 1, 200),
        num('jawOff', 'Dịch hàm', 8, 0, 50), num('teethOff', 'Dịch răng', 5, 0, 50), num('lipsOff', 'Dịch môi', 3, 0, 50)],
      plots: [line('jaw', 'Hàm', '#2962ff'), line('teeth', 'Răng', '#e91e63'), line('lips', 'Môi', '#66bb6a')],
      calc: (c, p) => { const m = hl2(c); return { jaw: shift(rma(m, p.jaw), p.jawOff), teeth: shift(rma(m, p.teeth), p.teethOff), lips: shift(rma(m, p.lips), p.lipsOff) }; },
    },
    {
      id: 'tsi', name: 'Chỉ số sức mạnh thực (TSI)', short: 'TSI', cat: 'osc', desc: 'true strength index',
      params: [num('long', 'Độ dài dài', 25, 1, 200), num('short', 'Độ dài ngắn', 13, 1, 200), num('signal', 'Tín hiệu', 13, 1, 200), src()],
      plots: [line('v', 'TSI', '#2962ff'), line('signal', 'Tín hiệu', '#e91e63')], levels: [0],
      calc: (c, p) => {
        const pc = diff(source(c, p.src));
        const ds = I().ema(I().ema(pc, p.long), p.short), da = I().ema(I().ema(pc.map((x) => (x == null ? null : Math.abs(x))), p.long), p.short);
        const v = zip(ds, da, (a, b) => (b ? (100 * a) / b : null));
        return { v: v, signal: I().ema(v, p.signal) };
      },
    },
    {
      id: 'cmo', name: 'Dao động động lượng Chande (CMO)', short: 'CMO', cat: 'osc', desc: 'chande momentum oscillator',
      params: [len(9), src()], plots: [line('v', 'CMO', '#2962ff')], levels: [50, 0, -50],
      calc: (c, p) => {
        const d = diff(source(c, p.src)), up = sumN(d.map((x) => (x == null ? null : Math.max(x, 0))), p.len), dn = sumN(d.map((x) => (x == null ? null : Math.max(-x, 0))), p.len);
        return { v: zip(up, dn, (a, b) => (a + b ? (100 * (a - b)) / (a + b) : 0)) };
      },
    },
    {
      id: 'ppo', name: 'Dao động giá theo % (PPO)', short: 'PPO', cat: 'osc', desc: 'percentage price oscillator',
      params: [num('fast', 'Nhanh', 12, 1, 200), num('slow', 'Chậm', 26, 1, 400), num('signal', 'Tín hiệu', 9, 1, 200), src()],
      plots: [bar('hist', 'Hist', '#26a69a', '#ef5350'), line('v', 'PPO', '#2962ff'), line('signal', 'Tín hiệu', '#ff6d00')], levels: [0],
      calc: (c, p) => { const x = source(c, p.src), v = oscPct(I().ema(x, p.fast), I().ema(x, p.slow)), sg = I().ema(v, p.signal); return { v: v, signal: sg, hist: zip(v, sg, (a, b) => a - b) }; },
    },
    {
      id: 'dpo', name: 'Dao động giá bỏ xu hướng (DPO)', short: 'DPO', cat: 'osc', desc: 'detrended price oscillator',
      params: [len(21), src()], plots: [line('v', 'DPO', '#43a047')], levels: [0],
      calc: (c, p) => { const x = source(c, p.src), m = I().smaSkip(x, p.len), back = Math.floor(p.len / 2) + 1; return { v: x.map((v, i) => (i >= back && m[i - back] != null ? v - m[i - back] : null)) }; },
    },
    {
      id: 'kst', name: 'Know Sure Thing (KST)', short: 'KST', cat: 'osc', desc: 'know sure thing pring',
      params: [num('r1', 'ROC 1', 10, 1, 200), num('r2', 'ROC 2', 15, 1, 200), num('r3', 'ROC 3', 20, 1, 200), num('r4', 'ROC 4', 30, 1, 300),
        num('s1', 'Làm mượt 1', 10, 1, 100), num('s2', 'Làm mượt 2', 10, 1, 100), num('s3', 'Làm mượt 3', 10, 1, 100), num('s4', 'Làm mượt 4', 15, 1, 100), num('signal', 'Tín hiệu', 9, 1, 100)],
      plots: [line('v', 'KST', '#089981'), line('signal', 'Tín hiệu', '#f23645')], levels: [0],
      calc: (c, p) => {
        const r = (n, s) => I().smaSkip(I().roc(c.close, n), s);
        const a = r(p.r1, p.s1), b = r(p.r2, p.s2), d = r(p.r3, p.s3), e = r(p.r4, p.s4);
        const v = a.map((x, i) => (x != null && b[i] != null && d[i] != null && e[i] != null ? x + 2 * b[i] + 3 * d[i] + 4 * e[i] : null));
        return { v: v, signal: I().smaSkip(v, p.signal) };
      },
    },
    {
      id: 'coppock', name: 'Đường Coppock', short: 'Coppock', cat: 'osc', desc: 'coppock curve',
      params: [num('wma', 'Độ dài WMA', 10, 1, 200), num('long', 'ROC dài', 14, 1, 200), num('short', 'ROC ngắn', 11, 1, 200)],
      plots: [line('v', 'Coppock', '#2962ff')], levels: [0],
      calc: (c, p) => ({ v: I().wma(zip(I().roc(c.close, p.long), I().roc(c.close, p.short), (a, b) => a + b), p.wma) }),
    },
    {
      id: 'rvgi', name: 'Chỉ số sức sống tương đối (RVGI)', short: 'RVGI', cat: 'osc', desc: 'relative vigor index',
      params: [len(10)], plots: [line('v', 'RVGI', '#089981'), line('signal', 'Tín hiệu', '#f23645')], levels: [0],
      calc: (c, p) => {
        const num0 = sumN(swma(c.close.map((x, i) => x - c.open[i])), p.len), den = sumN(swma(c.high.map((x, i) => x - c.low[i])), p.len);
        const v = zip(num0, den, (a, b) => (b ? a / b : 0));
        return { v: v, signal: swma(v) };
      },
    },
    {
      id: 'crsi', name: 'RSI Connors (CRSI)', short: 'CRSI', cat: 'osc', desc: 'connors rsi',
      params: [num('rsi', 'Độ dài RSI', 3, 1, 100), num('streak', 'Độ dài RSI chuỗi tăng / giảm', 2, 1, 100), num('rank', 'Độ dài xếp hạng ROC', 100, 2, 500)],
      plots: [line('v', 'CRSI', '#2962ff')], levels: [70, 50, 30], band: [30, 70], min: 0, max: 100,
      calc: (c, p) => {
        const a = I().rsi(c.close, p.rsi), b = I().rsi(streaks(c.close), p.streak), r = percentRank(I().roc(c.close, 1), p.rank);
        return { v: a.map((x, i) => (x != null && b[i] != null && r[i] != null ? (x + b[i] + r[i]) / 3 : null)) };
      },
    },
    {
      id: 'bbpower', name: 'Sức mạnh bò / gấu (Bull Bear Power)', short: 'BBPower', cat: 'osc', desc: 'bull bear power elder',
      params: [len(13)], plots: [bar('v', 'BBPower', '#26a69a', '#ef5350')], levels: [0],
      calc: (c, p) => { const e = I().ema(c.close, p.len); return { v: e.map((m, i) => (m == null ? null : c.high[i] - m + (c.low[i] - m))) }; },
    },
    {
      id: 'chop', name: 'Chỉ số đi ngang (Choppiness)', short: 'CHOP', cat: 'vol', desc: 'choppiness index',
      params: [len(14)], plots: [line('v', 'CHOP', '#2962ff')], levels: [61.8, 38.2], band: [38.2, 61.8], min: 0, max: 100,
      calc: (c, p) => {
        const tr = c.close.map((x, i) => (i ? Math.max(c.high[i], c.close[i - 1]) - Math.min(c.low[i], c.close[i - 1]) : c.high[0] - c.low[0])), s = sumN(tr, p.len), hh = I().highest(c.high, p.len), ll = I().lowest(c.low, p.len);
        return { v: s.map((x, i) => (x != null && hh[i] > ll[i] ? (100 * Math.log10(x / (hh[i] - ll[i]))) / Math.log10(p.len) : null)) };
      },
    },
    {
      id: 'bop', name: 'Cân bằng lực (Balance of Power)', short: 'BOP', cat: 'osc', desc: 'balance of power',
      params: [num('ma', 'MA của BOP (0 = tắt)', 0, 0, 200)], plots: [line('v', 'BOP', '#e91e63'), line('ma', 'MA', '#2962ff')], levels: [0],
      calc: (c, p) => { const v = c.close.map((x, i) => (c.high[i] > c.low[i] ? (x - c.open[i]) / (c.high[i] - c.low[i]) : 0)); return { v: v, ma: p.ma > 0 ? I().sma(v, p.ma) : nulls(v.length) }; },
    },
    {
      id: 'efi', name: 'Chỉ số lực Elder (EFI)', short: 'EFI', cat: 'volume', desc: 'elder force index',
      params: [len(13)], plots: [line('v', 'EFI', '#f23645')], levels: [0],
      calc: (c, p) => ({ v: I().ema(diff(c.close).map((d, i) => (d == null ? null : d * c.volume[i])), p.len) }),
    },
    {
      id: 'eom', name: 'Độ dễ di chuyển (Ease of Movement)', short: 'EOM', cat: 'volume', desc: 'ease of movement',
      params: [len(14), num('div', 'Hệ số chia', 10000, 1, 1e9)], plots: [line('v', 'EOM', '#43a047')], levels: [0],
      calc: (c, p) => { const m = diff(hl2(c)); return { v: I().smaSkip(m.map((d, i) => (d == null || !c.volume[i] ? null : (p.div * d * (c.high[i] - c.low[i])) / c.volume[i])), p.len) }; },
    },
    {
      id: 'chaikinosc', name: 'Dao động Chaikin', short: 'Chaikin Osc', cat: 'volume', desc: 'chaikin oscillator',
      params: [num('fast', 'Nhanh', 3, 1, 100), num('slow', 'Chậm', 10, 1, 200)], plots: [line('v', 'Chaikin Osc', '#ec407a')], levels: [0],
      calc: (c, p) => { const a = I().adl(c.high, c.low, c.close, c.volume); return { v: zip(I().ema(a, p.fast), I().ema(a, p.slow), (x, y) => x - y) }; },
    },
    {
      id: 'klinger', name: 'Dao động Klinger', short: 'Klinger', cat: 'volume', desc: 'klinger oscillator kvo',
      params: [num('fast', 'Nhanh', 34, 1, 200), num('slow', 'Chậm', 55, 1, 300), num('signal', 'Tín hiệu', 13, 1, 100)],
      plots: [line('v', 'Klinger', '#2962ff'), line('signal', 'Tín hiệu', '#43a047')], levels: [0],
      calc: (c, p) => {
        const m = diff(hlc3(c)), sv = m.map((d, i) => (d == null ? null : d >= 0 ? c.volume[i] : -c.volume[i]));
        const v = zip(I().ema(sv, p.fast), I().ema(sv, p.slow), (a, b) => a - b);
        return { v: v, signal: I().ema(v, p.signal) };
      },
    },
    {
      id: 'volosc', name: 'Dao động khối lượng (%)', short: 'Vol Osc', cat: 'volume', desc: 'volume oscillator pvo',
      params: [num('fast', 'Ngắn', 5, 1, 200), num('slow', 'Dài', 10, 1, 400)], plots: [line('v', 'Vol Osc %', '#2962ff')], levels: [0],
      calc: (c, p) => ({ v: oscPct(I().ema(c.volume, p.fast), I().ema(c.volume, p.slow)) }),
    },
    {
      id: 'massidx', name: 'Chỉ số khối (Mass Index)', short: 'Mass', cat: 'vol', desc: 'mass index',
      params: [len(10)], plots: [line('v', 'Mass', '#2962ff')], levels: [27, 26.5],
      calc: (c, p) => { const span = c.high.map((h, i) => h - c.low[i]), e1 = I().ema(span, 9), e2 = I().ema(e1, 9); return { v: sumN(zip(e1, e2, (a, b) => (b ? a / b : null)), p.len) }; },
    },
    {
      id: 'ulcer', name: 'Chỉ số Ulcer', short: 'Ulcer', cat: 'vol', desc: 'ulcer index drawdown sut giam',
      params: [len(14), src()], plots: [line('v', 'Ulcer', '#2962ff')],
      calc: (c, p) => {
        const x = source(c, p.src), hh = I().highest(x, p.len), dd = x.map((v, i) => (hh[i] ? (100 * (v - hh[i])) / hh[i] : null));
        return { v: I().smaSkip(dd.map((d) => (d == null ? null : d * d)), p.len).map((q) => (q == null ? null : Math.sqrt(q))) };
      },
    },
    {
      id: 'stdev', name: 'Độ lệch chuẩn', short: 'StdDev', cat: 'vol', desc: 'standard deviation do lech chuan',
      params: [len(20), src()], plots: [line('v', 'StdDev', '#2962ff')],
      calc: (c, p) => ({ v: stdevN(source(c, p.src), p.len) }),
    },
    {
      id: 'adr', name: 'Biên độ trung bình mỗi nến (ADR)', short: 'ADR', cat: 'vol', desc: 'average day range bien do',
      params: [len(14)], plots: [line('v', 'ADR', '#2962ff')],
      calc: (c, p) => ({ v: I().sma(c.high.map((h, i) => h - c.low[i]), p.len) }),
    },
    {
      id: 'ckstop', name: 'Dừng Chande Kroll', short: 'CK Stop', cat: 'band', overlay: true, desc: 'chande kroll stop',
      params: [num('p', 'Độ dài ATR (p)', 10, 1, 200), num('x', 'Hệ số ATR (x)', 1, 0.1, 20, 0.1), num('q', 'Độ dài dừng (q)', 9, 1, 200)],
      plots: [line('short', 'Dừng bán', '#f23645'), line('long', 'Dừng mua', '#089981')],
      calc: (c, p) => {
        const a = I().atr(c.high, c.low, c.close, p.p), hh = I().highest(c.high, p.p), ll = I().lowest(c.low, p.p);
        const fh = zip(hh, a, (h, t) => h - p.x * t), fl = zip(ll, a, (l, t) => l + p.x * t);
        const hi = (v, n) => v.map((x, i) => { if (i < n - 1) return null; let m = -Infinity; for (let k = i - n + 1; k <= i; k++) { if (v[k] == null) return null; m = Math.max(m, v[k]); } return m; });
        const lo = (v, n) => hi(v.map((x) => (x == null ? null : -x)), n).map((x) => (x == null ? null : -x));
        return { short: hi(fh, p.q), long: lo(fl, p.q) };
      },
    },
    {
      id: 'volstop', name: 'Dừng theo biến động (Volatility Stop)', short: 'VStop', cat: 'band', overlay: true, desc: 'volatility stop atr trailing',
      params: [len(20), num('mult', 'Hệ số ATR', 2, 0.1, 20, 0.1), src()],
      plots: [{ key: 'v', title: 'VStop', color: '#089981', down: '#f23645', type: 'circle' }],
      calc: (c, p) => {
        const x = source(c, p.src), a = I().atr(c.high, c.low, c.close, p.len), n = x.length, v = nulls(n), sg = nulls(n);
        let up = true, mx = null, mn = null, stop = null;
        for (let i = 0; i < n; i++) {
          if (a[i] == null || x[i] == null) continue;
          const m = a[i] * p.mult;
          if (stop == null) { mx = mn = x[i]; stop = x[i] - m; up = true; }
          mx = Math.max(mx, x[i]); mn = Math.min(mn, x[i]);
          stop = up ? Math.max(stop, mx - m) : Math.min(stop, mn + m);
          const nu = x[i] - stop >= 0;
          if (nu !== up) { up = nu; mx = mn = x[i]; stop = up ? mx - m : mn + m; }
          v[i] = stop; sg[i] = up ? 1 : -1;
        }
        return { v: v, _s_v: sg };
      },
    },
    {
      id: 'fractals', sparse: true, name: 'Fractal Williams', short: 'Fractals', cat: 'band', overlay: true, desc: 'williams fractals dinh day',
      params: [num('n', 'Số nến mỗi bên', 2, 1, 20)],
      plots: [{ key: 'up', title: 'Đỉnh', color: '#f23645', type: 'dot', mark: 'up' }, { key: 'dn', title: 'Đáy', color: '#089981', type: 'dot', mark: 'down' }],
      calc: (c, p) => {
        const n = c.high.length, up = nulls(n), dn = nulls(n);
        // Như Williams Fractals của TradingView: bên phải n nến thấp hơn hẳn; bên trái cho phép tới 4 nến liền kề bằng đỉnh / đáy rồi n nến thấp hơn hẳn.
        const side = (arr, i, better) => {
          for (let k = 1; k <= p.n; k++) if (!better(arr[i], arr[i + k])) return false;
          let j = i - 1;
          for (let e = 0; e < 4 && j >= 0 && arr[j] === arr[i]; e++) j--;
          for (let k = 0; k < p.n; k++) if (j - k < 0 || !better(arr[i], arr[j - k])) return false;
          return true;
        };
        for (let i = p.n; i < n - p.n; i++) {
          if (side(c.high, i, (a, b) => a > b)) up[i] = c.high[i];
          if (side(c.low, i, (a, b) => a < b)) dn[i] = c.low[i];
        }
        return { up: up, dn: dn };
      },
    },
    {
      id: 'pivhl', sparse: true, name: 'Đỉnh / đáy xoay (Pivot High Low)', short: 'Pivots HL', cat: 'band', overlay: true, desc: 'pivot points high low swing dinh day',
      params: [num('left', 'Số nến bên trái', 10, 1, 100), num('right', 'Số nến bên phải', 10, 1, 100)],
      plots: [{ key: 'up', title: 'Đỉnh', color: '#f23645', type: 'dot', mark: 'up' }, { key: 'dn', title: 'Đáy', color: '#089981', type: 'dot', mark: 'down' }],
      calc: (c, p) => {
        const n = c.high.length, up = nulls(n), dn = nulls(n);
        for (let i = p.left; i < n - p.right; i++) {
          let h = true, l = true;
          for (let k = i - p.left; k <= i + p.right; k++) {
            if (k === i) continue;
            if (c.high[k] >= c.high[i] && (k > i || c.high[k] > c.high[i])) h = false;
            if (c.low[k] <= c.low[i] && (k > i || c.low[k] < c.low[i])) l = false;
          }
          if (h) up[i] = c.high[i];
          if (l) dn[i] = c.low[i];
        }
        return { up: up, dn: dn };
      },
    },
    {
      id: 'netvol', name: 'Khối lượng ròng (Net Volume)', short: 'Net Vol', cat: 'volume', series: 'volume', desc: 'net volume',
      params: [], plots: [bar('v', 'Net Vol', '#26a69a', '#ef5350')], levels: [0],
      calc: (c) => ({ v: c.close.map((x, i) => (i === 0 ? 0 : x > c.close[i - 1] ? c.volume[i] : x < c.close[i - 1] ? -c.volume[i] : 0)) }),
    },
    {
      id: 'smio', name: 'Chỉ báo SMI Ergodic', short: 'SMIO', cat: 'osc', desc: 'smi ergodic indicator oscillator',
      params: [num('long', 'Độ dài dài', 20, 1, 200), num('short', 'Độ dài ngắn', 5, 1, 200), num('signal', 'Tín hiệu', 5, 1, 100)],
      plots: [bar('hist', 'Dao động', '#26a69a', '#ef5350'), line('v', 'SMI', '#2962ff'), line('signal', 'Tín hiệu', '#ff6d00')], levels: [0],
      calc: (c, p) => {
        const pc = diff(c.close);
        const v = zip(I().ema(I().ema(pc, p.long), p.short), I().ema(I().ema(pc.map((x) => (x == null ? null : Math.abs(x))), p.long), p.short), (a, b) => (b ? a / b : null));
        const sg = I().ema(v, p.signal);
        return { v: v, signal: sg, hist: zip(v, sg, (a, b) => a - b) };
      },
    },
    {
      id: 'stochmi', name: 'Chỉ số động lượng ngẫu nhiên (SMI)', short: 'SMI', cat: 'osc', desc: 'stochastic momentum index blau',
      params: [num('k', '%K', 10, 1, 200), num('d', '%D', 3, 1, 100), num('e', 'EMA', 3, 1, 100)],
      plots: [line('v', 'SMI', '#2962ff'), line('signal', 'EMA', '#ff6d00')], levels: [40, 0, -40], band: [-40, 40],
      calc: (c, p) => {
        const hh = I().highest(c.high, p.k), ll = I().lowest(c.low, p.k);
        const rel = zip(hh, ll, (h, l, i) => c.close[i] - (h + l) / 2), rng = zip(hh, ll, (h, l) => h - l);
        const ar = I().ema(I().ema(rel, p.d), p.d), ad = I().ema(I().ema(rng, p.d), p.d);
        const v = zip(ar, ad, (a, b) => (b ? (a / (b / 2)) * 100 : 0));
        return { v: v, signal: I().ema(v, p.e) };
      },
    },
    {
      id: 'rvix', name: 'Chỉ số biến động tương đối (RVI)', short: 'RVI', cat: 'vol', desc: 'relative volatility index',
      params: [len(10), num('ema', 'Độ dài làm mượt', 14, 1, 200), src()],
      plots: [line('v', 'RVI', '#7e57c2')], levels: [80, 50, 20], band: [20, 80], min: 0, max: 100,
      calc: (c, p) => {
        const x = source(c, p.src), sd = stdevN(x, p.len), d = diff(x);
        const u = I().ema(sd.map((v, i) => (v == null || d[i] == null ? null : d[i] <= 0 ? 0 : v)), p.ema), l = I().ema(sd.map((v, i) => (v == null || d[i] == null ? null : d[i] > 0 ? 0 : v)), p.ema);
        return { v: zip(u, l, (a, b) => (a + b ? (100 * a) / (a + b) : 50)) };
      },
    },
    {
      id: 'rci', name: 'Chỉ số tương quan thứ hạng (RCI)', short: 'RCI', cat: 'osc', desc: 'rank correlation index spearman',
      params: [len(10), src()], plots: [line('v', 'RCI', '#2962ff')], levels: [80, 0, -80], min: -100, max: 100,
      calc: (c, p) => {
        const x = source(c, p.src), n = p.len;
        return { v: x.map((v, i) => {
          if (i < n - 1) return null;
          const w = x.slice(i - n + 1, i + 1);
          if (w.some((y) => y == null)) return null;
          let d2 = 0;
          for (let k = 0; k < n; k++) {
            let lt = 0, eqn = 0;
            for (let j = 0; j < n; j++) { if (w[j] < w[k]) lt++; else if (w[j] === w[k]) eqn++; }
            const r = lt + (eqn + 1) / 2, t = k + 1; // hạng giá (trung bình khi bằng nhau) so với hạng thời gian
            d2 += (r - t) * (r - t);
          }
          return (1 - (6 * d2) / (n * (n * n - 1))) * 100;
        }) };
      },
    },
    {
      id: 'gmma', name: 'Dải trung bình Guppy (GMMA)', short: 'GMMA', cat: 'ma', overlay: true, desc: 'guppy multiple moving average',
      params: [src()],
      plots: [3, 5, 8, 10, 12, 15].map((n) => line('s' + n, 'EMA ' + n, '#00bcd4')).concat([30, 35, 40, 45, 50, 60].map((n) => line('l' + n, 'EMA ' + n, '#f23645'))),
      calc: (c, p) => { const x = source(c, p.src), o = {}; [3, 5, 8, 10, 12, 15].forEach((n) => { o['s' + n] = I().ema(x, n); }); [30, 35, 40, 45, 50, 60].forEach((n) => { o['l' + n] = I().ema(x, n); }); return o; },
    },
    {
      id: 'macross', name: 'Giao cắt hai đường trung bình (MA Cross)', short: 'MA Cross', cat: 'ma', overlay: true, desc: 'moving average cross giao cat',
      params: [num('fast', 'Nhanh', 9, 1, 500), num('slow', 'Chậm', 21, 1, 500), pick('kind', 'Loại', 'sma', [{ value: 'sma', label: 'SMA' }, { value: 'ema', label: 'EMA' }]), src()],
      plots: [line('fast', 'Nhanh', '#43a047'), line('slow', 'Chậm', '#f23645'), { key: 'cross', title: 'Giao cắt', color: '#2962ff', type: 'dot' }],
      calc: (c, p) => {
        const x = source(c, p.src), f = p.kind === 'ema' ? I().ema : I().sma, a = f(x, p.fast), b = f(x, p.slow);
        return { fast: a, slow: b, cross: a.map((v, i) => (i > 0 && v != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && (v - b[i]) * (a[i - 1] - b[i - 1]) < 0 ? v : null)) };
      },
    },
    {
      id: 'mac', name: 'Kênh trung bình động', short: 'MAC', cat: 'band', overlay: true, desc: 'moving average channel high low',
      params: [num('up', 'Độ dài trên', 20, 1, 500), num('dn', 'Độ dài dưới', 20, 1, 500)],
      plots: [line('up', 'Trên', '#2962ff'), line('dn', 'Dưới', '#2962ff')],
      calc: (c, p) => ({ up: I().sma(c.high, p.up), dn: I().sma(c.low, p.dn) }),
    },
    {
      id: 'chopzone', name: 'Vùng đi ngang (Chop Zone)', short: 'Chop Zone', cat: 'band', desc: 'chop zone goc ema 34 di ngang',
      params: [num('len', 'Độ dài EMA', 34, 2, 200), num('range', 'Độ dài khoảng giá', 30, 2, 200)],
      plots: [Object.assign(bar('v', 'Góc EMA', '#ffeb3b', '#ffeb3b'), { noTitle: true, states: { 10: '#26c6da', 11: '#43a047', 12: '#a5d6a7', 13: '#00e676', 14: '#d50000', 15: '#e91e63', 16: '#ff6d00', 17: '#ffb74d', 18: '#fdd835' } })],
      min: 0, max: 1,
      calc: (c, p) => {
        // Góc nghiêng EMA (độ) như Chop Zone của TradingView: chuẩn hóa theo khoảng giá 30 nến; tô màu theo góc.
        const n = c.close.length, e = I().ema(c.close, p.len), hh = I().highest(c.high, p.range), ll = I().lowest(c.low, p.range);
        const v = nulls(n), sg = nulls(n), ang = nulls(n);
        for (let i = 1; i < n; i++) {
          if (e[i] == null || e[i - 1] == null || hh[i] == null || !(hh[i] > ll[i])) continue;
          const avg = (c.high[i] + c.low[i] + c.close[i]) / 3, span = (25 / (hh[i] - ll[i])) * ll[i];
          const y2 = ((e[i - 1] - e[i]) / avg) * span, a = Math.round((180 * Math.acos(1 / Math.sqrt(1 + y2 * y2))) / Math.PI);
          const g = y2 > 0 ? -a : a;
          ang[i] = g; v[i] = 1;
          sg[i] = g >= 5 ? 10 : g >= 3.57 ? 11 : g >= 2.14 ? 12 : g >= 0.71 ? 13 : g <= -5 ? 14 : g <= -3.57 ? 15 : g <= -2.14 ? 16 : g <= -0.71 ? 17 : 18;
        }
        return { v: v, _s_v: sg, ang: ang };
      },
    },
    {
      id: 'trendstr', name: 'Chỉ số sức mạnh xu hướng (Trend Strength Index)', short: 'TSI xu hướng', cat: 'osc', desc: 'trend strength index tuong quan gia thoi gian',
      params: [len(14), src()], plots: [line('v', 'Sức mạnh', '#2962ff')], levels: [0.5, 0, -0.5], min: -1, max: 1,
      calc: (c, p) => {
        // Hệ số tương quan Pearson giữa giá và số thứ tự nến trong p.len nến (1 = tăng đều, −1 = giảm đều).
        const x = source(c, p.src), n = x.length, L = p.len, v = nulls(n);
        for (let i = L - 1; i < n; i++) {
          let sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0, ok = true;
          for (let k = 0; k < L; k++) { const y = x[i - L + 1 + k]; if (y == null) { ok = false; break; } sx += k; sy += y; sxy += k * y; sxx += k * k; syy += y * y; }
          if (!ok) continue;
          const d = Math.sqrt((L * sxx - sx * sx) * (L * syy - sy * sy));
          v[i] = d ? (L * sxy - sx * sy) / d : 0;
        }
        return { v: v };
      },
    },
    {
      id: 'median', name: 'Trung vị giá + dải ATR (Median)', short: 'Median', cat: 'band', overlay: true, desc: 'median trung vi atr band',
      params: [num('len', 'Độ dài trung vị', 3, 1, 100), num('atr', 'Độ dài ATR', 14, 1, 200), num('mult', 'Hệ số ATR', 2, 0.1, 10, 0.1), pick('src', 'Nguồn giá', 'hl2', SOURCES)],
      plots: [line('m', 'Trung vị', '#ff6d00', { width: 2 }), line('up', 'Trên', '#26a69a'), line('dn', 'Dưới', '#ef5350')],
      calc: (c, p) => {
        const x = source(c, p.src), n = x.length, a = I().atr(c.high, c.low, c.close, p.atr);
        const m = x.map((_, i) => { if (i < p.len - 1) return null; const w = x.slice(i - p.len + 1, i + 1).sort((u, z) => u - z), h = w.length >> 1; return w.length % 2 ? w[h] : (w[h - 1] + w[h]) / 2; });
        return { m: m, up: zip(m, a, (u, z) => u + p.mult * z), dn: zip(m, a, (u, z) => u - p.mult * z) };
      },
    },
    {
      id: 'ac', name: 'Dao động gia tốc (Accelerator Oscillator)', short: 'AC', cat: 'osc', desc: 'accelerator oscillator bill williams',
      params: [num('fast', 'Nhanh', 5, 1, 100), num('slow', 'Chậm', 34, 1, 300), num('sig', 'Làm mượt', 5, 1, 100)],
      plots: [bar('v', 'AC', '#26a69a', '#ef5350')], levels: [0],
      calc: (c, p) => {
        const ao = awesome(c, p.fast, p.slow), m = I().sma(ao, p.sig), v = zip(ao, m, (a, b) => a - b);
        return { v: v, _s_v: v.map((x, i) => (v[i - 1] != null && x != null ? (x >= v[i - 1] ? 1 : -1) : 1)) };
      },
    },
    {
      id: 'stderr', name: 'Sai số chuẩn (Standard Error)', short: 'Std Err', cat: 'band', desc: 'standard error hoi quy',
      params: [len(21), src()], plots: [line('v', 'Sai số chuẩn', '#2962ff')],
      calc: (c, p) => ({ v: stdErr(source(c, p.src), p.len).se }),
    },
    {
      id: 'sebands', name: 'Dải sai số chuẩn (Standard Error Bands)', short: 'SE Bands', cat: 'band', overlay: true, desc: 'standard error bands hoi quy',
      params: [len(21), num('mult', 'Hệ số', 2, 0.1, 10, 0.1), num('avg', 'Làm mượt', 3, 1, 50), src()],
      plots: [line('upper', 'Trên', '#2962ff'), line('mid', 'Giữa', '#ff6d00'), line('lower', 'Dưới', '#2962ff')],
      fills: [{ a: 'upper', b: 'lower', color: '#2962ff' }],
      calc: (c, p) => {
        const r = stdErr(source(c, p.src), p.len);
        const up = zip(r.reg, r.se, (a, b) => a + p.mult * b), dn = zip(r.reg, r.se, (a, b) => a - p.mult * b);
        return { upper: I().sma(up, p.avg), mid: I().sma(r.reg, p.avg), lower: I().sma(dn, p.avg) };
      },
    },
    {
      id: 'asi', name: 'Chỉ số dao động tích lũy (Accumulative Swing Index)', short: 'ASI', cat: 'osc', desc: 'accumulative swing index wilder',
      params: [num('limit', 'Biên độ giới hạn', 10, 0.1, 10000, 0.1)], plots: [line('v', 'ASI', '#2962ff')],
      calc: (c, p) => {
        // Swing Index của Wilder cộng dồn (T = biên độ giới hạn như tham số "Limit Move Value" của TradingView).
        const n = c.close.length, v = nulls(n);
        let acc = 0;
        for (let i = 1; i < n; i++) {
          const H = c.high[i], L = c.low[i], C1 = c.close[i - 1], O1 = c.open[i - 1], Cc = c.close[i], O = c.open[i];
          const a = Math.abs(H - C1), b = Math.abs(L - C1), cc = Math.abs(H - L), d = Math.abs(C1 - O1);
          const R = a >= b && a >= cc ? a - 0.5 * b + 0.25 * d : b >= a && b >= cc ? b - 0.5 * a + 0.25 * d : cc + 0.25 * d;
          const K = Math.max(a, b);
          if (R) acc += (50 * (Cc - C1 + 0.5 * (Cc - O) + 0.25 * (C1 - O1)) / R) * (K / p.limit);
          v[i] = acc;
        }
        return { v: v };
      },
    },
    {
      id: 'woodies', name: 'CCI kiểu Woodie (Woodies CCI)', short: 'Woodies CCI', cat: 'osc', desc: 'woodies cci turbo',
      params: [num('len', 'CCI', 14, 1, 200), num('turbo', 'CCI nhanh (Turbo)', 6, 1, 100)],
      plots: [Object.assign(bar('h', 'Cột CCI', '#26a69a', '#ef5350'), { noTitle: true }), line('v', 'CCI', '#2962ff'), line('t', 'Turbo', '#ff6d00')], levels: [100, 0, -100],
      calc: (c, p) => {
        const v = I().cci(c.high, c.low, c.close, p.len), t = I().cci(c.high, c.low, c.close, p.turbo);
        return { h: v, v: v, t: t, _s_h: v.map((x) => (x == null || x >= 0 ? 1 : -1)) };
      },
    },
    {
      id: 'machannel', name: 'Kênh trung bình động (Moving Average Channel)', short: 'MA Channel', cat: 'band', overlay: true, desc: 'moving average channel sma high low',
      params: [num('up', 'Độ dài trên', 20, 1, 500), num('dn', 'Độ dài dưới', 20, 1, 500), num('upOff', 'Dịch trên', 0, 0, 100), num('dnOff', 'Dịch dưới', 0, 0, 100)],
      plots: [line('upper', 'Trên', '#2962ff'), line('lower', 'Dưới', '#ff6d00')], fills: [{ a: 'upper', b: 'lower', color: '#2962ff' }],
      calc: (c, p) => ({ upper: shift(I().sma(c.high, p.up), p.upOff), lower: shift(I().sma(c.low, p.dn), p.dnOff) }),
    },
    {
      id: 'majority', name: 'Quy tắc đa số (Majority Rule)', short: 'Majority', cat: 'osc', desc: 'majority rule ty le nen tang',
      params: [len(14)], plots: [line('v', '% nến tăng', '#2962ff')], levels: [50], min: 0, max: 100,
      calc: (c, p) => {
        const n = c.close.length, v = nulls(n);
        for (let i = p.len; i < n; i++) { let up = 0; for (let k = i - p.len + 1; k <= i; k++) if (c.close[k] > c.close[k - 1]) up++; v[i] = (100 * up) / p.len; }
        return { v: v };
      },
    },
    {
      id: 'hl52', name: 'Cao / thấp 52 tuần (52 Week High/Low)', short: 'Cao thấp 52T', cat: 'band', overlay: true, desc: '52 week high low dinh day nam',
      params: [num('weeks', 'Số tuần', 52, 1, 260)],
      plots: [line('hi', 'Cao 52T', '#26a69a', { width: 1 }), line('lo', 'Thấp 52T', '#ef5350', { width: 1 })],
      calc: (c, p) => {
        // Cao nhất / thấp nhất trong p.weeks tuần lịch tính tới mỗi nến (theo thời gian, đúng cả khung phút / giờ).
        const span = p.weeks * 7 * 86400000;
        return { hi: rollTime(c.time, c.high, span, true), lo: rollTime(c.time, c.low, span, false) };
      },
    },
    {
      id: 'rvwap', name: 'VWAP trượt (Rolling VWAP)', short: 'VWAP trượt', cat: 'ma', overlay: true, desc: 'rolling vwap trung binh theo khoi luong truot',
      params: [num('days', 'Số ngày', 30, 1, 365), pick('src', 'Nguồn giá', 'hlc3', SOURCES)], plots: [line('v', 'VWAP trượt', '#2962ff')],
      calc: (c, p) => {
        // Σ(giá × KL) / ΣKL của các nến trong p.days ngày lịch gần nhất.
        const x = source(c, p.src), n = x.length, v = nulls(n), span = p.days * 86400000;
        let j = 0, pv = 0, vv = 0;
        for (let i = 0; i < n; i++) {
          if (x[i] != null) { pv += x[i] * c.volume[i]; vv += c.volume[i]; }
          while (j < i && c.time[i] - c.time[j] >= span) { if (x[j] != null) { pv -= x[j] * c.volume[j]; vv -= c.volume[j]; } j++; }
          v[i] = vv > 0 ? pv / vv : x[i];
        }
        return { v: v };
      },
    },
    {
      id: 'techrating', name: 'Đánh giá kỹ thuật (Technical Ratings)', short: 'Đánh giá', cat: 'osc', desc: 'technical ratings tong hop ma dao dong mua ban',
      params: [pick('mode', 'Tính theo', 'all', [{ value: 'all', label: 'MA + dao động' }, { value: 'ma', label: 'Chỉ MA' }, { value: 'osc', label: 'Chỉ dao động' }])],
      plots: [bar('v', 'Đánh giá', '#26a69a', '#ef5350'), line('ma', 'Trung bình động', '#2962ff'), line('osc', 'Dao động', '#ff9800')],
      levels: [0.5, 0.1, -0.1, -0.5], min: -1, max: 1,
      calc: (c, p) => techRating(c, p.mode),
    },
  ];
  LIST.push.apply(LIST, MORE);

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

  // Khung thời gian riêng của chỉ báo (MTF). Không cho chỉ báo tự vẽ (hồ sơ KL…), KL và chỉ báo cần dữ liệu ngoài nến.
  const MTF_KEYS = ['15', '60', '240', 'D', 'W', 'M'];
  const MTF_LABEL = { 15: '15 phút', 60: '1 giờ', 240: '4 giờ', D: 'Ngày', W: 'Tuần', M: 'Tháng' };
  function mtfOk(id) { const sd = get(id); return !!sd && !sd.custom && !sd.ext && id !== 'vol'; }
  // Số giây của một khung ('15', 'D', …) để so khung chỉ báo với khung biểu đồ.
  function mtfSec(k) { return k === 'D' ? 86400 : k === 'W' ? 604800 : k === 'M' ? 2592000 : /^\d+$/.test(String(k)) ? +k * 60 : 0; }
  // Gộp nến theo khung k (giờ Việt Nam; tuần bắt đầu thứ Hai) → { bars, idx: chỉ số nhóm của từng nến, last: nến cuối mỗi nhóm }. Hàm thuần.
  function mtfGroup(list, k) {
    const VN = 7 * 3600, out = [], idx = new Array(list.length), last = [];
    const key = (t) => {
      const s = (t > 1e12 ? t / 1000 : t) + VN, d = Math.floor(s / 86400);
      if (k === 'D') return d;
      if (k === 'W') return Math.floor((d + 3) / 7); // 1/1/1970 là thứ Năm
      if (k === 'M') { const dt = new Date(d * 86400000); return dt.getUTCFullYear() * 12 + dt.getUTCMonth(); }
      return Math.floor(s / (+k * 60));
    };
    let prev = null;
    list.forEach((b, i) => {
      const kk = key(b.timestamp != null ? b.timestamp : b.time);
      if (kk !== prev) {
        out.push({ timestamp: b.timestamp, time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0, turnover: b.turnover || 0 });
        prev = kk;
      } else {
        const g = out[out.length - 1];
        g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close;
        g.volume += b.volume || 0; g.turnover += b.turnover || 0;
      }
      idx[i] = out.length - 1;
      last[out.length - 1] = i;
    });
    return { bars: out, idx: idx, last: last };
  }
  // Trải kết quả tính trên nến khung lớn về từng nến biểu đồ, không nhìn trước (như "Chờ khung thời gian đóng" của TradingView):
  // nến cuối của một nhóm đã đóng lấy giá trị nhóm đó; các nến còn lại lấy giá trị nhóm liền trước. Nhóm cuối (đang chạy) chưa tính.
  function mtfSpread(res, g, n) {
    const out = new Array(n), empty = {}, done = g.bars.length - 1; // nhóm cuối coi như chưa đóng
    for (let i = 0; i < n; i++) {
      const b = g.idx[i], closed = b < done && g.last[b] === i;
      const r = closed ? res[b] : res[b - 1];
      out[i] = r || empty;
    }
    return out;
  }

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
    // Chỉ hiện ở khung phút / giờ ('intra') hoặc khung ngày trở lên ('day'), như tab Hiển thị của TradingView.
    if (inst.vis === 'intra' || inst.vis === 'day') out.vis = inst.vis;
    // Tính trên khung thời gian lớn hơn biểu đồ (như ô "Khung thời gian" của chỉ báo trên TradingView): 15 / 60 / 240 phút, D, W, M.
    if (MTF_KEYS.indexOf(inst.tf) >= 0 && mtfOk(inst.id)) out.tf = inst.tf;
    // Tính trên đường `key` của chỉ báo `uid` (cùng ô); chỉ khi chỉ báo có tham số Nguồn giá. Nguồn bị xóa thì chart.js bỏ trường này.
    // Chuyển chỗ vẽ (như "Chuyển tới" của TradingView): 'price' cho chỉ báo khung riêng, 'own' cho chỉ báo trên giá; không cho chỉ báo tự vẽ (hồ sơ KL…) và KL.
    const sd = get(inst.id);
    if (!sd.custom && inst.id !== 'vol' && ((inst.pane === 'price' && !sd.overlay) || (inst.pane === 'own' && sd.overlay))) out.pane = inst.pane;
    const on = inst.on;
    if (on && hasSource(get(inst.id)) && typeof on.uid === 'string' && /^[a-z0-9_]{1,24}$/i.test(on.uid) && typeof on.key === 'string' && /^[a-z0-9_]{1,24}$/i.test(on.key) && on.uid !== out.uid) out.on = { uid: on.uid, key: on.key };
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
    return labelBase(inst) + (inst && inst.tf ? ' · ' + MTF_LABEL[inst.tf] : '');
  }
  function labelBase(inst) {
    const s = get(inst.id);
    if (!s) return inst.id;
    const parts = [];
    s.params.forEach((x) => {
      const v = inst.params[x.key];
      if (v == null) return; // tham số mới thêm, instance cũ chưa có
      if (x.options) {
        if (x.key === 'src' && v === 'close') return;
        if (x.key === 'bench') return; // chỉ số để so: ChartView ghi tên chỉ số thật vào cuối nhãn
        if (x.hideDef && v === x.def) return; // lựa chọn mặc định không ghi vào tên (BB: kiểu đường giữa SMA)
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
  function calcRaw(s, list, params, ext) {
    const p = cleanParams(s.id, params);
    const key = s.id + '|' + JSON.stringify(p), sig = sigOf(list);
    const hit = !ext && CACHE[key];
    if (hit && hit.sig === sig) return hit.r;
    const c = columns(list);
    if (ext && hasSource(s)) c.__ext = list.map((_, i) => (ext[i] == null || !isFinite(ext[i]) ? null : +ext[i]));
    if (ext && s.ext) c.__fx = list.map((_, i) => (ext[i] == null || !isFinite(ext[i]) ? null : +ext[i]));
    const r = s.calc(c, p) || {};
    if (ext) return r;
    if (s.shapes) CACHE[key] = { sig: sig, r: r };
    return r;
  }

  // Hình vẽ thêm của chỉ báo (vùng, đường mức, nhãn Mua/Bán…): { boxes, lines, segs, labels } hoặc null.
  function shapes(id, list, params) {
    const s = get(id);
    if (!s || !s.shapes || !list || !list.length) return null;
    return calcRaw(s, list, params).__shapes || null;
  }

  // Chỉ báo có tham số "Nguồn giá" mới tính được trên đường của chỉ báo khác (như "Thêm chỉ báo trên chỉ báo" của TradingView).
  function hasSource(s) { return !!(s && s.params.some((x) => x.key === 'src')); }
  // ext (tùy chọn): mảng giá trị nguồn thay cho giá (chỉ dùng khi chỉ báo có tham số src).
  function compute(id, list, params, ext) {
    const s = get(id);
    if (!s || !list || !list.length) return (list || []).map(() => ({}));
    const r = calcRaw(s, list, params, ext);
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
    get: get, hasSource: hasSource, defaults: defaults, cleanParams: cleanParams, defaultColors: defaultColors,
    normalize: normalize, normalizeList: normalizeList, create: create, label: label, compute: compute,
    MTF_KEYS: MTF_KEYS, MTF_LABEL: MTF_LABEL, mtfOk: mtfOk, mtfSec: mtfSec, mtfGroup: mtfGroup, mtfSpread: mtfSpread,
    search: search, fold: fold, fromLegacy: fromLegacy, shapes: shapes, kit: KIT,
    // để kiểm thử
    profileSessions: profileSessions, tpoSessions: tpoSessions, tpoLetter: tpoLetter, ribbonLengths: ribbonLengths,
    autoFib: autoFib, bubbles: bubbles, volumeProfile: volumeProfile, columns: columns,
    _: { zigzag: zigzag, zigzagPivots: zigzagPivots, pivots: pivots, valueArea: valueArea, tpoProfile: tpoProfile, linregValue: linregValue, sessionRanges: sessionRanges, profilePeriod: profilePeriod, anchoredVwap: anchoredVwap, periodKey: periodKey, vwma: vwma, dema: dema, tema: tema, columns: columns },
  };
})();

if (typeof module !== 'undefined') module.exports = VST.chartStudies;
