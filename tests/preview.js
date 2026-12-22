// Số liệu giả lập cho tests/preview.html (lặp lại được, không phải giá thật).
(function () {
  const th = new URLSearchParams(location.search).get('theme');
  // theme.js đặt lại theo lựa chọn đã lưu sau khi trang nạp nên đặt thêm lần nữa, không ghi localStorage.
  if (th) { const set = () => { document.documentElement.dataset.theme = th; }; set(); addEventListener('load', () => setTimeout(set, 30)); }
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
  const only = new URLSearchParams(location.search).get('only'); // ?only=bul,bav: chỉ giữ các thẻ này
  if (only) document.querySelectorAll('main > section').forEach((x) => { if (!only.split(',').some((k) => x.id === k || x.querySelector('#' + k))) x.remove(); });
  const $ = (id) => document.getElementById(id);
  const source = { getHistory: async () => index };
  window.PREVIEW = { dates: dates, index: index, syms: syms, days: days };
  const bul = {
    date: dates[D - 1], live: false, bars: index,
    indices: [['VN-Index', 1557.2, 12.35, 0.008], ['VN30', 1702.11, 15.2, 0.009], ['HNX-Index', 260.1, -0.5, -0.0019], ['UPCoM-Index', 118.3, 0.02, 0.0002]].map((x) => ({ name: x[0], price: x[1], chg: x[2], pct: x[3], high: x[1] * 1.002, low: x[1] * 0.99 })),
    breadth: { hose: { up: 210, down: 98, flat: 52, ceil: 6, floor: 1 }, hnx: { up: 82, down: 61, flat: 60, ceil: 4, floor: 3 }, upcom: { up: 130, down: 95, flat: 140, ceil: 9, floor: 5 } },
    value: { today: 25.3e12, prev: 21e12, avg20: 22e12 },
    impact: { up: [['VIC', 3.2], ['VCB', 1.1], ['BID', 0.9], ['TCB', 0.6], ['MBB', 0.5]].map((x) => ({ symbol: x[0], points: x[1] })), down: [['HPG', -0.6], ['GAS', -0.4], ['MSN', -0.2]].map((x) => ({ symbol: x[0], points: x[1] })) },
    sectors: secs.map((s, i) => ({ sector: s, pct: 2.4 - i * 0.25, value: (20 - i) * 1e11 })),
    foreign: { net: -352e9, buy: 2e12, sell: 2.35e12, streak: -4, top: { buy: [['FPT', 120e9], ['MWG', 80e9], ['VNM', 35e9]].map((x) => ({ symbol: x[0], net: x[1] })), sell: [['SSI', -200e9], ['VHM', -150e9], ['STB', -90e9]].map((x) => ({ symbol: x[0], net: x[1] })) } },
    movers: { up: [{ symbol: 'GEX', pct: 0.069 }, { symbol: 'VIX', pct: 0.045 }], down: [{ symbol: 'DGC', pct: -0.041 }] },
    fg: { value: 62, label: 'Tham lam' }, mcc: 23.4, ma50: 58,
  };
  const week = (off) => VST.bulletinWeek.collect({ indices: ['VN-Index', 'VN30', 'HNX-Index', 'UPCoM-Index'].map((n, i) => ({ name: n, bars: index.map((b) => { const k = [1, 1.1, 0.17, 0.08][i]; return { time: b.time, open: b.open * k, high: b.high * k, low: b.low * k, close: b.close * k, volume: 1 }; }) })),
    store: { dates: dates, syms: syms }, shares: U.all.reduce((o, s, i) => { o[s] = 1e8 * (1 + (i * 7919) % 40); return o; }, {}), info: U.info, daily: dates.slice(-20).map((d, i) => ({ date: d, ex: { hose: { value: (18 + i % 6) * 1e12 }, hnx: { value: 1.4e12 }, upcom: { value: 8e11 } } })),
    foreign: dates.slice(-20).map((d, i) => ({ date: d, net: Math.sin(i) * 4e11, buy: 2e12, sell: 2e12 })), liquid: U.all.slice(0, 150), live: false, offset: off });
  if ($('bul')) {
    new VST.BulletinCard({ body: $('bul'), note: $('bul-note'), collect: () => bul, collectWeek: week }).update();
    const q0 = new URLSearchParams(location.search).get('week'), wd = q0 != null ? week(+q0) : null;
    if (wd) { Object.keys(bul).forEach((k) => delete bul[k]); Object.assign(bul, wd); }
    VST.bulletinImage.logo = '../img/icon-192.png';
    VST.bulletinImage.render(bul, (bul.week ? VST.bulletinWeek : VST.bulletin).build(bul)).then((b) => { const i = new Image(); i.src = URL.createObjectURL(b); i.style.maxWidth = '100%'; $('bul-img').appendChild(i); }, (e) => { $('bul-img').textContent = 'Lỗi ảnh: ' + e.message; });
  }
  // Báo cáo mã 1 trang: ?report=1 mở luôn, &doc=1 thay cả trang bằng tờ báo cáo (để xem đúng khổ A4).
  if ($('srp')) {
    const q = new URLSearchParams(location.search);
    VST.escapeHtml = VST.escapeHtml || ((s) => String(s).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';'));
    VST.symbolReportView.base = '../';
    const show = () => VST.symbolReportView.open('ABC', async () => VST.sampleReport({ drift: q.get('drift') ? +q.get('drift') : undefined }));
    $('srp').addEventListener('click', show);
    if (q.get('report') === 'market') {
      document.querySelector('main').textContent = '';
      const v = index.map((b, i) => Object.assign({}, b, { volume: 1e9 * (1 + (i * 37 % 10) / 10) })), tm = VST.marketTiming.run(v), val = {};
      U.all.forEach((x, i) => { val[x] = (i * 7919 % 300) * 1e8; });
      const store = { dates: dates, syms: syms };
      VST.symbolReportView.open('thị trường', async () => ({ bul: Object.assign({}, bul, { bars: v }), timing: tm, health: VST.marketHealth.build({ index: v, series: VST.breadthAdv.series(VST.breadthAdv.counts(store), 'all', { hl: 250 }), timing: tm }),
        rs: VST.rsRating.build(store, { info: U.info, value: val, index: index.map((b, i) => ({ date: dates[i], close: b.close })) }), created: Date.UTC(2026, 11, 22, 9) / 1000 }), { script: 'market-report.js', api: 'marketReport', file: 'ThiTruong' });
      return;
    }
    if (q.get('report') === 'world') { // &price=0.0000123&vol=0.05: coin giá nhỏ
      document.querySelector('main').textContent = '';
      VST.symbolReportView.open('ABCD', async () => { const d = VST.sampleWorld({ price: +q.get('price') || undefined, vol: +q.get('vol') || undefined }); return Object.assign(d, { dec: q.get('price') ? 8 : 2 }); }, { script: 'world-report.js', api: 'worldReport', also: [['fear-greed.js', 'fearGreed']] });
      return;
    }
    if (q.get('report') === 'watch') {
      document.querySelector('main').textContent = '';
      VST.symbolReportView.open('danh mục theo dõi', async () => VST.sampleWatch(+q.get('n') || 18), { script: 'watch-report.js', api: 'watchReport', file: 'DanhMuc' });
      return;
    }
    if (q.get('report')) { document.querySelector('main').textContent = ''; show(); return; }
  }
  if ($('bav')) new VST.BreadthAdvCard({ body: $('bav'), note: $('bav-note'), source: source }).setStore({ dates: dates, syms: syms });
  if ($('mtm')) { // 6 năm nến giả lập có khối lượng
    let p = 900; const long = [];
    for (let t = Date.UTC(2020, 11, 22); t < Date.UTC(2026, 11, 22); t += 86400000) { const w = new Date(t).getUTCDay(); if (!w || w > 5) continue; const c = nrm() * 0.016 + Math.sin(long.length / 70) * 0.0022 + 0.0003, o = p; p *= 1 + c; long.push({ time: t / 1000, open: o, high: Math.max(o, p) * 1.004, low: Math.min(o, p) * 0.996, close: p, volume: 6e8 * (0.7 + r() * 0.5 + Math.abs(c) * 12) }); }
    const card = new VST.MarketTimingCard({ body: $('mtm'), note: $('mtm-note'), source: { getHistory: async () => long } });
    card.visible = true; card.start();
  }
  if ($('mhl')) new VST.MarketHealthCard({ body: $('mhl'), note: $('mhl-note'), target: { breadth: 'bav', push: 'bav', highs: 'bav', timing: 'mtm', trend: 'mtm' }, collect: () => { const v = index.map((b, i) => Object.assign({}, b, { volume: 1e9 * (1 + (i * 37 % 10) / 10) })); return { index: v, series: VST.breadthAdv.series(VST.breadthAdv.counts({ dates: dates, syms: syms }), 'all', { hl: 250 }), timing: VST.marketTiming.run(v) }; } }).update();
  if ($('rsr')) new VST.RsRatingCard({ body: $('rsr'), note: $('rsr-note'), values: () => { const o = {}; U.all.forEach((s, i) => { o[s] = (i * 7919 % 300) * 1e8; }); return o; }, index: () => index.map((b, i) => ({ date: dates[i], close: b.close })) }).setStore({ dates: dates, syms: syms });
  if ($('sfl')) new VST.SectorFlowCard({ body: $('sfl'), note: $('sfl-note'), source: { load: async () => days }, dates: () => dates }).start();
})();
