// Kiểm thử phần công thức của tab Lọc coin: js/crypto-scan.js fullDay và js/scan-formula.js trên nến coin. Chạy: node tests/crypto-scan.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'indicators', 'backtest', 'formula', 'crypto-scan', 'scan-formula'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const cs = VST.cryptoScan, t0 = 1798329600 - (1798329600 % 86400), mk = (n, v) => Array.from({ length: n }, (_, i) => ({ time: t0 - (n - 1 - i) * 86400, open: 1, high: 1.02, low: 0.98, close: 1 + (i % 2) * 0.01, volume: v }));
const b = mk(60, 100), noon = (t0 + 43200) * 1000;
const f = cs.fullDay(b, noon); assert.strictEqual(f[59].volume, 200); assert.strictEqual(b[59].volume, 100, 'không sửa nến gốc'); assert.strictEqual(f[58].volume, 100);
assert.ok(Math.abs(cs.fullDay(b, (t0 + 60) * 1000)[59].volume - 100 / 0.15) < 1e-9, 'đầu ngày không phóng đại quá');
assert.strictEqual(cs.fullDay(b, (t0 + 90000) * 1000), b, 'ngày đã chốt giữ nguyên'); assert.deepStrictEqual(cs.fullDay([], noon), []);
// Nửa ngày mới có 150% khối lượng thường: công thức "gấp đôi" chỉ đạt khi đã ước tính cả ngày.
const c = mk(60, 100); c[59].volume = 150; const code = 'kl_lan = volume / ma(volume, 20)[1]\nloc = kl_lan > 2';
assert.deepStrictEqual(VST.scanFormula.test(code, { A: c }, null).ok, {}); const r = VST.scanFormula.test(code, { A: cs.fullDay(c, noon), B: cs.fullDay(b, noon) }, null); assert.deepStrictEqual(r.ok, { A: true }); assert.strictEqual(r.vals.A[0], 3);
console.log('đạt');
