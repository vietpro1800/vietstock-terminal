// Kiểm thử khói trang Quét mẫu hình: chạy js/patterns-page.js thật trên patterns.html với DOM rút gọn (tests/mini-dom.js) và giá giả: node tests/patterns-page.test.js
// Chủ yếu kiểm hai nút kính lúp: tìm mẫu trong bộ lọc (không đổi mẫu đã tích) và tìm trong danh sách mã.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.strictEqual;
const D = require('./mini-dom')(fs.readFileSync(path.join(root, 'patterns.html'), 'utf8'));
const G = globalThis, $ = D.document.getElementById, all = (s) => D.document.querySelectorAll(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
G.window = G; G.document = D.document; G.document.scripts = []; G.localStorage = D.localStorage; G.location = { search: '' }; G.addEventListener = () => {};
delete G.Worker; // không có Worker thì trang tự quét tại chỗ
['config', 'exchanges', 'universe', 'indicators', 'board', 'patterns', 'pattern-chart', 'pattern-sim'].forEach((f) => require(path.join(root, 'js', f + '.js')));
VST.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
VST.auth = { guard: () => ({ then: (f) => f({ profile: {} }) }), mountUserBar() {} };
const step = Math.floor(VST.universe.all.length / 120);
VST.universe.all = VST.universe.all.filter((s, i) => s === 'HPG' || i % step === 0);
VST.companyNames = { get: (s) => (s === 'HPG' ? 'Tập đoàn Hòa Phát' : null), load: () => Promise.resolve({}) };
function bars(sym, days) {
  let h = 7; for (const c of sym) h = (h * 31 + c.charCodeAt(0)) | 0;
  const r = () => { h |= 0; h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.283 * r()), out = [], n = Math.round((days || 420) * 0.69);
  let p = 30, mu = 0;
  for (let i = 0; i < n; i++) { if (r() < 0.04) mu = g() * 0.006; const o = p; p *= Math.exp(mu + g() * 0.018); out.push({ time: 1.75e9 + i * 86400, open: o, high: Math.max(o, p) * (1 + r() * 0.01), low: Math.min(o, p) * (1 - r() * 0.01), close: p, volume: 3e6 * Math.exp(g() * 0.5) }); }
  return out;
}
VST.VndirectSource = function () {};
VST.VndirectSource.prototype = { getHistory: (s, tf) => Promise.resolve(bars(s, tf.days)), getHistoryBatch: (l, tf) => Promise.resolve(Object.fromEntries(l.map((s) => [s, { bars: bars(s, tf.days) }]))) };

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const rows = () => all('#ptn-tbody tr').map((r) => r.dataset.sym).filter(Boolean), pats = () => all('.ptn-pat').filter((x) => !x.hidden && !x.closest('.ptn-group').hidden).map((x) => x.querySelector('.ptn-pname').textContent);
const ticked = () => all('[data-pat]').filter((x) => x.checked).map((x) => x.dataset.pat).join(), key = (el, k) => el.dispatch('keydown', { key: k });

(async function () {
  require(path.join(root, 'js', 'patterns-page.js'));
  for (let i = 0; i < 200 && !/Đã quét/.test($('status-text').textContent); i++) await wait(50);
  assert(/Đã quét/.test($('status-text').textContent), 'chưa quét xong');
  all('#ptn-presets button').find((b) => b.dataset.preset === 'all' || /Tất cả|Mọi/.test(b.textContent)).click();
  $('ptn-liq').querySelectorAll('button')[0].click();
  all('#ptn-within button')[3].click();

  await test('Tìm mẫu: chỉ hiện mẫu khớp, tích thêm được, đóng lại thì như cũ', () => {
    all('#ptn-presets button')[0].click();
    const before = ticked(), g = all('.ptn-group');
    g.forEach((x) => { x.open = false; }); g[1].open = true;
    assert($('ptn-pq').hidden); $('ptn-pq-btn').click(); assert(!$('ptn-pq').hidden); eq($('ptn-pq-btn').getAttribute('aria-expanded'), 'true');
    $('ptn-pq').type('sao'); eq(pats().join(), 'Sao mai,Sao hôm,Sao băng'); eq(ticked(), before); eq(g.filter((x) => x.open).length, 1);
    $('ptn-pq').type('sao mai'); eq(pats().join(), 'Sao mai');
    const c = all('[data-pat="morningStar"]')[0]; c.checked = true; c.dispatch('change');
    eq(ticked(), before + ',morningStar'); eq(pats().join(), 'Sao mai');
    $('ptn-pq').type('khongco'); eq(pats().length, 0); assert(/Không có mẫu nào/.test($('ptn-pq-note').textContent));
    key($('ptn-pq'), 'Escape'); assert($('ptn-pq').hidden && $('ptn-pq-note').hidden); eq($('ptn-pq').value, '');
    eq(pats().length, VST.patterns.LIST.length); eq(ticked(), before + ',morningStar'); eq(g.map((x) => +x.open).join(''), '010000');
  });

  all('#ptn-presets button').find((b) => /Tất cả|Mọi/.test(b.textContent)).click();
  await test('Tìm mã trong danh sách, ở bảng và ở dạng đồ thị', () => {
    const n = rows().length; assert(n > 20, 'chỉ có ' + n + ' mã'); assert(rows().includes('HPG'));
    $('ptn-rq-btn').click(); $('ptn-rq').type('hpg'); eq(rows().join(), 'HPG'); assert(/Tìm “hpg”: 1 trong \d+ mã/.test($('ptn-summary').textContent), $('ptn-summary').textContent);
    $('ptn-rq').type('hoa phat'); eq(rows().join(), 'HPG');
    all('#ptn-view button')[1].click(); eq(all('#ptn-cards [data-sym]').length, 1); all('#ptn-view button')[0].click();
    key($('ptn-rq'), 'Enter'); assert($('ptn-detail').classList.contains('open')); assert($('ptn-detail').textContent.includes('HPG'));
    $('ptn-rq').type('<b>zz'); eq(rows().length, 0); assert($('ptn-tbody').textContent.includes('Không thấy “<b>zz”')); eq(all('#ptn-tbody b').length, 0);
    $('ptn-rq-btn').click(); assert($('ptn-rq').hidden); eq(rows().length, n);
  });
  await test('Tìm theo mẫu: mẫu đó đứng đầu dòng', () => {
    const lab = VST.patterns.get(['volUp', 'brk20v', 'ma2050', 'soldiers', 'maruBull'].find((id) => all('[data-pn="' + id + '"]')[0].textContent !== '·')).label;
    $('ptn-rq-btn').click(); $('ptn-rq').type(lab);
    const tr = all('#ptn-tbody tr'); assert(tr.length > 0 && tr[0].dataset.sym, 'không ra mã nào cho ' + lab);
    tr.forEach((r) => eq(r.querySelector('.ptn-tag').textContent, lab));
  });
  await test('Sang tab khác thì ô tìm ẩn, quay lại còn nguyên chữ', () => {
    all('#ptn-tabs button')[1].click(); assert($('ptn-rq').hidden && $('ptn-rq-btn').hidden);
    all('#ptn-tabs button')[0].click(); assert(!$('ptn-rq').hidden && !$('ptn-rq-btn').hidden && $('ptn-rq').value);
  });
  await test('Mã có quét nhưng bị bộ lọc loại thì nói rõ', () => {
    all('#ptn-presets button').find((b) => /Tất cả|Mọi/.test(b.textContent)).click();
    all('[data-group]').forEach((c) => { if (c.dataset.group !== 'price') { c.checked = false; c.dispatch('change'); } });
    $('ptn-rq').type(''); const left = new Set(rows()), out = VST.universe.all.find((s) => !left.has(s));
    $('ptn-rq').type(out); assert($('ptn-tbody').textContent.includes('Mã ' + out + ' đã được quét nhưng không có mẫu nào khớp'), $('ptn-tbody').textContent);
  });
  console.log(pass + ' đạt, ' + fail + ' lỗi');
  process.exit(fail ? 1 : 0);
})();
