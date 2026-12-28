// Kiểm thử kéo ranh giới biểu đồ – cột phải (js/side-resize.js). Chạy: node tests/side-resize.test.js
const fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
globalThis.window = globalThis;
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.requestAnimationFrame = (f) => { f(); return 0; };
globalThis.addEventListener = () => {};
require('../js/side-resize.js');
const S = VST.sideResize;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n    ' + e.message); } }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }

// Dựng khung 1400px, cột phải mặc định 350px; độ rộng cột theo --side-w như CSS.
function setup() {
  const el = function () {
    const ls = {}, cl = new Set(), props = {};
    return {
      ls, cl, props, kids: [], attrs: {},
      classList: { add: (c) => cl.add(c), contains: (c) => cl.has(c), remove: (c) => cl.delete(c), toggle: (c, on) => (on ? cl.add(c) : cl.delete(c)) },
      style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } },
      setAttribute(k, v) { this.attrs[k] = v; }, appendChild(k) { this.kids.push(k); }, setPointerCapture() {},
      addEventListener: (t, f) => { ls[t] = f; }, removeEventListener: (t) => { delete ls[t]; },
      fire(t, o) { const e = Object.assign({ stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } }, o); if (ls[t]) ls[t](e); return e; },
    };
  };
  globalThis.document = { createElement: el };
  const layout = el(), side = el();
  let draws = 0;
  layout.getBoundingClientRect = () => ({ width: 1400 });
  side.getBoundingClientRect = () => ({ width: layout.cl.has('side-sized') ? parseFloat(layout.props['--side-w']) : 350 });
  S.bind(layout, side, () => { draws++; });
  return { layout, side, bar: side.kids[0], draws: () => draws };
}
const drag = (u, from, to) => {
  u.bar.fire('pointerdown', { button: 0, pointerId: 1, clientX: from });
  u.bar.fire('pointermove', { pointerId: 1, clientX: to });
  u.bar.fire('pointerup', { pointerId: 1, clientX: to });
};

test('kẹp độ rộng: hai bên luôn đủ chỗ', function () {
  eq(S.clamp(500, 1400), 500);
  eq(S.clamp(50, 1400), S.MIN_SIDE);
  eq(S.clamp(5000, 1400), 1400 - S.MIN_MAIN);
  eq(S.clamp(300, 500), S.MIN_SIDE);
});
test('đọc số đã lưu, bỏ số hỏng', function () {
  eq([S.parse('480'), S.parse(null), S.parse(''), S.parse('abc'), S.parse('12'), S.parse('Infinity')], [480, 0, 0, 0, 0, 0]);
});
test('kéo sang trái: cột phải rộng ra, biểu đồ vẽ lại, có lưu', function () {
  const u = setup();
  eq(u.layout.cl.has('side-sized'), false, 'chưa kéo giữ mặc định');
  drag(u, 1050, 900);
  eq([u.layout.props['--side-w'], store[S.KEY], u.layout.cl.has('side-drag')], ['500px', '500', false]);
  if (!u.draws()) throw new Error('chưa vẽ lại biểu đồ');
  drag(u, 900, 1390);
  eq(store[S.KEY], String(S.MIN_SIDE));
});
test('biểu đồ bị kéo hẹp thì gom nút phụ, rộng lại thì trả về', function () {
  delete store[S.KEY];
  const u = setup();
  drag(u, 1050, 500);
  eq([u.layout.props['--side-w'], u.layout.cl.has('main-narrow')], ['900px', true]);
  drag(u, 500, 900);
  eq([u.layout.props['--side-w'], u.layout.cl.has('main-narrow')], ['500px', false]);
});
test('mở lại trang: đúng độ rộng đã chọn; nhấn đúp về mặc định và quên số cũ', function () {
  store[S.KEY] = '620';
  const u = setup();
  eq(u.layout.props['--side-w'], '620px');
  drag(u, 780, 780); // nhấn không kéo
  eq(store[S.KEY], '620');
  u.bar.fire('dblclick');
  eq([u.layout.cl.has('side-sized'), u.layout.props['--side-w'], store[S.KEY]], [false, undefined, undefined]);
});
test('phím mũi tên đổi độ rộng, không lọt xuống biểu đồ', function () {
  const u = setup();
  eq(u.bar.fire('keydown', { key: 'ArrowLeft' }).stopped, true);
  eq(store[S.KEY], '366');
  eq(u.bar.fire('keydown', { key: 'a' }).stopped, false);
  u.bar.fire('keydown', { key: 'Home' });
  eq(store[S.KEY], undefined);
});
test('app.js khai báo sideGrip trước khi khởi động trang (đã gặp: khai báo sau làm trang trắng)', function () {
  const a = read('js/app.js'), i = a.indexOf('let sideGrip');
  if (!(i > 0 && i < a.indexOf('const rt = []'))) throw new Error('khai báo quá muộn');
});
test('CSS cùng số với JS, trang có nạp file trước app.js', function () {
  const css = read('css/style.css');
  if (!css.includes('clamp(' + S.MIN_SIDE + 'px, var(--side-w), calc(100% - ' + (S.MIN_MAIN + 4) + 'px))')) throw new Error('CSS lệch số');
  const h = read('dashboard.html');
  if (!(h.indexOf('js/side-resize.js') > 0 && h.indexOf('js/side-resize.js') < h.indexOf('js/app.js?v='))) throw new Error('thứ tự nạp');
});
console.log('\n' + pass + ' đạt, ' + fail + ' hỏng');
if (fail) process.exit(1);
