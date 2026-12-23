// Thần số học (Pythagoras) và cung hoàng đạo phương Tây cho trang Tử vi (tuvi.html): hàm thuần, chạy được cả trong Node.
// Nội dung tham khảo, giải trí. Kiểm thử: node tests/numerology.test.js
//  - VST.numerology.profile({ d, m, y, name }, nowYear): số chủ đạo, ngày sinh, thái độ, năm / tháng cá nhân, sứ mệnh, linh hồn,
//    nhân cách, trưởng thành (theo tên không dấu), biểu đồ ngày sinh 3×3 + mũi tên, 4 đỉnh cao.
//  - VST.westZodiac.of(d, m): cung hoàng đạo theo ngày sinh dương lịch; VST.westZodiac.SIGNS.
(function (root) {
  const VST = root.VST = root.VST || {};
  const MASTER = [11, 22, 33];
  const digitSum = (n) => String(Math.abs(n)).split('').reduce((t, c) => t + (+c || 0), 0);
  function reduce(n, keepMaster) {
    let v = Math.abs(n | 0);
    while (v > 9 && !(keepMaster !== false && MASTER.indexOf(v) >= 0)) v = digitSum(v);
    return v;
  }
  const single = (n) => (n === 11 ? 2 : n === 22 ? 4 : n === 33 ? 6 : n);
  // Bỏ dấu tiếng Việt, giữ chữ A–Z.
  function plain(name) {
    return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();
  }
  const letterVal = (ch) => ((ch.charCodeAt(0) - 65) % 9) + 1;
  const VOWELS = 'AEIOUY';

  const LIFE = {
    1: ['Người tiên phong', 'Độc lập, quyết đoán, thích tự mở đường. Hợp vai trò dẫn dắt, khởi nghiệp. Bài học: lắng nghe và hợp tác.'],
    2: ['Người hòa giải', 'Nhạy cảm, tinh tế, giỏi kết nối và hỗ trợ người khác. Hợp làm việc nhóm, tư vấn. Bài học: tin vào giá trị của chính mình.'],
    3: ['Người truyền cảm hứng', 'Sáng tạo, vui vẻ, giỏi diễn đạt bằng lời nói, chữ viết, nghệ thuật. Bài học: kiên trì đến cùng thay vì dàn trải.'],
    4: ['Người xây nền', 'Thực tế, kỷ luật, chăm chỉ, đáng tin. Hợp công việc cần tổ chức, quy trình. Bài học: linh hoạt trước thay đổi.'],
    5: ['Người tự do', 'Ham trải nghiệm, thích đi đây đó, thích nghi nhanh. Hợp truyền thông, kinh doanh, du lịch. Bài học: cam kết và tiết chế.'],
    6: ['Người chăm sóc', 'Giàu trách nhiệm với gia đình và cộng đồng, có khiếu thẩm mỹ. Hợp giáo dục, y tế, dịch vụ. Bài học: chăm sóc cả bản thân.'],
    7: ['Người tìm chân lý', 'Thích suy ngẫm, nghiên cứu, có chiều sâu và trực giác. Hợp nghiên cứu, phân tích, chuyên môn sâu. Bài học: mở lòng chia sẻ.'],
    8: ['Người điều hành', 'Có tham vọng, giỏi quản lý tiền bạc và nguồn lực, hướng đến thành tựu. Bài học: cân bằng vật chất và tinh thần.'],
    9: ['Người nhân ái', 'Bao dung, lý tưởng, muốn đóng góp cho cộng đồng. Hợp công việc phục vụ, nghệ thuật, nhân đạo. Bài học: biết buông bỏ.'],
    11: ['Số bậc thầy 11', 'Trực giác mạnh, giàu cảm hứng, có khả năng soi đường cho người khác; dễ căng thẳng vì nhạy cảm. Mang cả nét của số 2.'],
    22: ['Số bậc thầy 22', 'Người kiến tạo lớn: biến ý tưởng thành công trình bền vững; áp lực cao. Mang cả nét của số 4.'],
    33: ['Số bậc thầy 33', 'Người thầy tận tụy: yêu thương, phụng sự, chữa lành; dễ ôm đồm. Mang cả nét của số 6.'],
  };
  const SHORT = {
    1: 'chủ động, độc lập', 2: 'nhạy cảm, hợp tác', 3: 'sáng tạo, vui vẻ', 4: 'chắc chắn, kỷ luật', 5: 'tự do, linh hoạt',
    6: 'trách nhiệm, yêu thương', 7: 'sâu sắc, suy ngẫm', 8: 'tham vọng, quản lý', 9: 'bao dung, lý tưởng',
    11: 'trực giác, truyền cảm hứng', 22: 'kiến tạo lớn', 33: 'phụng sự, chữa lành',
  };
  const PERSONAL_YEAR = {
    1: 'Năm khởi đầu: gieo hạt, bắt đầu việc mới, chủ động.', 2: 'Năm kiên nhẫn: vun đắp quan hệ, hợp tác, chờ kết quả.',
    3: 'Năm thể hiện: sáng tạo, giao lưu, mở rộng.', 4: 'Năm xây nền: làm việc chăm chỉ, sắp xếp lại nề nếp.',
    5: 'Năm thay đổi: di chuyển, cơ hội mới, linh hoạt.', 6: 'Năm gia đình: trách nhiệm, tổ ấm, chăm sóc.',
    7: 'Năm nội tâm: học hỏi, nghỉ ngơi, chiêm nghiệm.', 8: 'Năm gặt hái: tiền bạc, sự nghiệp, quyền hạn.',
    9: 'Năm kết thúc: hoàn tất, buông bỏ, chuẩn bị chu kỳ mới.',
  };
  // Mũi tên trên biểu đồ ngày sinh (ô 1–9): có đủ 3 số = mũi tên sức mạnh, thiếu cả 3 = mũi tên trống.
  const ARROWS = [
    { nums: [1, 2, 3], name: 'Kế hoạch', full: 'Giỏi lập kế hoạch, sắp xếp việc có trật tự.', empty: 'Dễ làm theo cảm hứng, nên tập ghi chép kế hoạch.' },
    { nums: [4, 5, 6], name: 'Ý chí', full: 'Ý chí mạnh, đã quyết là làm đến cùng.', empty: 'Dễ nản khi gặp khó, cần mục tiêu nhỏ để giữ động lực.' },
    { nums: [7, 8, 9], name: 'Hoạt động', full: 'Năng động, thích bắt tay vào làm.', empty: 'Thích nghĩ hơn làm, nên hành động sớm hơn.' },
    { nums: [1, 4, 7], name: 'Thực tế', full: 'Thực tế, khéo tay, giỏi việc cụ thể.', empty: 'Hay mơ mộng, nên gắn ý tưởng với việc làm cụ thể.' },
    { nums: [2, 5, 8], name: 'Cân bằng cảm xúc', full: 'Cảm xúc cân bằng, biết thấu hiểu người khác.', empty: 'Cảm xúc dễ dao động, cần thời gian tĩnh lặng.' },
    { nums: [3, 6, 9], name: 'Trí tuệ', full: 'Trí nhớ tốt, tư duy sắc bén.', empty: 'Nên rèn trí nhớ và tư duy logic bằng thói quen đọc.' },
    { nums: [1, 5, 9], name: 'Quyết tâm', full: 'Kiên định, theo đuổi mục tiêu bền bỉ.', empty: 'Hay trì hoãn, cần người đồng hành nhắc nhở.' },
    { nums: [3, 5, 7], name: 'Nhạy bén', full: 'Trực giác tốt, nhạy với cảm xúc và tâm linh.', empty: 'Nên lắng nghe cảm nhận của mình nhiều hơn.' },
  ];

  function profile(p, nowYear) {
    if (!p || !(p.y >= 1900 && p.y <= 2100) || !(p.m >= 1 && p.m <= 12) || !(p.d >= 1 && p.d <= 31)) return null;
    const ny = nowYear || new Date().getFullYear();
    const digits = String(p.d) + String(p.m) + String(p.y);
    const life = reduce(digitSum(digits));
    const day = reduce(p.d);
    const attitude = reduce(p.d + p.m);
    const pYear = reduce(digitSum(String(p.d) + String(p.m) + String(ny)), false);
    const pMonths = [];
    for (let k = 1; k <= 12; k++) pMonths.push({ month: k, n: reduce(pYear + k, false) });
    const grid = {};
    for (let k = 1; k <= 9; k++) grid[k] = 0;
    String(p.d).padStart(2, '0').concat(String(p.m).padStart(2, '0'), String(p.y)).split('').forEach((c) => { if (+c) grid[+c]++; });
    const arrows = ARROWS.map((a) => {
      const all = a.nums.every((k) => grid[k] > 0), none = a.nums.every((k) => !grid[k]);
      return { name: a.name, nums: a.nums, kind: all ? 'full' : none ? 'empty' : '', text: all ? a.full : none ? a.empty : '' };
    }).filter((a) => a.kind);
    const L = single(life);
    const p1 = reduce(p.d + p.m), p2 = reduce(p.d + digitSum(p.y)), p3 = reduce(p1 + p2), p4 = reduce(p.m + digitSum(p.y));
    const firstAge = 36 - L;
    const peaks = [p1, p2, p3, p4].map((n, i) => ({ n: n, age: firstAge + 9 * i, year: p.y + firstAge + 9 * i, text: SHORT[n] }));
    const nm = plain(p.name);
    let name = null;
    if (nm.replace(/ /g, '').length >= 2) {
      const letters = nm.replace(/ /g, '').split('');
      const sum = (f) => letters.filter(f).reduce((t, c) => t + letterVal(c), 0);
      const expr = reduce(sum(() => true)), soul = reduce(sum((c) => VOWELS.indexOf(c) >= 0)), pers = reduce(sum((c) => VOWELS.indexOf(c) < 0));
      name = { plain: nm, expression: expr, soul: soul, personality: pers, maturity: reduce(life + expr) };
    }
    return {
      life: life, lifeInfo: LIFE[life], day: day, attitude: attitude, personalYear: pYear, personalYearText: PERSONAL_YEAR[pYear],
      personalMonths: pMonths, grid: grid, arrows: arrows, missing: Object.keys(grid).filter((k) => !grid[k]).map(Number), peaks: peaks, name: name, year: ny,
    };
  }

  // ---------- Cung hoàng đạo ----------
  // [tên, tên quốc tế, từ (ngày, tháng), đến (ngày, tháng), nguyên tố, hành tinh, điểm mạnh, điểm cần lưu ý, hợp với]
  const SIGNS = [
    ['Bạch Dương', 'Aries', [21, 3], [19, 4], 'Lửa', 'Sao Hỏa', 'nhiệt huyết, dũng cảm, tiên phong', 'nóng vội, thiếu kiên nhẫn', ['Sư Tử', 'Nhân Mã', 'Song Tử', 'Bảo Bình']],
    ['Kim Ngưu', 'Taurus', [20, 4], [20, 5], 'Đất', 'Sao Kim', 'kiên định, thực tế, đáng tin, yêu cái đẹp', 'bướng bỉnh, ngại thay đổi', ['Xử Nữ', 'Ma Kết', 'Cự Giải', 'Song Ngư']],
    ['Song Tử', 'Gemini', [21, 5], [20, 6], 'Khí', 'Sao Thủy', 'lanh lợi, giao tiếp giỏi, ham học hỏi', 'thay đổi thất thường, thiếu tập trung', ['Thiên Bình', 'Bảo Bình', 'Bạch Dương', 'Sư Tử']],
    ['Cự Giải', 'Cancer', [21, 6], [22, 7], 'Nước', 'Mặt Trăng', 'giàu tình cảm, chu đáo, gắn bó gia đình', 'nhạy cảm, hay lo', ['Bọ Cạp', 'Song Ngư', 'Kim Ngưu', 'Xử Nữ']],
    ['Sư Tử', 'Leo', [23, 7], [22, 8], 'Lửa', 'Mặt Trời', 'tự tin, hào phóng, có sức hút', 'thích được chú ý, tự ái', ['Bạch Dương', 'Nhân Mã', 'Song Tử', 'Thiên Bình']],
    ['Xử Nữ', 'Virgo', [23, 8], [22, 9], 'Đất', 'Sao Thủy', 'tỉ mỉ, chăm chỉ, phân tích giỏi', 'cầu toàn, hay khắt khe', ['Kim Ngưu', 'Ma Kết', 'Cự Giải', 'Bọ Cạp']],
    ['Thiên Bình', 'Libra', [23, 9], [22, 10], 'Khí', 'Sao Kim', 'hòa nhã, công bằng, tinh tế', 'do dự, ngại va chạm', ['Song Tử', 'Bảo Bình', 'Sư Tử', 'Nhân Mã']],
    ['Bọ Cạp', 'Scorpio', [23, 10], [21, 11], 'Nước', 'Sao Diêm Vương', 'sâu sắc, quyết liệt, trung thành', 'đa nghi, khó tha thứ', ['Cự Giải', 'Song Ngư', 'Xử Nữ', 'Ma Kết']],
    ['Nhân Mã', 'Sagittarius', [22, 11], [21, 12], 'Lửa', 'Sao Mộc', 'lạc quan, thích phiêu lưu, thẳng thắn', 'vô tư quá, thiếu kiên trì', ['Bạch Dương', 'Sư Tử', 'Thiên Bình', 'Bảo Bình']],
    ['Ma Kết', 'Capricorn', [22, 12], [19, 1], 'Đất', 'Sao Thổ', 'kỷ luật, tham vọng, có trách nhiệm', 'cứng nhắc, ít thể hiện cảm xúc', ['Kim Ngưu', 'Xử Nữ', 'Bọ Cạp', 'Song Ngư']],
    ['Bảo Bình', 'Aquarius', [20, 1], [18, 2], 'Khí', 'Sao Thiên Vương', 'độc lập, sáng tạo, nhân văn', 'xa cách, khó đoán', ['Song Tử', 'Thiên Bình', 'Bạch Dương', 'Nhân Mã']],
    ['Song Ngư', 'Pisces', [19, 2], [20, 3], 'Nước', 'Sao Hải Vương', 'giàu tưởng tượng, nhân hậu, trực giác', 'mơ mộng, dễ bị ảnh hưởng', ['Cự Giải', 'Bọ Cạp', 'Kim Ngưu', 'Ma Kết']],
  ].map((s, i) => ({ i: i, name: s[0], en: s[1], from: s[2], to: s[3], element: s[4], planet: s[5], strong: s[6], weak: s[7], match: s[8] }));
  const ELEMENT_Y = { 'Lửa': 'nhiệt tình, hành động', 'Đất': 'thực tế, bền bỉ', 'Khí': 'trí tuệ, giao tiếp', 'Nước': 'cảm xúc, trực giác' };
  function of(d, m) {
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const key = m * 100 + d;
    const s = SIGNS.find((x) => {
      const a = x.from[1] * 100 + x.from[0], b = x.to[1] * 100 + x.to[0];
      return a <= b ? key >= a && key <= b : key >= a || key <= b;
    });
    return Object.assign({}, s, { elementText: ELEMENT_Y[s.element] });
  }

  VST.numerology = { reduce: reduce, plain: plain, profile: profile, LIFE: LIFE, SHORT: SHORT, PERSONAL_YEAR: PERSONAL_YEAR, ARROWS: ARROWS };
  VST.westZodiac = { SIGNS: SIGNS, of: of, ELEMENT_Y: ELEMENT_Y };
})(typeof window !== 'undefined' ? window : globalThis);
