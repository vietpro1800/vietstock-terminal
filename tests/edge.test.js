// Kiểm thử js/edge.js (điểm "Mạnh mà êm" và điểm mua đã đo trên giá thật). Chạy: `node tests/edge.test.js`.
const path = require('path');
globalThis.window = globalThis;
['config', 'indicators', 'edge'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const E = VST.edge, DAY = 86400, T0 = Date.UTC(2024, 0, 1, 2) / 1000;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + ': ' + e.message); } }
function eq(a, b, m) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || '') + ' mong đợi ' + y + ', nhận ' + x); }
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
// n nến: giá theo f(i), dao động vol, khối lượng 1 triệu.
function mk(n, f, w) { const o = []; for (let i = 0; i < n; i++) { const c = f(i), p = i ? f(i - 1) : c; o.push({ time: T0 + i * DAY, open: p, close: c, high: Math.max(c, p) * (1 + w), low: Math.min(c, p) * (1 - w), volume: 1e6 }); } return o; }
const N = 260;
// 30 mã: mã càng về sau càng dao động mạnh và xa đỉnh.
function market() {
  const bars = {}, symbols = [];
  for (let k = 0; k < 30; k++) { const s = 'M' + String(k).padStart(2, '0'); symbols.push(s); bars[s] = mk(N, (i) => (20 + i * (0.03 - k * 0.002)) * (1 + (k + 1) * 0.0015 * Math.sin(i * 1.3 + k)), 0.002 + k * 0.001); }
  return { symbols, bars };
}

test('rankOf: −0,5 đến 0,5, bằng nhau lấy hạng giữa, thiếu số = 0', () => {
  eq(E.rankOf([1, 2, 3, 4, 5]), [-0.5, -0.25, 0, 0.25, 0.5]);
  eq(E.rankOf([1, 1, 3, 4, 5]), [-0.375, -0.375, 0, 0.25, 0.5]);
  eq(E.rankOf([1, NaN, 3]), [0, 0, 0]);
});

test('series: chỉ dùng dữ liệu đến phiên đó', () => {
  const b = mk(N, (i) => 20 + Math.sin(i / 9) * 2 + i * 0.01, 0.01), a = E.series(b), c = E.series(b.slice(0, 200));
  ['hi250', 'hi60', 'atr', 'vstd', 'max20', 'illiq', 'r3', 'body', 'wickdn', 'vr5', 'ovn20', 'lo60', 'r10', 'since20', 'vr1', 'brk20', 'sb'].forEach((k) => { ok(isFinite(a[k][199]), k); eq(a[k][199], c[k][199], k); });
  eq([a.ok[119], a.ok[120], a.ok[259]], [0, 1, 1], 'đủ 121 phiên');
  eq(E.series(b, { minAvgValue: 1e12 }).ok[259], 0, 'thiếu thanh khoản');
});

test('điểm: mã êm sát đỉnh cao, mã giật xa đỉnh thấp', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 5 }), m = E.latest(pn, d);
  eq(pn.days.length, 5); eq(m.size, 30);
  const lo = d.symbols.slice(0, 8).reduce((s, x) => s + m.get(x).score, 0) / 8, hi = d.symbols.slice(-8).reduce((s, x) => s + m.get(x).score, 0) / 8;
  ok(lo > hi + 30, lo + ' / ' + hi);
  ok(m.get('M00').prev != null, 'có điểm phiên trước');
  E.PARTS.forEach((p) => ok(m.get('M00').parts[p.id] >= 0 && m.get('M00').parts[p.id] <= 100, p.id));
});

test('kindOf: kiểm lại, vượt đỉnh từ nền, sát đỉnh, đừng đuổi, nên tránh', () => {
  const k = (score, prev, brk20, sb, vr1) => E.kindOf({ score, prev, f: { brk20, sb, vr1 } });
  eq(k(85, 85, -0.02, 3, 1), 'retest');
  eq(k(85, 85, -0.07, 3, 1), null, 'lùi quá 6%');
  eq(k(75, 85, -0.02, 3, 1), null, 'điểm dưới 80');
  eq(k(85, 85, -0.02, 30, 1), 'near');
  eq(k(85, 60, 0.01, 0, 1), 'brk'); eq(k(80, 90, 0.05, 0, 3), 'brk');
  eq(k(70, 85, 0.01, 0, 1), 'base');
  eq(k(70, 40, 0.01, 0, 2), 'chase');
  eq(k(70, 40, 0.01, 0, 1.2), null, 'không nổ khối lượng');
  eq(k(70, null, 0.01, 0, 2), null, 'không biết điểm phiên trước');
  eq(k(5, 5, -0.2, 40, 1), 'avoid');
});

test('isBuy: Kiểm lại và Vượt đỉnh', () => { eq(['retest', 'brk', 'base', 'near', 'chase', 'avoid', null].map(E.isBuy), [true, true, false, false, false, false, false]); });

test('picks: Kiểm lại là điểm mua, mã sát trần và mã vừa vượt đỉnh xuống theo dõi, lọc mã nghỉ', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 5 }), day = pn.at.get(pn.days[4]);
  let i = 0; day.forEach((r) => { r.kind = null; if (i === 3) { r.kind = 'base'; r.score = 99; } if (i === 4) { r.kind = 'retest'; r.score = 81; } if (i === 5) { r.kind = 'retest'; r.score = 90; } if (i === 6) r.kind = 'near'; if (i === 7) r.kind = 'chase'; i++; });
  const p = E.picks(pn, d, { ceil: (r) => r.symbol === 'M05' });
  eq(p.buy.map((r) => r.symbol), ['M04']);
  eq(p.watch.map((r) => [r.symbol, !!r.stuck]), [['M05', true], ['M03', false], ['M06', false]]); eq([p.buyTotal, p.watchTotal], [1, 3]);
  eq(p.chase.map((r) => r.symbol), ['M07']); eq(p.scanned, 30);
  const e = { symbols: d.symbols, bars: Object.assign({}, d.bars, { M04: d.bars.M04.slice(0, -1) }) }, q = E.panel(e, () => '', { sessions: 5 });
  ok(!E.latest(q, e).has('M04') && E.latest(q, e, (s) => s === 'M04').has('M04'), 'mã nghỉ chuyển sàn');
});

test('openCheck: điểm mua phiên trước, mở cửa cao quá 0,5% thì bỏ', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 5 }), day = pn.at.get(pn.days[3]);
  day.forEach((r) => { r.kind = ['M02', 'M05'].indexOf(r.symbol) >= 0 ? 'retest' : r.symbol === 'M07' ? 'base' : null; });
  [['M02', 1.02], ['M05', 0.99]].forEach((x) => { const b = d.bars[x[0]], n = b.length; b[n - 1] = Object.assign({}, b[n - 1], { open: b[n - 2].close * x[1] }); });
  const o = E.openCheck(pn, d);
  eq([o.ok.map((x) => x.symbol), o.skip.map((x) => x.symbol)], [['M05'], ['M02']]); ok(Math.abs(o.skip[0].gap - 0.02) < 1e-9);
  day.forEach((r) => { if (r.symbol === 'M02') r.kind = 'brk'; }); eq(E.openCheck(pn, d).skip, [], 'Vượt đỉnh mở cao vẫn mua được');
  { const w = {}; E.openCheck(pn, d).ok.forEach((x) => { w[x.symbol] = x.w; }); eq([w.M02, w.M05], [1, 0], 'mở cao hơn 1% thì đợi cuối phiên'); }
  day.forEach((r) => { r.kind = null; }); eq(E.openCheck(pn, d), null);
});

test('ledger: mua giá mở cửa phiên sau, bán theo luật, đang giữ thì không mua thêm', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 21 }); pn.days.forEach((x) => pn.at.get(x).forEach((r) => { r.kind = null; r.score = 90; }));
  const set = (i, s, o) => Object.assign(pn.at.get(pn.days[i]).get(s), o), b = d.bars.M03, n = b.length, i0 = n - 21;
  set(2, 'M03', { kind: 'brk' }); set(4, 'M03', { kind: 'brk' }); set(8, 'M03', { score: 60 }); set(15, 'M04', { kind: 'retest' }); set(20, 'M05', { kind: 'brk' });
  const l = E.ledger(pn, d, { sessions: 20 }), m3 = l.filter((x) => x.symbol === 'M03'), m4 = l.find((x) => x.symbol === 'M04');
  eq(m3.length, 1); eq([m3[0].open, m3[0].days, m3[0].why], [false, 6, 'điểm 60, dưới 70']);
  ok(Math.abs(m3[0].ret - (b[i0 + 9].open / b[i0 + 3].open * (0.999 * 0.9975) / (1.001 * 1.0015) - 1)) < 1e-12); eq(m3[0].outT, b[i0 + 9].time);
  ok(m4 ? m4.open && m4.days === 5 && isFinite(m4.mkt) : true, 'còn giữ'); ok(!l.some((x) => x.symbol === 'M05'), 'báo phiên cuối thì chưa mua');
  set(20, 'M03', { score: 50, kind: null }); set(17, 'M03', { kind: 'brk' }); ok(E.ledger(pn, d, { sessions: 20 }).some((x) => x.symbol === 'M03' && x.soon && x.open), 'chạm luật phiên cuối');
});

test('markCheap: gắn điểm mua rẻ, lãi tăng tốc cho phiên trước, không đụng phiên cuối', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 21 }); pn.days.forEach((x) => pn.at.get(x).forEach((r) => { r.kind = null; r.score = 90; r.f.brk20 = -0.02; }));
  const at = (i, s) => pn.at.get(pn.days[i]).get(s); at(3, 'M04').kind = 'chase'; at(5, 'M04').score = 79; at(6, 'M04').f.brk20 = -0.06; at(7, 'M04').kind = 'retest';
  const n = E.markCheap(pn, (s, t) => s === 'M04' && t >= at(2, 'M04').time);
  eq([1, 2, 3, 4, 5, 6, 7, pn.days.length - 1].map((i) => at(i, 'M04').kind), [null, 'cheap', 'chase', 'cheap', null, null, 'retest', null]); eq(n, pn.days.length - 1 - 2 - 4);
  ok(E.openCheck(pn, d).ok.some((x) => x.symbol === 'M04')); ok(E.ledger(pn, d, { sessions: 20 }).some((x) => x.symbol === 'M04' && x.kind === 'cheap'));
});

test('recent: trung bình cả rổ hơn mức chung = 0, đủ số lượt', () => {
  const d = market(), pn = E.panel(d, () => '', { sessions: 31 }), r = E.recent(pn, d, 10, (x) => (x.score >= 80 ? ['top'] : []));
  ok(Math.abs(r.all.ex) < 1e-12); eq(r.all.n, 30 * 21); ok(r.top.n > 0 && r.top.ex > 0, 'mã êm đi lên hơn mức chung');
});

test('lý do: số của mã, không có mức giá', () => {
  const l = E.reasons({ prev: 88, sector: 'Ngân hàng', f: { brk20: -0.021, sb: 3, hi250: 0.979, atr: 0.018, vr5: 0.7, vr1: 1, sec5: 0.02 } });
  eq(l, ['Vượt đỉnh 20 phiên 3 phiên trước, nay lùi 2,1% dưới đỉnh', 'Cách đỉnh 1 năm 2,1%', 'Dao động ngày 1,8%', 'KL 5 phiên bằng 70% TB 50 phiên', 'Nhóm Ngân hàng tăng 2,0% trong 5 phiên']);
  ok(/^Vượt đỉnh 20 phiên \(điểm phiên trước 88\)$/.test(E.reasons({ prev: 88, f: { brk20: 0.01, sb: 0, hi250: 1, atr: 0.02, vr5: 1, vr1: 1 } })[0]));
});

test('FACTS: có đủ loại điểm mua, câu mô tả', () => {
  Object.keys(E.KINDS).forEach((k) => ok(E.FACTS[k] || k === 'cheap', k)); ok(/0,1%.*1,8%.*chưa đủ chắc/.test(E.factText('cheap'))); ok(/Chưa đủ chắc/.test(E.cheapText) && E.CHEAP.walk[0] - E.CHEAP.walk[1] < 1);
  Object.keys(E.FACTS).forEach((k) => { const f = E.FACTS[k]; ok(f.a.length === 3 && f.b.length === 3 && f.years <= E.FACT_YEARS && f.n > 0, k); });
  eq(E.factText('retest'), 'hơn mức chung 1,0% sau 10 phiên, hơn ở 13/13 năm');
  eq(E.DECILES.length, 10);
});

test('scoreHistory: khớp điểm của panel, phiên trước mốc from và mã thiếu lịch sử là NaN', () => {
  const bars = {}, syms = [], w = (seed, d) => { const o = []; let x = seed, p = 20; for (let i = 0; i < 260; i++) { x = (x * 9301 + 49297) % 233280; const q = p; p *= 1 + d + (x / 233280 - 0.5) * 0.03; o.push({ time: 1700000000 + i * 86400, open: q, close: p, high: Math.max(p, q) * 1.004, low: Math.min(p, q) * 0.996, volume: 1e6 + x * 3 }); } return o; };
  for (let k = 0; k < 14; k++) { const s = 'S' + k; syms.push(s); bars[s] = w(17 + k * 91, 0.0015 - k * 0.0002); }
  bars.NEW = w(5, 0).slice(-60); syms.push('NEW');
  const sec = (s) => (Number(s.slice(1)) % 2 ? 'A' : 'B'), d = { symbols: syms, bars: bars }, from = bars.S0[200].time;
  const prio = {}, h = E.scoreHistory(d, sec, { from: from, prio: prio }), pn = E.panel(d, sec, { sessions: 30 }); let n = 0;
  pn.days.forEach((x) => pn.at.get(x).forEach((r) => { n++; if (h[r.symbol][r.i] !== r.score) throw new Error(r.symbol + ' ' + h[r.symbol][r.i] + ' ' + r.score); if (x !== pn.days[0] && prio[r.symbol][r.i] !== r.prio) throw new Error('ưu tiên ' + r.symbol); }));
  ok(n > 300 && isNaN(h.S0[199]) && !isNaN(h.S0[200]) && h.NEW.every(isNaN));
});

test('nearText: khả năng thành điểm mua theo khoảng cách, nhóm để sau nói rõ là lỗ', () => {
  const r = (d, p) => E.nearText({ kind: 'near', score: 85, prio: p, f: { brk20: -d } });
  ok(/34% số lần/.test(r(0.005, 70)) && /25% số lần/.test(r(0.015, 70)) && /18% số lần/.test(r(0.03, 70)) && /lãi 7,0%/.test(r(0.01, 70)) && /lỗ 1,7%/.test(r(0.01, 30)), r(0.01, 30));
});

test('Luật bán: điểm dưới 70 hoặc lỗ hơn 7%', () => {
  ok(/59% số lần phải bán trong 5 phiên/.test(E.nearSellText) && /4,3%/.test(E.nearSellText));
  { // cổ tức: sổ ghi mua 20, nến đã điều chỉnh còn 17,5–18 ở phiên mua
    const day = (s) => Date.parse(s + 'T02:00:00Z') / 1000, bs = [{ time: day('2026-12-01'), high: 18, low: 17.5, close: 17.8 }, { time: day('2026-12-02'), high: 18.2, low: 17.6, close: 18 }];
    const f = (px, side) => ({ side: side || 'B', date: '2026-12-01', price: px, qty: 1000 });
    ok(Math.abs(E.holdPnl({ avgFee: 20, rows: [f(20)] }, bs).pnl) < 1e-9 && E.holdPnl({ avgFee: 20, rows: [f(20)] }, bs).adj, 'chưa ghi cổ tức');
    ok(Math.abs(E.holdPnl({ avgFee: 20, rows: [f(20), f(2, 'D')] }, bs).pnl - (-0.1 + 0.095)) < 1e-9, 'đã ghi cổ tức tiền');
    ok(Math.abs(E.holdPnl({ avgFee: 18, rows: [f(20), f(0, 'X')] }, bs).pnl) < 1e-9, 'đã ghi cổ phiếu thưởng');
    ok(Math.abs(E.holdPnl({ avgFee: 18, rows: [f(17.97)] }, bs).pnl) < 1e-9 && !E.holdPnl({ avgFee: 19 }, bs).adj, 'không có gì để chỉnh');
  }
  ok(/4,0 đến 4,5%/.test(E.pyrText) && E.PYR.full[1] === E.TAKE.none[1]);
  ok(/chốt 6% thì lỗ 1,4%/.test(E.takeText) && E.TAKE.t6[1] === -1.4 && E.TAKE.none[1] === E.SWAP.none[1]);
  eq(E.sellNear(73, 0.1), 'điểm 73'); eq(E.sellNear(90, -0.056), 'lỗ 5,6%'); eq(E.sellNear(75, -0.04), ''); eq(E.sellNear(60, -0.06), ''); eq(E.sellNear(null, null), '');
  eq(E.sellCheck(69, 0.1), { sell: true, why: 'điểm 69, dưới 70' }); eq(E.sellCheck(70, -0.07), { sell: false, why: '' });
  eq(E.sellCheck(45, -0.082), { sell: true, why: 'điểm 45, dưới 70; lỗ 8,2% so với giá vốn' }); eq(E.sellCheck(null, -0.2).why, 'lỗ 20,0% so với giá vốn'); eq(E.sellCheck(null, null).sell, false);
  ok(E.SELL.rows.length === 6); ['retest', 'brk'].forEach((k) => E.SELL.rows.slice(1).forEach((r) => ok(E.SELL.rows[0][k][0] > r[k][0] && E.SELL.rows[0][k][1] > r[k][1], k + ' ' + r.label)));
});

test('latest: điểm mua rẻ, lãi tăng tốc chỉ khi điểm từ 80, sát đỉnh, chưa có điểm mua khác, và có lợi nhuận quý', () => {
  const R = (s, score, kind, brk20) => ({ symbol: s, score, kind, prio: 30, f: { brk20 } }), pn = { days: [1], at: new Map([[1, new Map([R('AAA', 90, 'near', -0.02), R('BBB', 90, null, -0.049), R('CCC', 90, null, -0.06), R('DDD', 79, null, -0.01), R('EEE', 95, 'retest', -0.01), R('FFF', 90, 'near', -0.01)].map((x) => [x.symbol, x]))]]) };
  const kinds = () => Array.from(E.latest(pn, { bars: {} }).values()).map((x) => x.symbol + ':' + x.kind).join();
  eq(kinds(), 'AAA:near,BBB:null,CCC:null,DDD:null,EEE:retest,FFF:near');
  VST.earnings = { best: (s) => s !== 'FFF', info: () => null };
  eq(kinds(), 'AAA:cheap,BBB:cheap,CCC:null,DDD:null,EEE:retest,FFF:near'); const a = E.latest(pn, { bars: {} }).get('AAA'); ok(!E.later(a) && a.was === 'near' && E.isBuy(a.kind) && E.trial(a)); const bo = () => E.picks(pn, { bars: {} }).buy.map((r) => r.symbol).join(); eq(bo(), 'AAA,BBB,EEE', 'để sau đứng sau đang thử'); pn.at.get(1).get('EEE').prio = 60; eq(bo(), 'EEE,AAA,BBB', 'đang thử đứng sau điểm mua chính'); eq(pn.at.get(1).get('AAA').kind, 'near', 'không sửa bảng gốc');
  delete VST.earnings; ok(E.soldOf('cheap')[1] === E.CHEAP.port[0]);
});
test('soldOf: đủ sáu tiêu chí của Mua gì ngày mai, mã từ 80 điểm hơn mã 50–79', () => {
  ['retest', 'brk', 'squeeze', 'flatTop', 'pullback', 'quietFlow'].forEach((k) => { const x = E.soldOf(k); ok(x.length === 4 && x[2] <= x[1] && x[1] <= x[3] && x[1] > 0, k); }); eq(E.soldOf('x'), null);
  Object.keys(E.SETUP_SELL).forEach((k) => ok(E.SETUP_SELL[k].top[1] > E.SETUP_SELL[k].mid[1], k));
});

test('story: báo lần đầu, báo liền phiên, đang thắng từ điểm mua đầu, đợt mới sau khi chạm luật bán', () => {
  const mk = (kinds, closes, scores) => { const b = closes.map((c, i) => ({ time: (20000 + i) * 86400, open: c, close: c })), at = new Map(), days = []; kinds.forEach((k, i) => { days.push(i); at.set(i, new Map([['A', { symbol: 'A', i: i, time: b[i].time, kind: k, score: (scores && scores[i]) || 90 }]])); }); return E.story({ days: days, at: at }, { bars: { A: b } }, 'A'); };
  eq(mk([null, null, 'retest'], [10, 10, 10]), { gap: null, run: 1, g: null }); eq(E.storyKind(mk([null, 'retest'], [10, 10])), 'first');
  const w = mk(['retest', 'near', 'near', 'brk'], [10, 10, 11, 12]); eq([w.gap, w.run, Math.round(w.g * 100)], [3, 1, 20]); eq(E.storyKind(w), 'win');
  const r = mk(['retest', 'retest', 'retest'], [10, 10, 10.1]); eq([r.gap, r.run], [1, 3]); eq(E.storyKind(r), '');
  eq(mk(['retest', null, null, null, 'retest'], [10, 10, 10, 9, 12]).g, null, 'đợt trước đã chạm luật bán'); eq(mk(['retest', null], [10, 10]), null); eq(E.storyKind(null), '');
  ok(E.addMore(0.2).ok && E.addMore(0.05).ok && E.addMore(0).ok === null && E.addMore(-0.05).ok === false); ok(/không nên/.test(E.addMore(-0.05).text));
});

test('Độ ưu tiên giữa các điểm mua: ngành nhiều mã khỏe, chưa chạy xa, KL nở, điểm trước cao', () => {
  const rows = []; for (let i = 0; i < 20; i++) rows.push({ symbol: 'M' + i, sector: i < 10 ? 'A' : 'B', score: i < 10 ? 90 : 10, prev: i < 10 ? 95 : 5, f: { lo60: i < 10 ? 1.05 : 1.5, vstd: i < 10 ? 0.8 : 0.2 } });
  E.prioRows(rows); ok(rows[0].prio > 70 && rows[19].prio < 30, rows[0].prio + ' ' + rows[19].prio); eq(rows[0].f.hot, 1);
  ok(!E.later(rows[0]) && E.later(rows[19]) && !E.later({}), 'later'); eq(E.prioWhy(rows[0]).length, 2); eq(E.prioWhy(rows[19])[0], 'phiên trước điểm còn thấp'); eq(E.prioWhy({}), []);
  const f = { brk20: -0.02, sb: 2, avgValue: 1 }, P = (s, p) => ({ symbol: s, time: 1, i: 5, score: p[0], prio: p[1], kind: 'retest', f: f }), d = { days: [1], at: new Map([[1, new Map([['X', P('X', [99, 40])], ['Y', P('Y', [85, 60])], ['Z', P('Z', [90, 55])]])]]) };
  eq(E.picks(d, { bars: {} }).buy.map((r) => r.symbol), ['Z', 'Y', 'X'], 'mã để sau xếp cuối dù điểm cao');
});

console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
