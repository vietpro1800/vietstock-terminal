// Kiểm thử bộ soạn bản tin CW và phái sinh: node tests/cw-bulletin.test.js
const VST = (globalThis.VST = {});
require('../js/market-clock.js'); require('../js/warrants.js'); require('../js/futures.js'); require('../js/cw-bulletin.js');
const B = globalThis.VST.cwBulletin, assert = require('assert');
let n = 0, ok = 0; const test = (t, f) => { n++; try { f(); ok++; console.log('✓ ' + t); } catch (e) { console.log('✗ ' + t + '\n  ' + e.message); } };
const S = Date.parse('2026-12-22T00:00:00Z') / 1000;
const row = (sym, chg, vol, price, x) => Object.assign({ sym: sym, under: sym.slice(1, 4), issuer: 'SSI', chg: chg, vol: vol, price: price, value: vol * price, underChg: chg / 5, state: 'otm', days: 90, tradeDays: 88, iv: 0.48, sigma: 0.25 }, x);
const rows = [row('CHPG2640', -0.028, 1851900, 350), row('CHDB2615', -0.013, 2939800, 740), row('CMWG2627', 0.118, 955500, 570), row('CVIC2613', -0.028, 337000, 3070, { state: 'itm' }), row('CACB2601', 0, 0, 10, { days: 5, tradeDays: 3, ivWeak: true })];
function bars(p, step, v) { const a = []; for (let i = 40; i >= 0; i--) a.push({ time: S - i * 86400, open: p - i * step, close: p - i * step, high: p - i * step + 8, low: p - i * step - 8, volume: v + i * 100 }); return a; }
const ps = { name: 'VN30F2701', bars: bars(1705, -3.2, 256554), index: bars(1712.07, 3.04, 1e8), oi: 31908, foreign: 1313, sessions: 21 };
const history = Array.from({ length: 21 }, (x, i) => ({ day: Math.floor((S + 25200) / 86400) - 20 + i, value: 3e9, vol: 1e7 }));
const D = { session: S, rows: rows, history: history, ps: ps };
test('văn bản không có ký hiệu định dạng, không lộ undefined / NaN', () => { for (let v = 0; v < 12; v++) { const t = B.build(D, { now: S * 1000 + 26 * 3600000, variant: v }).text; assert(!/\*\*|undefined|NaN|null|Infinity|  /.test(t), t); assert(/hôm qua/.test(t)); assert(!/2026/.test(t)); } });
test('tiêu đề tối đa 6 chữ, đổi theo phiên bản', () => { const h = new Set(); for (let v = 0; v < 4; v++) { const b = B.build(D, { now: S * 1000, variant: v }); [b.cw.head, b.ps.head].forEach((x) => { const k = x.split(/\s+/).length; assert(k >= 4 && k <= 6, x); }); h.add(b.cw.head); } assert.equal(h.size, 4); });
test('số liệu đúng: đếm tăng giảm, giá phái sinh, basis, khối ngoại', () => { const b = B.build(D, { now: S * 1000 }), t = b.text; assert(/1 mã tăng giá, 3 mã giảm giá và 0 mã đứng giá/.test(t), t); assert(/1\.705,0 điểm, giảm 3,2 điểm/.test(t), t); assert(/âm 7,1 điểm/.test(t), t); assert(/31\.908/.test(t)); assert(/mua ròng 1\.313/.test(t)); assert(/VN30 tăng 3,04 điểm lên 1\.712,07/.test(t), t); });
test('gọi phiên: hôm nay, hôm qua, cuối tuần qua', () => { const fri = Date.parse('2026-12-18T00:00:00Z') / 1000; assert.equal(B.when(S, S * 1000), 'hôm nay'); assert.equal(B.when(S, (S + 86400) * 1000), 'hôm qua'); assert.equal(B.when(fri, (fri + 3 * 86400) * 1000), 'cuối tuần qua'); });
test('không có phái sinh thì bỏ phần PS, không lỗi', () => { const t = B.build(Object.assign({}, D, { ps: null }), { now: S * 1000 }).text; assert(!/PS:/.test(t)); assert(/Tóm lại/.test(t)); });
test('lịch sử GTGD cộng theo phiên', () => { const h = B.history({ A: [{ time: S, close: 0.5, volume: 1000 }], B: [{ time: S, close: 1, volume: 100 }, { time: S - 86400, close: 1, volume: 5 }] }); assert.equal(h.length, 2); assert.equal(h[1].value, 600000); });
console.log(ok + '/' + n + ' bài kiểm tra đạt.'); if (process.argv[2]) console.log(B.build(D, { now: S * 1000 + 26 * 3600000 }).text); process.exit(ok === n ? 0 : 1);
