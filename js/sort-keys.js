// Tiêu đề cột bấm để xếp (th[data-sort]) dùng được bằng bàn phím: Tab tới tiêu đề, Enter hoặc Space để xếp.
// Các trang tự vẽ lại bảng nên gắn tabindex mỗi khi có th[data-sort] mới (gom theo khung hình); sau khi xếp, trả focus về
// đúng tiêu đề vừa bấm (bảng vẽ lại thì tiêu đề cũ đã mất). Tiêu đề đã chứa nút thì bỏ qua (nút tự nhận phím).
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const SEL = 'th[data-sort]:not([tabindex])';
  let queued = false;
  function mark() {
    queued = false;
    document.querySelectorAll(SEL).forEach(function (th) { if (!th.querySelector('button, a, input, select')) th.tabIndex = 0; });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(mark); } }
  document.addEventListener('keydown', function (e) {
    const th = e.target;
    if ((e.key !== 'Enter' && e.key !== ' ') || !th || !th.matches || !th.matches('th[data-sort]')) return;
    e.preventDefault();
    const key = th.dataset.sort, host = th.closest('table') && th.closest('table').parentElement;
    th.click();
    requestAnimationFrame(function () {
      mark();
      if (document.activeElement && document.activeElement.matches && document.activeElement.matches('th[data-sort]')) return;
      const again = host && host.querySelector('th[data-sort="' + key + '"]');
      if (again && again.tabIndex >= 0) again.focus();
    });
  });
  new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true });
  queue();
})();
