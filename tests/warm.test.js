// Kiểm thử tải sẵn trang (js/warm.js). Chạy: node tests/warm.test.js
const fs = require('fs');
const path = require('path');
globalThis.window = globalThis;
require('../js/warm.js');
const W = VST.warm;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n    ' + e.message); } }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
const BASE = 'https://x.github.io/app/overview.html';

test('chỉ lấy css / js cùng nguồn có ?v=', function () {
  eq(W.assetsOf('<link rel="stylesheet" href="css/style.css?v=2"><link rel="icon" href="img/a.svg"><script src="https://cdn.jsdelivr.net/a.js?v=1"></script>' +
    '<script src="js/a.js?v=2"></script><script src="js/a.js?v=2"></script><script src="js/b.js"></script>', BASE),
    ['https://x.github.io/app/css/style.css?v=2', 'https://x.github.io/app/js/a.js?v=2']);
  eq(W.assetsOf('', BASE), []);
});
test('đọc được trang thật', function () {
  ['overview', 'dashboard', 'priceboard'].forEach(function (id) {
    const l = W.assetsOf(fs.readFileSync(path.join(__dirname, '..', id + '.html'), 'utf8'), BASE);
    if (l.length < 8 || !l.some((u) => /css\/style\.css/.test(u)) || !l.some((u) => /js\/data\.js/.test(u))) throw new Error(id + ': ' + l.length + ' tệp');
  });
});
test('tiết kiệm dữ liệu, mạng chậm, app, chưa có service worker → không tải', function () {
  const sw = { controller: {} };
  eq(W.allowed({ serviceWorker: sw, userAgent: 'x', connection: { effectiveType: '4g' } }), true);
  eq(W.allowed({ serviceWorker: sw, userAgent: 'x' }), true);
  eq(W.allowed({ serviceWorker: sw, userAgent: 'x', connection: { saveData: true } }), false);
  eq(W.allowed({ serviceWorker: sw, userAgent: 'x', connection: { effectiveType: 'slow-2g' } }), false);
  eq(W.allowed({ serviceWorker: sw, userAgent: 'x', connection: { effectiveType: '3g' } }), false);
  eq(W.allowed({ serviceWorker: { controller: null }, userAgent: 'x' }), false);
  eq(W.allowed({ serviceWorker: sw, userAgent: 'Mozilla ThaoChiApp' }), false);
  eq(W.allowed({}), false);
});
console.log(pass + '/' + (pass + fail) + ' đạt');
process.exit(fail ? 1 : 0);
