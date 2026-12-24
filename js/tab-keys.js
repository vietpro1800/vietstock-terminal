// Phím mũi tên cho các hàng tab (role="tablist"): ← → (hoặc ↑ ↓ khi aria-orientation="vertical") sang tab bên cạnh,
// Home / End về tab đầu / cuối; tab mới được chọn luôn như bấm chuột. Trang tự xử lý phím (gọi preventDefault) thì bỏ qua.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  // Hàm thuần: vị trí tab kế tiếp. n tab, đang ở i, phím key, dọc hay ngang → chỉ số mới hoặc -1 nếu phím không dùng.
  function next(n, i, key, vertical) {
    if (!(n > 0)) return -1;
    const fwd = vertical ? 'ArrowDown' : 'ArrowRight', back = vertical ? 'ArrowUp' : 'ArrowLeft';
    if (key === fwd) return (i + 1) % n;
    if (key === back) return (i - 1 + n) % n;
    if (key === 'Home') return 0;
    if (key === 'End') return n - 1;
    return -1;
  }
  VST.tabKeys = { next: next };
  if (typeof document === 'undefined') return;
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const tab = e.target && e.target.closest && e.target.closest('[role="tab"]');
    const list = tab && tab.closest('[role="tablist"]');
    if (!list) return;
    const tabs = Array.prototype.filter.call(list.querySelectorAll('[role="tab"]'), function (t) {
      return t.closest('[role="tablist"]') === list && !t.disabled && t.getAttribute('aria-disabled') !== 'true' && t.offsetParent !== null;
    });
    const j = next(tabs.length, tabs.indexOf(tab), e.key, list.getAttribute('aria-orientation') === 'vertical');
    if (j < 0 || tabs[j] === tab) return;
    e.preventDefault();
    tabs[j].focus();
    tabs[j].click();
  });
})();
