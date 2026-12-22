// Kiểm chứng chứng quyền trên quá khứ (thuần, không DOM, không mạng): mua chứng quyền kiểu nào thì có lãi.
// Mỗi quan sát = một chứng quyền ở cuối một phiên, đặc điểm chỉ tính từ dữ liệu đến hết phiên đó. Kết quả = mua giá mở cửa phiên sau (cộng 1 bước giá 10 đồng),
// bán giá đóng cửa sau `hold` phiên (hoặc sớm hơn khi chạm cắt lỗ, sớm nhất phiên T+2), trừ phí mua, phí bán và thuế.
// So sánh với TRUNG BÌNH MỌI CHỨNG QUYỀN CÙNG NGÀY để tách phần nhờ thị trường. Chỉ có các mã còn niêm yết (mã đã đáo hạn không còn trong danh sách).
// VST.cwStudy = { FACTORS, HOLDS, STOPS, build(data, opts), returns(set, o) (thêm .under = % cổ phiếu cơ sở cùng lúc), test(set, rets, filter), table(set, rets), search(set, rets, hold), match(row, filter), today(set, filter), verdict(r) }
(function (root) {
  const VST = (root.VST = root.VST || {});
  const DAY = 86400, VN = 7 * 3600, TICK = 10;
  const dayOf = (t) => Math.floor((t + VN) / DAY);

  // Mỗi yếu tố: các nhóm loại trừ nhau, `of(x)` trả id nhóm hoặc null khi thiếu số liệu.
  const FACTORS = [
    { id: 'trend', label: 'Xu hướng cổ phiếu cơ sở', groups: [['up', 'Trên MA20 đang đi lên'], ['mix', 'Lẫn lộn'], ['down', 'Dưới MA20 đang đi xuống']], of: (x) => x.trend },
    { id: 'mom', label: 'Cổ phiếu cơ sở 5 phiên qua', groups: [['hot', 'Tăng trên 3%'], ['flat', 'Trong khoảng ±3%'], ['cold', 'Giảm trên 3%']], of: (x) => (x.mom == null ? null : x.mom > 0.03 ? 'hot' : x.mom < -0.03 ? 'cold' : 'flat') },
    { id: 'money', label: 'Vị trí so với giá thực hiện', groups: [['itm', 'Trong giá trên 5%'], ['near', 'Quanh giá (±5%)'], ['otm', 'Ngoài giá 5–15%'], ['deep', 'Ngoài giá trên 15%']], of: (x) => (x.money > 0.05 ? 'itm' : x.money >= -0.05 ? 'near' : x.money >= -0.15 ? 'otm' : 'deep') },
    { id: 'days', label: 'Thời gian còn lại', groups: [['short', 'Dưới 45 ngày'], ['mid', '45–120 ngày'], ['long', 'Trên 120 ngày']], of: (x) => (x.days < 45 ? 'short' : x.days <= 120 ? 'mid' : 'long') },
    { id: 'rich', label: 'Biến động ngụ ý so với lịch sử', groups: [['low', 'Dưới 1,2 lần'], ['mid', '1,2–1,8 lần'], ['high', 'Trên 1,8 lần']], of: (x) => (x.rich == null ? null : x.rich < 1.2 ? 'low' : x.rich <= 1.8 ? 'mid' : 'high') },
    { id: 'self', label: 'Biến động ngụ ý so với chính mã 20 phiên', groups: [['cheap', 'Rẻ hơn thường lệ'], ['usual', 'Như thường lệ'], ['dear', 'Đắt hơn thường lệ']], of: (x) => (x.self == null ? null : x.self < -0.03 ? 'cheap' : x.self > 0.03 ? 'dear' : 'usual') },
    { id: 'peer', label: 'Giá so với mã cùng cơ sở', groups: [['cheap', 'Rẻ hơn từ 10%'], ['fair', 'Ngang nhau'], ['dear', 'Đắt hơn từ 10%']], of: (x) => (x.peer == null ? null : x.peer <= -0.1 ? 'cheap' : x.peer >= 0.1 ? 'dear' : 'fair') },
    { id: 'spike', label: 'Khối lượng chứng quyền', groups: [['yes', 'Từ 2 lần trung bình 20 phiên'], ['no', 'Bình thường']], of: (x) => (x.spike == null ? null : x.spike >= 2 ? 'yes' : 'no') },
    { id: 'price', label: 'Thị giá chứng quyền', groups: [['low', 'Dưới 200 đồng'], ['mid', '200–1.000 đồng'], ['high', 'Trên 1.000 đồng']], of: (x) => (x.price < 200 ? 'low' : x.price <= 1000 ? 'mid' : 'high') },
  ];
  const HOLDS = [3, 5, 10, 20], STOPS = [0, 0.2, 0.3, 0.5];

  function underSeries(bars) {
    const map = {}, n = bars.length, trend = new Array(n), mom = new Array(n), hv = new Array(n), ma = new Array(n);
    let sum = 0; const lr = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      map[dayOf(bars[i].time)] = i;
      sum += bars[i].close; if (i >= 20) sum -= bars[i - 20].close;
      ma[i] = i >= 19 ? sum / 20 : null;
      if (i) lr[i] = Math.log(bars[i].close / bars[i - 1].close);
      mom[i] = i >= 5 ? bars[i].close / bars[i - 5].close - 1 : null;
      if (i >= 24) { const above = bars[i].close > ma[i], rising = ma[i] > ma[i - 5]; trend[i] = above && rising ? 'up' : !above && !rising ? 'down' : 'mix'; } else trend[i] = null;
      const k = Math.min(60, i);
      if (k >= 20) { let m = 0, q = 0; for (let j = i - k + 1; j <= i; j++) m += lr[j]; m /= k; for (let j = i - k + 1; j <= i; j++) q += (lr[j] - m) * (lr[j] - m); hv[i] = Math.sqrt(q / (k - 1) * 252); } else hv[i] = null;
    }
    return { map: map, trend: trend, mom: mom, hv: hv, bars: bars };
  }

  // Một chứng quyền → các quan sát. term { sym, under, strike, ratio, maturity, last }, bars nến ngày (giá nghìn đồng), u = underSeries.
  function rowsOf(term, bars, u, o) {
    const W = VST.warrants, out = [], mat = dayOf(Date.parse(term.maturity + 'T00:00:00Z') / 1000 - VN + 1);
    const ivs = [];
    let val = 0, vol = 0;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], d = dayOf(b.time);
      const spike = i >= 20 && vol > 0 ? b.volume / (vol / 20) : null;
      vol += b.volume; val += b.volume * b.close * 1000;
      if (i >= 20) { vol -= bars[i - 20].volume; val -= bars[i - 20].volume * bars[i - 20].close * 1000; }
      const k = u.map[d], price = Math.round(b.close * 100) * 10, days = mat - d;
      const S = k == null ? null : u.bars[k].close * 1000;
      const iv = S && price > TICK && days > 0 ? W.impliedVol({ price: price, ratio: term.ratio, S: S, K: term.strike, T: days / 365, r: o.rate }) : null;
      const prev = ivs.slice(-20).filter((x) => x != null);
      ivs.push(iv);
      if (k == null || i < 5 || !(b.volume > 0) || price < 30 || days < 3) continue;
      out.push({ sym: term.sym, under: term.under, strike: term.strike, ratio: term.ratio, type: term.type, i: i, day: d, time: b.time, price: price, S: S, trend: u.trend[k], mom: u.mom[k], money: S / term.strike - 1, days: days, iv: iv,
        rich: iv != null && u.hv[k] ? iv / u.hv[k] : null, self: iv != null && prev.length >= 10 ? iv - prev.reduce((a, x) => a + x, 0) / prev.length : null,
        spike: spike, avgValue: val / Math.min(20, i + 1), last: i === bars.length - 1 });
    }
    return out;
  }
  function tag(x) { x.g = {}; FACTORS.forEach((f) => { x.g[f.id] = f.of(x); }); return x; }

  // data = { terms: [term], bars: { mã CW: nến }, under: { mã cơ sở: nến } } ; opts { rate, minValue (đồng/phiên) }.
  // Trả { rows, bars, session (ngày của phiên cuối) }. builder(data, opts) → { next(ms): đã xong?, progress, result } để chia nhỏ, không đứng trang.
  function builder(data, opts) {
    const o = Object.assign({ rate: 0.045 }, opts), rows = [], us = {}, terms = data.terms.filter((t) => data.bars[t.sym] && data.bars[t.sym].length > 5 && data.under[t.under]);
    let at = 0;
    return {
      next: function (ms) {
        const end = Date.now() + (ms || 30);
        while (at < terms.length) {
          const t = terms[at++], u = us[t.under] || (us[t.under] = underSeries(data.under[t.under]));
          rowsOf(t, data.bars[t.sym], u, o).forEach((x) => rows.push(x));
          if (Date.now() > end) break;
        }
        return at >= terms.length;
      },
      progress: () => (terms.length ? at / terms.length : 1),
      result: function () {
        const by = {}; rows.forEach((x) => { (by[x.day] = by[x.day] || []).push(x); });
        Object.keys(by).forEach((d) => VST.warrants.peerGaps(by[d], o.rate));   // so từng ngày với các mã cùng cơ sở của chính ngày đó
        rows.forEach(tag);
        let s = 0; Object.keys(data.under).forEach((k) => { const b = data.under[k]; if (b && b.length) s = Math.max(s, dayOf(b[b.length - 1].time)); });
        return { rows: rows, bars: data.bars, under: data.under, umap: Object.keys(us).reduce((m, k) => { m[k] = us[k].map; return m; }, {}), session: s, count: terms.length };
      },
    };
  }
  function build(data, opts) { const b = builder(data, opts); while (!b.next(1e9)); return b.result(); }

  // Lãi/lỗ của từng quan sát (null = chưa đủ phiên hoặc ngoài mẫu). o { hold, stop, fee, tax, minValue }.
  function returns(set, o) {
    const fee = o.fee || 0, tax = o.tax || 0, hold = o.hold || 5, stop = o.stop || 0;
    const und = new Array(set.rows.length).fill(null);
    const out = set.rows.map(function (x, n) {
      if (x.avgValue < (o.minValue || 0)) return null;
      const b = set.bars[x.sym], e = b[x.i + 1];
      if (!e || !(e.volume > 0) || !(e.open > 0) || x.i + hold >= b.length) return null;
      const cost = (e.open * 1000 + TICK) * (1 + fee);
      let j = x.i + hold;
      if (stop) for (let k = x.i + 3; k < x.i + hold; k++) if (b[k].close * 1000 * (1 - fee - tax) / cost - 1 <= -stop) { j = k; break; }
      const m = set.umap && set.umap[x.under], a = m && m[dayOf(e.time)], z = m && m[dayOf(b[j].time)];
      if (a != null && z != null) und[n] = set.under[x.under][z].close / set.under[x.under][a].open - 1;
      return b[j].close * 1000 * (1 - fee - tax) / cost - 1;
    });
    out.under = und;
    return out;
  }

  const match = (x, filter) => Object.keys(filter || {}).every((k) => !filter[k] || x.g[k] === filter[k]);
  function dayMeans(rows, rets) {
    const m = {};
    for (let i = 0; i < rows.length; i++) { if (rets[i] == null) continue; const d = m[rows[i].day] || (m[rows[i].day] = [0, 0]); d[0] += rets[i]; d[1]++; }
    return m;
  }
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  // Kết quả của một nhóm: { n, days, syms, avg, med, win, p10, p90, excess (so trung bình mọi chứng quyền cùng ngày), t, half: [nửa đầu, nửa sau], rets }
  function test(set, rets, filter, hold, base) {
    const all = base || dayMeans(set.rows, rets), mine = {}, list = [], syms = {}; let us = 0, un = 0;
    set.rows.forEach(function (x, i) { if (rets[i] == null || !match(x, filter)) return; list.push(rets[i]); syms[x.sym] = 1; if (rets.under && rets.under[i] != null) { us += rets.under[i]; un++; } const d = mine[x.day] || (mine[x.day] = [0, 0]); d[0] += rets[i]; d[1]++; });
    const days = Object.keys(mine).map(Number).sort((a, b) => a - b);
    const allDays = Object.keys(all).map(Number).sort((a, b) => a - b), midDay = allDays[Math.floor(allDays.length / 2)];
    const diff = days.map((d) => mine[d][0] / mine[d][1] - all[d][0] / all[d][1]);
    const s = list.slice().sort((a, b) => a - b), q = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null);
    const ex = mean(diff), eff = days.length / Math.max(1, hold || 5);   // các phiên liền nhau trùng nhau phần lớn thời gian giữ
    const sd = diff.length > 1 ? Math.sqrt(diff.reduce((a, x) => a + (x - ex) * (x - ex), 0) / (diff.length - 1)) : null;
    const part = (f) => mean(days.filter(f).map((d) => mine[d][0] / mine[d][1]));
    return { n: list.length, days: days.length, syms: Object.keys(syms).length, under: un ? us / un : null, avg: mean(list), med: q(0.5), win: list.length ? list.filter((x) => x > 0).length / list.length : null, p10: q(0.1), p90: q(0.9),
      excess: ex, t: sd > 0 && eff > 1 ? ex / (sd / Math.sqrt(eff)) : null, half: [part((d) => d < midDay), part((d) => d >= midDay)], rets: s };
  }
  // Kết luận theo luật cố định.
  function verdict(r, hold) {
    if (!r.n || r.n < 100 || r.days < 4 * (hold || 5)) return { id: 'few', text: 'Chưa đủ số liệu' };
    if (!(r.avg > 0)) return { id: 'none', text: 'Lỗ trung bình' };
    if (r.excess > 0 && r.t >= 2 && r.half[0] > 0 && r.half[1] > 0) return { id: 'edge', text: 'Có lợi thế' };
    return { id: 'weak', text: 'Có lãi, chưa chắc' };
  }
  // Bảng từng yếu tố một: [{ id, label, rows: [{ id, label, r, v }] }]
  function table(set, rets, hold) {
    const base = dayMeans(set.rows, rets);
    return FACTORS.map((f) => ({ id: f.id, label: f.label, rows: f.groups.map(function (g) { const r = test(set, rets, { [f.id]: g[0] }, hold, base); return { id: g[0], label: g[1], r: r, v: verdict(r, hold) }; }) }));
  }
  // Tự tìm bộ 1–2 điều kiện: chọn trên 60% lần mua đầu, rồi đo lại trên phần sau chưa dùng để chọn (cách một đoạn bằng thời gian giữ).
  // Trả { from (ngày bắt đầu phần đo lại), base: { a, b } lãi TB mọi mã, tried, list: [{ filter, a: { n, avg, t }, b: { n, avg, win } }] } xếp theo độ chắc chắn ở phần đầu.
  function search(set, rets, hold, top) {
    const idx = []; for (let i = 0; i < rets.length; i++) if (rets[i] != null) idx.push(i);
    if (idx.length < 300) return null;
    const days = idx.map((i) => set.rows[i].day).sort((a, b) => a - b), cut = days[Math.floor(days.length * 0.6)], uniq = Array.from(new Set(days)), from = uniq[Math.min(uniq.length - 1, uniq.indexOf(cut) + hold + 1)];
    const A = idx.filter((i) => set.rows[i].day <= cut), B = idx.filter((i) => set.rows[i].day >= from), opt = [];
    FACTORS.forEach((f) => f.groups.forEach((g) => opt.push([f.id, g[0]])));
    const stat = function (ix, k1, k2) {
      const d = {}; let n = 0, s = 0, w = 0;
      for (let q = 0; q < ix.length; q++) { const i = ix[q], g = set.rows[i].g; if (k1 && g[k1[0]] !== k1[1]) continue; if (k2 && g[k2[0]] !== k2[1]) continue; const r = rets[i], m = d[set.rows[i].day] || (d[set.rows[i].day] = [0, 0]); m[0] += r; m[1]++; n++; s += r; if (r > 0) w++; }
      const v = Object.keys(d).map((x) => d[x][0] / d[x][1]), m = mean(v), sd = v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) * (x - m), 0) / (v.length - 1)) : 0;
      return { n: n, days: v.length, avg: n ? s / n : null, win: n ? w / n : null, t: sd > 0 ? m / (sd / Math.sqrt(Math.max(1, v.length / hold))) : null };
    };
    const list = []; let tried = 0;
    for (let i = 0; i < opt.length; i++) for (let j = i; j < opt.length; j++) {
      if (j !== i && opt[j][0] === opt[i][0]) continue;
      tried++;
      const k2 = j === i ? null : opt[j], a = stat(A, opt[i], k2);
      if (a.n < 80 || a.days < 3 * hold || a.t == null) continue;
      const filter = { [opt[i][0]]: opt[i][1] }; if (k2) filter[k2[0]] = k2[1];
      list.push({ filter: filter, a: a, k: [opt[i], k2] });
    }
    list.sort((x, y) => y.a.t - x.a.t);
    return { from: from, to: uniq[uniq.length - 1], first: uniq[0], cut: cut, tried: tried, base: { a: stat(A), b: stat(B) }, list: list.slice(0, top || 12).map((x) => ({ filter: x.filter, a: x.a, b: stat(B, x.k[0], x.k[1]) })) };
  }
  // Mã đạt điều kiện ở phiên cuối, thanh khoản cao trước.
  function today(set, filter, minValue) {
    return set.rows.filter((x) => x.day === set.session && x.last && x.avgValue >= (minValue || 0) && match(x, filter)).sort((a, b) => b.avgValue - a.avgValue);
  }
  // Phân bố lãi/lỗ: ô rộng 10 điểm %, gộp hai đầu.
  function hist(rets) {
    const lo = -0.6, step = 0.1, n = 14, h = Array.from({ length: n }, (_, i) => ({ from: i ? lo + (i - 1) * step : -1, to: i === n - 1 ? Infinity : lo + i * step, n: 0 }));
    rets.forEach((x) => { h[Math.max(0, Math.min(n - 1, Math.floor((x - lo) / step + 1e-9) + 1))].n++; });
    return h;
  }

  VST.cwStudy = { FACTORS: FACTORS, HOLDS: HOLDS, STOPS: STOPS, TICK: TICK, builder: builder, build: build, returns: returns, test: test, table: table, search: search, verdict: verdict, match: match, today: today, hist: hist, underSeries: underSeries, rowsOf: rowsOf };
})(typeof window !== 'undefined' ? window : globalThis);
