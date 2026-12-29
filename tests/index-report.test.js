// Kiểm thử báo cáo chỉ số (js/index-report.js). Chạy: `node tests/index-report.test.js`.
globalThis.window = globalThis;
const assert = require('assert'), fs = require('fs'), path = require('path');
['config', 'exchanges', 'universe', 'indicators', 'priceboard', 'tech-report', 'overview', 'flow', 'impact', 'sector-flow', 'ma-breadth', 'breadth-adv', 'market-timing', 'market-health', 'fear-greed', 'pe-bands', 'index-report', 'index-report-data'].forEach((f) => require('../js/' + f + '.js'));
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const T0 = Date.UTC(2025, 2, 3) / 1000 - 7 * 3600, wave = (i) => Math.sin(i / 6) * 18 + Math.sin(i / 23) * 30;
const mk = (len, f) => Array.from({ length: len }, (_, i) => { const c = f(i), o = f(Math.max(0, i - 1)), w = 0.006 * c; return { time: T0 + i * 86400, open: o, high: Math.max(o, c) + w, low: Math.min(o, c) - w, close: c, volume: 6e8 * (1 + 0.3 * Math.sin(i)) }; });
const SHAPES = { up: mk(300, (i) => 1200 + i * 1.6 + wave(i)), down: mk(300, (i) => 1900 - i * 1.9 + wave(i)), rebound: mk(300, (i) => (i < 290 ? 1900 - i * 1.9 + wave(i) : 1349 + wave(289) + (i - 289) * 14)), pullback: mk(300, (i) => (i < 285 ? 1200 + i * 2 : 1770 - (i - 284) * 9)),
  recover: mk(300, (i) => (i < 240 ? 1800 - i * 2 : 1322 + (i - 240) * 7)), short: mk(120, (i) => 1500 + i * 2 + wave(i)) };
const U = VST.universe, pick = VST.config.priceboard.groups[0].symbols.concat(U.all.filter((s, i) => U.info[s] && i % 4 === 0)).filter((s, i, a) => U.info[s] && a.indexOf(s) === i);
function raw(code, bars, over) {
  const dates = bars.map((b) => VST.overview.dateKey(b.time)), day = dates[dates.length - 1], syms = {}, rows = {}, shares = {}, by = {};
  pick.forEach((s) => {
    let p = 10 + rnd() * 60; const beta = 0.5 + rnd(), c = bars.map((b, i) => (p *= i ? 1 + beta * (b.close / bars[i - 1].close - 1) + (rnd() - 0.5) * 0.03 : 1)), ex = U.info[s].exchange;
    syms[s] = { ex: ex, c: c }; rows[s] = { symbol: s, exchange: ex, ref: c[c.length - 2], close: c[c.length - 1], vol: 1e6, value: 1e10 * (1 + rnd() * 30) }; shares[s] = 1e8 * (1 + rnd() * 40); by[s] = { net: (rnd() - 0.5) * 2e11 };
  });
  const days = dates.slice(-5).map((d) => { const j = dates.indexOf(d), o = {}; pick.forEach((s) => { o[s] = { symbol: s, ref: syms[s].c[j - 1], close: syms[s].c[j], value: 1e10 }; }); return VST.sectorFlow.pack(d, o); });
  return Object.assign({ code: code, day: day, index: bars, snap: { date: day, rows: rows }, shares: shares, store: { dates: dates, syms: syms }, days: days, ftop: { date: day, by: by },
    val: { pe: dates.map((d, i) => ({ date: d, v: 12 + Math.sin(i / 40) * 2 })), pb: dates.map((d, i) => ({ date: d, v: 1.7 + Math.sin(i / 40) * 0.2 })) }, miss: [] }, over);
}
const NONE = { snap: null, shares: null, store: null, days: null, ftop: null, val: null, miss: ['snap', 'store', 'days', 'ftop', 'val'] };
function report(code, shape, over) {
  const bars = SHAPES[shape], market = VST.indexReport.build(raw(code, bars, over));
  const r = VST.techReport.analyze(bars, { symbol: code === 'VNINDEX' ? 'VN-Index' : code, code: code, isIndex: true, name: 'Chỉ số', index: code === 'VNINDEX' ? null : bars, market: market, cfg: VST.config.powerrank.report, brand: Object.assign({}, VST.config.powerrank.report.brand, { disclaimer: null }),
    foreign: bars.slice(-10).map((b, i) => ({ time: b.time, net: (i % 3 - 1) * 3e11 })) });
  const html = VST.techReport.render(r, { kind: 'tech' });
  return { market: market, r: r, html: html, text: html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
}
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
console.log(n + ' kiểm thử đạt');
