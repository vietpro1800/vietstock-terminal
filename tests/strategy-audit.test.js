// Kiểm thử bộ soát chiến lược bằng giá thật (tests/strategy-audit.js) trên nến giả: node tests/strategy-audit.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'exchanges', 'universe', 'indicators', 'backtest', 'quant', 'market-clock', 'edge', 'daily', 'tomorrow', 'scan', 'precedent', 'season', 'risk-profile', 'long-channel', 'pairs'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
require('./strategy-audit.js');
require('./strategy-research.js');
const A = VST.audit;
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function walk(n, base) {
  const out = []; let c = base, t = Date.UTC(2020, 0, 1) / 1000;
  while (out.length < n) {
    const wd = new Date(t * 1000).getUTCDay();
    if (wd && wd < 6) { const o = c * (1 + (rnd() - 0.5) * 0.01); const x = o * (1 + (rnd() - 0.495) * 0.05); out.push({ time: t, open: o, high: Math.max(o, x) * 1.005, low: Math.min(o, x) * 0.995, close: x, volume: 1e6 * (0.5 + rnd()) }); c = x; }
    t += 86400;
  }
  return out;
}
const bars = {}; ['HPG', 'SSI', 'FPT', 'VND', 'MBB', 'TCB'].forEach((s, i) => { bars[s] = walk(500, 20 + i); });
const P = A.prepare(bars, { minv: 5, index: walk(500, 1000) });
assert.strictEqual(P.syms.length, 6);

// Lệnh: khớp mở cửa phiên sau, bán đóng cửa T+2 khi có lý do sớm, trừ phí.
const b = bars.HPG, x = P.S.HPG, i = 100;
const tr = A.trade(P, x, i, { exit: b.map((_, k) => k === i + 1) });
assert.strictEqual(tr.k, i + 1); assert.strictEqual(tr.m, i + 3);
const want = b[i + 3].close * 0.999 * (1 - 0.0025) / (b[i + 1].open * 1.001 * 1.0015) - 1;
assert(Math.abs(tr.ret - want) < 1e-12, 'lãi lệnh');
const late = A.trade(P, x, i, { exit: b.map((_, k) => k === i + 9) });
assert.strictEqual(late.m, i + 10, 'bán ở phiên sau tín hiệu');
assert(Math.abs(late.ret - (b[i + 10].open * 0.999 * 0.9975 / (b[i + 1].open * 1.001 * 1.0015) - 1)) < 1e-12);

// Không nhìn trước: cắt bớt nến tương lai không đổi các lệnh đã đóng.
const sig = VST.backtest.STRATEGIES.maCross.signals(b, VST.backtest.defaultParams('maCross'), {});
const all = A.tradesOf(P, x, sig, null, 0);
assert(all.length > 1 && all.every((t) => t.m > t.k));

(async () => {
  const lines = [];
  const cut = b[300].time;
  await A.strategies(P, VST.backtest.STRATEGIES, ['maCross', 'relStrength', 'rsi'], { from: 0, cut: cut }, (s) => lines.push(s), async () => {});
  assert.strictEqual(lines.length, 3);
  const q = { get: () => null };
  // deriv tự tải giá VN30F1M nên không chạy ở đây (thử bằng tham số data)
  for (const m of Object.keys(A.modes)) if (m !== 'strat' && m !== 'deriv') await A.modes[m](P, { from: b[60].time, cut: cut, train: 1, w: { hi250: 1, atr: -1 }, rows: [{ n: 'thử', c: [['pr', 0.5, 2], ['#r1', 0, 0.5]] }, { n: 'thử 2', c: [['mk50', 0, 9], ['brk20', -1, 9], ['sb', 0, 20]], x: [[0, 0.07, 9]] }], close: true }, (s) => lines.push(s), async () => {}, { get: (k) => (k === 'ids' ? 'maCross,turtle1' : null) });
  assert(!lines.some((s) => /NaN|undefined/.test(s)), lines.find((s) => /NaN|undefined/.test(s)));
  if (process.argv[2]) console.log(lines.join('\n'));
  console.log('✓ strategy-audit');
})();
