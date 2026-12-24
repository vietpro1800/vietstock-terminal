// Trang Forex & Vàng: hàm thuần, không đụng DOM, không gọi mạng. Chạy được cả trong Node (kiểm thử: node tests/forex.test.js).
// Lấy dữ liệu: VST.FxSource trong data.js (Coinbase, Frankfurter/ECB, Binance PAXG, PNJ).
// Quy ước tỷ giá: bảng "theo USD" r = { EUR: 0,95, JPY: 150, XAU: 0,0004, … } nghĩa là 1 USD = r[CCY] đơn vị CCY (r.USD = 1).
// Cặp 'EURUSD' = giá 1 EUR tính bằng USD = r.USD / r.EUR; 'XAUUSD' = giá 1 ounce vàng = 1 / r.XAU.
//   rate, decimals, pip, label — cặp tiền.
//   seriesFromEcb, parseCoinbase, parseKlines, parseTicker, withGold — đọc dữ liệu.
//   changes, snapshot, strength, matrix, correlation, pearson — tính toán.
//   sessions, utcOffset, marketOpen — phiên giao dịch (giờ VN).
//   positionSize, convert, goldVnd, parseVnGold, vnGoldRows, carry — công cụ.
(function (root) {
  const VST = root.VST = root.VST || {};
  const DAY = 86400000;
  const HOUR = 3600000;
  const VN_OFFSET = 7 * HOUR;
  const OZ_GRAM = 31.1034768;
  const LUONG_GRAM = 37.5;

  // ---------- Đồng tiền và cặp ----------
  const MAJORS = ['USD', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD'];
  const NAMES = {
    USD: 'Đô la Mỹ', EUR: 'Euro', JPY: 'Yên Nhật', GBP: 'Bảng Anh', CHF: 'Franc Thụy Sĩ', AUD: 'Đô la Úc', CAD: 'Đô la Canada',
    NZD: 'Đô la New Zealand', CNY: 'Nhân dân tệ', HKD: 'Đô la Hồng Kông', SGD: 'Đô la Singapore', KRW: 'Won Hàn Quốc',
    THB: 'Baht Thái', INR: 'Rupee Ấn Độ', IDR: 'Rupiah Indonesia', MYR: 'Ringgit Malaysia', PHP: 'Peso Philippines',
    MXN: 'Peso Mexico', TRY: 'Lira Thổ Nhĩ Kỳ', ZAR: 'Rand Nam Phi', BRL: 'Real Brazil', SEK: 'Krona Thụy Điển',
    NOK: 'Krone Na Uy', DKK: 'Krone Đan Mạch', PLN: 'Zloty Ba Lan', VND: 'Đồng Việt Nam', XAU: 'Vàng (ounce)',
  };
  const GROUPS = [
    { id: 'major', name: 'Chính', pairs: ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD'] },
    { id: 'cross', name: 'Chéo', pairs: ['EURGBP', 'EURJPY', 'GBPJPY', 'EURCHF', 'AUDJPY', 'EURAUD', 'CADJPY', 'CHFJPY', 'GBPCHF', 'AUDNZD', 'EURCAD'] },
    { id: 'em', name: 'Châu Á & mới nổi', pairs: ['USDCNY', 'USDHKD', 'USDSGD', 'USDKRW', 'USDTHB', 'USDINR', 'USDIDR', 'USDMYR', 'USDPHP',
      'USDMXN', 'USDTRY', 'USDZAR', 'USDBRL'] },
    { id: 'nordic', name: 'Bắc Âu', pairs: ['USDSEK', 'USDNOK', 'USDDKK', 'USDPLN'] },
  ];
  const PAIRS = [];
  GROUPS.forEach(function (g) { g.pairs.forEach(function (p) { PAIRS.push(p); }); });
  // Mọi đồng tiền cần lấy tỷ giá (USD là gốc).
  const CURRENCIES = (function () {
    const s = {};
    PAIRS.forEach(function (p) { s[p.slice(0, 3)] = 1; s[p.slice(3, 6)] = 1; });
    return Object.keys(s);
  })();

  function parts(pair) {
    const p = String(pair || '').toUpperCase().replace(/[^A-Z]/g, '');
    return p.length === 6 ? { base: p.slice(0, 3), quote: p.slice(3) } : null;
  }

  function label(pair) { const x = parts(pair); return x ? x.base + '/' + x.quote : String(pair || ''); }

  // Giá cặp từ bảng theo USD. Thiếu đồng nào → null.
  function rate(pair, r) {
    const x = parts(pair);
    if (!x || !r) return null;
    const b = x.base === 'USD' ? 1 : r[x.base], q = x.quote === 'USD' ? 1 : r[x.quote];
    if (!(b > 0) || !(q > 0)) return null;
    return q / b;
  }

  // Số chữ số thập phân khi hiển thị giá (theo thói quen bảng giá ngoại hối).
  const DEC3 = ['JPY', 'INR', 'THB', 'PHP'];
  const DEC2 = ['KRW', 'HUF'];
  const DEC0 = ['IDR', 'VND'];
  const DEC4 = ['CNY', 'HKD', 'SGD', 'MYR', 'MXN', 'TRY', 'ZAR', 'BRL', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK'];
  function decimals(pair) {
    const x = parts(pair);
    if (!x) return 4;
    if (x.base === 'XAU') return 2;
    if (DEC0.indexOf(x.quote) >= 0) return 0;
    if (DEC2.indexOf(x.quote) >= 0) return 2;
    if (DEC3.indexOf(x.quote) >= 0) return 3;
    if (DEC4.indexOf(x.quote) >= 0) return 4;
    return 5;
  }

  // Giá trị 1 pip: cặp yên (và đồng giá nhỏ tương tự) 0,01; vàng 0,1 USD; rupiah/đồng 1; còn lại 0,0001.
  function pip(pair) {
    const x = parts(pair);
    if (!x) return 0.0001;
    if (x.base === 'XAU') return 0.1;
    if (DEC0.indexOf(x.quote) >= 0) return 1;
    if (x.quote === 'JPY' || DEC2.indexOf(x.quote) >= 0 || DEC3.indexOf(x.quote) >= 0) return 0.01;
    return 0.0001;
  }

  // ---------- Đọc dữ liệu ----------

  function num(v) {
    const n = typeof v === 'string' ? parseFloat(v) : v;
    return typeof n === 'number' && isFinite(n) ? n : null;
  }

  // Đổi một bảng tỷ giá theo gốc bất kỳ sang gốc USD (r.USD = 1).
  function rebase(rates, base) {
    const out = {};
    const b = String(base || 'USD').toUpperCase();
    const src = {};
    Object.keys(rates || {}).forEach(function (k) { const v = num(rates[k]); if (v > 0) src[k.toUpperCase()] = v; });
    src[b] = 1;
    const usd = src.USD;
    if (!(usd > 0)) return null;
    Object.keys(src).forEach(function (k) { out[k] = src[k] / usd; });
    out.USD = 1;
    return out;
  }

  // Frankfurter (ECB): chuỗi thời gian { base, rates: { 'YYYY-MM-DD': { EUR: … } } } hoặc bản mới nhất { base, date, rates: { EUR: … } }
  // → { dates: ['YYYY-MM-DD', …] tăng dần, rates: { CCY: [số | null, …] } } theo gốc USD.
  function seriesFromEcb(json) {
    const out = { dates: [], rates: {} };
    if (!json || !json.rates || typeof json.rates !== 'object') return out;
    const base = json.base || 'USD';
    let days;
    if (json.date && Object.keys(json.rates).some(function (k) { return typeof json.rates[k] === 'number'; })) {
      days = {}; days[json.date] = json.rates;
    } else days = json.rates;
    const keys = Object.keys(days).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort();
    const rows = [];
    const ccys = {};
    keys.forEach(function (d) {
      const r = rebase(days[d], base);
      if (!r) return;
      rows.push([d, r]);
      Object.keys(r).forEach(function (c) { ccys[c] = 1; });
    });
    out.dates = rows.map(function (x) { return x[0]; });
    Object.keys(ccys).forEach(function (c) {
      out.rates[c] = rows.map(function (x) { return x[1][c] > 0 ? x[1][c] : null; });
    });
    return out;
  }

  // Bảng tỷ giá theo USD tại vị trí i của chuỗi.
  function ratesAt(series, i) {
    const r = { USD: 1 };
    if (!series || i < 0 || i >= series.dates.length) return null;
    Object.keys(series.rates).forEach(function (c) { const v = series.rates[c][i]; if (v > 0) r[c] = v; });
    return r;
  }

  // Coinbase /v2/exchange-rates?currency=USD → bảng theo USD (số).
  function parseCoinbase(json) {
    const d = json && (json.data || json);
    if (!d || !d.rates) return null;
    return rebase(d.rates, d.currency || 'USD');
  }

  // Binance klines → [[ms mở nến, giá đóng cửa], …].
  function parseKlines(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (k) { return Array.isArray(k) ? [num(k[0]), num(k[4])] : null; })
      .filter(function (p) { return p && p[0] > 0 && p[1] > 0; });
  }

  // Binance ticker 24hr → { price, chg, high, low, open, at }.
  function parseTicker(json) {
    if (!json) return null;
    const price = num(json.lastPrice);
    if (!(price > 0)) return null;
    return { price: price, chg: num(json.priceChangePercent), high: num(json.highPrice), low: num(json.lowPrice),
      open: num(json.openPrice), at: num(json.closeTime) || null };
  }

  function dayKey(ms) {
    const d = new Date(ms);
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
  }

  // Ghép giá vàng ngày (Binance, [[ms, USD/oz]]) vào chuỗi ECB thành đồng XAU (oz/USD). Ngày không có giá vàng → null.
  function withGold(series, points) {
    if (!series || !series.dates) return series;
    const by = {};
    (points || []).forEach(function (p) { if (p && p[1] > 0) by[dayKey(p[0])] = p[1]; });
    const out = { dates: series.dates.slice(), rates: Object.assign({}, series.rates) };
    out.rates.XAU = series.dates.map(function (d) { return by[d] ? 1 / by[d] : null; });
    return out;
  }

  // Giá cặp theo ngày → [[ngày, giá], …] (bỏ ngày thiếu số).
  function pairSeries(pair, series) {
    const out = [];
    if (!series || !series.dates) return out;
    const x = parts(pair);
    if (!x) return out;
    const B = x.base === 'USD' ? null : series.rates[x.base], Q = x.quote === 'USD' ? null : series.rates[x.quote];
    if ((x.base !== 'USD' && !B) || (x.quote !== 'USD' && !Q)) return out;
    series.dates.forEach(function (d, i) {
      const b = B ? B[i] : 1, q = Q ? Q[i] : 1;
      if (b > 0 && q > 0) out.push([d, q / b]);
    });
    return out;
  }

  // ---------- Thay đổi ----------
  const PERIODS = { d1: 1, w1: 7, m1: 30, y1: 365 };
  const PERIOD_LABEL = { d1: '1 ngày', w1: '1 tuần', m1: '1 tháng', y1: '1 năm' };

  function dateMs(d) { return Date.parse(d + 'T00:00:00Z'); }

  // Vị trí mốc so sánh: điểm cuối cùng có ngày ≤ (ngày hiện tại − n ngày). Với 1 ngày: điểm cuối cùng trước ngày hiện tại.
  function refIndex(dates, nowKey, days) {
    const limit = days === 1 ? dateMs(nowKey) - 1 : dateMs(nowKey) - days * DAY;
    for (let i = dates.length - 1; i >= 0; i--) if (dateMs(dates[i]) <= limit) return i;
    return -1;
  }

  // live: bảng theo USD (hoặc { rates, at }) — có thì "hiện tại" = giá live, mốc 1 ngày = phiên ECB gần nhất trước ngày của live.
  function nowOf(series, live) {
    const lr = live && live.rates ? live.rates : live;
    const at = live && live.at ? live.at : null;
    if (lr && Object.keys(lr).length) {
      return { rates: lr, key: at ? dayKey(at) : (series && series.dates.length ? nextKey(series.dates[series.dates.length - 1]) : dayKey(Date.now())) };
    }
    if (series && series.dates.length) {
      const i = series.dates.length - 1;
      return { rates: ratesAt(series, i), key: series.dates[i] };
    }
    return null;
  }
  function nextKey(d) { return dayKey(dateMs(d) + DAY); }

  // { now, then } bảng theo USD cho kỳ period ('d1' | 'w1' | 'm1' | 'y1').
  function snapshot(series, live, period) {
    const n = nowOf(series, live);
    if (!n || !series || !series.dates) return { now: n ? n.rates : null, then: null };
    const i = refIndex(series.dates, n.key, PERIODS[period] || 1);
    return { now: n.rates, then: i >= 0 ? ratesAt(series, i) : null, date: i >= 0 ? series.dates[i] : null };
  }

  function pct(a, b) { return a > 0 && b > 0 ? (a / b - 1) * 100 : null; }

  // → { price, d1, w1, m1, y1 } (% thay đổi; thiếu mốc → null).
  function changes(pair, series, live) {
    let n = nowOf(series, live);
    // Bảng live thiếu đồng của cặp này → lấy điểm cuối chuỗi.
    if (n && rate(pair, n.rates) == null && live) n = nowOf(series, null);
    const out = { price: n ? rate(pair, n.rates) : null, d1: null, w1: null, m1: null, y1: null };
    if (!n || !series || !series.dates || out.price == null) return out;
    Object.keys(PERIODS).forEach(function (k) {
      const i = refIndex(series.dates, n.key, PERIODS[k]);
      if (i >= 0) out[k] = pct(out.price, rate(pair, ratesAt(series, i)));
    });
    return out;
  }

  // Sức mạnh tiền tệ: mỗi đồng = trung bình % thay đổi của cặp (đồng đó / từng đồng còn lại). → [{ ccy, value }] mạnh nhất trước.
  function strength(now, then, list) {
    const L = list || MAJORS;
    if (!now || !then) return [];
    const out = [];
    L.forEach(function (c) {
      let s = 0, n = 0;
      L.forEach(function (o) {
        if (o === c) return;
        const v = pct(rate(c + o, now), rate(c + o, then));
        if (v != null) { s += v; n++; }
      });
      if (n) out.push({ ccy: c, value: s / n, n: n });
    });
    out.sort(function (a, b) { return b.value - a.value; });
    return out;
  }

  // Ma trận % thay đổi: cells[i][j] = cặp list[i]/list[j], đường chéo null.
  function matrix(now, then, list) {
    const L = list || MAJORS;
    return {
      ccys: L.slice(),
      cells: L.map(function (a) {
        return L.map(function (b) { return a === b || !now || !then ? null : pct(rate(a + b, now), rate(a + b, then)); });
      }),
    };
  }

  // Mức màu: 'u1'..'u5' / 'd1'..'d5' / 'z' (đứng) / null (thiếu số).
  const STEPS = { d1: [0.1, 0.25, 0.5, 1], w1: [0.25, 0.6, 1.2, 2.5], m1: [0.5, 1.2, 2.5, 5], y1: [2, 5, 10, 20], corr: [0.2, 0.4, 0.6, 0.8] };
  function bucket(v, key) {
    if (v == null || !isFinite(v)) return null;
    const steps = STEPS[key] || STEPS.d1;
    const zero = key === 'corr' ? 0.1 : steps[0] / 10;
    const a = Math.abs(v);
    if (a < zero) return 'z';
    let k = 1;
    while (k <= steps.length && a >= steps[k - 1]) k++;
    return (v > 0 ? 'u' : 'd') + k;
  }

  // ---------- Tương quan ----------

  function pearson(x, y) {
    const n = Math.min(x.length, y.length);
    if (n < 3) return null;
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; }
    const mx = sx / n, my = sy / n;
    let cov = 0, vx = 0, vy = 0;
    for (let i = 0; i < n; i++) {
      const a = x[i] - mx, b = y[i] - my;
      cov += a * b; vx += a * a; vy += b * b;
    }
    if (!(vx > 0) || !(vy > 0)) return null;
    return Math.max(-1, Math.min(1, cov / Math.sqrt(vx * vy)));
  }

  // Tương quan Pearson của lợi suất log ngày trong n phiên gần nhất (chỉ ngày cả hai cặp có số). → { pairs, m: [[r | null]] }.
  function correlation(pairs, series, n) {
    const N = n || 60;
    const prices = pairs.map(function (p) {
      const o = {};
      pairSeries(p, series).forEach(function (x) { o[x[0]] = x[1]; });
      return o;
    });
    const dates = series && series.dates ? series.dates : [];
    const m = pairs.map(function () { return pairs.map(function () { return null; }); });
    for (let a = 0; a < pairs.length; a++) {
      m[a][a] = 1;
      for (let b = a + 1; b < pairs.length; b++) {
        const ds = dates.filter(function (d) { return prices[a][d] > 0 && prices[b][d] > 0; });
        const ra = [], rb = [];
        for (let i = 1; i < ds.length; i++) {
          ra.push(Math.log(prices[a][ds[i]] / prices[a][ds[i - 1]]));
          rb.push(Math.log(prices[b][ds[i]] / prices[b][ds[i - 1]]));
        }
        const r = pearson(ra.slice(-N), rb.slice(-N));
        m[a][b] = m[b][a] = ra.length >= Math.min(N, 20) ? r : null;
      }
    }
    return { pairs: pairs.slice(), m: m };
  }

  // ---------- Phiên giao dịch ----------
  // Giờ địa phương 9 tiếng mỗi phiên; đổi giờ mùa hè theo luật: EU (Chủ nhật cuối tháng 3 → Chủ nhật cuối tháng 10, 01:00 UTC),
  // Mỹ (Chủ nhật thứ 2 tháng 3 → Chủ nhật đầu tháng 11, 02:00 giờ địa phương), Úc (Chủ nhật đầu tháng 10 → Chủ nhật đầu tháng 4, 02:00/03:00 giờ địa phương).
  const SESSIONS = [
    { id: 'sydney', name: 'Sydney', open: 7, hours: 9 },
    { id: 'tokyo', name: 'Tokyo', open: 9, hours: 9 },
    { id: 'london', name: 'London', open: 8, hours: 9 },
    { id: 'newyork', name: 'New York', open: 8, hours: 9 },
  ];
  const SESSION_NAME = {};
  SESSIONS.forEach(function (s) { SESSION_NAME[s.id] = s.name; });

  function nthSunday(y, m, n) { // m: 0..11, n ≥ 1 → ms 00:00 UTC của ngày đó
    const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
    return Date.UTC(y, m, 1 + ((7 - first) % 7) + (n - 1) * 7);
  }
  function lastSunday(y, m) {
    const last = new Date(Date.UTC(y, m + 1, 0));
    return Date.UTC(y, m, last.getUTCDate() - last.getUTCDay());
  }

  // Độ lệch giờ (giờ) của thành phố so với UTC tại thời điểm ms.
  function utcOffset(id, ms) {
    const y = new Date(ms).getUTCFullYear();
    if (id === 'tokyo') return 9;
    if (id === 'london') {
      const a = lastSunday(y, 2) + HOUR, b = lastSunday(y, 9) + HOUR;
      return ms >= a && ms < b ? 1 : 0;
    }
    if (id === 'newyork') {
      const a = nthSunday(y, 2, 2) + 7 * HOUR, b = nthSunday(y, 10, 1) + 6 * HOUR;
      return ms >= a && ms < b ? -4 : -5;
    }
    if (id === 'sydney') {
      // Giờ chuẩn (UTC+10) từ Chủ nhật đầu tháng 4 03:00 giờ mùa hè (= 16:00 UTC hôm trước) đến Chủ nhật đầu tháng 10 02:00 (= 16:00 UTC hôm trước).
      const a = nthSunday(y, 3, 1) - 8 * HOUR, b = nthSunday(y, 9, 1) - 8 * HOUR;
      return ms >= a && ms < b ? 10 : 11;
    }
    return 0;
  }

  // Cửa sổ của một phiên quanh thời điểm now: [{ open, close }] (ms UTC), bỏ thứ Bảy, Chủ nhật theo ngày địa phương.
  function windows(s, now) {
    const out = [];
    const d0 = Math.floor(now / DAY) * DAY;
    for (let k = -2; k <= 3; k++) {
      const day = d0 + k * DAY; // ngày địa phương (lấy nhãn ngày, 00:00)
      const wd = new Date(day).getUTCDay();
      if (wd === 0 || wd === 6) continue;
      const guess = day + s.open * HOUR;
      const off = utcOffset(s.id, guess - utcOffset(s.id, guess) * HOUR);
      const open = guess - off * HOUR;
      out.push({ open: open, close: open + s.hours * HOUR });
    }
    return out.sort(function (a, b) { return a.open - b.open; });
  }

  // Thị trường ngoại hối nghỉ từ thứ Sáu 17:00 đến Chủ nhật 17:00 giờ New York.
  function marketOpen(now) {
    const t = now + utcOffset('newyork', now) * HOUR;
    const d = new Date(t);
    const wd = d.getUTCDay(), h = d.getUTCHours();
    return !(wd === 6 || (wd === 5 && h >= 17) || (wd === 0 && h < 17));
  }

  // Ngày lễ làm thanh khoản ngoại hối rất mỏng (theo ngày New York): Giáng sinh 25/12 và Năm mới 1/1 hầu hết ngân hàng nghỉ,
  // 24/12 và 31/12 nhiều nơi nghỉ sớm. → { id: 'closed' | 'thin', text } | null. Hàm thuần.
  function holidayNote(now) {
    const d = new Date(now + utcOffset('newyork', now) * HOUR);
    const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    if (md === 1225) return { id: 'closed', text: 'Hôm nay Giáng sinh: hầu hết ngân hàng lớn nghỉ, nhiều sàn ngừng báo giá, thanh khoản ngoại hối rất mỏng và chênh lệch giá mua bán rộng.' };
    if (md === 101) return { id: 'closed', text: 'Hôm nay Năm mới: hầu hết ngân hàng lớn nghỉ, nhiều sàn ngừng báo giá, thanh khoản ngoại hối rất mỏng và chênh lệch giá mua bán rộng.' };
    if (md === 1224 || md === 1231) return { id: 'thin', text: (md === 1224 ? 'Đêm Giáng sinh' : 'Ngày cuối năm') + ': nhiều thị trường đóng cửa sớm, thanh khoản ngoại hối thấp hơn thường lệ từ chiều giờ châu Âu.' };
    return null;
  }

  function vnHour(ms) { const t = ((ms + VN_OFFSET) % DAY + DAY) % DAY; return t / HOUR; }
  function vnClock(ms) {
    const t = Math.round(vnHour(ms) * 60);
    const h = Math.floor(t / 60) % 24, m = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  // → { list: [{ id, name, open, close (cửa sổ đang mở hoặc sắp tới), isOpen, openVn, closeVn, startH, endH (giờ VN 0–24) }],
  //     overlaps: [{ a, b, name, start, end, active, startVn, endVn }], marketOpen, nowH }.
  function sessions(now) {
    const t = now == null ? Date.now() : now;
    const wins = {};
    const list = SESSIONS.map(function (s) {
      const ws = windows(s, t);
      wins[s.id] = ws;
      let w = null;
      for (let i = 0; i < ws.length; i++) if (ws[i].close > t) { w = ws[i]; break; }
      w = w || ws[ws.length - 1];
      return {
        id: s.id, name: s.name, open: w.open, close: w.close, isOpen: w.open <= t && t < w.close,
        openVn: vnClock(w.open), closeVn: vnClock(w.close), startH: vnHour(w.open), endH: vnHour(w.close),
      };
    });
    const PAIRS_OV = [['sydney', 'tokyo'], ['tokyo', 'london'], ['london', 'newyork']];
    const overlaps = [];
    PAIRS_OV.forEach(function (pr) {
      let best = null;
      wins[pr[0]].forEach(function (a) {
        wins[pr[1]].forEach(function (b) {
          const s = Math.max(a.open, b.open), e = Math.min(a.close, b.close);
          if (e > s && e > t && (!best || s < best.start)) best = { start: s, end: e };
        });
      });
      if (best) {
        overlaps.push({
          a: pr[0], b: pr[1], name: SESSION_NAME[pr[0]] + ' – ' + SESSION_NAME[pr[1]], start: best.start, end: best.end,
          active: best.start <= t && t < best.end, startVn: vnClock(best.start), endVn: vnClock(best.end),
          startH: vnHour(best.start), endH: vnHour(best.end),
        });
      }
    });
    // Tuần giao dịch mở khi phiên Sydney thứ Hai mở (sáng thứ Hai giờ Úc), đóng thứ Sáu 17:00 New York.
    return { list: list, overlaps: overlaps, marketOpen: marketOpen(t) || list.some(function (x) { return x.isOpen; }), nowH: vnHour(t) };
  }

  // ---------- Công cụ ----------

  // Khối lượng lệnh theo rủi ro. Tài khoản tính bằng USD; 1 lô chuẩn = 100.000 đơn vị đồng gốc (vàng: 100 ounce).
  // usdRates dùng để quy giá trị pip (theo đồng định giá) ra USD; thiếu thì dùng price nếu cặp có USD.
  function positionSize(o) {
    o = o || {};
    const x = parts(o.pair);
    const balance = num(o.balance), riskPct = num(o.riskPct), stop = num(o.stopPips);
    if (!x || !(balance > 0) || !(riskPct > 0) || !(stop > 0)) return null;
    const contract = x.base === 'XAU' ? 100 : 100000;
    const p = pip(o.pair);
    const pipQuote = p * contract; // giá trị 1 pip của 1 lô, theo đồng định giá
    let q = null; // 1 USD = q đơn vị đồng định giá
    if (x.quote === 'USD') q = 1;
    else if (o.usdRates && o.usdRates[x.quote] > 0) q = o.usdRates[x.quote];
    else if (x.base === 'USD' && o.price > 0) q = o.price;
    if (!(q > 0)) return null;
    const pipValue = pipQuote / q;
    const riskUsd = balance * riskPct / 100;
    const lots = riskUsd / (stop * pipValue);
    return { riskUsd: riskUsd, pipValue: pipValue, pip: p, contract: contract, lots: lots, units: lots * contract, mini: lots * 10, micro: lots * 100 };
  }

  // Quy đổi giữa hai đồng theo bảng theo USD.
  function convert(amount, from, to, r) {
    const a = num(amount);
    if (a == null || !r) return null;
    const f = from === 'USD' ? 1 : r[from], t = to === 'USD' ? 1 : r[to];
    if (!(f > 0) || !(t > 0)) return null;
    return a * t / f;
  }

  // Giá vàng thế giới (USD/ounce) quy ra VND. 1 lượng (cây) = 37,5 g = 10 chỉ; 1 ounce troy = 31,1034768 g.
  function goldVnd(xauUsd, usdVnd) {
    if (!(xauUsd > 0) || !(usdVnd > 0)) return null;
    const perOz = xauUsd * usdVnd;
    const perGram = perOz / OZ_GRAM;
    const perLuong = perGram * LUONG_GRAM;
    return { perOz: perOz, perGram: perGram, perLuong: perLuong, perChi: perLuong / 10 };
  }

  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  // Giá vàng trong nước (JSON bất kỳ dạng mảng sản phẩm): tìm mảng có tên + giá mua/bán. → { items: [{ name, buy, sell }], time }.
  const NAME_KEYS = ['tensp', 'ten', 'name', 'title', 'type', 'loai', 'product', 'masp', 'code'];
  const BUY_KEYS = ['giamua', 'gia_mua', 'buy', 'buyprice', 'buy_price', 'purchase', 'mua'];
  const SELL_KEYS = ['giaban', 'gia_ban', 'sell', 'sellprice', 'sell_price', 'sale', 'ban'];
  function pick(o, keys) {
    const low = {};
    Object.keys(o).forEach(function (k) { low[k.toLowerCase()] = o[k]; });
    for (let i = 0; i < keys.length; i++) if (low[keys[i]] != null && low[keys[i]] !== '') return low[keys[i]];
    return null;
  }
  function priceNum(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? v : null;
    const t = String(v == null ? '' : v).replace(/[^\d.,]/g, '');
    if (!t) return null;
    const n = parseFloat(t.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return isFinite(n) && n > 0 ? n : null;
  }
  function parseVnGold(json) {
    const out = { items: [], time: '' };
    if (!json) return out;
    let arr = null;
    const seen = [];
    const find = function (o, depth) {
      if (arr || !o || typeof o !== 'object' || depth > 4 || seen.indexOf(o) >= 0) return;
      seen.push(o);
      if (Array.isArray(o)) {
        if (o.some(function (x) { return x && typeof x === 'object' && pick(x, NAME_KEYS) != null && (pick(x, BUY_KEYS) != null || pick(x, SELL_KEYS) != null); })) { arr = o; return; }
        o.forEach(function (x) { find(x, depth + 1); });
        return;
      }
      Object.keys(o).forEach(function (k) {
        if (!out.time && typeof o[k] === 'string' && /update|time|date|ngay|capnhat/i.test(k) && /\d/.test(o[k])) out.time = o[k].slice(0, 40);
        find(o[k], depth + 1);
      });
    };
    find(json, 0);
    (arr || []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      const name = pick(x, NAME_KEYS);
      const buy = priceNum(pick(x, BUY_KEYS)), sell = priceNum(pick(x, SELL_KEYS));
      if (name == null || (!buy && !sell)) return;
      out.items.push({ name: String(name).trim().slice(0, 80), buy: buy, sell: sell });
    });
    return out;
  }

  // Đưa giá về VND/lượng. Nguồn có thể ghi theo đồng, nghìn đồng, theo chỉ hoặc lượng → chọn hệ số gần ref (VND/lượng, thường là vàng thế giới quy đổi) nhất;
  // không có ref thì đoán theo độ lớn (giá 1 lượng > 30 triệu đồng).
  const SCALES = [1, 10, 1000, 10000, 100000, 1000000];
  function toLuong(v, ref) {
    if (!(v > 0)) return null;
    if (ref > 0) {
      let best = null, bd = Infinity;
      SCALES.forEach(function (s) {
        const d = Math.abs(Math.log(v * s / ref));
        if (d < bd) { bd = d; best = v * s; }
      });
      return bd < Math.log(2.5) ? best : null;
    }
    let x = v < 1e5 ? v * 1000 : v;
    if (x < 3e7) x *= 10;
    return x;
  }

  // Chọn dòng tiêu biểu: vàng miếng SJC, vàng nhẫn 999.9 (tối đa max dòng), giá theo VND/lượng.
  function vnGoldRows(parsed, ref, max) {
    const items = (parsed && parsed.items) || [];
    const rows = items.map(function (x) {
      return { name: x.name, buy: toLuong(x.buy, ref), sell: toLuong(x.sell, ref), key: fold(x.name) };
    }).filter(function (x) { return x.buy || x.sell; });
    const score = function (x) {
      if (/sjc/.test(x.key) && !/nhan|nu trang|trang suc/.test(x.key)) return 0;
      if (/nhan/.test(x.key)) return 1;
      if (/9999|999\.9|24k/.test(x.key)) return 2;
      return 3;
    };
    rows.sort(function (a, b) { return score(a) - score(b); });
    const seen = {};
    return rows.filter(function (x) { if (seen[x.key]) return false; seen[x.key] = 1; return true; })
      .slice(0, max || 6).map(function (x) { return { name: x.name, buy: x.buy, sell: x.sell, kind: ['sjc', 'ring', '24k', 'other'][score(x)] }; });
  }

  // Chênh lệch lãi suất điều hành với đồng gốc (mặc định Mỹ). rates: { 'US': 4,5, 'XM': 2,15, … } → [{ area, rate, diff }] cao nhất trước.
  function carry(rates, base) {
    const b = base || 'US';
    const ref = rates ? num(rates[b]) : null;
    return Object.keys(rates || {}).map(function (k) {
      const v = num(rates[k]);
      return v == null ? null : { area: k, rate: v, diff: ref == null ? null : v - ref };
    }).filter(Boolean).sort(function (a, b2) { return b2.rate - a.rate; });
  }

  // Lần đổi lãi suất gần nhất trong chuỗi tháng [[ms, %]] → { t, from, to, diff } hoặc null.
  function lastMove(series) {
    const s = series || [];
    for (let i = s.length - 1; i > 0; i--) {
      if (Math.abs(s[i][1] - s[i - 1][1]) > 1e-9) return { t: s[i][0], from: s[i - 1][1], to: s[i][1], diff: s[i][1] - s[i - 1][1] };
    }
    return null;
  }

  // ---------- Thống kê một cặp (hộp chi tiết) ----------
  // Trên chuỗi ECB (+ giá live nếu có): cao / thấp 52 tuần (~260 phiên), vị trí giá trong khoảng (0–1),
  // biến động năm hóa (độ lệch chuẩn lợi suất log 60 phiên × √252, %), biên độ TB ngày 20 phiên (pip), % từ đầu năm.
  function pairStats(pair, series, live) {
    const pts = pairSeries(pair, series);
    if (pts.length < 2) return null;
    const c = changes(pair, series, live);
    const now = c.price != null ? c.price : pts[pts.length - 1][1];
    const yr = pts.slice(-260);
    let hi = -Infinity, lo = Infinity, hiDate = '', loDate = '';
    yr.forEach(function (x) {
      if (x[1] > hi) { hi = x[1]; hiDate = x[0]; }
      if (x[1] < lo) { lo = x[1]; loDate = x[0]; }
    });
    if (now > hi) { hi = now; hiDate = ''; }
    if (now < lo) { lo = now; loDate = ''; }
    const rets = [];
    for (let i = Math.max(1, pts.length - 60); i < pts.length; i++) rets.push(Math.log(pts[i][1] / pts[i - 1][1]));
    let vol = null;
    if (rets.length >= 10) {
      const m = rets.reduce((t, x) => t + x, 0) / rets.length;
      const v = rets.reduce((t, x) => t + (x - m) * (x - m), 0) / (rets.length - 1);
      vol = Math.sqrt(v) * Math.sqrt(252) * 100;
    }
    let mv = 0, k = 0;
    for (let i = Math.max(1, pts.length - 20); i < pts.length; i++) { mv += Math.abs(pts[i][1] - pts[i - 1][1]); k++; }
    const year = pts[pts.length - 1][0].slice(0, 4);
    let base = null;
    for (let i = pts.length - 1; i >= 0; i--) { if (pts[i][0].slice(0, 4) < year) { base = pts[i][1]; break; } }
    return {
      now: now, hi: hi, lo: lo, hiDate: hiDate, loDate: loDate,
      pos: hi > lo ? (now - lo) / (hi - lo) : null,
      vol: vol,
      avgPips: k ? mv / k / pip(pair) : null,
      ytd: base ? pct(now, base) : null,
      n: yr.length,
    };
  }

  // Cặp có tương quan mạnh nhất với `pair` trong danh sách `others` (60 phiên): [{ pair, r }] theo |r| giảm dần.
  function related(pair, others, series, max) {
    const list = [pair].concat((others || []).filter((p) => p !== pair));
    const c = correlation(list, series, 60);
    return list.slice(1).map((p, i) => ({ pair: p, r: c.m[0][i + 1] }))
      .filter((x) => x.r != null).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, max || 4);
  }

  // ---------- Biểu đồ nhỏ, định dạng ----------

  function sparkPath(values, w, h) {
    const v = (values || []).filter(function (x) { return x != null && isFinite(x); });
    if (v.length < 2 || !(w > 0) || !(h > 0)) return '';
    let lo = Infinity, hi = -Infinity;
    v.forEach(function (x) { if (x < lo) lo = x; if (x > hi) hi = x; });
    const span = hi - lo || 1;
    const r1 = function (x) { return Math.round(x * 10) / 10; };
    return v.map(function (x, i) {
      return (i ? 'L' : 'M') + r1((i / (v.length - 1)) * w) + ' ' + r1(1 + (1 - (x - lo) / span) * (h - 2));
    }).join('');
  }

  function parseNum(s) {
    let t = String(s == null ? '' : s).replace(/[\s_]/g, '').replace(/[đ$₫%]/gi, '');
    if (!t) return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(/,/g, '.');
    else if ((t.match(/\./g) || []).length > 1 || /^-?[1-9]\d*\.\d{3}$/.test(t)) t = t.replace(/\./g, ''); // "0.125" luôn là số lẻ, không phải 125
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    const v = parseFloat(t);
    return isFinite(v) ? v : null;
  }

  function fmtNum(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    const d = dp == null ? 0 : dp;
    const neg = v < 0;
    const s = Math.abs(v).toFixed(d);
    const p = s.split('.');
    const int = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg && +s !== 0 ? '-' : '') + int + (p[1] ? ',' + p[1] : '');
  }
  function fmtRate(pair, v) { return fmtNum(v, decimals(pair)); }
  function fmtPct(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    const d = dp == null ? 2 : dp, r = Number(v.toFixed(d));
    return (r > 0 ? '+' : '') + fmtNum(r === 0 ? 0 : v, d) + '%'; // làm tròn còn 0 thì không kèm dấu
  }
  function fmtVnd(v) { return v == null || !isFinite(v) ? '—' : fmtNum(v, 0) + ' đ'; }
  // Số tiền VND lớn: "152,3 triệu".
  function fmtMil(v) {
    if (v == null || !isFinite(v)) return '—';
    if (Math.abs(v) >= 1e9) return fmtNum(v / 1e9, 2) + ' tỷ';
    if (Math.abs(v) >= 1e6) return fmtNum(v / 1e6, 2) + ' triệu';
    return fmtNum(v, 0);
  }
  function fmtQty(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    const dp = a >= 1000 ? 2 : a >= 1 ? 4 : a > 0 ? Math.min(10, Math.ceil(-Math.log10(a)) + 3) : 2;
    return fmtNum(v, dp).replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');
  }
  function sign(v, eps) {
    const e = eps == null ? 0.0005 : eps;
    return v == null || !isFinite(v) ? '' : v > e ? 'up' : v < -e ? 'down' : 'ref';
  }

  VST.forex = {
    pairStats: pairStats, related: related,
    MAJORS: MAJORS, NAMES: NAMES, GROUPS: GROUPS, PAIRS: PAIRS, CURRENCIES: CURRENCIES, PERIODS: PERIODS, PERIOD_LABEL: PERIOD_LABEL,
    SESSIONS: SESSIONS, holidayNote: holidayNote, STEPS: STEPS, OZ_GRAM: OZ_GRAM, LUONG_GRAM: LUONG_GRAM,
    parts: parts, label: label, rate: rate, decimals: decimals, pip: pip,
    rebase: rebase, seriesFromEcb: seriesFromEcb, ratesAt: ratesAt, parseCoinbase: parseCoinbase, parseKlines: parseKlines,
    parseTicker: parseTicker, withGold: withGold, pairSeries: pairSeries, dayKey: dayKey,
    changes: changes, snapshot: snapshot, strength: strength, matrix: matrix, bucket: bucket, pearson: pearson, correlation: correlation,
    utcOffset: utcOffset, marketOpen: marketOpen, sessions: sessions, vnClock: vnClock,
    positionSize: positionSize, convert: convert, goldVnd: goldVnd, parseVnGold: parseVnGold, toLuong: toLuong, vnGoldRows: vnGoldRows,
    carry: carry, lastMove: lastMove, fold: fold,
    sparkPath: sparkPath, parseNum: parseNum, fmtNum: fmtNum, fmtRate: fmtRate, fmtPct: fmtPct, fmtVnd: fmtVnd, fmtMil: fmtMil, fmtQty: fmtQty, sign: sign,
  };
})(typeof window !== 'undefined' ? window : globalThis);
