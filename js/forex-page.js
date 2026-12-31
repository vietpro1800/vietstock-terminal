// Trang Forex & Vàng: dải chỉ số (DXY, EUR/USD, USD/JPY, GBP/USD, vàng, USD/VND), bảng tỷ giá theo nhóm, sức mạnh tiền tệ,
// bản đồ nhiệt tỷ giá chéo, tương quan 60 phiên, phiên giao dịch, vàng (thế giới quy đổi + trong nước), lãi suất NHTW,
// lịch kinh tế tuần, công cụ khối lượng lệnh / quy đổi, tin tức.
// Hàm thuần ở js/forex.js (VST.forex) và js/macro.js (VST.macro); dữ liệu qua VST.FxSource, VST.MacroSource, VST.NewsSource (data.js).
VST.auth.guard().then(function (ctx) {

  // Nút "?" giải thích từng khối (js/help-tips.js).
  if (VST.helpTips) VST.helpTips.mount({
    'fxp-table-title': 'Tỷ giá = số đơn vị đồng thứ hai đổi được 1 đơn vị đồng thứ nhất (EUR/USD 1,08 nghĩa là 1 EUR đổi 1,08 USD). Cột % so với tỷ giá tham chiếu ECB của phiên 1 ngày, 1 tuần, 1 tháng, 1 năm trước. Bấm một dòng để xem chi tiết cặp, bấm ☆ để thêm vào nhóm Theo dõi.',
    'fxp-str-title': 'Mỗi đồng tiền chính được chấm bằng trung bình % thay đổi so với 7 đồng chính còn lại. Số dương là đồng tiền đang mạnh lên, số âm là đang yếu đi.',
    'fxp-ses-title': 'Giờ mở cửa của 4 phiên Sydney, Tokyo, London, New York, đổi sang giờ Việt Nam (đã tính giờ mùa hè). Lúc hai phiên chồng nhau, nhất là London và New York, tỷ giá thường biến động mạnh nhất.',
    'fxp-heat-title': 'Mỗi ô là % thay đổi của cặp tiền tạo bởi đồng tiền ở hàng và đồng tiền ở cột. Xanh là tăng, đỏ là giảm; nhìn theo hàng để thấy đồng tiền nào mạnh hay yếu trên diện rộng.',
    'fxp-corr-title': 'Hệ số tương quan của lợi suất hằng ngày trong 60 phiên, từ −1 đến 1. Gần 1 là hai cặp hay đi cùng chiều, gần −1 là hay đi ngược chiều, gần 0 là ít liên quan.',
    'fxp-gold-title': 'Giá vàng thế giới quy đổi ra đồng/lượng (1 lượng = 37,5 g) theo tỷ giá Vietcombank, đặt cạnh giá vàng trong nước của PNJ. Chênh lệch = giá trong nước trừ giá thế giới quy đổi.',
    'fxp-rates-title': 'Lãi suất điều hành của các ngân hàng trung ương (số liệu BIS) và các buổi họp Fed, ECB sắp tới. Chênh lãi suất giữa hai đồng tiền ảnh hưởng tới lãi hay lỗ khi giữ vị thế qua đêm (carry trade).',
    'fxp-cot-title': 'Các quỹ đầu cơ lớn ở Mỹ đang giữ bao nhiêu hợp đồng tương lai đặt cửa tăng (mua) và giảm (bán khống), theo báo cáo COT hằng tuần của CFTC. Bấm một dòng để xem 3 năm gần đây của tài sản đó.',
    'fxp-metal-title': 'Tỷ lệ vàng / bạc là số ounce bạc đổi được một ounce vàng. Tỷ lệ cao nghĩa là bạc rẻ so với vàng. Bảng dưới so giá bốn kim loại quý, bấm một dòng để mở đồ thị.',
    'fxp-range-title': 'Mỗi cặp đổi trung bình bao nhiêu pip một ngày trong 20 phiên, và đang mạnh hay lặng hơn thường ngày của chính nó trong một năm. Bấm một dòng để xem chi tiết cặp.',
    'fxp-cal-title': 'Sự kiện kinh tế trong tuần của 8 đồng tiền chính, từ 2 sao, theo giờ Việt Nam. Sự kiện 3 sao dễ làm tỷ giá biến động mạnh; so số Thực tế với Dự báo để biết kết quả tốt hay xấu hơn kỳ vọng.',
    'fxp-calc-title': 'Khối lượng lệnh: tính số lô theo vốn, % rủi ro chấp nhận và khoảng cắt lỗ tính bằng pip (1 lô chuẩn = 100.000 đơn vị tiền tệ, vàng = 100 ounce). Quy đổi tiền tệ theo tỷ giá hiện tại. Cảnh báo giá chỉ chạy khi trang đang mở.',
    'fxp-news-title': 'Tin có nhắc tới ngoại hối, tỷ giá và vàng, lấy từ các báo tài chính tổng hợp.',
  });
  const F = VST.forex;
  const mc = VST.macro;
  const esc = VST.escapeHtml || function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  const $ = (id) => document.getElementById(id);
  const DAY = 86400000;
  const STORE_KEY = 'vst.forex.v1';
  const src = new VST.FxSource();
  const macroSrc = VST.MacroSource ? new VST.MacroSource() : null;
  const newsSrc = new VST.NewsSource();
  const NEWS_KW = ['tỷ giá', 'USD', 'đô la', 'Fed', 'euro', 'yên', 'bảng Anh', 'nhân dân tệ', 'giá vàng', 'vàng thế giới', 'vàng miếng',
    'vàng nhẫn', 'DXY', 'ngoại hối', 'lãi suất'];
  const newsMatch = VST.news.matcher(null, NEWS_KW);
  const mcfg = (VST.config && VST.config.macro) || {};
  // Lãi suất điều hành (BIS): mã khu vực → ngân hàng, đồng tiền.
  const BANKS = [
    { area: 'US', bank: 'Fed', cur: 'USD', name: 'Mỹ' },
    { area: 'XM', bank: 'ECB', cur: 'EUR', name: 'Khu vực Euro' },
    { area: 'GB', bank: 'BoE', cur: 'GBP', name: 'Anh' },
    { area: 'JP', bank: 'BoJ', cur: 'JPY', name: 'Nhật Bản' },
    { area: 'CH', bank: 'SNB', cur: 'CHF', name: 'Thụy Sĩ' },
    { area: 'AU', bank: 'RBA', cur: 'AUD', name: 'Úc' },
    { area: 'CA', bank: 'BoC', cur: 'CAD', name: 'Canada' },
    { area: 'NZ', bank: 'RBNZ', cur: 'NZD', name: 'New Zealand' },
    { area: 'CN', bank: 'PBoC', cur: 'CNY', name: 'Trung Quốc' },
  ];
  const PRICE_TILES = ['DXY', 'EURUSD', 'USDJPY', 'GBPUSD', 'XAUUSD', 'USDVND'].map((x) => 'gia-' + x.toLowerCase()); // ô giá của lưới (js/forex-tiles.js)
  const CORR_PAIRS = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD', 'XAUUSD'];
  const CALC_PAIRS = F.PAIRS.concat(['XAUUSD']);
  const CONV_CCY = ['USD', 'VND', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY', 'HKD', 'SGD', 'KRW', 'THB', 'INR', 'IDR',
    'MYR', 'PHP', 'MXN', 'TRY', 'ZAR', 'BRL', 'SEK', 'NOK', 'DKK', 'PLN', 'XAU'];
  const REFRESH = { live: 60000, ecb: 3 * 3600000, gold: 3 * 3600000, vcb: 20 * 60000, vnGold: 10 * 60000, cal: 30 * 60000, bis: 12 * 3600000, news: 15 * 60000 };
  const BLOCK_LABEL = { live: 'tỷ giá trực tiếp', ecb: 'lịch sử tỷ giá', gold: 'giá vàng thế giới', vcb: 'tỷ giá Vietcombank',
    vnGold: 'giá vàng trong nước', cal: 'lịch kinh tế', bis: 'lãi suất', news: 'tin tức' };

  let wall = null; // lưới ô (js/wall.js), dựng ở cuối hàm này
  const prefs = loadPrefs();
  const state = {
    live: null,        // { rates, at, src }
    goldTick: null,    // { price, chg, … }
    goldPts: null,     // [[ms, giá]]
    ecbSeries: null,   // chuỗi ECB gốc
    series: null,      // ECB + vàng
    vcb: null,         // { buy, sell, time }
    vnGold: null,
    vnGoldErr: '',
    events: [],
    calErr: '',
    bis: null,
    group: prefs.group === 'watch' || F.GROUPS.some((g) => g.id === prefs.group) ? prefs.group : 'major',
    // Danh mục theo dõi cặp tiền (nhóm "★ Theo dõi"), chỉ cặp có trong F.PAIRS.
    watch: Array.isArray(prefs.watch) ? prefs.watch.filter((p) => F.PAIRS.indexOf(p) >= 0).slice(0, 40) : ['EURUSD', 'USDJPY', 'GBPUSD', 'AUDUSD'],
    strP: ['d1', 'w1', 'm1'].indexOf(prefs.strP) >= 0 ? prefs.strP : 'w1',
    heatP: F.PERIODS[prefs.heatP] ? prefs.heatP : 'd1',
    calRange: prefs.calRange === 'today' ? 'today' : 'week',
    calImp: prefs.calImp === 3 ? 3 : 2,
    ps: Object.assign({ bal: '10.000', risk: '1', stop: '30', pair: 'EURUSD' }, prefs.ps || {}),
    cv: Object.assign({ amt: '1.000', from: 'USD', to: 'VND' }, prefs.cv || {}),
    last: {},
    errors: {},
    loading: 0,
  };

  // Vị thế quỹ (COT), bạc và tỷ lệ vàng / bạc, biên độ từng cặp (js/fx-flow.js, js/fx-flow-card.js), tải luôn để ô nhỏ có số.
  const cell = (k) => ({ body: $('fxp-' + k), note: $('fxp-' + k + '-note') });
  const flow = VST.fxFlowCards ? VST.fxFlowCards.mount({ now: true, cot: cell('cot'), metal: cell('metal'), range: cell('range'), usdVnd: () => (state.vcb ? state.vcb.sell : null), openPair: (p) => openDetail(p), openChart: openChart }) : null;

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'forex');
  buildControls();
  renderSessions();
  loadAll();
  setInterval(tick, 15000);
  setInterval(function () { if (!document.hidden) renderSessions(); }, 30000);
  setInterval(function () { if (!document.hidden) countdowns(); }, 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { tick(); renderSessions(); } });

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
      state.last[block] = Math.min(state.last[block], Date.now() - REFRESH[block] + 90000); // lỗi: thử lại sớm, không chờ đủ chu kỳ dài
      if (wall) wall.refresh(); // ô ghi rõ chưa có số thay vì đứng ở trạng thái đang tải
    }
    end();
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayMonth(ms) { const d = new Date(ms); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
  function dateStr(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function ago(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'vừa xong';
    if (m < 60) return m + ' phút trước';
    const h = Math.round(m / 60);
    return h < 24 ? h + ' giờ trước' : dayMonth(ms);
  }
  function dur(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    const h = Math.floor(m / 60);
    if (h >= 24) return Math.floor(h / 24) + ' ngày' + (h % 24 ? ' ' + (h % 24) + ' giờ' : ''); // cuối tuần: "1 ngày 15 giờ", không "39 giờ 0 phút"
    return (h ? h + ' giờ ' : '') + (m % 60) + ' phút';
  }
  function pctHtml(v, dp) { return '<span class="' + F.sign(v) + '">' + F.fmtPct(v, dp) + '</span>'; }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        group: state.group, watch: state.watch, strP: state.strP, heatP: state.heatP, calRange: state.calRange, calImp: state.calImp, ps: state.ps, cv: state.cv,
      }));
    } catch (e) { /* bỏ qua */ }
  }

  function openChart(sym) {
    if (!sym || sym === 'DXY' || sym === 'USDVND') return;
    VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(sym));
  }

  // ---------- Tải dữ liệu ----------

  function loadAll() {
    loadLive(false);
    loadEcb(false);
    loadGold(false);
    loadVcb(false);
    loadVnGold(false);
    loadCal(false);
    loadBis(false);
    loadNews(false);
  }

  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    const due = (b) => now - (state.last[b] || 0) >= REFRESH[b];
    if (due('live')) loadLive(true);
    if (due('ecb')) loadEcb(true);
    if (due('gold')) loadGold(true);
    if (due('vcb')) loadVcb(true);
    if (due('vnGold')) loadVnGold(true);
    if (due('cal')) loadCal(true);
    if (due('bis')) loadBis(true);
    if (due('news')) loadNews(true);
  }

  // Tỷ giá gần thời gian thực + giá vàng 24 giờ (cùng nhịp 60 giây).
  function loadLive(force) {
    return run('live', async function () {
      const res = await Promise.allSettled([src.live(force), src.goldTicker(force)]);
      state.liveDone = true;
      if (res[1].status === 'fulfilled') state.goldTick = res[1].value;
      if (res[0].status === 'fulfilled') {
        state.live = res[0].value;
        // Bản dự phòng ECB: "hiện tại" là ngày của tỷ giá tham chiếu, không phải giờ tải.
        if (state.live.src === 'ecb' && state.live.date) state.live.ref = Date.parse(state.live.date + 'T12:00:00Z');
        if (state.goldTick && state.goldTick.price > 0) state.live.rates = Object.assign({}, state.live.rates, { XAU: 1 / state.goldTick.price });
      }
      renderLiveBadge();
      renderAll();
      checkAlerts();
      if (res[0].status === 'rejected' && !state.live) {
        showNotice('Chưa lấy được tỷ giá: ' + res[0].reason.message);
        if (!state.series) VST.ui.boxesFailed(['fxp-rows'], 'Chưa tải được tỷ giá, sẽ thử lại sau.');
        throw res[0].reason;
      }
    });
  }

  function loadEcb(force) {
    return run('ecb', async function () {
      const from = dateStr(Date.now() - 400 * DAY);
      let r;
      try { r = await src.ecb(from, force); } catch (e) {
        if (!state.series) VST.ui.boxesFailed(['fxp-str', 'fxp-heat', 'fxp-corr', 'fxp-range'], 'Chưa tải được lịch sử tỷ giá ECB, sẽ thử lại sau.');
        throw e;
      }
      state.ecbSeries = r.series;
      mergeSeries();
      renderAll();
    });
  }

  function loadGold(force) {
    return run('gold', async function () {
      const r = await src.goldHistory(400, force);
      state.goldPts = r.points;
      mergeSeries();
      renderAll();
    });
  }

  function mergeSeries() {
    if (!state.ecbSeries) return;
    state.series = state.goldPts ? F.withGold(state.ecbSeries, state.goldPts) : state.ecbSeries;
    if (flow) flow.ranges(state.series);
  }

  function loadVcb() {
    if (!macroSrc) return Promise.resolve();
    return run('vcb', async function () {
      try {
        const v = await macroSrc.vcb();
        const usd = v.rates.USD || {};
        state.vcb = { buy: usd.buy || usd.transfer || null, sell: usd.sell || usd.transfer || usd.buy || null, time: v.time > 0 ? v.time : v.at, list: mc.vcbRows(v).filter((x) => x.code !== 'USD') };
      } finally {
        renderStrip();
        renderGold();
        renderConv();
        if (flow) flow.redraw('metal');
      }
    });
  }

  function loadVnGold(force) {
    return run('vnGold', async function () {
      try {
        state.vnGold = await src.vnGold(force);
        state.vnGoldErr = '';
      } catch (e) {
        state.vnGoldErr = e.message || 'lỗi';
        throw e;
      } finally {
        renderGold();
      }
    });
  }

  function loadCal(force) {
    if (!macroSrc) return Promise.resolve();
    return run('cal', async function () {
      try {
        const r = await macroSrc.calendar(force);
        state.events = r.events;
        state.calErr = '';
      } catch (e) {
        state.calErr = e.message || 'Không tải được lịch.';
        throw e;
      } finally {
        renderCal();
      }
    });
  }

  function loadBis() {
    if (!macroSrc) return Promise.resolve();
    return run('bis', async function () {
      try {
        const d = new Date(Date.now() - 3 * 365 * DAY);
        state.bis = await macroSrc.bis(BANKS.map((b) => b.area), d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1));
        if (!Object.keys(state.bis).length) throw new VST.DataError('Không đọc được lãi suất điều hành.');
      } catch (e) {
        if (!state.bis || !Object.keys(state.bis).length) $('fxp-rates').innerHTML = '<p class="fxp-wait dim">' + esc(e.message) + '</p>';
        throw e;
      }
      renderRates();
    });
  }

  function loadNews(force) {
    return run('news', async function () {
      try {
        const items = await newsSrc.getDays(0, 7, force);
        state.newsAll = items;
        renderNews(items.filter((it) => newsMatch(it.title)).slice(0, 20));
      } catch (e) {
        $('fxp-news').innerHTML = '<li class="state-msg is-error">' + esc(e.message) + '</li>';
        throw e;
      }
    });
  }

  // ---------- Điều khiển ----------

  function buildControls() {
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    $('fxp-group').innerHTML = '<button type="button" data-v="watch">★ Theo dõi</button>' +
      F.GROUPS.map((g) => '<button type="button" data-v="' + g.id + '">' + esc(g.name) + '</button>').join('');
    segHandler('fxp-group', function (v) { state.group = v; renderTable(); });
    segHandler('fxp-str-period', function (v) { state.strP = v; renderStrength(); });
    segHandler('fxp-heat-period', function (v) { state.heatP = v; renderHeat(); });
    segHandler('fxp-cal-range', function (v) { state.calRange = v; renderCal(); });
    if ($('fxp-ics')) $('fxp-ics').addEventListener('click', downloadIcs);
    segHandler('fxp-cal-imp', function (v) { state.calImp = +v; renderCal(); });

    $('fxp-rows').addEventListener('click', function (e) {
      const go = e.target.closest('button[data-chart]');
      if (go) { openChart(go.dataset.chart); return; }
      const star = e.target.closest('button[data-star]');
      if (star) {
        const p = star.dataset.star, i = state.watch.indexOf(p);
        if (i >= 0) state.watch.splice(i, 1); else if (state.watch.length < 40) state.watch.push(p);
        savePrefs();
        renderTable();
        return;
      }
      const tr = e.target.closest('tr[data-sym]');
      if (tr) openDetail(tr.dataset.sym);
    });
    $('fxp-rows').addEventListener('keydown', function (e) {
      const tr = e.target.closest('tr[data-sym]');
      if (tr && e.key === 'Enter' && !e.target.closest('button')) openDetail(tr.dataset.sym);
    });
    $('fxp-heat').addEventListener('click', function (e) {
      const b = e.target.closest('[data-sym]');
      if (b) openChart(b.dataset.sym);
    });
    $('fxp-gold-chart').addEventListener('click', function () { openChart('XAUUSD'); });

    // Công cụ
    const sel = (list, label) => list.map((v) => '<option value="' + v + '">' + esc(label(v)) + '</option>').join('');
    $('fxp-ps-pair').innerHTML = sel(CALC_PAIRS, F.label);
    const ccyLabel = (c) => c + ' – ' + (F.NAMES[c] || c);
    $('fxp-cv-from').innerHTML = sel(CONV_CCY, ccyLabel);
    $('fxp-cv-to').innerHTML = sel(CONV_CCY, ccyLabel);
    if (CALC_PAIRS.indexOf(state.ps.pair) < 0) state.ps.pair = 'EURUSD';
    if (CONV_CCY.indexOf(state.cv.from) < 0) state.cv.from = 'USD';
    if (CONV_CCY.indexOf(state.cv.to) < 0) state.cv.to = 'VND';
    const bind = function (id, obj, key, fn) {
      const el = $(id);
      el.value = obj[key];
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () { obj[key] = this.value; savePrefs(); fn(); });
    };
    bind('fxp-ps-bal', state.ps, 'bal', renderCalc);
    bind('fxp-ps-risk', state.ps, 'risk', renderCalc);
    bind('fxp-ps-stop', state.ps, 'stop', renderCalc);
    bind('fxp-ps-pair', state.ps, 'pair', renderCalc);
    bind('fxp-cv-amt', state.cv, 'amt', renderConv);
    bind('fxp-cv-from', state.cv, 'from', renderConv);
    bind('fxp-cv-to', state.cv, 'to', renderConv);

    syncSeg('fxp-group', state.group);
    syncSeg('fxp-str-period', state.strP);
    syncSeg('fxp-heat-period', state.heatP);
    syncSeg('fxp-cal-range', state.calRange);
    syncSeg('fxp-cal-imp', String(state.calImp));
    renderCalc();
    renderConv();
  }

  function segHandler(id, fn) {
    $(id).addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      syncSeg(id, b.dataset.v);
      fn(b.dataset.v);
      savePrefs();
    });
  }

  function syncSeg(id, v) {
    $(id).querySelectorAll('button[data-v]').forEach(function (b) {
      const on = b.dataset.v === String(v);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  // ---------- Vẽ ----------

  function renderAll() {
    renderStrip();
    renderTable();
    renderStrength();
    renderHeat();
    renderCorr();
    renderGold();
    renderRates();
    renderCalc();
    renderConv();
    if (wall) wall.refresh();
    if ($('fxp-detail') && $('fxp-detail').open) renderDetail();
  }

  function renderLiveBadge() {
    const el = $('fxp-live');
    if (!state.live) { el.textContent = 'Chưa có tỷ giá trực tiếp'; el.className = 'fxp-live off'; return; }
    const ecb = state.live.src === 'ecb';
    el.textContent = (ecb ? 'Tỷ giá tham chiếu ECB' : 'Gần thời gian thực') + ' · ' + clock(state.live.at) + (state.live.stale ? ' (số liệu cũ)' : '');
    el.className = 'fxp-live' + (ecb || state.live.stale ? ' off' : ' on');
  }

  function spark(values, cls) {
    const d = F.sparkPath(values, 100, 28);
    return d ? '<svg class="fxp-spark ' + cls + '" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>' : '';
  }

  function lastN(pair, n) { return F.pairSeries(pair, state.series).slice(-n).map((p) => p[1]); }

  function dxySeries(n) {
    if (!state.series) return [];
    const s = state.series;
    const out = [];
    for (let i = Math.max(0, s.dates.length - n); i < s.dates.length; i++) out.push(mc.dxy(F.ratesAt(s, i)));
    return out.filter((x) => x > 0);
  }

  function liveRates() { return state.live ? state.live.rates : null; }
  // Giá live cho hàm tính thay đổi: { rates, at } (at = ngày của giá).
  function liveArg() { return state.live ? { rates: state.live.rates, at: state.live.ref || state.live.at } : null; }

  // Giá một ô của lưới (js/forex-tiles.js): { price, dp, chg (%), vals (đường 30 phiên), w1, m1, y1 }.
  function tileQuote(id) {
    const live = state.live;
    if (id === 'USDVND') return { price: state.vcb ? state.vcb.sell : null, dp: 0, chg: null, vals: [] };
    if (id === 'DXY') {
      const ds = dxySeries(31), price = live ? mc.dxy(live.rates) : ds.length ? ds[ds.length - 1] : null, out = { price: price, dp: 2, chg: null, vals: ds };
      // So với phiên ECB gần nhất trước ngày của giá live.
      if (state.series && price != null) ['d1', 'w1', 'm1', 'y1'].forEach(function (k) {
        const sn = F.snapshot(state.series, liveArg(), k), prev = sn.then ? mc.dxy(sn.then) : null;
        out[k === 'd1' ? 'chg' : k] = prev ? (price / prev - 1) * 100 : null;
      });
      return out;
    }
    const c = F.changes(id, state.series, liveArg()), out = { price: c.price, dp: F.decimals(id), chg: c.d1, w1: c.w1, m1: c.m1, y1: c.y1, vals: state.series ? lastN(id, 30) : [] };
    if (id === 'XAUUSD' && state.goldTick) { out.price = state.goldTick.price; out.chg = state.goldTick.chg; }
    return out;
  }
  function renderStrip() { if (wall) wall.refresh(PRICE_TILES); }

  function renderTable() {
    syncSeg('fxp-group', state.group);
    const g = state.group === 'watch' ? { pairs: state.watch } : F.GROUPS.filter((x) => x.id === state.group)[0] || F.GROUPS[0];
    if (!state.live && !state.series) return;
    if (!g.pairs.length) {
      $('fxp-rows').innerHTML = '<tr><td colspan="8" class="dim">Chưa theo dõi cặp nào. Bấm ☆ ở nhóm khác để thêm.</td></tr>';
      return;
    }
    $('fxp-rows').innerHTML = g.pairs.map(function (p) {
      const on = state.watch.indexOf(p) >= 0;
      const c = F.changes(p, state.series, liveArg());
      const x = F.parts(p);
      const vals = lastN(p, 60);
      return '<tr data-sym="' + p + '" tabindex="0">' +
        '<td class="fxp-left"><button type="button" class="fxp-star' + (on ? ' on' : '') + '" data-star="' + p + '" aria-pressed="' + on +
          '" aria-label="' + (on ? 'Bỏ theo dõi ' : 'Theo dõi ') + F.label(p) + '">' + (on ? '★' : '☆') + '</button><span class="fxp-pair"><b>' + F.label(p) + '</b><span class="dim">' + esc(F.NAMES[x.base === 'USD' ? x.quote : x.base] || '') + '</span></span></td>' +
        '<td class="fxp-num fxp-price">' + F.fmtRate(p, c.price) + '</td>' +
        '<td class="fxp-num">' + pctHtml(c.d1) + '</td>' +
        '<td class="fxp-num fxp-opt">' + pctHtml(c.w1) + '</td>' +
        '<td class="fxp-num fxp-opt">' + pctHtml(c.m1) + '</td>' +
        '<td class="fxp-num fxp-opt2">' + pctHtml(c.y1) + '</td>' +
        '<td class="fxp-opt2 fxp-spark-col">' + spark(vals, vals.length > 1 && vals[vals.length - 1] >= vals[0] ? 'up' : 'down') + '</td>' +
        '<td class="go-chart-col"><button type="button" class="go-chart" data-chart="' + p + '" aria-label="Mở Đồ thị kỹ thuật ' + F.label(p) +
          '" title="Mở Đồ thị kỹ thuật">' + VST.CHART_ICON + '</button></td></tr>';
    }).join('');
    const ecbDate = state.series && state.series.dates.length ? state.series.dates[state.series.dates.length - 1] : '';
    $('fxp-table-note').textContent = (state.live
      ? (state.live.src === 'ecb' ? 'Giá theo tỷ giá tham chiếu ECB' : 'Giá gần thời gian thực (Coinbase) lúc ' + clock(state.live.at))
      : 'Giá theo tỷ giá tham chiếu ECB') +
      (ecbDate ? '; % thay đổi so với tỷ giá tham chiếu ECB (phiên gần nhất ' + ecbDate.split('-').reverse().join('/') + ')' : '') +
      '. Bấm vào dòng để xem chi tiết cặp tiền.';
  }

  function renderStrength() {
    syncSeg('fxp-str-period', state.strP);
    if (!state.series) return;
    const sn = F.snapshot(state.series, liveArg(), state.strP);
    const list = F.strength(sn.now, sn.then);
    if (!list.length) { $('fxp-str').innerHTML = '<p class="fxp-wait dim">Chưa đủ số liệu.</p>'; return; }
    const max = Math.max.apply(null, list.map((x) => Math.abs(x.value))) || 1;
    $('fxp-str').innerHTML = '<ol class="fxp-str-list">' + list.map(function (x) {
      const w = Math.abs(x.value) / max * 50;
      const cls = x.value >= 0 ? 'up' : 'down';
      return '<li title="' + esc(F.NAMES[x.ccy]) + '"><b class="fxp-str-c">' + x.ccy + '</b>' +
        '<span class="fxp-str-bar"><i class="' + cls + '" style="' + (x.value >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w.toFixed(1) + '%"></i></span>' +
        '<span class="fxp-str-v ' + cls + '">' + F.fmtPct(x.value) + '</span></li>';
    }).join('') + '</ol>';
  }

  function renderHeat() {
    syncSeg('fxp-heat-period', state.heatP);
    if (!state.series) return;
    const sn = F.snapshot(state.series, liveArg(), state.heatP);
    const m = F.matrix(sn.now, sn.then);
    let html = '<table class="fxp-mx"><thead><tr><th></th>' + m.ccys.map((c) => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>';
    m.ccys.forEach(function (a, i) {
      html += '<tr><th>' + a + '</th>' + m.cells[i].map(function (v, j) {
        if (i === j) return '<td class="fxp-mx-diag"></td>';
        const b = F.bucket(v, state.heatP) || 'na';
        return '<td class="fxp-b-' + b + '" data-sym="' + a + m.ccys[j] + '" title="' + F.label(a + m.ccys[j]) + ': ' + F.fmtPct(v) + '">' + F.fmtPct(v, 2).replace('%', '') + '</td>';
      }).join('') + '</tr>';
    });
    $('fxp-heat').innerHTML = html + '</tbody></table>' +
      (sn.date ? '<p class="fxp-note dim">So với tỷ giá tham chiếu ECB ngày ' + sn.date.split('-').reverse().join('/') + ' (' + F.PERIOD_LABEL[state.heatP] + ').</p>' : '');
  }

  function renderCorr() {
    if (!state.series) return;
    const pairs = CORR_PAIRS.filter((p) => p !== 'XAUUSD' || state.goldPts);
    const c = F.correlation(pairs, state.series, 60);
    const short = (p) => p === 'XAUUSD' ? 'Vàng' : F.label(p);
    let html = '<table class="fxp-mx fxp-mx-corr"><thead><tr><th></th>' + pairs.map((p) => '<th>' + short(p) + '</th>').join('') + '</tr></thead><tbody>';
    pairs.forEach(function (a, i) {
      html += '<tr><th>' + short(a) + '</th>' + c.m[i].map(function (v, j) {
        if (i === j) return '<td class="fxp-mx-diag"></td>';
        const b = F.bucket(v, 'corr') || 'na';
        return '<td class="fxp-b-' + b + '" title="' + short(a) + ' – ' + short(pairs[j]) + ': ' + (v == null ? '—' : F.fmtNum(v, 2)) + '">' +
          (v == null ? '—' : F.fmtNum(v, 2)) + '</td>';
      }).join('') + '</tr>';
    });
    $('fxp-corr').innerHTML = html + '</tbody></table>';
  }

  // ---------- Phiên giao dịch ----------

  function renderSessions() {
    const now = Date.now();
    const s = F.sessions(now);
    $('fxp-ses-clock').textContent = 'Giờ VN ' + F.vnClock(now);
    const pctOf = (h) => (h / 24 * 100).toFixed(2) + '%';
    const seg = function (a, b, cls) {
      // Phiên vắt qua nửa đêm → 2 đoạn.
      if (b > a) return '<i class="' + cls + '" style="left:' + pctOf(a) + ';width:' + pctOf(b - a) + '"></i>';
      return '<i class="' + cls + '" style="left:' + pctOf(a) + ';width:' + pctOf(24 - a) + '"></i>' +
        (b > 0 ? '<i class="' + cls + '" style="left:0;width:' + pctOf(b) + '"></i>' : '');
    };
    const ln = s.overlaps.filter((o) => o.a === 'london' && o.b === 'newyork')[0];
    let html = '<div class="fxp-ses-grid">';
    s.list.forEach(function (x) {
      const status = x.isOpen
        ? '<span class="fxp-ses-st on">Đang mở</span><span class="dim">đóng lúc ' + x.closeVn + '</span>'
        : '<span class="fxp-ses-st">Đóng</span><span class="dim">mở lúc ' + x.openVn + ' (còn ' + dur(x.open - now) + ')</span>';
      html += '<div class="fxp-ses-row"><div class="fxp-ses-name"><b>' + x.name + '</b>' + status + '</div>' +
        '<div class="fxp-ses-track">' + seg(x.startH, x.endH, 'fxp-ses-bar' + (x.isOpen ? ' on' : '')) +
        (ln && (x.id === 'london' || x.id === 'newyork') ? seg(ln.startH, ln.endH, 'fxp-ses-ov') : '') +
        '<b class="fxp-ses-now" style="left:' + pctOf(s.nowH) + '"></b></div></div>';
    });
    html += '<div class="fxp-ses-axis" aria-hidden="true"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div></div>';
    const notes = [];
    if (!s.marketOpen) notes.push('<b>Thị trường ngoại hối đang nghỉ cuối tuần</b> (từ 17:00 thứ Sáu giờ New York đến khi phiên Sydney mở sáng thứ Hai).');
    const hol = F.holidayNote ? F.holidayNote(now) : null;
    if (hol) notes.unshift(hol.id === 'closed' ? '<b>' + hol.text + '</b>' : hol.text);
    if (ln) {
      notes.push((ln.active ? '<b class="up">Đang giao thoa London – New York</b>' : 'Giao thoa London – New York') + ': ' + ln.startVn + '–' + ln.endVn +
        ' giờ VN — thanh khoản cao nhất trong ngày, biến động mạnh nhất với EUR, GBP, USD.');
    }
    const at = s.overlaps.filter((o) => o.a === 'tokyo' && o.b === 'london')[0];
    if (at) notes.push('Giao thoa Tokyo – London: ' + at.startVn + '–' + at.endVn + ' giờ VN.');
    notes.push('Giờ mỗi phiên 9 tiếng theo giờ địa phương, đã tính giờ mùa hè châu Âu, Mỹ, Úc.');
    $('fxp-ses').innerHTML = html + '<ul class="fxp-ses-notes">' + notes.map((n) => '<li>' + n + '</li>').join('') + '</ul>';
  }

  // ---------- Vàng ----------

  function goldUsd() {
    if (state.goldTick && state.goldTick.price > 0) return state.goldTick.price;
    const r = liveRates();
    return r && r.XAU > 0 ? 1 / r.XAU : null;
  }

  function renderGold() {
    const box = $('fxp-gold');
    const xau = goldUsd();
    const usdVnd = state.vcb ? state.vcb.sell : null;
    if (xau == null) {
      if (state.liveDone) box.innerHTML = '<p class="fxp-wait dim">Chưa lấy được giá vàng thế giới.</p>';
      return;
    }
    const g = F.goldVnd(xau, usdVnd);
    const t = state.goldTick;
    const kv = (k, v) => '<div class="fxp-kv"><span class="dim">' + k + '</span><b>' + v + '</b></div>';
    let html = '<div class="fxp-gold-top"><div class="fxp-gold-px"><span class="dim">XAU/USD (USD/ounce)</span><b>' + F.fmtNum(xau, 2) + '</b>' +
      (t && t.chg != null ? '<span>' + pctHtml(t.chg) + ' <span class="dim">24 giờ</span></span>' : '') + '</div>' +
      (t && t.high ? '<div class="fxp-gold-hl">' + kv('Cao 24 giờ', F.fmtNum(t.high, 2)) + kv('Thấp 24 giờ', F.fmtNum(t.low, 2)) + '</div>' : '') + '</div>';
    html += '<h3 class="fxp-sub">Vàng thế giới quy đổi</h3>';
    html += g ? '<div class="fxp-kvs">' + kv('VND/lượng', F.fmtVnd(g.perLuong)) + kv('VND/chỉ', F.fmtVnd(g.perChi)) + kv('VND/gram', F.fmtVnd(g.perGram)) + '</div>' +
      '<p class="fxp-note dim">Theo tỷ giá bán USD Vietcombank ' + F.fmtNum(usdVnd, 0) + ' đ; chưa gồm thuế, phí gia công. 1 lượng = 37,5 g = 10 chỉ; 1 ounce = 31,1035 g.</p>'
      : '<p class="fxp-note dim">Chưa có tỷ giá USD/VND để quy đổi.</p>';
    html += '<h3 class="fxp-sub">Giá vàng trong nước (VND/lượng)</h3>';
    const rows = state.vnGold ? F.vnGoldRows(state.vnGold, g ? g.perLuong : null, 6) : [];
    if (rows.length) {
      html += '<div class="fxp-table-wrap fxp-gold-wrap"><table class="fxp-table fxp-gold-table"><thead><tr><th class="fxp-left">Loại</th><th class="fxp-num">Mua vào</th>' +
        '<th class="fxp-num">Bán ra</th>' + (g ? '<th class="fxp-num">Chênh thế giới</th>' : '') + '</tr></thead><tbody>' +
        rows.map(function (r) {
          const diff = g && r.sell ? r.sell - g.perLuong : null;
          return '<tr><td class="fxp-left">' + esc(r.name) + '</td><td class="fxp-num">' + F.fmtMil(r.buy) + '</td><td class="fxp-num">' + F.fmtMil(r.sell) + '</td>' +
            (g ? '<td class="fxp-num">' + (diff == null ? '—' : '<span class="' + (diff >= 0 ? 'up' : 'down') + '">' + (diff > 0 ? '+' : '') + F.fmtMil(diff) +
              '</span> <span class="dim">(' + F.fmtPct(diff / g.perLuong * 100, 1) + ')</span>') + '</td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="fxp-note dim">Giá PNJ' + (state.vnGold.time ? ' cập nhật ' + esc(state.vnGold.time) : ' lúc ' + clock(state.vnGold.at)) +
        (state.vnGold.stale ? ' (số liệu cũ)' : '') + '. Chênh thế giới = giá bán ra − vàng thế giới quy đổi.</p>';
    } else {
      html += '<p class="fxp-note dim">' + (state.vnGold || state.vnGoldErr ? 'Chưa lấy được giá vàng trong nước' : 'Đang tải giá vàng trong nước…') + '</p>';
    }
    box.innerHTML = html;
  }

  // ---------- Lãi suất ----------

  function renderRates() {
    const bis = state.bis;
    if (!bis || !Object.keys(bis).length) { renderMeetings(); return; }
    const latest = {};
    BANKS.forEach(function (b) { const s = bis[b.area]; if (s && s.length) latest[b.area] = s[s.length - 1][1]; });
    const carry = F.carry(latest, 'US');
    const byArea = {};
    BANKS.forEach((b) => { byArea[b.area] = b; });
    const monthLabel = (ms) => { const d = new Date(ms); return pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
    $('fxp-rates').innerHTML = '<div class="fxp-table-wrap fxp-rates-wrap"><table class="fxp-table fxp-rates-table"><thead><tr>' +
      '<th class="fxp-left">Ngân hàng</th><th class="fxp-num">Lãi suất</th><th class="fxp-num fxp-opt">Lần đổi gần nhất</th>' +
      '<th class="fxp-num" title="Lãi suất trừ lãi suất Fed">Chênh với USD</th></tr></thead><tbody>' +
      carry.map(function (c) {
        const b = byArea[c.area];
        const mv = F.lastMove(bis[c.area]);
        return '<tr><td class="fxp-left"><span class="fxp-pair"><b>' + b.bank + '</b><span class="dim">' + b.cur + ' · ' + esc(b.name) + '</span></span></td>' +
          '<td class="fxp-num"><b>' + F.fmtNum(c.rate, 2) + '%</b></td>' +
          '<td class="fxp-num fxp-opt">' + (mv ? '<span class="' + (mv.diff > 0 ? 'up' : 'down') + '">' + (mv.diff > 0 ? '+' : '') + F.fmtNum(mv.diff, 2) + '</span> <span class="dim">' + monthLabel(mv.t) + '</span>' : '<span class="dim">—</span>') + '</td>' +
          '<td class="fxp-num">' + (c.area === 'US' ? '<span class="dim">gốc</span>' : '<span class="' + F.sign(c.diff, 0.001) + '">' + (c.diff > 0 ? '+' : '') + F.fmtNum(c.diff, 2) + '</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="fxp-note dim">Lãi suất điều hành theo tháng (BIS). Chênh lệch dương: đồng tiền đó có lợi tức cao hơn USD (giao dịch chênh lệch lãi suất — carry trade — thường mua đồng lãi cao, bán đồng lãi thấp). NHNN không có trong số liệu BIS.</p>';
    renderMeetings();
  }

  function renderMeetings() {
    const m = mc.nextMeetings(mcfg.meetings || [], Date.now());
    const row = function (bank) {
      const x = m[bank];
      if (!x) return '';
      return '<div class="fxp-meet-row"><b>' + bank + '</b><span>' + mc.vnDayLabel(x.t) + ' · ' + mc.vnTime(x.t) +
        (x.note ? ' <span class="dim">(' + esc(x.note) + ')</span>' : '') + '</span><span class="fxp-cd" data-cd="' + x.t + '"></span></div>';
    };
    const html = row('Fed') + row('ECB');
    $('fxp-meet').innerHTML = html ? '<div class="fxp-sub">Họp chính sách sắp tới (giờ VN)</div>' + html : '';
    countdowns();
  }

  // ---------- Lịch kinh tế ----------

  function stars(n) { return '<span class="fxp-stars s' + n + '" title="' + n + ' sao">' + '★★★'.slice(0, n) + '<i>' + '★★★'.slice(n) + '</i></span>'; }

  function renderCal() {
    syncSeg('fxp-cal-range', state.calRange);
    syncSeg('fxp-cal-imp', String(state.calImp));
    const box = $('fxp-cal');
    const all = state.events.filter((e) => F.MAJORS.indexOf(e.cur) >= 0);
    if (!all.length) {
      box.innerHTML = '<p class="fxp-wait dim">' + esc(state.calErr || (state.last.cal ? 'Chưa có sự kiện.' : 'Đang tải…')) + '</p>';
      $('fxp-next').hidden = true;
      return;
    }
    const now = Date.now();
    const list = mc.filterCalendar(all, { minImpact: state.calImp, range: state.calRange, now: now });
    const nxt = mc.nextEvent(mc.filterCalendar(all, { minImpact: 3, range: 'week', now: now }), now);
    const nb = $('fxp-next');
    if (nxt) {
      nb.hidden = false;
      nb.innerHTML = '<span class="dim">Sự kiện 3 sao kế tiếp</span> <b>' + esc(nxt.cur) + ' · ' + esc(mc.viTitle(nxt.title) || nxt.title) + '</b> ' +
        '<span class="dim">' + mc.vnTime(nxt.t) + ' ' + dayMonth(nxt.t) + '</span> <span class="fxp-cd fxp-cd-big" data-cd="' + nxt.t + '"></span>';
    } else nb.hidden = true;
    if (!list.length) { box.innerHTML = '<p class="fxp-wait dim">Không có sự kiện phù hợp.</p>'; countdowns(); return; }
    box.innerHTML = mc.groupByDay(list).map(function (d) {
      return '<div class="fxp-day"><div class="fxp-day-h">' + esc(d.label) + '</div>' + d.events.map(function (e) {
        const vi = mc.viTitle(e.title);
        const sp = mc.surprise(e.actual, e.forecast, mc.isInverse(e.title));
        return '<div class="fxp-ev' + (e.t <= now ? ' past' : '') + (e.impact === 3 ? ' hi' : '') + '">' +
          '<span class="fxp-ev-time">' + mc.vnTime(e.t) + '</span><span class="fxp-ev-cur">' + esc(e.cur) + '</span>' +
          '<span class="fxp-ev-t">' + stars(e.impact) + ' ' + esc(vi || e.title) + (vi ? '<span class="dim fxp-ev-en">' + esc(e.title) + '</span>' : '') + '</span>' +
          '<span class="fxp-ev-num"><span class="dim">TT</span> <b class="' + (sp > 0 ? 'up' : sp < 0 ? 'down' : '') + '">' + esc(e.actual || '—') + '</b>' +
          ' <span class="dim">DB</span> ' + esc(e.forecast || '—') + ' <span class="dim">Trước</span> ' + esc(e.previous || '—') + '</span></div>';
      }).join('') + '</div>';
    }).join('');
    countdowns();
  }

  // Các sự kiện chưa diễn ra đang hiện (khoảng thời gian, mức sao) → file .ics (VST.macro.toIcs, như trang Vĩ mô).
  function downloadIcs() {
    if (!mc.toIcs) return;
    const now = Date.now();
    const list = mc.filterCalendar(state.events.filter((e) => F.MAJORS.indexOf(e.cur) >= 0), { minImpact: state.calImp, range: state.calRange, now: now }).filter((e) => e.t > now && !e.holiday);
    if (!list.length) { const b = $('fxp-ics'); b.textContent = 'Không còn sự kiện sắp tới'; setTimeout(() => { b.textContent = 'Thêm vào lịch'; }, 2500); return; }
    const items = list.map(function (e) {
      const vi = mc.viTitle(e.title), desc = [vi ? e.title : '', e.forecast ? 'Dự báo: ' + e.forecast : '', e.previous ? 'Kỳ trước: ' + e.previous : ''].filter(Boolean).join(' · ');
      return { id: e.id, t: e.t, title: e.cur + ' ' + '★★★'.slice(0, e.impact) + ' ' + (vi || e.title), desc: desc };
    });
    const blob = new Blob([mc.toIcs(items)], { type: 'text/calendar;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lich-forex_' + new Date(now + 7 * 3600000).toISOString().slice(0, 10) + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function countdowns() {
    const now = Date.now();
    document.querySelectorAll('.fxp-cd[data-cd]').forEach(function (el) {
      const t = +el.dataset.cd;
      el.textContent = t > now ? 'còn ' + mc.countdown(t - now) : 'đã diễn ra';
    });
  }

  // ---------- Công cụ ----------

  function calcRates() {
    const r = Object.assign({}, liveRates() || (state.series ? F.ratesAt(state.series, state.series.dates.length - 1) : null) || {});
    if (state.vcb && state.vcb.sell) r.VND = state.vcb.sell;
    const xau = goldUsd();
    if (xau) r.XAU = 1 / xau;
    return Object.keys(r).length ? r : null;
  }

  function renderCalc() {
    const out = $('fxp-ps-out');
    const r = calcRates();
    const pair = state.ps.pair;
    const price = r ? F.rate(pair, r) : null;
    const res = F.positionSize({
      balance: F.parseNum(state.ps.bal), riskPct: F.parseNum(state.ps.risk), stopPips: F.parseNum(state.ps.stop),
      pair: pair, price: price, usdRates: r,
    });
    if (!res) { out.innerHTML = '<p class="fxp-wait dim">' + (r ? 'Nhập vốn, % rủi ro và số pip dừng lỗ.' : 'Đang chờ tỷ giá…') + '</p>'; return; }
    const line = (k, v) => '<div class="fxp-out-row"><span class="dim">' + k + '</span><b>' + v + '</b></div>';
    out.innerHTML = line('Khối lượng', F.fmtNum(res.lots, 2) + ' lô chuẩn') +
      line('Lô mini / micro', F.fmtNum(res.mini, 1) + ' / ' + F.fmtNum(res.micro, 0)) +
      line('Số đơn vị', F.fmtNum(res.units, 0) + ' ' + F.parts(pair).base) +
      line('Số tiền chịu rủi ro', '$' + F.fmtNum(res.riskUsd, 2)) +
      line('Giá trị 1 pip / lô chuẩn', '$' + F.fmtNum(res.pipValue, 2)) +
      '<p class="fxp-note dim">1 pip = ' + String(res.pip).replace('.', ',') + '; 1 lô chuẩn = ' + F.fmtNum(res.contract, 0) + ' ' + F.parts(pair).base +
      (price ? '; giá ' + F.label(pair) + ' ' + F.fmtRate(pair, price) : '') + '. Tài khoản tính bằng USD.</p>';
  }

  function renderConv() {
    const out = $('fxp-cv-out');
    const r = calcRates();
    const amt = F.parseNum(state.cv.amt);
    if (!r) { out.innerHTML = '<p class="fxp-wait dim">Đang chờ tỷ giá…</p>'; return; }
    if (amt == null) { out.innerHTML = '<p class="fxp-wait dim">Nhập số tiền.</p>'; return; }
    const f = state.cv.from, t = state.cv.to;
    const v = F.convert(amt, f, t, r);
    const one = F.convert(1, f, t, r);
    out.innerHTML = '<div class="fxp-out-from">' + F.fmtQty(amt) + ' ' + f + ' =</div>' +
      '<div class="fxp-out-big">' + (v == null ? '—' : F.fmtQty(v) + ' ' + t) + '</div>' +
      '<p class="fxp-note dim">1 ' + f + ' = ' + F.fmtQty(one) + ' ' + t + (f === 'VND' || t === 'VND' ? ' · VND theo tỷ giá bán Vietcombank' : '') +
      (f === 'XAU' || t === 'XAU' ? ' · XAU = 1 ounce vàng' : '') + '.</p>';
  }

  // ---------- Tin tức ----------

  function renderNews(items) {
    if (!items.length) { $('fxp-news').innerHTML = '<li class="state-msg is-empty">Chưa có tin tỷ giá, vàng trong 7 ngày gần nhất.</li>'; return; }
    $('fxp-news').innerHTML = items.map(function (it) {
      const link = /^https?:\/\//.test(it.link || '') ? it.link : '';
      const t = it.time ? it.time * 1000 : 0;
      const title = esc(it.title || '');
      return '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : '<span>' + title + '</span>') +
        '<span class="fxp-news-m dim">' + esc(it.source || '') + (t ? ' · ' + ago(t) : '') + '</span></li>';
    }).join('');
  }

  // ---------- Cảnh báo giá cặp tiền / vàng ----------
  // Hàm thuần VST.priceAlerts, lưu riêng localStorage ALERT_KEY; kiểm mỗi lần tải tỷ giá (60 giây) khi trang đang mở (khung web
  // js/shell-alerts.js cũng kiểm ở mọi trang),
  // % tính so với tỷ giá tham chiếu ECB phiên trước (cột "1 ngày").
  const ALERT_KEY = 'vst.forex.alerts.v1';
  const pa = VST.priceAlerts;
  const alerts = { list: [], prev: {} };
  if (pa && $('fxp-al-form')) buildAlerts();
  // Khung web cũng kiểm cảnh báo Forex ở mọi trang (js/shell-alerts.js) → đọc lại khi danh sách đổi để không báo hai lần.
  if (pa && $('fxp-al-form')) {
    window.addEventListener('storage', function (e) {
      if (e.key !== ALERT_KEY) return;
      try { alerts.list = pa.normalize(JSON.parse(localStorage.getItem(ALERT_KEY) || '[]')); } catch (err) { alerts.list = []; }
      renderAlerts();
    });
  }
  else if ($('fxp-al')) $('fxp-al').hidden = true;

  function saveAlerts() { try { localStorage.setItem(ALERT_KEY, JSON.stringify(alerts.list)); } catch (e) { /* bỏ qua */ } }
  function alertText(a) {
    const o = pa.op(a.op);
    return F.label(a.symbol) + ' ' + o.label.replace(' (%)', '') + ' ' + (o.unit === 'pct' ? F.fmtNum(a.value, 2) + '%' : F.fmtRate(a.symbol, a.value));
  }
  function quoteOf(p) {
    const c = F.changes(p, state.series, liveArg());
    return c.price != null ? { price: c.price, pct: c.d1 } : null;
  }

  function buildAlerts() {
    try { alerts.list = pa.normalize(JSON.parse(localStorage.getItem(ALERT_KEY) || '[]')); } catch (e) { alerts.list = []; }
    $('fxp-al-pair').innerHTML = CALC_PAIRS.map((p) => '<option value="' + p + '">' + esc(F.label(p)) + '</option>').join('');
    $('fxp-al-op').innerHTML = pa.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('');
    const fill = function () {
      const o = pa.op($('fxp-al-op').value), q = quoteOf($('fxp-al-pair').value);
      $('fxp-al-val').value = o && o.unit === 'pct' ? '0,5' : q ? String(+q.price.toPrecision(6)).replace('.', ',') : '';
    };
    $('fxp-al-pair').addEventListener('change', fill);
    $('fxp-al-op').addEventListener('change', fill);
    $('fxp-al-val').addEventListener('focus', function () { if (!this.value) fill(); });
    $('fxp-al-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const p = $('fxp-al-pair').value;
      const a = pa.clean({ symbol: p, op: $('fxp-al-op').value, value: F.parseNum($('fxp-al-val').value), created: Date.now() });
      if (!a) { $('fxp-al-msg').textContent = 'Nhập mức giá hoặc % lớn hơn 0.'; return; }
      if (alerts.list.length >= pa.MAX) { $('fxp-al-msg').textContent = 'Đã đủ ' + pa.MAX + ' cảnh báo, hãy xóa bớt.'; return; }
      const q0 = quoteOf(p), dd = pa.dotDecimal ? pa.dotDecimal(a, $('fxp-al-val').value, q0 && q0.price) : null; // "1.085" → 1,085
      if (dd != null) a.value = dd;
      a.id = p + '-' + a.op + '-' + a.value + '-' + a.created;
      alerts.list.unshift(a);
      const q = quoteOf(p);
      if (q) alerts.prev[p] = q.price;
      saveAlerts();
      $('fxp-al-msg').textContent = 'Đã thêm. Cảnh báo chạy ở bất kỳ trang nào của web đang mở.';
      renderAlerts();
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
    });
    $('fxp-al-list').addEventListener('click', function (e) {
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
    if (!pa || !alerts.list.length || !state.live) return;
    let fired = false;
    const seen = {};
    alerts.list.forEach(function (a) {
      if (a.firedAt) return;
      const q = seen[a.symbol] || (seen[a.symbol] = quoteOf(a.symbol));
      if (!q || !pa.check(a, alerts.prev[a.symbol], q)) return;
      a.firedAt = Date.now(); a.firedPrice = q.price;
      fired = true;
      const msg = 'Cảnh báo giá: ' + alertText(a) + ' (giá ' + F.fmtRate(a.symbol, q.price) + ').';
      showNotice(msg);
      try { if (window.Notification && Notification.permission === 'granted') new Notification('ThảoChi Stock', { body: msg, tag: 'fx-' + a.id }); } catch (e) { /* bỏ qua */ }
    });
    Object.keys(seen).forEach(function (p) { if (seen[p]) alerts.prev[p] = seen[p].price; });
    if (fired) { saveAlerts(); renderAlerts(); }
  }

  function renderAlerts() {
    $('fxp-al-list').innerHTML = alerts.list.length ? alerts.list.map(function (a) {
      return '<li class="' + (a.firedAt ? 'fired' : '') + '"><span>' + esc(alertText(a)) +
        (a.firedAt ? ' <span class="dim">đã báo lúc ' + new Date(a.firedAt).toLocaleString('vi-VN') + '</span>' : '') + '</span>' +
        (a.firedAt ? '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="on">Bật lại</button>' : '') +
        '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="del" aria-label="Xóa cảnh báo">×</button></li>';
    }).join('') : '<li class="state-msg is-empty">Chưa có cảnh báo.</li>';
  }

  // ---------- Hộp chi tiết một cặp tiền ----------
  // Giá + % thay đổi, đường 1 năm, cao / thấp 52 tuần, biến động, biên độ ngày (F.pairStats), cặp tương quan mạnh nhất (F.related),
  // tin nhắc tới hai đồng tiền; nút Đồ thị kỹ thuật, ☆ Theo dõi, Đặt cảnh báo (điền sẵn khối Cảnh báo giá).
  const detail = { pair: '' };
  if ($('fxp-detail')) {
    $('fxp-dt-close').addEventListener('click', function () { $('fxp-detail').close(); });
    $('fxp-detail').addEventListener('click', function (e) { if (e.target === this) this.close(); });
    // Báo cáo mã 1 trang (js/world-report.js, nạp khi bấm): nến ngày ECB / Binance, không có khối lượng.
    $('fxp-dt-report').hidden = !VST.symbolReportView;
    $('fxp-dt-report').addEventListener('click', function () {
      const p = detail.pair, x = F.parts(p);
      $('fxp-detail').close();
      VST.symbolReportView.open(F.label(p), async function () {
        const today = Math.floor(Date.now() / 86400000) * 86400;
        const bars = (await new VST.WorldSource().getHistory(p, { resolution: 'D', days: 900 })).filter(function (b) { return b.time < today && new Date(b.time * 1000).getUTCDay() % 6 !== 0; });
        return VST.worldReport.prepare({ symbol: F.label(p), name: (F.NAMES[x.base] || x.base) + ' / ' + (F.NAMES[x.quote] || x.quote), sub: 'Forex & Vàng', bars: bars, index: null, indexName: '', ppy: 260, year: 260, dec: F.decimals(p), hasVol: false, kv: [], peers: null, note: '' });
      }, { script: 'world-report.js', api: 'worldReport', also: [['fear-greed.js', 'fearGreed']] });
    });
    $('fxp-dt-chart').addEventListener('click', function () { $('fxp-detail').close(); openChart(detail.pair); });
    $('fxp-dt-star').addEventListener('click', function () {
      const i = state.watch.indexOf(detail.pair);
      if (i >= 0) state.watch.splice(i, 1); else if (state.watch.length < 40) state.watch.push(detail.pair);
      savePrefs();
      renderTable();
      renderDetailStar();
    });
    $('fxp-dt-alert').addEventListener('click', function () {
      const sel = $('fxp-al-pair');
      $('fxp-detail').close();
      if (!sel || $('fxp-al').hidden) return;
      sel.value = detail.pair;
      $('fxp-al-val').value = '';
      sel.dispatchEvent(new Event('change'));
      if (wall) wall.go('cong-cu');
      $('fxp-al').scrollIntoView({ block: 'center', behavior: 'smooth' });
      $('fxp-al-val').focus({ preventScroll: true });
    });
  }

  function openDetail(pair) {
    const dlg = $('fxp-detail');
    if (!dlg || !dlg.showModal || F.PAIRS.indexOf(pair) < 0) { openChart(pair); return; }
    detail.pair = pair;
    renderDetail();
    if (!dlg.open) dlg.showModal();
  }

  function renderDetailStar() {
    const on = state.watch.indexOf(detail.pair) >= 0;
    $('fxp-dt-star').textContent = on ? '★ Đang theo dõi' : '☆ Theo dõi';
    $('fxp-dt-star').setAttribute('aria-pressed', on);
  }

  function renderDetail() {
    const p = detail.pair, x = F.parts(p);
    const c = F.changes(p, state.series, liveArg());
    const st = F.pairStats(p, state.series, liveArg());
    $('fxp-dt-title').textContent = F.label(p);
    $('fxp-dt-sub').textContent = (F.NAMES[x.base] || x.base) + ' / ' + (F.NAMES[x.quote] || x.quote);
    $('fxp-dt-price').innerHTML = '<b>' + F.fmtRate(p, c.price) + '</b>' +
      ['d1', 'w1', 'm1', 'y1'].map((k) => '<span><span class="dim">' + F.PERIOD_LABEL[k] + '</span> ' + pctHtml(c[k]) + '</span>').join('');
    renderDetailStar();
    const vals = F.pairSeries(p, state.series).slice(-260).map((v) => v[1]);
    if (c.price != null && vals.length) vals.push(c.price);
    const path = F.sparkPath(vals, 600, 120);
    const up = vals.length > 1 && vals[vals.length - 1] >= vals[0];
    $('fxp-dt-spark').innerHTML = path ? '<svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Diễn biến 1 năm">' +
      '<path class="fxp-dt-line ' + (up ? 'up' : 'down') + '" d="' + path + '"/></svg><span class="fxp-note dim">Khoảng 1 năm, tỷ giá tham chiếu ECB</span>' : '';
    const dShort = (d) => d ? ' (' + d.split('-').reverse().slice(0, 2).join('/') + ')' : '';
    const row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    $('fxp-dt-stats').innerHTML = st ? [
      row('Cao nhất 52 tuần', F.fmtRate(p, st.hi) + dShort(st.hiDate)),
      row('Thấp nhất 52 tuần', F.fmtRate(p, st.lo) + dShort(st.loDate)),
      st.pos != null ? row('Vị trí trong khoảng', Math.round(st.pos * 100) + '%<span class="fxp-dt-range"><i style="left:' + (st.pos * 100).toFixed(1) + '%"></i></span>') : '',
      row('Từ đầu năm', pctHtml(st.ytd)),
      row('Biến động năm hóa', st.vol != null ? F.fmtNum(st.vol, 1) + '%' : '–'),
      row('Biên độ TB 1 phiên (20 phiên)', st.avgPips != null ? F.fmtNum(st.avgPips, 0) + ' pip' : '–'),
      row('1 pip', F.fmtNum(F.pip(p), F.decimals(p))),
    ].join('') : '<div class="state-msg is-empty">Chưa có chuỗi tỷ giá.</div>';
    const others = (F.GROUPS[0] ? F.GROUPS[0].pairs : []).concat(state.watch);
    const rel = state.series ? F.related(p, Array.from(new Set(others)), state.series, 4) : [];
    $('fxp-dt-rel').innerHTML = rel.length ? rel.map(function (r) {
      return '<li><button type="button" class="fxp-dt-relb" data-pair="' + r.pair + '"><b>' + F.label(r.pair) + '</b>' +
        '<span class="' + (r.r >= 0 ? 'up' : 'down') + '">' + (r.r >= 0 ? '+' : '') + F.fmtNum(r.r, 2) + '</span></button></li>';
    }).join('') : '<li class="dim">Chưa đủ số liệu.</li>';
    const kw = [F.label(p)];
    [x.base, x.quote].forEach(function (ccy) { if (ccy !== 'USD') { kw.push(ccy); if (F.NAMES[ccy]) kw.push(F.NAMES[ccy]); } });
    if (kw.length === 1) kw.push('USD', 'đô la Mỹ');
    const m = VST.news.matcher(null, kw);
    const items = (state.newsAll || []).filter((it) => m(it.title || '')).slice(0, 6);
    $('fxp-dt-news').innerHTML = items.length ? items.map(function (it) {
      const link = /^https?:\/\//.test(it.link || '') ? it.link : '';
      const title = esc(it.title || '');
      return '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : '<span>' + title + '</span>') +
        '<span class="fxp-news-m dim">' + esc(it.source || '') + (it.time ? ' · ' + ago(it.time * 1000) : '') + '</span></li>';
    }).join('') : '<li class="state-msg is-empty">Chưa có tin nhắc tới ' + esc(F.label(p)) + ' trong 7 ngày gần nhất.</li>';
  }
  if ($('fxp-dt-rel')) {
    $('fxp-dt-rel').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-pair]');
      if (b) { detail.pair = b.dataset.pair; renderDetail(); }
    });
  }

  // ---------- Lưới ô (js/wall.js, mặt ô ở js/forex-tiles.js) ----------
  // Thẻ nằm sẵn trong ô của nó, mặt ô chỉ đọc số trang đã tính. Bố cục người dùng xếp lưu riêng cho trang này: vst.forex.wall.v1.
  if (VST.Wall && VST.forexTiles) {
    const shortOf = (x) => (x === 'XAUUSD' ? 'Vàng' : F.label(x));
    wall = new VST.Wall({
      root: $('fxp-wall'), prefKey: 'vst.forex.wall.v1', groups: VST.forexTiles.GROUPS, phone: () => matchMedia('(max-width: 699px)').matches,
      tiles: VST.forexTiles.build({
        $: $, state: state, quote: tileQuote, live: liveArg, banks: BANKS, flow: flow, dayMonth: dayMonth,
        strength: () => { if (!state.series) return []; const sn = F.snapshot(state.series, liveArg(), state.strP); return F.strength(sn.now, sn.then); },
        heat: () => { if (!state.series) return null; const sn = F.snapshot(state.series, liveArg(), state.heatP), m = F.matrix(sn.now, sn.then); return { names: m.ccys, cells: m.cells, key: state.heatP }; },
        corr: () => { if (!state.series) return null; const l = CORR_PAIRS.filter((x) => x !== 'XAUUSD' || state.goldPts); return { names: l.map(shortOf), cells: F.correlation(l, state.series, 60).m, key: 'corr' }; },
        gold: () => { const x = goldUsd(), g = x == null ? null : F.goldVnd(x, state.vcb ? state.vcb.sell : null); return { usd: x, vnd: g, rows: state.vnGold ? F.vnGoldRows(state.vnGold, g ? g.perLuong : null, 12) : [] }; },
        cal: (min) => mc.filterCalendar(state.events.filter((e) => F.MAJORS.indexOf(e.cur) >= 0), { minImpact: min, range: 'week', now: Date.now() }).filter((e) => e.t > Date.now() && !e.holiday),
        calPast: () => mc.filterCalendar(state.events.filter((e) => F.MAJORS.indexOf(e.cur) >= 0), { minImpact: 2, now: Date.now() }).filter((e) => e.t <= Date.now() && !e.holiday).sort((a, b) => b.t - a.t),
        meet: () => { const m = mc.nextMeetings(mcfg.meetings || [], Date.now()), k = ['Fed', 'ECB'].filter((x) => m[x]).sort((a, b) => m[a].t - m[b].t)[0]; return k ? { bank: k, t: m[k].t } : null; },
        conv: () => { const v = calcRates(), n = F.parseNum(state.cv.amt), x = v && n != null ? F.convert(n, state.cv.from, state.cv.to, v) : null; return x == null ? null : { from: F.fmtQty(n) + ' ' + state.cv.from, to: F.fmtQty(x) + ' ' + state.cv.to }; },
        lots: () => { const q = calcRates(), x = q && F.positionSize({ balance: F.parseNum(state.ps.bal), riskPct: F.parseNum(state.ps.risk), stopPips: F.parseNum(state.ps.stop), pair: state.ps.pair, price: F.rate(state.ps.pair, q), usdRates: q }); return x ? { pair: F.label(state.ps.pair), text: F.fmtNum(x.lots, 2) + ' lô' } : null; },
        alerts: () => alerts.list.filter((a) => !a.firedAt).length,
        news: () => state.newsAll.filter((it) => newsMatch(it.title)),
      }),
    });
    // forex.html?tile=lich: mở thẳng một ô, kể cả khi trang đang chạy trong khung.
    const openTile = (q) => { const id = new URLSearchParams(q).get('tile'); if (id) wall.open(id); };
    VST.pageNav = openTile;
    openTile(location.search);
  }
});
