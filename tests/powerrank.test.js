// Kiểm thử xếp hạng cơ bản trong js/powerrank.js.
// Chạy: `node tests/powerrank.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/config.js'));
    require(path.join(__dirname, '../js/powerrank.js'));
  }
  const pr = window.VST.powerrank;
  const cfg = window.VST.config.powerrank;
  const results = [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + expected + ', nhận ' + actual);
  }
  function near(actual, expected, eps, msg) {
    if (!(Math.abs(actual - expected) <= eps)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + expected + ', nhận ' + actual);
  }
  function ok(cond, msg) { if (!cond) throw new Error(msg || 'điều kiện sai'); }

  // ---------- Bảng giả lập kiểu FiinPro ----------
  const IS = [
    ['rev', '1. Doanh thu bán hàng và cung cấp dịch vụ'],
    ['gp', '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ'],
    ['sell', '9. Chi phí bán hàng'],
    ['admin', '10. Chi phí quản lý doanh  nghiệp'],
    ['int', '7.1. Trong đó: Chi phí lãi vay'],
    ['ni', '18. Lợi nhuận sau thuế thu nhập doanh nghiệp'],
  ];
  const BS = [
    ['ta', 'A. TỔNG CỘNG TÀI SẢN'], ['ca', 'I. TÀI SẢN NGẮN HẠN'], ['inv', '4. Hàng tồn kho, ròng'],
    ['tl', 'I. NỢ PHẢI TRẢ'], ['cl', '1. Nợ ngắn hạn'], ['ll', '2. Nợ dài hạn'], ['eq', 'II. VỐN CHỦ SỞ HỮU'],
  ];
  const PERIODS = [[2021, 0], [2022, 0], [2023, 0], [2024, 0], [2025, 0],
    [2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3], [2026, 4]];
  function head(name, p) {
    return name + '\nHợp nhất\nQuý: ' + (p[1] ? 'Q' + p[1] : 'Hàng năm') + '\nNăm: ' + p[0] + '\nĐơn vị: VND';
  }
  // spec: { symbol, sector, exchange, shares, base: {key: số năm}, growth: tỷ lệ tăng mỗi năm, noQuarters, skip: {key: true} }
  // Số quý = số năm / 4 (Q4/2026 để trống như file thật).
  function table(specs) {
    const cols = [];
    IS.concat(BS).forEach(function (f) { PERIODS.forEach(function (p) { cols.push({ key: f[0], name: f[1], p: p }); }); });
    const header = ['STT', 'Mã', 'Tên công ty', 'Sàn', 'Phân ngành - ICB L2']
      .concat(cols.map((c) => head(c.name, c.p))).concat(['Số cổ phiếu lưu hành\nĐơn vị: Cổ phiếu']);
    const rows = [[], ['Tính năng', 'DE - Doanh nghiệp'], [], header];
    specs.forEach(function (s, i) {
      const isFlow = (k) => IS.some((f) => f[0] === k);
      const row = [i + 1, s.symbol, 'Công ty ' + s.symbol, s.exchange || 'HOSE', s.sector];
      cols.forEach(function (c) {
        if ((s.skip && s.skip[c.key]) || !(c.key in s.base)) { row.push(null); return; }
        if (c.p[1] && (s.noQuarters || (c.p[0] === 2026 && c.p[1] === 4))) { row.push(null); return; }
        const g = Math.pow(1 + (s.growth || 0), c.p[0] - 2021);
        const v = s.base[c.key] * g;
        row.push(c.p[1] && isFlow(c.key) ? Math.round(v / 4) : Math.round(v));
      });
      row.push(s.shares == null ? 1e8 : s.shares);
      rows.push(row);
    });
    rows.push(['TRUNG TÂM CHĂM SÓC KHÁCH HÀNG']);
    return rows;
  }
  // Doanh nghiệp "chuẩn": doanh thu 1.000 tỷ, LN gộp 200, CPBH −30, CPQL −20, lãi vay −10, LNST 100;
  // tài sản 2.000, TSNH 1.000, HTK 300, nợ 1.000 (NH 600, DH 400), VCSH 1.000.
  function base(scale) {
    scale = scale || 1;
    const b = { rev: 1000e9, gp: 200e9, sell: -30e9, admin: -20e9, int: -10e9, ni: 100e9,
      ta: 2000e9, ca: 1000e9, inv: 300e9, tl: 1000e9, cl: 600e9, ll: 400e9, eq: 1000e9 };
    Object.keys(b).forEach((k) => { b[k] *= scale; });
    return b;
  }
  const W = cfg.weights;
  const OPTS = { weights: W, excludeSectors: cfg.excludeSectors, macro: 7, ivFactor: 30 };

  // ---------- Đọc bảng ----------

  test('Tên chỉ tiêu bỏ số thứ tự và "Trong đó:"', function () {
    eq(pr._.metricName('7.1. Trong đó: Chi phí lãi vay\nHợp nhất\nQuý: Q1'), 'chi phi lai vay');
    eq(pr._.metricName('A. TỔNG CỘNG TÀI SẢN\nHợp nhất'), 'tong cong tai san');
    eq(pr._.metricName('II. VỐN CHỦ SỞ HỮU Hợp nhất Quý: Q3 Năm: 2026'), 'von chu so huu', 'không xuống dòng');
  });

  test('Đọc kỳ trong tiêu đề', function () {
    const a = pr._.parsePeriod('X\nHợp nhất\nQuý: Hàng năm\nNăm: 2024\nĐơn vị: VND');
    eq(a.y, 2024); eq(a.q, 0);
    const b = pr._.parsePeriod('X\nHợp nhất\nQuý: Q3\nNăm: 2026');
    eq(b.y, 2026); eq(b.q, 3);
    eq(pr._.parsePeriod('Số cổ phiếu lưu hành\nĐơn vị: Cổ phiếu'), null);
  });

  test('Chuyển số: chuỗi có dấu phân cách, ngoặc âm, gạch ngang', function () {
    eq(pr._.toNumber('1.234.567'), 1234567);
    eq(pr._.toNumber('1,234,567'), 1234567);
    eq(pr._.toNumber('(500)'), -500);
    eq(pr._.toNumber('-'), null);
    eq(pr._.toNumber(''), null);
    eq(pr._.toNumber(12.5), 12.5);
  });

  test('parseTable nhận đủ 14 chỉ tiêu, bỏ dòng chú thích cuối file', function () {
    const p = pr.parseTable(table([{ symbol: 'AAA', sector: 'Hóa chất', base: base() }]));
    eq(p.companies.length, 1);
    eq(p.missing.length, 0, 'không thiếu chỉ tiêu');
    const c = p.companies[0];
    eq(c.symbol, 'AAA'); eq(c.sector, 'Hóa chất'); eq(c.exchange, 'HOSE'); eq(c.shares, 1e8);
    eq(c.v.rev['2025'], 1000e9 * Math.pow(1, 4));
    eq(c.v.ta['2026Q3'], 2000e9);
    eq(c.v.rev['2026Q4'], undefined, 'quý trống không ghi');
  });

  test('parseTable báo lỗi tiếng Việt khi thiếu cột Mã hoặc ngành', function () {
    let msg = '';
    try { pr.parseTable([['a', 'b'], [1, 2]]); } catch (e) { msg = e.message; }
    ok(/Mã/.test(msg), msg);
    msg = '';
    try { pr.parseTable([['Mã', 'Tên công ty'], ['AAA', 'x']]); } catch (e) { msg = e.message; }
    ok(/ICB/.test(msg), msg);
  });

  test('File bổ sung (dòng tiền, nợ vay, LNST công ty mẹ) không cần cột ngành, ghép theo mã', function () {
    const h = (name, per) => name + '\nHợp nhất\n' + per + '\nĐơn vị: VND';
    const rows = [
      ['DE - Doanh nghiệp'],
      ['STT', 'Mã', 'Tên công ty', 'Sàn',
        h('I. Lưu chuyển tiền thuần từ hoạt động kinh doanh (GT)', 'Quý: Hàng năm\nNăm: 2025'),
        h('6. Cổ tức đã trả (GT)', 'Quý: Q3\nNăm: 2026'),
        h('1.10. Vay và nợ thuê tài chính ngắn hạn', 'Quý: Q3\nNăm: 2026'),
        h('1.14. Lợi ích cổ đông không kiểm soát', 'Quý: Q3\nNăm: 2026'),
        h('18.1. Lợi nhuận sau thuế của cổ đông của công ty mẹ', 'Quý: Hàng năm\nNăm: 2025')],
      [1, 'AAA', 'Công ty A', 'HOSE', '120', '-40', '300', '20', '90'],
    ];
    const p = pr.parseTable(rows);
    eq(p.supplement, true);
    eq(p.missing.length > 0, true, 'thiếu chỉ tiêu chính nhưng không báo lỗi');
    const c = p.companies[0];
    eq(c.v.cfo['2025'], 120); eq(c.v.div['2026Q3'], -40); eq(c.v.std['2026Q3'], 300); eq(c.v.mi['2026Q3'], 20); eq(c.v.niP['2025'], 90);
    const main = pr.parseTable(table([{ symbol: 'AAA', sector: 'Hóa chất', base: base() }]));
    const merged = pr.mergeCompanies([main.companies, p.companies]);
    eq(merged.length, 1); eq(merged[0].sector, 'Hóa chất'); eq(merged[0].v.cfo['2025'], 120);
    eq(pr.parseTable(rows, { kind: 'bank' }).companies[0].v.niP['2025'], 90, 'ép loại ngân hàng vẫn đọc chỉ tiêu dùng chung');
  });

  test('File ngân hàng FiinPro: "Cổ đông của Công ty mẹ", cổ tức (GT), lợi ích CĐKKS', function () {
    const h = (name, per) => name + '\nHợp nhất\n' + per + '\nĐơn vị: VND';
    const rows = [
      ['STT', 'Mã', 'Tên công ty', 'Sàn',
        h('3. Tiền gửi của khách hàng', 'Quý: Hàng năm\nNăm: 2025'),
        h('16. Cổ đông của Công ty mẹ', 'Quý: Hàng năm\nNăm: 2025'),
        h('16. Cổ đông của Công ty mẹ', 'Quý: Q3\nNăm: 2026'),
        h('4. Cổ tức trả cho cổ đông, lợi nhuận đã chia (GT)', 'Quý: Hàng năm\nNăm: 2025'),
        h('6. Lợi ích của cổ đông không kiểm soát', 'Quý: Q3\nNăm: 2026')],
      [1, 'BBB', 'Ngân hàng B', 'HOSE', '500', '90', '25', '-30', '7'],
    ];
    const p = pr.parseTable(rows);
    eq(p.kind, 'bank');
    const c = p.companies[0];
    eq(c.v.niP['2025'], 90); eq(c.v.niP['2026Q3'], 25); eq(c.v.div['2025'], -30); eq(c.v.mi['2026Q3'], 7);
  });

  test('Chỉ tiêu cân đối thiếu cột năm thì lấy số cuối quý 4; chỉ tiêu dòng tiền thì không', function () {
    const c = { kind: 'bank', symbol: 'BBB', shares: 1, v: { loans: { '2025Q4': 700 }, toi: { '2025Q4': 50 } } };
    const P = pr._.prepare(c, { year: 2025, quarter: { y: 2025, q: 4 }, quarterIndex: 2025 * 4 + 3 }, pr.MODELS.bank);
    eq(P.get('2025', 'loans'), 700);
    eq(P.get('2025', 'toi'), null, 'không lấy quý 4 thay cho cả năm');
  });

  test('Báo thiếu chỉ tiêu khi file không có', function () {
    const rows = table([{ symbol: 'AAA', sector: 'Hóa chất', base: base() }]);
    const h = rows[3];
    const keep = h.map((x, j) => !/Chi phí lãi vay/.test(String(x)));
    const cut = rows.map((r) => r.filter((_, j) => keep[j] !== false));
    const p = pr.parseTable(cut);
    ok(p.missing.indexOf('Chi phí lãi vay') >= 0, p.missing.join(','));
  });

  test('Gộp nhiều bảng theo mã: bảng sau bổ sung ô trống', function () {
    const a = [{ symbol: 'AAA', name: '', exchange: 'HOSE', sector: 'X', shares: null, v: { rev: { 2025: 1 } } }];
    const b = [{ symbol: 'AAA', name: 'Tên', exchange: '', sector: 'X', shares: 5, v: { rev: { 2025: 9, '2026Q1': 2 } } },
      { symbol: 'BBB', name: '', exchange: '', sector: 'X', shares: 1, v: {} }];
    const m = pr.mergeCompanies([a, b]);
    eq(m.length, 2);
    eq(m[0].name, 'Tên'); eq(m[0].shares, 5);
    eq(m[0].v.rev['2025'], 1, 'giữ số bảng đầu');
    eq(m[0].v.rev['2026Q1'], 2);
  });

  // ---------- Kỳ dữ liệu ----------

  test('Nhận năm 2025 và quý Q3/2026 (bỏ Q4/2026 trống)', function () {
    const p = pr.parseTable(table([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
    ]));
    const per = pr.detectPeriods(p.companies);
    eq(per.year, 2025);
    eq(per.quarter.y, 2026); eq(per.quarter.q, 3);
    eq(pr.quarterLabel(per.quarter), 'Q3/2026');
  });

  test('Quý chỉ 1 mã nộp sớm không được coi là quý hiện tại', function () {
    const cos = pr.parseTable(table([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
      { symbol: 'CCC', sector: 'S', base: base() },
    ])).companies;
    cos[0].v.rev['2026Q4'] = 1; cos[0].v.ta['2026Q4'] = 1;
    const per = pr.detectPeriods(cos);
    eq(pr.quarterLabel(per.quarter), 'Q3/2026');
  });

  test('TTM = tổng 4 quý; mã không có số quý chỉ dùng 4 năm', function () {
    const cos = pr.parseTable(table([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base(), noQuarters: true },
    ])).companies;
    const per = pr.detectPeriods(cos);
    const A = pr._.prepare(cos[0], per);
    eq(A.periods.join(','), '2022,2023,2024,2025,L');
    eq(A.get('L', 'rev'), 4 * Math.round(1000e9 / 4));
    eq(A.get('L', 'ta'), 2000e9, 'cân đối lấy Q3/2026');
    eq(A.get('L', 'ebit'), 4 * (Math.round(200e9 / 4) - Math.round(30e9 / 4) - Math.round(20e9 / 4)));
    const B = pr._.prepare(cos[1], per);
    eq(B.periods.join(','), '2022,2023,2024,2025');
    ok(B.flags.annualOnly, 'cờ chỉ có số năm');
  });

  test('Mã nộp chậm 1 quý: lùi TTM về Q2/2026 và gắn cờ', function () {
    const cos = pr.parseTable(table([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
    ])).companies;
    Object.keys(cos[1].v).forEach((k) => { delete cos[1].v[k]['2026Q3']; });
    const per = pr.detectPeriods(cos);
    const B = pr._.prepare(cos[1], per);
    eq(B.ttmEnd.q, 2); eq(B.ttmEnd.y, 2026);
    ok(B.flags.stale, 'cờ chậm quý');
  });

  // ---------- Công thức điểm ----------

  test('Điểm so với ngành: bằng ngành 5đ, hơn 10% thêm 1đ, giới hạn 0–10', function () {
    eq(pr._.relMark(100, 100, 1), 5);
    eq(pr._.relMark(110, 100, 1), 6);
    eq(pr._.relMark(119, 100, 1), 6, 'lấy phần nguyên');
    eq(pr._.relMark(90, 100, -1), 6, 'càng thấp càng tốt');
    eq(pr._.relMark(500, 100, 1), 10);
    eq(pr._.relMark(-500, 100, 1), 0);
    eq(pr._.relMark(5, 0, 1), 10, 'ngành = 0, mã cao hơn');
    eq(pr._.relMark(0, 0, 1), 5, 'ngành = 0, mã bằng');
    eq(pr._.relMark(5, 0, -1), 0, 'ngành = 0, càng thấp càng tốt');
  });

  test('Ngành âm không đảo dấu (dùng |TB ngành|)', function () {
    // Ngành lỗ −100, mã lỗ ít hơn (−50) phải được điểm cao hơn 5.
    ok(pr._.relMark(-50, -100, 1) > 5);
    ok(pr._.relMark(-150, -100, 1) < 5);
  });

  test('Điểm theo ngưỡng: CR 1,0 → 10; 0,5 → 5', function () {
    eq(pr._.stepMark(1.0, 0.5, 0.1), 10);
    eq(pr._.stepMark(0.5, 0.5, 0.1), 5);
    eq(pr._.stepMark(0.2, 0.5, 0.1), 2);
  });

  // ---------- Chấm điểm toàn bộ ----------

  function scoreOf(specs, opts) {
    const cos = pr.parseTable(table(specs)).companies;
    return pr.score(cos, Object.assign({}, OPTS, opts));
  }

  test('Hai mã giống hệt: mọi tiêu chí so với ngành 5 điểm, cùng hạng', function () {
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
    ], { prices: { AAA: 20, BBB: 20 } });
    eq(r.rows.length, 2);
    eq(r.rows[0].rank, 1); eq(r.rows[1].rank, 1);
    ['rev', 'ta', 'ni', 'roe', 'roa', 'gm', 'at', 'le', 'cle', 'lle', 'wcts', 'intc', 'pe', 'pb'].forEach(function (id) {
      eq(r.rows[0].marks[id].mark, 5, id);
    });
  });

  test('Biên lãi gộp ngành = LN gộp / doanh thu (không phải LNST / doanh thu)', function () {
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
    ]);
    near(r.industries.S.gm, 0.2, 1e-9);
    near(r.industries.S.roe, 0.1, 1e-9);
    near(r.industries.S.cr, 1000 / 600, 1e-9);
  });

  test('Mã tốt hơn được hạng cao hơn; mã nhiều nợ bị điểm cơ cấu vốn thấp', function () {
    const good = base(); good.ni = 200e9; good.gp = 300e9;
    const debt = base(); debt.tl = 3000e9; debt.cl = 2000e9; debt.ll = 1000e9;
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'GOOD', sector: 'S', base: good },
      { symbol: 'DEBT', sector: 'S', base: debt },
    ], { prices: { AAA: 20, GOOD: 20, DEBT: 20 } });
    eq(r.rows[0].symbol, 'GOOD');
    const d = r.rows.find((x) => x.symbol === 'DEBT');
    const a = r.rows.find((x) => x.symbol === 'AAA');
    ok(d.groups.capital < a.groups.capital, 'cơ cấu vốn');
  });

  test('Không có chi phí lãi vay → 10 điểm khả năng trả lãi', function () {
    const nodebt = base(); nodebt.int = 0;
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'NOD', sector: 'S', base: nodebt },
    ]);
    eq(r.rows.find((x) => x.symbol === 'NOD').marks.intc.mark, 10);
  });

  test('Định giá: mã lỗ → P/E 0 điểm; giá dưới giá trị nội tại → điểm cao', function () {
    const loss = base(); loss.ni = -50e9;
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'BBB', sector: 'S', base: base() },
      { symbol: 'LOS', sector: 'S', base: loss },
    ], { prices: { AAA: 8, BBB: 40, LOS: 20 } });
    const L = r.rows.find((x) => x.symbol === 'LOS');
    eq(L.pe, null); eq(L.marks.pe.mark, null); eq(L.iv, null);
    // EPS = 100 tỷ / 100 triệu cp = 1.000 đ; BVPS = 10.000 đ; nội tại = √(30 × 1.000 × 10.000) ≈ 17.320 đ.
    const A = r.rows.find((x) => x.symbol === 'AAA');
    near(A.eps, 1000, 1e-6); near(A.bvps, 10000, 1e-6);
    near(A.iv, Math.sqrt(30 * 1000 * 10000), 1e-6);
    eq(A.marks.iv.mark, 10, 'giá 8 < nội tại 17,3: 5 + 5,4 → 10');
    eq(r.rows.find((x) => x.symbol === 'BBB').marks.iv.mark, 0, 'giá 40 > nội tại');
  });

  test('Thiếu giá: định giá 0 điểm, gắn cờ noPrice', function () {
    const r = scoreOf([{ symbol: 'AAA', sector: 'S', base: base() }]);
    ok(r.rows[0].flags.noPrice);
    eq(r.rows[0].marks.pe.mark, null);
    ok(r.rows[0].missing >= 3);
  });

  test('Loại ngân hàng/bảo hiểm và mã không có doanh thu', function () {
    const nobiz = base(); delete nobiz.rev;
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base() },
      { symbol: 'VCB', sector: 'Ngân hàng', base: base() },
      { symbol: 'ETF', sector: 'S', base: nobiz },
    ]);
    eq(r.rows.length, 1);
    eq(r.excluded.length, 2);
    eq(r.excluded.find((e) => e.symbol === 'VCB').reason, 'sector');
    eq(r.excluded.find((e) => e.symbol === 'ETF').reason, 'noData');
  });

  test('Tổng trọng số đúng như file gốc (bỏ Vốn đầu tư), tổng điểm trong thang 0–100', function () {
    const total = Object.keys(W).reduce((s, k) => s + W[k], 0);
    near(total, 0.1 + 0.2 + 0.08 + 0.1 + 0.1 + 0.1 + 2 / 15 + 0.1, 1e-9, 'tổng trọng số');
    const r = scoreOf([{ symbol: 'AAA', sector: 'S', base: base() }], { macro: 10 });
    ok(r.rows[0].total >= 0 && r.rows[0].total <= 100);
  });

  test('Tăng trưởng doanh thu: TB các năm và TTM so với năm gần nhất', function () {
    const r = scoreOf([
      { symbol: 'AAA', sector: 'S', base: base(), growth: 0.1 },
      { symbol: 'BBB', sector: 'S', base: base(), growth: 0.1 },
    ]);
    // Năm 2022–2025 mỗi năm +10%; TTM (quý theo số năm 2025/2026) so với 2025.
    const x = r.rows[0].marks.revG.x;
    ok(x > 0.07 && x < 0.11, 'tăng trưởng ' + x);
    eq(r.rows[0].marks.revG.mark, 5);
  });

  // ---------- Ngân hàng ----------
  const B_IS = [
    ['ii', '1.1. Thu nhập lãi và các khoản thu nhập tương tự'], ['ie', '1.2. Chi phí lãi và các chi phí tương tự'],
    ['fee', '2. Lãi thuần từ hoạt động dịch vụ'], ['tsec', '4. Lãi/lỗ thuần từ mua bán chứng khoán kinh doanh'],
    ['isec', '5. Lãi/lỗ thuần từ mua bán chứng khoán đầu tư'], ['toi', '8. Tổng thu nhập hoạt động'],
    ['opex', '9. Chi phí hoạt động'], ['prov', '11. Chi phí dự phòng rủi ro tín dụng'], ['pbt', '12. Tổng lợi nhuận trước thuế'],
    ['ni', '14. Lợi nhuận sau thuế'], ['nii', '1. Thu nhập lãi thuần'],
  ];
  const B_BS = [
    ['ta', 'A. TỔNG TÀI SẢN'], ['cash', '1. Tiền mặt, vàng bạc, đá quý'], ['sbv', '2. Tiền gửi tại ngân hàng nhà nước Việt Nam'],
    ['ib', '3. Tiền gửi tại các TCTD khác và cho vay các TCTD khác'], ['tsecB', '4. Chứng khoán kinh doanh'],
    ['isecB', '8. Chứng khoán đầu tư'], ['loans', '6. Cho vay khách hàng'], ['llp', '6.2. Dự phòng rủi ro cho vay khách hàng'],
    ['intrec', '12.2. Các khoản lãi và phí phải thu'], ['rec', '12.1. Các khoản phải thu'], ['tl', 'I. TỔNG NỢ PHẢI TRẢ'],
    ['ibdep', '2. Tiền gửi và vay các Tổ chức tín dụng khác'], ['dep', '3. Tiền gửi của khách hàng'], ['eq', 'II. VỐN CHỦ SỞ HỮU'],
    ['npl2', '4.2. Nợ cần chú ý'], ['casa', '11.1. Tiền gửi không kỳ hạn'], ['car', '25. CAR'],
  ];
  // Ngân hàng chuẩn (tỷ đồng): TTS 1.000, cho vay 600, tiền gửi KH 700, VCSH 100, nợ 900, nợ xấu 12…
  function bankBase(scale) {
    scale = scale || 1;
    const b = { ii: 70, ie: -40, fee: 5, tsec: 1, isec: 1, toi: 40, opex: -15, prov: -8, pbt: 17, ni: 13.6, nii: 30,
      ta: 1000, cash: 10, sbv: 30, ib: 100, tsecB: 10, isecB: 150, loans: 600, llp: -12, intrec: 8, rec: 10,
      tl: 900, ibdep: 120, dep: 700, eq: 100, npl2: 9, npl: 12, casa: 140, car: 0.12 };
    Object.keys(b).forEach((k) => { b[k] *= k === 'car' ? 1 : scale * 1e9; });
    return b;
  }
  // opts: noOldNi/noOldTa — bỏ LNST và tổng tài sản năm 2021–2024 (như file thật); carZeroQuarters — CAR quý = 0 trừ Q2.
  function bankTable(specs, opts) {
    opts = opts || {};
    const cols = [];
    B_IS.concat(B_BS).forEach(function (f) { PERIODS.forEach(function (p) { cols.push({ key: f[0], name: f[1], p: p }); }); });
    PERIODS.forEach(function (p) { cols.push({ key: 'npl', p: p, npl: true }); });
    const head = (c) => c.npl
      ? (c.p[1] ? 'Nợ xấu (NPL)\nChỉ số TTM\nQuý: Q' + c.p[1] + '.' + c.p[0] + '\nĐơn vị: VND' : 'Nợ xấu (NPL)\nChỉ số năm\nNăm: ' + c.p[0] + '\nĐơn vị: VND')
      : (c.name + '\nHợp nhất\nQuý: ' + (c.p[1] ? 'Q' + c.p[1] : 'Hàng năm') + '\nNăm: ' + c.p[0] + '\nĐơn vị: VND');
    const header = ['STT', 'Mã', 'Tên công ty', 'Sàn'].concat(cols.map(head)).concat(['Số cổ phiếu lưu hành\nĐơn vị: Cổ phiếu']);
    const rows = [['Tính năng', 'DE - Doanh nghiệp'], [], header];
    specs.forEach(function (s, i) {
      const isFlow = (k) => B_IS.some((f) => f[0] === k);
      const row = [i + 1, s.symbol, 'Ngân hàng ' + s.symbol, s.exchange || 'HOSE'];
      cols.forEach(function (c) {
        const [y, q] = c.p;
        if (q === 4 && y === 2026) { row.push(null); return; }
        if (!q && y < 2025 && ((opts.noOldNi && c.key === 'ni') || (opts.noOldTa && c.key === 'ta'))) { row.push(null); return; }
        if (c.key === 'car' && opts.carZeroQuarters && q && q !== 2) { row.push(0); return; }
        const v = s.base[c.key];
        row.push(q && isFlow(c.key) ? v / 4 : v);
      });
      row.push(1e9);
      rows.push(row);
    });
    return rows;
  }

  test('Ngân hàng: nhận loại file, không cần cột ngành, đọc tiêu đề "Nợ xấu (NPL) / Chỉ số TTM / Quý: Q1.2025"', function () {
    const p = pr.parseTable(bankTable([{ symbol: 'AAB', base: bankBase() }]));
    eq(p.kind, 'bank');
    eq(p.missing.length, 0, 'thiếu: ' + p.missing.join(','));
    const c = p.companies[0];
    eq(c.sector, 'Ngân hàng');
    eq(c.v.npl['2025'], 12e9);
    eq(c.v.npl['2026Q3'], 12e9);
    eq(c.v.toi['2026Q3'], 10e9);
    const q = pr._.parsePeriod('Nợ xấu (NPL)\nChỉ số TTM\nQuý: Q1.2025\nĐơn vị: VND');
    eq(q.y, 2025); eq(q.q, 1);
    const a = pr._.parsePeriod('Nợ xấu (NPL)\nChỉ số năm\nNăm: 2024\nĐơn vị: VND');
    eq(a.y, 2024); eq(a.q, 0);
  });

  test('Ngân hàng: 2 file ghép theo mã, file công ty chứng khoán nhận riêng, không lẫn vào doanh nghiệp', function () {
    const rows = bankTable([{ symbol: 'AAB', base: bankBase() }]);
    const h = rows[2];
    const cut = (keep) => rows.map((r) => r.filter((_, j) => j < 4 || keep(String(h[j]))));
    const a = pr.parseTable(cut((s) => /Thu nhập|Chi phí|Lãi|lợi nhuận|Lợi nhuận/.test(s)));
    const b = pr.parseTable(cut((s) => !/Thu nhập|Chi phí|Lãi|lợi nhuận|Lợi nhuận/.test(s)));
    eq(a.kind, 'bank'); eq(b.kind, 'bank');
    const m = pr.mergeCompanies([a.companies, b.companies]);
    eq(m.length, 1);
    ok(m[0].v.toi && m[0].v.dep && m[0].shares, 'đủ dữ liệu sau khi ghép');
    const s = pr.parseTable([['Mã', 'Sàn', '1. Doanh thu môi giới chứng khoán\nQuý: Hàng năm\nNăm: 2025'], ['SSI', 'HOSE', 1]]);
    eq(s.kind, 'sec'); eq(s.partial, true); eq(s.companies[0].v.brok['2025'], 1);
  });

  function bankScore(specs, opts, tableOpts) {
    const cos = pr.parseTable(bankTable(specs, tableOpts)).companies;
    return pr.score(cos, Object.assign({ kind: 'bank', weights: cfg.bank.weights, ivFactor: 25, macro: 7 }, opts));
  }

  test('Ngân hàng: hai ngân hàng giống hệt → mọi tiêu chí 5 điểm, cùng hạng', function () {
    const r = bankScore([{ symbol: 'AAB', base: bankBase() }, { symbol: 'BBB', base: bankBase() }], { prices: { AAB: 10, BBB: 10 } });
    eq(r.rows.length, 2);
    eq(r.rows[0].rank, 1); eq(r.rows[1].rank, 1);
    pr.MODELS.bank.CRITERIA.forEach(function (c) {
      if (c.kind === 'value') return;
      eq(r.rows[0].marks[c.id].mark, 5, c.id);
    });
    near(r.rows[0].marks.nplD.x, 0.02, 1e-9, 'nợ xấu / dư nợ');
    near(r.rows[0].marks.casa.x, 0.2, 1e-9, 'CASA');
    near(r.rows[0].marks.cir.x, 15 / 40, 1e-9, 'CIR');
    near(r.rows[0].marks.llr.x, 1, 1e-9, 'bao phủ nợ xấu');
  });

  test('Ngân hàng: thiếu tổng tài sản & LNST năm cũ → bù bằng nợ + VCSH và LNTT × tỷ lệ', function () {
    const cos = pr.parseTable(bankTable([{ symbol: 'AAB', base: bankBase() }], { noOldNi: true, noOldTa: true })).companies;
    const r = pr.score(cos, { kind: 'bank', weights: cfg.bank.weights });
    const row = r.rows[0];
    ok(row.flags.niEstimated, 'cờ ước LNST');
    // TTS = 900 + 100 = 1.000; LNST = 17 × 0,8 = 13,6 → ROA năm cũ = 1,36%, đúng như số thật.
    near(row.marks.roa.x, 0.0136, 1e-9, 'ROA');
    near(row.marks.eqA.x, 0.1, 1e-9, 'VCSH / TTS');
  });

  test('Ngân hàng: CAR = 0 coi như chưa công bố, kỳ gần nhất lùi về quý có số', function () {
    const r = bankScore([{ symbol: 'AAB', base: bankBase() }], {}, { carZeroQuarters: true });
    near(r.rows[0].marks.car.x, 0.12, 1e-9);
  });

  test('Ngân hàng: chất lượng tài sản xấu hơn → điểm nhóm thấp hơn; OTC bị loại', function () {
    const bad = bankBase(); bad.npl = 36e9; bad.npl2 = 30e9;
    const r = bankScore([
      { symbol: 'AAB', base: bankBase() }, { symbol: 'BAD', base: bad }, { symbol: 'OTCB', base: bankBase(), exchange: 'OTC' },
    ]);
    eq(r.rows.length, 2);
    eq(r.excluded[0].symbol, 'OTCB'); eq(r.excluded[0].reason, 'unlisted');
    const A = r.rows.find((x) => x.symbol === 'AAB'), B = r.rows.find((x) => x.symbol === 'BAD');
    ok(B.groups.asset < A.groups.asset, 'nhóm chất lượng tài sản');
    ok(A.rank < B.rank, 'hạng');
  });

  test('Ngân hàng: trọng số vĩ mô 10% + nội tại 15% + 65% chia đều 41 tiêu chí', function () {
    const n = pr.MODELS.bank.CRITERIA.length;
    eq(n, 42, 'số tiêu chí kể cả giá trị nội tại');
    near(pr.MODELS.bank.otherWeight * (n - 1) + cfg.bank.weights.iv + cfg.bank.weights.macro, 0.9, 1e-9);
  });

  // ---------- Xuất kết quả ----------
  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-powerrank');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
