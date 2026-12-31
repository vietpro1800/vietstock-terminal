// Kiểm thử lớp phủ báo cáo dùng chung (js/report-sheet.js) và nút "Báo cáo kỹ thuật" ở thẻ Bản tin thị trường: node tests/report-sheet.test.js
// Chạy lớp phủ thật trên DOM rút gọn, báo cáo VN-Index thật (js/tech-report.js, js/index-report.js) với số giả tests/index-report-sample.js.
globalThis.window = globalThis;
const assert = require('assert'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
['config', 'exchanges', 'universe', 'indicators', 'priceboard', 'tech-report', 'overview', 'flow', 'impact', 'sector-flow', 'ma-breadth', 'breadth-adv', 'market-timing', 'market-health', 'fear-greed', 'pe-bands', 'index-report', 'index-report-data', 'report-docx', 'report-edit', 'powerrank-any', 'report-sheet']
  .forEach((f) => require('../js/' + f + '.js'));
const S = require('./index-report-sample.js'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
VST.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
// Lớp phủ mới trên một trang trống; keys = bộ nghe bàn phím của trang gắn SAU lớp phủ (như trang Xếp hạng cơ bản).
function page(o) {
  const D = require('./mini-dom')('<html><head></head><body><button id="b">x</button></body></html>');
  globalThis.document = D.document; document.head = document.querySelector('head');
  const $ = (id) => document.getElementById(id), sheet = VST.reportSheet(o), others = [];
  document.addEventListener('keydown', () => others.push(1));
  const key = (k) => { const e = { key: k, stop: false, stopImmediatePropagation() { this.stop = true; } }; for (const f of document.ls.keydown) { f(e); if (e.stop) break; } };
  return { $: $, sheet: sheet, key: key, others: others };
}
const IX = VST.config.priceboard.indices[0], bars = S.SHAPES.up, market = VST.indexReport.build(S.raw('VNINDEX', bars));
VST.indexReportData = { load: async () => market };
const src = (more) => Object.assign({ load: async () => ({ bars: bars, index: null }), foreign: { getHistory: async () => ({ rows: bars.slice(-10).map((b) => ({ time: b.time, net: 2e11 })), source: 'VNDirect' }) } }, more);

(async function () {
  await test('báo cáo VN-Index mở được, đủ nút, đúng nội dung', async () => {
    const p = page({ techOnly: true });
    assert.ok(p.$('pr-report').hidden && document.head.querySelectorAll('link').length === 1);
    const job = p.sheet.openIndex(IX, src());
    assert.ok(!p.$('pr-report').hidden && document.documentElement.classList.contains('pr-report-open') && /Đang tải/.test(p.$('pr-report-body').textContent));
    assert.ok(['reset', 'print', 'docx'].every((k) => p.$('pr-report-' + k).disabled));
    await job;
    const t = p.$('pr-report-body').textContent;
    assert.strictEqual(p.$('pr-report-title').textContent, 'Báo cáo kỹ thuật VN-Index');
    assert.ok(p.$('pr-report-body').querySelectorAll('.rp-page').length >= 5, 'số trang');
    assert.ok(/VN-Index/.test(t) && !/undefined|NaN|\[object/.test(t));
    assert.ok(!p.$('pr-report-print').disabled && !p.$('pr-report-docx').disabled && p.$('pr-report-reset').disabled && p.$('pr-report-kind').hidden);
    // Giống hệt báo cáo dựng trực tiếp bằng bộ báo cáo của Xếp hạng cơ bản.
    assert.ok(p.$('pr-report-body').querySelectorAll('[contenteditable]').length > 50, 'sửa được chữ');
  });
  await test('báo cáo kỹ thuật của một cổ phiếu bất kỳ: có hoặc không có số liệu FiinPro, nguồn phụ lỗi vẫn ra báo cáo', async () => {
    const p = page({ techOnly: true }), vals = { getValuation: async () => ({ pe: 12.3, pb: 1.5, date: '2026-12-30' }), getRatios: async () => ({ roe: 0.14, shares: 7.6e9 }) };
    const one = async (s) => { await p.sheet.openStock({ symbol: 'HPG', name: 'Hòa Phát', exchange: 'HOSE' }, src(s)); return p.$('pr-report-body').textContent; };
    let t = await one({ vals: vals, load: async () => ({ bars: bars, index: bars }), company: null });
    assert.strictEqual(p.$('pr-report-title').textContent, 'Báo cáo kỹ thuật HPG');
    assert.ok(p.$('pr-report-body').querySelectorAll('.rp-page').length >= 3 && /Hòa Phát/.test(t) && /12,3/.test(t) && !/undefined|NaN|\[object/.test(t), t.slice(0, 200));
    t = await one({ vals: vals, load: async () => ({ bars: bars, index: bars }), company: Promise.resolve({ kind: 'corp', symbol: 'HPG', name: 'x', exchange: 'HOSE', shares: 7.6e9, v: { ni: { '2025Q3': 3e12, '2026Q3': 4e12 }, rev: { '2025Q3': 3e13, '2026Q3': 4e13 }, eq: { '2026Q3': 1.2e14 } } }) });
    assert.ok(/quý 3|Q3|3\/2026/i.test(t) && !/undefined|NaN/.test(t));
    const no = () => Promise.reject(new Error('lỗi')); t = await one({ vals: { getValuation: no, getRatios: no }, foreign: { getHistory: no }, company: no() });
    assert.ok(p.$('pr-report-body').querySelectorAll('.rp-page').length >= 3 && !/undefined|NaN/.test(t));
    t = await one({ vals: vals, load: async () => ({ bars: bars.slice(0, 20), index: null }) }); assert.ok(/60 phiên/.test(t));
  });
  await test('sửa chữ rồi bấm Bản gốc: về bản tự động', async () => {
    const p = page({ techOnly: true });
    globalThis.confirm = () => true;
    await p.sheet.openIndex(IX, src());
    const el = p.$('pr-report-body').querySelector('[contenteditable]'), old = el.textContent;
    el.textContent = 'chữ em sửa'; el.dispatch('input');
    const art = p.$('pr-report-body').querySelector('.rp-paper'); (art.ls.input || []).forEach((f) => f({ target: el }));
    assert.ok(!p.$('pr-report-reset').disabled, 'nút Bản gốc sáng');
    p.$('pr-report-reset').click();
    assert.strictEqual(p.$('pr-report-body').querySelector('[contenteditable]').textContent, old);
    assert.ok(p.$('pr-report-reset').disabled);
  });
  await test('Xuất Word: thư viện tải trượt thì tự thử lại, trượt hẳn mới báo lỗi và lần sau nạp lại', async () => {
    const p = page({ techOnly: true }), said = [], built = [], realTimer = globalThis.setTimeout, build = VST.reportDocx.build, log = console.error;
    let miss = 2, loads = 0;
    const add = document.head.appendChild;
    document.head.appendChild = function (el) {
      const r = add.call(this, el);
      if (/docx@/.test(el.src || '')) { loads++; Promise.resolve().then(() => { if (miss-- > 0) el.onerror(); else { globalThis.docx = { Document: function () {} }; el.onload(); } }); }
      return r;
    };
    globalThis.setTimeout = (f, ms) => realTimer(f, Math.min(ms, 1));
    globalThis.alert = (x) => said.push(x); console.error = () => {};
    VST.reportDocx.build = async () => { built.push(1); throw new Error('dừng ở đây'); }; // chỉ thử phần nạp thư viện
    const click = async () => { p.$('pr-report-docx').click(); for (let i = 0; i < 40 && p.$('pr-report-docx').disabled; i++) await new Promise((ok) => realTimer(ok, 5)); };
    try {
      await p.sheet.openIndex(IX, src());
      miss = 99; await click();
      assert.deepStrictEqual([loads, built.length, said.length], [3, 0, 1]); assert.ok(/Không tải được thư viện/.test(said[0]));
      miss = 2; await click();
      assert.deepStrictEqual([loads, built.length], [6, 1]);
      assert.ok(!p.$('pr-report-docx').disabled && p.$('pr-report-docx').textContent === 'Xuất Word');
    } finally { globalThis.setTimeout = realTimer; VST.reportDocx.build = build; console.error = log; delete globalThis.docx; delete globalThis.alert; }
  });
  await test('đóng bằng nút và phím Esc; Esc không lan sang lớp phủ nằm dưới', async () => {
    const p = page();
    assert.ok(!p.$('pr-report-kind').hidden);
    await p.sheet.openIndex(IX, src());
    p.key('Escape');
    assert.ok(p.$('pr-report').hidden && !p.others.length && !document.documentElement.classList.contains('pr-report-open'));
    p.key('Escape'); assert.strictEqual(p.others.length, 1);
    await p.sheet.openIndex(IX, src()); p.$('pr-report-close').click(); assert.ok(!p.sheet.isOpen());
  });
  await test('nguồn giá lỗi: báo câu tiếng Việt, nút xuất vẫn khóa; đóng giữa chừng thì bỏ kết quả', async () => {
    const p = page({ techOnly: true });
    await p.sheet.openIndex(IX, src({ load: () => Promise.reject(new Error('Mất mạng, thử lại sau.')) }));
    assert.ok(/Mất mạng/.test(p.$('pr-report-body').textContent) && p.$('pr-report-print').disabled);
    let go; const job = p.sheet.openIndex(IX, src({ load: () => new Promise((ok) => { go = ok; }) }));
    p.sheet.close(); go({ bars: bars }); await job;
    assert.ok(!p.sheet.isOpen() && !p.$('pr-report-body').querySelector('.rp-page'));
  });
  await test('Tổng quan: hai nút cũ đã bỏ, nút mới có, phần báo cáo chỉ nạp khi bấm', () => {
    const h = read('overview.html'), js = read('js/overview-page.js');
    assert.ok(h.includes('id="ov-tech-report"') && h.includes('id="ov-motion"'));
    [h, js, read('css/market-plus.css')].forEach((x) => assert.ok(!/ov-mkt-report|ov-watch-report|market-report\.js|watch-report\.js/.test(x)));
    ['tech-report', 'index-report-data', 'powerrank-any', 'report-docx', 'report-edit', 'report-sheet'].forEach((f) => { assert.ok(!h.includes('js/' + f + '.js'), f); assert.ok(js.includes("'" + f + ".js'"), f); });
    // Người không có quyền Xếp hạng cơ bản cũng bấm được: không đọc file FiinPro, không đụng kho của quản trị.
    [read('js/report-sheet.js'), read('js/index-report-data.js')].forEach((x) => assert.ok(!/PowerrankStore|SnowflakeSource|powerrank\/|storage\.from/.test(x)));
  });
  console.log(pass + ' đạt' + (fail ? ', ' + fail + ' hỏng' : '')); process.exit(fail ? 1 : 0);
})();
