// Khung ứng dụng (index.html): thanh trên cùng cố định + mỗi trang chức năng chạy trong một iframe riêng.
// Trang đã mở được giữ nguyên (ẩn đi) khi chuyển sang trang khác, nên quay lại không phải tải lại dữ liệu.
// Địa chỉ: index.html#<trang>, ví dụ #scan, #rrg; #dashboard?symbol=HPG hoặc index.html?symbol=HPG (link cũ).
// Trang con điều hướng qua VST.nav.open() / link thường (js/auth.js) → VST.shell.open().
// Con nhện hiệu ứng (VST.spider, js/spider.js) vẽ trên canvas phủ vùng trang, nhảy giữa các khung của tab đang mở;
// trang Phân tích mã gọi window.parent.VST.spider để chạy hội chẩn.
(function () {
  const $ = (id) => document.getElementById(id);
  const PAGES = VST.auth.PAGES;
  const DEFAULT_PAGE = 'dashboard';
  const DEFAULT_TITLE = 'ThảoChi Stock';
  const frames = {};  // id → { el, search, obs }
  // Phiên bản đang chạy = ?v= của chính file này. Gắn vào địa chỉ iframe để mỗi phiên bản mới tải HTML trang con mới
  // (GitHub Pages cho trình duyệt giữ HTML cũ ~10 phút).
  const VERSION = (/[?&]v=(\d+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || '';
  let allowed = null; // các trang người dùng được mở (sau khi đăng nhập)
  let current = null;

  VST.shell = { open: open };

  VST.auth.guard().then(function (ctx) {
    allowed = PAGES.filter((p) => !p.admin || ctx.profile.role === 'admin');
    $('shell-nav').innerHTML = allowed.map((p) =>
      '<a class="shell-tab" href="#' + p.id + '" data-id="' + p.id + '">' + VST.escapeHtml(p.label) + '</a>').join('');
    $('shell-user').innerHTML =
      '<span class="ub-email" title="' + VST.escapeHtml(ctx.profile.email) + '">' + VST.escapeHtml(ctx.profile.email) + '</span>' +
      '<button type="button" class="ub-btn" data-action="signout">Đăng xuất</button>';
    $('shell-user').querySelector('[data-action="signout"]').addEventListener('click', VST.auth.signOut);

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

    window.addEventListener('hashchange', openFromUrl);
    openFromUrl();
    watchVersion();
  });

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
    const check = async function () {
      if (busy || document.hidden || Date.now() - lastCheck < 60000) return;
      busy = true;
      lastCheck = Date.now();
      const v = await src.latest();
      busy = false;
      if (v && Number(v) > Number(VERSION)) {
        latest = v;
        $('shell-update').hidden = v === dismissed;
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
    const h = decodeURIComponent(location.hash.slice(1));
    const q = h.indexOf('?');
    let id = q >= 0 ? h.slice(0, q) : h;
    let search = q >= 0 ? h.slice(q) : '';
    // ?_v= do nút "Tải lại" thêm vào (chỉ để lấy HTML mới), không phải tham số của trang.
    const params = new URLSearchParams(location.search);
    params.delete('_v');
    const qs = params.toString();
    if (!id && qs) { id = DEFAULT_PAGE; search = '?' + qs; }
    return { id: id || DEFAULT_PAGE, search: search };
  }

  function openFromUrl() {
    const r = parseUrl();
    if (!open(r.id, r.search)) open(DEFAULT_PAGE, '');
  }

  // Mở trang id với chuỗi truy vấn search ('?symbol=HPG'). Trả về true nếu là trang của ứng dụng.
  function open(id, search) {
    if (id === 'index') id = DEFAULT_PAGE;
    if (!allowed) return PAGES.some((p) => p.id === id);
    const page = allowed.find((p) => p.id === id);
    if (!page) return PAGES.some((p) => p.id === id); // trang quản trị với người không có quyền: bỏ qua
    search = search || '';

    let f = frames[id];
    if (!f) {
      const el = document.createElement('iframe');
      el.className = 'shell-frame';
      el.title = page.label;
      el.src = frameUrl(id, search);
      f = frames[id] = { el: el, search: search, obs: null };
      el.addEventListener('load', function () { watch(id); });
      $('shell-frames').appendChild(el);
    } else if (search) {
      // Dashboard đang mở: đổi mã ngay, không tải lại trang.
      const sym = new URLSearchParams(search).get('symbol');
      let dash = null;
      try { dash = f.el.contentWindow.VST && f.el.contentWindow.VST.dashboard; } catch (e) { /* bỏ qua */ }
      if (id === 'dashboard' && sym && dash) dash.selectSymbol(sym.trim().toUpperCase());
      else if (search !== f.search) f.el.src = frameUrl(id, search);
      f.search = search;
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

  function activate(id) {
    current = id;
    Object.keys(frames).forEach(function (k) { frames[k].el.classList.toggle('active', k === id); });
    $('shell-nav').querySelectorAll('a[data-id]').forEach(function (a) {
      if (a.dataset.id === id) {
        a.setAttribute('aria-current', 'page');
        if (a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else {
        a.removeAttribute('aria-current');
      }
    });
    renderMeta();
    // Đổi tab: kết thúc hiệu ứng đang chạy ở tab cũ, nhện chuyển sang các khung của tab mới.
    if (VST.spider) { VST.spider.finish(); VST.spider.refresh(); }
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
    if (current === id) renderMeta();
  }

  function renderMeta() {
    const doc = docOf(frames[current]);
    const dot = doc && doc.getElementById('status-dot');
    const text = doc && doc.getElementById('status-text');
    $('shell-status').hidden = !text;
    if (text) {
      $('shell-status-dot').className = dot ? dot.className : 'dot';
      $('shell-status-text').textContent = text.textContent;
    }
    document.title = (doc && doc.title) || DEFAULT_TITLE;
    const theme = doc && doc.querySelector('meta[name="theme-color"]');
    if (theme) document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.getAttribute('content'));
  }

  function docOf(f) {
    try { return f && f.el.contentDocument; } catch (e) { return null; }
  }
})();
