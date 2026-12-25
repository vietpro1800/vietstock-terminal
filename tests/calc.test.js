// Kiểm thử máy tính định giá, vị thế, lãi kép: node tests/calc.test.js
'use strict';
const assert = require('assert');
require('../js/calc.js');
const C = globalThis.VST.calc;
let n = 0, bad = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + e.message); } };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e == null ? 1e-6 : e), a + ' ≠ ' + b);

t('DCF: ROE = chi phí vốn thì tăng trưởng không tạo giá trị, giá trị = EPS năm sau / r', () => {
  [0, 0.05, 0.1].forEach((g) => near(C.dcf({ eps: 1000, g, gL: 0.03, r: 0.12, roe: 0.12, n: 5 }).value, 1000 * (1 + g) / 0.12, 1e-6));
});
t('DCF: ROE > r thì tăng trưởng làm giá trị lớn hơn; r tăng thì giá trị giảm; phần cuối kỳ + các năm = tổng', () => {
  const o = { eps: 1000, g: 0.1, gL: 0.04, r: 0.12, roe: 0.2, n: 5 };
  const a = C.dcf(o);
  assert.ok(C.dcf(Object.assign({}, o, { g: 0.15 })).value > a.value);
  assert.ok(C.dcf(Object.assign({}, o, { r: 0.14 })).value < a.value);
  assert.strictEqual(a.rows.length, 10);
  near(a.rows.reduce((s, x) => s + x.pv, 0) + a.pvTv, a.value, 1e-6);
  assert.strictEqual(C.dcf(Object.assign({}, o, { r: 0.04 })), null);
  assert.strictEqual(C.dcf(Object.assign({}, o, { eps: -5 })), null);
});
t('DCF ngược trả lại đúng tăng trưởng đã dùng', () => {
  const o = { eps: 2000, g: 0.13, gL: 0.04, r: 0.12, roe: 0.22, n: 5 };
  near(C.impliedGrowth(C.dcf(o).value, o).g, 0.13, 1e-6);
  assert.strictEqual(C.impliedGrowth(1e9, o).out, 'high');
  assert.strictEqual(C.impliedGrowth(10, o).out, 'low');
  assert.strictEqual(C.impliedGrowth(20000, Object.assign({}, o, { roe: 0.1 })), null);
});
t('Graham, cổ tức, P/B theo ROE', () => {
  near(C.grahamNumber(2000, 20000), 30000);
  assert.strictEqual(C.grahamNumber(-1, 5), null);
  near(C.grahamGrowth(1000, 0.05, 0.044), 18500);
  near(C.grahamGrowth(1000, 0.4, 0.044), C.grahamGrowth(1000, 0.15, 0.044));
  near(C.ddm({ dps: 100, g: 0.04, gL: 0.04, r: 0.12, n: 5 }).value, 100 * 1.04 / 0.08, 1e-6);
  near(C.pbRoe(10000, 0.2, 0.12, 0.04).pb, 2);
  assert.strictEqual(C.pbRoe(10000, 0.03, 0.12, 0.04), null);
});
t('Gộp các cách: chỉ lấy cách được chọn và có số; biên an toàn', () => {
  const l = C.valueAll({ price: 20000, eps: 2000, bvps: 12000, dps: 0, g: 0.1, gL: 0.04, r: 0.12, n: 5, pe: 12, peLo: 9, peHi: 15, y: 0.08 });
  assert.strictEqual(l.length, 6);
  const by = (id) => l.find((x) => x.id === id);
  near(by('pe').value, 2200 * 12); near(by('pe').lo, 2200 * 9); near(by('pe').hi, 2200 * 15);
  assert.strictEqual(by('ddm').value, null); assert.ok(by('ddm').why);
  l.filter((x) => x.value).forEach((x) => assert.ok(x.lo <= x.value && x.hi >= x.value, x.id));
  const b = C.blend(l, ['pe', 'graham', 'ddm'], 20000, 0.25);
  assert.strictEqual(b.n, 2);
  near(b.value, (by('pe').value + by('graham').value) / 2); near(b.buy, b.value * 0.75); near(b.upside, b.value / 20000 - 1);
  assert.strictEqual(C.blend(l, ['ddm'], 1, 0), null);
  C.valueAll({ price: 1, eps: -1, bvps: 0, g: 0, gL: 0.04, r: 0.12 }).forEach((x) => assert.strictEqual(x.value, null));
});
t('Gợi ý từ lịch sử quý và chuỗi P/E', () => {
  const rows = [];
  for (let y = 2018; y <= 2025; y++) for (let q = 1; q <= 4; q++) rows.push({ year: y, quarter: q, eps: 1000 * Math.pow(1.1, y - 2018 + q / 4), bvps: 6000 * Math.pow(1.08, y - 2018 + q / 4) });
  const h = C.fromHistory(rows);
  near(h.gEps.g, 0.1, 1e-9); near(h.gBv.g, 0.08, 1e-9); near(h.g, 0.08, 1e-9);
  assert.strictEqual(h.period, 'quý 4/2025');
  const bars = []; for (let d = 0; d < 900; d++) bars.push({ time: Date.UTC(2023, 0, 1) / 1000 + d * 86400, close: 20 });
  const p = C.peSeries(bars, rows, 1000, 45);
  assert.strictEqual(p.pts.length, 900);
  assert.ok(p.pts[0][1] > p.last && p.p25 <= p.median && p.median <= p.p75);
  // Quý 4/2022 (hết 31/12) chỉ có hiệu lực sau 45 ngày: ngày 1/1/2023 vẫn dùng quý 3/2022.
  near(p.pts[0][1], 20000 / rows.find((r) => r.year === 2022 && r.quarter === 3).eps, 1e-9);
  assert.strictEqual(C.fromHistory([]), null);
  const dl = []; for (let d = 0; d < 300; d++) dl.push({ date: new Date(Date.UTC(2024, 0, 1) + d * 86400000).toISOString().slice(0, 10), v: d < 100 ? 5 : d === 200 ? -3 : 10 });
  const pd = C.peDaily(dl, Date.UTC(2024, 1, 1) / 1000); assert.strictEqual(pd.pts.length, 268); assert.strictEqual(pd.median, 10); assert.strictEqual(pd.last, 10); near(pd.rank, 69 / 268, 1e-9);
  assert.strictEqual(C.peDaily(dl.slice(0, 20), 0), null); assert.strictEqual(C.peDaily(null, 0), null);
});
t('Khối lượng: lỗ khi cắt không vượt mức cho phép, tròn lô, giới hạn vốn', () => {
  const o = { capital: 100e6, risk: 0.01, entry: 25000, stop: 23500, target: 29500, feeBuy: 0.0015, feeSell: 0.0015, tax: 0.001, lot: 100, maxWeight: 1 };
  const p = C.position(o);
  assert.strictEqual(p.qty % 100, 0); assert.strictEqual(p.qty, 600);
  assert.ok(p.loss <= 1e6 && p.loss > 0.9e6); assert.strictEqual(p.limited, 'risk');
  assert.ok(p.r > 2.5 && p.r < 3); near(p.winNeed, 1 / (1 + p.r), 1e-9);
  near(p.breakeven * (1 - 0.0025), 25000 * 1.0015, 1e-6);
  const c = C.position(Object.assign({}, o, { stop: 24900, maxWeight: 0.2 }));
  assert.strictEqual(c.limited, 'cash'); assert.ok(c.value <= 20e6);
  assert.ok(C.position(Object.assign({}, o, { stop: 26000 })).error);
  assert.strictEqual(C.position(Object.assign({}, o, { capital: 5e6 })).qty, 0);
  near(C.position(Object.assign({}, o, { capital: 5e6 })).minCapital, p.perLot / 0.01, 1e-6);
  near(C.position(Object.assign({}, o, { capital: 5e6, maxWeight: 0.1 })).minCapital, 25000 * 100 * 1.0015 / 0.1, 1e-3);
});
t('Bán khống + đòn bẩy: chiều lãi lỗ và giá cháy', () => {
  const p = C.position({ capital: 1000, risk: 0.02, entry: 100, stop: 105, target: 85, side: -1, lot: 0.001, leverage: 10, feeBuy: 0.0005, feeSell: 0.0005 });
  assert.ok(p.qty > 3.8 && p.qty < 4); assert.ok(p.gain > 0 && p.r > 2.9);
  near(p.liq, 100 * (1 + 0.1 - 0.005), 1e-9);
  near(C.liquidation(100, 5, 1, 0), 80);
});
t('Trung bình giá, chuỗi thua, Kelly, ký quỹ', () => {
  near(C.average(1000, 30, 1000, 20).avg, 25);
  near(C.needQty(1000, 30, 20, 25), 1000); assert.strictEqual(C.needQty(1000, 30, 20, 19), null);
  near(C.losingStreak(0.5, 1).need, 1);
  near(C.kelly(0.5, 2), 0.25); near(C.expectancy(0.4, 2), 0.2);
  near(C.streakProb(0.5, 1, 1), 0.5); near(C.streakProb(0.5, 2, 2), 0.25); near(C.streakProb(0.5, 2, 3), 0.375);
  const m = C.margin(100, 100, 0.35, 0.3, 0.12, 365);
  near(m.ratio, 0.5); near(m.dropCall, 100 / 0.65 / 200 - 1, 1e-9); assert.ok(m.dropForce < m.dropCall); near(m.interest, 12); near(m.hurdle, 0.06);
  near(C.floorGap(100, 0.07, 2, 0.5).pct, 0.93 * 0.93 - 1, 1e-9);
});
t('Giả lập lệnh: lợi thế dương thì trung vị lãi, rủi ro lớn thì tụt sâu hơn', () => {
  const a = C.simulateTrades({ p: 0.5, b: 2, risk: 0.01, n: 100, paths: 600 }), b = C.simulateTrades({ p: 0.5, b: 2, risk: 0.1, n: 100, paths: 600 });
  assert.ok(a.q[50][100] > 1 && b.ddMed > a.ddMed && a.q[5][100] <= a.q[95][100] && a.q[50].length === 101);
});
t('Lãi kép: khớp công thức, giải ngược, rút dần', () => {
  near(C.compound({ start: 100, monthly: 0, rate: 0.1, years: 10 }).value, 100 * Math.pow(1.1, 10), 1e-6);
  const i = Math.pow(1.12, 1 / 12) - 1;
  near(C.compound({ start: 0, monthly: 10, rate: 0.12, years: 5 }).value, 10 * (Math.pow(1 + i, 60) - 1) / i, 1e-6);
  const o = { start: 50, monthly: 5, rate: 0.1, years: 10, stepUp: 0.05, inflation: 0.03 };
  const v = C.compound(o);
  near(C.monthlyFor(v.value, o), 5, 1e-9); near(C.rateFor(v.value, o), 0.1, 1e-9); assert.strictEqual(C.monthsTo(v.value - 1e-9, o), 120);
  assert.ok(v.real < v.value); near(v.invested + v.interest, v.value, 1e-9);
  assert.strictEqual(C.monthsTo(1e9, { start: 0, monthly: 0, rate: 0.1 }), null);
  assert.strictEqual(C.drawdown({ start: 120, spend: 10, rate: 0, inflation: 0 }).months, 12);
  assert.ok(C.drawdown({ start: 1000, spend: 1, rate: 0.08, inflation: 0.04 }).forever);
});
t('ATR và các mức cắt lỗ gợi ý nằm đúng phía', () => {
  const bars = []; for (let i = 0; i < 80; i++) bars.push({ time: i, open: 100, high: 102, low: 98, close: 100 });
  near(C.atr(bars, 14), 4, 1e-9); assert.strictEqual(C.atr(bars.slice(0, 5), 14), null);
  const a = C.stopLevels(bars, 100, 1), b = C.stopLevels(bars, 100, -1);
  assert.ok(a.length >= 5 && a.every((x) => x.price < 100)); assert.ok(b.length >= 5 && b.every((x) => x.price > 100));
  near(a.find((x) => x.id === 'atr2').price, 92, 1e-9);
});
console.log(n + '/' + (n + bad) + ' đạt');
process.exit(bad ? 1 : 0);
