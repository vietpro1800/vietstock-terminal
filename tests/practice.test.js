// Kiểm thử phần tập vào lệnh của Luyện đọc đồ thị (js/practice.js): node tests/practice.test.js
const path = require('path');
globalThis.window = globalThis;
globalThis.VST = {};
const js = (f) => require(path.join(__dirname, '..', 'js', f));
js('indicators.js'); js('backtest.js'); js('practice.js');
const P = globalThis.VST.practice, bt = globalThis.VST.backtest;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n  ')); } }
function eq(a, b, m) { if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, m, e) { if (!(Math.abs(a - b) <= (e || 1e-9))) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }

// Nến phẳng 20.0 rồi các phiên cho trước [o, h, l, c].
function flat(n, rows) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ time: 86400 * (20000 + i), open: 20, high: 20.2, low: 19.8, close: 20, volume: 1e6 });
  rows.forEach((r, i) => out.push({ time: 86400 * (20000 + n + i), open: r[0], high: r[1], low: r[2], close: r[3], volume: 1e6 }));
  return out;
}
const same = (n) => Array.from({ length: n }, () => [20, 20.2, 19.8, 20]);
const mk = (rows, o) => P.create(Object.assign({ bars: flat(80, rows), start: 80, end: 80 + rows.length - 1, capital: 1e8, slip: 0, band: 0.07 }, o));
function walk(seed, n) {
  const r = P.rng(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  let p = 20; const out = [];
  for (let i = 0; i < n; i++) { const o = p * (1 + g() * 0.004); p *= Math.exp(g() * 0.018); out.push({ time: 86400 * (15000 + i), open: o, high: Math.max(o, p) * 1.006, low: Math.min(o, p) * 0.994, close: p, volume: 1e6 * (0.5 + r()) }); }
  return out;
}

test('chọn đoạn tập: đủ nến phía trước và phía sau, bỏ đoạn giá nhảy, bỏ mã kém thanh khoản', () => {
  const b = walk(1, 900);
  for (let k = 0; k < 40; k++) { const w = P.pickWindow(b, { rnd: P.rng(k), len: 60 }); ok(w && w.start >= 200 && w.end === w.start + 59 && w.end + 12 < 900); }
  const j = b.map((x) => Object.assign({}, x)); for (let i = 450; i < 900; i++) ['open', 'high', 'low', 'close'].forEach((q) => { j[i][q] /= 2; });
  for (let k = 0; k < 40; k++) { const w = P.pickWindow(j, { rnd: P.rng(k) }); ok(w && (w.end < 450 || w.start - 120 > 450), 'đoạn chứa phiên chia tách'); }
  eq(P.pickWindow(b.map((x) => Object.assign({}, x, { volume: 1000 })), { rnd: P.rng(1) }), null);
  eq(P.pickWindow(b.slice(0, 250), {}), null, 'quá ngắn');
});

test('không lộ tương lai: view chỉ có nến tới phiên hiện tại, không có thời gian, mã', () => {
  const s = P.create({ bars: walk(2, 400), start: 250, end: 300, scale: 1.7, symbol: 'HPG' });
  for (let k = 0; k < 5; k++) {
    const v = P.view(s);
    eq(v.n, 250 + k); ['o', 'h', 'l', 'c', 'v'].forEach((q) => eq(v[q].length, 250 + k));
    eq(Object.keys(v).sort().join(), 'c,h,l,n,o,start,v'); ok(JSON.stringify(v).indexOf('HPG') < 0);
    P.step(s);
  }
  near(P.view(s).c[260 - 10], walk(2, 400)[250].close * 1.7, 'nhân hệ số', 1e-9);
});

test('kết quả tới phiên i không đổi khi thay nến tương lai', () => {
  const b = walk(3, 400), c = b.map((x, i) => (i > 262 ? Object.assign({}, x, { open: x.open * 3, high: x.high * 3, low: x.low * 3, close: x.close * 3 }) : x));
  const run = (bars) => { const s = P.create({ bars: bars, start: 250, end: 320, band: 0.07 }); P.orderBuy(s, { frac: 0.5 }); for (let k = 0; k < 12; k++) { if (k === 6) P.orderSell(s, 0.5); P.step(s); } return JSON.stringify([s.cash, s.equity, s.marks, s.notes]); };
  eq(run(b), run(c));
});

test('mua khớp giá mở cửa phiên sau, đủ phí, lô 100; bán có phí và thuế', () => {
  const s = mk([[21, 21.2, 20.8, 21], [21, 21, 21, 21], [21, 22, 21, 22], [22, 22.5, 21.9, 22], [22, 22, 22, 22]]);
  eq(P.orderBuy(s, { frac: 1 }), null);
  P.step(s);
  const n = P.shares(s), c = bt.buyCost(21, n);
  eq(n % 100, 0); eq(n, bt.maxShares(1e8, 21)); near(s.cash, 1e8 - c.total);
  ok(/chưa về/.test(P.orderSell(s, 1)), 'T+1 chưa bán được');
  P.step(s); eq(P.orderSell(s, 1), null); P.step(s); // hàng về chiều T+2: khớp giá đóng cửa 22
  eq(s.trades.length, 1); eq(s.trades[0].exit, 22); eq(s.trades[0].sessions, 2);
  near(s.cash, 1e8 - c.total + bt.sellProceeds(22, n).net);
  near(s.trades[0].pnl, s.cash - 1e8);
});

test('từ T+3 bán ở giá mở cửa; bán một phần', () => {
  const s = mk([[20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20], [20.5, 21, 20.4, 20.8], [20, 20, 20, 20], [20, 20, 20, 20]]);
  P.orderBuy(s, { shares: 1050 }); P.step(s); eq(P.shares(s), 1000);
  P.step(s); P.step(s); P.orderSell(s, 0.5); P.step(s);
  eq(P.shares(s), 500); eq(s.marks[1].price, 20.5); eq(s.trades.length, 0, 'chưa đóng hết');
});

test('mở cửa giá trần không mua được, nằm sàn không bán được', () => {
  const s = mk([[21.4, 21.4, 21.4, 21.4], ...same(4)]);
  P.orderBuy(s, { frac: 1 }); P.step(s);
  eq(P.shares(s), 0); eq(s.cash, 1e8); ok(/trần/.test(s.notes[0].text));
  const q = mk([[20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20], [18.6, 18.6, 18.6, 18.6], [18, 18.5, 17.5, 18], [18, 18, 18, 18]]);
  P.orderBuy(q, { frac: 1 }); P.step(q); P.step(q); P.step(q); P.orderSell(q, 1); P.step(q);
  ok(P.shares(q) > 0, 'sàn trắng bên mua'); P.step(q); eq(P.shares(q), 0); eq(q.trades[0].exit, 18);
});

test('cắt lỗ trong phiên khớp đúng mức, mở cửa thủng thì khớp giá mở cửa, cả hai mức thì tính cắt lỗ', () => {
  const base = [[20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20]];
  let s = mk(base.concat([[20, 20.1, 18.9, 19.5]], same(3)));
  P.setStop(s, 19); P.orderBuy(s, { frac: 1 }); for (let k = 0; k < 4; k++) P.step(s);
  eq(s.trades[0].exit, 19); eq(s.trades[0].reason, 'stop'); ok(s.trades[0].r < -1 && s.trades[0].r > -1.2, 'R tính cả phí');
  s = mk(base.concat([[18.7, 19.5, 18.7, 19.2]], same(3)));
  P.setStop(s, 19); P.orderBuy(s, { frac: 1 }); for (let k = 0; k < 4; k++) P.step(s);
  eq(s.trades[0].exit, 18.7);
  s = mk(base.concat([[20, 21.3, 18.9, 21]], same(3)));
  P.setStop(s, 19); P.setTarget(s, 21); P.orderBuy(s, { frac: 1 }); for (let k = 0; k < 4; k++) P.step(s);
  eq(s.trades[0].reason, 'stop');
  s = mk(base.concat([[20, 21.3, 19.9, 21]], same(3)));
  P.setStop(s, 19); P.setTarget(s, 21); P.orderBuy(s, { frac: 1 }); for (let k = 0; k < 4; k++) P.step(s);
  eq(s.trades[0].exit, 21); eq(s.trades[0].reason, 'target');
});

test('chạm cắt lỗ khi hàng chưa về: giữ tới chiều T+2, bán giá đóng cửa', () => {
  const s = mk([[20, 20, 20, 20], [19.5, 19.6, 18.8, 18.9], [18.9, 19.4, 18.6, 19.3], ...same(3)]);
  P.setStop(s, 19); P.orderBuy(s, { frac: 1 }); P.step(s); P.step(s);
  ok(P.shares(s) > 0); eq(s.due, 'stop'); P.step(s);
  eq(P.shares(s), 0); eq(s.trades[0].exit, 19.3); eq(s.trades[0].reason, 'stop');
});

test('mức cắt lỗ / chốt lời sai chiều bị từ chối, nới cắt lỗ khi lỗ bị ghi lại', () => {
  const s = mk([[20, 20, 20, 20], [20, 20, 19.5, 19.6], ...same(6)]);
  ok(P.setStop(s, 21)); ok(P.setTarget(s, 19)); eq(s.stop, null);
  P.setStop(s, 19.2); P.orderBuy(s, { frac: 0.3 }); P.step(s); P.step(s);
  P.setStop(s, 18); while (!s.done) P.step(s);
  eq(s.trades[0].loosened, 1); ok(P.result(s).tips.some((x) => x.id === 'loosen' && !x.good));
});

test('hết bài: bán nốt, tổng tiền khớp, mua cả vốn ngay phiên đầu và giữ thì bằng đúng mua và giữ', () => {
  const s = P.create({ bars: walk(5, 500), start: 300, end: 359, band: 0, slip: 0.001 });
  P.orderBuy(s, { frac: 1 }); while (!s.done) P.step(s);
  const r = P.result(s);
  eq(s.trades.length, 1); eq(s.trades[0].reason, 'end'); near(s.cash, s.equity[s.equity.length - 1]);
  near(r.ret, r.hold, 'mua và giữ', 1e-9); near(r.excess, 0, '', 1e-9); eq(r.holdCurve.length, s.equity.length); near(r.exposure, 1);
  ok(r.tips.some((x) => x.id === 'noStop'));
});

test('tiền luôn cân: vốn + tổng lãi lỗ = tiền cuối, không âm tiền, số cổ phiếu không âm (300 bài ngẫu nhiên)', () => {
  for (let k = 0; k < 300; k++) {
    const R = P.rng(1000 + k), s = P.create({ bars: walk(k, 330), start: 220, end: 280, band: k % 3 ? 0.07 : 0, slip: 0.001, costs: k % 5 ? null : { settleDays: 0, sellTax: 0, lotSize: 1 } });
    while (!s.done) {
      const q = R();
      if (q < 0.2) P.orderBuy(s, { frac: [0.25, 0.5, 1][Math.floor(R() * 3)] });
      else if (q < 0.35) P.orderSell(s, [0.5, 1][Math.floor(R() * 2)]);
      else if (q < 0.5) P.setStop(s, s.bars[s.i].close * (0.9 + R() * 0.09));
      else if (q < 0.6) P.setTarget(s, s.bars[s.i].close * (1.01 + R() * 0.09));
      P.step(s);
      ok(s.cash >= -1, 'âm tiền'); ok(P.shares(s) >= 0 && P.shares(s) % s.costs.lotSize === 0, 'lẻ lô ' + P.shares(s));
    }
    near(s.cash, 1e8 + s.trades.reduce((a, t) => a + t.pnl, 0), 'bài ' + k, 1);
    s.trades.forEach((t) => { ok(t.sessions >= s.costs.settleDays || t.reason === 'end', 'bán trước khi về'); });
  }
});

test('bỏ dở giữa chừng vẫn chấm tới phiên hiện tại', () => {
  const s = P.create({ bars: walk(7, 400), start: 250, end: 310 });
  P.orderBuy(s, { frac: 1 }); for (let k = 0; k < 9; k++) P.step(s); P.finish(s);
  const r = P.result(s); eq(r.len, 9); eq(s.done, true); eq(r.trades, 1); near(s.cash, s.equity[s.equity.length - 1]);
  const z = P.create({ bars: walk(7, 400), start: 250, end: 310 }); P.finish(z); eq(P.result(z).len, 1);
});

test('thành tích: lọc dữ liệu hỏng, đếm lỗi hay mắc, dưới 20 bài chưa kết luận', () => {
  const s = P.create({ bars: walk(9, 400), start: 250, end: 309, symbol: 'HPG' });
  P.orderBuy(s, { frac: 1 }); while (!s.done) P.step(s);
  const x = P.pack(s, P.result(s), 123); eq(x.at, 123); eq(x.sym, 'HPG'); eq(x.flags.noStop, 1);
  eq(P.cleanRuns([x, null, {}, { at: 1 }, 'a']).length, 1); eq(P.cleanRuns('hỏng').length, 0);
  eq(P.stats([]), null); eq(P.stats([x]).verdict, 'few');
  const R = P.rng(4), good = Array.from({ length: 40 }, (_, i) => Object.assign({}, x, { ret: 0.05 + R() * 0.02, hold: 0.01, at: i + 1 }));
  eq(P.stats(good).verdict, 'better'); eq(P.stats(good).flags[0].n, 40);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
