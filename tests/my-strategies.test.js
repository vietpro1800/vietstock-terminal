// Kiểm thử js/my-strategies.js: tín hiệu khớp Quant, tách mới báo và vẫn báo, mã đang nắm, câu báo.
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'exchanges', 'universe', 'indicators', 'backtest', 'edge', 'formula', 'quant', 'my-strategies'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const M = VST.myStrategies, Q = VST.quant;
let seed = 9; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const mk = (n) => { let p = 20 + rnd() * 30; return Array.from({ length: n }, (_, i) => { const o = p; p = Math.max(5, p * (1 + (rnd() - 0.48) * 0.04)); return { time: 1750000000 + i * 86400, open: o, close: p, high: Math.max(o, p) * 1.01, low: Math.min(o, p) * 0.99, volume: 2e6 }; }); };
const syms = VST.universe.all.filter((s) => VST.universe.info[s].exchange === 'hose').slice(0, 60), bars = {}; syms.forEach((s) => { bars[s] = mk(270); });
const data = { symbols: syms, bars: bars }, index = mk(270), pn = VST.edge.panel(data, () => '', { sessions: 11 });
const conf = (o) => Q.normalizeConfig(Object.assign({ mode: 'formula', code: 'mua = close > ma(close, 20)\nban = close < ma(close, 20)', universe: 'all', capital: 1e8, minValue: 1 }, o));
const one = (c, holds, idx) => M.evaluate([{ id: 1, name: 'A', config: c }], { data: data, index: idx || index, pn: pn, holds: holds || {} })[0];
const s = (l) => l.map((x) => x.s).sort();

// Cùng danh sách mua với Tín hiệu hôm nay của Quant, kể cả khi lọc theo điểm.
const c = conf(), r = one(c), t = Q.todaySignals(Q.defOf(c), Object.assign({ index: index }, data), 5, 1e9);
assert.strictEqual(r.error, ''); assert.deepStrictEqual(s(r.fresh.concat(r.still)), t.buy.slice().sort()); assert.ok(r.still.length > 0 && r.fresh.length > 0);
r.fresh.forEach((x) => { const b = bars[x.s], m = VST.indicators.sma(b.map((y) => y.close), 20), i = b.length - 1; assert.ok(b[i].close > m[i] && !(b[i - 1].close > m[i - 1]), x.s); });
const c2 = conf({ byScore: 1 }), prio = {}, sc = VST.edge.scoreHistory(data, () => '', { from: 0, prio: prio });
const r2 = one(c2), t2 = Q.todaySignals(Q.defOf(c2), Object.assign({ index: index, scores: sc }, data), 5, 1e9); assert.deepStrictEqual(s(r2.fresh.concat(r2.still)), t2.buy.slice().sort());
r2.fresh.concat(r2.still).forEach((x) => assert.ok(x.score >= 80));
// Mã đang nắm báo bán, kể cả ngoài phạm vi; bán khống thì không.
const down = t.sell[0]; assert.deepStrictEqual(s(one(c, { [down]: { side: 1 } }).sell), [down]); assert.deepStrictEqual(one(c, { [down]: { side: -1 } }).sell, []);
assert.deepStrictEqual(s(one(conf({ universe: 'symbol', symbol: syms.find((x) => x !== down) }), { [down]: { side: 1 } }).sell), [down]);
// Bộ lọc thị trường, lỗi cấu hình, thiếu lịch sử.
const fall = index.map((b, i) => Object.assign({}, b, { close: 1000 - i })); assert.strictEqual(one(conf({ marketMa: 50 }), {}, fall).blocked, true); assert.strictEqual(one(conf({ marketMa: 0 }), {}, fall).blocked, false);
assert.ok(/Dòng 1/.test(one({ mode: 'formula', code: 'mua = abc\nban = 1' }).error)); assert.ok(/dài hơn dữ liệu/.test(one(conf({ code: 'mua = close > ma(close, 300)\nban = close < 1' })).error));
// Câu báo: chỉ mã mới và mã đang nắm báo bán.
assert.strictEqual(M.notice([{ name: 'A', fresh: [{ s: 'HPG', score: 88 }, { s: 'FPT', score: null }], still: [], sell: [] }, { name: 'B', fresh: [], still: [{ s: 'X' }], sell: [] }, { name: 'C', blocked: true, fresh: [{ s: 'X' }], still: [], sell: [{ s: 'VNM', score: 50 }] }], '14:16'),
  'Chiến lược đã lưu lúc 14:16: A mới báo mua HPG 88, FPT. C báo bán mã đang nắm VNM 50.');
assert.strictEqual(M.notice([{ name: 'B', fresh: [], still: [{ s: 'X' }], sell: [] }], ''), '');
console.log('đạt');
