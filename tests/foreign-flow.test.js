// Khối ngoại nhiều năm: hàm thuần js/foreign-flow.js, bộ đọc file ở Quản trị js/foreign-import.js, và quy tắc trong mục 23 supabase/schema.sql. Chạy: node tests/foreign-flow.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
globalThis.window = globalThis;
require('../js/foreign-flow.js'); require('../js/foreign-import.js');
VST.escapeHtml = (s) => String(s);
const F = VST.foreignFlow, I = VST.foreignImport, eq = (a, b, m) => assert.deepStrictEqual(a, b, m), ok = (v, m) => assert.ok(v, m);
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + e.message); } }
const T = 1e12, B = 1e9;

const DAYS = F.decode({ rows: [
  ['2026-12-23', 1000, 1500, 200, 50, 30, 10, 'fff'], ['2018-01-23', null, null, 5, 4, 3, 2, '-ff'], ['2016-12-13', 300, 100, null, null, null, null, 'f--'],
  ['2026-12-28', 2000, 1500, null, null, 20, 10, 'f-f'], ['2026-12-29', 100, 700, 0, 0, null, null, 'v--'], ['bậy', 1, 2]] });

test('decode: triệu đồng → đồng, xếp theo ngày, số trống hoặc 0 thành null', () => {
  eq(DAYS.map((d) => d.date), ['2016-12-13', '2018-01-23', '2026-12-23', '2026-12-28', '2026-12-29']);
  eq(DAYS[2].HOSE, [1000e6, 1500e6]); eq(DAYS[4].HNX, null); eq(DAYS[1].HOSE, null);
});
test('Tổng = HSX + UPCoM, HSX gồm HNX; sàn HOSE trống thì phiên đó thiếu, không thành 0', () => {
  const net = (ex) => F.series(DAYS, ex).map((r) => r.date + ' ' + r.net / 1e6);
  eq(net('hsx'), ['2016-12-13 200', '2026-12-23 -350', '2026-12-28 500', '2026-12-29 -600']);
  eq(net('upcom'), ['2018-01-23 1', '2026-12-23 20', '2026-12-28 10']);
  eq(net('all'), ['2016-12-13 200', '2026-12-23 -330', '2026-12-28 510', '2026-12-29 -600']);
  eq(F.dateOf(F.series(DAYS, 'all')[0].time), '2016-12-13');
});
test('gaps: phiên thiếu sàn hoặc thiếu hẳn đều được nêu; HNX trống sau 23/12/2026 là đúng', () => {
  eq(F.gaps(DAYS, 'all'), ['2016-12-13', '2018-01-23']); eq(F.gaps(DAYS, 'upcom'), ['2016-12-13', '2026-12-29']);
  eq(F.gaps(DAYS, 'hsx', ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-30'], '2020-01-01'), ['2026-12-22', '2026-12-24']);
});
test('merge: chỉ thêm phiên máy chủ chưa có; nguồn không tách sàn thì chỉ có tổng', () => {
  const t = (d) => Date.parse(d) / 1000 - 7 * 3600;
  const m = F.merge(DAYS, [{ time: t('2026-12-29'), buyVal: 9 * T, sellVal: 0, ex: { HOSE: [9 * T, 0] } }, { time: t('2026-12-30'), buyVal: 5 * B, sellVal: 2 * B, ex: { HOSE: [4 * B, 2 * B], UPCOM: [1 * B, 0], HNX: [0, 0] } }, { time: t('2026-12-31'), buyVal: 3 * B, sellVal: 1 * B }]);
  eq(m.length, 7); eq(m[4].HOSE, [100e6, 700e6], 'số máy chủ thắng'); eq(F.pick(m[5], 'all'), [5 * B, 2 * B]); eq(F.pick(m[5], 'hsx'), [4 * B, 2 * B]); eq(m[5].HNX, null);
  eq(F.pick(m[6], 'all'), [3 * B, 1 * B]); eq(F.pick(m[6], 'hsx'), null); eq(F.pick(m[6], 'upcom'), null);
});
test('buckets: phiên / tuần / tháng / quý, tổng các cột bằng tổng các phiên', () => {
  const rows = []; for (let t = Date.parse('2010-12-24'); t <= Date.parse('2026-12-29'); t += 86400000) { const d = new Date(t); if (d.getUTCDay() % 6) rows.push([d.toISOString().slice(0, 10), 30, 10 + (rows.length % 7) * 5, null, null, 1, 1]); }
  const l = F.series(F.decode({ rows }), 'all'), sum = (a) => a.reduce((x, y) => x + y.net, 0);
  const d = F.buckets(l, '20d'), y = F.buckets(l, '1y'), f = F.buckets(l, '5y'), a = F.buckets(l, 'all');
  eq([d.length, y.length, f.length, a.length], [20, 53, 60, 65]); eq(d[19].from, '2026-12-29'); eq(new Date(y[0].from).getUTCDay(), 1); eq(f[0].from, '2022-01-03'); eq(a[0].from, '2010-12-24');
  eq(sum(a), sum(l)); eq(F.total(a).n, l.length); eq(sum(y), sum(l.filter((r) => r.date >= y[0].from)));
  eq([F.nameOf(y[52], 'week'), F.nameOf(f[59], 'month'), F.nameOf(a[64], 'quarter'), F.nameOf(d[19], 'day')], ['Tuần 28/12 – 29/12/2026', 'Tháng 12/2026', 'Quý 4/2026', 'Phiên 29/12/2026']);
  eq(F.buckets([], '1y'), []); eq(F.group(l, 'year').length, 17);
});

const HEAD = ['Ngày', 'Tổng KL mua (CP)', 'Tổng GT mua (tỷ VND)', 'Tổng KL bán (CP)', 'Tổng GT bán (tỷ VND)', 'Tổng KL ròng (CP)', 'Tổng GT ròng (tỷ VND)', 'KL mua khớp lệnh (CP)', 'GT mua khớp lệnh (tỷ VND)', 'KL bán khớp lệnh (CP)', 'GT bán khớp lệnh (tỷ VND)',
  'KL mua thỏa thuận (CP)', 'GT mua thỏa thuận (tỷ VND)', 'KL bán thỏa thuận (CP)', 'GT bán thỏa thuận (tỷ VND)', 'Room NN còn lại (CP)'];
const fiin = (ex, rows) => [[null], ['Thống kê giá'], ['Sàn giao dịch', ex], HEAD, [], ['Tổng', 9, 9, 9, 9], ['Trung bình', 1, 1, 1, 1]].concat(rows, [[null], ['Liên hệ: 0123']]);
test('parseSheet: file FiinProX, bỏ dòng Tổng, Trung bình, chân trang; ngày trống và ngày Fiin ghi thiếu không gửi', () => {
  const r = F.parseSheet(fiin('UpcomIndex', [[43455, 1000, 2.5, 400, 1.25, 600, 1.25, 900, 2, 400, 1.25], ['20/12/2018', 0, 0, 0, 0, 0, 0], ['19/12/2018', null, null, null, null], ['18/12/2018', 10, 1, 10, 1, 0, 0, 90, 30, 10, 1], [43455, 1, 1, 1, 1]]));
  eq(r.rows, [['2018-12-21', 'UPCOM', 2.5 * B, 1.25 * B, 1000, 400]]); eq([r.zero, r.partial, r.dup], [2, 1, 1]); eq(r.boards, { UPCOM: { n: 1, from: '2018-12-21', to: '2018-12-21' } });
});
test('parseSheet: bảng tự lập, cột Sàn, đơn vị đồng / tỷ / đoán theo độ lớn; không đoán được thì báo', () => {
  eq(F.parseSheet([['Ngày', 'Sàn', 'Mua', 'Bán'], ['04/07/2007', 'HSX', '1.120,5', '90'], ['2007-07-04', 'UPCoM', '3', '1']]).rows, [['2007-07-04', 'HOSE', 1120.5 * B, 90 * B, null, null], ['2007-07-04', 'UPCOM', 3 * B, 1 * B, null, null]]);
  eq(F.parseSheet([['Ngày', 'Giá trị mua (đồng)', 'Giá trị bán (đồng)'], ['04/07/2007', 5e9, 4e9]], { board: 'HNX' }).rows, [['2007-07-04', 'HNX', 5e9, 4e9, null, null]]);
  eq(F.parseSheet([['Date', 'Exchange', 'Buy value', 'Sell value', 'Buy volume', 'Sell volume'], ['2020-01-02', 'HOSE', 5e11, 4e11, 7, 8]]).rows, [['2020-01-02', 'HOSE', 5e11, 4e11, 7, 8]]);
  ok(/sàn nào/.test(F.parseSheet([['Ngày', 'Mua', 'Bán'], ['04/07/2007', 1, 2]]).error)); ok(/đơn vị/.test(F.parseSheet([['Ngày', 'Mua', 'Bán'], ['04/07/2007', 5e5, 2]], { board: 'HNX' }).error));
  ok(/tiêu đề/.test(F.parseSheet([['a', 'b']]).error)); ok(/dòng ngày/.test(F.parseSheet([['Ngày', 'Sàn', 'Mua', 'Bán'], ['x', 'HNX', 1, 2]]).error));
});
test('đọc ngày, số: kiểu Việt và kiểu Anh, ngày sai thì bỏ', () => {
  eq([F.dateIn('5/3/2020'), F.dateIn('31/02/2020'), F.dateIn('2020-3-5'), F.dateIn(40000), F.dateIn('Tổng')], ['2020-03-05', null, '2020-03-05', '2009-07-06', null]);
  eq([F.numIn('1.234,5'), F.numIn('1,234.5'), F.numIn('0,125'), F.numIn('12,500'), F.numIn('-3.5'), F.numIn('n/a')], [1234.5, 1234.5, 0.125, 12500, -3.5, null]);
});
test('combine: nhiều file một sàn, chồng ngày không trùng; hai file ghi khác nhau thì báo', () => {
  const a = fiin('VNINDEX', [[43455, 1, 2, 1, 1], [43454, 1, 5, 1, 1]]), b = fiin('VNINDEX', [[43454, 1, 5, 1, 1], [43453, 1, 7, 1, 1]]), c = fiin('VNINDEX', [[43455, 1, 3, 1, 1]]);
  const r = I.combine([{ name: 'a.xlsx', sheets: [a] }, { name: 'b.xlsx', sheets: [[['ghi chú']], b] }, { name: 'c.xlsx', sheets: [c] }, { name: 'd.pdf', sheets: [], error: 'Không mở được file này.' }]);
  eq(r.rows.map((x) => x[0] + ' ' + x[2] / B), ['2018-12-19 7', '2018-12-20 5', '2018-12-21 2']); eq(r.clash, 1); eq(r.files.map((f) => f.error || Object.keys(f.boards)[0]), ['HOSE', 'HOSE', 'HOSE', 'Không mở được file này.']);
});
test('view: trạng thái theo từng nguồn', () => {
  eq(I.view(undefined).state, 'none');
  const v = I.view({ src: [{ ex: 'HNX', src: 'fiin', lo: '2010-12-24', hi: '2026-12-23', n: 3988 }, { ex: 'HOSE', src: 'fiin', lo: '2010-12-24', hi: '2026-12-29', n: 3992 }], job: { ok_at: '2026-12-29T09:05:00Z', fails: 0 } });
  eq(v.state, 'on'); ok(v.lines[0].startsWith('File Fiin: HSX 3.992 phiên, 24/12/2010 – 29/12/2026; HNX')); ok(/chưa có/.test(v.lines[1])); eq(I.view({ src: [], job: { fails: 5 } }).state, 'off');
});
test('schema.sql mục 23: bật RLS, không ai ghi thẳng, hàm nội bộ không gọi được từ ngoài, không bao giờ lưu số 0', () => {
  const s = fs.readFileSync(path.join(__dirname, '../supabase/schema.sql'), 'utf8'), m = s.slice(s.indexOf('-- 23. Khối ngoại'));
  ok(m.length > 5000); ok(/alter table public\.foreign_flow enable row level security/.test(m)); ok(/alter table public\.foreign_job enable row level security/.test(m)); ok(/check \(bv \+ sv > 0\)/.test(m)); ok(!/grant (insert|update|delete)/.test(m));
  ['foreign_take(jsonb)', 'foreign_tick()'].forEach((f) => ok(m.includes('revoke execute on function public.' + f + ' from public, anon, authenticated'), f)); ok(/has_page\('overview'\)/.test(m)); ok(/if not public\.is_admin\(\)[\s\S]*foreign_job/.test(m));
});
console.log(pass + ' đạt, ' + fail + ' hỏng'); process.exit(fail ? 1 : 0);
