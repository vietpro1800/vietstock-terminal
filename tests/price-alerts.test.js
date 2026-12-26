// Kiểm thử cảnh báo theo mức giá (js/price-alerts.js). Chạy: node tests/price-alerts.test.js
const path = require('path');
global.window = global;
require(path.join(__dirname, '..', 'js', 'price-alerts.js'));
const A = VST.priceAlerts;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b) { if (a !== b) throw new Error('mong ' + b + ', nhận ' + a); }

test('normalize: bỏ cảnh báo sai, viết hoa mã, bỏ trùng id, tối đa MAX', function () {
  const list = A.normalize([
    { id: 'a', symbol: 'hpg', op: 'gte', value: '30' },
    { id: 'a', symbol: 'FPT', op: 'gte', value: 100 },
    { symbol: 'X', op: 'gte', value: 1 },
    { symbol: 'VNM', op: 'nope', value: 1 },
    { symbol: 'VNM', op: 'lte', value: -1 },
    null,
  ]);
  eq(list.length, 1); eq(list[0].symbol, 'HPG'); eq(list[0].value, 30);
  const many = []; for (let i = 0; i < 80; i++) many.push({ id: 'k' + i, symbol: 'HPG', op: 'gte', value: i + 1 });
  eq(A.normalize(many).length, A.MAX);
});

test('check: ≥, ≤, cắt lên / xuống cần giá trước, % thay đổi, đã kích hoạt thì thôi', function () {
  const a = (op, value, firedAt) => A.clean({ id: 'x', symbol: 'HPG', op: op, value: value, firedAt: firedAt });
  eq(A.check(a('gte', 30), null, { price: 30 }), true);
  eq(A.check(a('gte', 30), null, { price: 29.95 }), false);
  eq(A.check(a('lte', 30), null, { price: 29.5 }), true);
  eq(A.check(a('up', 30), null, { price: 31 }), false);   // chưa có giá trước: không coi là cắt
  eq(A.check(a('up', 30), 29.9, { price: 30 }), true);
  eq(A.check(a('up', 30), 30.1, { price: 30.5 }), false); // đã ở trên từ trước
  eq(A.check(a('down', 30), 30.2, { price: 29.9 }), true);
  eq(A.check(a('pctUp', 5), null, { price: 31, pct: 5.2 }), true);
  eq(A.check(a('pctDown', 5), null, { price: 28, pct: -4.9 }), false);
  eq(A.check(a('pctDown', 5), null, { price: 28, pct: -6.9 }), true);
  eq(A.check(a('gte', 30, 123), null, { price: 40 }), false);
});

test('describe: câu ngắn tiếng Việt', function () {
  eq(A.describe(A.clean({ symbol: 'HPG', op: 'up', value: 30.5 })), 'HPG Giá cắt lên 30,50');
  eq(A.describe(A.clean({ symbol: 'HPG', op: 'pctDown', value: 3 })), 'HPG Giảm từ 3,00%');
});

test('parseVn, stockValue: số gõ kiểu Việt cho ô mức giá', function () {
  ['1.250|1250', '1.250,5|1250.5', '25,4|25.4', '25.4|25.4', '0.125|0.125', '25.400|25400'].forEach((x) => { const p = x.split('|'); eq(A.parseVn(p[0]), p[1]); });
  const g = (t) => A.clean({ symbol: 'HPG', op: 'gte', value: A.parseVn(t), created: 1 });
  eq(A.stockValue(g('25.400'), 25.4), 25.4); eq(A.stockValue(g('25.400'), null), 25.4, 'chưa có giá'); eq(A.stockValue(g('25.400'), 118.8), 25.4, 'mức cách xa giá');
  eq(A.stockValue(g('27'), null), null); eq(A.stockValue(g('27'), 25.4), null);
});

test('dotThousands: ô đọc kiểu tiếng Anh, mã giá trên 1.000 USD', function () {
  const g = (v) => A.clean({ symbol: 'BKNG', op: 'gte', value: v, created: 1 });
  eq(A.dotThousands(g(1.7), '1.700', 1650), 1700);
  eq(A.dotThousands(g(1.7), '1.700', 1.65), null, 'giá 1,65 thì 1.700 là 1,7');
  eq(A.dotThousands(g(185.5), '185.5', 180), null);
});

test('dotDecimal: dấu chấm thập phân kiểu tiếng Anh với tài sản giá USD', function () {
  const g = (v) => A.clean({ symbol: 'EURUSD', op: 'gte', value: v, created: 1 });
  eq(A.dotDecimal(g(1085), '1.085', 1.08), 1.085);
  eq(A.dotDecimal(g(125), '0.125', 0.12), 0.125);
  eq(A.dotDecimal(g(1085), '1.085', 1100), null, 'giá thật quanh 1.100 thì 1.085 là một nghìn không trăm tám lăm');
  eq(A.dotDecimal(g(1.085), '1,085', 1.08), null, 'dấu phẩy đã đúng');
  eq(A.dotDecimal(g(1085), '1.085', null), null, 'chưa có giá');
});

test('inThousands: gõ theo đồng thì đổi ra nghìn đồng, còn lại giữ nguyên', () => {
  const g = (v, op) => A.clean({ symbol: 'HPG', op: op || 'gte', value: v });
  eq(A.inThousands(g(25400), 25.4), 25.4); eq(A.inThousands(g(27000), 25.4), 27); eq(A.inThousands(g(26350), 25.4), 26.35);
  eq(A.inThousands(g(27), 25.4), null); eq(A.inThousands(g(500), 25.4), null); // 500 nghìn: xa nhưng không phải gõ theo đồng
  eq(A.inThousands(g(1300), 1290), null); // chỉ số, phái sinh: điểm, giá đã lớn
  eq(A.inThousands(g(25400), null), null); eq(A.inThousands(g(5, 'pctUp'), 0.004), null);
  eq(A.inThousands(g(90000), 25.4), null); // 90 nghìn so với 25,4: không đoán
});
test('cảnh báo theo đường xu hướng: mức kéo dài theo thời gian, cắt lên / cắt xuống', function () {
  const day = 86400000;
  const a = A.clean({ id: 'x', symbol: 'HPG', op: 'up', value: 25, created: 1, line: { t1: 0, p1: 20, t2: 10 * day, p2: 30 } });
  eq(!!a.line, true);
  eq(Math.round(A.levelAt(a, 15 * day) * 100) / 100, 35);
  eq(A.check(a, 34, { price: 36 }, 15 * day), true);
  eq(A.check(a, 34, { price: 34.5 }, 15 * day), false);
  const d = A.clean({ id: 'y', symbol: 'HPG', op: 'down', value: 25, line: { t1: 0, p1: 30, t2: 10 * day, p2: 20 } });
  eq(A.check(d, 16, { price: 14 }, 15 * day), true);
  eq(A.clean({ id: 'z', symbol: 'HPG', op: 'up', value: 25, line: { t1: 5, p1: 20, t2: 5, p2: 30 } }).line, undefined);
  eq(A.clean({ id: 'w', symbol: 'HPG', op: 'pctUp', value: 5, line: { t1: 0, p1: 20, t2: 1, p2: 30 } }).line, undefined);
  eq(/đường xu hướng/.test(A.describe(a)), true);
});
console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
// Hết hạn: until giữ qua clean, quá hạn thì check không báo; untilAfter bỏ cuối tuần
{
  const PA2 = VST.priceAlerts, t0 = Date.UTC(2026, 11, 25, 3, 0); // thứ Sáu 10:00 VN
  const end = (y, m, d) => Date.UTC(y, m, d + 1) - 7 * 3600000 - 1000;
  if (PA2.untilAfter(1, t0) !== end(2026, 11, 25)) throw new Error('untilAfter 1');
  if (PA2.untilAfter(2, t0) !== end(2026, 11, 28)) throw new Error('untilAfter 2 bỏ cuối tuần');
  if (PA2.untilAfter(1, Date.UTC(2026, 11, 26, 3)) !== end(2026, 11, 28)) throw new Error('untilAfter từ thứ Bảy');
  const a = PA2.clean({ symbol: 'HPG', op: 'gte', value: 30, until: Date.now() - 1 });
  if (!a.until || !PA2.expired(a) || PA2.check(a, 29, { price: 31 })) throw new Error('hết hạn vẫn báo');
  const b = PA2.clean({ symbol: 'HPG', op: 'gte', value: 30, until: Date.now() + 86400000 });
  if (!PA2.check(b, 29, { price: 31 }) || 'until' in PA2.clean({ symbol: 'HPG', op: 'gte', value: 30 })) throw new Error('còn hạn / không hạn');

  console.log('price-alerts until ok');
}

// Giá dưới 1 (coin, tỷ giá) không bị làm tròn về 0,00 khi mô tả.
{
  const PA3 = VST.priceAlerts;
  const t = PA3.describe({ symbol: 'SHIB', op: 'gte', value: 0.00003 });
  if (t !== 'SHIB Giá ≥ 0,00003') throw new Error('mô tả giá nhỏ: ' + t);
  if (PA3.describe({ symbol: 'HPG', op: 'gte', value: 25.4 }) !== 'HPG Giá ≥ 25,40') throw new Error('mô tả giá cổ phiếu');
  console.log('price-alerts giá nhỏ ok');
}
