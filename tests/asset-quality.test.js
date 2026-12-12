// Kiểm thử chất lượng tài sản trong js/asset-quality.js (+ trang báo cáo trong js/tech-report.js).
// Chạy: `node tests/asset-quality.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    ['config', 'indicators', 'powerrank', 'asset-quality', 'valuation', 'tech-report'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  }
  const pr = window.VST.powerrank;
  const AQ = window.VST.assetQuality;
  const cfg = window.VST.config.powerrank;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'sai'); }
  function has(text, part) { if (text.indexOf(part) < 0) throw new Error('thiếu "' + part + '" trong: ' + text.slice(0, 400)); }

  // ---------- Ngân hàng giả lập: 8 quý 2024Q4 … 2026Q3 ----------
  // q: chỉ số 0…7. Dư nợ tăng 4%/quý; tham số npl/npl2/llp theo quý truyền vào (tỷ đồng).
  const QS = [[2024, 4], [2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]];
  function bank(symbol, o) {
    o = o || {};
    const v = {};
    const set = (k, key, x) => { (v[k] || (v[k] = {}))[key] = x; };
    QS.forEach(function (p, i) {
      const key = p[0] + 'Q' + p[1];
      const loans = 1000e9 * Math.pow(1.04, i);
      const flow = { ii: 20e9, ie: -11e9, nii: 9e9, fee: 1e9, tsec: 0, isec: 0, toi: 10e9, opex: -3e9, pbt: 4e9, ni: 3.2e9,
        prov: -(o.prov ? o.prov[i] : 3) * 1e9 };
      Object.keys(flow).forEach((k) => set(k, key, flow[k]));
      const npl = (o.npl ? o.npl[i] : 15) * 1e9, npl2 = (o.npl2 ? o.npl2[i] : 12) * 1e9, llp = -(o.llp ? o.llp[i] : 18) * 1e9;
      const stock = { cash: 5e9, sbv: 20e9, ib: 50e9, tsecB: 5e9, isecB: 100e9, loans: loans, llp: llp, intrec: (o.intrec ? o.intrec[i] : 10) * 1e9, rec: 5e9,
        tl: 1100e9, ibdep: 100e9, dep: 900e9, eq: 120e9, npl: npl, npl2: npl2, casa: 200e9 };
      Object.keys(stock).forEach((k) => set(k, key, stock[k]));
    });
    // Số năm (2022–2025) để chấm điểm không lỗi.
    Object.keys(v).forEach(function (k) {
      for (let y = 2022; y <= 2025; y++) {
        const qs = [1, 2, 3, 4].map((q) => v[k][y + 'Q' + q]);
        const isFlow = ['ii', 'ie', 'nii', 'fee', 'tsec', 'isec', 'toi', 'opex', 'pbt', 'ni', 'prov'].indexOf(k) >= 0;
        const base = v[k]['2025Q4'] != null ? v[k]['2025Q4'] : v[k]['2024Q4'];
        v[k][String(y)] = isFlow ? (qs.every((x) => x != null) ? qs.reduce((s, x) => s + x, 0) : base * 4) : (v[k][y + 'Q4'] != null ? v[k][y + 'Q4'] : base);
      }
    });
    v.car = { 2025: 0.12 };
    return { kind: 'bank', symbol: symbol, name: symbol, exchange: 'HOSE', sector: 'Ngân hàng', shares: 1e9, v: v };
  }
  function runBank(cos, sym) {
    const r = pr.score(cos, { kind: 'bank', weights: cfg.bank.weights, macro: 7, ivFactor: 25, prices: cos.reduce((m, c) => (m[c.symbol] = 10, m), {}) });
    const row = r.rows.find((x) => x.symbol === sym);
    return AQ.analyze({ company: cos.find((c) => c.symbol === sym), row: row, result: r, companies: cos, kind: 'bank' }, cfg.assetQuality);
  }

  test('Ngân hàng: 5 quý gần nhất, NPL, nhóm 2, bao phủ, chi phí tín dụng năm hoá, xử lý nợ và nợ xấu mới ước tính', function () {
    // Quý cuối: nợ xấu 15 → 20, dự phòng 18 → 19, chi phí dự phòng 5 → xử lý nợ = 5 − 1 = 4, nợ xấu mới = 5 + 4 = 9.
    const a = runBank([bank('AAA', { npl: [15, 15, 15, 15, 15, 15, 15, 20], llp: [18, 18, 18, 18, 18, 18, 18, 19], prov: [3, 3, 3, 3, 3, 3, 3, 5] }),
      bank('BBB'), bank('CCC')], 'AAA');
    ok(a, 'có kết quả');
    eq(a.basis, 'quarter');
    eq(a.cols.map((c) => c.label).join(','), 'Q3/25,Q4/25,Q1/26,Q2/26,Q3/26');
    const rowOf = (label) => [].concat.apply([], a.sections.map((s) => s.rows)).find((r) => r.label.indexOf(label) === 0);
    const L = 1000e9 * Math.pow(1.04, 7), Lp = 1000e9 * Math.pow(1.04, 6);
    near(rowOf('Nợ xấu / dư nợ').v[4], 20e9 / L, 1e-12);
    near(rowOf('Bao phủ nợ xấu').v[4], 19 / 20, 1e-12);
    near(rowOf('Chi phí tín dụng').v[4], 5e9 * 4 / ((L + Lp) / 2), 1e-12);
    near(rowOf('Xử lý nợ bằng dự phòng').v[4], 4e9, 1);
    near(rowOf('Nợ xấu hình thành mới').v[4], 9e9, 1);
    eq(rowOf('Trong đó: nợ nhóm 5'), undefined, 'không có nhóm 5 thì bỏ dòng');
    ok(a.missing.indexOf('nợ nhóm 3, 4, 5 tách riêng') >= 0);
    const text = a.notes.join(' ');
    has(text, 'Tỷ lệ nợ xấu tăng lên');
    has(text, 'nhanh hơn dư nợ');
    has(text, 'trung vị');
    // Trung vị BBB, CCC: NPL 15 tỷ / dư nợ.
    const pNpl = a.peer.rows.find((x) => x.label === 'Nợ xấu / dư nợ');
    near(pNpl.med, 15e9 / L, 1e-12);
    ok(a.warn >= 2, 'NPL tăng + cao hơn trung vị');
  });

  test('Ngân hàng: nợ nhóm 2 tăng nhanh, bao phủ mỏng, lãi dự thu tăng nhanh hơn dư nợ → Đáng lo ngại', function () {
    const a = runBank([bank('AAA', { npl: [15, 15, 15, 15, 15, 16, 17, 20], npl2: [10, 10, 10, 10, 10, 10, 10, 15], llp: [12, 12, 12, 12, 12, 12, 12, 12],
      intrec: [10, 10, 10, 10, 10, 11, 12, 14] }), bank('BBB'), bank('CCC')], 'AAA');
    const text = a.notes.join(' ');
    has(text, 'Nợ cần chú ý (nhóm 2) tăng 50,0%');
    has(text, 'áp lực chuyển nhóm');
    has(text, 'chưa thu được tiền');
    eq(a.verdict.label, 'Đáng lo ngại');
    has(a.summary, 'bộ đệm dự phòng mỏng');
  });

  test('Ngân hàng: ổn định, bao phủ dày → Tốt hoặc Ổn định, không cảnh báo', function () {
    const a = runBank([bank('AAA', { npl: [10, 10, 10, 10, 10, 10, 10, 10], llp: [20, 20, 20, 20, 20, 20, 20, 20], npl2: [12, 12, 12, 12, 12, 12, 12, 9], prov: [0, 0, 0, 0, 0, 0, 0, 0] }),
      bank('BBB'), bank('CCC')], 'AAA');
    eq(a.warn, 0);
    eq(a.verdict.cls, 'pos');
    has(a.summary, 'Chưa thấy dấu hiệu xấu đi');
  });

  // ---------- Doanh nghiệp giả lập ----------
  function corp(symbol, o) {
    o = o || {};
    const base = Object.assign({ rev: 1000e9, gp: 200e9, sell: -30e9, admin: -20e9, int: -10e9, ni: 100e9, ta: 2000e9, ca: 1000e9, inv: 300e9, tl: 1000e9, cl: 600e9,
      ll: 400e9, eq: 1000e9, cfo: 120e9, recv: 200e9, badDebt: -10e9, invProv: -6e9, pay: 160e9, prepay: 20e9, otherRec: 30e9, cip: 40e9, gw: 0, fa: 500e9 }, o.base || {});
    const grow = o.grow || {};
    const flowK = ['rev', 'gp', 'sell', 'admin', 'int', 'ni', 'cfo'];
    const v = {};
    Object.keys(base).forEach(function (k) {
      v[k] = {};
      const g = grow[k] != null ? grow[k] : 0.1;
      for (let y = 2021; y <= 2025; y++) v[k][String(y)] = base[k] * Math.pow(1 + g, y - 2021);
      [[2025, 1], [2025, 2], [2025, 3], [2025, 4], [2026, 1], [2026, 2], [2026, 3]].forEach(function (p) {
        const f = Math.pow(1 + g, p[0] - 2021 + (p[1] - 4) / 4);
        v[k][p[0] + 'Q' + p[1]] = flowK.indexOf(k) >= 0 ? base[k] * f / 4 : base[k] * f;
      });
    });
    if (o.drop) o.drop.forEach((k) => delete v[k]);
    return { kind: 'corp', symbol: symbol, name: symbol, exchange: 'HOSE', sector: 'S', shares: 1e8, v: v };
  }
  function runCorp(cos, sym) {
    const r = pr.score(cos, { weights: cfg.weights, prices: cos.reduce((m, c) => (m[c.symbol] = 10, m), {}), macro: 7, ivFactor: 30 });
    const row = r.rows.find((x) => x.symbol === sym);
    return AQ.analyze({ company: cos.find((c) => c.symbol === sym), row: row, result: r, companies: cos, kind: 'corp' }, cfg.assetQuality);
  }

  test('Doanh nghiệp: các năm + TTM, số ngày phải thu/tồn kho/phải trả, chu kỳ tiền mặt, dự phòng', function () {
    const a = runCorp(['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s)), 'AAA');
    ok(a, 'có kết quả');
    eq(a.cols.map((c) => c.label).join(','), '2021,2022,2023,2024,2025,TTM Q3/26');
    const rowOf = (label) => [].concat.apply([], a.sections.map((s) => s.rows)).find((r) => r.label.indexOf(label) === 0);
    // 2022: phải thu bình quân (200 + 220)/2 = 210, doanh thu 1100 → 69,7 ngày.
    near(rowOf('Số ngày phải thu').v[1], 210 / 1100 * 365, 1e-6);
    // Tồn kho bình quân (300 + 330)/2, giá vốn 880.
    near(rowOf('Số ngày tồn kho').v[1], 315 / 880 * 365, 1e-6);
    near(rowOf('Số ngày phải trả').v[1], 168 / 880 * 365, 1e-6);
    near(rowOf('Chu kỳ tiền mặt').v[1], (210 / 1100 + 315 / 880 - 168 / 880) * 365, 1e-6);
    near(rowOf('Dự phòng phải thu khó đòi').v[0], 10 / 210, 1e-12);
    near(rowOf('Dự phòng giảm giá').v[0], 6 / 306, 1e-12);
    near(rowOf('CFO / LNST').v[0], 1.2, 1e-12);
    eq(a.missing.join(', '), 'phải thu về cho vay');
    eq(a.warn, 0);
    has(a.notes.join(' '), 'lợi nhuận được bảo chứng bằng dòng tiền');
  });

  test('Doanh nghiệp: phải thu kéo dài, tồn kho tăng nhanh hơn doanh thu, CFO yếu, phải thu khác lớn → cảnh báo', function () {
    const bad = corp('AAA', { grow: { recv: 0.4, inv: 0.35 }, base: { cfo: 30e9, otherRec: 250e9, cip: 300e9 } });
    const a = runCorp([bad, corp('BBB'), corp('CCC'), corp('DDD')], 'AAA');
    const t = a.notes.join(' ');
    has(t, 'kéo dài so với kỳ trước');
    has(t, 'Tồn kho tăng nhanh hơn doanh thu');
    has(t, 'chưa chuyển thành tiền');
    has(t, 'bên liên quan');
    has(t, 'XDCB dở dang chiếm');
    eq(a.verdict.label, 'Đáng lo ngại');
    const dso = a.peer.rows.find((x) => x.label === 'Số ngày phải thu');
    ok(dso.self > dso.med, 'DSO cao hơn trung vị ngành');
  });

  test('Doanh nghiệp: chưa nạp file bổ sung → bỏ dòng thiếu, liệt kê chỉ tiêu cần nạp, vẫn có tồn kho', function () {
    const drop = ['recv', 'badDebt', 'invProv', 'pay', 'prepay', 'otherRec', 'cip', 'gw', 'fa', 'cfo'];
    const a = runCorp(['AAA', 'BBB', 'CCC'].map((s) => corp(s, { drop: drop })), 'AAA');
    ok(a, 'có kết quả');
    const labels = [].concat.apply([], a.sections.map((s) => s.rows)).map((r) => r.label);
    ok(labels.some((l) => l.indexOf('Số ngày tồn kho') === 0), 'còn tồn kho');
    ok(!labels.some((l) => l.indexOf('Số ngày phải thu') === 0), 'không có phải thu');
    ok(a.missing.indexOf('phải thu ngắn hạn') >= 0 && a.missing.indexOf('lưu chuyển tiền từ HĐKD') >= 0);
  });

  test('Đọc file FiinPro: chỉ tiêu phải thu, dự phòng, XDCB nhận đúng khóa', function () {
    const F = pr.MODELS.corp.FIELDS;
    const key = (name) => { const f = F.find((x) => x.re.test(name)); return f ? f.key : null; };
    eq(key('cac khoan phai thu ngan han'), 'recv');
    eq(key('phai thu ngan han cua khach hang'), 'custRec');
    eq(key('du phong phai thu ngan han kho doi'), 'badDebt');
    eq(key('du phong giam gia hang ton kho'), 'invProv');
    eq(key('tai san do dang dai han'), 'cip');
    eq(key('phai tra nguoi ban ngan han'), 'pay');
    eq(key('hang ton kho, rong'), 'inv');
  });

  test('Báo cáo: trang Chất lượng tài sản đứng trước trang định giá, có bảng, so sánh nhóm, giới hạn dữ liệu', function () {
    const TR = window.VST.techReport;
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s));
    const r = pr.score(cos, { weights: cfg.weights, prices: { AAA: 10, BBB: 10, CCC: 10, DDD: 10 }, macro: 7, ivFactor: 30 });
    const v = window.VST.valuation.analyze({ row: r.rows.find((x) => x.symbol === 'AAA'), company: cos[0], companies: cos, result: r, kind: 'corp', beta: 1 },
      Object.assign({}, cfg.valuation));
    ok(v.aq && v.aq.kind === 'corp', 'định giá gắn chất lượng tài sản');
    const bars = [];
    let p = 10;
    for (let i = 0; i < 320; i++) { p *= 1.001; bars.push({ time: 1700000000 + i * 86400, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1e6 }); }
    const rep = TR.analyze(bars, { symbol: 'AAA', index: bars, valuation: v });
    ['val', 'full'].forEach(function (kind) {
      const html = TR.render(rep, { kind: kind });
      has(html, 'Chất lượng tài sản');
      has(html, 'Số ngày phải thu');
      has(html, 'So với nhóm');
      has(html, 'Giới hạn dữ liệu');
      ok(html.indexOf('Chất lượng tài sản') < html.indexOf('Định giá và khuyến nghị'), kind + ': trước trang định giá');
    });
    ok(TR.render(rep, { kind: 'tech' }).indexOf('Chất lượng tài sản') < 0, 'báo cáo kỹ thuật không có');
  });

  // ---------- Xuất kết quả ----------
  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-asset-quality');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
