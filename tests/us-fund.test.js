// Kiểm thử số liệu công ty Mỹ từ hồ sơ SEC (js/us-fund.js; phần đọc ở supabase/functions/vst-us/us.ts): node tests/us-fund.test.js
const assert = require('assert'), path = require('path');
require(path.join(__dirname, '..', 'js', 'us-fund.js'));
const V = globalThis.VST, F = V.usFund, S = require('./us-fund-sample.js'), tests = [], test = (n, f) => tests.push([n, f]), near = (a, b, e) => assert.ok(Math.abs(a - b) < (e || 1e-6), a + ' khác ' + b);
V.DataError = Error;
const U = () => import('../supabase/functions/vst-us/us.ts');

test('Quý 4 = cả năm trừ 9 tháng; quý chỉ ghi lũy kế thì lấy hiệu', () => {
  const q = F.quarters(S['fin|KO'].f.rev); assert.strictEqual(q['2025-12-31'], Math.round(13 * 1.2e9)); assert.strictEqual(q['2026-06-30'], 14.3e9);
  assert.strictEqual(F.quarters(S['fin|KO'].f.ocf)['2025-06-30'], Math.round(11 * 1.2e9 * 0.25)); assert.deepStrictEqual(F.quarters([['2025-01-01', '2025-09-30', 5]]), {}); assert.deepStrictEqual(F.quarters(null), {});
});
test('Năm tài chính lệch: quý 12 và 16 tuần (kiểu Costco)', () => {
  const r = [['2025-09-01', '2025-11-23', 60], ['2025-09-01', '2026-02-15', 122], ['2025-09-01', '2026-05-10', 184], ['2025-09-01', '2026-08-30', 270]], q = F.quarters(r);
  assert.deepStrictEqual(q, { '2025-11-23': 60, '2026-02-15': 62, '2026-05-10': 62, '2026-08-30': 86 }); assert.deepStrictEqual(F.years(r), { '2026-08-30': 270 });
});
test('Số quý ghi sẵn thắng số trừ ra', () => assert.strictEqual(F.quarters([['2025-01-01', '2025-03-31', 10], ['2025-01-01', '2025-06-30', 25], ['2025-04-01', '2025-06-30', 14]])['2025-06-30'], 14));
test('Kết quả kinh doanh và chỉ số', () => {
  const f = F.parseFin(S['fin|KO']), m = F.metrics(f, 3e11); assert.strictEqual(f.q.p.length, 8); assert.strictEqual(f.q.p[7], '2026-09-30'); assert.deepStrictEqual(f.y.p, ['2023-12-31', '2024-12-31', '2025-12-31']);
  const rev = (13 * 1.2 + (10 + 11 + 12) * 1.3) * 1e9; near(m.rev, rev, 1); near(m.net, rev * 0.2, 2); near(m.pe, 3e11 / (rev * 0.2), 1e-6); near(m.revQ, (1.3 / 1.2 - 1) * 100, 1e-6); near(m.revG, (1.2 / 1.1 - 1) * 100, 1e-6);
  near(m.fcf, 46 * 1.2e9 * 0.2, 2); assert.strictEqual(m.cash, 12e9); assert.strictEqual(m.withInv, true); assert.strictEqual(m.debt, 35e9);
});
test('Thiếu một quý thì không cộng bốn quý; lỗ thì không có P/E; không có gì thì null', () => {
  const d = JSON.parse(JSON.stringify(S['fin|KO'])); ['rev', 'net'].forEach((k) => { d.f[k] = d.f[k].filter((r) => r[1] !== '2026-06-30'); }); const m = F.metrics(F.parseFin(d), 1e11); assert.strictEqual(m.rev, null); assert.strictEqual(m.pe, null);
  const l = F.parseFin(S['fin|KO']); l.q.net = l.q.net.map(() => -1); const x = F.metrics(l, 1e11); assert.strictEqual(x.pe, null); assert.strictEqual(x.loss, true);
  assert.strictEqual(F.parseFin({ none: true }), null); assert.doesNotThrow(() => F.metrics(null, null));
});
test('Vốn hóa ước tính: nhiều loại cổ phiếu, mã có đuôi', () => {
  const f = F.parseFin(S['fin|KO']); assert.strictEqual(F.capOf(f, 70, 'KO'), 70 * 4.3e9); assert.strictEqual(F.capOf(f, 70, 'BRK.B'), null); assert.strictEqual(F.capOf(f, null, 'KO'), null);
  assert.strictEqual(F.capOf(Object.assign({}, f, { shares: ['2026-10-01', 1e9] }), 70, 'GOOGL'), 70 * 4.32e9); assert.strictEqual(F.capOf(Object.assign({}, f, { shares: null }), 70, 'KO'), 70 * 4.32e9);
});
test('Lãnh đạo mua bán: chỉ P và S vào tổng, gộp lần khớp, bỏ dòng hai quỹ cùng khai', () => {
  const r = F.parseIns(S['ins|KO']), a = F.insSum(r, '2026-12-26', 90), y = F.insSum(r, '2026-12-26', 365);
  assert.strictEqual(r.rows.length, 6); assert.strictEqual(r.rows[0].kind, 'plan'); assert.strictEqual(r.rows[0].n, 4000); near(r.rows[0].px, 70.75); assert.strictEqual(r.rows.filter((x) => x.date === '2026-10-20').length, 1);
  assert.strictEqual(r.rows[2].name, "O'Neil Sam"); assert.strictEqual(a.buy, 34750); near(a.sell, 283000 + 61200); near(a.plan, 283000); assert.strictEqual(a.cut, false); assert.strictEqual(y.cut, true); assert.strictEqual(r.rows.find((x) => x.kind === 'grant').usd, null);
  assert.strictEqual(F.parseIns({ rows: [] }), null); assert.strictEqual(F.parseIns(null), null);
});
test('Nguồn: giữ lại trên máy, lỗi thì dùng bản cũ, chưa bật thì nói rõ', async () => {
  let n = 0; const mem = {}, kv = { get: async (k) => mem[k], set: async (k, v) => { mem[k] = v; } }, us = { _edge: async (q) => { n++; const p = new URLSearchParams(q); assert.strictEqual(p.get('src'), 'sec'); return S[p.get('k') + '|' + p.get('s')]; } };
  const a = new V.UsFundSource({ us: us, kv: kv }); assert.strictEqual((await a.fin('ko')).fin.q.p.length, 8); await a.fin('KO'); await new V.UsFundSource({ us: us, kv: kv }).fin('KO'); assert.strictEqual(n, 1); assert.strictEqual((await a.ins('KO')).ins.rows.length, 6);
  mem['us.sec.v1.fin.KO'].at = 1; const bad = (st) => ({ _edge: async () => { throw Object.assign(new Error('http'), { status: st }); } }); assert.ok((await new V.UsFundSource({ us: bad(502), kv: kv }).fin('KO')).fin);
  await assert.rejects(new V.UsFundSource({ us: bad(503) }).fin('T'), /chưa được bật/); await assert.rejects(new V.UsFundSource({ us: bad(502) }).fin('T'), /Chưa tải được/);
});
test('Máy chủ: mã, danh bạ, rút gọn hồ sơ', async () => {
  const u = await U(); assert.strictEqual(u.secSymbol('brk.b'), 'BRK-B'); ['^GSPC', '../X', 'ES=F', '', 'A?B'].forEach((x) => assert.strictEqual(u.secSymbol(x), null));
  assert.strictEqual(u.parseTickers({ 0: { cik_str: 21344, ticker: 'KO', title: 'x' } }).get('KO'), '0000021344');
  const row = (start, end, val, filed, form) => ({ start, end, val, filed, form: form || '10-Q' }), un = (l) => ({ units: { USD: l } });
  const j = { cik: 1, entityName: 'X', facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-04-20', val: 5 }, { end: '2026-07-20', val: 6 }] } } }, 'us-gaap': {
    SalesRevenueNet: un([row('2023-01-01', '2023-03-31', 1, '2023-05-01')]), RevenueFromContractWithCustomerExcludingAssessedTax: un([row('2026-01-01', '2026-03-31', 7, '2026-05-01'), row('2026-01-01', '2026-03-31', 8, '2026-08-01')]), NetIncomeLoss: un([row('2026-01-01', '2026-03-31', 2, '2026-05-01'), row('2015-01-01', '2015-03-31', 9, '2015-05-01')]) } } };
  const f = u.parseFacts(j, '2021-01-01'); assert.deepStrictEqual(f.f.rev, [['2023-01-01', '2023-03-31', 1], ['2026-01-01', '2026-03-31', 8]]); assert.strictEqual(f.f.net.length, 1); assert.deepStrictEqual(f.shares, ['2026-07-20', 6]); assert.strictEqual(f.filed, '2026-08-01');
  assert.strictEqual(u.parseFacts({ facts: { 'ifrs-full': {} } }, '2021-01-01'), null);
});
test('Máy chủ: số làm tròn ở hồ sơ sau không đè số chi tiết; kỳ khuyết bù từ dòng khớp', async () => {
  const u = await U(), row = (start, end, val, filed) => ({ start, end, val, filed, form: '10-K' }), un = (l) => ({ units: { USD: l } }), Y = (y, v, f) => row(y + '-01-01', y + '-12-31', v, f);
  const mk = (net, a, b) => u.parseFacts({ cik: 1, facts: { 'us-gaap': Object.assign({ NetIncomeLoss: un(net) }, a && { Revenues: un(a) }, b && { RevenueFromContractWithCustomerExcludingAssessedTax: un(b) }) } }, '2021-01-01').f;
  assert.deepStrictEqual(mk([Y(2024, 58471e6, '2025-02-14'), Y(2024, 58500e6, '2026-02-13')]).net, [['2024-01-01', '2024-12-31', 58471e6]]); // JPMorgan
  assert.strictEqual(mk([Y(2024, 58500e6, '2025-02-14'), Y(2024, 58471e6, '2025-02-14')]).net[0][2], 58471e6); assert.strictEqual(mk([Y(2024, 90795e6, '2025-02-14'), Y(2024, 89937e6, '2026-02-13')]).net[0][2], 89937e6);
  const main = [Y(2021, 257637e6, '2022-02-01'), Y(2023, 307394e6, '2024-02-01')], net = [Y(2023, 1e9, '2024-02-01')]; // Alphabet khuyết 2022
  assert.strictEqual(mk(net, main, [Y(2021, 257637e6, '2022-02-01'), Y(2022, 282836e6, '2023-02-01')]).rev.length, 3); assert.strictEqual(mk(net, main, [Y(2021, 200e9, '2022-02-01'), Y(2022, 210e9, '2023-02-01')]).rev.length, 2);
});
test('Tặng vào quỹ của mình và chuyển loại cổ phiếu ghi hai chiều: không cộng đôi', () => {
  const r = F.parseIns({ rows: [['A', '', 'o', '2026-12-12', 'G', 600, null, 'D', false], ['A', '', 'o', '2026-12-12', 'G', 600, null, 'A', false], ['A', '', 'o', '2026-12-12', 'C', 50, null, 'A', false], ['A', '', 'o', '2026-12-12', 'A', 1, null, 'A', false], ['A', '', 'o', '2026-12-12', 'A', 2, null, 'A', false]], from: '2026-12-12', total: 1, read: 1 }), n = (k) => r.rows.find((x) => x.kind === k).n;
  assert.strictEqual(n('gift'), 600); assert.strictEqual(n('swap'), 50); assert.strictEqual(n('grant'), 3);
});
test('Máy chủ: danh sách và nội dung Form 4', async () => {
  const u = await U(), l = u.form4List({ cik: '0000021344', filings: { recent: { form: ['4', '8-K', '4', '4', '4/A'], filingDate: ['2026-12-11', '2026-12-10', '2026-12-01', '2024-01-01', '2026-11-01'], accessionNumber: ['0000021344-26-000190', 'x', '0000021344-26-000179', '0000021344-24-000001', '0000021344-26-000100'], primaryDocument: ['xslF345X06/wk-form4_1.xml', 'a.htm', 'xslF345X05/f.xml', 'f.xml', 'f.xml'] } } }, '2025-12-26', 1);
  assert.strictEqual(l.total, 2); assert.deepStrictEqual(l.list, [{ id: '0000021344-26-000190', date: '2026-12-11', url: 'https://www.sec.gov/Archives/edgar/data/21344/000002134426000190/wk-form4_1.xml' }]);
  const t = (d, c, n, p, a) => '<nonDerivativeTransaction><securityTitle><value>Common</value></securityTitle><transactionDate><value>' + d + '</value></transactionDate><transactionCoding><transactionFormType>4</transactionFormType><transactionCode>' + c + '</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>' + n + '</value></transactionShares><transactionPricePerShare>' + p + '</transactionPricePerShare><transactionAcquiredDisposedCode><value>' + a + '</value></transactionAcquiredDisposedCode></transactionAmounts></nonDerivativeTransaction>';
  const x = '<ownershipDocument><issuer><issuerCik>0000021344</issuerCik></issuer><aff10b5One>1</aff10b5One><reportingOwner><reportingOwnerId><rptOwnerName>DOE &amp; CO</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><isDirector>true</isDirector><isOfficer>1</isOfficer><officerTitle>EVP</officerTitle></reportingOwnerRelationship></reportingOwner><nonDerivativeTable>' + t('2026-12-09', 'S', '1000', '<value>70.5</value>', 'D') + t('2026-12-09', 'A', '20.5', '<footnoteId id="F1"/>', 'A') + '</nonDerivativeTable><derivativeTable><derivativeTransaction><transactionCode>M</transactionCode></derivativeTransaction></derivativeTable></ownershipDocument>';
  assert.deepStrictEqual(u.parseForm4(x, '0000021344'), [['DOE & CO', 'EVP', 'o', '2026-12-09', 'S', 1000, 70.5, 'D', true], ['DOE & CO', 'EVP', 'o', '2026-12-09', 'A', 20.5, null, 'A', true]]); assert.deepStrictEqual(u.parseForm4('<html>', '0000021344'), []); assert.deepStrictEqual(u.parseForm4(x, '0001067983'), []);
});
test('Máy chủ: số cổ phiếu mọi công ty từ SEC frames', async () => {
  const u = await U(); assert.deepStrictEqual(u.lastQuarters(Date.UTC(2026, 1, 3), 3), ['CY2026Q1', 'CY2025Q4', 'CY2025Q3']);
  const m = u.latestFrame([{ data: [{ cik: 1, end: '2026-09-30', val: 5 }, { cik: 2, end: '2026-06-30', val: 0 }] }, null, { data: [{ cik: 1, end: '2026-06-30', val: 9 }] }]); assert.deepStrictEqual([...m], [[1, 5]]);
  assert.strictEqual(u.pickShares(100, 104), 100); assert.strictEqual(u.pickShares(100, 200), 200, 'trang bìa chỉ ghi một loại'); assert.strictEqual(u.pickShares(5e7, 5e4), 5e7, 'bình quân ghi theo nghìn'); assert.strictEqual(u.pickShares(undefined, 7), 7); assert.strictEqual(u.pickShares(), null);
  const t = u.sharesTable(new Map([['KO', '0000000001'], ['BRK-B', '0000000002'], ['X', '3'], ['TINY', '4']]), new Map([[1, 4.3e9], [4, 5e4]]), new Map([[1, 4.31e9], [2, 1.44e6]])); assert.deepStrictEqual(t, { KO: 4300000, 'BRK-B': 2160000 });
});
test('Địa chỉ liên hệ không nằm trong mã nguồn; chưa có thì không gọi SEC', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'vst-us', 'index.ts'), 'utf8'); assert.ok(!/[\w.]+@(gmail|yahoo|outlook)\./i.test(src)); assert.ok(/if \(!contact\) throw new Error\('not_configured'\)/.test(src));
});

(async () => { for (const [n, f] of tests) { try { await f(); console.log('✓ ' + n); } catch (e) { console.error('✗ ' + n + '\n' + e.stack); process.exitCode = 1; } } })();
