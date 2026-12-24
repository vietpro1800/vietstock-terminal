// Xếp hạng sức mạnh giá RS 1–99 (kiểu RS Rating của IBD, tự tính) + sức khỏe từng ngành — hàm thuần, chạy được trong Node.
// Nguồn: kho giá đóng cửa ~330 phiên mọi mã của thẻ Mã trên đường MA: store = { dates, syms: { MÃ: { ex, c } } }.
//   Điểm mỗi mã = 40% × lợi suất 63 phiên + 20% × 126 + 20% × 189 + 20% × 250 phiên; mã mới niêm yết thiếu kỳ dài thì chia lại trọng số (cần ≥ 63 phiên).
//   RS = thứ hạng phần trăm của điểm trong mọi mã đủ điều kiện, 99 = mạnh hơn 99% số mã. Mã 20 phiên liền không đổi giá (không giao dịch) bị loại.
// ratings(store, i) → { MÃ: RS } tại phiên thứ i; build(store, { info, value, index }) → { date, n, rows, sectors }; pick(res, bộ lọc) → dòng cho bảng; toCsv(rows).
window.VST = window.VST || {};

(function () {
  const TERMS = [[63, 0.4], [126, 0.2], [189, 0.2], [250, 0.2]];
  const ret = (c, i, k) => (i - k >= 0 && c[i] > 0 && c[i - k] > 0 ? c[i] / c[i - k] - 1 : null);

  function score(c, i) {
    if (ret(c, i, 63) == null) return null;
    let same = true;
    for (let k = 1; k <= 20 && same; k++) if (c[i - k] !== c[i]) same = false;
    if (same) return null;
    let s = 0, w = 0;
    TERMS.forEach(function (t) { const r = ret(c, i, t[0]); if (r != null) { s += r * t[1]; w += t[1]; } });
    return s / w;
  }

  function ratings(store, i) {
    const l = [];
    Object.keys(store.syms).forEach(function (s) { const v = score(store.syms[s].c, i); if (v != null) l.push([s, v]); });
    l.sort((a, b) => a[1] - b[1]);
    const out = {}, n = l.length;
    for (let a = 0; a < n;) { // mã bằng điểm cùng hạng
      let b = a;
      while (b + 1 < n && l[b + 1][1] === l[a][1]) b++;
      const r = n > 1 ? Math.round(1 + 98 * ((a + b) / 2) / (n - 1)) : 50;
      for (let k = a; k <= b; k++) out[l[k][0]] = r;
      a = b + 1;
    }
    return out;
  }

  function above(c, i, k) { // giá có trên trung bình k phiên không; thiếu phiên → null
    if (i < k - 1) return null;
    let s = 0;
    for (let j = i - k + 1; j <= i; j++) { if (!(c[j] > 0)) return null; s += c[j]; }
    return c[i] > s / k;
  }
  function median(a) { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }

  function build(store, o) {
    o = o || {};
    if (!store || !store.dates || store.dates.length < 70) return null;
    if (VST.exchanges) store = VST.exchanges.fillStore(store); // mã HNX nghỉ 24, 25/12/2026 để chuyển sàn: giữ giá, không rớt khỏi bảng
    const e = store.dates.length - 1, info = o.info || {}, value = o.value || {};
    const now = ratings(store, e), w1 = e - 5 >= 63 ? ratings(store, e - 5) : {}, m1 = e - 21 >= 63 ? ratings(store, e - 21) : {};
    const ix = {};
    (o.index || []).forEach((x) => { ix[x.date] = x.close; });
    const line = store.dates.map((d) => ix[d] || null);
    const rows = Object.keys(now).map(function (s) {
      const c = store.syms[s].c, from = Math.max(0, e - 249);
      let hi = 0, rl = null, best = 0, n = 0;
      for (let j = from; j <= e; j++) {
        if (c[j] > hi) hi = c[j];
        if (c[j] > 0 && line[j]) { rl = c[j] / line[j]; if (j < e && rl > best) best = rl; n++; }
      }
      const off = hi > 0 ? c[e] / hi - 1 : null;
      const rsHigh = n >= 120 && line[e] && rl >= best;
      return { symbol: s, ex: store.syms[s].ex, sector: info[s] ? info[s].sector : '', price: c[e], rs: now[s], d5: w1[s] != null ? now[s] - w1[s] : null, d21: m1[s] != null ? now[s] - m1[s] : null,
        r21: ret(c, e, 21), r63: ret(c, e, 63), r126: ret(c, e, 126), r250: ret(c, e, 250), off: off, rsHigh: rsHigh, lead: rsHigh && off != null && off < -0.03, value: value[s] || 0, spark: c.slice(Math.max(0, e - 62)) };
    });
    return { date: store.dates[e], n: rows.length, rows: rows, sectors: sectors(store, e, info, now) };
  }

  // Sức khỏe ngành: trung vị RS, tỷ lệ mã RS ≥ 80, % mã trên MA50 (hiện tại và 12 mốc cách 5 phiên), số mã ở đỉnh 52 tuần (giá đóng cửa).
  function sectors(store, e, info, now) {
    const by = {};
    Object.keys(now).forEach((s) => { const k = info[s] && info[s].sector; if (k) (by[k] = by[k] || []).push(s); });
    const marks = [];
    for (let j = e; j >= 49 && marks.length < 12; j -= 5) marks.unshift(j);
    return Object.keys(by).filter((k) => by[k].length >= 5).map(function (k) {
      const l = by[k], hist = marks.map(function (j) {
        let on = 0, n = 0;
        l.forEach((s) => { const a = above(store.syms[s].c, j, 50); if (a != null) { n++; if (a) on++; } });
        return n ? Math.round(on / n * 100) : null;
      });
      let hi = 0;
      l.forEach((s) => { const c = store.syms[s].c.slice(-250); if (c.length >= 120 && c[c.length - 1] >= Math.max.apply(null, c.filter((x) => x > 0))) hi++; });
      const last = hist[hist.length - 1], prev = hist[hist.length - 5];
      return { sector: k, n: l.length, rs: Math.round(median(l.map((s) => now[s]))), strong: Math.round(l.filter((s) => now[s] >= 80).length / l.length * 100), ma50: last, d20: last != null && prev != null ? last - prev : null, highs: hi, hist: hist,
        dates: marks.map((j) => store.dates[j]), top: l.slice().sort((a, b) => now[b] - now[a]).slice(0, 5) };
    }).sort((a, b) => b.rs - a.rs);
  }

  // f = { view: 'top' | 'rise' | 'lead' | 'low', ex: 'all' | 'hose' | 'hnx' | 'upcom', min: GTGD tối thiểu (đồng), max: số dòng }.
  function pick(res, f) {
    f = f || {};
    let l = res.rows.filter((r) => (!f.ex || f.ex === 'all' || r.ex.split(' ').indexOf(f.ex) >= 0) && (!f.min || r.value >= f.min) && (!f.sector || r.sector === f.sector));
    if (f.view === 'rise') l = l.filter((r) => r.d21 != null && r.d21 >= 10 && r.rs >= 50).sort((a, b) => b.d21 - a.d21 || b.rs - a.rs);
    else if (f.view === 'lead') l = l.filter((r) => r.lead).sort((a, b) => b.rs - a.rs || b.value - a.value);
    else if (f.view === 'low') l.sort((a, b) => a.rs - b.rs || b.value - a.value);
    else l.sort((a, b) => b.rs - a.rs || (b.r63 || 0) - (a.r63 || 0));
    return f.max ? l.slice(0, f.max) : l;
  }

  // u = { price: 'Giá (USD)', value: 'GTGD (triệu USD)', per: 1e6, show(mã) } cho thị trường khác.
  function toCsv(rows, date, u) {
    u = Object.assign({ price: 'Giá (nghìn đồng)', value: 'GTGD (tỷ đồng)', per: 1e9, show: (s) => s }, u);
    const p = (v) => (v == null ? '' : (v * 100).toFixed(2)), q = (s) => '"' + String(s || '').replace(/"/g, '""') + '"';
    return '\ufeff' + ['Mã,Sàn,Ngành,' + u.price + ',RS,RS đổi 1 tuần,RS đổi 1 tháng,% 1 tháng,% 3 tháng,% 6 tháng,% 1 năm,% so đỉnh 52 tuần,' + u.value + ',Ngày'].concat(rows.map((r) =>
      [u.show(r.symbol), r.ex.toUpperCase(), q(r.sector), r.price, r.rs, r.d5 == null ? '' : r.d5, r.d21 == null ? '' : r.d21, p(r.r21), p(r.r63), p(r.r126), p(r.r250), p(r.off), (r.value / u.per).toFixed(2), date].join(','))).join('\r\n');
  }

  VST.rsRating = { ratings: ratings, build: build, pick: pick, toCsv: toCsv, score: score };
})();
