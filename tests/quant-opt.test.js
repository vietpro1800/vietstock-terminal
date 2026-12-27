// Kiểm thử js/quant-opt.js: lưới tham số, thay cấu hình, và các phép kiểm chống khớp quá mức trên dữ liệu biết trước đáp án.
const path = require('path');
globalThis.window = globalThis;
['indicators', 'backtest', 'edge', 'quant', 'quant-parts', 'quant-opt'].forEach((f) => { if (f !== 'quant-parts') require(path.join(__dirname, '../js/' + f + '.js')); });
const O = VST.quantOpt, Q = VST.quant;
let n = 0, bad = 0;
const test = (name, fn) => { n++; try { fn(); console.log('  ✓ ' + name); } catch (e) { bad++; console.log('  ✗ ' + name + ' — ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' mong đợi ' + b + ', nhận ' + a); };
const ok = (v, m) => { if (!v) throw new Error(m || 'sai'); };
const throws = (fn, re) => { try { fn(); } catch (e) { ok(re.test(e.message), 'lỗi khác: ' + e.message); return; } throw new Error('mong đợi báo lỗi'); };
const DAY = 86400, T0 = 1640970000;
const base = { mode: 'preset', strategy: 'maCross', universe: 'vn30', capital: 1e8, stopLoss: 7 };
let seed = 11; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());

test('Tham số lấy từ chiến lược, từ quy tắc tự ghép và phần quản lý lệnh', () => {
  const f = O.fieldsOf(Q.normalizeConfig(base));
  ok(f.some((x) => x.id === 'p:fast') && f.some((x) => x.id === 'p:slow') && f.some((x) => x.id === 'r:stopLoss') && f.some((x) => x.id === 'r:maxPositions'));
  const r = Q.normalizeConfig(Object.assign({}, base, { mode: 'rules', rules: { entry: { conds: [{ a: { k: 'close' }, op: 'gt', b: { k: 'hh', n: 20 } }, { a: { k: 'rsi', n: 14 }, op: 'gt', b: { k: 'const', v: 55 } }] },
    exit: { conds: [{ a: { k: 'close' }, op: 'lt', b: { k: 'll', n: 20 } }] } } }));
  const g = O.fieldsOf(r);
  eq(g.filter((x) => x.id === 'n:20').length, 1, 'cùng chu kỳ chỉ một dòng');
  const c = O.applyTo(r, { 'n:20': 30, 'c:entry:1:b': 60, 'r:maxPositions': 8 });
  eq(c.rules.entry.conds[0].b.n, 30); eq(c.rules.exit.conds[0].b.n, 30); eq(c.rules.entry.conds[1].b.v, 60); eq(c.positionPct, 12); eq(r.rules.entry.conds[0].b.n, 20, 'không sửa bản gốc');
});
test('Lưới đủ khi ít, bốc mẫu cố định khi nhiều; bộ không hợp lệ bị bỏ', () => {
  const f = [{ id: 'a', label: 'A', min: 0, max: 99, from: 1, to: 5, by: 1 }, { id: 'b', label: 'B', min: 0, max: 99, from: 10, to: 40, by: 10 }, { id: 'c', label: 'C', min: 0, max: 99, from: 0, to: 9, by: 1 }];
  eq(O.combos(f.slice(0, 2), 60).list.length, 20);
  const s = O.combos(f, 60); eq(s.total, 200); eq(s.list.length, 60); eq(new Set(s.list.map((x) => JSON.stringify(x))).size, 60);
  eq(JSON.stringify(O.combos(f, 60).list), JSON.stringify(s.list), 'lần nào cũng như nhau');
  throws(() => O.combos([], 60), /ít nhất một/); throws(() => O.valuesOf({ id: 'a', label: 'A', min: 0, max: 99, from: 1, to: 50, by: 1 }), /tối đa 12/); throws(() => O.valuesOf({ id: 'a', label: 'A', min: 0, max: 99, from: '', to: 5, by: 1 }), /nhập đủ/);
  eq(O.applyTo(Q.normalizeConfig(base), { 'p:fast': 60, 'p:slow': 50 }), null);
});
// Bộ chạy giả: lợi nhuận phiên = mu(bộ) + phần chung + nhiễu riêng.
function fake(list, T, mu, common, own) {
  const cm = Array.from({ length: T }, () => gauss() * common);
  return list.map((c, i) => { const r = new Float64Array(T); for (let t = 1; t < T; t++) r[t] = mu(c, t) + cm[t] + gauss() * own; return { r: r, entries: Array.from({ length: 60 }, (_, k) => Math.floor(k * T / 60)), m: { cagr: 0 } }; });
}
const F2 = [{ id: 'x', label: 'X', min: 0, max: 99, from: 1, to: 6, by: 1 }, { id: 'y', label: 'Y', min: 0, max: 99, from: 1, to: 6, by: 1 }];
const G = O.combos(F2, 100).list, T = 1000, times = Array.from({ length: T }, (_, i) => T0 + i * DAY * 1.45);
test('Toàn nhiễu: không bao giờ khuyên đổi, xác suất khớp quá mức quanh 50%', () => {
  let p = 0, okCount = 0;
  for (let k = 0; k < 20; k++) { const r = O.analyse(fake(G, T, () => 0, 0.004, 0.008), G, F2, times, 0, 252); p += r.pbo.p; if (r.level === 'ok') okCount++; }
  ok(p / 20 > 0.35 && p / 20 < 0.65, 'PBO trung bình ' + (p / 20).toFixed(2)); ok(okCount <= 1, okCount + '/20 lần khuyên nhầm');
});
test('Có vùng tốt thật: tìm đúng vùng, qua các phép kiểm', () => {
  let hit = 0, good = 0;
  for (let k = 0; k < 10; k++) {
    const r = O.analyse(fake(G, T, (c) => 0.0022 * Math.exp(-((c.x - 4) ** 2 + (c.y - 3) ** 2) / 3) - 0.0002, 0.003, 0.006), G, F2, times, 0, 252);
    if (Math.abs(r.best.v.x - 4) <= 1 && Math.abs(r.best.v.y - 3) <= 1) hit++; if (r.level === 'ok') good++;
  }
  ok(hit >= 9, 'đúng vùng ' + hit + '/10'); ok(good >= 8, 'khuyên dùng ' + good + '/10');
});
test('Một đỉnh nhọn giữa vùng xấu không được chọn thay vùng tốt đều', () => {
  const r = O.analyse(fake(G, T, (c) => (c.x === 1 && c.y === 6 ? 0.0026 : c.x >= 4 && c.y <= 3 ? 0.0018 : -0.0012), 0.002, 0.004), G, F2, times, 0, 252);
  ok(r.best.v.x >= 4 && r.best.v.y <= 3, 'chọn ' + JSON.stringify(r.best.v));
});
test('Không nhìn trước: đổi số liệu tương lai không đổi bộ đã chọn cho đoạn trước', () => {
  const a = fake(G, T, () => 0.0003, 0.004, 0.008), r1 = O.analyse(a, G, F2, times, 0, 252);
  a.forEach((x) => { for (let t = 600; t < T; t++) x.r[t] = gauss() * 0.02; });
  const r2 = O.analyse(a, G, F2, times, 0, 252);
  [0, 1, 2].forEach((k) => eq(r2.folds[k].pick, r1.folds[k].pick, 'đoạn ' + k)); // ba đoạn đầu chọn bằng dữ liệu tới phiên 600
});
test('Quá ngắn hoặc quá ít bộ thì báo rõ', () => { throws(() => O.analyse(fake(G, 100, () => 0, 0.01, 0.01), G, F2, times.slice(0, 100), 0, 252), /200 phiên/); });
console.log('\n' + (n - bad) + '/' + n + ' bài kiểm tra đạt.');
process.exit(bad ? 1 : 0);
