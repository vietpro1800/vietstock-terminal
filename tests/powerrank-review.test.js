// Kiểm thử đoạn đánh giá tự viết trong js/powerrank-review.js.
// Chạy: `node tests/powerrank-review.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/config.js'));
    require(path.join(__dirname, '../js/powerrank.js'));
    require(path.join(__dirname, '../js/powerrank-review.js'));
  }
  const pr = window.VST.powerrank;
  const cfg = window.VST.config.powerrank;
  const R = pr._review;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function has(text, part) { if (text.indexOf(part) < 0) throw new Error('thiếu "' + part + '" trong: ' + text); }
  function not(text, part) { if (text.indexOf(part) >= 0) throw new Error('không được có "' + part + '" trong: ' + text); }

  // ---------- Hàm định dạng, ngưỡng ----------
  test('Định dạng số kiểu Việt Nam và đơn vị tiền', function () {
    eq(R.fmtNum(1234567.891, 1), '1.234.567,9');
    eq(R.money(62669e9), '62.669 tỷ');
    eq(R.money(45.34e9), '45,3 tỷ');
    eq(R.money(-120e9), '120 tỷ');
    eq(R.money(350e6), '350 triệu');
  });
  test('Từ ngữ theo mức thay đổi', function () {
    const c = cfg.review;
    eq(R.changeText(170, 100, c), 'tăng đột biến 70,0%');
    eq(R.changeText(112.4, 100, c), 'tăng 12,4%');
    eq(R.changeText(100.5, 100, c), 'đi ngang');
    eq(R.changeText(97, 100, c), 'giảm nhẹ 3,0%');
    eq(R.changeText(40, 100, c), 'giảm mạnh 60,0%'.replace('mạnh', 'sâu'));
    eq(R.changeText(10, 0, c), null, 'kỳ trước bằng 0');
  });
  test('Thay đổi lợi nhuận khi có lỗ', function () {
    const c = cfg.review;
    eq(R.profitChange(10, -5, c), 'chuyển từ lỗ sang lãi');
    eq(R.profitChange(-10, 5, c), 'chuyển từ lãi sang lỗ');
    eq(R.profitChange(-3, -5, c), 'lỗ thu hẹp');
    eq(R.profitChange(-8, -5, c), 'lỗ nới rộng');
  });
  test('Ngưỡng ge / lt', function () {
    eq(R.level(70, cfg.review.verdict), 'Tích cực');
    eq(R.level(60, cfg.review.verdict), 'Khá');
    eq(R.level(45, cfg.review.verdict), 'Trung lập');
    eq(R.level(10, cfg.review.verdict), 'Thận trọng');
    eq(R.level(0.8, cfg.review.leverage), 'thấp');
    eq(R.level(2.5, cfg.review.leverage), 'cao');
    eq(R.level(-40, cfg.review.valuation), 'thấp hơn đáng kể so với');
  });

  // ---------- Đoạn văn doanh nghiệp ----------
  // Mã giả lập: quý = số năm / 4, mỗi năm tăng g; số quý năm 2026 tăng thêm so với 2025.
  function corp(symbol, g, opts) {
    opts = opts || {};
    const base = { rev: 1000e9, gp: 200e9, sell: -30e9, admin: -20e9, int: -10e9, ni: 100e9,
      ta: 2000e9, ca: 1000e9, inv: 300e9, tl: 1000e9, cl: 600e9, ll: 400e9, eq: 1000e9 };
    if (opts.base) Object.assign(base, opts.base);
    const v = {};
    Object.keys(base).forEach(function (k) {
      v[k] = {};
      const flow = ['rev', 'gp', 'sell', 'admin', 'int', 'ni'].indexOf(k) >= 0;
      for (let y = 2021; y <= 2025; y++) v[k][String(y)] = base[k] * Math.pow(1 + g, y - 2021);
      if (opts.noQuarters) return;
      [[2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]].forEach(function (p) {
        if (opts.stale && p[0] === 2026 && p[1] === 3) return;
        const f = Math.pow(1 + g, p[0] - 2021);
        v[k][p[0] + 'Q' + p[1]] = flow ? (base[k] * f) / 4 : base[k] * f;
      });
    });
    if (opts.lossNow) { v.ni['2026Q3'] = -5e9; }
    return { kind: 'corp', symbol: symbol, name: symbol, exchange: 'HOSE', sector: 'S', shares: 1e8, v: v };
  }
  function run(cos, sym, prices) {
    const r = pr.score(cos, { weights: cfg.weights, prices: prices || {}, macro: 7, ivFactor: 30 });
    const row = r.rows.find((x) => x.symbol === sym);
    return pr.review(cos.find((c) => c.symbol === sym), row, r, Object.assign({}, cfg.review, { weights: cfg.weights }));
  }

  test('Doanh nghiệp: đủ 3 đoạn, quý gần nhất, so cùng kỳ, lũy kế 9 tháng, kết luận', function () {
    const rv = run([corp('AAA', 0.2), corp('BBB', 0)], 'AAA', { AAA: 10, BBB: 10 });
    eq(rv.period, 'Quý 3/2026');
    eq(rv.paragraphs.length, 3);
    has(rv.text, 'Quý 3/2026, AAA ghi nhận doanh thu');
    has(rv.text, 'tăng mạnh 20,0% so với cùng kỳ');
    has(rv.text, 'đi ngang so với quý trước');
    has(rv.text, 'Lũy kế 9 tháng');
    has(rv.text, 'Cuối quý, tổng tài sản');
    has(rv.text, 'xếp hạng');
    has(rv.text, 'Đánh giá chung: ' + rv.verdict + '.');
    has(rv.text, 'giá trị nội tại');
  });

  test('Doanh nghiệp: chưa có giá thì ghi rõ, không viết số định giá', function () {
    const rv = run([corp('AAA', 0.1), corp('BBB', 0)], 'AAA');
    has(rv.text, 'Chưa có giá cổ phiếu');
    not(rv.text, 'P/E');
  });

  test('Doanh nghiệp: chuyển từ lãi sang lỗ', function () {
    const rv = run([corp('AAA', 0.1, { lossNow: true }), corp('BBB', 0)], 'AAA');
    has(rv.text, 'AAA lỗ sau thuế 5,0 tỷ (chuyển từ lãi sang lỗ)');
  });

  test('Doanh nghiệp: chậm quý thì ghi chú và viết theo quý 2', function () {
    const rv = run([corp('AAA', 0.1, { stale: true }), corp('BBB', 0), corp('CCC', 0)], 'AAA');
    eq(rv.period, 'Quý 2/2026');
    has(rv.text, 'chưa có báo cáo quý 3/2026');
    has(rv.text, 'Lũy kế 6 tháng');
  });

  test('Doanh nghiệp: không có số quý thì viết theo năm, bỏ quý trước và lũy kế', function () {
    const rv = run([corp('AAA', 0.1, { noQuarters: true }), corp('BBB', 0)], 'AAA');
    eq(rv.period, 'Năm 2025');
    has(rv.text, 'Năm 2025, AAA ghi nhận doanh thu');
    has(rv.text, 'so với năm 2024');
    not(rv.text, 'quý trước');
    not(rv.text, 'Lũy kế');
  });

  test('Doanh nghiệp: thiếu chỉ tiêu thì bỏ câu, không ghi số 0', function () {
    const a = corp('AAA', 0.1);
    delete a.v.gp; delete a.v.ca;
    const rv = run([a, corp('BBB', 0)], 'AAA');
    not(rv.text, 'Biên lợi nhuận gộp');
    not(rv.text, 'thanh toán hiện hành');
  });

  // ---------- Đoạn văn ngân hàng ----------
  function bank(symbol, g) {
    const base = { ii: 70e9, ie: -40e9, nii: 30e9, fee: 5e9, tsec: 1e9, isec: 1e9, toi: 40e9, opex: -15e9, prov: -8e9, pbt: 17e9, ni: 13.6e9,
      cash: 10e9, sbv: 30e9, ib: 100e9, tsecB: 10e9, isecB: 150e9, loans: 600e9, llp: -12e9, intrec: 8e9, rec: 10e9,
      tl: 900e9, ibdep: 120e9, dep: 700e9, eq: 100e9, npl2: 9e9, npl: 12e9, casa: 140e9 };
    const flow = ['ii', 'ie', 'nii', 'fee', 'tsec', 'isec', 'toi', 'opex', 'prov', 'pbt', 'ni'];
    const v = {};
    Object.keys(base).forEach(function (k) {
      v[k] = {};
      for (let y = 2021; y <= 2025; y++) v[k][String(y)] = base[k] * Math.pow(1 + g, y - 2021);
      [[2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]].forEach(function (p) {
        const f = Math.pow(1 + g, p[0] - 2021);
        v[k][p[0] + 'Q' + p[1]] = flow.indexOf(k) >= 0 ? (base[k] * f) / 4 : base[k] * f;
      });
    });
    // CAR chỉ có số năm, quý = 0 (như file thật).
    v.car = { 2024: 0.12, 2025: 0.115, '2026Q3': 0, '2026Q2': 0, '2026Q1': 0 };
    return { kind: 'bank', symbol: symbol, name: symbol, exchange: 'HOSE', sector: 'Ngân hàng', shares: 1e9, v: v };
  }

  test('Ngân hàng: TOI, CIR, dự phòng, tín dụng từ đầu năm, nợ xấu, CASA, CAR cuối năm trước', function () {
    const cos = [bank('AAB', 0.15), bank('BBB', 0.05)];
    const r = pr.score(cos, { kind: 'bank', weights: cfg.bank.weights, macro: 7, ivFactor: 25, prices: { AAB: 10, BBB: 10 } });
    const row = r.rows.find((x) => x.symbol === 'AAB');
    const rv = pr.review(cos[0], row, r, Object.assign({}, cfg.review, { weights: cfg.bank.weights }));
    eq(rv.period, 'Quý 3/2026');
    has(rv.text, 'AAB đạt tổng thu nhập hoạt động');
    has(rv.text, 'tăng 15,0% so với cùng kỳ');
    has(rv.text, 'CIR 37,5% (trung bình)');
    has(rv.text, 'Cho vay khách hàng đạt');
    has(rv.text, 'tăng 15,0% từ đầu năm');
    has(rv.text, 'Tỷ lệ nợ xấu 2,0% (trong tầm kiểm soát');
    has(rv.text, 'bao phủ nợ xấu 100,0% (dày)');
    has(rv.text, 'CASA 20,0% (khá)');
    has(rv.text, 'CAR 11,5% (cuối năm 2025)');
    has(rv.text, 'TB ngân hàng');
  });

  // ---------- Xuất kết quả ----------
  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-powerrank-review');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
