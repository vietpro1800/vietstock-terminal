// Kiểm thử tải nến cũ khi kéo Đồ thị kỹ thuật về bên trái: js/chart-history.js (ghép, chỗ đứt, hết số), getOlder của từng nguồn ở js/data.js,
// và phần ghép vào biểu đồ của js/chart.js (chỗ đang xem đứng yên, hình vẽ dời theo). Chạy: node tests/chart-history.test.js
const path = require('path');
const assert = require('assert');
global.window = global;
global.document = { documentElement: {} };
global.getComputedStyle = () => ({ getPropertyValue: () => '' });
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
let routes = [];
const calls = [];
global.fetch = async (url) => {
  url = String(url); calls.push(url);
  for (const r of routes) if (url.indexOf(r[0]) >= 0) { const v = r[1](new URL(url)); if (v instanceof Error) throw v; return { ok: true, status: 200, headers: { get: () => null }, json: async () => v, text: async () => JSON.stringify(v) }; }
  throw new Error('không có đường giả: ' + url);
};
const js = (f) => path.join(__dirname, '..', 'js', f);
['config.js', 'exchanges.js', 'universe.js', 'us-universe.js', 'assets.js', 'data.js', 'chart-history.js', 'chart.js'].forEach((f) => require(js(f)));
const H = VST.ChartHistory, D = 86400;
let pass = 0, fail = 0;
const tests = [];
const test = (n, f) => tests.push([n, f]);
const bar = (t, c, v) => ({ time: t, open: c, high: c + 1, low: c - 1, close: c, volume: v || 1 });
const seq = (from, to, step, f) => { const o = []; for (let t = from; t <= to; t += step) o.push(bar(t, f ? f(t) : 10)); return o; };
const cfg = VST.config.timeframes;
const T0 = Math.floor(Date.now() / 1000 / D) * D;

test('join: nối đoạn mới vào đoạn đang giữ, nến đầu của đoạn mới (tuần thiếu ngày) lấy bản đầy đủ', () => {
  const held = [bar(0, 1), bar(7, 2), bar(14, 3), bar(21, 4)];
  const base = [bar(16, 99), bar(21, 4), bar(28, 5)];
  assert.deepStrictEqual(H.join(held, base).map((b) => [b.time, b.close]), [[0, 1], [7, 2], [14, 3], [21, 4], [28, 5]]);
});
test('join: giá điều chỉnh lại hoặc hở giữa hai đoạn → không nối', () => {
  const held = seq(0, 10, 1, () => 20);
  assert.strictEqual(H.join(held, seq(5, 12, 1, () => 18)), null);
  assert.strictEqual(H.join(held, seq(20, 25, 1, () => 20)), null);
  assert.strictEqual(H.join(held, seq(5, 12, 1, () => 20.05)).length, 13);
});
test('cutGap: bỏ các ngày lẻ trước chỗ đứt, nghỉ Tết 10 ngày thì vẫn liền', () => {
  const b = [bar(0, 1), bar(100 * D, 1), bar(110 * D, 1), bar(111 * D, 1)];
  assert.deepStrictEqual(H.cutGap(b, 112 * D).bars.map((x) => x.time / D), [100, 110, 111]);
  assert.strictEqual(H.cutGap(b, 112 * D).cut, true);
  assert.strictEqual(H.cutGap(b.slice(1), 112 * D).cut, false);
  assert.strictEqual(H.cutGap(b.slice(1), 140 * D).bars.length, 0);
});

function fake(all, opts) { // nguồn giả: getHistory = n nến cuối, getOlder = từng đoạn step nến
  opts = Object.assign({ n: 10, step: 5 }, opts);
  return {
    n: 0, fail: 0,
    async getHistory() { return all.slice(-opts.n); },
    async getOlder(s, tf, bars) { this.n++; if (this.fail) { this.fail--; throw new Error('mạng'); } const i = all.findIndex((b) => b.time === bars[0].time); return { bars: all.slice(Math.max(0, i - opts.step), i), more: i - opts.step > 0 }; },
  };
}
test('kéo tới tận cùng: mỗi lượt một đoạn, hết số thì thôi hỏi nguồn; lượt làm mới giữ nến cũ', async () => {
  const src = fake(seq(0, 29 * D, D)), h = new H(src);
  let b = await h.get('AAA', cfg.D);
  assert.strictEqual(b.length, 10);
  let n = 0;
  for (;;) { const r = await h.older('AAA', cfg.D, b[0].time); b = r.bars; n++; if (!r.more) break; }
  assert.strictEqual(b.length, 30); assert.strictEqual(n, 4); assert.strictEqual(src.n, 4);
  assert.deepStrictEqual((await h.older('AAA', cfg.D, b[0].time)).more, false);
  assert.strictEqual(src.n, 4);
  assert.strictEqual((await h.get('AAA', cfg.D)).length, 30);
});
test('hai ô cùng mã: ô kia hỏi thì lấy phần đã giữ, hỏi cùng lúc chỉ tải một lượt', async () => {
  const src = fake(seq(0, 29 * D, D)), h = new H(src), first = (await h.get('AAA', cfg.D))[0].time;
  await Promise.all([h.older('AAA', cfg.D, first), h.older('AAA', cfg.D, first)]);
  assert.strictEqual(src.n, 1);
  assert.strictEqual((await h.older('AAA', cfg.D, first)).bars.length, 15);
  assert.strictEqual(src.n, 1);
});
test('lỗi mạng: báo lỗi, gọi lại được, không mất nến đang có', async () => {
  const src = fake(seq(0, 29 * D, D)), h = new H(src), first = (await h.get('AAA', cfg.D))[0].time;
  src.fail = 1;
  await assert.rejects(h.older('AAA', cfg.D, first));
  assert.strictEqual((await h.older('AAA', cfg.D, first)).bars.length, 15);
});
test('khung phút: chạm trần số nến thì dừng và báo capped', async () => {
  const src = fake(seq(0, 99 * 60, 60)), h = new H(src, { max: 20 });
  let r = { bars: await h.get('BTCUSD', cfg['1']), more: true };
  while (r.more) r = await h.older('BTCUSD', cfg['1'], r.bars[0].time);
  assert.strictEqual(r.capped, true); assert.strictEqual(r.bars.length, 20);
});
test('since: tải tới mốc cần rồi dừng', async () => {
  const h = new H(fake(seq(0, 99 * D, D)));
  const b = await h.since('AAA', cfg.D, 70 * D);
  assert.ok(b[0].time <= 70 * D && b[0].time > 60 * D);
});

// VNDirect giả: ngày từ 2/1/2013; nến phút liền mạch 100 ngày gần nhất + vài ngày lẻ xa.
const dchart = (u) => {
  const p = u.searchParams, from = +p.get('from'), to = +p.get('to'), r = p.get('resolution');
  let l;
  if (r === 'D') l = seq(Date.UTC(2013, 0, 2) / 1000, T0, D, (t) => 20 + (t / D) % 7);
  else { l = seq(T0 - 100 * D, T0, D).concat([bar(T0 - 200 * D, 55), bar(T0 - 400 * D, 60)]).sort((a, b) => a.time - b.time); }
  l = l.filter((b) => b.time >= from && b.time <= to);
  return { s: 'ok', t: l.map((b) => b.time), o: l.map((b) => b.open), h: l.map((b) => b.high), l: l.map((b) => b.low), c: l.map((b) => b.close), v: l.map((b) => b.volume) };
};
const router = () => new VST.MarketRouter(new VST.VndirectSource(), new VST.WorldSource(VST.config.globalAssets));
async function drag(sym, tf) { const h = new H(router()); let r = { bars: await h.get(sym, tf), more: true }; const n0 = r.bars.length; let n = 0; while (r.more && n < 99) { r = await h.older(sym, tf, r.bars[0].time); n++; } return { n0, n, bars: r.bars, r }; }
const vpsFrom = (y, k) => ['histdatafeed', (u) => { // nguồn cũ giả: giá × 1/k, nến ngày từ năm y
  const t = []; for (let x = Date.UTC(y, 0, 3) / 1000; x <= +u.searchParams.get('to'); x += D) t.push(x);
  const c = t.map((x) => (20 + (x / D) % 7) / k); // cùng giá với dchart giả
  return { s: 'ok', t, o: c, h: c, l: c, c, v: t.map(() => 1) };
}];
test('cổ phiếu VN khung Ngày / Tuần / Tháng: nối tiếp nguồn cũ về tới ngày lên sàn, giá quy về một mức', async () => {
  routes = [['dchart', dchart], vpsFrom(2007, 0.8)];
  for (const k of ['D', 'W', 'M']) {
    const x = await drag('HPG', cfg[k]);
    assert.strictEqual(new Date(x.bars[0].time * 1000).getUTCFullYear(), 2007, k);
    assert.strictEqual(x.n, 1, k);
    x.bars.forEach((b, i) => { assert.ok(b.close >= 20 && b.close < 26.001); if (i) assert.ok(b.time > x.bars[i - 1].time); });
  }
  const w = (await drag('HPG', cfg.W)).bars;
  for (let i = 2; i < w.length; i++) assert.strictEqual(w[i].time - w[i - 1].time, 7 * D);
});
test('nguồn cũ không có mã / mã không phải cổ phiếu: chỉ dùng VNDirect, không hỏi thêm', async () => {
  routes = [['dchart', dchart], ['histdatafeed', () => ({ s: 'no_data', t: [], c: [] })]];
  let x = await drag('HPG', cfg.D);
  assert.strictEqual(new Date(x.bars[0].time * 1000).toISOString().slice(0, 10), '2013-01-02'); assert.strictEqual(x.n, 1);
  calls.length = 0;
  x = await drag('VN30F1M', cfg.D);
  assert.strictEqual(x.n, 1); assert.ok(!calls.some((u) => u.includes('histdatafeed')));
});
test('nguồn cũ lỗi: đồ thị vẫn tới 2/1/2013, lần kéo sau thử lại một lần rồi thôi', async () => {
  routes = [['dchart', dchart]];
  for (const k of ['D', 'W', 'M']) {
    const x = await drag('HPG', cfg[k]);
    assert.strictEqual(new Date(x.bars[0].time * 1000).toISOString().slice(0, 10), '2013-01-02', k);
    assert.strictEqual(x.n, 2, k);
    for (let i = 1; i < x.bars.length; i++) assert.ok(x.bars[i].time > x.bars[i - 1].time);
  }
  const w = (await drag('HPG', cfg.W)).bars;
  for (let i = 2; i < w.length; i++) assert.strictEqual(w[i].time - w[i - 1].time, 7 * D); // chỗ nối không có tuần thiếu / lặp
});
test('cổ phiếu VN khung phút: lùi từng đoạn, dừng ở chỗ đứt, không lấy ngày lẻ', async () => {
  routes = [['dchart', dchart]];
  for (const k of ['1', '5', '15', '30', '60']) {
    const x = await drag('HPG', cfg[k]);
    assert.strictEqual(x.bars[0].time, T0 - 100 * D, k);
    assert.strictEqual(x.bars.length, 101, k);
    assert.ok(x.bars.every((b) => b.close === 10));
  }
});
test('Binance: lùi 1000 nến mỗi lệnh tới ngày đầu niêm yết', async () => {
  const t0 = T0 - 2500 * D;
  routes = [['klines', (u) => {
    const p = u.searchParams, end = +p.get('endTime'), st = +p.get('startTime') || 0;
    let l = seq(t0, T0, D).filter((b) => b.time * 1000 <= end && b.time * 1000 >= st);
    l = st ? l.slice(0, 1000) : l.slice(-1000);
    return l.map((b) => [b.time * 1000, b.open, b.high, b.low, b.close, b.volume]);
  }]];
  const x = await drag('BTCUSD', cfg.D);
  assert.strictEqual(x.bars[0].time, t0); assert.strictEqual(x.bars.length, 2501);
  assert.strictEqual(x.n, 2);
});
test('Mỹ: 12 năm rồi từ 1970; mã mới lên sàn thì dừng sau một lượt; nến phút một lượt', async () => {
  const mk = (first) => { const s = new VST.UsSource({ url: null, kv: {}, token: async () => 't' }); s.mem = new Map(); s.froms = []; s._chart = async (a, p) => { s.froms.push(p); return seq(Math.max(first, Math.ceil(p.from / D) * D), T0, D); }; return s; };
  let s = mk(Date.UTC(1985, 0, 1) / 1000), h = new H(s), r = { bars: await h.get('AAPL', cfg.D), more: true }, n = 0;
  while (r.more) { r = await h.older('AAPL', cfg.D, r.bars[0].time); n++; }
  assert.strictEqual(new Date(r.bars[0].time * 1000).getUTCFullYear(), 1985); assert.strictEqual(n, 2);
  assert.ok(s.froms.every((p) => p.from > 0));
  s = mk(T0 - 1600 * D); h = new H(s); await h.get('AAPL', cfg.D);
  r = await h.older('AAPL', cfg.D, T0 - 1090 * D); r = await h.older('AAPL', cfg.D, r.bars[0].time);
  assert.strictEqual(r.more, false); assert.strictEqual(s.froms.length, 2);
  s = mk(0); h = new H(s); r = { bars: await h.get('AAPL', cfg['5']) }; r = await h.older('AAPL', cfg['5'], r.bars[0].time);
  assert.strictEqual(r.more, false); assert.ok(Math.abs((T0 - r.bars[0].time) / D - 59) <= 2);
});
test('Forex: nến ngày từ 4/1/1999', async () => {
  routes = [['frankfurter', (u) => { const f = /v1\/(\d{4}-\d\d-\d\d)\.\./.exec(u.pathname)[1]; assert.ok(f >= '1999-01-04'); const rates = {}; for (let t = Date.parse(f) / 1000; t <= T0; t += D) rates[new Date(t * 1000).toISOString().slice(0, 10)] = { JPY: 100 }; return { base: 'USD', rates }; }]];
  const x = await drag('USDJPY', cfg.D);
  assert.strictEqual(new Date(x.bars[0].time * 1000).toISOString().slice(0, 10), '1999-01-04');
});

// Biểu đồ giả theo đúng cách KLineChart 10.0.3 xử lý: vị trí tính từ nến cuối, 'forward' ghép vào đầu.
function view(raw, type) {
  const v = Object.create(VST.ChartView.prototype);
  const st = { _startLastBarRightSideDiffBarCount: 0, _lastBarRightSideDiffBarCount: 0, scroll(d) { this._lastBarRightSideDiffBarCount = this._startLastBarRightSideDiffBarCount - d / 10; } };
  const c = {
    list: raw.slice(), st, ov: [], width: 20,
    getDataList: () => c.list, _chartStore: st, getOverlays: () => c.ov, getBarSpace: () => ({ bar: 10 }),
    getVisibleRange() { const to = c.list.length + st._lastBarRightSideDiffBarCount, from = Math.max(0, to - c.width); return { from, to, realFrom: from, realTo: to }; },
    resetData() { st._lastBarRightSideDiffBarCount = st._startLastBarRightSideDiffBarCount = 1; v._older.gen++; c.list = v._pending.slice(); },
  };
  Object.assign(v, { chart: c, _raw: raw.slice(), symbol: 'AAA', tf: cfg.D, chartType: type || 'candle_solid', _older: { gen: 1, more: true }, studies: [], _pending: [], opts: {},
    _updateLegend() {}, _scheduleAuto() {}, _renderOlder() {}, _queueCorner() {}, _fmtDay: String });
  const see = () => c.list[Math.round(c.getVisibleRange().to) - 1].timestamp;
  const req = (cb) => ({ callback(data, more) { c.list = data.concat(c.list); c.more = more; if (cb) cb(); } });
  return { v, c, st, see, req };
}
const K = (l) => l.map((b) => ({ timestamp: b.time * 1000, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }));
const wait = () => new Promise((r) => setTimeout(r, 5));
const all = seq(0, 199 * D, D, (t) => 20 + ((t / D) * 7) % 5);
test('biểu đồ: ghép vào đầu, chỗ đang xem đứng yên, nến đang chạy giữ nguyên, hình vẽ dời chỉ số', async () => {
  const x = view(K(all.slice(100)));
  x.st._lastBarRightSideDiffBarCount = -80; // đang đứng ở nến đầu
  x.v._raw[99] = x.c.list[99] = Object.assign({}, x.c.list[99], { close: 777 });
  x.c.ov = [{ points: [{ timestamp: 1, dataIndex: 5 }, { timestamp: 2 }] }];
  const at = x.see();
  let asked = null;
  x.v.opts.getOlder = async (s, tf, before) => { asked = before; return { bars: all.slice(50), more: true }; };
  x.v._loadOlder(x.req()); await wait();
  assert.strictEqual(asked, 100 * D);
  assert.strictEqual(x.c.list.length, 150); assert.strictEqual(x.v._raw.length, 150);
  assert.strictEqual(x.see(), at); assert.strictEqual(x.c.list[149].close, 777);
  assert.deepStrictEqual(x.c.more, { forward: true, backward: false });
  assert.strictEqual(x.c.ov[0].points[0].dataIndex, 55); assert.ok(!('dataIndex' in x.c.ov[0].points[1]));
});
test('biểu đồ: Heikin Ashi tính lại cả chuỗi, vẫn đứng yên chỗ đang xem kể cả khi đang kéo dở', async () => {
  const x = view(K(all.slice(100)), 'heikin_ashi');
  x.st._startLastBarRightSideDiffBarCount = -30; x.st._lastBarRightSideDiffBarCount = -80;
  const at = x.see();
  x.v.opts.getOlder = async () => ({ bars: all, more: false });
  x.v._loadOlder(x.req(() => { throw new Error('không được gọi lại yêu cầu cũ'); })); await wait();
  assert.strictEqual(x.c.list.length, 200); assert.strictEqual(x.see(), at);
  assert.strictEqual(x.st._startLastBarRightSideDiffBarCount, -30); assert.strictEqual(x.v._canOlder(), false);
});
test('biểu đồ: chưa đứng ở nến đầu thì không tải; hết số thì báo thư viện thôi hỏi; đang phát lại thì không tải', async () => {
  const x = view(K(all.slice(100))); let n = 0;
  x.v.opts.getOlder = async () => { n++; return { bars: all.slice(100), more: false }; };
  x.v._loadOlder(x.req()); await wait();
  assert.strictEqual(n, 0); assert.strictEqual(x.c.more.forward, true);
  x.st._lastBarRightSideDiffBarCount = -80;
  x.v._loadOlder(x.req()); await wait();
  assert.strictEqual(n, 1); assert.strictEqual(x.c.more.forward, false); assert.strictEqual(x.c.list.length, 100);
  x.v._older.more = true; x.v._replay = {};
  x.v._loadOlder(x.req()); await wait();
  assert.strictEqual(n, 1);
});
test('biểu đồ: lỗi mạng giữ yêu cầu, bấm Thử lại thì tải tiếp', async () => {
  const x = view(K(all.slice(100))); let n = 0;
  x.st._lastBarRightSideDiffBarCount = -80;
  x.v.opts.getOlder = async () => { if (!n++) throw new Error('mạng'); return { bars: all, more: false }; };
  x.v._loadOlder(x.req()); await wait();
  assert.strictEqual(x.v._older.err, true); assert.strictEqual(x.c.list.length, 100);
  await x.v._runOlder(); assert.strictEqual(n, 1); // chưa tới lúc tự thử lại
  await x.v._runOlder(true);
  assert.strictEqual(x.c.list.length, 200); assert.strictEqual(x.v._older.err, false);
});
test('biểu đồ: đổi mã trong lúc chờ thì bỏ kết quả của mã cũ', async () => {
  const x = view(K(all.slice(100))); x.st._lastBarRightSideDiffBarCount = -80;
  let done; x.v.opts.getOlder = () => new Promise((r) => { done = r; });
  x.v._loadOlder(x.req()); await wait();
  x.v._older = { gen: 9, more: true };
  done({ bars: all, more: false }); await wait();
  assert.strictEqual(x.c.list.length, 100);
});
test('Đi tới ngày: tải lùi nhiều đoạn tới mốc cần', async () => {
  const x = view(K(all.slice(150)));
  x.v.opts.getOlder = async (s, tf, before) => { const i = before / D; return { bars: all.slice(Math.max(0, i - 30)), more: i > 30 }; };
  const at = x.see();
  await x.v._ensureSince(80 * D * 1000);
  assert.strictEqual(x.v._raw[0].timestamp, 60 * D * 1000); assert.strictEqual(x.see(), at); assert.strictEqual(x.c.list.length, 140);
});
test('_recent: AI Art và cảnh báo chỉ dùng đoạn bằng lúc mở; olderSince chỉ có khi đã kéo', () => {
  const long = seq(T0 - 4000 * D, T0, D), x = view(K(long));
  const r = x.v._recent();
  assert.ok(r.length >= 1095 && r.length <= 1097);
  assert.strictEqual(x.v.olderSince(), T0 - 4000 * D);
  const y = view(K(long.slice(-1095)));
  assert.strictEqual(y.v._recent(), y.v._raw); assert.strictEqual(y.v.olderSince(), undefined);
});

const day = (i, c, x) => Object.assign({ time: T0 + i * D, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1000 }, x || {});
test('nối nguồn cũ: nhân theo tỷ lệ ở các phiên trùng, không có bậc ở chỗ nối, bỏ phiên trước ngày lên sàn', () => {
  const H = VST.ChartHistory, base = [], old = [];
  for (let i = 0; i < 60; i++) base.push(day(i, 20 + i * 0.1));
  for (let i = -100; i < 60; i++) old.push(day(i, (20 + i * 0.1) / 0.735, i < -90 ? { open: 0, high: 0, low: 0, volume: 0 } : null));
  const g = H.splice(base, old, { stock: true });
  assert.strictEqual(g.n, 90); assert.ok(Math.abs(g.ratio - 0.735) < 1e-9); assert.strictEqual(g.est, 0);
  assert.ok(Math.abs(g.bars[89].close - 19.9) < 1e-6); assert.strictEqual(g.bars[90], base[0]);
  for (let i = 1; i < g.bars.length; i++) assert.ok(g.bars[i].time > g.bars[i - 1].time);
});
test('nối nguồn cũ: tỷ lệ loạn, ít phiên trùng, hở quá lâu, không cũ hơn thì giữ nguyên nguồn chính', () => {
  const H = VST.ChartHistory, base = [], old = [];
  for (let i = 0; i < 60; i++) base.push(day(i, 20));
  for (let i = -100; i < 60; i++) old.push(day(i, 20));
  const same = (o) => { const g = H.splice(base, o, { stock: true }); assert.strictEqual(g.bars, base); assert.strictEqual(g.n, 0); assert.ok(g.why); };
  same(old.map((b, i) => day(i - 100, i % 2 ? 20 : 26)));
  same(old.slice(0, 104)); same(old.filter((b) => b.time >= T0 || b.time < T0 - 60 * D)); same(old.slice(100)); same([]);
});
test('đợt chia tách nguồn bỏ sót: điều chỉnh đoạn trước; cú tụt rồi bật lại, phiên đầu, chỉ số thì không đụng', () => {
  const H = VST.ChartHistory, mk = (f) => { const a = []; for (let i = -100; i < 60; i++) a.push(day(i, f(i))); return a; };
  const base = mk(() => 10).slice(100);
  let g = H.splice(base, mk((i) => (i < -50 ? 20 : 10)), { stock: true });
  assert.strictEqual(g.est, 1); assert.ok(Math.abs(g.bars[0].close - 10) < 1e-9); assert.strictEqual(g.bars[0].volume, 2000); assert.strictEqual(g.bars[60].volume, 1000);
  g = H.splice(base, mk((i) => (i < -50 ? 20 : 10)), {}); assert.strictEqual(g.est, 0); assert.strictEqual(g.bars[0].close, 20);
  g = H.splice(base, mk((i) => (i === -50 ? 8 : 10)), { stock: true }); assert.strictEqual(g.est, 0); assert.strictEqual(g.bars[0].close, 10);
  g = H.splice(base, mk((i) => (i < -99 ? 20 : 10)), { stock: true }); assert.strictEqual(g.est, 0);
  g = H.splice(base, mk((i) => (i < 0 ? 20 : 10)), { stock: true }); assert.strictEqual(g.est, 1); assert.ok(Math.abs(g.bars[0].close - 10) < 1e-9); // chia đúng ngày nối
});

(async () => {
  for (const [n, f] of tests) {
    try { await f(); pass++; console.log('  ✓ ' + n); } catch (e) { fail++; console.log('  ✗ ' + n + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
  }
  console.log('\n' + pass + ' đạt, ' + fail + ' hỏng');
  process.exit(fail ? 1 : 0);
})();
