// Đồ thị kỹ thuật (dashboard.html, chạy trong khung index.html), bố cục kiểu TradingView: tab mã vừa xem, thanh công cụ, công cụ vẽ dọc,
// biểu đồ ở giữa, nút khoảng thời gian (1 ngày … 5 năm) phía dưới; cột phải chọn bằng dải biểu tượng: Theo dõi (danh mục theo dõi +
// chi tiết mã/sổ lệnh realtime), Phân tích (hội chẩn 6 vai trò, js/analysis-pane.js), Thảo luận, Tin tức.
// Khởi tạo, gắn sự kiện giao diện và tự làm mới.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.prefs.v1';
  const MAX_RECENT = 6;
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;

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
    ['candle_solid', 'Nến'], ['candle_stroke', 'Nến rỗng'], ['heikin_ashi', 'Heikin Ashi'], ['ohlc', 'Thanh OHLC'], ['area', 'Vùng'],
  ];

  // Đổi nguồn dữ liệu tại đây. Cổ phiếu VN: VNDirect; vàng, tiền số, ngoại hối: Binance.
  const source = new VST.MarketRouter(
    new VST.VndirectSource({ batchSize: cfg.batchSize }),
    new VST.BinanceSource(cfg.globalAssets));

  // Tra tài sản thế giới theo mã hoặc tên gọi tắt (BTC, GOLD, VANG…).
  const globalAssets = {};
  cfg.globalAssets.forEach(function (a) {
    globalAssets[a.symbol] = a;
    (a.aliases || []).forEach(function (k) { globalAssets[k] = a; });
  });
  const canonical = (s) => (globalAssets[s] ? globalAssets[s].symbol : s);
  // Hợp đồng tương lai VN30 (dữ liệu nến VNDirect như cổ phiếu, giá theo điểm; không có sổ lệnh SSI theo mã này).
  const derivatives = {};
  cfg.derivatives.contracts.forEach(function (c) { derivatives[c.symbol] = c; });

  const prefs = loadPrefs();
  // Cho phép mở thẳng một mã: dashboard.html?symbol=HPG (ví dụ từ trang RRG, Bảng giá).
  const urlParams = new URLSearchParams(location.search);
  const urlSymbol = (urlParams.get('symbol') || '').trim().toUpperCase();
  const SIDE_TABS = ['watch', 'analysis', 'fund', 'chat', 'news'];
  const state = {
    symbol: canonical(SYMBOL_RE.test(urlSymbol) ? urlSymbol : (prefs.symbol || cfg.defaultSymbol)),
    tfKey: cfg.timeframes[prefs.tfKey] ? prefs.tfKey : cfg.defaultTimeframe,
    range: RANGES.some((r) => r.key === prefs.range) ? prefs.range : null,
    // Chỉ báo đang dùng (danh sách instance của js/chart-studies.js). Lần đầu: lấy từ cấu hình bật/tắt cũ (prefs.indicators).
    studies: Array.isArray(prefs.studies) ? VST.chartStudies.normalizeList(prefs.studies) : null,
    chartType: CHART_TYPES.some((t) => t[0] === prefs.chartType) ? prefs.chartType : 'candle_solid',
    scale: ['normal', 'logarithm', 'percentage'].indexOf(prefs.scale) >= 0 ? prefs.scale : 'normal',
    recent: Array.isArray(prefs.recent) ? prefs.recent.filter((s) => SYMBOL_RE.test(s)).slice(0, MAX_RECENT) : [],
    // dashboard.html?symbol=HPG&tab=analysis mở thẳng khung Phân tích (ô tìm nhanh, link trang Phân tích mã cũ).
    sideTab: SIDE_TABS.indexOf(urlParams.get('tab')) >= 0 ? urlParams.get('tab')
      : SIDE_TABS.indexOf(prefs.sideTab) >= 0 ? prefs.sideTab : 'watch',
    loadToken: 0,
    refreshing: false,
    lastRefresh: 0,
  };

  let chart = null;
  if (window.klinecharts) {
    chart = new VST.ChartView({ main: $('chart-main'), legend: $('legend'), tools: $('draw-tools'), autoBtn: $('auto-btn') }, {
      valueMarks: true,
      onStudiesChange: function (list) { state.studies = list; savePrefs(); },
    });
  } else {
    showNotice('Không tải được thư viện biểu đồ. Kiểm tra kết nối Internet rồi tải lại trang.');
  }

  const board = new VST.PriceBoard($('board-body'), source, selectSymbol);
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
    decimals: (s) => (globalAssets[s] ? globalAssets[s].decimals : 2),
  });
  // Bông tuyết điểm cơ bản (tab Cơ bản, js/snowflake-view.js): admin dùng bộ FiinPro đã lưu, tài khoản khác bản miễn phí.
  const snow = new VST.SnowflakeView($('fund-snow'), {
    lazy: true,
    admin: !!(ctx.profile && ctx.profile.role === 'admin'),
    priceOf: (s) => (state.lastClose && state.lastClose.symbol === s ? state.lastClose.c : null),
  });
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'dashboard');

  buildControls();
  selectSymbol(state.symbol);
  // Khung ứng dụng (js/shell.js) gọi để đổi mã khi đã mở sẵn dashboard, không tải lại trang.
  VST.dashboard = {
    // tab: mở luôn khung bên phải này ('analysis', 'news'…), ví dụ từ ô tìm nhanh.
    selectSymbol: function (s, tab) {
      s = canonical(String(s || '').toUpperCase());
      if (SIDE_TABS.indexOf(tab) >= 0 && tab !== state.sideTab) {
        state.sideTab = tab;
        renderSideTab();
      }
      if (SYMBOL_RE.test(s) && s !== state.symbol) selectSymbol(s);
      else savePrefs();
    },
  };
  setInterval(tick, cfg.refreshMs);
  setInterval(renderClock, 1000);
  renderClock();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - state.lastRefresh >= cfg.refreshMs) refreshAll();
  });
  window.addEventListener('online', refreshAll);

  // ---------- Giao diện ----------

  function buildControls() {
    $('symbol-list').innerHTML = cfg.boardSymbols.map((s) => '<option value="' + s + '">').join('') +
      cfg.globalAssets.map((a) => '<option value="' + a.symbol + '" label="' + esc(a.name) + '">').join('') +
      cfg.derivatives.contracts.map((c) => '<option value="' + c.symbol + '" label="' + esc(c.name) + '">').join('');
    $('symbol-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = canonical($('symbol-input').value.trim().toUpperCase().replace(/[\s/]/g, ''));
      if (!v) return;
      $('symbol-input').blur();
      selectSymbol(v);
    });

    // Nền tối (mặc định) / trắng kiểu TradingView cho cả trang: lưu vst.chart.bg, js/theme.js đặt html.chart-light
    // và data-theme-fixed="light" trước khi vẽ. Màu biểu đồ đọc lúc nạp chart.js nên tải lại trang (giữ mã đang xem).
    const chartLight = document.documentElement.classList.contains('chart-light');
    $('chart-bg-btn').textContent = chartLight ? 'Nền tối' : 'Nền trắng';
    $('chart-bg-btn').addEventListener('click', function () {
      try { localStorage.setItem('vst.chart.bg', chartLight ? 'dark' : 'light'); } catch (e) { return; }
      savePrefs();
      const u = new URL(window.location.href);
      u.searchParams.set('symbol', state.symbol);
      window.location.replace(u.href);
    });

    // Mở khung Phân tích (hội chẩn 6 vai trò) ở cột phải cho mã đang xem; trên điện thoại cuộn tới khung.
    $('analysis-btn').addEventListener('click', function () {
      state.sideTab = 'analysis';
      savePrefs();
      renderSideTab();
      if (window.innerWidth < 768) $('side-tabs').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('recent-tabs').addEventListener('click', function (e) {
      const close = e.target.closest('button[data-close]');
      if (close) {
        state.recent = state.recent.filter((s) => s !== close.dataset.close);
        savePrefs();
        renderRecent();
        return;
      }
      const b = e.target.closest('button[data-symbol]');
      if (b && b.dataset.symbol !== state.symbol) selectSymbol(b.dataset.symbol);
    });

    const assetGroup = $('asset-group');
    assetGroup.innerHTML = cfg.globalAssets.map((a) =>
      '<button type="button" data-symbol="' + a.symbol + '" title="' + esc(a.name) + '">' + esc(a.label) + '</button>').join('') +
      cfg.derivatives.contracts.slice(0, 1).map((c) =>
        '<button type="button" data-symbol="' + c.symbol + '" title="' + esc(c.name) + '">' + esc(c.symbol) + '</button>').join('');
    assetGroup.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-symbol]');
      if (b && b.dataset.symbol !== state.symbol) selectSymbol(b.dataset.symbol);
    });
    // Nhóm tài sản cuộn ngang khi hẹp: mép phải mờ dần nếu còn nút bị khuất.
    const assetFade = function () {
      assetGroup.classList.toggle('can-r', assetGroup.scrollLeft < assetGroup.scrollWidth - assetGroup.clientWidth - 2);
    };
    assetGroup.addEventListener('scroll', assetFade, { passive: true });
    window.addEventListener('resize', assetFade);
    assetFade();

    const tfGroup = $('tf-group');
    tfGroup.innerHTML = Object.keys(cfg.timeframes).map((k) =>
      '<button type="button" data-tf="' + k + '" title="' + cfg.timeframes[k].label + '">' + (cfg.timeframes[k].short || cfg.timeframes[k].label) + '</button>').join('');
    tfGroup.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-tf]');
      if (!btn || btn.dataset.tf === state.tfKey) return;
      state.tfKey = btn.dataset.tf;
      state.range = null;
      savePrefs();
      renderTf();
      loadChart(false);
    });

    $('range-group').innerHTML = RANGES.map((r) =>
      '<button type="button" data-range="' + r.key + '">' + r.label + '</button>').join('');
    $('range-group').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-range]');
      if (!b) return;
      const r = RANGES.find((x) => x.key === b.dataset.range);
      state.range = r.key;
      savePrefs();
      if (r.tf !== state.tfKey) {
        state.tfKey = r.tf;
        renderTf();
        loadChart(false);
      } else {
        renderTf();
        if (chart) chart.setVisibleDays(rangeDays(r));
      }
    });
    renderTf();

    // Chỉ báo, kiểu biểu đồ, thang giá, chụp ảnh, toàn màn hình (xem js/chart.js).
    if (chart) {
      if (state.studies) chart.setStudies(state.studies);
      else { chart.setIndicators(Object.assign({}, cfg.defaultIndicators, prefs.indicators)); state.studies = chart.getStudies(); }
      chart.setChartType(state.chartType);
      chart.setScale(state.scale);
    }
    $('ind-btn').addEventListener('click', function () { if (chart) chart.openStudyPicker(); });
    $('auto-btn').addEventListener('click', function () { if (chart) chart.openAutoPanel($('auto-btn')); });
    const typeSel = $('chart-type');
    typeSel.innerHTML = CHART_TYPES.map((t) => '<option value="' + t[0] + '">' + t[1] + '</option>').join('');
    typeSel.value = state.chartType;
    typeSel.addEventListener('change', function () {
      state.chartType = typeSel.value;
      savePrefs();
      if (chart) chart.setChartType(state.chartType);
    });
    const renderScale = () => document.querySelectorAll('#scale-group button[data-scale]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.scale === state.scale);
      b.classList.toggle('active', b.dataset.scale === state.scale);
    });
    $('scale-group').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b || !chart) return;
      if (b.dataset.act === 'reset') { chart.resetView(); return; }
      // Bấm lại thang đang bật thì về thang thường.
      state.scale = state.scale === b.dataset.scale ? 'normal' : b.dataset.scale;
      savePrefs();
      chart.setScale(state.scale);
      renderScale();
    });
    renderScale();
    $('shot-btn').addEventListener('click', function () { if (chart) chart.screenshot(); });
    const fullBtn = $('full-btn');
    const chartBox = document.querySelector('.fa-main');
    if (!chartBox.requestFullscreen) fullBtn.hidden = true;
    fullBtn.addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else chartBox.requestFullscreen().catch(function () { /* trình duyệt không cho */ });
    });
    document.addEventListener('fullscreenchange', function () {
      const on = document.fullscreenElement === chartBox;
      fullBtn.textContent = on ? 'Thoát toàn màn hình' : 'Toàn màn hình';
      fullBtn.setAttribute('aria-pressed', on);
      if (chart) setTimeout(function () { chart.resize(); }, 50);
    });

    $('notice-close').addEventListener('click', hideNotice);

    $('side-tabs').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      state.sideTab = b.dataset.tab;
      savePrefs();
      renderSideTab();
    });
    renderSideTab();
  }

  function renderSideTab() {
    $('side-tabs').querySelectorAll('button[data-tab]').forEach(function (b) {
      const on = b.dataset.tab === state.sideTab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
    $('pane-watch').hidden = state.sideTab !== 'watch';
    $('pane-analysis').hidden = state.sideTab !== 'analysis';
    $('pane-fund').hidden = state.sideTab !== 'fund';
    $('pane-chat').hidden = state.sideTab !== 'chat';
    $('pane-news').hidden = state.sideTab !== 'news';
    chat.setVisible(state.sideTab === 'chat');
    news.setVisible(state.sideTab === 'news');
    analysis.setVisible(state.sideTab === 'analysis');
    snow.setVisible(state.sideTab === 'fund');
    $('analysis-btn').classList.toggle('active', state.sideTab === 'analysis');
  }

  function renderTf() {
    const mark = (sel, on) => document.querySelectorAll(sel).forEach(function (b) {
      b.classList.toggle('active', on(b));
      b.setAttribute('aria-pressed', on(b));
    });
    mark('#tf-group button', (b) => b.dataset.tf === state.tfKey);
    mark('#range-group button', (b) => b.dataset.range === state.range);
    $('chart-tf').textContent = cfg.timeframes[state.tfKey].label;
    renderRecent();
  }

  function renderRecent() {
    const tf = cfg.timeframes[state.tfKey];
    $('recent-tabs').innerHTML = state.recent.map((s) => {
      const on = s === state.symbol;
      return '<span class="fa-tab' + (on ? ' active' : '') + '">' +
        '<button type="button" data-symbol="' + s + '" aria-pressed="' + on + '">' + s +
          (on ? ' <small>(' + esc(tf.label) + ')</small>' : '') + '</button>' +
        '<button type="button" class="fa-tab-x" data-close="' + s + '" aria-label="Đóng tab ' + s + '">×</button></span>';
    }).join('');
  }

  function selectSymbol(symbol) {
    const asset = globalAssets[symbol] || null;
    const deriv = derivatives[symbol] || null;
    state.symbol = symbol;
    state.recent = [symbol].concat(state.recent.filter((s) => s !== symbol)).slice(0, MAX_RECENT);
    $('symbol-input').value = '';
    $('symbol-input').placeholder = symbol;
    $('chart-title').textContent = symbol;
    $('chart-name').textContent = asset ? asset.name : deriv ? deriv.name : '';
    document.title = symbol + ' · ThảoChi Stock';
    $('asset-group').querySelectorAll('button[data-symbol]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.symbol === symbol);
      b.setAttribute('aria-pressed', b.dataset.symbol === symbol);
    });
    board.setActive(symbol);
    if (chart) chart.setPrecision(asset ? asset.decimals : 2);
    book.reset(symbol, asset ? asset.decimals : 2);
    if (asset || deriv) {
      // Sổ lệnh realtime chỉ có cho cổ phiếu VN (bảng giá SSI).
      feed.pause();
      book.setUnavailable((deriv ? 'Chưa có sổ lệnh phái sinh' : 'Không có sổ lệnh') + ' · giá theo nến gần nhất');
    } else {
      feed.watch(symbol, (q) => book.push(q), (s) => book.setStatus(s));
      loadTape(symbol);
    }
    chat.setSymbol(symbol);
    news.setSymbol(symbol, asset ? asset.news : deriv ? ['phái sinh', 'VN30F', 'hợp đồng tương lai'] : null,
      asset ? asset.label : symbol);
    analysis.setSymbol(symbol);
    snow.setSymbol(symbol);
    savePrefs();
    renderRecent();
    if (state.lastRefresh === 0) refreshAll();
    else loadChart(false);
    if (window.innerWidth < 768) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Dữ liệu ----------

  // Lịch sử khớp lệnh từ đầu phiên cho sổ lệnh: lịch sử khớp từng lệnh (TradeHistorySource) nếu trình duyệt lấy được,
  // không thì gộp theo phút từ nến 1 phút của phiên gần nhất (VST.overview.barTrades, phía mua/bán ước tính).
  async function loadTape(symbol) {
    if (cfg.priceboard.indices.some((ix) => ix.symbol === symbol)) return;
    const ov = VST.overview;
    const icfg = cfg.overview.intraday;
    const now = Math.floor(Date.now() / 1000);
    let bars = [];
    try { bars = await source.getHistoryRange(symbol, now - icfg.days * 86400, now, icfg.resolution); } catch (e) { return; }
    if (state.symbol !== symbol || !bars.length) return;
    const last = bars[bars.length - 1];
    const day = ov.dateKey(last.time);
    const sess = ov.sessionBars(bars, last.time);
    if (!sess.length) return;
    const prev = bars.filter((b) => ov.dateKey(b.time) < day).pop();
    try {
      const ticks = (await tapeSrc.getDay(symbol, last.time)).filter((t) => t.side && ov.dateKey(t.time) === day);
      if (state.symbol !== symbol) return;
      if (ticks.length) {
        // Nguồn chưa phủ tới đầu phiên → phần trước lệnh đầu tiên gộp theo phút từ nến 1 phút.
        const filled = ov.fillTicks(ticks, sess, prev ? prev.close : null);
        book.setHistory(symbol, { kind: 'ticks', day: day, trades: filled.trades, from: filled.from,
          until: ov.dateKey(now) === day ? now : Infinity });
        return;
      }
    } catch (e) { /* lùi về nến phút */ }
    if (state.symbol !== symbol) return;
    book.setHistory(symbol, { kind: 'bars', day: day, trades: ov.barTrades(sess, prev ? prev.close : null),
      until: sess[sess.length - 1].time + 60 });
  }

  // keepView = true khi tự làm mới, để không mất vị trí người dùng đang xem.
  async function loadChart(keepView) {
    if (!chart) return;
    const token = ++state.loadToken;
    const symbol = state.symbol;
    const tf = cfg.timeframes[state.tfKey];
    if (!keepView) $('chart-loading').hidden = false;
    try {
      const bars = await source.getHistory(symbol, tf);
      if (token !== state.loadToken) return; // đã có yêu cầu mới hơn
      chart.setData(symbol, bars, tf, keepView);
      if (bars.length) {
        state.lastClose = { symbol: symbol, c: bars[bars.length - 1].c };
        snow.rerender(); // bản FiinPro: P/E, P/B theo giá mới
      }
      const r = RANGES.find((x) => x.key === state.range);
      if (!keepView && r && r.tf === state.tfKey) chart.setVisibleDays(rangeDays(r));
      // Nến ngày cho sổ lệnh hiện giá tham khảo khi chưa có dữ liệu realtime.
      if (tf.resolution === 'D' && !tf.aggregate) book.setFallback(symbol, bars);
      return true;
    } catch (err) {
      if (token !== state.loadToken) return;
      showNotice(messageOf(err));
      return false;
    } finally {
      if (token === state.loadToken) $('chart-loading').hidden = true;
    }
  }

  async function refreshBoard() {
    try {
      const errors = await board.refresh(cfg.boardSymbols);
      if (errors.length === cfg.boardSymbols.length) {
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
    const results = await Promise.all([loadChart(!first), refreshBoard()]);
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

  // ---------- Lưu tùy chọn (chỉ trên trình duyệt này) ----------

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        symbol: state.symbol, tfKey: state.tfKey, range: state.range, studies: state.studies,
        chartType: state.chartType, scale: state.scale,
        recent: state.recent, sideTab: state.sideTab,
      }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
