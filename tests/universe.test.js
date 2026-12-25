// Kiểm thử phần bổ sung của js/universe.js: mã mới niêm yết, mã đổi sàn. Chạy: `node tests/universe.test.js`.
globalThis.window = globalThis;
require('../js/config.js'); require('../js/exchanges.js'); require('../js/universe.js');
const assert = require('assert'), fs = require('fs'), path = require('path'), U = VST.universe;
const names = new Set(); U.sectors.forEach((s) => s.industries.forEach((i) => names.add(i.name)));
Object.keys(U.ADD).forEach((k) => { assert(names.has(k), 'không có ngành ' + k); ['hose', 'hnx', 'upcom'].forEach((ex) => (U.ADD[k][ex] || '').split(' ').filter(Boolean).forEach((s) => { assert.strictEqual(U.info[s].exchange, ex, s); assert.strictEqual(U.info[s].industry, k, s); })); });
assert.strictEqual(U.info.DMX.sector, 'Bán lẻ'); assert.strictEqual(U.info.PCB.sector, 'Ngân hàng');
Object.keys(U.MOVED).forEach((s) => assert.strictEqual(U.info[s].exchange, U.MOVED[s], s));
assert.strictEqual(U.all.length, 1563); assert.strictEqual(new Set(U.all).size, 1563);
// Công cụ sinh lại file phải giữ đúng phần bổ sung này.
const js = fs.readFileSync(path.join(__dirname, '../js/universe.js'), 'utf8'), py = fs.readFileSync(path.join(__dirname, '../tools/build_universe.py'), 'utf8');
assert(py.includes(js.slice(js.indexOf('// Bổ sung tay'))), 'tools/build_universe.py lệch với js/universe.js');
console.log('đạt');
