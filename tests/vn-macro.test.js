// Kiểm thử supabase/functions/vst-macro/vn.ts (đọc "Biểu số liệu" tháng của Tổng cục Thống kê): node tests/vn-macro.test.js
// Node ≥ 22 tự bỏ kiểu TypeScript khi import file .ts.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg || 'lệch') + ': ' + a + ' ≠ ' + b); }

(async function main() {
  let vn;
  try {
    vn = await import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', 'vst-macro', 'vn.ts')).href);
  } catch (e) {
    console.log('vn-macro: bỏ qua (Node này không import được .ts: ' + String(e.message).slice(0, 80) + ')');
    return;
  }
  const U = 'https://www.nso.gov.vn/wp-content/uploads/2026/12/';
  const get = (rows, s, p) => { const r = rows.find((x) => x.s === s && x.p === p); return r ? r.v : undefined; };

  test('tên file biểu tháng → kỳ; bỏ file CPI, tiếng Anh, quý, khảo sát', function () {
    eq(JSON.stringify(vn.filePeriod(U + '2.-Bieu-T11.2026-02.12-final.xlsx')), '{"y":2026,"m":11}');
    eq(JSON.stringify(vn.filePeriod(U + '02.-Bieu-thang-9.2026.xlsx')), '{"y":2026,"m":9}');
    eq(JSON.stringify(vn.filePeriod(U + '02-Bieu-3.2024-thay-doi.xlsx')), '{"y":2024,"m":3}');
    eq(JSON.stringify(vn.filePeriod(U + '02.-Bieu-so-lieu-T4.2024-thay-doi.xlsx')), '{"y":2024,"m":4}');
    eq(JSON.stringify(vn.filePeriod(U + '2.-So-lieu-T11.2025.xlsx')), '{"y":2025,"m":11}');
    eq(JSON.stringify(vn.filePeriod(U + '2.-So-lieu-6-thang-2025.xlsx')), '{"y":2025,"m":6}');
    eq(vn.filePeriod(U + 'So-lieu-CPI-thang-12.2025.xlsx'), null);
    eq(vn.filePeriod(U + '02.-Bieu-12.2025_ENG-gui.xlsx'), null);
    eq(vn.filePeriod(U + 'Bieu-so-lieu-cong-bo-ksms2025_f_s.xlsx'), null);
    eq(vn.filePeriod(U + 'IIP-Vie.xlsx'), null);
    eq(vn.filePeriod('https://evil.example/wp-content/uploads/2.-Bieu-T11.2026.xlsx'), null, 'chỉ nso.gov.vn');
    eq(vn.filePeriod('http://www.nso.gov.vn/wp-content/uploads/2.-Bieu-T11.2026.xlsx'), null, 'chỉ https');
  });

  test('đọc số kiểu Excel và kiểu Việt Nam', function () {
    eq(vn.num(118.6), 118.6);
    eq(vn.num(' 701,535 '), 701535);
    eq(vn.num('7.343,0'), 7343);
    eq(vn.num('26,80'), 26.8);
    eq(vn.num('-'), null);
    eq(vn.num(''), null);
    eq(vn.viNum('26,80'), 26.8);
    eq(vn.viNum('7.343,0'), 7343);
  });

  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'nso-bieu-t11-2026.json'), 'utf8'));
  const wb = vn.parseWorkbook(fx);

  test('biểu tháng 11/2026: kỳ và các bảng tìm được', function () {
    eq(JSON.stringify(wb.period), '{"y":2026,"m":11}');
    eq(wb.found.slice().sort().join(','), 'cpi,iip,kqt,nk,retail,vdt,xk');
    ok(wb.rows.length > 150, 'đủ dòng: ' + wb.rows.length);
    ok(wb.rows.every((r) => /^[a-z0-9_.]{2,60}$/.test(r.s) && /^\d{4}-\d{2}-01$/.test(r.p) && isFinite(r.v)), 'dạng dòng');
  });

  test('IIP: % so cùng kỳ (chỉ số − 100), tháng trước lấy cột sơ bộ', function () {
    near(get(wb.rows, 'iip.total.yoy', '2026-11-01'), 18.6, 0.01);
    near(get(wb.rows, 'iip.total.yoy', '2026-10-01'), 15.6, 0.01);
    near(get(wb.rows, 'iip.total.ytd_yoy', '2026-11-01'), 13.0, 0.01);
    near(get(wb.rows, 'iip.total.mom', '2026-11-01'), 3.6, 0.01);
    ok(get(wb.rows, 'iip.mfg.yoy', '2026-11-01') !== undefined, 'chế biến chế tạo');
  });

  test('vốn đầu tư ngân sách, bán lẻ, xuất nhập khẩu, khách quốc tế', function () {
    eq(get(wb.rows, 'vdt.total.m', '2026-11-01'), 129255);
    eq(get(wb.rows, 'vdt.total.ytd', '2026-11-01'), 913706);
    near(get(wb.rows, 'vdt.total.ytd_yoy', '2026-11-01'), 20.1, 0.01);
    near(get(wb.rows, 'vdt.total.ytd_plan', '2026-11-01'), 77.4, 0.01);
    eq(get(wb.rows, 'retail.total.m', '2026-11-01'), 718011);
    eq(get(wb.rows, 'retail.total.m', '2026-10-01'), 701535, 'chuỗi " 701,535 "');
    near(get(wb.rows, 'retail.total.yoy', '2026-11-01'), 16.7, 0.01);
    eq(get(wb.rows, 'xk.total.m', '2026-11-01'), 65316);
    eq(get(wb.rows, 'xk.total.ytd', '2026-11-01'), 564680);
    near(get(wb.rows, 'xk.total.yoy', '2026-11-01'), 66.1, 0.01);
    eq(get(wb.rows, 'nk.total.m', '2026-11-01'), 61082);
    eq(get(wb.rows, 'kqt.total.m', '2026-11-01'), 2019439);
  });

  test('CPI: so cùng kỳ, so tháng 12 năm trước, so tháng trước, bình quân; lạm phát cơ bản giữ %', function () {
    near(get(wb.rows, 'cpi.total.yoy', '2026-11-01'), 3.14, 0.001);
    near(get(wb.rows, 'cpi.total.mom', '2026-11-01'), -1.41, 0.001);
    near(get(wb.rows, 'cpi.total.ytd', '2026-11-01'), 2.94, 0.001);
    near(get(wb.rows, 'cpi.total.avg', '2026-11-01'), 4.44, 0.001);
    near(get(wb.rows, 'core.yoy', '2026-11-01'), 3.68, 0.001);
    near(get(wb.rows, 'core.avg', '2026-11-01'), 4.19, 0.001);
  });

  // Bố cục biểu tháng 12 (cột cả năm ghi "Năm 2024", bảng IIP không có chữ "phân theo ngành", CPI có cột bình quân quý IV).
  const dec = {
    '10.IIPthang': [
      ['10. Chỉ số sản xuất công nghiệp tháng 12 và cả năm 2024'],
      [null, null, null, null, '%'],
      [null, 'Tháng 11', 'Tháng 12', 'Tháng 12 ', 'Năm 2024'],
      [null, 'năm 2024', 'năm 2024', 'năm 2024', 'so với'],
      [null, 'so với', 'so với', 'so với', 'năm 2023'],
      [null, 'cùng kỳ', 'tháng ', 'cùng kỳ'],
      [null, 'năm trước', 'trước', 'năm trước'],
      ['Toàn ngành công nghiệp', 107.95, 100.79, 108.84, 108.35],
      ['Khai khoáng', 89.84, 101.45, 96.33, 93.51],
    ],
    '11.IIPquy': [['11. Chỉ số sản xuất công nghiệp các quý năm 2024'], ['Toàn ngành công nghiệp', 1, 2, 3]],
    '23. VĐT NSNN': [
      ['23. Vốn đầu tư thực hiện từ nguồn ngân sách Nhà nước'],
      [null, null, null, null, null, null, 'Tỷ đồng'],
      [null, null, 'Thực hiện', 'Ước tính ', 'Năm ', 'Năm 2024', 'Năm 2024'],
      [null, null, 'tháng 11', 'tháng 12', '2024', 'so với', 'so với'],
      [null, null, 'năm', 'năm', null, ' kế hoạch', 'năm 2023'],
      [null, null, '2024', '2024', null, 'năm (%)', '(%)'],
      ['TỔNG SỐ', null, 79042.785, 86378.378, 661294.163, 84.627, 103.309],
      [null, 'Trung ương', 12398.52, 13826.52, 112804.14, 87.114, 99.57],
      [null, 'Địa phương'],
      [null, 'Vốn ngân sách NN cấp tỉnh', 45756.35, 50201.38, 370180.789, 80.269, 102.558],
    ],
    '28.XK tháng': [
      ['28. Hàng hóa xuất khẩu'],
      [null, null, null, null, null, null, null, null, null, 'Nghìn tấn; Triệu USD'],
      [null, null, 'Sơ bộ', 'Sơ bộ', 'Sơ bộ', 'Sơ bộ', 'Tháng 12 năm 2024', 'Tháng 12 năm 2024', 'Năm 2024', 'Năm 2024'],
      [null, null, 'tháng 12', 'tháng 12', 'năm', 'năm', 'so với cùng kỳ', 'so với cùng kỳ', 'so với', 'so với'],
      [null, null, 'năm 2024', 'năm 2024', '2024', '2024', 'năm trước (%)', 'năm trước (%)', 'năm trước (%)', 'năm trước (%)'],
      [null, null, 'Lượng', 'Trị giá', 'Lượng', 'Trị giá', 'Lượng', 'Trị giá', 'Lượng', 'Trị giá'],
      ['TỔNG TRỊ GIÁ', null, null, 35528.989, null, 405531.741, null, 112.847, null, 114.324],
      [null, 'Gạo', 590.3, 363.96, 9042.57, 5666.12, 119.88, 107.47, 111.2, 121.18],
    ],
    '33.CPI': [
      ['33. Chỉ số giá tiêu dùng, chỉ số giá vàng, chỉ số giá đô la '],
      ['       và lạm phát cơ bản tháng 12 năm 2024'],
      [null, null, null, null, null, '%'],
      [null, 'Tháng 12 năm 2024 so với', 'Tháng 12 năm 2024 so với', 'Tháng 12 năm 2024 so với', 'Bình quân quý IV', 'Năm 2024'],
      [null, 'Kỳ gốc', 'Tháng 12', 'Tháng 11', 'năm 2024', 'so  với '],
      [null, '(2019)', 'năm', 'năm', 'so với cùng kỳ', 'năm 2023'],
      [null, null, '2023', '2024', 'năm trước'],
      ['CHỈ SỐ GIÁ TIÊU DÙNG', 117.137, 102.9417, 100.2869, 102.8663, 103.6262],
      ['Lạm phát cơ bản', null, 2.85, 0.25, null, 2.71],
    ],
  };
  const wd = vn.parseWorkbook(dec);

  test('biểu tháng 12: kỳ, bỏ bảng theo quý, cột cả năm', function () {
    eq(JSON.stringify(wd.period), '{"y":2024,"m":12}');
    ok(wd.found.includes('iip'), 'tìm thấy IIP tháng 12');
    near(get(wd.rows, 'iip.total.yoy', '2024-12-01'), 8.84, 0.001);
    near(get(wd.rows, 'iip.total.yoy', '2024-11-01'), 7.95, 0.001);
    near(get(wd.rows, 'iip.total.mom', '2024-12-01'), 0.79, 0.001);
    near(get(wd.rows, 'iip.total.ytd_yoy', '2024-12-01'), 8.35, 0.001, 'Năm 2024 so với năm 2023');
    near(get(wd.rows, 'vdt.total.ytd', '2024-12-01'), 661294.163, 0.01);
    near(get(wd.rows, 'vdt.total.ytd_yoy', '2024-12-01'), 3.309, 0.001);
    near(get(wd.rows, 'vdt.total.ytd_plan', '2024-12-01'), 84.627, 0.001);
    near(get(wd.rows, 'vdt.local.ytd', '2024-12-01'), 661294.163 - 112804.14, 0.01, 'địa phương = tổng − trung ương');
    near(get(wd.rows, 'xk.total.ytd', '2024-12-01'), 405531.741, 0.01);
    near(get(wd.rows, 'xk.total.ytd_yoy', '2024-12-01'), 14.324, 0.001);
    near(get(wd.rows, 'xk.rice.m', '2024-12-01'), 363.96, 0.01, 'gạo lấy cột trị giá');
    near(get(wd.rows, 'cpi.total.avg', '2024-12-01'), 3.626, 0.001, 'bình quân cả năm, không phải quý IV');
    near(get(wd.rows, 'cpi.total.yoy', '2024-12-01'), 2.942, 0.001);
    near(get(wd.rows, 'core.avg', '2024-12-01'), 2.71, 0.001);
  });

  test('lời văn báo cáo: FDI, thị trường lớn nhất, doanh nghiệp mới', function () {
    const t = 'Vốn đầu tư trực tiếp nước ngoài thực hiện tại Việt Nam 11 tháng năm 2026 ước đạt 26,80 tỷ USD, tăng 13,6% so với cùng kỳ năm trước. '
      + 'Tổng vốn đầu tư nước ngoài đăng ký vào Việt Nam tính đến ngày 30/11/2026 bao gồm: vốn đăng ký cấp mới, vốn đăng ký điều chỉnh và giá trị góp vốn, mua cổ phần của nhà đầu tư nước ngoài đạt 58,11 tỷ USD, tăng 72,5% so với cùng kỳ năm trước. '
      + 'Hoa Kỳ là thị trường xuất khẩu lớn nhất của Việt Nam với kim ngạch đạt 179,03 tỷ USD. '
      + 'Trung Quốc là thị trường nhập khẩu lớn nhất của Việt Nam với kim ngạch đạt 240,05 tỷ USD. '
      + 'Trong tháng Mười Một, cả nước có gần 10,5 nghìn doanh nghiệp thành lập mới.';
    const r = vn.parseReportText(t, 2026, 11);
    eq(get(r, 'fdi.real.ytd', '2026-11-01'), 26.8);
    eq(get(r, 'fdi.real.ytd_yoy', '2026-11-01'), 13.6);
    eq(get(r, 'fdi.reg.ytd', '2026-11-01'), 58.11);
    eq(get(r, 'fdi.reg.ytd_yoy', '2026-11-01'), 72.5);
    eq(get(r, 'mkt.xk_us.ytd', '2026-11-01'), 179.03);
    eq(get(r, 'mkt.nk_cn.ytd', '2026-11-01'), 240.05);
    eq(get(r, 'dn.new.m', '2026-11-01'), 10.5);
    eq(vn.parseReportText('không có gì', 2026, 11).length, 0);
  });

  test('danh sách file: lọc, bỏ trùng, xếp theo ngày tải lên', function () {
    const f = vn.pickFiles([
      { source_url: U + '2.-Bieu-T11.2026-02.12-final.xlsx', date: '2026-12-03T08:43:41', post: 63156 },
      { source_url: U + 'So-lieu-CPI-thang-11.2026.xlsx', date: '2026-12-03T08:00:00', post: 1 },
      { source_url: U + '2.-Bieu-thang-10.2026.xlsx', date: '2026-11-03T08:20:21', post: 62888 },
      { source_url: U + '2.-Bieu-thang-10.2026.xlsx', date: '2026-11-03T08:20:21', post: 62888 },
      { source_url: 'https://www.nso.gov.vn/wp-content/uploads/2023/05/02-Bieu-T5.2023.xlsx', date: '2023-05-29T08:00:00', post: 2 },
    ]);
    eq(f.length, 2);
    eq(f[0].m, 10); eq(f[1].m, 11); eq(f[1].post, 63156);
  });

  test('file "Số liệu" không ghi "ước tính tháng": lấy kỳ từ nhãn cột', function () {
    const T = '2. Chỉ số sản xuất công nghiệp phân theo ngành công nghiệp';
    const iip = [
      [T, T, T, T, T], [], [null, null, null, null, '%'],
      [null, 'Tháng 10', 'Tháng 11', 'Tháng 11', '11 tháng'],
      [null, 'năm 2025', 'năm 2025', 'năm 2025', 'năm 2025'],
      [null, 'so với', 'so với', 'so với', 'so với'],
      [null, 'cùng kỳ', 'tháng ', 'cùng kỳ', 'cùng kỳ '],
      [null, 'năm trước', 'trước', 'năm trước', 'năm trước'],
      ['Toàn ngành công nghiệp', 110.44, 102.34, 110.76, 109.34],
      ['Khai khoáng', 106.1, 106.04, 106.98, 100.85],
    ];
    const r = vn.parseWorkbook({ '2.IIPthang': iip });
    eq(r.period && r.period.y, 2025); eq(r.period && r.period.m, 11);
    eq(get(r.rows, 'iip.total.yoy', '2025-11-01'), 10.76);
    eq(get(r.rows, 'iip.total.yoy', '2025-10-01'), 10.44);
    eq(get(r.rows, 'iip.total.mom', '2025-11-01'), 2.34);
    eq(get(r.rows, 'iip.total.ytd_yoy', '2025-11-01'), 9.34);
    const jan = [
      [T], [null, 'Tháng 12', 'Tháng 1'], [null, 'năm 2025', 'năm 2026'], [null, 'so với cùng kỳ', 'so với cùng kỳ'],
      ['Toàn ngành công nghiệp', 109, 108],
    ];
    const j = vn.headerPeriod(jan, 'iip');
    eq(j && j.y, 2026); eq(j && j.m, 1);
  });

  test('tên file lạ: tháng-năm cách bằng "-", tên không ghi năm (năm theo thư mục tải lên)', function () {
    const N = 'https://www.nso.gov.vn/wp-content/uploads/';
    eq(JSON.stringify(vn.filePeriod(N + '2024/01/02-Bieu-T1-2024-1.xlsx')), '{"y":2024,"m":1}');
    eq(JSON.stringify(vn.filePeriod(N + '2026/03/02.-Bieu-T2.xlsx')), '{"y":2026,"m":2}');
    eq(JSON.stringify(vn.filePeriod(N + '2027/01/02.-Bieu-T12.xlsx')), '{"y":2026,"m":12}', 'T12 đăng tháng 1 năm sau');
    eq(vn.filePeriod(N + '2026/03/02.-Bieu-T2_EN_Tonghop-chung.xlsx'), null, 'bản tiếng Anh');
    ok(vn.englishTitle('02. Table Report T1.2026'));
    ok(vn.englishTitle('IIP -ENG'));
    ok(!vn.englishTitle('02. Bieu T2'));
    const f = vn.pickFiles([
      { source_url: N + '2026/03/02.-Bieu-T1.2026.xlsx', date: '2026-03-01T14:00:09', post: 60243, title: { rendered: '02. Table Report T1.2026' } },
      { source_url: N + '2026/02/02.-Bieu-T1.2026.xlsx', date: '2026-02-06T08:27:27', post: 60241, title: { rendered: '02. Bieu T1.2026' } },
      { source_url: N + '2026/03/02.-Bieu-T2.xlsx', date: '2026-03-06T08:31:52', post: 60365, title: { rendered: '02. Bieu T2' } },
    ]);
    eq(f.map((x) => x.y + '-' + x.m + '@' + x.post).join(','), '2026-1@60241,2026-2@60365');
  });

  test('biểu tháng 3: cột "Quý I" là lũy kế 3 tháng; bảng IIP chỉ ghi "Chỉ số sản xuất công nghiệp"', function () {
    const iip = [
      ['6. Chỉ số sản xuất công nghiệp'], [], [null, null, null, null, '%'],
      [null, 'Tháng 2', 'Tháng 3 ', 'Tháng 3', 'Quý I'],
      [null, 'năm 2025', 'năm 2025', 'năm 2025', 'năm 2025'],
      [null, 'so với', 'so với', 'so với', 'so với'],
      [null, 'cùng kỳ', 'tháng', 'cùng kỳ', 'cùng kỳ '],
      [null, 'năm trước', 'trước', 'năm trước', 'năm trước'],
      ['Toàn ngành công nghiệp', 117.56, 112.02, 108.63, 107.82],
    ];
    const xk = [
      ['20. Hàng hóa xuất khẩu'], [], [null, null, null, null, null, null, null, 'Nghìn tấn; Triệu USD'],
      [null, null, 'Sơ bộ', 'Sơ bộ', null, 'Sơ bộ', 'Sơ bộ', null, 'Tháng 3 năm 2025', 'Tháng 3 năm 2025', null, 'Quý I năm 2025', 'Quý I năm 2025'],
      [null, null, 'tháng 3', 'tháng 3', null, 'quý I', 'quý I', null, 'so với cùng kỳ', 'so với cùng kỳ', null, 'so với cùng kỳ', 'so với cùng kỳ'],
      [null, null, 'năm 2025', 'năm 2025', null, 'năm 2025', 'năm 2025', null, 'năm trước (%)', 'năm trước (%)', null, 'năm trước (%)', 'năm trước (%)'],
      [null, null, 'Lượng', 'Trị giá', null, 'Lượng', 'Trị giá', null, 'Lượng', 'Trị giá', null, 'Lượng', 'Trị giá'],
      ['TỔNG TRỊ GIÁ', null, null, 38509.84, null, null, 102835.88, null, null, 114.49, null, null, 110.64],
    ];
    const vdt = [
      ['17. Vốn đầu tư thực hiện từ nguồn ngân sách Nhà nước'], [null, null, null, null, null, null, 'Tỷ đồng'],
      [null, null, 'Thực hiện', 'Ước tính ', 'Ước tính ', 'Quý I năm', 'Quý I năm'],
      [null, null, 'tháng 02', 'tháng 3', 'quý I', '2025 so với', '2025 so với'],
      [null, null, 'năm', 'năm', 'năm', ' kế hoạch', 'cùng kỳ'],
      [null, null, '2025', '2025', '2025', '2025 (%)', 'năm trước (%)'],
      ['TỔNG SỐ', null, 37702.25, 43972.68, 116875.86, 13.46, 119.78],
    ];
    const cpi = [
      ['23. Chỉ số giá tiêu dùng, chỉ số giá vàng, chỉ số giá đô la'], ['và lạm phát cơ bản tháng 3 năm 2025'], [],
      [null, null, 'Tháng 3 năm 2025 so với', 'Tháng 3 năm 2025 so với', 'Tháng 3 năm 2025 so với', 'Tháng 3 năm 2025 so với', 'Bình quân quý I'],
      [null, null, 'Kỳ gốc', 'Tháng 3', 'Tháng 12', 'Tháng 02', 'năm 2025'],
      [null, null, '(2019)', 'năm', 'năm', 'năm', 'so với cùng kỳ'],
      [null, null, null, '2024', '2024', '2025', 'năm trước'],
      ['CHỈ SỐ GIÁ TIÊU DÙNG', null, 118.66, 103.13, 101.3, 99.97, 103.22],
    ];
    const r = vn.parseWorkbook({ '6.IIP': iip, '17.VDTNSNN': vdt, '20.XK tháng': xk, '23.CPI': cpi });
    eq(JSON.stringify(r.period), '{"y":2025,"m":3}');
    const P = '2025-03-01';
    near(get(r.rows, 'iip.total.yoy', P), 8.63, 1e-9); near(get(r.rows, 'iip.total.mom', P), 12.02, 1e-9);
    near(get(r.rows, 'iip.total.ytd_yoy', P), 7.82, 1e-9);
    near(get(r.rows, 'iip.total.yoy', '2025-02-01'), 17.56, 1e-9);
    eq(get(r.rows, 'xk.total.m', P), 38509.84); eq(get(r.rows, 'xk.total.ytd', P), 102835.88);
    near(get(r.rows, 'xk.total.ytd_yoy', P), 10.64, 1e-9);
    eq(get(r.rows, 'vdt.total.ytd', P), 116875.86); eq(get(r.rows, 'vdt.total.ytd_plan', P), 13.46);
    near(get(r.rows, 'vdt.total.ytd_yoy', P), 19.78, 1e-9);
    near(get(r.rows, 'cpi.total.avg', P), 3.22, 1e-9);
    // Biểu tháng khác không lấy cột "Quý ..." làm lũy kế.
    eq(vn.classify('quy i nam 2025', 1, 6).ytd, false);
    eq(vn.classify('quy ii nam 2025', 1, 3).ytd, false);
  });

  test('biểu tháng 1: lũy kế = tháng 1 khi bảng không có cột lũy kế', function () {
    const retail = [
      ['13. Tổng mức bán lẻ hàng hóa và doanh thu dịch vụ tiêu dùng'], [null, null, null, 'Tỷ đồng'],
      [null, 'Thực hiện', 'Ước tính', 'Tháng 1 năm 2026'],
      [null, 'tháng 12 năm 2025', 'tháng 1 năm 2026', 'so với cùng kỳ năm trước (%)'],
      ['Tổng số', 600000, 610000, 109.5],
    ];
    const iip = [
      ['2. Chỉ số sản xuất công nghiệp tháng 01 năm 2026'], [],
      [null, 'Tháng 01 năm 2026 so với tháng trước', 'Tháng 01 năm 2026 so với cùng kỳ năm trước'],
      ['Toàn ngành công nghiệp', 99.76, 121.54],
    ];
    const cpi = [
      ['16. Chỉ số giá tiêu dùng'], ['và lạm phát cơ bản tháng 01 năm 2026'],
      [null, 'Tháng 01 năm 2026 so với Tháng 01 năm 2025', 'Tháng 01 năm 2026 so với Tháng 12 năm 2025'],
      ['CHỈ SỐ GIÁ TIÊU DÙNG', 103.1, 100.5],
    ];
    const r = vn.parseWorkbook({ '2. IIP': iip, '13. Tongmuc': retail, '16. CPI': cpi });
    eq(JSON.stringify(r.period), '{"y":2026,"m":1}');
    const P = '2026-01-01';
    eq(get(r.rows, 'retail.total.m', P), 610000); eq(get(r.rows, 'retail.total.ytd', P), 610000);
    near(get(r.rows, 'retail.total.ytd_yoy', P), 9.5, 1e-9);
    near(get(r.rows, 'iip.total.ytd_yoy', P), 21.54, 1e-9);
    near(get(r.rows, 'cpi.total.avg', P), 3.1, 1e-9);
    near(get(r.rows, 'cpi.total.ytd', P), 0.5, 1e-9);
  });

  test('biểu tháng 1: cột "Năm 2025" (cả năm trước) không phải lũy kế; % kế hoạch = lũy kế / kế hoạch', function () {
    const xk = [
      ['6. Trị giá hàng hóa xuất khẩu ước tính tháng 01 năm 2026'], [null, null, null, 'Triệu USD'],
      [null, 'Trị giá', 'Trị giá', 'Trị giá'],
      [null, 'Năm 2025', 'Ước tính tháng 1 năm 2026', 'Tháng 1 năm 2026 so với cùng kỳ năm trước (%)'],
      ['TỔNG TRỊ GIÁ', 475059.57, 43189.637, 129.67],
    ];
    const vdt = [
      ['4. Vốn đầu tư thực hiện từ nguồn ngân sách Nhà nước'], [null, null, null, 'Tỷ đồng'],
      [null, 'Kế hoạch năm 2026', 'Ước tính tháng 1 năm 2026', 'Tháng 1 năm 2026 so với cùng kỳ năm trước (%)'],
      ['Tổng số', 890478.591, 43121.62, 119.28],
    ];
    const r = vn.parseWorkbook({ '6. XK': xk, '4. VDT': vdt });
    eq(JSON.stringify(r.period), '{"y":2026,"m":1}');
    const P = '2026-01-01';
    eq(get(r.rows, 'xk.total.ytd', P), 43189.637, 'lũy kế tháng 1 = tháng 1, không lấy cột cả năm trước');
    near(get(r.rows, 'xk.total.ytd_yoy', P), 29.67, 1e-9);
    near(get(r.rows, 'vdt.total.ytd_plan', P), 4.843, 1e-9, 'tỷ lệ so với kế hoạch tính từ số kế hoạch');
  });

  test('htmlText bỏ thẻ và script', function () {
    eq(vn.htmlText('<p>Tăng <b>13,6%</b></p><script>x()</script>&nbsp;ok').trim(), 'Tăng 13,6% ok');
  });

  console.log('vn-macro: ' + pass + ' đạt, ' + fail + ' lỗi');
  if (fail) process.exit(1);
})();
