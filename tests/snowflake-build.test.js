// Kiểm thử dựng bông tuyết FiinPro cho admin từ bộ file đã lưu (js/snowflake-build.js).
// Chạy: `node tests/snowflake-build.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    ['config', 'powerrank', 'asset-quality', 'valuation', 'snowflake', 'snowflake-build'].forEach(function (f) {
      require(path.join(__dirname, '../js/' + f + '.js'));
    });
  }
  const VST = window.VST;
  const SB = VST.snowflakeBuild;
  const SF = VST.snowflake;
  const results = [];
  const pending = [];

  function test(name, fn) {
    try {
      const r = fn();
      if (r && r.then) pending.push(r.then(() => results.push({ name: name, ok: true }), (e) => results.push({ name: name, ok: false, err: e.message })));
      else results.push({ name: name, ok: true });
    } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }

  // ---------- Bảng giả lập kiểu FiinPro (như tests/powerrank.test.js) ----------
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


  // File bổ sung doanh nghiệp: dòng tiền kinh doanh, cổ tức đã trả, LNST công ty mẹ.
  function suppTable(syms) {
    const h = (name, per) => name + '\nHợp nhất\n' + per + '\nĐơn vị: VND';
    const years = [2021, 2022, 2023, 2024, 2025];
    const header = ['STT', 'Mã', 'Tên công ty', 'Sàn']
      .concat(years.map((y) => h('I. Lưu chuyển tiền thuần từ hoạt động kinh doanh (GT)', 'Quý: Hàng năm\nNăm: ' + y)))
      .concat(years.map((y) => h('6. Cổ tức đã trả (GT)', 'Quý: Hàng năm\nNăm: ' + y)));
    return [['DE - Doanh nghiệp'], header].concat(syms.map((s, i) => [i + 1, s, 'Công ty ' + s, 'HOSE']
      .concat(years.map(() => 120e9)).concat(years.map(() => -40e9))));
  }
  const CORPS = [
    { symbol: 'HPG', sector: 'Tài nguyên Cơ bản', base: base(), growth: 0.15 },
    { symbol: 'HSG', sector: 'Tài nguyên Cơ bản', base: base(0.6), growth: 0.05 },
    { symbol: 'NKG', sector: 'Tài nguyên Cơ bản', base: base(0.4), growth: -0.05 },
    { symbol: 'TVN', sector: 'Tài nguyên Cơ bản', base: base(0.3), growth: 0.02 },
  ];
  const BANKS = [
    { symbol: 'TCB', base: bankBase(2) }, { symbol: 'VCB', base: bankBase(3) },
    { symbol: 'MBB', base: bankBase(1.5) }, { symbol: 'ACB', base: bankBase(1.2) },
  ];
  const SHEETS = [
    { file: 'DN.xlsx', rows: table(CORPS) },
    { file: 'NH.xlsx', rows: bankTable(BANKS) },
    { file: 'BoSung.xlsx', rows: suppTable(['HPG', 'HSG', 'NKG', 'TVN']) },
  ];
  const PRICES = { HPG: 25, HSG: 18, NKG: 15, TVN: 9, TCB: 24, VCB: 60, MBB: 22, ACB: 25 };

  test('Đọc bộ file như trang Xếp hạng cơ bản: tự nhận doanh nghiệp / ngân hàng, file bổ sung ghép vào doanh nghiệp', function () {
    const p = SB.parseSheets(SHEETS);
    eq(p.errors.length, 0, p.errors.join(' · '));
    eq(p.data.corp.companies.length, 4);
    eq(p.data.bank.companies.length, 4);
    eq(p.data.corp.files.join(','), 'DN.xlsx,BoSung.xlsx');
    const hpg = p.data.corp.companies.find((c) => c.symbol === 'HPG');
    eq(hpg.v.cfo['2025'], 120e9, 'dòng tiền từ file bổ sung');
  });

  test('File bổ sung không có file chính đi kèm → báo lỗi, không đổ vỡ', function () {
    const p = SB.parseSheets([{ file: 'BoSung.xlsx', rows: suppTable(['HPG']) }, { file: 'rac.xlsx', rows: [['x']] }]);
    eq(Object.keys(p.data).length, 0);
    eq(p.errors.length, 2);
  });

  test('Chấm điểm + giá trị hợp lý → bông tuyết FiinPro cho TCB (ngân hàng) và HPG (doanh nghiệp)', async function () {
    const p = SB.parseSheets(SHEETS);
    SB.scoreAll(p.data, PRICES, SB.settings(null));
    ok(p.data.corp.result && p.data.bank.result, 'có kết quả chấm điểm');
    const all = await SB.collect(p.data, { yieldEvery: 2 });
    eq(Object.keys(all).length, 8);
    const packed = SF.unpack(JSON.parse(JSON.stringify(SF.pack(all, { savedAt: 2, manifestAt: 1 }))));
    const tcb = packed.items.TCB, hpg = packed.items.HPG;
    eq(tcb.kind, 'bank'); eq(tcb.source, 'fiin');
    eq(hpg.kind, 'corp');
    [tcb, hpg].forEach(function (m) {
      const res = SF.score(SF.withPrice(m, PRICES[m.symbol]), { noPro: true });
      eq(res.missingPro, 0, m.symbol + ' không có mục "Cần tài khoản Pro"');
      ok(res.known >= 15, m.symbol + ' có số liệu ít nhất 15/30 mục, nhận ' + res.known);
      ok(SF.html(res, {}).indexOf('Cần tài khoản Pro') < 0, m.symbol + ' không hiện chữ Pro');
    });
    const tg = SF.score(SF.withPrice(tcb, 24), {});
    ok(tg.axes.find((a) => a.id === 'health').known >= 3, 'TCB có số liệu sức khỏe ngân hàng (nợ xấu, CAR…)');
  });

  test('Admin xem bản miễn phí: mục thiếu ghi "Thiếu dữ liệu", không ghi "Cần tài khoản Pro"', function () {
    const m = SF.fromFree({ symbol: 'AAA', sector: null, ratio: null, val: { pe: 10, pb: 1.2 }, peers: [], price: 20 });
    const user = SF.score(m, {});
    const admin = SF.score(m, { noPro: true });
    ok(user.missingPro > 0);
    eq(admin.missingPro, 0);
    const h = SF.html(admin, { proNote: false });
    ok(h.indexOf('Cần tài khoản Pro') < 0, 'không có chữ Pro');
    ok(h.indexOf('Thiếu dữ liệu') >= 0);
  });

  test('Bản đã lưu còn dùng được khi tính từ bộ file hiện tại', function () {
    eq(SB.isFresh(null, { savedAt: 5 }), false);
    eq(SB.isFresh({ items: {}, vh: 1, manifestAt: 5, savedAt: 9 }, { savedAt: 5 }), true);
    eq(SB.isFresh({ items: {}, manifestAt: 5, savedAt: 9 }, { savedAt: 5 }), false, 'bản lưu chưa có lịch sử mỗi cổ phiếu (vh)');
    eq(SB.isFresh({ items: {}, vh: 1, manifestAt: 4, savedAt: 9 }, { savedAt: 5 }), false, 'bộ file mới hơn');
    eq(SB.isFresh({ items: {}, vh: 1, savedAt: 9 }, { savedAt: 5 }), true, 'bản cũ không có manifestAt: so thời điểm lưu');
    eq(SB.isFresh({ items: {}, vh: 1, savedAt: 3 }, { savedAt: 5 }), false);
    eq(SB.isFresh({ items: {} }, null), true);
  });

  test('Thiết lập lấy từ trang Xếp hạng cơ bản, giới hạn trong khoảng hợp lệ', function () {
    const cfg = VST.config.powerrank;
    const st = (o) => SB.settings({ getItem: (k) => (k === 'vst.powerrank.v2' ? JSON.stringify(o) : k === 'vst.powerrank.dcf.v1' ? '{"HPG":{"gL":0.03}}' : null) });
    const a = st({ macro: 99, ivFactor: { corp: 20 }, valuation: { rf: 0.05 } });
    eq(a.macro, 10); eq(a.ivFactor.corp, 20); eq(a.ivFactor.bank, cfg.bank.ivFactor); eq(a.valuation.rf, 0.05); eq(a.valuation.g, cfg.valuation.g);
    eq(a.overrides.HPG.gL, 0.03);
    eq(SB.settings(null).macro, cfg.macro);
  });

  // ---------- ensure(): kho giả ----------
  function fakeEnv(stored, manifest) {
    const saved = [];
    const store = {
      loadManifest: async () => manifest,
      load: async () => ({ manifest: manifest, files: SHEETS.map((s) => ({ name: s.file, arrayBuffer: async () => s })) }),
      saveSnowflake: async (o) => { saved.push(o); },
    };
    const mem = new Map();
    const source = { mem: mem, ttlMs: 60000, get: async () => stored, put: (o) => { mem.set('fiin', o); } };
    return { store: store, source: source, saved: saved };
  }
  // Thư viện đọc Excel và nguồn giá giả (đặt một lần: các kiểm thử bất đồng bộ chạy xen kẽ).
  if (isNode) {
    window.XLSX = { read: (s) => ({ SheetNames: ['S'], Sheets: { S: s } }), utils: { sheet_to_json: (s) => s.rows } };
    VST.VndirectSource = function () { this.getHistoryBatch = async (syms) => { const o = {}; syms.forEach((x) => { o[x] = { bars: [{ close: PRICES[x] }] }; }); return o; }; };
  }
  function withFakes(fn) { return isNode ? Promise.resolve().then(fn) : Promise.resolve(); }

  test('ensure: bản lưu khớp bộ file → dùng luôn, không tải file', function () {
    return withFakes(async function () {
      const stored = { v: 1, savedAt: 10, manifestAt: 5, items: { HPG: { kind: 'corp' } } };
      const env = fakeEnv(stored, { savedAt: 5, files: [{}] });
      env.store.load = async () => { throw new Error('không được tải file'); };
      const r = await SB.ensure({ store: env.store, source: env.source });
      eq(r, stored);
      eq(env.saved.length, 0);
    });
  });

  test('ensure: chưa có snowflake.json → tự đọc 3 file đã lưu, tính và lưu (có manifestAt), báo trạng thái', function () {
    return withFakes(async function () {
      const env = fakeEnv(null, { savedAt: 7, files: [{}, {}, {}] });
      const msgs = [];
      const p1 = SB.ensure({ store: env.store, source: env.source, onStatus: (t) => msgs.push(t) });
      const p2 = SB.ensure({ store: env.store, source: env.source }); // trang thứ hai trong khung: dùng chung một lượt
      const r = await p1;
      eq(await p2, r, 'cùng một lượt dựng');
      ok(r && r.items && r.items.TCB && r.items.HPG, 'có TCB và HPG');
      eq(r.manifestAt, 7);
      eq(env.saved.length, 1, 'lưu snowflake.json một lần');
      ok(msgs.some((t) => /Đang tính bông tuyết/.test(t)), 'có dòng trạng thái');
      eq(env.source.mem.get('fiin'), r, 'các trang khác dùng ngay bản mới');
    });
  });

  test('ensure: snowflake.json cũ hơn bộ file → dựng lại', function () {
    return withFakes(async function () {
      const env = fakeEnv({ v: 1, savedAt: 3, manifestAt: 3, items: {} }, { savedAt: 9, files: [{}] });
      const r = await SB.ensure({ store: env.store, source: env.source });
      eq(r.manifestAt, 9);
      eq(env.saved.length, 1);
    });
  });

  // ---------- Xuất kết quả ----------
  Promise.all(pending).then(function () {
    const failed = results.filter((r) => !r.ok);
    if (isNode) {
      results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
      console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
      if (failed.length) process.exitCode = 1;
    } else {
      const el = document.getElementById('results-snowflake-build');
      if (el) {
        el.innerHTML = results.map((r) => '<div class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') +
          r.name.replace(/</g, '&lt;') + (r.ok ? '' : ' — ' + r.err.replace(/</g, '&lt;')) + '</div>').join('') +
          '<p><b>' + (results.length - failed.length) + '/' + results.length + ' đạt</b></p>';
      }
    }
  });
})();
