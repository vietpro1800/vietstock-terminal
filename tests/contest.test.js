// Kiểm thử js/contest.js (giải đấu đầu tư giả lập): node tests/contest.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'market-clock.js'));
require(path.join(__dirname, '..', 'js', 'us-market.js'));
require(path.join(__dirname, '..', 'js', 'contest.js'));
const C = globalThis.VST.contest;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, eps, msg) { if (!(Math.abs(a - b) <= (eps || 1e-6))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ~' + b + ', nhận ' + a); }
function throwsMsg(fn, re) {
  try { fn(); } catch (e) { if (e.name === 'ContestError' && re.test(e.message)) return; throw new Error('sai lỗi: ' + e.message); }
  throw new Error('không ném lỗi');
}

// Giờ VN 'YYYY-MM-DD HH:MM' → ISO UTC (như created_at của Supabase).
function vn(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 7, +m[5])).toISOString();
}
// Nến ngày VNDirect: thời điểm 0h giờ VN của ngày.
function bar(date, close, open) {
  const a = date.split('-').map(Number);
  return { time: Date.UTC(a[0], a[1] - 1, a[2]) / 1000 - 7 * 3600, open: open || close, high: close, low: close, close: close };
}
const sec = (iso) => Math.floor(Date.parse(iso) / 1000);

test('mùa giải theo tháng giờ VN / New York', function () {
  eq(C.seasonOf(vn('2026-12-31 23:30'), 'vn'), '2026-12');
  eq(C.seasonOf(vn('2027-01-01 06:00'), 'vn'), '2027-01');
  // 1/1/2027 10:00 giờ VN = 31/12/2026 22:00 giờ New York → vẫn mùa 12/2026 ở thị trường Mỹ.
  eq(C.seasonOf(vn('2027-01-01 10:00'), 'us'), '2026-12');
  eq(C.seasonLabel('2026-12'), 'Mùa 12/2026');
  eq(C.seasonRange('2027-02').end, '2027-02-28');
  eq(C.shiftSeason('2027-01', -1), '2026-12');
  eq(C.validSeason('2026-13'), false);
  eq(C.seasonFinished('2026-11', 'vn', sec(vn('2026-12-01 08:00'))), true);
  eq(C.seasonFinished('2026-12', 'vn', sec(vn('2026-12-31 14:00'))), false);
  eq(C.seasonFinished('2026-12', 'vn', sec(vn('2026-12-31 15:05'))), true);
});

test('kiểm tra lệnh và tên hiển thị', function () {
  const o = C.cleanOrder({ symbol: ' hpg ', side: 'buy', qty: '500' }, 'vn', { isSymbol: (s) => s === 'HPG' });
  eq(o.symbol, 'HPG'); eq(o.qty, 500);
  throwsMsg(() => C.cleanOrder({ symbol: 'HPG', side: 'buy', qty: 150 }, 'vn'), /bội số của 100/);
  throwsMsg(() => C.cleanOrder({ symbol: 'XYZ', side: 'buy', qty: 100 }, 'vn', { isSymbol: () => false }), /Không tìm thấy mã XYZ/);
  throwsMsg(() => C.cleanOrder({ symbol: 'HPG', side: 'x', qty: 100 }, 'vn'), /mua hoặc bán/);
  eq(C.cleanOrder({ symbol: 'aapl', side: 'sell', qty: 3 }, 'us').qty, 3);
  eq(C.cleanNickname('  Việt   Pro '), 'Việt Pro');
  throwsMsg(() => C.cleanNickname('a'), /ít nhất 2/);
  throwsMsg(() => C.cleanNickname('<b>x</b>'), /< hoặc >/);
});

test('ngày khớp: trước 14:30 khớp ATC hôm đó, sau thì phiên kế tiếp, bỏ cuối tuần', function () {
  const R = C.RULES.vn;
  eq(C.candidateDate(vn('2026-12-17 10:00'), R), '2026-12-17');
  eq(C.candidateDate(vn('2026-12-17 14:31'), R), '2026-12-18');
  eq(C.candidateDate(vn('2026-12-18 15:00'), R), '2026-12-21'); // thứ Sáu sau giờ → thứ Hai
  eq(C.candidateDate(vn('2026-12-19 09:00'), R), '2026-12-21'); // thứ Bảy
  eq(C.cancelEffective(vn('2026-12-17 14:29'), '2026-12-17', R), true);
  eq(C.cancelEffective(vn('2026-12-17 14:30'), '2026-12-17', R), false);
  eq(C.cancelable({ created_at: vn('2026-12-17 10:00') }, 'vn', sec(vn('2026-12-17 14:00'))), true);
  eq(C.cancelable({ created_at: vn('2026-12-17 10:00') }, 'vn', sec(vn('2026-12-17 14:40'))), false);
  eq(C.cancelable({ created_at: vn('2026-12-17 10:00'), canceled_at: vn('2026-12-17 11:00') }, 'vn', sec(vn('2026-12-17 12:00'))), false);
});

test('phí, mua tối đa theo lô', function () {
  const R = C.RULES.vn;
  const c = C.costBuy(25, 1000, R); // 25.000 đ × 1.000 cp
  eq(c.value, 25e6); eq(c.fee, 37500);
  const s = C.proceedsSell(25, 1000, R);
  eq(s.net, 25e6 - 37500 - 25000);
  eq(C.maxBuy(1e7, 25, R), 300); // 400 cp cần 10.015.000 đ
});

const BARS = {
  HPG: [bar('2026-12-11', 24), bar('2026-12-14', 25), bar('2026-12-15', 26), bar('2026-12-16', 27), bar('2026-12-17', 30), bar('2026-12-18', 28)],
  FPT: [bar('2026-12-11', 100), bar('2026-12-14', 100), bar('2026-12-15', 101), bar('2026-12-16', 99), bar('2026-12-17', 102), bar('2026-12-18', 104)],
};
const BENCH = [bar('2026-12-11', 1000), bar('2026-12-14', 1010), bar('2026-12-15', 1020), bar('2026-12-16', 1000), bar('2026-12-17', 1030), bar('2026-12-18', 1040)];
const ENTRY = { created_at: vn('2026-12-14 08:00') };

test('replay: khớp giá đóng cửa, T+2, bán trước mua sau, lệnh chờ và hủy', function () {
  const orders = [
    { id: 1, symbol: 'HPG', side: 'buy', qty: 10000, created_at: vn('2026-12-14 09:30') },   // khớp 14/12 giá 25
    { id: 2, symbol: 'HPG', side: 'sell', qty: 5000, created_at: vn('2026-12-15 10:00') },   // 15/12: chưa đủ T+2 → từ chối
    { id: 3, symbol: 'HPG', side: 'sell', qty: 4000, created_at: vn('2026-12-16 10:00') },   // 16/12 (T+2) giá 27
    { id: 4, symbol: 'FPT', side: 'buy', qty: 1000, created_at: vn('2026-12-16 14:45') },    // sau giờ chốt → 17/12 giá 102
    { id: 5, symbol: 'FPT', side: 'buy', qty: 1000, created_at: vn('2026-12-17 09:00'), canceled_at: vn('2026-12-17 13:00') }, // hủy kịp
    { id: 6, symbol: 'FPT', side: 'buy', qty: 100, created_at: vn('2026-12-17 09:00'), canceled_at: vn('2026-12-17 14:40') },  // hủy muộn → vẫn khớp
    { id: 7, symbol: 'HPG', side: 'buy', qty: 100, created_at: vn('2026-12-18 14:00') },     // hôm nay, chưa đóng cửa → chờ
    { id: 8, symbol: 'HPG', side: 'buy', qty: 1e7, created_at: vn('2026-12-11 10:00') },     // trước khi tham gia: vẫn khớp? (bị lọc ở trang)
  ].slice(0, 7);
  const now = sec(vn('2026-12-18 14:10'));
  const r = C.replay({ market: 'vn', season: '2026-12', entry: ENTRY, orders: orders, bars: BARS, bench: BENCH, now: now, prices: { HPG: 28.5 } });
  eq(r.fills.length, 4, 'số lệnh khớp');
  eq(r.fills[0].price, 25); eq(r.fills[0].qty, 10000);
  eq(r.rejected.length, 1); eq(r.rejected[0].order.id, 2); eq(/T\+2/.test(r.rejected[0].reason), true);
  eq(r.fills[1].order.id, 3); eq(r.fills[1].price, 27);
  eq(r.canceled.length, 1); eq(r.canceled[0].order.id, 5);
  eq(r.pending.length, 1); eq(r.pending[0].order.id, 7); eq(r.pending[0].estPrice, 28.5); eq(r.pending[0].today, true);
  // Tiền mặt: 1 tỷ − mua 250tr (+phí) + bán 108tr (−phí, thuế) − mua FPT 1.100 cp × 102.
  const buy1 = 250e6 * 1.0015, sell = 108e6 - 108e6 * 0.0025, buy2 = 102e3 * 1000 * 1.0015, buy3 = 102e3 * 100 * 1.0015;
  near(r.cash, 1e9 - buy1 + sell - buy2 - buy3, 0.05, 'tiền mặt');
  const hpg = r.positions.find((p) => p.symbol === 'HPG');
  eq(hpg.qty, 6000); eq(hpg.price, 28.5);
  const fpt = r.positions.find((p) => p.symbol === 'FPT');
  eq(fpt.qty, 1100); eq(fpt.price, 104);
  near(r.nav, r.cash + 6000 * 28500 + 1100 * 104000, 0.05, 'NAV');
  near(r.realized, sell - buy1 * 0.4, 0.05, 'lãi đã chốt');
  near(r.benchPct, 1040 / 1000 - 1, 1e-9, 'chỉ số từ đóng cửa trước ngày tham gia');
  eq(r.equity[r.equity.length - 1].live, true);
});

test('replay: thiếu tiền thì khớp một phần hoặc từ chối, hết mùa', function () {
  const orders = [
    { id: 1, symbol: 'FPT', side: 'buy', qty: 20000, created_at: vn('2026-12-14 09:00') }, // cần 2 tỷ → khớp phần
    { id: 2, symbol: 'HPG', side: 'buy', qty: 1000, created_at: vn('2026-12-14 09:05') },  // còn ~8,5tr → 300 cp
    { id: 5, symbol: 'FPT', side: 'buy', qty: 100, created_at: vn('2026-12-14 09:07') },   // hết tiền
    { id: 3, symbol: 'HPG', side: 'sell', qty: 100, created_at: vn('2026-12-14 09:06') },  // chưa có cp
    { id: 4, symbol: 'HPG', side: 'buy', qty: 100, created_at: vn('2026-12-31 15:00') },   // khớp 2027 → hết mùa
  ];
  const r = C.replay({ market: 'vn', season: '2026-12', entry: ENTRY, orders: orders, bars: BARS, bench: BENCH, now: sec(vn('2026-12-31 20:00')) });
  eq(r.fills.length, 2); eq(r.fills[0].partial, true); eq(r.fills[0].qty, 9900); eq(r.fills[1].qty, 300);
  eq(r.rejected.map((x) => x.order.id).join(','), '3,5,4'); // bán xét trước mua trong cùng phiên
  eq(r.rejected[0].reason, 'Không có cổ phiếu để bán');
  eq(r.rejected[1].reason, 'Không đủ tiền mặt');
  eq(r.rejected[2].reason, 'Hết mùa trước phiên khớp');
  eq(r.finished, true);
});

test('replay: thị trường Mỹ T+0, giờ New York', function () {
  const ub = (date, close) => { const a = date.split('-').map(Number); return { time: Date.UTC(a[0], a[1] - 1, a[2]) / 1000, open: close, high: close, low: close, close: close }; };
  const bars = { AAPL: [ub('2026-12-14', 200), ub('2026-12-15', 210), ub('2026-12-16', 205)] };
  // 14/12 15:00 giờ New York = 20:00 UTC (EST) → trước 15:50 → khớp giá đóng cửa 14/12.
  const orders = [
    { id: 1, symbol: 'AAPL', side: 'buy', qty: 10, created_at: '2026-12-14T20:00:00Z' },
    { id: 2, symbol: 'AAPL', side: 'sell', qty: 10, created_at: '2026-12-15T15:00:00Z' }, // 10:00 NY → khớp 15/12, T+0
  ];
  const r = C.replay({ market: 'us', season: '2026-12', entry: { created_at: '2026-12-14T14:00:00Z' }, orders: orders, bars: bars, now: Date.UTC(2026, 11, 17) });
  eq(r.fills.length, 2);
  eq(r.fills[0].price, 200); eq(r.fills[1].price, 210);
  near(r.cash, 1e5 - 2000 * 1.0005 + 2100 * 0.9995, 1e-6);
  eq(r.positions.length, 0);
  eq(r.winRate, 1);
});

test('bảng xếp hạng và huy hiệu', function () {
  const mk = (pct, at) => ({ entry: { created_at: at }, result: { pnlPct: pct } });
  const lb = C.leaderboard([mk(0.05, vn('2026-12-02 09:00')), mk(0.10, vn('2026-12-03 09:00')), mk(0.05, vn('2026-12-01 09:00'))]);
  eq(lb.map((x) => x.rank).join(','), '1,2,2');
  eq(lb[1].entry.created_at, vn('2026-12-01 09:00'));
  const res = { fills: new Array(20).fill({}), pnlPct: 0.12, benchPct: 0.02, bestSell: { pct: 0.15 }, maxHeld: 5 };
  const b = C.badges([
    { season: '2026-10', result: res, rank: 1, total: 3, finished: true },
    { season: '2026-11', result: { fills: [], pnlPct: 0, maxHeld: 0 }, rank: 2, total: 3, finished: true },
    { season: '2026-12', result: { fills: [{}], pnlPct: -0.01, maxHeld: 1 }, rank: 3, total: 3, finished: false },
  ]).map((x) => x.id);
  ['first', 'active', 'p5', 'p10', 'beat', 'sniper', 'diverse', 'safe', 'podium', 'champ', 'veteran'].forEach((id) => {
    if (b.indexOf(id) < 0) throw new Error('thiếu huy hiệu ' + id);
  });
  eq(b.indexOf('p20'), -1);
  const av = C.available({ cash: 1e6, positions: [{ symbol: 'HPG', qty: 500 }],
    pending: [{ order: { side: 'buy', qty: 100, symbol: 'FPT' }, estPrice: 5 }, { order: { side: 'sell', qty: 200, symbol: 'HPG' } }] }, 'vn');
  near(av.cash, 1e6 - 500000 * 1.0015, 0.01); eq(av.held.HPG, 300);
});

console.log((fail ? '✗ ' : '✓ ') + 'contest: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
