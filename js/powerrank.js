// Xếp hạng cơ bản (Power Rank) — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// Mỗi tiêu chí 0–10 điểm, cộng theo trọng số rồi xếp hạng. Hai mô hình:
//   - 'corp' (doanh nghiệp thường, mẫu FiinPro "DE - Doanh nghiệp"): 23 tiêu chí so với TB ngành ICB cấp 2.
//   - 'bank' (ngân hàng, mẫu BCTC ngân hàng của FiinPro): 41 tiêu chí kiểu CAMELS so với TB các ngân hàng niêm yết.
//
// Dữ liệu vào: bảng xuất từ FiinPro, mỗi dòng một mã, tiêu đề cột dạng
//   "1. Doanh thu bán hàng và cung cấp dịch vụ\nHợp nhất\nQuý: Hàng năm\nNăm: 2025\nĐơn vị: VND"
//   "A. TỔNG CỘNG TÀI SẢN\nHợp nhất\nQuý: Q3\nNăm: 2026\nĐơn vị: VND"
//   "Nợ xấu (NPL)\nChỉ số TTM\nQuý: Q1.2025\nĐơn vị: VND"
// Thứ tự cột không quan trọng; cột thừa (quý chưa có số, chỉ tiêu khác) bị bỏ qua. Loại file (doanh nghiệp/ngân hàng)
// nhận theo tên chỉ tiêu. Nhiều file cùng loại được ghép theo mã.
//
// Kỳ dùng để tính "trung bình 5 năm" (như file gốc): 4 năm tài chính gần nhất (Y-3 … Y) + kỳ gần nhất "L":
//   - khoản mục kết quả kinh doanh: TTM = tổng 4 quý gần nhất;
//   - khoản mục cân đối kế toán: số quý gần nhất.
// Mã nộp chậm 1 quý: lùi về 4 quý trước đó (cờ "stale"). Mã không có số quý (nhiều mã UPCoM): chỉ dùng 4 năm.
//
// Công thức điểm so với mốc:  điểm = cắt[0,10]( phần nguyên( 5 ± (x − mốc) / |mốc| × 10 ) )
//   (+ khi càng cao càng tốt, − với nợ, chi phí, P/E, P/B). Dùng |mốc| để mốc âm không bị đảo dấu.
// Thiếu dữ liệu → 0 điểm (như file gốc) và được đếm vào "thiếu". Tổng điểm quy về thang 0–100.
//
// Doanh nghiệp — mốc ngành: chỉ tiêu quy mô = trung bình các mã; tỷ số = Σ tử số / Σ mẫu số của cả ngành mỗi kỳ,
// rồi trung bình các kỳ. Khác file gốc (đã thống nhất): bỏ tiêu chí Vốn đầu tư; biên lãi gộp ngành = LN gộp / doanh thu
// (file gốc lỡ dùng LNST / doanh thu); không có chi phí lãi vay → 10 điểm khả năng trả lãi; mã lỗ → P/E 0 điểm;
// P/E, P/B dùng giá hiện tại (không trung bình 5 năm vì giá lịch sử chưa điều chỉnh chia tách).
//
// Ngân hàng — mốc = trung bình đơn giản các ngân hàng niêm yết (như file gốc). Trọng số: vĩ mô 10%, giá trị nội tại 15%,
// 65% chia đều cho các tiêu chí còn lại. Khác file gốc (đã thống nhất): bỏ 4 tiêu chí hoàn thành kế hoạch, dự phòng
// chung/cụ thể, dự phòng chứng khoán, kỳ hạn cho vay/tiền gửi, thanh khoản ngắn hạn, rủi ro tiền tệ/lãi suất, hệ số tạo
// vốn nội bộ; bỏ "chi phí quản lý/TOI" vì trùng CIR khi không tách được chi phí quản lý; bỏ điểm "tăng trưởng ngành"
// (như nhau với mọi ngân hàng nên không đổi thứ hạng). Số liệu thiếu được bù: tổng tài sản = nợ phải trả + VCSH;
// LNST năm cũ = LNTT × (LNST/LNTT năm gần nhất của chính ngân hàng, mặc định 0,8); CAR = 0 coi như chưa công bố.
window.VST = window.VST || {};

(function () {
  // ---------- Chỉ tiêu ----------

  // key → mẫu tên chỉ tiêu (đã bỏ dấu, chữ thường, bỏ số thứ tự đầu dòng).
  // is: thuộc kết quả kinh doanh (cộng 4 quý thành TTM); còn lại lấy số cuối kỳ.
  // zero: số 0 coi như thiếu (chỉ tiêu chỉ công bố một số kỳ); back: kỳ L được lùi tối đa n quý để tìm số.
  // Chỉ tiêu bổ sung: tùy chọn, không làm file thiếu cột bị cảnh báo.
  function extraFields(list) { return list.map((f) => Object.assign({ optional: true, extra: true }, f)); }
  // Dùng chung doanh nghiệp + ngân hàng. "Lợi ích cổ đông không kiểm soát" lấy dòng trên cân đối kế toán (số dư).
  // Tên "… cổ đông của công ty mẹ" bị metricName cắt ở "công ty mẹ" nên mẫu chấp nhận cả phần đã cắt.
  // File ngân hàng FiinPro ghi dòng con "16. Cổ đông của Công ty mẹ" (dưới LNST) → sau khi cắt còn "co dong cua".
  const SHARED_EXTRA = extraFields([
    { key: 'niP', is: true, label: 'Lợi nhuận sau thuế của cổ đông công ty mẹ', re: /^(loi nhuan (sau thue )?(thuoc |cua |danh cho )?co dong( cua)?( cong ty me)?|co dong cua( cong ty me)?)$/ },
    { key: 'div', is: true, label: 'Cổ tức đã trả', re: /^(co tuc da tra|co tuc,? loi nhuan da tra cho chu so huu|co tuc tra cho co dong,? loi nhuan da chia)/ },
    { key: 'mi', label: 'Lợi ích cổ đông không kiểm soát', re: /^loi ich (cua )?co dong (khong kiem soat|thieu so)$/ },
  ]);

  const CORP_FIELDS = [
    { key: 'rev', is: true, label: 'Doanh thu bán hàng và cung cấp dịch vụ', re: /^doanh thu (thuan )?(ve )?ban hang va cung cap dich vu$/ },
    { key: 'gp', is: true, label: 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ', re: /^loi nhuan gop/ },
    { key: 'sell', is: true, label: 'Chi phí bán hàng', re: /^chi phi ban hang$/ },
    { key: 'admin', is: true, label: 'Chi phí quản lý doanh nghiệp', re: /^chi phi quan ly doanh nghiep$/ },
    { key: 'int', is: true, label: 'Chi phí lãi vay', re: /chi phi lai vay$/ },
    { key: 'ni', is: true, label: 'Lợi nhuận sau thuế thu nhập doanh nghiệp', re: /^loi nhuan sau thue thu nhap doanh nghiep$/ },
    { key: 'ta', label: 'Tổng cộng tài sản', re: /^tong (cong )?tai san$/ },
    { key: 'ca', label: 'Tài sản ngắn hạn', re: /^tai san ngan han$/ },
    { key: 'inv', label: 'Hàng tồn kho, ròng', re: /^hang ton kho/ },
    { key: 'tl', label: 'Nợ phải trả', re: /^no phai tra$/ },
    { key: 'cl', label: 'Nợ ngắn hạn', re: /^no ngan han$/ },
    { key: 'll', label: 'Nợ dài hạn', re: /^no dai han$/ },
    { key: 'eq', label: 'Vốn chủ sở hữu', re: /^von chu so huu$/ },
    { key: 'shares', label: 'Số cổ phiếu lưu hành', re: /^so (luong )?co phieu (dang )?luu hanh/, noPeriod: true },
  ].concat(extraFields([
    // Chỉ tiêu bổ sung cho định giá (js/valuation.js) — không dùng chấm điểm; thường nạp bằng file FiinPro riêng.
    // Dòng tiền theo quý phải là số từng quý (không lũy kế). "(GT)" = lưu chuyển tiền tệ gián tiếp.
    { key: 'cfo', is: true, label: 'Lưu chuyển tiền thuần từ hoạt động kinh doanh', re: /^luu chuyen tien thuan tu (cac )?hoat dong kinh doanh/ },
    { key: 'dep', is: true, label: 'Khấu hao TSCĐ và BĐSĐT', re: /^khau hao tscd/ },
    { key: 'capex', is: true, label: 'Tiền chi để mua sắm, xây dựng TSCĐ', re: /^tien chi (de |cho viec )?mua sam,? xay dung tscd/ },
    { key: 'sellFA', is: true, label: 'Tiền thu từ thanh lý, nhượng bán TSCĐ', re: /^tien thu tu thanh ly,? nhuong ban tscd/ },
    { key: 'borrow', is: true, label: 'Tiền thu được các khoản đi vay', re: /^tien thu (duoc cac khoan|tu) di vay/ },
    { key: 'repay', is: true, label: 'Tiền trả nợ gốc vay', re: /^tien (chi )?tra no goc vay/ },
    { key: 'opi', is: true, label: 'Lợi nhuận thuần từ hoạt động kinh doanh', re: /^loi nhuan thuan tu hoat dong kinh doanh$/ },
    { key: 'pbt', is: true, label: 'Tổng lợi nhuận trước thuế', re: /^tong loi nhuan (ke toan )?truoc thue$/ },
    { key: 'tax', is: true, label: 'Chi phí thuế thu nhập doanh nghiệp', re: /^chi phi thue (thu nhap doanh nghiep|tndn)$/ },
    { key: 'finrev', is: true, label: 'Doanh thu hoạt động tài chính', re: /^doanh thu hoat dong tai chinh$/ },
    { key: 'cash', label: 'Tiền và tương đương tiền', re: /^tien va (cac khoan )?tuong duong tien$/ },
    { key: 'sti', label: 'Đầu tư tài chính ngắn hạn', re: /^(dau tu tai chinh ngan han|cac khoan dau tu tai chinh ngan han)$/ },
    { key: 'std', label: 'Vay và nợ thuê tài chính ngắn hạn', re: /^vay va no (thue tai chinh )?ngan han$/ },
    { key: 'ltd', label: 'Vay và nợ thuê tài chính dài hạn', re: /^vay va no (thue tai chinh )?dai han$/ },
    // Chất lượng tài sản (js/asset-quality.js) — cân đối kế toán, số dư cuối kỳ.
    { key: 'recv', label: 'Các khoản phải thu ngắn hạn', re: /^cac khoan phai thu ngan han$/ },
    { key: 'custRec', label: 'Phải thu ngắn hạn của khách hàng', re: /^phai thu (ngan han )?(cua )?khach hang( ngan han)?$/ },
    { key: 'prepay', label: 'Trả trước cho người bán ngắn hạn', re: /^tra truoc cho nguoi ban( ngan han)?$/ },
    { key: 'loanRec', label: 'Phải thu về cho vay ngắn hạn', re: /^phai thu ve cho vay( ngan han)?$/ },
    { key: 'otherRec', label: 'Phải thu ngắn hạn khác', re: /^phai thu (ngan han )?khac$/ },
    { key: 'badDebt', label: 'Dự phòng phải thu ngắn hạn khó đòi', re: /^du phong (cac khoan )?phai thu ngan han kho doi/ },
    { key: 'recvL', label: 'Các khoản phải thu dài hạn', re: /^cac khoan phai thu dai han$/ },
    { key: 'invProv', label: 'Dự phòng giảm giá hàng tồn kho', re: /^du phong giam gia hang ton kho$/ },
    { key: 'fa', label: 'Tài sản cố định', re: /^tai san co dinh$/ },
    { key: 'cip', label: 'Tài sản dở dang dài hạn', re: /^(tai san do dang dai han|chi phi xay dung co ban do dang)$/ },
    { key: 'gw', label: 'Lợi thế thương mại', re: /^loi the thuong mai$/ },
    { key: 'pay', label: 'Phải trả người bán ngắn hạn', re: /^phai tra (cho )?nguoi ban( ngan han)?$/ },
    { key: 'advCust', label: 'Người mua trả tiền trước ngắn hạn', re: /^nguoi mua tra tien truoc( ngan han)?$/ },
  ]), SHARED_EXTRA);

  const BANK_FIELDS = [
    { key: 'ii', is: true, label: 'Thu nhập lãi và các khoản thu nhập tương tự', re: /^thu nhap lai va cac khoan thu nhap tuong tu$/ },
    { key: 'ie', is: true, label: 'Chi phí lãi và các chi phí tương tự', re: /^chi phi lai va cac chi phi tuong tu$/ },
    { key: 'nii', is: true, label: 'Thu nhập lãi thuần', re: /^thu nhap lai thuan$/, optional: true },
    { key: 'fee', is: true, label: 'Lãi thuần từ hoạt động dịch vụ', re: /^lai thuan tu hoat dong dich vu$/ },
    { key: 'tsec', is: true, label: 'Lãi/lỗ thuần từ mua bán chứng khoán kinh doanh', re: /^lai\/lo thuan tu mua ban chung khoan kinh doanh$/ },
    { key: 'isec', is: true, label: 'Lãi/lỗ thuần từ mua bán chứng khoán đầu tư', re: /^lai\/lo thuan tu mua ban chung khoan dau tu$/ },
    { key: 'toi', is: true, label: 'Tổng thu nhập hoạt động', re: /^tong thu nhap hoat dong$/ },
    { key: 'opex', is: true, label: 'Chi phí hoạt động', re: /^chi phi hoat dong$/ },
    { key: 'prov', is: true, label: 'Chi phí dự phòng rủi ro tín dụng', re: /^chi phi du phong rui ro tin dung$/ },
    { key: 'pbt', is: true, label: 'Tổng lợi nhuận trước thuế', re: /^tong loi nhuan truoc thue$/ },
    { key: 'ni', is: true, label: 'Lợi nhuận sau thuế', re: /^loi nhuan sau thue( thu nhap doanh nghiep)?$/ },
    { key: 'ta', label: 'Tổng tài sản', re: /^tong (cong )?tai san$/, optional: true },
    { key: 'cash', label: 'Tiền mặt, vàng bạc, đá quý', re: /^tien mat, vang bac, da quy$/ },
    { key: 'sbv', label: 'Tiền gửi tại Ngân hàng Nhà nước', re: /^tien gui tai ngan hang nha nuoc/ },
    { key: 'ib', label: 'Tiền gửi tại và cho vay các TCTD khác', re: /^tien gui (tai )?(cac tctd|cac to chuc tin dung) khac va cho vay/ },
    { key: 'tsecB', label: 'Chứng khoán kinh doanh', re: /^chung khoan kinh doanh$/ },
    { key: 'isecB', label: 'Chứng khoán đầu tư', re: /^chung khoan dau tu$/ },
    { key: 'loans', label: 'Cho vay khách hàng', re: /^cho vay khach hang$/ },
    { key: 'llp', label: 'Dự phòng rủi ro cho vay khách hàng', re: /^du phong rui ro cho vay khach hang$/ },
    { key: 'intrec', label: 'Các khoản lãi và phí phải thu', re: /^cac khoan lai (va|,) ?phi phai thu$/ },
    { key: 'rec', label: 'Các khoản phải thu', re: /^cac khoan phai thu$/ },
    { key: 'tl', label: 'Tổng nợ phải trả', re: /^(tong )?no phai tra$/ },
    { key: 'ibdep', label: 'Tiền gửi và vay các TCTD khác', re: /^tien gui va vay cac (tctd|to chuc tin dung) khac$/ },
    { key: 'dep', label: 'Tiền gửi của khách hàng', re: /^tien gui cua khach hang$/ },
    { key: 'eq', label: 'Vốn chủ sở hữu', re: /^von chu so huu$/ },
    { key: 'npl2', label: 'Nợ cần chú ý (nhóm 2)', re: /^no can chu y$/ },
    { key: 'npl', label: 'Nợ xấu', re: /^no xau( \(npl\))?$/ },
    { key: 'npl3', label: 'Nợ dưới tiêu chuẩn', re: /^no duoi tieu chuan$/, optional: true },
    { key: 'npl4', label: 'Nợ nghi ngờ', re: /^no nghi ngo$/, optional: true },
    { key: 'npl5', label: 'Nợ có khả năng mất vốn', re: /^no co kha nang mat von$/, optional: true },
    { key: 'casa', label: 'Tiền gửi không kỳ hạn', re: /^tien gui khong ky han$/ },
    { key: 'car', label: 'Tỷ lệ an toàn vốn (CAR)', re: /^(car|ty le an toan von( \(car\))?)$/, zero: true, back: 3 },
    { key: 'shares', label: 'Số cổ phiếu lưu hành', re: /^so (luong )?co phieu (dang )?luu hanh/, noPeriod: true },
  ].concat(SHARED_EXTRA);

  // Công ty chứng khoán: không chấm điểm, chỉ dùng cho mục Nền cơ bản của báo cáo kỹ thuật (js/broker-fund.js).
  // Mẫu so trên tên đã bỏ dấu câu (secName): "Lãi từ … thông qua lãi/lỗ ( FVTPL)" và "… lãi lỗ (FVTPL)" là một; dòng lãi và dòng lỗ FVTPL không lẫn nhau.
  const SEC_FIELDS = [
    { key: 'rev', is: true, label: 'Doanh thu hoạt động', re: /^((tong )?cong |tong )?doanh thu (thuan )?(ve |tu )?hoat dong( kinh doanh)?$/ },
    { key: 'brok', is: true, label: 'Doanh thu nghiệp vụ môi giới chứng khoán', re: /^doanh thu (tu )?(nghiep vu |hoat dong )?moi gioi( chung khoan)?/ },
    { key: 'lend', is: true, label: 'Lãi từ các khoản cho vay và phải thu', re: /^lai tu (cac )?khoan cho vay/ },
    { key: 'fvG', is: true, label: 'Lãi từ các tài sản tài chính ghi nhận thông qua lãi/lỗ (FVTPL)', re: /^lai tu (cac )?tai san tai chinh (ghi nhan )?thong qua lai lo/ },
    { key: 'fvL', is: true, label: 'Lỗ các tài sản tài chính ghi nhận thông qua lãi lỗ (FVTPL)', re: /^lo (tu )?(cac )?tai san tai chinh (ghi nhan )?thong qua lai lo/ },
    { key: 'ni', is: true, label: 'Lợi nhuận sau thuế', re: /^(tong )?loi nhuan (ke toan )?sau thue( thu nhap doanh nghiep| tndn)?$/ },
    { key: 'loans', label: 'Các khoản cho vay', re: /^cac khoan cho vay( ngan han| rong)?$/ },
    { key: 'tl', label: 'Nợ phải trả', re: /^(tong )?(cong )?no phai tra$/ },
    { key: 'eq', label: 'Vốn chủ sở hữu', re: /^(tong )?(cong )?von chu so huu$/ },
    { key: 'shares', label: 'Số cổ phiếu lưu hành', re: /^so (luong )?co phieu (dang )?luu hanh/, noPeriod: true },
  ].concat(SHARED_EXTRA);
  function secName(n) { return n.replace(/[^a-z0-9]+/g, ' ').trim(); }
  const SEC_ONLY = SEC_FIELDS.filter((f) => ['brok', 'lend', 'fvG', 'fvL'].indexOf(f.key) >= 0);

  // Bảng này là của công ty chứng khoán: có chỉ tiêu riêng của ngành, hoặc phần lớn dòng là công ty tên "Chứng khoán" (file bổ sung chỉ có nợ, vốn, LNST).
  function isBrokerTable(names, rows, hi) {
    if (names.some((n) => /^doanh thu (thuan )?(ve )?ban hang/.test(n))) return false;
    if (names.some((n) => { const s = secName(n); return SEC_ONLY.some((f) => f.re.test(s)); })) return true;
    const j = (rows[hi] || []).findIndex((h) => /^ten( cong ty)?$/.test(fold(h)));
    const l = j < 0 ? [] : rows.slice(hi + 1).map((r) => fold(r && r[j])).filter(Boolean);
    return l.length > 0 && l.filter((x) => /chung khoan/.test(x)).length >= l.length * 0.6;
  }

  function fieldMap(list) { const m = {}; list.forEach(function (f) { m[f.key] = f; }); return m; }

  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Tên chỉ tiêu (dòng đầu tiêu đề) → bỏ "1.", "7.1.", "A.", "II.", "Trong đó:".
  function metricName(head) {
    let s = fold(String(head).split(/\r?\n/)[0]);
    // Tiêu đề không xuống dòng (một số kiểu lưu CSV): cắt ở phần mô tả kỳ.
    s = s.split(/ (?=(hop nhat|cong ty me|rieng|quy:|nam:|don vi:|chi so ttm|chi so nam)\b)/)[0];
    s = s.replace(/^([a-z]|[ivx]+|\d+(\.\d+)*)\.\s*/, '').replace(/^trong do:\s*/, '');
    return s.trim();
  }

  // Kỳ trong tiêu đề: { y, q } — q = 0 là cả năm; null nếu không có.
  // Dạng FiinPro: "Quý: Hàng năm / Năm: 2025", "Quý: Q3 / Năm: 2026", "Chỉ số năm / Năm: 2025", "Chỉ số TTM / Quý: Q1.2025".
  function parsePeriod(head) {
    const s = fold(head);
    const qy = /quy:\s*q?\s*([1-4])\s*[./]\s*(\d{4})/.exec(s);
    if (qy) return { y: Number(qy[2]), q: Number(qy[1]) };
    const y = /nam:\s*(\d{4})/.exec(s);
    if (!y) return null;
    const q = /quy:\s*(hang nam|q?\s*([1-4]))/.exec(s);
    if (!q) return /chi so nam/.test(s) ? { y: Number(y[1]), q: 0 } : null;
    return { y: Number(y[1]), q: q[1] === 'hang nam' ? 0 : Number(q[2]) };
  }

  function periodKey(p) { return p.q ? p.y + 'Q' + p.q : String(p.y); }
  // Chỉ số quý liên tục (để lùi/tiến quý): y*4 + (q-1).
  function qIndex(y, q) { return y * 4 + q - 1; }
  function qFromIndex(i) { return { y: Math.floor(i / 4), q: (i % 4) + 1 }; }

  function toNumber(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).trim().replace(/\s/g, '');
    if (!s || s === '-' || s === '--' || /^n\/?a$/i.test(s)) return null;
    // "1.234.567" hoặc "1,234,567" → bỏ dấu phân cách nghìn; "(123)" → âm.
    let t = s.replace(/^\((.*)\)$/, '-$1');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
    else t = t.replace(/,/g, '');
    const n = Number(t);
    return isFinite(n) ? n : null;
  }

  function isHeaderSymbol(v) { return /^ma( ck| chung khoan)?$/.test(fold(v)); }

  // rows: mảng 2 chiều (mỗi phần tử là một dòng, như XLSX.utils.sheet_to_json(ws, { header: 1 })).
  // Trả về { kind: 'corp'|'bank'|'sec' (công ty chứng khoán, chỉ dùng cho báo cáo kỹ thuật), companies, columns, missing: [nhãn chỉ tiêu thiếu], others (sec: số mã khác ngành đã bỏ qua) } hoặc ném lỗi tiếng Việt.
  // opts.kind: ép loại file (dùng khi file bổ sung không có chỉ tiêu đặc trưng ngân hàng).
  function parseTable(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows)) throw new Error('File không có dữ liệu dạng bảng.');
    let hi = -1;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const r = rows[i] || [];
      if (r.some(isHeaderSymbol)) { hi = i; break; }
    }
    if (hi < 0) throw new Error('Không tìm thấy dòng tiêu đề có cột "Mã". Hãy dùng đúng file xuất từ FiinPro.');
    const head = rows[hi];
    const names = head.map((h) => (h == null ? '' : metricName(h)));
    const hasName = (re) => names.some((n) => re.test(n));
    let kind = opts.kind || 'corp';
    if (!opts.kind && hasName(/^(thu nhap lai thuan|tong thu nhap hoat dong|thu nhap lai va cac khoan thu nhap tuong tu|tien gui cua khach hang)$/)) kind = 'bank';
    else if (!opts.kind && isBrokerTable(names, rows, hi)) kind = 'sec';
    const FIELDS = MODELS[kind].FIELDS;

    const info = { symbol: -1, name: -1, exchange: -1, sector: -1 };
    const cols = []; // { j, key, pk }
    const found = {};
    head.forEach(function (h, j) {
      if (h == null) return;
      const f = fold(h);
      if (info.symbol < 0 && isHeaderSymbol(h)) { info.symbol = j; return; }
      if (info.name < 0 && /^ten( cong ty)?$/.test(f)) { info.name = j; return; }
      if (info.exchange < 0 && /^san( giao dich)?$/.test(f)) { info.exchange = j; return; }
      if (info.sector < 0 && /icb/.test(f) && /(l|cap:?\s*)2\b/.test(f)) { info.sector = j; return; }
      const nm = kind === 'sec' ? secName(names[j]) : names[j], fd = FIELDS.find((x) => x.re.test(nm));
      if (!fd) return;
      if (fd.noPeriod) {
        if (!found.shares) { cols.push({ j: j, key: 'shares', pk: '' }); found.shares = true; }
        return;
      }
      const p = parsePeriod(h);
      if (!p) return;
      const pk = periodKey(p);
      // Cùng chỉ tiêu + kỳ xuất hiện 2 lần: giữ cột đầu.
      if (cols.some((c) => c.key === fd.key && c.pk === pk)) return;
      cols.push({ j: j, key: fd.key, pk: pk });
      found[fd.key] = true;
    });
    // File bổ sung: chỉ có chỉ tiêu tùy chọn (dòng tiền, nợ vay…) — được ghép vào dữ liệu đã nạp, không cần cột ngành.
    // Công ty chứng khoán không có file bổ sung: thiếu doanh thu hoặc LNST (partial) thì trang ghép vào file chứng khoán đã nạp thay vì thay hẳn.
    const partial = kind === 'sec' && !(found.rev && found.ni);
    const supplement = kind !== 'sec' && !FIELDS.some((f) => !f.optional && found[f.key]) && cols.length > 0;
    if (kind === 'corp' && info.sector < 0 && !supplement) throw new Error('Thiếu cột "Phân ngành - ICB L2" (ngành cấp 2) trong file.');
    if (!cols.length) throw new Error('Không nhận ra chỉ tiêu nào trong file. Hãy dùng mẫu xuất FiinPro "DE - Doanh nghiệp".');

    const companies = [];
    // File chứng khoán hay lẫn doanh nghiệp, bảo hiểm (xuất cả nhóm Dịch vụ tài chính): chỉ giữ dòng có số của chỉ tiêu riêng ngành chứng khoán.
    const own = kind === 'sec' ? SEC_ONLY.map((f) => f.key).filter((k) => found[k]) : [];
    let others = 0;
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const sym = String(r[info.symbol] == null ? '' : r[info.symbol]).trim().toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(sym)) continue; // bỏ dòng trống, dòng chú thích cuối file
      const c = {
        kind: kind,
        symbol: sym,
        name: info.name >= 0 && r[info.name] != null ? String(r[info.name]).trim() : '',
        exchange: info.exchange >= 0 && r[info.exchange] != null ? currentExchange(r[info.symbol], normExchange(r[info.exchange])) : '',
        sector: info.sector >= 0 && r[info.sector] != null ? String(r[info.sector]).trim() : (kind === 'bank' ? 'Ngân hàng' : kind === 'sec' ? 'Dịch vụ tài chính' : ''),
        shares: null,
        v: {}, // v[key][periodKey] = số
      };
      cols.forEach(function (col) {
        const n = toNumber(r[col.j]);
        if (n == null) return;
        if (col.key === 'shares') { c.shares = n; return; }
        (c.v[col.key] || (c.v[col.key] = {}))[col.pk] = n;
      });
      if (kind === 'sec' && !Object.keys(c.v).length) continue; // có tên trong file nhưng không có số nào
      if (own.length && !own.some((k) => c.v[k])) { others++; continue; }
      companies.push(c);
    }
    if (kind === 'sec') lossPositive(companies);
    if (!companies.length) throw new Error('File không có dòng dữ liệu mã nào.');
    const missing = FIELDS.filter((f) => !found[f.key] && !f.optional).map((f) => f.label);
    return { kind: kind, companies: companies, columns: cols.length, missing: missing, supplement: supplement, partial: partial, others: others };
  }

  // Dòng lỗ FVTPL: FiinPro ghi số âm, nguồn khác ghi số dương. Lấy dấu của phần lớn các ô trong cả file làm quy ước rồi đưa về "lỗ là số dương";
  // ô trái dấu là hoàn nhập, thành số âm, nên lãi − lỗ luôn đúng (đã đối chiếu tổng 4 quý với số cả năm trên file thật).
  function lossPositive(list) {
    let a = 0;
    list.forEach((c) => Object.keys(c.v.fvL || {}).forEach((pk) => { a += Math.sign(c.v.fvL[pk]); }));
    if (a < 0) list.forEach((c) => Object.keys(c.v.fvL || {}).forEach((pk) => { c.v.fvL[pk] = -c.v.fvL[pk] || 0; }));
  }

  function normExchange(v) {
    const s = fold(v);
    if (/hose|hsx/.test(s)) return 'HOSE';
    if (/hnx/.test(s)) return 'HNX';
    if (/upcom/.test(s)) return 'UPCoM';
    if (/otc/.test(s)) return 'OTC';
    return String(v).trim();
  }

  // File xuất trước 28/12/2026 còn ghi HNX: các mã này nay ở HOSE (VST.exchanges).
  function currentExchange(sym, ex) {
    if (ex !== 'HNX' || !VST.exchanges || !VST.exchanges.switched()) return ex;
    return VST.exchanges.NAMES[VST.exchanges.of(String(sym || '').trim(), 'hnx')] || ex;
  }

  // Gộp nhiều bảng (nhiều file/sheet) theo mã: số liệu bảng sau bổ sung ô còn trống của bảng trước.
  function mergeCompanies(lists) {
    const by = {};
    const out = [];
    lists.forEach(function (list) {
      list.forEach(function (c) {
        const old = by[c.symbol];
        if (!old) { by[c.symbol] = c; out.push(c); return; }
        ['name', 'exchange', 'sector', 'kind'].forEach(function (k) { if (!old[k] && c[k]) old[k] = c[k]; });
        if (old.shares == null) old.shares = c.shares;
        Object.keys(c.v).forEach(function (k) {
          const dst = old.v[k] || (old.v[k] = {});
          Object.keys(c.v[k]).forEach(function (pk) { if (dst[pk] == null) dst[pk] = c.v[k][pk]; });
        });
      });
    });
    return out;
  }

  // Bản gọn của companies (sau mergeCompanies) để lưu bản xem chung: cols = các cột 'chỉ tiêu|kỳ', mỗi mã một dòng
  // [mã, tên, sàn, ngành, số CP, các giá trị theo cols]. unpack trả đúng companies ban đầu; sàn tính lại theo hôm nay.
  function packCompanies(companies) {
    const at = {}, cols = [];
    companies.forEach(function (c) {
      Object.keys(c.v).forEach(function (k) {
        Object.keys(c.v[k]).forEach(function (pk) { const id = k + '|' + pk; if (!(id in at)) { at[id] = cols.length; cols.push(id); } });
      });
    });
    const rows = companies.map(function (c) {
      const vals = new Array(cols.length).fill(null);
      Object.keys(c.v).forEach(function (k) { Object.keys(c.v[k]).forEach(function (pk) { vals[at[k + '|' + pk]] = c.v[k][pk]; }); });
      return [c.symbol, c.name, c.exchange, c.sector, c.shares, vals];
    });
    return { cols: cols, rows: rows };
  }
  function unpackCompanies(p, kind) {
    const cols = p.cols.map((id) => id.split('|'));
    return p.rows.map(function (r) {
      const v = {};
      r[5].forEach(function (x, i) { if (x != null) (v[cols[i][0]] || (v[cols[i][0]] = {}))[cols[i][1]] = x; });
      return { kind: kind, symbol: r[0], name: r[1] || '', exchange: currentExchange(r[0], r[2] || ''), sector: r[3] || '', shares: r[4] == null ? null : r[4], v: v };
    });
  }

  // ---------- Kỳ dữ liệu ----------

  // Năm tài chính gần nhất (Y) và quý gần nhất (cur) mà phần lớn các mã đã có số.
  // Quý/năm "có số" khi số mã có chỉ tiêu keys ≥ ratio × mức cao nhất của các kỳ cùng loại.
  function detectPeriods(companies, ratio, keys) {
    ratio = ratio == null ? 0.5 : ratio;
    keys = keys || MODELS.corp.periodKeys;
    const years = {}, quarters = {};
    companies.forEach(function (c) {
      const seen = {};
      keys.forEach(function (k) { Object.keys(c.v[k] || {}).forEach(function (pk) { seen[pk] = true; }); });
      Object.keys(seen).forEach(function (pk) {
        const m = /^(\d{4})(Q([1-4]))?$/.exec(pk);
        if (!m) return;
        if (m[3]) { const qi = qIndex(+m[1], +m[3]); quarters[qi] = (quarters[qi] || 0) + 1; }
        else years[m[1]] = (years[m[1]] || 0) + 1;
      });
    });
    const pick = function (obj) {
      const ks = Object.keys(obj).map(Number);
      if (!ks.length) return null;
      const max = Math.max.apply(null, ks.map((k) => obj[k]));
      const ok = ks.filter((k) => obj[k] >= ratio * max);
      return Math.max.apply(null, ok);
    };
    const y = pick(years);
    const cur = pick(quarters);
    return { year: y, quarter: cur == null ? null : qFromIndex(cur), quarterIndex: cur };
  }

  function quarterLabel(q) { return q ? 'Q' + q.q + '/' + q.y : ''; }

  // Chuẩn bị số liệu theo kỳ cho một mã. Trả về { periods: [...], get(p, key), prev(p, key), avg(p, key), latest(key), flags }.
  // periods: các kỳ dùng tính trung bình, ví dụ ['2022','2023','2024','2025','L'].
  function prepare(c, per, model) {
    model = model || MODELS.corp;
    const FIELD = model.FIELD;
    const flowKey = model.flowKey, stockKey = model.stockKey;
    const Y = per.year;
    const years = [Y - 3, Y - 2, Y - 1, Y];
    const flags = {};
    // Chỉ tiêu cân đối (số dư) thiếu cột năm thì lấy số cuối quý 4 cùng năm (file chỉ xuất theo quý).
    const val = function (key, pk) {
      const m = c.v[key];
      let v = m && m[pk] != null ? m[pk] : null;
      if (v == null && m && FIELD[key] && !FIELD[key].is && /^\d{4}$/.test(pk) && m[pk + 'Q4'] != null) v = m[pk + 'Q4'];
      return v === 0 && FIELD[key] && FIELD[key].zero ? null : v;
    };

    // TTM: 4 quý liên tiếp có chỉ tiêu dòng tiền chính, kết thúc ở quý hiện tại, hoặc lùi 1 quý (nộp chậm).
    let ttmEnd = null;
    if (per.quarterIndex != null) {
      for (let back = 0; back <= 1 && ttmEnd == null; back++) {
        const end = per.quarterIndex - back;
        let ok = true;
        for (let k = 0; k < 4; k++) {
          const q = qFromIndex(end - k);
          if (val(flowKey, q.y + 'Q' + q.q) == null) { ok = false; break; }
        }
        if (ok) ttmEnd = end;
      }
    }
    // Cân đối kế toán: quý hiện tại hoặc lùi 1 quý.
    let bsEnd = null;
    if (per.quarterIndex != null) {
      for (let back = 0; back <= 1 && bsEnd == null; back++) {
        const q = qFromIndex(per.quarterIndex - back);
        if (val(stockKey, q.y + 'Q' + q.q) != null) bsEnd = per.quarterIndex - back;
      }
    }
    if (per.quarterIndex != null) {
      if (ttmEnd == null && bsEnd == null) flags.annualOnly = true;
      else if ((ttmEnd != null && ttmEnd < per.quarterIndex) || (bsEnd != null && bsEnd < per.quarterIndex)) flags.stale = true;
    }

    const ttm = {};
    const ttmVal = function (key) {
      if (ttmEnd == null) return null;
      if (key in ttm) return ttm[key];
      let s = 0, any = false;
      for (let k = 0; k < 4; k++) {
        const q = qFromIndex(ttmEnd - k);
        const v = val(key, q.y + 'Q' + q.q);
        if (v != null) { s += v; any = true; }
      }
      return (ttm[key] = any ? s : null);
    };
    const bsQ = bsEnd == null ? null : qFromIndex(bsEnd);

    // Giá trị gốc ở kỳ p (năm 'YYYY' hoặc 'L').
    const raw = function (p, key) {
      const f = FIELD[key];
      if (!f) return null;
      if (p === 'L') {
        if (f.is) return ttmVal(key);
        if (bsEnd == null) return null;
        for (let b = 0; b <= (f.back || 0); b++) {
          const q = qFromIndex(bsEnd - b);
          const v = val(key, q.y + 'Q' + q.q);
          if (v != null) return v;
        }
        return null;
      }
      return val(key, p);
    };
    const prevOf = function (p) { return p === 'L' ? String(Y) : String(Number(p) - 1); };

    const P = {
      periods: years.map(String),
      flags: flags,
      ttmEnd: ttmEnd == null ? null : qFromIndex(ttmEnd),
      bsEnd: bsQ,
      raw: raw,
    };
    // Giá trị (có dẫn xuất theo mô hình).
    P.get = function (p, key) { return model.derive ? model.derive(P, p, key, raw) : raw(p, key); };
    // Giá trị kỳ trước (năm y → y−1; kỳ L → năm Y, như file gốc).
    P.prev = function (p, key) { return P.get(prevOf(p), key); };
    // Bình quân đầu kỳ – cuối kỳ (cho khoản mục cân đối); thiếu đầu kỳ thì lấy cuối kỳ.
    P.avg = function (p, key) {
      const a = P.get(p, key);
      if (a == null) return null;
      const b = P.prev(p, key);
      return b == null ? a : (a + b) / 2;
    };
    // Kỳ L chỉ thêm khi có ít nhất TTM hoặc số quý cân đối; tiêu chí cần chỉ tiêu nào mà kỳ L thiếu thì tự bỏ qua.
    if (ttmEnd != null || bsEnd != null) P.periods.push('L');
    // Số gần nhất: kỳ L nếu có, không thì năm Y.
    P.latest = function (key) {
      const l = P.periods.indexOf('L') >= 0 ? P.get('L', key) : null;
      return l != null ? l : P.get(String(Y), key);
    };
    return P;
  }

  // ---------- Công thức điểm ----------

  function absOrNull(v) { return v == null ? null : Math.abs(v); }
  function mean(a) {
    const b = a.filter((x) => x != null && isFinite(x));
    return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null;
  }
  function clampMark(v) {
    if (v == null || !isFinite(v)) return null;
    return Math.min(10, Math.max(0, Math.trunc(v)));
  }
  // Điểm so với mốc: 5 ± (x − mốc) / |mốc| × 10.
  function relMark(x, base, dir) {
    if (x == null || base == null || !isFinite(x) || !isFinite(base)) return null;
    // Mốc = 0 (ví dụ cả nhóm tăng trưởng 0%): bằng mốc 5đ, tốt hơn 10đ, kém hơn 0đ.
    if (base === 0) return x === 0 ? 5 : dir * x > 0 ? 10 : 0;
    return clampMark(5 + dir * (x - base) / Math.abs(base) * 10);
  }
  // Điểm theo ngưỡng: 5 + (x − mốc) / bước.
  function stepMark(x, base, step) {
    if (x == null || !isFinite(x)) return null;
    return clampMark(5 + (x - base) / step);
  }
  function div(n, d) { return n == null || d == null || !(d > 0) ? null : n / d; }
  function growth(n, d) { return n == null || d == null || !(d > 0) ? null : n / d - 1; }
  function sum() {
    let s = 0, any = false;
    for (let i = 0; i < arguments.length; i++) if (arguments[i] != null) { s += arguments[i]; any = true; }
    return any ? s : null;
  }

  // LNST thuộc cổ đông công ty mẹ ở kỳ p: cột riêng nếu file có (est = false); không thì ước
  // LNST × (1 − lợi ích CĐ không kiểm soát / VCSH) khi có số dư lợi ích CĐKKS (est = true); không có gì thêm → LNST tổng (est = null).
  function parentNi(P, p) {
    const own = P.get(p, 'niP');
    if (own != null) return { v: own, est: false };
    const ni = P.get(p, 'ni');
    if (ni == null) return null;
    const mi = P.get(p, 'mi'), eq = P.get(p, 'eq');
    if (mi != null && eq > 0 && mi >= 0 && mi < eq) return { v: ni * (1 - mi / eq), est: true };
    return { v: ni, est: null };
  }
  // VCSH thuộc cổ đông công ty mẹ = VCSH − lợi ích CĐ không kiểm soát (thiếu số dư → VCSH).
  function parentEq(P, p) {
    const eq = P.get(p, 'eq');
    if (eq == null) return null;
    const mi = P.get(p, 'mi');
    return mi != null && mi > 0 && mi < eq ? eq - mi : eq;
  }
  // Số gần nhất theo hàm f(P, kỳ): kỳ L nếu có số, không thì năm Y.
  function latestOf(P, f) {
    const l = P.periods.indexOf('L') >= 0 ? f(P, 'L') : null;
    if (l != null && (typeof l !== 'object' || l.v != null)) return l;
    return f(P, P.periods[P.periods.length - (P.periods.indexOf('L') >= 0 ? 2 : 1)]);
  }

  // Định giá chung: vốn hóa, EPS, BVPS, giá trị nội tại √(hệ số × EPS × BVPS) (đồng/cổ phiếu).
  // EPS, BVPS, P/E, P/B theo phần của cổ đông công ty mẹ (xem parentNi / parentEq).
  function valuation(c, P, price, ivFactor) {
    const pVnd = price > 0 ? price * 1000 : null;
    const sh = c.shares > 0 ? c.shares : null;
    const pn = latestOf(P, parentNi);
    const niL = pn ? pn.v : null, eqL = latestOf(P, parentEq);
    const cap = pVnd && sh ? pVnd * sh : null;
    const eps = sh && niL != null ? niL / sh : null;
    const bvps = sh && eqL != null ? eqL / sh : null;
    return {
      price: price > 0 ? price : null, pVnd: pVnd, cap: cap, niL: niL, eqL: eqL, eps: eps, bvps: bvps,
      pe: cap && niL > 0 ? cap / niL : null,
      pb: cap && eqL > 0 ? cap / eqL : null,
      iv: eps > 0 && bvps > 0 ? Math.sqrt(ivFactor * eps * bvps) : null,
      niParent: pn ? pn.est : null, // false = cột LNST công ty mẹ, true = ước tính, null = LNST tổng
    };
  }

  // ---------- Mô hình doanh nghiệp ----------

  // kind 'size'  : x = TB các kỳ của chỉ tiêu; ngành = TB các mã.
  // kind 'ratio' : x = TB các kỳ của tử/mẫu; ngành = TB các kỳ của Σtử/Σmẫu.
  // kind 'fixed' : ngưỡng cố định (CR, QR).  kind 'value': định giá theo giá hiện tại.
  // kind 'industry': điểm của cả ngành (giống nhau với mọi mã cùng ngành).
  const CORP_GROUPS = [
    { id: 'industry', label: 'Ngành' },
    { id: 'size', label: 'Quy mô' },
    { id: 'liquidity', label: 'Thanh khoản' },
    { id: 'efficiency', label: 'Hiệu quả' },
    { id: 'capital', label: 'Cơ cấu vốn' },
    { id: 'valuation', label: 'Định giá' },
  ];

  const CORP_CRITERIA = [
    { id: 'indShare', group: 'industry', kind: 'industry', label: 'Tỷ trọng doanh thu ngành / thị trường', fmt: 'pct' },
    { id: 'revShare', group: 'industry', kind: 'industry', label: 'Thị phần doanh thu trong ngành', fmt: 'pct' },
    { id: 'indRevG', group: 'industry', kind: 'industry', label: 'Tăng trưởng doanh thu ngành', fmt: 'pct' },
    { id: 'indRoe', group: 'industry', kind: 'industry', label: 'ROE ngành', fmt: 'pct' },
    { id: 'indRoa', group: 'industry', kind: 'industry', label: 'ROA ngành', fmt: 'pct' },
    { id: 'rev', group: 'size', kind: 'size', dir: 1, label: 'Doanh thu', fmt: 'bn' },
    { id: 'revG', group: 'size', kind: 'ratio', dir: 1, label: 'Tăng trưởng doanh thu', fmt: 'pct', growth: true },
    { id: 'ta', group: 'size', kind: 'size', dir: 1, label: 'Tổng tài sản', fmt: 'bn' },
    { id: 'ni', group: 'size', kind: 'size', dir: 1, label: 'Lợi nhuận sau thuế', fmt: 'bn' },
    { id: 'cr', group: 'liquidity', kind: 'fixed', label: 'Thanh toán hiện hành (CR)', fmt: 'x' },
    { id: 'qr', group: 'liquidity', kind: 'fixed', label: 'Thanh toán nhanh (QR)', fmt: 'x' },
    { id: 'wcts', group: 'liquidity', kind: 'ratio', dir: 1, label: 'Vốn lưu động / doanh thu', fmt: 'pct' },
    { id: 'intc', group: 'liquidity', kind: 'ratio', dir: 1, label: 'Khả năng trả lãi vay (EBIT / lãi vay)', fmt: 'x' },
    { id: 'roe', group: 'efficiency', kind: 'ratio', dir: 1, label: 'ROE', fmt: 'pct' },
    { id: 'roa', group: 'efficiency', kind: 'ratio', dir: 1, label: 'ROA', fmt: 'pct' },
    { id: 'gm', group: 'efficiency', kind: 'ratio', dir: 1, label: 'Biên lợi nhuận gộp', fmt: 'pct' },
    { id: 'at', group: 'efficiency', kind: 'ratio', dir: 1, label: 'Vòng quay tài sản', fmt: 'x' },
    { id: 'le', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ phải trả / VCSH', fmt: 'x' },
    { id: 'cle', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ ngắn hạn / VCSH', fmt: 'x' },
    { id: 'lle', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ dài hạn / VCSH', fmt: 'x' },
    { id: 'pe', group: 'valuation', kind: 'value', dir: -1, label: 'P/E', fmt: 'x' },
    { id: 'pb', group: 'valuation', kind: 'value', dir: -1, label: 'P/B', fmt: 'x' },
    { id: 'iv', group: 'valuation', kind: 'value', label: 'Giá so với giá trị nội tại', fmt: 'vnd' },
  ];

  // Tử số / mẫu số theo kỳ cho tiêu chí 'ratio' (g(k) lấy giá trị chỉ tiêu ở kỳ đang xét).
  // Mẫu số phải > 0 (riêng tăng trưởng: doanh thu kỳ trước > 0).
  const CORP_RATIO = {
    revG: function (g) { return [g('rev'), g('revPrev')]; },
    wcts: function (g) { const ca = g('ca'), cl = g('cl'); return [ca == null || cl == null ? null : ca - cl, g('rev')]; },
    intc: function (g) { return [g('ebit'), absOrNull(g('int'))]; },
    roe: function (g) { return [g('ni'), g('eq')]; },
    roa: function (g) { return [g('ni'), g('ta')]; },
    gm: function (g) { return [g('gp'), g('rev')]; },
    at: function (g) { return [g('rev'), g('ta')]; },
    le: function (g) { return [g('tl'), g('eq')]; },
    cle: function (g) { return [g('cl'), g('eq')]; },
    lle: function (g) { return [g('ll'), g('eq')]; },
    cr: function (g) { return [g('ca'), g('cl')]; },
    qr: function (g) { const ca = g('ca'); return [ca == null ? null : ca - (g('inv') || 0), g('cl')]; },
  };

  function corpDerive(P, p, key, raw) {
    if (key === 'ebit') {
      const gp = raw(p, 'gp');
      if (gp == null) return null;
      return gp - Math.abs(raw(p, 'sell') || 0) - Math.abs(raw(p, 'admin') || 0);
    }
    // Tăng trưởng của TTM so với năm Y (như file gốc); của năm y so với năm y−1.
    if (key === 'revPrev') return raw(p === 'L' ? String(P.periods[3]) : String(Number(p) - 1), 'rev');
    return raw(p, key);
  }

  function corpRatioAt(id, P, p) {
    const nd = CORP_RATIO[id](function (k) { return P.get(p, k); });
    const n = nd[0], d = nd[1];
    if (n == null || d == null || !(d > 0)) return null;
    return { n: n, d: d, v: id === 'revG' ? n / d - 1 : n / d };
  }

  function scoreCorp(companies, opts, per) {
    const W = opts.weights || {};
    const macro = opts.macro == null ? 7 : opts.macro;
    const ivFactor = opts.ivFactor == null ? 30 : opts.ivFactor;
    const prices = opts.prices || {};
    const excl = (opts.excludeSectors || []).map(fold);
    const model = MODELS.corp;

    // Lọc mã: bỏ ngành loại trừ (ngân hàng, bảo hiểm…) và mã không có doanh thu kỳ nào (quỹ ETF, công ty chứng khoán).
    const excluded = [];
    const list = [];
    companies.forEach(function (c) {
      if (excl.indexOf(fold(c.sector)) >= 0) { excluded.push({ symbol: c.symbol, reason: 'sector' }); return; }
      if (!c.sector) { excluded.push({ symbol: c.symbol, reason: 'noSector' }); return; }
      const P = prepare(c, per, model);
      const hasRev = P.periods.some((p) => P.get(p, 'rev') != null && P.get(p, 'rev') !== 0);
      if (!hasRev) { excluded.push({ symbol: c.symbol, reason: 'noData' }); return; }
      list.push({ c: c, P: P });
    });

    // Giá trị của mã cho từng tiêu chí.
    list.forEach(function (it) {
      const P = it.P, c = it.c;
      const x = {};
      ['rev', 'ta', 'ni'].forEach(function (k) { x[k] = mean(P.periods.map((p) => P.get(p, k))); });
      Object.keys(CORP_RATIO).forEach(function (id) {
        x[id] = mean(P.periods.map(function (p) { const r = corpRatioAt(id, P, p); return r ? r.v : null; }));
      });
      // Không có chi phí lãi vay kỳ nào (nhưng có LN gộp) → không vay nợ.
      it.noDebt = x.intc == null && P.periods.every((p) => !P.get(p, 'int')) && P.periods.some((p) => P.get(p, 'gp') != null);
      it.val = valuation(c, P, prices[c.symbol], ivFactor);
      it.revL = P.latest('rev');
      x.pe = it.val.pe; x.pb = it.val.pb; x.iv = it.val.pVnd;
      it.x = x;
    });

    // Mốc ngành.
    const bySector = {};
    list.forEach(function (it) { (bySector[it.c.sector] || (bySector[it.c.sector] = [])).push(it); });
    const allPeriods = [String(per.year - 3), String(per.year - 2), String(per.year - 1), String(per.year), 'L'];
    const marketRev = list.reduce((s, it) => s + (it.revL > 0 ? it.revL : 0), 0);
    const industries = {};
    Object.keys(bySector).forEach(function (name) {
      const items = bySector[name];
      const b = {};
      ['rev', 'ta', 'ni'].forEach(function (k) { b[k] = mean(items.map((it) => it.x[k])); });
      Object.keys(CORP_RATIO).forEach(function (id) {
        b[id] = mean(allPeriods.map(function (p) {
          let n = 0, d = 0, cnt = 0;
          items.forEach(function (it) {
            if (it.P.periods.indexOf(p) < 0) return;
            const r = corpRatioAt(id, it.P, p);
            if (r) { n += r.n; d += r.d; cnt++; }
          });
          if (!cnt || !(d > 0)) return null;
          return id === 'revG' ? n / d - 1 : n / d;
        }));
      });
      // P/E, P/B ngành = Σ vốn hóa / Σ LNST (hoặc VCSH) của các mã có lãi (VCSH dương) và có giá.
      let cap1 = 0, ni1 = 0, cap2 = 0, eq2 = 0;
      items.forEach(function (it) {
        const v = it.val;
        if (!v.cap) return;
        if (v.niL > 0) { cap1 += v.cap; ni1 += v.niL; }
        if (v.eqL > 0) { cap2 += v.cap; eq2 += v.eqL; }
      });
      b.pe = ni1 > 0 ? cap1 / ni1 : null;
      b.pb = eq2 > 0 ? cap2 / eq2 : null;
      const revSum = items.reduce((s, it) => s + (it.revL > 0 ? it.revL : 0), 0);
      b.revSum = revSum;
      b.share = marketRev > 0 ? revSum / marketRev : null;
      b.count = items.length;
      industries[name] = b;
    });

    const rows = list.map(function (it) {
      const b = industries[it.c.sector];
      const x = it.x;
      const m = {}; // id → { x, base, mark }
      const put = function (id, xv, base, mark) { m[id] = { x: xv, base: base, mark: mark }; };
      const revShare = b.revSum > 0 && it.revL != null ? it.revL / b.revSum : null;
      put('indShare', b.share, 0.05, stepMark(b.share, 0.025, 0.005));
      put('revShare', revShare, 0.2, stepMark(revShare, 0.1, 0.02));
      put('indRevG', b.revG, 0.1, stepMark(b.revG, 0.05, 0.01));
      put('indRoe', b.roe, 0.2, stepMark(b.roe, 0.1, 0.02));
      put('indRoa', b.roa, 0.1, stepMark(b.roa, 0.05, 0.01));
      put('cr', x.cr, 1, stepMark(x.cr, 0.5, 0.1));
      put('qr', x.qr, 0.5, stepMark(x.qr, 0.25, 0.05));
      CORP_CRITERIA.forEach(function (cr) {
        if (cr.kind === 'size' || cr.kind === 'ratio') put(cr.id, x[cr.id], b[cr.id], relMark(x[cr.id], b[cr.id], cr.dir));
      });
      if (it.noDebt) m.intc.mark = 10;
      putValuation(put, x, b, it.val);
      return finishRow(it, m, W, macro, model);
    });
    return finishResult(rows, industries, per, excluded);
  }

  // Định giá: mã lỗ / VCSH âm → không có P/E, P/B (0 điểm) — không để P/E âm thành "rẻ".
  function putValuation(put, x, b, val) {
    put('pe', x.pe, b.pe, x.pe == null ? null : relMark(x.pe, b.pe, -1));
    put('pb', x.pb, b.pb, x.pb == null ? null : relMark(x.pb, b.pb, -1));
    put('iv', val.pVnd, val.iv, val.iv ? relMark(val.pVnd, val.iv, -1) : null);
  }

  // Tổng điểm (0–100), điểm nhóm (0–10), số tiêu chí thiếu, cờ.
  function finishRow(it, m, W, macro, model) {
    const other = model.otherWeight;
    const wOf = (id) => (W[id] != null ? W[id] : other || 0);
    let sum = (W.macro || 0) * macro, totalW = W.macro || 0, missing = 0;
    const groups = {};
    model.GROUPS.forEach(function (g) { groups[g.id] = { s: 0, w: 0 }; });
    model.CRITERIA.forEach(function (cr) {
      const w = wOf(cr.id);
      const mk = m[cr.id] ? m[cr.id].mark : null;
      if (mk == null) missing++;
      const v = mk == null ? 0 : mk;
      sum += w * v;
      totalW += w;
      groups[cr.group].s += w * v;
      groups[cr.group].w += w;
    });
    const g = {};
    model.GROUPS.forEach(function (gr) { g[gr.id] = groups[gr.id].w ? groups[gr.id].s / groups[gr.id].w : null; });
    const flags = Object.assign({}, it.P.flags, it.flags || {});
    const v = it.val;
    if (!v.price) flags.noPrice = true;
    if (!(it.c.shares > 0)) flags.noShares = true;
    if (v.niParent === true) flags.niParentEst = true;
    return {
      kind: model.id, symbol: it.c.symbol, name: it.c.name, exchange: it.c.exchange, sector: it.c.sector,
      total: totalW ? (sum / totalW) * 10 : 0,
      groups: g, marks: m, missing: missing, flags: flags,
      price: v.price, iv: v.iv, pe: v.pe, pb: v.pb, cap: v.cap, eps: v.eps, bvps: v.bvps,
      ttmEnd: it.P.ttmEnd, bsEnd: it.P.bsEnd,
    };
  }

  function finishResult(rows, industries, per, excluded) {
    rows.sort((a, b) => b.total - a.total || a.symbol.localeCompare(b.symbol));
    rows.forEach(function (r, i) { r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1; });
    // Hạng trong ngành.
    const seen = {};
    rows.forEach(function (r) {
      const s = seen[r.sector] || (seen[r.sector] = { n: 0, last: null, rank: 0 });
      s.n++;
      if (s.last !== r.total) s.rank = s.n;
      s.last = r.total;
      r.sectorRank = s.rank;
      r.sectorCount = industries[r.sector].count;
    });
    return { rows: rows, industries: industries, period: per, excluded: excluded };
  }

  // ---------- Mô hình ngân hàng ----------

  const BANK_GROUPS = [
    { id: 'capital', label: 'Đủ vốn' },
    { id: 'asset', label: 'Chất lượng tài sản' },
    { id: 'mgmt', label: 'Quản trị' },
    { id: 'earn', label: 'Sinh lời' },
    { id: 'liq', label: 'Thanh khoản' },
    { id: 'valuation', label: 'Định giá' },
  ];

  // Mỗi tiêu chí: f(A, p) → giá trị ở kỳ p (A.get / A.prev / A.avg). x của ngân hàng = TB các kỳ; mốc = TB các ngân hàng.
  // Chi phí (lãi, hoạt động, dự phòng) trong FiinPro mang dấu âm → lấy trị tuyệt đối.
  const BANK_CRITERIA = [
    { id: 'le', group: 'capital', dir: -1, label: 'Nợ phải trả / VCSH', fmt: 'x', f: (A, p) => div(A.get(p, 'tl'), A.get(p, 'eq')) },
    { id: 'eqG', group: 'capital', dir: 1, label: 'Tăng trưởng VCSH', fmt: 'pct', f: (A, p) => growth(A.get(p, 'eq'), A.prev(p, 'eq')) },
    { id: 'eqA', group: 'capital', dir: 1, label: 'VCSH / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'eq'), A.get(p, 'ta')) },
    { id: 'car', group: 'capital', dir: 1, label: 'Hệ số an toàn vốn (CAR)', fmt: 'pct', f: (A, p) => A.get(p, 'car') },

    { id: 'creG', group: 'asset', dir: 1, label: 'Tăng trưởng tín dụng', fmt: 'pct', f: (A, p) => growth(A.get(p, 'loans'), A.prev(p, 'loans')) },
    { id: 'nplD', group: 'asset', dir: -1, label: 'Nợ xấu / Dư nợ', fmt: 'pct', f: (A, p) => div(A.get(p, 'npl'), A.get(p, 'loans')) },
    { id: 'ng2D', group: 'asset', dir: -1, label: 'Nợ nhóm 2 / Dư nợ', fmt: 'pct', f: (A, p) => div(A.get(p, 'npl2'), A.get(p, 'loans')) },
    { id: 'allCR', group: 'asset', dir: 1, label: 'LN trước dự phòng / Số dư dự phòng', fmt: 'x', f: (A, p) => div(A.get(p, 'ppop'), absOrNull(A.get(p, 'llp'))) },
    { id: 'allExp', group: 'asset', dir: 1, label: 'Số dư dự phòng / Dư nợ bình quân', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'llp')), A.avg(p, 'loans')) },
    { id: 'llr', group: 'asset', dir: 1, label: 'Bao phủ nợ xấu (dự phòng / nợ xấu)', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'llp')), A.get(p, 'npl')) },
    { id: 'badD', group: 'asset', dir: -1, label: 'Nợ xấu / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'npl'), A.get(p, 'ta')) },
    { id: 'allD', group: 'asset', dir: 1, label: 'Chi phí dự phòng / Dư nợ', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'prov')), A.get(p, 'loans')) },
    { id: 'allN', group: 'asset', dir: 1, label: 'Chi phí dự phòng / Nợ xấu', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'prov')), A.get(p, 'npl')) },
    { id: 'ldtlA', group: 'asset', dir: -1, label: 'Lãi và phí phải thu / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'intrec'), A.get(p, 'ta')) },
    { id: 'ptkA', group: 'asset', dir: -1, label: 'Các khoản phải thu / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'rec'), A.get(p, 'ta')) },

    { id: 'toiG', group: 'mgmt', dir: 1, label: 'Tăng trưởng tổng thu nhập hoạt động', fmt: 'pct', f: (A, p) => growth(A.get(p, 'toi'), A.prev(p, 'toi')) },
    { id: 'nonII', group: 'mgmt', dir: 1, label: 'Thu nhập ngoài lãi / Thu nhập lãi thuần', fmt: 'pct', f: (A, p) => div(A.get(p, 'nonii'), A.get(p, 'nii')) },
    { id: 'provG', group: 'mgmt', dir: 1, label: 'Tăng trưởng chi phí dự phòng', fmt: 'pct', f: (A, p) => growth(absOrNull(A.get(p, 'prov')), absOrNull(A.prev(p, 'prov'))) },
    { id: 'cptdA', group: 'mgmt', dir: -1, label: 'Chi phí lãi / Tổng tài sản bình quân', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'ie')), A.avg(p, 'ta')) },

    { id: 'roa', group: 'earn', dir: 1, label: 'ROA', fmt: 'pct', f: (A, p) => div(A.get(p, 'ni'), A.avg(p, 'ta')) },
    { id: 'roe', group: 'earn', dir: 1, label: 'ROE', fmt: 'pct', f: (A, p) => div(A.get(p, 'ni'), A.avg(p, 'eq')) },
    { id: 'nim', group: 'earn', dir: 1, label: 'NIM', fmt: 'pct', f: (A, p) => div(A.get(p, 'nii'), A.avg(p, 'ea')) },
    { id: 'nnim', group: 'earn', dir: 1, label: 'Biên thu nhập ngoài lãi (NNIM)', fmt: 'pct', f: (A, p) => div(A.get(p, 'nonii'), A.avg(p, 'ea')) },
    { id: 'cof', group: 'earn', dir: -1, label: 'Chi phí vốn (CoF)', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'ie')), A.avg(p, 'funding')) },
    { id: 'spread', group: 'earn', dir: 1, label: 'Khe hở lãi suất', fmt: 'pct', f: function (A, p) {
      const y = div(A.get(p, 'ii'), A.avg(p, 'ea')), c = div(absOrNull(A.get(p, 'ie')), A.avg(p, 'funding'));
      return y == null || c == null ? null : y - c;
    } },
    { id: 'cir', group: 'earn', dir: -1, label: 'CIR (chi phí hoạt động / TOI)', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'opex')), A.get(p, 'toi')) },
    { id: 'dpTS', group: 'earn', dir: 1, label: 'Chi phí dự phòng / Tổng tài sản bình quân', fmt: 'pct', f: (A, p) => div(absOrNull(A.get(p, 'prov')), A.avg(p, 'ta')) },
    { id: 'dir', group: 'earn', dir: -1, label: 'Số ngày lãi phải thu', fmt: 'num', f: function (A, p) {
      const r = div(A.get(p, 'intrec'), A.get(p, 'ii'));
      return r == null ? null : r * 365;
    } },
    { id: 'dvTOI', group: 'earn', dir: 1, label: 'Thu nhập dịch vụ / TOI', fmt: 'pct', f: (A, p) => div(A.get(p, 'fee'), A.get(p, 'toi')) },
    { id: 'kdTOI', group: 'earn', dir: 1, label: 'Thu nhập chứng khoán KD & ĐT / TOI', fmt: 'pct', f: (A, p) => div(sum(A.get(p, 'tsec'), A.get(p, 'isec')), A.get(p, 'toi')) },
    { id: 'ppopRoa', group: 'earn', dir: 1, label: 'LN trước dự phòng / Tổng tài sản BQ', fmt: 'pct', f: (A, p) => div(A.get(p, 'ppop'), A.avg(p, 'ta')) },

    { id: 'liqA', group: 'liq', dir: 1, label: 'Tài sản thanh khoản / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'liquid'), A.get(p, 'ta')) },
    { id: 'dbTG', group: 'liq', dir: 1, label: 'Tài sản thanh khoản / Tổng tiền gửi', fmt: 'pct', f: (A, p) => div(A.get(p, 'liquid'), A.get(p, 'funding')) },
    { id: 'ldr', group: 'liq', dir: -1, label: 'Cho vay / Tiền gửi (LDR)', fmt: 'pct', f: (A, p) => div(A.get(p, 'loans'), A.get(p, 'dep')) },
    { id: 'ldrR', group: 'liq', dir: -1, label: 'LDR ròng (sau dự phòng)', fmt: 'pct', f: function (A, p) {
      const l = A.get(p, 'loans');
      return div(l == null ? null : l - (absOrNull(A.get(p, 'llp')) || 0), A.get(p, 'dep'));
    } },
    { id: 'tgTS', group: 'liq', dir: 1, label: 'Tổng tiền gửi / Tổng tài sản', fmt: 'pct', f: (A, p) => div(A.get(p, 'funding'), A.get(p, 'ta')) },
    { id: 'tgLia', group: 'liq', dir: 1, label: 'Tổng tiền gửi / Nợ phải trả', fmt: 'pct', f: (A, p) => div(A.get(p, 'funding'), A.get(p, 'tl')) },
    { id: 'casa', group: 'liq', dir: 1, label: 'CASA', fmt: 'pct', f: (A, p) => div(A.get(p, 'casa'), A.get(p, 'dep')) },
    { id: 'casaG', group: 'liq', dir: 1, label: 'Tăng trưởng CASA', fmt: 'pct', f: (A, p) => growth(A.get(p, 'casa'), A.prev(p, 'casa')) },

    { id: 'pe', group: 'valuation', kind: 'value', dir: -1, label: 'P/E', fmt: 'x' },
    { id: 'pb', group: 'valuation', kind: 'value', dir: -1, label: 'P/B', fmt: 'x' },
    { id: 'iv', group: 'valuation', kind: 'value', label: 'Giá so với giá trị nội tại', fmt: 'vnd' },
  ];

  // Dẫn xuất cho ngân hàng (bù số thiếu, gộp chỉ tiêu).
  function bankDerive(P, p, key, raw) {
    const g = function (k) { return bankDerive(P, p, k, raw); };
    switch (key) {
      case 'ta': {
        const v = raw(p, 'ta');
        if (v != null) return v;
        const tl = raw(p, 'tl'), eq = raw(p, 'eq');
        return tl == null || eq == null ? null : tl + eq;
      }
      case 'ni': {
        const v = raw(p, 'ni');
        if (v != null) return v;
        const pbt = raw(p, 'pbt');
        return pbt == null ? null : pbt * P.taxKeep();
      }
      case 'nii': {
        const v = raw(p, 'nii');
        if (v != null) return v;
        const ii = raw(p, 'ii'), ie = raw(p, 'ie');
        return ii == null || ie == null ? null : ii - Math.abs(ie);
      }
      case 'nonii': {
        const toi = raw(p, 'toi'), nii = g('nii');
        return toi == null || nii == null ? null : toi - nii;
      }
      case 'ppop': {
        // LN thuần trước dự phòng = Tổng thu nhập hoạt động − Chi phí hoạt động.
        const toi = raw(p, 'toi'), opex = raw(p, 'opex');
        return toi == null || opex == null ? null : toi - Math.abs(opex);
      }
      case 'npl': {
        const v = raw(p, 'npl');
        if (v != null) return v;
        return sum(raw(p, 'npl3'), raw(p, 'npl4'), raw(p, 'npl5'));
      }
      case 'ea': // tài sản sinh lời: tiền gửi & cho vay TCTD + chứng khoán KD + chứng khoán ĐT + cho vay KH
        return raw(p, 'loans') == null ? null : sum(raw(p, 'ib'), raw(p, 'tsecB'), raw(p, 'isecB'), raw(p, 'loans'));
      case 'funding': // tổng tiền gửi: tiền gửi KH + tiền gửi và vay TCTD khác
        return raw(p, 'dep') == null ? null : sum(raw(p, 'dep'), raw(p, 'ibdep'));
      case 'liquid': // tài sản thanh khoản (gần đúng): tiền mặt + tiền gửi NHNN + tiền gửi & cho vay TCTD
        return sum(raw(p, 'cash'), raw(p, 'sbv'), raw(p, 'ib'));
      case 'car': {
        const v = raw(p, 'car');
        if (v == null) return null;
        return v > 1 ? v / 100 : v; // chấp nhận cả 0,12 lẫn 12 (%)
      }
      default:
        return raw(p, key);
    }
  }

  function scoreBank(companies, opts, per) {
    const W = opts.weights || {};
    const macro = opts.macro == null ? 7 : opts.macro;
    const ivFactor = opts.ivFactor == null ? 25 : opts.ivFactor;
    const prices = opts.prices || {};
    const listed = opts.listedExchanges || ['HOSE', 'HNX', 'UPCoM'];
    const model = MODELS.bank;
    const criteria = BANK_CRITERIA.filter((c) => c.f);

    const excluded = [];
    const list = [];
    companies.forEach(function (c) {
      if (listed.indexOf(c.exchange) < 0) { excluded.push({ symbol: c.symbol, reason: 'unlisted' }); return; }
      const P = prepare(c, per, model);
      // Tỷ lệ LNST / LNTT của chính ngân hàng (năm gần nhất có đủ 2 số), để ước LNST các năm file thiếu.
      let keep = null;
      P.taxKeep = function () {
        if (keep != null) return keep;
        keep = 0.8;
        for (const p of ['L'].concat(P.periods.slice().reverse())) {
          const ni = P.raw(p, 'ni'), pbt = P.raw(p, 'pbt');
          if (ni != null && pbt > 0 && ni / pbt > 0.5 && ni / pbt <= 1) { keep = ni / pbt; break; }
        }
        return keep;
      };
      const has = P.periods.some((p) => P.get(p, 'toi'));
      if (!has) { excluded.push({ symbol: c.symbol, reason: 'noData' }); return; }
      list.push({ c: c, P: P, flags: {} });
    });

    list.forEach(function (it) {
      const P = it.P;
      const x = {};
      criteria.forEach(function (cr) {
        x[cr.id] = mean(P.periods.map((p) => cr.f(P, p)));
      });
      // Ước lượng LNST các năm thiếu → gắn cờ để hiện ghi chú.
      if (P.periods.some((p) => P.raw(p, 'ni') == null && P.raw(p, 'pbt') != null)) it.flags.niEstimated = true;
      it.val = valuation(it.c, P, prices[it.c.symbol], ivFactor);
      x.pe = it.val.pe; x.pb = it.val.pb; x.iv = it.val.pVnd;
      it.x = x;
    });

    // Mốc = trung bình đơn giản các ngân hàng (như file gốc).
    const b = { count: list.length };
    criteria.forEach(function (cr) { b[cr.id] = mean(list.map((it) => it.x[cr.id])); });
    b.pe = mean(list.map((it) => it.x.pe));
    b.pb = mean(list.map((it) => it.x.pb));
    const industries = { 'Ngân hàng': b };

    const rows = list.map(function (it) {
      const x = it.x;
      const m = {};
      const put = function (id, xv, base, mark) { m[id] = { x: xv, base: base, mark: mark }; };
      criteria.forEach(function (cr) { put(cr.id, x[cr.id], b[cr.id], relMark(x[cr.id], b[cr.id], cr.dir)); });
      putValuation(put, x, b, it.val);
      it.c.sector = 'Ngân hàng';
      return finishRow(it, m, W, macro, model);
    });
    return finishResult(rows, industries, per, excluded);
  }

  // ---------- Mô hình ----------

  const MODELS = {
    // Chỉ đọc số cho báo cáo kỹ thuật, không có tiêu chí và không chấm điểm.
    sec: { id: 'sec', label: 'Công ty chứng khoán', FIELDS: SEC_FIELDS, FIELD: fieldMap(SEC_FIELDS), GROUPS: [], CRITERIA: [], periodKeys: ['rev', 'eq'], reportOnly: true },
    corp: {
      id: 'corp', label: 'Doanh nghiệp', FIELDS: CORP_FIELDS, FIELD: fieldMap(CORP_FIELDS),
      GROUPS: CORP_GROUPS, CRITERIA: CORP_CRITERIA, periodKeys: ['rev', 'ta'], flowKey: 'rev', stockKey: 'ta',
      derive: corpDerive, score: scoreCorp,
    },
    bank: {
      id: 'bank', label: 'Ngân hàng', FIELDS: BANK_FIELDS, FIELD: fieldMap(BANK_FIELDS),
      GROUPS: BANK_GROUPS, CRITERIA: BANK_CRITERIA, periodKeys: ['toi', 'eq'], flowKey: 'toi', stockKey: 'eq',
      derive: bankDerive, score: scoreBank,
      // Trọng số mặc định cho mọi tiêu chí không ghi riêng: 65% chia đều (như file gốc).
      otherWeight: 0.65 / (BANK_CRITERIA.length - 1),
    },
  };

  // Chấm điểm. companies: kết quả parseTable (đã gộp, cùng một loại). opts:
  //   kind ('corp' | 'bank', mặc định theo companies[0].kind), prices: { [mã]: giá nghìn đồng } — thiếu thì
  //   tiêu chí định giá 0 điểm; macro (0–10), ivFactor (hệ số giá trị nội tại), weights, excludeSectors, periodRatio.
  // Trả về { rows: [...] xếp theo tổng điểm giảm dần, industries: {...}, period, excluded: [...] }.
  function score(companies, opts) {
    opts = opts || {};
    const kind = opts.kind || (companies[0] && companies[0].kind) || 'corp';
    const model = MODELS[kind];
    const per = detectPeriods(companies, opts.periodRatio, model.periodKeys);
    if (per.year == null) throw new Error('File không có số liệu năm nào để chấm điểm.');
    return model.score(companies, opts, per);
  }

  VST.powerrank = {
    MODELS: MODELS,
    // Giữ tên cũ cho mô hình doanh nghiệp.
    FIELDS: CORP_FIELDS,
    GROUPS: CORP_GROUPS,
    CRITERIA: CORP_CRITERIA,
    parseTable: parseTable,
    mergeCompanies: mergeCompanies,
    packCompanies: packCompanies,
    unpackCompanies: unpackCompanies,
    detectPeriods: detectPeriods,
    score: score,
    quarterLabel: quarterLabel,
    // Dùng cho kiểm thử.
    _: { fold: fold, metricName: metricName, parsePeriod: parsePeriod, toNumber: toNumber, relMark: relMark, stepMark: stepMark, prepare: prepare, parentNi: parentNi, parentEq: parentEq, latestOf: latestOf },
  };
})();
