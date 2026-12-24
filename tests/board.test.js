// Kiểm thử danh mục theo dõi sửa được của Đồ thị kỹ thuật (VST.watchlist trong js/board.js). Chạy: node tests/board.test.js
const path = require('path');
global.window = global;
require(path.join(__dirname, '..', 'js', 'watch-store.js'));
require(path.join(__dirname, '..', 'js', 'board.js'));
const W = VST.watchlist;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('mong ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }

test('clean: chưa lưu → mặc định; viết hoa, bỏ trùng, bỏ mã sai, tối đa MAX', function () {
  eq(W.clean(null, ['HPG', 'FPT']), ['HPG', 'FPT']);
  eq(W.clean(['hpg', 'HPG', 'x', '', null, 'VN30F1M', 'a-b'], ['FPT']), ['HPG', 'VN30F1M']);
  eq(W.clean([], ['FPT']), []);
  const many = []; for (let i = 0; i < 130; i++) many.push('M' + (100 + i));
  eq(W.clean(many).length, W.MAX);
});

test('add: thêm lên đầu, báo trùng / sai / đầy', function () {
  let r = W.add(['FPT'], ' hpg ');
  eq(r, { list: ['HPG', 'FPT'], error: null });
  r = W.add(['FPT'], 'fpt'); eq(r.list, ['FPT']); eq(!!r.error, true);
  r = W.add(['FPT'], '#'); eq(!!r.error, true);
  const full = []; for (let i = 0; i < W.MAX; i++) full.push('M' + (100 + i));
  r = W.add(full, 'HPG'); eq(r.list.length, W.MAX); eq(!!r.error, true);
});

test('remove: bỏ đúng mã', function () {
  eq(W.remove(['HPG', 'FPT', 'VNM'], 'FPT'), ['HPG', 'VNM']);
  eq(W.remove(['HPG'], 'XXX'), ['HPG']);
});

test('addMany: thêm nhiều mã lên đầu, bỏ trùng, dừng khi đầy', function () {
  let r = W.addMany(['FPT'], ['hpg', 'FPT', 'VNM', 'HPG', '#']);
  eq(r.list, ['HPG', 'VNM', 'FPT']); eq(r.added, ['HPG', 'VNM']); eq(r.skipped, 1); eq(r.full, 0);
  const near = []; for (let i = 0; i < W.MAX - 1; i++) near.push('M' + (100 + i));
  r = W.addMany(near, ['AAA', 'BBB', 'CCC']);
  eq(r.added, ['AAA']); eq(r.full, 2); eq(r.list.length, W.MAX);
  r = W.addMany(null, ['SSI']); eq(r.list, ['SSI']);
});

test('sắp xếp danh mục theo cột', function () {
  eq(W.cleanSort(null), { key: '', dir: -1 });
  eq(W.cleanSort({ key: 'xx', dir: 1 }), { key: '', dir: -1 });
  let s = W.nextSort(null, 'pct'); eq(s, { key: 'pct', dir: -1 });
  s = W.nextSort(s, 'pct'); eq(s, { key: 'pct', dir: 1 });
  s = W.nextSort(s, 'pct'); eq(s, { key: '', dir: -1 });
  eq(W.nextSort(null, 'symbol'), { key: 'symbol', dir: 1 });
  eq(W.nextSort({ key: 'pct', dir: 1 }, 'price'), { key: 'price', dir: -1 });
  const rows = [
    { symbol: 'HPG', i: 0, price: 25, chg: 0.5, pct: 2 },
    { symbol: 'FPT', i: 1, price: 120, chg: -1, pct: -0.8 },
    { symbol: 'XXX', i: 2, price: null, chg: null, pct: null },
    { symbol: 'ACB', i: 3, price: 24, chg: 0.7, pct: 3 },
  ];
  const sym = (l) => l.map((r) => r.symbol);
  eq(sym(W.sortRows(rows, { key: 'pct', dir: -1 })), ['ACB', 'HPG', 'FPT', 'XXX']);
  eq(sym(W.sortRows(rows, { key: 'pct', dir: 1 })), ['FPT', 'HPG', 'ACB', 'XXX']);
  eq(sym(W.sortRows(rows, { key: 'price', dir: -1 })), ['FPT', 'HPG', 'ACB', 'XXX']);
  eq(sym(W.sortRows(rows, { key: 'symbol', dir: 1 })), ['ACB', 'FPT', 'HPG', 'XXX']);
  eq(sym(W.sortRows(rows.slice().reverse(), { key: '', dir: -1 })), ['HPG', 'FPT', 'XXX', 'ACB']);
});

test('splitInput: dán danh sách mã', function () {
  const code = (w) => ['HPG', 'FPT', 'VNM', 'HOA'].indexOf(w.toUpperCase()) >= 0;
  eq(W.splitInput('HPG, FPT;VNM', code), ['HPG', 'FPT', 'VNM']);
  eq(W.splitInput('HPG\nFPT\n', code), ['HPG', 'FPT']);
  eq(W.splitInput('hpg fpt vnm', code), ['hpg', 'fpt', 'vnm']);
  eq(W.splitInput('hoa phat', code), null, 'tên công ty có dấu cách giữ nguyên');
  eq(W.splitInput('HPG', code), null);
  eq(W.splitInput('HPG,', code), null, 'một mục');
  eq(W.splitInput('', code), null);
  eq(W.copyText(['HPG', 'FPT']), 'HPG, FPT');
});

console.log(pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0);
