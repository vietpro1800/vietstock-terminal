// Kiểm thử js/warrants.js, js/warrants-data.js, js/futures.js: node tests/warrants.test.js
global.window = global;
require('../js/market-clock.js'); require('../js/warrants-data.js'); require('../js/warrants.js'); require('../js/futures.js');
const W = VST.warrants, F = VST.futures;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('✗ ' + name + '\n   ' + e.message); } }
function eq(a, b, m) { if (a !== b) throw new Error((m || '') + ' nhận ' + JSON.stringify(a) + ', cần ' + JSON.stringify(b)); }
function near(a, b, tol, m) { if (!(Math.abs(a - b) <= tol)) throw new Error((m || '') + ' nhận ' + a + ', cần ' + b + ' ± ' + tol); }
const NOW = Date.UTC(2026, 11, 22, 17); // 0:00 23/12/2026 giờ VN

test('phân phối chuẩn tích lũy', function () {
  near(W.cdf(0), 0.5, 1e-12); near(W.cdf(1.96), 0.9750021048517795, 1e-12); near(W.cdf(-1.2815515655446004), 0.1, 1e-12); near(W.cdf(8), 1, 1e-12);
});
test('Black-Scholes khớp ví dụ sách Hull (S=42, K=40, r=10%, σ=20%, T=0,5)', function () {
  const c = W.bs({ S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 }), p = W.bs({ S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2, type: 'P' });
  near(c.price, 4.759422, 1e-5); near(p.price, 0.808600, 1e-5);
  near(c.price - p.price, 42 - 40 * Math.exp(-0.05), 1e-9, 'ngang giá mua bán');
  // Hull, ví dụ hệ số nhạy: S=49, K=50, r=5%, σ=20%, T=0,3846
  const g = W.bs({ S: 49, K: 50, T: 0.3846, r: 0.05, sigma: 0.2 });
  near(g.delta, 0.522, 0.001); near(g.gamma, 0.066, 0.001); near(g.theta * 365, -4.31, 0.01); near(g.vega * 100, 12.1, 0.1); near(g.rho * 100, 8.91, 0.01);
});
test('hệ số nhạy khớp sai phân số', function () {
  const o = { S: 21000, K: 23000, T: 0.3, r: 0.045, sigma: 0.32 }, h = 1;
  const f = (x) => W.bs(Object.assign({}, o, x)).price, g = W.bs(o);
  near(g.delta, (f({ S: o.S + h }) - f({ S: o.S - h })) / 2 / h, 1e-6); near(g.gamma, (f({ S: o.S + h }) - 2 * f({}) + f({ S: o.S - h })) / h / h, 1e-6);
  near(g.vega, (f({ sigma: 0.325 }) - f({ sigma: 0.315 })), 0.01); near(g.theta, f({ T: o.T - 0.5 / 365 }) - f({ T: o.T + 0.5 / 365 }), 0.01);
});
test('biến động ngụ ý trả lại đúng biến động đầu vào', function () {
  [0.15, 0.35, 0.8, 1.6].forEach(function (v) {
    const pr = W.bs({ S: 20000, K: 22000, T: 0.4, r: 0.045, sigma: v }).price / 2;
    near(W.impliedVol({ price: pr, ratio: 2, S: 20000, K: 22000, T: 0.4, r: 0.045 }), v, 1e-5);
  });
  eq(W.impliedVol({ price: 1000, ratio: 2, S: 25000, K: 22000, T: 0.4, r: 0.045 }), null, 'thấp hơn giá trị nội tại');
  eq(W.impliedVol({ price: 100, ratio: 2, S: 25000, K: 22000, T: 0, r: 0.045 }), null);
});
test('biến động lịch sử', function () {
  const c = [100]; for (let i = 0; i < 60; i++) c.push(c[i] * Math.exp(i % 2 ? 0.02 : -0.02));
  near(W.histVol(c, 60), 0.02 * Math.sqrt(60 / 59) * Math.sqrt(250), 1e-9);
  eq(W.histVol([1, 2, 3], 20), null, 'thiếu phiên');
});
test('bảng điều khoản nền: 510 mã, đúng dạng', function () {
  const T = W.parseTerms(VST.warrantTerms.text), k = Object.keys(T);
  eq(k.length, 510);
  k.forEach(function (s) {
    const t = T[s];
    if (!(t.first < t.last && t.last < t.maturity)) throw new Error(s + ' sai thứ tự ngày');
    if (!W.ISSUERS[t.issuer]) throw new Error(s + ' TCPH lạ ' + t.issuer);
    if (!(t.ratio >= 1 && t.ratio <= 25) || !(t.strike > 5000 && t.strike < 400000)) throw new Error(s + ' số lạ');
  });
  eq(T.CACB2607.strike, 21384); eq(T.CACB2607.ratio, 1.7245); eq(T.CACB2607.last, '2027-02-02'); eq(T.CACB2607.issuer, 'SSV');
  eq(T.CVIC2613.under, 'VIC'); eq(T.CVIC2613.maturity, '2027-02-11');
});
const T0 = { sym: 'CHPG2640', under: 'HPG', issuer: 'SSI', type: 'C', strike: 21000, ratio: 2, maturity: '2027-04-05', last: '2027-04-01', first: '2026-09-29' };
test('phân tích một CW', function () {
  const r = W.analyze(T0, { price: 350, S: 19890, sigma: 0.3, r: 0.045, now: NOW });
  eq(r.days, 103); eq(r.tradeDays, 99); eq(r.breakeven, 21700); near(r.toBreakeven, 21700 / 19890 - 1, 1e-12);
  eq(r.state, 'otm'); eq(r.intrinsic, 0); eq(r.timeValue, 350); near(r.gearing, 19890 / 700, 1e-9); near(r.effLev, r.gearing * r.delta, 1e-9);
  if (!(r.iv > 0.1 && r.iv < 0.6)) throw new Error('IV ' + r.iv);
  near(r.diff, 350 / r.theo - 1, 1e-12); if (!(r.thetaDay < 0)) throw new Error('theta phải âm'); if (!(r.probBe < r.probItm)) throw new Error('xác suất hòa vốn < xác suất trong giá');
});
test('trạng thái trong / ngang / ngoài giá, hết hạn, thiếu giá', function () {
  const s = (S) => W.analyze(T0, { price: 100, S: S, sigma: 0.3, r: 0.045, now: NOW }).state;
  eq(s(23000), 'itm'); eq(s(21100), 'atm'); eq(s(19000), 'otm');
  const x = W.analyze(T0, { S: 23000, sigma: 0.3, r: 0.045, now: NOW }); eq(x.price, null); eq(x.breakeven, undefined); eq(x.intrinsic, 1000);
  eq(W.analyze(T0, { price: 100, S: 23000, sigma: 0.3, now: Date.UTC(2027, 3, 3) }).expired, true);
  const w = W.analyze(T0, { price: 10, S: 15000, sigma: 0.3, r: 0.045, now: NOW }); eq(w.ivWeak, true);
});
test('lãi lỗ khi đáo hạn và bảng kịch bản', function () {
  const p = W.payoff(T0, 350, 19890, 0.3, 20);
  near(p.find((x) => x.S === 21700).pnl, 0, 1e-12, 'hòa vốn'); eq(p.find((x) => x.S === 21000).value, 0); eq(p[0].pnl, -1);
  const g = W.scenario(T0, { S: 19890, buy: 350, sigma: 0.3, r: 0.045, now: NOW, moves: [-0.1, 0, 0.1], days: [0, 30, 200] });
  if (!(g[2][0].price > g[1][0].price && g[1][0].price > g[1][1].price)) throw new Error('giá phải tăng theo cơ sở, giảm theo thời gian');
  near(g[2][2].price, Math.max(0, 19890 * 1.1 - 21000) / 2, 1e-6, 'sau đáo hạn = giá trị nội tại');
});
test('đọc JSON bảng giá SSI, sửa tên TCPH ghi nhầm', function () {
  const j = { data: { coveredWarrantData: [
    { stockSymbol: 'CACB2622', underlyingSymbol: 'ACB', issuerName: 'SSI', exercisePrice: 21000, exerciseRatio: '2:1', maturityDate: '11/02/2027', lastTradingDate: '20270202', firstTradingDate: '20260929', tradingDate: '20261222', matchedPrice: 140, refPrice: 140, nmTotalTradedQty: 260400, nmTotalTradedValue: 35108000, coveredWarrantType: 'C' },
    { stockSymbol: 'CHPG2661', underlyingSymbol: 'HPG', issuerName: '1', companyNameVi: 'Chứng quyền HPG.7M.1.TCBS.03', exercisePrice: 21000, exerciseRatio: '3.5557:1', maturityDate: '11/02/2027', lastTradingDate: '20270202' }] } };
  const r = W.parsePaste('rác ở đầu ' + JSON.stringify(j));
  eq(r.count, 2); eq(r.date, '2026-12-22'); eq(r.terms.CACB2622.last, '2027-02-02'); eq(r.quotes.CACB2622.price, 140); eq(r.terms.CHPG2661.issuer, 'TCBS'); eq(r.terms.CHPG2661.ratio, 3.5557);
  if (!W.parsePaste(JSON.stringify(j).slice(0, 200)).error) throw new Error('cắt giữa chừng phải báo lỗi');
});
test('đọc bảng dán từ Excel', function () {
  const r = W.parsePaste('Mã CW\tTCPH\tGiá thực hiện\tTỷ lệ chuyển đổi\tNgày đáo hạn\nCHPG2640\tSSI\t21.000\t2:1\t05/04/2027\nCFPT2633\tSSI\t61,335\t3,5557:1\t11/02/2027');
  eq(r.count, 2); eq(r.terms.CHPG2640.strike, 21000); eq(r.terms.CFPT2633.strike, 61335); eq(r.terms.CFPT2633.ratio, 3.5557); eq(r.terms.CHPG2640.maturity, '2027-04-05');
  const n = W.parsePaste('CHPG2640\t21,5\t2\t2027-04-05'); eq(n.terms.CHPG2640.strike, 21500, 'nghìn đồng, không tiêu đề');
  if (!W.parsePaste('xin chào').error) throw new Error('phải báo lỗi');
});
test('ghép bản cập nhật lên bản nền', function () {
  const m = W.mergeTerms({ CHPG2640: T0 }, { CHPG2640: { sym: 'CHPG2640', under: 'HPG', issuer: '—', type: 'C', strike: 19000, ratio: 1.8, maturity: '2027-04-05', last: '2027-04-05' } });
  eq(m.CHPG2640.strike, 19000); eq(m.CHPG2640.issuer, 'SSI'); eq(m.CHPG2640.last, '2027-04-01', 'giữ ngày GD cuối cũ');
});
test('danh sách VNDirect', function () {
  const a = W.parseVndList({ data: [{ code: 'CHPG2541', companyName: 'Chứng quyền mua HPG kỳ hạn 15 tháng của KAFI', listedDate: '2025-11-06', delistedDate: '2027-01-14' }, { code: 'HPG' }] });
  eq(a.length, 1); eq(a[0].issuer, 'KAFI'); eq(a[0].months, 15); eq(a[0].under, 'HPG');
});
const mk = (o) => Object.assign({ sym: 'CAAA2601', under: 'AAA', issuer: 'SSI', price: 500, days: 90, tradeDays: 86, last: '2027-03-19', value: 1e8, vol: 1000, chg: 0.01, state: 'otm', effLev: 5, toBreakeven: 0.05, diff: 0, iv: 0.4, moneyness: 0 }, o);
test('lọc, sắp xếp, mẫu lọc', function () {
  const rows = [mk({}), mk({ sym: 'CAAA2602', effLev: 9, delta: 0.5, days: 20, tradeDays: 16 }), mk({ sym: 'CBBB2601', under: 'BBB', effLev: null, state: 'itm', days: 200 })];
  eq(W.filter(rows, { f: { effMin: 6 } }).length, 1); eq(W.filter(rows, { q: 'bbb' }).length, 1); eq(W.filter(rows, { state: 'itm', f: { daysMin: 120 } }).length, 1); eq(W.filter(rows, { f: { effMin: '' } }).length, 3);
  eq(W.sortRows(rows, 'effLev', 'desc').map((r) => r.sym).join(), 'CAAA2602,CAAA2601,CBBB2601', 'ô trống xếp cuối'); eq(W.sortRows(rows, 'effLev', 'asc')[2].sym, 'CBBB2601');
  W.PRESETS.forEach((p) => Object.keys(p.f).forEach((k) => { if (!W.FILTERS[k]) throw new Error(p.id + ': ' + k); }));
});
test('tổng hợp, gộp nhóm, lịch đáo hạn, CSV', function () {
  const rows = [mk({}), mk({ sym: 'CAAA2602', chg: -0.02, value: 3e8, days: 10, tradeDays: 6, last: '2026-12-29' }), mk({ sym: 'CBBB2601', under: 'BBB', issuer: 'KIS', chg: 0, price: 10, ivWeak: true }), mk({ sym: 'CBBB2501', expired: true, value: 9e9 })];
  const s = W.summary(rows); eq(s.total, 3); eq(s.value, 5e8); eq([s.up, s.down, s.flat, s.soon, s.floor10].join(), '1,1,1,1,1');
  const g = W.byGroup(rows, 'under'); eq(g[0].key, 'AAA'); near(g[0].share, 0.8, 1e-12); eq(W.byGroup(rows, 'issuer').length, 2);
  const e = W.expiries(rows, 30); eq(e.length, 1); eq(e[0].items[0].sym, 'CAAA2602');
  const csv = W.toCsv(rows).split('\r\n'); eq(csv.length, 5); eq(csv[0].charCodeAt(0), 0xfeff); eq(csv[0].split(',').length, csv[1].split(',').length);
});
test('nhận xét tự động', function () {
  const n = W.notes(mk({ days: 6, tradeDays: 3, price: 10, ivWeak: true, toBreakeven: 0.3, value: 1e6 })); eq(n.filter((x) => x.kind === 'bad').length, 3);
  eq(W.notes(mk({ expired: true })).length, 1);
});
test('lịch sử biến động ngụ ý', function () {
  const t = Date.UTC(2026, 11, 21) / 1000, S = 20000, p = W.bs({ S: S, K: 21000, T: 105 / 365, r: 0.045, sigma: 0.35 }).price / 2;
  const h = W.ivHistory(T0, [{ time: t, close: Math.round(p / 10) / 100, volume: 5 }], [{ time: t, close: 20 }], 0.045);
  eq(h[0].S, S); near(h[0].iv, 0.35, 0.01);
});

// ---------- HĐTL ----------
test('ngày đáo hạn thứ Năm tuần thứ ba (khớp SSI: 21/01, 18/02, 18/03, 17/06/2027)', function () {
  eq(F.iso(F.lastTradingDay(2027, 1)), '2027-01-21'); eq(F.iso(F.lastTradingDay(2027, 3)), '2027-03-18'); eq(F.iso(F.lastTradingDay(2027, 6)), '2027-06-17'); eq(F.iso(F.lastTradingDay(2026, 12)), '2026-12-17');
  eq(F.iso(F.lastTradingDay(2027, 2)), '2027-02-18');
});
test('4 hợp đồng đang niêm yết và mã KRX', function () {
  const c = F.contracts(NOW);
  eq(c.map((x) => x.code).join(), '41I1H1000,41I1H2000,41I1H3000,41I1H6000'); eq(c.map((x) => x.name).join(), 'VN30F2701,VN30F2702,VN30F2703,VN30F2706'); eq(c[0].days, 29);
  eq(F.contracts(Date.UTC(2026, 11, 17, 7))[0].name, 'VN30F2612', '14:00 ngày đáo hạn còn giao dịch'); eq(F.contracts(Date.UTC(2026, 11, 17, 8))[0].name, 'VN30F2701');
  eq(F.contracts(Date.UTC(2027, 1, 1)).map((x) => x.name).join(), 'VN30F2702,VN30F2703,VN30F2706,VN30F2709');
  eq(F.code(2026, 12), '41I1GC000');
  if (!(F.sessionsLeft('2026-12-25', NOW) === 3)) throw new Error('số phiên ' + F.sessionsLeft('2026-12-25', NOW));
});
test('basis theo phiên và thống kê', function () {
  const t = (i) => Date.UTC(2026, 10, 2 + i) / 1000, fb = [], sb = [];
  for (let i = 0; i < 20; i++) { fb.push({ time: t(i), close: 1700 + i, volume: 1 }); sb.push({ time: t(i), close: 1702 }); }
  const s = F.basisSeries(fb, sb, true); eq(s.length, 20); eq(s[0].basis, -2); eq(s[19].basis, 17);
  const st = F.basisStats(s); near(st.mean, 7.5, 1e-9); eq(st.rank, 1); eq(F.basisStats(s.slice(0, 3)), null);
  near(F.fairValue(1700, 0.045, 0.015, 365), 1700 * Math.exp(0.03), 1e-9);
});
test('máy tính lãi lỗ hợp đồng', function () {
  const o = { side: 'long', entry: 1700, exit: 1710, qty: 2, mult: 100000, margin: 0.2, fee: 20000, taxRate: 0.001, call: 0.7 };
  const r = F.trade(o); eq(r.gross, 2000000); eq(r.fees, 80000); near(r.tax, (1700 + 1710) * 2 * 100000 * 0.1 * 0.001, 1e-6); eq(r.deposit, 68000000); near(r.net, r.gross - r.fees - r.tax, 1e-6);
  const z = F.trade(Object.assign({}, o, { exit: r.be })); near(z.net, 0, 200, 'hòa vốn'); near(r.call, 1700 - 0.3 * 0.2 * 1700, 1e-9);
  const s = F.trade(Object.assign({}, o, { side: 'short' })); eq(s.gross, -2000000); if (!(s.be < 1700 && s.call > 1700)) throw new Error('chiều bán');
});
test('số hợp đồng và phòng hộ', function () {
  const s = F.sizing({ capital: 200e6, price: 1700, margin: 0.2, use: 0.7, risk: 0.02, stop: 1690, mult: 100000, fee: 20000 });
  eq(s.byMargin, 4); eq(s.byRisk, 3); eq(s.n, 3);
  const h = F.hedge({ value: 1e9, beta: 1.2, target: 0, price: 1700, mult: 100000, margin: 0.2 }); eq(h.n, 7); near(h.betaAfter, 1.2 - 7 * 170e6 / 1e9, 1e-9); near(h.drop(-0.05).stocks, -60e6, 1e-3);
});
test('đọc bảng giá phái sinh SSI', function () {
  const r = F.parseSsi('{"data":[{"stockSymbol":"41I1H1000","openInterest":31908,"tradingDate":"20261222","matchedPrice":1705,"vn30Value":1712.07},{"stockSymbol":"41B5H3000"}]}');
  eq(r.contracts.length, 1); eq(r.contracts[0].oi, 31908); eq(r.date, '2026-12-22'); eq(F.parseSsi('x'), null);
});
test('ngày đáo hạn trong quá khứ và lưu khối lượng mở', function () {
  const bars = []; let p = 1700;
  for (let t = Date.UTC(2026, 0, 5); t <= Date.UTC(2026, 11, 22); t += 86400000) { const d = new Date(t), wd = d.getUTCDay(); if (!wd || wd === 6) continue; const x = wd === 4 && d.getUTCDate() >= 15 && d.getUTCDate() <= 21; p *= x ? 1.02 : 1; bars.push({ time: t / 1000, open: p, high: p * 1.005, low: p * 0.995, close: p, volume: 1 }); }
  const s = F.expiryStudy(bars, 36); if (!(s.list.length >= 10 && s.list.length <= 12)) throw new Error('số kỳ ' + s.list.length); near(s.avg.up, 1, 0.2); if (!(s.avg.abs > s.normal.abs * 5)) throw new Error('so ngày thường');
  eq(F.expiryStudy(bars.slice(0, 10)), null);
  const h = F.addOi({ '2026-12-21': { a: 1 } }, { date: '2026-12-22', contracts: [{ code: 'b', oi: 5 }, { code: 'c', oi: null }] }); eq(h['2026-12-22'].b, 5); eq(Object.keys(h).length, 2); eq('c' in h['2026-12-22'], false);
});
test('chọn chứng quyền theo nhận định', function () {
  const now = Date.parse('2026-12-22T08:00:00Z');
  const terms = W.parseTerms('CHPG2640|SSI|21000|2|20270405|20270401|20260901\nCHPG2653|VPBANKS|20600|3|20270426|20270422|20260901\nCHPG2601|SSI|20000|2|20270105|20270101|20260901');
  const px = { CHPG2640: 350, CHPG2653: 380, CHPG2601: 200 };
  const rows = Object.keys(terms).map((s) => Object.assign({}, terms[s], W.analyze(terms[s], { price: px[s], S: 19250, sigma: 0.23, r: 0.045, now: now }), { value: 1e9 }));
  const o = { under: 'HPG', target: 22000, after: 30, r: 0.045, fee: 0.0015, tax: 0.001 }, p = W.pick(rows, o);
  eq(p.length, 2); if (!(p[0].win >= p[1].win && p[0].win > 0)) throw new Error('thứ tự');
  p.forEach(function (x) { if (!(x.flat < 0 && x.down < x.flat)) throw new Error('đứng yên / đi ngược'); near(W.pick([x.row], Object.assign({}, o, { target: x.need }))[0].win, 0, 1e-6, 'giá hòa vốn'); });
  eq(W.pick(rows, Object.assign({}, o, { valueMin: 2e9 })).length, 0);
});
test('so với mã cùng cơ sở: mã bị định giá thấp / cao hơn đường chung được nhận ra', function () {
  const rows = []; for (let i = 0; i < 12; i++) { const K = 16000 + i * 800, iv = 0.5 + 0.3 * Math.pow(Math.log(K / 20000), 2) + (i === 4 ? -0.12 : i === 8 ? 0.12 : 0), t = { sym: 'C' + i, under: 'HPG', strike: K, ratio: 2, type: 'C', days: 120, S: 20000, avgValue: 1e8 }; t.price = W.bs({ S: 20000, K: K, T: 120 / 365, r: 0.045, sigma: iv }).price / 2; t.iv = iv; rows.push(t); }
  W.peerGaps(rows, 0.045); if (!(rows[4].peer < -0.1)) throw new Error('mã rẻ ' + rows[4].peer); if (!(rows[8].peer > 0.1)) throw new Error('mã đắt ' + rows[8].peer);
  rows.forEach((r, i) => { if (i !== 4 && i !== 8 && Math.abs(r.peer) > 0.03) throw new Error(i + ' ' + r.peer); });
  const few = rows.slice(0, 5); W.peerGaps(few, 0.045); if (few.some((r) => r.peer !== null)) throw new Error('dưới 6 mã phải để trống');
});
test('thói quen giá: tách qua đêm / trong phiên, bỏ đêm đổi kỳ hạn, nhận ra điều kiện lệch thật', function () {
  const b = []; let c = 1700, k = 0; for (let d = Date.UTC(2025, 0, 6, 2) / 1000; b.length < 400; d += 86400) { const w = new Date(d * 1000).getUTCDay(); if (w === 0 || w === 6) continue; const o = c * 1.001, e = w === 5 ? 0.004 : 0, z = (k++ % 2 ? 1 : -1) * 0.002; c = o * (1 + e + z); b.push({ time: d, open: o, close: c, high: Math.max(o, c), low: Math.min(o, c), volume: 1 }); }
  const day = F.habits(b, b, 'day', 1), night = F.habits(b, b, 'night', 1), f = (h, id) => h.rows.find((r) => r.id === id);
  near(f(night, 'all').mean, 0.001, 1e-9); if (!(f(night, 'all').n < 399 && f(night, 'all').n > 375)) throw new Error('số đêm ' + f(night, 'all').n);
  eq(f(day, 'wd5').side, 'long'); eq(f(day, 'wd2').side, null); near(f(day, 'wd5').mean, 0.004, 3e-4); const l = day.curve[day.curve.length - 1]; near(l.full, l.day + l.night, 1e-9);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
