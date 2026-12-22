// Thống kê trong phiên và qua đêm, hàm thuần (VST.sessionStats).
// daily: nến ngày { time, open, high, low, close }; intra: nến phút cùng dạng + volume. off = độ lệch múi giờ (giây) để chia ngày và giờ trong ngày.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400;
  function mean(x) { return x.length ? x.reduce(function (a, b) { return a + b; }, 0) / x.length : null; }
  function basic(x) {
    if (!x.length) return null;
    const m = mean(x), s = x.slice().sort(function (a, b) { return a - b; }), sd = x.length > 1 ? Math.sqrt(x.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (x.length - 1)) : 0;
    return { n: x.length, mean: m, median: s[x.length >> 1], sd: sd, win: x.filter(function (v) { return v > 0; }).length / x.length, t: sd > 0 ? m / (sd / Math.sqrt(x.length)) : 0 };
  }

  // Nến ngày có giá mở cửa thật không (nguồn chỉ có giá đóng thì open = close mọi phiên).
  function hasOpen(daily) { return daily.filter(function (b) { return b.open !== b.close; }).length > daily.length * 0.5 && daily.some(function (b, i) { return i && b.open !== daily[i - 1].close; }); }

  // Tách lãi mỗi ngày thành qua đêm (đóng cửa hôm trước → mở cửa) và trong phiên (mở cửa → đóng cửa).
  function overnight(daily, off) {
    const on = [], id = [], curve = [];
    let a = 1, b = 1;
    for (let i = 1; i < daily.length; i++) {
      const p = daily[i - 1].close, o = daily[i].open, c = daily[i].close;
      if (!(p > 0 && o > 0 && c > 0)) continue;
      const x = o / p - 1, y = c / o - 1;
      on.push(x); id.push(y); a *= 1 + x; b *= 1 + y;
      curve.push([Math.floor((daily[i].time + (off || 0)) / DAY), a - 1, b - 1, a * b - 1]);
    }
    return { overnight: basic(on), intraday: basic(id), totalOn: a - 1, totalId: b - 1, curve: curve };
  }

  // Khoảng trống lúc mở cửa: theo mức hở, tỷ lệ lấp trong ngày, lãi mở → đóng, lãi phiên sau.
  const GAPS = [[-Infinity, -0.02], [-0.02, -0.01], [-0.01, -0.003], [-0.003, 0.003], [0.003, 0.01], [0.01, 0.02], [0.02, Infinity]];
  function gaps(daily) {
    return GAPS.map(function (g) {
      const fill = [], oc = [], next = [];
      for (let i = 1; i < daily.length; i++) {
        const p = daily[i - 1].close, d = daily[i], x = d.open / p - 1;
        if (!(x >= g[0] && x < g[1])) continue;
        fill.push(x >= 0 ? d.low <= p : d.high >= p);
        oc.push(d.close / d.open - 1);
        if (i + 1 < daily.length) next.push(daily[i + 1].close / d.close - 1);
      }
      return { lo: g[0], hi: g[1], n: oc.length, fill: oc.length ? fill.filter(Boolean).length / fill.length : null, oc: basic(oc), next: basic(next) };
    });
  }

  // Độ lệch giờ New York (giây): giờ mùa hè từ Chủ nhật thứ hai tháng 3 đến Chủ nhật đầu tháng 11.
  function newYork(t) {
    const y = new Date(t * 1000).getUTCFullYear();
    const sun = function (m, k) { const w = new Date(Date.UTC(y, m, 1)).getUTCDay(); return Date.UTC(y, m, 1 + (7 - w) % 7 + (k - 1) * 7) / 1000; };
    return t >= sun(2, 2) + 7 * 3600 && t < sun(10, 1) + 6 * 3600 ? -4 * 3600 : -5 * 3600;
  }

  // Gom nến phút theo ngày: [{ day, bars: [{ slot (phút trong ngày), … }] }].
  function days(intra, off) {
    const out = [];
    let cur = null;
    intra.forEach(function (b) {
      const t = b.time + (typeof off === 'function' ? off(b.time) : off || 0), d = Math.floor(t / DAY), m = Math.round((t - d * DAY) / 60);
      if (!cur || cur.day !== d) { cur = { day: d, bars: [] }; out.push(cur); }
      cur.bars.push({ slot: m, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 });
    });
    return out;
  }

  // Theo từng khung giờ: lợi suất TB, tỷ lệ tăng, biên độ, tỷ trọng khối lượng, đường đi trung bình trong ngày (so với giá mở cửa),
  // khung giờ hay đặt đỉnh / đáy ngày, và khung giờ đầu có báo trước phần còn lại không.
  // Ngày có ít hơn 60% số nến của ngày thường thì bỏ. o = { off, firstMin (số phút đầu, mặc định 60) }.
  function profile(intra, o) {
    o = o || {};
    let ds = days(intra, o.off);
    if (ds.length < 10) return null;
    const cnt = ds.map(function (d) { return d.bars.length; }).sort(function (a, b) { return a - b; }), typ = cnt[cnt.length >> 1];
    ds = ds.filter(function (d) { return d.bars.length >= typ * 0.6; });
    // Khung giờ có mặt ở ít nhất nửa số ngày.
    const seen = {};
    ds.forEach(function (d) { d.bars.forEach(function (b) { seen[b.slot] = (seen[b.slot] || 0) + 1; }); });
    const slots = Object.keys(seen).map(Number).filter(function (s) { return seen[s] >= ds.length * 0.5; }).sort(function (a, b) { return a - b; });
    if (slots.length < 3) return null;
    const S = {}; slots.forEach(function (s) { S[s] = { r: [], rng: [], vol: [], path: [], hi: 0, lo: 0 }; });
    const first = [], rest = [], half = [];
    ds.forEach(function (d) {
      const b = d.bars, o0 = b[0].open, tot = b.reduce(function (a, x) { return a + x.volume; }, 0);
      let hi = 0, lo = 0, prev = o0, fEnd = null;
      b.forEach(function (x, i) {
        if (x.high > b[hi].high) hi = i;
        if (x.low < b[lo].low) lo = i;
        const z = S[x.slot];
        if (z) { z.r.push(x.close / prev - 1); z.rng.push(x.high / x.low - 1); if (tot > 0) z.vol.push(x.volume / tot); z.path.push(x.close / o0 - 1); }
        prev = x.close;
        if (x.slot < b[0].slot + (o.firstMin || 60)) fEnd = x.close;
      });
      if (S[b[hi].slot]) S[b[hi].slot].hi++;
      if (S[b[lo].slot]) S[b[lo].slot].lo++;
      const end = b[b.length - 1].close;
      if (fEnd && b.length > 4) { first.push(fEnd / o0 - 1); rest.push(end / fEnd - 1); }
      half.push(end / o0 - 1);
    });
    const n = ds.length;
    const rows = slots.map(function (s) { const z = S[s]; return { slot: s, r: basic(z.r), range: mean(z.rng), vol: z.vol.length ? mean(z.vol) : null, path: mean(z.path), hi: z.hi / n, lo: z.lo / n }; });
    let same = 0, k = 0;
    first.forEach(function (x, i) { if (x !== 0 && rest[i] !== 0) { k++; if ((x > 0) === (rest[i] > 0)) same++; } });
    return { days: n, from: ds[0].day, to: ds[n - 1].day, rows: rows, day: basic(half), first: { n: first.length, corr: corr(first, rest), same: k ? same / k : null, upRest: basic(rest.filter(function (x, i) { return first[i] > 0; })), downRest: basic(rest.filter(function (x, i) { return first[i] < 0; })) } };
  }
  function corr(x, y) {
    const n = x.length;
    if (n < 10) return null;
    const a = mean(x), b = mean(y);
    let p = 0, q = 0, r = 0;
    for (let i = 0; i < n; i++) { p += (x[i] - a) * (y[i] - b); q += (x[i] - a) * (x[i] - a); r += (y[i] - b) * (y[i] - b); }
    return q > 0 && r > 0 ? p / Math.sqrt(q * r) : 0;
  }
  function hhmm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }

  VST.sessionStats = { hasOpen: hasOpen, overnight: overnight, gaps: gaps, days: days, profile: profile, newYork: newYork, hhmm: hhmm, GAPS: GAPS };
})(typeof window !== 'undefined' ? window : globalThis);
