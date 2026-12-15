// Kiểm thử giao dịch thỏa thuận (js/putthrough.js + data.js MarketSnapshotSource.parse trường ptVolume/ptValue):
// node tests/putthrough.test.js
const path = require('path');
globalThis.window = globalThis;
['data.js', 'putthrough.js'].forEach((f) => require(path.join(__dirname, '..', 'js', f)));
const VST = globalThis.VST;
const pt = VST.putThrough;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈' + b + ', nhận ' + a); }

test('parse: đọc KL / GT thỏa thuận (đồng hoặc nghìn đồng), mã không thỏa thuận = 0', function () {
  const rows = VST.MarketSnapshotSource.parse({ data: [
    { code: 'HPG', floor: 'HOSE', type: 'STOCK', basicPrice: 26.5, close: 27, nmVolume: 1e6, nmValue: 2.7e10, ptVolume: 2e6, ptValue: 5.2e10 },
    { code: 'SHS', floor: 'HNX', type: 'STOCK', basicPrice: 15, close: 14.5, nmVolume: 2e6, nmValue: 29000000, ptVol: 1e5, ptVal: 1500000 },
    { code: 'VIC', floor: 'HOSE', type: 'STOCK', basicPrice: 40, close: 41, nmVolume: 1e6, nmValue: 4.1e10 },
  ] }, 'HOSE');
  eq(rows.HPG.ptVol, 2e6); eq(rows.HPG.ptValue, 5.2e10);
  eq(rows.SHS.ptValue, 1.5e9, 'GT theo nghìn đồng → nhân 1.000');
  eq(rows.VIC.ptVol, 0); eq(rows.VIC.ptValue, 0);
});

const snap = {
  HPG: { symbol: 'HPG', exchange: 'hose', ref: 26, close: 27, value: 3e10, ptVol: 2e6, ptValue: 5.2e10 }, // giá TB 26 = TC
  VNM: { symbol: 'VNM', exchange: 'hose', ref: 60, close: 61, value: 1e10, ptVol: 1e5, ptValue: 6.6e9 },   // 66 → +10%
  SHS: { symbol: 'SHS', exchange: 'hnx', ref: 15, close: 14.5, value: 2e9, ptVol: 1e5, ptValue: 1.2e9 },    // 12 → −20%
  VIC: { symbol: 'VIC', exchange: 'hose', ref: 40, close: 41, value: 5e10, ptVol: 0, ptValue: 0 },
};

test('rows: chỉ mã có thỏa thuận, giá bình quân, % so với TC, xếp GT giảm dần', function () {
  const all = pt.rows(snap, 'all');
  eq(all.map((r) => r.symbol).join(), 'HPG,VNM,SHS');
  near(all[0].ptPrice, 26, 1e-9); near(all[0].ptPct, 0, 1e-9);
  near(all[1].ptPct, 10, 1e-9); near(all[2].ptChg, -3, 1e-9);
  near(all[0].share, 5.2e10 / 8.2e10 * 100, 1e-9);
  eq(pt.rows(snap, 'hnx').map((r) => r.symbol).join(), 'SHS');
  eq(pt.rows({}, 'hose').length, 0);
});

test('summary: tổng GT, tỷ trọng so với khớp lệnh cả sàn, đếm tăng / giảm / TC', function () {
  const list = pt.rows(snap, 'hose');
  const s = pt.summary(list, snap, 'hose');
  eq(s.count, 2); eq(s.ptVol, 2.1e6); eq(s.ptValue, 5.86e10); eq(s.value, 9e10, 'khớp lệnh cả sàn tính cả mã không thỏa thuận');
  near(s.share, 5.86e10 / (5.86e10 + 9e10) * 100, 1e-9);
  eq(s.up, 1); eq(s.ref, 1); eq(s.down, 0);
  eq(pt.summary([], {}, 'all').share, 0);
});

test('sort: theo khóa, chữ / số, thiếu số liệu xếp cuối, khóa lạ → GT', function () {
  const list = pt.rows(snap, 'all');
  eq(pt.sort(list, 'symbol', 1).map((r) => r.symbol).join(), 'HPG,SHS,VNM');
  eq(pt.sort(list, 'ptPct', -1).map((r) => r.symbol).join(), 'VNM,HPG,SHS');
  eq(pt.sort(list, 'ptPct', 1).map((r) => r.symbol).join(), 'SHS,HPG,VNM');
  const withNull = list.concat([{ symbol: 'AAA', ptPct: null, ptValue: 1 }]);
  eq(pt.sort(withNull, 'ptPct', 1).pop().symbol, 'AAA');
  eq(pt.sort(list, 'xyz').map((r) => r.symbol).join(), 'HPG,VNM,SHS');
  eq(pt.tone(0.3), 'ref'); eq(pt.tone(3), 'up'); eq(pt.tone(-3), 'down');
});

console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0);
