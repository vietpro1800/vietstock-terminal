// Kiểm thử bộ nhớ nến ngày dùng chung (VST.DailyBarCache trong js/data.js) và quy tắc dừng trang chạy ngầm
// (VST.auth.pausable trong js/auth.js). Chạy: `node tests/daily-cache.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }
  const C = VST.DailyBarCache;
  // Giờ VN → Unix ms (UTC+7).
  const vn = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h - 7, mi || 0);

  await test('giờ có thể đổi giá: 8:30–15:30 thứ Hai–Sáu', function () {
    eq(C.live(vn(2026, 12, 17, 10, 0)), true, 'thứ Năm 10:00');
    eq(C.live(vn(2026, 12, 17, 8, 29)), false, '8:29');
    eq(C.live(vn(2026, 12, 17, 15, 30)), false, '15:30');
    eq(C.live(vn(2026, 12, 19, 10, 0)), false, 'thứ Bảy');
  });

  await test('trong phiên chỉ dùng lại 4 phút', function () {
    const at = vn(2026, 12, 17, 10, 0);
    eq(C.fresh(at, at + 3 * 60000), true);
    eq(C.fresh(at, at + 5 * 60000), false);
  });

  await test('tải sau 15:30 dùng tới 8:30 ngày làm việc kế tiếp', function () {
    const at = vn(2026, 12, 17, 16, 0); // thứ Năm
    eq(C.fresh(at, vn(2026, 12, 17, 22, 0)), true, 'tối cùng ngày');
    eq(C.fresh(at, vn(2026, 12, 18, 8, 0)), true, 'sáng thứ Sáu trước 8:30');
    eq(C.fresh(at, vn(2026, 12, 18, 8, 45)), false, 'thứ Sáu 8:45');
    const fri = vn(2026, 12, 18, 17, 0);
    eq(C.fresh(fri, vn(2026, 12, 20, 21, 0)), true, 'Chủ nhật');
    eq(C.fresh(fri, vn(2026, 12, 21, 7, 0)), true, 'sáng thứ Hai trước 8:30');
    eq(C.fresh(fri, vn(2026, 12, 21, 18, 0)), false, 'tối thứ Hai (đã qua phiên)');
  });

  await test('tải trong phiên thì ngoài giờ không dùng lại', function () {
    eq(C.fresh(vn(2026, 12, 17, 14, 0), vn(2026, 12, 17, 20, 0)), false);
  });

  await test('giờ tải ở tương lai hoặc thiếu → không dùng', function () {
    const now = vn(2026, 12, 17, 20, 0);
    eq(C.fresh(now + 3600000, now), false);
    eq(C.fresh(0, now), false);
  });

  await test('mã hóa / giải mã giữ đúng số và cắt từ ngày được hỏi', function () {
    const bars = [1, 2, 3].map((i) => ({ time: 1000 * i, open: 23.45 + i, high: 1234.56, low: 0.1 + 0.2, close: 12.3456, volume: 123456789 }));
    const r = C.encode({ at: 5, from: 1000, bars: bars });
    const all = C.decode(r, 1000);
    eq(JSON.stringify(all), JSON.stringify(bars));
    eq(C.decode(r, 1500).length, 2, 'cắt từ 1500');
    eq(C.decode(r, 500), null, 'bản lưu không phủ tới ngày cũ hơn');
    eq(C.decode(r, 5000), null, 'không còn nến');
  });

  await test('chỉ lô lớn nến ngày mới dùng bộ nhớ', function () {
    eq(C.usable({ resolution: 'D', days: 420 }, 1500), true);
    eq(C.usable({ resolution: 'D', days: 420 }, 20), false, 'lô nhỏ');
    eq(C.usable({ resolution: '5', days: 5 }, 1500), false, 'nến phút');
    eq(C.usable({ resolution: 'D', days: 420, aggregate: 'week' }, 1500), false, 'gộp tuần');
  });

  await test('lô lớn: lần thứ hai không gọi mạng, dữ liệu như lần đầu', async function () {
    let calls = 0;
    const t0 = Math.floor(Date.now() / 1000) - 10 * 86400;
    globalThis.fetch = async function (url) {
      calls++;
      const sym = /symbol=([A-Z0-9]+)/.exec(url)[1];
      const k = sym.charCodeAt(0);
      return { ok: true, status: 200, json: async () => ({ s: 'ok', t: [t0, t0 + 86400], o: [k, k + 1], h: [k + 2, k + 3], l: [k - 1, k], c: [k + 0.5, k + 1.5], v: [100, 200] }),
        text: async () => JSON.stringify({ s: 'ok', t: [t0, t0 + 86400], o: [k, k + 1], h: [k + 2, k + 3], l: [k - 1, k], c: [k + 0.5, k + 1.5], v: [100, 200] }) };
    };
    const syms = [];
    for (let i = 0; i < 120; i++) syms.push('A' + String.fromCharCode(65 + (i % 26)) + i);
    const src = new VST.VndirectSource({ batchSize: 10 });
    const tf = { label: 'Ngày', resolution: 'D', days: 30 };
    const a = await src.getHistoryBatch(syms, tf);
    const first = calls;
    ok(first >= syms.length, 'lần đầu gọi mạng mọi mã (' + first + ')');
    let progress = 0;
    const b = await new VST.VndirectSource({ batchSize: 10 }).getHistoryBatch(syms, tf, (d) => { progress = d; });
    eq(calls, first, 'lần hai không gọi mạng');
    eq(progress, syms.length, 'báo đã xong cả lô');
    eq(JSON.stringify(b[syms[5]]), JSON.stringify(a[syms[5]]));
    // Hỏi dài hơn bản đã lưu → tải lại.
    await src.getHistoryBatch(syms, { label: 'Ngày', resolution: 'D', days: 60 });
    ok(calls > first, 'hỏi 60 ngày phải tải lại');
  });

  // Máy chủ giả có cả hai nguồn: dchart từng mã, finfo theo lô. lastBulk = phiên cuối nguồn lô có.
  const fakeNow = vn(2026, 12, 22, 20, 0);
  const D1 = Date.UTC(2026, 11, 21) / 1000, D2 = Date.UTC(2026, 11, 22) / 1000;
  function serve(opt) {
    const n = { bulk: 0, single: 0 };
    globalThis.fetch = async function (url) {
      let body;
      if (/stock_prices/.test(url)) {
        n.bulk++;
        if (opt.fail) return { ok: false, status: 500 };
        const codes = /code:([A-Z0-9,]+)/.exec(url)[1].split(',').filter((c) => c !== opt.missing);
        const data = [];
        (opt.lag ? ['2026-12-21'] : ['2026-12-21', '2026-12-22']).forEach((d) => codes.forEach((c) =>
          data.push({ code: c, date: c === opt.dead ? d.replace('2026-12', '2026-11') : d, adOpen: 10, adHigh: 11, adLow: 9, adClose: 10.5, nmVolume: 500 })));
        body = { data: data };
      } else {
        if (!/VNINDEX/.test(url)) n.single++;
        body = { s: 'ok', t: [D1, D2], o: [10, 10], h: [11, 11], l: [9, 9], c: [10.5, 10.5], v: [500, 500] };
      }
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    };
    return n;
  }
  async function batchAt(prefix, opt) {
    const real = Date.now;
    Date.now = () => (opt.now || fakeNow);
    try {
      const n = serve(opt);
      const syms = [];
      for (let i = 0; i < 150; i++) syms.push(prefix + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
      if (opt.missing) syms[7] = opt.missing;
      if (opt.dead) syms[9] = opt.dead;
      const seen = [];
      const r = await new VST.VndirectSource({ batchSize: 10 }).getHistoryBatch(syms, { label: 'Ngày', resolution: 'D', days: 40 }, (d) => seen.push(d));
      return { n: n, r: r, syms: syms, seen: seen };
    } finally { Date.now = real; }
  }

  await test('ngoài giờ: tải theo lô nhiều mã, nến y như tải từng mã; mã thiếu tải riêng', async function () {
    const x = await batchAt('B', { missing: 'ZZZ', dead: 'YYY' });
    ok(x.n.bulk <= 3, 'vài lệnh theo lô, nhận ' + x.n.bulk);
    eq(x.n.single, 1, 'chỉ mã thiếu tải riêng');
    ok(x.syms.every((s) => s === 'YYY' || x.r[s].bars.length === 2), 'đủ mọi mã');
    ok(x.r.YYY.error && /hủy niêm yết/.test(x.r.YYY.error.message), 'mã đã hủy niêm yết báo ngay, không hỏi thêm');
    eq(JSON.stringify(x.r[x.syms[0]].bars), JSON.stringify(x.r.ZZZ.bars), 'hai nguồn cùng dạng nến');
    eq(x.seen[x.seen.length - 1], 150, 'tiến độ đến hết');
  });

  await test('nguồn theo lô chưa có phiên cuối / lỗi / đang giờ giao dịch → tải từng mã như cũ', async function () {
    let x = await batchAt('C', { lag: true });
    eq(x.n.single, 150, 'chậm phiên');
    eq(x.r[x.syms[0]].bars.length, 2);
    x = await batchAt('D', { fail: true });
    eq(x.n.single, 150, 'lỗi');
    x = await batchAt('E', { now: vn(2026, 12, 22, 10, 0) });
    eq(x.n.bulk, 0, 'trong phiên không dùng lô');
    eq(x.n.single, 150);
  });

  await test('Mỹ: nối giá mới vào nến đã chốt, lệch giá hoặc thiếu phiên thì tải lại', function () {
    const P = VST.UsSource.patchQuote;
    const T = (d) => Date.UTC(2026, 11, d) / 1000;
    const bars = [18, 21].map((d, i) => ({ time: T(d), open: 100, high: 101, low: 99, close: 100 + i, volume: 5 }));
    const at = T(22) + 18.5 * 3600;
    const r = P(bars, { price: 103, prev: 101, at: at });
    eq(r.length, 3); eq(r[2].time, T(22)); eq(r[2].close, 103); eq(r[2].est, true); eq(bars.length, 2, 'không sửa mảng gốc');
    eq(P(bars, { price: 51, prev: 50.5, at: at }), null, 'chia tách 2:1');
    eq(P(bars, { price: 103, prev: 101, at: T(24) + 66600 }), null, 'thiếu hai phiên');
    eq(P(bars, { price: 101, prev: 100, at: T(21) + 75600 }), bars, 'đã đủ phiên cuối');
    eq(P(bars, null), null);
  });

  await test('Mỹ: lần hai trong phiên chỉ gọi bảng giá, không tải lại từng mã', async function () {
    const realNow = Date.now;
    const syms = Array.from({ length: 60 }, (_, i) => 'Z' + i);
    let hist = 0, quotes = 0;
    const src = new VST.UsSource({ url: null });
    let days = [17, 18, 21];
    src.getHistory = async function () { hist++; return days.map((d) => ({ time: Date.UTC(2026, 11, d) / 1000, open: d, high: d, low: d, close: d, volume: 9 })); };
    src.quotes = async function (list) { quotes++; const o = {}; list.forEach((s) => { o[s] = { price: 22, prev: 21, at: Date.UTC(2026, 11, 22, 18) / 1000 }; }); return o; };
    const tf = { resolution: 'D', days: 30, quick: true };
    try {
      Date.now = () => Date.UTC(2026, 11, 21, 23, 0);
      await src.getHistoryBatch(syms, tf); eq(hist, 60, 'lần đầu');
      await src.getHistoryBatch(syms, tf); eq(hist, 60, 'ngoài giờ dùng lại');
      Date.now = () => Date.UTC(2026, 11, 22, 18, 0);
      const r = await src.getHistoryBatch(syms, tf);
      eq(hist, 60, 'trong phiên không tải lại'); eq(quotes, 1);
      eq(r.Z5.bars.length, 4); eq(r.Z5.bars[3].close, 22);
      await src.getHistoryBatch(syms, { resolution: 'D', days: 30 }); eq(hist, 120, 'trang cần khối lượng thì tải đủ');
      days = [17, 18, 21, 22];
    } finally { Date.now = realNow; }
  });

  await test('lô lớn: một lệnh treo thì hỏi lại, không bắt cả lô chờ', async function () {
    const src = new VST.VndirectSource({ batchSize: 10 });
    const bars = [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }];
    const realSet = globalThis.setTimeout;
    let again = 0;
    src.getHistory = () => new Promise(() => {}); // treo mãi
    src._fetchBars = async () => { again++; return bars; };
    globalThis.setTimeout = (fn, ms) => realSet(fn, Math.min(ms, 5));
    try {
      eq((await src._hedged('HPG', { days: 30 })).length, 1); eq(again, 1);
      src.getHistory = async () => { throw new Error('không có mã'); };
      let msg = '';
      await src._hedged('XXX', { days: 30 }).catch((e) => { msg = e.message; });
      eq(msg, 'không có mã', 'lỗi thật thì báo ngay'); eq(again, 1, 'không hỏi lại');
    } finally { globalThis.setTimeout = realSet; }
  });

  await test('Mỹ: bảng giá nhiều mã và bảng dự phòng khi Nasdaq lỗi chạy thật qua quotes()', async function () {
    ['us-universe', 'assets'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
    const src = new VST.UsSource({ url: 'https://x.test', kv: { get: async () => null, set: async () => {} } });
    src._edge = async function (qs) {
      if (/src=quotes/.test(qs)) return { rows: decodeURIComponent(qs.split('s=').pop()).split(',').map((y) => [y, 10, 9, 1]) };
      const e = new Error('http'); e.kind = 'http'; e.status = 502; throw e;
    };
    src._direct = async () => { throw new Error('không được gọi'); };
    const list = VST.usUniverse.stocks.slice(0, 100).map((r) => r[0]);
    const q = await src.quotes(list);
    eq(Object.keys(q).length, 100); eq(q[list[70]].price, 10); eq(q[list[70]].prev, 9);
    const r = await src.screener();
    eq(r.partial, true); ok(r.rows.length > 400, 'đủ mã: ' + r.rows.length);
  });

  await test('nối phiên hôm nay từ tin giá SSI: tham chiếu khớp mới nối', function () {
    const P = VST.VndirectSource.patchSsi, T = Date.UTC(2026, 11, 23) / 1000;
    const bars = [{ time: T - 86400, open: 26, high: 26.8, low: 25.9, close: 26.5, volume: 100 }];
    const q = (o) => Object.assign({ price: 27, change: 0.5, high: 27.1, low: 26.4, totalVol: 9000, floor: 'hose' }, o);
    const r = P(bars, q(), T);
    eq(r.length, 2); eq([r[1].time === T, r[1].close, r[1].high, r[1].low, r[1].volume, r[1].est].join(), 'true,27,27.1,26.4,9000,true');
    eq(P(bars, q({ change: 2 }), T), null, 'tham chiếu 25 khác đóng cửa 26,5 (chia cổ tức)');
    eq(P(bars, q({ change: 0.8, floor: 'upcom' }), T).length, 2, 'UPCoM: tham chiếu 26,2 là giá bình quân');
    eq(P(bars, q({ change: 3, floor: 'upcom' }), T), null, 'UPCoM lệch ngoài biên độ phiên trước');
    eq(P(bars, q({ totalVol: 0 }), T), bars, 'chưa khớp lệnh');
    eq(P(bars, null, T), null, 'không có tin'); eq(P(r, q(), T), null, 'đã có nến hôm nay');
  });

  await test('trong phiên, trang tf.quick: lô + tin SSI thay cho từng mã; mã lệch mới tải riêng; trang khác không bị lẫn', async function () {
    const realNow = Date.now, T = Date.UTC(2026, 11, 23) / 1000;
    const syms = Array.from({ length: 150 }, (_, i) => 'Q' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)));
    const day = (d) => Date.UTC(2026, 11, d);
    const src = new VST.VndirectSource({ batchSize: 10 });
    let bulk = 0, single = 0, snaps = 0;
    globalThis.fetch = async function (url) {
      let body;
      if (/stock_prices/.test(url)) {
        bulk++;
        const list = /code:([A-Z0-9,]+)/.exec(url)[1].split(',');
        body = { data: [].concat.apply([], ['2026-12-21', '2026-12-22', '2026-12-23'].map((d) => list.map((c) => ({ code: c, date: d, adOpen: 10, adHigh: 10.5, adLow: 9.5, adClose: 10, nmVolume: 5 })))) };
      } else {
        const ix = /symbol=VNINDEX/.test(url); if (!ix) single++;
        const t = [day(21) / 1000, day(22) / 1000, T];
        body = { s: 'ok', t: t, o: [10, 10, 10], h: [11, 11, 11], l: [9, 9, 9], c: [10, 10, 10.2], v: [5, 5, 7] };
      }
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    };
    src.snapshot = async function (list) {
      snaps++;
      const o = {};
      list.forEach((s, i) => { if (i !== 3) o[s] = { symbol: s, price: 10.4, change: i === 5 ? 1.4 : 0.4, high: 10.5, low: 10, totalVol: 70, floor: 'hose' }; });
      return o;
    };
    try {
      Date.now = () => vn(2026, 12, 23, 10, 30);
      const tf = { resolution: 'D', days: 30, quick: true };
      let r = await src.getHistoryBatch(syms, tf);
      ok(bulk > 0, 'tải theo lô'); eq(single, 2, 'chỉ mã thiếu tin và mã lệch tham chiếu tải riêng');
      eq(r[syms[0]].bars.length, 3); eq(r[syms[0]].bars[2].close, 10.4); eq(r[syms[5]].bars[2].close, 10.2);
      const b0 = bulk;
      r = await src.getHistoryBatch(syms, tf);
      eq(bulk, b0 , 'lần hai không tải lại phiên cũ'); eq(snaps, 2); eq(r[syms[0]].bars.length, 3);
      single = 0;
      r = await src.getHistoryBatch(syms, { resolution: 'D', days: 30 });
      eq(single, 146, 'trang cần giá mở cửa vẫn tải đủ từng mã (trừ 4 mã vừa tải riêng)'); ok(!r[syms[0]].bars[2].est, 'không lẫn nến ước tính');
    } finally { Date.now = realNow; }
  });

  await test('trang ngầm: chỉ dừng trang không cần chạy nền', function () {
    globalThis.top = globalThis;
    globalThis.location = { href: 'https://example.github.io/app/index.html' };
    globalThis.document = { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, addEventListener() {} };
    VST.config.supabase = VST.config.supabase || { url: '', publishableKey: '' };
    require(path.join(__dirname, '../js/auth.js'));
    const p = VST.auth.pausable;
    eq(p('paper'), true, 'Danh mục giả lập');
    eq(p('priceboard'), true, 'Bảng giá');
    eq(p('quant'), false, 'Quant (tab Cảnh báo) luôn chạy');
    ['us-quant', 'fx-quant', 'cr-quant'].forEach((id) => eq(p(id), false, id + ' (tab Cảnh báo) luôn chạy'));
    eq(p(''), false, 'khung');
    const store = { 'vst.crypto.alerts.v1': JSON.stringify([{ id: 1, firedAt: 5 }, { id: 2 }]), 'vst.forex.alerts.v1': JSON.stringify([{ id: 1, firedAt: 5 }]) };
    const get = (k) => store[k] || null;
    eq(p('crypto', get), false, 'Coin còn cảnh báo chờ');
    eq(p('forex', get), true, 'Forex: cảnh báo đã báo hết');
    eq(p('crypto', () => '{hỏng'), true, 'dữ liệu hỏng');
  });

  const bad = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : '\n    ' + r.err)));
  console.log(results.length - bad.length + '/' + results.length + ' đạt');
  if (bad.length) process.exit(1);
})();
