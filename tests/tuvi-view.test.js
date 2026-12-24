// Kiểm thử khói giao diện tử vi (js/tuvi-view.js) với DOM giả: node tests/tuvi-view.test.js
// Vẽ đủ 5 tab, bấm cung, đổi năm, đổi tháng, chọn ngày, chọn mã; kiểm thẻ HTML đóng mở cân bằng.
const path = require('path');
globalThis.window = globalThis;

function el(id) {
  const ls = {};
  const cls = new Set();
  return {
    id: id, innerHTML: '', hidden: false, title: '', scrollTop: 0, tabIndex: 0, attrs: {}, dataset: {},
    addEventListener: (t, f) => { (ls[t] = ls[t] || []).push(f); },
    fire: (t, e) => (ls[t] || []).forEach((f) => f(e)),
    setAttribute: function (k, v) { this.attrs[k] = v; },
    getAttribute: function (k) { return this.attrs[k]; },
    focus: () => {},
    classList: { toggle: (c, on) => { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); }, contains: (c) => cls.has(c) },
  };
}
const ids = {};
['tv-panel', 'tv-wide', 'tv-panes', 'tv-pane-que', 'tv-pane-chart', 'tv-pane-cal', 'tv-pane-age', 'tv-pane-trade', 'tv-pane-dich', 'tv-pane-bazi'].forEach((i) => { ids[i] = el(i); });
const tabEls = ['que', 'chart', 'cal', 'age', 'trade', 'dich', 'bazi'].map((t) => { const e = el('tv-tab-' + t); ids[e.id] = e; return e; });
const paneEls = ['que', 'chart', 'cal', 'age', 'trade', 'dich', 'bazi'].map((t) => ids['tv-pane-' + t]);
const docLs = {};
globalThis.document = {
  getElementById: (i) => ids[i],
  querySelectorAll: (q) => (q.indexOf('tab') >= 0 ? tabEls : q.indexOf('tv-pane') >= 0 ? paneEls : []),
  querySelector: () => null,
  addEventListener: (t, f) => { (docLs[t] = docLs[t] || []).push(f); },
  documentElement: el('html'),
};

require(path.join(__dirname, '..', 'js', 'tuvi.js'));
require(path.join(__dirname, '..', 'js', 'tuvi-pro.js'));
require(path.join(__dirname, '..', 'js', 'tuvi-view.js'));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); }
}
function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }
function balanced(html, msg) {
  const stack = [];
  const re = /<\/?([a-z0-9]+)[^>]*>/gi;
  const VOID = { br: 1, img: 1, input: 1, hr: 1, circle: 1, path: 1 };
  let m;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase();
    if (VOID[tag] || m[0].endsWith('/>')) continue;
    if (m[0][1] === '/') { const top = stack.pop(); if (top !== tag) throw new Error((msg || '') + ': thẻ </' + tag + '> không khớp <' + top + '>'); }
    else stack.push(tag);
  }
  if (stack.length) throw new Error((msg || '') + ': còn mở ' + stack.join(','));
}
// Bấm: target.closest(sel) trả về phần tử giả có dataset.
function click(attr, value) {
  const target = { closest: (sel) => (sel === '[data-' + attr + ']' ? { dataset: { [attr.replace(/-([a-z])/g, (x, c) => c.toUpperCase())]: String(value) } } : null) };
  ids['tv-panes'].fire('click', { target: target });
}

let picked = '';
const view = new globalThis.VST.TuviView({
  esc: esc,
  industryOf: (s) => ({ VCB: 'Ngân hàng', HPG: 'Kim loại', FPT: 'Phần mềm & Dịch vụ Máy tính', VNM: 'Sản xuất thực phẩm' })[s] || '',
  basket: () => ['VCB', 'HPG', 'FPT', 'VNM', 'VCB'],
  isTradingDay: null,
  onPick: (s) => { picked = s; },
});
view.setSymbol('HPG');

test('chưa có ngày sinh: tab Lá số mời nhập, tab Lịch vẫn vẽ', function () {
  view.show('chart');
  ok(/Nhập ngày giờ sinh/.test(ids['tv-pane-chart'].innerHTML));
  view.show('cal');
  const h = ids['tv-pane-cal'].innerHTML;
  ok(/tv-cal-grid/.test(h) && /Hoàng đạo|Hắc đạo/.test(h));
  balanced(h, 'lịch');
  ok(paneEls[1].hidden && !paneEls[2].hidden, 'ẩn hiện đúng tab');
});

test('có ngày sinh: vẽ đủ 4 tab, HTML cân bằng', function () {
  view.setBirth({ y: 1998, m: 3, d: 15, hour: 4, male: false });
  ['chart', 'cal', 'age', 'trade', 'dich', 'bazi'].forEach(function (t) {
    view.show(t);
    const h = ids['tv-pane-' + t].innerHTML;
    ok(h.length > 500, t + ' có nội dung');
    ok(!/undefined|NaN/.test(h), t + ' không có undefined/NaN');
    balanced(h, t);
  });
  ok(/Cung Mệnh/.test(ids['tv-pane-chart'].innerHTML));
  ok(/Cung phi/.test(ids['tv-pane-age'].innerHTML));
  ok(/Ngày hợp mua HPG/.test(ids['tv-pane-trade'].innerHTML));
  ok((ids['tv-pane-trade'].innerHTML.match(/tv-bk[^"]*" data-sym="VCB"/g) || []).length === 1, 'bỏ mã trùng trong rổ');
  ok(/Quẻ hôm nay cho rổ mã/.test(ids['tv-pane-trade'].innerHTML));
});

test('bấm cung, đổi năm xem, đổi tháng, chọn ngày, chọn mã', function () {
  view.show('chart');
  click('cung', 4);
  ok(/aria-pressed="true"/.test(ids['tv-pane-chart'].innerHTML));
  // "Năm sau" tính từ năm xem đang hiện (năm âm lịch hiện tại), để kiểm thử không hỏng khi qua Tết.
  const cur = /Năm xem \S+ \S+ \((\d{4})\)/.exec(ids['tv-pane-chart'].innerHTML);
  ok(cur, 'có năm xem');
  click('vy', 1);
  const T = globalThis.VST.tuvi, ny = +cur[1] + 1, yc = T.yearCanChi(ny);
  const nyName = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'][yc.can] + ' ' + ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'][yc.chi];
  ok(ids['tv-pane-chart'].innerHTML.indexOf('Năm xem ' + nyName + ' (' + ny + ')') >= 0, 'năm sau ' + nyName);
  click('vy', 0);
  view.show('cal');
  click('cal', 1);
  click('cal', -1);
  click('cal', -1);
  const jd = globalThis.VST.tuvi.jdFromDate(10, 11, 2026);
  click('jd', jd);
  ok(/aria-pressed="true"/.test(ids['tv-pane-cal'].innerHTML));
  balanced(ids['tv-pane-cal'].innerHTML, 'lịch sau khi chọn');
  click('purpose', 'open');
  ok(/tv-picks/.test(ids['tv-pane-cal'].innerHTML), 'có danh sách ngày theo việc');
  balanced(ids['tv-pane-cal'].innerHTML, 'lịch chọn ngày');
  click('purpose', 'open');
  ok(!/tv-picks/.test(ids['tv-pane-cal'].innerHTML), 'bấm lại thì bỏ lọc');
  view.show('chart');
  ok(/Cách cục quanh Mệnh/.test(ids['tv-pane-chart'].innerHTML) && /Vận 12 tháng/.test(ids['tv-pane-chart'].innerHTML));
  ok(/tp3/.test(ids['tv-pane-chart'].innerHTML), 'tô tam phương');
  view.show('age');
  ok(/Xem tuổi hợp với một người/.test(ids['tv-pane-age'].innerHTML));
  view.show('dich');
  ok(/Quẻ chủ/.test(ids['tv-pane-dich'].innerHTML) && /Theo mã HPG/.test(ids['tv-pane-dich'].innerHTML));
  click('dmode', 'time');
  ok(!/số mã/.test(ids['tv-pane-dich'].innerHTML), 'theo giờ không cộng số mã');
  click('dcast', 1);
  click('dmode', 'coin');
  ok(/Gieo 6 lần/.test(ids['tv-pane-dich'].innerHTML));
  click('dcoin', 1);
  ok(/Sáu lần gieo/.test(ids['tv-pane-dich'].innerHTML));
  balanced(ids['tv-pane-dich'].innerHTML, 'đồng xu');
  balanced(ids['tv-pane-dich'].innerHTML, 'kinh dịch');
  view.show('trade');
  click('sym', 'FPT');
  ok(picked === 'FPT');
});

test('nút chuyển tab từ Quẻ mã', function () {
  view.show('que');
  click('tvgo', 'bazi');
  ok(!paneEls[6].hidden && paneEls[0].hidden, 'sang tab Tứ trụ');
});

test('mở rộng và Esc', function () {
  ids['tv-wide'].fire('click');
  ok(ids['tv-panel'].classList.contains('is-wide'));
  docLs.keydown.forEach((f) => f({ key: 'Escape' }));
  ok(!ids['tv-panel'].classList.contains('is-wide'));
});

test('nhiều ngày sinh, nam nữ, giờ khác nhau không lỗi', function () {
  for (let y = 1950; y <= 2020; y += 7) {
    for (let h = 0; h < 12; h += 5) {
      view.setBirth({ y: y, m: (y % 12) + 1, d: (y % 27) + 1, hour: h, male: y % 2 === 0 });
      ['chart', 'age', 'trade', 'bazi'].forEach(function (t) { view.show(t); balanced(ids['tv-pane-' + t].innerHTML, t + ' ' + y); });
    }
  }
});

test('in lá số mở tab riêng với HTML đầy đủ', function () {
  let html = '', opened = 0, notice = '';
  globalThis.Blob = function (parts) { html = parts.join(''); };
  globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
  globalThis.open = () => { opened++; return {}; };
  globalThis.document.baseURI = 'https://example.test/temple.html';
  view.setBirth({ y: 1998, m: 3, d: 15, hour: 4, male: false });
  view.show('chart');
  click('print', 'chart');
  ok(opened === 1, 'mở cửa sổ');
  ok(/<h1>Lá số tử vi<\/h1>/.test(html) && /tv-all" open/.test(html), 'có tiêu đề và luận giải mở sẵn');
  ok(!/data-print/.test(html) && !/tv-yearnav/.test(html), 'bỏ nút');
  const body = html.slice(html.indexOf('<main'), html.indexOf('<script>'));
  balanced(body, 'bản in');
});

console.log((fail ? '✗' : '✓') + ' tuvi-view: ' + pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0); // thoát ngay, không chờ hẹn giờ 60 giây của bản in
