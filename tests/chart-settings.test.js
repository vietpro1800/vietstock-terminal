// Kiểm thử phần thuần của hộp "Cài đặt" biểu đồ (VST.chartLook trong js/chart-settings.js): node tests/chart-settings.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'chart-settings.js'));
const LK = globalThis.VST.chartLook;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'điều kiện sai'); }

const C = { up: '#089981', down: '#f23645', grid: '#1a2330', dim: '#8a94a6', text: '#d1d4dc', bg: '#000000', accent: '#2962ff' };

test('clean: rỗng / rác → mặc định gốc', function () {
  eq(JSON.stringify(LK.clean(null)), JSON.stringify(LK.DEFAULTS));
  eq(JSON.stringify(LK.clean('x')), JSON.stringify(LK.DEFAULTS));
  ok(LK.isDefault({}), 'đối tượng rỗng = mặc định');
});

test('clean: giữ giá trị hợp lệ, bỏ giá trị lạ', function () {
  const L = LK.clean({
    prevClose: true, body: { show: false, up: '#ABCDEF', down: 'red' }, precision: 3, tz: 'America/New_York',
    vgrid: { style: 'dotted' }, hgrid: { style: 'wavy', show: false }, text: { size: 13 }, watermark: { mode: 'symbol_tf' },
    scales: { rightGap: 9999 }, evil: '<script>', bg: { type: 'gradient', c1: '#112233', c2: 'url(x)' },
  });
  eq(L.prevClose, true);
  eq(L.body.show, false);
  eq(L.body.up, '#abcdef');
  eq(L.body.down, null, 'màu không phải hex 6 ký tự bị bỏ');
  eq(L.precision, 3);
  eq(L.tz, 'America/New_York');
  eq(L.vgrid.style, 'dotted');
  eq(L.hgrid.style, 'solid');
  eq(L.hgrid.show, false);
  eq(L.text.size, 13);
  eq(L.watermark.mode, 'symbol_tf');
  eq(L.scales.rightGap, 400);
  eq(L.bg.c2, null);
  eq(L.evil, undefined);
  eq(LK.clean({ precision: 9 }).precision, 'auto');
  eq(LK.clean({ tz: 'Mars/Base' }).tz, 'Asia/Ho_Chi_Minh');
  eq(LK.clean({ text: { size: 99 } }).text.size, 11);
});

test('styles: màu theo giao diện khi để trống, đè khi chọn', function () {
  const s = LK.styles({}, C, true);
  eq(s.candle.bar.upColor, C.up);
  eq(s.candle.bar.downWickColor, C.down);
  eq(s.candle.bar.compareRule, 'current_open');
  eq(s.grid.vertical.color, C.grid);
  eq(s.grid.vertical.style, 'solid');
  eq(s.yAxis.tickText.color, C.dim);
  eq(s.indicator.lastValueMark.show, true);
  const t = LK.styles({ body: { up: '#26a69a', down: '#ef5350' }, prevClose: true, hgrid: { style: 'dotted' }, cross: { style: 'solid', color: '#ffffff' } }, C, true);
  eq(t.candle.bar.upColor, '#26a69a');
  eq(t.candle.bar.downColor, '#ef5350');
  eq(t.candle.bar.upBorderColor, C.up, 'viền không chỉnh vẫn theo giao diện');
  eq(t.candle.bar.compareRule, 'previous_close');
  eq(t.grid.horizontal.style, 'dashed');
  eq(JSON.stringify(t.grid.horizontal.dashedValue), '[1,3]');
  eq(t.crosshair.vertical.line.style, 'solid');
  eq(t.crosshair.horizontal.line.color, '#ffffff');
});

test('styles: ẩn thân / viền / bóng nến', function () {
  const s = LK.styles({ body: { show: false } }, C, true);
  ok(/rgba\(0,0,0,0\)/.test(s.candle.bar.upColor), 'thân ẩn → trong suốt');
  eq(s.candle.bar.upBorderColor, C.up, 'viền vẫn hiện → nến rỗng');
  const b = LK.styles({ border: { show: false }, body: { up: '#123456' } }, C, true);
  eq(b.candle.bar.upBorderColor, '#123456', 'viền ẩn → trùng màu thân');
  const w = LK.styles({ wick: { show: false } }, C, true);
  ok(/rgba\(0,0,0,0\)/.test(w.candle.bar.downWickColor), 'bóng nến ẩn');
});

test('styles: thang đo, dòng trạng thái, nhãn giá trị chỉ báo', function () {
  const s = LK.styles({ scales: { lastLabel: false, lastLine: false, highLow: false, indMarks: true }, status: { indName: false, indParams: true }, text: { size: 14 } }, C, true);
  eq(s.candle.priceMark.last.show, false);
  eq(s.candle.priceMark.high.show, false);
  eq(s.indicator.tooltip.title.showName, false);
  eq(s.indicator.tooltip.title.showParams, true);
  eq(s.xAxis.tickText.size, 14);
  eq(LK.styles({}, C, false).indicator.lastValueMark.show, false, 'trang không bật nhãn giá trị thì giữ tắt');
  eq(LK.styles({ scales: { lastLine: false } }, C, true).candle.priceMark.last.show, true, 'còn nhãn giá thì vẫn hiện');
});

test('background và chữ mờ', function () {
  eq(LK.background({}), '', 'mặc định theo giao diện');
  eq(LK.background({ bg: { c1: '#101010' } }), '#101010');
  eq(LK.background({ bg: { type: 'gradient', c1: '#101010', c2: '#202020' } }), 'linear-gradient(180deg, #101010, #202020)');
  eq(LK.background({ bg: { type: 'gradient', c2: '#202020' } }), 'linear-gradient(180deg, #202020, #202020)');
  eq(LK.watermarkText({}, 'HPG', 'Ngày'), '');
  eq(LK.watermarkText({ watermark: { mode: 'symbol' } }, 'HPG', 'Ngày'), 'HPG');
  eq(LK.watermarkText({ watermark: { mode: 'symbol_tf' } }, 'HPG', 'Ngày'), 'HPG, Ngày');
  eq(LK.watermarkText({ watermark: { mode: 'symbol' } }, null, 'Ngày'), '');
});

test('múi giờ: độ lệch theo thời điểm', function () {
  const jan = Date.UTC(2026, 0, 15, 12), jul = Date.UTC(2026, 6, 15, 12);
  eq(LK.offset('Asia/Ho_Chi_Minh', jan), 25200);
  eq(LK.offset('UTC', jan), 0);
  eq(LK.offset('Asia/Tokyo', jan), 32400);
  eq(LK.offset('America/New_York', jan), -18000, 'New York mùa đông');
  eq(LK.offset('America/New_York', jul), -14400, 'New York giờ mùa hè');
  eq(LK.offset('Europe/London', jul), 3600);
});

test('độ chính xác: tự động theo tài sản hoặc cố định', function () {
  eq(LK.decimals({}, 4), 4);
  eq(LK.decimals({ precision: 0 }, 4), 0);
  eq(LK.decimals({ precision: 2 }, 4), 2);
});

test('đọc / ghi theo đường dẫn và so sánh', function () {
  const L = LK.clean({});
  LK.setPath(L, 'body.up', '#010203');
  eq(LK.getPath(L, 'body.up'), '#010203');
  ok(!LK.isDefault(L));
  ok(LK.same(L, { body: { up: '#010203' } }));
});

test('mặc định đã lưu (localStorage)', function () {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  eq(LK.loadDefault(), null);
  ok(LK.saveDefault({ text: { size: 13 }, junk: 1 }));
  eq(LK.loadDefault().text.size, 13);
  ok(!('junk' in JSON.parse(store[LK.DEFAULT_KEY])), 'chỉ lưu bản đã dọn');
  store[LK.DEFAULT_KEY] = '{hỏng';
  eq(LK.loadDefault(), null);
  delete globalThis.localStorage;
});

test('ngắt phiên: mặc định tắt, chỉ nhận true / false', function () {
  eq(LK.clean({}).scales.sessionBreaks, false);
  eq(LK.clean({ scales: { sessionBreaks: true } }).scales.sessionBreaks, true);
  eq(LK.clean({ scales: { sessionBreaks: 'yes' } }).scales.sessionBreaks, false);
  eq(LK.clean({}).scales.prevDayLine, false);
  eq(LK.clean({ scales: { prevDayLine: true } }).scales.prevDayLine, true);
  eq(LK.clean({}).scales.countdown, true);
  eq(LK.clean({ scales: { countdown: false } }).scales.countdown, false);
  eq(LK.clean({}).scales.axisLeft, false);
  eq(LK.clean({ scales: { axisLeft: true } }).scales.axisLeft, true);
});


test('Lề trên / dưới khung nến: mặc định auto, chỉ nhận mức trong danh sách', function () {
  eq(LK.clean({}).scales.marginTop, 'auto');
  eq(LK.clean({ scales: { marginTop: 10, marginBottom: '20' } }).scales.marginTop, 10);
  eq(LK.clean({ scales: { marginTop: 10, marginBottom: '20' } }).scales.marginBottom, 20);
  eq(LK.clean({ scales: { marginTop: 7, marginBottom: -5 } }).scales.marginTop, 'auto');
  eq(LK.clean({ scales: { marginBottom: 'abc' } }).scales.marginBottom, 'auto');
});

test('Dòng trạng thái: giá trị chỉ báo mặc định hiện, tắt được', function () {
  eq(LK.clean({}).status.indVals, true);
  eq(LK.clean({ status: { indVals: false } }).status.indVals, false);
  eq(LK.clean({ status: { indVals: 'x' } }).status.indVals, true);
});

test('Nút "+" trên trục giá: mặc định bật, tắt được', function () {
  eq(LK.clean({}).scales.plusBtn, true);
  eq(LK.clean({ scales: { plusBtn: false } }).scales.plusBtn, false);
});

test('Nhãn tên mã trên trục giá: mặc định tắt', function () {
  eq(LK.clean({}).scales.symLabel, false);
  eq(LK.clean({ scales: { symLabel: true } }).scales.symLabel, true);
});

test('Chỉ co giãn theo giá: mặc định tắt', function () {
  eq(LK.clean({}).scales.priceOnly, false);
  eq(LK.clean({ scales: { priceOnly: true } }).scales.priceOnly, true);
});

test('Nút điều hướng: mặc định hiện khi rê chuột, chỉ nhận 3 chế độ', function () {
  eq(LK.clean({}).nav.mode, 'hover');
  eq(LK.clean({ nav: { mode: 'always' } }).nav.mode, 'always');
  eq(LK.clean({ nav: { mode: 'x' } }).nav.mode, 'hover');
});

test('Dòng trạng thái: nút của chỉ báo mặc định hiện, tắt được', function () {
  eq(LK.clean({}).status.indBtns, true);
  eq(LK.clean({ status: { indBtns: false } }).status.indBtns, false);
});

test('Đường cảnh báo giá: mặc định hiện, tắt được', function () {
  eq(LK.clean({}).alerts.lines, true);
  eq(LK.clean({ alerts: { lines: false } }).alerts.lines, false);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
