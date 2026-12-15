// Giao dịch thỏa thuận (bảng giá, tab "Thỏa thuận"): hàm thuần, không DOM, không mạng — chạy được trong Node.
// Đầu vào = các dòng của VST.MarketSnapshotSource.getDay(ngày).rows (mỗi mã: exchange, ref, close, vol, value, ptVol, ptValue;
// giá nghìn đồng, GTGD theo đồng). Nguồn (API finfo VNDirect stock_prices) chỉ có tổng KL / GT thỏa thuận cả phiên của từng mã,
// không có từng lệnh → giá thỏa thuận ở đây là giá bình quân = GT / KL.
//   rows(snap, exchange)  → [{ symbol, exchange, ref, close, ptVol, ptValue, ptPrice, ptChg, ptPct, value, share }]
//                           chỉ mã có thỏa thuận; exchange '' / 'all' = cả 3 sàn; mặc định xếp GT thỏa thuận giảm dần.
//   summary(list, snap, exchange) → { count, ptVol, ptValue, value, share, up, down, ref }
//                           value = GTGD khớp lệnh cả sàn, share = GT thỏa thuận / (khớp + thỏa thuận) theo %.
//   sort(list, key, dir)  → bản sao đã sắp (key trong SORT_KEYS, dir 1 tăng / -1 giảm).
(function (root) {
  const VST = root.VST = root.VST || {};

  const SORT_KEYS = ['symbol', 'exchange', 'ptPrice', 'ptChg', 'ptPct', 'ptVol', 'ptValue', 'value', 'share'];

  function num(v) { return v != null && isFinite(+v) ? +v : 0; }

  function match(ex, exchange) { return !exchange || exchange === 'all' || ex === exchange; }

  function rows(snap, exchange) {
    const out = [];
    Object.keys(snap || {}).forEach(function (k) {
      const r = snap[k];
      if (!r || !match(r.exchange, exchange)) return;
      const ptVol = num(r.ptVol), ptValue = num(r.ptValue);
      if (!(ptVol > 0) || !(ptValue > 0)) return;
      const ref = r.ref > 0 ? +r.ref : null;
      const ptPrice = ptValue / ptVol / 1000; // nghìn đồng
      const value = num(r.value);
      out.push({
        symbol: r.symbol || k, exchange: r.exchange, ref: ref, close: r.close > 0 ? +r.close : null,
        ptVol: ptVol, ptValue: ptValue, ptPrice: ptPrice,
        ptChg: ref ? ptPrice - ref : null, ptPct: ref ? (ptPrice - ref) / ref * 100 : null,
        value: value, share: ptValue / (ptValue + value) * 100,
      });
    });
    return sort(out, 'ptValue', -1);
  }

  // Giá thỏa thuận so với tham chiếu: lệch dưới 0,5% coi như bằng tham chiếu (giá bình quân có làm tròn).
  function tone(pct) { return pct == null ? 'ref' : pct > 0.5 ? 'up' : pct < -0.5 ? 'down' : 'ref'; }

  function summary(list, snap, exchange) {
    let ptVol = 0, ptValue = 0, value = 0, up = 0, down = 0, ref = 0;
    (list || []).forEach(function (r) {
      ptVol += r.ptVol; ptValue += r.ptValue;
      const t = tone(r.ptPct);
      if (t === 'up') up++; else if (t === 'down') down++; else ref++;
    });
    Object.keys(snap || {}).forEach(function (k) {
      const r = snap[k];
      if (r && match(r.exchange, exchange)) value += num(r.value);
    });
    return { count: (list || []).length, ptVol: ptVol, ptValue: ptValue, value: value,
      share: ptValue + value > 0 ? ptValue / (ptValue + value) * 100 : 0, up: up, down: down, ref: ref };
  }

  function sort(list, key, dir) {
    if (SORT_KEYS.indexOf(key) < 0) key = 'ptValue';
    dir = dir === 1 ? 1 : -1;
    return (list || []).slice().sort(function (a, b) {
      const x = a[key], y = b[key];
      if (typeof x === 'string' || typeof y === 'string') {
        const c = String(x || '').localeCompare(String(y || ''));
        return c * dir || a.symbol.localeCompare(b.symbol);
      }
      if (x == null && y == null) return a.symbol.localeCompare(b.symbol);
      if (x == null) return 1; // thiếu số liệu luôn xếp cuối
      if (y == null) return -1;
      return (x - y) * dir || a.symbol.localeCompare(b.symbol);
    });
  }

  VST.putThrough = { rows: rows, summary: summary, sort: sort, tone: tone, SORT_KEYS: SORT_KEYS };
})(typeof window !== 'undefined' ? window : globalThis);
