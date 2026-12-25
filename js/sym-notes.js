// Ghi chú riêng cho từng mã (lý do theo dõi, kế hoạch…), chỉ lưu trên trình duyệt này: localStorage 'vst.symnotes.v1' = { MÃ: { text, at } }.
// Cùng kho với mục "Ghi chú cho mã…" của menu chuột phải (js/sym-menu.js, có sẵn từ trước, tự hiện ghi chú ở thẻ xem nhanh).
// Sửa thêm được ở Tổng quan mã; hiện ở hộp chi tiết Bảng giá và hộp báo giá của Đồ thị kỹ thuật.
// VST.symNotes: get(mã) → chuỗi | '', set(mã, chữ) (rỗng = xóa), all(), onChange(fn), clean(obj) (hàm thuần, chạy được trong Node).
window.VST = window.VST || {};
(function () {
  'use strict';
  const KEY = 'vst.symnotes.v1', MAX_LEN = 500, MAX_N = 300;
  const subs = [];
  // Giữ mã hợp lệ và chữ không rỗng, cắt MAX_LEN ký tự, tối đa MAX_N mã mới nhất. Hàm thuần.
  function clean(o) {
    const out = {};
    Object.keys(o && typeof o === 'object' ? o : {}).filter(function (s) { return /^[A-Z0-9]{2,12}$/.test(s) && o[s] && String(o[s].text || '').trim(); })
      .sort(function (a, b) { return (+o[b].at || 0) - (+o[a].at || 0); }).slice(0, MAX_N)
      .forEach(function (s) { out[s] = { text: String(o[s].text).trim().slice(0, MAX_LEN), at: +o[s].at || 0 }; });
    return out;
  }
  function all() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return {}; } }
  function get(sym) { const n = all()[String(sym || '').toUpperCase()]; return n ? n.text : ''; }
  function set(sym, text) {
    const o = all(), s = String(sym || '').toUpperCase(), t = String(text || '').trim().slice(0, MAX_LEN);
    if (!/^[A-Z0-9]{2,12}$/.test(s)) return;
    if (t) o[s] = { text: t, at: Date.now() }; else delete o[s];
    try { localStorage.setItem(KEY, JSON.stringify(clean(o))); } catch (e) { /* đầy bộ nhớ */ }
    subs.forEach(function (fn) { try { fn(s); } catch (e) { /* bỏ qua */ } });
  }
  function onChange(fn) { subs.push(fn); }
  if (typeof window.addEventListener === 'function') window.addEventListener('storage', function (e) { if (e.key === KEY) subs.forEach(function (fn) { try { fn(null); } catch (x) { /* bỏ qua */ } }); });
  VST.symNotes = { KEY: KEY, MAX_LEN: MAX_LEN, get: get, set: set, all: all, onChange: onChange, clean: clean };
})();
