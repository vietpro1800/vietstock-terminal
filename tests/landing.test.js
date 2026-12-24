// Kiểm thử hàm thuần của trang giới thiệu (js/landing.js): node tests/landing.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'landing.js'));
const L = globalThis.VST.landing;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, msg) { if (Math.abs(a - b) > 1e-9) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

test('quote: giá cuối, thay đổi so với phiên trước', function () {
  const q = L.quote([{ time: 1, close: 100 }, { time: 2, close: 105 }]);
  eq(q.close, 105); eq(q.prev, 100); eq(q.chg, 5); near(q.pct, 5);
  eq(L.quote([{ time: 1, close: 1 }]), null);
  // Nến giữ chỗ đầu phiên (KL 0, đi ngang tại giá đóng cửa trước) bị bỏ qua.
  const hnx = [{ time: 1, close: 238.68, high: 244, low: 237, volume: 5 }, { time: 2, close: 244.24, high: 245, low: 240, volume: 5 },
    { time: 3, close: 245.72, high: 245.72, low: 245.72, volume: 0 }];
  eq(Math.round(L.quote(hnx).pct * 100) / 100, 0.61);
  eq(L.emptyBar(hnx[2], hnx[1]), false, 'giá khác giá trước');
  hnx.push({ time: 4, open: 245.72, close: 245.72, high: 245.72, low: 245.72, volume: 0 });
  eq(Math.round(L.quote(hnx).pct * 100) / 100, 0.61, 'vẫn là thay đổi phiên 23/12');
  eq(L.quote(hnx).chg, 245.72 - 244.24);
  eq(L.quote([{ time: 1, close: 10, high: 10, low: 10, volume: 0 }, { time: 2, close: 10, high: 10, low: 10, volume: 0 }]).pct, 0, 'chỉ 2 nến: giữ nguyên');
  eq(L.quote(null), null);
});

test('tone: tăng / giảm / đứng có ngưỡng', function () {
  eq(L.tone(0.2), 'up'); eq(L.tone(-0.2), 'down'); eq(L.tone(0), 'ref');
  eq(L.tone(0.004, 0.005), 'ref'); eq(L.tone(-0.006, 0.005), 'down');
});

test('lastSession: chỉ lấy nến cùng ngày giờ VN với nến cuối', function () {
  // 17:00 UTC ngày 1 = 0:00 giờ VN ngày 2 → cùng ngày với 02:00 UTC ngày 2.
  const d = 86400 * 20000;
  const bars = [
    { time: d + 2 * 3600 }, { time: d + 8 * 3600 },                 // ngày N (giờ VN 9:00, 15:00)
    { time: d + 86400 + 2 * 3600 }, { time: d + 86400 + 3 * 3600 }, // ngày N+1
  ];
  const s = L.lastSession(bars);
  eq(s.length, 2); eq(s[0].time, d + 86400 + 2 * 3600);
  eq(L.lastSession([]).length, 0);
  eq(L.vnDay(d + 17 * 3600), L.vnDay(d + 86400 + 2 * 3600), '0:00 giờ VN thuộc ngày mới');
});

test('sparkPath: đường nằm trong khung, ref mở rộng khoảng giá', function () {
  const sp = L.sparkPath([1, 2, 3], 100, 50, 0);
  eq(sp.line, 'M0.0 50.0L50.0 25.0L100.0 0.0');
  eq(sp.min, 1); eq(sp.max, 3);
  const r = L.sparkPath([10, 11], 100, 50, 0, 5);
  eq(r.min, 5, 'ref thấp hơn mọi giá trị');
  near(r.y(5), 50);
  eq(L.sparkPath([1], 10, 10).line, '', 'một điểm thì không vẽ');
  const flat = L.sparkPath([2, 2, 2], 10, 10, 0);
  near(flat.y(2), 5, 'đường phẳng nằm giữa');
});

test('heat: độ đậm theo biên độ, chặn ở 1', function () {
  near(L.heat(3.5), 0.5); eq(L.heat(-14), 1); eq(L.heat(NaN), 0); near(L.heat(2, 4), 0.5);
});

test('breadth: đếm tăng / giảm / đứng', function () {
  const b = L.breadth({ A: { pct: 1 }, B: { pct: -0.5 }, C: { pct: 0 }, D: { pct: 0.001 }, E: null });
  eq(b.up, 1); eq(b.down, 1); eq(b.ref, 2);
});

test('fmt / signed: số kiểu Việt Nam', function () {
  eq(L.fmt(1234.5, 2), '1.234,50');
  eq(L.signed(1.5, 1), '+1,5');
  eq(L.signed(-2, 0), '-2');
  eq(L.fmt(NaN), '—');
});

test('rng / fakeBars: cùng hạt giống cho cùng kết quả, nến hợp lệ', function () {
  const a = L.fakeBars(20, 5), b = L.fakeBars(20, 5);
  eq(a.length, 20);
  eq(a[19].close, b[19].close);
  a.forEach(function (x) { if (!(x.high >= Math.max(x.open, x.close) && x.low <= Math.min(x.open, x.close))) throw new Error('nến sai cao/thấp'); });
});

test('sma: trung bình động đơn giản', function () {
  const m = L.sma([1, 2, 3, 4], 2);
  eq(m[0], null); eq(m[1], 1.5); eq(m[3], 3.5);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
