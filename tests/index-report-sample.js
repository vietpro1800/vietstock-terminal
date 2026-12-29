// Số giả lập cho báo cáo chỉ số: dùng ở tests/index-report.test.js (Node) và tests/index-report-preview.html (xem bố cục, không đăng nhập, không mạng).
(function (root) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const T0 = Date.UTC(2025, 2, 3) / 1000 - 7 * 3600, wave = (i) => Math.sin(i / 6) * 18 + Math.sin(i / 23) * 30;
  const mk = (len, f) => Array.from({ length: len }, (_, i) => { const c = f(i), o = f(Math.max(0, i - 1)), w = 0.006 * c; return { time: T0 + i * 86400, open: o, high: Math.max(o, c) + w, low: Math.min(o, c) - w, close: c, volume: 6e8 * (1 + 0.3 * Math.sin(i)) }; });
  const SHAPES = { up: mk(300, (i) => 1200 + i * 1.6 + wave(i)), down: mk(300, (i) => 1900 - i * 1.9 + wave(i)), rebound: mk(300, (i) => (i < 290 ? 1900 - i * 1.9 + wave(i) : 1349 + wave(289) + (i - 289) * 14)), pullback: mk(300, (i) => (i < 285 ? 1200 + i * 2 : 1770 - (i - 284) * 9)),
    recover: mk(300, (i) => (i < 240 ? 1800 - i * 2 : 1322 + (i - 240) * 7)), short: mk(120, (i) => 1500 + i * 2 + wave(i)) };
  const U = VST.universe, pick = VST.config.priceboard.groups[0].symbols.concat(U.all.filter((s, i) => U.info[s] && i % 4 === 0)).filter((s, i, a) => U.info[s] && a.indexOf(s) === i);
  function raw(code, bars, over) {
    const dates = bars.map((b) => VST.overview.dateKey(b.time)), day = dates[dates.length - 1], syms = {}, rows = {}, shares = {}, by = {};
    pick.forEach((s) => {
      let p = 10 + rnd() * 60; const beta = 0.5 + rnd(), c = bars.map((b, i) => (p *= i ? 1 + beta * (b.close / bars[i - 1].close - 1) + (rnd() - 0.5) * 0.03 : 1)), ex = U.info[s].exchange;
      syms[s] = { ex: ex, c: c }; rows[s] = { symbol: s, exchange: ex, ref: c[c.length - 2], close: c[c.length - 1], vol: 1e6, value: 1e10 * (1 + rnd() * 30) }; shares[s] = 1e8 * (1 + rnd() * 40); by[s] = { net: (rnd() - 0.5) * 2e11 };
    });
    const days = dates.slice(-5).map((d) => { const j = dates.indexOf(d), o = {}; pick.forEach((s) => { o[s] = { symbol: s, ref: syms[s].c[j - 1], close: syms[s].c[j], value: 1e10 }; }); return VST.sectorFlow.pack(d, o); });
    return Object.assign({ code: code, day: day, index: bars, snap: { date: day, rows: rows }, shares: shares, store: { dates: dates, syms: syms }, days: days, ftop: { date: day, by: by },
      val: { pe: dates.map((d, i) => ({ date: d, v: 12 + Math.sin(i / 40) * 2 })), pb: dates.map((d, i) => ({ date: d, v: 1.7 + Math.sin(i / 40) * 0.2 })) }, miss: [] }, over);
  }
  const NONE = { snap: null, shares: null, store: null, days: null, ftop: null, val: null, miss: ['snap', 'store', 'days', 'ftop', 'val'] };
  function report(code, shape, over) {
    const bars = SHAPES[shape], market = VST.indexReport.build(raw(code, bars, over));
    const r = VST.techReport.analyze(bars, { symbol: code === 'VNINDEX' ? 'VN-Index' : code, code: code, isIndex: true, name: 'Chỉ số', index: code === 'VNINDEX' ? null : bars, market: market, cfg: VST.config.powerrank.report, brand: Object.assign({}, VST.config.powerrank.report.brand, { disclaimer: null }),
      foreign: bars.slice(-10).map((b, i) => ({ time: b.time, net: (i % 3 - 1) * 3e11 })) });
    const html = VST.techReport.render(r, { kind: 'tech' });
    return { market: market, r: r, html: html, text: html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
  }
  // Thêm 10 năm nến VN-Index phía trước và P/E, P/B từng phiên, như số thật của web: report('VNINDEX', 'up', long10('up')); n = số phiên thêm phía trước.
  function long10(shape, n) {
    const last = SHAPES[shape], old = [];
    for (let k = n || 2500; k >= 1; k--) { const c = last[0].close * (1 - 0.2 * Math.sin(k / 300) * Math.min(1, k / 200)); old.push({ time: T0 - Math.round(k * 1.46) * 86400, open: c, high: c * 1.006, low: c * 0.994, close: c, volume: 5e8 }); }
    const index = old.concat(last).filter((x, i, l) => !i || x.time > l[i - 1].time), at = (f) => index.map((x, i) => ({ date: VST.overview.dateKey(x.time), v: f(i) }));
    return { index: index, val: { pe: at((i) => 15 + Math.sin(i / 260) * 4 + Math.sin(i / 17)), pb: at((i) => 2.2 + Math.sin(i / 260) * 0.5 + Math.sin(i / 17) * 0.1) } };
  }
  const out = { T0: T0, wave: wave, SHAPES: SHAPES, pick: pick, raw: raw, NONE: NONE, report: report, long10: long10 };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.IndexReportSample = out;
})(typeof window !== 'undefined' ? window : globalThis);
