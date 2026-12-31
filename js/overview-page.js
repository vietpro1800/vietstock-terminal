// Trang Tổng quan (overview.html): lời chào + trạng thái phiên, rồi lưới ô nhỏ (js/wall.js, mặt ô js/overview-tiles.js), bấm ô thì nở ra thẻ đủ chức năng:
// chỉ số (ô dẫn sang Đồ thị kỹ thuật),
// độ rộng HOSE/HNX/UPCoM/VN30 (giá cả sàn VST.MarketSnapshotSource + realtime SSI), tác động lên VN-Index | VN30 (js/impact.js),
// Radar sự kiện trong phiên (js/radar.js), khối ngoại toàn thị trường 20 phiên (rê chuột / chạm cột xem giá trị), Tin thị trường (news-crawler, bộ nhớ đệm chung
// của khung — tải sẵn lúc vào web). Mọi thẻ tải số ngay lúc mở trang để ô nhỏ có số, không chờ bấm. Hàm tính nằm ở js/overview.js.
// Ô tìm kiếm trong thẻ lời chào chọn một mã → chế độ "tổng quan mã" (js/overview-symbol.js) thay cho các thẻ thị trường;
// hàng chip chuyển giữa Thị trường và các mã xem gần đây (lưu localStorage vst.overview.v1). overview.html?symbol=HPG mở thẳng mã.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {

  // Nút "?" giải thích thẻ Nổi bật phiên (js/help-tips.js).
  if (VST.helpTips) VST.helpTips.mount({
    'ov-fg-title': 'Chỉ số tự tính 0–100 đo tâm lý thị trường chứng khoán Việt Nam, theo cách của CNN Fear & Greed: gộp 6 thành phần (đà tăng VN-Index, biến động kiểu VIX, khối lượng phiên tăng/giảm, số mã lập đỉnh/đáy 52 tuần, số mã tăng/giảm, % mã trên MA50), mỗi thành phần chấm theo vị trí so với 250 phiên gần nhất rồi lấy trung bình. Dưới 25 là sợ hãi tột độ, trên 75 là tham lam tột độ. Không phải số liệu chính thức; xem mục Cách tính trong thẻ.',
    'ov-s-fg-title': 'Chỉ số 0–100 đo tâm lý với riêng mã này, cùng cách chấm như bản thị trường nhưng 6 thành phần tính từ chính mã: đà so MA125, biến động kiểu VIX của mã, khối lượng phiên tăng/giảm, vị trí trong biên độ 52 tuần, RSI 14, mạnh/yếu so với VN-Index 20 phiên. Điểm so với lịch sử của chính mã. Không phải số liệu chính thức; xem mục Cách tính trong thẻ.',
    'ov-vb-title': 'Giống biểu đồ Price Bands của Bloomberg: mỗi phiên lấy giá chia số liệu 4 quý gần nhất để ra P/E (hoặc P/B), rồi vẽ 5 dải = số liệu hiện tại × (trung bình, ± 1 và ± 2 độ lệch chuẩn) trong khung đang chọn. Giá nằm gần dải trên là đang đắt so với lịch sử, gần dải dưới là rẻ. Bấm P/E hoặc P/B trong bảng để đổi dải. Không có bản dự phóng 12 tháng tới.',
    'ov-s-vb-title': 'Như thẻ Dải định giá VN-Index nhưng cho riêng mã này: P/E, P/B (và P/CF, P/S khi có số liệu) so với trung bình ± độ lệch chuẩn của chính mã trong khung đang chọn, cùng mức giá tương ứng. Bấm một dòng trong bảng để vẽ dải theo chỉ số đó.',
    'ov-bul-title': 'Bản tin viết sẵn từ chính số liệu trên trang: chỉ số, độ rộng, thanh khoản, mã dẫn dắt, ngành, khối ngoại, kỹ thuật và tâm lý. Câu chữ theo quy tắc cố định, không phải AI viết. Bấm Sao chép để lấy chữ thuần dán vào Word hoặc Zalo, bấm Tải ảnh để có ảnh bản tin PNG. Trong phiên là bản tạm tính, sau giờ đóng cửa là bản chốt. Mục Trước phiên tóm tắt chứng khoán Mỹ, vàng, dầu, Bitcoin đêm qua và cho biết VN-Index từng phản ứng ra sao trong những lần tương tự.',
    'ov-bav-title': 'Đo sức khỏe bên trong thị trường: bao nhiêu mã thật sự tham gia nhịp tăng hay giảm. Đường tăng/giảm cộng dồn số mã tăng trừ số mã giảm; McClellan đo đà của độ rộng (trên 0 là phe mua chiếm ưu thế); đỉnh/đáy mới và % mã trên MA cho biết xu hướng lan rộng hay thu hẹp. Chỉ số tăng mà các thước đo này yếu đi là tín hiệu cần thận trọng. Rê chuột hoặc chạm một biểu đồ, cả 6 biểu đồ cùng hiện số của phiên đó.',
    'ov-mhl-title': 'Một con số từ 0 đến 100 gộp xu hướng VN-Index, nhịp thị trường, độ rộng, đà độ rộng và số mã lập đỉnh hoặc đáy. Từ 70 là khỏe, dưới 30 là rất yếu. Bấm từng phần để tới thẻ chi tiết.',
    'ov-mtm-title': 'Đếm dấu chân tiền lớn trên VN-Index. Ngày phân phối là phiên giảm từ 0,2% với khối lượng cao hơn phiên trước; gom nhiều ngày trong 25 phiên là dấu hiệu bán ra. Sau nhịp giảm, phiên tăng từ 1,2% kèm khối lượng cao hơn, từ ngày thứ 4 của nhịp hồi, gọi là ngày bùng nổ theo đà và mở đầu xu hướng tăng mới.',
    'ov-rsr-title': 'RS so sánh mức tăng giá 3 đến 12 tháng của một mã với mọi mã khác rồi xếp từ 1 đến 99. Mã dẫn dắt nhịp tăng thường có RS từ 80 trở lên. Mục RS dẫn trước giá tìm mã khỏe hơn VN-Index dù giá chưa vượt đỉnh. Mục Theo ngành cho biết ngành nào đang khỏe lên hay yếu đi.',
    'ov-sfl-title': 'Mỗi phiên, giá trị khớp lệnh của mã tăng giá tính là tiền vào, của mã giảm giá là tiền ra, cộng theo ngành. Thanh bên trái là số ròng trong số phiên đang chọn, lưới bên phải cho thấy tiền luân chuyển giữa các ngành qua từng phiên. Bấm một ngành để xem mã nào hút tiền, mã nào mất tiền.',
    'ov-ins-title': 'Lãnh đạo, người nhà họ và cổ đông từ 5% phải báo trước khi mua bán và báo lại kết quả. Đăng ký là dự định, có thể không mua hay bán hết; Đã giao dịch là kết quả thật. Bấm một dòng để xem số trước, số sau và công bố gốc.',
    'ov-hot-title': 'Thanh khoản: giá trị khớp lệnh hôm nay so với trung bình 20 phiên trước. Từ × 1,2 (xanh) là sôi động hơn bình thường, từ × 0,8 trở xuống (đỏ) là trầm lắng. Số có dấu ≈ là tạm tính trong phiên theo các mã đang nhận giá realtime. Top GTGD, Top KL: 10 mã có giá trị hoặc khối lượng khớp lệnh lớn nhất. Trần, Sàn: mã đang ở giá trần hoặc giá sàn, xếp theo giá trị giao dịch.',
  });
  const cfg = VST.config;
  const ocfg = cfg.overview;
  const ov = VST.overview;
  const bt = VST.backtest;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.overview.v1';
  const MAX_RECENT = 5; // số mã gần đây hiện ở hàng chip
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: ocfg.batchSize });
  const feed = new VST.SsiBoardFeed();
  const snapSrc = new VST.MarketSnapshotSource();
  const fund = new VST.FundamentalSource();
  const rcfg = ocfg.radar;
  const radar = new VST.radar.Radar(rcfg);
  const newsSrc = new VST.NewsSource(); // bộ nhớ đệm chung của khung (VST.preloadNews)
  const newsMatch = VST.news.matcher(null, ocfg.news.keywords);
  const foreignSrc = new VST.ForeignSource();
  const foreignHist = new VST.ForeignHistorySource(); // lịch sử nhiều năm máy chủ giữ
  const FOREIGN_SESSIONS = 20;
  const FOREIGN_REFRESH_MS = 3600000; // kho khối ngoại cập nhật theo ngày → đọc lại mỗi giờ
  const EXCHANGES = [['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']];
  const turnSrc = new VST.TurnoverSource({ snap: snapSrc }); // vòng quay vốn hóa (dùng chung giá cả sàn với Độ rộng)
  const TURN_REFRESH_MS = 3600000;
  // % mã trên đường MA (js/ma-breadth-card.js): toàn bộ mã 3 sàn trong VST.universe.
  const maCard = new VST.MaBreadthCard({ body: $('ov-ma'), sel: $('ov-ma-sel'), note: $('ov-ma-note'),
    source: new VST.MaBreadthSource(), symbols: maSymbols, priceOf: livePrice,
    onData: function (store, err) { state.maStore = store; fgCard.setStore(store, err); if (bavCard) bavCard.setStore(store, err); if (rsCard) { rsCard.setStore(store, err); rsCard.refreshValues(); } if (bulCard) bulCard.update(); if (err && hthCard) hthCard.update(); } });
  // Độ rộng nâng cao (js/breadth-adv-card.js): cùng bảng giá toàn thị trường, không tải thêm (chỉ nến chỉ số).
  const bavCard = VST.BreadthAdvCard ? new VST.BreadthAdvCard({ body: $('ov-bav'), note: $('ov-bav-note'), source: source, priceOf: livePrice, onData: function () { if (hthCard) hthCard.update(); } }) : null;
  // Nhịp thị trường (js/market-timing-card.js): nến VN-Index 10 năm, tải khi thẻ sắp vào khung nhìn.
  const mtmCard = VST.MarketTimingCard ? new VST.MarketTimingCard({ body: $('ov-mtm'), note: $('ov-mtm-note'), source: source, onData: function () { if (hthCard) hthCard.update(); } }) : null;
  // Nhiệt kế thị trường (js/market-health-card.js): gộp xu hướng, nhịp, độ rộng từ các thẻ trên, không tải thêm.
  const hthCard = VST.MarketHealthCard ? new VST.MarketHealthCard({ body: $('ov-mhl'), note: $('ov-mhl-note'),
    target: { trend: 'ov-mtm', timing: 'ov-mtm', breadth: 'ov-ma', push: 'ov-bav', highs: 'ov-bav' }, onGo: function (id) { const el = $(id), c = el && el.closest('[data-tile]'); if (wall && c) wall.go(c.dataset.tile); },
    collect: function () {
      if (bavCard && !bavCard.cnt && bavCard.error) return { error: 'Chưa có số liệu độ rộng thị trường: ' + bavCard.error };
      if (!bavCard || !bavCard.cnt || !mtmCard || (!mtmCard.res && !mtmCard.error)) return null;
      if (bulCard) setTimeout(function () { bulCard.update(); }, 0);
      return { index: state.bars.VNINDEX, series: VST.breadthAdv.series(bavCard.cnt, 'all', { hl: 250 }), timing: mtmCard.res };
    } }) : null;
  // Sức mạnh giá RS (js/rs-rating-card.js): cùng bảng giá toàn thị trường, GTGD phiên từ giá cả sàn để lọc thanh khoản.
  // Hạng RS tính theo giá đã chốt nên lọc bằng GTGD của đúng phiên đó: đầu phiên hôm nay chưa mã nào đủ 5 tỷ, lấy GTGD hôm nay thì thẻ trống.
  const rsVal = { day: '', map: null };
  function rsValues() {
    const b = state.board, day = rsCard && rsCard.res && rsCard.res.date, o = {};
    if (!b || !day) return o;
    if (day >= b.session) { boardRows().forEach(function (r) { o[r.symbol] = r.value; }); return o; }
    if (rsVal.day !== day) {
      rsVal.day = day; rsVal.map = null;
      snapSrc.getDay(day).then(function (d) {
        const m = {}; Object.keys(d.rows).forEach(function (s) { m[s] = d.rows[s].value || 0; });
        if (rsVal.day === day) { rsVal.map = m; rsCard.refreshValues(); }
      }).catch(function () { rsVal.day = ''; }); // lỗi mạng: lượt làm mới sau thử lại
    }
    return rsVal.map || o;
  }
  const rsCard = VST.RsRatingCard ? new VST.RsRatingCard({ body: $('ov-rsr'), note: $('ov-rsr-note'),
    values: rsValues,
    index: function () { return (state.bars.VNINDEX || []).map(function (b) { return { date: ov.dateKey(b.time), close: b.close }; }); },
    onOpen: function (s) { openSymbol(s); window.scrollTo({ top: 0, behavior: 'smooth' }); } }) : null;
  // Tiền vào / ra theo ngành nhiều phiên (js/sector-flow-card.js): giá cả sàn từng phiên, lưu IndexedDB.
  const sflCard = VST.SectorFlowCard ? new VST.SectorFlowCard({ body: $('ov-sfl'), note: $('ov-sfl-note'), source: new VST.SectorFlowSource({ snap: snapSrc }),
    dates: closedDates, today: function () { const b = state.board; return b ? { date: b.session, rows: boardRows() } : null; },
    onOpen: function (s) { openSymbol(s); window.scrollTo({ top: 0, behavior: 'smooth' }); } }) : null;
  // Sợ hãi & Tham lam (js/fear-greed.js, js/fear-greed-card.js): nến VN-Index + bảng giá toàn thị trường của thẻ MA ở trên.
  // Trong phiên: nến VN-Index của lượt tải mỗi phút + giá realtime SSI, không gọi mạng thêm.
  const fgCard = new VST.FearGreedCard({ body: $('ov-fg'), note: $('ov-fg-note'), source: source, quoteOf: dayQuote,
    onBehind: function () { if (!maCard.loading && maCard.at && Date.now() - maCard.at > 300000) maCard.load(); },
    // Điểm đổi (thêm thành phần, giá mới): viết lại bản tin để mục "Tâm lý thị trường" cùng số với thẻ.
    onResult: function () { setTimeout(function () { if (bulCard && state.board) bulCard.update(); }, 0); } });
  // Dải định giá VN-Index kiểu Price Bands (js/pe-bands-card.js): nến VN-Index từ 2000 + lịch sử P/E, P/B.
  const valHist = new VST.ValuationHistorySource();
  const vbCard = VST.PeBandsCard ? new VST.PeBandsCard({ body: $('ov-vb'), note: $('ov-vb-note'), source: source, vals: valHist }) : null;

  // Bản tin thị trường tự sinh (js/bulletin.js, js/bulletin-card.js).
  const bulCard = VST.BulletinCard ? new VST.BulletinCard({ body: $('ov-bul'), note: $('ov-bul-note'), collect: bulletinData, collectWeek: weekData, collectMorning: morningData }) : null;

  // Dòng tiền theo ngành (js/flow-card.js): dùng chung giá cả sàn + realtime của thẻ Độ rộng; nút mở Bản đồ dòng tiền nếu được cấp trang.
  const flowCard = VST.FlowCard ? new VST.FlowCard({ body: $('ov-flow'), note: $('ov-flow-note'),
    canOpen: VST.auth.canOpen(ctx.profile, 'heatmap') }) : null;
  const group = cfg.priceboard.groups.find((g) => g.id === ocfg.group) || cfg.priceboard.groups[0];
  let watchlist = loadWatchlist();
  // Trạng thái thẻ nhỏ trong lời chào (mã đang nắm, danh mục theo dõi): khai báo sớm vì renderHero chạy ngay khi mở trang.
  let wall = null, symWall = null; // lưới ô thị trường, lưới ô của một mã (VST.Wall), dựng sau khi có đủ các thẻ
  const held = { busy: false, at: 0, px: {} };
  const wsum = { busy: false, at: 0, key: '', px: {} };
  // Danh mục sửa ở trang khác (Bảng giá, Đồ thị kỹ thuật…): lượt làm mới sau dùng danh sách mới cho Radar và giá realtime.
  if (VST.watchStore) window.addEventListener('storage', function (e) { if (e.key === VST.watchStore.KEY) watchlist = loadWatchlist(); });
  const strategies = loadStrategies();
  const state = {
    bars: {},       // mã → nến ngày
    live: {},       // mã → { price, change } realtime
    news: null,     // tin thị trường đã lọc (mới nhất trước) hoặc null khi chưa tải
    newsAt: 0,
    newsError: '',
    lastLoad: 0,
    loading: false,
    dirty: false,
    symbol: null,   // mã đang xem tổng quan; null = Thị trường
    recent: loadRecent(),
    board: null,    // { session, date, sameDay, rows: { mã → dòng }, at, error } — giá cả sàn của phiên đang xem
    boardLoading: false,
    shares: null,   // { mã → số cổ phiếu } (ratios.json) cho tác động VN-Index
    sharesError: false,
    vn30Fit: null,  // trọng số VN30 ước lượng (VST.impact.fitWeights)
    impactIx: loadPrefs().impact === 'VN30' ? 'VN30' : 'VNINDEX',
    hotKind: ['value', 'vol', 'ceil', 'floor'].indexOf(loadPrefs().hot) >= 0 ? loadPrefs().hot : 'value',
    radarSyms: [],  // mã Radar đang quét (A→Z)
    radarBars: {},  // mã → nến ngày riêng cho mốc nền Radar (mã ngoài VN30/danh mục)
    radarDay: null, // ngày (số ngày giờ VN) đã tính mốc nền / trạng thái Radar
    radarLoading: false,
    feed: [],       // sự kiện Radar mới nhất trước
    hits: {},       // mã → { kind, at, until } (ô sáng màu)
    renderTimer: null,
    foreign: undefined, // khối ngoại toàn thị trường: undefined = đang tải, { rows, at } hoặc { error, at }
    foreignLoading: false,
    fRows: null,    // khối ngoại toàn thị trường 20 phiên gần nhất, cho các bản tin (không đổi theo nút đang chọn ở thẻ)
    turn: null,     // vòng quay vốn hóa: { daily, span, rangeId, latest, missing, at, error }
    turnLoading: false,
    turnPending: false,
  };
  // Bông tuyết điểm cơ bản trong Tổng quan mã: admin dùng bộ FiinPro đã lưu (trang Xếp hạng cơ bản), tài khoản khác bản miễn phí.
  const snow = new VST.SnowflakeView($('ov-s-snowbody'), {
    fund: fund,
    admin: !!(ctx.profile && ctx.profile.role === 'admin'),
    priceOf: function (s) { const q = symView.symbol === s ? symView.quote() : null; return q ? q.price : null; },
  });
  const cwCard = VST.CwCard && $('ov-s-cw') && VST.auth.canOpen(ctx.profile, 'warrants') ? new VST.CwCard({ now: true, tile: $('ov-s-cw'), title: $('ov-s-cw-title'), body: $('ov-s-cwbody'), source: source, cfg: cfg.warrants }) : null;
  // Lãnh đạo, cổ đông lớn mua bán (js/insider-card.js): thẻ cả thị trường và thẻ của mã đang xem; giá trị ước tính theo giá cả sàn đang có.
  const insPx = { at: 0, map: {} };
  const insPrice = function (s) {
    if (state.board && Date.now() - insPx.at > 60000) { insPx.at = Date.now(); insPx.map = {}; boardRows().forEach(function (r) { if (r.price > 0) insPx.map[r.symbol] = r.price; }); }
    return insPx.map[s] || null;
  };
  const insCard = VST.InsiderCard && $('ov-ins') ? new VST.InsiderCard({ body: $('ov-ins'), note: $('ov-ins-note'), price: insPrice,
    onOpen: function (s) { openSymbol(s); window.scrollTo({ top: 0, behavior: 'smooth' }); } }) : null;
  const insSym = VST.InsiderCard && $('ov-s-ins') ? new VST.InsiderCard({ body: $('ov-s-ins'), note: $('ov-s-ins-note'), tile: $('ov-s-ins-tile'), mode: 'symbol', now: true,
    price: function (s) { const q = symView.symbol === s ? symView.quote() : null; return q && q.price > 0 ? q.price : insPrice(s); } }) : null;
  const symView = new VST.SymbolOverview({
    insider: insSym,
    cw: cwCard && { open: function (s) { cwCard.open(s); $('ov-s-cw-more').href = 'warrants.html?under=' + encodeURIComponent(s); } },
    canScan: VST.auth.canOpen(ctx.profile, 'patterns'),
    snow: snow,
    vals: valHist,
    fiin: ctx.profile && ctx.profile.role === 'admin' && VST.SnowflakeSource ? new VST.SnowflakeSource() : null,
    source: source,
    foreign: foreignSrc,
    turnover: turnSrc,
    trades: new VST.TradeHistorySource(),
    fund: fund,
    news: new VST.NewsSource(),
    strategies: strategies,
    cfg: cfg,
    indexLive: function () { return state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX || null; },
    onStatus: function (kind, text) { if (state.symbol) setStatus(kind, text); },
    onError: function (msg) { if (state.symbol) showNotice(msg); },
  });
  window.addEventListener('pagehide', function () { symView.saveFlow(true); });
  // Bản tin động (js/motion-open.js nạp js/motion*.js khi bấm): thị trường ở thẻ Bản tin thị trường, từng mã ở thẻ Giá của Tổng quan mã.
  if (VST.openMotion && ocfg.motion) {
    if ($('ov-motion')) $('ov-motion').hidden = false;
    const say = showNotice, share = () => (VST.consult ? VST.consult.sessionFraction(Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000), cfg.consult.scan) : 1);
    VST.openMotion.bind($('ov-motion'), () => ({ kind: 'market', name: 'thị trường', collect: async function () {
      const full = (d) => d && d.breadth && d.value.avg20 && d.impact && d.foreign && (d.foreign.top || d.live), wait = () => new Promise((ok) => setTimeout(ok, 250));
      let d = null;
      for (let i = 0; i < 48; i++) { d = bulletinData(); if (full(d) && (d.fg || i > 12) && (fgCard.index || i > 24)) break; await wait(); }
      if (!d) throw new Error('Số liệu phiên chưa tải xong. Chờ một chút rồi bấm lại.');
      const at = (k) => { const v = d.fg && VST.fearGreed.at(fgCard.res, k); return v ? v.value : null; }, f = state.fRows && ov.foreign(state.fRows);
      return VST.motionData.market(d, { now: Date.now(), share: share(), fg: { prev: at(1), week: at(5), month: at(21) }, net20: f && state.fRows.filter((r) => !r.missing).length >= 20 ? f.sum20 : null, approx: !(state.board && state.board.sameDay), long: fgCard.index }); // nến thẻ chỉ số chỉ ~80 phiên, MA200 cần nến dài của thẻ Sợ hãi & Tham lam
    } }), say);
    // Nhóm ngành của mã trong đúng phiên đang xem: giá cả sàn của thẻ Độ rộng + 20 phiên trước của thẻ Tiền vào / ra theo ngành (có sẵn trong máy, thiếu thì tải). Chưa có giá cả sàn hay chưa đủ mã có giá thì trả null, bản tin bỏ cảnh này.
    const sectorDay = async function (r, date) {
      const info = VST.universe ? VST.universe.info : {}, nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), ready = () => state.board && state.board.session === date && Object.keys(state.board.rows).length;
      if (!r.sector) return null;
      for (let i = 0; i < 32 && !ready(); i++) await nap(250);
      if (!ready()) return null;
      const past = closedDates().filter((d) => d < date).slice(-20), src = new VST.SectorFlowSource({ snap: snapSrc });
      const days = await Promise.race([src.load(past).catch(() => []), nap(9000).then(() => [])]), b = state.board;
      let have = 0, all = 0; if (!b.sameDay) Object.keys(b.rows).forEach((s) => { if (info[s] && info[s].sector === r.sector) { const v = lastValue(b.rows[s]); all += v; if (state.live[s]) have += v; } });
      return VST.motionData.sectorDay({ rows: boardRows(), info: info, symbol: r.symbol, sector: r.sector, days: days, date: date, live: r.live, share: share(), cover: b.sameDay ? 1 : all > 0 ? have / all : 0, index: r.index });
    };
    VST.openMotion.bind($('ov-s-motion'), () => (state.symbol ? { kind: 'symbol', name: state.symbol, collect: async function () {
      const r = await symView.motionData(), last = ov.dateKey(r.bars[r.bars.length - 1].time), row = !r.live && state.board && state.board.session === last && state.board.sameDay ? boardRows().find((x) => x.symbol === r.symbol) : null;
      const n = {}; if (VST.universe) VST.universe.all.forEach((s) => { const i = VST.universe.info[s]; if (i && i.sector) n[i.sector] = (n[i.sector] || 0) + 1; });
      return VST.motionData.symbol(r, { now: Date.now(), share: share(), sectors: Object.keys(n).map((k) => ({ name: k, n: n[k], pct: null })), value: row ? row.value : null, sectorDay: await sectorDay(r, last).catch(() => null) });
    } } : null), say);
  }
  // Báo cáo kỹ thuật (nút ở thẻ Bản tin thị trường: VN-Index, nút ở ô giá: mã đang xem): cùng lớp phủ và cùng số liệu với Xếp hạng cơ bản (js/report-sheet.js), chỉ nạp khi bấm lần đầu.
  const techBtn = $('ov-tech-report'), rc = cfg.powerrank.report;
  let sheet = null;
  async function techReport(btn, sym) {
    const need = VST.symbolReportView.need, ix = (cfg.priceboard.allIndices || cfg.priceboard.indices).find((x) => x.symbol === sym), day = { label: 'Ngày', resolution: 'D', days: rc.days };
    const src = { foreign: new VST.ForeignSource(rc.foreign), vals: fund, load: async function () {
      const [bars, index] = await Promise.all([source.getHistory(sym, day), sym === rc.indexSymbol ? null : source.getHistory(rc.indexSymbol, day).catch(() => null)]);
      return { bars: bars, index: index };
    } };
    btn.disabled = true;
    try {
      await Promise.all([['tech-report.js', 'techReport'], ix ? ['index-report-data.js', 'indexReportData'] : ['powerrank-any.js', 'prAny'], ['report-docx.js', 'reportDocx'], ['report-edit.js', 'reportEdit'], ['report-sheet.js', 'reportSheet']]
        .map((f) => need(f[0], () => !!VST[f[1]])));
      if (!sheet) sheet = VST.reportSheet({ techOnly: true });
      const info = VST.universe && VST.universe.info[sym];
      if (ix) sheet.openIndex(ix, src);
      else sheet.openStock({ symbol: sym, name: (VST.companyNames && VST.companyNames.get(sym)) || '', exchange: info ? VST.exchanges.NAMES[info.exchange] : '' }, Object.assign(src, { company: fiinCompany(sym) }));
    } catch (e) { showNotice(e.message); }
    btn.disabled = false;
  }
  // Số liệu FiinPro của mã cho mục Nền cơ bản, như ở Xếp hạng cơ bản: chỉ tài khoản được xem số liệu đó (máy chủ chặn bằng RLS); không có thì báo cáo dùng P/E, P/B, ROE có sẵn trên web.
  async function fiinCompany(sym) {
    if (!VST.auth.canOpen(ctx.profile, 'powerrank')) return null;
    const got = await new VST.PowerrankStore().loadShared(), kind = got && ['sec', 'corp', 'bank'].find((k) => got.kinds[k] && got.kinds[k].rows.some((r) => r[0] === sym));
    if (!kind) return null;
    await VST.symbolReportView.need('powerrank.js', () => !!VST.powerrank);
    if (kind === 'sec') await VST.symbolReportView.need('broker-fund.js', () => !!VST.brokerFund);
    return VST.powerrank.unpackCompanies({ cols: got.kinds[kind].cols, rows: got.kinds[kind].rows.filter((r) => r[0] === sym) }, kind)[0];
  }
  if (techBtn && VST.symbolReportView) techBtn.addEventListener('click', function () { techReport(techBtn, rc.indexSymbol); });
  if ($('ov-s-report') && VST.symbolReportView) $('ov-s-report').addEventListener('click', function () { if (state.symbol) techReport(this, state.symbol); });
  if ($('ov-s-alert')) $('ov-s-alert').addEventListener('click', function () { if (state.symbol && VST.symMenu && VST.symMenu.openAlert) VST.symMenu.openAlert(state.symbol); });
  // Ghi lệnh vào Nhật ký: mở journal.html với mã và giá hiện tại (người dùng sửa giá, khối lượng rồi mới lưu).
  if ($('ov-s-log')) $('ov-s-log').addEventListener('click', function () {
    if (!state.symbol || !VST.nav) return;
    const q = symView.quote(), p = q && q.price > 0 ? Math.round(q.price * 100) / 100 : 0;
    VST.nav.open('journal.html?symbol=' + encodeURIComponent(state.symbol) + '&side=B' + (p ? '&price=' + p : ''));
  });

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'overview');
  $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });
  // Gợi ý ô tìm: chỉ số, phái sinh, mã trong Danh mục theo dõi chung, rồi toàn bộ cổ phiếu.
  $('ov-symlist').innerHTML = uniq((cfg.priceboard.allIndices || cfg.priceboard.indices).map((ix) => ix.symbol)
    .concat(cfg.derivatives.contracts.map((c) => c.symbol), watchlist, VST.universe ? VST.universe.all : cfg.boardSymbols))
    .map((s) => '<option value="' + esc(s) + '">').join('');
  // Danh sách tên công ty (cho tìm theo tên) tải khi bấm vào ô tìm lần đầu.
  $('ov-search-input').addEventListener('focus', function () { if (VST.companyNames) VST.companyNames.load().catch(function () {}); }, { once: true });
  if ($('ov-wsum')) $('ov-wsum').addEventListener('click', function () { if (VST.nav) VST.nav.open('priceboard.html?group=mine'); else location.href = 'priceboard.html?group=mine'; });
  if ($('ov-held')) $('ov-held').addEventListener('click', function () { if (VST.nav) VST.nav.open('priceboard.html?group=held'); else location.href = 'priceboard.html?group=held'; });
  $('ov-search').addEventListener('submit', function (e) {
    e.preventDefault();
    const raw = $('ov-search-input').value.trim();
    let v = raw.toUpperCase().replace(/\s+/g, '');
    if (!v) return;
    // Gõ tên công ty ("hoa phat", "vinamilk") → mã khớp, khi chữ gõ không phải mã, chỉ số hay hợp đồng đã biết.
    const info = VST.universe && VST.universe.info;
    const known = (info && info[v]) || /^VN30F/.test(v) || cfg.priceboard.indices.some((ix) => ix.symbol === v);
    if (info && !known && VST.companyNames) { const byName = VST.companyNames.find(raw, info); if (byName) v = byName; }
    if (!SYMBOL_RE.test(v)) { showNotice('Mã không hợp lệ. Nhập 2–10 chữ cái hoặc số, ví dụ HPG.'); return; }
    $('ov-search-input').value = '';
    $('ov-search-input').blur();
    openSymbol(v);
  });
  $('ov-chips').addEventListener('click', function (e) {
    const x = e.target.closest('button[data-close]');
    if (x) {
      state.recent = state.recent.filter((s) => s !== x.dataset.close);
      saveRecent();
      if (state.symbol === x.dataset.close) openSymbol(null);
      else renderChips();
      return;
    }
    const b = e.target.closest('button[data-symbol]');
    if (b) openSymbol(b.dataset.symbol || null);
  });
  $('ov-impact-seg').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-ix]');
    if (!b || b.dataset.ix === state.impactIx) return;
    state.impactIx = b.dataset.ix;
    saveRecent();
    renderImpact();
  });
  // Bấm mã trong Tác động chỉ số / Radar → xem tổng quan mã ngay trên trang.
  // Bấm mã trong bảng Cùng ngành (Tổng quan mã) → mở tổng quan mã đó.
  const peersEl = $('ov-s-peersbody');
  if (peersEl) peersEl.addEventListener('click', function (e) {
    const a = e.target.closest('a[data-open]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openSymbol(a.dataset.open);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('ov-impact').addEventListener('click', function (e) {
    const a = e.target.closest('a[data-open]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openSymbol(a.dataset.open);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  // Nổi bật phiên: đổi danh sách Top GTGD / Top KL / Trần / Sàn; bấm mã → tổng quan mã.
  $('ov-hot-seg').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-hot]');
    if (!b || b.dataset.hot === state.hotKind) return;
    state.hotKind = b.dataset.hot;
    saveRecent();
    renderHot();
  });
  $('ov-hot').addEventListener('click', function (e) {
    const a = e.target.closest('a[data-open]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openSymbol(a.dataset.open);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.querySelector('.ov-radar-tile').addEventListener('click', function (e) {
    const b = e.target.closest('[data-symbol]');
    if (!b) return;
    openSymbol(b.dataset.symbol);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  const foreignCard = new VST.ForeignCard({ body: $('ov-foreign'), seg: $('ov-foreign-seg'), exSeg: $('ov-foreign-ex'), ownBtn: $('ov-foreign-own') });
  const turnCard = new VST.TurnoverCard({ body: $('ov-turn'), seg: $('ov-turn-seg'), id: 'market', defaultRange: '20d',
    onRange: function () { loadTurnover(); } });
  // Lưới ô: thẻ nằm sẵn trong ô của nó, mặt ô chỉ đọc kết quả của thẻ. Bố cục người dùng xếp lưu vst.overview.wall.v1 (từng mã: vst.overview.symwall.v1, chung mọi mã).
  const phone = function () { return matchMedia('(max-width: 699px)').matches; }, main = document.querySelector('main.ov');
  wall = new VST.Wall({
    root: $('ov-wall'), prefKey: 'vst.overview.wall.v1', groups: VST.overviewTiles.GROUPS,
    phone: phone, around: function () { return [main.querySelector('.ov-hero')]; },
    tiles: VST.overviewTiles.build({
      $: $, state: state, sparkDays: ocfg.sparkDays, indices: cfg.priceboard.indices, bars: function (s) { return state.bars[s]; }, sess: function () { return ov.session(Date.now()); },
      cards: { health: hthCard, fear: fgCard, timing: mtmCard, ma: maCard, breadth: bavCard, sector: sflCard, flow: flowCard, val: vbCard, rs: rsCard, bulletin: bulCard, insider: insCard },
      by: function () { return state.by; }, liquidity: function () { return state.liq; }, hot: function (n) { return ov.hotList(boardRows(), 'value', n); },
      run: { motion: $('ov-motion') && !$('ov-motion').hidden ? function () { $('ov-motion').click(); } : null, report: techBtn ? function () { techBtn.click(); } : null },
    }),
  });
  symWall = new VST.Wall({
    root: $('ov-s-wall'), prefKey: 'vst.overview.symwall.v1', groups: VST.symbolTiles.GROUPS,
    phone: phone, around: function () { return [main.querySelector('.ov-hero')]; },
    tiles: VST.symbolTiles.build({ $: $, view: symView, cw: cwCard, insider: insSym, snow: snow }),
  });
  renderHero();
  renderSkeletons();
  loadNews();
  loadForeign();
  loadTurnover();
  const urlSymbol = (new URLSearchParams(location.search).get('symbol') || '').trim().toUpperCase();
  openSymbol(SYMBOL_RE.test(urlSymbol) ? urlSymbol : null);
  if (!urlSymbol) openTile(location.search); else if (state.symbol) symWall.open(new URLSearchParams(location.search).get('tile'));
  load();
  setInterval(renderHero, 30000);
  setInterval(function () {
    if (document.hidden) return;
    const live = ov.session(Date.now()).live;
    // Sau ATC (14:46) và 15:05 tải thêm 1 lần để có giá đóng cửa, kể cả khi trang bị ẩn lúc hết phiên.
    if (live && Date.now() - state.lastLoad >= ocfg.refreshMs) load();
    else if (closeDue(state.lastLoad) && !(state.failAt > state.lastLoad && Date.now() - state.failAt < 60000)) load();
    // Lần tải trước lỗi hết (ngoài giờ cũng vậy): thử lại mỗi phút đến khi có số liệu.
    else if (state.failAt && state.failAt > state.lastLoad && Date.now() - state.failAt >= 60000) load();
    // Dữ liệu ngày hôm nay của VNDirect thường chỉ có sau giờ đóng cửa → thử lại định kỳ đến khi có.
    else if (state.board && (!state.board.sameDay || state.board.error) && Date.now() - state.board.at >= ocfg.board.refreshMs) loadBoard();
    symView.tick(live || closeDue(symView.lastLoad), ocfg.refreshMs);
    if (Date.now() - state.newsAt >= ocfg.news.refreshMs) loadNews(true);
    loadForeign(); // tự bỏ qua nếu chưa tới FOREIGN_REFRESH_MS
    loadTurnover(); // tự bỏ qua nếu chưa tới TURN_REFRESH_MS
    maCard.tick();  // tự bỏ qua nếu chưa tới hạn
    fgCard.tick();  // nến VN-Index dài: đọc lại mỗi giờ; phiên đang chạy: setIndexLive (mỗi phút) và touch (giá realtime)
    if (vbCard) vbCard.tick();
    if (bavCard) bavCard.tick();
    if (sflCard) sflCard.tick();
    if (mtmCard) mtmCard.tick();
  }, 15000);
  setInterval(function () { if (!document.hidden && state.news) renderNews(); }, 60000); // "x phút trước"
  setInterval(function () { if (!document.hidden) renderRadarState(); }, 5000);

  // ---------- Chế độ xem: Thị trường / một mã ----------

  // Khung mở lại overview.html?symbol=HPG khi trang đang chạy: đổi mã ngay, không tải lại trang.
  VST.pageNav = function (search) {
    const s = (new URLSearchParams(search).get('symbol') || '').trim().toUpperCase();
    if (/^[A-Z0-9]{2,12}$/.test(s)) { const t = new URLSearchParams(search).get('tile'); if (s !== state.symbol || !t) openSymbol(s); if (t) symWall.open(t); return; }
    openTile(search);
  };
  // overview.html?tile=so-hai: mở thẳng một ô (id ở js/overview-tiles.js); ?symbol=HPG&tile=hoi-chan: ô của mã (js/overview-symbol-tiles.js).
  function openTile(search) {
    const id = new URLSearchParams(search).get('tile');
    if (!id) return;
    if (state.symbol) openSymbol(null);
    wall.open(id);
  }

  function openSymbol(sym) {
    wall.close({ now: true });
    if (!sym) symWall.close({ now: true }); // đổi sang mã khác thì ô đang mở giữ nguyên, chỉ thay số
    state.symbol = sym;
    $('notice').hidden = true;
    document.querySelector('main.ov').classList.toggle('sym-mode', !!sym);
    if (sym) {
      state.recent = [sym].concat(state.recent.filter((s) => s !== sym)).slice(0, MAX_RECENT);
      saveRecent();
      symView.open(sym);
      symWall.sync(); // chỉ số, hợp đồng tương lai: ẩn ô không áp dụng
    } else if (state.lastLoad) {
      setStatus('ok', 'Cập nhật ' + clock(state.lastLoad));
    }
    renderChips();
    watchRealtime();
  }

  function renderChips() {
    const chip = (sym, label) => '<span class="ov-chip' + (state.symbol === sym ? ' active' : '') + '">' +
      '<button type="button" data-symbol="' + esc(sym || '') + '" aria-pressed="' + (state.symbol === sym) + '">' + esc(label) + '</button>' +
      (sym ? '<button type="button" class="ov-chip-x" data-close="' + esc(sym) + '" aria-label="Bỏ ' + esc(sym) + ' khỏi danh sách">×</button>' : '') +
      '</span>';
    $('ov-chips').innerHTML = chip(null, 'Thị trường') + state.recent.map((s) => chip(s, s)).join('');
  }

  // localStorage vst.overview.v1 = { recent: [mã], impact: 'VNINDEX' | 'VN30' }.
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function loadRecent() {
    const v = loadPrefs();
    return Array.isArray(v.recent) ? v.recent.filter((s) => SYMBOL_RE.test(s)).slice(0, MAX_RECENT) : [];
  }
  function saveRecent() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ recent: state.recent, impact: state.impactIx, hot: state.hotKind }));
    } catch (e) { /* bỏ qua */ }
  }

  // ---------- Thẻ tĩnh ----------

  function renderHero() {
    const now = Date.now();
    const s = ov.session(now);
    const name = ctx.profile && ctx.profile.email ? ctx.profile.email.split('@')[0] : '';
    $('ov-greet').textContent = ov.greeting(now) + (name ? ', ' + name : '');
    $('ov-date').textContent = new Date(now).toLocaleDateString('vi-VN', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
    });
    const el = $('ov-session');
    el.className = 'ov-session ' + s.id;
    el.lastElementChild.textContent = s.label;
    renderHeld();
    renderWatchSum();
  }

  // Thẻ nhỏ trong lời chào: các mã đang nắm theo Nhật ký lệnh. Giá lấy từ nến ngày (phiên gần nhất so với phiên trước),
  // tải lại mỗi 2 phút trong giờ giao dịch. Lãi lỗ hôm nay = chênh giá × khối lượng; tạm tính đã trừ phí, thuế như trang Nhật ký.
  // Tóm tắt Danh mục theo dõi (tối đa 30 cổ phiếu VN đầu danh mục), nến ngày như thẻ mã đang nắm.
  async function renderWatchSum() {
    const el = $('ov-wsum');
    if (!el || !VST.watchStore) return;
    const list = VST.watchStore.vnOnly(VST.watchStore.list(), VST.universe && VST.universe.info).slice(0, 30);
    if (!list.length) { el.hidden = true; return; }
    const key = list.join(',');
    if (!wsum.busy && (key !== wsum.key || !wsum.at || (Date.now() - wsum.at > 120000 && ov.session(Date.now()).live))) {
      wsum.busy = true;
      try {
        const res = await source.getHistoryBatch(list, { label: 'Ngày', resolution: 'D', days: 14 });
        list.forEach((s) => { const b = res[s] && res[s].bars; if (b && b.length > 1) wsum.px[s] = b[b.length - 1].close / b[b.length - 2].close - 1; });
        wsum.at = Date.now(); wsum.key = key;
      } catch (e) { /* giữ số cũ */ }
      wsum.busy = false;
    }
    const rows = list.filter((s) => wsum.px[s] != null).map((s) => ({ s: s, p: wsum.px[s] }));
    const up = rows.filter((r) => r.p > 0.0005).length, dn = rows.filter((r) => r.p < -0.0005).length;
    const pc = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    const cl = (v) => (v > 0.0005 ? 'up' : v < -0.0005 ? 'down' : 'ref');
    rows.sort((a, b) => b.p - a.p);
    const best = rows[0], worst = rows[rows.length - 1];
    el.innerHTML = '<span class="ov-held-t">Danh mục theo dõi ' + list.length + ' mã</span>' + (rows.length
      ? '<span class="ov-held-v"><b class="up">' + up + ' tăng</b> · <b class="down">' + dn + ' giảm</b>' +
        (rows.length > 1 ? ' · ' + best.s + ' <b class="' + cl(best.p) + '">' + pc(best.p) + '</b>, ' + worst.s + ' <b class="' + cl(worst.p) + '">' + pc(worst.p) + '</b>' : '') + '</span>'
      : '<span class="ov-held-v dim">Đang tải giá…</span>');
    el.title = 'Phiên gần nhất so với phiên trước' + (list.length >= 30 ? ', 30 mã đầu danh mục' : '') + '. Bấm để xem trên Bảng giá.';
    el.hidden = false;
  }
  if (VST.watchStore) window.addEventListener('storage', function (e) { if (e.key === VST.watchStore.KEY) renderWatchSum(); });
  if (VST.journalHolds) VST.journalHolds.onChange(function () { held.at = 0; renderHeld(); });
  async function renderHeld() {
    const el = $('ov-held'), JH = VST.journalHolds, m = JH && JH.get();
    if (!el) return;
    const list = m ? Object.keys(m).map((s) => m[s]) : [];
    if (!list.length) { el.hidden = true; return; }
    const need = !held.busy && (!held.at || (Date.now() - held.at > 120000 && ov.session(Date.now()).live));
    if (need) {
      held.busy = true;
      try {
        const res = await source.getHistoryBatch(list.map((p) => p.sym), { label: 'Ngày', resolution: 'D', days: 14 });
        list.forEach((p) => { const b = res[p.sym] && res[p.sym].bars; if (b && b.length > 1) held.px[p.sym] = { c: b[b.length - 1].close, p: b[b.length - 2].close }; });
        held.at = Date.now();
      } catch (e) { /* giữ giá cũ */ }
      held.busy = false;
    }
    let day = 0, pnl = 0, known = 0, base = 0;
    list.forEach((p) => {
      const q = held.px[p.sym];
      if (!q) return;
      const mk = JH.mark(p, q.c);
      if (!mk) return;
      known++;
      pnl += mk.pnl;
      day += p.side * (q.c - q.p) * p.qty * p.costs.unit;
      base += q.p * p.qty * p.costs.unit * p.costs.margin;
    });
    const f = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 1e6).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' tr';
    const c = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
    el.innerHTML = '<span class="ov-held-t">Đang nắm ' + list.length + ' mã</span>' + (known
      ? '<span class="ov-held-v">Phiên gần nhất <b class="' + c(day) + '">' + f(day) + (base ? ' (' + (day >= 0 ? '+' : '−') + (Math.abs(day) / base * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%)' : '') + '</b> · tạm tính <b class="' + c(pnl) + '">' + f(pnl) + '</b></span>'
      : '<span class="ov-held-v dim">Đang tải giá…</span>');
    el.title = 'Theo Nhật ký lệnh của máy này' + (known < list.length && known ? ', thiếu giá ' + (list.length - known) + ' mã' : '') + '. Bấm để xem trên Bảng giá.';
    el.hidden = false;
  }

  function renderSkeletons() {
    const sk = '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>';
    ['ov-news', 'ov-radar-feed'].forEach((id) => { $(id).innerHTML = sk + sk + sk; });
  }

  // ---------- Dữ liệu ----------

  // Chưa tải được nến chỉ số thì chưa có bảng giá cả sàn: các thẻ dựa vào đó (còn đang khung xương / đang tải) báo lỗi
  // thay vì chờ mãi. Lần tải sau thành công, mỗi thẻ tự vẽ lại như thường.
  const WAIT_BODIES = ['ov-mhl', 'ov-bul', 'ov-breadth', 'ov-impact', 'ov-sfl', 'ov-flow', 'ov-hot', 'ov-radar-feed'];
  function failWaiting() {
    WAIT_BODIES.forEach(function (id) {
      const el = $(id);
      if (!el || !el.children.length) return;
      const waiting = Array.prototype.every.call(el.children, (c) => /\b(skeleton|is-loading|ov-sk)\b/.test(c.className));
      const msg = 'Chưa có số liệu vì không tải được giá chỉ số. Trang tự thử lại sau 1 phút.';
      if (waiting) el.innerHTML = el.tagName === 'UL' ? '<li class="ov-empty dim">' + msg + '</li>' : '<p class="state-msg is-error">' + msg + '</p>';
    });
    ['ov-liq', 'ov-radar-grid'].forEach(function (id) {
      const el = $(id);
      if (el && el.children.length === 1 && el.firstElementChild.classList.contains('skeleton')) el.innerHTML = '';
    });
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    if (!state.symbol) setStatus('loading', state.lastLoad ? 'Đang cập nhật…' : 'Đang tải…');
    const symbols = uniq(cfg.priceboard.indices.map((ix) => ix.symbol)
      .concat(group.symbols, watchlist, needsIndex() ? [cfg.backtest.indexSymbol] : []));
    try {
      const res = await source.getHistoryBatch(symbols, { label: 'Ngày', resolution: 'D', days: daysNeeded() });
      let ok = 0, firstErr = null;
      symbols.forEach(function (s) {
        const r = res[s];
        if (r && r.bars && r.bars.length) { state.bars[s] = r.bars; ok++; } else if (r && r.error && !firstErr) firstErr = r.error;
      });
      if (!ok) {
        state.failAt = Date.now();
        failWaiting();
        if (!state.symbol) {
          showNotice('Không tải được dữ liệu thị trường. ' + messageOf(firstErr));
          setStatus('error', 'Lỗi tải dữ liệu');
        }
      } else {
        if (!state.symbol) $('notice').hidden = true;
        state.lastLoad = Date.now();
        if (!state.symbol) setStatus('ok', 'Cập nhật ' + clock(state.lastLoad));
      }
      fitVn30();
      render();
      watchRealtime();
      loadBoard();
      renderForeign(); // đã có nến VN-Index: đánh dấu phiên thiếu số liệu, phiên đang diễn ra
      fgCard.setIndexLive(state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX); // phiên đang chạy
      fgCard.start(); // 1 lệnh nến VN-Index ~3 năm
      if (vbCard) vbCard.start(); // nến VN-Index từ 2000 + lịch sử P/E, P/B
      if (sflCard) sflCard.start(true);
      if (insCard) insCard.start(true);
      if (mtmCard) mtmCard.start(true);
      maCard.start(); // sau lượt tải đầu để không tranh mạng với các thẻ khác
    } catch (err) {
      state.failAt = Date.now();
      failWaiting();
      wall.refresh();
      showNotice(messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
    } finally {
      state.loading = false;
    }
  }

  // Giá cả sàn của phiên đang xem (phiên của nến VN-Index cuối). Chưa có dữ liệu ngày đó (trong phiên) → lấy phiên trước
  // làm giá tham chiếu, giá hiện tại từ realtime SSI.
  async function loadBoard() {
    const ix = state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX;
    if (!ix || ix.length < 2 || state.boardLoading) return;
    const session = ov.dateKey(ix[ix.length - 1].time), prevDate = ov.dateKey(ix[ix.length - 2].time);
    const b = state.board;
    if (b && b.session === session && !b.error && (b.sameDay || Date.now() - b.at < ocfg.board.refreshMs)) return;
    state.boardLoading = true;
    try {
      let d = await snapSrc.getDay(session), same = true;
      if (!Object.keys(d.rows).length) { d = await snapSrc.getDay(prevDate); same = false; }
      state.board = { session: session, date: d.date, sameDay: same, rows: d.rows, at: Date.now(), error: null };
    } catch (err) {
      state.board = Object.assign({ rows: {}, sameDay: false }, b && b.session === session ? b : {},
        { session: session, at: Date.now(), error: messageOf(err) });
    } finally {
      state.boardLoading = false;
    }
    if (!state.shares && !state.sharesError) {
      try {
        state.shares = await sharesMap();
        fitVn30();
      } catch (e) {
        state.sharesError = true;
      }
    }
    pickRadarSymbols();
    watchRealtime();
    renderMarket();
    loadRadarBase();
  }

  // Mã nhận giá realtime: VN30 + danh mục + mã đang xem + Radar + mọi mã HOSE + HNX/UPCoM theo GTGD (tối đa board.realtimeMax).
  function watchRealtime() {
    let syms = uniq(group.symbols.concat(watchlist, state.symbol && symView.kind(state.symbol) === 'stock' ? [state.symbol] : [],
      state.radarSyms));
    const rows = state.board ? Object.keys(state.board.rows).map((k) => state.board.rows[k]) : [];
    if (rows.length) {
      const X = VST.exchanges, day = state.board.session;
      const exOf = (r) => (X ? X.of(r.symbol, r.exchange, day) : r.exchange);
      const hose = rows.filter((r) => exOf(r) === 'hose').map((r) => r.symbol);
      const rest = rows.filter((r) => exOf(r) !== 'hose' && !(X && X.halted(r.symbol, day))).sort((a, b) => lastValue(b) - lastValue(a)).map((r) => r.symbol);
      syms = uniq(syms.concat(hose, rest)).slice(0, Math.max(syms.length, ocfg.board.realtimeMax));
    }
    feed.watch(syms.filter((s) => !bt.isDerivative(s, cfg.derivatives)), onQuote, function () {});
  }

  function onQuote(q) {
    if (!(q.price > 0)) return;
    if (q.symbol === state.symbol) symView.onQuote(q);
    state.live[q.symbol] = { price: q.price, change: q.change, totalVol: q.totalVol, foreign: q.foreign || null, at: Date.now() };
    fgCard.touch();
    if (state.radarSyms.indexOf(q.symbol) >= 0) {
      const now = Date.now();
      const sess = ov.session(now);
      checkRadarDay(now);
      const events = radar.push(q, now, { quiet: sess.id !== 'open' });
      if (events.length) {
        state.feed = events.slice().reverse().concat(state.feed).slice(0, rcfg.feedMax);
        events.forEach((ev) => { state.hits[ev.symbol] = { kind: ev.kind, at: now, until: now + rcfg.highlightMs }; });
      }
    }
    scheduleRender();
  }

  // Nhiều mã cùng đổi giá: gộp lần vẽ lại (tối đa ~1 lần/giây).
  function scheduleRender() {
    if (state.renderTimer) return;
    state.renderTimer = setTimeout(function () { state.renderTimer = null; renderMarket(); }, 800);
  }

  // ---------- Tác động VN30: trọng số ước lượng ----------

  function fitVn30() {
    const ic = ocfg.impact;
    state.vn30Fit = VST.impact.fitWeights(state.bars.VN30, state.bars, group.symbols,
      { days: ic.fitDays, lambda: ic.lambda, cap: ic.cap, shares: state.shares || {} });
  }

  // ---------- Radar ----------

  function dayNum(ms) { return Math.floor((ms / 1000 + 7 * 3600) / 86400); }

  // Sang ngày mới: xóa trạng thái trong ngày, tính lại mốc nền.
  function checkRadarDay(now) {
    const d = dayNum(now);
    if (state.radarDay === d) return;
    if (state.radarDay != null) {
      radar.reset();
      state.feed = [];
      state.hits = {};
      loadRadarBase();
    }
    state.radarDay = d;
  }

  // GTGD phiên gần nhất có khớp lệnh của mã (mã HNX nghỉ 24, 25/12/2026 để chuyển sàn: lấy phiên 23/12).
  function lastValue(r) { return r.halted ? r.lastValue || 0 : r.value || 0; }

  // VN30 + danh mục theo dõi + mã GTGD lớn nhất (giá cả sàn phiên gần nhất), tối đa radar.max, xếp A→Z.
  function pickRadarSymbols() {
    let syms = uniq(group.symbols.concat(watchlist)).filter((s) => !bt.isDerivative(s, cfg.derivatives) &&
      (cfg.priceboard.allIndices || cfg.priceboard.indices).every((ix) => ix.symbol !== s));
    const rows = state.board ? Object.keys(state.board.rows).map((k) => state.board.rows[k]) : [];
    rows.sort((a, b) => lastValue(b) - lastValue(a));
    for (let i = 0; i < rows.length && syms.length < rcfg.max; i++) if (syms.indexOf(rows[i].symbol) < 0) syms.push(rows[i].symbol);
    syms = syms.slice(0, rcfg.max).sort();
    if (syms.join() !== state.radarSyms.join()) {
      state.radarSyms = syms;
      state.radarGridKey = null;
    }
  }

  // Mốc nền (GTGD TB, vùng cầu/cản) từ nến ngày; mã chưa có nến thì tải thêm (một lần mỗi ngày).
  async function loadRadarBase() {
    if (state.radarLoading || !state.radarSyms.length) return;
    const today = dayNum(Date.now());
    const need = (s) => {
      const b = state.bars[s] || state.radarBars[s];
      return !b || b.length < rcfg.baseDays + 2;
    };
    const missing = state.radarSyms.filter(need);
    state.radarLoading = true;
    try {
      if (missing.length) {
        const res = await source.getHistoryBatch(missing, { label: 'Ngày', resolution: 'D', days: rcfg.days });
        missing.forEach((s) => { if (res[s] && res[s].bars) state.radarBars[s] = res[s].bars; });
      }
    } catch (e) { /* thiếu mốc nền: Radar vẫn báo các loại không cần mốc */ }
    state.radarLoading = false;
    state.radarSyms.forEach((s) => radar.setBaseline(s, VST.radar.baseline(state.bars[s] || state.radarBars[s], rcfg, today)));
    renderRadar();
  }

  function quoteOf(sym) {
    return ov.withLive(ov.quote(state.bars[sym]), state.live[sym]);
  }

  // ---------- Vẽ ----------

  function render() {
    renderMarket();
    wall.refresh(cfg.priceboard.indices.map((ix) => 'ix-' + ix.symbol)); // các ô khác tự vẽ lại khi thẻ của nó đổi
  }

  function renderMarket() {
    renderBreadth();
    renderHot();
    renderImpact();
    renderRadar();
    renderForeign();
    if (insCard && state.board) insCard.refresh();
    if (flowCard && state.board) flowCard.render(boardRows(), state.live, state.board);
    if (maCard.pending) maCard.render(); // phiên đang diễn ra: tính tạm theo giá realtime
    if (bulCard && state.board) bulCard.update();
    if (rsCard && state.board) rsCard.refreshValues();
  }

  // ---------- Bản tin thị trường: gom số liệu các thẻ khác cho VST.bulletin.build ----------

  function bulletinData() {
    const b = state.board;
    const ixBars = state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX;
    if (!b || !ixBars) return null;
    const t = VST.ForeignSource.vnToday();
    const live = b.session === t.date && !t.closed;
    const indices = ['VNINDEX', 'VN30', 'HNX', 'UPCOM'].map(function (s) {
      const q = ov.quote(state.bars[s]);
      const ix = cfg.priceboard.indices.find((x) => x.symbol === s);
      const l = q && state.bars[s][state.bars[s].length - 1];
      return q && ov.dateKey(l.time) === b.session ? { name: ix ? ix.name.replace(/^UPCoM$/, 'UPCoM-Index') : s, price: q.price, chg: q.chg, pct: q.pct, high: l.high, low: l.low } : null;
    }).filter(Boolean);
    if (!indices.length || indices[0].name !== 'VN-Index') return null;
    const rows = boardRows();
    const by = ov.breadthBy(rows);
    const traded = by.hose.total + by.hnx.total + by.upcom.total;
    const daily = ((state.turn && state.turn.daily) || []).filter((x) => x.date < b.session);
    const tot = (x) => ['hose', 'hnx', 'upcom'].reduce((a, e) => a + (x.ex && x.ex[e] ? +x.ex[e].value || 0 : 0), 0);
    const prev = daily.length ? tot(daily[daily.length - 1]) : 0;
    const today = by.hose.value + by.hnx.value + by.upcom.value;
    const hose = rows.filter((r) => r.exchange === 'hose');
    const info = VST.universe ? VST.universe.info : {};
    // Mã biến động mạnh trong nhóm 100 mã GTGD lớn nhất.
    const liq = rows.filter((r) => r.price > 0 && r.ref > 0).sort((x, y) => y.value - x.value).slice(0, 100)
      .map((r) => ({ symbol: r.symbol, pct: r.price / r.ref - 1 })).sort((x, y) => y.pct - x.pct);
    const fr = state.fRows && state.fRows.length ? state.fRows[state.fRows.length - 1] : null;
    let foreign = null;
    if (fr && !fr.missing && ov.dateKey(fr.time) === b.session) {
      const s = ov.foreign(state.fRows);
      foreign = { net: fr.net, buy: fr.buyVal, sell: fr.sellVal, streak: s ? s.streak : 0, top: foreignTop(b, !!fr.live) };
    }
    const fgr = fgCard.res, fg0 = fgr && VST.fearGreed.at(fgr);
    // Chỉ ghi điểm Sợ hãi & Tham lam khi thẻ đã đủ thành phần (lúc đầu thẻ tạm tính từ 3 thành phần VN-Index, điểm còn đổi nhiều).
    const fgAll = fgr && fgr.components ? fgr.components.length - (fgr.noRel ? 1 : 0) : 0;
    const fg = fg0 && fgr.n && fgr.n[fg0.index] >= fgAll ? fg0 : null;
    const bav = bavCard && bavCard.last ? bavCard.last(b.session) : null;
    return {
      date: b.session, live: live, indices: indices, bars: ixBars, breadth: traded ? by : null,
      value: { today: today, prev: prev || null, avg20: ov.liquidity(by, state.turn && state.turn.daily, b.session, 20).all.avg },
      impact: state.shares && traded ? VST.impact.top(VST.impact.vnindex(hose, state.shares, ov.quote(ixBars).prev).list, 5) : null,
      sectors: VST.flow.sectorAgg(rows.filter((r) => info[r.symbol]).map((r) => ({ sector: info[r.symbol].sector, value: r.value, pct: r.price > 0 && r.ref > 0 ? (r.price / r.ref - 1) * 100 : null }))),
      foreign: foreign,
      movers: liq.length >= 50 ? { up: liq.filter((x) => x.pct >= 0.02).slice(0, 5), down: liq.filter((x) => x.pct <= -0.02).slice(-5).reverse() } : null,
      fg: fg && fg.date === b.session ? { value: fg.value, label: fg.label } : null,
      health: hthCard && hthCard.res && hthCard.res.last.date === b.session ? { score: hthCard.res.last.score, label: hthCard.res.zone.label, alloc: hthCard.res.zone.alloc } : null,
      mcc: bav ? bav.mcc : null, ma50: bav ? bav.ma50 : null,
    };
  }

  // Số liệu bản tin tuần (js/bulletin-week.js): nến 4 chỉ số, kho giá đóng cửa, GTGD từng phiên, khối ngoại 20 phiên; đều đã tải ở các thẻ khác.
  function weekData(offset) {
    const b = state.board;
    if (!b || !state.bars.VNINDEX) return null;
    const t = VST.ForeignSource.vnToday();
    const live = b.session === t.date && !t.closed;
    const nm = (s) => { const x = (cfg.priceboard.allIndices || cfg.priceboard.indices).find((i) => i.symbol === s); return x ? x.name.replace(/^UPCoM$/, 'UPCoM-Index') : s; };
    const liquid = boardRows().filter((r) => r.price > 0).sort((x, y) => y.value - x.value).slice(0, 150).map((r) => r.symbol);
    return VST.bulletinWeek.collect({
      indices: ['VNINDEX', 'VN30', 'HNX', 'UPCOM'].map((s) => ({ name: nm(s), bars: state.bars[s] })),
      store: state.maStore, shares: state.shares, info: VST.universe ? VST.universe.info : {}, daily: state.turn && state.turn.daily,
      foreign: (state.fRows || []).filter((r) => !r.missing).map((r) => ({ date: ov.dateKey(r.time), net: r.net, buy: r.buyVal, sell: r.sellVal })),
      liquid: liquid, live: live, offset: offset,
    });
  }

  // Số liệu bản tin trước phiên (js/bulletin-morning.js): chứng khoán Mỹ, vàng, dầu, tiền số, lợi suất, tỷ giá, lịch kinh tế. Chỉ tải khi chọn "Trước phiên", giữ 15 phút;
  // nguồn nào lỗi thì bỏ mục đó. Các tệp phụ chỉ nạp lúc này để trang Tổng quan không nặng thêm.
  function morningData() {
    const m = state.morning || (state.morning = { data: null, at: 0, busy: false, error: '' });
    if (!m.busy && Date.now() - m.at > (m.data ? 900000 : 60000)) {
      m.busy = true;
      loadMorning().then(function (x) { m.data = x; m.error = ''; }, function (e) { m.error = (e && e.message) || 'Chưa lấy được số liệu quốc tế.'; })
        .then(function () { m.busy = false; m.at = Date.now(); if (bulCard) bulCard.update(); });
    }
    if (!m.data) return m.error && !m.busy ? { error: m.error } : null;
    const t = VST.ForeignSource.vnToday(), now = Date.now(), H = 3600000, DAY = 24 * H;
    let ms = now + (new Date(now + 7 * H).getUTCHours() * 60 + new Date(now + 7 * H).getUTCMinutes() >= 14 * 60 + 45 ? DAY : 0);
    for (let i = 0; i < 20 && !VST.marketClock.isTradingDay(ms); i++) ms += DAY;
    const prev = bulletinData(), h = hthCard && hthCard.res;
    return Object.assign({}, m.data, {
      date: ov.dateKey(Math.floor(ms / 1000)), now: now, prev: prev && !prev.live ? prev : null,
      vn: ((mtmCard && mtmCard.bars) || m.data.vn || []).filter((b) => t.closed || ov.dateKey(b.time) < t.date),
      usLive: VST.usMarket.session(now).state === 'open', viTitle: VST.macro.viTitle,
      health: h ? { score: h.last.score, label: h.zone.label, alloc: h.zone.alloc } : null,
    });
  }

  async function loadMorning() {
    const tag = document.querySelector('script[src*="js/overview-page.js"]');
    const v = ((tag && tag.getAttribute('src')) || '').replace(/^[^?]*/, '');
    const need = [['us-universe.js', () => VST.usUniverse], ['assets.js', () => VST.assets], ['us-market.js', () => VST.usMarket], ['macro.js', () => VST.macro]];
    for (const f of need) {
      if (!f[1]()) await new Promise(function (ok, bad) {
        const s = document.createElement('script');
        s.src = 'js/' + f[0] + v; s.onload = ok; s.onerror = () => bad(new Error('Chưa nạp được phần số liệu quốc tế. Tải lại trang để thử lại.'));
        document.head.appendChild(s);
      });
    }
    const day = (n) => ({ label: 'Ngày', resolution: 'D', days: n });
    const us = new VST.UsSource(), wd = new VST.WorldSource(), mc = new VST.MacroSource();
    const or = (p) => p.then((x) => x, () => null);
    const get = (src, list) => Promise.all(list.map((s) => or(src.getHistory(s[0], day(s[1]))))).then((r) => { const o = {}; list.forEach((s, i) => { o[s[0]] = r[i]; }); return o; });
    const r = await Promise.all([
      get(us, [['SPX', 1900], ['NASDAQ', 20], ['DJI', 20], ['VIXUS', 20]]),
      get(wd, [['XAUUSD', 20], ['BTCUSD', 20], ['ETHUSD', 20], ['EURUSD', 20], ['USOIL', 30]]),
      or(mc.fred('DGS10', new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10))),
      or(mc.vcb()), or(mc.calendar()),
      mtmCard && mtmCard.bars ? null : or(source.getHistory('VNINDEX', day(1900))),
    ]);
    if (!r[0].SPX && !r[1].XAUUSD && !r[1].BTCUSD) throw new Error('Chưa lấy được số liệu quốc tế. Thử lại sau ít phút.');
    return { us: r[0], world: r[1], y10: r[2], usd: r[3] && r[3].rates.USD ? r[3].rates.USD.sell : null, events: r[4] ? r[4].events : [], vn: r[5] };
  }

  // Mã khối ngoại mua / bán ròng nhiều nhất của phiên: trong phiên từ tin SSI, phiên đã xong tải theo ngày (1 lần).
  function foreignTop(b, isLive) {
    let list = null;
    if (isLive) list = Object.keys(state.live).map((s) => ({ symbol: s, net: state.live[s].foreign ? (state.live[s].foreign.buyVal || 0) - (state.live[s].foreign.sellVal || 0) : 0 }));
    else if (state.fDay && state.fDay.date === b.session) list = state.fDay.list;
    else if (!state.fDay || state.fDay.date !== b.session) {
      state.fDay = { date: b.session, list: null };
      foreignSrc.getDaySymbols(b.session).then(function (r) {
        state.fDay = { date: b.session, list: Object.keys(r).map((s) => ({ symbol: s, net: r[s].net })) };
        if (bulCard) bulCard.update();
      }, function () { /* thiếu danh sách mã: bản tin vẫn có số ròng */ });
    }
    if (!list) return null;
    const s = list.filter((x) => Math.abs(x.net) >= 1e9).sort((x, y) => y.net - x.net);
    return { buy: s.filter((x) => x.net > 0).slice(0, 5), sell: s.filter((x) => x.net < 0).slice(-5).reverse() };
  }

  // ---------- % mã trên đường MA ----------

  function maSymbols() {
    const u = VST.universe;
    return u ? u.all.filter((s) => u.info[s]).map((s) => ({ symbol: s, exchange: u.info[s].exchange })) : [];
  }

  // Giá khớp hôm nay: realtime SSI, không có thì giá cả sàn cùng ngày (VNDirect); null = chưa khớp.
  function livePrice(sym) {
    if (VST.exchanges && VST.exchanges.halted(sym)) return null; // nghỉ để chuyển sàn: tin SSI chỉ lặp lại giá 23/12
    const q = state.live[sym];
    if (q && q.price > 0) return q.price;
    const b = state.board;
    const r = b && b.sameDay && maCard.pending && b.date === maCard.pending ? b.rows[sym] : null;
    return r && r.vol > 0 && r.close > 0 ? r.close : null;
  }

  // Giá phiên `date` cho thẻ Sợ hãi & Tham lam: { price, ref } | null (chưa khớp). Realtime SSI chỉ tính tin nhận từ 9:00 của đúng ngày đó
  // (tin nhận trước giờ mở cửa còn mang giá phiên trước); không có thì giá cả sàn cùng ngày.
  function dayQuote(sym, date) {
    if (VST.exchanges && VST.exchanges.halted(sym, date)) return null;
    const q = state.live[sym];
    if (q && q.price > 0 && q.totalVol > 0 && q.at >= Date.parse(date + 'T09:00:00+07:00')) return { price: q.price, ref: q.change != null ? q.price - q.change : null };
    const b = state.board;
    const r = b && b.sameDay && b.date === date ? b.rows[sym] : null;
    return r && r.vol > 0 && r.close > 0 ? { price: r.close, ref: r.ref } : null;
  }

  // Lần tải gần nhất (ms) còn trước giờ chốt giá của hôm nay (14:46, 15:05 giờ VN) mà nay đã qua giờ đó.
  function closeDue(last) {
    const now = Date.now(), H = 3600000, d0 = Math.floor((now + 7 * H) / (24 * H)) * 24 * H - 7 * H;
    if (!last || (VST.marketClock && !VST.marketClock.isTradingDay(now))) return false;
    return [886, 905].some((m) => now >= d0 + m * 60000 && last < d0 + m * 60000);
  }

  // Các phiên đã đóng cửa theo nến VN-Index ('YYYY-MM-DD', cũ → mới).
  function closedDates() {
    const ix = state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX || [];
    const t = VST.ForeignSource.vnToday();
    return ix.map((b) => ov.dateKey(b.time)).filter((d) => d < t.date || (d === t.date && t.closed));
  }

  // Dòng giá cả sàn (tham chiếu, giá hiện tại, trần/sàn, GTGD) của phiên đang xem.
  function boardRows() {
    const b = state.board;
    return b ? ov.boardRows(b.rows, state.live, b.sameDay, VST.priceboard.priceLimits, b.session) : [];
  }

  // ---------- Độ rộng ----------

  function renderBreadth() {
    const b = state.board;
    const el = $('ov-breadth');
    const note = $('ov-breadth-note');
    if (!b) { if (state.lastLoad && !state.boardLoading) el.innerHTML = '<p class="state-msg is-empty">Chưa có dữ liệu</p>'; return; }
    const rows = boardRows();
    const by = ov.breadthBy(rows);
    // VN30: cùng nguồn nếu có, không thì theo nến ngày.
    const inGroup = rows.filter((r) => group.symbols.indexOf(r.symbol) >= 0);
    let vn30;
    if (inGroup.length) {
      vn30 = ov.breadthBy(inGroup.map((r) => Object.assign({}, r, { exchange: 'hose' }))).hose;
    } else {
      const br = ov.breadth(group.symbols.map((s) => ({ symbol: s, q: quoteOf(s) })));
      vn30 = { up: br.up, down: br.down, flat: br.flat, ceil: 0, floor: 0, total: br.total, listed: group.symbols.length, value: 0 };
    }
    state.by = Object.assign({}, by, { vn30: vn30 }); // cho mặt ô
    const traded = EXCHANGES.reduce((a, x) => a + by[x[0]].total, 0);
    const liveCount = rows.filter((r) => state.live[r.symbol]).length;
    note.textContent = b.sameDay ? 'Phiên ' + shortDate(b.date) + (liveCount ? ' · realtime' : '')
      : liveCount ? 'Realtime · ' + num(traded, 0) + ' mã đã khớp' : '';
    if (b.error && !rows.length) {
      el.innerHTML = '<p class="ov-err">' + esc(b.error) + '</p>';
      return;
    }
    if (!traded) {
      el.innerHTML = '<p class="state-msg is-empty">Chưa có giá phiên ' + shortDate(b.session) + '. Số liệu hiện khi có giá khớp realtime ' +
        'hoặc khi VNDirect cập nhật dữ liệu cuối ngày.</p>';
      return;
    }
    const approx = !b.sameDay;
    const halted = by.hnx.listed > 0 && rows.some((r) => r.halted);
    el.innerHTML = exchangesOf(b.session).map((x) => breadthRow(x[1], by[x[0]], approx)).join('') + breadthRow(group.name, vn30, approx, true) +
      (halted ? '<p class="ov-foot dim">' + num(by.hnx.listed, 0) + ' mã HNX nghỉ giao dịch 24 và 25/12 để chuyển sang HOSE, giao dịch lại từ 28/12.</p>' : '');
  }

  // Các sàn có giao dịch trong phiên: bỏ HNX từ 24/12/2026 (24, 25/12 nghỉ, từ 28/12 các mã đã ở HOSE).
  function exchangesOf(session) {
    const X = VST.exchanges;
    return EXCHANGES.filter((x) => !(X && x[0] === 'hnx' && session > X.LAST_DAY));
  }

  function breadthRow(name, br, approx, noValue) {
    const tot = br.total || 1;
    const w = (n) => (n / tot * 100).toFixed(2) + '%';
    const upOnly = br.up - br.ceil, downOnly = br.down - br.floor;
    return '<div class="ov-br">' +
      '<div class="ov-br-top"><b>' + esc(name) + '</b>' +
        (noValue || !br.value ? '' : '<span class="dim">GTGD ' + (approx ? '≈ ' : '') + num(br.value / 1e9, 0) + ' tỷ</span>') + '</div>' +
      '<div class="ov-breadth-bar" role="img" aria-label="' + esc(name) + ': ' + br.up + ' mã tăng, ' + br.flat + ' đứng giá, ' + br.down + ' mã giảm">' +
        '<i class="bg-ceil" style="width:' + w(br.ceil) + '"></i><i class="bg-up" style="width:' + w(upOnly) + '"></i>' +
        '<i class="bg-ref" style="width:' + w(br.flat) + '"></i><i class="bg-down" style="width:' + w(downOnly) + '"></i>' +
        '<i class="bg-floor" style="width:' + w(br.floor) + '"></i></div>' +
      '<div class="ov-br-legend"><span class="up">▲ <b>' + br.up + '</b>' + (br.ceil ? ' <small class="ceil">(' + br.ceil + ' trần)</small>' : '') + '</span>' +
        '<span class="ref">■ <b>' + br.flat + '</b></span>' +
        '<span class="down">▼ <b>' + br.down + '</b>' + (br.floor ? ' <small class="floor">(' + br.floor + ' sàn)</small>' : '') + '</span></div>' +
      '</div>';
  }

  // ---------- Nổi bật phiên ----------

  const HOT_N = 10;
  const HOT_NAMES = { value: 'GTGD lớn nhất', vol: 'KL lớn nhất', ceil: 'Mã tăng trần', floor: 'Mã giảm sàn' };

  function renderHot() {
    const seg = $('ov-hot-seg');
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.dataset.hot === state.hotKind);
      b.setAttribute('aria-pressed', String(b.dataset.hot === state.hotKind));
    });
    const b = state.board;
    const el = $('ov-hot'), liqEl = $('ov-liq'), note = $('ov-hot-note');
    if (!b) {
      if (state.lastLoad && !state.boardLoading) { el.innerHTML = '<p class="state-msg is-empty">Chưa có dữ liệu</p>'; liqEl.innerHTML = ''; }
      return;
    }
    const rows = boardRows();
    const approx = !b.sameDay;
    note.textContent = b.sameDay ? 'Phiên ' + shortDate(b.date) : rows.some((r) => state.live[r.symbol]) ? 'Realtime, chỉ mã đang nhận giá' : '';
    // Thanh khoản phiên so với TB 20 phiên đã chốt trước đó (GTGD khớp lệnh theo sàn của thẻ Vòng quay vốn hóa).
    const daily = state.turn && state.turn.daily;
    const liq = ov.liquidity(ov.breadthBy(rows), daily, b.session, 20);
    // Phiên đang diễn ra: so với TB20 cùng giờ (TB20 × phần KL cả phiên thường đã khớp tới giờ này, đường VST.VOL_CURVE),
    // không thì 10:00 lúc nào cũng thấy "× 0,2 TB20" màu đỏ.
    const t = VST.ForeignSource.vnToday();
    const nowSec = Math.floor(Date.now() / 1000);
    const share = b.session === t.date && !t.closed && VST.consult && VST.config.consult
      ? VST.consult.sessionFraction(nowSec, nowSec, VST.config.consult.scan) : 1;
    state.liq = { today: liq.all.today, ratio: liq.all.ratio == null ? null : liq.all.ratio / share, share: share, approx: approx }; // cho mặt ô
    const cell = (name, x) => {
      const r = x.ratio != null && share < 1 ? x.ratio / share : x.ratio;
      const cls = r == null ? '' : r >= 1.2 ? ' up' : r <= 0.8 ? ' down' : ' ref';
      const tip = share < 1 && r != null ? ' title="GTGD đến giờ so với TB 20 phiên tính đến cùng giờ (TB20 × ' + num(share * 100, 0) + '%: phần GTGD cả phiên thường đã khớp tới giờ này)"' : '';
      return '<div class="ov-liq-cell"' + tip + '><span class="ov-liq-name">' + esc(name) + '</span>' +
        '<b>' + (x.today > 0 ? (approx ? '≈ ' : '') + num(x.today / 1e9, 0) + ' tỷ' : '–') + '</b>' +
        '<span class="ov-liq-sub' + cls + '">' + (r != null ? '× ' + num(r, 2) + (share < 1 ? ' TB20 cùng giờ' : ' TB20') : x.avg != null ? 'TB20 ' + num(x.avg / 1e9, 0) + ' tỷ' : daily ? 'Chưa đủ số liệu' : 'Đang tải TB20…') + '</span></div>';
    };
    liqEl.innerHTML = cell('Toàn thị trường', liq.all) + exchangesOf(b.session).map((x) => cell(x[1], liq[x[0]])).join('');
    if (b.error && !rows.length) { el.innerHTML = '<p class="state-msg is-error">' + esc(b.error) + '</p>'; return; }
    const kind = state.hotKind;
    const list = ov.hotList(rows, kind, HOT_N);
    if (!list.length) {
      el.innerHTML = '<p class="state-msg is-empty">' + (kind === 'ceil' ? 'Chưa có mã nào ở giá trần.' : kind === 'floor' ? 'Chưa có mã nào ở giá sàn.'
        : 'Chưa có mã khớp lệnh trong phiên ' + shortDate(b.session) + '.') + '</p>';
      return;
    }
    const exName = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
    const total = kind === 'ceil' || kind === 'floor' ? ov.hotList(rows, kind, 1e6).length : 0;
    el.innerHTML = '<h3 class="ov-sub-h">' + esc(HOT_NAMES[kind]) + (total > HOT_N ? ' (' + total + ' mã, hiện ' + HOT_N + ' mã GTGD lớn nhất)' : total ? ' (' + total + ' mã)' : '') + '</h3>' +
      '<ol class="ov-hot-list">' + list.map(function (r) {
        const cls = kind === 'ceil' ? 'ceil' : kind === 'floor' ? 'floor' : dirClass(r.pct);
        return '<li><a href="overview.html?symbol=' + encodeURIComponent(r.symbol) + '" data-open="' + esc(r.symbol) + '">' +
          '<b class="ov-hot-sym">' + esc(r.symbol) + '</b><span class="ov-hot-ex dim">' + esc(exName[r.exchange] || '') + '</span>' +
          '<span class="ov-hot-px ' + cls + '">' + num(r.price, 2) + ' <small>' + pct(r.pct) + '</small></span>' +
          '<span class="ov-hot-val">' + (kind === 'vol' ? num(r.vol / 1e6, 2) + ' tr CP' : num(r.value / 1e9, 1) + ' tỷ') + '</span></a></li>';
      }).join('') + '</ol>';
  }

  // ---------- Tác động chỉ số ----------

  function renderImpact() {
    const seg = $('ov-impact-seg');
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.dataset.ix === state.impactIx);
      b.setAttribute('aria-pressed', String(b.dataset.ix === state.impactIx));
    });
    const el = $('ov-impact'), foot = $('ov-impact-foot');
    const ixSym = state.impactIx;
    const iq = ov.quote(state.bars[ixSym]);
    let res, info = '';
    if (ixSym === 'VNINDEX') {
      if (!state.board) return;
      if (!state.shares) {
        el.innerHTML = state.sharesError ? '<p class="ov-err">Không tải được số cổ phiếu (vnstock-js) để tính tác động VN-Index.</p>'
          : '<div class="skeleton ov-sk-line"></div>';
        foot.textContent = '';
        return;
      }
      const hose = boardRows().filter((r) => r.exchange === 'hose');
      res = VST.impact.vnindex(hose, state.shares, iq && iq.prev);
      info = 'Ước tính theo vốn hóa (số CP lưu hành)' + (res.missing.length ? ', thiếu số CP ' + res.missing.length + ' mã' : '');
    } else {
      const fit = state.vn30Fit;
      if (!fit) {
        el.innerHTML = state.lastLoad ? '<p class="dim">Chưa đủ dữ liệu để ước lượng trọng số VN30.</p>' : '<div class="skeleton ov-sk-line"></div>';
        foot.textContent = '';
        return;
      }
      res = VST.impact.weighted(group.symbols.map(function (s) {
        const q = quoteOf(s);
        return { symbol: s, ref: q && q.prev, price: q && q.price };
      }), fit.weights);
      info = 'Trọng số ước lượng từ ' + fit.days + ' phiên' + (fit.r2 != null ? ' (R² ' + num(fit.r2, 2) + ')' : '');
    }
    const t = VST.impact.top(res.list, ocfg.impact.top);
    state.impactTop = { ix: ixSym, up: t.up, down: t.down }; // cho mặt ô
    if (!t.up.length && !t.down.length) {
      el.innerHTML = '<p class="state-msg is-empty">Chưa có giá phiên này.</p>';
      foot.textContent = info;
      return;
    }
    const max = Math.max.apply(null, t.up.concat(t.down).map((x) => Math.abs(x.points)).concat([1e-9]));
    const col = (title, list, cls) => '<div class="ov-imp-col"><h3 class="ov-imp-h ' + cls + '">' + title + '</h3>' +
      (list.length ? '<ul class="ov-list">' + list.map((x) =>
        '<li><a class="ov-row ov-imp-row" href="overview.html?symbol=' + encodeURIComponent(x.symbol) + '" data-open="' + esc(x.symbol) + '">' +
        '<b class="ov-sym">' + esc(x.symbol) + '</b>' +
        '<span class="ov-imp-pct ' + cls + '">' + pct(x.pct) + '</span>' +
        '<span class="ov-imp-pts ' + cls + '">' + signed(x.points, 2) + '</span>' +
        '<i class="ov-imp-bar ' + cls + '" style="width:' + (Math.abs(x.points) / max * 100).toFixed(1) + '%"></i></a></li>').join('') + '</ul>'
        : '<p class="ov-empty dim">Không có mã</p>') + '</div>';
    el.innerHTML = col('Kéo lên', t.up, 'up') + col('Kéo xuống', t.down, 'down');
    foot.textContent = 'Tổng ' + res.list.length + ' mã: ' + signed(res.total, 2) + ' điểm' +
      (iq && iq.chg != null ? ' · ' + (ixSym === 'VN30' ? 'VN30' : 'VN-Index') + ' thực tế: ' + signed(iq.chg, 2) + ' điểm' : '') + '. ' + info + '.';
  }

  // ---------- Radar ----------

  function renderRadar() {
    const grid = $('ov-radar-grid');
    const syms = state.radarSyms;
    $('ov-radar-count').textContent = syms.length ? '· ' + syms.length + ' mã' : '';
    if (!syms.length) return;
    const key = syms.join();
    if (state.radarGridKey !== key) {
      state.radarGridKey = key;
      grid.innerHTML = syms.map((s) => '<button type="button" class="rdr-cell" data-symbol="' + esc(s) + '">' + esc(s) + '</button>').join('');
    }
    renderRadarState();
    const live = ov.session(Date.now()).live;
    $('ov-radar-feed').innerHTML = state.feed.length ? state.feed.map((ev) =>
      '<li class="rdr-item"><div class="rdr-line"><time>' + vnClock(ev.time) + '</time>' +
      '<button type="button" class="rdr-sym" data-symbol="' + esc(ev.symbol) + '">' + esc(ev.symbol) + '</button>' +
      '<span class="rdr-tag k-' + esc(ev.kind) + '">' + esc(ev.label) + '</span></div>' +
      '<p class="rdr-text">' + esc(ev.text) + '</p></li>').join('')
      : '<li class="ov-empty dim">' + (live ? 'Đang quét… chưa có sự kiện nào.'
        : 'Radar chạy trong giờ giao dịch (9:00–14:45) khi trang đang mở. Ngoài giờ không có sự kiện mới.') + '</li>';
  }

  // Trạng thái (đang quét / ngoài giờ) và ô mã sáng màu (hết hạn sau highlightMs).
  function renderRadarState() {
    const now = Date.now();
    const sess = ov.session(now);
    const st = $('ov-radar-state');
    st.className = 'ov-radar-state' + (sess.live ? ' on' : '');
    st.lastElementChild.textContent = sess.live ? vnClock(now) : 'Ngoài giờ giao dịch';
    const grid = $('ov-radar-grid');
    grid.classList.toggle('is-scanning', sess.id === 'open');
    // Tối đa radar.maxLit ô sáng cùng lúc (sự kiện mới nhất trước); freshMs đầu tô kín, sau đó chỉ nền nhạt.
    const lit = {};
    Object.keys(state.hits).filter((k) => state.hits[k].until > now)
      .sort((a, b) => state.hits[b].at - state.hits[a].at).slice(0, rcfg.maxLit)
      .forEach((k) => { lit[k] = state.hits[k]; });
    Array.prototype.forEach.call(grid.querySelectorAll('.rdr-cell'), function (c) {
      const h = lit[c.dataset.symbol];
      c.className = 'rdr-cell' + (h ? ' hit k-' + h.kind + (now - h.at < rcfg.freshMs ? ' fresh' : '') : '');
    });
  }

  // { mã → số cổ phiếu } từ ratios.json (tác động VN-Index, vòng quay vốn hóa).
  async function sharesMap() {
    const all = await fund.getAllRatios();
    const sh = {};
    Object.keys(all || {}).forEach((k) => { if (all[k].shares > 0) sh[k] = all[k].shares; });
    return sh;
  }

  // ---------- Vòng quay vốn hóa (GTGD khớp lệnh / vốn hóa 3 sàn) ----------

  // Tải theo khung dài nhất đã chọn (đổi về khung ngắn không tải lại); khung dài hơn dữ liệu đang có → tải thêm.
  async function loadTurnover(force) {
    const T = VST.turnover;
    const t = state.turn;
    const want = t && !t.error && T.range(t.rangeId).days > T.range(turnCard.range).days ? t.rangeId : turnCard.range;
    if (state.turnLoading) { if (!t || T.range(want).days > (t.span || 0)) state.turnPending = true; return; }
    if (!force && t && t.daily && t.span >= T.range(want).days && Date.now() - t.at < TURN_REFRESH_MS) return;
    state.turnLoading = true;
    renderTurnover();
    try {
      const shares = state.shares || await sharesMap();
      const r = await turnSrc.getMarket(want, shares);
      state.turn = { daily: r.daily, span: T.range(want).days, rangeId: want, latest: r.latest, missing: r.missing,
        anchors: r.anchors.length, shares: shares, at: Date.now() };
    } catch (err) {
      state.turn = Object.assign({}, t || {}, { error: messageOf(err), at: Date.now() });
    } finally {
      state.turnLoading = false;
    }
    renderTurnover();
    if (state.turnPending) { state.turnPending = false; loadTurnover(); }
  }

  function renderTurnover() {
    const T = VST.turnover, C = VST.TurnoverCard;
    const t = state.turn || {};
    let extra = '';
    if (t.latest && t.latest.rows && t.shares) {
      const top = T.sectorRatios(t.latest.rows, t.shares, VST.universe).slice(0, 5);
      if (top.length) {
        extra = '<h3 class="ov-sub-h">5 ngành có tỷ lệ cao nhất phiên ' + C.fDate(t.latest.date) + '</h3><ol class="ov-trank">' +
          top.map((x) => '<li><span>' + esc(x.name) + '</span><b>' + C.pct(x.ratio) + '</b></li>').join('') + '</ol>';
      }
    }
    const names = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
    const miss = (t.missing || []).map((e) => names[e] || e);
    if (t.daily && bulCard) bulCard.update();
    if (t.daily) renderHot(); // thanh khoản so TB 20 phiên dùng chung số liệu GTGD theo sàn
    turnCard.set({
      loading: state.turnLoading, error: t.error, daily: t.daily, span: t.span, extra: extra,
      note: 'Giá trị khớp lệnh chia vốn hóa ' + (miss.length ? 'các sàn còn lại (thiếu ' + miss.join(', ') + ')' : 'toàn thị trường') +
        '. Vốn hóa các phiên cũ ước tính theo điểm chỉ số và vốn hóa ở các phiên mốc nên có thể lệch nhẹ.',
    });
  }

  // ---------- Khối ngoại toàn thị trường ----------

  // Hai nguồn tải cùng lúc: lịch sử nhiều năm ở máy chủ của web và 20 phiên lấy thẳng VNDirect (lấp phiên máy chủ chưa kịp có; máy chủ lỗi thì thẻ vẫn như trước).
  async function loadForeign() {
    const old = state.foreign;
    if (state.foreignLoading || (old && Date.now() - old.at < (old.long ? FOREIGN_REFRESH_MS : 300000))) return;
    state.foreignLoading = true;
    // Ngày giao dịch theo nến VN-Index (nếu đã có) để chỉ hỏi VNDirect đúng các phiên thiếu.
    const ix = state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX;
    let days = null, rows = null, wait = 2, error = null;
    const done = function () {
      wait--;
      if (wait && !days && !rows) return; // chưa có gì mới, còn chờ nguồn kia
      const base = days || (old && old.long ? old.days : null);
      state.foreign = { days: VST.foreignFlow.merge(base || (rows ? null : old && old.days), rows), long: !!(base && base.length), loading: wait > 0, error: error, at: Date.now() };
      renderForeign();
    };
    await Promise.all([
      foreignHist.load().then((r) => { days = VST.foreignFlow.decode(r); }).catch(() => {}).then(done),
      foreignSrc.getMarket(FOREIGN_SESSIONS, ix && ix.length ? ix.map((b) => ov.dateKey(b.time)) : null)
        .then((r) => { rows = r.rows; }).catch((err) => { error = messageOf(err); }).then(done),
    ]);
    state.foreignLoading = false;
    if (bulCard && state.board) bulCard.update();
  }

  // Phiên đang diễn ra: cộng khối ngoại cộng dồn trong ngày (tin SSI trường 48–51) của các mã đang nhận giá realtime, tách HSX (gồm HNX) và UPCoM.
  function liveForeign() {
    const info = VST.universe ? VST.universe.info : {}, out = {};
    const add = function (k, f) {
      const o = out[k] || (out[k] = { buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, symbols: 0 });
      o.buyVol += f.buyVol || 0; o.sellVol += f.sellVol || 0; o.buyVal += f.buyVal || 0; o.sellVal += f.sellVal || 0; o.symbols++;
    };
    Object.keys(state.live).forEach(function (s) {
      const f = state.live[s].foreign;
      if (!f || !(f.buyVal > 0 || f.sellVal > 0)) return;
      add('all', f);
      add(info[s] && info[s].exchange === 'upcom' ? 'upcom' : 'hsx', f);
    });
    return out.all ? out : null;
  }

  function renderForeign() {
    const f = state.foreign;
    if (!f) return; // khung chờ
    const ix = state.bars[cfg.backtest.indexSymbol] || state.bars.VNINDEX;
    const lastKey = f.days.length ? f.days[f.days.length - 1].date : null;
    const ixDay = ix && ix.length ? ov.dateKey(ix[ix.length - 1].time) : null;
    // Đã có số chốt của phiên nến VN-Index cuối → không thay bằng số tạm tính.
    foreignCard.set({ days: f.days, long: f.long, loading: f.loading, error: f.error, bars: ix, live: ixDay && (!lastKey || ixDay > lastKey) ? liveForeign() : null });
    state.fRows = foreignCard.rows('all', FOREIGN_SESSIONS);
  }

  function fDate(t, year) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (x) => String(x).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (year ? '/' + d.getUTCFullYear() : '');
  }

  function listHtml(rows, empty) {
    return rows.length ? rows.map((r) => rowHtml(r, '')).join('') : '<li class="ov-empty dim">' + empty + '</li>';
  }

  function rowHtml(r, extra) {
    const q = r.q;
    const cls = q ? dirClass(q.chg) : '';
    return '<li><a class="ov-row" href="dashboard.html?symbol=' + encodeURIComponent(r.symbol) + '">' +
      '<b class="ov-sym">' + esc(r.symbol) + '</b>' + extra +
      '<span class="ov-price ' + cls + '">' + (q ? num(q.price, 2) : '–') + '</span>' +
      '<span class="ov-pct ' + cls + '">' + (q && q.pct != null ? pct(q.pct) : '–') + '</span></a></li>';
  }

  // ---------- Tín hiệu ----------

  // Chiến lược đang bật ở tab Cảnh báo của trang Quant (localStorage vst.signals.v1), bỏ chiến lược trong ngày / chỉ cho phái sinh.
  function loadStrategies() {
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem('vst.signals.v1')) || {}; } catch (e) { /* bỏ qua */ }
    return Object.keys(bt.STRATEGIES).filter(function (id) {
      const st = bt.STRATEGIES[id];
      if (st.intraday || st.derivativeOnly) return false;
      const p = prefs.strategies && prefs.strategies[id];
      return p ? !!p.on : cfg.signals.defaultStrategies.indexOf(id) >= 0;
    }).map(function (id) {
      const p = prefs.strategies && prefs.strategies[id];
      return { id: id, params: Object.assign(bt.defaultParams(id), p && p.params) };
    });
  }
  function needsIndex() { return strategies.some((s) => bt.STRATEGIES[s.id].needsIndex); }
  function daysNeeded() {
    const look = strategies.reduce((m, s) => Math.max(m, bt.STRATEGIES[s.id].lookback(s.params)), 20);
    return Math.max(ocfg.days, Math.ceil((look + ocfg.signalWindow + 10) * 1.5) + 10);
  }

  // Danh mục theo dõi chung ("Danh mục của tôi" ở Bảng giá = Đồ thị kỹ thuật, js/watch-store.js): 12 mã Việt Nam đầu.
  function loadWatchlist() {
    if (!VST.watchStore) return cfg.priceboard.defaultWatchlist.slice();
    return VST.watchStore.vnOnly(VST.watchStore.list(), VST.universe && VST.universe.info).slice(0, 12);
  }

  // ---------- Tin thị trường ----------
  // Tin news-crawler (bộ nhớ đệm chung của khung — đã tải sẵn lúc vào web) lọc theo từ khóa thị trường (VST.config.overview.news).

  async function loadNews(force) {
    try {
      const items = await newsSrc.getDays(0, ocfg.news.days, force);
      state.news = items.filter((it) => newsMatch(it.title)); // chỉ xét tiêu đề: tóm tắt hay nhắc lan man
      state.newsError = '';
    } catch (err) {
      state.newsError = messageOf(err);
    }
    state.newsAt = Date.now();
    renderNews();
  }

  function renderNews() {
    const el = $('ov-news');
    const list = (state.news || []).slice(0, ocfg.news.max);
    $('ov-news-note').textContent = state.news ? state.news.length + ' tin về VN-Index, chứng khoán trong ' + ocfg.news.days + ' ngày' : '';
    if (!state.news) {
      el.innerHTML = state.newsError ? '<li class="ov-empty"><span class="ov-err">' + esc(state.newsError) + '</span></li>'
        : '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>'.repeat(4);
      return;
    }
    el.innerHTML = list.length ? list.map((it, i) =>
      '<li><a class="ov-news-item" href="' + esc(it.link) + '" target="_blank" rel="noopener noreferrer">' +
      '<b class="ov-news-t">' + esc(it.title) + '</b>' +
      (i < ocfg.news.summaries && it.summary ? '<span class="ov-news-sum">' + esc(it.summary) + '</span>' : '') +
      '<span class="ov-news-meta dim">' + esc(it.source || '') + ' · ' + VST.news.timeAgo(it.time) + '</span></a></li>').join('')
      : '<li class="ov-empty dim">Chưa có tin thị trường trong ' + ocfg.news.days + ' ngày qua.</li>';
  }

  // ---------- Tiện ích ----------

  function uniq(arr) { return arr.filter((x, i) => x && arr.indexOf(x) === i); }
  function dirClass(chg) { return chg == null ? '' : chg > 1e-9 ? 'up' : chg < -1e-9 ? 'down' : 'ref'; }
  function num(v, d) { return v == null ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function signed(v, d) { return v == null ? '–' : ((v > 0 ? '+' : '') + num(v, d)).replace(/^[+-](?=[0.,]+$)/, ''); }
  function pct(r) { return r == null ? '–' : ((r > 0 ? '+' : '') + num(r * 100, 2)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; } // 0,00% không kèm dấu
  function day(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  function shortDate(key) { return key ? key.slice(8, 10) + '/' + key.slice(5, 7) : ''; }
  // Giờ:phút theo giờ Việt Nam (sự kiện Radar gắn với giờ giao dịch, không theo múi giờ máy).
  function vnClock(ms) {
    const d = new Date(ms + 7 * 3600000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }
  function clock(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
});
