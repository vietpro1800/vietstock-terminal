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

test('countdown, vnTime', function () {
  eq(C.countdown(65000), '01:05'); eq(C.countdown(3 * 3600000 + 61000), '3:01:01'); eq(C.countdown(-5), '00:00');
  eq(C.vnTime(vn('2026-12-15T09:07:03')), '09:07:03');
});

console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0);
