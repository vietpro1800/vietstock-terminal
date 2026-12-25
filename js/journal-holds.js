// Vị thế đang nắm theo Nhật ký lệnh của máy này, cho các trang khác (Bảng giá, Đồ thị kỹ thuật).
// Chỉ nạp journal.js + backtest.js khi máy có sổ (localStorage vst.journal.v1); sổ đổi ở tab khác thì dựng lại và gọi lại onChange.
// VST.journalHolds.get() → { MÃ: vị thế (VST.journal.build().open) } | null nếu đang nạp (onChange báo khi xong);
// fillsOf(mã) → các dòng mua / bán đã ghi của mã (vẽ điểm mua bán trên Đồ thị kỹ thuật).
window.VST = window.VST || {};

VST.journalHolds = (function () {
  const KEY = 'vst.journal.v1';
  let map = null, fills = [], trades = [], loading = false;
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
    if (!hasBook()) { map = {}; fills = []; trades = []; return; }
    loading = true;
    try {
      const v = version();
      if (!VST.backtest) await loadScript('js/backtest.js' + v);
      if (!VST.journal) await loadScript('js/journal.js' + v);
      const J = VST.journal, book = J.clean(JSON.parse(localStorage.getItem(KEY)));
      fills = book.fills.filter(function (f) { return f.side === 'B' || f.side === 'S'; });
      const m = {}, built = J.build(book.fills, book.settings);
      built.open.forEach(function (p) { p.rows = book.fills.filter(function (f) { return p.fills.indexOf(f.id) >= 0; }); m[p.sym] = p; }); // rows: để edge.holdPnl tính cổ tức
      trades = built.trades || [];
      map = m;
    } catch (e) { map = {}; fills = []; trades = []; }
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

  // Lệnh đã đóng hết của một mã (VST.journal.build().trades): { n, win, pnl } hoặc null nếu chưa có.
  function closedOf(sym) {
    if (map == null) load();
    const t = trades.filter(function (x) { return x.sym === sym; });
    if (!t.length) return null;
    return { n: t.length, win: t.filter(function (x) { return x.pnl > 0; }).length, pnl: t.reduce(function (s, x) { return s + x.pnl; }, 0) };
  }

  // Mọi vị thế mua cổ phiếu đã ghi, đã đóng và còn nắm (Kiểm trước khi mua, chế độ Đã mua). null khi đang nạp.
  function all() {
    if (map == null) { load(); if (map == null) return null; }
    const f = function (t) { return { sym: t.sym, open: t.openDate, close: t.closeDate || '', px: t.adds && t.adds.length ? t.firstPrice : t.avgIn, pct: t.pct }; };
    return trades.filter(function (t) { return t.side > 0 && t.kind !== 'deriv'; }).map(f).concat(Object.keys(map).filter(function (s) { return map[s].side > 0 && map[s].kind !== 'deriv'; }).map(function (s) { const p = map[s]; return { sym: s, open: p.openDate, close: '', px: p.adds && p.adds.length && p.rows && p.rows[0] ? p.rows[0].price : p.avg, pct: null, pos: p }; }));
  }

  return { KEY: KEY, all: all, get: get, onChange: onChange, mark: mark, hasBook: hasBook, fillsOf: fillsOf, badge: badge, closedOf: closedOf };
})();
