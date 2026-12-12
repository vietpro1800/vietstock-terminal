// Sửa trực tiếp báo cáo phân tích (lớp phủ "Đánh giá chi tiết" ở Xếp hạng cơ bản).
// Mỗi khối chữ của báo cáo (ô bảng, đoạn, ý, tiêu đề, nhãn…) được gắn contenteditable: rê chuột thấy viền đứt,
// bấm vào là sửa ngay. Biểu đồ SVG và ảnh không sửa. Bản sửa nằm trong DOM của báo cáo nên "Xuất PDF" và
// "Xuất Word" tự lấy theo. Không lưu đi đâu (đóng báo cáo / mở báo cáo khác là về bản tự động).
//   VST.reportEdit.targets(root)  → danh sách phần tử được sửa (hàm thuần trên cây nút, kiểm thử được bằng node)
//   VST.reportEdit.enable(root, { onInput }) → gắn thuộc tính sửa + xử lý phím/dán; trả số khối sửa được
//   VST.reportEdit.cleanHtml(root) → outerHTML bản sao đã bỏ thuộc tính sửa (để in)
(function () {
  const VST = (window.VST = window.VST || {});
  const ATTR = 'data-rp-edit';
  const SKIP = { SVG: 1, IMG: 1, SCRIPT: 1, STYLE: 1, CANVAS: 1, BR: 1, HR: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, BUTTON: 1 };

  function tagOf(n) { return String(n.tagName || n.nodeName || '').toUpperCase(); }
  function hasOwnText(el) {
    const kids = el.childNodes || [];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k.nodeType === 3 && /\S/.test(k.nodeValue || k.textContent || '')) return true;
    }
    return false;
  }
  function hasSkipped(el) {
    const kids = el.childNodes || [];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k.nodeType !== 1) continue;
      const t = tagOf(k);
      if (t === 'SVG' || t === 'IMG' || t === 'CANVAS' || hasSkipped(k)) return true;
    }
    return false;
  }
  // Chọn khối sửa: phần tử ngoài cùng có chữ trực tiếp (không đi sâu vào trong nó, các thẻ con như <b> sửa cùng khối).
  // Khối chứa biểu đồ/ảnh thì không gắn (tránh xóa nhầm biểu đồ), đi tiếp vào các phần tử con.
  function targets(root) {
    const out = [];
    (function walk(el) {
      const kids = el.childNodes || [];
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (k.nodeType !== 1 || SKIP[tagOf(k)]) continue;
        if (hasOwnText(k) && !hasSkipped(k)) out.push(k);
        else walk(k);
      }
    })(root);
    return out;
  }

  function insert(cmd, val) {
    try { return document.execCommand(cmd, false, val); } catch (e) { return false; }
  }
  function onKey(e) {
    const el = e.target && e.target.closest ? e.target.closest('[' + ATTR + ']') : null;
    if (!el) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); el.blur(); return; }
    // Enter = xuống dòng trong cùng khối (<br>), không tạo <div> mới làm vỡ bảng/bố cục.
    if (e.key === 'Enter' && !e.isComposing) { if (insert('insertLineBreak')) e.preventDefault(); }
  }
  // Dán chỉ lấy chữ thuần (không mang theo màu/phông của nguồn dán).
  function onPaste(e) {
    const el = e.target && e.target.closest ? e.target.closest('[' + ATTR + ']') : null;
    if (!el || !e.clipboardData) return;
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    if (!insert('insertText', text)) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      r.deleteContents();
      r.insertNode(document.createTextNode(text));
      r.collapse(false);
    }
  }

  function enable(root, opts) {
    const o = opts || {};
    const list = targets(root);
    list.forEach(function (el) {
      el.setAttribute(ATTR, '');
      el.setAttribute('contenteditable', 'true');
      el.setAttribute('spellcheck', 'false');
    });
    if (!root.__rpEdit) {
      root.__rpEdit = true;
      root.addEventListener('keydown', onKey, true);
      root.addEventListener('paste', onPaste);
      root.addEventListener('input', function (e) { if (o.onInput) o.onInput(e); });
    }
    return list.length;
  }

  function strip(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[' + ATTR + ']'), function (el) {
      el.removeAttribute(ATTR);
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
    });
    return root;
  }
  function cleanHtml(root) { return strip(root.cloneNode(true)).outerHTML; }

  VST.reportEdit = { targets: targets, enable: enable, strip: strip, cleanHtml: cleanHtml, ATTR: ATTR };
})();
