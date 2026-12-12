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

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
  if (failed.length) process.exitCode = 1;
})();
