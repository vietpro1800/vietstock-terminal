// Nhịp thị trường kiểu O'Neil (ngày phân phối, ngày bùng nổ theo đà) cho VN-Index — hàm thuần, chạy được trong Node. Trạng thái phiên i chỉ dùng nến đến phiên i.
//   Ngày phân phối: đóng cửa giảm ≥ 0,2% với khối lượng cao hơn phiên trước. Hết hiệu lực sau 25 phiên, hoặc khi chỉ số đóng cửa cao hơn 5% so với ngày đó.
//   Điều chỉnh → nhịp hồi: ngày 1 = phiên tăng đầu tiên sau đáy; thủng đáy thì đếm lại. Ngày bùng nổ theo đà: từ ngày thứ 4 của nhịp hồi, tăng ≥ 1,2% với khối lượng cao hơn phiên trước → Xu hướng tăng.
//   Xu hướng tăng → Chịu áp lực khi có ≥ 5 ngày phân phối, hoặc xuống dưới MA50 trên 1% sau khi đã vượt lên; trở lại khi còn ≤ 3 ngày phân phối và trên MA50.
//   → Điều chỉnh khi: thủng đáy của nhịp hồi trước, hoặc giảm ≥ 10% từ đỉnh từ khi xác nhận, hoặc ≥ 6 ngày phân phối và dưới MA50.
// run(bars) → { days: [{ time, close, vol, state: 'up' | 'press' | 'corr', dist, dd, ftd, rally }], events } ; stats(res, từ), advice(state).
window.VST = window.VST || {};

(function () {
  const P = { drop: 0.002, life: 25, gain: 0.05, ftd: 0.012, day: 4, press: 5, back: 3, corr: 6, fall: 0.1 };
  const STATE = { up: 'Xu hướng tăng xác nhận', press: 'Xu hướng tăng chịu áp lực', corr: 'Thị trường điều chỉnh' };
  const ADVICE = { up: 'Có thể giải ngân từng phần vào mã dẫn dắt, giữ mã khỏe hơn thị trường.', press: 'Hạn chế mua mới, chốt bớt mã yếu và siết mức cắt lỗ.', corr: 'Ưu tiên giữ tiền, lập danh sách mã khỏe và chờ ngày bùng nổ theo đà.' };

  function run(bars, o) {
    const c = Object.assign({}, P, o || {}), days = [], events = [];
    let state = 'corr', live = [], low = Infinity, start = -1, floor = 0, peak = 0, sum = 0, seen = false;
    bars = (bars || []).filter((b) => b.close > 0);
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], p = bars[i - 1];
      sum += b.close - (i >= 50 ? bars[i - 50].close : 0);
      const ma50 = i >= 49 ? sum / 50 : null;
      const chg = p ? b.close / p.close - 1 : 0, more = p && b.volume > 0 && p.volume > 0 && b.volume > p.volume;
      const dd = !!(more && chg <= -c.drop);
      live = live.filter((k) => i - k < c.life && b.close < bars[k].close * (1 + c.gain));
      if (dd) live.push(i);
      let ftd = false, why = '';
      const before = state;
      if (state === 'corr') {
        if (b.low < low) { low = b.low; start = -1; } // đáy mới: chờ nhịp hồi mới
        if (start < 0 && chg > 0) start = i;
        if (start >= 0 && i - start + 1 >= c.day && chg >= c.ftd && more) {
          ftd = true; state = 'up'; floor = low; peak = b.close; live = []; seen = false;
          why = 'Ngày bùng nổ theo đà, ngày ' + (i - start + 1) + ' của nhịp hồi';
        }
      } else {
        peak = Math.max(peak, b.close);
        if (ma50 != null && b.close > ma50) seen = true;
        const under = seen && ma50 != null && b.close < ma50 * 0.99; // vừa xác nhận từ vùng thấp thì chưa xét MA50
        if (b.close < floor) why = 'Thủng đáy của nhịp hồi trước';
        else if (b.close < peak * (1 - c.fall)) why = 'Giảm quá 10% từ đỉnh';
        else if (live.length >= c.corr && under) why = live.length + ' ngày phân phối và dưới MA50';
        if (why) { state = 'corr'; low = b.low; start = -1; } else if (live.length >= c.press || under) {
          if (state === 'up') { state = 'press'; why = live.length >= c.press ? live.length + ' ngày phân phối trong 25 phiên' : 'Đóng cửa dưới MA50'; }
        } else if (state === 'press' && live.length <= c.back) { state = 'up'; why = 'Áp lực bán giảm, chỉ số trên MA50'; }
      }
      if (state !== before) events.push({ i: i, time: b.time, close: b.close, from: before, to: state, why: why, ftd: ftd });
      days.push({ time: b.time, close: b.close, chg: chg, vol: b.volume || 0, state: state, dist: live.length, dd: dd, active: null, ftd: ftd, rally: state === 'corr' && start >= 0 ? i - start + 1 : 0, ma50: ma50 });
    }
    live.forEach((k) => { days[k].active = true; });
    return { days: days, events: events };
  }

  // Lợi suất 20 phiên sau từng trạng thái, và so sánh nắm giữ theo trạng thái (tăng 100%, áp lực 50%, điều chỉnh 0% cổ phiếu, áp từ phiên sau) với mua và giữ.
  function stats(res, from) {
    const d = res.days, s0 = Math.max(50, from || 0);
    if (d.length < s0 + 60) return null;
    const by = {};
    ['up', 'press', 'corr'].forEach((k) => { by[k] = { n: 0, m: 0, sum: 0, win: 0 }; });
    let a = 1, b = 1, pa = 1, pb = 1, da = 0, db = 0;
    const W = { up: 1, press: 0.5, corr: 0 };
    for (let i = s0; i < d.length; i++) {
      const g = by[d[i].state];
      g.n++;
      if (i + 20 < d.length) { const r = d[i + 20].close / d[i].close - 1; g.m++; g.sum += r; if (r > 0) g.win++; }
      if (i > s0) {
        a *= 1 + d[i].chg * W[d[i - 1].state]; b *= 1 + d[i].chg;
        pa = Math.max(pa, a); pb = Math.max(pb, b);
        da = Math.min(da, a / pa - 1); db = Math.min(db, b / pb - 1);
      }
    }
    const f = (g) => ({ n: g.n, avg: g.m ? g.sum / g.m : null, win: g.m ? g.win / g.m : null });
    return { from: d[s0].time, up: f(by.up), press: f(by.press), corr: f(by.corr), timed: { ret: a - 1, dd: da }, hold: { ret: b - 1, dd: db } };
  }

  VST.marketTiming = { run: run, stats: stats, STATE: STATE, ADVICE: ADVICE, PARAMS: P };
})();
