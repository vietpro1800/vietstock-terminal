// Kiểm thử js/flow.js (bản đồ dòng tiền theo ngành): node tests/flow.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'flow.js'));
const F = globalThis.VST.flow;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { ok(a === b, (msg || '') + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, eps, msg) { ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' ≠ ' + b); }

// Unix giây của HH:MM giờ VN ngày 2026-12-18 (thứ Sáu).
const DAY0 = Date.UTC(2026, 11, 18) / 1000 - 7 * 3600;
const T = (h, m) => DAY0 + h * 3600 + m * 60;
const DAY = F.dayKey(T(10, 0));

test('trục thời gian: 242 mốc, 9:15 → 11:30, 13:00 → 14:45', function () {
  eq(F.N, 242);
  eq(F.indexOfTime(T(9, 15)), 0);
  eq(F.indexOfTime(T(9, 5)), 0, 'ATO gộp vào mốc đầu');
  eq(F.indexOfTime(T(11, 30)), 135);
  eq(F.indexOfTime(T(12, 10)), 135, 'nghỉ trưa gộp vào 11:30');
  eq(F.indexOfTime(T(13, 0)), 136);
  eq(F.indexOfTime(T(14, 45)), 241);
  eq(F.indexOfTime(T(15, 5)), 241);
  eq(F.label(0), '09:15');
  eq(F.label(136), '13:00');
  eq(F.label(241), '14:45');
  for (let i = 0; i < F.N; i++) eq(F.indexOfMinute(F.minuteOfIndex(i)), i, 'mốc ' + i);
});

test('series: GTGD cộng dồn, giá cuối, bỏ nến ngày khác', function () {
  const bars = [
    { time: T(9, 0), close: 10, volume: 1000 },   // ATO
    { time: T(9, 15), close: 10.2, volume: 500 },
    { time: T(9, 20), close: 10.1, volume: 300 },
    { time: T(13, 5), close: 10.4, volume: 200 },
    { time: T(9, 30) - 86400, close: 9, volume: 9999 }, // hôm trước
  ];
  const s = F.series(bars, DAY);
  near(F.at(s.val, 0), (1000 * 10 + 500 * 10.2) * 1000, 1e-6, 'mốc đầu gồm ATO');
  near(F.at(s.val, 7), (1000 * 10 + 500 * 10.2 + 300 * 10.1) * 1000, 1e-6, 'mốc 9:22 mang giá trị 9:20');
  near(F.at(s.px, 100), 10.1, 1e-9);
  near(F.at(s.vol, 241), 2000, 1e-9);
  near(F.at(s.px, 241), 10.4, 1e-9);
  ok(isNaN(F.at(F.series([{ time: T(9, 30), close: 5, volume: 1 }], DAY).val, -1)), 'trước mốc 0 là NaN');
  eq(F.series([{ time: T(9, 30) - 86400, close: 9, volume: 1 }], DAY), null, 'không có nến trong ngày');
});

test('scale: nhân GTGD theo số chốt', function () {
  const s = F.series([{ time: T(9, 30), close: 10, volume: 100 }], DAY);
  F.scale(s, 2);
  near(F.at(s.val, 241), 2000000, 1e-6);
});

test('push: nối KL tăng thêm từ realtime sau nến phút', function () {
  const s = F.series([{ time: T(9, 30), close: 10, volume: 100 }], DAY); // 1 triệu đồng, KL 100
  F.push(s, F.indexOfTime(T(9, 40)), 11, 150);
  near(F.at(s.val, F.indexOfTime(T(9, 40))), 1e6 + 50 * 11 * 1000, 1e-6, 'thêm 50 cp × 11');
  near(F.at(s.px, 241), 11, 1e-9);
  F.push(s, F.indexOfTime(T(9, 41)), 11.5, 150); // KL không đổi: chỉ đổi giá
  near(F.at(s.val, 241), 1e6 + 550000, 1e-6);
  near(F.at(s.px, 241), 11.5, 1e-9);
  F.push(s, F.indexOfTime(T(9, 35)), 9, 999); // tin cũ hơn số liệu đã có: bỏ
  near(F.at(s.px, 241), 11.5, 1e-9);
  const e = F.push(F.empty(), 10, 20, 1000); // chưa có nến phút
  near(F.at(e.val, 10), 20 * 1000 * 1000, 1e-6);
});

test('sectorAgg: GTGD, % bình quân theo GTGD, khối ngoại', function () {
  const agg = F.sectorAgg([
    { sector: 'NH', value: 300, pct: 2, fBuy: 50, fSell: 10 },
    { sector: 'NH', value: 100, pct: -2, fBuy: 0, fSell: 20 },
    { sector: 'NH', value: 0, pct: null },
    { sector: 'BĐS', value: 500, pct: 0 },
  ]);
  eq(agg[0].sector, 'BĐS', 'xếp theo GTGD');
  const nh = agg.find((g) => g.sector === 'NH');
  near(nh.value, 400);
  near(nh.pct, 1, 1e-9, '(300×2 − 100×2) / 400');
  eq(nh.up, 1); eq(nh.down, 1); eq(nh.n, 3); eq(nh.traded, 2);
  near(nh.net, 20); ok(nh.hasForeign);
  eq(agg[0].hasForeign, false);
  eq(agg[0].flat, 1);
});

test('flowWindow: tiền vào giữa 2 mốc', function () {
  const a = [{ sector: 'A', value: 100 }, { sector: 'B', value: 100 }];
  const b = [{ sector: 'A', value: 400, pct: 1 }, { sector: 'B', value: 200, pct: -1 }, { sector: 'C', value: 0 }];
  const r = F.flowWindow(a, b);
  eq(r.length, 2);
  eq(r[0].sector, 'A');
  near(r[0].value, 300); near(r[0].share, 75); near(r[1].share, 25);
});

test('record / recAt: ghi khối ngoại theo phút, lấy bản ghi gần nhất', function () {
  let rec = null;
  rec = F.record(rec, DAY, 10, [{ sector: 'A', hasForeign: true, fBuy: 5e9, fSell: 2e9 }]);
  rec = F.record(rec, DAY, 20, [{ sector: 'A', hasForeign: true, fBuy: 9e9, fSell: 3e9 }, { sector: 'B', hasForeign: false }]);
  eq(F.recAt(rec, 5), null);
  near(F.recAt(rec, 15).data.A.net, 3e9);
  eq(F.recAt(rec, 15).i, 10);
  near(F.recAt(rec, 99).data.A.net, 6e9);
  ok(!F.recAt(rec, 99).data.B, 'ngành không có khối ngoại không ghi');
  eq(F.recFirst(rec), 10);
  const r2 = F.record(rec, DAY + 1, 3, [{ sector: 'A', hasForeign: true, fBuy: 1e6, fSell: 0 }]);
  eq(Object.keys(r2.at).length, 1, 'ngày mới bắt đầu bản ghi mới');
});

test('bucket', function () {
  eq(F.bucket(null), 'na');
  eq(F.bucket(0), 'z');
  eq(F.bucket(0.3, [0.5, 1, 2, 3]), 'u1');
  eq(F.bucket(-1.5, [0.5, 1, 2, 3]), 'd3');
  eq(F.bucket(7, [0.5, 1, 2, 3]), 'u5');
});

console.log((fail ? '✗' : '✓') + ' flow: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
