// Kiểm thử phần vẽ "Siêu chỉ báo" của js/chart.js trên canvas giả (không cần trình duyệt): node tests/chart-super.test.js
const path = require('path');
globalThis.window = globalThis;
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => ({ '--up': '#089981', '--down': '#f23645', '--text-dim': '#787b86', '--accent': '#2962ff' })[n] || '' });
const IND = {};
globalThis.klinecharts = {
  registerLocale() {}, registerOverlay() {}, registerFigure() {},
  registerIndicator(o) { IND[o.name] = o; },
};
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-super.js'));
require(path.join(__dirname, '..', 'js', 'chart-studies.js'));
require(path.join(__dirname, '..', 'js', 'chart.js'));
const S = VST.chartStudies;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e.stack || e.message)); }
}

function bars(n, stepMs, t0) {
  const out = []; let p = 30;
  for (let i = 0; i < n; i++) {
    const o = p;
    p = Math.max(5, p * (1 + Math.sin(i / 6) * 0.012 + Math.cos(i / 2.5) * 0.006));
    out.push({ timestamp: t0 + i * stepMs, open: o, close: p, high: Math.max(o, p) * 1.006, low: Math.min(o, p) * 0.994, volume: 1e5 + (i % 13) * 2e4 });
  }
  return out;
}
const daily = bars(300, 86400000, Date.UTC(2025, 0, 1));
// Nến 5 phút, 3 phiên, mỗi phiên 9:00–11:30 (giờ VN = UTC+7).
const intraday = [];
for (let d = 0; d < 3; d++) intraday.push.apply(intraday, bars(30, 300000, Date.UTC(2026, 11, 10 + d, 2, 0)));

function fakeCtx() {
  const calls = {};
  const rec = (k) => function () { calls[k] = (calls[k] || 0) + 1; };
  return {
    calls: calls,
    save: rec('save'), restore: rec('restore'), beginPath: rec('beginPath'), moveTo: rec('moveTo'), lineTo: rec('lineTo'),
    closePath: rec('closePath'), fill: rec('fill'), stroke: rec('stroke'), fillRect: rec('fillRect'), fillText: rec('fillText'),
    ellipse: rec('ellipse'), setLineDash: rec('setLineDash'), strokeRect: rec('strokeRect'), arc: rec('arc'), rect: rec('rect'), clip: rec('clip'),
    measureText: (s) => ({ width: String(s).length * 6 }),
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    set fillStyle(v) { if (v == null) throw new Error('màu rỗng'); }, set strokeStyle(v) { if (v == null) throw new Error('màu rỗng'); },
  };
}

function run(id, list, extra) {
  const ind = IND['VSTS_' + id];
  if (!ind) throw new Error('chưa đăng ký ' + id);
  const params = (extra && extra.params) || ind.calcParams;
  const indicator = { calcParams: params, result: ind.calc(list, { calcParams: params }), extendData: null, visible: true };
  const lo = Math.min.apply(null, list.map((b) => b.low)), hi = Math.max.apply(null, list.map((b) => b.high));
  const H = 400, W = 800, n = list.length;
  const ctx = fakeCtx();
  const yr = id === 'bubble' ? [0, 100] : [lo, hi];
  const p = {
    ctx: ctx, indicator: indicator, bounding: { width: W, height: H, left: 0, top: 0 },
    chart: { getDataList: () => list, getVisibleRange: () => ({ from: 0, to: n, realFrom: 0, realTo: n }), getBarSpace: () => ({ bar: W / n * 0.8, halfBar: W / n * 0.4, gapBar: W / n, halfGapBar: W / n / 2 }) },
    xAxis: { convertToPixel: (i) => (i + 0.5) * W / n },
    yAxis: { convertToPixel: (v) => H - (v - yr[0]) / (yr[1] - yr[0]) * H },
  };
  const cover = ind.draw(p);
  return { ctx: ctx, cover: cover, res: indicator.result };
}

test('TPO: vẽ chữ khi ô đủ lớn, khối màu khi hẹp, không vẽ đường mặc định', function () {
  const a = run('tpo', intraday);
  if (a.cover !== true) throw new Error('phải trả true');
  if (!(a.ctx.calls.fillText > 20)) throw new Error('thiếu chữ TPO: ' + a.ctx.calls.fillText);
  const b = run('tpo', daily);
  if (!(b.ctx.calls.fillRect > 50)) throw new Error('thiếu khối TPO');
  const last = a.res[a.res.length - 1];
  if (!(last.val <= last.poc && last.poc <= last.vah)) throw new Error('VAL ≤ POC ≤ VAH');
});

test('Hồ sơ khối lượng theo phiên: cột mua / bán + mức POC', function () {
  const a = run('svp', daily);
  if (a.cover !== true) throw new Error('phải trả true');
  if (!(a.ctx.calls.fillRect > 40)) throw new Error('thiếu cột');
  if (!(a.ctx.calls.stroke >= 3)) throw new Error('thiếu mức');
});

test('Dải băng MA + Fibonacci: đủ đường, tô giữa, có mức Fibonacci', function () {
  const a = run('ribbon', daily);
  if (a.cover !== true) throw new Error('phải trả true');
  const L = S.ribbonLengths(S.defaults('ribbon'));
  if (!(a.ctx.calls.stroke >= L.length + 7)) throw new Error('thiếu đường: ' + a.ctx.calls.stroke);
  if (!(a.ctx.calls.fill >= L.length - 1)) throw new Error('thiếu vùng tô');
  if (!(a.ctx.calls.fillText >= 7)) throw new Error('thiếu nhãn Fibonacci');
});

test('Dao động bong bóng: vẽ elip rồi vẫn vẽ đường mặc định', function () {
  const a = run('bubble', daily);
  if (a.cover === true) throw new Error('không được che đường');
  if (!(a.ctx.calls.ellipse > 3)) throw new Error('thiếu bong bóng');
});

test('Squeeze Momentum: tính được ở nến cuối', function () {
  const r = IND.VSTS_sqz.calc(daily, { calcParams: IND.VSTS_sqz.calcParams });
  const l = r[r.length - 1];
  if (!isFinite(l.mom) || !isFinite(l.sq)) throw new Error('không ra số');
});

test('Siêu chỉ báo có hình (vùng, mức, nhãn Mua/Bán): vẽ được, chấm nén nhiều màu', function () {
  const ids = S.LIST.filter((s) => s.shapes).map((s) => s.id);
  if (ids.length < 12) throw new Error('thiếu chỉ báo có hình: ' + ids.length);
  let labels = 0, boxes = 0;
  ids.forEach((id) => {
    const a = run(id, daily);
    labels += a.ctx.calls.fillText || 0;
    boxes += a.ctx.calls.strokeRect || 0;
  });
  if (!(labels > 20)) throw new Error('thiếu nhãn: ' + labels);
  if (!(boxes > 3)) throw new Error('thiếu vùng: ' + boxes);
  const dot = IND.VSTS_sqzpro.figures.find((f) => f.key === 'dot');
  const col = dot.styles({ data: { current: { dot: 0, _s_dot: 3 } }, indicator: { extendData: null } }).color;
  if (col !== '#ff9800') throw new Error('màu nén mạnh: ' + col);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
