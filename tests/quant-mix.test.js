// Kiểm thử js/quant-mix.js: gộp đường vốn đúng cách tính tay, chia lại vốn, tương quan, kết luận.
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['indicators', 'backtest', 'quant-mix'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const M = VST.quantMix, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + a + ' khác ' + b);
const T0 = Date.UTC(2026, 0, 5) / 1000, eq = (v, from) => v.map((x, i) => ({ time: T0 + (i + (from || 0)) * 86400, value: x * 1e6 }));
let seed = 3; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
// Không chia lại: trung bình cộng của hai đường quy về 1; vốn từng chiến lược khác nhau cũng không ảnh hưởng.
const a = [1, 1.1, 1.2, 0.9], b = [2, 2, 2.4, 3]; let c = M.combine([eq(a), eq(b)], { rebalance: false }); c.total.forEach((v, i) => near(v, (a[i] + b[i] / 2) / 2));
// Khác ngày bắt đầu: tính từ ngày chung đầu tiên, quy về 1 tại đó.
c = M.combine([eq(a), eq([5, 5, 10], 1)], { rebalance: false }); assert.strictEqual(c.time.length, 3); near(c.total[0], 1); near(c.total[2], (0.9 / 1.1 + 2) / 2);
// Thiếu một phiên thì giữ giá trị trước đó.
const gap = eq([1, 1.5, 2]); gap.splice(1, 1); c = M.combine([eq([1, 1, 1]), gap], { rebalance: false }); near(c.total[1], 1); near(c.total[2], 1.5);
// Chia lại mỗi tháng: sang tháng 2 (phiên thứ 27 từ 5/1) hai phần bằng nhau, không phí thì tổng không đổi lúc chia, có phí thì giảm đúng phần chuyển.
const up = Array.from({ length: 40 }, (_, i) => 1 + i / 100), flat = up.map(() => 1), k = 27, r0 = M.combine([eq(up), eq(flat)], { rebalance: true, cost: 0 }), tk = (up[k] + 1) / 2;
near(r0.total[k], tk); near(r0.total[39], tk / 2 * (up[39] / up[k]) + tk / 2); near(M.combine([eq(up), eq(flat)], { rebalance: true, cost: 0.003 }).total[k], tk - (up[k] / 2 - tk / 2) * 0.006);
// Tương quan: giống hệt = 1, ngược nhau = −1, không đổi = null.
const w = [1]; for (let i = 1; i < 300; i++) w.push(w[i - 1] * (1 + (rnd() - 0.5) * 0.02)); const inv = [1]; for (let i = 1; i < 300; i++) inv.push(inv[i - 1] * (2 - w[i] / w[i - 1]));
const cr = M.correl([w, w.map((x) => x * 3), inv, w.map(() => 1)]); near(cr[0][1], 1); near(cr[0][2], -1); assert.strictEqual(cr[0][3], null);
// Hai chiến lược cùng lãi, độc lập: chạy chung sụt nhẹ hơn, Sharpe cao hơn và được kết luận như vậy; hai bản giống hệt thì báo đi cùng nhau.
const mk = () => { const o = [1]; for (let i = 1; i < 750; i++) o.push(o[i - 1] * (1.0006 + (rnd() - 0.5) * 0.02)); return eq(o); }, s1 = mk(), s2 = mk(), s3 = mk();
const r = M.analyse([s1, s2, s3], { cost: 0 }); assert.ok(r.mix.sharpe > Math.max(...r.each.map((x) => x.sharpe)) - 0.2 && Math.abs(r.mix.maxDrawdown) < Math.max(...r.each.map((x) => Math.abs(x.maxDrawdown)))); assert.ok(Math.abs(r.avgCorrel) < 0.2); assert.strictEqual(r.without.length, 3);
const q = M.analyse([s1, s1], {}); assert.ok(/cùng nhau/.test(M.verdict(q, ['A', 'B']).text)); assert.strictEqual(q.without, null);
const m = (cagr, dd, sh) => ({ cagr: cagr, maxDrawdown: dd, sharpe: sh }), v = (x, e) => M.verdict({ mix: x, each: e, best: 0, avgCorrel: 0.2 }, ['A', 'B']).cls;
assert.strictEqual(v(m(0.1, -0.1, 1.2), [m(0.12, -0.2, 0.9), m(0.02, -0.2, 0.2)]), 'up'); assert.strictEqual(v(m(-0.01, -0.1, -0.1), [m(0.01, -0.2, 0.1), m(-0.03, -0.2, -0.3)]), 'down'); assert.strictEqual(v(m(0.05, -0.2, 0.4), [m(0.12, -0.2, 0.9), m(0.02, -0.2, 0.2)]), 'ref');
// Từ lúc lưu: tính từ giá đóng cửa ngày lưu; bản lưu trên trình duyệt lấy giờ trong id; lưu hôm nay thì 0 phiên; không biết ngày thì null.
const e5 = eq([1, 1.1, 1.2, 1.5, 1.8]), ms = (T0 + 2 * 86400 + 3600) * 1000, x1 = M.since(e5, { id: 5, at: ms }, eq([10, 10, 10, 11, 12])); assert.strictEqual(x1.sessions, 2); near(x1.ret, 0.5); near(x1.bench, 0.2);
near(M.since(e5, { id: 'l' + ms.toString(36) }).ret, 0.5); assert.strictEqual(M.since(e5, { id: 'l' + ((T0 + 9 * 86400) * 1000).toString(36) }).sessions, 0); assert.strictEqual(M.since(e5, { id: 7 }), null);
console.log('đạt');
