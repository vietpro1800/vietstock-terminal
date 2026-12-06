// Giao diện sáng / tối. Nạp trong <head> của mọi trang (trước khi vẽ) để không nháy màu.
// Lựa chọn lưu localStorage 'vst.theme': 'dark' (mặc định) | 'light' | 'system' (theo hệ điều hành).
// Đặt <html data-theme="dark|light">; CSS đổi biến màu theo html[data-theme="light"].
// Trang có bảng màu riêng (Đồ thị kỹ thuật, Bảng giá, Bản đồ nhiệt, Khấn mã, Đăng nhập) đặt
// <html data-theme-fixed> → luôn tối; riêng Đồ thị kỹ thuật (html.fa-theme) bật "Nền trắng" (localStorage 'vst.chart.bg' = 'light')
// thì cả trang sáng kiểu TradingView: theme.js đổi thành data-theme-fixed="light", thanh khung cũng sáng theo.
// Khung và các trang con dùng chung localStorage: đổi ở khung thì trang con nhận sự kiện 'storage' và đổi theo.
// VST.theme = { MODES, mode(), resolved(), set(mode), next(), onChange(fn), lock(on) } — fn(resolved) khi màu thực tế đổi
// (biểu đồ vẽ bằng canvas đọc lại biến màu).
(function () {
  const VST = window.VST = window.VST || {};
  const KEY = 'vst.theme';
  const MODES = ['dark', 'light', 'system'];
  const root = document.documentElement;
  const fixed = root.hasAttribute('data-theme-fixed');
  // Nền biểu đồ trang Đồ thị kỹ thuật: 'light' = nền trắng kiểu TradingView (html.chart-light), mặc định tối.
  let chartLight = false;
  try { chartLight = localStorage.getItem('vst.chart.bg') === 'light'; } catch (e) { /* bỏ qua */ }
  if (chartLight && root.classList) root.classList.add('chart-light');
  if (fixed && chartLight && root.classList && root.classList.contains('fa-theme')) root.setAttribute('data-theme-fixed', 'light');
  const fixedMode = fixed && root.getAttribute && root.getAttribute('data-theme-fixed') === 'light' ? 'light' : 'dark';
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const listeners = [];
  let current = null;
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
      if (changed) listeners.slice().forEach((fn) => { try { fn(r); } catch (e) { /* bỏ qua */ } });
    }
  }
  function set(m) {
    if (MODES.indexOf(m) < 0) return;
    try { localStorage.setItem(KEY, m); } catch (e) { /* bỏ qua */ }
    apply();
  }
  function next() { return MODES[(MODES.indexOf(mode()) + 1) % MODES.length]; }

  apply();
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
  }
  document.addEventListener('DOMContentLoaded', apply); // thẻ meta theme-color nằm sau script

  VST.theme = {
    MODES: MODES,
    LABELS: { dark: 'Tối', light: 'Sáng', system: 'Theo hệ thống' },
    fixed: fixed,
    mode: mode,
    resolved: resolved,
    set: set,
    next: next,
    onChange: function (fn) { listeners.push(fn); },
    // Khung gọi khi đổi tab: lock('dark' | 'light') theo data-theme-fixed của trang con (true = 'dark'), lock(false) bỏ khóa.
    lock: function (on) { locked = on === 'light' ? 'light' : on ? 'dark' : false; apply(); },
  };
})();
