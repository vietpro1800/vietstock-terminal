// Kiểm thử js/powerrank-screen.js: node tests/powerrank-screen.test.js
require('../js/powerrank-screen.js');
const S = globalThis.VST.prScreen;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + e.message); } }
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const rows = [
  { rank: 1, symbol: 'AAA', exchange: 'HOSE', sector: 'Thép', total: 80, groups: { a: 8, b: 6 }, price: 20, iv: 30000, pe: 8, pb: 1.2 },
  { rank: 2, symbol: 'BBB', exchange: 'HNX', sector: 'Thép', total: 65, groups: { a: 9, b: 4 }, price: 40, iv: 35000, pe: 15, pb: 2 },
  { rank: 3, symbol: 'CCC', exchange: 'HOSE', sector: 'Bán lẻ', total: 50, groups: { a: 5, b: 5 }, price: 10, iv: null, pe: -3, pb: 0.8 },
];

test('clean: bỏ khóa lạ, số ngoài khoảng, nhận dấu phẩy', function () {
  const c = S.clean({ total: '70', pe: '12,5', pb: -1, under: 'yes', x: 1, gmin: 11 });
  eq(JSON.stringify(c), JSON.stringify({ total: 70, pe: 12.5 }));
  eq(S.isEmpty({}), true); eq(S.isEmpty({ under: true }), false);
});

test('apply: tổng, mọi nhóm, P/E, P/B, dưới giá trị nội tại; thiếu số liệu = không khớp', function () {
  const sym = (f) => S.apply(rows, f).map((r) => r.symbol).join(',');
  eq(sym({}), 'AAA,BBB,CCC');
  eq(sym({ total: 60 }), 'AAA,BBB');
  eq(sym({ gmin: 5 }), 'AAA,CCC');
  eq(sym({ pe: 10 }), 'AAA', 'P/E âm bị loại');
  eq(sym({ pb: 1.5 }), 'AAA,CCC');
  eq(sym({ under: true }), 'AAA', 'BBB giá 40 > 35, CCC không có giá trị NT');
  eq(sym({ total: 60, pe: 12, under: true }), 'AAA');
  eq(S.describe({ total: 60, pb: 1.5, under: true }), 'Tổng ≥ 60, P/B ≤ 1,5, Giá ≤ giá trị nội tại');
});

test('saved: lưu, ghi đè trùng tên lên đầu, xóa, dọn dữ liệu hỏng, tối đa 20', function () {
  let l = S.saved.save([], 'Rẻ', { pe: 10 });
  l = S.saved.save(l, 'Tốt', { total: 70 });
  l = S.saved.save(l, 'rẻ', { pe: 8 });
  eq(l.map((x) => x.name).join(','), 'rẻ,Tốt'); eq(l[0].f.pe, 8);
  eq(S.saved.save(l, 'Trống', {}).length, 2, 'bộ lọc rỗng không lưu');
  eq(S.saved.remove(l, 'TỐT').length, 1);
  eq(S.saved.clean([null, { name: '', f: { pe: 1 } }, { name: 'x', f: { bad: 1 } }, 'a']).length, 0);
  let big = [];
  for (let i = 0; i < 25; i++) big = S.saved.save(big, 'B' + i, { total: i });
  eq(big.length, 20); eq(big[0].name, 'B24');
});

test('parseSymbols + compare: tối đa 4 mã, mã thiếu, cột tốt nhất', function () {
  eq(S.parseSymbols('aaa, bbb;ccc aaa ddd eee').join(','), 'AAA,BBB,CCC,DDD');
  const c = S.compare(rows, ['AAA', 'BBB', 'ZZZ', 'CCC'], [{ id: 'a', label: 'Nhóm A' }, { id: 'b', label: 'Nhóm B' }]);
  eq(c.symbols.join(','), 'AAA,BBB,CCC'); eq(c.missing.join(','), 'ZZZ');
  const row = (l) => c.rows.find((r) => r.label === l);
  eq(row('Tổng điểm').best, 0); eq(row('Nhóm A').best, 1); eq(row('Hạng').best, 0);
  eq(row('P/E').best, 0, 'P/E âm không được chọn'); eq(row('P/B').best, 2);
  eq(row('Tiềm năng so với giá').values[2], null);
  eq(Math.round(row('Tiềm năng so với giá').values[0] * 100), 50);
  eq(row('Giá (nghìn đồng)').best, -1, 'giá không xếp tốt/xấu');
  eq(S.compare(rows, ['AAA'], []).rows[1].best, -1, '1 mã thì không tô');
});

test('toCsv: BOM, tiêu đề, ô có dấu phẩy, số trống', function () {
  const csv = S.toCsv(rows.slice(0, 2), [{ label: 'Mã', get: (r) => r.symbol }, { label: 'Ngành, nhóm', get: (r) => r.sector + ', x' }, { label: 'P/E', get: (r) => (r.pe > 10 ? null : r.pe) }]);
  eq(csv.charCodeAt(0), 0xfeff);
  eq(csv.slice(1), 'Mã,"Ngành, nhóm",P/E\r\nAAA,"Thép, x",8\r\nBBB,"Thép, x",');
});

console.log('\n' + pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
