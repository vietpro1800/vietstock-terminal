// Trang lọc cổ phiếu: tải nến ngày toàn bộ mã HOSE/HNX/UPCoM (VST.universe), tính chỉ số một lần (VST.scan.metrics),
// rồi lọc tức thì mỗi khi đổi tiêu chí. Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
// Trang có <html data-market="fx"> (fx-scan.html) dùng chung bộ máy cho cặp tiền + vàng (VST.markets, nến VST.WorldSource):
// bỏ tiêu chí cần khối lượng / vùng giá vì tỷ giá ECB không có khối lượng và mỗi cặp một thang giá.
// Chứng khoán Việt Nam và Mỹ: bộ máy này chạy trong tab "Lọc mã" của trang Quant (quant.html, us-quant.html; trang
// scan.html / us-scan.html cũ chỉ còn chuyển hướng). Ở đó (IN_QUANT) không gắn thanh tài khoản và chỉ tải dữ liệu khi tab
// Lọc mã được mở lần đầu (sự kiện vst:quant-tab từ js/quant-page.js).
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.scan;
  const M = VST.markets;
  const MK = M ? M.current() : null;
  const uni = MK ? null : VST.universe;
  const sectors = uni ? uni.sectors : [];
  const scan = VST.scan;
  // Thị trường không có khối lượng (Forex & Vàng): bỏ tiêu chí cần khối lượng và Vùng giá (mỗi cặp một thang giá).
  const HAS_VOL = !MK || MK.hasVol;
  const LIVE_MIN_FRAC = (VST.config.daily && VST.config.daily.minSessionFrac) || 0.15; // sàn phần KL đã khớp đầu phiên
  const SKIP = MK ? (HAS_VOL ? ['price'] : ['price', 'liquidity', 'volSpike']) : [];
  const CRITS = scan.CRITERIA.filter((c) => SKIP.indexOf(c.id) < 0 && !(c.only === 'vn' && (MK || !VST.edge || (c.id === 'earn' && !VST.earnings) || (c.id === 'pe' && !VST.peRank))));
  const CRIT_OK = (id) => CRITS.some((c) => c.id === id);
  const PRESETS = scan.PRESETS.filter((p) => !(MK && !HAS_VOL && p.filters.volSpike) && !(p.only === 'vn' && (MK || !VST.edge))).map(function (p) {
    const f = {};
    Object.keys(p.filters).forEach(function (k) { if (CRIT_OK(k)) f[k] = p.filters[k]; });
    return Object.assign({}, p, { filters: f });
  });
  const SEEN_KEY = MK ? 'vst.scan.' + MK.id + '.seen.v1' : 'vst.scan.seen.v1';
  const SAVED_KEY = MK ? 'vst.scan.' + MK.id + '.saved.v1' : scan.saved.KEY;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = MK ? 'vst.scan.' + MK.id + '.v1' : 'vst.scan.v1';
  const CACHE_KEY = MK ? 'vst.scan.' + MK.id + '.cache.v1' : 'vst.scan.cache.v3';
  const SYMBOL_RE = /^[A-Z0-9]{2,12}$/;
  const IN_QUANT = /quant$/.test(document.documentElement.dataset.page || '');

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = MK ? new VST.WorldSource(VST.config.globalAssets || []) : new VST.VndirectSource({ batchSize: cfg.batchSize });
  const LOAD_TF = { label: 'Ngày', resolution: 'D', days: cfg.days, quick: !MK };

  const MK_UNI = MK ? MK.universes.map((u) => M.universe(MK, u.id)) : [];
  const universe = MK ? Array.from(new Set([].concat.apply([], MK_UNI.map((u) => u.symbols)))) : uni.all;
  const IN_UNI = new Set(universe);
  const EXCHANGES = VST.exchanges ? VST.exchanges.list() : [['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']];
  const EX_LABEL = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  // Phạm vi lọc: '' = tất cả, 'ex:<sàn>' hoặc id ngành. Thị trường khác: các nhóm của VST.markets.
  const SCOPES = MK
    ? [{ id: '', label: (MK_UNI.find((u) => u.symbols.length === universe.length) || { label: 'Mọi mã' }).label, test: () => true }].concat(MK_UNI.filter((u) => u.symbols.length < universe.length).map(function (u) {
      const set = new Set(u.symbols);
      return { id: u.id, label: u.label, count: u.symbols.length, test: (r) => set.has(r.symbol) };
    }))
    : [{ id: '', label: 'Toàn thị trường', test: () => true }]
      .concat(EXCHANGES.map((e) => ({ id: 'ex:' + e[0], label: 'Sàn ' + e[1], count: uni.count[e[0]], test: (r) => r.exchange === e[0] })))
      .concat(sectors.map((s) => ({ id: s.id, label: s.name, count: s.symbols.length, test: (r) => r.sector === s.name })));

  // VN: lọc trong Danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật), đọc lại mỗi lần lọc vì trang khác có thể vừa sửa.
  const watchSyms = () => (VST.watchStore ? VST.watchStore.list() : []);
  let watchSet = new Set();
  const WATCH_SCOPE = MK ? null : { id: 'watch', label: '★ Danh mục theo dõi', test: (r) => watchSet.has(r.symbol) };
  // VN: lọc trong các mã đang nắm theo Nhật ký lệnh của máy này (js/journal-holds.js), ví dụ tìm mã đang nắm có tín hiệu xấu.
  const JH = MK ? null : VST.journalHolds;
  const heldSyms = () => (JH ? Object.keys(JH.get() || {}) : []);
  let heldSet = new Set();
  const HELD_SCOPE = JH ? { id: 'held', label: '● Mã đang nắm (Nhật ký lệnh)', test: (r) => heldSet.has(r.symbol) } : null;
  // Chọn "watch" / "held": đọc danh sách một lần cho cả lượt lọc (không đọc lại bộ nhớ cho từng mã).
  const findScope = (id) => {
    if (WATCH_SCOPE && id === 'watch') { watchSet = new Set(watchSyms()); return WATCH_SCOPE; }
    if (HELD_SCOPE && id === 'held') { heldSet = new Set(heldSyms()); return HELD_SCOPE; }
    return SCOPES.find((s) => s.id === id);
  };

  const COLUMNS = (MK ? [
    { key: 'symbol', label: 'Mã', get: (r) => r.symbol, text: true },
    { key: 'name', label: 'Tên', get: (r) => r.name, text: true },
    { key: 'price', label: 'Giá', get: (r) => r.m.price, fmt: (v, r) => fmtNum(v, M.decimals(r.symbol, v)) },
  ] : [
    { key: 'symbol', label: 'Mã', get: (r) => r.symbol, text: true },
    { key: 'exchange', label: 'Sàn', get: (r) => EX_LABEL[r.exchange], text: true },
    { key: 'sector', label: 'Ngành', get: (r) => r.industry, text: true },
    { key: 'price', label: 'Giá', get: (r) => r.m.price, fmt: (v) => fmtNum(v, 2) },
  ].concat(VST.edge ? [{ key: 'edge', label: 'Điểm', get: (r) => r.m.edge, fmt: (v) => String(v) }] : []).concat(VST.earnings ? [{ key: 'earn', label: 'Lãi quý', get: (r) => (r.m.earnG == null ? null : r.m.earnG * 100), fmt: (v) => (v > 999 ? '>10 lần' : fmtPct(v)), color: true }] : []).concat(VST.peRank ? [{ key: 'pe', label: 'P/E', get: (r) => (r.m.pe > 0 ? r.m.pe : null), fmt: (v) => (v > 999 ? '>999' : fmtNum(v, 1)) }] : [])).concat([
    { key: 'chg1', label: '% ngày', get: (r) => r.m.chg1, fmt: fmtPct, color: true },
    { key: 'chg20', label: '% 20 phiên', get: (r) => r.m.chg[20], fmt: fmtPct, color: true },
    { key: 'rsi', label: 'RSI', get: (r) => r.m.rsi, fmt: (v) => fmtNum(v, 1) },
    { key: 'volRatio', label: 'KL/TB20', get: (r) => r.m.volRatio, fmt: (v) => fmtNum(v, 2) + '×', vol: true },
    { key: 'value20', label: MK ? 'GTGD TB20 (triệu USD)' : 'GTGD TB20 (tỷ)', get: (r) => r.m.value20, fmt: (v) => fmtNum(v, 1), vol: true },
    { key: 'fromHigh52', label: 'Cách đỉnh 52T', get: (r) => r.m.fromHigh52, fmt: fmtPct },
  ]).filter((c) => HAS_VOL || !c.vol);
  const TEXT_COLS = ['symbol', 'sector', 'exchange', 'name'];
  const PASSED_COL = { key: 'passed', label: 'Đạt', get: (r) => r.passed };

  const prefs = loadPrefs();
  const state = {
    on: prefs.on && typeof prefs.on === 'object' ? prefs.on : (HAS_VOL ? { liquidity: true, aboveMa: true, rsi: true } : { aboveMa: true, rsi: true }),
    params: {},
    universe: findScope(prefs.universe) ? prefs.universe : '',
    miss: [0, 1, 2].indexOf(prefs.miss) >= 0 ? prefs.miss : 0,
    sort: prefs.sort && COLUMNS.some((c) => c.key === prefs.sort.key) ? prefs.sort : { key: HAS_VOL ? 'value20' : 'chg20', dir: -1 },
    rows: null,       // [{ symbol, exchange, sector, industry, m }]
    failed: [],
    loadToken: 0,
  };
  CRITS.forEach(function (c) {
    state.params[c.id] = scan.normalize(c.id, prefs.params && prefs.params[c.id]);
  });
  Object.keys(state.on).forEach(function (id) { if (!CRIT_OK(id)) delete state.on[id]; });

  let FM = null;
  if (VST.scanFormula) FM = VST.scanFormula.mount({ el: $('scan-criteria'), vn: !MK, vol: HAS_VOL, code: prefs.code, on: !!prefs.codeOn, changed: changed,
    minValue: MK ? (HAS_VOL ? 2e6 * VST.backtest.PRICE_UNIT : 0) : 2e9, cost: MK ? 0.002 : 0.004, basket: MK ? (HAS_VOL ? 'mã có giá trị giao dịch trung bình 20 phiên từ 2 triệu USD, phí hai chiều 0,2%' : 'phí hai chiều 0,2%') : 'mã có giá trị giao dịch trung bình 20 phiên từ 2 tỷ đồng, phí và thuế hai chiều 0,4%',
    data: fmData, toQuant: IN_QUANT ? function (code) { document.dispatchEvent(new CustomEvent('vst:quant-formula', { detail: { code: code } })); } : null });

  if (!IN_QUANT) VST.auth.mountUserBar($('user-bar'), ctx.profile, MK ? MK.id + '-scan' : 'scan');
  buildControls();
  render();
  let started = false;
  const start = function () { if (started) return; started = true; if (!restoreCache()) load(); };
  if (IN_QUANT) {
    document.addEventListener('vst:quant-tab', function (e) { if (e.detail && e.detail.tab === 'scan') start(); });
    const pane = document.querySelector('[data-pane="scan"]');
    if (pane && !pane.hidden) start();
  } else {
    start();
  }

  // ---------- Điều khiển ----------

  function buildControls() {
    $('scan-presets').innerHTML = PRESETS.map((p) =>
      '<button type="button" class="chip" data-preset="' + p.id + '"' + (factOf('p:' + p.id) ? ' title="' + esc(factOf('p:' + p.id).text) + '"' : '') + '>' + esc(p.label) + '</button>').join('');
    $('scan-presets').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-preset]');
      if (b) applyPreset(b.dataset.preset);
    });

    renderSaved();
    $('scan-saved').addEventListener('click', function (e) {
      const del = e.target.closest('button[data-sdel]');
      const list = readSaved();
      if (del) {
        const x = list[+del.dataset.sdel];
        if (x && window.confirm('Xóa bộ lọc "' + x.name + '"?')) { writeSaved(scan.saved.remove(list, x.name)); renderSaved(''); }
        return;
      }
      const b = e.target.closest('button[data-saved]');
      const x = b && list[+b.dataset.saved];
      if (x) { if (FM) FM.set(x.code || FM.code(), !!x.code); applyFilters(x.filters); renderSaved('Đã áp dụng "' + x.name + '".'); }
    });
    $('scan-save').addEventListener('submit', function (e) {
      e.preventDefault();
      const r = scan.saved.save(readSaved(), $('scan-save-name').value, state.on, state.params, FM && FM.on() ? FM.code() : '');
      if (r.error) { renderSaved(r.error); return; }
      writeSaved(r.list);
      $('scan-save-name').value = '';
      renderSaved('Đã lưu "' + r.list[0].name + '".');
    });

    const opt = (s) => '<option value="' + esc(s.id) + '">' + esc(s.label) + ' (' + (s.count || universe.length) + ' mã)</option>';
    function watchOpt() {
      if (!WATCH_SCOPE) return '';
      const n = watchSyms().filter((x) => uni.info[x]).length;
      return '<option value="watch">' + esc(WATCH_SCOPE.label) + ' (' + n + ' mã)</option>';
    }
    function heldOpt() {
      if (!HELD_SCOPE) return '';
      const n = heldSyms().filter((x) => uni.info[x]).length;
      return n || state.universe === 'held' ? '<option value="held">' + esc(HELD_SCOPE.label) + ' (' + n + ' mã)</option>' : '';
    }
    $('scan-universe').innerHTML = MK ? SCOPES.map(opt).join('') : opt(SCOPES[0]) + watchOpt() + heldOpt() +
      '<optgroup label="Theo sàn">' + SCOPES.filter((s) => s.id.indexOf('ex:') === 0).map(opt).join('') + '</optgroup>' +
      '<optgroup label="Theo ngành">' + SCOPES.slice(1 + EXCHANGES.length).map(opt).join('') + '</optgroup>';
    $('scan-universe').value = state.universe;
    $('scan-universe').addEventListener('change', function () { state.universe = this.value; changed(); });
    if (HELD_SCOPE) JH.onChange(function () {
      const o = $('scan-universe').querySelector('option[value="held"]'), html = heldOpt();
      if (o) { if (html) o.outerHTML = html; else o.remove(); }
      else if (html) { const w = $('scan-universe').querySelector('option[value="watch"]'); if (w) w.insertAdjacentHTML('afterend', html); }
      $('scan-universe').value = state.universe;
      if (state.universe === 'held') changed();
    });
    if (WATCH_SCOPE) window.addEventListener('storage', function (e) {
      if (!VST.watchStore || e.key !== VST.watchStore.KEY) return;
      const o = $('scan-universe').querySelector('option[value="watch"]');
      if (o) o.outerHTML = watchOpt();
      $('scan-universe').value = state.universe;
      if (state.universe === 'watch') changed();
    });

    buildCriteria();
    const box = $('scan-criteria');
    box.addEventListener('change', onCriteriaInput);
    box.addEventListener('input', onCriteriaInput);

    $('scan-miss').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      state.miss = Number(b.dataset.v);
      changed();
    });

    $('scan-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const key = th.dataset.sort;
      const textCol = TEXT_COLS.indexOf(key) >= 0;
      state.sort = state.sort.key === key ? { key: key, dir: -state.sort.dir } : { key: key, dir: textCol ? 1 : -1 };
      changed();
    });
    $('scan-list').addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      const tr = e.target.closest('tr[data-symbol]');
      if (tr) VST.nav.open(chartUrl(tr.dataset.symbol));
    });

    $('scan-reset').addEventListener('click', function () { state.on = {}; if (FM) FM.set(FM.code(), false); syncCriteria(); changed(); });
    $('scan-reload').addEventListener('click', load);
    $('scan-export').addEventListener('click', exportCsv);
    $('scan-watch').addEventListener('click', addToWatchlist);
    if (!IN_QUANT) $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
  }

  function buildCriteria() {
    $('scan-criteria').innerHTML = CRITS.map(function (c) {
      const fields = c.params.map(function (p) {
        const id = 'sc-' + c.id + '-' + p.key;
        const ctrl = p.type === 'select'
          ? '<select id="' + id + '" class="input" data-crit="' + c.id + '" data-key="' + p.key + '">' +
              p.options.map((o) => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('') + '</select>'
          : '<input id="' + id + '" class="input" type="number" inputmode="decimal" step="' + p.step + '" data-crit="' + c.id +
              '" data-key="' + p.key + '" placeholder="Không đặt" title="Để trống là không giới hạn">';
        const showIf = p.showIf ? ' data-show-if="' + esc(JSON.stringify(p.showIf)) + '"' : '';
        return '<label class="form-field"' + showIf + '><span>' + esc(p.label) + '</span>' + ctrl + '</label>';
      }).join('');
      return '<div class="scan-crit" data-id="' + c.id + '">' +
        '<label class="scan-crit-head"><input type="checkbox" data-on="' + c.id + '">' +
          '<span class="scan-crit-name">' + esc(c.label) + '</span><span class="scan-count" data-count="' + c.id + '"></span></label>' +
        '<div class="scan-crit-body"><p class="form-hint">' + esc(hintOf(c)) + factHtml(c.id) + '</p><div class="scan-params">' + fields + '</div></div>' +
      '</div>';
    }).join('');
    syncCriteria();
  }

  // Kết quả đo trên giá thật (scan.fact, chỉ chứng khoán Việt Nam).
  function factOf(key) { return MK || !scan.fact ? null : scan.fact(key); }
  function factHtml(key) { const f = factOf(key); return f ? '<br><span class="' + f.cls + '">' + esc(f.text) + '</span>' : ''; }

  // Thị trường khác: đổi đơn vị trong lời giải thích (GTGD theo triệu USD, cổ phiếu → mã).
  function hintOf(c) {
    if (!MK) return c.hint;
    return String(c.hint || '').replace(/tỷ đồng/g, 'triệu USD').replace(/cổ phiếu/g, 'mã');
  }

  // Đưa trạng thái (bật/tắt, tham số) lên các ô nhập.
  function syncCriteria() {
    CRITS.forEach(function (c) {
      const card = $('scan-criteria').querySelector('.scan-crit[data-id="' + c.id + '"]');
      card.querySelector('[data-on]').checked = !!state.on[c.id];
      card.classList.toggle('on', !!state.on[c.id]);
      c.params.forEach(function (p) {
        const el = $('sc-' + c.id + '-' + p.key);
        const v = state.params[c.id][p.key];
        el.value = v == null ? '' : String(v);
      });
      updateShowIf(card, c.id);
    });
  }

  function updateShowIf(card, id) {
    card.querySelectorAll('[data-show-if]').forEach(function (f) {
      const cond = JSON.parse(f.dataset.showIf);
      f.hidden = Object.keys(cond).some((k) => String(state.params[id][k]) !== String(cond[k]));
    });
  }

  function onCriteriaInput(e) {
    const t = e.target;
    if (t.dataset.on) {
      if (e.type !== 'change') return;
      state.on[t.dataset.on] = t.checked;
      t.closest('.scan-crit').classList.toggle('on', t.checked);
    } else if (t.dataset.crit) {
      const id = t.dataset.crit;
      const raw = Object.assign({}, state.params[id]);
      raw[t.dataset.key] = t.value;
      state.params[id] = scan.normalize(id, raw);
      updateShowIf(t.closest('.scan-crit'), id);
    } else {
      return;
    }
    changed();
  }

  function applyPreset(id) {
    const ps = PRESETS.find((p) => p.id === id);
    if (!ps) return;
    if (FM) FM.set(FM.code(), false);
    applyFilters(ps.filters);
    const f = $('scan-fact'); if (f) { f.innerHTML = factOf('p:' + id) ? '<b>' + esc(ps.label) + ':</b> <span class="' + factOf('p:' + id).cls + '">' + esc(factOf('p:' + id).text) + '</span>' : ''; f.hidden = !f.innerHTML; }
  }

  function applyFilters(filters) {
    state.on = {};
    Object.keys(filters).forEach(function (cid) {
      if (!CRIT_OK(cid)) return;
      state.on[cid] = true;
      state.params[cid] = scan.normalize(cid, Object.assign(scan.defaults(cid), filters[cid]));
    });
    syncCriteria();
    changed();
  }

  function readSaved() {
    try { return scan.saved.clean(JSON.parse(localStorage.getItem(SAVED_KEY))); } catch (e) { return []; }
  }

  function writeSaved(list) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
  }

  function renderSaved(msg) {
    const list = readSaved();
    // Số mã đạt từng bộ lọc đã lưu (đủ mọi tiêu chí, trong phạm vi đang chọn), khi đã có dữ liệu.
    const pool = state.rows ? state.rows.filter((findScope(state.universe) || SCOPES[0]).test) : null;
    const cnt = (x) => { if (!pool || x.code) return ''; const f = {}; Object.keys(x.filters).forEach((id) => { if (CRIT_OK(id)) f[id] = x.filters[id]; }); return Object.keys(f).length ? ' <span class="count">' + scan.run(pool, f, 0).length + '</span>' : ''; };
    $('scan-saved').innerHTML = list.length ? list.map((x, i) =>
      '<span class="scan-saved-chip"><button type="button" class="chip" data-saved="' + i + '" title="' +
        esc(Object.keys(x.filters).filter(CRIT_OK).map((id) => scan.criterion(id).label).concat(x.code ? ['Công thức tự viết'] : []).join(', ')) + (pool ? ' · số mã đạt trong phạm vi đang chọn' : '') + '">' + esc(x.name) + cnt(x) + '</button>' +
      '<button type="button" class="scan-saved-del" data-sdel="' + i + '" aria-label="Xóa bộ lọc ' + esc(x.name) + '">×</button></span>').join('')
      : '<span class="dim small">Chưa có. Bật các tiêu chí rồi đặt tên để lưu.</span>';
    if (msg != null) $('scan-save-msg').textContent = msg;
  }

  function changed() {
    savePrefs();
    render();
  }

  // ---------- Dữ liệu ----------

  async function load() {
    const token = ++state.loadToken;
    $('scan-reload').disabled = true;
    progress(0, universe.length);
    $('scan-loading').hidden = false;
    const earn = !MK && VST.earnings ? VST.earnings.ready(20000) : null; // lợi nhuận quý, tải song song với giá
    try {
      const res = await source.getHistoryBatch(universe, LOAD_TF, function (done, total) {
        if (token === state.loadToken) progress(done, total);
      });
      if (token !== state.loadToken) return;
      const rows = [], failed = [], live = {};
      // Chứng khoán VN, phiên đang diễn ra: KL đột biến so theo KL ước tính cả phiên (đường KL trong ngày, VST.daily).
      const now = Math.floor(Date.now() / 1000);
      const volOpts = function (bars, sym) {
        if (MK || !VST.daily || !VST.daily.projectToday) return null;
        const p = VST.daily.projectToday(bars, now, LIVE_MIN_FRAC);
        if (sym) live[sym] = p.bars;
        return p.live && p.frac < 1 ? { volFrac: Math.max(p.frac, LIVE_MIN_FRAC) } : null;
      };
      universe.forEach(function (sym) {
        const m = res[sym] && res[sym].bars ? scan.metrics(res[sym].bars, volOpts(res[sym].bars, sym)) : null;
        if (m && MK) rows.push({ symbol: sym, name: M.label(sym), m: m });
        else if (m) { const info = uni.info[sym]; rows.push({ symbol: sym, exchange: info.exchange, sector: info.sector, industry: info.industry, m: m }); }
        else failed.push(sym);
      });
      if (earn) { await Promise.race([earn, new Promise((ok) => setTimeout(ok, 3000))]); if (token !== state.loadToken) return; rows.forEach((r) => { const x = VST.earnings.info(r.symbol); r.m.earn = x ? x.kind : null; r.m.earnG = x && x.kind !== 'loss' ? x.g : null; const v = VST.peRank ? VST.peRank.info(r.symbol) : null; r.m.pe = v ? v.pe : null; r.m.pePos = v ? v.pos : null; r.m.edgeNext = VST.earnings.rank(r.symbol) >= 2; }); }
      if (!MK && VST.edge) markEdge(rows, live); // sau lợi nhuận quý và P/E vì điểm mua 'cheap' cần hai số này
      state.rows = rows;
      state.failed = failed;
      if (FM) { state.bars = {}; rows.forEach((r) => { state.bars[r.symbol] = live[r.symbol] || res[r.symbol].bars; }); state.index = null; }
      if (!rows.length) {
        const err = (res[universe[0]] || {}).error;
        showNotice('Không tải được dữ liệu các mã. ' + messageOf(err));
      } else {
        if (failed.length > universe.length * 0.1) showNotice('Không tải được hoặc thiếu dữ liệu ' + failed.length + ' mã (đã bỏ qua' +
          (failed.length > 3 && !MK ? ', thường là mã mới niêm yết hoặc tạm ngừng giao dịch' : '') + '): ' +
          failed.slice(0, 40).join(', ') + (failed.length > 40 ? ', …' : '.'));
        else $('notice').hidden = true;
        saveCache();
      }
      render();
    } catch (err) {
      if (token !== state.loadToken) return;
      showNotice(messageOf(err));
    } finally {
      if (token === state.loadToken) {
        $('scan-loading').hidden = true;
        $('scan-reload').disabled = false;
      }
    }
  }

  function progress(done, total) {
    $('scan-progress-text').textContent = 'Đang tải dữ liệu ' + done + '/' + total + ' mã…';
    $('scan-progress-bar').style.width = (total ? (100 * done) / total : 0) + '%';
  }

  // Điểm "mạnh mà êm" và loại điểm mua của mọi mã đủ thanh khoản (VST.edge, cùng luật với tab Hôm nay); mã còn lại không có điểm.
  function markEdge(rows, bars) {
    const syms = rows.map((r) => r.symbol).filter((s) => bars[s]), E = VST.edge, data = { symbols: syms, bars: bars };
    const pn = E.panel(data, (s) => uni.info[s].sector, { sessions: 3 });
    if (!pn.days.length) return;
    const at = E.latest(pn, data);
    rows.forEach((r) => { const x = at.get(r.symbol); r.m.edge = x ? x.score : null; r.m.edgeKind = x ? x.kind : null; r.m.edgeLate = !!x && E.later(x); });
  }

  // Kết quả tính được giữ trong sessionStorage vài phút: quay lại trang không phải tải lại ~1500 mã.
  function restoreCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (!c || !Array.isArray(c.rows) || Date.now() - c.at > cfg.cacheMinutes * 60000) return false;
      state.rows = c.rows.filter((r) => MK ? IN_UNI.has(r.symbol) && r.name : uni.info[r.symbol] && r.exchange);
      if (!MK) state.rows.forEach((r) => { r.exchange = uni.info[r.symbol].exchange; });
      state.failed = c.failed || [];
      state.cachedAt = c.at;
      $('scan-loading').hidden = true;
      render();
      return state.rows.length > 0;
    } catch (e) {
      return false;
    }
  }

  function saveCache() {
    state.cachedAt = Date.now();
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: state.cachedAt, rows: state.rows, failed: state.failed }));
    } catch (e) { /* bỏ qua: bị chặn lưu trữ */ }
  }

  // ---------- Hiển thị ----------

  // Nến (và VN-Index khi công thức cần) để đo công thức; chưa có thì tải.
  async function fmData(needIndex) {
    if (!state.bars) await load();
    if (!state.bars || !Object.keys(state.bars).length) throw new Error('Chưa tải được dữ liệu giá. Bấm Tải lại dữ liệu rồi thử lại.');
    if (needIndex && !(state.index && state.index.length)) {
      const s = VST.config.backtest.indexSymbol, r = await source.getHistoryBatch([s], LOAD_TF);
      state.index = (r[s] && r[s].bars) || [];
      if (!state.index.length) throw new Error('Không tải được VN-Index. Thử lại sau ít phút.');
    }
    return { bars: state.bars, index: state.index };
  }

  // Công thức tự viết (js/scan-formula.js): cần nến trong bộ nhớ, bản lưu tạm trong phiên không có nên lúc đó phải tải lại.
  function formulaRows(pool) {
    if (!FM || !FM.on()) { if (FM) FM.count(''); return pool; }
    if (!state.bars) { FM.count('đang tải…'); if (!$('scan-reload').disabled) load(); return pool; }
    if (FM.needsIndex() && !state.index) {
      FM.count('đang tải VN-Index…');
      if (!state.indexBusy) { state.indexBusy = true; const s = VST.config.backtest.indexSymbol; source.getHistoryBatch([s], LOAD_TF).then(function (r) { state.index = (r[s] && r[s].bars) || []; }, function () { state.index = []; }).then(function () { state.indexBusy = false; if (!state.index.length) showNotice('Không tải được VN-Index nên công thức có vnindex chưa ra mã nào. Bấm Tải lại dữ liệu để thử lại.'); render(); }); }
      return [];
    }
    const x = FM.result(state.bars, state.index);
    const out = pool.filter((r) => x.ok[r.symbol]).map((r) => Object.assign({}, r, { fx: x.vals[r.symbol] }));
    FM.count(out.length + ' mã');
    return out;
  }

  function activeFilters() {
    const f = {};
    CRITS.forEach(function (c) { if (state.on[c.id]) f[c.id] = state.params[c.id]; });
    return f;
  }

  function render() {
    $('scan-miss').querySelectorAll('button').forEach(function (b) {
      const on = Number(b.dataset.v) === state.miss;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    const filters = activeFilters();
    const nActive = Object.keys(filters).length;
    const own = FM && FM.on() ? COLUMNS.slice(0, MK ? 3 : 4).concat(FM.cols(fmtNum), COLUMNS.slice(MK ? 3 : 4)) : COLUMNS;
    const cols = state.miss > 0 && nActive ? own.concat([PASSED_COL]) : own;
    renderHead(cols);
    if (!state.rows) return;

    const scope = findScope(state.universe) || SCOPES[0];
    const pool = state.rows.filter(scope.test);
    const miss = Math.min(state.miss, Math.max(0, nActive - 1));
    const matches = scan.run(formulaRows(pool), filters, miss);

    // Số mã đạt riêng từng tiêu chí (trong phạm vi đang xem): giúp biết tiêu chí nào đang quá chặt.
    CRITS.forEach(function (c) {
      const n = scan.run(pool, { [c.id]: state.params[c.id] }).length;
      const el = $('scan-criteria').querySelector('[data-count="' + c.id + '"]');
      el.textContent = n + ' mã';
    });

    sortRows(matches, cols);
    state.lastMatches = matches;
    state.lastCols = cols;
    const ex = $('scan-export');
    if (ex) ex.disabled = !matches.length;
    const wb = $('scan-watch');
    if (wb) wb.disabled = !matches.length || !VST.watchlist;
    const nw = newSince(matches, filters, miss);
    renderSummary(matches.length, pool.length, nActive + (FM && FM.on() ? 1 : 0), miss, nw);
    if (readSaved().length) renderSaved();
    renderList(matches, cols, nActive, nw);
  }

  // Mã mới lọt vào kết quả so với lần chạy cùng bộ lọc ở phiên trước (scan.seen, localStorage SEEN_KEY). Kết quả quá 300 mã thì bỏ qua
  // (lọc quá rộng, "mã mới" không còn ý nghĩa). → { set, day } | null.
  function newSince(matches, filters, miss) {
    const code = FM && FM.on() ? FM.code() : '';
    if (code && (!state.bars || state.indexBusy)) return null;
    if (!scan.seen || !(Object.keys(filters).length || code) || !state.rows.length || matches.length > scan.SEEN_ROWS) return null;
    const last = state.rows.reduce((t, r) => Math.max(t, r.m.time), 0), day = Math.floor((last + 7 * 3600) / 86400);
    const sig = JSON.stringify([state.universe || '', miss, Object.keys(filters).sort().map((k) => [k, filters[k]])].concat(code ? [code] : []));
    let st = null; try { st = JSON.parse(localStorage.getItem(SEEN_KEY)); } catch (e) { st = null; }
    const r = scan.seen(st, sig, day, matches.map((x) => x.symbol), Date.now());
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(r.store)); } catch (e) { /* bỏ qua */ }
    if (!r.prev) return null;
    const had = new Set(r.prev), set = new Set(matches.filter((x) => !had.has(x.symbol)).map((x) => x.symbol));
    return { set: set, day: r.prevDay, runs: r.runs || {} };
  }

  function renderHead(cols) {
    $('scan-head').innerHTML = '<tr>' + cols.map(function (c) {
      const on = state.sort.key === c.key;
      const arrow = on ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '';
      return '<th class="' + (c.text ? '' : 'num') + (c.key === 'sector' || c.key === 'exchange' || c.key === 'name' ? ' scan-sector' : '') + (on ? ' sorted' : '') + '" data-sort="' + c.key + '" aria-sort="' +
        (on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button">' + esc(c.label) + arrow + '</button></th>';
    }).join('') + '</tr>';
  }

  function sortRows(rows, cols) {
    const col = cols.find((c) => c.key === state.sort.key) || COLUMNS.find((c) => c.key === (HAS_VOL ? 'value20' : 'chg20'));
    const dir = col.key === state.sort.key ? state.sort.dir : -1;
    rows.sort(function (a, b) {
      if (state.miss > 0 && col.key !== 'passed' && a.passed !== b.passed) return b.passed - a.passed;
      const x = col.get(a), y = col.get(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
      if (col.text) return dir * String(x).localeCompare(String(y), 'vi');
      return dir * (x - y);
    });
  }

  function renderSummary(nMatch, nPool, nActive, miss, nw) {
    const last = state.rows.reduce((t, r) => Math.max(t, r.m.time), 0);
    const parts = [
      '<b>' + nMatch + '</b>/' + nPool + ' mã đạt',
      nActive ? nActive + ' tiêu chí' + (miss ? ' (cho thiếu ' + miss + ')' : '') : 'chưa bật tiêu chí nào',
      last ? 'dữ liệu đến ' + fmtDate(last) : '',
      nw ? (nw.set.size ? '<span title="So với lần lọc cùng tiêu chí ở phiên ' + fmtDate(nw.day * 86400 - 7 * 3600) + ' (trên thiết bị này)">' + nw.set.size + ' mã mới so với phiên trước</span>' : 'không có mã mới so với phiên trước') : '',
      state.rows.some((r) => r.m.volEst) ? 'KL/TB20 phiên đang chạy theo KL ước tính cả phiên' : '',
      state.cachedAt ? 'tải lúc ' + fmtClock(state.cachedAt) : '',
      state.failed && state.failed.length ? '<span title="Mã mới niêm yết, tạm ngừng giao dịch hoặc thiếu dữ liệu: ' + esc(state.failed.slice(0, 60).join(', ') + (state.failed.length > 60 ? '…' : '')) + '">bỏ qua ' + state.failed.length + ' mã không có giá</span>' : '',
    ];
    $('scan-summary').innerHTML = parts.filter(Boolean).join(' · ');
  }

  // Xuất kết quả đang hiện ra file CSV (mở bằng Excel / Google Sheets).
  function exportCsv() {
    const rows = state.lastMatches || [];
    if (!rows.length) { showNotice('Chưa có mã nào trong kết quả để xuất.'); return; }
    const cols = state.lastCols || COLUMNS;
    const header = cols.map((c) => c.label);
    const body = rows.map((r) => cols.map(function (c) {
      if (c.key === 'passed') return r.passed;
      if (c.key === 'sector') return r.industry;
      return c.get(r);
    }));
    const blob = new Blob([scan.toCsv(header, body)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (MK ? 'loc-' + MK.id : 'loc-ma') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // Thêm tối đa WATCH_ADD mã đầu của kết quả vào Danh mục theo dõi (localStorage vst.board.v1, chung với Đồ thị kỹ thuật).
  const WATCH_ADD = 20;
  function addToWatchlist() {
    const W = VST.watchlist;
    const rows = state.lastMatches || [];
    if (!W || !rows.length) { showNotice('Chưa có mã nào trong kết quả để thêm.'); return; }
    let saved = null;
    try { const v = JSON.parse(localStorage.getItem(W.KEY)); saved = v && Array.isArray(v.list) ? v.list : null; } catch (e) { saved = null; }
    const cur = W.clean(saved, VST.config.boardSymbols || []);
    // addMany giữ thứ tự kết quả: mã đứng đầu kết quả nằm trên cùng danh mục.
    const pick = rows.slice(0, WATCH_ADD).map((r) => r.symbol);
    const r = W.addMany(cur, pick);
    if (r.added.length) {
      try { localStorage.setItem(W.KEY, JSON.stringify({ list: r.list })); } catch (e) { showNotice('Không lưu được danh mục (bộ nhớ trình duyệt đầy).'); return; }
    }
    const parts = [];
    if (r.added.length) parts.push('Đã thêm ' + r.added.length + ' mã vào Danh mục theo dõi: ' + r.added.join(', ') + '.');
    if (r.skipped) parts.push(r.skipped + ' mã đã có sẵn.');
    if (r.full) parts.push(r.full + ' mã chưa thêm được vì danh mục tối đa ' + W.MAX + ' mã.');
    if (!r.added.length && !r.skipped && !r.full) parts.push('Không có mã hợp lệ để thêm.');
    if (rows.length > WATCH_ADD) parts.push('Chỉ lấy ' + WATCH_ADD + ' mã đầu của kết quả.');
    showNotice(parts.join(' '));
  }

  function renderList(rows, cols, nActive, nw) {
    if (!rows.length) {
      $('scan-list').innerHTML = '<tr><td colspan="' + cols.length + '" class="dim center scan-empty">' +
        'Không có mã nào thỏa các tiêu chí. Thử nới lỏng điều kiện hoặc chọn "Thiếu tối đa 1".</td></tr>';
      return;
    }
    $('scan-list').innerHTML = rows.map(function (r) {
      return '<tr data-symbol="' + esc(r.symbol) + '">' + cols.map(function (c) {
        if (c.key === 'symbol') {
          return '<td class="sym"><a href="' + chartUrl(r.symbol) + '" title="Xem biểu đồ ' + esc(MK ? M.display(r.symbol) : r.symbol) + '">' + esc(MK ? M.display(r.symbol) : r.symbol) + '</a>' +
            (nw && nw.set.has(r.symbol) ? '<span class="rrg-new" title="Mới lọt vào kết quả so với lần lọc cùng tiêu chí ở phiên trước">mới</span>'
              : nw && nw.runs[r.symbol] >= 2 ? '<span class="rrg-new scan-runs" title="Có trong kết quả ' + nw.runs[r.symbol] + ' lần lọc cùng tiêu chí liền nhau (mỗi phiên tính một lần, các phiên có chạy trên thiết bị này)">' + nw.runs[r.symbol] + ' phiên</span>' : '') + '</td>';
        }
        if (c.key === 'edge') { const k = r.m.edgeKind && VST.edge.KINDS[r.m.edgeKind]; return '<td class="num' + (r.m.edge >= 80 ? ' up' : r.m.edge < 20 && r.m.edge != null ? ' down' : '') + '" title="' + (r.m.edge == null ? 'Dưới 5 tỷ đồng mỗi phiên hoặc chưa đủ 121 phiên nên không chấm' : k ? esc(k.label) : 'So với mọi mã từ 5 tỷ đồng mỗi phiên') + '">' + (r.m.edge == null ? '-' : r.m.edge + (VST.edge.isBuy(r.m.edgeKind) ? (r.m.edgeLate ? ' <span class="dim" title="Có điểm mua nhưng thuộc nhóm nên để sau, cùng cách chia với tab Hôm nay">để sau</span>' : ' <span class="rrg-new">mua</span>') : '')) + '</td>'; }
        if (c.key === 'earn') { const x = r.m.earn, t = VST.earnings.text(r.symbol); return '<td class="num ' + (x === 'acc' || x === 'up' || x === 'turn' ? 'up' : x ? 'down' : 'dim') + '" title="' + esc(t || 'Chưa có số lợi nhuận quý để so') + '">' + (x === 'loss' ? 'Lỗ' : x === 'turn' ? 'Có lãi lại' : c.get(r) == null ? '–' : esc(c.fmt(c.get(r)))) + '</td>'; }
        if (c.key === 'pe') { const t = VST.peRank.text(r.symbol); return '<td class="num' + (r.m.pePos == null ? ' dim' : r.m.pePos < 0.2 ? ' up' : r.m.pePos >= 0.8 ? ' down' : '') + '" title="' + esc(t || 'Chưa có P/E') + '">' + (r.m.pe == null ? '–' : r.m.pe <= 0 ? 'Lỗ' : esc(c.fmt(r.m.pe))) + '</td>'; }
        if (c.key === 'sector') return '<td class="dim scan-sector" title="' + esc(r.sector) + '">' + esc(r.industry) + '</td>';
        if (c.key === 'exchange') return '<td class="dim scan-sector">' + esc(EX_LABEL[r.exchange]) + '</td>';
        if (c.key === 'name') return '<td class="dim scan-sector">' + esc(r.name) + '</td>';
        if (c.key === 'passed') {
          const names = r.failed.map((id) => scan.criterion(id).label).join(', ');
          return '<td class="num' + (r.failed.length ? ' ref' : ' up') + '"' + (names ? ' title="Chưa đạt: ' + esc(names) + '"' : '') + '>' +
            r.passed + '/' + nActive + '</td>';
        }
        const v = c.get(r);
        const cls = c.color && v != null ? (v > 0 ? ' up' : v < 0 ? ' down' : ' ref') : '';
        return '<td class="num' + cls + '">' + (v == null ? '–' : c.fmt(v, r)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
  }

  // ---------- Tiện ích ----------

  function chartUrl(sym) { return SYMBOL_RE.test(sym) ? 'dashboard.html?symbol=' + encodeURIComponent(sym) : 'dashboard.html'; }

  function fmtNum(v, d) { return v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fmtPct(v) { return ((v > 0 ? '+' : '') + fmtNum(v, 2)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function fmtDate(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  function fmtClock(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        on: state.on, params: state.params, universe: state.universe, miss: state.miss, sort: state.sort,
        code: FM ? FM.code() : undefined, codeOn: !!FM && FM.on(),
      }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
