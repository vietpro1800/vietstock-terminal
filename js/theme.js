// Giao diện sáng / tối. Nạp trong <head> của mọi trang (trước khi vẽ) để không nháy màu.
// Lựa chọn lưu localStorage 'vst.theme': 'dark' (mặc định) | 'light' | 'system' (theo hệ điều hành).
// Đặt <html data-theme="dark|light">; CSS đổi biến màu theo html[data-theme="light"].
// Chỉ trang Đăng nhập / Đặt lại mật khẩu đặt <html data-theme-fixed> → luôn tối (thanh khung không có ở đó).
// Các trang có bảng màu riêng (Đồ thị kỹ thuật, Bảng giá, Bản đồ nhiệt, Khấn mã) có bản sáng riêng trong CSS và đổi theo nút chung.
// (Khóa cũ 'vst.chart.bg' của nút "Nền trắng" đã bỏ — xóa khi gặp.)
// Khung và các trang con dùng chung localStorage: đổi ở khung thì trang con nhận sự kiện 'storage' và đổi theo.
// VST.theme = { MODES, mode(), resolved(), set(mode), next(), onChange(fn), lock(on) } — fn(resolved) khi màu thực tế đổi
// (biểu đồ vẽ bằng canvas đọc lại biến màu).
// Màu nhấn: localStorage 'vst.accent' = id trong ACCENTS ('blue' mặc định = giữ màu của style.css). Chèn thẻ <style id="vst-accent">
// đè --accent, --accent-2, --accent-soft, --ring (bản tối + bản sáng riêng; --accent giữ hex 6 ký tự). VST.theme.accent(), setAccent(id).
(function () {
  const VST = window.VST = window.VST || {};
  const KEY = 'vst.theme';
  const MODES = ['dark', 'light', 'system'];
  const root = document.documentElement;
  const fixed = root.hasAttribute('data-theme-fixed');
  try { if (localStorage.removeItem) localStorage.removeItem('vst.chart.bg'); } catch (e) { /* bỏ qua */ }
  const fixedMode = fixed && root.getAttribute && root.getAttribute('data-theme-fixed') === 'light' ? 'light' : 'dark';
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const listeners = [];
  let current = null;
  let animTimer = 0;
  const ACCENT_KEY = 'vst.accent';
  // [tối: accent, accent-2] / [sáng: accent, accent-2] — tránh xanh lá / đỏ / vàng (màu giá).
  const ACCENTS = [
    { id: 'blue', label: 'Lam', dark: ['#4f8cff', '#8b6cff'], light: ['#2563eb', '#7c3aed'] },
    { id: 'indigo', label: 'Chàm', dark: ['#7c83ff', '#b26cff'], light: ['#4f46e5', '#9333ea'] },
    { id: 'cyan', label: 'Ngọc lam', dark: ['#22b8e6', '#4f8cff'], light: ['#0369a1', '#2563eb'] },
    { id: 'violet', label: 'Tím', dark: ['#a77bff', '#e26cff'], light: ['#7c3aed', '#c026d3'] },
    { id: 'pink', label: 'Hồng', dark: ['#f062b0', '#a77bff'], light: ['#be185d', '#7c3aed'] },
  ];
  // Mật độ hiển thị: localStorage 'vst.density' = 'comfy' (mặc định) | 'compact' → <html data-density>. CSS chỉ áp từ 900px.
  const DENSITY_KEY = 'vst.density';
  const DENSITIES = [{ id: 'comfy', label: 'Thoáng' }, { id: 'compact', label: 'Gọn' }];
  let locked = false; // khung: trang đang mở có bảng màu riêng → thanh khung theo màu trang đó ('dark' | 'light')

  function mode() {
    let m = null;
    try { m = localStorage.getItem(KEY); } catch (e) { /* bị chặn lưu trữ */ }
    return MODES.indexOf(m) >= 0 ? m : 'dark';
  }
  function resolved() {
    if (fixed) return fixedMode;
    if (locked) return locked;
    const m = mode();
    return m === 'system' ? (mq && mq.matches ? 'light' : 'dark') : m;
  }
  function apply() {
    const r = resolved();
    root.setAttribute('data-theme', r);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', r === 'light' ? '#f3f5f9' : '#000000');
    if (r !== current) {
      const changed = current !== null;
      current = r;
      // Đổi sáng / tối sau lần đầu: chuyển màu mượt trong 0,35 giây (CSS html.theme-anim).
      if (changed && root.classList && root.classList.add && root.classList.remove) {
        root.classList.add('theme-anim');
        clearTimeout(animTimer);
        animTimer = setTimeout(function () { root.classList.remove('theme-anim'); }, 380);
      }
      if (changed) listeners.slice().forEach((fn) => { try { fn(r); } catch (e) { /* bỏ qua */ } });
    }
  }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
  }
  function accentOf(id) { return ACCENTS.filter((x) => x.id === id)[0] || null; }
  function accent() {
    let a = null;
    try { a = localStorage.getItem(ACCENT_KEY); } catch (e) { /* bị chặn lưu trữ */ }
    return accentOf(a) ? a : 'blue';
  }
  // CSS của màu nhấn (chuỗi rỗng = mặc định). :root:root thắng html[data-theme="light"] của style.css.
  function accentCss(id) {
    const x = accentOf(id);
    if (!x || x.id === 'blue') return '';
    const block = (sel, c, soft, ring) => sel + ' { --accent: ' + c[0] + '; --accent-2: ' + c[1] +
      '; --accent-soft: ' + rgba(c[0], soft) + '; --ring: 0 0 0 3px ' + rgba(c[0], ring) + '; }';
    return block(':root:root', x.dark, 0.14, 0.28) + '\n' + block('html[data-theme="light"]:root:root', x.light, 0.10, 0.25);
  }
  let accentNow = null;
  function applyAccent() {
    const id = accent();
    if (id === accentNow) return;
    const first = accentNow === null;
    accentNow = id;
    const css = accentCss(id);
    let el = document.getElementById ? document.getElementById('vst-accent') : null;
    if (!css) { if (el && el.parentNode) el.parentNode.removeChild(el); }
    else {
      if (!el && document.createElement) {
        el = document.createElement('style');
        el.id = 'vst-accent';
        (document.head || root).appendChild(el);
      }
      if (el) el.textContent = css;
    }
    if (!first) listeners.slice().forEach((fn) => { try { fn(current); } catch (e) { /* bỏ qua */ } });
  }
  function setAccent(id) {
    if (!accentOf(id)) return;
    try { localStorage.setItem(ACCENT_KEY, id); } catch (e) { /* bỏ qua */ }
    applyAccent();
  }
  function density() {
    let d = null;
    try { d = localStorage.getItem(DENSITY_KEY); } catch (e) { /* bị chặn lưu trữ */ }
    return d === 'compact' ? 'compact' : 'comfy';
  }
  function applyDensity() {
    const d = density();
    if (d === 'compact') root.setAttribute('data-density', 'compact'); else if (root.removeAttribute) root.removeAttribute('data-density');
  }
  function setDensity(d) {
    if (!DENSITIES.some((x) => x.id === d)) return;
    try { localStorage.setItem(DENSITY_KEY, d); } catch (e) { /* bỏ qua */ }
    applyDensity();
    // Biểu đồ / bố cục đo lại kích thước khung sau khi đổi khoảng cách.
    try { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60); } catch (e) { /* bỏ qua */ }
  }
  function set(m) {
    if (MODES.indexOf(m) < 0) return;
    try { localStorage.setItem(KEY, m); } catch (e) { /* bỏ qua */ }
    apply();
  }
  function next() { return MODES[(MODES.indexOf(mode()) + 1) % MODES.length]; }

  apply();
  if (!fixed) { applyAccent(); applyDensity(); }
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) apply();
    if (!fixed && (e.key === ACCENT_KEY || e.key === null)) applyAccent();
    if (!fixed && (e.key === DENSITY_KEY || e.key === null)) {
      applyDensity();
      try { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60); } catch (err) { /* bỏ qua */ }
    }
  });
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
  }
  document.addEventListener('DOMContentLoaded', apply); // thẻ meta theme-color nằm sau script
  // In / Lưu PDF: tạm dùng giao diện sáng (giấy trắng, tiết kiệm mực), in xong trả lại. Trang đã tự đặt data-theme="light" thì giữ.
  let printPrev = null;
  if (window.addEventListener) {
    window.addEventListener('beforeprint', function () {
      if (!root.getAttribute || root.getAttribute('data-theme') === 'light' || (root.classList && root.classList.contains('pr-report-open'))) return;
      printPrev = root.getAttribute('data-theme');
      root.setAttribute('data-theme', 'light');
    });
    window.addEventListener('afterprint', function () { if (printPrev !== null) { printPrev = null; apply(); } });
  }

  VST.theme = {
    MODES: MODES,
    LABELS: { dark: 'Tối', light: 'Sáng', system: 'Theo hệ thống' },
    fixed: fixed,
    mode: mode,
    resolved: resolved,
    set: set,
    next: next,
    onChange: function (fn) { listeners.push(fn); },
    ACCENTS: ACCENTS,
    accent: accent,
    accentCss: accentCss,
    DENSITIES: DENSITIES,
    density: density,
    setDensity: setDensity,
    setAccent: function (id) { if (!fixed) setAccent(id); else if (accentOf(id)) { try { localStorage.setItem(ACCENT_KEY, id); } catch (e) { /* bỏ qua */ } } },
    // Khung gọi khi đổi tab: lock('dark' | 'light') theo data-theme-fixed của trang con (true = 'dark'), lock(false) bỏ khóa.
    lock: function (on) { locked = on === 'light' ? 'light' : on ? 'dark' : false; apply(); },
  };
})();
