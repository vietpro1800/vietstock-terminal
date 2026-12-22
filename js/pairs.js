// Phân tích cặp hai mã, hàm thuần (VST.pairs): khoảng cách log giá A − β·log giá B, z-score trượt, kiểm định đồng tích hợp (Engle–Granger, ADF),
// nửa chu kỳ quay về, backtest luân phiên (chỉ mua mã đang rẻ tương đối, hợp thị trường VN) hoặc mua – bán khống.
// a, b: mảng giá đóng cửa đã khớp ngày, cùng độ dài.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  // Giá trị tới hạn Engle–Granger cho 2 chuỗi có hằng số (MacKinnon, mẫu lớn).
  const CRIT = { p1: -3.9, p5: -3.34, p10: -3.04 };

  function mean(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return s / x.length; }
  function ols(y, x) {
    const n = y.length, mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) * (x[i] - mx); syy += (y[i] - my) * (y[i] - my); }
    const b = sxx > 0 ? sxy / sxx : 0;
    return { b: b, a: my - b * mx, r2: syy > 0 && sxx > 0 ? sxy * sxy / sxx / syy : 0 };
  }

  // Khoảng cách: mode 'ratio' (β = 1, tức là log của tỷ lệ giá A/B) hoặc 'fit' (β hồi quy trên toàn khoảng).
  function spread(a, b, mode) {
    const la = a.map(Math.log), lb = b.map(Math.log);
    const f = ols(la, lb), beta = mode === 'fit' ? f.b : 1;
    return { beta: beta, r2: f.r2, s: la.map(function (v, i) { return v - beta * lb[i]; }) };
  }

  // z-score so với TB, độ lệch chuẩn w phiên gần nhất (tính cả phiên hiện tại); đầu chuỗi null.
  function zscore(s, w) {
    const out = new Array(s.length).fill(null), md = new Array(s.length).fill(null), sd = new Array(s.length).fill(null);
    let m = 0, q = 0;
    for (let i = 0; i < s.length; i++) {
      m += s[i]; q += s[i] * s[i];
      if (i >= w) { m -= s[i - w]; q -= s[i - w] * s[i - w]; }
      if (i >= w - 1) { const u = m / w, v = Math.sqrt(Math.max(0, q / w - u * u)); md[i] = u; sd[i] = v; out[i] = v > 1e-12 ? (s[i] - u) / v : 0; }
    }
    return { z: out, mid: md, sd: sd };
  }

  // Hồi quy nhiều biến nhỏ (Gauss) → hệ số + sai số chuẩn của biến đầu.
  function regress(y, X) {
    const k = X.length, n = y.length, A = [];
    for (let i = 0; i < k; i++) { A.push([]); for (let j = 0; j < 2 * k + 1; j++) A[i].push(0); }
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) for (let t = 0; t < n; t++) A[i][j] += X[i][t] * X[j][t];
      A[i][k + i] = 1;
      for (let t = 0; t < n; t++) A[i][2 * k] += X[i][t] * y[t];
    }
    for (let c = 0; c < k; c++) {
      let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-14) return null;
      const t = A[c]; A[c] = A[p]; A[p] = t;
      const d = A[c][c]; for (let j = 0; j <= 2 * k; j++) A[c][j] /= d;
      for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j <= 2 * k; j++) A[r][j] -= f * A[c][j]; }
    }
    const b = A.map(function (r) { return r[2 * k]; });
    let sse = 0;
    for (let t = 0; t < n; t++) { let e = y[t]; for (let i = 0; i < k; i++) e -= b[i] * X[i][t]; sse += e * e; }
    return { b: b, t0: b[0] / Math.sqrt(sse / (n - k) * A[0][k]) };
  }
  // ADF có hằng số, `lag` trễ sai phân. → { t, rho, half (số phiên về một nửa, null nếu không quay về) }
  function adf(s, lag) {
    lag = lag == null ? 1 : lag;
    const n = s.length;
    if (n < 60) return null;
    const y = [], X = [[], []];
    for (let l = 0; l < lag; l++) X.push([]);
    for (let i = lag + 1; i < n; i++) { y.push(s[i] - s[i - 1]); X[0].push(s[i - 1]); X[1].push(1); for (let l = 1; l <= lag; l++) X[1 + l].push(s[i - l] - s[i - l - 1]); }
    const m = mean(X[0]); X[0] = X[0].map(function (v) { return v - m; });
    const r = regress(y, X);
    if (!r) return null;
    const rho = r.b[0];
    return { t: r.t0, rho: rho, half: rho < 0 && rho > -1 ? Math.log(0.5) / Math.log(1 + rho) : null };
  }
  function grade(t) { return t == null ? 0 : t < CRIT.p1 ? 3 : t < CRIT.p5 ? 2 : t < CRIT.p10 ? 1 : 0; }

  // Backtest. o = { w, enter, exit, stop, fee, short }.
  // short = false (luân phiên): luôn cầm một trong hai mã; z ≤ −enter (A rẻ) → cầm A, z ≥ enter → cầm B, chưa có tín hiệu thì mỗi mã một nửa.
  // short = true: z ≤ −enter → mua A bán khống B; z ≥ enter → ngược lại; |z| ≤ exit thì đóng, |z| ≥ stop thì cắt và chờ về |z| ≤ exit mới vào lại.
  // Tín hiệu ở phiên i, đổi vị thế theo giá đóng cửa phiên i + 1 (lợi suất từ i + 2 trở đi mới đổi).
  function backtest(a, b, s, o) {
    const z = zscore(s, o.w).z, n = a.length, fee = o.fee || 0;
    let wa = o.short ? 0 : 0.5, wb = o.short ? 0 : 0.5, ta = wa, tb = wb, eq = 1, half = 1, trades = 0, blocked = false, days = 0;
    let next = null;
    const start = o.w, curve = [], base = [];
    for (let i = start; i < n; i++) {
      const ra = a[i] / a[i - 1] - 1, rb = b[i] / b[i - 1] - 1;
      eq *= 1 + wa * ra + wb * rb;
      half *= 1 + 0.5 * ra + 0.5 * rb;
      if (wa || wb) days++;
      if (next) { const c = Math.abs(next[0] - wa) + Math.abs(next[1] - wb); if (c > 1e-9) { eq *= 1 - c * fee; if (next[0] || next[1]) trades++; wa = next[0]; wb = next[1]; } next = null; }
      const v = z[i];
      if (o.short) {
        if (blocked && Math.abs(v) <= o.exit) blocked = false;
        if (ta || tb) { if ((ta > 0 && v >= -o.exit) || (ta < 0 && v <= o.exit)) { ta = tb = 0; } else if (Math.abs(v) >= o.stop) { ta = tb = 0; blocked = true; } }
        else if (!blocked && Math.abs(v) < o.stop) { if (v <= -o.enter) { ta = 0.5; tb = -0.5; } else if (v >= o.enter) { ta = -0.5; tb = 0.5; } }
      } else if (v <= -o.enter) { ta = 1; tb = 0; } else if (v >= o.enter) { ta = 0; tb = 1; }
      if (ta !== wa || tb !== wb) next = [ta, tb];
      curve.push(eq); base.push(half);
    }
    return { start: start, curve: curve, base: base, trades: trades, held: days / (n - start), now: { a: ta, b: tb } };
  }
  function perf(curve, ppy) {
    const n = curve.length;
    if (n < 20) return null;
    let peak = 1, dd = 0, m = 0, q = 0, prev = 1;
    curve.forEach(function (v) { const r = v / prev - 1; m += r; q += r * r; prev = v; peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); });
    const sd = Math.sqrt(Math.max(0, q / n - m * m / n / n));
    return { total: curve[n - 1] - 1, cagr: Math.pow(Math.max(1e-9, curve[n - 1]), ppy / n) - 1, sharpe: sd > 0 ? m / n / sd * Math.sqrt(ppy) : 0, dd: dd };
  }

  // Tổng hợp một cặp. o = { mode, w }.
  function analyze(a, b, o) {
    const sp = spread(a, b, o.mode), zz = zscore(sp.s, o.w), t = adf(sp.s, 1);
    const n = a.length, ra = [], rb = [];
    for (let i = 1; i < n; i++) { ra.push(Math.log(a[i] / a[i - 1])); rb.push(Math.log(b[i] / b[i - 1])); }
    const c = ols(ra, rb);
    return { beta: sp.beta, s: sp.s, z: zz.z, mid: zz.mid, sd: zz.sd, adf: t, grade: grade(t && t.t), corr: (c.b < 0 ? -1 : 1) * Math.sqrt(c.r2), zNow: zz.z[n - 1] };
  }

  VST.pairs = { CRIT: CRIT, ols: ols, spread: spread, zscore: zscore, adf: adf, grade: grade, backtest: backtest, perf: perf, analyze: analyze };
})(typeof window !== 'undefined' ? window : globalThis);
