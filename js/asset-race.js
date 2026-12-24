// Đua tài sản, hàm thuần (VST.assetRace): so nhiều loại tài sản từ cùng một ngày, lãi từng năm, bảng xếp hạng theo năm. bars: nến ngày { time, close }.
// Tài sản có hai giá (vàng miếng SJC): close = giá bán lại được, ask = giá phải trả lúc mua → mua theo ask, tính giá trị theo close nên chênh lệch mua bán trừ ngay từ ngày đầu.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400;
  function dayOf(b) { return Math.floor((b.time + 7 * 3600) / DAY); }
  function yearOf(d) { return new Date(d * DAY * 1000).getUTCFullYear(); }

  // Giá đóng cửa cuối cùng ở mỗi mốc ngày trong grid (mốc trước phiên đầu → null). ask = true: lấy giá phải trả lúc mua.
  function atGrid(bars, grid, ask) {
    const out = [];
    let j = -1;
    grid.forEach(function (d) { while (j + 1 < bars.length && dayOf(bars[j + 1]) <= d) j++; out.push(j >= 0 ? (ask && bars[j].ask) || bars[j].close : null); });
    return out;
  }

  // Nến cuối cùng có ngày ≤ d.
  function barAt(bars, d) { let j = 0; while (j + 1 < bars.length && dayOf(bars[j + 1]) <= d) j++; return bars[j]; }

  // Lưới 7 ngày từ from đến to (luôn có đủ hai đầu).
  function grid(from, to) { const g = []; for (let d = from; d < to; d += 7) g.push(d); g.push(to); return g; }

  // series: [{ id, bars }]; rate: lãi tiết kiệm mỗi năm (thêm dòng 'save'); from: ngày bắt đầu mong muốn (số ngày từ 1970).
  // Bắt đầu chung = ngày muộn nhất trong các phiên đầu và `from`; mã có phiên đầu muộn hơn from quá `slack` ngày thì vẫn kéo mốc chung lên (late liệt kê mã làm trễ).
  function race(series, o) {
    const ok = series.filter(function (s) { return s.bars && s.bars.length > 30; });
    if (!ok.length) return null;
    const first = ok.map(function (s) { return dayOf(s.bars[0]); }), to = Math.max.apply(null, ok.map(function (s) { return dayOf(s.bars[s.bars.length - 1]); }));
    const from = Math.max(o.from || 0, Math.max.apply(null, first));
    if (to - from < 60) return null;
    const g = grid(from, to), late = ok.filter(function (s, i) { return first[i] > (o.from || 0) + 10 && first[i] >= from - 3; }).map(function (s) { return s.id; });
    const rows = ok.map(function (s) {
      const p = atGrid(s.bars, g), e = barAt(s.bars, from), pay = e.ask || e.close, c = p.map(function (v) { return v / pay; });
      return Object.assign({ id: s.id, curve: c, pay: pay, get: p[p.length - 1] }, stats(c, g));
    });
    if (o.rate != null) { const c = g.map(function (d) { return Math.pow(1 + o.rate, (d - from) / 365.25); }); rows.push(Object.assign({ id: 'save', curve: c }, stats(c, g))); }
    return { from: from, to: to, grid: g, rows: rows, late: late };
  }
  function stats(c, g) {
    const n = c.length, yrs = (g[n - 1] - g[0]) / 365.25;
    let peak = 0, dd = 0, m = 0, q = 0;
    for (let i = 0; i < n; i++) {
      peak = Math.max(peak, c[i]); dd = Math.min(dd, c[i] / peak - 1);
      if (i) { const r = Math.log(c[i] / c[i - 1]); m += r; q += r * r; }
    }
    const k = n - 1, sd = Math.sqrt(Math.max(0, q / k - m * m / k / k) * 52);
    return { total: c[n - 1] - 1, cagr: Math.pow(c[n - 1], 1 / yrs) - 1, vol: sd, dd: dd, years: yrs };
  }

  // Lãi theo năm dương lịch: [{ year, v, part }] ; part = năm đang chạy hoặc năm đầu không đủ (phiên đầu sau 15/1).
  function yearly(bars) {
    const out = [];
    let prev = null, cur = null, y = null, open = null;
    bars.forEach(function (b) {
      const yy = yearOf(dayOf(b));
      if (yy !== y) { if (y != null) { out.push({ year: y, v: cur / (prev != null ? prev : open) - 1, part: prev == null }); prev = cur; } y = yy; open = b.close; }
      cur = b.close;
    });
    if (y != null) out.push({ year: y, v: cur / (prev != null ? prev : open) - 1, part: true });
    // Năm đầu tiên của chuỗi: đủ năm nếu phiên đầu trong nửa đầu tháng 1.
    if (out.length > 1 && bars.length) { const d = new Date(dayOf(bars[0]) * DAY * 1000); if (d.getUTCMonth() === 0 && d.getUTCDate() <= 15) out[0].part = false; }
    return out;
  }

  // Bảng xếp hạng từng năm: → [{ year, live, cells: [{ id, v }] từ cao xuống thấp }] cho n năm gần nhất. Tài sản có năm không đủ (trừ năm đang chạy) thì bỏ khỏi năm đó.
  function quilt(series, rate, n) {
    const by = {}, now = Math.max.apply(null, series.map(function (s) { return s.bars.length ? yearOf(dayOf(s.bars[s.bars.length - 1])) : 0; }));
    series.forEach(function (s) { yearly(s.bars).forEach(function (r) { if (r.part && r.year !== now) return; (by[r.year] = by[r.year] || []).push({ id: s.id, v: r.v }); }); });
    const lastDay = Math.max.apply(null, series.map(function (s) { return s.bars.length ? dayOf(s.bars[s.bars.length - 1]) : 0; }));
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).slice(-(n || 10)).map(function (y) {
      const cells = by[y].slice();
      if (rate != null) { const start = Math.floor(Date.UTC(y, 0, 1) / 1000 / DAY), frac = y === now ? Math.min(1, (lastDay - start) / 365.25) : 1; cells.push({ id: 'save', v: Math.pow(1 + rate, frac) - 1 }); }
      return { year: y, live: y === now, cells: cells.sort(function (a, b) { return b.v - a.v; }) };
    });
  }

  VST.assetRace = { race: race, yearly: yearly, quilt: quilt, atGrid: atGrid, dayOf: dayOf };
})(typeof window !== 'undefined' ? window : globalThis);
