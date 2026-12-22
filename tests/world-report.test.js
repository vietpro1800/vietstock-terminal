// Kiểm thử báo cáo mã ngoài Việt Nam (js/world-report.js). Chạy: `node tests/world-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['config', 'indicators', 'overview', 'pe-bands', 'snowflake', 'fear-greed', 'tech-report', 'symbol-report', 'world-report'].forEach((f) => require('../js/' + f + '.js'));
require('./sample-report.js');
const W = VST.worldReport, bad = /undefined|NaN|Infinity|\[object|VN-Index|nghìn đồng|\bnull\b/;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const clean = (h) => assert.ok(!bad.test(h), (h.match(/.{50}(undefined|NaN|Infinity|\[object|VN-Index|nghìn đồng|\bnull\b).{20}/) || [])[0]);

test('cổ phiếu Mỹ đủ số liệu: 4 nhóm điểm đúng trọng số, không lẫn số liệu Việt Nam', () => {
  const r = W.build(VST.sampleWorld()), g = r.groups, h = W.render(r, { logo: 'x.png' });
  assert.strictEqual(r.total, Math.round(g.tech.score * 0.5 + g.rel.score * 0.2 + g.flow.score * 0.15 + g.calm.score * 0.15));
  assert.strictEqual(r.text.length, 4);
  clean(h); clean(r.text.map((x) => x.text).join(' '));
  ['S&#38;P 500', 'Rủi ro một năm', 'Lợi suất 12 tháng', 'Cùng ngành', 'Beta', 'Vùng mua'].forEach((x) => assert.ok(h.includes(x), x));
  assert.ok(!/Khối ngoại|Bông tuyết/.test(h));
  if (process.env.SHOW) console.log(r.total, r.verdict.label, r.text);
});
test('cặp tiền: không khối lượng, không mốc so sánh → bỏ nhóm và ghi rõ', () => {
  const d = VST.sampleWorld({ price: 1.08, vol: 0.004 });
  const bars = d.bars.map((b) => Object.assign({}, b, { volume: 0 }));
  const r = W.build(W.prepare({ symbol: 'EUR/USD', name: 'Euro', sub: 'Forex', bars: bars, index: null, indexName: '', ppy: 260, year: 260, dec: 4, hasVol: false, kv: [] }));
  assert.deepStrictEqual(r.missing, ['Tương đối', 'Dòng tiền']);
  const h = W.render(r);
  clean(h); clean(r.text.map((x) => x.text).join(' '));
  assert.ok(!/KL \/ TB|Beta/.test(h));
  assert.ok(/\d,\d{4}/.test(h));
  // Đang giảm: kết luận không nhắc khối lượng vì cặp tiền không có.
  const dn = W.build(W.prepare({ symbol: 'EUR/USD', name: 'Euro', sub: 'Forex', bars: bars.map((b, i) => { const c = 1.2 - i * 0.0004; return Object.assign({}, b, { open: c + 0.0003, high: c + 0.002, low: c - 0.002, close: c }); }), index: null, indexName: '', ppy: 260, year: 260, dec: 4, hasVol: false, kv: [] }));
  assert.strictEqual(dn.verdict.id, 'neg');
  assert.ok(!/khối lượng/.test(dn.text[dn.text.length - 1].text));
});
test('coin giá rất nhỏ: đủ chữ số lẻ, sau đó báo cáo VN vẫn 2 chữ số', () => {
  const d = VST.sampleWorld({ price: 0.00001234, vol: 0.05 });
  const r = W.build(W.prepare(Object.assign({}, d, { dec: 8, ppy: 365, year: 365, tech: null, quote: null })));
  clean(W.render(r));
  assert.strictEqual(VST.symbolReport._.px(1.23456), '1,23');
});
test('rủi ro: biến động, sụt giảm và beta đúng trên chuỗi biết trước', () => {
  const t0 = 86400 * 20000, ix = [], b = [];
  let p = 100, q = 50;
  for (let i = 0; i < 300; i++) { const c = i % 2 ? 0.01 : -0.009; p *= 1 + c; q *= 1 + 2 * c; ix.push({ time: t0 + i * 86400, open: p, high: p, low: p, close: p }); b.push({ time: t0 + i * 86400, open: q, high: q, low: q, close: q }); }
  const k = W.risk({ bars: b, index: ix, ppy: 252, year: 250 });
  assert.ok(Math.abs(k.beta - 2) < 1e-6);
  assert.ok(Math.abs(k.vol / (0.019 * Math.sqrt(252)) - 1) < 0.02, String(k.vol));
  assert.ok(k.dd < 0 && k.dd > -0.05);
});
test('lợi suất tháng: 12 tháng gần nhất, tính từ giá cuối tháng trước', () => {
  const bars = [];
  for (let m = 0; m < 14; m++) bars.push({ time: Date.UTC(2025, m, 10) / 1000, close: 100 + m * 10 }, { time: Date.UTC(2025, m, 20) / 1000, close: 105 + m * 10 });
  const l = W.months(bars);
  assert.strictEqual(l.length, 12);
  assert.ok(Math.abs(l[11].r - (235 / 225 - 1)) < 1e-9);
  assert.strictEqual(l[11].m, 2);
});
test('quá ít phiên thì không lập báo cáo', () => {
  assert.strictEqual(W.prepare({ symbol: 'X', bars: VST.sampleWorld().bars.slice(0, 40) }), null);
  assert.strictEqual(W.build(null), null);
});
test('số chữ số lẻ theo giá và mốc giá ghi gọn', () => {
  assert.deepStrictEqual([95000, 187.2, 1.08, 0.35, 0.00001234].map(W.decimals), [0, 2, 3, 4, 8]);
  assert.strictEqual(VST.symbolReport._.basis('Trần nền 10, 20, 40, 60 và 120 phiên (21/12); MA20'), 'Đỉnh 120 phiên (21/12)');
  assert.strictEqual(VST.symbolReport._.basis('Đáy nền 10 phiên (02/12)'), 'Đáy 10 phiên (02/12)');
});
console.log(n + ' kiểm thử đạt');
