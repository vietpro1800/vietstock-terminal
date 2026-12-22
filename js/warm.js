/* Tải sẵn tệp của các trang hay mở (chỉ khung index.html, nạp sau cùng): khi trang đầu đã xong và máy rảnh, lấy HTML của các trang chính
   trong thị trường đang chọn rồi lấy trước css/js ?v= của chúng để service worker (sw.js) giữ lại → bấm tab là hiện ngay.
   Rê chuột / Tab tới một mục trên thanh điều hướng thì tải sẵn trang đó trước. Không tải dữ liệu giá, không mở trang nào.
   Bỏ qua khi: chưa có service worker (tải trước cũng không giữ được), chế độ tiết kiệm dữ liệu, mạng 2G/3G, app Android.
   VST.warm.assetsOf(html, địa chỉ trang) (hàm thuần) → địa chỉ css/js cùng nguồn có ?v=. Kiểm thử: node tests/warm.test.js */
(function () {
  'use strict';
  const VST = (typeof window !== 'undefined' ? window : globalThis).VST = (typeof window !== 'undefined' ? window : globalThis).VST || {};
  const START_MS = 7000;   // chờ trang đầu tải xong dữ liệu rồi mới chạy
  const PARALLEL = 2;

  function assetsOf(html, base) {
    const out = [];
    const re = /<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/gi;
    let m;
    while ((m = re.exec(String(html || '')))) {
      let u;
      try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch (e) { continue; }
      if (u.origin !== new URL(base).origin || !u.searchParams.has('v') || !/\.(?:css|js)$/.test(u.pathname)) continue;
      if (out.indexOf(u.href) < 0) out.push(u.href);
    }
    return out;
  }

  // Mạng và chế độ hiện tại có nên tải trước không (hàm thuần theo navigator).
  function allowed(nav) {
    if (!nav || !nav.serviceWorker || !nav.serviceWorker.controller) return false;
    if (/ThaoChiApp/.test(nav.userAgent || '')) return false;
    const c = nav.connection;
    return !(c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '')));
  }

  VST.warm = { assetsOf: assetsOf, allowed: allowed };
  if (typeof document === 'undefined' || typeof fetch === 'undefined' || !document.getElementById || !document.getElementById('shell-nav')) return;

  const done = {};   // trang và tệp đã lấy trong lần mở này
  let queue = [];
  let running = 0;

  function next() {
    while (running < PARALLEL && queue.length && !document.hidden) {
      const job = queue.shift();
      running++;
      job().catch(function () { /* tải trước hỏng thì thôi, trang vẫn tự tải khi mở */ }).then(function () { running--; next(); });
    }
  }
  function getAsset(url) {
    return function () { return fetch(url, { priority: 'low' }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }); };
  }
  function page(id, first) {
    if (done[id] || !allowed(navigator)) return;
    done[id] = true;
    const url = new URL(id + '.html', location.href).href;
    const job = function () {
      return fetch(url, { priority: 'low' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        const jobs = assetsOf(html, url).filter(function (u) { if (done[u]) return false; done[u] = true; return true; }).map(getAsset);
        queue = first ? jobs.concat(queue) : queue.concat(jobs);
      });
    };
    if (first) queue.unshift(job); else queue.push(job);
    next();
  }

  const nav = document.getElementById('shell-nav');
  const idOf = function (e) { const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null; return a ? a.getAttribute('href').slice(1).split('?')[0] : ''; };
  const hint = function (e) { const id = idOf(e); if (/^[a-z-]+$/.test(id)) page(id, true); };
  nav.addEventListener('pointerover', hint);
  nav.addEventListener('focusin', hint);
  document.addEventListener('visibilitychange', next);

  function start() {
    if (document.documentElement.classList.contains('auth-checking')) return; // chưa đăng nhập
    const A = VST.auth;
    const v = A && A.verified && A.verified();
    const p = v && v.profile;
    if (!p || !A.MARKETS) return;
    let cur = 'vn';
    try { cur = (JSON.parse(localStorage.getItem('vst.shell.market.v1')) || {}).market || 'vn'; } catch (e) { /* chưa lưu */ }
    const m = A.MARKETS.find(function (x) { return x.id === cur; }) || A.MARKETS[0];
    m.dock.filter(function (id) { return A.canOpen(p, id); }).forEach(function (id) { page(id, false); });
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 8000 }); else start();
    }, START_MS);
  });
})();
