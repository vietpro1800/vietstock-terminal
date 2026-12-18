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
