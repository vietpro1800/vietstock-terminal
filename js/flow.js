// Bản đồ dòng tiền theo ngành (heatmap.html, chế độ "Dòng tiền ngành") và thẻ xem nhanh ở Tổng quan:
// hàm thuần, không đụng DOM, không gọi mạng. Chạy được cả trong Node (để kiểm thử).
//   Trục thời gian phiên: 9:15 → 11:30, 13:00 → 14:45 (giờ VN), mỗi phút một mốc (N mốc). ATO (9:00–9:14) gộp vào mốc đầu,
//   nghỉ trưa gộp vào mốc 11:30, sau 14:45 gộp vào mốc cuối.
//   series(bars, dayKey)        — nến 1 phút của một mã → { val, vol, px } theo mốc (GTGD cộng dồn theo đồng, KL cộng dồn, giá cuối).
//   at(arr, i)                  — giá trị gần nhất ở mốc ≤ i (mốc chưa có lệnh mang giá trị trước).
//   sectorAgg(items)            — gộp theo ngành: GTGD, % thay đổi bình quân theo GTGD, số mã tăng/giảm, khối ngoại mua/bán/ròng.
//   flowWindow(a, b)            — tiền vào từng ngành giữa hai mốc (GTGD mốc sau − mốc trước), xếp giảm dần.
//   record / recAt              — ghi khối ngoại theo ngành từng phút khi trang đang mở (để phát lại).
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN_OFFSET = 7 * 3600;
  // Các đoạn khớp lệnh liên tục + ATC trên trục thời gian (phút trong ngày, giờ VN, tính cả 2 đầu).
  const SEGMENTS = [[9 * 60 + 15, 11 * 60 + 30], [13 * 60, 14 * 60 + 45]];
  const N = SEGMENTS.reduce((t, s) => t + s[1] - s[0] + 1, 0); // 136 + 106 = 242 mốc

  function dayKey(t) { return Math.floor((t + VN_OFFSET) / 86400); }
  function minuteOfDay(t) { return Math.floor((((t + VN_OFFSET) % 86400) + 86400) % 86400 / 60); }

  // Phút trong ngày → mốc trên trục (0 … N−1).
  function indexOfMinute(m) {
    let base = 0;
    for (let k = 0; k < SEGMENTS.length; k++) {
      const s = SEGMENTS[k];
      if (m < s[0]) return Math.max(0, base - 1);
      if (m <= s[1]) return base + m - s[0];
      base += s[1] - s[0] + 1;
    }
    return N - 1;
  }
  function indexOfTime(t) { return indexOfMinute(minuteOfDay(t)); }

  // Mốc → phút trong ngày.
  function minuteOfIndex(i) {
    i = Math.max(0, Math.min(N - 1, Math.floor(i)));
    for (const s of SEGMENTS) {
      const len = s[1] - s[0] + 1;
      if (i < len) return s[0] + i;
      i -= len;
    }
    return SEGMENTS[SEGMENTS.length - 1][1];
  }

  function label(i) {
    const m = minuteOfIndex(i);
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  function blank() { const a = new Float64Array(N); a.fill(NaN); return a; }

  // bars: nến 1 phút [{ time, close, volume }] (giá nghìn đồng, KL cổ phiếu). Chỉ lấy nến của ngày `day` (dayKey).
  // GTGD mỗi nến ước bằng KL × giá đóng cửa của nến (× 1.000 → đồng). Trả về null nếu không có nến nào trong ngày.
  function series(bars, day) {
    const val = blank(), vol = blank(), px = blank();
    let cv = 0, cq = 0, any = false;
    (bars || []).forEach(function (b) {
      if (!b || !(b.close > 0) || (day != null && dayKey(b.time) !== day)) return;
      const i = indexOfTime(b.time);
      const q = b.volume > 0 ? b.volume : 0;
      cv += q * b.close * 1000;
      cq += q;
      val[i] = cv; vol[i] = cq; px[i] = b.close;
      any = true;
    });
    return any ? { val: val, vol: vol, px: px } : null;
  }

  // Giá trị gần nhất ở mốc ≤ i (NaN nếu trước đó chưa có).
  function at(arr, i) {
    if (!arr) return NaN;
    for (let k = Math.min(i, arr.length - 1); k >= 0; k--) if (!isNaN(arr[k])) return arr[k];
    return NaN;
  }

  // Mốc cuối có số liệu (−1 nếu chưa có).
  function lastIndex(arr) {
    if (!arr) return -1;
    for (let k = arr.length - 1; k >= 0; k--) if (!isNaN(arr[k])) return k;
    return -1;
  }

  // Nhân cả chuỗi GTGD với k (khớp tổng cuối phiên với GTGD chốt của nguồn ngày).
  function scale(s, k) {
    if (!s || !(k > 0) || !isFinite(k)) return s;
    for (let i = 0; i < N; i++) if (!isNaN(s.val[i])) s.val[i] *= k;
    return s;
  }

  // Ghi một tin giá realtime vào chuỗi của mã ở mốc i. base: chuỗi nến phút (để nối GTGD), totalVol: KL cộng dồn cả phiên.
  // GTGD = GTGD nến phút đến mốc cuối của nến + phần KL tăng thêm × giá khớp; chưa có nến phút thì KL × giá.
  function push(s, i, price, totalVol) {
    if (!s || !(price > 0) || i < 0 || i >= N) return s;
    const j = lastIndex(s.vol);
    if (j > i) return s; // tin cũ hơn số liệu đã có
    const pv = j >= 0 ? s.val[j] : 0, pq = j >= 0 ? s.vol[j] : 0;
    let v = pv, q = pq;
    if (totalVol > 0 && totalVol > pq) {
      v = j >= 0 ? pv + (totalVol - pq) * price * 1000 : totalVol * price * 1000;
      q = totalVol;
    }
    s.val[i] = v; s.vol[i] = q; s.px[i] = price;
    return s;
  }

  // items: [{ sector, value (đồng), pct (null = chưa khớp), fBuy, fSell (đồng, có thể thiếu) }].
  // Trả về [{ sector, n, traded, up, down, flat, value, pct, fBuy, fSell, net, hasForeign }] xếp theo GTGD giảm dần.
  // pct ngành = trung bình % thay đổi của các mã, trọng số = GTGD của mã (cùng cách đo với diện tích ô).
  function sectorAgg(items) {
    const by = new Map();
    (items || []).forEach(function (it) {
      if (!it || !it.sector) return;
      let g = by.get(it.sector);
      if (!g) {
        g = { sector: it.sector, n: 0, traded: 0, up: 0, down: 0, flat: 0, value: 0, pct: null, fBuy: 0, fSell: 0, net: 0,
          hasForeign: false, w: 0, sum: 0, eq: 0, eqn: 0 };
        by.set(it.sector, g);
      }
      g.n++;
      const v = it.value > 0 ? it.value : 0;
      g.value += v;
      if (it.fBuy != null || it.fSell != null) {
        g.hasForeign = true;
        g.fBuy += +it.fBuy || 0;
        g.fSell += +it.fSell || 0;
      }
      if (it.pct == null || !isFinite(it.pct)) return;
      g.traded++;
      if (it.pct >= 0.005) g.up++; else if (it.pct <= -0.005) g.down++; else g.flat++;
      if (v > 0) { g.w += v; g.sum += it.pct * v; }
      g.eq += it.pct; g.eqn++;
    });
    const out = [];
    by.forEach(function (g) {
      const pct = g.w > 0 ? g.sum / g.w : g.eqn ? g.eq / g.eqn : null;
      out.push({ sector: g.sector, n: g.n, traded: g.traded, up: g.up, down: g.down, flat: g.flat, value: g.value, pct: pct,
        fBuy: g.fBuy, fSell: g.fSell, net: g.fBuy - g.fSell, hasForeign: g.hasForeign });
    });
    out.sort((a, b) => b.value - a.value);
    return out;
  }

  // Tiền vào từng ngành giữa hai lần chụp (mảng sectorAgg): [{ sector, value (GTGD tăng thêm), share (% tổng), pct }]
  // xếp giảm dần; bỏ ngành không tăng.
  function flowWindow(before, after) {
    const prev = new Map((before || []).map((g) => [g.sector, g.value]));
    const rows = (after || []).map(function (g) {
      return { sector: g.sector, value: Math.max(0, g.value - (prev.get(g.sector) || 0)), pct: g.pct };
    }).filter((r) => r.value > 0);
    const total = rows.reduce((t, r) => t + r.value, 0);
    rows.forEach(function (r) { r.share = total > 0 ? (r.value / total) * 100 : 0; });
    rows.sort((a, b) => b.value - a.value);
    return rows;
  }

  // Bản ghi khối ngoại theo ngành từng phút (lưu localStorage theo ngày): { day, at: { mốc: { ngành: [mua, bán] } } }.
  // record(rec, day, i, agg): ghi (ngày khác thì bắt đầu bản mới); số tròn tới triệu đồng để gọn.
  function record(rec, day, i, agg) {
    if (!rec || rec.day !== day) rec = { day: day, at: {} };
    const snap = {};
    (agg || []).forEach(function (g) {
      if (g.hasForeign) snap[g.sector] = [Math.round(g.fBuy / 1e6), Math.round(g.fSell / 1e6)];
    });
    if (Object.keys(snap).length) rec.at[i] = snap;
    return rec;
  }

  // Bản ghi gần nhất ở mốc ≤ i → { i, data: { ngành: { fBuy, fSell, net } } } (đồng) hoặc null.
  function recAt(rec, i) {
    if (!rec || !rec.at) return null;
    let best = -1;
    Object.keys(rec.at).forEach(function (k) { const n = +k; if (n <= i && n > best) best = n; });
    if (best < 0) return null;
    const data = {};
    const s = rec.at[best];
    Object.keys(s).forEach(function (sec) {
      const b = s[sec][0] * 1e6, se = s[sec][1] * 1e6;
      data[sec] = { fBuy: b, fSell: se, net: b - se };
    });
    return { i: best, data: data };
  }

  // Mốc đầu tiên có bản ghi (−1 nếu chưa có).
  function recFirst(rec) {
    if (!rec || !rec.at) return -1;
    const ks = Object.keys(rec.at).map(Number);
    return ks.length ? Math.min.apply(null, ks) : -1;
  }

  // Mức màu cho % ngành (dùng chung bảng màu --hm-* của bản đồ nhiệt): 'z', 'u1'…'u5', 'd1'…'d5'.
  function bucket(pct, steps) {
    if (pct == null || !isFinite(pct)) return 'na';
    const a = Math.abs(pct);
    if (a < 0.005) return 'z';
    let lv = 1;
    for (const s of steps || [0.5, 1, 2, 3]) if (a >= s) lv++;
    return (pct > 0 ? 'u' : 'd') + Math.min(lv, (steps || [0, 0, 0, 0]).length + 1);
  }

  VST.flow = {
    N: N,
    SEGMENTS: SEGMENTS,
    dayKey: dayKey,
    minuteOfDay: minuteOfDay,
    indexOfMinute: indexOfMinute,
    indexOfTime: indexOfTime,
    minuteOfIndex: minuteOfIndex,
    label: label,
    series: series,
    empty: function () { return { val: blank(), vol: blank(), px: blank() }; },
    at: at,
    lastIndex: lastIndex,
    scale: scale,
    push: push,
    sectorAgg: sectorAgg,
    flowWindow: flowWindow,
    record: record,
    recAt: recAt,
    recFirst: recFirst,
    bucket: bucket,
  };
})(typeof window !== 'undefined' ? window : globalThis);
