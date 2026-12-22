// Kiểm thử thống kê mùa vụ (js/season.js): node tests/season.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'market-clock.js'));
require(path.join(__dirname, '..', 'js', 'season.js'));
const S = globalThis.VST.season;

let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈ ' + b + ', nhận ' + a); }

// Nến ngày làm việc từ y0-m0-d0, giá theo hàm f(i, ngày). Thời điểm 0h giờ VN.
function bars(y, m, d, n, f, skip) {
  const out = [];
  let t = Date.UTC(y, m - 1, d) / 1000 - 7 * 3600;
  let i = 0;
  while (out.length < n) {
    const x = new Date((t + 7 * 3600) * 1000);
    const wd = x.getUTCDay();
    if (wd && wd < 6 && !(skip && skip(x))) { out.push({ time: t, close: f(i, x) }); i++; }
    t += 86400;
  }
  return out;
}

test('ngày theo giờ VN, nến 0h VN và 0h UTC cùng ngày', function () {
  const a = S.toSeries([{ time: Date.UTC(2026, 0, 5) / 1000 - 7 * 3600, close: 10 }]);
  const b = S.toSeries([{ time: Date.UTC(2026, 0, 5) / 1000, close: 10 }]);
  eq(a[0].d, b[0].d); eq(a[0].wd, 1); eq(S.fmtDay(a[0].d), '05/01/2026');
});

test('stats: trung bình, trung vị, tỷ lệ tăng, kiểm định t', function () {
  const s = S.stats([0.01, 0.03, -0.02, 0.02, null]);
  eq(s.n, 4); near(s.mean, 0.01); near(s.median, 0.015); eq(s.up, 0.75); eq(s.best, 0.03); eq(s.worst, -0.02);
  // t = 0,01 / (0,0216025 / 2) = 0,92582 ; p hai phía, 3 bậc tự do ≈ 0,4228
  near(s.t, 0.92582, 1e-4); near(s.p, 0.4228, 2e-3);
  near(S.tTwoSided(2.228, 10), 0.05, 1e-4, 'giá trị bảng t');
  eq(S.stats([]).n, 0); eq(S.stats([0.1]).p, null);
});

test('monthly: lợi suất tháng = đóng cửa cuối tháng / cuối tháng trước, tháng đang chạy tách riêng', function () {
  // Giá = 100 suốt tháng 1, 110 tháng 2, 99 tháng 3 (đến giữa tháng).
  const b = bars(2026, 1, 1, 55, function (i, x) { return [100, 110, 99][x.getUTCMonth()]; });
  const s = S.toSeries(b);
  const t = S.monthly(s, s[s.length - 1].d);
  eq(t.years.join(), '2026'); eq(t.cells[2026][0], null); near(t.cells[2026][1], 0.1); near(t.cells[2026][2], -0.1);
  eq(t.live.m, 2);
  const st = S.monthStats(t);
  eq(st[1].n, 1); eq(st[2].n, 0, 'tháng chạy dở không tính');
  near(t.total[2026], -0.01);
  eq(S.monthly(s, s[s.length - 1].d + 40).live, null, 'sang tháng khác thì tháng 3 đã xong');
});

test('monthly: thiếu trọn một tháng thì không gán lợi suất gộp', function () {
  const b = bars(2026, 1, 1, 60, function () { return 100; }, function (x) { return x.getUTCMonth() === 1; });
  b[b.length - 1].close = 200;
  eq(S.monthly(S.toSeries(b)).cells[2026][2], null);
});

test('weekday: thứ Hai tăng 1%, còn lại đứng yên', function () {
  let c = 100;
  const b = bars(2026, 1, 1, 100, function (i, x) { if (x.getUTCDay() === 1) c *= 1.01; return c; });
  const w = S.weekday(S.toSeries(b));
  near(w[1].mean, 0.01, 1e-9); eq(w[1].up, 1); near(w[3].mean, 0); eq(w[0].n, 0);
});

test('turnOfMonth: phiên đầu tháng tăng', function () {
  let c = 100, last = -1;
  const b = bars(2026, 1, 1, 120, function (i, x) { const m = x.getUTCMonth(); if (m !== last) { if (last >= 0) c *= 1.02; last = m; } return c; });
  const t = S.turnOfMonth(S.toSeries(b), 3);
  eq(t.offsets.map((o) => o.off).join(), '-3,-2,-1,1,2,3');
  near(t.offsets[3].mean, 0.02, 1e-9); near(t.offsets[2].mean, 0); near(t.rest.mean, 0);
});

test('mùng 1 Tết và thứ Năm tuần 3 đúng lịch', function () {
  eq(S.tetDays(2024, 2027).map(S.fmtDay).join(' '), '10/02/2024 29/01/2025 17/02/2026 06/02/2027');
  eq(S.nthWeekday(2026, 2026, 4, 3).slice(0, 3).map(S.fmtDay).join(' '), '15/01/2026 19/02/2026 19/03/2026');
});

test('events (Tết): gốc là phiên cuối trước Tết, phiên +1 là phiên đầu sau Tết', function () {
  const tet = S.tetDays(2026, 2026);
  // Nghỉ 5 ngày từ 16 đến 20/2; giá trước Tết 100, sau Tết 105.
  const b = bars(2026, 1, 1, 60, function (i, x) { return x < new Date(Date.UTC(2026, 1, 16)) ? 100 : 105; },
    function (x) { return x.getUTCMonth() === 1 && x.getUTCDate() >= 16 && x.getUTCDate() <= 20; });
  const e = S.events(S.toSeries(b), tet, { before: 5, after: 5 });
  eq(e.list.length, 1); eq(S.fmtDay(e.list[0].base), '13/02/2026');
  near(e.list[0].path[5], 0); near(e.list[0].path[6], 0.05); near(e.pre.mean, 0); near(e.post.mean, 0.05);
});

test('events (đáo hạn): phiên 0 đúng ngày, ngày nghỉ lùi về phiên trước', function () {
  const b = bars(2026, 1, 1, 60, function (i, x) { return x.getUTCMonth() === 1 && x.getUTCDate() >= 18 ? 90 : 100; },
    function (x) { return x.getUTCMonth() === 1 && x.getUTCDate() === 19; });
  const e = S.events(S.toSeries(b), [S.dayFrom(2026, 1, 19)], { before: 3, after: 3, traded: true });
  near(e.day0.mean, -0.1, 1e-9, 'phiên 18/2 thay cho 19/2'); near(e.list[0].path[2], 0, 1e-9, 'phiên −1 là gốc');
  near(e.pre.mean, 0);
});

test('events: thiếu phiên tương lai → null, không tính vào trung bình', function () {
  const b = bars(2026, 1, 1, 34, function () { return 100; });
  const e = S.events(S.toSeries(b), [S.dayFrom(2026, 1, 17)], { before: 5, after: 10 });
  eq(e.post.n, 0); eq(e.pre.n, 1);
});

test('excess: trừ lợi suất chỉ số cùng phiên', function () {
  const a = S.toSeries(bars(2026, 1, 1, 10, (i) => 100 * Math.pow(1.02, i)));
  const m = S.toSeries(bars(2026, 1, 1, 10, (i) => 100 * Math.pow(1.01, i)));
  const x = S.excess(a, m);
  eq(x[0].r, null); near(x[5].r, 0.01, 1e-12);
});

test('yearPath: trung bình các năm trước, năm nay tách riêng và dừng ở phiên cuối', function () {
  const b = bars(2023, 12, 25, 560, function (i, x) { return x.getUTCFullYear() === 2023 ? 100 : x.getUTCFullYear() === 2024 ? 110 : 121; });
  const p = S.yearPath(S.toSeries(b));
  eq(p.curYear, 2026); eq(p.n, 2); near(p.avg[200], (0.1 + 0.1) / 2, 1e-9);
  near(p.cur[5], 0, 1e-9); eq(p.cur[365], null);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
