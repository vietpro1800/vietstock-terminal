// Kiểm thử js/overview.js (trang Tổng quan) và js/palette.js (ô tìm nhanh): node tests/overview.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'overview.js'));
require(path.join(__dirname, '..', 'js', 'palette.js'));
const ov = globalThis.VST.overview;
const pl = globalThis.VST.palette;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
const near = (a, b, msg) => { if (Math.abs(a - b) > 1e-9) throw new Error((msg || '') + ' mong đợi ' + b + ', nhận ' + a); };
const bars = (closes) => closes.map((c, i) => ({ time: 1700000000 + i * 86400, open: c, high: c, low: c, close: c, volume: 1 }));

test('quote: giá cuối, thay đổi và % so với phiên trước', function () {
  const q = ov.quote(bars([20, 21]));
  eq(q.price, 21); eq(q.prev, 20); eq(q.chg, 1); near(q.pct, 0.05);
  eq(ov.quote(bars([20])).pct, null, '1 phiên: chưa có %');
  eq(ov.quote([]), null);
});

test('withLive: giá realtime ghi đè, tham chiếu = giá − thay đổi', function () {
  const q = ov.withLive(ov.quote(bars([20, 21])), { price: 22, change: 0.5 });
  eq(q.price, 22); eq(q.prev, 21.5); near(q.pct, 0.5 / 21.5); eq(q.live, true);
  eq(ov.withLive(ov.quote(bars([20, 21])), { price: 0 }).price, 21, 'giá 0 bỏ qua');
});

test('movers + breadth: top tăng/giảm đúng thứ tự, đếm tăng/giảm/đứng', function () {
  const rows = [['AAA', [10, 11]], ['BBB', [10, 9]], ['CCC', [10, 10]], ['DDD', [10, 12]], ['EEE', [10, 8]], ['FFF', [10]]]
    .map((x) => ({ symbol: x[0], q: ov.quote(bars(x[1])) }));
  const m = ov.movers(rows, 2);
  eq(m.gainers.map((r) => r.symbol).join(), 'DDD,AAA');
  eq(m.losers.map((r) => r.symbol).join(), 'EEE,BBB');
  const b = ov.breadth(rows);
  eq([b.up, b.down, b.flat, b.total].join(), '2,2,1,5');
});

test('spark: đường nằm trong khung, điểm cuối ở cực phải', function () {
  const s = ov.spark([1, 3, 2, 5], 100, 30);
  eq(s.last.x, 100);
  eq(s.last.y, 2, 'giá cao nhất ở mép trên (trừ lề)');
  if (!/^M0,/.test(s.line) || !/Z$/.test(s.area)) throw new Error('đường SVG sai: ' + s.line);
  eq(ov.spark([5], 100, 30), null);
  if (!ov.spark([4, 4, 4], 100, 30)) throw new Error('giá đi ngang vẫn vẽ được');
});

test('session + greeting: giờ giao dịch HOSE theo giờ VN', function () {
  const vn = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h - 7, mi || 0); // 2026-12-07 là thứ Hai
  eq(ov.session(vn(2026, 12, 7, 8, 30)).id, 'pre');
  eq(ov.session(vn(2026, 12, 7, 9, 5)).id, 'ato');
  eq(ov.session(vn(2026, 12, 7, 10)).live, true);
  eq(ov.session(vn(2026, 12, 7, 12)).id, 'lunch');
  eq(ov.session(vn(2026, 12, 7, 14, 40)).id, 'atc');
  eq(ov.session(vn(2026, 12, 7, 15)).label, 'Đã đóng cửa');
  eq(ov.session(vn(2026, 12, 6, 10)).id, 'closed', 'Chủ nhật');
  eq(ov.greeting(vn(2026, 12, 7, 8)), 'Chào buổi sáng');
  eq(ov.greeting(vn(2026, 12, 7, 20)), 'Chào buổi tối');
});

const PAGES = [{ id: 'dashboard', label: 'Đồ thị kỹ thuật', desc: 'Biểu đồ nến, chỉ báo' }, { id: 'backtest', label: 'Backtest', desc: 'Thử chiến lược' },
  { id: 'signals', label: 'Cảnh báo', desc: 'Tín hiệu mua bán' }, { id: 'priceboard', label: 'Bảng giá' }];
const SRC = { pages: PAGES, symbols: ['HPG', 'HPX', 'HAG', 'FPT', 'HP'], derivatives: ['VN30F1M'] };

test('palette: ô trống = danh sách trang', function () {
  eq(pl.search('', SRC).map((x) => x.id).join(), 'dashboard,backtest,signals,priceboard');
});

test('palette: gõ mã → Đồ thị + Phân tích, mã khớp đúng lên đầu', function () {
  const r = pl.search('hp', SRC);
  eq(r[0].id, 'HP', 'khớp đúng');
  eq(r[0].url, 'dashboard.html?symbol=HP');
  eq(r[1].url, 'dashboard.html?symbol=HP&tab=analysis');
  eq(r.filter((x) => x.kind === 'symbol').map((x) => x.id).join(), 'HP,HP,HPG,HPX');
  eq(pl.search('vn30f', SRC)[0].id, 'VN30F1M', 'phái sinh');
});

test('palette: mã phổ biến lên trước mã ít giao dịch', function () {
  const r = VST.palette.search('hp', { pages: [], symbols: ['HPA', 'HPB', 'HPG', 'HPX'], popular: ['HPG'] });
  eq(r[0].id, 'HPG');
  eq(r[2].id, 'HPA');
});

test('palette: gõ chữ không dấu tìm trang', function () {
  eq(pl.search('canh bao', SRC)[0].id, 'signals');
  eq(pl.search('do thi', SRC)[0].id, 'dashboard');
  eq(pl.search('mua ban', SRC)[0].id, 'signals', 'tìm theo mô tả');
  eq(pl.search('BACK', SRC)[0].id, 'backtest');
  eq(pl.search('zzzz', SRC).length, 0);
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
