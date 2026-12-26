// Kiểm thử Dòng tiền & đòn bẩy của coin (js/coin-flow.js): node tests/coin-flow.test.js
globalThis.window = globalThis;
const path = require('path'), assert = require('assert');
require(path.join(__dirname, '..', 'js', 'coin-flow.js'));
const V = globalThis.VST, F = V.coinFlow, tests = [], test = (n, f) => tests.push([n, f]), near = (a, b, e) => assert.ok(Math.abs(a - b) < (e || 1e-6), a + ' khác ' + b);
V.DataError = class extends Error {};
const H = 3600000, NOW = Date.UTC(2026, 11, 26, 14, 20);
const liqJson = (l) => ({ code: '0', data: [{ instId: 'BTC-USDT-SWAP', details: l.map((x) => ({ side: x[1], posSide: x[1] === 'buy' ? 'short' : 'long', sz: String(x[2]), bkPx: String(x[3]), ts: String(x[0]) })) }] });

test('thanh lý: bán = long bị quét, giá trị theo cỡ hợp đồng, dòng hỏng bị bỏ', () => {
  const l = F.parseLiq(liqJson([[NOW - H, 'sell', 10, 50000], [NOW, 'buy', 2, 40000], [NOW, 'x', 2, 40000], [NOW, 'buy', '', 40000]]), 'BTC', 0.01);
  assert.deepStrictEqual(l.map((x) => [x.side, x.usd]), [['short', 800], ['long', 5000]]);
});
test('cộng thanh lý theo giờ và theo coin, bỏ lệnh ngoài khoảng', () => {
  const l = F.parseLiq(liqJson([[NOW - 2 * H, 'sell', 10, 50000], [NOW - 60000, 'buy', 10, 50000], [NOW - 5 * H, 'sell', 100, 50000]]), 'BTC', 0.01), r = F.sumLiq(l, NOW, 4);
  assert.strictEqual(r.n, 2); assert.strictEqual(r.total, 10000); assert.strictEqual(r.longPct, 50);
  assert.strictEqual(r.byHour.length, 4); assert.strictEqual(r.byHour[3].short, 5000); assert.strictEqual(r.byHour[1].long, 5000);
  assert.strictEqual(r.bySym[0].total, 10000); assert.strictEqual(F.sumLiq([], NOW, 24).longPct, null);
});
test('quyền chọn: đọc tên hợp đồng, bỏ kỳ đã đáo hạn, tỷ lệ bán / mua và mức thiệt nhất', () => {
  assert.deepStrictEqual(F.parseInstrument('BTC-29JAN27-90000-C'), { exp: Date.UTC(2027, 0, 29, 8), k: 90000, call: true });
  assert.strictEqual(F.parseInstrument('BTC-29XXX27-90000-C'), null);
  const x = (n, oi) => ({ instrument_name: n, open_interest: oi, estimated_delivery_price: 100 });
  const o = F.parseOptions({ result: [x('ETH-25DEC26-100-C', 9), x('ETH-29JAN27-90-P', 5), x('ETH-29JAN27-100-C', 1), x('ETH-29JAN27-100-P', 1), x('ETH-29JAN27-110-C', 5)] }, NOW);
  assert.strictEqual(o.expiries.length, 1); assert.strictEqual(o.ratio, 1); assert.strictEqual(o.expiries[0].pain, 100); assert.strictEqual(o.usd, 1200);
  assert.strictEqual(F.parseOptions({ result: [] }, NOW), null);
  assert.deepStrictEqual(F.strikeBars(o.expiries[0], 100, 2).map((q) => q.k), [90, 110]);
});
test('mức thiệt nhất khớp cách tính tay', () => {
  const s = { 80: { c: 1, p: 10 }, 100: { c: 4, p: 4 }, 130: { c: 12, p: 0 } }, pay = (p) => Object.keys(s).reduce((a, k) => a + s[k].c * Math.max(0, p - k) + s[k].p * Math.max(0, k - p), 0);
  const best = Object.keys(s).map(Number).sort((a, b) => pay(a) - pay(b))[0];
  assert.strictEqual(F.maxPain(s), best);
});
test('biến động kỳ vọng: xếp hạng một năm và biên độ theo căn thời gian', () => {
  const d = F.parseDvol({ result: { data: Array.from({ length: 60 }, (x, i) => [NOW - (59 - i) * 86400000, 0, 0, 0, 40 + i]) } });
  assert.strictEqual(d.now, 99); assert.strictEqual(d.chg30, 30); near(d.rank, 59 / 60 * 100); near(F.move(73, 365 / 100), 7.3); assert.strictEqual(F.parseDvol(null), null);
});
test('stablecoin: bỏ loại không neo USD, thay đổi theo ngày', () => {
  const s = F.parseStable(Array.from({ length: 50 }, (x, i) => ({ date: String(1790000000 + i * 86400), totalCirculatingUSD: { peggedUSD: 100 + i } })), 40);
  assert.strictEqual(s.v.length, 40); assert.deepStrictEqual(F.change(s.v, 7), { abs: 7, pct: (149 / 142 - 1) * 100 }); assert.strictEqual(F.change(s.v, 90), null);
  const l = F.parseStableList({ peggedAssets: [{ symbol: 'EURC', pegType: 'peggedEUR', circulating: { peggedEUR: 9e9 } }, { symbol: 'USDC', name: 'USD Coin', pegType: 'peggedUSD', circulating: { peggedUSD: 5 }, circulatingPrevWeek: { peggedUSD: 4 } }, { symbol: 'USDT', pegType: 'peggedUSD', circulating: { peggedUSD: 9 } }] });
  assert.deepStrictEqual(l.map((x) => x.sym), ['USDT', 'USDC']); assert.strictEqual(l[0].week, null);
});
const days = (n) => Array.from({ length: n }, (x, i) => new Date(Date.UTC(2012, 0, 1 + i)).toISOString().slice(0, 10));
test('các lần giảm hơn một nửa: đỉnh, đáy, số ngày, đợt chưa vượt lại đỉnh', () => {
  const d = days(9), r = F.drawdowns(d, [10, 100, 60, 40, 80, 120, 110, 50, 70], 0.5, '2012-01-01');
  assert.deepStrictEqual(r.map((x) => [x.peak, x.low, x.days, x.open]), [[d[1], d[3], 2, false], [d[5], d[7], 2, true]]); near(r[0].depth, 0.6);
});
test('chu kỳ: giá vốn, thứ hạng, đường 200 tuần, bỏ ngày cuối thiếu số', () => {
  const n = 1600, m = F.parseMetrics({ data: days(n + 1).map((k, i) => ({ time: k + 'T00:00:00Z', PriceUSD: i === n ? null : String(100 + i), CapMVRVCur: i === n ? null : '2', IssTotUSD: '10', FlowInExUSD: '5', FlowOutExUSD: '3' })) });
  const c = F.cycle(m);
  assert.strictEqual(c.day, m.d[n - 1]); assert.strictEqual(c.realized, (100 + n - 1) / 2); near(c.puell, 1); near(c.w200, 100 + n - 1 - 1399 / 2); assert.strictEqual(c.fromTop, 0);
  const f = F.netflow(m, 60); assert.strictEqual(f.s7, 14); assert.strictEqual(f.v.length, 60);
  assert.strictEqual(F.cycle({ d: days(10), price: days(10).map(() => 1), mvrv: days(10).map(() => 1), iss: [], fin: [], fout: [] }), null);
});
test('đếm tới lần giảm nửa phần thưởng', () => {
  const h = F.halving(1049990, NOW); assert.strictEqual(h.left, 10); assert.strictEqual(h.reward, 3.125); assert.strictEqual(h.at, NOW + 6000000);
  assert.strictEqual(F.halving(1050000, NOW).reward, 1.5625); assert.strictEqual(F.halving(1050000, NOW).left, 210000);
});
test('tải thanh lý: lật trang tới đủ khoảng, lần sau chỉ thêm lệnh mới, coin lỗi được nêu tên', async () => {
  const now = Date.now(), all = {}, calls = [];
  F.COINS.forEach((s) => { all[s] = s === 'ADA' ? null : Array.from({ length: 250 }, (x, i) => [now - i * 300000 - 1000, i % 2 ? 'buy' : 'sell', 1, 100]); });
  const get = async (u) => {
    calls.push(u); const q = new URL(u).searchParams;
    if (/instruments/.test(u)) return { data: [{ ctVal: '1', ctMult: '1' }] };
    const l = all[q.get('uly').replace('-USDT', '')]; if (!l) throw new Error('x');
    return liqJson(l.filter((x) => !q.get('after') || x[0] < +q.get('after')).slice(0, 100));
  };
  const s = new V.CoinFlowSource({ get: get, kv: { get: async () => null, set: async () => {} } }), r = await s.liquidations(24, 10);
  const want = all.BTC.filter((x) => x[0] > now - 24 * H).length;
  assert.strictEqual(r.list.filter((x) => x.sym === 'BTC').length, want); assert.deepStrictEqual(r.miss, ['ADA']); assert.ok(r.from <= now - 24 * H + 2000);
  all.BTC.unshift([now + 500, 'sell', 3, 100]); calls.length = 0;
  const r2 = await s.liquidations(24, 10); assert.strictEqual(r2.list.filter((x) => x.sym === 'BTC').length, want + 1); assert.ok(calls.filter((u) => /uly=BTC-/.test(u)).length === 1);
});
test('tải thanh lý: quá nhiều lệnh thì ghi rõ chỉ đủ từ mốc nào', async () => {
  const now = Date.now(), get = async (u) => { const q = new URL(u).searchParams; if (/instruments/.test(u)) return { data: [{ ctVal: '1' }] }; const a = +q.get('after') || now; return liqJson(Array.from({ length: 100 }, (x, i) => [a - 1 - i * 1000, 'sell', 1, 100])); };
  const r = await new V.CoinFlowSource({ get: get, kv: { get: async () => null, set: async () => {} } }).liquidations(24, 2);
  assert.ok(r.from > now - H && r.from < now);
});
test('kho ngày: lỗi mạng thì trả bản cũ và đánh dấu', async () => {
  const old = { at: 1, data: { d: ['x'] } }, s = new V.CoinFlowSource({ get: async () => { throw new Error('net'); }, kv: { get: async () => old, set: async () => {} } });
  assert.deepStrictEqual(await s.metrics(), { at: 1, data: { d: ['x'] }, stale: true });
});
test('hợp đồng vĩnh cửu OKX thay cho Binance: giá đánh dấu, phí, số giờ mỗi lần trả, coin lỗi bị bỏ', async () => {
  const get = async (u) => { if (/ADA/.test(u)) throw new Error('x'); return { data: [/funding/.test(u) ? { fundingRate: '0.0001', fundingTime: '1000000000', nextFundingTime: '1014400000', ts: '1' } : /mark/.test(u) ? { markPx: '50' } : { oiCcy: '7' }] }; };
  const r = await new V.CoinFlowSource({ get: get }).perps(['BTC', 'ADA']);
  assert.deepStrictEqual(Object.keys(r.map), ['BTCUSDT']); assert.strictEqual(r.map.BTCUSDT.hours, 4); assert.strictEqual(r.map.BTCUSDT.mark, 50); assert.strictEqual(r.oi.BTCUSDT.oi, 7);
  await assert.rejects(() => new V.CoinFlowSource({ get: get }).perps(['ADA']));
});
(async () => { let f = 0; for (const [n, t] of tests) { try { await t(); } catch (e) { f++; console.error('✗ ' + n + '\n  ' + (e.stack || e)); } } console.log(f ? f + ' kiểm thử lỗi' : tests.length + ' kiểm thử đạt'); process.exit(f ? 1 : 0); })();
