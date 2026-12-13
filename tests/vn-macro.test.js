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

  test('htmlText bỏ thẻ và script', function () {
    eq(vn.htmlText('<p>Tăng <b>13,6%</b></p><script>x()</script>&nbsp;ok').trim(), 'Tăng 13,6% ok');
  });

  console.log('vn-macro: ' + pass + ' đạt, ' + fail + ' lỗi');
  if (fail) process.exit(1);
})();
