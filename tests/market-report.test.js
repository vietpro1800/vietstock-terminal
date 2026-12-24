// Kiểm thử báo cáo thị trường 1 trang (js/market-report.js). Chạy: `node tests/market-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['bulletin', 'breadth-adv', 'market-timing', 'market-health', 'rs-rating', 'market-report'].forEach((f) => require('../js/' + f + '.js'));
const R = VST.marketReport;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
let seed = 3; const r = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const D = 330, dates = Array.from({ length: D }, (_, i) => new Date(Date.UTC(2026, 0, 27) + i * 86400000).toISOString().slice(0, 10));
const m = dates.map(() => (r() - 0.48) * 0.02), syms = {}, info = {};
for (let k = 0; k < 120; k++) { let p = 20; syms['S' + k] = { ex: k % 3 ? 'hose' : 'hnx', c: m.map((x) => (p *= 1 + x + (r() - 0.5) * 0.02)) }; info['S' + k] = { sector: 'Ngành ' + k % 5 }; }
let c = 1200;
const bars = m.map((x, i) => { const o = c; c *= 1 + x; return { time: Date.parse(dates[i]) / 1000, open: o, high: Math.max(o, c), low: Math.min(o, c), close: c, volume: 1e8 * (1 + r()) }; });
const store = { dates: dates, syms: syms }, timing = VST.marketTiming.run(bars);
const bul = { date: dates[D - 1], live: false, bars: bars, indices: [{ name: 'VN-Index', price: c, chg: 5, pct: 0.004, high: c + 3, low: c - 8 }, { name: 'VN30', price: 1700, chg: -2, pct: -0.001 }],
  breadth: { hose: { up: 200, down: 100, flat: 50, ceil: 5, floor: 1 }, hnx: { up: 80, down: 60, flat: 40, ceil: 3, floor: 2 }, upcom: { up: 120, down: 90, flat: 80, ceil: 8, floor: 4 } }, value: { today: 25e12, prev: 20e12, avg20: 21e12 },
  impact: { up: [{ symbol: 'VIC', points: 3.2 }], down: [{ symbol: 'HPG', points: -0.4 }] }, sectors: ['A', 'B', 'C', 'D', 'E'].map((s, i) => ({ sector: s, pct: 2 - i, value: 1e12 })),
  foreign: { net: -350e9, buy: 2e12, sell: 2.35e12, streak: -4, top: { buy: [{ symbol: 'FPT', net: 120e9 }], sell: [{ symbol: 'SSI', net: -200e9 }] } } };
const bad = /undefined|NaN|Infinity|null|\[object/;
test('đủ số liệu: có mọi khối, không có giá trị hỏng', () => {
  const h = R.render(R.build({ bul: bul, timing: timing, health: VST.marketHealth.build({ index: bars, series: VST.breadthAdv.series(VST.breadthAdv.counts(store), 'all', { hl: 250 }), timing: timing }), rs: VST.rsRating.build(store, { info: info }), created: Date.parse(dates[D - 1]) / 1000 }), { logo: 'x.png' });
  assert.ok(!bad.test(h), (h.match(/.{50}(undefined|NaN|Infinity|null|\[object).{20}/) || [])[0]);
  ['Báo cáo thị trường', 'Nhiệt kế thị trường', 'Độ rộng thị trường', 'Ngành tăng và giảm mạnh', 'Tác động VN-Index', 'bán ròng 350 tỷ', 'Mã khỏe nhất theo RS', 'mr-bg'].forEach((x) => assert.ok(h.includes(x), x));
});
test('chỉ có chỉ số: bỏ khối thiếu, không đoán', () => {
  const h = R.render(R.build({ bul: { date: bul.date, indices: bul.indices, bars: bars } }));
  assert.ok(!bad.test(h) && !h.includes('Nhiệt kế') && !h.includes('Độ rộng thị trường') && !h.includes('Khối ngoại') && !h.includes('theo RS') && !h.includes('RS trung vị'));
  assert.strictEqual(R.build({ bul: { indices: [] } }), null);
});
console.log(n + ' kiểm thử đạt');
