// Kiểm thử dịch vụ tử vi (js/tuvi-more.js): node tests/tuvi-more.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['tuvi', 'tuvi-pro', 'tuvi-more'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const T = VST.tuvi, M = VST.tuviMore, eq = assert.strictEqual;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const B = { y: 1997, m: 9, d: 7, hour: 6, male: true }; // Đinh Sửu, âm lịch 7/8, giờ Ngọ
const at = (cf, star) => T.CHI[cf.stars[star]];

test('Bảng độ sáng đủ 12 cung, đúng vài vị trí kinh điển', () => {
  Object.keys(M.BRIGHT).forEach((s) => { eq(M.BRIGHT[s].length, 12, s); M.BRIGHT[s].forEach((k) => assert('MVĐBH'.indexOf(k) >= 0, s + ' ' + k)); });
  eq(M.bright('Thất Sát', 2).k, 'M'); eq(M.bright('Thất Sát', 8).k, 'M'); eq(M.bright('Thất Sát', 0).k, 'M'); eq(M.bright('Thất Sát', 6).k, 'M');
  eq(M.bright('Thái Âm', 11).k, 'M'); eq(M.bright('Thái Âm', 3).k, 'H');
  eq(M.bright('Thái Dương', 6).k, 'M'); eq(M.bright('Thái Dương', 11).k, 'H');
  eq(M.bright('Liêm Trinh', 4).k, 'M'); eq(M.bright('Cự Môn', 3).k, 'M'); eq(M.bright('Phá Quân', 0).k, 'M');
  eq(M.bright('Kình Dương', 1).k, 'Đ'); eq(M.bright('Kình Dương', 6).k, 'H');
  eq(M.bright('Văn Xương', 1), null);
});
test('Lá số đầy đủ: phụ tinh thêm an đúng (tuổi Đinh Sửu)', () => {
  const cf = M.chartFull(B, { year: 2026 });
  eq(T.CHI[cf.menh], 'Mão'); eq(cf.cuc.name, 'Kim tứ cục');
  eq(at(cf, 'Thiên Quan'), 'Dần'); eq(at(cf, 'Thiên Phúc'), 'Hợi'); eq(at(cf, 'Lưu Hà'), 'Thân'); eq(at(cf, 'Thiên Trù'), 'Tỵ');
  eq(at(cf, 'Lộc Tồn'), 'Ngọ'); eq(at(cf, 'Văn Tinh'), 'Dậu'); eq(at(cf, 'Quốc Ấn'), 'Dần'); eq(at(cf, 'Đường Phù'), 'Hợi');
  eq(at(cf, 'Hoa Cái'), 'Sửu'); eq(at(cf, 'Kiếp Sát'), 'Dần'); eq(at(cf, 'Phá Toái'), 'Sửu'); eq(at(cf, 'Thiên Không'), 'Dần');
  eq(at(cf, 'Thiên La'), 'Thìn'); eq(at(cf, 'Địa Võng'), 'Tuất'); eq(at(cf, 'Thiên Đức'), 'Tuất'); eq(at(cf, 'Nguyệt Đức'), 'Ngọ');
  eq(at(cf, 'Thiên Giải'), 'Mão'); eq(at(cf, 'Địa Giải'), 'Dần'); eq(at(cf, 'Giải Thần'), at(cf, 'Phượng Các'));
  eq(at(cf, 'Thiên Thương'), T.CHI[cf.palaceOf('Nô Bộc')]); eq(at(cf, 'Thiên Sứ'), T.CHI[cf.palaceOf('Tật Ách')]);
  // Thai Phụ, Phong Cáo kẹp Văn Khúc cách 2 cung.
  eq((cf.stars['Thai Phụ'] - cf.stars['Văn Khúc'] + 12) % 12, 2); eq((cf.stars['Văn Khúc'] - cf.stars['Phong Cáo'] + 12) % 12, 2);
  // Mỗi phụ tinh thêm nằm đúng một cung.
  const n = cf.palaces.reduce((t, p) => t + p.minor.filter((s) => s.extra).length, 0);
  eq(n, Object.keys(cf.extra).length); eq(n, 28);
  // Chính tinh có độ sáng.
  cf.palaces.forEach((p) => p.main.forEach((s) => assert(s.bright && s.bright.name, s.name)));
});
test('Luận giải: tổng luận, 12 cung, 12 đại vận theo thứ tự', () => {
  const rd = M.reading(M.chartFull(B, { year: 2026 }));
  eq(rd.palaces.length, 12); eq(rd.daiVan.length, 12); eq(rd.strong.length, 3); eq(rd.weak.length, 3);
  assert(rd.overview[0].indexOf('Đinh Sửu') >= 0);
  assert(rd.overview.some((x) => x.indexOf('Thiên Tướng') >= 0));
  for (let i = 1; i < 12; i++) eq(rd.daiVan[i].from - rd.daiVan[i - 1].from, 10);
  eq(rd.daiVan[0].from, 4); eq(rd.daiVan[0].cung, 'Mệnh');
  eq(rd.daiVan[1].cung, 'Huynh Đệ'); // âm nam đi nghịch
  assert(rd.best.from <= 85 && rd.worst.from <= 85);
});
test('Sao Cửu Diệu, Kim Lâu, Thái Tuế', () => {
  eq(M.saoOf(10, true), 'La Hầu'); eq(M.saoOf(10, false), 'Kế Đô'); eq(M.saoOf(18, true), 'Mộc Đức'); eq(M.saoOf(18, false), 'Thủy Diệu');
  eq(M.saoOf(31, true), 'Thái Bạch');
  assert(M.isKimLau(19) && M.isKimLau(21) && M.isKimLau(24) && M.isKimLau(26)); assert(!M.isKimLau(20) && !M.isKimLau(22));
  const ids = (a, b) => M.thaiTue(a, b).map((x) => x.id).join(',');
  eq(ids(6, 0), 'xung'); eq(ids(0, 3), 'hinh'); eq(ids(0, 7), 'hai'); eq(ids(0, 9), 'pha'); eq(ids(1, 1), 'truc'); eq(ids(4, 4), 'truc,hinh');
  Object.keys(M.CUNG_SAO).forEach((k) => assert(M.SAO_INFO[k], k));
});
test('Tử vi trọn đời', () => {
  const lt = M.lifetime(1997, true, { year: 2026 });
  eq(lt.name, 'Đinh Sửu'); eq(lt.animal, 'Trâu'); eq(lt.napAm.name, 'Giản Hạ Thủy'); eq(lt.kua.name, 'Chấn');
  eq(lt.stages.length, 6); eq(lt.next.length, 12); eq(lt.next[0].year, 2026); eq(lt.next[0].tuoi, 30);
  assert(lt.spouse.best[0].score >= lt.spouse.best[5].score);
  assert(lt.hard.every((h) => h.why.length));
  eq(M.lifetime(1800, true), null);
});
test('Tử vi năm: theo năm sinh và theo lá số', () => {
  const a = M.yearReport({ y: 1997, male: true }, 2027);
  eq(a.name, 'Đinh Mùi'); eq(a.tuoi, 31); eq(a.sao, 'Thái Bạch'); eq(a.areas.length, 4); eq(a.months.length, 12); eq(a.full, false);
  assert(a.thaiTue.some((t) => t.id === 'xung'));
  const b = M.yearReport(B, 2027);
  eq(b.full, true); eq(b.months.length, 12); assert(b.tieuHan && b.tieuHan.cung);
  [a, b].forEach((r) => r.areas.concat(r.months).forEach((x) => assert(x.score >= 10 && x.score <= 95)));
  eq(M.yearReport({ y: 1997, male: true }, 1990), null);
});
test('12 con giáp trong ngày: ổn định, ngày xung thấp nhất nhóm', () => {
  const z = M.zodiacDay(24, 12, 2026), z2 = M.zodiacDay(24, 12, 2026);
  eq(z.list.length, 12); eq(JSON.stringify(z.list), JSON.stringify(z2.list));
  const xung = z.list.find((x) => x.rel.id === 'xung'), hop = z.list.filter((x) => x.rel.id === 'tam-hop');
  assert(hop.every((h) => h.score > xung.score));
  z.list.forEach((x) => { eq(x.areas.length, 4); assert(x.color && x.number != null && x.hours.length); });
});
test('Năm cưới và năm sinh con', () => {
  const w = M.marriageYears(1999, false, 2026, 6);
  assert(w.find((r) => r.year === 2026).bad.some((x) => x.indexOf('Kim Lâu') === 0)); // nữ 28 tuổi mụ: Kim Lâu
  assert(M.marriageYears(1999, true, 2026, 6).every((r) => r.bad.every((x) => x.indexOf('Kim Lâu') < 0)));
  const c = M.childYears(1997, 1999, 2026, 8);
  eq(c.length, 8); c.forEach((r) => assert(r.score >= 0 && r.score <= 10 && r.items.length === 5));
});

test('Kết luận tổng: đủ mục, có căn cứ, khác nhau giữa các lá số, không tự mâu thuẫn', () => {
  const v = M.verdict(M.chartFull(B, { year: 2026 }), { name: 'An' });
  assert(v.headline.indexOf('An: ') === 0);
  eq(v.sections.map((x) => x.id).join(','), 'ban,nghiep,tien,nha,khoe,van');
  v.sections.forEach((x) => { assert(x.text.length > 40 && x.basis.length, x.id); assert(['good', 'mid', 'bad'].indexOf(x.tone) >= 0); });
  assert(v.advice.length >= 2);
  const rank = { good: 2, mid: 1, bad: 0 };
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const heads = new Set(), grades = {};
  for (let i = 0; i < 400; i++) {
    const b = { y: 1950 + Math.floor(rnd() * 60), m: 1 + Math.floor(rnd() * 12), d: 1 + Math.floor(rnd() * 28), hour: Math.floor(rnd() * 12), male: rnd() < 0.5 };
    const x = M.verdict(M.chartFull(b, { year: 2026 }));
    heads.add(x.headline); grades[x.grade.name] = (grades[x.grade.name] || 0) + 1;
    const all = x.headline + ' ' + x.sections.map((s) => s.text).join(' ') + ' ' + x.advice.join(' ');
    assert(!/undefined|NaN|null|: \.|\(\)/.test(all), all.slice(0, 200));
    eq(x.grade, M.GRADES.find((g) => x.score >= g.min));
    const sOf = (id) => x.sections.find((s) => s.id === id);
    assert(rank[sOf(x.strong).tone] >= rank[sOf(x.weak).tone], 'mặt mạnh không được kém hơn mặt yếu');
    // Chỉ nói "mạnh nhất … cần giữ nhất" khi hai mặt khác hạng.
    if (/Mạnh nhất ở/.test(x.headline)) assert(rank[sOf(x.strong).tone] > rank[sOf(x.weak).tone]);
  }
  assert(heads.size > 350, 'bài kết luận phải khác nhau theo lá số: ' + heads.size);
  M.GRADES.forEach((g) => assert(grades[g.name] > 0, 'không có lá số nào hạng ' + g.name));
});

console.log((fail ? '✗' : '✓') + ' tuvi-more: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
