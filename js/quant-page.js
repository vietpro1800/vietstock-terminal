// Trang Quant (quant.html): ghép chiến lược bằng mẫu hoặc quy tắc, backtest cả rổ mã với vốn dùng chung, xoay vòng theo
// nhân tố, kiểm chứng giai đoạn chạy thử / kiểm chứng, lưu chiến lược và đẩy sang Danh mục giả lập.
// Phần tính toán ở js/quant.js (thuần, có test); file này chỉ đọc form, tải dữ liệu và vẽ kết quả.
// Trang Quant Forex & Vàng (fx-quant.html) / Coin (cr-quant.html) dùng chung file này: <html data-market="fx|cr">,
// khác biệt đọc ở VST.markets (nguồn WorldSource, giá USD, rổ cặp tiền / top coin, phí T+0 không thuế, chỉ mua,
// mốc so sánh Bitcoin hoặc không có, chỉ nhân tố có lịch sử giá, lưu chiến lược trên trình duyệt, không có Danh mục giả lập).
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const bt = VST.backtest;
  const Q = VST.quant;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const LWC = window.LightweightCharts;
  const $ = (id) => document.getElementById(id);
  const client = VST.auth.client;
  const M = VST.markets;
  const MK = M ? M.current() : null;
  const STORE_KEY = MK ? 'vst.quant.' + MK.id + '.v1' : 'vst.quant.v1';
  const LOCAL_SAVED_KEY = MK ? 'vst.quant.' + MK.id + '.saved.v1' : 'vst.quant.saved.v1';
  const BENCH = MK ? MK.benchmark : cfg.backtest.indexSymbol;          // mốc so sánh (Forex: không có)
  const BENCH_LABEL = MK ? MK.benchmarkLabel : 'VN-Index';
  const PPY = MK ? MK.ppy : 252;
  const HAS_VOL = !MK || MK.hasVol;                                // cặp tiền ECB không có khối lượng
  const ALLOWED = MK ? VST.assetQuant.strategies(HAS_VOL) : null;
  const TABLE = 'quant_strategies';
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;
  const MAX_SAVED = 30;

  const source = MK ? new VST.WorldSource() : new VST.VndirectSource({ batchSize: 6 });
  const fund = !MK && VST.FundamentalSource ? new VST.FundamentalSource() : null;

  const REASON = { signal: 'Tín hiệu bán', score: 'Điểm dưới 70', stop: 'Cắt lỗ', take: 'Chốt lời', trail: 'Cắt lỗ động', market: 'Thị trường xấu', open: 'Đang nắm giữ', even: 'Về giá vốn', rebalance: 'Rời top', end: 'Cuối kỳ' };
  // Trượt giá mặc định mỗi chiều (%): cổ phiếu VN chênh lệch mua bán thường 1 bước giá (0,1–0,3%); Mỹ, coin, vàng hẹp hơn.
  const DEF_SLIP = MK ? (MK.id === 'fx' ? 0.02 : 0.05) : 0.1;
  const PT = VST.quantParts;           // mua bán từng phần
  const DEF_PART = MK ? '' : 10;       // mỗi lệnh tối đa 10% GTGD TB 20 phiên (chứng khoán VN)
  const BY_SCORE = !MK && !!document.getElementById('qt-byscore') && !!(VST.edge && VST.edgeData); // ô Lọc theo điểm
  const VN_BANDS = { hose: 0.07, hnx: 0.1, upcom: 0.15 };
  const X = VST.exchanges; // sàn và biên độ theo ngày
  const HNX_LABEL = X && X.switched() ? '299 mã chuyển từ HNX' : 'toàn sàn HNX';
  const UNIVERSE_LABEL = MK ? marketUniverseLabels()
    : { symbol: 'một mã', vn30: 'rổ VN30', hose: 'toàn sàn HOSE', hnx: HNX_LABEL, upcom: 'toàn sàn UPCoM', all: 'toàn thị trường' };
  const UNIVERSE_IDS = MK ? ['symbol'].concat(MK.universes.map((u) => u.id)) : Q.UNIVERSES;
  const FACTOR_IDS = Object.keys(Q.FACTORS).filter((k) => !MK || (!Q.FACTORS[k].vn && Q.FACTORS[k].history && (k !== 'liquidity' || HAS_VOL)));
  const OPERAND_KEYS = Object.keys(Q.OPERANDS).filter((k) => (HAS_VOL || (k !== 'volume' && k !== 'volsma' && !Q.OPERANDS[k].vol)) &&
    (!MK || (!Q.OPERANDS[k].vol && !Q.OPERANDS[k].index)));

  function marketUniverseLabels() {
    const out = { symbol: 'một mã' };
    MK.universes.forEach((u) => { out[u.id] = u.label.charAt(0).toLowerCase() + u.label.slice(1); });
    return out;
  }

  const prefs = loadPrefs();
  // Tab của trang (Xếp hạng chiến lược thay trang Backtest, Cảnh báo thay trang Cảnh báo cũ, Hôm nay thay trang Hôm nay (chỉ VN),
  // Lọc mã thay trang Lọc mã; Forex & Vàng / Crypto chỉ có các tab Quant gốc).
  const TABS = ['strategy', 'rank', 'factor', 'library', 'signals', 'daily', 'tomorrow', 'scan', 'backtest'].filter((t) => !!document.querySelector('#qt-tabs [data-tab="' + t + '"]'));
  const state = {
    tab: 'strategy',
    mode: prefs.mode === 'rules' ? 'rules' : 'preset',
    template: prefs.template || (MK ? 'ma' : 'retest'),
    params: prefs.params || {},
    rules: null,
    period: [1, 3, 5].indexOf(prefs.period) >= 0 ? prefs.period : 3,
    fPeriod: [1, 3, 5].indexOf(prefs.fPeriod) >= 0 ? prefs.fPeriod : 3,
    running: false,
    last: null,       // lần chạy chiến lược gần nhất: { conf, data, res, opts, start }
    saved: [],
    store: 'db',      // 'db' (Supabase) | 'local' (trình duyệt)
    cache: {},        // mã → { days, bars, at }
  };
  try { state.rules = Q.cleanRules(prefs.rules); } catch (e) { state.rules = JSON.parse(JSON.stringify(Q.TEMPLATES[0].rules)); }

  VST.auth.mountUserBar($('user-bar'), ctx.profile, MK ? MK.id + '-quant' : 'quant');

  // Chiến lược có sẵn dùng được ở trang này (nhận id hoặc mẫu { strategy }).
  function okStrategy(x) {
    const id = x && typeof x === 'object' ? x.strategy : x;
    const st = bt.STRATEGIES[id];
    if (!st || st.derivativeOnly || st.intraday) return false;
    return !ALLOWED || ALLOWED.indexOf(id) >= 0;
  }

  // Chiến lược dùng được ở bảng xếp hạng và trong bộ ghép quy tắc (bỏ phái sinh, trong ngày, chiến lược thị trường này không dùng được).
  const RANK_IDS = Object.keys(bt.STRATEGIES).filter(okStrategy).sort((a, b) => bt.STRATEGIES[a].no - bt.STRATEGIES[b].no);
  const RANK_COLS = [
    { key: 'totalReturn', label: 'Tổng LN', fmt: (m) => signedPct(m.totalReturn) },
    { key: 'cagr', label: 'CAGR', fmt: (m) => signedPct(m.cagr) },
    { key: 'maxDrawdown', label: 'Sụt giảm tối đa', fmt: (m) => (m.maxDrawdown == null ? '—' : '−' + fmtNum(m.maxDrawdown * 100, 1) + '%') },
    { key: 'sharpe', label: 'Sharpe', fmt: (m) => fmtNum(m.sharpe, 2) },
    { key: 'winRate', label: 'Tỷ lệ thắng', fmt: (m) => (m.winRate == null ? '—' : fmtNum(m.winRate * 100, 1) + '%') },
    { key: 'profitFactor', label: 'Profit factor', fmt: (m) => (m.profitFactor == null ? '—' : isFinite(m.profitFactor) ? fmtNum(m.profitFactor, 2) : '∞') },
    { key: 'oosCagr', label: 'CAGR kiểm chứng', fmt: (m) => signedPct(m.oosCagr), tone: true },
    { key: 'oosSharpe', label: 'Sharpe kiểm chứng', fmt: (m) => fmtNum(m.oosSharpe, 2) },
    { key: 'yearsPos', label: 'Năm có lãi', fmt: (m, r) => (r && r.cons && r.cons.years ? r.cons.positive + '/' + r.cons.years +
      (r.cons.beat != null ? ' · hơn mốc ' + r.cons.beat + '/' + r.cons.compared : '') : '—') },
  ];
  const EDGE_TONE = { edge: 'up', weak: 'ref', few: 'dim', none: 'down' };
  // Tiêu chí xếp hạng: thêm chỉ số ở giai đoạn kiểm chứng (30% thời gian cuối) và Sortino vào bộ của VST.backtest.
  // Mặc định xếp theo Sharpe giai đoạn kiểm chứng: xếp theo cả kỳ dễ chọn nhầm chiến lược chỉ đẹp trên quá khứ.
  const RANK_KEYS = Object.assign({
    oosSharpe: { label: 'Sharpe giai đoạn kiểm chứng', better: 'high' },
    oosCagr: { label: 'LN năm hóa giai đoạn kiểm chứng', better: 'high' },
    sortino: { label: 'Sortino', better: 'high' },
    yearsPos: { label: 'Tỷ lệ năm có lãi', better: 'high' },
  }, VST.backtest.RANK_KEYS);
  const EDGE_ORDER = { edge: 0, weak: 1, few: 2, none: 3 };
  const rankState = { rows: null, by: RANK_KEYS[prefs.rankSort2] ? prefs.rankSort2 : 'oosSharpe', group: '', info: null };

  // Xếp bảng chiến lược theo tiêu chí `by` (như VST.backtest.sortRank nhưng có thêm tiêu chí ngoài mẫu).
  function sortRows(rows, by) {
    const better = RANK_KEYS[by].better;
    const val = function (r) {
      if (!r.metrics || (!r.closed && !r.open)) return null;
      const v = r.metrics[by];
      return v == null || (typeof v === 'number' && isNaN(v)) ? null : v;
    };
    rows.sort(function (a, b) {
      const x = val(a), y = val(b);
      if (x == null && y == null) return a.no - b.no;
      if (x == null) return 1;
      if (y == null) return -1;
      return better === 'high' ? (y - x) || (a.no - b.no) : (x - y) || (a.no - b.no);
    });
    rows.forEach(function (r, i) { r.rank = val(r) == null ? null : i + 1; });
    return rows;
  }

  // Tab từ địa chỉ: ?tab=strategy|rank|factor|library|signals|daily|tomorrow|scan (trang Backtest / Cảnh báo / Hôm nay / Lọc mã cũ
  // chuyển về đây với tab tương ứng).
  function tabFromSearch(search) {
    const t = new URLSearchParams(search || '').get('tab');
    return TABS.indexOf(t) >= 0 ? t : null;
  }

  // ---------- Khởi tạo ----------

  function init() {
    $('notice-close').addEventListener('click', hideNotice);

    // Tab
    $('qt-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });
    document.querySelectorAll('[data-goto-tab]').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.gotoTab); window.scrollTo(0, 0); });
    });
    // Khung trang (js/shell.js) gọi khi mở lại trang này với ?tab=… mà không tải lại.
    VST.pageNav = function (search) { const t = tabFromSearch(search); if (t) setTab(t); };

    // Cách tạo chiến lược
    $('qt-mode').querySelectorAll('[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });

    // Mẫu
    $('qt-templates').innerHTML = Q.TEMPLATES.filter(okStrategy).map(function (t) {
      return '<button type="button" class="qt-tpl" data-tpl="' + t.id + '"><b>' + esc(t.name) + '</b><span>' + esc(t.desc) + '</span></button>';
    }).join('');
    $('qt-templates').querySelectorAll('[data-tpl]').forEach(function (b) {
      b.addEventListener('click', function () { pickTemplate(b.dataset.tpl); });
    });

    // Thư viện chiến lược nổi tiếng
    renderLibrary();

    // Danh sách chiến lược có sẵn (bỏ chiến lược chỉ dành cho phái sinh / trong ngày; thị trường khác: VST.assetQuant.strategies).
    const sel = $('qt-strategy');
    if (MK) sel.innerHTML = VST.assetQuant.selectOptions(ALLOWED, esc);
    else {
      sel.innerHTML = bt.selectOptions(esc);
      sel.querySelectorAll('option').forEach(function (o) {
        const st = bt.STRATEGIES[o.value];
        if (!st || st.derivativeOnly || st.intraday) { o.remove(); return; }
        const f = factOf(o.value); if (f && f.verdict !== 'none') o.textContent += ' (' + f.label.toLowerCase() + ')';
      });
      sel.querySelectorAll('optgroup').forEach(function (g) { if (!g.children.length) g.remove(); });
    }
    sel.value = okStrategy(prefs.strategy) ? prefs.strategy : (MK ? 'maCross' : 'retest');
    sel.addEventListener('change', function () { state.template = null; renderParams(); markTemplate(); });
    renderParams();
    markTemplate();
    $('qt-to-rules').addEventListener('click', presetToRules);

    // Bộ ghép quy tắc
    $('qt-rules').querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', function () { addCond(b.dataset.add); });
    });
    $('qt-rules').querySelectorAll('[data-add-st]').forEach(function (b) {
      b.addEventListener('click', function () { addStrategyCond(b.dataset.addSt); });
    });
    $('qt-entry-join').addEventListener('change', function () { state.rules.entry.join = this.value; });
    $('qt-exit-join').addEventListener('change', function () { state.rules.exit.join = this.value; });
    renderRules();

    // Các ô còn lại
    $('qt-sl').value = prefs.stopLoss || '';
    $('qt-tp').value = prefs.takeProfit || '';
    $('qt-trail').value = prefs.trailStop || '';
    if (BY_SCORE) $('qt-byscore').value = prefs.byScore ? String(Number(prefs.byScore)) : '';
    $('qt-sizemode').value = prefs.sizing === 'vol' ? 'vol' : 'equal';
    $('qt-atrstop').value = prefs.atrStop || '';
    PT.mount(prefs.parts);
    if (BENCH) {
      ['qt-mkt', 'qf-mkt'].forEach((id) => $(id).querySelectorAll('option').forEach((o) => { if (o.value !== '0') o.textContent = 'Chỉ mua khi ' + BENCH_LABEL + ' trên MA' + o.value; }));
      ['qt-mkt-exit', 'qf-mkt-exit'].forEach((id) => { $(id).closest('.form-field').querySelector('span').textContent = 'Khi ' + BENCH_LABEL + ' dưới MA'; });
    } else document.querySelectorAll('.qt-mkt-field').forEach((el) => { el.hidden = true; });
    $('qf-mkt').value = String(Q.MARKET_MAS.indexOf(Number(prefs.fMarketMa)) >= 0 ? Number(prefs.fMarketMa) : 0);
    $('qf-mkt-exit').value = prefs.fMarketExit ? '1' : '';
    $('qf-rebal').value = Q.REBALANCE.indexOf(prefs.fRebal) >= 0 ? prefs.fRebal : 'month';
    $('qf-absmom').value = prefs.fAbsMom ? '1' : '';
    $('qf-stockflt').value = ['ma', 'magap'].indexOf(prefs.fStockFlt) >= 0 ? prefs.fStockFlt : '';
    $('qt-mkt').value = String(Q.MARKET_MAS.indexOf(Number(prefs.marketMa)) >= 0 ? Number(prefs.marketMa) : 0);
    $('qt-mkt-exit').value = prefs.marketExit ? '1' : '';
    $('qt-slip').value = prefs.slippage != null ? prefs.slippage : DEF_SLIP;
    $('qt-part').value = prefs.participation != null ? prefs.participation : DEF_PART;
    // Từ 28/12/2026 không còn sàn HNX: phạm vi này là 299 mã đã chuyển sang HOSE (chiến lược đã lưu vẫn chạy được).
    if (!MK && X && X.switched()) ['qt-universe', 'qf-universe'].forEach(function (id) { const o = $(id).querySelector('option[value="hnx"]'); if (o) o.textContent = HNX_LABEL; });
    if (!HAS_VOL) $('qt-part-field').hidden = true;
    if (MK) $('qt-realism-hint').textContent = 'Khớp ở giá mở cửa phiên sau tín hiệu, cộng trượt giá mỗi chiều. Không có giới hạn trần / sàn, mua bán trong ngày được (T+0).';
    if (MK) {
      const opts = '<option value="symbol">Một mã</option>' + MK.universes.map((u) => '<option value="' + u.id + '">' + esc(u.label) + '</option>').join('');
      $('qt-universe').innerHTML = opts;
      $('qf-universe').innerHTML = MK.universes.map((u) => '<option value="' + u.id + '">' + esc(u.label) + '</option>').join('');
      if (!HAS_VOL) {
        const liq = $('qt-rankby').querySelector('option[value="liquidity"]');
        if (liq) liq.remove();
        $('qf-minvalue-field').hidden = true;
      }
    }
    $('qt-universe').value = UNIVERSE_IDS.indexOf(prefs.universe) >= 0 ? prefs.universe : (MK ? MK.universes[0].id : 'vn30');
    $('qt-symbol').value = prefs.symbol || (MK ? MK.defaultSymbol : 'HPG');
    $('qt-minvalue').value = prefs.minValue != null ? prefs.minValue : (MK ? 1 : 5);
    $('qt-capital').value = prefs.capital || (MK ? MK.capital : cfg.backtest.defaultCapital);
    // Gợi ý ô mã (VN): mã trong Danh mục theo dõi chung trước, rồi toàn bộ mã; kèm tên công ty khi đã tải.
    if (!MK && $('qt-symbol-list')) $('qt-symbol').addEventListener('focus', function () {
      const fill = function () {
        const watch = VST.watchStore ? VST.watchStore.vnOnly(VST.watchStore.list(), uni.info) : [], seen = {};
        const names = VST.companyNames ? VST.companyNames.all() : {};
        $('qt-symbol-list').innerHTML = watch.concat(uni.all).filter((s) => !seen[s] && (seen[s] = 1))
          .map((s) => '<option value="' + esc(s) + '"' + (names[s] ? ' label="' + esc(names[s]) + '"' : '') + '>').join('');
      };
      fill();
      if (VST.companyNames) VST.companyNames.load().then(fill).catch(function () {});
    });
    $('qt-maxpos').value = prefs.maxPositions || (MK ? 5 : 10);
    $('qt-pospct').value = prefs.positionPct || (MK ? 20 : 10);
    $('qt-rankby').value = prefs.rankBy === 'liquidity' && HAS_VOL ? 'liquidity' : 'momentum';
    if (BY_SCORE) { syncRankBy(prefs.byScore && prefs.rankBy !== 'liquidity' && prefs.rankBy !== 'momentum'); $('qt-byscore').addEventListener('change', function () { syncRankBy(true); }); }
    const defFee = MK ? marketFee() : bt.DEFAULT_COSTS.buyFee;
    $('qt-buy-fee').value = pctOf(prefs.buyFee, defFee);
    $('qt-sell-fee').value = pctOf(prefs.sellFee, MK ? defFee : bt.DEFAULT_COSTS.sellFee);
    if ($('qt-sell-tax')) $('qt-sell-tax').value = pctOf(prefs.sellTax, bt.DEFAULT_COSTS.sellTax);
    $('qt-universe').addEventListener('change', toggleUniverse);
    if (MK) { const facts = function () { renderFact(); if (MK.id === 'fx') renderWorldRank(); }; renderFact(); $('qt-universe').addEventListener('change', facts); $('qt-symbol').addEventListener('change', facts); }
    toggleUniverse();
    segInit('qt-period', 'period', state.period, function (v) { state.period = v; });
    setMode(state.mode, true);

    $('qt-form').addEventListener('submit', function (e) { e.preventDefault(); if (state.tab === 'rank') runRank(); else runStrategy(); });
    initRank();
    $('qt-wf-run').addEventListener('click', runWalkForward);
    $('qt-wfo-run').addEventListener('click', runWfo);
    $('qt-export').addEventListener('click', exportTrades);
    $('qt-rank-export').addEventListener('click', exportRank);
    $('qt-wf-ratio').addEventListener('change', function () { if (!$('qt-wf').hidden) runWalkForward(); });
    $('qt-wf-folds').addEventListener('change', function () { if (!$('qt-wf').hidden) runWalkForward(); });
    $('qt-save').addEventListener('click', saveStrategy);
    if ($('qt-to-paper')) $('qt-to-paper').addEventListener('click', pushToPaper);
    $('qt-trades').addEventListener('click', onTradeClick);
    $('qt-modal-close').addEventListener('click', closeModal);
    $('qt-modal').addEventListener('click', function (e) { if (e.target === $('qt-modal')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('qt-modal').hidden) closeModal(); });

    // Xoay vòng nhân tố
    const fw = prefs.weights || (MK
      ? (HAS_VOL ? { momentum: 50, lowvol: 25, liquidity: 25 } : { momentum: 50, trend: 25, lowvol: 25 })
      : { edge: 100 });
    const wk = MK && VST.worldFacts && VST.worldFacts.kindOf(MK.id);
    const ff = function (k) { return MK ? wk && VST.worldFacts.factor(wk, k) : VST.strategyFacts && VST.strategyFacts.factor(k); };
    $('qf-weights').innerHTML = FACTOR_IDS.map(function (k) {
      const f = Q.FACTORS[k];
      return '<label class="qf-weight"><span class="qf-name"><b>' + esc(f.label) + '</b>' +
        (f.history ? '' : ' <span class="qf-tag">chỉ xếp hạng hôm nay</span>') +
        '<small>' + esc(f.desc) + (ff(k) ? '. <span class="' + ff(k).cls + '">' + esc(ff(k).text) + '</span>' : '') + '</small></span>' +
        '<input class="input" type="number" inputmode="numeric" min="0" max="100" step="5" data-weight="' + k + '" value="' +
        esc(fw[k] != null ? fw[k] : 0) + '" aria-label="Trọng số ' + esc(f.label) + '"></label>';
    }).join('');
    if (wk) $('qf-weights').insertAdjacentHTML('afterend', '<p class="form-hint">' + esc(VST.worldFacts.factorNote(wk)) + '</p>');
    $('qf-weights').addEventListener('input', function () { $('qf-lib-note').hidden = true; });
    const fIds = UNIVERSE_IDS.filter((u) => u !== 'symbol');
    $('qf-universe').value = fIds.indexOf(prefs.fUniverse) >= 0 ? prefs.fUniverse : fIds[0];
    $('qf-topn').value = prefs.topN || (MK ? (HAS_VOL ? 5 : 3) : 10);
    $('qf-minvalue').value = prefs.fMinValue != null ? prefs.fMinValue : (MK ? 1 : 5);
    $('qf-capital').value = prefs.fCapital || (MK ? MK.capital : cfg.backtest.defaultCapital);
    segInit('qf-period', 'period', state.fPeriod, function (v) { state.fPeriod = v; });
    $('qf-form').addEventListener('submit', function (e) { e.preventDefault(); runFactor(); });

    if (VST.theme) VST.theme.onChange(applyTheme);
    loadSaved();
    const t0 = tabFromSearch(location.search) || (TABS.indexOf(prefs.tab) >= 0 ? prefs.tab : 'strategy');
    if (t0 !== 'strategy') setTab(t0, true);
  }

  function segInit(id, key, value, set) {
    const box = $(id);
    box.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset[key]) === value);
      b.setAttribute('aria-pressed', String(Number(b.dataset[key]) === value)); // trình đọc màn hình biết nút nào đang chọn
      b.addEventListener('click', function () {
        box.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        set(Number(b.dataset[key]));
      });
    });
  }

  function setTab(tab, quiet) {
    if (TABS.indexOf(tab) < 0) tab = 'strategy';
    state.tab = tab;
    $('qt-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      // Màn hẹp: hàng tab cuộn ngang → đưa tab đang mở vào tầm nhìn (chỉ cuộn hàng tab, không cuộn trang).
      if (on && b.parentElement.scrollWidth > b.parentElement.clientWidth) {
        const bar = b.parentElement, left = b.offsetLeft - bar.offsetLeft;
        if (left < bar.scrollLeft || left + b.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left - 16;
      }
    });
    // data-pane có thể ghi nhiều tab, cách nhau bằng dấu cách (form chiến lược dùng chung cho tab Xếp hạng).
    document.querySelectorAll('[data-pane]').forEach(function (el) { el.hidden = el.dataset.pane.split(' ').indexOf(tab) < 0; });
    const form = $('qt-form');
    form.classList.toggle('is-rank', tab === 'rank');
    if ($('qt-form-title')) $('qt-form-title').textContent = tab === 'rank' ? 'Xếp hạng chiến lược' : 'Tạo chiến lược';
    document.querySelector('main.qt').classList.toggle('qt-wide', tab === 'signals' || tab === 'daily' || tab === 'tomorrow' || tab === 'scan' || tab === 'backtest');
    if (!quiet) prefsPatch({ tab: tab });
    document.dispatchEvent(new CustomEvent('vst:quant-tab', { detail: { tab: tab } }));
    // Biểu đồ vẽ khi khung đang ẩn có thể sai kích thước: vẽ lại khi hiện.
    if (tab === 'strategy' && charts.strategy) charts.strategy.eq.timeScale().fitContent();
    if (tab === 'factor' && charts.factor) charts.factor.eq.timeScale().fitContent();
  }

  function setMode(mode, quiet) {
    state.mode = mode;
    $('qt-mode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $('qt-preset').hidden = mode !== 'preset';
    $('qt-rules').hidden = mode !== 'rules';
    if (!quiet) savePrefs();
  }

  function toggleUniverse() {
    const one = $('qt-universe').value === 'symbol';
    $('qt-symbol-field').hidden = !one;
    $('qt-minvalue-field').hidden = one || !HAS_VOL;
    $('qt-sizing').hidden = one;
  }

  // Phí mặc định mỗi chiều (tỷ lệ) của thị trường: Forex & Vàng lấy mức của vàng (cao hơn cặp tiền), Coin 0,1%.
  function marketFee() {
    return M.defaultFeePct(MK, MK.feeSymbol) / 100;
  }

  // Thư viện: mẫu có dùng được ở thị trường này không (cần khối lượng / chỉ có nhân tố tài chính).
  function libUsable(it) {
    if (!MK) return true;
    if (it.kind === 'factor') return FACTOR_IDS.some((k) => it.weights[k] > 0);
    return HAS_VOL || !/"k":"(volume|volsma|value|valsma)"/.test(JSON.stringify(it.rules));
  }

  // ---------- Thư viện chiến lược nổi tiếng ----------

  // Kết quả thử lại trên giá thật của từng thẻ (VST.strategyFacts.lib | VST.worldFacts.lib).
  function libFact(id) {
    const f = MK ? VST.worldFacts && VST.worldFacts.lib(VST.worldFacts.kindOf(MK.id), id) : VST.strategyFacts && VST.strategyFacts.lib(id);
    return f ? '<p class="qt-lib-extra"><b class="' + f.cls + '">' + esc(f.label) + '.</b> ' + esc(f.text) + '</p>' : '';
  }
  function renderLibrary() {
    const card = function (it) {
      const factorTag = it.kind === 'factor' && !MK
        ? (Q.hasHistoryWeight(it.weights) ? '' : ' <span class="qf-tag">chỉ xếp hạng hôm nay</span>')
        : '';
      const extra = it.kind === 'factor'
        ? 'Trọng số: ' + Object.keys(it.weights).map((k) => Q.FACTORS[k].label + ' ' + it.weights[k]).join(', ') + '. Top ' + it.topN + ' mã.' +
          (it.marketMa && BENCH ? ' Chỉ mua khi ' + BENCH_LABEL + ' trên MA' + it.marketMa + (it.marketExit ? ', dưới thì bán hết.' : '.') : '')
        : [it.stopLoss ? 'Cắt lỗ ' + it.stopLoss + '%' : '', it.takeProfit ? 'chốt lời ' + it.takeProfit + '%' : '',
          it.atrStop ? 'cắt lỗ ' + it.atrStop + ' ATR' : '', it.sizing === 'vol' ? 'chia vốn theo biến động' : '',
          it.marketMa && BENCH ? 'chỉ mua khi ' + BENCH_LABEL + ' trên MA' + it.marketMa : ''].filter(Boolean).join(', ');
      const ok = libUsable(it);
      const mkNote = !MK ? '' : !ok
        ? (it.kind === 'factor' ? 'Mẫu này chỉ dùng số liệu báo cáo tài chính của doanh nghiệp, không có với ' + MK.name + '.'
          : 'Mẫu này cần khối lượng giao dịch; phần lớn cặp tiền (tỷ giá ECB) không có khối lượng.')
        : (it.kind === 'factor' && Object.keys(it.weights).some((k) => it.weights[k] > 0 && FACTOR_IDS.indexOf(k) < 0)
          ? 'Phần nhân tố tài chính bỏ qua, chỉ dùng nhân tố giá.' : '');
      return '<article class="qt-lib-card"><h4>' + esc(it.name) + factorTag + '</h4>' +
        '<p class="qt-lib-src"><b>' + esc(it.author) + '.</b> ' + esc(it.source) + '</p>' +
        '<p>' + esc(MK ? it.rule.replace(/VN-Index/g, BENCH_LABEL || 'chỉ số chung') : it.rule) + '</p>' + (extra ? '<p class="qt-lib-extra">' + esc(extra.charAt(0).toUpperCase() + extra.slice(1)) + '</p>' : '') +
        libFact(it.id) +
        (mkNote ? '<p class="qt-lib-extra">' + esc(mkNote) + '</p>' : '') +
        '<details><summary>' + (MK ? 'Ghi chú khi áp dụng cho chứng khoán Việt Nam' : 'Điều chỉnh cho Việt Nam') + '</summary><p>' + esc(it.vn) + '</p></details>' +
        '<button type="button" class="btn qt-small-btn" data-lib="' + esc(it.id) + '"' + (ok ? '' : ' disabled') + '>Dùng mẫu này</button></article>';
    };
    $('qt-lib-rules').innerHTML = Q.LIBRARY.filter((it) => it.kind === 'rules').map(card).join('');
    $('qt-lib-factor').innerHTML = Q.LIBRARY.filter((it) => it.kind === 'factor').map(card).join('');
    document.querySelectorAll('[data-lib]').forEach(function (b) {
      b.addEventListener('click', function () { useLibrary(b.dataset.lib); });
    });
  }

  function libNoteHtml(it) {
    return '<b>Đã nạp mẫu "' + esc(it.name) + '"</b> (' + esc(it.author) + '). Bạn có thể sửa tiếp trước khi chạy.' +
      (MK ? '' : '<br><span>' + esc(it.vn) + '</span>');
  }

  function useLibrary(id) {
    const it = Q.LIBRARY.find((x) => x.id === id);
    if (!it || !libUsable(it)) return;
    if (it.kind === 'rules') {
      const raw = JSON.parse(JSON.stringify(it.rules));
      // Thị trường khác chứng khoán VN: bỏ điều kiện "mạnh hơn VN-Index" (không có VN-Index để so).
      if (MK) ['entry', 'exit'].forEach((sd) => { raw[sd].conds = raw[sd].conds.filter((c) => c.s != null || ![c.a, c.b].some((o) => o && Q.OPERANDS[o.k] && Q.OPERANDS[o.k].index)); });
      state.rules = Q.cleanRules(raw);
      state.template = null;
      state.libId = it.id;
      renderRules();
      $('qt-sl').value = it.stopLoss || '';
      $('qt-tp').value = it.takeProfit || '';
      $('qt-trail').value = it.trailStop || '';
      if (BY_SCORE) $('qt-byscore').value = '';
      $('qt-sizemode').value = it.sizing === 'vol' ? 'vol' : 'equal';
      $('qt-atrstop').value = it.atrStop || '';
      PT.set(it);
      $('qt-mkt').value = String(BENCH ? it.marketMa || 0 : 0);
      $('qt-mkt-exit').value = it.marketExit ? '1' : '';
      setTab('strategy');
      setMode('rules');
      markTemplate();
      $('qt-lib-note').innerHTML = libNoteHtml(it);
      $('qt-lib-note').hidden = false;
      $('qt-form').scrollTop = 0;
    } else {
      $('qf-weights').querySelectorAll('[data-weight]').forEach(function (el) { el.value = it.weights[el.dataset.weight] || 0; });
      $('qf-topn').value = it.topN;
      $('qf-mkt').value = String(BENCH ? it.marketMa || 0 : 0);
      $('qf-mkt-exit').value = it.marketExit ? '1' : '';
      $('qf-rebal').value = it.rebalance || 'month';
      $('qf-absmom').value = it.absMomentum ? '1' : '';
      $('qf-stockflt').value = it.stockFilter || '';
      setTab('factor');
      $('qf-lib-note').innerHTML = libNoteHtml(it) + (MK || Q.hasHistoryWeight(it.weights)
        ? '' : '<br><span>Mẫu này chỉ dùng số liệu tài chính hiện tại nên bấm chạy sẽ cho bảng xếp hạng hôm nay, không có backtest.</span>');
      $('qf-lib-note').hidden = false;
      $('qf-form').scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }

  function clearLibNote() {
    state.libId = null;
    $('qt-lib-note').hidden = true;
  }

  // ---------- Mẫu và chiến lược có sẵn ----------

  function pickTemplate(id) {
    const t = Q.TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    clearLibNote();
    state.template = id;
    state.params[t.strategy] = Object.assign({}, t.params);
    $('qt-strategy').value = t.strategy;
    renderParams();
    state.rules = JSON.parse(JSON.stringify(t.rules));
    renderRules();
    markTemplate();
  }

  function markTemplate() {
    $('qt-templates').querySelectorAll('[data-tpl]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tpl === state.template && state.mode === 'preset');
    });
  }

  // Kết quả soát trên giá thật: chứng khoán VN ở js/strategy-facts.js, ba thị trường kia ở js/world-facts.js (Forex & Vàng: chọn riêng mã vàng thì lấy số của vàng).
  function factKind() {
    if (!MK || !VST.worldFacts) return null;
    return VST.worldFacts.kindOf(MK.id, $('qt-universe').value === 'symbol' ? $('qt-symbol').value : '');
  }
  function factOf(id) {
    if (MK) return VST.worldFacts ? VST.worldFacts.get(factKind(), id) : null;
    return VST.strategyFacts ? VST.strategyFacts.get(id) : null;
  }
  function factText(id) { const f = factOf(id); return !f ? '' : MK ? f.text : VST.strategyFacts.text(id); }
  function renderFact() {
    const fe = $('qt-strategy-fact'), id = $('qt-strategy').value; if (!fe) return;
    const fact = factOf(id), kind = factKind(), head = fact ? '<b class="' + fact.cls + '">' + esc(fact.label) + '.</b> ' + esc(fact.desc) + ' ' : '';
    fe.hidden = !fact && !kind;
    if (MK) {
      const note = kind && VST.worldFacts.DEFS[kind].note + ' (' + VST.worldFacts.date + ')';
      if (kind) fe.innerHTML = (fact ? head + fact.rows.map((r) => '<br><b>' + esc(r[0]) + ':</b> ' + esc(r[1]) + '.').join('') : '<b class="dim">Chưa đo được</b> chiến lược này trên giá thật.') +
        '<br><span class="dim">' + esc(note) + '</span>';
      return;
    }
    if (fact) fe.innerHTML = head + esc(factText(id)) +
      (function (x) { return x ? '<br><b class="' + x.cls + '">Thêm điểm của mã:</b> ' + esc(x.text) : ''; })(VST.strategyFacts.scored(id)) +
      ' <span class="dim">Đo trên giá thật của mọi mã đủ thanh khoản với tham số mặc định, đã trừ phí thuế (' + VST.strategyFacts.date + ').</span>';
  }
  // Nhãn theo luật điểm khi bật Lọc theo điểm (nhãn thường đo với luật bán riêng của chiến lược).
  function scoredTag(id) {
    const x = VST.strategyFacts && VST.strategyFacts.scored(id);
    return x ? ' <span class="dly-tag qt-fact" title="' + esc(x.text) + '"><span class="' + x.cls + '">' + (x.good ? 'Hợp luật điểm' : x.late < 0 ? 'Lỗ từ 2022' : 'Lãi thất thường') + '</span></span>' : '';
  }
  function factTag(id) {
    const f = factOf(id);
    return f ? ' <span class="dly-tag qt-fact" title="' + esc(f.desc + ' ' + factText(id)) + '"><span class="' + f.cls + '">' + esc(f.label) + '</span></span>' : '';
  }

  function renderParams() {
    const id = $('qt-strategy').value;
    const st = bt.STRATEGIES[id];
    if (!st) return;
    const saved = state.params[id] || {};
    $('qt-strategy-desc').textContent = st.desc;
    renderFact();
    $('qt-params').innerHTML = st.params.map(function (p) {
      const v = saved[p.key] != null ? saved[p.key] : p.def;
      const input = p.options
        ? '<select class="input" data-param="' + p.key + '">' + p.options.map((o) =>
          '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>'
        : '<input class="input" type="number" inputmode="decimal" data-param="' + p.key + '" min="' + p.min +
          '" max="' + p.max + '" step="' + p.step + '" value="' + esc(v) + '">';
      return '<label class="form-field"><span>' + esc(p.label) + '</span>' + input + '</label>';
    }).join('');
    // Bộ ghép quy tắc chỉ có sẵn cho 4 mẫu.
    const tpl = Q.TEMPLATES.find((t) => t.strategy === id);
    $('qt-to-rules').hidden = !tpl;
  }

  function readParams() {
    const out = {};
    $('qt-params').querySelectorAll('[data-param]').forEach(function (el) { out[el.dataset.param] = el.value; });
    return out;
  }

  // Mở chiến lược mẫu đang chọn trong bộ ghép quy tắc (theo tham số đang nhập nếu được).
  function presetToRules() {
    const id = $('qt-strategy').value;
    const tpl = Q.TEMPLATES.find((t) => t.strategy === id);
    if (!tpl) return;
    const p = Object.assign({}, tpl.params, numParams(readParams()));
    let r = JSON.parse(JSON.stringify(tpl.rules));
    if (tpl.id === 'ma') {
      const k = p.type === 'ema' ? 'ema' : 'sma';
      r.entry.conds[0] = { a: { k: k, n: p.fast }, op: 'xup', b: { k: k, n: p.slow } };
      r.exit.conds[0] = { a: { k: k, n: p.fast }, op: 'xdn', b: { k: k, n: p.slow } };
    } else if (tpl.id === 'breakout') {
      r.entry.conds[0].b.n = p.lookback;
      r.entry.conds[1].b = { k: 'volsma', n: p.volPeriod, m: p.volMult };
      r.exit.conds[0].b.n = p.exitLookback;
    } else if (tpl.id === 'rsi') {
      r.entry.conds[0] = { a: { k: 'rsi', n: p.period }, op: 'lt', b: { k: 'const', v: p.buyBelow } };
      r.exit.conds[0] = { a: { k: 'rsi', n: p.period }, op: 'gt', b: { k: 'const', v: p.sellAbove } };
    } else if (tpl.id === 'momentum') {
      r.entry.conds[0] = { a: { k: 'roc', n: p.period }, op: 'xup', b: { k: 'const', v: p.threshold } };
      r.exit.conds[0] = { a: { k: 'roc', n: p.period }, op: 'xdn', b: { k: 'const', v: 0 } };
    }
    try { r = Q.cleanRules(r); } catch (e) { r = JSON.parse(JSON.stringify(tpl.rules)); }
    clearLibNote();
    state.rules = r;
    renderRules();
    setMode('rules');
  }

  function numParams(p) {
    const out = {};
    Object.keys(p).forEach(function (k) { const n = Number(p[k]); out[k] = p[k] !== '' && isFinite(n) ? n : p[k]; });
    return out;
  }

  // ---------- Bộ ghép quy tắc ----------

  function renderRules() {
    ['entry', 'exit'].forEach(function (side) {
      const s = state.rules[side];
      $('qt-' + side + '-join').value = s.join === 'or' ? 'or' : 'and';
      const box = $('qt-' + side);
      box.innerHTML = s.conds.map(function (c, i) {
        if (c.s != null) return strategyCondHtml(c, side, i, s.conds.length);
        return '<div class="qt-cond" data-side="' + side + '" data-i="' + i + '">' +
          operandHtml(c.a, 'a', false) +
          '<select class="input qt-op" data-f="op" aria-label="Phép so sánh">' + Object.keys(Q.OPS).map((o) =>
            '<option value="' + o + '"' + (o === c.op ? ' selected' : '') + '>' + esc(Q.OPS[o]) + '</option>').join('') + '</select>' +
          operandHtml(c.b, 'b', true) +
          '<button type="button" class="btn qt-del" data-del="1" aria-label="Xóa điều kiện"' + (s.conds.length <= 1 ? ' disabled' : '') + '>×</button>' +
          '</div>';
      }).join('');
      box.parentNode.querySelectorAll('[data-add], [data-add-st]').forEach((b) => { b.disabled = s.conds.length >= Q.MAX_CONDS; });
    });
    showRuleWarnings();
    document.querySelectorAll('.qt-cond').forEach(function (row) {
      row.querySelectorAll('select, input').forEach(function (el) {
        el.addEventListener('change', function () { readCond(row, el.dataset.f === 'ak' || el.dataset.f === 'bk'); });
      });
      row.querySelector('[data-del]').addEventListener('click', function () {
        const side = row.dataset.side;
        state.rules[side].conds.splice(Number(row.dataset.i), 1);
        renderRules();
      });
    });
  }

  // Điều kiện theo chiến lược có sẵn: chọn chiến lược + lúc nào (báo mua / báo bán / đang ở trạng thái mua).
  function strategyCondHtml(c, side, i, count) {
    const groups = bt.GROUPS.map(function (g) {
      const ids = RANK_IDS.filter((id) => bt.STRATEGIES[id].group === g.id);
      if (!ids.length) return '';
      return '<optgroup label="' + esc(g.name) + '">' + ids.map((id) => '<option value="' + id + '"' + (id === c.s ? ' selected' : '') + '>' +
        bt.STRATEGIES[id].no + '. ' + esc(bt.STRATEGIES[id].name) + '</option>').join('') + '</optgroup>';
    }).join('');
    return '<div class="qt-cond qt-cond-st" data-side="' + side + '" data-i="' + i + '">' +
      '<select class="input qt-st" data-f="s" aria-label="Chiến lược có sẵn">' + groups + '</select>' +
      '<select class="input qt-when" data-f="when" aria-label="Lúc nào">' + Object.keys(Q.WHEN).map((w) =>
        '<option value="' + w + '"' + (w === c.when ? ' selected' : '') + '>' + esc(Q.WHEN[w]) + '</option>').join('') + '</select>' +
      '<button type="button" class="btn qt-del" data-del="1" aria-label="Xóa điều kiện"' + (count <= 1 ? ' disabled' : '') + '>×</button>' +
      '</div>';
  }

  // Cảnh báo dưới bộ ghép khi so hai đại lượng khác thang đo (ví dụ MACD với đường SMA của giá).
  function showRuleWarnings() {
    const el = $('qt-rule-warn');
    if (!el) return;
    const w = Q.scaleWarnings(state.rules);
    el.innerHTML = w.map((x) => '<p>' + esc(x) + '</p>').join('');
    el.hidden = !w.length;
  }

  // Một toán hạng: chọn loại, ô chu kỳ (nếu có), ô số (nếu là hằng số), ô hệ số nhân (vế phải).
  function operandHtml(o, f, right) {
    const def = Q.OPERANDS[o.k] || {};
    const opts = OPERAND_KEYS.filter((k) => right || !Q.OPERANDS[k].isConst).map((k) =>
      '<option value="' + k + '"' + (k === o.k ? ' selected' : '') + '>' + esc(Q.OPERANDS[k].label) + '</option>').join('');
    let html = '<span class="qt-operand"><select class="input" data-f="' + f + 'k" aria-label="' + (right ? 'Vế phải' : 'Vế trái') + '">' + opts + '</select>';
    if (def.period) {
      html += '<input class="input qt-num" type="number" inputmode="numeric" min="1" max="400" step="1" data-f="' + f + 'n" value="' +
        esc(o.n || def.period) + '" aria-label="Số phiên" title="Số phiên">';
    }
    if (def.isConst) {
      html += '<input class="input qt-num qt-const" type="number" inputmode="decimal" step="any" data-f="' + f + 'v" value="' +
        esc(o.v != null ? o.v : 0) + '" aria-label="Giá trị">';
    } else if (right) {
      html += '<span class="qt-mult">×</span><input class="input qt-num" type="number" inputmode="decimal" min="0.01" max="100" step="0.05" data-f="' +
        f + 'm" value="' + esc(o.m != null ? o.m : 1) + '" aria-label="Hệ số nhân" title="Hệ số nhân">';
    }
    return html + '</span>';
  }

  function readCond(row, rerender) {
    const side = row.dataset.side, i = Number(row.dataset.i);
    const get = (f) => { const el = row.querySelector('[data-f="' + f + '"]'); return el ? el.value : null; };
    if (row.querySelector('[data-f="s"]')) {
      state.rules[side].conds[i] = { s: get('s'), when: get('when') };
      showRuleWarnings();
      return;
    }
    const operand = function (f) {
      const k = get(f + 'k');
      const def = Q.OPERANDS[k] || {};
      const o = { k: k };
      if (def.period) o.n = Math.round(Number(get(f + 'n'))) || def.period;
      if (def.isConst) o.v = Number(get(f + 'v')) || 0;
      const m = Number(get(f + 'm'));
      if (!def.isConst && m > 0 && m !== 1) o.m = m;
      return o;
    };
    state.rules[side].conds[i] = { a: operand('a'), op: get('op'), b: operand('b') };
    if (rerender) renderRules();
    else showRuleWarnings();
  }

  function addStrategyCond(side) {
    const s = state.rules[side];
    if (s.conds.length >= Q.MAX_CONDS) return;
    const cur = $('qt-strategy').value;
    s.conds.push({ s: RANK_IDS.indexOf(cur) >= 0 ? cur : RANK_IDS[0], when: side === 'entry' ? 'buy' : 'sell' });
    renderRules();
  }

  function addCond(side) {
    const s = state.rules[side];
    if (s.conds.length >= Q.MAX_CONDS) return;
    s.conds.push(side === 'entry'
      ? { a: { k: 'close' }, op: 'gt', b: { k: 'sma', n: 50 } }
      : { a: { k: 'close' }, op: 'lt', b: { k: 'sma', n: 50 } });
    renderRules();
  }

  // ---------- Đọc cấu hình ----------

  // Ô vốn (đồng) là ô số: gõ "100.000.000" kiểu Việt thì trình duyệt giữ "100.000000" (= 100) hoặc coi là trống.
  // Vốn tính bằng đồng không có phần lẻ nên có dấu chấm / phẩy là gõ nhầm: báo cách gõ thay vì báo vốn quá nhỏ.
  function checkCapital(id) {
    const el = $(id);
    if (!MK && el && ((el.validity && el.validity.badInput) || /[.,]/.test(el.value))) {
      throw new Q.QuantError('Vốn ban đầu: gõ số liền, không dấu chấm, ví dụ 100000000.');
    }
  }

  // Ô "Mã cổ phiếu" (VN): gõ tên công ty ("hoa phat") → đổi thành mã khớp ngay trong ô.
  function symbolOf(v) {
    const t = String(v || '').trim(), info = VST.universe && VST.universe.info;
    if (MK || !t || !info || !VST.companyNames || info[t.toUpperCase().replace(/\s+/g, '')]) return t;
    const s = VST.companyNames.find(t, info);
    if (s) $('qt-symbol').value = s;
    return s || t;
  }

  function readRaw() {
    checkCapital('qt-capital');
    return Object.assign(PT.read(), {
      mode: state.mode,
      rules: state.rules,
      strategy: $('qt-strategy').value,
      params: readParams(),
      universe: $('qt-universe').value,
      symbol: symbolOf($('qt-symbol').value),
      capital: $('qt-capital').value,
      maxPositions: $('qt-maxpos').value,
      positionPct: $('qt-pospct').value,
      stopLoss: $('qt-sl').value,
      takeProfit: $('qt-tp').value,
      trailStop: $('qt-trail').value,
      sizing: $('qt-sizemode').value,
      atrStop: $('qt-atrstop').value,
      marketMa: BENCH ? $('qt-mkt').value : 0,
      marketExit: $('qt-mkt-exit').value,
      period: state.period,
      minValue: $('qt-minvalue').value,
      rankBy: $('qt-rankby').value,
      byScore: BY_SCORE ? $('qt-byscore').value : '',
    });
  }

  function readCosts() {
    const f = function (id, def, label) {
      const v = $(id) ? $(id).value : '';
      if (v === '') return def;
      const n = Number(v);
      if (!isFinite(n) || n < 0 || n > 5) throw new Q.QuantError(label + ' phải từ 0 đến 5%.');
      return n / 100;
    };
    if (MK) {
      // Chỉ mua, không đòn bẩy: T+0, không thuế bán, khối lượng lẻ (lô 0,000001), giá USD (đơn vị 1).
      const fee = marketFee();
      return Object.assign({}, bt.DEFAULT_COSTS, {
        buyFee: f('qt-buy-fee', fee, 'Phí mua'), sellFee: f('qt-sell-fee', fee, 'Phí bán'), sellTax: 0,
        settleDays: 0, shortable: false, unit: 1, margin: 1, feePerUnit: 0, lotSize: 1e-6,
      });
    }
    return Object.assign({}, bt.DEFAULT_COSTS, {
      buyFee: f('qt-buy-fee', bt.DEFAULT_COSTS.buyFee, 'Phí mua'),
      sellFee: f('qt-sell-fee', bt.DEFAULT_COSTS.sellFee, 'Phí bán'),
      sellTax: f('qt-sell-tax', bt.DEFAULT_COSTS.sellTax, 'Thuế bán'),
    });
  }

  // Trượt giá, giới hạn theo thanh khoản (ô trong mục Phí): { slippage, maxParticipation } theo tỷ lệ.
  function readExec() {
    const sv = $('qt-slip').value, pv = $('qt-part').value;
    const slip = sv === '' ? 0 : Number(sv), part = pv === '' ? 0 : Number(pv);
    if (!isFinite(slip) || slip < 0 || slip > 5) throw new Q.QuantError('Trượt giá phải từ 0 đến 5%.');
    if (!isFinite(part) || part < 0 || part > 100) throw new Q.QuantError('Tỷ lệ tối đa theo GTGD phải từ 0 đến 100%.');
    return { slippage: slip / 100, maxParticipation: HAS_VOL ? part / 100 : 0 };
  }
  function execPrefs() {
    return { slippage: $('qt-slip').value === '' ? 0 : Number($('qt-slip').value), participation: $('qt-part').value };
  }
  // Biên độ trần / sàn từng mã (chỉ chứng khoán VN; chỉ số, phái sinh không có trong VST.universe → không xét).
  function bandsOf(symbols) {
    if (MK) return null;
    const out = {};
    symbols.forEach((s) => { const it = uni.info[s]; if (it && VN_BANDS[it.exchange]) out[s] = X ? X.band(s, it.exchange) : VN_BANDS[it.exchange]; });
    return out;
  }
  // Tùy chọn khớp lệnh + quản lý rủi ro chung cho Q.portfolio / Q.rotation.
  function execOpts(conf, symbols, ex) {
    return Object.assign(PT.opts(conf), {
      slippage: ex.slippage, maxParticipation: conf && conf.universe === 'symbol' ? 0 : ex.maxParticipation,
      bands: bandsOf(symbols), settleAfternoon: !MK,
      trailStop: conf ? (conf.trailStop || 0) / 100 : 0,
      sizing: conf && conf.sizing === 'vol' ? 'vol' : 'equal', atrStop: conf ? conf.atrStop || 0 : 0,
      marketMa: conf ? conf.marketMa || 0 : 0, marketExit: !!(conf && conf.marketExit),
    });
  }

  function vn30() {
    const g = (cfg.priceboard.groups || []).find((x) => x.id === 'VN30');
    return g ? g.symbols.slice() : [];
  }

  function universeSymbols(universe, symbol) {
    if (universe === 'symbol') return [symbol];
    if (MK) return M.universe(MK, universe).symbols;
    if (universe === 'vn30') return vn30();
    if (universe === 'all') return uni.all.slice();
    if (universe === 'hnx' && X && X.switched()) return X.LIST.filter((s) => uni.info[s]);
    return uni.all.filter((s) => uni.info[s].exchange === universe);
  }

  // Chuẩn hóa cấu hình: chứng khoán dùng Q.normalizeConfig; thị trường khác kiểm phần chiến lược bằng hàm đó
  // rồi tự kiểm phạm vi, mã, vốn (USD), giá trị giao dịch tối thiểu (triệu USD).
  function normConf(raw) {
    if (!MK) return Q.normalizeConfig(raw);
    raw = raw || {};
    const u = UNIVERSE_IDS.indexOf(raw.universe) >= 0 ? raw.universe : MK.universes[0].id;
    if (raw.mode !== 'rules' && !okStrategy(raw.strategy)) throw new Q.QuantError('Chiến lược này không dùng được cho ' + MK.name + '.');
    if (raw.mode === 'rules' && raw.rules && ['entry', 'exit'].some((sd) => ((raw.rules[sd] && raw.rules[sd].conds) || []).some((c) => c && c.s != null && !okStrategy(c.s)))) {
      throw new Q.QuantError('Quy tắc có chiến lược không dùng được cho ' + MK.name + '.');
    }
    const c = Q.normalizeConfig(Object.assign({}, raw, { universe: u === 'symbol' ? 'symbol' : 'vn30', symbol: 'AAA', capital: 1e6, minValue: 0 }));
    c.universe = u;
    delete c.symbol;
    if (u === 'symbol') {
      const s = M.normSymbol(MK, raw.symbol);
      if (!s) throw new Q.QuantError(MK.symbolHint);
      c.symbol = s;
    }
    const capital = Math.round(Number(raw.capital));
    if (!(capital >= MK.minCapital && capital <= MK.maxCapital)) throw new Q.QuantError('Vốn ban đầu từ ' + MK.minCapital + ' đến 1 tỷ USD.');
    c.capital = capital;
    const mv = Number(raw.minValue);
    c.minValue = !HAS_VOL ? 0 : mv >= 0 && mv <= 10000 ? mv : 1;
    if (!HAS_VOL) c.rankBy = 'momentum';
    c.market = MK.id;
    return c;
  }

  // GTGD tối thiểu trong ô nhập → đơn vị của js/quant.js (giá × VST.backtest.PRICE_UNIT × KL).
  function minValueOf(v) {
    if (!MK) return v * 1e9;                     // tỷ đồng
    return HAS_VOL ? v * 1e6 * bt.PRICE_UNIT : 0; // triệu USD, giá USD
  }

  // Chỉ số tổng hợp, Sharpe theo số phiên một năm của thị trường.
  function summaryOf(res) {
    return Q.summary(res, PPY);
  }
  // Chỉ số của mốc "mua đều cả rổ" (cả rổ, không áp cho một mã); null khi thiếu dữ liệu.
  function ewMetrics(data, capital, start, minValue) {
    try {
      const eq = Q.equalWeight(data, { capital: capital, start: start, minValue: minValue });
      return eq && eq.length > 20 ? bt.metrics(eq, [], { periodsPerYear: PPY }) : null;
    } catch (e) { return null; }
  }
  // Mốc chia giai đoạn kiểm chứng: 30% thời gian cuối của lần chạy.
  const OOS_SHARE = 0.3;
  function oosFrom(eq) {
    if (!eq || eq.length < 2) return null;
    const a = eq[0].time, b = eq[eq.length - 1].time;
    return Math.floor(a + (b - a) * (1 - OOS_SHARE));
  }
  const EDGE_CLASS = { edge: 'qt-v-ok', weak: 'qt-v-weak', none: 'qt-v-error', few: 'qt-v-few' };
  function benchMetrics(bench) {
    return bench && bench.length > 1 ? bt.metrics(bench, [], { periodsPerYear: PPY }) : null;
  }

  // Định nghĩa chiến lược cho js/quant.js từ cấu hình đã chuẩn hóa.
  function defOf(conf) {
    return conf.mode === 'rules' ? { mode: 'rules', rules: conf.rules } : { mode: 'preset', strategy: conf.strategy, params: conf.params };
  }

  // ---------- Tải dữ liệu ----------

  // Nến ngày của nhiều mã trong `days` ngày gần nhất (giữ trong bộ nhớ 15 phút). Trả về { bars: { mã }, failed: [mã] }.
  async function loadBars(symbols, days, progressEl, label) {
    const now = Date.now();
    const need = symbols.filter(function (s) {
      const c = state.cache[s];
      return !c || c.days < days || now - c.at > 15 * 60000;
    });
    if (need.length) {
      const show = (done, total) => {
        progressEl.hidden = false;
        progressEl.textContent = label + ': đã tải ' + done + '/' + total + ' mã…';
        setStatus('loading', 'Đang tải ' + done + '/' + total);
      };
      show(0, need.length);
      const res = await source.getHistoryBatch(need, { label: 'Ngày', resolution: 'D', days: days }, show);
      need.forEach(function (s) {
        const r = res[s];
        state.cache[s] = r && r.bars ? { days: days, bars: r.bars, at: now } : { days: days, bars: null, at: now, error: r && r.error };
      });
    }
    const bars = {}, failed = [];
    const cut = Math.floor(now / 1000) - days * DAY;
    symbols.forEach(function (s) {
      const c = state.cache[s];
      if (c && c.bars && c.bars.length) bars[s] = c.bars.filter((b) => b.time >= cut);
      else failed.push(s);
    });
    progressEl.hidden = true;
    return { bars: bars, failed: failed };
  }

  // Lọc theo điểm: chấm điểm từng phiên cho phạm vi đang chạy. Điểm là thứ hạng trong cả rổ thanh khoản nên phạm vi hẹp vẫn phải tải thêm rổ của tab Hôm nay để so.
  async function scoresOf(conf, days, bars, start, data) {
    if (!conf.byScore || !BY_SCORE) return null;
    const own = Object.keys(bars), all = Object.assign({}, bars);
    if (conf.universe !== 'all') {
      const list = (await VST.edgeData.candidates()).filter((s) => !all[s]);
      const more = await loadBars(list, days, $('qt-progress'), 'Rổ so điểm');
      Object.assign(all, more.bars);
    }
    $('qt-progress').hidden = false;
    $('qt-progress').textContent = 'Đang chấm điểm từng phiên…';
    await tick();
    const prio = {}, all2 = VST.edge.scoreHistory({ symbols: Object.keys(all), bars: all }, VST.edgeData.sectorOf, { from: start - 10 * DAY, prio: prio }), out = {}, pr = {};
    own.forEach((s) => { out[s] = all2[s]; pr[s] = prio[s]; });
    $('qt-progress').hidden = true;
    data.scores = out;
    data.prioRank = pr;
    if (conf.byScore === 2) data.prios = pr;
    return out;
  }

  // ---------- Chạy chiến lược ----------

  async function runStrategy() {
    if (state.running) return;
    hideNotice();
    let conf, costs, sf, ex;
    try {
      conf = normConf(readRaw());
      costs = readCosts();
      ex = readExec();
      sf = Q.signalFn(defOf(conf));
    } catch (e) {
      showNotice(messageOf(e));
      return;
    }
    savePrefs();
    setRunning(true, 'qt-run', 'Đang chạy…');
    try {
      const symbols = universeSymbols(conf.universe, conf.symbol);
      const warm = Math.max(cfg.backtest.warmupDays, Math.ceil(sf.lookback * 1.5) + 30);
      const days = Math.ceil(conf.period * 365.25) + warm;
      const withBench = BENCH && symbols.indexOf(BENCH) < 0;
      const loaded = await loadBars(withBench ? symbols.concat([BENCH]) : symbols, days, $('qt-progress'), 'Dữ liệu giá');
      const indexBars = BENCH ? loaded.bars[BENCH] || null : null;
      if (withBench) delete loaded.bars[BENCH];
      const failed = loaded.failed.filter((s) => !withBench || s !== BENCH);
      const okSyms = symbols.filter((s) => loaded.bars[s]);
      if (!okSyms.length) {
        throw new Q.QuantError(conf.universe === 'symbol'
          ? 'Không tải được dữ liệu của mã ' + conf.symbol + '. Kiểm tra lại mã hoặc thử lại sau.'
          : 'Không tải được dữ liệu giá. Kiểm tra kết nối mạng rồi thử lại.');
      }
      const data = { symbols: okSyms, bars: loaded.bars, index: MK ? null : indexBars, market: indexBars };
      const start = Math.floor(Date.now() / 1000) - Math.round(conf.period * 365.25) * DAY;
      const scores = await scoresOf(conf, days, loaded.bars, start, data);
      const opts = Object.assign({
        def: defOf(conf), capital: conf.capital, costs: costs, start: start,
        maxPositions: conf.maxPositions, positionPct: conf.positionPct / 100,
        stopLoss: conf.stopLoss / 100, takeProfit: conf.takeProfit / 100,
        minValue: conf.universe === 'symbol' ? 0 : minValueOf(conf.minValue), rankBy: conf.rankBy,
      }, execOpts(conf, okSyms, ex));
      setStatus('loading', 'Đang tính…');
      await tick();
      const res = Q.portfolio(data, opts);
      const bench = indexBars ? bt.benchmark(indexBars, res.equity.map((e) => e.time), conf.capital) : null;
      const warnings = [];
      if (failed.length) {
        warnings.push('Không tải được ' + failed.length + ' mã' + (failed.length <= 12 ? ' (' + failed.join(', ') + ')' : '') + ', đã bỏ qua.');
      }
      if (BENCH && !indexBars) warnings.push('Không tải được ' + BENCH_LABEL + ' nên không có đường so sánh.');
      if (needsIndexMissing(conf, indexBars)) warnings.push('Chiến lược này so với VN-Index nhưng không tải được VN-Index, tín hiệu có thể thiếu.');
      if (conf.mode === 'rules') Q.scaleWarnings(conf.rules).forEach((w) => warnings.push(w));
      if (MK) marketWarnings(conf, okSyms).forEach((w) => warnings.push(w));
      else if (conf.universe !== 'symbol') {
        warnings.push('Danh sách mã là các mã đang niêm yết hôm nay; mã đã hủy niêm yết trong quá khứ không có trong dữ liệu (thiên lệch sống sót), nên kết quả có thể đẹp hơn thực tế.');
      }
      if (scores) warnings.push('Lọc theo điểm: mỗi phiên xếp hạng mã trong rổ thanh khoản hôm nay, chỉ mua mã từ 80 điểm, bán khi điểm dưới 70 hoặc chạm cắt lỗ, không dùng luật bán của chiến lược.');
      if (conf.marketMa && !indexBars) warnings.push('Không tải được ' + BENCH_LABEL + ' nên bộ lọc xu hướng thị trường không có tác dụng.');
      if (!MK) {
        // Mã đã giao dịch có phiên giảm quá biên độ sàn: thường là dữ liệu chưa điều chỉnh chia tách / cổ tức cổ phiếu → lãi lỗ sai.
        const traded = Array.from(new Set(res.trades.map((t) => t.symbol)));
        const odd = traded.filter((s) => {
          const band = (X && X.has(s) ? VN_BANDS.hnx : VN_BANDS[uni.info[s] && uni.info[s].exchange] || 0.07) + 0.005; // mã từng ở HNX: biên độ cũ 10%
          return bt.detectGaps(data.bars[s].filter((b) => b.time >= start), band).length > 0;
        });
        if (odd.length) {
          warnings.push(odd.length + ' mã đã giao dịch có phiên giảm quá biên độ sàn (' + odd.slice(0, 10).join(', ') + (odd.length > 10 ? '…' : '') +
            '): có thể dữ liệu chưa điều chỉnh chia tách hoặc cổ tức bằng cổ phiếu, lãi lỗ của các mã này có thể sai.');
        }
      }
      // Chạy lại không phí, thuế, trượt giá để thấy chi phí giao dịch ăn mất bao nhiêu mỗi năm.
      let gross = null;
      try {
        const g = Q.portfolio(data, Object.assign({}, opts, { costs: Object.assign({}, costs, { buyFee: 0, sellFee: 0, sellTax: 0, feePerUnit: 0 }), slippage: 0 }));
        gross = summaryOf(g);
      } catch (e) { gross = null; }
      let once = null; // cùng thiết lập nhưng mua một lần, bán một lần, để so với chia từng phần
      if (PT.on(conf)) { try { once = summaryOf(Q.portfolio(data, Object.assign({}, opts, PT.OFF))); } catch (e) { once = null; } }
      const ew = conf.universe === 'symbol' ? null : ewMetrics(data, conf.capital, start, opts.minValue);
      state.last = { conf: conf, data: data, res: res, opts: opts, start: start, bench: bench, gross: gross, ew: ew, once: once };
      renderStrategy(conf, res, bench, warnings);
      renderToday(conf, data);
      $('qt-wf').hidden = true;
      $('qt-wfo-verdict').hidden = true;
      $('qt-wfo-table').innerHTML = '';
      setStatus('ok', 'Đã chạy xong');
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
    } finally {
      setRunning(false, 'qt-run', 'Chạy backtest');
      $('qt-progress').hidden = true;
    }
  }

  // ---------- Xếp hạng chiến lược (thay trang Backtest) ----------
  // Chạy lần lượt mọi chiến lược có sẵn (tham số mặc định) với cùng phạm vi, kỳ, vốn, tỷ trọng, phí, cắt lỗ / chốt lời
  // của form Chiến lược, bằng Q.portfolio, rồi xếp theo chỉ số chọn (VST.backtest.sortRank).

  function initRank() {
    if (!$('qt-rank')) return;
    $('qt-rank-run').textContent = 'Xếp hạng cả ' + RANK_IDS.length + ' chiến lược';
    $('qt-rank-by').innerHTML = Object.keys(RANK_KEYS).map((k) => '<option value="' + k + '">' + esc(RANK_KEYS[k].label) + '</option>').join('');
    $('qt-rank-by').value = rankState.by;
    $('qt-rank-group').innerHTML = '<option value="">Tất cả</option>' + bt.GROUPS.filter((g) => RANK_IDS.some((id) => bt.STRATEGIES[id].group === g.id))
      .map((g) => '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
    renderRankFacts();
    $('qt-rank-by').addEventListener('change', function () { setRankBy(this.value); });
    $('qt-rank-group').addEventListener('change', function () { rankState.group = this.value; renderRank(); });
    $('qt-rank-edge').addEventListener('change', function () { rankState.edge = this.value; renderRank(); });
    $('qt-rank-head').addEventListener('click', function (e) {
      const th = e.target.closest('[data-sort]');
      if (th) setRankBy(th.dataset.sort);
    });
    $('qt-rank-body').addEventListener('click', function (e) {
      const b = e.target.closest('[data-strategy]');
      if (b) openRanked(b.dataset.strategy);
    });
  }

  // Bảng đo sẵn của Crypto, Forex & Vàng, Thị Trường Mỹ (VST.worldFacts.rows).
  function renderWorldRank() {
    const box = $('qt-rank-facts'), kind = factKind(); if (!box) return;
    if (!kind) { box.innerHTML = ''; return; }
    const d = VST.worldFacts.DEFS[kind], pc = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%', hold = d.holdName.charAt(0).toUpperCase() + d.holdName.slice(1);
    const cell = (v) => '<td class="num ' + tone(v) + '">' + pc(v) + '</td>';
    box.innerHTML = '<h3>Đã đo sẵn trên giá thật</h3><p class="dim small"><b class="ref">' + esc(d.head) + '</b> ' + esc(d.note) + ' Mỗi số là lãi cả danh mục mỗi năm, chia đều cho mọi mã, không có tín hiệu thì giữ tiền. Xếp theo mức ổn định qua hai giai đoạn. Bấm tên để chạy thử.</p>' +
      '<div class="table-scroll"><table class="board bt-table"><thead><tr><th>Chiến lược</th><th class="num">' + esc(d.p1) + '</th><th class="num">' + esc(d.p2) + '</th><th>Khi đo lại</th></tr></thead><tbody>' +
      '<tr class="bt-top"><td>' + esc(hold) + '</td>' + cell(d.hold[0]) + cell(d.hold[1]) + '<td class="dim">Mốc so sánh</td></tr>' +
      VST.worldFacts.rows(kind).filter((f) => okStrategy(f.id)).map((f) => '<tr title="' + esc(f.desc) + '"><td><button type="button" class="bt-rank-name" data-fact="' + f.id + '">' + bt.STRATEGIES[f.id].no + '. ' + esc(bt.STRATEGIES[f.id].name) + '</button></td>' +
        cell(f.a.cagr) + cell(f.b.cagr) + '<td class="' + f.cls + '">' + esc(f.label) + '</td></tr>').join('') + '</tbody></table></div>';
  }

  // Khung trống của tab: bảng đã đo sẵn cả thị trường với luật điểm (VST.strategyFacts.scoredRows), khỏi phải chạy mới có cái để xem.
  function renderRankFacts() {
    const box = $('qt-rank-facts');
    if (MK) { if (box) { renderWorldRank(); box.addEventListener('click', function (e) { const b = e.target.closest('[data-fact]'); if (b && !state.running) openRanked(b.dataset.fact); }); } return; }
    if (!box || !BY_SCORE || !VST.strategyFacts) return;
    const rows = VST.strategyFacts.scoredRows().filter((r) => bt.STRATEGIES[r.id]);
    const pc = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%';
    box.innerHTML = '<h3>Đã đo sẵn trên cả thị trường</h3><p class="dim small">Tín hiệu mua của từng chiến lược, chỉ mua mã từ 80 điểm, bán khi điểm dưới 70 hoặc lỗ 7%, danh mục 10 mã, đã trừ phí thuế. ' +
      'Mỗi số là trung bình 4 lần chọn mã ngẫu nhiên, cột Biên là lần thấp nhất đến cao nhất. Mua bất kỳ mã từ 80 điểm: +13,3% mỗi năm từ 2014, +2,7% từ 2022. Các chiến lược sát nhau trong biên thì coi như ngang nhau. Bấm tên để chạy thử với luật này.</p>' +
      '<div class="table-scroll"><table class="board bt-table"><thead><tr><th class="num">Hạng</th><th>Chiến lược</th><th class="num">Mỗi năm từ 2022</th><th class="num">Biên từ 2022</th><th class="num">Mỗi năm từ 2014</th></tr></thead><tbody>' +
      rows.map((r, i) => '<tr' + (r.good ? ' class="bt-top"' : '') + '><td class="num">' + (i + 1) + '</td><td><button type="button" class="bt-rank-name" data-fact="' + r.id + '">' + bt.STRATEGIES[r.id].no + '. ' + esc(bt.STRATEGIES[r.id].name) + '</button>' +
        (r.good ? ' <span class="dly-tag up">hợp luật điểm</span>' : '') + '</td><td class="num ' + tone(r.late) + '">' + pc(r.late) + '</td><td class="num dim">' + pc(r.lo) + ' đến ' + pc(r.hi) + '</td><td class="num ' + tone(r.all) + '">' + pc(r.all) + '</td></tr>').join('') +
      '</tbody></table></div>';
    box.addEventListener('click', function (e) {
      const b = e.target.closest('[data-fact]');
      if (!b || state.running) return;
      if (!$('qt-byscore').value) { $('qt-byscore').value = '2'; syncRankBy(true); }
      openRanked(b.dataset.fact);
    });
  }

  // Ô "Ưu tiên khi nhiều mã": có thêm "Mã nên xem trước" khi bật Lọc theo điểm. Đo ở mode=exit&what=port&money=16: xếp theo mức tăng 20 phiên từ 2022 lãi 3,6% mỗi năm, theo độ ưu tiên 8,5%, bốc ngẫu nhiên 7,0%.
  function syncRankBy(auto) {
    const sel = $('qt-rankby'), on = !!$('qt-byscore').value, had = sel.querySelector('option[value="prio"]');
    if (on && !had) sel.insertAdjacentHTML('afterbegin', '<option value="prio">Mã nên xem trước (theo điểm)</option>');
    if (on && auto) sel.value = 'prio';
    if (!on && had) { const was = sel.value; had.remove(); if (was === 'prio') sel.value = 'momentum'; }
  }

  function setRankBy(by) {
    if (!RANK_KEYS[by]) return;
    rankState.by = by;
    $('qt-rank-by').value = by;
    prefsPatch({ rankSort2: by });
    if (rankState.rows) sortRows(rankState.rows, by);
    renderRank();
  }

  // Mở chiến lược vừa bấm trong bảng xếp hạng ở tab Chiến lược (mẫu có sẵn, tham số mặc định) và chạy lại để xem chi tiết.
  function openRanked(id) {
    if (!okStrategy(id)) return;
    setTab('strategy');
    setMode('preset');
    $('qt-strategy').value = id;
    state.params[id] = {};
    state.template = null;
    renderParams();
    markTemplate();
    window.scrollTo(0, 0);
    runStrategy();
  }

  // Mã có lúc nào trong kỳ đạt GTGD trung bình 20 phiên tối thiểu (bỏ trước mã không bao giờ đủ thanh khoản cho nhanh).
  function reachesValue(bars, minValue, start) {
    for (let i = bars.length - 1; i >= 19 && bars[i].time >= start; i--) {
      if (Q.avgValue(bars, i, 20) >= minValue) return true;
    }
    return false;
  }

  async function runRank() {
    if (state.running || !$('qt-rank')) return;
    hideNotice();
    let conf, costs, rankEx;
    try {
      if (!RANK_IDS.length) throw new Q.QuantError('Không có chiến lược nào để xếp hạng.');
      conf = normConf(Object.assign(readRaw(), { mode: 'preset', strategy: RANK_IDS[0], params: {} }));
      costs = readCosts();
      rankEx = readExec();
    } catch (e) {
      showNotice(messageOf(e));
      return;
    }
    savePrefs();
    const N = RANK_IDS.length;
    setRunning(true, 'qt-rank-run', 'Đang xếp hạng…');
    try {
      const symbols = universeSymbols(conf.universe, conf.symbol);
      const look = Math.max.apply(null, RANK_IDS.map((id) => bt.STRATEGIES[id].lookback(bt.defaultParams(id))));
      const warm = Math.max(cfg.backtest.warmupDays, Math.ceil(look * 1.5) + 30);
      const days = Math.ceil(conf.period * 365.25) + warm;
      const withBench = BENCH && symbols.indexOf(BENCH) < 0;
      const loaded = await loadBars(withBench ? symbols.concat([BENCH]) : symbols, days, $('qt-progress'), 'Dữ liệu giá');
      const indexBars = BENCH ? loaded.bars[BENCH] || null : null;
      if (withBench) delete loaded.bars[BENCH];
      const failed = loaded.failed.filter((s) => !withBench || s !== BENCH);
      const start = Math.floor(Date.now() / 1000) - Math.round(conf.period * 365.25) * DAY;
      const minValue = conf.universe === 'symbol' ? 0 : minValueOf(conf.minValue);
      let okSyms = symbols.filter((s) => loaded.bars[s]);
      if (!okSyms.length) {
        throw new Q.QuantError(conf.universe === 'symbol'
          ? 'Không tải được dữ liệu của mã ' + conf.symbol + '. Kiểm tra lại mã hoặc thử lại sau.'
          : 'Không tải được dữ liệu giá. Kiểm tra kết nối mạng rồi thử lại.');
      }
      const loadedCount = okSyms.length;
      if (minValue) okSyms = okSyms.filter((s) => reachesValue(loaded.bars[s], minValue, start));
      if (!okSyms.length) throw new Q.QuantError('Không mã nào đạt giá trị giao dịch tối thiểu đã chọn trong kỳ. Hạ mức này rồi thử lại.');
      const data = { symbols: okSyms, bars: loaded.bars, index: MK ? null : indexBars, market: indexBars };
      const scores = await scoresOf(conf, days, loaded.bars, start, data);
      const base = Object.assign({
        capital: conf.capital, costs: costs, start: start,
        maxPositions: conf.maxPositions, positionPct: conf.positionPct / 100,
        stopLoss: conf.stopLoss / 100, takeProfit: conf.takeProfit / 100, minValue: minValue, rankBy: conf.rankBy,
      }, execOpts(conf, okSyms, rankEx));
      const rows = [];
      let times = null;
      const prog = $('qt-progress');
      for (let k = 0; k < N; k++) {
        const id = RANK_IDS[k], st = bt.STRATEGIES[id];
        prog.hidden = false;
        prog.textContent = 'Đang chạy chiến lược ' + (k + 1) + '/' + N + ': ' + st.no + '. ' + st.name + '…';
        setStatus('loading', 'Xếp hạng ' + (k + 1) + '/' + N);
        await tick();
        const row = { id: id, no: st.no, group: st.group, name: st.name, metrics: null, closed: 0, open: false, error: '' };
        try {
          const res = Q.portfolio(data, Object.assign({ def: { mode: 'preset', strategy: id, params: {} } }, base));
          const m = summaryOf(res);
          const from = oosFrom(res.equity);
          const oos = from ? Q.sliceMetrics(res, from, PPY) : null;
          if (oos) { m.oosCagr = oos.cagr; m.oosSharpe = oos.sharpe; m.oosReturn = oos.totalReturn; m.oosTrades = oos.trades + oos.openPositions; }
          row.equity = res.equity;
          row.oos = oos;
          row.metrics = m;
          row.closed = m.trades || 0;
          row.open = m.openPositions > 0;
          if (!times && res.equity.length > 1) times = res.equity.map((e) => e.time);
        } catch (e) {
          row.error = messageOf(e);
        }
        rows.push(row);
      }
      // Mốc so sánh: một mã → mua và giữ chính mã đó; cả rổ → chỉ số (VN-Index / mốc của thị trường).
      const holdBars = conf.universe === 'symbol' ? loaded.bars[conf.symbol] : indexBars;
      const hold = holdBars && times ? bt.metrics(bt.benchmark(holdBars, times, conf.capital), [], { periodsPerYear: PPY }) : null;
      const benchEq = holdBars && times ? bt.benchmark(holdBars, times, conf.capital) : null;
      const ew = conf.universe === 'symbol' ? null : ewMetrics(data, conf.capital, start, minValue);
      rows.forEach((r) => {
        r.edge = r.metrics ? Q.edge(r.metrics, r.oos, hold, ew) : null;
        if (r.equity) {
          const c = Q.consistency(r.equity, benchEq);
          r.metrics.yearsPos = c.years ? c.positive / c.years : null;
          r.cons = c;
        }
      });
      const combo = comboOf(rows, conf.capital, benchEq);
      rows.forEach((r) => { delete r.equity; });
      sortRows(rows, rankState.by);
      rankState.rows = rows;
      rankState.info = {
        conf: conf, hold: hold, ew: ew, holdLabel: conf.universe === 'symbol' ? 'Mua và giữ ' + conf.symbol : BENCH_LABEL,
        symbols: okSyms.length, loaded: loadedCount, failed: failed.length, noIndex: !MK && !indexBars,
        from: times ? times[0] : start, to: times ? times[times.length - 1] : Math.floor(Date.now() / 1000),
        oos: times ? oosFrom(times.map((t) => ({ time: t }))) : null, combo: combo,
      };
      $('qt-rank-empty').hidden = true;
      $('qt-rank').hidden = false;
      outTop('qt-rank');
      renderRank();
      setStatus('ok', 'Đã xếp hạng xong');
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
    } finally {
      setRunning(false, 'qt-rank-run', 'Xếp hạng cả ' + N + ' chiến lược');
      $('qt-progress').hidden = true;
    }
  }

  // Danh mục 3 chiến lược: chọn 3 chiến lược Sharpe tốt nhất ở 70% thời gian đầu (cần ≥ 10 lệnh đóng trong đoạn đó),
  // chia đều vốn, rồi xem kết quả ở 30% thời gian cuối — tránh chọn bằng chính dữ liệu dùng để chấm.
  function comboOf(rows, capital, benchEq) {
    const withEq = rows.filter((r) => r.equity && r.equity.length > 20);
    if (withEq.length < 3) return null;
    const from = oosFrom(withEq[0].equity);
    if (!from) return null;
    const scored = withEq.map((r) => {
      const isEq = r.equity.filter((e) => e.time < from);
      const m = bt.metrics(isEq, [], { periodsPerYear: PPY });
      return { r: r, sharpe: m.sharpe };
    }).filter((x) => x.sharpe != null && x.r.metrics && (x.r.metrics.trades || 0) - (x.r.oos ? x.r.oos.trades || 0 : 0) >= 10);
    scored.sort((a, b) => b.sharpe - a.sharpe);
    const pick = scored.slice(0, 3).map((x) => x.r);
    if (pick.length < 3) return null;
    const eq = Q.blend(pick.map((r) => r.equity), capital);
    const oosEq = eq.filter((e) => e.time >= from);
    const m = bt.metrics(oosEq, [], { periodsPerYear: PPY });
    const bm = benchEq ? bt.metrics(benchEq.filter((e) => e.time >= from), [], { periodsPerYear: PPY }) : null;
    const single = pick.map((r) => (r.oos ? r.oos.cagr : null));
    return { picks: pick.map((r) => r.no + '. ' + r.name), m: m, bench: bm, single: single, from: from };
  }

  function renderRank() {
    const rs = rankState, info = rs.info;
    if (!rs.rows || !info) return;
    const conf = info.conf;
    const scope = conf.universe === 'symbol' ? 'mã ' + conf.symbol : UNIVERSE_LABEL[conf.universe] + ' (' + info.symbols + ' mã)';
    $('qt-rank-title').textContent = 'Xếp hạng chiến lược · ' + scope;
    $('qt-rank-range').textContent = fmtDate(info.from) + ' – ' + fmtDate(info.to);
    const key = rs.by;
    $('qt-rank-head').innerHTML = '<tr><th class="num">Hạng</th><th>Chiến lược</th>' + RANK_COLS.map((c) =>
      '<th class="num' + (c.key === key ? ' bt-sorted' : '') + '" data-sort="' + c.key + '" title="Xếp theo ' + esc(RANK_KEYS[c.key].label) + '">' +
      esc(c.label) + (c.key === key ? (RANK_KEYS[c.key].better === 'high' ? ' ↓' : ' ↑') : '') + '</th>').join('') +
      '<th class="num">Số GD</th><th>Đánh giá</th></tr>';
    const ranked = rs.rows.filter((r) => r.rank != null);
    const best = ranked[0];
    const hold = info.hold ? info.hold.totalReturn : null;
    const keyLabel = RANK_KEYS[key].label;
    const lowLabel = /^(Sharpe|Sortino|Profit|CAGR|LN)/.test(keyLabel) ? keyLabel : keyLabel.charAt(0).toLowerCase() + keyLabel.slice(1);
    let sum = best ? 'Đứng đầu theo ' + esc(lowLabel) + ': <b>' + best.no + '. ' + esc(best.name) + '</b>. '
      : 'Không chiến lược nào có giao dịch trong khoảng này. ';
    if (hold != null) {
      const beat = ranked.filter((r) => r.metrics.totalReturn > hold).length;
      sum += esc(info.holdLabel) + ': <b class="' + tone(hold) + '">' + signedPct(hold) + '</b>, ' + beat + '/' + ranked.length + ' chiến lược có tổng lợi nhuận cao hơn. ';
    }
    if (info.ew && info.ew.cagr != null) {
      const beatEw = ranked.filter((r) => r.metrics.cagr != null && r.metrics.cagr > info.ew.cagr).length;
      sum += '<span title="Mỗi phiên chia đều vốn cho mọi mã đủ thanh khoản trong rổ, chưa trừ phí">Mua đều cả rổ</span>: LN năm hóa <b class="' + tone(info.ew.cagr) + '">' +
        signedPct(info.ew.cagr) + '</b>, ' + beatEw + '/' + ranked.length + ' chiến lược hơn. ';
    }
    const good = rs.rows.filter((r) => r.edge && r.edge.level === 'edge');
    sum += good.length
      ? '<b class="up">' + good.length + '</b>/' + rs.rows.length + ' chiến lược có lợi thế sau phí và vẫn lãi ở giai đoạn kiểm chứng' +
        (good.length <= 5 ? ' (' + good.map((r) => r.no + '. ' + esc(r.name)).join(', ') + ')' : '') + '. '
      : '<b class="down">Không chiến lược nào</b> có lợi thế rõ sau phí trong khoảng này: tín hiệu kỹ thuật đơn lẻ thường bị ' +
        (MK ? 'phí, trượt giá ăn mất hoặc thua việc mua và giữ. ' : 'phí, thuế và T+2 ăn mất hoặc thua việc mua và giữ (VN-Index, mua đều cả rổ). ');
    const notes = ['Tham số mặc định, cùng vốn, tỷ trọng, phí, trượt giá, cắt lỗ / chốt lời và bộ lọc thị trường như form bên trái.',
      'Giai đoạn kiểm chứng = 30% thời gian cuối' + (info.oos ? ' (từ ' + fmtDate(info.oos) + ')' : '') + '. Rê chuột lên cột Đánh giá để xem lý do. Bấm tên chiến lược để xem chi tiết.'];
    if (conf.universe !== 'symbol' && info.loaded > info.symbols) notes.push((info.loaded - info.symbols) + ' mã chưa lúc nào đạt giá trị giao dịch tối thiểu nên đã bỏ.');
    if (info.failed) notes.push('Không tải được ' + info.failed + ' mã.');
    if (info.noIndex) notes.push('Không tải được VN-Index nên chiến lược cần VN-Index không có tín hiệu.');
    const cb = info.combo;
    const comboHtml = cb ? '<br><b>Danh mục 3 chiến lược</b> (chọn theo Sharpe ở 70% thời gian đầu, chia đều vốn: ' + cb.picks.map(esc).join('; ') +
      '): ở 30% thời gian cuối LN năm hóa <b class="' + tone(cb.m.cagr) + '">' + signedPct(cb.m.cagr) + '</b>, Sharpe ' + (cb.m.sharpe == null ? '—' : fmtNum(cb.m.sharpe, 2)) +
      ', sụt giảm tối đa −' + fmtNum((cb.m.maxDrawdown || 0) * 100, 1) + '%' + (cb.bench ? ' (' + esc(info.holdLabel) + ' ' + signedPct(cb.bench.cagr) + ')' : '') +
      '. Kết hợp nhiều chiến lược thường giảm sụt giảm so với dùng một chiến lược. ' : '';
    const rn = conf.byScore ? { cls: conf.universe === 'all' ? 'up' : 'ref', head: 'Đang dùng luật điểm: mua mã từ 80 điểm' + (conf.byScore === 2 ? ', bỏ mã nên để sau' : '') + ', bán khi điểm dưới 70 hoặc lỗ ' + fmtNum(conf.stopLoss, 0) + '%.',
      text: conf.universe === 'all' ? 'Đây là phạm vi hợp nhất với luật này.' : 'Phạm vi hẹp có ít mã đạt 80 điểm nên tiền hay nằm chờ, so với VN-Index dễ thua; luật này được đo trên Toàn thị trường.' }
      : MK ? (function (k) { return k && { cls: 'ref', head: VST.worldFacts.DEFS[k].head, text: 'Thứ hạng dưới đây là quá khứ của các mã đang chọn, nên xem kèm nhãn đo lại cạnh tên chiến lược.' }; })(factKind())
        : VST.strategyFacts && VST.strategyFacts.rankNote(conf.universe);
    if (rn) sum = '<b class="' + rn.cls + '">' + esc(rn.head) + '</b> ' + esc(rn.text) + '<br>' + sum;
    $('qt-rank-sum').innerHTML = sum + comboHtml + '<br><span class="dim">' + esc(notes.join(' ')) + '</span>';
    const factOk = (r) => { const f = factOf(r.id); return !!f && (f.verdict === 'edge' || f.verdict === 'unsure'); };
    const edgeOk = (r) => !rs.edge || (rs.edge === 'fact' ? factOk(r) : !!r.edge && (r.edge.level === 'edge' || (rs.edge === 'weak' && r.edge.level === 'weak')));
    const rows = rs.rows.filter((r) => (!rs.group || r.group === rs.group) && edgeOk(r));
    $('qt-rank-body').innerHTML = rows.map(function (r) {
      const m = r.metrics;
      const name = '<button type="button" class="bt-rank-name" data-strategy="' + r.id + '">' + r.no + '. ' + esc(r.name) + '</button>';
      if (r.error || !m) {
        return '<tr class="dim"><td class="num">—</td><td>' + name + '</td><td colspan="' + (RANK_COLS.length + 2) + '">' + esc(r.error || '') + '</td></tr>';
      }
      const none = r.rank == null;
      return '<tr' + (none ? ' class="dim"' : r.rank <= 3 ? ' class="bt-top"' : '') + '><td class="num">' + (none ? '—' : r.rank) + '</td>' +
        '<td>' + name + (conf.byScore ? scoredTag(r.id) : factTag(r.id)) + '</td>' +
        (none ? '<td colspan="' + RANK_COLS.length + '">Không có giao dịch</td>'
          : RANK_COLS.map((c) => '<td class="num ' + (c.key === 'totalReturn' || c.key === 'cagr' || c.tone ? tone(m[c.key]) : '') + '">' + c.fmt(m, r) + '</td>').join('')) +
        '<td class="num">' + r.closed + (r.open ? '+' + m.openPositions : '') + '</td>' +
        '<td class="' + (r.edge ? EDGE_TONE[r.edge.level] : '') + '" title="' + esc(r.edge ? r.edge.reasons.join('; ') : '') + '">' + esc(r.edge ? r.edge.label : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="' + (RANK_COLS.length + 4) + '" class="state-msg is-empty">Không có chiến lược nào khớp bộ lọc đang chọn.</td></tr>';
  }

  // Giới hạn của Quant khi chạy cho Forex & Vàng / Crypto: nói rõ trên kết quả.
  function marketWarnings(conf, syms) {
    const out = ['Chỉ mua, không đòn bẩy, khớp ở giá mở cửa phiên sau tín hiệu, mua bán trong ngày được (T+0), khối lượng lẻ. ' +
      'Chưa tính ' + (MK.id === 'us' ? 'cổ tức' : 'phí qua đêm (swap)' + (MK.id === 'cr' ? ' / funding' : '')) + ', chênh lệch giá mua bán.' +
      (MK.id === 'us' ? '' : ' Muốn bán khống hoặc dùng đòn bẩy, dùng tab Backtest.')];
    if (MK.id === 'fx') {
      out.push('Lãi lỗ mỗi cặp tính theo % giá của chính cặp đó (đồng tiền định giá), chưa quy đổi về USD. Cặp tiền ngoài EUR/USD lấy tỷ giá tham chiếu ECB: chỉ có giá đóng cửa, ' +
        'không có khối lượng nên giá mở/cao/thấp bằng giá đóng cửa và không có chiến lược dùng khối lượng.');
    } else if (conf.universe !== 'symbol' && MK.id === 'us') {
      out.push('Rổ Nasdaq 100 / S&P 500 là danh sách thành phần hiện tại, không phải tại từng thời điểm trong quá khứ (thiên lệch sống sót). Giá Yahoo Finance đã điều chỉnh chia tách, chưa cộng cổ tức.');
    } else if (conf.universe !== 'symbol') {
      out.push('Danh sách top coin là danh sách theo vốn hóa hiện tại, không phải tại từng thời điểm trong quá khứ (thiên lệch sống sót). Coin mới niêm yết chỉ có dữ liệu từ ngày lên Binance.');
    }
    if (conf.mode === 'rules' && !HAS_VOL && /"k":"(volume|volsma)"/.test(JSON.stringify(conf.rules))) {
      out.push('Quy tắc có dùng khối lượng nhưng phần lớn cặp tiền không có khối lượng.');
    }
    return out;
  }

  function needsIndexMissing(conf, indexBars) {
    if (MK || indexBars) return false;
    if (conf.mode === 'rules') return Q.rulesNeedIndex(conf.rules);
    const st = bt.STRATEGIES[conf.strategy];
    return !!(st && st.needsIndex);
  }

  // Màn rộng (body.fitpage-2xl) cột kết quả .qt-out tự cuộn: có kết quả mới thì đưa cột về đầu.
  function outTop(id) {
    const out = $(id) && $(id).closest('.qt-out');
    if (out) out.scrollTop = 0;
  }

  function renderStrategy(conf, res, bench, warnings) {
    $('qt-empty').hidden = true;
    $('qt-result').hidden = false;
    outTop('qt-result');
    const warn = $('qt-warn');
    warn.innerHTML = warnings.map((w) => '<p>' + esc(w) + '</p>').join('');
    warn.hidden = !warnings.length;

    const m = summaryOf(res);
    const mi = benchMetrics(bench);
    const eq = res.equity;
    $('qt-title').textContent = conf.mode === 'rules' ? 'Chiến lược tự ghép' : bt.STRATEGIES[conf.strategy].name;
    $('qt-range').textContent = eq.length ? fmtDate(eq[0].time) + ' – ' + fmtDate(eq[eq.length - 1].time) : '';
    $('qt-desc').textContent = Q.describe(conf) + ' Phạm vi: ' +
      (conf.universe === 'symbol' ? 'mã ' + conf.symbol : UNIVERSE_LABEL[conf.universe] + ' (' + res.symbols.length + ' mã có dữ liệu)') + '.';

    $('qt-tiles').innerHTML = tilesHtml(m, mi, [
      { label: 'Sortino', value: m.sortino == null ? '—' : fmtNum(m.sortino, 2) },
      { label: 'Số giao dịch', value: fmtInt(m.trades) + (m.openPositions ? ' + ' + m.openPositions + ' đang giữ' : '') },
      { label: 'Tỷ lệ thắng', value: m.winRate == null ? '—' : fmtNum(m.winRate * 100, 1) + '%' },
      { label: 'Profit factor', value: m.profitFactor == null ? '—' : isFinite(m.profitFactor) ? fmtNum(m.profitFactor, 2) : '∞' },
      { label: 'Lãi TB / lỗ TB mỗi lệnh', value: (m.avgWin == null ? '—' : signedPct(m.avgWin)) + ' / ' + (m.avgLoss == null ? '—' : signedPct(m.avgLoss)) },
      { label: 'Kỳ vọng mỗi lệnh', value: signedPct(m.expectancy), cls: tone(m.expectancy) },
      { label: 'Thời gian có vốn', value: m.exposure == null ? '—' : fmtNum(m.exposure * 100, 0) + '%' },
      { label: 'Phí, thuế, trượt giá', value: m.costsPaid == null ? '—' : fmtMoneyShort(m.costsPaid) + (MK ? ' USD' : '') + (m.costsPct != null ? ' (' + fmtNum(m.costsPct * 100, 1) + '% vốn)' : '') },
      { label: 'Số mã đã giao dịch', value: fmtInt(m.symbolsTraded) },
      { label: 'Giữ trung bình', value: m.avgSessions == null ? '—' : fmtNum(m.avgSessions, 0) + ' phiên' },
    ]);
    // Một mã: so lợi thế với việc mua và giữ chính mã đó (thước đo đúng hơn VN-Index).
    let holdM = null;
    if (conf.universe === 'symbol' && res.equity.length > 1) {
      const sb = state.last && state.last.data && state.last.data.bars[conf.symbol];
      if (sb) holdM = bt.metrics(bt.benchmark(sb, res.equity.map((e) => e.time), conf.capital), [], { periodsPerYear: PPY });
    }
    edgeHtml($('qt-edge'), res, m, holdM || mi, holdM ? Object.assign({ conf: state.last.conf, gross: state.last.gross, market: state.last.data.market,
      holdLabel: 'mua và giữ ' + (MK ? M.display(conf.symbol) : conf.symbol), hold: holdM }) : null);
    PT.compare($('qt-edge'), m, state.last && state.last.once, signedPct);

    drawCharts('strategy', 'qt-equity', 'qt-dd', eq, bench);
    $('qt-years').innerHTML = yearsHtml(eq, bench);

    $('qt-trade-count').textContent = res.trades.length + ' lệnh';
    const trades = res.trades.slice().reverse();
    const MAX_ROWS = 500;
    $('qt-trades').innerHTML = trades.slice(0, MAX_ROWS).map(function (t) {
      const idx = res.trades.indexOf(t);
      const cls = t.pnl >= 0 ? 'up' : 'down';
      return '<tr class="qt-trade' + (t.open ? ' bt-open' : '') + '" data-trade="' + idx + '" tabindex="0" role="button">' +
        '<td><b>' + esc(t.symbol) + '</b></td><td>' + fmtDate(t.entryTime) + '</td><td class="num">' + fmtPrice(t.entryPrice, t.symbol) + '</td>' +
        '<td>' + (t.open ? '—' : fmtDate(t.exitTime)) + '</td><td class="num">' + fmtPrice(t.exitPrice, t.symbol) + '</td>' +
        '<td class="num">' + fmtQty(t.shares) + '</td><td class="num ' + cls + '">' + signedMoney(t.pnl) + '</td>' +
        '<td class="num ' + cls + '">' + signedPct(t.pnlPct) + '</td><td class="num">' + fmtInt(t.sessions) + '</td>' +
        '<td>' + esc(REASON[t.reason] || t.reason || '') + (PT.fillText(t) ? ' <small class="dim">' + PT.fillText(t) + '</small>' : '') + '</td></tr>';
    }).join('') + (trades.length > MAX_ROWS
      ? '<tr><td colspan="10" class="dim small">Hiện ' + MAX_ROWS + ' lệnh gần nhất trong tổng số ' + trades.length + ' lệnh.</td></tr>' : '') +
      (trades.length ? '' : '<tr><td colspan="10" class="dim small">Không có giao dịch nào trong khoảng thời gian này.</td></tr>');
  }

  // Đánh giá lợi thế sau phí: chỉ số cả kỳ, 30% thời gian cuối (kiểm chứng), so với mua và giữ chỉ số; kèm số lệnh bị chặn
  // do trần / sàn / thanh khoản / bộ lọc thị trường.
  // ctx (tùy chọn): { conf, gross, market } — mặc định lấy từ lần chạy chiến lược gần nhất (state.last).
  function edgeHtml(el, res, m, mi, ctx) {
    ctx = ctx || { conf: state.last && state.last.conf, gross: state.last && state.last.gross, market: state.last && state.last.data && state.last.data.market,
      ew: state.last && state.last.ew };
    if (!el) return;
    const from = oosFrom(res.equity);
    const oos = from ? Q.sliceMetrics(res, from, PPY) : null;
    const e = Q.edge(m, oos, mi, ctx.ew);
    const parts = ['<b>' + esc(e.label) + ':</b> ' + esc(e.reasons.join('; ').replace('mua và giữ chỉ số', ctx.holdLabel || 'mua và giữ chỉ số')) + '.'];
    if (ctx.hold && ctx.hold.cagr != null) parts[0] += ' ' + esc(ctx.holdLabel.charAt(0).toUpperCase() + ctx.holdLabel.slice(1)) + ': LN năm hóa ' + signedPct(ctx.hold.cagr) + '.';
    if (ctx.ew && ctx.ew.cagr != null) {
      parts[0] += ' <span title="Mỗi phiên chia đều vốn cho mọi mã đủ thanh khoản trong rổ, chưa trừ phí">Mua đều cả rổ: LN năm hóa ' + signedPct(ctx.ew.cagr) +
        ', Sharpe ' + (ctx.ew.sharpe == null ? '—' : fmtNum(ctx.ew.sharpe, 2)) + '</span>.';
    }
    if (oos) {
      parts.push('Giai đoạn kiểm chứng (từ ' + fmtDate(from) + '): LN năm hóa <b class="' + tone(oos.cagr) + '">' + signedPct(oos.cagr) + '</b>, Sharpe ' +
        (oos.sharpe == null ? '—' : fmtNum(oos.sharpe, 2)) + ', ' + fmtInt(oos.trades + oos.openPositions) + ' lệnh.');
    }
    const b = m.blocked;
    if (b) {
      const bl = [];
      if (b.ceiling) bl.push(fmtInt(b.ceiling) + ' lệnh mua bỏ vì mở cửa ở trần');
      if (b.floor) bl.push(fmtInt(b.floor) + ' lần chưa bán được vì sàn trắng bên mua');
      if (b.liquidity) bl.push(fmtInt(b.liquidity) + ' lệnh bị giảm khối lượng theo thanh khoản');
      if (b.market) bl.push(fmtInt(b.market) + (res.rebalances ? ' kỳ đổi danh mục không mua mới vì thị trường dưới MA' : ' tín hiệu mua bỏ vì thị trường dưới MA'));
      if (bl.length) parts.push('<span class="dim">' + esc(bl.join(', ')) + '.</span>');
    }
    const conf = ctx.conf;
    const gross = ctx.gross;
    if (gross && gross.cagr != null && m.cagr != null) {
      parts.push('Nếu không có phí, thuế, trượt giá: LN năm hóa <b class="' + tone(gross.cagr) + '">' + signedPct(gross.cagr) + '</b>, tức chi phí giao dịch ăn mất ' +
        fmtNum(Math.max(0, gross.cagr - m.cagr) * 100, 1) + ' điểm %/năm.' + (gross.cagr > 0 && m.cagr <= 0 ? ' Chiến lược có lãi trước phí nhưng giao dịch quá nhiều: thử chu kỳ dài hơn để ít lệnh hơn.' : ''));
    }
    const mkBars = ctx.market;
    const rg = mkBars ? Q.regimeSplit(res.equity, mkBars, 200, PPY) : null;
    if (rg && (rg.up.ann != null || rg.down.ann != null)) {
      const f = (x) => (x.ann == null ? '— (ít phiên)' : '<b class="' + tone(x.ann) + '">' + signedPct(x.ann) + '</b>/năm (' + fmtInt(x.days) + ' phiên)');
      parts.push('Khi ' + esc(BENCH_LABEL) + ' trên MA200: ' + f(rg.up) + '; dưới MA200: ' + f(rg.down) + '.' +
        (rg.down.ann != null && rg.down.ann < 0 && !(conf && conf.marketMa) ? ' Chiến lược lỗ khi thị trường xấu: thử bật "Lọc xu hướng thị trường".' : ''));
    }
    const bd = Q.breakdown(res.trades);
    if (bd.byReason.length) {
      parts.push('<span class="dim">Theo lý do bán: ' + bd.byReason.map((x) => esc(REASON[x.reason] || x.reason) + ' ' + fmtInt(x.n) + ' lệnh, TB ' +
        signedPct(x.avg)).join('; ') + '.</span>');
    }
    if (bd.topShare != null && bd.topShare > 0.6) {
      parts.push('Lãi phụ thuộc ít mã: 3 mã tốt nhất (' + bd.best.slice(0, 3).map((x) => esc(MK ? M.display(x.symbol) : x.symbol)).join(', ') + ') mang lại ' +
        fmtNum(bd.topShare * 100, 0) + '% lãi ròng' + (bd.topShare > 1 ? ', các mã còn lại cộng lại đang lỗ' : '') + ', kết quả có thể do may mắn.');
    }
    const mc = Q.monteCarlo(res.trades, { runs: 1000, fraction: conf ? (conf.universe === 'symbol' ? 1 : conf.positionPct / 100) : 0.1 });
    if (mc) {
      parts.push('<span class="dim">Xáo trộn thứ tự ' + fmtInt(mc.trades) + ' lệnh 1.000 lần (gần đúng): 90% số lần lợi nhuận từ ' + signedPct(mc.ret.p5) +
        ' đến ' + signedPct(mc.ret.p95) + ', sụt giảm tối đa có thể tới −' + fmtNum(mc.dd.p95 * 100, 1) + '%, xác suất lỗ ' + fmtNum(mc.lossProb * 100, 0) + '%.</span>');
    }
    if (e.level !== 'edge') parts.push('<span class="dim">Bấm "Kiểm chứng" để xem kết quả từng đoạn thời gian.</span>');
    // Hai dòng đầu (kết luận, giai đoạn kiểm chứng) luôn hiện; phần còn lại gói trong "Chi tiết đánh giá" cho gọn trên điện thoại.
    const head = parts.slice(0, oos ? 2 : 1), rest = parts.slice(head.length);
    el.innerHTML = head.join(' ') + (rest.length
      ? '<details class="qt-edge-more"><summary>Chi tiết đánh giá</summary><ul>' + rest.map((x) => '<li>' + x + '</li>').join('') + '</ul></details>' : '');
    el.className = 'qt-verdict ' + EDGE_CLASS[e.level];
    el.hidden = false;
  }

  function tilesHtml(m, mi, extra) {
    const vs = function (v, iv, fmt) { return mi && iv != null ? '<small>' + esc(BENCH_LABEL) + ' ' + fmt(iv) + '</small>' : ''; };
    const dd = (v) => (v == null ? '—' : '−' + fmtNum(v * 100, 1) + '%');
    const tiles = [
      { label: 'Tổng lợi nhuận', value: signedPct(m.totalReturn), cls: tone(m.totalReturn), sub: vs(m.totalReturn, mi && mi.totalReturn, signedPct) },
      { label: 'Lợi nhuận năm hóa', value: signedPct(m.cagr), cls: tone(m.cagr), sub: vs(m.cagr, mi && mi.cagr, signedPct) },
      { label: 'Sụt giảm tối đa', value: dd(m.maxDrawdown), cls: m.maxDrawdown > 0 ? 'down' : '', sub: vs(m.maxDrawdown, mi && mi.maxDrawdown, dd) },
      { label: 'Sharpe', value: m.sharpe == null ? '—' : fmtNum(m.sharpe, 2), sub: vs(m.sharpe, mi && mi.sharpe, (v) => fmtNum(v, 2)) },
      { label: 'Giá trị cuối', value: m.finalValue == null ? '—' : fmtMoneyShort(m.finalValue) + (MK ? ' USD' : '') },
    ].concat(extra || []);
    return tiles.map((t) => '<div class="qt-tile"><span>' + esc(t.label) + '</span><b class="' + (t.cls || '') + '">' + esc(t.value) + '</b>' + (t.sub || '') + '</div>').join('');
  }

  function yearsHtml(eq, bench) {
    const ys = Q.yearlyReturns(eq);
    const yi = bench ? Q.yearlyReturns(bench) : [];
    const im = {};
    yi.forEach((y) => { im[y.year] = y.ret; });
    if (!ys.length) return '<tbody><tr><td class="dim small">Chưa đủ dữ liệu.</td></tr></tbody>';
    if (!BENCH) {
      return '<thead><tr><th>Năm</th><th class="num">Chiến lược</th></tr></thead><tbody>' +
        ys.map((y) => '<tr><td>' + y.year + '</td><td class="num ' + tone(y.ret) + '">' + signedPct(y.ret) + '</td></tr>').join('') + '</tbody>';
    }
    return '<thead><tr><th>Năm</th><th class="num">Chiến lược</th><th class="num">' + esc(BENCH_LABEL) + '</th><th class="num">Chênh lệch</th></tr></thead><tbody>' +
      ys.map(function (y) {
        const iv = im[y.year];
        const diff = y.ret != null && iv != null ? y.ret - iv : null;
        return '<tr><td>' + y.year + '</td><td class="num ' + tone(y.ret) + '">' + signedPct(y.ret) + '</td>' +
          '<td class="num ' + tone(iv) + '">' + signedPct(iv) + '</td><td class="num ' + tone(diff) + '">' + signedPct(diff) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  // ---------- Kiểm chứng ----------

  async function runWalkForward() {
    if (state.running) return;
    if (!state.last) {
      showNotice('Chạy backtest trước, sau đó bấm "Kiểm chứng" để chia giai đoạn chạy thử và kiểm chứng.');
      return;
    }
    hideNotice();
    const L = state.last;
    $('qt-wf').hidden = false;
    $('qt-wf-verdict').textContent = 'Đang tính…';
    $('qt-wf-table').innerHTML = '';
    setStatus('loading', 'Đang kiểm chứng…');
    await tick();
    try {
      const end = L.res.equity.length ? L.res.equity[L.res.equity.length - 1].time : Math.floor(Date.now() / 1000);
      const wf = Q.walkForward(function (a, b) {
        return Q.portfolio(L.data, Object.assign({}, L.opts, { start: a, end: b }));
      }, L.start, end, { ratio: Number($('qt-wf-ratio').value), folds: Number($('qt-wf-folds').value), ppy: PPY });
      const v = $('qt-wf-verdict');
      v.textContent = wf.verdict.text;
      v.className = 'qt-verdict qt-v-' + wf.verdict.level;
      $('qt-wf-range').textContent = 'Mốc chia: ' + fmtDate(wf.split);
      const rows = [wf.inSample, wf.outSample].concat(wf.folds);
      $('qt-wf-table').innerHTML = '<thead><tr><th>Giai đoạn</th><th>Từ – đến</th><th class="num">Tổng LN</th><th class="num">LN năm hóa</th>' +
        '<th class="num">Sụt giảm</th><th class="num">Sharpe</th><th class="num">Lệnh</th></tr></thead><tbody>' +
        rows.map(function (r, i) {
          const m = r.metrics;
          const head = '<tr' + (i === 2 ? ' class="qt-wf-sep"' : '') + '><td><b>' + esc(r.label) + '</b></td><td class="small">' + fmtDate(r.from) + ' – ' + fmtDate(r.to) + '</td>';
          if (!m) return head + '<td colspan="5" class="dim small">' + esc(r.error) + '</td></tr>';
          return head + '<td class="num ' + tone(m.totalReturn) + '">' + signedPct(m.totalReturn) + '</td><td class="num ' + tone(m.cagr) + '">' +
            signedPct(m.cagr) + '</td><td class="num">' + (m.maxDrawdown == null ? '—' : '−' + fmtNum(m.maxDrawdown * 100, 1) + '%') +
            '</td><td class="num">' + (m.sharpe == null ? '—' : fmtNum(m.sharpe, 2)) + '</td><td class="num">' + fmtInt(m.trades + m.openPositions) + '</td></tr>';
        }).join('') + '</tbody>';
      setStatus('ok', 'Đã kiểm chứng');
      $('qt-wf').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      $('qt-wf-verdict').textContent = messageOf(e);
      $('qt-wf-verdict').className = 'qt-verdict qt-v-error';
      setStatus('error', 'Lỗi');
    }
  }

  // ---------- Tối ưu tham số có kiểm chứng (walk-forward neo) ----------

  async function runWfo() {
    if (state.running || !state.last) return;
    const L = state.last;
    const v = $('qt-wfo-verdict');
    v.hidden = false;
    $('qt-wfo-table').innerHTML = '';
    const btn = $('qt-wfo-run');
    btn.disabled = true;
    state.running = true;
    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    try {
      const end = L.res.equity.length ? L.res.equity[L.res.equity.length - 1].time : Math.floor(Date.now() / 1000);
      const isRules = L.conf.mode === 'rules';
      // Mỗi ứng viên là một định nghĩa chiến lược (def) + nhãn để hiện.
      let cands, baseDef, label;
      if (isRules) {
        const rc = Q.optRuleCandidates(L.conf.rules);
        cands = rc.map((x) => ({ def: { mode: 'rules', rules: x.rules }, label: x.label }));
        baseDef = { mode: 'rules', rules: L.conf.rules };
      } else {
        const st = bt.STRATEGIES[L.conf.strategy];
        const keys = st.params.filter((d) => !d.options).slice(0, 2);
        label = (p) => keys.map((d) => d.label + ' ' + p[d.key]).join(', ');
        cands = Q.optCandidates(L.conf.strategy, L.conf.params).map((p) => ({ def: { mode: 'preset', strategy: L.conf.strategy, params: p }, label: label(p) }));
        baseDef = { mode: 'preset', strategy: L.conf.strategy, params: L.conf.params };
      }
      if (cands.length < 2) throw new Q.QuantError('Chiến lược không có chu kỳ / tham số số nào để tối ưu.');
      const splits = Q.wfoSplits(L.start, end, 5);
      const total = cands.length * splits.length + splits.length * 2;
      let done = 0;
      const run = (def, a, b) => {
        try { return Q.portfolio(L.data, Object.assign({}, L.opts, { def: def, start: a, end: b })); }
        catch (e) { return null; }
      };
      const rows = [];
      for (const sp of splits) {
        let best = null, bestScore = -Infinity;
        for (const c of cands) {
          const r = run(c.def, sp.trainFrom, sp.trainTo);
          const sc = r ? Q.optScore(summaryOf(r), 5) : -Infinity;
          if (sc > bestScore) { bestScore = sc; best = c; }
          if (++done % 4 === 0) { v.textContent = 'Đang tối ưu ' + done + '/' + total + ' lần chạy…'; setStatus('loading', 'Tối ưu ' + done + '/' + total); await yieldUi(); }
        }
        const chosen = best || { def: baseDef, label: 'gốc' };
        const test = run(chosen.def, sp.testFrom, sp.testTo);
        const base = run(baseDef, sp.testFrom, sp.testTo);
        done += 2;
        rows.push({ sp: sp, params: chosen, found: !!best, test: test, base: base,
          mt: test ? summaryOf(test) : null, mb: base ? summaryOf(base) : null });
        await yieldUi();
      }
      const chain = (k) => {
        const segs = rows.map((r) => (r[k] ? r[k].equity : null)).filter(Boolean);
        const eq = Q.chainEquity(segs, L.conf.capital);
        const trades = [].concat.apply([], rows.map((r) => (r[k] ? r[k].trades : [])));
        return eq.length > 1 ? bt.metrics(eq, trades, { periodsPerYear: PPY }) : null;
      };
      const opt = chain('test'), def = chain('base');
      const distinct = new Set(rows.map((r) => r.params.label)).size;
      let level = 'ok', text;
      if (!opt) { level = 'error'; text = 'Không chạy được các đoạn kiểm chứng.'; }
      else if ((opt.cagr || 0) <= 0) {
        level = 'error';
        text = 'Kể cả khi mỗi đoạn đều chọn tham số tốt nhất trên dữ liệu trước đó, ghép các đoạn kiểm chứng vẫn lỗ (LN năm hóa ' + signedPct(opt.cagr) +
          '). Chiến lược này không có lợi thế ổn định; chỉnh tham số trên quá khứ sẽ không giúp ra tiền.';
      } else if (def && (opt.cagr || 0) < (def.cagr || 0)) {
        level = 'weak';
        text = 'Tham số tối ưu theo quá khứ cho kết quả tương lai kém hơn tham số mặc định (LN năm hóa ' + signedPct(opt.cagr) + ' so với ' + signedPct(def.cagr) +
          '): tối ưu đang khớp nhiễu. Nên giữ tham số mặc định.';
      } else {
        text = 'Ghép các đoạn kiểm chứng: LN năm hóa ' + signedPct(opt.cagr) + ', Sharpe ' + (opt.sharpe == null ? '—' : fmtNum(opt.sharpe, 2)) +
          ', sụt giảm tối đa −' + fmtNum((opt.maxDrawdown || 0) * 100, 1) + '%' + (def ? ' (tham số mặc định: ' + signedPct(def.cagr) + ')' : '') + '.';
      }
      if (opt && distinct > Math.ceil(rows.length / 2)) text += ' Tham số được chọn thay đổi nhiều giữa các đoạn (' + distinct + '/' + rows.length + ' bộ khác nhau): kết quả kém ổn định.';
      v.textContent = text;
      v.className = 'qt-verdict qt-v-' + level;
      $('qt-wfo-table').innerHTML = '<thead><tr><th>Đoạn kiểm chứng</th><th>Tham số chọn</th><th class="num">LN (chọn)</th><th class="num">Sharpe</th>' +
        '<th class="num">LN (mặc định)</th><th class="num">Lệnh</th></tr></thead><tbody>' +
        rows.map((r, i) => '<tr><td class="small">' + (i + 1) + '. ' + fmtDate(r.sp.testFrom) + ' – ' + fmtDate(r.sp.testTo) + '</td>' +
          '<td class="small">' + esc(r.found ? r.params.label : 'Không bộ nào đủ lệnh, dùng mặc định') + '</td>' +
          '<td class="num ' + (r.mt ? tone(r.mt.totalReturn) : '') + '">' + (r.mt ? signedPct(r.mt.totalReturn) : '—') + '</td>' +
          '<td class="num">' + (r.mt && r.mt.sharpe != null ? fmtNum(r.mt.sharpe, 2) : '—') + '</td>' +
          '<td class="num ' + (r.mb ? tone(r.mb.totalReturn) : '') + '">' + (r.mb ? signedPct(r.mb.totalReturn) : '—') + '</td>' +
          '<td class="num">' + (r.mt ? fmtInt(r.mt.trades + r.mt.openPositions) : '—') + '</td></tr>').join('') + '</tbody>';
      setStatus('ok', 'Đã tối ưu có kiểm chứng');
    } catch (e) {
      v.textContent = messageOf(e);
      v.className = 'qt-verdict qt-v-error';
      setStatus('error', 'Lỗi');
    } finally {
      state.running = false;
      btn.disabled = false;
    }
  }

  // ---------- Xuất CSV ----------

  function downloadCsv(name, header, body) {
    const blob = new Blob([bt.toCsv(header, body)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + (MK ? '-' + MK.id : '') + '_' + new Date(Date.now() + VN_OFFSET * 1000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const r4 = (v, d) => (v == null || !isFinite(v) ? '' : Math.round(v * Math.pow(10, d)) / Math.pow(10, d));

  // Danh sách giao dịch của lần chạy chiến lược gần nhất.
  function exportTrades() {
    const L = state.last;
    if (!L || !L.res.trades.length) { showNotice('Chưa có giao dịch nào để xuất. Chạy backtest trước.'); return; }
    downloadCsv('quant-giao-dich', ['Mã', 'Ngày mua', 'Giá mua', 'Ngày bán', 'Giá bán', 'Khối lượng', 'Lãi/lỗ', 'Lãi/lỗ (%)', 'Số phiên', 'Lý do'],
      L.res.trades.map((t) => [MK ? M.display(t.symbol) : t.symbol, fmtDate(t.entryTime), r4(t.entryPrice, 4), t.open ? '' : fmtDate(t.exitTime),
        r4(t.exitPrice, 4), t.shares, Math.round(t.pnl), r4(t.pnlPct * 100, 2), t.sessions, REASON[t.reason] || t.reason]));
  }

  // Bảng xếp hạng chiến lược đang hiện (theo thứ tự và bộ lọc).
  function exportRank() {
    const rs = rankState;
    if (!rs.rows) { showNotice('Chưa có bảng xếp hạng. Bấm "Xếp hạng" trước.'); return; }
    const pc = (v) => (v == null ? '' : r4(v * 100, 2));
    downloadCsv('quant-xep-hang', ['Hạng', 'Chiến lược', 'Tổng LN (%)', 'CAGR (%)', 'Sụt giảm tối đa (%)', 'Sharpe', 'Tỷ lệ thắng (%)', 'Profit factor',
      'CAGR kiểm chứng (%)', 'Sharpe kiểm chứng', 'Năm có lãi', 'Số lệnh', 'Đánh giá', 'Lý do'],
      rs.rows.map((r) => {
        const m = r.metrics || {};
        return [r.rank == null ? '' : r.rank, r.no + '. ' + r.name, pc(m.totalReturn), pc(m.cagr), pc(m.maxDrawdown), r4(m.sharpe, 2), pc(m.winRate),
          m.profitFactor != null && isFinite(m.profitFactor) ? r4(m.profitFactor, 2) : '', pc(m.oosCagr), r4(m.oosSharpe, 2),
          r.cons ? r.cons.positive + '/' + r.cons.years : '', r.closed, r.edge ? r.edge.label : (r.error || ''), r.edge ? r.edge.reasons.join('; ') : ''];
      }));
  }

  // ---------- Tín hiệu hôm nay ----------

  function renderToday(conf, data) {
    const box = $('qt-today');
    let sig;
    try { sig = Q.todaySignals(defOf(conf), data, 5, conf.universe === 'symbol' ? 0 : minValueOf(conf.minValue)); } catch (e) { box.innerHTML = '<p class="dim small">' + esc(messageOf(e)) + '</p>'; return; }
    $('qt-today-date').textContent = sig.time ? 'phiên ' + fmtDate(sig.time) : '';
    const list = function (arr, cls, label) {
      if (!arr.length) return '<p class="dim small">' + label + ': không có mã nào.</p>';
      return '<p class="small"><b class="' + cls + '">' + label + ' (' + arr.length + ')</b></p><div class="qt-symlist">' +
        arr.slice(0, 60).map((s) => '<button type="button" class="chip qt-sym" data-sym="' + esc(s) + '">' + esc(s) + '</button>').join('') +
        (arr.length > 60 ? '<span class="dim small">…và ' + (arr.length - 60) + ' mã khác</span>' : '') + '</div>';
    };
    const mUp = state.last && state.last.res ? state.last.res.marketUp : null;
    const mNote = mUp === false
      ? '<p class="small"><b class="down">' + esc(BENCH_LABEL) + ' đang dưới MA' + conf.marketMa + '</b>: theo bộ lọc thị trường, chưa mua mới' +
        (conf.marketExit ? ' và nên giữ tiền.' : '.') + '</p>'
      : mUp === true ? '<p class="small"><b class="up">' + esc(BENCH_LABEL) + ' đang trên MA' + conf.marketMa + '</b>: bộ lọc thị trường cho phép mua.</p>' : '';
    const held = state.last && state.last.res ? state.last.res.trades.filter((t) => t.open) : [];
    const heldHtml = held.length
      ? '<p class="small"><b>Đang nắm giữ theo chiến lược (' + held.length + ')</b></p><div class="table-scroll"><table class="board bt-table"><thead><tr>' +
        '<th>Mã</th><th>Ngày mua</th><th class="num">Giá vốn</th><th class="num">Giá cuối</th><th class="num">Lãi/lỗ</th><th class="num">Bán nếu đóng cửa dưới</th>' +
        '<th class="num">Chốt lời</th></tr></thead><tbody>' +
        held.slice(0, 40).map((t) => '<tr><td><button type="button" class="qt-link" data-sym="' + esc(t.symbol) + '">' + esc(MK ? M.display(t.symbol) : t.symbol) + '</button>' +
          (t.pendingExit ? ' <span class="down small">chờ bán (' + esc(REASON[t.pendingExit] || t.pendingExit) + ')</span>' : t.next ? ' <span class="ref small">phiên tới ' + (t.next === 'add' ? 'mua thêm' : 'bán bớt') + '</span>' : '') + '</td>' +
          '<td>' + fmtDate(t.entryTime) + '</td><td class="num">' + fmtPrice(t.entryPrice, t.symbol) + '</td><td class="num">' + fmtPrice(t.exitPrice, t.symbol) + '</td>' +
          '<td class="num ' + tone(t.pnlPct) + '">' + signedPct(t.pnlPct) + '</td><td class="num">' + (t.stop ? fmtPrice(t.stop, t.symbol) : '—') + '</td>' +
          '<td class="num">' + (t.target ? fmtPrice(t.target, t.symbol) : '—') + '</td></tr>').join('') + '</tbody></table></div>'
      : '';
    // Kế hoạch lệnh cho tối đa 12 mã báo mua: khối lượng, mức cắt lỗ dự kiến theo cùng thiết lập với backtest.
    const L0 = state.last;
    let planHtml = '';
    if (L0 && sig.buy.length && mUp !== false) { // bộ lọc thị trường đang chặn mua mới thì không lập kế hoạch
      const eqv = L0.res.equity.length ? L0.res.equity[L0.res.equity.length - 1].value : conf.capital;
      const bands = L0.opts.bands || {};
      const rowsP = sig.buy.slice(0, 12).map((sym) => {
        const p = Q.orderPlan(data.bars[sym], { equity: eqv, positionPct: (conf.universe === 'symbol' ? 1 : conf.positionPct / 100) / (conf.inParts || 1), sizing: conf.sizing,
          riskPct: 0.01 / (conf.inParts || 1), stopLoss: conf.stopLoss / 100, atrStop: conf.atrStop, costs: L0.opts.costs, band: bands[sym] || 0 });
        return p ? { sym: sym, p: p } : null;
      }).filter(Boolean);
      if (rowsP.length) {
        planHtml = '<p class="small"><b>Kế hoạch lệnh phiên tới</b> <span class="dim">(theo vốn hiện tại ' + fmtMoneyShort(eqv) + (MK ? ' USD' : '') +
          ' của backtest; khớp giá mở cửa, mở cửa ở trần thì bỏ' + (conf.inParts > 1 ? '; đây là phần đầu trong ' + conf.inParts + ' phần' : '') + ')</span>' +
          (conf.universe !== 'symbol' && held.length >= conf.maxPositions
            ? ' <span class="ref">Danh mục đã đủ ' + conf.maxPositions + ' mã: theo chiến lược chỉ mua khi có mã bán ra.</span>' : '') +
          '</p><div class="table-scroll"><table class="board bt-table"><thead><tr>' +
          '<th>Mã</th><th class="num">Giá đóng cửa</th><th class="num">Khối lượng</th><th class="num">Giá trị</th><th class="num">Cắt lỗ dự kiến</th>' +
          (MK ? '' : '<th class="num">Trần phiên tới</th>') + '</tr></thead><tbody>' +
          rowsP.map((r) => '<tr><td><button type="button" class="qt-link" data-sym="' + esc(r.sym) + '">' + esc(MK ? M.display(r.sym) : r.sym) + '</button></td>' +
            '<td class="num">' + fmtPrice(r.p.price, r.sym) + '</td><td class="num">' + fmtQty(r.p.shares) + '</td><td class="num">' + fmtMoneyShort(r.p.value) + '</td>' +
            '<td class="num">' + (r.p.stop ? fmtPrice(r.p.stop, r.sym) : '—') + '</td>' + (MK ? '' : '<td class="num">' + (r.p.ceiling ? fmtPrice(r.p.ceiling, r.sym) : '—') + '</td>') +
            '</tr>').join('') + '</tbody></table></div>';
      }
    }
    box.innerHTML = mNote + list(sig.buy, 'up', 'Tín hiệu mua') + planHtml + list(sig.sell, 'down', data.scores ? 'Vừa rơi xuống dưới 70 điểm' : 'Tín hiệu bán') + heldHtml +
      '<p class="form-hint">Tín hiệu theo giá đóng cửa phiên gần nhất; nếu vào lệnh thì khớp ở phiên kế tiếp.</p>';
    box.querySelectorAll('[data-sym]').forEach(function (b) {
      b.addEventListener('click', function () { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(b.dataset.sym)); });
    });
    state.last.today = sig;
    if (MK) return;
    const canPaper = conf.mode === 'preset' && !conf.byScore;
    $('qt-to-paper').disabled = !canPaper;
    $('qt-paper-note').textContent = canPaper
      ? 'Tạo danh mục giả lập theo dõi từ hôm nay với tối đa ' + cfg.paper.maxSymbols + ' mã: mã có tín hiệu mua hôm nay và mã chiến lược đang nắm giữ.'
      : conf.byScore ? 'Danh mục giả lập chưa chạy được luật điểm. Tắt ô Lọc theo điểm rồi chạy lại nếu muốn đẩy sang; mã có điểm mua mỗi ngày xem ở tab Hôm nay.'
      : 'Danh mục giả lập chỉ chạy được các chiến lược có sẵn. Chiến lược tự ghép quy tắc chưa đẩy sang được; hãy chọn mẫu hoặc chiến lược có sẵn.';
  }

  // ---------- Đẩy sang Danh mục giả lập ----------

  async function pushToPaper() {
    const L = state.last;
    if (MK || !L || L.conf.mode !== 'preset' || L.conf.byScore) return;
    const max = cfg.paper.maxSymbols;
    let symbols;
    if (L.conf.universe === 'symbol') symbols = [L.conf.symbol];
    else {
      const held = L.res.trades.filter((t) => t.open).map((t) => t.symbol);
      const buys = (L.today && L.today.buy) || [];
      symbols = [];
      buys.concat(held).forEach((s) => { if (symbols.indexOf(s) < 0) symbols.push(s); });
      if (!symbols.length) {
        // Không có mã nào đang nắm giữ hay có tín hiệu: lấy các mã giao dịch nhiều nhất trong backtest.
        const count = {};
        L.res.trades.forEach((t) => { count[t.symbol] = (count[t.symbol] || 0) + 1; });
        symbols = Object.keys(count).sort((a, b) => count[b] - count[a]);
      }
      symbols = symbols.slice(0, max);
    }
    if (!symbols.length) { showNotice('Chưa có mã nào để đưa vào danh mục giả lập.'); return; }
    const capital = Math.max(L.conf.capital, symbols.length * 1e6);
    const today = new Date(Date.now() + VN_OFFSET * 1000).toISOString().slice(0, 10);
    let config;
    try {
      const raw = Q.toPaperConfig(L.conf, symbols, today, capital);
      config = VST.paper.normalize(raw, { maxSymbols: max, isSymbol: (s) => !!uni.info[s] });
    } catch (e) {
      showNotice(messageOf(e));
      return;
    }
    const st = bt.STRATEGIES[L.conf.strategy];
    const name = ('Quant: ' + st.name).slice(0, 60);
    const extra = [L.conf.sizing === 'vol' ? 'chia vốn theo biến động' : '', PT.on(L.conf) ? 'mua bán từng phần' : ''].filter(Boolean);
    const ok = window.confirm('Tạo danh mục giả lập "' + name + '" với ' + symbols.length + ' mã (' + symbols.join(', ') + '), vốn ' +
      fmtMoney(capital) + ' đ chia đều, theo dõi từ hôm nay?' +
      (extra.length ? '\n\nDanh mục giả lập dùng chiến lược, cắt lỗ (%, động, ATR), chốt lời và lọc thị trường; chưa áp dụng ' + extra.join(', ') + '.' : ''));
    if (!ok) return;
    $('qt-to-paper').disabled = true;
    try {
      const res = await client.from('paper_portfolios').insert({ name: name, config: config }).select('id').single();
      if (res.error) { showNotice(paperDbMessage(res.error)); return; }
      $('qt-paper-note').innerHTML = 'Đã tạo danh mục "' + esc(name) + '". <a href="paper.html">Mở Danh mục giả lập</a>.';
      setStatus('ok', 'Đã tạo danh mục giả lập');
    } catch (e) {
      showNotice(paperDbMessage(e));
    } finally {
      $('qt-to-paper').disabled = false;
    }
  }

  function paperDbMessage(err) {
    const msg = String((err && err.message) || '');
    if (/limit|tối đa|20/.test(msg) && /paper/i.test(msg)) return 'Bạn đã có tối đa ' + cfg.paper.maxPortfolios + ' danh mục giả lập. Xóa bớt ở trang Danh mục giả lập rồi thử lại.';
    if (err && (err.code === 'PGRST205' || err.code === '42P01')) return 'Chưa có bảng Danh mục giả lập trong Supabase.';
    return 'Không tạo được danh mục giả lập: ' + (msg || 'lỗi không rõ') + '.';
  }

  // ---------- Biểu đồ giao dịch ----------

  let tradeChart = null;

  function onTradeClick(e) {
    const tr = e.target.closest('tr[data-trade]');
    if (!tr || !state.last) return;
    openTrade(state.last.res.trades[Number(tr.dataset.trade)]);
  }

  function openTrade(t) {
    if (!t) return;
    const bars = state.last.data.bars[t.symbol];
    if (!bars) return;
    const from = Math.max(0, t.entryIndex - 60), to = Math.min(bars.length, t.exitIndex + 40);
    const slice = bars.slice(from, to);
    $('qt-modal').hidden = false;
    document.body.classList.add('qt-modal-open');
    $('qt-modal-title').textContent = t.symbol + ': ' + fmtDate(t.entryTime) + (t.open ? ' (đang giữ)' : ' – ' + fmtDate(t.exitTime));
    $('qt-modal-info').textContent = 'Mua ' + fmtQty(t.shares) + (MK ? '' : ' CP') + ' giá ' + fmtPrice(t.entryPrice, t.symbol) +
      (t.open ? ', giá hiện tại ' : ', bán giá ') + fmtPrice(t.exitPrice, t.symbol) + ': ' + signedPct(t.pnlPct) + ' (' + signedMoney(t.pnl) + (MK ? ' USD' : ' đ') + '). ' +
      (REASON[t.reason] || '') + (PT.fillText(t) ? '. ' + PT.fillText(t) + ', giá trên là bình quân: ' +
        t.fills.map((f) => (f.side === 'buy' ? 'mua ' : 'bán ') + fmtQty(f.shares) + ' giá ' + fmtPrice(f.px, t.symbol) + ' ngày ' + fmtDate(f.t)).join('; ') + '.' : '');
    $('qt-modal-open').onclick = function () { closeModal(); VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(t.symbol)); };
    if (!tradeChart) {
      const C = readColors();
      const chart = LWC.createChart($('qt-modal-chart'), baseOptions(C));
      const series = chart.addCandlestickSeries(candleColors(C));
      tradeChart = { chart: chart, series: series };
    }
    const C = readColors();
    tradeChart.chart.applyOptions({ localization: { locale: 'vi-VN', priceFormatter: (p) => fmtPrice(p, t.symbol) } });
    tradeChart.series.setData(slice.map((b) => ({ time: b.time + VN_OFFSET, open: b.open, high: b.high, low: b.low, close: b.close })));
    const markers = t.fills.map((f) => (f.side === 'buy' ? { time: f.t + VN_OFFSET, position: 'belowBar', color: C.up, shape: 'arrowUp', text: 'Mua' }
      : { time: f.t + VN_OFFSET, position: 'aboveBar', color: C.down, shape: 'arrowDown', text: f.reason === 'part' ? 'Bán bớt' : 'Bán' }));
    tradeChart.series.setMarkers(markers);
    requestAnimationFrame(() => tradeChart.chart.timeScale().fitContent());
    $('qt-modal-close').focus();
  }

  function closeModal() {
    $('qt-modal').hidden = true;
    document.body.classList.remove('qt-modal-open');
  }

  // ---------- Xoay vòng nhân tố ----------

  async function runFactor() {
    if (state.running) return;
    hideNotice();
    const weights = {};
    $('qf-weights').querySelectorAll('[data-weight]').forEach((el) => { weights[el.dataset.weight] = Number(el.value) || 0; });
    const universe = $('qf-universe').value;
    const topN = Math.round(Number($('qf-topn').value));
    const minValue = Number($('qf-minvalue').value);
    const capital = Math.round(Number($('qf-capital').value));
    const fMa = BENCH ? Number($('qf-mkt').value) || 0 : 0, fExit = $('qf-mkt-exit').value === '1';
    const fRebal = $('qf-rebal').value, fAbsMom = $('qf-absmom').value === '1', fStock = $('qf-stockflt').value;
    let costs, ex;
    try {
      checkCapital('qf-capital');
      costs = readCosts();
      ex = readExec();
      if (!(topN >= 2 && topN <= 30)) throw new Q.QuantError('Số mã nắm giữ từ 2 đến 30.');
      if (MK) {
        if (!(capital >= MK.minCapital && capital <= MK.maxCapital)) throw new Q.QuantError('Vốn ban đầu từ ' + MK.minCapital + ' đến 1 tỷ USD.');
        if (HAS_VOL && !(minValue >= 0 && minValue <= 10000)) throw new Q.QuantError('Giá trị giao dịch tối thiểu từ 0 đến 10.000 triệu USD.');
      } else {
        if (!(capital >= 1e6 && capital <= 1e12)) throw new Q.QuantError('Vốn ban đầu từ 1 triệu đến 1.000 tỷ đồng.');
        if (!(minValue >= 0 && minValue <= 1000)) throw new Q.QuantError('Giá trị giao dịch tối thiểu từ 0 đến 1.000 tỷ đồng.');
      }
      const cw = Q.cleanWeights(weights);
      if (!Object.keys(cw.weights).some((k) => cw.weights[k] > 0)) {
        throw new Q.QuantError('Đặt trọng số lớn hơn 0 cho ít nhất một nhân tố.');
      }
    } catch (e) {
      showNotice(messageOf(e));
      return;
    }
    prefsPatch({ weights: weights, fUniverse: universe, topN: topN, fMinValue: minValue, fCapital: capital, fPeriod: state.fPeriod, fMarketMa: fMa, fMarketExit: fExit, fRebal: fRebal, fAbsMom: fAbsMom, fStockFlt: fStock });
    setRunning(true, 'qf-run', 'Đang chạy…');
    try {
      const symbols = universeSymbols(universe);
      // Chỉ có nhân tố tài chính hiện tại → không backtest được, chỉ xếp hạng hôm nay.
      const rankingOnly = !Q.hasHistoryWeight(weights);
      const days = (rankingOnly ? 0 : Math.ceil(state.fPeriod * 365.25)) + 420; // động lượng 12 tháng cần ~252 phiên trước ngày bắt đầu
      const withBench = BENCH && symbols.indexOf(BENCH) < 0;
      const loaded = await loadBars(withBench ? symbols.concat([BENCH]) : symbols, days, $('qf-progress'), 'Dữ liệu giá');
      const indexBars = BENCH ? loaded.bars[BENCH] || null : null;
      if (withBench) delete loaded.bars[BENCH];
      const okSyms = symbols.filter((s) => loaded.bars[s]);
      if (!okSyms.length) throw new Q.QuantError('Không tải được dữ liệu giá. Kiểm tra kết nối mạng rồi thử lại.');
      const data = { symbols: okSyms, bars: loaded.bars, index: MK ? null : indexBars, market: indexBars };
      const start = Math.floor(Date.now() / 1000) - Math.round(state.fPeriod * 365.25) * DAY;
      setStatus('loading', 'Đang tính…');
      await tick();
      const res = rankingOnly ? null
        : Q.rotation(data, Object.assign({ capital: capital, costs: costs, start: start, topN: topN, weights: weights, minValue: minValueOf(minValue),
          rebalance: fRebal, absMomentum: fAbsMom, stockFilter: fStock },
          execOpts({ universe: universe, marketMa: fMa, marketExit: fExit }, okSyms, ex)));
      const bench = res && indexBars ? bt.benchmark(indexBars, res.equity.map((e) => e.time), capital) : null;

      // Xếp hạng hôm nay: thêm số liệu tài chính hiện tại nếu tải được.
      let snapshot = null, snapNote = '';
      if (weights.value > 0 || weights.quality > 0 || weights.roic > 0) {
        try {
          const ratios = fund ? await fund.getAllRatios() : null;
          snapshot = ratios ? Q.snapshotFactors(ratios, okSyms) : null;
          if (!snapshot) snapNote = 'Không tải được số liệu tài chính nên xếp hạng hôm nay chỉ dùng nhân tố giá.';
        } catch (e) {
          snapNote = 'Không tải được số liệu tài chính nên xếp hạng hôm nay chỉ dùng nhân tố giá.';
        }
      }
      if (rankingOnly && !snapshot) throw new Q.QuantError('Không tải được số liệu tài chính nên chưa xếp hạng được. Thử lại sau.');
      const now = Q.currentScores(data, { weights: weights, snapshot: snapshot, minValue: minValueOf(minValue), absMomentum: fAbsMom, stockFilter: fStock });

      const warnings = [];
      const failed = loaded.failed.filter((s) => !withBench || s !== BENCH);
      if (failed.length) warnings.push('Không tải được ' + failed.length + ' mã' + (failed.length <= 12 ? ' (' + failed.join(', ') + ')' : '') + ', đã bỏ qua.');
      if (res && res.ignored.length) {
        warnings.push(res.ignored.map((k) => Q.FACTORS[k].label).join(' và ') +
          ' chỉ có số liệu tài chính hiện tại (không có lịch sử từng quý), nên không đưa vào backtest để tránh dùng số liệu tương lai. ' +
          'Hai nhân tố này chỉ được dùng trong bảng "Danh mục top hôm nay".');
      }
      if (rankingOnly) {
        warnings.push('Các nhân tố đang chọn chỉ có số liệu tài chính quý gần nhất (không có lịch sử từng quý), nên không backtest được. ' +
          'Kết quả dưới đây chỉ là xếp hạng hôm nay. Thêm trọng số cho Động lượng, Xu hướng mượt, Biến động thấp hoặc Thanh khoản để có backtest.');
      } else if (BENCH && !indexBars) warnings.push('Không tải được ' + BENCH_LABEL + ' nên không có đường so sánh.');
      if (MK) {
        warnings.push('Nhân tố tính theo số phiên như chứng khoán: động lượng 12 tháng = 252 phiên' +
          (MK.id === 'cr' ? ' (coin giao dịch cả tuần nên ≈ 8 tháng)' : '') + ', xu hướng mượt 90 phiên, biến động 60 phiên. ' +
          'Chỉ có nhân tố giá; không có nhân tố giá trị, chất lượng, ROIC vì không có báo cáo tài chính.');
        if (MK.id === 'fx') warnings.push('Lãi lỗ mỗi cặp tính theo % giá của chính cặp đó, chưa quy đổi đồng tiền định giá về USD; chưa tính swap.');
      }
      renderFactor(res, bench, now, { universe: universe, topN: topN, weights: weights, snapNote: snapNote, warnings: warnings, symbols: okSyms,
        marketMa: fMa, market: indexBars, ew: res ? ewMetrics(data, capital, start, minValueOf(minValue)) : null });
      setStatus('ok', 'Đã chạy xong');
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
    } finally {
      setRunning(false, 'qf-run', 'Chạy xoay vòng');
      $('qf-progress').hidden = true;
    }
  }

  function renderFactor(res, bench, now, o) {
    $('qf-empty').hidden = true;
    $('qf-result').hidden = false;
    outTop('qf-result');
    $('qf-warn').innerHTML = o.warnings.map((w) => '<p>' + esc(w) + '</p>').join('');
    $('qf-warn').hidden = !o.warnings.length;
    $('qf-result').querySelectorAll('[data-perf]').forEach((el) => { el.hidden = !res; });
    if (res) {
      const eq = res.equity;
      const used = Object.keys(Q.FACTORS).filter((k) => Q.FACTORS[k].history && o.weights[k] > 0)
        .map((k) => Q.FACTORS[k].label + ' ' + o.weights[k]);
      $('qf-title').textContent = 'Top ' + o.topN + ' ' + UNIVERSE_LABEL[o.universe] + ' theo ' + used.join(', ');
      $('qf-range').textContent = eq.length ? fmtDate(eq[0].time) + ' – ' + fmtDate(eq[eq.length - 1].time) : '';
      const m = summaryOf(res);
      const mi = benchMetrics(bench);
      $('qf-tiles').innerHTML = tilesHtml(m, mi, [
        { label: 'Sortino', value: m.sortino == null ? '—' : fmtNum(m.sortino, 2) },
        { label: 'Số lần đổi danh mục', value: fmtInt(res.rebalances.length) },
        { label: 'Số lệnh đã đóng', value: fmtInt(m.trades) },
        { label: 'Thời gian có vốn', value: m.exposure == null ? '—' : fmtNum(m.exposure * 100, 0) + '%' },
        { label: 'Phí, thuế, trượt giá', value: m.costsPaid == null ? '—' : fmtMoneyShort(m.costsPaid) + (MK ? ' USD' : '') + (m.costsPct != null ? ' (' + fmtNum(m.costsPct * 100, 1) + '% vốn)' : '') },
      ].concat(res.marketUp == null ? [] : [{ label: BENCH_LABEL + ' hôm nay', value: res.marketUp ? 'Trên MA' : 'Dưới MA (giữ tiền / không mua mới)', cls: res.marketUp ? 'up' : 'down' }]));
      edgeHtml($('qf-edge'), res, m, mi, { conf: { universe: o.universe, positionPct: 100 / o.topN, marketMa: o.marketMa }, gross: null, market: o.market, ew: o.ew });
      drawCharts('factor', 'qf-equity', null, eq, bench);
      $('qf-years').innerHTML = yearsHtml(eq, bench);
    }

    const top = now.slice(0, o.topN);
    $('qf-topn-label').textContent = o.topN;
    let lastT = 0;
    (res ? res.symbols : o.symbols).forEach((s) => { const b = state.cache[s] && state.cache[s].bars; if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time); });
    $('qf-now-date').textContent = lastT ? 'phiên ' + fmtDate(lastT) : '';
    const showVal = o.weights.value > 0, showQual = o.weights.quality > 0, showRoic = o.weights.roic > 0, showTrend = o.weights.trend > 0;
    const showLiq = HAS_VOL;
    $('qf-now').innerHTML = top.length
      ? '<thead><tr><th>#</th><th>Mã</th><th class="num">Điểm</th><th class="num">Động lượng 12T</th>' +
        (showTrend ? '<th class="num">Xu hướng mượt</th>' : '') + '<th class="num">Biến động ngày</th>' +
        (showLiq ? '<th class="num">GTGD TB 20 phiên' + (MK ? ' (USD)' : '') + '</th>' : '') + (showVal ? '<th class="num">Tỷ suất cổ tức</th>' : '') +
        (showQual ? '<th class="num">Điểm chất lượng</th>' : '') + (showRoic ? '<th class="num">ROIC</th>' : '') + '</tr></thead><tbody>' +
        top.map(function (r, i) {
          const f = r.factors || {};
          return '<tr><td>' + (i + 1) + '</td><td><button type="button" class="qt-link" data-sym="' + esc(r.symbol) + '">' + esc(MK ? M.display(r.symbol) : r.symbol) + '</button></td>' +
            '<td class="num">' + fmtNum(r.score, 2) + '</td><td class="num ' + tone(f.momentum) + '">' + signedPct(f.momentum) + '</td>' +
            (showTrend ? '<td class="num ' + tone(f.trend) + '">' + signedPct(f.trend) + '</td>' : '') +
            '<td class="num">' + (f.volatility == null ? '—' : fmtNum(f.volatility * 100, 2) + '%') + '</td>' +
            (showLiq ? '<td class="num">' + (f.value20 == null ? '—' : fmtMoneyShort(MK ? f.value20 / bt.PRICE_UNIT : f.value20)) + '</td>' : '') +
            (showVal ? '<td class="num">' + (f.value == null ? '—' : fmtNum(f.value * (f.value < 1 ? 100 : 1), 2) + '%') + '</td>' : '') +
            (showQual ? '<td class="num">' + (f.quality == null ? '—' : fmtNum(f.quality, 2)) + '</td>' : '') +
            (showRoic ? '<td class="num">' + (f.roic == null ? '—' : fmtNum(f.roic * 100, 1) + '%') + '</td>' : '') + '</tr>';
        }).join('') + '</tbody>'
      : '<tbody><tr><td class="dim small">Không có mã nào đủ điều kiện hôm nay.</td></tr></tbody>';
    $('qf-now').querySelectorAll('[data-sym]').forEach(function (b) {
      b.addEventListener('click', function () { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(b.dataset.sym)); });
    });
    factorChanges(top, lastT, o);
    $('qf-now-note').textContent = [
      'Điểm là tổng có trọng số của điểm chuẩn hóa (z-score) từng nhân tố trong các mã đủ điều kiện.',
      showVal || showQual || showRoic ? 'Giá trị dùng tỷ suất cổ tức, chất lượng dùng ROE, ROA, biên lợi nhuận gộp, nợ/vốn chủ, ROIC là số của quý gần nhất (kho mở vnstock-js); chưa có P/E, P/B, EBIT/EV cho cả rổ.' : '',
      showTrend ? 'Xu hướng mượt là độ dốc hồi quy log giá 90 phiên quy ra % năm, nhân R².' : '',
      o.snapNote,
    ].filter(Boolean).join(' ');

    const rb = res ? res.rebalances.slice(-12).reverse() : [];
    $('qf-rebal-list').innerHTML = rb.length
      ? '<thead><tr><th>Ngày</th><th class="num">Đủ điều kiện</th><th>Danh mục</th></tr></thead><tbody>' +
        rb.map((r) => '<tr><td>' + fmtDate(r.time) + '</td><td class="num">' + fmtInt(r.eligible) + '</td><td class="small qt-picks">' +
          esc((r.held || r.picks).join(', ') || '—') + '</td></tr>').join('') + '</tbody>'
      : '<tbody><tr><td class="dim small">Chưa có lần đổi danh mục nào.</td></tr></tbody>';
  }

  // Danh mục top hôm nay so với lần chạy cùng cấu hình (rổ, số mã, trọng số) ở phiên trước trên thiết bị này: tag "mới" cho mã vào
  // và một dòng "vào … · ra …" để biết cần đổi gì. Dùng VST.scan.seen (js/scan.js); trang không nạp scan.js thì bỏ qua.
  function factorChanges(top, lastT, o) {
    const tbl = $('qf-now'), box = tbl && tbl.closest('.table-scroll');
    if (!box) return;
    let el = $('qf-now-chg');
    if (!el) { el = document.createElement('p'); el.id = 'qf-now-chg'; el.className = 'qf-chg'; box.after(el); }
    el.hidden = true;
    const S = VST.scan;
    if (!S || !S.seen || !lastT || !top.length) return;
    const key = 'vst.quant.' + (MK ? MK.id + '.' : '') + 'factor.seen.v1', day = Math.floor((lastT + VN_OFFSET) / 86400);
    const sig = JSON.stringify([o.universe, o.topN, Object.keys(o.weights).sort().map((k) => [k, o.weights[k]])]);
    let st = null; try { st = JSON.parse(localStorage.getItem(key)); } catch (e) { st = null; }
    const syms = top.map((r) => r.symbol), r = S.seen(st, sig, day, syms, Date.now());
    try { localStorage.setItem(key, JSON.stringify(r.store)); } catch (e) { /* bỏ qua */ }
    if (!r.prev) return;
    const had = new Set(r.prev), now = new Set(syms), dsp = (x) => esc(MK ? M.display(x) : x);
    const add = syms.filter((x) => !had.has(x)), out = r.prev.filter((x) => !now.has(x));
    add.forEach(function (x) {
      const b = tbl.querySelector('[data-sym="' + x + '"]');
      if (b) b.insertAdjacentHTML('afterend', '<span class="rrg-new" title="Mới vào top so với lần chạy cùng cấu hình ở phiên trước">mới</span>');
    });
    el.innerHTML = 'So với lần chạy cùng cấu hình ở phiên ' + fmtDate(r.prevDay * 86400 - VN_OFFSET) + ': ' +
      (add.length || out.length ? (add.length ? '<b class="up">vào</b> ' + add.map(dsp).join(', ') : '') + (add.length && out.length ? ' · ' : '') + (out.length ? '<b class="down">ra</b> ' + out.map(dsp).join(', ') : '') : 'giữ nguyên danh mục') + '.';
    el.hidden = false;
  }

  // ---------- Đường vốn và sụt giảm ----------

  const charts = { strategy: null, factor: null };

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    const c = (n) => css.getPropertyValue(n).trim();
    return { bg: c('--bg-panel'), text: c('--text-dim'), grid: c('--grid'), up: c('--up'), down: c('--down'),
      strategy: c('--bt-strategy'), index: c('--bt-index') };
  }

  function baseOptions(C) {
    return {
      autoSize: true,
      layout: { background: { type: 'solid', color: C.bg }, textColor: C.text, fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderColor: C.grid, minimumWidth: 56 },
      timeScale: { borderColor: C.grid, rightOffset: 3 },
      crosshair: { mode: LWC.CrosshairMode.Normal },
      localization: { locale: 'vi-VN', priceFormatter: (p) => fmtPrice(p) },
      handleScale: { axisPressedMouseMove: { time: true, price: false } },
    };
  }

  function candleColors(C) {
    return { upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down };
  }

  function drawCharts(key, eqId, ddId, eq, bench) {
    if (!LWC) return;
    const C = readColors();
    let ch = charts[key];
    if (!ch) {
      const money = { type: 'custom', minMove: 1, formatter: fmtMoneyShort };
      const opts = baseOptions(C);
      opts.localization = { locale: 'vi-VN' };
      const e = LWC.createChart($(eqId), opts);
      ch = {
        eq: e,
        index: e.addLineSeries({ color: C.index, lineWidth: 1, priceFormat: money, priceLineVisible: false }),
        strat: e.addLineSeries({ color: C.strategy, lineWidth: 2, priceFormat: money, priceLineVisible: false }),
      };
      if (ddId) {
        const dopts = baseOptions(C);
        dopts.localization = { locale: 'vi-VN' };
        ch.dd = LWC.createChart($(ddId), dopts);
        ch.ddSeries = ch.dd.addAreaSeries({
          lineColor: C.down, topColor: 'rgba(0,0,0,0)', bottomColor: hexAlpha(C.down, 0.35), lineWidth: 1,
          priceFormat: { type: 'custom', minMove: 0.0001, formatter: (v) => fmtNum(v * 100, 1) + '%' }, priceLineVisible: false,
        });
        // Kéo / thu phóng hai biểu đồ cùng nhau.
        let syncing = false;
        const sync = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(function (r) {
          if (syncing || !r) return;
          syncing = true; b.timeScale().setVisibleLogicalRange(r); syncing = false;
        });
        sync(ch.eq, ch.dd); sync(ch.dd, ch.eq);
      }
      charts[key] = ch;
    }
    const t = (x) => x + VN_OFFSET;
    ch.strat.setData(eq.map((p) => ({ time: t(p.time), value: p.value })));
    ch.index.setData(bench ? bench.map((p) => ({ time: t(p.time), value: p.value })) : []);
    if (ch.ddSeries) ch.ddSeries.setData(Q.drawdownSeries(eq).map((p) => ({ time: t(p.time), value: p.value })));
    ch.eq.timeScale().fitContent();
    if (ch.dd) ch.dd.timeScale().fitContent();
  }

  function applyTheme() {
    const C = readColors();
    const o = baseOptions(C);
    const opt = { layout: o.layout, grid: o.grid, rightPriceScale: o.rightPriceScale, timeScale: o.timeScale };
    ['strategy', 'factor'].forEach(function (k) {
      const ch = charts[k];
      if (!ch) return;
      ch.eq.applyOptions(opt);
      ch.strat.applyOptions({ color: C.strategy });
      ch.index.applyOptions({ color: C.index });
      if (ch.dd) {
        ch.dd.applyOptions(opt);
        ch.ddSeries.applyOptions({ lineColor: C.down, bottomColor: hexAlpha(C.down, 0.35) });
      }
    });
    if (tradeChart) {
      tradeChart.chart.applyOptions(opt);
      tradeChart.series.applyOptions(candleColors(C));
    }
  }

  function hexAlpha(color, a) {
    const m = /^#([0-9a-f]{6})$/i.exec(color || '');
    if (!m) return 'rgba(220, 60, 60, ' + a + ')';
    const n = parseInt(m[1], 16);
    return 'rgba(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
  }

  // ---------- Chiến lược đã lưu ----------

  async function loadSaved() {
    if (MK) {
      // Forex & Vàng / Crypto: bảng quant_strategies chỉ dành cho chứng khoán, lưu trên trình duyệt này.
      state.store = 'local';
      state.saved = readLocalSaved();
      $('qt-saved-note').textContent = 'Chiến lược ' + MK.name + ' được lưu trên trình duyệt này.';
      $('qt-saved-note').hidden = false;
      renderSaved();
      return;
    }
    try {
      const res = await client.from(TABLE).select('id, name, config, created_at').order('created_at', { ascending: false });
      if (res.error) throw res.error;
      state.store = 'db';
      state.saved = res.data.map((r) => ({ id: r.id, name: r.name, config: r.config }));
    } catch (e) {
      state.store = 'local';
      state.saved = readLocalSaved();
      $('qt-saved-note').textContent = isMissingTable(e)
        ? 'Chưa có bảng lưu chiến lược trên máy chủ, nên chiến lược đang được lưu trên trình duyệt này.'
        : 'Không tải được chiến lược từ máy chủ, đang dùng bản lưu trên trình duyệt này.';
      $('qt-saved-note').hidden = false;
    }
    renderSaved();
  }

  function isMissingTable(e) {
    return !!(e && (e.code === 'PGRST205' || e.code === '42P01' || /quant_strategies/.test(String(e.message || ''))));
  }

  function readLocalSaved() {
    try {
      const arr = JSON.parse(localStorage.getItem(LOCAL_SAVED_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.name && x.config) : [];
    } catch (e) { return []; }
  }

  function writeLocalSaved() {
    try { localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(state.saved.slice(0, MAX_SAVED))); } catch (e) { /* đầy bộ nhớ */ }
  }

  function renderSaved() {
    const ul = $('qt-saved');
    $('qt-saved-count').textContent = state.saved.length ? state.saved.length + '/' + MAX_SAVED : '';
    if (!state.saved.length) {
      ul.innerHTML = '<li class="dim small">Chưa có chiến lược nào. Bấm "Lưu chiến lược" ở khung bên trái để lưu thiết lập đang chọn.</li>';
      return;
    }
    ul.innerHTML = state.saved.map(function (s) {
      let desc = '';
      try { const c = normConf(s.config); desc = Q.describe(c) + ' · ' + (c.universe === 'symbol' ? c.symbol : UNIVERSE_LABEL[c.universe]); } catch (e) { desc = 'Cấu hình không còn hợp lệ.'; }
      return '<li class="qt-saved-item"><div><b>' + esc(s.name) + '</b><small>' + esc(desc) + '</small></div>' +
        '<div class="qt-saved-btns"><button type="button" class="btn" data-load="' + esc(s.id) + '">Mở</button>' +
        '<button type="button" class="btn" data-remove="' + esc(s.id) + '" aria-label="Xóa ' + esc(s.name) + '">Xóa</button></div></li>';
    }).join('');
    ul.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => loadIntoForm(b.dataset.load)));
    ul.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => removeSaved(b.dataset.remove)));
  }

  async function saveStrategy() {
    hideNotice();
    let conf;
    try { conf = normConf(readRaw()); } catch (e) { showNotice(messageOf(e)); return; }
    if (state.saved.length >= MAX_SAVED) { showNotice('Đã lưu tối đa ' + MAX_SAVED + ' chiến lược. Xóa bớt rồi lưu lại.'); return; }
    const tpl = conf.mode === 'preset' ? Q.TEMPLATES.find((t) => t.id === state.template && t.strategy === conf.strategy) : null;
    const lib = conf.mode === 'rules' && state.libId ? Q.LIBRARY.find((x) => x.id === state.libId) : null;
    const suggest = conf.mode === 'rules' ? (lib ? lib.name : 'Quy tắc tự ghép') : (tpl ? tpl.name : bt.STRATEGIES[conf.strategy].name);
    const input = window.prompt('Đặt tên cho chiến lược:', suggest + ' · ' + (conf.universe === 'symbol' ? conf.symbol : UNIVERSE_LABEL[conf.universe]));
    if (input == null) return;
    const name = input.trim().slice(0, 60);
    if (!name) { showNotice('Nhập tên chiến lược.'); return; }
    if (JSON.stringify(conf).length > 8000) { showNotice('Chiến lược quá dài để lưu.'); return; }
    $('qt-save').disabled = true;
    try {
      if (state.store === 'db' && !MK) {
        const res = await client.from(TABLE).insert({ name: name, config: conf }).select('id, name, config').single();
        if (res.error) {
          if (!isMissingTable(res.error)) { showNotice(savedDbMessage(res.error)); return; }
          state.store = 'local';
          state.saved = readLocalSaved();
        } else {
          state.saved.unshift({ id: res.data.id, name: res.data.name, config: res.data.config });
        }
      }
      if (state.store === 'local') {
        state.saved.unshift({ id: 'l' + Date.now().toString(36), name: name, config: conf });
        writeLocalSaved();
        $('qt-saved-note').textContent = 'Chiến lược đang được lưu trên trình duyệt này.';
        $('qt-saved-note').hidden = false;
      }
      renderSaved();
      setStatus('ok', 'Đã lưu chiến lược');
    } catch (e) {
      showNotice(savedDbMessage(e));
    } finally {
      $('qt-save').disabled = false;
    }
  }

  function savedDbMessage(err) {
    const msg = String((err && err.message) || '');
    if (/tối đa|limit/i.test(msg)) return 'Đã lưu tối đa ' + MAX_SAVED + ' chiến lược. Xóa bớt rồi lưu lại.';
    return 'Không lưu được chiến lược: ' + (msg || 'lỗi không rõ') + '.';
  }

  async function removeSaved(id) {
    const s = state.saved.find((x) => String(x.id) === String(id));
    if (!s || !window.confirm('Xóa chiến lược "' + s.name + '"?')) return;
    if (state.store === 'db' && !MK) {
      const res = await client.from(TABLE).delete().eq('id', s.id);
      if (res.error) { showNotice('Không xóa được: ' + res.error.message); return; }
    }
    state.saved = state.saved.filter((x) => x !== s);
    if (state.store === 'local') writeLocalSaved();
    renderSaved();
  }

  function loadIntoForm(id) {
    const s = state.saved.find((x) => String(x.id) === String(id));
    if (!s) return;
    let c;
    try { c = normConf(s.config); } catch (e) { showNotice(messageOf(e)); return; }
    clearLibNote();
    setTab('strategy');
    if (c.mode === 'rules') {
      state.rules = c.rules;
      renderRules();
    } else {
      state.params[c.strategy] = Object.assign({}, c.params);
      $('qt-strategy').value = c.strategy;
      state.template = null;
      renderParams();
    }
    setMode(c.mode, true);
    markTemplate();
    $('qt-universe').value = c.universe;
    if (c.symbol) $('qt-symbol').value = c.symbol;
    toggleUniverse();
    $('qt-capital').value = c.capital;
    $('qt-maxpos').value = c.maxPositions;
    $('qt-pospct').value = c.positionPct;
    $('qt-sl').value = c.stopLoss || '';
    $('qt-tp').value = c.takeProfit || '';
    $('qt-trail').value = c.trailStop || '';
    if (BY_SCORE) $('qt-byscore').value = c.byScore ? String(c.byScore) : '';
    $('qt-sizemode').value = c.sizing === 'vol' ? 'vol' : 'equal';
    $('qt-atrstop').value = c.atrStop || '';
    PT.set(c);
    $('qt-mkt').value = String(c.marketMa || 0);
    $('qt-mkt-exit').value = c.marketExit ? '1' : '';
    $('qt-minvalue').value = c.minValue;
    if (BY_SCORE) syncRankBy(false);
    $('qt-rankby').value = c.rankBy;
    state.period = c.period;
    $('qt-period').querySelectorAll('button').forEach((b) => { b.classList.toggle('active', Number(b.dataset.period) === c.period); b.setAttribute('aria-pressed', String(Number(b.dataset.period) === c.period)); });
    runStrategy();
  }

  // ---------- Lưu thiết lập form ----------

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function prefsPatch(patch) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign(loadPrefs(), patch))); } catch (e) { /* bỏ qua */ }
  }

  function savePrefs() {
    const id = $('qt-strategy').value;
    state.params[id] = readParams();
    let costs = {};
    try { const c = readCosts(); costs = MK ? { buyFee: c.buyFee, sellFee: c.sellFee } : { buyFee: c.buyFee, sellFee: c.sellFee, sellTax: c.sellTax }; } catch (e) { /* giữ giá trị cũ */ }
    prefsPatch(Object.assign({
      mode: state.mode, template: state.template, strategy: id, params: state.params, rules: state.rules,
      universe: $('qt-universe').value, symbol: $('qt-symbol').value.trim().toUpperCase(),
      capital: Number($('qt-capital').value) || undefined, maxPositions: Number($('qt-maxpos').value) || undefined,
      positionPct: Number($('qt-pospct').value) || undefined, stopLoss: $('qt-sl').value, takeProfit: $('qt-tp').value,
      trailStop: $('qt-trail').value, marketMa: Number($('qt-mkt').value) || 0, marketExit: $('qt-mkt-exit').value === '1',
      sizing: $('qt-sizemode').value, atrStop: $('qt-atrstop').value,
      period: state.period, minValue: Number($('qt-minvalue').value), rankBy: $('qt-rankby').value, byScore: BY_SCORE ? Number($('qt-byscore').value) || 0 : 0,
      parts: PT.read(),
    }, costs, execPrefs()));
  }

  // ---------- Tiện ích ----------

  function setRunning(on, btnId, label) {
    state.running = on;
    ['qt-run', 'qf-run', 'qt-wf-run', 'qt-rank-run', 'qt-wfo-run'].forEach((id) => { if ($(id)) $(id).disabled = on; });
    $(btnId).textContent = label;
  }

  function tick() { return new Promise((r) => setTimeout(r, 30)); }

  function messageOf(e) {
    if (!e) return 'Có lỗi xảy ra.';
    if (e.name === 'QuantError' || e.name === 'PaperError' || e.name === 'BacktestError' || e.name === 'DataError') return e.message;
    return e.message ? 'Có lỗi xảy ra: ' + e.message : 'Có lỗi xảy ra.';
  }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
  function hideNotice() { $('notice').hidden = true; }

  function pctOf(v, def) {
    const n = v != null && isFinite(v) ? v : def;
    return +(n * 100).toFixed(4);
  }
  function fmtNum(v, d) {
    if (v == null || !isFinite(v)) return '—';
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtInt(v) { return v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('vi-VN'); }
  function fmtMoney(v) { return fmtInt(v); }
  function fmtMoneyShort(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e9) return fmtNum(v / 1e9, 2) + ' tỷ';
    if (a >= 1e6) return fmtNum(v / 1e6, MK ? 2 : 1) + ' tr';
    return MK && a < 1e4 ? fmtNum(v, 2) : fmtInt(v);
  }
  // Giá theo nghìn đồng như bảng giá; thị trường khác theo số chữ số của từng mã (USD).
  function fmtPrice(p, sym) {
    if (p == null || !isFinite(p)) return '—';
    return fmtNum(p, MK ? M.decimals(sym || '', p) : 2);
  }
  // Số lượng: cổ phiếu là số nguyên; coin / cặp tiền có thể lẻ.
  function fmtQty(q) { return MK ? M.fmtQty(q) : fmtInt(q); }
  function signedPct(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v) * 100, 2) + '%';
  }
  function signedMoney(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v > 0 ? '+' : v < 0 ? '−' : '') + (MK ? fmtNum(Math.abs(v), 2) : fmtInt(Math.abs(v)));
  }
  function tone(v) { return v == null || !isFinite(v) || v === 0 ? '' : v > 0 ? 'up' : 'down'; }
  function fmtDate(t) {
    const d = new Date((t + VN_OFFSET) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  init();
});
