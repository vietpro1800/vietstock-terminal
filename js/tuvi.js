// Gieo quẻ tử vi cho trang Khấn mã (temple.html): các hàm thuần (không DOM, không mạng), chạy được cả trong Node.
// Chỉ để vui, không phải khuyến nghị đầu tư.
//
// Cách tính (theo Tử vi Đẩu số, bản rút gọn):
//  1. Đổi ngày dương sang âm lịch theo thuật toán của Hồ Ngọc Đức, múi giờ +7 (`lunar`).
//  2. Can chi năm / ngày / giờ (`yearCanChi`, `dayCanChi`), nạp âm ngũ hành bản mệnh theo lục thập hoa giáp (`napAm`).
//  3. An cung Mệnh / Thân: khởi tháng Giêng ở Dần đi thuận đến tháng sinh, rồi từ đó đi nghịch (Mệnh) / thuận (Thân) đến giờ sinh.
//     12 cung đi thuận từ Mệnh: Mệnh, Phụ Mẫu, Phúc Đức, Điền Trạch, Quan Lộc, Nô Bộc, Thiên Di, Tật Ách, Tài Bạch, Tử Tức, Phu Thê, Huynh Đệ.
//  4. Can của cung theo "ngũ hổ độn" (can năm → can cung Dần), Cục = nạp âm của can chi cung Mệnh (Thủy 2, Mộc 3, Kim 4, Thổ 5, Hỏa 6).
//  5. An Tử Vi theo Cục và ngày âm: tìm k nhỏ nhất để (ngày + k) chia hết cho Cục, thương q tính từ Dần; k lẻ lùi k cung, k chẵn tiến k cung.
//     Chòm Tử Vi đi nghịch: Tử Vi, Thiên Cơ, (cách 1), Thái Dương, Vũ Khúc, Thiên Đồng, (cách 2), Liêm Trinh.
//     Thiên Phủ đối xứng Tử Vi qua trục Dần–Thân; chòm Thiên Phủ đi thuận: Thiên Phủ, Thái Âm, Tham Lang, Cự Môn, Thiên Tướng,
//     Thiên Lương, Thất Sát, (cách 3), Phá Quân.
//  6. Phụ tinh: Văn Xương (Tuất nghịch theo giờ), Văn Khúc (Thìn thuận theo giờ), Tả Phù (Thìn thuận theo tháng),
//     Hữu Bật (Tuất nghịch theo tháng), Lộc Tồn theo can năm, Kình Dương = Lộc Tồn + 1, Đà La = Lộc Tồn − 1; Tứ hóa theo can năm.
//  7. Quẻ cho một mã trong một ngày (`reading`): ngũ hành của mã (theo ngành) so với bản mệnh và can ngày, chi ngày so với
//     chi tuổi (tam hợp / lục hợp / lục xung), Lộc Tồn / Hóa Lộc / Hóa Kỵ ở cung Mệnh, Tài Bạch; cộng một chút ngẫu nhiên
//     cố định theo (ngày sinh, mã, ngày) để mỗi ngày một quẻ. Kiểm thử: node tests/tuvi.test.js
(function (root) {
  const VST = root.VST = root.VST || {};
  const TZ = 7;

  const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
  const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  // Giờ dương lịch của từng canh giờ (Tý 23–1 giờ…).
  const HOURS = CHI.map((c, i) => ({ id: i, name: c, from: (i * 2 + 23) % 24, to: (i * 2 + 1) % 24 }));
  const ELEMENTS = ['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ'];
  // Tương sinh: Kim → Thủy → Mộc → Hỏa → Thổ → Kim. Tương khắc: Kim → Mộc → Thổ → Thủy → Hỏa → Kim.
  const SINH = { Kim: 'Thủy', Thủy: 'Mộc', Mộc: 'Hỏa', Hỏa: 'Thổ', Thổ: 'Kim' };
  const KHAC = { Kim: 'Mộc', Mộc: 'Thổ', Thổ: 'Thủy', Thủy: 'Hỏa', Hỏa: 'Kim' };
  const CAN_ELEMENT = ['Mộc', 'Mộc', 'Hỏa', 'Hỏa', 'Thổ', 'Thổ', 'Kim', 'Kim', 'Thủy', 'Thủy'];
  const NAP_AM = [
    'Hải Trung Kim', 'Lư Trung Hỏa', 'Đại Lâm Mộc', 'Lộ Bàng Thổ', 'Kiếm Phong Kim', 'Sơn Đầu Hỏa',
    'Giản Hạ Thủy', 'Thành Đầu Thổ', 'Bạch Lạp Kim', 'Dương Liễu Mộc', 'Tuyền Trung Thủy', 'Ốc Thượng Thổ',
    'Tích Lịch Hỏa', 'Tùng Bách Mộc', 'Trường Lưu Thủy', 'Sa Trung Kim', 'Sơn Hạ Hỏa', 'Bình Địa Mộc',
    'Bích Thượng Thổ', 'Kim Bạch Kim', 'Phú Đăng Hỏa', 'Thiên Hà Thủy', 'Đại Trạch Thổ', 'Thoa Xuyến Kim',
    'Tang Đố Mộc', 'Đại Khê Thủy', 'Sa Trung Thổ', 'Thiên Thượng Hỏa', 'Thạch Lựu Mộc', 'Đại Hải Thủy',
  ];
  const CUC = { Thủy: 2, Mộc: 3, Kim: 4, Thổ: 5, Hỏa: 6 };
  const CUNG = ['Mệnh', 'Phụ Mẫu', 'Phúc Đức', 'Điền Trạch', 'Quan Lộc', 'Nô Bộc', 'Thiên Di', 'Tật Ách', 'Tài Bạch', 'Tử Tức', 'Phu Thê', 'Huynh Đệ'];
  const MAIN_STARS = ['Tử Vi', 'Thiên Cơ', 'Thái Dương', 'Vũ Khúc', 'Thiên Đồng', 'Liêm Trinh',
    'Thiên Phủ', 'Thái Âm', 'Tham Lang', 'Cự Môn', 'Thiên Tướng', 'Thiên Lương', 'Thất Sát', 'Phá Quân'];
  // Tứ hóa theo can năm: [Lộc, Quyền, Khoa, Kỵ].
  const TU_HOA = [
    ['Liêm Trinh', 'Phá Quân', 'Vũ Khúc', 'Thái Dương'],
    ['Thiên Cơ', 'Thiên Lương', 'Tử Vi', 'Thái Âm'],
    ['Thiên Đồng', 'Thiên Cơ', 'Văn Xương', 'Liêm Trinh'],
    ['Thái Âm', 'Thiên Đồng', 'Thiên Cơ', 'Cự Môn'],
    ['Tham Lang', 'Thái Âm', 'Hữu Bật', 'Thiên Cơ'],
    ['Vũ Khúc', 'Tham Lang', 'Thiên Lương', 'Văn Khúc'],
    ['Thái Dương', 'Vũ Khúc', 'Thái Âm', 'Thiên Đồng'],
    ['Cự Môn', 'Thái Dương', 'Văn Khúc', 'Văn Xương'],
    ['Thiên Lương', 'Tử Vi', 'Tả Phù', 'Vũ Khúc'],
    ['Phá Quân', 'Cự Môn', 'Thái Âm', 'Tham Lang'],
  ];
  const HOA = ['Lộc', 'Quyền', 'Khoa', 'Kỵ'];
  const LOC_TON = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0]; // cung (chi) của Lộc Tồn theo can năm
  // Tính cách giao dịch vui của 14 chính tinh khi đóng ở cung Mệnh.
  const STAR_TRAIT = {
    'Tử Vi': 'Đế tinh: thích cổ phiếu đầu ngành, vào lệnh đàng hoàng, ghét bị lùa.',
    'Thiên Cơ': 'Mưu tinh: giỏi đọc sóng ngắn, đổi chiến lược nhanh, cẩn thận kẻo nghĩ nhiều mua ít.',
    'Thái Dương': 'Quang minh: thích mã minh bạch, cổ tức đều, giao dịch hợp ban ngày hơn đêm Mỹ.',
    'Vũ Khúc': 'Tài tinh: nhạy với tiền, kỷ luật cắt lỗ cứng như thép.',
    'Thiên Đồng': 'Phúc tinh: ôm hàng thong thả, ít khi hoảng, nhưng dễ lỡ nhịp chốt lời.',
    'Liêm Trinh': 'Thứ đào hoa: mê mã có câu chuyện, cần giữ đầu lạnh khi tin đồn nổ.',
    'Thiên Phủ': 'Kho tiền: hợp tích sản dài hạn, quản lý vốn chắc tay.',
    'Thái Âm': 'Phú tinh: kiên nhẫn gom âm thầm, hợp mua vùng giá thấp.',
    'Tham Lang': 'Dục tinh: máu lướt sóng, thích mã biến động, nhớ đặt điểm dừng lỗ.',
    'Cự Môn': 'Ám tinh: hay soi lỗ hổng báo cáo tài chính, hợp vai phản biện.',
    'Thiên Tướng': 'Ấn tinh: thích đi theo dòng tiền lớn, trung thành với danh mục.',
    'Thiên Lương': 'Ấm tinh: thận trọng, hợp cổ phiếu phòng thủ, hay được "cứu" lúc thị trường xấu.',
    'Thất Sát': 'Tướng tinh: dám đánh lớn, vào ra quyết liệt, kiêng dùng ký quỹ quá tay.',
    'Phá Quân': 'Hao tinh: thích phá vỡ nền giá, săn điểm bùng nổ, nhưng hao tiền phí nếu đổi mã liên tục.',
  };
  // Ngũ hành của ngành (tên ngành ICB cấp 2 trong js/universe.js).
  const INDUSTRY_ELEMENT = {
    'Ngân hàng': 'Kim', 'Dịch vụ tài chính': 'Kim', 'Bảo hiểm phi nhân thọ': 'Kim', 'Bảo hiểm nhân thọ': 'Kim',
    'Kim loại': 'Kim', 'Công nghiệp nặng': 'Kim', 'Ô tô và phụ tùng': 'Kim', 'Hàng công nghiệp': 'Kim', 'Thiết bị và Phần cứng': 'Kim',
    'Xây dựng và Vật liệu': 'Thổ', 'Bất động sản': 'Thổ', 'Khai khoáng': 'Thổ', 'Tư vấn & Hỗ trợ Kinh doanh': 'Thổ',
    'Sản xuất & Phân phối Điện': 'Hỏa', 'Sản xuất Dầu khí': 'Hỏa', 'Thiết bị, Dịch vụ và Phân phối Dầu khí': 'Hỏa', 'Hóa chất': 'Hỏa',
    'Điện tử & Thiết bị điện': 'Hỏa', 'Phần mềm & Dịch vụ Máy tính': 'Hỏa', 'Truyền thông': 'Hỏa', 'Viễn thông cố định': 'Hỏa',
    'Viễn thông di động': 'Hỏa', 'Du lịch & Giải trí': 'Hỏa',
    'Vận tải': 'Thủy', 'Nước & Khí đốt': 'Thủy', 'Bia và đồ uống': 'Thủy', 'Bán lẻ': 'Thủy',
    'Phân phối thực phẩm & dược phẩm': 'Thủy', 'Hàng hóa giải trí': 'Thủy',
    'Lâm nghiệp và Giấy': 'Mộc', 'Sản xuất thực phẩm': 'Mộc', 'Dược phẩm': 'Mộc', 'Thiết bị và Dịch vụ Y tế': 'Mộc',
    'Hàng cá nhân': 'Mộc', 'Hàng gia dụng': 'Mộc', 'Thuốc lá': 'Mộc',
  };
  // Giờ hoàng đạo theo chi ngày (cặp Tý/Ngọ, Sửu/Mùi… dùng chung).
  const HOANG_DAO = [
    [0, 1, 3, 6, 8, 9], [2, 3, 5, 8, 10, 11], [0, 1, 4, 5, 7, 10],
    [0, 2, 3, 6, 7, 9], [2, 4, 5, 8, 9, 11], [1, 4, 6, 7, 10, 11],
  ];

  // ---------- Âm lịch (Hồ Ngọc Đức) ----------
  const INT = Math.floor;
  function jdFromDate(dd, mm, yy) {
    const a = INT((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
    if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    return jd;
  }
  function newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = Math.PI / 180;
    let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return jd1 + C1 - deltat;
  }
  function sunLongitude(jdn) {
    const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = Math.PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L = L - Math.PI * 2 * INT(L / (Math.PI * 2));
    return L;
  }
  const sunSector = (day) => INT(sunLongitude(day - 0.5 - TZ / 24) / Math.PI * 6);
  const newMoonDay = (k) => INT(newMoon(k) + 0.5 + TZ / 24);
  function lunarMonth11(yy) {
    const k = INT((jdFromDate(31, 12, yy) - 2415021) / 29.530588853);
    const nm = newMoonDay(k);
    return sunSector(nm) >= 9 ? newMoonDay(k - 1) : nm;
  }
  function leapMonthOffset(a11) {
    const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let i = 1, last;
    let arc = sunSector(newMoonDay(k + i));
    do { last = arc; i++; arc = sunSector(newMoonDay(k + i)); } while (arc !== last && i < 14);
    return i - 1;
  }
  // Ngày dương (d, m, y) → { day, month, year, leap, jd } âm lịch Việt Nam.
  function lunar(dd, mm, yy) {
    const dayNumber = jdFromDate(dd, mm, yy);
    const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = newMoonDay(k + 1);
    if (monthStart > dayNumber) monthStart = newMoonDay(k);
    let a11 = lunarMonth11(yy), b11 = a11, year;
    if (a11 >= monthStart) { year = yy; a11 = lunarMonth11(yy - 1); } else { year = yy + 1; b11 = lunarMonth11(yy + 1); }
    const day = dayNumber - monthStart + 1;
    const diff = INT((monthStart - a11) / 29);
    let leap = false, month = diff + 11;
    if (b11 - a11 > 365) {
      const lm = leapMonthOffset(a11);
      if (diff >= lm) { month = diff + 10; if (diff === lm) leap = true; }
    }
    if (month > 12) month -= 12;
    if (month >= 11 && diff < 4) year -= 1;
    return { day: day, month: month, year: year, leap: leap, jd: dayNumber };
  }

  // ---------- Can chi, ngũ hành ----------
  const mod = (n, m) => ((n % m) + m) % m;
  const canChiName = (c, z) => CAN[c] + ' ' + CHI[z];
  function yearCanChi(lunarYear) { return { can: mod(lunarYear + 6, 10), chi: mod(lunarYear + 8, 12) }; }
  function dayCanChi(jd) { return { can: mod(jd + 9, 10), chi: mod(jd + 1, 12) }; }
  // Nạp âm của một cặp can chi (vị trí trong lục thập hoa giáp = (6·can − 5·chi) mod 60).
  function napAm(can, chi) {
    const name = NAP_AM[INT(mod(6 * can - 5 * chi, 60) / 2)];
    return { name: name, element: ELEMENTS.find((e) => name.endsWith(e)) };
  }
  // Canh giờ của một giờ dương lịch (0–23): Tý = 23–1 giờ.
  function hourChi(h) { return mod(INT((h + 1) / 2), 12); }

  // Quan hệ ngũ hành từ a nhìn sang b.
  function relation(a, b) {
    if (a === b) return 'hoa';
    if (SINH[b] === a) return 'duoc-sinh';  // b sinh a
    if (SINH[a] === b) return 'sinh';       // a sinh b
    if (KHAC[a] === b) return 'khac';       // a khắc b
    return 'bi-khac';                       // b khắc a
  }

  // Tam hợp / lục hợp / lục xung giữa 2 chi.
  function chiRelation(a, b) {
    if (a === b) return 'dong';
    if (mod(a - b, 12) === 6) return 'xung';
    if (mod(a - b, 4) === 0) return 'tam-hop';
    if (mod(a + b, 12) === 1) return 'luc-hop';
    return '';
  }

  // ---------- Lá số ----------
  // birth: { y, m, d (dương lịch), hour: 0–11 (chi giờ sinh), male: bool }. Trả về null nếu ngày không hợp lệ.
  function chart(birth) {
    if (!birth || !validDate(birth.y, birth.m, birth.d) || !(birth.hour >= 0 && birth.hour < 12)) return null;
    const L = lunar(birth.d, birth.m, birth.y);
    const yc = yearCanChi(L.year);
    const h = birth.hour | 0;
    const m = L.month;
    const menh = mod(2 + (m - 1) - h, 12);
    const than = mod(2 + (m - 1) + h, 12);
    const canDan = mod((yc.can % 5) * 2 + 2, 10);
    const canOf = (z) => mod(canDan + mod(z - 2, 12), 10);
    const cucNap = napAm(canOf(menh), menh);
    const cuc = CUC[cucNap.element];
    const tuVi = tuViPos(cuc, L.day);
    const phu = mod(4 - tuVi, 12);
    const stars = {};
    [['Tử Vi', 0], ['Thiên Cơ', -1], ['Thái Dương', -3], ['Vũ Khúc', -4], ['Thiên Đồng', -5], ['Liêm Trinh', -8]]
      .forEach((s) => { stars[s[0]] = mod(tuVi + s[1], 12); });
    [['Thiên Phủ', 0], ['Thái Âm', 1], ['Tham Lang', 2], ['Cự Môn', 3], ['Thiên Tướng', 4], ['Thiên Lương', 5], ['Thất Sát', 6], ['Phá Quân', 10]]
      .forEach((s) => { stars[s[0]] = mod(phu + s[1], 12); });
    const minor = {
      'Văn Xương': mod(10 - h, 12), 'Văn Khúc': mod(4 + h, 12),
      'Tả Phù': mod(4 + (m - 1), 12), 'Hữu Bật': mod(10 - (m - 1), 12),
      'Lộc Tồn': LOC_TON[yc.can],
    };
    minor['Kình Dương'] = mod(minor['Lộc Tồn'] + 1, 12);
    minor['Đà La'] = mod(minor['Lộc Tồn'] - 1, 12);
    const hoa = {};
    TU_HOA[yc.can].forEach((s, i) => { hoa[s] = HOA[i]; });
    const all = Object.assign({}, stars, minor);
    const yinYang = (yc.can % 2 === 0 ? 'Dương' : 'Âm') + ' ' + (birth.male === false ? 'Nữ' : 'Nam');
    const palaces = CHI.map(function (c, z) {
      const name = CUNG[mod(z - menh, 12)];
      const main = MAIN_STARS.filter((s) => stars[s] === z).map((s) => ({ name: s, hoa: hoa[s] || '' }));
      const sub = Object.keys(minor).filter((s) => minor[s] === z).map((s) => ({ name: s, hoa: hoa[s] || '' }));
      return { chi: z, chiName: c, can: CAN[canOf(z)], name: name, main: main, minor: sub, than: z === than };
    });
    const menhStars = palaces[menh].main.length ? palaces[menh].main : palaces[mod(menh + 6, 12)].main;
    return {
      birth: { y: birth.y, m: birth.m, d: birth.d, hour: h, male: birth.male !== false },
      lunar: L,
      year: { can: yc.can, chi: yc.chi, name: canChiName(yc.can, yc.chi) },
      hourName: CHI[h],
      yinYang: yinYang,
      napAm: napAm(yc.can, yc.chi),
      menh: menh,
      than: than,
      cuc: { n: cuc, element: cucNap.element, name: cucNap.element + ' ' + ['', '', 'nhị', 'tam', 'tứ', 'ngũ', 'lục'][cuc] + ' cục' },
      palaces: palaces,
      stars: all,
      hoa: hoa,
      menhStars: menhStars.map((s) => s.name),
      menhEmpty: !palaces[menh].main.length,
      palaceOf: (cungName) => mod(menh + CUNG.indexOf(cungName), 12),
    };
  }

  function tuViPos(cuc, day) {
    let k = 0;
    while ((day + k) % cuc) k++;
    const q = (day + k) / cuc;
    const base = mod(2 + q - 1, 12);
    return k % 2 ? mod(base - k, 12) : mod(base + k, 12);
  }

  function validDate(y, m, d) {
    if (!(y >= 1900 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return false;
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }

  // Băm FNV-1a 32 bit (giống VST.temple.hash).
  function hash(str) {
    let h = 0x811c9dc5;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }

  function elementOf(industry, sym) {
    return INDUSTRY_ELEMENT[industry] || ELEMENTS[hash(sym || '') % 5];
  }

  // Ngày (giờ VN) của mốc ms → { y, m, d, jd, lunar, can, chi }.
  function vnDay(ms) {
    const t = new Date(ms + TZ * 3600000);
    const y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
    const jd = jdFromDate(d, m, y);
    const cc = dayCanChi(jd);
    return { y: y, m: m, d: d, jd: jd, lunar: lunar(d, m, y), can: cc.can, chi: cc.chi, name: canChiName(cc.can, cc.chi), hour: t.getUTCHours() };
  }

  // Giờ hoàng đạo của ngày (chi ngày) và các giờ trùng phiên giao dịch (Thìn 7–9 giờ có ATO 9:00 → tính từ Tỵ đến Mùi).
  function goodHours(dayChi) {
    const list = HOANG_DAO[dayChi % 6].map((z) => HOURS[z]);
    return { all: list, trading: list.filter((x) => x.id >= 5 && x.id <= 7) };
  }

  const REL_USER = {
    'duoc-sinh': { pts: 22, text: (s, e, u) => s + ' hành ' + e + ' sinh cho mệnh ' + u + ' của bạn: mã "nuôi" người, dễ hợp tác.' },
    hoa: { pts: 12, text: (s, e, u) => s + ' cùng hành ' + e + ' với mệnh của bạn: hiểu nhau, đi cùng nhịp.' },
    khac: { pts: 6, text: (s, e, u) => 'Mệnh ' + u + ' khắc ' + e + ' của ' + s + ': bạn cầm trịch được mã, nhưng đừng ép giá.' },
    sinh: { pts: 2, text: (s, e, u) => 'Mệnh ' + u + ' sinh cho ' + e + ' của ' + s + ': dễ "nuôi mã" mất công, nhớ chốt lời.' },
    'bi-khac': { pts: -18, text: (s, e, u) => e + ' của ' + s + ' khắc mệnh ' + u + ' của bạn: kỷ luật dừng lỗ là bùa hộ mệnh.' },
  };
  const REL_DAY = {
    'duoc-sinh': { pts: 14, text: 'Can ngày sinh cho hành của mã: hôm nay mã có khí.' },
    hoa: { pts: 7, text: 'Can ngày cùng hành với mã: ngày bình ổn, thuận chiều.' },
    khac: { pts: 3, text: 'Hành của mã khắc can ngày: mã gồng được, cần lực cầu.' },
    sinh: { pts: -3, text: 'Hành của mã sinh cho can ngày: mã hao lực, dễ rung lắc.' },
    'bi-khac': { pts: -12, text: 'Can ngày khắc hành của mã: ngày dễ gặp gió ngược.' },
  };
  const REL_CHI = {
    'tam-hop': { pts: 10, text: 'Chi ngày tam hợp với tuổi bạn: quý nhân phù trợ.' },
    'luc-hop': { pts: 8, text: 'Chi ngày lục hợp với tuổi bạn: dễ gặp tin tốt.' },
    dong: { pts: 3, text: 'Ngày trùng chi tuổi bạn: vững vàng nhưng đừng cố chấp.' },
    xung: { pts: -12, text: 'Chi ngày lục xung với tuổi bạn: hạn chế mua đuổi.' },
  };
  const RANKS = [
    { min: 80, id: 'great', title: 'Đại cát', text: 'Rồng gặp mây, thuận buồm xuôi gió.' },
    { min: 62, id: 'good', title: 'Cát', text: 'Trời quang mây tạnh, có lộc nhỏ.' },
    { min: 42, id: 'mid', title: 'Bình', text: 'Nước lặng, giữ tâm như mặt hồ.' },
    { min: 25, id: 'weak', title: 'Tiểu hung', text: 'Mây che nửa trăng, đi chậm mà chắc.' },
    { min: -1, id: 'bad', title: 'Hung', text: 'Gió ngược, giữ tiền là giữ đạo.' },
  ];

  // Quẻ tử vi của một người cho một mã trong một ngày. c = chart(birth); opts: { sym, industry, nowMs }.
  function reading(c, opts) {
    if (!c) return null;
    const sym = opts.sym;
    const now = vnDay(opts.nowMs == null ? Date.now() : opts.nowMs);
    const symEl = elementOf(opts.industry, sym);
    const userEl = c.napAm.element;
    const dayEl = CAN_ELEMENT[now.can];
    const parts = [];
    const add = (pts, text, tone) => parts.push({ pts: pts, text: text, tone: tone || (pts > 0 ? 'up' : pts < 0 ? 'down' : 'ref') });

    const ru = REL_USER[relation(userEl, symEl)];
    add(ru.pts, ru.text(sym, symEl, userEl));
    const rd = REL_DAY[relation(symEl, dayEl)];
    add(rd.pts, rd.text);
    const rc = REL_CHI[chiRelation(now.chi, c.year.chi)];
    if (rc) add(rc.pts, rc.text);

    const tai = c.palaceOf('Tài Bạch');
    const inTaiOrMenh = (z) => z === tai || z === c.menh;
    if (inTaiOrMenh(c.stars['Lộc Tồn'])) add(8, 'Lộc Tồn đóng ở cung ' + (c.stars['Lộc Tồn'] === tai ? 'Tài Bạch' : 'Mệnh') + ': tay giữ tiền chắc.');
    const hoaOf = (name) => Object.keys(c.hoa).find((s) => c.hoa[s] === name);
    const locStar = hoaOf('Lộc'), kyStar = hoaOf('Kỵ');
    if (locStar && inTaiOrMenh(c.stars[locStar])) add(8, locStar + ' hóa Lộc ở cung ' + (c.stars[locStar] === tai ? 'Tài Bạch' : 'Mệnh') + ': có duyên với lợi nhuận.');
    if (kyStar && c.stars[kyStar] === tai) add(-8, kyStar + ' hóa Kỵ ở cung Tài Bạch: tránh vay ký quỹ.');

    const seed = hash(c.birth.y + '-' + c.birth.m + '-' + c.birth.d + '|' + c.birth.hour + '|' + sym + '|' + now.jd);
    const luck = (seed % 13) - 6; // −6…+6
    const score = Math.max(3, Math.min(97, Math.round(50 + parts.reduce((t, p) => t + p.pts, 0) + luck)));
    const rank = RANKS.find((r) => score >= r.min);
    const hours = goodHours(now.chi);
    const taiStars = c.palaces[tai].main.map((s) => s.name);
    return {
      sym: sym,
      score: score,
      rank: rank,
      symElement: symEl,
      userElement: userEl,
      dayElement: dayEl,
      day: now,
      parts: parts,
      luck: luck,
      trait: c.menhStars.map((s) => STAR_TRAIT[s]).filter(Boolean),
      menhStars: c.menhStars,
      taiStars: taiStars,
      hours: hours,
      advice: advice(rank.id, sym, hours),
      // Hào quẻ (6 vạch, dưới lên) suy từ điểm và hạt giống: chỉ để vẽ cho đẹp.
      lines: [0, 1, 2, 3, 4, 5].map((i) => ((seed >>> (i * 3)) + (score > 50 ? i : 0)) % 2 === 0),
    };
  }

  function advice(id, sym, hours) {
    const h = hours.trading.length ? 'giờ ' + hours.trading.map((x) => x.name + ' (' + x.from + '–' + x.to + 'h)').join(', ') : 'buổi chiều';
    return {
      great: 'Nếu đã có kế hoạch với ' + sym + ', ' + h + ' là giờ hoàng đạo hợp để hành động. Đặt sẵn điểm chốt lời.',
      good: sym + ' có quý khí, hợp giải ngân từng phần vào ' + h + '. Đừng tất tay.',
      mid: 'Quan sát ' + sym + ' thêm, chờ tín hiệu rõ. Gõ mõ nhiều hơn bấm lệnh.',
      weak: 'Giảm tỷ trọng ' + sym + ' nếu gãy hỗ trợ. Kiên nhẫn chờ ngày khác.',
      bad: 'Hôm nay kiêng mua đuổi ' + sym + '. Đọc lại báo cáo tài chính cho tâm an.',
    }[id];
  }

  VST.tuvi = {
    CAN: CAN, CHI: CHI, HOURS: HOURS, ELEMENTS: ELEMENTS, CUNG: CUNG, MAIN_STARS: MAIN_STARS, NAP_AM: NAP_AM,
    STAR_TRAIT: STAR_TRAIT, INDUSTRY_ELEMENT: INDUSTRY_ELEMENT, RANKS: RANKS,
    jdFromDate: jdFromDate, lunar: lunar, yearCanChi: yearCanChi, dayCanChi: dayCanChi, napAm: napAm, hourChi: hourChi,
    canChiName: canChiName, relation: relation, chiRelation: chiRelation, chart: chart, tuViPos: tuViPos,
    validDate: validDate, elementOf: elementOf, vnDay: vnDay, goodHours: goodHours, reading: reading,
  };
})(typeof window !== 'undefined' ? window : globalThis);
