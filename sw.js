/* Service worker của ThảoChi Stock (cài web lên điện thoại như ứng dụng).
   Chỉ lưu tệp tĩnh cùng nguồn (HTML, CSS, JS, ảnh, biểu tượng); KHÔNG bao giờ lưu dữ liệu giá, tin, Supabase
   hay bất kỳ yêu cầu khác nguồn nào (các yêu cầu đó đi thẳng ra mạng, service worker không chạm vào).
   - CSS/JS/ảnh có ?v=…: lấy bộ nhớ trước (tên tệp đổi theo phiên bản nên không bị cũ), mỗi tệp chỉ giữ bản mới nhất;
     tệp tĩnh không có ?v= (ảnh, biểu tượng): lấy mạng trước, mất mạng mới dùng bản đã lưu.
   - HTML: lấy mạng trước, mất mạng thì dùng bản đã lưu (mở được khung khi mạng chập chờn).
   - Yêu cầu kiểm phiên bản / đồng hồ (_check, _clock), video, phương thức khác GET: bỏ qua. */
'use strict';
var CACHE = 'vst-static-v1';
var PRECACHE = ['./index.html', './login.html', './manifest.webmanifest', './img/favicon.svg',
  './img/icon-192.png', './img/icon-512.png', './img/apple-touch-icon.png'];
var ASSET = /\.(?:css|js|png|jpe?g|svg|webp|gif|ico|woff2?|webmanifest)$/i;

/* Loại xử lý cho một yêu cầu: 'html' (mạng trước, khóa bỏ tham số) | 'asset' (có ?v=: bộ nhớ trước) |
   'fresh' (tệp tĩnh không ?v=: mạng trước) | null (không chạm). Hàm thuần để kiểm thử. */
function kind(method, url, origin, mode) {
  if (method !== 'GET') return null;
  var u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.origin !== origin) return null;
  if (u.searchParams.has('_check') || u.searchParams.has('_clock')) return null;
  var p = u.pathname;
  if (/\/sw\.js$/.test(p) || /\.(?:mp4|webm|mp3|json|csv|xlsx?)$/i.test(p)) return null;
  if (mode === 'navigate' || /\.html$/i.test(p) || /\/$/.test(p)) return 'html';
  if (ASSET.test(p)) return u.searchParams.has('v') ? 'asset' : 'fresh';
  return null;
}
/* Khóa lưu HTML = đường dẫn không tham số (iframe có ?_v=…, ?symbol=…). */
function htmlKey(url) { var u = new URL(url); return u.origin + u.pathname; }
function cacheKey(k, url) { return k === 'html' ? htmlKey(url) : url; }

if (typeof module !== 'undefined' && module.exports) module.exports = { kind: kind, htmlKey: htmlKey, cacheKey: cacheKey, CACHE: CACHE };

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function' && typeof caches !== 'undefined') {
  self.addEventListener('install', function (e) {
    self.skipWaiting();
    e.waitUntil(caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (p) {
        var url = new URL(p, self.location.href).href;
        return fetch(url, { cache: 'no-cache' }).then(function (r) {
          if (r.ok) return c.put(cacheKey(kind('GET', url, self.location.origin, '') || 'fresh', url), r);
        }).catch(function () {});
      }));
    }));
  });
  self.addEventListener('activate', function (e) {
    e.waitUntil(caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('vst-static-') === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }));
  });
  /* Lưu bản mới của một tệp tĩnh, xóa các bản ?v= cũ cùng đường dẫn. */
  function putAsset(c, req, res) {
    var path = new URL(req.url).pathname;
    return c.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        var u = new URL(k.url); return u.pathname === path && k.url !== req.url;
      }).map(function (k) { return c.delete(k); }));
    }).then(function () { return c.put(req, res); });
  }
  self.addEventListener('fetch', function (e) {
    var req = e.request;
    var k = kind(req.method, req.url, self.location.origin, req.mode);
    if (!k) return;
    if (k === 'asset') {
      e.respondWith(caches.open(CACHE).then(function (c) {
        return c.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res && res.ok && res.type === 'basic') e.waitUntil(putAsset(c, req, res.clone()).catch(function () {}));
            return res;
          });
        });
      }));
      return;
    }
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(cacheKey(k, req.url), copy); }).catch(function () {}));
      }
      return res;
    }).catch(function () {
      return caches.open(CACHE).then(function (c) {
        return c.match(cacheKey(k, req.url)).then(function (hit) {
          if (hit) return hit;
          if (k !== 'html') return Response.error();
          return new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
            '<body style="background:#000;color:#ddd;font:15px system-ui;padding:24px">Mất kết nối mạng. Kiểm tra mạng rồi tải lại trang.</body>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        });
      });
    }));
  });
}
