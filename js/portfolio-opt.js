// Phòng phân tích – Tối ưu danh mục (VST.folio): ước lượng lợi suất / hiệp phương sai, đường biên hiệu quả Markowitz, các danh mục mẫu,
// kiểm chứng ngoài mẫu và giả lập Monte Carlo. Hàm thuần, không DOM, không mạng. Kiểm thử: node tests/portfolio-opt.test.js.
// Chỉ mua (tỷ trọng ≥ 0), tổng = 100%, mỗi mã trong [lo, hi].
//   estimate(ret, mã[], { ppy, mean: 'shrink' | 'hist' | 'capm', bench, rf, shrink }) → { mu (năm), cov (năm), vol, corr, delta }
//   minVar, maxSharpe, riskParity, hrp, inverseVol, maxDiv, equal, frontier, cloud, perf, riskShare
//   walkForward(ret, mã[], opts) → so các cách chia khi chỉ dùng dữ liệu quá khứ ở mỗi kỳ cơ cấu
//   simulate(ret của danh mục, opts) → dải kết quả Monte Carlo (lấy mẫu theo khối phiên từ lịch sử)
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};

  function mean(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s / v.length; }
  function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function mul(M, w) { return M.map(function (r) { return dot(r, w); }); }

  // Hiệp phương sai mẫu (mỗi kỳ).
  function covariance(cols) {
    const n = cols.length, T = cols[0].length;
    const x = cols.map(function (c) { const m = mean(c); return c.map(function (v) { return v - m; }); });
    const S = [];
    for (let i = 0; i < n; i++) S.push(new Array(n));
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) S[i][j] = S[j][i] = dot(x[i], x[j]) / Math.max(1, T - 1);
    return S;
  }

  // Ledoit–Wolf (2004): co hiệp phương sai về mục tiêu "tương quan bằng nhau" để bớt nhiễu mẫu. Trả { S, delta, rbar }.
  function shrinkCov(cols) {
    const n = cols.length, T = cols[0].length;
    const x = cols.map(function (c) { const m = mean(c); return c.map(function (v) { return v - m; }); });
    const S = [];
    for (let i = 0; i < n; i++) { S.push(new Array(n)); }
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) S[i][j] = S[j][i] = dot(x[i], x[j]) / T;
    if (n < 2) return { S: S, delta: 0, rbar: 0 };
    const sd = S.map(function (r, i) { return Math.sqrt(r[i]); });
    let rbar = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) rbar += S[i][j] / (sd[i] * sd[j] || 1);
    rbar /= n * (n - 1) / 2;
    const F = S.map(function (r, i) { return r.map(function (v, j) { return i === j ? v : rbar * sd[i] * sd[j]; }); });
    let pi = 0, rho = 0, gamma = 0;
    const piD = [];
    const th = function (a, b, ii) { // AsyCov(s_ii, s_ab)
      let s = 0;
      for (let t = 0; t < T; t++) s += (x[ii][t] * x[ii][t] - S[ii][ii]) * (x[a][t] * x[b][t] - S[a][b]);
      return s / T;
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let p = 0;
      for (let t = 0; t < T; t++) { const d = x[i][t] * x[j][t] - S[i][j]; p += d * d; }
      p /= T;
      pi += p;
      if (i === j) piD.push(p);
      gamma += Math.pow(F[i][j] - S[i][j], 2);
    }
    piD.forEach(function (p) { rho += p; });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) rho += rbar / 2 * ((sd[j] / (sd[i] || 1)) * th(i, j, i) + (sd[i] / (sd[j] || 1)) * th(i, j, j));
    const delta = gamma > 0 ? Math.max(0, Math.min(1, (pi - rho) / gamma / T)) : 0;
    return { S: S.map(function (r, i) { return r.map(function (v, j) { return delta * F[i][j] + (1 - delta) * v; }); }), delta: delta, rbar: rbar };
  }

  function estimate(ret, syms, o) {
    o = o || {};
    const ppy = o.ppy || 250, rf = o.rf || 0;
    const cols = syms.map(function (s) { return ret[s]; });
    const sh = o.shrink === false ? { S: covariance(cols), delta: 0 } : shrinkCov(cols);
    const cov = sh.S.map(function (r) { return r.map(function (v) { return v * ppy; }); });
    const hist = cols.map(function (c) { return mean(c) * ppy; });
    let mu = hist.slice();
    let beta = null;
    if (o.mean === 'capm' && o.bench) {
      const mb = mean(o.bench), vb = o.bench.reduce(function (s, x) { return s + (x - mb) * (x - mb); }, 0);
      beta = cols.map(function (c) { const m = mean(c); let s = 0; for (let i = 0; i < c.length; i++) s += (c[i] - m) * (o.bench[i] - mb); return vb > 0 ? s / vb : 1; });
      mu = beta.map(function (b) { return rf + b * (o.erp == null ? 0.07 : o.erp); });
    } else if (o.mean !== 'hist') {
      // James–Stein (Jorion 1986): co lợi suất trung bình về mức của danh mục biến động thấp nhất.
      const n = syms.length, T = cols[0].length;
      const inv = invert(sh.S);
      if (inv && n > 2) {
        const one = new Array(n).fill(1), m0 = cols.map(mean);
        const i1 = mul(inv, one), g = dot(i1, m0) / dot(i1, one);
        const d = m0.map(function (v) { return v - g; });
        const q = dot(d, mul(inv, d));
        const phi = Math.max(0, Math.min(1, (n + 2) / ((n + 2) + T * q)));
        mu = m0.map(function (v) { return ((1 - phi) * v + phi * g) * ppy; });
        sh.phi = phi;
      }
    }
    const vol = cov.map(function (r, i) { return Math.sqrt(r[i]); });
    return { syms: syms, mu: mu, hist: hist, cov: cov, vol: vol, beta: beta, delta: sh.delta, phi: sh.phi, ppy: ppy, rf: rf,
      corr: cov.map(function (r, i) { return r.map(function (v, j) { return v / (vol[i] * vol[j] || 1); }); }) };
  }

  function invert(M) {
    const n = M.length, A = M.map(function (r, i) { return r.concat(r.map(function (x, j) { return i === j ? 1 : 0; })); });
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-18) return null;
      const t = A[c]; A[c] = A[p]; A[p] = t;
      const d = A[c][c];
      for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map(function (r) { return r.slice(n); });
  }

  // Giới hạn tỷ trọng khả thi: hi × n ≥ 1, lo × n ≤ 1.
  function bounds(n, lo, hi) {
    lo = Math.max(0, lo || 0); hi = hi == null ? 1 : Math.min(1, hi);
    if (hi * n < 1) hi = 1 / n;
    if (lo * n > 1) lo = 1 / n;
    return { lo: lo, hi: Math.max(lo, hi) };
  }
  // Chiếu vector v xuống { Σw = 1, lo ≤ w ≤ hi } bằng chia đôi.
  function project(v, lo, hi) {
    let a = Math.min.apply(null, v) - hi, b = Math.max.apply(null, v) - lo;
    for (let k = 0; k < 60; k++) {
      const t = (a + b) / 2;
      let s = 0;
      for (let i = 0; i < v.length; i++) s += Math.min(hi, Math.max(lo, v[i] - t));
      if (s > 1) a = t; else b = t;
    }
    const t = (a + b) / 2;
    const w = v.map(function (x) { return Math.min(hi, Math.max(lo, x - t)); });
    return w;
  }

  // min ½ w'Σw − λ μ'w trên tập ràng buộc (gradient chiếu có gia tốc FISTA + khởi động lại).
  function solveQP(cov, mu, lambda, B, w0) {
    const n = cov.length;
    let L = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += Math.abs(cov[i][j]); L = Math.max(L, s); }
    const step = 1 / (L || 1);
    let w = project(w0 || new Array(n).fill(1 / n), B.lo, B.hi), y = w.slice(), t = 1;
    for (let k = 0; k < 3000; k++) {
      const g = mul(cov, y);
      const nx = project(y.map(function (v, i) { return v - step * (g[i] - lambda * mu[i]); }), B.lo, B.hi);
      let diff = 0, back = 0;
      for (let i = 0; i < n; i++) { diff = Math.max(diff, Math.abs(nx[i] - w[i])); back += (y[i] - nx[i]) * (nx[i] - w[i]); }
      if (back > 0) { t = 1; y = nx.slice(); } else {
        const t2 = (1 + Math.sqrt(1 + 4 * t * t)) / 2;
        y = nx.map(function (v, i) { return v + (t - 1) / t2 * (v - w[i]); });
        t = t2;
      }
      w = nx;
      if (diff < 1e-9 && k > 10) break;
    }
    return clean(w);
  }
  function clean(w) {
    const v = w.map(function (x) { return x < 1e-6 ? 0 : x; });
    const s = v.reduce(function (a, b) { return a + b; }, 0) || 1;
    return v.map(function (x) { return x / s; });
  }

  function perf(est, w) {
    const r = dot(w, est.mu), v = Math.sqrt(Math.max(0, dot(w, mul(est.cov, w))));
    return { ret: r, vol: v, sharpe: v > 0 ? (r - est.rf) / v : 0 };
  }
  // Phần đóng góp của từng mã vào biến động danh mục (tổng = 1).
  function riskShare(est, w) {
    const m = mul(est.cov, w), v = dot(w, m) || 1;
    return w.map(function (x, i) { return x * m[i] / v; });
  }
  // Tỷ số phân tán: biến động trung bình có tỷ trọng / biến động danh mục.
  function diversification(est, w) { const p = perf(est, w).vol; return p > 0 ? dot(w, est.vol) / p : 1; }

  function equal(est) { return est.syms.map(function () { return 1 / est.syms.length; }); }
  function minVar(est, B) { return solveQP(est.cov, est.mu, 0, B); }

  // Danh mục có lợi suất kỳ vọng cao nhất trong giới hạn (đầu trên của đường biên).
  function maxReturn(est, B) {
    const n = est.syms.length, w = new Array(n).fill(B.lo);
    let left = 1 - B.lo * n;
    est.mu.map(function (m, i) { return i; }).sort(function (a, b) { return est.mu[b] - est.mu[a]; }).forEach(function (i) { const add = Math.min(left, B.hi - B.lo); w[i] += add; left -= add; });
    return w;
  }

  // Đường biên: quét λ từ 0 (biến động thấp nhất) tới lớn (lợi suất cao nhất).
  function frontier(est, B, n) {
    n = n || 36;
    const out = [];
    let w = minVar(est, B);
    out.push(Object.assign({ w: w, lambda: 0 }, perf(est, w)));
    const top = perf(est, maxReturn(est, B));
    const span = Math.max(1e-9, top.ret - out[0].ret);
    // λ nơi lợi suất gần chạm đỉnh: tăng dần gấp đôi.
    let hi = 0.01;
    for (let k = 0; k < 22; k++) { const x = solveQP(est.cov, est.mu, hi, B, w); if (perf(est, x).ret >= top.ret - span * 0.002) break; hi *= 2; }
    for (let i = 1; i < n; i++) {
      const lambda = hi * Math.pow(i / (n - 1), 2.2);
      w = solveQP(est.cov, est.mu, lambda, B, w);
      const p = Object.assign({ w: w, lambda: lambda }, perf(est, w));
      if (p.vol > out[out.length - 1].vol + 1e-7) out.push(p);
    }
    return out;
  }

  // Sharpe cao nhất: tìm λ trên đường biên (tỷ số vàng quanh điểm tốt nhất).
  function maxSharpe(est, B, front) {
    front = front || frontier(est, B);
    let bi = 0;
    front.forEach(function (p, i) { if (p.sharpe > front[bi].sharpe) bi = i; });
    let a = front[Math.max(0, bi - 1)].lambda, b = front[Math.min(front.length - 1, bi + 1)].lambda;
    let best = front[bi];
    const f = function (l) { const w = solveQP(est.cov, est.mu, l, B, best.w); const p = Object.assign({ w: w, lambda: l }, perf(est, w)); if (p.sharpe > best.sharpe) best = p; return p.sharpe; };
    const G = 0.6180339887;
    let c = b - G * (b - a), d = a + G * (b - a), fc = f(c), fd = f(d);
    for (let k = 0; k < 16 && b - a > 1e-9; k++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = f(d); }
    }
    return best.w;
  }

  // Rủi ro cân bằng: mỗi mã góp phần rủi ro như nhau (hạ theo tọa độ, Griveau-Billion 2013), sau đó cắt theo giới hạn.
  function riskParity(est, B) {
    const n = est.syms.length, S = est.cov;
    let x = est.vol.map(function (v) { return 1 / (v || 1); });
    const s0 = x.reduce(function (a, b) { return a + b; }, 0);
    x = x.map(function (v) { return v / s0; });
    for (let k = 0; k < 500; k++) {
      let diff = 0;
      for (let i = 0; i < n; i++) {
        let c = 0;
        for (let j = 0; j < n; j++) if (j !== i) c += S[i][j] * x[j];
        const v = (-c + Math.sqrt(c * c + 4 * S[i][i] / n)) / (2 * S[i][i]);
        diff = Math.max(diff, Math.abs(v - x[i]) / (v || 1));
        x[i] = v;
      }
      if (diff < 1e-10) break;
    }
    const s = x.reduce(function (a, b) { return a + b; }, 0);
    return fit(x.map(function (v) { return v / s; }), B);
  }
  // Đưa tỷ trọng về giới hạn [lo, hi], giữ tỷ lệ giữa các mã chưa chạm trần / sàn.
  function fit(w, B) {
    let v = w.slice();
    for (let k = 0; k < 60; k++) {
      const s = v.reduce(function (a, b) { return a + b; }, 0);
      const free = v.map(function (x) { return x > B.lo + 1e-12 && x < B.hi - 1e-12; });
      v = v.map(function (x) { return Math.min(B.hi, Math.max(B.lo, x)); });
      const s2 = v.reduce(function (a, b) { return a + b; }, 0);
      if (Math.abs(s2 - 1) < 1e-10 && Math.abs(s - 1) < 1e-10) break;
      const idx = v.map(function (x, i) { return i; }).filter(function (i) { return s2 < 1 ? v[i] < B.hi - 1e-12 : v[i] > B.lo + 1e-12; });
      if (!idx.length) break;
      const base = idx.reduce(function (a, i) { return a + v[i]; }, 0);
      const gap = 1 - s2;
      idx.forEach(function (i) { v[i] += base > 0 ? gap * v[i] / base : gap / idx.length; });
      if (!free.length) break;
    }
    return v;
  }
  function inverseVol(est, B) {
    const x = est.vol.map(function (v) { return 1 / (v || 1); }), s = x.reduce(function (a, b) { return a + b; }, 0);
    return fit(x.map(function (v) { return v / s; }), B);
  }
  // Phân tán tối đa (Choueifaty): Sharpe cao nhất khi coi lợi suất tỷ lệ với biến động.
  function maxDiv(est, B) { return maxSharpe(Object.assign({}, est, { mu: est.vol, rf: 0 }), B); }

  // HRP (López de Prado 2016): xếp cụm theo tương quan rồi chia đôi dần, phần ít biến động nhận nhiều hơn.
  function hrp(est, B) {
    const n = est.syms.length;
    if (n < 3) return inverseVol(est, B);
    const D = est.corr.map(function (r) { return r.map(function (c) { return Math.sqrt(Math.max(0, (1 - c) / 2)); }); });
    let cl = est.syms.map(function (x, i) { return [i]; });
    const single = function (a, b) { let m = Infinity; a.forEach(function (i) { b.forEach(function (j) { m = Math.min(m, D[i][j]); }); }); return m; };
    while (cl.length > 1) {
      let bi = 0, bj = 1, bd = Infinity;
      for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const d = single(cl[i], cl[j]); if (d < bd) { bd = d; bi = i; bj = j; } }
      const m = cl[bi].concat(cl[bj]);
      cl = cl.filter(function (x, i) { return i !== bi && i !== bj; });
      cl.push(m);
    }
    const w = new Array(n).fill(1);
    const cvar = function (ix) {
      const iv = ix.map(function (i) { return 1 / est.cov[i][i]; }), s = iv.reduce(function (a, b) { return a + b; }, 0);
      let v = 0;
      ix.forEach(function (i, a) { ix.forEach(function (j, b) { v += iv[a] / s * iv[b] / s * est.cov[i][j]; }); });
      return v;
    };
    const split = function (ix) {
      if (ix.length < 2) return;
      const h = Math.floor(ix.length / 2), a = ix.slice(0, h), b = ix.slice(h);
      const va = cvar(a), vb = cvar(b), k = 1 - va / (va + vb);
      a.forEach(function (i) { w[i] *= k; }); b.forEach(function (i) { w[i] *= 1 - k; });
      split(a); split(b);
    };
    split(cl[0]);
    return fit(w, B);
  }

  const METHODS = [
    { id: 'sharpe', label: 'Sharpe cao nhất', desc: 'Lợi suất vượt lãi suất an toàn trên mỗi đơn vị rủi ro lớn nhất. Nhạy nhất với sai số dự báo.', fn: function (e, B) { return maxSharpe(e, B); } },
    { id: 'minvar', label: 'Biến động thấp nhất', desc: 'Dao động ít nhất, không cần đoán lợi suất.', fn: function (e, B) { return minVar(e, B); } },
    { id: 'parity', label: 'Rủi ro cân bằng', desc: 'Mỗi mã góp phần rủi ro bằng nhau.', fn: riskParity },
    { id: 'hrp', label: 'Phân tầng (HRP)', desc: 'Gom mã giống nhau thành cụm rồi chia rủi ro giữa các cụm. Bền với nhiễu.', fn: hrp },
    { id: 'maxdiv', label: 'Phân tán tối đa', desc: 'Tận dụng tương quan thấp nhiều nhất.', fn: maxDiv },
    { id: 'equal', label: 'Chia đều', desc: 'Mốc so sánh: mỗi mã một phần như nhau.', fn: function (e) { return equal(e); } },
  ];

  // Số ngẫu nhiên có hạt giống (kết quả lặp lại được).
  function rng(seed) {
    let s = seed | 0;
    return function () { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  // Đám mây danh mục ngẫu nhiên (Dirichlet với độ tập trung thay đổi để phủ cả góc).
  function cloud(est, B, n, seed) {
    const r = rng(seed || 7), k = est.syms.length, out = [];
    for (let i = 0; i < n; i++) {
      const pw = 0.6 + r() * 3.4;
      let w = [], s = 0;
      for (let j = 0; j < k; j++) { const v = Math.pow(-Math.log(r() + 1e-12), pw); w.push(v); s += v; }
      w = fit(w.map(function (v) { return v / s; }), B);
      out.push(Object.assign({ w: w }, perf(est, w)));
    }
    return out;
  }

  // Lợi suất từng kỳ của danh mục giữ tỷ trọng cố định (cơ cấu lại mỗi kỳ).
  function series(ret, syms, w) {
    const T = ret[syms[0]].length, out = new Array(T);
    for (let t = 0; t < T; t++) { let s = 0; for (let i = 0; i < syms.length; i++) s += w[i] * ret[syms[i]][t]; out[t] = s; }
    return out;
  }
  function summary(r, ppy, rf) {
    let c = 1, peak = 1, dd = 0;
    const curve = [1];
    r.forEach(function (x) { c *= 1 + x; peak = Math.max(peak, c); dd = Math.min(dd, c / peak - 1); curve.push(c); });
    const m = mean(r), sd = Math.sqrt(r.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / Math.max(1, r.length - 1));
    const yrs = r.length / ppy;
    return { total: c - 1, cagr: yrs > 0 && c > 0 ? Math.pow(c, 1 / yrs) - 1 : null, vol: sd * Math.sqrt(ppy), sharpe: sd > 0 ? (m * ppy - (rf || 0)) / (sd * Math.sqrt(ppy)) : null, maxDD: dd, curve: curve };
  }

  // Kiểm chứng ngoài mẫu: cứ `step` kỳ, ước lượng lại bằng `look` kỳ TRƯỚC đó rồi giữ tỷ trọng tới lần sau (trôi theo giá, có phí khi cơ cấu).
  function walkForward(ret, syms, o) {
    const look = o.look, step = o.step, T = ret[syms[0]].length, ppy = o.ppy || 250, fee = o.fee || 0;
    const B = bounds(syms.length, o.lo, o.hi);
    if (T < look + step) return null;
    const methods = METHODS.filter(function (m) { return !o.methods || o.methods.indexOf(m.id) >= 0; });
    const out = methods.map(function (m) { return { id: m.id, label: m.label, r: [], turnover: 0, w: null, n: 0 }; });
    for (let t = look; t < T; t += step) {
      const win = {};
      syms.forEach(function (s) { win[s] = ret[s].slice(t - look, t); });
      const est = estimate(win, syms, { ppy: ppy, rf: o.rf, mean: o.mean, bench: o.bench ? o.bench.slice(t - look, t) : null, erp: o.erp });
      out.forEach(function (x, i) {
        const w = methods[i].fn(est, B);
        const tv = x.w ? w.reduce(function (a, v, k) { return a + Math.abs(v - x.w[k]); }, 0) : 1;
        x.turnover += x.w ? tv / 2 : 0; x.n++;
        let cur = w.slice(), cost = tv * fee;
        for (let u = t; u < Math.min(T, t + step); u++) {
          let g = 0;
          const nx = cur.map(function (v, k) { const y = v * (1 + ret[syms[k]][u]); g += y; return y; });
          x.r.push(g - 1 - cost); cost = 0;
          cur = nx.map(function (v) { return v / g; });
        }
        x.w = cur;
      });
    }
    return out.map(function (x) { return { id: x.id, label: x.label, start: look, turnover: x.n > 1 ? x.turnover / (x.n - 1) * (ppy / step) : 0, stats: summary(x.r, ppy, o.rf), r: x.r }; });
  }

  // Monte Carlo: lấy mẫu khối `block` kỳ liên tiếp từ lịch sử (giữ cụm biến động), có thể trừ `haircut` lợi suất năm cho thận trọng.
  //   o: { start, monthly (nộp thêm mỗi tháng), years, ppy, paths, block, haircut, target, seed }
  //   → { t: [tháng], q: { 5, 25, 50, 75, 95: [giá trị theo tháng] }, invested: [], end: [giá trị cuối từng đường], pLoss, pTarget, dd (sụt giảm trung vị) }
  function simulate(r, o) {
    const ppy = o.ppy || 250, block = o.block || 20, N = o.paths || 2000, months = Math.max(1, Math.round(o.years * 12));
    const perM = ppy / 12, rand = rng(o.seed || 11), T = r.length;
    const cut = (o.haircut || 0) / ppy;
    const grid = [];
    for (let m = 0; m <= months; m++) grid.push(new Float64Array(N));
    const end = new Float64Array(N), dds = new Float64Array(N);
    for (let p = 0; p < N; p++) {
      let v = o.start, idx = 0, left = 0, done = 0, unit = 1, peak = 1, dd = 0;
      grid[0][p] = v;
      for (let m = 1; m <= months; m++) {
        const upto = Math.round(m * perM);
        let g = 1;
        for (; done < upto; done++) {
          if (left <= 0) { idx = Math.floor(rand() * T); left = block; }
          g *= Math.max(0.01, 1 + r[idx] - cut);
          idx = (idx + 1) % T; left--;
        }
        unit *= g;
        if (unit > peak) peak = unit; else dd = Math.min(dd, unit / peak - 1);
        v = v * g + (o.monthly || 0);
        grid[m][p] = v;
      }
      end[p] = v; dds[p] = dd;
    }
    const qs = [5, 25, 50, 75, 95], q = {};
    qs.forEach(function (k) { q[k] = []; });
    grid.forEach(function (row) { const s = Float64Array.from(row).sort(); qs.forEach(function (k) { q[k].push(s[Math.min(N - 1, Math.round((N - 1) * k / 100))]); }); });
    const invested = grid.map(function (x, m) { return o.start + (o.monthly || 0) * m; });
    const inv = invested[months];
    let loss = 0, hit = 0;
    for (let p = 0; p < N; p++) { if (end[p] < inv) loss++; if (o.target && end[p] >= o.target) hit++; }
    const sd = Float64Array.from(dds).sort();
    return { t: grid.map(function (x, m) { return m; }), q: q, invested: invested, end: Array.from(end), pLoss: loss / N, pTarget: o.target ? hit / N : null, dd: sd[Math.floor(N / 2)], dd5: sd[Math.floor(N * 0.05)] };
  }

  // Quy tỷ trọng ra số cổ phiếu theo lô: làm tròn xuống, tiền dư mua thêm lô cho mã thiếu tỷ trọng nhiều nhất.
  function lots(w, prices, capital, lot) {
    const want = w.map(function (x) { return x * capital; });
    const unit = prices.map(function (p) { return p * lot; });
    const q = want.map(function (v, i) { return unit[i] > 0 ? Math.floor(v / unit[i] + 1e-9) : 0; });
    let cash = capital - q.reduce(function (a, n, i) { return a + n * unit[i]; }, 0);
    for (let k = 0; k < 500; k++) {
      let bi = -1, bg = 0;
      w.forEach(function (x, i) {
        if (!(x > 0) || !(unit[i] > 0) || unit[i] > cash) return;
        const gap = want[i] - q[i] * unit[i];
        // Chỉ mua thêm khi sau đó lệch ít hơn trước.
        if (gap > unit[i] / 2 && gap > bg) { bg = gap; bi = i; }
      });
      if (bi < 0) break;
      q[bi]++; cash -= unit[bi];
    }
    return { qty: q.map(function (n) { return n * lot; }), value: q.map(function (n, i) { return n * unit[i]; }), cash: cash };
  }

  VST.folio = { covariance: covariance, shrinkCov: shrinkCov, estimate: estimate, invert: invert, bounds: bounds, project: project, solveQP: solveQP, perf: perf,
    riskShare: riskShare, diversification: diversification, equal: equal, minVar: minVar, maxReturn: maxReturn, frontier: frontier, maxSharpe: maxSharpe, riskParity: riskParity,
    inverseVol: inverseVol, maxDiv: maxDiv, hrp: hrp, fit: fit, METHODS: METHODS, cloud: cloud, series: series, summary: summary, walkForward: walkForward, simulate: simulate, lots: lots, rng: rng };
})(typeof window !== 'undefined' ? window : globalThis);
