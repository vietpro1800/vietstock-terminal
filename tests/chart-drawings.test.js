// Kiểm thử bộ công cụ vẽ (js/chart-drawings.js) trên thư viện biểu đồ giả: mọi hình vẽ được ở mọi bước chạm,
// hình trả về hợp lệ (loại đã biết, tọa độ là số). Chạy: node tests/chart-drawings.test.js
const path = require('path');
globalThis.window = globalThis;
const REG = [];
globalThis.klinecharts = { registerOverlay(o) { REG.push(o); } };
require(path.join(__dirname, '..', 'js', 'chart-drawings.js'));
const D = VST.chartDraw;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e.message)); }
}
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong ' + b + ', nhận ' + a); }

const list = [];
for (let i = 0; i < 200; i++) {
  const c = 20 + Math.sin(i / 9) * 3 + i * 0.02;
  list.push({ timestamp: Date.UTC(2026, 0, 1) + i * 86400000, open: c - 0.2, close: c, high: c + 0.5, low: c - 0.6, volume: 1e5 + (i % 7) * 1e4 });
}
const W = 900, H = 500;
const chart = {
  getDataList: () => list, getSymbol: () => ({ pricePrecision: 2 }), getIndicators: () => [],
  getVisibleRange: () => ({ from: 0, to: 200, realFrom: 0, realTo: 200 }),
};
const xAxis = { convertToPixel: (i) => i * (W / 200) };
const yAxis = { convertToPixel: (v) => H - (v - 10) * 25, isInCandle: () => true };
const SAMPLE = [{ x: 100, y: 300 }, { x: 250, y: 150 }, { x: 380, y: 260 }, { x: 470, y: 120 }, { x: 560, y: 330 }, { x: 660, y: 180 }, { x: 760, y: 280 }];
const KNOWN = { line: 1, polygon: 1, rect: 1, circle: 1, text: 1, arc: 1 };

function checkNums(o, where) {
  Object.keys(o).forEach((k) => {
    const v = o[k];
    if (typeof v === 'number' && !isFinite(v)) throw new Error(where + ': ' + k + ' không phải số hữu hạn');
    if (v && typeof v === 'object') checkNums(v, where + '.' + k);
  });
}

function figuresOf(ov, n, extra) {
  const coords = SAMPLE.slice(0, n);
  const points = coords.map((c, k) => ({ dataIndex: Math.round(c.x / (W / 200)), timestamp: list[Math.round(c.x / (W / 200))].timestamp, value: 10 + (H - c.y) / 25 }));
  const overlay = Object.assign({ name: ov.name, points: points, styles: { line: { color: '#2962ff', size: 1, style: 'solid' } }, extendData: null, paneId: 'candle_pane' }, extra || {});
  let figs = ov.createPointFigures({ chart: chart, overlay: overlay, coordinates: coords, bounding: { width: W, height: H, left: 0, top: 0 }, xAxis: xAxis, yAxis: yAxis });
  if (!Array.isArray(figs)) figs = [figs];
  figs.forEach((f, k) => {
    if (!f || !KNOWN[f.type]) throw new Error(ov.name + ' (' + n + ' điểm): hình ' + k + ' loại lạ ' + (f && f.type));
    checkNums(f.attrs, ov.name + '.attrs');
  });
  return figs;
}

test('đăng ký đủ hình, tên không trùng (cũ 15 + mới ≥ 45)', function () {
  const names = REG.map((o) => o.name);
  if (new Set(names).size !== names.length) throw new Error('trùng tên');
  if (names.length < 60) throw new Error('chỉ có ' + names.length);
  if (D.names.length !== names.length) throw new Error('names lệch');
});

test('mọi hình vẽ được ở mọi bước chạm, đủ điểm thì có nét', function () {
  REG.forEach((ov) => {
    const total = Math.max(2, (ov.totalStep || 2) - 1);
    for (let n = 1; n <= Math.min(total, SAMPLE.length); n++) figuresOf(ov, n);
    if (ov.drawingMode === 'continuous') { if (!figuresOf(ov, 5).length) throw new Error(ov.name + ' không vẽ'); return; }
    if (!figuresOf(ov, Math.min(total, SAMPLE.length)).length) throw new Error(ov.name + ' không có hình khi đủ điểm');
  });
});

test('hình chữ hiện nội dung người dùng nhập', function () {
  ['vstNote', 'vstCallout', 'vstSignpost', 'vstEmoji', 'vstPriceNote'].forEach((name) => {
    const ov = REG.find((o) => o.name === name);
    const figs = figuresOf(ov, Math.max(1, ov.totalStep - 1), { extendData: { text: 'Mua thêm' } });
    if (!figs.some((f) => f.type === 'text' && String(f.attrs.text).indexOf('Mua thêm') >= 0)) throw new Error(name);
  });
});

test('tính toán: elip, cung, xoắn ốc, tỷ lệ nhịp, khoảng giá / thời gian, VWAP neo, hồ sơ KL vùng chọn', function () {
  const e = D.calc.ellipse({ x: 0, y: 0 }, { x: 20, y: 10 }, 4);
  near(e[0].x, 20); near(e[0].y, 5); near(e[1].x, 10, 1e-9); near(e[1].y, 10);
  const a = D.calc.arcPoints({ x: 0, y: 0 }, 10, 0, Math.PI / 2, 2);
  near(a[2].x, 0, 1e-9); near(a[2].y, 10);
  const s = D.calc.goldenSpiral({ x: 0, y: 0 }, { x: 10, y: 0 }, 1, 400);
  if (!s.some((p) => Math.abs(Math.hypot(p.x, p.y) - 10) < 0.5)) throw new Error('xoắn ốc không qua điểm 2');
  near(D.calc.legRatio(10, 20, 20, 13.82), 0.618, 1e-9);
  const pr = D.calc.priceRange(20, 22, 0.05);
  near(pr.diff, 2); near(pr.pct, 10); near(pr.ticks, 40);
  const dr = D.calc.dateRange(list, 10, 5);
  near(dr.bars, 5); near(dr.days, 5); near(dr.volume, list.slice(5, 11).reduce((t, b) => t + b.volume, 0));
  const vw = D.calc.anchoredVwap(list, 190);
  near(vw[0].v, (list[190].high + list[190].low + list[190].close) / 3);
  if (vw.length !== 10) throw new Error('VWAP sai độ dài');
  const rp = D.calc.rangeProfile(list, 0, 99, 20);
  near(rp.tot.reduce((t, x) => t + x, 0), list.slice(0, 100).reduce((t, b) => t + b.volume, 0), 1e-3);
  if (!(rp.val <= rp.pocPrice && rp.pocPrice <= rp.vah)) throw new Error('VAL ≤ POC ≤ VAH');
  const bz = D.calc.bezier({ x: 0, y: 0 }, { x: 5, y: 10 }, { x: 10, y: 0 }, null, 2);
  near(bz[1].x, 5); near(bz[1].y, 5);
});

test('calc.size: khối lượng theo vốn và % rủi ro (lô 100, giá nghìn đồng)', function () {
  // Vốn 100 triệu, rủi ro 1% = 1 triệu; mua 25, cắt lỗ 24 → 1.000 đ/CP → 1.000 CP; mục tiêu 28 → lãi 3 triệu.
  const z = D.calc.size('long', 25, 28, 24, { capital: 1e8, riskPct: 1, unit: 1000, lot: 100 });
  near(z.qty, 1000); near(z.risk, 1e6); near(z.reward, 3e6); near(z.value, 25e6);
  // Cắt lỗ sát: không mua quá vốn (100 triệu / 25.000 = 4.000 CP).
  near(D.calc.size('long', 25, 26, 24.99, { capital: 1e8, riskPct: 1, unit: 1000, lot: 100 }).qty, 4000);
  // Bán khống: cắt lỗ phía trên.
  near(D.calc.size('short', 100, 90, 105, { capital: 10000, riskPct: 2, unit: 1, lot: 1 }).qty, 40);
  // Được lẻ (coin): 1.000 $ × 1% / 500 $ = 0,02.
  near(D.calc.size('long', 50000, 52000, 49500, { capital: 1000, riskPct: 1, unit: 1, lot: 0 }).qty, 0.02);
  if (D.calc.size('long', 25, 28, 26, { capital: 1e8, riskPct: 1, unit: 1000, lot: 100 }) !== null) throw new Error('cắt lỗ sai phía phải trả null');
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
