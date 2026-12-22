// Kiểm thử chọn phần tử hiện bong bóng lời giải thích khi chạm (VST.touchTipTarget trong js/auth.js): node tests/touch-tips.test.js
const path = require('path');
globalThis.window = globalThis;
globalThis.top = globalThis;
globalThis.location = { href: 'https://example.github.io/app/index.html' };
globalThis.document = { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, addEventListener() {}, readyState: 'complete' };
globalThis.VST = { config: { supabase: { url: '', publishableKey: '' } } };
require(path.join(__dirname, '..', 'js', 'auth.js'));
const pick = globalThis.VST.touchTipTarget;

// Phần tử giả: tag, title, cha; closest(sel) hỗ trợ '[title]' và danh sách thẻ tương tác.
function el(tag, title, parent, attrs) {
  const node = { tag: tag, parent: parent || null, attrs: Object.assign({}, attrs || {}) };
  if (title != null) node.attrs.title = title;
  node.getAttribute = function (k) { return k in node.attrs ? node.attrs[k] : null; };
  node.closest = function (sel) {
    const parts = sel.split(',').map((s) => s.trim());
    for (let n = node; n; n = n.parent) {
      for (const p of parts) {
        if (p === '[title]' && 'title' in n.attrs) return n;
        if (p === n.tag) return n;
        if (p === '[role="button"]' && n.attrs.role === 'button') return n;
      }
    }
    return null;
  };
  return node;
}

let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

test('chữ có title → hiện', function () {
  const s = el('span', 'Ngày phân phối');
  eq(pick(s), s);
});
test('phần tử con của ô có title → lấy ô cha', function () {
  const li = el('li', 'Giải thích');
  const b = el('b', null, li);
  eq(pick(b), li);
});
test('nút, link, ô nhập có title → bỏ qua (chạm là bấm)', function () {
  eq(pick(el('button', 'Chụp ảnh')), null);
  eq(pick(el('a', 'Mở trang')), null);
  eq(pick(el('input', 'Mã')), null);
  eq(pick(el('div', 'Thẻ', null, { role: 'button' })), null);
});
test('chữ trong nút → bỏ qua', function () {
  const btn = el('button', 'Cài đặt');
  eq(pick(el('span', null, btn)), null);
});
test('title rỗng hoặc không có title → bỏ qua', function () {
  eq(pick(el('span', '   ')), null);
  eq(pick(el('span', null)), null);
  eq(pick(null), null);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
