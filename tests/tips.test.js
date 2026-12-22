// Kiểm thử hàm thuần của js/tips.js (chú thích nổi): node tests/tips.test.js
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'js', 'tips.js'));
const T = window.VST.tips;
let fail = 0;
function eq(a, b, msg) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { fail++; console.error('✗', msg, '\n  được:', JSON.stringify(a), '\n  cần:', JSON.stringify(b)); } else console.log('✓', msg);
}
eq(T.parse('Chụp ảnh (Alt+S)'), { text: 'Chụp ảnh', keys: ['Alt', 'S'] }, 'phím tắt Alt+S');
eq(T.parse('Tìm nhanh (Ctrl + K)'), { text: 'Tìm nhanh', keys: ['Ctrl', 'K'] }, 'phím tắt có khoảng trắng');
eq(T.parse('Bảng phím tắt (?)'), { text: 'Bảng phím tắt', keys: ['?'] }, 'một phím');
eq(T.parse('Tỷ trọng (%)'), { text: 'Tỷ trọng (%)', keys: [] }, 'ngoặc không phải phím');
eq(T.parse('Giá (nghìn đồng)'), { text: 'Giá (nghìn đồng)', keys: [] }, 'ngoặc chữ thường');
eq(T.parse('(Alt+S)'), { text: '(Alt+S)', keys: [] }, 'chỉ có phím thì giữ nguyên');
eq(T.parse('Quý (4)'), { text: 'Quý (4)', keys: [] }, 'số trong ngoặc không phải phím');
eq(T.parse(null), { text: '', keys: [] }, 'rỗng');
const view = { w: 1000, h: 800 };
eq(T.place({ left: 100, top: 300, width: 40, bottom: 330 }, { w: 120, h: 30 }, view), { left: 60, top: 262, side: 'top' }, 'đặt phía trên, canh giữa');
eq(T.place({ left: 100, top: 10, width: 40, bottom: 40 }, { w: 120, h: 30 }, view), { left: 60, top: 48, side: 'bottom' }, 'thiếu chỗ phía trên → xuống dưới');
eq(T.place({ left: 0, top: 300, width: 20, bottom: 320 }, { w: 200, h: 30 }, view), { left: 4, top: 262, side: 'top' }, 'kẹp mép trái');
eq(T.place({ left: 980, top: 300, width: 20, bottom: 320 }, { w: 200, h: 30 }, view), { left: 796, top: 262, side: 'top' }, 'kẹp mép phải');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
