// Tích sản (mua đều mỗi tháng) chạy lại trên giá quá khứ, hàm thuần (VST.dca). bars: nến ngày { time (giây UTC), close }. Tiền cùng đơn vị với monthly.
// Tài sản có hai giá (vàng miếng SJC): close = giá bán lại được, ask = giá phải trả lúc mua → mỗi lần mua tính theo ask, giá trị đang giữ tính theo close.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};

  function ym(t) { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  function cost1(b) { return b.ask || b.close; } // giá phải trả cho một đơn vị
  function dom(t) { return new Date(t * 1000).getUTCDate(); }

  // Chỉ số nến mua của từng tháng: phiên đầu tiên từ ngày `day` trở đi (tháng không còn phiên nào sau ngày đó thì lấy phiên cuối tháng). Tháng đang chạy chưa tới ngày mua thì bỏ.
  function buyDays(bars, day) {
    const out = [];
    let i = 0;
    while (i < bars.length) {
      const m = ym(bars[i].time);
      let j = i, pick = -1;
      while (j < bars.length && ym(bars[j].time) === m) { if (pick < 0 && dom(bars[j].time) >= day) pick = j; j++; }
      if (pick < 0 && j < bars.length) pick = j - 1;
      if (pick >= 0) out.push(pick);
      i = j;
    }
    return out;
  }

  // Lãi suất nội bộ mỗi năm của chuỗi tiền [[giây, tiền]] (nộp âm, nhận dương); null khi không giải được.
  function xirr(flows) {
    if (flows.length < 2) return null;
    const t0 = flows[0][0];
    const f = function (r) { return flows.reduce(function (s, x) { return s + x[1] / Math.pow(1 + r, (x[0] - t0) / (365.25 * 86400)); }, 0); };
    let lo = -0.99, hi = 10;
    const a = f(lo), b = f(hi);
    if (!isFinite(a) || !isFinite(b) || a * b > 0) return null;
    for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (f(m) * a > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // Các cách góp với cùng số tiền mỗi tháng (tăng stepUp mỗi 12 tháng):
  //   dca = mua hết ngay; dip = để tiền gửi lãi rate, chỉ mua khi giá thấp hơn đỉnh 250 phiên ≥ dip (mua hết số đang có); save = chỉ gửi tiết kiệm;
  //   lump = giả sử có sẵn toàn bộ số tiền từ đầu và mua một lần. o = { monthly, day, fee, rate, dip, stepUp }.
  // → { from, to, months, invested, dates, curves: { dca, dip, save, lump, invested }, sets: [{ id, value, profit, irr, minRatio }], avgCost, units, buys }
  function run(bars, o) {
    const days = buyDays(bars, o.day || 1);
    if (days.length < 2) return null;
    const fee = o.fee || 0, dayRate = Math.pow(1 + (o.rate || 0), 1 / 365.25);
    const set = {}; days.forEach(function (i, k) { set[i] = o.monthly * Math.pow(1 + (o.stepUp || 0), Math.floor(k / 12)); });
    const total = days.reduce(function (s, i) { return s + set[i]; }, 0);
    let units = 0, inv = 0, dU = 0, dCash = 0, save = 0, cost = 0;
    const lumpU = total * (1 - fee) / cost1(bars[days[0]]);
    const c = { dca: [], dip: [], save: [], lump: [], invested: [] }, dates = [], flows = [];
    let dipBuys = 0;
    const dq = []; // hàng đợi đơn điệu: đỉnh 250 phiên
    for (let i = 0; i < bars.length; i++) {
      const p = bars[i].close, ask = cost1(bars[i]);
      while (dq.length && bars[dq[dq.length - 1]].close <= p) dq.pop();
      dq.push(i);
      if (dq[0] <= i - 250) dq.shift();
      if (i < days[0]) continue;
      const g = i > days[0] ? Math.pow(dayRate, (bars[i].time - bars[i - 1].time) / 86400) : 1;
      save *= g; dCash *= g;
      const pay = set[i] || 0;
      if (pay) { units += pay * (1 - fee) / ask; cost += pay; inv += pay; dCash += pay; save += pay; flows.push([bars[i].time, -pay]); }
      if (dCash > 0 && p <= bars[dq[0]].close * (1 - (o.dip || 0.15))) { dU += dCash * (1 - fee) / ask; dCash = 0; dipBuys++; }
      dates.push(Math.floor(bars[i].time / 86400));
      c.dca.push(units * p); c.dip.push(dU * p + dCash); c.save.push(save); c.lump.push(lumpU * p); c.invested.push(inv);
    }
    const L = dates.length - 1, end = bars[bars.length - 1].time;
    const mk = function (id, lump) {
      const v = c[id][L];
      let worst = Infinity;
      for (let i = 0; i <= L; i++) worst = Math.min(worst, c[id][i] / (lump ? total : c.invested[i]));
      return { id: id, value: v, profit: v / total - 1, irr: xirr((lump ? [[bars[days[0]].time, -total]] : flows).concat([[end, v]])), minRatio: worst - 1 };
    };
    return { from: dates[0], to: dates[L], months: days.length, invested: total, dates: dates, curves: c, sets: [mk('dca'), mk('dip'), mk('save'), mk('lump', true)], avgCost: cost / units, units: units, last: bars[bars.length - 1].close, dipBuys: dipBuys, dipCash: dCash };
  }

  // Bắt đầu ở mọi tháng, góp đủ `years` năm rồi dừng: phân bố lợi suất nội bộ mỗi năm. → { n, list: [{ from (ngày), irr, profit }], worst, best, median, pLoss } | null.
  function rolling(bars, years, day, fee) {
    const days = buyDays(bars, day || 1), N = Math.round(years * 12), out = [];
    for (let s = 0; s + N < days.length; s++) {
      let u = 0;
      const flows = [];
      for (let k = 0; k < N; k++) { const b = bars[days[s + k]]; u += (1 - (fee || 0)) / cost1(b); flows.push([b.time, -1]); }
      const e = bars[days[s + N]], v = u * e.close;
      flows.push([e.time, v]);
      out.push({ from: Math.floor(bars[days[s]].time / 86400), irr: xirr(flows), profit: v / N - 1 });
    }
    if (out.length < 12) return null;
    const x = out.map(function (r) { return r.profit; }).sort(function (a, b) { return a - b; });
    return { n: out.length, list: out, worst: x[0], best: x[x.length - 1], median: x[x.length >> 1], pLoss: x.filter(function (v) { return v < 0; }).length / x.length };
  }

  // Ngày nào trong tháng mua rẻ nhất: lợi nhuận cuối kỳ của DCA cho từng ngày 1, 5, 10, 15, 20, 25.
  function bestDay(bars, o) { return [1, 5, 10, 15, 20, 25].map(function (d) { const r = run(bars, Object.assign({}, o, { day: d })); return { day: d, profit: r ? r.sets[0].profit : null }; }); }

  VST.dca = { buyDays: buyDays, xirr: xirr, run: run, rolling: rolling, bestDay: bestDay };
})(typeof window !== 'undefined' ? window : globalThis);
