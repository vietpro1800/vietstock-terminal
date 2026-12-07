// Kiểm thử js/clock.js (đồng hồ chuẩn theo giờ máy chủ): node tests/clock.test.js
const path = require('path');
const store = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.addEventListener = function () {};
const RealDate = Date;
require(path.join(__dirname, '..', 'js', 'clock.js'));
const clock = globalThis.VST.clock;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
const close = (a, b, tol, msg) => { if (Math.abs(a - b) > tol) throw new Error((msg || '') + ' mong đợi ≈' + b + ', nhận ' + a); };

test('apply: độ lệch = giờ máy chủ (+0,5 s làm tròn) − điểm giữa lượt gọi', function () {
  const sent = 1_000_000, received = 1_000_200; // máy nhanh 15 phút
  const server = sent + 100 - 15 * 60000 - 300;   // tiêu đề Date làm tròn xuống giây
  eq(clock.apply({ sent, received }, server), -15 * 60000 + 200);
  eq(clock.apply({ sent: 5, received: 1 }, 0), null, 'nhận trước gửi → bỏ');
  eq(clock.apply({ sent: 1, received: 2 }, NaN), null);
});

test('set: Date.now() và new Date() cộng độ lệch, new Date(x) giữ nguyên, lưu localStorage', function () {
  clock.set(-15 * 60000);
  close(Date.now(), RealDate.now() - 15 * 60000, 50, 'Date.now');
  close(new Date().getTime(), RealDate.now() - 15 * 60000, 50, 'new Date()');
  eq(new Date(0).getTime(), 0);
  eq(new Date(2026, 11, 7).getDate(), 7);
  eq(new Date() instanceof Date, true);
  eq(typeof Date(), 'string');
  eq(Date.UTC(2026, 0, 1), RealDate.UTC(2026, 0, 1));
  eq(JSON.parse(store['vst.clock.v1']).offset, -15 * 60000);
});

test('lệch dưới 2 giây coi như đúng giờ', function () {
  eq(clock.set(1500), 0);
  close(Date.now(), RealDate.now(), 50);
  eq(clock.set(-2500), -2500);
  clock.set(0);
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
