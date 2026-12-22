// Chú thích nổi kiểu terminal thay cho chú thích mặc định của trình duyệt (thuộc tính title).
// Chỉ chạy trên máy có chuột (hover + con trỏ chính xác); màn cảm ứng giữ nguyên hành vi cũ.
// Cách làm: rê chuột / dùng phím Tab tới phần tử có title → tạm cất title vào data-vst-tip (để trình duyệt
// không hiện chú thích xám mặc định), hiện hộp .vst-tip sau TIP_DELAY ms; rời đi / bấm chuột → trả title lại.
// Code khác đọc el.title khi bấm vẫn đúng vì title được trả lại ngay ở pointerdown.
// Cuối chú thích dạng "(Alt+S)" / "(Ctrl+K)" được vẽ thành phím <kbd>. Phần tử có data-native-tip giữ chú thích gốc.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  const TIP_DELAY = 380;   // ms chờ trước khi hiện
  const WARM_MS = 700;     // vừa đóng một chú thích trong khoảng này thì chú thích kế tiếp hiện ngay
  const GAP = 8;           // khoảng cách tới phần tử (px)
  const KEY_RE = /\s*\(((?:Alt|Ctrl|⌘|Shift|Cmd|Option)(?:\s*\+\s*[^()]+)+|[^()\s]{1,3})\)\s*$/;

  // Tách phần chữ và phím tắt ở cuối (nếu có). Hàm thuần để kiểm thử.
  function parse(text) {
    const s = String(text == null ? '' : text).trim();
    const m = s.match(KEY_RE);
    if (!m || m.index === 0) return { text: s, keys: [] };
    const keys = m[1].split(/\s*\+\s*/).filter(Boolean);
    // "(1)" "(%)"… chỉ coi là phím khi trông như phím: một ký tự/chữ số, hoặc có Alt/Ctrl…
    if (keys.length === 1 && !/^([?/]|F\d{1,2}|Esc|Enter|Tab|Space)$/.test(keys[0])) return { text: s, keys: [] };
    return { text: s.slice(0, m.index).trim(), keys: keys };
  }

  // Vị trí hộp: ưu tiên phía trên, thiếu chỗ thì xuống dưới; canh giữa và kẹp trong cửa sổ. Hàm thuần.
  function place(rect, size, view) {
    const w = size.w, h = size.h;
    let top = rect.top - h - GAP, side = 'top';
    if (top < 4) { top = rect.bottom + GAP; side = 'bottom'; }
    if (side === 'bottom' && top + h > view.h - 4) { top = Math.max(4, view.h - h - 4); }
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(4, Math.min(left, view.w - w - 4));
    return { left: Math.round(left), top: Math.round(top), side: side };
  }

  VST.tips = { parse: parse, place: place };

  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  let box = null, cur = null, timer = 0, lastHide = 0, seq = 0;

  function ensureBox() {
    if (box && box.isConnected) return box;
    box = document.createElement('div');
    box.className = 'vst-tip';
    box.id = 'vst-tip';
    box.setAttribute('role', 'tooltip');
    box.hidden = true;
    (document.body || document.documentElement).appendChild(box);
    return box;
  }

  function stash(el) {
    const t = el.getAttribute('title');
    if (!t || !t.trim()) return null;
    el.setAttribute('data-vst-tip', t);
    el.removeAttribute('title');
    // Phần tử chỉ có biểu tượng (không chữ, không aria-label): giữ tên đọc được cho trình đọc màn hình.
    if (!el.hasAttribute('aria-label') && !(el.textContent || '').trim()) {
      el.setAttribute('aria-label', t);
      el.setAttribute('data-vst-tip-aria', '1');
    }
    return t;
  }

  function restore(el) {
    if (!el) return;
    if (el.getAttribute('data-vst-auto')) { // chú thích tự sinh cho chữ bị cắt "…": không trả title
      el.removeAttribute('data-vst-auto');
      el.removeAttribute('data-vst-tip');
      if (el.getAttribute('aria-describedby') === 'vst-tip') el.removeAttribute('aria-describedby');
      return;
    }
    const t = el.getAttribute('data-vst-tip');
    if (t != null) {
      // Code khác vừa đặt title mới trong lúc rê chuột thì giữ bản mới.
      if (!el.hasAttribute('title')) el.setAttribute('title', t);
      el.removeAttribute('data-vst-tip');
    }
    if (el.getAttribute('data-vst-tip-aria')) { el.removeAttribute('aria-label'); el.removeAttribute('data-vst-tip-aria'); }
    if (el.getAttribute('aria-describedby') === 'vst-tip') el.removeAttribute('aria-describedby');
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function render(text) {
    const p = parse(text);
    let html = '<span class="vst-tip-t">' + esc(p.text) + '</span>';
    if (p.keys.length) html += '<span class="vst-tip-k">' + p.keys.map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</span>';
    return html;
  }

  function show(el) {
    if (cur !== el || !el.isConnected) return;
    const text = el.getAttribute('data-vst-tip');
    if (!text) return;
    const b = ensureBox();
    b.innerHTML = render(text);
    b.hidden = false;
    b.classList.remove('in');
    b.style.left = '0px'; b.style.top = '0px';
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) { hide(); return; }
    const pos = place(r, { w: b.offsetWidth, h: b.offsetHeight }, { w: window.innerWidth, h: window.innerHeight });
    b.style.left = pos.left + 'px';
    b.style.top = pos.top + 'px';
    b.setAttribute('data-side', pos.side);
    if (!el.hasAttribute('aria-describedby')) el.setAttribute('aria-describedby', 'vst-tip');
    void b.offsetWidth;
    b.classList.add('in');
  }

  function hide() {
    clearTimeout(timer);
    if (box && !box.hidden) { box.hidden = true; box.classList.remove('in'); lastHide = Date.now(); }
    if (cur) { restore(cur); cur = null; }
  }

  function target(node) {
    if (!node || node.nodeType !== 1 || !node.closest) return null;
    const el = node.closest('[title], [data-vst-tip]');
    if (!el || el === document.documentElement || el === document.body) return null;
    const tag = el.tagName;
    if (tag === 'IFRAME' || tag === 'OPTION' || tag === 'svg' || tag === 'SVG') return null;
    if (el.closest('[data-native-tip]')) return null;
    return el;
  }

  function begin(el) {
    if (el === cur) return;
    hide();
    if (!stash(el) && !el.hasAttribute('data-vst-tip')) return;
    cur = el;
    const my = ++seq;
    const wait = Date.now() - lastHide < WARM_MS ? 0 : TIP_DELAY;
    timer = setTimeout(() => { if (my === seq) show(el); }, wait);
  }

  // Chữ bị cắt bằng "…" (text-overflow: ellipsis) mà không có title → chú thích hiện đủ chữ.
  function truncated(node) {
    let el = node && node.nodeType === 1 ? node : null;
    for (let i = 0; el && i < 3; i++, el = el.parentElement) {
      if (el === document.body) return null;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
        const cs = getComputedStyle(el);
        if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible') {
          const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
          return text && text.length <= 600 ? { el: el, text: text } : null;
        }
      }
    }
    return null;
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    const el = target(e.target);
    if (!el) {
      if (cur && !cur.contains(e.target)) hide();
      const t = cur ? null : truncated(e.target);
      if (t && !t.el.closest('[data-native-tip], canvas, svg')) {
        t.el.setAttribute('title', t.text);
        t.el.setAttribute('data-vst-auto', '1');
        begin(t.el);
      }
      return;
    }
    begin(el);
  }, true);

  document.addEventListener('pointerout', (e) => {
    if (!cur || e.pointerType !== 'mouse') return;
    const to = e.relatedTarget;
    if (to && cur.contains(to)) return;
    hide();
  }, true);

  document.addEventListener('focusin', (e) => {
    if (!fine.matches) return;
    const el = target(e.target);
    if (!el || el !== e.target) return;
    let vis = false;
    try { vis = el.matches(':focus-visible'); } catch (_) { vis = false; }
    if (vis) begin(el);
  }, true);
  document.addEventListener('focusout', (e) => { if (cur && e.target === cur) hide(); }, true);

  // Bấm / gõ phím / cuộn / rời trang: đóng ngay và trả title (code đọc el.title khi bấm vẫn đúng).
  // Sau cú bấm, nếu chuột vẫn nằm trên phần tử thì cất title lại (không hiện) để chú thích xám không bật lên.
  let pressed = null;
  document.addEventListener('pointerdown', () => { pressed = cur; hide(); }, true);
  window.addEventListener('click', () => {
    const el = pressed; pressed = null;
    if (!el) return;
    setTimeout(() => {
      let over = false;
      try { over = el.isConnected && el.matches(':hover'); } catch (_) { over = false; }
      if (over && !cur && stash(el)) cur = el;
    }, 0);
  });
  document.addEventListener('keydown', (e) => { if (cur && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) hide(); }, true);
  window.addEventListener('scroll', () => { if (cur) hide(); }, true);
  window.addEventListener('blur', hide);
  window.addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
})();
