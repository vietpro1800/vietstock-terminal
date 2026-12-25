// Kiểm thử bản tin trước phiên (js/bulletin-morning.js). Chạy: `node tests/bulletin-morning.test.js`.
globalThis.window = globalThis;
const assert = require('assert');
require('../js/bulletin.js');
require('../js/bulletin-morning.js');
require('../js/futures.js');
const M = VST.bulletinMorning, B = VST.bulletin;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const days = [];
for (let t = Date.UTC(2026, 11, 22); days.length < 700; t -= 86400000) { const w = new Date(t).getUTCDay(); if (w && w < 6) days.unshift(new Date(t).toISOString().slice(0, 10)); }
const at = (d, h) => Date.parse(d) / 1000 + (h || 0) * 3600;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
// S&P 500 ngẫu nhiên; VN-Index phiên sau đi theo một nửa.
const us = [], vn = [];
let u = 5000, v = 1200, pr = 0;
days.forEach((d) => {
  const o = v * (1 + pr * 0.3); v = v * (1 + pr * 0.5 + rnd() * 0.004);
  vn.push({ time: at(d, 2), open: o, high: Math.max(o, v) * 1.004, low: Math.min(o, v) * 0.996, close: v, volume: 1e6 });
  const r = rnd() * 0.04; u *= 1 + r; pr = r; us.push({ time: at(d, 14.5), open: u, high: u, low: u, close: u, volume: 1 });
});
const ser = (a, b, d) => [{ time: at(days[698]), close: a }, { time: at(d || days[699]), close: b }];
const NOW = Date.parse('2026-12-23T00:30:00Z'); // 7:30 ngày 23/12 giờ VN
const src = (o) => Object.assign({ date: '2026-12-23', now: NOW, vn: vn, us: { SPX: us, NASDAQ: ser(20000, 20300), DJI: ser(44000, 43800), VIXUS: ser(15, 21) },
  world: { XAUUSD: ser(4000, 4080), BTCUSD: ser(90000, 86000), ETHUSD: ser(3000, 2950), EURUSD: ser(1.1, 1.106), USOIL: ser(60, 62) },
  y10: [[at(days[698]) * 1000, 4.1], [at(days[699]) * 1000, 4.17]], usd: 26350, viTitle: (s) => 'VI ' + s,
  events: [{ t: NOW + 14 * 3600000, cur: 'USD', title: 'Core PCE', impact: 3, forecast: '0.2%', previous: '0.3%' }, { t: NOW + 40 * 3600000, cur: 'USD', title: 'Xa', impact: 3 }, { t: NOW + 3600000, cur: 'JPY', title: 'Nhỏ', impact: 1 }],
  prev: { date: '2026-12-22', indices: [{ name: 'VN-Index', price: v, pct: 0.004 }], value: { today: 2e13, avg20: 1.8e13 }, foreign: { net: -3e11, streak: -4 } }, health: { score: 62, label: 'Khá', alloc: '50–70%' } }, o || {});
const bad = /undefined|NaN|Infinity|null|\*\*/;

test('đủ số liệu: đủ các mục, chữ sạch ở cả 3 kiểu, đoạn văn 3 đoạn', () => {
  const b = M.build(src());
  assert.deepStrictEqual(b.blocks.map((x) => x.id), ['us', 'macro', 'coin', 'prev', 'link', 'tech', 'cal']);
  assert.ok(b.morning && b.title === 'Bản tin trước phiên 23/12/2026');
  ['full', 'para', 'list'].forEach((m) => { const t = B.toText(b, m); assert.ok(t.length > 400 && !bad.test(t), t); });
  assert.strictEqual(B.toText(b, 'para').split('\n\n').length, 4);
  const cal = b.blocks[6].text;
  assert.ok(/21:30 USD VI Core PCE \(dự báo 0.2%, kỳ trước 0.3%\)/.test(cal) && !/Xa|Nhỏ/.test(cal), cal);
});

test('ghép phiên: chỉ dùng phiên Mỹ có ngày trước phiên Việt Nam', () => {
  const p = M.pairs(vn, us);
  const i = p.findIndex((x) => x.date === days[400]);
  assert.ok(Math.abs(p[i].us - (us[399].close / us[398].close - 1)) < 1e-12);
  const cut = us.slice(0, 401); cut[400] = Object.assign({}, cut[400], { close: 1 }); // phiên Mỹ cùng ngày không được ảnh hưởng
  assert.strictEqual(M.pairs(vn.slice(0, 401), cut).pop().us, p[i].us);
});

test('sau kỳ nghỉ trong nước: cộng dồn các phiên Mỹ đã bỏ lỡ', () => {
  const v2 = vn.slice(0, 697); // phiên trong nước cuối = days[696]
  assert.ok(Math.abs(M.since(v2, us, '2026-12-23') - (us[699].close / us[695].close - 1)) < 1e-12);
  assert.strictEqual(M.since(vn, us.slice(0, 699), '2026-12-23'), null);
  const b = M.build(src({ us: { SPX: us.slice(0, 699) } }));
  assert.ok(!b.blocks.some((x) => x.id === 'link') && /chưa có tin mới/.test(b.blocks[0].text));
  assert.ok(!/S&P 500/.test(b.headline), 'số Mỹ cũ không lên tiêu đề');
});

test('sàn Mỹ nghỉ lễ: nói rõ ngày nghỉ', () => {
  const last = us[698], ld = days[698], next = '2026-12-23';
  VST.usMarket = { HOLIDAYS: { [days[699]]: 1 } };
  const b = M.build(src({ us: { SPX: us.slice(0, 699) } }));
  delete VST.usMarket;
  assert.ok(last && ld < next);
  assert.ok(/Sàn Mỹ nghỉ lễ ngày \d{2}\/\d{2} nên chưa có tin mới/.test(b.blocks[0].text), b.blocks[0].text);
});

test('thống kê phản ứng nhận ra quan hệ cùng chiều', () => {
  const a = M.link(vn, us, 0.017), c = M.link(vn, us, -0.017);
  assert.ok(a.up > 0.8 && c.up < 0.2 && a.gap > 0 && c.avg < 0 && a.n >= 20);
  assert.strictEqual(M.link(vn.slice(0, 100), us, 0.01), null);
});

test('thiếu nguồn thì bỏ mục, thiếu hết thì không có bản tin, số quá cũ không dùng', () => {
  const b = M.build(src({ us: {}, y10: null, usd: null, events: [], prev: null, health: null, vn: [], world: { XAUUSD: ser(4000, 4080) } }));
  assert.deepStrictEqual(b.blocks.map((x) => x.id), ['macro']);
  ['full', 'para', 'list'].forEach((m) => assert.ok(!bad.test(B.toText(b, m))));
  assert.strictEqual(M.build(src({ us: {}, world: {}, y10: null, usd: null })), null);
  assert.strictEqual(M.build(src({ now: NOW + 20 * 86400000, usd: null })), null);
});

test('đáo hạn phái sinh: phiên đáo hạn, còn 5 phiên, xa hơn thì bỏ', () => {
  assert.deepStrictEqual(M.expiry('2027-01-21'), { name: 'VN30F2701', last: '2027-01-21', left: 1 });
  assert.strictEqual(M.expiry('2027-01-15').left, 5);
  assert.strictEqual(M.expiry('2027-01-14'), null);
  assert.strictEqual(M.expiry('2027-01-22'), null, 'sau đáo hạn chuyển sang hợp đồng tháng 2');
});

console.log(n + ' kiểm thử đạt.');
