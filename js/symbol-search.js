/* Ô tìm mã kiểu TradingView cho Đồ thị kỹ thuật: một ô tìm chung cổ phiếu, chỉ số, phái sinh, Forex, hàng hóa (vàng, dầu), coin.
 * VST.SymbolSearch.attach(input, { catalog, popular, onPick, loadCrypto })
 *   catalog()    → danh sách { symbol, name, type, exchange, aliases } (VST.assets.catalog)
 *   popular()    → mảng mã đưa lên đầu (mã vừa xem, danh mục theo dõi)
 *   onPick(mã)   → chọn mã
 *   loadCrypto() → Promise danh sách cặp Binance (nạp một lần khi mở ô tìm, để tìm được mọi coin)
 * Danh sách thả xuống `#ss-pop` (lớp CSS tiền tố `ss-`) gắn vào body, vị trí cố định dưới ô nhập.
 * Phím: ↑ ↓ chọn dòng, Enter mở mã đang chọn (không chọn dòng nào thì để form xử lý như cũ), Esc đóng, Tab đổi nhóm khi đang mở. */
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function attach(input, opts) {
    if (!input || !VST.assets) return null;
    opts = opts || {};
    const A = VST.assets;
    let list = null;
    let type = 'all';
    let rows = [];
    let active = -1;
    let cryptoAsked = false;

    const pop = document.createElement('div');
    pop.id = 'ss-pop';
    pop.className = 'ss-pop';
    pop.hidden = true;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Kết quả tìm mã');
    pop.innerHTML =
      '<div class="ss-tabs" role="tablist">' + A.TYPES.map((t) =>
        '<button type="button" role="tab" data-type="' + t.id + '">' + esc(t.label) + '</button>').join('') + '</div>' +
      '<ul class="ss-list" role="listbox"></ul>' +
      '<p class="ss-foot">Gõ mã hoặc tên: HPG, VN30, EURUSD, vàng, dầu, BTC, SOL, AAPL, NVDA, S&P 500…</p>';
    document.body.appendChild(pop);
    const ul = pop.querySelector('.ss-list');

    function getList() {
      if (!list) list = (opts.catalog && opts.catalog()) || A.catalog({});
      return list;
    }

    function popularMap() {
      const m = {};
      ((opts.popular && opts.popular()) || []).forEach((s, i) => { if (!m[s]) m[s] = i + 1; }); // số thứ tự: ô trống xếp theo thứ tự này
      return m;
    }

    function place() {
      const r = input.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(560, vw - 16);
      let left = Math.max(8, Math.min(r.left, vw - w - 8));
      pop.style.width = w + 'px';
      pop.style.left = left + 'px';
      pop.style.top = Math.round(r.bottom + 4) + 'px';
      pop.style.maxHeight = Math.max(200, Math.min(520, vh - r.bottom - 16)) + 'px';
    }

    function typeLabel(t) { return A.TYPE_LABEL[t] || ''; }

    function render() {
      const q = input.value.trim();
      rows = A.search(q, getList(), { type: type, max: 60, popular: popularMap() });
      pop.querySelectorAll('.ss-tabs button').forEach((b) => {
        const on = b.dataset.type === type;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (!rows.length) {
        ul.innerHTML = '<li class="ss-empty">Không tìm thấy mã phù hợp' + (q ? ' với "' + esc(q) + '"' : '') + '.</li>';
        active = -1;
        return;
      }
      if (active >= rows.length) active = rows.length - 1;
      ul.innerHTML = rows.map((a, i) =>
        '<li role="option" data-i="' + i + '" class="ss-row' + (i === active ? ' on' : '') + '" aria-selected="' + (i === active) + '">' +
          '<b class="ss-sym">' + esc(a.display || a.symbol) + '</b>' +
          '<span class="ss-name">' + esc(a.name || '') + '</span>' +
          '<span class="ss-type ss-t-' + esc(a.type) + '">' + esc(typeLabel(a.type)) + '</span>' +
          '<span class="ss-ex">' + esc(a.exchange || '') + '</span>' +
        '</li>').join('');
    }

    function open() {
      if (!pop.hidden) { render(); return; }
      pop.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      active = input.value.trim() ? 0 : -1;
      place();
      render();
      if (!cryptoAsked && opts.loadCrypto) {
        cryptoAsked = true;
        Promise.resolve().then(opts.loadCrypto).then((pairs) => {
          if (pairs && pairs.length && A.setCryptoList(pairs)) {
            list = null;
            if (!pop.hidden) render();
          }
        }).catch(() => { cryptoAsked = false; });
      }
    }

    function close() {
      if (pop.hidden) return;
      pop.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      active = -1;
    }

    function pick(i) {
      const a = rows[i];
      if (!a) return;
      close();
      input.value = '';
      if (opts.onPick) opts.onPick(a.symbol);
    }

    function move(d) {
      if (!rows.length) return;
      active = active < 0 ? (d > 0 ? 0 : rows.length - 1) : (active + d + rows.length) % rows.length;
      render();
      const el = ul.querySelector('.ss-row.on');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }

    input.addEventListener('focus', open);
    input.addEventListener('input', () => { active = input.value.trim() ? 0 : -1; open(); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (pop.hidden) open(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter' && !pop.hidden && active >= 0) { e.preventDefault(); pick(active); }
      else if (e.key === 'Escape') close();
      else if (e.key === 'Tab' && !pop.hidden && !e.altKey) {
        e.preventDefault();
        const ids = A.TYPES.map((t) => t.id);
        type = ids[(ids.indexOf(type) + (e.shiftKey ? ids.length - 1 : 1)) % ids.length];
        active = input.value.trim() ? 0 : -1;
        render();
      }
    });
    input.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== input && !pop.contains(document.activeElement)) close(); }, 150); });
    // Chọn bằng chuột / chạm: pointerdown giữ tiêu điểm trong ô nhập (không đóng do blur).
    pop.addEventListener('pointerdown', (e) => { e.preventDefault(); });
    pop.addEventListener('click', (e) => {
      const tab = e.target.closest('.ss-tabs button');
      if (tab) {
        type = tab.dataset.type;
        active = input.value.trim() ? 0 : -1;
        render();
        input.focus();
        return;
      }
      const li = e.target.closest('.ss-row');
      if (li) pick(+li.dataset.i);
    });
    window.addEventListener('resize', () => { if (!pop.hidden) place(); });
    window.addEventListener('scroll', () => { if (!pop.hidden) place(); }, true);
    document.addEventListener('pointerdown', (e) => {
      if (!pop.hidden && e.target !== input && !pop.contains(e.target)) close();
    });

    return { open: open, close: close, refresh: () => { list = null; if (!pop.hidden) render(); } };
  }

  VST.SymbolSearch = { attach: attach };
})();
