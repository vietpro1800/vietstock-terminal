// Danh mục mọi tài sản tìm được ở ô tìm mã Đồ thị kỹ thuật (kiểu TradingView): cổ phiếu VN, chỉ số, phái sinh,
// cặp tiền Forex, hàng hóa (vàng, dầu, khí), coin. Hàm thuần, không DOM, không mạng (chạy được trong Node).
// Mỗi mục: { symbol, name, type, exchange, src, …} với
//   type: 'stock' | 'index' | 'deriv' | 'fx' | 'commodity' | 'crypto' | 'us' (chứng khoán Mỹ: cổ phiếu, ETF, chỉ số; kind cho biết loại)
//   src:  'us' (chứng khoán Mỹ qua VST.UsSource, js/us-universe.js) | 'vn' (VNDirect) | 'binance' (nến Binance, pair = mã Binance) | 'ecb' (tỷ giá tham chiếu ECB qua Frankfurter, chỉ nến ngày)
//         | 'fred' (chuỗi ngày FRED qua VST.MacroSource, chỉ nến ngày) | 'sjc' (giá vàng miếng SJC trong nước qua VST.SjcGoldSource, chỉ nến ngày)
//         | 'ref' (bạc, bạch kim, palađi: tỷ giá tham chiếu tổng hợp Frankfurter v2, chỉ nến ngày).
// Coin: BTC → BTCUSD, ETH → ETHUSD (mã cũ trong VST.config.globalAssets), coin khác → mã cặp Binance "…USDT" (SOLUSDT).
// Danh sách coin đầy đủ nạp sau từ Binance (VST.WorldSource.cryptoList → setCryptoList); trước đó dùng TOP_COINS.
(function (root) {
  const VST = root.VST = root.VST || {};

  const TYPES = [
    { id: 'all', label: 'Tất cả' },
    { id: 'stock', label: 'Cổ phiếu' },
    { id: 'index', label: 'Chỉ số' },
    { id: 'deriv', label: 'Phái sinh' },
    { id: 'fx', label: 'Forex' },
    { id: 'commodity', label: 'Hàng hóa' },
    { id: 'crypto', label: 'Coin' },
    { id: 'us', label: 'Mỹ' },
  ];
  const TYPE_LABEL = {};
  TYPES.forEach(function (t) { TYPE_LABEL[t.id] = t.label; });

  const INDICES = [
    ['VNINDEX', 'VN-Index', 'HOSE'], ['VN30', 'VN30', 'HOSE'], ['HNX', 'HNX-Index', 'HNX'],
    ['HNX30', 'HNX30', 'HNX'], ['UPCOM', 'UPCoM-Index', 'UPCOM'],
  ];

  // Tên tiền tệ tiếng Việt (cho tên cặp).
  const CCY = {
    USD: 'Đô la Mỹ', EUR: 'Euro', JPY: 'Yên Nhật', GBP: 'Bảng Anh', CHF: 'Franc Thụy Sĩ', AUD: 'Đô la Úc', CAD: 'Đô la Canada',
    NZD: 'Đô la New Zealand', CNY: 'Nhân dân tệ', HKD: 'Đô la Hồng Kông', SGD: 'Đô la Singapore', KRW: 'Won Hàn Quốc',
    THB: 'Baht Thái', INR: 'Rupee Ấn Độ', IDR: 'Rupiah Indonesia', MYR: 'Ringgit Malaysia', PHP: 'Peso Philippines',
    MXN: 'Peso Mexico', TRY: 'Lira Thổ Nhĩ Kỳ', ZAR: 'Rand Nam Phi', BRL: 'Real Brazil', SEK: 'Krona Thụy Điển',
    NOK: 'Krone Na Uy', DKK: 'Krone Đan Mạch', PLN: 'Zloty Ba Lan',
  };
  // Cặp tiền có nến ngày từ tỷ giá tham chiếu ECB (Frankfurter hỗ trợ mọi đồng trong CCY). EURUSD giữ nguồn Binance (có nến phút).
  const FX_PAIRS = [
    'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD',
    'EURGBP', 'EURJPY', 'GBPJPY', 'EURCHF', 'AUDJPY', 'EURAUD', 'CADJPY', 'CHFJPY', 'GBPCHF', 'AUDNZD', 'EURCAD',
    'GBPAUD', 'NZDJPY', 'AUDCAD', 'EURNZD',
    'USDCNY', 'USDHKD', 'USDSGD', 'USDKRW', 'USDTHB', 'USDINR', 'USDIDR', 'USDMYR', 'USDPHP',
    'USDMXN', 'USDTRY', 'USDZAR', 'USDBRL', 'USDSEK', 'USDNOK', 'USDDKK', 'USDPLN',
  ];
  const FX_ALIASES = { EURUSD: ['EUR', 'FIBER'], GBPUSD: ['CABLE', 'GBP'], USDJPY: ['JPY', 'YEN'], AUDUSD: ['AUD', 'AUSSIE'], USDCHF: ['SWISSY'], USDCAD: ['LOONIE'], NZDUSD: ['KIWI'] };

  // Hàng hóa: vàng thế giới theo PAXG (Binance, có nến phút), vàng miếng SJC trong nước (triệu đồng/lượng, giá đóng cửa = giá tiệm mua vào,
  // nến có thêm ask = giá tiệm bán ra), dầu / khí theo FRED (giá giao ngay ngày, cập nhật trễ 1–2 ngày).
  const COMMODITIES = [
    { symbol: 'XAUUSD', name: 'Vàng (USD/ounce)', src: 'binance', pair: 'PAXGUSDT', decimals: 2, aliases: ['XAU', 'GOLD', 'VANG', 'VÀNG'], exchange: 'Binance PAXG' },
    { symbol: 'XAUSJC', name: 'Vàng SJC (triệu đồng/lượng)', src: 'sjc', decimals: 2, aliases: ['SJC', 'VANGSJC', 'VANGMIENG', 'VANGMIENGSJC'], exchange: 'SJC' },
    { symbol: 'XAGUSD', name: 'Bạc (USD/ounce)', src: 'ref', quote: 'XAG', decimals: 2, aliases: ['XAG', 'SILVER', 'BAC', 'BẠC'], exchange: 'Frankfurter' },
    { symbol: 'XPTUSD', name: 'Bạch kim (USD/ounce)', src: 'ref', quote: 'XPT', decimals: 1, aliases: ['XPT', 'PLATINUM', 'BACHKIM'], exchange: 'Frankfurter' },
    { symbol: 'XPDUSD', name: 'Palađi (USD/ounce)', src: 'ref', quote: 'XPD', decimals: 1, aliases: ['XPD', 'PALLADIUM', 'PALADI'], exchange: 'Frankfurter' },
    { symbol: 'USOIL', name: 'Dầu WTI (USD/thùng)', src: 'fred', fred: 'DCOILWTICO', decimals: 2, aliases: ['WTI', 'OIL', 'DAU', 'DẦU', 'CL'], exchange: 'FRED' },
    { symbol: 'UKOIL', name: 'Dầu Brent (USD/thùng)', src: 'fred', fred: 'DCOILBRENTEU', decimals: 2, aliases: ['BRENT', 'BRN'], exchange: 'FRED' },
    { symbol: 'NATGAS', name: 'Khí tự nhiên Henry Hub (USD/MMBtu)', src: 'fred', fred: 'DHHNGSP', decimals: 3, aliases: ['GAS', 'NG', 'KHI'], exchange: 'FRED' },
  ];

  // Coin hay tìm (theo vốn hóa) khi chưa nạp danh sách Binance; tên để tìm bằng chữ.
  const TOP_COINS = [
    ['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['BNB', 'BNB'], ['SOL', 'Solana'], ['XRP', 'XRP'], ['DOGE', 'Dogecoin'],
    ['ADA', 'Cardano'], ['TRX', 'TRON'], ['AVAX', 'Avalanche'], ['LINK', 'Chainlink'], ['TON', 'Toncoin'], ['SHIB', 'Shiba Inu'],
    ['DOT', 'Polkadot'], ['LTC', 'Litecoin'], ['BCH', 'Bitcoin Cash'], ['NEAR', 'NEAR Protocol'], ['UNI', 'Uniswap'],
    ['SUI', 'Sui'], ['APT', 'Aptos'], ['PEPE', 'Pepe'], ['ICP', 'Internet Computer'], ['ETC', 'Ethereum Classic'],
    ['XLM', 'Stellar'], ['HBAR', 'Hedera'], ['FIL', 'Filecoin'], ['ATOM', 'Cosmos'], ['ARB', 'Arbitrum'], ['OP', 'Optimism'],
    ['INJ', 'Injective'], ['AAVE', 'Aave'], ['TAO', 'Bittensor'], ['FET', 'Artificial Superintelligence'], ['RENDER', 'Render'],
    ['WLD', 'Worldcoin'], ['SEI', 'Sei'], ['TIA', 'Celestia'], ['ENA', 'Ethena'], ['ONDO', 'Ondo'], ['JUP', 'Jupiter'],
    ['WIF', 'dogwifhat'], ['BONK', 'Bonk'], ['FLOKI', 'Floki'], ['TRUMP', 'Official Trump'], ['PAXG', 'PAX Gold'],
  ];
  const STABLE = { USDT: 1, USDC: 1, FDUSD: 1, TUSD: 1, DAI: 1, USDP: 1, BUSD: 1, USDE: 1, EUR: 1, AEUR: 1, EURI: 1, XUSD: 1, USD1: 1 };

  let cryptoBases = TOP_COINS.map(function (c) { return c[0]; });
  const coinName = {};
  TOP_COINS.forEach(function (c) { coinName[c[0]] = c[1]; });

  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  }

  function fxDecimals(pair) {
    const q = pair.slice(3);
    if (['KRW', 'IDR'].indexOf(q) >= 0) return 1;
    if (['JPY', 'INR', 'PHP', 'THB', 'HUF'].indexOf(q) >= 0) return 3;
    return 5;
  }

  // ---------- Chứng khoán Mỹ (js/us-universe.js) ----------
  // Mục: { symbol (mã nội bộ, chỉ chữ và số), ticker (mã thật hiện cho người dùng), display, yahoo, name, type: 'us',
  //        kind: 'stock' | 'etf' | 'index', sector, sp500, ndx, exchange, src: 'us', decimals: 2 }.
  let usCache = null;
  const US_POPULAR = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO'];
  const US_INDEX_ALIASES = {
    SPX: ['SP500', 'S&P500', 'GSPC', 'US500'], NASDAQ: ['IXIC', 'COMP', 'NASDAQCOMPOSITE'], NDXUS: ['NDX', 'NASDAQ100', 'US100'],
    DJI: ['DOW', 'DOWJONES', 'US30', 'DJIA'], RUT: ['RUSSELL', 'RUSSELL2000'], VIXUS: ['VIX'], SOX: ['PHLX'],
  };
  // Chỉ số có mã nội bộ khác tên quen gọi (NDX, VIX trùng/gần mã VN nên lưu thêm đuôi US).
  const US_INDEX_TICKER = { NDXUS: 'NDX', VIXUS: 'VIX' };
  function usData() {
    const U = VST.usUniverse;
    if (!U) return null;
    if (usCache && usCache.src === U) return usCache;
    const by = {}, byTicker = {}, list = [];
    const sectorName = {};
    (U.sectors || []).forEach(function (x) { sectorName[x.id] = x.name; });
    const add = function (e) { by[e.symbol] = e; if (!byTicker[e.ticker]) byTicker[e.ticker] = e.symbol; list.push(e); };
    (U.indices || []).forEach(function (r) {
      const t = US_INDEX_TICKER[r[0]] || r[0];
      add({ symbol: r[0], ticker: t, display: t, yahoo: r[1], name: r[2], type: 'us', kind: 'index', exchange: 'Chỉ số Mỹ',
        src: 'us', decimals: 2, aliases: US_INDEX_ALIASES[r[0]] || [] });
    });
    (U.stocks || []).forEach(function (r) {
      add({ symbol: r[0], ticker: r[1], display: r[1], yahoo: r[1].replace(/\./g, '-'), name: r[2], type: 'us', kind: 'stock',
        sector: r[3], sectorName: sectorName[r[3]] || '', sp500: !!(r[4] & 1), ndx: !!(r[4] & 2), exchange: 'Mỹ', src: 'us', decimals: 2,
        aliases: r[0] !== r[1] ? [r[1].replace(/[.\-]/g, '')] : [] });
    });
    (U.etfs || []).forEach(function (r) {
      add({ symbol: r[0], ticker: r[1], display: r[1], yahoo: r[1], name: r[2], type: 'us', kind: 'etf', exchange: 'ETF Mỹ',
        src: 'us', decimals: 2, aliases: r[0] !== r[1] ? [r[1]] : [] });
    });
    Object.keys(US_INDEX_ALIASES).forEach(function (k) { US_INDEX_ALIASES[k].forEach(function (a) { if (!byTicker[a]) byTicker[a] = k; }); });
    usCache = { src: U, by: by, byTicker: byTicker, list: list };
    return usCache;
  }
  // Mục chứng khoán Mỹ theo mã nội bộ (null nếu không phải).
  function us(symbol) {
    const d = usData();
    return d ? d.by[String(symbol || '').toUpperCase()] || null : null;
  }
  // Tìm mã Mỹ theo tên công ty ("apple" → AAPL, "coca cola" → KO): tên bắt đầu bằng chữ gõ, rồi tới một từ trong tên bắt đầu bằng chữ gõ;
  // nhiều mã khớp cùng mức thì lấy mã đứng trước trong danh sách. Từ 3 ký tự. null nếu không có.
  function usByName(text) {
    const d = usData();
    const fold = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
    const q = fold(text);
    if (!d || q.length < 3) return null;
    let best = null, rank = 9;
    d.list.forEach(function (e) {
      const n = fold(e.name);
      const r = n === q ? 0 : n.indexOf(q) === 0 ? 1 : (' ' + n).indexOf(' ' + q) >= 0 ? 2 : 9;
      if (r < rank) { best = e; rank = r; } // cùng mức: giữ mã đứng trước trong danh sách (chỉ số, S&P 500 trước)
    });
    return rank < 9 ? best.symbol : null;
  }
  // Mã nội bộ của một ticker Mỹ (BRK.B, BRK-B, BRKB → BRKB; T → TUS; ^GSPC, SP500 → SPX). null nếu không có.
  function usFromTicker(t) {
    const d = usData();
    if (!d) return null;
    let s = String(t || '').toUpperCase().trim().replace(/^(NYSE|NASDAQ|AMEX|NYSEARCA|ARCA|BATS|US|CBOE|TVC|SP|DJ):/, '');
    if (s.charAt(0) === '^') {
      const y = s;
      const hit = d.list.filter(function (e) { return e.yahoo === y; })[0];
      return hit ? hit.symbol : null;
    }
    s = s.replace(/[\s/:\-_.&]/g, '');
    if (d.by[s] && d.by[s].ticker.replace(/[.\-]/g, '') === s) return s;
    return d.byTicker[s] || (d.by[s] ? s : null);
  }
  // Mã hiện cho người dùng: ticker thật với chứng khoán Mỹ (CATUS → CAT), còn lại giữ nguyên.
  function display(symbol) {
    const e = us(symbol);
    return e ? e.ticker : symbol;
  }
  // Danh sách mục Mỹ theo thứ tự hiện ở ô tìm mã: chỉ số, cổ phiếu vốn hóa lớn, ETF, cổ phiếu còn lại.
  function usList() {
    const d = usData();
    if (!d) return [];
    const pop = {};
    US_POPULAR.forEach(function (s) { pop[s] = 1; });
    const idx = d.list.filter(function (e) { return e.kind === 'index'; });
    const top = US_POPULAR.map(function (s) { return d.by[s]; }).filter(Boolean);
    const etf = d.list.filter(function (e) { return e.kind === 'etf'; });
    const rest = d.list.filter(function (e) { return e.kind === 'stock' && !pop[e.symbol]; });
    return idx.concat(top, etf, rest);
  }

  function cryptoSymbol(base) {
    if (base === 'BTC') return 'BTCUSD';
    if (base === 'ETH') return 'ETHUSD';
    return base + 'USDT';
  }

  function cryptoEntry(base) {
    return { symbol: cryptoSymbol(base), name: (coinName[base] || base) + ' / USDT', type: 'crypto', exchange: 'Binance',
      src: 'binance', pair: base + 'USDT', decimals: null, aliases: [base] };
  }

  // Mục tài sản thế giới theo mã (không gồm cổ phiếu / chỉ số / phái sinh VN). null nếu không phải.
  function world(symbol) {
    const r = worldRaw(symbol);
    if (!r) return null;
    const cfgA = ((VST.config && VST.config.globalAssets) || []).filter(function (x) { return x.symbol === r.symbol; })[0];
    // Từ khóa tin tức (tab Tin tức) và nhãn ngắn.
    const news = cfgA && cfgA.news ? cfgA.news
      : r.type === 'fx' ? ['tỷ giá', CCY[r.symbol.slice(0, 3)], CCY[r.symbol.slice(3)]].filter(Boolean).map(function (x) { return x.toLowerCase(); })
        : r.type === 'us' ? [r.ticker, r.name.replace(/ \(.*\)$/, '').replace(/,? (Inc\.?|Corp\.?|Corporation|Company|Co\.|plc|Ltd\.?|Holdings?)$/i, '')].filter(Boolean)
        : r.type === 'crypto' ? [r.symbol.replace(/USDT?$/, ''), (coinName[r.symbol.replace(/USDT?$/, '')] || '').toLowerCase(), 'tiền số'].filter(Boolean)
          : /OIL/.test(r.symbol) ? ['giá dầu', 'dầu thô', 'Brent', 'WTI', 'OPEC'] : r.symbol === 'NATGAS' ? ['khí đốt', 'khí tự nhiên', 'LNG'] : r.symbol === 'XAUSJC' ? ['giá vàng', 'vàng SJC', 'vàng miếng'] : [];
    return Object.assign({ label: (cfgA && cfgA.label) || r.display || r.symbol, news: news }, r);
  }

  function worldRaw(symbol) {
    symbol = String(symbol || '').toUpperCase();
    const cfgAssets = (VST.config && VST.config.globalAssets) || [];
    for (let i = 0; i < COMMODITIES.length; i++) if (COMMODITIES[i].symbol === symbol) return Object.assign({ type: 'commodity' }, COMMODITIES[i]);
    if (symbol === 'EURUSD') return { symbol: 'EURUSD', name: 'Euro / Đô la Mỹ', type: 'fx', exchange: 'Binance EURUSDT', src: 'binance', pair: 'EURUSDT', decimals: 4 };
    if (FX_PAIRS.indexOf(symbol) >= 0) {
      return { symbol: symbol, name: CCY[symbol.slice(0, 3)] + ' / ' + CCY[symbol.slice(3)], type: 'fx', exchange: 'ECB',
        src: 'ecb', base: symbol.slice(0, 3), quote: symbol.slice(3), decimals: fxDecimals(symbol) };
    }
    if (symbol === 'BTCUSD' || symbol === 'ETHUSD') {
      const a = cfgAssets.filter(function (x) { return x.symbol === symbol; })[0];
      const base = symbol.slice(0, 3);
      return { symbol: symbol, name: (a && a.name) || coinName[base], type: 'crypto', exchange: 'Binance', src: 'binance', pair: base + 'USDT', decimals: 2 };
    }
    const u = us(symbol);
    if (u) return u;
    const m = /^([A-Z0-9]{2,15})USDT$/.exec(symbol);
    if (m && !STABLE[m[1]]) return cryptoEntry(m[1]);
    // Tài sản khác khai báo trong config (nếu thêm sau).
    const a = cfgAssets.filter(function (x) { return x.symbol === symbol; })[0];
    if (a) return Object.assign({ type: 'commodity', src: 'binance', exchange: 'Binance' }, a);
    return null;
  }

  // Đổi cách gõ khác về mã chuẩn: "EUR/USD" → EURUSD, BTCUSDT → BTCUSD, GOLD → XAUUSD, SOL → SOLUSDT (khi không trùng mã VN),
  // AAPL → AAPL, BRK.B → BRKB, NYSE:CAT → CATUS (mã Mỹ; mã trùng mã VN gõ trơn thì ra mã VN).
  // prefer: 'crypto' (trang Coin: ưu tiên coin hơn mã Mỹ) | 'us' (trang Chứng khoán Mỹ: ưu tiên mã Mỹ, bỏ qua coin).
  function canonical(input, isVnSymbol, prefer) {
    const raw = String(input || '').toUpperCase().trim();
    // Tiền tố sàn Mỹ (NYSE:, NASDAQ:…) hoặc mã Yahoo (^GSPC) → mã Mỹ.
    if (/^(NYSE|NASDAQ|AMEX|NYSEARCA|ARCA|BATS|US|CBOE|TVC|SP|DJ):|^\^/.test(raw)) { const u0 = usFromTicker(raw); if (u0) return u0; }
    // Bỏ tiền tố sàn kiểu TradingView ("BINANCE:SOLUSDT", "FX:EURUSD") rồi bỏ dấu phân cách ("EUR/USD").
    if (prefer === 'us') { const u1 = usFromTicker(raw); if (u1) return u1; }
    let s = raw.replace(/^[A-Z_]+:/, '').replace(/[\s/:\-_.]/g, '');
    if (!s) return '';
    if (s === 'BTCUSDT') return 'BTCUSD';
    if (s === 'ETHUSDT') return 'ETHUSD';
    for (let i = 0; i < COMMODITIES.length; i++) {
      if (COMMODITIES[i].aliases.map(function (x) { return fold(x).toUpperCase(); }).indexOf(fold(s).toUpperCase()) >= 0) return COMMODITIES[i].symbol;
    }
    const cfgAssets = (VST.config && VST.config.globalAssets) || [];
    for (let i = 0; i < cfgAssets.length; i++) if ((cfgAssets[i].aliases || []).indexOf(s) >= 0) return cfgAssets[i].symbol;
    if (prefer !== 'us' && isVnSymbol && isVnSymbol(s)) return s;
    if (prefer !== 'crypto') {
      const u = usFromTicker(raw.replace(/^[A-Z_]+:/, ''));
      if (u && (prefer === 'us' || !(isVnSymbol && isVnSymbol(s)))) return u;
      if (prefer === 'us') return s;
    }
    if (/^[A-Z]{3}USD$/.test(s) && FX_PAIRS.indexOf(s) < 0 && s !== 'EURUSD' && cryptoBases.indexOf(s.slice(0, 3)) >= 0) return cryptoSymbol(s.slice(0, 3));
    if (cryptoBases.indexOf(s) >= 0 && s.length >= 2 && !(isVnSymbol && isVnSymbol(s))) return cryptoSymbol(s);
    return s;
  }

  // Danh mục đầy đủ. opts: { universe, derivatives: [{symbol,name}], globalAssets }.
  function catalog(opts) {
    opts = opts || {};
    const out = [];
    const X = VST.exchanges, stop = function (s) { const n = X ? X.indexNote(s) : ''; return n ? ' (' + n + ')' : ''; }; // chỉ số đã ngừng vẫn tìm và xem lịch sử được
    INDICES.forEach(function (x) { out.push({ symbol: x[0], name: x[1] + stop(x[0]), type: 'index', exchange: x[2] }); });
    ((opts.derivatives) || []).forEach(function (c) { out.push({ symbol: c.symbol, name: c.name, type: 'deriv', exchange: 'HNX' }); });
    const u = opts.universe;
    if (u && u.all) {
      u.all.forEach(function (s) {
        const i = u.info[s] || {};
        const cn = opts.names ? opts.names[s] : null, ind = i.industry || i.sector || '';
        out.push({ symbol: s, name: cn ? cn + (ind ? ' · ' + ind : '') : ind, type: 'stock', exchange: (i.exchange || '').toUpperCase() });
      });
    }
    FX_PAIRS.forEach(function (p) {
      const w = world(p);
      out.push(Object.assign({}, w, { aliases: FX_ALIASES[p] || [] }));
    });
    COMMODITIES.forEach(function (c) { out.push(Object.assign({ type: 'commodity' }, c)); });
    cryptoBases.forEach(function (b) { out.push(cryptoEntry(b)); });
    usList().forEach(function (e) { out.push(e); });
    return out;
  }

  // Danh sách mã Binance (ticker/price) → giữ cặp …USDT, bỏ stablecoin, token đòn bẩy (UP/DOWN/BULL/BEAR).
  function setCryptoList(pairs) {
    const seen = {};
    const top = TOP_COINS.map(function (c) { return c[0]; });
    const list = top.slice();
    top.forEach(function (b) { seen[b] = 1; });
    (pairs || []).forEach(function (p) {
      const m = /^([A-Z0-9]{2,15})USDT$/.exec(String(p));
      if (!m || seen[m[1]] || STABLE[m[1]] || /(UP|DOWN|BULL|BEAR)$/.test(m[1]) && m[1].length > 4) return;
      seen[m[1]] = 1;
      list.push(m[1]);
    });
    cryptoBases = list;
    return list.length;
  }

  // Xếp hạng kết quả: mã khớp đúng → mã bắt đầu bằng từ khóa → tên gọi / tên tiếng Việt chứa từ khóa.
  // opts: { type: 'all' | …, max, popular: { mã: true } }.
  function search(query, list, opts) {
    opts = opts || {};
    const max = opts.max || 50;
    const type = opts.type || 'all';
    const q = fold(query);
    const code = String(query || '').toUpperCase().replace(/[\s/:\-_.]/g, '');
    const pop = opts.popular || {};
    const typeRank = { index: 0, stock: 1, deriv: 2, fx: 3, commodity: 4, crypto: 5, us: 6 };
    if (!q) {
      // Ô trống: giữ thứ tự danh mục (cặp chính, coin vốn hóa lớn đứng trước); mã phổ biến lên đầu; "Tất cả" bỏ cổ phiếu.
      const rows = list.filter(function (a) { return (type === 'all' ? a.type !== 'stock' || pop[a.symbol] : a.type === type); });
      // popular { MÃ: số thứ tự } (mã vừa xem, danh mục theo dõi…) thì giữ đúng thứ tự đó; { MÃ: true } giữ thứ tự danh mục.
      const rank = function (a) { return typeof pop[a.symbol] === 'number' ? pop[a.symbol] : 0; };
      const top = rows.filter(function (a) { return pop[a.symbol]; }).map(function (a, i) { return { a: a, i: i }; })
        .sort(function (x, y) { return rank(x.a) - rank(y.a) || x.i - y.i; }).map(function (x) { return x.a; });
      return top.concat(rows.filter(function (a) { return !pop[a.symbol]; })).slice(0, max);
    }
    const scored = [];
    list.forEach(function (a, i) {
      if (type !== 'all' && a.type !== type) return;
      let s = 0;
      if (a.symbol === code) s = 100;
      else if ((a.aliases || []).some(function (x) { return x === code; })) s = 90;
      else if (a.symbol.indexOf(code) === 0) s = 70 - Math.min(20, a.symbol.length - code.length);
      else if (q.length >= 2 && fold(a.name).split(/[\s/()]+/).some(function (w) { return w.indexOf(q) === 0; })) s = 40;
      else if (q.length >= 3 && /\s/.test(q) && fold(a.name).split('/').some(function (w) { return w.trim().indexOf(q) === 0; })) s = 40; // "yen nhat" khớp vế "Yên Nhật"
      else if (q.length >= 3 && fold(a.name).indexOf(q) >= 0) s = 20;
      else if (code.length >= 3 && a.symbol.indexOf(code) > 0) s = 10;
      if (s <= 0) return;
      if (pop[a.symbol]) s += 3;
      scored.push({ a: a, s: s, i: i });
    });
    scored.sort(function (x, y) {
      // Cùng điểm: giữ thứ tự danh mục (cặp chính, coin vốn hóa lớn đứng trước) thay vì theo vần.
      return y.s - x.s || typeRank[x.a.type] - typeRank[y.a.type] || x.a.symbol.length - y.a.symbol.length || x.i - y.i;
    });
    return scored.slice(0, max).map(function (x) { return x.a; });
  }

  // Tên tài sản thế giới → mã (ô Thêm mã của danh mục theo dõi): Forex, vàng, hàng hóa, coin khi tên có một từ bắt đầu bằng chữ gõ
  // ("bitcoin" → BTCUSD, "yên nhật" → USDJPY, "vàng" → XAUUSD), rồi cổ phiếu Mỹ theo tên công ty ("apple" → AAPL). Từ 3 ký tự; null nếu không có.
  function worldByName(text) {
    const q = fold(text);
    if (q.length < 3) return null;
    const list = catalog({}).filter(function (a) { return a.type === 'fx' || a.type === 'commodity' || a.type === 'crypto'; });
    const hit = search(text, list, { max: 6 }).filter(function (a) { return (' ' + fold(a.name).replace(/[\/()]+/g, ' ')).indexOf(' ' + q) >= 0; })[0];
    return hit ? hit.symbol : usByName(text);
  }

  // Số chữ số thập phân theo mức giá (coin rất rẻ cần 6–8 số).
  function decimalsFor(price) {
    const p = Math.abs(+price);
    if (!isFinite(p) || p === 0) return 2;
    if (p >= 1000) return 2;
    if (p >= 1) return 4;
    if (p >= 0.01) return 5;
    if (p >= 0.0001) return 7;
    return 9;
  }

  // Chuỗi giá đóng cửa ngày [[ms, giá]] (ECB, FRED) → nến: mở = đóng cửa phiên trước, cao/thấp = max/min của mở và đóng.
  function closesToBars(series) {
    const out = [];
    let prev = null;
    (series || []).forEach(function (p) {
      const c = +p[1];
      if (!isFinite(c) || c <= 0) return;
      const o = prev == null ? c : prev;
      out.push({ time: Math.floor(p[0] / 1000), open: o, high: Math.max(o, c), low: Math.min(o, c), close: c, volume: 0 });
      prev = c;
    });
    return out;
  }

  // Frankfurter chuỗi thời gian (base, symbols=quote) → [[ms, giá]].
  function ecbSeries(json, quote) {
    if (!json || !json.rates) return [];
    return Object.keys(json.rates).sort().map(function (d) {
      const t = Date.parse(d + 'T00:00:00Z');
      return [t, json.rates[d] && json.rates[d][quote]];
    }).filter(function (p) { return isFinite(p[0]) && p[1] > 0; });
  }

  // Frankfurter v2 gốc USD (số ounce mỗi USD) → [[ms, USD/ounce]], bỏ thứ Bảy, Chủ nhật.
  function refSeries(rows, quote) {
    return (Array.isArray(rows) ? rows : []).filter(function (x) { return x && x.quote === quote && x.rate > 0; }).map(function (x) { return [Date.parse(x.date + 'T00:00:00Z'), 1 / x.rate]; })
      .filter(function (p) { return isFinite(p[0]) && new Date(p[0]).getUTCDay() % 6; }).sort(function (a, b) { return a[0] - b[0]; });
  }

  VST.assets = {
    TYPES: TYPES, TYPE_LABEL: TYPE_LABEL, FX_PAIRS: FX_PAIRS, COMMODITIES: COMMODITIES, TOP_COINS: TOP_COINS, CCY: CCY,
    world: world, canonical: canonical, us: us, usFromTicker: usFromTicker, usByName: usByName, worldByName: worldByName, usList: usList, display: display, US_POPULAR: US_POPULAR, catalog: catalog, search: search, setCryptoList: setCryptoList,
    decimalsFor: decimalsFor, closesToBars: closesToBars, ecbSeries: ecbSeries, refSeries: refSeries, fold: fold, cryptoSymbol: cryptoSymbol,
  };
})(typeof window !== 'undefined' ? window : globalThis);
