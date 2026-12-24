// Dịch vụ tử vi riêng (trang tuvi.html): các hàm thuần (không DOM, không mạng), chạy được cả trong Node. Nạp sau js/tuvi.js, js/tuvi-pro.js.
// Không gắn với mã cổ phiếu. Nội dung tham khảo, giải trí; văn luận giải tự viết theo quy tắc phổ biến của Tử vi Đẩu số Việt Nam.
//
//  - Độ sáng sao (`bright`): Miếu, Vượng, Đắc, Bình, Hãm của 14 chính tinh theo cung (bảng thường dùng ở các lá số Việt Nam),
//    và Đắc / Hãm của Kình Dương, Đà La, Hỏa Tinh, Linh Tinh, Địa Không, Địa Kiếp.
//  - Lá số đầy đủ (`chartFull`): lá số của tuviPro.chartPro + ~30 phụ tinh nữa (Thiên Quan, Thiên Phúc, Lưu Hà, Thiên Trù, Quốc Ấn, Đường Phù,
//    Văn Tinh, Thiên Giải, Địa Giải, Giải Thần, Thiên Tài, Thiên Thọ, Thiên Thương, Thiên Sứ, Thiên La, Địa Võng, Thiên Không, Thiên Y,
//    Ân Quang, Thiên Quý, Hoa Cái, Kiếp Sát, Phá Toái, Đẩu Quân, Thai Phụ, Phong Cáo, Thiên Đức, Nguyệt Đức).
//  - Luận giải (`reading`): tổng luận Mệnh / Thân / Cục, chính tinh thủ Mệnh theo độ sáng, cách cục, cung mạnh / yếu, 12 đại vận.
//  - Tử vi trọn đời theo năm sinh (`lifetime`), tử vi một năm (`yearReport`), tử vi hằng ngày 12 con giáp (`zodiacDay`),
//    cúng sao giải hạn (`CUNG_SAO`), xem năm cưới (`marriageYears`), xem năm sinh con hợp tuổi cha mẹ (`childYears`).
// Kiểm thử: node tests/tuvi-more.test.js
(function (root) {
  const VST = root.VST = root.VST || {};
  const T = VST.tuvi, P = VST.tuviPro;
  const CAN = T.CAN, CHI = T.CHI;
  const mod = (n, m) => ((n % m) + m) % m;
  const INT = Math.floor;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hash(str) {
    let h = 0x811c9dc5;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const pick = (list, seed) => list[seed % list.length];
  const toneOf = (score, hi, lo) => (score >= (hi || 62) ? 'good' : score <= (lo || 42) ? 'bad' : 'mid');

  const ANIMAL = ['Chuột', 'Trâu', 'Hổ', 'Mèo', 'Rồng', 'Rắn', 'Ngựa', 'Dê', 'Khỉ', 'Gà', 'Chó', 'Lợn'];
  const CHI_EL = ['Thủy', 'Thổ', 'Mộc', 'Mộc', 'Thổ', 'Hỏa', 'Hỏa', 'Thổ', 'Kim', 'Kim', 'Thổ', 'Thủy'];
  const CAN_EL = ['Mộc', 'Mộc', 'Hỏa', 'Hỏa', 'Thổ', 'Thổ', 'Kim', 'Kim', 'Thủy', 'Thủy'];
  const COLORS = { Kim: ['trắng', 'bạc', 'xám'], Mộc: ['xanh lá'], Thủy: ['đen', 'xanh dương'], Hỏa: ['đỏ', 'hồng', 'tím'], Thổ: ['vàng', 'nâu'] };
  const NUMBERS = { Thủy: [1, 6], Hỏa: [2, 7], Mộc: [3, 8], Kim: [4, 9], Thổ: [5, 0] };
  const motherOf = (el) => T.ELEMENTS.find((e) => T.relation(el, e) === 'duoc-sinh'); // hành sinh ra el

  // ---------- Độ sáng sao ----------
  // Thứ tự Tý → Hợi. M Miếu, V Vượng, Đ Đắc, B Bình hòa, H Hãm.
  const BRIGHT = {
    'Tử Vi': 'B Đ M B V M M Đ M B V B',
    'Thiên Cơ': 'Đ Đ H M M V Đ Đ V M M H',
    'Thái Dương': 'H Đ V V V M M Đ H H H H',
    'Vũ Khúc': 'V M V Đ M H V M V Đ M H',
    'Thiên Đồng': 'V H M Đ H Đ H H M H H Đ',
    'Liêm Trinh': 'V Đ V H M H V Đ V H M H',
    'Thiên Phủ': 'M B M B V Đ M Đ M B V Đ',
    'Thái Âm': 'V Đ H H H H H Đ V M M M',
    'Tham Lang': 'H M Đ H M H H M Đ H M H',
    'Cự Môn': 'V H V M H H V H Đ M H Đ',
    'Thiên Tướng': 'V Đ M H V Đ V Đ M H V Đ',
    'Thiên Lương': 'V Đ V V M H M Đ V H M H',
    'Thất Sát': 'M Đ M H H V M Đ M H H V',
    'Phá Quân': 'M V H H Đ H M V H H Đ H',
    // Sát tinh: Đắc địa / Hãm địa.
    'Kình Dương': 'H Đ H H Đ H H Đ H H Đ H',
    'Đà La': 'H Đ H H Đ H H Đ H H Đ H',
    'Hỏa Tinh': 'H H Đ Đ Đ Đ Đ H H H H H',
    'Linh Tinh': 'H H Đ Đ Đ Đ Đ H H H H H',
    'Địa Không': 'H H Đ H H Đ H H Đ H H Đ',
    'Địa Kiếp': 'H H Đ H H Đ H H Đ H H Đ',
  };
  Object.keys(BRIGHT).forEach((k) => { BRIGHT[k] = BRIGHT[k].split(' '); });
  const BRIGHT_INFO = {
    M: { name: 'Miếu', pts: 2, text: 'sáng nhất, phát huy trọn vẹn' },
    V: { name: 'Vượng', pts: 1.5, text: 'rất sáng, nhiều mặt tốt' },
    'Đ': { name: 'Đắc', pts: 1, text: 'sáng vừa, tốt nhiều hơn xấu' },
    B: { name: 'Bình', pts: 0, text: 'bình hòa, tốt xấu tùy sao hội' },
    H: { name: 'Hãm', pts: -1.5, text: 'mờ, nhược điểm dễ lộ' },
  };
  function bright(star, z) {
    const row = BRIGHT[star];
    if (!row) return null;
    const k = row[mod(z, 12)];
    return Object.assign({ k: k }, BRIGHT_INFO[k]);
  }

  // ---------- Phụ tinh thêm ----------
  const THIEN_QUAN = [7, 4, 5, 2, 3, 9, 11, 9, 10, 6];
  const THIEN_PHUC = [9, 8, 0, 11, 3, 2, 6, 5, 6, 5];
  const LUU_HA = [9, 10, 7, 8, 5, 6, 4, 3, 11, 2];
  const THIEN_TRU = [5, 6, 0, 5, 6, 8, 2, 6, 9, 10];
  const HOA_CAI = [4, 1, 10, 7];   // theo nhóm tam hợp (chi % 4): Thân Tý Thìn, Tỵ Dậu Sửu, Dần Ngọ Tuất, Hợi Mão Mùi
  const KIEP_SAT = [5, 2, 11, 8];
  const EXTRA_GOOD = ['Thiên Quan', 'Thiên Phúc', 'Thiên Trù', 'Quốc Ấn', 'Đường Phù', 'Văn Tinh', 'Thiên Giải', 'Địa Giải', 'Giải Thần',
    'Thiên Tài', 'Thiên Thọ', 'Ân Quang', 'Thiên Quý', 'Thai Phụ', 'Phong Cáo', 'Thiên Đức', 'Nguyệt Đức', 'Thiên Y'];
  const EXTRA_BAD = ['Lưu Hà', 'Thiên La', 'Địa Võng', 'Thiên Không', 'Kiếp Sát', 'Phá Toái', 'Thiên Thương', 'Thiên Sứ'];
  const EXTRA_Y = {
    'Thiên Quan': 'quý nhân nơi công quyền, được cất nhắc, có lòng tín ngưỡng',
    'Thiên Phúc': 'phúc tinh, hay gặp may, giải bớt tai ách',
    'Thiên Trù': 'có lộc ăn uống, hợp nghề ẩm thực, đời ít thiếu thốn',
    'Quốc Ấn': 'ấn tín, chức quyền, được tin giao việc lớn',
    'Đường Phù': 'nhà cửa khang trang, có danh phận',
    'Văn Tinh': 'văn chương, thi cử, học hành sáng dạ',
    'Thiên Giải': 'giải thần, gặp khó có lối thoát',
    'Địa Giải': 'giải bớt rắc rối đất đai, giấy tờ',
    'Giải Thần': 'hóa giải tai ương, kiện tụng',
    'Thiên Tài': 'tài năng riêng, khéo léo, được việc',
    'Thiên Thọ': 'sống thọ, điềm đạm, nhân hậu',
    'Ân Quang': 'được ơn người trên, quý nhân nâng đỡ',
    'Thiên Quý': 'được kính trọng, gặp người giúp đúng lúc',
    'Thai Phụ': 'danh dự, thường đi cùng chức vị',
    'Phong Cáo': 'được khen thưởng, có tiếng tốt',
    'Thiên Đức': 'đức độ, giải hung, hay giúp người',
    'Nguyệt Đức': 'hiền lành, giải hung, nhất là cho nữ',
    'Thiên Y': 'thầy thuốc, hiểu biết về sức khỏe, mau lành bệnh',
    'Lưu Hà': 'cẩn thận sông nước, đi lại, máu huyết',
    'Thiên La': 'lưới trời, việc hay bị bó buộc, chậm trễ',
    'Địa Võng': 'lưới đất, dễ vướng thủ tục, ràng buộc',
    'Thiên Không': 'hư không, kế hoạch dễ hụt, tránh khoe khoang',
    'Kiếp Sát': 'tai bay vạ gió, cẩn thận tài sản',
    'Phá Toái': 'hao tán, đồ đạc hay hỏng, việc dễ vỡ',
    'Thiên Thương': 'hao tổn ở bạn bè, người làm (đóng ở Nô Bộc)',
    'Thiên Sứ': 'lo âu về sức khỏe, nên khám định kỳ (đóng ở Tật Ách)',
    'Hoa Cái': 'thanh cao, thích nghệ thuật, tôn giáo, có lúc cô độc',
    'Đẩu Quân': 'nghiêm khắc, giữ nguyên tắc, nắm tháng hạn',
  };

  // Lá số đầy đủ: chartPro + phụ tinh thêm + độ sáng. opts như chartPro ({ nowMs, year }).
  function chartFull(birth, opts) {
    const cp = P.chartPro(birth, opts);
    if (!cp) return null;
    const yc = cp.year, h = cp.birth.hour, m = cp.lunar.month, dd = cp.lunar.day;
    const S = Object.assign({}, cp.stars);
    const X = {};
    const g = yc.chi % 4;
    const loc = S['Lộc Tồn'];
    X['Thiên Quan'] = THIEN_QUAN[yc.can];
    X['Thiên Phúc'] = THIEN_PHUC[yc.can];
    X['Lưu Hà'] = LUU_HA[yc.can];
    X['Thiên Trù'] = THIEN_TRU[yc.can];
    X['Quốc Ấn'] = mod(loc + 8, 12);
    X['Đường Phù'] = mod(loc - 7, 12);
    X['Văn Tinh'] = mod(loc + 3, 12);
    X['Thiên Giải'] = mod(8 + m - 1, 12);
    X['Địa Giải'] = mod(7 + m - 1, 12);
    X['Giải Thần'] = S['Phượng Các'];
    X['Thiên Tài'] = mod(cp.menh + yc.chi, 12);
    X['Thiên Thọ'] = mod(cp.than + yc.chi, 12);
    X['Thiên Thương'] = cp.palaceOf('Nô Bộc');
    X['Thiên Sứ'] = cp.palaceOf('Tật Ách');
    X['Thiên La'] = 4; X['Địa Võng'] = 10;
    X['Thiên Không'] = mod(yc.chi + 1, 12);
    X['Thiên Y'] = S['Thiên Diêu'];
    X['Ân Quang'] = mod(S['Văn Xương'] + dd - 2, 12);
    X['Thiên Quý'] = mod(S['Văn Khúc'] - dd + 2, 12);
    X['Hoa Cái'] = HOA_CAI[g];
    X['Kiếp Sát'] = KIEP_SAT[g];
    X['Phá Toái'] = [5, 1, 9][yc.chi % 3];
    X['Đẩu Quân'] = mod(yc.chi - (m - 1) + h, 12);
    X['Thai Phụ'] = mod(S['Văn Khúc'] + 2, 12);
    X['Phong Cáo'] = mod(S['Văn Khúc'] - 2, 12);
    X['Thiên Đức'] = mod(9 + yc.chi, 12);
    X['Nguyệt Đức'] = mod(5 + yc.chi, 12);
    const palaces = cp.palaces.map(function (p) {
      const z = p.chi;
      const main = p.main.map((s) => Object.assign({}, s, { bright: bright(s.name, z) }));
      const minor = p.minor.map((s) => Object.assign({}, s, { bright: bright(s.name, z) }));
      Object.keys(X).filter((s) => X[s] === z).forEach(function (s) {
        minor.push({ name: s, hoa: '', tone: EXTRA_GOOD.indexOf(s) >= 0 ? 'good' : EXTRA_BAD.indexOf(s) >= 0 ? 'bad' : '', extra: true, bright: null });
      });
      return Object.assign({}, p, { main: main, minor: minor });
    });
    return Object.assign({}, cp, { stars: Object.assign(S, X), extra: X, palaces: palaces });
  }

  // ---------- Luận giải ----------
  // Chính tinh thủ Mệnh: [khi sáng (Miếu/Vượng/Đắc), khi Bình, khi Hãm].
  const MAIN_DEEP = {
    'Tử Vi': ['Tử Vi sáng thủ Mệnh: phong thái đường hoàng, có uy với người xung quanh, dễ được giao việc quản lý; càng gặp Tả Hữu, Khôi Việt càng quý.',
      'Tử Vi bình hòa: tự trọng cao, muốn làm chủ nhưng cần có người giúp mới nên việc lớn.',
      'Tử Vi kém sáng: hay tự ái, cô độc trên cao, cần học cách lắng nghe.'],
    'Thiên Cơ': ['Thiên Cơ sáng thủ Mệnh: đầu óc nhanh nhạy, giỏi lập kế hoạch, khéo tay, hợp nghề kỹ thuật, tham mưu.',
      'Thiên Cơ bình hòa: thông minh, nhiều ý tưởng, nên chọn một hướng đi để khỏi phân tán.',
      'Thiên Cơ hãm: hay lo nghĩ, đổi ý thường xuyên, dễ mất ngủ; nên làm việc có quy trình rõ ràng.'],
    'Thái Dương': ['Thái Dương sáng thủ Mệnh: rộng rãi, thẳng thắn, ham giúp người, có danh tiếng; sinh ban ngày càng tốt.',
      'Thái Dương bình hòa: tốt bụng nhưng phải tự gây dựng tiếng tăm.',
      'Thái Dương hãm: vất vả vì người khác, ít được ghi nhận; giữ gìn mắt và đầu, sinh ban đêm thì đỡ hơn.'],
    'Vũ Khúc': ['Vũ Khúc sáng thủ Mệnh: cương quyết, thực tế, có tài kiếm tiền và quản lý tài chính, càng về trung niên càng vững.',
      'Vũ Khúc bình hòa: chăm chỉ, giỏi tính toán, cần mềm mỏng hơn trong quan hệ.',
      'Vũ Khúc hãm: tiền bạc lên xuống, tính khô khan, dễ cô đơn; nên tránh liều lĩnh tài chính.'],
    'Thiên Đồng': ['Thiên Đồng sáng thủ Mệnh: hiền hòa, lạc quan, được nhiều người quý; đời có phúc, càng về sau càng an nhàn.',
      'Thiên Đồng bình hòa: dễ chịu, thích an ổn, cần thêm động lực để bứt phá.',
      'Thiên Đồng hãm: thiếu quyết đoán, dễ an phận hoặc đổi nghề nhiều lần; nên đặt mục tiêu cụ thể.'],
    'Liêm Trinh': ['Liêm Trinh sáng thủ Mệnh: nguyên tắc, liêm chính, có khả năng tổ chức, hợp pháp luật, kỹ thuật, quân đội.',
      'Liêm Trinh bình hòa: cá tính mạnh, cần giữ cân bằng giữa lý trí và cảm xúc.',
      'Liêm Trinh hãm: nóng nảy, dễ vướng thị phi, tình cảm sóng gió; nên tránh việc mập mờ.'],
    'Thiên Phủ': ['Thiên Phủ sáng thủ Mệnh: điềm đạm, chu đáo, giỏi giữ của và quản lý; đời ít thiếu thốn.',
      'Thiên Phủ bình hòa: cẩn thận, biết lo xa, hợp công việc ổn định.',
      'Thiên Phủ kém: hay giữ ý, bảo thủ; cần cởi mở hơn để có cơ hội.'],
    'Thái Âm': ['Thái Âm sáng thủ Mệnh: dịu dàng, tinh tế, giàu tình cảm, giỏi tích lũy, có duyên với nhà đất; sinh ban đêm càng tốt.',
      'Thái Âm bình hòa: kín đáo, chăm lo gia đình, tiền bạc đều đặn.',
      'Thái Âm hãm: hay buồn, dễ thay đổi tâm trạng, tiền vào ra thất thường; nên giữ kế hoạch chi tiêu.'],
    'Tham Lang': ['Tham Lang sáng thủ Mệnh: đa tài, giao thiệp rộng, có duyên kinh doanh, càng va chạm càng giàu kinh nghiệm.',
      'Tham Lang bình hòa: nhiều sở thích, cần tập trung để thành việc.',
      'Tham Lang hãm: ham vui, dễ sa đà, tham nhiều việc một lúc; nên đặt giới hạn cho mình.'],
    'Cự Môn': ['Cự Môn sáng thủ Mệnh: ăn nói sắc sảo, lý lẽ chặt chẽ, hợp luật, giảng dạy, truyền thông.',
      'Cự Môn bình hòa: giỏi phân tích nhưng hay nghi ngờ; nói nhẹ để tránh hiểu lầm.',
      'Cự Môn hãm: dễ khẩu thiệt, thị phi, đời phải tự lực nhiều; giữ lời ăn tiếng nói.'],
    'Thiên Tướng': ['Thiên Tướng sáng thủ Mệnh: chính trực, trọng nghĩa, thích giúp người yếu, có khiếu thẩm mỹ, hợp vai phụ tá, quản lý.',
      'Thiên Tướng bình hòa: tốt bụng, đáng tin, cần chủ động hơn.',
      'Thiên Tướng hãm: dễ bị lợi dụng lòng tốt; chọn bạn mà chơi.'],
    'Thiên Lương': ['Thiên Lương sáng thủ Mệnh: nhân hậu, chín chắn, như người thầy; gặp nạn hay có người cứu, hợp y tế, giáo dục.',
      'Thiên Lương bình hòa: thích lo cho người, cẩn trọng, hơi khó tính.',
      'Thiên Lương hãm: hay can thiệp việc người, đời phiêu bạt; nên học cách buông.'],
    'Thất Sát': ['Thất Sát sáng thủ Mệnh: dũng mãnh, quyết đoán, dám nghĩ dám làm, hợp khởi nghiệp, cạnh tranh; thành công thường đến sau thử thách.',
      'Thất Sát bình hòa: mạnh mẽ nhưng nóng vội, cần kế hoạch dài hơi.',
      'Thất Sát hãm: liều lĩnh, đời nhiều thăng trầm; cẩn thận tai nạn, tránh quyết định lúc nóng giận.'],
    'Phá Quân': ['Phá Quân sáng thủ Mệnh: thích đổi mới, phá vỡ lối mòn, hợp tiên phong, cải tổ; càng biến động càng có cơ hội.',
      'Phá Quân bình hòa: không chịu gò bó, cần kỷ luật để giữ thành quả.',
      'Phá Quân hãm: hao tán, khó giữ của, quan hệ hay đổ vỡ; nên làm chắc từng bước.'],
  };
  const deepOf = (s, b) => { const d = MAIN_DEEP[s]; if (!d) return ''; return !b || b.k === 'B' ? d[1] : b.k === 'H' ? d[2] : d[0]; };

  const DAI_VAN_Y = {
    'Mệnh': 'vận về chính mình: tự lập, định hướng đời',
    'Phụ Mẫu': 'vận về cha mẹ, học hành, giấy tờ',
    'Phúc Đức': 'vận phúc phần, đời sống tinh thần, họ hàng',
    'Điền Trạch': 'vận nhà cửa, đất đai, tích sản',
    'Quan Lộc': 'vận sự nghiệp, công danh',
    'Nô Bộc': 'vận bạn bè, cộng sự, người dưới quyền',
    'Thiên Di': 'vận đi xa, giao thiệp, cơ hội bên ngoài',
    'Tật Ách': 'vận sức khỏe, cần giữ gìn',
    'Tài Bạch': 'vận tiền bạc, kinh doanh',
    'Tử Tức': 'vận con cái, tạo dựng sản phẩm',
    'Phu Thê': 'vận hôn nhân, người bạn đời',
    'Huynh Đệ': 'vận anh em, bạn đồng trang lứa',
  };

  // Lá số bỏ phụ tinh thêm: để luận giải / điểm của tuviPro giữ đúng thang cũ (phụ tinh thêm cộng riêng ở palaceScore).
  const baseOf = (cf) => Object.assign({}, cf, { palaces: cf.palaces.map((p) => Object.assign({}, p, { minor: p.minor.filter((s) => !s.extra) })) });

  // Điểm một cung: điểm luận giải của tuviPro + độ sáng chính tinh + phụ tinh thêm.
  function palaceScore(cf, ip, z) {
    const p = cf.palaces[z];
    let stars = p.main, borrowed = false;
    if (!stars.length) { stars = cf.palaces[mod(z + 6, 12)].main.map((s) => Object.assign({}, s, { bright: bright(s.name, mod(z + 6, 12)) })); borrowed = true; }
    const b = stars.reduce((t, s) => t + (s.bright ? s.bright.pts : 0), 0) * (borrowed ? 0.5 : 1);
    const ex = p.minor.filter((s) => s.extra).reduce((t, s) => t + (s.tone === 'good' ? 0.5 : s.tone === 'bad' ? -0.5 : 0), 0);
    return ip.score + b + ex;
  }

  // Luận giải đầy đủ của lá số đầy đủ (cf = chartFull).
  function reading(cf) {
    if (!cf) return null;
    const it = P.interpret(baseOf(cf));
    const pats = P.patterns(cf);
    const M = cf.menh;
    const mp = cf.palaces[M];
    const menhMain = mp.main.length ? mp.main : cf.palaces[mod(M + 6, 12)].main.map((s) => Object.assign({}, s, { bright: bright(s.name, M) }));
    const overview = [];
    overview.push('Tuổi ' + cf.year.name + ', ' + cf.yinYang.toLowerCase() + ', bản mệnh ' + cf.napAm.name + ' (' + (P.NAP_AM_Y[cf.napAm.name] || cf.napAm.element) + '), ' + cf.cuc.name + '.');
    overview.push('Mệnh an tại ' + CHI[M] + (mp.main.length ? ', có ' + mp.main.map((s) => s.name + (s.bright ? ' (' + s.bright.name + ')' : '')).join(', ') + ' thủ Mệnh.' :
      ', vô chính diệu, mượn sao cung Thiên Di: ' + menhMain.map((s) => s.name).join(', ') + '.'));
    menhMain.forEach(function (s) { const t = deepOf(s.name, mp.main.length ? s.bright : bright(s.name, M)); if (t) overview.push(t); });
    overview.push('Thân an tại ' + CHI[cf.than] + ' (cung ' + cf.thanCung + '). Mệnh chủ ' + cf.menhChu + ', Thân chủ ' + cf.thanChu + '.');
    const it2 = it.summary.slice();
    const scored = it.palaces.map((ip) => ({ chi: ip.chi, name: ip.name, score: Math.round(palaceScore(cf, ip, ip.chi) * 10) / 10 }));
    const ranked = scored.slice().sort((a, b) => b.score - a.score);
    const daiVan = cf.palaces.map((p) => ({ chi: p.chi, cung: p.name, from: p.daiVan, to: p.daiVan + 9, score: scored[p.chi].score, now: p.daiNow }))
      .sort((a, b) => a.from - b.from)
      .map((d) => Object.assign(d, { tone: d.score >= 2 ? 'good' : d.score <= -1.5 ? 'bad' : 'mid', theme: DAI_VAN_Y[d.cung], year: cf.lunar.year + d.from - 1 }));
    const life = daiVan.filter((d) => d.from <= 85);
    const best = life.slice().sort((a, b) => b.score - a.score)[0];
    const worst = life.slice().sort((a, b) => a.score - b.score)[0];
    const palaces = it.palaces.map(function (ip) {
      const p = cf.palaces[ip.chi];
      const lines = ip.lines.slice();
      p.main.forEach((s) => { if (s.bright) lines.unshift(s.name + ' ' + s.bright.name.toLowerCase() + ' địa: ' + s.bright.text + '.'); });
      p.minor.filter((s) => s.bright && s.tone === 'bad').forEach((s) => lines.push(s.name + (s.bright.k === 'Đ' ? ' đắc địa: bớt hung, hóa thành sức bật.' : ' hãm địa: tính hung rõ, nên cẩn trọng.')));
      const ex = p.minor.filter((s) => s.extra && EXTRA_Y[s.name]);
      if (ex.length) lines.push('Sao khác: ' + ex.map((s) => s.name + ' (' + EXTRA_Y[s.name] + ')').join('; ') + '.');
      const sc = scored[ip.chi].score;
      return Object.assign({}, ip, { lines: lines, score: sc, tone: sc >= 2 ? 'good' : sc <= -1.5 ? 'bad' : 'mid' });
    });
    return {
      overview: overview, summary: it2, patterns: pats, palaces: palaces,
      strong: ranked.slice(0, 3), weak: ranked.slice(-3).reverse(), daiVan: daiVan, best: best, worst: worst,
    };
  }

  // ---------- Tử vi trọn đời (theo năm sinh âm lịch + giới tính) ----------
  const CHI_TRAIT = [
    'Tuổi Tý lanh lợi, nhạy bén, biết tích cóp, giỏi nắm bắt cơ hội; đôi khi hay lo xa và tính toán kỹ quá.',
    'Tuổi Sửu cần cù, kiên nhẫn, đáng tin, làm việc chắc chắn; hơi bảo thủ, ít nói ra cảm xúc.',
    'Tuổi Dần mạnh mẽ, dũng cảm, thích dẫn đầu, trọng danh dự; dễ nóng vội và không thích bị ràng buộc.',
    'Tuổi Mão hiền hòa, tinh tế, khéo léo trong giao tiếp, yêu cái đẹp; hay ngại va chạm.',
    'Tuổi Thìn tự tin, nhiều hoài bão, có sức hút, dám làm việc lớn; đôi khi cầu toàn và cao ngạo.',
    'Tuổi Tỵ sâu sắc, thông minh, bình tĩnh, có trực giác tốt; kín đáo, khó đoán.',
    'Tuổi Ngọ năng động, nhiệt tình, thích tự do, giỏi giao tiếp; dễ chán và hay nóng.',
    'Tuổi Mùi ôn hòa, giàu lòng trắc ẩn, có khiếu nghệ thuật, chăm lo gia đình; hay do dự.',
    'Tuổi Thân lanh lẹ, đa tài, linh hoạt, hài hước; dễ thay đổi, cần kiên trì hơn.',
    'Tuổi Dậu chăm chỉ, ngăn nắp, thẳng thắn, có óc tổ chức; đôi khi khắt khe, hay bắt bẻ.',
    'Tuổi Tuất trung thành, chính trực, có trách nhiệm, sống vì người thân; hay lo âu.',
    'Tuổi Hợi chân thành, rộng lượng, lạc quan, biết hưởng thụ; dễ tin người.',
  ];
  const CAN_TRAIT = [
    'Can Giáp (Mộc dương): ngay thẳng, có chí tiến thủ, thích làm người mở đường.',
    'Can Ất (Mộc âm): mềm mỏng, khéo thích nghi, bền bỉ như cây leo.',
    'Can Bính (Hỏa dương): sôi nổi, hào phóng, tỏa sáng nơi đông người.',
    'Can Đinh (Hỏa âm): ấm áp, tinh tế, chu đáo, giữ lửa cho người thân.',
    'Can Mậu (Thổ dương): vững vàng, đáng tin, bao dung, đôi khi chậm đổi mới.',
    'Can Kỷ (Thổ âm): chịu khó, thực tế, biết vun vén, giỏi chăm sóc.',
    'Can Canh (Kim dương): cứng rắn, quyết đoán, trọng nghĩa khí.',
    'Can Tân (Kim âm): tinh tế, tự trọng, thích sự chỉn chu.',
    'Can Nhâm (Thủy dương): phóng khoáng, nhiều ý tưởng, thích đi đây đó.',
    'Can Quý (Thủy âm): thông minh, kín đáo, giàu trực giác.',
  ];
  const EL_AREA = {
    Kim: {
      work: 'Mệnh Kim hợp công việc cần kỷ luật và độ chính xác: tài chính, ngân hàng, cơ khí, pháp lý, quản lý. Làm việc có nguyên tắc rõ thì phát huy tốt.',
      money: 'Tiền bạc đến nhờ sự chặt chẽ và tính toán; giữ tiền khá. Nên tránh cho vay nể nang, đầu tư theo cảm tính.',
      love: 'Trong tình cảm thẳng thắn, chung thủy nhưng ít lời ngọt; người bạn đời hợp là người kiên nhẫn, hiểu ý.',
      health: 'Chú ý đường hô hấp, phổi, da; giữ thói quen vận động ngoài trời và hít thở sâu.',
    },
    Mộc: {
      work: 'Mệnh Mộc hợp công việc phát triển, sáng tạo, giáo dục, y dược, nông lâm, thiết kế. Có môi trường được học hỏi thì tiến nhanh.',
      money: 'Tiền đến đều theo sự phát triển của công việc; hợp tích lũy dài hạn. Tránh dàn trải nhiều việc một lúc.',
      love: 'Giàu tình cảm, quan tâm người thân, hay hy sinh; hợp người biết lắng nghe và cùng chí hướng.',
      health: 'Chú ý gan, mật, gân cốt; ngủ đủ giấc, hạn chế rượu bia và căng thẳng kéo dài.',
    },
    Thủy: {
      work: 'Mệnh Thủy hợp công việc giao tiếp, thương mại, vận tải, truyền thông, du lịch, tư vấn. Linh hoạt, thích nghi nhanh với thay đổi.',
      money: 'Tiền vào ra như nước: kiếm được nhưng dễ tiêu. Nên có quỹ dự phòng và kế hoạch chi tiêu cố định.',
      love: 'Tinh tế, lãng mạn, hiểu lòng người; cần sự ổn định để không đổi thay theo cảm xúc.',
      health: 'Chú ý thận, đường tiết niệu, hệ nội tiết; uống đủ nước, giữ ấm khi trời lạnh.',
    },
    Hỏa: {
      work: 'Mệnh Hỏa hợp công việc cần nhiệt huyết và sức lan tỏa: kinh doanh, quảng cáo, nghệ thuật, công nghệ, năng lượng, lãnh đạo nhóm.',
      money: 'Tiền đến nhanh nhờ sự nhiệt tình, nhưng cũng dễ chi mạnh tay. Chọn đầu tư có kỷ luật, tránh quyết định lúc hưng phấn.',
      love: 'Nồng nhiệt, chân thành, thích được quan tâm; cần học cách kiềm chế nóng giận để giữ hòa khí.',
      health: 'Chú ý tim mạch, huyết áp, mắt; giữ tinh thần thư thái, tránh thức khuya.',
    },
    Thổ: {
      work: 'Mệnh Thổ hợp công việc ổn định, xây dựng, bất động sản, hành chính, nông nghiệp, quản lý tài sản. Chậm mà chắc, càng lâu càng có uy tín.',
      money: 'Giỏi giữ của, tiền tích lũy từ từ; hợp nhà đất và tài sản thật. Đừng quá dè dặt mà lỡ cơ hội.',
      love: 'Chung thủy, đáng tin, coi trọng gia đình; nên bày tỏ tình cảm nhiều hơn.',
      health: 'Chú ý dạ dày, tiêu hóa, cân nặng; ăn uống điều độ, đúng giờ.',
    },
  };
  const SAO_TONE_PTS = { good: 8, mid: 0, bad: -10 };
  // Quan hệ chi năm xem với chi tuổi (Thái Tuế).
  const HINH = [[0, 3], [2, 5], [5, 8], [8, 2], [1, 10], [10, 7], [7, 1]];
  const LUC_PHA = { 0: 9, 9: 0, 1: 4, 4: 1, 2: 11, 11: 2, 3: 6, 6: 3, 5: 8, 8: 5, 7: 10, 10: 7 };
  function thaiTue(birthChi, yearChi) {
    const out = [];
    if (birthChi === yearChi) out.push({ id: 'truc', name: 'Trực Thái Tuế', text: 'năm tuổi, nhiều biến động; làm chậm mà chắc, tránh việc quá sức.' });
    if (mod(birthChi - yearChi, 12) === 6) out.push({ id: 'xung', name: 'Xung Thái Tuế', text: 'dễ thay đổi nơi ở, công việc; tránh mạo hiểm lớn.' });
    if (HINH.some((x) => x[0] === yearChi && x[1] === birthChi || x[1] === yearChi && x[0] === birthChi) || (birthChi === yearChi && [4, 6, 9, 11].indexOf(birthChi) >= 0))
      out.push({ id: 'hinh', name: 'Hình Thái Tuế', text: 'dễ vướng giấy tờ, va chạm; giữ lời ăn tiếng nói.' });
    if (mod(birthChi + yearChi, 12) === 7) out.push({ id: 'hai', name: 'Hại Thái Tuế', text: 'đề phòng tiểu nhân, giữ kín kế hoạch.' });
    if (LUC_PHA[birthChi] === yearChi) out.push({ id: 'pha', name: 'Phá Thái Tuế', text: 'việc dễ dở dang, nên làm từng phần.' });
    return out;
  }
  const TAM_TAI = { 0: [2, 3, 4], 1: [11, 0, 1], 2: [8, 9, 10], 3: [5, 6, 7] }; // theo nhóm chi % 4
  const CUU_M = ['Mộc Đức', 'La Hầu', 'Thổ Tú', 'Thủy Diệu', 'Thái Bạch', 'Thái Dương', 'Vân Hán', 'Kế Đô', 'Thái Âm'];
  const CUU_F = ['Thủy Diệu', 'Kế Đô', 'Vân Hán', 'Mộc Đức', 'Thái Âm', 'Thổ Tú', 'La Hầu', 'Thái Dương', 'Thái Bạch'];
  const SAO_INFO = {
    'La Hầu': { tone: 'bad', text: 'Khẩu thiệt tinh: dễ thị phi, giấy tờ, kiện tụng, nam giới kỵ hơn; tháng Giêng và tháng Bảy cần giữ mình.', area: { work: -2, money: -1, love: -1, health: -1 } },
    'Kế Đô': { tone: 'bad', text: 'Hung tinh: dễ buồn phiền, ám muội, hao tài, nữ giới kỵ hơn; tháng Ba và tháng Chín cẩn trọng.', area: { work: -1, money: -2, love: -2, health: -1 } },
    'Thái Bạch': { tone: 'bad', text: 'Hao tài tinh: tiền bạc dễ hao, tiểu nhân quấy phá; tháng Năm nên kiệm lời, hạn chế vay mượn.', area: { work: -1, money: -3, love: 0, health: -1 } },
    'Thổ Tú': { tone: 'mid', text: 'Sao trung bình: tiểu nhân, xuất hành không thuận, gia đạo có chuyện phiền; tháng Tư và tháng Tám cẩn trọng.', area: { work: -1, money: 0, love: -1, health: 0 } },
    'Vân Hán': { tone: 'mid', text: 'Sao trung bình: nóng nảy, dễ va chạm, thưa kiện; nam kỵ tháng Hai và tháng Tám.', area: { work: 0, money: 0, love: -1, health: -1 } },
    'Thủy Diệu': { tone: 'good', text: 'Phúc lộc tinh: tài lộc, đi xa có lợi, nữ giới cần giữ lời nói; tránh sông nước tháng Tư, tháng Tám.', area: { work: 1, money: 2, love: 1, health: 0 } },
    'Thái Dương': { tone: 'good', text: 'Sao tốt: công danh hanh thông, có người giúp, nam giới càng tốt; tháng Sáu và tháng Mười rất thuận.', area: { work: 3, money: 1, love: 1, health: 1 } },
    'Thái Âm': { tone: 'good', text: 'Sao tốt: tiền bạc, danh vọng, hợp nữ giới; tháng Chín vượng nhất, nữ chú ý sức khỏe tháng Mười.', area: { work: 1, money: 2, love: 2, health: 0 } },
    'Mộc Đức': { tone: 'good', text: 'Phúc tinh: gia đạo yên vui, có tin mừng; tháng Mười và tháng Chạp tốt, nữ chú ý máu huyết.', area: { work: 1, money: 1, love: 2, health: 1 } },
  };
  function saoOf(tuoi, male) { return (male ? CUU_M : CUU_F)[mod(tuoi, 9)]; }
  // Cúng sao giải hạn (theo bảng phổ biến; mỗi vùng có thể khác).
  const CUNG_SAO = {
    'La Hầu': { day: 8, hour: '21–23 giờ', candles: 9, dir: 'Chính Bắc', color: 'vàng', title: 'Thiên Cung Thần Thủ La Hầu Tinh Quân' },
    'Thổ Tú': { day: 19, hour: '21–23 giờ', candles: 5, dir: 'Chính Tây', color: 'vàng', title: 'Trung Ương Mậu Kỷ Thổ Đức Tinh Quân' },
    'Thủy Diệu': { day: 21, hour: '19–21 giờ', candles: 7, dir: 'Chính Bắc', color: 'đen', title: 'Bắc Phương Nhâm Quý Thủy Đức Tinh Quân' },
    'Thái Bạch': { day: 15, hour: '19–21 giờ', candles: 8, dir: 'Chính Tây', color: 'trắng', title: 'Tây Phương Canh Tân Kim Đức Thái Bạch Tinh Quân' },
    'Thái Dương': { day: 27, hour: '9–11 giờ', candles: 12, dir: 'Chính Đông', color: 'vàng', title: 'Nhật Cung Thái Dương Thiên Tử Tinh Quân' },
    'Vân Hán': { day: 29, hour: '19–21 giờ', candles: 15, dir: 'Chính Nam', color: 'đỏ', title: 'Nam Phương Bính Đinh Hỏa Đức Tinh Quân' },
    'Kế Đô': { day: 18, hour: '21–23 giờ', candles: 21, dir: 'Chính Tây', color: 'vàng', title: 'Thiên Vĩ Cung Phân Kế Đô Tinh Quân' },
    'Thái Âm': { day: 26, hour: '19–21 giờ', candles: 7, dir: 'Chính Tây', color: 'vàng', title: 'Nguyệt Cung Thái Âm Hoàng Hậu Tinh Quân' },
    'Mộc Đức': { day: 25, hour: '19–21 giờ', candles: 20, dir: 'Chính Đông', color: 'xanh', title: 'Đông Phương Giáp Ất Mộc Đức Tinh Quân' },
  };
  const isKimLau = (tuoi) => [1, 3, 6, 8].indexOf(mod(tuoi, 9)) >= 0;
  const KIM_LAU = ['', 'Kim Lâu Thân (hại bản thân)', '', 'Kim Lâu Thê (hại vợ / chồng)', '', '', 'Kim Lâu Tử (hại con)', '', 'Kim Lâu Lục súc (hại vật nuôi, tài sản)'];

  // Một năm của một tuổi (chỉ theo năm sinh): sao, Thái Tuế, Tam tai, Kim Lâu, Hoang Ốc, nạp âm năm, can năm. Điểm 10–95.
  function yearBasic(lunarYear, male, year) {
    const by = T.yearCanChi(lunarYear), vy = T.yearCanChi(year);
    const tuoi = year - lunarYear + 1;
    const sao = saoOf(tuoi, male);
    const si = SAO_INFO[sao];
    const tt = thaiTue(by.chi, vy.chi);
    const tamIdx = TAM_TAI[by.chi % 4].indexOf(vy.chi);
    const me = T.napAm(by.can, by.chi), ye = T.napAm(vy.can, vy.chi);
    const elRel = T.relation(me.element, ye.element); // mệnh nhìn sang năm
    const elPts = { 'duoc-sinh': 8, hoa: 3, khac: -2, sinh: -3, 'bi-khac': -8 }[elRel];
    const canHop = mod(by.can - vy.can, 10) === 5, canXung = Math.abs(by.can - vy.can) === 6 && Math.min(by.can, vy.can) < 4;
    const score = clamp(Math.round(55 + SAO_TONE_PTS[si.tone] + elPts - (tamIdx >= 0 ? 7 : 0) - tt.length * 5 + (canHop ? 4 : 0) - (canXung ? 3 : 0)), 10, 95);
    return {
      year: year, name: T.canChiName(vy.can, vy.chi), tuoi: tuoi, sao: sao, saoTone: si.tone, saoText: si.text,
      thaiTue: tt, tamTai: tamIdx >= 0 ? ['năm đầu', 'năm giữa', 'năm cuối'][tamIdx] : '',
      kimLau: isKimLau(tuoi), kimLauName: isKimLau(tuoi) ? KIM_LAU[mod(tuoi, 9)] : '', hoangOc: P.hoangOc(tuoi),
      napAmYear: ye, elRel: elRel, canHop: canHop, canXung: canXung, score: score, tone: toneOf(score),
    };
  }
  const EL_REL_TEXT = {
    'duoc-sinh': (y, m) => 'Năm ' + y + ' sinh cho mệnh ' + m + ': được trợ lực, việc dễ thuận.',
    hoa: (y, m) => 'Năm ' + y + ' cùng hành với mệnh ' + m + ': bình ổn, hòa hợp.',
    khac: (y, m) => 'Mệnh ' + m + ' khắc hành năm ' + y + ': làm chủ được việc nhưng tốn sức.',
    sinh: (y, m) => 'Mệnh ' + m + ' sinh cho hành năm ' + y + ': hay phải lo cho người, hao sức.',
    'bi-khac': (y, m) => 'Hành năm ' + y + ' khắc mệnh ' + m + ': gặp áp lực, nên giữ thế thủ.',
  };

  // Năm sinh dương lịch có thể khác năm âm lịch (sinh trước Tết thì thuộc năm âm trước). Ngày giữa năm luôn thuộc đúng năm âm cùng số.
  const midBirth = (lunarYear, male) => ({ y: lunarYear, m: 7, d: 1, hour: 6, male: male !== false });

  function lifetime(lunarYear, male, opts) {
    if (!(lunarYear >= 1900 && lunarYear <= 2100)) return null;
    opts = opts || {};
    male = male !== false;
    const a = P.age(midBirth(lunarYear, male), { year: opts.year });
    if (!a) return null;
    const yc = T.yearCanChi(lunarYear);
    const el = a.element;
    const nowYear = opts.year || a.view.year;
    const ages = [];
    for (let t = 1; t <= 90; t++) ages.push(yearBasic(lunarYear, male, lunarYear + t - 1));
    const mean = ages.reduce((t, r) => t + r.score, 0) / ages.length;
    const stages = [[1, 17, 'Tuổi nhỏ (1–17)'], [18, 29, 'Lập nghiệp (18–29)'], [30, 44, 'Trung niên đầu (30–44)'], [45, 59, 'Trung niên (45–59)'], [60, 74, 'Hậu vận (60–74)'], [75, 90, 'Tuổi già (75–90)']]
      .map(function (s) {
        const rows = ages.slice(s[0] - 1, s[1]);
        const avg = rows.reduce((t, r) => t + r.score, 0) / rows.length;
        const good = rows.filter((r) => r.tone === 'good').map((r) => r.tuoi);
        const bad = rows.filter((r) => r.tone === 'bad').map((r) => r.tuoi);
        const tone = avg >= mean + 1.5 ? 'good' : avg <= mean - 1.5 ? 'bad' : 'mid';
        return { name: s[2], from: s[0], to: s[1], score: Math.round(avg), tone: tone, good: good, bad: bad,
          text: tone === 'good' ? 'Giai đoạn thuận, nhiều năm tốt; nên chủ động mở rộng việc.' : tone === 'bad' ? 'Giai đoạn nhiều thử thách; giữ sức khỏe, làm chắc từng bước.' : 'Giai đoạn bình ổn, tốt xấu đan xen; tùy năm mà tiến thoái.' };
      });
    const next = ages.filter((r) => r.year >= nowYear && r.year < nowYear + 12);
    const hard = ages.filter((r) => r.tuoi >= 18 && r.tuoi <= 80 && r.tone === 'bad').map((r) => ({ year: r.year, tuoi: r.tuoi, name: r.name, why: whyHard(r) }));
    // Tuổi hợp kết hôn: người khác giới, chênh tới 10 tuổi.
    const spouse = [];
    for (let y = lunarYear - 10; y <= lunarYear + 10; y++) {
      if (y === lunarYear) continue;
      const c = couplePts(lunarYear, male, y, !male);
      spouse.push({ year: y, name: T.canChiName(T.yearCanChi(y).can, T.yearCanChi(y).chi), napAm: T.napAm(T.yearCanChi(y).can, T.yearCanChi(y).chi).name, score: c.score, verdict: c.verdict });
    }
    spouse.sort((x, y) => y.score - x.score || Math.abs(x.year - lunarYear) - Math.abs(y.year - lunarYear));
    const area = EL_AREA[el];
    return {
      lunarYear: lunarYear, male: male, name: T.canChiName(yc.can, yc.chi), animal: ANIMAL[yc.chi], can: yc.can, chi: yc.chi,
      napAm: a.napAm, napAmText: P.NAP_AM_Y[a.napAm.name] || '', element: el,
      kua: a.kua, colors: a.colors, numbers: a.numbers,
      traits: [CHI_TRAIT[yc.chi], CAN_TRAIT[yc.can], 'Bản mệnh ' + a.napAm.name + ': ' + (P.NAP_AM_Y[a.napAm.name] || '') + '.'],
      work: area.work, money: area.money, love: area.love + (male ? ' Nam mạng nên nhẫn nại, nhường nhịn để gia đạo êm ấm.' : ' Nữ mạng khéo vun vén, là chỗ dựa tinh thần của gia đình.'), health: area.health,
      partners: a.partners, spouse: { best: spouse.slice(0, 6), worst: spouse.slice(-4).reverse() },
      tamHop: a.tamHop, lucHop: a.lucHop, tuXung: a.tuXung, lucXung: a.lucXung, lucHai: a.lucHai,
      stages: stages, next: next, hard: hard.slice(0, 40), year: yearBasic(lunarYear, male, nowYear),
    };
  }
  function whyHard(r) {
    const w = [];
    if (r.saoTone === 'bad') w.push('sao ' + r.sao);
    if (r.tamTai) w.push('Tam tai ' + r.tamTai);
    r.thaiTue.forEach((t) => w.push(t.name));
    if (r.elRel === 'bi-khac') w.push('năm khắc mệnh');
    return w;
  }
  // Điểm hợp đôi theo năm sinh (thang 10): nạp âm, chi, can, cung phi.
  function couplePts(y1, m1, y2, m2) {
    const r = P.couple(midBirth(y1, m1), midBirth(y2, m2));
    return r ? { score: r.score, verdict: r.verdict, tone: r.tone, items: r.items } : { score: 0, verdict: '', tone: 'bad', items: [] };
  }

  // ---------- Tử vi một năm ----------
  // input: { y (năm âm), male } hoặc lá số đầy đủ (birth có ngày giờ). year: năm âm xem.
  const AREA_NAMES = { work: 'Công danh', money: 'Tài lộc', love: 'Tình cảm, gia đạo', health: 'Sức khỏe' };
  const AREA_TEXT = {
    work: { good: 'Công việc thuận, dễ được ghi nhận; hợp nhận thêm trách nhiệm, đổi việc có chọn lọc.', mid: 'Công việc ổn định, cần bền bỉ; tránh tranh cãi nơi làm việc.', bad: 'Công việc nhiều áp lực, dễ bị cản; nên giữ vị trí, chờ thời.' },
    money: { good: 'Tài lộc khá, có thêm nguồn thu; hợp tích lũy và đầu tư có kế hoạch.', mid: 'Thu chi cân bằng; nên giữ quỹ dự phòng, tránh mua sắm theo cảm xúc.', bad: 'Dễ hao tài; hạn chế cho vay, đứng tên bảo lãnh, đầu tư mạo hiểm.' },
    love: { good: 'Tình cảm êm ấm, có tin vui gia đạo; người độc thân dễ gặp duyên.', mid: 'Gia đạo bình thường; dành thời gian cho người thân để giữ hòa khí.', bad: 'Dễ hiểu lầm, bất đồng; nói chuyện nhẹ nhàng, tránh quyết định lúc giận.' },
    health: { good: 'Sức khỏe tốt, tinh thần thoải mái.', mid: 'Sức khỏe ổn; giữ nếp sinh hoạt điều độ.', bad: 'Sức khỏe cần chú ý; khám định kỳ, đi lại cẩn thận.' },
  };
  function yearReport(input, year) {
    if (!input) return null;
    const full = input.d != null;
    const cf = full ? chartFull(input, { year: year }) : null;
    if (full && !cf) return null;
    const ly = full ? cf.lunar.year : input.y;
    const male = full ? cf.birth.male : input.male !== false;
    if (!(ly >= 1900 && ly <= 2100) || !(year >= ly)) return null;
    const b = yearBasic(ly, male, year);
    const si = SAO_INFO[b.sao];
    const area = { work: 0, money: 0, love: 0, health: 0 };
    Object.keys(area).forEach((k) => { area[k] += si.area[k] * 3; });
    if (b.tamTai) { area.money -= 3; area.health -= 3; }
    b.thaiTue.forEach(function (t) { area.work -= 2; if (t.id === 'xung' || t.id === 'truc') area.health -= 3; if (t.id === 'hai' || t.id === 'hinh') area.love -= 3; });
    let tieuHan = null, monthsList = null;
    if (cf) {
      const it = P.interpret(baseOf(cf));
      const th = cf.view.tieuHan;
      tieuHan = { chi: th, cung: cf.palaces[th].name, tone: it.palaces[th].tone, lines: it.palaces[th].lines.slice(0, 4) };
      const pts = { good: 6, mid: 0, bad: -6 }[tieuHan.tone];
      Object.keys(area).forEach((k) => { area[k] += pts; });
      const luu = cf.view.luuHoa;
      const cungOfStar = (s) => cf.palaces[cf.stars[s]] && cf.palaces[cf.stars[s]].name;
      const effect = { 'Quan Lộc': 'work', 'Tài Bạch': 'money', 'Phu Thê': 'love', 'Tật Ách': 'health', 'Mệnh': 'work', 'Điền Trạch': 'money', 'Phúc Đức': 'love' };
      Object.keys(luu).forEach(function (s) {
        const k = effect[cungOfStar(s)];
        if (k) area[k] += luu[s] === 'Kỵ' ? -6 : 5;
      });
      monthsList = P.months(baseOf(cf)).list;
    } else {
      monthsList = [];
      const by = T.yearCanChi(ly);
      for (let k = 1; k <= 12; k++) {
        const mc = P.monthCanChi(year, k);
        const cl = P.chiLink(by.chi, mc.chi);
        const er = T.relation(T.napAm(by.can, by.chi).element, CHI_EL[mc.chi]);
        const sc = clamp(Math.round(52 + cl.pts * 5 + ({ 'duoc-sinh': 6, hoa: 2, khac: -1, sinh: -2, 'bi-khac': -6 })[er] + (b.score - 55) / 3), 10, 95);
        monthsList.push({ month: k, canChi: T.canChiName(mc.can, mc.chi), score: sc, tone: toneOf(sc), theme: cl.id ? 'Tháng ' + cl.text + ' với tuổi.' : '' });
      }
    }
    const areas = Object.keys(area).map(function (k) {
      const sc = clamp(Math.round(b.score + area[k]), 10, 95);
      const tone = toneOf(sc);
      return { id: k, name: AREA_NAMES[k], score: sc, tone: tone, text: AREA_TEXT[k][tone] };
    });
    const overall = clamp(Math.round(areas.reduce((t, x) => t + x.score, 0) / 4), 10, 95);
    const me = T.napAm(T.yearCanChi(ly).can, T.yearCanChi(ly).chi);
    const notes = [EL_REL_TEXT[b.elRel](b.napAmYear.name, me.name)];
    if (b.canHop) notes.push('Can năm hợp can tuổi: dễ gặp người giúp.');
    if (b.canXung) notes.push('Can năm xung can tuổi: tránh đối đầu trực diện.');
    return Object.assign({}, b, {
      lunarYear: ly, male: male, full: full, chart: cf, saoInfo: si, cung: CUNG_SAO[b.sao], tieuHan: tieuHan,
      areas: areas, score: overall, tone: toneOf(overall), months: monthsList, notes: notes,
    });
  }

  // ---------- Tử vi hằng ngày 12 con giáp ----------
  const DAY_TEXT = {
    work: {
      good: ['Công việc trôi chảy, ý kiến của bạn được lắng nghe.', 'Có cơ hội thể hiện năng lực, nên chủ động đề xuất.', 'Hợp tác thuận lợi, việc tồn đọng được giải quyết.', 'Cấp trên hoặc khách hàng có tín hiệu tốt.'],
      mid: ['Công việc bình thường, làm theo kế hoạch là ổn.', 'Nên hoàn thành việc cũ trước khi nhận việc mới.', 'Có chút chậm trễ nhưng không đáng lo.', 'Giữ tập trung, tránh việc ngoài lề.'],
      bad: ['Dễ gặp trở ngại, nên kiểm tra kỹ giấy tờ.', 'Tránh tranh luận gay gắt với đồng nghiệp.', 'Kế hoạch có thể phải lùi lại, đừng nóng vội.', 'Không nên ký kết việc lớn trong hôm nay.'],
    },
    money: {
      good: ['Tài lộc khả quan, có khoản thu bất ngờ.', 'Hợp bàn chuyện làm ăn, thu hồi công nợ.', 'Chi tiêu hợp lý, tiền vào đều.', 'Có lộc nhỏ từ người quen.'],
      mid: ['Thu chi cân bằng, nên ghi chép chi tiêu.', 'Tiền bạc ổn, chưa phải lúc đầu tư lớn.', 'Hạn chế mua sắm theo hứng.', 'Giữ tiền chắc tay là được.'],
      bad: ['Dễ hao tài vì việc không đâu, giữ ví cẩn thận.', 'Tránh cho vay, đứng ra bảo lãnh.', 'Không nên mạo hiểm với tiền bạc hôm nay.', 'Cẩn thận lời mời chào đầu tư hấp dẫn.'],
    },
    love: {
      good: ['Tình cảm ngọt ngào, gia đình vui vẻ.', 'Người độc thân dễ có buổi gặp gỡ thú vị.', 'Được người thân quan tâm, chia sẻ.', 'Hợp hẹn hò, gặp bạn bè cũ.'],
      mid: ['Tình cảm bình lặng, nên dành thời gian trò chuyện.', 'Lắng nghe nhiều hơn để hiểu nhau.', 'Gia đạo yên ổn.', 'Một lời hỏi han nhỏ sẽ làm người thương vui.'],
      bad: ['Dễ hiểu lầm vì lời nói, nên nhẹ nhàng.', 'Tránh nhắc chuyện cũ gây buồn lòng.', 'Có chút căng thẳng, hãy nhường nhịn.', 'Không nên quyết định việc lớn trong tình cảm lúc này.'],
    },
    health: {
      good: ['Tinh thần sảng khoái, nhiều năng lượng.', 'Sức khỏe tốt, hợp vận động nhẹ.', 'Ăn ngon ngủ yên.', 'Hợp bắt đầu một thói quen tốt.'],
      mid: ['Sức khỏe ổn, nhớ uống đủ nước.', 'Nên nghỉ ngơi xen kẽ khi làm việc lâu.', 'Giữ ấm cơ thể, ngủ sớm hơn.', 'Ăn uống điều độ.'],
      bad: ['Dễ mệt mỏi, đừng thức khuya.', 'Đi lại cẩn thận, chú ý an toàn.', 'Căng thẳng dễ ảnh hưởng giấc ngủ.', 'Hạn chế đồ cay nóng, rượu bia.'],
    },
  };
  // dd/mm/yy dương lịch → { day (lịch của ngày), list: 12 con giáp }.
  function zodiacDay(dd, mm, yy) {
    const d = P.day(dd, mm, yy);
    const dayEl = CAN_EL[d.dayCc.can];
    const REL_PTS = { 'tam-hop': 16, 'luc-hop': 14, dong: 4, xung: -22, 'tu-xung': -5, hai: -10, '': 0 };
    const list = CHI.map(function (c, z) {
      const cl = P.chiLink(d.dayCc.chi, z);
      const er = T.relation(CHI_EL[z], dayEl); // con giáp nhìn sang can ngày
      const base = 50 + REL_PTS[cl.id] + ({ 'duoc-sinh': 8, hoa: 4, khac: 1, sinh: -2, 'bi-khac': -7 })[er] + (d.score - 50) / 5;
      const areas = ['work', 'money', 'love', 'health'].map(function (k, i) {
        const seed = hash(d.jd + '|' + z + '|' + k);
        const jitter = (seed % 15) - 7;
        let sc = base + jitter + (k === 'love' && cl.id === 'luc-hop' ? 6 : 0) + (k === 'work' && cl.id === 'tam-hop' ? 5 : 0) + (k === 'money' && er === 'duoc-sinh' ? 4 : 0);
        sc = clamp(Math.round(sc), 8, 96);
        const tone = toneOf(sc);
        return { id: k, name: AREA_NAMES[k], score: sc, tone: tone, text: pick(DAY_TEXT[k][tone], seed >>> 4) };
      });
      const score = clamp(Math.round(areas.reduce((t, a) => t + a.score, 0) / 4), 8, 96);
      const lucky = motherOf(CHI_EL[z]);
      const hours = d.hours.filter((h) => h.good && P.chiLink(h.chi, z).pts > 0).map((h) => h.name + ' (' + h.from + '–' + h.to + 'h)');
      const seed = hash(d.jd + '#' + z);
      const nums = NUMBERS[CHI_EL[z]].concat(NUMBERS[lucky]);
      return {
        chi: z, name: c, animal: ANIMAL[z], score: score, tone: toneOf(score), rel: cl, areas: areas,
        color: COLORS[lucky][seed % COLORS[lucky].length], number: nums[(seed >>> 3) % nums.length],
        hours: hours.length ? hours : d.goodHours.slice(0, 2).map((h) => h.name + ' (' + h.from + '–' + h.to + 'h)'),
        noble: [CHI[mod(1 - z, 12)], CHI[mod(z + 4, 12)], CHI[mod(z + 8, 12)]],
        note: cl.id === 'xung' ? 'Ngày xung tuổi: làm việc quan trọng nên dời sang hôm khác.' : cl.id === 'tam-hop' ? 'Ngày tam hợp: có quý nhân, việc dễ thành.' : cl.id === 'luc-hop' ? 'Ngày lục hợp: hợp gặp gỡ, thương lượng.' : '',
      };
    });
    return { day: d, list: list };
  }

  // ---------- Xem năm cưới, năm sinh con ----------
  // Năm cưới theo tuổi người nữ (Kim Lâu tính theo tuổi mụ nữ), cộng Tam tai, Thái Tuế; người nam xem Tam tai, xung năm.
  function marriageYears(lunarYear, male, from, n) {
    const out = [];
    for (let y = from; y < from + (n || 10); y++) {
      const b = yearBasic(lunarYear, male, y);
      if (b.tuoi < 16) continue;
      const bad = [];
      if (!male && b.kimLau) bad.push(b.kimLauName);
      if (b.tamTai) bad.push('Tam tai ' + b.tamTai);
      b.thaiTue.filter((t) => t.id === 'xung' || t.id === 'truc').forEach((t) => bad.push(t.name));
      const ok = !bad.length;
      out.push({ year: y, name: b.name, tuoi: b.tuoi, ok: ok, bad: bad, sao: b.sao, saoTone: b.saoTone,
        text: ok ? (b.saoTone === 'good' ? 'Năm đẹp để cưới hỏi.' : 'Có thể tiến hành, chọn ngày tốt.') : 'Nên tránh: ' + bad.join(', ') + '.' });
    }
    return out;
  }
  // Năm sinh con hợp tuổi bố mẹ: nạp âm con với bố, mẹ; chi con với chi bố mẹ; can. Thang 10.
  function childYears(fatherYear, motherYear, from, n) {
    const f = T.yearCanChi(fatherYear), m = T.yearCanChi(motherYear);
    const fe = T.napAm(f.can, f.chi).element, me = T.napAm(m.can, m.chi).element;
    const out = [];
    for (let y = from; y < from + (n || 8); y++) {
      const c = T.yearCanChi(y);
      const ce = T.napAm(c.can, c.chi);
      const items = [];
      const elPts = (pe, who) => {
        const r = T.relation(ce.element, pe);
        const pts = { 'duoc-sinh': 2, sinh: 1.5, hoa: 1.5, khac: 0.5, 'bi-khac': 0 }[r];
        items.push({ name: 'Mệnh con với ' + who, pts: pts, text: ce.element + ({ 'duoc-sinh': ' được ' + pe + ' sinh', sinh: ' sinh cho ' + pe, hoa: ' cùng hành ' + pe, khac: ' khắc ' + pe, 'bi-khac': ' bị ' + pe + ' khắc' })[r] });
        return pts;
      };
      const chiPts = (pz, who) => {
        const cl = P.chiLink(c.chi, pz);
        const pts = { 'tam-hop': 2, 'luc-hop': 2, dong: 1, '': 1, 'tu-xung': 0.5, hai: 0.5, xung: 0 }[cl.id];
        items.push({ name: 'Tuổi con với ' + who, pts: pts, text: CHI[c.chi] + ' và ' + CHI[pz] + ': ' + cl.text });
        return pts;
      };
      let s = elPts(fe, 'bố') + elPts(me, 'mẹ') + chiPts(f.chi, 'bố') + chiPts(m.chi, 'mẹ');
      const canPts = (mod(c.can - f.can, 10) === 5 || mod(c.can - m.can, 10) === 5) ? 2 : 1;
      items.push({ name: 'Thiên can', pts: canPts, text: canPts === 2 ? 'can con hợp can bố hoặc mẹ' : 'bình thường' });
      s += canPts;
      const score = Math.round(s * 10) / 10;
      out.push({ year: y, name: T.canChiName(c.can, c.chi), napAm: ce.name, score: score, items: items,
        verdict: score >= 8 ? 'Rất hợp' : score >= 6.5 ? 'Khá hợp' : score >= 5 ? 'Trung bình' : 'Kém hợp', tone: score >= 6.5 ? 'good' : score >= 5 ? 'mid' : 'bad' });
    }
    return out;
  }


  // ---------- Kết luận tổng (như một bài bình giải của người xem tử vi) ----------
  // Đọc từ chính lá số đầy đủ (cf = chartFull): đánh giá bản mệnh theo Mệnh, tam phương tứ chính, Thân, Phúc Đức, cách cục, Cục và âm dương;
  // rồi từng mặt (sự nghiệp, tài lộc, tình cảm gia đạo, sức khỏe, thời vận) có căn cứ là cung, sao nào; chỗ các dấu hiệu trái nhau thì nói rõ bên nào trội.
  // Ngưỡng điểm theo phân bố của 3.000 lá số ngẫu nhiên (1950–2009): tốt ~15%, khá ~35%, trung bình khá ~28%, trung bình ~12%, nhiều thử thách ~10%. Văn tự viết, để tham khảo.
  const SAT = ['Kình Dương', 'Đà La', 'Địa Không', 'Địa Kiếp', 'Hỏa Tinh', 'Linh Tinh'];
  const CAT = ['Tả Phù', 'Hữu Bật', 'Văn Xương', 'Văn Khúc', 'Thiên Khôi', 'Thiên Việt', 'Lộc Tồn', 'Thiên Mã'];
  const GROUP_OF = {
    'Tử Vi': 'tp', 'Thiên Phủ': 'tp', 'Vũ Khúc': 'tp', 'Thiên Tướng': 'tp',
    'Thất Sát': 'spt', 'Phá Quân': 'spt', 'Tham Lang': 'spt',
    'Thiên Cơ': 'cndl', 'Thái Âm': 'cndl', 'Thiên Đồng': 'cndl', 'Thiên Lương': 'cndl',
    'Thái Dương': 'cn', 'Cự Môn': 'cn', 'Liêm Trinh': 'lt',
  };
  const CAREER = {
    tp: 'hợp vai quản lý, điều hành, tài chính, những nơi có tổ chức và thứ bậc rõ ràng',
    spt: 'hợp tự kinh doanh, khởi nghiệp, việc cạnh tranh và nhiều biến động; càng đổi mới càng dễ bứt lên',
    cndl: 'hợp làm chuyên môn, tham mưu, công việc ổn định có lộ trình (giáo dục, y tế, kỹ thuật, hành chính)',
    cn: 'hợp nghề dùng lời nói và danh tiếng: giảng dạy, pháp lý, truyền thông, ngoại giao',
    lt: 'hợp việc cần nguyên tắc và kỷ luật: pháp lý, kỹ thuật, kiểm soát, quân đội',
  };
  const GRADES = [
    { min: 6.0, name: 'Lá số tốt', tone: 'good', text: 'nền tảng vững, nhiều cát tinh nâng đỡ' },
    { min: 3.4, name: 'Lá số khá', tone: 'good', text: 'tốt nhiều hơn xấu, có chỗ dựa để phát triển' },
    { min: 1.6, name: 'Lá số trung bình khá', tone: 'mid', text: 'tốt xấu đan xen, thành bại nằm ở cách chọn hướng đi' },
    { min: 0.4, name: 'Lá số trung bình', tone: 'mid', text: 'phải tự lực nhiều, thành quả đến từ bền bỉ' },
    { min: -99, name: 'Lá số nhiều thử thách', tone: 'bad', text: 'đường đời nhiều trắc trở, càng vững tâm càng vượt được' },
  ];
  const lvl = (x, hi, lo) => (x >= hi ? 'good' : x <= lo ? 'bad' : 'mid');
  function verdict(cf, opts) {
    if (!cf) return null;
    opts = opts || {};
    const rd = opts.reading || reading(cf);
    const S = cf.stars;
    const sc = {}; rd.palaces.forEach((ip) => { sc[ip.name] = ip.score; });
    const zOf = (name) => cf.palaceOf(name);
    const pal = (name) => cf.palaces[zOf(name)];
    // Chính tinh của một cung (cung trống thì mượn cung đối, có độ sáng theo cung đang xét).
    function mains(name) {
      const z = zOf(name), p = cf.palaces[z];
      if (p.main.length) return { list: p.main, borrowed: false };
      return { list: cf.palaces[mod(z + 6, 12)].main.map((s) => Object.assign({}, s, { bright: bright(s.name, z) })), borrowed: true };
    }
    const starTxt = (m) => m.list.map((s) => s.name + (s.bright ? ' ' + s.bright.name.toLowerCase() : '') + (s.hoa ? ' hóa ' + s.hoa : '')).join(', ') + (m.borrowed ? ' (mượn cung đối)' : '');
    const inPal = (name, list) => list.filter((s) => S[s] === zOf(name));
    const hoaAt = (h) => { const st = Object.keys(cf.hoa).find((k) => cf.hoa[k] === h); return st ? { star: st, cung: cf.palaces[S[st]].name } : null; };
    const M = cf.menh;
    const tp = P.tamPhuong(M);
    const mScore = sc['Mệnh'];
    const support = (rd.palaces[tp[1]].score + rd.palaces[tp[2]].score) / 2 + rd.palaces[tp[3]].score * 0.5;
    const thanScore = cf.than === M ? mScore : rd.palaces[cf.than].score;
    const pats = rd.patterns;
    const patPts = pats.reduce((t, x) => t + (x.tone === 'good' ? 0.8 : x.tone === 'bad' ? -1.2 : 0), 0);
    const cucPts = { 'duoc-sinh': 0.8, hoa: 0.4, khac: 0, sinh: -0.4, 'bi-khac': -0.8 }[cf.cucRel];
    const base = mScore * 0.35 + support * 0.3 + thanScore * 0.1 + sc['Phúc Đức'] * 0.15 + patPts + cucPts + (cf.thuanLy ? 0.3 : -0.3);
    const grade = GRADES.find((g) => base >= g.min);
    const menhM = mains('Mệnh');
    const menhStars = menhM.list.map((s) => s.name);
    const menhBright = menhM.list.length ? menhM.list.reduce((t, s) => t + (s.bright ? s.bright.pts : 0), 0) / menhM.list.length : 0;
    const groupCount = {};
    menhStars.concat(mains('Quan Lộc').list.map((s) => s.name)).forEach((n) => { const g = GROUP_OF[n]; if (g) groupCount[g] = (groupCount[g] || 0) + 1; });
    const mainGroup = Object.keys(groupCount).sort((a, b) => groupCount[b] - groupCount[a])[0] || 'cndl';
    const sections = [];
    const add = (id, title, tone, text, basis, val) => sections.push({ id: id, title: title, tone: tone, text: text, basis: basis, val: val });

    // 1. Bản mệnh
    {
      const t = [];
      const nature = menhM.list.map((s) => (P.STAR_Y[s.name] || {}).ban).filter(Boolean);
      t.push('Mệnh an tại ' + CHI[M] + (menhM.borrowed ? ', vô chính diệu, mượn ' + menhStars.join(', ') + ' ở Thiên Di' : ' có ' + starTxt(menhM)) + (nature.length ? ': người ' + nature.join('; ') + '.' : '.'));
      const mT = lvl(mScore, 2, -0.5), sT = lvl(support, 2.5, 0);
      if (mT !== 'bad' && sT !== 'bad') t.push(menhBright >= 1 ? 'Chính tinh thủ Mệnh sáng sủa, tam phương tứ chính cũng hội nhiều sao tốt, nên nội lực và hoàn cảnh cùng thuận: đây là cái gốc vững của lá số.' :
        menhBright < 0 ? 'Chính tinh thủ Mệnh hãm địa, nhưng được phụ tinh trong cung và tam phương tứ chính bù đắp, nên tổng thể vẫn ổn: điểm yếu của sao chính bộc lộ khi gặp áp lực, còn bình thường thì đủ sức đứng vững.' :
        'Mệnh và tam phương tứ chính đều ổn, chính tinh sáng vừa; sức mạnh đến từ sự cân bằng hơn là một điểm nổi trội.');
      else if (mT === 'bad' && sT !== 'bad') t.push('Tự thân cung Mệnh không mạnh' + (menhBright < 0 ? ' (chính tinh hãm địa)' : '') + ', nhưng tam phương tứ chính hội chiếu tốt, nên được hoàn cảnh và người khác nâng đỡ: càng biết hợp tác, càng chọn đúng môi trường thì càng thành, thay vì một mình gánh vác.');
      else if (mT !== 'bad' && sT === 'bad') t.push('Bản thân có năng lực, nhưng tam phương tứ chính kém hỗ trợ, dễ rơi vào cảnh có tài mà thiếu điều kiện phát huy; nên chủ động tìm nơi trọng dụng và giữ quan hệ tốt.');
      else t.push('Cả Mệnh lẫn tam phương tứ chính đều không mạnh, nên đường đi phải tự lực nhiều; bù lại, thành quả có được là của chính mình và bền.');
      const sat = inPal('Mệnh', SAT), cat = inPal('Mệnh', CAT);
      if (sat.length && cat.length) t.push('Mệnh vừa có cát tinh (' + cat.join(', ') + ') vừa có sát tinh (' + sat.join(', ') + '): ' + (cat.length >= sat.length ? 'cát nhiều hơn sát, sát tinh thành ra sức bật, tính quyết đoán.' : 'sát nhiều hơn cát, nên tiết chế nóng vội, tránh quyết định lúc căng thẳng.'));
      else if (sat.length) t.push('Sát tinh ' + sat.join(', ') + ' đóng Mệnh làm tính khí mạnh, dám làm nhưng dễ va chạm; biết tiết chế thì thành lợi thế.');
      else if (cat.length) t.push('Cát tinh ' + cat.join(', ') + ' đóng Mệnh: hay gặp người giúp, học hành giấy tờ thuận.');
      const mp = cf.palaces[M];
      if (mp.tuan || mp.triet) t.push((mp.triet ? 'Triệt' : 'Tuần') + ' án ngữ Mệnh: tuổi trẻ nhiều trở ngại, việc hay phải làm lại, nhưng càng về sau càng hanh thông.');
      if (cf.than !== M) t.push('Thân cư ' + cf.thanCung + ' (' + lvl(thanScore, 2, -0.5).replace('good', 'cung tốt').replace('mid', 'cung trung bình').replace('bad', 'cung yếu') + '): nửa sau cuộc đời đặt nặng ' + (DAI_VAN_Y[cf.thanCung] || '').replace('vận ', '') + '.');
      else t.push('Thân cư Mệnh: sống theo ý mình, tự lập sớm, tính cách nhất quán từ trẻ đến già.');
      const cucTxt = { 'duoc-sinh': 'Cục sinh Mệnh nên làm ít được nhiều', hoa: 'Cục hòa Mệnh nên đi đúng nhịp', khac: 'Mệnh khắc Cục nên phải bỏ công nhưng làm chủ được', sinh: 'Mệnh sinh Cục nên hay hao sức vì người', 'bi-khac': 'Cục khắc Mệnh nên hoàn cảnh hay thử thách' }[cf.cucRel];
      t.push(cucTxt + '; âm dương ' + (cf.thuanLy ? 'thuận lý, việc ít trắc trở.' : 'nghịch lý, đời nhiều xoay chuyển, cần chủ động hơn người.'));
      add('ban', 'Bản mệnh', lvl(mScore + support * 0.5, 2.5, 0), t.join(' '), ['Mệnh tại ' + CHI[M] + ': ' + (starTxt(menhM) || 'vô chính diệu'), 'Tam phương: ' + [tp[1], tp[2], tp[3]].map((z) => cf.palaces[z].name).join(', '), 'Thân cư ' + cf.thanCung, cf.cuc.name + ', mệnh ' + cf.napAm.name]);
    }
    // 2. Sự nghiệp
    {
      const q = sc['Quan Lộc'], di = sc['Thiên Di'], qm = mains('Quan Lộc');
      const t = ['Cung Quan Lộc có ' + (starTxt(qm) || 'không chính tinh') + ': ' + qm.list.map((s) => (P.STAR_Y[s.name] || {}).nghiep).filter(Boolean).join('; ') + '.'];
      t.push('Xét cả Mệnh và Quan Lộc, người này ' + CAREER[mainGroup] + '.');
      if (di >= q + 2) t.push('Thiên Di mạnh hơn Quan Lộc: cơ hội nằm ở bên ngoài, đi xa, đổi môi trường, giao thiệp rộng thì sự nghiệp mới mở.');
      else if (q >= di + 2) t.push('Quan Lộc mạnh hơn Thiên Di: hợp bám trụ, xây dựng lâu dài ở một nơi hơn là nhảy việc.');
      const quyen = hoaAt('Quyền'), khoa = hoaAt('Khoa');
      if (quyen && ['Mệnh', 'Quan Lộc', 'Thiên Di', 'Tài Bạch'].indexOf(quyen.cung) >= 0) t.push('Hóa Quyền (' + quyen.star + ') ở ' + quyen.cung + ': có tố chất nắm quyền, được giao trọng trách.');
      if (khoa && ['Mệnh', 'Quan Lộc', 'Phụ Mẫu'].indexOf(khoa.cung) >= 0) t.push('Hóa Khoa (' + khoa.star + ') ở ' + khoa.cung + ': có danh tiếng, thi cử bằng cấp thuận.');
      const sat = inPal('Quan Lộc', SAT);
      if (sat.length) t.push('Sát tinh ' + sat.join(', ') + ' ở Quan Lộc: công việc nhiều áp lực, cạnh tranh; hợp nghề cần bản lĩnh, tránh chỗ dễ va chạm cấp trên.');
      const qt = lvl(q, 2, -0.5);
      t.push(qt === 'good' ? 'Nhìn chung công danh là một điểm sáng của lá số.' : qt === 'bad' ? 'Công danh là mặt cần kiên nhẫn: thăng tiến chậm, nên lấy chuyên môn làm gốc.' : 'Công danh ở mức khá, tiến lên được nếu chọn đúng hướng.');
      add('nghiep', 'Sự nghiệp', qt, t.join(' '), ['Quan Lộc tại ' + CHI[zOf('Quan Lộc')], 'Thiên Di tại ' + CHI[zOf('Thiên Di')]], q);
    }
    // 3. Tài lộc
    {
      const tb = sc['Tài Bạch'], dt = sc['Điền Trạch'], tm = mains('Tài Bạch');
      const t = ['Cung Tài Bạch có ' + (starTxt(tm) || 'không chính tinh') + ': ' + tm.list.map((s) => (P.STAR_Y[s.name] || {}).tien).filter(Boolean).join('; ') + '.'];
      const loc = hoaAt('Lộc'), ky = hoaAt('Kỵ'), lt = cf.palaces[S['Lộc Tồn']].name;
      const locGood = ['Mệnh', 'Tài Bạch', 'Điền Trạch', 'Quan Lộc', 'Phúc Đức'];
      if (loc && locGood.indexOf(loc.cung) >= 0) t.push('Hóa Lộc (' + loc.star + ') ở ' + loc.cung + (locGood.indexOf(lt) >= 0 ? ', thêm Lộc Tồn ở ' + lt : '') + ': có duyên với tiền, nguồn thu rộng.');
      else if (locGood.indexOf(lt) >= 0) t.push('Lộc Tồn ở ' + lt + ': giữ của chắc, tiền tích từ sự dè dặt.');
      if (ky && ['Tài Bạch', 'Điền Trạch'].indexOf(ky.cung) >= 0) t.push('Hóa Kỵ (' + ky.star + ') ở ' + ky.cung + ': dễ vướng chuyện tiền bạc, giấy tờ nhà đất; kỵ vay mượn, bảo lãnh.');
      if (tb >= 2 && dt <= 0) t.push('Tài Bạch tốt mà Điền Trạch yếu: kiếm được tiền nhưng khó giữ, nên chuyển tiền thành tài sản đều đặn.');
      else if (tb <= 0 && dt >= 2) t.push('Tài Bạch không mạnh nhưng Điền Trạch tốt: tiền đến chậm, đều, nhưng giữ được; hợp tích lũy nhà đất, tài sản thật.');
      else if (tb >= 2 && dt >= 2) t.push('Tài Bạch và Điền Trạch cùng tốt: vừa kiếm vừa giữ được, càng về sau càng có của.');
      if (inPal('Tài Bạch', ['Địa Không', 'Địa Kiếp']).length) t.push('Không Kiếp ở Tài Bạch: tiền được mất thất thường, tuyệt đối tránh đầu cơ dồn dập.');
      const tt = lvl((tb + dt) / 2, 2, -0.3);
      add('tien', 'Tài lộc', tt, t.join(' '), ['Tài Bạch tại ' + CHI[zOf('Tài Bạch')], 'Điền Trạch tại ' + CHI[zOf('Điền Trạch')], loc ? 'Hóa Lộc: ' + loc.star + ' (' + loc.cung + ')' : '', 'Lộc Tồn ở ' + lt].filter(Boolean), (tb + dt) / 2);
    }
    // 4. Tình cảm, gia đạo
    {
      const pt = sc['Phu Thê'], tt = sc['Tử Tức'], pm = mains('Phu Thê');
      const t = ['Cung Phu Thê có ' + (starTxt(pm) || 'không chính tinh') + ': ' + pm.list.map((s) => (P.STAR_Y[s.name] || {}).nha).filter(Boolean).join('; ') + '.'];
      const love = inPal('Phu Thê', ['Đào Hoa', 'Hồng Loan', 'Thiên Hỷ', 'Thiên Diêu']);
      const lone = inPal('Phu Thê', ['Cô Thần', 'Quả Tú']).concat(inPal('Phu Thê', SAT));
      const ky = hoaAt('Kỵ');
      if (love.length) t.push('Có ' + love.join(', ') + ' ở Phu Thê: duyên tình đến dễ, người bạn đời có duyên, ưa nhìn.');
      if (lone.length || (ky && ky.cung === 'Phu Thê')) t.push('Phu Thê có ' + lone.concat(ky && ky.cung === 'Phu Thê' ? ['Hóa Kỵ'] : []).join(', ') + ': hôn nhân cần nhẫn nại, nên tìm hiểu kỹ, lập gia đình muộn một chút thì bền hơn.');
      if (pal('Phu Thê').triet || pal('Phu Thê').tuan) t.push('Phu Thê bị ' + (pal('Phu Thê').triet ? 'Triệt' : 'Tuần') + ': chuyện tình cảm tuổi trẻ hay lỡ dở, về sau mới yên.');
      t.push('Tử Tức ' + ({ good: 'tốt: con cái ngoan, có hiếu, là niềm vui tuổi già.', mid: 'trung bình: con cái bình thường, cần dành thời gian gần gũi.', bad: 'kém: lo lắng về con cái nhiều hơn, nên kiên nhẫn dạy dỗ.' })[lvl(tt, 2, -0.5)]);
      t.push('Phúc Đức ' + ({ good: 'vững: được hưởng phúc ông bà, gặp nạn hay có người cứu.', mid: 'bình thường: phúc phần vừa đủ, sống thiện thì thêm.', bad: 'mỏng: nên năng làm việc thiện, giữ hòa khí họ hàng.' })[lvl(sc['Phúc Đức'], 2, -0.5)]);
      add('nha', 'Tình cảm, gia đạo', lvl((pt + tt + sc['Phúc Đức']) / 3, 2, 0), t.join(' '), ['Phu Thê tại ' + CHI[zOf('Phu Thê')], 'Tử Tức tại ' + CHI[zOf('Tử Tức')], 'Phúc Đức tại ' + CHI[zOf('Phúc Đức')]], (pt + tt + sc['Phúc Đức']) / 3);
    }
    // 5. Sức khỏe
    {
      const ta = sc['Tật Ách'], am = mains('Tật Ách');
      const t = ['Cung Tật Ách có ' + (starTxt(am) || 'không chính tinh') + ': ' + am.list.map((s) => (P.STAR_Y[s.name] || {}).khoe).filter(Boolean).join('; ') + '.'];
      const sat = inPal('Tật Ách', SAT);
      if (sat.length) t.push('Sát tinh ' + sat.join(', ') + ' ở Tật Ách: đề phòng tai nạn, dao kéo, va quệt khi đi lại.');
      t.push(({ good: 'Sức khỏe nhìn chung tốt, sức đề kháng khá.', mid: 'Sức khỏe trung bình, giữ nếp sinh hoạt điều độ là đủ.', bad: 'Sức khỏe là mặt cần giữ gìn: nên khám định kỳ, đừng làm quá sức.' })[lvl(ta, 2, -0.5)]);
      add('khoe', 'Sức khỏe', lvl(ta, 2, -0.5), t.join(' '), ['Tật Ách tại ' + CHI[zOf('Tật Ách')]], ta);
    }
    // 6. Thời vận (vận đẹp nhất trong đời tới 75 tuổi; vận cần thận trọng chỉ xét từ nay về sau)
    const life = rd.daiVan.filter((d) => d.from <= 75);
    const best = life.slice().sort((a, b) => b.score - a.score)[0];
    const ahead = life.filter((d) => d.to >= cf.view.tuoi);
    const worst = (ahead.length ? ahead : life).slice().sort((a, b) => a.score - b.score)[0];
    const dvNow = rd.daiVan.find((d) => d.now) || null;
    const dvNext = dvNow ? rd.daiVan.find((d) => d.from === dvNow.from + 10) : rd.daiVan.find((d) => d.from > cf.view.tuoi);
    {
      const t = [];
      if (dvNow) t.push('Hiện ở đại vận ' + dvNow.from + '–' + dvNow.to + ' tuổi tại cung ' + dvNow.cung + ' (' + ({ good: 'vận thuận', mid: 'vận bình', bad: 'vận nhiều thử thách' })[dvNow.tone] + '): ' + dvNow.theme + '.');
      if (dvNext) t.push('Đại vận kế tiếp ' + dvNext.from + '–' + dvNext.to + ' tuổi (từ năm ' + dvNext.year + ') ở ' + dvNext.cung + ', ' + ({ good: 'sáng hơn, là lúc nên chuẩn bị để bứt lên', mid: 'mức bình, không nổi bật', bad: 'kém hơn, nên tích lũy từ bây giờ' })[dvNext.tone] + '.');
      t.push((best.to < cf.view.tuoi ? 'Vận đẹp nhất đã qua là ' : 'Vận đẹp nhất đời là ') + best.from + '–' + best.to + ' tuổi (cung ' + best.cung + '); ' + (worst.tone === 'bad' ? 'giai đoạn cần thận trọng là ' : 'giai đoạn trầm hơn cả phía trước là ') + worst.from + '–' + worst.to + ' tuổi (cung ' + worst.cung + ').');
      const yb = yearBasic(cf.lunar.year, cf.birth.male, cf.view.year);
      const th = rd.palaces[cf.view.tieuHan];
      t.push('Năm ' + cf.view.year + ' ' + cf.view.name + ' (' + cf.view.tuoi + ' tuổi): tiểu hạn ở ' + th.name + ' (' + TONE_VI[th.tone] + '), sao ' + yb.sao + (yb.thaiTue.length ? ', phạm ' + yb.thaiTue.map((x) => x.name).join(', ') : '') + (yb.tamTai ? ', Tam tai ' + yb.tamTai : '') + '; ' +
        ({ good: 'năm thuận, nên chủ động.', mid: 'năm bình, làm chắc từng bước.', bad: 'năm nên giữ thế thủ.' })[lvl((th.tone === 'good' ? 1 : th.tone === 'bad' ? -1 : 0) + (yb.tone === 'good' ? 1 : yb.tone === 'bad' ? -1 : 0), 1, -1)]);
      add('van', 'Thời vận', dvNow ? dvNow.tone : 'mid', t.join(' '), ['Đại vận đi ' + (cf.forward ? 'thuận' : 'nghịch') + ' từ ' + cf.cuc.n + ' tuổi', 'Tiểu hạn năm ' + cf.view.year + ' ở ' + th.name]);
    }
    // Nhận định chính + lời khuyên
    const areas = sections.filter((x) => ['nghiep', 'tien', 'nha', 'khoe'].indexOf(x.id) >= 0);
    const rank = (t) => ({ good: 2, mid: 1, bad: 0 })[t];
    const strongA = areas.slice().sort((a, b) => rank(b.tone) - rank(a.tone) || b.val - a.val)[0];
    const weakA = areas.slice().sort((a, b) => rank(a.tone) - rank(b.tone) || a.val - b.val)[0];
    const name = opts.name ? opts.name + ': ' : '';
    const headline = name + grade.name + ', ' + grade.text + '. ' +
      (menhM.borrowed ? 'Mệnh vô chính diệu' : 'Mệnh ' + menhStars.join(', ') + (menhBright >= 1 ? ' sáng sủa' : menhBright < 0 ? ' hãm địa' : '')) +
      (lvl(support, 2.5, 0) === 'good' ? ', tam phương hội chiếu tốt' : lvl(support, 2.5, 0) === 'bad' ? ', tam phương kém hỗ trợ' : '') + '. ' +
      (rank(strongA.tone) > rank(weakA.tone) ? 'Mạnh nhất ở ' + strongA.title.toLowerCase() + ', cần giữ nhất là ' + weakA.title.toLowerCase() + '. ' : 'Các mặt khá cân bằng, không có điểm yếu lớn. ') +
      'Vận đẹp nhất ' + best.from + '–' + best.to + ' tuổi' + (best.to < cf.view.tuoi ? ' (đã qua).' : '.');
    const advice = [];
    if (rank(strongA.tone) >= 1) advice.push('Dựa vào thế mạnh ' + strongA.title.toLowerCase() + ' để làm đòn bẩy cho các mặt khác.');
    if (rank(weakA.tone) <= 1 && weakA !== strongA) advice.push('Với ' + weakA.title.toLowerCase() + ': ' + ({ nghiep: 'lấy chuyên môn làm gốc, chọn nơi trọng người.', tien: 'lập quỹ dự phòng, tích sản đều, tránh đầu cơ.', nha: 'nhẫn nại, lắng nghe, dành thời gian cho gia đình.', khoe: 'khám định kỳ, giữ giấc ngủ, đừng làm quá sức.' })[weakA.id]);
    advice.push(dvNext && dvNext.tone === 'good' ? 'Chuẩn bị từ bây giờ cho đại vận ' + dvNext.from + '–' + dvNext.to + ' tuổi, giai đoạn thuận để mở rộng.' : 'Đại vận ' + best.from + '–' + best.to + ' tuổi là thời điểm nên dồn sức cho việc lớn.');
    if (pats.some((x) => x.tone === 'bad')) advice.push('Cách cục có ' + pats.filter((x) => x.tone === 'bad').map((x) => x.name).join(', ') + ': ' + pats.filter((x) => x.tone === 'bad')[0].text.toLowerCase());
    return {
      grade: grade, score: base, headline: headline, sections: sections, advice: advice,
      patterns: pats, support: Math.round(support * 10) / 10, strong: strongA.id, weak: weakA.id, mainGroup: mainGroup,
    };
  }
  const TONE_VI = { good: 'tốt', mid: 'trung bình', bad: 'kém' };

  VST.tuviMore = {
    ANIMAL: ANIMAL, BRIGHT: BRIGHT, BRIGHT_INFO: BRIGHT_INFO, EXTRA_Y: EXTRA_Y, EXTRA_GOOD: EXTRA_GOOD, EXTRA_BAD: EXTRA_BAD,
    MAIN_DEEP: MAIN_DEEP, CHI_TRAIT: CHI_TRAIT, CAN_TRAIT: CAN_TRAIT, EL_AREA: EL_AREA, SAO_INFO: SAO_INFO, CUNG_SAO: CUNG_SAO, AREA_NAMES: AREA_NAMES,
    hash: hash, bright: bright, baseOf: baseOf, chartFull: chartFull, reading: reading, thaiTue: thaiTue, saoOf: saoOf, isKimLau: isKimLau,
    yearBasic: yearBasic, lifetime: lifetime, yearReport: yearReport, zodiacDay: zodiacDay, couplePts: couplePts,
    marriageYears: marriageYears, childYears: childYears, midBirth: midBirth, verdict: verdict, GRADES: GRADES,
  };
})(typeof window !== 'undefined' ? window : globalThis);
