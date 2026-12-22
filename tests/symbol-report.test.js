// Kiểm thử báo cáo mã 1 trang (js/symbol-report.js). Chạy: `node tests/symbol-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
['config', 'indicators', 'overview', 'pe-bands', 'snowflake', 'tech-report', 'symbol-report'].forEach((f) => require('../js/' + f + '.js'));
require('./sample-report.js');
const R = VST.symbolReport;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const bad = /undefined|NaN|Infinity|\[object/;

test('đủ số liệu: 4 nhóm điểm, điểm chung đúng trọng số, HTML không có giá trị hỏng', () => {
  const r = R.build(VST.sampleReport());
  const g = r.groups;
  ['tech', 'fund', 'value', 'flow'].forEach((k) => assert.ok(g[k].score >= 0 && g[k].score <= 100, k));
  assert.strictEqual(r.total, Math.round(g.tech.score * 0.4 + g.fund.score * 0.25 + g.value.score * 0.2 + g.flow.score * 0.15));
  assert.strictEqual(r.text.length, 4);
  const h = R.render(r, { logo: 'img/icon-192.png' });
  assert.ok(!bad.test(h), (h.match(/.{40}(undefined|NaN|Infinity|\[object).{20}/) || [])[0]);
  ['ThảoChi Stock', 'Đồ thị 180 phiên', 'Vùng mua', 'Bông tuyết cơ bản', 'Khối ngoại 20 phiên', 'Sợ hãi &amp; Tham lam', 'Chỉ để tham khảo'].forEach((x) => assert.ok(h.includes(x), x));
  assert.ok(!/\*\*/.test(r.text.map((x) => x.text).join()));
  if (process.env.SHOW) console.log(r.total, r.verdict, Object.keys(g).map((k) => k + ' ' + g[k].score), r.text);
});
test('thiếu cơ bản, định giá, khối ngoại: không tính vào điểm, ghi rõ phần thiếu', () => {
  const d = Object.assign(VST.sampleReport(), { snow: null, fund: null, ind: null, bands: null, fg: null, foreign: null, index: null });
  const r = R.build(d), h = R.render(r);
  assert.deepStrictEqual(r.missing, ['Cơ bản', 'Định giá']);
  assert.strictEqual(r.total, Math.round((r.groups.tech.score * 0.4 + r.groups.flow.score * 0.15) / 0.55));
  assert.ok(!bad.test(h) && h.includes('Chưa có số liệu cơ bản') && h.includes('phần cơ bản, định giá chưa có số liệu nên không tính'));
});
test('xu hướng giảm mạnh: không xếp Tích cực, kết luận đứng ngoài hoặc trung lập', () => {
  const r = R.build(VST.sampleReport({ drift: -0.003 }));
  assert.ok(r.groups.tech.score < 50, String(r.groups.tech.score));
  assert.notStrictEqual(r.verdict.id, 'pos');
});
test('kỹ thuật yếu thì hạ Tích cực xuống Trung lập', () => {
  const d = VST.sampleReport({ drift: -0.003 });
  d.snow = { total: 28, known: 30, axes: d.snow.axes };
  d.bands = { pe: { enough: true, current: 5, mean: 15, sd: 3 }, pb: null }; d.ind = { pe: 30, pb: 6 };
  d.foreign = d.foreign.map((x) => ({ time: x.time, net: 5e11 }));
  const r = R.build(d);
  assert.ok(r.total < 65 || (r.verdict.id === 'neu' && r.verdict.capped));
});
test('rẻ hơn lịch sử và ngành thì điểm định giá cao hơn; ít hơn 60 phiên thì không lập báo cáo', () => {
  const a = VST.sampleReport(), b = VST.sampleReport();
  b.bands = { pe: { enough: true, current: 25, mean: 16, sd: 3.9 }, pb: null }; b.fund = Object.assign({}, b.fund, { pe: 25, pb: 3 });
  assert.ok(R.build(a).groups.value.score > R.build(b).groups.value.score + 20);
  assert.strictEqual(R.build(Object.assign(a, { bars: a.bars.slice(-40) })), null);
});
test('ký tự lạ trong tên mã được thoát, không chèn được thẻ HTML', () => {
  const d = VST.sampleReport(); d.name = '<img src=x onerror=alert(1)>';
  assert.ok(!R.render(R.build(d)).includes('<img src=x'));
});
console.log(n + ' kiểm thử đạt');
