// Khối ngoại nhiều năm: hàm thuần js/foreign-flow.js, bảng tải về ở Quản trị js/foreign-export.js, và quy tắc trong mục 23 supabase/schema.sql. Chạy: node tests/foreign-flow.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
globalThis.window = globalThis;
require('../js/foreign-flow.js'); require('../js/foreign-export.js');
VST.escapeHtml = (s) => String(s);
const F = VST.foreignFlow, I = VST.foreignExport, eq = (a, b, m) => assert.deepStrictEqual(a, b, m), ok = (v, m) => assert.ok(v, m);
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
test('ownOf: ô thứ chín là % nước ngoài nắm của HSX, trống hoặc 0 thì không có số, không thành 0%', () => {
  const l = F.decode([['2026-12-28', 1, 2, null, null, 1, 1, 'f-f', 12.041], ['2026-12-29', 1, 2, null, null, 1, 1, 'v-v', null], ['2026-12-30', 1, 2, null, null, 1, 1, 'v-v', 0], ['2018-08-29', 1, 2, 3, 4, 1, 1, 'fff']]);
  eq(F.ownOf(l), [{ date: '2026-12-28', own: 12.041 }]); eq(F.ownOf(null), []); eq(I.table({ rows: [['2026-12-28', 1000000, 2000000, null, null, 1000, 0, 'f-f', 12.041]] }).rows[0].length, 12, 'file tải về không đổi');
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

test('decode nhận cả mảng rows: trang Tổng quan và nút tải cùng ra đủ phiên', () => {
  const rows = [['2010-12-24', 1, 2, 3, 4, 5, 6, 'fff']]; eq(F.decode(rows), F.decode({ rows })); eq(F.decode(rows).length, 1); eq(F.decode(null), []);
  ok(/VST\.foreignFlow\.decode\(r\)/.test(fs.readFileSync(path.join(__dirname, '../js/overview-page.js'), 'utf8')));
});
test('bảng tải về: mới nhất ở trên, tỷ đồng, HSX gồm HNX, Tổng = HSX + UPCoM, nguồn và chỗ thiếu ghi rõ', () => {
  const t = I.table({ rows: [['2018-01-23', null, null, 5000, 4000, 3000, 2000, '-ff'], ['2022-03-01', 1000000, 1500500, 200000, 50000, 30000, 10000, 'ffv'], ['2026-12-28', 2000000, 1500000, null, null, 20000, 10000, 'f-f'], ['2026-12-31', 100000, 700000, null, null, 1000, 0, 'v-v']] });
  eq([t.from, t.to, t.head.length], ['2018-01-23', '2026-12-31', 12]); ok(t.rows.every((r) => r.length === 12));
  eq(t.rows[0], ['2026-12-31', 100, 700, -600, 1, 0, 1, 101, 700, -599, 'VNDirect', '']);
  eq(t.rows[1].slice(1), [2000, 1500, 500, 20, 10, 10, 2020, 1510, 510, 'FiinProX', '']);
  eq(t.rows[2].slice(1), [1200, 1550.5, -350.5, 30, 10, 20, 1230, 1560.5, -330.5, 'HOSE FiinProX, HNX FiinProX, UPCoM VNDirect', '']);
  eq(t.rows[3], ['2018-01-23', null, null, null, 3, 2, 1, null, null, null, 'FiinProX', 'Nguồn không có số HOSE']);
  eq(I.table({ rows: [] }).rows, []); eq(I.sourceOf('---'), '');
});
test('view: trạng thái theo từng nguồn', () => {
  eq(I.view(undefined).state, 'none');
  const v = I.view({ src: [{ ex: 'HNX', src: 'fiin', lo: '2010-12-24', hi: '2026-12-23', n: 3988 }, { ex: 'HOSE', src: 'fiin', lo: '2010-12-24', hi: '2026-12-29', n: 3992 }], job: { ok_at: '2026-12-29T09:05:00Z', fails: 0 } });
  eq(v.state, 'on'); ok(v.lines[0].startsWith('Từ file Fiin: HSX 3.992 phiên, 24/12/2010 – 29/12/2026; HNX')); ok(/chưa có/.test(v.lines[1])); eq(I.view({ src: [], job: { fails: 5 } }).state, 'off');
});
test('schema.sql mục 23: bật RLS, không ai ghi thẳng, hàm nội bộ không gọi được từ ngoài, không bao giờ lưu số 0', () => {
  const s = fs.readFileSync(path.join(__dirname, '../supabase/schema.sql'), 'utf8'), m = s.slice(s.indexOf('-- 23. Khối ngoại'));
  ok(m.length > 5000); ok(/alter table public\.foreign_flow enable row level security/.test(m)); ok(/alter table public\.foreign_job enable row level security/.test(m)); ok(/check \(bv \+ sv > 0\)/.test(m)); ok(!/grant (insert|update|delete)/.test(m));
  ['foreign_take(jsonb)', 'foreign_tick()'].forEach((f) => ok(m.includes('revoke execute on function public.' + f + ' from public, anon, authenticated'), f)); ok(/has_page\('overview'\)/.test(m)); ok(/if not public\.is_admin\(\)[\s\S]*foreign_job/.test(m));
});
test('schema.sql mục 24 và foreign_own: chỉ đọc theo quyền Tổng quan, lịch nội bộ, lệch bất thường thì không ghi', () => {
  const s = fs.readFileSync(path.join(__dirname, '../supabase/schema.sql'), 'utf8'), m = s.slice(s.indexOf('-- 24. Lịch thêm'));
  ok(/alter table public\.foreign_own enable row level security/.test(s) && /revoke all on public\.foreign_own from anon, authenticated/.test(s) && /alter table public\.foreign_own_job enable row level security/.test(m)); ok(!/service_role/.test(m));
  ok(/revoke execute on function public\.foreign_own_tick\(\) from public, anon, authenticated/.test(m)); ok(/abs\(now_pct - was\) > 1/.test(m)); ok(s.indexOf('create table if not exists public.foreign_own (') < s.indexOf('function public.foreign_history('), 'bảng phải có trước hàm');
});
console.log(pass + ' đạt, ' + fail + ' hỏng'); process.exit(fail ? 1 : 0);
