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
const rec = [{ kind: 'symbol', id: 'HPG', label: 'HPG', hint: 'Đồ thị kỹ thuật', url: 'dashboard.html?symbol=HPG' }, { kind: 'page', id: 'scan', label: 'Lọc mã', url: 'scan.html' }];
eq(ids(P.search('', { commands, pages, recent: rec })), ['symbol:HPG', 'page:scan', 'page:overview'], 'ô trống: gần đây trước, trang không lặp');
eq(P.search('', { pages, recent: rec })[0].recent, true, 'đánh dấu gần đây');
let L = P.remember([], { kind: 'symbol', id: 'HPG', label: 'HPG', url: 'u1' });
L = P.remember(L, { kind: 'page', id: 'scan', label: 'Lọc mã', url: 'u2' });
L = P.remember(L, { kind: 'symbol', id: 'HPG', label: 'HPG', url: 'u1' });
eq(L.map((x) => x.url), ['u1', 'u2'], 'gần đây: mới nhất đầu, bỏ trùng');
eq(P.remember(L, { kind: 'cmd', id: 'x', label: 'x' }).length, 2, 'lệnh không ghi');
const notes = { HPG: { text: 'Chờ vùng 25, theo dõi KQKD quý 4' }, FPT: { text: 'nắm giữ dài hạn' } };
eq(P.search('quy 4', { pages: [], notes }).map((x) => x.kind + ':' + x.id), ['note:HPG'], 'tìm trong ghi chú (không dấu)');
eq(P.search('dai han', { pages: [], notes })[0].url, 'dashboard.html?symbol=FPT', 'ghi chú mở đồ thị mã');
const names = { HPG: 'Tập đoàn Hòa Phát', HPX: 'Hải Phát Invest', VCB: 'Vietcombank', HSG: 'Tôn Hoa Sen' };
eq(P.search('hoa phat', { pages: [], names }).map((x) => x.kind + ':' + x.id), ['symbol:HPG'], 'tìm mã theo tên công ty (không dấu)');
eq(P.search('hoa', { pages: [], names }).map((x) => x.id), ['HPG', 'HSG'], 'khớp đầu từ của tên');
eq(P.search('vietcom', { pages: [], names })[0].hint, 'Vietcombank', 'gợi ý là tên công ty');
eq(P.search('HPG', { pages: [], symbols: ['HPG'], names }).filter((x) => x.id === 'HPG' && x.hint === 'Tập đoàn Hòa Phát').length, 0, 'mã đã khớp theo mã thì không lặp theo tên');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
