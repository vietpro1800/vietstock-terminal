// Kiểm thử phần VẼ của AI Art trên khung giả (không cần trình duyệt): node tests/chart-auto-draw.test.js
// Phân tích nến giả lập → chart.js tạo hình (_autoFigures) → overlay vstAuto* sinh nét, rồi kiểm tra tọa độ, chữ, nhãn không đè nhau.
const { draw, OV } = require('./aiart-draw.js');
const A = VST.chartAuto, E = globalThis.AIART_EVAL;

let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const ok = (v, m) => { if (!v) throw new Error(m || 'sai'); };

const finite = (o) => { if (typeof o === 'number') ok(isFinite(o), 'số hỏng'); else if (o && typeof o === 'object') Object.keys(o).forEach((q) => finite(o[q])); };
// Khung chữ ước tính của một nhãn.
function box(f) {
  const a = f.attrs, w = String(a.text).length * (f.styles.size || 11) * 0.58 + 8, x = a.align === 'right' ? a.x - w : a.align === 'center' ? a.x - w / 2 : a.x;
  return { x0: x, x1: x + w, y0: a.y - 7, y1: a.y + 7, text: a.text };
}
const hit = (p, q) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 4 && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 3;

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], DATA = SEEDS.map((s) => E.sim(500, s));

test('bật cả 27 mục: mọi hình có tọa độ hợp lệ, chữ không có số hỏng, đủ loại hình', function () {
  const kinds = {};
  DATA.forEach((b) => [340, 1200].forEach((W) => {
    const d = draw(b, A.KEYS, W);
    ok(d.figs.length > 40, 'quá ít hình: ' + d.figs.length);
    d.figs.forEach((q) => {
      kinds[q.k] = 1;
      finite(q.fig.attrs);
      if (q.fig.type === 'text' && q.fig.attrs.text != null) ok(!/NaN|undefined|null|Infinity/.test(q.fig.attrs.text), q.k + ': ' + q.fig.attrs.text);
    });
  }));
  const miss = A.KEYS.filter((k) => !kinds[k]);
  ok(miss.every((k) => ['fib', 'fibFan', 'elliott', 'wyckoff', 'gaps', 'div'].indexOf(k) >= 0), 'không vẽ được: ' + miss.join());
});

test('kịch bản Jarvis: bản cũ lưu nét đứt vẫn vẽ nét liền, mũi tên hở; hình AI Art cùng loại giữ mũi tên đặc', function () {
  const b = DATA[0], n = b.length, T = b[n - 1].timestamp, P = (d, v) => ({ timestamp: T + d * 86400000, value: v }), view = Object.create(VST.ChartView.prototype), c = b[n - 1].close;
  const J = { items: [{ id: 'a', name: 'vstAutoPath', pct: 45, points: [P(0, c), P(8, c * 1.05), P(14, c * 1.02), P(28, c * 1.1)], extendData: { dash: true, size: 2, arrow: true, tail: true, title: 'Tăng' }, vis: 'day' }] };
  view._jarvis = () => J; view._visOk = () => true; view._priceAxisId = () => null;
  const s = view._jarvisSpecs(b)[0], at = s.points.map((_, i) => ({ x: 100 + i * 40, y: 300 - i * 20 })), fig = (e) => OV.vstAutoPath.createPointFigures({ coordinates: at, overlay: { points: s.points, extendData: e, styles: {} }, bounding: { width: 1200, height: 500 }, chart: { getSymbol: () => ({ pricePrecision: 2 }), getDataList: () => b } });
  ok(s.extendData.dash === false && J.items[0].extendData.dash === true, 'nét liền, không sửa dữ liệu gốc');
  const f = fig(s.extendData); ok(f.filter((q) => q.type === 'line').every((q) => q.styles.style === 'solid') && !f.some((q) => q.type === 'polygon'), 'mũi tên hở');
  const a = fig({ dash: true, arrow: true }); ok(a[0].styles.style === 'dashed' && a.some((q) => q.type === 'polygon'), 'AI Art như cũ');
});

test('nhãn mép phải và nhãn tại nến không đè nhau trong cùng nhóm', function () {
  DATA.forEach((b, s) => [340, 1200].forEach((W) => {
    const d = draw(b, ['trend', 'sr', 'conf', 'keylv', 'sd', 'smc', 'candles', 'liq', 'volx', 'struct', 'div', 'patterns'], W);
    const texts = d.figs.filter((q) => q.fig.type === 'text');
    ['vstAutoZone', 'vstAutoMark'].forEach((nm) => {
      const l = texts.filter((q) => q.name === nm).map((q) => box(q.fig)).filter((p) => p.x1 > 0 && p.x0 < W && p.y1 > 0 && p.y0 < d.H);
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) ok(!hit(l[i], l[j]), 'hạt ' + (s + 1) + ' rộng ' + W + ': "' + l[i].text + '" đè "' + l[j].text + '"');
    });
  }));
});

test('màn hẹp: nhãn mép phải ngắn hơn 1/3 khung, hộp lệnh không tràn mép', function () {
  DATA.forEach((b) => {
    const d = draw(b, ['trend', 'sr', 'conf', 'smc', 'sd', 'plan', 'patterns'], 340);
    d.figs.filter((q) => q.fig.type === 'text').forEach((q) => {
      const p = box(q.fig);
      if (q.name === 'vstAutoZone' && q.fig.attrs.align === 'right') ok(p.x1 - p.x0 <= 113, p.text);
      if (q.name === 'vstAutoPlan') ok(p.x1 <= 346, 'tràn mép: ' + p.text + ' ' + Math.round(p.x1));
    });
  });
});

console.log((fail ? '✗' : '✓') + ' chart-auto-draw: ' + pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
