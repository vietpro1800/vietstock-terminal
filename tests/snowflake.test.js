// Kiểm thử bông tuyết chấm điểm cơ bản trong js/snowflake.js.
// Chạy: `node tests/snowflake.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/config.js'));
    require(path.join(__dirname, '../js/powerrank.js'));
    require(path.join(__dirname, '../js/snowflake.js'));
  }
  const pr = window.VST.powerrank;
  const SF = window.VST.snowflake;
  const cfg = window.VST.config.powerrank;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  function has(text, part) { if (text.indexOf(part) < 0) throw new Error('thiếu "' + part + '"'); }
  function check(res, axis, id) {
    const a = res.axes.find((x) => x.id === axis);
    const c = a && a.checks.find((x) => x.id === id);
    if (!c) throw new Error('không có mục ' + axis + '/' + id);
    return c;
  }

  test('Mỗi loại có đủ 5 trục × 6 mục', function () {
    ['corp', 'bank'].forEach(function (k) {
      const r = SF.score({ kind: k });
      eq(r.axes.length, 5, k);
      r.axes.forEach((a) => eq(a.checks.length, 6, k + ' ' + a.id));
      eq(r.max, 30);
    });
  });

  test('Không có số liệu: 0 điểm, mục bản Pro ghi "Cần tài khoản Pro", số FiinPro thiếu thì không', function () {
    const r = SF.score({ kind: 'corp', source: 'free' });
    eq(r.total, 0); eq(r.known, 0); eq(r.level, 1);
    eq(check(r, 'value', 'fair').pro, true);
    eq(check(r, 'value', 'peAbs').pro, false, 'P/E bản miễn phí có');
    eq(r.missingPro > 0, true);
    has(SF.html(r, { proNote: true }), 'Cần tài khoản Pro để xem đầy đủ');
    has(SF.html(r), 'Thiếu dữ liệu');
    const f = SF.score({ kind: 'corp', source: 'fiin' });
    eq(f.missingPro, 0);
    eq(check(f, 'value', 'fair').pro, false);
  });

  test('Định giá: giá trị hợp lý, biên an toàn, P/E, P/B so với ngành', function () {
    const m = { kind: 'corp', source: 'fiin', price: 40, fair: 52000, pe: 10, eps: 4000, pb: 1.2, ind: { pe: 12, pb: 1.5 } };
    const r = SF.score(m);
    eq(check(r, 'value', 'fair').pass, true);
    eq(check(r, 'value', 'margin').pass, true, '40 ≤ 52 × 0,8');
    eq(check(r, 'value', 'peInd').pass, true);
    eq(check(r, 'value', 'peAbs').pass, true);
    eq(check(r, 'value', 'pbInd').pass, true);
    const r2 = SF.score(Object.assign({}, m, { price: 45 }));
    eq(check(r2, 'value', 'margin').pass, false, '45 > 41,6');
    eq(check(r2, 'value', 'fair').pass, true);
    // Lỗ: P/E không đạt dù không có số P/E.
    const loss = SF.score({ kind: 'corp', eps: -100, pe: null });
    eq(check(loss, 'value', 'peAbs').pass, false);
    eq(check(loss, 'value', 'peInd').pass, false);
  });

  test('P/B hợp lý theo ROE = (ROE − g) / (r − g)', function () {
    const c = Object.assign({}, SF.DEFAULTS, { r: 0.12, g: 0.04 });
    near(SF._.justifiedPb({ roe: 0.2 }, c), 2, 1e-12);
    eq(SF._.justifiedPb({ roe: 0.03 }, c), null);
    eq(SF._.justifiedPb({}, c), undefined);
    eq(check(SF.score({ roe: 0.2, pb: 1.5 }, c), 'value', 'pbRoe').pass, true);
    eq(check(SF.score({ roe: 0.2, pb: 2.5 }, c), 'value', 'pbRoe').pass, false);
    eq(check(SF.score({ roe: 0.03, pb: 0.5 }, c), 'value', 'pbRoe').pass, false, 'ROE dưới g');
    eq(check(SF.score({ pb: 0.5 }, c), 'value', 'pbRoe').pass, null);
  });

  test('Mức màu theo tỷ lệ đạt trên mục có số liệu', function () {
    const all = { kind: 'corp', source: 'fiin', roe: 0.3, roa: 0.2, roic: 0.2, ind: { roe: 0.1, roa: 0.05 } };
    const r = SF.score(all);
    eq(r.total, 4); eq(r.known, 4); eq(r.rate, 1); eq(r.level, 5);
    const r2 = SF.score({ kind: 'corp', roe: 0.05, roa: 0.01, roic: 0.02, ind: { roe: 0.1, roa: 0.05 } });
    eq(r2.total, 0); eq(r2.level, 1);
  });

  test('Nguồn miễn phí, doanh nghiệp: tỷ số quý, trung vị ngành, tỷ lệ chi trả = lợi suất × P/E', function () {
    const peers = [
      { symbol: 'AAA', roe: 0.26, roa: 0.13, debtToEquity: 0.7, dividendYield: 0.02 },
      { symbol: 'BBB', roe: 0.1, roa: 0.05, debtToEquity: 1.2, dividendYield: 0 },
      { symbol: 'CCC', roe: 0.14, roa: 0.08, debtToEquity: 0.4, dividendYield: 0.05 },
      { symbol: 'DDD', roe: 0.2, roa: 0.1, debtToEquity: 0.9, dividendYield: 0.03 },
    ];
    const ratio = { symbol: 'AAA', period: '2026Q3', roe: 0.26, roa: 0.13, roic: 0.15, currentRatio: 1.65, quickRatio: 1.58,
      debtToEquity: 0.7, dividendYield: 0.02, shares: 1.9e9 };
    const m = SF.fromFree({ symbol: 'AAA', sector: 'Công nghệ Thông tin', ratio: ratio, val: { pe: 18, pb: 4.5 }, peers: peers });
    eq(m.kind, 'corp'); eq(m.period, 'Q3/2026');
    eq(SF.fromFree({ symbol: 'AAA', sector: 'Công nghệ Thông tin', ratio: Object.assign({}, ratio, { period: '2025Q5' }), val: { pe: 18, pb: 4.5 }, peers: peers }).period,
      'năm 2025', 'Q5 = báo cáo cả năm');
    near(m.ind.roe, 0.17, 1e-12); near(m.ind.de, 0.8, 1e-12);
    near(m.ind.dy, 0.03, 1e-12, 'chỉ mã có trả cổ tức');
    near(m.payout, 0.36, 1e-12);
    const r = SF.score(m);
    eq(r.source, 'free');
    eq(check(r, 'past', 'roe').pass, true);
    eq(check(r, 'past', 'roeInd').pass, true);
    eq(check(r, 'past', 'roic').pass, true);
    eq(check(r, 'health', 'cr').pass, true);
    eq(check(r, 'health', 'de').pass, true);
    eq(check(r, 'health', 'deInd').pass, true);
    eq(check(r, 'value', 'peAbs').pass, false);
    eq(check(r, 'div', 'yield').pass, false);
    eq(check(r, 'div', 'payout').pass, true);
    eq(check(r, 'growth', 'ni3').pass, null);
    eq(check(r, 'growth', 'ni3').pro, true);
    eq(r.axes.find((a) => a.id === 'growth').known, 0);
  });

  test('Nguồn miễn phí: trung vị P/E, P/B ngành từ peerVals (bỏ chính mã, số âm, quá lớn)', function () {
    const ratio = { symbol: 'AAA', period: '2026Q3', roe: 0.2, roa: 0.1, debtToEquity: 0.5, dividendYield: 0.02, shares: 1e9 };
    const peerVals = { AAA: { pe: 5, pb: 1 }, BBB: { pe: 10, pb: 1.5 }, CCC: { pe: 14, pb: 2 }, DDD: { pe: 20, pb: 3 },
      EEE: { pe: -4, pb: 0.8 }, FFF: { pe: 900, pb: 99 } };
    const m = SF.fromFree({ symbol: 'AAA', sector: 'Công nghệ Thông tin', ratio: ratio, val: { pe: 8, pb: 1.2 }, peers: [], peerVals: peerVals });
    near(m.ind.pe, 14, 1e-12); near(m.ind.pb, 1.75, 1e-12, 'P/B âm vẫn bị bỏ, P/B của mã P/E âm vẫn dùng');
    const r = SF.score(m);
    eq(check(r, 'value', 'peInd').pass, true);
    eq(check(r, 'value', 'pbInd').pass, true);
    const m2 = SF.fromFree({ symbol: 'AAA', sector: 'Công nghệ Thông tin', ratio: ratio, val: { pe: 8, pb: 1.2 }, peers: [], peerVals: { BBB: { pe: 10, pb: 1 } } });
    eq(m2.ind.pe == null, true, 'dưới 3 mã thì không có trung vị');
  });

  test('Nguồn miễn phí, ngân hàng: VCSH / tổng tài sản từ nợ / VCSH, bỏ ROIC và thanh toán', function () {
    const m = SF.fromFree({ symbol: 'VVV', sector: 'Ngân hàng', ratio: { roe: 0.17, roa: 0.016, roic: 0, currentRatio: 0, quickRatio: 0,
      debtToEquity: 9, dividendYield: 0 }, val: { pe: 14, pb: 2.3 }, peers: [] });
    eq(m.kind, 'bank');
    near(m.eqTa, 0.1, 1e-12);
    eq(m.cr, null); eq(m.roic, null);
    const r = SF.score(m);
    eq(check(r, 'health', 'eqTa').pass, true);
    eq(check(r, 'health', 'npl').pro, true);
    eq(check(r, 'past', 'roic').pass, true, 'ngân hàng: ROA ≥ 1%');
    eq(check(r, 'div', 'pay').pass, false);
    eq(check(r, 'div', 'payout').pass, false, 'không trả cổ tức thì không đạt');
  });

  // Mã giả lập FiinPro (như tests/valuation.test.js): năm tăng g, quý = năm / 4.
  function corp(symbol, g, opts) {
    opts = opts || {};
    const base = { rev: 1000e9, gp: 200e9, sell: -30e9, admin: -20e9, int: -10e9, ni: 100e9,
      ta: 2000e9, ca: 1000e9, inv: 300e9, tl: 1000e9, cl: 600e9, ll: 400e9, eq: 1000e9,
      cfo: 120e9, capex: -50e9, dep: 50e9, cash: 200e9, sti: 100e9, std: 300e9, ltd: 200e9, mi: 0, tax: -25e9, pbt: 125e9, div: -40e9 };
    if (opts.base) Object.assign(base, opts.base);
    const v = {};
    Object.keys(base).forEach(function (k) {
      v[k] = {};
      const flow = ['rev', 'gp', 'sell', 'admin', 'int', 'ni', 'cfo', 'capex', 'dep', 'tax', 'pbt', 'div'].indexOf(k) >= 0;
      for (let y = 2021; y <= 2025; y++) v[k][String(y)] = base[k] * Math.pow(1 + g, y - 2021);
      [[2025, 4], [2026, 1], [2026, 2], [2026, 3]].forEach(function (p) {
        const f = Math.pow(1 + g, p[0] - 2021);
        v[k][p[0] + 'Q' + p[1]] = flow ? (base[k] * f) / 4 : base[k] * f;
      });
    });
    return { kind: 'corp', symbol: symbol, name: symbol, exchange: 'HOSE', sector: opts.sector || 'S', shares: 1e8, v: v };
  }
  function fiinSet(cos, prices) {
    const r = pr.score(cos, { weights: cfg.weights, prices: prices, macro: 7, ivFactor: 30 });
    const items = r.rows.map((row) => ({ row: row, company: cos.find((c) => c.symbol === row.symbol) }));
    return { result: r, data: SF.buildFiin(items, r, 'corp') };
  }

  test('FiinPro doanh nghiệp: tăng trưởng kép 3 năm tới 12 tháng gần nhất, lợi nhuận tăng đều, ROE, sức khỏe, cổ tức', function () {
    const cos = [corp('AAA', 0.1), corp('BBB', 0), corp('CCC', 0.05), corp('DDD', -0.05)];
    const s = fiinSet(cos, { AAA: 20, BBB: 20, CCC: 20, DDD: 20 });
    const m = s.data.AAA;
    eq(m.source, 'fiin');
    has(m.period, '12 tháng đến Q3/2026');
    // Doanh thu: năm 2022 = 1000 × 1,1; TTM = (1,1^4 + 3 × 1,1^5) / 4 × 1000; 3,75 năm.
    const ttm = (Math.pow(1.1, 4) + 3 * Math.pow(1.1, 5)) / 4;
    near(m.revG3, Math.pow(ttm / 1.1, 1 / 3.75) - 1, 1e-9);
    near(m.niG3, m.revG3, 1e-9);
    eq(m.niUp, 4); eq(m.niYears, 4); eq(m.niPos, 4);
    near(m.niTtmG, ttm / Math.pow(1.1, 4) - 1, 1e-9);
    // Cân đối kỳ L = quý 3/2026 (số dư × 1,1^5); thanh toán hiện hành 1000/600.
    near(m.cr, 1000 / 600, 1e-9); near(m.qr, 700 / 600, 1e-9); near(m.de, 1, 1e-9);
    near(m.intCover, 150 / 10, 1e-9);
    near(m.cfoDebt, ttm * 120 / (500 * Math.pow(1.1, 5)), 1e-9);
    eq(m.noDebt, false);
    eq(m.divYears, 5); eq(m.divOf, 5);
    near(m.dps, ttm * 40e9 / 1e8, 1e-3);
    near(m.dy, m.dps / 20000, 1e-12);
    near(m.payout, 0.4, 1e-9, 'cổ tức 40 / lợi nhuận 100');
    near(m.divCfo, 3, 1e-9);
    const r = SF.score(m);
    eq(check(r, 'growth', 'rev3').pass, true, 'tăng ~10,03%/năm ≥ 10%');
    eq(check(r, 'growth', 'niTtm').pass, true);
    eq(check(r, 'growth', 'steady').pass, true);
    eq(check(r, 'growth', 'niInd').pass, true);
    eq(check(r, 'past', 'profit').pass, true);
    eq(check(r, 'health', 'int').pass, true);
    eq(check(r, 'div', 'stable').pass, true);
    eq(check(r, 'div', 'cover').pass, true);
    // Mã giảm: lợi nhuận không tăng năm nào.
    const d = SF.score(s.data.DDD);
    eq(check(d, 'growth', 'steady').pass, false);
    eq(check(d, 'growth', 'niTtm').pass, false);
  });

  test('FiinPro: trung vị theo ngành, mã lỗ, không vay', function () {
    const cos = [corp('AAA', 0.1), corp('BBB', 0), corp('CCC', 0.05),
      corp('EEE', 0, { base: { ni: -10e9, std: 0, ltd: 0, int: 0 } }), corp('ZZZ', 0, { sector: 'Khác' })];
    const s = fiinSet(cos, { AAA: 20, BBB: 20, CCC: 20, EEE: 20, ZZZ: 20 });
    eq(s.data.ZZZ.ind.pe, null, 'ngành dưới 3 mã: không có trung vị');
    eq(s.data.AAA.ind.roe != null, true);
    eq(s.data.AAA.ind.pe, s.data.BBB.ind.pe);
    const e = SF.score(s.data.EEE);
    eq(check(e, 'value', 'peAbs').pass, false, 'lỗ');
    eq(check(e, 'past', 'profit').pass, false);
    eq(check(e, 'health', 'int').pass, true, 'không vay');
    eq(check(e, 'health', 'cfo').pass, true);
    eq(check(e, 'growth', 'ni3').pass, false, 'có năm lỗ');
  });

  test('withPrice tính lại P/E, P/B, lợi suất cổ tức theo giá mới', function () {
    const m = { source: 'fiin', kind: 'corp', price: 20, eps: 2000, bvps: 10000, dps: 1000, ind: {} };
    const a = SF.withPrice(m, 25);
    near(a.pe, 12.5, 1e-12); near(a.pb, 2.5, 1e-12); near(a.dy, 0.04, 1e-12); near(a.payout, 0.5, 1e-12);
    eq(m.pe, undefined, 'không sửa đối tượng gốc');
    const f = SF.withPrice({ source: 'free', pe: 10, ind: {} }, 30);
    eq(f.pe, 10, 'bản miễn phí giữ P/E của nguồn');
  });

  test('Gói lưu / đọc lại: làm tròn, bỏ mã sai', function () {
    const p = SF.pack({ AAA: { symbol: 'AAA', kind: 'corp', source: 'fiin', roe: 0.123456789, pe: null, ind: { roe: 0.1, pe: null } } }, { savedAt: 5 });
    eq(p.v, 1); eq(p.savedAt, 5);
    eq(p.items.AAA.roe, 0.12346);
    eq('pe' in p.items.AAA, false);
    const u = SF.unpack(JSON.parse(JSON.stringify(Object.assign(p, { items: Object.assign(p.items, { 'bad sym': { roe: 1 } }) }))));
    eq(Object.keys(u.items).join(), 'AAA');
    eq(u.items.AAA.source, 'fiin');
    eq(u.items.AAA.ind.pe, null);
    eq(SF.unpack({ v: 2, items: {} }), null);
  });

  test('FiinPro ngân hàng: nợ xấu, bao phủ, VCSH / tổng tài sản, CAR, cho vay / tiền gửi', function () {
    const QS = [];
    for (let y = 2022; y <= 2026; y++) for (let q = 1; q <= 4; q++) if (!(y === 2026 && q === 4)) QS.push([y, q]);
    function bank(symbol, k) {
      const v = {};
      const set = (key, p, x) => { (v[key] || (v[key] = {}))[p] = x; };
      QS.forEach(function (p, i) {
        const key = p[0] + 'Q' + p[1];
        const f = Math.pow(1.03, i) * k;
        ({ ii: 20e9, ie: -11e9, nii: 9e9, fee: 1e9, tsec: 0, isec: 0, toi: 10e9, opex: -3e9, pbt: 4e9, ni: 3.2e9, prov: -1e9, div: 0 });
        [['ii', 20e9], ['ie', -11e9], ['nii', 9e9], ['fee', 1e9], ['toi', 10e9], ['opex', -3e9], ['pbt', 4e9], ['ni', 3.2e9], ['prov', -1e9]]
          .forEach((x) => set(x[0], key, x[1] * f));
        [['loans', 1000e9], ['llp', -18e9], ['npl', 15e9], ['npl2', 12e9], ['tl', 1100e9], ['dep', 900e9], ['eq', 120e9], ['cash', 5e9]]
          .forEach((x) => set(x[0], key, x[1] * f));
      });
      Object.keys(v).forEach(function (key) {
        const isFlow = ['ii', 'ie', 'nii', 'fee', 'toi', 'opex', 'pbt', 'ni', 'prov'].indexOf(key) >= 0;
        for (let y = 2022; y <= 2025; y++) {
          const qs = [1, 2, 3, 4].map((q) => v[key][y + 'Q' + q]);
          v[key][String(y)] = isFlow ? qs.reduce((s, x) => s + x, 0) : qs[3];
        }
      });
      v.car = { '2026Q3': 0.12 };
      return { kind: 'bank', symbol: symbol, name: symbol, exchange: 'HOSE', sector: 'Ngân hàng', shares: 1e9, v: v };
    }
    const cos = [bank('AAA', 1), bank('BBB', 1.2), bank('CCC', 0.9)];
    const r = pr.score(cos, { kind: 'bank', weights: cfg.bank.weights, macro: 7, ivFactor: 25, prices: { AAA: 10, BBB: 10, CCC: 10 } });
    const data = SF.buildFiin(r.rows.map((row) => ({ row: row, company: cos.find((c) => c.symbol === row.symbol), fair: 15000 })), r, 'bank');
    const m = data.AAA;
    eq(m.kind, 'bank');
    near(m.npl, 0.015, 1e-12); near(m.cover, 1.2, 1e-12); near(m.eqTa, 120 / 1220, 1e-12);
    near(m.car, 0.12, 1e-12); near(m.ldr, 1000 / 900, 1e-12); near(m.npl2, 0.012, 1e-12);
    eq(m.ind.roe != null, true, 'trung vị các ngân hàng');
    const s = SF.score(m);
    eq(check(s, 'health', 'npl').pass, true);
    eq(check(s, 'health', 'cover').pass, true);
    eq(check(s, 'health', 'ldr').pass, false);
    eq(check(s, 'value', 'fair').pass, true, 'giá 10 < hợp lý 15');
    eq(check(s, 'growth', 'steady').pass, true);
  });

  test('Hình bông tuyết: 5 nhãn trục, trục thiếu số liệu ghi "?", thoát ký tự', function () {
    const r = SF.score({ symbol: '<X>', kind: 'corp', roe: 0.3 });
    const s = SF.svg(r);
    eq((s.match(/<text /g) || []).length, 5);
    has(s, 'Tăng trưởng <tspan class="sf-lbl-n">?</tspan>');
    has(s, 'Hiệu quả <tspan class="sf-lbl-n">1</tspan>');
    eq(s.indexOf('<X>'), -1);
    has(s, '&lt;X&gt;');
    eq(/NaN|undefined/.test(SF.html(r, { proNote: true })), false);
  });

  // ---------- Xuất kết quả ----------
  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-snowflake');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
