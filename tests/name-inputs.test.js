// Ô nhận tên công ty ("the gioi di dong" → MWG) phải gõ được tên dài, không bị giới hạn 10–12 ký tự như ô chỉ nhận mã: node tests/name-inputs.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const INPUTS = { 'dashboard.html': ['wl-input', 'symbol-input'], 'journal.html': ['jn-sym'], 'overview.html': ['ov-search-input'], 'priceboard.html': ['pb-search-input'],
  'quant.html': ['qt-symbol', 'sga-symbol'], 'warrants.html': ['cwp-q'], 'temple.html': ['tp-pick-input'], 'powerrank.html': ['pr-search'], 'heatmap.html': ['hm-find-input'], 'us-heatmap.html': ['hm-find-input'], 'us.html': ['usp-al-sym'], 'us-quant.html': ['qt-symbol', 'sga-symbol'] };
let n = 0;
Object.keys(INPUTS).forEach((f) => {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  INPUTS[f].forEach((id) => {
    const m = s.match(new RegExp('<input[^>]*\\bid="' + id + '"[^>]*>'));
    assert(m, f + ' thiếu ô #' + id);
    const max = (m[0].match(/maxlength="(\d+)"/) || [])[1];
    assert(!max || +max >= 30, f + ' #' + id + ' chỉ cho gõ ' + max + ' ký tự, không đủ cho tên công ty');
    n++;
  });
});
console.log(n + ' ô nhận tên công ty đều gõ được tên dài.');
