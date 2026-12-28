// Dựng hình AI Art trên khung giả cho Node (dùng ở chart-auto-draw.test.js): bars → { figs, specs, W, H, X, Y, bars, vis }.
const path = require('path');
globalThis.window = globalThis;
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => ({ '--up': '#089981', '--down': '#f23645', '--text-dim': '#787b86', '--accent': '#2962ff' })[n] || '' });
const OV = {};
globalThis.klinecharts = { registerLocale() {}, registerFigure() {}, registerIndicator() {}, registerOverlay(o) { OV[o.name] = o; } };
['indicators', 'chart-super', 'chart-studies', 'chart-drawings', 'chart-auto-tools', 'chart-auto', 'chart-auto-check', 'chart'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
require(path.join(__dirname, 'aiart-eval.js'));
const A = VST.chartAuto;

// Vẽ các mục `on` ở khung rộng W: trả { figs: [{ k, name, fig }], labels }.
function draw(bars, on, W) {
  const H = 560, wide = W >= 700, r = A.analyze(bars);
  const room = on.indexOf('plan') >= 0 ? (wide ? Math.min(230, Math.round(W * 0.35)) : Math.max(100, Math.round(W * 0.3))) : 0, col = wide ? 168 : room ? 54 : 76;
  const view = Object.create(VST.ChartView.prototype);
  view.decimals = 2; view.tf = 'D'; view.symbol = 'DEMO'; view.studies = []; view._auto = { on: on, room: room, col: col, min: 0 };
  const specs = [];
  view._autoFigures(r, on, bars, {}, specs);
  specs.forEach((s) => { s._sig = VST.chartTools.autoSig(s); });
  const chart = { getSymbol: () => ({ pricePrecision: 2 }), getDataList: () => bars };
  A.setLabels(chart, specs, bars, room, wide);
  const n = bars.length, vis = wide ? 160 : 70, x1 = W - room - col - 6, bw = x1 / vis, X = (i) => x1 - (n - 1 - i) * bw;
  const seen = bars.slice(-vis), lo = Math.min(...seen.map((b) => b.low)), hi = Math.max(...seen.map((b) => b.high)), pad = (hi - lo) * 0.1;
  const Y = (v) => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
  const idx = {}; bars.forEach((b, i) => { idx[b.timestamp] = i; });
  const figs = [];
  specs.filter((s) => !s.paneId && OV[s.name]).forEach((s) => {
    const overlay = { points: s.points, extendData: Object.assign({}, s.extendData, { src: s._sig }), styles: s.styles || {} };
    const list = OV[s.name].createPointFigures({
      chart: chart, overlay: overlay, coordinates: s.points.map((p) => ({ x: X(idx[p.timestamp]), y: Y(p.value) })), bounding: { width: W, height: H },
      xAxis: { convertToPixel: X }, yAxis: { convertToPixel: Y, isInCandle: () => true },
    });
    (Array.isArray(list) ? list : list ? [list] : []).forEach((f) => figs.push({ k: s._k, name: s.name, fig: f }));
  });
  return { figs: figs, specs: specs, W: W, H: H, X: X, Y: Y, bars: bars, vis: vis };
}
module.exports = { draw: draw, OV: OV };
