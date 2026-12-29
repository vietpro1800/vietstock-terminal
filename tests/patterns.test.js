// Kiểm thử bộ quét mẫu hình js/patterns.js: node tests/patterns.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'indicators.js'));
const P = require(path.join(__dirname, '..', 'js', 'patterns.js'));

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(v, msg) { if (!v) throw new Error(msg || 'điều kiện sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ≈ ' + b + ', nhận ' + a); }

function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Nến từ các mốc [số phiên, giá]: đóng cửa đi thẳng giữa các mốc, thêm bóng nến nhỏ.
function legs(points, o) {
  o = o || {};
  const w = o.wick == null ? 0.004 : o.wick, r = rng(o.seed || 1);
  const closes = [points[0][1]];
  for (let k = 1; k < points.length; k++) {
    const n = points[k][0], a = points[k - 1][1], b = points[k][1];
    for (let j = 1; j <= n; j++) closes.push(a + ((b - a) * j) / n);
  }
  return closes.map(function (c, i) {
    const op = i ? closes[i - 1] : c, j = 1 + (r() - 0.5) * (o.noise || 0);
    const cl = c * j;
    return { time: 1700000000 + i * 86400, open: op, high: Math.max(op, cl) * (1 + w), low: Math.min(op, cl) * (1 - w), close: cl, volume: (o.vol || 1e6) * (0.8 + 0.4 * r()) };
  });
}
function walk(seed, n) {
  const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  let c = 20;
  const out = [];
  for (let i = 0; i < n; i++) {
    const op = c * (1 + 0.006 * g()), cl = Math.max(1, op * (1 + 0.02 * g()));
    out.push({ time: 1700000000 + i * 86400, open: op, high: Math.max(op, cl) * (1 + 0.008 * Math.abs(g())), low: Math.min(op, cl) * (1 - 0.008 * Math.abs(g())), close: cl, volume: 1e6 * Math.exp(0.5 * g()) });
    c = cl;
  }
  return out;
}
const has = (res, id) => res.events.some((e) => e.id === id);
const forming = (res, id) => res.forming.find((e) => e.id === id);
const ids = (res) => Array.from(new Set(res.events.map((e) => e.id))).join(', ') + ' | đang hình thành: ' + res.forming.map((e) => e.id).join(', ');
// Nền đi ngang đầu chuỗi để ATR, MA ổn định.
const lead = (p) => [[0, p], [8, p * 1.015], [8, p * 0.99], [8, p * 1.01], [8, p * 0.99], [8, p * 1.01], [8, p]];

test('danh mục: id không trùng, nhóm hợp lệ, có mô tả và chiều', function () {
  const seen = new Set(), groups = new Set(P.GROUPS.map((g) => g.id));
  P.LIST.forEach(function (p) {
    ok(!seen.has(p.id), p.id + ' trùng'); seen.add(p.id);
    ok(groups.has(p.group), p.id + ' nhóm lạ');
    ok(p.label && p.desc.length > 20, p.id + ' thiếu mô tả');
    ok(p.dir === 1 || p.dir === -1, p.id + ' thiếu chiều');
  });
  ok(P.LIST.length >= 60);
});

test('không nhìn trước tương lai: cắt bớt nến phía sau không đổi tín hiệu đã báo', function () {
  [3, 11, 27].forEach(function (seed) {
    const bars = walk(seed, 520);
    const full = P.scan(bars).events;
    [180, 301, 402, 477].forEach(function (k) {
      const cut = P.scan(bars.slice(0, k)).events;
      const key = (e) => e.i + ':' + e.id + ':' + e.shape + ':' + e.vol + ':' + e.trend + ':' + e.stop.toFixed(6) + ':' + e.target.toFixed(6);
      const a = cut.map(key).sort().join('\n'), b = full.filter((e) => e.i < k).map(key).sort().join('\n');
      ok(a === b, 'chuỗi ' + seed + ' cắt ở ' + k + ' cho kết quả khác');
    });
  });
});

test('Hai đáy: báo khi đóng cửa vượt đỉnh giữa, trước đó là đang hình thành', function () {
  const pts = lead(30).concat([[18, 20], [9, 23.5], [9, 20.1]]);
  const wait = P.scan(legs(pts.concat([[6, 23.0]])));
  const f = forming(wait, 'dblBottom');
  ok(f, 'chưa thấy đang hình thành: ' + ids(wait));
  near(f.geo.level, 23.6, 0.2, 'mức phá vỡ');
  ok(f.stop < f.entry && f.target > f.entry, 'mức lệnh');
  ok(!has(wait, 'dblBottom'), 'báo sớm');
  const done = P.scan(legs(pts.concat([[9, 25]])));
  ok(has(done, 'dblBottom'), 'không thấy: ' + ids(done));
});

test('Hai đỉnh và Vai đầu vai (đảo chiều giảm)', function () {
  const dt = P.scan(legs(lead(20).concat([[20, 30], [9, 26.5], [9, 29.9], [12, 24]])));
  ok(has(dt, 'dblTop'), 'hai đỉnh: ' + ids(dt));
  const hs = P.scan(legs(lead(20).concat([[18, 28], [7, 25.5], [9, 32], [9, 25.6], [7, 28.2], [12, 22]])));
  ok(has(hs, 'headShoulders'), 'vai đầu vai: ' + ids(hs));
  ok(!has(hs, 'dblTop'), 'không báo trùng hai đỉnh');
});

test('Vai đầu vai ngược và Ba đáy', function () {
  const hs = P.scan(legs(lead(32).concat([[18, 24], [7, 26.5], [9, 20], [9, 26.4], [7, 23.8], [12, 30]])));
  ok(has(hs, 'invHS'), ids(hs));
  const tb = P.scan(legs(lead(32).concat([[18, 22], [8, 25], [8, 22.05], [8, 25.1], [8, 22], [12, 28]])));
  ok(has(tb, 'triBottom'), ids(tb));
});

test('Tam giác tăng, tam giác giảm, nêm giảm', function () {
  const up = P.scan(legs(lead(20).concat([[12, 26], [8, 22], [9, 26], [7, 23.6], [7, 25.9], [4, 25], [6, 28]])));
  ok(has(up, 'ascTri'), 'tam giác tăng: ' + ids(up));
  const dn = P.scan(legs(lead(30).concat([[12, 22], [8, 27], [9, 22], [7, 24.6], [7, 22.05], [4, 23], [6, 19.5]])));
  ok(has(dn, 'descTri'), 'tam giác giảm: ' + ids(dn));
});

test('Cờ tăng: cột cờ dốc rồi nghỉ ngắn', function () {
  const base = lead(20).concat([[10, 27], [8, 25.8]]);
  const w = P.scan(legs(base));
  ok(forming(w, 'bullFlag'), 'đang hình thành: ' + ids(w));
  const r = P.scan(legs(base.concat([[3, 28]])));
  ok(has(r, 'bullFlag'), ids(r));
});

test('Nền giá tích lũy và phá đỉnh nền', function () {
  const flat = [[5, 30.8], [6, 29.2], [7, 30.7], [6, 29.4], [7, 30.6], [6, 29.6], [5, 30.4]];
  const base = lead(20).concat([[12, 22], [35, 30]]).concat(flat);
  const w = P.scan(legs(base));
  ok(forming(w, 'flatBase'), 'đang hình thành: ' + ids(w));
  const r = P.scan(legs(base.concat([[2, 32.5]])));
  ok(has(r, 'flatBase'), ids(r));
});

test('Cốc tay cầm', function () {
  const cup = [[10, 26], [10, 23], [10, 22], [12, 22.1], [10, 23.4], [10, 26.5], [6, 29.9], [6, 28.3]];
  const base = lead(22).concat([[20, 30]]).concat(cup);
  const w = P.scan(legs(base));
  ok(forming(w, 'cupHandle') || forming(P.scan(legs(base.concat([[2, 29]]))), 'cupHandle'), 'đang hình thành: ' + ids(w));
  const r = P.scan(legs(base.concat([[4, 31.5]])));
  ok(has(r, 'cupHandle'), ids(r));
});

test('VCP: ba nhịp co hẹp dần trong xu hướng tăng', function () {
  const pts = lead(20).concat([[60, 24], [60, 34], [12, 27.5], [14, 34], [9, 30.5], [10, 34.1], [6, 32.4], [4, 33.6]]);
  const w = P.scan(legs(pts));
  const f = forming(w, 'vcp');
  ok(f || has(w, 'vcp'), ids(w));
  const r = P.scan(legs(pts.concat([[3, 36]])));
  ok(has(r, 'vcp'), ids(r));
});

test('Mẫu hình nến: nhấn chìm tăng, búa, ba chàng lính, sao hôm', function () {
  const set = (list, extra) => { const b = list.slice(); const t = b[b.length - 1].time; extra.forEach((x, k) => b.push({ time: t + (k + 1) * 86400, open: x[0], high: x[1], low: x[2], close: x[3], volume: 1e6 })); return b; };
  const down = legs(lead(30).concat([[14, 24]]), { wick: 0.006 });
  const p = down[down.length - 1].close;
  ok(has(P.scan(set(down, [[p, p * 1.004, p * 0.978, p * 0.982], [p * 0.98, p * 1.022, p * 0.977, p * 1.02]])), 'bullEngulf'), 'nhấn chìm tăng');
  ok(has(P.scan(set(down, [[p * 0.995, p * 1.001, p * 0.955, p]])), 'hammer'), 'búa');
  const up = legs(lead(20).concat([[14, 25]]), { wick: 0.006 });
  const q = up[up.length - 1].close;
  ok(has(P.scan(set(up, [[q, q * 1.032, q * 0.998, q * 1.03], [q * 1.032, q * 1.04, q * 1.028, q * 1.034], [q * 1.03, q * 1.032, q * 0.998, q]])), 'eveningStar'), 'sao hôm');
  const side = legs(lead(20).concat([[10, 19.8]]), { wick: 0.006 });
  const s = side[side.length - 1].close;
  ok(has(P.scan(set(side, [[s, s * 1.022, s * 0.999, s * 1.02], [s * 1.02, s * 1.042, s * 1.018, s * 1.04], [s * 1.04, s * 1.064, s * 1.038, s * 1.062]])), 'soldiers'), 'ba chàng lính');
});

test('Phá đỉnh 52 tuần, nổ khối lượng, MA20 cắt MA50', function () {
  const b = legs(lead(30).concat([[80, 24], [80, 26], [80, 29.5], [10, 31]]), { noise: 0.004 });
  b[b.length - 1].volume = 5e6;
  const r = P.scan(b);
  ok(has(r, 'high52'), ids(r));
  ok(has(r, 'ma2050'), ids(r));
});

test('chuỗi chỉ có giá đóng cửa (tỷ giá ECB): không có mẫu nến, không có mẫu khối lượng', function () {
  const b = walk(5, 500).map((x) => ({ time: x.time, open: x.close, high: x.close, low: x.close, close: x.close, volume: 0 }));
  const r = P.scan(b, { minPct: 0.004 });
  ok(r.events.length > 5, 'vẫn phải có mẫu hình giá / MA');
  r.events.forEach((e) => { const p = P.get(e.id); ok(!p.ohlc && !p.vol, e.id + ' cần dữ liệu không có'); eq(e.vol, null); });
});

test('mức lệnh: cắt lỗ và mục tiêu đúng phía, cắt lỗ cách giá vào 1–3 ATR', function () {
  const r = P.scan(walk(9, 600));
  ok(r.events.length > 40);
  r.events.concat(r.forming).forEach(function (e) {
    ok(e.dir * (e.target - e.entry) > 0, e.id + ' mục tiêu ngược');
    ok(e.dir * (e.entry - e.stop) > 0, e.id + ' cắt lỗ ngược');
    const k = Math.abs(e.entry - e.stop) / r.d.atr[e.i];
    ok(k > 0.99 && k < 3.01, e.id + ' cắt lỗ ' + k + ' ATR');
    ok(e.shape >= 0 && e.shape <= 100 && (e.vol == null || (e.vol >= 0 && e.vol <= 100)) && e.trend >= 0 && e.trend <= 100, e.id + ' điểm ngoài thang');
  });
});

test('kết quả sau tín hiệu: mua mở cửa phiên sau, bỏ phiên trần trắng bên bán', function () {
  const b = walk(2, 80);
  b[41].open = 10; b[41].high = 11; b[41].low = 9.5; b[41].close = 10.5; b[45].close = 12;
  const d = P.prepare(b);
  near(P.forward(d, 40, 5), 0.2, 1e-9);
  eq(P.forward(d, 77, 5), null, 'chưa đủ phiên');
  const x = b[40].close * 1.069;
  b[41].open = b[41].high = b[41].low = b[41].close = x;
  eq(P.forward(P.prepare(b), 40, 5), null, 'mở cửa trần, không mua được');
});

test('thống kê trên chính mã khớp với tính tay', function () {
  const r = P.scan(walk(21, 700));
  const s = P.ownStats(r);
  const id = Object.keys(s.byId).sort((a, b) => s.byId[b].n - s.byId[a].n)[0];
  const v = r.events.filter((e) => e.id === id).map((e) => P.forward(r.d, e.i, 10)).filter((q) => q != null);
  eq(s.byId[id].h[10].n, v.length);
  near(s.byId[id].h[10].avg, v.reduce((a, b) => a + b, 0) / v.length, 1e-12);
  near(s.byId[id].h[10].up, v.filter((q) => q > 0).length / v.length, 1e-12);
  ok(s.base[10].n > 500);
});

test('thống kê cả thị trường: phần hơn trung bình cùng ngày, xếp loại, điểm tin cậy', function () {
  const M = P.Market({});
  // 60 mã ngẫu nhiên: không mẫu nào nên có lợi thế quá lớn; cộng thêm lợi nhuận chung không làm đổi phần hơn.
  for (let k = 0; k < 60; k++) M.add(P.scan(walk(100 + k, 420)));
  const R = M.result();
  eq(R.symbols, 60);
  let sum = 0, n = 0;
  Object.keys(R.byId).forEach(function (id) { const q = R.byId[id].h[10]; if (q.n >= 100) { sum += Math.abs(q.t); n++; } });
  ok(n > 10 && sum / n < 1.6, 'giá ngẫu nhiên mà |t| trung bình = ' + (sum / n).toFixed(2));
  const st = (ex, t, cnt) => ({ n: cnt, days: 40, h: { 10: { n: cnt, days: 40, ex: ex, t: t, ex1: ex, ex2: ex } } });
  eq(P.verdict('vcp', st(0.02, 2.5, 300), 10), 'edge');
  eq(P.verdict('dblTop', st(0.02, 2.5, 300), 10), 'against', 'mẫu báo giảm mà giá tăng hơn thị trường');
  eq(P.verdict('vcp', st(0.02, 2.5, 10), 10), 'few');
  const hit = { id: 'vcp', shape: 60, vol: 60, trend: 60 };
  const a = P.confidence(hit, st(0.03, 3, 1000)).score, b = P.confidence(hit, st(-0.03, -3, 1000)).score, c = P.confidence(hit, null).score;
  ok(a > c && c > b, [a, c, b].join(' > '));
  ok(P.confidence({ id: 'vcp', shape: 50, vol: null, trend: null }, null).score === 50);
});

test('dạng cột số (Float64Array) cho cùng kết quả với danh sách nến', function () {
  const b = walk(33, 400);
  const x = P.scan(b), y = P.scan(P.columns(b));
  eq(x.events.length, y.events.length);
  eq(JSON.stringify(x.events.slice(-3)), JSON.stringify(y.events.slice(-3)));
});

test('session + filterRows: gói kết quả, lọc theo chiều, số phiên, thanh khoản, điểm', function () {
  const ses = P.session({ keep: 10 });
  const rows = ses.rows([1, 2, 3, 4, 5, 6, 7, 8].map((k) => ['M' + k, P.columns(walk(50 + k, 320))]).concat([['NGAN', P.columns(walk(1, 30))]]));
  eq(rows.length, 9);
  eq(rows[8].ctx, null, 'mã quá ngắn');
  JSON.stringify(rows); // gửi được qua postMessage
  const st = ses.finish();
  eq(st.symbols, 8);
  const all = P.filterRows(rows, { within: 10, forming: true }, st);
  ok(all.length > 4);
  all.forEach((x) => x.hits.forEach((q, i) => ok(!i || q.score <= x.hits[i - 1].score, 'xếp theo điểm')));
  P.filterRows(rows, { within: 3, forming: false, dir: -1 }, st).forEach((x) => x.hits.forEach((q) => ok(q.hit.dir === -1 && q.hit.ago < 3 && !q.hit.forming)));
  P.filterRows(rows, { within: 10, forming: true, signals: false }, st).forEach((x) => x.hits.forEach((q) => ok(q.hit.forming)));
  eq(P.filterRows(rows, { within: 10, minValue: 1e15 }, st).length, 0);
  P.filterRows(rows, { within: 10, live: true }, st).forEach((x) => x.hits.forEach((q) => ok(q.hit.state !== 'stop')));
  P.PRESETS.forEach((x) => (x.ids || []).forEach((id) => ok(P.get(id), 'bộ chọn nhanh ' + x.id + ' có mẫu lạ ' + id)));
});

test('biểu đồ SVG vẽ được mọi mẫu, không có NaN', function () {
  const PC = require(path.join(__dirname, '..', 'js', 'pattern-chart.js'));
  const seen = new Set();
  for (let k = 0; k < 12; k++) {
    const r = P.scan(walk(700 + k, 420));
    r.events.slice(-60).concat(r.forming).forEach(function (e) {
      if (seen.has(e.id + !!e.forming)) return;
      seen.add(e.id + !!e.forming);
      [{ w: 280, h: 130, mini: true }, { w: 420, h: 280, levels: true }].forEach((o) => {
        const s = PC.svg(r.d, P.pack(r, e), o);
        ok(/^<svg /.test(s) && !/NaN|undefined|Infinity/.test(s), e.id + ' SVG lỗi');
      });
    });
  }
  ok(seen.size > 40, 'mới vẽ ' + seen.size);
});

test('chuỗi quá ngắn hoặc rỗng không lỗi', function () {
  eq(P.scan([]).events.length, 0);
  eq(P.scan(walk(1, 40)).events.length, 0);
});

test('markOf: bản ghi cho Đồ thị kỹ thuật có đủ trường và chép được qua JSON', function () {
  const h = { id: 'vcp', dir: 1, forming: true, t: 1700000000, entry: 10, stop: 9, target: 13, geo: { level: 10 } };
  const m = JSON.parse(JSON.stringify(P.markOf('HPG', h)));
  if (m.symbol !== 'HPG' || !/hình thành/.test(m.label) || m.entry !== 10 || m.geo.level !== 10 || !(m.at > 0)) throw new Error(JSON.stringify(m));
});

test('thống kê tách theo thị trường tốt / xấu, thanh khoản, số mẫu cùng báo: cộng lại bằng tổng', function () {
  const ses = P.session({ cuts: [1e7, 1e8] });
  const mk = (seed) => { let x = seed, c = 20; const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; const b = [];
    for (let i = 0; i < 300; i++) { const o = c, n = c * (1 + (r() - 0.5) * 0.05 + (i < 150 ? 0.004 : -0.004)); b.push({ time: 1.6e9 + i * 86400, open: o, high: Math.max(o, n) * 1.01, low: Math.min(o, n) * 0.99, close: n, volume: 1e6 * (0.5 + r() * (r() > 0.9 ? 4 : 1)) }); c = n; } return P.columns(b); };
  const rows = []; for (let i = 1; i <= 25; i++) rows.push(['S' + i, mk(i * 7919)]);
  ses.rows(rows);
  const s = ses.finish();
  if (s.regime.now !== 'dn' || !(s.regime.up > 50) || !(s.regime.dn > 50)) throw new Error(JSON.stringify(s.regime));
  Object.keys(s.byId).forEach(function (id) {
    const x = s.byId[id];
    if (x.liq.reduce((a, q) => a + q[10].n, 0) !== x.h[10].n) throw new Error('thanh khoản ' + id);
    if (x.rg.up[10].n + x.rg.dn[10].n > x.h[10].n) throw new Error('trạng thái ' + id);
  });
  if (!(s.conf[0][10].n > 0) || s.conf.length !== 3) throw new Error('số mẫu cùng báo');
  if (JSON.stringify(s).length > 250000) throw new Error('bản lưu quá lớn');
});

test('nến tuần: gộp đúng thứ Hai–Chủ nhật giờ VN, KL chia theo số phiên, mốc đổi về phiên đầu tuần', function () {
  const b = [], mon = 1766361600; // thứ Hai 22/12/2025 00:00 UTC = 07:00 giờ VN
  for (let i = 0; i < 12; i++) { const wd = i % 7; if (wd < 5) b.push({ time: mon + i * 86400, open: 10 + i, high: 11 + i, low: 9 + i, close: 10.5 + i, volume: 100 * (i + 1) }); }
  const w = P.weekly(b.slice(1)); // tuần đầu thiếu phiên thứ Hai
  if (w.n !== 2) throw new Error('số tuần ' + w.n);
  if (w.t[0] !== mon || w.t0[0] !== mon + 86400 || w.t[1] !== mon + 7 * 86400) throw new Error([w.t, w.t0].join('|'));
  if (w.o[0] !== 11 || w.c[0] !== 14.5 || w.h[0] !== 15 || w.l[0] !== 10 || w.v[0] !== (200 + 300 + 400 + 500) / 4) throw new Error(JSON.stringify(w));
  const m = P.markOf('HPG', { id: 'brk20v', dir: 1, t: w.t[0], entry: 1, stop: 1, target: 1, geo: { from: w.t[0], lines: [[w.t[0], 1, w.t[1], 2]] } }, w);
  if (m.tf !== 'W' || m.t !== w.t0[0] || m.geo.lines[0][2] !== w.t0[1] || !/20 tuần/.test(m.label)) throw new Error(JSON.stringify(m));
});

test('nhìn lại ngày cũ: cắt đúng ngày, kết quả quét trùng với lúc chưa có các phiên sau, đo từ giá mở cửa phiên kế', function () {
  const b = []; let c = 20;
  for (let i = 0; i < 200; i++) { const o = c, n = c * (1 + 0.03 * Math.sin(i * 1.7) + 0.002); b.push({ time: 1.7e9 + i * 86400, open: o, high: Math.max(o, n) * 1.01, low: Math.min(o, n) * 0.99, close: n, volume: 1e6 * (1 + Math.abs(Math.sin(i * 2.3))) }); c = n; }
  const full = P.columns(b), day = P.cutDay([full, full], 20), cut = P.cutAt(full, day);
  if (cut.n !== 180) throw new Error('còn ' + cut.n + ' nến');
  const a = JSON.stringify(P.scan(cut).events), e = JSON.stringify(P.scan(P.columns(b.slice(0, 180))).events);
  if (a !== e) throw new Error('kết quả khác nhau');
  const q = P.after(full, day, { dir: 1, stop: b[185].low * 0.5, target: b[180].high * 0.999 });
  if (Math.abs(q.ret - (b[199].close / b[180].open - 1)) > 1e-12 || q.hit !== 'target' || q.bars !== 20) throw new Error(JSON.stringify(q));
  if (P.after(full, P.cutDay([full], 0), null) !== null) throw new Error('chưa có phiên sau thì phải null');
});

test('bộ lọc tự lưu: dọn dữ liệu lạ, trùng tên ghi đè, xóa; mốc lần xem trước', function () {
  const S = P.saved, set = { ids: ['vcp', 'khongco', 'vcp'], scope: 'ex:hose', within: 5, liq: 5, conf: 60, edge: true };
  let q = S.save([], '  Nền   chặt ', set);
  if (q.error || q.list[0].name !== 'Nền chặt' || q.list[0].set.ids.join() !== 'vcp' || q.list[0].set.within !== 5) throw new Error(JSON.stringify(q));
  q = S.save(q.list, 'nền chặt', Object.assign({}, set, { within: 99 }));
  if (q.list.length !== 1 || q.list[0].set.within !== 3) throw new Error('ghi đè');
  if (!S.save([], '', set).error || !S.save([], 'a', { ids: [] }).error) throw new Error('phải báo lỗi');
  if (S.remove(q.list, 'nền chặt').length || S.clean('x').length || S.clean([{ name: 'a' }, null]).length) throw new Error('dọn');
  if (S.save(Array.from({ length: 20 }, (_, i) => ({ name: 'b' + i, set: set })), 'mới', set).error === null) throw new Error('quá 20');
  let k = P.seen(null, 100); if (k.cur !== 100 || k.prev !== null) throw new Error('lần đầu');
  k = P.seen(k, 100); if (k.prev !== null) throw new Error('mở lại cùng ngày');
  k = P.seen(k, 103); if (k.prev !== 100 || k.cur !== 103) throw new Error('sang phiên mới');
  k = P.seen(k, 103); if (k.prev !== 100) throw new Error('giữ mốc');
});

test('ô tìm mẫu hình: có dấu, không dấu, tên tiếng Anh, số, gõ dở', function () {
  const f = (q) => Array.from(P.findPatterns(q)).sort().join(), is = (q, want) => { if (f(q) !== want.split(',').sort().join()) throw new Error(q + ' → ' + f(q)); };
  is('cốc tay', 'cupHandle'); is('coc tay', 'cupHandle'); is('CUP', 'cupHandle'); is('cờ', 'bullFlag,highFlag,bearFlag'); is('double bottom', 'dblBottom'); is('2 đáy', 'dblBottom'); is('hai đay', 'dblBottom');
  is('sao mai', 'morningStar'); is('200', 'golden,above200,death,below200'); is('xyz', '');
  if (P.findPatterns('  ').size !== P.LIST.length) throw new Error('ô trống phải ra mọi mẫu');
  P.LIST.forEach((p) => { if (!P.findPatterns(p.label).has(p.id)) throw new Error('gõ đúng tên mà không ra: ' + p.label); });
  if (!P.findPatterns('vượt đỉnh 20 tuần', null, (p) => p.label.replace('phiên', 'tuần')).has('brk20v')) throw new Error('tên theo khung tuần');
});

test('ô tìm trong danh sách mã: mã trước, mẫu được tìm thành mẫu chính, rồi tới tên công ty', function () {
  const h = (id, score) => ({ hit: { id: id }, score: score, parts: {} }), row = (s, hits) => ({ row: { s: s }, hits: hits, best: hits[0], score: hits[0].score });
  const list = [row('SSI', [h('vcp', 90), h('cupHandle', 60)]), row('HPG', [h('hammer', 80)]), row('HPX', [h('cupHandle', 70)]), row('VHC', [h('vcp', 50)])];
  const names = { HPG: 'Tập đoàn Hòa Phát', SSI: 'Chứng khoán SSI', HPX: 'Đầu tư Hải Phát', VHC: 'Vĩnh Hoàn' }, o = { symbol: (s) => s, name: (s) => names[s] };
  const g = (q) => P.findRows(list, q, o).map((x) => x.row.s).join();
  const is = (q, want) => { if (g(q) !== want) throw new Error(q + ' → ' + g(q)); };
  is('', 'SSI,HPG,HPX,VHC'); is('hpg', 'HPG'); is('hp', 'HPG,HPX'); is('hc', 'VHC'); is('cốc tay cầm', 'SSI,HPX'); is('hòa phát', 'HPG'); is('hoa phat', 'HPG'); is('vh', 'VHC'); is('zzz', '');
  const x = P.findRows(list, 'coc tay cam', o)[0];
  if (x.best.hit.id !== 'cupHandle' || x.score !== 60 || x.hits.length !== 2 || list[0].best.hit.id !== 'vcp') throw new Error('mẫu chính của dòng');
});

console.log(pass + ' đạt, ' + fail + ' lỗi');
if (fail) process.exit(1);
