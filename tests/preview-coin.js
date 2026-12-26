// Chạy tests/preview-coin.html: danh sách coin cố định, giá ngày tải thẳng từ Binance / ECB (công khai, không khóa).
(async function () {
  const q = new URLSearchParams(location.search), th = q.get('theme'), $ = (i) => document.getElementById(i);
  if (th) { const set = () => { document.documentElement.dataset.theme = th; }; set(); addEventListener('load', () => setTimeout(set, 30)); }
  VST.escapeHtml = VST.escapeHtml || ((s) => String(s).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';'));
  const sym = q.get('report'), chart = (s) => (s === 'BTC' ? 'BTCUSD' : s === 'ETH' ? 'ETHUSD' : s + 'USDT'), today = Math.floor(Date.now() / 86400000) * 86400;
  if (sym) {
    document.querySelector('main').textContent = '';
    VST.symbolReportView.base = '../';
    const fx = sym.length === 6, w = new VST.WorldSource(), tf = { resolution: 'D', days: 900 };
    VST.symbolReportView.open(sym, async () => {
      const a = await Promise.all([w.getHistory(fx ? sym : chart(sym), tf), fx || sym === 'BTC' ? null : w.getHistory('BTCUSD', tf)]), done = (l) => l.filter((b) => b.time < today && (!fx || new Date(b.time * 1000).getUTCDay() % 6));
      const bars = done(a[0]);
      return VST.worldReport.prepare({ symbol: sym, name: '', sub: fx ? 'Forex & Vàng' : 'Coin', bars: bars, index: a[1] ? done(a[1]) : null, indexName: 'Bitcoin', ppy: fx ? 260 : 365, year: fx ? 260 : 365, dec: VST.worldReport.decimals(bars[bars.length - 1].close), hasVol: !fx, kv: [], peers: null, note: '' });
    }, { script: 'world-report.js', api: 'worldReport', also: [['fear-greed.js', 'fearGreed']] });
    return;
  }
  // Bốn khối dòng tiền & đòn bẩy: số thật từ OKX, Deribit, DefiLlama, Coin Metrics, mempool.space.
  const cell = (k) => ({ body: $(k), note: $(k + '-note') });
  VST.coinFlowCards.mount({ liq: cell('liq'), opt: cell('opt'), cash: cell('cash'), cycle: cell('cycle') });
  if (q.get('only') === 'flow') { document.querySelectorAll('.als-tile, .ov-bav-tile').forEach((x) => x.remove()); return; }
  const list = 'BTC,ETH,BNB,XRP,SOL,TRX,DOGE,ADA,LINK,BCH,XLM,SUI,AVAX,LTC,HBAR,TON,SHIB,DOT,UNI,AAVE,NEAR,ETC,APT,ICP,ENA,ONDO,WLD,ARB,ATOM,FIL,ALGO,VET,RENDER,SEI,BONK,JUP,OP,TIA,STX,INJ,FET,IMX,GRT,PYTH,LDO,CRV,FLOKI,SAND,MANA,THETA'.split(',');
  let st = null;
  const alt = new VST.AltseasonCard({ body: $('alt'), note: $('alt-note'), name: () => '', onOpen: (s) => { document.title = s; } });
  const bav = new VST.BreadthAdvCard({ body: $('bav'), note: $('bav-note'), source: { getHistory: async () => st.dates.map((d, i) => ({ time: Date.parse(d) / 1000, close: st.syms.BTC.c[i] })).filter((b) => b.close > 0) },
    market: { groups: [['all', 'Tất cả', 'coin vốn hóa lớn'], ['top20', 'Top 20'], ['rest', 'Còn lại', 'coin ngoài top 20']], index: { all: ['BTC', 'Bitcoin'], top20: ['BTC', 'Bitcoin'], rest: ['BTC', 'Bitcoin'] }, prefKey: 'vst.crypto.badv.v1', spans: [[90, '3 tháng'], [180, '6 tháng'], [365, '1 năm']], year: '250 ngày', stale: 'không có giá 20 ngày liền' } });
  try { st = await new VST.CoinCloseSource().load(list.map((s, i) => ({ symbol: s, chart: chart(s), ex: i < 20 ? 'top20' : 'rest' })), (d, n) => { const p = $('alt').querySelector('.state-msg'); if (p) p.textContent = 'Đang tải ' + d + '/' + n; }); alt.setStore(st); bav.setStore(st); } catch (e) { alt.setStore(null, e.message); }
})();
