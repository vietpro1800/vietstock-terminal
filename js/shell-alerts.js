// Cảnh báo giá cổ phiếu VN chạy nền ở khung ứng dụng (index.html): trước đây cảnh báo đặt ở Đồ thị kỹ thuật / Bảng giá chỉ được
// kiểm khi mở tab Quant → Cảnh báo. File này theo dõi realtime (VST.SsiBoardFeed) các mã có cảnh báo đang chờ trong
// localStorage 'vst.pricealerts.v1' ở mọi trang, kích hoạt bằng VST.priceAlerts.check: ghi firedAt / firedPrice, hiện thông báo
// trong khung (VST.shell.toast) và thông báo hệ thống nếu đã cho phép (cùng tag 'pa-<id>' với trang Cảnh báo nên không báo hai lần).
// Đọc lại danh sách khi trang khác sửa (sự kiện 'storage') và mỗi phút. Cảnh báo của trang Coin ('vst.crypto.alerts.v1'):
// mỗi phút hỏi giá 24h Binance các coin đang chờ. Hàm thuần: VST.shellAlerts.pending(list).
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const KEY = 'vst.pricealerts.v1';
  const PA = VST.priceAlerts;

  // Mã cần theo dõi: cảnh báo chưa kích hoạt, không trùng, giữ thứ tự. Hàm thuần.
  function pending(list) {
    const out = [];
    (list || []).forEach(function (a) { if (a && !a.firedAt && a.symbol && out.indexOf(a.symbol) < 0) out.push(a.symbol); });
    return out;
  }
  VST.shellAlerts = { pending: pending };
  if (!PA || !VST.SsiBoardFeed || typeof document === 'undefined' || !document.getElementById('shell-frames')) return;

  let feed = null, watched = '';
  const last = {};

  function load() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return []; }
  }
  function fmt(v) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function onQuote(q) {
    if (!q || !q.symbol || !(q.price > 0)) return;
    const prev = last[q.symbol];
    last[q.symbol] = q.price;
    const list = load(); // đọc mới mỗi lần: trang khác có thể vừa sửa / bật lại
    const hits = list.filter(function (a) { return a.symbol === q.symbol && PA.check(a, prev, q); });
    if (!hits.length) return;
    hits.forEach(function (a) { a.firedAt = Date.now(); a.firedPrice = q.price; });
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
    const text = hits.map(function (a) { return PA.describe(a) + ' · khớp ' + fmt(q.price) + (a.note ? ' · ' + a.note : ''); }).join('; ');
    if (VST.shell && VST.shell.toast) VST.shell.toast('Cảnh báo giá: ' + text);
    if (window.Notification && Notification.permission === 'granted') {
      hits.forEach(function (a) {
        try {
          const n = new Notification('Cảnh báo giá ' + a.symbol, { body: PA.describe(a) + ' · khớp ' + fmt(q.price) + (a.note ? ' · ' + a.note : ''), tag: 'pa-' + a.id });
          // Bấm thông báo: đưa web lên trước và mở Đồ thị kỹ thuật của mã.
          n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('dashboard', '?symbol=' + encodeURIComponent(a.symbol)); n.close(); } catch (e) { /* bỏ qua */ } };
        } catch (e) { /* bỏ qua */ }
      });
    }
    sync();
  }

  // ---------- Coin: cảnh báo của trang Coin ('vst.crypto.alerts.v1', mã coin như BTC) ----------
  // Mỗi phút hỏi giá 24h của Binance (cặp …USDT) cho các coin có cảnh báo chờ; % = thay đổi 24 giờ như trang Coin.
  const CR_KEY = 'vst.crypto.alerts.v1', BINANCE = 'https://data-api.binance.vision/api/v3/ticker/24hr?symbols=';
  const crLast = {};
  function loadCr() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(CR_KEY))); } catch (e) { return []; }
  }
  function fmtUsd(v) { return '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 4 : 8 }); }
  async function pollCrypto() {
    const syms = pending(loadCr()).filter((s) => /^[A-Z0-9]{2,15}$/.test(s)).slice(0, PA.MAX);
    if (!syms.length || !VST.http) return;
    const ask = (list) => VST.http.fetchJson(BINANCE + encodeURIComponent(JSON.stringify(list.map((s) => s + 'USDT'))));
    let rows;
    try { rows = await ask(syms); } catch (e) {
      // Một coin không có cặp USDT trên Binance làm hỏng cả lượt hỏi → hỏi từng coin (tối đa 20).
      if (syms.length < 2) return;
      rows = [];
      for (const s of syms.slice(0, 20)) { try { rows = rows.concat(await ask([s])); } catch (e2) { /* coin này không có trên Binance */ } }
    }
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      const base = String(r && r.symbol || '').replace(/USDT$/, ''), price = +r.lastPrice;
      if (!base || !(price > 0)) return;
      const prev = crLast[base];
      crLast[base] = price;
      const list = loadCr();
      const hits = list.filter((a) => a.symbol === base && PA.check(a, prev, { price: price, pct: +r.priceChangePercent }));
      if (!hits.length) return;
      hits.forEach(function (a) { a.firedAt = Date.now(); a.firedPrice = price; });
      try { localStorage.setItem(CR_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
      const text = hits.map((a) => PA.describe(a) + ' · giá ' + fmtUsd(price)).join('; ');
      if (VST.shell && VST.shell.toast) VST.shell.toast('Cảnh báo giá coin: ' + text);
      if (window.Notification && Notification.permission === 'granted') {
        try {
          const n = new Notification('ThảoChi Stock', { body: 'Cảnh báo giá ' + base + ': ' + text + '.' });
          n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('crypto'); n.close(); } catch (e) { /* bỏ qua */ } };
        } catch (e) { /* bỏ qua */ }
      }
    });
  }

  VST.shellAlerts.pollCrypto = pollCrypto;

  function sync() {
    const syms = pending(load()).slice(0, PA.MAX);
    const key = syms.join(',');
    if (key === watched) return;
    watched = key;
    if (!feed) { if (!syms.length) return; feed = new VST.SsiBoardFeed(); }
    feed.watch(syms, onQuote, function () {});
  }

  // Đợi khung đăng nhập xong (html bỏ auth-checking) rồi mới mở kết nối.
  (function wait(n) {
    if (document.documentElement.classList.contains('auth-checking') && n < 200) { setTimeout(function () { wait(n + 1); }, 150); return; }
    if (document.documentElement.classList.contains('auth-checking')) return;
    sync();
    pollCrypto();
    setInterval(function () { sync(); pollCrypto(); }, 60000);
    window.addEventListener('storage', function (e) { if (e.key === KEY) sync(); });
  })(0);
})();
