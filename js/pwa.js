/* Đăng ký service worker (sw.js) để cài web lên điện thoại như ứng dụng. Chỉ chạy ở trang trên cùng
   (index.html, login.html), qua https hoặc localhost; trình duyệt không hỗ trợ thì bỏ qua. */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  if (window.top !== window) return;
  // App Android (vỏ Capacitor) tự nạp trang qua mạng và chèn cầu nối app vào HTML; service worker trả bản lưu sẽ làm mất cầu nối.
  if (/ThaoChiApp/.test(navigator.userAgent || '')) return;
  var h = location.hostname;
  if (location.protocol !== 'https:' && h !== 'localhost' && h !== '127.0.0.1') return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).catch(function () {});
  });
})();
