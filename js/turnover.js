// Vòng quay vốn hóa (giá trị giao dịch khớp lệnh / vốn hóa): hàm thuần, không DOM, không mạng; chạy được trong Node.
// Dùng ở thẻ "Vòng quay vốn hóa" của trang Tổng quan (thị trường: js/overview-page.js; một mã: js/overview-symbol.js),
// vẽ bằng js/turnover-card.js, dữ liệu qua VST.TurnoverSource (js/data.js).
//
// Ngày luôn là chuỗi 'YYYY-MM-DD' (giờ VN). Tỷ lệ là số thập phân (0,0085 = 0,85%). Giá trị theo đồng.
// RANGES               → các khung: 20 phiên (cột = phiên), 1 năm (cột = tuần), 3 năm / 5 năm (cột = tháng).
// unitFactor(raw, ref) → hệ số đổi đơn vị (lũy thừa 10) để raw khớp ref (vd. GTGD chỉ số theo triệu/tỷ đồng → đồng).
// snapshotTotals(rows, shares, adjusted) → tổng GTGD + vốn hóa theo sàn của một phiên (giá cả sàn MarketSnapshotSource).
// sectorRatios(rows, shares, universe)   → tỷ lệ từng ngành ICB cấp 2 trong một phiên, cao → thấp.
// marketDaily(series, anchors)           → tỷ lệ cả thị trường theo ngày từ GTGD + điểm chỉ số 3 sàn; vốn hóa ngày D =
//   (vốn hóa / điểm chỉ số) tại các phiên mốc, nội suy tuyến tính theo thời gian, × điểm chỉ số ngày D.
// symbolDaily(rows, shares)              → tỷ lệ một mã theo ngày; vốn hóa = giá điều chỉnh × số cổ phiếu hiện tại.
// buckets(daily, rangeId)                → cột của khung: mỗi cột = TB các phiên trong tuần/tháng.
// summary(daily, bars, spike)            → phiên cuối, TB 20 phiên trước đó, gấp bao nhiêu lần, TB khung, cột đột biến.
(function (root) {
  const VST = root.VST = root.VST || {};

  const RANGES = [
    { id: '20d', label: '20 phiên', bucket: 'day', sessions: 20, days: 45 },
    { id: '1y', label: '1 năm', bucket: 'week', days: 366 },
    { id: '3y', label: '3 năm', bucket: 'month', days: 3 * 366 },
    { id: '5y', label: '5 năm', bucket: 'month', days: 5 * 366 },
  ];
  const SPIKE = 1.5; // cột cao hơn TB khung từ 1,5 lần → tô đậm
  const EXCHANGES = ['hose', 'hnx', 'upcom'];

  function range(id) { return RANGES.find((r) => r.id === id) || RANGES[0]; }

  function addDays(date, n) {
    const t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function dayNum(date) { return Date.parse(date + 'T00:00:00Z') / 86400000; }
  // Thứ Hai của tuần chứa ngày date.
  function weekStart(date) {
    const w = new Date(date + 'T00:00:00Z').getUTCDay();
    return addDays(date, -((w + 6) % 7));
  }

  // Hệ số lũy thừa 10 (1, 1e3, 1e6, 1e9…) sao cho raw × hệ số gần ref nhất (lệch vài chục % vẫn ra đúng bậc).
  function unitFactor(raw, ref) {
    if (!(raw > 0) || !(ref > 0)) return null;
    return Math.pow(10, Math.round(Math.log10(ref / raw) / 3) * 3);
  }
  // Không có số đối chiếu: chọn hệ số sao cho GTGD TB một phiên của sàn nằm trong khoảng 1 tỷ – 1 triệu tỷ đồng.
  function guessFactor(values) {
    const v = values.filter((x) => x > 0).sort((a, b) => a - b);
    if (!v.length) return 1;
    const med = v[v.length >> 1];
    for (const k of [1, 1e3, 1e6, 1e9]) if (med * k >= 1e9) return k;
    return 1e9;
  }

  // rows: { mã → { exchange, close, adClose?, value } } (giá nghìn đồng, GTGD đồng); shares: { mã → số cổ phiếu }.
  // adjusted = true: vốn hóa theo giá điều chỉnh (phiên trong quá khứ, nhân với số cổ phiếu hiện tại ≈ vốn hóa lúc đó).
  // → { hose|hnx|upcom|all: { value, cap, n } }; value = GTGD mọi mã, cap = vốn hóa các mã có số cổ phiếu (n mã).
  function snapshotTotals(rows, shares, adjusted) {
    const out = { all: { value: 0, cap: 0, n: 0 } };
    EXCHANGES.forEach((e) => { out[e] = { value: 0, cap: 0, n: 0 }; });
    Object.keys(rows || {}).forEach(function (sym) {
      const r = rows[sym];
      const t = out[r.exchange];
      if (!t) return;
      const v = +r.value || 0;
      t.value += v; out.all.value += v;
      const px = adjusted && r.adClose > 0 ? r.adClose : r.close;
      const sh = shares && +shares[sym];
      if (px > 0 && sh > 0) {
        const cap = px * 1000 * sh;
        t.cap += cap; t.n++; out.all.cap += cap; out.all.n++;
      }
    });
    return out;
  }

  // Ngành ICB cấp 2 của một mã (VST.universe) hoặc null.
  function sectorOf(symbol, universe) {
    const info = universe && universe.info && universe.info[symbol];
    return info ? info.sector : null;
  }

  // Tỷ lệ gộp từng ngành (Σ GTGD / Σ vốn hóa các mã có số cổ phiếu và giá) trong một phiên → cao → thấp.
  // minCap: bỏ ngành quá nhỏ (mặc định 1.000 tỷ đồng) để không bị một mã lẻ đẩy lên đầu.
  function sectorRatios(rows, shares, universe, minCap) {
    minCap = minCap == null ? 1e12 : minCap;
    const acc = {};
    Object.keys(rows || {}).forEach(function (sym) {
      const r = rows[sym];
      const sec = sectorOf(sym, universe);
      const sh = shares && +shares[sym];
      if (!sec || !(r.close > 0) || !(sh > 0)) return;
      const a = acc[sec] || (acc[sec] = { name: sec, value: 0, cap: 0, n: 0 });
      a.value += +r.value || 0;
      a.cap += r.close * 1000 * sh;
      a.n++;
    });
    return Object.keys(acc).map((k) => acc[k]).filter((a) => a.cap >= minCap)
      .map((a) => Object.assign(a, { ratio: a.value / a.cap }))
      .sort((a, b) => b.ratio - a.ratio);
  }

  // Hệ số (vốn hóa / điểm chỉ số) tại ngày date của một sàn: nội suy tuyến tính giữa các mốc, ngoài khoảng lấy mốc gần nhất.
  // points: [{ date, r }] đã sắp tăng dần.
  function interp(points, date) {
    if (!points.length) return null;
    if (date <= points[0].date) return points[0].r;
    const last = points[points.length - 1];
    if (date >= last.date) return last.r;
    for (let i = 1; i < points.length; i++) {
      if (date <= points[i].date) {
        const a = points[i - 1], b = points[i];
        const t = (dayNum(date) - dayNum(a.date)) / (dayNum(b.date) - dayNum(a.date));
        return a.r + (b.r - a.r) * t;
      }
    }
    return last.r;
  }

  // series: { hose|hnx|upcom: [{ date, close (điểm chỉ số), value (GTGD theo đồng) }] } (sàn lỗi thì bỏ trống).
  // anchors: [{ date, caps: { hose, hnx, upcom } }] — vốn hóa từng sàn tại các phiên mốc.
  // → [{ date, value, cap, ratio, ex: { sàn: { value, cap } } }] cũ → mới; chỉ những ngày mọi sàn có dữ liệu đều có số.
  // Sàn HNX hết cổ phiếu từ 28/12/2026 (VST.exchanges): 24, 25/12 mã HNX nghỉ (GTGD 0, vốn hóa giữ mức 23/12), từ 28/12 sàn HNX = 0
  // vì các mã đã nằm trong HOSE; mốc vốn hóa trước và sau ngày này không nội suy qua lại (HOSE tăng thêm 299 mã).
  function marketDaily(series, anchors) {
    const X = VST.exchanges || null;
    const gone = (e, d) => !!X && e === 'hnx' && d > X.LAST_DAY;
    const exs = EXCHANGES.filter((e) => series && Array.isArray(series[e]) && series[e].length);
    if (!exs.length) return [];
    const maps = {}, pts = {};
    exs.forEach(function (e) {
      maps[e] = {};
      series[e].forEach((x) => { if (x && x.date && x.close > 0) maps[e][x.date] = x; });
      pts[e] = (anchors || []).filter((a) => a && a.caps && a.caps[e] > 0 && maps[e][a.date])
        .map((a) => ({ date: a.date, r: a.caps[e] / maps[e][a.date].close }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    });
    const use = exs.filter((e) => pts[e].length);
    if (!use.length) return [];
    const dates = Object.keys(maps[use[0]]).filter((d) => use.every((e) => maps[e][d] || gone(e, d))).sort();
    const side = function (e, d) {
      if (!X) return pts[e];
      const same = pts[e].filter((p) => (p.date >= X.DAY) === (d >= X.DAY));
      return same.length ? same : pts[e];
    };
    const hnxEnd = X && maps.hnx && maps.hnx[X.LAST_DAY] && pts.hnx.length ? interp(pts.hnx, X.LAST_DAY) * maps.hnx[X.LAST_DAY].close : 0;
    return dates.map(function (d) {
      const o = { date: d, value: 0, cap: 0, ex: {} };
      use.forEach(function (e) {
        const x = maps[e][d];
        if (gone(e, d)) {
          const held = d < X.DAY ? hnxEnd : 0;
          o.ex[e] = { value: 0, cap: held };
          o.cap += held;
          return;
        }
        const cap = interp(side(e, d), d) * x.close;
        const value = +x.value || 0;
        o.ex[e] = { value: value, cap: cap };
        o.value += value; o.cap += cap;
      });
      o.ratio = o.cap > 0 ? o.value / o.cap : null;
      return o;
    }).filter((o) => o.ratio != null && o.value > 0);
  }

  // rows: [{ date, close, adClose?, value }] (giá nghìn đồng, GTGD đồng); shares: số cổ phiếu hiện tại.
  // → [{ date, value, cap, ratio }] cũ → mới (bỏ phiên không giao dịch).
  function symbolDaily(rows, shares) {
    if (!(shares > 0)) return [];
    const seen = {};
    return (rows || []).filter((r) => r && r.date && !seen[r.date] && (seen[r.date] = true))
      .map(function (r) {
        const px = r.adClose > 0 ? r.adClose : r.close;
        const cap = px > 0 ? px * 1000 * shares : 0;
        return { date: r.date, value: +r.value || 0, cap: cap, ratio: cap > 0 ? (+r.value || 0) / cap : null };
      })
      .filter((r) => r.ratio != null && r.value > 0)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  // Cột của khung rangeId: 20 phiên = 20 phiên cuối; 1 năm = tuần; 3/5 năm = tháng (TB các phiên trong cột).
  // → [{ key, from, to, n, value (TB/phiên), cap (TB), ratio (TB tỷ lệ các phiên) }]
  function buckets(daily, rangeId) {
    const rg = range(rangeId);
    if (!daily || !daily.length) return [];
    if (rg.bucket === 'day') {
      return daily.slice(-rg.sessions).map((d) => ({ key: d.date, from: d.date, to: d.date, n: 1, value: d.value, cap: d.cap, ratio: d.ratio }));
    }
    const end = daily[daily.length - 1].date;
    let cutoff = addDays(end, -rg.days);
    // Bắt đầu từ đầu tuần / đầu tháng để cột đầu không bị cụt.
    cutoff = rg.bucket === 'week' ? weekStart(addDays(cutoff, 7)) : addDays(cutoff, 31).slice(0, 8) + '01';
    const map = {}, keys = [];
    daily.forEach(function (d) {
      if (d.date < cutoff) return;
      const key = rg.bucket === 'week' ? weekStart(d.date) : d.date.slice(0, 7);
      let b = map[key];
      if (!b) { b = map[key] = { key: key, from: d.date, to: d.date, n: 0, value: 0, cap: 0, ratio: 0 }; keys.push(key); }
      b.to = d.date; b.n++; b.value += d.value; b.cap += d.cap; b.ratio += d.ratio;
    });
    return keys.map(function (k) {
      const b = map[k];
      return { key: b.key, from: b.from, to: b.to, n: b.n, value: b.value / b.n, cap: b.cap / b.n, ratio: b.ratio / b.n };
    });
  }

  function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }

  // → { last, avg20 (TB 20 phiên trước phiên cuối), mult, avg (TB các cột của khung), hot: [chỉ số cột ≥ spike × avg] } hoặc null.
  function summary(daily, bars, spike) {
    spike = spike || SPIKE;
    if (!daily || !daily.length) return null;
    const last = daily[daily.length - 1];
    const prev = daily.slice(-21, -1).map((d) => d.ratio);
    const avg20 = mean(prev);
    const avg = mean((bars || []).map((b) => b.ratio));
    const hot = [];
    (bars || []).forEach((b, i) => { if (avg > 0 && b.ratio >= spike * avg) hot.push(i); });
    return { last: last, avg20: avg20, mult: avg20 > 0 ? last.ratio / avg20 : null, avg: avg, hot: hot, spike: spike };
  }

  VST.turnover = {
    RANGES: RANGES, SPIKE: SPIKE, range: range, addDays: addDays, weekStart: weekStart,
    unitFactor: unitFactor, guessFactor: guessFactor, snapshotTotals: snapshotTotals, sectorOf: sectorOf, sectorRatios: sectorRatios,
    interp: interp, marketDaily: marketDaily, symbolDaily: symbolDaily, buckets: buckets, summary: summary,
  };
})(typeof window !== 'undefined' ? window : globalThis);
