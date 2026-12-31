// Bản tin động: gom số (js/motion-data.js), các cảnh (js/motion-market.js, js/motion-symbol.js) vẽ trên canvas giả, nút mở (js/motion-open.js), trình xem (js/motion-player.js).
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const J = (f) => path.join(__dirname, '..', 'js', f);
['flow.js', 'motion.js', 'motion-market.js', 'motion-symbol.js', 'motion-data.js'].forEach((f) => require(J(f)));
require('./motion-sample.js');
const M = VST.motionNews, D = VST.motionData, copy = (o) => JSON.parse(JSON.stringify(o));
let n = 0; const test = (name, f) => { f(); n++; console.log('  ✓ ' + name); };

// Canvas giả: bắt tọa độ, cỡ, màu không hợp lệ (NaN) và chữ có NaN / undefined / null; ghi lại chữ đã vẽ.
let words = [], tints = null;
function fakeCtx(cv) {
  const num = (k, a) => a.forEach((v) => { if (typeof v === 'number' && !isFinite(v)) throw new Error(k + ' nhận ' + v); });
  const st = { canvas: cv, font: '10px x', globalAlpha: 1 };
  const grad = () => ({ addColorStop: (o, c) => { if (tints) tints.push(o + ' ' + c); num('addColorStop', [o]); if (o < 0 || o > 1 || /NaN|undefined/.test(c)) throw new Error('dải màu ' + o + ' ' + c); } });
  return new Proxy(st, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 0.56 * (+(/([\d.]+)px/.exec(t.font) || [0, 10])[1]) });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return (...a) => { num(k, a); if (k === 'createRadialGradient' && (a[2] < 0 || a[5] < 0)) throw new Error('bán kính âm'); return grad(); };
      if (k === 'getImageData') return (a, b, w, h) => ({ data: Uint8Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 && (i >> 2) % w > 200 && (i >> 2) % w < 800 && Math.floor((i >> 2) / w) > 80 && Math.floor((i >> 2) / w) < 300 ? 255 : 0)) });
      return (...a) => { num(String(k), a); if (k === 'arc' && a[2] < 0) throw new Error('arc bán kính âm'); if (k === 'fillText') { if (/NaN|undefined|null|Infinity/.test(a[0])) throw new Error('chữ hỏng: ' + a[0]); words.push(a[0].trim()); } };
    },
    set(t, k, v) { if (typeof v === 'number' && !isFinite(v)) throw new Error(String(k) + ' = ' + v); if (typeof v === 'string' && /NaN|undefined/.test(v)) throw new Error(String(k) + ' = ' + v); t[k] = v; return true; },
  });
}
const mk = (w, h) => { const c = { width: w, height: h }; c.getContext = () => c.x || (c.x = fakeCtx(c)); return c; };
M.setup({ canvas: mk });
function run(kind, d) {
  const f = M[kind](d), out = [];
  [[1080, 1920, false], [1920, 1080, true]].forEach(function (s) {
    const x = mk(s[0], s[1]).getContext(); words = [];
    for (let t = 0; t <= f.duration + 0.01; t += 0.35) f.draw(x, Math.min(t, f.duration), { wide: s[2], pad: s[2] ? 0 : 150 });
    out.push(words.join(' '));
  });
  assert.strictEqual(f.names.length, f.marks.length);
  assert.ok(f.marks.every((m, i) => i === 0 ? m === 0 : m > f.marks[i - 1]) && f.duration > f.marks[f.marks.length - 1]);
  return { names: f.names, words: out[0], wide: out[1], film: f };
}
const sample = (kind, v) => { const d = copy(MAU[kind]); if (kind === 'market') { d.value.avg = d.value.avg20; d.live = ''; } else { d.live = ''; d.share = 1; } if (v) motionVary(kind, v, d); return d; };

test('đủ số thì đủ cảnh, mở đầu và kết thúc cố định', () => {
  assert.deepStrictEqual(run('market', sample('market')).names, ['intro', 'index', 'breadth', 'value', 'sector', 'impact', 'foreign', 'fg', 'end']);
  assert.deepStrictEqual(run('symbol', sample('symbol')).names, ['intro', 'sectorday', 'name', 'price', 'volume', 'compare', 'foreign', 'fund', 'fg', 'end']);
});
test('trường hợp khó vẽ được cả dọc lẫn ngang, thiếu số thì bỏ cảnh', () => {
  ['crash', 'boom', 'live'].forEach((v) => run('market', sample('market', v)));
  assert.deepStrictEqual(run('market', sample('market', 'few')).names, ['intro', 'index', 'value', 'fg', 'end']);
  assert.ok(run('symbol', sample('symbol', 'upcom')).names.indexOf('foreign') < 0); // cả 20 phiên khối ngoại không giao dịch
  assert.ok(run('symbol', sample('symbol', 'new')).names.indexOf('fg') < 0);
  run('symbol', sample('symbol', 'big'));
});
test('trong phiên thì ghi rõ tạm tính và giờ', () => {
  const m = run('market', sample('market', 'live')), s = run('symbol', sample('symbol', 'big'));
  [m, s].forEach((r) => { assert.ok(/Tạm tính/.test(r.words) && /Tạm tính/.test(r.wide)); });
  assert.ok(/380 mã đang nhận giá/.test(m.words));
});
test('ghi rõ ngành ít giao dịch không tính vào cảnh ngành', () => { assert.ok(/Không tính \d+ ngành giao dịch dưới 0,5% thanh khoản/.test(run('market', sample('market')).words)); });
test('cùng thời điểm thì vẽ giống hệt (tua được)', () => {
  const f = M.market(sample('market')), log = () => { const a = [], c = mk(1080, 1920); const x = fakeCtx(c); const p = new Proxy(x, { get: (t, k) => { const v = t[k]; return typeof v === 'function' && k !== 'measureText' && !/^create/.test(k) ? (...q) => { a.push(k + q.filter((z) => typeof z !== 'object').join()); return v(...q); } : v; }, set: (t, k, v) => { t[k] = v; return true; } }); f.draw(p, 9.3, { wide: false, pad: 0 }); return a.join(';'); };
  const a = log(); f.draw(mk(1920, 1080).getContext(), 20, { wide: true, pad: 0 }); assert.strictEqual(log(), a);
});

test('nền giữ đúng bộ màu đã chọn, giá tăng trần hay giảm sàn đều như nhau', () => {
  // 9 điểm màu đầu của mỗi khung là dải nền và hai quầng sáng
  const back = (kind, d, t) => { const f = M[kind](d), x = mk(1080, 1920).getContext(); f.draw(x, 0, { wide: false, pad: 0 }); tints = []; f.draw(x, t, { wide: false, pad: 0 }); const r = tints.slice(0, 9).join('|'); tints = null; return r; };
  Object.keys(M.THEMES).forEach((k) => { M.theme(k); const a = [-6.9, -0.6, 0, 6.9].map((v) => { const m = sample('market'), s = sample('symbol'); m.index.pct = v; m.index.chg = v; s.pct = v; s.chg = v * 100; return [0.5, 5.2, 8, 20].map((t) => back('market', m, t) + back('symbol', s, t)).join(); }); a.forEach((q) => assert.strictEqual(q, a[0])); });
  M.theme(M.DEFAULT);
});
test('cảnh đầu một mã: mọi chấm tụ thành tên mã, không còn quả cầu sáng; mã dài, mã ngắn đều vẽ được', () => {
  const U = M._, d = sample('symbol'); ['A', 'GEE', 'E1VFVN30'].forEach((s) => { d.symbol = s; run('symbol', d); });
  const px = fs.readFileSync(J('motion-symbol.js'), 'utf8'); assert.ok(/wordPts/.test(px) && !/M\.look/.test(px)); assert.ok(U.canvas(10, 10).getContext);
});

test('cảnh nhóm ngành đứng trước tên mã; không có số ngành thì phim như cũ', () => {
  const r = run('symbol', sample('symbol')); [r.words, r.wide].forEach((w) => { assert.ok(/Ngành Thực phẩm & Đồ uống/.test(w)); assert.ok(/Tiền giao dịch 627 tỷ, giảm 11%/.test(w), w.slice(0, 900)); assert.ok(/so với trung bình 20 phiên trước/.test(w) && /Tiền vào ròng 203 tỷ/.test(w)); });
  const d = sample('symbol'); d.sectorDay = null; const o = run('symbol', d); assert.deepStrictEqual(o.names.slice(0, 2), ['intro', 'price']); assert.ok(!/Tiền giao dịch/.test(o.words));
  const u = run('symbol', sample('symbol', 'upcom')); assert.ok(u.names.includes('sectorday') && /Tiền ra ròng 3,4 tỷ/.test(u.words) && !/so với trung bình/.test(u.words)); // chưa đủ phiên để so
  const k = sample('symbol'); k.live = '10:35'; k.share = 0.3; assert.ok(/20 phiên trước, cùng giờ/.test(run('symbol', k).words));
});

// ---------- Gom số ----------
const T0 = Date.UTC(2026, 11, 30) / 1000, DAY = 86400, NOW = Date.UTC(2026, 11, 30, 3, 35);
const days = (k) => { const a = []; for (let t = T0; a.length < k; t -= DAY) if (new Date(t * 1000).getUTCDay() % 6) a.unshift(t); return a; };
const bul = () => ({
  date: '2026-12-30', live: false, bars: days(60).map((t, i) => ({ time: t, close: 1500 + i })), indices: [{ name: 'VN-Index', price: 1574.46, chg: 2.8, pct: 0.0018, high: 1580, low: 1560 }],
  breadth: { hose: { up: 100, down: 120, flat: 60, ceil: 3, floor: 2 }, hnx: { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 }, upcom: { up: 90, down: 80, flat: 300, ceil: 9, floor: 4 } },
  value: { today: 9e12, avg20: 10e12 }, impact: { up: [{ symbol: 'VIC', points: 1.5 }], down: [{ symbol: 'GAS', points: -0.5 }] }, sectors: [{ sector: 'Ngân hàng', pct: 1.2, value: 3e12, n: 27 }, { sector: 'Trống', pct: null, value: 0, n: 3 }],
  foreign: { net: -2e11, buy: 1e12, sell: 1.2e12, streak: -3, top: null }, fg: { value: 23.4, label: 'Sợ hãi tột độ' },
});
test('nhóm ngành: % bình quân theo GTGD, tiền vào ra theo chiều giá, so trung bình 20 phiên trước', () => {
  global.window = globalThis; require(J('sector-flow.js')); const info = {}, rows = []; const add = (s, sec, ref, price, ty, ceil) => { info[s] = { sector: sec }; rows.push({ symbol: s, ref: ref, price: price, value: ty * 1e9, ceil: ceil || ref * 1.07, floor: ref * 0.93 }); };
  add('AAA', 'Thép', 10, 11, 30, 11); add('BBB', 'Thép', 20, 19, 10); add('CCC', 'Thép', 5, 5, 10); add('DDD', 'Dầu', 5, 6, 999); for (let i = 0; i < 9; i++) add('E' + i, 'Thép', 10, 10, 11 + i); rows.push({ symbol: 'FFF', ref: 1, price: null, value: 0 }); info.FFF = { sector: 'Thép' };
  const past = Array.from({ length: 22 }, (_, i) => ({ date: '2026-12-' + String(i + 1).padStart(2, '0'), s: { AAA: [100, i < 2 ? 9e6 : 50000], BBB: [-50, 50000], DDD: [1, 7e6] } })), ix = [{ time: T0 - DAY, close: 1000 }, { time: T0, close: 1010 }];
  const o = { rows: rows, info: info, symbol: 'CCC', sector: 'Thép', days: past, date: '2026-12-30', live: false, share: 1, cover: 1, index: ix }, d = D.sectorDay(o), tot = 50 + 135;
  assert.ok(Math.abs(d.pct - (30 * 10 - 10 * 5) / tot) < 1e-9 && Math.abs(d.value - tot) < 1e-9); assert.deepStrictEqual([d.up, d.down, d.flat, d.inn, d.out, d.net, d.days, d.avg], [1, 1, 10, 30, 10, 20, 20, 100]); assert.strictEqual(d.index.toFixed(2), '1.00');
  assert.strictEqual(d.top.length, 9); assert.ok(d.top.some((q) => q.s === 'CCC') && d.top[0].s === 'AAA' && d.top[0].lim === 'ceil'); // mã đang xem luôn có mặt dù giao dịch ít
  const w = (q) => D.sectorDay(Object.assign({}, o, q)); assert.strictEqual(w({ days: past.slice(0, 10) }).avg, null); assert.strictEqual(w({ live: true, share: 0.3 }).avg, 30); assert.strictEqual(w({ live: true, share: 0.05 }).avg, null);
  assert.strictEqual(w({ cover: 0.5 }), null); assert.strictEqual(w({ sector: '' }), null); assert.strictEqual(w({ symbol: 'FFF' }), null); assert.strictEqual(w({ rows: rows.slice(0, 2), symbol: 'AAA' }), null);
  assert.strictEqual(w({ index: [] }).index, null);
});
test('thị trường: đổi đơn vị sang tỷ đồng và %, giá cuối là giá đang hiện', () => {
  const d = D.market(bul(), { fg: { prev: 21, week: null, month: 15 }, net20: -4.4e12 });
  assert.strictEqual(d.index.pct.toFixed(2), '0.18'); assert.strictEqual(d.value.today, 9000); assert.strictEqual(d.value.avg, 10000); assert.strictEqual(d.series[d.series.length - 1].c, 1574.46);
  assert.deepStrictEqual(d.breadth, { up: 100, down: 120, flat: 60, ceil: 3, floor: 2 }); assert.strictEqual(d.sectors.length, 1);
  assert.strictEqual(d.foreign.net, -200); assert.strictEqual(d.foreign.net20, -4400); assert.deepStrictEqual(d.fg, { value: 23, label: 'Sợ hãi tột độ', prev: 21, week: null, month: 15 }); assert.strictEqual(d.live, ''); assert.strictEqual(d.weekday, 'Thứ Tư');
  run('market', d);
});
test('độ rộng chỉ tính mã trong VN-Index, trang đầu không ghi số mã', () => {
  const r = run('market', sample('market')), b = bul(); assert.ok(/Các mã trong VN-Index/.test(r.words)); [r.words, r.wide].forEach((w) => assert.ok(/Thanh khoản thấp.*Tính cả hai sàn HSX và UPCoM.*Khối ngoại.*Tính cả hai sàn HSX và UPCoM/.test(w))); assert.ok(!/mỗi chấm|1\.514 mã/.test(r.words + r.wide));
  b.breadth.upcom = { up: 500, down: 1, flat: 0, ceil: 0, floor: 0 }; assert.strictEqual(D.market(b).breadth.up, 100);
  b.breadth.hose = null; assert.strictEqual(D.market(b).breadth, null);
});
test('thị trường trong phiên: so thanh khoản cùng giờ, mới nhận giá ít mã thì không so', () => {
  const b = bul(); b.live = true;
  const d = D.market(b, { now: NOW, share: 0.4, approx: true }); assert.strictEqual(d.live, '10:35'); assert.strictEqual(d.value.avg, 4000);
  assert.strictEqual(D.market(b, { now: NOW, share: 0.05 }).value.avg, null);
  b.breadth.upcom = null; assert.strictEqual(D.market(b, { now: NOW, share: 0.4, approx: true }).value.avg, null);
});
test('giờ nghỉ trưa, sau 14:45 đứng ở mốc cuối có khớp lệnh', () => { assert.strictEqual(D.clock(Date.UTC(2026, 11, 30, 5, 10)), '11:30'); assert.strictEqual(D.clock(Date.UTC(2026, 11, 30, 8, 12)), '14:45'); assert.strictEqual(D.clock(NOW), '10:35'); });
test('thiếu chỉ số hoặc nến thì không dựng', () => { assert.strictEqual(D.market(null), null); assert.strictEqual(D.market(Object.assign(bul(), { bars: [] })), null); assert.strictEqual(D.symbol({ bars: [], quote: null }), null); });
const stock = (k) => ({ symbol: 'HPG', name: 'Hòa Phát', exchange: 'HOSE', sector: 'Tài nguyên cơ bản', bars: days(k).map((t, i) => ({ time: t, open: 25, high: 26, low: 24.5, close: 25 + (i % 3) * 0.1, volume: 1e6 })), index: days(k).map((t, i) => ({ time: t, close: 1500 + i })), quote: { price: 25.4, prev: 25.2 }, limit: '', vol: 2e6, foreign: null, foreignDays: null, own: null, fund: null, roeMed: null, rs: null, fg: null, live: false });
test('một mã: giá ra đồng, nến cuối theo giá đang hiện, chỉ còn cảnh có số', () => {
  const d = D.symbol(stock(60), { share: 1, sectors: [{ name: 'Tài nguyên cơ bản', n: 40, pct: null }, { name: 'Ngân hàng', n: 27, pct: null }] }), e = d.bars[d.bars.length - 1];
  assert.strictEqual(d.price, 25400); assert.strictEqual(d.chg, 200); assert.strictEqual(e.c, 25400); assert.strictEqual(e.v, 2e6); assert.strictEqual(d.valueEst, true); assert.strictEqual(d.total, 67);
  assert.deepStrictEqual(run('symbol', d).names, ['intro', 'price', 'ma', 'volume', 'compare', 'end']);
});
test('một mã mới lên sàn 5 phiên, không rõ ngành, không khối lượng', () => { const r = stock(5); r.bars.forEach((b) => { b.volume = 0; }); r.vol = 0; r.sector = ''; run('symbol', D.symbol(r, {})); assert.strictEqual(D.symbol(stock(4), {}), null); });
test('khối ngoại: ngày nguồn có số mà không mua bán là 0, ngày thiếu thì bỏ, thiếu phiên đang xem thì không dựng', () => {
  const t = days(6), row = (i, v) => ({ time: t[i], net: v }), k = (i) => new Date(t[i] * 1000).toISOString().slice(0, 10);
  const f = D.foreignOf([row(0, 1e9), { time: t[1], net: null, missing: true }, { time: t[2], net: null, missing: true }, row(3, -2e9), row(4, -1e9), row(5, -4e9)], [k(1)], k(5));
  assert.deepStrictEqual(f.days, [1, 0, -2, -1, -4]); assert.strictEqual(f.streak, -3); assert.strictEqual(f.net20, -6);
  assert.strictEqual(D.foreignOf([row(3, 1e9)], [], k(5)), null);
});
test('kỳ báo cáo đọc được nhiều kiểu ghi', () => { ['2026Q3', 'Q3/2026', '3/2026', '2026-3', 'Quý 3 2026'].forEach((s) => assert.strictEqual(D.quarter(s), 'quý 3/2026', s)); assert.strictEqual(D.quarter(null), ''); });

test('đường MA: tính như bản tin chữ, thiếu phiên cho đường nào thì bỏ đường đó, mã nằm trên / dưới ghi đúng', () => {
  const c = Array.from({ length: 230 }, (_, i) => 100 + i), d = c.map((_, i) => 'd' + i), m = D.maOf('X', d, c, 0);
  assert.deepStrictEqual(m.l.map((q) => q.k), [20, 50, 200]); assert.strictEqual(m.p.length, 60); m.l.forEach((q) => { assert.strictEqual(q.v.length, 60); assert.ok(Math.abs(q.v[59] - (329 - (q.k - 1) / 2)) < 1e-9); });
  assert.strictEqual(m.l[2].v[0], null); assert.deepStrictEqual(D.maOf('X', d.slice(0, 70), c.slice(0, 70), 0).l.map((q) => q.k), [20, 50]); assert.strictEqual(D.maOf('X', d.slice(0, 19), c.slice(0, 19), 0), null);
  // Câu tóm xét cả thứ tự và hướng đường, không chỉ giá trên hay dưới. l = [đầu, cuối] của từng đường MA; giá đi thẳng từ p0 tới p1.
  const lin = (a) => Array.from({ length: 60 }, (_, i) => a[0] + (a[1] - a[0]) * i / 59);
  const s = sample('market'), w = (p, l) => { s.ma = { name: 'VN-Index', dec: 2, d: d.slice(0, 60), p: Array.isArray(p) ? lin(p) : p(), l: l.map((a, i) => ({ k: [20, 50, 200][i], v: lin(a) })) }; const r = run('market', s); assert.ok(r.names.indexOf('ma') === 2); return r.words; };
  const jump = (a, b) => () => Array.from({ length: 60 }, (_, i) => (i < 57 ? a : b));
  assert.ok(/Dưới cả ba đường, xu hướng còn yếu/.test(w([100, 80], [[110, 90], [115, 95], [120, 105]])));
  assert.ok(/Trên cả ba đường, xu hướng tăng rõ/.test(w([100, 130], [[90, 120], [85, 110], [80, 95]])));
  const vnm = w(jump(90, 110), [[105, 98], [110, 96], [112, 104]]); assert.ok(/Mới vượt cả ba đường, MA200 còn đi xuống/.test(vnm)); assert.ok(!/tăng rõ|còn nguyên/.test(vnm));
  assert.ok(/Mới thủng cả ba đường, MA200 còn đi lên/.test(w(jump(130, 80), [[110, 118], [100, 112], [90, 104]])));
  assert.ok(/Trên cả ba đường, MA200 đi ngang/.test(w([110, 130], [[90, 120], [85, 110], [95, 95]]))); assert.ok(/Trên cả ba đường, MA200 đang đi lên/.test(w([110, 130], [[90, 105], [85, 110], [80, 95]])));
  assert.ok(/Trên MA20 nhưng dưới MA50, MA200/.test(w([100, 100], [[90, 90], [120, 120], [130, 130]]))); assert.ok(/Trên cả hai đường/.test(w([100, 100], [[90, 90], [80, 80]]))); w([100, 100], [[100, 100]]);
});
test('VN-Index: nến trang chỉ ~80 phiên thì nối nến dài vào trước để có MA200, không trùng ngày', () => {
  const day = 86400, t0 = 1735689600, long = Array.from({ length: 300 }, (_, i) => ({ time: t0 + i * day, close: 1000 + i })), bars = long.slice(-80).map((b) => Object.assign({}, b)), q = { name: 'VN-Index', price: 1299, chg: 1, pct: 0.001, high: 1300, low: 1290 };
  const b = { indices: [q], bars: bars, date: new Date((bars[79].time + 7 * 3600) * 1000).toISOString().slice(0, 10) };
  assert.deepStrictEqual(D.market(b, {}).ma.l.map((l) => l.k), [20, 50]);
  const m = D.market(b, { long: long }).ma; assert.deepStrictEqual(m.l.map((l) => l.k), [20, 50, 200]); assert.strictEqual(new Set(m.d).size, 60); assert.ok(Math.abs(m.l[2].v[59] - (1299 - 99.5)) < 1e-9); assert.strictEqual(m.p[59], 1299);
});
test('mọi bảng màu vẽ được, đổi bảng này sang bảng kia không sót màu cũ', () => { Object.keys(M.THEMES).forEach((k) => { M.theme(k); run('market', sample('market', 'crash')); run('symbol', sample('symbol')); }); assert.strictEqual(M.theme('khong-co'), 'ngoc'); assert.deepStrictEqual(Object.keys(M.THEMES), ['navy', 'bac', 'hong', 'ngoc']); });

// ---------- Nút, tệp ----------
test('trang Tổng quan có hai nút, chỉ nạp js/motion-open.js; các tệp còn lại nạp khi bấm và có thật', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'overview.html'), 'utf8'), open = fs.readFileSync(J('motion-open.js'), 'utf8');
  assert.ok(/id="ov-motion"/.test(html) && /id="ov-s-motion"/.test(html) && /motion-open\.js/.test(html) && !/motion-player\.js|motion\.js/.test(html));
  const files = /FILES = \[([^\]]+)\]/.exec(open)[1].match(/[\w-]+\.js/g); assert.ok(files.length >= 6); files.forEach((f) => assert.ok(fs.existsSync(J(f)), f));
});
test('các tệp chỉ chạy trong trang không lỗi cú pháp, không gọi mạng ngoài phông chữ', () => { ['motion-player.js', 'motion-music.js', 'motion-open.js'].forEach((f) => { const s = fs.readFileSync(J(f), 'utf8'); new vm.Script(s); assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(s), f); }); });
console.log('motion.test.js: ' + n + ' kiểm thử đạt');
