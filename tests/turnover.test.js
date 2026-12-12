// Kiểm thử vòng quay vốn hóa: hàm thuần VST.turnover (js/turnover.js) và VST.TurnoverSource (js/data.js, máy chủ giả).
// Chạy: `node tests/turnover.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data', 'universe', 'turnover'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const T = VST.turnover;
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function near(a, b, eps, msg) { if (!(Math.abs(a - b) <= (eps || 1e-9) * Math.max(1, Math.abs(b)))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }

  // Các ngày thứ Hai–thứ Sáu từ from, n ngày.
  function tradingDays(from, n) {
    const out = [];
    for (let d = from; out.length < n; d = T.addDays(d, 1)) {
      const w = new Date(d + 'T00:00:00Z').getUTCDay();
      if (w !== 0 && w !== 6) out.push(d);
    }
    return out;
  }

  await test('unitFactor: đổi đúng bậc nghìn dù lệch vài chục %', function () {
    eq(T.unitFactor(20000, 2.2e13), 1e9);   // tỷ đồng → đồng
    eq(T.unitFactor(2.0e7, 2.6e13), 1e6);   // triệu đồng → đồng
    eq(T.unitFactor(2.0e13, 1.7e13), 1);    // đã là đồng
    eq(T.unitFactor(0, 5), null);
    eq(T.guessFactor([15000, 20000, 25000]), 1e6); // 20 nghìn × 1e6 = 2e10 ≥ 1 tỷ
    eq(T.guessFactor([2e13]), 1);
  });

  await test('snapshotTotals: cộng GTGD mọi mã, vốn hóa chỉ mã có số cổ phiếu, giá điều chỉnh khi adjusted', function () {
    const rows = {
      HPG: { exchange: 'hose', close: 25, adClose: 20, value: 1e12 },
      VCB: { exchange: 'hose', close: 60, value: 5e11 },
      SHS: { exchange: 'hnx', close: 15, value: 3e11 },
      XYZ: { exchange: 'upcom', close: 10, value: 1e9 },
    };
    const sh = { HPG: 1e9, VCB: 2e9, SHS: 1e8 };
    const t = T.snapshotTotals(rows, sh, false);
    eq(t.hose.value, 1.5e12); eq(t.hose.cap, 25e3 * 1e9 + 60e3 * 2e9); eq(t.hose.n, 2);
    eq(t.upcom.value, 1e9); eq(t.upcom.cap, 0);
    eq(t.all.value, 1.5e12 + 3e11 + 1e9);
    const a = T.snapshotTotals(rows, sh, true);
    eq(a.hose.cap, 20e3 * 1e9 + 60e3 * 2e9, 'HPG theo giá điều chỉnh, VCB không có thì giá đóng cửa');
  });

  await test('sectorRatios: gộp theo ngành ICB cấp 2, cao → thấp, bỏ ngành nhỏ', function () {
    const rows = {
      HPG: { exchange: 'hose', close: 25, value: 5e11 },   // Tài nguyên Cơ bản? (theo universe)
      VCB: { exchange: 'hose', close: 60, value: 1e11 },
      CTG: { exchange: 'hose', close: 30, value: 3e11 },
    };
    const sh = { HPG: 6e9, VCB: 8e9, CTG: 5e9 };
    const list = T.sectorRatios(rows, sh, VST.universe, 0);
    ok(list.length >= 2, 'có ít nhất 2 ngành');
    for (let i = 1; i < list.length; i++) ok(list[i - 1].ratio >= list[i].ratio, 'giảm dần');
    const bank = list.find((x) => x.name === T.sectorOf('VCB', VST.universe));
    eq(bank.n, 2);
    near(bank.ratio, (1e11 + 3e11) / (60e3 * 8e9 + 30e3 * 5e9));
    eq(T.sectorRatios(rows, sh, VST.universe).length, list.filter((x) => x.cap >= 1e12).length);
  });

  await test('interp: nội suy tuyến tính giữa mốc, ngoài khoảng lấy mốc gần nhất', function () {
    const p = [{ date: '2025-01-01', r: 10 }, { date: '2025-01-11', r: 20 }];
    eq(T.interp(p, '2024-12-01'), 10);
    eq(T.interp(p, '2025-01-06'), 15);
    eq(T.interp(p, '2025-02-01'), 20);
    eq(T.interp([], '2025-01-01'), null);
  });

  await test('marketDaily: vốn hóa theo điểm chỉ số và mốc, chỉ ngày đủ mọi sàn', function () {
    const series = {
      hose: [{ date: '2026-12-09', close: 1000, value: 2e13 }, { date: '2026-12-10', close: 1100, value: 3e13 }, { date: '2026-12-11', close: 1200, value: 2.4e13 }],
      hnx: [{ date: '2026-12-10', close: 200, value: 1e12 }, { date: '2026-12-11', close: 250, value: 2e12 }],
    };
    const anchors = [{ date: '2026-12-11', caps: { hose: 6e15, hnx: 2.5e14, upcom: 1e15 } }];
    const d = T.marketDaily(series, anchors);
    eq(d.length, 2, 'bỏ 09/12 vì HNX không có');
    eq(d[0].date, '2026-12-10');
    near(d[0].ex.hose.cap, 6e15 / 1200 * 1100);
    near(d[0].ex.hnx.cap, 2.5e14 / 250 * 200);
    near(d[1].ratio, (2.4e13 + 2e12) / (6e15 + 2.5e14));
    ok(!d[0].ex.upcom, 'sàn không có chuỗi thì bỏ');
  });

  await test('symbolDaily: giá điều chỉnh × số cổ phiếu, bỏ phiên không giao dịch, sắp tăng dần', function () {
    const d = T.symbolDaily([
      { date: '2026-12-11', close: 26, adClose: 26, value: 1.3e12 },
      { date: '2026-12-10', close: 25, adClose: 24, value: 6e11 },
      { date: '2026-12-09', close: 25, value: 0 },
    ], 1e9);
    eq(d.length, 2);
    eq(d[0].date, '2026-12-10');
    eq(d[0].cap, 24e12);
    near(d[1].ratio, 1.3e12 / 26e12);
    eq(T.symbolDaily([{ date: '2026-12-11', close: 1, value: 1 }], 0).length, 0, 'không có số cổ phiếu');
  });

  // 5 năm phiên giả lập: tỷ lệ 0,5%, riêng tháng 06/2025 tỷ lệ 1,5% (đột biến).
  const days = tradingDays('2021-11-01', 1400).filter((d) => d <= '2026-12-11');
  const daily = days.map((d) => ({ date: d, value: d.slice(0, 7) === '2025-06' ? 1.5e10 : 5e9, cap: 1e12, ratio: d.slice(0, 7) === '2025-06' ? 0.015 : 0.005 }));

  await test('buckets: 20 phiên / tuần / tháng, TB các phiên trong cột', function () {
    const b20 = T.buckets(daily, '20d');
    eq(b20.length, 20); eq(b20[19].key, daily[daily.length - 1].date);
    const w = T.buckets(daily, '1y');
    ok(w.length >= 51 && w.length <= 54, '≈ 52 tuần, nhận ' + w.length);
    ok(w.every((b) => new Date(b.key + 'T00:00:00Z').getUTCDay() === 1), 'khóa tuần là thứ Hai');
    ok(w.every((b) => b.n >= 1 && b.n <= 5), 'mỗi tuần 1–5 phiên');
    const m3 = T.buckets(daily, '3y'), m5 = T.buckets(daily, '5y');
    ok(m3.length >= 36 && m3.length <= 37, '3 năm ≈ 36 tháng, nhận ' + m3.length);
    ok(m5.length >= 60 && m5.length <= 61, '5 năm ≈ 60 tháng, nhận ' + m5.length);
    const jun = m5.find((b) => b.key === '2025-06');
    near(jun.ratio, 0.015); near(jun.value, 1.5e10);
    eq(m5[m5.length - 1].key, '2026-12');
  });

  await test('summary: TB 20 phiên trước phiên cuối, gấp bao nhiêu lần, cột đột biến ≥ 1,5 lần TB khung', function () {
    const m5 = T.buckets(daily, '5y');
    const s = T.summary(daily, m5);
    near(s.avg20, 0.005); near(s.mult, 1);
    eq(s.hot.length, 1); eq(m5[s.hot[0]].key, '2025-06');
    const d2 = daily.slice(-21).map((x) => Object.assign({}, x));
    d2[20].ratio = 0.01;
    near(T.summary(d2, T.buckets(d2, '20d')).mult, 2);
    eq(T.summary([], []), null);
  });

  // ---------- TurnoverSource (máy chủ giả) ----------
  let routes = [], calls = [];
  globalThis.fetch = async function (url) {
    calls.push(url);
    const r = routes.find((x) => url.indexOf(x[0]) === 0 && (!x[2] || x[2](url)));
    if (!r) return { ok: false, status: 404 };
    const v = typeof r[1] === 'function' ? r[1](url) : r[1];
    if (typeof v === 'number') return { ok: false, status: v };
    return { ok: true, status: 200, json: async () => v };
  };
  const PR = 'https://api-finfo.vndirect.com.vn/v4/stock_prices';
  const IX = 'https://api-finfo.vndirect.com.vn/v4/vnmarket_prices';
  const NOW = Date.UTC(2026, 11, 12, 3, 0); // 10:00 thứ Bảy 12/12/2026 giờ VN

  await test('getSymbol: đọc stock_prices, tự đổi giá đồng → nghìn đồng, GTGD theo đồng, cũ → mới', async function () {
    routes = [[PR, { totalPages: 1, data: [
      { code: 'HPG', date: '2026-12-11', close: 26000, adClose: 26000, nmVolume: 5e7, nmValue: 1.3e12 },
      { code: 'HPG', date: '2026-12-10', close: 25000, adClose: 24000, nmVolume: 2.4e7, nmValue: 6e8 }, // nghìn đồng → ×1.000
    ] }]];
    const src = new VST.TurnoverSource({ storeKey: null });
    const rows = await src.getSymbol('hpg', '2021-11-01');
    eq(rows.length, 2); eq(rows[0].date, '2026-12-10'); eq(rows[0].close, 25); eq(rows[0].adClose, 24);
    eq(rows[0].value, 6e11); eq(rows[1].value, 1.3e12);
    ok(/q=code:HPG~date:gte:2021-11-01/.test(calls[calls.length - 1]), 'truy vấn theo mã và ngày');
  });

  await test('getMarket: đổi đơn vị GTGD chỉ số theo phiên mốc, thử tên chỉ số khác, mốc mỗi năm theo giá điều chỉnh', async function () {
    calls = [];
    const ixDays = tradingDays('2025-10-01', 400).filter((d) => d <= '2026-12-11');
    const ixRows = (scale, val) => ({ totalPages: 1, data: ixDays.map((d) => ({ date: d, close: scale, nmValue: val })).reverse() });
    const snapshot = (date) => ({ data: date === '2026-12-11' || date === ixDays.find((x) => x >= '2025-12-11') ? [
      { code: 'HPG', floor: 'HOSE', type: 'STOCK', date: date, close: 26, adClose: 13, nmVolume: 1e9, nmValue: 2e13 }, // ≈ 20 nghìn tỷ
      { code: 'SHS', floor: 'HNX', type: 'STOCK', date: date, close: 20, adClose: 20, nmVolume: 5e7, nmValue: 1e12 },
      { code: 'ACV', floor: 'UPCOM', type: 'STOCK', date: date, close: 100, adClose: 100, nmVolume: 1e7, nmValue: 1e12 },
    ] : [] });
    routes = [
      [IX, ixRows(1200, 20000), (u) => /code:VNINDEX/.test(u)],      // tỷ đồng
      [IX, { data: [] }, (u) => /code:HNX~/.test(u)],                  // tên HNX rỗng → thử HNXINDEX
      [IX, ixRows(250, 1e6), (u) => /code:HNXINDEX/.test(u)],          // triệu đồng
      [IX, 500, (u) => /UPCOM/.test(u)],                               // UPCoM lỗi
      [PR, (u) => snapshot((u.match(/date:(\d{4}-\d{2}-\d{2})/) || [])[1])],
    ];
    const src = new VST.TurnoverSource({ storeKey: null });
    const shares = { HPG: 6e9, SHS: 1e9, ACV: 2e9 };
    const r = await src.getMarket('1y', shares, NOW);
    eq(r.latest.date, '2026-12-11');
    eq(r.missing.join(','), 'upcom');
    eq(r.anchors.length, 2, 'phiên mốc gần nhất + 1 năm trước');
    const last = r.daily[r.daily.length - 1];
    near(last.ex.hose.value, 2e13); near(last.ex.hnx.value, 1e12);
    near(last.ex.hose.cap, 26e3 * 6e9);
    // Mốc 1 năm trước dùng giá điều chỉnh 13 → vốn hóa / điểm chỉ số chỉ bằng nửa → vốn hóa ngày đó = 13 × 6e9 × 1000.
    const a1 = r.anchors[1].date;
    near(r.daily.find((d) => d.date === a1).ex.hose.cap, 13e3 * 6e9);
    near(last.ratio, (2e13 + 1e12) / (26e3 * 6e9 + 20e3 * 1e9));
    ok(r.latest.rows && r.latest.rows.HPG, 'trả danh sách mã phiên mốc để tính ngành');
    eq(r.daily.filter((d) => d.date > '2026-12-11').length, 0);
  });

  await test('getMarket: phiên hôm nay chưa 15:30 thì bỏ, sau 15:30 thì tính', async function () {
    const mk = (d) => ({ data: [{ date: d, close: 1000, nmValue: 2e13 }, { date: '2026-12-10', close: 1000, nmValue: 2e13 }] });
    const snap = { data: [{ code: 'HPG', floor: 'HOSE', type: 'STOCK', close: 26, nmVolume: 1e9, nmValue: 2e13 }] };
    routes = [[IX, mk('2026-12-11'), (u) => /VNINDEX/.test(u)], [IX, 404], [PR, snap]];
    const src = new VST.TurnoverSource({ storeKey: null });
    const before = await src.getMarket('20d', { HPG: 6e9 }, Date.UTC(2026, 11, 11, 7, 0)); // 14:00 VN 11/12
    eq(before.latest.date, '2026-12-10');
    const src2 = new VST.TurnoverSource({ storeKey: null });
    const after = await src2.getMarket('20d', { HPG: 6e9 }, Date.UTC(2026, 11, 11, 9, 0));  // 16:00 VN
    eq(after.latest.date, '2026-12-11');
  });

  await test('getMarket: không lấy được chỉ số HOSE → lỗi tiếng Việt', async function () {
    routes = [[IX, 500]];
    let msg = '';
    try { await new VST.TurnoverSource({ storeKey: null }).getMarket('20d', {}, NOW); } catch (e) { msg = e.message; }
    ok(/giá trị giao dịch/.test(msg), msg);
  });

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
  if (failed.length) process.exitCode = 1;
})();
