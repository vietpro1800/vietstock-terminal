// Kiểm thử js/live-watch.js (báo theo chiến lược đã lưu trong phiên) và một lượt quét với giá giả. Chạy: node tests/live-watch.test.js
const path = require('path'), assert = require('assert');
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis;
['config', 'exchanges', 'universe', 'market-clock', 'indicators', 'backtest', 'daily', 'edge', 'formula', 'quant', 'my-strategies', 'live-watch'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const L = VST.liveWatch, M = VST.myStrategies, T = VST.marketClock.isTradingDay, at = (s) => Date.parse(s + '+07:00');
[['09:19', 0], ['09:20', 1], ['11:29', 1], ['11:30', 0], ['12:59', 0], ['13:00', 1], ['14:29', 1], ['14:30', 0], ['15:10', 0]].forEach((x) => assert.strictEqual(L.open(at('2026-12-28T' + x[0]), T), !!x[1], x[0]));
assert.strictEqual(L.open(at('2026-12-27T10:00'), T), false);

const R = (o) => Object.assign({ id: 'a', name: 'A', error: '', blocked: false, fresh: [], still: [], sell: [] }, o), X = (l) => l.map((s) => ({ s: s, score: 90 }));
let d = L.diff([R({ fresh: X(['HPG', 'FPT']) }), R({ id: 'b', name: 'B', sell: [{ s: 'VNM', score: null }] })], { day: 'x', seen: {} }, '10:12');
assert.strictEqual(d.text, 'Trong phiên lúc 10:12: A báo mua HPG 90, FPT 90. B báo bán mã đang nắm VNM. Tín hiệu có thể mất trước khi đóng cửa.');
// Mỗi mã báo một lần; mã mới thì báo riêng; chiến lược lỗi hoặc đang bị bộ lọc thị trường chặn thì không báo mua.
assert.strictEqual(L.diff([R({ fresh: X(['HPG', 'FPT']) })], d.st, '10:15').text, '');
assert.ok(/A báo mua SSI 90\. Tín hiệu/.test(L.diff([R({ fresh: X(['HPG', 'SSI']) })], d.st, '10:15').text));
assert.strictEqual(L.diff([R({ blocked: true, fresh: X(['SSI']) }), R({ id: 'c', error: 'x', fresh: X(['SSI']) })], d.st, '10:15').text, '');
// Trần số mã mỗi ngày: báo đủ rồi thôi, không báo lại câu "đã đủ".
const many = X(Array.from({ length: 30 }, (_, i) => 'M' + i)), c1 = L.diff([R({ fresh: many })], { seen: {} }, '10:00'); assert.ok(/M19 90 \(đã đủ 20 mã/.test(c1.text)); assert.strictEqual(L.diff([R({ fresh: many })], c1.st, '10:03').text, '');
// Mã đã mất tín hiệu.
assert.strictEqual(L.lost([R({ fresh: X(['HPG']) })], d.st, '14:16'), 'Đã báo mua trong phiên nhưng lúc 14:16 không còn đạt: A: FPT.');
assert.strictEqual(L.lost([R({ fresh: X(['HPG']), still: X(['FPT']) })], d.st, '14:16'), '');

// Cờ báo: bản lưu cũ (không cờ) là báo mỗi ngày; sync giữ cờ.
mem[M.KEY] = JSON.stringify({ a: { name: 'cũ', config: { x: 1 } }, b: { name: 'B', config: {}, day: false, live: true }, c: { name: 'C', config: {}, day: true, live: true } });
assert.deepStrictEqual(M.watchList().map((x) => x.id), ['a', 'c']); assert.deepStrictEqual(M.watchList('live').map((x) => x.id), ['b', 'c']);
M.sync([{ id: 'b', name: 'B2', config: { y: 1 } }]); assert.deepStrictEqual(JSON.parse(mem[M.KEY]), { b: { name: 'B2', config: { y: 1 }, day: false, live: true } });

// Một lượt quét: 30 mã đi ngang, hôm nay 2 mã vượt nền có khối lượng, 1 mã vượt nhưng KL thấp, 1 mã chưa khớp lệnh.
(async function () {
  const now = at('2026-12-28T10:30'), t0 = Math.floor((now + 7 * 3600000) / 86400000) * 86400; Date.now = () => now;
  const syms = VST.universe.all.filter((s) => VST.universe.info[s].exchange === 'hose').slice(0, 30), flat = () => Array.from({ length: 260 }, (_, i) => ({ time: t0 - (260 - i) * 86400, open: 20, high: 20.2, low: 19.8, close: 20 + (i % 2) * 0.1, volume: 1e6 }));
  let loads = 0; const bars = {}; syms.forEach((s) => { bars[s] = flat(); });
  bars[syms[3]][259].close = 22; bars[syms[3]][259].high = 22; // đã báo từ hôm qua, hôm nay chưa khớp lệnh: không được báo lại
  VST.edgeData = { sectorOf: () => '', load: async (o) => { loads++; assert.strictEqual(o.quick, true); return { bars: Object.assign({}, bars), index: flat() }; } };
  const q = {}; syms.forEach((s) => { q[s] = { price: 20.1, change: 0, high: 20.2, low: 20, totalVol: 3e5 }; });
  q[syms[0]] = { price: 21, change: 0.9, high: 21, low: 20.1, totalVol: 1.2e6 }; q[syms[1]] = Object.assign({}, q[syms[0]]); q[syms[2]] = Object.assign({}, q[syms[0]], { totalVol: 2e5 }); q[syms[3]] = { price: 22, change: 0, high: 0, low: 0, totalVol: 0 };
  VST.SsiBoardFeed = { snapshot: async () => q };
  VST.VndirectSource = { patchSsi: (b, x, today) => (x.totalVol > 0 ? b.concat([{ time: today, open: x.price - x.change, high: x.high, low: x.low, close: x.price, volume: x.totalVol }]) : b) };
  VST.MarketSnapshotSource = function () { this.getDay = async () => ({ rows: Object.fromEntries(syms.map((s) => [s, { open: 20.15 }])) }); };
  const cfg = VST.quant.normalizeConfig({ mode: 'formula', code: 'mua = close > highest(ref(high, -1), 20) and volume > 2 * ref(ma(volume, 20), -1) and open == 20.15\nban = close < ma(close, 20)', universe: 'all', capital: 1e8, minValue: 1 });
  mem[M.KEY] = JSON.stringify({ a: { name: 'Vượt nền', config: cfg, live: true } }); delete mem[L.KEY];
  assert.strictEqual(L.due(now), true);
  const t = await L.scan({}); assert.ok(t.indexOf('Trong phiên lúc 10:30: Vượt nền báo mua ') === 0 && t.indexOf(syms[0]) > 0 && t.indexOf(syms[1]) > 0 && t.indexOf(syms[2]) < 0 && t.indexOf(syms[3]) < 0, t);
  assert.strictEqual(L.due(now + 60000), false); assert.strictEqual(L.due(now + 180000), true);
  // Lượt sau: không tải lại nến đã chốt, chỉ báo mã mới.
  q[syms[2]].totalVol = 1.5e6; const t2 = await L.scan({}); assert.ok(t2.indexOf(syms[2]) > 0 && t2.indexOf(syms[0]) < 0, t2); assert.strictEqual(loads, 1);
  // Tin SSI im lặng: lấy giá cả sàn của VNDirect thay thế.
  const row = (c, v) => ({ open: 20.15, close: c, ref: 20.1, high: c, low: 20, vol: v, exchange: 'hose' }); assert.strictEqual(L.quoteOf({ close: 20, ref: 20, vol: 0 }), null);
  VST.SsiBoardFeed.snapshot = async () => ({}); VST.MarketSnapshotSource = function () { this.getDay = async () => ({ rows: Object.fromEntries(syms.map((s, i) => [s, i === 5 ? row(21, 1.4e6) : row(20.1, 3e5)])) }); };
  const t3 = await L.scan({}); assert.ok(t3.indexOf(syms[5]) > 0 && t3.indexOf(syms[6]) < 0, t3);
  // Mất cả hai nguồn: ghi lỗi, không báo gì.
  VST.MarketSnapshotSource = function () { this.getDay = async () => { throw new Error('x'); }; }; VST.VndirectSource.patchSsi = () => null; await assert.rejects(L.scan({})); assert.ok(/Chưa lấy được giá/.test(L.state().err)); assert.strictEqual(Object.keys(L.state().seen).length, 4);
  console.log('đạt');
})();
