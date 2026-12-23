// Kiểm thử thần số học và cung hoàng đạo (js/numerology.js): node tests/numerology.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'numerology.js'));
const N = VST.numerology, W = VST.westZodiac, eq = assert.strictEqual;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
test('Rút gọn giữ số bậc thầy', () => {
  eq(N.reduce(29), 11); eq(N.reduce(38), 11); eq(N.reduce(22), 22); eq(N.reduce(33), 33); eq(N.reduce(44), 8); eq(N.reduce(42), 6); eq(N.reduce(29, false), 2);
});
test('Hồ sơ theo ngày sinh và tên', () => {
  const p = N.profile({ d: 7, m: 9, y: 1997, name: 'Đặng Thảo Chi' }, 2026);
  eq(p.life, 6); eq(p.day, 7); eq(p.attitude, 7); eq(p.personalYear, 8);
  eq(p.grid[1], 1); eq(p.grid[7], 2); eq(p.grid[9], 3); eq(p.grid[5], 0);
  assert(p.arrows.some((a) => a.name === 'Ý chí' && a.kind === 'empty'));
  eq(p.peaks.length, 4); eq(p.peaks[0].age, 30); eq(p.peaks[1].age, 39);
  eq(p.name.plain, 'DANG THAO CHI');
  const q = N.profile({ d: 1, m: 1, y: 2000, name: 'Thao Chi' }, 2026);
  eq(q.name.expression, 1); eq(q.name.soul, 7); eq(q.name.personality, 3);
  eq(N.profile({ d: 40, m: 1, y: 2000 }), null);
  eq(N.plain('Nguyễn Đức Ánh'), 'NGUYEN DUC ANH');
});
test('Cung hoàng đạo theo ngày, cả ranh giới đầu năm', () => {
  eq(W.of(7, 9).name, 'Xử Nữ'); eq(W.of(22, 12).name, 'Ma Kết'); eq(W.of(19, 1).name, 'Ma Kết'); eq(W.of(20, 1).name, 'Bảo Bình');
  eq(W.of(21, 3).name, 'Bạch Dương'); eq(W.of(20, 3).name, 'Song Ngư'); eq(W.of(29, 2).name, 'Song Ngư'); eq(W.of(31, 12).name, 'Ma Kết');
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) assert(W.of(d, m), d + '/' + m);
});
console.log((fail ? '✗' : '✓') + ' numerology: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
