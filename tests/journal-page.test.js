// Kiểm thử khói trang Nhật ký lệnh: chạy js/journal-page.js thật trên paper.html với DOM rút gọn (tests/mini-dom.js) và giá giả: node tests/journal-page.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.strictEqual;
const D = require('./mini-dom')(fs.readFileSync(path.join(root, 'paper.html'), 'utf8'));
const G = globalThis;
G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.innerWidth = 1400; G.location = { search: '' };
const wins = {}; G.addEventListener = (t, f) => { (wins[t] = wins[t] || []).push(f); };
let opened = '', file = null, wait = (ms) => new Promise((r) => setTimeout(r, ms));
G.URL.createObjectURL = (b) => { file = b; return 'blob:x'; };
['config', 'market-clock', 'indicators', 'universe', 'backtest', 'lab-chart', 'journal', 'journal-review', 'journal-io'].forEach((f) => require(path.join(root, 'js', f + '.js')));
VST.auth = {}; VST.escapeHtml = VST.labChart.esc; VST.nav = { open: (u) => { opened = u; } };
VST.VndirectSource = function () {};
VST.ppStatus = { set: (tab, kind, text) => { $('status-text').textContent = text; } }; // thật: js/contest-page.js
let page = null;
const sample = require('./journal-sample.js'), J = VST.journal, $ = D.document.getElementById;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const book = () => JSON.parse(D.mem[J.KEY] || '{"fills":[]}');
const ok = (el, s) => assert(el.textContent.includes(s), 'thiếu "' + s + '" trong: ' + el.textContent.slice(0, 300));
const tab = (t) => D.document.querySelector('#jn-tabs [data-tab="' + t + '"]').click();
const act = (a) => { const b = D.document.querySelector('[data-act="' + a + '"]'); assert(b, 'không có nút ' + a); b.click(); return b; };
const side = (v) => D.document.querySelector('#jn-side [data-v="' + v + '"]').click();
const fill = (o) => Object.keys(o).forEach((k) => $('jn-' + k).type(o[k]));
const visible = (el) => { while (el) { if (el.hidden) return false; el = el.parentElement; } return true; };

(async function () {
  sample(0);
  require(path.join(root, 'js', 'journal-page.js'));
  page = VST.journalPage('');
  await wait(20);
  await test('Sổ trống', () => { ok($('jn-body'), 'Sổ đang trống'); eq($('status-text').textContent, 'Sổ trống'); ['stats', 'errors', 'io', 'book'].forEach(tab); });
  await test('Thiếu ô thì báo, không ghi', () => { $('jn-save').click(); eq(book().fills.length, 0); assert($('jn-e-sym').textContent && $('jn-e-price').textContent && $('jn-e-qty').textContent); });
  await test('Ghi mua, xem trước tiền và rủi ro', () => {
    fill({ sym: 'hpg', date: '2026-12-01', price: '25.400', qty: '1.000', stop: '24', target: '28,2', setup: 'Vượt đỉnh', reason: 'thử <b>' });
    ok($('jn-sum'), '25,4 tr'); ok($('jn-risk'), '1,4 tr'); ok($('jn-risk'), 'gấp 2 lần');
    D.document.querySelector('#jn-mood [data-v="calm"]').click();
    $('jn-save').click();
    const f = book().fills[0];
    eq(f.sym, 'HPG'); eq(f.price, 25.4); eq(f.qty, 1000); eq(f.mood, 'calm'); eq(f.stop, 24);
    ok($('jn-done'), 'Đã ghi'); eq($('jn-sym').value, ''); ok($('jn-body'), 'HPG');
  });
  await test('Bán quá số đang giữ thì chặn; bán một phần rồi bán hết', async () => {
    side('S'); fill({ sym: 'HPG', date: '2026-12-10', price: '27', qty: '2000' });
    ok($('jn-held'), 'Đang giữ 1.000'); assert(visible($('jn-part'))); assert(!visible($('jn-target')));
    $('jn-save').click(); eq(book().fills.length, 1); ok($('jn-e-qty'), 'chỉ còn');
    D.document.querySelector('[data-part="0.5"]').click(); eq($('jn-qty').value, '500'); ok($('jn-sum'), 'Lãi lỗ của lần bán này');
    $('jn-exit').type('target'); $('jn-save').click(); eq(book().fills.length, 2);
    await wait(60);
    D.document.querySelector('[data-do="S"]').click(); eq($('jn-qty').value, '500'); eq($('jn-sym').value, 'HPG');
    fill({ price: '28', date: '2026-12-15' }); $('jn-save').click();
    D.document.querySelector('#jn-list [data-v="closed"]').click();
    const row = D.document.querySelector('tr[data-row]'); assert(row); row.dispatch('click');
    ok($('jn-body'), 'thử <b>'); assert(!D.document.querySelector('.jn-detail dd b b'));
    D.document.querySelector('[data-chart]').click(); eq(opened, 'dashboard.html?symbol=HPG');
  });
  await test('Cảnh báo ngày nghỉ: bấm lần hai mới ghi', () => {
    side('B'); fill({ sym: 'FPT', date: '2026-12-05', price: '100', qty: '100' });
    const n = book().fills.length;
    $('jn-save').click(); eq(book().fills.length, n); ok($('jn-warns'), 'sàn nghỉ');
    $('jn-save').click(); eq(book().fills.length, n + 1);
  });
  await test('Dời mức, cổ tức, cổ phiếu thưởng', () => {
    const n = book().fills.length;
    side('O'); fill({ sym: 'FPT', date: '2026-12-08' }); $('jn-other').type('M'); assert(!visible($('jn-price'))); fill({ stop: '95' }); $('jn-save').click();
    side('O'); $('jn-other').type('D'); fill({ sym: 'FPT', date: '2026-12-09', price: '1.000' }); ok($('jn-sum'), '95.000 đ'); $('jn-save').click();
    side('O'); $('jn-other').type('X'); fill({ sym: 'FPT', date: '2026-12-10', qty: '15' }); $('jn-save').click();
    const f = book().fills.slice(n); eq(f.map((x) => x.side).join(''), 'MDX'); eq(f[1].price, 1); eq(f[2].qty, 15);
  });
  await test('Sửa và xóa có hoàn tác', () => {
    D.document.querySelector('#jn-list [data-v="fills"]').click();
    const n = book().fills.length, f = book().fills[0];
    D.document.querySelector('[data-edit="' + f.id + '"]').click();
    eq($('jn-price').value, '25,4'); eq($('jn-qty').value, '1.000'); ok($('jn-save'), 'Lưu sửa');
    fill({ note: 'đã sửa' }); $('jn-save').click();
    eq(book().fills.length, n); eq(book().fills[0].note, 'đã sửa'); eq(book().fills[0].id, f.id); eq(book().fills[0].reason, 'thử <b>');
    D.document.querySelector('[data-del="' + f.id + '"]').click(); eq(book().fills.length, n - 1); ok($('jn-body'), 'chưa khớp được');
    $('jn-toast').querySelector('button').onclick(); eq(book().fills.length, n);
  });
  await test('Sửa mọi loại dòng rồi lưu ngay thì số liệu không đổi', () => {
    const before = JSON.stringify(book().fills);
    book().fills.forEach((f) => { D.document.querySelector('[data-edit="' + f.id + '"]').click(); $('jn-save').click(); if ($('jn-warns').textContent) $('jn-save').click(); });
    eq(JSON.stringify(book().fills), before);
  });
  await test('Bộ nhớ đầy thì báo', () => {
    D.localStorage.full = true;
    D.document.querySelector('[data-del]').click();
    ok($('jn-alert'), 'không cho lưu'); eq($('status-text').textContent, 'Chưa lưu được');
    D.localStorage.full = false;
    $('jn-toast').querySelector('button').onclick(); assert($('jn-alert').hidden);
  });
  await test('Sổ nhiều lệnh: mọi tab, mọi nhóm vẽ được', async () => {
    sample(70); wins.storage.forEach((f) => f({ key: J.KEY })); await wait(80);
    ['open', 'closed', 'fills'].forEach((v) => { tab('book'); D.document.querySelector('#jn-list [data-v="' + v + '"]').click(); assert(D.document.querySelector('.jn-table')); });
    $('jn-find').type('hpg'); D.document.querySelectorAll('#jn-list-body .jn-sym').forEach((x) => eq(x.textContent, 'HPG')); $('jn-find').type('');
    tab('stats'); ok($('jn-body'), 'Kỳ vọng mỗi lệnh'); ok($('jn-body'), 'Đọc nhanh');
    Object.keys(J.GROUPS).forEach((g) => { D.document.querySelector('#jn-by [data-v="' + g + '"]').click(); assert(D.document.querySelector('#jn-gt tbody tr'), g); });
    ['3m', '12m', 'ytd', 'all'].forEach((p) => D.document.querySelector('#jn-period [data-v="' + p + '"]').click());
    assert(!/undefined|NaN|null/.test($('jn-body').textContent), $('jn-body').textContent);
  });
  await test('Lỗi hay gặp: tải giá, mở lệnh từ danh sách', async () => {
    tab('errors'); await wait(80);
    eq(D.document.querySelectorAll('.jn-err-card').length, 12); assert(!$('jn-body').textContent.includes('Chưa xét được'), 'đủ giá và vốn thì xét được cả 12');
    assert(!/undefined|NaN|null/.test($('jn-body').textContent));
    D.document.querySelector('[data-trade]').click(); assert(D.document.querySelector('.jn-detail'));
  });
  await test('Xuất CSV rồi nhập lại không trùng', async () => {
    tab('io'); act('csv'); const text = await file.text();
    $('jn-paste').type(text); ok($('jn-imp-out'), 'Không có dòng mới');
    act('csv-trades'); assert((await file.text()).split('\n').length > 20);
    $('jn-paste').type('linh tinh'); ok($('jn-imp-out'), 'Không nhận ra');
    $('jn-paste').type('Ngày\tMã\tMua/Bán\tKhối lượng\tGiá\n10/12/2026\tVNM\tMua\t100\t61.500'); ok($('jn-imp-out'), 'Đọc được 1 dòng mới');
    const n = book().fills.length; act('imp-ok'); eq(book().fills.length, n + 1); eq(book().fills[n].price, 61.5);
    tab('io'); act('undo-bak'); eq(book().fills.length, n);
  });
  await test('Sao lưu, xóa hết, khôi phục', async () => {
    const n = book().fills.length; tab('io'); act('backup'); const text = await file.text(); eq(book().settings.backupN, n);
    const b = act('wipe'); eq(book().fills.length, n); b.click(); eq(book().fills.length, 0);
    const inp = $('jn-restore'); inp.files = [{ size: 9, arrayBuffer: async () => new TextEncoder().encode(text).buffer }]; inp.dispatch('change'); await wait(20);
    act('res-ok'); eq(book().fills.length, n);
  });
  await test('Đổi phí, vốn', () => {
    tab('io'); const f = $('jn-set'); f.elements.buyFee.value = '0,2'; f.elements.capital.value = '1.000.000.000'; f.querySelector('button').click();
    eq(book().settings.buyFee, 0.2); eq(book().settings.capital, 1e9);
  });
  await test('Mở kèm mã', () => { page.nav('?tab=journal&symbol=hpg&side=S'); eq($('jn-sym').value, 'HPG'); ok($('jn-form-title'), 'Ghi lệnh'); page.nav('?tab=journal&sec=stats'); eq($('jn').dataset.tab, 'stats'); page.nav('?tab=journal'); eq($('jn').dataset.tab, 'stats'); });
  await test('Sang tab khác của trang rồi quay lại: giữ chữ đang gõ và sổ', () => { const b = JSON.stringify(book()); $('jn-sym').type('SSI'); page.show(false); assert(!$('jn').classList.contains('form-open')); page.show(true); eq($('jn-sym').value, 'SSI'); eq(JSON.stringify(book()), b); });
  console.log((fail ? '✗' : '✓') + ' journal-page: ' + pass + ' đạt, ' + fail + ' lỗi');
  process.exit(fail ? 1 : 0);
})();
