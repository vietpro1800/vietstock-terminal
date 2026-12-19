// Kiểm thử hồ sơ doanh nghiệp của Xếp hạng cơ bản (js/powerrank-profile.js).
// Chạy: `node tests/powerrank-profile.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    ['config.js', 'indicators.js', 'powerrank.js', 'asset-quality.js', 'valuation.js', 'tech-report.js', 'powerrank-profile.js']
      .forEach((f) => require(path.join(__dirname, '../js', f)));
  }
  const pr = window.VST.powerrank;
  const V = window.VST.valuation;
  const P = window.VST.prProfile;
  const cfg = window.VST.config.powerrank;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  function has(text, part) { if (text.indexOf(part) < 0) throw new Error('thiếu "' + part + '"'); }
  function hasNot(text, part) { if (text.indexOf(part) >= 0) throw new Error('không được có "' + part + '"'); }

  // Mã giả lập như tests/valuation.test.js: năm tăng g, quý = năm / 4, có file bổ sung (dòng tiền, nợ vay, cổ tức).
  function corp(symbol, g, sector) {
    const base = { rev: 1000e9, gp: 200e9, sell: -30e9, admin: -20e9, int: -10e9, ni: 100e9,
      ta: 2000e9, ca: 1000e9, inv: 300e9, tl: 1000e9, cl: 600e9, ll: 400e9, eq: 1000e9,
      cfo: 120e9, capex: -50e9, dep: 50e9, cash: 200e9, sti: 100e9, std: 300e9, ltd: 200e9, mi: 50e9, tax: -25e9, pbt: 125e9, div: -40e9 };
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
    return { kind: 'corp', symbol: symbol, name: 'Công ty ' + symbol, exchange: 'HOSE', sector: sector || 'Thép', shares: 1e8, v: v };
  }
  const cos = [corp('AAA', 0.1), corp('BBB', 0.05), corp('CCC', 0.2), corp('DDD', 0.0), corp('EEE', 0.15, 'Bán lẻ')];
  const prices = { AAA: 12, BBB: 9, CCC: 20, DDD: 8, EEE: 15 };
  const res = pr.score(cos, { weights: cfg.weights, prices: prices, macro: 6, ivFactor: 30 });
  const rowOf = (s) => res.rows.find((x) => x.symbol === s);
  const coOf = (s) => cos.find((x) => x.symbol === s);
  const valOf = (s) => V.analyze({ row: rowOf(s), company: coOf(s), companies: cos, result: res, kind: 'corp', beta: 1, betaInfo: { raw: 1, adj: 1, n: 250 } }, cfg.valuation);

  // Nến ngày giả lập: xu hướng tăng đều có dao động.
  function bars(n, start) {
    const out = [];
    let c = start || 10;
    for (let i = 0; i < n; i++) {
      c = c * (1 + 0.002 + 0.01 * Math.sin(i / 5));
      out.push({ time: 1700000000 + i * 86400, open: c * 0.99, high: c * 1.01, low: c * 0.98, close: c, volume: 1e6 + (i % 7) * 1e5 });
    }
    return out;
  }

  test('So sánh cùng ngành: chỉ mã cùng ngành, xếp theo tổng điểm, có trung vị', function () {
    const p = P.peers(rowOf('AAA'), res, 'corp', 10);
    eq(p.count, 4, 'ngành Thép có 4 mã');
    eq(p.rows.some((r) => r.symbol === 'EEE'), false, 'không lấy mã ngành khác');
    for (let i = 1; i < p.rows.length; i++) if (p.rows[i - 1].total < p.rows[i].total) throw new Error('chưa xếp theo tổng điểm');
    eq(p.rows.filter((r) => r.self).length, 1);
    eq(p.rows[p.selfPos - 1].symbol, 'AAA');
    if (p.median.total == null || p.median.cap == null) throw new Error('thiếu trung vị');
  });

  test('So sánh cùng ngành: mã ngoài top vẫn được giữ ở dòng cuối', function () {
    const p0 = P.peers(rowOf('AAA'), res, 'corp', 10);
    const last = p0.rows[p0.rows.length - 1].symbol;
    const p = P.peers(rowOf(last), res, 'corp', 2);
    eq(p.rows.length, 2);
    eq(p.rows[1].symbol, last);
    eq(p.rows[1].sectorRank, p0.count);
  });

  test('Ngân hàng: so với mọi ngân hàng đã chấm, cột NIM và tăng trưởng TOI', function () {
    const p = P.peers(rowOf('AAA'), res, 'bank', 10);
    eq(p.count, res.rows.length);
    eq(p.cols.m2, 'NIM');
  });

  test('Sở hữu nước ngoài từ room VNDirect', function () {
    const rows = [
      { time: 1, net: 1e9, buyVal: 3e9, sellVal: 2e9, totalRoom: 49e6, currentRoom: 9e6 },
      { time: 2, net: -2e9, buyVal: 1e9, sellVal: 3e9, totalRoom: 49e6, currentRoom: 10e6 },
    ];
    const o = P.ownership(rows, 1e8);
    near(o.room.pct, 0.39, 1e-9, 'đang sở hữu (49 − 10) / 100 triệu');
    near(o.room.limitPct, 0.49, 1e-9);
    near(o.room.leftPct, 0.10, 1e-9);
    eq(o.flow.n, 2);
    eq(o.flow.net, -1e9);
    eq(o.flow.buyDays, 1);
  });

  test('Room không hợp lý (vượt số CP, âm) thì bỏ, vẫn giữ dòng tiền khối ngoại', function () {
    const o = P.ownership([{ time: 1, net: 5e8, totalRoom: 300e6, currentRoom: 10e6 }], 1e8);
    eq(o.room, null);
    eq(o.flow.net, 5e8);
    eq(P.ownership([{ time: 1, net: 0, totalRoom: 10e6, currentRoom: 20e6 }], 1e8).room, null);
    eq(P.ownership(null, null), null);
  });

  test('Cổ đông không kiểm soát lấy kỳ gần nhất có số', function () {
    const m = P.minority(coOf('AAA'));
    eq(m.period, 'Q3/2026');
    near(m.pct, 0.05, 1e-9);
    eq(P.minority({ v: {} }), null);
  });

  test('Tín hiệu kỹ thuật: 8 chỉ báo, hiệu suất, kế hoạch', function () {
    const r = window.VST.techReport.analyze(bars(300), { symbol: 'AAA', cfg: cfg.report });
    const t = P.techSummary(r);
    eq(t.signals.length, 8);
    eq(t.buys + t.sells, t.total);
    eq(t.perf.length, 5);
    has(t.perf.map((p) => p.label).join(','), '1 năm');
    if (!t.plan || !(t.plan.buyLo <= t.plan.buyHi)) throw new Error('kế hoạch sai');
    eq(P.techSummary(null), null);
  });

  test('Khuyến nghị: có kỹ thuật thì theo ma trận, không thì theo định giá', function () {
    const v = valOf('AAA');
    const r = window.VST.techReport.analyze(bars(300), { symbol: 'AAA', cfg: cfg.report });
    const a = P.recOf(v, r, cfg.report.valuationRecs);
    const b = P.recOf(v, null, cfg.report.valuationRecs);
    eq(a.basis, 'định giá × kỹ thuật');
    eq(b.basis, 'theo định giá');
    eq(P.recOf(null, r), null);
  });

  test('Vẽ đủ 6 khung, không lộ undefined / NaN', function () {
    const row = rowOf('AAA');
    const raw = window.VST.techReport.analyze(bars(300), { symbol: 'AAA', cfg: cfg.report });
    const v = valOf('AAA');
    const html = P.render({
      row: row, kind: 'corp', count: res.rows.length, colors: cfg.colors,
      groups: pr.MODELS.corp.GROUPS.map((g) => ({ label: g.label, v: row.groups[g.id] })),
      val: v, rec: P.recOf(v, raw, cfg.report.valuationRecs), tech: P.techSummary(raw), techState: 'ok',
      peers: P.peers(row, res, 'corp', 10), own: P.ownership([{ time: 1700000000, net: 1e9, buyVal: 2e9, sellVal: 1e9, totalRoom: 49e6, currentRoom: 9e6 }], 1e8),
      ownState: 'ok', minority: P.minority(coOf('AAA')),
    });
    ['Điểm Power Rank', 'Tài chính nhiều năm', 'Định giá', 'Tín hiệu kỹ thuật', 'So sánh cùng ngành', 'Cổ đông và khối ngoại',
      'prf-c-score', 'prf-c-own', 'Doanh thu thuần', 'Nước ngoài sở hữu', 'data-profile="'].forEach((x) => has(html, x));
    hasNot(html, 'undefined');
    hasNot(html, 'NaN');
  });

  test('Đang tải / lỗi / thiếu định giá vẫn vẽ được', function () {
    const row = rowOf('DDD');
    const html = P.render({ row: row, kind: 'corp', count: res.rows.length, groups: [], val: null, tech: null, techState: 'loading',
      peers: null, own: null, ownState: 'error' });
    has(html, 'Đang tải giá DDD');
    has(html, 'Chưa định giá được');
    has(html, 'Không tải được giao dịch khối ngoại');
    hasNot(html, 'undefined');
    eq(P.render(null), '');
  });

  test('Biểu đồ cột: cột âm vẽ dưới trục, có nhãn năm', function () {
    const h = P._.barsSvg(['2024', '2025'], [{ v: [100e9, -50e9] }]);
    has(h, 'prf-neg');
    has(h, '<span>2025</span>');
    eq(P._.barsSvg(['2024'], [{ v: [null] }]), '');
  });

  if (isNode) {
    let fail = 0;
    results.forEach(function (r) { console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : '\n  ' + r.err)); if (!r.ok) fail++; });
    console.log('\n' + (results.length - fail) + '/' + results.length + ' đạt');
    if (fail) process.exit(1);
  } else {
    const box = document.getElementById('results-powerrank-profile');
    if (box) box.innerHTML = results.map((r) => '<p class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err) + '</p>').join('');
  }
})();
