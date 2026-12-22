// Kiểm thử hàm thuần của js/sym-menu.js (menu chuột phải trên mã): node tests/sym-menu.test.js
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'js', 'sym-menu.js'));
const M = window.VST.symMenu;
let fail = 0;
function eq(a, b, msg) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { fail++; console.error('✗', msg, '\n  được:', JSON.stringify(a), '\n  cần:', JSON.stringify(b)); } else console.log('✓', msg);
}
const ids = (l) => l.map((x) => x.id);
eq(ids(M.items('hpg', 'vn')), ['chart', 'overview', 'analysis', 'watch', 'copy'], 'cổ phiếu VN đủ mục');
eq(M.items('HPG', 'vn')[1].url, 'overview.html?symbol=HPG', 'link tổng quan VN');
eq(M.items('HPG', 'vn')[2].url, 'dashboard.html?symbol=HPG&tab=analysis', 'link hội chẩn');
eq(ids(M.items('AAPL', 'us')), ['chart', 'overview', 'copy'], 'cổ phiếu Mỹ');
eq(M.items('AAPL', 'us')[1].url, 'us.html?symbol=AAPL', 'link tổng quan Mỹ');
eq(ids(M.items('EURUSD', 'fx')), ['chart', 'copy'], 'cặp tiền');
eq(M.items('BTC', 'cr'), [], 'trang Coin bỏ qua');
eq(M.items('', 'vn'), [], 'mã rỗng');
eq(M.items('A B', 'vn'), [], 'mã sai');
eq(ids(M.items('VN30F1M', 'vn')), ['chart', 'overview', 'analysis', 'watch', 'copy'], 'phái sinh vẫn có danh mục');
eq(M.addWatch(['FPT', 'VNM'], 'hpg'), { list: ['HPG', 'FPT', 'VNM'], msg: 'Đã thêm HPG vào danh mục theo dõi.' }, 'thêm lên đầu');
eq(M.addWatch(['FPT', 'HPG'], 'HPG').msg, 'HPG đã có trong danh mục theo dõi.', 'đã có');
eq(M.addWatch(Array.from({ length: 50 }, (_, i) => 'M' + String(i).padStart(2, '0')), 'HPG').msg, 'Danh mục theo dõi tối đa 50 mã.', 'đầy');
eq(M.addWatch(null, 'HPG').list, ['HPG'], 'danh mục trống');
const day = 86400;
const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ time: 1700000000 + i * day, close: f(i), volume: i === n - 1 ? 300 : 100 }));
const sm = M.summary(mk(70, (i) => 10 + i * 0.1));
eq([sm.close.toFixed(1), sm.chg.toFixed(1), sm.pct.toFixed(2), sm.volRatio], ['16.9', '0.1', '0.60', 3], 'tóm tắt: giá, thay đổi, KL/TB20');
eq(sm.m1.toFixed(2), ((16.9 / (10 + 48 * 0.1) - 1) * 100).toFixed(2), 'tóm tắt: % 1 tháng (21 phiên)');
eq(sm.closes.length, 63, 'đường giá 3 tháng');
eq(M.summary([]), null, 'không có nến');
eq(M.summary(mk(1, () => 5)).chg, null, 'một nến: không có thay đổi');
eq(M.spark([1, 2, 3], 100, 20), 'M0.0 18.0 L50.0 10.0 L100.0 2.0', 'đường SVG');
eq(M.spark([1], 100, 20), '', 'một điểm: không vẽ');
eq(M.toTsv([['Mã', 'Giá'], ['HPG', '27,5'], ['A\tB', 'x\ny']]), 'Mã\tGiá\nHPG\t27,5\nA B\tx y', 'bảng → TSV');
eq(M.toCsv([['Mã', 'Giá'], ['HPG', '27,5'], ['a"b', 'c']]), 'Mã,Giá\r\nHPG,"27,5"\r\n"a""b",c', 'bảng → CSV');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
