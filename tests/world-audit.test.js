// Kiểm thử tests/world-audit.js trên giá ngẫu nhiên tự tạo: node tests/world-audit.test.js
const assert = require('assert'), path = require('path'); globalThis.window = globalThis;
['config', 'exchanges', 'indicators', 'backtest', 'asset-quant', 'quant'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js'))); require('./world-audit.js');
const W = VST.worldAudit, tests = [], test = (n, f) => tests.push([n, f]), D = 86400, T0 = Date.UTC(2020, 0, 1) / 1000;
let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, G = () => Math.sqrt(-2 * Math.log(R())) * Math.cos(6.2831853 * R());
const walk = (n, drift, vol) => { let p = 100; return Array.from({ length: n }, (x, i) => { const o = p; p *= Math.exp(drift + vol * G()); return { time: T0 + i * D, open: o, high: Math.max(o, p) * 1.002, low: Math.min(o, p) * 0.998, close: p, volume: 1e6, val: 1e8 }; }); };
const items = {}; for (let i = 0; i < 40; i++) items['A' + i] = walk(1200, 0.0004, 0.03);
const P = W.prepare(items, { minv: 1e6, jump: 4, cap: 1, minN: 5 });

test('Giá ngẫu nhiên: mỗi lệnh thua rổ đúng cỡ phí hai chiều, không có lợi thế giả', () => {
  ['maCross', 'ichimoku', 'rsi', 'supertrend'].forEach((id) => { const r = W.stat(P, W.runAll(P, id, 0.002, 'long'), 0, 1e11); assert.ok(r.n > 50, id); assert.ok(Math.abs(r.alpha + 0.004) < 0.02, id + ' ' + r.alpha); assert.ok(r.t < 2.5 && r.tm < 2.5, id + ' t ' + r.t + ' tm ' + r.tm); });
});
test('Một mã: lãi danh mục khớp với VST.backtest.run', () => {
  const b = walk(700, 0.001, 0.02), p1 = W.prepare({ X: b }, { minv: 0, jump: 4, cap: 1, minN: 1 });
  ['maCross', 'supertrend'].forEach((id) => ['long', 'both'].forEach((dir) => {
    const r = W.runAll(p1, id, 0.001, dir); let e = 1; r.P.forEach((x) => { e *= 1 + x; });
    const q = VST.assetQuant.costs('coin', { fee: 0.001, price: 100, capital: 1e6 }), z = VST.backtest.run(b, { strategy: id, direction: dir, capital: 1e6, costs: q, startIndex: 60 }), v = z.equity[z.equity.length - 1].value / 1e6;
    if (dir === 'long') assert.ok(Math.abs(e / v - 1) < 0.02, id + ' ' + e + ' ' + v); else assert.ok(Math.sign(Math.log(e)) === Math.sign(Math.log(v)) || Math.abs(e / v - 1) < 0.15, id + ' ' + e + ' ' + v);
  }));
});
test('Biết trước tương lai thì t phải rất cao', () => {
  VST.backtest.STRATEGIES.__x = { params: [], signals: (b) => ({ entry: b.map((x, i) => !!b[i + 5] && b[i + 5].close > x.close * 1.05), exit: b.map((x, i) => !!b[i + 5] && b[i + 5].close < x.close * 0.98) }) };
  const r = W.stat(P, W.runAll(P, '__x', 0.001, 'long'), 0, 1e11); delete VST.backtest.STRATEGIES.__x; assert.ok(r.t > 8 && r.tm > 8 && r.cagr > r.hold1, JSON.stringify(r));
});
test('Xoay vòng nhân tố: giá ngẫu nhiên không hơn rổ, mã tăng bền thì động lượng hơn rổ, phí làm giảm lãi', () => {
  const q = {}; for (let i = 0; i < 40; i++) q['A' + i] = walk(1200, 0.0004, 0.03);
  const p0 = W.prepare(q, { minv: 1e6, jump: 4, cap: 1, minN: 5 }), a = W.statFactor(p0, W.runFactor(p0, 'momentum', 0, { top: 10 }), 0, 1e11); assert.ok(Math.abs(a.t) < 2.8, 't ' + a.t);
  for (let i = 0; i < 10; i++) q['A' + i] = walk(1200, 0.003, 0.03);
  const p1 = W.prepare(q, { minv: 1e6, jump: 4, cap: 1, minN: 5 }), g = (c) => W.statFactor(p1, W.runFactor(p1, 'momentum', c, { top: 10 }), T0 + 300 * D, 1e11), b = g(0); assert.ok(b.t > 2 && b.cagr > b.base, JSON.stringify(b)); assert.ok(g(0.005).cagr < b.cagr);
});
test('Cắt lỗ, chốt lời, lọc thị trường: đủ lệnh, lỗ lớn bị cắt, hết điều kiện thì không mua', () => {
  const sig = (b) => ({ entry: b.map((x, i) => i % 50 === 0), exit: b.map((x, i) => i % 50 === 49) }), go = (o) => W.runAll(P, null, 0.001, 'long', null, Object.assign({ sig: sig }, o)).trades;
  const a = go({}), c = go({ sl: 0.05 }), t = go({ tp: 0.05 }); assert.ok(a.length > 500 && c.length > 500);
  const worst = (x) => x.map((y) => y.ret).sort((p, q) => p - q)[Math.floor(x.length * 0.05)]; assert.ok(worst(c) > worst(a) + 0.02, worst(a) + ' ' + worst(c));
  assert.ok(t.filter((x) => x.ret > 0).length / t.length > a.filter((x) => x.ret > 0).length / a.length + 0.05); assert.strictEqual(go({ gate: () => false }).length, 0);
});
test('Bỏ stablecoin, tiền pháp định, token đòn bẩy', () => { ['USDC', 'EUR', 'PAXG', 'BTCUP', 'ETHBEAR'].forEach((x) => assert.ok(W.NOT.test(x), x)); ['BTC', 'ETH', 'LUNA'].forEach((x) => assert.ok(!W.NOT.test(x), x)); });
(async () => { for (const [n, f] of tests) { try { await f(); console.log('✓ ' + n); } catch (e) { console.error('✗ ' + n + '\n' + e.stack); process.exitCode = 1; } } })();
