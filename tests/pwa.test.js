/* Kiểm thử service worker (sw.js): chỉ chạm tệp tĩnh cùng nguồn, không bao giờ lưu dữ liệu. Chạy: node tests/pwa.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const sw = require('../sw.js');
const O = 'https://vietpro1800.github.io';
const B = O + '/vietstock-terminal/';
let n = 0;
function t(name, fn) { fn(); n++; console.log('✓ ' + name); }

t('HTML và điều hướng: mạng trước, khóa bỏ tham số', () => {
  assert.strictEqual(sw.kind('GET', B + 'index.html', O, 'navigate'), 'html');
  assert.strictEqual(sw.kind('GET', B, O, 'navigate'), 'html');
  assert.strictEqual(sw.kind('GET', B + 'dashboard.html?symbol=HPG&_v=1', O, 'navigate'), 'html');
  assert.strictEqual(sw.htmlKey(B + 'dashboard.html?symbol=HPG&_v=1#x'), B + 'dashboard.html');
});
t('CSS/JS có ?v=: bộ nhớ trước; không có ?v=: mạng trước', () => {
  assert.strictEqual(sw.kind('GET', B + 'js/app.js?v=20270460', O, 'no-cors'), 'asset');
  assert.strictEqual(sw.kind('GET', B + 'css/style.css?v=1', O, 'no-cors'), 'asset');
  assert.strictEqual(sw.kind('GET', B + 'img/favicon.svg', O, 'no-cors'), 'fresh');
  assert.strictEqual(sw.cacheKey('asset', B + 'js/app.js?v=2'), B + 'js/app.js?v=2');
});
t('không chạm dữ liệu, khác nguồn, kiểm phiên bản, video, phương thức khác GET', () => {
  assert.strictEqual(sw.kind('GET', 'https://dchart-api.vndirect.com.vn/dchart/history?symbol=HPG', O, 'cors'), null);
  assert.strictEqual(sw.kind('GET', 'https://cdn.jsdelivr.net/npm/klinecharts@10.0.3/dist/umd/klinecharts.min.js', O, 'no-cors'), null);
  assert.strictEqual(sw.kind('GET', 'https://abc.supabase.co/rest/v1/profiles', O, 'cors'), null);
  assert.strictEqual(sw.kind('GET', B + 'index.html?_check=123', O, 'cors'), null);
  assert.strictEqual(sw.kind('HEAD', B + 'index.html?_clock=1', O, 'cors'), null);
  assert.strictEqual(sw.kind('POST', B + 'index.html', O, 'cors'), null);
  assert.strictEqual(sw.kind('GET', B + 'media/earth.mp4', O, 'no-cors'), null);
  assert.strictEqual(sw.kind('GET', B + 'data/x.json', O, 'cors'), null);
  assert.strictEqual(sw.kind('GET', B + 'sw.js', O, 'same-origin'), null);
  assert.strictEqual(sw.kind('GET', 'not a url', O, 'cors'), null);
});
t('manifest hợp lệ, biểu tượng có thật, index/login liên kết manifest + pwa.js', () => {
  const root = path.join(__dirname, '..');
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(m.display, 'standalone');
  assert.ok(m.icons.some(i => i.purpose === 'maskable'));
  m.icons.forEach(i => assert.ok(fs.existsSync(path.join(root, i.src)), i.src));
  ['index.html', 'login.html'].forEach(f => {
    const h = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(/<link rel="manifest" href="manifest.webmanifest">/.test(h), f + ' thiếu manifest');
    assert.ok(/js\/pwa\.js\?v=\d+/.test(h), f + ' thiếu pwa.js');
    assert.ok(/apple-touch-icon/.test(h), f + ' thiếu apple-touch-icon');
  });
});
console.log('\n' + n + ' kiểm thử đạt.');
