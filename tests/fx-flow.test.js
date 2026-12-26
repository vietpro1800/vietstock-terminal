// Kiểm thử ba khối riêng của Forex & Vàng (js/fx-flow.js): node tests/fx-flow.test.js
const assert = require('assert'), path = require('path');
['macro.js', 'forex.js', 'fx-flow.js'].forEach((f) => require(path.join(__dirname, '..', 'js', f)));
const V = globalThis.VST, F = V.fxFlow, tests = [], test = (n, f) => tests.push([n, f]), near = (a, b, e) => assert.ok(Math.abs(a - b) < (e || 1e-6), a + ' khác ' + b);
const DAY = 86400000, iso = (t) => new Date(t).toISOString().slice(0, 10);
const row = (code, d, l, s, oi) => ({ cftc_contract_market_code: code, report_date_as_yyyy_mm_dd: d + 'T00:00:00.000', open_interest_all: String(oi), noncomm_positions_long_all: String(l), noncomm_positions_short_all: String(s) });

test('COT: đọc, xếp cũ → mới, bỏ dòng thiếu số và mã lạ', () => {
  const t0 = Date.UTC(2026, 8, 1), rows = [];
  for (let i = 0; i < 12; i++) rows.unshift(row('088691', iso(t0 + i * 7 * DAY), 100 + i, 50, 1000));
  rows.push(row('088691', '2026-12-08', '', 5, 1000), row('999999', '2026-12-08', 1, 1, 10), row('099741', '2026-12-08', 1, 1, 10), null);
  const c = F.parseCot(rows);
  assert.deepStrictEqual(Object.keys(c), ['XAU']); // Euro chỉ một dòng: chưa đủ để vẽ
  assert.strictEqual(c.XAU.d.length, 12); assert.strictEqual(c.XAU.net[0], 50); assert.strictEqual(c.XAU.net[11], 61);
  assert.deepStrictEqual(F.parseCot({ error: 1 }), {});
});
test('COT: tuần lễ có hai báo cáo thì vẫn so với báo cáo cách khoảng 7 ngày', () => {
  const ds = ['2026-12-01', '2026-12-08', '2026-12-14', '2026-12-16', '2026-12-21']; // ngày thật của CFTC cuối năm 2026
  assert.strictEqual(F.backIndex(ds, 4, 7), 2); assert.strictEqual(F.backIndex(ds, 3, 7), 1);
  assert.strictEqual(F.backIndex(['2026-10-01', '2026-12-21'], 1, 7), -1);
  const s = F.cotStat({ d: ds, long: [10, 20, 30, 99, 40], short: [20, 20, 10, 10, 10], net: [-10, 0, 20, 89, 30], oi: [100, 100, 100, 100, 200] });
  assert.strictEqual(s.chg, 10); near(s.pct, 15); near(s.longPct, 80); assert.strictEqual(s.rank, 75); assert.strictEqual(s.flip, '2026-12-08'); assert.strictEqual(s.chg4, null);
});
test('Tỷ giá Frankfurter đổi về USD một đơn vị, giá tuần khớp ngày báo cáo', () => {
  const w = F.parseRates([{ date: '2026-12-14', base: 'USD', quote: 'XAU', rate: 0.00027166 }, { date: '2026-12-21', base: 'USD', quote: 'XAU', rate: 0.00027625 }, { date: '2026-12-21', base: 'USD', quote: 'JPY', rate: 150 }, { date: 'x', base: 'USD', quote: 'XAU', rate: 1 }, { date: '2026-12-21', base: 'EUR', quote: 'XAU', rate: 1 }]);
  assert.deepStrictEqual(w.d, ['2026-12-14', '2026-12-21']); near(w.r.XAU[0], 3681.07, 0.01); assert.strictEqual(w.r.JPY[0], null);
  const p = F.priceAt(w, 'XAU', ['2026-12-16', '2026-12-21', '2026-12-27', '2026-12-29'], 1);
  near(p[0], 3681.07, 0.01); near(p[1], 3619.91, 0.01); near(p[2], 3619.91, 0.01); assert.strictEqual(p[3], null);
  near(F.priceAt(w, 'JPY', ['2026-12-22'], 100)[0], 0.66667, 1e-4);
});
test('DXY theo tuần trùng với công thức của trang Vĩ mô', () => {
  const q = { EUR: 0.93, JPY: 155, GBP: 0.79, CAD: 1.4, SEK: 10.4, CHF: 0.88 }, w = F.parseRates(Object.keys(q).map((k) => ({ date: '2026-12-21', base: 'USD', quote: k, rate: q[k] })));
  near(F.priceAt(w, 'USD', ['2026-12-22'], 1)[0], V.macro.dxy(q), 1e-6);
});
test('Tỷ lệ vàng / bạc: chuỗi, thứ hạng, cao thấp', () => {
  const rows = [], t0 = Date.UTC(2010, 0, 4);
  for (let i = 0; i < 100; i++) rows.push({ date: iso(t0 + i * 7 * DAY), base: 'USD', quote: 'XAU', rate: 0.001 }, { date: iso(t0 + i * 7 * DAY), base: 'USD', quote: 'XAG', rate: 0.001 * (50 + i) });
  rows.push({ date: '2012-01-02', base: 'USD', quote: 'XAU', rate: 0.001 });
  const s = F.ratioSeries(F.parseRates(rows)); assert.strictEqual(s.v.length, 100); near(s.v[0], 50);
  const t = F.ratioStat(s, 100); near(t.rank, 50 / 99 * 100, 0.01); near(t.avg, 99.5); assert.strictEqual(t.loD, '2010-01-04'); near(t.hi, 149);
  assert.strictEqual(F.ratioStat({ d: [], v: [] }, 80), null);
});
test('Kim loại: % thay đổi tính từ ngày của giá mới, bỏ cuối tuần', () => {
  const rows = [['2025-12-23', 20], ['2026-12-17', 38], ['2026-12-23', 39], ['2026-12-24', 40], ['2026-12-25', 41], ['2026-12-26', 77]].map((x) => ({ date: x[0], base: 'USD', quote: 'XAG', rate: 1 / x[1] })), d = F.parseRates(rows);
  let r = F.metalRow(d, 'XAG'); near(r.now, 41); assert.strictEqual(r.date, '2026-12-25'); near(r.d1, 2.5); near(r.y1, 105); near(r.fromHi, 0);
  r = F.metalRow(d, 'XAG', { px: 42, at: Date.UTC(2026, 11, 26, 9) }); near(r.d1, 5); // thứ Bảy: vẫn là phiên thứ Sáu so với thứ Năm
  r = F.metalRow(d, 'XAG', { px: 42, at: Date.UTC(2026, 11, 28, 9) }); near(r.d1, (42 / 41 - 1) * 100); // thứ Hai so với thứ Sáu
  assert.strictEqual(F.metalRow(d, 'XPT'), null);
});
test('Biên độ: 20 phiên gần nhất so với cả năm', () => {
  const dates = [], eur = []; let p = 1;
  for (let i = 0; i < 200; i++) { dates.push(iso(Date.UTC(2026, 0, 1) + i * DAY)); p *= i % 2 ? 1 + (i >= 180 ? 0.01 : 0.005) : 1 / (1 + (i >= 180 ? 0.01 : 0.005)); eur.push(1 / p); }
  const r = F.ranges(['EURUSD', 'USDJPY'], { dates: dates, rates: { EUR: eur } }); assert.strictEqual(r.length, 1); assert.ok(r[0].x > 1.7 && r[0].x < 1.95); assert.ok(r[0].pips > 90 && r[0].pips < 110);
});
test('Nguồn: gọi đúng địa chỉ, giữ bản cũ khi lỗi, giá sống cũ thì bỏ', async () => {
  const kv = {}, store = { get: async (k) => kv[k], set: async (k, v) => { kv[k] = v; } }, urls = []; let bad = false;
  const get = async (u) => { urls.push(u); if (bad) throw new Error('x'); if (/cftc/.test(u)) { const o = []; for (let i = 0; i < 20; i++) o.push(row('084691', iso(Date.UTC(2026, 7, 4) + i * 7 * DAY), 5, 3, 10)); return o; } if (/gold-api/.test(u)) return { price: 40, updatedAt: /XAU/.test(u) ? '2020-01-01T00:00:00Z' : new Date().toISOString() }; return [{ date: '2026-12-21', base: 'USD', quote: 'XAG', rate: 0.02 }]; };
  const s = new V.FxFlowSource({ get: get, kv: store }), a = await s.cot();
  assert.strictEqual(a.data.cot.XAG.net[0], 2); assert.ok(urls[0].includes('6dca-aqww') && urls[1].includes('group=week')); assert.strictEqual(a.stale, false);
  bad = true; kv['fxf.cot.v1'].at = 0; assert.strictEqual((await s.cot()).stale, true); await assert.rejects(s.metals()); bad = false;
  const l = await s.live(); assert.strictEqual(l.XAU, null); assert.strictEqual(l.XAG.px, 40);
});

(async () => { for (const [n, f] of tests) { try { await f(); console.log('✓ ' + n); } catch (e) { console.error('✗ ' + n + '\n' + e.stack); process.exitCode = 1; } } })();
