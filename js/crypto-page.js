// Trang Coin (tiền mã hóa): toàn thị trường + chỉ số Sợ hãi & Tham lam, bảng top 100 (giá realtime Binance, danh sách theo dõi),
// tăng/giảm mạnh, coin đang được quan tâm, bản đồ nhiệt, phái sinh (funding, OI), quy đổi coin ↔ USD ↔ VND, tin tức.
// Hàm thuần ở js/crypto.js (VST.crypto), lấy dữ liệu qua VST.CryptoSource (data.js). Chạy sau khi xác nhận đã đăng nhập.
VST.auth.guard().then(function (ctx) {

  // Nút "?" giải thích từng khối (js/help-tips.js).
  if (VST.helpTips) VST.helpTips.mount({
    'cr-stats-title': 'Tổng vốn hóa và khối lượng giao dịch 24 giờ của toàn thị trường tiền mã hóa, cùng tỷ trọng vốn hóa của BTC và ETH (dominance), theo CoinGecko. Biểu đồ 7 ngày cộng vốn hóa 100 coin lớn nhất theo đường giá từng giờ (coi lượng coin lưu hành không đổi). Độ rộng là số coin tăng / giảm; Theo nhóm là % thay đổi trung bình theo vốn hóa của từng nhóm coin.',
    'cr-fng-title': 'Chỉ số 0–100 của alternative.me đo tâm lý thị trường từ biến động giá, khối lượng, mạng xã hội và xu hướng tìm kiếm. Dưới 25 là sợ hãi tột độ, trên 75 là tham lam tột độ. Biểu đồ cột tô màu theo vùng; chạm, kéo ngang hoặc rê chuột để xem từng ngày.',
    'cr-table-title': '100 đồng coin có vốn hóa lớn nhất. Vốn hóa = giá × lượng coin đang lưu hành. Cột % là thay đổi trong 1 giờ, 24 giờ, 7 ngày; giá cập nhật liên tục từ Binance. Bấm một dòng để xem chi tiết, bấm ★ để theo dõi.',
    'cr-movers-title': 'Coin tăng và giảm mạnh nhất 24 giờ trong top 100, chỉ tính coin có khối lượng 24 giờ từ 5 triệu USD để bỏ coin ít giao dịch.',
    'cr-trend-title': 'Coin được tìm kiếm nhiều nhất trên CoinGecko trong 24 giờ qua. Đây là mức độ quan tâm, không phải khuyến nghị mua.',
    'cr-heat-title': 'Mỗi ô là một coin, ô càng lớn vốn hóa càng lớn. Màu theo % thay đổi của khung thời gian đang chọn: xanh là tăng, đỏ là giảm.',
    'cr-conv-title': 'Quy đổi giữa coin, USD và VND theo giá hiện tại và tỷ giá bán USD của Vietcombank (có thể nhập tỷ giá khác).',
    'cr-deriv-title': 'Funding là phí trả định kỳ giữa bên mua và bên bán hợp đồng vĩnh cửu trên Binance: dương là bên mua trả bên bán (thị trường đang nghiêng về mua), âm là ngược lại. Chênh lệch là giá hợp đồng so với giá chỉ số. OI (hợp đồng mở) là tổng giá trị các hợp đồng chưa đóng.',
    'cr-news-title': 'Tin có nhắc tới tiền mã hóa, lấy từ các báo tài chính tổng hợp.',
    'cr-scan-title': 'Lọc 100 coin lớn nhất theo vốn hóa, khối lượng, % thay đổi, chỉ báo kỹ thuật tính từ nến ngày (RSI, đường MA, vượt đỉnh, khối lượng đột biến, biến động) và funding của hợp đồng vĩnh cửu. Bấm một bộ lọc mẫu hoặc tích từng tiêu chí; coin phải đạt mọi tiêu chí đang bật. Nút Chạy Quant đưa kết quả sang khối Quant coin.',
    'cr-quant-title': 'Chạy một chiến lược vào lệnh (cùng bộ chiến lược của trang Backtest) trên các coin đã chọn, dùng nến ngày Binance. Cột Tín hiệu cho biết phiên tới chiến lược mua, bán hay đang giữ vị thế. Lệnh khớp ở giá mở cửa phiên sau tín hiệu, không có T+2 hay biên độ như chứng khoán Việt Nam; bán khống được. Chưa tính funding và cháy tài khoản khi dùng đòn bẩy. Bấm một dòng để xem giao dịch và xếp hạng mọi chiến lược trên coin đó.',
  });
  const cr = VST.crypto;
  const hm = VST.heatmap;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.crypto.v1';
  const src = new VST.CryptoSource();
  const fx = VST.MacroSource ? new VST.MacroSource() : null;
  const newsSrc = new VST.NewsSource();
  const NEWS_KW = ['bitcoin', 'BTC', 'ethereum', 'ETH', 'tiền số', 'tiền mã hóa', 'tiền mã hoá', 'tiền điện tử', 'tiền ảo', 'crypto',
    'blockchain', 'stablecoin', 'tài sản số', 'tài sản mã hóa', 'tài sản mã hoá', 'Binance', 'Coinbase', 'altcoin', 'USDT', 'Solana', 'XRP'];
  const newsMatch = VST.news.matcher(null, NEWS_KW);
  const DERIV = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI'];
  const MOVER_N = 6;
  const MOVER_MIN_VOL = 5e6;     // USD
  const HEAT_N = 60;
  const HEADER_H = 16;
  const REFRESH = { markets: 120000, global: 120000, fng: 1800000, trending: 600000, deriv: 60000, news: 900000, fx: 1800000 };
  const HEAT_LABEL = { chg1h: '1 giờ', chg24h: '24 giờ', chg7d: '7 ngày' };
  const BLOCK_LABEL = { markets: 'bảng coin', global: 'toàn thị trường', fng: 'Sợ hãi & Tham lam', trending: 'xu hướng',
    deriv: 'phái sinh', news: 'tin tức', fx: 'tỷ giá' };
  const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
  const cs = VST.cryptoScan;
  const SCAN_KEY = 'vst.crypto.scan.v1';
  const SCAN_DAYS = 420;           // nến ngày cho MA200 + đỉnh 1 năm
  const SCAN_MAX_ROWS = 50;
  const world = VST.WorldSource ? new VST.WorldSource(VST.config.globalAssets || []) : null;
  const kl = {};                   // mã Đồ thị kỹ thuật → { at, days, bars, m } | { at, err }

  const prefs = loadPrefs();
  const state = {
    rows: [],
    byId: {},
    view: prefs.view === 'watch' ? 'watch' : 'all',
    sortKey: prefs.sortKey || 'rank',
    sortDir: prefs.sortDir === -1 ? -1 : 1,
    heat: HEAT_LABEL[prefs.heat] ? prefs.heat : 'chg24h',
    watch: new Set(Array.isArray(prefs.watch) ? prefs.watch.filter((x) => typeof x === 'string').slice(0, 200) : []),
    conv: Object.assign({ coin: 'bitcoin', amount: '1', unit: 'coin' }, prefs.conv || {}),
    fngDays: [30, 90, 365].indexOf(prefs.fngDays) >= 0 ? prefs.fngDays : 30,
    fng: null,
    marketsAt: 0,
    userRate: cr.parseNum(prefs.rate),
    vcbRate: null,
    vcbAt: 0,
    q: '',
    cells: {},         // id → { price, c24, cap }
    flash: {},         // id → hẹn giờ bỏ nháy
    known: new Set(),  // cặp Binance đã nhận giá
    streamSince: 0,
    dirty: false,
    tipId: null,
    heatSize: '',
    last: {},          // khối → lần tải gần nhất (ms)
    errors: {},
    loading: 0,
    scan: loadScan(),  // { filters, preset, sortKey, sortDir }
    scanSeen: false,   // khối Lọc đã hiện trên màn hình (mới tải nến)
    scanLoading: null, // { done, total }
    scanResults: [],
    fundAll: null,
    fundErr: '',
    fundBusy: false,
    quant: null,
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'crypto');
  buildControls();
  buildScan();
  buildQuant();
  loadAll();
  startStream();
  setInterval(tick, 15000);
  setInterval(function () { if (state.dirty) { state.dirty = false; renderMovers(); paintHeat(); renderConv(); } }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });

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
  function fail(block, e) { state.errors[block] = (e && e.message) || 'lỗi'; }
  function okBlock(block) { delete state.errors[block]; }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayMonth(ms) { const d = new Date(ms); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
  function ago(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'vừa xong';
    if (m < 60) return m + ' phút trước';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' giờ trước';
    return dayMonth(ms);
  }
  function pctHtml(v, dp) { return '<span class="' + cr.sign(v) + '">' + cr.fmtPct(v, dp) + '</span>'; }
  function safeImg(url, cls) {
    return /^https:\/\//.test(url || '') ? '<img class="' + cls + '" src="' + esc(url) + '" alt="" width="20" height="20" loading="lazy" decoding="async">' : '<i class="' + cls + ' cr-noimg"></i>';
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        view: state.view, sortKey: state.sortKey, sortDir: state.sortDir, heat: state.heat,
        watch: Array.from(state.watch), conv: state.conv, rate: state.userRate, fngDays: state.fngDays,
      }));
    } catch (e) { /* bỏ qua */ }
  }

  // ---------- Tải dữ liệu ----------

  function loadAll() {
    loadMarkets(false);
    loadGlobal(false);
    loadFng(false);
    loadTrending(false);
    loadDeriv(false);
    loadNews(false);
    loadFx(false);
  }

  // Làm mới khối đến hạn (bỏ qua khi tab ẩn).
  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    const due = (b) => now - (state.last[b] || 0) >= REFRESH[b];
    if (due('markets')) loadMarkets(true);
    if (due('global')) loadGlobal(true);
    if (due('fng')) loadFng(true);
    if (due('trending')) loadTrending(true);
    if (due('deriv')) loadDeriv(true);
    if (due('news')) loadNews(true);
    if (due('fx')) loadFx(true);
  }

  async function run(block, fn) {
    state.last[block] = Date.now();
    begin();
    try { await fn(); okBlock(block); } catch (e) { fail(block, e); }
    end();
  }

  function loadMarkets(force) {
    return run('markets', async function () {
      try {
        const r = await src.markets(force);
        // Giữ giá realtime mới hơn nếu luồng Binance đang chạy (CoinGecko cập nhật chậm vài phút).
        const old = state.byId;
        r.rows.forEach(function (row) {
          const o = old[row.id];
          if (o && o.live && o.price > 0 && row.price > 0 && Math.abs(o.price / row.price - 1) < 0.25) {
            if (row.cap > 0) row.cap = row.cap * o.price / row.price;
            row.price = o.price;
            if (o.chg24h != null) row.chg24h = o.chg24h;
            row.live = true;
          }
        });
        state.rows = r.rows;
        state.marketsAt = r.at;
        state.byId = {};
        r.rows.forEach((row) => { state.byId[row.id] = row; });
        $('cr-table-note').textContent = (r.stale ? 'Đang hiện số liệu cũ lúc ' + clock(r.at) + ' (CoinGecko tạm không phản hồi). ' : '') +
          'Giá cập nhật realtime theo cặp USDT trên Binance; vốn hóa, % 1 giờ, 7 ngày theo CoinGecko. Bấm vào dòng để xem chi tiết, bấm biểu tượng đồ thị để mở Đồ thị kỹ thuật.';
      } catch (e) {
        if (!state.rows.length) {
          $('cr-rows').innerHTML = '<tr><td colspan="11" class="cr-empty dim">' + esc(e.message) + '</td></tr>';
          $('cr-movers').innerHTML = '<p class="cr-wait dim">' + esc(e.message) + '</p>';
          $('cr-heat').innerHTML = '<p class="cr-wait dim">' + esc(e.message) + '</p>';
          showNotice('Chưa tải được danh sách coin: ' + e.message);
        }
        throw e;
      }
      renderTable();
      renderMovers();
      renderHeat();
      renderMarket();
      fillConvCoins();
      renderConv();
      renderScan();
      if (state.quant) state.quant.refreshGroups();
    });
  }

  function loadGlobal(force) {
    return run('global', async function () {
      try {
        renderGlobal(await src.global(force));
        renderMarket();
      } catch (e) {
        if (!state.global) $('cr-global').innerHTML = '<p class="cr-wait dim">' + esc(e.message) + '</p>';
        throw e;
      }
    });
  }

  function loadFng(force) {
    return run('fng', async function () {
      try {
        renderFng(await src.fearGreed(state.fngDays, force));
      } catch (e) {
        $('cr-fng').innerHTML = '<p class="cr-wait dim">' + esc(e.message) + '</p>';
        throw e;
      }
    });
  }

  function loadTrending(force) {
    return run('trending', async function () {
      try {
        renderTrending(await src.trending(force));
      } catch (e) {
        $('cr-trend').innerHTML = '<li class="dim">' + esc(e.message) + '</li>';
        throw e;
      }
    });
  }

  function loadDeriv(force) {
    return run('deriv', async function () {
      const pairs = DERIV.map((s) => s + 'USDT');
      try {
        const res = await Promise.all([src.funding(pairs, force), src.openInterest(pairs, force).catch(() => ({}))]);
        renderDeriv(res[0], res[1], pairs);
      } catch (e) {
        $('cr-deriv').innerHTML = '<p class="cr-wait dim">Chưa lấy được dữ liệu phái sinh. Trình duyệt hoặc mạng có thể đang chặn truy cập Binance Futures; sẽ thử lại sau.</p>';
        throw e;
      }
    });
  }

  function loadNews(force) {
    return run('news', async function () {
      try {
        const items = await newsSrc.getDays(0, 7, force);
        state.newsAll = items;
        renderNews(items.filter((it) => newsMatch(it.title)).slice(0, 20));
      } catch (e) {
        $('cr-news').innerHTML = '<li class="dim">' + esc(e.message) + '</li>';
        throw e;
      }
    });
  }

  function loadFx() {
    if (!fx) return Promise.resolve();
    return run('fx', async function () {
      try {
        const v = await fx.vcb();
        const usd = v.rates.USD || {};
        state.vcbRate = usd.sell || usd.transfer || usd.buy || null;
        state.vcbAt = v.time > 0 ? v.time : v.at;
      } catch (e) {
        state.vcbRate = null;
        renderConv();
        throw e;
      }
      renderConv();
    });
  }

  // ---------- Giá realtime (Binance) ----------

  function startStream() {
    src.stream(onTicks, function (s) {
      const el = $('cr-live');
      if (s === 'open') {
        if (!state.streamSince) state.streamSince = Date.now();
        el.textContent = 'Realtime';
        el.className = 'cr-live on';
      } else {
        el.textContent = document.hidden ? 'Tạm dừng' : 'Mất kết nối realtime';
        el.className = 'cr-live off';
      }
    });
  }

  function onTicks(list) {
    list.forEach(function (t) { if (t && t.s) state.known.add(t.s); });
    if (!state.rows.length) return;
    const changed = cr.applyTicker(state.rows, list);
    if (!changed.length) return;
    checkAlerts(changed);
    if (detail.id && changed.some(function (c) { return c.id === detail.id; })) renderDetailLive();
    changed.forEach(function (c) {
      const cell = state.cells[c.id];
      const row = state.byId[c.id];
      if (!cell || !row) return;
      cell.price.textContent = cr.fmtPrice(row.price);
      cell.c24.innerHTML = pctHtml(row.chg24h);
      if (cell.cap) cell.cap.textContent = cr.fmtBig(row.cap);
      if (c.dir) flash(c.id, cell.price, c.dir);
    });
    state.dirty = true;
  }

  function flash(id, el, dir) {
    clearTimeout(state.flash[id]);
    el.classList.remove('cr-flash-up', 'cr-flash-down');
    void el.offsetWidth; // chạy lại hiệu ứng
    el.classList.add(dir > 0 ? 'cr-flash-up' : 'cr-flash-down');
    state.flash[id] = setTimeout(function () { el.classList.remove('cr-flash-up', 'cr-flash-down'); }, 900);
  }

  // Mã mở ở Đồ thị kỹ thuật. Sau 20 giây nhận giá, coin chưa có giá Binance coi như không có cặp USDT.
  function chartOf(symbol) {
    const s = cr.chartSymbol(symbol);
    if (!s || s === 'BTCUSD' || s === 'ETHUSD') return s;
    if (state.streamSince && Date.now() - state.streamSince > 20000 && state.known.size > 50 && !state.known.has(s)) return null;
    return s;
  }

  function chartBtn(symbol) {
    const s = chartOf(symbol);
    return s ? '<button type="button" class="go-chart" data-chart="' + esc(s) + '" aria-label="Mở Đồ thị kỹ thuật ' + esc(symbol) +
      '" title="Mở Đồ thị kỹ thuật">' + VST.CHART_ICON + '</button>' : '';
  }

  function openChart(symbol) {
    const s = chartOf(symbol);
    if (s) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s));
    return !!s;
  }

  // ---------- Điều khiển ----------

  function buildControls() {
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });

    $('cr-fng-days').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-d]');
      if (!b || +b.dataset.d === state.fngDays) return;
      state.fngDays = +b.dataset.d;
      savePrefs();
      syncFngDays();
      loadFng(false);
    });
    syncFngDays();

    $('cr-view').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.view) return;
      state.view = b.dataset.v;
      savePrefs();
      renderTable();
    });
    let searchTimer = null;
    $('cr-search').addEventListener('input', function () {
      clearTimeout(searchTimer);
      const v = this.value;
      searchTimer = setTimeout(function () { state.q = v; renderTable(); }, 120);
    });

    document.querySelector('.cr-table thead').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const k = th.dataset.sort;
      if (k === state.sortKey) state.sortDir = -state.sortDir;
      else { state.sortKey = k; state.sortDir = k === 'rank' || k === 'name' ? 1 : -1; }
      savePrefs();
      renderTable();
    });

    $('cr-rows').addEventListener('click', function (e) {
      const go = e.target.closest('button[data-chart]');
      if (go) { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(go.dataset.chart)); return; }
      const star = e.target.closest('button[data-star]');
      if (star) {
        const id = star.dataset.star;
        if (state.watch.has(id)) state.watch.delete(id); else state.watch.add(id);
        savePrefs();
        if (state.quant) state.quant.refreshGroups();
        if (state.view === 'watch') renderTable();
        else { star.classList.toggle('on', state.watch.has(id)); star.setAttribute('aria-pressed', state.watch.has(id)); star.textContent = state.watch.has(id) ? '★' : '☆'; }
        return;
      }
      const tr = e.target.closest('tr[data-id]');
      if (!tr || e.target.closest('a')) return;
      const row = state.byId[tr.dataset.id];
      if (row) openDetail(row.id);
    });
    $('cr-rows').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.target.closest('button')) return;
      const tr = e.target.closest('tr[data-id]');
      const row = tr && state.byId[tr.dataset.id];
      if (row) openDetail(row.id);
    });

    [$('cr-movers'), $('cr-trend')].forEach(function (box) {
      box.addEventListener('click', function (e) {
        const b = e.target.closest('[data-sym]');
        if (b) openChart(b.dataset.sym);
      });
    });

    $('cr-heat-period').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.heat) return;
      state.heat = b.dataset.v;
      savePrefs();
      paintHeat();
      hideTip();
    });
    const map = $('cr-heat');
    map.addEventListener('click', function (e) {
      const tile = e.target.closest('.cr-hm-tile');
      if (!tile) { hideTip(); return; }
      const row = state.byId[tile.dataset.id];
      if (!row) return;
      if (canHover) openChart(row.symbol);
      else showTip(tile, null);
    });
    if (canHover) {
      map.addEventListener('mousemove', function (e) {
        const tile = e.target.closest('.cr-hm-tile');
        if (tile) showTip(tile, e); else hideTip();
      });
      map.addEventListener('mouseleave', hideTip);
    }
    $('cr-heat-tip').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-sym]');
      if (b) openChart(b.dataset.sym);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#cr-heat, #cr-heat-tip')) hideTip();
    });
    const sizeKey = () => map.clientWidth + 'x' + map.clientHeight;
    let rt = null;
    const onResize = function () {
      clearTimeout(rt);
      rt = setTimeout(function () { if (sizeKey() !== state.heatSize) renderHeat(); }, 120);
    };
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(map);
    else window.addEventListener('resize', onResize);

    $('cr-conv-amount').value = state.conv.amount;
    $('cr-conv-unit').value = ['coin', 'USD', 'VND'].indexOf(state.conv.unit) >= 0 ? state.conv.unit : 'coin';
    $('cr-conv-amount').addEventListener('input', function () { state.conv.amount = this.value; savePrefs(); renderConv(); });
    $('cr-conv-coin').addEventListener('change', function () { state.conv.coin = this.value; savePrefs(); renderConv(); });
    $('cr-conv-unit').addEventListener('change', function () { state.conv.unit = this.value; savePrefs(); renderConv(); });
    $('cr-conv-rate').addEventListener('input', function () {
      const v = cr.parseNum(this.value);
      state.userRate = v > 0 ? v : null;
      savePrefs();
      renderConv(true);
    });
    if (state.userRate) $('cr-conv-rate').value = cr.fmtNum(state.userRate, 0);

    syncSeg($('cr-view'), state.view);
    syncSeg($('cr-heat-period'), state.heat);
  }

  function syncSeg(el, v) {
    el.querySelectorAll('button[data-v]').forEach(function (b) {
      const on = b.dataset.v === v;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  // ---------- Toàn thị trường ----------

  function renderGlobal(g) {
    state.global = g;
    const stat = (label, value, extra, cls) =>
      '<div class="cr-stat' + (cls ? ' ' + cls : '') + '"><span class="cr-stat-k dim">' + label + '</span><b class="cr-stat-v">' + value + '</b>' +
      (extra ? '<span class="cr-stat-x">' + extra + '</span>' : '') + '</div>';
    const dom = (v) => '<span class="cr-dom"><i style="width:' + Math.max(0, Math.min(100, v || 0)).toFixed(1) + '%"></i></span>';
    $('cr-global').innerHTML =
      stat('Tổng vốn hóa', cr.fmtBig(g.cap, 'USD'), pctHtml(g.capChg24h) + ' <span class="dim">24 giờ</span>', 'cr-stat-main') +
      stat('Khối lượng 24 giờ', cr.fmtBig(g.vol, 'USD'), g.cap > 0 && g.vol > 0 ? '<span class="dim">bằng ' + cr.fmtNum(g.vol / g.cap * 100, 1) + '% vốn hóa</span>' : '') +
      stat('Tỷ trọng Bitcoin', g.btcDom != null ? cr.fmtNum(g.btcDom, 1) + '%' : '—', dom(g.btcDom)) +
      stat('Tỷ trọng Ethereum', g.ethDom != null ? cr.fmtNum(g.ethDom, 1) + '%' : '—', dom(g.ethDom)) +
      stat('Số coin', cr.fmtNum(g.coins, 0), g.markets ? '<span class="dim">' + cr.fmtNum(g.markets, 0) + ' sàn giao dịch</span>' : '') +
      (g.stale ? '<p class="cr-note dim cr-stat-stale">Số liệu lúc ' + clock(g.at) + ' (CoinGecko tạm không phản hồi).</p>' : '');
  }

  // ---------- Biểu đồ nhỏ dùng chung (vốn hóa 7 ngày, Sợ hãi & Tham lam) ----------
  // Vùng vẽ SVG co giãn theo khung (viewBox 1000 × H, preserveAspectRatio none, nét không giãn), nhãn trục là HTML.
  // Rê chuột / chạm / kéo ngang / phím mũi tên → vạch dò + dòng đọc số ở trên; rời khỏi biểu đồ → về điểm mới nhất.
  // cfg: { n, H, x(i) → 0..1000, y(i) → 0..H (chấm, tùy chọn), body (SVG), grid [{ y, text }], ticks [{ x, text }], read(i) → HTML, label }
  const CH_W = 1000;
  function chartHtml(cfg) {
    const pctX = (x) => (x / CH_W * 100).toFixed(2) + '%';
    const pctY = (y) => (y / cfg.H * 100).toFixed(2) + '%';
    const grid = (cfg.grid || []).map((g) => '<line class="cr-ch-grid" x1="0" x2="' + CH_W + '" y1="' + g.y.toFixed(2) + '" y2="' + g.y.toFixed(2) + '"/>').join('');
    const ylab = (cfg.grid || []).map((g) => g.text ? '<span class="cr-ch-yl" style="top:' + pctY(g.y) + '">' + esc(g.text) + '</span>' : '').join('');
    const xlab = (cfg.ticks || []).map((t) => '<span style="left:' + pctX(t.x) + '">' + esc(t.text) + '</span>').join('');
    return '<div class="cr-ch-read" aria-live="polite"></div>' +
      '<div class="cr-ch-plot" tabindex="0" role="img" aria-label="' + esc(cfg.label || '') + '">' +
      '<svg viewBox="0 0 ' + CH_W + ' ' + cfg.H + '" preserveAspectRatio="none" aria-hidden="true">' + grid + cfg.body + '</svg>' +
      ylab + '<i class="cr-ch-cur" hidden></i><i class="cr-ch-dot" hidden></i></div>' +
      '<div class="cr-ch-x" aria-hidden="true">' + xlab + '</div>';
  }

  function mountChart(box, cfg) {
    box.innerHTML = chartHtml(cfg);
    box._ch = cfg;
    const plot = box.querySelector('.cr-ch-plot');
    const show = function (i) {
      const c = box._ch;
      if (!c || !c.n) return;
      i = Math.max(0, Math.min(c.n - 1, i));
      c.idx = i;
      const cur = box.querySelector('.cr-ch-cur'), dot = box.querySelector('.cr-ch-dot');
      cur.hidden = false;
      cur.style.left = (c.x(i) / CH_W * 100).toFixed(2) + '%';
      if (c.y) {
        dot.hidden = false;
        dot.style.left = cur.style.left;
        dot.style.top = (c.y(i) / c.H * 100).toFixed(2) + '%';
      }
      box.querySelector('.cr-ch-read').innerHTML = c.read(i);
    };
    const pick = function (ev) {
      const c = box._ch, r = plot.getBoundingClientRect();
      if (!c || !r.width) return;
      const fx = (ev.clientX - r.left) / r.width * CH_W;
      let best = 0, d = Infinity;
      for (let i = 0; i < c.n; i++) { const e = Math.abs(c.x(i) - fx); if (e < d) { d = e; best = i; } }
      show(best);
    };
    plot.addEventListener('pointermove', pick);
    plot.addEventListener('pointerdown', pick);
    plot.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') show(box._ch.n - 1); });
    plot.addEventListener('keydown', function (ev) {
      const c = box._ch;
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[ev.key];
      if (!c || step == null) return;
      ev.preventDefault();
      show((c.idx == null ? c.n - 1 : c.idx) + step);
    });
    show(cfg.n - 1);
  }

  // Mốc nửa đêm (giờ máy) trong khoảng [t0, t1] → nhãn ngày trên trục thời gian.
  function dayTicks(t0, t1, xOf, max) {
    const out = [];
    const d = new Date(t0);
    d.setHours(24, 0, 0, 0);
    for (let t = d.getTime(); t < t1; t += 86400000) out.push({ x: xOf(t), text: dayMonth(t) });
    const keep = out.filter((k) => k.x > 30 && k.x < CH_W - 30);
    if (keep.length <= max) return keep;
    const every = Math.ceil(keep.length / max);
    return keep.filter((k, i) => i % every === 0);
  }

  // ---------- Toàn thị trường: vốn hóa 7 ngày, cơ cấu, độ rộng, theo nhóm ----------

  function renderMarket() {
    const rows = state.rows;
    if (!rows.length) return;
    renderCapChart(cr.capHistory(rows, state.marketsAt || Date.now()));
    const comp = cr.composition(rows, state.global);
    $('cr-comp').innerHTML = comp.length
      ? '<div class="cr-comp-bar" role="img" aria-label="' + esc(comp.map((c) => c.name + ' ' + cr.fmtNum(c.pct, 1) + '%').join(', ')) + '">' +
        comp.map((c) => c.pct > 0 ? '<i class="cr-cp-' + c.id + '" style="width:' + c.pct.toFixed(2) + '%"></i>' : '').join('') + '</div>' +
        '<ul class="cr-comp-leg">' + comp.map((c) =>
          '<li><i class="cr-cp-' + c.id + '"></i><span>' + esc(c.name) + '</span><b>' + cr.fmtNum(c.pct, 1) + '%</b></li>').join('') + '</ul>'
      : '<p class="cr-note dim">Đang chờ số liệu toàn thị trường…</p>';
    const bar = function (label, b) {
      if (!b.total) return '';
      const w = (v) => (v / b.total * 100).toFixed(2) + '%';
      return '<div class="cr-br-row"><span class="cr-br-k dim">' + label + '</span>' +
        '<div class="cr-br-bar" role="img" aria-label="' + b.up + ' coin tăng, ' + b.down + ' coin giảm, ' + b.flat + ' coin đứng giá">' +
        '<i class="cr-br-up" style="width:' + w(b.up) + '"></i><i class="cr-br-flat" style="width:' + w(b.flat) + '"></i><i class="cr-br-down" style="width:' + w(b.down) + '"></i></div>' +
        '<span class="cr-br-n"><b class="up">' + b.up + '</b> <span class="dim">/</span> <b class="down">' + b.down + '</b></span></div>';
    };
    $('cr-breadth').innerHTML = bar('24 giờ', cr.breadth(rows, 'chg24h')) + bar('7 ngày', cr.breadth(rows, 'chg7d')) +
      '<p class="cr-note dim">Số coin tăng / giảm, không tính stablecoin và token gói.</p>';
    const cats = cr.categoryPerf(rows);
    $('cr-cats').innerHTML = cats.length ? '<li class="cr-cat-h dim"><span>Nhóm</span><span>24 giờ</span><span>7 ngày</span></li>' +
      cats.map((c) => '<li><span>' + esc(c.name) + ' <span class="dim">· ' + c.n + '</span></span>' + pctHtml(c.chg24h) + pctHtml(c.chg7d) + '</li>').join('')
      : '<li class="dim">Chưa đủ số liệu.</li>';
  }

  function renderCapChart(h) {
    const box = $('cr-cap');
    if (!h || h.values.length < 3) {
      box.innerHTML = '<p class="cr-wait dim">Chưa đủ số liệu để vẽ.</p>';
      $('cr-cap-chg').innerHTML = '';
      return;
    }
    const v = h.values, n = v.length, H = 200, t0 = h.times[0], t1 = h.times[n - 1];
    let lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    const mg = (hi - lo) * 0.12 || hi * 0.01 || 1;
    lo -= mg; hi += mg;
    const xOf = (t) => t1 > t0 ? (t - t0) / (t1 - t0) * CH_W : 0;
    const x = (i) => xOf(h.times[i]);
    const y = (i) => H - (v[i] - lo) / (hi - lo) * H;
    let line = '';
    for (let i = 0; i < n; i++) line += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(i).toFixed(1);
    const chg = (v[n - 1] / v[0] - 1) * 100;
    const cls = cr.sign(chg) || 'ref';
    const grid = [0.2, 0.5, 0.8].map(function (f) { const val = lo + (hi - lo) * (1 - f); return { y: H * f, text: cr.fmtBig(val, 'USD') }; });
    mountChart(box, {
      n: n, H: H, x: x, y: y, grid: grid,
      ticks: dayTicks(t0, t1, xOf, 7),
      label: 'Vốn hóa cộng dồn ' + h.coins + ' coin lớn nhất trong 7 ngày, thay đổi ' + cr.fmtPct(chg),
      body: '<path class="cr-ch-area cr-ch-' + cls + '" d="' + line + 'L' + x(n - 1).toFixed(1) + ' ' + H + 'L' + x(0).toFixed(1) + ' ' + H + 'Z"/>' +
        '<path class="cr-ch-line cr-ch-' + cls + '" d="' + line + '"/>',
      read: function (i) {
        const d = new Date(h.times[i]);
        const when = i === n - 1 ? 'Hiện tại' : dayMonth(h.times[i]) + ' ' + pad(d.getHours()) + ':00';
        return '<span class="dim">' + when + '</span> <b>' + cr.fmtBig(v[i], 'USD') + '</b> ' +
          (i ? pctHtml((v[i] / v[0] - 1) * 100) + ' <span class="dim">so với đầu kỳ</span>' : '<span class="dim">đầu kỳ</span>');
      },
    });
    $('cr-cap-chg').innerHTML = pctHtml(chg) + ' <span class="dim">7 ngày</span>';
  }

  // ---------- Sợ hãi & Tham lam ----------

  function syncFngDays() {
    document.querySelectorAll('#cr-fng-days button').forEach(function (b) {
      const on = +b.dataset.d === state.fngDays;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  function renderFng(r) {
    state.fng = r;
    const list = r.list;
    const now = list[0];
    const cx = 100, cy = 100, R = 80;
    const pt = (v, rad) => {
      const a = Math.PI * (1 - v / 100);
      return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy - rad * Math.sin(a)).toFixed(2);
    };
    const bounds = [0, 25, 45, 56, 76, 100];
    let arcs = '';
    cr.FNG_LEVELS.forEach(function (lv, i) {
      const a = bounds[i] + (i ? 0.8 : 0), b = bounds[i + 1] - (i < 4 ? 0.8 : 0);
      arcs += '<path class="cr-fg-' + lv.level + '" d="M' + pt(a, R) + ' A' + R + ' ' + R + ' 0 0 1 ' + pt(b, R) + '"/>';
    });
    const needle = '<line class="cr-fng-needle" x1="' + cx + '" y1="' + cy + '" x2="' + pt(now.value, R - 18).replace(' ', '" y2="') + '"/>' +
      '<circle class="cr-fng-hub" cx="' + cx + '" cy="' + cy + '" r="5"/>';
    const gauge = '<svg class="cr-fng-gauge" viewBox="0 0 200 112" role="img" aria-label="Chỉ số ' + now.value + ' – ' + esc(now.label) + '">' +
      '<g class="cr-fng-arcs">' + arcs + '</g>' + needle + '</svg>';

    const at = (days) => list.find((x) => now.time - x.time >= days * 86400000 - 3600000);
    const past = [['Hôm qua', at(1)], ['Tuần trước', at(7)], ['Tháng trước', at(29)]].map(function (p) {
      const x = p[1];
      return '<div class="cr-fng-past"><span class="dim">' + p[0] + '</span>' +
        (x ? '<b class="cr-fgt-' + x.level + '">' + x.value + '</b><span class="cr-fng-lbl">' + esc(x.label) + '</span>' : '<b>—</b>') + '</div>';
    }).join('');

    const hist = list.filter((x) => now.time - x.time < state.fngDays * 86400000 - 3600000).reverse();
    $('cr-fng').innerHTML =
      '<div class="cr-fng-top">' + gauge +
      '<div class="cr-fng-now"><b class="cr-fng-val cr-fgt-' + now.level + '">' + now.value + '</b><span class="cr-fng-lbl cr-fgt-' + now.level + '">' + esc(now.label) + '</span></div></div>' +
      '<div class="cr-fng-pasts">' + past + '</div>' +
      '<div id="cr-fng-ch" class="cr-ch cr-ch-fng"></div>' +
      '<p class="cr-note dim">' + hist.length + ' ngày gần nhất · cập nhật ' + dayMonth(now.time) + (r.stale ? ' (số liệu cũ)' : '') +
      ' · Chạm hoặc rê chuột vào biểu đồ để xem từng ngày.</p>';
    renderFngChart(hist);
  }

  // Cột theo ngày (0–100), màu theo vùng; nền 5 dải vùng mờ; lưới 25 / 50 / 75.
  function renderFngChart(hist) {
    const box = $('cr-fng-ch');
    const n = hist.length, H = 100;
    if (!n) { box.innerHTML = ''; return; }
    const bw = CH_W / n, gap = n > 120 ? 0 : Math.min(bw * 0.25, 4);
    const x = (i) => (i + 0.5) * bw;
    const zones = [[0, 25, 'xf'], [25, 45, 'f'], [45, 56, 'n'], [56, 76, 'g'], [76, 100, 'xg']].map((z) =>
      '<rect class="cr-fng-zone cr-fg-' + z[2] + '" x="0" width="' + CH_W + '" y="' + (H - z[1]) + '" height="' + (z[1] - z[0]) + '"/>').join('');
    const bars = hist.map(function (d, i) {
      const h = Math.max(1.5, d.value);
      return '<rect class="cr-fg-' + d.level + '" x="' + (i * bw + gap / 2).toFixed(2) + '" y="' + (H - h).toFixed(2) +
        '" width="' + Math.max(0.6, bw - gap).toFixed(2) + '" height="' + h.toFixed(2) + '"/>';
    }).join('');
    const t0 = hist[0].time, t1 = hist[n - 1].time;
    const step = n > 1 ? (t1 - t0) / (n - 1) : 86400000;
    const xOf = (t) => (t - t0) / (step || 1) * bw + bw / 2;
    const marks = n <= 31 ? [0, Math.round((n - 1) / 3), Math.round((n - 1) * 2 / 3), n - 1] : [0, Math.round((n - 1) / 2), n - 1];
    const ticks = marks.filter((v, i, a) => a.indexOf(v) === i).map((i) => ({ x: Math.min(CH_W - 20, Math.max(20, xOf(hist[i].time))), text: dayMonth(hist[i].time) }));
    mountChart(box, {
      n: n, H: H, x: x,
      grid: [{ y: 25, text: '75' }, { y: 50, text: '50' }, { y: 75, text: '25' }],
      ticks: ticks,
      label: 'Chỉ số Sợ hãi & Tham lam ' + n + ' ngày gần nhất',
      body: '<g class="cr-fng-zones">' + zones + '</g><g class="cr-fng-bars">' + bars + '</g>',
      read: function (i) {
        const d = hist[i];
        const prev = i ? hist[i - 1] : null;
        const diff = prev ? d.value - prev.value : null;
        return '<span class="dim">' + dayMonth(d.time) + (i === n - 1 ? ' (mới nhất)' : '') + '</span> <b class="cr-fgt-' + d.level + '">' + d.value + '</b> ' +
          '<span class="cr-fgt-' + d.level + '">' + esc(d.label) + '</span>' +
          (diff != null ? ' <span class="dim">' + (diff > 0 ? '+' : '') + diff + ' so với hôm trước</span>' : '');
      },
    });
  }

  // ---------- Bảng coin ----------

  function renderTable() {
    syncSeg($('cr-view'), state.view);
    document.querySelectorAll('.cr-table th[data-sort]').forEach(function (th) {
      const on = th.dataset.sort === state.sortKey;
      th.classList.toggle('cr-sorted', on);
      th.classList.toggle('asc', on && state.sortDir === 1);
      th.classList.toggle('desc', on && state.sortDir === -1);
      th.setAttribute('aria-sort', on ? (state.sortDir === 1 ? 'ascending' : 'descending') : 'none');
    });
    const list = cr.sortRows(cr.filterRows(state.rows, state.q, state.watch, state.view === 'watch'), state.sortKey, state.sortDir);
    state.cells = {};
    const body = $('cr-rows');
    if (!state.rows.length) return;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="11" class="cr-empty dim">' +
        (state.view === 'watch' && !state.watch.size ? 'Chưa có coin theo dõi. Bấm ☆ ở đầu dòng để thêm.' : 'Không có coin phù hợp.') + '</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (r) {
      const on = state.watch.has(r.id);
      const spark = cr.sparkPath(r.spark, 100, 32, 56);
      return '<tr data-id="' + esc(r.id) + '" tabindex="0">' +
        '<td class="cr-star-col"><button type="button" class="cr-star' + (on ? ' on' : '') + '" data-star="' + esc(r.id) + '" aria-pressed="' + on +
          '" aria-label="Theo dõi ' + esc(r.name) + '">' + (on ? '★' : '☆') + '</button></td>' +
        '<td class="cr-num cr-opt dim">' + (r.rank || '—') + '</td>' +
        '<td class="cr-left"><span class="cr-coin">' + safeImg(r.image, 'cr-logo') +
          '<span class="cr-coin-t"><b>' + esc(r.symbol) + '</b><span class="cr-coin-n dim">' + esc(r.name) + '</span></span></span></td>' +
        '<td class="cr-num cr-price">' + cr.fmtPrice(r.price) + '</td>' +
        '<td class="cr-num cr-opt">' + pctHtml(r.chg1h) + '</td>' +
        '<td class="cr-num cr-c24">' + pctHtml(r.chg24h) + '</td>' +
        '<td class="cr-num cr-opt">' + pctHtml(r.chg7d) + '</td>' +
        '<td class="cr-num cr-opt cr-cap">' + cr.fmtBig(r.cap) + '</td>' +
        '<td class="cr-num cr-opt2">' + cr.fmtBig(r.vol) + '</td>' +
        '<td class="cr-opt2 cr-spark-col">' + (spark ? '<svg class="cr-spark ' + (r.chg7d >= 0 ? 'up' : 'down') +
          '" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d="' + spark + '"/></svg>' : '') + '</td>' +
        '<td class="go-chart-col">' + chartBtn(r.symbol) + '</td></tr>';
    }).join('');
    body.querySelectorAll('tr[data-id]').forEach(function (tr) {
      state.cells[tr.dataset.id] = { price: tr.querySelector('.cr-price'), c24: tr.querySelector('.cr-c24'), cap: tr.querySelector('.cr-cap') };
    });
  }

  // ---------- Tăng / giảm mạnh ----------

  function renderMovers() {
    if (!state.rows.length) return;
    const m = cr.movers(state.rows, MOVER_N, MOVER_MIN_VOL);
    const item = (r) => '<li><button type="button" class="cr-mv" data-sym="' + esc(r.symbol) + '">' + safeImg(r.image, 'cr-logo') +
      '<span class="cr-mv-s"><b>' + esc(r.symbol) + '</b><span class="dim">' + cr.fmtUsd(r.price) + '</span></span>' +
      '<span class="cr-mv-p ' + cr.sign(r.chg24h) + '">' + cr.fmtPct(r.chg24h) + '</span></button></li>';
    const col = (title, cls, list) => '<div class="cr-mv-col"><h3 class="cr-sub ' + cls + '">' + title + '</h3>' +
      (list.length ? '<ul class="cr-mv-list">' + list.map(item).join('') + '</ul>' : '<p class="dim cr-wait">Không có coin nào.</p>') + '</div>';
    $('cr-movers').innerHTML = col('Tăng mạnh', 'up', m.up) + col('Giảm mạnh', 'down', m.down);
  }

  // ---------- Đang được quan tâm ----------

  function renderTrending(r) {
    const list = r.coins.slice(0, 10);
    if (!list.length) { $('cr-trend').innerHTML = '<li class="dim">Chưa có dữ liệu.</li>'; return; }
    $('cr-trend').innerHTML = list.map(function (c, i) {
      return '<li><button type="button" class="cr-tr" data-sym="' + esc(c.symbol) + '"><span class="cr-tr-i dim">' + (i + 1) + '</span>' +
        safeImg(c.thumb, 'cr-logo') +
        '<span class="cr-tr-n"><b>' + esc(c.symbol) + '</b><span class="dim">' + esc(c.name) + (c.rank ? ' · #' + c.rank : '') + '</span></span>' +
        '<span class="cr-tr-p"><span>' + (c.price != null ? cr.fmtUsd(c.price) : '') + '</span>' + (c.chg24h != null ? pctHtml(c.chg24h) : '') + '</span>' +
        '</button></li>';
    }).join('');
  }

  // ---------- Bản đồ nhiệt ----------

  function renderHeat() {
    const map = $('cr-heat');
    const W = map.clientWidth, H = map.clientHeight;
    state.heatSize = W + 'x' + H;
    if (!state.rows.length || !(W > 0) || !(H > 0)) return;
    const L = hm.layout(cr.heatmapGroups(state.rows, { n: HEAT_N }), W, H, { header: HEADER_H, gap: 3 });
    const px = (v) => Math.round(v * 10) / 10 + 'px';
    const box = (r) => 'left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h);
    let html = L.groups.map(function (g) {
      return '<div class="cr-hm-group" style="' + box(g) + '">' +
        (g.header ? '<span class="cr-hm-gname">' + esc(g.group.name) + '</span>' : '') + '</div>';
    }).join('');
    html += L.tiles.map(function (t) {
      const r = t.item.row;
      const sym = r.symbol;
      const fs = Math.max(9, Math.min(28, t.w / (sym.length * 0.72 + 1.2), t.h / 2.6));
      let inner = '';
      if (t.w >= 26 && t.h >= 14) {
        inner = '<b class="cr-hm-sym" style="font-size:' + fs.toFixed(1) + 'px">' + esc(sym) + '</b>';
        if (t.h >= fs * 2.3 && t.w >= 40) inner += '<span class="cr-hm-pct" style="font-size:' + Math.max(9, fs * 0.62).toFixed(1) + 'px"></span>';
      }
      return '<div class="cr-hm-tile" data-id="' + esc(r.id) + '" style="' + box(t) + '">' + inner + '</div>';
    }).join('');
    map.innerHTML = html;
    paintHeat();
  }

  function paintHeat() {
    syncSeg($('cr-heat-period'), state.heat);
    const key = state.heat;
    $('cr-heat').querySelectorAll('.cr-hm-tile').forEach(function (el) {
      const r = state.byId[el.dataset.id];
      const v = r ? r[key] : null;
      const b = cr.bucket(v, key);
      el.className = 'cr-hm-tile cr-b-' + (b || 'na');
      const p = el.querySelector('.cr-hm-pct');
      if (p) p.textContent = cr.fmtPct(v);
    });
    renderLegend();
    if (state.tipId && !$('cr-heat-tip').hidden) {
      const el = $('cr-heat').querySelector('.cr-hm-tile[data-id="' + state.tipId + '"]');
      if (el) fillTip(el);
    }
  }

  function renderLegend() {
    const steps = cr.STEPS[state.heat];
    const lv = steps.length + 1;
    const f = (x) => cr.fmtNum(x, Number.isInteger(x) ? 0 : 1);
    const range = (k) => {
      const lo = k === 1 ? 0 : steps[k - 2], hi = steps[k - 1];
      return hi == null ? '≥ ' + f(lo) + '%' : f(lo) + '–' + f(hi) + '%';
    };
    let sw = '';
    for (let k = lv; k >= 1; k--) sw += '<i class="cr-b-d' + k + '" title="Giảm ' + range(k) + '"></i>';
    sw += '<i class="cr-b-z" title="Đứng giá"></i>';
    for (let k = 1; k <= lv; k++) sw += '<i class="cr-b-u' + k + '" title="Tăng ' + range(k) + '"></i>';
    $('cr-heat-legend').innerHTML = '<span class="cr-scale">Giảm ' + sw + ' Tăng</span>' +
      '<span class="dim">Top ' + HEAT_N + ' theo vốn hóa (không tính stablecoin, token gói) · diện tích ô = vốn hóa · màu = % thay đổi ' +
      HEAT_LABEL[state.heat] + (canHover ? ' · nhấn vào ô để xem biểu đồ' : ' · chạm vào ô để xem chi tiết') + '</span>';
  }

  function fillTip(tile) {
    const r = state.byId[tile.dataset.id];
    if (!r) return false;
    const c = cr.category(r.symbol);
    const chart = chartOf(r.symbol);
    $('cr-heat-tip').innerHTML =
      '<div class="cr-tip-h">' + safeImg(r.image, 'cr-logo') + '<b>' + esc(r.name) + '</b> <span class="dim">' + esc(r.symbol) + ' · ' + esc(c.name) + '</span></div>' +
      '<div>Giá <b>' + cr.fmtUsd(r.price) + '</b>' + (r.live ? ' <span class="dim">· realtime</span>' : '') + '</div>' +
      '<div class="cr-tip-g"><span class="dim">1 giờ</span>' + pctHtml(r.chg1h) + '<span class="dim">24 giờ</span>' + pctHtml(r.chg24h) +
        '<span class="dim">7 ngày</span>' + pctHtml(r.chg7d) + '</div>' +
      '<div class="dim">Vốn hóa ' + cr.fmtBig(r.cap, 'USD') + ' · hạng ' + (r.rank || '—') + '</div>' +
      '<div class="dim">KL 24 giờ ' + cr.fmtBig(r.vol, 'USD') + '</div>' +
      (!canHover && chart ? '<button type="button" class="btn btn-sm cr-tip-open" data-sym="' + esc(r.symbol) + '">Xem biểu đồ ' + esc(r.symbol) + '</button>' : '');
    return true;
  }

  function showTip(tile, ev) {
    const tip = $('cr-heat-tip');
    if (!fillTip(tile)) return;
    state.tipId = tile.dataset.id;
    tip.hidden = false;
    const wrap = tip.parentElement.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x, y;
    if (ev) {
      x = ev.clientX - wrap.left + 14;
      y = ev.clientY - wrap.top + 14;
      if (x + tw > wrap.width) x = ev.clientX - wrap.left - tw - 14;
      if (y + th > wrap.height) y = ev.clientY - wrap.top - th - 14;
    } else {
      const r = tile.getBoundingClientRect();
      x = r.left - wrap.left + r.width / 2 - tw / 2;
      y = r.bottom - wrap.top + 6;
      if (y + th > wrap.height) y = r.top - wrap.top - th - 6;
    }
    tip.style.left = Math.max(4, Math.min(x, wrap.width - tw - 4)) + 'px';
    tip.style.top = Math.max(4, Math.min(y, wrap.height - th - 4)) + 'px';
  }

  function hideTip() { $('cr-heat-tip').hidden = true; state.tipId = null; }

  // ---------- Phái sinh ----------

  function renderDeriv(f, oi, pairs) {
    const rows = pairs.filter((p) => f.map[p]);
    let sum = 0, n = 0;
    const body = rows.map(function (p) {
      const x = f.map[p];
      const o = oi[p];
      const ratePct = x.rate != null ? x.rate * 100 : null;
      if (ratePct != null) { sum += ratePct; n++; }
      const oiUsd = o && x.mark > 0 ? o.oi * x.mark : null;
      const basis = x.mark > 0 && x.index > 0 ? (x.mark / x.index - 1) * 100 : null;
      return '<tr><td class="cr-left"><button type="button" class="cr-link" data-sym="' + esc(p.replace(/USDT$/, '')) + '"><b>' + esc(p.replace(/USDT$/, '')) +
          '</b><span class="dim">/USDT</span></button></td>' +
        '<td class="cr-num">' + cr.fmtPrice(x.mark) + '</td>' +
        '<td class="cr-num cr-opt">' + pctHtml(basis, 3) + '</td>' +
        '<td class="cr-num"><span class="' + cr.sign(ratePct == null ? null : ratePct * 100) + '">' + (ratePct == null ? '—' : (ratePct > 0 ? '+' : '') + cr.fmtNum(ratePct, 4) + '%') + '</span></td>' +
        '<td class="cr-num cr-opt2">' + (ratePct == null ? '—' : pctHtml(ratePct * 3 * 365, 1)) + '</td>' +
        '<td class="cr-num">' + cr.fmtBig(oiUsd) + '</td>' +
        '<td class="cr-num cr-opt">' + (x.nextTime ? clock(x.nextTime) : '—') + '</td></tr>';
    }).join('');
    const avg = n ? sum / n : null;
    $('cr-deriv').innerHTML =
      '<div class="cr-table-wrap cr-deriv-wrap"><table class="cr-table cr-deriv-table"><thead><tr>' +
      '<th class="cr-left">Hợp đồng</th><th class="cr-num">Giá đánh dấu</th><th class="cr-num cr-opt" title="Giá đánh dấu so với giá chỉ số giao ngay">Chênh lệch</th>' +
      '<th class="cr-num">Funding</th><th class="cr-num cr-opt2" title="Funding × 3 lần/ngày × 365 ngày">Năm hóa</th>' +
      '<th class="cr-num" title="Khối lượng hợp đồng mở quy ra USD">OI (USD)</th><th class="cr-num cr-opt">Trả lúc</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table></div>' +
      (avg != null ? '<p class="cr-note">Funding trung bình: <b class="' + cr.sign(avg * 100) + '">' + (avg > 0 ? '+' : '') + cr.fmtNum(avg, 4) + '%</b> ' +
        '<span class="dim">— ' + (avg > 0.02 ? 'bên mua đang trả phí cao, dễ có nhịp xả đòn bẩy' : avg > 0 ? 'nghiêng nhẹ về mua' : avg < -0.005 ? 'bên bán chiếm ưu thế, dễ có nhịp ép bán khống' : 'cân bằng') +
        (f.stale ? ' · số liệu lúc ' + clock(f.at) : '') + '</span></p>' : '');
    $('cr-deriv').querySelectorAll('button[data-sym]').forEach(function (b) {
      b.addEventListener('click', function () { openChart(b.dataset.sym); });
    });
  }

  // ---------- Quy đổi ----------

  function fillConvCoins() {
    const sel = $('cr-conv-coin');
    const cur = state.byId[state.conv.coin] ? state.conv.coin : (state.rows[0] && state.rows[0].id);
    sel.innerHTML = state.rows.map((r) => '<option value="' + esc(r.id) + '">' + esc(r.symbol) + ' – ' + esc(r.name) + '</option>').join('');
    if (cur) { sel.value = cur; state.conv.coin = cur; }
  }

  function rate() { return state.userRate || state.vcbRate || null; }

  function renderConv(fromRateInput) {
    const out = $('cr-conv-out');
    const row = state.byId[state.conv.coin];
    const usdVnd = rate();
    if (!fromRateInput && !state.userRate && state.vcbRate && document.activeElement !== $('cr-conv-rate')) {
      $('cr-conv-rate').value = cr.fmtNum(state.vcbRate, 0);
    }
    $('cr-conv-note').textContent = state.userRate
      ? 'Đang dùng tỷ giá tự nhập.' + (state.vcbRate ? ' Tỷ giá bán Vietcombank: ' + cr.fmtNum(state.vcbRate, 0) + ' (xóa ô để dùng).' : '')
      : state.vcbRate ? 'Tỷ giá bán USD của Vietcombank' + (state.vcbAt ? ' lúc ' + clock(state.vcbAt) + ' ' + dayMonth(state.vcbAt) : '') + '.'
        : 'Chưa lấy được tỷ giá Vietcombank — nhập tỷ giá để quy đổi sang VND.';
    if (!row) { out.innerHTML = '<p class="cr-wait dim">Đang chờ giá coin…</p>'; return; }
    const prices = { USD: 1, VND: usdVnd || null };
    prices[row.symbol] = row.price;
    const amount = cr.parseNum(state.conv.amount);
    const unit = state.conv.unit === 'USD' || state.conv.unit === 'VND' ? state.conv.unit : row.symbol;
    if (amount == null) { out.innerHTML = '<p class="cr-wait dim">Nhập số lượng.</p>'; return; }
    const line = (k, v) => '<div class="cr-conv-row"><span class="dim">' + k + '</span><b>' + v + '</b></div>';
    let html = '';
    const unitLabel = unit === row.symbol ? esc(row.symbol) : unit;
    html += '<div class="cr-conv-from">' + esc(cr.fmtQty(amount)) + ' ' + unitLabel + ' =</div>';
    if (unit !== row.symbol) {
      const c = cr.convert(amount, unit, row.symbol, prices);
      html += line(esc(row.symbol), c == null ? '—' : cr.fmtQty(c) + ' ' + esc(row.symbol));
    }
    if (unit !== 'USD') html += line('USD', cr.fmtUsd(cr.convert(amount, unit, 'USD', prices)));
    if (unit !== 'VND') html += line('VND', usdVnd ? cr.fmtVnd(cr.convert(amount, unit, 'VND', prices)) : '<span class="dim">cần tỷ giá</span>');
    html += '<p class="cr-note dim">Giá 1 ' + esc(row.symbol) + ' = ' + cr.fmtUsd(row.price) + (row.live ? ' (realtime)' : '') + '</p>';
    out.innerHTML = html;
  }

  // ---------- Tin tức ----------

  function renderNews(items) {
    if (!items.length) { $('cr-news').innerHTML = '<li class="dim">Chưa có tin tiền mã hóa trong 7 ngày gần nhất.</li>'; return; }
    $('cr-news').innerHTML = items.map(function (it) {
      const link = /^https?:\/\//.test(it.link || '') ? it.link : '';
      const t = it.time ? it.time * 1000 : 0;
      const title = esc(it.title || '');
      return '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : '<span>' + title + '</span>') +
        '<span class="cr-news-m dim">' + esc(it.source || '') + (t ? ' · ' + ago(t) : '') + '</span></li>';
    }).join('');
  }

  // ---------- Hộp chi tiết một coin + cảnh báo giá ----------
  // Bấm dòng bảng → hộp chi tiết (giá realtime, thống kê, đường 7 ngày, tin liên quan, mở Đồ thị kỹ thuật, theo dõi).
  // Cảnh báo giá dùng hàm thuần VST.priceAlerts, lưu riêng localStorage ALERT_KEY (không trộn với cảnh báo cổ phiếu);
  // chỉ kiểm khi trang Coin đang mở, theo giá realtime Binance (tăng / giảm % so với giá 24 giờ trước).
  const ALERT_KEY = 'vst.crypto.alerts.v1';
  const pa = VST.priceAlerts;
  const detail = { id: null };
  state.alerts = loadAlerts();
  state.alertPrev = {};
  buildDetail();

  function loadAlerts() {
    if (!pa) return [];
    try { return pa.normalize(JSON.parse(localStorage.getItem(ALERT_KEY) || '[]')); } catch (e) { return []; }
  }
  function saveAlerts() {
    try { localStorage.setItem(ALERT_KEY, JSON.stringify(state.alerts)); } catch (e) { /* bỏ qua */ }
  }
  function alertText(a) {
    const o = pa.op(a.op);
    return o.label.replace(' (%)', '') + ' ' + (o.unit === 'pct' ? cr.fmtNum(a.value, 2) + '%' : cr.fmtUsd(a.value));
  }

  function checkAlerts(changed) {
    if (!pa || !state.alerts.length) return;
    let fired = false;
    changed.forEach(function (c) {
      const row = state.byId[c.id];
      if (!row) return;
      const prev = state.alertPrev[row.symbol];
      state.alertPrev[row.symbol] = row.price;
      state.alerts.forEach(function (a) {
        if (a.symbol !== row.symbol || !pa.check(a, prev, { price: row.price, pct: row.chg24h })) return;
        a.firedAt = Date.now(); a.firedPrice = row.price;
        fired = true;
        const msg = 'Cảnh báo giá ' + row.symbol + ': ' + alertText(a) + ' (giá ' + cr.fmtUsd(row.price) + ').';
        $('notice-text').textContent = msg;
        $('notice').hidden = false;
        try {
          if (window.Notification && Notification.permission === 'granted') new Notification('ThảoChi Stock', { body: msg });
        } catch (e) { /* bỏ qua */ }
      });
    });
    if (fired) { saveAlerts(); if (detail.id) renderAlerts(); }
  }

  function buildDetail() {
    const dlg = $('cr-detail');
    if (!dlg) return;
    $('cr-dt-close').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', function () { detail.id = null; });
    $('cr-dt-chart').addEventListener('click', function () {
      const row = state.byId[detail.id];
      if (row && openChart(row.symbol)) dlg.close();
    });
    $('cr-dt-star').addEventListener('click', function () {
      const id = detail.id;
      if (!id) return;
      if (state.watch.has(id)) state.watch.delete(id); else state.watch.add(id);
      savePrefs();
      renderTable();
      renderDetailHead();
    });
    if (!pa) { $('cr-dt-alerts').hidden = true; return; }
    $('cr-al-op').innerHTML = pa.OPS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.label) + '</option>'; }).join('');
    $('cr-al-op').addEventListener('change', function () { fillAlertValue(); });
    $('cr-al-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const row = state.byId[detail.id];
      if (!row) return;
      const v = cr.parseNum($('cr-al-val').value);
      const a = pa.clean({ symbol: row.symbol, op: $('cr-al-op').value, value: v, created: Date.now() });
      if (!a) { $('cr-al-msg').textContent = 'Nhập mức giá hoặc % lớn hơn 0.'; return; }
      if (state.alerts.length >= pa.MAX) { $('cr-al-msg').textContent = 'Đã đủ ' + pa.MAX + ' cảnh báo, hãy xóa bớt.'; return; }
      a.id = row.symbol + '-' + a.op + '-' + a.value + '-' + a.created;
      state.alerts.unshift(a);
      state.alertPrev[row.symbol] = row.price;
      saveAlerts();
      $('cr-al-msg').textContent = 'Đã thêm. Cảnh báo chỉ chạy khi trang Coin đang mở.';
      renderAlerts();
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (err) { /* bỏ qua */ }
    });
    $('cr-al-list').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-al]');
      if (!b) return;
      const id = b.dataset.al;
      if (b.dataset.act === 'del') state.alerts = state.alerts.filter(function (a) { return a.id !== id; });
      else state.alerts.forEach(function (a) { if (a.id === id) { a.firedAt = 0; a.firedPrice = 0; } });
      saveAlerts();
      renderAlerts();
    });
  }

  function fillAlertValue() {
    const row = state.byId[detail.id];
    const o = pa && pa.op($('cr-al-op').value);
    if (!row || !o) return;
    $('cr-al-val').value = o.unit === 'pct' ? '5' : String(+row.price.toPrecision(6)).replace('.', ','); // dấu phẩy thập phân: parseNum hiểu "1.234" là 1234
  }

  function openDetail(id) {
    const row = state.byId[id];
    const dlg = $('cr-detail');
    if (!row || !dlg) { if (row) openChart(row.symbol); return; }
    detail.id = id;
    renderDetailHead();
    renderDetailLive();
    // Đường 7 ngày (CoinGecko).
    const path = cr.sparkPath(row.spark, 600, 120, 200);
    const up = row.spark.length > 1 && row.spark[row.spark.length - 1] >= row.spark[0];
    $('cr-dt-spark').innerHTML = path ? '<svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Giá 7 ngày">' +
      '<path class="cr-dt-line ' + (up ? 'up' : 'down') + '" d="' + path + '"/></svg><span class="cr-note dim">7 ngày gần nhất</span>' : '';
    // Tin có nhắc tới coin (theo mã và tên).
    const m = VST.news.matcher(null, [row.symbol, row.name]);
    const items = (state.newsAll || []).filter(function (it) { return m(it.title || ''); }).slice(0, 6);
    $('cr-dt-news').innerHTML = items.length ? items.map(function (it) {
      const link = /^https?:\/\//.test(it.link || '') ? it.link : '';
      const title = esc(it.title || '');
      return '<li>' + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + title + '</a>' : title) +
        '<span class="cr-news-m dim">' + esc(it.source || '') + (it.time ? ' · ' + ago(it.time * 1000) : '') + '</span></li>';
    }).join('') : '<li class="dim">Chưa có tin nhắc tới ' + esc(row.name) + ' trong 7 ngày gần nhất.</li>';
    $('cr-dt-chart').disabled = !chartOf(row.symbol);
    $('cr-al-msg').textContent = '';
    if (pa) { fillAlertValue(); renderAlerts(); }
    if (!$('cr-detail').open) $('cr-detail').showModal();
  }

  function renderDetailHead() {
    const row = state.byId[detail.id];
    if (!row) return;
    $('cr-dt-title').textContent = row.name + ' (' + row.symbol + ')';
    $('cr-dt-rank').textContent = row.rank ? 'Hạng #' + row.rank + ' theo vốn hóa' : '';
    const on = state.watch.has(row.id);
    $('cr-dt-star').textContent = on ? '★ Đang theo dõi' : '☆ Theo dõi';
    $('cr-dt-star').setAttribute('aria-pressed', on);
  }

  function renderDetailLive() {
    const row = state.byId[detail.id];
    if (!row) return;
    const st = cr.stats(row);
    $('cr-dt-price').innerHTML = '<b>' + cr.fmtUsd(row.price) + '</b>' + (row.live ? ' <span class="cr-note dim">realtime</span>' : '') +
      '<span class="cr-dt-chg">1 giờ ' + pctHtml(row.chg1h) + ' · 24 giờ ' + pctHtml(row.chg24h) + ' · 7 ngày ' + pctHtml(row.chg7d) + '</span>';
    const cell = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'; };
    $('cr-dt-stats').innerHTML =
      cell('Biên 24 giờ', st.range != null ? cr.fmtUsd(row.low24) + ' – ' + cr.fmtUsd(row.high24) +
        '<span class="cr-dt-range"><i style="left:' + (st.range * 100).toFixed(1) + '%"></i></span>' : '—') +
      cell('Vốn hóa', cr.fmtBig(row.cap, 'USD')) +
      cell('KL 24 giờ', cr.fmtBig(row.vol, 'USD') + (st.volCap != null ? ' <span class="dim">(' + cr.fmtNum(st.volCap * 100, 1) + '% vốn hóa)</span>' : '')) +
      cell('Định giá pha loãng', st.fdv != null ? cr.fmtBig(st.fdv, 'USD') : '—') +
      cell('Cung lưu hành', cr.fmtQty(row.supply) + (st.supplyPct != null ? ' <span class="dim">(' + cr.fmtNum(st.supplyPct * 100, 1) + '% tối đa)</span>' : '')) +
      cell('Cung tối đa', row.maxSupply ? cr.fmtQty(row.maxSupply) : 'Không giới hạn') +
      cell('Đỉnh lịch sử', cr.fmtUsd(row.ath) + (st.toAth ? ' <span class="dim">(cần +' + cr.fmtNum(st.toAth, 1) + '%)</span>' : ''));
  }

  function renderAlerts() {
    const row = state.byId[detail.id];
    if (!row || !pa) return;
    const list = state.alerts.filter(function (a) { return a.symbol === row.symbol; });
    $('cr-al-list').innerHTML = list.length ? list.map(function (a) {
      return '<li class="' + (a.firedAt ? 'fired' : '') + '"><span>' + esc(alertText(a)) +
        (a.firedAt ? ' <span class="dim">đã báo lúc ' + new Date(a.firedAt).toLocaleString('vi-VN') + '</span>' : '') + '</span>' +
        (a.firedAt ? '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="on">Bật lại</button>' : '') +
        '<button type="button" class="btn btn-sm" data-al="' + esc(a.id) + '" data-act="del" aria-label="Xóa cảnh báo">×</button></li>';
    }).join('') : '<li class="dim">Chưa có cảnh báo cho ' + esc(row.symbol) + '.</li>';
  }

  // ---------- Lọc coin ----------

  function loadScan() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(SCAN_KEY) || 'null') || {}; } catch (e) { /* bỏ qua */ }
    const keys = ['name', 'cap', 'chg24h', 'chg30', 'rsi', 'd50', 'vol30', 'volRatio', 'funding'];
    return {
      filters: o.filters && typeof o.filters === 'object' ? cs.clean(o.filters) : cs.preset('trend'),
      preset: typeof o.preset === 'string' ? o.preset : (o.filters ? '' : 'trend'),
      sortKey: keys.indexOf(o.sortKey) >= 0 ? o.sortKey : 'cap',
      sortDir: o.sortDir === 1 ? 1 : -1,
    };
  }
  function saveScan() {
    try { localStorage.setItem(SCAN_KEY, JSON.stringify(state.scan)); } catch (e) { /* bỏ qua */ }
  }

  function scanUniverse() {
    return state.rows.filter(function (r) { return !cr.isStable(r.symbol) && !cr.isWrapped(r.symbol) && chartOf(r.symbol); });
  }

  async function loadKl(sym, days) {
    const c = kl[sym];
    if (c && c.bars && c.days >= days && Date.now() - c.at < 1800000) return c.bars;
    if (!world) throw new VST.DataError('Trang chưa nạp nguồn nến ngày.');
    const bars = await world.getHistory(sym, { resolution: 'D', days: days });
    kl[sym] = { at: Date.now(), days: days, bars: bars, m: null };
    return bars;
  }

  function klMetrics(sym) {
    const c = kl[sym];
    if (!c || !c.bars) return null;
    if (!c.m) c.m = cs.metrics(c.bars);
    return c.m;
  }

  // Tải nến ngày mọi coin trong top 100 (6 lượt song song), vẽ lại dần.
  async function loadScanBars() {
    if (state.scanLoading || !world) return;
    const list = scanUniverse().map(function (r) { return chartOf(r.symbol); }).filter(function (sym) {
      const c = kl[sym];
      return !c || Date.now() - c.at > 1800000 || (c.bars && c.days < SCAN_DAYS);
    });
    if (!list.length) return;
    state.scanLoading = { done: 0, total: list.length };
    let next = 0, since = 0;
    const worker = async function () {
      while (next < list.length) {
        const sym = list[next++];
        try { await loadKl(sym, SCAN_DAYS); } catch (e) { kl[sym] = { at: Date.now(), err: (e && e.message) || 'lỗi' }; }
        state.scanLoading.done++;
        if (++since >= 10) { since = 0; renderScan(); } else renderScanMsg();
      }
    };
    try {
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    } finally {
      state.scanLoading = null;
      renderScan();
    }
  }

  function loadFundAll() {
    if (state.fundBusy || state.fundAll || state.fundErr) return;
    state.fundBusy = true;
    src.funding(null).then(function (r) { state.fundAll = r.map; }).catch(function (e) {
      state.fundErr = (e && e.message) || 'Không đọc được funding.';
    }).then(function () { state.fundBusy = false; renderScan(); });
  }

  function scanRows() {
    return scanUniverse().map(function (r) {
      const sym = chartOf(r.symbol);
      const pair = cr.binancePair(r.symbol);
      const f = state.fundAll && pair && state.fundAll[pair];
      return Object.assign({}, r, { chart: sym, m: klMetrics(sym), funding: f && f.rate != null ? f.rate : null });
    });
  }

  function buildScan() {
    $('crs-presets').innerHTML = cs.PRESETS.map(function (p) {
      return '<button type="button" data-preset="' + p.id + '" title="' + esc(p.desc) + '">' + esc(p.name) + '</button>';
    }).join('');
    $('crs-crit').innerHTML = cs.CRITERIA.map(function (c) {
      let input = '';
      if (c.kind === 'ma' || c.kind === 'mab') {
        input = '<select class="input crs-in" data-v="' + c.id + '" aria-label="' + esc(c.label) + '">' + c.options.map(function (o) {
          return '<option value="' + o + '">MA' + o + '</option>';
        }).join('') + '</select>';
      } else if (c.kind !== 'bool') {
        input = '<input class="input crs-in" type="number" inputmode="decimal" step="' + c.step + '" data-v="' + c.id + '" aria-label="' + esc(c.label) + '">';
      }
      return '<label class="crs-c"><input type="checkbox" data-c="' + c.id + '"><span class="crs-l">' + esc(c.label) + '</span>' + input +
        (c.unit ? '<span class="crs-u dim">' + esc(c.unit) + '</span>' : '') + '</label>';
    }).join('');
    syncScanForm();

    $('crs-presets').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-preset]');
      if (!b) return;
      state.scan.filters = cs.preset(b.dataset.preset);
      state.scan.preset = b.dataset.preset;
      saveScan();
      syncScanForm();
      renderScan();
    });
    $('crs-crit').addEventListener('change', function (e) {
      const t = e.target;
      const id = t.dataset.c || t.dataset.v;
      if (!id) return;
      const c = cs.criterion(id);
      const box = $('crs-crit').querySelector('input[data-c="' + id + '"]');
      const inp = $('crs-crit').querySelector('[data-v="' + id + '"]');
      if (t.dataset.v && box) box.checked = true;
      if (box && box.checked) state.scan.filters[id] = c.kind === 'bool' ? true : (inp ? inp.value : c.def);
      else delete state.scan.filters[id];
      state.scan.filters = cs.clean(state.scan.filters);
      state.scan.preset = '';
      saveScan();
      syncScanForm();
      renderScan();
    });
    $('crs-clear').addEventListener('click', function () {
      state.scan.filters = {};
      state.scan.preset = '';
      saveScan();
      syncScanForm();
      renderScan();
    });
    $('crs-quant').addEventListener('click', function () {
      if (!state.quant || !state.scanResults.length) return;
      state.quant.setSymbols(state.scanResults.map(function (r) { return r.chart; }));
      state.quant.group = 'scan';
      state.quant.refreshGroups();
      const tile = document.querySelector('.cr-quant');
      if (tile && tile.scrollIntoView) tile.scrollIntoView({ behavior: 'smooth', block: 'start' });
      state.quant.run();
    });
    const head = document.querySelector('.crs-table thead');
    const sortBy = function (th) {
      const k = th.dataset.ssort;
      if (state.scan.sortKey === k) state.scan.sortDir = -state.scan.sortDir;
      else { state.scan.sortKey = k; state.scan.sortDir = k === 'name' ? 1 : -1; }
      saveScan();
      renderScan();
    };
    head.querySelectorAll('th[data-ssort]').forEach(function (th) { th.tabIndex = 0; th.setAttribute('role', 'button'); });
    head.addEventListener('click', function (e) { const th = e.target.closest('th[data-ssort]'); if (th) sortBy(th); });
    head.addEventListener('keydown', function (e) {
      const th = e.target.closest('th[data-ssort]');
      if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortBy(th); }
    });
    $('crs-rows').addEventListener('click', function (e) {
      const go = e.target.closest('button[data-chart]');
      if (go) { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(go.dataset.chart)); return; }
      const tr = e.target.closest('tr[data-id]');
      if (tr && state.byId[tr.dataset.id]) openDetail(tr.dataset.id);
    });
    $('crs-rows').addEventListener('keydown', function (e) {
      const tr = e.target.closest('tr[data-id]');
      if (tr && e.key === 'Enter' && !e.target.closest('button') && state.byId[tr.dataset.id]) openDetail(tr.dataset.id);
    });
    // Chỉ tải nến ngày ~100 coin khi khối Lọc hiện trên màn hình.
    const tile = document.querySelector('.cr-scan');
    if (window.IntersectionObserver && tile) {
      const io = new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); state.scanSeen = true; renderScan(); }
      }, { rootMargin: '200px' });
      io.observe(tile);
    } else state.scanSeen = true;
  }

  function syncScanForm() {
    const f = state.scan.filters;
    $('crs-presets').querySelectorAll('button[data-preset]').forEach(function (b) {
      const on = b.dataset.preset === state.scan.preset;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    cs.CRITERIA.forEach(function (c) {
      const box = $('crs-crit').querySelector('input[data-c="' + c.id + '"]');
      const inp = $('crs-crit').querySelector('[data-v="' + c.id + '"]');
      const on = Object.prototype.hasOwnProperty.call(f, c.id);
      if (box) { box.checked = on; box.closest('.crs-c').classList.toggle('on', on); }
      if (inp && document.activeElement !== inp) inp.value = String(on ? f[c.id] : c.def);
    });
  }

  function renderScanMsg() {
    const el = $('crs-msg');
    const nd = cs.needs(state.scan.filters);
    const parts = [];
    let cls = '';
    if (!state.rows.length) { parts.push('Đang tải danh sách coin…'); cls = 'is-loading'; }
    else {
      const total = scanUniverse().length;
      const n = Object.keys(state.scan.filters).length;
      parts.push(n ? state.scanResults.length + '/' + total + ' coin đạt ' + n + ' tiêu chí' : 'Chưa bật tiêu chí nào: đang hiện cả ' + total + ' coin');
      if (state.scanLoading) { parts.push('đang tải nến ngày ' + state.scanLoading.done + '/' + state.scanLoading.total + ' coin, kết quả sẽ thêm dần'); cls = 'is-loading'; }
      else if (nd.bars && !state.scanSeen) parts.push('cuộn tới khối này để tải chỉ báo kỹ thuật');
      if (nd.funding && state.fundBusy) parts.push('đang đọc funding');
      if (nd.funding && state.fundErr) { parts.push('không đọc được funding từ Binance Futures (' + state.fundErr + ')'); cls = 'is-error'; }
      const failed = scanUniverse().filter(function (r) { const c = kl[chartOf(r.symbol)]; return c && c.err; }).length;
      if (failed && nd.bars) parts.push(failed + ' coin không tải được nến');
    }
    el.className = 'crs-msg state-msg' + (cls ? ' ' + cls : '');
    el.textContent = parts.join('; ') + '.';
  }

  function renderScan() {
    if (!$('crs-rows')) return;
    const nd = cs.needs(state.scan.filters);
    if (state.rows.length && state.scanSeen) {
      if (nd.bars || state.scan.sortKey !== 'name') loadScanBars();
      loadFundAll();
    }
    const rows = scanRows();
    let list = cs.run(rows, state.scan.filters);
    if (state.scan.sortKey === 'name') {
      const d = state.scan.sortDir;
      list = list.slice().sort(function (a, b) { return d * String(a.symbol).localeCompare(String(b.symbol)); });
    } else list = cs.sortRows(list, state.scan.sortKey, state.scan.sortDir);
    state.scanResults = list;
    document.querySelectorAll('.crs-table th[data-ssort]').forEach(function (th) {
      const on = th.dataset.ssort === state.scan.sortKey;
      th.classList.toggle('cr-sorted', on);
      th.classList.toggle('asc', on && state.scan.sortDir === 1);
      th.classList.toggle('desc', on && state.scan.sortDir === -1);
      th.setAttribute('aria-sort', on ? (state.scan.sortDir === 1 ? 'ascending' : 'descending') : 'none');
    });
    renderScanMsg();
    $('crs-quant').disabled = !list.length;
    if (!state.rows.length) return;
    const body = $('crs-rows');
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="11" class="cr-empty dim">' +
        (state.scanLoading ? 'Đang tải số liệu, chưa có coin đạt tiêu chí.' : 'Không có coin nào đạt mọi tiêu chí đang bật.') + '</td></tr>';
    } else {
      const fnd = function (v) { return v == null ? '<span class="dim">—</span>' : '<span class="' + cr.sign(v) + '">' + (v * 100).toFixed(4).replace('.', ',') + '%</span>'; };
      const pc = function (v) { return v == null ? '<span class="dim">—</span>' : pctHtml(v * 100); };
      body.innerHTML = list.slice(0, SCAN_MAX_ROWS).map(function (r) {
        const m = r.m || {};
        return '<tr data-id="' + esc(r.id) + '" tabindex="0">' +
          '<td class="cr-left"><span class="cr-coin">' + safeImg(r.image, 'cr-logo') +
            '<span class="cr-coin-t"><b>' + esc(r.symbol) + '</b><span class="cr-coin-n dim">' + esc(r.name) + '</span></span></span></td>' +
          '<td class="cr-num">' + cr.fmtPrice(r.price) + '</td>' +
          '<td class="cr-num">' + pctHtml(r.chg24h) + '</td>' +
          '<td class="cr-num cr-opt">' + pc(m.chg30) + '</td>' +
          '<td class="cr-num">' + (m.rsi != null ? '<span class="' + (m.rsi >= 70 ? 'down' : m.rsi <= 30 ? 'up' : '') + '">' + m.rsi.toFixed(0) + '</span>' : '<span class="dim">—</span>') + '</td>' +
          '<td class="cr-num cr-opt">' + pc(m.d50) + '</td>' +
          '<td class="cr-num cr-opt2">' + (m.vol30 != null ? Math.round(m.vol30 * 100) + '%' : '<span class="dim">—</span>') + '</td>' +
          '<td class="cr-num cr-opt2">' + (m.volRatio != null ? m.volRatio.toFixed(1).replace('.', ',') + '×' : '<span class="dim">—</span>') + '</td>' +
          '<td class="cr-num cr-opt2">' + fnd(r.funding) + '</td>' +
          '<td class="cr-num cr-opt">' + cr.fmtBig(r.cap) + '</td>' +
          '<td class="go-chart-col">' + chartBtn(r.symbol) + '</td></tr>';
      }).join('') + (list.length > SCAN_MAX_ROWS ? '<tr><td colspan="11" class="cr-empty dim">Đang hiện ' + SCAN_MAX_ROWS + '/' + list.length +
        ' coin đầu. Thêm tiêu chí để thu hẹp.</td></tr>' : '');
    }
    if (state.quant) state.quant.refreshGroups();
  }

  // ---------- Quant coin ----------

  function buildQuant() {
    if (!VST.AssetQuantView) return;
    const item = function (r) { return { symbol: chartOf(r.symbol), label: r.symbol }; };
    state.quant = new VST.AssetQuantView($('cr-quant'), {
      kind: 'coin', storeKey: 'vst.crypto.quant.v1', hasVolume: true, max: 12,
      groups: function () {
        return [
          { id: 'top', name: 'Top 20', items: scanUniverse().slice(0, 20).map(item), empty: 'Đang tải danh sách coin…' },
          { id: 'watch', name: '★ Theo dõi', items: state.rows.filter(function (r) { return state.watch.has(r.id) && chartOf(r.symbol); }).map(item),
            empty: 'Chưa có coin theo dõi (bấm ☆ ở bảng top 100).' },
          { id: 'scan', name: 'Kết quả lọc', items: state.scanResults.slice(0, 30).map(item), empty: 'Chưa có coin nào đạt bộ lọc ở khối Lọc coin.' },
        ];
      },
      defaults: ['BTCUSD', 'ETHUSD', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'],
      labelOf: function (s) { return s.replace(/USDT?$/, ''); },
      load: loadKl,
      kindOf: function () { return 'coin'; },
      openChart: function (s) { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s)); },
      note: 'Nến ngày Binance (giờ UTC), vốn giả định 10.000 USD, lệnh khớp ở giá mở cửa phiên sau tín hiệu, phí mặc định 0,1% mỗi chiều (phí sàn Binance). ' +
        'Bán khống và đòn bẩy mô phỏng như hợp đồng vĩnh cửu nhưng chưa tính funding và cháy tài khoản. Kết quả quá khứ không bảo đảm lặp lại.',
    });
  }
});
