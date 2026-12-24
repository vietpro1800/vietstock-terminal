// Trang Coin (tiền mã hóa): hàm thuần, không đụng DOM, không gọi mạng. Chạy được cả trong Node (kiểm thử: node tests/crypto.test.js).
// Lấy dữ liệu: VST.CryptoSource trong data.js (CoinGecko, Binance, alternative.me).
//   normalizeMarkets(json)   — /coins/markets của CoinGecko → hàng coin gọn.
//   parseGlobal / parseTrending / parseFearGreed / parseFunding / parseOpenInterest — đọc các API còn lại.
//   binancePair / chartSymbol — mã cặp USDT trên Binance và mã mở ở Đồ thị kỹ thuật (stablecoin, token gói → null).
//   applyTicker(rows, ticks) — áp giá realtime (miniTicker Binance) vào hàng coin.
//   movers, heatmapGroups, bucket, sortRows, filterRows, convert, sparkPath, định dạng số kiểu Việt Nam.
(function (root) {
  const VST = root.VST = root.VST || {};

  // ---------- Phân loại ----------
  // Stablecoin (neo theo tiền pháp định): không có biểu đồ, không áp giá realtime, bỏ khỏi bản đồ nhiệt và top tăng/giảm.
  const STABLE = new Set(['USDT', 'USDC', 'DAI', 'FDUSD', 'USDE', 'USDS', 'PYUSD', 'TUSD', 'USD1', 'USDD', 'FRAX', 'RLUSD',
    'BUSD', 'USDTB', 'GHO', 'LUSD', 'EURC', 'USD0', 'SUSDE', 'SUSDS', 'BFUSD', 'USDF', 'USDG', 'USDX', 'USDP', 'GUSD',
    'USDB', 'CRVUSD', 'DOLA', 'USDY', 'BUIDL', 'USDO', 'USR', 'USDA', 'EURS', 'EURT', 'USTC', 'FXUSD', 'AUSD', 'USDL', 'SYRUPUSDC']);
  // Token gói / staking (giá bám BTC, ETH, SOL…): bỏ khỏi bản đồ nhiệt, không có biểu đồ riêng.
  const WRAPPED = new Set(['WBTC', 'WETH', 'STETH', 'WSTETH', 'WEETH', 'EETH', 'CBBTC', 'RETH', 'METH', 'CBETH', 'LBTC',
    'SOLVBTC', 'JITOSOL', 'MSOL', 'BNSOL', 'JUPSOL', 'BBSOL', 'BTCB', 'RSETH', 'EZETH', 'OSETH', 'SWETH', 'TBTC', 'CLBTC',
    'WBETH', 'SAVAX', 'WBNB', 'WTRX', 'WAVAX', 'WSOL', 'BETH', 'FBTC', 'PUFETH', 'LSETH', 'STHYPE', 'KHYPE', 'WHYPE']);

  // Nhóm cho bản đồ nhiệt (top ~60 theo vốn hóa). Mã không có trong bảng → "Khác".
  const CATEGORIES = [
    { id: 'btc', name: 'Bitcoin', symbols: ['BTC'] },
    { id: 'eth', name: 'Ethereum', symbols: ['ETH'] },
    { id: 'l1', name: 'Layer 1', symbols: ['SOL', 'XRP', 'ADA', 'TRX', 'AVAX', 'TON', 'DOT', 'NEAR', 'APT', 'SUI', 'ICP', 'ETC', 'LTC',
      'BCH', 'XLM', 'HBAR', 'ATOM', 'ALGO', 'KAS', 'SEI', 'INJ', 'XMR', 'VET', 'EGLD', 'FTM', 'S', 'HYPE', 'XTZ', 'EOS', 'BSV',
      'ZEC', 'DASH', 'NEO', 'IOTA', 'BERA', 'CORE', 'FLOW', 'MINA', 'KAIA', 'XDC', 'TIA', 'CFX', 'ROSE', 'ZIL', 'XEC', 'QTUM'] },
    { id: 'l2', name: 'Layer 2', symbols: ['ARB', 'OP', 'POL', 'MATIC', 'MNT', 'IMX', 'STX', 'STRK', 'ZK', 'METIS', 'LRC', 'SKL', 'CELO'] },
    { id: 'cex', name: 'Token sàn', symbols: ['BNB', 'OKB', 'LEO', 'CRO', 'KCS', 'GT', 'BGB', 'HT', 'WBT', 'MX'] },
    { id: 'defi', name: 'DeFi', symbols: ['UNI', 'AAVE', 'MKR', 'SKY', 'LDO', 'CRV', 'JUP', 'PENDLE', 'ENA', 'RAY', 'CAKE', 'COMP',
      'SNX', 'DYDX', '1INCH', 'SUSHI', 'GMX', 'ONDO', 'JTO', 'MORPHO', 'ETHFI', 'EIGEN', 'RUNE', 'AERO', 'CVX', 'BAL', 'SYRUP'] },
    { id: 'ai', name: 'AI & hạ tầng', symbols: ['LINK', 'TAO', 'FET', 'RENDER', 'RNDR', 'GRT', 'FIL', 'AR', 'THETA', 'WLD', 'VIRTUAL',
      'AKT', 'AIOZ', 'IO', 'PYTH', 'QNT', 'HNT', 'IP', 'JASMY', 'ENS', 'TRAC'] },
    { id: 'meme', name: 'Meme', symbols: ['DOGE', 'SHIB', 'PEPE', 'BONK', 'WIF', 'FLOKI', 'TRUMP', 'FARTCOIN', 'BRETT', 'POPCAT',
      'MEW', 'PENGU', 'SPX', 'MOG', 'NEIRO', 'TURBO', 'BOME', 'PNUT', 'BABYDOGE'] },
    { id: 'gold', name: 'Vàng mã hóa', symbols: ['PAXG', 'XAUT'] },
  ];
  const CAT_OF = {};
  CATEGORIES.forEach(function (c) { c.symbols.forEach(function (s) { CAT_OF[s] = c.id; }); });
  const OTHER = { id: 'other', name: 'Khác' };

  function isStable(sym) { return STABLE.has(String(sym || '').toUpperCase()); }
  function isWrapped(sym) { return WRAPPED.has(String(sym || '').toUpperCase()); }
  function category(sym) {
    const s = String(sym || '').toUpperCase();
    if (isStable(s)) return { id: 'stable', name: 'Stablecoin' };
    if (isWrapped(s)) return { id: 'wrapped', name: 'Token gói & staking' };
    const id = CAT_OF[s];
    return id ? CATEGORIES.find((c) => c.id === id) : OTHER;
  }

  // ---------- Đọc dữ liệu ----------

  function num(v) {
    if (v == null || v === '') return null;
    const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,\s]/g, ''));
    return isFinite(x) ? x : null;
  }

  // CoinGecko /coins/markets (sparkline=true, price_change_percentage=1h,24h,7d).
  function normalizeMarkets(json) {
    if (!Array.isArray(json)) return [];
    const out = [];
    json.forEach(function (c) {
      if (!c || !c.id || !c.symbol) return;
      const spark = c.sparkline_in_7d && Array.isArray(c.sparkline_in_7d.price)
        ? c.sparkline_in_7d.price.map(num).filter((v) => v != null) : [];
      out.push({
        id: String(c.id),
        symbol: String(c.symbol).toUpperCase(),
        name: String(c.name || c.symbol),
        image: typeof c.image === 'string' && /^https:\/\//.test(c.image) ? c.image : '',
        rank: num(c.market_cap_rank),
        price: num(c.current_price),
        chg1h: num(c.price_change_percentage_1h_in_currency),
        chg24h: num(c.price_change_percentage_24h_in_currency != null ? c.price_change_percentage_24h_in_currency : c.price_change_percentage_24h),
        chg7d: num(c.price_change_percentage_7d_in_currency),
        cap: num(c.market_cap),
        vol: num(c.total_volume),
        spark: spark,
        high24: num(c.high_24h),
        low24: num(c.low_24h),
        ath: num(c.ath),
        athChg: num(c.ath_change_percentage),
        supply: num(c.circulating_supply),
        maxSupply: num(c.max_supply),
      });
    });
    return out;
  }

  // CoinLore /tickers (dự phòng khi CoinGecko từ chối) → cùng dạng normalizeMarkets; không có ảnh, đường 7 ngày, đỉnh lịch sử.
  // id đổi về id CoinGecko cho các coin lớn để danh mục theo dõi và cảnh báo giá đã lưu vẫn khớp.
  const LORE_ID = { BNB: 'binancecoin', XRP: 'ripple', AVAX: 'avalanche-2', TON: 'the-open-network', HBAR: 'hedera-hashgraph', NEAR: 'near',
    SHIB: 'shiba-inu', LINK: 'chainlink', DOT: 'polkadot', POL: 'polygon-ecosystem-token', LEO: 'leo-token', OKB: 'okb', CRO: 'crypto-com-chain',
    ICP: 'internet-computer', TRX: 'tron', XLM: 'stellar', WBTC: 'wrapped-bitcoin', DAI: 'dai', ATOM: 'cosmos', FIL: 'filecoin', INJ: 'injective-protocol',
    ARB: 'arbitrum', OP: 'optimism', IMX: 'immutable-x', APT: 'aptos', SUI: 'sui', TAO: 'bittensor', HYPE: 'hyperliquid', ENA: 'ethena', ONDO: 'ondo-finance',
    WLD: 'worldcoin-wld', RENDER: 'render-token', FET: 'fetch-ai', KAS: 'kaspa', BGB: 'bitget-token', GT: 'gatechain-token', XTZ: 'tezos', ALGO: 'algorand' };
  function normalizeCoinlore(json) {
    const list = (json && json.data) || [];
    if (!Array.isArray(list)) return [];
    const n = (v) => (v == null || v === '' ? null : num(Number(v)));
    const seen = {};
    return list.filter((c) => c && c.symbol && n(c.price_usd) > 0).map(function (c, i) {
      const symbol = String(c.symbol).toUpperCase();
      let id = (!seen[symbol] && LORE_ID[symbol]) || String(c.nameid || symbol.toLowerCase());
      seen[symbol] = true;
      return {
        id: id, symbol: symbol, name: String(c.name || symbol), image: '', rank: n(c.rank) || i + 1, price: n(c.price_usd),
        chg1h: n(c.percent_change_1h), chg24h: n(c.percent_change_24h), chg7d: n(c.percent_change_7d), cap: n(c.market_cap_usd), vol: n(c.volume24),
        spark: [], high24: null, low24: null, ath: null, athChg: null, supply: n(c.csupply), maxSupply: n(c.msupply),
      };
    });
  }
  function parseCoinloreGlobal(json) {
    const d = Array.isArray(json) ? json[0] : null;
    if (!d || !(Number(d.total_mcap) > 0)) return null;
    const n = (v) => (v == null || v === '' ? null : num(Number(v)));
    return { cap: n(d.total_mcap), vol: n(d.total_volume), capChg24h: n(d.mcap_change), btcDom: n(d.btc_d), ethDom: n(d.eth_d),
      coins: n(d.coins_count), markets: null, time: null };
  }

  // CoinGecko /global → tổng vốn hóa, KL 24h, tỷ trọng BTC/ETH (%), số coin, số sàn.
  function parseGlobal(json) {
    const d = json && json.data ? json.data : json;
    if (!d || !d.total_market_cap) return null;
    const pct = d.market_cap_percentage || {};
    return {
      cap: num(d.total_market_cap.usd),
      vol: num(d.total_volume && d.total_volume.usd),
      capChg24h: num(d.market_cap_change_percentage_24h_usd),
      btcDom: num(pct.btc),
      ethDom: num(pct.eth),
      coins: num(d.active_cryptocurrencies),
      markets: num(d.markets),
      time: d.updated_at ? num(d.updated_at) * 1000 : null,
    };
  }

  // CoinGecko /search/trending → coin đang được tìm nhiều (giá theo USD nếu có).
  function parseTrending(json) {
    const coins = json && Array.isArray(json.coins) ? json.coins : [];
    return coins.map(function (w) {
      const it = (w && w.item) || {};
      const d = it.data || {};
      const ch = d.price_change_percentage_24h;
      return {
        id: String(it.id || ''),
        symbol: String(it.symbol || '').toUpperCase(),
        name: String(it.name || it.symbol || ''),
        thumb: typeof (it.small || it.thumb) === 'string' && /^https:\/\//.test(it.small || it.thumb) ? (it.small || it.thumb) : '',
        rank: num(it.market_cap_rank),
        price: num(d.price),
        chg24h: ch && typeof ch === 'object' ? num(ch.usd) : num(ch),
        cap: num(d.market_cap),
        vol: num(d.total_volume),
      };
    }).filter((c) => c.id && c.symbol);
  }

  // Chỉ số Sợ hãi & Tham lam: mức theo điểm 0–100 (khoảng của CoinMarketCap/alternative.me).
  const FNG_LEVELS = [
    { max: 24, level: 'xf', label: 'Sợ hãi tột độ' },
    { max: 44, level: 'f', label: 'Sợ hãi' },
    { max: 55, level: 'n', label: 'Trung lập' },
    { max: 75, level: 'g', label: 'Tham lam' },
    { max: 100, level: 'xg', label: 'Tham lam tột độ' },
  ];
  const FNG_CLASS = { 'extreme fear': 'xf', fear: 'f', neutral: 'n', greed: 'g', 'extreme greed': 'xg' };

  function fearGreedLabel(value, classification) {
    const byClass = classification && FNG_CLASS[String(classification).toLowerCase()];
    if (byClass) return { level: byClass, label: FNG_LEVELS.find((l) => l.level === byClass).label };
    const v = num(value);
    if (v == null) return { level: '', label: '—' };
    const lv = FNG_LEVELS.find((l) => v <= l.max) || FNG_LEVELS[FNG_LEVELS.length - 1];
    return { level: lv.level, label: lv.label };
  }

  // alternative.me /fng/?limit=N → [{ value, time (ms), label, level }] mới nhất trước.
  function parseFearGreed(json) {
    const data = json && Array.isArray(json.data) ? json.data : [];
    return data.map(function (d) {
      const v = num(d.value);
      const t = num(d.timestamp);
      if (v == null || t == null) return null;
      const l = fearGreedLabel(v, d.value_classification);
      return { value: v, time: t * 1000, label: l.label, level: l.level };
    }).filter(Boolean).sort((a, b) => b.time - a.time);
  }

  // Binance USDⓈ-M /fapi/v1/premiumIndex (mảng mọi hợp đồng) → { 'BTCUSDT': { rate (tỷ lệ, 0.0001 = 0,01%), mark, index, nextTime } }.
  function parseFunding(json) {
    const arr = Array.isArray(json) ? json : json ? [json] : [];
    const out = {};
    arr.forEach(function (x) {
      if (!x || !x.symbol) return;
      out[x.symbol] = {
        rate: num(x.lastFundingRate),
        mark: num(x.markPrice),
        index: num(x.indexPrice),
        nextTime: num(x.nextFundingTime),
        time: num(x.time),
      };
    });
    return out;
  }

  // Binance /fapi/v1/openInterest?symbol= → { symbol, oi (số coin), time }.
  function parseOpenInterest(json) {
    if (!json || !json.symbol) return null;
    const oi = num(json.openInterest);
    return oi == null ? null : { symbol: json.symbol, oi: oi, time: num(json.time) };
  }

  // ---------- Mã giao dịch ----------

  function binancePair(symbol) {
    const s = String(symbol || '').toUpperCase();
    if (!/^[A-Z0-9]{1,15}$/.test(s) || isStable(s) || isWrapped(s)) return null;
    return s + 'USDT';
  }

  // Mã mở ở Đồ thị kỹ thuật: BTC, ETH dùng mã có sẵn (BTCUSD, ETHUSD); coin khác = cặp USDT Binance.
  // known (tùy chọn): tập cặp Binance đã thấy (từ luồng giá) — có thì chỉ trả mã khi cặp tồn tại.
  function chartSymbol(symbol, known) {
    const s = String(symbol || '').toUpperCase();
    if (s === 'BTC') return 'BTCUSD';
    if (s === 'ETH') return 'ETHUSD';
    const pair = binancePair(s);
    if (!pair) return null;
    if (known && !known.has(pair)) return null;
    return pair;
  }

  // Áp giá miniTicker Binance ({ s, c, o, h, l, q }) vào hàng coin. Giá lệch > 25% so với giá CoinGecko bị bỏ
  // (trùng ký hiệu giữa 2 coin khác nhau). Vốn hóa đổi theo tỷ lệ giá. Trả về [{ id, dir: 1 | -1 | 0 }] các hàng đã đổi.
  function applyTicker(rows, ticks) {
    const list = Array.isArray(ticks) ? ticks : ticks ? [ticks] : [];
    if (!list.length || !rows || !rows.length) return [];
    const byPair = {};
    list.forEach(function (t) { if (t && t.s) byPair[t.s] = t; });
    const changed = [];
    rows.forEach(function (r) {
      const pair = binancePair(r.symbol);
      const t = pair && byPair[pair];
      if (!t) return;
      const c = num(t.c), o = num(t.o);
      if (!(c > 0)) return;
      const old = r.price;
      if (old > 0 && Math.abs(c / old - 1) > 0.25 && !r.live) return;
      const dir = old > 0 ? (c > old ? 1 : c < old ? -1 : 0) : 0;
      if (old > 0 && r.cap > 0) r.cap = r.cap * c / old;
      r.price = c;
      if (o > 0) r.chg24h = (c / o - 1) * 100;
      const h = num(t.h), l = num(t.l), q = num(t.q);
      if (h > 0) r.high24 = h;
      if (l > 0) r.low24 = l;
      if (q > 0) r.pairVol = q;
      r.live = true;
      changed.push({ id: r.id, dir: dir });
    });
    return changed;
  }

  // ---------- Thống kê ----------

  // Top tăng / giảm 24h: bỏ stablecoin, token gói và coin KL 24h < minVol (USD).
  function movers(rows, n, minVol) {
    const pool = (rows || []).filter(function (r) {
      return r.chg24h != null && isFinite(r.chg24h) && !isStable(r.symbol) && !isWrapped(r.symbol) && (r.vol || 0) >= (minVol || 0);
    });
    const up = pool.filter((r) => r.chg24h > 0).sort((a, b) => b.chg24h - a.chg24h).slice(0, n);
    const down = pool.filter((r) => r.chg24h < 0).sort((a, b) => a.chg24h - b.chg24h).slice(0, n);
    return { up: up, down: down };
  }

  // Nhóm cho VST.heatmap.layout: diện tích = vốn hóa. opts.n: số coin (theo vốn hóa), opts.all: giữ stablecoin + token gói.
  function heatmapGroups(rows, opts) {
    opts = opts || {};
    const n = opts.n || 60;
    const pick = (rows || []).filter(function (r) {
      return r.cap > 0 && (opts.all || (!isStable(r.symbol) && !isWrapped(r.symbol)));
    }).sort((a, b) => b.cap - a.cap).slice(0, n);
    const groups = [];
    const byId = {};
    pick.forEach(function (r) {
      const c = category(r.symbol);
      let g = byId[c.id];
      if (!g) { g = byId[c.id] = { id: c.id, name: c.name, items: [] }; groups.push(g); }
      g.items.push({ id: r.id, value: r.cap, row: r });
    });
    return groups;
  }

  // Ngưỡng % cho mức màu theo kỳ (biến động 7 ngày lớn hơn 1 giờ).
  const STEPS = { chg1h: [0.3, 0.8, 1.5, 3], chg24h: [1, 2.5, 5, 9], chg7d: [2, 5, 10, 20] };

  // Mức màu: 'z' đứng giá, 'u1'…'u5' tăng, 'd1'…'d5' giảm, '' thiếu số liệu.
  function bucket(pct, key) {
    if (pct == null || !isFinite(pct)) return '';
    const steps = STEPS[key] || STEPS.chg24h;
    const a = Math.abs(pct);
    if (a < 0.005) return 'z';
    let lv = 1;
    for (const s of steps) if (a >= s) lv++;
    return (pct > 0 ? 'u' : 'd') + lv;
  }

  // Bỏ dấu tiếng Việt, chữ thường (tìm kiếm).
  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
  }

  // Lọc theo ô tìm (tên, ký hiệu, không dấu) và danh mục theo dõi (watch: Set id coin) nếu onlyWatch.
  function filterRows(rows, q, watch, onlyWatch) {
    const f = fold(q);
    return (rows || []).filter(function (r) {
      if (onlyWatch && !(watch && watch.has(r.id))) return false;
      if (!f) return true;
      return fold(r.symbol).indexOf(f) >= 0 || fold(r.name).indexOf(f) >= 0 || fold(r.id).indexOf(f) >= 0;
    });
  }

  // Sắp xếp: key ∈ rank, name, price, chg1h, chg24h, chg7d, cap, vol; dir 1 tăng dần, -1 giảm dần. Ô trống luôn xuống cuối.
  function sortRows(rows, key, dir) {
    const d = dir === -1 ? -1 : 1;
    const out = (rows || []).slice();
    out.sort(function (a, b) {
      if (key === 'name') return d * String(a.name).localeCompare(String(b.name), 'vi');
      const x = a[key], y = b[key];
      const nx = x == null || !isFinite(x), ny = y == null || !isFinite(y);
      if (nx || ny) return nx === ny ? 0 : nx ? 1 : -1;
      return d * (x - y) || ((a.rank || 1e9) - (b.rank || 1e9));
    });
    return out;
  }

  // Quy đổi: prices = { USD: 1 (mặc định), VND: số đồng / 1 USD, <ký hiệu coin>: giá USD }. Trả về null nếu thiếu giá.
  function convert(amount, from, to, prices) {
    const a = num(amount);
    const p = prices || {};
    const usd = function (k) { const v = num(k === 'USD' && p.USD == null ? 1 : p[k]); return k === 'VND' ? (v > 0 ? 1 / v : null) : v; };
    const pf = usd(from), pt = usd(to);
    if (a == null || !(pf > 0) || !(pt > 0)) return null;
    return a * pf / pt;
  }

  // Đọc số người dùng gõ: "1.234,5" → 1234.5; "0.5" → 0.5; "26.300" (một dấu chấm + 3 chữ số) → 26300; "1,5" → 1.5.
  function parseNum(s) {
    let t = String(s == null ? '' : s).replace(/[\s_]/g, '').replace(/[đ$₫]/gi, '');
    if (!t) return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(/,/g, '.');
    else if ((t.match(/\./g) || []).length > 1 || /^-?[1-9]\d*\.\d{3}$/.test(t)) t = t.replace(/\./g, ''); // "0.125" luôn là số lẻ, không phải 125
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    const v = parseFloat(t);
    return isFinite(v) ? v : null;
  }

  // Đường SVG cho dãy giá (biểu đồ nhỏ 7 ngày): tối đa maxPts điểm, đỉnh ở trên. Thiếu số liệu → ''.
  function sparkPath(values, w, h, maxPts) {
    const v = (values || []).filter((x) => x != null && isFinite(x));
    if (v.length < 2 || !(w > 0) || !(h > 0)) return '';
    const m = Math.max(2, maxPts || 60);
    let pts = v;
    if (v.length > m) {
      pts = [];
      for (let i = 0; i < m; i++) pts.push(v[Math.round(i * (v.length - 1) / (m - 1))]);
    }
    let lo = Infinity, hi = -Infinity;
    pts.forEach(function (x) { if (x < lo) lo = x; if (x > hi) hi = x; });
    const span = hi - lo || 1;
    const pad = 1;
    const r1 = (x) => Math.round(x * 10) / 10;
    return pts.map(function (x, i) {
      const px = (i / (pts.length - 1)) * w;
      const py = pad + (1 - (x - lo) / span) * (h - 2 * pad);
      return (i ? 'L' : 'M') + r1(px) + ' ' + r1(py);
    }).join('');
  }

  // ---------- Định dạng số (kiểu Việt Nam: . nghìn, , thập phân) — tự viết để không phụ thuộc ICU ----------

  function fmtNum(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    const d = dp == null ? 0 : dp;
    const neg = v < 0;
    const s = Math.abs(v).toFixed(d);
    const parts = s.split('.');
    const int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg && +s !== 0 ? '-' : '') + int + (parts[1] ? ',' + parts[1] : '');
  }

  // Số chữ số thập phân cho giá USD: ≥ 1000 → 2, ≥ 1 → 2 (≥ 100: 2), ≥ 0,01 → 4, nhỏ hơn → 4 chữ số có nghĩa.
  function priceDecimals(v) {
    const a = Math.abs(v);
    if (!(a > 0)) return 2;
    if (a >= 1) return 2;
    if (a >= 0.01) return 4;
    return Math.min(12, Math.ceil(-Math.log10(a)) + 3);
  }

  function fmtPrice(v) {
    if (v == null || !isFinite(v)) return '—';
    return fmtNum(v, priceDecimals(v));
  }

  // Số lượng (quy đổi): đủ chữ số có nghĩa, bỏ số 0 thừa sau dấu phẩy. 0,01 BTC → "0,01"; 1234,5 → "1.234,5".
  function fmtQty(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    const dp = a >= 1000 ? 2 : Math.min(10, priceDecimals(v) + 2);
    return fmtNum(v, dp).replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');
  }

  function fmtUsd(v) { return v == null || !isFinite(v) ? '—' : '$' + fmtPrice(v); }

  // Số lớn: "1,23 nghìn tỷ", "412,5 tỷ", "980 triệu"; unit (tùy chọn) nối thêm, ví dụ "USD".
  function fmtBig(v, unit) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    const u = unit ? ' ' + unit : '';
    if (a >= 1e12) return fmtNum(v / 1e12, 2) + ' nghìn tỷ' + u;
    if (a >= 1e9) return fmtNum(v / 1e9, a >= 1e11 ? 1 : 2) + ' tỷ' + u;
    if (a >= 1e6) return fmtNum(v / 1e6, a >= 1e8 ? 0 : 1) + ' triệu' + u;
    if (a >= 1e3) return fmtNum(v / 1e3, 1) + ' nghìn' + u;
    return fmtNum(v, 0) + u;
  }

  function fmtPct(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    const d = dp == null ? 2 : dp;
    return (v > 0 && Number(v.toFixed(d)) > 0 ? '+' : '') + fmtNum(Number(v.toFixed(d)) === 0 ? 0 : v, d) + '%'; // 0,00% không kèm dấu
  }

  function fmtVnd(v) { return v == null || !isFinite(v) ? '—' : fmtNum(v, v !== 0 && Math.abs(v) < 1 ? 4 : 0) + ' đ'; }

  function sign(v) { return v == null || !isFinite(v) ? '' : v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'ref'; }

  // Thống kê chi tiết một coin (hộp chi tiết): định giá pha loãng hoàn toàn, % cung lưu hành, KL/vốn hóa,
  // vị trí giá trong biên 24 giờ (0 = thấp nhất, 1 = cao nhất), cần tăng bao nhiêu % để về đỉnh lịch sử.
  function stats(row) {
    if (!row) return null;
    const ok = (v) => v != null && isFinite(v);
    const price = row.price;
    const range = ok(row.high24) && ok(row.low24) && row.high24 > row.low24 && ok(price)
      ? Math.max(0, Math.min(1, (price - row.low24) / (row.high24 - row.low24))) : null;
    return {
      fdv: ok(row.maxSupply) && row.maxSupply > 0 && ok(price) ? row.maxSupply * price : null,
      supplyPct: ok(row.supply) && ok(row.maxSupply) && row.maxSupply > 0 ? Math.min(1, row.supply / row.maxSupply) : null,
      volCap: ok(row.vol) && ok(row.cap) && row.cap > 0 ? row.vol / row.cap : null,
      range: range,
      toAth: ok(row.ath) && ok(price) && price > 0 && row.ath > price ? (row.ath / price - 1) * 100 : ok(row.ath) && ok(price) ? 0 : null,
    };
  }

  // ---------- Toàn thị trường (thẻ đầu trang Coin) ----------
  // Vốn hóa cộng dồn của các coin trong bảng theo từng giờ 7 ngày qua, dựng từ đường giá 7 ngày (sparkline) của CoinGecko:
  // vốn hóa coin lúc t ≈ vốn hóa hiện tại × giá lúc t / giá hiện tại (lượng coin lưu hành coi như không đổi trong 7 ngày).
  // Các đường giá dài ngắn khác nhau được canh theo điểm cuối; coin thiếu điểm đầu lấy giá đầu tiên có. Điểm cuối = tổng vốn hóa hiện tại.
  // → { values, times (ms), coins } hoặc null nếu không đủ dữ liệu. endMs: thời điểm cuối đường giá (lúc tải bảng).
  function capHistory(rows, endMs, stepMs) {
    const step = stepMs || 3600000;
    const list = (rows || []).filter(function (r) {
      return r && r.cap > 0 && r.price > 0 && Array.isArray(r.spark) && r.spark.length >= 2;
    });
    if (!list.length) return null;
    const L = list.reduce((m, r) => Math.max(m, r.spark.length), 0);
    const values = new Array(L + 1).fill(0);
    list.forEach(function (r) {
      const n = r.spark.length, off = L - n, k = r.cap / r.price;
      for (let j = 0; j < L; j++) {
        const p = r.spark[Math.max(0, j - off)];
        if (p > 0) values[j] += k * p;
      }
      values[L] += r.cap;
    });
    const end = endMs || Date.now();
    const times = values.map((v, j) => j === L ? end : end - (L - 1 - j) * step);
    times[L] = Math.max(times[L], times[L - 1]);
    return { values: values, times: times, coins: list.length };
  }

  // Cơ cấu tổng vốn hóa thị trường: Bitcoin, Ethereum (tỷ trọng CoinGecko), stablecoin và altcoin khác trong bảng, phần ngoài bảng.
  // → [{ id, name, pct }] (tổng 100) hoặc [] nếu thiếu tổng vốn hóa.
  function composition(rows, g) {
    if (!g || !(g.cap > 0)) return [];
    let stable = 0, alt = 0;
    (rows || []).forEach(function (r) {
      if (!r || !(r.cap > 0) || r.symbol === 'BTC' || r.symbol === 'ETH') return;
      if (isStable(r.symbol)) stable += r.cap; else alt += r.cap;
    });
    const btc = Math.max(0, g.btcDom || 0), eth = Math.max(0, g.ethDom || 0);
    const st = Math.min(Math.max(0, 100 - btc - eth), stable / g.cap * 100);
    const al = Math.min(Math.max(0, 100 - btc - eth - st), alt / g.cap * 100);
    const rest = Math.max(0, 100 - btc - eth - st - al);
    return [
      { id: 'btc', name: 'Bitcoin', pct: btc },
      { id: 'eth', name: 'Ethereum', pct: eth },
      { id: 'stable', name: 'Stablecoin', pct: st },
      { id: 'alt', name: 'Altcoin trong top', pct: al },
      { id: 'rest', name: 'Coin còn lại', pct: rest },
    ];
  }

  // Độ rộng thị trường trong bảng (bỏ stablecoin, token gói): số coin tăng / giảm / gần như đứng theo key (chg24h, chg7d…).
  function breadth(rows, key) {
    const k = key || 'chg24h';
    const out = { up: 0, down: 0, flat: 0, total: 0 };
    (rows || []).forEach(function (r) {
      if (!r || isStable(r.symbol) || isWrapped(r.symbol)) return;
      const v = r[k];
      if (v == null || !isFinite(v)) return;
      out.total++;
      if (v > 0.05) out.up++; else if (v < -0.05) out.down++; else out.flat++;
    });
    return out;
  }

  // Hiệu suất theo nhóm (CATEGORIES, bỏ Bitcoin / Ethereum / vàng mã hóa vì một mã): % thay đổi trung bình theo vốn hóa
  // của 24 giờ và 7 ngày, số coin trong bảng. Chỉ nhóm có ≥ minCoins coin. Xếp từ tăng mạnh nhất (24 giờ).
  function categoryPerf(rows, minCoins) {
    const min = minCoins || 2;
    const acc = {};
    (rows || []).forEach(function (r) {
      if (!r || !(r.cap > 0)) return;
      const id = CAT_OF[String(r.symbol || '').toUpperCase()];
      if (!id || id === 'btc' || id === 'eth' || id === 'gold') return;
      const a = acc[id] || (acc[id] = { w24: 0, s24: 0, w7: 0, s7: 0, n: 0 });
      a.n++;
      if (r.chg24h != null && isFinite(r.chg24h)) { a.w24 += r.cap; a.s24 += r.cap * r.chg24h; }
      if (r.chg7d != null && isFinite(r.chg7d)) { a.w7 += r.cap; a.s7 += r.cap * r.chg7d; }
    });
    return CATEGORIES.filter((c) => acc[c.id] && acc[c.id].n >= min).map(function (c) {
      const a = acc[c.id];
      return { id: c.id, name: c.name, n: a.n, chg24h: a.w24 > 0 ? a.s24 / a.w24 : null, chg7d: a.w7 > 0 ? a.s7 / a.w7 : null };
    }).sort((a, b) => (b.chg24h == null ? -1e9 : b.chg24h) - (a.chg24h == null ? -1e9 : a.chg24h));
  }

  VST.crypto = {
    STABLE: STABLE, WRAPPED: WRAPPED, CATEGORIES: CATEGORIES, STEPS: STEPS, FNG_LEVELS: FNG_LEVELS,
    isStable: isStable, isWrapped: isWrapped, category: category,
    normalizeMarkets: normalizeMarkets, normalizeCoinlore: normalizeCoinlore, parseCoinloreGlobal: parseCoinloreGlobal, parseGlobal: parseGlobal, parseTrending: parseTrending,
    fearGreedLabel: fearGreedLabel, parseFearGreed: parseFearGreed, parseFunding: parseFunding, parseOpenInterest: parseOpenInterest,
    binancePair: binancePair, chartSymbol: chartSymbol, applyTicker: applyTicker,
    movers: movers, heatmapGroups: heatmapGroups, bucket: bucket, fold: fold, filterRows: filterRows, sortRows: sortRows,
    convert: convert, parseNum: parseNum, sparkPath: sparkPath, stats: stats,
    capHistory: capHistory, composition: composition, breadth: breadth, categoryPerf: categoryPerf,
    fmtNum: fmtNum, fmtPrice: fmtPrice, fmtUsd: fmtUsd, fmtQty: fmtQty, fmtBig: fmtBig, fmtPct: fmtPct, fmtVnd: fmtVnd, priceDecimals: priceDecimals, sign: sign,
  };
})(typeof window !== 'undefined' ? window : globalThis);
