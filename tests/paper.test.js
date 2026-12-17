// Kiểm thử js/paper.js (danh mục giả lập): node tests/paper.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'backtest.js'));
require(path.join(__dirname, '..', 'js', 'paper.js'));
const paper = globalThis.VST.paper;
const bt = globalThis.VST.backtest;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function throwsMsg(fn, re) {
  try { fn(); } catch (e) { if (e.name === 'PaperError' && re.test(e.message)) return; throw new Error('sai lỗi: ' + e.message); }
  throw new Error('không ném lỗi');
}

const NOW = paper.dateToTime('2026-10-20') + 12 * 3600;
const OPTS = { maxSymbols: 10, isSymbol: (s) => s !== 'XYZ', now: NOW };
const base = { strategy: 'rsi', params: {}, symbols: 'hpg, FPT hpg', capital: 100e6, start: '2026-10-01' };

test('ngày VN ↔ Unix', function () {
  const t = paper.dateToTime('2026-10-20');
  eq(t, Date.UTC(2026, 9, 19, 17) / 1000);
  eq(paper.timeToDate(t), '2026-10-20');
  eq(paper.timeToDate(t + 86399), '2026-10-20');
  eq(paper.dateToTime('2026-02-30'), null);
});

test('normalize: mã viết hoa, bỏ trùng, tham số mặc định', function () {
  const c = paper.normalize(base, OPTS);
  eq(c.symbols.join(','), 'HPG,FPT');
  eq(c.params.period, 14);
  eq(c.stopLoss, 0);
  eq(c.start, '2026-10-01');
});

test('normalize: báo lỗi tiếng Việt', function () {
  throwsMsg(() => paper.normalize(Object.assign({}, base, { strategy: 'abc' }), OPTS), /chiến lược/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { symbols: '' }), OPTS), /ít nhất một mã/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { symbols: 'HPG XYZ' }), OPTS), /XYZ/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { capital: 1e6 }), OPTS), /tối thiểu/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { start: '2026-12-01' }), OPTS), /sau hôm nay/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { params: { buyBelow: 80, sellAbove: 70 } }), OPTS), /Ngưỡng mua/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { params: { period: 999 } }), OPTS), /Chu kỳ RSI/);
  throwsMsg(() => paper.normalize(Object.assign({}, base, { stopLoss: 150 }), OPTS), /Cắt lỗ/);
  const many = Array.from({ length: 11 }, (_, i) => 'A' + String(i).padStart(2, '0')).join(' ');
  throwsMsg(() => paper.normalize(Object.assign({}, base, { symbols: many }), OPTS), /tối đa 10/);
});

// Nến giả theo ngày từ 2026-09-01; giá lên xuống theo hình sin để RSI cắt ngưỡng.
function mkBars(seed) {
  const out = [];
  let t = paper.dateToTime('2026-03-02') + 2 * 3600;
  for (let i = 0; i < 160; i++, t += 86400) {
    const c = 20 + 4 * Math.sin((i + seed) / 6) + i * 0.01;
    out.push({ time: t, open: +(c - 0.1).toFixed(2), high: c + 0.3, low: c - 0.3, close: +c.toFixed(2), volume: 1e5 });
  }
  return out;
}

test('simulate: chia vốn đều, cộng giá trị, khớp với từng mã', function () {
  const cfg = paper.normalize(Object.assign({}, base, { symbols: 'HPG FPT VNM', capital: 100000000, start: '2026-05-01',
    params: { period: 5, buyBelow: 35, sellAbove: 65 } }), OPTS);
  const bars = { HPG: mkBars(0), FPT: mkBars(7), VNM: mkBars(15) };
  const sim = paper.simulate(cfg, bars, mkBars(3));
  const sum = paper.summarize(sim);
  eq(sim.slices[0].capital, 33333333);
  eq(sim.spare, 1);
  // Giá trị cuối = tổng giá trị cuối của từng mã chạy riêng + phần lẻ.
  let expect = 1;
  ['HPG', 'FPT', 'VNM'].forEach(function (s) {
    const b = bars[s];
    const si = b.findIndex((x) => x.time >= paper.dateToTime('2026-05-01'));
    const r = bt.run(b, { strategy: 'rsi', params: cfg.params, capital: 33333333, startIndex: si });
    expect += r.equity[r.equity.length - 1].value;
  });
  eq(Math.round(sim.equity[sim.equity.length - 1].value), Math.round(expect), 'giá trị cuối');
  eq(Math.round(sum.nav), Math.round(expect), 'NAV');
  if (!(sum.trades.length > 0)) throw new Error('phải có giao dịch đã đóng');
  eq(Math.round(sum.pnl), Math.round(sum.realized + sum.unrealized), 'lãi/lỗ = đã chốt + tạm tính');
  if (sum.benchPct == null) throw new Error('thiếu so sánh VN-Index');
});

test('summarize: giá realtime ghi đè giá vị thế', function () {
  const cfg = paper.normalize(Object.assign({}, base, { symbols: 'HPG', start: '2026-05-01', params: { period: 5, buyBelow: 35, sellAbove: 99 } }), OPTS);
  const sim = paper.simulate(cfg, { HPG: mkBars(0) }, null);
  const s0 = paper.summarize(sim);
  eq(s0.positions.length, 1, 'có vị thế mở');
  const p = s0.positions[0];
  const s1 = paper.summarize(sim, { HPG: p.price + 1 });
  eq(s1.nav - s0.nav, p.shares * 1000, 'NAV tăng đúng 1 nghìn × số cp');
  eq(s1.benchPct, null);
});

test('simulate: mã lỗi và mã chưa có phiên', function () {
  const cfg = paper.normalize(Object.assign({}, base, { symbols: 'HPG FPT', start: '2026-10-20' }), OPTS);
  const sim = paper.simulate(cfg, { HPG: mkBars(0), FPT: new Error('x') }, null);
  const s = paper.summarize(sim);
  eq(s.waiting.join(), 'HPG');
  eq(s.errors.length, 1);
  eq(s.nav, cfg.capital, 'chưa giao dịch: NAV = vốn');
  eq(s.pnl, 0);
});

const DERIV = { multiplier: 100000, margin: 0.2, feePerContract: 20000, taxRate: 0.001,
  contracts: [{ symbol: 'VN30F1M', name: 'x' }] };

test('normalize: nhận mã phái sinh VN30F1M', function () {
  const c = paper.normalize(Object.assign({}, base, { symbols: 'vn30f1m HPG' }),
    Object.assign({}, OPTS, { isSymbol: (s) => s === 'HPG' || bt.isDerivative(s, DERIV) }));
  eq(c.symbols.join(','), 'VN30F1M,HPG');
});

test('simulate: phái sinh tính theo hợp đồng, ký quỹ; NAV khớp đường giá trị', function () {
  const cfg = paper.normalize(Object.assign({}, base, { symbols: 'VN30F1M', capital: 200e6, start: '2026-05-01',
    params: { period: 5, buyBelow: 35, sellAbove: 65 } }), OPTS);
  const fut = mkBars(0).map((b) => ({ time: b.time, open: b.open * 75, high: b.high * 75, low: b.low * 75, close: b.close * 75, volume: 1 }));
  const sim = paper.simulate(cfg, { VN30F1M: fut }, null, { derivatives: DERIV });
  const sl = sim.slices[0];
  eq(sl.derivative, true);
  eq(sl.costs.lotSize, 1);
  const s = paper.summarize(sim);
  if (!s.trades.length && !s.positions.length) throw new Error('không có giao dịch');
  (s.trades.concat(s.positions)).forEach((t) => { if (t.shares > 200e6 / (1200 * 1e5 * 0.2) || t.shares < 1) throw new Error('số HĐ ' + t.shares); });
  if (Math.abs(s.nav - sim.equity[sim.equity.length - 1].value) > 1) throw new Error('NAV lệch ' + s.nav);
  eq(s.short.length, 0);
  const small = paper.simulate(Object.assign({}, cfg, { capital: 10e6 }), { VN30F1M: fut }, null, { derivatives: DERIV });
  eq(paper.summarize(small).short.join(), 'VN30F1M', 'vốn không đủ 1 HĐ');
});

test('simulate: phái sinh bán khống, vị thế short tính lãi khi giá giảm', function () {
  const cfg = paper.normalize(Object.assign({}, base, { symbols: 'VN30F1M', capital: 200e6, start: '2026-05-01', direction: 'both',
    params: { period: 5, buyBelow: 35, sellAbove: 65 } }), OPTS);
  eq(cfg.direction, 'both');
  eq(paper.normalize(base, OPTS).direction, 'long', 'mặc định chỉ mua');
  const fut = mkBars(0).map((b) => ({ time: b.time, open: b.open * 75, high: b.high * 75, low: b.low * 75, close: b.close * 75, volume: 1 }));
  const sim = paper.simulate(cfg, { VN30F1M: fut }, null, { derivatives: DERIV });
  const s = paper.summarize(sim);
  if (!s.trades.some((t) => t.side === 'short')) throw new Error('không có giao dịch short');
  if (Math.abs(s.nav - sim.equity[sim.equity.length - 1].value) > 1) throw new Error('NAV lệch');
  const p = s.positions[0];
  if (p) {
    const up = paper.summarize(sim, { VN30F1M: p.price + 10 });
    const dPnl = up.positions[0].pnl - p.pnl;
    eq(Math.round(dPnl), (p.side === 'short' ? -1 : 1) * p.shares * 10 * 100000, 'giá realtime +10 điểm');
  }
});

test('Nhóm G: chiến lược chỉ phái sinh từ chối mã cổ phiếu; basis dùng VN30 cho mã phái sinh', function () {
  const isD = (s) => bt.isDerivative(s, DERIV);
  const o = Object.assign({}, OPTS, { isSymbol: (s) => s === 'HPG' || isD(s), isDerivative: isD });
  throwsMsg(() => paper.normalize(Object.assign({}, base, { strategy: 'basis', symbols: 'VN30F1M HPG' }), o), /chỉ dùng cho hợp đồng tương lai.*HPG/);
  const cfg = paper.normalize(Object.assign({}, base, { strategy: 'basis', symbols: 'VN30F1M', capital: 200e6, start: '2026-05-01' }), o);
  const fut = mkBars(0).map((b) => ({ time: b.time, open: b.open * 75, high: b.high * 75, low: b.low * 75, close: b.close * 75, volume: 1 }));
  const noIdx = paper.simulate(cfg, { VN30F1M: fut }, null, { derivatives: DERIV });
  eq(noIdx.slices[0].status, 'error');
  if (!/VN30/.test(noIdx.slices[0].error)) throw new Error('thiếu VN30 phải báo lỗi: ' + noIdx.slices[0].error);
  const vn30 = fut.map((b, i) => Object.assign({}, b, { close: b.close - 3 + (i % 5) }));
  const sim = paper.simulate(cfg, { VN30F1M: fut }, null, { derivatives: DERIV, vn30: vn30 });
  eq(sim.slices[0].status, 'ok');
  // Không có isDerivative (đọc cấu hình cũ): mã cổ phiếu chạy chiến lược phái sinh → mã đó báo lỗi, không làm hỏng cả danh mục.
  const mixed = paper.normalize(Object.assign({}, base, { strategy: 'basis', symbols: 'VN30F1M HPG', capital: 200e6, start: '2026-05-01' }), OPTS);
  const ms = paper.simulate(mixed, { VN30F1M: fut, HPG: mkBars(0) }, null, { derivatives: DERIV, vn30: vn30 });
  eq(ms.slices[1].status, 'error');
  eq(ms.slices[0].status, 'ok');
});

// Danh mục chứng khoán Mỹ (us-paper.html): vốn USD, mã 2 ký tự, chiến lược giới hạn, config.market = 'us'.
const US_OPTS = {
  maxSymbols: 10, market: 'us', now: NOW, isSymbol: (s) => ['AAPL', 'BRKB', 'GE'].indexOf(s) >= 0, isDerivative: () => false,
  allowStrategy: (id) => id !== 'basis', minCapital: 100, maxCapital: 1e9, fmtCapital: (v) => v + ' USD',
};

test('Mỹ: chuẩn hóa có market us, nhận mã 2 ký tự, vốn theo USD', function () {
  const c = paper.normalize({ strategy: 'rsi', symbols: 'aapl ge', capital: 1000, start: '2026-10-01' }, US_OPTS);
  eq(c.market, 'us');
  eq(c.symbols.join(','), 'AAPL,GE');
  eq(c.capital, 1000);
  throwsMsg(() => paper.normalize({ strategy: 'rsi', symbols: 'AAPL GE', capital: 150, start: '2026-10-01' }, US_OPTS), /100 USD cho mỗi mã \(2 mã\)/);
  throwsMsg(() => paper.normalize({ strategy: 'rsi', symbols: 'TSLA', capital: 1000, start: '2026-10-01' }, US_OPTS), /Không tìm thấy mã: TSLA/);
  throwsMsg(() => paper.normalize({ strategy: 'basis', symbols: 'AAPL', capital: 1000, start: '2026-10-01' }, US_OPTS), /chiến lược hợp lệ/);
});

test('Việt Nam: cấu hình không có trường market', function () {
  eq(paper.normalize(base, OPTS).market, undefined);
});

test('Mỹ: simulate dùng phí riêng (lô 1 cổ phiếu, không thuế)', function () {
  const bars = [];
  for (let i = 0; i < 120; i++) bars.push({ time: paper.dateToTime('2026-05-01') + i * 86400, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 1000 });
  const cfg = paper.normalize({ strategy: 'maCross', symbols: 'AAPL', capital: 1000, start: '2026-06-01' }, US_OPTS);
  const usCosts = { buyFee: 0.0005, sellFee: 0.0005, sellTax: 0, settleDays: 0, shortable: true, unit: 1, margin: 1, feePerUnit: 0, lotSize: 1 };
  const sim = paper.simulate(cfg, { AAPL: bars }, null, { costsFor: () => usCosts });
  eq(sim.slices[0].costs.lotSize, 1);
  eq(sim.slices[0].costs.sellTax, 0);
  eq(sim.slices[0].short, false, '1.000 USD đủ mua ít nhất 1 cổ phiếu');
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
