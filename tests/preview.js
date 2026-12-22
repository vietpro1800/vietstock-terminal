// Số liệu giả lập cho tests/preview.html (lặp lại được, không phải giá thật).
(function () {
  const th = new URLSearchParams(location.search).get('theme');
  if (th) document.documentElement.dataset.theme = th;
  let seed = 11;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const nrm = () => (r() + r() + r() + r() - 2);
  const D = 330, dates = [];
  for (let t = Date.UTC(2026, 11, 22); dates.length < D; t -= 86400000) { const w = new Date(t).getUTCDay(); if (w && w < 6) dates.unshift(new Date(t).toISOString().slice(0, 10)); }
  const U = VST.universe, secs = U.sectors.map((s) => s.name || s.id);
  const mkt = dates.map((d, i) => nrm() * 0.012 + Math.sin(i / 23) * 0.002);
  const sec = {}; secs.forEach((s, k) => { sec[s] = dates.map((d, i) => nrm() * 0.008 + Math.sin(i / 9 + k) * 0.004); });
  const syms = {}, days = dates.slice(-20).map((d) => ({ date: d, s: {} }));
  let ix = 1500; const index = dates.map((d, i) => { ix *= 1 + mkt[i]; return { time: Date.parse(d) / 1000, open: ix, high: ix * 1.005, low: ix * 0.995, close: ix, volume: 1e9 }; });
  U.all.forEach((s) => {
    const inf = U.info[s]; if (!inf) return;
    let p = 5 + r() * 80; const size = Math.pow(r(), 6) * 900 + 0.5, c = [];
    dates.forEach((d, i) => {
      const chg = Math.max(-0.069, Math.min(0.069, mkt[i] * 1.1 + ((sec[inf.sector] || [])[i] || 0) + nrm() * 0.02));
      p *= 1 + chg; c.push(Math.round(p * 100) / 100);
      if (i >= D - 20) days[i - D + 20].s[s] = [Math.round(chg * 1e4), Math.max(1, Math.round(size * 1000 * (0.5 + r())))];
    });
    syms[s] = { ex: inf.exchange, c: c };
  });
  const $ = (id) => document.getElementById(id);
  const source = { getHistory: async () => index };
  window.PREVIEW = { dates: dates, index: index, syms: syms, days: days };
  if ($('bav')) new VST.BreadthAdvCard({ body: $('bav'), note: $('bav-note'), source: source }).setStore({ dates: dates, syms: syms });
  if ($('sfl')) new VST.SectorFlowCard({ body: $('sfl'), note: $('sfl-note'), source: { load: async () => days }, dates: () => dates }).start();
})();
