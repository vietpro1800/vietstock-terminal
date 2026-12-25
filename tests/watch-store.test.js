// Danh mục theo dõi chung (js/watch-store.js): gộp "Danh mục của tôi" (Bảng giá) vào danh mục Đồ thị kỹ thuật một lần, không mất mã.
const assert = require('assert');
function mem(init) {
  const m = Object.assign({}, init);
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m };
}
global.window = global;
window.localStorage = mem({});
window.VST = { config: { boardSymbols: ['VCB', 'HPG'] } };
require('../js/watch-store.js');
const W = window.VST.watchStore;
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);

eq(W.merge(['hpg', 'FPT', 'EURUSD'], ['FPT', 'MWG', 'bad!', 'SSI']), ['HPG', 'FPT', 'EURUSD', 'MWG', 'SSI'], 'gộp giữ thứ tự, nối mã chỉ có ở Bảng giá');

let s = mem({ 'vst.board.v1': JSON.stringify({ list: ['FPT', 'BTCUSDT'] }), 'vst.priceboard.v1': JSON.stringify({ group: 'VN30', watchlist: ['HPG', 'FPT', 'ACB'] }) });
eq(W.migrate(s, ['VCB']), ['FPT', 'BTCUSDT', 'HPG', 'ACB'], 'gộp hai danh mục');
eq(JSON.parse(s.getItem('vst.board.v1')).list, ['FPT', 'BTCUSDT', 'HPG', 'ACB'], 'lưu danh mục chung');
eq(s.getItem('vst.watch.merged.v1'), '1', 'đánh dấu đã gộp');
s.setItem('vst.board.v1', JSON.stringify({ list: ['FPT'] }));
eq(W.migrate(s, ['VCB']), null, 'không gộp lại lần hai (mã đã xóa không quay lại)');
eq(JSON.parse(s.getItem('vst.board.v1')).list, ['FPT']);

s = mem({ 'vst.priceboard.v1': JSON.stringify({ watchlist: ['DGC', 'VCB'] }) });
eq(W.migrate(s, ['VCB', 'HPG']), ['VCB', 'HPG', 'DGC'], 'Đồ thị kỹ thuật chưa lưu: lấy danh mục mặc định rồi nối mã Bảng giá');

s = mem({});
eq(W.migrate(s, ['VCB']), ['VCB'], 'chưa có gì');
eq(s.getItem('vst.board.v1'), null, 'không ghi khi chỉ có mặc định');

const big = Array.from({ length: 60 }, (_, i) => 'A' + String(i).padStart(2, '0'));
const big2 = Array.from({ length: 30 }, (_, i) => 'B' + String(i).padStart(2, '0'));
eq(W.merge(big, big2).length, 90, 'giữ đủ 90 mã (trên 50 mã cũ)');

const info = { HPG: {}, FPT: {} };
eq(W.vnOnly(['HPG', 'EURUSD', 'BTCUSDT', 'AAPL', 'FPT', 'VNINDEX', 'VN30F1M', 'CHPG2401', 'E1VFVN30', 'XAUUSD'], info),
  ['HPG', 'FPT', 'VNINDEX', 'VN30F1M', 'CHPG2401', 'E1VFVN30'], 'Bảng giá chỉ hiện mã Việt Nam');

window.localStorage = mem({ 'vst.board.v1': JSON.stringify({ list: ['ssi', 'SSI', 'MWG'] }) });
eq(W.list(), ['SSI', 'MWG'], 'đọc danh mục');
W.save(['ACB', 'acb']);
eq(W.list(), ['ACB'], 'lưu danh mục');
window.localStorage = mem({});
eq(W.list(), ['VCB', 'HPG'], 'chưa lưu: mặc định');
const code = (w) => ['HPG', 'FPT', 'VNM'].indexOf(w.toUpperCase()) >= 0;
eq(W.split('HPG, FPT;VNM', code), ['HPG', 'FPT', 'VNM'], 'tách dấu phẩy');
eq(W.split('hoa phat', code), null, 'tên công ty có dấu cách');
eq(W.split('hpg fpt', code), ['hpg', 'fpt'], 'mã cách nhau bằng dấu cách');
eq(W.addFront(['FPT', 'ACB'], ['hpg', 'FPT', 'VNM']), { list: ['HPG', 'VNM', 'FPT', 'ACB'], added: ['HPG', 'VNM'], full: 0 }, 'thêm lên đầu, giữ thứ tự dán');
// Danh mục gần đầy: chỉ thêm đủ chỗ, không đẩy mã cũ ở cuối ra ngoài.
const many = []; for (let i = 0; i < W.MAX - 1; i++) many.push('M' + String(i).padStart(3, '0'));
const r99 = W.addFront(many, ['HPG', 'VNM']);
eq([r99.list.length, r99.added, r99.full, r99.list[0], r99.list[r99.list.length - 1]], [W.MAX, ['HPG'], 1, 'HPG', many[many.length - 1]], 'đầy thì dừng, giữ mã cuối');
const r100 = W.addFront(r99.list, ['VNM']);
eq([r100.list, r100.added, r100.full], [r99.list, [], 1], 'đã đủ: không đổi danh mục');
eq([W.hasRoom(many), W.hasRoom(r99.list)], [true, false], 'hasRoom');
console.log('watch-store ok');
// reconcile: lần đầu ghi 0 (không rõ ngày), mã mới ghi lúc thêm, mã đã bỏ thì xóa
const s1 = W.reconcile(null, ['HPG', 'FPT'], 1000);
eq([s1.map, s1.changed], [{ HPG: 0, FPT: 0 }, true], 'reconcile lần đầu');
const s2 = W.reconcile(s1.map, ['VNM', 'HPG'], 2000);
eq([s2.map, s2.changed], [{ VNM: 2000, HPG: 0 }, true], 'reconcile thêm / bỏ');
const s3 = W.reconcile(s2.map, ['VNM', 'HPG'], 3000);
eq([s3.map, s3.changed], [{ VNM: 2000, HPG: 0 }, false], 'reconcile không đổi');
console.log('watch-store since ok');
// sinceRef: thêm trong phiên → đóng cửa phiên trước; sau 15:00 → đóng cửa chính phiên đó
const day = (d) => Date.UTC(2026, 11, d) / 1000 - 7 * 3600; // 0:00 giờ VN
const bs = [{ time: day(21), close: 10 }, { time: day(22), close: 11 }, { time: day(23), close: 12 }];
eq(W.sinceRef(Date.UTC(2026, 11, 22, 3, 0), bs), { close: 10, label: '22/12' }, 'sinceRef trong phiên');
eq(W.sinceRef(Date.UTC(2026, 11, 22, 9, 0), bs), { close: 11, label: '22/12' }, 'sinceRef sau 15:00');
eq([W.sinceRef(0, bs), W.sinceRef(Date.UTC(2026, 11, 20, 3), bs)], [null, null], 'sinceRef không rõ / quá sớm');
console.log('watch-store sinceRef ok');
