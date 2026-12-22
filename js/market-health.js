// Nhiệt kế thị trường 0–100 (Tổng quan) — hàm thuần, chạy được trong Node. Gộp 5 phần của các thẻ khác thành một điểm và mức tỷ trọng cổ phiếu tham khảo:
//   trend  25%  Xu hướng VN-Index: trên MA20 (20), MA50 (25), MA200 (25), MA20 trên MA50 (15), MA50 trên MA200 (15).
//   timing 25%  Nhịp thị trường (VST.marketTiming): tăng xác nhận 100 − 8 × số ngày phân phối; chịu áp lực 50 − 5 × (số ngày phân phối − 3); điều chỉnh 10, từ ngày 4 của nhịp hồi 25.
//   breadth 20% % mã 3 sàn nằm trên MA50.
//   push   15%  Đà độ rộng: trung bình của dao động McClellan (−100 → 0, +100 → 100) và tỷ lệ mã tăng TB 10 phiên (35% → 0, 65% → 100).
//   highs  15%  Đỉnh trừ đáy 52 tuần / tổng, dưới 10 mã thì coi là cân bằng.
// Phần thiếu số liệu thì chia lại trọng số (cần ≥ 3 phần). Điểm phiên i chỉ dùng số liệu đến phiên i.
// build({ index: nến VN-Index, series: VST.breadthAdv.series(cnt, 'all', { hl: 250 }), timing: VST.marketTiming.run(...) }) → { days: [{ date, close, score, parts }], last, prev, zone, check } | null
window.VST = window.VST || {};

(function () {
  const PARTS = [['trend', 'Xu hướng VN-Index', 0.25], ['timing', 'Nhịp thị trường', 0.25], ['breadth', 'Độ rộng', 0.2], ['push', 'Đà độ rộng', 0.15], ['highs', 'Đỉnh và đáy mới', 0.15]];
  const ZONES = [[70, 'hot', 'Khỏe', '70% đến 100%', 'Ưu tiên nắm giữ và mua mã dẫn dắt ở nhịp chỉnh.'], [50, 'warm', 'Khá', '40% đến 70%', 'Giải ngân chọn lọc, giữ mã khỏe hơn chỉ số.'],
    [30, 'cool', 'Yếu', '20% đến 40%', 'Giảm mua mới, siết cắt lỗ, giữ thêm tiền mặt.'], [0, 'cold', 'Rất yếu', '0% đến 20%', 'Ưu tiên giữ tiền, chờ thị trường cân bằng lại.']];
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const key = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });

  function zone(v) { const z = ZONES.find((x) => v >= x[0]); return { id: z[1], label: z[2], alloc: z[3], advice: z[4] }; }

  function build(o) {
    const bars = (o.index || []).filter((b) => b.close > 0), S = o.series;
    if (bars.length < 60 || !S || !S.dates.length) return null;
    const pre = [0];
    bars.forEach((b, i) => pre.push(pre[i] + b.close));
    const sma = (i, k) => (i >= k - 1 ? (pre[i + 1] - pre[i + 1 - k]) / k : null);
    const at = {}, tm = {};
    bars.forEach((b, i) => { at[key(b.time)] = i; });
    ((o.timing && o.timing.days) || []).forEach((d) => { tm[key(d.time)] = d; });
    const days = [];
    let lastT = null; // phiên đang diễn ra chưa có nhịp thị trường → giữ trạng thái phiên trước
    S.dates.forEach(function (date, j) {
      const i = at[date];
      if (i == null) return;
      const p = {}, c = bars[i].close, a = sma(i, 20), b = sma(i, 50), l = sma(i, 200), t = tm[date] || lastT;
      lastT = t;
      if (b != null) {
        let s = (c > a ? 20 : 0) + (c > b ? 25 : 0) + (a > b ? 15 : 0);
        if (l != null) s += (c > l ? 25 : 0) + (b > l ? 15 : 0); else s = s / 60 * 100;
        p.trend = s;
      }
      if (t) p.timing = t.state === 'up' ? clamp(100 - 8 * t.dist) : t.state === 'press' ? clamp(50 - 5 * Math.max(0, t.dist - 3)) : t.rally >= 4 ? 25 : 10;
      if (S.ma[50][j] != null) p.breadth = S.ma[50][j];
      const q = [];
      if (S.mcc[j] != null) q.push(clamp(50 + S.mcc[j] / 2));
      if (S.thrust[j] != null) q.push(clamp((S.thrust[j] - 35) / 30 * 100));
      if (q.length) p.push = q.reduce((x, y) => x + y, 0) / q.length;
      if (S.hi[j] != null) { const n = S.hi[j] + S.lo[j]; p.highs = n < 10 ? 50 : 50 + (S.hi[j] - S.lo[j]) / n * 50; }
      let w = 0, s = 0, n = 0;
      PARTS.forEach((x) => { if (p[x[0]] != null) { w += x[2]; s += x[2] * p[x[0]]; n++; } });
      if (n < 3) return;
      days.push({ date: date, close: c, score: Math.round(s / w), parts: p, raw: { above: [c > a, b != null && c > b, l != null ? c > l : null], timing: t || null, ma50: S.ma[50][j], mcc: S.mcc[j], thrust: S.thrust[j], hi: S.hi[j], lo: S.lo[j] } });
    });
    if (!days.length) return null;
    const last = days[days.length - 1];
    return { days: days, last: last, prev: days[days.length - 6] || null, zone: zone(last.score), check: check(days) };
  }

  // Lợi suất VN-Index 10 phiên sau các phiên điểm ≥ 60 và < 40 trong chính lịch sử đang có (ngắn, chỉ để tham khảo).
  function check(days) {
    const f = (ok) => { const r = []; for (let i = 0; i + 10 < days.length; i++) if (ok(days[i].score)) r.push(days[i + 10].close / days[i].close - 1); return r.length >= 15 ? { n: r.length, avg: r.reduce((a, b) => a + b, 0) / r.length } : null; };
    return { n: days.length, high: f((s) => s >= 60), low: f((s) => s < 40) };
  }

  // Câu giải thích ngắn từng phần của một phiên.
  function describe(id, d) {
    const r = d.raw;
    if (id === 'trend') { const n = ['MA20', 'MA50', 'MA200'], on = n.filter((x, i) => r.above[i]), un = n.filter((x, i) => r.above[i] === false); return !un.length ? 'Trên ' + on.join(', ') : !on.length ? 'Dưới ' + un.join(', ') : 'Trên ' + on.join(', ') + ', dưới ' + un.join(', '); }
    if (id === 'timing') return r.timing ? VST.marketTiming.STATE[r.timing.state] + ', ' + r.timing.dist + ' ngày phân phối' : 'Chưa có số liệu';
    if (id === 'breadth') return nf(r.ma50) + '% số mã trên MA50';
    if (id === 'push') return (r.mcc != null ? 'McClellan ' + (r.mcc > 0 ? '+' : r.mcc < 0 ? '−' : '') + nf(Math.abs(r.mcc)) + ', ' : '') + (r.thrust != null ? nf(r.thrust) + '% mã tăng TB 10 phiên' : '');
    return r.hi != null ? nf(r.hi) + ' mã lập đỉnh, ' + nf(r.lo) + ' mã lập đáy 52 tuần' : 'Chưa có số liệu';
  }

  VST.marketHealth = { build: build, zone: zone, describe: describe, PARTS: PARTS };
})();
