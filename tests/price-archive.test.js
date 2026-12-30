// Kiểm thử nút tải giá từ ngày lên sàn (js/price-archive.js, PriceArchiveSource cùng file), nguồn và kho giả: node tests/price-archive.test.js
const path = require('path'), assert = require('assert'), fs = require('fs'), os = require('os'), cp = require('child_process'), root = path.join(__dirname, '..'), eq = assert.deepStrictEqual, ok = assert.ok;
const G = globalThis; G.window = G; G.localStorage = { getItem: () => null, setItem() {} };
['config', 'exchanges', 'data', 'chart-history', 'price-archive'].forEach((f) => require(path.join(root, 'js', f + '.js')));
VST.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const P = VST.priceArchive, S = VST.PriceArchiveSource, D = 86400, day = (s) => Date.parse(s) / 1000;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const bars = (from, n, f, raw) => { const l = []; for (let t = day(from); l.length < n; t += D) { if (new Date(t * 1000).getUTCDay() % 6) { const c = f(l.length, t); l.push(Object.assign({ time: t, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1000 }, raw ? { raw: c * 2 } : {})); } } return l; };
const END = Math.floor(day('2026-12-29') / D), stock = { s: 'HPG', name: 'Hòa Phát', type: 'STOCK', ex: 'HOSE', off: null };
const MAIN = bars('2013-01-02', 300, (i) => 20 + (i % 9) * 0.1, true), OLD = bars('2007-11-15', 1500, (i, t) => { const m = MAIN.find((b) => b.time === t); return m ? m.close * 2 : 40 + (i % 5) * 0.2; });
// Kho giả trong bộ nhớ, cùng giao diện với P.store.
const mem = (full) => { const m = {}; return { m, get: async (k) => m[k], put: async (o) => { if (full && full()) throw new Error('quota'); Object.assign(m, structuredClone(o)); }, clear: async () => { Object.keys(m).forEach((k) => delete m[k]); }, infos: async () => { const o = {}; Object.keys(m).forEach((k) => { if (k.startsWith('i:')) o[m[k].s] = m[k]; }); return o; } }; };
const net = (k, s) => { const e = new Error(k); e.kind = k; if (s) e.status = s; return e; };
const LIST = ['HPG', 'REE', 'ACB', 'NEW', 'OFF', 'GON'].map((s) => ({ s, name: 'Công ty ' + s, ex: 'HOSE', type: 'STOCK', off: s === 'OFF' || s === 'GON' ? '2016-07-21' : null }));
function source(o) {
  o = o || {}; const calls = { rows: 0, old: [], now: 0, max: 0 };
  const busy = async (v) => { calls.now++; calls.max = Math.max(calls.max, calls.now); await new Promise((r) => setTimeout(r, 1)); calls.now--; if (v instanceof Error) throw v; return v; };
  return { calls, list: () => busy(LIST), rows: (l) => { calls.rows++; const e = o.rows && o.rows(l, calls.rows); const by = {}; l.forEach((s) => { if (s === 'NEW') by[s] = bars('2024-05-06', 100, () => 10, true); else if (s !== 'GON') by[s] = MAIN; }); return busy(e || by); },
    index: (s) => busy(s === 'VNINDEX' ? bars('2017-08-24', 200, () => 700) : Object.assign(new Error('không có'), { name: 'DataError' })), old: (s, to) => { calls.old.push([s, to]); const e = o.old && o.old(s); return busy(e || (s === 'GON' || s.length > 3 || s === 'NEW' ? [] : OLD.filter((b) => b.time <= to))); } };
}
const NOW = Date.parse('2026-12-30T08:00:00Z'), ALL = LIST.map((x) => x.s).concat('VNINDEX', 'VN30');
const runner = (src, db, more) => new P.Runner(Object.assign({ source: src, db: db || mem(), only: ALL, now: () => NOW, wait: () => Promise.resolve() }, more));

(async function () {
  await test('một mã: chuỗi nối trùng Đồ thị kỹ thuật, số gốc VPS và giá chưa điều chỉnh để riêng', () => {
    const r = P.series(stock, MAIN, OLD, END), g = VST.ChartHistory.splice(MAIN, OLD, { stock: true }), by = {};
    r.rows.forEach((x) => { by[x[0]] = x; }); ok(g.n > 1000);
    eq(r.rows.filter((x) => x[4]).length, g.bars.length); g.bars.forEach((b) => ok(Math.abs(by[new Date(b.time * 1000).toISOString().slice(0, 10)][4] - b.close) < 1e-5));
    const a = by['2007-11-15'], b = by['2013-01-02']; eq(a.length, P.HEAD.length); eq([a[4], a[6], a[8], a[12]], ['20', 'VPS', '', '40']); eq([b[4], b[6], b[8], b[12]], ['20', 'VNDirect', '40', '40']);
    eq([r.info.from, r.info.join, r.info.ratio, r.info.lack], ['2007-11-15', '2013-01-02', 0.5, '']); ok(r.rows.every((x, i, l) => !i || x[0] > l[i - 1][0]));
  });
  await test('không nối được thì để số gốc riêng; đợt chia tách bị sót ghi ước tính; chỉ có VPS; phiên sau ngày cuối bỏ', () => {
    const far = OLD.filter((b) => b.time < day('2011-01-01')), r = P.series(stock, MAIN, far, END); eq(r.info.lack, 'unjoined'); eq([r.rows[0][4], r.rows[0][12]], ['', '40']);
    const cutAt = day('2010-06-15'), sp = OLD.map((b) => (b.time < cutAt ? Object.assign({}, b, { open: b.open * 2, high: b.high * 2, low: b.low * 2, close: b.close * 2 }) : b)), e = P.series(stock, MAIN, sp, END);
    eq(e.info.est, 1); eq([e.rows.find((x) => x[0] === '2010-06-14')[7], e.rows.find((x) => x[0] === '2010-06-15')[7]], ['1', '']);
    const v = P.series(stock, [], OLD, END); eq([v.info.nv, v.rows[0][6], v.rows[0][4]], [1500, 'VPS', '40']);
    eq(P.series(stock, MAIN, [], Math.floor(day('2013-01-04') / D)).rows.length, 3); eq(P.series(stock, MAIN, [], END).info.lack, 'before'); eq(P.series(stock, [], [], END).info.lack, 'none');
  });
  await test('danh sách mã: bỏ OTC, dòng đang giao dịch thắng dòng đã hủy, hủy hai lần lấy ngày sau', () => {
    const l = S.parseList([{ code: 'BBC', type: 'STOCK', floor: 'HOSE', status: 'delisted', delistedDate: '2026-01-16' }, { code: 'BBC', type: 'STOCK', floor: 'UPCOM', status: 'listed', shortName: 'Bibica' }, { code: 'KLS', type: 'STOCK', floor: 'HNX', status: 'delisted', delistedDate: '2010-01-01' },
      { code: 'KLS', type: 'STOCK', floor: 'HNX', status: 'delisted', delistedDate: '2016-07-21' }, { code: 'ETF', type: 'ETF', floor: 'OTC', status: 'OTC' }, { code: 'E1VFVN30', type: 'ETF', floor: 'HOSE', status: 'listed' }]);
    eq(l.map((x) => [x.s, x.ex, x.off]), [['BBC', 'UPCOM', null], ['E1VFVN30', 'HOSE', null], ['KLS', 'HNX', '2016-07-21']]);
  });
  await test('danh sách mã lấy đủ mọi trang; khối lượng lớn không bị cắt chữ số', async () => {
    const urls = [], l = await new S({ fetchJson: async (u) => { urls.push(u); const etf = /type:ETF/.test(u), pg = +u.match(/page=(\d+)/)[1]; return { data: [{ code: etf ? 'E1VFVN30' : ['AAA', 'HPG', 'VNM'][pg - 1], type: etf ? 'ETF' : 'STOCK', floor: 'HOSE', status: 'listed' }], totalElements: etf ? 1 : 2500, size: 1000 }; } }).list();
    eq(l.map((x) => x.s), ['AAA', 'E1VFVN30', 'HPG', 'VNM']); eq(urls.length, 4);
    eq(P.series(stock, [Object.assign({}, MAIN[0], { volume: 1234567891 })], [], END).rows[0][5], '1234567891');
  });
  await test('nguồn: thiếu dòng thì báo lỗi; bị từ chối thì không hỏi vòng sang tên miền khác', async () => {
    let n = 0; const a = new S({ fetchJson: async () => { n++; return { data: [{ code: 'HPG', date: '2013-01-02', adOpen: 1, adHigh: 1, adLow: 1, adClose: 1, close: 21, nmVolume: 5 }], totalElements: 2 }; } });
    await assert.rejects(a.rows(['HPG'])); n = 0;
    await assert.rejects(new S({ fetchJson: async () => { n++; throw net('http', 403); } }).rows(['HPG'])); eq(n, 1); n = 0;
    await assert.rejects(new S({ fetchJson: async () => { n++; throw net('network'); } }).rows(['HPG'])); eq(n, 2);
  });
  await test('tải đủ, gói ZIP, unzip đọc được, nội dung đúng', async () => {
    const src = source(), r = runner(src), res = await r.run(); eq(res.stop, null); eq([r.state().done, r.state().total], [8, 8]); ok(src.calls.max <= 3, 'cùng lúc ' + src.calls.max);
    eq(r.name(), 'gia-tu-ngay-len-san_2026-12-29.zip'); eq(r.lacks().map((x) => x[0]), ['VN30', 'GON']);
    ok(src.calls.old.find((x) => x[0] === 'HPG')[1] < day('2014-01-02') && src.calls.old.find((x) => x[0] === 'GON')[1] === NOW / 1000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-')), f = path.join(dir, 'a.zip'); fs.writeFileSync(f, Buffer.from(await (await r.build()).arrayBuffer()));
    const py = 'import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint("\\n".join(z.namelist()))\nprint(z.read("co-phieu/HPG.csv").decode().split("\\r\\n")[1])\nprint(z.read("ma-thieu.csv").decode("utf-8-sig"))\nprint(z.read("danh-sach-ma.csv").decode("utf-8-sig"))';
    let o; try { o = cp.execFileSync('python3', ['-c', py, f], { encoding: 'utf8' }); } catch (e) { if (e.code === 'ENOENT') return; throw e; } finally { fs.rmSync(dir, { recursive: true }); }
    ok(o.startsWith('huong-dan.txt\ndanh-sach-ma.csv\nma-thieu.csv\nchi-so/VNINDEX.csv\nco-phieu/HPG.csv')); ok(/da-huy-niem-yet\/OFF\.csv/.test(o) && !/\/GON\.csv/.test(o)); ok(/2007-11-15,20,20\.2,19\.8,20,1000,VPS,,,40,40\.4,39\.6,40,1000/.test(o), o); ok(/GON,Công ty GON,Cổ phiếu,HOSE,2016-07-21,Không nguồn nào có giá/.test(o));
  });
  await test('tạm dừng rồi mở lại: chỉ tải phần còn thiếu, giữ ngày cuối cũ', async () => {
    const db = mem(), a = runner(source({ rows: (l) => { if (l.includes('NEW')) a.pause(); } }), db); eq((await a.run()).stop, 'paused'); const n = a.state().done; ok(n > 0 && n < 8);
    const src = source(), b = runner(src, db, { now: () => NOW + 3 * D * 1000 }); await b.open(); eq(b.state().done, n); eq((await b.run()).stop, null); eq(b.state().done, 8); eq(b.state().end, '2026-12-29'); ok(src.calls.old.length < 8);
  });
  await test('nguồn từ chối thì dừng ngay; mất mạng thì dừng sau 3 lượt hỏng liền; hết chỗ thì báo; phần đã tải còn nguyên', async () => {
    let s = source({ old: () => net('http', 429) }), r = runner(s); eq((await r.run()).stop, 'refused'); ok(s.calls.old.length <= 3);
    s = source({ old: () => net('network') }); r = runner(s); eq((await r.run()).stop, 'net'); ok(s.calls.old.length <= 12, s.calls.old.length);
    let k = 0; r = runner(source(), mem(() => ++k > 3)); eq((await r.run()).stop, 'space'); eq(r.state().done, 2);
    s = source({ old: (x) => (x === 'REE' ? net('timeout') : null) }); r = runner(s); eq((await r.run()).stop, null); ok(r.failed.REE && r.state().done < 8);
  });
  await test('câu chữ và nút theo trạng thái', () => {
    const st = (o) => Object.assign({ total: 2000, done: 0, bytes: 0, end: '2026-12-29', running: false }, o), keys = (v) => v.btns.map((b) => b[0]);
    eq(keys(P.view({ total: 0 })), ['go']); eq(keys(P.view(st({ running: true, done: 500, bytes: 3e7 }), 9)), ['pause']); ok(/500 \/ 2\.000 mã.*29 MB.*9 phút/.test(P.view(st({ running: true, done: 500, bytes: 3e7 }), 9).text));
    eq(keys(P.view(st({ done: 500 }))), ['go', 'save', 'new']); eq(keys(P.view(st({ done: 2000 }))), ['save', 'new', 'drop']);
    const g = P.guide({ day: '2026-12-30', end: END }, 1900); P.HEAD.slice(1).forEach((h) => ok(g.includes(h), h)); ok(!/undefined|NaN/.test(g));
  });
  await test('khối ở trang Quản trị thật: bấm tải, tiến độ, tự lưu file; tạm dừng; xóa bản tạm; lỗi ghi rõ', async () => {
    const A = require('./mini-dom')(fs.readFileSync(path.join(root, 'admin.html'), 'utf8')); G.document = A.document; const el = A.document.getElementById('price-archive'); ok(el);
    const saved = [], U = URL.createObjectURL; URL.createObjectURL = (b) => { saved.push(b.size); return 'blob:x'; }; URL.revokeObjectURL = () => {}; G.confirm = () => true; const T = G.setTimeout; G.setTimeout = (f, ms) => { const h = T(f, ms); if (ms > 60000 && h.unref) h.unref(); return h; };
    const keys = () => el.querySelectorAll('button').map((b) => b.dataset.a), until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => T(r, 5)); ok(f(), el.textContent); }, press = (k) => el.querySelectorAll('button').find((b) => b.dataset.a === k).click();
    const slow = { wait: () => new Promise((r) => T(r, 2)) }, db = mem();
    await P.mount(el, Object.assign({ source: source(), db, only: ALL, now: () => NOW }, slow)); eq(keys(), ['go']); press('go'); await until(() => /Đang tải \d \/ 8 mã/.test(el.textContent)); eq(keys(), ['pause']);
    await until(() => saved.length === 1 && /Đã lưu gia-tu-ngay-len-san_2026-12-29\.zip/.test(el.textContent)); eq(keys(), ['save', 'new', 'drop']); ok(/2 mã thiếu/.test(el.textContent), el.textContent);
    press('new'); await until(() => /Đang tải [1-7] \/ 8/.test(el.textContent)); press('pause'); await until(() => keys().includes('go')); ok(/Đang tải dở \d \/ 8 mã/.test(el.textContent)); eq(saved.length, 1);
    press('new'); await until(() => saved.length === 2); press('drop'); await until(() => /Đã xóa bản tạm/.test(el.textContent)); eq([keys(), Object.keys(db.m)], [['go'], []]);
    await P.mount(el, Object.assign({ source: source({ old: () => net('http', 403) }), db: mem(), only: ALL, now: () => NOW }, slow)).then(() => 0); ok(!/undefined|NaN/.test(el.innerHTML)); URL.createObjectURL = U; G.setTimeout = T;
  });
  console.log(pass + ' đạt, ' + fail + ' lỗi'); process.exit(fail ? 1 : 0);
})();
