// Kiểm thử js/crypto.js: node tests/crypto.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'crypto.js'));
require(path.join(__dirname, '..', 'js', 'heatmap.js'));
const cr = globalThis.VST.crypto;
const hm = globalThis.VST.heatmap;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { ok(a === b, (msg || '') + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, eps, msg) { ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' ≠ ' + b); }

const MARKETS = [
  {
    id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', image: 'https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png',
    current_price: 100000, market_cap: 2e12, market_cap_rank: 1, total_volume: 5e10, high_24h: 101000, low_24h: 98000,
    price_change_percentage_24h: 1.5, circulating_supply: 19800000, max_supply: 21000000, ath: 110000, ath_change_percentage: -9.1,
    sparkline_in_7d: { price: [95000, 97000, 99000, 100000] },
    price_change_percentage_1h_in_currency: 0.2, price_change_percentage_24h_in_currency: 1.6, price_change_percentage_7d_in_currency: 5.2,
  },
  {
    id: 'tether', symbol: 'usdt', name: 'Tether', image: 'javascript:alert(1)', current_price: 1, market_cap: 1.5e11, market_cap_rank: 3,
    total_volume: 8e10, price_change_percentage_24h_in_currency: 0.01, sparkline_in_7d: { price: [] },
  },
  {
    id: 'solana', symbol: 'sol', name: 'Solana', image: 'https://x/sol.png', current_price: 200, market_cap: 1e11, market_cap_rank: 5,
    total_volume: 4e9, price_change_percentage_24h_in_currency: -4, price_change_percentage_1h_in_currency: null,
    price_change_percentage_7d_in_currency: -10,
  },
  {
    id: 'pepe', symbol: 'pepe', name: 'Pepe', image: 'https://x/pepe.png', current_price: 0.00001234, market_cap: 5e9, market_cap_rank: 40,
    total_volume: 1e9, price_change_percentage_24h_in_currency: 12,
  },
  {
    id: 'wrapped-bitcoin', symbol: 'wbtc', name: 'Wrapped Bitcoin', current_price: 99900, market_cap: 1.2e10, market_cap_rank: 15,
    total_volume: 2e8, price_change_percentage_24h_in_currency: 1.5,
  },
  { id: '', symbol: 'bad' },
  null,
];

test('normalizeCoinlore: cùng dạng, id khớp CoinGecko; %  tròn 0 không kèm dấu', function () {
  const rows = cr.normalizeCoinlore({ data: [
    { id: '90', symbol: 'BTC', name: 'Bitcoin', nameid: 'bitcoin', rank: 1, price_usd: '45096.02', percent_change_24h: '0.51', percent_change_1h: '-0.28', percent_change_7d: '1.85', market_cap_usd: '900606025296.84', volume24: 16576599992, csupply: '19970852.00', msupply: '21000000' },
    { id: '1', symbol: 'BNB', name: 'Binance Coin', nameid: 'binance-coin', rank: 2, price_usd: '500', msupply: '' },
    { id: '2', symbol: 'XXX', price_usd: '0' }] });
  eq(rows.length, 2); eq(rows[0].id, 'bitcoin'); eq(rows[0].price, 45096.02); eq(rows[0].chg7d, 1.85); eq(rows[0].maxSupply, 21000000);
  eq(rows[1].id, 'binancecoin'); eq(rows[1].maxSupply, null); eq(rows[1].chg24h, null);
  eq(cr.normalizeCoinlore(null).length, 0);
  const g = cr.parseCoinloreGlobal([{ total_mcap: 1.6e12, total_volume: 6e10, btc_d: '54.84', eth_d: '10.92', mcap_change: '-1.19', coins_count: 15045 }]);
  eq(g.btcDom, 54.84); eq(g.capChg24h, -1.19); eq(cr.parseCoinloreGlobal({}), null);
  eq(cr.fmtPct(0.001), '0,00%'); eq(cr.fmtPct(-0.001), '0,00%'); eq(cr.fmtPct(0.51), '+0,51%');
});

test('normalizeMarkets: đọc trường, ký hiệu viết hoa, bỏ dòng hỏng', function () {
  const rows = cr.normalizeMarkets(MARKETS);
  eq(rows.length, 5, 'số dòng');
  const b = rows[0];
  eq(b.symbol, 'BTC');
  eq(b.rank, 1);
  eq(b.price, 100000);
  eq(b.chg1h, 0.2);
  eq(b.chg24h, 1.6, 'ưu tiên % theo currency');
  eq(b.chg7d, 5.2);
  eq(b.spark.length, 4);
  eq(b.supply, 19800000);
  eq(rows[1].image, '', 'ảnh không phải https bị bỏ');
  eq(rows[2].chg1h, null);
  ok(Array.isArray(cr.normalizeMarkets(null)) && cr.normalizeMarkets(null).length === 0);
});

test('parseGlobal', function () {
  const g = cr.parseGlobal({ data: {
    active_cryptocurrencies: 17000, markets: 1200, total_market_cap: { usd: 3.4e12 }, total_volume: { usd: 1.2e11 },
    market_cap_percentage: { btc: 58.2, eth: 11.4 }, market_cap_change_percentage_24h_usd: -1.25, updated_at: 1700000000,
  } });
  eq(g.cap, 3.4e12); eq(g.vol, 1.2e11); eq(g.btcDom, 58.2); eq(g.ethDom, 11.4); eq(g.capChg24h, -1.25);
  eq(g.coins, 17000); eq(g.markets, 1200); eq(g.time, 1700000000000);
  eq(cr.parseGlobal({}), null);
});

test('parseTrending: giá dạng số hoặc chuỗi "$…"', function () {
  const t = cr.parseTrending({ coins: [
    { item: { id: 'a', symbol: 'aaa', name: 'A', small: 'https://x/a.png', market_cap_rank: 120,
      data: { price: 0.5, price_change_percentage_24h: { usd: 8.5 }, market_cap: '$1,234,567', total_volume: '$12,345' } } },
    { item: { id: 'b', symbol: 'bbb', name: 'B', thumb: 'http://x/b.png', data: { price: '$0.0123' } } },
    { item: {} },
  ] });
  eq(t.length, 2);
  eq(t[0].symbol, 'AAA'); eq(t[0].price, 0.5); eq(t[0].chg24h, 8.5); eq(t[0].cap, 1234567);
  eq(t[1].price, 0.0123); eq(t[1].thumb, '', 'ảnh http bị bỏ');
});

test('fearGreedLabel: theo điểm và theo phân loại của API', function () {
  eq(cr.fearGreedLabel(10).label, 'Sợ hãi tột độ');
  eq(cr.fearGreedLabel(24).level, 'xf');
  eq(cr.fearGreedLabel(25).level, 'f');
  eq(cr.fearGreedLabel(50).label, 'Trung lập');
  eq(cr.fearGreedLabel(70).label, 'Tham lam');
  eq(cr.fearGreedLabel(90).level, 'xg');
  eq(cr.fearGreedLabel(46, 'Fear').label, 'Sợ hãi', 'phân loại API thắng');
  eq(cr.fearGreedLabel(null).level, '');
});

test('parseFearGreed: mới nhất trước, thời gian ms', function () {
  const f = cr.parseFearGreed({ data: [
    { value: '40', value_classification: 'Fear', timestamp: '1700000000' },
    { value: '80', value_classification: 'Extreme Greed', timestamp: '1700086400' },
    { value: 'x', timestamp: '1' },
  ] });
  eq(f.length, 2);
  eq(f[0].value, 80); eq(f[0].level, 'xg'); eq(f[0].time, 1700086400000);
  eq(f[1].label, 'Sợ hãi');
});

test('parseFunding / parseOpenInterest', function () {
  const m = cr.parseFunding([
    { symbol: 'BTCUSDT', markPrice: '100123.5', indexPrice: '100100', lastFundingRate: '0.00010000', nextFundingTime: 1700000000000, time: 1 },
    { symbol: 'ETHUSDT', markPrice: '3500', lastFundingRate: '-0.0002' },
  ]);
  near(m.BTCUSDT.rate, 0.0001); eq(m.BTCUSDT.mark, 100123.5); eq(m.BTCUSDT.nextTime, 1700000000000);
  near(m.ETHUSDT.rate, -0.0002);
  eq(Object.keys(cr.parseFunding(null)).length, 0);
  const oi = cr.parseOpenInterest({ symbol: 'BTCUSDT', openInterest: '80000.5', time: 5 });
  eq(oi.oi, 80000.5);
  eq(cr.parseOpenInterest({}), null);
});

test('binancePair / chartSymbol', function () {
  eq(cr.binancePair('sol'), 'SOLUSDT');
  eq(cr.binancePair('USDT'), null);
  eq(cr.binancePair('USDC'), null);
  eq(cr.binancePair('WBTC'), null);
  eq(cr.binancePair('a b'), null);
  eq(cr.chartSymbol('BTC'), 'BTCUSD');
  eq(cr.chartSymbol('eth'), 'ETHUSD');
  eq(cr.chartSymbol('SOL'), 'SOLUSDT');
  eq(cr.chartSymbol('DAI'), null);
  eq(cr.chartSymbol('FDUSD'), null);
  eq(cr.chartSymbol('HYPE', new Set(['SOLUSDT'])), null, 'cặp chưa thấy trên Binance');
  eq(cr.chartSymbol('SOL', new Set(['SOLUSDT'])), 'SOLUSDT');
});

test('applyTicker: cập nhật giá, % 24h, vốn hóa; bỏ ký hiệu trùng lệch giá', function () {
  const rows = cr.normalizeMarkets(MARKETS);
  const ch = cr.applyTicker(rows, [
    { s: 'BTCUSDT', c: '101000', o: '100000', h: '102000', l: '99000', q: '1000' },
    { s: 'SOLUSDT', c: '199', o: '210' },
    { s: 'PEPEUSDT', c: '1.5', o: '1' },       // lệch quá xa → bỏ
    { s: 'USDTUSDT', c: '1.01', o: '1' },
  ]);
  eq(ch.length, 2);
  const btc = rows[0];
  eq(btc.price, 101000); near(btc.chg24h, 1); near(btc.cap, 2e12 * 1.01, 1); ok(btc.live);
  eq(ch.find((c) => c.id === 'bitcoin').dir, 1);
  eq(ch.find((c) => c.id === 'solana').dir, -1);
  eq(rows[3].price, 0.00001234, 'PEPE giữ nguyên');
  eq(cr.applyTicker(rows, null).length, 0);
  eq(cr.applyTicker(rows, { s: 'BTCUSDT', c: '101000', o: '100000' })[0].dir, 0, 'một tin lẻ');
});

test('movers: bỏ stablecoin, token gói, KL nhỏ', function () {
  const rows = cr.normalizeMarkets(MARKETS);
  const m = cr.movers(rows, 5, 5e8);
  eq(m.up.map((r) => r.symbol).join(','), 'PEPE,BTC');
  eq(m.down.map((r) => r.symbol).join(','), 'SOL');
  eq(cr.movers(rows, 1, 0).up.length, 1);
});

test('heatmapGroups: nhóm theo loại, dùng được với VST.heatmap.layout', function () {
  const rows = cr.normalizeMarkets(MARKETS);
  const g = cr.heatmapGroups(rows, { n: 60 });
  const ids = g.map((x) => x.id).sort().join(',');
  eq(ids, 'btc,l1,meme', 'không có stablecoin / token gói');
  const all = cr.heatmapGroups(rows, { all: true });
  ok(all.some((x) => x.id === 'stable') && all.some((x) => x.id === 'wrapped'));
  eq(cr.heatmapGroups(rows, { n: 1 }).length, 1, 'giới hạn số coin');
  const L = hm.layout(g, 400, 300, { header: 16, gap: 2 });
  eq(L.tiles.length, 3);
  eq(cr.category('XYZ').id, 'other');
  eq(cr.category('doge').name, 'Meme');
});

test('bucket theo kỳ', function () {
  eq(cr.bucket(0, 'chg24h'), 'z');
  eq(cr.bucket(0.5, 'chg24h'), 'u1');
  eq(cr.bucket(3, 'chg24h'), 'u3');
  eq(cr.bucket(-10, 'chg24h'), 'd5');
  eq(cr.bucket(3, 'chg7d'), 'u2');
  eq(cr.bucket(1, 'chg1h'), 'u3');
  eq(cr.bucket(null, 'chg24h'), '');
});

test('filterRows / sortRows / fold', function () {
  const rows = cr.normalizeMarkets(MARKETS);
  eq(cr.fold('Tiền Mã Hóa Đ'), 'tien ma hoa d');
  eq(cr.filterRows(rows, 'sol').length, 1);
  eq(cr.filterRows(rows, 'BIT').length, 2, 'Bitcoin + Wrapped Bitcoin');
  eq(cr.filterRows(rows, '', new Set(['pepe']), true).map((r) => r.id).join(), 'pepe');
  eq(cr.filterRows(rows, '', new Set(), false).length, 5);
  eq(cr.sortRows(rows, 'cap', -1)[0].id, 'bitcoin');
  eq(cr.sortRows(rows, 'chg24h', -1)[0].id, 'pepe');
  const s1h = cr.sortRows(rows, 'chg1h', 1);
  eq(s1h[s1h.length - 1].chg1h, null, 'ô trống xuống cuối');
  eq(cr.sortRows(rows, 'name', 1)[0].name, 'Bitcoin');
});

test('convert', function () {
  const p = { USD: 1, VND: 25000, BTC: 100000, ETH: 4000 };
  eq(cr.convert(2, 'BTC', 'USD', p), 200000);
  eq(cr.convert(1, 'BTC', 'VND', p), 2.5e9);
  eq(cr.convert(1, 'BTC', 'ETH', p), 25);
  eq(cr.convert(1, 'BTC', 'XYZ', p), null);
  eq(cr.convert('abc', 'BTC', 'USD', p), null);
});

test('parseNum: số kiểu Việt Nam', function () {
  eq(cr.parseNum('1.234,5'), 1234.5);
  eq(cr.parseNum('0.125'), 0.125, 'số 0 đứng đầu là số lẻ');
  eq(cr.parseNum('0.5'), 0.5);
  eq(cr.parseNum('26.300'), 26300);
  eq(cr.parseNum('26300'), 26300);
  eq(cr.parseNum('1,5'), 1.5);
  eq(cr.parseNum('1.234.567'), 1234567);
  eq(cr.parseNum(' 25 000 đ'), 25000);
  eq(cr.parseNum('abc'), null);
  eq(cr.parseNum(''), null);
  eq(cr.parseNum('1.2.3,4'), 123.4);
});

test('sparkPath', function () {
  const d = cr.sparkPath([1, 2, 3], 100, 20);
  ok(/^M0 19L50 10L100 1$/.test(d), d);
  eq(cr.sparkPath([1], 100, 20), '');
  eq(cr.sparkPath([], 100, 20), '');
  const long = cr.sparkPath(Array.from({ length: 168 }, (_, i) => i), 100, 20, 30);
  eq((long.match(/[ML]/g) || []).length, 30, 'rút gọn số điểm');
  ok(cr.sparkPath([5, 5, 5], 10, 10).indexOf('NaN') < 0, 'dãy phẳng');
});

test('định dạng số kiểu Việt Nam', function () {
  eq(cr.fmtNum(1234567.891, 2), '1.234.567,89');
  eq(cr.fmtNum(-1234, 0), '-1.234');
  eq(cr.fmtNum(-0.001, 2), '0,00');
  eq(cr.fmtPrice(67123.456), '67.123,46');
  eq(cr.fmtPrice(1.2345), '1,23');
  eq(cr.fmtPrice(0.12345), '0,1235');
  eq(cr.fmtPrice(0.00001234), '0,00001234');
  eq(cr.fmtUsd(2), '$2,00');
  eq(cr.fmtQty(0.01), '0,01');
  eq(cr.fmtQty(1234.5), '1.234,5');
  eq(cr.fmtQty(2), '2');
  eq(cr.fmtQty(0.000123456), '0,000123456');
  eq(cr.fmtBig(3.4e12, 'USD'), '3,40 nghìn tỷ USD');
  eq(cr.fmtBig(1.234e10), '12,34 tỷ');
  eq(cr.fmtBig(4.125e11), '412,5 tỷ');
  eq(cr.fmtBig(9.8e8), '980 triệu');
  eq(cr.fmtBig(5.5e6), '5,5 triệu');
  eq(cr.fmtPct(1.234), '+1,23%');
  eq(cr.fmtPct(-0.5), '-0,50%');
  eq(cr.fmtPct(null), '—');
  eq(cr.fmtVnd(2500000000), '2.500.000.000 đ');
  eq(cr.sign(1), 'up'); eq(cr.sign(-1), 'down'); eq(cr.sign(0), 'ref'); eq(cr.sign(null), '');
});

test('stats: FDV, % cung lưu hành, KL/vốn hóa, vị trí biên 24 giờ, % tới đỉnh', function () {
  const st = cr.stats({ price: 50, high24: 60, low24: 40, ath: 100, supply: 15e6, maxSupply: 21e6, vol: 2e8, cap: 7.5e8 });
  eq(st.fdv, 1.05e9); eq(st.range, 0.5); eq(st.toAth, 100);
  ok(Math.abs(st.supplyPct - 15 / 21) < 1e-12); ok(Math.abs(st.volCap - 0.2 / 0.75) < 1e-12);
  const n = cr.stats({ price: 120, high24: 120, low24: 120, ath: 110, maxSupply: null });
  eq(n.fdv, null); eq(n.supplyPct, null); eq(n.range, null); eq(n.toAth, 0);
  eq(cr.stats({ price: 70, high24: 60, low24: 40 }).range, 1);
  eq(cr.stats(null), null);
});

test('capHistory: vốn hóa theo giờ từ đường giá, canh điểm cuối', function () {
  const rows = [
    { symbol: 'AAA', cap: 100, price: 10, spark: [5, 8, 10] },
    { symbol: 'BBB', cap: 50, price: 2, spark: [1, 2] },
    { symbol: 'CCC', cap: 0, price: 1, spark: [1, 1] },
    { symbol: 'DDD', cap: 10, price: 1, spark: [1] },
  ];
  const h = cr.capHistory(rows, 1e9, 1000);
  eq(h.coins, 2);
  eq(h.values.length, 4);
  // AAA: 10 coin × [5,8,10]; BBB: 25 coin × [1(đầu thiếu → giá đầu),1,2]
  eq(h.values[0], 50 + 25); eq(h.values[1], 80 + 25); eq(h.values[2], 100 + 50); eq(h.values[3], 150);
  eq(h.times[2], 1e9); eq(h.times[0], 1e9 - 2000); eq(h.times[3], 1e9);
  eq(cr.capHistory([], 1), null);
});

test('composition: BTC, ETH, stablecoin, altcoin, phần còn lại = 100', function () {
  const rows = [{ symbol: 'BTC', cap: 500 }, { symbol: 'USDT', cap: 50 }, { symbol: 'SOL', cap: 30 }, { symbol: 'ETH', cap: 100 }];
  const c = cr.composition(rows, { cap: 1000, btcDom: 50, ethDom: 10 });
  eq(c.map((x) => x.id).join(), 'btc,eth,stable,alt,rest');
  near(c[2].pct, 5); near(c[3].pct, 3); near(c[4].pct, 32);
  near(c.reduce((s, x) => s + x.pct, 0), 100);
  eq(cr.composition(rows, null).length, 0);
});

test('breadth và categoryPerf', function () {
  const rows = [
    { symbol: 'SOL', cap: 300, chg24h: 2, chg7d: -4 }, { symbol: 'ADA', cap: 100, chg24h: -2, chg7d: 4 },
    { symbol: 'USDT', cap: 999, chg24h: 0.01 }, { symbol: 'WBTC', cap: 99, chg24h: 3 },
    { symbol: 'DOGE', cap: 50, chg24h: 0 }, { symbol: 'PEPE', cap: 50, chg24h: 10, chg7d: 1 }, { symbol: 'BTC', cap: 1e4, chg24h: 1 },
  ];
  const b = cr.breadth(rows);
  eq(b.total, 5); eq(b.up, 3); eq(b.down, 1); eq(b.flat, 1);
  const cp = cr.categoryPerf(rows);
  eq(cp.map((x) => x.id).join(), 'meme,l1');
  near(cp[1].chg24h, 1); near(cp[1].chg7d, -2); near(cp[0].chg24h, 5); eq(cp[0].n, 2);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
