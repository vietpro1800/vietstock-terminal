// Vị thế đang nắm theo Nhật ký lệnh của máy này, cho các trang khác (Bảng giá, Đồ thị kỹ thuật).
// Chỉ nạp journal.js + backtest.js khi máy có sổ (localStorage vst.journal.v1); sổ đổi ở tab khác thì dựng lại và gọi lại onChange.
// VST.journalHolds.get() → { MÃ: vị thế (VST.journal.build().open) } | null nếu đang nạp (onChange báo khi xong);
// fillsOf(mã) → các dòng mua / bán đã ghi của mã (vẽ điểm mua bán trên Đồ thị kỹ thuật).
window.VST = window.VST || {};

VST.journalHolds = (function () {
  const KEY = 'vst.journal.v1';
  let map = null, fills = [], loading = false;
  const subs = [];

  function hasBook() {
    try { const r = localStorage.getItem(KEY); return !!r && r.indexOf('"fills"') >= 0 && r.indexOf('"sym"') >= 0; } catch (e) { return false; }
  }
  function version() {
    const me = document.querySelector('script[src*="journal-holds.js"]');
    return me && me.src.indexOf('?') > 0 ? me.src.slice(me.src.indexOf('?')) : '';
  }
  function loadScript(src) {
    return new Promise(function (ok, fail) {
      const el = document.createElement('script');
      el.src = src; el.onload = ok; el.onerror = fail;
      document.head.appendChild(el);
    });
  }
  async function load() {
    if (loading) return;
    if (!hasBook()) { map = {}; fills = []; return; }
    loading = true;
    try {
      const v = version();
      if (!VST.backtest) await loadScript('js/backtest.js' + v);
      if (!VST.journal) await loadScript('js/journal.js' + v);
      const J = VST.journal, book = J.clean(JSON.parse(localStorage.getItem(KEY)));
      fills = book.fills.filter(function (f) { return f.side === 'B' || f.side === 'S'; });
      const m = {};
      J.build(book.fills, book.settings).open.forEach(function (p) { m[p.sym] = p; });
      map = m;
    } catch (e) { map = {}; fills = []; }
    loading = false;
    subs.forEach(function (fn) { try { fn(); } catch (e) { /* bỏ qua */ } });
  }
  window.addEventListener('storage', function (e) { if (e.key === KEY) { map = null; load(); } });

  function get() { if (map == null) load(); return map; }
  function onChange(fn) { subs.push(fn); }
  // Lãi lỗ tạm tính ở giá price (như trang Nhật ký: đã trừ phí, thuế nếu bán hết) hoặc null.
  function mark(p, price) { return VST.journal && p ? VST.journal.mark(p, price) : null; }

  // Chú thích ngắn cho mã đang nắm ở giá price (rê chuột vào chấm ● ở danh mục): { tip, up } hoặc null nếu không nắm.
  function badge(sym, price) {
    const p = map && map[sym];
    if (!p) return null;
    const f = function (x, d) { return Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); };
    const sg = function (x) { return x > 0 ? '+' : x < 0 ? '−' : ''; };
    const m = mark(p, price);
    const tip = (p.side < 0 ? 'Đang bán khống ' : 'Đang nắm ') + f(p.qty, 0) + ' CP · giá vốn ' + f(p.avgFee, 2) +
      (m ? ' · lãi lỗ tạm tính ' + sg(m.pnl) + f(Math.abs(m.pnl) / 1e6, 2) + ' tr (' + sg(m.pct) + f(Math.abs(m.pct) * 100, 1) + '%)' : '') + ' (Nhật ký lệnh)';
    return { tip: tip, up: !m || m.pnl >= 0 };
  }

  // Các dòng mua / bán đã ghi của một mã (theo ngày ghi), [] khi chưa nạp xong hoặc không có.
  function fillsOf(sym) { if (map == null) load(); return fills.filter(function (f) { return f.sym === sym; }); }

  return { KEY: KEY, get: get, onChange: onChange, mark: mark, hasBook: hasBook, fillsOf: fillsOf, badge: badge };
})();
