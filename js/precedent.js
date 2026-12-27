// Tiền lệ giá, hàm thuần (VST.precedent): (1) sau khi một điều kiện xảy ra thì giá đi tiếp thế nào, so với ngày bất kỳ;
// (2) các giai đoạn quá khứ có hình dạng giống hiện tại nhất và diễn biến sau đó, kèm điểm kiểm chứng xem cách này có đoán đúng hơn may rủi không.
// bars: nến ngày cũ → mới { time, open, high, low, close, volume }. Điều kiện ở phiên i chỉ dùng dữ liệu đến phiên i; lợi suất sau đó tính từ giá đóng cửa phiên i.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const HORIZONS = [1, 5, 10, 20, 60, 120];

  // ---------- Chỉ số phụ ----------
  function prep(bars) {
    const n = bars.length, c = bars.map(function (b) { return b.close; }), v = bars.map(function (b) { return b.volume || 0; });
    const rsi = new Array(n).fill(null), ma = { 20: sma(c, 20), 50: sma(c, 50), 200: sma(c, 200) }, va = sma(v, 20);
    let g = 0, l = 0;
    for (let i = 1; i < n; i++) {
      const d = c[i] - c[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= 14) { g += u / 14; l += w / 14; } else { g = (g * 13 + u) / 14; l = (l * 13 + w) / 14; }
      if (i >= 14) rsi[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    // Số phiên tăng (+) / giảm (−) liên tiếp tính đến phiên i.
    const run = new Array(n).fill(0);
    for (let i = 1; i < n; i++) run[i] = c[i] > c[i - 1] ? Math.max(0, run[i - 1]) + 1 : c[i] < c[i - 1] ? Math.min(0, run[i - 1]) - 1 : 0;
    return { n: n, c: c, v: v, rsi: rsi, ma: ma, va: va, run: run, hi: extreme(c, 250, 1), lo: extreme(c, 250, -1), bars: bars };
  }
  function sma(x, k) {
    const out = new Array(x.length).fill(null);
    let s = 0;
    for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= k) s -= x[i - k]; if (i >= k - 1) out[i] = s / k; }
    return out;
  }
  // Đỉnh / đáy đóng cửa của k phiên TRƯỚC phiên i (null khi chưa đủ).
  function extreme(x, k, sign) {
    const out = new Array(x.length).fill(null), q = [];
    for (let i = 0; i < x.length; i++) {
      while (q.length && q[0] < i - k) q.shift();
      if (i >= k) out[i] = x[q[0]];
      while (q.length && (x[q[q.length - 1]] - x[i]) * sign <= 0) q.pop();
      q.push(i);
    }
    return out;
  }

  // ---------- Điều kiện ----------
  // params: [{ key, label, def, min, max, unit }]; test(P, i, a) → boolean. vol: cần khối lượng.
  const CONDITIONS = [
    { id: 'drop', label: 'Giảm mạnh', text: function (a) { return 'giảm từ ' + num(a.x) + '% trong ' + a.n + ' phiên'; }, params: [{ key: 'x', label: 'Giảm từ (%)', def: 5, min: 0.5, max: 80 }, { key: 'n', label: 'Trong (phiên)', def: 3, min: 1, max: 120, int: 1 }],
      test: function (P, i, a) { return i >= a.n && P.c[i] / P.c[i - a.n] - 1 <= -a.x / 100; } },
    { id: 'rise', label: 'Tăng mạnh', text: function (a) { return 'tăng từ ' + num(a.x) + '% trong ' + a.n + ' phiên'; }, params: [{ key: 'x', label: 'Tăng từ (%)', def: 5, min: 0.5, max: 200 }, { key: 'n', label: 'Trong (phiên)', def: 3, min: 1, max: 120, int: 1 }],
      test: function (P, i, a) { return i >= a.n && P.c[i] / P.c[i - a.n] - 1 >= a.x / 100; } },
    { id: 'down', label: 'Giảm liên tiếp', text: function (a) { return 'giảm ' + a.n + ' phiên liên tiếp'; }, params: [{ key: 'n', label: 'Số phiên', def: 5, min: 2, max: 20, int: 1 }], test: function (P, i, a) { return P.run[i] <= -a.n; } },
    { id: 'up', label: 'Tăng liên tiếp', text: function (a) { return 'tăng ' + a.n + ' phiên liên tiếp'; }, params: [{ key: 'n', label: 'Số phiên', def: 5, min: 2, max: 20, int: 1 }], test: function (P, i, a) { return P.run[i] >= a.n; } },
    { id: 'dd', label: 'Rơi sâu từ đỉnh', text: function (a) { return 'vừa thủng mức thấp hơn đỉnh 1 năm ' + num(a.x) + '%'; }, params: [{ key: 'x', label: 'Thấp hơn đỉnh (%)', def: 20, min: 3, max: 95 }],
      test: function (P, i, a) { const f = 1 - a.x / 100; return i > 0 && P.hi[i] != null && P.hi[i - 1] != null && P.c[i] <= P.hi[i] * f && P.c[i - 1] > P.hi[i - 1] * f; } },
    { id: 'high', label: 'Đỉnh cao nhất 1 năm', text: function () { return 'đóng cửa cao nhất 1 năm'; }, params: [], test: function (P, i) { return P.hi[i] != null && P.c[i] > P.hi[i]; } },
    { id: 'low', label: 'Đáy thấp nhất 1 năm', text: function () { return 'đóng cửa thấp nhất 1 năm'; }, params: [], test: function (P, i) { return P.lo[i] != null && P.c[i] < P.lo[i]; } },
    { id: 'rsilo', label: 'RSI quá bán', text: function (a) { return 'RSI xuống dưới ' + num(a.x); }, params: [{ key: 'x', label: 'RSI dưới', def: 30, min: 5, max: 50 }], test: function (P, i, a) { return i > 0 && P.rsi[i] != null && P.rsi[i - 1] != null && P.rsi[i] < a.x && P.rsi[i - 1] >= a.x; } },
    { id: 'rsihi', label: 'RSI quá mua', text: function (a) { return 'RSI vượt ' + num(a.x); }, params: [{ key: 'x', label: 'RSI trên', def: 70, min: 50, max: 95 }], test: function (P, i, a) { return i > 0 && P.rsi[i] != null && P.rsi[i - 1] != null && P.rsi[i] > a.x && P.rsi[i - 1] <= a.x; } },
    { id: 'maup', label: 'Vượt lên đường trung bình', text: function (a) { return 'vượt lên trung bình ' + a.n + ' phiên'; }, params: [{ key: 'n', label: 'Đường', def: 200, choices: [20, 50, 200] }],
      test: function (P, i, a) { const m = P.ma[a.n]; return i > 0 && m[i - 1] != null && P.c[i] > m[i] && P.c[i - 1] <= m[i - 1]; } },
    { id: 'madn', label: 'Thủng đường trung bình', text: function (a) { return 'thủng trung bình ' + a.n + ' phiên'; }, params: [{ key: 'n', label: 'Đường', def: 200, choices: [20, 50, 200] }],
      test: function (P, i, a) { const m = P.ma[a.n]; return i > 0 && m[i - 1] != null && P.c[i] < m[i] && P.c[i - 1] >= m[i - 1]; } },
    { id: 'volup', label: 'Tăng kèm khối lượng lớn', vol: true, text: function (a) { return 'phiên tăng với khối lượng gấp ' + num(a.x) + ' lần bình thường'; }, params: [{ key: 'x', label: 'Gấp TB 20 phiên (lần)', def: 2, min: 1.1, max: 20 }],
      test: function (P, i, a) { return i > 0 && P.va[i - 1] > 0 && P.v[i] >= a.x * P.va[i - 1] && P.c[i] > P.c[i - 1]; } },
    { id: 'voldn', label: 'Giảm kèm khối lượng lớn', vol: true, text: function (a) { return 'phiên giảm với khối lượng gấp ' + num(a.x) + ' lần bình thường'; }, params: [{ key: 'x', label: 'Gấp TB 20 phiên (lần)', def: 2, min: 1.1, max: 20 }],
      test: function (P, i, a) { return i > 0 && P.va[i - 1] > 0 && P.v[i] >= a.x * P.va[i - 1] && P.c[i] < P.c[i - 1]; } },
    { id: 'above', label: 'Đang trên trung bình 200 phiên', state: true, text: function () { return 'giá trên trung bình 200 phiên'; }, params: [], test: function (P, i) { return P.ma[200][i] != null && P.c[i] > P.ma[200][i]; } },
    { id: 'below', label: 'Đang dưới trung bình 200 phiên', state: true, text: function () { return 'giá dưới trung bình 200 phiên'; }, params: [], test: function (P, i) { return P.ma[200][i] != null && P.c[i] < P.ma[200][i]; } },
  ];
  function num(v) { return String(v).replace('.', ','); }
  // Điều kiện theo công thức tự viết (js/formula.js, loại 'scan'): công cụ gọi đặt P.own = mảng đúng/sai từng phiên. Để ngoài CONDITIONS vì các nơi khác duyệt cả bảng đó.
  const OWN = { id: 'own', label: 'Công thức tự viết', text: function () { return 'đúng công thức tự viết'; }, params: [], test: function (P, i) { return !!(P.own && P.own[i] && !P.own[i - 1]); } };
  function cond(id) { return id === 'own' ? OWN : CONDITIONS.filter(function (c) { return c.id === id; })[0] || null; }
  function cleanArgs(c, a) {
    const out = {};
    c.params.forEach(function (p) {
      let v = a && isFinite(Number(a[p.key])) && a[p.key] !== '' && a[p.key] != null ? Number(a[p.key]) : p.def;
      if (p.choices) v = p.choices.indexOf(v) >= 0 ? v : p.def;
      else { v = Math.max(p.min, Math.min(p.max, v)); if (p.int) v = Math.round(v); }
      out[p.key] = v;
    });
    return out;
  }

  // Các phiên thỏa MỌI điều kiện trong list [{ id, args }], cách nhau ≥ gap phiên (mỗi đợt chỉ tính phiên đầu).
  function find(P, list, gap) {
    const cs = list.map(function (x) { const c = cond(x.id); return c && { c: c, a: cleanArgs(c, x.args) }; }).filter(Boolean);
    const out = [];
    if (!cs.length) return out;
    let last = -1e9;
    for (let i = 1; i < P.n; i++) {
      if (i - last < (gap || 1)) continue;
      if (cs.every(function (x) { return x.c.test(P, i, x.a); })) { out.push(i); last = i; }
    }
    return out;
  }

  // ---------- Thống kê sau sự kiện ----------
  function stats(xs) {
    const n = xs.length;
    if (!n) return null;
    const s = xs.slice().sort(function (a, b) { return a - b; }), mean = xs.reduce(function (a, b) { return a + b; }, 0) / n;
    const sd = n > 1 ? Math.sqrt(xs.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (n - 1)) : 0;
    const q = function (p) { const k = (n - 1) * p, f = Math.floor(k); return s[f] + (s[Math.min(n - 1, f + 1)] - s[f]) * (k - f); };
    return { n: n, mean: mean, sd: sd, median: q(0.5), p10: q(0.1), p25: q(0.25), p75: q(0.75), p90: q(0.9), min: s[0], max: s[n - 1], win: xs.filter(function (x) { return x > 0; }).length / n };
  }

  // → { rows: [{ h, ev (stats), base (stats mọi phiên), diff, t, sig }], path (từ −before … after so với giá phiên sự kiện), events [{ i, day, close, fwd: { h: v } }] }
  // sig: |t| > 2 và n ≥ 10. Phiên chưa đủ h phiên phía sau thì bỏ khỏi mốc đó.
  function study(P, idx, o) {
    o = o || {};
    const before = o.before || 20, after = o.after || 60, c = P.c, start = o.start || 0;
    const rows = HORIZONS.map(function (h) {
      const ev = [], base = [];
      idx.forEach(function (i) { if (i + h < P.n) ev.push(c[i + h] / c[i] - 1); });
      for (let i = start; i + h < P.n; i++) base.push(c[i + h] / c[i] - 1);
      const e = stats(ev), b = stats(base);
      const t = e && b && e.n > 1 && e.sd > 0 ? (e.mean - b.mean) / (e.sd / Math.sqrt(e.n)) : null;
      return { h: h, ev: e, base: b, diff: e && b ? e.mean - b.mean : null, t: t, sig: t != null && Math.abs(t) > 2 && e.n >= 10 };
    });
    const path = [];
    for (let k = -before; k <= after; k++) {
      const xs = [];
      idx.forEach(function (i) { if (i + k >= 0 && i + k < P.n) xs.push(c[i + k] / c[i] - 1); });
      const s = xs.length >= Math.max(3, idx.length * 0.5) ? stats(xs) : null;
      path.push({ k: k, s: s });
    }
    // Đường của ngày bất kỳ (trung bình) để so.
    const avg = rows.map(function (r) { return [r.h, r.base ? r.base.mean : null]; });
    return { rows: rows, path: path, baseline: avg, events: idx.map(function (i) { const f = {}; HORIZONS.forEach(function (h) { f[h] = i + h < P.n ? c[i + h] / c[i] - 1 : null; }); return { i: i, day: Math.floor(P.bars[i].time / 86400), close: c[i], fwd: f }; }) };
  }

  // ---------- Giai đoạn giống nhất ----------
  function logs(bars) { const out = new Float64Array(bars.length); for (let i = 0; i < bars.length; i++) out[i] = Math.log(bars[i].close); return out; }
  // Khoảng cách giữa cửa sổ a[ea − len + 1 … ea] và b[eb − len + 1 … eb]: độ lệch trung bình bình phương của hai đường log giá đã trừ trung bình,
  // chia cho độ lệch chuẩn của đường hiện tại (0 = trùng khít cả hình lẫn biên độ; ≥ 1 = khác hẳn).
  function windowOf(L, end, len) {
    const w = new Float64Array(len);
    let m = 0;
    for (let k = 0; k < len; k++) { w[k] = L[end - len + 1 + k]; m += w[k]; }
    m /= len;
    let s = 0;
    for (let k = 0; k < len; k++) { w[k] -= m; s += w[k] * w[k]; }
    return { w: w, sd: Math.sqrt(s / len) };
  }
  function scan(cur, L, len, lastEnd) {
    const d = new Float64Array(L.length).fill(Infinity);
    let sum = 0;
    for (let i = 0; i < L.length; i++) {
      sum += L[i];
      if (i >= len) sum -= L[i - len];
      if (i < len - 1 || i > lastEnd) continue;
      const m = sum / len, o = i - len + 1;
      let s = 0;
      for (let k = 0; k < len; k++) { const x = L[o + k] - m - cur.w[k]; s += x * x; }
      d[i] = Math.sqrt(s / len) / (cur.sd || 1e-9);
    }
    return d;
  }
  // Chọn k điểm nhỏ nhất, không chồng nhau (cách ≥ gap).
  function top(d, k, gap) {
    const idx = [], out = [];
    for (let i = 0; i < d.length; i++) if (isFinite(d[i])) idx.push(i);
    idx.sort(function (a, b) { return d[a] - d[b]; });
    for (let q = 0; q < idx.length && out.length < k; q++) if (out.every(function (x) { return Math.abs(x - idx[q]) >= gap; })) out.push(idx[q]);
    return out;
  }
  // sources: [{ symbol, bars }], cur: { symbol, bars }. o = { len, ahead, k }.
  // Cửa sổ ở chính mã phải kết thúc trước hiện tại ≥ ahead phiên (đã biết hết diễn biến sau đó).
  // → { matches: [{ symbol, from, to (ngày), dist, score 0…1, past: [log→%], next: [%] }], fan: [{ k, s }], base } | null
  function analog(cur, sources, o) {
    const len = o.len || 60, ahead = o.ahead || 40, k = o.k || 8;
    const LC = logs(cur.bars), n = LC.length;
    if (n < len + 20) return null;
    const w = windowOf(LC, n - 1, len);
    let all = [];
    sources.forEach(function (s) {
      const same = s.symbol === cur.symbol, L = same ? LC : logs(s.bars);
      if (L.length < len + ahead + 5) return;
      // Chính mã: cửa sổ quá khứ không được chồng lên đoạn hiện tại.
      const d = scan(w, L, len, same ? Math.min(L.length - 1 - ahead, L.length - 1 - len) : L.length - 1 - ahead);
      top(d, k, Math.round(len / 2)).forEach(function (e) { all.push({ s: s, L: L, end: e, dist: d[e] }); });
    });
    all.sort(function (a, b) { return a.dist - b.dist; });
    // Giữa các mã: không lấy quá 2 giai đoạn trùng thời gian (cùng một cơn sốt của cả thị trường).
    const pick = [];
    all.forEach(function (m) {
      if (pick.length >= k) return;
      const t = m.s.bars[m.end].time;
      if (pick.filter(function (x) { return Math.abs(x.s.bars[x.end].time - t) < len * 0.7 * 86400; }).length >= (sources.length > 1 ? 2 : 1)) return;
      pick.push(m);
    });
    if (!pick.length) return null;
    const matches = pick.map(function (m) {
      const p0 = m.L[m.end], past = [], next = [0];
      for (let j = 0; j < len; j++) past.push(Math.exp(m.L[m.end - len + 1 + j] - p0) - 1);
      for (let j = 1; j <= ahead; j++) next.push(Math.exp(m.L[m.end + j] - p0) - 1);
      return { symbol: m.s.symbol, from: Math.floor(m.s.bars[m.end - len + 1].time / 86400), to: Math.floor(m.s.bars[m.end].time / 86400), dist: m.dist, score: Math.max(0, 1 - m.dist), past: past, next: next };
    });
    const fan = [];
    for (let j = 0; j <= ahead; j++) fan.push({ k: j, s: stats(matches.map(function (m) { return m.next[j]; })) });
    const base = [];
    for (let i = 0; i + ahead < n; i++) base.push(Math.exp(LC[i + ahead] - LC[i]) - 1);
    const now = [];
    for (let j = 0; j < len; j++) now.push(Math.exp(LC[n - len + j] - LC[n - 1]) - 1);
    return { now: now, matches: matches, fan: fan, base: stats(base), len: len, ahead: ahead };
  }

  // Kiểm chứng: lùi về quá khứ, mỗi `step` phiên lại tìm giai đoạn giống nhất chỉ trong dữ liệu trước đó rồi so dấu trung vị dự báo với thực tế.
  // → { n, hit (đúng chiều), up (tỷ lệ kỳ tăng, tức là luôn đoán tăng), corr (tương quan dự báo – thực tế) } | null
  function validate(bars, o) {
    const len = o.len || 60, ahead = o.ahead || 40, k = o.k || 8, step = o.step || Math.max(5, Math.round(ahead / 2)), max = o.max || 60;
    const L = logs(bars), n = L.length, pr = [], ac = [];
    for (let e = n - 1 - ahead; e > len * 3 + ahead + 250 && pr.length < max; e -= step) {
      const w = windowOf(L, e, len);
      const d = scan(w, L.subarray(0, e + 1), len, e - Math.max(len, ahead));
      const m = top(d, k, Math.round(len / 2));
      if (m.length < 3) break;
      const f = m.map(function (i) { return L[i + ahead] - L[i]; }).sort(function (a, b) { return a - b; });
      pr.push(f.length % 2 ? f[f.length >> 1] : (f[f.length / 2 - 1] + f[f.length / 2]) / 2);
      ac.push(L[e + ahead] - L[e]);
    }
    if (pr.length < 15) return null;
    const N = pr.length, mp = pr.reduce(add, 0) / N, ma = ac.reduce(add, 0) / N;
    let a = 0, b = 0, c = 0, hit = 0, up = 0;
    for (let i = 0; i < N; i++) { a += (pr[i] - mp) * (ac[i] - ma); b += (pr[i] - mp) * (pr[i] - mp); c += (ac[i] - ma) * (ac[i] - ma); if ((pr[i] > 0) === (ac[i] > 0)) hit++; if (ac[i] > 0) up++; }
    return { n: N, hit: hit / N, up: up / N, corr: b > 0 && c > 0 ? a / Math.sqrt(b * c) : 0 };
  }
  function add(a, b) { return a + b; }

  // ---------- Đo gộp cả thị trường ----------
  // Cổ phiếu Việt Nam từ 5 tỷ đồng mỗi phiên, tham số mặc định của từng tình huống, mua giá mở cửa phiên sau, so mức chung cùng thời gian
  // (tests/strategy-audit.html?mode=lab, chạy 25/12/2026): [số lần, % hơn mức chung sau 20 phiên 2014–2021, từ 2022, số năm hơn / 13].
  const MARKET = { drop: [19418, -0.53, -0.29, 1], rise: [21334, 0.11, -0.20, 5], down: [4978, -1.33, 0.03, 3], up: [4958, 0.85, 0.73, 9], dd: [5674, -0.36, -1.09, 2], high: [6827, 1.21, 0.31, 11], low: [2381, -2.02, -0.61, 2],
    rsilo: [5159, -1.20, 0.17, 4], rsihi: [7804, 0.72, 0.42, 11], maup: [4977, -0.11, 0.28, 6], madn: [5455, -0.53, -0.03, 4], volup: [14060, -0.33, -0.37, 2], voldn: [7809, -0.23, -0.43, 3] };
  // list như find(); chỉ trả lời khi có đúng một tình huống với tham số mặc định. → { id, cls, head, text } | null
  function market(list) {
    const c = list && list.length === 1 && cond(list[0].id), x = c && MARKET[c.id];
    if (!x) return null;
    const a = cleanArgs(c, list[0].args); if (c.params.some(function (p) { return a[p.key] !== p.def; })) return null;
    const f = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',') + '%'; };
    const cls = x[1] < 0 && x[2] < 0 && x[3] <= 3 ? 'down' : x[1] > 0 && x[2] > 0 && x[3] >= 10 ? 'up' : 'ref';
    return { id: c.id, cls: cls, head: cls === 'down' ? 'Trên cả thị trường, mua lúc này thường kém.' : cls === 'up' ? 'Trên cả thị trường, mua lúc này hơn mức chung một chút.' : 'Trên cả thị trường, tình huống này không báo trước được gì rõ.',
      text: x[0].toLocaleString('vi-VN') + ' lần từ 2014: sau 20 phiên so mức chung ' + f(x[1]) + ' (2014–2021), ' + f(x[2]) + ' (từ 2022), hơn ở ' + x[3] + '/13 năm.' };
  }
  // Hai công cụ đoán chiều, đo cùng cách trên cổ phiếu Việt Nam.
  const TESTED = { season: 'Đo cả thị trường từ 2016: mã có tháng này hay tăng trong quá khứ không tăng hơn mã khác (hơn ở 5/10 năm). Chỉ nên xem để biết, đừng mua vì mùa vụ.',
    analog: 'Đo cả thị trường từ 2015: 8.865 lần đoán, đúng chiều 51%, gần như tung đồng xu. Chỉ nên xem để hình dung các khả năng, đừng mua vì hình giống.',
    channel: 'Đo cả thị trường từ 2017: mua ở vùng Rất rẻ không hơn mức chung (hơn ở 5/10 năm sau nửa năm), vùng Hơi đắt lại tốt nhất (8/10 năm). Từ 2022, vùng Rất đắt kém mức chung 2,2%.',
    pairs: 'Đo 11.283 lần lệch từ 2 trở lên ở các cặp cùng ngành từ 2014: sau 20 phiên, mã rẻ không đuổi kịp mà còn kém mã đắt 0,6%. Đừng mua chỉ vì mã đang rẻ hơn mã cùng ngành.' };

  VST.precedent = { OWN: OWN, MARKET: MARKET, market: market, TESTED: TESTED, HORIZONS: HORIZONS, CONDITIONS: CONDITIONS, cond: cond, cleanArgs: cleanArgs, prep: prep, find: find, stats: stats, study: study, analog: analog, validate: validate };
})(typeof window !== 'undefined' ? window : globalThis);
