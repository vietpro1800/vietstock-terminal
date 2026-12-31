// Trang Tổng quan Thị Trường Mỹ (us.html): chế độ Thị trường (chỉ số chính, diễn biến chỉ số, độ rộng, 11 ngành, cổ phiếu nổi bật,
// danh mục theo dõi, cảnh báo giá, tin tức) và chế độ một mã (giá, diễn biến so với S&P 500, số liệu 52 tuần, hội chẩn kỹ thuật,
// cùng ngành, tin liên quan). Dữ liệu qua VST.UsSource (data.js → hàm vst-us); hàm thuần ở js/us-market.js (VST.usMarket).
VST.auth.guard().then(function () {

  if (VST.helpTips) VST.helpTips.mount({
    'usp-chart-title': 'Diễn biến chỉ số theo giá đóng cửa từng phiên. Rê chuột hoặc chạm vào biểu đồ để xem từng ngày.',
    'usp-breadth-title': 'Số mã tăng, giảm, đứng giá trong phiên gần nhất theo bảng giá toàn thị trường của Nasdaq (có thể chậm khoảng 15 phút). Vốn hóa tăng là phần vốn hóa thuộc các mã đang tăng.',
    'usp-sector-title': 'Hiệu suất 11 ngành của S&P 500 đo bằng quỹ ETF SPDR tương ứng (XLK công nghệ, XLF tài chính…). Ngành nằm bên phải đường dọc là mạnh hơn cả thị trường cùng kỳ.',
    'usp-movers-title': 'Mã tăng, giảm mạnh nhất, giá trị giao dịch lớn nhất hoặc vốn hóa lớn nhất phiên gần nhất. Ở phạm vi Toàn thị trường, danh sách tăng / giảm chỉ tính mã vốn hóa từ 2 tỷ USD và giá từ 1 USD để bỏ mã quá nhỏ.',
    'usp-cal-title': 'Công ty lớn nào báo cáo lợi nhuận trong hai tuần tới. Giá thường biến động mạnh quanh ngày báo cáo.',
    'usp-fin-title': 'Doanh thu, lợi nhuận, nợ và dòng tiền từ báo cáo tài chính công ty nộp. P/E là giá chia cho lợi nhuận bốn quý gần nhất, càng cao nghĩa là nhà đầu tư đang trả càng nhiều cho mỗi đồng lãi.',
    'usp-ins-title': 'Người trong công ty (lãnh đạo, hội đồng quản trị, cổ đông lớn) phải công bố mỗi lần mua bán cổ phiếu công ty mình.',
    'usp-watch-title': 'Các mã bạn đang theo dõi, lưu trên trình duyệt này. Bấm một dòng để xem tổng quan mã.',
    'usp-mhl-title': 'Một con số từ 0 đến 100 gộp xu hướng S&P 500, nhịp thị trường, độ rộng, đà độ rộng và số mã lập đỉnh hoặc đáy. Từ 70 là khỏe, dưới 30 là rất yếu. Bấm từng phần để tới thẻ chi tiết.',
    'usp-mtm-title': 'Đếm dấu chân tiền lớn trên S&P 500. Ngày phân phối là phiên giảm từ 0,2% với khối lượng cao hơn phiên trước; gom nhiều ngày trong 25 phiên là dấu hiệu bán ra. Sau nhịp giảm, phiên tăng từ 1,2% kèm khối lượng cao hơn, từ ngày thứ 4 của nhịp hồi, là ngày bùng nổ theo đà.',
    'usp-bav-title': 'Bao nhiêu mã trong S&P 500 và Nasdaq 100 thật sự tham gia nhịp tăng hay giảm: đường tăng/giảm, dao động McClellan, đỉnh và đáy mới, % mã trên các đường trung bình. Chỉ số tăng mà các thước đo này yếu đi là tín hiệu cần thận trọng.',
    'usp-rsr-title': 'RS so sánh mức tăng giá 3 đến 12 tháng của một mã với mọi mã khác trong S&P 500 và Nasdaq 100 rồi xếp từ 1 đến 99. Mã dẫn dắt nhịp tăng thường có RS từ 80 trở lên.',
    'usp-al-title': 'Báo khi giá chạm mức bạn đặt hoặc tăng / giảm quá một tỷ lệ % so với giá đóng cửa phiên trước. Chỉ chạy khi trang đang mở.',
    'usp-news-title': 'Tin có nhắc tới Phố Wall, các chỉ số và cổ phiếu Mỹ, lấy từ các báo tài chính tổng hợp.',
    'usp-s-stats-title': 'Cao / thấp 52 tuần theo nến ngày; vốn hóa và ngành theo Nasdaq. Biến động năm hóa tính từ lợi suất ngày 1 năm. Beta so với S&P 500: 1 là đi cùng thị trường, trên 1 là dao động mạnh hơn thị trường.',
    'usp-s-consult-title': 'Chấm điểm kỹ thuật như khung Phân tích của Đồ thị kỹ thuật (dòng tiền, xu hướng, hỗ trợ / kháng cự, biến động, rủi ro) trên nến ngày. Chỉ là gợi ý kỹ thuật, không phải khuyến nghị đầu tư.',
  });

  const M = VST.usMarket;
  const A = VST.assets;
  const U = VST.usUniverse || { sectors: [], stocks: [], etfs: [] };
  const esc = VST.escapeHtml || function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.us.v1';
  const src = new VST.UsSource();
  const newsSrc = new VST.NewsSource();
  const NEWS_KW = ['Phố Wall', 'Wall Street', 'S&P 500', 'S&P500', 'Nasdaq', 'Dow Jones', 'chứng khoán Mỹ', 'cổ phiếu Mỹ', 'Fed', 'Russell 2000',
    'Nvidia', 'Apple', 'Microsoft', 'Tesla', 'Amazon', 'Alphabet', 'Meta'];
  const newsMatch = VST.news.matcher(null, NEWS_KW);
  // Ô chỉ số của lưới (js/us-tiles.js).
  const INDEX_TILES = [
    { id: 'SPX', label: 'S&P 500' }, { id: 'NASDAQ', label: 'Nasdaq' }, { id: 'DJI', label: 'Dow Jones' }, { id: 'RUT', label: 'Russell 2000' },
    { id: 'VIXUS', label: 'VIX, mức sợ hãi' }, { id: 'SOX', label: 'SOX, bán dẫn' },
  ];
  const IDX_LABEL = { SPX: 'S&P 500', NASDAQ: 'Nasdaq', NDXUS: 'Nasdaq 100', DJI: 'Dow Jones', RUT: 'Russell 2000' };
  const CHART_IDX = ['SPX', 'NASDAQ', 'NDXUS', 'DJI', 'RUT'];
  const CHART_P = [['m1', '1T'], ['m3', '3T'], ['m6', '6T'], ['ytd', 'YTD'], ['y1', '1N'], ['y5', '5N']];
  const PERIOD_TEXT = { m1: '1 tháng', m3: '3 tháng', m6: '6 tháng', ytd: 'từ đầu năm', y1: '1 năm', y5: '5 năm' };
  const SECTOR_P = [['d1', '1 ngày'], ['w1', '1 tuần'], ['m1', '1 tháng'], ['m3', '3 tháng'], ['ytd', 'Từ đầu năm'], ['y1', '1 năm']];
  const MOV_TABS = [['gainers', 'Tăng mạnh'], ['losers', 'Giảm mạnh'], ['value', 'GTGD lớn'], ['mcap', 'Vốn hóa lớn']];
  const ALL_LINK = 'Nasdaq không cho web lấy bảng giá của mọi mã; xem cả thị trường: <a href="https://www.nasdaq.com/market-activity/stocks/screener" target="_blank" rel="noopener">trang lọc cổ phiếu của Nasdaq</a>.';
  const MOV_SCOPES = [['sp500', 'S&P 500'], ['ndx', 'Nasdaq 100'], ['all', 'Toàn thị trường']];
  const DEFAULT_WATCH = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'SPY', 'QQQ'];
  const REFRESH = { quotes: 60000, hist: 15 * 60000, screener: 3 * 60000, news: 15 * 60000 };
  const BLOCK_LABEL = { quotes: 'giá', hist: 'lịch sử chỉ số', screener: 'bảng giá toàn thị trường', news: 'tin tức', sym: 'dữ liệu mã' };
  const SECTOR_NAME = {};
  U.sectors.forEach((s) => { SECTOR_NAME[s.id] = s.name; });
  const STOCK = {};
  U.stocks.forEach((r) => { STOCK[r[0]] = { symbol: r[0], ticker: r[1], name: r[2], sector: r[3], sp500: !!(r[4] & 1), ndx: !!(r[4] & 2) }; });

  // Mẫu hình kỹ thuật của mã (js/pattern-card.js), tính trên nến 5 năm đã tải.
  const patCard = VST.PatternCard({ body: $('usp-s-patbody'), note: $('usp-s-patnote'), statKey: 'vst.us-patterns.v1.stats', scanPage: 'us-patterns.html', display: (s) => shown(s) });

  let wall = null, symWall = null; // lưới ô thị trường, lưới ô của một mã (js/wall.js), dựng ở cuối hàm này
  const prefs = loadPrefs();
  const state = {
    quotes: {},
    hist: {},          // mã → nến ngày (khoảng 400 phiên; chỉ số đang vẽ có thể dài hơn)
    longHist: {},      // mã → nến ngày 5 năm (tải khi cần)
    screener: null,    // { at, rows }
    byTicker: {},      // ticker → dòng bảng giá
    newsAll: [],
    errors: {}, loading: 0, last: {},
    watch: Array.isArray(prefs.watch) ? prefs.watch.filter((s) => A.us(s)).slice(0, 40) : DEFAULT_WATCH.slice(),
    recent: Array.isArray(prefs.recent) ? prefs.recent.filter((s) => A.us(s)).slice(0, 6) : [],
    chartIdx: CHART_IDX.indexOf(prefs.chartIdx) >= 0 ? prefs.chartIdx : 'SPX',
    chartP: CHART_P.some((p) => p[0] === prefs.chartP) ? prefs.chartP : 'y1',
    secP: SECTOR_P.some((p) => p[0] === prefs.secP) ? prefs.secP : 'd1',
    movTab: MOV_TABS.some((p) => p[0] === prefs.movTab) ? prefs.movTab : 'gainers',
    movScope: MOV_SCOPES.some((p) => p[0] === prefs.movScope) ? prefs.movScope : 'sp500',
    symP: CHART_P.some((p) => p[0] === prefs.symP) ? prefs.symP : 'y1',
    sector: '',        // ngành đang lọc ở bảng nổi bật (bấm từ khối 11 ngành)
    sym: '',           // mã đang xem ('' = Thị trường)
    symBars: null, symErr: '',
    peerAsked: {},
  };

  const ALERT_KEY = 'vst.us.alerts.v1';
  const pa = VST.priceAlerts;
  const alerts = { list: [], prev: {} };

  // Nhiệt kế, Nhịp thị trường, Độ rộng nâng cao, RS (js/us-health.js).
  const health = VST.UsHealth ? new VST.UsHealth({ now: true, onGo: function (id) { const t = $(id).closest('[data-tile]'); if (wall && t) wall.go(t.dataset.tile); }, src: src, values: function () { const o = {}; scopeRows('sp500').concat(scopeRows('ndx')).forEach(function (r) { o[r.symbol] = r.price * r.vol || 0; }); return o; },
    onOpen: function (s) { openSymbol(s); }, el: { mhl: $('usp-mhl'), mhlNote: $('usp-mhl-note'), mtm: $('usp-mtm'), mtmNote: $('usp-mtm-note'), bav: $('usp-bav'), bavNote: $('usp-bav-note'), rsr: $('usp-rsr'), rsrNote: $('usp-rsr-note') } }) : null;

  // Lịch báo cáo lợi nhuận và số liệu công ty từ hồ sơ SEC (js/us-fund.js, js/us-fund-card.js).
  const cell = (k) => ({ tile: $('usp-' + k).closest('section'), body: $('usp-' + k), note: $('usp-' + k + '-note') });
  const fund = VST.usFundCards ? VST.usFundCards.mount({ now: true, src: new VST.UsFundSource({ us: src }), cal: cell('cal'), fin: cell('fin'), ins: cell('ins'),
    quote: function () { const a = A.us(state.sym), row = a && state.byTicker[a.ticker], c = state.sym && symQuote(); return { price: c ? c.price : row ? row.price : null, cap: row && row.mcap ? (c && c.price && row.price ? row.mcap * c.price / row.price : row.mcap) : null }; } }) : null;

  buildControls();
  if (pa) buildAlerts(); else $('usp-al').hidden = true;
  renderSession();
  renderChips();
  startWalls();
  const start = new URLSearchParams(location.search), startSym = toSymbol(start.get('symbol') || '');
  if (startSym) openSymbol(startSym, true); else setMode('');
  if (start.get('tile')) (startSym ? symWall : wall).open(start.get('tile'));
  loadAll();
  setInterval(tick, 20000);
  setInterval(function () { if (!document.hidden) renderSession(); }, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { tick(); renderSession(); } });

  // ---------- Trạng thái ----------

  function begin() { state.loading++; setStatus('loading', 'Đang tải số liệu…'); }
  function end() {
    state.loading = Math.max(0, state.loading - 1);
    if (state.loading) return;
    const bad = Object.keys(state.errors);
    if (bad.length) {
      setStatus('error', 'Thiếu ' + bad.length + ' nhóm số liệu');
      $('status-text').title = bad.map((b) => BLOCK_LABEL[b] + ': ' + state.errors[b]).join('\n');
    } else {
      setStatus('ok', 'Cập nhật ' + clock(Date.now()));
      $('status-text').title = '';
    }
  }
  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }

  async function run(block, fn) {
    state.last[block] = Date.now();
    begin();
    try { await fn(); delete state.errors[block]; } catch (e) {
      state.errors[block] = (e && e.message) || 'lỗi';
      if (REFRESH[block]) state.last[block] = Math.min(state.last[block], Date.now() - REFRESH[block] + 90000); // lỗi: thử lại sớm
    }
    drawTiles();
    end();
  }

  // ---------- Định dạng ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function vnTime(ms) {
    return new Date(ms).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false });
  }
  function vnDay(ms) {
    return new Date(ms).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit' });
  }
  function dateShort(t) { const d = new Date(t * 1000); return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); }
  function ago(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'vừa xong';
    if (m < 60) return m + ' phút trước';
    const h = Math.round(m / 60);
    return h < 24 ? h + ' giờ trước' : new Date(ms).toLocaleDateString('vi-VN');
  }
  function num(v, dp) {
    if (v == null || !isFinite(v)) return '–';
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function price(v) { return num(v, v != null && Math.abs(v) < 1 ? 4 : 2); }
  function pct(v, dp) { return v == null || !isFinite(v) ? '–' : ((v > 0 ? '+' : '') + num(v, dp == null ? 2 : dp)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function sign(v) { return v == null || !isFinite(v) ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  function pctHtml(v, dp) { return '<span class="' + sign(v) + '">' + pct(v, dp) + '</span>'; }
  // Số tiền USD rút gọn: 3,52 nghìn tỷ $, 812 tỷ $, 45,3 triệu $.
  function usd(v) {
    if (v == null || !isFinite(v) || v <= 0) return '–';
    if (v >= 1e12) return num(v / 1e12, 2) + ' nghìn tỷ $';
    if (v >= 1e9) return num(v / 1e9, v >= 1e11 ? 0 : 1) + ' tỷ $';
    if (v >= 1e6) return num(v / 1e6, 1) + ' triệu $';
    return num(v, 0) + ' $';
  }
  function volume(v) {
    if (v == null || !isFinite(v)) return '–';
    if (v >= 1e9) return num(v / 1e9, 2) + ' tỷ';
    if (v >= 1e6) return num(v / 1e6, 1) + ' triệu';
    return num(v, 0);
  }
  function shown(sym) { return A.display ? A.display(sym) : sym; }
  function nameOf(sym) { const a = A.us(sym); return a ? a.name : ''; }
  function parseNum(s) {
    const t = String(s || '').trim().replace(/\s/g, '');
    if (!t) return NaN;
    // "1.234,5" hoặc "1234.5" đều được.
    const v = /,\d*$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    return Number(v);
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        watch: state.watch, recent: state.recent, chartIdx: state.chartIdx, chartP: state.chartP, secP: state.secP,
        movTab: state.movTab, movScope: state.movScope, symP: state.symP,
      }));
    } catch (e) { /* bỏ qua */ }
  }

  // Chuỗi người dùng nhập ("AAPL", "brk.b", "CAT", "S&P 500") → mã nội bộ, '' nếu không phải mã Mỹ trong danh sách.
  function toSymbol(raw) {
    const v = String(raw || '').trim();
    if (!v) return '';
    const up = v.toUpperCase().replace(/\s+/g, '');
    const a = A.usFromTicker(up) || A.us(up);
    if (a) return typeof a === 'string' ? a : a.symbol;
    return (A.usByName && A.usByName(v)) || ''; // "apple" → AAPL, "coca cola" → KO
  }

  function openChart(sym) { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(sym)); }

  // ---------- Tải dữ liệu ----------

  function quoteSymbols() {
    const set = {};
    INDEX_TILES.forEach((t) => { set[t.id] = 1; });
    CHART_IDX.forEach((s) => { set[s] = 1; });
    U.sectors.forEach((s) => { if (s.etf) set[s.etf === 'XLV' ? 'XLVUS' : s.etf] = 1; });
    set.SPY = 1;
    state.watch.forEach((s) => { set[s] = 1; });
    alerts.list.forEach((a) => { if (A.us(a.symbol)) set[a.symbol] = 1; });
    if (state.sym) set[state.sym] = 1;
    return Object.keys(set);
  }

  function sectorEtf(s) { return A.us(s.etf) ? s.etf : A.usFromTicker(s.etf); }

  function loadAll() {
    loadQuotes();
    loadHist();
    loadScreener();
    loadNews();
  }

  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    const due = (b) => now - (state.last[b] || 0) >= REFRESH[b];
    // Ngoài giờ giao dịch (kể cả trước / sau giờ) giá ít đổi: tải chậm lại 5 phút.
    const live = M.session(now).state !== 'closed';
    if (due('quotes') && (live || now - (state.last.quotes || 0) >= 300000)) loadQuotes();
    if (due('hist')) loadHist();
    if (due('screener') && (live || now - (state.last.screener || 0) >= 900000)) loadScreener();
    if (due('news')) loadNews(true);
    if (health) health.tick();
  }

  function loadQuotes() {
    return run('quotes', async function () {
      let q = {};
      try {
        q = await src.quotes(quoteSymbols());
        if (!Object.keys(q).length) throw new Error('Chưa tải được giá');
      } catch (e) {
        if (!state.quotesAt) {
          $('usp-live').textContent = 'Chưa có giá';
          renderWatch();
        }
        throw e;
      }
      Object.assign(state.quotes, q);
      state.quotesAt = Date.now();
      renderLive();
      renderSectors();
      renderWatch();
      renderChartSum();
      if (state.sym) { renderSymHead(); renderSymStats(); }
      checkAlerts();
    });
  }

  function loadHist() {
    return run('hist', async function () {
      const syms = INDEX_TILES.map((t) => t.id).concat(CHART_IDX, U.sectors.map(sectorEtf), ['SPY']).filter((s, i, a) => s && a.indexOf(s) === i);
      const res = await src.getHistoryBatch(syms, { resolution: 'D', days: 400 }, null, 4);
      let ok = 0;
      Object.keys(res).forEach(function (s) { if (res[s].bars) { state.hist[s] = res[s].bars; ok++; } });
      renderSectors();
      renderIndexChart();
      renderChartSum();
      if (!ok) throw new Error((res[syms[0]] && res[syms[0]].error && res[syms[0]].error.message) || 'Chưa tải được lịch sử');
    });
  }

  function loadScreener() {
    return run('screener', async function () {
      try {
        state.screener = await src.screener();
      } catch (e) {
        if (!state.screener) { renderBreadth(e.message); renderMovers(e.message); }
        throw e;
      }
      state.byTicker = {};
      state.screener.rows.forEach((r) => { state.byTicker[r.ticker] = r; });
      renderBreadth();
      renderMovers();
      if (health) health.refreshValues();
      if (state.sym) { renderSymHead(); renderSymStats(); renderPeers(); if (fund) fund.refresh(); }
    });
  }

  function loadNews(force) {
    return run('news', async function () {
      try {
        state.newsAll = await newsSrc.getDays(0, 7, force);
        renderNewsList($('usp-news'), state.newsAll.filter((it) => newsMatch(it.title || '')).slice(0, 20),
          'Chưa có tin về chứng khoán Mỹ trong 7 ngày gần nhất.');
        if (state.sym) renderSymNews();
      } catch (e) {
        $('usp-news').innerHTML = '<li class="state-msg is-error">' + esc(e.message) + '</li>';
        throw e;
      }
    });
  }

  // Nến 5 năm cho chỉ số / mã (dùng cho khoảng 5N và tổng quan mã).
  async function longBars(sym) {
    if (state.longHist[sym]) return state.longHist[sym];
    const bars = await src.getHistory(sym, { resolution: 'D', days: 1900 });
    state.longHist[sym] = bars;
    return bars;
  }
  function barsFor(sym, period) {
    const need = period === 'y5' ? 1200 : period === 'y1' ? 250 : 0;
    const long = state.longHist[sym];
    if (long) return long;
    const b = state.hist[sym];
    if (b && b.length >= need) return b;
    return null;
  }

  // ---------- Điều khiển ----------

  function segButtons(id, list, cur) {
    $(id).innerHTML = list.map((x) => '<button type="button" data-v="' + x[0] + '"' + (x[0] === cur ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"') +
      '>' + esc(x[1]) + '</button>').join('');
  }
  function segHandler(id, fn) {
    $(id).addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      $(id).querySelectorAll('button[data-v]').forEach(function (x) {
        const on = x === b;
        x.classList.toggle('active', on);
        x.setAttribute('aria-pressed', on);
      });
      fn(b.dataset.v);
      savePrefs();
    });
  }

  function buildControls() {
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    $('usp-symlist').innerHTML = A.usList().map((e) => '<option value="' + esc(e.display || e.symbol) + '">' + esc(e.name || '') + '</option>').join('');
    $('usp-search').addEventListener('submit', function (e) {
      e.preventDefault();
      const raw = $('usp-search-input').value;
      const sym = toSymbol(raw);
      if (!sym) { showNotice('Chưa có mã "' + raw.trim() + '" trong danh sách chứng khoán Mỹ (S&P 500, Nasdaq 100, ETF và chỉ số chính).'); return; }
      $('usp-search-input').value = '';
      $('usp-search-input').blur();
      openSymbol(sym);
    });
    $('usp-chips').addEventListener('click', function (e) {
      const x = e.target.closest('button[data-x]');
      if (x) {
        state.recent = state.recent.filter((s) => s !== x.dataset.x);
        savePrefs();
        if (state.sym === x.dataset.x) setMode(''); else renderChips();
        return;
      }
      const b = e.target.closest('button[data-chip]');
      if (!b) return;
      if (b.dataset.chip === '') setMode(''); else openSymbol(b.dataset.chip);
    });

    segButtons('usp-chart-idx', CHART_IDX.map((s) => [s, IDX_LABEL[s] || s]), state.chartIdx);
    segButtons('usp-chart-p', CHART_P, state.chartP);
    segButtons('usp-sector-p', SECTOR_P, state.secP);
    segButtons('usp-s-p', CHART_P, state.symP);
    segHandler('usp-chart-idx', function (v) { state.chartIdx = v; renderIndexChart(); renderChartSum(); });
    segHandler('usp-chart-p', function (v) { state.chartP = v; renderIndexChart(); renderChartSum(); });
    segHandler('usp-sector-p', function (v) { state.secP = v; renderSectors(); });
    movSegs();
    segHandler('usp-mov-tab', function (v) { state.movTab = v; renderMovers(); });
    segHandler('usp-mov-scope', function (v) { state.movScope = v; renderMovers(); });
    segHandler('usp-s-p', function (v) { state.symP = v; renderSymChart(); });

    $('usp-sectors').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-sector]');
      if (!b) return;
      state.sector = state.sector === b.dataset.sector ? '' : b.dataset.sector;
      renderSectors();
      renderMovers();
      if (state.sector) wall.go('noi-bat');
    });
    $('usp-mov-note').addEventListener('click', function (e) {
      if (e.target.closest('button[data-clear]')) { state.sector = ''; renderSectors(); renderMovers(); }
    });
    ['usp-movers', 'usp-watch', 'usp-s-peers'].forEach(function (id) {
      $(id).addEventListener('click', function (e) {
        const star = e.target.closest('button[data-unwatch]');
        if (star) { toggleWatch(star.dataset.unwatch); return; }
        const go = e.target.closest('button[data-chart]');
        if (go) { openChart(go.dataset.chart); return; }
        const tr = e.target.closest('tr[data-sym]');
        if (tr) openSymbol(tr.dataset.sym);
      });
      $(id).addEventListener('keydown', function (e) {
        const tr = e.target.closest('tr[data-sym]');
        if (tr && (e.key === 'Enter' || e.key === ' ') && e.target === tr) { e.preventDefault(); openSymbol(tr.dataset.sym); }
      });
    });

    $('usp-s-chart').addEventListener('click', function () { if (state.sym) openChart(state.sym); });
    // Báo cáo mã 1 trang (js/world-report.js, nạp khi bấm): nến 5 năm đã tải, chỉ phiên đã đóng cửa.
    if (!VST.symbolReportView) $('usp-s-report').hidden = true;
    $('usp-s-report').addEventListener('click', function () {
      const sym = state.sym, a = A.us(sym), done = function (b) { return VST.usHealth.isClosed(new Date(b.time * 1000).toISOString().slice(0, 10)); };
      VST.symbolReportView.open(shown(sym), async function () {
        const bars = (await longBars(sym)).filter(done), ix = sym === 'SPX' ? null : (await longBars('SPX').catch(function () { return []; })).filter(done);
        const row = state.byTicker[a.ticker], me = STOCK[sym], st = M.stats(bars, null), rs = me && VST.RsRatingCard ? VST.RsRatingCard.saved(sym, 'vst.us.rs.v1') : null;
        const rowOf = function (s) { const x = A.us(s); return x ? state.byTicker[x.ticker] : null; };
        const peers = me ? [sym].concat(U.stocks.filter(function (x) { return x[3] === me.sector && x[0] !== sym && rowOf(x[0]); }).map(function (x) { return x[0]; }).sort(function (x, y) { return (rowOf(y).mcap || 0) - (rowOf(x).mcap || 0); }).slice(0, 5)) : [];
        return VST.worldReport.prepare({ symbol: shown(sym), name: a.name, sub: me ? SECTOR_NAME[me.sector] : a.kind === 'index' ? 'Chỉ số' : 'Quỹ ETF', bars: bars, index: ix, indexName: 'S&P 500', ppy: 252, year: 252, dec: 2, rs: rs, rsNote: 'trong S&P 500 và Nasdaq 100',
          kv: (row && row.mcap ? [['Vốn hóa', usd(row.mcap)]] : []).concat(a.kind === 'index' ? [] : [['GTGD TB 20', usd(st && st.avgValue)]]),
          peers: peers.length > 2 ? { title: 'Cùng ngành, vốn hóa lớn nhất', rows: peers.map(function (s) { const r = rowOf(s) || {}; return { symbol: shown(s), name: nameOf(s), pct: r.pct == null ? null : r.pct / 100, cap: r.mcap ? usd(r.mcap) : '' }; }) } : null,
          note: a.kind === 'index' ? '' : 'Giá theo USD, đã điều chỉnh chia tách.' });
      }, { script: 'world-report.js', api: 'worldReport', also: [['fear-greed.js', 'fearGreed']] });
    });
    $('usp-s-star').addEventListener('click', function () { if (state.sym) toggleWatch(state.sym); });
    $('usp-s-alert').addEventListener('click', function () {
      const sym = state.sym;
      if (!sym || $('usp-al').hidden) return;
      setMode('');
      $('usp-al-sym').value = shown(sym);
      $('usp-al-val').value = '';
      fillAlertValue();
      wall.go('canh-bao');
      $('usp-al-val').focus({ preventScroll: true });
    });

    let timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (state.sym) renderSymChart(); else renderIndexChart(); }, 150);
    });
  }

  function toggleWatch(sym) {
    const i = state.watch.indexOf(sym);
    if (i >= 0) state.watch.splice(i, 1);
    else if (state.watch.length < 40) state.watch.push(sym);
    savePrefs();
    renderWatch();
    if (state.sym) renderSymStar();
    if (i < 0 && !state.quotes[sym]) loadQuotes();
  }

  // ---------- Chế độ xem ----------

  function setMode(sym) {
    wall.close({ now: true });
    if (!sym) symWall.close({ now: true }); // đổi sang mã khác thì ô đang mở giữ nguyên, chỉ thay số
    state.sym = sym;
    $('usp').classList.toggle('sym-mode', !!sym);
    renderChips();
    const url = new URL(location.href);
    if (sym) url.searchParams.set('symbol', shown(sym)); else url.searchParams.delete('symbol');
    try { history.replaceState(null, '', url); } catch (e) { /* bỏ qua */ }
    document.title = (sym ? shown(sym) + ' · ' : '') + 'Thị Trường Mỹ · ThảoChi Stock';
    if (!sym) { if (fund) fund.symbol(null); renderIndexChart(); window.scrollTo({ top: 0 }); drawTiles(); }
  }

  // Khung mở lại us.html?symbol=AAPL (hoặc ?tile=…) khi trang đang chạy: đổi mã ngay, không tải lại trang.
  VST.pageNav = function (search) {
    const q = new URLSearchParams(search), s = toSymbol(q.get('symbol') || ''), t = q.get('tile');
    if (s && (s !== state.sym || !t)) openSymbol(s);
    if (t && !s && state.sym) setMode('');
    if (t) (s ? symWall : wall).open(t); // us.html?tile=nganh, us.html?symbol=AAPL&tile=ket-qua
  };

  function openSymbol(sym, initial) {
    state.recent = [sym].concat(state.recent.filter((s) => s !== sym)).slice(0, 6);
    savePrefs();
    state.symBars = null;
    state.symErr = '';
    state.cs = state.peers = state.symNews = null;
    patCard.reset(sym);
    setMode(sym);
    if (fund) { const a = A.us(sym); fund.symbol(a && a.kind !== 'index' && a.kind !== 'etf' ? a.ticker : null); }
    renderSymAll();
    symWall.sync(); // chỉ số, quỹ ETF: ẩn ô không áp dụng
    if (!initial) window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!state.quotes[sym]) loadQuotes();
    const want = sym;
    run('sym', async function () {
      try {
        const [bars] = await Promise.all([longBars(sym), longBars('SPX').catch(() => null)]);
        if (state.sym !== want) return;
        state.symBars = bars;
        patCard.setBars(sym, bars, { minPct: VST.config.patterns.us.minPct });
      } catch (e) {
        if (state.sym !== want) return;
        state.symErr = e.message || 'Chưa tải được dữ liệu mã.';
        patCard.setBars(sym, null);
        throw e;
      } finally {
        if (state.sym === want) renderSymAll();
      }
    });
  }

  function renderChips() {
    const chips = [['', 'Thị trường']].concat(state.recent.map((s) => [s, shown(s)]));
    $('usp-chips').innerHTML = chips.map(function (c) {
      const on = c[0] === state.sym;
      return '<span class="ov-chip' + (on ? ' active' : '') + '"><button type="button" data-chip="' + esc(c[0]) + '"' +
        (on ? ' aria-current="true"' : '') + '>' + esc(c[1]) + '</button>' +
        (c[0] ? '<button type="button" class="ov-chip-x" data-x="' + esc(c[0]) + '" aria-label="Bỏ ' + esc(c[1]) + ' khỏi danh sách">×</button>' : '') + '</span>';
    }).join('');
  }

  // ---------- Giờ sàn ----------

  function renderSession() {
    const now = Date.now();
    const s = M.session(now);
    $('usp-date').textContent = 'Việt Nam ' + vnDay(now) + ' · New York ' + s.nyTime;
    const el = $('usp-session');
    const next = s.next ? vnTime(s.next.at) : '';
    const nextDay = s.next && new Date(s.next.at).toDateString() !== new Date(now).toDateString() ? ' ' + vnDay(s.next.at) : '';
    const text = {
      pre: 'Trước giờ mở cửa · mở lúc ' + next + ' giờ VN' + (s.early ? ', hôm nay đóng cửa sớm' : ''),
      open: 'Đang giao dịch · đóng cửa ' + (s.early ? 'sớm ' : '') + 'lúc ' + next + ' giờ VN',
      post: 'Giao dịch sau giờ · phiên tới mở lúc ' + next + nextDay,
      closed: (s.reason === 'holiday' ? 'Nghỉ lễ' : s.reason === 'weekend' ? 'Nghỉ cuối tuần' : 'Đóng cửa') + ' · mở lúc ' + next + nextDay,
    }[s.state];
    el.className = 'ov-session ' + (s.state === 'open' ? 'open' : s.state === 'closed' ? 'closed' : 'pre');
    el.querySelector('span').textContent = text;
  }

  function renderLive() {
    const el = $('usp-live');
    const s = M.session(Date.now());
    if (!state.quotesAt) { el.textContent = 'Chưa có giá'; el.className = 'fxp-live off'; return; }
    el.textContent = (s.state === 'open' ? 'Trong phiên' : 'Giá gần nhất') + ' · ' + clock(state.quotesAt);
    el.className = 'fxp-live' + (s.state === 'open' ? ' on' : ' off');
  }

  // ---------- Chỉ số ----------

  function quoteChange(sym) {
    const q = state.quotes[sym];
    if (q && q.price > 0) return { price: q.price, pct: q.prev > 0 ? (q.price / q.prev - 1) * 100 : null, at: q.at };
    const b = state.hist[sym];
    if (b && b.length > 1) return { price: b[b.length - 1].close, pct: M.change(b, 1), at: null };
    return null;
  }

  function renderChartSum() {
    const sym = state.chartIdx;
    const c = quoteChange(sym);
    const bars = barsFor(sym, state.chartP);
    const ch = bars ? M.periodChange(bars, state.chartP, c && c.price) : null;
    $('usp-chart-sum').innerHTML = c ? '<b>' + num(c.price, 2) + '</b>' + '<span>' + pctHtml(c.pct) + ' <span class="dim">1 ngày</span></span>' +
      (ch != null ? '<span>' + pctHtml(ch) + ' <span class="dim">' + PERIOD_TEXT[state.chartP] + '</span></span>' : '') : '';
  }

  function sliceFor(bars, period) {
    if (!bars || !bars.length) return [];
    if (period === 'ytd') {
      const y = new Date(bars[bars.length - 1].time * 1000).getUTCFullYear();
      const from = Date.UTC(y, 0, 1) / 1000;
      let i = bars.findIndex((b) => b.time >= from);
      if (i < 0) i = bars.length - 1;
      return bars.slice(Math.max(0, i - 1));
    }
    const n = M.PERIODS[period] || 252;
    return bars.slice(-(n + 1));
  }

  function renderIndexChart() {
    if (state.sym) return;
    const sym = state.chartIdx, p = state.chartP;
    let bars = barsFor(sym, p);
    if (!bars) {
      if (!state.hist[sym] && !state.last.hist) return;
      $('usp-chart').innerHTML = '<p class="fxp-wait dim">Đang tải…</p>';
      longBars(sym).then(function () { renderIndexChart(); renderChartSum(); }).catch(function (e) {
        $('usp-chart').innerHTML = '<p class="fxp-wait dim">' + esc(e.message) + '</p>';
      });
      return;
    }
    const pts = sliceFor(bars, p);
    const c = quoteChange(sym);
    const live = c && c.price > 0 && pts.length ? pts.concat(liveBar(pts, c)) : pts;
    lineChart($('usp-chart'), [{ pts: live.map((b) => [b.time, b.close]), cls: 'usp-line' }], { label: 'Diễn biến ' + (IDX_LABEL[sym] || sym) });
  }

  // Giá trong phiên chưa có nến ngày: thêm 1 điểm cuối theo giá gần nhất (chỉ khi giá mới hơn nến cuối).
  function liveBar(bars, c) {
    if (!c || !c.at) return [];
    const last = bars[bars.length - 1];
    const day = M.nyParts(c.at * 1000).date;
    const t = Date.parse(day + 'T00:00:00Z') / 1000;
    return t > last.time ? [{ time: t, close: c.price }] : [];
  }

  // Biểu đồ đường SVG có lưới, nhãn trục và con trỏ xem từng ngày. series: [{ pts: [[time, value]], cls, name }].
  // opts.rel: vẽ theo % so với điểm đầu (để so sánh nhiều đường).
  function lineChart(el, series, opts) {
    opts = opts || {};
    const main = series[0];
    if (!main || main.pts.length < 2) { el.innerHTML = '<p class="fxp-wait dim">Chưa đủ dữ liệu để vẽ.</p>'; return; }
    const tr = series.map(function (s) {
      if (!opts.rel || !s.pts.length) return s;
      const base = s.pts[0][1];
      return Object.assign({}, s, { pts: s.pts.map((x) => [x[0], (x[1] / base - 1) * 100]) });
    });
    const W = Math.max(280, el.clientWidth || 600), H = Math.max(180, el.clientHeight || 240);
    const padL = 8, padR = 56, padT = 10, padB = 22;
    let lo = Infinity, hi = -Infinity;
    tr.forEach((s) => s.pts.forEach((x) => { lo = Math.min(lo, x[1]); hi = Math.max(hi, x[1]); }));
    const span = hi - lo || Math.abs(hi) * 0.01 || 1;
    lo -= span * 0.06; hi += span * 0.06;
    const t0 = main.pts[0][0], t1 = main.pts[main.pts.length - 1][0];
    const X = (t) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
    const Y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    const fmtV = (v) => (opts.rel ? pct(v, 1) : num(v, Math.abs(v) >= 1000 ? 0 : 2));
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(opts.label || 'Biểu đồ') + '">';
    for (let k = 0; k <= 4; k++) {
      const v = lo + ((hi - lo) * k) / 4;
      svg += '<line class="usp-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>' +
        '<text class="usp-axis" x="' + (W - padR + 6) + '" y="' + (Y(v) + 4).toFixed(1) + '">' + esc(fmtV(v)) + '</text>';
    }
    if (opts.rel) svg += '<line class="usp-base" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '"/>';
    const up = main.pts[main.pts.length - 1][1] >= main.pts[0][1];
    tr.slice().reverse().forEach(function (s, i) {
      const isMain = i === tr.length - 1;
      const d = s.pts.map((x, j) => (j ? 'L' : 'M') + X(x[0]).toFixed(1) + ' ' + Y(x[1]).toFixed(1)).join('');
      if (isMain) {
        const area = d + 'L' + X(s.pts[s.pts.length - 1][0]).toFixed(1) + ' ' + (H - padB) + 'L' + X(s.pts[0][0]).toFixed(1) + ' ' + (H - padB) + 'Z';
        svg += '<path class="usp-area ' + (up ? 'up' : 'down') + '" d="' + area + '"/>';
      }
      svg += '<path class="' + s.cls + (isMain ? ' ' + (up ? 'up' : 'down') : '') + '" d="' + d + '"/>';
    });
    svg += '<text class="usp-axis" x="' + padL + '" y="' + (H - 6) + '">' + dateShort(t0) + '</text>' +
      '<text class="usp-axis" x="' + (W - padR) + '" y="' + (H - 6) + '" text-anchor="end">' + dateShort(t1) + '</text>' +
      '<line class="usp-cross" x1="0" x2="0" y1="' + padT + '" y2="' + (H - padB) + '" visibility="hidden"/>' +
      '<circle class="usp-dot" r="3.5" cx="0" cy="0" visibility="hidden"/></svg><div class="usp-tip" hidden></div>';
    el.innerHTML = svg;
    const svgEl = el.querySelector('svg'), cross = el.querySelector('.usp-cross'), dot = el.querySelector('.usp-dot'), tip = el.querySelector('.usp-tip');
    const pts = tr[0].pts;
    function show(clientX) {
      const r = svgEl.getBoundingClientRect();
      const x = ((clientX - r.left) / r.width) * W;
      const t = t0 + ((x - padL) / (W - padL - padR)) * (t1 - t0);
      let lo2 = 0, hi2 = pts.length - 1;
      while (hi2 - lo2 > 1) { const m = (lo2 + hi2) >> 1; if (pts[m][0] < t) lo2 = m; else hi2 = m; }
      const i = Math.abs(pts[lo2][0] - t) <= Math.abs(pts[hi2][0] - t) ? lo2 : hi2;
      const px = X(pts[i][0]), py = Y(pts[i][1]);
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.setAttribute('visibility', 'visible');
      let html = '<b>' + dateShort(pts[i][0]) + '</b>';
      tr.forEach(function (s, k) {
        const hit = s.pts.filter((x) => x[0] === pts[i][0])[0];
        if (!hit) return;
        html += '<span>' + (s.name ? esc(s.name) + ' ' : '') + (opts.rel ? pctHtml(hit[1]) : num(hit[1], 2)) +
          (!opts.rel && k === 0 && i > 0 ? ' ' + pctHtml((hit[1] / pts[i - 1][1] - 1) * 100) : '') + '</span>';
      });
      tip.innerHTML = html;
      tip.hidden = false;
      const left = (px / W) * r.width;
      tip.style.left = Math.min(Math.max(0, left - tip.offsetWidth / 2), r.width - tip.offsetWidth) + 'px';
    }
    function hide() { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; }
    svgEl.addEventListener('pointermove', (e) => show(e.clientX));
    svgEl.addEventListener('pointerdown', (e) => show(e.clientX));
    svgEl.addEventListener('pointerleave', hide);
  }

  // ---------- Độ rộng ----------

  function scopeRows(scope) {
    const rows = state.screener ? state.screener.rows : [];
    if (scope === 'all') return rows;
    const bit = scope === 'ndx' ? 'ndx' : 'sp500';
    return rows.filter((r) => r.symbol && STOCK[r.symbol] && STOCK[r.symbol][bit]);
  }

  function renderBreadth(err) {
    const el = $('usp-breadth');
    if (!state.screener) { el.innerHTML = '<p class="fxp-wait dim">' + esc(err || 'Đang tải…') + '</p>'; return; }
    $('usp-breadth-at').textContent = 'Lúc ' + clock(state.screener.at);
    const groups = [['S&P 500', scopeRows('sp500')], ['Nasdaq 100', scopeRows('ndx')], ['Toàn thị trường', state.screener.partial ? [] : scopeRows('all')]];
    el.innerHTML = groups.map(function (g) {
      const b = M.breadth(g[1]);
      if (!b.total) return '';
      const w = (n) => ((n / b.total) * 100).toFixed(1);
      return '<div class="usp-br">' +
        '<div class="usp-br-head"><b>' + esc(g[0]) + '</b><span class="dim">' + num(b.total, 0) + ' mã' +
          (b.mcapUpPct != null ? ' · vốn hóa tăng ' + num(b.mcapUpPct, 0) + '%' : '') + '</span></div>' +
        '<div class="usp-br-bar" role="img" aria-label="' + b.up + ' mã tăng, ' + b.flat + ' đứng giá, ' + b.down + ' mã giảm">' +
          '<i class="up" style="width:' + w(b.up) + '%"></i><i class="ref" style="width:' + w(b.flat) + '%"></i><i class="down" style="width:' + w(b.down) + '%"></i></div>' +
        '<div class="usp-br-nums"><span class="up">▲ ' + num(b.up, 0) + '</span><span class="ref">■ ' + num(b.flat, 0) + '</span><span class="down">▼ ' + num(b.down, 0) + '</span>' +
          '<span class="dim">≥ +5%: ' + num(b.up5, 0) + ' · ≤ −5%: ' + num(b.down5, 0) + '</span></div></div>';
    }).join('') + (state.screener.partial ? '<p class="fxp-note dim">Tính theo giá Yahoo của các mã S&amp;P 500 và Nasdaq 100. ' + ALL_LINK + '</p>' : '');
  }

  // ---------- 11 ngành ----------

  function renderSectors() {
    const p = state.secP;
    const val = function (sym) {
      if (!sym) return null;
      if (p === 'd1') { const c = quoteChange(sym); return c ? c.pct : null; }
      const b = state.hist[sym];
      const q = state.quotes[sym];
      return b ? M.periodChange(b, p, q && q.price) : null;
    };
    const list = U.sectors.map((s) => ({ id: s.id, name: s.name, etf: s.etf, v: val(sectorEtf(s)) }));
    if (!list.some((x) => x.v != null)) return;
    const bench = val('SPY');
    state.secList = { list: list, bench: bench, text: SECTOR_P.find((x) => x[0] === p)[1].toLowerCase() };
    list.sort((a, b) => (b.v == null ? -1e9 : b.v) - (a.v == null ? -1e9 : a.v));
    const max = Math.max.apply(null, list.map((x) => Math.abs(x.v || 0)).concat([Math.abs(bench || 0), 0.1]));
    const pos = (v) => (50 + (v / max) * 50).toFixed(1);
    $('usp-sectors').innerHTML = list.map(function (x) {
      const v = x.v;
      const left = v == null ? 50 : Math.min(50, +pos(v)), width = v == null ? 0 : Math.abs(+pos(v) - 50);
      const on = state.sector === x.id;
      return '<li><button type="button" class="usp-bar-row' + (on ? ' active' : '') + '" data-sector="' + x.id + '" aria-pressed="' + on + '">' +
        '<span class="usp-bar-name">' + esc(x.name) + ' <span class="dim">' + esc(x.etf) + '</span></span>' +
        '<span class="usp-bar-track">' + (bench != null ? '<i class="usp-bar-bench" style="left:' + pos(bench) + '%"></i>' : '') +
          '<i class="usp-bar-fill ' + sign(v) + '" style="left:' + left + '%;width:' + width + '%"></i></span>' +
        '<span class="usp-bar-v">' + pctHtml(v) + '</span></button></li>';
    }).join('') + (bench != null ? '<li class="usp-bar-foot dim">S&amp;P 500 (SPY) cùng kỳ: ' + pctHtml(bench) + '</li>' : '');
  }

  // ---------- Cổ phiếu nổi bật ----------

  function rowName(r) {
    const s = r.symbol && STOCK[r.symbol];
    return s ? s.name : r.name;
  }

  // Nút chọn danh sách và phạm vi: không có bảng Nasdaq thì phạm vi rộng nhất là danh sách của web, không có khối lượng thì bỏ "GTGD lớn".
  function movSegs() {
    const part = state.screener && state.screener.partial, noVol = !!part && !state.screener.rows.some((r) => r.vol > 0);
    if (noVol && state.movTab === 'value') state.movTab = 'mcap';
    $('usp-movers').closest('table').classList.toggle('no-vol', noVol);
    segButtons('usp-mov-tab', MOV_TABS.filter((x) => !(noVol && x[0] === 'value')), state.movTab);
    segButtons('usp-mov-scope', MOV_SCOPES.map((x) => (part && x[0] === 'all' ? ['all', num(state.screener.rows.length, 0) + ' mã'] : x)), state.movScope);
  }

  function renderMovers(err) {
    const body = $('usp-movers');
    if (!state.screener) { body.innerHTML = '<tr><td colspan="5" class="fxp-empty dim">' + esc(err || 'Đang tải…') + '</td></tr>'; return; }
    movSegs();
    let rows = scopeRows(state.movScope);
    if (state.sector) rows = rows.filter((r) => r.symbol && STOCK[r.symbol] && STOCK[r.symbol].sector === state.sector);
    if (state.movTab === 'value') rows = rows.filter((r) => r.vol > 0);
    if (state.movTab === 'mcap') rows = rows.filter((r) => r.mcap > 0);
    const list = M.movers(rows, state.movTab, 20, { minMcap: state.movScope === 'all' && !state.screener.partial ? 2e9 : 0 });
    body.innerHTML = list.length ? list.map(function (r) {
      const open = r.symbol ? ' data-sym="' + esc(r.symbol) + '" tabindex="0"' : '';
      return '<tr' + open + '><td class="fxp-left"><span class="fxp-pair"><b>' + esc(r.ticker) + '</b><span class="dim">' + esc(rowName(r)) + '</span></span></td>' +
        '<td class="fxp-num">' + price(r.price) + '</td><td class="fxp-num">' + pctHtml(r.pct) + '</td>' +
        '<td class="fxp-num fxp-opt">' + (r.vol > 0 ? usd(r.price * r.vol) : '–') + '</td><td class="fxp-num fxp-opt">' + (r.mcap > 0 ? usd(r.mcap) : '–') + '</td></tr>';
    }).join('') : '<tr><td colspan="5" class="fxp-empty dim">Không có mã phù hợp.</td></tr>';
    const sec = state.sector ? SECTOR_NAME[state.sector] : '';
    $('usp-mov-note').innerHTML = (sec ? 'Đang lọc ngành <b>' + esc(sec) + '</b>. <button type="button" class="btn btn-sm" data-clear="1">Bỏ lọc</button> ' : '') +
      (state.screener.partial ? 'Giá Yahoo lúc ' + clock(state.screener.at) + ', vốn hóa = giá × số cổ phiếu trong hồ sơ SEC. ' + ALL_LINK
        : 'Bảng giá Nasdaq lúc ' + clock(state.screener.at) + (state.movScope === 'all' ? '; mã ngoài S&P 500 / Nasdaq 100 chưa mở được tổng quan.' : '.'));
  }

  // ---------- Danh mục theo dõi ----------

  function renderWatch() {
    const body = $('usp-watch');
    if (!state.watch.length) { body.innerHTML = '<tr><td colspan="4" class="fxp-empty dim">Chưa theo dõi mã nào.</td></tr>'; return; }
    body.innerHTML = state.watch.map(function (s) {
      const c = quoteChange(s);
      return '<tr data-sym="' + esc(s) + '" tabindex="0"><td class="fxp-left"><span class="fxp-pair"><b>' + esc(shown(s)) + '</b><span class="dim">' + esc(nameOf(s)) + '</span></span></td>' +
        '<td class="fxp-num">' + (c ? price(c.price) : '–') + '</td><td class="fxp-num">' + (c ? pctHtml(c.pct) : '–') + '</td>' +
        '<td class="go-chart-col"><button type="button" class="fxp-star on" data-unwatch="' + esc(s) + '" aria-label="Bỏ theo dõi ' + esc(shown(s)) + '">★</button></td></tr>';
    }).join('');
  }

  // ---------- Tin tức ----------

  function renderNewsList(el, items, empty) {
    if (!items.length) { el.innerHTML = '<li class="dim">' + esc(empty) + '</li>'; return; }
    el.innerHTML = items.map(function (it) {
      const link = /^https?:\/\//.test(it.link || '') ? it.link : '';
      const title = esc(it.title || '');
      return '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : '<span>' + title + '</span>') +
        '<span class="fxp-news-m dim">' + esc(it.source || '') + (it.time ? ' · ' + ago(it.time * 1000) : '') + '</span></li>';
    }).join('');
  }

  // ---------- Tổng quan một mã ----------

  function renderSymAll() {
    if (!state.sym) return;
    renderSymHead();
    renderSymChart();
    renderSymStats();
    renderConsult();
    renderPeers();
    renderSymNews();
    if (fund) fund.refresh();
  }

  function symQuote() {
    const sym = state.sym;
    const c = quoteChange(sym);
    if (c) return c;
    const b = state.symBars;
    return b && b.length > 1 ? { price: b[b.length - 1].close, pct: M.change(b, 1) } : null;
  }

  function renderSymStar() {
    const on = state.watch.indexOf(state.sym) >= 0;
    $('usp-s-star').textContent = on ? '★ Đang theo dõi' : '☆ Theo dõi';
    $('usp-s-star').setAttribute('aria-pressed', on);
  }

  function renderSymHead() {
    const sym = state.sym, a = A.us(sym);
    if (!a) return;
    const row = state.byTicker[a.ticker];
    $('usp-s-sym').textContent = shown(sym);
    const kind = a.kind === 'index' ? 'Chỉ số' : a.kind === 'etf' ? 'Quỹ ETF' : (a.sectorName || (row && row.sector) || 'Cổ phiếu');
    $('usp-s-name').textContent = a.name + ' · ' + kind + (row && row.industry ? ' · ' + row.industry : '');
    const c = symQuote();
    const chg = c && c.pct != null && state.quotes[sym] && state.quotes[sym].prev ? c.price - state.quotes[sym].prev : null;
    $('usp-s-price').innerHTML = c ? '<b>' + price(c.price) + (a.kind === 'index' ? '' : ' $') + '</b>' +
      '<span class="' + sign(c.pct) + '">' + (chg != null ? (chg > 0 ? '+' : '') + price(chg) + ' · ' : '') + pct(c.pct) + '</span>' +
      (c.at ? '<span class="dim">' + (M.session(Date.now()).state === 'open' ? 'Trong phiên, ' : 'Giá đóng cửa gần nhất, ') + clock(c.at * 1000) + ' giờ VN</span>' : '') : '';
    $('usp-s-alert').hidden = a.kind === 'index';
    renderSymStar();
  }

  function renderSymChart() {
    const el = $('usp-s-chartbody');
    if (!state.sym) return;
    if (!state.symBars) {
      el.innerHTML = '<p class="fxp-wait dim">' + esc(state.symErr || 'Đang tải…') + '</p>';
      $('usp-s-sum').innerHTML = '';
      return;
    }
    const pts = sliceFor(state.symBars, state.symP);
    const series = [{ pts: pts.map((b) => [b.time, b.close]), cls: 'usp-line', name: shown(state.sym) }];
    const spx = state.longHist.SPX;
    if (spx && state.sym !== 'SPX' && pts.length) {
      const from = pts[0].time;
      const b = spx.filter((x) => x.time >= from);
      if (b.length > 1) series.push({ pts: b.map((x) => [x.time, x.close]), cls: 'usp-line bench', name: 'S&P 500' });
    }
    lineChart(el, series, { rel: series.length > 1, label: 'Diễn biến giá ' + shown(state.sym) });
    const c = symQuote();
    const ch = M.periodChange(state.symBars, state.symP, c && c.price);
    const bch = spx && state.sym !== 'SPX' ? M.periodChange(spx, state.symP) : null;
    $('usp-s-sum').innerHTML = ch != null ? '<span>' + pctHtml(ch) + ' <span class="dim">' + PERIOD_TEXT[state.symP] + '</span></span>' +
      (bch != null ? '<span class="dim">S&amp;P 500 ' + pctHtml(bch) + '</span>' : '') : '';
  }

  function renderSymStats() {
    const el = $('usp-s-stats');
    if (!state.symBars) { el.innerHTML = state.symErr ? '<div class="state-msg is-error">' + esc(state.symErr) + '</div>' : '<div class="state-msg is-loading">Đang tải…</div>'; return; }
    const a = A.us(state.sym);
    const c = symQuote();
    const st = M.stats(state.symBars, state.sym === 'SPX' ? null : state.longHist.SPX, c && c.price);
    const row = a && state.byTicker[a.ticker];
    const r = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    const dShort = (t) => (t ? ' (' + dateShort(t).slice(0, 5) + ')' : '');
    const isIndex = a && a.kind === 'index';
    el.innerHTML = st ? [
      row && row.mcap ? r('Vốn hóa', usd(row.mcap)) : '',
      r('Cao nhất 52 tuần', price(st.hi) + dShort(st.hiTime)),
      r('Thấp nhất 52 tuần', price(st.lo) + dShort(st.loTime)),
      st.pos != null ? r('Vị trí trong khoảng', Math.round(st.pos * 100) + '%<span class="fxp-dt-range"><i style="left:' + (st.pos * 100).toFixed(1) + '%"></i></span>') : '',
      r('1 tháng', pctHtml(st.m1)),
      r('Từ đầu năm', pctHtml(st.ytd)),
      r('1 năm', pctHtml(st.y1)),
      st.rel1y != null ? r('So với S&amp;P 500 (1 năm)', pctHtml(st.rel1y) + ' <span class="dim">điểm %</span>') : '',
      r('Biến động năm hóa', st.vol != null ? num(st.vol, 1) + '%' : '–'),
      st.beta != null ? r('Beta (1 năm)', num(st.beta, 2)) : '',
      isIndex ? '' : r('KL trung bình 20 phiên', volume(st.avgVol)),
      isIndex ? '' : r('GTGD trung bình 20 phiên', usd(st.avgValue)),
    ].join('') : '<div class="dim">Chưa đủ dữ liệu.</div>';
  }

  function renderConsult() {
    const el = $('usp-s-consult');
    if (!state.symBars) { el.innerHTML = '<p class="fxp-wait dim">' + esc(state.symErr || 'Đang tải…') + '</p>'; return; }
    const ccfg = VST.config && VST.config.consult;
    if (!VST.consult || !ccfg) { el.innerHTML = '<p class="state-msg is-empty">Chưa có cấu hình hội chẩn.</p>'; return; }
    // Phiên đang chạy chưa đủ khối lượng: chấm trên các phiên đã đóng cửa.
    let bars = state.symBars;
    const s = M.session(Date.now());
    if ((s.state === 'open' || s.state === 'pre') && bars.length && new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10) === s.nyDate) bars = bars.slice(0, -1);
    const r = state.cs = VST.consult.analyze(bars, ccfg);
    if (!r) { el.innerHTML = '<p class="dim">Chưa đủ ' + VST.consult.MIN_BARS + ' phiên để phân tích.</p>'; return; }
    const sum = r.cards[r.cards.length - 1];
    const VC = { 'MUA': 'buy', 'THEO DÕI': 'watch', 'BÁN': 'sell' };
    el.innerHTML = '<div class="ov-cs-top"><span class="an-verdict ' + (VC[r.verdict] || '') + '">' + esc(r.verdict) + '</span>' +
      '<b class="an-score lv-' + VST.consult.level(sum.score, ccfg) + '">' + num(sum.score, 2) + '</b></div>' +
      '<p class="fxp-note dim">' + esc(sum.note || '') + '</p>' +
      '<ul class="ov-cs">' + r.cards.slice(0, -1).map(function (x) {
        const lv = VST.consult.level(x.score, ccfg);
        return '<li title="' + esc(x.note || '') + '"><span>' + esc(x.label) + '</span><span class="an-bar"><i class="lv-' + lv + '" style="width:' +
          Math.round(x.score * 100) + '%"></i></span><b class="an-score lv-' + lv + '">' + num(x.score, 2) + '</b></li>';
      }).join('') + '</ul><p class="fxp-note dim">Theo nến ngày đến phiên ' + dateShort(r.time) + '.</p>';
  }

  function renderPeers() {
    const body = $('usp-s-peers');
    const a = A.us(state.sym);
    const me = STOCK[state.sym];
    if (!a) return;
    let list;
    if (me) {
      list = U.stocks.filter((x) => x[3] === me.sector).map((x) => x[0]);
      $('usp-s-peers-title').textContent = 'Cùng ngành · ' + (SECTOR_NAME[me.sector] || '');
    } else {
      // ETF / chỉ số: các ETF và chỉ số khác.
      list = U.etfs.map((x) => x[0]).concat(U.indices.map((x) => x[0]));
      $('usp-s-peers-title').textContent = a.kind === 'index' ? 'Chỉ số và ETF khác' : 'ETF khác';
    }
    const rowOf = (s) => { const x = A.us(s); return x ? state.byTicker[x.ticker] : null; };
    list.sort((x, y) => ((rowOf(y) || {}).mcap || 0) - ((rowOf(x) || {}).mcap || 0));
    const top = list.filter((s) => s !== state.sym).slice(0, me ? 10 : 12);
    if (me) top.unshift(state.sym);
    state.peers = top.map(function (s) { const r = rowOf(s), c = r || quoteChange(s); return { s: s, pct: c ? c.pct : null }; });
    body.innerHTML = top.map(function (s) {
      const r = rowOf(s), c = r ? { price: r.price, pct: r.pct } : quoteChange(s);
      return '<tr data-sym="' + esc(s) + '" tabindex="0"' + (s === state.sym ? ' class="usp-cur"' : '') + '><td class="fxp-left"><span class="fxp-pair"><b>' + esc(shown(s)) +
        '</b><span class="dim">' + esc(nameOf(s)) + '</span></span></td><td class="fxp-num">' + (c ? price(c.price) : '–') + '</td>' +
        '<td class="fxp-num">' + (c ? pctHtml(c.pct) : '–') + '</td><td class="fxp-num fxp-opt">' + (r ? usd(r.mcap) : '–') + '</td></tr>';
    }).join('') || '<tr><td colspan="4" class="fxp-empty dim">Chưa có dữ liệu.</td></tr>';
    // ETF / chỉ số không có trong bảng giá Nasdaq: tải giá riêng một lần.
    const missing = top.filter((s) => !rowOf(s) && !state.quotes[s] && !state.peerAsked[s]);
    if (missing.length) {
      missing.forEach((s) => { state.peerAsked[s] = 1; });
      src.quotes(missing).then(function (q) { Object.assign(state.quotes, q); if (state.sym) renderPeers(); }).catch(function () { /* bỏ qua */ });
    }
  }

  function renderSymNews() {
    const a = A.us(state.sym);
    if (!a) return;
    const core = String(a.name || '').replace(/\(.*?\)/g, '').replace(/,?\s+(Inc\.?|Corp\.?|Corporation|Company|Co\.?|Ltd\.?|plc|Holdings?|Group|Class [A-C]|N\.V\.|S\.A\.|Incorporated|& Co\.?)$/gi, '')
      .replace(/,?\s+(Inc\.?|Corp\.?|Corporation|Company|Holdings?|Group|Platforms|Technologies|Systems)$/gi, '').trim();
    const kw = core && core.length >= 3 ? [core] : [];
    const tick = shown(state.sym);
    const tickRe = tick.length >= 2 ? new RegExp('(?<![\\p{L}\\p{N}.])' + tick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'u') : null;
    const m = kw.length ? VST.news.matcher(null, kw) : () => false;
    const items = state.newsAll.filter((it) => m(it.title || '') || (tickRe && tickRe.test(it.title || ''))).slice(0, 10);
    state.symNews = items;
    renderNewsList($('usp-s-news'), items, state.newsAll.length ? 'Chưa có tin nhắc tới ' + tick + ' trong 7 ngày gần nhất.' : 'Đang tải…');
    const all = items.length ? [] : state.newsAll.filter((it) => newsMatch(it.title || '')).slice(0, 10);
    if (all.length) { // như mặt ô: nói rõ rồi hiện tin chung
      renderNewsList($('usp-s-news'), all);
      $('usp-s-news').innerHTML = '<li class="dim">Chưa có tin nhắc tới ' + esc(tick) + ' trong 7 ngày gần nhất, dưới đây là tin chung về chứng khoán Mỹ.</li>' + $('usp-s-news').innerHTML;
    }
  }

  // ---------- Cảnh báo giá ----------
  // Hàm thuần VST.priceAlerts; lưu localStorage ALERT_KEY; kiểm mỗi lần tải giá khi trang đang mở (và ở mọi trang qua js/shell-alerts.js);
  // % so với giá đóng cửa phiên trước.

  function saveAlerts() { try { localStorage.setItem(ALERT_KEY, JSON.stringify(alerts.list)); } catch (e) { /* bỏ qua */ } }
  function alertText(a) {
    const o = pa.op(a.op);
    return shown(a.symbol) + ' ' + o.label.replace(' (%)', '') + ' ' + (o.unit === 'pct' ? num(a.value, 2) + '%' : price(a.value) + ' $');
  }
  function quoteOf(sym) {
    const c = quoteChange(sym);
    return c && c.price > 0 ? { price: c.price, pct: c.pct } : null;
  }
  function fillAlertValue() {
    const o = pa.op($('usp-al-op').value), sym = toSymbol($('usp-al-sym').value), q = sym ? quoteOf(sym) : null;
    $('usp-al-val').value = o && o.unit === 'pct' ? '2' : q ? String(+q.price.toFixed(2)).replace('.', ',') : '';
  }

  function buildAlerts() {
    try { alerts.list = pa.normalize(JSON.parse(localStorage.getItem(ALERT_KEY) || '[]')).filter((a) => A.us(a.symbol)); } catch (e) { alerts.list = []; }
    // Khung web cũng kiểm cảnh báo Mỹ ở mọi trang (js/shell-alerts.js) → đọc lại khi danh sách đổi để không báo hai lần.
    window.addEventListener('storage', function (e) {
      if (e.key !== ALERT_KEY) return;
      try { alerts.list = pa.normalize(JSON.parse(localStorage.getItem(ALERT_KEY) || '[]')).filter((a) => A.us(a.symbol)); } catch (err) { return; }
      renderAlerts();
    });
    $('usp-al-op').innerHTML = pa.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('');
    $('usp-al-op').addEventListener('change', fillAlertValue);
    $('usp-al-sym').addEventListener('change', fillAlertValue);
    $('usp-al-val').addEventListener('focus', function () { if (!this.value) fillAlertValue(); });
    $('usp-al-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const sym = toSymbol($('usp-al-sym').value);
      if (!sym) { $('usp-al-msg').textContent = 'Nhập mã Mỹ có trong danh sách, ví dụ AAPL.'; return; }
      const a = pa.clean({ symbol: sym, op: $('usp-al-op').value, value: parseNum($('usp-al-val').value), created: Date.now() });
      if (!a) { $('usp-al-msg').textContent = 'Nhập mức giá hoặc % lớn hơn 0.'; return; }
      if (alerts.list.length >= pa.MAX) { $('usp-al-msg').textContent = 'Đã đủ ' + pa.MAX + ' cảnh báo, hãy xóa bớt.'; return; }
      const q0 = quoteOf(sym), dd = pa.dotDecimal ? pa.dotDecimal(a, $('usp-al-val').value, q0 && q0.price) : null; // "185.5" kiểu tiếng Anh vẫn đúng
      if (dd != null) a.value = dd;
      const dt = pa.dotThousands ? pa.dotThousands(a, $('usp-al-val').value, q0 && q0.price) : null; // "1.700" khi giá 1.700 USD → 1700
      if (dt != null) a.value = dt;
      a.id = sym + '-' + a.op + '-' + a.value + '-' + a.created;
      alerts.list.unshift(a);
      const q = quoteOf(sym);
      if (q) alerts.prev[sym] = q.price; else loadQuotes();
      saveAlerts();
      $('usp-al-msg').textContent = 'Đã thêm. Cảnh báo được kiểm vài phút một lần khi web đang mở ở bất kỳ trang nào.';
      renderAlerts();
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
    });
    $('usp-al-list').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-al]');
      if (!b) return;
      const id = b.dataset.al;
      if (b.dataset.act === 'del') alerts.list = alerts.list.filter((a) => a.id !== id);
      else alerts.list.forEach(function (a) { if (a.id === id) { a.firedAt = 0; a.firedPrice = 0; } });
      saveAlerts();
      renderAlerts();
    });
    renderAlerts();
  }

  function checkAlerts() {
    if (!pa || !alerts.list.length) return;
    let fired = false;
    const seen = {};
    alerts.list.forEach(function (a) {
      if (a.firedAt) return;
      const q = seen[a.symbol] || (seen[a.symbol] = quoteOf(a.symbol));
      if (!q || !pa.check(a, alerts.prev[a.symbol], q)) return;
      a.firedAt = Date.now(); a.firedPrice = q.price;
      fired = true;
      const msg = 'Cảnh báo giá: ' + alertText(a) + ' (giá ' + price(q.price) + ' $).';
      showNotice(msg);
      try { if (window.Notification && Notification.permission === 'granted') new Notification('ThảoChi Stock', { body: msg }); } catch (e) { /* bỏ qua */ }
    });
    Object.keys(seen).forEach(function (s) { if (seen[s]) alerts.prev[s] = seen[s].price; });
    if (fired) { saveAlerts(); renderAlerts(); }
  }

  function renderAlerts() {
    $('usp-al-list').innerHTML = alerts.list.length ? alerts.list.map(function (a) {
      return '<li class="' + (a.firedAt ? 'fired' : '') + '"><span>' + esc(alertText(a)) +
        (a.firedAt ? ' <span class="dim">đã báo lúc ' + new Date(a.firedAt).toLocaleString('vi-VN') + '</span>' : '') + '</span>' +
        (a.firedAt ? '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="on">Bật lại</button>' : '') +
        '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="del" aria-label="Xóa cảnh báo">×</button></li>';
    }).join('') : '<li class="state-msg is-empty">Chưa có cảnh báo.</li>';
  }

  // ---------- Lưới ô (js/wall.js, mặt ô ở js/us-tiles.js) ----------
  // Thẻ nằm sẵn trong ô của nó, mặt ô chỉ đọc số trang đã tính. Bố cục người dùng xếp lưu riêng: vst.us.wall.v1 (thị trường), vst.us.symwall.v1 (từng mã, chung mọi mã).
  function drawTiles() { const w = state.sym ? symWall : wall; if (w) w.refresh(); }

  function startWalls() {
    // Đường giá của một thẻ biểu đồ: { vals, pct (%), bench } theo khoảng đang chọn.
    const track = function (bars, period, c) {
      const l = sliceFor(bars, period);
      return { vals: l.map((b) => b.close).concat(liveBar(l.length ? l : bars, c).map((b) => b.close)), pct: M.periodChange(bars, period, c && c.price) };
    };
    const capOf = function (row) { const c = state.sym && symQuote(); return row && row.mcap ? (c && c.price && row.price ? row.mcap * c.price / row.price : row.mcap) : null; };
    const o = {
      $: $, state: state, health: health, fund: fund, pat: patCard, index: INDEX_TILES, idxLabel: IDX_LABEL, periodText: PERIOD_TEXT,
      fmt: { num: num, price: price, pct: pct, usd: usd, shown: shown, name: nameOf }, change: quoteChange, scope: scopeRows, asset: (s) => A.us(s), symQuote: symQuote, cap: capOf,
      row: (s) => { const a = A.us(s); return a ? state.byTicker[a.ticker] || null : null; },
      kindText: (s) => { const a = A.us(s) || {}; return a.kind === 'index' ? 'Chỉ số' : a.kind === 'etf' ? 'Quỹ ETF' : a.sectorName || 'Cổ phiếu'; },
      indexVals: () => { const b = barsFor(state.chartIdx, state.chartP); return b ? track(b, state.chartP, quoteChange(state.chartIdx)) : null; },
      symVals: () => { if (!state.symBars) return null; const d = track(state.symBars, state.symP, symQuote()), x = state.longHist.SPX; d.bench = x && state.sym !== 'SPX' ? M.periodChange(x, state.symP) : null; return d; },
      news: () => state.newsAll.filter((it) => newsMatch(it.title || '')),
      alerts: () => alerts.list.filter((a) => !a.firedAt).map((a) => { const op = pa.op(a.op); return [shown(a.symbol) + ' ' + op.label.replace(' (%)', ''), op.unit === 'pct' ? num(a.value, 2) + '%' : price(a.value) + ' $']; }),
    };
    const phone = () => matchMedia('(max-width: 699px)').matches, around = () => [document.querySelector('.usp-hero')];
    wall = new VST.Wall({ root: $('usp-wall'), prefKey: 'vst.us.wall.v1', groups: VST.usTiles.GROUPS, onOpen: (id) => { if (id === 'lich-bao-cao' && fund) fund.cal(); }, phone: phone, around: around, even: true, tiles: VST.usTiles.build(o) });
    symWall = new VST.Wall({ root: $('usp-s-wall'), prefKey: 'vst.us.symwall.v1', groups: VST.usTiles.SYM_GROUPS, phone: phone, around: around, even: true, tiles: VST.usTiles.symbol(o) });
  }
});
