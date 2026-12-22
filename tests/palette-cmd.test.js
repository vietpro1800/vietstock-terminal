// Kiểm thử lệnh trong ô tìm nhanh (js/palette.js, src.commands): node tests/palette-cmd.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'palette.js'));
const P = globalThis.VST.palette;
let fail = 0;
function eq(a, b, msg) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { fail++; console.error('✗', msg, '\n  được:', JSON.stringify(a), '\n  cần:', JSON.stringify(b)); } else console.log('✓', msg);
}
const commands = [
  { id: 'theme:dark', label: 'Giao diện tối', words: 'theme dark' },
  { id: 'theme:light', label: 'Giao diện sáng', words: 'theme light' },
  { id: 'density:compact', label: 'Mật độ Gọn', words: 'density compact' },
  { id: 'fullscreen', label: 'Toàn màn hình', words: 'fullscreen' },
];
const pages = [{ id: 'overview', label: 'Tổng quan' }, { id: 'scan', label: 'Lọc mã' }];
const ids = (r) => r.map((x) => x.kind + ':' + x.id);
eq(ids(P.search('>', { commands, pages })), ['cmd:theme:dark', 'cmd:theme:light', 'cmd:density:compact', 'cmd:fullscreen'], '">" = mọi lệnh');
eq(ids(P.search('> sang', { commands, pages })), ['cmd:theme:light'], '">" + từ khóa không dấu');
eq(ids(P.search('gon', { commands, pages })), ['cmd:density:compact'], 'gõ chữ thấy lệnh');
eq(ids(P.search('', { commands, pages })), ['page:overview', 'page:scan'], 'ô trống chỉ trang');
eq(P.search('g', { commands, pages }).filter((x) => x.kind === 'cmd'), [], 'một chữ không hiện lệnh');
eq(P.search('>dark', { commands }).map((x) => x.cmd), ['theme:dark'], 'từ khóa tiếng Anh');
eq(ids(P.search('loc', { commands, pages })), ['page:scan'], 'trang vẫn tìm như cũ');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
