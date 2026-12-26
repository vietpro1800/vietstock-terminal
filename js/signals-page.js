// Trang cảnh báo Mua/Bán: quét nến ngày các mã trong phạm vi đã chọn, tìm tín hiệu của các chiến lược (VST.signals),
// theo dõi % lãi/lỗ và số phiên T+ kể từ ngày báo; giá hiện tại cập nhật realtime từ bảng giá SSI.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
// Trang có <html data-market="fx|cr"> (fx-signals.html, cr-signals.html) dùng chung bộ máy cho cặp tiền + vàng / coin
// (VST.markets, nến VST.WorldSource): chỉ các chiến lược của VST.assetQuant.strategies (không phái sinh, trong ngày,
// so với VN-Index / VN30); chiến lược theo khối lượng chỉ quét mã có khối lượng (Binance). Không có bảng giá SSI:
// giá hiện tại = giá đóng cửa nến ngày mới nhất, quét lại định kỳ. Cảnh báo giá dùng chung danh sách với trang
// Forex & Vàng (vst.forex.alerts.v1, mã cặp) / Coin (vst.crypto.alerts.v1, mã coin như BTC).
// Chứng khoán Việt Nam và Mỹ: bộ máy này chạy trong tab "Cảnh báo" của trang Quant (quant.html, us-quant.html; trang
// signals.html / us-signals.html cũ chỉ còn chuyển hướng). Ở đó (IN_QUANT) không gắn thanh tài khoản, trạng thái ghi vào
// #sg-status của tab, chỉ bắt đầu quét tín hiệu khi tab Cảnh báo được mở lần đầu (sự kiện vst:quant-tab từ js/quant-page.js);
// cảnh báo giá vẫn chạy ngay khi trang mở.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const scfg = cfg.signals;
  const bt = VST.backtest;
  const sg = VST.signals;
  const M = VST.markets;
  const MK = M ? M.current() : null;
  const AQ = VST.assetQuant;
  const uni = MK ? null : VST.universe;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const IN_QUANT = /quant$/.test(document.documentElement.dataset.page || '');
  const STORE_KEY = MK ? 'vst.signals.' + MK.id + '.v1' : 'vst.signals.v1';
  const SEEN_KEY = MK ? 'vst.signals.' + MK.id + '.seen.v1' : 'vst.signals.seen.v1';
  const ALERT_KEY = MK ? ({ cr: 'vst.crypto.alerts.v1', fx: 'vst.forex.alerts.v1', us: 'vst.us.alerts.v1' })[MK.id] : 'vst.pricealerts.v1';
  const PA = VST.priceAlerts;
  const MAX_SEEN = 3000;
  const SIDE = { buy: 'Mua', sell: 'Bán' };
  // Lãi/lỗ tín hiệu tính như khi đặt lệnh thật: vào ở giá mở cửa phiên sau ngày báo, tín hiệu Mua trừ phí + thuế khứ hồi.
  const RT_COST = MK ? 2 * (MK.id === 'us' ? 0.0005 : M.defaultFeePct(MK, MK.defaultSymbol) / 100)
    : bt.DEFAULT_COSTS.buyFee + bt.DEFAULT_COSTS.sellFee + bt.DEFAULT_COSTS.sellTax;
  const EVAL = { nextOpen: true, cost: RT_COST };
  const maxWindow = Math.max.apply(null, scfg.windows);
  // Chiến lược hiện trên trang; với thị trường khác: bộ của VST.assetQuant, NO_VOL = bộ dùng được khi mã không có khối lượng.
  const ALLOWED = MK ? AQ.strategies(true) : Object.keys(bt.STRATEGIES);
  const NO_VOL = MK ? AQ.strategies(false) : null;
  const STRATS = {};
  ALLOWED.forEach(function (id) { STRATS[id] = bt.STRATEGIES[id]; });
  // Phạm vi quét: thị trường khác = các nhóm của VST.markets + danh sách theo dõi của trang Forex & Vàng / Crypto.
  const SCOPES = MK
    ? MK.universes.map((u) => ({ id: u.id, label: u.label })).concat([{ id: 'watch', label: '★ Theo dõi (trang ' + MK.name + ')' }])
    : scfg.scopes.slice(0, scfg.scopes.findIndex((s) => s.id === 'watchlist') + 1)
      .concat(VST.journalHolds ? [{ id: 'held', label: 'Mã đang nắm (Nhật ký lệnh)' }] : [])
      .concat(scfg.scopes.slice(scfg.scopes.findIndex((s) => s.id === 'watchlist') + 1));
  const DEFAULT_SCOPE = MK ? MK.universes[0].id : scfg.defaultScope;
  const UNIT = MK ? MK.priceUnit : 'Giá (nghìn đồng)';

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = MK ? new VST.WorldSource(cfg.globalAssets || []) : new VST.VndirectSource({ batchSize: scfg.batchSize });
  const feed = MK ? null : new VST.SsiBoardFeed();

  const prefs = loadPrefs();
  const state = {
    strategies: {},     // id → { on, params }
    scope: SCOPES.some((s) => s.id === prefs.scope) ? prefs.scope : DEFAULT_SCOPE,
    window: scfg.windows.indexOf(prefs.window) >= 0 ? prefs.window : scfg.defaultWindow,
    minEdge: !MK && IN_QUANT && [50, 80].indexOf(prefs.minEdge) >= 0 ? prefs.minEdge : !MK && IN_QUANT && prefs.minEdge == null ? 80 : 0, // chỉ hiện tín hiệu Mua ở mã có điểm từ mức này
    side: ['all', 'buy', 'sell'].indexOf(prefs.side) >= 0 ? prefs.side : 'all',
    sort: prefs.sort && prefs.sort.key ? prefs.sort : { key: 'time', dir: -1 },
    bars: {},           // mã → nến ngày
    days: {},           // mã → số ngày lịch sử đã tải
    failed: [],
    rows: [],           // [{ symbol, sig }]
    prices: {},
    seen: loadSeen(),
    fresh: new Set(),   // tín hiệu chưa thấy ở lần mở trước
    lastScan: 0,
    loadToken: 0,
    started: !IN_QUANT,   // trong trang Quant: đã mở tab Cảnh báo lần nào chưa
    dirty: false,
    alerts: loadAlerts(), // cảnh báo giá (js/price-alerts.js)
    lastPx: {},           // mã → giá khớp trước đó (cho "cắt lên / cắt xuống")
    coinIds: {},          // Coin: id CoinGecko → mã coin (cho phạm vi ★ Theo dõi)
  };
  Object.keys(STRATS).forEach(function (id) {
    const p = prefs.strategies && prefs.strategies[id];
    state.strategies[id] = {
      on: !STRATS[id].intraday && (p ? !!p.on : (MK ? ['maCross', 'breakout'] : scfg.defaultStrategies).indexOf(id) >= 0),
      params: Object.assign(bt.defaultParams(id), p && p.params),
    };
  });

  const COLUMNS = [
    { key: 'symbol', label: 'Mã', text: true },
    { key: 'side', label: 'Tín hiệu', text: true },
    { key: 'strategy', label: 'Chiến lược', text: true },
    ...(!MK && IN_QUANT ? [{ key: 'edge', label: 'Điểm' }] : []),
    { key: 'time', label: 'Ngày báo' },
    { key: 'sigPrice', label: 'Giá báo' },
    { key: 'price', label: 'Giá hiện tại' },
    { key: 'pnl', label: 'Lãi/lỗ' },
    { key: 'sessions', label: 'T+' },
  ];

  if (!IN_QUANT) VST.auth.mountUserBar($('user-bar'), ctx.profile, MK ? MK.id + '-signals' : 'signals');
  buildControls();
  bindAlerts();
  if (state.alerts.length) watchRealtime();
  if (IN_QUANT) {
    const startScan = function () { if (state.started) return; state.started = true; load(false); };
    document.addEventListener('vst:quant-tab', function (e) { if (e.detail && e.detail.tab === 'signals') startScan(); });
    const pane = document.querySelector('[data-pane="signals"]');
    if (pane && !pane.hidden) startScan();
  } else {
    load(false);
  }
  setInterval(autoRefresh, 60000);
  if (!MK && VST.journalHolds) VST.journalHolds.onChange(function () { buildScopeOptions(); if (state.scope === 'held') load(false); });
  if (MK) { setInterval(pollAlerts, 60000); if (state.alerts.length) pollAlerts(); }
  if (MK && MK.id === 'cr' && VST.CryptoSource && VST.crypto) {
    new VST.CryptoSource().markets(false).then(function (r) {
      r.rows.forEach((c) => { state.coinIds[c.id] = c.symbol; });
      if (state.scope === 'watch') { buildScopeOptions(); load(false); }
    }).catch(function () { /* dùng tên top coin */ });
  }

  // ---------- Điều khiển ----------

  function factOf(id) { return !MK && VST.strategyFacts ? VST.strategyFacts.get(id) : null; }
  // Ba thị trường kia: kết quả đo ở js/world-facts.js.
  function worldFact(id) { return MK && VST.worldFacts ? VST.worldFacts.get(VST.worldFacts.kindOf(MK.id), id) : null; }

  function buildControls() {
    // Các chiến lược gom theo nhóm A–G (mỗi nhóm một khối thu gọn, mở sẵn nhóm có chiến lược đang bật).
    // Chiến lược trong ngày (nến phút) không quét ở đây: hiện nhưng không bật được.
    const item = function (id) {
      const st = STRATS[id];
      const s = state.strategies[id];
      const fields = st.params.map(function (d) {
        const v = s.params[d.key];
        const ctrl = d.options
          ? '<select class="input" data-sid="' + id + '" data-param="' + d.key + '">' + d.options.map((o) =>
            '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>'
          : '<input class="input" type="number" inputmode="decimal" data-sid="' + id + '" data-param="' + d.key + '" min="' + d.min +
            '" max="' + d.max + '" step="' + d.step + '" value="' + esc(v) + '">';
        return '<label class="form-field"><span>' + esc(d.label) + '</span>' + ctrl + '</label>';
      }).join('');
      const note = st.intraday ? (IN_QUANT ? 'Chỉ chạy ở Danh mục giả lập (cần nến trong ngày).' : 'Chỉ chạy ở Backtest và Danh mục giả lập (cần nến trong ngày).')
        : st.derivativeOnly ? 'Chỉ quét các mã phái sinh (phạm vi "Phái sinh").'
        : MK && MK.id === 'fx' && NO_VOL.indexOf(id) < 0 ? 'Cần khối lượng: chỉ quét vàng và EUR/USD (Binance), các cặp lấy giá ECB không có khối lượng.' : '';
      return '<div class="sg-strat">' +
        '<label class="sg-strat-head"><input type="checkbox" data-on="' + id + '"' + (s.on ? ' checked' : '') + (st.intraday ? ' disabled' : '') + '>' +
          '<span><b>' + st.no + '. ' + esc(st.name) + '</b><small class="dim">' + esc(st.desc) + '</small>' +
          (factOf(id) ? '<small class="sg-stk" title="' + esc(VST.strategyFacts.text(id)) + '"><b class="' + factOf(id).cls + '">' + esc(factOf(id).label) + '</b> <span class="dim">khi đo từ 2014, 2022–2026 so mức chung ' + fmtPct(factOf(id).b.ex / 100, true) + ' mỗi lệnh</span></small>' : '') +
          (function (f) { return f ? '<small title="' + esc(f.desc + ' ' + f.text) + '"><b class="' + f.cls + '">' + esc(f.label) + '</b> <span class="dim">khi đo lại, ' + esc(f.brief) + '</span></small>' : ''; })(worldFact(id)) +
          (factOf(id) && VST.strategyFacts.scored(id) ? '<small class="dim sg-stk" title="' + esc(VST.strategyFacts.scored(id).text) + '">Chỉ mã từ 80 điểm, bán theo điểm: từ 2022 <b class="' + VST.strategyFacts.scored(id).cls + '">' + fmtPct(VST.strategyFacts.scored(id).late / 100, true) + '</b> mỗi năm</small>' : '') +
          (function (x) { return x ? '<small class="' + (st.derivativeOnly ? '' : 'sg-deriv') + '"><b class="' + x.cls + '">Trên VN30F1M</b> <span class="dim">' + esc(x.text) + '</span></small>' : ''; })(!MK && VST.strategyFacts ? VST.strategyFacts.deriv(id, false) : null) +
          (note ? '<small class="sg-strat-note">' + esc(note) + '</small>' : '') + '</span></label>' +
        '<details class="sg-params"><summary>Tham số</summary><div class="pp-params">' + fields + '</div>' +
          '<p class="sg-param-err auth-msg error" data-err="' + id + '" hidden></p></details></div>';
    };
    $('sg-strategies').innerHTML = bt.GROUPS.map(function (g) {
      const ids = Object.keys(STRATS).filter((id) => STRATS[id].group === g.id);
      if (!ids.length) return '';
      const on = ids.some((id) => state.strategies[id].on);
      return '<details class="sg-group" data-group="' + g.id + '"' + (on ? ' open' : '') + '><summary>' + esc(g.name) +
        ' <span class="dim small" data-count="' + g.id + '"></span></summary><div class="sg-strategies">' +
        ids.map(item).join('') + '</div></details>';
    }).join('');
    renderGroupCounts();
    $('sg-strategies').addEventListener('change', onStrategyInput);
    if ($('sg-best')) {
      $('sg-best').hidden = !VST.strategyFacts || !!MK;
      const pick = function (test) {
        Object.keys(state.strategies).forEach(function (id) { state.strategies[id].on = test(id); });
        $('sg-strategies').querySelectorAll('[data-on]').forEach(function (c) { c.checked = state.strategies[c.dataset.on].on; });
        $('sg-strategies').querySelectorAll('.sg-group').forEach(function (d) { d.open = !!d.querySelector('[data-on]:checked'); });
        renderGroupCounts(); savePrefs(); load(false);
      };
      $('sg-best').addEventListener('click', function () { pick(function (id) { const f = factOf(id); return !!f && f.verdict === 'edge'; }); });
      if ($('sg-scored')) {
        $('sg-scored').hidden = !VST.strategyFacts || !!MK;
        $('sg-scored').addEventListener('click', function () {
          if (state.scope === 'derivatives') { state.scope = DEFAULT_SCOPE; $('sg-scope').value = state.scope; } // điểm chỉ có ở cổ phiếu
          state.minEdge = 80; state.side = 'buy'; pick(function (id) { const x = VST.strategyFacts.scored(id); return !!x && x.good; }); });
      }
    }

    buildScopeOptions();
    $('sg-scope').addEventListener('change', function () { state.scope = this.value; savePrefs(); load(false); });

    $('sg-window').innerHTML = scfg.windows.map((n) => '<button type="button" data-v="' + n + '">' + n + ' phiên</button>').join('');
    $('sg-window').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      state.window = Number(b.dataset.v);
      savePrefs();
      compute();
    });
    $('sg-export').addEventListener('click', exportCsv);
    $('sg-side-filter').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      state.side = b.dataset.v;
      savePrefs();
      render();
    });
    if ($('sg-hid')) $('sg-hid').addEventListener('click', function (e) { if (e.target.closest('#sg-hid-all')) { state.minEdge = 0; savePrefs(); render(); } });
    if ($('sg-edge')) $('sg-edge').addEventListener('change', function () { state.minEdge = Number(this.value) || 0; savePrefs(); render(); });
    $('sg-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const key = th.dataset.sort;
      const col = COLUMNS.find((c) => c.key === key);
      state.sort = state.sort.key === key ? { key: key, dir: -state.sort.dir } : { key: key, dir: col.text ? 1 : -1 };
      savePrefs();
      render();
    });

    $('sg-reload').addEventListener('click', function () { load(true); });
    $('sg-notify').addEventListener('click', enableNotify);
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    renderNotifyButton();
  }

  function buildScopeOptions() {
    $('sg-scope').innerHTML = SCOPES.map((s) =>
      '<option value="' + s.id + '">' + esc(s.label) + ' (' + scopeSymbols(s.id).length + ' mã)</option>').join('');
    $('sg-scope').value = state.scope;
  }

  // Số chiến lược đang bật trong từng nhóm.
  function renderGroupCounts() {
    bt.GROUPS.forEach(function (g) {
      const ids = Object.keys(STRATS).filter((id) => STRATS[id].group === g.id);
      if (!ids.length) return;
      const n = ids.filter((id) => state.strategies[id].on).length;
      $('sg-strategies').querySelector('[data-count="' + g.id + '"]').textContent = '(bật ' + n + '/' + ids.length + ')';
    });
  }

  function onStrategyInput(e) {
    const t = e.target;
    if (t.dataset.on) {
      state.strategies[t.dataset.on].on = t.checked;
      renderGroupCounts();
    } else if (t.dataset.sid) {
      const id = t.dataset.sid;
      const d = bt.STRATEGIES[id].params.find((x) => x.key === t.dataset.param);
      const errEl = $('sg-strategies').querySelector('[data-err="' + id + '"]');
      let v = t.value;
      if (!d.options) {
        v = Number(v);
        if (!isFinite(v) || v < d.min || v > d.max) {
          errEl.textContent = d.label + ' phải trong khoảng ' + d.min + '–' + d.max + '.';
          errEl.hidden = false;
          return;
        }
      }
      const params = Object.assign({}, state.strategies[id].params, { [d.key]: v });
      const bad = bt.STRATEGIES[id].validate && bt.STRATEGIES[id].validate(params);
      errEl.textContent = bad || '';
      errEl.hidden = !bad;
      if (bad) return;
      state.strategies[id].params = params;
    } else {
      return;
    }
    savePrefs();
    load(false); // tải thêm lịch sử nếu chiến lược cần dài hơn, rồi tính lại
  }

  function enabled() {
    return Object.keys(state.strategies).filter((id) => state.strategies[id].on && !STRATS[id].intraday)
      .map((id) => ({ id: id, params: state.strategies[id].params }));
  }

  function scopeSymbols(id) {
    if (MK) return marketScope(id);
    const valid = (s) => !!uni.info[s];
    if (id === 'featured') return cfg.heatmap.featured.filter(valid);
    if (id === 'vn30' || id === 'hnx30') {
      const g = cfg.priceboard.groups.find((x) => x.id.toLowerCase() === id);
      return g ? g.symbols.filter(valid) : [];
    }
    if (id === 'watchlist') {
      // Danh mục theo dõi chung (Bảng giá "Danh mục của tôi" = Đồ thị kỹ thuật), js/watch-store.js.
      const w = VST.watchStore ? VST.watchStore.list() : cfg.priceboard.defaultWatchlist;
      return w.filter(valid);
    }
    // Mã đang nắm theo Nhật ký lệnh của máy này (js/journal-holds.js; nạp xong thì quét lại nếu đang chọn).
    if (id === 'held') return VST.journalHolds ? Object.keys(VST.journalHolds.get() || {}).filter(valid) : [];
    if (id === 'derivatives') return cfg.derivatives.contracts.map((c) => c.symbol);
    if (id === 'all') return uni.all;
    return uni.all.filter((s) => uni.info[s].exchange === id);
  }

  // Mã của một phạm vi ở trang thị trường khác. 'watch' = danh sách ★ của trang Forex & Vàng (cặp) / Coin (id CoinGecko → mã).
  function marketScope(id) {
    if (id !== 'watch') return M.universe(MK, id).symbols;
    let w = null;
    try { w = (JSON.parse(localStorage.getItem(({ cr: 'vst.crypto.v1', fx: 'vst.forex.v1', us: 'vst.us.v1' })[MK.id])) || {}).watch; } catch (e) { /* bỏ qua */ }
    if (!Array.isArray(w)) return [];
    const out = [];
    w.forEach(function (x) {
      let sym = null;
      if (MK.id === 'cr') {
        // Trang Coin lưu id CoinGecko (bitcoin…): đổi ra mã qua danh sách coin (state.coinIds), dự phòng theo tên top coin.
        const base = state.coinIds[x] || ((VST.assets.TOP_COINS || []).find((t) => t[1].toLowerCase().replace(/\s+/g, '-') === x) || [])[0];
        sym = base ? VST.assets.cryptoSymbol(base) : null;
      } else {
        sym = M.normSymbol(MK, x);
      }
      if (sym && out.indexOf(sym) < 0) out.push(sym);
    });
    return out;
  }

  // Số ngày lịch sử cần: đủ cho chỉ báo dài nhất + cửa sổ tín hiệu lớn nhất.
  function daysNeeded() {
    const look = enabled().reduce(function (m, s) {
      return Math.max(m, STRATS[s.id].lookback(s.params));
    }, 20);
    return Math.ceil((look + maxWindow + 10) * 1.5) + 10;
  }

  // ---------- Dữ liệu ----------

  async function load(force) {
    const token = ++state.loadToken;
    const symbols = scopeSymbols(state.scope);
    const days = daysNeeded();
    if (!enabled().length) {
      state.rows = [];
      render();
      setStatus('ok', 'Chưa chọn chiến lược');
      return;
    }
    const need = symbols.filter((s) => force || !state.bars[s] || state.days[s] < days);
    // Chiến lược so với thị trường (needsIndex) cần thêm nến VN-Index.
    const idxSym = cfg.backtest.indexSymbol;
    if (!MK && enabled().some((s) => STRATS[s.id].needsIndex) && need.indexOf(idxSym) < 0 &&
      (force || !state.bars[idxSym] || state.days[idxSym] < days)) need.push(idxSym);
    // Basis (needsVn30) cần chỉ số VN30 khi phạm vi có mã phái sinh.
    const vn30Sym = cfg.derivatives.underlying;
    if (!MK && enabled().some((s) => STRATS[s.id].needsVn30) && symbols.some((s) => bt.isDerivative(s, cfg.derivatives)) &&
      need.indexOf(vn30Sym) < 0 && (force || !state.bars[vn30Sym] || state.days[vn30Sym] < days)) need.push(vn30Sym);
    if (!symbols.length) {
      state.rows = [];
      render();
      setStatus('ok', MK ? 'Danh sách theo dõi trống' : 'Không có mã');
      return;
    }
    if (need.length) {
      $('sg-reload').disabled = true;
      $('sg-loading').hidden = false;
      setStatus('loading', 'Đang quét…');
      progress(0, need.length);
      try {
        const res = await source.getHistoryBatch(need, { label: 'Ngày', resolution: 'D', days: days }, function (done, total) {
          if (token === state.loadToken) progress(done, total);
        }, MK ? 6 : undefined);
        if (token !== state.loadToken) return;
        need.forEach(function (s) {
          if (res[s].bars && res[s].bars.length) {
            state.bars[s] = res[s].bars;
            state.days[s] = days;
          } else if (!state.bars[s] && state.failed.indexOf(s) < 0) {
            state.failed.push(s);
          }
        });
        const ok = symbols.filter((s) => state.bars[s]).length;
        if (!ok) showNotice('Không tải được dữ liệu các mã. ' + messageOf((res[need[0]] || {}).error));
        else $('notice').hidden = true;
        state.lastScan = Date.now();
      } catch (err) {
        if (token !== state.loadToken) return;
        showNotice(messageOf(err));
      } finally {
        if (token === state.loadToken) {
          $('sg-loading').hidden = true;
          $('sg-reload').disabled = false;
        }
      }
    }
    if (token !== state.loadToken) return;
    compute();
    notifyNew();
    watchRealtime();
    setStatus('ok', 'Quét lúc ' + fmtClock(state.lastScan || Date.now()));
  }

  function progress(done, total) {
    $('sg-progress-text').textContent = 'Đang quét ' + done + '/' + total + ' mã…';
    $('sg-progress-bar').style.width = (total ? (100 * done) / total : 0) + '%';
  }

  // Trong giờ giao dịch: quét lại định kỳ để bắt tín hiệu mới của phiên hôm nay.
  function autoRefresh() {
    if (!state.started) return;
    if (MK) {
      // Coin giao dịch 24/7; Forex & Vàng nghỉ thứ Bảy, Chủ nhật (giờ UTC).
      const wd = new Date().getUTCDay();
      if ((MK.weekend || (wd >= 1 && wd <= 5)) && !document.hidden && Date.now() - state.lastScan >= scfg.refreshMs) load(true);
      return;
    }
    const vn = new Date(Date.now() + 7 * 3600000);
    const day = vn.getUTCDay(), min = vn.getUTCHours() * 60 + vn.getUTCMinutes();
    const trading = day >= 1 && day <= 5 && min >= 9 * 60 && min <= 15 * 60 + 5;
    if (trading && !document.hidden && Date.now() - state.lastScan >= scfg.refreshMs) load(true);
  }

  function compute() {
    const all = enabled();
    const stocks = all.filter((s) => !STRATS[s.id].derivativeOnly);
    const noVol = MK ? all.filter((s) => NO_VOL.indexOf(s.id) >= 0) : null;
    const rows = [];
    scopeSymbols(state.scope).forEach(function (sym) {
      const bars = state.bars[sym];
      if (!bars) return;
      if (MK) {
        sg.find(bars, M.hasVolume(sym) ? all : noVol, state.window, {}).forEach((sig) => rows.push({ symbol: sym, sig: sig }));
        return;
      }
      const deriv = bt.isDerivative(sym, cfg.derivatives);
      const ctx = { index: state.bars[cfg.backtest.indexSymbol], vn30: deriv ? state.bars[cfg.derivatives.underlying] : null };
      sg.find(bars, deriv ? all : stocks, state.window, ctx).forEach((sig) => rows.push({ symbol: sym, sig: sig }));
    });
    state.rows = rows;
    render();
    loadScores();
  }

  // Điểm Mạnh mà êm (js/edge.js) của mã, so với cả thị trường, tại phiên báo tín hiệu. Đo mọi tín hiệu mua của 58 chiến lược từ 2014
  // (tests/strategy-audit.html?mode=sig): mã từ 80 điểm hơn mức chung +0,4% | +0,8% (từ 2022) sau 10 phiên, mã dưới 20 điểm −1,1% | −1,0%, kém cả 13/13 năm.
  async function loadScores() {
    if (MK || !IN_QUANT || !VST.edgeData || !VST.edgeData.market || !state.rows.length) return;
    const syms = Array.from(new Set(state.rows.map((r) => r.symbol))).filter((s) => uniInfo(s));
    try { state.scores = (await VST.edgeData.market(syms)).pn; } catch (e) { state.scoresErr = true; }
    render();
  }
  function uniInfo(s) { return VST.universe && VST.universe.info[s]; }
  function rowAt(sym, time) { const m = state.scores && state.scores.at.get(Math.floor((time + 7 * 3600) / 86400)); return (m && m.get(sym)) || null; }
  // Mã từ 80 điểm nhưng thuộc nhóm nên để sau (VST.edge.later). 10 chiến lược hợp luật điểm, mode=exit&what=port&money=16&cut=1: ưu tiên từ 50 lãi 18,3% | 10,0% mỗi năm (từ 2022), dưới 50 là 7,9% | −3,7%, kém ở 11/13 năm.
  function isLate(r, x) { return !!x && r.sig.side === 'buy' && x.score >= 80 && VST.edge.later(x); }
  function edgeCell(r) {
    const e = r.edge, late = r.late ? '. Nên để sau: ' + VST.edge.prioWhy(rowAt(r.symbol, r.sig.time)) + '. Khi đo, nhóm này lỗ 3,7% mỗi năm từ 2022, nhóm còn lại lãi 10,0%' : '', days = state.scores && state.scores.days, now = days && days.length ? state.scores.at.get(days[days.length - 1]).get(r.symbol) : null;
    const tip = e == null ? (state.scores ? 'Mã dưới 5 tỷ đồng mỗi phiên nên không chấm điểm' : 'Đang chấm điểm…') : 'Điểm lúc báo ' + e + (now ? ', phiên gần nhất ' + now.score : '') + (r.sig.side !== 'buy' ? '' : e >= 80 ? '. Tín hiệu mua ở mã từ 80 điểm hơn mức chung ở 11/13 năm' : e < 20 ? '. Tín hiệu mua ở mã dưới 20 điểm kém mức chung cả 13/13 năm' : '');
    return '<td class="num ' + (e == null ? 'dim' : e >= 80 ? 'up' : e < 20 ? 'down' : '') + '" title="' + esc(tip + late) + '">' + (e == null ? '–' : e) + (r.late ? '<br><span class="dim small">để sau</span>' : '') + '</td>';
  }

  // ---------- Cảnh báo giá ----------

  function loadAlerts() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(ALERT_KEY))); } catch (e) { return []; }
  }

  // Sửa cảnh báo đang có: nút Sửa điền lại ô thêm cảnh báo; bấm Lưu sửa thì thay đúng cảnh báo đó (bật lại nếu đã báo).
  let editId = null;
  function setEdit(a) {
    editId = a ? a.id : null;
    const sub = $('sga-form').querySelector('[type="submit"]'), msg = $('sga-msg');
    sub.textContent = a ? 'Lưu sửa' : 'Thêm cảnh báo';
    if (!a) { msg.hidden = true; const us = $('sga-until'), k = us && us.querySelector('[value="keep"]'); if (k) { k.remove(); us.value = ''; } return; }
    $('sga-symbol').value = a.symbol; $('sga-op').value = a.op; $('sga-op').dispatchEvent(new Event('change'));
    $('sga-value').value = String(a.value); // ô kiểu number: dấu chấm thập phân
    $('sga-note').value = a.note || '';
    const us = $('sga-until');
    if (us) {
      const k = us.querySelector('[value="keep"]'); if (k) k.remove();
      if (a.until) { us.insertAdjacentHTML('afterbegin', '<option value="keep">Giữ hạn ' + (PA.expired(a) ? '(đã hết ' : 'tới ') + dm(a.until) + (PA.expired(a) ? ')' : '') + '</option>'); us.value = 'keep'; } else us.value = '';
    }
    msg.hidden = false;
    msg.innerHTML = 'Đang sửa: ' + esc(PA.describe(a)) + '. <button type="button" class="sga-cancel" data-act="cancel-edit">Hủy sửa</button>';
    $('sga-value').focus();
  }
  // Gõ xong mã cổ phiếu Việt Nam: nút gợi ý mức đỉnh / đáy 20 phiên trước (như hộp cảnh báo ở menu mã), bấm để điền điều kiện và mức.
  let lvFor = '';
  async function levelChips() {
    const box = $('sga-lv');
    if (!box || MK) return;
    const s = $('sga-symbol').value.trim().toUpperCase();
    if (s === lvFor) return;
    lvFor = s; box.hidden = true; box.innerHTML = '';
    if (!(uni && uni.info && uni.info[s])) return;
    try {
      const bars = await source.getHistory(s, { label: 'Ngày', resolution: 'D', days: 45 });
      if (lvFor !== s || !bars || bars.length < 21) return;
      const last = bars[bars.length - 1].close, prev = bars.slice(-21, -1);
      const hi = Math.max.apply(null, prev.map((b) => b.high)), lo = Math.min.apply(null, prev.map((b) => b.low));
      const f2 = (v) => v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
      box.innerHTML = '<span class="dim">' + esc(s) + ':</span>' + (hi > last ? '<button type="button" class="chip" data-op="gte" data-v="' + hi + '">Vượt đỉnh 20 phiên ' + f2(hi) + '</button>' : '') +
        (lo < last ? '<button type="button" class="chip" data-op="lte" data-v="' + lo + '">Thủng đáy 20 phiên ' + f2(lo) + '</button>' : '');
      box.hidden = !box.querySelector('button');
    } catch (e) { /* không bắt buộc */ }
  }
  function saveAlerts() {
    try { localStorage.setItem(ALERT_KEY, JSON.stringify(state.alerts)); } catch (e) { /* bỏ qua */ }
  }

  // Khai báo bằng function (được kéo lên đầu) vì bindAlerts chạy trước dòng này.
  function untilOpts() { return PA.UNTILS; }
  function untilOf(old) {
    const el = $('sga-until'), v = el ? el.value : '';
    if (v === 'keep') return old && old.until ? old.until : 0;
    return v && PA.untilAfter ? PA.untilAfter(+v) : 0;
  }
  function dm(ms) { const d = new Date(ms + 7 * 3600000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
  function bindAlerts() {
    // Đồ thị kỹ thuật (nút "Báo giá") cũng ghi vào danh sách này → đọc lại khi trang khác trong khung đổi.
    window.addEventListener('storage', function (e) {
      if (e.key !== ALERT_KEY) return;
      state.alerts = loadAlerts();
      renderAlerts();
      watchRealtime();
    });
    // Ô "Hết hạn" (thêm bằng JS cho mọi trang Quant): cảnh báo quá hạn thì không báo nữa (VST.priceAlerts.expired).
    if (PA.untilAfter && !$('sga-until') && $('sga-note')) {
      $('sga-note').closest('label').insertAdjacentHTML('afterend', '<label class="form-field sga-until-f"><span>Hết hạn</span><select id="sga-until" class="input">' + untilOpts().map((u) => '<option value="' + u[0] + '">' + u[1] + '</option>').join('') + '</select></label>');
    }
    $('sga-op').innerHTML = PA.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('');
    $('sga-op').addEventListener('change', function () {
      const o = PA.op(this.value);
      $('sga-unit').textContent = o && o.unit === 'pct' ? 'Mức % (vd. 5)' : UNIT;
    });
    $('sga-unit').textContent = UNIT;
    if (!MK) $('sga-symbol').addEventListener('focus', function () { if (VST.companyNames) VST.companyNames.load().catch(function () {}); }, { once: true });
    $('sga-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const raw = $('sga-symbol').value.trim();
      const msg = $('sga-msg');
      let symbol = raw.toUpperCase();
      if (MK) {
        const ms = M.normSymbol(MK, raw);
        if (!ms) { msg.hidden = false; msg.textContent = MK.symbolHint; return; }
        symbol = alertSym(ms);
      } else if (uni && uni.info && !uni.info[symbol] && VST.companyNames) {
        symbol = VST.companyNames.find(raw, uni.info) || symbol; // gõ tên công ty ("hoa phat") → mã khớp
      }
      const a = PA.clean({ id: symbol + '-' + Date.now(), symbol: symbol, op: $('sga-op').value,
        value: MK ? String($('sga-value').value).replace(',', '.') : PA.parseVn($('sga-value').value), note: $('sga-note').value, created: Date.now() });
      if (!a) { msg.hidden = false; msg.textContent = 'Kiểm tra lại mã và mức giá.'; return; }
      if (!MK && bt.isDerivative(a.symbol, cfg.derivatives) || (uni && uni.info && !uni.info[a.symbol])) {
        msg.hidden = false; msg.textContent = a.symbol + ' không có giá realtime theo mã trên bảng giá SSI (chỉ cảnh báo được cổ phiếu niêm yết).'; return;
      }
      const at = editId ? state.alerts.findIndex((x) => x.id === editId) : -1;
      const un = untilOf(at >= 0 ? state.alerts[at] : null);
      if (un) a.until = un;
      if (at < 0 && state.alerts.length >= PA.MAX) { msg.hidden = false; msg.textContent = 'Tối đa ' + PA.MAX + ' cảnh báo giá.'; return; }
      const k = MK ? null : PA.stockValue(a, state.prices[a.symbol]); // cổ phiếu VN gõ theo đồng (25400 khi giá 25,4) → nghìn đồng
      if (k != null) a.value = k;
      msg.hidden = true;
      if (at >= 0) state.alerts[at] = a; else state.alerts.unshift(a);
      if (editId) setEdit(null);
      saveAlerts();
      $('sga-value').value = '';
      $('sga-note').value = '';
      $('sga-symbol').value = '';
      if ($('sga-until')) { const k = $('sga-until').querySelector('[value="keep"]'); if (k) k.remove(); }
      renderAlerts();
      watchRealtime();
      if (MK) pollAlerts();
      if (canNotify() && Notification.permission === 'default') enableNotify();
    });
    if (!MK && $('sga-lv')) {
      $('sga-symbol').addEventListener('change', levelChips);
      $('sga-symbol').addEventListener('blur', levelChips);
      $('sga-lv').addEventListener('click', function (e) {
        const b = e.target.closest('[data-op]');
        if (!b) return;
        $('sga-op').value = b.dataset.op; $('sga-op').dispatchEvent(new Event('change'));
        $('sga-value').value = String(Math.round(Number(b.dataset.v) * 100) / 100); $('sga-value').focus();
      });
    }
    $('sga-msg').addEventListener('click', function (e) { if (e.target.closest('[data-act="cancel-edit"]')) { setEdit(null); $('sga-symbol').value = ''; $('sga-value').value = ''; $('sga-note').value = ''; } });
    $('sga-list').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      if (b.dataset.act === 'edit') { const x = state.alerts.find((y) => y.id === b.dataset.id); if (x) setEdit(x); return; }
      if (b.dataset.act === 'log') {
        const x = state.alerts.find((y) => y.id === b.dataset.id), held = VST.journalHolds && (VST.journalHolds.get() || {})[x && x.symbol];
        if (x && VST.nav && VST.nav.open) VST.nav.open('journal.html?symbol=' + encodeURIComponent(x.symbol) + '&side=' + (held && held.side > 0 ? 'S' : 'B') + (x.firedPrice > 0 ? '&price=' + x.firedPrice : ''));
        return;
      }
      if (b.dataset.act === 'del-fired') { state.alerts = state.alerts.filter((x) => !x.firedAt && !(PA.expired && PA.expired(x))); saveAlerts(); renderAlerts(); watchRealtime(); return; }
      const a = state.alerts.find((x) => x.id === b.dataset.id);
      if (!a) return;
      if (b.dataset.act === 'del') state.alerts = state.alerts.filter((x) => x !== a);
      else if (b.dataset.act === 'rearm') { a.firedAt = 0; a.firedPrice = 0; if (PA.expired && PA.expired(a)) delete a.until; }
      saveAlerts();
      renderAlerts();
      watchRealtime();
    });
    renderAlerts();
  }

  // Cắt lỗ / chốt lời của các vị thế theo Nhật ký lệnh: khung web tự báo (js/shell-alerts.js); liệt kê ở cuối để xem đủ mọi mức đang chờ.
  function journalLevels() {
    const m = !MK && VST.journalHolds ? VST.journalHolds.get() : null;
    if (!m) return '';
    const items = [];
    Object.keys(m).forEach(function (s) {
      const p = m[s], px = state.prices[s];
      [['stop', 'Cắt lỗ'], ['target', 'Chốt lời']].forEach(function (k) {
        const v = p[k[0]];
        if (!(v > 0)) return;
        const gap = px > 0 ? (v / px - 1) * 100 : null;
        items.push('<li class="sga-jn"><span class="sga-text"><b>' + esc(s + ' ' + k[1] + ' ' + fmtPx(s, v)) + '</b><span class="sga-sub">Theo Nhật ký lệnh, tự báo' +
          (gap != null ? ' · cách giá hiện tại ' + (gap > 0 ? '+' : '') + gap.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%' : '') + ' · sửa ở Nhật ký lệnh (Danh mục giả lập)</span></span></li>');
      });
    });
    return items.join('');
  }
  if (!MK && VST.journalHolds) VST.journalHolds.onChange(function () { renderAlerts(); });

  // Khoảng cách từ giá hiện tại tới mức của cảnh báo giá ≥ / ≤ / cắt lên / cắt xuống (các loại % theo phiên thì không nêu).
  // Khoảng cách % từ giá hiện tại tới mức (dương = còn phải đi), cho thứ tự "Gần chạm nhất"; điều kiện % hoặc thiếu giá → Infinity.
  function gapPct(a, px) {
    const above = a.op === 'gte' || a.op === 'up', below = a.op === 'lte' || a.op === 'down';
    if ((!above && !below) || !(a.value > 0) || !(px > 0)) return Infinity;
    const g = a.value / px - 1;
    return Math.max(0, above ? g : -g);
  }
  const SORT_KEY = 'vst.signals.alertsort.v1';
  function alertSort() { try { return localStorage.getItem(SORT_KEY) === 'near' ? 'near' : 'new'; } catch (e) { return 'new'; } }
  // Nút thứ tự đặt trên danh sách (thêm bằng JS cho mọi trang Quant), chỉ hiện khi có từ 3 cảnh báo đang chờ.
  function sortBar(nPending) {
    let bar = $('sga-sort');
    if (!bar) {
      $('sga-list').insertAdjacentHTML('beforebegin', '<div id="sga-sort" class="seg sga-sort" role="group" aria-label="Thứ tự cảnh báo"><button type="button" data-sort="new">Mới thêm</button><button type="button" data-sort="near" title="Cảnh báo theo mức giá có giá hiện tại gần mức nhất lên đầu">Gần chạm nhất</button></div>');
      bar = $('sga-sort');
      bar.addEventListener('click', function (e) {
        const b = e.target.closest('[data-sort]');
        if (!b) return;
        try { localStorage.setItem(SORT_KEY, b.dataset.sort); } catch (x) { /* bỏ qua */ }
        renderAlerts();
      });
    }
    bar.hidden = nPending < 3;
    const cur = alertSort();
    bar.querySelectorAll('button').forEach((b) => { const on = b.dataset.sort === cur; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  }
  function gap(a, px) {
    const above = a.op === 'gte' || a.op === 'up', below = a.op === 'lte' || a.op === 'down';
    if ((!above && !below) || !(a.value > 0) || !(px > 0)) return '';
    const g = a.value / px - 1;
    if ((above && g <= 0) || (below && g >= 0)) return a.op === 'up' || a.op === 'down' ? ' · giá đang ở phía bên kia mức, chờ giá cắt qua' : ' · đã chạm mức, chờ giá khớp mới';
    return ' · còn ' + (g > 0 ? '+' : '−') + Math.abs(g * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '% tới mức';
  }
  // Cảnh báo đã báo: giá đã đi bao nhiêu % kể từ lúc báo (giá hiện tại so với giá khớp lúc báo).
  function since(a, px) {
    if (!(px > 0) || !(a.firedPrice > 0)) return '';
    const g = px / a.firedPrice - 1;
    return ' · từ lúc báo ' + (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '% (giá nay ' + fmtPx(a.symbol, px) + ')';
  }
  function renderAlerts() {
    const el = $('sga-list'), jn = journalLevels();
    if (!state.alerts.length) { if ($('sga-sort')) $('sga-sort').hidden = true; el.innerHTML = (jn ? '' : '<li class="sga-empty">Chưa có cảnh báo giá.</li>') + jn; return; }
    // Cảnh báo đang chờ lên trước, đã báo xuống sau (giữ thứ tự thêm trong mỗi nhóm); có cảnh báo đã báo thì có nút xóa gọn.
    const done = (a) => a.firedAt || (PA.expired && PA.expired(a)), fired = state.alerts.filter(done), pend = state.alerts.filter((a) => !done(a));
    sortBar(pend.length);
    // Ngoài giờ chưa có giá realtime: dùng giá đóng cửa nến ngày gần nhất của mã (nếu bảng tín hiệu đã tải).
    const pxOf = (sym) => { const b = state.bars && state.bars[sym]; return state.prices[sym] || (b && b.length ? b[b.length - 1].close : 0); };
    if (alertSort() === 'near') pend.sort((x, y) => gapPct(x, pxOf(x.symbol)) - gapPct(y, pxOf(y.symbol)));
    const list = pend.concat(fired);
    el.innerHTML = list.map(function (a) {
      const px = state.prices[a.symbol];
      const ex = !a.firedAt && PA.expired && PA.expired(a);
      const sub = a.firedAt
        ? 'Đã báo lúc ' + fmtTime(a.firedAt) + ' · giá ' + fmtPx(a.symbol, a.firedPrice) + since(a, px)
        : ex ? 'Đã hết hạn ' + dm(a.until) + (px > 0 ? ' · giá hiện tại ' + fmtPx(a.symbol, px) : '')
          : 'Đang chờ' + (a.until ? ' tới hết ' + dm(a.until) : '') + (a.created > 0 ? ', đặt ' + dm(a.created) : '') + (px > 0 ? ' · giá hiện tại ' + fmtPx(a.symbol, px) + gap(a, px) : '');
      return '<li class="' + (a.firedAt ? 'fired' : ex ? 'expired' : '') + '"><span class="sga-text"><b>' + esc(PA.describe(a)) + '</b>' +
        '<span class="sga-sub">' + esc(sub) + (a.note ? ' · ' + esc(a.note) : '') + '</span></span>' +
        (a.firedAt && !MK && VST.nav ? '<button type="button" data-act="log" data-id="' + esc(a.id) + '" title="Mở Nhật ký lệnh, điền sẵn mã và giá lúc báo (mua, hoặc bán nếu đang nắm)">Ghi lệnh</button>' : '') +
        (a.firedAt || ex ? '<button type="button" data-act="rearm" data-id="' + esc(a.id) + '" title="Bật lại cảnh báo này' + (ex ? ', bỏ hạn' : '') + '">Bật lại</button>' : '') +
        '<button type="button" data-act="edit" data-id="' + esc(a.id) + '" title="Sửa mức, điều kiện hoặc ghi chú">Sửa</button>' +
        '<button type="button" data-act="del" data-id="' + esc(a.id) + '" title="Xóa cảnh báo" aria-label="Xóa cảnh báo ' + esc(PA.describe(a)) + '">×</button></li>';
    }).join('') + (fired.length >= 2 ? '<li class="sga-clean"><button type="button" data-act="del-fired">Xóa ' + fired.length + ' cảnh báo đã báo' + (fired.some((a) => !a.firedAt) ? ' hoặc hết hạn' : '') + '</button></li>' : '') + jn;
  }

  function checkAlerts(q) {
    const prev = state.lastPx[q.symbol];
    state.lastPx[q.symbol] = q.price;
    let hit = false;
    state.alerts.forEach(function (a) {
      if (a.symbol !== q.symbol || !PA.check(a, prev, q)) return;
      a.firedAt = Date.now();
      a.firedPrice = q.price;
      hit = true;
      if (canNotify() && Notification.permission === 'granted') {
        try { new Notification('Cảnh báo giá ' + a.symbol, { body: PA.describe(a) + ' · khớp ' + fmtPx(a.symbol, q.price) + (a.note ? ' · ' + a.note : ''), tag: 'pa-' + a.id }); } catch (e) { /* bỏ qua */ }
      }
    });
    if (hit) {
      saveAlerts();
      renderAlerts();
      if (MK) showNotice('Cảnh báo giá: ' + state.alerts.filter((a) => a.firedAt && a.firedPrice === q.price && a.symbol === q.symbol).map((a) => PA.describe(a)).join('; ') + '.');
    }
  }

  // ---------- Cảnh báo giá ở trang Forex & Vàng / Crypto ----------
  // Mã trong danh sách cảnh báo: cặp tiền giữ nguyên (EURUSD, XAUUSD), coin theo mã coin (BTC) như trang Coin.
  function alertSym(sym) { return MK && MK.id === 'cr' ? sym.replace(/USDT?$/, '') : sym; }
  function marketSym(a) { return MK.id === 'cr' ? VST.assets.cryptoSymbol(a) : a; }

  // Mỗi phút: tải nến ngày các mã có cảnh báo chờ, giá = giá đóng cửa nến cuối, % = so với nến ngày trước (giờ UTC).
  async function pollAlerts() {
    if (!MK || document.hidden) return;
    const syms = [];
    state.alerts.forEach((a) => { if (!a.firedAt && syms.indexOf(a.symbol) < 0) syms.push(a.symbol); });
    state.alerts.forEach((a) => { if (a.firedAt && syms.indexOf(a.symbol) < 0) syms.push(a.symbol); });
    if (!syms.length) return;
    const res = await source.getHistoryBatch(syms.map(marketSym), { label: 'Ngày', resolution: 'D', days: 5 }, null, 4).catch(() => ({}));
    syms.forEach(function (s) {
      const r = res[marketSym(s)];
      const b = r && r.bars;
      if (!b || !b.length) return;
      const last = b[b.length - 1], prev = b.length > 1 ? b[b.length - 2].close : null;
      onQuote({ symbol: s, price: last.close, pct: prev > 0 ? (last.close / prev - 1) * 100 : NaN });
    });
  }

  function fmtTime(ms) {
    const d = new Date(ms + 7 * 3600000).toISOString();
    return d.slice(11, 16) + ' ' + d.slice(8, 10) + '/' + d.slice(5, 7);
  }

  function watchRealtime() {
    if (!feed) return;
    const syms = [];
    // Mã có cảnh báo giá đang chờ đứng trước để không bị cắt bởi giới hạn số mã.
    state.alerts.forEach((a) => { if (!a.firedAt && syms.indexOf(a.symbol) < 0) syms.push(a.symbol); });
    state.alerts.forEach((a) => { if (a.firedAt && syms.indexOf(a.symbol) < 0) syms.push(a.symbol); }); // để biết giá đi bao nhiêu từ lúc báo
    // Phái sinh không có trên bảng giá SSI theo mã VN30F1M → giữ giá nến ngày.
    state.rows.forEach((r) => { if (syms.indexOf(r.symbol) < 0 && !bt.isDerivative(r.symbol, cfg.derivatives)) syms.push(r.symbol); });
    feed.watch(syms.slice(0, scfg.realtimeMax), onQuote, function () {});
  }

  function onQuote(q) {
    if (!(q.price > 0)) return;
    state.prices[q.symbol] = q.price;
    if (state.alerts.length) checkAlerts(q);
    if (!state.dirty) {
      state.dirty = true;
      requestAnimationFrame(function () {
        state.dirty = false;
        render();
        // Giá hiện tại trong danh sách cảnh báo giá: tối đa 2 giây/lần (không vẽ lại liên tục dưới ngón tay đang bấm).
        if (state.alerts.length && Date.now() - (state.alertsAt || 0) > 2000) { state.alertsAt = Date.now(); renderAlerts(); }
      });
    }
  }

  // ---------- Thông báo trình duyệt ----------

  function canNotify() { return typeof Notification !== 'undefined'; }

  function renderNotifyButton() {
    const b = $('sg-notify');
    if (!canNotify()) { b.textContent = 'Trình duyệt không hỗ trợ thông báo'; b.disabled = true; return; }
    if (Notification.permission === 'granted') { b.textContent = 'Đã bật thông báo'; b.disabled = true; }
    else if (Notification.permission === 'denied') { b.textContent = 'Thông báo đang bị chặn'; b.disabled = true; b.title = 'Cho phép thông báo trong cài đặt trang web của trình duyệt.'; }
    else { b.textContent = 'Bật thông báo'; b.disabled = false; }
  }

  async function enableNotify() {
    if (!canNotify()) return;
    try { await Notification.requestPermission(); } catch (e) { /* trình duyệt cũ */ }
    renderNotifyButton();
  }

  // Tín hiệu mới: chưa thấy ở lần quét trước VÀ thuộc phiên mới nhất lần trước đã quét (hoặc mới hơn) — tín hiệu cũ
  // hiện ra do đổi thiết lập (thêm chiến lược, tăng số phiên) không tính là mới. Lần đầu mở trang không có tín hiệu mới.
  // Đánh dấu "Mới" và (nếu đã bật) hiện thông báo trình duyệt.
  function notifyNew() {
    let latest = 0;
    Object.keys(state.bars).forEach(function (s) {
      const b = state.bars[s];
      if (b.length) latest = Math.max(latest, b[b.length - 1].time);
    });
    const since = state.seen.latest ? Math.min(state.seen.latest, latest) : Infinity;
    const fresh = state.rows.filter((r) => r.sig.time >= since && !state.seen.keys.has(sg.key(r.symbol, r.sig)));
    fresh.forEach((r) => state.fresh.add(sg.key(r.symbol, r.sig)));
    if (fresh.length && canNotify() && Notification.permission === 'granted') {
      fresh.slice(0, 5).forEach(function (r) {
        try {
          new Notification('Cảnh báo ' + SIDE[r.sig.side].toUpperCase() + ' ' + r.symbol, {
            body: bt.STRATEGIES[r.sig.strategy].name + ' · giá ' + fmtPx(r.symbol, r.sig.price),
            tag: sg.key(r.symbol, r.sig),
          });
        } catch (e) { /* một số trình duyệt di động chỉ cho thông báo qua service worker */ }
      });
      if (fresh.length > 5) {
        try { new Notification('Có thêm ' + (fresh.length - 5) + ' tín hiệu mới', { body: IN_QUANT ? 'Mở tab Cảnh báo ở trang Quant để xem.' : 'Mở trang Cảnh báo để xem.' }); } catch (e) { /* bỏ qua */ }
      }
    }
    state.rows.forEach((r) => state.seen.keys.add(sg.key(r.symbol, r.sig)));
    state.seen.latest = Math.max(state.seen.latest || 0, latest);
    saveSeen();
    render();
  }

  // ---------- Hiển thị ----------

  function render() {
    $('sg-window').querySelectorAll('button').forEach(function (b) {
      const on = Number(b.dataset.v) === state.window;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    $('sg-side-filter').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.v === state.side;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    renderHead();
    $('sg-strategies').classList.toggle('sg-fut', state.scope === 'derivatives');
    if ($('sg-edge')) $('sg-edge').value = String(state.minEdge);

    let hid = 0;
    const rows = state.rows.filter((r) => state.side === 'all' || r.sig.side === state.side).map(function (r) {
      const ev = sg.evaluate(r.sig, state.bars[r.symbol], state.prices[r.symbol], EVAL);
      const x = rowAt(r.symbol, r.sig.time);
      return Object.assign({ key: sg.key(r.symbol, r.sig), edge: x ? x.score : null, late: isLate(r, x) }, r, ev);
    }).filter((r) => { const no = state.minEdge && state.scores && r.sig.side === 'buy' && !bt.isDerivative(r.symbol, cfg.derivatives) && !(r.edge >= state.minEdge); if (no) hid++; return !no; });
    if ($('sg-hid')) { $('sg-hid').hidden = !hid; $('sg-hid').innerHTML = 'Đang ẩn ' + hid + ' tín hiệu Mua ở mã dưới ' + state.minEdge + ' điểm, nhóm kém hơn khi đo từ 2014. <button type="button" class="dly-sym" id="sg-hid-all">Hiện hết</button>'; }
    const val = {
      symbol: (r) => r.symbol, side: (r) => r.sig.side, strategy: (r) => bt.STRATEGIES[r.sig.strategy].name,
      edge: (r) => r.edge, time: (r) => r.sig.time, sigPrice: (r) => r.sig.price, price: (r) => r.price, pnl: (r) => r.pnl, sessions: (r) => r.sessions,
    };
    const get = val[state.sort.key] || val.time;
    const text = (COLUMNS.find((c) => c.key === state.sort.key) || {}).text;
    rows.sort(function (a, b) {
      const x = get(a), y = get(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
      const d = text ? String(x).localeCompare(String(y), 'vi') : x - y;
      return state.sort.dir * d || b.sig.time - a.sig.time || (a.late ? 1 : 0) - (b.late ? 1 : 0) || (b.edge || 0) - (a.edge || 0);
    });

    renderSummary(state.rows.map((r) => Object.assign({}, r, sg.evaluate(r.sig, state.bars[r.symbol], state.prices[r.symbol], EVAL))));
    state.lastRows = rows;
    $('sg-export').disabled = !rows.length;
    if (!rows.length) {
      $('sg-list').innerHTML = '<tr><td colspan="' + (COLUMNS.length + 1) + '" class="dim">' +
        (enabled().length ? 'Không có tín hiệu nào trong ' + state.window + ' phiên gần nhất.' : 'Hãy chọn ít nhất một chiến lược.') + '</td></tr>';
      return;
    }
    const provisional = MK ? true : vnMinutes() < 15 * 60;
    $('sg-list').innerHTML = rows.map(function (r) {
      const buy = r.sig.side === 'buy';
      const isNew = state.fresh.has(r.key);
      const today = r.sessions === 0;
      return '<tr class="' + (isNew ? 'sg-new' : '') + '">' +
        '<td class="sym"><a href="dashboard.html?symbol=' + encodeURIComponent(r.symbol) + '" title="Xem đồ thị ' + esc(MK ? M.display(r.symbol) : r.symbol) + '">' + esc(MK ? M.display(r.symbol) : r.symbol) + '</a>' +
          (isNew ? ' <span class="sg-badge">Mới</span>' : '') + (MK ? '<small class="dim sg-name">' + esc(M.label(r.symbol)) + '</small>' : '') + '</td>' +
        '<td><span class="sg-side sg-' + r.sig.side + '">' + SIDE[r.sig.side] + '</span></td>' +
        '<td class="dim">' + esc(bt.STRATEGIES[r.sig.strategy].name) + (buy && factOf(r.sig.strategy) && factOf(r.sig.strategy).verdict === 'edge' ? ' <span class="dly-tag dly-buy" title="' + esc(VST.strategyFacts.text(r.sig.strategy)) + '">Tốt nhất khi đo lại</span>' : '') + '</td>' +
        (!MK && IN_QUANT ? edgeCell(r) : '') +
        '<td>' + fmtDate(r.sig.time) + (today && provisional && isTodayBar(r.sig.time) ? ' <span class="dim" title="Tín hiệu theo giá trong phiên, chỉ chắc chắn khi đóng cửa">(tạm)</span>' : '') + '</td>' +
        '<td class="num">' + fmtPx(r.symbol, r.sig.price) + '</td>' +
        '<td class="num ' + cls(r.change) + '">' + fmtPx(r.symbol, r.price) + '</td>' +
        '<td class="num ' + cls(r.pnl) + '" title="Giá ' + (r.change >= 0 ? 'tăng ' : 'giảm ') + fmtPct(Math.abs(r.change)) + ' từ ngày báo. ' +
          'Lãi/lỗ tính từ giá mở cửa phiên sau (' + fmtPx(r.symbol, r.entry) + ')' +
          (buy ? ', đã trừ phí' + (MK ? '' : ', thuế') + ' khứ hồi ' + fmtPct(RT_COST) : '; với tín hiệu Bán, giá giảm là có lợi') + '"><b>' + fmtPct(r.pnl, true) + '</b></td>' +
        '<td class="num"><b>T+' + r.sessions + '</b></td></tr>';
    }).join('');
  }

  // Tải danh sách tín hiệu đang hiện (đúng lọc Mua/Bán và thứ tự sắp xếp) về máy dạng CSV.
  function exportCsv() {
    const rows = state.lastRows || [];
    if (!rows.length) { showNotice('Chưa có tín hiệu nào để xuất.'); return; }
    const r2 = (v, d) => (v == null || !isFinite(v) ? '' : Math.round(v * Math.pow(10, d)) / Math.pow(10, d));
    const header = ['Mã', 'Tín hiệu', 'Chiến lược', 'Ngày báo', 'Giá báo', 'Giá hiện tại', 'Lãi/lỗ (%)', 'Số phiên (T+)'].concat(!MK && IN_QUANT ? ['Điểm lúc báo'] : []);
    const body = rows.map((r) => [r.symbol, SIDE[r.sig.side], bt.STRATEGIES[r.sig.strategy].name, fmtDate(r.sig.time),
      r2(r.sig.price, 4), r2(r.price, 4), r.pnl == null ? '' : r2(r.pnl * 100, 2), r.sessions].concat(!MK && IN_QUANT ? [r.edge == null ? '' : r.edge] : []));
    const blob = new Blob([bt.toCsv(header, body)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tin-hieu' + (MK ? '-' + MK.id : '') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function renderHead() {
    $('sg-head').innerHTML = '<tr>' + COLUMNS.map(function (c) {
      const on = state.sort.key === c.key;
      const arrow = on ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '';
      return '<th class="' + (c.text || c.key === 'time' ? '' : 'num') + '" data-sort="' + c.key + '" aria-sort="' +
        (on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button">' + esc(c.label) + arrow + '</button></th>';
    }).join('') + '</tr>';
  }

  // Trạng thái VN-Index (chỉ chứng khoán VN, khi trang có VST.daily): tín hiệu Mua kém tin cậy hơn khi thị trường đang giảm.
  function marketLine() {
    const idx = !MK && VST.daily && state.bars[cfg.backtest.indexSymbol];
    const ms = idx ? VST.daily.marketState(idx) : null;
    if (!ms) return '';
    const c = ms.level === 'strong' ? 'up' : ms.level === 'weak' ? 'down' : 'ref';
    return '<br><span class="small">VN-Index: <b class="' + c + '">' + esc(ms.label) + '</b>' +
      (ms.level === 'weak' ? ', tín hiệu Mua dễ thất bại hơn, nên giảm tỷ trọng.' : ms.level === 'neutral' ? ', nên giải ngân từng phần.' : '.') + '</span>';
  }

  function renderSummary(rows) {
    const buys = rows.filter((r) => r.sig.side === 'buy');
    const sells = rows.filter((r) => r.sig.side === 'sell');
    const stat = function (list, label) {
      const v = list.filter((r) => r.pnl != null);
      if (!v.length) return '';
      const win = v.filter((r) => r.pnl > 0).length;
      const avg = v.reduce((t, r) => t + r.pnl, 0) / v.length;
      return label + ': ' + win + '/' + v.length + ' đang có lợi, TB <b class="' + cls(avg) + '">' + fmtPct(avg, true) + '</b>';
    };
    // Chiến lược báo Mua hiệu quả nhất / kém nhất trong khung đang xem (cần ≥ 5 tín hiệu đã qua ít nhất 3 phiên; lãi/lỗ đã trừ phí khứ hồi).
    const by = {};
    buys.forEach((r) => {
      if (r.pnl == null || r.sessions < 3) return;
      const k = r.sig.strategy;
      (by[k] = by[k] || []).push(r.pnl);
    });
    const ranked = Object.keys(by).filter((k) => by[k].length >= 5).map((k) => ({
      k: k, n: by[k].length, avg: by[k].reduce((t, x) => t + x, 0) / by[k].length,
      win: by[k].filter((x) => x > 0).length / by[k].length,
    })).sort((a, b) => b.avg - a.avg);
    const stName = (k) => esc(bt.STRATEGIES[k].no + '. ' + bt.STRATEGIES[k].name);
    const bestWorst = ranked.length >= 2
      ? 'Mua hiệu quả nhất: ' + stName(ranked[0].k) + ' (' + ranked[0].n + ' tín hiệu, TB <b class="' + cls(ranked[0].avg) + '">' + fmtPct(ranked[0].avg, true) +
        '</b>, ' + Math.round(ranked[0].win * 100) + '% có lợi); kém nhất: ' + stName(ranked[ranked.length - 1].k) + ' (TB <b class="' +
        cls(ranked[ranked.length - 1].avg) + '">' + fmtPct(ranked[ranked.length - 1].avg, true) + '</b>). Tính từ giá mở cửa phiên sau, đã trừ phí khứ hồi'
      : '';
    const scope = SCOPES.find((s) => s.id === state.scope) || SCOPES[0];
    const failed = state.failed.filter((s) => scopeSymbols(state.scope).indexOf(s) >= 0).length;
    $('sg-summary').innerHTML = [
      '<b>' + rows.length + '</b> tín hiệu (' + buys.length + ' Mua, ' + sells.length + ' Bán) trong ' + state.window + ' phiên',
      esc(scope.label),
      stat(buys, 'Mua'),
      stat(sells, 'Bán'),
      failed ? failed + ' mã không tải được' : '',
    ].filter(Boolean).join(' · ') + (bestWorst ? '<br><span class="small">' + bestWorst + '.</span>' : '') + marketLine();
  }

  // ---------- Tiện ích ----------

  function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  function fmtNum(v, d) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // Giá theo số chữ số của mã (cặp tiền 4–5 chữ số, coin theo mức giá); cổ phiếu 2 chữ số.
  function fmtPx(sym, v) {
    if (v == null || !isFinite(v)) return '–';
    if (!MK) return fmtNum(v, 2);
    return fmtNum(v, M.decimals(MK.id === 'cr' && !/USDT?$/.test(sym) ? marketSym(sym) : sym, v));
  }
  function fmtPct(v, signed) { return ((signed && v > 0 ? '+' : '') + fmtNum(v * 100, 2)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function fmtDate(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  function fmtClock(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function vnMinutes() { const d = new Date(Date.now() + 7 * 3600000); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
  function isTodayBar(t) { return fmtDate(t) === fmtDate(Math.floor(Date.now() / 1000)); }

  function setStatus(kind, text) {
    if (IN_QUANT) {
      // Không ghi đè trạng thái chung của trang Quant: ghi vào dòng trạng thái riêng của tab Cảnh báo.
      const el = $('sg-status');
      if (el) { el.className = 'sg-status ' + kind; el.textContent = text; }
      return;
    }
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        strategies: state.strategies, scope: state.scope, window: state.window, side: state.side, minEdge: state.minEdge, sort: state.sort,
      }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
  // { latest: thời điểm phiên mới nhất đã quét, keys: Set khóa tín hiệu đã thấy }
  function loadSeen() {
    try {
      const v = JSON.parse(localStorage.getItem(SEEN_KEY)) || {};
      return { latest: v.latest || 0, keys: new Set(Array.isArray(v.keys) ? v.keys : []) };
    } catch (e) {
      return { latest: 0, keys: new Set() };
    }
  }
  function saveSeen() {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify({ latest: state.seen.latest, keys: Array.from(state.seen.keys).slice(-MAX_SEEN) }));
    } catch (e) { /* bỏ qua */ }
  }
});
