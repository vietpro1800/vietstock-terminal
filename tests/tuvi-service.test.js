// Kiểm thử khói dịch vụ tử vi trong Khấn mã: chạy js/tuvi-service.js thật trên temple.html (chế độ Tử vi) với DOM rút gọn (tests/mini-dom.js): node tests/tuvi-service.test.js
// Đi qua đủ 16 mục khi chưa có / đã có ngày sinh, bấm cung lá số, đổi năm, đổi tháng lịch, gieo quẻ, nhập người thứ hai; mini-dom báo lỗi nếu HTML ghép hỏng.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const D = require('./mini-dom')(fs.readFileSync(path.join(root, 'temple.html'), 'utf8'));
const G = globalThis;
G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.location = { search: '' }; G.print = () => {};
['tuvi', 'tuvi-pro', 'tuvi-more', 'numerology'].forEach((f) => require(path.join(root, 'js', f + '.js')));
VST.escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = D.document.getElementById;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const ok = (el, s) => assert(el.textContent.includes(s), 'thiếu "' + s + '" trong: ' + el.textContent.slice(0, 300));
const sec = (s) => D.document.querySelector('#tvs-nav [data-sec="' + s + '"]').click();
const SECS = ['verdict', 'chart', 'reading', 'luck', 'life', 'year', 'sao', 'zodiac', 'calendar', 'couple', 'wedding', 'child', 'house', 'bazi', 'dich', 'num', 'west'];
const clean = () => { const t = $('tvs-body').textContent; assert(!/undefined|NaN|\[object|Không tính được/.test(t), 'nội dung lỗi: ' + t.slice(0, 300)); };

require(path.join(root, 'js', 'tuvi-service.js'));
assert.strictEqual(D.document.getElementById('tvs-root').hidden, true, 'chế độ Tử vi ẩn khi mới vào Khấn mã');
VST.TuviService.start();
VST.TuviService.start(); // gọi lần hai không vẽ lại

test('tuvi.html cũ chuyển về Khấn mã chế độ Tử vi', () => {
  const r = fs.readFileSync(path.join(root, 'tuvi.html'), 'utf8');
  assert(r.indexOf("qs.set('tab', 'tuvi')") > 0 && r.indexOf("'temple.html?'") > 0 && r.indexOf("'index.html#temple?'") > 0);
});
test('Danh mục đủ 17 mục, chưa có ngày sinh thì mở form', () => {
  assert.strictEqual(D.document.querySelectorAll('#tvs-nav [data-sec]').length, 17);
  assert.strictEqual($('tvs-form').hidden, false);
  ok($('tvs-body'), 'cần ngày sinh');
});
test('Mục không cần ngày sinh vẫn xem được', () => {
  sec('zodiac'); clean(); ok($('tvs-body'), 'Tuổi Tý'); ok($('tvs-body'), 'Tuổi Hợi');
  sec('calendar'); clean(); ok($('tvs-body'), 'Chọn ngày cho');
  sec('dich'); D.document.querySelector('[data-dich="mai"]').click(); clean(); ok($('tvs-body'), 'Quẻ chủ'); ok($('tvs-body'), 'Quẻ biến');
  D.document.querySelector('[data-dich="coin"]').click(); clean(); ok($('tvs-body'), 'Tổng từng hào');
});
test('Nhập ngày sinh không rõ giờ: mục theo tuổi xem được, lá số báo cần giờ', () => {
  $('tvs-date').value = '1997-09-07'; $('tvs-hour').value = '-1'; $('tvs-name').value = 'Thử <b>';
  $('tvs-form').dispatch('submit');
  const saved = JSON.parse(D.mem['vst.temple.tuvi.v1']);
  assert.strictEqual(saved.date, '1997-09-07');
  ok($('tvs-who-text'), 'không rõ giờ'); ok($('tvs-who-text'), 'Thử <b>');
  sec('life'); clean(); ok($('tvs-body'), 'Đinh Sửu');
  sec('chart'); ok($('tvs-body'), 'cần ngày sinh và giờ sinh');
  sec('num'); clean(); ok($('tvs-body'), 'Số chủ đạo 6'); ok($('tvs-body'), 'THU B');
});
test('Có giờ sinh: đi qua đủ 17 mục', () => {
  D.document.querySelector('#tvs-edit').click();
  $('tvs-hour').value = '6'; $('tvs-name').value = 'An';
  D.document.querySelector('#tvs-sex [data-male="0"]').click();
  $('tvs-form').dispatch('submit');
  assert.strictEqual(JSON.parse(D.mem['vst.temple.tuvi.v1']).hour, 6);
  assert.strictEqual(JSON.parse(D.mem['vst.temple.tuvi.v1']).male, false);
  SECS.forEach((s) => { sec(s); clean(); });
});
test('Kết luận tổng: mục riêng và thẻ đầu Lá số', () => {
  sec('verdict'); clean();
  ok($('tvs-body'), 'Kết luận tổng'); ok($('tvs-body'), 'Lá số'); ok($('tvs-body'), 'Căn cứ:'); ok($('tvs-body'), 'Lời khuyên'); ok($('tvs-body'), 'Thời vận');
  sec('chart'); ok($('tvs-body'), 'Kết luận tổng');
  D.document.querySelector('[data-goto="verdict"]').click();
  ok($('tvs-body'), 'Lời khuyên');
});
test('Lá số: 12 cung, bấm cung xem luận giải, đổi năm', () => {
  sec('chart');
  assert.strictEqual(D.document.querySelectorAll('.tvs-cell').length, 12);
  ok($('tvs-body'), 'MỆNH'); ok($('tvs-body'), 'Bản mệnh');
  D.document.querySelector('.tvs-cell[data-palace="3"]').click();
  ok($('tvs-body'), 'Cung Mệnh tại Mão');
  const yearNow = () => +D.document.querySelector('#tvs-year-sel option[selected]').getAttribute('value');
  const y = yearNow();
  D.document.querySelector('[data-year="1"]').click();
  assert.strictEqual(yearNow(), y + 1);
  assert.strictEqual(JSON.parse(D.mem['vst.tuvi.view.v1']).year, y + 1);
});
test('Lịch: đổi tháng, chọn ngày, đổi việc', () => {
  sec('calendar');
  D.document.querySelector('[data-mon="1"]').click();
  D.document.querySelector('.tvs-day[data-day="15"]').click();
  ok($('tvs-body'), '15/');
  const s = D.document.querySelector('#tvs-purpose'); s.value = 'wed'; s.dispatch('change');
  ok($('tvs-body'), 'Ngày tốt cho việc cưới hỏi');
});
test('Người thứ hai: vợ chồng, làm ăn, sinh con, năm cưới', () => {
  sec('couple');
  $('tvs-pdate').value = '1995-03-10';
  D.document.querySelector('#tvs-psex [data-male="1"]').click();
  $('tvs-pform').dispatch('submit');
  clean(); ok($('tvs-body'), '/10');
  D.document.querySelector('[data-mode="biz"]').click(); clean(); ok($('tvs-body'), 'Hợp tác làm ăn');
  sec('child'); clean(); ok($('tvs-body'), 'Bố sinh năm âm 1995, mẹ sinh năm âm 1997');
  sec('wedding'); clean(); ok($('tvs-body'), 'người kia');
});
test('Sổ người xem: lưu, chọn, xóa', () => {
  $('tvs-keep').click();
  $('tvs-keep-name').value = 'Chị An';
  $('tvs-keep-form').dispatch('submit');
  const ppl = JSON.parse(D.mem['vst.temple.tuvi.people.v1']);
  assert.strictEqual(ppl[0].name, 'Chị An');
  assert.strictEqual($('tvs-drop').hidden, false);
  $('tvs-drop').click();
  assert.strictEqual(JSON.parse(D.mem['vst.temple.tuvi.people.v1']).length, 0);
});

console.log((fail ? '✗' : '✓') + ' tuvi-service: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
