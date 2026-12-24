// Kiểm thử bản tin thị trường tự động (js/bulletin.js). Chạy: `node tests/bulletin.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/bulletin.js');
const B = VST.bulletin;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const br = (up, down, flat, ceil, floor) => ({ up, down, flat, ceil, floor });
const bars = []; for (let i = 0; i < 260; i++) { const c = 1300 + i + Math.sin(i / 6) * 25; bars.push({ time: i * 86400, open: c, high: c + 8, low: c - 8, close: c }); }
const base = () => ({
  date: '2026-12-22', live: false,
  indices: [{ name: 'VN-Index', price: 1557.2, chg: 12.35, pct: 0.008, high: 1559, low: 1540 }, { name: 'HNX-Index', price: 260.11, chg: -0.5, pct: -0.0019 }],
  bars: bars, breadth: { hose: br(200, 100, 50, 5, 1), hnx: br(80, 60, 40, 3, 2), upcom: br(120, 90, 80, 8, 4) },
  value: { today: 25e12, prev: 20e12, avg20: 21e12 },
  impact: { up: [{ symbol: 'VIC', points: 3.2 }, { symbol: 'VCB', points: 1.1 }], down: [{ symbol: 'HPG', points: -0.4 }] },
  sectors: [{ sector: 'Ngân hàng', pct: 1.2, value: 8e12 }, { sector: 'Bất động sản', pct: 2.1, value: 6e12 }, { sector: 'Dầu khí', pct: -0.9, value: 1e12 }, { sector: 'Bán lẻ', pct: 0.3, value: 1e12 }],
  foreign: { net: -350e9, buy: 2e12, sell: 2.35e12, streak: -4, top: { buy: [{ symbol: 'FPT', net: 120e9 }], sell: [{ symbol: 'SSI', net: -200e9 }] } },
  movers: { up: [{ symbol: 'GEX', pct: 0.068 }], down: [{ symbol: 'DGC', pct: -0.04 }] },
  fg: { value: 62, label: 'Tham lam' }, mcc: 23.4, ma50: 58,
});
test('đủ 7 mục, số đúng, không có undefined / NaN / ký hiệu **', () => {
  const b = B.build(base());
  assert.strictEqual(b.blocks.length, 7);
  const t = B.toText(b, 'full');
  assert.ok(t.startsWith('Bản tin thị trường phiên 22/12/2026\nVN-Index tăng 12,35 điểm, sắc xanh lan rộng, thanh khoản tăng, khối ngoại bán ròng.'), t.slice(0, 200));
  ['Kết phiên 22/12, VN-Index tăng 12,35 điểm (+0,80%), lên 1.557,20 điểm', 'đóng cửa gần mức cao nhất phiên', '400 mã tăng (16 mã trần), 250 mã giảm (7 mã sàn)', '25.000 tỷ đồng, cao hơn 25% so với phiên trước và cao hơn 19% so với trung bình 20 phiên',
    'VIC (+3,20) và VCB (+1,10) điểm', 'Bất động sản (+2,10%)', 'bán ròng 350 tỷ đồng trên toàn thị trường, phiên thứ 4 liên tiếp bán ròng', 'FPT (120 tỷ đồng)', '62 điểm (tham lam)'].forEach((x) => assert.ok(t.includes(x), 'thiếu: ' + x + '\n' + t));
  ['full', 'para', 'list'].forEach((m) => assert.ok(!/undefined|NaN|null|\*\*/.test(B.toText(b, m))));
});
test('chỉ số phụ: đã có chữ tăng / giảm thì % không kèm dấu', () => {
  const d = base(); d.indices.push({ name: 'UPCoM-Index', price: 110, chg: 2, pct: 0.0183 });
  const t = B.toText(B.build(d), 'full');
  assert.ok(t.includes('HNX-Index giảm nhẹ 0,19% xuống 260,11') && t.includes('tăng mạnh 1,83% lên 110,00'), t);
  assert.ok(!/(giảm|tăng)( mạnh)? [+−]/.test(t));
});
test('thiếu số liệu thì bỏ mục, không đoán', () => {
  const d = base(); d.breadth = null; d.value = null; d.impact = null; d.movers = null; d.sectors = []; d.foreign = null; d.fg = null; d.mcc = null; d.ma50 = null; d.bars = [];
  const b = B.build(d);
  assert.deepStrictEqual(b.blocks.map((x) => x.id), ['index']);
  assert.strictEqual(B.build({ indices: [] }), null);
});
test('trong phiên: không so thanh khoản với cả phiên trước', () => {
  const d = base(); d.live = true;
  const t = B.toText(B.build(d), 'full');
  assert.ok(t.includes('Tính đến thời điểm hiện tại') && !t.includes('so với phiên trước') && t.includes('(tạm tính)'));
});
test('chỉ số tăng nhưng nhiều mã giảm → nêu nhóm vốn hóa lớn; mức từ', () => {
  const d = base(); d.breadth.hose = br(50, 300, 20, 0, 9);
  assert.ok(B.toText(B.build(d), 'full').includes('dựa vào nhóm vốn hóa lớn'));
  assert.strictEqual(B.move(0.0001), 'gần như đi ngang'); assert.strictEqual(B.move(-0.002), 'giảm nhẹ'); assert.strictEqual(B.move(0.02), 'tăng mạnh');
});
test('kỹ thuật: hỗ trợ dưới giá, cản trên giá', () => {
  const t = B.technical(bars);
  assert.ok(t.support < t.price && (t.resist == null || t.resist > t.price) && t.rsi > 0 && t.rsi <= 100);
  assert.strictEqual(B.technical(bars.slice(0, 10)), null);
});
console.log(n + ' kiểm thử đạt');
console.log(process.argv[2] ? B.toText(B.build(base()), process.argv[2]) : '');
