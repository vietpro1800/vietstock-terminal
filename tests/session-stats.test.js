// Kiểm thử thống kê trong phiên và qua đêm: node tests/session-stats.test.js
'use strict';
const assert = require('assert');
require('../js/session-stats.js');
const S = globalThis.VST.sessionStats;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-9 : e), a + ' ≠ ' + b);
const VN = 7 * 3600, D0 = Date.UTC(2024, 0, 1) / 1000;

t('Qua đêm × trong phiên = cả ngày', () => {
  const d = [{ time: D0, open: 100, high: 101, low: 99, close: 100 }, { time: D0 + 86400, open: 102, high: 103, low: 100, close: 101 }, { time: D0 + 2 * 86400, open: 100, high: 105, low: 99, close: 104 }];
  const r = S.overnight(d, VN);
  near((1 + r.totalOn) * (1 + r.totalId), 1.04); near(r.overnight.mean, (0.02 + (100 / 101 - 1)) / 2); assert.strictEqual(r.overnight.n, 2); assert.strictEqual(r.intraday.win, 0.5);
  assert.ok(S.hasOpen(d)); assert.ok(!S.hasOpen(d.map((x) => Object.assign({}, x, { open: x.close }))));
});
t('Khoảng trống: xếp đúng nhóm, lấp khi giá chạm lại giá đóng cửa trước', () => {
  const d = [{ open: 100, high: 100, low: 100, close: 100 }, { open: 103, high: 104, low: 99, close: 102 }, { open: 98, high: 100, low: 97, close: 99 }, { open: 99, high: 100, low: 98, close: 99 }];
  const g = S.gaps(d), by = (lo) => g.find((x) => x.lo === lo);
  assert.strictEqual(by(0.02).n, 1); assert.strictEqual(by(0.02).fill, 1); near(by(0.02).oc.mean, 102 / 103 - 1); near(by(0.02).next.mean, 99 / 102 - 1);
  assert.strictEqual(by(-Infinity).n, 1); assert.strictEqual(by(-Infinity).fill, 0); assert.strictEqual(by(-0.003).n, 1); assert.strictEqual(g.reduce((s, x) => s + x.n, 0), 3);
});
t('Theo khung giờ: đường đi, khối lượng, đỉnh đáy, giờ Việt Nam; bỏ ngày thiếu nến', () => {
  const b = [];
  for (let d = 0; d < 30; d++) {
    const base = D0 + d * 86400 + 2 * 3600; let p = 100; // 9:00 giờ VN
    const k = d === 7 ? 2 : 8;
    for (let i = 0; i < k; i++) { const c = p * (i === 0 ? 1.01 : i === 7 ? 1.005 : 1); b.push({ time: base + i * 1800, open: p, high: Math.max(p, c) * (i === 0 ? 1.03 : 1.001), low: Math.min(p, c) * (i === 3 ? 0.95 : 0.999), close: c, volume: i === 0 ? 300 : 100 }); p = c; }
  }
  const r = S.profile(b, { off: VN, firstMin: 30 });
  assert.strictEqual(r.days, 29); assert.strictEqual(r.rows.length, 8); assert.strictEqual(S.hhmm(r.rows[0].slot), '09:00'); assert.strictEqual(S.hhmm(r.rows[7].slot), '12:30');
  near(r.rows[0].r.mean, 0.01); near(r.rows[0].vol, 0.3); near(r.rows[7].path, 1.01 * 1.005 - 1); assert.strictEqual(r.rows[0].hi, 1); assert.strictEqual(r.rows[3].lo, 1);
  near(r.first.upRest.mean, 0.005); assert.strictEqual(r.first.same, 1); assert.strictEqual(S.profile(b.slice(0, 20), { off: VN }), null);
});
t('Giờ New York đổi theo giờ mùa hè', () => {
  assert.strictEqual(S.newYork(Date.UTC(2026, 2, 8, 6, 59) / 1000), -5 * 3600); assert.strictEqual(S.newYork(Date.UTC(2026, 2, 8, 7) / 1000), -4 * 3600);
  assert.strictEqual(S.newYork(Date.UTC(2026, 10, 1, 5, 59) / 1000), -4 * 3600); assert.strictEqual(S.newYork(Date.UTC(2026, 10, 1, 6) / 1000), -5 * 3600);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
