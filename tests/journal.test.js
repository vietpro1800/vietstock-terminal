// Kiểm thử Nhật ký lệnh (js/journal.js, journal-review.js, journal-io.js): node tests/journal.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['config', 'market-clock', 'indicators', 'universe', 'backtest', 'journal', 'journal-review', 'journal-io'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const J = VST.journal, bt = VST.backtest;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const eq = assert.strictEqual, near = (a, b, e) => assert(Math.abs(a - b) <= (e || 1), a + ' ≠ ' + b);
let at = 1;
const F = (side, sym, date, price, qty, x) => J.cleanFill(Object.assign({ id: 'f' + at, at: at++, side, sym, date, price, qty }, x));
const S = J.DEF_SET;

test('đọc số, giá, ngày', () => {
  eq(J.parseNum('25.400'), 25400); eq(J.parseNum('25,4'), 25.4); eq(J.parseNum('1.250,5'), 1250.5); eq(J.parseNum('1,250.5'), 1250.5); eq(J.parseNum('1.000.000'), 1e6); eq(J.parseNum('0.300'), 0.3);
  eq(J.parseNum('abc'), null); eq(J.parseNum('1.2.3'), null); eq(J.parseNum('10 000 đ'), 10000);
  ['25,4', '25.4', '25400', '25.400', '25,400'].forEach((s) => eq(J.parsePrice(s), 25.4, s));
  eq(J.parsePrice('1250', { deriv: true }), 1250); eq(J.parsePrice('300', { dong: true }), 0.3); eq(J.parsePrice('-5'), null);
  eq(J.parseDate('5/3/2026'), '2026-03-05'); eq(J.parseDate('2026-03-05T10:00'), '2026-03-05'); eq(J.parseDate('31/02/2026'), null); eq(J.parseDate('09:15:02 05/03/2026'), '2026-03-05'); eq(J.parseDate('46086'), '2026-03-05');
});
test('đếm phiên bỏ cuối tuần', () => { eq(J.sessions('2026-12-18', '2026-12-22'), 2); eq(J.sessions('2026-12-18', '2026-12-18'), 0); eq(J.sessions('2020-01-02', '2020-01-03'), 1); eq(J.sessions('2026-12-18', '2026-12-22'), 2); });
test('một lượt mua bán khớp phí, thuế của backtest', () => {
  const r = J.build([F('B', 'HPG', '2026-12-01', 25, 1000, { stop: 23.5, target: 29 }), F('S', 'HPG', '2026-12-10', 28, 1000)], S);
  const want = bt.sellProceeds(28, 1000).net - bt.buyCost(25, 1000).total;
  eq(r.trades.length, 1); eq(r.open.length, 0); eq(r.trades[0].pnl, want);
  near(r.trades[0].R, want / 1.5e6, 1e-9); near(r.trades[0].rr, 4 / 1.5, 1e-9); eq(r.trades[0].sector, 'Tài nguyên Cơ bản');
});
test('mua nhiều lần, bán từng phần: giá vốn bình quân, tổng tiền khớp', () => {
  const fs = [F('B', 'FPT', '2026-11-02', 100, 200), F('B', 'FPT', '2026-11-05', 110, 200), F('S', 'FPT', '2026-11-12', 120, 100), F('S', 'FPT', '2026-11-20', 90, 300)];
  const mid = J.build(fs.slice(0, 3), S);
  eq(mid.open[0].qty, 300); near(mid.open[0].avg, 105, 1e-9); eq(mid.trades.length, 0); eq(mid.events.length, 1);
  const r = J.build(fs, S), t = r.trades[0];
  const cash = bt.sellProceeds(120, 100).net + bt.sellProceeds(90, 300).net - bt.buyCost(100, 200).total - bt.buyCost(110, 200).total;
  near(t.pnl, cash, 1); eq(t.adds.length, 1); eq(t.adds[0].avg, 100);
  near(r.events.reduce((s, e) => s + e.pnl, 0), cash, 1);
});
test('phí tự nhập ghi đè', () => { const t = J.build([F('B', 'HPG', '2026-12-01', 25, 1000, { fee: 0 }), F('S', 'HPG', '2026-12-10', 26, 1000, { fee: 10000 })], S).trades[0]; eq(t.pnl, 990000); });
test('bán quá số đang có thì báo, không tính', () => { const r = J.build([F('B', 'HPG', '2026-12-01', 25, 100), F('S', 'HPG', '2026-12-10', 26, 200)], S); eq(r.issues.length, 1); eq(r.open[0].qty, 100); });
test('bán trước mua trong ngày; dòng mua cùng ngày ghi sau vẫn khớp', () => {
  const a = J.build([F('B', 'HPG', '2026-12-01', 25, 100), F('B', 'HPG', '2026-12-10', 26, 300), F('S', 'HPG', '2026-12-10', 26, 100)], S);
  eq(a.trades.length, 1); eq(a.open[0].qty, 300);
  const b = J.build([F('S', 'SSI', '2026-12-10', 26, 100), F('B', 'SSI', '2026-12-10', 25, 100)], S);
  eq(b.trades.length, 1); eq(b.issues.length, 0);
});
test('cổ tức tiền và cổ phiếu thưởng', () => {
  const r = J.build([F('B', 'HPG', '2026-11-02', 30, 1000, { stop: 27 }), F('D', 'HPG', '2026-11-10', 0.5, 0), F('X', 'HPG', '2026-11-16', 0, 200)], S), p = r.open[0];
  eq(p.qty, 1200); near(p.avg, 25, 1e-9); near(p.stop, 22.5, 1e-9); eq(p.div, 475000); eq(r.events[0].pnl, 475000);
});
test('phái sinh: bán khống, đảo chiều', () => {
  const r = J.build([F('S', 'VN30F1M', '2026-12-01', 1900, 1), F('B', 'VN30F1M', '2026-12-02', 1890, 3), F('S', 'VN30F1M', '2026-12-03', 1895, 2)], S);
  eq(r.trades.length, 2); eq(r.trades[0].side, -1); assert(r.trades[0].pnl > 900000 && r.trades[0].pnl < 1e6); eq(r.trades[1].pnl, 1e6 - 80000 - 75700); eq(r.open.length, 0);
});
test('kiểm dòng trước khi ghi', () => {
  const st = J.clean({ fills: [F('B', 'HPG', '2026-12-21', 25, 1000)] });
  let c = J.check({ side: 'S', sym: 'hpg', date: '2026-12-22', price: '26', qty: '1000' }, st, '2026-12-23'); assert(c.fill && c.warns.some((x) => /T\+2/.test(x)));
  c = J.check({ side: 'S', sym: 'HPG', date: '2026-12-23', price: '26', qty: '2.000' }, st, '2026-12-23'); assert(/1.000/.test(c.errors.qty));
  c = J.check({ side: 'B', sym: 'HPG', date: '2026-12-24', price: '26', qty: '100' }, st, '2026-12-23'); assert(c.errors.date);
  c = J.check({ side: 'B', sym: 'HPG', date: '2026-12-20', price: '26', qty: '100', stop: '27' }, st, '2026-12-23'); eq(c.warns.length, 2);
  c = J.check({ side: 'S', sym: 'HPG', date: '2026-12-01', price: '26', qty: '100' }, st, '2026-12-23'); assert(c.errors.qty);
  c = J.check({ side: 'M', sym: 'HPG', date: '2026-12-22' }, st, '2026-12-23'); assert(c.errors.stop);
  c = J.check(Object.assign({}, { side: 'B', sym: '', date: '', price: '', qty: '' }), st, '2026-12-23'); eq(Object.keys(c.errors).length, 4);
});
// 12 lệnh: 6 lãi, 6 lỗ, lỗ đều bán dưới cắt lỗ và giữ lâu.
function book() {
  const fs = [];
  const D = (i) => new Date(Date.UTC(2026, 0, 5) + i * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < 12; i++) {
    const win = i % 2 === 0;
    fs.push(F('B', 'HPG', D(i * 28), 20, 1000, { stop: 19, setup: win ? 'Vượt đỉnh' : 'Bắt đáy', mood: win ? 'calm' : 'fomo' }), F('S', 'HPG', D(i * 28 + (win ? 7 : 21)), win ? 22 : 18, 1000));
  }
  return J.build(fs, S);
}
test('thống kê', () => {
  const b = book(), s = J.stats(b.trades), c = J.curve(b.events, 1e8);
  eq(s.n, 12); eq(s.winRate, 0.5); eq(s.maxLoss, 1); eq(s.streak, -1); assert(s.payoff > 0.8 && s.payoff < 1); near(s.needRate, 1 / (1 + s.payoff), 1e-9); near(s.net, c.total, 1);
  near(s.expect * 12, s.net, 1); near(s.pf, s.gross / s.lost, 1e-9); assert(c.dd.value > 0 && c.dd.pct > 0); assert(s.winRange[0] < 0.5 && s.winRange[1] > 0.5);
  const g = J.groups(b.trades, 'setup'); eq(g.length, 2); eq(g[0].key, 'Vượt đỉnh'); eq(g[0].winRate, 1);
  Object.keys(J.GROUPS).forEach((k) => eq(J.groups(b.trades, k).reduce((a, x) => a + x.n, 0), 12, k));
  near(J.monthly(b.events).reduce((a, x) => a + x.pnl, 0), s.net, 1);
  assert(J.reading(s, { curve: c }).length >= 2); eq(J.stats([]).n, 0); assert.deepStrictEqual(J.reading(J.stats([])), []);
});
test('lỗi hay gặp', () => {
  const b = book(), m = {};
  J.mistakes(b.trades, {}).forEach((x) => { m[x.id] = x; });
  eq(m.late.n, 6); eq(m.late.base, 6); eq(m.late.level, 'few'); near(m.late.cost, 6e6, 1);
  eq(m.hold.n, 6); eq(m.nostop.n, 0); eq(m.nostop.level, 'none'); eq(m.mood.level, 'often'); assert(m.mood.compare.hit < m.mood.compare.rest);
  eq(m.big.level, 'off'); eq(m.big.need, 'capital'); eq(m.chase.need, 'bars');
  eq(J.mistakes(b.trades, { capital: 5e7 }).find((x) => x.id === 'big').n, 12);
  assert(J.mistakes([], {}).every((x) => x.n === 0));
});
test('mua đuổi, bán sớm, để lãi thành lỗ từ nến giá', () => {
  const bars = [], t0 = Date.UTC(2026, 5, 1) / 1000;
  const px = (i) => (i < 30 ? 20 : i < 35 ? 20 + (i - 29) * 0.8 : i < 40 ? 24 + (i - 34) * 0.6 : i < 50 ? 27 - (i - 39) * 0.6 : 21 + (i - 49) * 0.4);
  for (let i = 0, d = 0; i < 80; d++) { const w = new Date((t0 + d * 86400) * 1000).getUTCDay(); if (!w || w === 6) continue; const c = px(i); bars.push({ time: t0 + d * 86400, open: c, high: c * 1.005, low: c * 0.995, close: c, volume: 1 }); i++; }
  const D = (i) => J.dayOf(bars[i].time * 1000);
  const b = J.build([F('B', 'HPG', D(34), 24, 100), F('S', 'HPG', D(49), 21, 100), F('B', 'HPG', D(52), px(52), 100), F('S', 'HPG', D(55), px(55), 100)], S);
  const m = {}; J.mistakes(b.trades, { bars: { HPG: bars } }).forEach((x) => { m[x.id] = x; });
  eq(m.chase.n, 1); eq(m.giveback.n, 1); eq(m.early.n, 1); eq(m.early.hits[0].trade.pnl > 0, true);
  const c = J.context(b.trades[0], bars); assert(c.mfe > 0.12 && c.run5 > 0.15 && !c.adj);
  // Bán ở phiên 49 giá 21; phiên cuối (79) giá 21 + 30 × 0,4 = 33: giá nay cao hơn giá bán 57%.
  assert(c.nowN === 30 && Math.abs(c.now - 33 / 21 + 1) < 1e-9 && c.afterN === 10);
});
test('CSV đi rồi về y nguyên', () => {
  const fs = [F('B', 'HPG', '2026-12-01', 25.45, 1000, { stop: 23.5, setup: 'Vượt đỉnh', reason: 'KL lớn, "đẹp"\nnền chặt', mood: 'sure', note: '=1+1' }), F('M', 'HPG', '2026-12-04', 0, 0, { stop: 25 }), F('D', 'HPG', '2026-12-05', 0.5, 0), F('X', 'HPG', '2026-12-08', 0, 100),
    F('S', 'HPG', '2026-12-10', 28, 1100, { exit: 'target', fee: 77000 }), F('B', 'CHPG2640', '2026-12-10', 0.3, 5000), F('S', 'VN30F1M', '2026-12-11', 1900.5, 1)];
  const r = J.parseCsv(J.toCsv(fs), []);
  eq(r.bad.length, 0); eq(r.fills.length, fs.length);
  const strip = (f) => { const x = Object.assign({}, f); delete x.id; delete x.at; if (x.note) x.note = x.note.replace(/^'/, ''); return x; };
  assert.deepStrictEqual(r.fills.map(strip), fs.map(strip));
  eq(J.parseCsv(J.toCsv(fs), fs).fills.length, 0); eq(J.parseCsv(J.toCsv(fs), fs).dup, fs.length);
});
test('nhập sao kê, file lượt mua bán, file lạ', () => {
  let r = J.parseCsv('Sao kê giao dịch;;;;\nNgày GD;Mã CK;Mua/Bán;KL khớp;Giá khớp;Phí;Thuế\n12/12/2026;HPG;Bán;1.000;27.500;41.250;27.500\n01/12/2026;HPG;Mua;1.000;25.000;37.500;\nTổng;;;;;;\n', []);
  eq(r.fills.length, 2); eq(r.bad.length + 0, 0); eq(r.fills[0].side, 'B'); eq(r.fills[1].fee, 68750); eq(J.build(r.fills, S).trades.length, 1);
  r = J.parseCsv('Mã,Chiều,Ngày mở,Giá mở,Ngày đóng,Giá đóng,Số lượng,Lãi/lỗ (đ),Lãi/lỗ (%),Lý do\nHPG,Mua,2026-11-02,25,2026-11-20,27,1000,1,1,Chốt lời\nFPT,Mua,2026-11-02,100,Chưa đóng,101,100,1,1,', []);
  eq(r.fills.length, 3); eq(r.round, true); const b = J.build(r.fills, S); eq(b.trades.length, 1); eq(b.open.length, 1); near(b.trades[0].avgOut, 27, 1e-9);
  // Sổ lệnh có cột "Loại lệnh" (LO/MP) trước cột "Mua/Bán", và cả "Khối lượng" (đặt) lẫn "KL khớp".
  r = J.parseCsv('Ngày giao dịch;Mã CK;Loại lệnh;Mua/Bán;Khối lượng;KL khớp;Giá đặt;Giá khớp;Trạng thái\n12/12/2026;HPG;LO;Mua;2.000;1.000;27.600;27.500;Khớp một phần\n13/12/2026;FPT;MP;Bán;500;500;0;130.000;Đã khớp', []);
  eq(r.bad.length, 0); eq(r.fills.map((f) => f.side + f.qty + '@' + f.price).join(), 'B1000@27.5,S500@130');
  // Cột một chữ: B/S kiểu tiếng Anh (B = mua), M/B kiểu Việt (B = bán); tên cột "Lệnh mua/bán", "Khối lượng khớp lệnh".
  eq(J.parseCsv('Ngày,Mã,B/S,Số lượng khớp,Giá khớp\n12/12/2026,HPG,B,1000,27500\n13/12/2026,HPG,S,1000,28000', []).fills.map((f) => f.side).join(), 'B,S');
  eq(J.parseCsv('Ngày,Mã,M/B,KL khớp,Giá khớp\n12/12/2026,HPG,M,1000,27500\n13/12/2026,HPG,B,1000,28000', []).fills.map((f) => f.side).join(), 'B,S');
  eq(J.parseCsv('Ngày,Mã,Lệnh mua/bán,Khối lượng khớp lệnh,Giá khớp lệnh\n12/12/2026,HPG,Mua,1000,27500', []).fills.length, 1);
  assert(J.parseCsv('a,b\n1,2', []).error); assert(J.parseCsv('', []).error);
  r = J.parseCsv('Ngày\tMã\tLoại\tKhối lượng\tGiá\n1/12/2026\tHPG\tMua\t100\t\n1/12/2026\tHPG\t?\t100\t25', []); eq(r.bad.length, 2);
  // Sổ lệnh có lệnh hủy / chưa khớp: bỏ qua, không phải dòng lỗi.
  r = J.parseCsv('STT;Ngày giao dịch;Mã CK;Loại lệnh;KL khớp;Giá khớp TB;Trạng thái\n1;23/12/2026;FPT;Mua;100;120.000;Khớp hết\n2;23/12/2026;VNM;Bán;0;0;Đã hủy\n3;23/12/2026;HPG;Mua;;;Chờ khớp\n', []);
  eq(r.fills.length, 1); eq(r.bad.length, 0); eq(r.skipped, 2);
});
test('sao lưu, khôi phục, dọn dữ liệu hỏng', () => {
  const st = J.clean({ fills: [F('B', 'HPG', '2026-12-01', 25, 100), { side: 'B', sym: 'x' }, null], setups: ['A', 'A'], settings: { buyFee: '0,1', capital: '1.000.000.000', sellTax: 99 } });
  eq(st.fills.length, 1); eq(st.settings.buyFee, 0.1); eq(st.settings.sellTax, 0.1); eq(st.settings.capital, 1e9); eq(st.setups.length, 1);
  assert.deepStrictEqual(J.restore(J.backup(st)).state, st); assert(J.restore('{}').error); assert(J.restore('x').error); eq(J.clean('x').fills.length, 0);
});
test('giá hiện tại của vị thế', () => {
  const p = J.build([F('B', 'HPG', '2026-12-01', 25, 1000, { stop: 24, target: 30 })], S).open[0], m = J.mark(p, 23.9);
  eq(m.broke, true); eq(m.pnl, bt.sellProceeds(23.9, 1000).net - bt.buyCost(25, 1000).total); eq(J.mark(p, 0), null);
});
test('Giá điền lại vào ô đọc ra đúng số cũ', () => {
  [['HPG', 25.4], ['HPG', 0.8], ['HPG', 1234.5], ['VNZ', 520], ['VCB', 499.95], ['CHPG2640', 0.35], ['CHPG2640', 1.27], ['CHPG2640', 31], ['VN30F1M', 1850.5], ['VN30F1M', 520.3]].forEach(([sym, p]) => {
    const k = J.kindOf(sym);
    near(J.parsePrice(J.priceText(p, sym), { deriv: k === 'deriv', cw: k === 'cw' }), p, 1e-9);
  });
  near(J.parsePrice('350', { cw: true }), 0.35, 1e-9);
});

test('decodeBytes: CSV lưu từ Excel tiếng Việt (Windows-1258) và UTF-8 có BOM đều nhập được', () => {
  const ansi = Uint8Array.from([77,97,222,32,67,75,44,78,103,224,121,32,71,68,44,77,117,97,47,66,225,110,44,75,104,244,236,105,32,108,253,245,242,110,103,44,71,105,225,32,107,104,245,236,112,10,72,80,71,44,48,50,47,49,50,47,50,48,50,54,44,77,117,97,44,49,48,48,48,44,50,53,46,52,10]);
  const t = J.decodeBytes(ansi);
  assert.strictEqual(t.split('\n')[0], 'Mã CK,Ngày GD,Mua/Bán,Khối lượng,Giá khớp');
  const r = J.parseCsv(t, [], Date.now());
  assert(!r.error && r.fills.length === 1 && r.fills[0].sym === 'HPG' && r.fills[0].qty === 1000, JSON.stringify(r));
  const utf8 = Uint8Array.from(Buffer.from('\ufeffNgày,Mã\n', 'utf8'));
  assert.strictEqual(J.decodeBytes(utf8), 'Ngày,Mã\n');
  assert.strictEqual(J.decodeBytes(Uint8Array.from(Buffer.from('\ufeffMã', 'utf16le'))), 'Mã');
});

test('calendar: lịch lãi lỗ theo ngày, cuối tuần dồn về thứ Sáu, tổng tuần và tháng', () => {
  const c = J.calendar([{ date: '2026-10-10', sym: 'HPG', pnl: 5 }, { date: '2026-10-09', sym: 'FPT', pnl: -2 }, { date: '2026-12-01', sym: 'ACB', pnl: 3 }], 3);
  eq(c.map((m) => m.month).join(), '2026-12,2026-11,2026-10');
  const oct = c[2], fri = oct.weeks[1].days[4];
  eq(fri.date, '2026-10-09'); eq(fri.pnl, 3); eq(fri.n, 2); eq(fri.syms.join(), 'HPG,FPT'); eq(oct.weeks[1].pnl, 3); eq(oct.pnl, 3);
  eq(oct.weeks[0].days[0], null); eq(oct.weeks[0].days[3].date, '2026-10-01'); // 1/10/2026 là thứ Năm
  eq(J.calendar([], 3).length, 0); eq(J.calendar([{ date: '2026-12-01', sym: 'A', pnl: 1 }], 3).length, 1);
});

test('monthGuard: giới hạn lỗ tháng theo % vốn', () => {
  const ev = [{ date: '2026-12-02', pnl: -6e6 }, { date: '2026-12-09', pnl: 1e6 }, { date: '2026-11-20', pnl: -9e6 }];
  eq(J.monthGuard(ev, { capital: 0, lossMonth: 5 }, '2026-12-25'), null); eq(J.monthGuard(ev, { capital: 1e8 }, '2026-12-25'), null);
  const g = J.monthGuard(ev, { capital: 1e8, lossMonth: 5 }, '2026-12-25');
  eq(g.pnl, -5e6); eq(g.limit, 5e6); eq(g.level, 'stop');
  eq(J.monthGuard(ev, { capital: 1e8, lossMonth: 7 }, '2026-12-25').level, 'warn');
  eq(J.monthGuard(ev, { capital: 1e8, lossMonth: 10 }, '2026-12-25').level, '');
  eq(J.cleanSettings({ lossMonth: '5,5' }).lossMonth, 5.5); eq(J.cleanSettings({ lossMonth: 80 }).lossMonth, undefined); eq(J.cleanSettings({ lossMonth: 0 }).lossMonth, undefined);
});

test('ghi chú phiên: clean giữ ngày hợp lệ, xuống dòng, xóa khi rỗng, có trong sao lưu', () => {
  const d = J.cleanDays({ '2026-12-24': '  Thị trường giảm\r\n\n\n\nGiữ HPG  ', bad: 'x', '2026-12-23': '   ', '2026-12-22': 5 });
  assert.deepStrictEqual(d, { '2026-12-24': 'Thị trường giảm\n\nGiữ HPG', '2026-12-22': '5' });
  let st = J.clean({ fills: [], days: d });
  st = J.setDay(st, '2026-12-22', '');
  assert.deepStrictEqual(Object.keys(st.days), ['2026-12-24']);
  st = J.setDay(st, '2026-12-25', 'Mua FPT');
  if (J.backup) { const r = J.restore(J.backup(st)); eq(r.state.days['2026-12-25'], 'Mua FPT'); }
  const many = {}; for (let i = 0; i < 450; i++) many['2025-' + String(1 + (i % 12)).padStart(2, '0') + '-' + String(1 + Math.floor(i / 12)).padStart(2, '0')] = 'n' + i;
  eq(Object.keys(J.cleanDays(many)).length, J.MAX_DAYS);
});

console.log(pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
