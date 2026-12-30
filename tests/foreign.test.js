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
    const fs = new VST.ForeignSource({ retryMs: 1 });
    const r = await fs.getHistory('vix', 10);
    eq(r.source, 'vnstock-js (GitHub)');
    eq(r.rows.length, 10);
    ok(r.rows[0].time < r.rows[9].time, 'tăng dần theo thời gian');
    eq(r.rows[9].buyVol, 6000);
    eq(r.rows[9].net, 13e3 * 1000 * 6 - 13e3 * 500);
    ok(!r.rows[0].unitUnknown, 'đơn vị đồng');
  });

  await test('VNDirect là nguồn chính: đúng ngày phiên, đơn vị đồng, bỏ dòng toàn 0 và phiên chưa đóng cửa', async function () {
    routes = {};
    routes[GH] = 500;
    routes[VND] = { data: [
      { code: 'VIX', tradingDate: '2026-11-06', buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, netVol: 0, netVal: 0 },
      { code: 'VIX', tradingDate: '2026-11-05', buyVol: 2000, sellVol: 1000, buyVal: 26e6, sellVal: 13e6, netVal: 13e6 },
      { code: 'VIX', tradingDate: '2026-11-04', buyVol: 100, sellVol: 0, buyVal: 1.3e6, sellVal: 0 },
    ] };
    // 06/11 14:00 giờ VN: phiên 06/11 chưa xong nhưng dòng đó toàn 0 → bỏ; còn 04/11, 05/11.
    const r = await new VST.ForeignSource({ retryMs: 1 }).getHistory('VIX', 10, Date.UTC(2026, 10, 6, 7, 0));
    eq(r.source, 'VNDirect');
    eq(r.rows.length, 2);
    ok(!r.rows[0].unitUnknown, 'đơn vị đã biết');
    eq(r.rows[1].net, 13e6); eq(r.rows[1].netVol, 1000);
  });

  await test('Cả hai nguồn lỗi → DataError (báo cáo sẽ ghi "chưa có dữ liệu")', async function () {
    routes = {};
    let err = null;
    try { await new VST.ForeignSource({ retryMs: 1 }).getHistory('VIX', 10); } catch (e) { err = e; }
    ok(err && err.name === 'DataError', err && err.name);
  });

  await test('Mã không có trong dữ liệu GitHub và VNDirect trống → DataError', async function () {
    routes = {};
    routes[GH + '/index.json'] = { months: ['2026-11'] };
    routes[GH + '/2026/11.json'] = month(2026, 11, 3);
    routes[VND] = { data: [] };
    let err = null;
    try { await new VST.ForeignSource({ retryMs: 1 }).getHistory('ABC', 10); } catch (e) { err = e; }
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
    const src = new VST.ForeignSource({ retryMs: 1 });
    const r = await src.getMarket(3);
    eq(r.rows.length, 3);
    eq(r.rows.map((x) => new Date((x.time + 7 * 3600) * 1000).toISOString().slice(0, 10)).join(), '2026-11-27,2026-11-30,2026-12-01', 'kho ghi lệch 1 phiên → dời về phiên trước');
    const last = r.rows[2];
    eq(last.buyVal, 1.5e9); eq(last.sellVal, 3e9); eq(last.net, -1.5e9); eq(last.netVol, -5); eq(last.symbols, 2);
    eq(VST.ForeignSource.sumDay({ date: '2026-11-27', rows: [] }), null, 'ngày rỗng');
    routes = {};
    let err = null;
    try { await new VST.ForeignSource({ retryMs: 1 }).getMarket(5); } catch (e) { err = e; }
    ok(err && /toàn thị trường/.test(err.message), 'không có dữ liệu → lỗi tiếng Việt');
  });

  await test('VNDirect từ chối lượt đầu → nghỉ rồi thử lại, không rơi ngay về kho', async function () {
    routes = {};
    let n = 0;
    const old = globalThis.fetch;
    globalThis.fetch = async function (url) {
      if (/vndirect/.test(url)) {
        n++;
        if (n <= 2) throw new TypeError('Failed to fetch'); // cả 2 tên miền lượt đầu
        return { ok: true, status: 200, json: async () => ({ data: [{ code: 'HPG', tradingDate: '2026-12-21', buyVol: 10, sellVol: 4, buyVal: 10e9, sellVal: 4e9 }] }) };
      }
      return { ok: false, status: 404 };
    };
    try {
      const r = await new VST.ForeignSource({ retryMs: 1 }).getHistory('HPG', 20, Date.UTC(2026, 11, 22, 12, 0));
      eq(r.source, 'VNDirect'); ok(!r.backup, 'không phải số dự phòng'); eq(r.rows[0].net, 6e9);
    } finally { globalThis.fetch = old; }
  });

  await test('dupDays: 2 ngày liền nhau giống hệt → bỏ cả hai', function () {
    const rows = [['HPG', 'HOSE', 1, 2, 3, 4]];
    const d = VST.ForeignSource.dupDays([{ date: '2026-11-20', rows: [['HPG', 'HOSE', 9, 9, 9, 9]] },
      { date: '2026-11-24', rows: rows }, { date: '2026-11-25', rows: JSON.parse(JSON.stringify(rows)) }, { date: '2026-11-26', rows: [] }]);
    eq(Object.keys(d).sort().join(), '2026-11-24,2026-11-25');
  });

  // Như dữ liệu thật 11/2026: kho ghi số một phiên dưới ngày phiên sau; 24/11 nghỉ lễ nhưng kho có "24/11" (= số 23/11)
  // và "25/11" chép trùng; VNDirect có 23/11 toàn 0.
  function storeNov() {
    const d23 = [['HPG', 'HOSE', 1064400, 2865639, 21655218000, 58301425455], ['SHS', 'HNX', 10, 0, 1e5, 0]];
    return {
      idx: { months: ['2026-11'] },
      nov: { days: [
        { date: '2026-11-23', rows: [['HPG', 'HOSE', 3143771, 2793113, 63975708400, 56776319400]] }, // = phiên 20/11
        { date: '2026-11-24', rows: d23 }, { date: '2026-11-25', rows: JSON.parse(JSON.stringify(d23)) },
        { date: '2026-11-26', rows: [['HPG', 'HOSE', 616641, 2241514, 12583580000, 45554840000]] }, // = phiên 25/11
      ] },
    };
  }
  function vndNov() {
    return { data: [
      { code: 'HPG', tradingDate: '2026-11-26', buyVol: 1299455, sellVol: 3560316, buyVal: 25817970000, sellVal: 70546300000 },
      { code: 'HPG', tradingDate: '2026-11-25', buyVol: 616641, sellVol: 2241514, buyVal: 12583580000, sellVal: 45554840000 },
      { code: 'HPG', tradingDate: '2026-11-23', buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, netVol: 0, netVal: 0 },
      { code: 'HPG', tradingDate: '2026-11-20', buyVol: 3143771, sellVol: 2793113, buyVal: 63975708400, sellVal: 56776319400 },
    ] };
  }
  const key = (r) => new Date((r.time + 7 * 3600) * 1000).toISOString().slice(0, 10);

  await test('getHistory: phiên VNDirect toàn 0 (23/11) lấy số kho đã dời đúng phiên', async function () {
    const st = storeNov();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov;
    routes[VND + '?q=code:HPG'] = vndNov();
    const r = await new VST.ForeignSource({ retryMs: 1 }).getHistory('HPG', 20, Date.UTC(2026, 11, 12, 3, 0));
    eq(r.source, 'VNDirect');
    eq(r.rows.map(key).join(), '2026-11-20,2026-11-23,2026-11-25,2026-11-26');
    eq(r.rows[1].src, 'store'); eq(r.rows[1].buyVol, 1064400); eq(r.rows[1].sellVal, 58301425455);
    ok(!r.rows[0].src && !r.rows[2].src, 'ngày VNDirect có thì giữ VNDirect');
  });

  await test('getHistory: VNDirect lỗi → dùng kho (bỏ cặp ngày trùng)', async function () {
    const st = storeNov();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov;
    routes[VND] = 500;
    const r = await new VST.ForeignSource({ retryMs: 1 }).getHistory('HPG', 20);
    eq(r.source, 'vnstock-js (GitHub)');
    eq(r.rows.map(key).join(), '2026-11-20,2026-11-25');
  });

  await test('getMarket: VNDirect theo ngày (nhiều trang), cộng mọi mã; 23/11 toàn 0 lấy kho; 24/11 nghỉ bỏ qua', async function () {
    const st = storeNov();
    routes = {};
    routes[GH + '/index.json'] = st.idx; routes[GH + '/2026/11.json'] = st.nov;
    routes[VND + '?q=code:HPG'] = vndNov();
    routes[VND + '?q=type:STOCK~tradingDate:2026-11-25&size=2000&page=1'] = { totalPages: 2, data: [
      { code: 'HPG', tradingDate: '2026-11-25', buyVol: 600, sellVol: 200, buyVal: 12e6, sellVal: 4e6 },
      { code: 'AAA', tradingDate: '2026-11-25', buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0 } ] };
    routes[VND + '?q=type:STOCK~tradingDate:2026-11-25&size=2000&page=2'] = { totalPages: 2, data: [
      { code: 'SHS', tradingDate: '2026-11-25', buyVol: 10, sellVol: 20, buyVal: 1e5, sellVal: 2e5 } ] };
    routes[VND + '?q=type:STOCK~tradingDate:2026-11-26'] = { totalPages: 1, data: [
      { code: 'HPG', tradingDate: '2026-11-26', buyVol: 1, sellVol: 2, buyVal: 3e6, sellVal: 1e6 } ] };
    routes[VND + '?q=type:STOCK~tradingDate:2026-11-23'] = { totalPages: 1, data: [
      { code: 'HPG', tradingDate: '2026-11-23', buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0 } ] };
    routes[VND + '?q=type:STOCK~tradingDate:'] = { data: [] };
    const days = ['2026-11-20', '2026-11-23', '2026-11-25', '2026-11-26'];
    const r = await new VST.ForeignSource({ storeKey: null, retryMs: 1 }).getMarket(20, days, Date.UTC(2026, 11, 12, 3, 0));
    eq(r.source, 'VNDirect');
    // 20/11 VNDirect theo ngày trả rỗng → cũng lấy kho (ngày kho "23/11" khớp KL HPG phiên 20/11).
    eq(r.rows.map(key).join(), '2026-11-20,2026-11-23,2026-11-25,2026-11-26');
    eq(r.rows[0].src, 'store'); eq(r.rows[0].buyVal, 63975708400);
    eq(r.rows[1].src, 'store'); eq(r.rows[1].buyVal, 21655218000 + 1e5);
    eq(r.rows[2].buyVal, 12e6 + 1e5); eq(r.rows[2].sellVal, 4e6 + 2e5); eq(r.rows[2].symbols, 2); ok(!r.rows[2].src);
  });

  await test('getMarket: tổng ngày đã xong lưu localStorage, lần sau không gọi lại', async function () {
    const mem = {};
    globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
    routes = {};
    routes[VND + '?q=type:STOCK~tradingDate:2026-11-25'] = { totalPages: 1, data: [{ code: 'HPG', tradingDate: '2026-11-25', buyVol: 1, sellVol: 0, buyVal: 5e6, sellVal: 0 }] };
    const now = Date.UTC(2026, 11, 12, 3, 0);
    await new VST.ForeignSource({ retryMs: 1 }).getMarket(20, ['2026-11-25'], now);
    ok(/2026-11-25/.test(mem['vst.foreign.market.v3'] || ''), 'đã lưu');
    routes = {};
    const r = await new VST.ForeignSource({ retryMs: 1 }).getMarket(20, ['2026-11-25'], now);
    eq(r.rows.length, 1); eq(r.rows[0].buyVal, 5e6);
    delete globalThis.localStorage;
  });

  await test('getMarket: dùng dòng tổng từng sàn (một lệnh), tách HOSE / HNX / UPCoM; phiên chưa có dòng tổng thì cộng cổ phiếu, không cộng chỉ số / phái sinh', async function () {
    routes = {};
    const row = (code, date, b, sl, type, floor) => ({ code: code, type: type || 'SECURITIES', floor: floor, tradingDate: date, buyVol: b, sellVol: sl, buyVal: b * 1e4, sellVal: sl * 1e4 });
    routes[VND + '?q=code:VNINDEX,HNX,UPCOM~tradingDate:gte:2026-12-21'] = { data: [
      row('VNINDEX', '2026-12-22', 100, 40), row('HNX', '2026-12-22', 5, 6), row('UPCOM', '2026-12-22', 1, 0),
      row('STOCK_HOSE', '2026-12-22', 999, 0), row('VN30', '2026-12-22', 999, 0, 'INDEX')] };
    routes[VND + '?q=type:STOCK~tradingDate:2026-12-21'] = { totalPages: 1, data: [
      row('HPG', '2026-12-21', 10, 30, 'STOCK', 'HOSE'), row('BSR', '2026-12-21', 2, 1, 'STOCK', 'UPCOM'), row('VN30', '2026-12-21', 500, 1, 'INDEX'), row('41I1H1000', '2026-12-21', 500, 1, 'FU')] };
    const r = await new VST.ForeignSource({ storeKey: null, retryMs: 1 }).getMarket(20, ['2026-12-21', '2026-12-22'], Date.UTC(2026, 11, 22, 17, 0));
    eq(r.rows.map(key).join(), '2026-12-21,2026-12-22');
    eq(r.rows[0].netVol, -19); eq(r.rows[1].buyVol, 106); eq(r.rows[1].net, 60 * 1e4);
    eq(JSON.stringify(r.rows[0].ex), JSON.stringify({ HOSE: [1e5, 3e5], UPCOM: [2e4, 1e4] })); eq(JSON.stringify(r.rows[1].ex), JSON.stringify({ HOSE: [1e6, 4e5], HNX: [5e4, 6e4], UPCOM: [1e4, 0] }));
    ok(VST.ForeignSource.isStock({ code: 'HPG' }) && !VST.ForeignSource.isStock({ code: 'STOCK_HOSE' }) && !VST.ForeignSource.isStock({ code: 'VN30F1M', type: 'FU' }), 'isStock');
  });

  await test('ForeignHistorySource: lần đầu lấy cả bảng, lần sau chỉ xin phần mới; máy chủ lỗi thì dùng bản cũ', async function () {
    const store = {}, kv = { get: async (k) => store[k], set: async (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); } }, asked = [];
    const old = globalThis.fetch; let reply = { at: '2026-12-29T09:05:00+00:00', rows: [['2026-12-28', 10, 5, null, null, 1, 2, 'f-f'], ['2026-12-29', 20, 5, null, null, 1, 2, 'v-v']] };
    globalThis.fetch = async function (u, o) { asked.push([u, o.headers]); if (!reply) throw new TypeError('mạng'); return { ok: true, status: 200, json: async () => reply }; };
    const mk = () => new VST.ForeignHistorySource({ url: 'https://sb/rest/v1/rpc/foreign_history', apikey: 'pk', token: async () => 'T', kv: kv }), T0 = Date.UTC(2026, 11, 29, 10);
    try {
      let r = await mk().load(T0); eq(r.rows.length, 2); eq(asked[0][0], 'https://sb/rest/v1/rpc/foreign_history'); eq(asked[0][1].Authorization, 'Bearer T');
      reply = { at: '2026-12-30T09:05:00+00:00', rows: [['2026-12-29', 21, 5, null, null, 1, 2, 'v-v'], ['2026-12-30', 7, 9, null, null, 1, 2, 'v-v']] };
      r = await mk().load(T0 + 86400000); eq(r.rows.map((x) => x[0] + ':' + x[1]).join(), '2026-12-28:10,2026-12-29:21,2026-12-30:7'); ok(asked[1][0].endsWith('?p_after=' + encodeURIComponent('2026-12-29T08:55:00.000Z')), asked[1][0]);
      reply = { at: null, rows: [] }; r = await mk().load(T0 + 86400000); eq(r.rows.length, 3); eq(store['foreign.hist.v1'].at, '2026-12-30T09:05:00+00:00');
      reply = null; r = await mk().load(T0 + 86400000); ok(r.stale && r.rows.length === 3, 'bản cũ');
      reply = { at: null, rows: [] }; delete store['foreign.hist.v1']; let e = null; try { await mk().load(T0); } catch (x) { e = x; } ok(e, 'bảng còn trống → báo lỗi để thẻ quay về 20 phiên');
      e = null; try { await new VST.ForeignHistorySource({ url: 'https://sb/x', token: async () => null, kv: kv }).load(T0); } catch (x) { e = x; } ok(e, 'chưa đăng nhập');
    } finally { globalThis.fetch = old; }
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
