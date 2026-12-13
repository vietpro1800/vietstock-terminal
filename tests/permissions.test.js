// Kiểm thử quyền từng mục phía trình duyệt (VST.auth.canOpen / allowedPages trong js/auth.js): node tests/permissions.test.js
// Quyền thật do RLS (public.has_page trong supabase/schema.sql) và edge function kiểm; đây chỉ là phần ẩn/hiện.
const path = require('path');
globalThis.window = globalThis;
globalThis.top = globalThis;
globalThis.location = { href: 'https://example.github.io/app/index.html' };
globalThis.document = { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, addEventListener() {} };
globalThis.VST = { config: { supabase: { url: '', publishableKey: '' } } };
require(path.join(__dirname, '..', 'js', 'auth.js'));
const auth = globalThis.VST.auth;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

const user = { role: 'user', status: 'active', pages: ['overview', 'paper'] };
const admin = { role: 'admin', status: 'active', pages: [] };

test('người dùng chỉ mở được mục được cấp', function () {
  eq(auth.canOpen(user, 'overview'), true);
  eq(auth.canOpen(user, 'paper'), true);
  eq(auth.canOpen(user, 'dashboard'), false);
  eq(auth.canOpen(user, 'admin'), false, 'trang quản trị');
});

test('trang quản trị không mở được dù pages có "admin"', function () {
  eq(auth.canOpen({ role: 'user', pages: ['admin'] }, 'admin'), false);
});

test('admin mở mọi mục kể cả khi pages rỗng', function () {
  auth.PAGES.forEach((p) => eq(auth.canOpen(admin, p.id), true, p.id));
});

test('không có hồ sơ hoặc thiếu pages → không mở gì', function () {
  eq(auth.canOpen(null, 'overview'), false);
  eq(auth.canOpen({ role: 'user' }, 'overview'), false);
  eq(auth.allowedPages({ role: 'user', pages: [] }).length, 0);
});

test('allowedPages giữ thứ tự thanh điều hướng', function () {
  eq(auth.allowedPages({ role: 'user', pages: ['paper', 'overview'] }).map((p) => p.id).join(','), 'overview,paper');
  eq(auth.allowedPages(admin).length, auth.PAGES.length);
});

test('id trang khớp danh sách cấp sẵn trong supabase/schema.sql', function () {
  const sql = require('fs').readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8');
  const m = /update public\.profiles\s+set pages = array\[([^\]]+)\]/.exec(sql);
  if (!m) throw new Error('không thấy câu cấp quyền ban đầu');
  const ids = m[1].replace(/['\s]/g, '').split(',');
  eq(ids.join(','), auth.PAGES.filter((p) => !p.admin).map((p) => p.id).join(','));
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
