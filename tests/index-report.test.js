// Kiểm thử báo cáo chỉ số (js/index-report.js). Chạy: `node tests/index-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert'), fs = require('fs'), path = require('path');
['config', 'exchanges', 'universe', 'indicators', 'priceboard', 'tech-report', 'overview', 'flow', 'impact', 'sector-flow', 'ma-breadth', 'breadth-adv', 'market-timing', 'market-health', 'fear-greed', 'pe-bands', 'index-report', 'index-report-data'].forEach((f) => require('../js/' + f + '.js'));
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const { SHAPES, pick, raw, NONE, report, long10 } = require('./index-report-sample.js');
test('VN-Index đủ số: có mọi mục riêng của báo cáo chỉ số', () => {
  const t = report('VNINDEX', 'up').text;
  ['Chiến lược tỷ trọng', 'Tóm tắt thị trường', 'Kháng cự và hỗ trợ theo điểm', 'Độ rộng HOSE', 'Mã kéo và đè chỉ số', 'Ngành khỏe và yếu', 'Tiền vào, ra theo ngành', 'Khối ngoại 10 phiên', 'Nhiệt kế thị trường', 'Sợ hãi &amp; Tham lam', 'P/E thị trường', 'Ba kịch bản', 'Mốc theo dõi'].forEach((x) => assert.ok(t.includes(x), x));
});
test('không còn mục của cổ phiếu', () => {
  Object.keys(SHAPES).forEach((k) => {
    const t = report('VNINDEX', k).text;
    [/Nền cơ bản/, /cắt lỗ/i, /mua lùi/, /Giá mục tiêu/, /Vùng giải ngân/, /giá trần/i, /giá sàn/i, /So với VN-Index/, /thị giá/, /\bMUA\b/, /\bBÁN\b/].forEach((re) => assert.ok(!re.test(t), k + ' ' + re + ' ' + (t.match(new RegExp('.{30}' + re.source + '.{20}')) || [''])[0]));
  });
});
test('mọi chỉ số, mọi hình dạng, đủ hoặc thiếu số: không có giá trị hỏng', () => {
  ['VNINDEX', 'VN30', 'UPCOM'].forEach((c) => Object.keys(SHAPES).forEach((k) => [null, NONE].forEach((o) => {
    const h = report(c, k, o).html, bad = h.match(/.{0,40}(undefined|NaN|Infinity|null|\[object).{0,20}/);
    assert.ok(!bad, c + ' ' + k + ' ' + (bad && bad[0]));
  })));
});
test('thiếu nguồn: bỏ khối, nói rõ ở trang cuối, không đoán', () => {
  const x = report('VNINDEX', 'up', NONE);
  assert.ok(x.text.includes('Chưa tải được:') && x.text.includes('định giá thị trường') && !x.text.includes('Độ rộng HOSE') && !x.text.includes('Tham lam 0'));
  assert.strictEqual(x.market.health, null); assert.strictEqual(x.market.breadth, null);
});
test('số độ rộng, kéo đè khớp module của Tổng quan', () => {
  const bars = SHAPES.up, q = raw('VNINDEX', bars), m = VST.indexReport.build(q), rows = VST.overview.boardRows(q.snap.rows, {}, true, VST.priceboard.priceLimits, q.day), by = VST.overview.breadthBy(rows);
  assert.strictEqual(m.breadth.up, by.hose.up); assert.strictEqual(m.breadth.down, by.hose.down);
  const s = VST.breadthAdv.series(VST.breadthAdv.counts(q.store), 'hose', { hl: 250 });
  assert.strictEqual(m.ma.n50, s.ma[50][s.ma[50].length - 1]);
  const x = VST.impact.vnindex(rows.filter((r) => r.exchange === 'hose'), q.shares, bars[bars.length - 2].close);
  assert.ok(Math.abs(m.impact.sumUp + m.impact.sumDown - x.total) < 1e-6);
});
test('VN30 chỉ tính mã trong rổ', () => {
  const m = VST.indexReport.build(raw('VN30', SHAPES.up)), set = VST.config.priceboard.groups[0].symbols;
  assert.ok(m.breadth.total <= set.length && m.breadth.total > 20);
  m.movers.up.concat(m.movers.down).forEach((x) => assert.ok(set.includes(x.symbol)));
  assert.strictEqual(m.val, null);
});
test('mọi tệp nạp lúc mở báo cáo đều có thật và đăng ký đúng tên', () => {
  VST.indexReportData.FILES.forEach((f) => { assert.ok(fs.existsSync(path.join(__dirname, '../js/' + f[0] + '.js')), f[0]); assert.ok(VST[f[1]], f[1]); });
});
test('P/E, P/B 10 năm: nhãn thời gian là năm, không đè nhau; hai biểu đồ cạnh nhau cùng khung', () => {
  const html = report('VNINDEX', 'up', long10('up')).html, svgs = html.match(/<svg class="rp-hchart" [\s\S]*?<\/svg>/g);
  assert.strictEqual(svgs.length, 2);
  svgs.forEach((g) => {
    const x = [...g.matchAll(/<text class="rp-h-ax rp-h-tx" x="([\d.]+)"[^>]*>([^<]+)</g)].map((m) => [+m[1], m[2]]);
    assert.ok(x.length >= 4 && x.length <= 11 && x.every((k) => /^20\d\d$/.test(k[1])), JSON.stringify(x));
    x.forEach((k, i) => assert.ok(k[0] <= 355 && (!i || k[0] - x[i - 1][0] >= 28), JSON.stringify(x)));
  });
  const tx = (g) => [...g.matchAll(/rp-h-tx" x="([\d.]+)/g)].map((m) => +m[1]);
  tx(svgs[0]).forEach((x, i) => assert.ok(Math.abs(x - tx(svgs[1])[i]) <= 2, 'năm ở hai đồ thị phải thẳng hàng'));
  assert.strictEqual(svgs[0].match(/viewBox="[^"]+"/)[0], svgs[1].match(/viewBox="[^"]+"/)[0]);
  // Mọi cặp hai biểu đồ nằm trong lưới chia đều, trên màn hình cũng như khi in.
  const css = fs.readFileSync(path.join(__dirname, '../css/style.css'), 'utf8');
  assert.strictEqual(css.split('.rp-cols.rp-cols-eq { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }').length, 3);
  html.split('<div class="rp-cols"').slice(1).forEach((p) => assert.ok(!/rp-ihb|rp-hchart/.test(p.split('</section>')[0].split('<div class="rp-cols rp-cols-eq"')[0]), 'biểu đồ nằm ở lưới lệch cột'));
});
test('P/E, P/B: chỉ ghi "10 năm" khi đủ 10 năm số, chưa đủ thì ghi tháng bắt đầu', () => {
  const full = report('VNINDEX', 'up', long10('up', 2600)).html, short = report('VNINDEX', 'up', long10('up', 2000));
  assert.ok(full.includes('P/E thị trường 10 năm') && full.includes('TB 10 năm') && !/thị trường từ \d/.test(full));
  const d = new Date((short.r.market.val.pe.from + 7 * 3600) * 1000), from = 'từ ' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  ['P/E thị trường ' + from, 'P/B thị trường ' + from, 'TB ' + from, 'trung bình ' + from + ' ('].forEach((x) => assert.ok(short.html.includes(x), x));
  assert.ok(!short.html.includes('10 năm'));
});
console.log(n + ' kiểm thử đạt');
