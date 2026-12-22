// Nguồn giá Mỹ giả lập cho tests/preview-us.html (lặp lại được, không phải giá thật).
(function () {
  const q = new URLSearchParams(location.search), th = q.get('theme');
  if (th) { const set = () => { document.documentElement.dataset.theme = th; }; set(); addEventListener('load', () => setTimeout(set, 30)); }
  let seed = 7;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, nrm = () => r() + r() + r() + r() - 2;
  const times = [];
  for (let t = Date.UTC(2026, 11, 21); times.length < 2500; t -= 86400000) { const w = new Date(t).getUTCDay(); if (w && w < 6) times.unshift(t / 1000); }
  const mkt = times.map((t, i) => nrm() * 0.011 + 0.0004 + Math.sin(i / 60) * 0.0012);
  const walk = (p, beta, sd) => times.map((t, i) => { const o = p; p *= 1 + mkt[i] * beta + nrm() * sd; return { time: t, open: o, high: Math.max(o, p) * 1.003, low: Math.min(o, p) * 0.997, close: p, volume: 3e9 * (0.7 + r() * 0.6) }; });
  const src = {
    getHistory: async (s, tf) => (s === 'SPX' ? spx : ndx).slice(-Math.round(tf.days * 0.69)),
    getHistoryBatch: async (l, tf, prog) => { const o = {}; for (let i = 0; i < l.length; i++) { o[l[i]] = { bars: walk(20 + r() * 400, 0.6 + r() * 0.8, 0.012).slice(-345) }; if (prog) prog(i + 1, l.length); if (i % 60 === 0) await new Promise((f) => setTimeout(f, 60)); } return o; },
    quotes: async () => ({}),
  };
  const spx = walk(2200, 1, 0.001), ndx = walk(5000, 1.2, 0.003), kv = { get: async () => null, set: async () => {} };
  const $ = (id) => document.getElementById(id), el = {};
  ['mhl', 'mtm', 'bav', 'rsr'].forEach((k) => { el[k] = $('usp-' + k); el[k + 'Note'] = $('usp-' + k + '-note'); });
  const h = new VST.UsHealth({ src: src, el: el, now: true, closes: new VST.UsCloseSource({ src: src, kv: kv }), values: () => { const o = {}; VST.usHealth.members().forEach((m, i) => { o[m.symbol] = 5e7 * (1 + (i * 7919) % 90); }); return o; }, onOpen: (s) => { document.title = s; } });
  if (q.get('load')) setTimeout(() => h.load(), 300);
})();
