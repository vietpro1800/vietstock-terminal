// Lọc coin (trang Coin) — hàm thuần, không DOM, không mạng; chạy được trong Node.
// Mỗi coin = dòng thị trường CoinGecko (vốn hóa, KL 24 giờ, % 1 giờ / 24 giờ / 7 ngày) + chỉ số kỹ thuật tính từ nến ngày
// Binance (metrics) + funding hợp đồng vĩnh cửu Binance (nếu đọc được). Tiêu chí thiếu số liệu → coin không đạt.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  // Chỉ số kỹ thuật từ nến ngày (cũ → mới). Nến cuối có thể là ngày đang chạy (giờ UTC của Binance):
  // giá, RSI, MA dùng cả nến này (như giá hiện tại); KL đột biến dùng nến đã đóng gần nhất. nowMs: thời điểm hiện tại.
  function metrics(bars, nowMs) {
    if (!bars || bars.length < 15) return null;
    const now = nowMs || Date.now();
    const c = bars.map(function (b) { return b.close; });
    const n = c.length;
    const close = c[n - 1];
    const sma = function (k) {
      if (n < k) return null;
      let s = 0;
      for (let i = n - k; i < n; i++) s += c[i];
      return s / k;
    };
    // RSI 14 kiểu Wilder.
    let rsi = null;
    if (n > 14) {
      let g = 0, l = 0;
      for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
      g /= 14; l /= 14;
      for (let i = 15; i < n; i++) {
        const d = c[i] - c[i - 1];
        g = (g * 13 + Math.max(d, 0)) / 14;
        l = (l * 13 + Math.max(-d, 0)) / 14;
      }
      rsi = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
    }
    const back = function (k) { return n > k && c[n - 1 - k] > 0 ? close / c[n - 1 - k] - 1 : null; };
    // Biến động năm hóa từ lợi suất log 30 phiên (coin giao dịch 365 ngày).
    let vol30 = null;
    if (n > 30) {
      const r = [];
      for (let i = n - 30; i < n; i++) if (c[i - 1] > 0 && c[i] > 0) r.push(Math.log(c[i] / c[i - 1]));
      if (r.length > 5) {
        const m = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
        const v = r.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (r.length - 1);
        vol30 = Math.sqrt(v) * Math.sqrt(365);
      }
    }
    // Nến đã đóng: nến bắt đầu trước now − 1 ngày.
    let done = n - 1;
    if (bars[done].time * 1000 + 86400000 > now) done--;
    let volRatio = null;
    if (done >= 20) {
      let s = 0;
      for (let i = done - 20; i < done; i++) s += bars[i].volume || 0;
      const avg = s / 20;
      if (avg > 0) volRatio = (bars[done].volume || 0) / avg;
    }
    // Vượt đỉnh 20 phiên trước (không tính nến hiện tại).
    let breakout = null;
    if (n > 21) {
      let hi = -Infinity;
      for (let i = n - 21; i < n - 1; i++) hi = Math.max(hi, bars[i].high);
      breakout = close > hi;
    }
    let hi1y = -Infinity;
    for (let i = Math.max(0, n - 365); i < n; i++) hi1y = Math.max(hi1y, bars[i].high);
    const ma20 = sma(20), ma50 = sma(50), ma200 = sma(200);
    return {
      close: close, rsi: rsi, ma20: ma20, ma50: ma50, ma200: ma200,
      d20: ma20 ? close / ma20 - 1 : null, d50: ma50 ? close / ma50 - 1 : null, d200: ma200 ? close / ma200 - 1 : null,
      chg30: back(30), chg90: back(90), vol30: vol30, volRatio: volRatio, breakout: breakout,
      fromHigh: hi1y > 0 && isFinite(hi1y) ? close / hi1y - 1 : null, days: n,
    };
  }

  // Nến có ngày đang chạy (giờ UTC, mở lúc 7:00 sáng giờ VN): khối lượng ngày đó ước tính cho cả ngày = phần đã giao dịch + phần còn lại theo nhịp
  // hôm trước, gần như khối lượng 24 giờ gần nhất, nên buổi sáng không bị quá thấp hay phóng đại. at: lúc tải (ms).
  function fullDay(bars, at) {
    const n = bars ? bars.length : 0, b = n && bars[n - 1]; if (!b) return bars;
    const f = (at / 1000 - b.time) / 86400; if (!(f >= 0 && f < 1)) return bars;
    const prev = n > 1 ? bars[n - 2].volume || 0 : 0, out = bars.slice();
    out[n - 1] = Object.assign({}, b, { volume: (b.volume || 0) + (1 - f) * prev }); return out;
  }

  // Tiêu chí. kind: 'min' (≥), 'max' (≤), 'bool', 'ma' (giá trên đường MA đã chọn). scale: nhập theo %, tỷ, triệu…
  // get(row): row = { ...dòng thị trường, m: metrics | null, funding: tỷ lệ funding (0.0001 = 0,01%) | null }.
  const CRITERIA = [
    { id: 'capMin', label: 'Vốn hóa từ', unit: 'tỷ USD', kind: 'min', def: 1, step: 0.1, scale: 1e9, get: function (r) { return r.cap; } },
    { id: 'volMin', label: 'KL 24 giờ từ', unit: 'triệu USD', kind: 'min', def: 50, step: 1, scale: 1e6, get: function (r) { return r.vol; } },
    { id: 'chg24Min', label: '24 giờ từ', unit: '%', kind: 'min', def: 0, step: 0.5, scale: 1, get: function (r) { return r.chg24h; } },
    { id: 'chg7Min', label: '7 ngày từ', unit: '%', kind: 'min', def: 5, step: 1, scale: 1, get: function (r) { return r.chg7d; } },
    { id: 'chg30Min', label: '30 ngày từ', unit: '%', kind: 'min', def: 10, step: 1, scale: 0.01, get: function (r) { return r.m && r.m.chg30; } },
    { id: 'chg30Max', label: '30 ngày tới', unit: '%', kind: 'max', def: -20, step: 1, scale: 0.01, get: function (r) { return r.m && r.m.chg30; } },
    { id: 'rsiMax', label: 'RSI 14 tới', unit: '', kind: 'max', def: 30, step: 1, scale: 1, get: function (r) { return r.m && r.m.rsi; } },
    { id: 'rsiMin', label: 'RSI 14 từ', unit: '', kind: 'min', def: 50, step: 1, scale: 1, get: function (r) { return r.m && r.m.rsi; } },
    { id: 'aboveMa', label: 'Giá trên đường', unit: '', kind: 'ma', def: 50, options: [20, 50, 200], get: function (r, x) { return r.m && r.m['d' + x]; } },
    { id: 'above200', label: 'Giá trên MA200', unit: '', kind: 'bool', def: true, get: function (r) { return r.m && r.m.d200 != null ? r.m.d200 > 0 : null; } },
    { id: 'belowMa', label: 'Giá dưới đường', unit: '', kind: 'mab', def: 200, options: [20, 50, 200], get: function (r, x) { return r.m && r.m['d' + x]; } },
    { id: 'breakout', label: 'Vượt đỉnh 20 phiên', unit: '', kind: 'bool', def: true, get: function (r) { return r.m && r.m.breakout; } },
    { id: 'volRatioMin', label: 'KL phiên trước gấp TB 20 phiên từ', unit: 'lần', kind: 'min', def: 1.5, step: 0.1, scale: 1, get: function (r) { return r.m && r.m.volRatio; } },
    { id: 'nearHigh', label: 'Cách đỉnh 1 năm tối đa', unit: '%', kind: 'near', def: 10, step: 1, scale: 0.01, get: function (r) { return r.m && r.m.fromHigh; } },
    { id: 'volatMax', label: 'Biến động năm hóa tới', unit: '%', kind: 'max', def: 60, step: 5, scale: 0.01, get: function (r) { return r.m && r.m.vol30; } },
    { id: 'volatMin', label: 'Biến động năm hóa từ', unit: '%', kind: 'min', def: 100, step: 5, scale: 0.01, get: function (r) { return r.m && r.m.vol30; } },
    { id: 'fundMax', label: 'Funding tới', unit: '%', kind: 'max', def: 0, step: 0.005, scale: 0.01, get: function (r) { return r.funding; } },
    { id: 'fundMin', label: 'Funding từ', unit: '%', kind: 'min', def: 0.02, step: 0.005, scale: 0.01, get: function (r) { return r.funding; } },
  ];
  const BY_ID = {};
  CRITERIA.forEach(function (c) { BY_ID[c.id] = c; });

  const PRESETS = [
    { id: 'trend', name: 'Xu hướng tăng', desc: 'Giá trên MA50 và MA200, RSI từ 50, KL 24 giờ từ 20 triệu USD.',
      filters: { aboveMa: 50, above200: true, rsiMin: 50, volMin: 20 } },
    { id: 'oversold', name: 'Quá bán', desc: 'RSI 14 tới 30, KL 24 giờ từ 20 triệu USD.', filters: { rsiMax: 30, volMin: 20 } },
    { id: 'breakout', name: 'Bứt phá', desc: 'Vượt đỉnh 20 phiên, KL phiên trước gấp từ 1,5 lần TB 20 phiên.', filters: { breakout: true, volRatioMin: 1.5 } },
    { id: 'high', name: 'Gần đỉnh 1 năm', desc: 'Cách đỉnh 1 năm tối đa 10%, giá trên MA50.', filters: { nearHigh: 10, aboveMa: 50 } },
    { id: 'calm', name: 'Biến động thấp', desc: 'Biến động năm hóa tới 60%, vốn hóa từ 1 tỷ USD.', filters: { volatMax: 60, capMin: 1 } },
    { id: 'shorts', name: 'Funding âm', desc: 'Funding tới 0%: bên bán khống đang trả phí cho bên mua, KL 24 giờ từ 20 triệu USD.', filters: { fundMax: 0, volMin: 20 } },
  ];

  // Bộ lọc đang bật { id: giá trị nhập } → hợp lệ (bỏ tiêu chí lạ, số sai lấy mặc định).
  function clean(filters) {
    const out = {};
    Object.keys(filters || {}).forEach(function (id) {
      const c = BY_ID[id];
      const v = filters[id];
      if (!c || v == null || v === false) return;
      if (c.kind === 'bool') { out[id] = true; return; }
      if (c.options) { out[id] = c.options.indexOf(+v) >= 0 ? +v : c.def; return; }
      const n = typeof v === 'string' ? +v.replace(',', '.') : +v;
      out[id] = isFinite(n) ? n : c.def;
    });
    return out;
  }

  // Coin có đạt tiêu chí id với giá trị nhập x không. Thiếu số liệu → không đạt.
  function test(c, row, x) {
    if (c.kind === 'ma' || c.kind === 'mab') {
      const d = c.get(row, x);
      return d != null && (c.kind === 'ma' ? d > 0 : d < 0);
    }
    const v = c.get(row);
    if (c.kind === 'bool') return v === true;
    if (v == null || !isFinite(v)) return false;
    if (c.kind === 'near') return v >= -x * c.scale;
    const t = x * c.scale;
    return c.kind === 'min' ? v >= t : v <= t;
  }

  function match(row, filters) {
    return Object.keys(filters).every(function (id) { return BY_ID[id] ? test(BY_ID[id], row, filters[id]) : true; });
  }

  // Lọc. filters đã qua clean(). Trả mảng dòng đạt (giữ thứ tự đầu vào).
  function run(rows, filters) {
    const f = clean(filters);
    return (rows || []).filter(function (r) { return match(r, f); });
  }

  // Tiêu chí cần nến ngày / funding (để biết phải tải gì).
  function needs(filters) {
    const f = clean(filters);
    const ids = Object.keys(f);
    return {
      bars: ids.some(function (id) { return /^(chg30|rsi|above|belowMa|breakout|volRatio|nearHigh|volat)/.test(id); }),
      funding: ids.some(function (id) { return /^fund/.test(id); }),
    };
  }

  // Áp mẫu: bộ lọc mới (thay toàn bộ).
  function preset(id) {
    const p = PRESETS.filter(function (x) { return x.id === id; })[0];
    if (!p) return {};
    const f = {};
    Object.keys(p.filters).forEach(function (k) { if (p.filters[k] != null) f[k] = p.filters[k]; });
    return clean(f);
  }

  // Mô tả ngắn một tiêu chí đang bật (dùng cho chip / câu tóm tắt).
  function describe(id, x) {
    const c = BY_ID[id];
    if (!c) return '';
    if (c.kind === 'bool') return c.label;
    if (c.kind === 'ma' || c.kind === 'mab') return c.label + ' MA' + x;
    return c.label + ' ' + String(x).replace('.', ',') + (c.unit ? (c.unit === '%' ? '%' : ' ' + c.unit) : '');
  }

  // Sắp xếp kết quả. key: 'cap' | 'chg24h' | 'chg7d' | 'chg30' | 'rsi' | 'd50' | 'vol30' | 'volRatio' | 'funding'.
  function sortRows(rows, key, dir) {
    const d = dir === 1 ? 1 : -1;
    const get = function (r) {
      if (key === 'funding') return r.funding;
      if (key === 'cap' || key === 'chg24h' || key === 'chg7d' || key === 'vol') return r[key];
      return r.m ? r.m[key] : null;
    };
    return rows.slice().sort(function (a, b) {
      const x = get(a), y = get(b);
      const nx = x == null || !isFinite(x), ny = y == null || !isFinite(y);
      if (nx && ny) return (b.cap || 0) - (a.cap || 0);
      if (nx) return 1;
      if (ny) return -1;
      return d * (x - y);
    });
  }

  VST.cryptoScan = {
    CRITERIA: CRITERIA, PRESETS: PRESETS, metrics: metrics, fullDay: fullDay, clean: clean, run: run, match: match, needs: needs,
    preset: preset, describe: describe, sortRows: sortRows, criterion: function (id) { return BY_ID[id] || null; },
  };
})();
