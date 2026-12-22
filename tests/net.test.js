// Kiểm thử phần tải dữ liệu dùng chung trong js/data.js: gộp lượt tải trùng, hạn thời gian, giá cả sàn một phiên
// (MarketSnapshotSource). Chạy: `node tests/net.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data', 'ma-breadth'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  let pass = 0, fail = 0;
  async function test(name, fn) {
    try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + ' — ' + e.message); }
  }
  function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  const json = (o) => ({ ok: true, status: 200, json: () => Promise.resolve(o), text: () => Promise.resolve(JSON.stringify(o)) });
  const memKv = () => { const m = {}; return { m: m, get: async (k) => m[k], set: async (k, v) => { m[k] = v; } }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  await test('hai nơi gọi cùng địa chỉ cùng lúc: 1 lượt tải, mỗi nơi một bản', async function () {
    let n = 0;
    globalThis.fetch = async () => { n++; await wait(5); return json({ a: [1] }); };
    const r = await Promise.all([VST.http.fetchJson('https://x/1'), VST.http.fetchJson('https://x/1')]);
    eq(n, 1); eq(r[0], r[1]); eq(r[0] === r[1], false);
    await VST.http.fetchJson('https://x/1');
    eq(n, 2, 'xong rồi thì lần sau tải mới');
  });

  await test('lỗi: báo đúng loại và không giữ lại', async function () {
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    let k = '';
    try { await VST.http.fetchJson('https://x/2'); } catch (e) { k = e.kind + e.status; }
    eq(k, 'http503');
    globalThis.fetch = async () => json({ ok: 1 });
    eq(await VST.http.fetchJson('https://x/2'), { ok: 1 });
  });

  const row = (code, floor, close) => ({ code: code, floor: floor, type: 'STOCK', basicPrice: close, close: close, nmVolume: 1000, nmValue: close * 1e6 });
  await test('giá cả sàn: 3 sàn tải cùng lúc, trang khác dùng lại, mở lại web đọc từ kho', async function () {
    let n = 0, busy = 0, peak = 0;
    globalThis.fetch = async (url) => {
      n++; busy++; peak = Math.max(peak, busy);
      await wait(5);
      busy--;
      const f = /floor:(\w+)/.exec(url)[1];
      return json({ data: [row(f.slice(0, 3), f, 10)] });
    };
    const kv = memKv();
    const a = new VST.MarketSnapshotSource({ cache: new Map(), kv: kv });
    const b = new VST.MarketSnapshotSource({ cache: a.cache, kv: kv });
    const r = await Promise.all([a.getDay('2026-12-21'), b.getDay('2026-12-21')]);
    eq(n, 3); eq(peak, 3); eq(Object.keys(r[0].rows).sort(), ['HNX', 'HOS', 'UPC']);
    await wait(5);
    const c = new VST.MarketSnapshotSource({ cache: new Map(), kv: kv });
    eq(Object.keys((await c.getDay('2026-12-21')).rows).length, 3); eq(n, 3, 'đọc từ kho');
  });

  await test('giá cả sàn: thiếu một sàn thì không coi là đã chốt', async function () {
    globalThis.fetch = async (url) => {
      const f = /floor:(\w+)/.exec(url)[1];
      if (f === 'HNX') return { ok: false, status: 500 };
      return json({ data: [row(f.slice(0, 3), f, 10)] });
    };
    const kv = memKv();
    const s = new VST.MarketSnapshotSource({ cache: new Map(), kv: kv });
    eq(Object.keys((await s.getDay('2026-12-18')).rows).length, 2);
    eq(s.cache.get('2026-12-18').final, false); eq(kv.m['snap.v1'], undefined);
  });

  await test('settled: hôm nay chỉ chốt sau 16:00 giờ VN', function () {
    const S = VST.MarketSnapshotSource.settled;
    const vn = (s) => Date.parse(s + '+07:00');
    eq(S('2026-12-22', vn('2026-12-22T15:10:00')), false);
    eq(S('2026-12-22', vn('2026-12-22T16:05:00')), true);
    eq(S('2026-12-21', vn('2026-12-22T09:00:00')), true);
    eq(S('2026-12-23', vn('2026-12-22T17:00:00')), false);
  });

  await test('Mã trên đường MA: lỗi mạng không bị ghi là "mã không có dữ liệu"', async function () {
    const day = (i) => Date.UTC(2026, 10, 2 + i) / 1000;
    const bars = Array.from({ length: 30 }, (x, i) => ({ time: day(i), close: 10, volume: 1 }));
    const kv = memKv();
    const err = Object.assign(new Error('x'), { kind: 'network' });
    const src = new VST.MaBreadthSource({ kv: kv, snap: { getDay: async () => ({ rows: {} }) }, hist: {
      getHistoryRange: async () => bars,
      getHistoryBatch: async () => ({ AAA: { bars: bars }, BBB: { error: err }, CCC: { error: new Error('không có dữ liệu') } }),
    } });
    await src.load([{ symbol: 'AAA', exchange: 'hose' }, { symbol: 'BBB', exchange: 'hose' }, { symbol: 'CCC', exchange: 'hnx' }], { now: Date.UTC(2026, 11, 5) });
    eq(Object.keys(kv.m['mabreadth.v1'].miss), ['CCC']);
  });

  console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
  process.exit(fail ? 1 : 0);
})();
