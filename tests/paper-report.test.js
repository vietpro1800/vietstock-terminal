// Kiểm thử báo cáo danh mục giả lập (js/paper-report.js). Chạy: node tests/paper-report.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'paper-report.js'));
const R = VST.paperReport;
const f = { money: (v) => Math.round(v) + ' đ', signed: (v) => (v > 0 ? '+' : '') + Math.round(v) + ' đ', pct: (v) => (v * 100).toFixed(2) + '%', short: (v) => (v / 1e6).toFixed(1) + ' tr', date: (t) => new Date(t * 1000).toISOString().slice(0, 10), qty: (s, n) => String(n), sym: (s) => s, price: (v) => v.toFixed(2) };
const t0 = 1767225600, nav = [0, 1, 2, 3].map((i) => ({ time: t0 + i * 86400, value: 1e8 + i * 1e6 })), bench = nav.map((p) => ({ time: p.time, value: 1e8 - (p.time - t0) / 86400 * 5e5 }));
const trade = (i) => ({ symbol: 'S' + i, entryTime: t0, exitTime: t0 + 86400, entryPrice: 10, exitPrice: 11, pnl: 1e5, pnlPct: 0.1, reason: 'signal' });
const d = { name: 'Thử', desc: 'MA', stats: [['Lãi/lỗ', '+3 tr', 'up']], nav: nav, bench: bench, capital: 1e8, positions: [{ symbol: 'HPG', shares: 100, entryPrice: 25, price: 26, value: 2.6e6, pnl: 1e5, pnlPct: 0.04, entryTime: t0 }],
  trades: Array.from({ length: 30 }, (_, i) => trade(i)), years: [{ year: 2026, months: [0.01, null, -0.02, null, null, null, null, null, null, null, null, null], total: -0.01 }], reasons: { signal: 'Tín hiệu' }, fmt: f, created: t0 };
let n = 0;
const r = R.build(d), h = R.render(r, { logo: 'x.png' });
assert.strictEqual(r.trades.length, 15); assert.strictEqual(r.nTrades, 30); n++;
assert.ok(!/undefined|NaN|\[object/.test(h)); assert.ok(h.includes('<svg') && h.includes('Thử') && h.includes('Tín hiệu') && h.includes('HPG')); n++;
assert.strictEqual(R.build(Object.assign({}, d, { positions: Array(10).fill(d.positions[0]) })).trades.length, 6); n++;
assert.strictEqual(R.build(null), null); assert.strictEqual(R.build({ fmt: f }), null); n++;
const empty = R.render(R.build(Object.assign({}, d, { nav: nav.slice(0, 1), positions: [], trades: [], years: [] })));
assert.ok(empty.includes('Biểu đồ cần') && empty.includes('Không nắm giữ') && empty.includes('Chưa có giao dịch')); n++;
console.log(n + ' kiểm thử đạt');
