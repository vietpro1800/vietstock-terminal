// Kiểm thử js/futures-lab.js: node tests/futures-lab.test.js
global.window = global;
require('../js/market-clock.js'); require('../js/futures.js'); require('../js/indicators.js'); require('../js/backtest.js'); require('../js/futures-lab.js');
const L = VST.futuresLab, F = VST.futures;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('✗ ' + name + '\n   ' + e.message); } }
const ok = (v, m) => { if (!v) throw new Error(m || 'sai'); }, near = (a, b, t, m) => { if (!(Math.abs(a - b) <= t)) throw new Error((m || '') + ' nhận ' + a + ', cần ' + b); };
const flat = (n) => new Array(n).fill(false), mk = (a) => a.map((x, i) => ({ time: i * 86400, open: x[0], high: Math.max(x[0], x[1]), low: Math.min(x[0], x[1]), close: x[1], volume: 1 }));
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
function series(n, base) { const o = []; let c = base, t = Date.UTC(2022, 0, 3, 2) / 1000; while (o.length < n) { const w = new Date(t * 1000).getUTCDay(); if (w && w < 6) { const op = c + gauss() * 3; c = op + gauss() * 12; o.push({ time: t, open: op, high: Math.max(op, c) + 3, low: Math.min(op, c) - 3, close: c, volume: 2e5 + rnd() * 1e5 }); } t += 86400; } return o; }

test('nối kỳ hạn: hết bước nhảy ở phiên sau ngày đáo hạn, giá mới nhất giữ nguyên', function () {
  const base = series(120, 1500), x = F.iso(F.lastTradingDay(2022, 3)), k = base.findIndex((b) => new Date(b.time * 1000).toISOString().slice(0, 10) === x); ok(k > 10, 'không thấy ngày đáo hạn');
  const f1 = base.map((b, i) => (i <= k ? b : Object.assign({}, b, { open: b.open + 20, close: b.close + 20, high: b.high + 20, low: b.low + 20 }))), f2 = base.map((b) => Object.assign({}, b, { close: b.close + 20 }));
  const a = L.adjust(f1, f2.map((b, i) => (i > k ? Object.assign({}, b, { close: f1[i].close }) : i === k ? b : Object.assign({}, b, { close: f1[i].close }))));
  near(a.bars[119].close, f1[119].close, 1e-9); near(a.bars[k].close, base[k].close + 20, 1e-9); near(a.bars[k + 1].open - a.bars[k].close, base[k + 1].open - base[k].close, 1e-9); ok(a.rolls.indexOf(k) >= 0);
});
test('mô phỏng: khớp giá mở cửa phiên sau, đảo chiều, trừ phí, cộng dồn khớp với từng lệnh', function () {
  const b = mk([[100, 101], [102, 105], [106, 110], [109, 104], [103, 100], [99, 95]]), en = flat(6), ex = flat(6); en[0] = true; ex[2] = true;
  const r = L.simulate(b, { entry: en, exit: ex }, { dir: 'both', cost: 0.5 });
  ok(r.trades.length === 1 && r.trades[0].side === 'long'); near(r.trades[0].points, 109 - 102 - 1, 1e-9); ok(r.pos === -1); near(r.pnl.reduce((x, y) => x + y, 0), 6 + (109 - 95) - 0.5, 1e-9);
  const l = L.simulate(b, { entry: en, exit: ex }, { dir: 'long', cost: 0 }); ok(l.pos === 0 && l.trades.length === 1); near(l.pnl.reduce((x, y) => x + y, 0), 7, 1e-9);
  const s = L.simulate(b, { entry: en, exit: ex }, { dir: 'short', cost: 0 }); ok(s.pos === -1 && !s.trades.length); near(s.pnl.reduce((x, y) => x + y, 0), 14, 1e-9);
});
test('cắt lỗ theo giá đóng cửa, giữ qua ngày đáo hạn mất thêm hai lần phí', function () {
  const b = mk([[100, 100], [100, 99], [99, 96], [95, 97], [97, 97]]), en = flat(5); en[0] = true;
  const r = L.simulate(b, { entry: en, exit: flat(5) }, { dir: 'both', cost: 0, stop: 0.03 }); ok(r.trades[0].reason === 'stop'); near(r.trades[0].exit, 95, 1e-9);
  const q = L.simulate(b, { entry: en, exit: flat(5) }, { dir: 'both', cost: 1, rolls: [2] }); near(q.pnl.reduce((x, y) => x + y, 0), -3 - 1 - 2, 1e-9);
});
test('chạy mọi chiến lược trên giá ngẫu nhiên: không lỗi, hầu như không chiến lược nào được coi là có lợi thế', function () {
  const f1 = series(1100, 1700), idx = f1.map((b) => Object.assign({}, b, { close: b.close + gauss() })), b = L.builder({ f1: f1, f2: f1, vn30: idx, vnindex: idx }, { dir: 'both', cost: 0.5, stop: 0, years: 0 }); while (!b.next());
  const r = b.result(); ok(!r.errors.length, r.errors.join()); ok(r.rows.length === L.IDS().length); ok(r.rows.filter((x) => x.v.id === 'edge').length <= 4, 'edge ' + r.rows.filter((x) => x.v.id === 'edge').length);
  r.rows.forEach((x) => { near(x.a.points + x.b.points, x.all.points, 1e-6, x.id); ok(x.res.pnl.slice(0, r.start - 1).every((v) => v === 0), x.id + ' giao dịch trước ngày bắt đầu'); });
});
console.log(pass + ' đạt, ' + fail + ' lỗi'); process.exit(fail ? 1 : 0);
