// Kiểm trước khi mua (js/pre-buy.js) với giá giả sinh theo hạt giống cố định: node tests/pre-buy.test.js
global.window = global; global.VST = {};
['config', 'exchanges', 'universe', 'indicators', 'edge', 'backtest', 'strategy-facts', 'daily', 'pre-buy'].forEach((f) => { try { require('../js/' + f + '.js'); } catch (e) { console.error(f, e.message); process.exit(1); } });
const E = VST.edge, P = VST.preBuy;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n  ')); } }
const ok = (v, m) => { if (!v) throw new Error(m || 'sai'); };

function rng(seed) { let s = seed; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const T0 = 1700000000 - 1700000000 % 86400;
function bars(seed, n, drift, volu) {
  const r = rng(seed), out = []; let p = 20;
  for (let i = 0; i < n; i++) { const o = p; p *= 1 + drift + (r() - 0.5) * 0.02; out.push({ time: T0 + i * 86400, open: o, high: Math.max(o, p) * 1.004, low: Math.min(o, p) * 0.996, close: p, volume: volu * (0.8 + r() * 0.4) }); }
  return out;
}
const N = 320, data = { symbols: [], bars: {} };
for (let k = 0; k < 40; k++) { const s = 'M' + String(k).padStart(2, '0'); data.symbols.push(s); data.bars[s] = bars(k + 1, N, (k - 20) * 0.00015, 1e6); }
data.symbols.push('NHO'); data.bars.NHO = bars(99, N, 0.001, 1e4);   // thanh khoản thấp
data.symbols.push('MOI'); data.bars.MOI = bars(98, N, 0.001, 1e6).slice(-60);
const sec = (s) => (Number(s.slice(1)) % 2 ? 'Ngân hàng' : 'Thép');
const pn = E.panel(data, sec, { sessions: 30 });
const mk = (sym, o) => P.build(Object.assign({ sym, sector: sec(sym), pn, data, index: null, nearCeil: false, below100: null, note: '' }, o));

test('mã trong bảng điểm: cùng điểm với VST.edge, có đủ mục soát, lịch sử, cùng ngành', () => {
  const r = mk('M39'), e = E.latest(pn, data).get('M39');
  ok(r.row.score === e.score && !r.thin); ok(r.history.length === 30, 'lịch sử ' + r.history.length);
  ['Thanh khoản', 'Độ nóng', 'Dao động ngày', 'So với đỉnh 1 năm', 'Chờ hàng về T+2', 'Nhóm ngành'].forEach((t) => ok(r.checks.some((c) => c.title === t), 'thiếu ' + t));
  ok(r.peers.length && r.peers.every((p) => sec(p.symbol) === 'Ngân hàng' && p.symbol !== 'M39'));
  ok(r.strategies.some((s) => s.id === 'retest') && r.strategies.every((s) => typeof s.on === 'boolean'));
});
test('điểm thấp thì không nói có điểm mua', () => { const r = mk('M00'); ok(r.row.score < 50 && r.head.cls === 'down' && !/^Đang có/.test(r.head.title), r.head.title); });
test('thanh khoản thấp: vẫn chấm tạm nhưng nói rõ', () => { const r = mk('NHO'); ok(r.thin === 'value' && r.row.score >= 0 && r.row.score <= 100 && r.head.title === 'Thanh khoản quá thấp', r.head.title); ok(r.checks.find((c) => c.title === 'Thanh khoản').level === 'bad'); });
test('chấm tạm không làm đổi điểm các mã khác', () => { const a = JSON.stringify([...E.latest(pn, data)].map((x) => [x[0], x[1].score])); mk('NHO'); ok(a === JSON.stringify([...E.latest(pn, data)].map((x) => [x[0], x[1].score]))); });
test('mã mới lên sàn: báo thiếu dữ liệu', () => { const r = mk('MOI'); ok(!r.row && r.none === 'short'); });
test('thị trường, trần, ghi chú', () => {
  const r = mk('M39', { below100: true, nearCeil: true, note: 'Đổi sàn' }), g = (t) => r.checks.find((c) => c.title === t);
  ok(g('Thị trường').level === 'warn' && g('Sát trần').level === 'bad' && g('Lưu ý').text === 'Đổi sàn'); ok(mk('M39', { below100: false }).checks[0].level === 'good');
});
test('chờ hàng về T+2: mua mở cửa phiên sau, bán đóng cửa T+2', () => {
  const b = []; for (let i = 0; i < 103; i++) b.push({ time: i, open: 10, high: 10, low: 10, close: i % 10 === 2 ? 9 : 10, volume: 1 });
  const w = P.waitRisk(b); ok(w.n === 100 && Math.abs(w.bad + 0.1) < 1e-9 && Math.abs(w.loss - 0.1) < 0.02, JSON.stringify(w)); ok(P.waitRisk(b.slice(0, 30)) === null);
});
test('trạng thái chiến lược khớp phiên báo mua gần nhất', () => {
  const S = VST.backtest.STRATEGIES, old = S.retest.signals, b = data.bars.M39, n = b.length;
  S.retest.signals = () => { const en = new Array(n).fill(false), ex = new Array(n).fill(false); en[n - 10] = true; ex[n - 6] = true; en[n - 4] = true; en[n - 2] = true; return { entry: en, exit: ex }; };
  const r = P.stateOf('retest', b); S.retest.signals = old;
  ok(r.on && r.ago === 3, JSON.stringify(r));
});
test('vì sao chưa có điểm mua', () => {
  const r = (o) => Object.assign({ score: 90, prev: 90, kind: null, parts: { near: 90, calm: 90, cool: 20, trend: 90 }, f: { brk20: -0.08, sb: 40 } }, o);
  ok(P.whyNot(r({ kind: 'retest' })) === ''); ok(/cách đỉnh 20 phiên 8,0%, lần vượt đỉnh gần nhất đã 40/.test(P.whyNot(r({}))), P.whyNot(r({})));
  ok(P.whyShort(r({})) === 'còn cách đỉnh 20 phiên 8,0%' && P.whyShort(r({ score: 70 })) === 'cần từ 80 điểm', P.whyShort(r({})));
  ok(/điểm 70, cần từ 80\. Yếu nhất: Chưa nóng 20/.test(P.whyNot(r({ score: 70 })))); ok(/nhưng điểm chỉ 60, cần từ 80\. Đo từ 2014/.test(P.whyNot(r({ score: 60, f: { brk20: 0.01, sb: 0 } })))); ok(P.whyNot(r({ kind: 'brk' })) === ''); ok(/đã lùi 8,0%/.test(P.whyNot(r({ f: { brk20: -0.08, sb: 3 } }))));
});
test('mức vượt đỉnh để đặt cảnh báo: chỉ mã từ 70 điểm, chưa vượt đỉnh', () => {
  const b = data.bars.M30, h = Math.max.apply(null, b.slice(-20).map((x) => x.high)), r = (o) => Object.assign({ score: 80, kind: 'near', f: { brk20: -0.01 } }, o);
  ok(Math.abs(P.breakLevel(r({}), b) - h) < 0.006); ok(P.breakLevel(r({ score: 60 }), b) === null && P.breakLevel(r({ kind: 'retest' }), b) === null && P.breakLevel(r({ f: { brk20: 0.01 } }), b) === null && P.breakLevel(null, b) === null);
});
test('lệnh đã mua: điểm phiên trước ngày mua, bán theo luật, tóm tắt theo nhóm', () => {
  const b = data.bars.M39, n = b.length, iso = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10), i = n - 15;
  const l = [{ sym: 'M39', open: iso(b[i].time), close: '', px: b[i].close, pct: 0.02 }, { sym: 'M00', open: iso(b[i + 1].time), close: '', px: data.bars.M00[i + 1].close, pct: -0.03 }, { sym: 'ZZZ', open: '2020-01-01', close: '', px: 1, pct: 0.5 }];
  const r = P.pastTrades(l, data, () => ''), by = (s) => r.filter((x) => x.sym === s)[0], sc = E.scoreHistory(data, () => '', { from: b[i - 5].time });
  ok(r.length === 3 && r[2].sym === 'ZZZ' && by('ZZZ').score === null && by('ZZZ').rule === null); ok(by('M39').score === sc.M39[i - 1], by('M39').score + ' ' + sc.M39[i - 1]); ok(by('M39').rule.days >= 2);
  const s = P.pastSum(r); ok(s.all.n === 2 && Math.abs(s.all.avg + 0.005) < 1e-9 && s.all.win === 0.5 && (s.hi ? s.hi.n : 0) + (s.lo ? s.lo.n : 0) === 2, JSON.stringify(s)); ok(P.pastSum([]).all === null);
});
test('câu chữ: không có mức giá, NaN, undefined, dấu gạch dài', () => data.symbols.forEach((s) => { const r = mk(s, { below100: true }), t = [r.head.title, r.head.text].concat(r.checks.map((c) => c.title + c.text)).join('|'); ok(!/NaN|undefined|null|Infinity|—|vùng mua|cắt lỗ|mục tiêu/.test(t), s + ': ' + t); }));
console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
process.exit(fail ? 1 : 0);
