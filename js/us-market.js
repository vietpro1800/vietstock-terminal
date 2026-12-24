// Hàm thuần cho trang Chứng khoán Mỹ (us.html) — không DOM, không mạng; chạy được trong Node (tests/us-market.test.js).
// Giờ sàn New York (có giờ mùa hè, ngày nghỉ lễ NYSE), % thay đổi theo kỳ từ nến ngày, số liệu 52 tuần / biến động / beta,
// độ rộng và danh sách nổi bật từ bảng giá toàn thị trường (UsSource.screener()).
window.VST = window.VST || {};

VST.usMarket = (function () {
  const TZ = 'America/New_York';
  // Ngày NYSE nghỉ cả ngày (giờ New York). Cập nhật mỗi năm.
  const HOLIDAYS = {
    '2025-01-01': 1, '2025-01-09': 1, '2025-01-20': 1, '2025-02-17': 1, '2025-04-18': 1, '2025-05-26': 1, '2025-06-19': 1,
    '2025-07-04': 1, '2025-09-01': 1, '2025-11-27': 1, '2025-12-25': 1,
    '2026-01-01': 1, '2026-01-19': 1, '2026-02-16': 1, '2026-04-03': 1, '2026-05-25': 1, '2026-06-19': 1, '2026-07-03': 1,
    '2026-09-07': 1, '2026-11-26': 1, '2026-12-25': 1,
    '2027-01-01': 1, '2027-01-18': 1, '2027-02-15': 1, '2027-03-26': 1, '2027-05-31': 1, '2027-06-18': 1, '2027-07-05': 1,
    '2027-09-06': 1, '2027-11-25': 1, '2027-12-24': 1,
  };
  // Phút trong ngày (giờ New York): trước giờ 4:00, mở cửa 9:30, đóng cửa 16:00, sau giờ tới 20:00.
  const PRE = 240, OPEN = 570, CLOSE = 960, POST = 1200;
  // Ngày NYSE đóng cửa sớm lúc 13:00 (sau giờ tới 17:00): thứ Sáu sau Lễ Tạ ơn, đêm Giáng sinh 24/12, 3/7 khi rơi ngày thường.
  // Cập nhật mỗi năm theo lịch NYSE.
  const EARLY = { '2025-07-03': 1, '2025-11-28': 1, '2025-12-24': 1, '2026-11-27': 1, '2026-12-24': 1, '2027-11-26': 1 };
  const EARLY_CLOSE = 780, EARLY_POST = 1020;
  const PERIODS = { w1: 5, m1: 21, m3: 63, m6: 126, y1: 252, y5: 1260 };

  let fmt = null;
  function formatter() {
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', weekday: 'short' });
    }
    return fmt;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Ngày giờ New York của mốc ms: { y, m, d, h, mi, wd (0 = CN), date 'YYYY-MM-DD', offset (phút so với UTC) }.
  function nyParts(ms) {
    const p = {};
    formatter().formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    const y = +p.year, m = +p.month, d = +p.day, h = +p.hour % 24, mi = +p.minute;
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
    const offset = Math.round((Date.UTC(y, m - 1, d, h, mi) - Math.floor(ms / 60000) * 60000) / 60000);
    return { y: y, m: m, d: d, h: h, mi: mi, wd: wd, date: y + '-' + pad(m) + '-' + pad(d), offset: offset };
  }

  // Giờ New York (ngày 'YYYY-MM-DD', phút trong ngày) → mốc ms UTC.
  function nyToMs(date, minutes) {
    const a = date.split('-').map(Number);
    const guess = Date.UTC(a[0], a[1] - 1, a[2], Math.floor(minutes / 60), minutes % 60);
    let t = guess - nyParts(guess).offset * 60000;
    t = guess - nyParts(t).offset * 60000;
    return t;
  }

  function addDays(date, n) {
    const a = date.split('-').map(Number);
    const x = new Date(Date.UTC(a[0], a[1] - 1, a[2] + n));
    return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate());
  }

  function isTradingDay(date) {
    const a = date.split('-').map(Number);
    const wd = new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay();
    return wd !== 0 && wd !== 6 && !HOLIDAYS[date];
  }

  // Trạng thái phiên: { state: 'pre' | 'open' | 'post' | 'closed', reason: 'weekend' | 'holiday' | '', nyDate, nyTime,
  //   next: { kind: 'open' | 'close' | 'postEnd', at: ms }, early: true nếu là ngày đóng cửa sớm } — mốc kế tiếp cần báo.
  function session(ms) {
    const p = nyParts(ms);
    const min = p.h * 60 + p.mi;
    const trading = isTradingDay(p.date);
    const out = { state: 'closed', reason: '', nyDate: p.date, nyTime: pad(p.h) + ':' + pad(p.mi), next: null };
    if (trading && EARLY[p.date]) out.early = true; // phiên ngắn: đóng cửa 13:00 New York
    if (trading && min >= PRE && min < OPEN) { out.state = 'pre'; out.next = { kind: 'open', at: nyToMs(p.date, OPEN) }; return out; }
    const close = EARLY[p.date] ? EARLY_CLOSE : CLOSE, post = EARLY[p.date] ? EARLY_POST : POST;
    if (trading && min >= OPEN && min < close) { out.state = 'open'; out.next = { kind: 'close', at: nyToMs(p.date, close) }; return out; }
    if (trading && min >= close && min < post) { out.state = 'post'; out.next = { kind: 'open', at: nyToMs(nextTradingDay(p.date), OPEN) }; return out; }
    if (!trading) out.reason = HOLIDAYS[p.date] ? 'holiday' : 'weekend';
    const day = trading && min < PRE ? p.date : nextTradingDay(p.date);
    out.next = { kind: 'open', at: nyToMs(day, OPEN) };
    return out;
  }

  function nextTradingDay(date) {
    let d = addDays(date, 1);
    for (let i = 0; i < 10 && !isTradingDay(d); i++) d = addDays(d, 1);
    return d;
  }

  // ---------- Nến ngày ----------

  function dayOf(t) { return new Date(t * 1000).toISOString().slice(0, 10); }

  // % thay đổi của giá (price, mặc định giá đóng cửa nến cuối) so với nến cách n phiên; null nếu thiếu dữ liệu.
  function change(bars, n, price) {
    if (!bars || bars.length < 2) return null;
    const last = bars.length - 1;
    const p = price > 0 ? price : bars[last].close;
    const i = last - n;
    if (i < 0 || !(bars[i].close > 0)) return null;
    return (p / bars[i].close - 1) * 100;
  }

  // % từ đầu năm: so với giá đóng cửa phiên cuối của năm trước.
  function ytd(bars, price) {
    if (!bars || !bars.length) return null;
    const last = bars.length - 1;
    const year = dayOf(bars[last].time).slice(0, 4);
    for (let i = last; i >= 0; i--) {
      if (dayOf(bars[i].time).slice(0, 4) < year) {
        const p = price > 0 ? price : bars[last].close;
        return bars[i].close > 0 ? (p / bars[i].close - 1) * 100 : null;
      }
    }
    return null;
  }

  // Kỳ: 'w1' | 'm1' | 'm3' | 'm6' | 'ytd' | 'y1' | 'y5'.
  function periodChange(bars, period, price) {
    if (period === 'ytd') return ytd(bars, price);
    return PERIODS[period] ? change(bars, PERIODS[period], price) : null;
  }

  // Lợi suất ngày (log) theo ngày giao dịch: { 'YYYY-MM-DD': r }.
  function returnsByDay(bars, n) {
    const out = {};
    const from = Math.max(1, bars.length - n);
    for (let i = from; i < bars.length; i++) {
      if (bars[i - 1].close > 0 && bars[i].close > 0) out[dayOf(bars[i].time)] = Math.log(bars[i].close / bars[i - 1].close);
    }
    return out;
  }

  // Beta theo lợi suất ngày cùng ngày của mã và chỉ số (n phiên gần nhất); null nếu < 30 cặp.
  function beta(bars, bench, n) {
    if (!bars || !bench) return null;
    const a = returnsByDay(bars, n || 252), b = returnsByDay(bench, (n || 252) + 10);
    const xs = [], ys = [];
    Object.keys(a).forEach(function (d) { if (b[d] != null) { ys.push(a[d]); xs.push(b[d]); } });
    if (xs.length < 30) return null;
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    let cov = 0, vx = 0;
    for (let i = 0; i < xs.length; i++) { cov += (xs[i] - mx) * (ys[i] - my); vx += (xs[i] - mx) * (xs[i] - mx); }
    return vx > 0 ? cov / vx : null;
  }

  // Biến động năm hóa (%) từ lợi suất ngày n phiên gần nhất.
  function volatility(bars, n) {
    const r = Object.values(returnsByDay(bars || [], n || 252));
    if (r.length < 20) return null;
    const m = r.reduce((s, v) => s + v, 0) / r.length;
    const v = r.reduce((s, x) => s + (x - m) * (x - m), 0) / (r.length - 1);
    return Math.sqrt(v * 252) * 100;
  }

  // Số liệu 52 tuần và thanh khoản: { hi, lo, hiTime, loTime, pos (0–1), avgVol, avgValue (USD), ytd, y1, vol, beta, rel1y }.
  function stats(bars, bench, price) {
    if (!bars || bars.length < 2) return null;
    const last = bars.length - 1;
    const p = price > 0 ? price : bars[last].close;
    const from = Math.max(0, bars.length - 252);
    let hi = -Infinity, lo = Infinity, hiTime = 0, loTime = 0;
    for (let i = from; i <= last; i++) {
      if (bars[i].high > hi) { hi = bars[i].high; hiTime = bars[i].time; }
      if (bars[i].low < lo) { lo = bars[i].low; loTime = bars[i].time; }
    }
    if (p > hi) hi = p;
    if (p < lo) lo = p;
    let vs = 0, vv = 0, k = 0;
    for (let i = Math.max(0, last - 19); i <= last; i++) { vs += bars[i].volume || 0; vv += (bars[i].volume || 0) * bars[i].close; k++; }
    const y1 = change(bars, 252, p);
    const b1 = bench && bench.length ? change(bench, 252) : null;
    return {
      hi: hi, lo: lo, hiTime: hiTime, loTime: loTime, pos: hi > lo ? (p - lo) / (hi - lo) : null,
      avgVol: k ? vs / k : null, avgValue: k ? vv / k : null,
      ytd: ytd(bars, p), m1: change(bars, 21, p), m3: change(bars, 63, p), y1: y1,
      vol: volatility(bars, 252), beta: beta(bars, bench, 252),
      rel1y: y1 != null && b1 != null ? y1 - b1 : null,
    };
  }

  // ---------- Bảng giá toàn thị trường ----------

  // Độ rộng: { total, up, down, flat, up5, down5, mcapUpPct (% vốn hóa thuộc mã tăng) }.
  function breadth(rows) {
    const out = { total: 0, up: 0, down: 0, flat: 0, up5: 0, down5: 0, mcapUpPct: null };
    let mUp = 0, mAll = 0;
    (rows || []).forEach(function (r) {
      if (r.pct == null || !isFinite(r.pct)) return;
      out.total++;
      if (r.pct > 0) out.up++; else if (r.pct < 0) out.down++; else out.flat++;
      if (r.pct >= 5) out.up5++;
      if (r.pct <= -5) out.down5++;
      if (r.mcap > 0) { mAll += r.mcap; if (r.pct > 0) mUp += r.mcap; }
    });
    out.mcapUpPct = mAll > 0 ? (mUp / mAll) * 100 : null;
    return out;
  }

  // Danh sách nổi bật. tab: 'gainers' | 'losers' | 'value' (giá × KL) | 'mcap'. opts.minMcap: lọc mã nhỏ khi xếp tăng / giảm.
  function movers(rows, tab, n, opts) {
    const minMcap = (opts && opts.minMcap) || 0;
    let list = (rows || []).filter(function (r) { return r.price > 0 && r.pct != null && isFinite(r.pct); });
    if (tab === 'gainers' || tab === 'losers') list = list.filter(function (r) { return r.price >= 1 && (r.mcap || 0) >= minMcap; });
    const key = {
      gainers: function (r) { return r.pct; },
      losers: function (r) { return -r.pct; },
      value: function (r) { return r.price * (r.vol || 0); },
      mcap: function (r) { return r.mcap || 0; },
    }[tab] || function (r) { return r.pct; };
    return list.slice().sort(function (a, b) { return key(b) - key(a); }).slice(0, n || 20);
  }

  // % thay đổi trung bình theo vốn hóa của một nhóm dòng bảng giá.
  function weightedPct(rows) {
    let s = 0, w = 0;
    (rows || []).forEach(function (r) { if (r.mcap > 0 && r.pct != null && isFinite(r.pct)) { s += r.pct * r.mcap; w += r.mcap; } });
    return w > 0 ? s / w : null;
  }

  return {
    TZ: TZ, HOLIDAYS: HOLIDAYS, EARLY: EARLY, PERIODS: PERIODS, nyParts: nyParts, nyToMs: nyToMs, isTradingDay: isTradingDay, nextTradingDay: nextTradingDay,
    session: session, change: change, ytd: ytd, periodChange: periodChange, beta: beta, volatility: volatility, stats: stats,
    breadth: breadth, movers: movers, weightedPct: weightedPct,
  };
})();

if (typeof module !== 'undefined') module.exports = VST.usMarket;
