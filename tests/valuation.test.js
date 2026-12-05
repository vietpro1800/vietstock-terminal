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
    // Chỉ tiêu file bổ sung (dòng tiền, nợ vay…): EBIT 150 tỷ, thuế 20%, capex = khấu hao, nợ vay 500 tỷ, tiền + ĐTNH 300 tỷ.
    if (opts.extra) Object.assign(base, { cfo: 120e9, capex: -50e9, dep: 50e9, cash: 200e9, sti: 100e9, std: 300e9, ltd: 200e9,
      mi: 0, tax: -25e9, pbt: 125e9, div: -40e9 }, opts.extra === true ? {} : opts.extra);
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
  function setup(cos, prices) {
    const r = pr.score(cos, { weights: cfg.weights, prices: prices, macro: 7, ivFactor: 30 });
    return function (sym, extra) {
      const row = r.rows.find((x) => x.symbol === sym);
      const company = cos.find((c) => c.symbol === sym);
      return V.analyze(Object.assign({ row: row, company: company, companies: cos, result: r, kind: 'corp', beta: 1, betaInfo: { raw: 1, adj: 1, n: 250 } }, extra || {}),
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

  test('Graham 1974: g = tăng trưởng LNST kép, chặn trần 10%, × 4,4 / Y', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s, i) => corp(s, i === 0 ? 0.05 : 0.3));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const a = run('AAA'), b = run('BBB');
    near(a.hist.g, 0.05, 0.002, 'tăng đều 5%/năm (TTM ghép quý nên lệch nhẹ)');
    const ga = a.methods.find((m) => m.id === 'graham');
    const k = 4.4 / 7; // Graham 1974: × 4,4 / Y, Y = rf 4% + 3%
    near(ga.value, a.eps * (8.5 + 2 * a.hist.g * 100) * k, 1e-6);
    const gb = b.methods.find((m) => m.id === 'graham');
    near(gb.value, b.eps * (8.5 + 2 * 10) * k, 1e-6, 'tăng 30% bị chặn còn 10%');
    has(gb.basis, '× 4,4 / 7,0');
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

  test('Bảng so sánh cùng nhóm: mã đang xét đứng đầu, sau đó các mã vốn hóa lớn nhất (tối đa peerRows)', function () {
    const syms = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH', 'III', 'JJJ', 'KKK'];
    const prices = {};
    syms.forEach((s, i) => { prices[s] = 10 + i; });
    const v = setup(syms.map((s) => corp(s, 0)), prices)('AAA');
    const rows = v.peers.rows;
    eq(rows[0].symbol, 'AAA'); eq(rows[0].self, true);
    eq(rows.length, 1 + cfg.valuation.peerRows);
    eq(rows[1].symbol, 'KKK', 'vốn hóa lớn nhất đứng trước');
    eq(rows.slice(1).some((r) => r.symbol === 'AAA'), false);
    eq(v.peers.total, 10);
  });

  test('Tóm tắt tài chính: các năm + TTM, EPS = LNST công ty mẹ / số CP, biên gộp, tăng trưởng', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0.1, { extra: true }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    const f = v.fin;
    eq(f.cols.map((c) => c.label).join(','), '2021,2022,2023,2024,2025,TTM Q3/26');
    const rowOf = (label) => [].concat.apply([], f.sections.map((s) => s.rows)).find((r) => r.label === label);
    near(rowOf('Doanh thu thuần').v[0], 1000e9, 1);
    near(rowOf('Tăng trưởng doanh thu').v[1], 0.1, 1e-9);
    near(rowOf('Biên lợi nhuận gộp').v[4], 0.2, 1e-9);
    near(rowOf('EPS (đồng)').v[0], 100e9 / 1e8, 1e-6);
    eq(f.sections.map((s) => s.title)[0], 'Kết quả kinh doanh (tỷ đồng)');
  });

  test('Thu nhập thặng dư: ROE ≤ g thì không áp dụng; tổng hợp chia lại trọng số', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { base: { ni: 30e9 } })); // ROE 3% < g 4%
    const v = setup(cos, { AAA: 5, BBB: 5, CCC: 5, DDD: 5 })('AAA');
    const ri = v.methods.find((m) => m.id === 'ri');
    eq(ri.value, null);
    const used = v.methods.filter((m) => m.value != null);
    near(used.reduce((s, m) => s + m.wUsed, 0), 1, 1e-9);
    near(v.fair, used.reduce((s, m) => s + m.value * m.wUsed, 0), 1e-6);
    used.forEach((m) => near(m.wUsed, 1 / used.length, 1e-12, 'tỷ trọng bằng nhau'));
    near(v.fair, used.reduce((s, m) => s + m.contrib, 0), 1e-6, 'tổng đóng góp = giá trị hợp lý');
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

  // ---------- Giai đoạn 2: file bổ sung ----------
  const find = (v, id) => v.methods.find((m) => m.id === id);

  test('LNST, VCSH công ty mẹ ước từ lợi ích cổ đông không kiểm soát', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: { mi: 200e9 } }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    near(v.eps, 800, 1e-6, 'EPS = 100 tỷ × (1 − 200/1000) / 100 triệu CP');
    near(v.bvps, 8000, 1e-6, 'BVPS = (1000 − 200) tỷ / 100 triệu CP');
  });

  test('EV/EBITDA so sánh: trung vị bội số các mã cùng ngành, trừ nợ ròng', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const v = setup(cos, { AAA: 10, BBB: 8, CCC: 12, DDD: 16 })('AAA');
    // EV = vốn hóa + 500 − 300; EBITDA = 150 + 50 = 200 tỷ → BBB 5×, CCC 7×, DDD 9× → trung vị 7.
    const ev = find(v, 'ev');
    near(v.ev.mult, 7, 1e-9);
    near(ev.value, (200e9 * 7 - 500e9 + 300e9) / 1e8, 1e-6);
  });

  test('DCF: FCFF 5 năm + giá trị cuối kỳ, WACC theo tỷ trọng nợ', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    const d = v.dcf;
    near(d.m, 0.15, 1e-12, 'biên EBIT');
    near(d.tax, 0.2, 1e-12, 'thuế');
    near(d.nwcPct, 0.4, 1e-12, 'vốn lưu động = (1000 − 300) − (600 − 300) = 400 tỷ');
    near(d.kd, cfg.valuation.dcf.kdMin, 1e-12, 'chi phí nợ 2% → mức sàn');
    const wacc = (2 / 3) * 0.12 + (1 / 3) * 0.04 * 0.8;
    near(d.wacc, wacc, 1e-12);
    // Tính lại độc lập.
    const gL = 0.04;
    let rev = 1000e9, pv = 0;
    const f = (r1, r0) => 0.15 * r1 * 0.8 + 0.05 * r1 - 0.05 * r1 - 0.4 * (r1 - r0);
    for (let t = 1; t <= 5; t++) { const r1 = rev * (1 + gL * (t - 1) / 4); pv += f(r1, rev) / Math.pow(1 + wacc, t); rev = r1; }
    const tv = f(rev * (1 + gL), rev) / (wacc - gL) / Math.pow(1 + wacc, 5);
    near(d.value, (pv + tv - 500e9 + 300e9) / 1e8, 1e-3);
    eq(d.sens.grid.length, 5); eq(d.sens.grid[0].length, 5);
    near(d.sens.grid[2][2], d.value, 1e-6, 'ô giữa bảng độ nhạy = giá trị gốc');
    eq(d.sens.grid[0][4] > d.sens.grid[4][0], true, 'WACC thấp + g cao cho giá trị lớn hơn');
    // Bảng dự phóng: FCFF = EBIT − thuế + khấu hao − đầu tư TSCĐ − tăng VLĐ; tổng PV + PV cuối kỳ = EV; cầu nối EV → giá/cp.
    d.proj.forEach((y) => near(y.fcff, y.ebit - y.tax + y.dep - y.capex - y.dNwc, 1e-3));
    near(d.sumPv + d.pvTv, d.ev, 1e-3);
    near(d.eq, d.ev - d.debt + d.cash - d.mi, 1e-3);
    near(d.value, d.eq / d.shares, 1e-6);
  });

  test('DCF bị bỏ khi dòng tiền tự do âm nhiều năm; nhập tay giả định thì tính lại', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: { capex: -200e9 } }));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const v = run('AAA');
    eq(find(v, 'dcf').value, null);
    has(v.dcf.reason, 'dòng tiền tự do âm 5/5 năm');
    const w = run('AAA', { overrides: { g: 0.05, m: 0.3 } });
    eq(w.dcf.value > 0, true, 'có giả định nhập tay');
    eq(w.dcf.g1, 0.05);
    eq(w.dcf.overridden.m, true);
  });

  test('DCF, EV/EBITDA không dùng cho ngành bất động sản', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true, sector: 'Bất động sản' }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    eq(find(v, 'dcf').value, null);
    eq(find(v, 'ev').value, null);
    eq(v.quality, null, 'không xét chất lượng lợi nhuận');
  });

  test('Chiết khấu cổ tức 2 giai đoạn theo tăng trưởng bền vững ROE × (1 − tỷ lệ chi trả)', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    const dd = v.ddm;
    near(dd.payout, 0.4, 1e-12);
    near(dd.gs, 0.1 * 0.6, 1e-12);
    near(dd.payoutT, 0.6, 1e-12, 'tỷ lệ chi trả bền vững 1 − g/ROE = 1 − 4%/10%');
    let e = 1000, d = 400, pv = 0;
    for (let t = 1; t <= 5; t++) { e *= 1 + 0.06 + (0.04 - 0.06) * (t - 1) / 4; d = e * (0.4 + 0.2 * t / 5); pv += d / Math.pow(1.12, t); }
    pv += d * 1.04 / 0.08 / Math.pow(1.12, 5);
    near(dd.value, pv, 1e-6);
    near(v.quality.ratio, 1.2, 1e-12, 'CFO 120 / LNST 100');
  });

  test('Ngân hàng: chiết khấu cổ tức chỉ cần trả tiền mặt 3/5 năm (doanh nghiệp vẫn 4/5)', function () {
    const D = { 2021: 0, 2022: 0, 2023: -30, 2024: -30, 2025: -30 };
    const P = { periods: ['2021', '2022', '2023', '2024', '2025'], get: (p, k) => (k === 'div' ? D[p] : k === 'niP' ? 100 : null) };
    const c = Object.assign({}, cfg.valuation);
    const bank = V._.ddm(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18, kind: 'bank' }, c);
    eq(bank.value > 0, true, 'ngân hàng 3/5 năm được tính');
    near(bank.payoutT, 1 - 0.04 / 0.18, 1e-12);
    has(V._.ddm(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18, kind: 'corp' }, c).reason, '3/5 năm');
  });

  test('Không trả cổ tức đều → không dùng chiết khấu cổ tức; thiếu file bổ sung → chỉ 4 phương pháp cũ', function () {
    const a = corp('AAA', 0, { extra: true });
    a.v.div['2022'] = 0; a.v.div['2023'] = 0;
    const cos = [a].concat(['BBB', 'CCC', 'DDD'].map((s) => corp(s, 0)));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    has(run('AAA').ddm.reason, 'trả cổ tức tiền mặt 3/5 năm');
    const b = run('BBB');
    eq(['pe', 'pb', 'graham', 'ri'].every((id) => find(b, id).value != null), true);
    eq(find(b, 'dcf').value, null);
    has(b.dcf.reason, 'thiếu khấu hao');
  });

  test('DCF – FCFE: LNST mẹ + khấu hao − VLĐ − đầu tư + vay ròng, chiết khấu chi phí vốn chủ, cộng tiền', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    const f = v.fcfe;
    eq(f.value > 0, true);
    near(f.ke, 0.12, 1e-12, 'r = 12%');
    // Tính lại độc lập: nợ vay 500 tỷ tăng theo doanh thu, lãi vay 4% (mức sàn), thuế 20%, capex = khấu hao.
    const gL = 0.04, kd = cfg.valuation.dcf.kdMin;
    let rev = 1000e9, debt = 500e9, pv = 0;
    const y = (r1, r0, d0) => { const d1 = d0 * r1 / r0; const ni = (0.15 * r1 - kd * d0) * 0.8; return { d1: d1, f: ni + 0.05 * r1 - 0.4 * (r1 - r0) - 0.05 * r1 + (d1 - d0) }; };
    for (let t = 1; t <= 5; t++) { const r1 = rev * (1 + gL * (t - 1) / 4); const o = y(r1, rev, debt); pv += o.f / Math.pow(1.12, t); rev = r1; debt = o.d1; }
    const last = y(rev * (1 + gL), rev, debt);
    near(f.last.netB, debt * gL, 1, 'năm cuối: nợ tăng đúng g, không trả nợ mãi');
    const val = (pv + last.f / (0.12 - gL) / Math.pow(1.12, 5) + 300e9) / 1e8;
    near(f.value, val, 1e-3);
    f.proj.forEach((x) => near(x.fcfe, x.niP + x.dep - x.dNwc - x.capex + x.netB, 1e-3));
    near(f.sumPv + f.pvTv + f.cash, f.eq, 1e-3);
    near(f.sens.grid[2][2], f.value, 1e-6, 'ô giữa bảng độ nhạy = giá trị gốc');
    eq(find(v, 'fcfe').value, f.value);
    eq(find(v, 'dcf').label, 'DCF – FCFF');
  });

  test('Năm cuối DCF: đầu tư TSCĐ không thấp hơn khấu hao', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: { capex: -20e9 } }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    near(v.dcf.capexPct, 0.02, 1e-12, 'dự phóng 5 năm giữ capex lịch sử 2% doanh thu');
    near(v.dcf.last.capex, v.dcf.last.dep, 1e-3, 'năm cuối nâng capex lên bằng khấu hao');
  });

  test('FCFE ngân hàng: LNST − VCSH giữ lại; tăng trưởng không đổi = thu nhập thặng dư', function () {
    const per = ['2021', '2022', '2023', '2024', '2025'];
    const P = { periods: per, get: (p, k) => (k === 'eq' ? 1000 : k === 'ta' ? 10000 : null) };
    const c = Object.assign({}, cfg.valuation);
    // Tổng tài sản đứng yên → g1 = 0, giảm dần về g; kiểm tra lại bằng tay.
    const b = V._.bankFcfe(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18 }, c);
    let E = 1000, pv = 0;
    for (let t = 1; t <= 5; t++) { const g = 0.04 * (t - 1) / 4; const f = 0.18 * E - E * g; pv += f / Math.pow(1.12, t); E *= 1 + g; }
    pv += (0.18 * E - E * 0.04) / 0.08 / Math.pow(1.12, 5);
    near(b.value, pv / 10, 1e-9);
    b.proj.forEach((x) => near(x.fcfe, x.ni - x.dEq, 1e-9));
    // Trình bày theo thu nhập thặng dư: VCSH + PV (LNST − r × VCSH đầu kỳ) + PV cuối kỳ = cùng giá trị (clean surplus).
    b.proj.forEach((x) => near(x.ri, x.ni - 0.12 * x.eq0, 1e-9));
    near(b.ri.eq, b.eq, 1e-6);
    near(b.ri.e0 + b.ri.sumPv + b.ri.pvTv, b.value * 10, 1e-6);
    // Tổng tài sản tăng đúng g mọi năm → giá trị = BVPS × (ROE − g)/(r − g).
    const P2 = { periods: per, get: (p, k) => (k === 'eq' ? 1000 : k === 'ta' ? 10000 * Math.pow(1.04, Number(p) - 2021) : null) };
    near(V._.bankFcfe(P2, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18 }, c).value, 100 * (0.18 - 0.04) / (0.12 - 0.04), 1e-6);
    has(V._.bankFcfe(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.03 }, c).reason, 'ROE');
  });

  test('Bảng giả định sửa tay: tăng trưởng / biên EBIT / VLĐ theo năm, WACC, g dài hạn thay số tự động', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const auto = run('AAA').dcf;
    const ov = { yg: [0.1, 0.08, null, null, null], ym: [null, 0.2, 0.2, 0.2, 0.2], ynwc: [null, null, null, null, 0.3], wacc: 0.1, gL: 0.03 };
    const d = run('AAA', { overrides: ov }).dcf;
    // Tính lại độc lập: năm 3–5 tăng trưởng giảm dần từ g1 = 0 về 3%; VLĐ = tỷ lệ × doanh thu từng năm.
    const gs = [0.1, 0.08, 0.03 * 2 / 4, 0.03 * 3 / 4, 0.03], ms = [0.15, 0.2, 0.2, 0.2, 0.2], ns = [0.4, 0.4, 0.4, 0.4, 0.3];
    let rev = 1000e9, nwc = 400e9, pv = 0;
    for (let t = 1; t <= 5; t++) {
      const r1 = rev * (1 + gs[t - 1]), n1 = ns[t - 1] * r1;
      pv += (ms[t - 1] * r1 * 0.8 - (n1 - nwc)) / Math.pow(1.1, t);
      near(d.proj[t - 1].g, gs[t - 1], 1e-12, 'tăng trưởng năm ' + t);
      rev = r1; nwc = n1;
    }
    const r6 = rev * 1.03, f6 = 0.2 * r6 * 0.8 - (0.3 * r6 - nwc);
    near(d.value, (pv + f6 / (0.1 - 0.03) / Math.pow(1.1, 5) - 500e9 + 300e9) / 1e8, 1e-3);
    eq(d.manual, true);
    eq(d.inputs.rows[1].edited.join(), 'false,true,true,true,true');
    near(d.inputs.rows[0].auto[4], auto.gL, 1e-12, 'số tự động không đổi khi có ghi đè');
    eq(d.inputs.scalars.find((x) => x.key === 'wacc').edited, true);
    eq(V.describeEdits(d.edits), 'Tăng trưởng doanh thu (năm 1, năm 2); Biên EBIT (năm 2, năm 3, năm 4, năm 5); Vốn lưu động / doanh thu (năm 5); Tăng trưởng dài hạn; WACC');
    // Ghi đè bằng đúng số tự động → kết quả như cũ; bảng tự động khớp số đang dùng.
    const same = run('AAA', { overrides: { ym: [0.15, 0.15, 0.15, 0.15, 0.15] } }).dcf;
    near(same.value, auto.value, 1e-6);
    auto.inputs.rows.forEach((r) => r.used.forEach((x, i) => near(x, r.auto[i], 1e-12, r.key)));
    has(find(run('AAA', { overrides: ov }), 'dcf').basis, 'nhập tay');
  });

  test('DCF bị chặn vẫn trả bảng giả định tự động để sửa; ngân hàng sửa ROE / tăng trưởng tài sản theo năm', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: { capex: -200e9 } }));
    const v = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 })('AAA');
    eq(v.dcf.value, null); eq(v.dcf.gated, true); eq(v.fcfe.value, null);
    eq(v.dcf.inputs.rows.length, 5);
    const per = ['2021', '2022', '2023', '2024', '2025'];
    const P = { periods: per, get: (p, k) => (k === 'eq' ? 1000 : k === 'ta' ? 10000 : null) };
    const c = Object.assign({}, cfg.valuation);
    const roes = [0.2, 0.18, 0.16, 0.15, 0.15], gas = [0.1, 0.1, null, null, null];
    const b = V._.bankFcfe(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18, overrides: { yroe: roes, yga: gas, ke: 0.13 } }, c);
    let E = 1000, pv = 0;
    for (let t = 1; t <= 5; t++) { const g = gas[t - 1] != null ? gas[t - 1] : 0.04 * (t - 1) / 4; pv += (roes[t - 1] * E - E * g) / Math.pow(1.13, t); E *= 1 + g; }
    pv += (0.15 * E - E * 0.04) / 0.09 / Math.pow(1.13, 5);
    near(b.value, pv / 10, 1e-9);
    eq(b.manual, true);
    eq(b.inputs.rows[0].auto[0], 0.18);
    has(V.describeEdits(b.edits), 'ROE (cả 5 năm)');
    // ROE năm 5 nhập tay thấp hơn g → không áp dụng.
    has(V._.bankFcfe(P, 2025, { r: 0.12, gL: 0.04, shares: 10, roe: 0.18, overrides: { yroe: [null, null, null, null, 0.03] } }, c).reason, 'ROE năm 5');
  });

  test('File Excel giả định: xuất → đọc lại đúng; ô trống = tự động; % dạng chữ; khóa/mã sai báo lỗi', function () {
    const ov = { yg: [0.2, null, 0.1, null, null], gL: 0.035, dp: [null, 0.5, null, null, null] };
    const rows = V.assumptionSheet([{ symbol: 'AAA', kind: 'corp', overrides: ov, auto: { yg: [0.15, 0.14, 0.13, 0.12, 0.11], gL: 0.04 }, yearNames: ['2026F', '2027F', '2028F', '2029F', '2030F'] },
      { symbol: 'MBB', kind: 'bank', overrides: { yroe: [0.2, 0.2, 0.19, 0.18, 0.18], ke: 0.12 } }]);
    eq(rows[0][1], 'Khóa');
    eq(rows.filter((r) => r[0] === 'AAA').length, 13, 'doanh nghiệp: 5 + 4 + cổ tức 2 + 2');
    eq(rows.filter((r) => r[0] === 'MBB').length, 8, 'ngân hàng: 2 + 2 + 4');
    const back = V.parseAssumptionSheet(rows, { yg: [-0.5, 1] });
    eq(back.errors.length, 0, back.errors.join('; '));
    near(back.data.AAA.yg[0], 0.2, 1e-12); eq(back.data.AAA.yg[1], null); near(back.data.AAA.gL, 0.035, 1e-12); near(back.data.AAA.dp[1], 0.5, 1e-12);
    eq('ym' in back.data.AAA, false, 'dòng trống không ghi đè');
    near(back.data.MBB.ke, 0.12, 1e-12); near(back.data.MBB.yroe[2], 0.19, 1e-12);
    // Tự gõ: chữ có %, dấu phẩy thập phân, giới hạn, mã có dòng trống hết → {}.
    const r2 = V.parseAssumptionSheet([['Mã', 'Khóa', 'Chỉ tiêu', 'Năm 1', 'Năm 2', 'Năm 3', 'Năm 4', 'Năm 5', 'Giá trị'],
      ['hpg', 'yg', '', '12%', '10,5', '', '', '', ''], ['HPG', 'wacc', '', '', '', '', '', '', '90'], ['FPT', 'ym', '', '', '', '', '', '', ''],
      ['HPG', 'abc', '', 1], ['H P', 'yg', '', 1], ['HPG', 'tax', '', '', '', '', '', '', 'x']], { wacc: [0.02, 0.4] });
    near(r2.data.HPG.yg[0], 0.12, 1e-12); near(r2.data.HPG.yg[1], 0.105, 1e-12); eq(r2.data.HPG.wacc, 0.4, 'chặn trần');
    eq(JSON.stringify(r2.data.FPT), '{}');
    eq(r2.errors.length, 3, r2.errors.join('; '));
    eq(V.parseAssumptionSheet([['a', 'b']]).errors.length, 1, 'thiếu cột Khóa');
  });

  test('Chiết khấu cổ tức sửa tay: tăng trưởng EPS / tỷ lệ chi trả theo năm, g dài hạn, chi phí vốn; mã trả chưa đều vẫn có bảng để nhập', function () {
    const cos = ['AAA', 'BBB', 'CCC', 'DDD'].map((s) => corp(s, 0, { extra: true }));
    const run = setup(cos, { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const auto = run('AAA').ddm;
    auto.inputs.rows.forEach((r) => r.used.forEach((x, i) => near(x, r.auto[i], 1e-12, r.key)));
    const gs = [0.1, 0.1, null, null, null], ps = [null, null, 0.5, 0.5, 0.5];
    const dd = run('AAA', { overrides: { dg: gs, dp: ps, dgL: 0.03, dr: 0.11 } }).ddm;
    let e = 1000, d = 0, pv = 0;
    for (let t = 1; t <= 5; t++) {
      e *= 1 + (gs[t - 1] != null ? gs[t - 1] : 0.06 + (0.03 - 0.06) * (t - 1) / 4);
      const pT = 1 - 0.03 / 0.1;
      d = e * (ps[t - 1] != null ? ps[t - 1] : 0.4 + (pT - 0.4) * t / 5);
      pv += d / Math.pow(1.11, t);
    }
    pv += d * 1.03 / 0.08 / Math.pow(1.11, 5);
    near(dd.value, pv, 1e-6);
    eq(dd.manual, true);
    eq(V.describeEdits(dd.edits), 'Tăng trưởng EPS (năm 1, năm 2); Tỷ lệ chi trả tiền mặt (năm 3, năm 4, năm 5); Tăng trưởng dài hạn (cổ tức); Chi phí vốn chủ (cổ tức)');
    // Giả định cổ tức không làm DCF coi là "nhập tay".
    eq(run('AAA', { overrides: { dg: gs } }).dcf.manual, false);
    // Trả cổ tức chưa đều: không áp dụng nhưng vẫn có bảng; nhập tay thì tính.
    const a = corp('AAA', 0, { extra: true });
    a.v.div['2022'] = 0; a.v.div['2023'] = 0;
    const run2 = setup([a].concat(['BBB', 'CCC', 'DDD'].map((s) => corp(s, 0))), { AAA: 10, BBB: 10, CCC: 10, DDD: 10 });
    const g = run2('AAA').ddm;
    eq(g.value, null); eq(g.gated, true); eq(g.inputs.rows.length, 2);
    eq(run2('AAA', { overrides: { dp: [0.5, 0.5, 0.5, 0.5, 0.5] } }).ddm.value > 0, true);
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
