// Kiểm thử hàm thuần của js/shell-watch.js (danh mục theo dõi nổi): node tests/shell-watch.test.js
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'js', 'shell-watch.js'));
const W = window.VST.shellWatch;
let fail = 0;
function eq(a, b, msg) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { fail++; console.error('✗', msg, '\n  được:', JSON.stringify(a), '\n  cần:', JSON.stringify(b)); } else console.log('✓', msg);
}
eq(W.clean(['hpg', 'HPG', ' fpt ', 'x', 'VN30F1M', 'A-B']), ['HPG', 'FPT', 'VN30F1M'], 'dọn danh mục');
eq(W.clean(null), [], 'không có danh mục');
eq(W.clean(Array.from({ length: 120 }, (_, i) => 'M' + String(i).padStart(3, '0'))).length, 100, 'tối đa 100 mã');
eq(W.rows(['HPG', 'FPT'], { HPG: { price: 27.5, chg: 0.5, pct: 1.85 } }),
  [{ symbol: 'HPG', price: 27.5, chg: 0.5, pct: 1.85 }, { symbol: 'FPT', price: null, chg: null, pct: null }], 'dòng theo thứ tự, mã chưa có giá để trống');
eq(W.add(['FPT'], 'hpg'), { list: ['HPG', 'FPT'], error: null }, 'thêm mã lên đầu');
eq(W.add(['HPG'], 'HPG').error, 'HPG đã có trong danh mục.', 'mã đã có');
eq(W.add([], 'A-B').error, 'Mã không hợp lệ.', 'mã sai');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
