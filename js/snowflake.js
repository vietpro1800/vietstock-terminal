// Bông tuyết chấm điểm cơ bản một mã — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// 5 trục, mỗi trục 6 mục kiểm tra đạt / không đạt (điểm trục 0–6, tổng 0–30):
//   Định giá · Tăng trưởng · Hiệu quả · Sức khỏe tài chính · Cổ tức.
// Mục thiếu số liệu không tính điểm và được ghi rõ: "Cần tài khoản Pro" (bản miễn phí không có chỉ tiêu đó) hoặc
// "Thiếu dữ liệu" (có nguồn mà thiếu số). Không có dự báo của chuyên gia phân tích → trục Tăng trưởng dùng xu hướng
// các năm gần nhất (tăng trưởng kép 3 năm, 12 tháng gần nhất), không phải số dự phóng.
//
// Số liệu vào là một đối tượng chuẩn hóa `m` (mọi tỷ lệ dạng số thập phân, giá theo nghìn đồng, EPS/BVPS/DPS/giá trị
// hợp lý theo đồng/cổ phiếu), dựng bằng:
//   - fromFree(...)  : nguồn miễn phí cho mọi tài khoản — tỷ số quý gần nhất (kho vnstock-js ratios.json, mọi mã → trung vị
//                      ngành ICB cấp 2), P/E, P/B mới nhất (VNDirect/TCBS). Không có số nhiều năm, giá trị hợp lý, chỉ tiêu ngân hàng.
//   - fromFiin(...)  : số liệu FiinPro đã nạp ở trang Xếp hạng cơ bản (VST.powerrank) + giá trị hợp lý (VST.valuation).
//                      buildFiin(...) dựng cho mọi mã rồi điền trung vị ngành (doanh nghiệp) / các ngân hàng.
// withPrice(m, giá) tính lại P/E, P/B, lợi suất cổ tức, tỷ lệ chi trả theo giá mới (số FiinPro lưu sẵn EPS, BVPS, DPS).
// score(m, cfg) → kết quả chấm; svg(res) / html(res, opts) → chuỗi vẽ bông tuyết (trang tự gắn vào DOM).
// Ngưỡng ở VST.config.snowflake (mặc định trong DEFAULTS).
window.VST = window.VST || {};

(function () {
  const DEFAULTS = {
    margin: 0.2,      // biên an toàn so với giá trị hợp lý
    peMax: 15,        // P/E dưới mức này (≈ trung bình dài hạn thị trường VN)
    r: 0.12,          // chi phí vốn chủ cho P/B hợp lý theo ROE = (ROE − g) / (r − g)
    g: 0.04,
    growth: 0.1,      // tăng trưởng kép 3 năm tối thiểu
    roe: 0.15,
    roic: 0.1,        // doanh nghiệp: ROIC tối thiểu
    roaBank: 0.01,    // ngân hàng: ROA tối thiểu
    cr: 1,            // thanh toán hiện hành
    qr: 0.8,          // thanh toán nhanh
    de: 1,            // nợ phải trả / VCSH tối đa
    intCover: 3,      // EBIT / chi phí lãi vay tối thiểu
    cfoDebt: 0.2,     // CFO 12 tháng / nợ vay tối thiểu
    npl: 0.02, cover: 1, eqTa: 0.08, car: 0.1, ldr: 0.85, npl2: 0.02,
    dy: 0.03,         // lợi suất cổ tức tối thiểu
    payout: 0.9,      // tỷ lệ chi trả tối đa (bền vững)
    payoutBank: 0.5,
    divYears: 4,      // số năm trả cổ tức tiền mặt trong 5 năm
    levels: [0.2, 0.4, 0.6, 0.8], // tỷ lệ mục đạt / mục có số liệu ≤ mốc → mức 1…4, còn lại 5 (màu, nhận xét)
  };

  const AXES = [
    { id: 'value', label: 'Định giá', full: 'Định giá' },
    { id: 'growth', label: 'Tăng trưởng', full: 'Tăng trưởng' },
    { id: 'past', label: 'Hiệu quả', full: 'Hiệu quả kinh doanh' },
    { id: 'health', label: 'Sức khỏe', full: 'Sức khỏe tài chính' },
    { id: 'div', label: 'Cổ tức', full: 'Cổ tức' },
  ];

  // ---------- Định dạng ----------
  function fmt(v, d) {
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const pct = (v) => (v == null ? '–' : fmt(v * 100, 1) + '%');
  const times = (v, d) => (v == null ? '–' : fmt(v, d == null ? 1 : d) + ' lần');
  const kvnd = (v) => (v == null ? '–' : fmt(v / 1000, 2));
  const ok = (v) => v != null && isFinite(v);

  // ---------- Mục kiểm tra ----------
  // test(m, c) → true | false | null (thiếu số). info(m, c) → chuỗi số liệu. pro: bản miễn phí không có chỉ tiêu này.
  // only: 'corp' | 'bank' (mục riêng một loại; loại kia dùng mục cùng id khác).
  const CHECKS = [
    // Định giá
    { axis: 'value', id: 'fair', pro: true, label: 'Giá thấp hơn giá trị hợp lý',
      test: (m) => (ok(m.fair) && m.fair > 0 && ok(m.price) ? m.price * 1000 < m.fair : null),
      info: (m) => 'Giá ' + fmt(m.price, 2) + ' · hợp lý ' + kvnd(m.fair) + ' nghìn đồng' },
    { axis: 'value', id: 'margin', pro: true, label: (m, c) => 'Giá thấp hơn giá trị hợp lý từ ' + fmt(c.margin * 100, 0) + '%',
      test: (m, c) => (ok(m.fair) && m.fair > 0 && ok(m.price) ? m.price * 1000 <= m.fair * (1 - c.margin) : null),
      info: (m) => (ok(m.fair) && m.fair > 0 && ok(m.price) ? 'Chênh ' + pct(m.price * 1000 / m.fair - 1) + ' so với giá trị hợp lý' : '') },
    { axis: 'value', id: 'peInd', pro: true, label: (m) => 'P/E thấp hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (m.eps != null && m.eps <= 0 ? false : ok(m.pe) && ok(m.ind.pe) ? m.pe > 0 && m.pe < m.ind.pe : null),
      info: (m) => (m.eps != null && m.eps <= 0 ? 'Lỗ 12 tháng gần nhất' : 'P/E ' + times(m.pe) + ' · trung vị ' + times(m.ind.pe)) },
    { axis: 'value', id: 'peAbs', label: (m, c) => 'P/E dưới ' + fmt(c.peMax, 0) + ' lần',
      test: (m, c) => (m.eps != null && m.eps <= 0 ? false : ok(m.pe) ? m.pe > 0 && m.pe < c.peMax : null),
      info: (m) => (m.eps != null && m.eps <= 0 ? 'Lỗ 12 tháng gần nhất' : 'P/E ' + times(m.pe)) },
    { axis: 'value', id: 'pbInd', pro: true, label: (m) => 'P/B thấp hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (ok(m.pb) && ok(m.ind.pb) ? m.pb > 0 && m.pb < m.ind.pb : null),
      info: (m) => 'P/B ' + times(m.pb, 2) + ' · trung vị ' + times(m.ind.pb, 2) },
    { axis: 'value', id: 'pbRoe', label: 'P/B thấp hơn mức hợp lý theo ROE',
      test: (m, c) => { const j = justifiedPb(m, c); return j === undefined || !ok(m.pb) ? null : m.pb > 0 && j != null && m.pb < j; },
      info: (m, c) => { const j = justifiedPb(m, c); return 'P/B ' + times(m.pb, 2) + ' · hợp lý ' + (j == null ? 'không có (ROE ≤ ' + pct(c.g) + ')' : times(j, 2)); } },

    // Tăng trưởng (xu hướng lịch sử)
    { axis: 'growth', id: 'rev3', pro: true, label: (m, c) => (m.kind === 'bank' ? 'Thu nhập hoạt động' : 'Doanh thu') + ' tăng ≥ ' + fmt(c.growth * 100, 0) + '%/năm (3 năm)',
      test: (m, c) => (ok(m.revG3) ? m.revG3 >= c.growth : null), info: (m) => 'Tăng trưởng kép ' + pct(m.revG3) + '/năm' },
    { axis: 'growth', id: 'ni3', pro: true, label: (m, c) => 'Lợi nhuận tăng ≥ ' + fmt(c.growth * 100, 0) + '%/năm (3 năm)',
      test: (m, c) => (m.niLoss3 ? false : ok(m.niG3) ? m.niG3 >= c.growth : null),
      info: (m) => (m.niLoss3 ? 'Có năm lỗ, không tính được tăng trưởng kép' : 'Tăng trưởng kép ' + pct(m.niG3) + '/năm') },
    { axis: 'growth', id: 'niTtm', pro: true, label: 'Lợi nhuận 12 tháng gần nhất tăng so với năm trước',
      test: (m) => (ok(m.niTtmG) ? m.niTtmG > 0 : null), info: (m) => 'Thay đổi ' + pct(m.niTtmG) },
    { axis: 'growth', id: 'niInd', pro: true, label: (m) => 'Lợi nhuận tăng nhanh hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (m.niLoss3 ? false : ok(m.niG3) && ok(m.ind.niG) ? m.niG3 > m.ind.niG : null),
      info: (m) => pct(m.niG3) + ' · trung vị ' + pct(m.ind.niG) },
    { axis: 'growth', id: 'revInd', pro: true, label: (m) => (m.kind === 'bank' ? 'Thu nhập' : 'Doanh thu') + ' tăng nhanh hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (ok(m.revG3) && ok(m.ind.revG) ? m.revG3 > m.ind.revG : null),
      info: (m) => pct(m.revG3) + ' · trung vị ' + pct(m.ind.revG) },
    { axis: 'growth', id: 'steady', pro: true, label: 'Lợi nhuận tăng đều (giảm tối đa 1 năm)',
      test: (m) => (m.niYears >= 3 ? m.niUp >= m.niYears - 1 : null),
      info: (m) => 'Tăng ' + m.niUp + '/' + m.niYears + ' năm gần nhất' },

    // Hiệu quả kinh doanh
    { axis: 'past', id: 'roe', label: (m, c) => 'ROE ≥ ' + fmt(c.roe * 100, 0) + '%',
      test: (m, c) => (ok(m.roe) ? m.roe >= c.roe : null), info: (m) => 'ROE ' + pct(m.roe) },
    { axis: 'past', id: 'roeInd', label: (m) => 'ROE cao hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (ok(m.roe) && ok(m.ind.roe) ? m.roe > m.ind.roe : null), info: (m) => pct(m.roe) + ' · trung vị ' + pct(m.ind.roe) },
    { axis: 'past', id: 'roaInd', label: (m) => 'ROA cao hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'ngành'),
      test: (m) => (ok(m.roa) && ok(m.ind.roa) ? m.roa > m.ind.roa : null), info: (m) => pct(m.roa) + ' · trung vị ' + pct(m.ind.roa) },
    { axis: 'past', id: 'roic', only: 'corp', label: (m, c) => 'ROIC ≥ ' + fmt(c.roic * 100, 0) + '%',
      test: (m, c) => (ok(m.roic) ? m.roic >= c.roic : null), info: (m) => 'ROIC ' + pct(m.roic) },
    { axis: 'past', id: 'roic', only: 'bank', label: (m, c) => 'ROA ≥ ' + fmt(c.roaBank * 100, 1) + '%',
      test: (m, c) => (ok(m.roa) ? m.roa >= c.roaBank : null), info: (m) => 'ROA ' + pct(m.roa) },
    { axis: 'past', id: 'marginUp', pro: true, label: 'Biên lợi nhuận ròng cải thiện so với năm trước',
      test: (m) => (ok(m.marginNow) && ok(m.marginPrev) ? m.marginNow > m.marginPrev : null),
      info: (m) => pct(m.marginNow) + ' · năm trước ' + pct(m.marginPrev) },
    { axis: 'past', id: 'profit', pro: true, label: 'Có lãi tất cả các năm gần nhất',
      test: (m) => (m.niYearsAll >= 3 ? m.niPos === m.niYearsAll : null),
      info: (m) => 'Có lãi ' + m.niPos + '/' + m.niYearsAll + ' năm' },

    // Sức khỏe tài chính — doanh nghiệp
    { axis: 'health', id: 'cr', only: 'corp', label: (m, c) => 'Thanh toán hiện hành ≥ ' + fmt(c.cr, 1) + ' lần',
      test: (m, c) => (ok(m.cr) ? m.cr >= c.cr : null), info: (m) => times(m.cr, 2) },
    { axis: 'health', id: 'qr', only: 'corp', label: (m, c) => 'Thanh toán nhanh ≥ ' + fmt(c.qr, 1) + ' lần',
      test: (m, c) => (ok(m.qr) ? m.qr >= c.qr : null), info: (m) => times(m.qr, 2) },
    { axis: 'health', id: 'de', only: 'corp', label: (m, c) => 'Nợ phải trả / VCSH ≤ ' + fmt(c.de, 1) + ' lần',
      test: (m, c) => (ok(m.de) ? m.de >= 0 && m.de <= c.de : null), info: (m) => times(m.de, 2) },
    { axis: 'health', id: 'deInd', only: 'corp', label: 'Nợ / VCSH thấp hơn trung vị ngành',
      test: (m) => (ok(m.de) && ok(m.ind.de) ? m.de >= 0 && m.de <= m.ind.de : null), info: (m) => times(m.de, 2) + ' · trung vị ' + times(m.ind.de, 2) },
    { axis: 'health', id: 'int', only: 'corp', pro: true, label: (m, c) => 'Lợi nhuận hoạt động ≥ ' + fmt(c.intCover, 0) + ' lần lãi vay',
      test: (m, c) => (m.noDebt ? true : ok(m.intCover) ? m.intCover >= c.intCover : null),
      info: (m) => (m.noDebt ? 'Không có chi phí lãi vay' : 'EBIT / lãi vay ' + times(m.intCover)) },
    { axis: 'health', id: 'cfo', only: 'corp', pro: true, label: (m, c) => 'Dòng tiền kinh doanh ≥ ' + fmt(c.cfoDebt * 100, 0) + '% nợ vay',
      test: (m, c) => (m.noDebt ? true : ok(m.cfoDebt) ? m.cfoDebt >= c.cfoDebt : null),
      info: (m) => (m.noDebt ? 'Không vay nợ' : 'CFO 12 tháng / nợ vay ' + pct(m.cfoDebt)) },
    // Sức khỏe tài chính — ngân hàng
    { axis: 'health', id: 'npl', only: 'bank', pro: true, label: (m, c) => 'Nợ xấu ≤ ' + fmt(c.npl * 100, 0) + '% dư nợ',
      test: (m, c) => (ok(m.npl) ? m.npl <= c.npl : null), info: (m) => 'Nợ xấu ' + pct(m.npl) },
    { axis: 'health', id: 'cover', only: 'bank', pro: true, label: (m, c) => 'Dự phòng bao phủ nợ xấu ≥ ' + fmt(c.cover * 100, 0) + '%',
      test: (m, c) => (ok(m.cover) ? m.cover >= c.cover : null), info: (m) => 'Bao phủ ' + pct(m.cover) },
    { axis: 'health', id: 'eqTa', only: 'bank', label: (m, c) => 'VCSH / tổng tài sản ≥ ' + fmt(c.eqTa * 100, 0) + '%',
      test: (m, c) => (ok(m.eqTa) ? m.eqTa >= c.eqTa : null), info: (m) => pct(m.eqTa) },
    { axis: 'health', id: 'car', only: 'bank', pro: true, label: (m, c) => 'Hệ số an toàn vốn (CAR) ≥ ' + fmt(c.car * 100, 0) + '%',
      test: (m, c) => (ok(m.car) ? m.car >= c.car : null), info: (m) => 'CAR ' + pct(m.car) },
    { axis: 'health', id: 'ldr', only: 'bank', pro: true, label: (m, c) => 'Cho vay / tiền gửi khách hàng ≤ ' + fmt(c.ldr * 100, 0) + '%',
      test: (m, c) => (ok(m.ldr) ? m.ldr <= c.ldr : null), info: (m) => pct(m.ldr) },
    { axis: 'health', id: 'npl2', only: 'bank', pro: true, label: (m, c) => 'Nợ cần chú ý (nhóm 2) ≤ ' + fmt(c.npl2 * 100, 0) + '% dư nợ',
      test: (m, c) => (ok(m.npl2) ? m.npl2 <= c.npl2 : null), info: (m) => pct(m.npl2) },

    // Cổ tức
    { axis: 'div', id: 'pay', label: 'Có trả cổ tức tiền mặt 12 tháng gần nhất',
      test: (m) => (ok(m.dy) ? m.dy > 0 : null), info: (m) => 'Lợi suất ' + pct(m.dy) },
    { axis: 'div', id: 'yield', label: (m, c) => 'Lợi suất cổ tức ≥ ' + fmt(c.dy * 100, 0) + '%',
      test: (m, c) => (ok(m.dy) ? m.dy >= c.dy : null), info: (m) => pct(m.dy) },
    { axis: 'div', id: 'dyInd', label: (m) => 'Lợi suất cao hơn trung vị ' + (m.kind === 'bank' ? 'các ngân hàng' : 'mã cùng ngành') + ' có trả cổ tức',
      test: (m) => (ok(m.dy) && m.dy === 0 ? false : ok(m.dy) && ok(m.ind.dy) ? m.dy > m.ind.dy : null),
      info: (m) => pct(m.dy) + ' · trung vị ' + pct(m.ind.dy) },
    { axis: 'div', id: 'payout', label: (m, c) => 'Tỷ lệ chi trả ≤ ' + fmt((m.kind === 'bank' ? c.payoutBank : c.payout) * 100, 0) + '% lợi nhuận',
      test: (m, c) => (ok(m.dy) && m.dy === 0 ? false : ok(m.payout) ? m.payout > 0 && m.payout <= (m.kind === 'bank' ? c.payoutBank : c.payout) : null),
      info: (m) => (ok(m.dy) && m.dy === 0 ? 'Không trả cổ tức tiền mặt' : 'Chi trả ' + pct(m.payout) + ' lợi nhuận') },
    { axis: 'div', id: 'stable', pro: true, label: (m, c) => 'Trả cổ tức tiền mặt ≥ ' + c.divYears + '/5 năm',
      test: (m, c) => (m.divOf >= 3 ? m.divYears >= c.divYears : null), info: (m) => 'Trả ' + m.divYears + '/' + m.divOf + ' năm' },
    { axis: 'div', id: 'cover', pro: true, label: 'Dòng tiền kinh doanh đủ trả cổ tức',
      test: (m) => (ok(m.dy) && m.dy === 0 ? false : ok(m.divCfo) ? m.divCfo >= 1 : null),
      info: (m) => (ok(m.dy) && m.dy === 0 ? 'Không trả cổ tức tiền mặt' : 'CFO / cổ tức ' + times(m.divCfo)) },
  ];
  // Ngân hàng: CFO không phản ánh khả năng trả cổ tức → thay bằng cổ tức ≤ 50% LNST đã có ở mục payout; mục cuối dùng CAR đủ.
  const BANK_DIV_COVER = { axis: 'div', id: 'cover', pro: true, label: (m, c) => 'Vẫn đủ an toàn vốn sau chi trả (CAR ≥ ' + fmt(c.car * 100, 0) + '%)',
    test: (m, c) => (ok(m.dy) && m.dy === 0 ? false : ok(m.car) ? m.car >= c.car : null), info: (m) => 'CAR ' + pct(m.car) };

  // P/B hợp lý theo ROE. undefined = thiếu ROE; null = ROE ≤ g (không có P/B hợp lý dương).
  function justifiedPb(m, c) {
    if (!ok(m.roe)) return undefined;
    return m.roe > c.g && c.r > c.g ? (m.roe - c.g) / (c.r - c.g) : null;
  }

  function checksFor(kind) {
    return CHECKS.filter((ch) => !ch.only || ch.only === kind)
      .map((ch) => (kind === 'bank' && ch.axis === 'div' && ch.id === 'cover' ? BANK_DIV_COVER : ch));
  }

  function emptyInd() { return { pe: null, pb: null, roe: null, roa: null, de: null, dy: null, revG: null, niG: null }; }

  // Chấm điểm. m: số liệu chuẩn hóa (xem đầu file); cfg: ngưỡng (gộp với DEFAULTS).
  // cfg.noPro = true (tài khoản admin): không có mục nào ghi "Cần tài khoản Pro", mục thiếu số liệu ghi "Thiếu dữ liệu".
  // → { symbol, kind, source, period, axes: [{ id, label, full, score, known, total, checks: [{ id, label, pass, info, pro }] }],
  //     total (0–30), known (số mục có số liệu), rate (đạt / có số liệu), level (1–5), missingPro (số mục chỉ bản Pro có) }
  function score(m, cfg) {
    const c = Object.assign({}, DEFAULTS, cfg || {});
    m = Object.assign({ kind: 'corp' }, m || {});
    m.ind = Object.assign(emptyInd(), m.ind || {});
    const free = m.source !== 'fiin';
    const list = checksFor(m.kind);
    let total = 0, known = 0, missingPro = 0;
    const axes = AXES.map(function (ax) {
      const checks = list.filter((ch) => ch.axis === ax.id).map(function (ch) {
        let pass = null;
        try { pass = ch.test(m, c); } catch (e) { pass = null; }
        if (pass !== true && pass !== false) pass = null;
        const label = typeof ch.label === 'function' ? ch.label(m, c) : ch.label;
        let info = '';
        if (pass != null) { try { info = ch.info ? ch.info(m, c) : ''; } catch (e) { info = ''; } }
        const needPro = pass == null && free && !c.noPro && !!ch.pro; // admin (noPro): mục thiếu ghi "Thiếu dữ liệu"
        if (needPro) missingPro++;
        return { id: ch.id, label: label, pass: pass, info: info, pro: needPro };
      });
      const s = checks.filter((x) => x.pass === true).length;
      const k = checks.filter((x) => x.pass != null).length;
      total += s;
      known += k;
      return { id: ax.id, label: ax.label, full: ax.full, score: s, known: k, total: checks.length, checks: checks };
    });
    // Mức (màu, nhận xét) theo tỷ lệ đạt trên các mục có số liệu, để bản thiếu số liệu không bị coi là yếu.
    const rate = known ? total / known : 0;
    let level = 5;
    for (let i = 0; i < c.levels.length; i++) if (rate <= c.levels[i]) { level = i + 1; break; }
    return { symbol: m.symbol || '', kind: m.kind, source: free ? 'free' : 'fiin', period: m.period || '', price: m.price,
      axes: axes, total: total, known: known, max: list.length, rate: rate, level: level, missingPro: missingPro };
  }

  // ---------- Thống kê ----------
  function median(a) {
    const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y);
    if (!b.length) return null;
    const h = Math.floor(b.length / 2);
    return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
  }
  function num(v) { const n = Number(v); return v != null && v !== '' && isFinite(n) ? n : null; }

  // ---------- Nguồn miễn phí ----------
  // input: { symbol, kind?, sector?, ratio (dòng ratios.json), val ({ pe, pb, eps?, bvps? }), peers ([dòng ratios.json cùng ngành, gồm cả mã]),
  //          price? (nghìn đồng) }. kind = 'bank' khi sector là Ngân hàng.
  // ratios.json: debtToEquity = nợ phải trả / VCSH (ngân hàng cũng vậy → VCSH / tổng tài sản = 1 / (1 + D/E)); ngân hàng có
  // roic, currentRatio, quickRatio = 0 (không áp dụng) → bỏ.
  function fromFree(input) {
    const r = input.ratio || {};
    const v = input.val || {};
    const kind = input.kind || (input.sector === 'Ngân hàng' ? 'bank' : 'corp');
    const bank = kind === 'bank';
    const pos = (x) => (num(x) != null && num(x) > 0 ? num(x) : null);
    const de = num(r.debtToEquity);
    const pe = num(v.pe), dy = num(r.dividendYield);
    const m = {
      symbol: input.symbol, kind: kind, source: 'free', period: r.period ? periodLabel(r.period) : '',
      price: num(input.price),
      pe: pe, pb: num(v.pb),
      eps: pe != null && pe < 0 ? -1 : null, // P/E âm = lỗ (chỉ cần dấu)
      roe: num(r.roe), roa: num(r.roa),
      roic: bank ? null : pos(r.roic),
      cr: bank ? null : pos(r.currentRatio), qr: bank ? null : pos(r.quickRatio),
      de: bank ? null : de,
      eqTa: bank && de != null && de >= 0 ? 1 / (1 + de) : null,
      dy: dy,
      payout: dy != null && dy > 0 && pe != null && pe > 0 ? dy * pe : null,
      ind: emptyInd(),
    };
    const peers = (input.peers || []).filter((p) => p && (p.roe != null || p.roa != null));
    if (peers.length >= 3) {
      m.ind.roe = median(peers.map((p) => num(p.roe)));
      m.ind.roa = median(peers.map((p) => num(p.roa)));
      if (!bank) m.ind.de = median(peers.map((p) => num(p.debtToEquity)).filter((x) => x != null && x >= 0));
      m.ind.dy = median(peers.map((p) => num(p.dividendYield)).filter((x) => x != null && x > 0));
    }
    // P/E, P/B cùng ngành (FundamentalSource.getValuations): trung vị các số dương, cần ≥ 3 mã.
    const pv = input.peerVals ? Object.keys(input.peerVals).filter((s) => s !== input.symbol).map((s) => input.peerVals[s]) : [];
    const pes = pv.map((x) => num(x && x.pe)).filter((x) => x != null && x > 0 && x < 200);
    const pbs = pv.map((x) => num(x && x.pb)).filter((x) => x != null && x > 0 && x < 50);
    if (pes.length >= 3) m.ind.pe = median(pes);
    if (pbs.length >= 3) m.ind.pb = median(pbs);
    return m;
  }
  // Kỳ của ratios.json: 'YYYYQn' (quý), 'YYYYQ5' = cả năm (báo cáo năm, mã không ra báo cáo quý).
  function periodLabel(p) {
    const q = /^(\d{4})Q([1-5])$/.exec(String(p));
    return !q ? String(p) : q[2] === '5' ? 'năm ' + q[1] : 'Q' + q[2] + '/' + q[1];
  }

  // ---------- Số liệu FiinPro ----------
  // input: { row (dòng kết quả VST.powerrank.score), company (dữ liệu parseTable), result, kind, fair? (đồng/cp, từ VST.valuation) }.
  // → m chưa có trung vị (buildFiin điền). Dùng phần cổ đông công ty mẹ cho lợi nhuận, VCSH như các trang khác.
  function fromFiin(input) {
    const pr = VST.powerrank;
    const kind = input.kind === 'bank' ? 'bank' : 'corp';
    const bank = kind === 'bank';
    const row = input.row || {};
    const c = input.company;
    const m = { symbol: row.symbol || (c && c.symbol), kind: kind, source: 'fiin', ind: emptyInd(), sector: row.sector || (c && c.sector) || '',
      price: num(row.price), eps: num(row.eps), bvps: num(row.bvps), fair: num(input.fair), cap: num(row.cap) };
    if (!c || !input.result || !pr) return withPrice(m, m.price);
    const per = input.result.period;
    const P = pr._.prepare(c, per, pr.MODELS[kind]);
    if (bank && !P.taxKeep) {
      // như scoreBank: tỷ lệ LNST / LNTT của chính ngân hàng để ước LNST năm thiếu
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
    }
    const Y = per.year;
    const hasL = P.periods.indexOf('L') >= 0;
    const get = (p, k) => { try { return P.get(p, k); } catch (e) { return null; } };
    const revKey = bank ? 'toi' : 'rev';
    const B = hasL && get('L', revKey) != null ? 'L' : String(Y);
    const prevOf = (p) => (p === 'L' ? String(Y) : String(Number(p) - 1));
    const niP = (p) => { try { const x = pr._.parentNi(P, p); return x ? x.v : null; } catch (e) { return null; } };
    const eqP = (p) => { try { return pr._.parentEq(P, p); } catch (e) { return null; } };
    const avg = (f, p) => { const a = f(p), b = f(prevOf(p)); return a == null ? null : b == null ? a : (a + b) / 2; };
    m.period = B === 'L' && P.ttmEnd ? '12 tháng đến ' + pr.quarterLabel(P.ttmEnd) : 'năm ' + Y;

    // Tăng trưởng kép 3 năm: từ năm Y−3 đến kỳ gốc B (TTM tính lẻ quý).
    const yrs = (B === 'L' && P.ttmEnd ? P.ttmEnd.y + P.ttmEnd.q / 4 : Number(B) + 1) - (Y - 2);
    const cagr = (a, b) => (a > 0 && b > 0 && yrs > 0 ? Math.pow(b / a, 1 / yrs) - 1 : null);
    const r0 = get(String(Y - 3), revKey), r1 = get(B, revKey);
    m.revG3 = cagr(r0, r1);
    const n0 = niP(String(Y - 3)), n1 = niP(B);
    m.niG3 = cagr(n0, n1);
    m.niLoss3 = n0 != null && n1 != null && (n0 <= 0 || n1 <= 0);
    const nY = niP(String(Y)), nY1 = niP(String(Y - 1));
    m.niTtmG = B === 'L' ? (nY > 0 && n1 != null ? n1 / nY - 1 : null) : (nY1 > 0 && nY != null ? nY / nY1 - 1 : null);
    let up = 0, cmp = 0, posN = 0, all = 0;
    for (let y = Y - 3; y <= Y; y++) {
      const a = niP(String(y - 1)), b = niP(String(y));
      if (b != null) { all++; if (b > 0) posN++; }
      if (a != null && b != null) { cmp++; if (b > a) up++; }
    }
    m.niUp = up; m.niYears = cmp; m.niPos = posN; m.niYearsAll = all;

    // Hiệu quả
    const eqAvg = avg(eqP, B);
    m.roe = n1 != null && eqAvg > 0 ? n1 / eqAvg : null;
    const taAvg = avg((p) => get(p, 'ta'), B);
    const niAll = get(B, 'ni');
    m.roa = niAll != null && taAvg > 0 ? niAll / taAvg : null;
    const rv = get(B, revKey), rvPrev = get(prevOf(B), revKey);
    m.marginNow = n1 != null && rv > 0 ? n1 / rv : null;
    const nPrev = niP(prevOf(B));
    m.marginPrev = nPrev != null && rvPrev > 0 ? nPrev / rvPrev : null;

    // Sức khỏe
    const eqL = get(B, 'eq');
    if (!bank) {
      const ca = get(B, 'ca'), cl = get(B, 'cl'), inv = get(B, 'inv'), tl = get(B, 'tl');
      m.cr = ca != null && cl > 0 ? ca / cl : null;
      m.qr = ca != null && cl > 0 ? (ca - (inv || 0)) / cl : null;
      m.de = tl != null && eqL > 0 ? tl / eqL : null;
      const ebit = get(B, 'ebit'), intr = get(B, 'int');
      const std = get(B, 'std'), ltd = get(B, 'ltd');
      const debtKnown = std != null || ltd != null;
      const debt = (std || 0) + (ltd || 0);
      const intAbs = intr == null ? null : Math.abs(intr);
      m.noDebt = (debtKnown && debt <= 0) || (intAbs === 0 && (!debtKnown || debt <= 0));
      m.intCover = ebit != null && intAbs > 0 ? ebit / intAbs : null;
      const cfo = get(B, 'cfo');
      m.cfoDebt = cfo != null && debtKnown && debt > 0 ? cfo / debt : null;
      // ROIC ≈ EBIT × (1 − 20% thuế) / (VCSH + nợ vay) cuối kỳ
      if (ebit != null && debtKnown && eqL != null && eqL + debt > 0) m.roic = ebit * (1 - 0.2) / (eqL + debt);
    } else {
      const loans = get(B, 'loans'), npl = get(B, 'npl'), llp = get(B, 'llp'), ta = get(B, 'ta'), dep = get(B, 'dep'), npl2 = get(B, 'npl2');
      m.npl = npl != null && loans > 0 ? npl / loans : null;
      m.cover = llp != null && npl > 0 ? Math.abs(llp) / npl : null;
      m.eqTa = eqL != null && ta > 0 ? eqL / ta : null;
      m.car = get(B, 'car');
      m.ldr = loans != null && dep > 0 ? loans / dep : null;
      m.npl2 = npl2 != null && loans > 0 ? npl2 / loans : null;
    }

    // Cổ tức (dòng tiền "Cổ tức đã trả", số âm)
    const shares = c.shares > 0 ? c.shares : null;
    let divB = get(B, 'div');
    if (divB == null && B === 'L') divB = get(String(Y), 'div'); // file chỉ có cổ tức theo năm
    m.dps = divB != null && shares ? Math.abs(divB) / shares : null;
    let dYears = 0, dOf = 0;
    for (let y = Y - 4; y <= Y; y++) {
      const d = get(String(y), 'div');
      if (d != null) { dOf++; if (Math.abs(d) > 0) dYears++; }
    }
    m.divYears = dYears; m.divOf = dOf;
    if (m.dps == null && dOf > 0 && shares) m.dps = 0; // file có cột cổ tức mà kỳ gốc trống = không trả
    const cfoB = get(B, 'cfo');
    m.divCfo = !bank && divB != null && Math.abs(divB) > 0 && cfoB != null ? cfoB / Math.abs(divB) : null;
    m.niB = n1;
    return withPrice(m, m.price);
  }

  // Tính lại chỉ tiêu theo giá (nghìn đồng): P/E, P/B, lợi suất cổ tức, tỷ lệ chi trả. Số FiinPro có EPS, BVPS, DPS (đồng/cp).
  function withPrice(m, price) {
    const out = Object.assign({}, m, { ind: Object.assign(emptyInd(), m.ind || {}) });
    const p = num(price);
    if (p != null && p > 0) out.price = p;
    if (out.source !== 'fiin') return out;
    const vnd = out.price > 0 ? out.price * 1000 : null;
    out.pe = vnd && out.eps > 0 ? vnd / out.eps : null;
    out.pb = vnd && out.bvps > 0 ? vnd / out.bvps : null;
    out.dy = out.dps != null && vnd ? out.dps / vnd : null;
    out.payout = out.dps > 0 && out.eps > 0 ? out.dps / out.eps : null;
    return out;
  }

  // Dựng m cho mọi mã của một kết quả chấm điểm FiinPro và điền trung vị: doanh nghiệp theo ngành (row.sector), ngân hàng
  // theo cả nhóm. items: [{ row, company, fair? }]. → { mã: m }.
  function buildFiin(items, result, kind) {
    const out = {};
    const list = [];
    (items || []).forEach(function (it) {
      try {
        const m = fromFiin({ row: it.row, company: it.company, result: result, kind: kind, fair: it.fair });
        const vh = perShareHistory(it.company, kind);
        if (vh) m.vh = vh; // lịch sử mỗi cổ phiếu cho thẻ Dải định giá (js/pe-bands.js)
        if (m.symbol) { out[m.symbol] = m; list.push(m); }
      } catch (e) { /* bỏ mã lỗi */ }
    });
    fillIndustry(list, kind);
    return out;
  }
  // Lịch sử số liệu mỗi cổ phiếu theo kỳ cho thẻ Dải định giá (P/E, P/B, P/CF, P/S kiểu Bloomberg):
  // → [[kỳ 'YYYYQn', EPS, BVPS, CFPS, SPS], …] cũ → mới, nghìn đồng mỗi cổ phiếu theo số CP hiện tại (khớp giá đã điều chỉnh),
  // tối đa 48 kỳ; null khi thiếu. EPS = LNST công ty mẹ (thiếu thì LNST) 4 quý gần nhất, CFPS = lưu chuyển tiền thuần HĐKD 4 quý,
  // SPS = doanh thu thuần (ngân hàng: tổng thu nhập hoạt động) 4 quý — kỳ chỉ có số năm thì dùng số năm cho quý 4;
  // BVPS = VCSH − lợi ích CĐKKS cuối kỳ.
  function perShareHistory(c, kind) {
    if (!c || !c.v || !(c.shares > 0)) return null;
    const v = c.v;
    const has = (k) => v[k] && Object.keys(v[k]).length;
    const flows = [has('niP') ? 'niP' : 'ni', 'cfo', kind === 'bank' ? 'toi' : 'rev'];
    const keys = {};
    flows.concat(['eq']).forEach(function (k) {
      Object.keys(v[k] || {}).forEach(function (pk) {
        const a = /^(\d{4})(?:Q([1-4]))?$/.exec(pk);
        if (a) keys[a[1] + 'Q' + (a[2] || 4)] = 1;
      });
    });
    const ttm = function (k, y, q) {
      const m = v[k] || {};
      let sum = 0;
      for (let i = 0; i < 4; i++) {
        let yy = y, qq = q - i;
        while (qq <= 0) { qq += 4; yy--; }
        const x = m[yy + 'Q' + qq];
        if (x == null || !isFinite(x)) return q === 4 && m[String(y)] != null && isFinite(m[String(y)]) ? m[String(y)] : null;
        sum += x;
      }
      return sum;
    };
    const stock = function (k, y, q) {
      const m = v[k] || {};
      const x = m[y + 'Q' + q];
      return x != null && isFinite(x) ? x : q === 4 && m[String(y)] != null && isFinite(m[String(y)]) ? m[String(y)] : null;
    };
    const ps = function (x) { return x == null ? null : round(x / c.shares / 1000); };
    const out = [];
    Object.keys(keys).sort().forEach(function (pk) {
      const y = +pk.slice(0, 4), q = +pk.slice(5);
      const e = stock('eq', y, q), mi = stock('mi', y, q);
      const book = e != null && mi > 0 && mi < e ? e - mi : e;
      const row = [pk, ps(ttm(flows[0], y, q)), ps(book), ps(ttm(flows[1], y, q)), ps(ttm(flows[2], y, q))];
      if (row.slice(1).some((x) => x != null)) out.push(row);
    });
    return out.length ? out.slice(-48) : null;
  }

  function fillIndustry(list, kind) {
    const groups = {};
    list.forEach(function (m) {
      const k = kind === 'bank' ? '*' : (m.sector || '*');
      (groups[k] = groups[k] || []).push(m);
    });
    Object.keys(groups).forEach(function (k) {
      const g = groups[k];
      if (g.length < 3) return;
      const ind = {
        pe: median(g.map((m) => (m.pe > 0 && m.pe < 100 ? m.pe : null))),
        pb: median(g.map((m) => (m.pb > 0 && m.pb < 20 ? m.pb : null))),
        roe: median(g.map((m) => m.roe)),
        roa: median(g.map((m) => m.roa)),
        de: median(g.map((m) => (m.de >= 0 ? m.de : null))),
        dy: median(g.map((m) => (m.dy > 0 ? m.dy : null))),
        revG: median(g.map((m) => m.revG3)),
        niG: median(g.map((m) => m.niG3)),
      };
      g.forEach((m) => { m.ind = ind; });
    });
  }

  // Gói dữ liệu FiinPro gọn để lưu (làm tròn 5 chữ số có nghĩa, bỏ trường rỗng). data: { mã: m }.
  function pack(data, meta) {
    const items = {};
    Object.keys(data || {}).forEach(function (sym) {
      const m = data[sym], o = {};
      Object.keys(m).forEach(function (k) {
        const v = m[k];
        if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return;
        if (k === 'ind') {
          const ind = {};
          Object.keys(v).forEach((j) => { if (v[j] != null && isFinite(v[j])) ind[j] = round(v[j]); });
          o.ind = ind;
        } else o[k] = typeof v === 'number' ? round(v) : v;
      });
      items[sym] = o;
    });
    return Object.assign({ v: 1, vh: 1 }, meta || {}, { items: items }); // vh: 1 = có lịch sử mỗi cổ phiếu (m.vh)
  }
  function round(v) { return v === 0 ? 0 : Number(v.toPrecision(5)); }
  // Đọc lại gói đã lưu; sai định dạng → null.
  function unpack(json) {
    if (!json || json.v !== 1 || !json.items || typeof json.items !== 'object') return null;
    const items = {};
    Object.keys(json.items).forEach(function (sym) {
      const m = json.items[sym];
      if (!m || typeof m !== 'object' || !/^[A-Z0-9]{2,10}$/.test(sym)) return;
      items[sym] = Object.assign({}, m, { symbol: sym, source: 'fiin', kind: m.kind === 'bank' ? 'bank' : 'corp', ind: Object.assign(emptyInd(), m.ind || {}) });
    });
    return { savedAt: Number(json.savedAt) || 0, items: items };
  }

  // ---------- Vẽ ----------
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ESC[ch]); }

  // Đường cong khép kín mượt qua các điểm (Catmull-Rom → Bézier bậc 3).
  function smoothPath(pts) {
    const n = pts.length;
    let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const t = 0.18;
      d += 'C' + f1(p1[0] + (p2[0] - p0[0]) * t) + ' ' + f1(p1[1] + (p2[1] - p0[1]) * t) + ' ' +
        f1(p2[0] - (p3[0] - p1[0]) * t) + ' ' + f1(p2[1] - (p3[1] - p1[1]) * t) + ' ' + f1(p2[0]) + ' ' + f1(p2[1]);
    }
    return d + 'Z';
  }
  function f1(v) { return Math.round(v * 10) / 10; }

  // res = score(...). opts.size (px, mặc định 240). Trục thiếu hết số liệu: nhãn mờ + "?".
  function svg(res, opts) {
    opts = opts || {};
    const W = 360, H = 236, cx = 180, cy = 124, R = 78;
    const n = res.axes.length;
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const at = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
    let rings = '';
    for (let k = 1; k <= 6; k++) {
      const pts = res.axes.map((_, i) => at(i, (R * k) / 6));
      rings += '<polygon class="sf-ring' + (k === 6 ? ' sf-ring-out' : '') + '" points="' + pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ') + '"/>';
    }
    const spokes = res.axes.map((_, i) => { const p = at(i, R); return '<line class="sf-spoke" x1="' + cx + '" y1="' + cy + '" x2="' + f1(p[0]) + '" y2="' + f1(p[1]) + '"/>'; }).join('');
    const pts = res.axes.map((a, i) => at(i, R * (0.1 + 0.9 * a.score / 6)));
    const shape = '<path class="sf-shape sf-l' + res.level + '" d="' + smoothPath(pts) + '"/>';
    const labels = res.axes.map(function (a, i) {
      const p = at(i, R + 16);
      const cos = Math.cos(ang(i));
      const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
      const dy = i === 0 ? -4 : Math.sin(ang(i)) > 0.5 ? 10 : 4;
      const miss = a.known === 0;
      return '<text class="sf-lbl' + (miss ? ' sf-miss' : '') + '" x="' + f1(p[0]) + '" y="' + f1(p[1] + dy) + '" text-anchor="' + anchor + '">' +
        esc(a.label) + ' <tspan class="sf-lbl-n">' + (miss ? '?' : a.score) + '</tspan></text>';
    }).join('');
    return '<svg class="sf-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ariaText(res)) + '">' +
      rings + spokes + shape + labels + '</svg>';
  }
  function ariaText(res) {
    return 'Bông tuyết cơ bản ' + res.symbol + ': ' + res.axes.map((a) => a.full + ' ' + a.score + '/6' + (a.known < a.total ? ' (' + (a.total - a.known) + ' mục thiếu số liệu)' : '')).join(', ');
  }

  // HTML đầy đủ: hình + tổng điểm + danh sách mục kiểm tra từng trục (thẻ <details>).
  // opts: { note (dòng ghi chú dưới tổng, HTML đã thoát), proNote (true → dòng "Cần tài khoản Pro…"), open (id trục mở sẵn) }.
  function html(res, opts) {
    opts = opts || {};
    const axes = res.axes.map(function (a) {
      const items = a.checks.map(function (ch) {
        const st = ch.pass === true ? 'ok' : ch.pass === false ? 'no' : 'na';
        const icon = st === 'ok' ? '✓' : st === 'no' ? '✗' : '–';
        const info = ch.pass == null ? (ch.pro ? 'Cần tài khoản Pro' : 'Thiếu dữ liệu') : ch.info;
        return '<li class="sf-c sf-' + st + '"><i aria-hidden="true">' + icon + '</i><span>' + esc(ch.label) +
          (info ? '<small>' + esc(info) + '</small>' : '') + '</span></li>';
      }).join('');
      return '<details class="sf-axis"' + (opts.open === a.id ? ' open' : '') + '><summary><span class="sf-an">' + esc(a.full) + '</span>' +
        '<span class="sf-dots" aria-hidden="true">' + [0, 1, 2, 3, 4, 5].map(function (i) {
          const c = i < a.score ? 'on sf-l' + res.level : i < a.score + (a.total - a.known) ? 'na' : '';
          return '<i' + (c ? ' class="' + c + '"' : '') + '></i>';
        }).join('') + '</span>' +
        '<b>' + a.score + '/6</b></summary><ul>' + items + '</ul></details>';
    }).join('');
    return '<div class="sf">' +
      '<div class="sf-top">' + svg(res) +
        '<div class="sf-sum"><b class="sf-total sf-t' + res.level + '">' + res.total + '<small>/30</small></b>' +
          '<span class="sf-verdict">' + esc(VERDICTS[res.level - 1]) + '</span>' +
          (res.known < res.max ? '<span class="sf-known dim">' + res.known + '/' + res.max + ' mục có số liệu</span>' : '') +
          (opts.note ? '<p class="sf-note dim">' + opts.note + '</p>' : '') +
        '</div>' +
      '</div>' +
      (opts.proNote ? '<p class="sf-pro">Cần tài khoản Pro để xem đầy đủ: ' + res.missingPro + ' mục (giá trị hợp lý, tăng trưởng nhiều năm' +
        (res.kind === 'bank' ? ', nợ xấu, CAR' : ', dòng tiền') + ') chưa có trong bản miễn phí.</p>' : '') +
      '<div class="sf-axes">' + axes + '</div>' +
      '<p class="sf-foot dim">Mỗi trục 6 mục, đạt 1 mục được 1 điểm; mục thiếu số liệu không tính điểm. Tăng trưởng theo số liệu các năm gần nhất, không phải dự báo. Chỉ để tham khảo, không phải khuyến nghị đầu tư.</p>' +
      '</div>';
  }
  const VERDICTS = ['Yếu', 'Dưới trung bình', 'Trung bình', 'Khá', 'Mạnh'];

  VST.snowflake = {
    DEFAULTS: DEFAULTS,
    AXES: AXES,
    VERDICTS: VERDICTS,
    score: score,
    fromFree: fromFree,
    fromFiin: fromFiin,
    buildFiin: buildFiin,
    perShareHistory: perShareHistory,
    withPrice: withPrice,
    pack: pack,
    unpack: unpack,
    svg: svg,
    html: html,
    _: { median: median, justifiedPb: justifiedPb, smoothPath: smoothPath, checksFor: checksFor, fillIndustry: fillIndustry },
  };
})();
