// Kiểm thử số liệu công ty Mỹ và lịch sự kiện (js/us-fund.js, mẫu địa chỉ ở supabase/functions/vst-us/us.ts): node tests/us-fund.test.js
const assert = require('assert'), path = require('path');
require(path.join(__dirname, '..', 'js', 'us-fund.js'));
const V = globalThis.VST, F = V.usFund, S = require('./us-fund-sample.js'), tests = [], test = (n, f) => tests.push([n, f]), near = (a, b, e) => assert.ok(Math.abs(a - b) < (e || 1e-6), a + ' khác ' + b);
V.DataError = Error;

test('Đọc số và ngày của Nasdaq', () => {
  assert.deepStrictEqual(['$1,254', '($0.11)', '-$30,000', '0.85%', '--', 'N/A', '', null, 4.5].map(F.num), [1254, -0.11, -30000, 0.85, null, null, null, null, 4.5]);
  assert.strictEqual(F.day('7/28/2026'), '2026-07-28'); assert.strictEqual(F.day('N/A'), null); assert.strictEqual(F.month('Nov/2026'), '2026-11'); assert.strictEqual(F.month('Sep 2026'), '2026-09');
});
test('Báo cáo tài chính: cũ → mới, nghìn USD thành USD, đúng dòng Net Income', () => {
  const y = F.parseFin(S.fy);
  assert.deepStrictEqual(y.p, ['2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31']); assert.strictEqual(y.rev[3], 47941e6); assert.strictEqual(y.net[3], 13107e6); assert.strictEqual(y.capex[3], -2112e6);
  assert.strictEqual(F.parseFin(null), null); assert.strictEqual(F.parseFin({ incomeStatementTable: { headers: null, rows: null } }), null);
});
test('Chỉ số tự tính: P/E, biên, ROE, nợ, dòng tiền tự do', () => {
  const m = F.metrics(F.parseFin(S.fq), F.parseFin(S.fy), 404679952653);
  assert.strictEqual(m.rev, 47941e6); assert.strictEqual(m.net, 13107e6); near(m.pe, 30.875, 0.001); near(m.margin, 27.34, 0.01); near(m.roe, 13107 / 31248 * 100, 1e-6); near(m.revG, 1.87, 0.01); near(m.netG, 23.29, 0.01);
  assert.strictEqual(m.fcf, 5296e6); assert.strictEqual(m.debt, 42000e6); assert.strictEqual(m.cash, 12000e6);
});
test('Thiếu một quý thì không cộng bốn quý; lỗ thì không có P/E', () => {
  const q = F.parseFin(S.fq); q.p[0] = '2025-06-30'; assert.strictEqual(F.metrics(q, null, 1e9).pe, null); assert.strictEqual(F.metrics(q, null, 1e9).rev, null);
  const l = F.parseFin(S.fq); l.net = [-1, -1, -1, -1]; const m = F.metrics(l, null, 1e9); assert.strictEqual(m.pe, null); assert.strictEqual(m.loss, true); assert.strictEqual(m.year, null);
  assert.doesNotThrow(() => F.metrics(null, null, null));
});
test('So với dự báo và ngày báo cáo tới', () => {
  const s = F.parseSur(S.sur); assert.strictEqual(s.length, 4); near(s[0].pct, 4.598, 0.001); assert.strictEqual(s[0].q, '2026-09'); assert.deepStrictEqual(F.parseSur(null), []);
  assert.deepStrictEqual(F.parseNext(S.next), { date: '2027-02-09', eps: 0.6, n: 8 });
  assert.strictEqual(F.parseNext({ announcement: 'Earnings announcement* for X: May 12, 2027', reportText: 'the consensus EPS forecast for the quarter is $-0.12.' }).eps, -0.12); assert.strictEqual(F.parseNext({ announcement: null }), null);
});
test('Giá mục tiêu, cổ tức, bán khống', () => {
  const t = F.parseTgt(S.tgt); assert.strictEqual(t.n, 19); assert.strictEqual(t.avg, 101.41); assert.strictEqual(t.hist[1].m, '2026-12'); assert.strictEqual(F.parseTgt({ consensusOverview: null }), null);
  const d = F.parseDiv(S.div, '2026-12-26'); assert.strictEqual(d.next.ex, '2027-02-18'); assert.strictEqual(d.annual, 3.92); assert.strictEqual(F.parseDiv(S.div, '2027-03-01').next, null); assert.strictEqual(F.parseDiv(null, '2027-03-01'), null);
  const s = F.parseShort(S.short); assert.strictEqual(s[s.length - 1].d, '2026-12-15'); assert.strictEqual(s[s.length - 1].n, 73359792); assert.deepStrictEqual(F.parseShort(null), []);
});
test('Lãnh đạo mua bán: cổ phiếu thưởng không tính là mua', () => {
  const r = F.parseIns(S.ins), a = F.insSum(r, '2026-12-26', 90);
  assert.deepStrictEqual(r.rows.map((x) => x.kind), ['grant', 'plan', 'option', 'sell']); assert.strictEqual(r.rows[0].name, 'Gehring Rob L.'); assert.strictEqual(a.buyN, 0); assert.strictEqual(a.sellN, 2);
  near(a.sell, 93887 * 97.13 + 57581 * 99.4, 0.01); near(a.plan, 93887 * 97.13, 0.01); assert.strictEqual(a.cut, true); assert.strictEqual(F.insSum(r, '2026-12-26', 30).cut, false);
  assert.strictEqual(F.kindOf('Buy'), 'buy'); assert.strictEqual(F.kindOf('Disposition (Non Open Market)'), 'give'); assert.strictEqual(F.parseIns(null), null);
});
test('Lịch: xếp theo vốn hóa, bỏ cổ phiếu ưu đãi, IPO nhận ra công ty rỗng', () => {
  const e = F.parseEarn(S.earn); assert.deepStrictEqual(e.map((x) => [x.sym, x.when]), [['RPM', 'pre'], ['PENG', 'post'], ['ANGO', null]]); assert.strictEqual(e[2].eps, -0.11); assert.strictEqual(e[2].last, null);
  const x = F.parseXd(S.xd); assert.strictEqual(x.length, 1); assert.strictEqual(x[0].name, 'InterDigital, Inc.'); assert.strictEqual(x[0].pay, '2027-01-29');
  const i = F.parseIpo(S.ipo); assert.strictEqual(i.up.length, 0); assert.deepStrictEqual(i.priced.map((r) => r.spac), [true, false]); assert.strictEqual(i.filed[0].usd, null);
});
test('Tuần làm việc', () => {
  assert.deepStrictEqual(F.weekDays('2026-12-26'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']); assert.strictEqual(F.weekDays('2026-12-30')[0], '2026-12-28'); assert.strictEqual(F.weekDays('2026-12-27', -1)[0], '2026-12-21');
  assert.strictEqual(F.usToday(Date.UTC(2026, 11, 27, 2)), '2026-12-26');
});
test('Nguồn: một lượt gọi cho cả mã, giữ lại trong trang, phân biệt lỗi với không có', async () => {
  const calls = [], us = { _edge: async (q) => { calls.push(q); const r = {}; ['fq', 'fy', 'sur', 'next', 'tgt', 'div', 'ins'].forEach((k) => { r[k + '|KO'] = S[k]; }); r['short|KO'] = null; if (/d=/.test(q)) return { r: { 'earn|2027-01-05': S.earn, 'earn|2027-01-01': null }, miss: ['earn|2027-01-04'] }; return { r: r, miss: [] }; } };
  const s = new V.UsFundSource({ us: us }), a = await s.company('ko'); await s.company('KO');
  assert.strictEqual(calls.length, 1); assert.ok(/^src=nq&k=fq,fy,sur,next,tgt,div,short,ins&s=KO$/.test(calls[0])); assert.strictEqual(a.tgt.n, 19); assert.deepStrictEqual(a.short, []); assert.deepStrictEqual(a.miss, []);
  const d = await s.days('earn', ['2027-01-01', '2027-01-04', '2027-01-05']); assert.deepStrictEqual(d.map((x) => x.rows && x.rows.length), [0, null, 3]);
  await assert.rejects(new V.UsFundSource({ us: { _edge: async () => { throw new Error('http'); } } }).company('KO'), /Chưa tải được/);
});
test('Hàm trung gian: chỉ nhận đúng mẫu địa chỉ', async () => {
  const U = await import('../supabase/functions/vst-us/us.ts'), n = (k, a) => U.nasdaqInfo(k, Object.assign({ s: '', d: '', m: '' }, a));
  assert.deepStrictEqual(n('tgt,fq', { s: 'brk.b' }).map((x) => x.url), ['https://api.nasdaq.com/api/analyst/BRK%2FB/targetprice', 'https://api.nasdaq.com/api/company/BRK%2FB/financials?frequency=2']);
  assert.strictEqual(n('earn,xd', { d: '2027-01-04,2027-01-05' }).length, 4); assert.strictEqual(n('ipo', { m: '2027-01' })[0].key, 'ipo|2027-01'); assert.strictEqual(n(F.COMPANY.join(','), { s: 'AAPL' }).length, 8);
  [['tgt', { s: '../x' }], ['tgt', { s: 'AAPL?x=1' }], ['toString', { s: 'AAPL' }], ['earn', { d: '2027-13-01' }], ['earn', { d: '' }], ['earn', { d: Array(8).fill('2027-01-04').join(',') }], ['ipo', { m: '2027' }], ['tgt,tgt', { s: 'AAPL' }], ['', { s: 'AAPL' }]].forEach((x) => assert.strictEqual(n(x[0], x[1]), null, JSON.stringify(x)));
});

(async () => { for (const [n, f] of tests) { try { await f(); console.log('✓ ' + n); } catch (e) { console.error('✗ ' + n + '\n' + e.stack); process.exitCode = 1; } } })();
