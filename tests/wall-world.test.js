// Lưới ô của Forex & Vàng, Coin, thị trường Mỹ (js/forex-tiles.js, js/crypto-tiles.js, js/us-tiles.js): chạy trang thật trên DOM rút gọn, mạng hỏng hoặc trả số giả: node tests/wall-world.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }

// Nạp đúng các tệp js/ mà trang ghi trong HTML, theo thứ tự; `patch(VST)` thay nguồn dữ liệu trước khi chạy tệp của trang.
async function open(file, search, patch) {
  const html = fs.readFileSync(path.join(root, file), 'utf8'), D = require('./mini-dom')(html), wins = {}, errs = [], timers = [];
  const G = vm.createContext({ console: Object.assign({}, console, { error: (...a) => errs.push(a.join(' ')) }), document: D.document, localStorage: D.localStorage, sessionStorage: D.localStorage, innerWidth: 1400, innerHeight: 900, URL, URLSearchParams, AbortController, TextDecoder, TextEncoder, Intl, performance,
    location: { search: search || '', hash: '', href: 'https://x/' + file, hostname: 'x', origin: 'https://x', pathname: '/' + file }, navigator: { onLine: true, userAgent: 'node' }, history: { length: 1, pushState() {}, replaceState() {}, back() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: () => Promise.reject(new TypeError('Failed to fetch')), addEventListener: (t, f) => { (wins[t] = wins[t] || []).push(f); }, removeEventListener() {}, dispatchEvent() {}, scrollTo() {}, scrollBy() {}, requestAnimationFrame: (f) => setTimeout(f, 0), cancelAnimationFrame: clearTimeout,
    setTimeout: (f, ms) => { const t = setTimeout(f, Math.min(ms || 0, 20)); timers.push(t); return t; }, clearTimeout, setInterval: () => 0, clearInterval() {}, getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    Event: class { constructor(t) { this.type = t; } }, IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} }, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} }, WebSocket: class { close() {} send() {} } });
  G.window = G; G.self = G; G.top = G; G.parent = G;
  const P = Object.getPrototypeOf(D.document.createElement('div'));
  Object.defineProperty(P, 'offsetParent', { get() { return this.parentElement; }, configurable: true });
  D.document.documentElement.style.setProperty = () => {}; D.document.scripts = []; D.document.head = D.document.querySelector('head');
  const list = (html.match(/<script src="js\/[^"?]+/g) || []).map((s) => s.slice(16)).filter((f) => !/^(auth|theme|clock|tips|pane-max|sym-menu)\.js$/.test(f)), page = list[list.length - 1];
  vm.runInContext('var VST = window.VST = { config: {} };', G);
  list.forEach((f) => {
    if (f === page) {
      vm.runInContext(`VST.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        VST.auth = { guard: () => ({ then: (f) => { f({ profile: { role: 'user' }, user: { id: 'u' } }); return { catch() {} }; } }), mountUserBar() {}, canOpen: () => true, client: () => null };
        VST.ui = { boxesFailed() {} }; VST.nav = { open() {} }; VST.theme = { onChange() {} };`, G);
      if (patch) patch(G.VST, G);
    }
    vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), G, { filename: 'js/' + f });
  });
  await wait(250);
  const $ = (id) => D.document.getElementById(id);
  return { G, D, $, errs, stop: () => timers.forEach(clearTimeout), tiles: (w) => $(w).querySelectorAll('.tw-tile'), face: (w, id) => $(w).querySelector('.tw-tile[data-id="' + id + '"]').querySelector('.tw-face').textContent };
}

function usFake(VST) {
  VST.miniChart = () => ({ destroy() {}, update() {}, resize() {} }); // canvas, không có trong DOM rút gọn
  require('./us-wall-sample').US_WALL_SAMPLE(VST, require('./us-fund-sample'));
  VST.NewsSource.prototype.getDays = () => Promise.resolve([{ title: 'Phố Wall tăng điểm, S&P 500 lập đỉnh', link: 'https://a.vn/1', source: 'A', published: Date.now() - 6e5, time: Date.now() - 6e5 }]);
}

const PAGES = [['forex.html', ['fxp-wall'], 'vst.forex.wall.v1'], ['crypto.html', ['cr-wall'], 'vst.crypto.wall.v1'], ['us.html', ['usp-wall', 'usp-s-wall'], 'vst.us.wall.v1']];
(async function () {
  process.on('unhandledRejection', (e) => { fail++; console.error('✗ lỗi không bắt: ' + (e && e.stack || e)); });
  for (const [file, walls] of PAGES) {
    await test(file + ': mọi thẻ nằm trong một ô, nguồn hỏng thì không tự đặt số', async () => {
      const p = await open(file);
      const left = p.D.document.querySelector('main').querySelectorAll('section.panel').filter((s) => !s.closest('.tw-more') && !s.classList.contains('ov-hero'));
      assert.deepStrictEqual(left.map((s) => s.className), []);
      const ids = [];
      walls.forEach((w) => { assert(p.tiles(w).length >= 9, w + ' ' + p.tiles(w).length); p.tiles(w).forEach((t) => ids.push(t.dataset.id)); });
      assert.strictEqual(new Set(ids).size, ids.length, 'trùng id ô');
      p.tiles(walls[0]).filter((t) => t.querySelector('.tw-face').querySelector('.skeleton')).forEach((t) => assert.fail(t.dataset.id + ' đứng ở trạng thái đang tải'));
      walls.forEach((w) => p.tiles(w).forEach((t) => {
        const f = t.querySelector('.tw-face').textContent;
        assert(!/undefined|NaN|\[object|null/.test(f), t.dataset.id + ': ' + f);
        if (process.env.SHOW) console.log(w, t.dataset.id, '|', f);
      }));
      p.stop();
    });
  }
  await test('thị trường Mỹ: đủ số thì mặt ô có số, mở một mã đổi sang lưới của mã, bấm ngành mở ô Cổ phiếu nổi bật', async () => {
    const p = await open('us.html', '', usFake), f = (id) => p.face('usp-wall', id), s = (id) => p.face('usp-s-wall', id);
    const show = (w) => p.tiles(w).forEach((t) => { const x = t.querySelector('.tw-face').textContent; assert(!/undefined|NaN|\[object|null/.test(x), t.dataset.id + ': ' + x); if (process.env.SHOW) console.log(t.dataset.id, '|', x); });
    show('usp-wall');
    assert(/[+−-]\d/.test(f('ix-spx')), f('ix-spx')); assert(/\d/.test(f('nganh'))); assert(/\d/.test(f('do-rong')));
    p.D.document.querySelectorAll('#usp-sectors [data-sector]')[0].click(); await wait(60);
    assert(p.$('usp-wall').querySelector('.tw-tile[data-id="noi-bat"]').classList.contains('is-open'));
    p.G.VST.pageNav('?symbol=KO'); await wait(250);
    assert(p.$('usp').classList.contains('sym-mode')); assert(!p.$('usp-wall').querySelector('.is-open'), 'ô thị trường phải thu lại');
    show('usp-s-wall'); assert(/KO/.test(s('gia-ma')) && /\d/.test(s('gia-ma')), s('gia-ma')); assert(/\d/.test(s('gia'))); assert(/P\/E/.test(s('ket-qua')) && /tỷ/.test(s('ket-qua')), s('ket-qua')); assert(/\$/.test(s('lanh-dao')), s('lanh-dao'));
    p.G.VST.pageNav('?symbol=SPY'); await wait(200); show('usp-s-wall'); ['ket-qua', 'lanh-dao'].forEach((id) => assert(p.$('usp-s-wall').querySelector('.tw-tile[data-id="' + id + '"]').hidden, 'quỹ ETF không có ô ' + id));
    assert.deepStrictEqual(p.errs, []); p.stop();
  });
  await test('mỗi trang giữ bố cục riêng', () => {
    const keys = [];
    ['forex-page', 'crypto-page', 'us-page', 'overview-page'].forEach((f) => (fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8').match(/prefKey: 'vst\.\w+\.(sym)?wall\.v1'/g) || []).forEach((k) => keys.push(k)));
    assert.strictEqual(keys.length, 6); assert.strictEqual(new Set(keys).size, 6, keys.join());
    PAGES.forEach((x) => assert(keys.includes("prefKey: '" + x[2] + "'"), x[2]));
  });
  console.log(pass + ' đạt, ' + fail + ' hỏng');
  process.exit(fail ? 1 : 0);
})();
