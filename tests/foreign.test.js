// Kiểm thử lấy dữ liệu khối ngoại (VST.ForeignSource trong js/data.js, giả lập máy chủ) và quy đổi đơn vị
// (VST.techReport._.normalizeForeign). Chạy: `node tests/foreign.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data', 'indicators', 'priceboard', 'tech-report'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }

  // Máy chủ giả: routes[url] = dữ liệu JSON, hoặc số (mã HTTP lỗi).
  let routes = {};
  globalThis.fetch = async function (url) {
    const r = Object.keys(routes).find((k) => url.indexOf(k) === 0);
    if (!r) return { ok: false, status: 404 };
    const v = routes[r];
    if (typeof v === 'number') return { ok: false, status: v };
    return { ok: true, status: 200, json: async () => v };
  };
  const GH = 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign';
  const VND = 'https://api-finfo.vndirect.com.vn/v4/foreigns';
  function month(y, m, days) {
    const out = [];
    for (let d = 1; d <= days; d++) {
      out.push({ date: y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'),
        rows: [['VIX', 'HOSE', 1000 * d, 500, 13e3 * 1000 * d, 13e3 * 500], ['HPG', 'HOSE', 1, 1, 1, 1]] });
    }
    return { days: out };
  }

  await test('GitHub: lấy 10 phiên gần nhất của mã, ghép 2 tháng, cũ → mới, đơn vị đồng', async function () {
    routes = {};
    routes[GH + '/index.json'] = { months: ['2026-10', '2026-11'] };
    routes[GH + '/2026/11.json'] = month(2026, 11, 6);
    routes[GH + '/2026/10.json'] = month(2026, 10, 20);
    const fs = new VST.ForeignSource();
    const r = await fs.getHistory('vix', 10);
    eq(r.source, 'vnstock-js (GitHub)');
    eq(r.rows.length, 10);
    ok(r.rows[0].time < r.rows[9].time, 'tăng dần theo thời gian');
    eq(r.rows[9].buyVol, 6000);
    eq(r.rows[9].net, 13e3 * 1000 * 6 - 13e3 * 500);
    ok(!r.rows[0].unitUnknown, 'đơn vị đồng');
  });

  await test('GitHub lỗi → dùng VNDirect (đánh dấu chưa rõ đơn vị)', async function () {
    routes = {};
    routes[GH] = 500;
    routes[VND] = { data: [
      { code: 'VIX', tradingDate: '2026-11-05', buyVol: 2000, sellVol: 1000, buyVal: 26, sellVal: 13 },
      { code: 'VIX', tradingDate: '2026-11-06', netVol: -500, netVal: -6.5, buyVol: 100, buyVal: 1.3 },
    ] };
    const r = await new VST.ForeignSource().getHistory('VIX', 10);
    eq(r.source, 'VNDirect');
    eq(r.rows.length, 2);
    ok(r.rows[0].unitUnknown, 'cờ chưa rõ đơn vị');
    eq(r.rows[0].net, 13);
  });

  await test('Cả hai nguồn lỗi → DataError (báo cáo sẽ ghi "chưa có dữ liệu")', async function () {
    routes = {};
    let err = null;
    try { await new VST.ForeignSource().getHistory('VIX', 10); } catch (e) { err = e; }
    ok(err && err.name === 'DataError', err && err.name);
  });

  await test('Mã không có trong dữ liệu GitHub và VNDirect trống → DataError', async function () {
    routes = {};
    routes[GH + '/index.json'] = { months: ['2026-11'] };
    routes[GH + '/2026/11.json'] = month(2026, 11, 3);
    routes[VND] = { data: [] };
    let err = null;
    try { await new VST.ForeignSource().getHistory('ABC', 10); } catch (e) { err = e; }
    ok(err && err.name === 'DataError');
  });

  await test('Quy đổi đơn vị theo giá đóng cửa (VNDirect trả giá trị theo triệu đồng)', function () {
    const T = Date.UTC(2026, 10, 5) / 1000 - 7 * 3600;
    const bars = [{ time: T, close: 13 }];
    // Mua 2.000 cp × 13.000 đ = 26 triệu → buyVal 26 (triệu) → hệ số 1e6.
    const out = VST.techReport._.normalizeForeign([{ time: T, buyVol: 2000, buyVal: 26, net: 13, unitUnknown: true }], bars);
    eq(out.length, 1);
    eq(out[0].net, 13e6);
    // Chỉ có KL ròng → net = KL ròng × giá.
    const out2 = VST.techReport._.normalizeForeign([{ time: T, netVol: -500, unitUnknown: true }], bars);
    eq(out2[0].net, -500 * 13000);
  });

  await test('getMarket: cộng mọi mã từng ngày (3 sàn), đọc lùi sang tháng trước, cũ → mới', async function () {
    const B = 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign';
    routes = {};
    routes[B + '/index.json'] = { months: ['2026-11', '2026-12'] };
    routes[B + '/2026/12.json'] = { days: [
      { date: '2026-12-02', rows: [['HPG', 'HOSE', 10, 20, 1e9, 3e9], ['SHS', 'HNX', 5, 0, 5e8, 0]] },
      { date: '2026-12-01', rows: [['FPT', 'HOSE', 1, 1, 2e9, 1e9]] },
    ] };
    routes[B + '/2026/11.json'] = { days: [{ date: '2026-11-28', rows: [['VCB', 'HOSE', 3, 4, 4e9, 1e9]] }, { date: '2026-11-27', rows: [] }] };
    const src = new VST.ForeignSource();
    const r = await src.getMarket(3);
    eq(r.rows.length, 3);
    eq(r.rows.map((x) => new Date((x.time + 7 * 3600) * 1000).toISOString().slice(0, 10)).join(), '2026-11-28,2026-12-01,2026-12-02');
    const last = r.rows[2];
    eq(last.buyVal, 1.5e9); eq(last.sellVal, 3e9); eq(last.net, -1.5e9); eq(last.netVol, -5); eq(last.symbols, 2);
    eq(VST.ForeignSource.sumDay({ date: '2026-11-27', rows: [] }), null, 'ngày rỗng');
    routes = {};
    let err = null;
    try { await new VST.ForeignSource().getMarket(5); } catch (e) { err = e; }
    ok(err && /toàn thị trường/.test(err.message), 'không có dữ liệu → lỗi tiếng Việt');
  });

  await test('dupDays: 2 ngày liền nhau giống hệt → bỏ cả hai', function () {
    const rows = [['HPG', 'HOSE', 1, 2, 3, 4]];
    const d = VST.ForeignSource.dupDays([{ date: '2026-11-20', rows: [['HPG', 'HOSE', 9, 9, 9, 9]] },
      { date: '2026-11-24', rows: rows }, { date: '2026-11-25', rows: JSON.parse(JSON.stringify(rows)) }, { date: '2026-11-26', rows: [] }]);
    eq(Object.keys(d).sort().join(), '2026-11-24,2026-11-25');
  });

  await test('scale: VNDirect theo triệu đồng → hệ số 1e6; theo đồng → 1', function () {
    eq(VST.ForeignSource.scale([[26e6, 26], [13e6, 13.2]]), 1e6);
    eq(VST.ForeignSource.scale([[500, 500], [1000, 1000]]), 1);
    eq(VST.ForeignSource.scale([]), null);
  });

  // Kho thiếu 07/12 (thứ Hai), 24/11 = 25/11 (trùng); VNDirect có đủ, giá trị theo triệu đồng.
  function storeDec() {
    const dupRows = [['HPG', 'HOSE', 100, 50, 2e6, 1e6]];
    return {
      idx: { months: ['2026-11', '2026-12'] },
      nov: { days: [
        { date: '2026-11-24', rows: dupRows }, { date: '2026-11-25', rows: JSON.parse(JSON.stringify(dupRows)) },
        { date: '2026-11-26', rows: [['HPG', 'HOSE', 300, 100, 6e6, 2e6]] },
      ] },
      dec: { days: [
        { date: '2026-12-03', rows: [['HPG', 'HOSE', 400, 200, 8e6, 4e6], ['SHS', 'HNX', 10, 0, 1e5, 0]] },
        { date: '2026-12-04', rows: [['HPG', 'HOSE', 500, 100, 10e6, 2e6]] },
        { date: '2026-12-08', rows: [['HPG', 'HOSE', 600, 300, 12e6, 6e6]] },
      ] },
    };
  }
  function vndHpg() {
    return { data: [
      { code: 'HPG', tradingDate: '2026-12-08', buyVol: 600, sellVol: 300, buyVal: 12, sellVal: 6 },
      { code: 'HPG', tradingDate: '2026-12-07', buyVol: 700, sellVol: 100, buyVal: 14, sellVal: 2 },
      { code: 'HPG', tradingDate: '2026-12-04', buyVol: 500, sellVol: 100, buyVal: 10, sellVal: 2 },
      { code: 'HPG', tradingDate: '2026-12-03', buyVol: 400, sellVol: 200, buyVal: 8, sellVal: 4 },
      { code: 'HPG', tradingDate: '2026-11-26', buyVol: 300, sellVol: 100, buyVal: 6, sellVal: 2 },
      { code: 'HPG', tradingDate: '2026-11-25', buyVol: 250, sellVol: 50, buyVal: 5, sellVal: 1 },
      { code: 'HPG', tradingDate: '2026-11-24', buyVol: 100, sellVol: 50, buyVal: 2, sellVal: 1 },
    ] };
  }
  const key = (r) => new Date((r.time + 7 * 3600) * 1000).toISOString().slice(0, 10);

  await test('getHistory: bù ngày kho thiếu + ngày trùng từ VNDirect, quy đổi triệu đồng → đồng', async function () {
    const st = storeDec();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov; routes[GH + '/2026/12.json'] = st.dec;
    routes[VND + '?q=code:HPG'] = vndHpg();
    const r = await new VST.ForeignSource().getHistory('HPG', 20);
    eq(r.source, 'vnstock-js (GitHub) + VNDirect');
    eq(r.rows.map(key).join(), '2026-11-24,2026-11-25,2026-11-26,2026-12-03,2026-12-04,2026-12-07,2026-12-08');
    const d7 = r.rows[5];
    eq(d7.src, 'vnd'); eq(d7.buyVal, 14e6); eq(d7.net, 12e6); eq(d7.netVol, 600);
    eq(r.rows[1].buyVal, 5e6, '25/11 lấy theo VNDirect');
    ok(!r.rows[2].src, 'ngày kho có thì giữ số kho');
    ok(r.rows.every((x) => x.date === undefined), 'không lộ trường nội bộ');
  });

  await test('getHistory: VNDirect lỗi → giữ số kho (ngày trùng bỏ, để trang báo thiếu)', async function () {
    const st = storeDec();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov; routes[GH + '/2026/12.json'] = st.dec;
    routes[VND] = 500;
    const r = await new VST.ForeignSource().getHistory('HPG', 20);
    eq(r.source, 'vnstock-js (GitHub)');
    eq(r.rows.map(key).join(), '2026-11-26,2026-12-03,2026-12-04,2026-12-08');
  });

  await test('getMarket: bù ngày theo danh sách phiên, cộng cả thị trường, dò đơn vị qua mã HPG', async function () {
    const st = storeDec();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov; routes[GH + '/2026/12.json'] = st.dec;
    routes[VND + '?q=code:HPG'] = vndHpg();
    routes[VND + '?q=tradingDate:2026-12-07'] = { data: [
      { code: 'HPG', tradingDate: '2026-12-07', buyVol: 700, sellVol: 100, buyVal: 14, sellVal: 2 },
      { code: 'SHS', tradingDate: '2026-12-07', buyVol: 10, sellVol: 20, buyVal: 0.1, sellVal: 0.2 },
    ] };
    routes[VND + '?q=tradingDate:2026-11-25'] = { data: [{ code: 'HPG', tradingDate: '2026-11-25', buyVol: 250, sellVol: 50, buyVal: 5, sellVal: 1 }] };
    routes[VND + '?q=tradingDate:'] = { data: [] };
    const days = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'];
    const r = await new VST.ForeignSource().getMarket(20, days);
    eq(r.source, 'vnstock-js (GitHub) + VNDirect');
    // 24/11 VNDirect trả rỗng → bỏ; 25/11 (ngày trùng) và 07/12 (kho thiếu) bù từ VNDirect.
    eq(r.rows.map(key).join(), '2026-11-25,2026-11-26,2026-12-03,2026-12-04,2026-12-07,2026-12-08');
    eq(r.rows[0].buyVal, 5e6);
    const d7 = r.rows[4];
    eq(d7.src, 'vnd'); eq(d7.buyVal, 14e6 + 1e5); eq(d7.sellVal, 2e6 + 2e5); eq(d7.symbols, 2);
  });

  await test('vnToday: trước 15:30 giờ VN chưa hết phiên', function () {
    eq(VST.ForeignSource.vnToday(Date.UTC(2026, 11, 11, 7, 0)).closed, false);  // 14:00 VN
    eq(VST.ForeignSource.vnToday(Date.UTC(2026, 11, 11, 9, 0)).closed, true);   // 16:00 VN
    eq(VST.ForeignSource.vnToday(Date.UTC(2026, 11, 11, 18, 0)).date, '2026-12-12'); // 01:00 VN hôm sau
  });

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
  if (failed.length) process.exitCode = 1;
})();
