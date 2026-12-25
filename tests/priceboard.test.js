// Kiểm thử tính giá trần/sàn và màu giá trong js/priceboard.js.
// Chạy: `node tests/priceboard.test.js`, hoặc mở tests/index.html qua web server tĩnh.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/priceboard.js'));
  }
  const pb = window.VST.priceboard;
  const results = [];

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + expected + ', nhận ' + actual);
  }

  // Số liệu đối chiếu từ bảng giá SSI (HOSE, ±7%).
  test('HOSE: trần/sàn khớp bảng giá SSI', function () {
    [[20.6, 22.0, 19.2], [218, 233.2, 202.8], [72.8, 77.8, 67.8], [10.4, 11.1, 9.68],
      [139.8, 149.5, 130.1], [13.8, 14.75, 12.85], [24.45, 26.15, 22.75], [27.65, 29.55, 25.75]].forEach(function (c) {
      const l = pb.priceLimits(c[0], 'hose');
      eq(l.ceil, c[1], 'trần của ' + c[0]);
      eq(l.floor, c[2], 'sàn của ' + c[0]);
    });
  });

  // KL so với TB20 cùng giờ (giờ VN = UTC+7).
  const CURVE = [[540, 0], [570, 0.084], [690, 0.428], [780, 0.428], [870, 0.888], [885, 0.888]];
  const at = function (h, m) { return Date.UTC(2026, 11, 24, h - 7, m); };
  test('volShare: đầu phiên 0, nghỉ trưa giữ nguyên, sau ATC là 1', function () {
    eq(pb.volShare(530, CURVE), 0);
    eq(pb.volShare(700, CURVE), 0.428);
    eq(Math.round(pb.volShare(555, CURVE) * 1000), 42);
    eq(pb.volShare(886, CURVE), 1);
  });
  test('volPace: chia theo phần KL đã khớp tới giờ này', function () {
    const p = pb.volPace(428000, 100000, true, at(12, 0), CURVE);
    eq(Math.round(p.ratio * 100), 1000);
    eq(pb.volPace(428000, 100000, false, at(12, 0), CURVE).ratio, 4.28, 'phiên cũ so cả phiên');
    eq(pb.volPace(5000, 100000, true, at(9, 20), CURVE), null, 'mới đầu phiên chưa báo');
    eq(pb.volPace(0, 100000, true, at(12, 0), CURVE), null);
    eq(pb.volPace(100, null, true, at(12, 0), CURVE), null);
    eq(pb.SPIKE, 2);
  });

  test('avgValueOf: TB20 GTGD từ các phiên gọn, mã thiếu phiên tính 0, bỏ phiên từ hôm nay', function () {
    const days = [];
    for (let i = 1; i <= 22; i++) {
      const s = { AAA: [0, 100] };
      if (i % 2 === 0) s.BBB = [0, 50]; // có mặt 11 phiên
      if (i <= 5) s.CCC = [0, 10];     // chỉ 5 phiên → bỏ
      days.push({ date: '2026-11-' + String(i).padStart(2, '0'), s: s });
    }
    days.push({ date: '2026-11-23', s: { AAA: [0, 9999] } }); // hôm nay: không tính
    const a = pb.avgValueOf(days, '2026-11-23');
    eq(a.AAA, 100e6);
    eq(a.BBB, 50 * 10 / 20 * 1e6, 'BBB có mặt 10/20 phiên gần nhất');
    eq(a.CCC, undefined);
    eq(Object.keys(pb.avgValueOf(days.slice(0, 10), '2026-11-23')).length, 0, 'dưới 15 phiên thì không tính');
    eq(pb.MIN_VALUE, 1e9);
  });

  test('HNX ±10%, UPCoM ±15%, bước giá 100 đồng', function () {
    let l = pb.priceLimits(25.3, 'hnx');
    eq(l.ceil, 27.8); eq(l.floor, 22.8);
    l = pb.priceLimits(12.4, 'UPCOM');
    eq(l.ceil, 14.2); eq(l.floor, 10.6);
  });

  test('Không có giá tham chiếu → không có trần/sàn', function () {
    const l = pb.priceLimits(0, 'hose');
    eq(l.ceil, null); eq(l.floor, null);
  });

  test('Màu giá: trần, sàn, tăng, giảm, tham chiếu', function () {
    eq(pb.priceClass(22.0, 20.6, 22.0, 19.2), 'ceil');
    eq(pb.priceClass(19.2, 20.6, 22.0, 19.2), 'floor');
    eq(pb.priceClass(20.65, 20.6, 22.0, 19.2), 'up');
    eq(pb.priceClass(20.55, 20.6, 22.0, 19.2), 'down');
    eq(pb.priceClass(20.6, 20.6, 22.0, 19.2), 'ref');
    eq(pb.priceClass(0, 20.6, 22.0, 19.2), '');
  });

  test('Nhận diện sàn từ chuỗi', function () {
    eq(pb.normExchange('HOSE'), 'hose');
    eq(pb.normExchange('hnx'), 'hnx');
    eq(pb.normExchange('UPCOM'), 'upcom');
    eq(pb.normExchange('xyz'), null);
  });

  test('sortOrder: sắp theo số, ô trống xuống cuối, CK theo chữ', function () {
    const rows = [
      { symbol: 'BBB', n: { pct: 1.5 } }, { symbol: 'AAA', n: { pct: null } },
      { symbol: 'CCC', n: { pct: -2 } }, { symbol: 'DDD', n: { pct: 3 } },
    ];
    eq(pb.sortOrder(rows, { k: 'pct', dir: -1 }).join(','), 'DDD,BBB,CCC,AAA', 'giảm dần');
    eq(pb.sortOrder(rows, { k: 'pct', dir: 1 }).join(','), 'CCC,BBB,DDD,AAA', 'tăng dần');
    eq(pb.sortOrder(rows, { k: 'sym', dir: 1 }).join(','), 'AAA,BBB,CCC,DDD', 'CK A → Z');
    eq(pb.sortOrder(rows, null).join(','), 'BBB,AAA,CCC,DDD', 'không sắp');
  });

  test('putThrough: tổng theo sàn, sắp theo GT, giá TB và so tham chiếu', function () {
    const rows = {
      AAA: { symbol: 'AAA', exchange: 'hose', ref: 20, vol: 1000000, value: 20e9, ptVol: 500000, ptValue: 11e9 },
      BBB: { symbol: 'BBB', exchange: 'hnx', ref: 10, vol: 0, value: 0, ptVol: 100000, ptValue: 0.9e9 },
      CCC: { symbol: 'CCC', exchange: 'hose', ref: 5, vol: 100, value: 1e9, ptVol: 0, ptValue: 0 },
      DDD: { symbol: 'DDD', exchange: 'upcom', ref: 7, vol: 100, value: 2e9, ptVol: null, ptValue: null },
    };
    const r = pb.putThrough(rows, 'all');
    eq(r.has, true, 'có trường thỏa thuận');
    eq(r.items.map((x) => x.symbol).join(','), 'AAA,BBB', 'chỉ mã có lệnh, GT giảm dần');
    eq(r.items[0].avg, 22, 'giá TB nghìn đồng');
    eq(Math.round(r.items[0].vsRef), 10, 'so tham chiếu +10%');
    eq(r.items[0].ofVol, 0.5, 'KL thỏa thuận / KL khớp');
    eq(r.items[1].ofVol, null, 'không có khớp lệnh');
    eq(r.totals.all.value, 11.9e9, 'tổng GT');
    eq(r.totals.hose.count, 1, 'số mã HOSE');
    eq(r.totals.all.match, 23e9, 'tổng khớp lệnh');
    eq(Math.round(r.totals.hose.share * 1000), Math.round(11 / 32 * 1000), 'tỷ trọng HOSE');
    eq(pb.putThrough(rows, 'hnx').items.map((x) => x.symbol).join(','), 'BBB', 'lọc sàn');
    eq(pb.putThrough({ X: { symbol: 'X', exchange: 'hose', value: 1, ptVol: null } }, 'all').has, false, 'nguồn không có trường');
  });

  test('breadthOf: đếm tăng/giảm/đứng, trần/sàn, GTGD, mạnh nhất / yếu nhất', function () {
    const b = pb.breadthOf([
      { symbol: 'A', cls: 'up', pct: 2.1, value: 5e9 }, { symbol: 'B', cls: 'ceil', pct: 6.9, value: 1e9 },
      { symbol: 'C', cls: 'down', pct: -1.5, value: 2e9 }, { symbol: 'D', cls: 'floor', pct: -6.9, value: 0 },
      { symbol: 'E', cls: 'ref', pct: 0, value: 1e9 }, { symbol: 'F', cls: '', pct: null, value: 0 }, null]);
    eq(b.n, 5); eq(b.up, 2); eq(b.ceil, 1); eq(b.down, 2); eq(b.floor, 1); eq(b.ref, 1);
    eq(b.value, 9e9); eq(b.best.symbol, 'B'); eq(b.worst.symbol, 'D');
    eq(pb.breadthOf([]).best, null);
  });
  test('QUICK: lọc nhanh theo KL đột biến, % thay đổi, trần/sàn, khối ngoại', function () {
    const Q = pb.QUICK;
    const v = (o) => Object.assign({ total: ['', ''], price: ['', 'up'], n: { pct: 1, fbuy: null, fsell: null } }, o);
    eq(Q.spike.test(v({ total: ['1', 'pb-spike'] })), true); eq(Q.spike.test(v({})), false);
    eq(Q.up3.test(v({ n: { pct: 3 } })), true); eq(Q.up3.test(v({ n: { pct: 2.9 } })), false);
    eq(Q.down3.test(v({ n: { pct: -3.5 } })), true); eq(Q.down3.test(v({ n: { pct: null } })), false);
    eq(Q.ceil.test(v({ price: ['', 'ceil'] })), true); eq(Q.floor.test(v({ price: ['', 'ceil'] })), false);
    eq(Q.foreign.test(v({ n: { fbuy: 200, fsell: 100 } })), true); eq(Q.foreign.test(v({ n: { fbuy: 0, fsell: 0 } })), false);
    eq(Q.break20.test(v({ n: { price: 25.1, hi20: 25 } })), true); eq(Q.break20.test(v({ n: { price: 25, hi20: 25 } })), false); eq(Q.break20.test(v({ n: { price: 26, hi20: null } })), false);
    eq(Q.lose20.test(v({ n: { price: 24.9, lo20: 25 } })), true); eq(Q.lose20.test(v({ n: { price: 25, lo20: 25 } })), false); eq(Q.lose20.test(v({ n: { price: 20, lo20: null } })), false);
  });
  test('dailyRef: tham chiếu và giá đóng cửa chính thức từ nến ngày', function () {
    const day = (s) => Date.parse(s + 'T00:00:00+07:00') / 1000;
    const daily = [{ time: day('2026-12-18'), close: 120 }, { time: day('2026-12-21'), close: 119.66 }, { time: day('2026-12-22') + 3600, close: 119.39 }];
    eq(JSON.stringify(pb.dailyRef(daily, day('2026-12-22'))), JSON.stringify({ ref: 119.66, close: 119.39 }));
    eq(JSON.stringify(pb.dailyRef(daily.slice(0, 2), day('2026-12-22'))), JSON.stringify({ ref: 119.66, close: null }), 'nến ngày chưa có phiên này');
    eq(JSON.stringify(pb.dailyRef(null, day('2026-12-22'))), JSON.stringify({ ref: null, close: null }));
  });

  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
    console.log(results.length - failed.length + '/' + results.length + ' đạt');
    if (failed.length) process.exit(1);
  } else {
    const el = document.getElementById('results-priceboard');
    el.innerHTML = results.map((r) => '<p class="' + (r.ok ? 'up' : 'down') + '">' + (r.ok ? '✓ ' : '✗ ') + r.name +
      (r.ok ? '' : ' — ' + r.err) + '</p>').join('') + '<p>' + (results.length - failed.length) + '/' + results.length + ' đạt</p>';
  }
})();
