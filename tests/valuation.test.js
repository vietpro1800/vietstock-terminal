// Kiểm thử định giá cơ bản trong js/valuation.js.
// Chạy: `node tests/valuation.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/config.js'));
    require(path.join(__dirname, '../js/powerrank.js'));
    require(path.join(__dirname, '../js/valuation.js'));
  }
  const pr = window.VST.powerrank;
  const V = window.VST.valuation;
  const cfg = window.VST.config.powerrank;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  function has(text, part) { if (text.indexOf(part) < 0) throw new Error('thiếu "' + part + '" trong: ' + text); }

  // Mã giả lập như tests/powerrank-review.test.js: năm tăng g, quý = năm / 4.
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
      [[2025, 4], [2026, 1], [2026, 2], [2026, 3]].forEach(function (p) {
        const f = Math.pow(1 + g, p[0] - 2021);
        v[k][p[0] + 'Q' + p[1]] = flow ? (base[k] * f) / 4 : base[k] * f;
      });
    });
    return { kind: 'corp', symbol: symbol, name: symbol, exchange: 'HOSE', sector: opts.sector || 'S', shares: 1e8, v: v };
  }
  function setup(cos, prices) {
    const r = pr.score(cos, { weights: cfg.weights, prices: prices, macro: 7, ivFactor: 30 });
    return function (sym, extra) {
      const row = r.rows.find((x) => x.symbol === sym);
      const company = cos.find((c) => c.symbol === sym);
      return V.analyze(Object.assign({ row: row, company: company, result: r, kind: 'corp', beta: 1, betaInfo: { raw: 1, adj: 1, n: 250 } }, extra || {}),
        Object.assign({}, cfg.valuation));
    };
  }

  test('Trung vị', function () {
    eq(V._.median([3, 1, 2]), 2);
    eq(V._.median([4, 1, 3, 2]), 2.5);
    eq(V._.median([null, NaN]), null);
  });

  test('Beta: mã biến động gấp đôi chỉ số → beta gốc 2, điều chỉnh Blume 1,67', function () {
    const idx = [], bars = [];
    let a = 1000, b = 20;
    for (let i = 0; i < 200; i++) {
      const rr = Math.sin(i * 1.7) * 0.01;
      a *= 1 + rr; b *= 1 + 2 * rr;
      idx.push({ time: i * 86400, close: a });
      bars.push({ time: i * 86400, close: b });
    }
    const bt = V.beta(bars, idx, cfg.valuation.beta);
    near(bt.raw, 2, 1e-9);
    near(bt.adj, 0.67 * 2 + 0.33, 1e-9);
    eq(bt.n, 199);
    eq(V.beta(bars.slice(0, 30), idx, cfg.valuation.beta), null, 'quá ít phiên');
  });

  test('P/E, P/B so sánh theo trung vị ngành (không tính chính mã)', function () {
    // Cùng số liệu, giá khác nhau → P/E khác nhau. EPS = 1.000đ, BVPS = 10.000đ.
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0));
    const run = setup(cos, { AAA: 10, BBB: 8, CCC: 12, DDD: 16 });
    const v = run('AAA');
    const pe = v.methods.find((m) => m.id === 'pe');
    const pb = v.methods.find((m) => m.id === 'pb');
    near(v.eps, 1000, 1e-6);
    near(v.bvps, 10000, 1e-6);
    eq(v.peer.nPe, 3);
    near(pe.value, 1000 * 12, 1e-6, 'P/E trung vị BBB/CCC/DDD = 12');
    near(pb.value, 10000 * 1.2, 1e-6, 'P/B trung vị = 1,2');
    eq(v.peer.fallback, false);
  });

  test('Ngành ít mã → so với toàn bộ file', function () {
    const cos = [corp('AAA', 0, { sector: 'X' }), corp('BBB', 0, { sector: 'Y' }), corp('CCC', 0, { sector: 'Y' }), corp('DDD', 0, { sector: 'Y' })];
    const v = setup(cos, { AAA: 10, BBB: 8, CCC: 12, DDD: 16 })('AAA');
    eq(v.peer.fallback, true);
    has(v.paragraphs.join(' '), 'ngành có ít mã so sánh');
  });

  test('Graham: g = tăng trưởng LNST kép, chặn trần 10%', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s, i) => corp(s, i === 0 ? 0.05 : 0.3));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const a = run('AAA'), b = run('BBB');
    near(a.hist.g, 0.05, 0.002, 'tăng đều 5%/năm (TTM ghép quý nên lệch nhẹ)');
    const ga = a.methods.find((m) => m.id === 'graham');
    near(ga.value, a.eps * (8.5 + 2 * a.hist.g * 100), 1e-6);
    const gb = b.methods.find((m) => m.id === 'graham');
    near(gb.value, b.eps * (8.5 + 2 * 10), 1e-6, 'tăng 30% bị chặn còn 10%');
    has(gb.note, 'chặn còn 10,0%');
  });

  test('Thu nhập thặng dư: P/B = (ROE − g) / (r − g), r = rf + beta × mrp', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { base: { ni: 200e9 } })); // ROE 20%
    const run = setup(cos, { AAA: 20, BBB: 20, CCC: 20, DDD: 20 });
    const v = run('AAA', { beta: 1.25, betaInfo: { raw: 1.4, adj: 1.25, n: 250 } });
    near(v.r, 0.04 + 1.25 * 0.08, 1e-12, 'trên mức sàn 10%');
    near(v.hist.roe, 0.2, 1e-9);
    const ri = v.methods.find((m) => m.id === 'ri');
    near(ri.value, v.bvps * (0.2 - 0.04) / (0.14 - 0.04), 1e-6);
  });

  test('Chi phí vốn không thấp hơn mức sàn rMin', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { base: { ni: 200e9 } }));
    const v = setup(cos, { AAA: 20, BBB: 20, CCC: 20, DDD: 20 })('AAA', { beta: 0.5, betaInfo: { raw: 0.2, adj: 0.5, n: 250 } });
    near(v.rCapm, 0.08, 1e-12);
    near(v.r, cfg.valuation.rMin, 1e-12);
    const ri = v.methods.find((m) => m.id === 'ri');
    near(ri.value, v.bvps * (0.2 - 0.04) / (cfg.valuation.rMin - 0.04), 1e-6);
    has(ri.note, 'nâng lên mức sàn 10,0%');
  });

  test('Thu nhập thặng dư: ROE ≤ g thì không áp dụng; tổng hợp chia lại trọng số', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { base: { ni: 30e9 } })); // ROE 3% < g 4%
    const v = setup(cos, { AAA: 5, BBB: 5, CCC: 5, DDD: 5 })('AAA');
    const ri = v.methods.find((m) => m.id === 'ri');
    eq(ri.value, null);
    const used = v.methods.filter((m) => m.value != null);
    near(used.reduce((s, m) => s + m.wUsed, 0), 1, 1e-9);
    near(v.fair, used.reduce((s, m) => s + m.value * m.wUsed, 0), 1e-6);
    has(v.paragraphs.join(' '), 'không áp dụng được');
  });

  test('Biên an toàn và kết luận theo ngưỡng', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0.05, { base: { ni: 150e9 } }));
    const run = setup(cos, { AAA: 5, BBB: 15, CCC: 15, DDD: 15 });
    const cheap = run('AAA');
    near(cheap.upside, cheap.fair / 5000 - 1, 1e-12);
    eq(cheap.verdict, 'Rẻ, biên an toàn cao');
    has(cheap.paragraphs[0], 'Giá trị hợp lý tổng hợp của AAA');
    has(cheap.paragraphs[cheap.paragraphs.length - 1], 'Kết luận định giá: Rẻ, biên an toàn cao.');
  });

  test('Mã lỗ, VCSH âm → không định giá được', function () {
    const cos = [corp('AAA', 0, { base: { ni: -50e9, eq: -100e9 } }), corp('BBB', 0), corp('CCC', 0), corp('DDD', 0)];
    const v = setup(cos, { AAA: 5, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    eq(v.fair, null);
    eq(v.verdict, null);
    has(v.paragraphs[0], 'chưa định giá được');
  });

  // ---------- Xuất kết quả ----------
  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-valuation');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
