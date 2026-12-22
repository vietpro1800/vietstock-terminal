// Phóng to một khung ra cả màn hình (máy tính có chuột, từ 900px): nhấn đúp vào tiêu đề h2 của một .panel
// → khung nổi phủ vùng trang (lớp .pane-maxed), chỗ cũ giữ bằng phần tử giữ chỗ .pane-ph cùng kích thước / vị trí lưới
// để các khung khác không xô lệch. Nhấn đúp lần nữa, Esc hoặc nút "Thu nhỏ" → trả về như cũ.
// Sau mỗi lần đổi phát sự kiện resize để biểu đồ (canvas / SVG) đo lại. Không áp cho Đồ thị kỹ thuật (body.fa),
// trang đăng nhập, hộp thoại; khung có data-no-max cũng bỏ qua.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return;
  const desk = window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
  const HINT = 'Nhấn đúp để phóng to khung này';

  let cur = null; // { panel, ph, btn, scroll }

  function panelOf(h) {
    if (!h || !h.closest) return null;
    if (h.closest('button, a, input, select, textarea, label, [contenteditable="true"], dialog, [role="dialog"]')) return null;
    const p = h.closest('.panel');
    if (!p || p.hasAttribute('data-no-max') || p.closest('[data-no-max]')) return null;
    const body = document.body;
    if (!body || body.classList.contains('fa') || body.classList.contains('auth-page')) return null;
    // Chỉ tiêu đề chính của khung: h2 đầu tiên thuộc trực tiếp khung này (không phải khung con lồng bên trong).
    const first = p.querySelector('h2');
    return first === h ? p : null;
  }

  function fire() {
    try { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 30); } catch (e) { /* bỏ qua */ }
  }

  function open(p) {
    if (cur) close();
    const cs = getComputedStyle(p);
    const r = p.getBoundingClientRect();
    const ph = document.createElement('div');
    ph.className = 'pane-ph';
    ph.setAttribute('aria-hidden', 'true');
    ['gridColumnStart', 'gridColumnEnd', 'gridRowStart', 'gridRowEnd', 'order', 'flex', 'alignSelf', 'justifySelf'].forEach(function (k) {
      if (cs[k]) ph.style[k] = cs[k];
    });
    ph.style.width = r.width + 'px';
    ph.style.height = r.height + 'px';
    ph.style.marginTop = cs.marginTop; ph.style.marginBottom = cs.marginBottom;
    p.parentNode.insertBefore(ph, p);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pane-max-x';
    btn.title = 'Thu nhỏ khung (Esc)';
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg><span>Thu nhỏ</span>';
    btn.addEventListener('click', close);
    p.appendChild(btn);
    cur = { panel: p, ph: ph, btn: btn, scroll: p.scrollTop };
    p.classList.add('pane-maxed');
    document.documentElement.classList.add('pane-has-max');
    p.setAttribute('aria-modal', 'false');
    fire();
  }

  function close() {
    if (!cur) return;
    const c = cur; cur = null;
    c.panel.classList.remove('pane-maxed');
    c.panel.removeAttribute('aria-modal');
    document.documentElement.classList.remove('pane-has-max');
    if (c.btn.parentNode) c.btn.parentNode.removeChild(c.btn);
    if (c.ph.parentNode) c.ph.parentNode.removeChild(c.ph);
    c.panel.scrollTop = c.scroll;
    fire();
  }

  document.addEventListener('dblclick', function (e) {
    if (!desk.matches) return;
    const h = e.target && e.target.closest ? e.target.closest('h2') : null;
    const p = panelOf(h);
    if (!p) return;
    e.preventDefault();
    try { const sel = window.getSelection(); if (sel) sel.removeAllRanges(); } catch (err) { /* bỏ qua */ }
    if (cur && cur.panel === p) close(); else open(p);
  });

  // Gợi ý khi rê chuột vào tiêu đề (chú thích nổi js/tips.js đọc title).
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType !== 'mouse' || !desk.matches) return;
    const h = e.target && e.target.closest ? e.target.closest('h2') : null;
    if (!h || h.hasAttribute('title') || h.hasAttribute('data-vst-tip') || h.hasAttribute('data-pane-hint')) return;
    const p = panelOf(h);
    if (!p) return;
    h.setAttribute('data-pane-hint', '1');
    h.setAttribute('title', HINT);
  }, true);

  document.addEventListener('keydown', function (e) {
    if (cur && e.key === 'Escape' && !e.defaultPrevented) {
      // Hộp thoại / menu đang mở trong trang thì để nó đóng trước.
      const open = document.querySelector('dialog[open], [role="dialog"]:not([hidden])');
      if (open && !cur.panel.contains(open)) return;
      close();
    }
  });
  if (desk.addEventListener) desk.addEventListener('change', function () { if (!desk.matches) close(); });
  window.addEventListener('pagehide', close);

  VST.paneMax = { open: open, close: close, current: function () { return cur ? cur.panel : null; } };
})();
