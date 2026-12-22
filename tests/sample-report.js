// Số liệu GIẢ LẬP cho báo cáo mã 1 trang, dùng chung cho tests/symbol-report.test.js và tests/preview.html (lặp lại được, không phải giá thật).
window.VST = window.VST || {};
VST.sampleReport = function (o) {
  o = o || {};
  let seed = o.seed || 5;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const nrm = () => r() + r() + r() + r() - 2;
  const make = (p, drift, vol, v0) => {
    const out = [];
    for (let t = Date.UTC(2023, 11, 25) / 1000; t <= Date.UTC(2026, 11, 22) / 1000; t += 86400) {
      const w = new Date(t * 1000).getUTCDay();
      if (!w || w > 5) continue;
      const open = p * (1 + nrm() * vol * 0.3), close = p * (1 + drift + nrm() * vol + Math.sin(out.length / 28) * 0.003);
      out.push({ time: t, open: open, high: Math.max(open, close) * (1 + r() * vol * 0.6), low: Math.min(open, close) * (1 - r() * vol * 0.6), close: close, volume: Math.round(v0 * (0.6 + r() * 0.8) * (close > open ? 1.25 : 0.9)) });
      p = close;
    }
    return out;
  };
  const bars = make(24, o.drift == null ? 0.0006 : o.drift, 0.017, 9e6), index = make(1100, 0.0004, 0.008, 7e8);
  const l = bars[bars.length - 1], q = bars[bars.length - 2];
  const band = (cur, mean, sd) => ({ enough: true, current: cur, mean: mean, sd: sd });
  const snow = VST.snowflake.score(VST.snowflake.fromFree({ symbol: 'ABC', sector: 'Thép', price: l.close, ratio: { period: '2026Q3', roe: 0.142, roa: 0.071, roic: 0.11, currentRatio: 1.4, quickRatio: 0.8, debtToEquity: 0.9, dividendYield: 0.021 },
    val: { pe: 13.2, pb: 1.7 }, peers: [{ roe: 0.1, roa: 0.04, debtToEquity: 1.2, dividendYield: 0.03 }, { roe: 0.08, roa: 0.03, debtToEquity: 1.6, dividendYield: 0.02 }, { roe: 0.16, roa: 0.06, debtToEquity: 0.7, dividendYield: 0.01 }],
    peerVals: { A1: { pe: 15, pb: 1.3 }, A2: { pe: 17, pb: 1.9 }, A3: { pe: 12, pb: 1.5 } } }));
  return {
    rs: { rs: 87, date: '2026-12-22' }, symbol: 'ABC', name: 'Mã giả lập', exchange: 'HOSE', industry: 'Thép', bars: bars, index: index,
    quote: { price: l.close, chg: l.close - q.close, pct: l.close / q.close - 1 },
    tech: VST.techReport.analyze(bars, { symbol: 'ABC', exchange: 'hose', index: index, cfg: { chartBars: 180 } }),
    fund: { mcap: 1.93e14, pe: 13.2, pb: 1.7, eps: 2140, roe: 0.142, dividendYield: 0.021 }, snow: snow, ind: { pe: 15, pb: 1.5 },
    bands: { pe: band(13.2, 16.1, 3.9), pb: band(1.7, 1.62, 0.41) }, fg: { value: 61, label: 'Tham lam' },
    foreign: bars.slice(-20).map((b) => ({ time: b.time, net: nrm() * 9e10 + 1e10 })), created: Date.UTC(2026, 11, 22, 9) / 1000,
  };
};
// Danh mục giả lập n mã cho js/watch-report.js.
VST.sampleWatch = function (n) {
  const NAMES = ['HPG', 'FPT', 'VCB', 'MWG', 'SSI', 'VHM', 'GAS', 'VNM', 'MBB', 'TCB', 'DGC', 'REE', 'PNJ', 'KBC', 'GMD', 'VIX', 'STB', 'HSG', 'NLG', 'PVD', 'CTG', 'VND', 'DCM', 'ACB', 'BID', 'MSN', 'VRE', 'HDB', 'TPB', 'SAB'];
  const SEC = ['Thép', 'Công nghệ', 'Ngân hàng', 'Bán lẻ', 'Chứng khoán'];
  const o = [];
  let index = null;
  for (let i = 0; i < n; i++) { const d = VST.sampleReport({ seed: 11 + i * 97, drift: (i % 7 - 3) * 0.0007 }); index = index || d.index; o.push({ symbol: NAMES[i % 30], exchange: 'hose', industry: SEC[i % 5], bars: d.bars }); }
  return { items: o, index: index, missing: ['XYZ'], created: Date.UTC(2026, 11, 22, 9) / 1000 };
};

// Mã Mỹ giả lập cho js/world-report.js. o = { price, vol (biến động một phiên), drift }.
VST.sampleWorld = function (o) {
  o = o || {};
  const s = VST.sampleReport({ seed: 23, drift: o.drift }), v = (o.vol || 0.017) / 0.017;
  let p = o.price || 187;
  const bars = s.bars.map((b, i) => { const c = i ? Math.exp(Math.log(b.close / s.bars[i - 1].close) * v) : 1, op = p; p *= c; const u = b.high / Math.max(b.open, b.close), d = b.low / Math.min(b.open, b.close); return { time: b.time, open: op, high: Math.max(op, p) * (1 + (u - 1) * v), low: Math.min(op, p) * (1 - (1 - d) * v), close: p, volume: b.volume }; });
  const names = [['MSFT', 'Microsoft'], ['NVDA', 'NVIDIA'], ['AAPL', 'Apple'], ['AVGO', 'Broadcom'], ['ORCL', 'Oracle']];
  return VST.worldReport.prepare({ symbol: 'ABCD', name: 'Mã giả lập', sub: 'Công nghệ thông tin', bars: bars, index: s.index, indexName: 'S&P 500', ppy: 252, year: 252, dec: 2, rs: { rs: 83 }, rsNote: 'trong S&P 500 và Nasdaq 100', kv: [['Vốn hóa', '3,52 nghìn tỷ $'], ['GTGD TB 20', '8,1 tỷ $']],
    peers: { title: 'Cùng ngành, vốn hóa lớn nhất', rows: [['ABCD', 'Mã giả lập']].concat(names).map((x, i) => ({ symbol: x[0], name: x[1], pct: (i - 2) * 0.007, cap: (3.5 - i * 0.4).toFixed(2).replace('.', ',') + ' nghìn tỷ $' })) }, note: 'Giá theo USD, đã điều chỉnh chia tách.', created: Date.UTC(2026, 11, 22, 9) / 1000 });
};
