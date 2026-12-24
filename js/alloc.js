// Phân bổ tài sản, hàm thuần (VST.alloc): giữ nhiều tài sản theo tỷ trọng mục tiêu, cân bằng lại theo lịch hoặc theo ngưỡng lệch, trên lưới 7 ngày.
// series: [{ id, p: [giá ở mỗi mốc], ask }], w: tỷ trọng (tổng = 1). ask (tùy chọn, vàng miếng SJC) = giá phải trả lúc mua, p = giá bán lại được:
// tài sản này chịu chênh lệch ask / p ở mọi lần mua (kể cả lần đầu) thay cho phí. Kiểm thử: node tests/alloc.test.js.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const RULES = [
    { id: 'none', label: 'Mua rồi để yên', every: 0 }, { id: 'year', label: 'Mỗi năm', every: 52 }, { id: 'half', label: '6 tháng', every: 26 },
    { id: 'quarter', label: 'Mỗi quý', every: 13 }, { id: 'month', label: 'Mỗi tháng', every: 4 }, { id: 'band', label: 'Khi lệch quá 5 điểm %', every: 0, band: 0.05 },
  ];
  function rule(id) { return RULES.filter(function (r) { return r.id === id; })[0] || RULES[1]; }
  function norm(w) { const s = w.reduce(function (a, b) { return a + Math.max(0, b || 0); }, 0); return s > 0 ? w.map(function (x) { return Math.max(0, x || 0) / s; }) : w.map(function () { return 1 / w.length; }); }

  // Bỏ vào 1 đồng ở mốc đầu → { curve (giá trị bán lại được; mốc đầu = 1, thấp hơn 1 khi có tài sản hai giá), weights cuối, n số lần cân bằng, turnover tổng giá trị mua bán so với danh mục, cost } ; fee: phí mỗi chiều.
  function simulate(series, w, o) {
    o = o || {};
    const r = rule(o.rule), fee = o.fee || 0, T = series[0].p.length, W = norm(w);
    const spread = function (i, t) { return series[i].ask ? series[i].ask[t] / series[i].p[t] : 1; };
    let v = W.map(function (x, i) { return x / spread(i, 0); });
    const curve = [v.some(function (x, i) { return x !== W[i]; }) ? v.reduce(function (a, b) { return a + b; }, 0) : 1], hist = [W.slice()];
    let n = 0, turn = 0, cost = 0;
    for (let t = 1; t < T; t++) {
      let tot = 0;
      for (let i = 0; i < v.length; i++) { v[i] *= series[i].p[t] / series[i].p[t - 1]; tot += v[i]; }
      let go = r.every && t % r.every === 0;
      if (r.band) go = v.some(function (x, i) { return Math.abs(x / tot - W[i]) > r.band; });
      hist.push(v.map(function (x) { return x / tot; }));
      if (go && t < T - 1) {
        let tr = 0, c = 0;
        for (let i = 0; i < v.length; i++) {
          const d = tot * W[i] - v[i];
          tr += Math.abs(d);
          c += series[i].ask ? Math.max(0, d) * (spread(i, t) - 1) : Math.abs(d) * fee;
        }
        tot -= c; cost += c; turn += tr / 2 / tot; n++;
        v = W.map(function (x) { return x * tot; });
      }
      curve.push(tot);
    }
    const last = v.reduce(function (a, b) { return a + b; }, 0);
    return { curve: curve, weights: v.map(function (x) { return x / last; }), hist: hist, n: n, turnover: turn, cost: cost };
  }

  // Chỉ số của một đường giá trị trên lưới 7 ngày. days: số ngày từ 1970 của từng mốc; base: số tiền đã bỏ ra (mặc định = mốc đầu).
  function stats(c, days, base) {
    const b0 = base || c[0], n = c.length, yrs = (days[n - 1] - days[0]) / 365.25;
    let pk = 0, dd = 0, m = 0, q = 0, at = 0, under = 0, longest = 0;
    for (let i = 0; i < n; i++) {
      if (c[i] >= pk) { pk = c[i]; at = i; } else { under = days[i] - days[at]; longest = Math.max(longest, under); }
      dd = Math.min(dd, c[i] / pk - 1);
      if (i) { const r = Math.log(c[i] / c[i - 1]); m += r; q += r * r; }
    }
    const k = n - 1;
    let worst = null;
    for (let i = 52; i < n; i++) { const r = c[i] / c[i - 52] - 1; if (!worst || r < worst.r) worst = { r: r, d: days[i] }; }
    return { total: c[n - 1] / b0 - 1, cagr: Math.pow(c[n - 1] / b0, 1 / yrs) - 1, vol: Math.sqrt(Math.max(0, q / k - m * m / k / k) * 52), dd: dd, worst: worst, under: longest, years: yrs };
  }

  // Đổi tỷ trọng tài sản thứ k từ 0 tới 100%, phần còn lại chia theo tỷ lệ cũ.
  function sweep(series, w, k, days, o) {
    const W = norm(w), rest = W.reduce(function (a, x, i) { return a + (i === k ? 0 : x); }, 0), out = [];
    for (let s = 0; s <= 10; s++) {
      const x = s / 10, z = W.map(function (y, i) { return i === k ? x : rest > 0 ? y / rest * (1 - x) : (1 - x) / Math.max(1, W.length - 1); });
      out.push(Object.assign({ share: x }, stats(simulate(series, z, o).curve, days, 1)));
    }
    return out;
  }

  // Việc cần làm hôm nay: have = số tiền đang có từng tài sản, add = tiền mới bỏ vào → { total, rows: [{ now, target, trade }], drift }.
  // buyOnly: chỉ dùng tiền mới để mua phần thiếu, không bán.
  function orders(have, w, add, buyOnly) {
    const W = norm(w), H = have.map(function (x) { return Math.max(0, x || 0); }), sum = H.reduce(function (a, b) { return a + b; }, 0), tot = sum + Math.max(0, add || 0);
    if (!(tot > 0)) return null;
    let trade = W.map(function (x, i) { return x * tot - H[i]; });
    if (buyOnly) {
      const need = trade.map(function (x) { return Math.max(0, x); }), s = need.reduce(function (a, b) { return a + b; }, 0);
      trade = need.map(function (x) { return s > 0 ? x / s * Math.max(0, add || 0) : 0; });
    }
    return { total: tot, drift: sum > 0 ? Math.max.apply(null, H.map(function (x, i) { return Math.abs(x / sum - W[i]); })) : null,
      rows: H.map(function (x, i) { return { now: sum > 0 ? x / sum : 0, target: W[i], trade: trade[i], after: (x + trade[i]) / tot }; }) };
  }

  VST.alloc = { RULES: RULES, simulate: simulate, stats: stats, sweep: sweep, orders: orders, norm: norm };
})(typeof window !== 'undefined' ? window : globalThis);
