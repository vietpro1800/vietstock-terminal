// Cảnh báo giá cổ phiếu VN chạy nền ở khung ứng dụng (index.html): trước đây cảnh báo đặt ở Đồ thị kỹ thuật / Bảng giá chỉ được
// kiểm khi mở tab Quant → Cảnh báo. File này theo dõi realtime (VST.SsiBoardFeed) các mã có cảnh báo đang chờ trong
// localStorage 'vst.pricealerts.v1' ở mọi trang, kích hoạt bằng VST.priceAlerts.check: ghi firedAt / firedPrice, hiện thông báo
// trong khung (VST.shell.toast) và thông báo hệ thống nếu đã cho phép (cùng tag 'pa-<id>' với trang Cảnh báo nên không báo hai lần).
// Đọc lại danh sách khi trang khác sửa (sự kiện 'storage') và mỗi phút. Cảnh báo của trang Coin ('vst.crypto.alerts.v1'):
// mỗi phút hỏi giá 24h Binance các coin đang chờ; cảnh báo chứng quyền ('vst.warrants.alerts.v1') theo luồng SSI như cổ phiếu; cảnh báo Mỹ ('vst.us.alerts.v1') và Forex & Vàng ('vst.forex.alerts.v1') cũng vậy. Hàm thuần: VST.shellAlerts.pending(list).
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const KEY = 'vst.pricealerts.v1';
  const PA = VST.priceAlerts;

  // Mã cần theo dõi: cảnh báo chưa kích hoạt, không trùng, giữ thứ tự. Hàm thuần.
  function pending(list) {
    const out = [];
    (list || []).forEach(function (a) { if (a && !a.firedAt && a.symbol && !(PA && PA.expired && PA.expired(a)) && out.indexOf(a.symbol) < 0) out.push(a.symbol); });
    return out;
  }
  // Vị thế theo Nhật ký lệnh (VST.journalHolds) chạm cắt lỗ / chốt lời ở giá price (prev: giá khớp trước, null nếu chưa có).
  // Mua: giá ≤ cắt lỗ hoặc ≥ chốt lời; bán khống ngược lại. Hàm thuần → [{ kind: 'stop' | 'target', level }].
  function holdHits(p, price) {
    if (!p || !(price > 0) || !(p.side > 0 || p.side < 0)) return [];
    const out = [];
    if (p.stop > 0 && p.side * (price - p.stop) <= 0) out.push({ kind: 'stop', level: p.stop });
    if (p.target > 0 && p.side * (price - p.target) >= 0) out.push({ kind: 'target', level: p.target });
    return out;
  }
  const GO = /^[a-z]+\?[a-z]+=[a-z]+$/;
  function openGo(go) { if (GO.test(go || '') && VST.shell && VST.shell.open) VST.shell.open(go.split('?')[0], '?' + go.split('?')[1]); }
  // Nhật ký thông báo (nút chuông ở khung): thêm entry { t, text } lên đầu, giữ tối đa LOG_MAX dòng trong LOG_DAYS ngày. Hàm thuần.
  const LOG_MAX = 60, LOG_DAYS = 3;
  function logPush(items, entry, now) {
    const from = now - LOG_DAYS * 86400000;
    return [entry].concat((items || []).filter(function (x) { return x && x.t >= from && x.text; })).slice(0, LOG_MAX);
  }
  VST.shellAlerts = { pending: pending, holdHits: holdHits, logPush: logPush };
  // Trang trong khung (vd. Bảng giá báo KL đột biến) gọi window.parent.VST.shellAlerts.notify(text): thông báo + âm báo như cảnh báo giá.
  // sym (cổ phiếu VN, không bắt buộc): bấm dòng thông báo ở nút chuông mở Tổng quan mã đó.
  // go (không bắt buộc): 'trang?tab=…' để bấm thông báo thì mở trang đó.
  VST.shellAlerts.notify = function (text, sym, go) {
    const s = sym && /^[A-Z0-9]{3}$/.test(sym) ? sym : null;
    if (typeof alertToast === 'function') alertToast(text, s, go);
    // Đang ở tab hoặc cửa sổ khác thì thông báo trong khung không ai thấy: gửi thêm thông báo hệ thống nếu đã cho phép.
    try {
      if (typeof document !== 'undefined' && document.hidden && window.Notification && Notification.permission === 'granted') {
        const n = new Notification('ThảoChi Stock', { body: String(text), tag: 'vst-note-' + (s || '') + '-' + String(text).slice(0, 24) });
        n.onclick = function () { try { window.focus(); if (s && VST.shell && VST.shell.open) VST.shell.open('overview', '?symbol=' + s); else openGo(go); n.close(); } catch (e) { /* bỏ qua */ } };
      }
    } catch (e) { /* bỏ qua */ }
  };
  if (!PA || !VST.SsiBoardFeed || typeof document === 'undefined' || !document.getElementById('shell-frames')) return;

  // Thông báo trong khung kèm âm báo ngắn (tắt được ở Tùy chỉnh hiển thị → Âm báo cảnh báo, localStorage 'vst.alertSound' = 'off').
  const SOUND_KEY = 'vst.alertSound';
  let audio = null, lastBeep = 0;
  function beep() {
    try { if (localStorage.getItem(SOUND_KEY) === 'off') return; } catch (e) { /* bỏ qua */ }
    const now = Date.now();
    if (now - lastBeep < 1500) return; // nhiều cảnh báo cùng lúc: kêu một lần
    lastBeep = now;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      audio = audio || new C();
      if (audio.state === 'suspended' && audio.resume) audio.resume();
      [[880, 0], [1320, 0.16]].forEach(function (n) {
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + n[1];
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.16);
      });
    } catch (e) { /* trình duyệt chặn âm thanh khi chưa tương tác: bỏ qua */ }
  }
  function alertToast(text, sym, go) {
    if (VST.shell && VST.shell.toast) VST.shell.toast(text);
    beep();
    logAdd(text, sym, go);
  }

  // Thông báo gần đây (localStorage 'vst.alertlog.v1' = { items: [{ t, text }], seen }): thông báo trong khung chỉ hiện 3,5 giây và
  // cái sau đè cái trước, nên mọi cảnh báo được ghi lại; nút chuông cạnh nút giao diện hiện số chưa xem và danh sách khi bấm.
  const LOG_KEY = 'vst.alertlog.v1';
  function logRead() { try { const o = JSON.parse(localStorage.getItem(LOG_KEY)) || {}; return { items: Array.isArray(o.items) ? o.items : [], seen: +o.seen || 0 }; } catch (e) { return { items: [], seen: 0 }; } }
  function logWrite(o) { try { localStorage.setItem(LOG_KEY, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }
  function logAdd(text, sym, go) {
    const o = logRead(), now = Date.now(), e = { t: now, text: String(text) };
    if (sym) e.sym = sym; else if (GO.test(go || '')) e.go = go;
    o.items = logPush(o.items, e, now);
    logWrite(o);
    renderBell();
  }
  let bell = null, pop = null;
  function bellUi() {
    const anchor = document.getElementById('shell-theme-btn');
    if (!anchor || !document.createElement) return;
    bell = document.createElement('button');
    bell.type = 'button'; bell.id = 'shell-bell'; bell.className = 'shell-fx-btn shell-bell'; bell.title = 'Thông báo gần đây';
    bell.setAttribute('aria-haspopup', 'dialog'); bell.setAttribute('aria-expanded', 'false');
    bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5a2 2 0 0 0 4 0"/></svg><b class="shell-bell-n" hidden></b><span class="sr-only">Thông báo gần đây</span>';
    anchor.parentNode.insertBefore(bell, anchor);
    pop = document.createElement('div');
    pop.id = 'shell-bell-pop'; pop.className = 'shell-bell-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Thông báo gần đây'); pop.hidden = true;
    document.body.appendChild(pop);
    bell.addEventListener('click', function (e) { e.stopPropagation(); if (pop.hidden) openPop(); else closePop(); });
    pop.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('[data-act="clear"]')) { logWrite({ items: [], seen: Date.now() }); renderPop(); renderBell(); return; }
      if (e.target.closest('[data-act="bell-all"]')) { bellHeldOnly = false; renderPop(); return; }
      if (e.target.closest('[data-act="bell-held"]')) { bellHeldOnly = true; renderPop(); return; }
      if (e.target.closest('[data-act="perm"]')) {
        try { const r = Notification.requestPermission(); if (r && r.then) r.then(renderPop, renderPop); } catch (x) { /* bỏ qua */ }
        return;
      }
      if (e.target.closest('[data-act="alerts"]') && VST.shell && VST.shell.alerts) { closePop(); VST.shell.alerts(); return; }
      const g2 = e.target.closest('[data-go]'); if (g2) { closePop(); openGo(g2.dataset.go); return; }
      const go = e.target.closest('[data-sym]');
      if (go && VST.shell && VST.shell.open) { closePop(); VST.shell.open('overview', '?symbol=' + encodeURIComponent(go.dataset.sym)); }
    });
    document.addEventListener('click', function () { if (!pop.hidden) closePop(); });
    window.addEventListener('blur', function () { if (!pop.hidden) closePop(); }); // bấm vào trang trong khung (iframe)
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { closePop(); bell.focus(); } });
    window.addEventListener('storage', function (e) { if (e.key === LOG_KEY) { renderBell(); if (!pop.hidden) renderPop(); } });
    renderBell();
  }
  function renderBell() {
    if (!bell) return;
    const o = logRead(), n = o.items.filter(function (x) { return x.t > o.seen; }).length, b = bell.querySelector('.shell-bell-n');
    b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n);
    bell.title = n ? n + ' thông báo chưa xem' : 'Thông báo gần đây';
  }
  let bellHeldOnly = false;
  function renderPop() {
    const items = logRead().items, esc = VST.escapeHtml || function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const when = function (t) {
      const d = new Date(t + 7 * 3600000).toISOString(), hm = d.slice(11, 16);
      return d.slice(0, 10) === today ? hm : d.slice(8, 10) + '/' + d.slice(5, 7) + ' ' + hm;
    };
    // Lọc "Mã đang nắm" (theo Nhật ký lệnh) khi có thông báo của mã đang nắm.
    const JH = VST.journalHolds, hm = JH && JH.get ? JH.get() : null, isHeld = function (x) { return !!(hm && x.sym && hm[x.sym]); };
    const nHeld = items.filter(isHeld).length, onlyHeld = bellHeldOnly && nHeld > 0, shown = onlyHeld ? items.filter(isHeld) : items;
    pop.innerHTML = '<div class="shell-bell-head"><b>Thông báo gần đây</b>' + (items.length ? '<button type="button" class="btn btn-sm" data-act="clear">Xóa hết</button>' : '') + '</div>' +
      (nHeld && nHeld < items.length ? '<div class="seg shell-bell-seg" role="group" aria-label="Lọc thông báo"><button type="button" data-act="bell-all" class="' + (onlyHeld ? '' : 'active') + '" aria-pressed="' + !onlyHeld + '">Tất cả ' + items.length + '</button><button type="button" data-act="bell-held" class="' + (onlyHeld ? 'active' : '') + '" aria-pressed="' + onlyHeld + '">Mã đang nắm ' + nHeld + '</button></div>' : '') +
      (shown.length ? '<ul>' + shown.map(function (x) {
        const sym = x.sym && /^[A-Z0-9]{3}$/.test(x.sym) ? x.sym : '';
        return '<li><time>' + when(x.t) + '</time>' + (sym ? '<button type="button" class="shell-bell-go" data-sym="' + sym + '" title="Mở Tổng quan ' + sym + '">' + esc(x.text) + '</button>' : GO.test(x.go || '') ? '<button type="button" class="shell-bell-go" data-go="' + esc(x.go) + '">' + esc(x.text) + '</button>' : '<span>' + esc(x.text) + '</span>') + '</li>';
      }).join('') + '</ul>'
        : '<p class="dim">Chưa có thông báo nào trong 3 ngày qua. Cảnh báo giá, mức cắt lỗ và chốt lời theo Nhật ký lệnh, KL đột biến, trần sàn, vượt đỉnh hoặc thủng đáy 20 phiên của mã theo dõi sẽ ghi ở đây.</p>') + permLine() +
      (VST.shell && VST.shell.alerts ? '<p class="shell-bell-foot"><button type="button" class="shell-bell-link" data-act="alerts">Đặt, sửa cảnh báo giá</button></p>' : '');
  }
  // Thông báo của trình duyệt: báo cả khi đang mở tab hay ứng dụng khác.
  function permLine() {
    const N = window.Notification;
    if (!N) return '';
    if (N.permission === 'default') return '<p class="shell-bell-perm"><button type="button" class="btn btn-sm" data-act="perm">Bật thông báo của trình duyệt</button> để vẫn được báo khi đang mở tab hoặc ứng dụng khác.</p>';
    if (N.permission === 'denied') return '<p class="shell-bell-perm dim">Trình duyệt đang chặn thông báo của web này, nên chỉ báo được khi trang đang mở. Bật lại trong phần cài đặt trang của trình duyệt (biểu tượng ổ khóa cạnh địa chỉ).</p>';
    return '';
  }
  function openPop() {
    renderPop();
    pop.hidden = false;
    bell.setAttribute('aria-expanded', 'true');
    const o = logRead(); o.seen = Date.now(); logWrite(o); renderBell();
  }
  function closePop() { pop.hidden = true; bell.setAttribute('aria-expanded', 'false'); }
  bellUi();

  const VER = ((document.currentScript && /[?&]v=(\w+)/.exec(document.currentScript.src)) || [])[1] || '';
  let feed = null, watched = '';
  const last = {};

  function load() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return []; }
  }
  function fmt(v) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  // ---------- Nhật ký lệnh: báo khi mã đang nắm chạm cắt lỗ / chốt lời đã ghi (mỗi mức báo một lần mỗi ngày) ----------
  const JH = VST.journalHolds, JN_FIRED = 'vst.journal.levelfired.v1';
  function holdsMap() { return JH ? JH.get() || {} : {}; }
  function onHoldQuote(q) {
    const p = holdsMap()[q.symbol], hits = holdHits(p, q.price);
    if (!hits.length) return;
    const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    let fired = {};
    try { fired = JSON.parse(localStorage.getItem(JN_FIRED)) || {}; } catch (e) { fired = {}; }
    const fresh = hits.filter(function (h) { return fired[q.symbol + '|' + h.kind + '|' + h.level] !== day; });
    if (!fresh.length) return;
    Object.keys(fired).forEach(function (k) { if (fired[k] !== day) delete fired[k]; });
    fresh.forEach(function (h) { fired[q.symbol + '|' + h.kind + '|' + h.level] = day; });
    try { localStorage.setItem(JN_FIRED, JSON.stringify(fired)); } catch (e) { /* bỏ qua */ }
    fresh.forEach(function (h) {
      const body = q.symbol + (h.kind === 'stop' ? ' chạm cắt lỗ ' : ' chạm chốt lời ') + fmt(h.level) + ' · khớp ' + fmt(q.price) + ' · đang nắm ' + Number(p.qty).toLocaleString('vi-VN') + ' CP';
      alertToast('Nhật ký lệnh: ' + body, q.symbol);
      if (window.Notification && Notification.permission === 'granted') {
        try {
          const n = new Notification('Nhật ký lệnh ' + q.symbol, { body: body, tag: 'jn-' + q.symbol + '-' + h.kind });
          n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('journal', ''); n.close(); } catch (e) { /* bỏ qua */ } };
        } catch (e) { /* bỏ qua */ }
      }
    });
  }
  if (JH) JH.onChange(function () { sync(); });

  function onQuote(q) {
    if (!q || !q.symbol || !(q.price > 0)) return;
    const prev = last[q.symbol];
    last[q.symbol] = q.price;
    onCwQuote(q, prev);
    onHoldQuote(q);
    const list = load(); // đọc mới mỗi lần: trang khác có thể vừa sửa / bật lại
    const hits = list.filter(function (a) { return a.symbol === q.symbol && PA.check(a, prev, q); });
    if (!hits.length) return;
    hits.forEach(function (a) { a.firedAt = Date.now(); a.firedPrice = q.price; });
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
    const text = hits.map(function (a) { return PA.describe(a) + ' · khớp ' + fmt(q.price) + (a.note ? ' · ' + a.note : ''); }).join('; ');
    alertToast('Cảnh báo giá: ' + text, /^[A-Z0-9]{3}$/.test(q.symbol) ? q.symbol : null);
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
      alertToast('Cảnh báo giá coin: ' + text);
      if (window.Notification && Notification.permission === 'granted') {
        try {
          const n = new Notification('ThảoChi Stock', { body: 'Cảnh báo giá ' + base + ': ' + text + '.' });
          n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('crypto'); n.close(); } catch (e) { /* bỏ qua */ } };
        } catch (e) { /* bỏ qua */ }
      }
    });
  }

  VST.shellAlerts.pollCrypto = pollCrypto;

  // ---------- Thị Trường Mỹ: cảnh báo của trang Thị Trường Mỹ ('vst.us.alerts.v1') ----------
  // 3 phút một lần khi có cảnh báo chờ: giá qua VST.UsSource.quotes (máy chủ vst-us, trễ ~15 phút như trang Mỹ),
  // % so với giá đóng cửa phiên trước. Danh mục mã Mỹ (us-universe.js, assets.js) chỉ nạp khi cần.
  const US_KEY = 'vst.us.alerts.v1', usLast = {};
  let usSrc = null, usTick = 0;
  function loadUs() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(US_KEY))); } catch (e) { return []; }
  }
  function script(src) {
    return new Promise(function (resolve, reject) {
      const el = document.createElement('script');
      el.src = src + (VER ? '?v=' + VER : '');
      el.onload = resolve; el.onerror = reject;
      document.head.appendChild(el);
    });
  }
  async function pollUs(force) {
    if (!force && usTick++ % 3) return;
    const syms = pending(loadUs()).slice(0, PA.MAX);
    if (!syms.length || !VST.UsSource) return;
    try {
      if (!VST.usUniverse) await script('js/us-universe.js');
      if (!VST.assets || !VST.assets.us) await script('js/assets.js');
    } catch (e) { return; }
    let qs;
    try { qs = await (usSrc || (usSrc = new VST.UsSource())).quotes(syms); } catch (e) { return; }
    const list = loadUs();
    const fired = [];
    syms.forEach(function (sym) {
      const r = qs[sym];
      if (!r || !(r.price > 0)) return;
      const q = { price: r.price, pct: r.prev > 0 ? (r.price / r.prev - 1) * 100 : NaN };
      list.forEach(function (a) {
        if (a.symbol !== sym || !PA.check(a, usLast[sym], q)) return;
        a.firedAt = Date.now(); a.firedPrice = r.price;
        fired.push(PA.describe(a) + ' · giá ' + Number(r.price).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $');
      });
      usLast[sym] = r.price;
    });
    if (!fired.length) return;
    try { localStorage.setItem(US_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
    const text = fired.join('; ');
    alertToast('Cảnh báo giá Mỹ: ' + text);
    if (window.Notification && Notification.permission === 'granted') {
      try {
        const n = new Notification('ThảoChi Stock', { body: 'Cảnh báo giá: ' + text + '.' });
        n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('us'); n.close(); } catch (e) { /* bỏ qua */ } };
      } catch (e) { /* bỏ qua */ }
    }
  }
  VST.shellAlerts.pollUs = pollUs;

  // ---------- Forex & Vàng: cảnh báo của trang Forex & Vàng ('vst.forex.alerts.v1', cặp như EURUSD, XAUUSD) ----------
  // Mỗi phút khi có cảnh báo chờ: tỷ giá VST.FxSource.live (Coinbase, dự phòng ECB), vàng = PAXGUSDT như trang Forex;
  // % so với tỷ giá tham chiếu ECB phiên trước (VST.forex.changes, cột "1 ngày"), lịch sử ECB chỉ tải khi có cảnh báo %.
  // forex.js chỉ nạp khi cần. Dùng chung bộ nhớ đệm 'vst.forex.cache.v1' với trang nên không hỏi nguồn thêm lần nào.
  const FX_KEY = 'vst.forex.alerts.v1', fxLast = {};
  let fxSrc = null;
  function loadFx() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(FX_KEY))); } catch (e) { return []; }
  }
  function fxDay(ms) { return new Date(ms).toISOString().slice(0, 10); }
  async function pollFx() {
    const wait = loadFx().filter((a) => !a.firedAt && /^[A-Z]{6}$/.test(a.symbol));
    const pairs = pending(wait).slice(0, PA.MAX);
    if (!pairs.length || !VST.FxSource) return;
    try { if (!VST.forex) await script('js/forex.js'); } catch (e) { return; }
    const F = VST.forex;
    const src = fxSrc || (fxSrc = new VST.FxSource());
    const gold = pairs.some((p) => p.indexOf('XAU') >= 0);
    const needPct = wait.some((a) => { const o = PA.op(a.op); return o && o.unit === 'pct'; });
    const res = await Promise.allSettled([
      src.live(),
      gold ? src.goldTicker() : null,
      needPct ? src.ecb(fxDay(Date.now() - 400 * 86400000)) : null,
      needPct && gold ? src.goldHistory(400) : null,
    ]);
    if (res[0].status !== 'fulfilled') return;
    const L = res[0].value;
    let rates = L.rates;
    const gt = res[1].status === 'fulfilled' ? res[1].value : null;
    if (gt && gt.price > 0) rates = Object.assign({}, rates, { XAU: 1 / gt.price });
    let series = res[2].status === 'fulfilled' && res[2].value ? res[2].value.series : null;
    if (series && res[3].status === 'fulfilled' && res[3].value) series = F.withGold(series, res[3].value.points);
    // Bản dự phòng ECB: "hiện tại" là ngày của tỷ giá tham chiếu (như trang Forex).
    const live = { rates: rates, at: L.src === 'ecb' && L.date ? Date.parse(L.date + 'T12:00:00Z') : L.at };
    const list = loadFx();
    const fired = [];
    pairs.forEach(function (p) {
      const c = F.changes(p, series, live);
      if (c.price == null) return;
      const q = { price: c.price, pct: c.d1 == null ? NaN : c.d1 };
      list.forEach(function (a) {
        if (a.symbol !== p || !PA.check(a, fxLast[p], q)) return;
        a.firedAt = Date.now(); a.firedPrice = c.price;
        const o = PA.op(a.op);
        fired.push({ a: a, text: F.label(p) + ' ' + o.label.replace(' (%)', '') + ' ' + (o.unit === 'pct' ? F.fmtNum(a.value, 2) + '%' : F.fmtRate(p, a.value)) +
          ' · giá ' + F.fmtRate(p, c.price) });
      });
      fxLast[p] = c.price;
    });
    if (!fired.length) return;
    try { localStorage.setItem(FX_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
    alertToast('Cảnh báo giá Forex & Vàng: ' + fired.map((f) => f.text).join('; '));
    if (window.Notification && Notification.permission === 'granted') {
      fired.forEach(function (f) {
        try {
          // Cùng tag 'fx-<id>' với trang Forex & Vàng nên không báo hai lần.
          const n = new Notification('ThảoChi Stock', { body: 'Cảnh báo giá: ' + f.text + '.', tag: 'fx-' + f.a.id });
          n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('forex'); n.close(); } catch (e) { /* bỏ qua */ } };
        } catch (e) { /* bỏ qua */ }
      });
    }
  }
  VST.shellAlerts.pollFx = pollFx;

  // ---------- Chứng quyền: cảnh báo của trang CW & Phái sinh ('vst.warrants.alerts.v1', mức giá tính bằng đồng) ----------
  // Mã CW và mã cơ sở theo dõi chung luồng realtime SSI với cảnh báo cổ phiếu; giá luồng tính bằng nghìn đồng → × 1000.
  const CW_KEY = 'vst.warrants.alerts.v1';
  function loadCw() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(CW_KEY))); } catch (e) { return []; }
  }
  function onCwQuote(q, prev) {
    const list = loadCw();
    const p = Math.round(q.price * 1000), pp = prev > 0 ? Math.round(prev * 1000) : null;
    const hits = list.filter(function (a) { return a.symbol === q.symbol && PA.check(a, pp, { price: p }); });
    if (!hits.length) return;
    hits.forEach(function (a) { a.firedAt = Date.now(); a.firedPrice = p; });
    try { localStorage.setItem(CW_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
    const fmtD = (v) => Number(v).toLocaleString('vi-VN');
    const text = hits.map((a) => a.symbol + ' đã ' + (a.op === 'gte' ? 'lên ' : 'xuống ') + fmtD(p) + ' đồng (mức đặt ' + fmtD(a.value) + ')').join('; ');
    alertToast('Cảnh báo giá chứng quyền: ' + text);
    if (window.Notification && Notification.permission === 'granted') {
      try {
        const n = new Notification('Cảnh báo giá chứng quyền', { body: text + '.' });
        n.onclick = function () { try { window.focus(); if (VST.shell && VST.shell.open) VST.shell.open('warrants'); n.close(); } catch (e) { /* bỏ qua */ } };
      } catch (e) { /* bỏ qua */ }
    }
    sync();
  }

  function sync() {
    const hm = holdsMap(), held = Object.keys(hm).filter((s) => /^[A-Z0-9]{3}$/.test(s) && (hm[s].stop > 0 || hm[s].target > 0));
    const syms = pending(load()).concat(pending(loadCw()), held).filter((x, i, a) => a.indexOf(x) === i).slice(0, PA.MAX * 2 + 30);
    const key = syms.join(',');
    if (key === watched) return;
    watched = key;
    if (!feed) { if (!syms.length) return; feed = new VST.SsiBoardFeed(); }
    feed.watch(syms, onQuote, function () {});
  }

  // Cảnh báo theo chỉ báo (VST.studyAlerts, đặt ở Đồ thị kỹ thuật): mỗi phút, mọi mã đang chờ (Việt Nam, Forex & Vàng, Crypto, Mỹ) → tải nến khung
  // của cảnh báo (MarketRouter: VndirectSource cho mã VN, WorldSource cho tài sản thế giới và mã Mỹ, như Đồ thị kỹ thuật) và tính chỉ báo
  // (nạp js/indicators.js, chart-super.js, chart-studies.js, us-universe.js, assets.js lúc cần, một lần).
  // Đồ thị đang mở cũng kiểm; markFired đọc lại danh sách nên không báo hai lần.
  let studyLibs = null, studyBusy = false, studySrc = null;
  function loadScript(src) {
    return new Promise(function (ok, fail) { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = fail; document.head.appendChild(el); });
  }
  function studyLib() {
    if (VST.chartStudies && VST.assets) return Promise.resolve(VST.chartStudies);
    if (!studyLibs) {
      const me = document.querySelector('script[src*="js/study-alerts.js"]'), v = me && /\?v=\d+/.exec(me.getAttribute('src'));
      const q = v ? v[0] : '';
      studyLibs = ['js/indicators.js', 'js/chart-super.js', 'js/chart-studies.js', 'js/us-universe.js', 'js/assets.js'].reduce(function (p, f) {
        const have = { 'js/indicators.js': VST.indicators, 'js/us-universe.js': VST.usUniverse, 'js/assets.js': VST.assets };
        return p.then(function () { return have[f] ? null : loadScript(f + q); });
      }, Promise.resolve()).then(function () { return VST.chartStudies || null; }).catch(function () { studyLibs = null; return null; });
    }
    return studyLibs;
  }
  function pollStudies() {
    const SA = VST.studyAlerts, cfg = VST.config;
    if (!SA || !cfg || !cfg.timeframes || !VST.VndirectSource || studyBusy) return;
    const list = SA.load().filter(function (a) { return !a.firedAt && !SA.expired(a) && cfg.timeframes[a.tf]; });
    if (!list.length) return;
    studyBusy = true;
    studyLib().then(function (S) {
      if (!S) return null;
      if (!studySrc) studySrc = VST.WorldSource && VST.MarketRouter ? new VST.MarketRouter(new VST.VndirectSource({ batchSize: 4 }), new VST.WorldSource(cfg.globalAssets || [])) : new VST.VndirectSource({ batchSize: 4 });
      const groups = {};
      list.forEach(function (a) { (groups[a.symbol + '|' + a.tf] = groups[a.symbol + '|' + a.tf] || []).push(a); });
      return Object.keys(groups).slice(0, 12).reduce(function (p, k) {
        return p.then(function () {
          const g = groups[k], tf = cfg.timeframes[g[0].tf];
          return studySrc.getHistory(g[0].symbol, tf).then(function (bars) {
            g.forEach(function (a) {
              let r;
              try { r = SA.evaluate(a, bars, S); } catch (e) { return; }
              if (!r.fire || !SA.markFired(a.id, r.val)) return;
              VST.shellAlerts.notify('Cảnh báo: ' + SA.describe(a, tf.label) + ' (hiện ' + (+r.val.toFixed(2)).toLocaleString('vi-VN') + ')', a.market === 'vn' ? a.symbol : null);
            });
          }).catch(function () { /* mạng lỗi: lượt sau thử lại */ });
        });
      }, Promise.resolve());
    }).then(function () { studyBusy = false; }, function () { studyBusy = false; });
  }
  VST.shellAlerts.pollStudies = pollStudies;

  // Đợi khung đăng nhập xong (html bỏ auth-checking) rồi mới mở kết nối.
  (function wait(n) {
    if (document.documentElement.classList.contains('auth-checking') && n < 200) { setTimeout(function () { wait(n + 1); }, 150); return; }
    if (document.documentElement.classList.contains('auth-checking')) return;
    sync();
    pollCrypto();
    pollUs(true);
    pollFx();
    setTimeout(pollStudies, 20000);
    setInterval(function () { sync(); pollCrypto(); pollUs(); pollFx(); pollStudies(); }, 60000);
    window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === CW_KEY) sync(); });
  })(0);
})();
