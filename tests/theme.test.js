// Kiểm thử js/theme.js (giao diện sáng / tối) với DOM giả: node tests/theme.test.js
const path = require('path');
const FILE = path.join(__dirname, '..', 'js', 'theme.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

// Nạp lại theme.js trong môi trường giả: stored = giá trị localStorage, osLight = hệ điều hành đang sáng, fixed = data-theme-fixed.
function load(stored, osLight, fixed, extra) {
  const attrs = {};
  const store = Object.assign(stored == null ? {} : { 'vst.theme': stored }, extra && extra.store);
  const classes = new Set(extra && extra.classes);
  if (fixed) attrs['data-theme-fixed'] = '';
  const handlers = {};
  globalThis.window = globalThis;
  globalThis.VST = undefined;
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  globalThis.matchMedia = () => ({ matches: !!osLight, addEventListener() {} });
  globalThis.addEventListener = (type, fn) => { handlers[type] = fn; };
  globalThis.document = {
    documentElement: {
      hasAttribute: (k) => k in attrs, getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = v; },
      classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c) },
    },
    querySelector: () => null,
    addEventListener() {},
  };
  delete require.cache[FILE];
  require(FILE);
  return { theme: globalThis.VST.theme, attrs: attrs, store: store, classes: classes, fire: (type, ev) => handlers[type](ev) };
}

test('mặc định tối; giá trị lạ cũng là tối', function () {
  eq(load(null).attrs['data-theme'], 'dark');
  eq(load('blue').theme.mode(), 'dark');
});

test('set: đổi thuộc tính, lưu lựa chọn, gọi onChange khi màu thực tế đổi', function () {
  const e = load('dark', false);
  const got = [];
  e.theme.onChange((r) => got.push(r));
  e.theme.set('light');
  eq(e.attrs['data-theme'], 'light');
  eq(e.store['vst.theme'], 'light');
  e.theme.set('system'); // hệ điều hành tối → về tối
  e.theme.set('dark');   // không đổi màu thực tế → không gọi
  eq(got.join(','), 'light,dark');
  e.theme.set('nonsense');
  eq(e.store['vst.theme'], 'dark');
});

test('system theo hệ điều hành; next xoay vòng Tối → Sáng → Hệ thống', function () {
  const e = load('system', true);
  eq(e.theme.resolved(), 'light');
  eq(e.theme.next(), 'dark');
  eq(load('dark').theme.next(), 'light');
  eq(load('light').theme.next(), 'system');
});

test('trang data-theme-fixed luôn tối', function () {
  const e = load('light', true, true);
  eq(e.attrs['data-theme'], 'dark');
  eq(e.theme.fixed, true);
});

test('Đồ thị kỹ thuật (fa-theme) đổi theo nút chung; khóa cũ vst.chart.bg bị xóa, không còn tác dụng', function () {
  const e = load('light', false, false, { store: { 'vst.chart.bg': 'light' }, classes: ['fa-theme'] });
  eq(e.attrs['data-theme'], 'light');
  eq('vst.chart.bg' in e.store, false);
  eq(e.classes.has('chart-light'), false);
  const d = load('dark', false, false, { store: { 'vst.chart.bg': 'light' }, classes: ['fa-theme'] });
  eq(d.attrs['data-theme'], 'dark');
});

test('khung khóa theo trang con: lock(\'light\') / lock(true) / lock(false)', function () {
  const e = load('dark');
  e.theme.lock('light'); eq(e.attrs['data-theme'], 'light');
  e.theme.lock(true); eq(e.attrs['data-theme'], 'dark');
  e.store['vst.theme'] = 'light';
  e.theme.lock(false); eq(e.attrs['data-theme'], 'light');
});

test('khung đổi giao diện → trang con nhận sự kiện storage và đổi theo', function () {
  const e = load('dark');
  e.store['vst.theme'] = 'light';
  e.fire('storage', { key: 'vst.theme' });
  eq(e.attrs['data-theme'], 'light');
});

test('màu nhấn: mặc định Lam, không chèn CSS; id lạ cũng là Lam', function () {
  const e = load(null);
  eq(e.theme.accent(), 'blue');
  eq(e.theme.accentCss('blue'), '');
  eq(load(null, false, false, { store: { 'vst.accent': 'xyz' } }).theme.accent(), 'blue');
});

test('màu nhấn: CSS đè --accent hex 6 ký tự cho cả bản tối và sáng, lưu localStorage', function () {
  const e = load(null);
  e.theme.ACCENTS.forEach(function (x) {
    [x.dark, x.light].forEach(function (c) { c.forEach(function (h) { eq(/^#[0-9a-f]{6}$/.test(h), true, x.id + ' ' + h); }); });
  });
  const css = e.theme.accentCss('cyan');
  eq(css.indexOf(':root:root { --accent: #22b8e6;') === 0, true, 'bản tối');
  eq(css.indexOf('html[data-theme="light"]:root:root { --accent: #0284c7;') > 0, true, 'bản sáng');
  eq(/--ring: 0 0 0 3px rgba\(34, 184, 230, 0\.28\)/.test(css), true, 'vòng tiêu điểm theo màu');
  e.theme.setAccent('cyan');
  eq(e.store['vst.accent'], 'cyan');
  eq(e.theme.accent(), 'cyan');
  e.theme.setAccent('khong-co');
  eq(e.store['vst.accent'], 'cyan');
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
