// Kiểm thử gieo quẻ tử vi (js/tuvi.js): node tests/tuvi.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'tuvi.js'));
const T = globalThis.VST.tuvi;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }

test('âm lịch: Tết Bính Ngọ 2026, Tết Ất Tỵ 2025', function () {
  const a = T.lunar(17, 2, 2026);
  eq(a.day + '/' + a.month + '/' + a.year, '1/1/2026');
  const b = T.lunar(29, 1, 2025);
  eq(b.day + '/' + b.month + '/' + b.year, '1/1/2025');
  const c = T.lunar(16, 2, 2026);
  eq(c.day + '/' + c.month + '/' + c.year, '29/12/2025');
});

test('âm lịch: tháng 4 nhuận 2020 và 1/1/2000', function () {
  const a = T.lunar(23, 5, 2020);
  eq(a.day + '/' + a.month + '/' + a.year + (a.leap ? 'N' : ''), '1/4/2020N');
  const b = T.lunar(1, 1, 2000);
  eq(b.day + '/' + b.month + '/' + b.year, '25/11/1999');
});

test('can chi năm, ngày và nạp âm', function () {
  const y = T.yearCanChi(2026);
  eq(T.canChiName(y.can, y.chi), 'Bính Ngọ');
  eq(T.napAm(y.can, y.chi).name, 'Thiên Hà Thủy');
  const y84 = T.yearCanChi(1984);
  eq(T.canChiName(y84.can, y84.chi), 'Giáp Tý');
  eq(T.napAm(y84.can, y84.chi).element, 'Kim');
  const d = T.dayCanChi(T.jdFromDate(1, 1, 2000));
  eq(T.canChiName(d.can, d.chi), 'Mậu Ngọ');
  eq(T.napAm(3, 1).name, 'Giản Hạ Thủy'); // Đinh Sửu
});

test('canh giờ', function () {
  eq(T.hourChi(23), 0); eq(T.hourChi(0), 0); eq(T.hourChi(1), 1); eq(T.hourChi(9), 5); eq(T.hourChi(14), 7);
});

test('an Tử Vi theo cục, ngày 1 và 2', function () {
  eq(T.tuViPos(2, 1), 1); eq(T.tuViPos(2, 2), 2);
  eq(T.tuViPos(3, 1), 4); eq(T.tuViPos(3, 2), 1); eq(T.tuViPos(3, 3), 2);
  eq(T.tuViPos(4, 1), 11); eq(T.tuViPos(5, 1), 6); eq(T.tuViPos(6, 1), 9);
});

test('lá số: Mệnh/Thân, 14 chính tinh, Thiên Phủ đối xứng Tử Vi', function () {
  const c = T.chart({ y: 1990, m: 3, d: 15, hour: 2, male: true });
  ok(c, 'không lập được lá số');
  const L = c.lunar;
  eq(c.menh, ((2 + L.month - 1 - 2) % 12 + 12) % 12, 'cung Mệnh');
  eq(c.than, (2 + L.month - 1 + 2) % 12, 'cung Thân');
  const placed = c.palaces.reduce((t, p) => t + p.main.length, 0);
  eq(placed, 14);
  eq((c.stars['Tử Vi'] + c.stars['Thiên Phủ']) % 12, 4, 'đối xứng Dần–Thân');
  eq(c.palaces[c.menh].name, 'Mệnh');
  eq(c.palaces[(c.menh + 8) % 12].name, 'Tài Bạch');
  eq(c.year.name, 'Canh Ngọ');
  eq(c.stars['Lộc Tồn'], 8, 'Canh → Lộc Tồn ở Thân');
  eq(c.hoa['Thái Dương'], 'Lộc');
  ok([2, 3, 4, 5, 6].indexOf(c.cuc.n) >= 0);
});

test('ngày sinh sai → null', function () {
  eq(T.chart({ y: 2023, m: 2, d: 30, hour: 0 }), null);
  eq(T.chart({ y: 1990, m: 1, d: 1, hour: 12 }), null);
  eq(T.chart(null), null);
});

test('quan hệ ngũ hành và chi', function () {
  eq(T.relation('Kim', 'Thổ'), 'duoc-sinh');
  eq(T.relation('Kim', 'Thủy'), 'sinh');
  eq(T.relation('Kim', 'Mộc'), 'khac');
  eq(T.relation('Kim', 'Hỏa'), 'bi-khac');
  eq(T.chiRelation(0, 6), 'xung');
  eq(T.chiRelation(0, 8), 'tam-hop');
  eq(T.chiRelation(2, 11), 'luc-hop');
});

test('quẻ: ổn định trong ngày, điểm 3–97, ngũ hành theo ngành', function () {
  const c = T.chart({ y: 1988, m: 7, d: 9, hour: 6, male: false });
  const t = Date.UTC(2026, 11, 18, 3, 0);
  const r1 = T.reading(c, { sym: 'HPG', industry: 'Kim loại', nowMs: t });
  const r2 = T.reading(c, { sym: 'HPG', industry: 'Kim loại', nowMs: t + 3600000 });
  eq(r1.score, r2.score);
  eq(r1.symElement, 'Kim');
  ok(r1.score >= 3 && r1.score <= 97);
  ok(r1.rank && r1.rank.title);
  eq(r1.lines.length, 6);
  eq(T.elementOf('Ngân hàng', 'VCB'), 'Kim');
  ok(T.ELEMENTS.indexOf(T.elementOf('', 'VNINDEX')) >= 0);
});

test('giờ hoàng đạo: 6 giờ, giờ giao dịch trong Tỵ–Mùi', function () {
  for (let z = 0; z < 12; z++) {
    const g = T.goodHours(z);
    eq(g.all.length, 6);
    ok(g.trading.every((h) => h.id >= 5 && h.id <= 7));
  }
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
