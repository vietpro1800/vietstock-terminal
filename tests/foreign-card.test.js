// Kiểm thử khói thẻ Khối ngoại (js/foreign-card.js) trên overview.html và nút tải dữ liệu (js/foreign-export.js) trên admin.html, với DOM rút gọn: node tests/foreign-card.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.deepStrictEqual, ok = assert.ok, dom = require('./mini-dom');
const D = dom(fs.readFileSync(path.join(root, 'overview.html'), 'utf8')), A = dom(fs.readFileSync(path.join(root, 'admin.html'), 'utf8'));
const G = globalThis; G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.VST = { escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') };
['config', 'exchanges', 'overview', 'foreign-flow', 'foreign-card', 'foreign-export'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const F = VST.foreignFlow, $ = (id) => D.document.getElementById(id), tm = (d) => Date.parse(d) / 1000 - 7 * 3600;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + (e.stack || e.message)); } }

const DATES = []; for (let t = Date.parse('2010-12-24'); t <= Date.parse('2026-12-29'); t += 86400000) if (new Date(t).getUTCDay() % 6) DATES.push(new Date(t).toISOString().slice(0, 10));
const DAYS = F.decode({ rows: DATES.filter((d) => d !== '2026-12-17').map((d, i) => [d, 1000 + (i % 7) * 300, 2000, d <= '2026-12-23' ? 100 : null, d <= '2026-12-23' ? 40 : null, 30, 10 + (i % 3) * 20, 'fff']) });
const BARS = DATES.slice(-300).concat('2026-12-30').map((d) => ({ time: tm(d), close: 1 }));
const live = { all: { buyVal: 5e11, sellVal: 1e11, buyVol: 1, sellVol: 1, symbols: 300 }, hsx: { buyVal: 4.9e11, sellVal: 1e11, buyVol: 1, sellVol: 1, symbols: 280 }, upcom: { buyVal: 1e10, sellVal: 0, buyVol: 1, sellVol: 0, symbols: 20 } };
const card = new VST.ForeignCard({ body: $('ov-foreign'), seg: $('ov-foreign-seg'), exSeg: $('ov-foreign-ex'), ownBtn: $('ov-foreign-own') }), box = $('ov-foreign');
const press = (id, v) => $(id).querySelectorAll('button').find((b) => b.dataset.v === v).click(), bars = () => box.querySelectorAll('.ov-fbars rect'), note = () => box.querySelector('.ov-s-sub').textContent, figs = () => box.querySelectorAll('dt').map((x) => x.textContent).filter((x) => x !== 'Nước ngoài nắm');

(async function () {
  await test('mặc định 20 phiên, Tổng: đủ 20 cột, phiên đang chạy là tạm tính, phiên thiếu ghi rõ', () => {
    card.set({ days: DAYS, long: true, bars: BARS, live });
    eq(bars().length, 20); eq(figs(), ['Phiên 30/12 (tạm tính)', '5 phiên', '19 phiên']); eq(bars().filter((r) => /\bna\b/.test(r.className)).length, 1);
    ok(/300 mã/.test(note()) && /thiếu dữ liệu 17\/12/.test(note()), note()); ok(!/HNX/.test(note()));
    const l = card.rows('all', 20); eq([l.length, l[19].live, l[19].net], [20, true, 4e11]);
  });
  await test('khung dài: cột tuần, tháng, quý; ghi mỗi cột là gì, phiên không đủ số, mốc thời gian', () => {
    press('ov-foreign-seg', '1y'); eq(bars().length, 52); ok(/1 tuần/.test(note()) && /17\/12\/2026/.test(note()), note()); eq(figs()[2], '1 năm');
    press('ov-foreign-seg', '5y'); eq(bars().length, 60); ok(/1 tháng/.test(note()));
    press('ov-foreign-seg', 'all'); eq(bars().length, 65); ok(/1 quý/.test(note())); eq(figs(), ['Phiên 30/12 (tạm tính)', '20 phiên', 'Từ 12/2010']); eq(box.querySelector('.ov-faxis').children.map((x) => x.textContent).filter((x) => /^\d\d\/\d{4}$/.test(x)).length, 3);
    ok(!/NaN|undefined/.test(box.innerHTML));
  });
  await test('nút HSX, UPCoM: số riêng, HSX ghi gồm HNX; chọn cột bằng phím mũi tên', () => {
    press('ov-foreign-ex', 'hsx'); ok(/^HSX gồm cả HNX/.test(note()), note());
    press('ov-foreign-ex', 'upcom'); press('ov-foreign-seg', '20d'); ok(/20 mã/.test(note()), note());
    box.dispatch('keydown', { key: 'ArrowLeft' }); const tip = box.querySelector('.ov-ftip'); ok(!tip.hidden && /30\/12\/2026/.test(tip.textContent) && /10,0 tỷ/.test(tip.textContent), tip.textContent);
    eq(JSON.parse(localStorage.getItem('vst.overview.foreign.v1')), { range: '20d', ex: 'upcom', own: true }); eq(card.rows('all', 20)[19].net, 4e11, 'bản tin luôn lấy Tổng');
  });
  await test('máy chủ lỗi: 20 phiên vẫn xem được, khung dài nói rõ chưa tải được; chưa có gì thì báo lỗi nguồn', () => {
    press('ov-foreign-ex', 'all'); card.set({ days: DAYS.slice(-20), long: false, bars: BARS, live: null }); eq(bars().length, 20);
    press('ov-foreign-seg', '5y'); ok(/Chưa tải được lịch sử dài/.test(box.textContent)); card.set({ days: DAYS.slice(-20), long: false, loading: true, bars: BARS }); ok(box.querySelector('.skeleton'));
    press('ov-foreign-seg', '20d'); card.set({ days: [], long: false, error: 'Mất mạng.' }); eq(box.textContent, 'Mất mạng.');
  });
  await test('thẻ thị trường: đường % chỉ ở nút HSX, ghi rõ web tự cộng; Tổng, UPCoM chỉ chỗ xem chứ không mượn số HSX; ẩn hiện nhớ lại', () => {
    const btn = $('ov-foreign-own'), days = DAYS.map((d, i) => Object.assign({}, d, { own: d.date >= '2018-08-30' && d.date !== '2026-12-30' ? 12 + i / 1e4 : null })), own = days.filter((d) => d.own), last = own[own.length - 1], line = () => box.querySelectorAll('path.own').length;
    press('ov-foreign-ex', 'all'); press('ov-foreign-seg', '20d'); card.set({ days, long: true, bars: BARS, live: null });
    eq(line(), 0); ok(/Nước ngoài nắm.*xem ở nút HSX/.test(box.textContent), box.textContent); press('ov-foreign-ex', 'upcom'); eq(line(), 0); ok(!box.textContent.includes('trục bên phải'));
    press('ov-foreign-ex', 'hsx'); eq([line(), box.querySelectorAll('.ov-fown-ax span').length], [1, 3]); ok(box.textContent.includes(last.own.toFixed(2).replace('.', ',') + '%') && /của HSX, web tự cộng từ từng cổ phiếu/.test(note()), box.textContent);
    press('ov-foreign-seg', 'all'); eq((box.querySelector('path.own').getAttribute('d').match(/[ML]/g) || []).length, 34); btn.click(); eq([line(), btn.getAttribute('aria-pressed'), /Nước ngoài nắm/.test(box.textContent)], [0, 'false', false]);
    eq(JSON.parse(localStorage.getItem('vst.overview.foreign.v1')), { range: 'all', ex: 'hsx', own: false }); btn.click(); eq(line(), 1); ok(!/NaN|undefined/.test(box.innerHTML));
    press('ov-foreign-seg', '20d'); card.set({ days: DAYS, long: true, bars: BARS, live: null }); eq(line(), 0); ok(/Nước ngoài nắm.*chưa tải được/.test(box.textContent)); press('ov-foreign-ex', 'all');
  });
  await test('bản một mã: cột + đường % trên trục riêng, đứt ở chỗ thiếu; nút ẩn / hiện nhớ lại; khung dài lấy số cuối mỗi cột', () => {
    const all = DATES.filter((d) => d >= '2018-08-30'), days = all.map((d, i) => ({ time: tm(d), date: d, buyVal: 3e9, sellVal: (i % 5) * 1e9, net: 3e9 - (i % 5) * 1e9 }));
    const own = all.filter((d) => d !== '2026-12-22').map((d, i) => ({ date: d, own: 20 + i / 1000, limit: 49 })), sb = $('ov-s-foreignbody'), btn = $('ov-s-foreignown'), last = own[own.length - 1].own;
    const mk = () => new VST.ForeignCard({ body: sb, seg: $('ov-s-foreignseg'), ownBtn: btn, symbol: true }), c = mk(), t = (sel) => sb.querySelectorAll(sel);
    c.set({ idle: '<p class="dim">Không áp dụng</p>' }); eq(sb.textContent, 'Không áp dụng');
    c.set({ days, long: true, bars: BARS.slice(0, -1), live: null, own: null, foot: '<p class="ov-room">Room</p>' }); ok(/đang tải/.test(sb.textContent) && !t('path').length && t('.ov-room').length === 1);
    c.set({ days, long: true, bars: BARS.slice(0, -1), live: null, own }); eq(t('.ov-fbars rect').length, 20);
    eq((t('path.own')[0].getAttribute('d').match(/M/g) || []).length, 2, 'đứt một chỗ'); eq(t('.ov-fown-ax span').length, 3); ok(sb.textContent.includes(last.toFixed(2).replace('.', ',') + '%'), sb.textContent); ok(/đứt ở chỗ nguồn không có số/.test(sb.textContent));
    sb.dispatch('keydown', { key: 'ArrowLeft' }); ok(/29\/12\/2026.*NN nắm/.test(t('.ov-ftip')[0].textContent), t('.ov-ftip')[0].textContent);
    btn.click(); eq([btn.getAttribute('aria-pressed'), t('path').length, /Nước ngoài nắm|NN nắm|trục bên phải/.test(sb.textContent)], ['false', 0, false]);
    press('ov-s-foreignseg', '5y'); eq(t('.ov-fbars rect').length, 60); eq(JSON.parse(localStorage.getItem('vst.overview.foreignsym.v1')), { range: '5y', own: false }); eq(JSON.parse(localStorage.getItem('vst.overview.foreign.v1')).range, '20d', 'thẻ thị trường không đổi');
    btn.click(); eq((t('path.own')[0].getAttribute('d').match(/[ML]/g) || []).length, 60); press('ov-s-foreignseg', 'all'); eq(t('.ov-fbars rect').length, 34); ok(/Từ 08\/2018/.test(sb.textContent), sb.textContent); ok(!/NaN|undefined/.test(sb.innerHTML));
    c.set({ days, long: true, bars: BARS.slice(0, -1), live: null, own: 'fail' }); ok(/chưa tải được/.test(sb.textContent)); c.set({ days, long: true, bars: [], live: null, own: [] }); ok(/nguồn không có số/.test(sb.textContent));
  });
  await test('Tổng quan mã: có lịch sử dài rồi tới %, lỗi phần nào báo phần đó, đổi mã giữa chừng thì bỏ kết quả cũ, chỉ số thì ẩn nút', async () => {
    if (!VST.SymbolOverview) { VST.config = VST.config || {}; require(path.join(root, 'js', 'overview-symbol.js')); }
    const P = VST.SymbolOverview.prototype, sb = $('ov-s-foreignbody'), wait = () => new Promise((r) => setTimeout(r, 5)), all = DATES.filter((d) => d >= '2024-01-02'), row = (d) => ({ time: tm(d), date: d, buyVal: 2e9, sellVal: 1e9, net: 1e9, totalRoom: 490, currentRoom: 200 });
    const src = { getLong: async () => ({ rows: all.filter((d) => d !== '2026-12-10').map(row), days: all, recs: [] }), getOwnership: async () => all.map((d) => ({ date: d, own: 21.5, limit: 49 })), getHistory: async () => ({ source: 'x', rows: all.slice(-20).map(row) }) };
    const v = Object.create(P); Object.assign(v, { o: { foreign: src }, token: 1, symbol: 'HPG', bars: BARS.slice(0, -1), fKept: {}, fOwn: null, rt: null, turn: null, kind: () => (v.symbol === 'VNINDEX' ? 'index' : 'stock'), renderFlow() {}, retryForeign() { v.tries = (v.tries || 0) + 1; } });
    v.fCard = new VST.ForeignCard({ body: sb, seg: $('ov-s-foreignseg'), ownBtn: $('ov-s-foreignown'), symbol: true });
    v.renderForeign(); ok(sb.querySelector('.skeleton')); await v.loadForeign(1); await wait();
    ok(/21,50%/.test(sb.textContent) && /Room NN còn/.test(sb.textContent) && /NN nắm 21,50% \/ tối đa 49%/.test(sb.textContent), sb.textContent); press('ov-s-foreignseg', '1y'); ok(/1 tuần/.test(sb.textContent)); ok(!/không đủ số/.test(sb.textContent), sb.textContent);
    src.getOwnership = async () => { throw new Error('x'); }; Object.assign(v, { fKept: {}, fLong: undefined, fOwn: null, fSeries: null }); await v.loadForeign(1); await wait(); ok(/chưa tải được/.test(sb.textContent) && sb.querySelectorAll('.ov-fbars rect').length > 40); eq(v.tries, 1);
    Object.assign(v, { fKept: {}, fLong: undefined, fOwn: null, symbol: 'VNINDEX' }); await v.loadForeign(1); ok(/Không áp dụng/.test(sb.textContent) && $('ov-s-foreignctl').hidden);
    const p = (v.symbol = 'VCB', v.loadForeign(1)); v.token = 2; await p; await wait(); ok(/Không áp dụng/.test(sb.textContent));
  });
  await test('Quản trị: bấm tải → file Excel đủ phiên, đúng tên; lỗi thì báo; không còn nút nạp; máy chủ chưa có hàm thì ẩn nút', async () => {
    G.document = A.document; const el = A.document.getElementById('foreign-export'), wait = () => new Promise((r) => setTimeout(r, 20));
    let sheet = null, names = [], saved = 0;
    const cell = (v) => (v == null ? undefined : { t: typeof v === 'number' ? 'n' : 's', v });
    G.XLSX = { write: (wb, o) => { eq([wb.names, o.bookType], [['Khối ngoại', 'Ghi chú'], 'xlsx']); return new ArrayBuffer(4); }, utils: { encode_cell: (p) => p.r + ':' + p.c, book_new: () => ({ names }), book_append_sheet: (wb, ws, n) => { wb.names.push(n); },
      aoa_to_sheet: (l) => { const ws = {}; l.forEach((r, i) => r.forEach((v, c) => { if (v != null) ws[i + ':' + c] = cell(v); })); sheet = sheet || ws; return ws; } } };
    const mk = A.document.createElement.bind(A.document); let link = null; A.document.createElement = (t) => { const x = mk(t); if (t === 'a') { link = x; x.click = () => { saved++; }; } return x; };
    const cu = URL.createObjectURL; URL.createObjectURL = () => 'blob:x';
    const rows = [['2010-12-24', 157322, 77183, 6771, 7645, 400, 0, 'fff'], ['2026-12-30', 1000, 2000, null, null, 30, 10, 'v-v']]; let bad = false;
    const client = { rpc: async (n) => (n === 'foreign_info' ? { data: { src: [{ ex: 'HOSE', src: 'fiin', lo: '2010-12-24', hi: '2026-12-29', n: 3992 }], job: { fails: 0 } } } : bad ? { error: { message: 'x' } } : { data: { rows } }) };
    await VST.foreignExport.mount(el, client); ok(/3\.992 phiên/.test(el.textContent) && !el.querySelector('input'));
    el.querySelector('[data-a="get"]').click(); await wait();
    eq([saved, link.download], [1, 'khoi-ngoai_2010-12-24_2026-12-30.xlsx']); ok(/Đã tải .*2 phiên, 24\/12\/2010 – 30\/12\/2026/.test(el.textContent), el.textContent);
    eq([sheet['1:0'], sheet['2:0'].v, sheet['0:1'].v, sheet['2:1'].v, sheet['1:3'].z], [{ t: 'n', v: 46386, z: 'dd/mm/yyyy' }, 40536, 'HSX mua (tỷ đồng)', 164.093, '#,##0.0']);
    bad = true; el.querySelector('[data-a="get"]').click(); await wait(); eq(saved, 1); ok(el.querySelector('[role="alert"]') && !el.querySelector('[data-a="get"]').disabled);
    await VST.foreignExport.mount(el, { rpc: async () => ({ error: { code: 'PGRST202' } }) }); ok(!el.querySelector('button') && /chưa bật/.test(el.textContent));
    URL.createObjectURL = cu;
  });
  console.log(pass + ' đạt, ' + fail + ' hỏng'); process.exit(fail ? 1 : 0);
})();
