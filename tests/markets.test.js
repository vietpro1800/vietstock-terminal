// Kiểm thử thị trường Forex & Vàng / Crypto (js/markets.js) và việc dùng chung bộ máy chiến lược.
// Chạy: `node tests/markets.test.js`.
(function () {
  const path = require('path');
  globalThis.window = globalThis;
  require(path.join(__dirname, '../js/indicators.js'));
  require(path.join(__dirname, '../js/backtest.js'));
  require(path.join(__dirname, '../js/assets.js'));
  require(path.join(__dirname, '../js/asset-quant.js'));
  require(path.join(__dirname, '../js/markets.js'));
  const M = window.VST.markets, A = window.VST.assets, AQ = window.VST.assetQuant, bt = window.VST.backtest;
  const results = [];
  function test(name, fn) { try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); } }
  function eq(a, b, m) { if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
  function ok(v, m) { if (!v) throw new Error(m || 'sai'); }

  const FX = M.get('fx'), CR = M.get('cr');

  test('get / current: đọc data-market của trang', function () {
    eq(FX.id, 'fx'); eq(CR.id, 'cr'); eq(M.get('vn'), null);
    const doc = { documentElement: { dataset: { market: 'cr' } } };
    eq(M.current(doc).id, 'cr');
    eq(M.current({ documentElement: { dataset: {} } }), null);
  });

  test('nhóm mã Forex: 7 cặp chính + vàng, cặp chéo không chứa USD đứng đầu, mọi cặp ⊇ hai nhóm kia', function () {
    const maj = M.universe(FX, 'majors').symbols, cro = M.universe(FX, 'crosses').symbols, all = M.universe(FX, 'all').symbols;
    eq(maj.length, 8); eq(maj[0], 'XAUUSD');
    ok(cro.length > 0 && cro.every((s) => !/^USD/.test(s) && maj.indexOf(s) < 0), 'cặp chéo');
    ok(maj.concat(cro).every((s) => all.indexOf(s) >= 0), 'mọi cặp');
    eq(M.universe(FX, 'khong-co').id, 'majors', 'nhóm lạ → nhóm đầu');
  });

  test('nhóm coin: top 10/20/40, không có vàng PAXG, mã khớp nguồn Binance', function () {
    const t10 = M.universe(CR, 'top10').symbols, t40 = M.universe(CR, 'top40').symbols;
    eq(t10.length, 10); eq(t10[0], 'BTCUSD'); eq(t10[1], 'ETHUSD');
    ok(t40.length >= 20 && t40.every((s) => s.indexOf('PAXG') < 0), 'không có PAXG');
    ok(t40.every((s) => A.world(s) && A.world(s).type === 'crypto'), 'đều là coin');
  });

  test('normSymbol: nhận chữ người dùng gõ, từ chối mã của thị trường khác', function () {
    eq(M.normSymbol(FX, 'eur/usd'), 'EURUSD');
    eq(M.normSymbol(FX, 'vàng'), 'XAUUSD');
    eq(M.normSymbol(FX, 'BTC'), null);
    eq(M.normSymbol(FX, 'HPG'), null);
    eq(M.normSymbol(CR, 'btc'), 'BTCUSD');
    eq(M.normSymbol(CR, 'SOL'), 'SOLUSDT');
    eq(M.normSymbol(CR, 'EURUSD'), null);
    eq(M.normSymbol(CR, ''), null);
  });

  test('normSymbol Forex & Coin: nhận cả tên', function () {
    eq(M.normSymbol(CR, 'bitcoin'), 'BTCUSD'); eq(M.normSymbol(CR, 'Ethereum'), 'ETHUSD');
    eq(M.normSymbol(FX, 'euro'), 'EURUSD'); eq(M.normSymbol(FX, 'yên nhật'), 'USDJPY'); eq(M.normSymbol(FX, 'bang anh'), 'GBPUSD');
    eq(M.normSymbol(FX, 'franc'), 'USDCHF', 'cặp chính trước cặp chéo'); eq(M.normSymbol(FX, 'đô la canada'), 'USDCAD');
    eq(M.normSymbol(FX, 'bitcoin'), null); eq(M.normSymbol(CR, 'euro'), null); eq(M.normSymbol(FX, 'eu'), null, 'dưới 3 ký tự');
  });

  test('normSymbol chứng khoán Mỹ: nhận cả tên công ty', function () {
    require(path.join(__dirname, '../js/us-universe.js'));
    const US = M.get('us');
    eq(M.normSymbol(US, 'aapl'), 'AAPL');
    eq(M.normSymbol(US, 'apple'), 'AAPL');
    eq(M.normSymbol(US, 'microsoft'), 'MSFT');
    eq(M.normSymbol(US, 'HPG'), null);
    eq(M.normSymbol(FX, 'apple'), null, 'thị trường khác không tìm theo tên công ty Mỹ');
  });

  test('hasVolume: Binance có khối lượng, cặp ECB thì không', function () {
    eq(M.hasVolume('XAUUSD'), true); eq(M.hasVolume('EURUSD'), true); eq(M.hasVolume('BTCUSD'), true);
    eq(M.hasVolume('USDJPY'), false); eq(M.hasVolume('GBPUSD'), false);
  });

  test('kindOf / phí: vàng, forex, coin; T+0, bán khống được, không thuế', function () {
    eq(M.kindOf(FX, 'XAUUSD'), 'gold'); eq(M.kindOf(FX, 'EURUSD'), 'forex'); eq(M.kindOf(CR, 'BTCUSD'), 'coin');
    const c = M.costs(CR, 'BTCUSD', { price: 90000, capital: 10000 });
    eq(c.settleDays, 0); eq(c.sellTax, 0); eq(c.shortable, true);
    eq(M.defaultFeePct(CR, 'BTCUSD'), 0.1); eq(M.defaultFeePct(FX, 'EURUSD'), 0.01); eq(M.defaultFeePct(FX, 'XAUUSD'), 0.02);
  });

  test('chiến lược dùng được: bỏ phái sinh, trong ngày, so với VN-Index; không khối lượng thì bỏ nhóm D', function () {
    const all = AQ.strategies(true), noVol = AQ.strategies(false);
    ok(all.length > 40 && all.length < Object.keys(bt.STRATEGIES).length, 'số chiến lược');
    ok(all.every((id) => { const s = bt.STRATEGIES[id]; return !s.derivativeOnly && !s.intraday && !s.needsIndex && !s.needsVn30; }), 'không có chiến lược riêng của chứng khoán VN');
    ok(noVol.length < all.length && noVol.every((id) => bt.STRATEGIES[id].group !== 'D'), 'không khối lượng');
    ok(noVol.every((id) => all.indexOf(id) >= 0), 'tập con');
  });

  test('label / decimals / page / định dạng tiền', function () {
    eq(M.label('EURUSD'), 'EUR/USD'); eq(M.label('XAUUSD'), 'XAU/USD – Vàng');
    ok(/^BTC – /.test(M.label('BTCUSD')), 'nhãn coin');
    eq(M.decimals('USDJPY', 150), 3);
    eq(M.page(FX, 'quant'), 'fx-quant');
    eq(M.fmtMoney(2500000), '2,50 tr USD');
    eq(M.fmtMoney(null), '–');
    ok(M.suggestions(FX).indexOf('XAUUSD') >= 0 && M.suggestions(CR).indexOf('BTCUSD') >= 0, 'gợi ý');
  });

  const fail = results.filter(function (r) { return !r.ok; });
  results.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)); });
  console.log('\n' + (results.length - fail.length) + '/' + results.length + ' bài kiểm tra đạt.');
  if (fail.length) process.exitCode = 1;
})();
