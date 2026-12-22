// Tử vi chuyên sâu cho trang Khấn mã (temple.html): hàm thuần (không DOM, không mạng), chạy được cả trong Node. Nạp sau js/tuvi.js.
// Chỉ là nội dung tham khảo giải trí, không phải khuyến nghị đầu tư.
//
// 1. Lịch vạn niên (`day`, `month`): can chi năm / tháng / ngày / giờ (tháng theo âm lịch như lịch Hồ Ngọc Đức, tháng nhuận
//    dùng can chi tháng trước), 24 tiết khí (kinh độ mặt trời cuối ngày, giờ VN), thập nhị trực (theo tháng tiết khí: ngày có chi
//    trùng chi tháng tiết là Kiến, ngày giao tiết lặp trực hôm trước), nhị thập bát tú (chu kỳ 28 ngày khớp thứ trong tuần:
//    Giác luôn là thứ Năm; mốc 1/1/2025 = Sâm), 12 thần hoàng đạo / hắc đạo theo tháng âm (Thanh Long khởi ở Tý với tháng Dần,
//    Thân…), giờ hoàng đạo, hướng Hỷ thần / Tài thần theo can ngày, ngày Tam nương, Nguyệt kỵ, tuổi xung.
// 2. Lá số mở rộng (`chartPro`): thêm phụ tinh theo Tử vi Việt Nam (Khôi Việt, Không Kiếp, Hỏa Linh theo âm dương nam nữ,
//    Thiên Mã, Hồng Loan, Thiên Hỷ, Đào Hoa, Thiên Hình, Thiên Diêu, Cô Thần, Quả Tú, Khốc Hư, Long Trì, Phượng Các, Tam Thai,
//    Bát Tọa), vòng Tràng Sinh theo Cục, vòng Bác Sĩ theo Lộc Tồn, vòng Thái Tuế, Tuần, Triệt, đại vận 10 năm (khởi từ số Cục,
//    dương nam / âm nữ đi thuận), tiểu hạn (Dần Ngọ Tuất khởi Thìn, Thân Tý Thìn khởi Tuất, Tỵ Dậu Sửu khởi Mùi, Hợi Mão Mùi
//    khởi Sửu; nam thuận nữ nghịch), lưu niên (lưu Thái Tuế, lưu Lộc Tồn, lưu tứ hóa theo can năm xem).
// 3. Luận giải (`interpret`): mỗi cung = ý nghĩa cung + bản chất chính tinh theo nhóm việc + cát tinh / sát tinh trong cung;
//    Mệnh – Cục sinh khắc, âm dương thuận nghịch lý, Thân cư cung nào. Văn mẫu tự viết, không chép sách.
// 4. Tuổi (`age`): nạp âm, ngũ hành, màu / số hợp kỵ, cung phi Bát trạch (năm âm lịch, nam 11 − năm mod 9, nữ năm mod 9 + 4)
//    và 8 hướng, tam hợp / lục hợp / tứ hành xung / lục hại, tuổi hợp làm ăn, năm xem: tuổi mụ, Thái Tuế, sao hạn Cửu Diệu,
//    Tam tai, Kim Lâu.
// 5. Chứng khoán vui (`industryFit`, `tradeDays`): ngành hợp mệnh theo ngũ hành, ngày giao dịch tốt cho mua / bán trong N ngày tới.
// Kiểm thử: node tests/tuvi-pro.test.js
(function (root) {
  const VST = root.VST = root.VST || {};
  const T = VST.tuvi;
  if (!T) return;
  const CAN = T.CAN, CHI = T.CHI;
  const TZ = 7;
  const INT = Math.floor;
  const mod = (n, m) => ((n % m) + m) % m;
  const DAY_MS = 86400000;

  // ---------- Bảng tra ----------
  const TIET_KHI = ['Xuân phân', 'Thanh minh', 'Cốc vũ', 'Lập hạ', 'Tiểu mãn', 'Mang chủng', 'Hạ chí', 'Tiểu thử', 'Đại thử',
    'Lập thu', 'Xử thử', 'Bạch lộ', 'Thu phân', 'Hàn lộ', 'Sương giáng', 'Lập đông', 'Tiểu tuyết', 'Đại tuyết', 'Đông chí',
    'Tiểu hàn', 'Đại hàn', 'Lập xuân', 'Vũ thủy', 'Kinh trập'];
  const TRUC = [
    { name: 'Kiến', tone: 'good', buy: 1, sell: 0, text: 'Khởi đầu, hợp mở việc mới.' },
    { name: 'Trừ', tone: 'mid', buy: -1, sell: 2, text: 'Trừ bỏ cái cũ: hợp cắt lỗ, dọn danh mục.' },
    { name: 'Mãn', tone: 'good', buy: 2, sell: 1, text: 'Đầy đủ, hợp cầu tài.' },
    { name: 'Bình', tone: 'mid', buy: 0, sell: 0, text: 'Bình thường, việc nhỏ được.' },
    { name: 'Định', tone: 'good', buy: 2, sell: 0, text: 'Yên định, hợp ký kết, giải ngân có kế hoạch.' },
    { name: 'Chấp', tone: 'mid', buy: 0, sell: -1, text: 'Nắm giữ: hợp giữ vị thế, tích lũy.' },
    { name: 'Phá', tone: 'bad', buy: -2, sell: 0, text: 'Phá vỡ, kỵ mở vị thế mới.' },
    { name: 'Nguy', tone: 'bad', buy: -2, sell: 0, text: 'Nguy hiểm, nên thận trọng.' },
    { name: 'Thành', tone: 'good', buy: 2, sell: 1, text: 'Thành tựu, mọi việc dễ xong.' },
    { name: 'Thu', tone: 'mid', buy: -1, sell: 2, text: 'Thu hoạch: hợp chốt lời.' },
    { name: 'Khai', tone: 'good', buy: 2, sell: 0, text: 'Khai mở, hợp khai trương, mua mới.' },
    { name: 'Bế', tone: 'bad', buy: -2, sell: -1, text: 'Bế tắc, nên đứng ngoài.' },
  ];
  // [tên, ngũ tinh, con vật, cát?]
  const TU = [
    ['Giác', 'Mộc', 'Giao', 1], ['Cang', 'Kim', 'Long', 0], ['Đê', 'Thổ', 'Lạc', 0], ['Phòng', 'Nhật', 'Thố', 1],
    ['Tâm', 'Nguyệt', 'Hồ', 0], ['Vĩ', 'Hỏa', 'Hổ', 1], ['Cơ', 'Thủy', 'Báo', 1], ['Đẩu', 'Mộc', 'Giải', 1],
    ['Ngưu', 'Kim', 'Ngưu', 0], ['Nữ', 'Thổ', 'Bức', 0], ['Hư', 'Nhật', 'Thử', 0], ['Nguy', 'Nguyệt', 'Yến', 0],
    ['Thất', 'Hỏa', 'Trư', 1], ['Bích', 'Thủy', 'Du', 1], ['Khuê', 'Mộc', 'Lang', 0], ['Lâu', 'Kim', 'Cẩu', 1],
    ['Vị', 'Thổ', 'Trĩ', 1], ['Mão', 'Nhật', 'Kê', 0], ['Tất', 'Nguyệt', 'Ô', 1], ['Chủy', 'Hỏa', 'Hầu', 0],
    ['Sâm', 'Thủy', 'Viên', 1], ['Tỉnh', 'Mộc', 'Hãn', 1], ['Quỷ', 'Kim', 'Dương', 0], ['Liễu', 'Thổ', 'Chương', 0],
    ['Tinh', 'Nhật', 'Mã', 0], ['Trương', 'Nguyệt', 'Lộc', 1], ['Dực', 'Hỏa', 'Xà', 0], ['Chẩn', 'Thủy', 'Dẫn', 1],
  ];
  const TU_ANCHOR = { jd: 2460677, idx: 20 }; // 1/1/2025 (thứ Tư) là sao Sâm
  // 12 thần trực nhật; hoàng đạo = Thanh Long, Minh Đường, Kim Quỹ, Kim Đường, Ngọc Đường, Tư Mệnh.
  const THAN = [
    ['Thanh Long', 1], ['Minh Đường', 1], ['Thiên Hình', 0], ['Chu Tước', 0], ['Kim Quỹ', 1], ['Kim Đường', 1],
    ['Bạch Hổ', 0], ['Ngọc Đường', 1], ['Thiên Lao', 0], ['Huyền Vũ', 0], ['Tư Mệnh', 1], ['Câu Trận', 0],
  ];
  const HY_THAN = ['Đông Bắc', 'Tây Bắc', 'Tây Nam', 'Chính Nam', 'Đông Nam']; // theo can % 5
  const TAI_THAN = ['Đông Nam', 'Đông Nam', 'Chính Đông', 'Chính Đông', 'Chính Bắc', 'Chính Nam', 'Tây Nam', 'Tây Nam', 'Chính Tây', 'Tây Bắc'];
  const TAM_NUONG = [3, 7, 13, 18, 22, 27];
  const NGUYET_KY = [5, 14, 23];
  // Ngày lễ, Tết theo âm lịch ('tháng-ngày') và dương lịch.
  const LUNAR_FEST = { '1-1': 'Tết Nguyên đán', '1-2': 'Mùng 2 Tết', '1-3': 'Mùng 3 Tết', '1-15': 'Rằm tháng Giêng', '3-3': 'Tết Hàn thực',
    '3-10': 'Giỗ Tổ Hùng Vương', '4-15': 'Lễ Phật đản', '5-5': 'Tết Đoan ngọ', '7-15': 'Lễ Vu Lan', '8-15': 'Tết Trung thu', '9-9': 'Tết Trùng cửu',
    '12-23': 'Ông Công ông Táo' };
  const SOLAR_FEST = { '1-1': 'Tết Dương lịch', '2-14': 'Lễ Tình nhân', '3-8': 'Quốc tế Phụ nữ', '4-30': 'Giải phóng miền Nam', '5-1': 'Quốc tế Lao động',
    '6-1': 'Quốc tế Thiếu nhi', '9-2': 'Quốc khánh', '10-20': 'Phụ nữ Việt Nam', '11-20': 'Nhà giáo Việt Nam', '11-24': 'Ngày Văn hóa Việt Nam', '12-24': 'Giáng sinh' };
  const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  // ---------- Lịch ----------
  function sunLon(jdn) { // kinh độ mặt trời (độ) lúc 0h giờ VN của ngày jdn
    const t = (jdn - 0.5 - TZ / 24 - 2451545.0) / 36525, t2 = t * t, dr = Math.PI / 180;
    const M = 357.52910 + 35999.05030 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
    const L0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
    let DL = (1.914600 - 0.004817 * t - 0.000014 * t2) * Math.sin(dr * M);
    DL += (0.019993 - 0.000101 * t) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    return mod(L0 + DL, 360);
  }
  const tietIndex = (jd) => INT(sunLon(jd + 1) / 15); // tiết khí có hiệu lực cuối ngày
  // Chi của tháng tiết khí (Lập xuân 315° → Dần).
  const tietMonthChi = (jd) => mod(INT(mod(sunLon(jd + 1) - 315, 360) / 30) + 2, 12);

  function monthCanChi(lunarYear, lunarMonth) {
    const yc = T.yearCanChi(lunarYear);
    const canDan = mod((yc.can % 5) * 2 + 2, 10);
    return { can: mod(canDan + lunarMonth - 1, 10), chi: mod(lunarMonth + 1, 12) };
  }
  // Can giờ: ngũ thử độn (Giáp/Kỷ → Giáp Tý).
  const hourCan = (dayCan, chi) => mod((dayCan % 5) * 2 + chi, 10);
  // Thần trực nhật của chi (ngày hoặc giờ) theo chi khởi (tháng hoặc ngày).
  const thanStart = (baseChi) => mod(((baseChi % 6) - 2) * 2, 12);
  function thanOf(baseChi, chi) { const t = THAN[mod(chi - thanStart(baseChi), 12)]; return { name: t[0], good: !!t[1] }; }
  function tuOf(jd) {
    const t = TU[mod(jd - TU_ANCHOR.jd + TU_ANCHOR.idx, 28)];
    return { name: t[0], star: t[1], animal: t[2], good: !!t[3], full: t[0] + ' ' + t[1] + ' ' + t[2] };
  }
  const jdToDate = function (jd) {
    let a = jd + 32044; const b = INT((4 * a + 3) / 146097); const c = a - INT(146097 * b / 4);
    const d = INT((4 * c + 3) / 1461); const e = c - INT(1461 * d / 4); const m = INT((5 * e + 2) / 153);
    return { d: e - INT((153 * m + 2) / 5) + 1, m: m + 3 - 12 * INT(m / 10), y: 100 * b + d - 4800 + INT(m / 10) };
  };

  // Một ngày dương lịch (d, m, y) → mọi thông tin lịch.
  function day(dd, mm, yy) {
    const jd = T.jdFromDate(dd, mm, yy);
    const L = T.lunar(dd, mm, yy);
    const yc = T.yearCanChi(L.year);
    const mc = monthCanChi(L.year, L.month);
    const dc = T.dayCanChi(jd);
    const ti = tietIndex(jd);
    const tiStart = tietIndex(jd - 1) !== ti;
    const truc = TRUC[mod(dc.chi - tietMonthChi(jd), 12)];
    const than = thanOf(mc.chi, dc.chi);
    const tu = tuOf(jd);
    const hours = CHI.map(function (c, i) {
      const h = thanOf(dc.chi, i);
      return { chi: i, name: c, canChi: CAN[hourCan(dc.can, i)] + ' ' + c, from: (i * 2 + 23) % 24, to: (i * 2 + 1) % 24, good: h.good, than: h.name,
        ltp: L.leap ? null : lyThuanPhong(L.month, L.day, i) };
    });
    const ky = [];
    if (TAM_NUONG.indexOf(L.day) >= 0) ky.push('Tam nương');
    if (NGUYET_KY.indexOf(L.day) >= 0) ky.push('Nguyệt kỵ');
    const xungChi = mod(dc.chi + 6, 12);
    const fest = [];
    if (!L.leap && LUNAR_FEST[L.month + '-' + L.day]) fest.push(LUNAR_FEST[L.month + '-' + L.day]);
    if (L.month === 12 && !L.leap) { const nx = jdToDate(jd + 1); if (T.lunar(nx.d, nx.m, nx.y).day === 1) fest.push('Giao thừa'); }
    if (SOLAR_FEST[mm + '-' + dd]) fest.push(SOLAR_FEST[mm + '-' + dd]);
    // Điểm ngày chung 0–100 (hoàng đạo, trực, sao, ngày kỵ).
    let score = 50 + (than.good ? 14 : -10) + (truc.tone === 'good' ? 10 : truc.tone === 'bad' ? -10 : 0) + (tu.good ? 8 : -6) - ky.length * 10;
    score = Math.max(5, Math.min(95, score));
    return {
      y: yy, m: mm, d: dd, jd: jd, weekday: mod(jd + 1, 7), weekdayName: WEEKDAYS[mod(jd + 1, 7)],
      lunar: L,
      year: { can: yc.can, chi: yc.chi, name: T.canChiName(yc.can, yc.chi) },
      month: { can: mc.can, chi: mc.chi, name: T.canChiName(mc.can, mc.chi) + (L.leap ? ' (nhuận)' : '') },
      dayCc: { can: dc.can, chi: dc.chi, name: T.canChiName(dc.can, dc.chi), napAm: T.napAm(dc.can, dc.chi) },
      firstHour: CAN[hourCan(dc.can, 0)] + ' Tý',
      tiet: { name: TIET_KHI[ti], start: tiStart, index: ti },
      truc: truc, than: than, tu: tu, hours: hours,
      goodHours: hours.filter((h) => h.good),
      hyThan: HY_THAN[dc.can % 5], taiThan: TAI_THAN[dc.can],
      ky: ky, xung: { chi: xungChi, name: CHI[xungChi] }, fest: fest,
      score: score,
    };
  }
  function dayFromMs(ms) { const t = new Date(ms + TZ * 3600000); return day(t.getUTCDate(), t.getUTCMonth() + 1, t.getUTCFullYear()); }
  function addDays(d, n) { const x = jdToDate(d.jd + n); return day(x.d, x.m, x.y); }
  // Lưới tháng dương lịch: tuần bắt đầu thứ Hai, ô null = ngoài tháng.
  function month(yy, mm) {
    const n = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const days = [];
    for (let d = 1; d <= n; d++) days.push(day(d, mm, yy));
    const lead = mod(days[0].weekday - 1, 7);
    const cells = new Array(lead).fill(null).concat(days);
    while (cells.length % 7) cells.push(null);
    return { y: yy, m: mm, days: days, cells: cells };
  }

  // ---------- Lá số mở rộng ----------
  const KHOI_VIET = [[1, 7], [0, 8], [11, 9], [11, 9], [1, 7], [0, 8], [1, 7], [6, 2], [3, 5], [3, 5]];
  const TRIET = [[8, 9], [6, 7], [4, 5], [2, 3], [0, 1]]; // theo can % 5
  const TRANG_SINH = ['Tràng Sinh', 'Mộc Dục', 'Quan Đới', 'Lâm Quan', 'Đế Vượng', 'Suy', 'Bệnh', 'Tử', 'Mộ', 'Tuyệt', 'Thai', 'Dưỡng'];
  const TS_START = { Thủy: 8, Thổ: 8, Mộc: 11, Kim: 5, Hỏa: 2 };
  const BAC_SI = ['Bác Sĩ', 'Lực Sĩ', 'Thanh Long', 'Tiểu Hao', 'Tướng Quân', 'Tấu Thư', 'Phi Liêm', 'Hỷ Thần', 'Bệnh Phù', 'Đại Hao', 'Phục Binh', 'Quan Phủ'];
  const THAI_TUE = ['Thái Tuế', 'Thiếu Dương', 'Tang Môn', 'Thiếu Âm', 'Quan Phù', 'Tử Phù', 'Tuế Phá', 'Long Đức', 'Bạch Hổ', 'Phúc Đức', 'Điếu Khách', 'Trực Phù'];
  const LOC_TON = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0];
  const TU_HOA = [
    ['Liêm Trinh', 'Phá Quân', 'Vũ Khúc', 'Thái Dương'], ['Thiên Cơ', 'Thiên Lương', 'Tử Vi', 'Thái Âm'],
    ['Thiên Đồng', 'Thiên Cơ', 'Văn Xương', 'Liêm Trinh'], ['Thái Âm', 'Thiên Đồng', 'Thiên Cơ', 'Cự Môn'],
    ['Tham Lang', 'Thái Âm', 'Hữu Bật', 'Thiên Cơ'], ['Vũ Khúc', 'Tham Lang', 'Thiên Lương', 'Văn Khúc'],
    ['Thái Dương', 'Vũ Khúc', 'Thái Âm', 'Thiên Đồng'], ['Cự Môn', 'Thái Dương', 'Văn Khúc', 'Văn Xương'],
    ['Thiên Lương', 'Tử Vi', 'Tả Phù', 'Vũ Khúc'], ['Phá Quân', 'Cự Môn', 'Thái Âm', 'Tham Lang'],
  ];
  const HOA = ['Lộc', 'Quyền', 'Khoa', 'Kỵ'];
  const GOOD_STARS = ['Tả Phù', 'Hữu Bật', 'Văn Xương', 'Văn Khúc', 'Thiên Khôi', 'Thiên Việt', 'Lộc Tồn', 'Thiên Mã',
    'Long Trì', 'Phượng Các', 'Tam Thai', 'Bát Tọa', 'Hồng Loan', 'Thiên Hỷ'];
  const BAD_STARS = ['Kình Dương', 'Đà La', 'Địa Không', 'Địa Kiếp', 'Hỏa Tinh', 'Linh Tinh', 'Thiên Hình', 'Cô Thần', 'Quả Tú', 'Thiên Khốc', 'Thiên Hư'];
  // Nhóm tam hợp của chi: 0 Thân Tý Thìn, 1 Tỵ Dậu Sửu, 2 Dần Ngọ Tuất, 3 Hợi Mão Mùi.
  const group = (z) => z % 4;
  const THIEN_MA = [2, 11, 8, 5];
  const DAO_HOA = [9, 6, 3, 0];
  const HOA_TINH = [2, 3, 1, 9];
  const LINH_TINH = [10, 10, 3, 10];
  const CO_QUA = [[2, 10], [5, 1], [8, 4], [11, 7]]; // theo (chi + 1) / 3: Hợi Tý Sửu, Dần Mão Thìn, Tỵ Ngọ Mùi, Thân Dậu Tuất
  const TIEU_HAN = [10, 7, 4, 1];
  // Mệnh chủ theo chi cung Mệnh, Thân chủ theo chi năm sinh.
  const MENH_CHU = ['Tham Lang', 'Cự Môn', 'Lộc Tồn', 'Văn Khúc', 'Liêm Trinh', 'Vũ Khúc', 'Phá Quân', 'Vũ Khúc', 'Liêm Trinh', 'Văn Khúc', 'Lộc Tồn', 'Cự Môn'];
  const THAN_CHU = ['Hỏa Tinh', 'Thiên Tướng', 'Thiên Lương', 'Thiên Đồng', 'Văn Xương', 'Thiên Cơ', 'Hỏa Tinh', 'Thiên Tướng', 'Thiên Lương', 'Thiên Đồng', 'Văn Xương', 'Thiên Cơ'];

  function chartPro(birth, opts) {
    const c = T.chart(birth);
    if (!c) return null;
    opts = opts || {};
    const yc = c.year, h = c.birth.hour, m = c.lunar.month, dd = c.lunar.day;
    const male = c.birth.male;
    const forward = (yc.can % 2 === 0) === male; // dương nam / âm nữ đi thuận
    const S = Object.assign({}, c.stars);
    const kv = KHOI_VIET[yc.can];
    S['Thiên Khôi'] = kv[0]; S['Thiên Việt'] = kv[1];
    S['Địa Kiếp'] = mod(11 + h, 12); S['Địa Không'] = mod(11 - h, 12);
    const g = group(yc.chi);
    S['Hỏa Tinh'] = mod(HOA_TINH[g] + (forward ? h : -h), 12);
    S['Linh Tinh'] = mod(LINH_TINH[g] + (forward ? -h : h), 12);
    S['Thiên Mã'] = THIEN_MA[g];
    S['Đào Hoa'] = DAO_HOA[g];
    S['Hồng Loan'] = mod(3 - yc.chi, 12); S['Thiên Hỷ'] = mod(S['Hồng Loan'] + 6, 12);
    S['Thiên Hình'] = mod(9 + m - 1, 12); S['Thiên Diêu'] = mod(1 + m - 1, 12);
    const cq = CO_QUA[INT(mod(yc.chi + 1, 12) / 3)];
    S['Cô Thần'] = cq[0]; S['Quả Tú'] = cq[1];
    S['Thiên Khốc'] = mod(6 - yc.chi, 12); S['Thiên Hư'] = mod(6 + yc.chi, 12);
    S['Long Trì'] = mod(4 + yc.chi, 12); S['Phượng Các'] = mod(10 - yc.chi, 12);
    S['Tam Thai'] = mod(S['Tả Phù'] + dd - 1, 12); S['Bát Tọa'] = mod(S['Hữu Bật'] - (dd - 1), 12);
    const triet = TRIET[yc.can % 5];
    const tuanStart = mod(yc.chi - yc.can, 12);
    const tuan = [mod(tuanStart + 10, 12), mod(tuanStart + 11, 12)];
    const dir = forward ? 1 : -1;
    const ts0 = TS_START[c.cuc.element];
    const loc = S['Lộc Tồn'];
    // Đại vận: cung Mệnh giữ tuổi Cục…Cục+9, đi thuận (dương nam, âm nữ) hoặc nghịch.
    const daiVan = {};
    for (let i = 0; i < 12; i++) daiVan[mod(c.menh + dir * i, 12)] = c.cuc.n + 10 * i;
    // Năm xem (âm lịch).
    const nowDay = opts.nowMs != null ? dayFromMs(opts.nowMs) : dayFromMs(Date.now());
    const viewYear = opts.year || nowDay.lunar.year;
    const vy = T.yearCanChi(viewYear);
    const tuoi = viewYear - c.lunar.year + 1;
    const tieuHan = mod(TIEU_HAN[g] + (male ? 1 : -1) * (tuoi - 1), 12);
    let daiNow = -1;
    Object.keys(daiVan).forEach(function (z) { if (tuoi >= daiVan[z] && tuoi < daiVan[z] + 10) daiNow = +z; });
    const luuHoa = {};
    TU_HOA[vy.can].forEach(function (s, i) { luuHoa[s] = HOA[i]; });
    const luuLoc = LOC_TON[vy.can];
    const ring = (list, start, d, z) => list[mod((z - start) * d, 12)];
    const palaces = c.palaces.map(function (p) {
      const z = p.chi;
      const subs = Object.keys(S).filter((s) => T.MAIN_STARS.indexOf(s) < 0 && S[s] === z);
      return Object.assign({}, p, {
        minor: subs.map((s) => ({ name: s, hoa: c.hoa[s] || '', tone: GOOD_STARS.indexOf(s) >= 0 ? 'good' : BAD_STARS.indexOf(s) >= 0 ? 'bad' : '' })),
        trangSinh: ring(TRANG_SINH, ts0, dir, z),
        bacSi: ring(BAC_SI, loc, dir, z),
        thaiTue: ring(THAI_TUE, yc.chi, 1, z),
        tuan: tuan.indexOf(z) >= 0, triet: triet.indexOf(z) >= 0,
        daiVan: daiVan[z], daiNow: z === daiNow, tieuHan: z === tieuHan, luuThaiTue: z === vy.chi,
        luuLoc: z === luuLoc,
        luuHoa: Object.keys(luuHoa).filter((s) => S[s] === z).map((s) => ({ name: s, hoa: luuHoa[s] })),
      });
    });
    const cucRel = T.relation(c.napAm.element, c.cuc.element);
    const thuanLy = (yc.can % 2) === (c.menh % 2);
    return Object.assign({}, c, {
      stars: S, palaces: palaces, forward: forward, tuan: tuan, triet: triet,
      view: { year: viewYear, name: T.canChiName(vy.can, vy.chi), can: vy.can, chi: vy.chi, tuoi: tuoi, daiVan: daiNow, tieuHan: tieuHan, luuHoa: luuHoa, luuLoc: luuLoc },
      cucRel: cucRel, thuanLy: thuanLy, thanCung: T.CUNG[mod(c.than - c.menh, 12)],
      menhChu: MENH_CHU[c.menh], thanChu: THAN_CHU[yc.chi],
    });
  }

  // ---------- Luận giải ----------
  const THEME = { 'Mệnh': 'ban', 'Phúc Đức': 'ban', 'Tài Bạch': 'tien', 'Điền Trạch': 'tien', 'Quan Lộc': 'nghiep', 'Nô Bộc': 'nghiep',
    'Thiên Di': 'nghiep', 'Phụ Mẫu': 'nha', 'Phu Thê': 'nha', 'Tử Tức': 'nha', 'Huynh Đệ': 'nha', 'Tật Ách': 'khoe' };
  const CUNG_Y = {
    'Mệnh': 'Bản thân, tính cách, hướng đi chung của đời người.',
    'Phụ Mẫu': 'Cha mẹ, người trên, giấy tờ, học hành.',
    'Phúc Đức': 'Phúc phần, đời sống tinh thần, dòng họ, sự an vui.',
    'Điền Trạch': 'Nhà cửa, đất đai, của để dành.',
    'Quan Lộc': 'Công việc, sự nghiệp, danh vị.',
    'Nô Bộc': 'Bạn bè, cộng sự, cấp dưới, khách hàng.',
    'Thiên Di': 'Ra ngoài, đi xa, quan hệ xã hội, cơ hội bên ngoài.',
    'Tật Ách': 'Sức khỏe, tai nạn nhỏ, điểm cần giữ gìn.',
    'Tài Bạch': 'Tiền bạc, cách kiếm và giữ tiền.',
    'Tử Tức': 'Con cái, học trò, sản phẩm mình tạo ra.',
    'Phu Thê': 'Vợ chồng, người bạn đời, hợp tác thân thiết.',
    'Huynh Đệ': 'Anh chị em, bạn đồng trang lứa.',
  };
  // Bản chất 14 chính tinh theo 5 nhóm cung: ban (bản thân), tien (tiền), nghiep (sự nghiệp), nha (gia đạo), khoe (sức khỏe).
  const STAR_Y = {
    'Tử Vi': { ban: 'đế tinh, có uy, thích làm chủ, tự trọng cao', tien: 'tiền đến từ vị trí và uy tín, giữ của tốt', nghiep: 'hợp vai lãnh đạo, quản lý', nha: 'người thân có địa vị, nhưng hay muốn mình quyết', khoe: 'chú ý tiêu hóa, huyết áp khi căng thẳng' },
    'Thiên Cơ': { ban: 'thông minh, nhanh nhạy, hay suy tính', tien: 'kiếm tiền bằng mưu trí, dịch vụ, thu nhập hay thay đổi', nghiep: 'hợp tham mưu, kế hoạch, kỹ thuật', nha: 'gia đạo hòa nhã nhưng hay đổi thay', khoe: 'chú ý gan, thần kinh, mất ngủ' },
    'Thái Dương': { ban: 'quang minh, rộng rãi, thích giúp người', tien: 'tiền đến từ danh tiếng, hay chi cho người khác', nghiep: 'hợp việc công khai, giao tiếp, giáo dục', nha: 'người nam trong nhà nổi bật', khoe: 'chú ý mắt, đầu, huyết áp' },
    'Vũ Khúc': { ban: 'cương quyết, thực tế, giỏi tính toán', tien: 'tài tinh, nhạy tiền, hợp tài chính, kinh doanh', nghiep: 'hợp ngân hàng, tài chính, kỹ thuật', nha: 'quan hệ thẳng thắn, đôi khi khô khan', khoe: 'chú ý phổi, hô hấp' },
    'Thiên Đồng': { ban: 'hiền hòa, lạc quan, thích an nhàn', tien: 'tiền đến muộn mà đều, ít phải tranh giành', nghiep: 'hợp việc ổn định, dịch vụ, chăm sóc', nha: 'gia đạo êm ấm', khoe: 'chú ý thận, đường tiểu' },
    'Liêm Trinh': { ban: 'cá tính mạnh, nguyên tắc, nhiều cảm xúc', tien: 'tiền đến từ chuyên môn, cần tránh đầu cơ nóng vội', nghiep: 'hợp pháp lý, kỷ luật, kỹ thuật', nha: 'tình cảm sâu nhưng dễ va chạm', khoe: 'chú ý tim mạch, máu' },
    'Thiên Phủ': { ban: 'điềm đạm, chắc chắn, biết giữ', tien: 'kho tiền, giỏi tích lũy và quản lý', nghiep: 'hợp quản lý tài sản, hành chính', nha: 'gia đạo vững, người thân hay đỡ đần', khoe: 'chú ý dạ dày, ăn uống' },
    'Thái Âm': { ban: 'dịu dàng, kín đáo, giàu tưởng tượng', tien: 'tích lũy chậm mà chắc, hợp bất động sản', nghiep: 'hợp việc tỉ mỉ, sáng tạo, làm sau hậu trường', nha: 'người nữ trong nhà nổi bật', khoe: 'chú ý thận, nội tiết' },
    'Tham Lang': { ban: 'đa tài, nhiều ham muốn, giao thiệp rộng', tien: 'kiếm nhanh tiêu nhanh, hợp kinh doanh năng động', nghiep: 'hợp ngoại giao, bán hàng, giải trí', nha: 'tình cảm nồng nhiệt nhưng nhiều biến động', khoe: 'chú ý gan, sinh lý' },
    'Cự Môn': { ban: 'ăn nói sắc bén, hay hoài nghi, giỏi phân tích', tien: 'kiếm tiền bằng lời nói, chuyên môn', nghiep: 'hợp luật, giảng dạy, truyền thông', nha: 'dễ khẩu thiệt, nên nói nhẹ', khoe: 'chú ý miệng, dạ dày' },
    'Thiên Tướng': { ban: 'chính trực, trọng nghĩa, có khiếu thẩm mỹ', tien: 'tiền đến nhờ người giúp, uy tín', nghiep: 'hợp phụ tá, hành chính, công vụ', nha: 'gia đạo có người che chở', khoe: 'chú ý da, đường tiết niệu' },
    'Thiên Lương': { ban: 'nhân hậu, chín chắn, thích làm thầy', tien: 'tiền vừa đủ, hay gặp may lúc khó', nghiep: 'hợp y tế, giáo dục, bảo hiểm, tư vấn', nha: 'được người trên thương', khoe: 'sức đề kháng tốt, chú ý dạ dày' },
    'Thất Sát': { ban: 'dũng mãnh, quyết liệt, thích thử thách', tien: 'tiền đến qua mạo hiểm, lúc lên lúc xuống', nghiep: 'hợp quân sự, khởi nghiệp, cạnh tranh', nha: 'cần nhường nhịn để tránh va chạm', khoe: 'chú ý tai nạn, phổi' },
    'Phá Quân': { ban: 'thích đổi mới, phá cách, không chịu gò bó', tien: 'tiền vào ra mạnh, cần kỷ luật chi tiêu', nghiep: 'hợp tiên phong, cải tổ, công việc mới', nha: 'quan hệ hay có thay đổi lớn', khoe: 'chú ý thận, máu huyết' },
  };
  const CUC_REL = {
    'duoc-sinh': 'Cục sinh Mệnh: được hoàn cảnh nâng đỡ, làm ít được nhiều.',
    hoa: 'Mệnh và Cục cùng hành: hòa hợp, đi đúng nhịp của mình.',
    khac: 'Mệnh khắc Cục: tự lực vượt hoàn cảnh, vất vả nhưng làm chủ được.',
    sinh: 'Mệnh sinh Cục: hay lo cho người, hao sức, cần biết giữ mình.',
    'bi-khac': 'Cục khắc Mệnh: hoàn cảnh hay thử thách, càng kiên trì càng vững.',
  };
  const THAN_CU = {
    'Mệnh': 'Thân cư Mệnh: sống theo ý mình, tự lập từ sớm.',
    'Phúc Đức': 'Thân cư Phúc Đức: trọng đời sống tinh thần, hưởng phúc ông bà.',
    'Quan Lộc': 'Thân cư Quan Lộc: đặt nặng sự nghiệp, càng về sau càng chú tâm công việc.',
    'Tài Bạch': 'Thân cư Tài Bạch: nhạy với tiền, tuổi trung niên lo tạo của.',
    'Thiên Di': 'Thân cư Thiên Di: hay đi lại, thành công nhờ môi trường bên ngoài.',
    'Phu Thê': 'Thân cư Phu Thê: gia đình, người bạn đời ảnh hưởng lớn đến đời mình.',
  };
  const HOA_Y = { 'Lộc': 'thêm tài lộc', 'Quyền': 'thêm quyền hành', 'Khoa': 'thêm danh tiếng, giấy tờ suôn sẻ', 'Kỵ': 'dễ vướng trở ngại, thị phi' };

  function interpret(cp) {
    if (!cp) return null;
    const out = cp.palaces.map(function (p) {
      const theme = THEME[p.name];
      let stars = p.main, borrowed = false;
      if (!stars.length) { stars = cp.palaces[mod(p.chi + 6, 12)].main; borrowed = true; }
      const lines = [];
      stars.forEach(function (s) {
        const y = STAR_Y[s.name];
        if (y) lines.push(s.name + (borrowed ? ' (chiếu từ cung đối)' : '') + ': ' + y[theme] + '.');
        if (s.hoa && !borrowed) lines.push(s.name + ' hóa ' + s.hoa + ': ' + HOA_Y[s.hoa] + '.');
      });
      const good = p.minor.filter((s) => s.tone === 'good');
      const bad = p.minor.filter((s) => s.tone === 'bad');
      p.minor.filter((s) => s.hoa).forEach((s) => lines.push(s.name + ' hóa ' + s.hoa + ': ' + HOA_Y[s.hoa] + '.'));
      if (good.length) lines.push('Cát tinh hội: ' + good.map((s) => s.name).join(', ') + '.');
      if (bad.length) lines.push('Sát tinh: ' + bad.map((s) => s.name).join(', ') + ', cần tiết chế.');
      if (p.tuan || p.triet) lines.push((p.triet ? 'Triệt' : 'Tuần') + ' án ngữ: việc của cung này hay đến muộn hoặc phải làm lại, bù lại giảm bớt sát tinh.');
      const hoaPts = stars.concat(p.minor).reduce((t, s) => t + (s.hoa === 'Kỵ' ? -2 : s.hoa ? 1.5 : 0), 0);
      const score = Math.round(good.length * 1.5 - bad.length * 1.5 + (borrowed ? -1 : 0.5 * stars.length) + hoaPts - (p.triet ? 1 : 0));
      return {
        chi: p.chi, name: p.name, meaning: CUNG_Y[p.name], lines: lines, borrowed: borrowed,
        score: score, tone: score >= 2 ? 'good' : score <= -2 ? 'bad' : 'mid',
      };
    });
    const summary = [CUC_REL[cp.cucRel], (cp.thuanLy ? 'Âm dương thuận lý: ' : 'Âm dương nghịch lý: ') + (cp.thuanLy ? 'việc thuận chiều, ít trắc trở.' : 'đời nhiều xoay chuyển, phải chủ động hơn người.')];
    if (THAN_CU[cp.thanCung]) summary.push(THAN_CU[cp.thanCung]);
    return { palaces: out, summary: summary };
  }

  // ---------- Tuổi ----------
  const COLORS = { Kim: ['trắng', 'bạc', 'xám'], Mộc: ['xanh lá'], Thủy: ['đen', 'xanh dương'], Hỏa: ['đỏ', 'hồng', 'tím'], Thổ: ['vàng', 'nâu'] };
  const NUMBERS = { Thủy: [1, 6], Hỏa: [2, 7], Mộc: [3, 8], Kim: [4, 9], Thổ: [5, 0] };
  const GUA = { 1: 'Khảm', 2: 'Khôn', 3: 'Chấn', 4: 'Tốn', 6: 'Càn', 7: 'Đoài', 8: 'Cấn', 9: 'Ly' };
  const GUA_EL = { 1: 'Thủy', 2: 'Thổ', 3: 'Mộc', 4: 'Mộc', 6: 'Kim', 7: 'Kim', 8: 'Thổ', 9: 'Hỏa' };
  // [Sinh khí, Thiên y, Diên niên, Phục vị, Họa hại, Lục sát, Ngũ quỷ, Tuyệt mệnh]
  const BAT_TRACH = {
    1: ['Đông Nam', 'Đông', 'Nam', 'Bắc', 'Tây', 'Tây Bắc', 'Đông Bắc', 'Tây Nam'],
    2: ['Đông Bắc', 'Tây', 'Tây Bắc', 'Tây Nam', 'Đông', 'Nam', 'Đông Nam', 'Bắc'],
    3: ['Nam', 'Bắc', 'Đông Nam', 'Đông', 'Tây Nam', 'Đông Bắc', 'Tây Bắc', 'Tây'],
    4: ['Bắc', 'Nam', 'Đông', 'Đông Nam', 'Tây Bắc', 'Tây', 'Tây Nam', 'Đông Bắc'],
    6: ['Tây', 'Đông Bắc', 'Tây Nam', 'Tây Bắc', 'Đông Nam', 'Bắc', 'Đông', 'Nam'],
    7: ['Tây Bắc', 'Tây Nam', 'Đông Bắc', 'Tây', 'Bắc', 'Đông Nam', 'Nam', 'Đông'],
    8: ['Tây Nam', 'Tây Bắc', 'Tây', 'Đông Bắc', 'Nam', 'Đông', 'Bắc', 'Đông Nam'],
    9: ['Đông', 'Đông Nam', 'Bắc', 'Nam', 'Đông Bắc', 'Tây Nam', 'Tây', 'Tây Bắc'],
  };
  const BT_NAMES = ['Sinh khí', 'Thiên y', 'Diên niên', 'Phục vị', 'Họa hại', 'Lục sát', 'Ngũ quỷ', 'Tuyệt mệnh'];
  const BT_Y = ['tài lộc, thăng tiến', 'sức khỏe, quý nhân', 'bền vững, hòa thuận', 'bình yên, tĩnh tâm',
    'thị phi nhỏ', 'kiện tụng, hao tài', 'mất mát, tranh cãi', 'tối kỵ'];
  const CUU_DIEU_M = ['Mộc Đức', 'La Hầu', 'Thổ Tú', 'Thủy Diệu', 'Thái Bạch', 'Thái Dương', 'Vân Hán', 'Kế Đô', 'Thái Âm'];
  const CUU_DIEU_F = ['Thủy Diệu', 'Kế Đô', 'Vân Hán', 'Mộc Đức', 'Thái Âm', 'Thổ Tú', 'La Hầu', 'Thái Dương', 'Thái Bạch'];
  const CUU_DIEU_Y = {
    'La Hầu': ['bad', 'Sao xấu: dễ thị phi, giấy tờ, kiện tụng; giữ lời ăn tiếng nói.'],
    'Kế Đô': ['bad', 'Sao xấu: dễ buồn phiền, hao tài; tránh quyết định vội.'],
    'Thái Bạch': ['bad', 'Sao xấu về tiền: dễ hao tài; hạn chế vay mượn, đánh lớn.'],
    'Thổ Tú': ['mid', 'Sao trung bình: tiểu nhân quấy nhiễu, nên cẩn trọng giấy tờ.'],
    'Vân Hán': ['mid', 'Sao trung bình: nóng nảy, dễ va chạm; nói ít làm nhiều.'],
    'Thủy Diệu': ['good', 'Sao tốt: tài lộc, đi xa có lợi; cẩn thận sông nước.'],
    'Thái Dương': ['good', 'Sao tốt: công danh hanh thông, nhất là nam giới.'],
    'Thái Âm': ['good', 'Sao tốt: tiền bạc, danh vọng, hợp nữ giới.'],
    'Mộc Đức': ['good', 'Sao tốt: gia đạo yên vui, sức khỏe ổn.'],
  };
  const TAM_TAI = { 0: [2, 3, 4], 2: [8, 9, 10], 1: [11, 0, 1], 3: [5, 6, 7] }; // theo nhóm tam hợp
  const CAN_HOP = (a, b) => mod(a - b, 10) === 5;
  // Can xung: Giáp–Canh, Ất–Tân, Bính–Nhâm, Đinh–Quý.
  const CAN_XUNG = (a, b) => Math.abs(a - b) === 6 && Math.min(a, b) < 4;
  const LUC_HAI = (a, b) => mod(a + b, 12) === 7;
  const LUC_PHA = { 0: 9, 9: 0, 1: 4, 4: 1, 2: 11, 11: 2, 3: 6, 6: 3, 5: 8, 8: 5, 7: 10, 10: 7 };
  function chiLink(a, b) {
    if (a === b) return { id: 'dong', text: 'cùng tuổi', pts: 0 };
    if (mod(a - b, 12) === 6) return { id: 'xung', text: 'lục xung', pts: -3 };
    if (mod(a - b, 4) === 0) return { id: 'tam-hop', text: 'tam hợp', pts: 3 };
    if (mod(a + b, 12) === 1) return { id: 'luc-hop', text: 'lục hợp', pts: 3 };
    if (mod(a - b, 3) === 0) return { id: 'tu-xung', text: 'tứ hành xung', pts: -1 };
    if (LUC_HAI(a, b)) return { id: 'hai', text: 'lục hại', pts: -2 };
    return { id: '', text: 'bình thường', pts: 0 };
  }
  function kuaOf(lunarYear, male) {
    let k = male ? 11 - mod(lunarYear, 9) : mod(lunarYear, 9) + 4;
    k = mod(k - 1, 9) + 1;
    if (k === 5) k = male ? 2 : 8;
    return k;
  }
  function pair(c1, z1, c2, z2) {
    const e1 = T.napAm(c1, z1).element, e2 = T.napAm(c2, z2).element;
    const cl = chiLink(z1, z2);
    const r = T.relation(e1, e2);
    let pts = cl.pts + ({ 'duoc-sinh': 2, sinh: 1, hoa: 1, khac: -1, 'bi-khac': -2 })[r];
    if (CAN_HOP(c1, c2)) pts += 2;
    if (CAN_XUNG(c1, c2)) pts -= 1;
    return { pts: pts, chi: cl, elRel: r };
  }

  function age(birth, opts) {
    const c = T.chart(birth);
    if (!c) return null;
    opts = opts || {};
    const by = c.lunar.year, yc = c.year;
    const male = c.birth.male;
    const el = c.napAm.element;
    const sinhMe = T.ELEMENTS.find((e) => T.relation(el, e) === 'duoc-sinh');
    const khacMe = T.ELEMENTS.find((e) => T.relation(el, e) === 'bi-khac');
    const kua = kuaOf(by, male);
    const dirs = BAT_TRACH[kua].map((d, i) => ({ dir: d, name: BT_NAMES[i], good: i < 4, text: BT_Y[i] }));
    const nowDay = dayFromMs(opts.nowMs != null ? opts.nowMs : Date.now());
    const vyear = opts.year || nowDay.lunar.year;
    const vy = T.yearCanChi(vyear);
    const tuoi = vyear - by + 1;
    const cd = (male ? CUU_DIEU_M : CUU_DIEU_F)[mod(tuoi, 9)];
    const g = group(yc.chi);
    const tt = TAM_TAI[g];
    const ttIdx = tt.indexOf(vy.chi);
    const tue = [];
    if (vy.chi === yc.chi) tue.push('Trực Thái Tuế (năm tuổi): nhiều biến động, nên chậm mà chắc.');
    if (mod(vy.chi - yc.chi, 12) === 6) tue.push('Xung Thái Tuế: dễ thay đổi chỗ ở, công việc; tránh mạo hiểm lớn.');
    if (LUC_HAI(vy.chi, yc.chi)) tue.push('Hại Thái Tuế: đề phòng tiểu nhân, giữ kín kế hoạch.');
    if (LUC_PHA[yc.chi] === vy.chi) tue.push('Phá Thái Tuế: việc dễ dở dang, nên làm từng phần.');
    const kimLau = [1, 3, 6, 8].indexOf(mod(tuoi, 9)) >= 0;
    // Tuổi hợp làm ăn: các năm sinh trong ±12 năm.
    const partners = [];
    for (let y = by - 12; y <= by + 12; y++) {
      if (y === by) continue;
      const p = T.yearCanChi(y);
      const r = pair(yc.can, yc.chi, p.can, p.chi);
      partners.push({ year: y, name: T.canChiName(p.can, p.chi), napAm: T.napAm(p.can, p.chi).name, pts: r.pts, chi: r.chi.text });
    }
    partners.sort((a, b) => b.pts - a.pts || Math.abs(a.year - by) - Math.abs(b.year - by));
    const chiGroup = (fn) => CHI.filter((_, z) => z !== yc.chi && fn(z));
    return {
      chart: c, lunarYear: by, name: yc.name, napAm: c.napAm, element: el, sinhMe: sinhMe, khacMe: khacMe,
      colors: { good: COLORS[el].concat(COLORS[sinhMe]), bad: COLORS[khacMe] },
      numbers: { good: NUMBERS[el].concat(NUMBERS[sinhMe]), bad: NUMBERS[khacMe] },
      kua: { n: kua, name: GUA[kua], element: GUA_EL[kua], group: [1, 3, 4, 9].indexOf(kua) >= 0 ? 'Đông tứ mệnh' : 'Tây tứ mệnh', dirs: dirs },
      tamHop: chiGroup((z) => mod(z - yc.chi, 4) === 0), lucHop: CHI[mod(1 - yc.chi, 12)],
      tuXung: chiGroup((z) => mod(z - yc.chi, 3) === 0 && mod(z - yc.chi, 12) !== 0), lucXung: CHI[mod(yc.chi + 6, 12)],
      lucHai: CHI[mod(7 - yc.chi, 12)],
      view: {
        year: vyear, name: T.canChiName(vy.can, vy.chi), tuoi: tuoi,
        cuuDieu: { name: cd, tone: CUU_DIEU_Y[cd][0], text: CUU_DIEU_Y[cd][1] },
        tamTai: ttIdx >= 0 ? ['năm đầu', 'năm giữa', 'năm cuối'][ttIdx] : '', tamTaiYears: tt.map((z) => CHI[z]),
        thaiTue: tue, kimLau: kimLau,
      },
      partners: { best: partners.slice(0, 6), worst: partners.slice(-4).reverse() },
    };
  }

  // ---------- Chứng khoán (vui) ----------
  function industryFit(element) {
    const all = T.INDUSTRY_ELEMENT;
    const by = { 'duoc-sinh': [], hoa: [], khac: [], sinh: [], 'bi-khac': [] };
    Object.keys(all).forEach(function (ind) { by[T.relation(element, all[ind])].push(ind); });
    return {
      best: by['duoc-sinh'], same: by.hoa, ok: by.khac, tiring: by.sinh, avoid: by['bi-khac'],
      text: {
        'duoc-sinh': 'Ngành sinh cho mệnh: hợp nắm giữ dài.', hoa: 'Cùng hành: dễ hiểu, dễ đi cùng nhịp.',
        khac: 'Mệnh khắc ngành: cầm trịch được, hợp lướt có kỷ luật.', sinh: 'Mệnh sinh ngành: dễ "nuôi" lâu mà ít lời.',
        'bi-khac': 'Ngành khắc mệnh: nên giữ tỷ trọng nhỏ, đặt dừng lỗ sẵn.',
      },
    };
  }
  // Điểm hợp tuổi của một mã (0–100) theo hành ngành, không ngẫu nhiên.
  function symbolFit(element, industry, sym) {
    const e = T.elementOf(industry, sym);
    const pts = { 'duoc-sinh': 88, hoa: 74, khac: 58, sinh: 46, 'bi-khac': 28 }[T.relation(element, e)];
    return { element: e, score: pts, rel: T.relation(element, e) };
  }
  // Ngày giao dịch tốt trong n ngày tới (bỏ thứ Bảy, Chủ nhật và ngày nghỉ nếu có isTradingDay).
  function tradeDays(birth, opts) {
    opts = opts || {};
    const c = birth ? T.chart(birth) : null;
    const n = opts.days || 30;
    const start = dayFromMs(opts.nowMs != null ? opts.nowMs : Date.now());
    const symEl = opts.industry != null || opts.sym ? T.elementOf(opts.industry, opts.sym) : null;
    const list = [];
    for (let i = 0; i < n; i++) {
      const d = addDays(start, i);
      if (d.weekday === 0 || d.weekday === 6) continue;
      if (opts.isTradingDay && !opts.isTradingDay(Date.UTC(d.y, d.m - 1, d.d, 3))) continue;
      let buy = (d.than.good ? 3 : -2) + d.truc.buy * 2 + (d.tu.good ? 2 : -1) - d.ky.length * 3;
      let sell = (d.than.good ? 1 : 0) + d.truc.sell * 2 + (d.tu.good ? 1 : 0) - d.ky.length;
      const notes = [];
      if (c) {
        const cl = chiLink(d.dayCc.chi, c.year.chi);
        if (cl.id === 'xung') { buy -= 4; sell -= 1; notes.push('xung tuổi'); }
        if (cl.id === 'tam-hop' || cl.id === 'luc-hop') { buy += 2; sell += 1; notes.push(cl.text + ' tuổi'); }
        const r = T.relation(c.napAm.element, T.napAm(d.dayCc.can, d.dayCc.chi).element);
        if (r === 'duoc-sinh') { buy += 2; notes.push('ngày sinh mệnh'); }
        if (r === 'bi-khac') { buy -= 2; notes.push('ngày khắc mệnh'); }
      }
      if (symEl) {
        const r = T.relation(symEl, ['Mộc', 'Mộc', 'Hỏa', 'Hỏa', 'Thổ', 'Thổ', 'Kim', 'Kim', 'Thủy', 'Thủy'][d.dayCc.can]);
        if (r === 'duoc-sinh') { buy += 2; notes.push('can ngày sinh hành mã'); }
        if (r === 'bi-khac') { buy -= 2; sell += 1; notes.push('can ngày khắc hành mã'); }
      }
      list.push({ day: d, buy: buy, sell: sell, notes: notes });
    }
    const byBuy = list.slice().sort((a, b) => b.buy - a.buy || a.day.jd - b.day.jd);
    const bySell = list.slice().sort((a, b) => b.sell - a.sell || a.day.jd - b.day.jd);
    return {
      all: list,
      buy: byBuy.slice(0, 4).sort((a, b) => a.day.jd - b.day.jd),
      sell: bySell.slice(0, 3).sort((a, b) => a.day.jd - b.day.jd),
      avoid: byBuy.slice(-3).sort((a, b) => a.day.jd - b.day.jd),
    };
  }


  // ---------- Đợt 2: tam phương tứ chính, cách cục, vận 12 tháng, xem tuổi hai người, chọn ngày theo việc ----------
  // Tam phương tứ chính của một cung: bản cung, hai cung tam hợp, cung xung chiếu.
  function tamPhuong(z) { return [z, mod(z + 4, 12), mod(z + 8, 12), mod(z + 6, 12)]; }

  // Cách cục thường gặp quanh cung Mệnh (bản rút gọn, văn mẫu tự viết).
  function patterns(cp) {
    if (!cp) return [];
    const S = cp.stars, M = cp.menh;
    const tp = tamPhuong(M);
    const inTp = (s) => tp.indexOf(S[s]) >= 0;
    const at = (s, z) => S[s] === z;
    const hoaStar = (h) => Object.keys(cp.hoa).find((s) => cp.hoa[s] === h);
    const out = [];
    const add = (name, tone, text) => out.push({ name: name, tone: tone, text: text });
    const nb = [mod(M - 1, 12), mod(M + 1, 12)];
    const giap = (a, b) => (at(a, nb[0]) && at(b, nb[1])) || (at(a, nb[1]) && at(b, nb[0]));
    if (S['Tử Vi'] === S['Thiên Phủ'] && tp.indexOf(S['Tử Vi']) >= 0) add('Tử Phủ đồng cung', 'good', 'Hai đế tinh cùng chiếu: vững vàng, có tài quản lý, hợp vai trụ cột.');
    if (['Tử Vi', 'Thiên Phủ', 'Vũ Khúc', 'Thiên Tướng'].every(inTp)) add('Tử Phủ Vũ Tướng', 'good', 'Mệnh có bộ sao quyền quý: hợp quản trị, tài chính, tổ chức lớn.');
    if (['Thất Sát', 'Phá Quân', 'Tham Lang'].some((s) => at(s, M))) add('Sát Phá Tham', 'mid', 'Mệnh thuộc bộ sao biến động: dám nghĩ dám làm, đời nhiều thay đổi lớn, hợp khởi nghiệp, cạnh tranh.');
    if (['Thiên Cơ', 'Thái Âm', 'Thiên Đồng', 'Thiên Lương'].filter(inTp).length >= 3) add('Cơ Nguyệt Đồng Lương', 'good', 'Mệnh hợp công việc ổn định, chuyên môn, tham mưu, làm công ăn lương bền bỉ.');
    if (S['Cự Môn'] === S['Thái Dương'] && inTp('Cự Môn')) add('Cự Nhật đồng cung', 'good', 'Có tài ăn nói, danh tiếng lan xa, hợp truyền thông, giảng dạy, pháp lý.');
    if (S['Thái Dương'] === S['Thái Âm'] && inTp('Thái Dương')) add('Nhật Nguyệt đồng cung', 'mid', 'Âm dương hội tụ: đa tài nhưng dễ phân tâm, nên chọn một hướng đi chính.');
    if (giap('Văn Xương', 'Văn Khúc') || (inTp('Văn Xương') && inTp('Văn Khúc'))) add('Xương Khúc hội', 'good', 'Văn tinh hội chiếu: học hành, chữ nghĩa, giấy tờ thuận lợi.');
    if (giap('Tả Phù', 'Hữu Bật') || (inTp('Tả Phù') && inTp('Hữu Bật'))) add('Tả Hữu hội', 'good', 'Có người giúp sức, dễ được cộng sự và cấp dưới ủng hộ.');
    if (inTp('Thiên Khôi') && inTp('Thiên Việt')) add('Khôi Việt hội', 'good', 'Quý nhân phù trợ, gặp khó có người nâng đỡ.');
    const loc = hoaStar('Lộc');
    if (S['Thiên Mã'] === S['Lộc Tồn'] && inTp('Lộc Tồn') || (loc && S['Thiên Mã'] === S[loc] && inTp(loc))) add('Lộc Mã giao trì', 'good', 'Tiền đến nhờ đi lại, giao thương, biến động; càng năng động càng có lộc.');
    if (loc && inTp(loc) && inTp('Lộc Tồn')) add('Song Lộc', 'good', 'Lộc Tồn và Hóa Lộc cùng chiếu: tài lộc dồi dào, giỏi tích lũy.');
    if (['Lộc', 'Quyền', 'Khoa'].every((h) => { const s = hoaStar(h); return s && inTp(s); })) add('Tam Hóa liên châu', 'good', 'Lộc, Quyền, Khoa cùng chiếu Mệnh: có tiền, có quyền, có danh.');
    if (at('Lộc Tồn', M)) add('Lộc Tồn thủ Mệnh', 'mid', 'Giữ tiền chắc, cẩn thận; Kình Dương, Đà La kẹp hai bên nên đôi khi cô độc, bảo thủ.');
    if (giap('Địa Không', 'Địa Kiếp') || at('Địa Không', M) || at('Địa Kiếp', M)) add('Không Kiếp chiếu Mệnh', 'bad', 'Dễ được mất thất thường; tránh đầu cơ dồn dập, luôn có phương án dự phòng.');
    if (giap('Kình Dương', 'Đà La') && !at('Lộc Tồn', M)) add('Kình Đà giáp Mệnh', 'bad', 'Hay gặp cản trở, cần nhẫn nại.');
    if (at('Hỏa Tinh', M) || at('Linh Tinh', M)) add('Hỏa Linh thủ Mệnh', 'mid', 'Nóng tính, quyết đoán nhanh; hợp việc cần tốc độ, nhớ kiềm chế cảm xúc khi giao dịch.');
    const ky = hoaStar('Kỵ');
    if (ky && at(ky, M)) add('Hóa Kỵ thủ Mệnh', 'bad', 'Hay lo nghĩ, dễ vướng thị phi; làm chậm và kiểm tra kỹ trước khi quyết.');
    if (cp.menhEmpty) add('Mệnh vô chính diệu', 'mid', 'Mệnh mượn sao cung đối: linh hoạt, dễ thích nghi, chịu ảnh hưởng môi trường nhiều.');
    if (cp.palaces[M].triet || cp.palaces[M].tuan) add((cp.palaces[M].triet ? 'Triệt' : 'Tuần') + ' đóng Mệnh', 'mid', 'Tuổi trẻ nhiều trở ngại, càng về sau càng hanh thông.');
    return out;
  }

  // Vận 12 tháng âm lịch của năm xem (Đẩu quân: từ cung lưu Thái Tuế đếm nghịch đến tháng sinh, rồi thuận đến giờ sinh = tháng Giêng).
  function months(cp) {
    if (!cp) return null;
    const it = interpret(cp);
    const v = cp.view;
    const dauQuan = mod(v.chi - (cp.lunar.month - 1) + cp.birth.hour, 12);
    const list = [];
    for (let k = 1; k <= 12; k++) {
      const z = mod(dauQuan + k - 1, 12);
      const p = cp.palaces[z];
      const ip = it.palaces[z];
      const mc = monthCanChi(v.year, k);
      let score = 50 + ip.score * 6 + (p.luuHoa.some((s) => s.hoa === 'Lộc') ? 8 : 0) - (p.luuHoa.some((s) => s.hoa === 'Kỵ') ? 8 : 0) + (p.luuLoc ? 6 : 0);
      score = Math.max(10, Math.min(95, Math.round(score)));
      list.push({ month: k, canChi: T.canChiName(mc.can, mc.chi), chi: z, cung: p.name, score: score, tone: score >= 62 ? 'good' : score <= 40 ? 'bad' : 'mid',
        theme: CUNG_Y[p.name] });
    }
    return { dauQuan: dauQuan, list: list };
  }

  // Xem tuổi hai người (vợ chồng hoặc làm ăn): ngũ hành nạp âm, chi, can, cung phi Bát trạch. Thang 0–10.
  const GUA_DIR = { 1: 'Bắc', 2: 'Tây Nam', 3: 'Đông', 4: 'Đông Nam', 6: 'Tây Bắc', 7: 'Tây', 8: 'Đông Bắc', 9: 'Nam' };
  function couple(b1, b2) {
    const c1 = T.chart(b1), c2 = T.chart(b2);
    if (!c1 || !c2) return null;
    const items = [];
    const add = (name, pts, text) => items.push({ name: name, pts: pts, text: text });
    const r = T.relation(c1.napAm.element, c2.napAm.element);
    const elPts = { 'duoc-sinh': 2, sinh: 2, hoa: 1.5, khac: 0, 'bi-khac': 0 }[r];
    add('Ngũ hành bản mệnh', elPts, c1.napAm.name + ' và ' + c2.napAm.name + ': ' + ({ 'duoc-sinh': c2.napAm.element + ' sinh ' + c1.napAm.element + ', tương sinh tốt',
      sinh: c1.napAm.element + ' sinh ' + c2.napAm.element + ', tương sinh tốt', hoa: 'cùng hành, hòa hợp', khac: c1.napAm.element + ' khắc ' + c2.napAm.element + ', tương khắc',
      'bi-khac': c2.napAm.element + ' khắc ' + c1.napAm.element + ', tương khắc' })[r] + '.');
    const cl = chiLink(c1.year.chi, c2.year.chi);
    const chiPts = { 'tam-hop': 2, 'luc-hop': 2, dong: 1, '': 1, 'tu-xung': 0.5, hai: 0, xung: 0 }[cl.id];
    add('Địa chi', chiPts, 'Tuổi ' + T.CHI[c1.year.chi] + ' và ' + T.CHI[c2.year.chi] + ': ' + cl.text + '.');
    const ch = CAN_HOP(c1.year.can, c2.year.can) ? 2 : CAN_XUNG(c1.year.can, c2.year.can) ? 0 : 1;
    add('Thiên can', ch, T.CAN[c1.year.can] + ' và ' + T.CAN[c2.year.can] + ': ' + (ch === 2 ? 'can hợp' : ch === 0 ? 'can xung' : 'bình thường') + '.');
    const k1 = kuaOf(c1.lunar.year, c1.birth.male), k2 = kuaOf(c2.lunar.year, c2.birth.male);
    const idx = BAT_TRACH[k1].indexOf(GUA_DIR[k2]);
    const btPts = [2, 2, 2, 1.5, 0.5, 0, 0, 0][idx];
    add('Cung phi', btPts, 'Cung ' + GUA[k1] + ' gặp cung ' + GUA[k2] + ': ' + BT_NAMES[idx] + ' (' + BT_Y[idx] + ').');
    const same = ([1, 3, 4, 9].indexOf(k1) >= 0) === ([1, 3, 4, 9].indexOf(k2) >= 0);
    add('Nhóm mệnh', same ? 2 : 0.5, same ? 'Cùng ' + ([1, 3, 4, 9].indexOf(k1) >= 0 ? 'Đông' : 'Tây') + ' tứ mệnh: hợp hướng nhà, hướng làm việc.' : 'Khác nhóm Đông tứ / Tây tứ mệnh: chọn hướng nhà dung hòa.');
    const score = Math.round(items.reduce((t, x) => t + x.pts, 0) * 10) / 10;
    const verdict = score >= 8 ? 'Rất hợp' : score >= 6 ? 'Khá hợp' : score >= 4 ? 'Trung bình' : 'Kém hợp, cần nhường nhịn';
    return { a: c1, b: c2, items: items, score: score, verdict: verdict, tone: score >= 6 ? 'good' : score >= 4 ? 'mid' : 'bad' };
  }

  // Chọn ngày theo việc trong một tháng dương lịch.
  const PURPOSES = [
    { id: 'trade', name: 'Mua cổ phiếu', truc: ['Khai', 'Thành', 'Mãn', 'Định'] },
    { id: 'open', name: 'Khai trương', truc: ['Khai', 'Mãn', 'Thành'] },
    { id: 'sign', name: 'Ký hợp đồng', truc: ['Định', 'Thành', 'Khai', 'Chấp'] },
    { id: 'house', name: 'Mua nhà, đất', truc: ['Thành', 'Định', 'Mãn', 'Thu'] },
    { id: 'build', name: 'Động thổ', truc: ['Định', 'Thành', 'Khai'] },
    { id: 'wed', name: 'Cưới hỏi', truc: ['Thành', 'Định', 'Khai'] },
    { id: 'travel', name: 'Xuất hành', truc: ['Kiến', 'Mãn', 'Thành', 'Khai'] },
  ];
  function pickDays(yy, mm, purposeId, birth) {
    const pu = PURPOSES.find((x) => x.id === purposeId) || PURPOSES[0];
    const c = birth ? T.chart(birth) : null;
    return month(yy, mm).days.map(function (d) {
      const why = [];
      let ok = d.than.good && pu.truc.indexOf(d.truc.name) >= 0 && !d.ky.length;
      if (d.than.good) why.push('hoàng đạo ' + d.than.name);
      if (pu.truc.indexOf(d.truc.name) >= 0) why.push('trực ' + d.truc.name);
      if (d.tu.good) why.push('sao ' + d.tu.name);
      if (c && d.xung.chi === c.year.chi) ok = false;
      if (pu.id === 'trade' && (d.weekday === 0 || d.weekday === 6)) ok = false;
      const pts = (d.than.good ? 3 : 0) + (pu.truc.indexOf(d.truc.name) >= 0 ? 3 : 0) + (d.tu.good ? 2 : 0) - d.ky.length * 3;
      return { day: d, ok: ok, pts: pts, why: why };
    });
  }


  // ---------- Đợt 3: Kinh Dịch, gieo quẻ Mai Hoa Dịch số ----------
  // Bát quái theo Tiên thiên số (1 Càn … 8 Khôn); vạch từ dưới lên, 1 = dương.
  const TRIGRAMS = {
    1: { name: 'Càn', nature: 'Thiên', element: 'Kim', lines: [1, 1, 1] }, 2: { name: 'Đoài', nature: 'Trạch', element: 'Kim', lines: [1, 1, 0] },
    3: { name: 'Ly', nature: 'Hỏa', element: 'Hỏa', lines: [1, 0, 1] }, 4: { name: 'Chấn', nature: 'Lôi', element: 'Mộc', lines: [1, 0, 0] },
    5: { name: 'Tốn', nature: 'Phong', element: 'Mộc', lines: [0, 1, 1] }, 6: { name: 'Khảm', nature: 'Thủy', element: 'Thủy', lines: [0, 1, 0] },
    7: { name: 'Cấn', nature: 'Sơn', element: 'Thổ', lines: [0, 0, 1] }, 8: { name: 'Khôn', nature: 'Địa', element: 'Thổ', lines: [0, 0, 0] },
  };
  // 64 quẻ theo thứ tự Văn Vương: [tên đầy đủ (quái trên + quái dưới + tên), lời tóm tắt tự viết].
  const HEX = [
    ['Thuần Càn', 'Trời mạnh mẽ, tự cường không ngừng; thời cơ lớn nhưng chớ kiêu.'],
    ['Thuần Khôn', 'Đất nhu thuận, bao dung; đi sau thì lợi, chớ tranh trước.'],
    ['Thủy Lôi Truân', 'Khó khăn buổi đầu; kiên nhẫn gây dựng, tìm người giúp.'],
    ['Sơn Thủy Mông', 'Còn non nớt, mờ mịt; nên học hỏi người hiểu biết.'],
    ['Thủy Thiên Nhu', 'Chờ đợi đúng lúc; giữ lòng tin thì sau sẽ thông.'],
    ['Thiên Thủy Tụng', 'Tranh chấp, kiện tụng; nên hòa giải, chớ theo đến cùng.'],
    ['Địa Thủy Sư', 'Đội quân, kỷ luật; cần người dẫn dắt chính đáng.'],
    ['Thủy Địa Tỷ', 'Gần gũi, liên kết; chọn bạn đồng hành đáng tin.'],
    ['Phong Thiên Tiểu Súc', 'Tích lũy nhỏ, mây dày chưa mưa; nhẫn nại góp dần.'],
    ['Thiên Trạch Lý', 'Bước đi như giẫm đuôi hổ; thận trọng, giữ lễ thì an.'],
    ['Địa Thiên Thái', 'Trời đất giao hòa, hanh thông; thời thịnh nên mở rộng.'],
    ['Thiên Địa Bĩ', 'Bế tắc, trên dưới không thông; nên thu mình, giữ sức.'],
    ['Thiên Hỏa Đồng Nhân', 'Đồng lòng với người; hợp tác rộng rãi thì thành.'],
    ['Hỏa Thiên Đại Hữu', 'Có lớn, sung túc; giữ khiêm cung để bền.'],
    ['Địa Sơn Khiêm', 'Khiêm tốn; càng hạ mình càng được trọng.'],
    ['Lôi Địa Dự', 'Vui vẻ, chuẩn bị sẵn sàng; chớ ham vui quên việc.'],
    ['Trạch Lôi Tùy', 'Theo thời, thuận người; theo đúng chỗ thì có lợi.'],
    ['Sơn Phong Cổ', 'Cái cũ hư hỏng cần sửa; chấn chỉnh lại từ gốc.'],
    ['Địa Trạch Lâm', 'Tiến tới, lớn dần; thời cơ đến nhưng lo về sau.'],
    ['Phong Địa Quán', 'Quan sát, xem xét; nhìn rõ rồi hãy làm.'],
    ['Hỏa Lôi Phệ Hạp', 'Cắn hợp, trừ vật cản; cần quyết đoán, phân minh.'],
    ['Sơn Hỏa Bí', 'Trang sức, vẻ ngoài; đẹp nhưng chớ quên thực chất.'],
    ['Sơn Địa Bác', 'Bóc mòn, suy sụp; nên giữ, chờ thời, chớ tiến.'],
    ['Địa Lôi Phục', 'Trở lại, phục hồi; khí dương vừa sinh, đi từng bước.'],
    ['Thiên Lôi Vô Vọng', 'Không càn bậy; thành thật, tránh mưu cầu viển vông.'],
    ['Sơn Thiên Đại Súc', 'Tích lớn, nuôi dưỡng tài năng; tích lũy để dùng lâu.'],
    ['Sơn Lôi Di', 'Nuôi dưỡng; cẩn thận lời nói và những gì nạp vào.'],
    ['Trạch Phong Đại Quá', 'Quá mức, gánh nặng; cần đổi trước khi gãy.'],
    ['Thuần Khảm', 'Hiểm trở chồng chất; giữ lòng tin, vượt từng bước.'],
    ['Thuần Ly', 'Sáng sủa, nương tựa; bám vào điều chính thì sáng.'],
    ['Trạch Sơn Hàm', 'Cảm ứng, thu hút; lấy chân thành mà đối đãi.'],
    ['Lôi Phong Hằng', 'Bền lâu; giữ đường lối nhất quán thì lợi.'],
    ['Thiên Sơn Độn', 'Lui ẩn; biết rút đúng lúc là khôn.'],
    ['Lôi Thiên Đại Tráng', 'Mạnh lớn; mạnh mà giữ chính, chớ húc bừa.'],
    ['Hỏa Địa Tấn', 'Tiến lên như mặt trời mọc; thăng tiến thuận lợi.'],
    ['Địa Hỏa Minh Di', 'Ánh sáng bị che; giấu tài, giữ mình qua lúc tối.'],
    ['Phong Hỏa Gia Nhân', 'Người nhà; trong ấm thì ngoài êm.'],
    ['Hỏa Trạch Khuê', 'Chống đối, chia lìa; việc nhỏ được, việc lớn khó.'],
    ['Thủy Sơn Kiển', 'Gian nan trước mặt; dừng lại, tìm người giúp.'],
    ['Lôi Thủy Giải', 'Cởi bỏ, tan nạn; giải quyết nhanh, chớ dây dưa.'],
    ['Sơn Trạch Tổn', 'Bớt đi; chịu thiệt nhỏ để được lớn.'],
    ['Phong Lôi Ích', 'Thêm lên, có lợi; thời tốt để làm việc lớn.'],
    ['Trạch Thiên Quải', 'Quyết đoán, dứt bỏ; mạnh tay trừ điều xấu.'],
    ['Thiên Phong Cấu', 'Gặp gỡ bất ngờ; cẩn thận cám dỗ, chớ khinh suất.'],
    ['Trạch Địa Tụy', 'Tụ họp; đông người cần người đứng đầu chính đáng.'],
    ['Địa Phong Thăng', 'Đi lên từ từ; tiến đều thì đạt.'],
    ['Trạch Thủy Khốn', 'Khốn cùng; giữ vững lòng, nói ít người tin.'],
    ['Thủy Phong Tỉnh', 'Giếng nước, nguồn nuôi; giữ cái gốc bền vững.'],
    ['Trạch Hỏa Cách', 'Thay đổi; đúng thời thì đổi mới.'],
    ['Hỏa Phong Đỉnh', 'Cái vạc, ổn định cái mới; trọng dụng người tài.'],
    ['Thuần Chấn', 'Sấm động; sợ hãi rồi bình tâm thì yên.'],
    ['Thuần Cấn', 'Dừng lại; biết dừng đúng chỗ.'],
    ['Phong Sơn Tiệm', 'Tiến dần dần; chậm mà chắc.'],
    ['Lôi Trạch Quy Muội', 'Việc không đúng chỗ; thận trọng, chớ vội vàng.'],
    ['Lôi Hỏa Phong', 'Thịnh lớn; lúc đỉnh cao, lo giữ cho bền.'],
    ['Hỏa Sơn Lữ', 'Khách đi đường, tạm bợ; nên khiêm nhường, cẩn trọng.'],
    ['Thuần Tốn', 'Gió thuận theo; mềm mỏng mà thấm sâu.'],
    ['Thuần Đoài', 'Vui vẻ, đẹp lòng; giao tiếp tốt nhưng giữ chính.'],
    ['Phong Thủy Hoán', 'Tan tác, phân tán; gom lòng người lại.'],
    ['Thủy Trạch Tiết', 'Tiết chế; có chừng mực thì hanh thông.'],
    ['Phong Trạch Trung Phu', 'Lòng tin bên trong; thành thật cảm được người.'],
    ['Lôi Sơn Tiểu Quá', 'Hơi quá; việc nhỏ được, việc lớn chớ làm.'],
    ['Thủy Hỏa Ký Tế', 'Đã xong; lúc thành, lo phòng cái suy.'],
    ['Hỏa Thủy Vị Tế', 'Chưa xong; sắp tới đích, cẩn thận bước cuối.'],
  ];
  const NATURE_TRI = { 'Thiên': 1, 'Trạch': 2, 'Hỏa': 3, 'Lôi': 4, 'Phong': 5, 'Thủy': 6, 'Sơn': 7, 'Địa': 8 };
  const TRI_OF_NAME = { 'Càn': 1, 'Đoài': 2, 'Ly': 3, 'Chấn': 4, 'Tốn': 5, 'Khảm': 6, 'Cấn': 7, 'Khôn': 8 };
  // Bảng (quái trên, quái dưới) → số quẻ Văn Vương, dựng từ tên quẻ.
  const HEX_OF = {};
  HEX.forEach(function (h, i) {
    const w = h[0].split(' ');
    const up = w[0] === 'Thuần' ? TRI_OF_NAME[w[1]] : NATURE_TRI[w[0]];
    const lo = w[0] === 'Thuần' ? up : NATURE_TRI[w[1]];
    HEX_OF[up * 10 + lo] = i + 1;
  });
  const triOfLines = (l) => +Object.keys(TRIGRAMS).find((k) => TRIGRAMS[k].lines.join('') === l.join(''));
  function hexagram(upper, lower) {
    const n = HEX_OF[upper * 10 + lower];
    const h = HEX[n - 1];
    const w = h[0].split(' ');
    return { n: n, full: h[0], name: w[0] === 'Thuần' ? h[0] : w.slice(2).join(' '), text: h[1], upper: upper, lower: lower,
      lines: TRIGRAMS[lower].lines.concat(TRIGRAMS[upper].lines) };
  }
  // Mai Hoa Dịch số theo thời điểm (giờ VN): quái trên = (chi năm + tháng âm + ngày âm) mod 8, quái dưới = (… + chi giờ) mod 8,
  // hào động = tổng mod 6 (0 → 8 / 6). Số chi: Tý 1 … Hợi 12. extra cộng thêm vào cả hai (vd. số của mã) để mỗi mã một quẻ.
  function castMaiHoa(ms, extra) {
    const t = new Date(ms + TZ * 3600000);
    const d = day(t.getUTCDate(), t.getUTCMonth() + 1, t.getUTCFullYear());
    const yz = d.year.chi + 1, hz = T.hourChi(t.getUTCHours()) + 1;
    const e = extra | 0;
    const a = yz + d.lunar.month + d.lunar.day + e;
    const b = a + hz;
    const upper = mod(a - 1, 8) + 1, lower = mod(b - 1, 8) + 1, moving = mod(b - 1, 6) + 1;
    const main = hexagram(upper, lower);
    const L = main.lines;
    const hu = hexagram(triOfLines([L[2], L[3], L[4]]), triOfLines([L[1], L[2], L[3]]));
    const flip = L.slice(); flip[moving - 1] = 1 - flip[moving - 1];
    const bien = hexagram(triOfLines(flip.slice(3)), triOfLines(flip.slice(0, 3)));
    // Thể = quái không có hào động, Dụng = quái có hào động.
    const theTri = moving <= 3 ? upper : lower, dungTri = moving <= 3 ? lower : upper;
    const te = TRIGRAMS[theTri].element, de = TRIGRAMS[dungTri].element;
    const rel = T.relation(te, de);
    const V = {
      'duoc-sinh': { tone: 'good', title: 'Dụng sinh Thể', text: 'Việc có người giúp, lợi đến từ bên ngoài: thuận để hành động.' },
      khac: { tone: 'good', title: 'Thể khắc Dụng', text: 'Mình nắm thế chủ động, việc thành nhưng phải bỏ công.' },
      hoa: { tone: 'good', title: 'Thể Dụng tỷ hòa', text: 'Hai bên hòa hợp, mọi việc êm thuận.' },
      sinh: { tone: 'mid', title: 'Thể sinh Dụng', text: 'Mình phải bỏ sức, bỏ tiền ra trước; dễ hao, nên làm vừa sức.' },
      'bi-khac': { tone: 'bad', title: 'Dụng khắc Thể', text: 'Hoàn cảnh bất lợi cho mình; nên chờ, giảm rủi ro.' },
    }[rel];
    return {
      day: d, hourChi: hz - 1, extra: e, sums: { a: a, b: b }, moving: moving,
      main: main, hu: hu, bien: bien,
      the: { tri: theTri, name: TRIGRAMS[theTri].name, element: te }, dung: { tri: dungTri, name: TRIGRAMS[dungTri].name, element: de },
      verdict: V,
    };
  }
  // Số của mã cho quẻ: tổng thứ tự chữ cái (A = 1).
  function symbolNumber(sym) {
    return String(sym || '').toUpperCase().split('').reduce((t, ch) => t + (ch >= 'A' && ch <= 'Z' ? ch.charCodeAt(0) - 64 : ch >= '0' && ch <= '9' ? +ch : 0), 0);
  }


  // ---------- Đợt 6: ý nghĩa phụ tinh, vòng Tràng Sinh, vận 10 năm ----------
  const MINOR_Y = {
    'Tả Phù': 'trợ tinh, có người giúp sức, hợp làm việc nhóm',
    'Hữu Bật': 'trợ tinh, được nâng đỡ, nhiều bạn bè',
    'Văn Xương': 'văn tinh, học giỏi, chữ đẹp, giấy tờ thuận',
    'Văn Khúc': 'văn tinh, khéo ăn nói, có năng khiếu nghệ thuật',
    'Thiên Khôi': 'quý nhân ban ngày, được người trên giúp',
    'Thiên Việt': 'quý nhân ban đêm, có người giúp lúc ngặt',
    'Lộc Tồn': 'tài lộc bền, giữ của tốt, tính dè dặt',
    'Kình Dương': 'sát tinh mạnh, quyết liệt, dễ va chạm, cẩn thận dao kéo',
    'Đà La': 'sát tinh, chậm trễ, dây dưa, hay lo nghĩ',
    'Địa Không': 'không vong, ý tưởng lạ, dễ hụt hẫng tiền bạc',
    'Địa Kiếp': 'kiếp sát, được mất bất ngờ, kỵ đầu cơ',
    'Hỏa Tinh': 'nóng nảy, bộc phát, làm nhanh nhưng dễ hỏng việc',
    'Linh Tinh': 'âm hỏa, lo âu ngầm, cẩn thận lời nói',
    'Thiên Mã': 'đi lại, thay đổi, năng động thì có lộc',
    'Đào Hoa': 'duyên dáng, được lòng người, nhiều quan hệ',
    'Hồng Loan': 'hỷ sự, tình duyên, vẻ ngoài ưa nhìn',
    'Thiên Hỷ': 'tin vui, tiệc tùng, việc mừng',
    'Thiên Hình': 'kỷ luật, pháp lý, dao kéo; hợp nghề luật, y',
    'Thiên Diêu': 'đa tình, lãng mạn, dễ sa đà vui chơi',
    'Cô Thần': 'cô đơn, thích tự làm một mình',
    'Quả Tú': 'lẻ loi, kín đáo, ít chia sẻ',
    'Thiên Khốc': 'buồn phiền, nhưng ăn nói có sức nặng',
    'Thiên Hư': 'hư hao, lo lắng vu vơ',
    'Long Trì': 'thanh nhã, có tài lẻ, hợp nhà cửa đẹp',
    'Phượng Các': 'thanh cao, danh tiếng, có quý khí',
    'Tam Thai': 'địa vị, được tôn trọng, tiến chức',
    'Bát Tọa': 'chức vị, có chỗ đứng vững',
  };
  const TS_Y = {
    'Tràng Sinh': 'khởi đầu, sinh sôi', 'Mộc Dục': 'non nớt, dễ đổi thay', 'Quan Đới': 'trưởng thành, có danh phận', 'Lâm Quan': 'đắc lực, vững vàng',
    'Đế Vượng': 'cực thịnh, sung mãn', 'Suy': 'bắt đầu yếu dần', 'Bệnh': 'kém sức, cần giữ gìn', 'Tử': 'trì trệ, khép lại', 'Mộ': 'cất giữ, tích lũy',
    'Tuyệt': 'cạn kiệt, phải làm lại', 'Thai': 'ấp ủ ý tưởng mới', 'Dưỡng': 'nuôi dưỡng, chờ thời',
  };
  function starNotes(cp, z) {
    const p = cp.palaces[z];
    const out = p.minor.filter((s) => MINOR_Y[s.name]).map((s) => ({ name: s.name, tone: s.tone, text: MINOR_Y[s.name] }));
    out.push({ name: p.trangSinh, tone: '', text: 'vòng Tràng Sinh: ' + TS_Y[p.trangSinh] });
    if (p.tuan) out.push({ name: 'Tuần', tone: '', text: 'không vong, việc đến chậm, làm lại; giảm cả tốt lẫn xấu' });
    if (p.triet) out.push({ name: 'Triệt', tone: '', text: 'chặn đứng, trở ngại tuổi trẻ; giảm mạnh cả tốt lẫn xấu' });
    return out;
  }
  // Vận nhiều năm: mỗi năm âm lịch một dòng (tuổi mụ, tiểu hạn, đại vận, sao hạn, Tam tai, Kim Lâu, Thái Tuế, điểm).
  function years(birth, from, n) {
    const rows = [];
    for (let y = from; y < from + n; y++) {
      const cp = chartPro(birth, { year: y });
      const a = age(birth, { year: y });
      if (!cp || !a) return [];
      const it = interpret(cp);
      const th = it.palaces[cp.view.tieuHan];
      const dvz = cp.view.daiVan;
      let score = 55 + th.score * 5 + (dvz >= 0 ? it.palaces[dvz].score * 3 : 0) + ({ good: 8, mid: 0, bad: -10 })[a.view.cuuDieu.tone] -
        (a.view.tamTai ? 8 : 0) - a.view.thaiTue.length * 6;
      score = Math.max(10, Math.min(95, Math.round(score)));
      rows.push({ year: y, name: cp.view.name, tuoi: cp.view.tuoi, tieuHan: cp.palaces[cp.view.tieuHan].name,
        daiVan: dvz >= 0 ? cp.palaces[dvz].name : '', cuuDieu: a.view.cuuDieu, tamTai: a.view.tamTai, kimLau: a.view.kimLau,
        thaiTue: a.view.thaiTue.map((t) => t.split(':')[0]), hoangOc: hoangOc(cp.view.tuoi), score: score, tone: score >= 62 ? 'good' : score <= 42 ? 'bad' : 'mid' });
    }
    return rows;
  }


  // ---------- Đợt 7: nghĩa nạp âm, giờ xuất hành Lý Thuần Phong, vận ngày (lưu nhật) ----------
  const NAP_AM_Y = {
    'Hải Trung Kim': 'Vàng trong biển: tài năng ẩn, gặp thời mới lộ', 'Lư Trung Hỏa': 'Lửa trong lò: nhiệt huyết, bền bỉ, càng rèn càng sáng',
    'Đại Lâm Mộc': 'Gỗ rừng già: vững chãi, hay che chở người khác', 'Lộ Bàng Thổ': 'Đất ven đường: chịu khó, thực tế, âm thầm nuôi dưỡng',
    'Kiếm Phong Kim': 'Vàng mũi kiếm: sắc bén, quyết đoán', 'Sơn Đầu Hỏa': 'Lửa đỉnh núi: nổi bật, nhiệt tình, dễ nóng vội',
    'Giản Hạ Thủy': 'Nước dưới khe: trong lành, thanh tĩnh, kín đáo', 'Thành Đầu Thổ': 'Đất trên thành: kiên cố, có trách nhiệm',
    'Bạch Lạp Kim': 'Vàng chân đèn: thanh lịch, cần rèn giũa', 'Dương Liễu Mộc': 'Gỗ cây dương liễu: mềm mại, khéo thích nghi',
    'Tuyền Trung Thủy': 'Nước trong suối: trong sáng, dồi dào sinh lực', 'Ốc Thượng Thổ': 'Đất trên mái nhà: chu toàn, che chở gia đình',
    'Tích Lịch Hỏa': 'Lửa sấm sét: bùng nổ, mạnh mẽ, bất ngờ', 'Tùng Bách Mộc': 'Gỗ tùng bách: kiên cường, bền lâu',
    'Trường Lưu Thủy': 'Nước chảy dài: bền bỉ, đi xa', 'Sa Trung Kim': 'Vàng trong cát: giá trị ẩn, cần đãi lọc mới thấy',
    'Sơn Hạ Hỏa': 'Lửa dưới núi: ấm áp, âm thầm', 'Bình Địa Mộc': 'Gỗ đồng bằng: hiền hòa, dễ gần',
    'Bích Thượng Thổ': 'Đất trên vách: chắc chắn, giữ nề nếp', 'Kim Bạch Kim': 'Vàng pha bạc: quý giá, tinh tế',
    'Phú Đăng Hỏa': 'Lửa ngọn đèn: soi sáng, chu đáo', 'Thiên Hà Thủy': 'Nước trên trời: bao la, nuôi dưỡng vạn vật',
    'Đại Trạch Thổ': 'Đất đầm lớn: rộng lượng, bao dung', 'Thoa Xuyến Kim': 'Vàng trang sức: đẹp đẽ, ưa thẩm mỹ',
    'Tang Đố Mộc': 'Gỗ cây dâu: cần cù, hữu ích', 'Đại Khê Thủy': 'Nước khe lớn: mạnh mẽ, linh hoạt',
    'Sa Trung Thổ': 'Đất trong cát: linh hoạt, dễ đổi thay', 'Thiên Thượng Hỏa': 'Lửa trên trời: rực rỡ, nhiệt huyết lớn',
    'Thạch Lựu Mộc': 'Gỗ cây lựu: sum suê, kiên trì', 'Đại Hải Thủy': 'Nước biển lớn: bao la, sâu sắc',
  };
  // Giờ xuất hành Lý Thuần Phong (Tiểu Lục Nhâm): vị trí = (tháng âm + ngày âm + giờ, Tý = 1) − 3, chia 6.
  const LTP = [
    ['Đại An', 1, 'mọi việc yên ổn, cầu tài được'], ['Lưu Niên', 0, 'việc chậm, hay dây dưa'], ['Tốc Hỷ', 1, 'tin vui đến nhanh'],
    ['Xích Khẩu', 0, 'dễ cãi cọ, thị phi'], ['Tiểu Cát', 1, 'may mắn nhỏ, có người giúp'], ['Không Vong', 0, 'mất mát, việc khó thành'],
  ];
  function lyThuanPhong(lunarMonth, lunarDay, hourChi) {
    const t = LTP[mod(lunarMonth + lunarDay + hourChi + 1 - 3, 6)];
    return { name: t[0], good: !!t[1], text: t[2] };
  }
  // Vận ngày của một người: cung lưu nhật = cung lưu nguyệt của tháng âm + (ngày âm − 1), đi thuận.
  function dayLuck(birth, d) {
    const cp = chartPro(birth, { year: d.lunar.year });
    if (!cp) return null;
    const mo = months(cp);
    const z = mod(mo.list[d.lunar.month - 1].chi + d.lunar.day - 1, 12);
    const ip = interpret(cp).palaces[z];
    return { chi: z, cung: cp.palaces[z].name, tone: ip.tone, theme: CUNG_Y[cp.palaces[z].name], monthCung: mo.list[d.lunar.month - 1].cung };
  }


  // ---------- Đợt 8: quẻ hôm nay cho cả rổ mã ----------
  // Mỗi mã: hợp tuổi (hành ngành với mệnh), can ngày với hành mã, quẻ Mai Hoa theo mã lúc ms. Điểm 0–100.
  function basketToday(birth, list, ms) {
    const c = birth ? T.chart(birth) : null;
    const d = dayFromMs(ms);
    const dayEl = ['Mộc', 'Mộc', 'Hỏa', 'Hỏa', 'Thổ', 'Thổ', 'Kim', 'Kim', 'Thủy', 'Thủy'][d.dayCc.can];
    return list.map(function (it) {
      const el = T.elementOf(it.industry, it.sym);
      const fit = c ? symbolFit(c.napAm.element, it.industry, it.sym) : null;
      const dr = T.relation(el, dayEl);
      const dayPts = { 'duoc-sinh': 14, hoa: 7, khac: 3, sinh: -3, 'bi-khac': -12 }[dr];
      const q = castMaiHoa(ms, symbolNumber(it.sym));
      const qPts = { good: 12, mid: 0, bad: -12 }[q.verdict.tone];
      const score = Math.max(5, Math.min(95, Math.round((fit ? fit.score * 0.5 + 25 : 50) + dayPts + qPts)));
      return { sym: it.sym, element: el, fit: fit ? fit.score : null, dayRel: dr, hex: q.main.name, verdict: q.verdict, score: score,
        tone: score >= 62 ? 'good' : score <= 42 ? 'bad' : 'mid' };
    }).sort((a, b) => b.score - a.score || (a.sym < b.sym ? -1 : 1));
  }


  // ---------- Đợt 9: sổ người xem tử vi (lưu trên máy) ----------
  const PEOPLE_MAX = 12;
  const people = {
    clean: function (list) {
      if (!Array.isArray(list)) return [];
      const out = [];
      list.forEach(function (p) {
        if (!p || typeof p.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return;
        const y = +p.date.slice(0, 4), m = +p.date.slice(5, 7), d = +p.date.slice(8, 10);
        if (!T.validDate(y, m, d) || !(p.hour >= 0 && p.hour <= 11)) return;
        const name = String(p.name || '').trim().slice(0, 30);
        if (!name) return;
        out.push({ id: String(p.id || (p.date + '-' + p.hour + '-' + (p.male === false ? 0 : 1))).slice(0, 40), name: name, date: p.date, hour: p.hour | 0, male: p.male !== false });
      });
      return out.slice(0, PEOPLE_MAX);
    },
    // Thêm hoặc thay (trùng ngày giờ giới tính, hoặc trùng tên); người mới lên đầu.
    save: function (list, p) {
      const one = people.clean([p])[0];
      if (!one) return people.clean(list);
      const rest = people.clean(list).filter((x) => x.id !== one.id && x.name.toLowerCase() !== one.name.toLowerCase());
      return [one].concat(rest).slice(0, PEOPLE_MAX);
    },
    remove: function (list, id) { return people.clean(list).filter((x) => x.id !== id); },
    find: function (list, b) {
      return people.clean(list).find((x) => x.date === b.date && x.hour === b.hour && x.male === (b.male !== false)) || null;
    },
  };


  // ---------- Đợt 10: Tứ trụ (Bát tự) ----------
  // Năm, tháng theo tiết khí (năm đổi ở Lập xuân, tháng đổi ở 12 tiết), ngày theo can chi ngày, giờ theo ngũ thử độn.
  // Ranh giới tiết tính theo cả ngày (giờ VN cuối ngày), không theo phút sinh.
  const CHI_EL = ['Thủy', 'Thổ', 'Mộc', 'Mộc', 'Thổ', 'Hỏa', 'Hỏa', 'Thổ', 'Kim', 'Kim', 'Thổ', 'Thủy'];
  const TANG_CAN = [[9], [5, 9, 7], [0, 2, 4], [1], [4, 1, 9], [2, 6, 4], [3, 5], [5, 3, 1], [6, 8, 4], [7], [4, 7, 3], [8, 0]];
  const CAN_EL = ['Mộc', 'Mộc', 'Hỏa', 'Hỏa', 'Thổ', 'Thổ', 'Kim', 'Kim', 'Thủy', 'Thủy'];
  const THAP_THAN_Y = {
    'Tỷ Kiên': 'bạn bè, anh em, tự lập', 'Kiếp Tài': 'cạnh tranh, dám liều, dễ hao tài', 'Thực Thần': 'tài năng, hưởng thụ, sáng tạo',
    'Thương Quan': 'thông minh, phá cách, nói thẳng', 'Thiên Tài': 'tiền bất ngờ, đầu tư, kinh doanh', 'Chính Tài': 'tiền lương, tích lũy đều đặn',
    'Thất Sát': 'áp lực, quyết liệt, dám đương đầu', 'Chính Quan': 'kỷ luật, danh vị, trách nhiệm', 'Thiên Ấn': 'trực giác, nghiên cứu, khác người',
    'Chính Ấn': 'học vấn, được che chở, nhân hậu',
  };
  function thapThan(dayCan, can) {
    const a = CAN_EL[dayCan], b = CAN_EL[can];
    const same = dayCan % 2 === can % 2;
    const r = T.relation(a, b);
    return { hoa: same ? 'Tỷ Kiên' : 'Kiếp Tài', sinh: same ? 'Thực Thần' : 'Thương Quan', khac: same ? 'Thiên Tài' : 'Chính Tài',
      'bi-khac': same ? 'Thất Sát' : 'Chính Quan', 'duoc-sinh': same ? 'Thiên Ấn' : 'Chính Ấn' }[r];
  }
  function bazi(birth) {
    if (!birth || !T.validDate(birth.y, birth.m, birth.d) || !(birth.hour >= 0 && birth.hour < 12)) return null;
    const jd = T.jdFromDate(birth.d, birth.m, birth.y);
    const mChi = tietMonthChi(jd);
    const by = birth.m <= 2 && (mChi === 0 || mChi === 1) ? birth.y - 1 : birth.y;
    const yc = T.yearCanChi(by);
    const mCan = mod((yc.can % 5) * 2 + 2 + mod(mChi - 2, 12), 10);
    const dc = T.dayCanChi(jd);
    const h = birth.hour | 0;
    const hCan = hourCan(dc.can, h);
    const raw = [['Giờ', hCan, h], ['Ngày', dc.can, dc.chi], ['Tháng', mCan, mChi], ['Năm', yc.can, yc.chi]];
    const pillars = raw.map(function (x) {
      return { label: x[0], can: x[1], chi: x[2], name: T.canChiName(x[1], x[2]), canEl: CAN_EL[x[1]], chiEl: CHI_EL[x[2]],
        napAm: T.napAm(x[1], x[2]).name, god: x[0] === 'Ngày' ? 'Nhật chủ' : thapThan(dc.can, x[1]),
        hidden: TANG_CAN[x[2]].map((c) => ({ can: c, name: CAN[c], el: CAN_EL[c], god: thapThan(dc.can, c) })) };
    });
    // Ngũ hành: 8 chữ mỗi chữ 1 điểm, tàng can 0,5 / 0,3 / 0,2 (khí chính, giữa, dư); chi tháng (lệnh tháng) nhân đôi.
    const count = { Kim: 0, Mộc: 0, Thủy: 0, Hỏa: 0, Thổ: 0 };
    const weight = { Kim: 0, Mộc: 0, Thủy: 0, Hỏa: 0, Thổ: 0 };
    pillars.forEach(function (p) {
      count[p.canEl]++; count[p.chiEl]++;
      const k = p.label === 'Tháng' ? 2 : 1;
      weight[p.canEl] += 1;
      TANG_CAN[p.chi].forEach((c, i) => { weight[CAN_EL[c]] += k * [1, 0.5, 0.3][i]; });
    });
    const dayEl = CAN_EL[dc.can];
    const support = T.ELEMENTS.filter((e) => e === dayEl || T.relation(dayEl, e) === 'duoc-sinh');
    const sup = support.reduce((t, e) => t + weight[e], 0);
    const all = T.ELEMENTS.reduce((t, e) => t + weight[e], 0);
    const ratio = sup / all;
    const strong = ratio >= 0.45; // 2/5 hành là phe trợ giúp nên mức trung bình ~40%
    // Gợi ý dụng thần đơn giản: thân vượng cần tiết (hành mình sinh) và khắc chế; thân nhược cần sinh phù (ấn, tỷ).
    const sinhBy = T.ELEMENTS.find((e) => T.relation(dayEl, e) === 'duoc-sinh');
    const iSinh = T.ELEMENTS.find((e) => T.relation(dayEl, e) === 'sinh');
    const iKhac = T.ELEMENTS.find((e) => T.relation(dayEl, e) === 'khac');
    const dung = strong ? [iSinh, iKhac] : [sinhBy, dayEl];
    const missing = T.ELEMENTS.filter((e) => !count[e]);
    return {
      solarYear: by, pillars: pillars, dayCan: dc.can, dayEl: dayEl, count: count,
      weight: T.ELEMENTS.reduce((o, e) => { o[e] = Math.round(weight[e] * 10) / 10; return o; }, {}),
      supportRatio: Math.round(ratio * 100), strong: strong, dung: dung, missing: missing,
    };
  }


  // Đại vận Tứ trụ: dương nam / âm nữ đi thuận (đếm ngày đến tiết sau), ngược lại đi nghịch (đếm ngày về tiết trước);
  // tuổi khởi vận = số ngày / 3 (làm tròn, tối thiểu 1). Mỗi vận 10 năm, can chi tháng tiến / lùi một bậc.
  function baziLuck(birth, opts) {
    const z = bazi(birth);
    if (!z) return null;
    opts = opts || {};
    const jd = T.jdFromDate(birth.d, birth.m, birth.y);
    const yearCan = z.pillars[3].can;
    const fwd = (yearCan % 2 === 0) === (birth.male !== false);
    const m0 = tietMonthChi(jd);
    let n = 0;
    if (fwd) { while (tietMonthChi(jd + n + 1) === m0 && n < 40) n++; n++; } else { while (tietMonthChi(jd - n - 1) === m0 && n < 40) n++; n++; }
    const start = Math.max(1, Math.round(n / 3));
    const mp = z.pillars[2];
    const nowY = opts.year || dayFromMs(opts.nowMs != null ? opts.nowMs : Date.now()).y;
    const age = nowY - birth.y; // tuổi tròn theo năm dương
    const list = [];
    for (let i = 1; i <= 8; i++) {
      const c = mod(mp.can + (fwd ? i : -i), 10), ch = mod(mp.chi + (fwd ? i : -i), 12);
      const from = start + (i - 1) * 10;
      list.push({ i: i, can: c, chi: ch, name: T.canChiName(c, ch), from: from, to: from + 9, year: birth.y + from,
        god: thapThan(z.dayCan, c), el: CAN_EL[c], now: age >= from && age < from + 10 });
    }
    const vy = T.yearCanChi(nowY);
    return { forward: fwd, days: n, start: start, list: list, age: age,
      year: { y: nowY, name: T.canChiName(vy.can, vy.chi), god: thapThan(z.dayCan, vy.can) } };
  }


  // ---------- Đợt 11: tuổi làm nhà (Kim Lâu, Hoang Ốc, Tam tai), tiết khí trong năm ----------
  // Hoang Ốc: 10 tuổi ở Nhất Cát, mỗi chục tiến một cung, rồi đếm tiếp số lẻ (vd. 29 = Nhì Nghi + 9 → Ngũ Thọ Tử).
  const HOANG_OC = [['Nhất Cát', 1], ['Nhì Nghi', 1], ['Tam Địa Sát', 0], ['Tứ Tấn Tài', 1], ['Ngũ Thọ Tử', 0], ['Lục Hoang Ốc', 0]];
  function hoangOc(tuoi) {
    if (!(tuoi >= 10)) return null;
    const h = HOANG_OC[mod(INT(tuoi / 10) - 1 + tuoi % 10, 6)];
    return { name: h[0], good: !!h[1] };
  }
  function buildYear(birth, year) {
    const a = age(birth, { year: year });
    if (!a) return null;
    const ho = hoangOc(a.view.tuoi);
    const bad = [];
    if (a.view.kimLau) bad.push('Kim Lâu');
    if (ho && !ho.good) bad.push(ho.name);
    if (a.view.tamTai) bad.push('Tam tai');
    return { year: year, name: a.view.name, tuoi: a.view.tuoi, kimLau: a.view.kimLau, hoangOc: ho, tamTai: a.view.tamTai,
      ok: !bad.length && !!ho, bad: bad };
  }
  // Ngày giao 24 tiết khí trong một năm dương lịch.
  function solarTerms(yy) {
    const out = [];
    let d = day(1, 1, yy);
    while (d.y === yy) {
      if (d.tiet.start) out.push({ name: d.tiet.name, d: d.d, m: d.m, jd: d.jd });
      d = addDays(d, 1);
    }
    return out;
  }


  // Gieo quẻ ba đồng xu (Hỏa Châu Lâm): mỗi hào tung 3 đồng, ngửa = 3, sấp = 2; tổng 6 lão âm (động), 7 thiếu dương, 8 thiếu âm, 9 lão dương (động).
  // rand() trả về số trong [0, 1); throws: mảng 6 hào từ dưới lên, mỗi hào 3 giá trị 2/3 (tùy chọn, để kiểm thử).
  function castCoins(rand, throws) {
    const r = rand || Math.random;
    const t = throws || [0, 1, 2, 3, 4, 5].map(() => [0, 1, 2].map(() => (r() < 0.5 ? 2 : 3)));
    const sums = t.map((x) => x[0] + x[1] + x[2]);
    const lines = sums.map((v) => (v === 7 || v === 9 ? 1 : 0));
    const moving = sums.map((v, i) => (v === 6 || v === 9 ? i + 1 : 0)).filter(Boolean);
    const flip = lines.map((b, i) => (moving.indexOf(i + 1) >= 0 ? 1 - b : b));
    const main = hexagram(triOfLines(lines.slice(3)), triOfLines(lines.slice(0, 3)));
    const bien = moving.length ? hexagram(triOfLines(flip.slice(3)), triOfLines(flip.slice(0, 3))) : null;
    return { throws: t, sums: sums, moving: moving, main: main, bien: bien };
  }

  VST.tuviPro = {
    TIET_KHI: TIET_KHI, TRUC: TRUC, TU: TU, THAN: THAN, WEEKDAYS: WEEKDAYS, TRANG_SINH: TRANG_SINH, BAC_SI: BAC_SI, THAI_TUE: THAI_TUE,
    GOOD_STARS: GOOD_STARS, BAD_STARS: BAD_STARS, CUNG_Y: CUNG_Y, STAR_Y: STAR_Y, GUA: GUA, BT_NAMES: BT_NAMES,
    sunLon: sunLon, tietIndex: tietIndex, tietMonthChi: tietMonthChi, monthCanChi: monthCanChi, hourCan: hourCan, thanOf: thanOf, tuOf: tuOf,
    jdToDate: jdToDate, day: day, dayFromMs: dayFromMs, addDays: addDays, month: month,
    chartPro: chartPro, interpret: interpret, chiLink: chiLink, kuaOf: kuaOf, pair: pair, age: age,
    industryFit: industryFit, symbolFit: symbolFit, tradeDays: tradeDays,
    hoangOc: hoangOc, buildYear: buildYear, solarTerms: solarTerms,
    bazi: bazi, baziLuck: baziLuck, thapThan: thapThan, THAP_THAN_Y: THAP_THAN_Y, TANG_CAN: TANG_CAN,
    people: people, PEOPLE_MAX: PEOPLE_MAX,
    basketToday: basketToday,
    NAP_AM_Y: NAP_AM_Y, lyThuanPhong: lyThuanPhong, dayLuck: dayLuck,
    MINOR_Y: MINOR_Y, TS_Y: TS_Y, starNotes: starNotes, years: years,
    TRIGRAMS: TRIGRAMS, HEX: HEX, hexagram: hexagram, castMaiHoa: castMaiHoa, castCoins: castCoins, symbolNumber: symbolNumber,
    PURPOSES: PURPOSES, tamPhuong: tamPhuong, patterns: patterns, months: months, couple: couple, pickDays: pickDays,
  };
})(typeof window !== 'undefined' ? window : globalThis);
