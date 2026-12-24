// Kiểm thử đua tài sản: node tests/asset-race.test.js
'use strict';
const assert = require('assert');
require('../js/asset-race.js');
const A = globalThis.VST.assetRace;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-9 : e), a + ' ≠ ' + b);
const D = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
const mk = (from, to, fn) => { const o = []; for (let t = from; t <= to; t += 86400) { const w = new Date(t * 1000).getUTCDay(); if (w && w !== 6) o.push({ time: t, close: fn(t) }); } return o; };
const g = (r, t0) => (t) => 100 * Math.pow(1 + r, (t - t0) / (365.25 * 86400));

t('Lãi mỗi năm, tiết kiệm, xuất phát chung', () => {
  const a = mk(D(2018, 1, 1), D(2024, 6, 28), g(0.1, D(2018, 1, 1))), b = mk(D(2020, 1, 1), D(2024, 6, 28), g(0.2, D(2020, 1, 1)));
  const r = A.race([{ id: 'A', bars: a }, { id: 'B', bars: b }], { from: D(2018, 1, 1) / 86400, rate: 0.05 });
  const by = (id) => r.rows.find((x) => x.id === id);
  near(by('A').cagr, 0.1, 1e-3); near(by('B').cagr, 0.2, 1e-3); near(by('save').cagr, 0.05, 1e-6); near(by('A').dd, 0);
  assert.strictEqual(r.from, D(2020, 1, 1) / 86400); assert.deepStrictEqual(r.late, ['B']);
  r.rows.forEach((x) => { near(x.curve[0], 1); assert.strictEqual(x.curve.length, r.grid.length); });
});
t('Lãi theo năm: so với cuối năm trước, năm đầu và năm đang chạy đánh dấu chưa đủ', () => {
  const b = [{ time: D(2020, 5, 4), close: 10 }, { time: D(2020, 12, 31), close: 20 }, { time: D(2021, 12, 31), close: 30 }, { time: D(2022, 3, 1), close: 15 }], y = A.yearly(b);
  assert.deepStrictEqual(y.map((x) => [x.year, x.v, x.part]), [[2020, 1, true], [2021, 0.5, false], [2022, -0.5, true]]);
  assert.strictEqual(A.yearly([{ time: D(2020, 1, 2), close: 10 }, { time: D(2020, 12, 31), close: 20 }, { time: D(2021, 2, 1), close: 20 }])[0].part, false);
});
t('Bảng xếp hạng theo năm: sắp từ cao xuống, bỏ năm thiếu, giữ năm đang chạy', () => {
  const a = mk(D(2020, 6, 1), D(2023, 3, 31), g(0.3, D(2020, 6, 1))), b = mk(D(2019, 1, 1), D(2023, 3, 31), g(0.02, D(2019, 1, 1)));
  const q = A.quilt([{ id: 'A', bars: a }, { id: 'B', bars: b }], 0.05, 10);
  const y = (k) => q.find((x) => x.year === k);
  assert.deepStrictEqual(y(2020).cells.map((c) => c.id), ['save', 'B']); assert.deepStrictEqual(y(2021).cells.map((c) => c.id), ['A', 'save', 'B']);
  assert.ok(y(2023).live && y(2023).cells.length === 3 && y(2023).cells.find((c) => c.id === 'save').v < 0.02);
});
t('Giá ở mốc lưới: lấy phiên gần nhất trước đó', () => {
  const b = [{ time: D(2024, 1, 5), close: 1 }, { time: D(2024, 1, 10), close: 2 }], d = D(2024, 1, 5) / 86400;
  assert.deepStrictEqual(A.atGrid(b, [d - 1, d, d + 4, d + 5, d + 9]), [null, 1, 1, 2, 2]);
  assert.strictEqual(A.race([{ id: 'x', bars: [] }], {}), null);
});
t('Tài sản hai giá: mua theo ask, bán lại theo close', () => {
  const b = mk(D(2021, 12, 1), D(2026, 12, 23), (t) => (t <= D(2021, 12, 24) ? 60.8 : 130.5)).map((x) => Object.assign(x, { ask: x.time <= D(2021, 12, 24) ? 61.5 : 134.5 }));
  const r = A.race([{ id: 'G', bars: b }], { from: D(2021, 12, 24) / 86400 }), x = r.rows[0];
  near(x.curve[0], 60.8 / 61.5); near(x.total, 130.5 / 61.5 - 1); near(x.pay, 61.5); near(x.get, 130.5);
  near(A.yearly(b).find((y) => y.year === 2022).v, 0);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
