// Kiểm thử thẻ "% mã trên đường MA": hàm thuần VST.maBreadth (js/ma-breadth.js) và VST.MaBreadthSource (js/data.js, máy chủ giả).
// Chạy: `node tests/ma-breadth.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data', 'ma-breadth'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const B = VST.maBreadth;
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }

  // Ngày thứ Hai–thứ Sáu từ from.
  function sessions(from, n) {
    const out = [];
    for (let t = Date.parse(from + 'T00:00:00Z'); out.length < n; t += 86400000) {
      const w = new Date(t).getUTCDay();
      if (w !== 0 && w !== 6) out.push(new Date(t).toISOString().slice(0, 10));
    }
    return out;
  }
  const unix = (d) => Date.parse(d + 'T00:00:00Z') / 1000;
  // Giá giả lập lặp lại được.
  function rng(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
  function walk(n, seed, start) {
    const r = rng(seed), out = [];
    let p = start || 20;
    for (let i = 0; i < n; i++) { p = Math.max(1, Math.round(p * (1 + (r() - 0.5) * 0.06) * 100) / 100); out.push(p); }
    return out;
  }
  // Tính thẳng: giá (đã giữ giá phiên không khớp) > SMA k phiên.
  function brute(c, i, k) {
    let start = c.findIndex((v) => v > 0);
    if (start < 0 || i - start + 1 < k) return null;
    const cc = [];
    let last = 0;
    for (let j = start; j <= i; j++) { if (c[j] > 0) last = c[j]; cc.push(last); }
    const w = cc.slice(-k);
    return cc[cc.length - 1] > w.reduce((a, b) => a + b, 0) / k * (1 + 1e-9);
  }

  await test('levelOf, cleanSel, describe, needLevel', function () {
    eq(B.levelOf(9), 0); eq(B.levelOf(10), 1); eq(B.levelOf(99), 3); eq(B.levelOf(200), 5); eq(B.levelOf(500), 5);
    eq(B.cleanSel(0), 4); eq(B.cleanSel(99), 4); eq(B.cleanSel('6'), 6);
    eq(B.describe(4), 'MA50'); eq(B.describe(3), 'MA10 và MA20'); eq(B.describe(31), 'MA10, MA20, MA50, MA100 và MA200');
    eq(B.needLevel(1), 1); eq(B.needLevel(17), 5);
  });

  await test('align: theo lịch phiên, phiên không khớp / KL 0 = null', function () {
    const d = sessions('2026-01-05', 4);
    const c = B.align(d, [{ time: unix(d[0]), close: 10, volume: 100 }, { time: unix(d[1]), close: 11, volume: 0 }, { time: unix(d[3]), close: 12, volume: 5 }]);
    eq(JSON.stringify(c), JSON.stringify([10, null, null, 12]));
  });

  await test('compute khớp tính thẳng cho mọi phiên, mọi tổ hợp đường', function () {
    const dates = sessions('2025-01-01', 260);
    const syms = {};
    for (let s = 0; s < 12; s++) {
      const c = walk(260, s + 1);
      // Mã mới niêm yết (chưa đủ phiên) và mã có phiên không khớp.
      if (s === 3) for (let i = 0; i < 150; i++) c[i] = null;
      if (s === 5) for (let i = 0; i < 260; i += 3) c[i] = null;
      syms['M' + s] = { ex: ['hose', 'hnx', 'upcom'][s % 3], c: c };
    }
    const r = B.compute({ dates: dates, syms: syms }, { days: 60 });
    eq(r.dates.length, 60);
    eq(r.listed.all, 12);
    [1, 4, 6, 16, 31, 21].forEach(function (sel) {
      const need = B.selList(sel);
      for (let j = 0; j < 60; j += 7) {
        const i = 200 + j;
        ['hose', 'hnx', 'upcom', 'all'].forEach(function (g) {
          let up = 0, tot = 0;
          Object.keys(syms).forEach(function (s) {
            if (g !== 'all' && syms[s].ex !== g) return;
            const res = need.map((k) => brute(syms[s].c, i, k));
            if (res.some((v) => v == null)) return;
            tot++;
            if (res.every(Boolean)) up++;
          });
          const sh = B.share(r.hist[g][j], sel);
          eq(sh.total, tot, g + ' sel ' + sel + ' phiên ' + j + ' mẫu');
          eq(sh.above, up, g + ' sel ' + sel + ' phiên ' + j + ' trên');
        });
      }
    });
    // M3 có 110 phiên ở phiên cuối: đủ MA100, chưa đủ MA200.
    const last = r.hist.hose[59];
    eq(B.share(last, 1 << 4).short, 1);
  });

  await test('share: chọn nhiều đường = nằm trên tất cả; pct null khi không có mẫu', function () {
    const h = new Array(256).fill(0);
    h[(5 << 5) | 31] = 3;  // trên cả 5
    h[(5 << 5) | 3] = 2;   // trên MA10, MA20
    h[(2 << 5) | 3] = 4;   // mới niêm yết: chỉ tính được MA10, MA20, đang trên cả hai
    h[(5 << 5) | 0] = 1;
    const a = B.share(h, 3);
    eq(a.total, 10); eq(a.above, 9);
    const b = B.share(h, 1 | 16);
    eq(b.total, 6); eq(b.above, 3); eq(b.short, 4); eq(b.pct, 50);
    eq(B.share(new Array(256).fill(0), 1).pct, null);
  });

  await test('mã không khớp 20 phiên liền bị bỏ, đếm riêng', function () {
    const dates = sessions('2025-06-02', 80);
    const c = walk(80, 9);
    for (let i = 50; i < 80; i++) c[i] = null;
    const r = B.compute({ dates: dates, syms: { X: { ex: 'hnx', c: c } } }, { days: 30 });
    // Phiên cuối: 30 phiên không khớp ≥ 20 → bỏ.
    eq(r.stale.hnx[29], 1);
    eq(B.share(r.hist.hnx[29], 1).total, 0);
    // Phiên thứ 19 không khớp (j = 18) vẫn tính.
    eq(B.share(r.hist.hnx[18], 1).total, 1);
  });

  await test('live (tính tạm) khớp compute khi thêm phiên với cùng giá', function () {
    const dates = sessions('2025-01-01', 231);
    const syms = {}, today = {};
    for (let s = 0; s < 15; s++) {
      const c = walk(231, s + 40);
      if (s === 2) for (let i = 0; i < 180; i++) c[i] = null;
      if (s === 7) c[230] = null;  // hôm nay chưa khớp
      syms['S' + s] = { ex: ['hose', 'hnx', 'upcom'][s % 3], c: c };
      today['S' + s] = c[230];
    }
    const base = { dates: dates.slice(0, 230), syms: {} };
    Object.keys(syms).forEach((s) => { base.syms[s] = { ex: syms[s].ex, c: syms[s].c.slice(0, 230) }; });
    const full = B.compute({ dates: dates, syms: syms }, { days: 1 });
    const lv = B.live(B.compute(base, { days: 1 }).thr, (s) => today[s]);
    ['hose', 'hnx', 'upcom', 'all'].forEach(function (g) {
      for (let v = 0; v < 256; v++) eq(lv.hist[g][v], full.hist[g][0][v], g + ' ô ' + v);
    });
  });

  await test('series: chuỗi % theo phiên', function () {
    const h1 = new Array(256).fill(0), h2 = new Array(256).fill(0);
    h1[(1 << 5) | 1] = 1; h1[(1 << 5)] = 1;
    h2[(1 << 5) | 1] = 2;
    eq(JSON.stringify(B.series([h1, h2], 1)), JSON.stringify([50, 100]));
  });

  // ---------- MaBreadthSource với máy chủ giả ----------
  function memKv() { const m = {}; return { m: m, get: async (k) => m[k], set: async (k, v) => { m[k] = JSON.parse(JSON.stringify(v)); } }; }
  function fakeWorld(dates) {
    const prices = { AAA: walk(dates.length, 3), BBB: walk(dates.length, 4), CCC: walk(dates.length, 5) };
    const ex = { AAA: 'hose', BBB: 'hnx', CCC: 'upcom' };
    const calls = { batch: [], snap: [] };
    let upto = dates.length; // số phiên "đã có"
    const barsOf = (s) => prices[s].slice(0, upto).map((c, i) => ({ time: unix(dates[i]), close: c, volume: 100 }));
    const hist = {
      getHistoryRange: async (sym) => barsOf('AAA').map((b) => ({ time: b.time, close: 1000, volume: 1 })),
      getHistoryBatch: async (list) => {
        calls.batch.push(list.slice());
        const out = {};
        list.forEach((s) => { out[s] = prices[s] ? { bars: barsOf(s) } : { error: new Error('no') }; });
        return out;
      },
    };
    const snap = {
      noData: {},
      getDay: async (d) => {
        calls.snap.push(d);
        if (snap.noData[d]) return { date: d, rows: {} };
        const i = dates.indexOf(d), rows = {};
        Object.keys(prices).forEach((s) => { rows[s] = { symbol: s, exchange: ex[s], close: prices[s][i], ref: prices[s][i - 1], vol: 10 }; });
        return { date: d, rows: rows };
      },
    };
    return { prices: prices, ex: ex, calls: calls, hist: hist, snap: snap, setUpto: (n) => { upto = n; } };
  }
  const syms3 = [{ symbol: 'AAA', exchange: 'hose' }, { symbol: 'BBB', exchange: 'hnx' }, { symbol: 'CCC', exchange: 'upcom' }];
  const evening = (d) => Date.parse(d + 'T10:00:00Z'); // 17:00 giờ VN: phiên đã chốt

  await test('Source: lần đầu tải toàn bộ, lần sau mỗi phiên mới chỉ gọi giá cả sàn', async function () {
    const dates = sessions('2025-03-03', 260);
    const w = fakeWorld(dates);
    const kv = memKv();
    const src = new VST.MaBreadthSource({ hist: w.hist, snap: w.snap, kv: kv, keep: 250 });
    w.setUpto(255);
    const r1 = await src.load(syms3, { now: evening(dates[254]) });
    eq(r1.rebuilt, true); eq(r1.dates.length, 250); eq(r1.dates[249], dates[254]); eq(r1.pending, null);
    eq(w.calls.batch.length, 1);
    w.setUpto(258);
    const r2 = await src.load(syms3, { now: evening(dates[257]) });
    eq(r2.rebuilt, false);
    eq(w.calls.batch.length, 1, 'không tải lại nến từng mã');
    eq(JSON.stringify(w.calls.snap), JSON.stringify(dates.slice(255, 258)));
    eq(r2.dates.length, 250); eq(r2.dates[249], dates[257]);
    eq(r2.syms.AAA.c[249], w.prices.AAA[257]);
    eq(r2.syms.AAA.c[0], w.prices.AAA[8], 'bỏ phiên cũ quá keep');
  });

  await test('Source: phiên trong giờ giao dịch và phiên VNDirect chưa có giá → pending', async function () {
    const dates = sessions('2025-03-03', 260);
    const w = fakeWorld(dates);
    const src = new VST.MaBreadthSource({ hist: w.hist, snap: w.snap, kv: memKv(), keep: 250 });
    w.setUpto(255);
    await src.load(syms3, { now: evening(dates[254]) });
    // 10:00 giờ VN phiên mới: nến VN-Index đã có phiên hôm nay nhưng chưa chốt.
    w.setUpto(256);
    const r = await src.load(syms3, { now: Date.parse(dates[255] + 'T03:00:00Z') });
    eq(r.pending, dates[255]); eq(r.dates[r.dates.length - 1], dates[254]);
    // Tối cùng ngày, VNDirect chưa có giá cả sàn → vẫn pending, không tải lại toàn bộ.
    w.snap.noData[dates[255]] = true;
    const r2 = await src.load(syms3, { now: evening(dates[255]) });
    eq(r2.pending, dates[255]); eq(w.calls.batch.length, 1);
  });

  await test('Source: mã HOSE/HNX có giá tham chiếu lệch (chia cổ tức) tải lại nến; mã mới niêm yết được thêm', async function () {
    const dates = sessions('2025-03-03', 260);
    const w = fakeWorld(dates);
    const src = new VST.MaBreadthSource({ hist: w.hist, snap: w.snap, kv: memKv(), keep: 250 });
    w.setUpto(255);
    await src.load(syms3, { now: evening(dates[254]) });
    const orig = w.snap.getDay;
    w.snap.getDay = async (d) => {
      const r = await orig(d);
      r.rows.AAA.ref = r.rows.AAA.ref * 0.9;  // HOSE: chia cổ tức → tải lại
      r.rows.CCC.ref = r.rows.CCC.ref * 0.9;  // UPCoM: tham chiếu là giá bình quân → không dò
      r.rows.NEW = { symbol: 'NEW', exchange: 'hose', close: 10, ref: 10, vol: 5 };
      return r;
    };
    w.prices.NEW = walk(260, 77);
    w.setUpto(256);
    const r = await src.load(syms3, { now: evening(dates[255]) });
    eq(JSON.stringify(w.calls.batch[1].sort()), JSON.stringify(['AAA', 'NEW']));
    eq(r.syms.NEW.ex, 'hose'); eq(r.syms.NEW.c[249], w.prices.NEW[255]);
  });

  await test('Source: kho cũ quá 7 ngày → tải lại toàn bộ', async function () {
    const dates = sessions('2025-03-03', 260);
    const w = fakeWorld(dates);
    const kv = memKv();
    const src = new VST.MaBreadthSource({ hist: w.hist, snap: w.snap, kv: kv, keep: 250 });
    w.setUpto(250);
    await src.load(syms3, { now: evening(dates[249]) });
    w.setUpto(258);
    const r = await src.load(syms3, { now: evening(dates[257]) });
    eq(r.rebuilt, true); eq(w.calls.batch.length, 2);
  });

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log((results.length - failed.length) + '/' + results.length + ' đạt');
  if (failed.length) process.exit(1);
})();
