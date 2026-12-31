// Đăng nhập & phân quyền qua Supabase Auth. Dùng chung cho mọi trang.
// Trang cần bảo vệ gọi VST.auth.guard() trước khi chạy bất cứ thứ gì khác.
window.VST = window.VST || {};

(function () {
  const cfg = VST.config.supabase;
  const RECHECK_MS = 5 * 60 * 1000;

  const client = window.supabase
    ? window.supabase.createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // implicit: link trong email mở được trên thiết bị khác với nơi đăng ký.
        flowType: 'implicit',
      },
    })
    : null;

  // Đường dẫn tuyệt đối tới một trang cùng thư mục (chạy đúng cả trên GitHub Pages lẫn localhost).
  function pageUrl(name) {
    return new URL(name, window.location.href).href.split('#')[0].split('?')[0];
  }

  // ---------- Khung ứng dụng (index.html, js/shell.js) ----------
  // Các trang chức năng (<html data-page="...">) chạy trong iframe của khung để thanh trên cùng giữ nguyên
  // khi chuyển trang. Mở thẳng một trang chức năng → chuyển về khung, mở đúng trang đó.
  const PAGE = document.documentElement.dataset.page || '';
  const shell = (function () {
    try {
      return window.top !== window && window.top.VST && window.top.VST.shell ? window.top.VST.shell : null;
    } catch (e) {
      return null; // khác nguồn gốc
    }
  })();
  const embedded = !!shell;
  const toShell = !!PAGE && !embedded;
  if (embedded) document.documentElement.classList.add('embedded');
  if (toShell) {
    window.location.replace(pageUrl('index.html') + '#' + PAGE + window.location.search);
  }

  // ---------- Trang chạy ngầm trong khung ----------
  // Khung giữ mọi trang đã mở trong iframe riêng và chỉ ẩn bằng class, nên trình duyệt vẫn coi trang ngầm là "đang hiện":
  // hẹn giờ làm mới, kết nối giá realtime SSI, quét lại tín hiệu… vẫn chạy và làm máy chậm, giật.
  // Ở đây trang ngầm báo document.hidden = true (như tab trình duyệt bị ẩn), khung phát 'visibilitychange' khi đổi tab
  // (shell.js activate) → mọi code đã có sẵn nhánh "tab bị ẩn" tự dừng, quay lại thì tự chạy tiếp.
  // Không dừng: trang Quant của cả 4 thị trường (tab Cảnh báo báo tín hiệu / giá khi web đang mở), và
  // Forex & Vàng / Crypto khi còn cảnh báo giá chưa báo.
  const KEEP_ALIVE = { quant: true, 'us-quant': true, 'fx-quant': true, 'cr-quant': true };
  const ALERT_PAGES = { crypto: 'vst.crypto.alerts.v1', forex: 'vst.forex.alerts.v1' };
  function pendingAlerts(raw) {
    try {
      const list = JSON.parse(raw || '[]');
      return Array.isArray(list) && list.some(function (a) { return a && !a.firedAt; });
    } catch (e) { return false; }
  }
  // Hàm thuần: trang `page` có được dừng khi chạy ngầm không. getItem = đọc localStorage (để kiểm thử).
  function pausable(page, getItem) {
    if (!page || KEEP_ALIVE[page]) return false;
    const key = ALERT_PAGES[page];
    if (key) {
      let raw = null;
      try { raw = getItem ? getItem(key) : null; } catch (e) { raw = null; }
      if (pendingAlerts(raw)) return false;
    }
    return true;
  }
  (function setupBackgroundPause() {
    if (!embedded) return;
    let fe = null;
    try { fe = window.frameElement; } catch (e) { fe = null; }
    if (!fe || !fe.classList) return;
    function realGetter(name) {
      for (let o = Object.getPrototypeOf(document); o; o = Object.getPrototypeOf(o)) {
        const d = Object.getOwnPropertyDescriptor(o, name);
        if (d && d.get) return d.get;
      }
      return null;
    }
    const hiddenGet = realGetter('hidden');
    const stateGet = realGetter('visibilityState');
    if (!hiddenGet || !stateGet) return;
    function background() {
      return !fe.classList.contains('active') && !fe.classList.contains('split-r') &&
        pausable(PAGE, function (k) { return window.localStorage.getItem(k); });
    }
    try {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: function () { return hiddenGet.call(document) || background(); },
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: function () { return background() ? 'hidden' : stateGet.call(document); },
      });
    } catch (e) { /* trình duyệt không cho đè: giữ hành vi cũ */ }
  })();

  // Chuyển trang ở cấp cửa sổ trên cùng (trong iframe thì đổi cả khung, ví dụ khi phải đăng nhập lại).
  function redirect(url) {
    (embedded ? window.top : window).location.replace(url);
  }

  // Mở một trang trong ứng dụng (url dạng 'dashboard.html?symbol=HPG'). Trong khung: chuyển tab của khung,
  // không tải lại cả web. Trả về true nếu khung đã xử lý.
  function route(url) {
    // Trong iframe: khung của cửa sổ trên cùng; ở chính khung (index.html): VST.shell của trang này.
    const sh = embedded ? shell : (window.VST && VST.shell && document.body && document.body.classList.contains('shell') ? VST.shell : null);
    if (!sh) return false;
    let u;
    try { u = new URL(url, window.location.href); } catch (e) { return false; }
    // Link tải file (blob:, data:) không phải trang: để trình duyệt tự xử lý.
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    // Chỉ các trang .html cùng thư mục với ứng dụng.
    if (new URL('.', u).href !== new URL('.', window.location.href).href) return false;
    const file = u.pathname.split('/').pop() || 'index.html';
    if (!/\.html$/.test(file)) return false;
    const name = file.replace(/\.html$/, '');
    return sh.open(name, u.search);
  }

  function navigate(url) {
    if (!route(url)) window.location.href = url;
  }

  // Trong khung: link nội bộ (nhấn chuột trái thường) đi qua khung thay vì tải trang trong iframe.
  if (embedded) {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self')) return;
      if (route(a.href)) e.preventDefault();
    });
  }

  // ---------- App Android (vỏ Capacitor trong android-app/) ----------
  // Link ra trang ngoài (bài báo gốc, trang nguồn…) mở trong khung nổi Custom Tabs ngay trong app (plugin @capacitor/browser)
  // thay vì nhảy sang Chrome. Trang trong app không nạp @capacitor/core → gọi qua cầu nối gốc Capacitor.nativePromise.
  // Ngoài app không làm gì; link trong email xác nhận / quên mật khẩu mở từ app thư nên không đi qua đây.
  function appBridge() {
    let C = null;
    try { C = (window.top && window.top.Capacitor) || window.Capacitor; } catch (e) { C = window.Capacitor; }
    return C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() && typeof C.nativePromise === 'function' ? C : null;
  }
  // Link http(s) sang nguồn khác với web (blob:, data:, mailto:, tel:… và trang của web giữ nguyên).
  function isExternal(url, base) {
    let u;
    try { u = new URL(url, base || window.location.href); } catch (e) { return false; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return u.origin !== new URL(base || window.location.href).origin;
  }
  // Mở trong khung nổi; trả về true nếu app đã nhận.
  function openExternal(url) {
    const C = appBridge();
    if (!C || !isExternal(url)) return false;
    const href = new URL(url, window.location.href).href;
    C.nativePromise('Browser', 'open', { url: href, toolbarColor: '#000000' }).catch(function () {
      window.location.href = href; // plugin lỗi → để app mở như cũ (trình duyệt ngoài)
    });
    return true;
  }
  if (appBridge()) {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.hasAttribute('download')) return;
      if (openExternal(a.href)) e.preventDefault();
    });
    const nativeOpen = window.open;
    window.open = function (url) {
      if (url && openExternal(String(url))) return null;
      return nativeOpen.apply(window, arguments);
    };
  }

  // Phím tắt ô tìm nhanh của khung (Ctrl/⌘+K, hoặc "/" khi không gõ trong ô nhập) — bấm trong trang con cũng mở được.
  if (embedded) {
    document.addEventListener('keydown', function (e) {
      if (shell.help && isHelpKey(e)) { e.preventDefault(); shell.help(); return; }
      const n = tabKey(e);
      if (n && shell.tab) { e.preventDefault(); shell.tab(n); return; }
      if (isSplitKey(e) && shell.split) { e.preventDefault(); shell.split(); return; }
      const mkk = marketKey(e);
      if (mkk && shell.market) { e.preventDefault(); shell.market(mkk); return; }
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW' && shell.watch) { e.preventDefault(); shell.watch(); return; }
      if (!shell.palette || !isPaletteKey(e)) return;
      e.preventDefault();
      shell.palette();
    });
  }
  function isPaletteKey(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) return true;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return false;
    const t = e.target;
    return !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
  }

  // Phím "?" (ngoài ô nhập) → bảng phím tắt của khung.
  function isHelpKey(e) {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return false;
    const t = e.target;
    return !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
  }

  // Alt + 1…9 (theo vị trí phím, không theo chữ: Option + số trên Mac ra ký tự lạ) → tab thứ n của thị trường đang chọn.
  // Trả 0 nếu không phải phím này.
  function tabKey(e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return 0;
    const m = /^Digit([1-9])$/.exec(e.code || '');
    return m ? Number(m[1]) : 0;
  }

  // Alt + Shift + 1…4 → thị trường thứ n (CK Việt Nam, Vàng Forex, Coin, CK Mỹ). Trả 0 nếu không phải.
  function marketKey(e) {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return 0;
    const m = /^Digit([1-4])$/.exec(e.code || '');
    return m ? Number(m[1]) : 0;
  }
  // Alt + \ → bật / tắt chia đôi màn hình (ghim trang đang mở bên phải).
  function isSplitKey(e) { return !!(e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'Backslash'); }

  async function getProfile(userId) {
    const res = await client.from('profiles').select('id, email, role, status, created_at, pages').eq('id', userId).maybeSingle();
    if (res.error) throw res.error;
    return res.data;
  }

  // Trả về { user, profile } nếu hợp lệ; nếu không thì chuyển trang và không bao giờ resolve.
  // opts.admin = true: bắt buộc quyền admin.
  async function guard(opts) {
    opts = opts || {};
    if (toShell) return never(); // đang chuyển về khung
    if (!client) {
      showGateError('Không tải được thư viện đăng nhập. Kiểm tra kết nối Internet rồi tải lại trang.');
      return never();
    }
    let ctx;
    try {
      // Trang con: khung vừa kiểm hồ sơ xong thì dùng luôn (trang hiện ngay, không chờ máy chủ lần nữa); trang quản trị luôn kiểm lại.
      const v = opts.admin ? null : fromShell(RECHECK_MS);
      ctx = v ? accept(v.user, v.profile, opts) : await check(opts);
    } catch (err) {
      showGateError(errorMessage(err));
      return never();
    }
    if (!ctx) return never();
    document.documentElement.classList.remove('auth-checking');

    client.auth.onAuthStateChange(function (event) {
      if (event === 'SIGNED_OUT') redirect(pageUrl('login.html'));
    });
    // Kiểm tra lại định kỳ: tài khoản bị khóa/bỏ quyền trong lúc đang mở trang sẽ bị đẩy ra.
    const recheck = function () {
      const v = opts.admin ? null : fromShell(60000);
      if (v) { accept(v.user, v.profile, opts); return; }
      if (verified && Date.now() - verified.at < 60000) return; // đổi tab liên tục: không hỏi máy chủ mỗi lần
      check(opts).catch(function () { /* lỗi mạng tạm thời: bỏ qua */ });
    };
    setInterval(function () { if (!document.hidden) recheck(); }, RECHECK_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) recheck(); });
    return ctx;
  }

  // Lần kiểm hồ sơ gần nhất của trang này { at, user, profile }; trang con đọc bản của khung qua VST.auth.verified().
  let verified = null;
  function fromShell(maxAge) {
    if (!embedded) return null;
    try {
      const v = window.top.VST.auth.verified();
      return v && Date.now() - v.at < maxAge ? v : null;
    } catch (e) { return null; }
  }

  async function check(opts) {
    const s = await client.auth.getSession();
    const session = s.data && s.data.session;
    if (!session) { redirect(pageUrl('login.html')); return null; }
    const profile = await getProfile(session.user.id);
    verified = { at: Date.now(), user: session.user, profile: profile };
    return accept(session.user, profile, opts);
  }

  // Hồ sơ hợp lệ với trang này → { user, profile }; không thì chuyển trang, trả null.
  function accept(user, profile, opts) {
    if (!profile || profile.status !== 'active') {
      // Trang đăng nhập sẽ hiện thông báo "chờ duyệt" / "đã khóa".
      redirect(pageUrl('login.html'));
      return null;
    }
    if (opts.admin && profile.role !== 'admin') {
      redirect(pageUrl('index.html'));
      return null;
    }
    // Mục chưa được cấp (admin bỏ quyền trong lúc đang mở): về khung, khung chỉ mở các mục được cấp.
    if (PAGE && PAGE !== 'admin' && !canOpen(profile, PAGE)) {
      redirect(pageUrl('index.html'));
      return null;
    }
    return { user: user, profile: profile };
  }

  function never() { return new Promise(function () {}); }

  async function signOut() {
    try { await client.auth.signOut({ scope: 'local' }); } catch (e) { /* vẫn chuyển trang */ }
    // Xóa số liệu FiinPro giữ trên máy (Xếp hạng cơ bản của admin); quá 1 giây thì thôi chờ.
    try {
      if (VST.PowerrankStore) await Promise.race([VST.PowerrankStore.forget(), new Promise((r) => setTimeout(r, 1000))]);
    } catch (e) { /* vẫn chuyển trang */ }
    redirect(pageUrl('login.html'));
  }

  // Các trang chức năng, theo thứ tự trên thanh điều hướng. admin: chỉ hiện với quản trị viên.
  // desc: mô tả ngắn cho ô tìm nhanh (Ctrl+K) và ô lối tắt trên trang Tổng quan.
  // markets: thị trường có tab này (MARKETS, mặc định ['vn']); tab: nhãn ngắn trên hàng tab (mặc định = label).
  // perm: mở được khi tài khoản được cấp mục này (trang con của Forex & Vàng / Crypto / Thị Trường Mỹ dùng chung quyền của trang tổng quan,
  // không hiện cột riêng ở bảng cấp quyền; Phòng phân tích VN đi cùng quyền Quant). also: cần thêm mục quyền này nữa. Danh mục giả lập Mỹ cần cả 'paper' (lưu chung bảng
  // paper_portfolios, RLS has_page('paper')) lẫn 'us' (để tab Thị Trường Mỹ không hiện với tài khoản chưa được cấp).
  const PAGES = [
    { id: 'overview', label: 'Tổng quan', desc: 'Chỉ số, top tăng giảm, tín hiệu mới' },
    { id: 'dashboard', label: 'Đồ thị kỹ thuật', desc: 'Biểu đồ nến, chỉ báo, sổ lệnh', markets: ['vn', 'fx', 'cr', 'us'] },
    { id: 'priceboard', label: 'Bảng giá', desc: 'Giá realtime, VN30, ngành' },
    { id: 'heatmap', label: 'Bản đồ dòng tiền', tab: 'Dòng tiền', desc: 'Dòng tiền theo ngành trong phiên, khối ngoại theo ngành, phát lại phiên, bản đồ nhiệt từng mã' },
    { id: 'powerrank', label: 'Xếp hạng cơ bản', desc: 'Chấm điểm cơ bản, định giá, báo cáo' },
    { id: 'rrg', label: 'RRG', desc: 'Sức mạnh tương đối các ngành' },
    { id: 'quant', label: 'Quant', desc: 'Backtest, xếp hạng 60 chiến lược, cảnh báo mua bán và cảnh báo giá, mã báo mua hôm nay, mua gì ngày mai (tích lũy chờ nổ, pullback), lọc mã, xoay vòng nhân tố' },
    { id: 'patterns', label: 'Quét mẫu hình', tab: 'Mẫu hình', desc: 'Quét cả sàn: cờ, cốc tay cầm, VCP, hai đáy, phân kỳ, mẫu nến, nổ khối lượng; xác suất quá khứ từng mẫu', perm: 'quant' },
    { id: 'lab', label: 'Phòng phân tích', desc: 'Mùa vụ theo tháng, quanh Tết; đáy lớn VN-Index, nhóm ngành nào tạo đáy trước; tương quan nhiều mã, ngành, beta; tối ưu danh mục; định giá DCF, P/E, Graham; khối lượng vào lệnh, cắt lỗ; tích sản, lãi kép; sau cú sốc giá đi đâu, giai đoạn giống nhất; hồ sơ rủi ro, vùng giá sắp tới; cặp mã đi cùng nhau; đua tài sản; giờ nào trong phiên hay tăng; vì sao tăng giảm; đêm qua thế giới; phân bổ tài sản, cân bằng lại; kênh giá dài hạn', perm: 'quant' },
    { id: 'warrants', label: 'Chứng quyền & Phái sinh', tab: 'CW & Phái sinh', desc: 'Bảng chứng quyền: hòa vốn, đòn bẩy, định giá Black-Scholes, tính kịch bản; hợp đồng tương lai VN30: basis, đáo hạn, ký quỹ', perm: 'quant' },
    { id: 'paper', label: 'Danh mục giả lập', desc: 'Giao dịch giả lập theo chiến lược, giải đấu; Nhật ký lệnh: ghi lệnh thật đã đặt, thống kê tỷ lệ thắng, kỳ vọng, bội số R, lỗi hay gặp, nhập xuất CSV (sổ chỉ lưu trên máy này)' },
    { id: 'practice', label: 'Luyện đọc đồ thị', tab: 'Luyện tập', desc: 'Tập vào lệnh trên giá quá khứ giấu tên mã, bài đoán mẫu hình, từ điển thuật ngữ, thành tích', perm: 'quant' },
    { id: 'reader', label: 'Đọc báo', desc: 'Tin tài chính trong và ngoài nước', markets: ['vn', 'fx', 'cr'] },
    { id: 'macro', label: 'Vĩ mô', desc: 'Lịch kinh tế, tin và số liệu vĩ mô thế giới', markets: ['vn', 'fx'] },
    { id: 'forex', label: 'Forex & Vàng', tab: 'Tổng quan', desc: 'Tỷ giá, sức mạnh tiền tệ, vàng, lãi suất, lịch kinh tế', markets: ['fx'] },
    { id: 'fx-quant', label: 'Quant Forex & Vàng', tab: 'Quant', desc: 'Backtest cả rổ hoặc một cặp (đòn bẩy, bán khống), xếp hạng chiến lược, cảnh báo mua bán và cảnh báo giá, lọc cặp tiền và vàng, xoay vòng nhân tố', markets: ['fx'], perm: 'forex' },
    { id: 'fx-patterns', label: 'Quét mẫu hình Forex & Vàng', tab: 'Mẫu hình', desc: 'Quét mẫu hình giá, giao cắt MA, phân kỳ trên cặp tiền và vàng', markets: ['fx'], perm: 'forex' },
    { id: 'fx-lab', label: 'Phòng phân tích Forex & Vàng', tab: 'Phòng phân tích', desc: 'Mùa vụ, tương quan, tối ưu danh mục, khối lượng vào lệnh, tích sản vàng', markets: ['fx'], perm: 'forex' },
    { id: 'crypto', label: 'Crypto', tab: 'Tổng quan', desc: 'Tiền mã hóa: giá realtime, sợ hãi tham lam, bản đồ nhiệt, funding', markets: ['cr'] },
    { id: 'cr-quant', label: 'Quant Crypto', tab: 'Quant', desc: 'Backtest cả rổ hoặc một coin (đòn bẩy, bán khống), xếp hạng chiến lược, cảnh báo mua bán và cảnh báo giá, lọc coin, xoay vòng nhân tố', markets: ['cr'], perm: 'crypto' },
    { id: 'cr-patterns', label: 'Quét mẫu hình Crypto', tab: 'Mẫu hình', desc: 'Quét mẫu hình giá, nến, phân kỳ, khối lượng trên top coin; xác suất quá khứ', markets: ['cr'], perm: 'crypto' },
    { id: 'cr-lab', label: 'Phòng phân tích Crypto', tab: 'Phòng phân tích', desc: 'Mùa vụ, tương quan, tối ưu danh mục, khối lượng vào lệnh, giá cháy, tích sản coin', markets: ['cr'], perm: 'crypto' },
    { id: 'us', label: 'Thị Trường Mỹ', tab: 'Tổng quan', desc: 'Chỉ số Mỹ, độ rộng S&P 500, ngành, top tăng giảm, tổng quan từng mã', markets: ['us'] },
    { id: 'us-heatmap', label: 'Bản đồ nhiệt Mỹ', tab: 'Bản đồ nhiệt', desc: 'S&P 500, Nasdaq 100 theo ngành, diện tích theo vốn hóa', markets: ['us'], perm: 'us' },
    { id: 'us-rrg', label: 'RRG Mỹ', tab: 'RRG', desc: 'Sức mạnh tương đối 11 ngành và cổ phiếu Mỹ so với S&P 500', markets: ['us'], perm: 'us' },
    { id: 'us-quant', label: 'Quant Thị Trường Mỹ', tab: 'Quant', desc: 'Backtest, xếp hạng chiến lược, cảnh báo mua bán và cảnh báo giá, lọc cổ phiếu Mỹ, xoay vòng nhân tố', markets: ['us'], perm: 'us' },
    { id: 'us-patterns', label: 'Quét mẫu hình Mỹ', tab: 'Mẫu hình', desc: 'Quét mẫu hình giá, nến, phân kỳ, khối lượng trên Nasdaq 100, S&P 500; xác suất quá khứ', markets: ['us'], perm: 'us' },
    { id: 'us-lab', label: 'Phòng phân tích Thị Trường Mỹ', tab: 'Phòng phân tích', desc: 'Mùa vụ, tương quan, beta, tối ưu danh mục, định giá, vị thế, tích sản cổ phiếu, ETF Mỹ', markets: ['us'], perm: 'us' },
    { id: 'us-paper', label: 'Danh mục giả lập Mỹ', tab: 'Danh mục giả lập', desc: 'Giao dịch giả lập cổ phiếu, ETF Mỹ theo chiến lược', markets: ['us'], perm: 'paper', also: 'us' },
    { id: 'temple', label: 'Khấn mã', desc: 'Thắp nhang, gõ mõ, xin xăm, gieo quẻ; dịch vụ tử vi: lá số, luận giải, tử vi trọn đời, tử vi năm, sao hạn, 12 con giáp, lịch vạn niên, xem tuổi, tứ trụ, Kinh Dịch, thần số học, cung hoàng đạo' },
    // optIn: không nằm trong danh sách cấp sẵn của schema.sql, chỉ admin thấy cho tới khi tích cấp ở Quản trị.
    { id: 'games', label: 'Trò chơi', desc: 'Tiến lên, Phỏm, Cờ tỷ phú chứng khoán: chơi với máy hoặc với tài khoản khác trên web; chỉ tính điểm cho vui', optIn: true },
    { id: 'admin', label: 'Quản trị', desc: 'Duyệt, khóa và cấp quyền tài khoản', admin: true },
  ];

  // Các thị trường trên thanh trên cùng của khung. home: trang mở khi bấm lần đầu; dock: 4 ô thanh dưới điện thoại;
  // chart: mã mở ở Đồ thị kỹ thuật khi vào từ thị trường này mà mã đang xem thuộc thị trường khác;
  // order (tùy chọn): thứ tự tab của thị trường (mặc định theo thứ tự PAGES).
  // Biểu tượng trước tên thị trường (nút chọn thị trường, trang đăng nhập): SVG 16×16 vẽ sẵn, không dùng emoji (Windows không hiện cờ),
  // aria-hidden vì tên đứng ngay sau. Cờ Việt Nam, thỏi vàng, đồng ₿, cờ Mỹ.
  // Logo tròn của 4 thị trường (như logo mã trên TradingView): hình phủ kín cả hình tròn, không viền, không khoảng trống.
  const MARKET_ICONS = {
    vn: '<svg class="mkt-ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="16" fill="#da251d"/><path d="M16 6.2l2.3 7.1h7.5l-6.1 4.4 2.3 7.1-6-4.4-6 4.4 2.3-7.1-6.1-4.4h7.5z" fill="#ffcd00"/></svg>',
    fx: '<svg class="mkt-ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><defs><linearGradient id="mkt-au-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7c948"/><stop offset="1" stop-color="#c98a12"/></linearGradient></defs><circle cx="16" cy="16" r="16" fill="url(#mkt-au-g)"/><path d="M10.6 10h10.8l3.4 11H7.2z" fill="#ffe29a" stroke="#9a6b0f" stroke-width="1.2" stroke-linejoin="round"/><path d="M11.8 12.6h8.4" stroke="#fff4cf" stroke-width="1.4" stroke-linecap="round"/></svg>',
    cr: '<svg class="mkt-ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="16" fill="#f7931a"/><path d="M12.6 8.6v14.8M15.8 7.2v2M15.8 22.8v2M12.6 9.2h5.2c2 0 3.4 1.2 3.4 3s-1.4 3-3.4 3h-5.2 5.8c2.2 0 3.8 1.4 3.8 3.4s-1.6 3.4-3.8 3.4h-5.8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    us: '<svg class="mkt-ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><defs><clipPath id="mkt-us-c"><circle cx="16" cy="16" r="16"/></clipPath></defs><g clip-path="url(#mkt-us-c)"><rect width="32" height="32" fill="#fff"/><path d="M0 1.2h32M0 6.1h32M0 11h32M0 15.9h32M0 20.8h32M0 25.7h32M0 30.6h32" stroke="#b22234" stroke-width="2.45"/><rect width="16" height="17.2" fill="#3c3b6e"/><path d="M3.2 3.4h.01M8 3.4h.01M12.8 3.4h.01M5.6 7h.01M10.4 7h.01M3.2 10.6h.01M8 10.6h.01M12.8 10.6h.01M5.6 14.2h.01M10.4 14.2h.01" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g></svg>',
  };
  // label: tên trên nút chọn thị trường và mọi chỗ của khung nhắc tới thị trường; short: tên trên nút ở điện thoại hẹp (< 420px).
  const MARKETS = [
    { id: 'vn', label: 'CK Việt Nam', short: 'CK VN', home: 'overview', dock: ['overview', 'priceboard', 'dashboard', 'reader'], chart: 'VNINDEX' },
    { id: 'fx', label: 'Vàng, Forex', short: 'Vàng', home: 'forex', dock: ['forex', 'dashboard', 'fx-quant', 'reader'], chart: 'XAUUSD',
      order: ['forex', 'dashboard', 'fx-quant', 'fx-patterns', 'fx-lab', 'reader', 'macro'] },
    { id: 'cr', label: 'Coin', short: 'Coin', home: 'crypto', dock: ['crypto', 'dashboard', 'cr-quant', 'reader'], chart: 'BTCUSD',
      order: ['crypto', 'dashboard', 'cr-quant', 'cr-patterns', 'cr-lab', 'reader'] },
    { id: 'us', label: 'CK Mỹ', short: 'CK Mỹ', home: 'us', dock: ['us', 'dashboard', 'us-heatmap', 'us-quant'], chart: 'SPX',
      order: ['us', 'dashboard', 'us-heatmap', 'us-rrg', 'us-quant', 'us-patterns', 'us-lab', 'us-paper'] },
  ];

  // Trang đã gộp vào trang khác: id cũ → { id trang mới, tab, sub }. sub (tùy chọn): trang cũ có tab con riêng thì ?tab= cũ chuyển sang tham số này. Link, lối tắt, trang mở lần cuối còn lưu id cũ đều mở trang mới
  // (js/shell.js); file HTML cũ chỉ còn chuyển hướng. Backtest và Cảnh báo (VN, Mỹ) gộp vào Quant từ 18/12/2026,
  // Hôm nay (VN), Lọc mã (VN, Mỹ) và Backtest, Cảnh báo, Lọc của Forex & Vàng / Crypto cũng gộp vào Quant cùng ngày.
  const PAGE_ALIAS = {
    backtest: { id: 'quant', tab: 'rank' },
    signals: { id: 'quant', tab: 'signals' },
    daily: { id: 'quant', tab: 'daily' },
    scan: { id: 'quant', tab: 'scan' },
    'us-backtest': { id: 'us-quant', tab: 'rank' },
    'us-signals': { id: 'us-quant', tab: 'signals' },
    'us-scan': { id: 'us-quant', tab: 'scan' },
    'fx-backtest': { id: 'fx-quant', tab: 'backtest' },
    'fx-signals': { id: 'fx-quant', tab: 'signals' },
    'fx-scan': { id: 'fx-quant', tab: 'scan' },
    'cr-backtest': { id: 'cr-quant', tab: 'backtest' },
    'cr-signals': { id: 'cr-quant', tab: 'signals' },
    'cr-scan': { id: 'cr-quant', tab: 'scan' },
    tuvi: { id: 'temple', tab: 'tuvi' }, // trang Tử vi riêng (24/12/2026) đã gộp vào Khấn mã, chế độ Tử vi
    journal: { id: 'paper', tab: 'journal', sub: 'sec' }, // Nhật ký lệnh gộp vào Danh mục giả lập từ 25/12/2026; ?tab=stats cũ → ?sec=stats
  };
  // Mục quyền cũ vẫn mở được trang mới: tài khoản được cấp Backtest, Cảnh báo, Hôm nay hoặc Lọc mã (trước khi gộp) mở được Quant.
  const LEGACY_PERMS = { quant: ['backtest', 'signals', 'daily', 'scan'] };
  function marketsOf(page) { return (page && page.markets) || ['vn']; }

  // Tài khoản được mở trang id không. Admin mở mọi trang; người dùng thường: id (hoặc mục quyền `perm` của trang)
  // nằm trong profile.pages (admin cấp ở trang Quản trị; quyền thật do RLS / edge function kiểm, đây chỉ để hiển thị).
  function canOpen(profile, id) {
    if (!profile) return false;
    if (profile.role === 'admin') return true;
    const page = PAGES.find((p) => p.id === id);
    if (page && page.admin) return false;
    const pid = (page && page.perm) || id;
    const has = (x) => Array.isArray(profile.pages) && profile.pages.indexOf(x) >= 0;
    const hasPerm = has(pid) || (LEGACY_PERMS[pid] || []).some(has);
    return hasPerm && (!page || !page.also || has(page.also));
  }

  // ---------- Bảng cấp quyền (trang Quản trị) ----------
  // Mỗi cột = một mục quyền (trang gốc, không phải trang con, không phải Quản trị). extras = các trang mở kèm mục đó
  // (trang con có perm = id; trang cần thêm mục khác ghi rõ), legacy = mục quyền cũ đã gộp vào mục này.
  function permColumns() {
    const label = (id) => { const p = PAGES.find((x) => x.id === id); return p ? p.label : id; };
    return PAGES.filter((p) => !p.admin && !p.perm).map((p) => ({
      id: p.id,
      label: p.label,
      desc: p.desc || '',
      extras: PAGES.filter((q) => q.perm === p.id)
        .map((q) => q.label + (q.also ? ' (cần thêm ' + label(q.also) + ')' : '')),
      legacy: LEGACY_PERMS[p.id] || [],
    }));
  }

  // Danh sách mục quyền pages có mở được cột id không (kể cả qua mục cũ đã gộp, như canOpen).
  function hasPerm(pages, id) {
    const list = Array.isArray(pages) ? pages : [];
    return list.indexOf(id) >= 0 || (LEGACY_PERMS[id] || []).some((x) => list.indexOf(x) >= 0);
  }

  // Danh sách mục sau khi tích / bỏ tích cột id ('*' = mọi cột). Theo thứ tự cột, giữ các mục lạ đang có.
  // Mục cũ đã gộp vào cột vừa đổi bị bỏ: nếu không, bỏ tích Quant vẫn còn "backtest"/"signals"… và tài khoản vẫn mở được Quant.
  function nextPerms(current, id, on) {
    const cols = permColumns();
    const known = cols.map((c) => c.id);
    const cur = Array.isArray(current) ? current : [];
    const set = new Set(cur);
    const touched = id === '*' ? cols : cols.filter((c) => c.id === id);
    touched.forEach((c) => {
      if (on) set.add(c.id); else set.delete(c.id);
      c.legacy.forEach((x) => set.delete(x));
    });
    return known.filter((k) => set.has(k)).concat(cur.filter((k) => known.indexOf(k) < 0 && set.has(k)));
  }

  // Mục chưa cấp cho tài khoản thường nào (đang hoạt động) và cũng không có trong mặc định cho tài khoản mới
  // = thường là mục mới thêm vào web sau khi các tài khoản được cấp quyền. Trả các cột đó (không tự cấp cho ai).
  function ungranted(rows, defaults) {
    const users = (rows || []).filter((r) => r && r.role !== 'admin' && r.status === 'active');
    return permColumns().filter((c) => !hasPerm(defaults, c.id) && !users.some((r) => hasPerm(r.pages, c.id)));
  }

  // Các trang trong PAGES tài khoản được mở, theo thứ tự thanh điều hướng.
  function allowedPages(profile) {
    return PAGES.filter((p) => canOpen(profile, p.id));
  }

  // Thanh người dùng trên topbar khi trang chạy riêng (trong khung thì topbar của trang bị ẩn).
  // current: id trong PAGES.
  function mountUserBar(el, profile, current) {
    if (embedded) return;
    const links = allowedPages(profile).filter((p) => p.id !== current)
      .map((p) => '<a class="ub-link" href="' + p.id + '.html">' + p.label + '</a>');
    el.innerHTML =
      '<span class="ub-email" title="' + escapeHtml(profile.email) + '">' + escapeHtml(profile.email) + '</span>' +
      links.join('') +
      '<button type="button" class="ub-btn" data-action="signout">Đăng xuất</button>';
    el.querySelector('[data-action="signout"]').addEventListener('click', signOut);
  }

  // Thêm nút hiện/ẩn mật khẩu cho mọi ô mật khẩu trong .field (cần icon #i-eye, #i-eye-off trên trang).
  function enhancePasswordFields(root) {
    (root || document).querySelectorAll('.field input[type="password"]').forEach(function (input) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'field-toggle';
      const render = function () {
        const shown = input.type === 'text';
        btn.setAttribute('aria-pressed', shown);
        btn.setAttribute('aria-label', shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        btn.innerHTML = '<svg aria-hidden="true"><use href="#' + (shown ? 'i-eye-off' : 'i-eye') + '"/></svg>';
      };
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        input.type = input.type === 'password' ? 'text' : 'password';
        render();
        input.focus();
      });
      render();
      input.after(btn);
    });
  }

  function showGateError(msg) {
    document.documentElement.classList.remove('auth-checking');
    document.body.innerHTML =
      '<main class="auth-page"><div class="auth-card">' +
      '<h1 class="brand brand-lg">ThảoChi<span>Stock</span></h1>' +
      '<p class="auth-msg error">' + escapeHtml(msg) + '</p>' +
      '<button type="button" class="btn btn-primary btn-block" onclick="location.reload()">Thử lại</button>' +
      '<a class="auth-link" href="login.html">Về trang đăng nhập</a>' +
      '</div></main>';
  }

  // Đổi lỗi của Supabase sang câu tiếng Việt dễ hiểu.
  const MESSAGES = {
    invalid_credentials: 'Email hoặc mật khẩu không đúng.',
    email_not_confirmed: 'Email chưa được xác nhận. Hãy mở link trong email xác nhận (kiểm tra cả thư mục Spam/Quảng cáo).',
    user_already_exists: 'Email này đã được đăng ký. Hãy đăng nhập hoặc dùng "Quên mật khẩu".',
    email_exists: 'Email này đã được đăng ký. Hãy đăng nhập hoặc dùng "Quên mật khẩu".',
    weak_password: 'Mật khẩu quá yếu. Dùng ít nhất 8 ký tự, nên có cả chữ và số.',
    same_password: 'Mật khẩu mới phải khác mật khẩu cũ.',
    over_email_send_rate_limit: 'Đã gửi quá nhiều email trong thời gian ngắn. Vui lòng đợi ít phút rồi thử lại.',
    over_request_rate_limit: 'Thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.',
    email_address_invalid: 'Địa chỉ email không hợp lệ.',
    email_address_not_authorized: 'Máy chủ chưa được cấu hình để gửi email tới địa chỉ này. Vui lòng liên hệ quản trị viên.',
    signup_disabled: 'Hiện đang tạm ngừng nhận đăng ký mới.',
    otp_expired: 'Link đã hết hạn hoặc đã được dùng. Vui lòng yêu cầu gửi lại.',
    session_not_found: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    refresh_token_not_found: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    user_banned: 'Tài khoản đã bị chặn.',
    PGRST116: 'Không tìm thấy dữ liệu hoặc bạn không có quyền thực hiện thao tác này.',
    '42501': 'Bạn không có quyền thực hiện thao tác này.',
  };

  function errorMessage(err) {
    if (!err) return '';
    if (typeof err === 'string') return err;
    if (MESSAGES[err.code]) return MESSAGES[err.code];
    const msg = String(err.message || '').toLowerCase();
    if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed')) {
      return 'Không kết nối được máy chủ đăng nhập. Kiểm tra mạng rồi thử lại.';
    }
    if (msg.includes('invalid login')) return MESSAGES.invalid_credentials;
    if (msg.includes('rate limit')) return MESSAGES.over_request_rate_limit;
    if (msg.includes('tự đổi quyền')) return 'Không thể tự đổi quyền hoặc trạng thái của chính mình.';
    if (msg.includes('gửi quá nhanh')) return 'Bạn gửi quá nhanh, vui lòng đợi một lát.';
    return 'Có lỗi xảy ra, vui lòng thử lại.' + (err.message ? ' (Chi tiết: ' + err.message + ')' : '');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  VST.escapeHtml = escapeHtml;
  // Khối còn hiện "Đang tải…" (hoặc khung nhấp nháy, hoặc trống) mà nguồn lỗi → đổi thành dòng báo lỗi; khối đã có số liệu giữ nguyên.
  function boxesFailed(ids, message) {
    ids.forEach(function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      const text = el.textContent.trim();
      if (text && !/^Đang (tải|chờ|tính|kết nối)/.test(text)) return;
      const tag = el.tagName;
      const cell = tag === 'TBODY' ? document.createElement('td') : tag === 'UL' || tag === 'OL' ? document.createElement('li') : document.createElement('p');
      cell.className = 'state-msg is-error';
      cell.style.gridColumn = '1 / -1'; // danh sách dạng lưới: dòng báo lỗi chiếm hết hàng
      cell.textContent = message || 'Chưa tải được số liệu, sẽ thử lại sau.';
      el.textContent = '';
      if (tag === 'TBODY') {
        cell.colSpan = 20;
        const tr = document.createElement('tr');
        tr.appendChild(cell);
        el.appendChild(tr);
      } else el.appendChild(cell);
    });
  }
  VST.ui = { boxesFailed: boxesFailed };

  VST.auth = {
    client: client,
    pageUrl: pageUrl,
    getProfile: getProfile,
    guard: guard,
    verified: function () { return verified; },
    signOut: signOut,
    mountUserBar: mountUserBar,
    enhancePasswordFields: enhancePasswordFields,
    errorMessage: errorMessage,
    PAGES: PAGES,
    PAGE_ALIAS: PAGE_ALIAS,
    MARKETS: MARKETS,
    MARKET_ICONS: MARKET_ICONS,
    marketsOf: marketsOf,
    canOpen: canOpen,
    allowedPages: allowedPages,
    permColumns: permColumns,
    hasPerm: hasPerm,
    nextPerms: nextPerms,
    ungranted: ungranted,
    isPaletteKey: isPaletteKey,
    isHelpKey: isHelpKey,
    tabKey: tabKey,
    isSplitKey: isSplitKey,
    marketKey: marketKey,
    pausable: pausable,
  };
  // Màn cảm ứng (không rê chuột được): chạm vào chữ / ô / chấm có title (không phải nút, link, ô nhập) → hiện lời giải thích
  // trong bong bóng nhỏ ~3 giây, thay cho chú thích chỉ xem được bằng rê chuột. Hàm thuần touchTipTarget để kiểm thử.
  const TIP_SKIP = 'a, button, input, select, textarea, label, summary, option, [role="button"], [contenteditable="true"]';
  function touchTipTarget(el) {
    const t = el && el.closest ? el.closest('[title]') : null;
    if (!t || !String(t.getAttribute('title') || '').trim()) return null;
    if (el.closest(TIP_SKIP)) return null;
    return t;
  }
  function setupTouchTips() {
    if (typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: none)').matches) return;
    let tip = null, timer = 0;
    const hide = function () { clearTimeout(timer); if (tip) tip.hidden = true; };
    document.addEventListener('click', function (e) {
      const t = touchTipTarget(e.target);
      if (!t) { hide(); return; }
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'touch-tip';
        tip.setAttribute('role', 'status');
        document.body.appendChild(tip);
      }
      tip.textContent = t.getAttribute('title');
      tip.hidden = false;
      const r = t.getBoundingClientRect(), vw = document.documentElement.clientWidth;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let top = r.top - h - 8;
      if (top < 4) top = r.bottom + 8;
      tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, vw - w - 6)) + 'px';
      tip.style.top = Math.max(4, top) + 'px';
      clearTimeout(timer);
      timer = setTimeout(hide, 3200);
    });
    window.addEventListener('scroll', hide, { passive: true, capture: true });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupTouchTips); else setupTouchTips();
  }
  VST.touchTipTarget = touchTipTarget;

  // App Android: VST.app.openExternal(url) mở link ngoài trong khung nổi (false = không ở trong app).
  VST.app = { inApp: function () { return !!appBridge(); }, isExternal: isExternal, openExternal: openExternal };
  // Điều hướng trong ứng dụng: VST.nav.open('dashboard.html?symbol=HPG'). VST.nav.palette() mở ô tìm nhanh của khung
  // (trả về false nếu trang không chạy trong khung).
  VST.nav = {
    embedded: embedded,
    open: navigate,
    palette: function () {
      if (!shell || !shell.palette) return false;
      shell.palette();
      return true;
    },
  };
})();
