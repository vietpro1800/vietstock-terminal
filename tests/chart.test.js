// Kiểm thử hàm thuần của js/chart.js (khối lượng chung khung giá, thu/phóng trục giá, kéo đổi độ cao khung chỉ báo).
// Chạy: node tests/chart.test.js
const path = require('path');
const assert = require('assert');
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

test('thang log: giá dưới 1 không thành số âm, đổi đi đổi lại khớp, khoảng rộng có đủ mốc cả nửa dưới', function () {
  const A = T.LOG_AXIS;
  [0.0002, 0.51, 1, 1.84, 1566.5].forEach((v) => { near(A.realValueToDisplayValue(A.displayValueToRealValue(v)) / v, 1); near(A.realValueToValue(A.valueToRealValue(v, {})) / v, 1); });
  const lo = Math.log10(0.4), range = { realFrom: lo, realRange: Math.log10(35) - lo };
  if (!(A.valueToRealValue(-3, { range: range }) < lo)) throw new Error('giá trị âm phải nằm dưới khung');
  const d = [{ text: '4,00', value: '4', coord: 300 }, { text: '8,00', value: '8', coord: 200 }];
  const t = A.createTicks({ range: range, bounding: { height: 500 }, defaultTicks: d });
  eq(t.map((x) => x.text).join(' '), '0,50 0,70 1,00 1,50 2,00 3,00 5,00 7,00 10,00 15,00 20,00 30,00');
  for (let i = 1; i < t.length; i++) if (!(t[i - 1].coord - t[i].coord >= 30)) throw new Error('mốc đè nhau');
  eq(A.createTicks({ range: { realFrom: 1, realRange: 0.2 }, bounding: { height: 500 }, defaultTicks: d }), d);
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


test('cleanDrawing: hình AI Art đã sửa giữ màu, chữ, nhãn, dấu nguồn; bỏ trường lạ', function () {
  const d = T.cleanDrawing({ name: 'vstAutoLine', points: [{ timestamp: 1, value: 2 }, { timestamp: 3, value: 4 }],
    extendData: { color: '#089981', text: 'Hỗ trợ', extend: 'right', textAt: 'edge', src: 'trend|vstAutoLine|1|2.000', edge: 220, fixed: true, evil: '<b>' } });
  eq(d.extendData.color, '#089981'); eq(d.extendData.text, 'Hỗ trợ'); eq(d.extendData.extend, 'right');
  eq(d.extendData.src, 'trend|vstAutoLine|1|2.000');
  eq(d.extendData.edge, undefined); eq(d.extendData.fixed, undefined); eq(d.extendData.evil, undefined);
  const z = T.cleanDrawing({ name: 'vstAutoPath', points: [{ timestamp: 1, value: 2 }], extendData: { labels: ['X', 5, 'A'], color: 'red', title: 'Gartley' } });
  eq(z.extendData.labels.join(','), 'X,,A'); eq(z.extendData.color, undefined); eq(z.extendData.title, 'Gartley');
  const f = T.cleanDrawing({ name: 'vstFibExt', points: [{ timestamp: 1, value: 2 }], extendData: { src: 'fibExt|vstFibExt|1|2.000', x: 1 } });
  eq(f.extendData.src, 'fibExt|vstFibExt|1|2.000'); eq(f.extendData.x, undefined);
  eq(T.cleanDrawing({ name: 'vstAutoPlan', points: [{ timestamp: 1, value: 2 }] }), null); // kịch bản chỉ xem, không lưu
});

test('autoSig: theo mục, loại hình và điểm đầu (làm tròn 4 chữ số)', function () {
  const a = T.autoSig({ _k: 'sr', name: 'vstAutoZone', points: [{ timestamp: 10, value: 23.4567 }, { timestamp: 10, value: 1 }] });
  eq(a, 'sr|vstAutoZone|10|23.46');
  eq(T.autoSig({ _k: 'sr', name: 'vstAutoZone', points: [{ timestamp: 10, value: 23.4571 }, { timestamp: 99, value: 5 }] }), a);
});

test('nét bàn tay: đường kéo dài tới mép phải, vùng là khung chữ nhật, cắt phần bên trái khung nhìn', function () {
  const l = T.AUTO_STROKE.vstAutoLine([{ x: 10, y: 10 }, { x: 20, y: 20 }], { extend: 'right' }, 100);
  eq(l[1].x, 100); near(l[1].y, 100);
  const z = T.AUTO_STROKE.vstAutoZone([{ x: 10, y: 10 }, { x: 10, y: 30 }], { toEdge: true }, 100);
  eq(z.length, 5); eq(z[1].x, 100); eq(z[2].y, 30);
  const c = T.clipStroke([{ x: -10, y: 0 }, { x: 10, y: 20 }], 100, 100);
  eq(c[0].x, 0); near(c[0].y, 10);
  eq(T.clipStroke([{ x: -10, y: 0 }, { x: -5, y: 5 }], 100, 100), null); // ngoài khung nhìn: hiện ngay
  eq(T.AUTO_STROKE.vstAutoLine([{ x: NaN, y: 1 }, { x: 2, y: 2 }], {}, 100), null);
});

test('công cụ vẽ: 7 nhóm, ≥ 75 công cụ, tên không trùng, hình mới lưu / khôi phục được', function () {
  eq(T.GROUPS.length, 7);
  const names = [].concat.apply([], T.GROUPS.map((g) => g.tools.map((t) => t.name)));
  if (names.length < 75) throw new Error('chỉ có ' + names.length + ' công cụ');
  eq(new Set(names).size, names.length);
  ['vstGannFan', 'vstXabcd', 'vstElliottImpulse', 'vstFrvp', 'vstAvp', 'vstArrowLeft', 'vstArrowRight', 'vstArrowMarker', 'vstPin', 'vstComment', 'vstFibSpeedArcs', 'vstForecast', 'vstGhostFeed', 'vstAnchoredVwap', 'horizontalSegment'].forEach((n) => { if (!T.TOOLS[n]) throw new Error('thiếu ' + n); });
  const e = T.cleanDrawing({ name: 'vstEmoji', points: [{ timestamp: 1, value: 2 }], extendData: { text: '🚀', x: 1 } });
  eq(e.extendData.text, '🚀'); eq(e.extendData.x, undefined);
  const h = T.cleanDrawing({ name: 'vstHeadShoulders', points: [1, 2, 3, 4, 5, 6, 7].map((k) => ({ timestamp: k, value: k })) });
  eq(h.points.length, 7);
  eq(T.cleanDrawing({ name: 'verticalRayLine', points: [{ timestamp: 1, value: 2 }] }).name, 'verticalRayLine'); // tên cũ vẫn đọc được
});

test('patternShapes: mẫu hình từ trang Quét mẫu hình → đường, nhãn phiên báo, mục tiêu, cắt lỗ', function () {
  const data = [1, 2, 3, 4, 5].map((d) => ({ timestamp: d * 86400000, open: 10, high: 11, low: 9, close: 10 }));
  const m = { symbol: 'HPG', label: 'Hai đáy', dir: 1, t: 4 * 86400, stop: 9, target: 13,
    geo: { path: [[86400, 9, 'Đáy 1'], [2 * 86400, 11, ''], [3 * 86400, 9, 'Đáy 2']], lines: [[2 * 86400, 11, 4 * 86400, 11]], level: 11 } };
  const s = T.patternShapes(m, data, { up: '#00ff00', down: '#ff0000', ref: '#ffff00', accent: '#0000ff', room: 0 });
  eq(s.map((x) => x.name).join(','), 'vstAutoLine,vstAutoPath,vstAutoMark,vstAutoLine,vstAutoLine');
  eq(s[2].points[0].timestamp, 4 * 86400000); eq(s[2].points[0].value, 9); eq(s[2].ext.pos, 'below');
  eq(s[3].ext.color, '#00ff00'); eq(s[4].ext.color, '#ff0000');
  eq(s.every((x) => x.ext.fixed), true);
  // Mẫu bắt đầu trước nến đầu của biểu đồ: kẹp về nến đầu, không văng ra ngoài.
  m.geo.path[0][0] = -86400;
  eq(T.patternShapes(m, data, {})[1].points[0].timestamp, 86400000);
});

test('replayStart: bắt đầu ở 2/3 vùng nhìn, luôn còn nến trước và sau', function () {
  eq(T.replayStart(300, 180, 300), 260);
  eq(T.replayStart(300), 200);            // không có vùng nhìn: 2/3 dữ liệu
  eq(T.replayStart(300, 299, 400), 298);  // không vượt nến áp cuối
  eq(T.replayStart(300, 0, 1), 1);        // ít nhất 1 nến hiện
  eq(T.replayStart(3), 1);
  eq(T.replayStart(1), 0);
});

test('compareSeries: khớp theo thời gian, thiếu phiên lấy giá trước, bắt đầu cùng giá mã chính', function () {
  const main = [1, 2, 3, 4].map((d) => ({ timestamp: d * 86400000, close: [10, 11, 12, 13][d - 1] }));
  const bars = [{ time: 2 * 86400, close: 1000 }, { time: 4 * 86400, close: 1100 }, { time: 3 * 86400 + 3600, close: 1050 }];
  const r = T.compareSeries(main, bars);
  eq(r.value[0], null); eq(r.raw[0], null);  // chưa có dữ liệu so sánh
  near(r.value[1], 11);                       // nến chung đầu tiên = giá mã chính
  eq(r.raw[2], 1000);                         // phiên 3 chưa có (nến 3h sau) → giữ giá trước
  near(r.value[3], 11 * 1.1);                 // +10% như mã so sánh
  eq(T.compareSeries(main, []).value.every((v) => v === null), true);
  const r2 = T.compareSeries(main, bars, 3);  // đặt gốc ở nến 4 (đầu vùng nhìn)
  near(r2.value[3], 13); near(r2.value[1], 13 / 1.1);
});

test('drawingRows: tên công cụ, chữ rút gọn, khóa / ẩn, AI Art', function () {
  const name = Object.keys(T.TOOLS)[0];
  const rows = T.drawingRows([
    { id: 'a', name: name, points: [{ timestamp: 1000, value: 1 }], lock: true },
    { id: 'b', name: 'vstAutoLine', points: [], extendData: { obj: 'Kháng cự   xu hướng', src: 'trend' }, visible: false },
    { id: 'c', name: 'không-có', points: [], extendData: 'x'.repeat(60) },
  ]);
  eq(rows.length, 3);
  eq(rows[0].label, T.TOOLS[name].label); eq(rows[0].lock, true); eq(rows[0].visible, true); eq(rows[0].time, 1000);
  eq(rows[1].label, 'Hình AI Art'); eq(rows[1].auto, true); eq(rows[1].text, 'Kháng cự xu hướng'); eq(rows[1].visible, false); eq(rows[1].time, null);
  eq(rows[2].label, 'không-có'); eq(rows[2].text.length, 40);
  eq(T.drawingRows(null).length, 0);
});


test('renkoOf: gạch cỡ ATR 14, gạch cùng nến lệch 1 ms, đảo chiều cần 2 box', function () {
  const bars = [];
  for (let i = 0; i < 30; i++) { const c = 10 + (i < 20 ? i : 40 - i); bars.push({ timestamp: i * 1000, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 100 }); }
  const r = T.renkoOf(bars);
  if (!r.length) throw new Error('không có gạch');
  for (let i = 1; i < r.length; i++) if (!(r[i].timestamp > r[i - 1].timestamp)) throw new Error('thời gian không tăng');
  const box = Math.abs(r[0].close - r[0].open);
  r.forEach((x) => { if (Math.abs(Math.abs(x.close - x.open) - box) > 1e-9) throw new Error('gạch khác cỡ'); });
  eq(r[0].close > r[0].open, true);
  eq(r[r.length - 1].close < r[r.length - 1].open, true);
});
test('lineBreakOf: đường mới theo xu hướng, đảo chiều khi vượt cực trị 3 đường', function () {
  const cl = [10, 11, 12, 13, 12.5, 12.2, 9.9, 9.5];
  const r = T.lineBreakOf(cl.map((c, i) => ({ timestamp: i, open: c, high: c, low: c, close: c, volume: 1 })), 3);
  eq(r.map((x) => x.close).join(','), '11,12,13,9.9,9.5');
  eq(r[3].open, 12); // đảo chiều: mở từ đáy đường cuối (12), cần đóng dưới đáy 3 đường gần nhất (10)
});

test('parseSpread / combineSpread: tỉ số và chênh lệch hai mã theo cùng thời điểm', function () {
  eq(JSON.stringify(T.parseSpread(' vcb / bid ')), '{"a":"VCB","op":"/","b":"BID"}');
  eq(T.parseSpread('HPG-HSG').op, '-');
  eq(T.parseSpread('HPG'), null);
  eq(T.parseSpread('HPG/HPG'), null);
  const A = [{ time: 1, open: 10, high: 12, low: 9, close: 11, volume: 5 }, { time: 2, open: 11, high: 13, low: 10, close: 12, volume: 5 }, { time: 3, open: 12, high: 12, low: 11, close: 11, volume: 5 }];
  const B = [{ time: 2, open: 5, high: 6, low: 4, close: 6, volume: 1 }, { time: 3, open: 4, high: 5, low: 4, close: 5, volume: 1 }];
  const r = T.combineSpread(A, B, '/');
  eq(r.length, 2); eq(r[0].time, 2); eq(r[0].close, 2); eq(r[1].close, 2.2); eq(r[0].volume, 0);
  eq(r[0].high >= Math.max(r[0].open, r[0].close), true);
  eq(T.combineSpread(A, B, '-')[1].close, 6);
});

test('customTf / groupBars: khung tùy chỉnh 2 giờ, 3 ngày gộp từ khung gốc', function () {
  const tfs = { '1': { resolution: '1', days: 3, intraday: true }, '5': { resolution: '5', days: 10, intraday: true }, '15': { resolution: '15', days: 20, intraday: true },
    '30': { resolution: '30', days: 45, intraday: true }, '60': { resolution: '60', days: 90, intraday: true }, D: { resolution: 'D', days: 1095 }, W: { resolution: 'D', days: 3650, aggregate: 'week' }, M: { resolution: 'D', days: 7300, aggregate: 'month' } };
  const h2 = T.customTf('120', tfs);
  eq(h2.resolution, '60'); eq(h2.mult, 2); eq(h2.label, '2 giờ');
  eq(T.customTf('45', tfs).resolution, '15');
  eq(T.customTf('7', tfs).resolution, '1');
  eq(T.customTf('60', tfs), null); // trùng khung gốc thì không phải khung tùy chỉnh
  eq(T.customTf('3D', tfs).mult, 3);
  eq(T.customTf('3M', tfs).aggregate, 'month');
  eq(T.customTf('1D', tfs), null);
  eq(T.periodOf(h2).span + T.periodOf(h2).type, '2hour');
  // Nến 1 giờ 9h, 10h, 11h, 13h, 14h (giờ VN) của một ngày → khối 2 giờ từ 0h: 8–10 (9h), 10–12 (10h, 11h), 12–14 (13h), 14–16 (14h).
  const d0 = Date.UTC(2026, 11, 24) / 1000 - 7 * 3600; // 0h giờ VN
  const bars = [9, 10, 11, 13, 14].map((h, i) => ({ time: d0 + h * 3600, open: 10 + i, high: 11 + i, low: 9 + i, close: 10.5 + i, volume: 100 }));
  const g = T.groupBars(bars, h2);
  eq(g.length, 4); eq(g[1].open, 11); eq(g[1].close, 12.5); eq(g[1].high, 13); eq(g[1].volume, 200);
  const days = [1, 2, 3, 4, 5, 6, 7].map((x) => ({ time: x * 86400, open: x, high: x + 1, low: x - 1, close: x, volume: 1 }));
  const g3 = T.groupBars(days, T.customTf('3D', tfs));
  eq(g3.map((x) => x.close).join(','), '1,4,7'); // gom 3 nến tính từ nến cuối ngược về
});

test('kagiOf / pnfOf: đảo chiều theo ATR 14, cột X / O 3 hộp', function () {
  const cl = [10, 11, 12, 13, 14, 15, 14, 13, 12, 11, 10, 11, 12, 13, 14, 15, 16, 17];
  const bars = cl.map((c, i) => ({ timestamp: i * 1000, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 10 }));
  // ATR 14 = 1,5 (biên 1 + bước 1, lớn nhất 1,5) → đảo chiều / hộp = 1,5
  const k = T.kagiOf(bars);
  eq(k.length, 3);
  eq(k[0].open, 10); eq(k[0].close, 15); eq(k[1].close, 10); eq(k[2].close, 17);
  eq(k[2]._yang, true); eq(k[1]._yang, false);
  for (let i = 1; i < k.length; i++) eq(k[i].timestamp > k[i - 1].timestamp, true);
  const p = T.pnfOf(bars, 3);
  eq(p.map((x) => x._dir).join(','), '1,-1,1');
  eq(p[0]._box, 1.5);
  const nBox = (x) => Math.round(Math.abs(x.close - x.open) / x._box) + 1;
  eq(nBox(p[1]) >= 3, true); // cột đảo chiều có ít nhất 3 hộp
});

test('rangeOf: mỗi thanh đủ biên độ ATR 14, thời gian tăng dần', function () {
  const cl = [10, 11, 12, 13, 14, 15, 14, 13, 12, 11, 10, 11, 12, 13, 14, 15, 16, 17];
  const r = T.rangeOf(cl.map((c, i) => ({ timestamp: i * 1000, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 10 })));
  eq(r.length > 5, true);
  r.slice(0, -1).forEach((b) => eq(Math.abs(b.high - b.low - 1.5) < 1e-9, true));
  for (let i = 1; i < r.length; i++) { eq(r[i].timestamp > r[i - 1].timestamp, true); eq(r[i].open, r[i - 1].close); }
});
test('dayChange: % so với phiên trước theo khung', function () {
  const D = [{ time: 1000, close: 20 }, { time: 87400, close: 21 }];
  const d = T.dayChange(D, { resolution: 'D' });
  assert.strictEqual(d.c, 21); assert.ok(Math.abs(d.pct - 5) < 1e-9);
  // Khung 15 phút: nến cuối của ngày trước (giờ VN) là mốc.
  const day0 = 1766707200 - 7 * 3600; // 00:00 giờ VN
  const M = [{ time: day0 + 3 * 3600, close: 10 }, { time: day0 + 7 * 3600, close: 12 }, { time: day0 + 86400 + 2 * 3600, close: 11 }, { time: day0 + 86400 + 3 * 3600, close: 13.2 }];
  const m = T.dayChange(M, { resolution: '15' });
  assert.strictEqual(m.c, 13.2); assert.ok(Math.abs(m.pct - 10) < 1e-9);
  assert.ok(Number.isNaN(T.dayChange(D, { resolution: 'W' }).pct));
  assert.ok(Number.isNaN(T.dayChange([D[0]], { resolution: 'D' }).pct));
  assert.strictEqual(T.dayChange([], { resolution: 'D' }), null);
});
test('limitBand: giá trần / sàn theo sàn và bước giá', function () {
  const day0 = Date.UTC(2026, 11, 22) - 7 * 3600000; // 00:00 giờ VN thứ Hai
  const L = [{ timestamp: day0 + 2 * 3600000, close: 24.3 }, { timestamp: day0 + 86400000 + 2 * 3600000, close: 25 }];
  // Hôm nay là ngày của nến cuối → tham chiếu là nến ngày trước (24,3): HOSE 26,00 / 22,60 (bước 50 đồng).
  let b = T.limitBand(L, 'hose', day0 + 86400000 + 5 * 3600000);
  eq(b.ref, 24.3); eq(b.ceil, 26); eq(b.floor, 22.6);
  // Ngày sau → tham chiếu là nến cuối (25): HNX 27,5 / 22,5; UPCoM 28,7 / 21,3.
  b = T.limitBand(L, 'hnx', day0 + 2 * 86400000 + 3600000); eq(b.ceil, 27.5); eq(b.floor, 22.5);
  b = T.limitBand(L, 'upcom', day0 + 2 * 86400000 + 3600000); eq(b.ceil, 28.7); eq(b.floor, 21.3);
  // HOSE giá dưới 10.000 bước 10 đồng; từ 50.000 bước 100 đồng.
  b = T.limitBand([{ timestamp: day0, close: 8.37 }], 'hose', day0 + 86400000); eq(b.ceil, 8.95); eq(b.floor, 7.79);
  b = T.limitBand([{ timestamp: day0, close: 61.2 }], 'hose', day0 + 86400000); eq(b.ceil, 65.4); eq(b.floor, 57);
  eq(T.limitBand(L, 'nyse', day0), null);
});
test('distToPolyline: khoảng cách điểm tới đường gấp khúc (vùng chạm hình vẽ)', function () {
  const L = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  near(T.distToPolyline({ x: 50, y: 10 }, L), 10);
  near(T.distToPolyline({ x: 110, y: 50 }, L), 10);
  near(T.distToPolyline({ x: -3, y: -4 }, L), 5);
  near(T.distToPolyline({ x: 5, y: 5 }, [{ x: 0, y: 0 }]), Math.hypot(5, 5));
  assert.strictEqual(T.distToPolyline({ x: 0, y: 0 }, []), Infinity);
});
test('khung chỉ báo Jarvis: bằng khung người dùng đang bật, không lấy cỡ cũ của cùng loại, tôn trọng cỡ đã kéo', function () {
  const u = { uid: 'a', id: 'bubble' }, w = { uid: 'b', id: 'macd' }, j1 = { uid: 'jv_1', id: 'rsi' }, j2 = { uid: 'jv_2', id: 'sqz' };
  assert.deepStrictEqual(T.jarvisPaneH([u, j1], { a: 96 }, { rsi: 260 }), { jv_1: 96 });
  assert.deepStrictEqual(T.jarvisPaneH([u, w, j1, j2], { a: 150, b: 120, jv_1: 96 }, { 'jv:sqz': 200 }), { jv_1: 120, jv_2: 200 });
  assert.deepStrictEqual(T.jarvisPaneH([j1, j2], {}, { rsi: 260 }), { jv_1: 96, jv_2: 96 });
  assert.deepStrictEqual(T.jarvisPaneH([u], { a: 96 }, null), {});
});
test('kéo nét: giá ghi trong nhãn đổi theo, số khác giữ nguyên', function () {
  const R = T.relabelPrice;
  eq(R('Đáy 28/12: 14,7', [14.7, 14.7], [15.92, 15.92]), 'Đáy 28/12: 15,92');
  eq(R('Đáy tháng 3 vừa thủng 1582', [1582, 1582], [1507.757, 1507.757]), 'Đáy tháng 3 vừa thủng 1508');
  eq(R('Đỡ kế tiếp 13,1-13,7', [13.7, 13.1], [14.2, 13.6]), 'Đỡ kế tiếp 13,6-14,2');
  eq(R('Cản 1.556,9', [1556.94], [1600]), 'Cản 1.600,0');
  eq(R('Hồi 45% trong 14 phiên, MA20, KL gấp 1,9 lần', [45, 14, 20, 1.9], [50, 15, 21, 2]), 'Hồi 45% trong 14 phiên, MA20, KL gấp 1,9 lần');
  eq(R('Cản gần 16,05', [17, 17], [18, 18]), 'Cản gần 16,05');
  eq(R('Cản 16,05', [16.05, 16.05], [16.05, 16.05]), 'Cản 16,05');
});
test('nét Jarvis bản cũ: không hiện lại, bỏ khỏi hình lưu ở máy, nét vẽ tay và nét bản mới giữ nguyên', function () {
  const pt = [{ timestamp: 1, value: 2 }], items = [{ name: 'priceLine', points: pt }, { name: 'vstAutoLine', points: pt, extendData: { src: 'jv:tqranx-3' } }, { name: 'vstAutoLine', points: pt, extendData: { src: 'jv:tqrjb9-1' } }], keep = VST.jarvis, had = globalThis.localStorage, bag = {};
  globalThis.localStorage = { getItem: (k) => (k in bag ? bag[k] : null), setItem: (k, v) => { bag[k] = String(v); }, removeItem: (k) => { delete bag[k]; } };
  localStorage.setItem('vst.drawings.v1', JSON.stringify({ VCI: items })); VST.jarvis = { replaced: (s, src) => s === 'VCI' && src === 'jv:tqranx-3' };
  eq(VST.ChartView.sweepReplaced('VCI'), 1); eq(VST.ChartView.sweepReplaced('VCI'), 0); assert.deepStrictEqual(JSON.parse(localStorage.getItem('vst.drawings.v1')).VCI, [items[0], items[2]]); VST.jarvis = keep; globalThis.localStorage = had;
});
test('nét vừa kéo không tự khóa: mẫu hình AI Art / Jarvis mặc định khóa nên phải ghi rõ lock', function () {
  const o = (d) => VST.ChartView.prototype._overlay.call({ _toolPrefs: { magnet: 'normal' }, _visOk: () => true }, d).lock;
  eq(o({ name: 'vstAutoZone', points: [] }), false); eq(o({ name: 'vstAutoZone', points: [], lock: true }), true);
});
test('ChartView: hàm chung cho lớp Jarvis chạy được khi chưa có ô nào', function () {
  // Danh sách ô là Set (không có filter / some): lỗi này từng làm hỏng nét Jarvis và báo lỗi mỗi lần đổi mã.
  assert.deepStrictEqual(VST.ChartView.symbols(), []);
  eq(VST.ChartView.shows('HPG', 'jv_1'), false);
  VST.ChartView.refreshJarvis(['HPG'], true);
});
test('thang log, %, chỉ số 100: chưa có nến (khoảng 0 – 10) vẫn ra số hữu hạn, có nến thì đúng log của giá', function () {
  // Log của 0 từng làm đồ thị trống khi mở lại trang đang để thang log (sửa 30/12/2026).
  const D = (from, to) => ({ from: from, to: to, range: to - from, realFrom: from, realTo: to, realRange: to - from, displayFrom: from, displayTo: to, displayRange: to - from });
  const chart = (list) => ({ getDataList: () => list, getVisibleRange: () => ({ from: 0, to: list.length }) });
  const range = (scale, list, d) => VST.ChartView.prototype._rangeFn.call({ _scale: scale })({ chart: chart(list), defaultRange: d });
  ['normal', 'logarithm', 'percentage', 'indexed'].forEach(function (sc) {
    [D(0, 10), D(-2, 10), D(0, 0)].forEach(function (d) {
      Object.values(range(sc, [], d)).forEach((v) => { if (!isFinite(v)) throw new Error(sc + ': ' + v); });
    });
  });
  const r = range('logarithm', [{ open: 10, high: 100, low: 10, close: 50 }], D(10, 100));
  near(r.realFrom, 1); near(r.realTo, 2); near(r.realRange, 1);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
