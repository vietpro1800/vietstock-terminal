// Kiểm thử quyền từng mục phía trình duyệt (VST.auth.canOpen / allowedPages trong js/auth.js): node tests/permissions.test.js
// Quyền thật do RLS (public.has_page trong supabase/schema.sql) và edge function kiểm; đây chỉ là phần ẩn/hiện.
const path = require('path');
globalThis.window = globalThis;
globalThis.top = globalThis;
globalThis.location = { href: 'https://example.github.io/app/index.html' };
globalThis.document = { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, addEventListener() {} };
globalThis.VST = { config: { supabase: { url: '', publishableKey: '' } } };
require(path.join(__dirname, '..', 'js', 'auth.js'));
const auth = globalThis.VST.auth;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

const user = { role: 'user', status: 'active', pages: ['overview', 'paper'] };
const admin = { role: 'admin', status: 'active', pages: [] };

test('người dùng chỉ mở được mục được cấp', function () {
  eq(auth.canOpen(user, 'overview'), true);
  eq(auth.canOpen(user, 'paper'), true);
  eq(auth.canOpen(user, 'dashboard'), false);
  eq(auth.canOpen(user, 'admin'), false, 'trang quản trị');
});

test('trang quản trị không mở được dù pages có "admin"', function () {
  eq(auth.canOpen({ role: 'user', pages: ['admin'] }, 'admin'), false);
});

test('admin mở mọi mục kể cả khi pages rỗng', function () {
  auth.PAGES.forEach((p) => eq(auth.canOpen(admin, p.id), true, p.id));
});

test('không có hồ sơ hoặc thiếu pages → không mở gì', function () {
  eq(auth.canOpen(null, 'overview'), false);
  eq(auth.canOpen({ role: 'user' }, 'overview'), false);
  eq(auth.allowedPages({ role: 'user', pages: [] }).length, 0);
});

test('allowedPages giữ thứ tự thanh điều hướng', function () {
  eq(auth.allowedPages({ role: 'user', pages: ['paper', 'overview'] }).map((p) => p.id).join(','), 'overview,paper');
  eq(auth.allowedPages(admin).length, auth.PAGES.length);
});

test('id trang khớp danh sách cấp sẵn trong supabase/schema.sql', function () {
  const sql = require('fs').readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8');
  const m = /update public\.profiles\s+set pages = array\[([^\]]+)\]/.exec(sql);
  if (!m) throw new Error('không thấy câu cấp quyền ban đầu');
  const ids = m[1].replace(/['\s]/g, '').split(',');
  eq(ids.join(','), auth.PAGES.filter((p) => !p.admin && !p.perm && !p.optIn).map((p) => p.id).join(','));
});

test('Trò chơi: chỉ admin thấy cho tới khi được cấp, có cột ở bảng quyền', function () {
  eq(auth.canOpen({ role: 'user', pages: ['overview', 'temple'] }, 'games'), false);
  eq(auth.canOpen({ role: 'user', pages: ['games'] }, 'games'), true);
  eq(auth.permColumns().some((c) => c.id === 'games'), true);
});

test('trang con Forex & Vàng / Crypto dùng chung quyền của trang tổng quan', function () {
  const u = { role: 'user', pages: ['forex'] };
  eq(auth.canOpen(u, 'fx-quant'), true);
  eq(auth.canOpen(u, 'reader'), false, 'Đọc báo vẫn cần quyền riêng');
  eq(auth.canOpen(u, 'cr-quant'), false);
  eq(auth.canOpen({ role: 'user', pages: ['fx-quant'] }, 'fx-quant'), false, 'id trang con không phải mục quyền');
  auth.PAGES.filter((p) => p.perm).forEach((p) => {
    if (!auth.PAGES.some((x) => x.id === p.perm && !x.perm)) throw new Error(p.id + ': perm ' + p.perm + ' không phải trang gốc');
  });
});

test('Danh mục giả lập Mỹ cần cả quyền danh mục giả lập lẫn Thị Trường Mỹ', function () {
  eq(auth.canOpen({ role: 'user', pages: ['paper'] }, 'us-paper'), false);
  eq(auth.canOpen({ role: 'user', pages: ['us'] }, 'us-paper'), false);
  eq(auth.canOpen({ role: 'user', pages: ['us', 'paper'] }, 'us-paper'), true);
  eq(auth.canOpen({ role: 'user', pages: ['us'] }, 'us-heatmap'), true);
  auth.PAGES.filter((p) => p.also).forEach((p) => {
    if (!auth.PAGES.some((x) => x.id === p.also && !x.perm)) throw new Error(p.id + ': also ' + p.also + ' không phải trang gốc');
  });
});

test('mỗi trang thuộc ít nhất một thị trường, mỗi thị trường có trang chủ và ô thanh dưới hợp lệ', function () {
  const ids = auth.MARKETS.map((m) => m.id);
  eq(ids.join(','), 'vn,fx,cr,us');
  auth.PAGES.forEach((p) => auth.marketsOf(p).forEach((m) => { if (ids.indexOf(m) < 0) throw new Error(p.id + ': thị trường lạ ' + m); }));
  auth.MARKETS.forEach((m) => {
    [m.home].concat(m.dock).forEach((id) => {
      const p = auth.PAGES.find((x) => x.id === id);
      if (!p || auth.marketsOf(p).indexOf(m.id) < 0) throw new Error(m.id + ': trang ' + id + ' không thuộc thị trường');
    });
  });
  eq(auth.marketsOf(auth.PAGES.find((p) => p.id === 'overview')).join(','), 'vn');
});

test('Backtest và Cảnh báo đã gộp vào Quant: quyền cũ vẫn mở được Quant, id cũ chuyển sang tab của Quant', function () {
  ['backtest', 'signals', 'us-backtest', 'us-signals'].forEach((id) => eq(auth.PAGES.some((p) => p.id === id), false, id + ' không còn là trang'));
  eq(auth.canOpen({ role: 'user', pages: ['backtest'] }, 'quant'), true, 'quyền Backtest cũ');
  eq(auth.canOpen({ role: 'user', pages: ['signals'] }, 'quant'), true, 'quyền Cảnh báo cũ');
  eq(auth.canOpen({ role: 'user', pages: ['overview'] }, 'quant'), false);
  eq(auth.canOpen({ role: 'user', pages: ['backtest'] }, 'us-quant'), false, 'Quant Mỹ vẫn cần quyền Thị Trường Mỹ');
  eq(auth.PAGE_ALIAS.backtest.id + '?' + auth.PAGE_ALIAS.backtest.tab, 'quant?rank');
  eq(auth.PAGE_ALIAS.signals.id + '?' + auth.PAGE_ALIAS.signals.tab, 'quant?signals');
  eq(auth.PAGE_ALIAS['us-backtest'].id + '?' + auth.PAGE_ALIAS['us-backtest'].tab, 'us-quant?rank');
  eq(auth.PAGE_ALIAS['us-signals'].id + '?' + auth.PAGE_ALIAS['us-signals'].tab, 'us-quant?signals');
  Object.keys(auth.PAGE_ALIAS).forEach((id) => eq(auth.PAGES.some((p) => p.id === auth.PAGE_ALIAS[id].id), true, id));
});

test('Nhật ký lệnh đã gộp vào Danh mục giả lập: cùng quyền như trước, id cũ chuyển sang tab Nhật ký lệnh', function () {
  eq(auth.PAGES.some((p) => p.id === 'journal'), false, 'journal không còn là trang riêng');
  const a = auth.PAGE_ALIAS.journal;
  eq(a.id + '?' + a.tab + '&' + a.sub, 'paper?journal&sec');
  eq(auth.canOpen({ role: 'user', pages: ['paper'] }, a.id), true);
  eq(auth.canOpen({ role: 'user', pages: ['overview', 'quant'] }, a.id), false);
  if (!/Nhật ký lệnh/.test(auth.permColumns().find((c) => c.id === 'paper').desc)) throw new Error('mô tả cột quyền Danh mục giả lập phải nêu Nhật ký lệnh');
});

test('Hôm nay, Lọc mã và các tab Forex & Vàng / Crypto đã gộp vào Quant của từng thị trường', function () {
  ['daily', 'scan', 'us-scan', 'fx-scan', 'fx-backtest', 'fx-signals', 'cr-scan', 'cr-backtest', 'cr-signals']
    .forEach((id) => eq(auth.PAGES.some((p) => p.id === id), false, id + ' không còn là trang'));
  eq(auth.canOpen({ role: 'user', pages: ['daily'] }, 'quant'), true, 'quyền Hôm nay cũ');
  eq(auth.canOpen({ role: 'user', pages: ['scan'] }, 'quant'), true, 'quyền Lọc mã cũ');
  eq(auth.canOpen({ role: 'user', pages: ['forex'] }, 'fx-quant'), true, 'Forex & Vàng vẫn dùng quyền trang tổng quan');
  eq(auth.canOpen({ role: 'user', pages: ['crypto'] }, 'cr-quant'), true, 'Coin vẫn dùng quyền trang tổng quan');
  const want = {
    daily: 'quant?daily', scan: 'quant?scan', 'us-scan': 'us-quant?scan',
    'fx-backtest': 'fx-quant?backtest', 'fx-signals': 'fx-quant?signals', 'fx-scan': 'fx-quant?scan',
    'cr-backtest': 'cr-quant?backtest', 'cr-signals': 'cr-quant?signals', 'cr-scan': 'cr-quant?scan',
  };
  Object.keys(want).forEach((id) => eq(auth.PAGE_ALIAS[id].id + '?' + auth.PAGE_ALIAS[id].tab, want[id], id));
});

test('thứ tự tab Forex & Vàng, Crypto, Thị Trường Mỹ theo thứ tự Chứng khoán VN', function () {
  const vn = auth.PAGES.filter((p) => auth.marketsOf(p).indexOf('vn') >= 0).map((p) => p.id);
  // Trang tương ứng của từng thị trường với trang VN (Tổng quan, Bản đồ nhiệt, RRG, Quant, Danh mục giả lập).
  const twin = { forex: 'overview', crypto: 'overview', us: 'overview', 'us-heatmap': 'heatmap', 'us-rrg': 'rrg',
    'fx-patterns': 'patterns', 'cr-patterns': 'patterns', 'us-patterns': 'patterns', 'fx-quant': 'quant', 'cr-quant': 'quant', 'us-quant': 'quant', 'us-paper': 'paper',
    'fx-lab': 'lab', 'cr-lab': 'lab', 'us-lab': 'lab' };
  ['fx', 'cr', 'us'].forEach((m) => {
    const def = auth.MARKETS.find((x) => x.id === m);
    const ids = auth.PAGES.filter((p) => auth.marketsOf(p).indexOf(m) >= 0).map((p) => p.id);
    const order = def.order || ids;
    eq(order.slice().sort().join(','), ids.slice().sort().join(','), m + ': order đủ mọi trang');
    const pos = order.map((id) => vn.indexOf(twin[id] || id));
    pos.forEach((v, i) => { if (v < 0 || (i && v < pos[i - 1])) throw new Error(m + ': ' + order.join(',') + ' lệch thứ tự VN'); });
  });
});

test('bảng cấp quyền: mỗi cột là trang gốc, trang con nằm ở mục mở kèm', function () {
  const cols = auth.permColumns();
  eq(cols.map((c) => c.id).join(','), auth.PAGES.filter((p) => !p.admin && !p.perm).map((p) => p.id).join(','));
  const quant = cols.find((c) => c.id === 'quant');
  ['Quét mẫu hình', 'Phòng phân tích', 'Chứng quyền & Phái sinh', 'Luyện đọc đồ thị'].forEach((l) => {
    if (quant.extras.indexOf(l) < 0) throw new Error('Quant thiếu mục kèm ' + l);
  });
  const paper = cols.find((c) => c.id === 'paper');
  if (!paper.extras.some((x) => /Danh mục giả lập Mỹ \(cần thêm Thị Trường Mỹ\)/.test(x))) throw new Error('thiếu ghi chú Danh mục giả lập Mỹ');
  // Mọi trang thường đều mở được qua một cột nào đó.
  auth.PAGES.filter((p) => !p.admin).forEach((p) => {
    const col = cols.find((c) => c.id === (p.perm || p.id));
    if (!col) throw new Error(p.id + ': không có cột quyền');
  });
});

test('mục quyền cũ (backtest, signals, scan, daily) hiện là đã có Quant', function () {
  eq(auth.hasPerm(['backtest'], 'quant'), true);
  eq(auth.hasPerm(['overview'], 'quant'), false);
  eq(auth.hasPerm(null, 'quant'), false);
});

test('bỏ tích Quant gỡ luôn mục cũ đã gộp, tài khoản hết mở được Quant', function () {
  const cur = ['overview', 'scan', 'backtest', 'quant', 'signals', 'paper', 'xyz'];
  const next = auth.nextPerms(cur, 'quant', false);
  eq(next.join(','), 'overview,paper,xyz', 'giữ mục lạ, bỏ mục cũ');
  eq(auth.canOpen({ role: 'user', pages: next }, 'quant'), false);
  eq(auth.nextPerms(['backtest'], 'quant', true).join(','), 'quant');
  eq(auth.nextPerms(['scan', 'xyz'], '*', true).join(','), auth.permColumns().map((c) => c.id).concat('xyz').join(','));
  eq(auth.nextPerms(['overview', 'xyz'], '*', false).join(','), 'xyz');
  eq(auth.nextPerms(['paper'], 'forex', true).join(','), 'paper,forex', 'giữ thứ tự cột');
});

test('mục chưa cấp cho ai và chưa có trong mặc định', function () {
  const old = ['overview', 'dashboard', 'quant', 'paper'];
  const rows = [
    { role: 'admin', status: 'active', pages: [] },
    { role: 'user', status: 'active', pages: old.concat('forex') },
    { role: 'user', status: 'locked', pages: old.concat('us') },
  ];
  const ids = auth.ungranted(rows, old).map((c) => c.id);
  if (ids.indexOf('us') < 0) throw new Error('tài khoản bị khóa không tính');
  if (ids.indexOf('forex') >= 0) throw new Error('forex đã cấp cho một tài khoản');
  if (ids.indexOf('quant') >= 0) throw new Error('quant đã có');
  eq(auth.ungranted([], auth.permColumns().map((c) => c.id)).length, 0);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
