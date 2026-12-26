// Thị trường của các trang dùng chung cho Forex & Vàng, Crypto và Thị Trường Mỹ (VST.markets, thuần, không DOM, không mạng).
// Trang đặt <html data-market="fx|cr|us">; trang Backtest / Quant / Lọc / Cảnh báo của các thị trường đọc mọi khác biệt ở đây:
// danh sách mã, đơn vị tiền (USD), vốn mặc định, phí (VST.assetQuant: T+0, bán khống được, không thuế, lô lẻ),
// số phiên một năm, mốc so sánh (Coin: Bitcoin; Forex: không có chỉ số chung), có khối lượng hay không.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};

  const FX_MAJORS = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD'];

  function assets() { return VST.assets; }

  function fxAll() {
    const A = assets();
    return ['XAUUSD'].concat(A ? A.FX_PAIRS : FX_MAJORS);
  }

  // Coin top theo vốn hóa (TOP_COINS, bỏ PAXG = vàng, bỏ stablecoin).
  function coins(n) {
    const A = assets();
    if (!A) return [];
    return A.TOP_COINS.filter(function (c) { return c[0] !== 'PAXG'; }).slice(0, n).map(function (c) { return A.cryptoSymbol(c[0]); });
  }

  const MAG7 = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA'];
  const US_MAIN_ETF = ['SPY', 'QQQ', 'DIA', 'IWM', 'SMH', 'GLD', 'TLTUS', 'EEM', 'XLK', 'XLF', 'XLE', 'XLVUS'];
  function usStocks(flag) {
    const U = VST.usUniverse;
    if (!U) return [];
    return U.stocks.filter(function (r) { return r[4] & flag; }).map(function (r) { return r[0]; });
  }
  function usSectorEtfs() {
    const U = VST.usUniverse;
    const A = assets();
    if (!U || !A) return [];
    return U.sectors.map(function (x) { return A.usFromTicker(x.etf); }).filter(Boolean);
  }

  // Thuộc tính chung: hasVol (có khối lượng), prefer (ưu tiên khi chuẩn hóa mã gõ tay), weekend (giao dịch cả cuối tuần),
  // symbolHint (lỗi khi nhập sai mã), carryNote (phí chưa tính khi giữ qua đêm), feeSymbol (mã lấy phí mặc định cho cả rổ),
  // priceUnit (đơn vị giá ở bảng cảnh báo).
  const DEFS = {
    fx: {
      id: 'fx', name: 'Forex & Vàng', currency: 'USD', capital: 10000, minCapital: 100, maxCapital: 1e9,
      defaultSymbol: 'XAUUSD', benchmark: null, benchmarkLabel: null, ppy: 260,
      home: 'forex', hasVol: false, prefer: null, weekend: false, feeSymbol: 'XAUUSD',
      symbolHint: 'Vui lòng nhập cặp tiền hoặc vàng hợp lệ, ví dụ EURUSD, XAUUSD.',
      carryNote: 'phí qua đêm (swap)', priceUnit: 'Giá (theo đồng định giá của cặp)',
      universes: [
        { id: 'majors', label: '7 cặp chính + vàng', symbols: function () { return ['XAUUSD'].concat(FX_MAJORS); } },
        { id: 'crosses', label: 'Cặp chéo', symbols: function () { return fxAll().filter(function (s) { return s !== 'XAUUSD' && FX_MAJORS.indexOf(s) < 0 && !/^USD/.test(s); }); } },
        { id: 'all', label: 'Mọi cặp + vàng', symbols: fxAll },
      ],
    },
    cr: {
      id: 'cr', name: 'Crypto', currency: 'USD', capital: 10000, minCapital: 100, maxCapital: 1e9,
      defaultSymbol: 'BTCUSD', benchmark: 'BTCUSD', benchmarkLabel: 'Bitcoin', ppy: 365,
      home: 'crypto', hasVol: true, prefer: 'crypto', weekend: true, feeSymbol: 'BTCUSD',
      symbolHint: 'Vui lòng nhập coin hợp lệ, ví dụ BTC, ETH, SOL.',
      carryNote: 'phí funding của hợp đồng vĩnh cửu', priceUnit: 'Giá (USD)',
      universes: [
        { id: 'top10', label: 'Top 10 coin', symbols: function () { return coins(10); } },
        { id: 'top20', label: 'Top 20 coin', symbols: function () { return coins(20); } },
        { id: 'top40', label: 'Top 40 coin', symbols: function () { return coins(40); } },
      ],
    },
    us: {
      id: 'us', name: 'Thị Trường Mỹ', currency: 'USD', capital: 10000, minCapital: 100, maxCapital: 1e9,
      defaultSymbol: 'AAPL', benchmark: 'SPX', benchmarkLabel: 'S&P 500', ppy: 252,
      home: 'us', hasVol: true, prefer: 'us', weekend: false, feeSymbol: 'AAPL',
      symbolHint: 'Vui lòng nhập mã chứng khoán Mỹ hợp lệ, ví dụ AAPL, NVDA, SPY.',
      carryNote: 'phí vay cổ phiếu khi bán khống, lãi ký quỹ', priceUnit: 'Giá (USD)',
      universes: [
        { id: 'mag7', label: '7 cổ phiếu công nghệ lớn', symbols: function () { return MAG7.slice(); } },
        { id: 'sectors', label: '11 ETF ngành S&P 500', symbols: usSectorEtfs },
        { id: 'etf', label: 'ETF chính', symbols: function () { const A = assets(); return US_MAIN_ETF.filter(function (s) { return A && A.us(s); }); } },
        { id: 'ndx', label: 'Nasdaq 100', symbols: function () { return usStocks(2); } },
        { id: 'sp500', label: 'S&P 500 (chậm)', symbols: function () { return usStocks(1); } },
      ],
    },
  };

  function get(id) { return DEFS[id] || null; }

  function current(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const id = d && d.documentElement && d.documentElement.dataset ? d.documentElement.dataset.market : null;
    return get(id);
  }

  // Mã có thuộc thị trường không (sau khi chuẩn hóa).
  function has(def, sym) {
    const A = assets();
    const w = A && A.world(sym);
    if (!w) return false;
    if (def.id === 'cr') return w.type === 'crypto';
    if (def.id === 'us') return w.type === 'us';
    return w.type === 'fx' || sym === 'XAUUSD';
  }

  // Chuẩn hóa chữ người dùng nhập (btc, BTC/USDT, vàng, EUR/USD…). null nếu không thuộc thị trường.
  function normSymbol(def, raw) {
    const A = assets();
    const s = String(raw || '').trim();
    if (!s || !A) return null;
    const c = A.canonical(s, function () { return false; }, def.prefer) || s.toUpperCase();
    if (has(def, c)) return c;
    // Thị Trường Mỹ: gõ tên công ty ("apple" → AAPL) khi chữ gõ không phải mã.
    const n = def.prefer === 'us' && A.usByName ? A.usByName(s) : byName(def, s);
    return n && has(def, n) ? n : null;
  }
  // Forex & Vàng, Crypto: tìm theo tên trong danh sách mã của thị trường ("bitcoin" → BTCUSD, "yên nhật" → USDJPY, "bảng anh" → GBPUSD):
  // tên bắt đầu bằng chữ gõ, rồi tới một từ trong tên; cùng mức thì lấy mã đứng trước (cặp chính, coin vốn hóa lớn). Từ 3 ký tự.
  function byName(def, text) {
    const A = assets();
    const fold = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim(); };
    const q = fold(text);
    if (!A || q.length < 3 || !def.universes || !def.universes.length) return null;
    const u = def.universes.filter(function (x) { return x.id === 'all'; })[0] || def.universes[def.universes.length - 1];
    let best = null, rank = 9;
    (u.symbols() || []).forEach(function (sym) {
      const w = A.world(sym), parts = String((w && w.name) || '').split('/').map(fold).filter(Boolean); // "Đô la Mỹ / Yên Nhật": xét từng vế
      if (!parts.length) return;
      const r = Math.min.apply(null, parts.map(function (n) { return n === q ? 0 : n.indexOf(q) === 0 ? 1 : (' ' + n).indexOf(' ' + q) >= 0 ? 2 : 9; }));
      if (r < rank) { best = sym; rank = r; }
    });
    return best;
  }

  // Có khối lượng thật (Binance, chứng khoán Mỹ trừ chỉ số) hay chỉ giá đóng cửa (ECB, FRED).
  function hasVolume(sym) {
    const A = assets();
    const w = A && A.world(sym);
    return !!(w && (w.src === 'binance' || (w.src === 'us' && w.kind !== 'index')));
  }

  function label(sym) {
    const A = assets();
    const w = A && A.world(sym);
    if (!w) return sym;
    if (w.type === 'crypto') return sym.replace(/USDT?$/, '') + ' – ' + w.name.replace(/ \/ USDT$/, '');
    if (w.type === 'us') return w.ticker + ' – ' + w.name;
    if (sym === 'XAUUSD') return 'XAU/USD – Vàng';
    return sym.slice(0, 3) + '/' + sym.slice(3);
  }

  function kindOf(def, sym) {
    if (def.id === 'cr') return 'coin';
    if (def.id === 'us') return 'usstock';
    return /^XA[UG]/.test(sym) ? 'gold' : 'forex';
  }

  // Số chữ số thập phân của giá: cặp tiền theo cặp (assets.world), còn lại theo mức giá.
  function decimals(sym, price) {
    const A = assets();
    const w = A && A.world(sym);
    if (w && w.decimals != null) return w.decimals;
    return A ? A.decimalsFor(price) : 2;
  }

  // Phí, ký quỹ, lô cho VST.backtest.run (VST.assetQuant.costs). o: { fee (tỷ lệ mỗi chiều), leverage, price, capital }.
  function costs(def, sym, o) {
    return VST.assetQuant.costs(kindOf(def, sym), o || {});
  }

  // Phí mặc định mỗi chiều (%) theo loại tài sản.
  function defaultFeePct(def, sym) {
    const k = VST.assetQuant && VST.assetQuant.KINDS[kindOf(def, sym)];
    return k ? +(k.fee * 100).toFixed(4) : 0.1;
  }

  function universe(def, id) {
    const u = def.universes.filter(function (x) { return x.id === id; })[0] || def.universes[0];
    return { id: u.id, label: u.label, symbols: u.symbols() };
  }

  // Mọi mã gợi ý cho ô nhập (datalist).
  function suggestions(def) {
    if (def.id === 'cr') return coins(44);
    if (def.id === 'us') {
      const A = assets();
      return A ? A.usList().filter(function (e) { return e.kind !== 'stock' || e.ndx || A.US_POPULAR.indexOf(e.symbol) >= 0; }).map(function (e) { return e.symbol; }) : [];
    }
    return fxAll();
  }

  function fmtMoney(v) {
    if (v == null || !isFinite(v)) return '–';
    const a = Math.abs(v);
    const s = a >= 1e9 ? (v / 1e9).toFixed(2) + ' tỷ' : a >= 1e6 ? (v / 1e6).toFixed(2) + ' tr' : null;
    if (s) return s.replace('.', ',') + ' USD';
    return v.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' USD';
  }

  // Số lượng (có thể rất lẻ với coin giá cao).
  function fmtQty(q) {
    if (q == null || !isFinite(q)) return '–';
    return q.toLocaleString('vi-VN', { maximumFractionDigits: 8 });
  }

  // Mã hiện cho người dùng (chứng khoán Mỹ: ticker thật, CATUS → CAT).
  function display(sym) {
    const A = assets();
    return A && A.display ? A.display(sym) : sym;
  }

  // Trang tương ứng của thị trường: page('backtest') → 'fx-backtest'.
  function page(def, base) { return def.id + '-' + base; }

  // Biểu tượng nút mở Đồ thị kỹ thuật (bảng tỷ giá Forex, bảng coin, Lọc coin).
  VST.CHART_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 19h16M6 15l4-5 3 3 5-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  VST.markets = {
    DEFS: DEFS, FX_MAJORS: FX_MAJORS, get: get, current: current, has: has, normSymbol: normSymbol, hasVolume: hasVolume,
    label: label, kindOf: kindOf, decimals: decimals, costs: costs, defaultFeePct: defaultFeePct, universe: universe,
    suggestions: suggestions, fmtMoney: fmtMoney, fmtQty: fmtQty, page: page, coins: coins, display: display, MAG7: MAG7,
  };
})(typeof window !== 'undefined' ? window : globalThis);
