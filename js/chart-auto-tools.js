// Công cụ bổ sung của AI Art (VST.chartAutoTools), nạp trước js/chart-auto.js. Hàm thuần, quy tắc cố định, không gọi mô hình AI.
// Cấu trúc thị trường (BOS / CHoCH), thanh khoản (đỉnh / đáy bằng nhau, quét đỉnh đáy), mốc giá quan trọng, VWAP neo, chĩa ba Andrews,
// quạt và vùng thời gian Fibonacci, hộp Darvas, vùng tích lũy / phân phối kiểu Wyckoff, phiên khối lượng đột biến, vùng hội tụ.
// Mỗi điểm xoay chỉ được dùng từ nến xác nhận (`ci`) trở đi, nên nhãn trên biểu đồ quá khứ đúng như lúc đó đã thấy được.
window.VST = window.VST || {};

VST.chartAutoTools = function (kit) {
  const maxIn = kit.maxIn, minIn = kit.minIn, argMax = kit.argMax, argMin = kit.argMin, confOf = kit.confOf, relVol = kit.relVol, zigzag = kit.zigzag, pivots = kit.pivots;
  const vi1 = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');

  // ZigZag kèm nến xác nhận: ci = nến đầu tiên giá đi ngược đủ xa để biết chắc đó là đỉnh / đáy.
  function confirmed(d, from, dev) {
    const Z = zigzag(d, from, dev);
    return Z.filter((p) => !p.tentative).map((p) => {
      let c = p.i;
      const need = dev(p.i);
      for (let j = p.i + 1; j < d.n; j++) if (p.type === 'H' ? p.price - d.l[j] >= need : d.h[j] - p.price >= need) { c = j; break; }
      return { i: p.i, type: p.type, price: p.price, ci: c };
    });
  }

  // ---------- Cấu trúc thị trường ----------

  // HH / HL / LH / LL theo đỉnh đáy đã xác nhận. BOS: đóng cửa phá đỉnh (đáy) gần nhất theo xu hướng đang có. CHoCH: phá ngược xu hướng (dấu hiệu đổi chiều đầu tiên).
  function structure(d, atr, from) {
    const Z = confirmed(d, from, (i) => Math.max(2 * atr[i], 0.015 * d.c[i]));
    if (Z.length < 4) return null;
    const labels = [];
    let pH = null, pL = null;
    Z.forEach((p) => {
      const prev = p.type === 'H' ? pH : pL;
      if (prev) labels.push({ i: p.i, price: p.price, type: p.type, label: p.type === 'H' ? (p.price > prev.price ? 'HH' : 'LH') : (p.price > prev.price ? 'HL' : 'LL') });
      if (p.type === 'H') pH = p; else pL = p;
    });
    const events = [];
    let hi = null, lo = null, bias = 0, z = 0;
    for (let j = from; j < d.n; j++) {
      while (z < Z.length && Z[z].ci < j) { if (Z[z].type === 'H') hi = Z[z]; else lo = Z[z]; z++; }
      if (hi && d.c[j] > hi.price) { events.push({ type: bias < 0 ? 'CHoCH' : 'BOS', dir: 'up', from: hi.i, i: j, price: hi.price }); bias = 1; hi = null; }
      if (lo && d.c[j] < lo.price) { events.push({ type: bias > 0 ? 'CHoCH' : 'BOS', dir: 'down', from: lo.i, i: j, price: lo.price }); bias = -1; lo = null; }
    }
    const last4 = labels.slice(-4).map((x) => x.label);
    const agree = last4.filter((x) => (bias > 0 ? x === 'HH' || x === 'HL' : x === 'LL' || x === 'LH')).length;
    const ev = events[events.length - 1];
    const q = confOf([
      [50, last4.length ? agree / last4.length : 0, agree + '/' + last4.length + ' đỉnh đáy gần nhất thuận chiều'],
      [30, ev ? 1 - (d.n - 1 - ev.i) / 60 : 0, ev ? ev.type + ' cách ' + (d.n - 1 - ev.i) + ' nến' : ''],
      [20, ev && ev.type === 'BOS' ? 1 : 0, 'phá vỡ theo xu hướng'],
    ]);
    return { bias: bias > 0 ? 'up' : bias < 0 ? 'down' : 'flat', labels: labels.slice(-8), events: events.slice(-5), hold: bias > 0 && lo ? { i: lo.i, price: lo.price } : bias < 0 && hi ? { i: hi.i, price: hi.price } : null, conf: q.conf, why: q.why };
  }

  // ---------- Thanh khoản ----------

  // Đỉnh (đáy) gần bằng nhau trong 0,15 ATR chưa bị vượt: nơi thường đặt nhiều lệnh dừng. Quét: râu nến vượt đỉnh / đáy cũ rồi đóng cửa quay lại trong.
  function liquidity(d, atr, from) {
    const last = d.n - 1, close = d.c[last];
    const piv = kit.swings(d, atr, from, 3, 0.8);
    const eq = [];
    ['H', 'L'].forEach((type) => {
      const k = type === 'H' ? 1 : -1;
      const pts = piv.filter((p) => p.type === type && (k > 0 ? maxIn(d.h, p.i + 1, last) <= p.price + 0.15 * atr[p.i] : minIn(d.l, p.i + 1, last) >= p.price - 0.15 * atr[p.i]));
      const used = {};
      for (let x = pts.length - 1; x >= 1; x--) {
        if (used[x]) continue;
        const g = [pts[x]];
        for (let y = x - 1; y >= 0; y--) if (!used[y] && Math.abs(pts[y].price - pts[x].price) <= 0.15 * atr[pts[x].i] && g[g.length - 1].i - pts[y].i >= 5) { g.push(pts[y]); used[y] = 1; }
        if (g.length < 2) continue;
        const price = k > 0 ? Math.max.apply(null, g.map((p) => p.price)) : Math.min.apply(null, g.map((p) => p.price));
        const dist = Math.abs(price - close) / atr[last];
        if (dist > 10) continue;
        const q = confOf([[45, (g.length - 1) / 2, g.length + (k > 0 ? ' đỉnh' : ' đáy') + ' gần bằng nhau'], [30, 1 - dist / 8, 'cách giá ' + vi1(dist) + ' ATR'], [25, 1 - (last - g[0].i) / 120, 'còn mới']]);
        eq.push({ kind: k > 0 ? 'high' : 'low', i0: g[g.length - 1].i, i1: g[0].i, price: price, n: g.length, conf: q.conf, why: q.why });
      }
    });
    const sweeps = [];
    for (let j = Math.max(from + 10, last - 60); j <= last; j++) {
      ['H', 'L'].forEach((type) => {
        const k = type === 'H' ? 1 : -1;
        // Đỉnh / đáy gần nhất đã đủ 3 nến xác nhận trước phiên j và chưa bị vượt trước đó.
        for (let x = piv.length - 1; x >= 0; x--) {
          const p = piv[x];
          if (p.type !== type || p.i > j - 4) continue;
          if (j - p.i > 80) break;
          const over = k > 0 ? d.h[j] - p.price : p.price - d.l[j];
          if (over < 0.05 * atr[j] || (k > 0 ? maxIn(d.h, p.i + 1, j - 1) > p.price : minIn(d.l, p.i + 1, j - 1) < p.price)) continue;
          const wick = k > 0 ? d.h[j] - Math.max(d.o[j], d.c[j]) : Math.min(d.o[j], d.c[j]) - d.l[j], rng = d.h[j] - d.l[j];
          if ((k > 0 ? d.c[j] < p.price : d.c[j] > p.price) && wick >= 0.35 * rng) {
            const rv = relVol(d, j);
            const q = confOf([[35, wick / rng / 0.7, 'râu nến chiếm ' + Math.round((100 * wick) / rng) + '% biên độ'], [30, p.prom / 4, 'quét ' + (k > 0 ? 'đỉnh' : 'đáy') + ' nổi bật'],
              [20, rv == null ? 0 : (rv - 0.7) / 1.1, 'khối lượng cao'], [15, 1 - (last - j) / 60, 'cách ' + (last - j) + ' nến']]);
            sweeps.push({ i: j, from: p.i, price: p.price, dir: k > 0 ? 'down' : 'up', conf: q.conf, why: q.why });
          }
          break;
        }
      });
    }
    eq.sort((a, b) => b.conf - a.conf);
    return { eq: eq.filter((e) => e.kind === 'high').slice(0, 2).concat(eq.filter((e) => e.kind === 'low').slice(0, 2)), sweeps: sweeps.slice(-4) };
  }

  // ---------- Mốc giá quan trọng ----------

  // Cao / thấp kỳ trước và mở cửa kỳ này. Khung phút: hôm qua, tuần trước; khung ngày: tuần trước, tháng trước, năm nay, 52 tuần; khung tuần / tháng: năm trước, toàn bộ lịch sử tải về.
  function keyLevels(d, dt) {
    const last = d.n - 1;
    if (last < 5 || d.t[last] == null) return null;
    const vn = (i) => new Date(d.t[i] + 7 * 3600000);
    const day = (i) => Math.floor((d.t[i] + 7 * 3600000) / 86400000);
    const KEY = { day: day, week: (i) => Math.floor((day(i) + 3) / 7), month: (i) => vn(i).getUTCFullYear() * 12 + vn(i).getUTCMonth(), year: (i) => vn(i).getUTCFullYear() };
    const out = [];
    const prev = (kind, tag) => {
      const f = KEY[kind], cur = f(last);
      let s = last;
      while (s > 0 && f(s - 1) === cur) s--;
      if (s === 0) return null;
      let p = s - 1;
      const pk = f(p);
      while (p > 0 && f(p - 1) === pk) p--;
      if (p === 0 && f(0) === pk && kind !== 'day') return { s: s }; // kỳ trước không đủ dữ liệu
      const h = argMax(d.h, p, s - 1), l = argMin(d.l, p, s - 1);
      out.push({ name: 'Đỉnh ' + tag, i: h, price: d.h[h], side: 1 }, { name: 'Đáy ' + tag, i: l, price: d.l[l], side: -1 });
      return { s: s };
    };
    if (dt < 20 * 3600000) { prev('day', 'hôm qua'); prev('week', 'tuần trước'); } else if (dt < 5 * 86400000) {
      prev('week', 'tuần trước');
      prev('month', 'tháng trước');
      const y = KEY.year(last);
      let s = last;
      while (s > 0 && KEY.year(s - 1) === y) s--;
      if (s > 0) out.push({ name: 'Mở cửa đầu năm', i: s, price: d.o[s], side: 0 });
      if (d.n >= 240) {
        const f = d.n - Math.min(d.n, 250), h = argMax(d.h, f, last), l = argMin(d.l, f, last);
        out.push({ name: 'Đỉnh 52 tuần', i: h, price: d.h[h], side: 1, big: true }, { name: 'Đáy 52 tuần', i: l, price: d.l[l], side: -1, big: true });
      }
    } else {
      prev('year', 'năm trước');
      const h = argMax(d.h, 0, last), l = argMin(d.l, 0, last);
      out.push({ name: 'Đỉnh từ ' + vn(0).getUTCFullYear(), i: h, price: d.h[h], side: 1, big: true }, { name: 'Đáy từ ' + vn(0).getUTCFullYear(), i: l, price: d.l[l], side: -1, big: true });
    }
    // Trùng giá (vd. đỉnh tuần trước cũng là đỉnh tháng trước): gộp tên.
    const a = kit.atrLast(d), res = [];
    out.forEach((x) => {
      const q = res.find((r) => Math.abs(r.price - x.price) <= 0.08 * a);
      if (q) { q.name += ' = ' + x.name.charAt(0).toLowerCase() + x.name.slice(1); q.big = q.big || x.big; } else res.push(x);
    });
    return res;
  }

  // ---------- VWAP neo ----------

  // Neo tại đỉnh và đáy nổi nhất trong 250 nến, và tại phiên khối lượng lớn nhất 120 nến. Trên VWAP = người mua từ mốc đó trung bình đang lãi.
  function anchoredVwaps(d, atr, from) {
    const last = d.n - 1;
    if (!d.v.some((v, i) => i >= from && v > 0)) return [];
    const f = Math.max(from, d.n - 250);
    const list = [{ i: argMax(d.h, f, last - 5), tag: 'đỉnh' }, { i: argMin(d.l, f, last - 5), tag: 'đáy' }, { i: argMax(d.v, Math.max(f, d.n - 120), last - 5), tag: 'phiên KL lớn nhất' }];
    const seen = [];
    return list.filter((x) => { if (x.i < 0 || seen.some((q) => Math.abs(q - x.i) < 5)) return false; seen.push(x.i); return true; }).map((x) => {
      let pv = 0, v = 0, hits = 0, prev = 0;
      for (let j = x.i; j <= last; j++) {
        pv += ((d.h[j] + d.l[j] + d.c[j]) / 3) * d.v[j]; v += d.v[j];
        const w = v ? pv / v : d.c[j];
        // Lần giá chạm VWAP rồi đóng cửa lại đúng phía cũ.
        if (j > x.i + 10) { const s = d.c[j] > w ? 1 : -1; if (s === prev && (s > 0 ? d.l[j] <= w : d.h[j] >= w)) hits++; prev = s; }
      }
      const value = v ? pv / v : d.c[last];
      const q = confOf([[45, hits / 5, hits + ' lần chạm rồi bật lại'], [30, (last - x.i) / 60, 'tích lũy ' + (last - x.i) + ' nến'], [25, 1 - Math.abs(value - d.c[last]) / (6 * atr[last]), 'gần giá hiện tại']]);
      return { i: x.i, price: x.tag === 'đáy' ? d.l[x.i] : d.h[x.i], tag: x.tag, value: value, above: d.c[last] >= value, conf: q.conf, why: q.why };
    });
  }

  // ---------- Chĩa ba Andrews ----------

  // Thử 3 kiểu (chuẩn, Schiff, Schiff sửa) trên 3 bộ điểm xoay xen kẽ gần nhất; chọn bộ mà giá sau đó ở trong hai nhánh nhiều nhất và hay chạm đường giữa / nhánh.
  function pitchfork(d, atr, from) {
    const last = d.n - 1;
    const Z = confirmed(d, from, (i) => Math.max(3 * atr[i], 0.04 * d.c[i]));
    let best = null;
    for (let s = Z.length - 3; s >= Math.max(0, Z.length - 6); s--) {
      const P = Z[s], Q = Z[s + 1], R = Z[s + 2];
      if (last - R.i < 8 || R.i - P.i < 10) continue;
      [['vstPitchfork', 'Chĩa ba Andrews', P.i, P.price], ['vstSchiff', 'Chĩa ba Schiff', P.i, (P.price + Q.price) / 2], ['vstModSchiff', 'Chĩa ba Schiff sửa', (P.i + Q.i) / 2, (P.price + Q.price) / 2]].forEach((K) => {
        const mi = (Q.i + R.i) / 2, mp = (Q.price + R.price) / 2;
        if (mi - K[2] < 3) return;
        const m = (mp - K[3]) / (mi - K[2]);
        if (Math.abs(m) > 0.5 * atr[last]) return;
        const med = (j) => mp + m * (j - mi), wq = Q.price - med(Q.i), wr = R.price - med(R.i);
        let inside = 0, touch = 0, prev = -9, tot = 0;
        for (let j = R.i + 1; j <= last; j++) {
          const lo = med(j) + Math.min(wq, wr), hi = med(j) + Math.max(wq, wr);
          tot++;
          if (d.c[j] <= hi + 0.3 * atr[j] && d.c[j] >= lo - 0.3 * atr[j]) inside++;
          const hit = [med(j), lo, hi].some((v) => Math.abs(d.h[j] - v) <= 0.25 * atr[j] || Math.abs(d.l[j] - v) <= 0.25 * atr[j]);
          if (hit && j - prev >= 4) { touch++; prev = j; }
        }
        const inR = inside / tot;
        const cl = med(last), lo = cl + Math.min(wq, wr), hi = cl + Math.max(wq, wr);
        if (inR < 0.8 || d.c[last] > hi + atr[last] || d.c[last] < lo - atr[last]) return;
        const q = confOf([[40, (inR - 0.8) / 0.2, Math.round(inR * 100) + '% nến nằm trong hai nhánh'], [40, touch / 4, touch + ' lần chạm đường giữa hoặc nhánh'], [20, tot / 40, 'đã giữ ' + tot + ' nến']]);
        if (!best || q.conf > best.conf) best = { tool: K[0], name: K[1], points: [P, Q, R].map((p) => ({ i: p.i, price: p.price })), median: cl, upper: hi, lower: lo, dir: m > 0 ? 'up' : 'down', conf: q.conf, why: q.why };
      });
    }
    return best;
  }

  // ---------- Quạt và vùng thời gian Fibonacci ----------

  function fibTime(d, atr, from) {
    const last = d.n - 1;
    const Z = confirmed(d, from, (i) => Math.max(3 * atr[i], 0.04 * d.c[i]));
    if (Z.length < 3) return null;
    const LV = [0.618, 1, 1.618, 2.618];
    let best = null;
    // Chọn bộ 3 điểm mà các mốc đã qua trùng nhiều điểm xoay nhất (± 1 nến), so với số trùng do ngẫu nhiên.
    for (let s = Z.length - 3; s >= Math.max(0, Z.length - 6); s--) {
      const A = Z[s], B = Z[s + 1], C = Z[s + 2], u = B.i - A.i;
      if (u < 8 || last - C.i > 3 * u) continue;
      const past = LV.map((lv) => C.i + lv * u).filter((x) => x <= last - 2);
      const hit = past.filter((x) => Z.some((p) => p.i > C.i && Math.abs(p.i - x) <= Math.max(1, 0.05 * u))).length;
      const next = LV.map((lv) => ({ lv: lv, bars: Math.round(C.i + lv * u - last) })).filter((x) => x.bars >= 0)[0] || null;
      if (!next) continue;
      const q = confOf([[60, past.length ? hit / past.length : 0, hit + '/' + past.length + ' mốc đã qua trùng điểm xoay'], [40, past.length / 3, '']]);
      if (!best || q.conf > best.conf) best = { a: A, b: B, c: C, unit: u, hit: hit, past: past.length, next: next, conf: Math.min(55, q.conf), why: q.why };
    }
    return best;
  }

  // ---------- Hộp Darvas ----------

  // Đỉnh hộp: giá cao nhất không bị vượt trong 3 nến; đáy hộp: giá thấp nhất sau đó không bị thủng trong 3 nến. Hộp kết thúc khi đóng cửa ra ngoài.
  function darvas(d, atr, from) {
    const last = d.n - 1, out = [];
    let i = from;
    while (i < last - 6) {
      let t = i, j = i + 1;
      while (j <= last && j - t <= 3) { if (d.h[j] > d.h[t]) t = j; j++; }
      if (j - t <= 3) break;
      let b = t + 1, q = t + 2;
      while (q <= last && q - b <= 3) { if (d.h[q] > d.h[t]) break; if (d.l[q] < d.l[b]) b = q; q++; }
      if (q <= last && d.h[q] > d.h[t]) { i = q; continue; }
      if (q - b <= 3) break;
      const top = d.h[t], bot = d.l[b];
      let e = -1, dir = null;
      for (let k = q; k <= last; k++) if (d.c[k] > top) { e = k; dir = 'up'; break; } else if (d.c[k] < bot) { e = k; dir = 'down'; break; }
      const h = (top - bot) / atr[b];
      if (h >= 1 && h <= 9) out.push({ i0: t, i1: e < 0 ? last : e, hi: top, lo: bot, status: e < 0 ? 'open' : dir });
      if (e < 0) break;
      i = e;
    }
    const res = out.slice(-3);
    res.forEach((x) => {
      const len = x.i1 - x.i0, rv = x.status === 'open' ? null : relVol(d, x.i1);
      const c = confOf([[45, len / 20, 'kéo dài ' + len + ' nến'], [30, 1 - ((x.hi - x.lo) / atr[x.i1] - 2) / 6, 'hộp gọn'], [25, rv == null ? 0.4 : (rv - 0.8) / 1, x.status === 'open' ? '' : 'khối lượng phá hộp cao']]);
      x.conf = c.conf; x.why = c.why;
    });
    return res;
  }

  // ---------- Vùng tích lũy / phân phối kiểu Wyckoff ----------

  // Tìm nhịp giảm (tăng) mạnh kết thúc bằng phiên khối lượng rất lớn (SC / BC), nhịp hồi AR, rồi giá đi ngang trong vùng đó ≥ 20 nến.
  // Sau đó đánh dấu ST (thử lại khối lượng thấp hơn), Spring / UT (thủng giả), SOS / SOW (thoát vùng với khối lượng cao).
  function wyckoff(d, atr, from) {
    const last = d.n - 1;
    if (!d.v.some((v) => v > 0)) return null;
    let best = null;
    [1, -1].forEach((k) => { // 1 = tích lũy (sau giảm), −1 = phân phối (sau tăng)
      for (let i = Math.max(from + 25, last - 150); i <= last - 20; i++) {
        const rv = relVol(d, i);
        if (rv == null || rv < 1.8) continue;
        if (k > 0 ? d.l[i] > minIn(d.l, i - 25, i + 3) : d.h[i] < maxIn(d.h, i - 25, i + 3)) continue;
        const run = k > 0 ? maxIn(d.h, i - 25, i) - d.l[i] : d.h[i] - minIn(d.l, i - 25, i);
        if (run < 6 * atr[i]) continue;
        // AR: đỉnh (đáy) hồi đầu tiên trong 15 nến.
        const ar = k > 0 ? argMax(d.h, i + 1, Math.min(last, i + 15)) : argMin(d.l, i + 1, Math.min(last, i + 15));
        const lo = k > 0 ? d.l[i] : d.l[ar], hi = k > 0 ? d.h[ar] : d.h[i], w = hi - lo;
        if (w < 2.5 * atr[i] || w > 0.8 * run + 2 * atr[i]) continue;
        let e = last, exit = null, springAt = -1;
        for (let j = ar + 1; j <= last; j++) {
          if (d.c[j] > hi + 0.15 * w) { e = j; exit = 'up'; break; }
          if (d.c[j] < lo - 0.15 * w) { e = j; exit = 'down'; break; }
          if (k > 0 ? d.l[j] < lo && d.c[j] > lo : d.h[j] > hi && d.c[j] < hi) springAt = j;
        }
        if (e - i < 20 || (exit && last - e > 30)) continue;
        const marks = [{ i: i, price: k > 0 ? d.l[i] : d.h[i], label: k > 0 ? 'SC' : 'BC', pos: k > 0 ? 'below' : 'above' }, { i: ar, price: k > 0 ? d.h[ar] : d.l[ar], label: 'AR', pos: k > 0 ? 'above' : 'below' }];
        for (let j = ar + 3; j < e; j++) {
          const near = k > 0 ? d.l[j] <= lo + 0.2 * w : d.h[j] >= hi - 0.2 * w;
          if (near && d.v[j] < 0.75 * d.v[i] && (k > 0 ? d.l[j] <= minIn(d.l, j - 2, Math.min(e, j + 2)) : d.h[j] >= maxIn(d.h, j - 2, Math.min(e, j + 2)))) { marks.push({ i: j, price: k > 0 ? d.l[j] : d.h[j], label: 'ST', pos: k > 0 ? 'below' : 'above' }); break; }
        }
        if (springAt > ar + 5) marks.push({ i: springAt, price: k > 0 ? d.l[springAt] : d.h[springAt], label: k > 0 ? 'Spring' : 'UT', pos: k > 0 ? 'below' : 'above' });
        const xv = exit ? relVol(d, e) : null;
        const good = exit === (k > 0 ? 'up' : 'down');
        if (exit) marks.push({ i: e, price: exit === 'up' ? d.h[e] : d.l[e], label: good ? (k > 0 ? 'SOS' : 'SOW') : 'Phá ngược', pos: exit === 'up' ? 'above' : 'below' });
        const q = confOf([
          [25, (rv - 1.5) / 2, (k > 0 ? 'SC' : 'BC') + ' khối lượng gấp ' + vi1(rv) + ' lần TB'], [20, (run / atr[i] - 5) / 6, 'sau nhịp dài ' + Math.round(run / atr[i]) + ' ATR'],
          [15, marks.some((m) => m.label === 'ST') ? 1 : 0, 'có lần thử lại khối lượng thấp'], [20, marks.some((m) => m.label === 'Spring' || m.label === 'UT') ? 1 : 0, 'có thủng giả'],
          [20, exit && good ? (xv == null ? 0.5 : xv / 1.6) : 0, 'thoát vùng đúng hướng'],
        ]);
        const it = { kind: k > 0 ? 'accumulation' : 'distribution', i0: i, i1: e, hi: hi, lo: lo, marks: marks, exit: exit, ok: exit ? good : null, conf: Math.min(80, q.conf), why: q.why };
        if (!best || it.conf > best.conf) best = it;
      }
    });
    return best;
  }

  // ---------- Phiên khối lượng đột biến ----------

  function volumeSpikes(d, atr, look, max) {
    const last = d.n - 1, out = [];
    for (let i = Math.max(21, d.n - look); i <= last; i++) {
      const rv = relVol(d, i), r = d.h[i] - d.l[i];
      if (rv == null || rv < 2.2) continue;
      const pos = r > 0 ? (d.c[i] - d.l[i]) / r : 0.5, chg = d.c[i] - d.c[i - 1];
      const big = Math.abs(chg) >= 0.8 * atr[i];
      const name = big ? (chg > 0 ? 'Bùng nổ mua' : 'Xả mạnh') : pos >= 0.6 && d.l[i] < d.l[i - 1] ? 'Hấp thụ bán' : pos <= 0.4 && d.h[i] > d.h[i - 1] ? 'Hấp thụ mua' : 'KL đột biến';
      const dir = name === 'Bùng nổ mua' || name === 'Hấp thụ bán' ? 'up' : name === 'KL đột biến' ? 'flat' : 'down';
      const q = confOf([[60, (rv - 1.8) / 2.5, 'khối lượng gấp ' + vi1(rv) + ' lần TB 20 phiên'], [40, 1 - (last - i) / 120, 'cách ' + (last - i) + ' nến']]);
      out.push({ i: i, name: name, dir: dir, rv: rv, conf: q.conf, why: q.why });
    }
    const keep = out.slice().sort((a, b) => b.rv - a.rv).slice(0, max);
    return out.filter((x) => keep.indexOf(x) >= 0);
  }

  // ---------- Vùng hội tụ ----------

  // Gom mức giá của nhiều phương pháp độc lập; vùng rộng ≤ 0,8 ATR có từ 3 họ phương pháp trở lên là vùng hội tụ. Mỗi họ chỉ tính một phiếu.
  function confluence(d, atr, sources, max) {
    const last = d.n - 1, a = atr[last], close = d.c[last];
    const pts = [];
    sources.forEach((s) => { if (isFinite(s.price) && s.price > 0 && Math.abs(s.price - close) <= 8 * a) pts.push(s); });
    pts.sort((x, y) => x.price - y.price);
    const cand = [];
    for (let i = 0; i < pts.length; i++) {
      const fam = {};
      let j = i;
      while (j < pts.length && pts[j].price - pts[i].price <= 0.8 * a) { const f = pts[j].fam; if (!fam[f] || pts[j].w > fam[f].w) fam[f] = pts[j]; j++; }
      const keys = Object.keys(fam);
      if (keys.length < 3) continue;
      const use = keys.map((k) => fam[k]), w = use.reduce((s, x) => s + x.w, 0);
      const lo = Math.min.apply(null, use.map((x) => x.price)), hi = Math.max.apply(null, use.map((x) => x.price));
      cand.push({ lo: lo, hi: hi, w: w, use: use });
    }
    cand.sort((x, y) => y.use.length - x.use.length || y.w - x.w || (x.hi - x.lo) - (y.hi - y.lo));
    const keep = [];
    cand.forEach((c) => { if (!keep.some((k) => c.lo <= k.hi + 0.3 * a && c.hi >= k.lo - 0.3 * a)) keep.push(c); });
    const zones = keep.map((c) => {
      const mid = (c.lo + c.hi) / 2, h = Math.max((c.hi - c.lo) / 2, 0.15 * a);
      const q = confOf([[65, (c.use.length - 2) / 4, c.use.length + ' phương pháp trùng nhau'], [20, 1 - (c.hi - c.lo) / (0.8 * a), 'các mức sát nhau'], [15, 1 - Math.abs(mid - close) / (8 * a), 'gần giá hiện tại']]);
      return { lo: mid - h, hi: mid + h, kind: mid >= close ? 'resistance' : 'support', names: c.use.map((x) => x.name), n: c.use.length, conf: q.conf, why: ['trùng ' + c.use.map((x) => x.name).join(', ')] };
    });
    const dist = (z) => Math.abs((z.lo + z.hi) / 2 - close);
    const side = (k) => zones.filter((z) => z.kind === k).sort((x, y) => y.conf - x.conf).slice(0, max).sort((x, y) => dist(x) - dist(y));
    return side('support').concat(side('resistance'));
  }

  return { confirmed: confirmed, structure: structure, liquidity: liquidity, keyLevels: keyLevels, anchoredVwaps: anchoredVwaps, pitchfork: pitchfork, fibTime: fibTime, darvas: darvas,
    wyckoff: wyckoff, volumeSpikes: volumeSpikes, confluence: confluence };
};

if (typeof module !== 'undefined') module.exports = VST.chartAutoTools;
