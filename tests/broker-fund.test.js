// Nền cơ bản của công ty chứng khoán từ file FiinPro (js/broker-fund.js, phần 'sec' của js/powerrank.js), số giả lập: node tests/broker-fund.test.js
const path = require('path'), assert = require('assert'), root = path.join(__dirname, '..'), eq = assert.strictEqual;
globalThis.window = globalThis;
['config', 'exchanges', 'indicators', 'priceboard', 'powerrank', 'broker-fund', 'powerrank-any', 'tech-report'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const S = require('./powerrank-shared-sample.js'), pr = VST.powerrank, B = VST.brokerFund;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const near = (a, b, m) => assert(Math.abs(a - b) <= Math.abs(b) * 1e-9 + 1e-9, (m || '') + ' ' + a + ' ≠ ' + b);
const plain = (a) => a.join(' | ').replace(/<[^>]+>/g, '');
const of = (t, s) => pr.parseTable(t).companies.find((c) => c.symbol === (s || 'SSI'));

test('Nhận loại file chứng khoán, bỏ mã ngành khác lẫn trong file, giữ mã OTC', function () {
  const p = pr.parseTable(S.secTable());
  eq(p.kind, 'sec'); eq(p.partial, false); eq(p.supplement, false); eq(p.others, 1);
  assert.deepStrictEqual(p.missing, []);
  eq(p.companies.map((c) => c.symbol).join(), 'SSI,VND,HCM,ACBS'); eq(p.companies[3].exchange, 'OTC');
});
test('Tên cột như file xuất thật của FiinPro', function () {
  const names = ['1. Doanh thu hoạt động', '1.6. Doanh thu nghiệp vụ môi giới chứng khoán', '1.3. Lãi từ các khoản cho vay và phải thu ', '1.1. Lãi từ các tài sản tài chính ghi nhận thông qua lãi/lỗ ( FVTPL)',
    '4.1. Lỗ các tài sản tài chính ghi nhận thông qua lãi lỗ (FVTPL)', '17. Lợi nhuận kế toán sau thuế', '1.2.3. Các khoản cho vay', 'I. NỢ PHẢI TRẢ', 'II. VỐN CHỦ SỞ HỮU'];
  const p = pr.parseTable([['STT', 'Mã', 'Tên công ty', 'Sàn'].concat(names.map((n) => n + '\nHợp nhất\nQuý: Q3\nNăm: 2026\nĐơn vị: VND'), ['Số cổ phiếu lưu hành\nĐơn vị: Cổ phiếu']),
    [1, 'SSI', 'Chứng khoán SSI', 'HOSE', 10e9, 2e9, 3e9, 5e9, -1e9, 4e9, 50e9, 60e9, 40e9, 1e6]]);
  eq(p.kind, 'sec'); assert.deepStrictEqual(p.missing, []);
  const v = (k) => p.companies[0].v[k]['2026Q3'];
  assert.deepStrictEqual(['rev', 'brok', 'lend', 'fvG', 'fvL', 'ni', 'loans', 'tl', 'eq'].map((k) => v(k) / 1e9), [10, 2, 3, 5, 1, 4, 50, 60, 40]); eq(p.companies[0].shares, 1e6);
});
test('Tự doanh ròng = lãi − lỗ, dòng lỗ ghi âm hay dương đều ra một kết quả', function () {
  const t = S.secTable(), a = B.info(of(t), 30);
  const col = t[1].map((h, j) => (/2\.1\. Lỗ/.test(String(h)) ? j : -1)).filter((j) => j >= 0);
  assert(col.length === 7 && t[2][col[6]] < 0);
  const u = t.map((r, i) => (i < 2 ? r : r.map((x, j) => (col.indexOf(j) >= 0 && x != null ? -x : x)))), b = B.info(of(u), 30);
  near(a.q.prop, 800e9 * 1.16); near(b.q.prop, a.q.prop); assert(a.q.fvL > 0);
});
test('Quý hoàn nhập (dòng lỗ trái dấu cả file): cộng vào, không lấy trị tuyệt đối', function () {
  const t = S.secTable(), j = t[1].findIndex((h) => /2\.1\. Lỗ[^]*Q3[^]*2026/.test(String(h)));
  t[2][j] = 30e9;
  const i = B.info(of(t), 30);
  near(i.q.prop, i.q.fvG + 30e9);
  assert(/cộng 30 tỷ hoàn nhập ở dòng lỗ FVTPL/.test(plain(B.points(i))), plain(B.points(i)));
});
test('Thiếu dòng lỗ FVTPL: nói rõ chưa trừ lỗ, không gọi là kết quả tự doanh', function () {
  const p = pr.parseTable(S.secTable(['fvL'])), i = B.info(p.companies[0], 30), s = plain(B.points(i));
  eq(p.missing.length, 1); assert(/Lỗ các tài sản/.test(p.missing[0])); eq(i.q.prop, null);
  assert(/chưa trừ lỗ FVTPL vì file không có dòng lỗ/.test(s), s); assert(!/Tự doanh ròng/.test(s + JSON.stringify(B.rows(i))));
});
test('ROE 4 quý, lũy kế, P/E, P/B, EPS, dư nợ / vốn tính đúng', function () {
  const c = of(S.secTable()), i = B.info(c, 30), q = (k) => c.v.ni[k];
  const ttm = q('2025Q4') + q('2026Q1') + q('2026Q2') + q('2026Q3');
  near(i.ttm, ttm); near(i.roe, ttm / c.v.eq['2026Q3']); near(i.cap, 2.4e9 * 30000); near(i.pe, i.cap / ttm); near(i.pb, i.cap / c.v.eq['2026Q3']); near(i.eps, ttm / 2.4e9);
  near(i.ytd.ni, q('2026Q1') + q('2026Q2') + q('2026Q3')); near(i.loansEq, c.v.loans['2026Q3'] / c.v.eq['2026Q3']);
  eq(i.label, 'Quý 3/2026'); eq(i.ytdLabel, '9 tháng 2026');
});
test('Thiếu chỉ tiêu nào bỏ câu đó, không có NaN hay chữ trống', function () {
  ['rev', 'fvG', 'lend', 'brok', 'fvL', 'ni', 'loans', 'tl', 'eq'].forEach(function (k) {
    const c = pr.parseTable(S.secTable([k])).companies[0], i = B.info(c, 30), s = plain(B.brief(i).concat(B.points(i))) + JSON.stringify(B.rows(i));
    assert(!/NaN|undefined|Infinity|null (tỷ|lần)/.test(s), k + ': ' + s);
  });
  eq(B.info({ kind: 'sec', v: {}, symbol: 'X' }, 10), null); eq(B.info(null, 10), null);
  const c = pr.parseTable(S.secTable()).companies[0]; c.shares = null;
  const f = B.fund(B.info(c, 30)); eq(f.pe, null); eq(f.eps, null);
});
test('Lỗ, số rất nhỏ, tăng nhiều lần: viết dễ đọc', function () {
  const c = { kind: 'sec', symbol: 'AAA', shares: 1e6, v: { rev: { '2025Q3': 1e9, '2026Q3': 20e9 }, ni: { '2025Q3': 3e9, '2026Q3': -2e9 }, brok: { '2026Q3': 1000 }, lend: { '2026Q3': 4e8 }, eq: { '2026Q3': 1e11 } } };
  const i = B.info(c, 10), s = plain(B.brief(i).concat(B.points(i)));
  assert(/gấp 20 lần cùng kỳ/.test(s) && /LNST lỗ 2,0 tỷ \(cùng kỳ lãi 3,0 tỷ\)/.test(s) && /400 triệu/.test(s) && !/môi giới/.test(s), s);
});
test('File chỉ có vài chỉ tiêu ghép thêm được vào file đã nạp', function () {
  const a = pr.parseTable(S.secTable(['loans', 'tl', 'eq'])), b = pr.parseTable(S.secTable(['rev', 'ni', 'fvG', 'fvL', 'brok', 'lend', 'x']));
  eq(b.kind, 'sec'); eq(b.partial, true);
  const c = pr.mergeCompanies([a.companies, b.companies]).find((x) => x.symbol === 'SSI');
  assert(c.v.rev && c.v.loans && c.v.eq && c.v.fvL); eq(c.kind, 'sec');
});
test('Gói và mở lại bản xem chung giữ nguyên số', function () {
  const cos = pr.parseTable(S.secTable()).companies;
  assert.deepStrictEqual(pr.unpackCompanies(JSON.parse(JSON.stringify(pr.packCompanies(cos))), 'sec'), cos);
});
test('Báo cáo kỹ thuật có Tóm tắt cơ bản, Nền cơ bản, bảng số; không có biên lãi gộp hay xếp hạng', function () {
  const bars = [], t0 = Date.UTC(2026, 11, 28) / 1000;
  for (let i = 0; i < 420; i++) { const p = 25 + Math.sin(i / 15) * 3 + i * 0.01; bars.push({ time: t0 - (419 - i) * 86400, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1e6 + i }); }
  const cfg = VST.config.powerrank.report, c = of(S.secTable());
  const r = VST.techReport.analyze(bars, { symbol: 'SSI', name: 'Chứng khoán SSI', exchange: 'HOSE', company: c, brand: cfg.brand, cfg: cfg });
  assert(r.broker); const h = VST.techReport.render(r, { kind: 'tech' }), s = h.replace(/<style[^]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  ['Nền cơ bản', 'Tự doanh ròng', 'Doanh thu hoạt động', 'Dư nợ cho vay', 'ROE 4 quý', 'P/E', 'P/B'].forEach((x) => assert(s.indexOf(x) >= 0, 'thiếu ' + x));
  assert(!/iên (lãi|lợi nhuận) gộp|NaN|undefined/.test(s)); assert(!/Xếp hạng cơ bản/.test(s));
});
test('Tìm mã: mã OTC xếp sau và đánh dấu chưa niêm yết', function () {
  const files = {}; pr.parseTable(S.secTable()).companies.forEach((c) => { files[c.symbol] = c; });
  const r = VST.prAny.find('nhóm chứng khoán', { info: { SSI: { exchange: 'hose', industry: 'Dịch vụ tài chính' } }, files: files }, 10).items;
  eq(r[r.length - 1].symbol, 'ACBS'); eq(r[r.length - 1].listed, false); assert(r.slice(0, -1).every((x) => x.listed));
});
console.log(pass + '/' + (pass + fail) + ' đạt'); process.exit(fail ? 1 : 0);
