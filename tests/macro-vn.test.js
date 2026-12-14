// Kiểm thử js/macro-vn.js (số liệu tháng Việt Nam và các ước tính của tab Vĩ mô → Việt Nam): node tests/macro-vn.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'macro-vn.js'));
const mv = globalThis.VST.macroVn;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg || 'lệch') + ': ' + a + ' ≠ ' + b); }

// Kho giả: 24 tháng 2025-01 → 2026-12 (đến 2026-11 có số).
function rows(series, start, values) {
  return values.map(function (v, i) { return { series: series, period: mv.addMonths(start, i) + '-01', value: v }; });
}

test('toStore, tháng, lũy kế, kỳ mới nhất', function () {
  const st = mv.toStore([
    { series: 'xk.total.m', period: '2026-11-01', value: 40000 },
    { series: 'xk.total.ytd', period: '2026-10-01', value: 380000 },
    { series: 'xk.total.ytd', period: '2026-11-01', value: 420000 },
    { series: 'nk.total.m', period: '2026-11-01', value: 38000 },
    { series: 'nk.total.ytd', period: '2026-11-01', value: 400000 },
    { series: 'iip.total.yoy', period: '2026-10-01', value: 9.1 },
    { series: 'bad', period: 'x', value: 1 },
    { series: 'nan', period: '2026-11-01', value: 'abc' },
  ]);
  eq(mv.val(st, 'xk.total.m', '2026-11'), 40000);
  ok(!st.bad && !st.nan, 'bỏ dòng hỏng');
  eq(mv.lastPeriod(st), '2026-11');
  eq(mv.monthly(st, 'nk.total', '2026-11'), 38000);
  eq(mv.balance(st, '2026-11', false), 2000);
  eq(mv.balance(st, '2026-11', true), 20000);
  const st2 = mv.toStore([{ series: 'a.ytd', period: '2026-01-01', value: 5 }, { series: 'a.ytd', period: '2026-02-01', value: 12 }]);
  eq(mv.monthly(st2, 'a', '2026-02'), 7, 'tháng = lũy kế − lũy kế tháng trước');
  eq(mv.monthly(st2, 'a', '2026-01'), 5, 'tháng 1 = lũy kế');
  eq(mv.addMonths('2026-11', 3), '2027-02');
  eq(mv.addMonths('2026-01', -1), '2025-12');
  eq(mv.monthsBack('2026-02', 3).join(','), '2025-12,2026-01,2026-02');
  eq(mv.monthLabel('2026-03'), 'T3/2026');
});

test('ytdCurve theo tháng của năm', function () {
  const st = mv.toStore(rows('vdt.total.ytd', '2026-01', [10, 25, 45]));
  const c = mv.ytdCurve(st, 'vdt.total', 2026);
  eq(c.length, 12); eq(c[2], 45); eq(c[3], null);
});

test('Holt: chuỗi tuyến tính được nối dài đúng hướng, khoảng sai số nới rộng', function () {
  const y = [];
  for (let i = 0; i < 24; i++) y.push(2 + 0.1 * i);
  const r = mv.holt(y, 6);
  ok(r, 'có kết quả');
  eq(r.fc.length, 6);
  ok(r.fc[0] > y[23] && r.fc[0] < y[23] + 0.2, 'bước 1 tăng nhẹ: ' + r.fc[0]);
  ok(r.fc[5] > r.fc[0], 'vẫn tăng');
  ok(r.fc[5] < y[23] + 0.6, 'xu hướng giảm dần (damped)');
  for (let i = 0; i < 6; i++) ok(r.lo[i] <= r.fc[i] && r.hi[i] >= r.fc[i], 'khoảng bao quanh');
  ok(r.hi[5] - r.lo[5] >= r.hi[0] - r.lo[0], 'xa hơn thì rộng hơn');
  eq(mv.holt([1, 2, 3], 3), null, 'quá ngắn');
});

test('forecastSeries dùng đoạn liên tục cuối, khóa tháng kế tiếp', function () {
  const vals = [];
  for (let i = 0; i < 20; i++) vals.push(3 + Math.sin(i / 3));
  const st = mv.toStore(rows('cpi.total.yoy', '2025-04', vals));
  const f = mv.forecastSeries(st, 'cpi.total.yoy', 6);
  eq(f.end, '2026-11');
  eq(f.keys[0], '2026-12'); eq(f.keys[5], '2027-05');
  eq(f.histValues.length, 20);
  eq(mv.forecastSeries(st, 'khong.co', 6), null);
});

test('CPI tháng tới theo hiệu ứng nền', function () {
  // mom 0,2%/tháng đều, riêng 12/2025 tăng 1% → tháng 12/2026 nền cao, CPI so cùng kỳ giảm.
  const mom = [];
  for (let i = 0; i < 23; i++) mom.push(mv.addMonths('2025-01', i) === '2025-12' ? 1 : 0.2);
  const st = mv.toStore(rows('cpi.total.mom', '2025-01', mom).concat([{ series: 'cpi.total.yoy', period: '2026-11-01', value: 3.2 }]));
  const c = mv.cpiNext(st);
  eq(c.key, '2026-12'); eq(c.from, '2026-11'); eq(c.base, 1);
  near(c.momAssumed, (1 + 0.2) / 2, 1e-9, 'trung bình cùng tháng (1) và 3 tháng gần nhất (0,2)');
  near(c.yoy, ((1.032 * 1.006) / 1.01 - 1) * 100, 1e-9);
  ok(c.yoy < 3.2, 'nền cao kéo xuống');
  ok(c.lo < c.yoy && c.hi > c.yoy);
  const thin = mv.toStore([{ series: 'cpi.total.yoy', period: '2026-11-01', value: 3 }]);
  eq(mv.cpiNext(thin).missing, 'mom');
  eq(mv.cpiNext({}), null);
});

test('kịch bản giá dầu và tỷ giá dùng tham số giả định', function () {
  const r = mv.scenario(10, 1);
  near(r.oil, 10 * 0.035 * 0.7 * 1.3, 1e-12);
  near(r.fx, 0.12, 1e-12);
  near(r.total, r.oil + r.fx, 1e-12);
  eq(mv.scenario(0, 0).total, 0);
  near(mv.scenario(-20, 0, { oilPass: 1, indirect: 0 }).oil, -0.7, 1e-12);
});

test('nhiệt kế kinh tế: tăng tốc, chậm lại, lạm phát so mốc', function () {
  const up = [1, 1, 1, 5, 6, 7];
  const dn = [8, 8, 8, 3, 2, 1];
  const mk = function (a) {
    return [].concat(rows('iip.total.yoy', '2026-06', a), rows('xk.total.yoy', '2026-06', a), rows('nk.total.yoy', '2026-06', a),
      rows('retail.total.yoy', '2026-06', a), rows('vdt.total.ytd_yoy', '2026-06', a));
  };
  const c1 = mv.cycle(mv.toStore(mk(up).concat([{ series: 'cpi.total.yoy', period: '2026-11-01', value: 3.1 }])));
  eq(c1.end, '2026-11'); eq(c1.growth, 'up'); eq(c1.score, 5); eq(c1.inflation, 'up', 'dưới mốc 4,5 − 0,5');
  eq(c1.items[0].state, 'up'); near(c1.items[0].now, 6, 1e-9); near(c1.items[0].diff, 5, 1e-9);
  const c2 = mv.cycle(mv.toStore(mk(dn).concat([{ series: 'cpi.total.yoy', period: '2026-11-01', value: 4.8 }])));
  eq(c2.growth, 'down'); eq(c2.inflation, 'down', 'vượt mốc');
  const c3 = mv.cycle(mv.toStore(rows('iip.total.yoy', '2026-06', [5, 5, 5, 5, 5, 5])), { cpiTarget: 4 });
  eq(c3.growth, 'flat'); eq(c3.items[1].state, null, 'thiếu số'); eq(c3.inflation, null);
  eq(mv.cycle({}), null);
});

test('bảng tóm tắt: đơn vị, cán cân, chỉ số', function () {
  const st = mv.toStore([
    { series: 'xk.total.m', period: '2026-11-01', value: 40000 }, { series: 'xk.total.yoy', period: '2026-11-01', value: 12.5 },
    { series: 'xk.total.ytd', period: '2026-11-01', value: 420000 }, { series: 'nk.total.m', period: '2026-11-01', value: 38000 },
    { series: 'nk.total.ytd', period: '2026-11-01', value: 400000 },
    { series: 'iip.total.yoy', period: '2026-11-01', value: 10.8 }, { series: 'iip.total.mom', period: '2026-11-01', value: 2.3 },
    { series: 'vdt.total.ytd', period: '2026-11-01', value: 700000 }, { series: 'vdt.total.ytd_plan', period: '2026-11-01', value: 60.5 },
    { series: 'cpi.total.yoy', period: '2026-11-01', value: 3.2 }, { series: 'cpi.total.avg', period: '2026-11-01', value: 3.4 },
    { series: 'fdi.real.ytd', period: '2026-11-01', value: 26.8 },
  ]);
  const s = mv.summary(st, '2026-11');
  const by = function (l) { return s.find(function (r) { return r.label.indexOf(l) === 0; }); };
  eq(by('Xuất khẩu').m, 40); eq(by('Xuất khẩu').mYoy, 12.5); eq(by('Xuất khẩu').ytd, 420);
  eq(by('Cán cân').m, 2); eq(by('Cán cân').ytd, 20);
  eq(by('Chỉ số sản xuất').mYoy, 10.8); eq(by('Chỉ số sản xuất').mom, 2.3);
  eq(by('Vốn đầu tư').ytd, 700); eq(by('Vốn đầu tư').plan, 60.5);
  eq(by('Chỉ số giá').mYoy, 3.2); eq(by('Chỉ số giá').ytdYoy, 3.4);
  eq(by('FDI thực hiện').ytd, 26.8); eq(by('FDI thực hiện').m, null);
  eq(by('Khách quốc tế').m, null, 'thiếu số để trống');
});

test('xếp hạng mặt hàng, bỏ mục thiếu số', function () {
  const st = mv.toStore([
    { series: 'xk.elec.ytd', period: '2026-11-01', value: 90000 }, { series: 'xk.elec.ytd_yoy', period: '2026-11-01', value: 30 },
    { series: 'xk.phone.ytd', period: '2026-11-01', value: 55000 }, { series: 'xk.rice.ytd', period: '2026-11-01', value: 4000 },
  ]);
  const r = mv.ranked(st, mv.XK_ITEMS, 'ytd', '2026-11', 'ytd_yoy');
  eq(r.length, 3); eq(r[0].s, 'xk.elec'); eq(r[0].extra, 30); eq(r[2].s, 'xk.rice'); eq(r[1].extra, null);
});

test('file cần nạp: chỉ file mới nhất của mỗi kỳ, bỏ file đã xong, thử lại file lỗi sau 7 ngày', function () {
  const list = [
    { url: 'a1', y: 2026, m: 9, date: '2026-10-06T08:00:00', post: 1 },
    { url: 'a2', y: 2026, m: 9, date: '2026-10-07T08:00:00', post: 1 },
    { url: 'b', y: 2026, m: 10, date: '2026-11-03T08:00:00', post: 2 },
    { url: 'c', y: 2026, m: 11, date: '2026-12-03T08:00:00', post: 3 },
    { url: 'd', y: 2026, m: 8, date: '2026-09-06T08:00:00', post: 4 },
  ];
  const now = Date.parse('2026-12-13T00:00:00Z');
  const done = [
    { url: 'b', ok: true, processed_at: '2026-11-04T00:00:00Z' },
    { url: 'c', ok: false, processed_at: '2026-12-12T00:00:00Z' },
    { url: 'd', ok: false, processed_at: '2026-11-01T00:00:00Z' },
  ];
  const p = mv.pendingFiles(list, done, now).map(function (f) { return f.url; });
  eq(p.join(','), 'a2,d');
});

test('file mới nhất của kỳ đọc lỗi (bản tiếng Anh) → lùi về file cũ hơn cùng kỳ', function () {
  const list = [
    { url: 'vi', y: 2026, m: 1, date: '2026-02-06T08:00:00', post: 1 },
    { url: 'en', y: 2026, m: 1, date: '2026-03-01T14:00:00', post: 2 },
    { url: 'q-ok', y: 2026, m: 3, date: '2026-04-14T08:00:00', post: 3 },
    { url: 'q-en', y: 2026, m: 3, date: '2026-04-16T08:00:00', post: 4 },
  ];
  const now = Date.parse('2026-12-14T00:00:00Z');
  const done = [
    { url: 'en', ok: false, processed_at: '2026-12-13T00:00:00Z' },
    { url: 'q-en', ok: false, processed_at: '2026-11-01T00:00:00Z' },
    { url: 'q-ok', ok: true, processed_at: '2026-12-14T00:00:00Z' },
  ];
  eq(mv.pendingFiles(list, done, now).map(function (f) { return f.url; }).join(','), 'vi', 'kỳ đã có file đọc được thì không thử lại file lỗi');
});

console.log('macro-vn: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
