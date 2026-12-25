// Kiểm thử js/tomorrow.js (tab "Mua gì ngày mai" của Quant VN): bỏ nến chưa chốt, phiên kế tiếp, từng tiêu chí, gom nhóm,
// kiểm chứng. Chạy: `node tests/tomorrow.test.js`.
(function () {
  const isNode = typeof window === 'undefined';
  if (isNode) {
    const path = require('path');
    globalThis.window = globalThis;
    require(path.join(__dirname, '../js/indicators.js'));
    require(path.join(__dirname, '../js/backtest.js'));
    require(path.join(__dirname, '../js/market-clock.js'));
    require(path.join(__dirname, '../js/edge.js'));
    require(path.join(__dirname, '../js/daily.js'));
    require(path.join(__dirname, '../js/tomorrow.js'));
  }
  const T = window.VST.tomorrow;
  const results = [];
  const DAY = 86400;
  const H = 3600;
  const T0 = 1640970000; // 01/01/2022 0h giờ VN

  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
  function ok(v, msg) { if (!v) throw new Error(msg || 'sai'); }

  // Nến từ mảng [close, volume, (high), (low)]; open = close trước.
  function series(rows) {
    return rows.map(function (r, i) {
      const c = r[0], o = i ? rows[i - 1][0] : c;
      return { time: T0 + i * DAY, open: o, close: c, high: r[2] != null ? r[2] : Math.max(o, c) * 1.005,
        low: r[3] != null ? r[3] : Math.min(o, c) * 0.995, volume: r[1] };
    });
  }
  // 50 phiên tăng đều 10 → 14.
  function uptrend(n) {
    const out = [];
    for (let i = 0; i < (n || 50); i++) out.push([10 + 4 * i / ((n || 50) - 1), 2e6]);
    return out;
  }
  function ids(r) { return r.map(function (x) { return x.id; }); }
  const ex = function () { return 'hose'; };

  test('closedBars: bỏ nến hôm nay khi phiên chưa chốt', function () {
    const bars = series([[10, 1], [10, 1], [10, 1]]);
    const lastDay = T0 + 2 * DAY;
    eq(T.closedBars(bars, lastDay + 10 * H).length, 2, 'trong phiên');
    eq(T.closedBars(bars, lastDay + 15 * H + 60).length, 3, 'sau 15:00');
    eq(T.closedBars(bars, lastDay + DAY + 10 * H).length, 3, 'nến cuối là hôm qua');
  });

  test('nextSession: bỏ cuối tuần và ngày lễ', function () {
    // 23/12/2026 (thứ Tư) → 24/12; 25/12/2026 (thứ Sáu) → 28/12 (thứ Hai); 31/12/2026 → 04/01/2027 (1/1 nghỉ, rồi cuối tuần).
    const day = function (y, m, d) { return Date.UTC(y, m - 1, d) / 1000 - 7 * H; };
    const iso = function (t) { return new Date((t + 7 * H) * 1000).toISOString().slice(0, 10); };
    eq(iso(T.nextSession(day(2026, 12, 23) + 15 * H)), '2026-12-24');
    eq(iso(T.nextSession(day(2026, 12, 25) + 15 * H)), '2026-12-28');
    eq(iso(T.nextSession(day(2026, 12, 31) + 15 * H)), '2027-01-04');
  });

  test('Tích lũy chờ nổ: nền hẹp, KL cạn, sát cạnh trên', function () {
    const rows = uptrend();
    // 15 phiên nền 13,5–14,2, 5 phiên cuối 13,95–14,1 KL cạn.
    const base = [13.8, 14.1, 13.7, 13.9, 14.15, 13.8, 13.9, 14.0, 13.85, 14.05];
    base.forEach(function (c) { rows.push([c, 1.2e6, c * 1.004, c * 0.985]); });
    [14.0, 14.05, 13.98, 14.02, 14.08].forEach(function (c) { rows.push([c, 0.6e6, c * 1.002, c * 0.997]); });
    const bars = series(rows);
    const r = T.evaluate(bars, bars.length - 1, 'hose');
    ok(ids(r).indexOf('squeeze') >= 0, 'phải đạt tích lũy: ' + JSON.stringify(ids(r)));
    const s = r.find(function (x) { return x.id === 'squeeze'; });
    ok(s.score >= 50 && s.score <= 100, 'điểm ' + s.score);
    ok(s.reasons.some(function (x) { return /Nền 15 phiên/.test(x); }), 'có lý do nền');
    // Mức vượt nền = đỉnh 15 phiên trước (cao nhất 14,15 × 1,004 = 14,2066), để đặt cảnh báo giá.
    ok(Math.abs(s.level - 14.15 * 1.004) < 1e-9, 'mức đỉnh nền ' + s.level);
    // Vượt đỉnh nền ngay phiên cuối → không còn là "chờ nổ" (thuộc tab Hôm nay).
    const rows2 = rows.slice(0, -1).concat([[14.6, 3e6, 14.65, 14.0]]);
    ok(ids(T.evaluate(series(rows2), rows2.length - 1, 'hose')).indexOf('squeeze') < 0, 'đã vượt nền');
  });

  test('Tích lũy: KL không cạn hoặc nền rộng thì loại', function () {
    const rows = uptrend();
    [13.8, 14.1, 13.7, 13.9, 14.15, 13.8, 13.9, 14.0, 13.85, 14.05].forEach(function (c) { rows.push([c, 2.5e6]); });
    [14.0, 14.05, 13.98, 14.02, 14.08].forEach(function (c) { rows.push([c, 2.5e6]); });
    ok(ids(T.evaluate(series(rows), rows.length - 1, 'hose')).indexOf('squeeze') < 0, 'KL không cạn');
  });

  test('Pullback về MA20 trong xu hướng tăng', function () {
    const rows = [];
    for (let i = 0; i < 55; i++) rows.push([10 + 5 * i / 54, 2e6]); // 10 → 15
    // Điều chỉnh về ~MA20 với KL thấp, phiên cuối hồi.
    [14.8, 14.5, 14.3, 14.1].forEach(function (c) { rows.push([c, 1.2e6]); });
    rows.push([14.05, 0.9e6, 14.1, 13.85]);
    rows.push([14.15, 1.0e6, 14.2, 13.9]);
    const bars = series(rows);
    const f = T.features(bars, bars.length - 1, 'hose');
    ok(f.ma20 > f.ma50 && f.ma50Up, 'xu hướng tăng');
    const r = T.evaluate(bars, bars.length - 1, 'hose');
    ok(ids(r).indexOf('pullback') >= 0, 'phải đạt pullback (MA20 ' + f.ma20.toFixed(2) + ', low2 ' + f.low2 + '): ' + JSON.stringify(ids(r)));
  });

  test('Nền phẳng sát đỉnh 6 tháng', function () {
    const rows = uptrend(45);
    for (let i = 0; i < 19; i++) rows.push([13.6 + (i % 3) * 0.2, 1.5e6, null, null]);
    rows.push([13.95, 1.8e6, 14.0, 13.8]);
    const bars = series(rows);
    const r = T.evaluate(bars, bars.length - 1, 'hose');
    ok(ids(r).indexOf('flatTop') >= 0, 'phải đạt sát đỉnh: ' + JSON.stringify(ids(r)));
  });

  test('Tiền vào âm thầm: giá đứng, KL ngày tăng áp đảo, OBV đỉnh', function () {
    const rows = [];
    for (let i = 0; i < 45; i++) rows.push([12 + 0.5 * Math.sin(i / 3), 1.5e6]);
    // 17 phiên: tăng KL lớn, giảm KL nhỏ, giá nhích rất chậm (chưa lên đỉnh 20 phiên của nền trước).
    rows.push([12.6, 1.5e6], [12.0, 0.8e6]); // đỉnh 20 phiên ở đầu cửa sổ
    let p = 12.0;
    for (let i = 0; i < 17; i++) {
      const up = i % 2 === 0; // phiên cuối (i = 16) tăng
      p = up ? p + 0.12 : p - 0.11;
      rows.push([p, up ? 3e6 : 0.8e6]);
    }
    const bars = series(rows);
    const f = T.features(bars, bars.length - 1, 'hose');
    const r = T.evaluate(bars, bars.length - 1, 'hose');
    ok(ids(r).indexOf('quietFlow') >= 0, 'phải đạt tiền vào (upDown ' + f.upDown.toFixed(2) + ', obvHigh ' + f.obvHigh + ', ret10 ' + f.ret10.toFixed(3) + '): ' + JSON.stringify(ids(r)));
  });

  test('Lọc chung: thanh khoản thấp hoặc giảm sàn thì loại', function () {
    const rows = uptrend();
    [13.8, 14.1, 13.7, 13.9, 14.15, 13.8, 13.9, 14.0, 13.85, 14.05].forEach(function (c) { rows.push([c, 1.2e6, c * 1.004, c * 0.985]); });
    [14.0, 14.05, 13.98, 14.02, 14.08].forEach(function (c) { rows.push([c, 0.6e6, c * 1.002, c * 0.997]); });
    const thin = series(rows.map(function (r) { return [r[0], r[1] / 100, r[2], r[3]]; }));
    eq(T.evaluate(thin, thin.length - 1, 'hose').length, 0, 'thanh khoản thấp');
    const floor = series(rows.slice(0, -1).concat([[13.98 * 0.93, 2e6]]));
    eq(T.evaluate(floor, floor.length - 1, 'hose').length, 0, 'giảm sàn');
    ok(T.features(series(rows.slice(0, 50)), 49, 'hose') === null, 'chưa đủ phiên');
  });

  test('pick: gom theo tiêu chí, chỉ mã có phiên mới nhất, tối đa perGroup', function () {
    const rows = uptrend();
    [13.8, 14.1, 13.7, 13.9, 14.15, 13.8, 13.9, 14.0, 13.85, 14.05].forEach(function (c) { rows.push([c, 1.2e6, c * 1.004, c * 0.985]); });
    [14.0, 14.05, 13.98, 14.02, 14.08].forEach(function (c) { rows.push([c, 0.6e6, c * 1.002, c * 0.997]); });
    const good = series(rows);
    const old = series(rows.slice(0, -1)); // thiếu phiên cuối
    const data = { symbols: ['AAA', 'BBB', 'CCC', 'OLD'], bars: { AAA: good, BBB: good, CCC: good, OLD: old } };
    const res = T.pick(data, function () { return 'Thép'; }, ex, { perGroup: 2 });
    eq(res.t, good[good.length - 1].time, 'phiên mới nhất');
    eq(res.scanned, 3, 'bỏ mã thiếu phiên');
    eq(res.groups.length, T.SETUPS.length, 'đủ nhóm');
    const sq = res.groups.find(function (g) { return g.id === 'squeeze'; });
    eq(sq.total, 3); eq(sq.picks.length, 2, 'cắt perGroup');
    eq(sq.picks[0].symbol, 'AAA', 'cùng điểm, cùng GTGD → theo tên');
    eq(sq.picks[0].sector, 'Thép');
    ok(Array.isArray(sq.picks[0].also), 'có danh sách tiêu chí khác');
    ok(sq.picks[0].level > 0, 'có mức vượt nền');
  });

  test('pick có điểm VST.edge: thêm nhóm Kiểm lại, xếp theo điểm đó, bỏ mã dưới 80', function () {
    const rows = uptrend();
    [13.8, 14.1, 13.7, 13.9, 14.15, 13.8, 13.9, 14.0, 13.85, 14.05].forEach(function (c) { rows.push([c, 1.2e6, c * 1.004, c * 0.985]); });
    [14.0, 14.05, 13.98, 14.02, 14.08].forEach(function (c) { rows.push([c, 0.6e6, c * 1.002, c * 0.997]); });
    const b = series(rows), row = function (score, kind) { return { score: score, kind: kind || null, prev: null, parts: { near: 1 }, sector: '', f: { brk20: -0.02, sb: 3, hi250: 0.98, atr: 0.02, vr5: 0.7, vr1: 1, sec5: 0 } }; };
    const edge = new Map([['AAA', row(84)], ['BBB', row(92, 'retest')], ['CCC', row(79)]]);
    const res = T.pick({ symbols: ['AAA', 'BBB', 'CCC', 'DDD'], bars: { AAA: b, BBB: b, CCC: b, DDD: b } }, function () { return ''; }, ex, { edge: edge });
    eq(res.groups.map(function (g) { return g.id; }).join(), 'retest,brk,squeeze,flatTop,pullback,quietFlow,cheap');
    eq(res.groups[0].picks.map(function (p) { return p.symbol; }).join(), 'BBB');
    ok(res.groups[0].picks[0].level > 0 && /Vượt đỉnh 20 phiên 3 phiên trước/.test(res.groups[0].picks[0].reasons[0]), 'mức báo và lý do');
    const sq = res.groups[2];
    eq(sq.picks.map(function (p) { return p.symbol + p.score; }).join(), 'BBB92,AAA84', 'CCC dưới 80, DDD không có điểm');
    eq(sq.weak, 2);
    ok(sq.picks[0].also.indexOf('retest') >= 0, 'BBB cũng là kiểm lại');
  });

  const failed = results.filter(function (r) { return !r.ok; });
  if (isNode) {
    results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' bài kiểm tra đạt.');
    process.exitCode = failed.length ? 1 : 0;
  }
})();

// rememberPicks / followUp: danh sách phiên trước đi bao nhiêu % tới nến cuối
{
  const T = globalThis.VST.tomorrow, D0 = Date.UTC(2026, 11, 21) / 1000 - 7 * 3600, DAYS = 86400;
  let h = T.rememberPicks([], D0, ['AAA', 'BBB', 'CCC'], 20);
  h = T.rememberPicks(h, D0, ['AAA', 'BBB'], 20); // cùng ngày: thay
  if (h.length !== 1 || h[0].syms.length !== 2) throw new Error('remember same day');
  const mk = (c) => c.map((v, i) => ({ time: D0 + i * DAYS, open: v, high: v, low: v, close: v, volume: 1 }));
  const bars = { AAA: mk([10, 11, 12]), BBB: mk([20, 19, 18]) };
  const f = T.followUp(h, bars, D0 + 2 * DAYS);
  if (!f || f.n !== 2 || f.up !== 1 || f.rows[0].symbol !== 'AAA' || Math.abs(f.rows[0].chg - 0.2) > 1e-9 || Math.abs(f.avg - 0.05) > 1e-9) throw new Error('followUp ' + JSON.stringify(f));
  if (T.followUp(h, bars, D0) !== null) throw new Error('followUp same day');
  h = T.rememberPicks(h, D0 + DAYS, ['CCC'], 1);
  if (h.length !== 1 || h[0].syms[0] !== 'CCC') throw new Error('remember keep');
  console.log('followUp ok');
}
// streak: số danh sách liền trước phiên t có mã
{
  const T = globalThis.VST.tomorrow, D = 86400, t0 = Date.UTC(2026, 11, 21, 3) / 1000;
  const h = [{ t: t0, syms: ['AAA'] }, { t: t0 + D, syms: ['AAA', 'BBB'] }, { t: t0 + 2 * D, syms: ['AAA', 'BBB'] }, { t: t0 + 3 * D, syms: ['AAA'] }];
  const r = [T.streak(h, t0 + 3 * D, 'AAA'), T.streak(h, t0 + 3 * D, 'BBB'), T.streak(h, t0 + 4 * D, 'BBB'), T.streak(h, t0 + 4 * D, 'AAA'), T.streak(null, t0, 'AAA')];
  if (r.join() !== '3,2,0,4,0') throw new Error('streak ' + r.join());
  console.log('streak ok');
}
// record: thành tích phiên kế tiếp của các danh sách đã lưu
{
  const T = globalThis.VST.tomorrow, D = 86400, t0 = Date.UTC(2026, 11, 21) / 1000 - 7 * 3600;
  const bars = { AAA: [10, 11, 12, 12].map((c, i) => ({ time: t0 + i * D, close: c })), BBB: [10, 9, 9, 9].map((c, i) => ({ time: t0 + i * D, close: c })) };
  const h = [{ t: t0 + 3600, syms: ['AAA', 'BBB'] }, { t: t0 + D + 3600, syms: ['AAA'] }, { t: t0 + 3 * D, syms: ['AAA'] }];
  const r = T.record(h, bars, t0 + 3 * D);
  if (r.lists !== 2 || r.n !== 3 || Math.abs(r.avg - ((0.1 - 0.1 + 1 / 11) / 3)) > 1e-9 || Math.abs(r.up - 2 / 3) > 1e-9) throw new Error('record ' + JSON.stringify(r));
  if (T.record([], bars, t0) !== null) throw new Error('record empty');
  console.log('record ok');
}
// record theo tiêu chí: chỉ tính danh sách có g
{
  const T = globalThis.VST.tomorrow, D = 86400, t0 = Date.UTC(2026, 11, 21) / 1000 - 7 * 3600;
  const bars = { AAA: [10, 11, 12].map((c, i) => ({ time: t0 + i * D, close: c })), BBB: [10, 9, 9].map((c, i) => ({ time: t0 + i * D, close: c })) };
  let h = T.rememberPicks([], t0 + 3600, ['AAA', 'BBB'], 20, { AAA: ['vcp'], BBB: ['pull', 'vcp'] });
  h.push({ t: t0 + D + 3600, syms: ['AAA'] }); // danh sách cũ không có g
  const a = T.record(h, bars, t0 + 2 * D, 'vcp'), b = T.record(h, bars, t0 + 2 * D, 'pull');
  if (a.n !== 2 || b.n !== 1 || Math.abs(b.avg + 0.1) > 1e-9 || T.record(h, bars, t0 + 2 * D).n !== 3) throw new Error('record gid ' + JSON.stringify([a, b]));
  console.log('record gid ok');
}
