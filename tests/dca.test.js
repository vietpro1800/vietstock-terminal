// Kiểm thử tích sản: node tests/dca.test.js
'use strict';
const assert = require('assert');
require('../js/dca.js');
const D = globalThis.VST.dca;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.message); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-6 : e), a + ' ≠ ' + b);
const mk = (from, days, fn) => { const out = []; for (let d = 0; d < days; d++) { const time = Date.UTC(from, 0, 1) / 1000 + d * 86400, w = new Date(time * 1000).getUTCDay(); if (w && w !== 6) out.push({ time, close: fn(d) }); } return out; };

t('Ngày mua: phiên đầu từ ngày đã chọn, mỗi tháng một lần', () => {
  const b = mk(2024, 366, () => 10);
  const x = D.buyDays(b, 10).map((i) => new Date(b[i].time * 1000));
  assert.strictEqual(x.length, 12);
  x.forEach((d) => assert.ok(d.getUTCDate() >= 10 && d.getUTCDate() <= 12));
  assert.strictEqual(D.buyDays(mk(2024, 20, () => 1), 28).length, 0);
});
t('Giá đứng yên: tích sản hòa vốn, gửi tiết kiệm có lãi đúng lãi suất', () => {
  const r = D.run(mk(2020, 1096, () => 20), { monthly: 100, day: 1, rate: 0.06, dip: 0.15 });
  const by = (id) => r.sets.find((s) => s.id === id);
  near(by('dca').profit, 0, 1e-9); near(by('dca').irr, 0, 1e-6); near(by('save').irr, 0.06, 1e-4); near(by('lump').profit, 0, 1e-9);
  near(by('dip').value, by('save').value, 1e-6); assert.strictEqual(r.dipBuys, 0); near(r.avgCost, 20, 1e-9);
  near(r.invested, 100 * r.months, 1e-9);
});
t('Giá tăng đều 12%/năm: lợi suất nội bộ của tích sản ≈ 12%, mua một lần lãi hơn', () => {
  const r = D.run(mk(2015, 3653, (d) => 10 * Math.pow(1.12, d / 365.25)), { monthly: 1, day: 5, rate: 0.05 });
  near(r.sets[0].irr, 0.12, 1e-3); assert.ok(r.sets[3].profit > r.sets[0].profit); assert.ok(r.avgCost < r.last);
});
t('Chỉ mua khi giảm sâu: mua ở vùng giá thấp', () => {
  const r = D.run(mk(2020, 1461, (d) => (d > 500 && d < 700 ? 60 : 100)), { monthly: 1, day: 1, rate: 0, dip: 0.2 });
  const dip = r.sets.find((s) => s.id === 'dip'), dca = r.sets[0];
  assert.ok(r.dipBuys >= 6 && dip.profit > dca.profit);
});
t('Lăn mọi điểm bắt đầu và IRR', () => {
  const r = D.rolling(mk(2010, 3653, (d) => 10 * Math.pow(1.1, d / 365.25)), 3, 1, 0);
  assert.ok(r.n > 70 && r.pLoss === 0 && r.worst <= r.median && r.median <= r.best);
  r.list.forEach((x) => near(x.irr, 0.1, 2e-3));
  assert.strictEqual(D.rolling(mk(2024, 300, () => 1), 3), null);
  near(D.xirr([[0, -100], [365.25 * 86400, 110]]), 0.1, 1e-9);
});
t('Tài sản hai giá (vàng SJC): mỗi lần mua trả giá bán ra, giá trị tính theo giá mua vào', () => {
  const b = mk(2020, 1096, () => 100).map((x) => Object.assign(x, { ask: 104 })), r = D.run(b, { monthly: 1, day: 1, rate: 0, dip: 0.15 });
  const by = (id) => r.sets.find((s) => s.id === id);
  near(by('dca').profit, 100 / 104 - 1, 1e-9); near(by('lump').profit, 100 / 104 - 1, 1e-9); near(by('save').profit, 0, 1e-9);
  near(r.avgCost, 104, 1e-9); near(r.units, r.invested / 104, 1e-9); near(r.last, 100);
  const c = mk(2020, 1096, () => 100).map((x, i) => Object.assign(x, i > 400 ? { close: 70, ask: 80 } : { ask: 104 })), d = D.run(c, { monthly: 1, day: 1, rate: 0, dip: 0.2 });
  near(d.sets[1].value, (d.invested - d.dipCash) * 70 / 80 + d.dipCash, 1e-9); assert.ok(d.dipBuys > 0);
  D.rolling(b, 1, 1, 0).list.forEach((x) => near(x.profit, 100 / 104 - 1, 1e-9));
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
