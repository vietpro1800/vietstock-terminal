// Phòng phân tích – Tương quan (VST.correl): khớp phiên nhiều mã, ma trận tương quan, xếp nhóm, beta, tương quan trượt, độ trễ.
// Hàm thuần, không DOM, không mạng. Kiểm thử: node tests/correl.test.js.
//   sample(bars, 'D' | 'W' | 'M')   → [{ k (khóa kỳ), d (số ngày), c }] giá đóng cửa cuối mỗi kỳ (theo giờ VN)
//   align({ mã: sample }, mã[])     → { days, ret: { mã: [lợi suất] } } trên các kỳ MỌI mã đều có
//   pair(sampleA, sampleB)          → { days, a: [], b: [] } lợi suất trên các kỳ cả hai có (khớp theo từng cặp)
//   pearson, spearman, matrix, order (xếp mã giống nhau cạnh nhau), regress (beta, alpha, R²…), rolling, lags, basket
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600, DAY = 86400;

  function sample(bars, freq) {
    const out = [];
    (bars || []).forEach(function (b) {
      if (!(b.close > 0)) return;
      const d = Math.floor((b.time + VN) / DAY);
      let k = d;
      if (freq === 'W') k = Math.floor((d + 3) / 7); // tuần bắt đầu thứ Hai (1/1/1970 là thứ Năm)
      else if (freq === 'M') { const x = new Date(d * DAY * 1000); k = x.getUTCFullYear() * 12 + x.getUTCMonth(); }
      const last = out[out.length - 1];
      if (last && last.k === k) { last.d = d; last.c = b.close; } else out.push({ k: k, d: d, c: b.close });
    });
    return out;
  }

  function align(samples, symbols) {
    const maps = symbols.map(function (s) { const m = new Map(); samples[s].forEach(function (x) { m.set(x.k, x); }); return m; });
    if (!maps.length) return { days: [], ret: {} };
    // Mã có ít kỳ nhất làm gốc.
    let base = 0;
    symbols.forEach(function (s, i) { if (samples[s].length < samples[symbols[base]].length) base = i; });
    const keys = samples[symbols[base]].filter(function (x) { return maps.every(function (m) { return m.has(x.k); }); });
    const ret = {}, days = [];
    symbols.forEach(function (s) { ret[s] = []; });
    for (let i = 1; i < keys.length; i++) {
      days.push(keys[i].d);
      symbols.forEach(function (s, j) { ret[s].push(maps[j].get(keys[i].k).c / maps[j].get(keys[i - 1].k).c - 1); });
    }
    return { days: days, ret: ret };
  }

  function pair(a, b) {
    const m = new Map();
    b.forEach(function (x) { m.set(x.k, x.c); });
    const out = { days: [], a: [], b: [] };
    let pa = null, pb = null;
    a.forEach(function (x) {
      const cb = m.get(x.k);
      if (cb == null) return;
      if (pa != null) { out.days.push(x.d); out.a.push(x.c / pa - 1); out.b.push(cb / pb - 1); }
      pa = x.c; pb = cb;
    });
    return out;
  }

  function mean(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return v.length ? s / v.length : null; }
  function pearson(x, y) {
    const n = Math.min(x.length, y.length);
    if (n < 3) return null;
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; }
    const mx = sx / n, my = sy / n;
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; xy += a * b; xx += a * a; yy += b * b; }
    return xx > 0 && yy > 0 ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))) : null;
  }
  function ranks(v) {
    const idx = v.map(function (x, i) { return i; }).sort(function (a, b) { return v[a] - v[b]; });
    const r = new Array(v.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
      for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  }
  function spearman(x, y) { return pearson(ranks(x), ranks(y)); }

  // Ma trận tương quan khớp theo từng cặp: { mã: sample }, mã[] → { m: [[r]], n: [[số kỳ]] }.
  function matrix(samples, symbols, method, minN) {
    const f = method === 'spearman' ? spearman : pearson;
    const N = symbols.length;
    const m = [], cnt = [];
    for (let i = 0; i < N; i++) { m.push(new Array(N).fill(null)); cnt.push(new Array(N).fill(0)); }
    for (let i = 0; i < N; i++) {
      m[i][i] = 1; cnt[i][i] = Math.max(0, samples[symbols[i]].length - 1);
      for (let j = i + 1; j < N; j++) {
        const p = pair(samples[symbols[i]], samples[symbols[j]]);
        const r = p.a.length >= (minN || 10) ? f(p.a, p.b) : null;
        m[i][j] = m[j][i] = r;
        cnt[i][j] = cnt[j][i] = p.a.length;
      }
    }
    return { m: m, n: cnt };
  }

  // Xếp thứ tự để các mã đi cùng nhau đứng cạnh nhau: gộp cụm theo khoảng cách trung bình 1 − r.
  function order(m) {
    let cl = m.map(function (x, i) { return [i]; });
    const dist = function (a, b) {
      let s = 0, n = 0;
      a.forEach(function (i) { b.forEach(function (j) { s += 1 - (m[i][j] == null ? 0 : m[i][j]); n++; }); });
      return s / n;
    };
    while (cl.length > 1) {
      let bi = 0, bj = 1, bd = Infinity;
      for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const d = dist(cl[i], cl[j]); if (d < bd) { bd = d; bi = i; bj = j; } }
      let a = cl[bi], b = cl[bj];
      // Đảo chiều cụm sao cho hai đầu nối nhau giống nhau nhất.
      const c = function (i, j) { return m[i][j] == null ? 0 : m[i][j]; };
      const opts = [[a, b], [a.slice().reverse(), b], [a, b.slice().reverse()], [a.slice().reverse(), b.slice().reverse()]];
      opts.sort(function (p, q) { return c(q[0][q[0].length - 1], q[1][0]) - c(p[0][p[0].length - 1], p[1][0]); });
      a = opts[0][0]; b = opts[0][1];
      cl = cl.filter(function (x, i) { return i !== bi && i !== bj; });
      cl.push(a.concat(b));
    }
    return cl[0] || [];
  }

  // Hồi quy y = alpha + beta·x. ppy = số kỳ mỗi năm (để quy alpha, biến động ra năm).
  function regress(y, x, ppy) {
    const n = Math.min(x.length, y.length);
    if (n < 10) return null;
    const mx = mean(x), my = mean(y);
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; xy += a * b; xx += a * a; yy += b * b; }
    if (!(xx > 0)) return null;
    const beta = xy / xx, alpha = my - beta * mx;
    const r2 = yy > 0 ? xy * xy / (xx * yy) : null;
    const sse = Math.max(0, yy - beta * xy);
    const se = n > 2 ? Math.sqrt(sse / (n - 2) / xx) : null;
    const side = function (up) {
      const a = [], b = [];
      for (let i = 0; i < n; i++) if (up ? x[i] > 0 : x[i] < 0) { a.push(x[i]); b.push(y[i]); }
      if (a.length < 10) return null;
      const ma = mean(a), mb = mean(b);
      let p = 0, q = 0;
      for (let i = 0; i < a.length; i++) { p += (a[i] - ma) * (b[i] - mb); q += (a[i] - ma) * (a[i] - ma); }
      return { beta: q > 0 ? p / q : null, capture: ma !== 0 ? mb / ma : null, n: a.length };
    };
    const P = ppy || 250;
    return { n: n, beta: beta, alpha: alpha * P, r2: r2, r: r2 == null ? null : Math.sign(beta) * Math.sqrt(r2), se: se,
      vol: Math.sqrt(yy / (n - 1) * P), idio: Math.sqrt(sse / Math.max(1, n - 2) * P), up: side(true), down: side(false) };
  }

  // Tương quan (hoặc beta) trượt win kỳ: → [[ngày, giá trị]].
  function rolling(p, win, what) {
    const out = [];
    let sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
    const x = p.b, y = p.a;
    for (let i = 0; i < x.length; i++) {
      sx += x[i]; sy += y[i]; sxy += x[i] * y[i]; sxx += x[i] * x[i]; syy += y[i] * y[i];
      if (i >= win) { const j = i - win; sx -= x[j]; sy -= y[j]; sxy -= x[j] * y[j]; sxx -= x[j] * x[j]; syy -= y[j] * y[j]; }
      if (i >= win - 1) {
        const cxy = sxy - sx * sy / win, cxx = sxx - sx * sx / win, cyy = syy - sy * sy / win;
        const v = what === 'beta' ? (cxx > 1e-15 ? cxy / cxx : null) : cxx > 1e-15 && cyy > 1e-15 ? Math.max(-1, Math.min(1, cxy / Math.sqrt(cxx * cyy))) : null;
        out.push([p.days[i], v]);
      }
    }
    return out;
  }

  // Tương quan lệch pha: k > 0 nghĩa là b đi TRƯỚC a k kỳ (b kỳ t − k so với a kỳ t).
  function lags(p, max) {
    const out = [];
    const n = p.a.length;
    for (let k = -max; k <= max; k++) {
      const a = [], b = [];
      for (let t = 0; t < n; t++) { const j = t - k; if (j >= 0 && j < n) { a.push(p.a[t]); b.push(p.b[j]); } }
      out.push({ k: k, r: pearson(a, b), n: a.length });
    }
    return out;
  }
  // Ngưỡng |r| để coi là khác 0 (xấp xỉ 95%).
  function noise(n) { return n > 3 ? 1.96 / Math.sqrt(n) : 1; }

  // Chỉ số rổ trọng số đều (nhóm ngành): mỗi kỳ = trung bình lợi suất các mã có đủ hai kỳ liền nhau, tối thiểu minK mã.
  function basket(list, minK) {
    const by = new Map();
    list.forEach(function (s) {
      for (let i = 1; i < s.length; i++) {
        let e = by.get(s[i].k);
        if (!e) { e = { k: s[i].k, d: s[i].d, sum: 0, n: 0 }; by.set(s[i].k, e); }
        e.sum += s[i].c / s[i - 1].c - 1; e.n++; if (s[i].d > e.d) e.d = s[i].d;
      }
    });
    const keys = Array.from(by.values()).sort(function (a, b) { return a.k - b.k; }).filter(function (e) { return e.n >= (minK || 1); });
    if (!keys.length) return [];
    let c = 100;
    const out = [{ k: keys[0].k - 1, d: keys[0].d - 1, c: c }];
    keys.forEach(function (e) { c *= 1 + e.sum / e.n; out.push({ k: e.k, d: e.d, c: c }); });
    return out;
  }

  // Mọi cặp, xếp theo tương quan giảm dần.
  function pairs(m, symbols) {
    const out = [];
    for (let i = 0; i < symbols.length; i++) for (let j = i + 1; j < symbols.length; j++) if (m[i][j] != null) out.push({ a: symbols[i], b: symbols[j], r: m[i][j] });
    return out.sort(function (x, y) { return y.r - x.r; });
  }
  // Tương quan trung bình của mỗi mã với các mã còn lại.
  function average(m) {
    return m.map(function (row, i) { const v = row.filter(function (x, j) { return j !== i && x != null; }); return v.length ? mean(v) : null; });
  }
  // Cây nối (cây khung lớn nhất): giữ N − 1 cặp giống nhau nhất sao cho mọi mã được nối liền, không có vòng.
  // → { edges: [{ i, j, r }], deg: [số nhánh], root (mã nhiều nhánh nhất), pos: [{ x, y }] toả tròn quanh root, bán kính tối đa 1 }.
  function tree(m) {
    const N = m.length, inT = new Array(N).fill(false), best = new Array(N).fill(-Infinity), from = new Array(N).fill(-1), edges = [], deg = new Array(N).fill(0), sum = new Array(N).fill(0);
    if (N < 2) return null;
    best[0] = Infinity;
    for (let k = 0; k < N; k++) {
      let u = -1;
      for (let i = 0; i < N; i++) if (!inT[i] && (u < 0 || best[i] > best[u])) u = i;
      inT[u] = true;
      if (from[u] >= 0) { const r = m[u][from[u]]; edges.push({ i: from[u], j: u, r: r == null ? 0 : r }); deg[u]++; deg[from[u]]++; sum[u] += r || 0; sum[from[u]] += r || 0; }
      for (let j = 0; j < N; j++) { const r = m[u][j] == null ? -1 : m[u][j]; if (!inT[j] && r > best[j]) { best[j] = r; from[j] = u; } }
    }
    let root = 0;
    for (let i = 1; i < N; i++) if (deg[i] > deg[root] || (deg[i] === deg[root] && sum[i] > sum[root])) root = i;
    const adj = m.map(function () { return []; });
    edges.forEach(function (e) { adj[e.i].push(e.j); adj[e.j].push(e.i); });
    const leaves = function (u, p) { const c = adj[u].filter(function (v) { return v !== p; }); return c.length ? c.reduce(function (a, v) { return a + leaves(v, u); }, 0) : 1; };
    const pos = new Array(N); let deep = 1;
    // Mỗi nhánh nhận một góc theo số lá; nhánh to đặt xen nhánh nhỏ cho đỡ chật.
    const place = function (u, p, a0, a1, d) {
      const a = (a0 + a1) / 2; pos[u] = { d: d, a: a }; deep = Math.max(deep, d);
      const c = adj[u].filter(function (v) { return v !== p; }), w = c.map(function (v) { return leaves(v, u); }), T = w.reduce(function (x, y) { return x + y; }, 0) || 1;
      let at = a0;
      c.forEach(function (v, k) { const s = (a1 - a0) * w[k] / T; place(v, u, at, at + s, d + 1); at += s; });
    };
    place(root, -1, 0, Math.PI * 2, 0);
    return { edges: edges, deg: deg, root: root, pos: pos.map(function (q) { return { x: Math.cos(q.a) * q.d / deep, y: Math.sin(q.a) * q.d / deep, a: q.a, d: q.d }; }) };
  }
  function word(r) {
    const a = Math.abs(r);
    if (a < 0.2) return 'gần như không liên quan';
    const s = a < 0.4 ? 'yếu' : a < 0.6 ? 'trung bình' : a < 0.8 ? 'mạnh' : 'rất mạnh';
    return r > 0 ? 'cùng chiều ' + s : 'ngược chiều ' + s;
  }

  VST.correl = { sample: sample, align: align, pair: pair, pearson: pearson, spearman: spearman, matrix: matrix, order: order, regress: regress,
    rolling: rolling, lags: lags, noise: noise, basket: basket, pairs: pairs, average: average, word: word, mean: mean, tree: tree };
})(typeof window !== 'undefined' ? window : globalThis);
