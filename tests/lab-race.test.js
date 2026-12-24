// Kiểm thử khói công cụ Đua tài sản: chạy js/lab-race.js thật trên DOM rút gọn (tests/mini-dom.js) với giá giả: node tests/lab-race.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const D = require('./mini-dom')('<html><body><div id="pane"></div></body></html>');
const G = globalThis;
G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.innerWidth = 1400; G.addEventListener = () => {};
['config', 'market-clock', 'assets', 'lab-chart', 'lab-core', 'season', 'asset-race', 'lab-race'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const tool = VST.labTools.find((t) => t.id === 'race'), pane = D.document.getElementById('pane');
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
// start tính đúng như js/lab-race.js (theo giờ hiện tại, không làm tròn ngày trước): làm tròn trước thì sau 6:00 UTC lệch 1 ngày.
const DAY = 86400, today = Math.floor(Date.now() / 1000 / DAY), start = Math.floor(Date.now() / 86400000 - 5 * 365.25);
// SJC: ngày mua 60,8 / 61,5; về sau 130,5 / 134,5. Mã khác đứng yên.
const bars = (sym, stop) => { const o = []; for (let d = start - 400; d <= today - (stop || 1); d++) o.push(sym === 'XAUSJC' ? { time: d * DAY, close: d <= start ? 60.8 : 130.5, ask: d <= start ? 61.5 : 134.5 } : { time: d * DAY, close: 10 }); return o; };
function mount(mk, saved, stop) {
  D.localStorage.setItem('vst.lab.' + mk + '.v1', JSON.stringify(saved || {}));
  pane.innerHTML = '';
  const note = [], store = VST.lab.makeStore(mk);
  tool.mount(pane, { mk, store, nameOf: VST.lab.nameOf, norm: (s) => VST.lab.normSymbol(s), symbolBox() {}, seg() {}, status() {}, notice: (t) => note.push(t),
    data: { many: async (l) => { const r = {}; l.forEach((s) => { r[s] = { bars: bars(s, stop) }; }); return r; } } });
  return new Promise((ok) => setTimeout(() => ok({ store, text: pane.textContent }), 20));
}
const has = (r, s) => assert(r.text.includes(s), 'thiếu "' + s + '" trong: ' + r.text.slice(0, 1500));

(async function () {
  await test('Trang VN mặc định dùng vàng SJC, 100 triệu thành 212,2 triệu, ghi rõ giá mua giá bán', async () => {
    const r = await mount('vn');
    assert.deepStrictEqual(r.store.get('race.items'), ['VNINDEX', 'XAUSJC', 'BTCUSD', 'EURUSD', 'USOIL']);
    has(r, 'Vàng SJC về nhất'); has(r, '212,2 triệu'); has(r, 'mua 61,5 triệu/lượng'); has(r, 'bán lại 130,5 triệu/lượng');
    assert(!r.text.includes('ngày chưa có số mới'));
  });
  await test('Danh sách đã lưu: vàng thế giới đổi sang SJC đúng một lần', async () => {
    let r = await mount('vn', { 'race.items': ['VNINDEX', 'XAUUSD'] });
    assert.deepStrictEqual(r.store.get('race.items'), ['VNINDEX', 'XAUSJC']);
    r = await mount('vn', { 'race.items': ['XAUUSD', 'XAUSJC'], 'race.sjc': true });
    assert.deepStrictEqual(r.store.get('race.items'), ['XAUUSD', 'XAUSJC']); has(r, 'Vàng thế giới');
  });
  await test('Nguồn lâu không có số mới thì báo', async () => { has(await mount('vn', {}, 30), '30 ngày chưa có số mới'); });
  await test('Trang Mỹ giữ vàng thế giới', async () => {
    const r = await mount('us', { 'race.items': ['XAUUSD', 'BTCUSD'] });
    assert.deepStrictEqual(r.store.get('race.items'), ['XAUUSD', 'BTCUSD']); assert(!r.text.includes('SJC'));
  });
  console.log(pass + '/' + (pass + fail) + ' đạt');
  process.exit(fail ? 1 : 0);
})();
