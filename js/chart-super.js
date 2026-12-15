// Siêu chỉ báo bổ sung cho Đồ thị kỹ thuật — hàm thuần, chạy được trong Node.
// Các chỉ báo nổi tiếng trên TradingView hoặc của trader có tên tuổi, CHỈ dùng dữ liệu nến (mở/cao/thấp/đóng/khối lượng).
// Công thức viết lại theo mô tả công khai của tác giả (không chép mã nguồn), tên tác giả ghi ở trường `author`.
// Nạp TRƯỚC js/chart-studies.js, vì chart-studies.js gọi VST.chartSuper(kit) lúc dựng danh mục.
// Mỗi chỉ báo cùng dạng với js/chart-studies.js; thêm `shapes: true` khi calc trả '__shapes' = { boxes, lines, segs, labels }
// (vùng, đường mức, đoạn nối, nhãn Mua/Bán) — js/chart.js vẽ trên khung giá. side: 1 = phía mua (xanh), −1 = phía bán (đỏ), 0 = trung tính.
window.VST = window.VST || {};

VST.chartSuper = function (K) {
  const I = K.I, nulls = K.nulls, num = K.num, pick = K.pick, len = K.len, src = K.src, line = K.line, bar = K.bar;
  const UP = K.UP, DOWN = K.DOWN;
  const nn = (v) => v != null && isFinite(v);

  // ---------- Hàm phụ ----------

  function trueRange(c) {
    return c.close.map((_, i) => (i ? Math.max(c.high[i] - c.low[i], Math.abs(c.high[i] - c.close[i - 1]), Math.abs(c.low[i] - c.close[i - 1])) : c.high[i] - c.low[i]));
  }

  // Trung bình Wilder (RMA), bỏ qua null ở đầu.
  function rma(values, p) {
    const out = nulls(values.length);
    let prev = null, sum = 0, cnt = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!nn(v)) continue;
      if (prev == null) { sum += v; cnt++; if (cnt === p) { prev = sum / p; out[i] = prev; } }
      else { prev = (prev * (p - 1) + v) / p; out[i] = prev; }
    }
    return out;
  }

  const atrOf = (c, p) => rma(trueRange(c), p);

  // Tách một đường thành 2 đường màu theo hướng (dir 1 / −1), nối liền ở điểm đổi màu.
  function split(v, dir) {
    const n = v.length, up = nulls(n), dn = nulls(n);
    for (let i = 0; i < n; i++) {
      if (!nn(v[i])) continue;
      if (dir[i] > 0) up[i] = v[i]; else if (dir[i] < 0) dn[i] = v[i];
      // Đường cũ kéo thêm tới nến đổi hướng (chỉ dùng dữ liệu đến nến i).
      if (i && nn(v[i - 1]) && dir[i - 1] !== dir[i]) { if (dir[i - 1] > 0) up[i] = v[i]; else if (dir[i - 1] < 0) dn[i] = v[i]; }
    }
    return { up: up, dn: dn };
  }

  function newShapes() { return { boxes: [], lines: [], segs: [], labels: [] }; }
  // Nhãn Mua (dưới đáy nến) / Bán (trên đỉnh nến).
  function signal(sh, c, i, side, text) {
    sh.labels.push({ i: i, price: side > 0 ? c.low[i] : c.high[i], side: side, pos: side > 0 ? 'below' : 'above', text: text || (side > 0 ? 'Mua' : 'Bán') });
  }
  // Nhãn khi hướng đổi (bỏ lần xác định hướng đầu tiên).
  function flips(sh, c, dir, on) {
    if (on === 'off') return;
    let prev = 0;
    for (let i = 0; i < dir.length; i++) {
      const d = dir[i] || 0;
      if (d && prev && d !== prev) signal(sh, c, i, d);
      if (d) prev = d;
    }
  }

  // Điểm xoay đỉnh / đáy: cao nhất (thấp nhất) trong L nến hai bên; xác nhận ở nến i + L.
  function swings(high, low, L) {
    const n = high.length, hi = [], lo = [];
    for (let i = L; i < n - L; i++) {
      let isH = true, isL = true;
      for (let k = 1; k <= L && (isH || isL); k++) {
        if (high[i - k] > high[i] || high[i + k] >= high[i]) isH = false;
        if (low[i - k] < low[i] || low[i + k] <= low[i]) isL = false;
      }
      if (isH) hi.push({ i: i, price: high[i], conf: i + L });
      if (isL) lo.push({ i: i, price: low[i], conf: i + L });
    }
    return { hi: hi, lo: lo };
  }

  // Hồi quy hạt nhân Gauss chỉ dùng dữ liệu quá khứ (điểm cuối, không vẽ lại).
  function kernelEnd(x, h, maxJ) {
    const n = x.length, out = nulls(n);
    const J = Math.max(1, Math.min(maxJ || 500, Math.ceil(h * 7)));
    const w = [];
    for (let j = 0; j < J; j++) w.push(Math.exp(-(j * j) / (2 * h * h)));
    for (let i = 0; i < n; i++) {
      let s = 0, sw = 0;
      for (let j = 0; j < J && j <= i; j++) { const v = x[i - j]; if (!nn(v)) break; s += v * w[j]; sw += w[j]; }
      if (sw > 0) out[i] = s / sw;
    }
    return out;
  }

  // Trung bình trượt của các giá trị có được, tối đa p phần tử (đầu chuỗi dùng số phần tử đang có).
  function meanUpTo(values, p) {
    const n = values.length, out = nulls(n);
    let s = 0, cnt = 0;
    const q = [];
    for (let i = 0; i < n; i++) {
      const v = values[i];
      if (nn(v)) { q.push(v); s += v; cnt++; } else q.push(null);
      if (q.length > p) { const o = q.shift(); if (nn(o)) { s -= o; cnt--; } }
      if (cnt) out[i] = s / cnt;
    }
    return out;
  }

  // Chuẩn hóa về 0–1 theo min / max từ đầu chuỗi tới nến hiện tại (không nhìn trước).
  function runNorm(values) {
    let lo = Infinity, hi = -Infinity;
    return values.map((v) => {
      if (!nn(v)) return null;
      lo = Math.min(lo, v); hi = Math.max(hi, v);
      return hi > lo ? (v - lo) / (hi - lo) : 0.5;
    });
  }

  function wavetrend(c, n1, n2) {
    const ap = c.close.map((v, i) => (c.high[i] + c.low[i] + v) / 3);
    const esa = I().ema(ap, n1);
    const d = I().ema(ap.map((v, i) => (esa[i] == null ? null : Math.abs(v - esa[i]))), n1);
    const ci = ap.map((v, i) => (esa[i] != null && d[i] != null ? (d[i] ? (v - esa[i]) / (0.015 * d[i]) : 0) : null));
    const wt1 = I().ema(ci, n2);
    return { wt1: wt1, wt2: I().smaSkip(wt1, 4) };
  }

  const fill = (a, b) => ({ a: a, b: b, color: UP, down: DOWN });
  const dirLines = (title) => [line('up', title + ' tăng', UP, { width: 2 }), line('dn', title + ' giảm', DOWN, { width: 2 })];
  const sigParam = () => pick('sig', 'Nhãn Mua / Bán', 'on', K.ONOFF);

  // ---------- Trên khung giá ----------

  // UT Bot: đường dừng lỗ trượt theo ATR; giá cắt lên / xuống đường → Mua / Bán.
  function utbot(c, p) {
    const n = c.close.length, a = atrOf(c, p.len), stop = nulls(n), dir = nulls(n), sh = newShapes();
    for (let i = 0; i < n; i++) {
      if (a[i] == null) continue;
      const x = c.close[i], loss = p.key * a[i], s1 = stop[i - 1], x1 = c.close[i - 1];
      let s;
      if (s1 == null) s = x - loss;
      else if (x > s1 && x1 > s1) s = Math.max(s1, x - loss);
      else if (x < s1 && x1 < s1) s = Math.min(s1, x + loss);
      else s = x > s1 ? x - loss : x + loss;
      stop[i] = s;
      dir[i] = x > s ? 1 : x < s ? -1 : (dir[i - 1] || 1);
      if (s1 != null && p.sig !== 'off') {
        if (x > s && x1 <= s1) signal(sh, c, i, 1);
        else if (x < s && x1 >= s1) signal(sh, c, i, -1);
      }
    }
    const r = split(stop, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // SSL Channel: SMA của giá cao và giá thấp, đổi chỗ khi giá đóng cửa vượt ra ngoài.
  function ssl(c, p) {
    const n = c.close.length, h = I().sma(c.high, p.len), l = I().sma(c.low, p.len);
    const up = nulls(n), dn = nulls(n), dir = nulls(n), sh = newShapes();
    let hlv = 0;
    for (let i = 0; i < n; i++) {
      if (h[i] == null) continue;
      hlv = c.close[i] > h[i] ? 1 : c.close[i] < l[i] ? -1 : hlv;
      dir[i] = hlv || 1;
      up[i] = hlv < 0 ? l[i] : h[i];
      dn[i] = hlv < 0 ? h[i] : l[i];
    }
    flips(sh, c, dir, p.sig);
    return { up: up, dn: dn, __shapes: sh };
  }

  // Chandelier Exit: dừng lỗ treo từ đỉnh (đáy) gần nhất cách k × ATR.
  function chandelier(c, p) {
    const n = c.close.length, a = atrOf(c, p.len);
    const hs = p.useClose === 'on' ? c.close : c.high, ls = p.useClose === 'on' ? c.close : c.low;
    const hh = I().highest(hs, p.len), ll = I().lowest(ls, p.len);
    const L = nulls(n), S = nulls(n), dir = nulls(n), v = nulls(n), sh = newShapes();
    for (let i = 0; i < n; i++) {
      if (a[i] == null || hh[i] == null) continue;
      let lo = hh[i] - p.mult * a[i], so = ll[i] + p.mult * a[i];
      const L1 = L[i - 1], S1 = S[i - 1];
      if (L1 != null && c.close[i - 1] > L1) lo = Math.max(lo, L1);
      if (S1 != null && c.close[i - 1] < S1) so = Math.min(so, S1);
      L[i] = lo; S[i] = so;
      const d1 = dir[i - 1] || 1;
      dir[i] = S1 != null && c.close[i] > S1 ? 1 : L1 != null && c.close[i] < L1 ? -1 : d1;
      v[i] = dir[i] > 0 ? lo : so;
    }
    flips(sh, c, dir, p.sig);
    const r = split(v, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // Half Trend: theo dõi đỉnh thấp nhất / đáy cao nhất trong `amp` nến; đảo chiều khi trung bình giá vượt qua và nến xác nhận.
  function halftrend(c, p) {
    const n = c.close.length, amp = p.amp;
    const hp = I().highest(c.high, amp), lp = I().lowest(c.low, amp);
    const hma = I().sma(c.high, amp), lma = I().sma(c.low, amp);
    const ht = nulls(n), dir = nulls(n), sh = newShapes();
    let trend = 0, next = 0, maxLow = null, minHigh = null, up = null, down = null, prevTrend = null;
    for (let i = 1; i < n; i++) {
      if (hp[i] == null || hma[i] == null) continue;
      if (maxLow == null) { maxLow = c.low[i - 1]; minHigh = c.high[i - 1]; }
      if (next === 1) {
        maxLow = Math.max(lp[i], maxLow);
        if (hma[i] < maxLow && c.close[i] < c.low[i - 1]) { trend = 1; next = 0; minHigh = hp[i]; }
      } else {
        minHigh = Math.min(hp[i], minHigh);
        if (lma[i] > minHigh && c.close[i] > c.high[i - 1]) { trend = 0; next = 1; maxLow = lp[i]; }
      }
      if (trend === 0) {
        if (prevTrend != null && prevTrend !== 0) up = down != null ? down : maxLow;
        else up = up == null ? maxLow : Math.max(maxLow, up);
      } else if (prevTrend != null && prevTrend !== 1) down = up != null ? up : minHigh;
      else down = down == null ? minHigh : Math.min(minHigh, down);
      prevTrend = trend;
      ht[i] = trend === 0 ? up : down;
      dir[i] = trend === 0 ? 1 : -1;
    }
    flips(sh, c, dir, p.sig);
    const r = split(ht, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // Range Filter: giá được lọc qua "khoảng trung bình" (EMA kép của |Δgiá|) × hệ số; dải trên / dưới = bộ lọc ± khoảng.
  function rangeFilter(c, p) {
    const n = c.close.length, x = c.close;
    const d = x.map((v, i) => (i ? Math.abs(v - x[i - 1]) : null));
    const r1 = I().ema(d, p.len), r2 = I().ema(r1, Math.max(1, 2 * p.len - 1));
    const filt = nulls(n), hb = nulls(n), lb = nulls(n), dir = nulls(n), sh = newShapes();
    let upw = 0, dnw = 0, cond = 0;
    for (let i = 0; i < n; i++) {
      if (r2[i] == null) continue;
      const r = r2[i] * p.mult, f1 = filt[i - 1] != null ? filt[i - 1] : x[i];
      const f = x[i] > f1 ? (x[i] - r < f1 ? f1 : x[i] - r) : (x[i] + r > f1 ? f1 : x[i] + r);
      filt[i] = f; hb[i] = f + r; lb[i] = f - r;
      upw = f > f1 ? upw + 1 : f < f1 ? 0 : upw;
      dnw = f < f1 ? dnw + 1 : f > f1 ? 0 : dnw;
      dir[i] = upw > 0 ? 1 : dnw > 0 ? -1 : (dir[i - 1] || 1);
      const L = x[i] > f && upw > 0, S = x[i] < f && dnw > 0;
      const prevCond = cond;
      cond = L ? 1 : S ? -1 : cond;
      if (p.sig !== 'off' && cond && prevCond && cond !== prevCond) signal(sh, c, i, cond);
    }
    const r = split(filt, dir);
    return { up: r.up, dn: r.dn, hb: hb, lb: lb, __shapes: sh };
  }

  // Nadaraya-Watson Envelope: hồi quy hạt nhân Gauss (độ rộng h) ± k × sai số tuyệt đối trung bình.
  function nwe(c, p) {
    const n = c.close.length, x = c.close, mid = kernelEnd(x, p.h, 500);
    const mae = meanUpTo(x.map((v, i) => (mid[i] == null ? null : Math.abs(v - mid[i]))), p.win);
    const upper = nulls(n), lower = nulls(n), sh = newShapes();
    for (let i = 0; i < n; i++) {
      if (mid[i] == null || mae[i] == null || i < Math.min(p.win, 20)) continue;
      upper[i] = mid[i] + p.mult * mae[i];
      lower[i] = mid[i] - p.mult * mae[i];
      if (p.sig !== 'off' && upper[i - 1] != null) {
        if (x[i] < lower[i] && x[i - 1] >= lower[i - 1]) signal(sh, c, i, 1, '▲');
        else if (x[i] > upper[i] && x[i - 1] <= upper[i - 1]) signal(sh, c, i, -1, '▼');
      }
    }
    return { upper: upper, mid: mid.map((v, i) => (upper[i] == null ? null : v)), lower: lower, __shapes: sh };
  }

  // Hull Suite: HMA so với chính nó 2 nến trước, tô dải giữa 2 đường theo hướng.
  function hullSuite(c, p) {
    const n = c.close.length, len = p.len;
    let h;
    if (p.mode === 'ehma') {
      const e1 = I().ema(c.close, Math.max(1, Math.round(len / 2))), e2 = I().ema(c.close, len);
      h = I().ema(e1.map((v, i) => (v != null && e2[i] != null ? 2 * v - e2[i] : null)), Math.max(1, Math.round(Math.sqrt(len))));
    } else h = I().hma(c.close, len);
    const s = nulls(n), dir = nulls(n);
    for (let i = 2; i < n; i++) if (nn(h[i]) && nn(h[i - 2])) { s[i] = h[i - 2]; dir[i] = h[i] > h[i - 2] ? 1 : -1; }
    const m = h.map((v, i) => (s[i] == null ? null : v));
    const r = split(m, dir);
    return { up: r.up, dn: r.dn, m: m, s: s };
  }

  // Trend Magic: CCI ≥ 0 → đường đi theo (giá thấp − ATR), CCI < 0 → (giá cao + ATR), không lùi ngược hướng.
  function trendMagic(c, p) {
    const n = c.close.length, cci = I().cci(c.high, c.low, c.close, p.cci), a = I().sma(trueRange(c), p.atr);
    const v = nulls(n), dir = nulls(n), sh = newShapes();
    for (let i = 0; i < n; i++) {
      if (cci[i] == null || a[i] == null) continue;
      const upT = c.low[i] - a[i] * p.mult, dnT = c.high[i] + a[i] * p.mult, m1 = v[i - 1];
      v[i] = cci[i] >= 0 ? (m1 != null && upT < m1 ? m1 : upT) : (m1 != null && dnT > m1 ? m1 : dnT);
      dir[i] = cci[i] >= 0 ? 1 : -1;
    }
    flips(sh, c, dir, p.sig);
    const r = split(v, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // Coral Trend: 6 lần làm mượt hàm mũ nối tiếp rồi tổ hợp theo hệ số cd (bộ lọc ít trễ); màu theo độ dốc.
  function coral(c, p) {
    const n = c.close.length, cd = p.cd, di = (p.len - 1) / 2 + 1, c1 = 2 / (di + 1), c2 = 1 - c1;
    const c3 = 3 * (cd * cd + cd * cd * cd), c4 = -3 * (2 * cd * cd + cd + cd * cd * cd), c5 = 3 * cd + 1 + cd * cd * cd + 3 * cd * cd;
    const v = nulls(n), dir = nulls(n), sh = newShapes();
    let i1 = 0, i2 = 0, i3 = 0, i4 = 0, i5 = 0, i6 = 0;
    for (let i = 0; i < n; i++) {
      const x = c.close[i];
      if (i === 0) { i1 = i2 = i3 = i4 = i5 = i6 = x; }
      i1 = c1 * x + c2 * i1; i2 = c1 * i1 + c2 * i2; i3 = c1 * i2 + c2 * i3;
      i4 = c1 * i3 + c2 * i4; i5 = c1 * i4 + c2 * i5; i6 = c1 * i5 + c2 * i6;
      const b = -cd * cd * cd * i6 + c3 * i5 + c4 * i4 + c5 * i3;
      if (i >= Math.min(n - 1, p.len)) {
        v[i] = b;
        dir[i] = v[i - 1] != null ? (b > v[i - 1] ? 1 : b < v[i - 1] ? -1 : dir[i - 1]) : 1;
      }
    }
    flips(sh, c, dir, p.sig);
    const r = split(v, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // Smart Money Concepts: cấu trúc thị trường (BOS = phá vỡ theo xu hướng, CHoCH = đổi tính chất), order block, khoảng trống giá trị (FVG).
  function smc(c, p) {
    const n = c.close.length, sh = newShapes(), sw = swings(c.high, c.low, p.len), a = atrOf(c, 14);
    const conf = {};
    sw.hi.forEach((x) => { (conf[x.conf] = conf[x.conf] || []).push({ t: 'h', x: x }); });
    sw.lo.forEach((x) => { (conf[x.conf] = conf[x.conf] || []).push({ t: 'l', x: x }); });
    let lastH = null, lastL = null, trend = 0;
    const obs = [];
    for (let i = 0; i < n; i++) {
      (conf[i] || []).forEach((e) => { if (e.t === 'h') lastH = { i: e.x.i, price: e.x.price, done: false }; else lastL = { i: e.x.i, price: e.x.price, done: false }; });
      if (lastH && !lastH.done && c.close[i] > lastH.price) {
        sh.segs.push({ i0: lastH.i, p0: lastH.price, i1: i, p1: lastH.price, side: 1, dash: trend < 0, text: trend < 0 ? 'CHoCH' : 'BOS' });
        trend = 1; lastH.done = true;
        if (p.ob === 'on') {
          let k = -1;
          for (let j = i - 1; j >= lastH.i; j--) if (k < 0 || c.low[j] < c.low[k]) k = j;
          if (k >= 0) obs.push({ from: k, top: c.high[k], bot: c.low[k], side: 1 });
        }
      }
      if (lastL && !lastL.done && c.close[i] < lastL.price) {
        sh.segs.push({ i0: lastL.i, p0: lastL.price, i1: i, p1: lastL.price, side: -1, dash: trend > 0, text: trend > 0 ? 'CHoCH' : 'BOS' });
        trend = -1; lastL.done = true;
        if (p.ob === 'on') {
          let k = -1;
          for (let j = i - 1; j >= lastL.i; j--) if (k < 0 || c.high[j] > c.high[k]) k = j;
          if (k >= 0) obs.push({ from: k, top: c.high[k], bot: c.low[k], side: -1 });
        }
      }
      // Order block hết hiệu lực khi giá đóng cửa xuyên qua.
      obs.forEach((o) => { if (o.to == null && i > o.from && (o.side > 0 ? c.close[i] < o.bot : c.close[i] > o.top)) o.to = i; });
    }
    [1, -1].forEach((side) => {
      obs.filter((o) => o.side === side && o.to == null).slice(-p.keep)
        .forEach((o) => sh.boxes.push({ from: o.from, top: o.top, bot: o.bot, side: side, text: side > 0 ? 'OB mua' : 'OB bán' }));
    });
    if (p.fvg === 'on') {
      const gaps = [];
      for (let i = 2; i < n; i++) {
        const th = a[i] != null ? a[i] * 0.25 : 0;
        if (c.low[i] - c.high[i - 2] > th) gaps.push({ from: i - 2, top: c.low[i], bot: c.high[i - 2], side: 1, at: i });
        else if (c.low[i - 2] - c.high[i] > th) gaps.push({ from: i - 2, top: c.low[i - 2], bot: c.high[i], side: -1, at: i });
      }
      const live = gaps.filter((g) => {
        for (let j = g.at + 1; j < n; j++) if (g.side > 0 ? c.low[j] <= g.bot : c.high[j] >= g.top) return false;
        return true;
      });
      [1, -1].forEach((side) => live.filter((g) => g.side === side).slice(-p.keep)
        .forEach((g) => sh.boxes.push({ from: g.from, top: g.top, bot: g.bot, side: side, text: 'FVG', dash: true, light: true })));
    }
    return { __shapes: sh };
  }

  // Liquidity Swings: đỉnh / đáy xoay là nơi có lệnh chờ; vẽ vùng râu nến tới khi giá quét qua, đếm số lần chạm.
  function liqSwings(c, p) {
    const n = c.close.length, sh = newShapes(), sw = swings(c.high, c.low, p.len);
    const make = (x, side) => {
      const i = x.i, top = side < 0 ? c.high[i] : Math.min(c.open[i], c.close[i]);
      const bot = side < 0 ? Math.max(c.open[i], c.close[i]) : c.low[i];
      let to = null, touch = 0, vol = 0;
      for (let j = x.conf; j < n; j++) {
        if (side < 0 ? c.high[j] > top : c.low[j] < bot) { to = j; break; }
        if (side < 0 ? c.high[j] >= bot : c.low[j] <= top) { touch++; vol += c.volume[j]; }
      }
      return { from: i, to: to, top: top, bot: bot, side: side, touch: touch, vol: vol + c.volume[i] };
    };
    const fmtV = (v) => (v >= 1e9 ? (v / 1e9).toFixed(1) + ' tỷ' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' tr' : v >= 1e3 ? Math.round(v / 1e3) + ' N' : String(Math.round(v)));
    [[sw.hi, -1], [sw.lo, 1]].forEach(([arr, side]) => {
      arr.slice(-p.keep).map((x) => make(x, side)).forEach((z) => {
        if (z.to != null && p.swept !== 'on') return;
        sh.boxes.push({ from: z.from, to: z.to, top: z.top, bot: z.bot, side: side, light: z.to != null,
          text: (z.touch ? z.touch + ' lần chạm · ' : '') + 'KL ' + fmtV(z.vol) });
        sh.lines.push({ from: z.from, to: z.to, price: side < 0 ? z.top : z.bot, side: side, dash: z.to != null });
      });
    });
    return { __shapes: sh };
  }

  // Vùng cung cầu: nến "nền" (biên độ nhỏ) ngay trước một nến bứt phá ≥ k × ATR; vùng còn hiệu lực tới khi giá đóng cửa xuyên qua.
  function sdZones(c, p) {
    const n = c.close.length, sh = newShapes(), a = atrOf(c, 14), zones = [];
    for (let i = 2; i < n; i++) {
      if (a[i - 1] == null) continue;
      const body = c.close[i] - c.open[i], base = i - 1;
      if (Math.abs(body) < p.mult * a[i - 1] || c.high[base] - c.low[base] > p.base * a[i - 1]) continue;
      const side = body > 0 ? 1 : -1;
      const top = side > 0 ? Math.max(c.open[base], c.close[base]) : c.high[base];
      const bot = side > 0 ? c.low[base] : Math.min(c.open[base], c.close[base]);
      if (!(top > bot)) continue;
      let to = null;
      for (let j = i + 1; j < n; j++) if (side > 0 ? c.close[j] < bot : c.close[j] > top) { to = j; break; }
      zones.push({ from: base, to: to, top: top, bot: bot, side: side });
    }
    [1, -1].forEach((side) => zones.filter((z) => z.side === side && z.to == null).slice(-p.keep)
      .forEach((z) => sh.boxes.push({ from: z.from, top: z.top, bot: z.bot, side: side, text: side > 0 ? 'Cầu' : 'Cung' })));
    return { __shapes: sh };
  }

  // Phân loại Lorentzian (rút gọn): k láng giềng gần nhất theo khoảng cách Lorentz trên 5 đặc trưng (RSI 14, WaveTrend, CCI, ADX, RSI 9);
  // nhãn của mẫu quá khứ = giá 4 nến sau tăng hay giảm; tổng phiếu > 0 → xu hướng tăng. Đường = hồi quy hạt nhân của giá đóng cửa.
  function lorentzian(c, p) {
    const n = c.close.length, H = 4, sh = newShapes();
    const r14 = I().rsi(c.close, 14), r9 = I().rsi(c.close, 9), wt = wavetrend(c, 10, 11).wt1;
    const cci = I().cci(c.high, c.low, c.close, 20), adx = I().dmi(c.high, c.low, c.close, 20).adx;
    const wtN = runNorm(wt), cciN = runNorm(cci);
    const F = [];
    for (let i = 0; i < n; i++) {
      const f = [r14[i] != null ? r14[i] / 100 : null, wtN[i], cciN[i], adx[i] != null ? adx[i] / 100 : null, r9[i] != null ? r9[i] / 100 : null];
      F.push(f.every(nn) ? f : null);
    }
    const lab = c.close.map((v, i) => (i + H < n ? (c.close[i + H] > v ? 1 : c.close[i + H] < v ? -1 : 0) : 0));
    const pred = nulls(n), dir = nulls(n);
    let d0 = 0;
    for (let i = 0; i < n; i++) {
      if (!F[i]) continue;
      const best = [];
      for (let j = i - H; j >= 0 && i - j <= p.max; j -= H) {
        if (!F[j]) continue;
        let d = 0;
        for (let k = 0; k < 5; k++) d += Math.log(1 + Math.abs(F[i][k] - F[j][k]));
        if (best.length < p.k) best.push([d, lab[j]]);
        else {
          let w = 0;
          for (let k = 1; k < best.length; k++) if (best[k][0] > best[w][0]) w = k;
          if (d < best[w][0]) best[w] = [d, lab[j]];
        }
      }
      if (best.length < p.k) continue;
      const s = best.reduce((t, b) => t + b[1], 0);
      pred[i] = s;
      if (s > 0) d0 = 1; else if (s < 0) d0 = -1;
      dir[i] = d0 || null;
    }
    flips(sh, c, dir, p.sig);
    const k = kernelEnd(c.close, p.h, 500).map((v, i) => (dir[i] ? v : null));
    const r = split(k, dir);
    return { up: r.up, dn: r.dn, __shapes: sh };
  }

  // MAMA / FAMA (John Ehlers): trung bình thích ứng theo pha của biến đổi Hilbert; FAMA chậm hơn, cắt nhau = đổi xu hướng.
  function mama(c, p) {
    const n = c.close.length, x = c.close.map((v, i) => (c.high[i] + c.low[i]) / 2);
    const Z = () => new Array(n).fill(0);
    const sm = Z(), det = Z(), I1 = Z(), Q1 = Z(), I2 = Z(), Q2 = Z(), Re = Z(), Im = Z(), per = Z(), sp = Z(), ph = Z();
    const M = nulls(n), Fm = nulls(n), dir = nulls(n), sh = newShapes();
    const hil = (a, i, k) => (0.0962 * a[i] + 0.5769 * a[i - 2] - 0.5769 * a[i - 4] - 0.0962 * a[i - 6]) * k;
    const DEG = 180 / Math.PI;
    let m = x[0], f = x[0];
    for (let i = 0; i < n; i++) {
      if (i < 6) { per[i] = 6; continue; }
      sm[i] = (4 * x[i] + 3 * x[i - 1] + 2 * x[i - 2] + x[i - 3]) / 10;
      const k = 0.075 * per[i - 1] + 0.54;
      det[i] = hil(sm, i, k);
      Q1[i] = hil(det, i, k);
      I1[i] = det[i - 3];
      const jI = hil(I1, i, k), jQ = hil(Q1, i, k);
      I2[i] = 0.2 * (I1[i] - jQ) + 0.8 * I2[i - 1];
      Q2[i] = 0.2 * (Q1[i] + jI) + 0.8 * Q2[i - 1];
      Re[i] = 0.2 * (I2[i] * I2[i - 1] + Q2[i] * Q2[i - 1]) + 0.8 * Re[i - 1];
      Im[i] = 0.2 * (I2[i] * Q2[i - 1] - Q2[i] * I2[i - 1]) + 0.8 * Im[i - 1];
      let pr = per[i - 1];
      if (Im[i] !== 0 && Re[i] !== 0) { const ang = Math.atan(Im[i] / Re[i]) * DEG; if (ang) pr = 360 / ang; }
      pr = Math.min(pr, 1.5 * per[i - 1]); pr = Math.max(pr, 0.67 * per[i - 1]);
      pr = Math.min(50, Math.max(6, pr));
      per[i] = 0.2 * pr + 0.8 * per[i - 1];
      sp[i] = 0.33 * per[i] + 0.67 * sp[i - 1];
      ph[i] = I1[i] !== 0 ? Math.atan(Q1[i] / I1[i]) * DEG : ph[i - 1];
      const dp = Math.max(1, ph[i - 1] - ph[i]);
      const al = Math.min(p.fast, Math.max(p.slow, p.fast / dp));
      m = al * x[i] + (1 - al) * m;
      f = 0.5 * al * m + (1 - 0.5 * al) * f;
      if (i >= 32) { M[i] = m; Fm[i] = f; dir[i] = m >= f ? 1 : -1; }
    }
    flips(sh, c, dir, p.sig);
    return { mama: M, fama: Fm, __shapes: sh };
  }

  // Hộp Darvas: đỉnh mới giữ ≥ 3 nến không bị vượt → nóc hộp; đáy sau đó giữ ≥ 3 nến → đáy hộp. Đóng cửa vượt nóc = Mua, thủng đáy = Bán.
  function darvas(c, p) {
    const n = c.close.length, sh = newShapes(), hh = I().highest(c.high, p.len);
    let st = 0, top = null, topI = -1, cnt = 0, bot = null, botCnt = 0, box = null;
    for (let i = 1; i < n; i++) {
      if (box) {
        if (c.close[i] > box.top || c.close[i] < box.bot) {
          const side = c.close[i] > box.top ? 1 : -1;
          sh.boxes.push({ from: box.from, to: i, top: box.top, bot: box.bot, side: 0, text: 'Darvas' });
          if (p.sig !== 'off') signal(sh, c, i, side);
          box = null; st = 0; top = null;
        }
        continue;
      }
      if (st === 0) {
        if (hh[i - 1] != null && c.high[i] >= hh[i - 1] && (top == null || c.high[i] > top)) { top = c.high[i]; topI = i; cnt = 0; }
        else if (top != null) { if (c.high[i] > top) { top = c.high[i]; topI = i; cnt = 0; } else if (++cnt >= 3) { st = 1; bot = Math.min.apply(null, c.low.slice(topI, i + 1)); botCnt = 0; } }
      } else {
        if (c.high[i] > top) { top = c.high[i]; topI = i; cnt = 0; st = 0; continue; }
        if (c.low[i] < bot) { bot = c.low[i]; botCnt = 0; } else if (++botCnt >= 3) box = { from: topI, top: top, bot: bot };
      }
    }
    if (box) sh.boxes.push({ from: box.from, top: box.top, bot: box.bot, side: 0, text: 'Darvas' });
    return { __shapes: sh };
  }

  // ---------- Khung riêng ----------

  function wtStudy(c, p) {
    const r = wavetrend(c, p.n1, p.n2), n = c.close.length;
    const hist = r.wt1.map((v, i) => (v != null && r.wt2[i] != null ? v - r.wt2[i] : null));
    const dot = nulls(n), dotS = nulls(n);
    for (let i = 1; i < n; i++) {
      if (hist[i] == null || hist[i - 1] == null) continue;
      if (hist[i] > 0 && hist[i - 1] <= 0) { dot[i] = r.wt2[i]; dotS[i] = 1; }
      else if (hist[i] < 0 && hist[i - 1] >= 0) { dot[i] = r.wt2[i]; dotS[i] = -1; }
    }
    return { hist: hist, _s_hist: hist.map((v) => (v == null ? 0 : v >= 0 ? 2 : -2)), wt1: r.wt1, wt2: r.wt2, dot: dot, _s_dot: dotS };
  }

  // QQE Mod: RSI làm mượt (cột, so với 50) + đường QQE trượt theo biên độ RSI; cột đậm khi vượt dải Bollinger của đường QQE.
  function qqe(c, p) {
    const n = c.close.length;
    const rsiMa = I().ema(I().rsi(c.close, p.rsi), p.sf);
    const atrRsi = rsiMa.map((v, i) => (v != null && rsiMa[i - 1] != null ? Math.abs(v - rsiMa[i - 1]) : null));
    const W = p.rsi * 2 - 1;
    const dar = I().ema(I().ema(atrRsi, W), W).map((v) => (v == null ? null : v * p.qqe));
    const tl = nulls(n);
    let lb = null, sb = null, trend = 1;
    for (let i = 1; i < n; i++) {
      if (dar[i] == null || rsiMa[i - 1] == null) continue;
      const r = rsiMa[i], r1 = rsiMa[i - 1], nl = r - dar[i], ns = r + dar[i];
      const lb1 = lb, sb1 = sb;
      lb = lb1 != null && r1 > lb1 && r > lb1 ? Math.max(lb1, nl) : nl;
      sb = sb1 != null && r1 < sb1 && r < sb1 ? Math.min(sb1, ns) : ns;
      if (sb1 != null && r > sb1 && r1 <= sb1) trend = 1;
      else if (lb1 != null && r < lb1 && r1 >= lb1) trend = -1;
      tl[i] = (trend === 1 ? lb : sb) - 50;
    }
    const bb = I().bollinger(tl.map((v) => (v == null ? 0 : v)), p.bb, p.bbm);
    const hist = rsiMa.map((v) => (v == null ? null : v - 50));
    const hs = hist.map((v, i) => {
      if (v == null) return 0;
      if (tl[i] != null && bb.upper[i] != null && v > p.thr && v - p.thr > bb.upper[i] - 0) return 1;
      if (tl[i] != null && bb.lower[i] != null && v < -p.thr && v + p.thr < bb.lower[i]) return -1;
      return v >= 0 ? 2 : -2;
    });
    return { hist: hist, _s_hist: hs, tl: tl };
  }

  // Waddah Attar Explosion: lực xu hướng = Δ MACD × độ nhạy (cột), "bùng nổ" = độ rộng dải Bollinger, vùng chết = ATR × 3,7.
  function wae(c, p) {
    const m = I().macd(c.close, p.fast, p.slow, 9).macd;
    const bb = I().bollinger(c.close, p.bb, p.bbm);
    const dz = rma(trueRange(c), 100).map((v) => (v == null ? null : v * 3.7));
    const t = m.map((v, i) => (v != null && m[i - 1] != null ? (v - m[i - 1]) * p.sens : null));
    const v = t.map((x) => (x == null ? null : Math.abs(x)));
    const s = t.map((x, i) => (x == null ? 0 : (x >= 0 ? 1 : -1) * (v[i - 1] != null && v[i] < v[i - 1] && Math.sign(t[i - 1]) === Math.sign(x) ? 2 : 1)));
    return { v: v, _s_v: s, e: bb.upper.map((u, i) => (u == null ? null : u - bb.lower[i])), dz: dz };
  }

  // Squeeze Pro: 3 mức nén (dải Bollinger nằm trong kênh Keltner 2,0 / 1,5 / 1,0 × biên độ): chấm xám = nhẹ, đỏ = vừa, cam = mạnh, xanh = đã bung.
  function sqzPro(c, p) {
    const n = c.close.length, base = K.squeeze(c, { len: p.len, bb: 2, kc: 1.5 });
    const bb = I().bollinger(c.close, p.len, 2), ma = I().sma(c.close, p.len), rng = I().sma(trueRange(c), p.len);
    const dot = nulls(n), ds = nulls(n);
    for (let i = 0; i < n; i++) {
      if (bb.upper[i] == null || rng[i] == null) continue;
      const w = (bb.upper[i] - ma[i]) / rng[i];
      dot[i] = 0;
      ds[i] = w < 1 ? 3 : w < 1.5 ? 2 : w < 2 ? 1 : 0;
    }
    return { mom: base.mom, _s_mom: base._s_mom, dot: dot, _s_dot: ds };
  }

  // Biến đổi Fisher (Ehlers): đưa giá về phân phối gần chuẩn → đỉnh / đáy rõ hơn; đường tín hiệu = Fisher nến trước.
  function fisher(c, p) {
    const n = c.close.length, x = c.close.map((v, i) => (c.high[i] + c.low[i]) / 2);
    const hh = I().highest(x, p.len), ll = I().lowest(x, p.len);
    const fi = nulls(n), tr = nulls(n);
    let val = 0, f = 0;
    for (let i = 0; i < n; i++) {
      if (hh[i] == null) continue;
      const r = hh[i] - ll[i];
      val = 0.66 * ((r ? (x[i] - ll[i]) / r : 0.5) - 0.5) + 0.67 * val;
      val = Math.max(-0.999, Math.min(0.999, val));
      const prev = f;
      f = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * f;
      fi[i] = f; tr[i] = fi[i - 1] != null ? prev : null;
    }
    return { f: fi, t: tr };
  }

  // RSI Laguerre (Ehlers): RSI trên bộ lọc Laguerre 4 tầng, gamma càng lớn càng mượt; 0–100.
  function laguerreRsi(c, p) {
    const g = p.gamma;
    let l0 = 0, l1 = 0, l2 = 0, l3 = 0;
    return {
      v: c.close.map((x, i) => {
        const a0 = l0, a1 = l1, a2 = l2;
        l0 = i ? (1 - g) * x + g * a0 : x;
        l1 = i ? -g * l0 + a0 + g * a1 : x;
        l2 = i ? -g * l1 + a1 + g * a2 : x;
        l3 = i ? -g * l2 + a2 + g * l3 : x;
        let cu = 0, cdn = 0;
        [[l0, l1], [l1, l2], [l2, l3]].forEach(([a, b]) => { if (a >= b) cu += a - b; else cdn += b - a; });
        return i < 4 ? null : cu + cdn ? (cu / (cu + cdn)) * 100 : 50;
      }),
    };
  }

  // Khối lượng tương đối theo thời điểm: khung trong ngày so với trung bình cùng giờ của N phiên trước; khung ngày trở lên so với TB N nến trước.
  function rvol(c, p) {
    const n = c.close.length, v = nulls(n);
    const intraday = K.barSpacing(c.time) < 20 * 3600000;
    if (intraday) {
      const hist = {};
      let lastDay = null;
      const today = [];
      for (let i = 0; i < n; i++) {
        const d = new Date(c.time[i] + 7 * 3600000), day = Math.floor(d.getTime() / 86400000), tod = d.getUTCHours() * 60 + d.getUTCMinutes();
        if (day !== lastDay) { today.forEach(([t, vol]) => { (hist[t] = hist[t] || []).push(vol); if (hist[t].length > p.len) hist[t].shift(); }); today.length = 0; lastDay = day; }
        const h = hist[tod];
        if (h && h.length) { const avg = h.reduce((a, b) => a + b, 0) / h.length; v[i] = avg > 0 ? c.volume[i] / avg : null; }
        today.push([tod, c.volume[i]]);
      }
    } else {
      const ma = I().sma(c.volume, p.len);
      for (let i = 1; i < n; i++) if (ma[i - 1] > 0) v[i] = c.volume[i] / ma[i - 1];
    }
    return { v: v, _s_v: v.map((x, i) => (x == null ? 0 : (c.close[i] >= c.open[i] ? 1 : -1) * (x >= p.hi ? 1 : 2))) };
  }

  // CVD xấp xỉ: phần mua / bán của mỗi nến ước theo vị trí giá đóng cửa trong biên độ (không phải dữ liệu từng lệnh), cộng dồn theo kỳ.
  function cvd(c, p) {
    const n = c.close.length, out = nulls(n), d = nulls(n);
    const anchor = p.period === 'auto' ? (K.barSpacing(c.time) < 20 * 3600000 ? 'session' : 'none') : p.period;
    let key = null, sum = 0;
    for (let i = 0; i < n; i++) {
      const r = c.high[i] - c.low[i];
      d[i] = r > 0 ? c.volume[i] * (2 * c.close[i] - c.high[i] - c.low[i]) / r : i ? Math.sign(c.close[i] - c.close[i - 1]) * c.volume[i] : 0;
      const k = anchor === 'none' ? 0 : K.periodKey(c.time[i], anchor);
      if (k !== key) { key = k; sum = 0; }
      sum += d[i];
      out[i] = sum;
    }
    return { v: out, ma: p.ma > 0 ? I().ema(out, p.ma) : nulls(n) };
  }

  // Sóng khối lượng Weis (Wyckoff): cộng dồn khối lượng mỗi sóng giá; sóng đảo khi giá đóng cửa đi ngược ≥ k × ATR từ cực trị sóng.
  function weis(c, p) {
    const n = c.close.length, a = atrOf(c, 14), v = nulls(n), s = nulls(n);
    let dir = 0, ext = c.close[0], sum = 0;
    for (let i = 1; i < n; i++) {
      const x = c.close[i], thr = (a[i] != null ? a[i] : c.high[i] - c.low[i]) * p.mult;
      if (dir === 0) dir = x >= c.close[i - 1] ? 1 : -1;
      else if (dir > 0 ? x < ext - thr : x > ext + thr) { dir = -dir; sum = 0; ext = x; }
      if (dir > 0 ? x > ext : x < ext) ext = x;
      sum += c.volume[i];
      v[i] = sum; s[i] = dir;
    }
    return { v: v, _s_v: s };
  }

  // Mẫu xu hướng Minervini: 7 điều kiện về MA 50/150/200 và vị trí so với đỉnh / đáy 52 tuần (khung ngày), điểm 0–7.
  function minervini(c, p) {
    const n = c.close.length, x = c.close;
    const m50 = I().sma(x, 50), m150 = I().sma(x, 150), m200 = I().sma(x, 200);
    const hi = I().highest(c.high, 252), lo = I().lowest(c.low, 252);
    const v = nulls(n), s = nulls(n);
    let mx = -Infinity, mn = Infinity;
    for (let i = 0; i < n; i++) {
      mx = Math.max(mx, c.high[i]); mn = Math.min(mn, c.low[i]);
      if (m200[i] == null) continue;
      const H = hi[i] != null ? hi[i] : mx, L = lo[i] != null ? lo[i] : mn;
      let k = 0;
      if (x[i] > m150[i] && x[i] > m200[i]) k++;
      if (m150[i] > m200[i]) k++;
      if (m200[i - p.rise] != null && m200[i] > m200[i - p.rise]) k++;
      if (m50[i] > m150[i] && m50[i] > m200[i]) k++;
      if (x[i] > m50[i]) k++;
      if (x[i] >= 1.3 * L) k++;
      if (x[i] >= 0.75 * H) k++;
      v[i] = k; s[i] = k === 7 ? 1 : k >= 5 ? 2 : k >= 3 ? -2 : -1;
    }
    return { v: v, _s_v: s };
  }

  // ---------- Danh mục ----------
  const SQZ_DOTS = { 0: '#43a047', 1: '#787b86', 2: '#f23645', 3: '#ff9800' };

  return [
    {
      id: 'utbot', name: 'UT Bot – cảnh báo Mua/Bán theo ATR', short: 'UT Bot', cat: 'super', overlay: true, shapes: true,
      author: 'Yo_adriiiiaan, bản cảnh báo của QuantNomad (TradingView)', desc: 'ut bot alerts atr trailing stop mua ban',
      params: [num('key', 'Độ nhạy (hệ số ATR)', 1, 0.1, 20, 0.1), len(10, 'Độ dài ATR'), sigParam()],
      plots: dirLines('UT'), calc: utbot,
    },
    {
      id: 'ssl', name: 'Kênh SSL', short: 'SSL', cat: 'super', overlay: true, shapes: true,
      author: 'ErwinBeckers (TradingView)', desc: 'ssl channel hybrid sma high low',
      params: [len(10), sigParam()],
      plots: [line('up', 'SSL lên', UP, { width: 2 }), line('dn', 'SSL xuống', DOWN, { width: 2 })],
      fills: [fill('up', 'dn')], calc: ssl,
    },
    {
      id: 'chandelier', name: 'Chandelier Exit – dừng lỗ treo', short: 'CE', cat: 'super', overlay: true, shapes: true,
      author: 'Chuck LeBeau', desc: 'chandelier exit dung lo treo atr lebeau everget',
      params: [len(22, 'Độ dài ATR'), num('mult', 'Hệ số ATR', 3, 0.1, 20, 0.1), pick('useClose', 'Đỉnh/đáy theo giá đóng cửa', 'on', K.ONOFF), sigParam()],
      plots: dirLines('CE'), calc: chandelier,
    },
    {
      id: 'halftrend', name: 'Half Trend', short: 'HalfTrend', cat: 'super', overlay: true, shapes: true,
      author: 'Alex Orekhov (everget, TradingView)', desc: 'half trend xu huong',
      params: [num('amp', 'Biên độ (số nến)', 2, 1, 100), sigParam()],
      plots: dirLines('HT'), calc: halftrend,
    },
    {
      id: 'rngf', name: 'Bộ lọc biên độ (Range Filter)', short: 'Range Filter', cat: 'super', overlay: true, shapes: true,
      author: 'DonovanWall (TradingView)', desc: 'range filter buy sell loc bien do',
      params: [len(100, 'Chu kỳ'), num('mult', 'Hệ số biên độ', 3, 0.1, 20, 0.1), sigParam()],
      plots: dirLines('Lọc').concat([line('hb', 'Dải trên', '#7e8590', { dash: true }), line('lb', 'Dải dưới', '#7e8590', { dash: true })]),
      calc: rangeFilter,
    },
    {
      id: 'nwe', name: 'Dải Nadaraya-Watson', short: 'NW', cat: 'super', overlay: true, shapes: true,
      author: 'LuxAlgo (TradingView), bản không vẽ lại', desc: 'nadaraya watson envelope kernel hoi quy hat nhan luxalgo',
      params: [num('h', 'Độ rộng hạt nhân', 8, 1, 100, 0.5), num('mult', 'Hệ số', 3, 0.1, 10, 0.1), num('win', 'Cửa sổ sai số', 499, 10, 1000), sigParam()],
      plots: [line('upper', 'Trên', DOWN), line('mid', 'Giữa', '#7e8590', { dash: true }), line('lower', 'Dưới', UP)],
      fills: [{ a: 'upper', b: 'lower', color: '#2962ff' }], calc: nwe,
    },
    {
      id: 'hullsuite', name: 'Hull Suite', short: 'Hull', cat: 'super', overlay: true,
      author: 'InSilico (TradingView), trung bình của Alan Hull', desc: 'hull suite hma ehma xu huong',
      params: [len(55), pick('mode', 'Kiểu', 'hma', [{ value: 'hma', label: 'HMA' }, { value: 'ehma', label: 'EHMA' }])],
      plots: dirLines('Hull'), fills: [fill('m', 's')], calc: hullSuite,
    },
    {
      id: 'trendmagic', name: 'Trend Magic', short: 'Trend Magic', cat: 'super', overlay: true, shapes: true,
      author: 'phổ biến bởi KivancOzbilgic (TradingView)', desc: 'trend magic cci atr',
      params: [num('cci', 'Độ dài CCI', 20, 1, 200), num('atr', 'Độ dài ATR', 5, 1, 200), num('mult', 'Hệ số ATR', 1, 0.1, 10, 0.1), sigParam()],
      plots: dirLines('TM'), calc: trendMagic,
    },
    {
      id: 'coral', name: 'Coral Trend', short: 'Coral', cat: 'super', overlay: true, shapes: true,
      author: 'LazyBear (TradingView)', desc: 'coral trend lazybear bo loc it tre',
      params: [len(21, 'Độ mượt'), num('cd', 'Hệ số cd', 0.4, 0.01, 1, 0.01), sigParam()],
      plots: dirLines('Coral'), calc: coral,
    },
    {
      id: 'smc', name: 'Smart Money Concepts (BOS, CHoCH, OB, FVG)', short: 'SMC', cat: 'super', overlay: true, shapes: true,
      author: 'phỏng theo LuxAlgo (TradingView), khái niệm ICT', desc: 'smart money concepts smc bos choch order block fvg ict cau truc thi truong',
      params: [num('len', 'Độ dài đỉnh/đáy', 5, 2, 50), pick('ob', 'Order block', 'on', K.ONOFF), pick('fvg', 'FVG', 'on', K.ONOFF), num('keep', 'Số vùng mỗi phía', 3, 1, 10)],
      plots: [], calc: smc,
    },
    {
      id: 'liqswing', name: 'Vùng thanh khoản (Liquidity Swings)', short: 'Thanh khoản', cat: 'super', overlay: true, shapes: true,
      author: 'phỏng theo LuxAlgo (TradingView)', desc: 'liquidity swings vung thanh khoan dinh day quet stop hunt',
      params: [num('len', 'Độ dài đỉnh/đáy', 14, 2, 100), num('keep', 'Số vùng mỗi phía', 5, 1, 20), pick('swept', 'Hiện vùng đã bị quét', 'on', K.ONOFF)],
      plots: [], calc: liqSwings,
    },
    {
      id: 'sdzone', name: 'Vùng cung cầu (Supply & Demand)', short: 'Cung cầu', cat: 'super', overlay: true, shapes: true,
      author: 'phương pháp vùng cung cầu của Sam Seiden', desc: 'supply demand zones vung cung cau nen bung pha',
      params: [num('mult', 'Nến bứt phá ≥ × ATR', 1.5, 0.5, 10, 0.1), num('base', 'Nến nền ≤ × ATR', 0.8, 0.1, 5, 0.1), num('keep', 'Số vùng mỗi phía', 3, 1, 10)],
      plots: [], calc: sdZones,
    },
    {
      id: 'lorentzian', name: 'Phân loại Lorentzian (học máy k-NN)', short: 'Lorentzian', cat: 'super', overlay: true, shapes: true,
      author: 'phỏng theo jdehorty (TradingView), bản rút gọn', desc: 'lorentzian classification machine learning hoc may knn',
      params: [num('k', 'Số láng giềng', 8, 1, 50), num('max', 'Số nến quá khứ tối đa', 2000, 100, 5000), num('h', 'Độ rộng hạt nhân', 8, 1, 50, 0.5), sigParam()],
      plots: dirLines('Hạt nhân'), calc: lorentzian,
    },
    {
      id: 'mama', name: 'MAMA / FAMA thích ứng', short: 'MAMA', cat: 'super', overlay: true, shapes: true,
      author: 'John Ehlers', desc: 'mesa adaptive moving average mama fama ehlers hilbert',
      params: [num('fast', 'Giới hạn nhanh', 0.5, 0.01, 1, 0.01), num('slow', 'Giới hạn chậm', 0.05, 0.001, 1, 0.001), sigParam()],
      plots: [line('mama', 'MAMA', UP, { width: 2 }), line('fama', 'FAMA', DOWN, { width: 2 })],
      fills: [fill('mama', 'fama')], calc: mama,
    },
    {
      id: 'darvas', name: 'Hộp Darvas', short: 'Darvas', cat: 'super', overlay: true, shapes: true,
      author: 'Nicolas Darvas', desc: 'darvas box hop dinh moi but pha',
      params: [len(20, 'Đỉnh mới trong N nến'), sigParam()],
      plots: [], calc: darvas,
    },
    {
      id: 'wavetrend', name: 'WaveTrend (nền của Market Cipher B)', short: 'WaveTrend', cat: 'super',
      author: 'LazyBear (TradingView)', desc: 'wavetrend wave trend market cipher lazybear',
      params: [num('n1', 'Độ dài kênh', 10, 1, 200), num('n2', 'Độ dài trung bình', 21, 1, 200)],
      plots: [bar('hist', 'Chênh', '#26a69a', '#ef5350'), line('wt1', 'WT1', '#26c6da', { width: 2 }), line('wt2', 'WT2', '#ab47bc', { dash: true }),
        { key: 'dot', title: 'Cắt', color: UP, down: DOWN, type: 'circle' }],
      levels: [60, 53, 0, -53, -60], band: [-53, 53], calc: wtStudy,
    },
    {
      id: 'qqe', name: 'QQE Mod', short: 'QQE', cat: 'super',
      author: 'Mihkel00 (TradingView)', desc: 'qqe mod quantitative qualitative estimation rsi',
      params: [num('rsi', 'Độ dài RSI', 6, 1, 100), num('sf', 'Làm mượt RSI', 5, 1, 50),
        num('qqe', 'Hệ số QQE', 3, 0.1, 10, 0.1), num('bb', 'Độ dài Bollinger', 50, 2, 300), num('bbm', 'Hệ số Bollinger', 0.35, 0.01, 5, 0.01),
        num('thr', 'Ngưỡng', 3, 0, 50, 0.5)],
      plots: [bar('hist', 'RSI − 50', '#26a69a', '#ef5350'), line('tl', 'QQE', '#2962ff', { width: 2 })],
      levels: [0], calc: qqe,
    },
    {
      id: 'wae', name: 'Waddah Attar Explosion', short: 'WAE', cat: 'super',
      author: 'Waddah Attar, bản TradingView của LazyBear', desc: 'waddah attar explosion bung no xu huong',
      params: [num('sens', 'Độ nhạy', 150, 1, 1000), num('fast', 'MACD nhanh', 20, 1, 200), num('slow', 'MACD chậm', 40, 1, 400),
        num('bb', 'Độ dài Bollinger', 20, 2, 200), num('bbm', 'Hệ số Bollinger', 2, 0.1, 10, 0.1)],
      plots: [bar('v', 'Lực', '#26a69a', '#ef5350'), line('e', 'Bùng nổ', '#a1887f', { width: 2 }), line('dz', 'Vùng chết', '#2962ff', { dash: true })],
      calc: wae,
    },
    {
      id: 'sqzpro', name: 'Squeeze Pro (3 mức nén)', short: 'Squeeze Pro', cat: 'super',
      author: 'John Carter (TTM Squeeze), bản Pro của Makit0 (TradingView)', desc: 'squeeze pro ttm john carter nen 3 muc',
      params: [len(20)],
      plots: [bar('mom', 'Động lượng', '#26a69a', '#ef5350'), { key: 'dot', title: 'Nén', color: '#43a047', down: '#f23645', type: 'circle', states: SQZ_DOTS }],
      levels: [0], calc: sqzPro,
    },
    {
      id: 'fisher', name: 'Biến đổi Fisher', short: 'Fisher', cat: 'super',
      author: 'John Ehlers', desc: 'fisher transform ehlers',
      params: [len(9)], plots: [line('f', 'Fisher', '#2962ff', { width: 2 }), line('t', 'Tín hiệu', '#ff6d00')],
      levels: [1.5, 0.75, 0, -0.75, -1.5], calc: fisher,
    },
    {
      id: 'lrsi', name: 'RSI Laguerre', short: 'Laguerre RSI', cat: 'super',
      author: 'John Ehlers', desc: 'laguerre rsi ehlers gamma',
      params: [num('gamma', 'Gamma', 0.5, 0.01, 0.99, 0.01)], plots: [line('v', 'LRSI', '#ab47bc', { width: 2 })],
      levels: [80, 50, 20], band: [20, 80], min: 0, max: 100, calc: laguerreRsi,
    },
    {
      id: 'rvol', name: 'Khối lượng tương đối theo thời điểm (RVOL)', short: 'RVOL', cat: 'super',
      author: 'kiểu chỉ báo Relative Volume at Time của TradingView', desc: 'relative volume at time rvol khoi luong tuong doi cung gio',
      params: [len(10, 'Số phiên / nến so sánh'), num('hi', 'Ngưỡng nổi bật (lần)', 2, 1, 20, 0.1)],
      plots: [bar('v', 'RVOL', UP, DOWN)], levels: [1], calc: rvol,
    },
    {
      id: 'cvd', name: 'Chênh lệch KL mua − bán cộng dồn (CVD, xấp xỉ)', short: 'CVD', cat: 'super', series: 'volume',
      author: 'ước tính từ nến, không phải dữ liệu từng lệnh', desc: 'cumulative volume delta cvd chenh lech mua ban chu dong xap xi',
      params: [pick('period', 'Cộng dồn theo', 'auto', [{ value: 'auto', label: 'Tự động' }, { value: 'none', label: 'Cả chuỗi' }].concat(K.PERIODS.slice(1))),
        num('ma', 'EMA của CVD (0 = tắt)', 20, 0, 500)],
      plots: [line('v', 'CVD', '#26a69a', { width: 2 }), line('ma', 'EMA', '#ff6d00')], levels: [0], calc: cvd,
    },
    {
      id: 'weis', name: 'Sóng khối lượng Weis (Wyckoff)', short: 'Weis', cat: 'super', series: 'volume',
      author: 'David Weis, phương pháp Wyckoff', desc: 'weis wave volume wyckoff song khoi luong',
      params: [num('mult', 'Đảo sóng khi ngược ≥ × ATR', 1, 0.1, 10, 0.1)],
      plots: [bar('v', 'KL sóng', UP, DOWN)], calc: weis,
    },
    {
      id: 'minervini', name: 'Mẫu xu hướng Minervini (điểm 0–7)', short: 'Minervini', cat: 'super',
      author: 'Mark Minervini (Trend Template), khung ngày', desc: 'minervini trend template sepa mau xu huong ma 50 150 200',
      params: [num('rise', 'MA200 đi lên so với N nến trước', 21, 1, 200)],
      plots: [bar('v', 'Điểm', UP, DOWN)], levels: [7, 5], min: 0, max: 7, calc: minervini,
    },
  ];
};

if (typeof module !== 'undefined') module.exports = VST.chartSuper;
