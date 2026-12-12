// Kiểm thử danh mục chỉ báo (js/chart-studies.js), công cụ vẽ (phần tính toán của js/chart-drawings.js)
// và gộp nến tháng (js/data.js): node tests/chart-studies.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-studies.js'));
require(path.join(__dirname, '..', 'js', 'chart-drawings.js'));
require(path.join(__dirname, '..', 'js', 'data.js'));
const S = globalThis.VST.chartStudies;
const D = globalThis.VST.chartDraw;
const agg = globalThis.VST.aggregateBars;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, msg, tol) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

// 400 nến ngày có xu hướng và dao động, khối lượng thay đổi.
const t0 = Date.UTC(2024, 0, 1);
const bars = [];
let p = 50;
for (let i = 0; i < 400; i++) {
  const o = p;
  p = Math.max(5, p * (1 + Math.sin(i / 7) * 0.015 + Math.cos(i / 3) * 0.008));
  bars.push({ timestamp: t0 + i * 86400000, open: o, close: p, high: Math.max(o, p) * 1.01, low: Math.min(o, p) * 0.99, volume: 1e5 + (i % 17) * 3e4 });
}

test('danh mục: hơn 40 chỉ báo, id không trùng, đủ trường', function () {
  eq(S.LIST.length >= 40, true, 'số chỉ báo');
  const ids = {};
  S.LIST.forEach((s) => {
    eq(!ids[s.id], true, 'trùng id ' + s.id);
    ids[s.id] = 1;
    eq(typeof s.name === 'string' && s.name.length > 0, true, 'tên ' + s.id);
    eq(S.CATS.some((c) => c.id === s.cat), true, 'nhóm ' + s.id);
    s.plots.forEach((pl) => eq(/^#[0-9a-f]{6}$/i.test(pl.color), true, 'màu ' + s.id + '.' + pl.key));
  });
});

test('mọi chỉ báo đều tính ra giá trị hữu hạn ở nến cuối', function () {
  S.LIST.forEach((s) => {
    if (s.custom) return;
    const r = S.compute(s.id, bars, S.defaults(s.id));
    eq(r.length, bars.length, 'độ dài ' + s.id);
    const last = r[r.length - 1];
    const keys = s.plots.map((pl) => pl.key).filter((k) => last[k] != null);
    eq(keys.length > 0, true, 'không có giá trị ở nến cuối: ' + s.id);
    keys.forEach((k) => eq(isFinite(last[k]), true, s.id + '.' + k));
  });
});

test('SMA/EMA khớp VST.indicators, nguồn giá (C+T)/2', function () {
  const closes = bars.map((b) => b.close);
  const sma = globalThis.VST.indicators.sma(closes, 20);
  const r = S.compute('sma', bars, { len: 20, src: 'close' });
  near(r[399].v, sma[399], 'sma');
  const hl2 = bars.map((b) => (b.high + b.low) / 2);
  const e = globalThis.VST.indicators.ema(hl2, 10);
  near(S.compute('ema', bars, { len: 10, src: 'hl2' })[399].v, e[399], 'ema hl2');
});

test('RSI nằm trong 0–100, BB trên ≥ giữa ≥ dưới', function () {
  S.compute('rsi', bars, S.defaults('rsi')).forEach((x) => { if (x.v != null) eq(x.v >= 0 && x.v <= 100, true, 'rsi'); });
  S.compute('boll', bars, S.defaults('boll')).forEach((x) => { if (x.mid != null) eq(x.upper >= x.mid && x.mid >= x.lower, true, 'bb'); });
});

test('cleanParams: ép số về khoảng, làm tròn số nguyên, ô chọn lạ → mặc định', function () {
  const p = S.cleanParams('boll', { len: '9999', mult: '2,5', src: 'abc' });
  eq(p.len, 500); eq(p.mult, 2.5); eq(p.src, 'close');
  eq(S.cleanParams('ema', { len: 12.7 }).len, 13);
  eq(S.cleanParams('ema', { len: -3 }).len, 1);
});

test('create: thêm lần 2 cùng chỉ báo một đường thì đổi màu, uid khác nhau', function () {
  const a = S.create('ema', []);
  const b = S.create('ema', [a]);
  eq(a.uid !== b.uid, true, 'uid');
  eq(a.colors.v !== b.colors.v, true, 'màu');
  eq(S.create('khong-co', []), null);
});

test('normalizeList: bỏ mục hỏng, sửa màu sai, uid trùng', function () {
  const list = S.normalizeList([
    { uid: 'x1', id: 'rsi', params: { len: 7 }, colors: { v: 'red' } },
    { uid: 'x1', id: 'macd' },
    { id: 'khong-co' }, null, 'abc',
    { uid: '<b>', id: 'sma', hidden: 1 },
  ]);
  eq(list.length, 3);
  eq(list[0].params.len, 7);
  eq(list[0].colors.v, S.get('rsi').plots[0].color, 'màu sai → mặc định');
  eq(list[1].uid !== 'x1', true, 'uid trùng được đổi');
  eq(/^[a-z0-9_]+$/i.test(list[2].uid), true, 'uid lạ được thay');
  eq(list[2].hidden, true);
});

test('label: tên ngắn + tham số, bỏ nguồn Đóng cửa và tham số tắt', function () {
  eq(S.label({ id: 'boll', params: { len: 20, mult: 2, src: 'close' } }), 'BB 20 2');
  eq(S.label({ id: 'rsi', params: { len: 14, src: 'hl2', ma: 0 } }), 'RSI 14 (C+T)/2');
  eq(S.label({ id: 'vol', params: { ma: 0 } }), 'KL');
  eq(S.label({ id: 'boll', params: { len: 20, mult: 2.5, src: 'close' } }), 'BB 20 2,5');
});

test('search: không phân biệt dấu, tìm theo tên tắt và mô tả', function () {
  eq(S.search('ichimoku').some((s) => s.id === 'ichimoku'), true);
  eq(S.search('trung binh').some((s) => s.id === 'sma'), true);
  eq(S.search('RSI').some((s) => s.id === 'rsi'), true);
  eq(S.search('khong co gi').length, 0);
  eq(S.search('').length, S.LIST.length);
});

test('fromLegacy: cấu hình bật/tắt cũ → danh sách chỉ báo', function () {
  const l = S.fromLegacy({ ma20: true, ma50: false, ma200: true, bb: true, vp: false, vol: true, rsi: true, macd: false }, { ma20: '#111111' });
  eq(l.map((x) => x.id).join(','), 'sma,sma,boll,vol,rsi');
  eq(l[0].params.len, 20); eq(l[1].params.len, 200);
  eq(l[0].colors.v, '#111111');
  eq(new Set(l.map((x) => x.uid)).size, l.length, 'uid không trùng');
});

test('zigzag: chỉ nối các đỉnh / đáy đổi chiều ≥ ngưỡng %', function () {
  const h = [10, 11, 12, 11, 10, 9, 10, 11, 13, 12];
  const l = h.map((v) => v - 0.5);
  const z = S._.zigzag(h, l, 10);
  const pts = z.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0);
  eq(pts.length >= 3, true, 'số điểm');
});

test('pivot: mức P = (C+T+Đ)/3 của kỳ trước', function () {
  const r = S.compute('pivot', bars, { period: 'month' });
  const last = r[r.length - 1];
  eq(last.p != null && last.r1 > last.p && last.s1 < last.p, true);
});

test('Fibonacci: thoái lui và mở rộng', function () {
  eq(D.calc.fibRetrace(100, 50, 0), 50);
  eq(D.calc.fibRetrace(100, 50, 1), 100);
  near(D.calc.fibRetrace(100, 50, 0.618), 80.9);
  near(D.calc.fibExtension(10, 20, 15, 1.618), 31.18);
  eq(D.FIB_LEVELS.indexOf(0.618) >= 0 && D.FIB_LEVELS.indexOf(1.618) >= 0, true);
});

test('Thước đo và vị thế mua / bán', function () {
  const m = D.calc.measure(50, 55, 10, 14 * 86400000);
  eq(m.diff, 5); near(m.pct, 10); eq(m.bars, 10); eq(m.days, 14);
  const L = D.calc.position('long', 100, 110, 95);
  near(L.targetPct, 10); near(L.stopPct, -5); near(L.rr, 2);
  const Sh = D.calc.position('short', 100, 90, 104);
  near(Sh.targetPct, 10); near(Sh.stopPct, -4); near(Sh.rr, 2.5);
});

test('Hồi quy tuyến tính và tìm nến theo thời điểm', function () {
  const r = D.calc.regression([1, 3, 5, 7]);
  near(r.a, 1); near(r.b, 2); near(r.sd, 0);
  eq(D.calc.regression([1]), null);
  const list = [{ timestamp: 10 }, { timestamp: 20 }, { timestamp: 30 }];
  eq(D.calc.indexOf(list, 21), 1); eq(D.calc.indexOf(list, 26), 2); eq(D.calc.indexOf(list, 5), 0); eq(D.calc.indexOf([], 5), -1);
});

test('Gộp nến tháng theo giờ Việt Nam', function () {
  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000 - 7 * 3600; // 0h giờ VN
  const m = agg.toMonthly([
    { time: day(2024, 1, 30), open: 1, high: 2, low: 1, close: 2, volume: 10 },
    { time: day(2024, 1, 31), open: 2, high: 5, low: 2, close: 4, volume: 20 },
    { time: day(2024, 2, 1), open: 4, high: 4, low: 1, close: 3, volume: 5 },
  ]);
  eq(m.length, 2);
  eq(m[0].open, 1); eq(m[0].high, 5); eq(m[0].close, 4); eq(m[0].volume, 30);
  eq(m[1].open, 4); eq(m[1].low, 1);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
