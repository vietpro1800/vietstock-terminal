// Kênh giá dài hạn, hàm thuần (VST.longChannel): đường xu hướng nhiều năm trên thang logarit và các dải lệch quanh nó, trên lưới 7 ngày.
//   exp   : log giá theo thời gian (tăng đều phần trăm mỗi năm) – hợp với chỉ số, cổ phiếu, vàng.
//   power : log giá theo log số ngày từ 3/1/2009 (ngày Bitcoin ra đời), đà tăng chậm dần – hay dùng cho Bitcoin.
// past() dùng đường xu hướng chỉ tính từ dữ liệu có tới từng thời điểm, nên không nhìn trước tương lai. Kiểm thử: node tests/long-channel.test.js.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const GENESIS = Math.floor(Date.UTC(2009, 0, 3) / 86400000);
  function dayOf(b) { return Math.floor((b.time + 7 * 3600) / 86400); }
  function weekly(bars) { const o = []; let k = null; bars.forEach(function (b) { if (!(b.close > 0)) return; const d = dayOf(b), w = Math.floor((d + 3) / 7); if (w === k) o[o.length - 1] = [d, b.close]; else { o.push([d, b.close]); k = w; } }); return o; }
  function X(mode) { return mode === 'power' ? function (d) { return Math.log(Math.max(1, d - GENESIS)); } : function (d) { return (d - 10000) / 365.25; }; }
  function qt(s, p) { const k = (s.length - 1) * p, f = Math.floor(k); return s[f] + (s[Math.min(s.length - 1, f + 1)] - s[f]) * (k - f); }
  const Q = [0.05, 0.25, 0.5, 0.75, 0.95];

  function fit(w, mode) {
    const x = X(mode), n = w.length;
    if (n < 100) return null;
    let sx = 0, sy = 0, xx = 0, xy = 0;
    w.forEach(function (p) { const a = x(p[0]), b = Math.log(p[1]); sx += a; sy += b; xx += a * a; xy += a * b; });
    const b = (n * xy - sx * sy) / (n * xx - sx * sx), a = (sy - b * sx) / n;
    const at = function (d) { return Math.exp(a + b * x(d)); };
    const res = w.map(function (p) { return Math.log(p[1] / at(p[0])); }), srt = res.slice().sort(function (p, q) { return p - q; });
    const my = sy / n, sst = w.reduce(function (s, p) { const v = Math.log(p[1]) - my; return s + v * v; }, 0), sse = res.reduce(function (s, v) { return s + v * v; }, 0);
    const last = w[n - 1], cur = res[n - 1], below = srt.filter(function (v) { return v < cur; }).length;
    // Thời gian nửa quãng đường về đường xu hướng (hồi quy phần lệch tuần sau theo tuần trước).
    let p1 = 0, p2 = 0; for (let i = 1; i < n; i++) { p1 += res[i] * res[i - 1]; p2 += res[i - 1] * res[i - 1]; }
    const phi = p2 > 0 ? p1 / p2 : 1;
    return { mode: mode, a: a, b: b, at: at, res: res, bands: Q.map(function (q) { return qt(srt, q); }), q: Q, r2: 1 - sse / sst, pct: below / n, dev: Math.exp(cur) - 1,
      growth: Math.pow(at(last[0] + 182) / at(last[0] - 183), 1) - 1, half: phi > 0 && phi < 1 ? Math.log(0.5) / Math.log(phi) * 7 : null, last: last };
  }

  // Vùng 0–4 theo phân vị: rất rẻ, hơi rẻ, quanh xu hướng, hơi đắt, rất đắt.
  function zone(p) { return p < 0.1 ? 0 : p < 0.35 ? 1 : p <= 0.65 ? 2 : p <= 0.9 ? 3 : 4; }

  // Kiểm chứng: từ sau minYears năm, mỗi tuần khớp lại xu hướng chỉ bằng dữ liệu cũ → vùng lúc đó → lợi suất ahead tuần sau.
  function past(w, mode, ahead, minYears) {
    const x = X(mode), n = w.length, start = Math.round((minYears || 5) * 52), H = ahead || 52, by = [0, 1, 2, 3, 4].map(function () { return []; }), all = [];
    let sx = 0, sy = 0, xx = 0, xy = 0;
    for (let i = 0; i < n; i++) {
      const a = x(w[i][0]), b = Math.log(w[i][1]); sx += a; sy += b; xx += a * a; xy += a * b;
      if (i < start || i + H >= n || (i - start) % 4) continue; // 4 tuần xét một lần cho nhẹ
      const m = i + 1, k = (m * xy - sx * sy) / (m * xx - sx * sx), c = (sy - k * sx) / m, cur = b - c - k * a;
      let below = 0; for (let j = 0; j <= i; j++) if (Math.log(w[j][1]) - c - k * x(w[j][0]) < cur) below++;
      const r = w[i + H][1] / w[i][1] - 1, z = zone(below / m);
      by[z].push(r); all.push({ d: w[i][0], z: z, p: below / m, r: r });
    }
    const S = function (v) { if (!v.length) return { n: 0 }; const s = v.slice().sort(function (p, q) { return p - q; }); return { n: v.length, mean: v.reduce(function (p, q) { return p + q; }, 0) / v.length, median: qt(s, 0.5), up: v.filter(function (q) { return q > 0; }).length / v.length, lo: s[0], hi: s[s.length - 1] }; };
    return { zones: by.map(S), all: S(all.map(function (q) { return q.r; })), points: all, years: all.length * 4 / 52 };
  }

  VST.longChannel = { weekly: weekly, fit: fit, past: past, zone: zone, GENESIS: GENESIS };
})(typeof window !== 'undefined' ? window : globalThis);
