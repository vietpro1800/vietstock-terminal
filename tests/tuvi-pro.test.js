// Kiểm thử tử vi chuyên sâu (js/tuvi-pro.js): node tests/tuvi-pro.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'tuvi.js'));
require(path.join(__dirname, '..', 'js', 'tuvi-pro.js'));
const T = globalThis.VST.tuvi;
const P = globalThis.VST.tuviPro;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }
const NOW = Date.parse('2026-12-22T10:00:00Z');

test('lịch 1/1/2025 khớp lịch vạn niên (can chi, trực, sao, tiết khí, hướng)', function () {
  const d = P.day(1, 1, 2025);
  eq(d.lunar.day + '/' + d.lunar.month + '/' + d.lunar.year, '2/12/2024');
  eq(d.year.name, 'Giáp Thìn');
  eq(d.month.name, 'Đinh Sửu');
  eq(d.dayCc.name, 'Canh Ngọ');
  eq(d.truc.name, 'Phá');
  eq(d.tu.full, 'Sâm Thủy Viên');
  eq(d.tiet.name, 'Đông chí');
  eq(d.hyThan, 'Tây Bắc');
  eq(d.taiThan, 'Tây Nam');
  eq(d.weekdayName, 'Thứ Tư');
  eq(d.goodHours.map((h) => h.name).join(','), 'Tý,Sửu,Mão,Ngọ,Thân,Dậu');
  eq(d.firstHour, 'Bính Tý');
});

test('28 sao khớp thứ trong tuần (Giác luôn thứ Năm)', function () {
  for (let i = 0; i < 60; i++) {
    const d = P.addDays(P.day(1, 3, 2026), i);
    const star = d.tu.star;
    const want = { Mộc: 4, Kim: 5, Thổ: 6, Nhật: 0, Nguyệt: 1, Hỏa: 2, Thủy: 3 }[star];
    eq(d.weekday, want, d.d + '/' + d.m + ' ' + d.tu.name);
  }
});

test('tiết khí: Lập xuân 2026 ngày 4/2, Đông chí 2026 ngày 22/12', function () {
  ok(P.day(4, 2, 2026).tiet.start && P.day(4, 2, 2026).tiet.name === 'Lập xuân', 'Lập xuân');
  ok(!P.day(5, 2, 2026).tiet.start, 'ngày sau không phải ngày giao tiết');
  const d = P.day(22, 12, 2026);
  eq(d.tiet.name, 'Đông chí');
  ok(d.tiet.start);
});

test('trực: ngày giao tiết lặp trực hôm trước', function () {
  // Lập xuân 4/2/2026: trực ngày 3/2 và 4/2 giống nhau.
  eq(P.day(4, 2, 2026).truc.name, P.day(3, 2, 2026).truc.name);
  // Ngày thường trực tăng 1.
  const a = P.TRUC.findIndex((t) => t.name === P.day(10, 2, 2026).truc.name);
  const b = P.TRUC.findIndex((t) => t.name === P.day(11, 2, 2026).truc.name);
  eq((a + 1) % 12, b);
});

test('can chi tháng, giờ; thần hoàng đạo theo tháng', function () {
  eq(T.canChiName(P.monthCanChi(2026, 1).can, P.monthCanChi(2026, 1).chi), 'Canh Dần');
  eq(T.canChiName(P.monthCanChi(2024, 12).can, P.monthCanChi(2024, 12).chi), 'Đinh Sửu');
  eq(T.CAN[P.hourCan(0, 0)], 'Giáp'); // ngày Giáp → giờ Giáp Tý
  eq(T.CAN[P.hourCan(1, 0)], 'Bính'); // ngày Ất → Bính Tý
  eq(P.thanOf(2, 0).name, 'Thanh Long'); // tháng Dần: Thanh Long ở Tý
  eq(P.thanOf(0, 8).name, 'Thanh Long'); // ngày Tý: giờ Thanh Long ở Thân
  eq(P.day(22, 12, 2026).than.name, 'Tư Mệnh');
});

test('lưới tháng bắt đầu thứ Hai, đủ ngày', function () {
  const m = P.month(2026, 12);
  eq(m.days.length, 31);
  eq(m.cells.length % 7, 0);
  const first = m.cells.findIndex((x) => x);
  eq(first, (m.days[0].weekday + 6) % 7);
});

test('lá số mở rộng: phụ tinh, vòng, đại vận, tiểu hạn, lưu niên', function () {
  const b = { y: 1984, m: 2, d: 2, hour: 0, male: true }; // âm 1/1 Giáp Tý, giờ Tý
  const cp = P.chartPro(b, { nowMs: NOW });
  ok(cp, 'lập được');
  eq(cp.year.name, 'Giáp Tý');
  ok(cp.forward, 'dương nam đi thuận');
  eq(cp.stars['Thiên Khôi'], 1); eq(cp.stars['Thiên Việt'], 7);
  eq(cp.stars['Địa Kiếp'], 11); eq(cp.stars['Địa Không'], 11);
  eq(cp.stars['Thiên Mã'], 2);
  eq(cp.stars['Hồng Loan'], 3); eq(cp.stars['Thiên Hỷ'], 9);
  eq(cp.stars['Đào Hoa'], 9);
  eq(cp.stars['Long Trì'], 4); eq(cp.stars['Phượng Các'], 10);
  eq(cp.stars['Cô Thần'], 2); eq(cp.stars['Quả Tú'], 10);
  eq(cp.triet.join(','), '8,9');
  eq(cp.menhChu, 'Lộc Tồn'); // Mệnh ở Dần
  eq(cp.thanChu, 'Hỏa Tinh'); // năm Tý
  eq(cp.tuan.join(','), '10,11');
  // Mệnh ở Dần (tháng 1, giờ Tý), đại vận Mệnh = số Cục.
  eq(cp.menh, 2);
  eq(cp.palaces[2].daiVan, cp.cuc.n);
  eq(cp.palaces[3].daiVan, cp.cuc.n + 10);
  // Năm xem Bính Ngọ: tuổi 43, tiểu hạn từ Tuất đi thuận 42 cung → Thìn.
  eq(cp.view.tuoi, 43);
  eq(cp.view.tieuHan, (10 + 42) % 12);
  eq(cp.palaces[6].luuThaiTue, true);
  eq(cp.view.luuHoa['Thiên Đồng'], 'Lộc');
  // Thái Tuế ở cung năm sinh.
  eq(cp.palaces[0].thaiTue, 'Thái Tuế');
  eq(cp.palaces[cp.stars['Lộc Tồn']].bacSi, 'Bác Sĩ');
  // Mỗi cung có đúng một vị trí vòng Tràng Sinh khác nhau.
  eq(new Set(cp.palaces.map((p) => p.trangSinh)).size, 12);
});

test('luận giải 12 cung có nội dung, cung vô chính diệu mượn cung đối', function () {
  const cp = P.chartPro({ y: 1998, m: 3, d: 15, hour: 4, male: false }, { nowMs: NOW });
  const it = P.interpret(cp);
  eq(it.palaces.length, 12);
  it.palaces.forEach((p) => { ok(p.meaning, 'có ý nghĩa cung ' + p.name); ok(p.lines.length, 'có lời luận ' + p.name); });
  const empty = cp.palaces.find((p) => !p.main.length);
  ok(empty, 'có cung vô chính diệu');
  ok(it.palaces[empty.chi].borrowed, 'mượn cung đối');
  ok(it.summary.length >= 2);
});

test('tuổi: cung phi, sao hạn, Kim Lâu, Tam tai, tuổi hợp', function () {
  eq(P.kuaOf(1990, true), 1); // nam 1990 Khảm
  eq(P.kuaOf(1990, false), 8); // nữ 1990 Cấn
  eq(P.kuaOf(1985, true), 6); // nam 1985 Càn
  eq(P.kuaOf(1998, false), 4);
  const a = P.age({ y: 1998, m: 3, d: 15, hour: 4, male: false }, { nowMs: NOW });
  eq(a.name, 'Mậu Dần');
  eq(a.kua.name, 'Tốn');
  eq(a.kua.group, 'Đông tứ mệnh');
  eq(a.view.tuoi, 29);
  eq(a.view.cuuDieu.name, 'Vân Hán');
  eq(a.lucXung, 'Thân');
  eq(a.tamHop.join(','), 'Ngọ,Tuất');
  eq(a.view.tamTaiYears.join(','), 'Thân,Dậu,Tuất');
  ok(a.partners.best[0].pts >= a.partners.worst[0].pts);
  const m37 = P.age({ y: 1990, m: 6, d: 1, hour: 0, male: true }, { year: 2026 });
  eq(m37.view.tuoi, 37);
  eq(m37.view.cuuDieu.name, 'La Hầu');
  ok(m37.view.kimLau, 'tuổi 37 chia 9 dư 1 → Kim Lâu');
  const f17 = P.age({ y: 2010, m: 6, d: 1, hour: 0, male: false }, { year: 2026 });
  eq(f17.view.cuuDieu.name, 'Thái Bạch');
});

test('quan hệ chi: tam hợp, lục hợp, xung, hại', function () {
  eq(P.chiLink(0, 4).id, 'tam-hop');
  eq(P.chiLink(0, 1).id, 'luc-hop');
  eq(P.chiLink(0, 6).id, 'xung');
  eq(P.chiLink(0, 7).id, 'hai');
  eq(P.chiLink(2, 5).id, 'tu-xung');
});

test('ngày giao dịch: chỉ ngày thường, mua có thứ tự, mã hợp ngành', function () {
  const r = P.tradeDays({ y: 1998, m: 3, d: 15, hour: 4, male: false }, { nowMs: NOW, days: 30, industry: 'Ngân hàng' });
  ok(r.all.length >= 18 && r.all.length <= 23, 'số ngày làm việc ' + r.all.length);
  r.all.forEach((x) => ok(x.day.weekday >= 1 && x.day.weekday <= 5));
  eq(r.buy.length, 4);
  ok(r.buy[0].day.jd <= r.buy[1].day.jd, 'xếp theo ngày');
  const skip = P.tradeDays(null, { nowMs: NOW, days: 10, isTradingDay: () => false });
  eq(skip.all.length, 0);
  const fit = P.industryFit('Thổ');
  ok(fit.best.indexOf('Điện tử & Thiết bị điện') >= 0, 'Hỏa sinh Thổ');
  ok(fit.avoid.indexOf('Dược phẩm') >= 0, 'Mộc khắc Thổ');
  eq(P.symbolFit('Thổ', 'Ngân hàng', 'VCB').rel, 'sinh');
});


test('tam phương, cách cục, vận 12 tháng', function () {
  eq(P.tamPhuong(2).join(','), '2,6,10,8');
  const cp = P.chartPro({ y: 1984, m: 2, d: 2, hour: 0, male: true }, { nowMs: NOW });
  const pats = P.patterns(cp);
  ok(Array.isArray(pats));
  pats.forEach((x) => ok(x.name && x.text && /good|mid|bad/.test(x.tone)));
  // Mệnh có Thất Sát / Phá Quân / Tham Lang → Sát Phá Tham.
  const spt = ['Thất Sát', 'Phá Quân', 'Tham Lang'].some((s) => cp.stars[s] === cp.menh);
  eq(pats.some((x) => x.name === 'Sát Phá Tham'), spt);
  const mo = P.months(cp);
  eq(mo.list.length, 12);
  eq(new Set(mo.list.map((x) => x.chi)).size, 12);
  // Đẩu quân: từ lưu Thái Tuế Ngọ (6) nghịch đến tháng 1 (0 bước), thuận giờ Tý (0) → Ngọ.
  eq(mo.dauQuan, 6);
  eq(mo.list[0].canChi, 'Canh Dần'); // tháng Giêng năm Bính Ngọ
  mo.list.forEach((x) => ok(x.score >= 10 && x.score <= 95));
});

test('xem tuổi hai người', function () {
  const r = P.couple({ y: 1998, m: 3, d: 15, hour: 4, male: false }, { y: 1995, m: 5, d: 5, hour: 0, male: true });
  eq(r.items.length, 5);
  ok(r.items.some((x) => /lục hợp/.test(x.text)), 'Dần – Hợi lục hợp');
  ok(r.items.some((x) => /Ngũ quỷ/.test(x.text)), 'Tốn gặp Khôn là Ngũ quỷ');
  ok(r.score >= 0 && r.score <= 10);
  eq(P.couple(null, { y: 1995, m: 5, d: 5, hour: 0 }), null);
});

test('chọn ngày theo việc', function () {
  const list = P.pickDays(2027, 1, 'open', null);
  eq(list.length, 31);
  list.filter((x) => x.ok).forEach((x) => {
    ok(x.day.than.good, 'hoàng đạo');
    ok(['Khai', 'Mãn', 'Thành'].indexOf(x.day.truc.name) >= 0, 'trực hợp');
    eq(x.day.ky.length, 0);
  });
  const trade = P.pickDays(2027, 1, 'trade', { y: 1998, m: 3, d: 15, hour: 4, male: false });
  trade.filter((x) => x.ok).forEach((x) => { ok(x.day.weekday >= 1 && x.day.weekday <= 5); ok(x.day.xung.chi !== 2, 'không xung tuổi Dần'); });
});

test('Kinh Dịch: 64 quẻ khớp bảng Văn Vương, gieo Mai Hoa đúng công thức', function () {
  // Bảng chuẩn [quái dưới][quái trên] theo thứ tự Càn, Chấn, Khảm, Cấn, Khôn, Tốn, Ly, Đoài.
  const ORD = [1, 4, 6, 7, 8, 5, 3, 2];
  const KW = [
    [1, 34, 5, 26, 11, 9, 14, 43], [25, 51, 3, 27, 24, 42, 21, 17], [6, 40, 29, 4, 7, 59, 64, 47], [33, 62, 39, 52, 15, 53, 56, 31],
    [12, 16, 8, 23, 2, 20, 35, 45], [44, 32, 48, 18, 46, 57, 50, 28], [13, 55, 63, 22, 36, 37, 30, 49], [10, 54, 60, 41, 19, 61, 38, 58],
  ];
  const seen = new Set();
  for (let lo = 0; lo < 8; lo++) for (let up = 0; up < 8; up++) {
    const h = P.hexagram(ORD[up], ORD[lo]);
    eq(h.n, KW[lo][up], 'quái trên ' + ORD[up] + ' dưới ' + ORD[lo]);
    seen.add(h.n);
  }
  eq(seen.size, 64);
  const r = P.castMaiHoa(NOW, P.symbolNumber('HPG'));
  eq(P.symbolNumber('HPG'), 8 + 16 + 7);
  // 22/12/2026 âm 14/11 năm Ngọ (số 7), 17h giờ VN là giờ Dậu (số 10).
  eq(r.sums.a, 7 + 11 + 14 + 31);
  eq(r.sums.b, r.sums.a + r.hourChi + 1);
  eq(r.main.upper, ((r.sums.a - 1) % 8) + 1);
  eq(r.moving, ((r.sums.b - 1) % 6) + 1);
  eq(r.main.full, 'Sơn Thiên Đại Súc');
  eq(r.hu.full, 'Lôi Trạch Quy Muội');
  eq(r.bien.full, 'Sơn Phong Cổ');
  eq(r.verdict.title, 'Thể sinh Dụng');
});

test('ngày lễ, Tết âm và dương lịch', function () {
  ok(P.day(17, 2, 2026).fest.indexOf('Tết Nguyên đán') >= 0, 'Tết Bính Ngọ 17/2/2026');
  ok(P.day(16, 2, 2026).fest.indexOf('Giao thừa') >= 0, 'giao thừa 16/2/2026');
  ok(P.day(25, 9, 2026).fest.indexOf('Tết Trung thu') >= 0, 'Trung thu 15/8 âm = 25/9/2026');
  ok(P.day(2, 9, 2026).fest.indexOf('Quốc khánh') >= 0);
  eq(P.day(10, 3, 2026).fest.length, 0);
});

test('ý nghĩa sao phụ và vận 10 năm', function () {
  const b = { y: 1998, m: 3, d: 15, hour: 4, male: false };
  const cp = P.chartPro(b, { nowMs: NOW });
  cp.palaces.forEach((p) => P.starNotes(cp, p.chi).forEach((x) => ok(x.name && x.text, 'có nghĩa ' + x.name)));
  P.GOOD_STARS.concat(P.BAD_STARS).forEach((s) => ok(P.MINOR_Y[s], 'có nghĩa sao ' + s));
  const rows = P.years(b, 2026, 10);
  eq(rows.length, 10);
  eq(rows[0].tuoi, 29); eq(rows[9].tuoi, 38);
  eq(rows[0].name, 'Bính Ngọ'); eq(rows[2].name, 'Mậu Thân');
  eq(rows[2].tamTai, 'năm đầu'); // tuổi Dần: Tam tai Thân Dậu Tuất
  ok(rows[2].thaiTue.some((t) => /Xung/.test(t)), 'Thân xung Dần');
  rows.forEach((r) => ok(r.score >= 10 && r.score <= 95));
});

test('giờ Lý Thuần Phong, vận ngày, nghĩa nạp âm', function () {
  eq(P.lyThuanPhong(1, 1, 0).name, 'Đại An'); // tháng Giêng, mùng 1, giờ Tý
  eq(P.lyThuanPhong(1, 1, 1).name, 'Lưu Niên');
  eq(P.lyThuanPhong(1, 6, 0).name, 'Không Vong');
  const d = P.day(22, 12, 2026);
  eq(d.hours.length, 12);
  ok(d.hours.every((h) => h.ltp && h.ltp.name));
  const lk = P.dayLuck({ y: 1998, m: 3, d: 15, hour: 4, male: false }, d);
  ok(lk && lk.cung && lk.theme);
  // Ngày kế tiếp lưu nhật đi thuận một cung.
  const lk2 = P.dayLuck({ y: 1998, m: 3, d: 15, hour: 4, male: false }, P.addDays(d, 1));
  eq(lk2.chi, (lk.chi + 1) % 12);
  eq(Object.keys(P.NAP_AM_Y).length, 30);
  T.NAP_AM.forEach((n) => ok(P.NAP_AM_Y[n], 'có nghĩa ' + n));
});

test('quẻ hôm nay cho rổ mã', function () {
  const rows = P.basketToday({ y: 1998, m: 3, d: 15, hour: 4, male: false },
    [{ sym: 'HPG', industry: 'Kim loại' }, { sym: 'FPT', industry: 'Phần mềm & Dịch vụ Máy tính' }, { sym: 'VNM', industry: 'Sản xuất thực phẩm' }], NOW);
  eq(rows.length, 3);
  ok(rows[0].score >= rows[1].score && rows[1].score >= rows[2].score, 'xếp giảm dần');
  rows.forEach((r) => { ok(r.hex && r.verdict.title); ok(r.score >= 5 && r.score <= 95); });
  const anon = P.basketToday(null, [{ sym: 'HPG', industry: 'Kim loại' }], NOW);
  eq(anon[0].fit, null);
});

test('sổ người xem tử vi', function () {
  const Pp = P.people;
  let list = Pp.save([], { name: 'Mẹ', date: '1970-05-20', hour: 3, male: false });
  list = Pp.save(list, { name: 'Con', date: '2025-04-10', hour: 6, male: false });
  eq(list.length, 2); eq(list[0].name, 'Con');
  list = Pp.save(list, { name: 'mẹ', date: '1970-05-21', hour: 3, male: false }); // trùng tên thì thay
  eq(list.length, 2); eq(list[0].date, '1970-05-21');
  ok(Pp.find(list, { date: '2025-04-10', hour: 6, male: false }), 'tìm theo ngày giờ');
  eq(Pp.find(list, { date: '2025-04-10', hour: 6, male: true }), null);
  list = Pp.remove(list, list[0].id);
  eq(list.length, 1);
  eq(Pp.clean([{ name: '', date: '2000-01-01', hour: 0 }, { name: 'X', date: '2000-02-30', hour: 0 }, { name: 'Y', date: '2000-01-01', hour: 12 }, null, 'a']).length, 0);
  let many = [];
  for (let i = 0; i < 20; i++) many = Pp.save(many, { name: 'N' + i, date: '1990-01-' + String(i + 1).padStart(2, '0'), hour: 0 });
  eq(many.length, P.PEOPLE_MAX);
});

test('tứ trụ: năm đổi ở Lập xuân, tháng theo tiết, thập thần', function () {
  const a = P.bazi({ y: 1990, m: 8, d: 20, hour: 7 });
  eq(a.pillars.map((p) => p.name).join(','), 'Đinh Mùi,' + a.pillars[1].name + ',Giáp Thân,Canh Ngọ');
  eq(a.pillars[1].name, T.canChiName(T.dayCanChi(T.jdFromDate(20, 8, 1990)).can, T.dayCanChi(T.jdFromDate(20, 8, 1990)).chi));
  eq(a.pillars[2].god, 'Chính Ấn'); // Giáp (Mộc dương) sinh Đinh (Hỏa âm)
  eq(a.pillars[3].god, 'Chính Tài'); // Đinh khắc Canh, khác dấu
  const b = P.bazi({ y: 2026, m: 2, d: 3, hour: 0 });
  eq(b.pillars[3].name, 'Ất Tỵ'); eq(b.pillars[2].name, 'Kỷ Sửu');
  const c = P.bazi({ y: 2026, m: 2, d: 4, hour: 0 });
  eq(c.pillars[3].name, 'Bính Ngọ'); eq(c.pillars[2].name, 'Canh Dần');
  eq(T.ELEMENTS.reduce((t, e) => t + a.count[e], 0), 8);
  eq(a.dung.length, 2);
  eq(P.thapThan(0, 0), 'Tỷ Kiên'); eq(P.thapThan(0, 1), 'Kiếp Tài'); eq(P.thapThan(0, 6), 'Thất Sát'); eq(P.thapThan(0, 7), 'Chính Quan');
  eq(P.bazi({ y: 1990, m: 2, d: 30, hour: 0 }), null);
});

test('đại vận Tứ trụ', function () {
  // Nam sinh 20/8/1990 (Canh dương): đi thuận, tiết sau là Bạch lộ ~8/9.
  const L = P.baziLuck({ y: 1990, m: 8, d: 20, hour: 7, male: true }, { year: 2026 });
  ok(L.forward);
  ok(L.days >= 15 && L.days <= 22, 'số ngày tới Bạch lộ ' + L.days);
  eq(L.start, Math.round(L.days / 3));
  eq(L.list[0].name, 'Ất Dậu'); // tháng Giáp Thân tiến 1
  eq(L.list[1].from, L.start + 10);
  eq(L.list.filter((x) => x.now).length, 1);
  eq(L.year.name, 'Bính Ngọ');
  const F = P.baziLuck({ y: 1990, m: 8, d: 20, hour: 7, male: false }, { year: 2026 });
  ok(!F.forward);
  eq(F.list[0].name, 'Quý Mùi'); // lùi 1
});

test('tuổi làm nhà và 24 tiết khí', function () {
  eq(P.hoangOc(29).name, 'Ngũ Thọ Tử');
  eq(P.hoangOc(10).name, 'Nhất Cát');
  eq(P.hoangOc(32).name, 'Ngũ Thọ Tử'); // 30 Tam Địa Sát, 31 Tứ Tấn Tài, 32 Ngũ Thọ Tử
  eq(P.hoangOc(33).name, 'Lục Hoang Ốc');
  eq(P.hoangOc(41).name, 'Ngũ Thọ Tử'); // Tứ Tấn Tài + 1
  eq(P.hoangOc(9), null);
  const b = P.buildYear({ y: 1998, m: 3, d: 15, hour: 4, male: false }, 2026);
  eq(b.tuoi, 29);
  ok(!b.ok && b.bad.indexOf('Ngũ Thọ Tử') >= 0);
  const t = P.solarTerms(2026);
  eq(t.length, 24);
  eq(t.find((x) => x.name === 'Lập xuân').m, 2);
  eq(t.find((x) => x.name === 'Đông chí').d, 22);
});

test('gieo ba đồng xu', function () {
  // Hào 1 = 9 (lão dương, động), 2..6 = 7 (thiếu dương) → Thuần Càn, biến hào 1 → Thiên Phong Cấu.
  const c = P.castCoins(null, [[3, 3, 3], [3, 2, 2], [3, 2, 2], [3, 2, 2], [3, 2, 2], [3, 2, 2]]);
  eq(c.main.full, 'Thuần Càn');
  eq(c.moving.join(','), '1');
  eq(c.bien.full, 'Thiên Phong Cấu');
  const q = P.castCoins(null, [[2, 2, 3], [2, 2, 3], [2, 2, 3], [2, 2, 3], [2, 2, 3], [2, 2, 3]]); // toàn 7
  eq(q.moving.length, 0); eq(q.bien, null);
  let i = 0; const seq = [0.1, 0.9, 0.4, 0.6];
  const r = P.castCoins(() => seq[i++ % 4]);
  eq(r.throws.length, 6);
  ok(r.sums.every((v) => v >= 6 && v <= 9));
});

console.log((fail ? '✗' : '✓') + ' tuvi-pro: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
