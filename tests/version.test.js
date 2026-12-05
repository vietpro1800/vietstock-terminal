// Kiểm thử đọc số phiên bản web (VST.VersionSource.parse trong js/data.js): node tests/version.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'data.js'));
const VS = globalThis.VST.VersionSource;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

test('lấy số ?v= lớn nhất trong HTML', function () {
  const html = '<link href="css/style.css?v=20270128"><script src="js/a.js?v=20270129"></script><script src="js/b.js?v=20270127"></script>';
  eq(VS.parse(html), '20270129');
});

test('không có số phiên bản → chuỗi rỗng', function () {
  eq(VS.parse('<html><script src="x.js"></script></html>'), '');
  eq(VS.parse(null), '');
});

test('bỏ qua tham số khác và số quá ngắn', function () {
  eq(VS.parse('a.js?ver=99999999 b.js?v=12 c.js?v=20261205'), '20261205');
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
