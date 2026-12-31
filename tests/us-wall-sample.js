// Số TỰ CHẾ cho trang thị trường Mỹ (nguồn thật cần đăng nhập): dùng ở tests/wall-world.test.js và tests/overview-preview.html?page=us. Gọi US_WALL_SAMPLE(VST, mẫu SEC) sau khi nạp data.js, us-fund.js, trước khi trang chạy.
(function (root) {
  const DAY = 86400, BASE = { SPX: 6900, NASDAQ: 23500, NDXUS: 25600, DJI: 48200, RUT: 2500, VIXUS: 15, SOX: 7300 }, mem = {};
  const seed = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  function bars(s, days) {
    const end = Math.floor(Date.now() / 1000 / DAY) * DAY, n = days || 400;
    if (!mem[s]) {
      let h = seed(s), p = BASE[s] || 40 + h % 300, l = [], drift = s === 'VIXUS' ? 0 : (h % 9 - 2) / 1e4;
      const r = () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
      const m = seed('m'); let g = 0;
      for (let k = 1; k <= 1900; k++) {
        const t = end - k * DAY, d = new Date(t * 1000).getUTCDay(); if (d % 6 === 0) continue;
        g = Math.sin((t / DAY + m) / 17) * 0.004 + Math.sin(t / DAY * 7.3) * 0.006; const x = drift + g + r() * (BASE[s] ? 0.006 : 0.024), o = p / (1 + x);
        l.push({ time: t, open: o, high: Math.max(o, p) * 1.004, low: Math.min(o, p) * 0.996, close: p, volume: 1e6 * (1 + Math.abs(r()) * 4) }); p = o;
      }
      mem[s] = l.reverse();
    }
    return mem[s].filter((b) => b.time >= end - n * DAY);
  }
  root.US_WALL_SAMPLE = function (VST, sec) {
    const P = VST.UsSource.prototype, last = (s) => bars(s).slice(-1)[0].close, chg = (s) => (seed(s + 'd') % 600 - 260) / 1e4, one = (s) => ({ price: last(s) * (1 + chg(s) / (BASE[s] ? 4 : 1)), prev: last(s), at: Math.floor(Date.now() / 1000) - 60 });
    P.getHistory = (s, tf) => Promise.resolve(bars(s, tf.days));
    P.getHistoryBatch = (l, tf, step) => { if (step) step(l.length, l.length); return Promise.resolve(Object.fromEntries(l.map((s) => [s, { bars: bars(s, tf.days) }]))); };
    P.quotes = (l) => Promise.resolve(Object.fromEntries(l.map((s) => [s, one(s)])));
    P.screener = () => Promise.resolve({ at: Date.now(), rows: VST.usUniverse.stocks.map((x, i) => { const q = one(x[0]); return VST.UsSource.screenerRow([x[1], x[2], q.price, q.price - q.prev, (q.price / q.prev - 1) * 100, 1e6 + seed(x[0]) % 4e7, 4e12 / (i + 2), '', '']); }) });
    VST.UsFundSource.prototype.raw = (k, x) => { const d = sec[k + '|KO']; return x === 'KO' || x === 'AAPL' ? Promise.resolve({ d: d, at: Date.now() }) : Promise.reject(new Error('Không có hồ sơ mẫu')); };
  };
})(typeof module !== 'undefined' ? (module.exports = {}) : window);
