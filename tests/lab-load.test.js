// Kiểm thử nạp trang Phòng phân tích: chạy mọi script của 4 trang lab đúng thứ tự trong HTML với DOM giả, mọi công cụ phải tự đăng ký
// (bắt lỗi thứ tự nạp, lỗi cú pháp, thiếu hàm lúc khởi tạo): node tests/lab-load.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); } }

function load(page) {
  const html = fs.readFileSync(path.join(ROOT, page + '.html'), 'utf8');
  const files = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map((m) => m[1]).filter((f) => !/theme|clock\.js$/.test(f) || /market-clock/.test(f));
  const mk = (/data-market="(\w+)"/.exec(html) || [])[1];
  const ls = {};
  const doc = { documentElement: { dataset: mk ? { page, market: mk } : { page }, classList: { add() {}, remove() {}, contains() { return false; } }, setAttribute() {}, getAttribute() { return null; }, style: {} },
    addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    head: { appendChild() {} }, body: { appendChild() {} } };
  const g = { console, setTimeout, clearTimeout, setInterval() {}, clearInterval() {}, URL, URLSearchParams, Date, Math, JSON, document: doc, navigator: {}, addEventListener() {},
    location: { href: 'https://x.io/a/' + page + '.html', search: '', hash: '', replace() {} }, localStorage: { getItem: (k) => ls[k] || null, setItem(k, v) { ls[k] = v; } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), fetch: () => Promise.reject(new Error('không gọi mạng')) };
  g.window = g; g.globalThis = g; g.top = { VST: { shell: {} } };
  const ctx = vm.createContext(g);
  files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return { VST: g.VST, files };
}

['lab', 'fx-lab', 'cr-lab', 'us-lab'].forEach((page) => test(page + '.html nạp đủ, công cụ tự đăng ký', () => {
  const { VST, files } = load(page);
  const want = files.filter((f) => /^js\/lab-(?!core|chart|page)/.test(f)).length;
  if (VST.labTools.length !== want) throw new Error('đăng ký ' + VST.labTools.length + '/' + want + ' công cụ');
  VST.labTools.forEach((t) => { if (!/^[a-z-]+$/.test(t.id) || !t.label || typeof t.mount !== 'function') throw new Error('công cụ sai: ' + t.id); });
  if (files[files.length - 1] !== 'js/lab-page.js') throw new Error('lab-page.js phải nạp sau cùng');
}));

test('đọc số kiểu Việt Nam, định dạng', () => {
  const L = load('lab').VST.lab;
  const eq = (a, b) => { if (a !== b) throw new Error('mong đợi ' + b + ', nhận ' + a); };
  eq(L.parseNum('1.250.000,5'), 1250000.5); eq(L.parseNum('1250000.5'), 1250000.5); eq(L.parseNum('12,5%'), 12.5); eq(L.parseNum('27.500'), 27500);
  eq(L.parseNum('27.5'), 27.5); eq(L.parseNum(''), null); eq(L.parseNum('abc'), null); eq(L.parseNum('-3'), -3);
  eq(L.fmt.signed(0.0512, 1), '+5,1%'); eq(L.fmt.signed(-0.0512, 1), '−5,1%'); eq(L.fmt.vnd(1250000000), '1,25 tỷ');
  eq(L.normSymbol('hpg'), 'HPG'); eq(L.normSymbol('vnindex'), 'VNINDEX'); eq(L.normSymbol('S&P 500'), 'SPX'); eq(L.normSymbol('btc'), 'BTCUSD'); eq(L.normSymbol('khongco1'), null);
  eq(L.nameOf('XAUUSD'), 'Vàng'); eq(L.nameOf('EURUSD'), 'EUR/USD');
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
