// Kiểm thử js/formula.js: cú pháp, kết quả khớp chỉ báo có sẵn, không nhìn trước, báo lỗi dễ hiểu.
const path = require('path');
globalThis.window = globalThis;
['indicators', 'backtest', 'edge', 'formula', 'quant', 'quant-opt'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
const F = VST.formula, Q = VST.quant, I = VST.indicators;
let n = 0, bad = 0;
const test = (name, fn) => { n++; try { fn(); console.log('  ✓ ' + name); } catch (e) { bad++; console.log('  ✗ ' + name + ' — ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' mong đợi ' + b + ', nhận ' + a); };
const ok = (v, m) => { if (!v) throw new Error(m || 'sai'); };
const throws = (code, re) => { try { F.compile(code); } catch (e) { ok(re.test(e.message), 'lỗi khác: ' + e.message); return; } throw new Error('mong đợi báo lỗi: ' + code); };
let seed = 5; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
let p = 30; const bars = Array.from({ length: 400 }, (_, i) => { const o = p * (1 + (rnd() - 0.5) * 0.01); p = Math.max(5, p * (1 + (rnd() - 0.49) * 0.04)); return { time: 1640970000 + i * 86400, open: o, close: p, high: Math.max(o, p) * 1.004, low: Math.min(o, p) * 0.996, volume: Math.round(1e5 + rnd() * 1e6) }; });
const val = (expr, extra) => F.compile((extra || '') + 'x = ' + expr + '\nmua = x > 0\nban = x < 0').run(bars, { index: bars }).vars.x;
const same = (a, b, m) => { a.forEach((v, i) => { const w = b[i] == null ? NaN : b[i]; if (!(v !== v && w !== w) && Math.abs(v - w) > 1e-7 * Math.max(1, Math.abs(w))) throw new Error(m + ' phiên ' + i + ': ' + v + ' khác ' + w); }); };
const col = (k) => bars.map((b) => b[k]), C = col('close');

test('Kết quả khớp chỉ báo của web', () => {
  same(val('ma(close, 20)'), I.sma(C, 20), 'ma'); same(val('ema(close, 13)'), I.ema(C, 13), 'ema'); same(val('rsi(14)'), I.rsi(C, 14), 'rsi'); same(val('rsi(close, 9)'), I.rsi(C, 9), 'rsi 9');
  same(val('hhv(high, 20)'), I.highest(col('high'), 20), 'hhv'); same(val('llv(low, 10)'), I.lowest(col('low'), 10), 'llv'); same(val('bbtop(20, 2)'), I.bollinger(C, 20, 2).upper, 'bb');
  same(val('atr()'), I.atr(col('high'), col('low'), C, 14), 'atr'); same(val('adx(14)'), I.dmi(col('high'), col('low'), C, 14).adx, 'adx'); same(val('macd() - signal()'), I.macd(C, 12, 26, 9).hist, 'macd'); same(val('roc(close, 20)'), I.roc(C, 20), 'roc');
  same(val('stdev(close, 20)').map((v, i) => val('ma(close, 20)')[i] + 2 * v), I.bollinger(C, 20, 2).upper, 'stdev');
});
test('Lùi phiên, cắt lên, đếm, tên tự đặt, chữ có dấu, chú thích, xuống dòng', () => {
  same(val('close[1]'), C.map((_, i) => (i ? C[i - 1] : null)), '[1]'); same(val('ref(close, -3)'), C.map((_, i) => (i >= 3 ? C[i - 3] : null)), 'ref');
  same(val('hhv(high, 20)[1]'), C.map((_, i) => (i >= 20 ? Math.max(...col('high').slice(i - 20, i)) : null)), 'đỉnh trước');
  const m = I.sma(C, 10); same(val('cross(close, ma(close, 10))'), C.map((c, i) => (i > 0 && m[i - 1] != null && c > m[i] && C[i - 1] <= m[i - 1] ? 1 : 0)), 'cross');
  eq(val('count(close > 0, 5)')[10], 5); eq(val('barssince(close > 1000000)').every((v) => v !== v), true);
  const f = F.compile('Đỉnh_cũ = hhv(high, 20)[1] // ghi chú\nmua = close > đỉnh_cũ và\n  volume > ma(volume, 20)\nbán = close < ma(close, 20) hoặc rsi(14) > 80');
  const r = f.run(bars, {}); ok(r.entry.some(Boolean) && r.exit.some(Boolean)); eq(f.src.ban, 'close < ma(close, 20) hoặc rsi(14) > 80'); eq(f.src.mua.replace(/\s+/g, ' '), 'close > đỉnh_cũ và volume > ma(volume, 20)');
});
test('Thứ tự phép tính', () => { eq(val('2 + 3 * 4 - 6 / 2'), 11); eq(val('-2 * (1 + 2)'), -6); eq(val('1 > 2 or 3 > 2 and 1 > 2'), 0); eq(val('not 1 > 2 and 2 > 1'), 1); });
test('Cùng tín hiệu với chiến lược MA cắt nhau có sẵn', () => {
  const a = Q.signalFn({ mode: 'preset', strategy: 'maCross', params: { fast: 20, slow: 50 } }).fn(bars, {}), b = F.compile('mua = cross(ma(close,20), ma(close,50))\nban = cross(ma(close,50), ma(close,20))').run(bars, {});
  let k = 0; bars.forEach((_, i) => { if (!!a.entry[i] !== b.entry[i] && i > 50) k++; }); eq(k, 0, 'số phiên lệch');
});
test('Không nhìn trước: cắt bớt tương lai thì tín hiệu quá khứ không đổi', () => {
  F.SAMPLES.concat([{ code: 'mua = barssince(cross(close, ma(close,20))) < 3 and valuewhen(rsi(14) < 40, close) < close and obv() > ma(obv(), 20)\nban = mfi(14) > 80 or stoch() > 90 or iif(close > open, 0, 1) and count(close < open, 5) >= 3' }]).forEach((s) => {
    const f = F.compile(s.code), a = f.run(bars, { index: bars }), b = f.run(bars.slice(0, 250), { index: bars.slice(0, 250) });
    for (let i = 0; i < 250; i++) if (a.entry[i] !== b.entry[i] || a.exit[i] !== b.exit[i]) throw new Error('phiên ' + i);
    ok(f.lookback() > 10);
  });
  throws('mua = ref(close, 1) > close\nban = close < 1', /tương lai/); throws('mua = close[-1] > close\nban = close < 1', /ngoặc vuông/);
});
test('Lỗi có số dòng và gợi ý', () => {
  throws('', /Chưa có công thức/); throws('mua = close > 1', /chưa có dòng "ban/); throws('mua = close > sam(close, 20)\nban = close < 1', /Dòng 1: không có hàm "sam".*"sum"|"ma"/);
  throws('mua = clsoe > 1\nban = close < 1', /Có phải "close"/); throws('mua = close > ma(close, 20\nban = close < 1', /thiếu dấu \)/); throws('mua = close > ma(close)\nban = close < 1', /cần 2 giá trị, đang có 1/);
  throws('n = 20\nmua = close > ma(close, volume)\nban = close < 1', /Dòng 2.*số cố định/); throws('mua = close > ma(close, 2.5)\nban = close < 1', /số nguyên/); throws('mua = close > 1 close < 2\nban = close < 1', /thừa "close"/);
  throws('mua = 40 < rsi(14) < 70\nban = close < 1', /and/); throws('close = 5\nmua = close > 1\nban = close < 1', /tên có sẵn/); throws('mua = close > 1,5\nban = close < 1', /dấu chấm/); throws('mua = constructor(1) > 1\nban = close < 1', /không có hàm/); throws('mua = window > 1\nban = close < 1', /không hiểu/);
});
test('Dùng trong backtest, cấu hình lưu và tối ưu tham số', () => {
  const c = Q.normalizeConfig({ mode: 'formula', code: F.SAMPLES[0].code, universe: 'vn30', capital: 1e8 }); eq(c.mode, 'formula'); ok(/Công thức, mua/.test(Q.describe(c)));
  const f = VST.quantOpt.fieldsOf(c); ok(f.some((x) => x.id === 'f:n' && x.int) && f.some((x) => x.id === 'f:he_so' && !x.int));
  const d = VST.quantOpt.applyTo(c, { 'f:n': 30, 'f:he_so': 1.2 }); eq(F.compile(d.code).params.map((x) => x.value).join(), '30,1.2'); ok(/đỉnh n phiên trước/.test(d.code), 'giữ ghi chú');
  const r = Q.portfolio({ symbols: ['AAA'], bars: { AAA: bars } }, { def: Q.defOf(c), capital: 1e8, start: bars[60].time, maxPositions: 1, positionPct: 1 }); ok(r.trades.length > 0);
});
test('Đo công thức lọc: đúng với cách tính tay, ngẫu nhiên thì không kết luận hơn, có lợi thế thật thì nhận ra', () => {
  require(path.join(__dirname, '../js/scan-formula.js'));
  const S = VST.scanFormula, gen = (plant) => { const o = {}; for (let k = 0; k < 120; k++) { let q = 20, push = 0; o['S' + k] = Array.from({ length: 280 }, (_, i) => { const v = rnd() < 0.04 ? 9e6 : 1e6, a = q; q = q * (1 + (rnd() - 0.5) * 0.03 + (push > 0 ? 0.006 : 0)); push = plant && v > 5e6 ? 10 : push - 1; return { time: 1700000000 + i * 86400, open: a, close: q, high: Math.max(a, q), low: Math.min(a, q), volume: v }; }); } return o; };
  const code = 'loc = volume > 5000000';
  let hi = 0; for (let k = 0; k < 10; k++) if (S.verdict(S.study(code, gen(false))).cls === 'up') hi++; ok(hi <= 1, 'ngẫu nhiên mà báo hơn ' + hi + '/10');
  const r = S.study(code, gen(true)), x = r.holds[1]; ok(x.diff > 0.02 && x.t > 4, JSON.stringify(x)); eq(S.verdict(r).cls, 'up');
  // Hai mã, đối chiếu tay: lãi từ mở cửa phiên sau tới đóng cửa sau h phiên, trừ trung bình rổ cùng phiên.
  const two = gen(false), bb = { A: two.S0, B: two.S1 }, y = S.study(code, bb, null, { holds: [5], cost: 0 }).holds[0]; let c = 0, sum = 0, dif = 0;
  ['A', 'B'].forEach((s) => { const b = bb[s], o = bb[s === 'A' ? 'B' : 'A']; for (let i = 20; i + 5 < 280; i++) if (b[i].volume > 5e6 && !(b[i - 1].volume > 5e6)) { const g = b[i + 5].close / b[i + 1].open - 1, h = o[i + 5].close / o[i + 1].open - 1; c++; sum += g; dif += g - (g + h) / 2; } });
  eq(y.n, c); ok(Math.abs(y.avg - sum / c) < 1e-12 && Math.abs(y.diff - dif / c) < 1e-12);
  eq(S.verdict(S.study('loc = close > 1', two)).cls, 'dim');
});
test('Công thức lọc mã: dòng loc, cột, mẫu, mã đạt', () => {
  require(path.join(__dirname, '../js/scan-formula.js'));
  const f = F.compile('n = 10\nx = roc(close, n)\ntang = close > open\nloc = tang and x > -100', 'scan'); eq(f.cols.map((c) => c.label).join(), 'x'); eq(f.params.length, 1);
  const r = VST.scanFormula.test(f.code, { A: bars, B: bars.slice(0, 5) }); const l = bars[399]; eq(!!r.ok.A, l.close > l.open); eq(!!r.ok.B, false); ok(Math.abs(r.vals.A[0] - (l.close / bars[389].close - 1) * 100) < 1e-9); eq(r.vals.B[0], null);
  F.SCANS.forEach((s) => { const g = F.compile(s.code, 'scan'); g.run(bars, {}); F.compile(g.strategy()); });
  eq(F.compile('n = 5\nLọc = close > ma(close, n) // hỏi loc', 'scan').strategy(), 'n = 5\nmua = close > ma(close, n) // hỏi loc\nban = close < ma(close, 20)');
  eq(F.compile('loc = close > 1\nban = close < 1', 'scan').strategy(), 'mua = close > 1\nban = close < 1');
  try { F.compile('mua = close > 1', 'scan'); throw new Error('không báo lỗi'); } catch (e) { ok(/loc = /.test(e.message), e.message); }
  eq(F.compile('loc = close\nmua = loc > 1\nban = loc < 1').cols.length, 1, 'loc là tên thường ở Quant');
});
console.log('\n' + (n - bad) + '/' + n + ' bài kiểm tra đạt.');
process.exit(bad ? 1 : 0);
