// Kiểm thử tìm mã ngoài bảng xếp hạng (js/powerrank-any.js) và báo cáo kỹ thuật cho mã chưa có file. Chạy: `node tests/powerrank-any.test.js`.
globalThis.window = globalThis;
const assert = require('assert'), fs = require('fs'), path = require('path');
['config', 'exchanges', 'universe', 'indicators', 'priceboard', 'tech-report', 'powerrank-any'].forEach((f) => require('../js/' + f + '.js'));
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const src = (o) => Object.assign({ info: VST.universe.info, names: { SSI: 'Chứng khoán SSI', BVH: 'Tập đoàn Bảo Việt' }, indices: VST.config.priceboard.indices, shown: {}, scored: {}, files: {} }, o);
const syms = (q, o) => VST.prAny.find(q, src(o), 40).items.map((x) => x.symbol);

test('mã chứng khoán, bảo hiểm chưa có file vẫn tìm ra', () => {
  ['SSI', 'VND', 'HCM', 'BVH'].forEach((s) => assert.strictEqual(syms(s)[0], s));
  assert.strictEqual(syms('BAO VIET')[0], 'BVH');
});
test('tìm theo nhóm ngành', () => {
  const l = VST.prAny.find('NHÓM CHỨNG KHOÁN', src(), 200).items.map((x) => x.symbol);
  ['SSI', 'VND', 'HCM', 'VCI'].forEach((s) => assert.ok(l.includes(s), s));
  assert.ok(!l.includes('HPG'));
  assert.ok(syms('bảo hiểm').includes('BVH'));
});
test('chỉ số: nhiều cách gõ, không lẫn mã CHS', () => {
  ['VNINDEX', 'VN-INDEX', 'vn index'].forEach((q) => assert.strictEqual(syms(q)[0], 'VNINDEX', q));
  assert.ok(syms('VNI').includes('VNINDEX')); // VNI cũng là một mã UPCoM
  assert.strictEqual(syms('VN30')[0], 'VN30');
  assert.deepStrictEqual(syms('chỉ số').filter((s) => s === 'CHS'), []);
  assert.ok(syms('chỉ số').includes('VNINDEX'));
});
test('mã đang có trong bảng thì không lặp lại; mã ở tab kia ghi đúng loại', () => {
  assert.ok(!syms('SSI', { shown: { SSI: true } }).includes('SSI'));
  const x = VST.prAny.find('VCB', src({ scored: { VCB: 'bank' } }), 10).items.find((i) => i.symbol === 'VCB');
  assert.strictEqual(x.kind, 'bank');
});
test('gõ linh tinh, ô trống: không có kết quả, không lỗi', () => {
  assert.deepStrictEqual(syms('XYZQ'), []); assert.deepStrictEqual(syms(''), []); assert.deepStrictEqual(syms('***'), []);
});
const T0 = Date.UTC(2025, 5, 2) / 1000, bars = Array.from({ length: 300 }, (_, i) => { const c = 20 + i * 0.03 + Math.sin(i / 6), o = c - 0.1; return { time: T0 + i * 86400, open: o, high: c + 0.3, low: o - 0.3, close: c, volume: 1e6 }; });
const make = (o, b) => VST.techReport.render(VST.techReport.analyze(b || bars, Object.assign({ symbol: 'SSI', name: 'Chứng khoán SSI', exchange: 'HOSE', index: bars, cfg: VST.config.powerrank.report }, o)), { kind: 'tech' });
test('báo cáo mã chưa có file: có chỉ tiêu sẵn trên web, không có mục cơ bản trống', () => {
  const f = VST.prAny.fund({ pe: 15.2, pb: 1.8 }, { roe: 0.12, shares: 2e9 }, 30);
  assert.ok(f && f.pe === 15.2);
  const h = make({ fund: f });
  assert.ok(h.includes('Chỉ tiêu tài chính') && h.includes('15,2x') && !h.includes('Nền cơ bản tác động') && !/undefined|NaN/.test(h));
  assert.ok(!make({}).includes('Chỉ tiêu tài chính'));
  assert.strictEqual(VST.prAny.fund(null, null, 30), null);
});
test('mã chưa đủ 200 phiên: nói rõ, không ghi MA200 trống', () => {
  const h = make({}, bars.slice(-120));
  assert.ok(h.includes('chưa đủ 200 phiên giao dịch') && !h.includes('MA200 –%'));
});
test('trang: có chỗ hiện kết quả, nạp đủ tệp', () => {
  const s = fs.readFileSync(path.join(__dirname, '../powerrank.html'), 'utf8');
  ['id="pr-any"', 'js/universe.js', 'js/powerrank-any.js', 'js/index-report-data.js', 'js/report-sheet.js'].forEach((x) => assert.ok(s.includes(x), x));
});
test('báo không tải được giá: chỉ khi thật sự không tải được', () => {
  const none = (s) => ({ error: Object.assign(new Error('Không có dữ liệu cho mã ' + s), { name: 'DataError' }) });
  const net = () => ({ error: Object.assign(new Error('Mất mạng'), { name: 'DataError', kind: 'network' }) });
  const f = VST.prAny.priceFail, map = (l, g) => Object.fromEntries(l.map((s) => [s, g(s)]));
  // Hỏi lại vài mã đã hủy niêm yết khi các mã khác đã có giá: không báo.
  assert.strictEqual(f(['EGL', 'ABX'], { HPG: 25 }, map(['EGL', 'ABX'], none)), null);
  assert.strictEqual(f(['HPG', 'EGL'], { HPG: 25 }, map(['EGL'], net)), null);
  assert.strictEqual(f([], {}, {}), null);
  // Chưa mã nào có giá: báo như cũ, ưu tiên nêu lỗi đường truyền.
  const all = f(['EGL', 'HPG'], {}, { EGL: none('EGL'), HPG: net() });
  assert.ok(/^Không tải được giá cổ phiếu/.test(all.text) && all.error.kind === 'network');
  // Nạp thêm file mới lúc mất mạng: báo đúng số mã, không nói mọi mã.
  const some = f(['VCB', 'BID'], { HPG: 25 }, map(['VCB', 'BID'], net));
  assert.ok(some.text.includes('giá của 2 mã') && some.error.kind === 'network');
});
console.log(n + ' kiểm thử đạt');
