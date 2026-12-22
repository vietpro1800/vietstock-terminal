// Phòng phân tích – Mùa vụ (VST.season): thống kê lợi suất theo tháng, ngày trong tuần, đầu / cuối tháng, quanh sự kiện (Tết âm lịch,
// đáo hạn phái sinh, bảng lương Mỹ…). Hàm thuần, không DOM, không mạng. Kiểm thử: node tests/season.test.js.
//   toSeries(bars)          → [{ d (số ngày kể từ 1970 theo giờ VN), y, m (0–11), dom, wd (0 = Chủ nhật), c, r (lợi suất so với phiên trước) }]
//   excess(series, bench)   → như series nhưng r = lợi suất trừ lợi suất chỉ số cùng phiên (c dựng lại từ r), chỉ giữ phiên cả hai có
//   stats([số])             → { n, mean, median, up (tỷ lệ > 0), best, worst, sd, t, p } (p: kiểm định t hai phía "trung bình = 0")
//   monthly(series, nowDay) → { years, cells: { năm → [12 lợi suất | null] }, total: { năm → lợi suất }, live: { y, m } | null }
//   monthStats(table, opts) → 12 mục stats (bỏ tháng đang chạy dở)
//   weekday(series), turnOfMonth(series, k), events(series, ngày sự kiện, { before, after, traded }), yearPath(series, opts)
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600;
  const DAY = 86400;

  function dayOf(sec) { return Math.floor((sec + VN) / DAY); }
  function ymd(d) {
    const x = new Date(d * DAY * 1000);
    return { y: x.getUTCFullYear(), m: x.getUTCMonth(), dom: x.getUTCDate(), wd: x.getUTCDay() };
  }
  function dayFrom(y, m, dom) { return Math.round(Date.UTC(y, m, dom) / 1000 / DAY); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtDay(d) { const x = ymd(d); return pad(x.dom) + '/' + pad(x.m + 1) + '/' + x.y; }

  function toSeries(bars) {
    const out = [];
    let prev = null;
    (bars || []).forEach(function (b) {
      if (!(b.close > 0)) return;
      const d = dayOf(b.time);
      if (prev && prev.d === d) { prev.c = b.close; prev.r = out.length > 1 ? b.close / out[out.length - 2].c - 1 : null; return; }
      const x = ymd(d);
      const row = { d: d, y: x.y, m: x.m, dom: x.dom, wd: x.wd, c: b.close, r: prev ? b.close / prev.c - 1 : null };
      out.push(row);
      prev = row;
    });
    return out;
  }

  // Từ ngày d0 trở đi; giữ một phiên trước d0 làm gốc nên phiên đầu vẫn có lợi suất.
  function since(series, d0) {
    return series.filter(function (x) { return x.d >= d0; });
  }

  function excess(series, bench) {
    const by = {};
    bench.forEach(function (x) { by[x.d] = x; });
    const out = [];
    let pa = null, pb = null, c = 100;
    series.forEach(function (x) {
      const b = by[x.d];
      if (!b) return;
      const r = pa ? x.c / pa.c - b.c / pb.c : null;
      if (r != null) c *= 1 + r;
      out.push({ d: x.d, y: x.y, m: x.m, dom: x.dom, wd: x.wd, c: c, r: r });
      pa = x; pb = b;
    });
    return out;
  }

  // ---------- Thống kê ----------
  function lnGamma(x) {
    const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (let j = 0; j < 6; j++) s += g[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betacf(a, b, x) {
    const TINY = 1e-30;
    let c = 1, d = 1 - (a + b) * x / (a + 1);
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 3e-9) break;
    }
    return h;
  }
  function betai(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // Xác suất hai phía của phân phối t với df bậc tự do.
  function tTwoSided(t, df) { return df > 0 && isFinite(t) ? betai(df / 2, 0.5, df / (df + t * t)) : null; }

  function stats(list) {
    const v = list.filter(function (x) { return x != null && isFinite(x); });
    const n = v.length;
    if (!n) return { n: 0, mean: null, median: null, up: null, best: null, worst: null, sd: null, t: null, p: null };
    const mean = v.reduce(function (s, x) { return s + x; }, 0) / n;
    const s = v.slice().sort(function (a, b) { return a - b; });
    const sd = n > 1 ? Math.sqrt(v.reduce(function (a, x) { return a + (x - mean) * (x - mean); }, 0) / (n - 1)) : null;
    const t = sd > 0 ? mean / (sd / Math.sqrt(n)) : null;
    return {
      n: n, mean: mean, median: n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2,
      up: v.filter(function (x) { return x > 0; }).length / n, best: s[n - 1], worst: s[0], sd: sd, t: t, p: t == null ? null : tTwoSided(t, n - 1),
    };
  }

  // ---------- Theo tháng ----------
  // nowDay: ngày hôm nay (số ngày); tháng của phiên cuối coi là "đang chạy dở" nếu hôm nay vẫn trong tháng đó.
  function monthly(series, nowDay) {
    const cells = {}, total = {}, years = [];
    let live = null;
    if (!series.length) return { years: years, cells: cells, total: total, live: live };
    const ends = []; // phiên cuối mỗi tháng
    series.forEach(function (x, i) {
      const nx = series[i + 1];
      if (!nx || nx.m !== x.m || nx.y !== x.y) ends.push(x);
    });
    for (let i = 1; i < ends.length; i++) {
      const e = ends[i], p = ends[i - 1];
      if (!cells[e.y]) { cells[e.y] = new Array(12).fill(null); years.push(e.y); }
      // Thiếu cả tháng ở giữa (mã ngừng giao dịch) → không gán lợi suất nhiều tháng cho một tháng.
      if ((e.y * 12 + e.m) - (p.y * 12 + p.m) === 1) cells[e.y][e.m] = e.c / p.c - 1;
    }
    years.forEach(function (y) {
      const inY = ends.filter(function (e) { return e.y === y; });
      const last = inY[inY.length - 1];
      const before = ends.filter(function (e) { return e.y < y; });
      const base = before.length ? before[before.length - 1] : series[0];
      total[y] = last.c / base.c - 1;
    });
    const last = ends[ends.length - 1];
    if (nowDay != null) {
      const t = ymd(nowDay);
      if (t.y === last.y && t.m === last.m) live = { y: last.y, m: last.m };
    }
    return { years: years, cells: cells, total: total, live: live };
  }

  function monthStats(table, opts) {
    opts = opts || {};
    const out = [];
    for (let m = 0; m < 12; m++) {
      out.push(stats(table.years.filter(function (y) {
        return (opts.fromYear == null || y >= opts.fromYear) && !(table.live && table.live.y === y && table.live.m === m);
      }).map(function (y) { return table.cells[y][m]; })));
    }
    return out;
  }

  // ---------- Ngày trong tuần ----------
  function weekday(series) {
    const by = [[], [], [], [], [], [], []];
    series.forEach(function (x) { if (x.r != null) by[x.wd].push(x.r); });
    return by.map(stats);
  }

  // ---------- Đầu / cuối tháng: k phiên cuối tháng (−k … −1) và k phiên đầu tháng (1 … k) ----------
  function turnOfMonth(series, k) {
    const groups = {};
    for (let i = 1; i <= k; i++) { groups[-i] = []; groups[i] = []; }
    const rest = [];
    const months = [];
    let cur = null;
    series.forEach(function (x) {
      const key = x.y * 12 + x.m;
      if (!cur || cur.key !== key) { cur = { key: key, rows: [] }; months.push(cur); }
      cur.rows.push(x);
    });
    months.forEach(function (mo, mi) {
      const n = mo.rows.length;
      mo.rows.forEach(function (x, i) {
        if (x.r == null) return;
        const head = i + 1, tail = i - n; // tail: −1 = phiên cuối tháng
        // Tháng đầu / cuối chuỗi có thể không trọn: bỏ đầu tháng của tháng đầu và cuối tháng của tháng cuối.
        if (head <= k) { if (mi > 0) groups[head].push(x.r); } else if (-tail <= k) { if (mi < months.length - 1) groups[tail].push(x.r); } else rest.push(x.r);
      });
    });
    const out = [];
    for (let i = -k; i <= k; i++) if (i) out.push(Object.assign({ off: i }, stats(groups[i])));
    return { offsets: out, rest: stats(rest) };
  }

  // ---------- Quanh sự kiện ----------
  // days: số ngày của sự kiện (có thể là ngày nghỉ). Phiên gốc:
  //   traded = false (Tết): gốc = phiên cuối cùng TRƯỚC sự kiện, phiên +1 = phiên đầu tiên từ ngày sự kiện trở đi;
  //   traded = true (đáo hạn): phiên 0 = phiên đúng ngày sự kiện, ngày nghỉ thì lùi về phiên liền trước; gốc = phiên −1.
  // Mỗi sự kiện: path[k] = lợi suất cộng dồn so với giá đóng cửa phiên gốc, k từ −before đến +after (null nếu thiếu dữ liệu);
  //   pre = lợi suất before phiên trước gốc, post = lợi suất sau gốc đến +after, day0 = lợi suất đúng phiên 0 (traded).
  function events(series, days, opts) {
    const before = opts.before, after = opts.after, traded = !!opts.traded;
    const list = [];
    if (!series.length) return summarize([], before, after, traded);
    const first = series[0].d, last = series[series.length - 1].d;
    days.forEach(function (ev) {
      if (ev < first || ev > last + 40) return;
      let i = lowerBound(series, ev); // phiên đầu tiên có d ≥ ev
      let base; // chỉ số phiên gốc
      if (traded) {
        if (i >= series.length) return;
        if (series[i].d !== ev) i -= 1;
        if (i < 1) return;
        base = i - 1;
      } else {
        base = i - 1;
        if (base < 0) return;
        // Phiên cuối cách sự kiện quá xa (chuỗi dừng trước sự kiện) → bỏ.
        if (ev - series[base].d > 15) return;
      }
      const path = [];
      const b = series[base].c;
      for (let k = -before; k <= after; k++) {
        const j = traded ? base + 1 + k : base + k;
        path.push(j >= 0 && j < series.length ? series[j].c / b - 1 : null);
      }
      const at = function (k) { return path[k + before]; };
      const pre = at(-before) == null ? null : (traded ? 1 / (1 + at(-before)) * (1 + at(-1)) - 1 : 1 / (1 + at(-before)) - 1);
      list.push({ day: ev, base: series[base].d, path: path, pre: pre, post: at(after), day0: traded ? at(0) : null });
    });
    return summarize(list, before, after, traded);
  }
  function lowerBound(series, d) {
    let lo = 0, hi = series.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (series[mid].d < d) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function summarize(list, before, after, traded) {
    const avg = [], med = [], up = [];
    for (let k = 0; k <= before + after; k++) {
      const s = stats(list.map(function (e) { return e.path[k]; }));
      avg.push(s.mean); med.push(s.median); up.push(s.up);
    }
    return {
      before: before, after: after, traded: traded, list: list, avg: avg, median: med, up: up,
      pre: stats(list.map(function (e) { return e.pre; })), post: stats(list.map(function (e) { return e.post; })),
      day0: traded ? stats(list.map(function (e) { return e.day0; })) : null,
    };
  }

  // ---------- Danh sách ngày sự kiện ----------
  // Mùng 1 Tết (cần VST.marketClock: thuật toán lịch âm Hồ Ngọc Đức).
  function tetDays(y0, y1) {
    const mc = VST.marketClock && VST.marketClock._;
    const out = [];
    if (!mc) return out;
    for (let y = y0; y <= y1; y++) out.push(Math.round(mc.jdToMs(mc.lunarToJd(1, 1, y)) / 1000 / DAY));
    return out;
  }
  // Ngày thứ `wd` (0 = Chủ nhật) lần thứ `nth` của mỗi tháng.
  function nthWeekday(y0, y1, wd, nth) {
    const out = [];
    for (let y = y0; y <= y1; y++) {
      for (let m = 0; m < 12; m++) {
        const f = ymd(dayFrom(y, m, 1)).wd;
        out.push(dayFrom(y, m, 1 + ((wd - f + 7) % 7) + (nth - 1) * 7));
      }
    }
    return out;
  }
  // Các loại sự kiện theo thị trường (id = 'vn' | 'fx' | 'cr' | 'us').
  const EVENTS = [
    { id: 'tet', label: 'Tết Nguyên đán', markets: ['vn'], traded: false, before: 10, after: 10,
      days: function (a, b) { return tetDays(a, b); }, note: 'Phiên −1 là phiên trước phiên cuối năm, phiên +1 là phiên đầu tiên sau kỳ nghỉ.' },
    { id: 'expiry', label: 'Đáo hạn phái sinh VN30', markets: ['vn'], traded: true, before: 5, after: 5, from: '2017-08-10',
      days: function (a, b) { return nthWeekday(a, b, 4, 3); }, note: 'Thứ Năm tuần thứ ba mỗi tháng (ngày nghỉ thì lùi về phiên liền trước), tính từ khi có hợp đồng tương lai VN30 (8/2017).' },
    { id: 'opex', label: 'Đáo hạn quyền chọn Mỹ', markets: ['us'], traded: true, before: 5, after: 5,
      days: function (a, b) { return nthWeekday(a, b, 5, 3); }, note: 'Thứ Sáu tuần thứ ba mỗi tháng.' },
    { id: 'nfp', label: 'Bảng lương Mỹ (NFP)', markets: ['fx', 'us', 'cr'], traded: true, before: 5, after: 5,
      days: function (a, b) { return nthWeekday(a, b, 5, 1); }, note: 'Lấy thứ Sáu đầu tiên mỗi tháng; vài tháng công bố lệch sang ngày khác nên chỉ là gần đúng.' },
    { id: 'xmas', label: 'Giáng sinh, năm mới', markets: ['us', 'fx', 'cr'], traded: false, before: 5, after: 7,
      days: function (a, b) { const o = []; for (let y = a; y <= b; y++) o.push(dayFrom(y, 11, 25)); return o; }, note: 'Các phiên quanh ngày 25/12 ("Santa rally").' },
    { id: 'newyear', label: 'Đầu năm dương lịch', markets: ['vn'], traded: false, before: 5, after: 10,
      days: function (a, b) { const o = []; for (let y = a; y <= b; y++) o.push(dayFrom(y, 0, 1)); return o; }, note: 'Các phiên quanh ngày 1/1.' },
    { id: 'april', label: 'Nghỉ lễ 30/4', markets: ['vn'], traded: false, before: 10, after: 15,
      days: function (a, b) { const o = []; for (let y = a; y <= b; y++) o.push(dayFrom(y, 3, 30)); return o; }, note: 'Câu "Sell in May" của thị trường Việt Nam: các phiên trước và sau kỳ nghỉ 30/4 – 1/5.' },
  ];

  // ---------- Đường đi trung bình trong năm ----------
  // Mỗi năm: lợi suất cộng dồn từ phiên cuối năm trước theo ngày trong năm (1…366, giữ giá phiên gần nhất).
  // → { avg: [366], band: { lo, hi } (phân vị 25–75), cur: [366 | null], curYear, n }
  function yearPath(series, opts) {
    opts = opts || {};
    const by = {};
    series.forEach(function (x) { (by[x.y] = by[x.y] || []).push(x); });
    const ys = Object.keys(by).map(Number).sort(function (a, b) { return a - b; });
    const curYear = opts.curYear || ys[ys.length - 1];
    const paths = [];
    let cur = null;
    ys.forEach(function (y) {
      const prev = by[y - 1];
      if (!prev || (opts.fromYear != null && y < opts.fromYear)) return;
      const base = prev[prev.length - 1].c;
      const jan1 = dayFrom(y, 0, 1);
      const p = new Array(366).fill(null);
      let v = 0, i = 0;
      const rows = by[y];
      const end = rows[rows.length - 1].d - jan1;
      for (let k = 0; k < 366; k++) {
        while (i < rows.length && rows[i].d - jan1 <= k) { v = rows[i].c / base - 1; i++; }
        p[k] = y === curYear && k > end ? null : v;
      }
      if (y === curYear) cur = p; else paths.push(p);
    });
    const avg = [], lo = [], hi = [], med = [];
    for (let k = 0; k < 366; k++) {
      const v = paths.map(function (p) { return p[k]; }).sort(function (a, b) { return a - b; });
      avg.push(v.length ? v.reduce(function (s, x) { return s + x; }, 0) / v.length : null);
      med.push(quantile(v, 0.5)); lo.push(quantile(v, 0.25)); hi.push(quantile(v, 0.75));
    }
    return { avg: avg, median: med, lo: lo, hi: hi, cur: cur, curYear: curYear, n: paths.length };
  }
  function quantile(sorted, q) {
    if (!sorted.length) return null;
    const p = (sorted.length - 1) * q, i = Math.floor(p);
    return sorted[i] + (p - i) * ((sorted[i + 1] == null ? sorted[i] : sorted[i + 1]) - sorted[i]);
  }

  VST.season = {
    toSeries: toSeries, since: since, excess: excess, stats: stats, monthly: monthly, monthStats: monthStats, weekday: weekday,
    turnOfMonth: turnOfMonth, events: events, EVENTS: EVENTS, tetDays: tetDays, nthWeekday: nthWeekday, yearPath: yearPath,
    dayOf: dayOf, dayFrom: dayFrom, ymd: ymd, fmtDay: fmtDay, quantile: quantile, tTwoSided: tTwoSided, lowerBound: lowerBound,
  };
})(typeof window !== 'undefined' ? window : globalThis);
