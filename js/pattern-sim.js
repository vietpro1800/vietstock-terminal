// Chạy thử danh mục mua theo mẫu hình (VST.patternSim), hàm thuần; chạy trong Web Worker của trang Quét mẫu hình hoặc trong Node.
// Mô phỏng từng ngày trên cả danh sách mã với một túi tiền chung, cố làm giống mua bán thật:
//   - thấy tín hiệu lúc đóng cửa ngày D → mua giá MỞ CỬA phiên sau (cộng trượt giá), trần trắng bên bán thì không mua được;
//   - phí mua, phí bán, thuế bán; hàng về sau `settle` phiên mới được bán (chứng khoán VN T+2); sàn trắng bên mua thì không bán được;
//   - trong một phiên chạm cả cắt lỗ lẫn mục tiêu thì tính là cắt lỗ (giả định xấu hơn);
//   - tín hiệu nhiều hơn chỗ trống thì ưu tiên điểm cao (chỉ dùng hình dạng, khối lượng, xu hướng; không dùng thống kê cả thị trường
//     vì thống kê đó gồm cả tương lai của ngày đang xét).
//   - `adaptive`: mỗi 20 phiên chọn lại các mẫu từng hơn thị trường, CHỈ tính trên các lần đã có kết quả trước ngày chọn.
// items: [{ s: mã, d: cột số đã prepare / columns, events, val: GTGD TB20 từng phiên }] (VST.patterns.session giữ sẵn).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DEF = {
    ids: null, capital: 1e9, unit: 1000, maxPos: 8, hold: 20, exit: 'plan', fee: 0.0015, tax: 0.001, slip: 0.001, settle: 2, lot: 100,
    minValue: 0, minScore: 0, trend: false, adaptive: false, index: null, ppy: 250,
  };
  const dayOf = (t) => Math.floor((t + 25200) / 86400);

  function score(e) {
    let s = e.shape * 0.4, w = 0.4;
    if (e.vol != null) { s += e.vol * 0.33; w += 0.33; }
    if (e.trend != null) { s += e.trend * 0.27; w += 0.27; }
    return s / w;
  }

  // Lịch chung: các ngày có ít nhất 10% số mã giao dịch. Nhớ theo danh sách mã vì mỗi lần chạy thử dùng lại nhiều lượt.
  const cals = new WeakMap();
  function calendar(items) {
    const old = cals.get(items);
    if (old && old.size === items.length) return old;
    const cnt = new Map();
    items.forEach((x) => { for (let i = 0; i < x.d.n; i++) { const k = dayOf(x.d.t[i]); cnt.set(k, (cnt.get(k) || 0) + 1); } });
    const need = Math.max(1, items.length * 0.1);
    const days = Array.from(cnt.keys()).filter((k) => cnt.get(k) >= need).sort((a, b) => a - b);
    const cal = { size: items.length, days: days, at: new Map(days.map((k, i) => [k, i])) };
    cals.set(items, cal);
    return cal;
  }

  // Vị trí nến của ngày k trong một mã, -1 nếu không giao dịch.
  function find(d, k) {
    let a = 0, b = d.n - 1;
    while (a <= b) { const m = (a + b) >> 1, x = dayOf(d.t[m]); if (x === k) return m; if (x < k) a = m + 1; else b = m - 1; }
    return -1;
  }

  // Thay mã có tín hiệu bằng mã bất kỳ cùng ngày, cùng mức thanh khoản tối thiểu; cắt lỗ, mục tiêu giữ khoảng cách theo ATR.
  // Dùng để đo xem kết quả hơn việc chọn mã ngẫu nhiên bao nhiêu.
  function shuffled(items, g, day, c, rnd) {
    for (let z = 0; z < 25; z++) {
      const k = Math.floor(rnd() * items.length), x = items[k], i = find(x.d, day);
      if (i < 30 || (c.minValue && x.val && x.val[i] < c.minValue)) continue;
      const a = items[g.k].d, e = g.e, w = x.d.atr[i] / (a.atr[e.i] || 1);
      return { k: k, s: g.s, e: { id: e.id, i: i, stop: x.d.c[i] - (a.c[e.i] - e.stop) * w, target: x.d.c[i] + (e.target - a.c[e.i]) * w } };
    }
    return null;
  }

  function mulberry(a) {
    return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function run(items, o) {
    const P = VST.patterns;
    const c = Object.assign({}, DEF, o || {});
    const ids = c.ids ? new Set(c.ids) : null;
    const cal = calendar(items), days = cal.days, at = cal.at;
    const N = days.length;
    const empty = { trades: [], equity: [], days: [], metrics: null, byId: {}, open: [] };
    if (N < 60) return empty;

    // Tín hiệu báo tăng theo ngày.
    const sig = new Array(N);
    const all = []; // cho chế độ tự chọn mẫu: [ngày, id, phần hơn sau 10 phiên]
    const known = c.adaptive && c.picks ? c.picks : null; // kết quả chọn mẫu đã tính ở lượt chạy trước cùng dữ liệu
    const base = c.adaptive && !known ? baseline(items, at, N, c) : null;
    items.forEach(function (x, k) {
      x.events.forEach(function (e) {
        if (e.dir < 0 || (ids && !ids.has(e.id)) || (c.minValue && x.val && x.val[e.i] < c.minValue)) return;
        const j = at.get(dayOf(x.d.t[e.i]));
        if (j == null) return;
        const s = score(e);
        if (base) { const r = P.forward(x.d, e.i, 10); if (r != null && base[j] != null) all.push([j, e.id, r - base[j]]); }
        if (s < c.minScore) return;
        (sig[j] || (sig[j] = [])).push({ k: k, e: e, s: s });
      });
    });

    // Chỉ số: lọc xu hướng chung và đường so sánh. ixAt[j] = vị trí phiên chỉ số gần nhất không sau ngày j.
    let ix = null;
    if (c.index && c.index.c && c.index.c.length > 60) {
      const t = c.index.t, cl = c.index.c, ma = [];
      let s = 0;
      for (let i = 0; i < cl.length; i++) { s += cl[i]; if (i >= 50) s -= cl[i - 50]; ma.push(i >= 49 ? s / 50 : null); }
      const pos = new Int32Array(N).fill(-1);
      let q = -1;
      for (let j = 0; j < N; j++) { while (q + 1 < t.length && dayOf(t[q + 1]) <= days[j]) q++; pos[j] = q; }
      ix = { c: cl, ma: ma, pos: pos };
    }

    const rnd = c.shuffle ? mulberry(c.shuffle * 7919) : null;
    let cash = c.capital, chosen = null, chosenLog = [];
    const pos = []; // vị thế: { k, q, buy: giá vào, i0: chỉ số nến mua, cost, stop, target, id, last }
    const trades = [], equity = new Float64Array(N);
    let queue = [], invested = 0;
    const cur = items.map(() => 0); // con trỏ nến từng mã
    const barAt = function (k, j) { // chỉ số nến của mã k đúng ngày j, -1 nếu không giao dịch
      const d = items[k].d;
      let i = cur[k];
      while (i < d.n && dayOf(d.t[i]) < days[j]) i++;
      cur[k] = i;
      return i < d.n && dayOf(d.t[i]) === days[j] ? i : -1;
    };

    for (let j = 0; j < N; j++) {
      // 1. Mua đầu phiên theo tín hiệu tối qua.
      const eqPrev = j ? equity[j - 1] : c.capital;
      for (let z = 0; z < queue.length && pos.length < c.maxPos; z++) {
        const g = queue[z], x = items[g.k], i = barAt(g.k, j);
        if (i < 1 || pos.some((p) => p.k === g.k)) continue;
        const d = x.d, op = d.o[i];
        if (!(op > 0) || i !== g.e.i + 1) continue;
        if (d.hasOhlc && d.h[i] === d.l[i] && op > d.c[i - 1] * 1.02) continue;       // trần trắng bên bán
        const px = op * (1 + c.slip);
        if (px <= g.e.stop) continue;                                                // mở cửa đã thủng mức cắt lỗ
        const budget = Math.min(cash, eqPrev / c.maxPos);
        let q = budget / (px * c.unit * (1 + c.fee));
        q = c.lot > 0 ? Math.floor(q / c.lot) * c.lot : q;
        if (!(q > 0)) continue;
        const cost = q * px * c.unit * (1 + c.fee);
        cash -= cost;
        // Giá mở cửa khác giá lúc báo: giữ nguyên khoảng cách cắt lỗ, mục tiêu theo hình.
        pos.push({ k: g.k, q: q, buy: px, i0: i, j0: j, cost: cost, stop: g.e.stop, target: Math.max(g.e.target, px + (px - g.e.stop)), id: g.e.id, last: d.c[i], hi: d.h[i], s: g.s });
      }
      queue = [];
      // 2. Bán.
      for (let z = pos.length - 1; z >= 0; z--) {
        const p = pos[z], d = items[p.k].d, i = barAt(p.k, j);
        if (i < 0) continue;
        const held = i - p.i0;
        const lockedDown = d.hasOhlc && d.h[i] === d.l[i] && i > 0 && d.c[i] < d.c[i - 1] * 0.98;
        let px = null, why = '';
        if (held >= Math.max(c.settle, 0) && !(held === 0) && !lockedDown) {
          const stop = c.exit === 'trail' ? Math.max(p.stop, p.hi - 3 * p.atr0) : p.stop;
          if (c.exit !== 'time' && d.l[i] <= stop) { px = Math.min(d.o[i], stop); why = c.exit === 'trail' && stop > p.stop ? 'trail' : 'stop'; }
          else if (c.exit === 'plan' && d.h[i] >= p.target) { px = Math.max(d.o[i], p.target); why = 'target'; }
          else if (held >= c.hold) { px = d.c[i]; why = 'time'; }
        }
        p.last = d.c[i];
        if (p.atr0 == null) p.atr0 = d.atr ? d.atr[p.i0] : p.buy * 0.03;
        p.hi = Math.max(p.hi, d.h[i]);
        if (px == null) continue;
        px *= 1 - c.slip;
        const got = p.q * px * c.unit * (1 - c.fee - c.tax);
        cash += got;
        trades.push({ s: items[p.k].s, id: p.id, t0: d.t[p.i0], t1: d.t[i], buy: p.buy, sell: px, pnl: got - p.cost, ret: got / p.cost - 1, held: held, why: why });
        pos.splice(z, 1);
      }
      // 3. Giá trị cuối ngày.
      let v = cash;
      pos.forEach((p) => { v += p.q * p.last * c.unit; });
      equity[j] = v;
      invested += v > 0 ? 1 - cash / v : 0;
      // 4. Chọn mẫu (tự chọn) và xếp hàng mua cho phiên sau.
      if (c.adaptive && j % 20 === 0) { chosen = known ? new Set((known[j / 20] || {}).ids || []) : pick(all, j - 11, ids); chosenLog.push({ day: days[j], ids: Array.from(chosen) }); }
      const list = sig[j];
      if (!list) continue;
      if (c.trend && ix) { const q = ix.pos[j]; if (q < 0 || ix.ma[q] == null || ix.c[q] < ix.ma[q]) continue; }
      queue = list.filter((g) => !chosen || chosen.has(g.e.id)).sort((a, b) => b.s - a.s || (items[b.k].val ? items[b.k].val[b.e.i] - items[a.k].val[a.e.i] : 0)).slice(0, c.maxPos * 3);
      if (rnd) queue = queue.map((g) => shuffled(items, g, days[j], c, rnd)).filter(Boolean);
    }

    const eq = Array.from(equity);
    // Mốc so sánh: chỉ số; và trung bình đều mọi mã đủ thanh khoản (mua đại cả thị trường).
    const bench = ix ? eq.map((_, j) => (ix.pos[j] >= 0 ? ix.c[ix.pos[j]] : null)) : null;
    let b0 = null;
    if (bench) { b0 = bench.find((v) => v != null); }
    const byId = {};
    trades.forEach(function (t) {
      const q = byId[t.id] || (byId[t.id] = { n: 0, win: 0, pnl: 0, sum: 0 });
      q.n++; if (t.pnl > 0) q.win++; q.pnl += t.pnl; q.sum += t.ret;
    });
    return {
      days: days, equity: eq, bench: bench ? bench.map((v) => (v == null ? null : (v / b0) * c.capital)) : null,
      trades: trades, byId: byId, chosen: chosenLog, metrics: metrics(eq, trades, c, invested / N, bench),
      open: pos.map((p) => ({ s: items[p.k].s, id: p.id, t0: items[p.k].d.t[p.i0], buy: p.buy, last: p.last, stop: p.stop, target: p.target, ret: p.last / p.buy - 1, held: items[p.k].d.n - 1 - p.i0 })),
    };
  }

  // Lợi nhuận 10 phiên trung bình mọi mã (đủ thanh khoản) theo ngày mua.
  function baseline(items, at, N, c) {
    const P = VST.patterns, s = new Float64Array(N), n = new Float64Array(N);
    items.forEach(function (x) {
      for (let i = 30; i < x.d.n - 10; i++) {
        if (c.minValue && x.val && x.val[i] < c.minValue) continue;
        const j = at.get(dayOf(x.d.t[i])), r = j == null ? null : P.forward(x.d, i, 10);
        if (r != null) { s[j] += r; n[j]++; }
      }
    });
    return Array.from(s, (v, j) => (n[j] ? v / n[j] : null));
  }

  // Mẫu từng hơn thị trường tính tới ngày `upto` (kết quả đã biết): ≥ 20 lần, ≥ 8 ngày, t ≥ 1. Chưa đủ dữ liệu thì chưa mua gì.
  function pick(all, upto, ids) {
    const per = {};
    all.forEach(function (x) {
      if (x[0] > upto) return;
      const m = per[x[1]] || (per[x[1]] = new Map()), g = m.get(x[0]);
      if (g) { g[0] += x[2]; g[1]++; } else m.set(x[0], [x[2], 1]);
    });
    const out = new Set();
    Object.keys(per).forEach(function (id) {
      if (ids && !ids.has(id)) return;
      let n = 0;
      const v = [];
      per[id].forEach((g) => { v.push(g[0] / g[1]); n += g[1]; });
      if (n < 20 || v.length < 8) return;
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (v.length - 1));
      if (mean > 0 && sd > 0 && mean / (sd / Math.sqrt(v.length)) / Math.SQRT2 >= 1) out.add(id);
    });
    return out;
  }

  function drawdown(eq) {
    let pk = -Infinity, dd = 0;
    eq.forEach((v) => { if (v == null) return; if (v > pk) pk = v; dd = Math.max(dd, 1 - v / pk); });
    return dd;
  }

  function metrics(eq, trades, c, exposure, bench) {
    const N = eq.length, years = N / c.ppy, total = eq[N - 1] / c.capital - 1;
    const r = [];
    for (let j = 1; j < N; j++) r.push(eq[j] / eq[j - 1] - 1);
    const mean = r.reduce((a, b) => a + b, 0) / r.length, sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, r.length - 1));
    const win = trades.filter((t) => t.pnl > 0), los = trades.filter((t) => t.pnl <= 0);
    const sum = (l) => l.reduce((a, t) => a + t.pnl, 0), avg = (l) => (l.length ? l.reduce((a, t) => a + t.ret, 0) / l.length : null);
    const b = bench ? bench.filter((v) => v != null) : null;
    return {
      total: total, cagr: years > 0.2 ? Math.pow(Math.max(1e-6, 1 + total), 1 / years) - 1 : null, dd: drawdown(eq), sharpe: sd > 0 ? (mean / sd) * Math.sqrt(c.ppy) : null,
      n: trades.length, winRate: trades.length ? win.length / trades.length : null, avgWin: avg(win), avgLoss: avg(los), pf: los.length && sum(los) < 0 ? sum(win) / -sum(los) : null,
      held: trades.length ? trades.reduce((a, t) => a + t.held, 0) / trades.length : null, exposure: exposure, end: eq[N - 1],
      halves: halves(eq, bench, c.capital), top5: top5(trades), bench: b && b.length ? b[b.length - 1] / b[0] - 1 : null, benchDd: b && b.length ? drawdown(b) : null,
    };
  }

  // Nửa đầu / nửa sau thời gian: [{ ret, bench }] để thấy kết quả có đều không.
  function halves(eq, bench, capital) {
    const N = eq.length, m = N >> 1;
    return [[0, m], [m, N - 1]].map(function (x) {
      const a = x[0] ? eq[x[0]] : capital, b0 = bench && bench[x[0]], b1 = bench && bench[x[1]];
      return { ret: eq[x[1]] / a - 1, bench: b0 && b1 ? b1 / b0 - 1 : null };
    });
  }

  // Phần lãi ròng đến từ 5 lệnh tốt nhất (> 1 = bỏ 5 lệnh đó đi thì lỗ).
  function top5(trades) {
    const net = trades.reduce((a, t) => a + t.pnl, 0);
    if (!(net > 0)) return null;
    return trades.map((t) => t.pnl).sort((a, b) => b - a).slice(0, 5).reduce((a, v) => a + v, 0) / net;
  }

  // Cùng thiết lập, đổi cách bán và bộ lọc chỉ số: để thấy kết quả có phụ thuộc vào đúng một luật may mắn không.
  function variants(items, cfg) {
    const out = [];
    (cfg.index ? [false, true] : [false]).forEach(function (trend) {
      ['plan', 'trail', 'time'].forEach(function (exit) {
        const r = run(items, Object.assign({}, cfg, { trend: trend, exit: exit })), m = r.metrics;
        out.push({ trend: trend, exit: exit, total: m ? m.total : null, dd: m ? m.dd : null, n: m ? m.n : 0, winRate: m ? m.winRate : null, pf: m ? m.pf : null });
      });
    });
    return out;
  }

  // Cùng ngày mua, cùng luật bán, nhưng mã chọn ngẫu nhiên, `n` lượt: { totals (tăng dần), beat: phần số lượt thua kết quả thật }.
  function luck(items, cfg, total, n) {
    const t = [];
    for (let i = 1; i <= (n || 20); i++) { const m = run(items, Object.assign({}, cfg, { shuffle: i })).metrics; if (m) t.push(m.total); }
    t.sort((a, b) => a - b);
    return t.length ? { totals: t, beat: t.filter((v) => v < total).length / t.length } : null;
  }

  // Lợi nhuận từng tháng: [{ ym: 'YYYY-MM', ret }].
  function monthly(days, eq, capital) {
    const out = [];
    let prev = capital, ym = null, last = capital;
    days.forEach(function (k, j) {
      const m = new Date(k * 86400000).toISOString().slice(0, 7);
      if (ym && m !== ym) { out.push({ ym: ym, ret: last / prev - 1 }); prev = last; }
      ym = m; last = eq[j];
    });
    if (ym) out.push({ ym: ym, ret: last / prev - 1 });
    return out;
  }

  VST.patternSim = { DEF: DEF, run: run, variants: variants, luck: luck, pick: pick, monthly: monthly, score: score };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.patternSim;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
