// Tên tệp CSV tải về phải có ngày, để tải nhiều lần không bị trùng tên và biết số liệu của hôm nào: node tests/csv-names.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..', 'js');
const DATE = /slice\(0, 10\)|today\(\)|isoToday\(\)|day\(Date\.now|res\.date|fd\(st\.sel\)/;
let n = 0;
fs.readdirSync(dir).filter((f) => f.endsWith('.js')).forEach((f) => {
  fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(/(?:\.download\s*=|lab\.download\()([^;]*?\.csv')/);
    if (!m) return;
    n++;
    assert(DATE.test(m[1]), f + ':' + (i + 1) + ' tên tệp CSV thiếu ngày: ' + m[1].trim());
  });
});
assert(n >= 15, 'chỉ thấy ' + n + ' chỗ tải CSV');
console.log(n + ' chỗ tải CSV đều có ngày trong tên tệp.');
