// Đồ thị kỹ thuật (dashboard.html, chạy trong khung index.html), bố cục kiểu TradingView: tab mã vừa xem, thanh công cụ, công cụ vẽ dọc,
// biểu đồ ở giữa (chia 1–4 ô, mỗi ô một mã / khung / chỉ báo riêng; ô đang chọn có viền, thanh công cụ và cột phải áp vào ô đó),
// nút khoảng thời gian (1 ngày … 5 năm) phía dưới; cột phải chọn bằng dải biểu tượng: Theo dõi (danh mục theo dõi +
// chi tiết mã/sổ lệnh realtime), Phân tích (hội chẩn 6 vai trò, js/analysis-pane.js), Cơ bản, Thảo luận, Tin tức.
// Chạm lại tab đang mở ở cột phải → thu gọn cột (biểu đồ rộng ra), chạm lần nữa mở lại.
// Khởi tạo, gắn sự kiện giao diện và tự làm mới.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.prefs.v1';
  const MAX_RECENT = 6;
  // Khung thời gian luôn hiện thành nút; các khung còn lại nằm trong ô chọn #tf-more bên cạnh.
  const TF_PINNED = ['1', '60', 'D', 'W'];
  const SYMBOL_RE = /^[A-Z0-9]{2,15}$/;

  // Khoảng thời gian hiển thị: khung nến cần dùng và số ngày nhìn thấy.
  // Thứ tự tăng dần như TradingView; 'ytd' = từ đầu năm (số ngày tính lúc bấm).
  const RANGES = [
    { key: '1d', label: '1 ngày', tf: '15', days: 1 },
    { key: '5d', label: '5 ngày', tf: '60', days: 5 },
    { key: '1m', label: '1 tháng', tf: 'D', days: 30 },
    { key: '3m', label: '3 tháng', tf: 'D', days: 91 },
    { key: '6m', label: '6 tháng', tf: 'D', days: 182 },
    { key: 'ytd', label: 'Từ đầu năm', tf: 'D', days: null },
    { key: '1y', label: '1 năm', tf: 'D', days: 365 },
    { key: '5y', label: '5 năm', tf: 'W', days: 365 * 5 },
  ];
  // Số ngày từ 1/1 năm nay (giờ Việt Nam) đến hôm nay.
  const ytdDays = function () {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return Math.max(1, Math.ceil((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000));
  };
  const rangeDays = (r) => (r.days == null ? ytdDays() : r.days);
  const CHART_TYPES = [
    ['candle_solid', 'Nến'], ['candle_stroke', 'Nến rỗng'], ['heikin_ashi', 'Heikin Ashi'], ['renko', 'Renko'], ['linebreak', 'Ngắt 3 đường'], ['range', 'Thanh biên độ (Range)'], ['kagi', 'Kagi'], ['pnf', 'Điểm & Hình (P&F)'], ['ohlc', 'Thanh OHLC'], ['line', 'Đường'], ['markers', 'Đường có điểm'], ['step', 'Đường bậc thang'], ['baseline', 'Đường cơ sở'], ['area', 'Vùng'], ['columns', 'Cột'], ['hilo', 'Cao - thấp'],
  ];

  // Đổi nguồn dữ liệu tại đây. Cổ phiếu VN: VNDirect; tài sản thế giới (VST.assets: vàng, coin, Forex, dầu): VST.WorldSource.
  const source = new VST.MarketRouter(
    new VST.VndirectSource({ batchSize: cfg.batchSize }),
    new VST.WorldSource(cfg.globalAssets));
  // Nến của các ô: mở nhanh bằng đoạn mới nhất, kéo về bên trái thì tải tiếp nến cũ (js/chart-history.js).
  const hist = new VST.ChartHistory(source);

  // Tài sản thế giới theo mã (null với cổ phiếu, chỉ số, phái sinh VN); số lẻ theo tài sản (coin: theo giá sau khi tải nến).
  const assetOf = (s) => (VST.assets ? VST.assets.world(s) : null);
  // Biểu đồ hai mã "VCB/BID", "HPG-HSG" (tỉ số / chênh lệch như TradingView): cả hai vế phải là mã có thật.
  const spreadOf = (s) => {
    const p = VST.chartTools && VST.chartTools.parseSpread ? VST.chartTools.parseSpread(s) : null;
    return p && (isVnSymbol(p.a) || assetOf(p.a)) && (isVnSymbol(p.b) || assetOf(p.b)) ? p : null;
  };
  const decOf = (s) => {
    const sp = spreadOf(s);
    if (sp) return sp.op === '/' ? 4 : Math.max(decOf(sp.a), decOf(sp.b));
    const a = assetOf(s); return (a && a.decimals) || 2;
  };
  const isVnSymbol = (s) => !!(derivatives[s] || (VST.universe && VST.universe.info && VST.universe.info[s]) ||
    /^(VNINDEX|VN30|HNX|HNX30|UPCOM|VN100)$/.test(s));
  // Gõ tắt / kiểu TradingView → mã chuẩn: "EUR/USD" → EURUSD, GOLD → XAUUSD, SOL → SOLUSDT, BINANCE:BTCUSDT → BTCUSD.
  const canonical0 = (s) => (VST.assets ? VST.assets.canonical(s, isVnSymbol) : s);
  // Mã chuẩn; dạng hai mã (A/B, A-B, A*B, A+B) giữ nguyên khi chuỗi ghép không phải một mã có thật (EUR/USD vẫn là EURUSD).
  const canonical = (s) => {
    const whole = canonical0(s);
    if (isVnSymbol(whole) || assetOf(whole)) return whole;
    const p = VST.chartTools && VST.chartTools.parseSpread ? VST.chartTools.parseSpread(s) : null;
    if (p) {
      const a = canonical0(p.a), b = canonical0(p.b), sp = a + p.op + b;
      if (spreadOf(sp)) return sp;
    }
    return whole;
  };
  const okSymbol = (s) => SYMBOL_RE.test(s || '') || !!spreadOf(s);
  // Khung tùy chỉnh (2 giờ, 45 phút, 3 ngày, 3 tháng…): thêm vào cfg.timeframes khi gặp lần đầu (gõ khung, prefs đã lưu, ô khác đồng bộ).
  const ensureTf = (k) => {
    if (!k) return false;
    if (cfg.timeframes[k]) return true;
    const t = VST.chartTools && VST.chartTools.customTf ? VST.chartTools.customTf(k, cfg.timeframes) : null;
    if (!t) return false;
    cfg.timeframes[k] = t;
    const more = document.getElementById('tf-more');
    if (more && !Array.prototype.some.call(more.options, (o) => o.value === k)) {
      const o = document.createElement('option');
      o.value = k; o.textContent = t.label;
      more.appendChild(o);
    }
    return true;
  };
  // Mã hiển thị: cổ phiếu Mỹ trùng mã VN lưu nội bộ khác (CATUS = CAT, BRKB = BRK.B), hiện lại mã gốc.
  const shown = (s) => (VST.assets && VST.assets.display ? VST.assets.display(s) : s);
  // Hợp đồng tương lai VN30 (dữ liệu nến VNDirect như cổ phiếu, giá theo điểm; không có sổ lệnh SSI theo mã này).
  const derivatives = {};
  cfg.derivatives.contracts.forEach(function (c) { derivatives[c.symbol] = c; });

  // Chỉ báo, kiểu biểu đồ, thang giá, giao diện theo tài khoản (js/chart-prefs.js): gọi trước khi đọc cài đặt đã lưu, vì trình duyệt này có thể vừa đổi tài khoản.
  const CP = VST.chartPrefs || null;
  if (CP) CP.begin(ctx.user && ctx.user.id);
  const prefs = loadPrefs();
  // Cho phép mở thẳng một mã: dashboard.html?symbol=HPG (ví dụ từ trang RRG, Bảng giá).
  const urlParams = new URLSearchParams(location.search);
  const urlSymbol = (urlParams.get('symbol') || '').trim().toUpperCase();
  // Jarvis (nét vẽ, tab ý kiến): chỉ tài khoản quản trị vì Claude của chủ web chỉ ghi vào tài khoản đó.
  const jarvisOn = !!(VST.jarvis && window.klinecharts && ctx.profile && ctx.profile.role === 'admin');
  const SIDE_TABS = ['watch', 'analysis', 'fund', 'chat', 'news'].concat(jarvisOn && VST.jarvisView ? 'jarvis' : []);
  const MAX_CELLS = 4;
  // Mã mặc định cho ô mới khi chia ô (bỏ mã đã có ở ô khác).
  const CELL_SYMBOLS = ['VNINDEX', 'VN30', 'VN30F1M', 'HPG', 'FPT', 'VCB'];

  // Một ô biểu đồ: cấu hình lưu lại (mã, khung, khoảng, chỉ báo, kiểu, thang).
  function cleanCell(c) {
    c = c || {};
    return {
      symbol: canonical(okSymbol(c.symbol) ? c.symbol : cfg.defaultSymbol),
      tfKey: ensureTf(c.tfKey) ? c.tfKey : cfg.defaultTimeframe,
      range: RANGES.some((r) => r.key === c.range) ? c.range : null,
      // Chỉ báo đang dùng (danh sách instance của js/chart-studies.js). null = dùng chỉ báo mặc định.
      studies: Array.isArray(c.studies) ? VST.chartStudies.normalizeList(c.studies) : null,
      chartType: CHART_TYPES.some((t) => t[0] === c.chartType) ? c.chartType : 'candle_solid',
      scale: ['normal', 'logarithm', 'percentage', 'indexed'].indexOf(c.scale) >= 0 ? c.scale : 'normal',
      legendHidden: !!c.legendHidden,
      // Cài đặt giao diện của ô (hộp "Cài đặt", js/chart-settings.js). null = mặc định đã lưu / mặc định gốc.
      look: c.look && VST.chartLook ? VST.chartLook.clean(c.look) : null,
      // So sánh mã khác (tối đa 3 mã) trên khung giá của ô.
      compare: Array.isArray(c.compare) ? c.compare.filter((x) => SYMBOL_RE.test(x || '')).map(canonical)
        .filter((x, k, a) => a.indexOf(x) === k).slice(0, 3) : [],
    };
  }
  // Tùy chọn cũ (1 biểu đồ) nằm ở các trường gốc; bản mới thêm cells/layout/active.
  const savedCells = Array.isArray(prefs.cells) && prefs.cells.length ? prefs.cells.slice(0, MAX_CELLS).map(cleanCell) : [cleanCell(prefs)];
  const layout = [1, 2, 3, 4].indexOf(+prefs.layout) >= 0 ? +prefs.layout : 1;
  const state = {
    layout: layout,
    // Chia nhiều ô: "Cùng mã" (như Sync symbol của TradingView) đổi mã một ô thì mọi ô đổi theo, mỗi ô giữ khung thời gian riêng.
    syncSym: !!prefs.syncSym,
    syncTf: !!prefs.syncTf,
    syncTime: !!prefs.syncTime,
    cells: savedCells,
    active: Math.max(0, Math.min(layout - 1, +prefs.active || 0)),
    recent: Array.isArray(prefs.recent) ? prefs.recent.filter((s) => SYMBOL_RE.test(s)).slice(0, MAX_RECENT) : [],
    // dashboard.html?symbol=HPG&tab=analysis mở thẳng khung Phân tích (ô tìm nhanh, link trang Phân tích mã cũ).
    sideTab: SIDE_TABS.indexOf(urlParams.get('tab')) >= 0 ? urlParams.get('tab')
      : SIDE_TABS.indexOf(prefs.sideTab) >= 0 ? prefs.sideTab : 'watch',
    sideCollapsed: !!prefs.sideCollapsed && !urlParams.get('tab'),
    sideSymbol: null, // mã cột phải đang theo (= mã ô đang chọn)
    refreshing: false,
    lastRefresh: 0,
  };
  if (SYMBOL_RE.test(urlSymbol)) state.cells[state.active].symbol = canonical(urlSymbol);
  while (state.cells.length < state.layout) state.cells.push(newCell());
  // Màn hẹp (điện thoại, máy gập ≤ 960px): lần đầu mở thì thu gọn tên chỉ báo (như TradingView trên điện thoại), để tên không đè lên nến;
  // nút mũi tên ở góc mở lại. Chỉ làm một lần (prefs.legendNarrow), sau đó theo lựa chọn của người xem.
  state.legendNarrow = !!prefs.legendNarrow;
  if (!state.legendNarrow && window.matchMedia && matchMedia('(max-width: 960px)').matches) {
    state.cells.forEach((c) => { c.legendHidden = true; });
    state.legendNarrow = true;
  }
  const cur = () => state.cells[state.active];
  const jvBars = {};
  let sideGrip = null; // vạch kéo giữa biểu đồ và cột phải (js/side-resize.js)
  let jview = null; // tab Ý kiến Jarvis, chỉ có ở tài khoản quản trị

  // Phần chạy của từng ô: DOM, biểu đồ, lượt tải, giá đóng cửa cuối.
  const rt = [];
  const hasCharts = !!window.klinecharts;
  if (!hasCharts) showNotice('Không tải được thư viện biểu đồ. Kiểm tra kết nối Internet rồi tải lại trang.');
  const activeView = () => (rt[state.active] && rt[state.active].view) || null;

  // Danh mục theo dõi sửa được (thêm ở ô trên bảng, × ở từng dòng), lưu localStorage vst.board.v1; giá cổ phiếu cập nhật realtime SSI.
  const ALERT_KEY = 'vst.pricealerts.v1'; // cảnh báo giá, chung với trang Cảnh báo
  const PATTERN_KEY = 'vst.pattern.mark.v1'; // mẫu hình mở từ trang Quét mẫu hình
  const pat = { mark: readPattern(), fresh: false };
  pat.fresh = !!(pat.mark && pat.mark.symbol === urlSymbol && Date.now() - pat.mark.at < 120000);
  const PA = VST.priceAlerts || null;
  const WL = VST.watchlist;
  const wl = { list: WL.clean(loadJson(WL.KEY), cfg.boardSymbols), feed: VST.SsiBoardFeed ? new VST.SsiBoardFeed() : null };
  // Điện thoại (< 768px): danh mục theo dõi nằm dưới biểu đồ → chọn mã xong cuộn biểu đồ lên trong tầm nhìn.
  const pickFromBoard = function (sym) {
    selectSymbol(sym);
    if (window.matchMedia('(max-width: 767px)').matches) {
      const main = document.querySelector('.fa-main');
      if (main && main.getBoundingClientRect().top < 0) {
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        main.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
      }
    }
  };
  const board = new VST.PriceBoard($('board-body'), source, pickFromBoard, {
    onRemove: removeWatch,
    head: $('board-head'),
    sort: (function () { try { return JSON.parse(localStorage.getItem(WL.SORT_KEY)); } catch (e) { return null; } })(),
    onSortChange: function (s) { try { localStorage.setItem(WL.SORT_KEY, JSON.stringify(s)); } catch (e) { /* bỏ qua */ } },
  });
  // Sổ lệnh realtime (nguồn WebSocket trong data.js) và thảo luận theo mã.
  const feed = new VST.SsiRealtimeFeed();
  const book = new VST.OrderBook($('orderbook'));
  const tapeSrc = new VST.TradeHistorySource();
  const chat = new VST.StockChat($('chat'), {
    user: ctx.user,
    profile: ctx.profile,
    onUnread: function (n) {
      $('chat-badge').textContent = n > 99 ? '99+' : n;
      $('chat-badge').hidden = !n;
    },
  });
  // Tin tức liên quan đến mã đang xem (tải khi mở tab Tin tức).
  const news = new VST.StockNews($('news'), new VST.NewsSource());
  // Hội chẩn 6 vai trò cho mã đang xem (nến ngày, tính khi mở khung Phân tích).
  const analysis = new VST.StockAnalysis($('analysis'), source, {
    refreshMs: cfg.refreshMs,
    decimals: (s) => decOf(s),
  });
  // Bông tuyết điểm cơ bản (tab Cơ bản, js/snowflake-view.js): admin dùng bộ FiinPro đã lưu, tài khoản khác bản miễn phí.
  const snow = new VST.SnowflakeView($('fund-snow'), {
    lazy: true,
    admin: !!(ctx.profile && ctx.profile.role === 'admin'),
    priceOf: function (s) {
      const r = rt.find((x) => x && x.lastClose && x.lastClose.symbol === s);
      return r ? r.lastClose.c : null;
    },
  });
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'dashboard');

  buildControls();
  buildCells();
  // Nút "Jarvis" (js/jarvis-layer.js) và tab "Ý kiến Jarvis" ở cột phải (js/jarvis-view.js).
  if (jarvisOn && VST.jarvisView) {
    jview = VST.jarvisView.mount({
      tab: $('tab-jarvis'), pane: $('jarvis-view'), symbol: function () { return cur().symbol; }, open: function (s) { selectSymbol(s); },
      fmt: function (s, v) { const a = assetOf(s); return VST.fmtPrice(v, a && !a.decimals ? VST.assets.decimalsFor(v) : decOf(s)); },
      name: function (s) { return VST.assets ? VST.assets.display(s) : s; }, stock: function (s) { return !assetOf(s) && !derivatives[s] && /^[A-Z0-9]{3}$/.test(s) && !!VST.universe.info[s]; },
      vn: function (s) { return !assetOf(s); },
      last: function (s) { const r = rt.find((x) => x && x.lastClose && x.lastClose.symbol === s); return r ? r.lastClose.c : null; },
      // Nến ngày (đã điều chỉnh cổ tức, chia tách): dùng của ô đang mở; đang xem khung khác thì tải riêng, giữ 10 phút.
      daily: function (s) {
        const d = rt.find((x) => x && x.dailyBars && x.dailyBars.symbol === s); if (d) return d.dailyBars.bars;
        const k = jvBars[s]; if (k && Date.now() - k.at < 600000) return k.bars;
        const e = jvBars[s] = { at: Date.now(), bars: k ? k.bars : null };
        getBars(s, cfg.timeframes.D).then(function (l) { e.bars = l; jview.render(); }, function () { /* thiếu nến thì bài ghi rõ là chưa xét được */ });
        return e.bars;
      },
    });
    jview.setVisible(!state.sideCollapsed && state.sideTab === 'jarvis');
  }
  if (jarvisOn) VST.jarvis.start({
    opinion: jview && function () { state.sideTab = 'jarvis'; state.sideCollapsed = false; savePrefs(); renderSideTab(); $('tab-jarvis').scrollIntoView({ block: 'nearest' }); },
    button: $('jarvis-btn'), symbol: function () { return cur().symbol; }, open: function (s) { selectSymbol(s); }, notice: showNotice, studies: function () { const v = activeView(); return v ? v.getStudies() : null; },
    intraday: function () { return /^(\d+)$/.test(cur().tfKey); }, daily: function () { cur().tfKey = 'D'; cur().range = null; savePrefs(); renderTf(); loadChart(state.active, false); },
  });
  renderActive();
  selectSymbol(cur().symbol);
  if (CP && hasCharts) CP.start({
    cells: function () { return state.cells; }, apply: applyAccount, defaults: VST.chartStudies.fromLegacy(cfg.defaultIndicators),
    desktop: CP.isDesktop({ ua: navigator.userAgent, touch: navigator.maxTouchPoints || 0, fine: !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches), app: !!(VST.http && VST.http.inApp && VST.http.inApp()) }),
    busy: function () { return !!document.querySelector('dialog[open]') || rt.some(function (r) { return r && r.view && r.view.isReplaying(); }); },
    notice: shellToast,
  });
  // Khung ứng dụng (js/shell.js) gọi để đổi mã khi đã mở sẵn dashboard, không tải lại trang.
  VST.dashboard = {
    // tab: mở luôn khung bên phải này ('analysis', 'news'…), ví dụ từ ô tìm nhanh.
    selectSymbol: function (s, tab) {
      s = canonical(String(s || '').toUpperCase());
      if (SIDE_TABS.indexOf(tab) >= 0 && (tab !== state.sideTab || state.sideCollapsed)) {
        state.sideTab = tab;
        state.sideCollapsed = false;
        renderSideTab();
      }
      if (okSymbol(s) && s !== cur().symbol) selectSymbol(s);
      else savePrefs();
    },
    symbol: function () { return cur().symbol; },
    // Thị trường của mã ô đang chọn (khung chọn mã mặc định khi vào Đồ thị kỹ thuật từ Forex & Vàng / Crypto / CK Mỹ).
    marketOf: function () {
      const a = assetOf(cur().symbol);
      return !a ? 'vn' : a.type === 'crypto' ? 'cr' : a.type === 'us' ? 'us' : 'fx';
    },
  };
  bindWatch();
  watchBoardRealtime();
  setInterval(tick, cfg.refreshMs);
  setInterval(renderClock, 1000);
  renderClock();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - state.lastRefresh >= cfg.refreshMs) refreshAll();
  });
  window.addEventListener('online', refreshAll);

  // ---------- Giao diện ----------

  // Phím có mở ô tìm mã không: chữ cái / chữ số, không kèm Ctrl / Alt / ⌘ (giữ phím tắt Alt+…), không đang gõ trong ô nhập,
  // không có hộp thoại, menu công cụ vẽ hay hộp AI Art đang mở.
  function typeToSearch(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return false;
    if (typeof e.key !== 'string' || e.key.length !== 1 || !/^[a-z0-9]$/i.test(e.key)) return false;
    const t = e.target;
    if (t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]'))) return false;
    if (document.querySelector('dialog[open], .tool-menu:not([hidden]), .ca-panel:not([hidden])')) return false;
    return true;
  }

  // Đọc chữ gõ vào ô đổi khung: "5" = 5 phút, "1h" / "1g" = 1 giờ, "1d" / "1n" = ngày, "1w" / "1t" = tuần, "1M" = tháng.
  // Trả về khóa khung trong cfg.timeframes, '' khi chưa đọc được, null khi không có khung đó. Hàm thuần.
  function parseTypedTf(txt, tfs) {
    const m = /^\s*(\d+)\s*([a-zA-Z]?)\s*$/.exec(txt || '');
    if (!m) return '';
    const n = +m[1], u = m[2];
    let k = null;
    if (!u || u === 'p' || u === 'P') k = String(n);
    else if (/^[hHgG]$/.test(u)) k = String(n * 60);
    else if (/^[dDnN]$/.test(u)) k = n === 1 ? 'D' : n + 'D';
    else if (/^[wWtT]$/.test(u)) k = n === 1 ? 'W' : n + 'W';
    else if (u === 'M') k = n === 1 ? 'M' : n + 'M';
    // Khung chưa có sẵn: khung tùy chỉnh gộp từ khung gốc (2h, 45, 3d…), như TradingView.
    return k && (tfs[k] || (VST.chartTools && VST.chartTools.customTf && VST.chartTools.customTf(k, tfs))) ? k : null;
  }

  // Gõ chữ số khi đang xem biểu đồ: hộp nhỏ "Đổi khung thời gian", Enter để áp dụng, Esc để đóng (như TradingView).
  // Gõ thêm chữ cái không phải đơn vị (ví dụ mã coin "1INCH") thì chuyển sang ô tìm mã.
  function bindTypeTf(setTf) {
    let box = null, inp = null, hint = null;
    const close = function () { if (box) box.hidden = true; };
    const update = function () {
      const v = inp.value;
      if (/^\d+[a-zA-Z]{2,}/.test(v.trim())) {
        close();
        const si = $('symbol-input');
        si.value = v.trim().toUpperCase();
        si.focus();
        si.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const k = parseTypedTf(v, cfg.timeframes);
      hint.textContent = k ? (cfg.timeframes[k] || VST.chartTools.customTf(k, cfg.timeframes)).label + (cfg.timeframes[k] && !cfg.timeframes[k].custom ? '' : ' (khung tùy chỉnh)') : k === null ? 'Không có khung này' : 'Ví dụ: 5, 45, 2h, 1d, 3d, 1w, 3M';
      hint.classList.toggle('bad', k === null);
    };
    const open = function (ch) {
      if (!box) {
        box = document.createElement('div');
        box.className = 'tf-type sym-menu';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Đổi khung thời gian');
        box.innerHTML = '<label class="tf-type-l">Đổi khung thời gian<input type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="6"></label><small class="tf-type-h"></small>';
        document.body.appendChild(box);
        inp = box.querySelector('input');
        hint = box.querySelector('.tf-type-h');
        inp.addEventListener('input', update);
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { e.preventDefault(); close(); return; }
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const k = parseTypedTf(inp.value, cfg.timeframes);
          if (!k) { update(); return; }
          close();
          setTf(k);
        });
        inp.addEventListener('blur', function () { setTimeout(close, 0); });
      }
      const cell = document.querySelector('.fa-cell.active') || document.querySelector('.fa-cell');
      const r = cell ? cell.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
      box.hidden = false;
      box.style.left = Math.max(4, Math.round(r.left + r.width / 2 - box.offsetWidth / 2)) + 'px';
      box.style.top = Math.max(4, Math.round(r.top + Math.min(120, r.height / 3))) + 'px';
      inp.value = ch;
      inp.focus();
      update();
    };
    document.addEventListener('keydown', function (e) {
      if (!/^[0-9]$/.test(e.key) || !typeToSearch(e)) return;
      e.preventDefault();
      open(e.key);
    });
  }

  // Bố cục đã lưu (như "Lưu bố cục" của TradingView): cách chia ô, mã, khung, chỉ báo, kiểu biểu đồ, thang, đồng bộ của mọi ô.
  // Lưu localStorage LAYOUTS_KEY: [{ name, at, prefs }] tối đa 20; mở bố cục thì ghi vào prefs rồi tải lại trang, bố cục đang dùng
  // được giữ ở mục "Quay lại bố cục trước". Hình vẽ lưu theo mã nên không nằm trong bố cục.
  const LAYOUTS_KEY = 'vst.chart.layouts.v1', LAYOUT_FIELDS = ['symbol', 'tfKey', 'range', 'studies', 'chartType', 'scale', 'layout', 'active', 'cells', 'syncSym', 'syncTf', 'syncTime'];
  // Toàn màn hình (nút #fs-btn, Shift+F như TradingView): cả thanh công cụ và các ô biểu đồ; Esc của trình duyệt để thoát.
  function toggleFullscreen() {
    const el = document.querySelector('.fa-main');
    if (!el || !el.requestFullscreen) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.requestFullscreen().catch(() => {});
  }
  function bindFullscreen() {
    const btn = $('fs-btn');
    const el = document.querySelector('.fa-main');
    if (!btn) return;
    if (!el || !el.requestFullscreen) { btn.hidden = true; return; }
    btn.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', function () {
      const on = document.fullscreenElement === el;
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? 'Thoát toàn màn hình' : 'Toàn màn hình';
      setTimeout(() => rt.forEach((r) => { if (r && r.view) r.view.resize(); }), 60);
    });
  }

  function bindLayouts() {
    const btn = $('layouts-btn');
    if (!btn) return;
    const read = function () { try { const v = JSON.parse(localStorage.getItem(LAYOUTS_KEY)); return Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string' && x.prefs && typeof x.prefs === 'object') : []; } catch (e) { return []; } };
    const write = function (list) { try { localStorage.setItem(LAYOUTS_KEY, JSON.stringify(list.slice(0, 21))); } catch (e) { /* bỏ qua */ } };
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    const snap = function () {
      savePrefs();
      let p = {};
      try { p = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { p = {}; }
      const o = {};
      LAYOUT_FIELDS.forEach((k) => { if (k in p) o[k] = p[k]; });
      return o;
    };
    const apply = function (prefs) {
      const list = read().filter((x) => x.name !== '');
      list.push({ name: '', at: Date.now(), prefs: snap() }); // bố cục trước, để quay lại
      write(list);
      let cur0 = {};
      try { cur0 = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { cur0 = {}; }
      LAYOUT_FIELDS.forEach((k) => { delete cur0[k]; });
      try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign(cur0, prefs))); } catch (e) { /* bỏ qua */ }
      if (CP) CP.touch(Array.isArray(prefs.cells) && prefs.cells.length ? prefs.cells : [prefs]);
      location.reload();
    };
    const dayText = function (ms) { const d = new Date(ms + 7 * 3600000); return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2); };
    let menu = null;
    const close = function () { if (menu) menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    const render = function () {
      const list = read(), prev = list.find((x) => x.name === ''), named = list.filter((x) => x.name !== '');
      menu.innerHTML = '<div class="sym-menu-h">Bố cục biểu đồ</div>' +
        '<button type="button" role="menuitem" data-lay="save">Lưu bố cục hiện tại…</button>' +
        (named.length ? '<hr class="chart-pmenu-sep">' + named.map((x, i) => '<div class="lay-row"><button type="button" role="menuitem" data-lay="open" data-i="' + i + '">' + esc(x.name) +
          '</button><button type="button" class="lay-del" data-lay="del" data-i="' + i + '" aria-label="Xóa bố cục ' + esc(x.name) + '" title="Xóa">✕</button></div>').join('') : '') +
        (prev ? '<hr class="chart-pmenu-sep"><button type="button" role="menuitem" data-lay="prev">Quay lại bố cục trước</button>' : '') +
        (CP && CP.backup() ? '<hr class="chart-pmenu-sep"><button type="button" role="menuitem" data-lay="mine">Dùng lại chỉ báo cũ của máy này (' + dayText(CP.backup().at) + ')</button>' : '');
      menu._named = named;
    };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!menu) {
        menu = document.createElement('div');
        menu.className = 'sym-menu lay-menu';
        menu.setAttribute('role', 'menu');
        menu.hidden = true;
        document.body.appendChild(menu);
        document.addEventListener('pointerdown', function (ev) { if (menu && !menu.hidden && !menu.contains(ev.target) && ev.target !== btn) close(); }, true);
        document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && menu && !menu.hidden) close(); });
        menu.addEventListener('click', function (ev) {
          const b = ev.target.closest('[data-lay]');
          if (!b) return;
          const act = b.dataset.lay, named = menu._named || [], x = named[+b.dataset.i];
          if (act === 'save') {
            close();
            const name = (window.prompt('Tên bố cục (ví dụ: Ngân hàng 4 ô):', '') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
            if (!name) return;
            const list = read().filter((y) => y.name.toLowerCase() !== name.toLowerCase());
            if (list.filter((y) => y.name !== '').length >= 20) { toast('Tối đa 20 bố cục. Xóa bớt một bố cục cũ trước.'); return; }
            list.unshift({ name: name, at: Date.now(), prefs: snap() });
            write(list);
            toast('Đã lưu bố cục "' + name + '".');
          } else if (act === 'open' && x) { close(); apply(x.prefs); }
          else if (act === 'del' && x) {
            if (!window.confirm('Xóa bố cục "' + x.name + '"?')) return;
            write(read().filter((y) => y.name !== x.name));
            render();
          } else if (act === 'mine') {
            close();
            if (window.confirm('Dùng lại bộ chỉ báo và giao diện cũ của máy này? Các máy khác cùng tài khoản cũng đổi theo. Bộ đang dùng được cất vào chỗ đó, đổi lại được.') && CP.restore()) shellToast('Đã dùng lại chỉ báo cũ của máy này.');
          } else if (act === 'prev') { const pv = read().find((y) => y.name === ''); close(); if (pv) apply(pv.prefs); }
        });
      }
      if (!menu.hidden) { close(); return; }
      render();
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      const r = btn.getBoundingClientRect(), w = menu.offsetWidth;
      menu.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, r.right - w)) + 'px';
      menu.style.top = Math.round(r.bottom + 4) + 'px';
    });
  }

  // Ẩn / hiện thanh công cụ vẽ bên trái (như mũi tên thu gọn thanh vẽ của TradingView), nhớ trên trình duyệt này.
  function bindToolsToggle() {
    const b = $('tools-toggle'), body = document.querySelector('.fa-body');
    if (!b || !body) return;
    const KEY = 'vst.drawtools.hidden';
    const apply = function (off) {
      body.classList.toggle('tools-off', off);
      b.setAttribute('aria-pressed', off ? 'true' : 'false');
      const t = off ? 'Hiện thanh công cụ vẽ' : 'Ẩn thanh công cụ vẽ (rộng chỗ cho biểu đồ)';
      b.title = t; b.setAttribute('aria-label', t);
      rt.forEach((r) => { if (r && r.view) r.view.resize(); });
    };
    let off = false;
    try { off = localStorage.getItem(KEY) === '1'; } catch (e) { off = false; }
    apply(off);
    b.addEventListener('click', function () {
      off = !body.classList.contains('tools-off');
      try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) { /* bỏ qua */ }
      apply(off);
    });
  }

  function buildControls() {
    // Gợi ý cho ô thêm mã của hộp So sánh.
    // Gợi ý cho ô thêm mã của danh mục theo dõi và hộp So sánh: mã mặc định, mọi cổ phiếu (kèm tên công ty khi đã tải),
    // tài sản thế giới, phái sinh.
    const fillSymbolList = function () {
      const names = VST.companyNames ? VST.companyNames.all() : {}, seen = {};
      $('symbol-list').innerHTML = cfg.boardSymbols.concat(VST.universe ? VST.universe.all : []).filter((s) => !seen[s] && (seen[s] = 1))
        .map((s) => '<option value="' + esc(s) + '"' + (names[s] ? ' label="' + esc(names[s]) + '"' : '') + '>').join('') +
        cfg.globalAssets.map((a) => '<option value="' + a.symbol + '" label="' + esc(a.name) + '">').join('') +
        cfg.derivatives.contracts.map((c) => '<option value="' + c.symbol + '" label="' + esc(c.name) + '">').join('');
    };
    fillSymbolList();
    if (VST.companyNames) VST.companyNames.load().then(fillSymbolList).catch(function () {});
    // Ô tìm mã kiểu TradingView: mọi cổ phiếu, chỉ số, phái sinh, Forex, hàng hóa, coin (js/symbol-search.js).
    if (VST.SymbolSearch) {
      const names = () => (VST.companyNames ? VST.companyNames.all() : null);
      const ss = VST.SymbolSearch.attach($('symbol-input'), {
        catalog: () => VST.assets.catalog({ universe: VST.universe, derivatives: cfg.derivatives.contracts, names: names() }),
        popular: () => [].concat(state.recent || [], wl.list || [], cfg.boardSymbols || []), // mã vừa xem, danh mục theo dõi, mã mặc định
        onPick: function (sym) { $('symbol-input').blur(); selectSymbol(canonical(sym)); },
        loadCrypto: () => source.global.cryptoList(),
      });
      // Tên công ty để tìm mã theo tên ("hoa phat" → HPG): tải nền một lần / 7 ngày.
      if (VST.companyNames && ss) VST.companyNames.load().then(() => { ss.refresh(); renderActive(); rt.forEach((r, i) => renderCellHead(i)); }).catch(() => {});
    }
    $('symbol-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = canonical($('symbol-input').value.trim());
      if (!v) return;
      $('symbol-input').blur();
      selectSymbol(v);
    });
    // Gõ chữ ở bất cứ đâu trên trang (không phải đang gõ trong ô khác) → tự mở ô tìm mã và điền luôn, như TradingView.
    // Gõ chữ số thì mở ô đổi khung thời gian (bindTypeTf), cũng như TradingView.
    document.addEventListener('keydown', function (e) {
      if (e.shiftKey && e.code === 'KeyF' && typeToSearch(e)) { e.preventDefault(); toggleFullscreen(); return; } // Shift+F: toàn màn hình như TradingView
      if (!typeToSearch(e) || /^[0-9]$/.test(e.key)) return;
      const input = $('symbol-input');
      e.preventDefault();
      input.value = e.key.toUpperCase();
      input.focus();
      try { input.setSelectionRange(1, 1); } catch (err) { /* bỏ qua */ }
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Phím tắt kiểu TradingView cho ô đang chọn: Alt+R về khung nhìn mặc định, Alt+I chỉ báo, Alt+A báo giá,
    // Alt+S chụp ảnh, Alt+P phát lại nến (Alt+T/H/J/V/C/F là công cụ vẽ trong chart.js). Dùng e.code để chạy cả trên Mac (Option đổi ký tự).
    const ALT_KEYS = { KeyR: '#scale-group [data-act="reset"]', KeyI: '#ind-btn', KeyA: '#alert-btn', KeyS: '#shot-btn', KeyP: '#replay-btn', KeyL: '#scale-group [data-scale="logarithm"]' };
    document.addEventListener('keydown', function (e) {
      // Ctrl+Alt+S: sao chép ảnh biểu đồ (như TradingView).
      if (e.altKey && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyS' && !document.querySelector('dialog[open]') && activeView()) {
        const t = e.target;
        if (t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]'))) return;
        e.preventDefault();
        copyShot(activeView());
        return;
      }
      // Space / Shift+Space: mã kế tiếp / trước trong danh mục theo dõi (như TradingView), khi không gõ chữ và không mở hộp nào.
      if (e.code === 'Space' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing && !e.defaultPrevented) {
        const t = e.target;
        if ((t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, button, a, tr, [contenteditable], [role="menu"], [role="row"], [role="option"]'))) || document.querySelector('dialog[open]')) return;
        const list = (picksState.list && picksState.list.length ? picksState.list : wl.list).filter((x) => okSymbol(x));
        if (!list.length) return;
        e.preventDefault();
        const i = list.indexOf(cur().symbol), n = list.length;
        selectSymbol(canonical(list[i < 0 ? 0 : (i + (e.shiftKey ? n - 1 : 1)) % n]));
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.defaultPrevented) return;
      if (e.code === 'KeyW') { // Alt+W: thêm mã đang xem vào danh mục theo dõi (như TradingView)
        const t = e.target;
        if ((t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]'))) || document.querySelector('dialog[open]')) return;
        e.preventDefault();
        watchCurrent();
        return;
      }
      const sel = ALT_KEYS[e.code];
      if (!sel) return;
      const t = e.target;
      if (t && t.closest && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]'))) return;
      if (document.querySelector('dialog[open]')) return;
      const b = document.querySelector(sel);
      if (!b || b.disabled || !b.offsetParent) return;
      e.preventDefault();
      b.click();
    });
    $('symbol-input').addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      this.value = '';
      this.blur();
    });

    bindRecent();
    bindToolbarMore();

    const tfGroup = $('tf-group');
    const tfPinned = TF_PINNED.filter((k) => cfg.timeframes[k]);
    const tfOther = Object.keys(cfg.timeframes).filter((k) => tfPinned.indexOf(k) < 0);
    tfGroup.innerHTML = tfPinned.map((k) =>
      '<button type="button" data-tf="' + k + '" title="' + cfg.timeframes[k].label + '">' + (cfg.timeframes[k].short || cfg.timeframes[k].label) + '</button>').join('');
    $('tf-more').innerHTML = '<option value="" hidden>Khác</option>' +
      tfOther.map((k) => '<option value="' + k + '">' + esc(cfg.timeframes[k].label) + '</option>').join('');
    const setTf = function (k) {
      const c = cur();
      if (!k || !ensureTf(k) || k === c.tfKey) return;
      c.tfKey = k;
      c.range = null;
      savePrefs();
      renderTf();
      loadChart(state.active, false);
      if (state.syncTf && state.layout > 1) syncTfCells(k);
    };
    tfGroup.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-tf]');
      if (btn) setTf(btn.dataset.tf);
    });
    $('tf-more').addEventListener('change', function () { setTf(this.value); });
    bindTypeTf(setTf);
    bindLayouts();
    bindFullscreen();
    bindToolsToggle();
    // Kéo ranh giới giữa biểu đồ và cột phải (js/side-resize.js), nhớ trên trình duyệt này.
    sideGrip = VST.sideResize.bind(document.querySelector('.fa-layout'), document.querySelector('.fa-side'),
      () => rt.forEach((r) => { if (r && r.view) r.view.resize(); }));

    $('range-group').innerHTML = RANGES.map((r) =>
      '<button type="button" data-range="' + r.key + '">' + r.label + '</button>').join('');
    $('range-group').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-range]');
      if (!b) return;
      const r = RANGES.find((x) => x.key === b.dataset.range);
      const c = cur();
      c.range = r.key;
      savePrefs();
      if (r.tf !== c.tfKey) {
        c.tfKey = r.tf;
        renderTf();
        loadChart(state.active, false);
      } else {
        renderTf();
        if (activeView()) activeView().setVisibleDays(rangeDays(r));
      }
    });

    // Chỉ báo, tự vẽ, kiểu biểu đồ, thang giá, chụp ảnh: áp vào ô đang chọn (xem js/chart.js).
    $('ind-btn').addEventListener('click', function () { if (activeView()) activeView().openStudyPicker(); });
    $('auto-btn').addEventListener('click', function () { if (activeView()) activeView().openAutoPanel($('auto-btn')); });
    const typeSel = $('chart-type');
    typeSel.innerHTML = CHART_TYPES.map((t) => '<option value="' + t[0] + '">' + t[1] + '</option>').join('');
    typeSel.addEventListener('change', function () {
      cur().chartType = typeSel.value;
      savePrefs();
      if (activeView()) activeView().setChartType(typeSel.value);
    });
    $('scale-group').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      const v = activeView();
      if (!b || !v) return;
      if (b.dataset.act === 'reset') { v.resetView(); return; }
      // Bấm lại thang đang bật thì về thang thường.
      const c = cur();
      c.scale = c.scale === b.dataset.scale ? 'normal' : b.dataset.scale;
      savePrefs();
      v.setScale(c.scale);
      renderScale();
    });
    $('shot-btn').addEventListener('click', function () { if (activeView()) activeView().screenshot(); });
    bindCompare();
    bindAlerts();
    const rplBtn = $('replay-btn');
    if (rplBtn) rplBtn.addEventListener('click', function () {
      const v = activeView();
      if (!v) return;
      if (v.isReplaying()) v.stopReplay(); else v.startReplay();
      renderReplayBtn();
    });
    const setBtn = $('settings-btn');
    if (setBtn) setBtn.addEventListener('click', function () { if (activeView()) activeView().openSettings(); });

    // Chia ô biểu đồ: 1, 2, 3, 4 ô.
    const layoutSel = $('layout-sel');
    layoutSel.value = String(state.layout);
    layoutSel.addEventListener('change', function () { if (layoutSel.value === 'mtf') mtfLayout(); else setLayout(+layoutSel.value); });
    if ($('sync-time-btn')) {
      $('sync-time-btn').addEventListener('click', function () {
        state.syncTime = !state.syncTime;
        const v = activeView();
        if (state.syncTime && v && v.chart) {
          const list = v.chart.getDataList(), vr = v.chart.getVisibleRange();
          if (list.length && vr) {
            const p = { ts: list[Math.min(list.length - 1, Math.max(0, Math.floor(vr.realTo) - 2))].timestamp, live: vr.realTo >= list.length + 1 };
            rt.forEach(function (r, j) { if (j !== state.active && r && r.view && j < state.layout) r.view.showTimeAt(p); });
          }
        }
        renderSyncSym();
        savePrefs();
      });
    }
    if ($('sync-tf-btn')) {
      $('sync-tf-btn').addEventListener('click', function () {
        state.syncTf = !state.syncTf;
        if (state.syncTf) syncTfCells(cur().tfKey);
        renderSyncSym();
        savePrefs();
      });
    }
    if ($('sync-sym-btn')) {
      $('sync-sym-btn').addEventListener('click', function () {
        state.syncSym = !state.syncSym;
        if (state.syncSym) syncCells(cur().symbol);
        renderSyncSym();
        savePrefs();
      });
    }

    $('notice-close').addEventListener('click', hideNotice);

    // Chạm tab đang mở lần nữa → thu gọn cột phải (biểu đồ rộng ra); chạm lại (hoặc chạm tab khác) → mở.
    $('side-tabs').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      if (b.dataset.tab === state.sideTab) state.sideCollapsed = !state.sideCollapsed;
      else { state.sideTab = b.dataset.tab; state.sideCollapsed = false; }
      savePrefs();
      renderSideTab();
    });
    renderSideTab();
  }

  function renderScale() {
    document.querySelectorAll('#scale-group button[data-scale]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.scale === cur().scale);
      b.classList.toggle('active', b.dataset.scale === cur().scale);
    });
  }

  function renderSideTab() {
    const open = !state.sideCollapsed;
    $('side-tabs').querySelectorAll('button[data-tab]').forEach(function (b) {
      const on = b.dataset.tab === state.sideTab;
      b.classList.toggle('active', on && open);
      b.setAttribute('aria-selected', on && open);
      b.title = (b.dataset.title || (b.dataset.title = b.title)) + (on && open ? ' (chạm lần nữa để thu gọn cột)' : '');
    });
    document.querySelector('.fa-layout').classList.toggle('side-collapsed', !open);
    if (sideGrip) sideGrip.narrow();
    $('side-body').hidden = !open;
    $('pane-watch').hidden = state.sideTab !== 'watch';
    $('pane-analysis').hidden = state.sideTab !== 'analysis';
    $('pane-fund').hidden = state.sideTab !== 'fund';
    $('pane-chat').hidden = state.sideTab !== 'chat';
    $('pane-news').hidden = state.sideTab !== 'news';
    $('pane-jarvis').hidden = state.sideTab !== 'jarvis';
    if (jview) jview.setVisible(open && state.sideTab === 'jarvis');
    chat.setVisible(open && state.sideTab === 'chat');
    news.setVisible(open && state.sideTab === 'news');
    analysis.setVisible(open && state.sideTab === 'analysis');
    snow.setVisible(open && state.sideTab === 'fund');
  }

  function renderTf() {
    const c = cur();
    const mark = (sel, on) => document.querySelectorAll(sel).forEach(function (b) {
      b.classList.toggle('active', on(b));
      b.setAttribute('aria-pressed', on(b));
    });
    mark('#tf-group button', (b) => b.dataset.tf === c.tfKey);
    const more = $('tf-more');
    const inMore = Array.prototype.some.call(more.options, (o) => o.value && o.value === c.tfKey);
    more.value = inMore ? c.tfKey : '';
    more.parentNode.classList.toggle('active', inMore);
    mark('#range-group button', (b) => b.dataset.range === c.range);
    renderCellHead(state.active);
    renderRecent();
  }

  // Ô "Mã đang mở" cạnh ô tìm mã: bảng thả xuống các mã đã xem (bấm để chuyển, × để đóng).
  function renderRecent() {
    const c = cur();
    const tf = cfg.timeframes[c.tfKey];
    const cnt = $('recent-btn').querySelector('.cmp-count');
    cnt.textContent = state.recent.length;
    cnt.hidden = !state.recent.length;
    $('recent-tabs').innerHTML = state.recent.length ? '<ul class="fa-recent-list">' + state.recent.map((s) => {
      const on = s === c.symbol;
      return '<li class="fa-tab' + (on ? ' active' : '') + '">' +
        '<button type="button" data-symbol="' + s + '" aria-pressed="' + on + '">' + s +
          (on ? ' <small>(' + esc(tf.label) + ')</small>' : '') + '</button>' +
        '<button type="button" class="fa-tab-x" data-close="' + s + '" aria-label="Đóng tab ' + s + '" title="Đóng ' + s + '">×</button></li>';
    }).join('') + '</ul>' : '<p class="cmp-note">Chưa có mã nào. Gõ mã vào ô tìm kiếm để mở.</p>';
  }

  // Điện thoại / máy tính bảng (< 900px): thanh công cụ gọn 2 hàng, nút "Thêm" (#tb-more) hiện / ẩn các nút phụ (.tb-extra).
  function bindToolbarMore() {
    const btn = $('tb-more');
    if (!btn) return;
    const bar = btn.closest('.fa-toolbar');
    btn.addEventListener('click', function () {
      const open = !bar.classList.contains('tb-open');
      bar.classList.toggle('tb-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function bindRecent() {
    const btn = $('recent-btn'), panel = $('recent-tabs');
    const close = function () { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) renderRecent();
    });
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      const x = e.target.closest('button[data-close]');
      if (x) {
        state.recent = state.recent.filter((s) => s !== x.dataset.close);
        savePrefs();
        renderRecent();
        return;
      }
      const b = e.target.closest('button[data-symbol]');
      if (!b) return;
      close();
      if (b.dataset.symbol !== cur().symbol) selectSymbol(b.dataset.symbol);
    });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { close(); btn.focus(); } });
  }

  // ---------- Các ô biểu đồ ----------

  function newCell() {
    const used = state.cells.map((c) => c.symbol);
    const sym = CELL_SYMBOLS.find((s) => used.indexOf(s) < 0) || cfg.defaultSymbol;
    // Ô thứ n đã có chỉ báo theo tài khoản (đặt ở máy khác) thì dùng luôn.
    return cleanCell(Object.assign({ symbol: sym, tfKey: cfg.defaultTimeframe }, CP ? CP.cell(state.cells.length) : null));
  }

  // Báo ngắn trong khung ứng dụng; mở ngoài khung thì dùng dải thông báo của trang.
  function shellToast(m) {
    let sh = null;
    try { sh = window.top.VST && window.top.VST.shell; } catch (e) { sh = null; }
    if (sh && sh.toast) sh.toast(m); else showNotice(m);
  }

  // Bản theo tài khoản vừa đổi ở máy khác (js/chart-prefs.js gọi): parts = { c0…c3: { studies, chartType, scale, look }, tpl, look }.
  // Mã, khung thời gian, cách chia ô của máy này giữ nguyên. Không thành bước hoàn tác, để Ctrl+Z không gọi lại bản cũ rồi đẩy lên.
  function applyAccount(parts) {
    const lk = VST.chartLook;
    state.cells.forEach(function (c, i) {
      const p = parts['c' + i], v = rt[i] && rt[i].view;
      if (p) {
        const n = cleanCell(Object.assign({}, c, p));
        const sameLook = JSON.stringify(n.look) === JSON.stringify(c.look);
        c.studies = n.studies; c.chartType = n.chartType; c.scale = n.scale; c.look = n.look;
        if (v) {
          v.replaceStudies(c.studies);
          if (v.chartType !== c.chartType) v.setChartType(c.chartType);
          v.setScale(c.scale);
          if (jarvisOn && i === state.active) VST.jarvis.symbolChanged(); // máy chủ của Jarvis cần biết chỉ báo nào đang bật
        }
        if (v && lk && !sameLook) v.previewLook(c.look || lk.loadDefault() || lk.DEFAULTS);
      }
      if (v && lk && !p && 'look' in parts && !c.look) v.previewLook(lk.loadDefault() || lk.DEFAULTS);
    });
    renderActive();
    savePrefs();
  }

  // Tạo / gỡ ô theo bố cục hiện tại. Ô ngoài bố cục bị gỡ biểu đồ nhưng giữ cấu hình (mở lại vẫn như cũ).
  function buildCells() {
    const grid = $('chart-grid');
    grid.dataset.layout = state.layout;
    $('draw-tools').classList.toggle('multi', state.layout > 1);
    for (let i = 0; i < MAX_CELLS; i++) {
      if (i < state.layout && !rt[i]) rt[i] = createCell(i);
      else if (i >= state.layout && rt[i]) {
        if (rt[i].view) rt[i].view.destroy();
        rt[i].el.remove();
        rt[i].tools.remove();
        rt[i] = null;
      }
    }
  }

  function createCell(i) {
    const c = state.cells[i];
    const el = document.createElement('section');
    el.className = 'fa-chart fa-cell';
    el.dataset.i = i;
    el.setAttribute('aria-label', 'Ô biểu đồ ' + (i + 1));
    el.innerHTML =
      '<div class="fa-head"><h2><span class="fa-c-sym">—</span><span class="fa-name"></span> · <span class="fa-c-tf"></span></h2>' +
      '<div class="legend fa-legend"></div></div>' +
      '<div class="chart-wrap fa-chart-wrap"><div class="chart-main fa-chart-main"></div><div class="loading" hidden>Đang tải dữ liệu…</div></div>';
    $('chart-grid').appendChild(el);
    const tools = document.createElement('div');
    tools.className = 'fa-tset';
    tools.hidden = i !== state.active;
    $('draw-tools').appendChild(tools);
    const cell = { el: el, tools: tools, view: null, loadToken: 0, cmpToken: 0, lastClose: null };
    // Chạm vào ô (kể cả lúc kéo / vẽ) → chọn ô đó.
    el.addEventListener('pointerdown', function () { setActive(+el.dataset.i); }, true);
    el.addEventListener('focusin', function () { setActive(+el.dataset.i); });
    if (hasCharts) {
      const view = new VST.ChartView({ main: el.querySelector('.fa-chart-main'), legend: el.querySelector('.fa-legend'), tools: tools, autoBtn: null }, {
        valueMarks: true,
        isActive: () => state.active === +el.dataset.i,
        onStudiesChange: function (list) { const cc = state.cells[+el.dataset.i]; cc.studies = VST.jarvis ? VST.jarvis.studies(cc.symbol, list) : list; savePrefs(); }, // chỉ báo Jarvis bật (uid jv_…) không lưu vào ô
        // Nút thu gọn tên chỉ báo (góc trên trái ô): nhớ theo từng ô.
        legendHidden: !!c.legendHidden,
        onLegendChange: function (hidden) { state.cells[+el.dataset.i].legendHidden = hidden; savePrefs(); },
        // Nhấn đúp vùng nến → hộp Cài đặt; Ok thì lưu theo ô.
        look: c.look,
        onLookChange: function (look) { state.cells[+el.dataset.i].look = look; savePrefs(); },
        // Phát lại nến: nút trên thanh công cụ sáng khi ô đang chọn đang phát lại.
        onReplayChange: function () { renderReplayBtn(); },
        // Chuột phải vào vùng nến: menu đặt nhanh cảnh báo giá tại mức dưới con trỏ.
        onPriceMenu: function (p) { setActive(+el.dataset.i); priceMenu(p); },
        // Nút Cảnh báo trên thanh chỉnh của đường ngang / mốc giá đang chọn.
        onLineAlert: function (p) { setActive(+el.dataset.i); lineAlert(p.price, p.line); },
        onAlertMove: function (p) { moveAlert(p); },
        // Chỉ báo RS / Tương quan: tải nến của chỉ số để so; 'auto' = VN-Index (cổ phiếu VN), SPY (Mỹ), Bitcoin (coin), Forex không có.
        // since (giây): đồ thị đã kéo về quá khứ xa hơn thì nến để so cũng tải tới đó.
        getBars: function (sym, tf, since) { return getBars(sym, tf, since); },
        // Kéo / thu nhỏ tới nến đầu: tải tiếp nến cũ hơn → { bars: cả chuỗi, more, capped }. Mã so sánh của ô tải theo.
        getOlder: cfg.chartOlder ? function (sym, tf, before) { return getOlder(sym, tf, before); } : null,
        onOlder: function () { loadCompare(+el.dataset.i); },
        benchOf: function (sym) { const a = alertStore(sym), m = a && a.mkt; return VST.universe && VST.universe.info && VST.universe.info[sym] ? 'VNINDEX' : m === 'us' ? 'SPY' : m === 'cr' ? 'BTCUSD' : null; },
        // Chuột phải vào trục giá → menu thang log / %: lưu theo ô và cập nhật nút ở thanh dưới.
        // Chia nhiều ô: con trỏ ở một ô thì các ô khác hiện đường dọc cùng thời điểm (như TradingView).
        onCrosshair: function (ts) {
          const me = +el.dataset.i;
          rt.forEach(function (r, j) { if (j !== me && r && r.view && j < state.layout) r.view.showCrosshairAt(ts); });
        },
        // "Cùng thời gian": cuộn / phóng ô đang chọn thì các ô khác cuộn tới cùng thời điểm ở mép phải (như đồng bộ thời gian của TradingView).
        onTimeRange: function (p) {
          const me = +el.dataset.i;
          if (!state.syncTime || state.layout < 2 || me !== state.active) return;
          rt.forEach(function (r, j) { if (j !== me && r && r.view && j < state.layout) r.view.showTimeAt(p); });
        },
        onScaleChange: function (scale) { const cc = state.cells[+el.dataset.i]; cc.scale = scale; savePrefs(); renderScale(); },
      });
      if (c.studies) view.setStudies(c.studies);
      else { view.setIndicators(Object.assign({}, cfg.defaultIndicators, i === 0 ? prefs.indicators : null)); c.studies = view.getStudies(); }
      view.setChartType(c.chartType);
      view.setScale(c.scale);
      view.setPrecision(decOf(c.symbol));
      cell.view = view;
    }
    rt[i] = cell;
    renderCellHead(i);
    if (state.lastRefresh) loadChart(i, false); // ô mới khi đổi bố cục; lần đầu refreshAll tải hết
    return cell;
  }

  function renderCellHead(i) {
    const r = rt[i], c = state.cells[i];
    if (!r) return;
    const asset = assetOf(c.symbol), deriv = derivatives[c.symbol] || null;
    r.el.querySelector('.fa-c-sym').textContent = shown(c.symbol);
    // Như dòng tiêu đề của TradingView: kèm tên công ty (cổ phiếu VN, khi danh sách tên đã tải).
    const cn = (VST.companyNames && VST.companyNames.get(c.symbol)) || '';
    r.el.querySelector('.fa-name').textContent = asset ? asset.name : deriv ? deriv.name : cn.replace(/^(Công ty Cổ phần|CTCP)\s+/i, '');
    r.el.querySelector('.fa-c-tf').textContent = cfg.timeframes[c.tfKey].label;
  }

  function setLayout(n) {
    if ([1, 2, 3, 4].indexOf(n) < 0 || n === state.layout) return;
    state.layout = n;
    while (state.cells.length < n) state.cells.push(newCell());
    if (state.active >= n) state.active = 0;
    buildCells();
    renderActive();
    syncSide(cur().symbol);
    savePrefs();
  }

  // "1 mã · 4 khung" (như mẫu bố cục nhiều khung của TradingView): 4 ô cùng mã đang xem ở khung 15 phút, 1 giờ, ngày, tuần, bật "Cùng mã";
  // mỗi ô giữ chỉ báo của ô đang chọn. Chọn lại 1–4 ô như thường để thôi.
  function mtfLayout() {
    const c = cur(), tfs = ['15', '60', 'D', 'W'].filter((k) => cfg.timeframes[k]);
    while (state.cells.length < 4) state.cells.push(newCell());
    for (let i = 0; i < 4; i++) {
      const x = state.cells[i];
      x.symbol = c.symbol;
      x.tfKey = tfs[i] || x.tfKey;
      if (i !== state.active) { x.studies = c.studies ? JSON.parse(JSON.stringify(c.studies)) : x.studies; x.compare = []; }
    }
    state.syncSym = true;
    const built = state.layout === 4;
    setLayout(4);
    for (let i = 0; i < 4; i++) {
      state.cells[i].range = null;
      const r = rt[i];
      if (built && r && r.view) { if (state.cells[i].studies) r.view.setStudies(state.cells[i].studies); loadChart(i, false); }
      renderCellHead(i);
    }
    if (!built && rt[state.active] && rt[state.active].view) loadChart(state.active, false); // ô đang chọn được giữ khi đổi bố cục
    $('layout-sel').value = '4';
    renderTf();
    renderSyncSym();
    savePrefs();
  }

  function setActive(i) {
    if (i === state.active || !rt[i]) return;
    state.active = i;
    renderActive();
    syncSide(cur().symbol);
    savePrefs();
  }

  function renderReplayBtn() {
    const b = $('replay-btn'), v = activeView();
    if (!b) return;
    const on = !!(v && v.isReplaying && v.isReplaying());
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // Thanh công cụ, công cụ vẽ, nút AI Art, tab mã gần đây theo ô đang chọn.
  function renderActive() {
    const c = cur();
    rt.forEach(function (r, i) {
      if (!r) return;
      const on = i === state.active;
      r.el.classList.toggle('active', on);
      r.tools.hidden = !on;
      if (r.view) {
        r.view.els.autoBtn = on ? $('auto-btn') : null;
        if (on) r.view._renderAutoBtn();
      }
    });
    $('symbol-input').value = '';
    $('symbol-input').placeholder = shown(c.symbol);
    const cn = VST.companyNames ? VST.companyNames.get(c.symbol) : null;
    $('symbol-input').title = cn ? shown(c.symbol) + ' · ' + cn : ''; // tên công ty khi rê chuột vào ô mã
    $('chart-type').value = c.chartType;
    $('layout-sel').value = String(state.layout);
    renderSyncSym();
    renderTitle();
    renderScale();
    renderTf();
    renderReplayBtn();
    renderAlertPanel();
    renderCompare();
  }

  // Đổi mã của ô đang chọn.
  function selectSymbol(symbol) {
    const c = cur();
    c.symbol = symbol;
    if (state.syncSym && state.layout > 1) syncCells(symbol);
    if (pat.mark && pat.fresh && pat.mark.symbol === symbol) { c.tfKey = pat.mark.tf === 'W' ? 'W' : 'D'; c.range = null; } // mẫu hình nhận diện trên nến ngày hoặc tuần
    state.recent = [symbol].concat(state.recent.filter((s) => s !== symbol)).slice(0, MAX_RECENT);
    if (activeView()) activeView().setPrecision(decOf(symbol));
    renderActive();
    syncSide(symbol);
    savePrefs();
    if (state.lastRefresh === 0) refreshAll();
    else loadChart(state.active, false);
    if (window.innerWidth < 768) {
      if (state.layout > 1 && rt[state.active]) rt[state.active].el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  // "Cùng mã": đặt mã cho các ô khác (ô đang chọn do nơi gọi nạp).
  function syncCells(symbol) {
    for (let j = 0; j < state.layout; j++) {
      if (j === state.active || !state.cells[j] || state.cells[j].symbol === symbol) continue;
      state.cells[j].symbol = symbol;
      if (rt[j] && rt[j].view) { rt[j].view.setPrecision(decOf(symbol)); loadChart(j, false); }
      renderCellHead(j);
    }
  }

  // "Cùng khung" (như đồng bộ khung thời gian giữa các ô của TradingView): đổi khung ở ô đang chọn thì mọi ô đổi theo.
  function syncTfCells(k) {
    for (let j = 0; j < state.layout; j++) {
      const c = state.cells[j];
      if (j === state.active || !c || c.tfKey === k) continue;
      c.tfKey = k;
      c.range = null;
      if (rt[j] && rt[j].view) loadChart(j, false);
      renderCellHead(j);
    }
    savePrefs();
  }

  function renderSyncSym() {
    [['sync-sym-btn', state.syncSym], ['sync-tf-btn', state.syncTf], ['sync-time-btn', state.syncTime]].forEach(function (x) {
      const b = $(x[0]);
      if (!b) return;
      b.hidden = state.layout < 2;
      b.setAttribute('aria-pressed', x[1] ? 'true' : 'false');
      b.classList.toggle('active', !!x[1]);
    });
  }

  // Cột phải (sổ lệnh, danh mục, phân tích, cơ bản, thảo luận, tin tức) theo mã của ô đang chọn.
  function syncSide(symbol) {
    if (state.sideSymbol === symbol) return;
    if (spreadOf(symbol)) return; // biểu đồ hai mã: khung bên giữ mã trước (không có sổ lệnh, tin tức cho cặp mã)
    state.sideSymbol = symbol;
    const asset = assetOf(symbol);
    const deriv = derivatives[symbol] || null;
    board.setActive(symbol);
    book.reset(symbol, decOf(symbol));
    if (asset || deriv) {
      // Sổ lệnh realtime chỉ có cho cổ phiếu VN (bảng giá SSI).
      feed.pause();
      book.setUnavailable((deriv ? 'Chưa có sổ lệnh phái sinh' : 'Không có sổ lệnh') + ' · giá theo nến gần nhất');
    } else {
      feed.watch(symbol, (q) => { book.push(q); fxLive(q); }, (st) => book.setStatus(st));
      loadTape(symbol);
    }
    // Ô đang chọn đã có nến ngày → giá tham khảo cho sổ lệnh ngay.
    const r = rt[state.active];
    if (r && r.dailyBars && r.dailyBars.symbol === symbol) book.setFallback(symbol, r.dailyBars.bars);
    chat.setSymbol(symbol);
    news.setSymbol(symbol, asset ? asset.news : deriv ? ['phái sinh', 'VN30F', 'hợp đồng tương lai'] : null,
      asset ? asset.label : symbol);
    analysis.setSymbol(symbol);
    snow.setSymbol(symbol);
  }

  // ---------- Dữ liệu ----------

  // Lịch sử khớp lệnh từ đầu phiên cho sổ lệnh: lịch sử khớp từng lệnh (TradeHistorySource) nếu trình duyệt lấy được,
  // không thì gộp theo phút từ nến 1 phút của phiên gần nhất (VST.overview.barTrades, phía mua/bán ước tính).
  async function loadTape(symbol) {
    if ((cfg.priceboard.allIndices || cfg.priceboard.indices).some((ix) => ix.symbol === symbol)) return;
    const ov = VST.overview;
    const icfg = cfg.overview.intraday;
    const now = Math.floor(Date.now() / 1000);
    let bars = [];
    try { bars = await source.getHistoryRange(symbol, now - icfg.days * 86400, now, icfg.resolution); } catch (e) { return; }
    if (state.sideSymbol !== symbol || !bars.length) return;
    const last = bars[bars.length - 1];
    const day = ov.dateKey(last.time);
    const sess = ov.sessionBars(bars, last.time);
    if (!sess.length) return;
    const prev = bars.filter((b) => ov.dateKey(b.time) < day).pop();
    try {
      const ticks = (await tapeSrc.getDay(symbol, last.time)).filter((t) => ov.dateKey(t.time) === day);
      if (state.sideSymbol !== symbol) return;
      if (ticks.length) {
        // Nguồn chưa phủ tới đầu phiên → phần trước lệnh đầu tiên gộp theo phút từ nến 1 phút.
        const filled = ov.fillTicks(ticks, sess, prev ? prev.close : null);
        book.setHistory(symbol, { kind: 'ticks', day: day, trades: filled.trades, from: filled.from,
          until: ov.dateKey(now) === day ? now : Infinity });
        return;
      }
    } catch (e) { /* lùi về nến phút */ }
    if (state.sideSymbol !== symbol) return;
    book.setHistory(symbol, { kind: 'bars', day: day, trades: ov.barTrades(sess, prev ? prev.close : null),
      until: sess[sess.length - 1].time + 60 });
  }

  // Tải nến cho ô i. keepView = true khi tự làm mới, để không mất vị trí người dùng đang xem.
  async function loadChart(i, keepView) {
    const r = rt[i];
    if (!r || !r.view) return;
    const c = state.cells[i];
    const token = ++r.loadToken;
    const symbol = c.symbol;
    const tf = cfg.timeframes[c.tfKey];
    const loading = r.el.querySelector('.loading');
    if (!keepView) loading.hidden = false;
    try {
      const bars = await getBars(symbol, tf);
      if (token !== r.loadToken || rt[i] !== r) return; // đã có yêu cầu mới hơn / ô đã gỡ
      // Coin chưa biết số lẻ (giá từ vài chục nghìn USD tới phần triệu USD) → theo giá đóng cửa cuối.
      const wa = assetOf(symbol);
      if (wa && !wa.decimals && bars.length) r.view.setPrecision(VST.assets.decimalsFor(bars[bars.length - 1].close));
      syncAlertLines(); // đường cảnh báo giá theo mã mới (vẽ cùng dữ liệu)
      if (r.view.setPatternMark) r.view.setPatternMark(pat.mark);
      r.view.setData(symbol, bars, tf, keepView);
      if (VST.jarvis && !keepView) VST.jarvis.symbolChanged();
      if (i === state.active) framePattern(r.view, symbol, c.tfKey);
      loadCompare(i);
      if (bars.length) {
        r.lastClose = { symbol: symbol, c: bars[bars.length - 1].close };
        r.titleQuote = Object.assign({ symbol: symbol }, VST.chartTools.dayChange(bars, tf));
        if (i === state.active) renderTitle();
        if (i === state.active) snow.rerender(); // bản FiinPro: P/E, P/B theo giá mới
        if (i === state.active && jview) jview.render(); // giá nay, bài đã cũ chưa
      }
      const rg = RANGES.find((x) => x.key === c.range);
      if (!keepView && rg && rg.tf === c.tfKey) r.view.setVisibleDays(rangeDays(rg));
      // Nến ngày cho sổ lệnh hiện giá tham khảo khi chưa có dữ liệu realtime.
      if (tf.resolution === 'D' && !tf.aggregate && !(tf.mult > 1)) {
        r.dailyBars = { symbol: symbol, bars: bars };
        if (symbol === state.sideSymbol) book.setFallback(symbol, bars);
      }
      return true;
    } catch (err) {
      if (token !== r.loadToken) return;
      showNotice((state.layout > 1 ? symbol + ': ' : '') + messageOf(err));
      return false;
    } finally {
      if (token === r.loadToken) loading.hidden = true;
    }
  }

  // Nến của một mã, hoặc của cặp mã "A/B" (tải cả hai rồi ghép theo cùng thời điểm, js/chart.js combineSpread).
  // since (giây, tùy chọn): tải lùi tới mốc đó (hoặc tới khi nguồn hết số).
  async function getBars(symbol, tf, since) {
    const sp = spreadOf(symbol);
    const load = (s) => (since ? hist.since(s, tf, since) : hist.get(s, tf));
    if (!sp) return groupTf(await load(symbol), tf);
    const got = await Promise.all([load(sp.a), load(sp.b)]);
    const bars = VST.chartTools.combineSpread(got[0], got[1], sp.op);
    if (!bars.length) throw new Error('Hai mã ' + sp.a + ' và ' + sp.b + ' không có nến trùng thời điểm ở khung này.');
    return groupTf(bars, tf);
  }

  // Khung tùy chỉnh: gộp nến khung gốc.
  function groupTf(bars, tf) { return tf.mult > 1 ? VST.chartTools.groupBars(bars, tf) : bars; }

  // Tải thêm một đoạn nến cũ hơn mốc before (giây). Cặp mã: tải cả hai vế, hết khi một vế hết số.
  async function getOlder(symbol, tf, before) {
    const sp = spreadOf(symbol);
    if (!sp) {
      const r = await hist.older(symbol, tf, before);
      return { bars: groupTf(r.bars, tf), more: r.more, capped: r.capped };
    }
    const a = await hist.older(sp.a, tf, before);
    const from = a.bars[0].time;
    const b = { bars: await hist.since(sp.b, tf, from) };
    const bars = VST.chartTools.combineSpread(a.bars, b.bars, sp.op);
    return { bars: groupTf(bars, tf), more: a.more && b.bars[0].time <= from, capped: a.capped };
  }

  // Nến của các mã so sánh (cùng khung với ô), giữ 60 giây để không tải lại mỗi lượt làm mới.
  async function loadCompare(i) {
    const r = rt[i];
    if (!r || !r.view) return;
    const c = state.cells[i];
    const tf = cfg.timeframes[c.tfKey];
    const list = c.compare.filter((x) => x !== c.symbol);
    const token = ++r.cmpToken;
    r.cmpCache = r.cmpCache || {};
    const now = Date.now(), since = r.view.olderSince(); // đồ thị đã kéo về quá khứ thì mã so sánh tải tới cùng mốc
    const got = await Promise.all(list.map(async function (sym) {
      const key = sym + '|' + c.tfKey + '|' + (since || '');
      const hit = r.cmpCache[key];
      if (hit && now - hit.at < 60000) return hit.item;
      try {
        const bars = await getBars(sym, tf, since);
        const item = { symbol: sym, bars: bars, decimals: decOf(sym) };
        r.cmpCache[key] = { at: now, item: item };
        return item;
      } catch (e) {
        showNotice('Không tải được mã so sánh ' + sym + '. ' + messageOf(e));
        return null;
      }
    }));
    if (token !== r.cmpToken || rt[i] !== r || !r.view) return;
    r.view.setCompare(got.filter(Boolean));
    if (i === state.active) renderCompare();
  }

  // Hộp "So sánh": thêm / bỏ mã so sánh của ô đang chọn.
  function renderCompare() {
    const btn = $('cmp-btn'), panel = $('cmp-panel');
    if (!btn) return;
    const list = cur().compare;
    btn.classList.toggle('active', list.length > 0);
    const cnt = btn.querySelector('.cmp-count');
    if (cnt) { cnt.textContent = list.length; cnt.hidden = !list.length; }
    if (!panel) return;
    panel.querySelector('.cmp-list').innerHTML = list.length
      ? list.map((x, k) => '<li><i style="background:' + ['#ff9800', '#e040fb', '#00bcd4'][k] + '"></i><span>' + x +
        '</span><button type="button" data-cmp-del="' + x + '" title="Bỏ so sánh ' + x + '" aria-label="Bỏ so sánh ' + x + '">×</button></li>').join('')
      : '<li class="cmp-empty">Chưa so sánh mã nào.</li>';
    const full = list.length >= 3;
    panel.querySelector('input').disabled = full;
    panel.querySelector('.cmp-note').textContent = full ? 'Tối đa 3 mã.' :
      'Đường so sánh bắt đầu cùng giá với mã chính; bấm % ở dưới biểu đồ để xem tăng / giảm theo %.';
  }

  function setCompareList(list) {
    const c = cur();
    c.compare = list.filter((x, k, a) => a.indexOf(x) === k).slice(0, 3);
    savePrefs();
    renderCompare();
    loadCompare(state.active);
  }

  function bindCompare() {
    const btn = $('cmp-btn'), panel = $('cmp-panel');
    if (!btn || !panel) return;
    const close = function () { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { renderCompare(); const inp = panel.querySelector('input'); if (!inp.disabled && window.matchMedia('(pointer: fine)').matches) inp.focus(); }
    });
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      const del = e.target.closest('[data-cmp-del]');
      if (del) { setCompareList(cur().compare.filter((x) => x !== del.dataset.cmpDel)); return; }
      const q = e.target.closest('[data-cmp-add]');
      if (q) addCompare(q.dataset.cmpAdd);
    });
    panel.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      const inp = panel.querySelector('input');
      if (addCompare(inp.value)) inp.value = '';
    });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
  }

  // Tiêu đề thẻ trình duyệt như TradingView: "HPG 24,31 ▲ +2,40% · ThảoChi Stock" (ô đang chọn; khung tuần / tháng không có %).
  function renderTitle() {
    const c = cur(), r = rt[state.active], q = r && r.titleQuote && r.titleQuote.symbol === c.symbol ? r.titleQuote : null;
    let t = shown(c.symbol);
    if (q && q.c > 0) {
      const wa = assetOf(c.symbol), d = wa && !wa.decimals && VST.assets && VST.assets.decimalsFor ? VST.assets.decimalsFor(q.c) : decOf(c.symbol);
      t += ' ' + (VST.fmtPrice ? VST.fmtPrice(q.c, d) : String(q.c));
      if (Number.isFinite(q.pct)) t += ' ' + (q.pct >= 0 ? '▲ +' : '▼ ') + q.pct.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    }
    document.title = t + ' · ThảoChi Stock';
  }

  // ---------- Cảnh báo giá (dùng chung danh sách với trang Cảnh báo: js/price-alerts.js, localStorage vst.pricealerts.v1) ----------
  // Như TradingView, mã của mọi thị trường có giá theo dõi nền đều đặt được cảnh báo giá: mỗi thị trường dùng chung danh sách với trang
  // của nó (Crypto: mã coin như BTC; Thị Trường Mỹ; Forex & Vàng: cặp 6 chữ như EURUSD, XAUUSD) và khung ứng dụng (js/shell-alerts.js)
  // kiểm ở mọi trang. alertStore(mã đồ thị) → { key, sym: mã ghi trong danh sách, mkt: 'vn' | 'cr' | 'us' | 'fx' } | null.
  const ALERT_STORES = { vn: ALERT_KEY, cr: 'vst.crypto.alerts.v1', us: 'vst.us.alerts.v1', fx: 'vst.forex.alerts.v1' };
  function alertStore(sym) {
    const w = assetOf(sym);
    if (w) {
      if (w.src === 'us') return { key: ALERT_STORES.us, sym: sym, mkt: 'us' };
      if (w.type === 'crypto' && w.src === 'binance' && /^[A-Z0-9]{2,15}USDT$/.test(w.pair || '')) return { key: ALERT_STORES.cr, sym: w.pair.replace(/USDT$/, ''), mkt: 'cr' };
      if ((w.type === 'fx' || sym === 'XAUUSD') && /^[A-Z]{6}$/.test(sym)) return { key: ALERT_STORES.fx, sym: sym, mkt: 'fx' };
      return null;
    }
    if (/^VN30F/.test(sym) || (cfg.priceboard.allIndices || cfg.priceboard.indices).some((ix) => ix.symbol === sym)) return null;
    return !VST.universe || !VST.universe.info || VST.universe.info[sym] ? { key: ALERT_KEY, sym: sym, mkt: 'vn' } : null;
  }
  function readAlerts(key) {
    try { return PA.normalize(JSON.parse(localStorage.getItem(key || ALERT_KEY))); } catch (e) { return []; }
  }
  function writeAlerts(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
  }
  // Làm tròn mức giá đặt từ biểu đồ: cổ phiếu VN 2 chữ số lẻ; tài sản thế giới theo độ lớn (EURUSD 1,0823; SHIB 0,00002134).
  function alertRound(v, vn) {
    const d = vn || v >= 1000 ? 2 : v >= 1 ? 4 : 8, k = Math.pow(10, d);
    return Math.round(v * k) / k;
  }

  function bindAlerts() {
    const btn = $('alert-btn'), panel = $('alert-panel');
    if (!btn || !panel || !PA) { if (btn) btn.hidden = true; return; }
    const sel = panel.querySelector('select'), inp = panel.querySelector('input');
    sel.innerHTML = PA.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('');
    const close = function () { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        const r = rt[state.active];
        const last = r && r.lastClose && r.lastClose.symbol === cur().symbol ? r.lastClose.c : null;
        const st = alertStore(cur().symbol);
        inp.value = last && PA.op(sel.value).unit === 'price' ? String(alertRound(last, !st || st.mkt === 'vn')).replace('.', ',') : '';
        renderAlertPanel();
      }
    });
    if (PA.untilSelect && !panel.querySelector('.alw-until')) panel.querySelector('form').insertAdjacentHTML('afterend', '<label class="alw-until"><span>Hết hạn</span>' + PA.untilSelect() + '</label>');
    sel.addEventListener('change', function () { inp.value = ''; inp.placeholder = PA.op(sel.value).unit === 'pct' ? 'Mức %, vd. 5' : 'Giá, nghìn đồng'; });
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      const lv = e.target.closest('.alw-lv [data-op]');
      if (lv) { sel.value = lv.dataset.op; inp.placeholder = 'Giá, nghìn đồng'; inp.value = Number(lv.dataset.v).toLocaleString('vi-VN', { maximumFractionDigits: 2 }); inp.focus(); return; }
      const del = e.target.closest('[data-alw-del]');
      if (!del) return;
      const st = alertStore(cur().symbol);
      if (!st) return;
      writeAlerts(st.key, readAlerts(st.key).filter((a) => a.id !== del.dataset.alwDel));
      renderAlertPanel();
    });
    panel.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      const sym = cur().symbol, note = panel.querySelector('.cmp-note'), st = alertStore(sym);
      if (!st) return;
      const a = PA.clean({ id: st.sym + '-' + Date.now(), symbol: st.sym, op: sel.value, value: PA.parseVn(inp.value), created: Date.now() });
      if (!a) { note.textContent = 'Nhập mức giá hợp lệ (số lớn hơn 0).'; return; }
      const us = panel.querySelector('.alw-until select');
      if (us && us.value && PA.untilAfter) a.until = PA.untilAfter(+us.value);
      // Cổ phiếu VN gõ theo đồng (25400 khi giá 25,4) → đổi ra nghìn đồng như bảng giá.
      const r = rt[state.active], px = r && r.lastClose && r.lastClose.symbol === sym ? r.lastClose.c : null;
      const k = st.mkt === 'vn' && VST.universe && VST.universe.info && VST.universe.info[sym] ? PA.stockValue(a, px) : null;
      if (k != null) a.value = k;
      const list = readAlerts(st.key);
      if (list.length >= PA.MAX) { note.textContent = 'Tối đa ' + PA.MAX + ' cảnh báo giá.'; return; }
      list.unshift(a);
      writeAlerts(st.key, list);
      // Lần đầu đặt cảnh báo: xin quyền thông báo của trình duyệt (người dùng chọn), để báo được cả khi đang ở tab khác.
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
      inp.value = '';
      renderAlertPanel();
    });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
    // Trang khác (vd. Lọc mã, Bảng giá) hoặc menu chuột phải ngay trang này thêm mã vào danh mục theo dõi → vẽ lại bảng, không ghi đè.
    const reloadWatch = function () {
      wl.list = WL.clean(loadJson(WL.KEY), cfg.boardSymbols);
      refreshBoard();
      watchBoardRealtime();
    };
    window.addEventListener('vst:watch', reloadWatch);
    window.addEventListener('storage', function (e) {
      if (Object.keys(ALERT_STORES).some((m) => ALERT_STORES[m] === e.key)) renderAlertBtn();
      if (e.key === PATTERN_KEY && e.newValue) onPatternChange();
      if (e.key === WL.KEY) reloadWatch();
      if (e.key === WL.SORT_KEY) { try { board.setSort(JSON.parse(e.newValue)); } catch (er) { board.setSort(null); } } // đổi ở danh mục nổi
    });
    renderAlertBtn();
  }

  // Chỉ cổ phiếu niêm yết mới có giá realtime SSI theo mã.
  // Kéo đường cảnh báo trên biểu đồ: dời mức của cảnh báo đó (làm tròn 2 chữ số như khi đặt), giữ kiểu ≥ / ≤ / cắt lên / cắt xuống.
  function moveAlert(p) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    if (!PA || !p || !(p.price > 0)) return;
    const key = Object.keys(ALERT_STORES).map((m) => ALERT_STORES[m]).find((k) => readAlerts(k).some((x) => x.id === p.id));
    const list = key ? readAlerts(key) : [], a = list.find((x) => x.id === p.id);
    if (!a || a.firedAt) { syncAlertLines(); return; }
    const v = alertRound(p.price, key === ALERT_KEY);
    if (v === a.value) { syncAlertLines(); return; }
    a.value = v;
    writeAlerts(key, list);
    renderAlertPanel();
    toast('Đã dời cảnh báo: ' + PA.describe(a));
  }

  // Đặt cảnh báo tại mức của đường ngang vẽ trên biểu đồ: trên giá hiện tại → báo khi giá ≥, dưới → báo khi giá ≤.
  // line: { t1, p1, t2, p2 } khi đặt từ đường xu hướng → cảnh báo cắt lên / cắt xuống đường đó (mức đi theo đường).
  function lineAlert(price, line) {
    const sym = cur().symbol, toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); }, st = PA && alertStore(sym);
    if (!st) { toast('Mã này chưa đặt được cảnh báo giá.'); return; }
    const r = rt[state.active], last = r && r.lastClose && r.lastClose.symbol === sym ? r.lastClose.c : null;
    const v = alertRound(price, st.mkt === 'vn');
    const op = line ? (last != null && v < last ? 'down' : 'up') : last != null && v < last ? 'lte' : 'gte';
    const list = readAlerts(st.key);
    const same = list.find((x) => x.symbol === st.sym && x.op === op && !x.firedAt && (line ? x.line && x.line.t1 === line.t1 && x.line.p1 === line.p1 && x.line.t2 === line.t2 && x.line.p2 === line.p2 : x.value === v && !x.line));
    if (same) { toast('Đã có cảnh báo: ' + PA.describe(same)); return; }
    const a = PA.clean({ id: st.sym + '-' + Date.now(), symbol: st.sym, op: op, value: v, created: Date.now(), line: line || undefined });
    if (!a || list.length >= PA.MAX) { toast('Tối đa ' + PA.MAX + ' cảnh báo giá.'); return; }
    list.unshift(a);
    writeAlerts(st.key, list);
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
    renderAlertPanel();
    toast('Đã đặt cảnh báo: ' + PA.describe(a));
  }

  // ---------- Điểm mua Quant trên biểu đồ (như tín hiệu chiến lược trên TradingView) ----------
  // Cùng rổ mã, điểm và luật với tab Hôm nay / Kiểm trước khi mua (VST.edgeData, VST.edge): đánh dấu các phiên trong 61 phiên gần nhất
  // mà mã có điểm mua (Kiểm lại sau vượt đỉnh, Vượt đỉnh ở mã điểm cao, Rẻ lãi tăng tốc), kèm điểm. Tải cả rổ nên chỉ chạy khi bấm.
  const quant = { sym: null, marks: [], busy: false };
  // Các lớp dấu trên nến (điểm mua Quant, lệnh chiến lược, sự kiện doanh nghiệp, tin) bật cùng lúc được: mỗi lớp { sym, marks }.
  const markLayers = {};
  const layerOn = (name, sym) => !!(markLayers[name] && markLayers[name].sym === sym && markLayers[name].marks.length);
  function setLayer(name, sym, marks) { if (sym && marks) markLayers[name] = { sym: sym, marks: marks }; else delete markLayers[name]; applyQuantMarks(); }
  function quantScripts() {
    if (VST.edgeData && VST.edge && VST.daily && VST.formula) return Promise.resolve();
    const me = document.querySelector('script[src*="js/app.js"]'), m = me && /\?v=\d+/.exec(me.getAttribute('src')), q = m ? m[0] : '';
    const add = (f) => new Promise((ok, fail) => { const el = document.createElement('script'); el.src = f + q; el.onload = ok; el.onerror = fail; document.head.appendChild(el); });
    return ['js/backtest.js', 'js/daily.js', 'js/edge.js', 'js/edge-data.js', 'js/formula.js'].reduce((p, f) => p.then(() => {
      const have = { 'js/backtest.js': VST.backtest, 'js/daily.js': VST.daily, 'js/edge.js': VST.edge, 'js/edge-data.js': VST.edgeData, 'js/formula.js': VST.formula };
      return have[f] ? null : add(f);
    }), Promise.resolve());
  }
  function applyQuantMarks() {
    const all = [].concat.apply([], Object.keys(markLayers).map((k) => markLayers[k].marks));
    rt.forEach((r) => { if (r && r.view && r.view.setSignalMarks) r.view.setSignalMarks(all); });
  }
  async function toggleQuantMarks(sym) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    if (layerOn('quant', sym)) { setLayer('quant', null); return; }
    if (quant.busy) { toast('Đang tải điểm mua Quant…'); return; }
    quant.busy = true;
    toast('Đang tải điểm mua Quant của ' + sym + ' (chấm điểm cả rổ mã, lần đầu mất khoảng một phút)…');
    try {
      await quantScripts();
      const m = await VST.edgeData.market([sym]);
      const E = VST.edge, iso = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
      const out = [];
      let last = null, run = null;
      m.pn.days.forEach((d) => {
        const r = m.pn.at.get(d).get(sym);
        if (!r) return;
        const prev = last;
        last = r;
        if (!E.isBuy(r.kind)) { run = null; return; }
        // Nhiều phiên liền nhau: nhãn ở phiên đầu (kèm số phiên), các phiên sau chỉ có dấu, để nhãn không chồng lên nhau.
        if (run && prev && prev.i === r.i - 1) {
          run.n++;
          run.mark.text = run.head + ' (' + run.n + ' phiên)';
          out.push({ symbol: sym, date: iso(r.time), text: '', color: C_SIGNAL });
          return;
        }
        const head = ((E.KINDS[r.kind] || {}).short || 'Điểm mua') + ' · ' + Math.round(r.score);
        const mark = { symbol: sym, date: iso(r.time), text: head, color: C_SIGNAL };
        run = { n: 1, head: head, mark: mark };
        out.push(mark);
      });
      setLayer('quant', sym, out);
      const sc = last ? ' Điểm phiên gần nhất: ' + Math.round(last.score) + '/100.' : ' Mã chưa đủ thanh khoản hoặc lịch sử để chấm điểm.';
      toast(out.length ? sym + ': ' + out.length + ' phiên có điểm mua Quant trong 61 phiên gần nhất (dấu xanh dưới nến, chỉ khung ngày).' + sc
        : sym + ' không có điểm mua Quant trong 61 phiên gần nhất.' + sc);
    } catch (e) {
      toast('Không tải được điểm mua Quant. ' + messageOf(e));
    } finally { quant.busy = false; }
  }
  const C_SIGNAL = '#2962ff';

  // ---------- Tin trên biểu đồ (như cờ tin tức trên TradingView) ----------
  // Tin 4 tuần gần nhất nhắc tới mã (cùng nguồn và cách khớp mã / tên công ty với tab Tin tức), gom theo ngày, dấu trên nến của ngày đó.
  // Bấm dấu thì không mở được (dấu chỉ xem); bấm "Tin tức" ở cột bên để đọc. Dùng chung chỗ vẽ với điểm mua Quant / chiến lược.
  async function toggleNewsMarks(sym) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    if (layerOn('news', sym)) { setLayer('news', null); return; }
    if (cfg.timeframes[cur().tfKey].resolution !== 'D') toast('Tin hiện trên khung ngày; đổi sang khung Ngày để thấy dấu.');
    try {
      const items = await news.source.getDays(0, 28);
      const m = news.symbol === sym ? news.match : () => false;
      const by = {};
      items.filter((it) => m(it.title + ' ' + it.summary)).forEach((it) => {
        const day = new Date((it.time + 7 * 3600) * 1000).toISOString().slice(0, 10); // time: giây
        (by[day] = by[day] || []).push(it);
      });
      const days = Object.keys(by).sort();
      setLayer('news', sym, days.map((d) => ({ symbol: sym, date: d, text: by[d].length > 1 ? 'Tin · ' + by[d].length : 'Tin', color: '#f5a623', pos: 'above' })));
      const n = days.reduce((a, d) => a + by[d].length, 0);
      toast(n ? sym + ': ' + n + ' tin trong 4 tuần, ở ' + days.length + ' ngày (dấu vàng trên nến). Đọc ở cột Tin tức bên phải.' : 'Không thấy tin nhắc tới ' + sym + ' trong 4 tuần gần nhất.');
    } catch (e) {
      toast('Không tải được tin. ' + messageOf(e));
    }
  }

  // Danh sách điểm mua Quant hôm nay (cùng rổ, điểm, thứ tự với tab Hôm nay / Kiểm trước khi mua: VST.edge.picks) để lật xem từng mã trên
  // biểu đồ: chạm một mã thì mở ở ô đang chọn; Space / Shift+Space lật trong danh sách này (thay cho danh mục theo dõi) tới khi đóng nó.
  const picksState = { dlg: null, list: null };
  async function openPicks() {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    let d = picksState.dlg;
    if (!d) {
      d = picksState.dlg = document.createElement('dialog');
      d.className = 'cs-dialog cs-goto cs-picks';
      d.setAttribute('aria-labelledby', 'cs-picks-title');
      document.body.appendChild(d);
      d.addEventListener('click', (e) => {
        if (e.target === d || e.target.closest('[data-act="close"]')) { d.close(); return; }
        if (e.target.closest('[data-act="stop"]')) { picksState.list = null; d.close(); toast('Space lại lật theo danh mục theo dõi.'); return; }
        const b = e.target.closest('[data-pick]');
        if (b) { selectSymbol(canonical(b.dataset.pick)); d.close(); }
      });
    }
    d.innerHTML = '<div class="cs-head"><h3 id="cs-picks-title">Điểm mua Quant hôm nay<small>Đang chấm điểm cả rổ mã…</small></h3><button type="button" class="cs-x" data-act="close" aria-label="Đóng">×</button></div><div class="cs-picks-body" role="status">Lần đầu mất khoảng một phút.</div>';
    if (!d.open) d.showModal();
    try {
      await quantScripts();
      const add = (f) => new Promise((ok) => { const el = document.createElement('script'); el.src = f; el.onload = ok; el.onerror = ok; document.head.appendChild(el); });
      if (!VST.earnings) { await add('js/pe-rank.js'); await add('js/earnings.js'); try { if (VST.earnings && VST.earnings.ready) await VST.earnings.ready(8000); } catch (e) { /* xếp theo điểm */ } }
      const m = await VST.edgeData.market([]), E = VST.edge;
      const pk = E.picks(m.pn, m.data, { max: 15, rank: VST.earnings ? VST.earnings.rank : null });
      const day = pk.t ? new Date((pk.t + 7 * 3600) * 1000).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
      picksState.list = pk.buy.map((r) => r.symbol);
      const kindOf = (r) => ((E.KINDS[r.kind] || {}).short || 'Điểm mua') + (E.later && E.later(r) ? ' · để sau' : '') + (E.trial && E.trial(r) ? ' · đang thử' : '');
      d.querySelector('small').textContent = (day ? 'Phiên ' + day + ' · ' : '') + pk.buy.length + ' mã' + (pk.buyTotal > pk.buy.length ? ' / ' + pk.buyTotal : '') + ', cùng thứ tự với tab Hôm nay';
      d.querySelector('.cs-picks-body').innerHTML = pk.buy.length
        ? '<div class="cs-picks-list">' + pk.buy.map((r) => '<button type="button" data-pick="' + esc(r.symbol) + '"' + (r.symbol === cur().symbol ? ' class="on"' : '') + '><b>' + esc(r.symbol) + '</b><span>' + esc(kindOf(r)) + '</span><em>' + Math.round(r.score) + '</em></button>').join('') + '</div>' +
          '<p class="cs-strat-note">Chạm một mã để mở trên biểu đồ. Trên bàn phím, Space / Shift+Space lật qua các mã này. Danh sách chỉ nêu mã và điểm, không phải lời khuyên mua bán.</p>' +
          '<div class="cs-foot"><button type="button" data-act="stop">Thôi lật danh sách này</button><button type="button" data-act="close">Đóng</button></div>'
        : '<p>Hôm nay không có mã nào có điểm mua.</p>';
    } catch (e) {
      d.querySelector('.cs-picks-body').textContent = 'Không tải được điểm mua: ' + messageOf(e);
    }
  }

  // Sự kiện doanh nghiệp trên biểu đồ (cổ phiếu VN, khung ngày): chốt cổ tức, chia cổ phiếu, quyền mua, cổ phiếu mới về, đại hội,
  // nhắc nhở / cảnh báo trong 2 năm (VST.corpEvents.forSymbol, API finfo VNDirect /v4/events). Ngày là ngày giao dịch không hưởng quyền.
  async function toggleEventMarks(sym) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    if (layerOn('ev', sym)) { setLayer('ev', null); return; }
    if (cfg.timeframes[cur().tfKey].resolution !== 'D') toast('Sự kiện hiện trên khung ngày; đổi sang khung Ngày để thấy dấu.');
    try {
      if (!VST.corpEvents) {
        const me = document.querySelector('script[src*="js/app.js"]'), m = me && /\?v=\d+/.exec(me.getAttribute('src'));
        await new Promise((ok, fail) => { const el = document.createElement('script'); el.src = 'js/corp-events.js' + (m ? m[0] : ''); el.onload = ok; el.onerror = fail; document.head.appendChild(el); });
      }
      const E = VST.corpEvents, list = await E.forSymbol(sym, 730), day = E.today();
      const warnC = { noticed: '#f5a623', alert: '#ef5350', control: '#ef5350', halt: '#ef5350' };
      const by = {};
      list.forEach((e) => { (by[e.d] = by[e.d] || []).push(e); });
      setLayer('ev', sym, Object.keys(by).sort().map((d) => {
        const l = by[d], w = l.find((e) => warnC[e.t]);
        return { symbol: sym, date: d, text: l.map(E.mark).join(' · '), color: w ? warnC[w.t] : '#ab47bc', pos: w ? 'above' : 'below' };
      }));
      const up = E.next(list, day, 45, true);
      toast(list.length ? sym + ': ' + list.length + ' sự kiện trong 2 năm (dấu tím: quyền, cổ tức, đại hội; cam / đỏ: nhắc nhở, cảnh báo).' + (up.length ? ' Sắp tới: ' + up.slice(0, 3).map(E.full).join('; ') + '.' : '')
        : 'Không thấy sự kiện doanh nghiệp của ' + sym + ' trong 2 năm.');
    } catch (e) {
      toast('Không tải được sự kiện doanh nghiệp. ' + messageOf(e));
    }
  }

  // ---------- Chiến lược trên biểu đồ (như Strategy Tester của TradingView, cổ phiếu VN, khung ngày) ----------
  // Chạy một chiến lược của Quant (VST.backtest, cùng phí, thuế, T+2, khớp giá mở cửa phiên sau) trên nến ngày 5 năm của mã:
  // dấu Mua dưới nến vào lệnh, dấu Bán trên nến ra lệnh (kèm lãi / lỗ), và bảng tóm tắt so với mua và giữ.
  const strat = { sym: null, id: null, dlg: null };
  function stratUsable(id) { const st = VST.backtest.STRATEGIES[id]; return st && !st.intraday && !st.derivativeOnly && !st.needsVn30; }
  // Công thức tự viết (ngôn ngữ của Quant, js/formula.js): mặc định công thức đang mở ở Quant, không có thì mẫu đầu tiên.
  const FORMULA_ID = '__f';
  function formulaCode() {
    if (strat.code) return strat.code;
    try { const q = JSON.parse(localStorage.getItem('vst.quant.v1') || '{}'); if (q && typeof q.code === 'string' && q.code.trim()) return q.code; } catch (e) { /* bỏ qua */ }
    return VST.formula && VST.formula.SAMPLES && VST.formula.SAMPLES[0] ? VST.formula.SAMPLES[0].code : 'mua = cross(ma(close, 20), ma(close, 50))\nban = cross(ma(close, 50), ma(close, 20))';
  }
  function stratParamHtml(id, cur) {
    if (id === FORMULA_ID) {
      const samples = (VST.formula && VST.formula.SAMPLES) || [];
      return '<label class="cs-strat-code"><span>Công thức (mua = …, ban = …; giống ô Công thức riêng của Quant)</span><textarea data-fcode rows="7" spellcheck="false" autocapitalize="off">' + esc(formulaCode()) + '</textarea></label>' +
        (samples.length ? '<label class="cs-goto-row"><span>Mẫu</span><select data-fsample><option value="">Chọn mẫu…</option>' + samples.map((x, k) => '<option value="' + k + '">' + esc(x.name) + '</option>').join('') + '</select></label>' : '');
    }
    const st = VST.backtest.STRATEGIES[id];
    return st.params.map((d) => {
      const v = cur && cur[d.key] != null ? cur[d.key] : d.def;
      return '<label class="cs-goto-row"><span>' + esc(d.label) + '</span>' + (d.options
        ? '<select data-sp="' + esc(d.key) + '">' + d.options.map((o) => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>'
        : '<input type="number" data-sp="' + esc(d.key) + '" value="' + esc(v) + '"' + (d.min != null ? ' min="' + d.min + '"' : '') + (d.max != null ? ' max="' + d.max + '"' : '') + (d.step != null ? ' step="' + d.step + '"' : '') + '>') + '</label>';
    }).join('');
  }
  async function openStrategy(sym) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    try { await quantScripts(); } catch (e) { toast('Không tải được phần chiến lược. ' + messageOf(e)); return; }
    const bt = VST.backtest;
    let d = strat.dlg;
    if (!d) {
      d = document.createElement('dialog');
      d.className = 'cs-dialog cs-goto cs-strat';
      d.setAttribute('aria-labelledby', 'cs-strat-title');
      document.body.appendChild(d);
      strat.dlg = d;
      d.addEventListener('click', (e) => {
        if (e.target === d || e.target.closest('[data-act="close"]')) { d.close(); return; }
        if (e.target.closest('[data-act="off"]')) { strat.sym = null; strat.id = null; setLayer('strat', null); d.close(); }
      });
      d.addEventListener('change', (e) => {
        if (e.target.matches('[data-st]')) d.querySelector('.cs-strat-params').innerHTML = stratParamHtml(e.target.value, null);
        if (e.target.matches('[data-fsample]') && e.target.value !== '') { const x = VST.formula.SAMPLES[+e.target.value]; if (x) d.querySelector('[data-fcode]').value = x.code; }
      });
      d.addEventListener('submit', (e) => { e.preventDefault(); runStrategy(d.dataset.sym); });
    }
    d.dataset.sym = sym;
    const ids = Object.keys(bt.STRATEGIES).filter(stratUsable), pick = strat.id === FORMULA_ID && VST.formula ? FORMULA_ID : strat.id && ids.indexOf(strat.id) >= 0 ? strat.id : ids[0];
    const opts = (VST.formula ? '<option value="' + FORMULA_ID + '"' + (pick === FORMULA_ID ? ' selected' : '') + '>Công thức tự viết (như Quant)</option>' : '') + bt.selectOptions(esc).replace(/<option value="([^"]+)">/g, (m0, id) => (stratUsable(id) ? '<option value="' + id + '"' + (id === pick ? ' selected' : '') + '>' : '<option value="' + id + '" disabled>'));
    d.innerHTML = '<form method="dialog" class="cs-goto-form">' +
      '<div class="cs-head"><h3 id="cs-strat-title">Chiến lược trên biểu đồ<small>' + esc(sym) + ' · nến ngày 5 năm, phí và thuế như Quant</small></h3><button type="button" class="cs-x" data-act="close" aria-label="Đóng">×</button></div>' +
      '<label class="cs-goto-row"><span>Chiến lược</span><select data-st>' + opts + '</select></label>' +
      '<div class="cs-strat-params">' + stratParamHtml(pick, strat.params) + '</div>' +
      '<div class="cs-strat-out" role="status"></div>' +
      '<div class="cs-foot">' + (strat.sym ? '<button type="button" data-act="off">Tắt dấu lệnh</button>' : '') + '<button type="button" data-act="close">Đóng</button><button type="submit" class="cs-primary">Chạy</button></div></form>';
    if (!d.open) d.showModal();
  }
  async function runStrategy(sym) {
    const d = strat.dlg, bt = VST.backtest, out = d.querySelector('.cs-strat-out');
    const id = d.querySelector('[data-st]').value, isF = id === FORMULA_ID;
    let st = bt.STRATEGIES[id], sig = null;
    if (isF) {
      try {
        const code = d.querySelector('[data-fcode]').value, f = VST.formula.compile(code);
        strat.code = code;
        st = { params: [], needsIndex: f.needsIndex, lookback: () => f.lookback(), formula: f };
      } catch (e) { out.textContent = 'Công thức chưa đúng: ' + (e && e.message ? e.message : messageOf(e)); return; }
    }
    const params = {};
    d.querySelectorAll('[data-sp]').forEach((el) => {
      const def = st.params.find((p) => p.key === el.dataset.sp);
      params[el.dataset.sp] = def && def.options ? (typeof def.def === 'number' ? +el.value : el.value) : +el.value;
    });
    out.textContent = 'Đang tải nến và chạy…';
    try {
      const tf = { label: 'Ngày', resolution: 'D', days: 365 * 5 + cfg.backtest.warmupDays };
      const bars = await source.getHistory(sym, tf);
      const index = st.needsIndex ? await source.getHistory(cfg.backtest.indexSymbol, tf) : null;
      const capital = cfg.backtest.defaultCapital;
      const start = Math.min(bars.length - 2, Math.max(0, st.lookback ? st.lookback(isF ? {} : Object.assign(bt.defaultParams(id), params)) : 0));
      if (isF) sig = st.formula.run(bars, { index: index });
      const res = bt.run(bars, isF ? { signals: sig, capital: capital, startIndex: start, index: index } : { strategy: id, params: params, capital: capital, startIndex: start, index: index });
      const hold = bt.buyAndHold ? bt.buyAndHold(bars, start, capital) : null;
      const m = bt.metrics(res.equity, res.trades), mh = hold ? bt.metrics(hold.equity, null) : null;
      const iso = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
      const pct = (x) => (x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : '') + (x * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%');
      const marks = [];
      res.trades.forEach((t) => {
        marks.push({ symbol: sym, date: iso(t.entryTime), text: 'Mua', color: '#26a69a' });
        if (!t.open) marks.push({ symbol: sym, date: iso(t.exitTime), text: 'Bán ' + pct(t.pnlPct), color: t.pnl >= 0 ? '#26a69a' : '#ef5350', pos: 'above' });
      });
      strat.sym = sym; strat.id = id; strat.params = params;
      setLayer('strat', sym, marks.slice(-120));
      const closed = res.trades.filter((t) => !t.open), openT = res.trades.find((t) => t.open);
      out.innerHTML = '<dl class="cs-strat-sum">' +
        '<dt>Tổng lãi / lỗ</dt><dd>' + pct(m.totalReturn) + '</dd>' +
        '<dt>Mua và giữ cùng kỳ</dt><dd>' + (mh ? pct(mh.totalReturn) : '–') + '</dd>' +
        '<dt>Số lệnh đã đóng</dt><dd>' + closed.length + '</dd>' +
        '<dt>Tỷ lệ thắng</dt><dd>' + (m.winRate == null ? '–' : pct(m.winRate).replace('+', '')) + '</dd>' +
        '<dt>Sụt giảm lớn nhất</dt><dd>' + (m.maxDrawdown == null ? '–' : '−' + pct(m.maxDrawdown).replace('+', '')) + '</dd>' +
        (openT ? '<dt>Đang giữ</dt><dd>từ ' + esc(iso(openT.entryTime).split('-').reverse().join('/')) + ', ' + pct(openT.pnlPct) + '</dd>' : '') +
        '</dl><p class="cs-strat-note">Kết quả quá khứ trên một mã, đã trừ phí 0,15% mỗi chiều và thuế bán 0,1%; dấu Mua / Bán vẽ trên biểu đồ ngày (tối đa 120 dấu gần nhất).</p>';
    } catch (e) {
      out.textContent = 'Không chạy được: ' + messageOf(e);
    }
  }

  // Menu chuột phải trên biểu đồ: "Báo khi giá ≥ / ≤ mức này" (mức gần giá hiện tại lên trước), ghi vào danh sách cảnh báo chung.
  let pmenu = null;
  function priceMenu(p) {
    const sym = cur().symbol;
    const canAlert = !!PA && alertable(sym); // mã không đặt cảnh báo được vẫn có menu biểu đồ (như TradingView)
    const av = activeView(), nDraw = av ? av.drawingCount() : 0, nInd = av ? av.getStudies().length : 0;
    const r = rt[state.active], last = r && r.lastClose && r.lastClose.symbol === sym ? r.lastClose.c : null;
    const st0 = PA && alertStore(sym), v = alertRound(p.price, !st0 || st0.mkt === 'vn');
    const txt = st0 && st0.mkt !== 'vn' ? v.toLocaleString('vi-VN', { maximumFractionDigits: 8 }) : VST.fmtPrice ? VST.fmtPrice(v) : String(v);
    const ops = last != null && v < last ? ['lte', 'gte'] : ['gte', 'lte'];
    if (!pmenu) {
      pmenu = document.createElement('div');
      pmenu.className = 'sym-menu chart-pmenu';
      pmenu.setAttribute('role', 'menu');
      document.body.appendChild(pmenu);
      pmenu.addEventListener('click', function (e) {
        // "Phân tích sâu" → menu con các công cụ của Phòng phân tích cho mã đang xem (lab.html?symbol=…&tab=…).
        const lab = e.target.closest('button[data-lab]');
        if (lab) { pmenu.hidden = true; VST.nav.open('lab.html?symbol=' + encodeURIComponent(cur().symbol) + '&tab=' + lab.dataset.lab); return; }
        if (e.target.closest('button[data-cm="deep"]')) {
          e.stopPropagation();
          const sym = cur().symbol;
          pmenu.innerHTML = '<div class="sym-menu-h">Phòng phân tích · ' + esc(sym) + '</div>' + [
            ['why', 'Vì sao ' + sym + ' tăng / giảm?'], ['season', 'Mùa vụ: tháng nào ' + sym + ' hay tăng'], ['value', 'Định giá ' + sym],
            ['channel', 'Kênh giá dài hạn'], ['event', 'Rồi sao nữa? (sau các phiên tương tự)'], ['analog', 'Lịch sử lặp lại'],
          ].map((t) => '<button type="button" role="menuitem" data-lab="' + t[0] + '">' + esc(t[1]) + '</button>').join('');
          return;
        }
        const g = e.target.closest('button[data-cm]');
        if (g) {
          pmenu.hidden = true;
          const v = activeView();
          if (!v) return;
          if (g.dataset.cm === 'hline') v.addHLine(+pmenu.dataset.v);
          else if (g.dataset.cm === 'reset') v.resetView();
          else if (g.dataset.cm === 'ind') v.openStudyPicker();
          else if (g.dataset.cm === 'settings') v.openSettings();
          else if (g.dataset.cm === 'deldraw') { v.removeAllDrawings(); if (VST.shell && VST.shell.toast) VST.shell.toast('Đã xóa mọi hình vẽ của ' + shown(cur().symbol) + ' (Ctrl+Z để lấy lại).'); }
          else if (g.dataset.cm === 'hideind') v.toggleAllStudies();
          else if (g.dataset.cm === 'shot') v.screenshot();
          else if (g.dataset.cm === 'copyshot') copyShot(v);
          else if (g.dataset.cm === 'quant') toggleQuantMarks(cur().symbol);
          else if (g.dataset.cm === 'strat') openStrategy(cur().symbol);
          else if (g.dataset.cm === 'news') toggleNewsMarks(cur().symbol);
          else if (g.dataset.cm === 'events') toggleEventMarks(cur().symbol);
          else if (g.dataset.cm === 'picks') openPicks();
          else if (g.dataset.cm === 'precheck') VST.nav.open('lab.html?symbol=' + encodeURIComponent(cur().symbol) + '&tab=check');
          else if (g.dataset.cm === 'delind') { v.removeAllStudies(); if (VST.shell && VST.shell.toast) VST.shell.toast('Đã xóa mọi chỉ báo của ô này (Ctrl+Z để lấy lại).'); }
          return;
        }
        const j = e.target.closest('button[data-jn]');
        if (j) { pmenu.hidden = true; VST.nav.open('journal.html?symbol=' + encodeURIComponent(pmenu.dataset.sym) + '&side=' + j.dataset.jn + '&price=' + pmenu.dataset.v); return; }
        const b = e.target.closest('button[data-op]');
        if (!b) return;
        const st = alertStore(pmenu.dataset.sym);
        if (!st) return;
        const a = PA.clean({ id: st.sym + '-' + Date.now(), symbol: st.sym, op: b.dataset.op, value: +pmenu.dataset.v, created: Date.now() });
        const list = readAlerts(st.key);
        if (!a || list.length >= PA.MAX) { pmenu.querySelector('.chart-pmenu-msg').textContent = 'Tối đa ' + PA.MAX + ' cảnh báo giá.'; return; }
        list.unshift(a);
        writeAlerts(st.key, list);
        try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
        pmenu.hidden = true;
        renderAlertPanel();
        if (VST.shell && VST.shell.toast) VST.shell.toast('Đã đặt cảnh báo: ' + PA.describe(a));
      });
      document.addEventListener('pointerdown', function (e) { if (pmenu && !pmenu.hidden && !pmenu.contains(e.target)) pmenu.hidden = true; }, true);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pmenu && !pmenu.hidden) pmenu.hidden = true; });
      window.addEventListener('blur', function () { if (pmenu) pmenu.hidden = true; });
    }
    pmenu.dataset.sym = sym;
    pmenu.dataset.v = v;
    pmenu.innerHTML = '<div class="sym-menu-h">' + esc(sym) + ' · ' + esc(txt) + '</div>' +
      (canAlert ? ops.map((op) => '<button type="button" role="menuitem" data-op="' + op + '">Báo khi giá ' + (op === 'gte' ? '≥ ' : '≤ ') + esc(txt) + '</button>').join('') : '') +
      (canAlert && VST.universe && VST.universe.info && VST.universe.info[sym] ? '<button type="button" role="menuitem" data-jn="B">Ghi lệnh mua tại ' + esc(txt) + ' vào Nhật ký</button>' : '') +
      '<button type="button" role="menuitem" data-cm="hline">Vẽ đường ngang tại ' + esc(txt) + '</button>' +
      (canAlert ? '<hr class="chart-pmenu-sep">' : '') +
      (VST.universe && VST.universe.info && VST.universe.info[sym] ? '<button type="button" role="menuitem" data-cm="quant">' + (layerOn('quant', sym) ? 'Ẩn điểm mua Quant' : 'Hiện điểm mua Quant (61 phiên)') + '</button>' +
        '<button type="button" role="menuitem" data-cm="precheck">Kiểm trước khi mua ' + esc(sym) + '</button>' +
        '<button type="button" role="menuitem" data-cm="strat">Chiến lược trên biểu đồ…</button>' +
        '<button type="button" role="menuitem" data-cm="deep">Phân tích sâu ' + esc(sym) + ' ›</button>' +
        '<button type="button" role="menuitem" data-cm="events">' + (layerOn('ev', sym) ? 'Ẩn sự kiện doanh nghiệp' : 'Hiện cổ tức, chia tách, đại hội (2 năm)') + '</button>' : '') +
      (!assetOf(sym) ? '<button type="button" role="menuitem" data-cm="picks">Điểm mua Quant hôm nay (lật từng mã)…</button>' : '') +
      '<button type="button" role="menuitem" data-cm="news">' + (layerOn('news', sym) ? 'Ẩn tin trên biểu đồ' : 'Hiện tin trên biểu đồ (4 tuần)') + '</button>' +
      '<button type="button" role="menuitem" data-cm="ind">Thêm chỉ báo…</button>' +
      '<button type="button" role="menuitem" data-cm="reset">Về khung nhìn mặc định</button>' +
      '<button type="button" role="menuitem" data-cm="settings">Cài đặt biểu đồ…</button>' +
      '<button type="button" role="menuitem" data-cm="shot">Tải ảnh biểu đồ</button>' +
      '<button type="button" role="menuitem" data-cm="copyshot">Sao chép ảnh biểu đồ</button>' +
      (nDraw || nInd ? '<hr class="chart-pmenu-sep">' : '') +
      (nDraw ? '<button type="button" role="menuitem" data-cm="deldraw">Xóa mọi hình vẽ (' + nDraw + ')</button>' : '') +
      (nInd ? '<button type="button" role="menuitem" data-cm="hideind">' + (av && av.getStudies().some((x) => !x.hidden) ? 'Ẩn mọi chỉ báo' : 'Hiện mọi chỉ báo') + '</button>' : '') +
      (nInd ? '<button type="button" role="menuitem" data-cm="delind">Xóa mọi chỉ báo (' + nInd + ')</button>' : '') +
      '<p class="chart-pmenu-msg dim"></p>';
    pmenu.hidden = false;
    const w = pmenu.offsetWidth, h = pmenu.offsetHeight;
    pmenu.style.left = Math.max(4, Math.min(p.x, window.innerWidth - w - 4)) + 'px';
    pmenu.style.top = Math.max(4, Math.min(p.y, window.innerHeight - h - 4)) + 'px';
    const first = pmenu.querySelector('button');
    if (first) first.focus();
  }

  // Sao chép ảnh biểu đồ ô đang chọn (menu chuột phải, Ctrl+Alt+S); trình duyệt chặn thì tải về thay.
  function copyShot(v) {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    v.copyScreenshot().then(function (ok) {
      if (ok) toast('Đã sao chép ảnh biểu đồ, dán (Ctrl+V) vào Zalo, Word… để gửi.');
      else { v.screenshot(); toast('Trình duyệt không cho sao chép ảnh, đã tải ảnh về máy.'); }
    });
  }

  function alertable(sym) { return !!alertStore(sym); }

  // ---------- Mẫu hình mở từ trang Quét mẫu hình (localStorage vst.pattern.mark.v1, ghi bởi js/patterns-page.js) ----------
  // Mẫu vẽ trên mọi ô đang xem đúng mã ở khung Ngày; nút "Mẫu: … ×" trên thanh công cụ để bỏ. Mẫu cũ hơn 1 ngày tự hết.

  function readPattern() {
    try {
      const m = JSON.parse(localStorage.getItem(PATTERN_KEY));
      return m && SYMBOL_RE.test(m.symbol || '') && m.t > 0 && m.geo && Date.now() - m.at < 86400000 ? m : null;
    } catch (e) { return null; }
  }

  // Lần đầu vẽ một mẫu: thu / phóng để thấy trọn mẫu hình.
  function framePattern(view, symbol, tfKey) {
    renderPatternChip();
    const m = pat.mark;
    if (!m || !pat.fresh || m.symbol !== symbol || tfKey !== (m.tf === 'W' ? 'W' : 'D')) return;
    pat.fresh = false;
    const g = m.geo, ts = [m.t].concat((g.path || []).map((q) => q[0]), (g.lines || []).map((q) => q[0]), g.from ? [g.from] : []);
    const days = (Date.now() / 1000 - Math.min.apply(null, ts)) / 86400;
    view.setVisibleDays(Math.max(m.tf === 'W' ? 700 : 150, Math.round(days * 1.3)));
  }

  function renderPatternChip() {
    let b = $('pattern-chip');
    if (!b) {
      b = document.createElement('button');
      b.id = 'pattern-chip';
      b.type = 'button';
      b.className = 'fa-ind-btn';
      b.hidden = true;
      b.addEventListener('click', function () {
        pat.mark = null;
        try { localStorage.removeItem(PATTERN_KEY); } catch (e) { /* bỏ qua */ }
        rt.forEach((r) => { if (r && r.view && r.view.setPatternMark) r.view.setPatternMark(null); });
        renderPatternChip();
      });
      $('auto-btn').insertAdjacentElement('afterend', b);
    }
    const m = pat.mark && pat.mark.symbol === cur().symbol ? pat.mark : null;
    b.hidden = !m;
    if (!m) return;
    b.textContent = 'Mẫu: ' + m.label + ' ×';
    b.title = 'Bỏ hình vẽ mẫu ' + m.label + (cur().tfKey === (m.tf === 'W' ? 'W' : 'D') ? '' : ' (chỉ hiện ở khung ' + (m.tf === 'W' ? 'Tuần' : 'Ngày') + ')');
  }

  function onPatternChange() {
    const m = readPattern();
    if (!m) return;
    pat.mark = m; pat.fresh = true;
    if (cur().symbol === m.symbol) selectSymbol(m.symbol); // mã đang mở sẵn: vẽ lại ngay
  }

  // Giá vốn, cắt lỗ, chốt lời của vị thế đang nắm theo Nhật ký lệnh (VST.journalHolds) → đường mức trên biểu đồ.
  if (VST.journalHolds) VST.journalHolds.onChange(function () { syncAlertLines(); refreshBoard(); });
  function holdLines(sym) {
    const JH = VST.journalHolds, map = JH && JH.get(), p = map && map[sym];
    if (!p) return [];
    const f = (x) => x.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const out = [{ price: p.avgFee, label: 'Giá vốn ' + f(p.avgFee) + ' · ' + p.qty.toLocaleString('vi-VN') + ' CP (Nhật ký)', tone: 'accent', dash: false }];
    if (p.stop > 0) out.push({ price: p.stop, label: 'Cắt lỗ ' + f(p.stop) + ' (Nhật ký)', tone: 'down' });
    if (p.target > 0) out.push({ price: p.target, label: 'Chốt lời ' + f(p.target) + ' (Nhật ký)', tone: 'up' });
    return out;
  }

  // Đường mức cảnh báo giá (Giá ≥ / ≤ / cắt lên / cắt xuống, chưa báo) trên biểu đồ mỗi ô.
  function syncAlertLines() {
    if (!PA) return;
    const lists = {};
    rt.forEach(function (r, i) {
      if (!r || !r.view || !r.view.setAlertLines) return;
      const sym = state.cells[i].symbol, st = alertStore(sym);
      const all = st ? (lists[st.key] = lists[st.key] || readAlerts(st.key)) : [];
      r.view.setAlertLines(all.filter((a) => a.symbol === st.sym && !a.firedAt && !PA.expired(a) && PA.op(a.op).unit === 'price')
        .map((a) => ({ id: a.id, price: +a.value, line: a.line || null, label: 'Báo giá: ' + PA.describe(a).replace(st.sym + ' ', '') })).concat(holdLines(sym)));
      if (r.view.setTradeMarks) r.view.setTradeMarks(VST.journalHolds ? VST.journalHolds.fillsOf(sym) : []);
    });
  }

  function renderAlertBtn() {
    syncAlertLines();
    const btn = $('alert-btn');
    if (!btn || !PA) return;
    const st = alertStore(cur().symbol);
    const n = st ? readAlerts(st.key).filter((a) => a.symbol === st.sym && !a.firedAt && !PA.expired(a)).length : 0;
    const badge = btn.querySelector('.cmp-count');
    badge.hidden = !n;
    badge.textContent = n;
    btn.classList.toggle('active', n > 0);
  }

  // Nút gợi ý mức đỉnh / đáy 20 phiên trước cho cổ phiếu Việt Nam (như menu mã, Bảng giá), chỉ khi mức còn ở phía trước giá gần nhất.
  const lvCache = {};
  async function alertLevels(sym) {
    const box = $('alert-panel') && $('alert-panel').querySelector('.alw-lv');
    if (!box) return;
    const draw = (x) => {
      if (cur().symbol !== sym) return;
      const f2 = (v) => v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
      box.innerHTML = x ? (x.hi > x.last ? '<button type="button" class="chip" data-op="gte" data-v="' + x.hi + '">Vượt đỉnh 20 phiên ' + f2(x.hi) + '</button>' : '') +
        (x.lo < x.last ? '<button type="button" class="chip" data-op="lte" data-v="' + x.lo + '">Thủng đáy 20 phiên ' + f2(x.lo) + '</button>' : '') : '';
      box.hidden = !box.querySelector('button');
    };
    if (!(VST.universe && VST.universe.info && VST.universe.info[sym])) { draw(null); return; }
    if (lvCache[sym] && Date.now() - lvCache[sym].at < 600000) { draw(lvCache[sym]); return; }
    draw(null);
    try {
      const bars = await source.getHistory(sym, { label: 'Ngày', resolution: 'D', days: 45 });
      if (!bars || bars.length < 21) return;
      const prev = bars.slice(-21, -1);
      lvCache[sym] = { at: Date.now(), last: bars[bars.length - 1].close, hi: Math.max.apply(null, prev.map((b) => b.high)), lo: Math.min.apply(null, prev.map((b) => b.low)) };
      draw(lvCache[sym]);
    } catch (e) { /* không bắt buộc */ }
  }
  function renderAlertPanel() {
    const panel = $('alert-panel');
    if (!panel || panel.hidden) { renderAlertBtn(); return; }
    const sym = cur().symbol, st = alertStore(sym), ok = !!st;
    panel.querySelector('.alw-title').textContent = 'Cảnh báo giá ' + sym;
    panel.querySelectorAll('form select, form input, form button, .alw-until select').forEach((x) => { x.disabled = !ok; });
    alertLevels(sym);
    const mine = st ? readAlerts(st.key).filter((a) => a.symbol === st.sym) : [];
    const inp = panel.querySelector('form input'), selOp = panel.querySelector('form select');
    if (inp && selOp && PA.op(selOp.value).unit === 'price') inp.placeholder = !st || st.mkt === 'vn' ? 'Giá, nghìn đồng' : 'Giá';
    panel.querySelector('.alw-list').innerHTML = mine.length ? mine.map((a) =>
      '<li><span>' + esc(PA.describe(a).replace(st.sym + ' ', '')) + (a.firedAt ? ' <small>đã báo</small>' : PA.expired(a) ? ' <small>hết hạn</small>' : a.until ? ' <small>tới ' + PA.untilText(a) + '</small>' : '') + '</span>' +
      '<button type="button" data-alw-del="' + esc(a.id) + '" aria-label="Xóa cảnh báo" title="Xóa">×</button></li>').join('')
      : '<li class="cmp-empty">Chưa có cảnh báo cho mã này.</li>';
    // Cắt lỗ / chốt lời của vị thế theo Nhật ký lệnh: khung web cũng tự báo (js/shell-alerts.js), nêu ra để khỏi đặt trùng.
    const hm = VST.journalHolds && VST.journalHolds.get(), hp = hm && hm[sym];
    if (hp && (hp.stop > 0 || hp.target > 0)) {
      const f2 = (x) => VST.fmtPrice ? VST.fmtPrice(x) : String(x);
      panel.querySelector('.alw-list').insertAdjacentHTML('beforeend', '<li class="alw-jn"><span>Theo Nhật ký lệnh: ' +
        [hp.stop > 0 ? 'cắt lỗ ' + f2(hp.stop) : '', hp.target > 0 ? 'chốt lời ' + f2(hp.target) : ''].filter(Boolean).join(', ') + ' <small>tự báo</small></span></li>');
    }
    const NOTES = {
      vn: 'Báo một lần khi giá khớp realtime chạm điều kiện, ở bất kỳ trang nào của web đang mở (thông báo trình duyệt nếu đã bật ở tab Cảnh báo của Quant); xem, bật lại ở tab Cảnh báo.',
      cr: 'Báo một lần khi giá Binance chạm điều kiện (kiểm mỗi phút, % là thay đổi 24 giờ), ở bất kỳ trang nào của web đang mở. Dùng chung danh sách cảnh báo với trang Crypto.',
      us: 'Báo một lần khi giá chạm điều kiện (giá trễ khoảng 15 phút, kiểm 3 phút một lần), ở bất kỳ trang nào của web đang mở. Dùng chung danh sách cảnh báo với trang Thị Trường Mỹ.',
      fx: 'Báo một lần khi tỷ giá chạm điều kiện (kiểm mỗi phút), ở bất kỳ trang nào của web đang mở. Dùng chung danh sách cảnh báo với trang Forex & Vàng.',
    };
    panel.querySelector('.cmp-note').textContent = ok ? NOTES[st.mkt]
      : 'Chưa đặt được cảnh báo giá cho ' + sym + ': chỉ số, phái sinh và hàng hóa chưa có giá theo dõi nền.';
    renderAlertBtn();
  }

  function addCompare(raw) {
    let sym = canonical(String(raw || '').trim().toUpperCase());
    // Gõ tên công ty ("hoa phat") khi chữ gõ không phải mã đã biết → mã khớp, như ô thêm mã của Danh mục theo dõi.
    if (VST.universe && VST.universe.info && !VST.universe.info[sym] && !assetOf(sym) && VST.companyNames) {
      const byName = VST.companyNames.find(raw, VST.universe.info);
      if (byName) sym = byName;
    }
    // Rồi tên tài sản thế giới ("vàng" → XAUUSD, "bitcoin" → BTCUSD, "apple" → AAPL).
    if (VST.universe && VST.universe.info && !VST.universe.info[sym] && !assetOf(sym) && VST.assets && VST.assets.worldByName) {
      const w = VST.assets.worldByName(raw);
      if (w) sym = w;
    }
    const msg = $('cmp-panel').querySelector('.cmp-note');
    if (!SYMBOL_RE.test(sym)) { msg.textContent = 'Mã không hợp lệ.'; return false; }
    if (sym === cur().symbol) { msg.textContent = sym + ' là mã đang xem.'; return false; }
    if (cur().compare.indexOf(sym) >= 0) { msg.textContent = sym + ' đã có trong danh sách.'; return false; }
    if (cur().compare.length >= 3) return false;
    setCompareList(cur().compare.concat([sym]));
    return true;
  }

  function loadJson(key) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v && Array.isArray(v.list) ? v.list : null; } catch (e) { return null; }
  }

  function saveWatch() {
    try { localStorage.setItem(WL.KEY, JSON.stringify({ list: wl.list })); } catch (e) { /* bộ nhớ đầy: bỏ qua */ }
  }

  // Khối ngoại trong phiên (bảng giá SSI, cộng dồn từ đầu ngày) → cột hôm nay của chỉ báo Khối ngoại ở các ô cùng mã (tỷ đồng).
  function fxLive(q) {
    const f = q && q.foreign;
    if (!f || !(f.buyVal >= 0) || !(f.sellVal >= 0) || (!f.buyVal && !f.sellVal)) return;
    const net = Math.round((f.buyVal - f.sellVal) / 1e7) / 100;
    rt.forEach((r) => { if (r && r.view && r.view.symbol === q.symbol && r.view.setFxLive) r.view.setFxLive(net); });
  }

  // Mã nhận giá realtime SSI: cổ phiếu niêm yết (không phải chỉ số, phái sinh, tài sản thế giới).
  function isStock(s) {
    if (assetOf(s) || /^VN30F/.test(s) || /INDEX$|^VN30$|^HNX30$|^VN100$/.test(s)) return false;
    return VST.universe && VST.universe.info ? !!VST.universe.info[s] : /^[A-Z0-9]{3}$/.test(s);
  }

  function watchBoardRealtime() {
    if (!wl.feed) return;
    const syms = wl.list.filter(isStock);
    if (!syms.length) { wl.feed.watch([], null, null); return; }
    wl.feed.watch(syms, (q) => board.pushQuote(q), function () {});
  }

  function bindWatch() {
    const form = $('wl-form');
    if (!form) return;
    const input = $('wl-input'), msg = $('wl-msg');
    const say = function (text, ok) { msg.hidden = !text; msg.textContent = text || ''; msg.classList.toggle('ok', !!ok); };
    // Mục gõ → mã đã biết (mã VN, chỉ số, phái sinh, Forex, coin, CK Mỹ) hoặc '' nếu không tìm thấy.
    const resolve = function (text, byName) {
      let sym = canonical(String(text || '').trim().toUpperCase());
      const info = VST.universe && VST.universe.info;
      if (byName && info && !info[sym] && !assetOf(sym) && VST.companyNames) { const n = VST.companyNames.find(text, info); if (n) sym = n; }
      if (byName && info && !info[sym] && !assetOf(sym) && VST.assets && VST.assets.worldByName) { const w = VST.assets.worldByName(text); if (w) sym = w; }
      const known = !info || info[sym] || assetOf(sym) || /^VN30F/.test(sym) ||
        (cfg.priceboard.allIndices || cfg.priceboard.indices).some((ix) => ix.symbol === sym);
      return known ? sym : '';
    };
    const copyBtn = $('wl-copy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      const text = WL.copyText(wl.list);
      if (!text) { say('Danh mục đang trống.'); return; }
      const done = function () { say('Đã sao chép ' + wl.list.length + ' mã. Dán vào ô thêm mã trên máy khác để thêm cả danh sách.', true); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { input.value = text; input.select(); say('Trình duyệt chặn sao chép: danh sách đã nằm trong ô, bấm Ctrl+C để chép.', true); });
      else { input.value = text; input.select(); say('Danh sách đã nằm trong ô, bấm Ctrl+C để chép.', true); }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      wl.list = WL.clean(loadJson(WL.KEY), cfg.boardSymbols); // đọc lại: trang khác có thể vừa sửa danh mục
      // Dán cả danh sách ("HPG, FPT, VNM"): thêm mọi mã tìm thấy lên đầu, giữ thứ tự đã dán.
      const parts = WL.splitInput(input.value, (w) => !!resolve(w, false));
      if (parts) {
        const bad = [], syms = [];
        parts.forEach(function (p) { const s = resolve(p, true); if (s) syms.push(s); else bad.push(p.toUpperCase()); });
        const r = WL.addMany(wl.list, syms);
        const out = [];
        if (r.added.length) out.push('Đã thêm ' + r.added.length + ' mã.');
        if (r.skipped) out.push(r.skipped + ' mã đã có sẵn.');
        if (r.full) out.push(r.full + ' mã chưa thêm được vì danh mục tối đa ' + WL.MAX + ' mã.');
        if (bad.length) out.push('Không tìm thấy: ' + bad.slice(0, 8).join(', ') + (bad.length > 8 ? '…' : '') + '.');
        say(out.join(' ') || 'Không có mã hợp lệ để thêm.', !!r.added.length && !bad.length && !r.full);
        if (!r.added.length) return;
        wl.list = r.list;
        input.value = '';
        saveWatch();
        refreshBoard();
        watchBoardRealtime();
        return;
      }
      let sym = canonical(String(input.value || '').trim().toUpperCase());
      // Gõ tên công ty ("hoa phat") → mã khớp (VST.companyNames), khi chữ gõ không phải mã đã biết.
      if (VST.universe && VST.universe.info && !VST.universe.info[sym] && !assetOf(sym) && VST.companyNames) {
        const byName = VST.companyNames.find(input.value, VST.universe.info);
        if (byName) sym = byName;
      }
      // Rồi tên tài sản thế giới: "apple" → AAPL, "bitcoin" → BTCUSD, "vàng" → XAUUSD.
      if (VST.universe && VST.universe.info && !VST.universe.info[sym] && !assetOf(sym) && VST.assets && VST.assets.worldByName) {
        const w = VST.assets.worldByName(input.value);
        if (w) sym = w;
      }
      const known = !VST.universe || !VST.universe.info || VST.universe.info[sym] || assetOf(sym) || /^VN30F/.test(sym) ||
        (cfg.priceboard.allIndices || cfg.priceboard.indices).some((ix) => ix.symbol === sym);
      const r = known ? WL.add(wl.list, sym) : { list: wl.list, error: 'Không tìm thấy mã ' + sym + '.' };
      say(r.error || '');
      if (r.error) return;
      wl.list = r.list;
      input.value = '';
      saveWatch();
      refreshBoard();
      watchBoardRealtime();
    });
    input.addEventListener('input', function () { msg.hidden = true; });
  }

  // Thêm mã ô đang chọn vào danh mục theo dõi (Alt+W); cặp mã "A/B" không thêm được.
  function watchCurrent() {
    const toast = (m) => { if (VST.shell && VST.shell.toast) VST.shell.toast(m); };
    const sym = cur().symbol;
    if (spreadOf(sym)) { toast('Không thêm cặp mã ' + sym + ' vào danh mục theo dõi.'); return; }
    if (wl.list.indexOf(sym) >= 0) { toast(shown(sym) + ' đã có trong danh mục theo dõi.'); return; }
    const r = WL.add(wl.list, sym);
    if (r.error) { toast(r.error); return; }
    wl.list = r.list;
    saveWatch();
    refreshBoard();
    watchBoardRealtime();
    toast('Đã thêm ' + shown(sym) + ' vào danh mục theo dõi.');
  }

  function removeWatch(sym) {
    const before = WL.clean(loadJson(WL.KEY), cfg.boardSymbols); // đọc lại: trang khác có thể vừa sửa danh mục
    const at = before.indexOf(sym);
    wl.list = WL.remove(before, sym);
    saveWatch();
    // Danh mục dùng chung với Bảng giá: bỏ nhầm thì bấm Hoàn tác để đưa mã về chỗ cũ.
    const msg = $('wl-msg');
    if (msg && at >= 0) {
      msg.hidden = false; msg.classList.add('ok'); msg.textContent = 'Đã bỏ ' + sym + ' khỏi danh mục. ';
      const undo = document.createElement('button');
      undo.type = 'button'; undo.className = 'wl-undo'; undo.textContent = 'Hoàn tác';
      undo.addEventListener('click', function () {
        const cur = WL.clean(loadJson(WL.KEY), cfg.boardSymbols);
        // Trong lúc chờ, danh mục có thể đã đủ mã (thêm ở trang khác): không thêm để khỏi đẩy mã cuối ra ngoài.
        if (cur.indexOf(sym) < 0 && cur.length >= WL.MAX) { msg.textContent = 'Danh mục đã đủ ' + WL.MAX + ' mã, chưa đưa ' + sym + ' lại được.'; return; }
        if (cur.indexOf(sym) < 0) { cur.splice(Math.min(at, cur.length), 0, sym); wl.list = cur; saveWatch(); refreshBoard(); watchBoardRealtime(); }
        msg.hidden = true;
      });
      msg.appendChild(undo);
    }
    const tr = $('board-body').querySelector('tr[data-symbol="' + sym + '"]');
    if (tr) tr.remove();
    refreshBoard(); // lượt tải đang chạy (danh mục cũ) bị bỏ qua
    watchBoardRealtime();
  }

  // Số mã trong danh mục; gần đủ giới hạn thì ghi cả giới hạn (vd. 95/100).
  function renderWatchCount() {
    const el = $('wl-count');
    if (!el) return;
    const n = wl.list.length;
    el.textContent = n ? '(' + n + (n >= WL.MAX - 10 ? '/' + WL.MAX : '') + ')' : '';
    el.title = n + ' mã, tối đa ' + WL.MAX + ' mã';
  }

  async function refreshBoard() {
    renderWatchCount();
    try {
      const syms = wl.list.slice();
      const errors = await board.refresh(syms);
      // Giá realtime đã nhận mới hơn nến ngày vừa tải → giữ lại.
      if (wl.feed) syms.forEach((x) => { if (wl.feed.last[x]) board.pushQuote(wl.feed.last[x]); });
      if (syms.length && errors.length === syms.length) {
        showNotice('Không tải được bảng giá. ' + messageOf(errors[0]));
        return false;
      }
      if (errors.length) {
        showNotice('Không tải được ' + errors.length + ' mã trong bảng giá: ' +
          errors.map((e) => e.symbol).join(', ') + '.');
        return 'partial';
      }
      return true;
    } catch (err) {
      showNotice(messageOf(err));
      return false;
    }
  }

  async function refreshAll() {
    if (state.refreshing) return;
    state.refreshing = true;
    setStatus('loading', 'Đang cập nhật…');
    const first = state.lastRefresh === 0;
    const loads = [];
    for (let i = 0; i < state.layout; i++) loads.push(loadChart(i, !first));
    const results = await Promise.all(loads.concat([refreshBoard()]));
    analysis.refresh(); // chỉ tải khi khung Phân tích đang mở và kết quả đã cũ
    snow.refresh();
    state.lastRefresh = Date.now();
    state.refreshing = false;
    const ok = results.every((r) => r !== false);
    if (results.every((r) => r === true)) hideNotice();
    const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    setStatus(ok ? 'ok' : 'error', (ok ? 'Cập nhật ' : 'Lỗi lúc ') + time);
  }

  function tick() {
    if (document.hidden) return; // không gọi API khi tab bị ẩn
    refreshAll();
  }

  // ---------- Thông báo ----------

  function renderClock() {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    $('clock').textContent = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' (UTC+7)';
  }

  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  function hideNotice() { $('notice').hidden = true; }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  // ---------- Lưu tùy chọn (trên trình duyệt này; chỉ báo, kiểu biểu đồ, thang giá, giao diện còn theo tài khoản: js/chart-prefs.js) ----------

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs() {
    const c = cur();
    try {
      // Các trường gốc = ô đang chọn (tương thích bản 1 biểu đồ); cells = mọi ô.
      localStorage.setItem(STORE_KEY, JSON.stringify({
        symbol: c.symbol, tfKey: c.tfKey, range: c.range, studies: c.studies,
        chartType: c.chartType, scale: c.scale,
        recent: state.recent, sideTab: state.sideTab, sideCollapsed: state.sideCollapsed,
        layout: state.layout, active: state.active, cells: state.cells, syncSym: state.syncSym, syncTf: state.syncTf, syncTime: state.syncTime,
        legendNarrow: state.legendNarrow || undefined,
      }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
    if (CP) CP.touch(); // chỉ báo, giao diện vừa đổi thì gửi lên tài khoản
  }
});
