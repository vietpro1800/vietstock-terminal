// Dòng tiền vào / ra theo ngành qua nhiều phiên (thẻ ở Tổng quan thị trường) — hàm thuần (không DOM, không mạng), chạy được trong Node.
//
// Quy ước: tiền vào = giá trị khớp lệnh của các mã tăng giá trong phiên, tiền ra = của các mã giảm giá, mã đứng giá không tính;
// ròng = vào − ra. Đây là cách ước lượng theo chiều giá (không phải lệnh mua / bán chủ động) nên có được cho mọi phiên cũ.
// Một phiên = { date: 'YYYY-MM-DD', s: { mã: [% thay đổi × 100 (số nguyên), GTGD (triệu đồng, số nguyên)] }, live }.
window.VST = window.VST || {};

(function () {
  // Giá cả sàn một phiên (MarketSnapshotSource.getDay().rows) hoặc dòng ov.boardRows → phiên gọn.
  function pack(date, rows, live) {
    const s = {};
    const list = Array.isArray(rows) ? rows : Object.keys(rows || {}).map((k) => rows[k]);
    list.forEach(function (r) {
      const px = r.price !== undefined ? r.price : r.close;
      if (!(px > 0) || !(r.ref > 0) || !(r.value > 0)) return;
      const v = Math.round(r.value / 1e6);
      if (v < 1) return;
      s[r.symbol] = [Math.round((px / r.ref - 1) * 10000), v];
    });
    return live ? { date: date, s: s, live: true } : { date: date, s: s };
  }

  function sign(p) { return p > 0 ? 1 : p < 0 ? -1 : 0; }

  // Ngành × phiên. info: { mã: { sector } }. → { dates, live, sectors: { tên: { net: [], val: [] } }, total: { net: [], val: [] } } (triệu đồng).
  function matrix(days, info) {
    const n = days.length;
    const out = { dates: days.map((d) => d.date), live: !!(n && days[n - 1].live), sectors: {}, total: { net: new Array(n).fill(0), val: new Array(n).fill(0) } };
    days.forEach(function (d, i) {
      Object.keys(d.s).forEach(function (sym) {
        const sec = info[sym] && info[sym].sector;
        if (!sec) return;
        const g = out.sectors[sec] || (out.sectors[sec] = { net: new Array(n).fill(0), val: new Array(n).fill(0) });
        const v = d.s[sym][1], x = v * sign(d.s[sym][0]);
        g.net[i] += x; g.val[i] += v;
        out.total.net[i] += x; out.total.val[i] += v;
      });
    });
    return out;
  }

  function sum(a, from, to) { let s = 0; for (let i = Math.max(0, from); i < to; i++) s += a[i]; return s; }

  // Cộng k phiên cuối cho từng ngành, xếp theo ròng giảm dần → [{ sector, net, val, ratio (−1…1), share (tỷ trọng GTGD), dShare (so với phần trước đó) }].
  function table(m, k) {
    const n = m.dates.length;
    k = Math.min(k, n);
    const tv = sum(m.total.val, n - k, n), pv = sum(m.total.val, 0, n - k);
    return Object.keys(m.sectors).map(function (sec) {
      const g = m.sectors[sec];
      const net = sum(g.net, n - k, n), val = sum(g.val, n - k, n);
      const share = tv > 0 ? val / tv : 0;
      return { sector: sec, net: net, val: val, ratio: val > 0 ? net / val : 0, share: share,
        dShare: pv > 0 ? share - sum(g.val, 0, n - k) / pv : null };
    }).filter((r) => r.val > 0).sort((a, b) => b.net - a.net);
  }

  // Mã kéo tiền vào / ra nhiều nhất của một ngành (sector null = toàn thị trường) trong k phiên cuối.
  function stocks(days, info, sector, k, top) {
    const by = {};
    days.slice(-k).forEach(function (d) {
      Object.keys(d.s).forEach(function (sym) {
        if (!info[sym] || (sector && info[sym].sector !== sector)) return;
        const o = by[sym] || (by[sym] = { symbol: sym, net: 0, val: 0, f: 1 });
        const p = d.s[sym][0], v = d.s[sym][1];
        o.net += v * sign(p); o.val += v; o.f *= 1 + p / 10000;
      });
    });
    const list = Object.keys(by).map((s) => ({ symbol: s, net: by[s].net, val: by[s].val, pct: by[s].f - 1 }));
    const inn = list.filter((x) => x.net > 0).sort((a, b) => b.net - a.net).slice(0, top || 5);
    const out = list.filter((x) => x.net < 0).sort((a, b) => a.net - b.net).slice(0, top || 5);
    return { in: inn, out: out };
  }

  // Chuỗi phiên liên tiếp cùng chiều tính từ phiên cuối (+ vào, − ra).
  function streak(a) {
    let i = a.length - 1;
    if (i < 0 || !a[i]) return 0;
    const s = sign(a[i]);
    let k = 0;
    while (i >= 0 && sign(a[i]) === s) { k++; i--; }
    return k * s;
  }

  // Ngành đảo chiều: k phiên cuối ròng vào mà k phiên trước ròng ra (hoặc ngược lại), xếp theo mức đổi.
  function turns(m, k) {
    const n = m.dates.length;
    if (n < 2 * k) return [];
    return Object.keys(m.sectors).map(function (sec) {
      const g = m.sectors[sec];
      const a = sum(g.net, n - 2 * k, n - k), b = sum(g.net, n - k, n), v = sum(g.val, n - 2 * k, n);
      return { sector: sec, prev: a, now: b, val: v };
    }).filter((x) => x.prev * x.now < 0 && Math.abs(x.now) + Math.abs(x.prev) > x.val * 0.15).sort((a, b) => Math.abs(b.now - b.prev) - Math.abs(a.now - a.prev));
  }

  // Mức màu ô nhiệt theo tỷ lệ ròng / GTGD: dùng thang --hm-* ('u1'…'u5', 'd1'…'d5', 'z', 'na').
  function bucket(net, val) {
    if (!(val > 0)) return 'na';
    const r = net / val, a = Math.abs(r);
    if (a < 0.05) return 'z';
    const l = a < 0.2 ? 1 : a < 0.4 ? 2 : a < 0.6 ? 3 : a < 0.8 ? 4 : 5;
    return (r > 0 ? 'u' : 'd') + l;
  }

  VST.sectorFlow = { pack: pack, matrix: matrix, table: table, stocks: stocks, streak: streak, turns: turns, bucket: bucket, sum: sum };
})();
