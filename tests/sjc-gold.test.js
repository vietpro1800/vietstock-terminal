// Kiểm thử giá vàng miếng SJC (VST.SjcGoldSource trong js/data.js): node tests/sjc-gold.test.js
const path = require('path');
globalThis.window = globalThis;
['config', 'data', 'assets'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const V = globalThis.VST, G = V.SjcGoldSource;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const day = (s) => Date.parse(s) / 86400000;
const HEAD = 'date,time,gia_mua,gia_ban\n';
const kv = () => { const m = {}; return { m, get: async (k) => m[k], set: async (k, v) => { m[k] = v; } }; };
// Chuỗi giả 300 ngày.
const csv = (n) => { let s = HEAD; for (let i = 0; i < n; i++) s += new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10) + ',08:00:00,' + (80000 + i * 10) + ',' + (82000 + i * 10) + '\n'; return s; };

(async function () {
  await test('lấy lần niêm yết cuối mỗi ngày, đổi ra triệu đồng/lượng', () => {
    eq(G.parse(HEAD + '2021-12-24,08:21:30,61000,61700\r\n2021-12-24,08:30:09,60800,61500\r\n2021-12-25,00:00:00,60800,61500\r\n'),
      [[day('2021-12-24'), 60.8, 61.5, 0], [day('2021-12-25'), 60.8, 61.5, 1]]);
  });
  await test('bỏ dòng hỏng, bán ra thấp hơn mua vào, không tự điền ngày thiếu', () => {
    eq(G.parse(HEAD + '2026-01-04,00:00:00,150800,152800\n2026-01-05,08:24:48,150900,152900\n2026-01-05,08:30:00,154200,152800\nxx,1,2,3\n2026-01-08,08:00:00,,157100\n2026-01-09,08:00:00,155000,157000'),
      [[day('2026-01-04'), 150.8, 152.8, 1], [day('2026-01-05'), 150.9, 152.9, 0], [day('2026-01-09'), 155, 157, 0]]);
  });
  await test('bỏ ngày gõ nhầm rồi về lại ngay, giữ biến động thật', () => {
    const p = (a) => HEAD + a.map((v, i) => '2024-05-0' + (i + 1) + ',08:00:00,' + v + ',' + (v + 2000)).join('\n');
    eq(G.parse(p([80000, 60000, 80500])).map((r) => r[1]), [80, 80.5]);
    eq(G.parse(p([80000, 90000, 91000])).map((r) => r[1]), [80, 90, 91]);
  });
  await test('nến: đóng cửa = mua vào, ask = bán ra', () => {
    const b = G.toBars({ rows: G.parse(HEAD + '2024-05-01,08:00:00,80000,82000\n2024-05-02,00:00:00,80000,82000') });
    eq(b.map((x) => [x.time, x.close, x.ask, !!x.carry]), [[Date.parse('2024-05-01') / 1000, 80, 82, false], [Date.parse('2024-05-02') / 1000, 80, 82, true]]);
  });
  await test('lưu bản tốt, nguồn lỗi hoặc file cụt thì dùng bản cũ', async () => {
    const k = kv(); let text = csv(300), calls = 0;
    const make = (ms) => new G({ kv: k, mem: new Map(), refreshMs: ms, fetchText: async () => { calls++; if (text == null) throw new V.DataError('lỗi mạng'); return text; } });
    eq((await make(1e9).load()).rows.length, 300);
    await make(1e9).load(); eq(calls, 1);
    text = csv(20); let r = await make(-1).load(); eq([r.rows.length, r.stale], [300, true]);
    text = null; r = await make(-1).load(); eq([r.rows.length, r.stale, k.m['sjc.v1'].rows.length], [300, true, 300]);
    let err = null; try { await new G({ kv: kv(), mem: new Map(), fetchText: async () => 'Not found' }).load(); } catch (e) { err = e; }
    if (!(err instanceof V.DataError)) throw new Error('phải báo DataError');
  });
  await test('WorldSource trả nến XAUSJC, khung phút thì báo tiếng Việt', async () => {
    const w = new V.WorldSource([]);
    w.sjc = { load: async () => ({ rows: G.parse(csv(300)) }) };
    const b = await w.getHistoryRange('XAUSJC', Date.UTC(2000, 0, 1) / 1000, Date.now() / 1000);
    eq([b.length, b[0].close, b[0].ask], [300, 80, 82]);
    let m = ''; try { await w.getHistory('XAUSJC', { intraday: true, resolution: '15' }); } catch (e) { m = e.message; }
    if (!/giá niêm yết SJC/.test(m)) throw new Error(m);
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
