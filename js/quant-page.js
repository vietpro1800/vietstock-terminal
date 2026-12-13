// Trang Quant (quant.html): ghép chiến lược bằng mẫu hoặc quy tắc, backtest cả rổ mã với vốn dùng chung, xoay vòng theo
// nhân tố, kiểm chứng giai đoạn chạy thử / kiểm chứng, lưu chiến lược và đẩy sang Danh mục giả lập.
// Phần tính toán ở js/quant.js (thuần, có test); file này chỉ đọc form, tải dữ liệu và vẽ kết quả.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const bt = VST.backtest;
  const Q = VST.quant;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const LWC = window.LightweightCharts;
  const $ = (id) => document.getElementById(id);
  const client = VST.auth.client;
  const STORE_KEY = 'vst.quant.v1';
  const LOCAL_SAVED_KEY = 'vst.quant.saved.v1';
  const TABLE = 'quant_strategies';
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;
  const MAX_SAVED = 30;

  const source = new VST.VndirectSource({ batchSize: 6 });
  const fund = VST.FundamentalSource ? new VST.FundamentalSource() : null;

  const REASON = { signal: 'Tín hiệu bán', stop: 'Cắt lỗ', take: 'Chốt lời', open: 'Đang nắm giữ', rebalance: 'Rời top', end: 'Cuối kỳ' };
  const UNIVERSE_LABEL = { symbol: 'một mã', vn30: 'rổ VN30', hose: 'toàn sàn HOSE', hnx: 'toàn sàn HNX' };
  const OPERAND_KEYS = Object.keys(Q.OPERANDS);

  const prefs = loadPrefs();
  const state = {
    tab: 'strategy',
    mode: prefs.mode === 'rules' ? 'rules' : 'preset',
    template: prefs.template || 'ma',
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

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'quant');

  // ---------- Khởi tạo ----------

  function init() {
    $('notice-close').addEventListener('click', hideNotice);

    // Tab
    $('qt-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });

    // Cách tạo chiến lược
    $('qt-mode').querySelectorAll('[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });

    // Mẫu
    $('qt-templates').innerHTML = Q.TEMPLATES.map(function (t) {
      return '<button type="button" class="qt-tpl" data-tpl="' + t.id + '"><b>' + esc(t.name) + '</b><span>' + esc(t.desc) + '</span></button>';
    }).join('');
    $('qt-templates').querySelectorAll('[data-tpl]').forEach(function (b) {
      b.addEventListener('click', function () { pickTemplate(b.dataset.tpl); });
    });

    // Thư viện chiến lược nổi tiếng
    renderLibrary();

    // Danh sách chiến lược có sẵn (bỏ chiến lược chỉ dành cho phái sinh / trong ngày).
    const sel = $('qt-strategy');
    sel.innerHTML = bt.selectOptions(esc);
    sel.querySelectorAll('option').forEach(function (o) {
      const st = bt.STRATEGIES[o.value];
      if (!st || st.derivativeOnly || st.intraday) o.remove();
    });
    sel.querySelectorAll('optgroup').forEach(function (g) { if (!g.children.length) g.remove(); });
    const okStrategy = function (id) { const st = bt.STRATEGIES[id]; return st && !st.derivativeOnly && !st.intraday; };
    sel.value = okStrategy(prefs.strategy) ? prefs.strategy : 'maCross';
    sel.addEventListener('change', function () { state.template = null; renderParams(); markTemplate(); });
    renderParams();
    markTemplate();
    $('qt-to-rules').addEventListener('click', presetToRules);

    // Bộ ghép quy tắc
    $('qt-rules').querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', function () { addCond(b.dataset.add); });
    });
    $('qt-entry-join').addEventListener('change', function () { state.rules.entry.join = this.value; });
    $('qt-exit-join').addEventListener('change', function () { state.rules.exit.join = this.value; });
    renderRules();

    // Các ô còn lại
    $('qt-sl').value = prefs.stopLoss || '';
    $('qt-tp').value = prefs.takeProfit || '';
    $('qt-universe').value = Q.UNIVERSES.indexOf(prefs.universe) >= 0 ? prefs.universe : 'vn30';
    $('qt-symbol').value = prefs.symbol || 'HPG';
    $('qt-minvalue').value = prefs.minValue != null ? prefs.minValue : 5;
    $('qt-capital').value = prefs.capital || cfg.backtest.defaultCapital;
    $('qt-maxpos').value = prefs.maxPositions || 10;
    $('qt-pospct').value = prefs.positionPct || 10;
    $('qt-rankby').value = prefs.rankBy === 'liquidity' ? 'liquidity' : 'momentum';
    $('qt-buy-fee').value = pctOf(prefs.buyFee, bt.DEFAULT_COSTS.buyFee);
    $('qt-sell-fee').value = pctOf(prefs.sellFee, bt.DEFAULT_COSTS.sellFee);
    $('qt-sell-tax').value = pctOf(prefs.sellTax, bt.DEFAULT_COSTS.sellTax);
    $('qt-universe').addEventListener('change', toggleUniverse);
    toggleUniverse();
    segInit('qt-period', 'period', state.period, function (v) { state.period = v; });
    setMode(state.mode, true);

    $('qt-form').addEventListener('submit', function (e) { e.preventDefault(); runStrategy(); });
    $('qt-wf-run').addEventListener('click', runWalkForward);
    $('qt-wf-ratio').addEventListener('change', function () { if (!$('qt-wf').hidden) runWalkForward(); });
    $('qt-wf-folds').addEventListener('change', function () { if (!$('qt-wf').hidden) runWalkForward(); });
    $('qt-save').addEventListener('click', saveStrategy);
    $('qt-to-paper').addEventListener('click', pushToPaper);
    $('qt-trades').addEventListener('click', onTradeClick);
    $('qt-modal-close').addEventListener('click', closeModal);
    $('qt-modal').addEventListener('click', function (e) { if (e.target === $('qt-modal')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('qt-modal').hidden) closeModal(); });

    // Xoay vòng nhân tố
    const fw = prefs.weights || { momentum: 50, lowvol: 25, liquidity: 25, value: 0, quality: 0 };
    $('qf-weights').innerHTML = Object.keys(Q.FACTORS).map(function (k) {
      const f = Q.FACTORS[k];
      return '<label class="qf-weight"><span class="qf-name"><b>' + esc(f.label) + '</b>' +
        (f.history ? '' : ' <span class="qf-tag">chỉ xếp hạng hôm nay</span>') +
        '<small>' + esc(f.desc) + '</small></span>' +
        '<input class="input" type="number" inputmode="numeric" min="0" max="100" step="5" data-weight="' + k + '" value="' +
        esc(fw[k] != null ? fw[k] : 0) + '" aria-label="Trọng số ' + esc(f.label) + '"></label>';
    }).join('');
    $('qf-weights').addEventListener('input', function () { $('qf-lib-note').hidden = true; });
    $('qf-universe').value = ['vn30', 'hose', 'hnx'].indexOf(prefs.fUniverse) >= 0 ? prefs.fUniverse : 'vn30';
    $('qf-topn').value = prefs.topN || 10;
    $('qf-minvalue').value = prefs.fMinValue != null ? prefs.fMinValue : 5;
    $('qf-capital').value = prefs.fCapital || cfg.backtest.defaultCapital;
    segInit('qf-period', 'period', state.fPeriod, function (v) { state.fPeriod = v; });
    $('qf-form').addEventListener('submit', function (e) { e.preventDefault(); runFactor(); });

    if (VST.theme) VST.theme.onChange(applyTheme);
    loadSaved();
  }

  function segInit(id, key, value, set) {
    const box = $(id);
    box.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset[key]) === value);
      b.addEventListener('click', function () {
        box.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        set(Number(b.dataset[key]));
      });
    });
  }

  function setTab(tab) {
    state.tab = tab;
    $('qt-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-pane]').forEach(function (el) { el.hidden = el.dataset.pane !== tab; });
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
    $('qt-minvalue-field').hidden = one;
    $('qt-sizing').hidden = one;
  }

  // ---------- Thư viện chiến lược nổi tiếng ----------

  function renderLibrary() {
    const card = function (it) {
      const factorTag = it.kind === 'factor'
        ? (Q.hasHistoryWeight(it.weights) ? '' : ' <span class="qf-tag">chỉ xếp hạng hôm nay</span>')
        : '';
      const extra = it.kind === 'factor'
        ? 'Trọng số: ' + Object.keys(it.weights).map((k) => Q.FACTORS[k].label + ' ' + it.weights[k]).join(', ') + '. Top ' + it.topN + ' mã.'
        : [it.stopLoss ? 'Cắt lỗ ' + it.stopLoss + '%' : '', it.takeProfit ? 'chốt lời ' + it.takeProfit + '%' : ''].filter(Boolean).join(', ');
      return '<article class="qt-lib-card"><h4>' + esc(it.name) + factorTag + '</h4>' +
        '<p class="qt-lib-src"><b>' + esc(it.author) + '.</b> ' + esc(it.source) + '</p>' +
        '<p>' + esc(it.rule) + '</p>' + (extra ? '<p class="qt-lib-extra">' + esc(extra) + '</p>' : '') +
        '<details><summary>Điều chỉnh cho Việt Nam</summary><p>' + esc(it.vn) + '</p></details>' +
        '<button type="button" class="btn qt-small-btn" data-lib="' + esc(it.id) + '">Dùng mẫu này</button></article>';
    };
    $('qt-lib-rules').innerHTML = Q.LIBRARY.filter((it) => it.kind === 'rules').map(card).join('');
    $('qt-lib-factor').innerHTML = Q.LIBRARY.filter((it) => it.kind === 'factor').map(card).join('');
    document.querySelectorAll('[data-lib]').forEach(function (b) {
      b.addEventListener('click', function () { useLibrary(b.dataset.lib); });
    });
  }

  function libNoteHtml(it) {
    return '<b>Đã nạp mẫu "' + esc(it.name) + '"</b> (' + esc(it.author) + '). Bạn có thể sửa tiếp trước khi chạy.' +
      '<br><span>' + esc(it.vn) + '</span>';
  }

  function useLibrary(id) {
    const it = Q.LIBRARY.find((x) => x.id === id);
    if (!it) return;
    if (it.kind === 'rules') {
      state.rules = Q.cleanRules(JSON.parse(JSON.stringify(it.rules)));
      state.template = null;
      state.libId = it.id;
      renderRules();
      $('qt-sl').value = it.stopLoss || '';
      $('qt-tp').value = it.takeProfit || '';
      setTab('strategy');
      setMode('rules');
      markTemplate();
      $('qt-lib-note').innerHTML = libNoteHtml(it);
      $('qt-lib-note').hidden = false;
      $('qt-form').scrollTop = 0;
    } else {
      $('qf-weights').querySelectorAll('[data-weight]').forEach(function (el) { el.value = it.weights[el.dataset.weight] || 0; });
      $('qf-topn').value = it.topN;
      setTab('factor');
      $('qf-lib-note').innerHTML = libNoteHtml(it) + (Q.hasHistoryWeight(it.weights)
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

  function renderParams() {
    const id = $('qt-strategy').value;
    const st = bt.STRATEGIES[id];
    if (!st) return;
    const saved = state.params[id] || {};
    $('qt-strategy-desc').textContent = st.desc;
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
        return '<div class="qt-cond" data-side="' + side + '" data-i="' + i + '">' +
          operandHtml(c.a, 'a', false) +
          '<select class="input qt-op" data-f="op" aria-label="Phép so sánh">' + Object.keys(Q.OPS).map((o) =>
            '<option value="' + o + '"' + (o === c.op ? ' selected' : '') + '>' + esc(Q.OPS[o]) + '</option>').join('') + '</select>' +
          operandHtml(c.b, 'b', true) +
          '<button type="button" class="btn qt-del" data-del="1" aria-label="Xóa điều kiện"' + (s.conds.length <= 1 ? ' disabled' : '') + '>×</button>' +
          '</div>';
      }).join('');
      box.parentNode.querySelector('[data-add]').disabled = s.conds.length >= Q.MAX_CONDS;
    });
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

  function readRaw() {
    return {
      mode: state.mode,
      rules: state.rules,
      strategy: $('qt-strategy').value,
      params: readParams(),
      universe: $('qt-universe').value,
      symbol: $('qt-symbol').value,
      capital: $('qt-capital').value,
      maxPositions: $('qt-maxpos').value,
      positionPct: $('qt-pospct').value,
      stopLoss: $('qt-sl').value,
      takeProfit: $('qt-tp').value,
      period: state.period,
      minValue: $('qt-minvalue').value,
      rankBy: $('qt-rankby').value,
    };
  }

  function readCosts() {
    const f = function (id, def, label) {
      const v = $(id).value;
      if (v === '') return def;
      const n = Number(v);
      if (!isFinite(n) || n < 0 || n > 5) throw new Q.QuantError(label + ' phải từ 0 đến 5%.');
      return n / 100;
    };
    return Object.assign({}, bt.DEFAULT_COSTS, {
      buyFee: f('qt-buy-fee', bt.DEFAULT_COSTS.buyFee, 'Phí mua'),
      sellFee: f('qt-sell-fee', bt.DEFAULT_COSTS.sellFee, 'Phí bán'),
      sellTax: f('qt-sell-tax', bt.DEFAULT_COSTS.sellTax, 'Thuế bán'),
    });
  }

  function vn30() {
    const g = (cfg.priceboard.groups || []).find((x) => x.id === 'VN30');
    return g ? g.symbols.slice() : [];
  }

  function universeSymbols(universe, symbol) {
    if (universe === 'symbol') return [symbol];
    if (universe === 'vn30') return vn30();
    return uni.all.filter((s) => uni.info[s].exchange === universe);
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

  // ---------- Chạy chiến lược ----------

  async function runStrategy() {
    if (state.running) return;
    hideNotice();
    let conf, costs, sf;
    try {
      conf = Q.normalizeConfig(readRaw());
      costs = readCosts();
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
      const loaded = await loadBars(symbols.concat([cfg.backtest.indexSymbol]), days, $('qt-progress'), 'Dữ liệu giá');
      const indexBars = loaded.bars[cfg.backtest.indexSymbol] || null;
      delete loaded.bars[cfg.backtest.indexSymbol];
      const failed = loaded.failed.filter((s) => s !== cfg.backtest.indexSymbol);
      const okSyms = symbols.filter((s) => loaded.bars[s]);
      if (!okSyms.length) {
        throw new Q.QuantError(conf.universe === 'symbol'
          ? 'Không tải được dữ liệu của mã ' + conf.symbol + '. Kiểm tra lại mã hoặc thử lại sau.'
          : 'Không tải được dữ liệu giá. Kiểm tra kết nối mạng rồi thử lại.');
      }
      const data = { symbols: okSyms, bars: loaded.bars, index: indexBars };
      const start = Math.floor(Date.now() / 1000) - Math.round(conf.period * 365.25) * DAY;
      const opts = {
        def: defOf(conf), capital: conf.capital, costs: costs, start: start,
        maxPositions: conf.maxPositions, positionPct: conf.positionPct / 100,
        stopLoss: conf.stopLoss / 100, takeProfit: conf.takeProfit / 100,
        minValue: conf.universe === 'symbol' ? 0 : conf.minValue * 1e9, rankBy: conf.rankBy,
      };
      setStatus('loading', 'Đang tính…');
      await tick();
      const res = Q.portfolio(data, opts);
      const bench = indexBars ? bt.benchmark(indexBars, res.equity.map((e) => e.time), conf.capital) : null;
      const warnings = [];
      if (failed.length) {
        warnings.push('Không tải được ' + failed.length + ' mã' + (failed.length <= 12 ? ' (' + failed.join(', ') + ')' : '') + ', đã bỏ qua.');
      }
      if (!indexBars) warnings.push('Không tải được VN-Index nên không có đường so sánh.');
      if (needsIndexMissing(conf, indexBars)) warnings.push('Chiến lược này so với VN-Index nhưng không tải được VN-Index, tín hiệu có thể thiếu.');
      state.last = { conf: conf, data: data, res: res, opts: opts, start: start, bench: bench };
      renderStrategy(conf, res, bench, warnings);
      renderToday(conf, data);
      $('qt-wf').hidden = true;
      setStatus('ok', 'Đã chạy xong');
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
    } finally {
      setRunning(false, 'qt-run', 'Chạy backtest');
      $('qt-progress').hidden = true;
    }
  }

  function needsIndexMissing(conf, indexBars) {
    if (indexBars || conf.mode !== 'preset') return false;
    const st = bt.STRATEGIES[conf.strategy];
    return !!(st && st.needsIndex);
  }

  function renderStrategy(conf, res, bench, warnings) {
    $('qt-empty').hidden = true;
    $('qt-result').hidden = false;
    const warn = $('qt-warn');
    warn.innerHTML = warnings.map((w) => '<p>' + esc(w) + '</p>').join('');
    warn.hidden = !warnings.length;

    const m = Q.summary(res);
    const mi = bench && bench.length > 1 ? bt.metrics(bench, []) : null;
    const eq = res.equity;
    $('qt-title').textContent = conf.mode === 'rules' ? 'Chiến lược tự ghép' : bt.STRATEGIES[conf.strategy].name;
    $('qt-range').textContent = eq.length ? fmtDate(eq[0].time) + ' – ' + fmtDate(eq[eq.length - 1].time) : '';
    $('qt-desc').textContent = Q.describe(conf) + ' Phạm vi: ' +
      (conf.universe === 'symbol' ? 'mã ' + conf.symbol : UNIVERSE_LABEL[conf.universe] + ' (' + res.symbols.length + ' mã có dữ liệu)') + '.';

    $('qt-tiles').innerHTML = tilesHtml(m, mi, [
      { label: 'Số giao dịch', value: fmtInt(m.trades) + (m.openPositions ? ' + ' + m.openPositions + ' đang giữ' : '') },
      { label: 'Tỷ lệ thắng', value: m.winRate == null ? '—' : fmtNum(m.winRate * 100, 1) + '%' },
      { label: 'Số mã đã giao dịch', value: fmtInt(m.symbolsTraded) },
      { label: 'Giữ trung bình', value: m.avgSessions == null ? '—' : fmtNum(m.avgSessions, 0) + ' phiên' },
    ]);

    drawCharts('strategy', 'qt-equity', 'qt-dd', eq, bench);
    $('qt-years').innerHTML = yearsHtml(eq, bench);

    $('qt-trade-count').textContent = res.trades.length + ' lệnh';
    const trades = res.trades.slice().reverse();
    const MAX_ROWS = 500;
    $('qt-trades').innerHTML = trades.slice(0, MAX_ROWS).map(function (t) {
      const idx = res.trades.indexOf(t);
      const cls = t.pnl >= 0 ? 'up' : 'down';
      return '<tr class="qt-trade' + (t.open ? ' bt-open' : '') + '" data-trade="' + idx + '" tabindex="0" role="button">' +
        '<td><b>' + esc(t.symbol) + '</b></td><td>' + fmtDate(t.entryTime) + '</td><td class="num">' + fmtPrice(t.entryPrice) + '</td>' +
        '<td>' + (t.open ? '—' : fmtDate(t.exitTime)) + '</td><td class="num">' + fmtPrice(t.exitPrice) + '</td>' +
        '<td class="num">' + fmtInt(t.shares) + '</td><td class="num ' + cls + '">' + signedMoney(t.pnl) + '</td>' +
        '<td class="num ' + cls + '">' + signedPct(t.pnlPct) + '</td><td class="num">' + fmtInt(t.sessions) + '</td>' +
        '<td>' + esc(REASON[t.reason] || t.reason || '') + '</td></tr>';
    }).join('') + (trades.length > MAX_ROWS
      ? '<tr><td colspan="10" class="dim small">Hiện ' + MAX_ROWS + ' lệnh gần nhất trong tổng số ' + trades.length + ' lệnh.</td></tr>' : '') +
      (trades.length ? '' : '<tr><td colspan="10" class="dim small">Không có giao dịch nào trong khoảng thời gian này.</td></tr>');
  }

  function tilesHtml(m, mi, extra) {
    const vs = function (v, iv, fmt) { return mi && iv != null ? '<small>VN-Index ' + fmt(iv) + '</small>' : ''; };
    const dd = (v) => (v == null ? '—' : '−' + fmtNum(v * 100, 1) + '%');
    const tiles = [
      { label: 'Tổng lợi nhuận', value: signedPct(m.totalReturn), cls: tone(m.totalReturn), sub: vs(m.totalReturn, mi && mi.totalReturn, signedPct) },
      { label: 'Lợi nhuận năm hóa', value: signedPct(m.cagr), cls: tone(m.cagr), sub: vs(m.cagr, mi && mi.cagr, signedPct) },
      { label: 'Sụt giảm tối đa', value: dd(m.maxDrawdown), cls: m.maxDrawdown > 0 ? 'down' : '', sub: vs(m.maxDrawdown, mi && mi.maxDrawdown, dd) },
      { label: 'Sharpe', value: m.sharpe == null ? '—' : fmtNum(m.sharpe, 2), sub: vs(m.sharpe, mi && mi.sharpe, (v) => fmtNum(v, 2)) },
      { label: 'Giá trị cuối', value: m.finalValue == null ? '—' : fmtMoneyShort(m.finalValue) },
    ].concat(extra || []);
    return tiles.map((t) => '<div class="qt-tile"><span>' + esc(t.label) + '</span><b class="' + (t.cls || '') + '">' + esc(t.value) + '</b>' + (t.sub || '') + '</div>').join('');
  }

  function yearsHtml(eq, bench) {
    const ys = Q.yearlyReturns(eq);
    const yi = bench ? Q.yearlyReturns(bench) : [];
    const im = {};
    yi.forEach((y) => { im[y.year] = y.ret; });
    if (!ys.length) return '<tbody><tr><td class="dim small">Chưa đủ dữ liệu.</td></tr></tbody>';
    return '<thead><tr><th>Năm</th><th class="num">Chiến lược</th><th class="num">VN-Index</th><th class="num">Chênh lệch</th></tr></thead><tbody>' +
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
      }, L.start, end, { ratio: Number($('qt-wf-ratio').value), folds: Number($('qt-wf-folds').value) });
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

  // ---------- Tín hiệu hôm nay ----------

  function renderToday(conf, data) {
    const box = $('qt-today');
    let sig;
    try { sig = Q.todaySignals(defOf(conf), data, 5); } catch (e) { box.innerHTML = '<p class="dim small">' + esc(messageOf(e)) + '</p>'; return; }
    $('qt-today-date').textContent = sig.time ? 'phiên ' + fmtDate(sig.time) : '';
    const list = function (arr, cls, label) {
      if (!arr.length) return '<p class="dim small">' + label + ': không có mã nào.</p>';
      return '<p class="small"><b class="' + cls + '">' + label + ' (' + arr.length + ')</b></p><div class="qt-symlist">' +
        arr.slice(0, 60).map((s) => '<button type="button" class="chip qt-sym" data-sym="' + esc(s) + '">' + esc(s) + '</button>').join('') +
        (arr.length > 60 ? '<span class="dim small">…và ' + (arr.length - 60) + ' mã khác</span>' : '') + '</div>';
    };
    box.innerHTML = list(sig.buy, 'up', 'Tín hiệu mua') + list(sig.sell, 'down', 'Tín hiệu bán') +
      '<p class="form-hint">Tín hiệu theo giá đóng cửa phiên gần nhất; nếu vào lệnh thì khớp ở phiên kế tiếp.</p>';
    box.querySelectorAll('[data-sym]').forEach(function (b) {
      b.addEventListener('click', function () { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(b.dataset.sym)); });
    });
    state.last.today = sig;
    const canPaper = conf.mode === 'preset';
    $('qt-to-paper').disabled = !canPaper;
    $('qt-paper-note').textContent = canPaper
      ? 'Tạo danh mục giả lập theo dõi từ hôm nay với tối đa ' + cfg.paper.maxSymbols + ' mã: mã có tín hiệu mua hôm nay và mã chiến lược đang nắm giữ.'
      : 'Danh mục giả lập chỉ chạy được các chiến lược có sẵn. Chiến lược tự ghép quy tắc chưa đẩy sang được; hãy chọn mẫu hoặc chiến lược có sẵn.';
  }

  // ---------- Đẩy sang Danh mục giả lập ----------

  async function pushToPaper() {
    const L = state.last;
    if (!L || L.conf.mode !== 'preset') return;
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
    const ok = window.confirm('Tạo danh mục giả lập "' + name + '" với ' + symbols.length + ' mã (' + symbols.join(', ') + '), vốn ' +
      fmtMoney(capital) + ' đ chia đều, theo dõi từ hôm nay?');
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
    $('qt-modal-info').textContent = 'Mua ' + fmtInt(t.shares) + ' CP giá ' + fmtPrice(t.entryPrice) +
      (t.open ? ', giá hiện tại ' : ', bán giá ') + fmtPrice(t.exitPrice) + ': ' + signedPct(t.pnlPct) + ' (' + signedMoney(t.pnl) + ' đ). ' +
      (REASON[t.reason] || '');
    $('qt-modal-open').onclick = function () { closeModal(); VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(t.symbol)); };
    if (!tradeChart) {
      const C = readColors();
      const chart = LWC.createChart($('qt-modal-chart'), baseOptions(C));
      const series = chart.addCandlestickSeries(candleColors(C));
      tradeChart = { chart: chart, series: series };
    }
    const C = readColors();
    tradeChart.series.setData(slice.map((b) => ({ time: b.time + VN_OFFSET, open: b.open, high: b.high, low: b.low, close: b.close })));
    const markers = [{ time: t.entryTime + VN_OFFSET, position: 'belowBar', color: C.up, shape: 'arrowUp', text: 'Mua' }];
    if (!t.open) markers.push({ time: t.exitTime + VN_OFFSET, position: 'aboveBar', color: C.down, shape: 'arrowDown', text: 'Bán' });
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
    let costs;
    try {
      costs = readCosts();
      if (!(topN >= 2 && topN <= 30)) throw new Q.QuantError('Số mã nắm giữ từ 2 đến 30.');
      if (!(capital >= 1e6 && capital <= 1e12)) throw new Q.QuantError('Vốn ban đầu từ 1 triệu đến 1.000 tỷ đồng.');
      if (!(minValue >= 0 && minValue <= 1000)) throw new Q.QuantError('Giá trị giao dịch tối thiểu từ 0 đến 1.000 tỷ đồng.');
      const cw = Q.cleanWeights(weights);
      if (!Object.keys(cw.weights).some((k) => cw.weights[k] > 0)) {
        throw new Q.QuantError('Đặt trọng số lớn hơn 0 cho ít nhất một nhân tố.');
      }
    } catch (e) {
      showNotice(messageOf(e));
      return;
    }
    prefsPatch({ weights: weights, fUniverse: universe, topN: topN, fMinValue: minValue, fCapital: capital, fPeriod: state.fPeriod });
    setRunning(true, 'qf-run', 'Đang chạy…');
    try {
      const symbols = universeSymbols(universe);
      // Chỉ có nhân tố tài chính hiện tại → không backtest được, chỉ xếp hạng hôm nay.
      const rankingOnly = !Q.hasHistoryWeight(weights);
      const days = (rankingOnly ? 0 : Math.ceil(state.fPeriod * 365.25)) + 420; // động lượng 12 tháng cần ~252 phiên trước ngày bắt đầu
      const loaded = await loadBars(symbols.concat([cfg.backtest.indexSymbol]), days, $('qf-progress'), 'Dữ liệu giá');
      const indexBars = loaded.bars[cfg.backtest.indexSymbol] || null;
      delete loaded.bars[cfg.backtest.indexSymbol];
      const okSyms = symbols.filter((s) => loaded.bars[s]);
      if (!okSyms.length) throw new Q.QuantError('Không tải được dữ liệu giá. Kiểm tra kết nối mạng rồi thử lại.');
      const data = { symbols: okSyms, bars: loaded.bars, index: indexBars };
      const start = Math.floor(Date.now() / 1000) - Math.round(state.fPeriod * 365.25) * DAY;
      setStatus('loading', 'Đang tính…');
      await tick();
      const res = rankingOnly ? null
        : Q.rotation(data, { capital: capital, costs: costs, start: start, topN: topN, weights: weights, minValue: minValue * 1e9 });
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
      const now = Q.currentScores(data, { weights: weights, snapshot: snapshot, minValue: minValue * 1e9 });

      const warnings = [];
      const failed = loaded.failed.filter((s) => s !== cfg.backtest.indexSymbol);
      if (failed.length) warnings.push('Không tải được ' + failed.length + ' mã' + (failed.length <= 12 ? ' (' + failed.join(', ') + ')' : '') + ', đã bỏ qua.');
      if (res && res.ignored.length) {
        warnings.push(res.ignored.map((k) => Q.FACTORS[k].label).join(' và ') +
          ' chỉ có số liệu tài chính hiện tại (không có lịch sử từng quý), nên không đưa vào backtest để tránh dùng số liệu tương lai. ' +
          'Hai nhân tố này chỉ được dùng trong bảng "Danh mục top hôm nay".');
      }
      if (rankingOnly) {
        warnings.push('Các nhân tố đang chọn chỉ có số liệu tài chính quý gần nhất (không có lịch sử từng quý), nên không backtest được. ' +
          'Kết quả dưới đây chỉ là xếp hạng hôm nay. Thêm trọng số cho Động lượng, Xu hướng mượt, Biến động thấp hoặc Thanh khoản để có backtest.');
      } else if (!indexBars) warnings.push('Không tải được VN-Index nên không có đường so sánh.');
      renderFactor(res, bench, now, { universe: universe, topN: topN, weights: weights, snapNote: snapNote, warnings: warnings, symbols: okSyms });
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
    $('qf-warn').innerHTML = o.warnings.map((w) => '<p>' + esc(w) + '</p>').join('');
    $('qf-warn').hidden = !o.warnings.length;
    $('qf-result').querySelectorAll('[data-perf]').forEach((el) => { el.hidden = !res; });
    if (res) {
      const eq = res.equity;
      const used = Object.keys(Q.FACTORS).filter((k) => Q.FACTORS[k].history && o.weights[k] > 0)
        .map((k) => Q.FACTORS[k].label + ' ' + o.weights[k]);
      $('qf-title').textContent = 'Top ' + o.topN + ' ' + UNIVERSE_LABEL[o.universe] + ' theo ' + used.join(', ');
      $('qf-range').textContent = eq.length ? fmtDate(eq[0].time) + ' – ' + fmtDate(eq[eq.length - 1].time) : '';
      const m = Q.summary(res);
      const mi = bench && bench.length > 1 ? bt.metrics(bench, []) : null;
      $('qf-tiles').innerHTML = tilesHtml(m, mi, [
        { label: 'Số lần đổi danh mục', value: fmtInt(res.rebalances.length) },
        { label: 'Số lệnh đã đóng', value: fmtInt(m.trades) },
      ]);
      drawCharts('factor', 'qf-equity', null, eq, bench);
      $('qf-years').innerHTML = yearsHtml(eq, bench);
    }

    const top = now.slice(0, o.topN);
    $('qf-topn-label').textContent = o.topN;
    let lastT = 0;
    (res ? res.symbols : o.symbols).forEach((s) => { const b = state.cache[s] && state.cache[s].bars; if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time); });
    $('qf-now-date').textContent = lastT ? 'phiên ' + fmtDate(lastT) : '';
    const showVal = o.weights.value > 0, showQual = o.weights.quality > 0, showRoic = o.weights.roic > 0, showTrend = o.weights.trend > 0;
    $('qf-now').innerHTML = top.length
      ? '<thead><tr><th>#</th><th>Mã</th><th class="num">Điểm</th><th class="num">Động lượng 12T</th>' +
        (showTrend ? '<th class="num">Xu hướng mượt</th>' : '') + '<th class="num">Biến động ngày</th>' +
        '<th class="num">GTGD TB 20 phiên</th>' + (showVal ? '<th class="num">Tỷ suất cổ tức</th>' : '') +
        (showQual ? '<th class="num">Điểm chất lượng</th>' : '') + (showRoic ? '<th class="num">ROIC</th>' : '') + '</tr></thead><tbody>' +
        top.map(function (r, i) {
          const f = r.factors || {};
          return '<tr><td>' + (i + 1) + '</td><td><button type="button" class="qt-link" data-sym="' + esc(r.symbol) + '">' + esc(r.symbol) + '</button></td>' +
            '<td class="num">' + fmtNum(r.score, 2) + '</td><td class="num ' + tone(f.momentum) + '">' + signedPct(f.momentum) + '</td>' +
            (showTrend ? '<td class="num ' + tone(f.trend) + '">' + signedPct(f.trend) + '</td>' : '') +
            '<td class="num">' + (f.volatility == null ? '—' : fmtNum(f.volatility * 100, 2) + '%') + '</td>' +
            '<td class="num">' + (f.value20 == null ? '—' : fmtMoneyShort(f.value20)) + '</td>' +
            (showVal ? '<td class="num">' + (f.value == null ? '—' : fmtNum(f.value * (f.value < 1 ? 100 : 1), 2) + '%') + '</td>' : '') +
            (showQual ? '<td class="num">' + (f.quality == null ? '—' : fmtNum(f.quality, 2)) + '</td>' : '') +
            (showRoic ? '<td class="num">' + (f.roic == null ? '—' : fmtNum(f.roic * 100, 1) + '%') + '</td>' : '') + '</tr>';
        }).join('') + '</tbody>'
      : '<tbody><tr><td class="dim small">Không có mã nào đủ điều kiện hôm nay.</td></tr></tbody>';
    $('qf-now').querySelectorAll('[data-sym]').forEach(function (b) {
      b.addEventListener('click', function () { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(b.dataset.sym)); });
    });
    $('qf-now-note').textContent = [
      'Điểm là tổng có trọng số của điểm chuẩn hóa (z-score) từng nhân tố trong các mã đủ điều kiện.',
      showVal || showQual || showRoic ? 'Giá trị dùng tỷ suất cổ tức, chất lượng dùng ROE, ROA, biên lợi nhuận gộp, nợ/vốn chủ, ROIC là số của quý gần nhất (kho mở vnstock-js); chưa có P/E, P/B, EBIT/EV cho cả rổ.' : '',
      showTrend ? 'Xu hướng mượt là độ dốc hồi quy log giá 90 phiên quy ra % năm, nhân R².' : '',
      o.snapNote,
    ].filter(Boolean).join(' ');

    const rb = res ? res.rebalances.slice(-12).reverse() : [];
    $('qf-rebal').innerHTML = rb.length
      ? '<thead><tr><th>Ngày</th><th class="num">Đủ điều kiện</th><th>Danh mục</th></tr></thead><tbody>' +
        rb.map((r) => '<tr><td>' + fmtDate(r.time) + '</td><td class="num">' + fmtInt(r.eligible) + '</td><td class="small qt-picks">' +
          esc((r.held || r.picks).join(', ') || '—') + '</td></tr>').join('') + '</tbody>'
      : '<tbody><tr><td class="dim small">Chưa có lần đổi danh mục nào.</td></tr></tbody>';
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
      try { const c = Q.normalizeConfig(s.config); desc = Q.describe(c) + ' · ' + (c.universe === 'symbol' ? c.symbol : UNIVERSE_LABEL[c.universe]); } catch (e) { desc = 'Cấu hình không còn hợp lệ.'; }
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
    try { conf = Q.normalizeConfig(readRaw()); } catch (e) { showNotice(messageOf(e)); return; }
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
      if (state.store === 'db') {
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
    if (state.store === 'db') {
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
    try { c = Q.normalizeConfig(s.config); } catch (e) { showNotice(messageOf(e)); return; }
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
    $('qt-minvalue').value = c.minValue;
    $('qt-rankby').value = c.rankBy;
    state.period = c.period;
    $('qt-period').querySelectorAll('button').forEach((b) => b.classList.toggle('active', Number(b.dataset.period) === c.period));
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
    try { const c = readCosts(); costs = { buyFee: c.buyFee, sellFee: c.sellFee, sellTax: c.sellTax }; } catch (e) { /* giữ giá trị cũ */ }
    prefsPatch(Object.assign({
      mode: state.mode, template: state.template, strategy: id, params: state.params, rules: state.rules,
      universe: $('qt-universe').value, symbol: $('qt-symbol').value.trim().toUpperCase(),
      capital: Number($('qt-capital').value) || undefined, maxPositions: Number($('qt-maxpos').value) || undefined,
      positionPct: Number($('qt-pospct').value) || undefined, stopLoss: $('qt-sl').value, takeProfit: $('qt-tp').value,
      period: state.period, minValue: Number($('qt-minvalue').value), rankBy: $('qt-rankby').value,
    }, costs));
  }

  // ---------- Tiện ích ----------

  function setRunning(on, btnId, label) {
    state.running = on;
    ['qt-run', 'qf-run', 'qt-wf-run'].forEach((id) => { $(id).disabled = on; });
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
    if (a >= 1e6) return fmtNum(v / 1e6, 1) + ' tr';
    return fmtInt(v);
  }
  // Giá theo nghìn đồng như bảng giá.
  function fmtPrice(p) { return p == null || !isFinite(p) ? '—' : fmtNum(p, 2); }
  function signedPct(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v) * 100, 2) + '%';
  }
  function signedMoney(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v > 0 ? '+' : v < 0 ? '−' : '') + fmtInt(Math.abs(v));
  }
  function tone(v) { return v == null || !isFinite(v) || v === 0 ? '' : v > 0 ? 'up' : 'down'; }
  function fmtDate(t) {
    const d = new Date((t + VN_OFFSET) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  init();
});
