// Dữ liệu giả cho trang xem thử Nhật ký lệnh: thay đăng nhập và nguồn giá bằng số sinh ngẫu nhiên, ghi sẵn n lệnh mẫu vào localStorage (đã thay bằng bộ nhớ tạm).
// Dùng ở tests/journal-preview.html (nhúng vào trang) và tests/journal-page.test.js.
var JOURNAL_SAMPLE = function (n) {
  VST.auth.guard = function () { document.documentElement.classList.remove('auth-checking'); return Promise.resolve({ user: { id: 'x' }, profile: { role: 'user', email: 'x', pages: [] } }); };
  VST.auth.mountUserBar = function () {};
  VST.SsiBoardFeed = null;
  const J = VST.journal, SYMS = ['HPG', 'FPT', 'MWG', 'SSI', 'VCB', 'DGC', 'VHM', 'PVS', 'KBC', 'GMD'];
  function rng(seed) { let s = seed; return function () { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const NOW = Math.floor((Date.now() + 7 * 3600000) / 86400000) * 86400, cache = {};
  function bars(sym) {
    if (cache[sym]) return cache[sym];
    const k = SYMS.indexOf(sym) + 1, r = rng(k * 97 + 5), out = [];
    let p = 18 + k * 7, drift = 0;
    for (let t = NOW - 760 * 86400; t <= NOW; t += 86400) {
      if (!J.isTradingDay(new Date(t * 1000).toISOString().slice(0, 10))) continue;
      if (r() < 0.06) drift = (r() - 0.48) * 0.014;
      const o = p * (1 + (r() - 0.5) * 0.008);
      p = Math.max(3, p * (1 + drift + (r() - 0.5) * 0.034));
      out.push({ time: t, open: o, high: Math.max(o, p) * (1 + r() * 0.008), low: Math.min(o, p) * (1 - r() * 0.008), close: p, volume: Math.round(1e6 * (0.5 + r())) });
    }
    return cache[sym] = out;
  }
  VST.VndirectSource.prototype.getHistoryBatch = function (list, tf) {
    const out = {}, from = NOW - (tf.days || 400) * 86400;
    list.forEach(function (s) { out[s] = SYMS.indexOf(s) >= 0 ? { bars: bars(s).filter(function (b) { return b.time >= from; }) } : { error: new Error('x') }; });
    return new Promise(function (ok) { setTimeout(function () { ok(out); }, 30); });
  };
  const r = rng(11), fills = [], day = function (b) { return new Date(b.time * 1000).toISOString().slice(0, 10); }, r2 = function (x) { return Math.round(x * 20) / 20; };
  const setups = ['Vượt đỉnh', 'Mua khi điều chỉnh về hỗ trợ', 'Theo xu hướng', 'Bắt đáy', 'Theo tin tức', ''], moods = ['calm', 'sure', 'fomo', 'greedy', 'revenge', ''], exits = ['stop', 'target', 'trail', 'fear', 'time', 'market'];
  const free = {};
  let at = 1;
  for (let i = 0; i < n; i++) {
    const s = SYMS[Math.floor(r() * SYMS.length)], b = bars(s), last = i >= n - 4;
    const a = last ? b.length - 3 - Math.floor(r() * 12) : 30 + Math.floor((b.length - 70) * i / n), hold = 2 + Math.floor(r() * r() * 40), z = Math.min(b.length - 2, a + hold);
    if (free[s] >= a) continue;
    free[s] = last ? 1e9 : z;
    const px = r2(b[a].close), qty = 100 * (5 + Math.floor(r() * 30)), noStop = r() < 0.3;
    fills.push({ side: 'B', sym: s, date: day(b[a]), price: px, qty: qty, at: at++, stop: noStop ? null : r2(px * 0.94), target: r() < 0.6 ? r2(px * 1.15) : null, setup: setups[Math.floor(r() * 6)], mood: moods[Math.floor(r() * 6)], reason: r() < 0.6 ? 'Giá lên khỏi nền ba tuần, khối lượng tăng (dữ liệu giả)' : '', note: r() < 0.15 ? 'Ghi chú mẫu' : '' });
    if (r() < 0.2 && z - a > 6) fills.push({ side: 'B', sym: s, date: day(b[a + 3]), price: r2(b[a + 3].close), qty: 500, at: at++ });
    if (last) continue;
    if (r() < 0.25 && z - a > 8) fills.push({ side: 'S', sym: s, date: day(b[a + 6]), price: r2(b[a + 6].close), qty: Math.floor(qty / 200) * 100, at: at++, exit: 'target' });
    const st = J.build(fills.filter(function (f) { return f.sym === s; }).map(J.cleanFill), J.DEF_SET).open[0];
    fills.push({ side: 'S', sym: s, date: day(b[z]), price: r2(b[z].close), qty: st ? st.qty : qty, at: at++, exit: exits[Math.floor(r() * 6)], mood: moods[Math.floor(r() * 6)] });
  }
  localStorage.setItem(J.KEY, JSON.stringify(J.clean({ fills: fills, setups: [], settings: { capital: n ? 500000000 : 0 } })));
};
if (typeof module !== 'undefined') module.exports = JOURNAL_SAMPLE;
