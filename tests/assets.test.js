// Kiểm thử js/assets.js (ô tìm mã chung của Đồ thị kỹ thuật): node tests/assets.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'config.js'));
require(path.join(__dirname, '..', 'js', 'assets.js'));
const A = globalThis.VST.assets;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { ok(a === b, (msg || '') + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

const isVn = (s) => ['HPG', 'SHB', 'VNINDEX', 'VN30F1M', 'SSI'].indexOf(s) >= 0;

test('chuẩn hóa mã nhập', function () {
  eq(A.canonical('eur/usd', isVn), 'EURUSD');
  eq(A.canonical('BINANCE:SOLUSDT', isVn), 'SOLUSDT');
  eq(A.canonical('sol', isVn), 'SOLUSDT');
  eq(A.canonical('btcusdt', isVn), 'BTCUSD');
  eq(A.canonical('gold', isVn), 'XAUUSD');
  eq(A.canonical('dầu', isVn), 'USOIL');
  eq(A.canonical('shb', isVn), 'SHB', 'mã VN không bị đổi thành coin');
  eq(A.canonical('hpg', isVn), 'HPG');
});

test('tài sản thế giới', function () {
  eq(A.world('USDJPY').type, 'fx');
  eq(A.world('USDJPY').src, 'ecb');
  eq(A.world('EURUSD').src, 'binance');
  eq(A.world('XAUUSD').type, 'commodity');
  eq(A.world('USOIL').src, 'fred');
  eq(A.world('XAUSJC').src, 'sjc');
  eq(A.world('XAGUSD').src, 'ref'); eq(A.canonical('bạc', isVn), 'XAGUSD'); eq(A.canonical('silver', isVn), 'XAGUSD'); eq(A.canonical('XPT/USD', isVn), 'XPTUSD');
  eq(JSON.stringify(A.refSeries([{ date: '2026-12-25', quote: 'XAG', rate: 0.02 }, { date: '2026-12-24', quote: 'XAG', rate: 0.025 }, { date: '2026-12-26', quote: 'XAG', rate: 0.03 }, { date: '2026-12-24', quote: 'XAU', rate: 0.001 }], 'XAG')),
    JSON.stringify([[Date.UTC(2026, 11, 24), 40], [Date.UTC(2026, 11, 25), 50]]), 'bỏ cuối tuần, xếp theo ngày');
  eq(A.canonical('sjc', isVn), 'XAUSJC'); eq(A.canonical('vàng', isVn), 'XAUUSD');
  eq(A.world('SOLUSDT').type, 'crypto');
  eq(A.world('SOLUSDT').pair, 'SOLUSDT');
  eq(A.world('BTCUSD').type, 'crypto');
  eq(A.world('HPG'), null);
  eq(A.world('VNINDEX'), null);
  ok(A.world('USDJPY').news.indexOf('tỷ giá') >= 0, 'từ khóa tin');
});

test('danh mục và tìm kiếm', function () {
  const list = A.catalog({ universe: { all: ['HPG', 'EIB'], info: { HPG: { exchange: 'hose', industry: 'Thép' }, EIB: { exchange: 'hose' } } },
    derivatives: [{ symbol: 'VN30F1M', name: 'HĐTL VN30 tháng gần' }] });
  const syms = list.map((a) => a.symbol);
  eq(new Set(syms).size, syms.length, 'không trùng mã');
  ['VNINDEX', 'VN30F1M', 'HPG', 'EURUSD', 'XAUUSD', 'USOIL', 'BTCUSD'].forEach((s) => ok(syms.indexOf(s) >= 0, 'có ' + s));
  eq(A.search('hpg', list)[0].symbol, 'HPG');
  eq(A.search('eur', list)[0].symbol, 'EURUSD');
  eq(A.search('vàng', list)[0].symbol, 'XAUUSD');
  eq(A.search('yen nhat', list)[0].symbol, 'USDJPY', 'cụm tên nhiều chữ: cặp chính đứng đầu');
  eq(A.search('franc', list)[0].symbol, 'USDCHF', 'cùng điểm: giữ thứ tự danh mục');
  eq(A.search('btc', list)[0].symbol, 'BTCUSD');
  ok(A.search('eur', list, { type: 'crypto' }).every((a) => a.type === 'crypto'), 'lọc theo nhóm');
  ok(A.search('', list).every((a) => a.type !== 'stock'), 'ô trống ở Tất cả không liệt kê cổ phiếu');
  eq(A.search('', list, { popular: { HPG: true } })[0].symbol, 'HPG', 'mã phổ biến lên đầu');
  {
    const st = list.filter((x) => x.type === 'stock').slice(0, 3).map((x) => x.symbol);
    const want = st.slice().reverse(), pop = {}; want.forEach((s, i) => { pop[s] = i + 1; });
    eq(A.search('', list, { popular: pop }).slice(0, want.length).map((x) => x.symbol).join(','), want.join(','), 'ô trống: giữ thứ tự mã phổ biến');
  }
  eq(A.search('zzzzqq', list).length, 0);
});

test('danh sách coin Binance', function () {
  const n = A.setCryptoList(['BTCUSDT', 'PEPEUSDT', 'USDCUSDT', 'ETHBTC', 'BTCUPUSDT']);
  ok(n > A.TOP_COINS.length - 1);
  const syms = A.catalog({}).map((a) => a.symbol);
  ok(syms.indexOf('PEPEUSDT') >= 0, 'thêm coin mới');
  ok(syms.indexOf('USDCUSDT') < 0, 'bỏ stablecoin');
  ok(syms.indexOf('BTCUPUSDT') < 0, 'bỏ token đòn bẩy');
});

test('chuỗi ECB → nến ngày, số lẻ', function () {
  const s = A.ecbSeries({ rates: { '2026-01-02': { JPY: 150 }, '2026-01-05': { JPY: 151 } } }, 'JPY');
  eq(s.length, 2);
  const b = A.closesToBars(s);
  eq(b.length, 2);
  eq(b[1].close, 151);
  eq(b[1].open, 150);
  eq(A.decimalsFor(150), 4);
  eq(A.decimalsFor(65000), 2);
  ok(A.decimalsFor(0.00001) >= 8);
});

console.log((fail ? '✗' : '✓') + ' assets: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
