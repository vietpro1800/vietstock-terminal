// Hồ sơ rủi ro của một mã, hàm thuần (VST.riskProfile): mức mất thường gặp (VaR), các đợt sụt giảm, biến động theo thời gian,
// vùng giá sắp tới bằng giả lập từ chính lịch sử của mã, ảnh hưởng của vài phiên lớn nhất.
// bars: nến ngày cũ → mới { time, high, low, close }. Lợi suất log trừ khi ghi khác; đầu ra cho người đọc là % thường.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const LAMBDA = 0.94;

  function rets(bars) { const out = []; for (let i = 1; i < bars.length; i++) out.push(Math.log(bars[i].close / bars[i - 1].close)); return out; }
  function sorted(x) { return x.slice().sort(function (a, b) { return a - b; }); }
  function qt(s, p) { const k = (s.length - 1) * p, f = Math.floor(k); return s[f] + (s[Math.min(s.length - 1, f + 1)] - s[f]) * (k - f); }
  function day(b) { return Math.floor(b.time / 86400); }

  // Mức mất không vượt quá trong (1 − p) số lần khi giữ h phiên, theo lịch sử (cửa sổ gối nhau). → { var, es (trung bình khi vượt), worst } số âm = mất.
  function varOf(bars, h, p) {
    const x = [];
    for (let i = h; i < bars.length; i++) x.push(bars[i].close / bars[i - h].close - 1);
    if (x.length < 100) return null;
    const s = sorted(x), v = qt(s, p), tail = s.filter(function (r) { return r <= v; });
    return { var: v, es: tail.reduce(function (a, b) { return a + b; }, 0) / tail.length, worst: s[0], best: s[s.length - 1] };
  }

  // Phân bố lợi suất ngày: trung bình, độ lệch, độ lệch hình (skew), đuôi dày (kurtosis dư), số phiên vượt 3 lần độ lệch chuẩn so với phân phối chuẩn.
  function shape(bars) {
    const r = rets(bars), n = r.length;
    if (n < 60) return null;
    const m = r.reduce(function (a, b) { return a + b; }, 0) / n;
    let s2 = 0, s3 = 0, s4 = 0;
    r.forEach(function (x) { const d = x - m; s2 += d * d; s3 += d * d * d; s4 += d * d * d * d; });
    const sd = Math.sqrt(s2 / n);
    return { n: n, mean: m, sd: sd, skew: s3 / n / Math.pow(sd, 3), kurt: s4 / n / Math.pow(sd, 4) - 3, big: r.filter(function (x) { return Math.abs(x - m) > 3 * sd; }).length, bigNormal: n * 0.0026998, up: r.filter(function (x) { return x > 0; }).length / n };
  }

  // Mức dưới đỉnh cao nhất trước đó mỗi phiên: [[ngày, −x]].
  function underwater(bars) { let p = 0; return bars.map(function (b) { p = Math.max(p, b.close); return [day(b), b.close / p - 1]; }); }
  // Các đợt sụt giảm ≥ min (0,1 = 10%), sâu nhất trước. end null = chưa về lại đỉnh. down / up = số phiên rơi / hồi.
  function drawdowns(bars, min) {
    const out = [];
    let pi = 0, ti = 0;
    const push = function (end) {
      const depth = bars[ti].close / bars[pi].close - 1;
      if (depth <= -(min || 0.1)) out.push({ peak: day(bars[pi]), trough: day(bars[ti]), end: end == null ? null : day(bars[end]), depth: depth, down: ti - pi, up: end == null ? null : end - ti, open: end == null, now: end == null ? bars[bars.length - 1].close / bars[pi].close - 1 : null });
    };
    for (let i = 1; i < bars.length; i++) {
      if (bars[i].close >= bars[pi].close) { if (ti > pi) push(i); pi = i; ti = i; } else if (bars[i].close < bars[ti].close || ti === pi) ti = i;
    }
    if (ti > pi) push(null);
    return out.sort(function (a, b) { return a.depth - b.depth; });
  }

  // Biến động năm hóa trượt n phiên: [[ngày, σ]].
  function volSeries(bars, n, ppy) {
    const r = rets(bars), out = [];
    let s = 0, q = 0;
    for (let i = 0; i < r.length; i++) {
      s += r[i]; q += r[i] * r[i];
      if (i >= n) { s -= r[i - n]; q -= r[i - n] * r[i - n]; }
      if (i >= n - 1) out.push([day(bars[i + 1]), Math.sqrt(Math.max(0, (q - s * s / n) / (n - 1)) * ppy)]);
    }
    return out;
  }
  // Nón biến động: với mỗi độ dài cửa sổ, mức hiện tại so với lịch sử của chính mã.
  function volCone(bars, ppy, list) {
    return (list || [10, 20, 60, 120, 250]).map(function (n) {
      const v = volSeries(bars, n, ppy).map(function (x) { return x[1]; });
      if (v.length < 60) return null;
      const s = sorted(v), last = v[v.length - 1];
      return { n: n, min: s[0], p25: qt(s, 0.25), med: qt(s, 0.5), p75: qt(s, 0.75), max: s[s.length - 1], last: last, rank: s.filter(function (x) { return x < last; }).length / s.length };
    }).filter(Boolean);
  }

  // Biến động có trọng số (gần đây nặng hơn): σ ngày dự báo cho phiên i dùng dữ liệu tới i − 1; phần tử cuối là cho phiên kế tiếp.
  function ewma(r) {
    const n = r.length, out = new Float64Array(n + 1), k = Math.min(30, n);
    let v = 0;
    for (let i = 0; i < k; i++) v += r[i] * r[i] / k;
    for (let i = 0; i < n; i++) { out[i] = Math.sqrt(v); v = LAMBDA * v + (1 - LAMBDA) * r[i] * r[i]; }
    out[n] = Math.sqrt(v);
    return out;
  }
  function rng(seed) { let s = seed | 0; return function () { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Vùng giá sắp tới: lấy ngẫu nhiên các phiên cũ đã chia cho biến động lúc đó, nhân với biến động hiện tại (cập nhật theo từng bước). Coi xu hướng = 0 (không đoán chiều).
  // o = { days, paths, target, stop, limit (biên độ ngày, vd 0,07) } → { q: { 5, 25, 50, 75, 95 } theo ngày (tỷ lệ so với giá), sigma, touch: { target, stop, targetFirst, stopFirst, neither } }
  function cone(bars, o) {
    o = o || {};
    const r = rets(bars), n = r.length, N = o.days || 20, M = o.paths || 3000;
    if (n < 120) return null;
    const sg = ewma(r), z = [];
    for (let i = 30; i < n; i++) if (sg[i] > 0) z.push(r[i] / sg[i]);
    // Chuẩn hóa: trung bình 0, phương sai 1.
    const m = z.reduce(function (a, b) { return a + b; }, 0) / z.length, sd = Math.sqrt(z.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / z.length);
    for (let i = 0; i < z.length; i++) z[i] = (z[i] - m) / sd;
    const rnd = rng(o.seed || 11), cols = [];
    for (let d = 0; d <= N; d++) cols.push(new Float64Array(M));
    const p0 = bars[bars.length - 1].close, tg = o.target > 0 ? Math.log(o.target / p0) : null, st = o.stop > 0 ? Math.log(o.stop / p0) : null;
    const cap = o.limit ? Math.log(1 + o.limit) : Infinity;
    // Mức biến động dài hạn: kéo dần về trung bình của chính mã để kỳ dài không bị kẹt ở mức hiện tại.
    const long = r.reduce(function (a, b) { return a + b * b; }, 0) / n;
    // Cổ phiếu Việt Nam: biên độ sàn làm giá đi tiếp cùng chiều nhiều phiên nên dải tính từng phiên độc lập bị hẹp. Đo 4.730 lần từ 2015 (mode=lab&part=cone):
    // dải 90% chỉ chứa 83%; nới quanh trung vị 1,3 lần (dải 50%: 1,1 lần) thì chứa 91% trước 2022 và 90% từ 2022. Nới dần theo số phiên, đủ mức từ phiên 20.
    const grow = function (d, w) { return o.wide ? 1 + (w - 1) * Math.min(1, (d - 1) / 19) : 1; };
    let hitT = 0, hitS = 0, fT = 0, fS = 0;
    for (let k = 0; k < M; k++) {
      let x = 0, v = sg[n] * sg[n], a = -1, b = -1;
      for (let d = 1; d <= N; d++) {
        const s = Math.sqrt(v), e = Math.max(-cap, Math.min(cap, z[Math.floor(rnd() * z.length)] * s));
        x += e - v / 2;
        v = 0.02 * long + 0.92 * v + 0.06 * e * e;
        cols[d][k] = x;
        const y = x * grow(d, 1.2);
        if (tg != null && a < 0 && (tg >= 0 ? y >= tg : y <= tg)) a = d;
        if (st != null && b < 0 && (st >= 0 ? y >= st : y <= st)) b = d;
      }
      if (a > 0) hitT++;
      if (b > 0) hitS++;
      if (a > 0 && (b < 0 || a < b)) fT++;
      if (b > 0 && (a < 0 || b < a)) fS++;
    }
    const q = {}; [5, 25, 50, 75, 95].forEach(function (p) { q[p] = []; });
    cols.forEach(function (c, d) { c.sort(); const m = c[Math.floor((M - 1) / 2)]; [5, 25, 50, 75, 95].forEach(function (p) { const w = d ? grow(d, p === 5 || p === 95 ? 1.3 : 1.1) : 1; q[p].push(Math.exp(m + (c[Math.floor((M - 1) * p / 100)] - m) * w) - 1); }); });
    return { days: N, q: q, sigma: sg[n], touch: { target: tg == null ? null : hitT / M, stop: st == null ? null : hitS / M, targetFirst: fT / M, stopFirst: fS / M, neither: 1 - (fT + fS) / M } };
  }

  // Kiểm chứng dải 90% của mức dao động 1 phiên: tỷ lệ phiên thực tế nằm trong dải dự báo hôm trước (mong đợi 90%).
  function coverage(bars) {
    const r = rets(bars), n = r.length;
    if (n < 400) return null;
    const sg = ewma(r), z = [];
    let inside = 0, tot = 0, lo = 0, hi = 0;
    for (let i = 30; i < n; i++) {
      const x = sg[i] > 0 ? r[i] / sg[i] : 0;
      if (z.length >= 250) {
        // Phân vị cập nhật mỗi 50 phiên để nhanh.
        if (tot % 50 === 0) { const s = sorted(z.slice(-1000)); lo = qt(s, 0.05); hi = qt(s, 0.95); }
        tot++;
        if (x >= lo && x <= hi) inside++;
      }
      z.push(x);
    }
    return tot > 100 ? { n: tot, rate: inside / tot } : null;
  }

  // Bỏ lỡ k phiên tăng mạnh nhất / tránh được k phiên giảm mạnh nhất thì tổng lãi còn bao nhiêu. → [{ k, best, worst }], all.
  function missing(bars, ks) {
    const r = rets(bars), s = sorted(r), all = r.reduce(function (a, b) { return a + b; }, 0), n = s.length;
    const sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    return { all: Math.exp(all) - 1, rows: (ks || [5, 10, 20, 30]).filter(function (k) { return k * 4 < n; }).map(function (k) { return { k: k, best: Math.exp(all - sum(s.slice(n - k))) - 1, worst: Math.exp(all - sum(s.slice(0, k))) - 1 }; }), years: (bars[bars.length - 1].time - bars[0].time) / (365.25 * 86400) };
  }

  VST.riskProfile = { rets: rets, varOf: varOf, shape: shape, underwater: underwater, drawdowns: drawdowns, volSeries: volSeries, volCone: volCone, ewma: ewma, cone: cone, coverage: coverage, missing: missing };
})(typeof window !== 'undefined' ? window : globalThis);
