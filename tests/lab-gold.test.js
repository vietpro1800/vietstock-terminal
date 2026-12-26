// Kiểm thử khói vàng SJC ở Tích sản và Phân bổ tài sản: chạy js/lab-dca.js, js/lab-alloc.js thật trên DOM rút gọn (tests/mini-dom.js) với giá giả: node tests/lab-gold.test.js
const path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const D = require('./mini-dom')('<html><body><div id="pane"></div></body></html>');
const G = globalThis;
G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.innerWidth = 1400; G.addEventListener = () => {};
['config', 'market-clock', 'assets', 'lab-chart', 'lab-core', 'season', 'asset-race', 'calc', 'dca', 'lab-dca', 'alloc', 'lab-alloc'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const pane = D.document.getElementById('pane');
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const DAY = 86400, today = Math.floor(Date.now() / 1000 / DAY);
// Vàng SJC đứng yên 100 / 104; mã khác đứng yên.
const bars = (sym, stop) => { const o = []; for (let d = today - 2400; d <= today - (stop || 1); d++) o.push(sym === 'XAUSJC' ? { time: d * DAY, close: 100, ask: 104 } : { time: d * DAY, close: 10 }); return o; };
function mount(id, mk, saved, opt) {
  opt = opt || {};
  D.localStorage.setItem('vst.lab.' + mk + '.v1', JSON.stringify(saved || {}));
  pane.innerHTML = '';
  const store = VST.lab.makeStore(mk), asked = [];
  VST.labTools.find((t) => t.id === id).mount(pane, { mk, store, defaultSymbol: 'BTCUSD', querySymbol: () => opt.query || null, nameOf: VST.lab.nameOf, norm: (s) => VST.lab.normSymbol(s), symbolBox() {}, seg() {}, status() {}, notice() {}, errorText: (e) => e.message,
    data: { isWorld: (s) => !!VST.assets.world(s), load: async (s) => { asked.push(s); return bars(s, opt.stop); }, many: async (l) => { const r = {}; l.forEach((s) => { asked.push(s); r[s] = { bars: bars(s, opt.stop) }; }); return r; } } });
  return new Promise((ok) => setTimeout(() => ok({ store, asked, text: pane.textContent }), 30));
}
const has = (r, s) => assert(r.text.includes(s), 'thiếu "' + s + '" trong: ' + r.text.slice(0, 2500)), no = (r, s) => assert(!r.text.includes(s), 'thừa "' + s + '"');

(async function () {
  await test('Tích sản: mã đã lưu là vàng thế giới thì đổi sang SJC một lần, mua giá bán ra, không cộng phí', async () => {
    let r = await mount('dca', 'vn', { 'dca.sym': 'XAUUSD', 'dca.fee': 5 });
    assert.deepStrictEqual(r.asked, ['XAUSJC']); assert.strictEqual(r.store.get('dca.sym'), 'XAUSJC');
    has(r, 'Giá mua bình quân 104 triệu/lượng, nay bán lại được 100 triệu/lượng'); has(r, '−3,8% so với tiền góp'); has(r, 'lượng vàng SJC'); no(r, 'NaN'); no(r, 'ngày chưa có số mới');
    r = await mount('dca', 'vn', { 'dca.sym': 'XAUUSD', 'dca.sjc': true });
    assert.deepStrictEqual(r.asked, ['XAUUSD']); has(r, 'Vàng thế giới'); no(r, 'nay bán lại được');
  });
  await test('Tích sản: mở thẳng vàng thế giới thì giữ nguyên; mã khác vẫn tính phí', async () => {
    assert.deepStrictEqual((await mount('dca', 'vn', {}, { query: 'XAUUSD' })).asked, ['XAUUSD']);
    has(await mount('dca', 'vn', { 'dca.sym': 'BTCUSD', 'dca.fee': 5 }), '−5,0% so với tiền góp');
  });
  await test('Phân bổ: mẫu mặc định dùng vàng SJC, ghi rõ hai giá', async () => {
    const r = await mount('alloc', 'vn');
    assert.deepStrictEqual(Object.keys(r.store.get('alloc.w')), ['VNINDEX', 'XAUSJC', 'save']);
    has(r, 'lần đầu mua 104 triệu/lượng'); has(r, 'nay bán lại 100 triệu/lượng'); has(r, 'điền theo giá tiệm mua vào, nay 100 triệu/lượng'); no(r, 'NaN');
  });
  await test('Phân bổ: tỷ trọng và số tiền đã lưu chuyển sang SJC một lần, giữ thứ tự', async () => {
    let r = await mount('alloc', 'vn', { 'alloc.w': { VNINDEX: 40, XAUUSD: 35, save: 25 }, 'alloc.have': { XAUUSD: 5e6, VNINDEX: 1e6 } });
    assert.deepStrictEqual(r.store.get('alloc.w'), { VNINDEX: 40, XAUSJC: 35, save: 25 }); assert.deepStrictEqual(Object.keys(r.store.get('alloc.w'))[1], 'XAUSJC');
    assert.deepStrictEqual(r.store.get('alloc.have'), { VNINDEX: 1e6, XAUSJC: 5e6 });
    r = await mount('alloc', 'vn', { 'alloc.w': { XAUUSD: 50, save: 50 }, 'alloc.sjc': true });
    assert.deepStrictEqual(r.store.get('alloc.w'), { XAUUSD: 50, save: 50 }); has(r, 'Vàng thế giới'); no(r, 'lần đầu mua');
  });
  await test('Nguồn SJC lâu không có số mới thì cả hai công cụ đều báo', async () => {
    has(await mount('dca', 'vn', { 'dca.sym': 'XAUSJC' }, { stop: 30 }), '30 ngày chưa có số mới');
    has(await mount('alloc', 'vn', { 'alloc.w': { XAUSJC: 50, save: 50 } }, { stop: 30 }), '30 ngày chưa có số mới');
  });
  await test('Trang Forex & Vàng, Crypto giữ vàng thế giới', async () => {
    let r = await mount('dca', 'fx', { 'dca.sym': 'XAUUSD' }); assert.deepStrictEqual(r.asked, ['XAUUSD']); no(r, 'SJC');
    r = await mount('alloc', 'cr', { 'alloc.w': { BTCUSD: 25, XAUUSD: 35, save: 40 } }); assert.deepStrictEqual(r.store.get('alloc.w'), { BTCUSD: 25, XAUUSD: 35, save: 40 }); no(r, 'SJC');
  });
  console.log(pass + '/' + (pass + fail) + ' đạt');
  process.exit(fail ? 1 : 0);
})();
