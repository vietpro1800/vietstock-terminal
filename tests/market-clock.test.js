// Kiểm thử đồng hồ phiên giao dịch (js/market-clock.js): node tests/market-clock.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'market-clock.js'));
const C = globalThis.VST.marketClock;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
// Giờ VN → ms (UTC = giờ VN − 7).
const vn = (s) => Date.parse(s + '+07:00');

test('phase: các giai đoạn trong ngày thứ Ba 15/12/2026', function () {
  const cases = [['08:30', 'pre', 'mở cửa', '09:00'], ['09:05', 'ato', 'khớp lệnh', '09:15'], ['10:00', 'open', 'nghỉ trưa', '11:30'],
    ['12:00', 'lunch', 'khớp lệnh', '13:00'], ['14:00', 'open', 'ATC', '14:30'], ['14:40', 'atc', 'thỏa thuận', '14:45'],
    ['14:50', 'pt', 'đóng cửa', '15:00']];
  cases.forEach(function (c) {
    const p = C.phase(vn('2026-12-15T' + c[0] + ':00'));
    eq(p.id, c[1], c[0]); eq(p.next.label, c[2], c[0]); eq(p.next.at, vn('2026-12-15T' + c[3] + ':00'), c[0]);
  });
  eq(C.phase(vn('2026-12-15T10:00:00')).live, true);
  eq(C.phase(vn('2026-12-15T12:00:00')).live, false);
});

test('phase: sau 15:00 → mở cửa sáng hôm sau; thứ Sáu → thứ Hai; cuối tuần', function () {
  const p = C.phase(vn('2026-12-15T16:00:00'));
  eq(p.id, 'closed'); eq(p.next.at, vn('2026-12-16T09:00:00'));
  eq(C.phase(vn('2026-12-18T15:30:00')).next.at, vn('2026-12-21T09:00:00'), 'thứ Sáu');
  const w = C.phase(vn('2026-12-19T10:00:00'));
  eq(w.label, 'Nghỉ cuối tuần'); eq(w.next.at, vn('2026-12-21T09:00:00'));
  eq(C.phase(vn('2026-12-21T00:30:00')).id, 'pre', 'thứ Hai rạng sáng (UTC còn Chủ nhật)');
});

test('ngày lễ: lịch âm (Tết, Giỗ Tổ) và nghỉ bù', function () {
  const k = C._;
  eq(k.key(k.jdToMs(k.lunarToJd(1, 1, 2025))), '2025-01-29', 'Tết 2025');
  eq(k.key(k.jdToMs(k.lunarToJd(1, 1, 2026))), '2026-02-17', 'Tết 2026');
  eq(k.key(k.jdToMs(k.lunarToJd(1, 1, 2027))), '2027-02-06', 'Tết 2027');
  eq(k.key(k.jdToMs(k.lunarToJd(10, 3, 2026))), '2026-04-26', 'Giỗ Tổ 2026');
  const h26 = C.holidays(2026);
  ['2026-01-01', '2026-02-16', '2026-02-20', '2026-04-27', '2026-04-30', '2026-05-01', '2026-09-02'].forEach(function (d) { eq(!!h26[d], true, d); });
  eq(!!h26['2026-04-26'], false, 'Giỗ Tổ Chủ nhật bù sang thứ Hai');
  eq(C.holidays(2027)['2027-05-03'], 'Quốc tế Lao động', '1/5/2027 thứ Bảy bù thứ Hai');
  const p = C.phase(vn('2026-02-18T10:00:00'));
  eq(p.id, 'closed'); eq(p.label, 'Nghỉ lễ Tết Nguyên đán'); eq(p.next.at, vn('2026-02-23T09:00:00'));
  eq(C.phase(vn('2026-12-31T16:00:00')).next.at, vn('2027-01-04T09:00:00'), '1/1/2027 thứ Sáu');
  eq(C.isTradingDay(vn('2026-12-15T10:00:00')), true); eq(C.isTradingDay(vn('2026-04-30T10:00:00')), false);
});

test('ngày lễ: sửa bằng VST.config.marketHolidays', function () {
  globalThis.VST.config = { marketHolidays: { add: ['2028-03-15'], remove: ['2028-01-03'] } };
  const h = C.holidays(2028);
  eq(h['2028-03-15'], 'Nghỉ lễ'); eq(!!h['2028-01-03'], false);
  delete globalThis.VST.config;
});

test('24/11 nghỉ hằng năm từ 2026; Tết 2027 theo lịch công bố', function () {
  eq(C.holidays(2026)['2026-11-24'], 'Ngày Văn hóa Việt Nam'); eq(!!C.holidays(2025)['2025-11-24'], false);
  const keep = globalThis.VST.config;
  globalThis.window = globalThis;
  require('../js/config.js');
  delete require.cache[require.resolve('../js/market-clock.js')]; // bỏ ngày lễ đã nhớ ở bài trước
  require('../js/market-clock.js');
  const h = VST.marketClock.holidays(2027);
  ['2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10'].forEach(function (d) { eq(!!h[d], true, d); });
  eq(h['2027-02-04'], 'Tết Nguyên đán');
  eq(!!h['2027-02-11'], false, 'giao dịch lại 11/2/2027');
  globalThis.VST.config = keep;
});

test('countdown, vnTime', function () {
  eq(C.countdown(65000), '01:05'); eq(C.countdown(3 * 3600000 + 61000), '3:01:01'); eq(C.countdown(-5), '00:00');
  eq(C.countdown(71 * 3600000 - 11000), '2 ngày 22:59:49'); eq(C.countdown(24 * 3600000), '1 ngày 0:00:00');
  eq(C.vnTime(vn('2026-12-15T09:07:03')), '09:07:03');
});

console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0);
