// Kiểm thử danh mục chỉ báo (js/chart-studies.js), công cụ vẽ (phần tính toán của js/chart-drawings.js)
// và gộp nến tháng (js/data.js): node tests/chart-studies.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
require(path.join(__dirname, '..', 'js', 'chart-super.js'));
require(path.join(__dirname, '..', 'js', 'chart-studies.js'));
require(path.join(__dirname, '..', 'js', 'chart-drawings.js'));
require(path.join(__dirname, '..', 'js', 'data.js'));
const S = globalThis.VST.chartStudies;
const D = globalThis.VST.chartDraw;
const agg = globalThis.VST.aggregateBars;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, msg, tol) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }

// 400 nến ngày có xu hướng và dao động, khối lượng thay đổi.
const t0 = Date.UTC(2024, 0, 1);
const bars = [];
let p = 50;
for (let i = 0; i < 400; i++) {
  const o = p;
  p = Math.max(5, p * (1 + Math.sin(i / 7) * 0.015 + Math.cos(i / 3) * 0.008));
  bars.push({ timestamp: t0 + i * 86400000, open: o, close: p, high: Math.max(o, p) * 1.01, low: Math.min(o, p) * 0.99, volume: 1e5 + (i % 17) * 3e4 });
}

test('danh mục: hơn 40 chỉ báo, id không trùng, đủ trường', function () {
  eq(S.LIST.length >= 40, true, 'số chỉ báo');
  const ids = {};
  S.LIST.forEach((s) => {
    eq(!ids[s.id], true, 'trùng id ' + s.id);
    ids[s.id] = 1;
    eq(typeof s.name === 'string' && s.name.length > 0, true, 'tên ' + s.id);
    eq(S.CATS.some((c) => c.id === s.cat), true, 'nhóm ' + s.id);
    s.plots.forEach((pl) => eq(/^#[0-9a-f]{6}$/i.test(pl.color), true, 'màu ' + s.id + '.' + pl.key));
  });
});

test('mọi chỉ báo đều tính ra giá trị hữu hạn ở nến cuối', function () {
  S.LIST.forEach((s) => {
    if (s.custom || s.sparse || s.ext || !s.plots.length) return; // chỉ vẽ hình (vùng, nhãn) hoặc chỉ có dấu ở vài nến: kiểm ở bài riêng
    const r = S.compute(s.id, bars, S.defaults(s.id));
    eq(r.length, bars.length, 'độ dài ' + s.id);
    const last = r[r.length - 1];
    const keys = s.plots.map((pl) => pl.key).filter((k) => last[k] != null);
    eq(keys.length > 0, true, 'không có giá trị ở nến cuối: ' + s.id);
    keys.forEach((k) => eq(isFinite(last[k]), true, s.id + '.' + k));
  });
});

test('SMA/EMA khớp VST.indicators, nguồn giá (C+T)/2', function () {
  const closes = bars.map((b) => b.close);
  const sma = globalThis.VST.indicators.sma(closes, 20);
  const r = S.compute('sma', bars, { len: 20, src: 'close' });
  near(r[399].v, sma[399], 'sma');
  const hl2 = bars.map((b) => (b.high + b.low) / 2);
  const e = globalThis.VST.indicators.ema(hl2, 10);
  near(S.compute('ema', bars, { len: 10, src: 'hl2' })[399].v, e[399], 'ema hl2');
});

test('RSI nằm trong 0–100, BB trên ≥ giữa ≥ dưới', function () {
  S.compute('rsi', bars, S.defaults('rsi')).forEach((x) => { if (x.v != null) eq(x.v >= 0 && x.v <= 100, true, 'rsi'); });
  S.compute('boll', bars, S.defaults('boll')).forEach((x) => { if (x.mid != null) eq(x.upper >= x.mid && x.mid >= x.lower, true, 'bb'); });
});

test('cleanParams: ép số về khoảng, làm tròn số nguyên, ô chọn lạ → mặc định', function () {
  const p = S.cleanParams('boll', { len: '9999', mult: '2,5', src: 'abc' });
  eq(p.len, 500); eq(p.mult, 2.5); eq(p.src, 'close');
  eq(S.cleanParams('ema', { len: 12.7 }).len, 13);
  eq(S.cleanParams('ema', { len: -3 }).len, 1);
});

test('create: thêm lần 2 cùng chỉ báo một đường thì đổi màu, uid khác nhau', function () {
  const a = S.create('ema', []);
  const b = S.create('ema', [a]);
  eq(a.uid !== b.uid, true, 'uid');
  eq(a.colors.v !== b.colors.v, true, 'màu');
  eq(S.create('khong-co', []), null);
});

test('normalizeList: bỏ mục hỏng, sửa màu sai, uid trùng', function () {
  const list = S.normalizeList([
    { uid: 'x1', id: 'rsi', params: { len: 7 }, colors: { v: 'red' } },
    { uid: 'x1', id: 'macd' },
    { id: 'khong-co' }, null, 'abc',
    { uid: '<b>', id: 'sma', hidden: 1 },
  ]);
  eq(list.length, 3);
  eq(list[0].params.len, 7);
  eq(list[0].colors.v, S.get('rsi').plots[0].color, 'màu sai → mặc định');
  eq(list[1].uid !== 'x1', true, 'uid trùng được đổi');
  eq(/^[a-z0-9_]+$/i.test(list[2].uid), true, 'uid lạ được thay');
  eq(list[2].hidden, true);
});

test('label: tên ngắn + tham số, bỏ nguồn Đóng cửa và tham số tắt', function () {
  eq(S.label({ id: 'boll', params: { len: 20, mult: 2, src: 'close' } }), 'BB 20 2');
  eq(S.label({ id: 'rsi', params: { len: 14, src: 'hl2', ma: 0 } }), 'RSI 14 (C+T)/2');
  eq(S.label({ id: 'vol', params: { ma: 0 } }), 'KL');
  eq(S.label({ id: 'boll', params: { len: 20, mult: 2.5, src: 'close' } }), 'BB 20 2,5');
});

test('search: không phân biệt dấu, tìm theo tên tắt và mô tả', function () {
  eq(S.search('ichimoku').some((s) => s.id === 'ichimoku'), true);
  eq(S.search('trung binh').some((s) => s.id === 'sma'), true);
  eq(S.search('RSI').some((s) => s.id === 'rsi'), true);
  eq(S.search('rsi')[0].id, 'rsi', 'tên tắt khớp đúng lên đầu'); eq(S.search('bollinger')[0].id, 'boll'); eq(S.search('xu huong').some((s) => s.id === 'dmi'), true);
  eq(S.search('khong co gi').length, 0);
  eq(S.search('').length, S.LIST.length);
});

test('fromLegacy: cấu hình bật/tắt cũ → danh sách chỉ báo', function () {
  const l = S.fromLegacy({ ma20: true, ma50: false, ma200: true, bb: true, vp: false, vol: true, rsi: true, macd: false }, { ma20: '#111111' });
  eq(l.map((x) => x.id).join(','), 'sma,sma,boll,vol,rsi');
  eq(l[0].params.len, 20); eq(l[1].params.len, 200);
  eq(l[0].colors.v, '#111111');
  eq(new Set(l.map((x) => x.uid)).size, l.length, 'uid không trùng');
});

test('zigzag: chỉ nối các đỉnh / đáy đổi chiều ≥ ngưỡng %', function () {
  const h = [10, 11, 12, 11, 10, 9, 10, 11, 13, 12];
  const l = h.map((v) => v - 0.5);
  const z = S._.zigzag(h, l, 10);
  const pts = z.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0);
  eq(pts.length >= 3, true, 'số điểm');
});

test('pivot: mức P = (C+T+Đ)/3 của kỳ trước', function () {
  const r = S.compute('pivot', bars, { period: 'month' });
  const last = r[r.length - 1];
  eq(last.p != null && last.r1 > last.p && last.s1 < last.p, true);
});

test('Fibonacci: thoái lui và mở rộng', function () {
  eq(D.calc.fibRetrace(100, 50, 0), 50);
  eq(D.calc.fibRetrace(100, 50, 1), 100);
  near(D.calc.fibRetrace(100, 50, 0.618), 80.9);
  near(D.calc.fibExtension(10, 20, 15, 1.618), 31.18);
  eq(D.FIB_LEVELS.indexOf(0.618) >= 0 && D.FIB_LEVELS.indexOf(1.618) >= 0, true);
});

test('Thước đo và vị thế mua / bán', function () {
  const m = D.calc.measure(50, 55, 10, 14 * 86400000);
  eq(m.diff, 5); near(m.pct, 10); eq(m.bars, 10); eq(m.days, 14);
  const L = D.calc.position('long', 100, 110, 95);
  near(L.targetPct, 10); near(L.stopPct, -5); near(L.rr, 2);
  const Sh = D.calc.position('short', 100, 90, 104);
  near(Sh.targetPct, 10); near(Sh.stopPct, -4); near(Sh.rr, 2.5);
});

test('Hồi quy tuyến tính và tìm nến theo thời điểm', function () {
  const r = D.calc.regression([1, 3, 5, 7]);
  near(r.a, 1); near(r.b, 2); near(r.sd, 0);
  eq(D.calc.regression([1]), null);
  const list = [{ timestamp: 10 }, { timestamp: 20 }, { timestamp: 30 }];
  eq(D.calc.indexOf(list, 21), 1); eq(D.calc.indexOf(list, 26), 2); eq(D.calc.indexOf(list, 5), 0); eq(D.calc.indexOf([], 5), -1);
});

test('Gộp nến tháng theo giờ Việt Nam', function () {
  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000 - 7 * 3600; // 0h giờ VN
  const m = agg.toMonthly([
    { time: day(2024, 1, 30), open: 1, high: 2, low: 1, close: 2, volume: 10 },
    { time: day(2024, 1, 31), open: 2, high: 5, low: 2, close: 4, volume: 20 },
    { time: day(2024, 2, 1), open: 4, high: 4, low: 1, close: 3, volume: 5 },
  ]);
  eq(m.length, 2);
  eq(m[0].open, 1); eq(m[0].high, 5); eq(m[0].close, 4); eq(m[0].volume, 30);
  eq(m[1].open, 4); eq(m[1].low, 1);
});

test('Siêu chỉ báo: nhóm riêng đứng đầu, 30 chỉ báo, có tên tác giả', function () {
  eq(S.CATS[0].id, 'super');
  const sup = S.LIST.filter((s) => s.cat === 'super');
  eq(sup.length, 30, 'số Siêu chỉ báo');
  eq(sup.slice(0, 5).map((s) => s.id).join(','), 'tpo,svp,ribbon,bubble,sqz');
  sup.slice(5).forEach((s) => eq(typeof s.author === 'string' && s.author.length > 3, true, 'tác giả ' + s.id));
  eq(S.LIST.findIndex((s) => s.cat !== 'super'), 30, 'Siêu chỉ báo đứng liền đầu danh sách');
  eq(S.search('lorentzian')[0].id, 'lorentzian');
  eq(S.search('smart money')[0].id, 'smc');
});

// Nến có cú bứt phá để các vùng / tín hiệu xuất hiện.
const jumpy = [];
(function () {
  let q = 40;
  for (let i = 0; i < 600; i++) {
    const o = q;
    q = Math.max(5, q * (1 + Math.sin(i / 9) * 0.02 + Math.cos(i / 4) * 0.01 + (i % 41 === 0 ? 0.06 : i % 53 === 0 ? -0.06 : 0)));
    jumpy.push({ timestamp: t0 + i * 86400000, open: o, close: q, high: Math.max(o, q) * 1.008, low: Math.min(o, q) * 0.992, volume: 2e5 + (i % 11) * 4e4 });
  }
})();
const NEW_SUPER = S.LIST.filter((s) => s.cat === 'super').slice(5);

test('Siêu chỉ báo mới: tính được với ít / nhiều nến, khung ngày và khung phút', function () {
  const intra = jumpy.slice(0, 300).map((b, i) => Object.assign({}, b, { timestamp: Date.UTC(2026, 0, 5 + Math.floor(i / 50), 2) + (i % 50) * 300000 }));
  NEW_SUPER.forEach((s) => {
    [0, 1, 2, 5, 30].forEach((n) => { const r = S.compute(s.id, jumpy.slice(0, n), S.defaults(s.id)); eq(r.length, n, s.id + ' độ dài'); });
    [jumpy, intra].forEach((list) => {
      const r = S.compute(s.id, list, S.defaults(s.id));
      if (s.plots.length) {
        const ok = s.plots.some((pl) => r.slice(-60).some((d) => d[pl.key] != null && isFinite(d[pl.key])));
        eq(ok, true, s.id + ' có số ở cuối chuỗi');
      }
      if (s.shapes) {
        const sh = S.shapes(s.id, list, S.defaults(s.id));
        eq(!!sh, true, s.id + ' có hình');
        ['boxes', 'lines', 'segs', 'labels'].forEach((k) => (sh[k] || []).forEach((x) => {
          const nums = [x.from, x.i, x.i0, x.i1, x.top, x.bot, x.price, x.p0, x.p1].filter((v) => v !== undefined);
          nums.forEach((v) => eq(isFinite(v), true, s.id + ' ' + k + ' tọa độ'));
          if (x.to != null) eq(x.to >= x.from, true, s.id + ' vùng kết thúc sau khi bắt đầu');
          if (x.top != null) eq(x.top >= x.bot, true, s.id + ' nóc ≥ đáy');
        }));
      }
    });
  });
});

test('Siêu chỉ báo mới: có tín hiệu / vùng trên dữ liệu bứt phá', function () {
  const has = (id, k) => { const sh = S.shapes(id, jumpy, S.defaults(id)); return sh[k].length; };
  ['utbot', 'ssl', 'chandelier', 'halftrend', 'rngf', 'trendmagic', 'coral', 'lorentzian', 'mama'].forEach((id) => eq(has(id, 'labels') > 0, true, id + ' nhãn Mua/Bán'));
  eq(has('smc', 'segs') > 0, true, 'SMC có BOS / CHoCH');
  eq(has('liqswing', 'boxes') > 0, true, 'vùng thanh khoản');
  eq(has('darvas', 'boxes') > 0, true, 'hộp Darvas');
  const sh = S.shapes('utbot', jumpy, Object.assign(S.defaults('utbot'), { sig: 'off' }));
  eq(sh.labels.length, 0, 'tắt nhãn');
});

test('Siêu chỉ báo mới: đường vẽ không dùng dữ liệu tương lai', function () {
  NEW_SUPER.filter((s) => s.plots.length).forEach((s) => {
    const full = S.compute(s.id, jumpy, S.defaults(s.id));
    [120, 333, 480].forEach((k) => {
      const part = S.compute(s.id, jumpy.slice(0, k + 1), S.defaults(s.id));
      s.plots.forEach((pl) => {
        const a = full[k][pl.key], b = part[k][pl.key];
        if (a == null && b == null) return;
        if (a == null || b == null || Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a))) throw new Error(s.id + '.' + pl.key + ' nến ' + k + ': ' + a + ' ≠ ' + b);
      });
    });
  });
});

test('Siêu chỉ báo mới: công thức mẫu', function () {
  // Laguerre RSI và Minervini trong khoảng, Fisher đối xứng, Weis cộng dồn KL, RVOL khung ngày = KL / TB N nến trước.
  const l = S.compute('lrsi', jumpy, S.defaults('lrsi'));
  l.forEach((d) => { if (d.v != null && (d.v < 0 || d.v > 100)) throw new Error('LRSI ngoài 0–100'); });
  const m = S.compute('minervini', jumpy, S.defaults('minervini'));
  m.forEach((d) => { if (d.v != null && (d.v < 0 || d.v > 7 || d.v !== Math.round(d.v))) throw new Error('Minervini ngoài 0–7'); });
  const r = S.compute('rvol', jumpy, S.defaults('rvol'));
  const k = 200, avg = jumpy.slice(k - 10, k).reduce((t, b) => t + b.volume, 0) / 10;
  near(r[k].v, jumpy[k].volume / avg, 'RVOL', 1e-9);
  const w = S.compute('weis', jumpy, S.defaults('weis'));
  eq(w[10].v >= jumpy[10].volume, true, 'Weis cộng dồn');
  const c = S.compute('cvd', jumpy.slice(0, 3), { period: 'none', ma: 0 });
  const delta = (b) => b.volume * (2 * b.close - b.high - b.low) / (b.high - b.low);
  near(c[2].v, delta(jumpy[0]) + delta(jumpy[1]) + delta(jumpy[2]), 'CVD', 1e-6);
});

test('hồ sơ khối lượng: tổng KL bảo toàn, VAL ≤ POC ≤ VAH, vùng giá trị ≥ 70%', function () {
  const c = S.columns(bars);
  const pr = S.volumeProfile(c, 0, 99, 24, 70);
  const total = bars.slice(0, 100).reduce((t, b) => t + b.volume, 0);
  near(pr.tot.reduce((t, x) => t + x, 0), total, 'tổng KL', 1e-3);
  if (!(pr.val <= pr.pocPrice && pr.pocPrice <= pr.vah)) throw new Error('thứ tự mức');
  let va = 0;
  for (let r = pr.vaLo; r <= pr.vaHi; r++) va += pr.tot[r];
  if (va < total * 0.7 - 1e-6) throw new Error('vùng giá trị < 70%');
  const sess = S.profileSessions(c, { period: 'month', rows: 24, va: 70 }, 0, bars.length - 1);
  if (sess.length < 12) throw new Error('chia phiên theo tháng sai: ' + sess.length);
  eq(sess[0].from, 0); eq(sess[sess.length - 1].to, bars.length - 1);
});

test('TPO: mỗi ô là một khung con, chữ A…Z rồi a…z', function () {
  const c = S.columns(bars);
  const sess = S.tpoSessions(c, { period: 'month', bracket: 30, rows: 20, va: 70 }, 0, bars.length - 1);
  const s0 = sess[0], n = s0.to - s0.from + 1;
  eq(s0.prof.brackets, n); // khung ngày: mỗi nến một khung con
  const cells = s0.prof.cells.reduce((t, r) => t + r.length, 0);
  if (cells < n) throw new Error('thiếu ô');
  eq(S.tpoLetter(0), 'A'); eq(S.tpoLetter(25), 'Z'); eq(S.tpoLetter(26), 'a');
});

test('dải băng MA: độ dài các đường, Fibonacci tự động từ 2 điểm xoay cuối', function () {
  eq(S.ribbonLengths({ start: 8, step: 8, count: 4 }).join(','), '8,16,24,32');
  eq(S.ribbonLengths({ start: 5, step: 5, count: 40 }).length, 12);
  const c = S.columns(bars);
  const f = S.autoFib(c.high, c.low, 5);
  if (!f || !(f.a.i < f.b.i)) throw new Error('không có 2 điểm xoay');
  const r = S.compute('ribbon', bars, S.defaults('ribbon'));
  const last = r[r.length - 1];
  if (!isFinite(last.f) || !isFinite(last.s)) throw new Error('thiếu đường');
});

test('bong bóng: đổi phía khi cắt mức giữa, độ đậm theo KL trong 0,25–2,5', function () {
  const b = S.bubbles([60, 70, 55, 40, 30, 45, 52], [1, 1, 1, 9, 9, 9, 1], 50);
  eq(b.length, 3);
  eq(b[0].side, 1); eq(b[0].peak, 70); eq(b[1].side, -1); eq(b[1].peak, 30); eq(b[1].from, 3); eq(b[1].to, 5);
  if (!(b[1].weight > b[0].weight)) throw new Error('KL lớn phải đậm hơn');
  b.forEach((x) => { if (x.weight < 0.25 || x.weight > 2.5) throw new Error('độ đậm ngoài khoảng'); });
});

test('Mẫu chỉ báo: lưu, ghi đè cùng tên, dọn dữ liệu hỏng, áp dụng uid mới', function () {
  const T = S.templates;
  const st = [S.create('ema', []), S.create('rsi', [])];
  let r = T.save([], '  Lướt   sóng ', st, 1);
  eq(r.error, null); eq(r.list.length, 1); eq(r.list[0].name, 'Lướt sóng'); eq(r.list[0].studies.length, 2);
  eq(r.list[0].studies[0].uid, undefined, 'không lưu uid');
  eq(T.save(r.list, '', st).error, 'Nhập tên mẫu.');
  eq(T.save(r.list, 'X', []).error, 'Biểu đồ chưa có chỉ báo nào để lưu.');
  r = T.save(r.list, 'Khác', [st[0]], 2);
  r = T.save(r.list, 'lướt SÓNG', [st[1]], 3);
  eq(r.list.map((t) => t.name).join('|'), 'lướt SÓNG|Khác', 'ghi đè cùng tên, mới lên đầu');
  eq(r.list[0].studies[0].id, 'rsi');
  const dirty = T.clean([null, { name: 'A', studies: [{ id: 'khong-co' }] }, { name: 'B', studies: [{ id: 'sma' }] }, { name: 'b', studies: [{ id: 'sma' }] }, 'x']);
  eq(dirty.length, 1, 'bỏ mẫu rỗng / trùng tên / hỏng'); eq(dirty[0].name, 'B');
  const a1 = T.apply(r.list[1]);
  eq(a1.length, 1); eq(a1[0].id, 'ema');
  if (!a1[0].uid || a1[0].uid === r.list[1].studies[0].uid) throw new Error('uid mới');
  eq(T.remove(r.list, 'Khác').length, 1);
  let big = [];
  for (let i = 0; i < T.MAX; i++) big = T.save(big, 'M' + i, st).list;
  eq(T.save(big, 'Mới', st).error, 'Tối đa ' + T.MAX + ' mẫu, hãy xóa bớt.');
  eq(T.save(big, 'M3', st).error, null, 'ghi đè vẫn được khi đầy');
});

test('normalizeList: giữ độ dày nét hợp lệ (1–4), bỏ giá trị lạ', function () {
  const list = S.normalizeList([{ id: 'rsi', width: 3 }, { id: 'rsi', width: 9 }, { id: 'rsi', width: '2' }, { id: 'rsi' }]);
  eq(list[0].width, 3);
  eq('width' in list[1], false);
  eq(list[2].width, 2);
  eq('width' in list[3], false);
});


test('chỉ báo chuẩn bổ sung: giá tăng đều thì CMO = TSI = 100, SMMA đúng công thức Wilder, Alligator dịch phải', function () {
  const up = [];
  for (let i = 0; i < 120; i++) up.push({ timestamp: i * 864e5, open: 10 + i, high: 11 + i, low: 9.5 + i, close: 10.8 + i, volume: 1000 + i });
  const last = (id, k, p) => { const r = S.compute(id, up, Object.assign(S.defaults(id), p || {})); return r[r.length - 1][k]; };
  eq(Math.round(last('cmo', 'v')), 100);
  eq(Math.round(last('tsi', 'v')), 100);
  eq(+last('bop', 'v').toFixed(4), +(0.8 / 1.5).toFixed(4));
  const ss = S.compute('smma', up.slice(0, 4), { len: 2, src: 'close' }).map((x) => x.v);
  eq(ss[1], 11.3); eq(ss[2], (11.3 + 12.8) / 2); // SMA rồi (trước + giá) / 2
  const al = S.compute('alligator', up, S.defaults('alligator'));
  eq(al[12 + 8 - 1].jaw == null, true); eq(al[12 + 8].jaw != null, true);
  const ch = last('chop', 'v'); eq(ch > 0 && ch < 100, true);
  eq(last('stdev', 'v', { len: 3 }).toFixed(4), Math.sqrt(2 / 3).toFixed(4));
});

test('Fractal Williams, đỉnh / đáy xoay, khối lượng ròng, RCI', function () {
  const hs = [1, 2, 5, 2, 1, 2, 3, 2, 1, 0.5, 1, 2];
  const b = hs.map((h, i) => ({ timestamp: i, open: h, high: h, low: h - 0.2, close: h, volume: 10 }));
  const f = S.compute('fractals', b, { n: 2 });
  eq(f.map((x) => (x.up != null ? 'U' : x.dn != null ? 'D' : '.')).join(''), '..U.D.U..D..');
  const tie = [1, 2, 5, 5, 2, 1, 0.5].map((h, i) => ({ timestamp: i, open: h, high: h, low: h - 0.2, close: h, volume: 1 }));
  eq(S.compute('fractals', tie, { n: 2 })[3].up, 5); // đỉnh bằng nhau bên trái vẫn là fractal (nến sau)
  const pv = S.compute('pivhl', b, { left: 2, right: 2 });
  eq(pv[2].up, 5); eq(pv[9].dn, 0.3);
  const nv = S.compute('netvol', b, {});
  eq(nv.slice(0, 4).map((x) => x.v).join(','), '0,10,10,-10');
  const rc = S.compute('rci', b.slice(0, 3), { len: 3, src: 'close' });
  eq(rc[2].v, 100); // giá tăng đúng theo thời gian
});

test('chỉ báo trên chỉ báo: compute dùng mảng nguồn thay giá, normalize giữ / bỏ trường on', function () {
  const b = [];
  for (let i = 0; i < 30; i++) b.push({ timestamp: i, open: 10, high: 11, low: 9, close: 10 + (i % 5), volume: 100 });
  const ext = b.map((_, i) => i);
  const r = S.compute('sma', b, { len: 3, src: 'close' }, ext);
  eq(r[29].v, 28); // trung bình 27, 28, 29 của nguồn chứ không phải giá
  eq(S.compute('sma', b, { len: 3, src: 'close' })[29].v != null, true);
  eq(JSON.stringify(S.normalize({ id: 'sma', uid: 'a1', on: { uid: 'r1', key: 'v' } }).on), '{"uid":"r1","key":"v"}');
  eq(S.normalize({ id: 'vol', uid: 'a2', on: { uid: 'r1', key: 'v' } }).on, undefined); // KL không có Nguồn giá
  eq(S.normalize({ id: 'sma', uid: 'a3', on: { uid: 'a3', key: 'v' } }).on, undefined); // không tự tính trên chính nó
});

test('chuyển chỗ vẽ chỉ báo: normalize giữ pane hợp lệ', function () {
  eq(S.normalize({ id: 'rsi', uid: 'r1', pane: 'price' }).pane, 'price');
  eq(S.normalize({ id: 'rsi', uid: 'r1', pane: 'own' }).pane, undefined); // RSI vốn ở khung riêng
  eq(S.normalize({ id: 'sma', uid: 'm1', pane: 'own' }).pane, 'own');
  eq(S.normalize({ id: 'vol', uid: 'v1', pane: 'own' }).pane, undefined);
  eq(S.normalize({ id: 'vp', uid: 'p1', pane: 'own' }).pane, undefined); // hồ sơ khối lượng tự vẽ: không chuyển
});

test('Đánh giá kỹ thuật: giá tăng đều thì nhóm trung bình động = +1, kết quả trong [−1, 1]', function () {
  const up = [];
  for (let i = 0; i < 260; i++) up.push({ timestamp: i * 864e5, open: 10 + i * 0.1, high: 10.3 + i * 0.1, low: 9.8 + i * 0.1, close: 10.2 + i * 0.1, volume: 1000 });
  const r = S.compute('techrating', up, S.defaults('techrating'));
  const last = r[r.length - 1];
  eq(last.ma >= 0.9, true); // HMA bám sát giá tuyến tính nên cho 0, còn lại đều mua
  eq(last.v >= -1 && last.v <= 1, true);
  eq(last.osc >= -1 && last.osc <= 1, true);
});

test('Chop Zone, sức mạnh xu hướng, trung vị: giá tăng đều', function () {
  const up = [];
  for (let i = 0; i < 80; i++) up.push({ timestamp: i, open: 10 + i, high: 10.5 + i, low: 9.5 + i, close: 10.2 + i, volume: 1 });
  const last = (id, p) => { const r = S.compute(id, up, Object.assign(S.defaults(id), p || {})); return r[r.length - 1]; };
  eq(+last('trendstr').v.toFixed(6), 1);
  eq(last('chopzone')._s_v, 10); // EMA dốc lên mạnh: màu xanh ngọc
  eq(last('median', { len: 3 }).m, 88); // trung vị (C+T)/2 của 3 nến cuối = 87, 88, 89 → 88
});

test('AC, sai số chuẩn, ASI, Woodies, kênh MA, quy tắc đa số', function () {
  const up = [];
  for (let i = 0; i < 80; i++) up.push({ timestamp: i, open: 10 + i, high: 10.5 + i, low: 9.5 + i, close: 10.2 + i, volume: 1 });
  const last = (id, p) => { const r = S.compute(id, up, Object.assign(S.defaults(id), p || {})); return r[r.length - 1]; };
  eq(Math.abs(last('ac').v) < 1e-9, true); // AO không đổi trên chuỗi tăng đều → gia tốc 0
  eq(last('stderr').v < 1e-9, true); // tăng đều tuyệt đối: sai số chuẩn 0
  const b = last('sebands'); eq(Math.abs(b.upper - b.lower) < 1e-9, true);
  eq(last('asi').v > 0, true);
  eq(last('woodies').v > 0, true);
  eq(+last('machannel').upper.toFixed(4), 80); // trung bình giá cao 20 nến cuối: 70,5 … 89,5 → 80
  eq(last('majority').v, 100);
});

test('Chỉ báo hiện theo khung thời gian: chỉ giữ intra / day', function () {
  const one = (v) => S.normalizeList([{ uid: 'a1', id: 'rsi', vis: v }])[0].vis;
  eq(one('intra'), 'intra');
  eq(one('day'), 'day');
  eq(one('x'), undefined);
  eq(one(null), undefined);
});

test('Cao / thấp 52 tuần và VWAP trượt theo thời gian', function () {
  const D = 86400000, bars = [];
  for (let i = 0; i < 400; i++) bars.push({ timestamp: i * D, open: 10 + i, high: 10.5 + i, low: 9.5 + i, close: 10 + i, volume: 1 });
  const r = S.compute('hl52', bars, S.defaults('hl52')), last = r[r.length - 1];
  eq(last.hi, 409.5); // giá tăng đều: cao nhất là nến cuối
  eq(last.lo, 9.5 + 399 - 363); // 52 tuần = 364 ngày: nến xa nhất còn trong cửa sổ là nến 36
  const v = S.compute('rvwap', bars, Object.assign(S.defaults('rvwap'), { days: 3 }));
  eq(+v[v.length - 1].v.toFixed(4), 408); // trung bình (C+T+Đ)/3 của 3 nến cuối = 407, 408, 409
});

test('VWAP: dải độ lệch chuẩn tắt mặc định, bật thì đối xứng quanh VWAP', function () {
  const bars = [];
  for (let i = 0; i < 30; i++) bars.push({ timestamp: Date.UTC(2026, 11, 1, 2, i), open: 10, high: 10 + (i % 3), low: 10 - (i % 3), close: 10 + (i % 2), volume: 1 + i });
  const off = S.compute('vwap', bars, S.defaults('vwap')).pop();
  eq(off.u1 == null, true);
  const on = S.compute('vwap', bars, Object.assign(S.defaults('vwap'), { b1: 1 })).pop();
  eq(on.u1 > on.v && on.d1 < on.v, true);
  eq(Math.abs((on.u1 - on.v) - (on.v - on.d1)) < 1e-9, true);
});

test('BB: kiểu đường giữa và dịch phải', function () {
  const bars = [];
  for (let i = 0; i < 60; i++) bars.push({ timestamp: i, open: 10, high: 11 + (i % 5), low: 9, close: 10 + (i % 7), volume: 1 });
  const base = S.compute('boll', bars, S.defaults('boll')).pop();
  const same = S.compute('boll', bars, Object.assign(S.defaults('boll'), { ma: 'sma', offset: 0 })).pop();
  eq(+base.mid.toFixed(6), +same.mid.toFixed(6));
  const e = S.compute('boll', bars, Object.assign(S.defaults('boll'), { ma: 'ema' })).pop();
  eq(Math.abs(e.mid - base.mid) > 1e-6, true); // EMA khác SMA
  eq(Math.abs((e.upper - e.mid) - (base.upper - base.mid)) < 1e-9, true); // cùng độ lệch chuẩn của nguồn
  const sh = S.compute('boll', bars, Object.assign(S.defaults('boll'), { offset: 3 }));
  const nos = S.compute('boll', bars, S.defaults('boll'));
  eq(+sh[50].mid.toFixed(6), +nos[47].mid.toFixed(6));
});
test('MTF: gộp nến ngày thành tuần (thứ Hai đầu tuần, giờ VN), trải về không nhìn trước', function () {
  // 2026-12-07 là thứ Hai. 10 phiên ngày làm việc: 2 tuần.
  const mon = Date.UTC(2026, 11, 7) - 7 * 3600000;
  const days = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
  const list = days.map((d, i) => ({ timestamp: mon + d * 86400000, open: 10 + i, high: 11 + i, low: 9 + i, close: 10 + i, volume: 100 }));
  const g = S.mtfGroup(list, 'W');
  eq(g.bars.length, 2);
  eq(g.bars[0].open, 10); eq(g.bars[0].close, 14); eq(g.bars[0].high, 15); eq(g.bars[0].low, 9); eq(g.bars[0].volume, 500);
  eq(g.idx[4], 0); eq(g.idx[5], 1); eq(g.last[0], 4);
  const res = g.bars.map((b, i) => ({ v: i + 1 }));
  const out = S.mtfSpread(res, g, list.length);
  // Tuần 1 đã đóng: chỉ nến cuối tuần 1 có giá trị tuần 1; trước đó chưa có. Tuần 2 đang chạy: giữ giá trị tuần 1.
  eq(out[0].v, undefined); eq(out[3].v, undefined); eq(out[4].v, 1); eq(out[5].v, 1); eq(out[9].v, 1);
  eq(S.mtfGroup(list, 'M').bars.length, 1);
  eq(S.mtfGroup(list, 'D').bars.length, 10);
  eq(S.mtfSec('60') > S.mtfSec('15'), true); eq(S.mtfSec('W') > S.mtfSec('D'), true);
  const inst = S.normalize({ id: 'sma', params: {}, tf: 'W' }, 's1');
  eq(inst.tf, 'W'); eq(/Tuần$/.test(S.label(inst)), true);
  eq(S.normalize({ id: 'sma', params: {}, tf: 'X' }, 's1').tf, undefined);
});
test('RS và tương quan với chỉ số', function () {
  const list = [10, 11, 12, 13, 14].map((v, i) => ({ timestamp: i * 864e5, open: v, high: v, low: v, close: v, volume: 1 }));
  const r = S.compute('rs', list, { bench: 'auto', ma: 2 }, [100, null, 100, 104, 140]);
  eq(r[0].rs, 100); eq(r[1].rs, undefined); eq(r[2].rs, 120); eq(r[3].ma, (120 + 125) / 2);
  const c = S.compute('corr', list, { bench: 'auto', len: 3 }, [1, 2, 3, 2, 1]);
  eq(Math.round(c[2].v * 1000) / 1000, 1); eq(Math.round(c[4].v * 1000) / 1000, -1);
  eq(S.label({ id: 'rs', params: { bench: 'VN30', ma: 50 } }), 'RS 50');
});
test('Khối ngoại: ròng theo phiên, lũy kế bỏ qua phiên thiếu số', function () {
  const list = [1, 2, 3, 4].map((i) => ({ timestamp: i * 864e5, open: 10, high: 11, low: 9, close: 10, volume: 100 }));
  const r = S.compute('foreign', list, { ma: 0 }, [1.5, null, -0.5, 2]);
  eq(r[0].net, 1.5); eq(r[1].net, undefined); eq(r[1].cum, 1.5); eq(r[2].cum, 1); eq(r[3].cum, 3);
  const none = S.compute('foreign', list, { ma: 0 });
  eq(none[3].cum, undefined);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);

