// Nến giả lập cho trang xem thử AI Art và cho phép đo trong Node. Cách đo nằm ở js/chart-auto-check.js.
(function (root) {
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  // Biến động từng cụm, có nhịp trôi ngắn (gần giống cổ phiếu).
  function sim(n, seed) {
    const r = rng(seed), g = () => { let s = 0; for (let k = 0; k < 6; k++) s += r(); return (s - 3) * 1.41; };
    const bars = []; let p = 20 + 40 * r(), vol = 0.018, mu = 0;
    for (let i = 0; i < n; i++) {
      if (r() < 0.02) mu = (r() - 0.48) * 0.008;
      vol = 0.9 * vol + 0.1 * 0.018 * (0.5 + 1.2 * r());
      const o = p * (1 + g() * vol * 0.25);
      let hi = o, lo = o, c = o;
      for (let q = 0; q < 8; q++) { c *= 1 + mu / 8 + g() * vol / 2.83; hi = Math.max(hi, c); lo = Math.min(lo, c); }
      bars.push({ timestamp: Date.UTC(2020, 0, 1) + i * 86400000, open: o, high: hi, low: lo, close: c, volume: Math.round(1e6 * (0.4 + r()) * (1 + 20 * Math.abs(c / p - 1))) });
      p = c;
    }
    return bars;
  }
  const api = { sim: sim, rng: rng };
  root.AIART_EVAL = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
