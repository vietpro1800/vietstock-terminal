// Kiểm thử thẻ thị trường trang Tổng quan: độ rộng 3 sàn (js/overview.js boardRows/breadthBy, data.js MarketSnapshotSource.parse),
// tác động chỉ số (js/impact.js) và Radar (js/radar.js): node tests/market.test.js
const path = require('path');
globalThis.window = globalThis;
['overview.js', 'impact.js', 'radar.js', 'data.js', 'priceboard.js'].forEach((f) => require(path.join(__dirname, '..', 'js', f)));
const VST = globalThis.VST;
const ov = VST.overview, im = VST.impact, rd = VST.radar;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }
function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }

// ---------- Giá cả sàn + độ rộng ----------

test('MarketSnapshotSource.parse: chỉ lấy cổ phiếu, giá nghìn đồng, GTGD đồng', function () {
  const rows = VST.MarketSnapshotSource.parse({ data: [
    { code: 'HPG', floor: 'HOSE', type: 'STOCK', basicPrice: 26.5, ceilingPrice: 28.35, floorPrice: 24.65, close: 27, nmVolume: 1e6, nmValue: 2.7e10 },
    { code: 'E1VFVN30', floor: 'HOSE', type: 'IFC', basicPrice: 20, close: 20 },
    { code: 'SHS', floor: 'HNX', type: 'STOCK', basicPrice: 15, close: 14.5, nmVolume: 2e6, nmValue: 29000000 },
  ] }, 'HOSE');
  eq(Object.keys(rows).join(), 'HPG,SHS');
  eq(rows.HPG.exchange, 'hose'); eq(rows.HPG.ref, 26.5); eq(rows.HPG.value, 2.7e10);
  eq(rows.SHS.exchange, 'hnx'); eq(rows.SHS.value, 2.9e10, 'GTGD theo nghìn đồng → nhân 1.000');
  eq(rows.HPG.ptVol, null, 'không có trường thỏa thuận → null');
  const pt = VST.MarketSnapshotSource.parse({ data: [{ code: 'VIC', floor: 'HOSE', type: 'STOCK', basicPrice: 40, close: 40, nmVolume: 1e6, nmValue: 4e10, ptVolume: 2e5, ptValue: 8.2e9 },
    { code: 'MSN', floor: 'HOSE', type: 'STOCK', basicPrice: 60, close: 60, nmVolume: 1e6, nmValue: 6e10, ptVolume: 0, ptValue: 0 }] }, 'HOSE');
  eq(pt.VIC.ptVol, 2e5); eq(pt.VIC.ptValue, 8.2e9, 'GT thỏa thuận theo đồng'); eq(pt.MSN.ptVol, 0, 'không có lệnh = 0');
  const dong = VST.MarketSnapshotSource.parse({ data: [{ code: 'AAA', basicPrice: 26500, close: 27000 }, { code: 'BBB', basicPrice: 15000, close: 15000 }] }, 'UPCOM');
  eq(dong.AAA.close, 27, 'giá theo đồng → chia 1.000'); eq(dong.AAA.exchange, 'upcom');
});

test('boardRows: dữ liệu cùng phiên; phiên trước làm tham chiếu + realtime', function () {
  const snap = {
    AAA: { symbol: 'AAA', exchange: 'hose', ref: 10, ceil: 10.7, floor: 9.3, close: 10.7, value: 5e9 },
    BBB: { symbol: 'BBB', exchange: 'hnx', ref: 20, ceil: 22, floor: 18, close: 19, value: 1e9 },
  };
  const same = ov.boardRows(snap, {}, true, VST.priceboard.priceLimits);
  eq(same.find((r) => r.symbol === 'AAA').price, 10.7);
  // Phiên trước: tham chiếu = giá đóng cửa; chỉ mã có realtime mới có giá.
  const prev = ov.boardRows(snap, { BBB: { price: 20.5, change: 1.5, totalVol: 1000 } }, false, VST.priceboard.priceLimits);
  const a = prev.find((r) => r.symbol === 'AAA'), b = prev.find((r) => r.symbol === 'BBB');
  eq(a.price, null); eq(a.ref, 10.7); eq(a.ceil, VST.priceboard.priceLimits(10.7, 'hose').ceil);
  eq(b.ref, 19); eq(b.price, 20.5); eq(b.value, 1000 * 20.5 * 1000);
});

test('breadthBy: đếm tăng/giảm/đứng, trần/sàn theo sàn; mã chưa khớp không tính', function () {
  const rows = [
    { symbol: 'A', exchange: 'hose', ref: 10, price: 10.7, ceil: 10.7, floor: 9.3, value: 1 },
    { symbol: 'B', exchange: 'hose', ref: 10, price: 10.2, ceil: 10.7, floor: 9.3, value: 2 },
    { symbol: 'C', exchange: 'hose', ref: 10, price: 9.3, ceil: 10.7, floor: 9.3, value: 3 },
    { symbol: 'D', exchange: 'hose', ref: 10, price: 10, ceil: 10.7, floor: 9.3, value: 4 },
    { symbol: 'E', exchange: 'hose', ref: 10, price: null, ceil: 10.7, floor: 9.3, value: 0 },
    { symbol: 'F', exchange: 'upcom', ref: 5, price: 4.9, ceil: 5.7, floor: 4.3, value: 5 },
  ];
  const b = ov.breadthBy(rows);
  eq([b.hose.up, b.hose.flat, b.hose.down, b.hose.ceil, b.hose.floor, b.hose.total, b.hose.listed].join(), '2,1,1,1,1,4,5');
  eq(b.hose.value, 10); eq(b.upcom.down, 1); eq(b.hnx.total, 0);
  eq(ov.dateKey(Date.UTC(2026, 11, 4) / 1000 - 7 * 3600), '2026-12-04');
});

// ---------- Tác động chỉ số ----------

test('vnindex: tổng điểm tác động = mức thay đổi của chỉ số vốn hóa', function () {
  const shares = { A: 1e9, B: 5e8, C: 2e9 };
  const rows = [{ symbol: 'A', ref: 20, price: 21 }, { symbol: 'B', ref: 50, price: 48 }, { symbol: 'C', ref: 10, price: null }];
  const cap = (k) => rows.reduce((s, r) => s + (k === 'ref' ? r.ref : (r.price || r.ref)) * shares[r.symbol], 0);
  const iRef = 1250;
  const iNow = iRef * cap('now') / cap('ref'); // chỉ số vốn hóa đúng định nghĩa
  const r = im.vnindex(rows, shares, iRef);
  near(r.total, iNow - iRef, 1e-9, 'tổng điểm');
  eq(r.list.length, 2, 'mã chưa khớp không có điểm');
  near(r.list.find((x) => x.symbol === 'A').points, iRef * 1 * 1e9 / cap('ref'), 1e-9);
  eq(im.vnindex(rows.concat([{ symbol: 'X', ref: 5, price: 6 }]), shares, iRef).missing.join(), 'X');
  const t = im.top(r.list, 1);
  eq(t.up[0].symbol, 'A'); eq(t.down[0].symbol, 'B');
});

test('capWeights: giới hạn 10%, phần dư chia lại theo tỷ lệ', function () {
  const caps = {};
  for (let i = 0; i < 12; i++) caps['S' + i] = i < 2 ? 100 : 10;
  const w = im.capWeights(caps, 0.1);
  near(Object.keys(w).reduce((a, k) => a + w[k], 0), 1, 1e-9, 'tổng 1');
  near(w.S0, 0.1, 1e-9); near(w.S2, 0.08, 1e-9);
  ok(Object.keys(w).every((k) => w[k] <= 0.1 + 1e-9), 'không mã nào vượt 10%');
});

test('fitWeights: tìm lại trọng số của chỉ số điều chỉnh từ lịch sử giá', function () {
  // 6 mã, trọng số thật (điểm / nghìn đồng) khác hẳn tỷ trọng vốn hóa (giả lập free-float).
  const syms = ['A', 'B', 'C', 'D', 'E', 'F'];
  const wTrue = { A: 3, B: 1.2, C: 0.5, D: 2, E: 0.8, F: 1.5 };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const barsBy = {}, n = 60;
  syms.forEach(function (s, k) {
    let p = 20 + k * 7;
    barsBy[s] = [];
    for (let t = 0; t < n; t++) { p *= 1 + rnd() * 0.04; barsBy[s].push({ time: 1700000000 + t * 86400, close: Math.round(p * 100) / 100 }); }
  });
  const index = [];
  for (let t = 0; t < n; t++) index.push({ time: 1700000000 + t * 86400, close: syms.reduce((a, s) => a + wTrue[s] * barsBy[s][t].close, 0) });
  const shares = { A: 1e9, B: 1e9, C: 1e9, D: 1e9, E: 1e9, F: 1e9 };
  const fit = im.fitWeights(index, barsBy, syms, { days: 40, lambda: 0.001, cap: 0.5, shares: shares });
  ok(fit && fit.r2 > 0.999, 'R² gần 1, nhận ' + (fit && fit.r2));
  syms.forEach((s) => near(fit.weights[s], wTrue[s], 0.05 * wTrue[s], 'trọng số ' + s));
  // Tổng điểm tác động phiên cuối = mức thay đổi thật.
  const rows = syms.map((s) => ({ symbol: s, ref: barsBy[s][n - 2].close, price: barsBy[s][n - 1].close }));
  near(im.weighted(rows, fit.weights).total, index[n - 1].close - index[n - 2].close, 0.02 * Math.abs(index[n - 1].close - index[n - 2].close) + 0.05);
  eq(im.fitWeights(index.slice(0, 5), barsBy, syms, {}), null, 'ít dữ liệu → null');
});

// ---------- Radar ----------

const RCFG = {
  baseDays: 20, cooldownMs: 600000, sessions: [[9 * 60, 11 * 60 + 30], [13 * 60, 14 * 60 + 45]],
  value: { levels: [3, 5, 10], minValue: 2e9, minFraction: 0.05 },
  speed: { windowMs: 300000, pct: 0.015 }, active: { windowMs: 600000, share: 0.8, minValue: 3e9 },
  zone: { atr: 0.5 }, big: { minValue: 1e9, dailyShare: 0.01, cooldownMs: 60000 }, wall: { minValue: 3e9, dailyShare: 0.03, ratio: 3 },
};
const T10 = Date.UTC(2026, 11, 4, 3, 0, 0); // 10:00 giờ VN
const quote = (o) => Object.assign({ symbol: 'AAA', price: 20, change: 0, vol: 0, totalVol: 0, side: '', bids: [], asks: [] }, o);

test('baseline: GTGD TB, vùng cầu/cản bỏ nến hôm nay', function () {
  const bars = [];
  for (let i = 0; i < 25; i++) bars.push({ time: 1764000000 + i * 86400, open: 20, high: 21 + (i === 10 ? 2 : 0), low: 19 - (i === 12 ? 1 : 0), close: 20, volume: 1e6 });
  const b = rd.baseline(bars, RCFG);
  eq(b.avgValue, 1e6 * 20 * 1000); near(b.atr, 29 / 14, 1e-9, 'ATR14 (1 nến biên độ 3)');
  eq(b.support[0], 18); near(b.support[1], 18 + 0.5 * 29 / 14, 1e-9); eq(b.resistance[1], 23);
  const today = Math.floor((bars[24].time + 7 * 3600) / 86400);
  ok(rd.baseline(bars, RCFG, today).avgValue === 1e6 * 20 * 1000, 'bỏ nến hôm nay');
  eq(rd.baseline(bars.slice(0, 10), RCFG), null);
  near(rd.fraction(T10, RCFG.sessions), 60 / 255, 1e-9);
});

test('Radar: lệnh lớn, mua chủ động áp đảo, tăng tốc', function () {
  const r = new rd.Radar(RCFG);
  r.setBaseline('AAA', { avgValue: 5e10, avgVol: 2.5e6, support: [17, 17.5], resistance: [23, 24], atr: 1 });
  let ev = r.push(quote({ totalVol: 1000000 }), T10);
  eq(ev.length, 0, 'tin đầu chỉ ghi trạng thái');
  ev = r.push(quote({ totalVol: 1100000, vol: 100000, side: 'M', price: 20.1 }), T10 + 60000); // 2,01 tỷ ≥ max(1 tỷ, 0,5 tỷ)
  ok(ev.some((e) => e.kind === 'big-buy'), 'lệnh lớn mua chủ động');
  for (let i = 1; i <= 4; i++) ev = r.push(quote({ totalVol: 1100000 + i * 20000, vol: 20000, side: 'M', price: 20.1 + i * 0.05 }), T10 + 60000 + i * 60000);
  ok(r.st.AAA.fired['active-buy'], 'mua chủ động áp đảo');
  ev = r.push(quote({ totalVol: 1300000, vol: 1000, side: 'M', price: 20.5 }), T10 + 360000);
  ok(r.st.AAA.fired['speed-up'], 'tăng tốc ≥ 1,5% trong 5 phút');
  ev = r.push(quote({ totalVol: 1301000, vol: 1000, side: 'M', price: 20.6 }), T10 + 370000);
  eq(ev.filter((e) => e.kind === 'speed-up').length, 0, 'trong thời gian chờ không báo lại');
});

test('Radar: GTGD đột biến theo mức, vùng cầu, chế độ im lặng', function () {
  const r = new rd.Radar(RCFG);
  r.setBaseline('AAA', { avgValue: 1e10, avgVol: 5e5, support: [18, 18.5], resistance: [23, 24], atr: 1 });
  r.push(quote({ totalVol: 10, price: 20 }), T10);
  // 10:00: đã qua 60/255 phiên → GTGD kỳ vọng ≈ 2,35 tỷ; 400.000 cp × 20 = 8 tỷ ≈ 3,4 lần.
  let ev = r.push(quote({ totalVol: 400000, vol: 100, price: 20 }), T10 + 1000);
  const v = ev.find((e) => e.kind === 'value');
  ok(v && /gấp 3,4 lần/.test(v.text), 'GTGD gấp 3 lần: ' + (v && v.text));
  ev = r.push(quote({ totalVol: 400100, vol: 100, price: 18.4 }), T10 + 400000);
  ok(ev.some((e) => e.kind === 'zone-demand'), 'về vùng cầu');
  const q = new rd.Radar(RCFG);
  q.push(quote({ totalVol: 10 }), T10, { quiet: true });
  eq(q.push(quote({ totalVol: 200000, vol: 200000, side: 'B' }), T10 + 1000, { quiet: true }).length, 0, 'im lặng: không phát sự kiện');
});

test('Radar: đỡ giá (kê mua lớn) xuất hiện và bị hủy / bị đánh hết', function () {
  const r = new rd.Radar(RCFG);
  r.setBaseline('AAA', { avgValue: 1e10, avgVol: 5e5, support: null, resistance: null, atr: 1 });
  const book = (bidVol) => ({ bids: [{ price: 20, vol: 10000 }, { price: 19.95, vol: bidVol }, { price: 19.9, vol: 12000 }],
    asks: [{ price: 20.05, vol: 9000 }, { price: 20.1, vol: 11000 }, { price: 20.15, vol: 10000 }] });
  r.push(quote(Object.assign({ totalVol: 10 }, book(10000))), T10);
  let ev = r.push(quote(Object.assign({ totalVol: 10 }, book(300000))), T10 + 1000); // 300.000 × 19,95 ≈ 6 tỷ
  ok(ev.some((e) => e.kind === 'wall-bid' && /19,95/.test(e.text)), 'đỡ giá');
  ev = r.push(quote(Object.assign({ totalVol: 10 }, book(10000))), T10 + 2000);
  ok(ev.some((e) => /bị hủy/.test(e.text)), 'kê mua bị hủy');
  r.push(quote(Object.assign({ totalVol: 10 }, book(300000))), T10 + 700000);
  ev = r.push(quote(Object.assign({ totalVol: 300010, vol: 290000, price: 19.95, side: 'B' }, book(5000))), T10 + 701000);
  ok(ev.some((e) => /bị đánh hết/.test(e.text)), 'kê mua bị đánh hết');
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
