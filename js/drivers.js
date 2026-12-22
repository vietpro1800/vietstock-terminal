// Phòng phân tích – Vì sao tăng giảm? và Đêm qua thế giới (VST.drivers). Hàm thuần, không DOM, không mạng. Kiểm thử: node tests/drivers.test.js.
//   split(bars, index, sector | null, { est }) → mỗi phiên tách lợi suất log của mã thành 3 phần: thị trường (beta × chỉ số), ngành (beta × phần ngành
//     hơn chỉ số), riêng của mã (phần còn lại). Beta ước lượng trên est phiên (mặc định 250) TRƯỚC phiên đó, cập nhật mỗi 20 phiên: không nhìn trước.
//   windows(split, [1, 5, 20…]) → đóng góp từng phần quy ra % (cộng lại đúng bằng % tăng giảm của mã).
//   special(split, n) → các phiên có phần riêng khác thường nhất. overnight(target, driver) → từng phiên VN ghép với biến động của tài sản
//     thế giới giữa hai phiên VN (đóng cửa có trước 9:00 giờ VN). effect(rows) → hồi quy, tỷ lệ cùng chiều; buckets(rows); similar(rows, x).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600, DAY = 86400;
  function dayOf(t) { return Math.floor((t + VN) / DAY); }
  function closes(bars) { const m = new Map(); (bars || []).forEach(function (b) { if (b.close > 0) m.set(dayOf(b.time), b.close); }); return m; }
  function mean(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function sd(a) { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : 0; }
  function quant(s, p) { if (!s.length) return null; const k = (s.length - 1) * p, i = Math.floor(k); return s[i] + (s[Math.min(s.length - 1, i + 1)] - s[i]) * (k - i); }

  // Hồi quy y theo x1 (và x2 nếu có) trên [a, b), có hằng số; chặn phiên cực đoan ±4 sai số để một phiên lỗi không bẻ beta.
  function ols(y, x1, x2, a, b) {
    let n = 0, sy = 0, s1 = 0, s2 = 0;
    for (let i = a; i < b; i++) { n++; sy += y[i]; s1 += x1[i]; if (x2) s2 += x2[i]; }
    if (n < 40) return null;
    const my = sy / n, m1 = s1 / n, m2 = s2 / n;
    let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
    for (let i = a; i < b; i++) {
      const u = x1[i] - m1, v = x2 ? x2[i] - m2 : 0, w = y[i] - my;
      a11 += u * u; a12 += u * v; a22 += v * v; b1 += u * w; b2 += v * w;
    }
    if (!x2 || a22 < 1e-12) return { b1: a11 > 0 ? b1 / a11 : 0, b2: 0 };
    const D = a11 * a22 - a12 * a12;
    if (Math.abs(D) < 1e-18) return { b1: a11 > 0 ? b1 / a11 : 0, b2: 0 };
    return { b1: (b1 * a22 - b2 * a12) / D, b2: (a11 * b2 - a12 * b1) / D };
  }

  // Chỉ số rổ trọng số đều từ nhiều mã (bỏ mã skip): { ngày → lợi suất log trung bình }.
  function basketRets(list) {
    const by = new Map();
    list.forEach(function (bars) {
      for (let i = 1; i < bars.length; i++) {
        if (!(bars[i].close > 0 && bars[i - 1].close > 0)) continue;
        const d = dayOf(bars[i].time), r = Math.log(bars[i].close / bars[i - 1].close);
        if (Math.abs(r) > 0.35) continue; // chia tách chưa điều chỉnh
        const e = by.get(d) || { s: 0, n: 0 }; e.s += r; e.n++; by.set(d, e);
      }
    });
    const out = new Map();
    by.forEach(function (e, d) { if (e.n >= Math.min(3, list.length)) out.set(d, e.s / e.n); });
    return out;
  }

  function split(bars, index, sector, o) {
    const est = (o && o.est) || 250, ix = closes(index), days = [], y = [], m = [], s = [], px = [];
    let pc = null, pi = null;
    (bars || []).forEach(function (b) {
      const d = dayOf(b.time), i = ix.get(d);
      if (!(b.close > 0) || i == null) return;
      if (pc != null) {
        const rm = Math.log(i / pi), rs = sector ? sector.get(d) : null;
        days.push(d); y.push(Math.log(b.close / pc)); m.push(rm); s.push(rs == null ? 0 : rs - rm); px.push(b.close);
      }
      pc = b.close; pi = i;
    });
    const n = y.length;
    if (n < 80) return null;
    const rows = [];
    let c = null;
    for (let i = 0; i < n; i++) {
      // Đoạn đầu chưa đủ dữ liệu trước đó: dùng 60 phiên đầu (chỉ để vẽ, ghi early).
      if (i >= 60 && (i % 20 === 0 || !c || c.early)) { const k = ols(y, m, sector ? s : null, Math.max(0, i - est), i); if (k) c = k; }
      if (!c) { c = ols(y, m, sector ? s : null, 0, 60) || { b1: 1, b2: 0 }; c.early = true; }
      const pm = c.b1 * m[i], ps = c.b2 * s[i];
      rows.push({ d: days[i], r: y[i], mkt: pm, sec: ps, own: y[i] - pm - ps, b1: c.b1, b2: c.b2, early: !!c.early, px: px[i], im: m[i], is: s[i] });
    }
    return rows;
  }

  // Quy đóng góp log về %: chia theo tỷ lệ sao cho mkt + sec + own = % tăng giảm thật.
  function windows(rows, list) {
    return list.map(function (n) {
      if (rows.length < n) return null;
      const w = rows.slice(-n), t = { r: 0, mkt: 0, sec: 0, own: 0, im: 0 };
      w.forEach(function (x) { t.r += x.r; t.mkt += x.mkt; t.sec += x.sec; t.own += x.own; t.im += x.im; });
      const f = Math.abs(t.r) < 1e-9 ? 1 : (Math.exp(t.r) - 1) / t.r;
      return { n: n, from: w[0].d, total: Math.exp(t.r) - 1, mkt: t.mkt * f, sec: t.sec * f, own: t.own * f, index: Math.exp(t.im) - 1 };
    }).filter(Boolean);
  }

  // Phần của biến động do từng nguồn (tỷ trọng phương sai, cộng ≈ 1).
  function shares(rows) {
    const v = function (k) { const s = sd(rows.map(function (x) { return x[k]; })); return s * s; };
    const a = v('mkt'), b = v('sec'), c = v('own'), t = a + b + c || 1;
    return { mkt: a / t, sec: b / t, own: c / t };
  }

  function special(rows, n, win) {
    const own = rows.map(function (x) { return x.own; }), out = [];
    for (let i = 60; i < rows.length; i++) {
      const s = sd(own.slice(Math.max(0, i - 120), i));
      if (s > 0) out.push({ d: rows[i].d, r: Math.exp(rows[i].r) - 1, own: rows[i].own, z: rows[i].own / s, index: Math.exp(rows[i].im) - 1, i: i });
    }
    return (win ? out.slice(-win) : out).sort(function (a, b) { return Math.abs(b.z) - Math.abs(a.z); }).slice(0, n);
  }

  // ---------- Đêm qua thế giới ----------
  // Với phiên VN ngày D (phiên trước P): tin mới = giá đóng cửa gần nhất của tài sản có ngày < D so với giá đóng cửa gần nhất có ngày < P.
  // Phiên Mỹ ngày D − 1 đóng lúc 3–4 giờ sáng D giờ VN nên luôn biết trước khi mở cửa phiên D.
  function overnight(target, driver) {
    const dr = (driver || []).filter(function (b) { return b.close > 0; }).map(function (b) { return [dayOf(b.time), b.close]; });
    const rows = [];
    let j = -1, prev = null, pPrev = null;
    const at = function (d) { while (j + 1 < dr.length && dr[j + 1][0] < d) j++; return j >= 0 ? dr[j] : null; };
    (target || []).forEach(function (b) {
      if (!(b.close > 0)) return;
      const d = dayOf(b.time), x = at(d);
      if (prev && x && pPrev && x[0] !== pPrev[0] && d - x[0] <= 5) {
        const o = b.open > 0 ? b.open : null;
        rows.push({ d: d, x: x[1] / pPrev[1] - 1, day: b.close / prev.close - 1, gap: o ? o / prev.close - 1 : null, intra: o ? b.close / o - 1 : null });
      }
      prev = b; pPrev = x;
    });
    return rows;
  }
  // Tin mới tính tới bây giờ, sau phiên VN gần nhất (null nếu chưa có phiên thế giới nào mới).
  function fresh(target, driver) {
    const lastT = target[target.length - 1], d = dayOf(lastT.time);
    let a = null;
    const dr = driver.filter(function (b) { return b.close > 0; });
    dr.forEach(function (b) { if (dayOf(b.time) < d) a = b; });
    const z = dr[dr.length - 1];
    return a && z && dayOf(z.time) > dayOf(a.time) ? { x: z.close / a.close - 1, d: dayOf(z.time), after: d } : null;
  }
  function effect(rows, key) {
    const r = rows.filter(function (q) { return q[key] != null; }), n = r.length;
    if (n < 30) return null;
    const x = r.map(function (q) { return q.x; }), y = r.map(function (q) { return q[key]; }), mx = mean(x), my = mean(y);
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) * (x[i] - mx); yy += (y[i] - my) * (y[i] - my); }
    const beta = xx > 0 ? xy / xx : 0, c = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
    const t = Math.abs(c) < 1 ? c * Math.sqrt((n - 2) / (1 - c * c)) : 99;
    // Cùng chiều: chỉ tính phiên thế giới biến động rõ (≥ nửa độ lệch chuẩn).
    const s = sd(x); let k = 0, hit = 0;
    for (let i = 0; i < n; i++) if (Math.abs(x[i]) >= s / 2 && y[i] !== 0) { k++; if (x[i] * y[i] > 0) hit++; }
    return { n: n, beta: beta, alpha: my - beta * mx, r: c, t: t, hit: k ? hit / k : null, nHit: k, sd: s };
  }
  function buckets(rows, cuts) {
    const s = sd(rows.map(function (q) { return q.x; }));
    const c = cuts || [-1.5 * s, -0.5 * s, 0.5 * s, 1.5 * s];
    const out = [];
    for (let i = 0; i <= c.length; i++) {
      const lo = i ? c[i - 1] : -Infinity, hi = i < c.length ? c[i] : Infinity, r = rows.filter(function (q) { return q.x >= lo && q.x < hi; });
      const m = function (k) { const v = r.map(function (q) { return q[k]; }).filter(function (z) { return z != null; }); return v.length ? mean(v) : null; };
      out.push({ lo: lo, hi: hi, n: r.length, gap: m('gap'), intra: m('intra'), day: m('day'), up: r.length ? r.filter(function (q) { return q.day > 0; }).length / r.length : null });
    }
    return out;
  }
  // Các phiên cũ có tin gần giống x nhất → phân bố của cả ngày.
  function similar(rows, x, k) {
    const r = rows.slice().sort(function (a, b) { return Math.abs(a.x - x) - Math.abs(b.x - x); }).slice(0, k || 60);
    if (r.length < 20) return null;
    const f = function (key) { const v = r.map(function (q) { return q[key]; }).filter(function (z) { return z != null; }).sort(function (a, b) { return a - b; }); return v.length ? { lo: quant(v, 0.1), mid: quant(v, 0.5), hi: quant(v, 0.9), up: v.filter(function (z) { return z > 0; }).length / v.length } : null; };
    return { n: r.length, gap: f('gap'), day: f('day'), intra: f('intra'), rows: r };
  }

  VST.drivers = { split: split, windows: windows, shares: shares, special: special, basketRets: basketRets, overnight: overnight, fresh: fresh, effect: effect, buckets: buckets, similar: similar, dayOf: dayOf, ols: ols };
})(typeof window !== 'undefined' ? window : globalThis);
