// Khung ứng dụng (index.html): thanh trên cùng cố định + mỗi trang chức năng chạy trong một iframe riêng.
// Trang đã mở được giữ nguyên (ẩn đi) khi chuyển sang trang khác, nên quay lại không phải tải lại dữ liệu.
// Địa chỉ: index.html#<trang>, ví dụ #scan, #rrg; #dashboard?symbol=HPG hoặc index.html?symbol=HPG (link cũ).
// Trang con điều hướng qua VST.nav.open() / link thường (js/auth.js) → VST.shell.open().
// Con nhện hiệu ứng (VST.spider, js/spider.js) vẽ trên canvas phủ vùng trang, nhảy giữa các khung của tab đang mở;
// trang Phân tích mã cũ (#analysis) nay là khung Phân tích ở cột phải Đồ thị kỹ thuật (#dashboard?tab=analysis).
(function () {
  const $ = (id) => document.getElementById(id);
  const PAGES = VST.auth.PAGES;
  const MARKETS = VST.auth.MARKETS;
  const MARKET_KEY = 'vst.shell.market.v1'; // { market, last: { thị trường: trang mở gần nhất } }
  const DEFAULT_PAGE = 'overview';   // mở index.html không có #trang
  const LEGACY_PAGE = 'dashboard';   // link cũ index.html?symbol=HPG
  const DEFAULT_TITLE = 'ThảoChi Stock';
  const frames = {};  // id → { el, search, obs }
  // Phiên bản đang chạy = ?v= của chính file này. Gắn vào địa chỉ iframe để mỗi phiên bản mới tải HTML trang con mới
  // (GitHub Pages cho trình duyệt giữ HTML cũ ~10 phút).
  const VERSION = (/[?&]v=(\d+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || '';
  let allowed = null; // các trang người dùng được mở (sau khi đăng nhập)
  let current = null;
  const mk = loadMarket(); // thị trường đang chọn trên thanh trên cùng + trang mở gần nhất của từng thị trường

  VST.shell = { open: open, palette: openPalette, help: openHelp, tab: openTab, split: toggleSplit, market: marketByIndex, toast: function (t) { toast(t); }, can: function (id) { return isAllowed(id); },
    // Trang Cảnh báo giá của thị trường đang chọn (nút chuông dùng); trả false nếu tài khoản không xem được trang đó.
    alerts: function () { const al = ALERTS_BY_MARKET[mk.market] || ALERTS_BY_MARKET.vn; if (!isAllowed(al.page)) return false; open(al.page, '?tab=signals'); return true; } };

  // Đồng hồ chuẩn (js/clock.js): đo độ lệch giờ máy so với máy chủ web ngay khi vào và mỗi lần kiểm phiên bản;
  // trang con nhận độ lệch mới qua sự kiện storage.
  const clockSrc = VST.clock && VST.ClockSource ? new VST.ClockSource({ url: 'index.html' }) : null;
  if (clockSrc) VST.clock.sync(clockSrc);

  VST.auth.guard().then(function (ctx) {
    allowed = VST.auth.allowedPages(ctx.profile);
    setupMarkets();
    renderNav();
    setupNavScroll();
    setupDock();
    $('shell-user').innerHTML =
      '<span class="ub-email" title="' + VST.escapeHtml(ctx.profile.email) + '">' + VST.escapeHtml(ctx.profile.email) + '</span>' +
      '<span class="ub-accent"><button type="button" class="ub-btn ub-accent-btn" aria-haspopup="true" aria-expanded="false" ' +
      'title="Màu nhấn, mật độ hiển thị" aria-label="Chọn màu nhấn và mật độ hiển thị"><i class="ub-dot" aria-hidden="true"></i></button>' +
      '<span class="ub-accent-pop" role="group" aria-label="Màu nhấn và mật độ" hidden></span></span>' +
      '<button type="button" class="ub-btn ub-signout" data-action="signout" title="Đăng xuất" aria-label="Đăng xuất">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/></svg>' +
      '<span>Đăng xuất</span></button>';
    $('shell-user').querySelector('[data-action="signout"]').addEventListener('click', VST.auth.signOut);
    setupAccent($('shell-user'));

    VST.spider = new VST.Spider($('shell-fx'), {
      stage: $('shell-frames'),
      candidates: function () {
        const doc = docOf(frames[current]);
        return doc ? VST.Spider.findCandidates(doc) : [];
      },
    });
    VST.spider.setEnabled(VST.Spider.allowed());
    $('shell-fx-btn').addEventListener('click', function () {
      VST.Spider.setPref(!VST.Spider.prefOn());
      VST.spider.setEnabled(VST.Spider.allowed());
      renderFxButton();
    });
    VST.Spider.onPrefChange(function () {
      VST.spider.setEnabled(VST.Spider.allowed());
      renderFxButton();
    });
    renderFxButton();

    // Giao diện: Tối → Sáng → Theo hệ thống (js/theme.js); trang con đổi theo qua sự kiện 'storage'.
    $('shell-theme-btn').addEventListener('click', function () {
      VST.theme.set(VST.theme.next());
      renderThemeButton();
    });

    // Tải sẵn tin tức ngay khi vào web (bộ nhớ đệm chung, xem VST.preloadNews trong data.js) — chờ trang đầu tiên nạp xong.
    setTimeout(function () { VST.preloadNews({ newsDays: 7 }); }, 1500);
    // Máy chưa có bản lưu nào của trang Vĩ mô (máy mới, vừa xóa dữ liệu web): lấy sẵn một lượt từ kho dùng chung để lần đầu mở trang cũng có ngay.
    setTimeout(function () {
      if (!VST.auth.canOpen(ctx.profile, 'macro')) return;
      const m = new VST.MacroSource();
      if (!m.lastAt(['ff', 'imf'])) m.pull();
    }, 4000);
    VST.theme.onChange(renderThemeButton);
    renderThemeButton();
    setupSplit();

    setupPalette();
    window.addEventListener('hashchange', openFromUrl);
    openFromUrl();
    setTimeout(restoreSplit, 2500);
    watchVersion();
    if (VST.seen) VST.seen.start(VST.auth.client, current);
    if (VST.mySync) VST.mySync.start(VST.auth.client, ctx.profile); // chỉ tài khoản quản trị: chép danh mục, ghi chú, cảnh báo… cho Jarvis đọc
  });

  // ---------- Ba thị trường (Chứng khoán VN | Forex & Vàng | Crypto) ----------
  // Thanh trên cùng: 1 ô thị trường (bảng chọn thị trường) + hàng tab các trang của thị trường đang chọn (PAGES[].markets) cùng 1 dòng.
  // Bấm một thị trường → mở lại trang đã xem gần nhất của thị trường đó (chưa có thì trang chủ MARKETS[].home).
  function loadMarket() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(MARKET_KEY)); } catch (e) { v = null; }
    v = v && typeof v === 'object' ? v : {};
    return {
      market: MARKETS.some((m) => m.id === v.market) ? v.market : 'vn',
      last: v.last && typeof v.last === 'object' ? v.last : {},
    };
  }
  function saveMarket() {
    try { localStorage.setItem(MARKET_KEY, JSON.stringify(mk)); } catch (e) { /* bỏ qua */ }
  }
  function marketDef(id) { return MARKETS.find((m) => m.id === id) || MARKETS[0]; }
  function pagesOf(market) {
    const list = (allowed || []).filter((p) => VST.auth.marketsOf(p).indexOf(market) >= 0);
    const order = marketDef(market).order;
    let out = list;
    if (order) {
      const rank = (p) => { const k = order.indexOf(p.id); return k < 0 ? order.length : k; };
      out = list.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
    }
    // Thứ tự tự xếp (kéo tab trên máy tính): trang trong danh sách lưu đứng đầu theo thứ tự đó, trang mới thêm giữ thứ tự gốc phía sau.
    const mine = tabOrder()[market];
    if (Array.isArray(mine) && mine.length) {
      const r = (p) => { const k = mine.indexOf(p.id); return k < 0 ? mine.length : k; };
      out = out.map((p, i) => [p, i]).sort((a, b) => r(a[0]) - r(b[0]) || a[1] - b[1]).map((x) => x[0]);
    }
    return out;
  }
  const ORDER_KEY = 'vst.shell.order.v1';
  function tabOrder() { try { const v = JSON.parse(localStorage.getItem(ORDER_KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function saveTabOrder(market, ids) {
    const v = tabOrder();
    if (ids) v[market] = ids; else delete v[market];
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(v)); } catch (e) { /* bỏ qua */ }
  }
  // Thị trường có ít nhất một trang tài khoản được mở.
  function openMarkets() { return MARKETS.filter((m) => pagesOf(m.id).length); }

  // Một ô thị trường đang chọn; di chuột vào (máy tính) hoặc chạm (điện thoại) → bảng nhỏ chọn thị trường.
  function mktIcon(m) { const I = VST.auth && VST.auth.MARKET_ICONS; return (I && I[m.id]) || ''; }
  // Nút thị trường: logo tròn | dòng nhỏ "Thị trường" trên tên | mũi tên xuống. Phải có chữ: chỉ có lá cờ thì người xem tưởng là nút đổi ngôn ngữ.
  // Điện thoại hẹp (< 420px, css/style.css): bỏ dòng nhỏ, tên ngắn (MARKETS[].short). Trình đọc màn hình đọc aria-label của nút.
  function mktLabel(m) {
    return mktIcon(m) + '<span class="shell-mkt-txt"><small>Thị trường</small><b class="shell-mkt-long">' + VST.escapeHtml(m.label) + '</b>' +
      '<b class="shell-mkt-short">' + VST.escapeHtml(m.short) + '</b></span>' +
      '<svg class="shell-mkt-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>';
  }
  function renderMarketBox() {
    document.body.dataset.market = mk.market; // thanh trạng thái dưới (giờ HOSE) ghi "CK VN" khi đang ở thị trường khác
    const box = $('shell-mkt');
    const cur = box.querySelector('.shell-mkt-cur');
    const md = marketDef(mk.market);
    if (cur) {
      cur.innerHTML = mktLabel(md);
      cur.title = md.label + ' · bấm để chọn thị trường';
      cur.setAttribute('aria-label', 'Thị trường: ' + md.label + '. Chọn thị trường');
    }
    box.querySelectorAll('[data-market]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.market === mk.market)));
  }
  function setupMarkets() {
    const box = $('shell-mkt');
    const list = openMarkets();
    if (!list.some((m) => m.id === mk.market) && list.length) mk.market = list[0].id;
    box.hidden = list.length < 2;
    box.innerHTML = '<button type="button" class="shell-mkt-cur" aria-haspopup="menu" aria-expanded="false"></button>' +
      '<div class="shell-mkt-menu" role="menu" aria-label="Thị trường" hidden>' + list.map((m) =>
        '<button type="button" class="shell-mkt-item" role="menuitemradio" data-market="' + m.id + '" aria-checked="false">' +
        mktIcon(m) + '<span>' + VST.escapeHtml(m.label) + '</span></button>').join('') + '</div>';
    renderMarketBox();
    const btn = box.querySelector('.shell-mkt-cur'), menu = box.querySelector('.shell-mkt-menu');
    let timer = 0, byHover = false;
    const show = function (on) {
      clearTimeout(timer);
      if (!on) byHover = false;
      menu.hidden = !on;
      box.classList.toggle('open', on);
      btn.setAttribute('aria-expanded', String(on));
    };
    // Bấm ngay sau khi rê chuột mở bảng thì giữ bảng mở (không đóng mất).
    btn.addEventListener('click', function () {
      if (byHover) { byHover = false; show(true); return; }
      show(menu.hidden);
    });
    // Chuột: rê vào là mở, rời ra một chút thì đóng. Cảm ứng / bút: chỉ chạm (pointerType khác 'mouse').
    box.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (menu.hidden) { show(true); byHover = true; } else clearTimeout(timer);
    });
    box.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer);
      timer = setTimeout(function () { show(false); }, 200);
    });
    menu.addEventListener('click', function (e) {
      const b = e.target.closest('[data-market]');
      if (!b) return;
      show(false);
      gotoMarket(b.dataset.market);
    });
    document.addEventListener('click', function (e) { if (!menu.hidden && !box.contains(e.target)) show(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { show(false); btn.focus(); } });
    window.addEventListener('blur', function () { show(false); });
  }

  // Alt+Shift+n: thị trường thứ n theo thứ tự MARKETS (bỏ qua nếu tài khoản không có trang ở đó).
  function marketByIndex(n) {
    const m = MARKETS[n - 1];
    if (!m || !allowed) return;
    if (!pagesOf(m.id).length) { toast('Tài khoản chưa được mở thị trường ' + m.label + '.'); return; }
    if (m.id !== mk.market) gotoMarket(m.id);
  }

  function gotoMarket(id) {
    const pages = pagesOf(id);
    if (!pages.length) return;
    const last = mk.last[id];
    const target = pages.some((p) => p.id === last) ? last
      : pages.some((p) => p.id === marketDef(id).home) ? marketDef(id).home : pages[0].id;
    setMarket(id);
    open(target, '', { market: id });
  }

  function setMarket(id) {
    if (mk.market === id) return;
    mk.market = id;
    saveMarket();
    renderMarketBox();
    renderNav();
    renderMoreGrid();
  }

  function renderNav() {
    $('shell-nav').innerHTML = pagesOf(mk.market).map((p, i) =>
      '<a class="shell-tab" href="#' + p.id + '" data-id="' + p.id + '"' + (p.id === current ? ' aria-current="page"' : '') + ' title="' +
      VST.escapeHtml(p.desc || p.label) + (i < 9 ? ' (Alt+' + (i + 1) + ')' : '') + '">' + VST.escapeHtml(p.tab || p.label) + '</a>').join('');
    $('shell-nav').setAttribute('aria-label', 'Chức năng ' + marketDef(mk.market).label);
    requestAnimationFrame(navFade);
  }

  // Đồ thị kỹ thuật dùng chung các thị trường: vào từ Forex & Vàng / Crypto / CK Mỹ mà mã đang xem thuộc thị trường khác → mở mã mặc định
  // của thị trường (MARKETS[].chart). Trả về chuỗi truy vấn cho lần mở đầu (iframe chưa có), hoặc '' nếu đã đổi tại chỗ.
  function chartFor(market, search) {
    if (search && /[?&]symbol=/.test(search)) return search;
    const f = frames.dashboard;
    let dash = null;
    try { dash = f && f.el.contentWindow.VST && f.el.contentWindow.VST.dashboard; } catch (e) { dash = null; }
    const want = marketDef(market).chart;
    if (dash && dash.marketOf) {
      if (dash.marketOf() !== market) dash.selectSymbol(want);
      return search || '';
    }
    if (f) return search || '';
    // Chưa mở dashboard: thị trường VN giữ mã đã lưu, thị trường khác mở mã mặc định.
    return market === 'vn' ? (search || '') : '?symbol=' + encodeURIComponent(want);
  }

  // ---------- Thanh điều hướng dưới (điện thoại) ----------
  // 4 trang chính của thị trường đang chọn (trang đang mở nếu không nằm trong 4 trang này thì thay ô cuối)
  // + nút "Tất cả" mở bảng mọi chức năng (nhóm theo thị trường).
  const DOCK_ICON = {
    overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    priceboard: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16M9 5v15"/>',
    dashboard: '<path d="M7 4v16M17 4v16"/><rect x="5" y="8" width="4" height="7" rx="0.8"/><rect x="15" y="6" width="4" height="9" rx="0.8"/>',
    reader: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M9 9h6M9 13h6"/>',
    forex: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 8.6c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2.1 0 2.9 5.8 1.6 5.8 4.6 0 1.3-1.3 2.2-3 2.2-1.3 0-2.4-.5-3-1.4M12 5.5v13"/>',
    crypto: '<path d="M8 5v14M11 5v2M11 17v2M8 7h5a2.5 2.5 0 0 1 0 5H8M8 12h6a2.5 2.5 0 0 1 0 5H8"/>',
    quant: '<path d="M4 19h16M6 16l4-5 3 3 5-7"/><circle cx="18" cy="7" r="1.4"/>',
    signals: '<path d="M12 4a5 5 0 0 1 5 5v4l1.5 3h-13L7 13V9a5 5 0 0 1 5-5zM10 19a2 2 0 0 0 4 0"/>',
    scan: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    heatmap: '<rect x="3.5" y="4" width="10" height="9" rx="1"/><rect x="15.5" y="4" width="5" height="5" rx="1"/><rect x="15.5" y="11" width="5" height="9" rx="1"/><rect x="3.5" y="15" width="10" height="5" rx="1"/>',
    lab: '<path d="M9.5 4h5M10.5 4v6L5.6 18a1.6 1.6 0 0 0 1.4 2.4h10a1.6 1.6 0 0 0 1.4-2.4L13.5 10V4M8 15h8"/>',
    patterns: '<path d="M3 18l4-9 4 6 3-6 3 5 4-9"/><path d="M5 5h7" stroke-dasharray="2 2"/>',
    powerrank: '<path d="M4 20h16M6 20v-6h4v6M10 20V9h4v11M14 20v-8h4v8"/><path d="M12 3.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z"/>',
    rrg: '<path d="M12 3.5v17M3.5 12h17"/><path d="M16.5 7.5a6.4 6.4 0 0 1 0 9M7.5 16.5a6.4 6.4 0 0 1 0-9"/><path d="M16.5 4.8v2.7h-2.7M7.5 19.2v-2.7h2.7"/>',
    paper: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2M3.5 12.5h17M11 12.5v2h2v-2"/>',
    practice: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    macro: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 3.7 5.2 3.7 8.5s-1.2 6.1-3.7 8.5M12 3.5C9.5 5.9 8.3 8.7 8.3 12s1.2 6.1 3.7 8.5"/>',
    temple: '<path d="M4 14h16l-1.5 4.5a2 2 0 0 1-1.9 1.5H7.4a2 2 0 0 1-1.9-1.5z"/><path d="M9 14V5M12 14V3.5M15 14V5"/>',
    tuvi: '<path d="M15.5 4a7.5 7.5 0 1 0 4.5 13.4A6 6 0 0 1 15.5 4z"/><path d="M17.5 6.5l.6 1.3 1.4.2-1 1 .2 1.4-1.2-.7-1.2.7.2-1.4-1-1 1.4-.2z"/>',
    warrants: '<path d="M5 19V9l7-5 7 5v10z"/><path d="M9 19v-5h6v5M9 10.5h6"/>',
    games: '<rect x="3.5" y="6" width="9" height="13" rx="1.6"/><path d="M14 6.6l5.2 1.4a1.4 1.4 0 0 1 1 1.7l-2.3 8.6a1.4 1.4 0 0 1-1.7 1l-1.7-.4"/><path d="M8 10l2 2.6-2 2.6-2-2.6z"/>',
    admin: '<path d="M12 3.5l7 3v5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9v-5z"/><path d="M9 12l2 2 4-4"/>',
    more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
    page: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  };
  function dockIcon(id) {
    const key = DOCK_ICON[id] ? id : id === 'us' ? 'overview' : String(id).replace(/^(fx|cr|us)-/, '');
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (DOCK_ICON[key] || DOCK_ICON.page) + '</svg>';
  }
  // Nhãn ngắn ở thanh điều hướng dưới (điện thoại, 5 ô): tên dài bị cắt thành "Xếp hạng …", "Danh mục …".
  const DOCK_SHORT = {
    dashboard: 'Đồ thị', powerrank: 'Xếp hạng', paper: 'Danh mục', 'us-paper': 'Danh mục',
    lab: 'Phân tích', 'fx-lab': 'Phân tích', 'cr-lab': 'Phân tích', 'us-lab': 'Phân tích', warrants: 'CW', 'us-heatmap': 'Bản đồ',
  };
  function shortLabel(p) { return DOCK_SHORT[p.id] || p.tab || p.label; }

  function setupDock() {
    const dock = $('shell-dock');
    if (!dock || !allowed || !allowed.length) return;
    document.body.classList.add('has-dock');
    dock.hidden = false;
    dock.addEventListener('click', function (e) {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      if (b.dataset.id === '__more') openMore();
      else if (b.dataset.id === current && frames[current]) scrollFrameTop(frames[current]);
      else open(b.dataset.id);
    });
    renderMoreGrid();
    $('shell-more').addEventListener('click', function (e) {
      const it = e.target.closest('[data-id]');
      const act = e.target.closest('[data-act]');
      if (it) { closeMore(); if (it.dataset.market) setMarket(it.dataset.market); open(it.dataset.id, '', { market: it.dataset.market }); }
      else if (act && act.dataset.act === 'search') { closeMore(); openPalette(); }
      else if (e.target === this || (act && act.dataset.act === 'close')) closeMore();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('shell-more').hidden) closeMore(); });
    renderDock();
  }

  // Bảng "Tất cả": thị trường đang chọn lên đầu, mỗi thị trường một nhóm.
  function renderMoreGrid() {
    const grid = $('shell-more-grid');
    if (!grid || !allowed) return;
    const order = [marketDef(mk.market)].concat(MARKETS.filter((m) => m.id !== mk.market));
    grid.innerHTML = order.map(function (m) {
      const pages = pagesOf(m.id);
      if (!pages.length) return '';
      return '<h3 class="shell-more-sec">' + VST.escapeHtml(m.label) + '</h3>' + pages.map(function (p) {
        return '<button type="button" class="shell-more-item" data-id="' + p.id + '" data-market="' + m.id + '">' + dockIcon(p.id) +
          '<b>' + VST.escapeHtml(p.tab || p.label) + '</b>' + (p.desc ? '<small>' + VST.escapeHtml(p.desc) + '</small>' : '') + '</button>';
      }).join('');
    }).join('');
    markMoreGrid();
  }
  function markMoreGrid() {
    $('shell-more-grid').querySelectorAll('[data-id]').forEach(function (b) {
      if (b.dataset.id === current && b.dataset.market === mk.market) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  function renderDock() {
    const dock = $('shell-dock');
    if (!dock || dock.hidden || !allowed) return;
    const mine = pagesOf(mk.market);
    const ids = marketDef(mk.market).dock.filter(function (id) { return mine.some(function (p) { return p.id === id; }); });
    mine.forEach(function (p) { if (ids.length < 4 && ids.indexOf(p.id) < 0) ids.push(p.id); });
    if (current && ids.indexOf(current) < 0 && ids.length) ids[ids.length - 1] = current;
    dock.innerHTML = ids.map(function (id) {
      const p = allowed.find(function (x) { return x.id === id; });
      return '<button type="button" class="shell-dock-btn" data-id="' + id + '"' + (id === current ? ' aria-current="page"' : '') + '>' +
        dockIcon(id) + '<span>' + VST.escapeHtml(shortLabel(p)) + '</span></button>';
    }).join('') + '<button type="button" class="shell-dock-btn" data-id="__more" aria-haspopup="dialog">' + dockIcon('more') + '<span>Tất cả</span></button>';
    markMoreGrid();
  }

  function openMore() { $('shell-more').hidden = false; const b = $('shell-more').querySelector('[aria-current]') || $('shell-more').querySelector('button'); if (b) b.focus(); }
  function closeMore() { $('shell-more').hidden = true; }

  // Địa chỉ iframe của trang id, kèm số phiên bản.
  function frameUrl(id, search) {
    if (!VERSION) return id + '.html' + search;
    return id + '.html' + (search ? search + '&' : '?') + '_v=' + VERSION;
  }

  // ---------- Thông báo có phiên bản mới ----------
  // Định kỳ đọc lại index.html; số ?v= lớn hơn bản đang chạy → hiện thanh "Đã có phiên bản mới" với nút Tải lại.
  // Tải lại = mở index.html?_v=<mới>#<trang đang xem> để chắc chắn lấy HTML mới (khung xóa ?_v khỏi địa chỉ sau khi mở).
  function watchVersion() {
    if (!VERSION || !VST.VersionSource) return;
    const src = new VST.VersionSource({ url: 'index.html' });
    let latest = '', dismissed = '', lastCheck = 0, busy = false;
    // Trang mở từ trước ngày mã HNX sang HOSE (28/12/2026): nhãn sàn, biên độ tính lúc nạp nên cần tải lại một lần.
    const X = VST.exchanges, before = !!X && !X.switched();
    const check = async function () {
      if (busy || document.hidden || Date.now() - lastCheck < 60000) return;
      busy = true;
      lastCheck = Date.now();
      const v = await src.latest();
      if (clockSrc) await VST.clock.sync(clockSrc);
      busy = false;
      if (v && Number(v) > Number(VERSION)) {
        latest = v;
        $('shell-update').hidden = v === dismissed;
      } else if (before && X.switched() && dismissed !== VERSION) {
        latest = VERSION;
        $('shell-update').querySelector('span').textContent = 'Từ hôm nay các mã HNX giao dịch trên HOSE. Tải lại để cập nhật sàn và biên độ.';
        $('shell-update').hidden = false;
      }
    };
    $('shell-update-reload').addEventListener('click', function () {
      location.replace(location.pathname + '?_v=' + encodeURIComponent(latest) + (current ? '#' + current : location.hash));
    });
    $('shell-update-close').addEventListener('click', function () {
      dismissed = latest; // ẩn đến khi có phiên bản mới hơn nữa
      $('shell-update').hidden = true;
    });
    setInterval(check, VST.config.versionCheckMs || 300000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
  }

  function parseUrl() {
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch (e) { /* địa chỉ có ký tự % sai: dùng nguyên văn */ }
    const q = h.indexOf('?');
    let id = q >= 0 ? h.slice(0, q) : h;
    let search = q >= 0 ? h.slice(q) : '';
    // ?_v= do nút "Tải lại" thêm vào (chỉ để lấy HTML mới), không phải tham số của trang.
    const params = new URLSearchParams(location.search);
    params.delete('_v');
    const qs = params.toString();
    if (!id && qs) { id = LEGACY_PAGE; search = '?' + qs; }
    return { id: id || DEFAULT_PAGE, search: search };
  }

  function openFromUrl() {
    const r = parseUrl();
    if (isAllowed(r.id)) { open(r.id, r.search); return; }
    // Trang không có hoặc chưa được cấp: mở Tổng quan, hoặc mục đầu tiên tài khoản được mở.
    if (PAGES.some((p) => p.id === r.id) && r.id !== DEFAULT_PAGE) deny(r.id);
    const first = isAllowed(DEFAULT_PAGE) ? DEFAULT_PAGE : allowed.length ? allowed[0].id : null;
    if (first) open(first, '');
    else noPages();
  }

  // Tên trang sau khi đổi link cũ (index → Tổng quan, analysis → Đồ thị kỹ thuật).
  function pageId(id) {
    if (id === 'index') return DEFAULT_PAGE;
    if (id === 'analysis') return 'dashboard';
    if (VST.auth.PAGE_ALIAS[id]) return VST.auth.PAGE_ALIAS[id].id;
    return id;
  }

  function isAllowed(id) {
    id = pageId(id);
    return !!allowed && allowed.some((p) => p.id === id);
  }

  // Báo mục chưa được cấp (bấm link / tìm nhanh tới trang đó).
  function deny(id) {
    const page = PAGES.find((p) => p.id === pageId(id));
    if (!page) return;
    toast('Tài khoản của bạn chưa được cấp mục ' + page.label + '. Hãy liên hệ quản trị viên.');
  }

  // Tài khoản chưa được cấp mục nào.
  function noPages() {
    $('shell-frames').innerHTML = '<div class="shell-empty"><p>Tài khoản của bạn chưa được cấp mục chức năng nào.</p>' +
      '<p class="dim">Hãy liên hệ quản trị viên để được cấp quyền.</p></div>';
  }

  let toastTimer;
  function toast(text) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  // Mở trang id với chuỗi truy vấn search ('?symbol=HPG'). Trả về true nếu là trang của ứng dụng.
  // o.market: thị trường muốn mở trang trong đó (trang dùng chung như Đồ thị kỹ thuật); bỏ trống thì giữ thị trường đang chọn
  // nếu trang có ở đó, không thì thị trường đầu tiên của trang.
  function open(id, search, o) {
    if (id === 'index') id = DEFAULT_PAGE;
    if (id === 'analysis') { // link cũ: trang Phân tích mã đã gộp vào Đồ thị kỹ thuật
      const qs = new URLSearchParams(search || '');
      qs.set('tab', 'analysis');
      id = 'dashboard';
      search = '?' + qs.toString();
    }
    const alias = VST.auth.PAGE_ALIAS[id];
    if (alias) { // trang đã gộp (Backtest, Cảnh báo → Quant): mở trang mới ở tab tương ứng
      const qs = new URLSearchParams(search || '');
      if (alias.sub && qs.get('tab') && qs.get('tab') !== alias.tab) qs.set(alias.sub, qs.get('tab'));
      qs.set('tab', alias.tab);
      id = alias.id;
      search = '?' + qs.toString();
    }
    if (!allowed) return PAGES.some((p) => p.id === id);
    const page = allowed.find((p) => p.id === id);
    if (!page) { // trang chưa được cấp (hoặc trang quản trị với người không có quyền): báo, không mở
      const known = PAGES.some((p) => p.id === id);
      if (known) deny(id);
      return known;
    }
    search = search || '';
    const ms = VST.auth.marketsOf(page);
    const market = o && o.market && ms.indexOf(o.market) >= 0 ? o.market : ms.indexOf(mk.market) >= 0 ? mk.market : ms[0];
    setMarket(market);
    if (id === 'dashboard') search = chartFor(market, search);
    if (mk.last[market] !== id) { mk.last[market] = id; saveMarket(); }

    let f = frames[id];
    if (!f) {
      const el = document.createElement('iframe');
      el.className = 'shell-frame';
      el.title = page.label;
      el.src = frameUrl(id, search);
      f = frames[id] = { el: el, search: search, obs: null, loading: true, first: true };
      el.addEventListener('load', function () {
        f.loading = false;
        f.first = false;
        el.classList.remove('booting');
        if (current === id) progress(false); else firstLoad();
        watch(id);
      });
      $('shell-frames').appendChild(el);
    } else if (search) {
      // Dashboard đang mở: đổi mã ngay, không tải lại trang.
      const qs = new URLSearchParams(search);
      const sym = qs.get('symbol');
      let dash = null, pageNav = null;
      try { dash = f.el.contentWindow.VST && f.el.contentWindow.VST.dashboard; } catch (e) { /* bỏ qua */ }
      try { pageNav = f.el.contentWindow.VST && f.el.contentWindow.VST.pageNav; } catch (e) { /* bỏ qua */ }
      if (id === 'dashboard' && sym && dash) dash.selectSymbol(sym.trim().toUpperCase(), qs.get('tab'));
      else if (pageNav && !f.loading && (/^\?tab=[a-z-]+$/.test(search) || ((id === 'overview' || id === 'us') && /^\?symbol=[^&]+$/.test(search)) ||
        (id === 'paper' && qs.get('tab') === 'journal'))) {
        pageNav(search); // chỉ đổi tab (Quant), mở mã (Tổng quan VN / Mỹ), ghi lệnh (Nhật ký lệnh): không tải lại trang
      }
      else if (search !== f.search) { f.loading = true; f.el.src = frameUrl(id, search); }
      f.search = search;
      // Liên kết mã khi chia đôi: trang đích là trang đang ghim bên phải → đổi mã tại chỗ, giữ nguyên trang bên trái.
      if (split === id && current && current !== id && $('shell-frames').classList.contains('is-split')) {
        f.el.classList.add('split-flash');
        setTimeout(function () { f.el.classList.remove('split-flash'); }, 700);
        return true;
      }
    }
    activate(id);

    // Địa chỉ gọn index.html#id; mỗi lần chuyển trang thêm một mục lịch sử để nút Quay lại hoạt động.
    const want = '#' + id;
    if (location.search || location.hash.indexOf('?') >= 0 || !location.hash) {
      history.replaceState(null, '', location.pathname + want);
    } else if (location.hash !== want) {
      location.hash = want;
    }
    return true;
  }

  // Vạch tiến trình mảnh trên cùng vùng trang khi một trang đang tải (iframe mới / đổi địa chỉ).
  let progressTimer = 0;
  // Lần đầu mở một trang (iframe mới): khung giữ chỗ nhấp nháy + tên trang thay vì vùng đen trống.
  function firstLoad() {
    const f = frames[current];
    let box = $('shell-boot');
    const on = !!(f && f.first && f.loading);
    if (!box && on) {
      box = document.createElement('div');
      box.id = 'shell-boot';
      box.className = 'shell-boot';
      box.setAttribute('aria-hidden', 'true');
      $('shell-frames').insertBefore(box, $('shell-frames').firstChild); // đứng trước các iframe để iframe (trong suốt khi đang tải) phủ lên khi trang vẽ xong
    }
    Object.keys(frames).forEach(function (k) { frames[k].el.classList.toggle('booting', !!(frames[k].first && frames[k].loading)); });
    if (!box) return;
    if (on) {
      const pg = PAGES.find((p) => p.id === current);
      box.innerHTML = '<div class="shell-boot-h"><span class="shell-boot-spin"></span>Đang mở ' + VST.escapeHtml(pg ? pg.label : '') + '…</div>' +
        '<div class="shell-boot-grid">' + '<i class="skeleton"></i>'.repeat(6) + '</div>';
    }
    box.hidden = !on;
  }

  function progress(on) {
    firstLoad();
    const el = $('shell-progress');
    if (!el) return;
    clearTimeout(progressTimer);
    if (on) {
      if (el.classList.contains('run') && !el.hidden) return;
      el.hidden = false;
      el.classList.remove('done');
      void el.offsetWidth;
      el.classList.add('run');
      progressTimer = setTimeout(function () { progress(false); }, 20000); // trang không báo nạp xong thì vẫn tắt vạch
    } else if (!el.hidden) {
      el.classList.add('done');
      progressTimer = setTimeout(function () { el.hidden = true; el.classList.remove('run', 'done'); }, 450);
    }
  }

  function activate(id) {
    current = id;
    if (VST.seen) VST.seen.page(id); // lần online gần nhất, xem ở trang Quản trị
    progress(!!(frames[id] && frames[id].loading));
    Object.keys(frames).forEach(function (k) {
      const el = frames[k].el;
      const was = el.classList.contains('active');
      el.classList.toggle('active', k === id);
      // Báo trang con đổi trạng thái ẩn/hiện (auth.js: trang ngầm coi như tab bị ẩn → tự dừng làm mới, realtime).
      if (was !== (k === id)) {
        try {
          const w = el.contentWindow;
          if (w && w.document) w.document.dispatchEvent(new w.Event('visibilitychange'));
        } catch (e) { /* trang đang tải hoặc khác nguồn gốc */ }
      }
    });
    $('shell-nav').querySelectorAll('a[data-id]').forEach(function (a) {
      if (a.dataset.id === id) {
        a.setAttribute('aria-current', 'page');
        if (a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else {
        a.removeAttribute('aria-current');
      }
    });
    renderMeta();
    renderDock();
    lockTheme();
    applySplit();
    requestAnimationFrame(navFade);
    // Đổi tab: kết thúc hiệu ứng đang chạy ở tab cũ, nhện chuyển sang các khung của tab mới.
    if (VST.spider) { VST.spider.finish(); VST.spider.refresh(); }
  }

  // ---------- Chia đôi màn hình (máy tính từ 1200px) ----------
  // Nút #shell-split-btn ghim trang đang mở sang nửa phải; chọn trang khác thì trang đó ở nửa trái, hai trang chạy song song.
  // Bấm tab của trang đã ghim = xem trang đó cả màn hình; bấm nút lần nữa = bỏ chia đôi. Kéo vạch giữa để đổi tỷ lệ (25–75%,
  // lưu localStorage vst.shell.split.v1). Trang ghim có lớp .split-r (auth.js coi như đang hiện, không tự dừng làm mới).
  let split = null;
  const SPLIT_KEY = 'vst.shell.split.v1';
  const splitMq = window.matchMedia ? window.matchMedia('(min-width: 1200px)') : null;

  function pokeVisibility(el) {
    try {
      const w = el.contentWindow;
      if (w && w.document) w.document.dispatchEvent(new w.Event('visibilitychange'));
    } catch (e) { /* trang đang tải hoặc khác nguồn gốc */ }
  }

  function applySplit() {
    const box = $('shell-frames');
    if (!box) return;
    if (split && !frames[split]) split = null;
    const on = !!split && split !== current && (!splitMq || splitMq.matches);
    box.classList.toggle('is-split', on);
    Object.keys(frames).forEach(function (k) {
      const el = frames[k].el;
      const was = el.classList.contains('split-r');
      const now = on && k === split;
      el.classList.toggle('split-r', now);
      if (was !== now) pokeVisibility(el);
    });
    $('shell-nav').querySelectorAll('a[data-id]').forEach(function (a) { a.classList.toggle('is-split', a.dataset.id === split); });
    const b = $('shell-split-btn');
    if (b) {
      const pg = split && PAGES.find((p) => p.id === split);
      b.setAttribute('aria-pressed', split ? 'true' : 'false');
      b.title = split ? 'Bỏ chia đôi màn hình (đang ghim ' + (pg ? pg.label : split) + ' bên phải)' : 'Chia đôi màn hình: ghim trang này bên phải';
    }
  }

  function saveSplit(pos) {
    try {
      const v = JSON.parse(localStorage.getItem(SPLIT_KEY)) || {};
      if (pos != null) v.pos = pos;
      v.id = split || null;
      localStorage.setItem(SPLIT_KEY, JSON.stringify(v));
    } catch (e) { /* bỏ qua */ }
  }

  function toggleSplit() {
    if (splitMq && !splitMq.matches) { toast('Chia đôi màn hình cần cửa sổ rộng từ 1200px.'); return; }
    setSplit(split ? null : current);
  }
  // Đổi bên: trang ghim sang trái, trang đang mở sang phải.
  function swapSplit() {
    if (!split || split === current) return;
    const left = current, right = split;
    split = left; saveSplit(null);
    open(right, '');
  }

  // Ghim một trang bất kỳ sang nửa phải mà vẫn giữ trang đang mở bên trái (trang chưa mở thì tạo khung trước).
  function pinPage(id) {
    if (!id || !isAllowed(id)) return;
    const prev = current;
    const to = pageId(id); // id cũ của trang đã gộp (lưu trong bố cục, trang ghim) → trang mới
    if (!frames[to] && prev && prev !== to) { open(id, ''); open(prev, ''); }
    setSplit(to);
  }

  function setSplit(id) {
    split = id || null;
    saveSplit(null);
    applySplit();
    if (split) {
      const pg = PAGES.find((p) => p.id === split);
      toast('Đã ghim ' + (pg ? pg.label : split) + ' bên phải. Chọn trang khác để xem song song.');
    }
  }

  function setupSplit() {
    const box = $('shell-frames'), theme = $('shell-theme-btn');
    if (!box || !theme) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'shell-split-btn';
    btn.className = 'shell-fx-btn shell-split-btn';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/></svg>' +
      '<span class="sr-only">Chia đôi màn hình</span>';
    btn.addEventListener('click', function () { setSplit(split ? null : current); });
    theme.parentNode.insertBefore(btn, theme);
    const bar = document.createElement('div');
    bar.className = 'shell-split-bar';
    bar.setAttribute('role', 'separator');
    bar.setAttribute('aria-orientation', 'vertical');
    bar.title = 'Kéo để đổi tỷ lệ hai trang · nhấn đúp để chia đều';
    box.appendChild(bar);
    let pos = 50;
    try { const v = JSON.parse(localStorage.getItem(SPLIT_KEY)); if (v && v.pos >= 25 && v.pos <= 75) pos = v.pos; } catch (e) { /* bỏ qua */ }
    function setPos(p, save) {
      pos = Math.max(25, Math.min(75, Math.round(p * 10) / 10));
      box.style.setProperty('--split', pos + '%');
      if (save) saveSplit(pos);
    }
    setPos(pos, false);
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      box.classList.add('split-drag');
      const r = box.getBoundingClientRect();
      function move(ev) { setPos((ev.clientX - r.left) / r.width * 100, false); }
      function up() {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        box.classList.remove('split-drag');
        setPos(pos, true);
      }
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });
    bar.addEventListener('dblclick', function () { setPos(50, true); });
    if (splitMq) { if (splitMq.addEventListener) splitMq.addEventListener('change', applySplit); else if (splitMq.addListener) splitMq.addListener(applySplit); }

    // Kéo một tab trên thanh thả vào nửa phải vùng trang → ghim trang đó bên phải.
    const drop = document.createElement('div');
    drop.className = 'shell-split-drop';
    drop.innerHTML = '<span>Thả vào đây để ghim bên phải</span>';
    box.appendChild(drop);
    let dragId = null;
    const nav = $('shell-nav');
    nav.addEventListener('dragstart', function (e) {
      const a = e.target.closest && e.target.closest('a[data-id]');
      if (!a || (splitMq && !splitMq.matches)) return;
      dragId = a.dataset.id;
      try { e.dataTransfer.setData('text/plain', a.href); e.dataTransfer.effectAllowed = 'copyLink'; } catch (err) { /* bỏ qua */ }
      box.classList.add('split-dnd');
    });
    nav.addEventListener('dragend', function () {
      dragId = null; box.classList.remove('split-dnd'); drop.classList.remove('over');
      nav.querySelectorAll('.drop-before').forEach((a) => a.classList.remove('drop-before'));
    });
    // Thả tab lên một tab khác trên thanh → đổi thứ tự (lưu theo thị trường, vst.shell.order.v1).
    nav.addEventListener('dragover', function (e) {
      const a = e.target.closest && e.target.closest('a[data-id]');
      if (!dragId || !a || a.dataset.id === dragId) return;
      e.preventDefault();
      nav.querySelectorAll('.drop-before').forEach((x) => { if (x !== a) x.classList.remove('drop-before'); });
      a.classList.add('drop-before');
    });
    nav.addEventListener('drop', function (e) {
      const a = e.target.closest && e.target.closest('a[data-id]');
      const id = dragId;
      if (!id || !a) return;
      e.preventDefault();
      const ids = pagesOf(mk.market).map((p) => p.id).filter((x) => x !== id);
      const at = ids.indexOf(a.dataset.id);
      ids.splice(at < 0 ? ids.length : at, 0, id);
      saveTabOrder(mk.market, ids);
      renderNav(); applySplit();
      toast('Đã đổi thứ tự tab. Lệnh "Đặt lại thứ tự tab" trong ô tìm nhanh để về mặc định.');
    });
    drop.addEventListener('dragover', function (e) { if (dragId) { e.preventDefault(); drop.classList.add('over'); } });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      const id = dragId;
      dragId = null; box.classList.remove('split-dnd'); drop.classList.remove('over');
      if (id) pinPage(id);
    });
    applySplit();
  }

  // Mở lại trang đã ghim lần trước (sau khi trang đầu tiên nạp xong, chỉ khi màn đủ rộng).
  function restoreSplit() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(SPLIT_KEY)); } catch (e) { v = null; }
    if (!v || !v.id || v.id === current || (splitMq && !splitMq.matches) || !isAllowed(v.id)) return;
    pinPage(v.id);
  }

  // Thanh tab: mép mờ khi còn tab bị khuất; con lăn chuột dọc cuộn ngang; nút "<" ">" cuộn ~1 trang tab.
  function setupNavScroll() {
    const nav = $('shell-nav');
    function step(dir) {
      nav.scrollBy({ left: dir * Math.max(120, nav.clientWidth * 0.7), behavior: 'smooth' });
    }
    $('shell-nav-prev').addEventListener('click', function () { step(-1); });
    $('shell-nav-next').addEventListener('click', function () { step(1); });
    nav.addEventListener('scroll', navFade, { passive: true });
    window.addEventListener('resize', navFade);
    // Thanh tab hẹp lại sau khi đã cuộn tới tab đang mở (nút trạng thái, nút trang hiện ra sau): cuộn lại để tab đó không nằm dưới mép mờ.
    if (window.ResizeObserver) {
      let lastW = nav.clientWidth;
      new ResizeObserver(function () {
        if (nav.clientWidth === lastW) return;
        lastW = nav.clientWidth;
        const a = nav.querySelector('a[aria-current="page"]');
        if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        navFade();
      }).observe(nav);
    }
    nav.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || nav.scrollWidth <= nav.clientWidth) return;
      e.preventDefault();
      nav.scrollLeft += e.deltaY;
    }, { passive: false });
    navFade();
  }
  function navFade() {
    const nav = $('shell-nav');
    const max = nav.scrollWidth - nav.clientWidth;
    const canL = nav.scrollLeft > 2, canR = nav.scrollLeft < max - 2;
    nav.classList.toggle('can-l', canL);
    nav.classList.toggle('can-r', canR);
    $('shell-navwrap').classList.toggle('over', max > 2);
    $('shell-nav-prev').disabled = !canL;
    $('shell-nav-next').disabled = !canR;
  }

  // Trang đang mở có <html data-theme-fixed> → thanh khung cùng màu cho liền mạch (hiện chỉ trang Đăng nhập dùng,
  // các trang chức năng đều đổi theo nút giao diện chung; giữ để tương thích).
  function lockTheme() {
    const doc = current && docOf(frames[current]);
    // Trang đang tải dở (vừa chuyển địa chỉ, VD Tử vi → temple.html?tab=tuvi) chưa có <html>: để lần watch() khi tải xong.
    const root = doc && doc.documentElement;
    const fixed = root ? root.getAttribute('data-theme-fixed') : null;
    VST.theme.lock(fixed == null ? false : fixed === 'light' ? 'light' : 'dark');
  }

  const THEME_ICONS = {
    dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    system: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
  };
  // Màu nhấn (js/theme.js ACCENTS, lưu máy 'vst.accent'): nút chấm màu cạnh Đăng xuất → hàng ô màu.
  function setupAccent(host) {
    const btn = host.querySelector('.ub-accent-btn'), pop = host.querySelector('.ub-accent-pop');
    if (!btn || !pop || !VST.theme.ACCENTS) return;
    function render() {
      const cur = VST.theme.accent();
      const den = VST.theme.density ? VST.theme.density() : 'comfy';
      pop.innerHTML = '<span class="ub-pop-h">Màu nhấn</span>' + VST.theme.ACCENTS.map((x) =>
        '<button type="button" class="ub-sw" data-accent="' + x.id + '" aria-pressed="' + (x.id === cur) + '" ' +
        'style="--sw-a:' + x.dark[0] + ';--sw-b:' + x.dark[1] + '"><span>' + x.label + '</span></button>').join('') +
        (VST.theme.DENSITIES ? '<span class="ub-pop-h ub-den-h">Mật độ (màn rộng)</span><span class="ub-den" role="group" aria-label="Mật độ hiển thị">' +
          VST.theme.DENSITIES.map((x) => '<button type="button" data-density="' + x.id + '" aria-pressed="' + (x.id === den) + '" title="' +
            (x.id === 'compact' ? 'Khoảng cách, nút và dòng bảng nhỏ hơn để thấy nhiều số liệu hơn (từ 900px)' : 'Khoảng cách mặc định') + '">' +
            x.label + '</button>').join('') + '</span>' : '') +
        (document.fullscreenEnabled && document.documentElement.requestFullscreen
          ? '<button type="button" class="ub-sw ub-fs" data-act="fullscreen" aria-pressed="' + !!document.fullscreenElement + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (document.fullscreenElement ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5') + '"/></svg>' +
            '<span>' + (document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình') + '</span></button>'
          : '') +
        '<button type="button" class="ub-sw ub-fs ub-more" data-act="prefs"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg><span>Thêm tùy chỉnh…</span></button>';
    }
    function close() { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!pop.hidden) { close(); return; }
      render(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
    });
    pop.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="prefs"]')) { e.stopPropagation(); close(); openPrefs(); return; }
      if (e.target.closest('[data-act="fullscreen"]')) {
        e.stopPropagation();
        const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () { toast('Trình duyệt không cho mở toàn màn hình.'); });
        close();
        return;
      }
      const d = e.target.closest('[data-density]');
      if (d) { e.stopPropagation(); VST.theme.setDensity(d.getAttribute('data-density')); render(); return; }
      const b = e.target.closest('[data-accent]');
      if (!b) return;
      e.stopPropagation();
      VST.theme.setAccent(b.getAttribute('data-accent'));
      render();
    });
    document.addEventListener('click', function (e) { if (!pop.hidden && !host.querySelector('.ub-accent').contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { close(); btn.focus(); } });
  }

  function renderThemeButton() {
    const t = VST.theme, m = t.mode(), b = $('shell-theme-btn');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + THEME_ICONS[m] + '</svg>' +
      '<span class="sr-only">Giao diện: ' + t.LABELS[m] + '</span>';
    b.title = 'Giao diện: ' + t.LABELS[m] + ' (bấm để chuyển sang ' + t.LABELS[t.next()] + ')' +
      (m === 'light' && t.resolved() === 'dark' ? ' · trang này dùng bảng màu riêng (tối)' : '');
  }

  function renderFxButton() {
    const b = $('shell-fx-btn');
    const reduced = VST.Spider.reducedMotion();
    b.disabled = reduced;
    b.setAttribute('aria-pressed', VST.Spider.allowed() ? 'true' : 'false');
    b.title = reduced ? 'Hiệu ứng nhện: Tắt (máy đang giảm chuyển động)'
      : 'Hiệu ứng nhện: ' + (VST.Spider.prefOn() ? 'Bật' : 'Tắt') + ' (bấm để đổi)';
  }

  // Theo dõi tiêu đề và trạng thái (#status-dot, #status-text) của trang con để hiện trên thanh của khung.
  function watch(id) {
    const f = frames[id];
    const doc = docOf(f);
    if (f.obs) f.obs.disconnect();
    if (!doc) return;
    if (VST.spider) VST.spider.watch(doc); // nhện bám theo khung khi cuộn trong trang
    f.obs = new MutationObserver(function () { if (current === id) renderMeta(); });
    [doc.getElementById('status-dot'), doc.getElementById('status-text'), doc.querySelector('title')].forEach(function (n) {
      if (n) f.obs.observe(n, { attributes: true, childList: true, characterData: true, subtree: true });
    });
    if (current === id) { renderMeta(); lockTheme(); }
  }

  function renderMeta() {
    const doc = docOf(frames[current]);
    const dot = doc && doc.getElementById('status-dot');
    const text = doc && doc.getElementById('status-text');
    $('shell-status').hidden = !text;
    if (text) {
      $('shell-status-dot').className = dot ? dot.className : 'dot';
      $('shell-status-text').textContent = text.textContent;
      $('shell-status').title = text.textContent;
    }
    document.title = (doc && doc.title) || DEFAULT_TITLE;
    const theme = doc && doc.querySelector('meta[name="theme-color"]');
    if (theme) document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.getAttribute('content'));
  }

  // ---------- Ô tìm nhanh (Ctrl/⌘+K, "/", nút tìm trên thanh) ----------
  // Kết quả từ VST.palette.search (js/palette.js): trang + mã cổ phiếu (VST.universe) + phái sinh.
  const pal = { items: [], index: 0, back: null };

  function setupPalette() {
    const input = $('palette-input');
    $('shell-palette').addEventListener('click', function (e) {
      if (e.target === this) closePalette();
      const li = e.target.closest('[data-i]');
      if (li) choose(Number(li.dataset.i));
    });
    input.addEventListener('input', function () { pal.index = 0; renderPalette(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = pal.items.length;
        if (n) pal.index = (pal.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        renderPalette(true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        choose(pal.index);
      } else if (e.key === 'Escape') {
        closePalette();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (!$('shell-palette').hidden) { if (e.key === 'Escape') closePalette(); return; }
      if (VST.auth.isPaletteKey(e)) { e.preventDefault(); openPalette(); }
      else if (VST.auth.isHelpKey && VST.auth.isHelpKey(e)) { e.preventDefault(); openHelp(); }
      else if (VST.auth.tabKey && VST.auth.tabKey(e)) { e.preventDefault(); openTab(VST.auth.tabKey(e)); }
      else if (VST.auth.isSplitKey && VST.auth.isSplitKey(e)) { e.preventDefault(); toggleSplit(); }
      else if (VST.auth.marketKey && VST.auth.marketKey(e)) { e.preventDefault(); marketByIndex(VST.auth.marketKey(e)); }
    });
  }

  // Alt + n: mở tab thứ n trên hàng tab của thị trường đang chọn (thứ tự như trên thanh).
  function openTab(n) {
    if (!allowed) return;
    const list = pagesOf(mk.market);
    const p = list[n - 1];
    if (p && p.id !== current) open(p.id);
  }

  // ---------- Bảng phím tắt (phím "?") ----------
  const HELP = [
    { title: 'Chung', keys: [
      [['Ctrl', 'K'], 'Tìm nhanh mã hoặc trang (⌘ K trên Mac)'], [['/'], 'Tìm nhanh mã hoặc trang'],
      [['?'], 'Mở bảng phím tắt này'], [['Alt', '1–9'], 'Mở tab thứ 1–9 trên thanh'], [['Alt', 'Shift', '1–4'], 'Đổi thị trường: ' + MARKETS.map((m) => m.label.replace(',', '')).join(', ')], [['Nhấn đúp tiêu đề'], 'Phóng to / thu nhỏ một khung (máy tính)'], [['Chuột phải vào mã'], 'Menu: Đồ thị, Tổng quan, Hội chẩn, Theo dõi, Sao chép'], [['Alt', '\\'], 'Chia đôi / bỏ chia đôi màn hình (từ 1200px)'], [['Alt', 'W'], 'Mở / đóng danh mục theo dõi nổi (từ 1200px)'], [['Chuột phải tiêu đề bảng'], 'Sao chép bảng (dán vào Excel) hoặc tải CSV'], [['Esc'], 'Đóng hộp đang mở'] ] },
    { title: 'Ô tìm nhanh', keys: [[['↑', '↓'], 'Chọn kết quả', 'or'], [['Enter'], 'Mở kết quả đang chọn']] },
    { title: 'Bảng giá', keys: [
      [['A–Z', '0–9'], 'Gõ thẳng để tìm mã, Enter tô sáng mã trên bảng (chưa có thì thêm vào danh mục)', 'or'],
      [['↑', '↓'], 'Mã trên / dưới khi đang mở hộp chi tiết', 'or'], [['Esc'], 'Xóa ô tìm hoặc đóng hộp chi tiết'] ] },
    { title: 'Đồ thị kỹ thuật', keys: [
      [['A–Z', '0–9'], 'Gõ thẳng để tìm mã, Enter đổi mã ô đang chọn', 'or'],
      [['Space'], 'Mã kế tiếp trong danh mục theo dõi'], [['Shift', 'Space'], 'Mã trước trong danh mục theo dõi'],
      [['Alt', 'T'], 'Đường xu hướng'], [['Alt', 'H'], 'Đường ngang'], [['Alt', 'J'], 'Tia ngang'],
      [['Alt', 'V'], 'Đường dọc'], [['Alt', 'C'], 'Đường chữ thập'], [['Alt', 'F'], 'Fibonacci thoái lui'],
      [['Alt', 'R'], 'Về khung nhìn mặc định'], [['Alt', 'I'], 'Thêm chỉ báo'], [['Alt', 'A'], 'Đặt cảnh báo giá'],
      [['Alt', 'S'], 'Chụp ảnh biểu đồ'], [['Alt', 'L'], 'Bật / tắt thang log'], [['Alt', 'W'], 'Thêm mã đang xem vào danh mục theo dõi'], [['Ctrl', 'Alt', 'S'], 'Sao chép ảnh biểu đồ (dán vào Zalo, Word…)'], [['Alt', 'P'], 'Phát lại nến'], [['Shift', '→'], 'Khi phát lại: tới 1 nến (Shift+← lùi, Shift+↓ phát / dừng)'], [['Alt', 'G'], 'Đi tới ngày'], [['Shift', 'F'], 'Toàn màn hình biểu đồ'],
      [['←', '→'], 'Cuộn 1 nến (giữ Shift: 10 nến)', 'or'], [['↑', '↓'], 'Phóng to / thu nhỏ', 'or'], [['+', '−'], 'Phóng to / thu nhỏ', 'or'],
      [['Shift', 'Nhấn'], 'Đo nhanh chênh giá, %, số nến (nhấn lần nữa để dừng)'], [['Chuột phải trục giá'], 'Thang tự động, log, %, đảo ngược'],
      [['Kéo vạch cạnh cột phải'], 'Đổi độ rộng biểu đồ và cột bên phải (nhấn đúp: về mặc định)'], [['Kéo đường cảnh báo'], 'Dời mức cảnh báo giá'], [['Kính lúp'], 'Kéo qua đoạn nến để phóng vừa đoạn đó'], [['Cửa sổ dữ liệu'], 'Giá và giá trị chỉ báo tại nến dưới con trỏ'], [['Nút + cạnh trục giá'], 'Menu tại mức giá con trỏ: cảnh báo, vẽ đường ngang'], [['Chuột phải khung chỉ báo'], 'Cài đặt, ẩn, chuyển, phóng to, xóa chỉ báo'], [['Nhấn đúp khung chỉ báo'], 'Mở cài đặt chỉ báo đó'], [['Gõ số'], 'Đổi khung thời gian: 5, 15, 1h, 1d, 1w, 1M rồi Enter'],
      [['Ctrl', 'Z'], 'Hoàn tác hình vẽ, chỉ báo'], [['Ctrl', 'Y'], 'Làm lại hình vẽ, chỉ báo'], [['Delete'], 'Xóa hình đang chọn'],
      [['Ctrl', 'C'], 'Sao chép hình đang chọn'], [['Ctrl', 'V'], 'Dán hình vào ô đang chọn (mã khác: đúng chỗ cũ)'],
      [['Esc'], 'Hủy hình đang vẽ'], [['Chuột phải vùng nến'], 'Đặt nhanh cảnh báo giá tại mức dưới con trỏ (Shift + chuột phải: menu trình duyệt)'] ] },
  ];

  function openHelp() {
    let box = $('shell-help');
    if (!box) {
      box = document.createElement('div');
      box.id = 'shell-help';
      box.className = 'shell-help';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Phím tắt');
      box.innerHTML = '<div class="shell-help-box"><div class="shell-more-head"><b>Phím tắt</b>' +
        '<button type="button" class="shell-more-x" data-act="close" aria-label="Đóng">×</button></div><div class="shell-help-body">' +
        HELP.map(function (g) {
          return '<section><h3>' + g.title + '</h3><dl>' + g.keys.map(function (k) {
            // k[2] === 'or': các phím bấm riêng từng phím (↑ hoặc ↓), không phải bấm cùng lúc.
            return '<dt>' + k[0].map(function (x) { return '<kbd>' + VST.escapeHtml(x) + '</kbd>'; }).join(k[2] === 'or' ? '<i>/</i>' : '<i>+</i>') + '</dt><dd>' + VST.escapeHtml(k[1]) + '</dd>';
          }).join('') + '</dl></section>';
        }).join('') + '</div></div>';
      document.body.appendChild(box);
      box.addEventListener('click', function (e) {
        if (e.target === box || e.target.closest('[data-act="close"]')) closeHelp();
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) closeHelp(); });
    }
    box.hidden = false;
    const x = box.querySelector('[data-act="close"]');
    if (x) x.focus();
  }

  function closeHelp() {
    const box = $('shell-help');
    if (box) box.hidden = true;
    const f = frames[current];
    if (f) { try { f.el.contentWindow.focus(); } catch (e) { /* bỏ qua */ } }
  }

  function openPalette() {
    if (!allowed) return;
    const box = $('shell-palette');
    if (!box.hidden) { $('palette-input').focus(); return; }
    pal.back = document.activeElement;
    box.hidden = false;
    $('palette-input').value = '';
    // Gợi ý ngắn trên màn hẹp (bản đầy đủ bị cắt); ô này cũng tìm theo tên công ty (VST.companyNames).
    const narrow = window.matchMedia && window.matchMedia('(max-width: 519px)').matches;
    $('palette-input').placeholder = narrow ? 'Mã, tên công ty hoặc trang…' : 'Gõ mã, tên công ty, tên trang, hoặc > để chạy lệnh…';
    pal.index = 0;
    renderPalette();
    $('palette-input').focus();
    loadWorld();
  }

  function closePalette() {
    $('shell-palette').hidden = true;
    const f = frames[current];
    if (f) { try { f.el.contentWindow.focus(); } catch (e) { /* bỏ qua */ } }
  }

  // Mã ưu tiên khi gõ dở: danh mục theo dõi chung (Bảng giá + Đồ thị kỹ thuật) + các rổ chỉ số (VN30, HNX30).
  function popularSymbols() {
    const mine = VST.watchStore ? VST.watchStore.list() : [];
    const pb = VST.config.priceboard;
    return mine.concat(pb.defaultWatchlist, ...pb.groups.map((g) => g.symbols || []));
  }

  // Lệnh của ô tìm nhanh (gõ tên lệnh, hoặc ">" để xem mọi lệnh): giao diện, mật độ, màu nhấn, toàn màn hình…
  function paletteCommands() {
    const T = VST.theme;
    const list = [
      { id: 'theme:dark', label: 'Giao diện tối', hint: 'Đổi giao diện', words: 'theme dark nen den toi' },
      { id: 'theme:light', label: 'Giao diện sáng', hint: 'Đổi giao diện', words: 'theme light nen trang sang' },
      { id: 'theme:system', label: 'Giao diện theo hệ thống', hint: 'Đổi giao diện', words: 'theme system tu dong' },
    ];
    if (T.DENSITIES) {
      list.push({ id: 'density:compact', label: 'Mật độ Gọn', hint: 'Thấy nhiều số liệu hơn (màn rộng)', words: 'density compact gon dense' });
      list.push({ id: 'density:comfy', label: 'Mật độ Thoáng', hint: 'Khoảng cách mặc định', words: 'density comfy thoang' });
    }
    (T.ACCENTS || []).forEach((x) => list.push({ id: 'accent:' + x.id, label: 'Màu nhấn ' + x.label, hint: 'Đổi màu nhấn', words: 'accent mau nhan color' }));
    if (document.fullscreenEnabled) list.push({ id: 'fullscreen', label: document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình', hint: 'Che thanh trình duyệt', words: 'fullscreen toan man hinh' });
    list.push({ id: 'spider', label: (VST.Spider && VST.Spider.prefOn() ? 'Tắt' : 'Bật') + ' hiệu ứng nhện', hint: 'Hiệu ứng', words: 'spider nhen hieu ung' });
    if (split && split !== current) list.push({ id: 'swap', label: 'Đổi bên hai trang', hint: 'Trang ghim sang trái, trang đang mở sang phải', words: 'swap doi ben chia doi' });
    list.push(split ? { id: 'split:off', label: 'Bỏ chia đôi màn hình', hint: 'Về một trang', words: 'split chia doi' }
      : { id: 'split:on', label: 'Chia đôi màn hình', hint: 'Ghim trang này bên phải (màn từ 1200px)', words: 'split chia doi song song ghim' });
    if (!splitMq || splitMq.matches) {
      (allowed || []).filter((p) => p.id !== current && p.id !== split).forEach((p) => list.push({
        id: 'pin:' + p.id, label: 'Ghim bên phải: ' + p.label, hint: 'Chia đôi màn hình với trang đang mở', words: 'ghim pin chia doi ' + (p.tab || ''),
      }));
    }
    if (tabOrder()[mk.market]) list.push({ id: 'order:reset', label: 'Đặt lại thứ tự tab', hint: 'Về thứ tự mặc định của thị trường đang chọn', words: 'tab thu tu sap xep reset' });
    let pvOff = false;
    try { pvOff = localStorage.getItem('vst.symPreview') === 'off'; } catch (e) { /* bỏ qua */ }
    list.push({ id: 'preview', label: (pvOff ? 'Bật' : 'Tắt') + ' xem nhanh mã khi rê chuột', hint: 'Thẻ giá nhỏ khi giữ chuột trên mã', words: 'preview xem nhanh hover the gia' });
    // Cảnh báo giá đang chờ của thị trường đang chọn (js/shell-alerts.js theo dõi nền): mở tab Cảnh báo của Quant thị trường đó.
    const al = ALERTS_BY_MARKET[mk.market] || ALERTS_BY_MARKET.vn;
    const alertsWaiting = (function () { try { return (JSON.parse(localStorage.getItem(al.key)) || []).filter((a) => a && !a.firedAt && !(VST.priceAlerts && VST.priceAlerts.expired && VST.priceAlerts.expired(a))).length; } catch (e) { return 0; } })();
    if (isAllowed(al.page)) list.push({ id: 'alerts', label: 'Cảnh báo giá' + (alertsWaiting ? ' (' + alertsWaiting + ' đang chờ)' : ''), hint: 'Xem, thêm, bật lại cảnh báo giá ' + al.what, words: 'canh bao gia alert thong bao' });
    // Thông báo gần đây (nút chuông, js/shell-alerts.js).
    if (document.getElementById('shell-bell')) list.push({ id: 'notices', label: 'Thông báo gần đây', hint: 'Các cảnh báo đã báo trong 3 ngày qua', words: 'thong bao chuong lich su canh bao notification bell' });
    // Mã đang nắm theo Nhật ký lệnh (js/journal-holds.js): mở Bảng giá ở tab Đang nắm (giá realtime, lãi lỗ từng mã).
    const heldN = (function () { const m = VST.journalHolds && VST.journalHolds.get(); return m ? Object.keys(m).length : 0; })();
    if (mk.market === 'vn' && heldN && isAllowed('priceboard')) list.push({ id: 'held', label: 'Mã đang nắm (' + heldN + ') trên Bảng giá', hint: 'Theo Nhật ký lệnh: giá realtime, lãi lỗ từng mã', words: 'dang nam vi the danh muc lai lo nhat ky lenh portfolio holdings' });
    // Báo cáo giao dịch 1 trang của Nhật ký lệnh (js/journal-report.js), khi sổ đã có dòng.
    const jHas = (function () { try { const b = JSON.parse(localStorage.getItem('vst.journal.v1') || 'null'); return !!(b && b.fills && b.fills.length); } catch (e) { return false; } })();
    if (isAllowed('journal')) list.push({ id: 'journal', label: 'Nhật ký lệnh', hint: 'Trong Danh mục giả lập: ghi lệnh thật, lãi lỗ, thống kê', words: 'nhat ky lenh ghi lenh so lenh journal trade log' });
    if (isAllowed('journal')) list.push({ id: 'jday', label: 'Ghi chú phiên hôm nay (Nhật ký lệnh)', hint: 'Viết nhận xét cuối phiên: thị trường, lệnh đúng sai, việc phiên sau', words: 'ghi chu phien nhat ky nhan xet cuoi ngay review journal note' });
    if (jHas && isAllowed('journal')) list.push({ id: 'jreport', label: 'Báo cáo giao dịch (Nhật ký lệnh)', hint: 'Một trang A4: lãi lỗ, từng tháng, lệnh lớn nhất; in hoặc lưu PDF', words: 'bao cao giao dich nhat ky lenh pdf in report thong ke' });
    if (VST.shellWatch && VST.shellWatch.toggle) list.push({ id: 'watch', label: (VST.shellWatch.isOpen() ? 'Đóng' : 'Mở') + ' danh mục theo dõi nổi', hint: 'Ngăn bên phải, mọi trang (Alt+W, từ 1200px)', words: 'watchlist danh muc theo doi noi' });
    layouts().forEach((L, i) => list.push({ id: 'layout:' + i, label: 'Bố cục: ' + L.name, hint: 'Mở bố cục đã lưu', words: 'bo cuc layout workspace' }));
    list.push({ id: 'layout-save', label: 'Lưu bố cục hiện tại…', hint: 'Trang, chia đôi, danh mục nổi, mật độ', words: 'bo cuc layout workspace luu save' });
    layouts().forEach((L, i) => list.push({ id: 'layout-del:' + i, label: 'Xóa bố cục: ' + L.name, hint: 'Bỏ bố cục đã lưu', words: 'bo cuc layout xoa delete' }));
    list.push({ id: 'prefs', label: 'Tùy chỉnh hiển thị', hint: 'Giao diện, màu nhấn, mật độ, bố cục, sao lưu ghi chú', words: 'settings cai dat tuy chinh hien thi' });
    list.push({ id: 'print', label: 'In / Lưu PDF trang đang mở', hint: 'Giấy trắng, chỉ nội dung trang', words: 'print in pdf luu' });
    list.push({ id: 'reload', label: 'Tải lại trang đang mở', hint: 'Lấy lại dữ liệu trang hiện tại', words: 'reload refresh tai lai lam moi' });
    list.push({ id: 'help', label: 'Bảng phím tắt', hint: 'Phím ?', words: 'help phim tat shortcut' });
    return list;
  }

  // Danh sách cảnh báo giá của từng thị trường (localStorage) và trang Quant có tab Cảnh báo để xem.
  const ALERTS_BY_MARKET = {
    vn: { key: 'vst.pricealerts.v1', page: 'quant', what: 'cổ phiếu' },
    us: { key: 'vst.us.alerts.v1', page: 'us-quant', what: 'cổ phiếu Mỹ' },
    fx: { key: 'vst.forex.alerts.v1', page: 'fx-quant', what: 'Forex & Vàng' },
    cr: { key: 'vst.crypto.alerts.v1', page: 'cr-quant', what: 'coin' },
  };
  const RECENT_KEY = 'vst.palette.recent.v1';
  function paletteRecent() {
    try { const v = JSON.parse(localStorage.getItem(RECENT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }

  // ---------- Bố cục đã lưu (máy tính): trang bên trái, trang ghim bên phải + tỷ lệ, ngăn danh mục, mật độ ----------
  // localStorage vst.shell.layouts.v1 = [{ name, left, split, pos, wl, density }], tối đa 12; lệnh trong ô tìm nhanh.
  const LAYOUT_KEY = 'vst.shell.layouts.v1';
  function layouts() { try { const v = JSON.parse(localStorage.getItem(LAYOUT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function saveLayouts(v) { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(v.slice(0, 12))); } catch (e) { toast('Không lưu được bố cục (bộ nhớ trình duyệt đầy).'); } }
  function currentLayout(name) {
    let pos = 50;
    try { const v = JSON.parse(localStorage.getItem(SPLIT_KEY)); if (v && v.pos) pos = v.pos; } catch (e) { /* bỏ qua */ }
    return {
      name: name, left: current, split: split && split !== current ? split : null, pos: pos,
      wl: !!(VST.shellWatch && VST.shellWatch.isOpen && VST.shellWatch.isOpen()),
      density: VST.theme.density ? VST.theme.density() : 'comfy',
    };
  }
  function applyLayout(L) {
    if (!L || !isAllowed(L.left)) { toast('Bố cục có trang tài khoản chưa được mở.'); return; }
    if (VST.theme.setDensity && L.density) VST.theme.setDensity(L.density);
    setSplit(null);
    open(L.left, '');
    if (L.split && isAllowed(L.split) && (!splitMq || splitMq.matches)) {
      $('shell-frames').style.setProperty('--split', Math.max(25, Math.min(75, L.pos || 50)) + '%');
      saveSplit(Math.max(25, Math.min(75, L.pos || 50)));
      pinPage(L.split);
    }
    if (VST.shellWatch && VST.shellWatch.toggle) VST.shellWatch.toggle(!!L.wl);
    toast('Đã mở bố cục "' + L.name + '".');
  }
  function askLayoutName() {
    const dlg = document.createElement('div');
    dlg.className = 'sym-note';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', 'Lưu bố cục');
    const L = currentLayout('');
    const lbl = (id) => { const p = PAGES.find((x) => x.id === id); return p ? p.label : id; };
    dlg.innerHTML = '<form class="sym-note-box"><div class="sym-note-h"><b>Lưu bố cục hiện tại</b><span>Chỉ lưu trên máy này</span></div>' +
      '<p class="dim" style="margin:0;font-size:var(--fs-sm)">' + VST.escapeHtml(lbl(L.left) + (L.split ? ' | ' + lbl(L.split) + ' (' + Math.round(L.pos) + '%)' : '') +
        (L.wl ? ' · danh mục nổi' : '') + ' · mật độ ' + (L.density === 'compact' ? 'Gọn' : 'Thoáng')) + '</p>' +
      '<input class="input" maxlength="40" placeholder="Tên bố cục, vd. Phiên sáng" aria-label="Tên bố cục">' +
      '<div class="sym-note-act"><span class="sym-note-sp"></span><button type="button" class="btn btn-sm" data-act="cancel">Hủy</button>' +
      '<button type="submit" class="btn btn-sm btn-primary">Lưu</button></div></form>';
    document.body.appendChild(dlg);
    const inp = dlg.querySelector('input');
    const done = () => dlg.remove();
    dlg.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = inp.value.trim().slice(0, 40);
      if (!name) { inp.focus(); return; }
      const v = layouts().filter((x) => x.name !== name);
      v.unshift(currentLayout(name));
      saveLayouts(v);
      toast('Đã lưu bố cục "' + name + '". Mở lại bằng Ctrl+K → gõ tên bố cục.');
      done();
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('[data-act="cancel"]')) done(); });
    dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); done(); } });
    inp.focus();
  }

  // ---------- Tùy chỉnh hiển thị (một hộp gom mọi lựa chọn hiển thị + sao lưu ghi chú theo mã) ----------
  function openPrefs() {
    let box = $('shell-prefs');
    if (!box) {
      box = document.createElement('div');
      box.id = 'shell-prefs';
      box.className = 'shell-help';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Tùy chỉnh hiển thị');
      document.body.appendChild(box);
      box.addEventListener('click', prefsClick);
      box.addEventListener('change', function (e) {
        const f = e.target.closest('input[type="file"]');
        if (f && f.files && f.files[0]) importNotes(f.files[0]);
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) closePrefs(); });
    }
    renderPrefs();
    box.hidden = false;
    const x = box.querySelector('[data-act="close"]');
    if (x) x.focus();
  }
  function closePrefs() { const b = $('shell-prefs'); if (b) b.hidden = true; }
  function seg(name, opts, cur) {
    return '<div class="seg prf-seg" role="group">' + opts.map((o) => '<button type="button" data-pref="' + name + '" data-v="' + o[0] + '" class="' + (o[0] === cur ? 'active' : '') +
      '" aria-pressed="' + (o[0] === cur) + '">' + o[1] + '</button>').join('') + '</div>';
  }
  function renderPrefs() {
    const T = VST.theme, esc = VST.escapeHtml;
    let notes = {};
    try { notes = JSON.parse(localStorage.getItem('vst.symnotes.v1')) || {}; } catch (e) { notes = {}; }
    let pvOff = false, sndOff = false, pkOff = false;
    try { pvOff = localStorage.getItem('vst.symPreview') === 'off'; sndOff = localStorage.getItem('vst.alertSound') === 'off'; pkOff = localStorage.getItem('vst.picksNotify') === 'off'; } catch (e) { /* bỏ qua */ }
    const nNotes = Object.keys(notes).length, L = layouts();
    const row = (label, ctl, hint) => '<div class="sp-row"><div><b>' + label + '</b>' + (hint ? '<small>' + hint + '</small>' : '') + '</div><div class="sp-ctl">' + ctl + '</div></div>';
    $('shell-prefs').innerHTML = '<div class="shell-help-box sp-box"><div class="shell-more-head"><b>Tùy chỉnh hiển thị</b>' +
      '<button type="button" class="shell-more-x" data-act="close" aria-label="Đóng">×</button></div><div class="sp-body">' +
      row('Giao diện', seg('theme', [['dark', 'Tối'], ['light', 'Sáng'], ['system', 'Hệ thống']], T.mode())) +
      row('Màu nhấn', '<div class="sp-sw">' + (T.ACCENTS || []).map((x) => '<button type="button" data-pref="accent" data-v="' + x.id + '" title="' + x.label + '" aria-pressed="' + (x.id === T.accent()) +
        '" style="--sw-a:' + x.dark[0] + ';--sw-b:' + x.dark[1] + '"><span class="sr-only">' + x.label + '</span></button>').join('') + '</div>') +
      (T.DENSITIES ? row('Mật độ', seg('density', [['comfy', 'Thoáng'], ['compact', 'Gọn']], T.density()), 'Gọn: thấy nhiều số liệu hơn, từ 900px') : '') +
      row('Xem nhanh mã', seg('preview', [['on', 'Bật'], ['off', 'Tắt']], pvOff ? 'off' : 'on'), 'Thẻ giá khi giữ chuột trên một mã') +
      row('Âm báo cảnh báo', seg('sound', [['on', 'Bật'], ['off', 'Tắt']], sndOff ? 'off' : 'on'), 'Tiếng "ting" ngắn khi cảnh báo giá hoặc mức cắt lỗ, chốt lời trong Nhật ký lệnh kích hoạt') +
      (isAllowed('quant') ? row('Báo điểm mua', seg('picks', [['on', 'Bật'], ['off', 'Tắt']], pkOff ? 'off' : 'on'), 'Khoảng 14:15 và sau 15:10 mỗi phiên, khi web đang mở: mã đang có điểm mua và mã đang nắm chạm luật bán; kèm chiến lược đã lưu có bật Báo mỗi ngày, Báo trong phiên') : '') +
      (VST.Spider ? row('Hiệu ứng nhện', seg('spider', [['on', 'Bật'], ['off', 'Tắt']], VST.Spider.prefOn() ? 'on' : 'off')) : '') +
      row('Thứ tự tab', '<button type="button" class="btn btn-sm" data-act="order-reset"' + (tabOrder()[mk.market] ? '' : ' disabled') + '>Đặt lại</button>', 'Kéo tab trên thanh để tự xếp (từ 1200px)') +
      row('Bố cục đã lưu', L.length ? '<ul class="sp-list">' + L.map((x, i) => '<li><span>' + esc(x.name) + '</span><button type="button" class="btn btn-sm" data-act="layout-open" data-i="' + i + '">Mở</button>' +
        '<button type="button" class="btn btn-sm btn-danger" data-act="layout-del" data-i="' + i + '">Xóa</button></li>').join('') + '</ul>' : '<span class="dim">Chưa có. Ctrl+K → "Lưu bố cục hiện tại…"</span>') +
      row('Ghi chú theo mã', '<span class="dim">' + nNotes + ' mã</span><button type="button" class="btn btn-sm" data-act="notes-export"' + (nNotes ? '' : ' disabled') + '>Tải về</button>' +
        '<label class="btn btn-sm sp-file">Nhập từ file<input type="file" accept="application/json,.json" hidden></label>', 'Chỉ lưu trên máy này: tải về để sao lưu hoặc chuyển sang máy khác') +
      '</div><p class="sp-foot dim">Phím tắt: bấm <kbd>?</kbd> · Tìm nhanh và lệnh: <kbd>Ctrl</kbd> <kbd>K</kbd></p></div>';
  }
  function prefsClick(e) {
    const box = $('shell-prefs');
    if (e.target === box || e.target.closest('[data-act="close"]')) { closePrefs(); return; }
    const p = e.target.closest('[data-pref]');
    const T = VST.theme;
    if (p) {
      const v = p.dataset.v, k = p.dataset.pref;
      if (k === 'theme') { T.set(v); renderThemeButton(); }
      else if (k === 'accent') T.setAccent(v);
      else if (k === 'density' && T.setDensity) T.setDensity(v);
      else if (k === 'preview') { try { localStorage.setItem('vst.symPreview', v); } catch (err) { /* bỏ qua */ } }
      else if (k === 'sound') { try { localStorage.setItem('vst.alertSound', v); } catch (err) { /* không lưu được */ } }
      else if (k === 'picks') { try { localStorage.setItem('vst.picksNotify', v); } catch (err) { /* không lưu được */ } }
      else if (k === 'spider' && VST.Spider) { VST.Spider.setPref(v === 'on'); VST.spider.setEnabled(VST.Spider.allowed()); renderFxButton(); }
      renderPrefs();
      return;
    }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act, i = Number(a.dataset.i);
    if (act === 'order-reset') { saveTabOrder(mk.market, null); renderNav(); applySplit(); toast('Đã đặt lại thứ tự tab.'); renderPrefs(); }
    else if (act === 'layout-open') { closePrefs(); applyLayout(layouts()[i]); }
    else if (act === 'layout-del') { saveLayouts(layouts().filter((x, j) => j !== i)); renderPrefs(); }
    else if (act === 'notes-export') {
      let raw = '{}';
      try { raw = localStorage.getItem('vst.symnotes.v1') || '{}'; } catch (err) { /* bỏ qua */ }
      const blob = new Blob([raw], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'ghi-chu-ma-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    }
  }
  function importNotes(file) {
    if (file.size > 500000) { toast('File quá lớn.'); return; }
    const rd = new FileReader();
    rd.onload = function () {
      let data = null;
      try { data = JSON.parse(String(rd.result)); } catch (e) { data = null; }
      if (!data || typeof data !== 'object' || Array.isArray(data) || !VST.symMenu || !VST.symMenu.setNote) { toast('File không đúng định dạng ghi chú.'); return; }
      let cur = {};
      try { cur = JSON.parse(localStorage.getItem('vst.symnotes.v1')) || {}; } catch (e) { cur = {}; }
      let n = 0;
      Object.keys(data).forEach(function (sym) {
        const x = data[sym];
        const t = x && typeof x === 'object' ? x.text : x;
        if (typeof t !== 'string' || !t.trim()) return;
        const next = VST.symMenu.setNote(cur, sym, t, (x && x.at) || Date.now());
        if (next[String(sym).toUpperCase()]) { cur = next; n++; }
      });
      try { localStorage.setItem('vst.symnotes.v1', JSON.stringify(cur)); } catch (e) { toast('Không lưu được (bộ nhớ trình duyệt đầy).'); return; }
      toast('Đã nhập ' + n + ' ghi chú.');
      renderPrefs();
    };
    rd.readAsText(file);
  }

  function runCommand(id) {
    const T = VST.theme;
    const [k, v] = id.split(':');
    if (k === 'theme') { T.set(v); renderThemeButton(); toast('Đã đổi sang giao diện ' + T.LABELS[v].toLowerCase() + '.'); }
    else if (k === 'density' && T.setDensity) { T.setDensity(v); toast(v === 'compact' ? 'Đã bật mật độ Gọn (từ 900px).' : 'Đã về mật độ Thoáng.'); }
    else if (k === 'accent') T.setAccent(v);
    else if (k === 'fullscreen') {
      const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      if (p && p.catch) p.catch(function () { toast('Trình duyệt không cho mở toàn màn hình.'); });
    } else if (k === 'spider' && VST.Spider) { VST.Spider.setPref(!VST.Spider.prefOn()); VST.spider.setEnabled(VST.Spider.allowed()); renderFxButton(); }
    else if (k === 'reload') { const f = frames[current]; if (f) { try { f.el.contentWindow.location.reload(); } catch (e) { /* bỏ qua */ } } }
    else if (k === 'help') openHelp();
    else if (k === 'prefs') openPrefs();
    else if (k === 'layout') applyLayout(layouts()[Number(v)]);
    else if (k === 'layout-save') askLayoutName();
    else if (k === 'layout-del') { const all = layouts(); const L = all[Number(v)]; if (L) { saveLayouts(all.filter((x, i) => i !== Number(v))); toast('Đã xóa bố cục "' + L.name + '".'); } }
    else if (k === 'watch' && VST.shellWatch) VST.shellWatch.toggle();
    else if (k === 'alerts') open((ALERTS_BY_MARKET[mk.market] || ALERTS_BY_MARKET.vn).page, '?tab=signals');
    else if (k === 'held') open('priceboard', '?group=held');
    else if (k === 'journal') open('journal', '');
    else if (k === 'jreport') open('journal', '?tab=stats&report=1');
    else if (k === 'jday') open('journal', '?tab=days');
    else if (k === 'notices') { const b = document.getElementById('shell-bell'); if (b) setTimeout(function () { b.click(); }, 0); }
    else if (k === 'print') { const f = frames[current]; try { f.el.contentWindow.focus(); f.el.contentWindow.print(); } catch (e) { window.print(); } }
    else if (k === 'split') setSplit(v === 'on' ? current : null);
    else if (k === 'pin') pinPage(v);
    else if (k === 'swap') swapSplit();
    else if (k === 'order') { saveTabOrder(mk.market, null); renderNav(); applySplit(); renderDock(); toast('Đã đặt lại thứ tự tab.'); }
    else if (k === 'preview') {
      let off = false;
      try { off = localStorage.getItem('vst.symPreview') === 'off'; localStorage.setItem('vst.symPreview', off ? 'on' : 'off'); } catch (e) { /* bỏ qua */ }
      toast(off ? 'Đã bật xem nhanh mã khi rê chuột.' : 'Đã tắt xem nhanh mã khi rê chuột.');
    }
  }

  // Tên công ty cho ô tìm nhanh (VST.companyNames trong data.js): lần đầu mở ô thì tải nền, xong vẽ lại kết quả.
  let namesAsked = false;
  function paletteNames() {
    if (!VST.companyNames) return null;
    if (!namesAsked) {
      namesAsked = true;
      VST.companyNames.load().then(function () { if (!$('shell-palette').hidden && $('palette-input').value.trim()) renderPalette(true); }).catch(function () {});
    }
    return VST.companyNames.all();
  }

  // Mã Mỹ, Forex, vàng, coin cho ô tìm nhanh: tải js/assets.js + js/us-universe.js lần đầu mở ô (khung không cần chúng lúc khởi động).
  let worldLoading = false;
  function loadWorld() {
    if (worldLoading || (VST.assets && VST.usUniverse)) return;
    worldLoading = true;
    const cur = document.querySelector('script[src*="js/palette.js"]');
    const v = cur ? (/\?v=[^&"]*/.exec(cur.getAttribute('src')) || [''])[0] : '';
    let left = 0;
    ['js/us-universe.js', 'js/assets.js'].forEach(function (src) {
      if (src === 'js/assets.js' ? VST.assets : VST.usUniverse) return;
      left++;
      const el = document.createElement('script');
      el.src = src + v;
      el.onload = function () { if (--left === 0 && !$('shell-palette').hidden && $('palette-input').value.trim()) renderPalette(); };
      el.onerror = function () { worldLoading = false; };
      document.head.appendChild(el);
    });
  }
  function paletteWorld(q) {
    const A = VST.assets;
    if (!A) return [];
    if (!pal.world) pal.world = A.catalog({}).filter((a) => a.type !== 'stock' && a.type !== 'index' && a.type !== 'deriv');
    // Chỉ giữ mã bắt đầu bằng chữ gõ hoặc tên có từ bắt đầu bằng chữ gõ ("vic" không kéo theo "Analog Devices").
    const f = VST.palette.fold, fq = ' ' + f(q), code = String(q).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return A.search(q, pal.world, { max: 6 }).filter(function (a) {
      return (code && a.symbol.indexOf(code) === 0) || (' ' + f(a.name).replace(/[\/()]+/g, ' ')).indexOf(fq) >= 0;
    }).slice(0, 3);
  }

  function renderPalette(keepScroll) {
    const uni = VST.universe;
    pal.items = VST.palette.search($('palette-input').value, {
      commands: paletteCommands(),
      notes: (function () { try { return JSON.parse(localStorage.getItem('vst.symnotes.v1')) || {}; } catch (e) { return {}; } })(),
      recent: paletteRecent().filter((r) => r.kind === 'symbol' || (r.id !== current && allowed.some((p) => p.id === r.id))),
      pages: allowed.filter((p) => p.id !== current),
      symbols: uni ? uni.all : [],
      names: paletteNames(),
      world: paletteWorld,
      derivatives: VST.config.derivatives.contracts.map((c) => c.symbol),
      popular: popularSymbols(),
      max: 8,
    });
    const esc = VST.escapeHtml;
    $('palette-list').innerHTML = pal.items.length ? pal.items.map(function (it, i) {
      return '<li role="option" data-i="' + i + '" class="palette-item' + (i === pal.index ? ' active' : '') + '"' +
        (i === pal.index ? ' aria-selected="true"' : '') + '>' +
        '<span class="palette-kind ' + it.kind + '">' + (it.kind === 'symbol' ? 'Mã' : it.kind === 'cmd' ? 'Lệnh' : it.kind === 'note' ? 'Ghi chú' : 'Trang') + '</span>' +
        '<b>' + esc(it.label) + '</b><span class="palette-hint-text">' + esc(it.hint) + '</span>' +
        (it.recent ? '<span class="palette-recent">Gần đây</span>' : '') + '</li>';
    }).join('') : '<li class="palette-empty">Không tìm thấy. Gõ mã cổ phiếu (ví dụ HPG), tên trang, hoặc ">" để xem các lệnh.</li>';
    const act = $('palette-list').querySelector('.active');
    if (keepScroll && act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    const it = pal.items[i];
    if (!it) return;
    closePalette();
    if (it.kind === 'cmd') { runCommand(it.cmd); return; }
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(VST.palette.remember(paletteRecent(), it))); } catch (e) { /* bỏ qua */ }
    const q = it.url.indexOf('?');
    const id = (q >= 0 ? it.url.slice(0, q) : it.url).replace(/\.html$/, '');
    open(id, q >= 0 ? it.url.slice(q) : '');
  }

  // Chạm lại ô đang mở ở thanh dưới (điện thoại) → cuộn trang đó về đầu (trong khung, chạm thanh trạng thái của máy không cuộn được iframe).
  function scrollFrameTop(f) {
    const doc = docOf(f);
    if (!doc) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const win = doc.defaultView;
    if (win) win.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    doc.querySelectorAll('.fit-grow, .fit-pane').forEach(function (el) { if (el.scrollTop) el.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' }); });
  }

  function docOf(f) {
    try { return f && f.el.contentDocument; } catch (e) { return null; }
  }
})();
