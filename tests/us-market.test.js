// Kiểm thử js/us-market.js (giờ giao dịch Mỹ, ngày nghỉ, % theo kỳ, độ rộng, top tăng giảm): node tests/us-market.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'us-market.js'));
const M = globalThis.VST.usMarket;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, msg) { if (Math.abs(a - b) > 1e-6) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
const at = (iso) => Date.parse(iso);

test('phiên trong ngày (giờ mùa đông, UTC-5)', function () {
  eq(M.session(at('2026-12-16T13:00:00Z')).state, 'pre', '8h00 New York');
  eq(M.session(at('2026-12-16T15:00:00Z')).state, 'open', '10h00 New York');
  eq(M.session(at('2026-12-16T21:30:00Z')).state, 'post', '16h30 New York');
  eq(M.session(at('2026-12-17T02:00:00Z')).state, 'closed', '21h00 New York');
  eq(M.session(at('2026-12-16T15:00:00Z')).nyDate, '2026-12-16');
});

test('giờ mùa hè (UTC-4): 13h45 UTC đã mở cửa', function () {
  eq(M.session(at('2026-07-15T13:45:00Z')).state, 'open');
  eq(M.session(at('2026-12-16T14:15:00Z')).state, 'pre', 'mùa đông 14h15 UTC = 9h15 New York');
});

test('cuối tuần và ngày nghỉ lễ', function () {
  const sat = M.session(at('2026-12-19T16:00:00Z'));
  eq(sat.state, 'closed');
  eq(sat.reason, 'weekend');
  // Đêm Giáng sinh 24/12/2026: đóng cửa sớm 13:00 New York (18:00 UTC), sau giờ tới 17:00.
  const eve = M.session(at('2026-12-24T17:30:00Z'));
  eq(eve.state, 'open', '12h30 New York 24/12'); eq(eve.early, true);
  eq(new Date(eve.next.at).toISOString(), '2026-12-24T18:00:00.000Z', 'đóng cửa 13h00');
  eq(M.session(at('2026-12-24T18:30:00Z')).state, 'post', '13h30 New York 24/12 là sau giờ');
  eq(M.session(at('2026-12-24T22:30:00Z')).state, 'closed', '17h30 New York 24/12 đã hết giờ');
  eq(M.session(at('2026-12-23T18:30:00Z')).state, 'open', 'ngày thường 13h30 vẫn trong phiên');
  eq(M.session(at('2026-12-23T18:30:00Z')).early, undefined);
  const xmas = M.session(at('2026-12-25T16:00:00Z'));
  eq(xmas.state, 'closed');
  eq(xmas.reason, 'holiday');
  eq(M.isTradingDay('2026-12-24'), true);
  eq(M.isTradingDay('2026-12-25'), false);
  eq(M.nextTradingDay('2026-12-24'), '2026-12-28');
});

const DAY = 86400;
function bars(closes, startIso) {
  const t0 = Date.parse(startIso) / 1000;
  return closes.map((c, i) => ({ time: t0 + i * DAY, close: c, volume: 100 }));
}

test('% thay đổi n phiên và từ đầu năm', function () {
  const b = bars([100, 110, 121], '2026-12-30T00:00:00Z'); // 30/12, 31/12, 01/01
  near(M.change(b, 1), 10);
  near(M.change(b, 2, 132), 32);
  eq(M.change(b, 5), null);
  near(M.ytd(b), 10, 'so với đóng cửa 31/12');
  near(M.periodChange(b, 'ytd', 110), 0);
});

test('dự phòng bảng giá Nasdaq: ghép giá mới với vốn hóa đã lưu', function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'us-universe', 'assets', 'data'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const rows = VST.UsSource.rowsFromQuotes(['AAPL', 'MSFT', 'NVDA'], { AAPL: { price: 110, prev: 100 }, MSFT: { price: 50, prev: null } },
    { at: 1, rows: { AAPL: [100, 1000, 7, 'Apple', 'Tech', 'X'] } }, null, 1000);
  if (rows.length !== 2) throw new Error('chỉ mã có giá');
  if (Math.abs(rows[0].pct - 10) > 1e-9 || Math.abs(rows[0].mcap - 1100) > 1e-9 || rows[0].vol !== 7) throw new Error(JSON.stringify(rows[0]));
  if (rows[1].pct !== null || rows[1].mcap !== null) throw new Error(JSON.stringify(rows[1]));
  // Có số cổ phiếu (nghìn) từ hồ sơ SEC thì dùng, không cần bảng cũ; khối lượng của bảng cũ quá 36 giờ thì bỏ; chứng chỉ ADR chia theo tỷ lệ, chưa biết tỷ lệ thì bỏ.
  const q = { AAPL: { price: 110, prev: 100 }, 'BRK.B': { price: 500, prev: 500 } }, sh = { AAPL: 2, 'BRK-B': 3 };
  const brk = 'BRKB'; q[brk] = q['BRK.B'];
  ['TSM', 'BABA', 'VUS'].forEach((k) => { q[k] = { price: 10, prev: 10 }; if (k !== 'VUS') sh[k] = 5; });
  const r2 = VST.UsSource.rowsFromQuotes(['AAPL', brk, 'TSM', 'BABA', 'VUS'], q, { at: 1, rows: { AAPL: [100, 1000, 7] } }, sh, 40 * 3600000);
  if (r2[0].mcap !== 220000 || r2[0].vol !== null || r2[1].mcap !== 1500000) throw new Error(JSON.stringify(r2));
  if (r2[2].mcap !== 10000 || r2[3].mcap !== null) throw new Error('ADR ' + JSON.stringify(r2.slice(2)));
  if (!(r2[4].mcap > 1e10)) throw new Error('nhập tay ' + JSON.stringify(r2[4]));
});

test('độ rộng thị trường', function () {
  const r = M.breadth([{ pct: 6, mcap: 3 }, { pct: -1, mcap: 1 }, { pct: 0, mcap: 1 }, { pct: -7, mcap: 0 }]);
  eq(r.total, 4);
  eq(r.up, 1);
  eq(r.down, 2);
  eq(r.flat, 1);
  eq(r.up5, 1);
  eq(r.down5, 1);
});

test('top tăng giảm bỏ cổ phiếu dưới 1 USD', function () {
  const rows = [
    { ticker: 'A', price: 0.5, pct: 50, vol: 10, mcap: 1e10 },
    { ticker: 'B', price: 20, pct: 8, vol: 10, mcap: 1e10 },
    { ticker: 'C', price: 30, pct: -9, vol: 1000, mcap: 5e10 },
  ];
  eq(M.movers(rows, 'gainers', 5)[0].ticker, 'B');
  eq(M.movers(rows, 'losers', 5)[0].ticker, 'C');
  eq(M.movers(rows, 'mcap', 1)[0].ticker, 'C');
});

test('worldByName: Forex, vàng, coin trước, rồi cổ phiếu Mỹ', function () {
  const A = VST.assets, cases = { bitcoin: 'BTCUSD', 'yên nhật': 'USDJPY', euro: 'EURUSD', 'vàng': 'XAUUSD', apple: 'AAPL', microsoft: 'MSFT' };
  Object.keys(cases).forEach((q) => { if (A.worldByName(q) !== cases[q]) throw new Error(q + ' → ' + A.worldByName(q)); });
  if (A.worldByName('eu') !== null || A.worldByName('hoa phat') !== null) throw new Error('chữ quá ngắn / tên công ty Việt Nam phải ra null');
});

test('usByName: tìm mã Mỹ theo tên công ty', function () {
  const A = VST.assets, cases = { apple: 'AAPL', 'Apple Inc.': 'AAPL', microsoft: 'MSFT', 'coca cola': 'KO', nvidia: 'NVDA', 'dow jones': 'DJI' };
  Object.keys(cases).forEach((q) => { if (A.usByName(q) !== cases[q]) throw new Error(q + ' → ' + A.usByName(q)); });
  if (A.usByName('ap') !== null || A.usByName('zzzzzz') !== null) throw new Error('chữ quá ngắn / không khớp phải ra null');
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
