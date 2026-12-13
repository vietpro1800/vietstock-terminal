// Kiểm thử hàm thuần của js/chart.js (khối lượng chung khung giá, thu/phóng trục giá, kéo đổi độ cao khung chỉ báo).
// Chạy: node tests/chart.test.js
const path = require('path');
global.window = global;
global.document = { documentElement: {} };
global.getComputedStyle = () => ({ getPropertyValue: () => '' });
require(path.join(__dirname, '..', 'js', 'chart.js')); // không có klinecharts: chỉ nạp hàm thuần
const T = VST.chartTools;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b) { if (a !== b) throw new Error('mong ' + b + ', nhận ' + a); }
function near(a, b) { if (Math.abs(a - b) > 1e-9) throw new Error('mong ' + b + ', nhận ' + a); }

test('volRange: cột KL cao nhất chiếm 20% dưới cùng khung giá, từ 0', function () {
  const r = T.volRange({ defaultRange: { realTo: 5e6 } });
  eq(r.from, 0); eq(r.realFrom, 0); eq(r.displayFrom, 0);
  near(r.to, 25e6); near(r.realTo, 25e6); near(r.range, 25e6); near(5e6 / r.realTo, 0.2);
  eq(T.volRange({ defaultRange: { realTo: 0 } }).to, 5); // không có KL: vẫn là khoảng hợp lệ
});

test('yZoomFactor: không kéo = 1, kéo xuống phóng, kéo lên thu, đối xứng', function () {
  eq(T.yZoomFactor(0), 1);
  if (!(T.yZoomFactor(100) > 1 && T.yZoomFactor(-100) < 1)) throw new Error('sai chiều');
  near(T.yZoomFactor(120) * T.yZoomFactor(-120), 1);
});

test('patchYZoom: hệ số như nhau ở mọi độ cao trên trang (khung chỉ báo dưới cùng không còn chậm)', function () {
  const seen = [];
  const mk = (start) => ({ _chartEvent: { _yAxisStartScaleDistance: start, _processYAxisScalingEvent: function (w, e) { seen.push(e.pageY / this._yAxisStartScaleDistance); } } });
  const top = mk(100), bottom = mk(800);
  eq(T.patchYZoom(top), true); eq(T.patchYZoom(bottom), true);
  eq(T.patchYZoom(top), false); // không bọc 2 lần
  top._chartEvent._processYAxisScalingEvent(null, { pageY: 150 });
  bottom._chartEvent._processYAxisScalingEvent(null, { pageY: 850 });
  near(seen[0], seen[1]); near(seen[0], T.yZoomFactor(50));
  eq(T.patchYZoom({}), false); // thư viện đổi: giữ nguyên
});

test('paneHeightFor: kéo đổi độ cao trong giới hạn 40–480 px và chỗ trống của khung giá', function () {
  eq(T.paneHeightFor(96, 50, 500), 146);
  eq(T.paneHeightFor(96, -200, 500), 40);
  eq(T.paneHeightFor(96, 1000, 500), 480);
  eq(T.paneHeightFor(96, 100, 30), 126); // khung giá chỉ còn 30 px để nhường
  eq(T.paneHeightFor(96, 10, -50), 96);  // không còn chỗ: không cao thêm
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
