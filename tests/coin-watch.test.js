// Kiểm thử js/coin-watch.js (báo coin vừa đạt công thức khi web đang mở). Chạy: node tests/coin-watch.test.js
const path = require('path'), assert = require('assert');
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window = globalThis;
['config', 'indicators', 'backtest', 'formula', 'crypto', 'crypto-scan', 'coin-watch'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const W = VST.coinWatch, D = 86400, t0 = Date.parse('2026-12-27T00:00:00Z') / 1000, code = 'loc = close > ma(close, 20) * 1.05';
let now = (t0 + D / 2) * 1000; Date.now = () => now;
const mk = (last, prev, end) => Array.from({ length: 60 }, (_, i) => ({ time: (end || t0) - (59 - i) * D, open: 1, high: 1.3, low: 0.9, close: i === 59 ? last : i === 58 ? prev : 1, volume: 100 }));

// Vừa đạt = hôm nay đạt mà hôm trước chưa; đã đạt từ hôm trước, chưa đạt, hoặc cặp ngừng giao dịch thì không báo.
assert.deepStrictEqual(W.fresh(code, { SOL: mk(1.2, 1), ADA: mk(1.2, 1.2), XRP: mk(1, 1), OLD: mk(1.2, 1, t0 - D), NEW: mk(1.2, 1).slice(-1) }, now), ['SOL']);
// Mỗi coin báo một lần, có trần.
let d = W.diff(['SOL'], { seen: {} }, '19:00'); assert.strictEqual(d.text, 'Coin vừa đạt công thức của bạn lúc 19:00: SOL. Còn có thể mất trước khi ngày của coin chốt lúc 7:00 sáng.');
assert.strictEqual(W.diff(['SOL'], d.st, '19:10').text, ''); assert.ok(/19:20: AVAX\. /.test(W.diff(['SOL', 'AVAX'], d.st, '19:20').text)); assert.deepStrictEqual(W.diff([], d.st, '19:10').st.now, []);
const many = Array.from({ length: 30 }, (_, i) => 'C' + i), c = W.diff(many, { seen: {} }, '08:00'); assert.ok(/C19 \(đã đủ 20 coin/.test(c.text)); assert.strictEqual(W.diff(many, c.st, '08:10').text, '');
// Ghép nến: thay ngày đang chạy và ngày vừa chốt, thêm ngày mới.
const o = mk(1, 1); assert.deepStrictEqual(W.merge(o, [{ time: t0, close: 2 }, { time: t0 + D, close: 3 }]).slice(-3).map((b) => b.close), [1, 2, 3]); assert.strictEqual(W.merge(o, []), o);

// Trạng thái: tắt thì thôi, đổi công thức thì bắt đầu lại, qua ngày mới thì được báo lại.
assert.strictEqual(W.state().on, false); assert.strictEqual(W.due(now), false);
W.set(code, true); assert.ok(W.due(now));
(async function () {
  const calls = []; let price = 1.2; const syms = ['BTC', 'ETH', 'SOL', 'XRP', 'ADA', 'DOT', 'LTC', 'BCH', 'UNI', 'TRX', 'BNB', 'USDT', 'XXX'];
  VST.CryptoSource = function () { this.markets = async () => ({ rows: syms.map((s) => ({ symbol: s.toLowerCase() })) }); };
  VST.WorldSource = function () { this.binance = { bySymbol: {}, getHistory: async function (s, tf) { calls.push(tf.days); if (s === 'XXX') throw new Error('không có'); return mk(s === 'SOL' ? price : 1, 1, Math.floor(now / 1000 / D) * D).slice(tf.days === 3 ? -3 : 0); } }; };
  assert.ok(/SOL\. Còn/.test(await W.scan())); let s = W.state(); assert.strictEqual(s.n, 11); assert.strictEqual(s.of, 12, 'bỏ stablecoin'); assert.strictEqual(s.err, ''); assert.strictEqual(W.due(now + 60000), false); assert.ok(W.due(now + 600000));
  // Lượt sau chỉ tải 3 ngày cuối; coin mất tín hiệu thì ra khỏi danh sách đang đạt nhưng vẫn nhớ đã báo.
  calls.length = 0; now += 600000; price = 1; assert.strictEqual(await W.scan(), ''); assert.strictEqual(calls.filter((x) => x === 3).length, 11); s = W.state(); assert.deepStrictEqual(s.now, []); assert.ok(s.seen.SOL);
  price = 1.2; now += 600000; assert.strictEqual(await W.scan(), '', 'đã báo hôm nay'); W.set(code, false); W.set(code, true); assert.ok(W.state().seen.SOL, 'bật lại vẫn nhớ');
  W.set('loc = close > 0.5', true); assert.deepStrictEqual(W.state().seen, {}); W.set(code, true);
  // Máy ngủ 5 ngày: nến mới không liền với nến cũ thì tải lại đủ.
  now += 5 * D * 1000; calls.length = 0; assert.ok(/SOL/.test(await W.scan())); assert.ok(calls.filter((x) => x === 420).length >= 11);
  // Binance không trả lời: ghi lỗi, không báo.
  VST.WorldSource.prototype = {}; W.set(code, true); const keep = VST.crypto.binancePair; VST.crypto.binancePair = () => null; await assert.rejects(W.scan()); assert.ok(/Chưa tải được/.test(W.state().err)); VST.crypto.binancePair = keep;
  console.log('coin-watch.test.js: đạt');
})().catch((e) => { console.error(e); process.exit(1); });
