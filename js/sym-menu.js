// Menu chuột phải trên mã (máy tính): bấm chuột phải (hoặc phím menu trên bàn phím) vào phần tử có data-sym / data-symbol
// → menu nhỏ: Đồ thị kỹ thuật, Tổng quan mã, Phân tích hội chẩn, Thêm vào danh mục theo dõi, Sao chép mã.
// Giữ Shift khi bấm chuột phải để mở menu gốc của trình duyệt. Trang Coin bỏ qua (mã coin cần đổi sang cặp giao dịch).
// Danh mục theo dõi: localStorage 'vst.board.v1' = { list } (chung với Đồ thị kỹ thuật, js/board.js).
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const SYM_RE = /^[A-Z0-9]{2,12}$/;
  const WL_KEY = 'vst.board.v1', WL_MAX = 50, WL_RE = /^[A-Z0-9]{2,10}$/;

  // Danh sách mục cho một mã theo thị trường của trang. Hàm thuần để kiểm thử.
  function items(sym, market) {
    const s = String(sym || '').trim().toUpperCase();
    if (!SYM_RE.test(s) || market === 'cr') return [];
    const q = encodeURIComponent(s);
    const out = [{ id: 'chart', label: 'Mở Đồ thị kỹ thuật', url: 'dashboard.html?symbol=' + q }];
    if (market === 'us') out.push({ id: 'overview', label: 'Tổng quan mã', url: 'us.html?symbol=' + q });
    else if (market !== 'fx') {
      out.push({ id: 'overview', label: 'Tổng quan mã', url: 'overview.html?symbol=' + q });
      out.push({ id: 'analysis', label: 'Phân tích hội chẩn', url: 'dashboard.html?symbol=' + q + '&tab=analysis' });
      if (WL_RE.test(s)) out.push({ id: 'watch', label: 'Thêm vào danh mục theo dõi' });
    }
    out.push({ id: 'copy', label: 'Sao chép mã ' + s });
    return out;
  }

  // Thêm mã lên đầu danh mục; trả { list, msg }. Hàm thuần.
  function addWatch(list, sym) {
    const s = String(sym || '').toUpperCase();
    const cur = (Array.isArray(list) ? list : []).map((x) => String(x || '').toUpperCase()).filter((x, i, a) => WL_RE.test(x) && a.indexOf(x) === i);
    if (cur.indexOf(s) >= 0) return { list: cur, msg: s + ' đã có trong danh mục theo dõi.' };
    if (cur.length >= WL_MAX) return { list: cur, msg: 'Danh mục theo dõi tối đa ' + WL_MAX + ' mã.' };
    return { list: [s].concat(cur), msg: 'Đã thêm ' + s + ' vào danh mục theo dõi.' };
  }

  VST.symMenu = { items: items, addWatch: addWatch };
  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  let menu = null, back = null, toastTimer = 0;

  function market() { return (document.documentElement.getAttribute('data-market') || 'vn').toLowerCase(); }
  function symOf(el) { return el.getAttribute('data-sym') || el.getAttribute('data-symbol') || ''; }

  function toast(text) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function close(refocus) {
    if (!menu) return;
    menu.remove();
    menu = null;
    if (refocus && back && back.focus) { try { back.focus(); } catch (e) { /* bỏ qua */ } }
    back = null;
  }

  function run(it, sym) {
    close(false);
    if (it.url) {
      if (VST.nav && VST.nav.open) VST.nav.open(it.url); else window.location.href = it.url;
    } else if (it.id === 'copy') {
      const done = () => toast('Đã sao chép ' + sym + '.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(sym).then(done, () => toast('Không sao chép được.'));
      else toast('Trình duyệt không cho sao chép.');
    } else if (it.id === 'watch') {
      let saved = null;
      try { const v = JSON.parse(localStorage.getItem(WL_KEY)); saved = v && Array.isArray(v.list) ? v.list : null; } catch (e) { saved = null; }
      const def = (VST.config && VST.config.boardSymbols) || [];
      const r = addWatch(saved || def, sym);
      try { localStorage.setItem(WL_KEY, JSON.stringify({ list: r.list })); } catch (e) { toast('Không lưu được danh mục (bộ nhớ trình duyệt đầy).'); return; }
      toast(r.msg);
    }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function open(el, x, y) {
    const sym = String(symOf(el)).trim().toUpperCase();
    const list = items(sym, market());
    if (!list.length) return false;
    close(false);
    back = el;
    menu = document.createElement('div');
    menu.className = 'sym-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Mã ' + sym);
    menu.innerHTML = '<div class="sym-menu-h">' + esc(VST.assets && VST.assets.display ? VST.assets.display(sym) : sym) + '</div>' +
      list.map((it, i) => '<button type="button" role="menuitem" data-i="' + i + '" tabindex="-1">' + esc(it.label) + '</button>').join('');
    document.body.appendChild(menu);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) run(list[Number(b.getAttribute('data-i'))], sym);
    });
    menu.addEventListener('keydown', (e) => {
      const btns = Array.prototype.slice.call(menu.querySelectorAll('[data-i]'));
      const k = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = btns.length;
        btns[(k + (e.key === 'ArrowDown' ? 1 : n - 1) + n) % n].focus();
      } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
    });
    const first = menu.querySelector('[data-i]');
    if (first) first.focus({ preventScroll: true });
    return true;
  }

  document.addEventListener('contextmenu', (e) => {
    if (e.shiftKey || !fine.matches) return;
    const el = e.target && e.target.closest ? e.target.closest('[data-sym], [data-symbol]') : null;
    if (!el || el.closest('input, textarea, [contenteditable="true"]')) return;
    let x = e.clientX, y = e.clientY;
    if (!x && !y) { const r = el.getBoundingClientRect(); x = r.left + 8; y = r.bottom + 2; } // mở bằng phím menu
    if (open(el, x, y)) e.preventDefault();
  });
  // Bảng có dòng bấm được (tr[tabindex]): mũi tên lên / xuống chuyển dòng đang chọn, Home / End về đầu / cuối.
  document.addEventListener('keydown', (e) => {
    if (menu || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    const tr = document.activeElement;
    if (!tr || tr.tagName !== 'TR' || !tr.hasAttribute('tabindex')) return;
    const k = e.key;
    if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return;
    const rows = Array.prototype.filter.call(tr.parentNode.children, (r) => r.tagName === 'TR' && r.hasAttribute('tabindex') && r.offsetParent !== null);
    const i = rows.indexOf(tr);
    const j = k === 'Home' ? 0 : k === 'End' ? rows.length - 1 : i + (k === 'ArrowDown' ? 1 : -1);
    if (i < 0 || j < 0 || j >= rows.length || j === i) return;
    e.preventDefault();
    rows[j].focus();
    if (rows[j].scrollIntoView) rows[j].scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) close(false); }, true);
  window.addEventListener('scroll', () => close(false), true);
  window.addEventListener('blur', () => close(false));
  window.addEventListener('resize', () => close(false));
})();
