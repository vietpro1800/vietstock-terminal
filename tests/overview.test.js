// Kiểm thử js/overview.js (trang Tổng quan) và js/palette.js (ô tìm nhanh): node tests/overview.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'overview.js'));
require(path.join(__dirname, '..', 'js', 'palette.js'));
require(path.join(__dirname, '..', 'js', 'data.js'));
const ov = globalThis.VST.overview;
const pl = globalThis.VST.palette;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
const near = (a, b, msg) => { if (Math.abs(a - b) > 1e-9) throw new Error((msg || '') + ' mong đợi ' + b + ', nhận ' + a); };
const bars = (closes) => closes.map((c, i) => ({ time: 1700000000 + i * 86400, open: c, high: c, low: c, close: c, volume: 1 }));

test('quote: giá cuối, thay đổi và % so với phiên trước', function () {
  const q = ov.quote(bars([20, 21]));
  eq(q.price, 21); eq(q.prev, 20); eq(q.chg, 1); near(q.pct, 0.05);
  eq(ov.quote(bars([20])).pct, null, '1 phiên: chưa có %');
  eq(ov.quote([]), null);
});

test('withLive: giá realtime ghi đè, tham chiếu = giá − thay đổi', function () {
  const q = ov.withLive(ov.quote(bars([20, 21])), { price: 22, change: 0.5 });
  eq(q.price, 22); eq(q.prev, 21.5); near(q.pct, 0.5 / 21.5); eq(q.live, true);
  eq(ov.withLive(ov.quote(bars([20, 21])), { price: 0 }).price, 21, 'giá 0 bỏ qua');
});

test('movers + breadth: top tăng/giảm đúng thứ tự, đếm tăng/giảm/đứng', function () {
  const rows = [['AAA', [10, 11]], ['BBB', [10, 9]], ['CCC', [10, 10]], ['DDD', [10, 12]], ['EEE', [10, 8]], ['FFF', [10]]]
    .map((x) => ({ symbol: x[0], q: ov.quote(bars(x[1])) }));
  const m = ov.movers(rows, 2);
  eq(m.gainers.map((r) => r.symbol).join(), 'DDD,AAA');
  eq(m.losers.map((r) => r.symbol).join(), 'EEE,BBB');
  const b = ov.breadth(rows);
  eq([b.up, b.down, b.flat, b.total].join(), '2,2,1,5');
});

test('spark: đường nằm trong khung, điểm cuối ở cực phải', function () {
  const s = ov.spark([1, 3, 2, 5], 100, 30);
  eq(s.last.x, 100);
  eq(s.last.y, 2, 'giá cao nhất ở mép trên (trừ lề)');
  if (!/^M0,/.test(s.line) || !/Z$/.test(s.area)) throw new Error('đường SVG sai: ' + s.line);
  eq(ov.spark([5], 100, 30), null);
  if (!ov.spark([4, 4, 4], 100, 30)) throw new Error('giá đi ngang vẫn vẽ được');
});

test('session + greeting: giờ giao dịch HOSE theo giờ VN', function () {
  const vn = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h - 7, mi || 0); // 2026-12-07 là thứ Hai
  eq(ov.session(vn(2026, 12, 7, 8, 30)).id, 'pre');
  eq(ov.session(vn(2026, 12, 7, 9, 5)).id, 'ato');
  eq(ov.session(vn(2026, 12, 7, 10)).live, true);
  eq(ov.session(vn(2026, 12, 7, 12)).id, 'lunch');
  eq(ov.session(vn(2026, 12, 7, 14, 40)).id, 'atc');
  eq(ov.session(vn(2026, 12, 7, 14, 50)).label, 'Giao dịch thỏa thuận');
  eq(ov.session(vn(2026, 12, 7, 14, 50)).live, false);
  eq(ov.session(vn(2026, 12, 7, 15)).label, 'Đã đóng cửa');
  eq(ov.session(vn(2026, 12, 6, 10)).id, 'closed', 'Chủ nhật');
  eq(ov.greeting(vn(2026, 12, 7, 8)), 'Chào buổi sáng');
  eq(ov.greeting(vn(2026, 12, 7, 20)), 'Chào buổi tối');
});

const PAGES = [{ id: 'dashboard', label: 'Đồ thị kỹ thuật', desc: 'Biểu đồ nến, chỉ báo' }, { id: 'backtest', label: 'Backtest', desc: 'Thử chiến lược' },
  { id: 'signals', label: 'Cảnh báo', desc: 'Tín hiệu mua bán' }, { id: 'priceboard', label: 'Bảng giá' }];
const SRC = { pages: PAGES, symbols: ['HPG', 'HPX', 'HAG', 'FPT', 'HP'], derivatives: ['VN30F1M'] };

test('palette: ô trống = danh sách trang', function () {
  eq(pl.search('', SRC).map((x) => x.id).join(), 'dashboard,backtest,signals,priceboard');
});

test('palette: gõ mã → Đồ thị + Phân tích, mã khớp đúng lên đầu', function () {
  const r = pl.search('hp', SRC);
  eq(r[0].id, 'HP', 'khớp đúng');
  eq(r[0].url, 'dashboard.html?symbol=HP');
  eq(r[1].url, 'dashboard.html?symbol=HP&tab=analysis');
  eq(r.filter((x) => x.kind === 'symbol').map((x) => x.id).join(), 'HP,HP,HPG,HPX');
  eq(pl.search('vn30f', SRC)[0].id, 'VN30F1M', 'phái sinh');
});

test('palette: mã thị trường khác (src.world) xếp sau mã Việt Nam, mở Đồ thị kỹ thuật', function () {
  const world = (q) => (/^aa|appl/i.test(q) ? [{ symbol: 'AAPL', name: 'Apple Inc.' }] : /^hp/i.test(q) ? [{ symbol: 'HPQ', name: 'HP Inc.' }, { symbol: 'HPE', name: 'HPE' }, { symbol: 'HPW', name: 'W' }] : []);
  const src = Object.assign({}, SRC, { world: world });
  const a = pl.search('apple', src);
  eq(a[0].id, 'AAPL'); eq(a[0].url, 'dashboard.html?symbol=AAPL'); eq(a[0].hint, 'Apple Inc.');
  const h = pl.search('hp', src).filter((x) => x.kind === 'symbol').map((x) => x.id);
  eq(h.indexOf('HPQ') > h.indexOf('HPG'), true, 'mã Việt Nam trước');
  eq(h.indexOf('HPW'), -1, 'đã có mã Việt Nam thì thêm tối đa 2 mã khác');
  eq(pl.search('a', src).filter((x) => x.id === 'AAPL').length, 0, 'dưới 2 ký tự');
});

test('palette: mã phổ biến lên trước mã ít giao dịch', function () {
  const r = VST.palette.search('hp', { pages: [], symbols: ['HPA', 'HPB', 'HPG', 'HPX'], popular: ['HPG'] });
  eq(r[0].id, 'HPG');
  eq(r[2].id, 'HPA');
});

test('palette: gõ chữ không dấu tìm trang', function () {
  eq(pl.search('canh bao', SRC)[0].id, 'signals');
  eq(pl.search('do thi', SRC)[0].id, 'dashboard');
  eq(pl.search('mua ban', SRC)[0].id, 'signals', 'tìm theo mô tả');
  eq(pl.search('BACK', SRC)[0].id, 'backtest');
  eq(pl.search('zzzz', SRC).length, 0);
});

test('palette: lệnh có nhãn khớp đầu đứng trước trang chỉ khớp mô tả', function () {
  const src = { pages: [{ id: 'quant', label: 'Quant', desc: 'Backtest, cảnh báo giá' }, { id: 'signals', label: 'Cảnh báo', desc: 'Tín hiệu' }],
    commands: [{ id: 'alerts', label: 'Cảnh báo giá', words: 'alert' }, { id: 'theme', label: 'Đổi giao diện', words: 'canh bao sang toi' }] };
  eq(pl.search('canh bao gia', src).map((x) => x.id).join(), 'alerts,quant');
  eq(pl.search('canh bao', src).map((x) => x.id).join(), 'signals,alerts,quant,theme', 'trang khớp nhãn vẫn đứng đầu');
  eq(pl.search('>doi', src)[0].id, 'theme');
});

test('palette: từ hay gõ ngoài nhãn (tin tức, bitcoin, cw, giải đấu)', function () {
  const pages = [{ id: 'reader', label: 'Đọc báo', desc: 'Tin tài chính' }, { id: 'crypto', label: 'Crypto', desc: 'Tiền mã hóa' },
    { id: 'warrants', label: 'Chứng quyền & Phái sinh' }, { id: 'paper', label: 'Danh mục giả lập' }, { id: 'quant', label: 'Quant', desc: 'Backtest' }];
  const top = (q) => pl.search(q, { pages: pages })[0];
  eq(top('tin tuc').id, 'reader'); eq(top('bitcoin').id, 'crypto'); eq(top('giải đấu').id, 'paper'); eq(top('mua gi').id, 'quant');
  eq(pl.search('cw', { pages: pages, symbols: [] })[0].id, 'warrants');
});

// ---------- Tổng quan một mã ----------
const DAY = 86400;
// Nến ngày liên tục (cả cuối tuần, cho dễ tính), phiên cuối = 2026-12-04 (giờ VN).
const T_END = Date.UTC(2026, 11, 4) / 1000 - 7 * 3600;
const daily = (closes) => closes.map((c, i) => ({ time: T_END - (closes.length - 1 - i) * DAY, open: c, high: c + 1, low: c - 1, close: c, volume: 100 + i }));

test('periodStart: YTD = 0 giờ 1/1 giờ VN, kỳ khác lùi theo số ngày', function () {
  eq(ov.periodStart('ytd', T_END), Date.UTC(2026, 0, 1) / 1000 - 7 * 3600);
  eq(ov.periodStart('1m', T_END), T_END - 30 * DAY);
  eq(ov.periodStart('xx', T_END), null);
});

test('perf: so với giá đóng cửa phiên cuối trước mốc; thiếu dữ liệu → null; giá realtime thay giá cuối', function () {
  const closes = [];
  for (let i = 0; i < 400; i++) closes.push(10 + i * 0.01);
  const b = daily(closes);
  const p = ov.perf(b);
  const m1 = p.find((x) => x.key === '1m');
  near(m1.pct, closes[399] / closes[399 - 31] - 1, '1 tháng');
  eq(p.find((x) => x.key === '5y').pct, null, '5 năm thiếu dữ liệu');
  const ytdBase = b.filter((x) => x.time < ov.periodStart('ytd', T_END)).pop().close;
  near(p.find((x) => x.key === 'ytd').pct, closes[399] / ytdBase - 1, 'YTD');
  near(ov.perf(b, 20).find((x) => x.key === '1w').pct, 20 / closes[399 - 8] - 1, 'giá realtime');
  eq(ov.perf([]).length, ov.PERIODS.length);
});

test('periodBars: gồm phiên gốc trước mốc tới phiên cuối', function () {
  const b = daily(new Array(100).fill(0).map((_, i) => 10 + i));
  const s = ov.periodBars(b, '1m');
  eq(s[s.length - 1].time, T_END);
  eq(s[0].time, T_END - 31 * DAY);
  eq(ov.periodBars(b, '5y').length, 100, 'kỳ dài hơn dữ liệu → toàn bộ');
});

test('range52 + volume: cao/thấp, vị trí giá, KL so với TB', function () {
  const b = daily([10, 12, 11, 15, 13]);
  const r = ov.range52(b);
  eq(r.hi, 16); eq(r.lo, 9); near(r.pos, (13 - 9) / 7); near(r.fromHigh, 13 / 16 - 1);
  eq(ov.range52(b, 20).hi, 20, 'giá realtime vượt đỉnh');
  const v = ov.volume(b, 2);
  eq(v.vol, 104); eq(v.avg, 102.5); near(v.ratio, 104 / 102.5);
  eq(ov.volume(b, 2, 205).ratio, 2, 'KL realtime');
});

test('foreignRoom: room còn lại, % đã dùng, tỷ lệ sở hữu theo số CP lưu hành', function () {
  const rows = [{ time: 1, totalRoom: 490, currentRoom: 300 }, { time: 2, net: 5 }];
  const r = ov.foreignRoom(rows, 1000);
  eq(r.time, 1); eq(r.left, 300); eq(Math.round(r.usedPct * 10), 388); eq(r.own, 19); eq(r.limit, 49);
  eq(ov.foreignRoom(rows, null).own, null, 'không có số CP thì không tính sở hữu');
  eq(ov.foreignRoom(rows, 100).own, null, 'số CP nhỏ hơn room là số cũ: bỏ');
  eq(ov.foreignRoom([{ time: 1, net: 1 }], 1000), null);
  eq(ov.foreignRoom([{ time: 1, totalRoom: 100, currentRoom: 0 }], 1000).usedPct, 100, 'hết room');
});

test('foreign: tổng 5/20 phiên, chuỗi mua/bán ròng liên tiếp', function () {
  const rows = [5, -1, 2, 3, 4].map((n, i) => ({ time: i, net: n }));
  const f = ov.foreign(rows);
  eq(f.sum5, 13); eq(f.sum20, 13); eq(f.streak, 3); eq(f.last.net, 4);
  eq(ov.foreign([{ net: -1 }, { net: -2 }]).streak, -2);
  eq(ov.foreign([]), null);
});

test('fundamentals: EPS/BVPS suy từ P/E, P/B; vốn hóa = số CP × giá', function () {
  const f = ov.fundamentals({ roe: 0.2, shares: 1e9, period: '2026Q3', dividendYield: 0 }, { pe: 10, pb: 2, source: 'VNDirect' }, 25);
  eq(f.eps, 2500); eq(f.bvps, 12500); eq(f.epsEstimated, true); eq(f.mcap, 25e12); eq(f.roe, 0.2); eq(f.dividendYield, 0);
  const g = ov.fundamentals(null, { pe: 8, pb: null, eps: 3000 }, 25);
  eq(g.eps, 3000); eq(g.epsEstimated, false); eq(g.bvps, null); eq(g.mcap, null);
  eq(ov.fundamentals(null, { pe: -5 }, 25).pe, null, 'P/E âm (lỗ) không hiện');
});

test('FundamentalSource: đọc P/E, P/B từ VNDirect và TCBS', function () {
  const FS = globalThis.VST.FundamentalSource;
  const v = FS.parseVnd({ data: [{ itemCode: 51006, value: 12.5, reportDate: '2026-12-04' }, { itemCode: '51012', value: '1.9', reportDate: '2026-12-05' }] });
  eq(v.pe, 12.5); eq(v.pb, 1.9); eq(v.date, '2026-12-05');
  eq(FS.parseVnd({ data: [{ itemName: 'P/E', value: 7 }] }).pe, 7, 'theo tên chỉ tiêu');
  eq(FS.parseVnd({ data: [] }), null);
  const t = FS.parseTcbs([{ year: 2026, quarter: 3, priceToEarning: 9.1, priceToBook: 1.2, earningPerShare: 2800, bookValuePerShare: 21000 }]);
  eq(t.pe, 9.1); eq(t.eps, 2800); eq(t.date, '2026 Q3');
  eq(FS.parseTcbs([]), null);
});

test('flow: mua/bán chủ động, lệnh lớn và siêu lớn tách theo giá trị 1 lần khớp', function () {
  const cfg = { big: 500e6, huge: 2e9 };
  const f = ov.flow([
    { price: 50, vol: 1000, side: 'M' },        // 50 triệu: chỉ tính chủ động
    { price: 50, vol: 20000, side: 'B' },       // 1 tỷ: lệnh lớn bán
    { price: 50, vol: 50000, side: 'M' },       // 2,5 tỷ: siêu lớn mua
    { price: 50, vol: 10000, side: 'M' },       // 500 triệu: đúng ngưỡng lớn
    { price: 50, vol: 999, side: 'X' },         // không rõ phía: bỏ
    { price: 0, vol: 1000, side: 'M' },         // giá 0: bỏ
  ], cfg);
  eq(f.active.count, 4); near(f.active.buy, 50e6 + 2.5e9 + 500e6); near(f.active.sell, 1e9);
  near(f.big.buy, 500e6); near(f.big.sell, 1e9); near(f.big.net, -500e6); near(f.big.buyPct, 1 / 3);
  near(f.huge.buy, 2.5e9); eq(f.huge.sell, 0); eq(f.huge.buyPct, 1);
  eq(ov.flow([], cfg).big.buyPct, null, 'chưa có lệnh');
});

test('SsiBoardFeed.inferSide: suy mua/bán chủ động (Lee–Ready) vì trường 66 của SSI luôn là "s"', function () {
  const inf = globalThis.VST.SsiBoardFeed.inferSide;
  const q = (o) => Object.assign({ price: 26.55, vol: 100, totalVol: 1000, bids: [{ price: 26.55 }], asks: [{ price: 26.6 }], side: '' }, o);
  const p0 = q({});
  eq(inf(null, p0), '', 'tin đầu tiên');
  eq(inf(p0, q({ price: 26.6, totalVol: 2000 })), 'M', 'khớp ở giá bán tốt nhất');
  eq(inf(p0, q({ price: 26.55, totalVol: 2000 })), 'B', 'khớp ở giá mua tốt nhất');
  const mid = q({ bids: [{ price: 26.5 }], asks: [{ price: 26.7 }], side: 'B' });
  eq(inf(mid, q({ price: 26.6, totalVol: 2000 })), 'M', 'giữa 2 giá, cao hơn giá khớp trước');
  eq(inf(mid, q({ price: 26.55, totalVol: 2000 })), 'B', 'giữa 2 giá, bằng giá khớp trước → giữ phía trước');
  eq(inf(Object.assign({}, p0, { side: 'M' }), q({ totalVol: 1000 })), 'M', 'không có khớp mới → giữ phía');
  const parsed = globalThis.VST.parseSsiQuote('hose|S#MBB|26550|1000|26500|2000|26450|3000' + '|'.repeat(15) + '26600|500|26650|700|26700|900' +
    '|'.repeat(15) + '26600|1000' + '|'.repeat(9) + '50|0.19|11774300' + '|'.repeat(11) + '0|s');
  eq(parsed.side, '', 'không đọc trường 66');
});

test('sessionPos / sessionBars: trục phiên bỏ nghỉ trưa, chỉ nến trong giờ giao dịch của ngày', function () {
  const at = (d, h, m) => Date.UTC(2026, 11, d, h - 7, m) / 1000; // giờ VN
  eq(ov.sessionPos(at(7, 9, 0)), 0); eq(ov.sessionPos(at(7, 14, 45)), 1);
  near(ov.sessionPos(at(7, 11, 30)), 150 / 255); near(ov.sessionPos(at(7, 12, 15)), 150 / 255, 'nghỉ trưa');
  near(ov.sessionPos(at(7, 13, 0)), 150 / 255); near(ov.sessionPos(at(7, 10, 30)), 90 / 255);
  eq(ov.sessionPos(at(7, 8, 30)), 0); eq(ov.sessionPos(at(7, 15, 10)), 1);
  const b = (t) => ({ time: t, close: 1 });
  const list = ov.sessionBars([b(at(5, 14, 0)), b(at(7, 8, 50)), b(at(7, 9, 15)), b(at(7, 13, 5)), b(at(7, 14, 45)), b(at(7, 15, 0))], at(7, 14, 45));
  eq(list.length, 3);
});

test('parseSsiQuote: khối ngoại cộng dồn từ trường 48–51 (bản ghi SSI thật của FPT)', function () {
  const raw = 'MAIN|S#FPT|76300|20900|76200|142100|76100|212900' + '|'.repeat(15) + '76400|62600|76500|75200|76600|142500' +
    '|'.repeat(15) + '76300|100|77200|hose|76200|76679.46|81843|6269498100|1375466|105425698200|300|0.39|3735300|286420800000' +
    '|'.repeat(10) + '276457577|s';
  const q = globalThis.VST.parseSsiQuote(raw);
  eq(q.totalVol, 3735300);
  eq(q.foreign.buyVol, 81843); eq(q.foreign.buyVal, 6269498100); eq(q.foreign.sellVol, 1375466); eq(q.foreign.sellVal, 105425698200);
  eq(globalThis.VST.parseSsiQuote('hose|S#AAA|1|2').foreign, null, 'tin ngắn → không có khối ngoại');
});

test('TradeHistorySource.parse: lệnh khớp TCBS → giây Unix theo ngày VN, nghìn đồng, M/B, cũ → mới', function () {
  const parse = globalThis.VST.TradeHistorySource.parse;
  const now = Date.UTC(2026, 11, 7, 7, 0) / 1000; // 14:00 giờ VN
  const at = (h, m, sec) => Date.UTC(2026, 11, 7, h - 7, m, sec) / 1000;
  const t = parse([
    { p: 26600, v: 1000, a: 'BU', t: '13:59:58' },
    { p: 26550, v: 500, a: 'SD', t: '13:59:58' },
    { p: 26500, v: 0, a: 'SD', t: '13:59:00' },
    { p: 26500, v: 3000, a: '', t: '09:14:59' },
    { p: 26.5, v: 200, a: 'BU', t: 'x' },
  ], now);
  eq(t.length, 3);
  eq(t[0].time, at(9, 14, 59)); eq(t[0].side, ''); eq(t[0].price, 26.5);
  eq(t[1].side, 'B'); eq(t[1].price, 26.55, 'cùng giây giữ thứ tự cũ → mới');
  eq(t[2].side, 'M'); eq(t[2].time, at(13, 59, 58)); eq(t[2].vol, 1000);
});

test('barTrades: ước tính phía từ nến phút (tick rule), est không tính lệnh lớn/siêu lớn', function () {
  const b = (t, close, volume) => ({ time: t, open: close, close: close, volume: volume });
  const tr = ov.barTrades([b(60, 10.1, 100000), b(120, 10.1, 50000), b(180, 10, 300000), b(240, 10, 0), b(300, 10.2, 1000)], 10);
  eq(tr.map((x) => x.side).join(''), 'MMBM', 'bằng giá giữ phía trước, nến KL 0 bỏ');
  eq(tr.every((x) => x.est), true);
  const f = ov.flow(tr, { big: 1e8, huge: 1e9 });
  near(f.active.buy, 10.1 * 1000 * 150000 + 10.2 * 1000 * 1000); near(f.active.sell, 10 * 1000 * 300000);
  eq(f.big.count + f.huge.count, 0, 'nến phút không phải 1 lệnh');
  eq(ov.barTrades([b(60, 10, 100)], 0).length, 0, 'không có ref, đóng = mở → chưa biết phía');
});

test('mergeFlow: nền đến mốc until + realtime sau mốc, không đếm trùng', function () {
  const T = (time, side) => ({ time: time, price: 10, vol: 100, side: side || 'M' });
  const ticks = { kind: 'ticks', trades: [T(100), T(200), T(300)], until: 250 };
  eq(ov.mergeFlow(ticks, [T(240, 'B'), T(260, 'B')]).map((x) => x.time).join(), '100,200,260');
  const bars = { kind: 'bars', trades: [T(60), T(120), T(180)], until: 200 };
  eq(ov.mergeFlow(bars, [T(200, 'B'), T(230, 'B')]).map((x) => x.time).join(), '60,120,200,230', 'phút 180 chưa trọn trước mốc 200 → bỏ; realtime từ phút 180');
  eq(ov.mergeFlow(null, [T(5)]).length, 1);
  eq(ov.mergeFlow({ kind: 'bars', trades: [T(60)], until: Infinity }, []).length, 1, 'chưa có realtime → toàn bộ nền');
});

test('foreignDays: phiên thiếu số liệu, phiên hôm nay từ realtime thay dòng cùng ngày', function () {
  const day = (d) => Date.UTC(2026, 11, d) / 1000 - 7 * 3600; // 0h giờ VN
  const rows = [{ time: day(2), net: 5 }, { time: day(3), net: -3 }];
  const bars = [1, 2, 3, 4, 7].map((d) => ({ time: day(d) + 3600 }));
  const live = { buyVal: 10e9, sellVal: 4e9, buyVol: 100, sellVol: 40 };
  const out = ov.foreignDays(rows, bars, live, 20);
  eq(out.map((r) => ov.dateKey(r.time)).join(), '2026-12-02,2026-12-03,2026-12-04,2026-12-07');
  eq(out[2].missing, true, '04/12 kho không ghi'); eq(out[2].net, null);
  eq(out[3].live, true); eq(out[3].net, 6e9);
  const s = ov.foreign(out);
  eq(s.last.live, true); eq(s.sum5, 5 - 3 + 6e9, 'phiên thiếu không tính');
  eq(ov.foreignDays(rows, bars, null).length, 3, 'không có realtime → không có phiên hôm nay');
  eq(ov.foreignDays(rows, bars, { buyVal: 0, sellVal: 0 }).length, 3, 'realtime chưa có giao dịch khối ngoại');
  eq(ov.foreignDays(rows, bars, live, 2).length, 2, 'giới hạn n phiên');
  eq(ov.foreignDays([], bars, live).length, 1, 'chưa có lịch sử vẫn có phiên hôm nay');
});

test('tape: khớp lệnh từ đầu phiên + realtime, mới nhất trước, giới hạn số dòng', function () {
  const T = (time, est) => ({ time: time, price: 10, vol: 100, side: 'M', est: est });
  const base = { kind: 'bars', trades: [T(60, true), T(120, true)], until: 200 };
  eq(ov.tape(base, [T(200), T(230)]).map((x) => x.time).join(), '230,200,120,60');
  eq(ov.tape(base, [T(200), T(230)], 2).map((x) => x.time).join(), '230,200');
  eq(ov.tape(null, [T(5), T(6)]).map((x) => x.time).join(), '6,5');
});

test('TradeHistorySource.parseProxy: [[giây, giá, KL, M/B]] của máy chủ trung gian → lệnh khớp cũ → mới', function () {
  const parse = globalThis.VST.TradeHistorySource.parseProxy;
  const t = parse({ source: 'vietcap', trades: [[1796612400, 26.6, 1000, 'M'], [1796612399, 26550, 500, 'B'], [1796612401, 26.6, 0, 'M'], [5, 1, 1, 'M'], [1796612402, 26.5, 300, 'X']] });
  eq(t.length, 3);
  eq(t[0].time, 1796612399); eq(t[0].price, 26.55, 'giá theo đồng → nghìn đồng'); eq(t[0].side, 'B');
  eq(t[2].side, '', 'phía lạ → không rõ');
  let threw = false; try { parse({}); } catch (e) { threw = true; } eq(threw, true, 'sai định dạng → lỗi');
});

test('fillTicks: lịch sử chưa phủ đầu phiên → thêm ước tính từ nến phút trước lệnh đầu tiên', function () {
  const B = (t, c) => ({ time: t, open: c, high: c, low: c, close: c, volume: 1000 });
  const bars = [B(0, 10), B(60, 11), B(120, 10.5), B(180, 10.6)];
  const ticks = [{ time: 150, price: 10.5, vol: 100, side: 'B' }, { time: 190, price: 10.6, vol: 50, side: 'M' }];
  const f = ov.fillTicks(ticks, bars, 9.9);
  eq(f.trades.map((x) => x.time + (x.est ? 'e' : '')).join(), '0e,60e,150,190', 'chỉ phút trọn trước phút của lệnh đầu tiên (120)');
  eq(f.from, 150);
  eq(ov.fillTicks([{ time: 30, price: 10, vol: 1, side: 'M' }], bars, 9.9).from, null, 'đủ từ đầu phiên → không thêm');
  eq(ov.fillTicks([], bars, 9.9).from, null);
  eq(ov.flow(f.trades, { big: 1, huge: 1e12 }).big.count, 2, 'phần ước tính không tính lệnh lớn');
});

test('rowWindow: cuộn ảo chỉ vẽ dòng nhìn thấy ± overscan, start chẵn', function () {
  let w = ov.rowWindow(16000, 0, 260, 26, 20);
  eq(w.start, 0); eq(w.end, 30); eq(w.padTop, 0); eq(w.padBottom, (16000 - 30) * 26);
  w = ov.rowWindow(16000, 26 * 1001, 260, 26, 20);
  eq(w.start, 980, 'start chẵn'); eq(w.end, 1031); eq(w.padTop, 980 * 26);
  w = ov.rowWindow(16000, 26 * 15995, 260, 26, 20);
  eq(w.end, 16000, 'cuối danh sách'); eq(w.padBottom, 0);
  w = ov.rowWindow(5, 99999, 260, 26, 20);
  eq(w.start <= w.end, true, 'danh sách ngắn lại sau khi cuộn xa'); eq(w.end, 5); eq(w.start % 2, 0);
  eq(ov.rowWindow(0, 0, 260, 26).end, 0);
});

test('risk: biến động, beta, sụt giảm tối đa', function () {
  const ok = (c, m) => { if (!c) throw new Error(m || 'sai'); };
  const day = 86400, t0 = Date.UTC(2025, 0, 1) / 1000;
  const ix = [], st = [];
  let a = 1000, b = 20;
  for (let i = 0; i < 300; i++) {
    const r = (i % 2 ? 0.01 : -0.008);
    a *= 1 + r; b *= 1 + 2 * r;
    ix.push({ time: t0 + i * day, close: a });
    st.push({ time: t0 + i * day, close: b });
  }
  const r = ov.risk(st, ix);
  ok(Math.abs(r.beta - 2) < 0.01, 'beta ≈ 2: ' + r.beta);
  ok(r.annVol > 0 && r.weekVol >= 0, 'có biến động');
  ok(r.maxDrawdown <= 0 && r.maxDrawdown > -0.05, 'sụt giảm nhỏ: ' + r.maxDrawdown);
  eq(r.sessions, 250);
  const dd = st.slice(0, 40).map((x, i) => ({ time: x.time, close: i < 20 ? 10 + i : 29 - (i - 20) }));
  ok(Math.abs(ov.risk(dd).maxDrawdown - (10 / 29 - 1)) < 1e-9, 'sụt giảm từ đỉnh 29 về 10');
  eq(ov.risk(st.slice(0, 10)), null);
});

test('peers: cùng ngành theo vốn hóa, trung vị, thứ hạng', function () {
  const syms = ['A', 'B', 'C', 'D', 'E'];
  const ratios = { A: { shares: 1e9, roe: 0.2 }, B: { shares: 2e9, roe: 0.1 }, C: { shares: 5e8, roe: 0.3 }, D: { shares: 1e9, roe: 0.05 }, E: { roe: 0.4 } };
  const prices = { A: 10, B: 10, C: 10, D: 5 };
  const p = ov.peers('D', syms, ratios, prices, 3);
  eq(p.rows.map((x) => x.symbol).join(','), 'B,A,D');
  eq(p.rank, 4); eq(p.count, 4);
  near(p.median.roe, 0.2);
  eq(p.rows[0].mcap, 2e13);
  eq(ov.peers('E', syms, ratios, prices, 3).rank, null);
  eq(ov.peers('E', syms, ratios, prices, 3).rows.slice(-1)[0].symbol, 'E');
});

test('FundamentalSource.parseVndMulti: P/E, P/B nhiều mã theo trường code', function () {
  const m = globalThis.VST.FundamentalSource.parseVndMulti({ data: [
    { code: 'hpg', itemCode: '51006', value: 12, reportDate: '2026-12-10' },
    { code: 'HPG', itemCode: '51012', value: 1.4, reportDate: '2026-12-11' },
    { code: 'FPT', itemCode: '51006', value: 20, reportDate: '2026-12-11' },
    { code: 'VNM', itemCode: '99999', value: 3 }, { itemCode: '51006', value: 9 } ] });
  eq(m.HPG.pe, 12); eq(m.HPG.pb, 1.4); eq(m.HPG.date, '2026-12-11');
  eq(m.FPT.pe, 20); eq(m.FPT.pb, null);
  eq(m.VNM, undefined, 'không có P/E, P/B thì vắng');
  eq(Object.keys(m).length, 2);
});

test('hotList: top GTGD / KL, mã trần / sàn; boardRows có KL', function () {
  const lim = (ref) => ({ ceil: Math.round(ref * 1.07 * 100) / 100, floor: Math.round(ref * 0.93 * 100) / 100 });
  const snap = {
    A: { exchange: 'hose', ref: 10, close: 10.7, ceil: 10.7, floor: 9.3, vol: 1000, value: 1.07e7 },
    B: { exchange: 'hose', ref: 20, close: 18.6, ceil: 21.4, floor: 18.6, vol: 5000, value: 9.3e7 },
    C: { exchange: 'hnx', ref: 5, close: 5.1, ceil: 5.5, floor: 4.5, vol: 90000, value: 4.59e8 },
    D: { exchange: 'upcom', ref: 8, close: null, ceil: 9.2, floor: 6.8, vol: 0, value: 0 },
  };
  const rows = ov.boardRows(snap, { A: { price: 10.7, change: 0.7, totalVol: 3000 } }, true, lim);
  eq(rows.find((r) => r.symbol === 'A').vol, 3000, 'KL realtime lớn hơn thì dùng');
  eq(rows.find((r) => r.symbol === 'C').vol, 90000);
  eq(ov.hotList(rows, 'value', 2).map((r) => r.symbol).join(','), 'C,B');
  eq(ov.hotList(rows, 'vol', 5).map((r) => r.symbol).join(','), 'C,B,A');
  eq(ov.hotList(rows, 'ceil').map((r) => r.symbol).join(','), 'A');
  eq(ov.hotList(rows, 'floor').map((r) => r.symbol).join(','), 'B');
  near(ov.hotList(rows, 'floor')[0].pct, -0.07);
  eq(ov.hotList(rows, 'value').some((r) => r.symbol === 'D'), false, 'chưa khớp thì bỏ');
  eq(ov.hotList([], 'ceil').length, 0);
});

test('liquidity: GTGD phiên so với TB 20 phiên trước, bỏ phiên đang xem', function () {
  const daily = [];
  for (let i = 1; i <= 25; i++) daily.push({ date: '2026-11-' + String(i).padStart(2, '0'), ex: { hose: { value: i <= 5 ? 1 : 100 }, hnx: { value: 10 }, upcom: { value: 5 } } });
  daily.push({ date: '2026-11-26', ex: { hose: { value: 999 }, hnx: { value: 999 }, upcom: { value: 999 } } });
  const today = { hose: { value: 150 }, hnx: { value: 5 }, upcom: { value: 0 } };
  const l = ov.liquidity(today, daily, '2026-11-26', 20);
  eq(l.hose.avg, 100); near(l.hose.ratio, 1.5); eq(l.hose.n, 20);
  near(l.hnx.ratio, 0.5);
  eq(l.upcom.ratio, null, 'hôm nay chưa có GTGD');
  eq(l.all.today, 155); eq(l.all.avg, 115); near(l.all.ratio, 155 / 115);
  const e = ov.liquidity(today, [], '2026-11-26');
  eq(e.hose.avg, null); eq(e.all.avg, null); eq(e.all.ratio, null);
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
