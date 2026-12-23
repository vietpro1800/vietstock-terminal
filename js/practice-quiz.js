// Luyện đọc đồ thị – bài đoán (VST.practiceQuiz): hàm thuần, không DOM, không mạng; chạy được trong Node.
// Mỗi câu lấy từ nến thật của một mã. Đáp án luôn tính bằng máy: mẫu hình = bộ quét VST.patterns, hướng đi = giá thật sau đó,
// chỉ báo = VST.indicators, vốn = công thức phí thuế của VST.backtest. Không có đáp án viết tay.
//   make(kind, bars, { rnd, group, ids }) → câu hỏi hoặc null nếu đoạn nến không ra được câu hợp lệ
//   { kind, sub, q, options: [chữ], answer, view: { d, show, ma, rsi, band, geo, levels }, reveal: { d, split, geo, band, ma, rsi, dates, notes: [chữ] }, id (mẫu hình), t (giây của nến cuối) }
// view không chứa ngày, mã và nến tương lai; giá đã nhân hệ số ngẫu nhiên.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const P = () => VST.patterns, I = () => VST.indicators;
  const KINDS = [
    { id: 'pattern', label: 'Mẫu hình', desc: 'Nhìn đồ thị, gọi tên mẫu hình', n: 4 },
    { id: 'next', label: '10 phiên tới', desc: 'Đoán giá tăng, đi ngang hay giảm', n: 3 },
    { id: 'read', label: 'Đọc đồ thị', desc: 'Ước lượng RSI, xu hướng, khối lượng, hỗ trợ', n: 4 },
    { id: 'money', label: 'Tính vốn', desc: 'Khối lượng, cắt lỗ, phí thuế, T+2', n: 4 },
  ];
  const GROUPS = [
    { id: 'price', label: 'Mẫu hình giá', of: ['price'], ask: 'Nến cuối vừa xác nhận mẫu hình giá nào?' },
    { id: 'candle', label: 'Mẫu nến', of: ['candle'], ask: 'Cụm nến ở vùng tô là mẫu nào?' },
    { id: 'flow', label: 'Phá đỉnh, khối lượng', of: ['brk', 'vol'], ask: 'Phiên tô nền là tín hiệu nào?' },
  ];
  // Các mẫu nhìn gần như nhau: không đặt cạnh nhau trong cùng câu.
  const TWINS = [
    ['flatBase', 'rectUp', 'vcp', 'highFlag', 'bullFlag'], ['ascTri', 'rectUp', 'symTriUp'], ['cupHandle', 'dblBottom', 'triBottom'], ['invHS', 'triBottom', 'dblBottom'], ['headShoulders', 'triTop', 'dblTop'],
    ['descTri', 'rectDown', 'symTriDown'], ['symTriUp', 'fallWedge'], ['symTriDown', 'riseWedge'], ['hammer', 'dragonfly', 'hanging', 'tweezerB'], ['invHammer', 'gravestone', 'shooting', 'tweezerT'],
    ['haramiBull', 'insideUp', 'piercing'], ['haramiBear', 'insideDown', 'darkCloud'], ['soldiers', 'maruBull'], ['crows', 'maruBear'], ['bullEngulf', 'piercing', 'morningStar', 'tweezerB'], ['bearEngulf', 'darkCloud', 'eveningStar', 'tweezerT'],
    ['high52', 'brk20v', 'volUp', 'squeezeUp', 'pocket', 'accum', 'obvLead'], ['low52', 'squeezeDown', 'volDown', 'distrib'], ['spring', 'climaxSell'],
  ];
  const twin = (a, b) => TWINS.some((g) => g.indexOf(a) >= 0 && g.indexOf(b) >= 0);

  const pick = (l, r) => l[Math.floor(r() * l.length)];
  function shuffle(l, r) { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
  const N = (v, d) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 1 : d).replace('.', ',');
  const S = (v, d) => (v > 0 ? '+' : '') + N(v, d);
  const dong = (v) => Math.round(v).toLocaleString('vi-VN');

  // Cắt đoạn [a, b] của cột số, nhân giá với f; không kèm thời gian.
  function cut(d, a, b, f) {
    const n = b - a + 1, o = { n: n, o: new Array(n), h: new Array(n), l: new Array(n), c: new Array(n), v: new Array(n) };
    for (let i = 0; i < n; i++) { const k = a + i; o.o[i] = d.o[k] * f; o.h[i] = d.h[k] * f; o.l[i] = d.l[k] * f; o.c[i] = d.c[k] * f; o.v[i] = d.v[k]; }
    return o;
  }
  function moveGeo(g, a, f, dir) {
    const o = { dir: dir };
    if (g.path && g.path.length) o.path = g.path.map((q) => [q[0] - a, q[1] * f, q[2]]);
    if (g.curve) o.curve = true;
    if (g.lines && g.lines.length) o.lines = g.lines.map((q) => [q[0] - a, q[1] * f, q[2] - a, q[3] * f]);
    if (g.level != null) o.level = g.level * f;
    return o;
  }
  // Đoạn nến có giá nhảy bất thường (chia tách chưa điều chỉnh) hoặc nhiều phiên không khớp.
  function clean(d, a, b) { let z = 0; for (let i = Math.max(1, a); i <= b; i++) { if (Math.abs(d.c[i] / d.c[i - 1] - 1) > 0.17) return false; if (!(d.v[i] > 0)) z++; } return z <= 3; }
  const scaleOf = (d, i, r) => (12 + 48 * r()) / d.c[i];
  const dates = (d, a, b) => Array.prototype.slice.call(d.t, a, b + 1);
  function finish(q, opts, right, r) { const l = shuffle(opts, r); q.options = l; q.answer = l.indexOf(right); return q; }
  // Giá đóng cửa sau 5, 10, 20 phiên so với giá đóng cửa phiên i.
  function after(d, i) { return [5, 10, 20].filter((h) => i + h < d.n).map((h) => 'sau ' + h + ' phiên ' + S((d.c[i + h] / d.c[i] - 1) * 100) + '%').join(', '); }

  // ---------- Mẫu hình ----------
  function pattern(bars, o) {
    const r = o.rnd, pt = P(), d = pt.prepare(bars, {}), grp = GROUPS.find((g) => g.id === o.group);
    const inG = (id) => { const p = pt.get(id), g = GROUPS.find((x) => x.of.indexOf(p.group) >= 0); return g && (!grp || g === grp) ? g : null; };
    const res = pt.scan(d, {});
    const ev = res.events.filter((e) => e.i >= 130 && e.i < d.n - 21 && e.shape >= 60 && inG(e.id) && (!o.ids || o.ids.indexOf(e.id) >= 0));
    if (!ev.length) return null;
    // Bốc theo tên mẫu trước, rồi mới bốc lần xuất hiện, để mẫu phổ biến không chiếm hết câu.
    for (let k = 0; k < 12; k++) {
      const id = pick(Array.from(new Set(ev.map((e) => e.id))), r), e = pick(ev.filter((x) => x.id === id), r), g = inG(id), p = pt.get(id);
      const geo = e.geo || {}, idx = [e.i].concat((geo.path || []).map((q) => q[0]), (geo.lines || []).map((q) => q[0]), geo.from != null ? [geo.from] : []);
      if (/52$/.test(id)) idx.push(e.i - 226); // đỉnh / đáy 52 tuần: cho thấy đủ một năm
      const first = Math.min.apply(null, idx), a = Math.max(0, Math.min(first - 25, e.i - (g.id === 'candle' ? 45 : 90))), show = e.i - a + 1;
      if (show > 260 || !clean(d, a, e.i + 20)) continue;
      const near = {};
      res.events.forEach((x) => { if (x.i >= e.i - 8 && x.i <= e.i) near[x.id] = 1; });
      pt.scan(bars.slice(0, e.i + 1), {}).forming.forEach((x) => { near[x.id] = 1; });
      const pool = pt.LIST.filter((x) => g.of.indexOf(x.group) >= 0 && x.id !== id && !near[x.id] && !twin(x.id, id));
      const wrong = [];
      shuffle(pool, r).forEach((x) => { if (wrong.length < 3 && (wrong.length < 1 ? x.dir === p.dir : true)) wrong.push(x); });
      if (wrong.length < 3) continue;
      const f = scaleOf(d, e.i, r), s0 = Math.max(0, a - 60), span = geo.span || 1, band = g.id === 'price' ? null : [(geo.zone && geo.from != null ? geo.from : e.i - span + 1) - s0, e.i - s0];
      const own = pt.ownStats(res, [id]).byId[id], h = own && own.h[10];
      const notes = [p.desc, 'Thực tế lần này: ' + after(d, e.i) + '.'];
      if (h && h.n >= 5) notes.push('Trên chính mã này mẫu đã xuất hiện ' + h.n + ' lần, ' + Math.round(h.up * 100) + '% số lần giá tăng sau 10 phiên.');
      const q = { kind: 'pattern', sub: g.id, id: id, q: g.ask, t: d.t[e.i],
        view: { d: cut(d, s0, e.i, f), show: show, ma: g.id === 'candle' ? [] : [20], band: band },
        reveal: { d: cut(d, s0, e.i + 20, f), show: Math.min(280, show + 20), split: e.i + 1 - s0, ma: g.id === 'candle' ? [] : [20], band: band, bandColor: p.dir > 0 ? 'up' : 'down', geo: moveGeo(geo, s0, f, p.dir), dates: dates(d, s0, e.i + 20), notes: notes } };
      return finish(q, [p.label].concat(wrong.map((x) => x.label)), p.label, r);
    }
    return null;
  }

  // ---------- 10 phiên tới ----------
  function next(bars, o) {
    const r = o.rnd, d = P().prepare(bars, {}), H = 10, all = [];
    for (let i = 60; i < d.n - H; i++) all.push((d.c[i + H] / d.c[i] - 1) * 100);
    if (all.length < 250) return null;
    const s = all.slice().sort((x, y) => x - y), half = (v) => Math.round(v * 2) / 2;
    const lo = Math.min(-1, half(s[Math.floor(s.length / 3)])), hi = Math.max(1, half(s[Math.floor(s.length * 2 / 3)]));
    for (let k = 0; k < 30; k++) {
      const i = 130 + Math.floor(r() * (d.n - 150));
      if (i + 20 >= d.n || !clean(d, i - 100, i + 20)) continue;
      const ch = (d.c[i + H] / d.c[i] - 1) * 100;
      if (Math.abs(ch - lo) < 0.3 || Math.abs(ch - hi) < 0.3) continue; // sát ranh giới: bỏ
      const f = scaleOf(d, i, r), s0 = i - 129, share = (t) => Math.round(all.filter(t).length / all.length * 100);
      const m20 = d.ma20[i], m50 = d.ma50[i], rsi = d.rsi[i];
      const notes = ['Sau 10 phiên giá ' + S(ch) + '%, sau 20 phiên ' + S((d.c[i + 20] / d.c[i] - 1) * 100) + '%.',
        'Lúc đó giá ' + (d.c[i] > m20 ? 'trên' : 'dưới') + ' MA20, ' + (d.c[i] > m50 ? 'trên' : 'dưới') + ' MA50, RSI ' + Math.round(rsi) + '.',
        'Mã này trong 10 phiên bất kỳ: tăng hơn ' + N(hi) + '% chiếm ' + share((v) => v > hi) + '%, giảm hơn ' + N(-lo) + '% chiếm ' + share((v) => v < lo) + '%. Đoán bừa cũng đúng khoảng một phần ba.'];
      return { kind: 'next', sub: '', q: 'Sau 10 phiên nữa giá sẽ thế nào?', options: ['Tăng hơn ' + N(hi) + '%', 'Đi ngang, từ ' + N(lo) + '% đến +' + N(hi) + '%', 'Giảm hơn ' + N(-lo) + '%'], answer: ch > hi ? 0 : ch < lo ? 2 : 1, t: d.t[i],
        view: { d: cut(d, s0, i, f), show: 100, ma: [20, 50], rsi: true },
        reveal: { d: cut(d, s0, i + 20, f), show: 120, split: i + 1 - s0, ma: [20, 50], rsi: true, dates: dates(d, s0, i + 20), notes: notes } };
    }
    return null;
  }

  // ---------- Đọc đồ thị ----------
  const READS = {
    rsi: function (d, i) {
      const v = d.rsi[i], E = [30, 50, 70];
      if (v == null || E.some((e) => Math.abs(v - e) < 2.5)) return null;
      return { q: 'RSI 14 phiên ở nến cuối nằm trong vùng nào?', options: ['Dưới 30 (quá bán)', '30 đến 50', '50 đến 70', 'Trên 70 (quá mua)'], answer: E.filter((e) => v > e).length, rsi: true,
        notes: ['RSI là ' + N(v) + '. RSI so mức tăng với mức giảm trung bình của 14 phiên: tăng đều nhiều phiên thì lên cao, giảm dồn dập thì xuống thấp.'] };
    },
    trend: function (d, i) {
      const c = d.c[i], a = d.ma20[i], b = d.ma50[i], b0 = d.ma50[i - 10];
      if (!a || !b || !b0 || Math.abs(c / a - 1) < 0.008 || Math.abs(a / b - 1) < 0.008) return null;
      const up = c > a && a > b && b > b0, dn = c < a && a < b && b < b0;
      return { q: 'Theo MA20 và MA50, xu hướng lúc này là gì?', options: ['Tăng: giá trên MA20, MA20 trên MA50, MA50 đi lên', 'Giảm: giá dưới MA20, MA20 dưới MA50, MA50 đi xuống', 'Chưa rõ: các đường không xếp cùng chiều'], answer: up ? 0 : dn ? 1 : 2, ma: [20, 50],
        notes: ['Giá cách MA20 ' + S((c / a - 1) * 100) + '%, MA20 cách MA50 ' + S((a / b - 1) * 100) + '%, MA50 ' + (b > b0 ? 'đang đi lên' : 'đang đi xuống') + '.'] };
    },
    vol: function (d, i) {
      const m = d.volPrev[i], v = m > 0 ? d.v[i] / m : 0, E = [0.7, 1.5, 2.5];
      if (!v || E.some((e) => Math.abs(v / e - 1) < 0.12)) return null;
      return { q: 'Khối lượng phiên cuối so với trung bình 20 phiên trước đó?', options: ['Dưới 0,7 lần', '0,7 đến 1,5 lần', '1,5 đến 2,5 lần', 'Trên 2,5 lần'], answer: E.filter((e) => v > e).length, band: 1,
        notes: ['Bằng ' + N(v, 2) + ' lần trung bình. Giá chạy kèm khối lượng từ 1,5 lần trở lên cho thấy nhiều người cùng tham gia.'] };
    },
    atr: function (d, i, r) {
      const v = d.atr[i] / d.c[i] * 100;
      if (!(v > 0.6)) return null;
      const k = Math.floor(r() * 4), l = [];
      for (let j = 0; j < 4; j++) l.push('Khoảng ' + N(v * Math.pow(1.9, j - k)) + '%');
      return { q: 'Mỗi phiên giá dao động trung bình bao nhiêu (ATR)?', options: l, answer: k, notes: ['ATR là ' + N(v) + '% giá. Đặt cắt lỗ gần hơn một ATR thì dễ bị chạm chỉ vì dao động thường ngày.'] };
    },
    level: function (d, i, r) {
      const z = P().zigzag(d, 1.6).filter((q) => q.at <= i && q.i >= i - 115), A = d.atr[i];
      if (z.length < 6) return null;
      const cnt = (p) => z.filter((q) => Math.abs(q.p - p) <= 0.5 * A);
      let best = null;
      z.forEach((q) => { const l = cnt(q.p), p = l.reduce((a, x) => a + x.p, 0) / l.length, m = cnt(p); if (!best || m.length > best.l.length) best = { p: p, l: m }; });
      if (best.l.length < 3) return null;
      let lo = Infinity, hi = 0;
      for (let k = i - 115; k <= i; k++) { lo = Math.min(lo, d.l[k]); hi = Math.max(hi, d.h[k]); }
      const lv = [best.p];
      for (let k = 0; k < 80 && lv.length < 3; k++) { const p = lo + (hi - lo) * (0.08 + 0.84 * r()); if (cnt(p).length <= 1 && lv.every((x) => Math.abs(x - p) > 1.8 * A)) lv.push(p); }
      if (lv.length < 3) return null;
      lv.sort((x, y) => y - x);
      const ans = lv.indexOf(best.p), sup = best.p < d.c[i];
      return { q: 'Đường nào là mức giá quay đầu nhiều lần nhất?', options: ['Đường A', 'Đường B', 'Đường C'], answer: ans, levels: lv.map((p, j) => ({ id: 'l' + j, price: p, label: 'ABC'[j], cls: 'a' })), dots: best.l.map((q) => [q.i, q.p]),
        notes: ['Đường ' + 'ABC'[ans] + ': ' + best.l.length + ' lần giá tạo đỉnh hoặc đáy sát mức này (chấm vàng). Nó đang nằm ' + (sup ? 'dưới giá nên là hỗ trợ.' : 'trên giá nên là kháng cự.')] };
    },
    retrace: function (d, i) {
      const z = P().zigzag(d, 3).filter((q) => q.at <= i), b = z[z.length - 1], a = z[z.length - 2];
      if (!a || i - b.i < 3 || i - a.i > 110) return null;
      const v = (d.c[i] - b.p) / (a.p - b.p) * 100, E = [38.2, 61.8, 100];
      if (v < 5 || v > 140 || E.some((e) => Math.abs(v - e) < 4)) return null;
      return { q: 'Từ ' + (b.k === 'H' ? 'đỉnh' : 'đáy') + ' gần nhất, giá đã đi ngược lại bao nhiêu phần của nhịp ' + (b.k === 'H' ? 'tăng' : 'giảm') + ' trước?', options: ['Dưới 38,2%', '38,2% đến 61,8%', '61,8% đến 100%', 'Hơn 100%, xóa hết nhịp trước'], answer: E.filter((e) => v > e).length,
        path: [[a.i, a.p, ''], [b.i, b.p, ''], [i, d.c[i], N(v, 0) + '%']], dir: b.k === 'H' ? 1 : -1, notes: ['Đã đi ngược ' + N(v, 0) + '%. Nhịp hồi dưới 38,2% thường được xem là xu hướng còn mạnh, hơn 61,8% là đã yếu nhiều.'] };
    },
  };
  function readQ(bars, o) {
    const r = o.rnd, d = P().prepare(bars, {}), ids = o.sub ? [o.sub] : Object.keys(READS);
    for (let k = 0; k < 60; k++) {
      const i = 200 + Math.floor(r() * (d.n - 206)), id = pick(ids, r);
      if (i >= d.n || i < 200 || !clean(d, i - 125, i)) continue;
      const x = READS[id](d, i, r);
      if (!x) continue;
      const s0 = i - 199, f = scaleOf(d, i, r), L = (x.levels || []).map((q) => Object.assign({}, q, { price: q.price * f }));
      const band = x.band ? [i - s0, i - s0] : null, w = cut(d, s0, i, f);
      const geo = x.dots || x.path ? { dir: x.dir || 1, dots: (x.dots || []).map((q) => [q[0] - s0, q[1] * f]), path: x.path ? x.path.map((q) => [q[0] - s0, q[1] * f, q[2]]) : null } : null;
      return { kind: 'read', sub: id, q: x.q, options: x.options, answer: x.answer, t: d.t[i],
        view: { d: w, show: 115, ma: [], band: band, levels: L }, reveal: { d: w, show: 115, ma: x.ma || [], rsi: !!x.rsi, band: band, levels: L, geo: geo, dates: dates(d, s0, i), notes: x.notes } };
    }
    return null;
  }

  // ---------- Tính vốn ----------
  // Bốn đáp án số khác nhau rõ, đúng là v.
  function nums(v, others, f, r) { const l = [f(v)]; others.forEach((x) => { const t = f(x); if (l.length < 4 && l.indexOf(t) < 0) l.push(t); }); return l.length === 4 ? { l: l, right: l[0] } : null; }
  const MONEY = {
    size: function (r) {
      const cap = pick([50, 100, 200, 300, 500], r) * 1e6, risk = pick([1, 2], r), e = Math.round((15 + r() * 60) * 10) / 10, s = Math.round(e * (1 - 0.04 - r() * 0.05) * 10) / 10;
      const raw = cap * risk / 100 / ((e - s) * 1000), n = Math.floor(raw / 100) * 100;
      if (n < 300 || n * e * 1000 > cap) return null;
      const x = nums(n, [Math.floor(cap / (e * 1000) / 100) * 100, n * 2, Math.max(100, Math.floor(n / 200) * 100), n * 3], (v) => dong(v) + ' cổ phiếu', r);
      return x && { q: 'Vốn ' + cap / 1e6 + ' triệu, mỗi lệnh chỉ chịu lỗ ' + risk + '% vốn. Mua giá ' + N(e) + ', cắt lỗ ' + N(s) + ' (nghìn đồng). Mua tối đa bao nhiêu?', x: x,
        notes: ['Được lỗ ' + dong(cap * risk / 100) + ' đ, mỗi cổ phiếu lỗ ' + dong((e - s) * 1000) + ' đ nếu chạm cắt lỗ. Chia ra ' + dong(raw) + ', làm tròn xuống lô 100 còn ' + dong(n) + ' (chưa tính phí).'] };
    },
    recover: function (r) {
      const l = pick([10, 20, 25, 30, 40, 50, 60], r), v = 100 / (100 - l) * 100 - 100;
      const x = nums(v, [l, l + 5, v * 1.6, v * 2.1], (q) => 'Khoảng ' + N(q, 0) + '%', r);
      return x && { q: 'Tài khoản lỗ ' + l + '%. Cần lãi bao nhiêu để về lại vốn cũ?', x: x, notes: ['Còn ' + (100 - l) + ' phần, muốn về 100 phải lãi ' + N(v) + '%. Lỗ càng sâu càng khó gỡ, nên cắt lỗ sớm.'] };
    },
    rr: function (r) {
      const rr = pick([1, 1.5, 2, 3], r), v = 100 / (1 + rr), x = nums(v, [100 - v === v ? 60 : 100 - v, v / 2, v + 15, v + 28], (q) => 'Khoảng ' + N(q, 0) + '%', r);
      return x && { q: 'Mỗi lệnh thắng lãi gấp ' + N(rr, rr % 1 ? 1 : 0) + ' lần lệnh thua. Tỷ lệ thắng tối thiểu để hòa vốn (chưa tính phí)?', x: x, notes: ['Hòa vốn khi tỷ lệ thắng = 1 / (1 + ' + N(rr, rr % 1 ? 1 : 0) + ') = ' + N(v) + '%. Lãi mỗi lệnh lớn hơn lỗ thì không cần thắng nhiều.'] };
    },
    cost: function (r) {
      const bt = VST.backtest, e = Math.round((12 + r() * 60) * 10) / 10, n = pick([1000, 2000, 5000], r), buy = bt.buyCost(e, n);
      let p = e; while (bt.sellProceeds(p, n).net < buy.total) p += 0.001;
      const v = (p / e - 1) * 100, x = nums(v, [v / 4, v * 2.5, v * 5], (q) => 'Khoảng ' + N(q) + '%', r);
      return x && { q: 'Phí mua 0,15%, phí bán 0,15%, thuế bán 0,1%. Giá phải tăng bao nhiêu thì bán mới hòa vốn?', x: x, notes: ['Khoảng ' + N(v, 2) + '%. Mỗi vòng mua bán đều mất khoản này, mua bán càng nhiều càng phải thắng nhiều hơn để bù.'] };
    },
    settle: function (r) {
      const D = ['thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu'], b = Math.floor(r() * 5), v = (b + 2) % 5, l = [D[v]];
      shuffle(D.filter((x) => x !== D[v]), r).slice(0, 3).forEach((x) => l.push(x));
      const say = (x) => 'Chiều ' + x + (D.indexOf(x) < b + (x === D[b] ? 1 : 0) ? ' tuần sau' : '');
      return { q: 'Mua cổ phiếu sáng ' + D[b] + ', không có ngày nghỉ. Sớm nhất bán được khi nào?', x: { l: l.map(say), right: say(D[v]) }, notes: ['Cổ phiếu về tài khoản chiều ngày T+2 (hai ngày làm việc sau ngày mua). Trong thời gian đó giá giảm cũng chưa bán được, nên cần tính trước khi mua.'] };
    },
    avg: function (r) {
      const a = Math.round((20 + r() * 40) * 10) / 10, b = Math.round(a * (0.8 + r() * 0.1) * 10) / 10, n1 = pick([1000, 2000], r), n2 = pick([1000, 3000, 4000], r), v = (a * n1 + b * n2) / (n1 + n2);
      if (n1 === n2) return null;
      const x = nums(v, [(a + b) / 2, (a * n2 + b * n1) / (n1 + n2), b, a], (q) => N(q, 2), r);
      return x && { q: 'Mua ' + dong(n1) + ' cổ phiếu giá ' + N(a) + ', sau đó mua thêm ' + dong(n2) + ' cổ phiếu giá ' + N(b) + '. Giá vốn trung bình?', x: x, notes: ['(' + N(a) + ' × ' + dong(n1) + ' + ' + N(b) + ' × ' + dong(n2) + ') / ' + dong(n1 + n2) + ' = ' + N(v, 2) + '. Giá vốn thấp xuống nhưng số tiền chịu rủi ro lớn hơn.'] };
    },
  };
  function money(bars, o) {
    const r = o.rnd;
    for (let k = 0; k < 40; k++) {
      const id = o.sub || pick(Object.keys(MONEY), r), x = MONEY[id](r);
      if (x) return finish({ kind: 'money', sub: id, q: x.q, view: null, reveal: { notes: x.notes }, t: null }, x.x.l, x.x.right, r);
    }
    return null;
  }

  const MAKE = { pattern: pattern, next: next, read: readQ, money: money };
  function make(kind, bars, o) { return MAKE[kind](bars, Object.assign({ rnd: Math.random }, o || {})); }

  // ---------- Điểm ----------
  // log: [{ k: loại, s: nhóm con, id: mẫu hình đúng, ok, n: số đáp án }] (mới nhất ở cuối).
  const LOG_MAX = 1000;
  function cleanLog(l) { return (Array.isArray(l) ? l : []).filter((x) => x && MAKE[x.k] && typeof x.ok === 'boolean' && x.n >= 2).slice(-LOG_MAX); }
  function score(log) {
    const by = {};
    KINDS.forEach((k) => { by[k.id] = { n: 0, ok: 0, exp: 0, v: 0 }; });
    const pat = {}; let run = 0, best = 0;
    log.forEach(function (x) {
      const b = by[x.k], p = 1 / x.n;
      b.n++; b.exp += p; b.v += p * (1 - p); if (x.ok) b.ok++;
      run = x.ok ? run + 1 : 0; best = Math.max(best, run);
      if (x.k === 'pattern' && x.id) { const q = pat[x.id] || (pat[x.id] = { id: x.id, n: 0, ok: 0 }); q.n++; if (x.ok) q.ok++; }
    });
    KINDS.forEach(function (k) { const b = by[k.id]; b.rate = b.n ? b.ok / b.n : null; b.chance = b.n ? b.exp / b.n : null; b.z = b.v > 0 ? (b.ok - b.exp) / Math.sqrt(b.v) : 0; b.verdict = b.n < 20 ? 'few' : b.z >= 2 ? 'better' : b.z <= -2 ? 'worse' : 'same'; });
    return { n: log.length, ok: log.filter((x) => x.ok).length, streak: run, best: best, by: by, weak: Object.keys(pat).map((k) => pat[k]).filter((q) => q.ok < q.n).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n) };
  }

  VST.practiceQuiz = { KINDS: KINDS, GROUPS: GROUPS, READS: Object.keys(READS), MONEY: Object.keys(MONEY), make: make, twin: twin, cleanLog: cleanLog, score: score, LOG_MAX: LOG_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.practiceQuiz;
})(typeof window !== 'undefined' ? window : globalThis);
