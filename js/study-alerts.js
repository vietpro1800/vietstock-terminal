// Cảnh báo theo chỉ báo (như cảnh báo trên chỉ báo của TradingView: "RSI cắt lên 70"), hàm thuần — không DOM, không mạng.
// Mỗi cảnh báo: { id, symbol, market, tf, study, params, plot, op, value, label, created, firedAt, firedVal, until? }
// (tf: khóa trong VST.config.timeframes; study, params: chỉ báo của VST.chartStudies; plot: khóa đường của chỉ báo).
// Lưu ở localStorage KEY, kích hoạt một lần rồi dừng (bật lại được). Đồ thị kỹ thuật kiểm mã đang mở mỗi 15 giây;
// khung ứng dụng (js/shell-alerts.js) kiểm nền mỗi phút các mã Chứng Khoán Việt Nam (market 'vn').
window.VST = window.VST || {};

VST.studyAlerts = (function () {
  const KEY = 'vst.studyalerts.v1', MAX = 30;
  const SYMBOL_RE = /^[A-Z0-9.^=_-]{1,16}$/;
  const OPS = [
    { id: 'up', label: 'Cắt lên' },
    { id: 'down', label: 'Cắt xuống' },
    { id: 'gte', label: '≥' },
    { id: 'lte', label: '≤' },
  ];
  const BY_ID = {};
  OPS.forEach((o) => { BY_ID[o.id] = o; });
  const word = (s, n) => String(s == null ? '' : s).replace(/[<>]/g, '').slice(0, n);

  function clean(a) {
    if (!a || typeof a !== 'object') return null;
    const symbol = String(a.symbol || '').trim().toUpperCase();
    const value = Number(a.value);
    if (!SYMBOL_RE.test(symbol) || !BY_ID[a.op] || !Number.isFinite(value)) return null;
    if (!/^[a-z0-9_]{1,24}$/i.test(a.study || '') || !/^[a-z0-9_]{1,16}$/i.test(a.plot || '') || !/^[A-Za-z0-9]{1,4}$/.test(a.tf || '')) return null;
    const params = {};
    if (a.params && typeof a.params === 'object') Object.keys(a.params).slice(0, 12).forEach((k) => {
      const v = a.params[k];
      if (/^[a-z0-9_]{1,16}$/i.test(k) && (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' || typeof v === 'boolean')) params[k] = typeof v === 'string' ? word(v, 24) : v;
    });
    const created = Number(a.created) || 0;
    return Object.assign({
      id: word(a.id || symbol + '-' + a.study + '-' + a.plot + '-' + a.op + '-' + value + '-' + created, 100),
      symbol: symbol, market: /^(vn|us|w)$/.test(a.market) ? a.market : 'vn', tf: a.tf,
      study: a.study, params: params, plot: a.plot, op: a.op, value: value,
      label: word(a.label || a.study, 40),
      created: created, firedAt: Number(a.firedAt) || 0, firedVal: Number.isFinite(+a.firedVal) ? +a.firedVal : 0,
    }, a.until > 0 && Number.isFinite(+a.until) ? { until: +a.until } : {});
  }

  function normalize(list) {
    const seen = {};
    return (Array.isArray(list) ? list : []).map(clean).filter((a) => {
      if (!a || seen[a.id]) return false;
      seen[a.id] = true;
      return true;
    }).slice(0, MAX);
  }

  function expired(a, now) { return !!(a && a.until > 0 && (now == null ? Date.now() : now) > a.until); }

  // prev: giá trị đường ở nến trước; cur: ở nến cuối (nến đang chạy). Cắt lên: prev < mức ≤ cur. Hàm thuần.
  function check(a, prev, cur, now) {
    if (!a || a.firedAt || expired(a, now) || !Number.isFinite(cur)) return false;
    const v = a.value;
    switch (a.op) {
      case 'gte': return cur >= v;
      case 'lte': return cur <= v;
      case 'up': return Number.isFinite(prev) && prev < v && cur >= v;
      case 'down': return Number.isFinite(prev) && prev > v && cur <= v;
      default: return false;
    }
  }

  // Giá trị đường plot ở hai nến cuối (S: VST.chartStudies, bars: nến {time|timestamp, open, high, low, close, volume}).
  // Nến cuối chưa có giá trị (chỉ báo cần thêm nến) → cur NaN. → { prev, cur }.
  function lastTwo(a, bars, S) {
    if (!a || !S || !bars || bars.length < 2) return { prev: NaN, cur: NaN };
    const r = S.compute(a.study, bars, a.params);
    const at = (i) => (r[i] && Number.isFinite(r[i][a.plot]) ? r[i][a.plot] : NaN);
    return { prev: at(bars.length - 2), cur: at(bars.length - 1) };
  }

  // Kiểm một cảnh báo trên nến: → { fire, val } (val: giá trị đường ở nến cuối).
  function evaluate(a, bars, S, now) {
    const t = lastTwo(a, bars, S);
    return { fire: check(a, t.prev, t.cur, now), val: t.cur };
  }

  function fmt(v) {
    const d = Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 10 ? 2 : 4;
    return Number(v).toLocaleString('vi-VN', { maximumFractionDigits: d });
  }
  function describe(a, tfLabel) {
    const o = BY_ID[a && a.op];
    if (!o) return '';
    return a.symbol + ' ' + a.label + (tfLabel ? ' (' + tfLabel + ')' : '') + ' ' + o.label.toLowerCase() + ' ' + fmt(a.value);
  }

  // Cảnh báo đang chờ của một mã + khung (đồ thị kiểm mã đang mở). Hàm thuần.
  function pendingFor(list, symbol, tf, now) {
    return (list || []).filter((a) => a && !a.firedAt && a.symbol === symbol && a.tf === tf && !expired(a, now));
  }

  function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) { return []; } }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(normalize(list))); return true; } catch (e) { return false; } }
  // Ghi đã kích hoạt: đọc lại danh sách mới nhất (trang khác có thể vừa ghi) để không báo hai lần. → true nếu lần này ghi.
  function markFired(id, val, now) {
    const list = load();
    const a = list.find((x) => x.id === id);
    if (!a || a.firedAt) return false;
    a.firedAt = now || Date.now();
    a.firedVal = Number.isFinite(val) ? val : 0;
    return save(list);
  }

  return { KEY: KEY, MAX: MAX, OPS: OPS, clean: clean, normalize: normalize, check: check, lastTwo: lastTwo, evaluate: evaluate,
    describe: describe, pendingFor: pendingFor, expired: expired, load: load, save: save, markFired: markFired, op: (id) => BY_ID[id] || null };
})();

if (typeof module !== 'undefined') module.exports = VST.studyAlerts;
