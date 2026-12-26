// Kho macro_store và bảng vn_macro giả (số bịa, chỉ để kiểm thử và xem thử bố cục): dùng ở tests/macro-page.test.js, tests/macro-preview.html.
(function (g) {
  function make(VST) {
    const DAY = 86400000, now = Date.now(), Y = new Date().getUTCFullYear(), M = new Date().getUTCMonth();
    const iso = (t) => new Date(t).toISOString();
    const csv = (id, v) => 'observation_date,' + id + '\n' + Array.from({ length: 30 }, (x, i) => iso(now - (30 - i) * DAY).slice(0, 10) + ',' + (v + i / 100)).join('\n');
    const monthly = (id, v) => 'observation_date,' + id + '\n' + Array.from({ length: 30 }, (x, i) => iso(Date.UTC(Y, M - 30 + i, 1)).slice(0, 10) + ',' + (v + i)).join('\n');
    const news = (list) => '<rss version="2.0"><channel>' + list.map((t, i) => '<item><title>' + t + '</title><link>https://a.vn/' + encodeURIComponent(t) + '</link><pubDate>' +
      new Date(now - (i + 1) * 60000).toUTCString() + '</pubDate></item>').join('') + '</channel></rss>';
    const events = [{ title: 'CPI m/m', country: 'USD', date: iso(now + 3600000), impact: 'High', forecast: '0.2%', previous: '0.3%' }]
      .concat(['GDP q/q', 'Unemployment Rate', 'Retail Sales m/m', 'Trade Balance'].map((t, i) => ({ title: t, country: ['EUR', 'JPY', 'GBP', 'CNY'][i], date: iso(now + (i + 2) * 5400000), impact: 'Medium', forecast: '1.' + i + '%', previous: '1.0%' })));
    function bodyOf(s) {
      const p = s.params;
      if (s.src === 'ff') return JSON.stringify(events);
      if (s.src === 'fred') return /^D|ICSA/.test(p.id) ? csv(p.id, 4) : monthly(p.id, 100);
      if (s.src === 'bis') return 'REF_AREA,TIME_PERIOD,OBS_VALUE\n' + VST.macro.BIS_AREAS.map((a) => a + ',' + iso(now - 40 * DAY).slice(0, 7) + ',3.5').join('\n');
      if (s.src === 'imf') return JSON.stringify({ values: { [p.ind]: Object.fromEntries(p.c.split(',').map((c) => [c, { [Y - 2]: 2, [Y - 1]: 2.5, [Y]: 3 }])) } });
      if (s.src === 'wb') return JSON.stringify([{}, p.c.split(';').map((c) => ({ countryiso3code: c, date: String(Y - 1), value: 7 }))]);
      if (s.src === 'vcb') return '<ExrateList><DateTime>12/25/2026 9:00:00 AM</DateTime><Exrate CurrencyCode="USD" CurrencyName="US DOLLAR" Buy="26,000.00" Transfer="26,030.00" Sell="26,300.00"/></ExrateList>';
      if (s.src === 'ecb') return JSON.stringify({ base: 'USD', rates: Object.fromEntries([3, 2, 1].map((d) => [iso(now - d * DAY).slice(0, 10), { EUR: 0.9, JPY: 150, GBP: 0.78, CAD: 1.35, SEK: 10, CHF: 0.88 }])) });
      if (s.src === 'pink') { // 12 năm giá bịa, tới tháng trước
        const cols = VST.commodity ? VST.commodity.ITEMS.filter((it) => it.src === 'pink') : [], n = 12 * 12 + M, s1 = {};
        cols.forEach((it, k) => { s1[it.col] = Array.from({ length: n }, (x, i) => +((it.dp > 1 ? 2 : 400) * (1 + 0.3 * Math.sin((i + k * 7) / 9) + i / 400)).toFixed(3)); });
        return JSON.stringify({ at: Y + '-12-02', from: (Y - 12) + '-01', s: s1, miss: [] });
      }
      if (s.src === 'usda') return JSON.stringify(Array.from({ length: 60 }, (x, i) => ({ date: iso(Date.UTC(Y, M - 60 + i, 1)), gulf_to_japan: String(50 + i / 3), pnw_to_japan: String(28 + i / 6) })));
      if (s.src === 'rss') return news(['Fed giữ nguyên lãi suất ' + p.u.length]);
      return '{"files":1}';
    }
    const store = {};
    VST.macro.storeSeeds(VST.config.macro).forEach((s) => { store[VST.MacroSource.key(s.src, s.params)] = { c: 1, f: now, b: bodyOf(s) }; });
    const vn = { at: '2026-12-01T00:00:00Z', s: { 'cpi.total.yoy': { '2026-10': 3.1, '2026-11': 3.25 } } };
    return {
      store: store, news: news, vn: vn,
      set: function (k, b) { store[k] = { c: store[k].c + 1, f: Date.now(), b: b }; },
      rpc: function (name, a, vnRows) { // như hàm SQL cùng tên
        if (name === 'vn_macro_pack') return a.p_since === (vnRows || vn).at ? { at: null, s: {} } : vnRows || vn;
        return Object.keys(store).map((k) => ({ k: k, f: store[k].f, c: store[k].c, e: false, b: a.p_have[k] === String(store[k].c) ? null : store[k].b }));
      },
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = make; else g.macroSample = make;
})(typeof window !== 'undefined' ? window : globalThis);
