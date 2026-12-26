// Nút "?" giải thích nhanh từng khối của trang (Forex & Vàng, Crypto, Nổi bật phiên ở Tổng quan).
// VST.helpTips.mount({ 'id tiêu đề h2': 'lời giải thích', ... }): thêm nút "?" ngay sau tiêu đề; bấm → hiện / ẩn đoạn giải thích
// ngay dưới hàng tiêu đề (lớp CSS tiền tố `hlp-`). Chỉ chữ thuần (gán textContent), không HTML.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});

  // Phần tử đứng ngay sau hàng tiêu đề: nếu h2 nằm trong một hàng đầu (div chứa h2) thì chèn sau hàng đó, không thì sau h2.
  function anchorOf(h) {
    const p = h.parentElement;
    return p && p.tagName === 'DIV' && p.children.length > 1 ? p : h;
  }

  function mount(map) {
    if (typeof document === 'undefined' || !map) return 0;
    let n = 0;
    Object.keys(map).forEach(function (id) {
      const h = document.getElementById(id);
      if (!h || h.querySelector('.hlp-btn')) return;
      const tipId = id + '-help';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hlp-btn';
      btn.textContent = '?';
      btn.setAttribute('aria-label', 'Giải thích: ' + h.textContent.trim());
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', tipId);
      const tip = document.createElement('p');
      tip.id = tipId;
      tip.className = 'hlp-tip';
      tip.hidden = true;
      tip.textContent = map[id];
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        tip.hidden = !tip.hidden;
        btn.setAttribute('aria-expanded', String(!tip.hidden));
      });
      h.appendChild(btn);
      const a = anchorOf(h);
      a.parentNode.insertBefore(tip, a.nextSibling);
      n++;
    });
    return n;
  }

  VST.helpTips = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
