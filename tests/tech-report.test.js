// Kiểm thử báo cáo phân tích kỹ thuật trong js/tech-report.js.
// Chạy: `node tests/tech-report.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    ['indicators', 'priceboard', 'tech-report'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  }
  const TR = window.VST.techReport;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }

  // Nến giả lập: giá theo hàm f(i), dao động nhỏ có tính lặp lại (không ngẫu nhiên).
  const T0 = Date.UTC(2025, 0, 2) / 1000 - 7 * 3600;
  function mk(n, f, vol) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = f(i), o = f(Math.max(0, i - 1));
      const w = 0.01 * c * (1 + (i % 5) / 5);
      out.push({ time: T0 + i * 86400, open: o, high: Math.max(o, c) + w, low: Math.min(o, c) - w, close: c, volume: vol ? vol(i) : 1e6 });
    }
    return out;
  }
  const wave = (i) => Math.sin(i / 6) * 0.8;
  const up = mk(300, (i) => 10 + i * 0.05 + wave(i));
  const down = mk(300, (i) => 40 - i * 0.08 + wave(i));
  // Giảm dài rồi hồi 8 phiên mạnh, khối lượng tăng.
  const rebound = mk(300, (i) => (i < 292 ? 40 - i * 0.08 + wave(i) : 40 - 291 * 0.08 + wave(291) + (i - 291) * 0.5), (i) => (i >= 292 ? 2e6 : 1e6));

  test('Trong phiên: KL so bình quân 20 phiên cùng giờ (VST.VOL_CURVE), phiên cũ giữ nguyên', function () {
    const keep = window.VST.VOL_CURVE;
    window.VST.VOL_CURVE = [[540, 0], [690, 0.428], [780, 0.428], [885, 0.888]];
    try {
      const lastT = rebound[rebound.length - 1].time;
      const full = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE', now: lastT + 86400 * 3 });
      const noon = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE', now: lastT + 12 * 3600 });
      const early = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE', now: lastT + 9 * 3600 + 5 * 60 });
      if (full.volLive) throw new Error('phiên đã qua không phải trong phiên');
      if (!noon.volLive || Math.abs(noon.volRatio - full.volRatio / 0.428) > 1e-9) throw new Error('12:00 phải chia 0,428: ' + noon.volRatio + ' / ' + full.volRatio);
      if (early.volRatio !== null) throw new Error('đầu phiên chưa so');
    } finally { window.VST.VOL_CURVE = keep; }
  });

  test('Báo lỗi tiếng Việt khi dưới 60 phiên', function () {
    let msg = '';
    try { TR.analyze(up.slice(0, 40), { symbol: 'AAA' }); } catch (e) { msg = e.message; }
    ok(/60 phiên/.test(msg), msg);
  });

  test('Xu hướng tăng: trạng thái và quan điểm tích cực', function () {
    const r = TR.analyze(up, { symbol: 'AAA', exchange: 'HOSE' });
    eq(r.state.id, 'up');
    ok(r.ma50 > r.ma200 && r.close > r.ma200, 'MA');
    ok(/TÍCH CỰC|TRUNG LẬP/.test(r.stance.label), r.stance.label);
  });

  test('Xu hướng giảm: trạng thái giảm hoặc hồi kỹ thuật, quan điểm không tích cực', function () {
    const r = TR.analyze(down, { symbol: 'AAA', exchange: 'HOSE' });
    ok(r.state.id === 'down' || r.state.id === 'rebound', r.state.id);
    ok(r.stance.cls !== 'pos', r.stance.label);
    ok(r.close < r.ma200, 'dưới MA200');
  });

  test('Nhịp hồi trong xu hướng giảm: hồi kỹ thuật, chuỗi phiên tăng, khối lượng trên bình quân', function () {
    const r = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE' });
    ok(r.state.id === 'rebound' || r.state.id === 'recover', r.state.id);
    ok(r.streak >= 5, 'chuỗi tăng ' + r.streak);
    ok(r.volRatio > 1.2, 'KL ' + r.volRatio);
  });

  test('Mốc kháng cự tăng dần trên giá, hỗ trợ giảm dần dưới giá, tối đa 6 mỗi phía', function () {
    const r = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE' });
    ok(r.res.length > 0 && r.sup.length > 0, 'có mốc');
    ok(r.res.length <= 6 && r.sup.length <= 6, 'tối đa 6');
    r.res.forEach((x, i) => { ok(x.p > r.close, 'KC trên giá'); if (i) ok(x.p > r.res[i - 1].p, 'KC tăng dần'); });
    r.sup.forEach((x, i) => { ok(x.p < r.close, 'HT dưới giá'); if (i) ok(x.p < r.sup[i - 1].p, 'HT giảm dần'); });
    eq(r.res[0].name, 'KC 1'); eq(r.sup[0].name, 'HT 1');
  });

  test('Giá trần/sàn phiên sau theo biên độ sàn (HOSE ±7%)', function () {
    const r = TR.analyze(up, { symbol: 'AAA', exchange: 'HOSE' });
    ok(Math.abs(r.lim.ceil / r.close - 1.07) < 0.01, 'trần ' + r.lim.ceil);
    ok(Math.abs(r.lim.floor / r.close - 0.93) < 0.01, 'sàn ' + r.lim.floor);
  });

  test('Kế hoạch: cắt lỗ < vùng mua < giá, mục tiêu trên giá; không dùng giá trần/sàn làm vùng mua', function () {
    const r = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE' });
    const p = r.plan;
    ok(p.stop < p.buyLo && p.buyLo <= p.buyHi && p.buyHi < r.close, JSON.stringify(p));
    ok(p.t1 > r.close && p.t2 >= p.t1, 'mục tiêu');
    ok(Math.abs(p.buyLo - r.lim.floor) > 1e-9, 'vùng mua không phải giá sàn');
  });

  test('Xác suất 3 kịch bản cộng lại 100%, mỗi kịch bản ≥ 10%', function () {
    [up, down, rebound].forEach(function (b) {
      const r = TR.analyze(b, { symbol: 'AAA', exchange: 'HOSE' });
      const s = r.scenarios.reduce((t, x) => t + x.prob, 0);
      eq(s, 100);
      r.scenarios.forEach((x) => ok(x.prob >= 10, 'xác suất ' + x.prob));
    });
  });

  test('So sánh với VN-Index khi có dữ liệu chỉ số', function () {
    const r = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE', index: up });
    ok(r.idx && r.idx.chg20 != null && r.idx.ma20 > 0, 'idx');
  });

  test('P/B phân vị 1 năm từ VCSH theo quý', function () {
    const eq_ = {}; ['2024', '2025'].forEach((y) => { eq_[y] = 1e12; });
    ['2025Q1', '2025Q2', '2025Q3', '2025Q4'].forEach((k) => { eq_[k] = 1e12; });
    const company = { shares: 1e8, v: { eq: eq_ } };
    const r = TR.analyze(rebound, { symbol: 'AAA', exchange: 'HOSE', company: company });
    ok(r.pbStat, 'có P/B');
    ok(Math.abs(r.pbStat.now - (r.close * 1000 * 1e8) / 1e12) < 1e-9, 'P/B hiện tại');
    ok(r.pbStat.pctile > 0 && r.pbStat.pctile <= 1, 'phân vị');
  });

  test('Khối ngoại: tổng mua ròng 10 phiên, số phiên mua ròng', function () {
    const foreign = []; for (let i = 0; i < 12; i++) foreign.push({ time: T0 + i * 86400, net: i % 3 === 0 ? -1e9 : 2e9 });
    const r = TR.analyze(up, { symbol: 'AAA', exchange: 'HOSE', foreign: foreign });
    eq(r.foreign.n, 10);
    eq(r.foreign.buys, 7); // 10 phiên cuối (i = 2…11): bán ròng ở i = 3, 6, 9
    ok(Math.abs(r.foreign.sum - (7 * 2e9 - 3 * 1e9)) < 1, 'tổng ' + r.foreign.sum);
  });

  test('HTML báo cáo đủ các mục, có biểu đồ, không có undefined/NaN', function () {
    [up, down, rebound].forEach(function (b) {
      const html = TR.render(TR.analyze(b, { symbol: 'AAA', name: 'Công ty A', exchange: 'HOSE', index: up, review: { paragraphs: ['Doanh thu tăng.'], verdict: 'TRUNG LẬP' } }));
      ['Tóm tắt xu hướng', 'Chỉ báo kỹ thuật', 'Vị thế xu hướng', 'kháng cự — hỗ trợ', 'Dòng tiền', 'Nền cơ bản', 'Ba kịch bản', 'Kết luận', '<svg', 'rp-banner'].forEach(function (k) {
        ok(html.indexOf(k) >= 0, 'thiếu ' + k);
      });
      ok(!/undefined|NaN/.test(html), 'có undefined/NaN');
    });
  });

  test('Mã không có số liệu cơ bản: bỏ hẳn mục Nền cơ bản, các mục khác giữ nguyên', function () {
    const html = TR.render(TR.analyze(up, { symbol: 'AAA', name: 'Công ty A', exchange: 'HOSE', index: up }));
    ok(html.indexOf('Nền cơ bản tác động') < 0 && html.indexOf('Ba kịch bản') > 0 && html.indexOf('Kết luận') > 0);
  });

  test('P/E, P/B lịch sử: EPS 4 quý, chỉ dùng sau ngày kết thúc kỳ + lag; trung bình, độ lệch chuẩn, phân vị', function () {
    // LNST năm 2024 = 100 tỷ, 4 quý 2025 mỗi quý 30 tỷ (TTM Q4/2025 = 120 tỷ); VCSH 1.000 tỷ; 1 triệu cp.
    const co = { shares: 1e6, v: { ni: { '2024': 100e9, '2025Q1': 30e9, '2025Q2': 30e9, '2025Q3': 30e9, '2025Q4': 30e9 },
      eq: { '2024': 1000e9, '2025Q4': 1000e9 } } };
    const t0 = Date.UTC(2025, 0, 1) / 1000;
    const bars = [];
    for (let i = 0; i < 230; i++) bars.push({ time: t0 + i * 2 * 86400, close: 1000 }); // giá 1 triệu đồng → vốn hóa 1.000 tỷ
    const h = TR._.valuationHistory(bars, co, 45);
    ok(h.pe && h.pb, 'có chuỗi P/E, P/B');
    near(h.pe.series[0].v, 10, 1e-9, 'trước khi có số 2025: P/E theo LNST 2024 (sau lag)');
    near(h.pe.now, 1000e9 / 120e9, 1e-9, 'cuối kỳ: TTM 4 quý 2025');
    near(h.pb.now, 1, 1e-9);
    ok(h.pe.sd > 0 && h.pe.lo < h.pe.hi, 'thống kê');
    eq(h.pe.pctile > 0 && h.pe.pctile <= 1, true);
  });

  test('Có định giá cơ bản: thêm trang 4 với mục định giá và biểu đồ biên độ', function () {
    const val = {
      symbol: 'AAA', price: 20, priceVnd: 20000, fair: 25000, lo: 18000, hi: 31000, upside: 0.25, verdict: 'Rẻ, biên an toàn cao',
      methods: [{ id: 'pe', label: 'P/E so sánh', value: 24000, wUsed: 0.5, basis: 'EPS × P/E', note: '' },
        { id: 'ri', label: 'Thu nhập thặng dư', value: 26000, wUsed: 0.5, basis: 'BVPS × P/B', note: '' },
        { id: 'pb', label: 'P/B so sánh', value: null, basis: 'VCSH âm', note: '' }],
      paragraphs: ['Giá trị hợp lý tổng hợp của AAA khoảng 25,00.', 'Kết luận định giá: Rẻ, biên an toàn cao.'],
      beta: 1.1, r: 0.128, rf: 0.04, mrp: 0.08, g: 0.04,
    };
    const html = TR.render(TR.analyze(up, { symbol: 'AAA', name: 'Công ty A', exchange: 'HOSE', index: up, valuation: val }));
    // Không DCF: trang 4 tổng hợp, trang 5 định giá so sánh (kết luận nằm ở trang 3).
    eq((html.match(/class="rp-page"/g) || []).length, 5);
    ['Định giá và khuyến nghị', 'Tổng hợp định giá', 'Đóng góp', 'Chi phí vốn', 'Biên độ định giá', 'rp-vchart', 'Thị giá 20,00', 'Định giá so sánh',
      'Thu nhập thặng dư'].forEach((k) => ok(html.indexOf(k) >= 0, 'thiếu ' + k));
    ok(html.indexOf('Kết luận và lịch theo dõi') < html.indexOf('Định giá so sánh'), 'kết luận nằm ở trang 3, trước định giá');
    ok(html.indexOf('KHUYẾN CÁO') < 0, 'không còn đoạn khuyến cáo');
    // Có cấu hình miễn trừ trách nhiệm: thêm 1 trang cuối, đúng thứ tự đoạn, kèm khối liên hệ.
    const brand = { name: 'X', disclaimer: { title: 'TUYÊN BỐ MIỄN TRỪ TRÁCH NHIỆM', paragraphs: ['Đoạn một.', 'Đoạn hai.'], contacts: [{ title: 'Công ty X', lines: ['Email: a@b'] }] } };
    const hd = TR.render(TR.analyze(up, { symbol: 'AAA', index: up, valuation: val, brand: brand }));
    eq((hd.match(/class="rp-page/g) || []).length, 6, 'thêm trang miễn trừ');
    ok(hd.lastIndexOf('TUYÊN BỐ MIỄN TRỪ TRÁCH NHIỆM') > hd.indexOf('Định giá so sánh'), 'miễn trừ ở trang cuối');
    ok(hd.indexOf('Đoạn một.') < hd.indexOf('Đoạn hai.') && hd.indexOf('Email: a@b') > 0, 'nội dung miễn trừ');

    // 3 loại báo cáo: kỹ thuật = trang 1–3 (+ miễn trừ), định giá = trang 1 định giá + các trang định giá, kết hợp = cả hai.
    const rep = TR.analyze(up, { symbol: 'AAA', name: 'Công ty A', exchange: 'HOSE', index: up, valuation: val, brand: brand });
    const pages = (x) => (x.match(/class="rp-page/g) || []).length;
    const ht = TR.render(rep, { kind: 'tech' }), hv = TR.render(rep, { kind: 'val' }), hf = TR.render(rep, { kind: 'full' });
    eq(pages(ht), 4, 'kỹ thuật: 3 trang + miễn trừ');
    eq(pages(hv), 4, 'định giá: trang 1 + 2 trang định giá + miễn trừ');
    eq(pages(hf), 6, 'kết hợp: 3 + 2 + miễn trừ');
    ok(ht.indexOf('Định giá so sánh') < 0 && ht.indexOf('Kết luận và lịch theo dõi') > 0, 'báo cáo kỹ thuật không có trang định giá');
    ok(hv.indexOf('Ba kịch bản') < 0 && hv.indexOf('Chỉ báo kỹ thuật') < 0, 'báo cáo định giá không có trang kỹ thuật');
    ['BÁO CÁO ĐỊNH GIÁ', 'Chiến lược theo định giá', 'Tóm tắt định giá', 'Giá theo phương pháp', 'rp-chart', '>MUA<', 'Giá trị hợp lý 25.000', 'Định giá so sánh', 'Trang 4']
      .forEach((k) => ok(hv.indexOf(k) >= 0, 'báo cáo định giá thiếu ' + k));
    ok(hv.indexOf('class="rp-banner"') < hv.indexOf('Chiến lược theo định giá'), 'trang 1 định giá có dải tiêu đề');
    eq(TR.render(TR.analyze(up, { symbol: 'AAA', index: up }), { kind: 'val' }).indexOf('Chiến lược theo định giá'), -1, 'không có định giá thì lùi về kỹ thuật');
    ok(hf.indexOf('Chiến lược đầu tư') > 0 && hf.indexOf('Quan điểm chung') > 0 && hf.indexOf('Chiến lược hành động') < 0, 'kết hợp có trang 1 riêng');
    ok(hf.indexOf('Ba kịch bản') > 0 && hf.indexOf('Định giá so sánh') > hf.indexOf('Ba kịch bản'), 'kết hợp: trang kỹ thuật 2–3 rồi định giá');
    eq(TR.mixedRec({ valuation: { upside: 0.3 }, stance: { cls: 'neg' } }).label, 'THEO DÕI MUA');
    eq(TR.mixedRec({ valuation: { upside: -0.3 }, stance: { cls: 'pos' } }).label, 'LƯỚT SÓNG NGẮN');
    eq(TR.valuationRec({ upside: 0.3 }).label, 'MUA');
    eq(TR.valuationRec({ upside: 0 }).label, 'NẮM GIỮ');
    eq(TR.valuationRec({ upside: -0.5 }, [[0.1, 'A', 'pos'], [null, 'B', 'neg']]).label, 'B');
    ok(!/undefined|NaN/.test(html), 'có undefined/NaN');
    eq((TR.render(TR.analyze(up, { symbol: 'AAA', index: up })).match(/class="rp-page"/g) || []).length, 3, 'không có định giá thì 3 trang');
    // Có DCF: thêm bảng giả định, độ nhạy và kết luận sang trang 5.
    const withDcf = Object.assign({}, val, { dcf: { value: 26000, g1: 0.1, gL: 0.04, m: 0.15, tax: 0.2, capexPct: 0.05, depPct: 0.04, nwcPct: 0.1,
      wD: 0.3, wacc: 0.1, tvShare: 0.7, ke: 0.128, kd: 0.08, rev0: 1000e9, sumPv: 500e9, tv: 3000e9, pvTv: 1860e9, ev: 2360e9, cash: 300e9, debt: 500e9, mi: 0,
      eq: 2160e9, shares: 1e8, baseYear: 2025, baseEnd: null, overridden: { g: false, m: false },
      proj: [1, 2, 3, 4, 5].map((t) => ({ t: t, g: 0.1, rev: 1100e9, ebit: 165e9, tax: 33e9, dep: 44e9, capex: 55e9, dNwc: 10e9, fcff: 111e9, df: 0.9, pv: 100e9 })),
      sens: { waccs: [0.09, 0.1, 0.11], gs: [0.03, 0.04, 0.05], grid: [[1, 2, 3], [4, 26000, 6], [7, 8, null]] },
      last: { rev: 1144e9, ebit: 172e9, tax: 34e9, dep: 46e9, capex: 57e9, dNwc: 4e9, fcff: 123e9, niP: 120e9, netB: 20e9, fcfe: 125e9 } } });
    withDcf.fcfe = { value: 24000, ke: 0.128, gL: 0.04, ps: 1, sumPv: 450e9, tv: 1400e9, pvTv: 1650e9, cash: 300e9, eq: 2400e9, shares: 1e8, tvShare: 0.79,
      proj: withDcf.dcf.proj.map((y) => Object.assign({}, y, { niP: 110e9, netB: 20e9, fcfe: 109e9, dfE: 0.88, pvE: 96e9 })), last: withDcf.dcf.last,
      sens: { kes: [0.118, 0.128, 0.138], gs: [0.03, 0.04, 0.05], grid: [[1, 2, 3], [4, 24000, 6], [7, 8, null]] } };
    const h5 = TR.render(TR.analyze(up, { symbol: 'AAA', index: up, valuation: withDcf }));
    // Có DCF: thêm 2 trang (dự phóng FCFF + FCFE; kết quả FCFE | FCFF + độ nhạy).
    eq((h5.match(/class="rp-page"/g) || []).length, 7);
    ['Chi phí vốn', 'Dự phóng dòng tiền', 'Dòng tiền thuần cho cổ đông (FCFE)', '(+) Vay nợ ròng', 'Dài hạn', 'Định giá theo FCFE', 'Định giá theo FCFF',
      'Giá trị doanh nghiệp (EV)', 'Độ nhạy FCFE', 'Độ nhạy FCFF'].forEach((k) => ok(h5.indexOf(k) >= 0, 'thiếu ' + k));
    ok(!/undefined|NaN/.test(h5), 'có undefined/NaN');
  });

  test('Ngân hàng: trang thu nhập thặng dư 5 năm (cùng giá trị với FCFE), P/B hợp lý theo ROE ở trang so sánh', function () {
    if (!(window.VST.valuation && window.VST.powerrank)) {
      if (!isNode) return;
      const path = require('path');
      ['config', 'powerrank', 'valuation'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
    }
    const V = window.VST.valuation;
    const per = ['2021', '2022', '2023', '2024', '2025'];
    const P = { periods: per, get: (p, k) => (k === 'eq' ? 1000e9 : k === 'ta' ? 10000e9 * Math.pow(1.1, Number(p) - 2021) : null) };
    const fe = V._.bankFcfe(P, 2025, { r: 0.11, gL: 0.04, shares: 1e8, roe: 0.18 }, window.VST.config.powerrank.valuation);
    near(fe.ri.eq, fe.eq, 1e3, 'thu nhập thặng dư = FCFE');
    const val = {
      symbol: 'BBB', kind: 'bank', price: 20, priceVnd: 20000, fair: 25000, lo: 18000, hi: 31000, upside: 0.25, verdict: 'Rẻ',
      methods: [{ id: 'pb', label: 'P/B so sánh', value: 18000, wUsed: 1 / 3, basis: '', note: '' },
        { id: 'ri', label: 'P/B hợp lý theo ROE', value: 26000, wUsed: 1 / 3, basis: '', note: '' },
        { id: 'fcfe', label: 'Thu nhập thặng dư', value: fe.value, wUsed: 1 / 3, basis: '', note: '' }],
      ri: { roe: 0.18, pb: 2, bvps: 10000 }, fcfe: fe, paragraphs: ['x'], beta: 1, r: 0.11, rf: 0.04, mrp: 0.08, g: 0.04,
    };
    const h = TR.render(TR.analyze(up, { symbol: 'BBB', index: up, valuation: val }));
    ['Định giá thu nhập thặng dư', 'Dự phóng thu nhập thặng dư', '(−) Chi phí vốn chủ', 'Thu nhập thặng dư năm 6', 'Vốn chủ sở hữu hiện tại',
      'P/B hợp lý theo ROE'].forEach((k) => ok(h.indexOf(k) >= 0, 'thiếu ' + k));
    ok(h.indexOf('FCFE ngân hàng') < 0, 'còn tên FCFE ngân hàng');
    ok(!/undefined|NaN/.test(h), 'có undefined/NaN');
  });

  test('Viết hoa sau dấu hai chấm, giữ nguyên giờ, link, email, thuộc tính', function () {
    const cap = TR._.capAfterColon;
    eq(cap('<b>Xác nhận:</b> đóng cửa trên 20'), '<b>Xác nhận:</b> Đóng cửa trên 20');
    eq(cap('hồi mạnh: giá tăng; mục tiêu: 21,40'), 'hồi mạnh: Giá tăng; mục tiêu: 21,40');
    eq(cap('<p style="a: b">lúc 8:30, https://x.vn, Email: cskh@x.vn</p>'), '<p style="a: b">lúc 8:30, https://x.vn, Email: cskh@x.vn</p>');
    eq(cap('Trạng thái: <b class="x">ưu tiên</b>'), 'Trạng thái: <b class="x">Ưu tiên</b>');
    const html = TR.render(TR.analyze(up, { symbol: 'AAA', index: up, created: Date.UTC(2026, 11, 5, 3) / 1000 }));
    ok(!/:(\s|<[^>]+>)*\p{Ll}/u.test(html.replace(/<[^>]*>/g, (t) => t.replace(/:/g, ''))), 'còn chữ thường sau dấu :');
    ok(html.indexOf('· 05/12/2026') > 0, 'ngày trên dải tiêu đề là ngày xuất báo cáo');
  });

  test('Kết luận 3 đoạn: bối cảnh, động lượng + vùng giá, hành động có mục tiêu và cắt lỗ', function () {
    [up, down, rebound].forEach(function (bars) {
      const r = TR.analyze(bars, { symbol: 'AAA' });
      const c = TR._.conclusion(r);
      eq(c.length, 3, 'số đoạn');
      ok(c.every((t) => t.indexOf('AAA') >= 0 || /^Các chỉ báo/.test(t)), 'có mã');
      ok(/MACD/.test(c[1]) && /RSI/.test(c[1]), 'đoạn 2 có MACD, RSI');
      ok(/^Nhà đầu tư/.test(c[2]), 'đoạn 3 là hành động');
      ok(/\d+(,\d+)?–\d+(,\d+)?/.test(c[2]), 'có vùng giá');
      ok(/(cắt lỗ|đánh mất vùng)/.test(c[2]), 'có ngưỡng cắt lỗ');
      ok(c.every((t) => !/NaN|undefined|–\s*–/.test(t)), 'không có số lỗi: ' + c.join(' | '));
    });
    const r = TR.analyze(rebound, { symbol: 'AAA' });
    ok(/hồi phục/.test(TR._.conclusion(r)[0]), 'nhịp hồi được mô tả là hồi phục');
    const html = TR.render(r);
    ok(html.indexOf(TR._.conclusion(r)[2].slice(0, 30)) >= 0, 'kết luận có trong báo cáo');
  });

  test('Luận điểm đầu tư: 3 đoạn khuyến nghị → cơ sở định giá → rủi ro và hành động', function () {
    const val = {
      symbol: 'AAA', kind: 'corp', price: 20, priceVnd: 20000, fair: 25000, lo: 18000, hi: 31000, upside: 0.25, verdict: 'Rẻ, biên an toàn cao', spread: 2.5,
      eps: 2500, bvps: 16000, peer: { pe: 10, pb: 1.4, scope: 'ngành Thép' }, hist: { roe: 0.16 }, r: 0.12,
      ddm: { dps: 1000, years: 5, of: 5, value: null },
      methods: [{ id: 'pe', label: 'P/E so sánh', value: 24000 }, { id: 'ri', label: 'Thu nhập thặng dư', value: 26000 }],
      paragraphs: ['x', 'Kết luận định giá: Rẻ, biên an toàn cao.'], beta: 1.1, rf: 0.04, mrp: 0.08, g: 0.04,
    };
    const r = TR.analyze(up, { symbol: 'AAA', index: up, valuation: val });
    const t = TR._.investmentThesis(r, { recs: [[0.1, 'MUA', 'pos'], [null, 'BÁN', 'neg']], buyMargin: 0.15 });
    eq(t.length, 3, 'số đoạn');
    ok(/mức MUA/.test(t[0]) && /25\.000/.test(t[0]), 'khuyến nghị + giá trị hợp lý: ' + t[0]);
    ok(/lợi suất 5,0%/.test(t[0]) && /\+30,0%/.test(t[0]), 'tổng lợi nhuận kỳ vọng gồm cổ tức: ' + t[0]);
    ok(/21\.250/.test(t[0]), 'vùng tích lũy = giá trị hợp lý × 0,85');
    ok(/P\/E 8,0x/.test(t[1]) && /thấp hơn trung vị ngành Thép/.test(t[1]) && /P\/E 10,0x/.test(t[1]), 'bội số hiện tại, trung vị, ngầm định: ' + t[1]);
    ok(/ROE bình quân 16,0% cao hơn chi phí vốn chủ 12,0%/.test(t[1]), 'ROE vs chi phí vốn');
    ok(/chênh nhau 2,5 lần/.test(t[2]) && /cổ tức tiền mặt đều 5\/5 năm/.test(t[2]) && /tích lũy dưới 21\.250/.test(t[2]), 'rủi ro, hỗ trợ, hành động: ' + t[2]);
    const html = TR.render(r, { kind: 'val', recs: [[0.1, 'MUA', 'pos'], [null, 'BÁN', 'neg']] });
    ok(html.indexOf('Luận điểm đầu tư') >= 0, 'tiêu đề Luận điểm đầu tư');
    ok(/tổng lợi nhuận kỳ vọng khoảng \+30,0%/.test(html), 'trang 1 có tổng lợi nhuận kỳ vọng');
  });

  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
    if (failed.length) process.exitCode = 1;
  } else {
    const el = document.getElementById('results-tech-report');
    if (el) {
      el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
        r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
        '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
    }
  }
})();
