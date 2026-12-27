// Trang Lọc coin (cr-scan.html, tab riêng của thị trường Coin): lọc top 100 coin theo vốn hóa, khối lượng, % thay đổi,
// chỉ báo kỹ thuật từ nến ngày Binance và funding hợp đồng vĩnh cửu. Hàm thuần ở js/crypto-scan.js (VST.cryptoScan),
// danh sách coin qua VST.CryptoSource, nến ngày qua VST.WorldSource (data.js). Chạy sau khi xác nhận đã đăng nhập.
// Từ 18/12/2026 bộ máy này chạy trong tab "Lọc coin" của Quant Crypto (cr-quant.html; cr-scan.html cũ chỉ còn chuyển hướng).
// Ở đó (IN_QUANT) không gắn thanh tài khoản, trạng thái ghi vào #crs-status của tab, chỉ tải dữ liệu khi tab được mở lần đầu
// (sự kiện vst:quant-tab từ js/quant-page.js).
VST.auth.guard().then(function (ctx) {
  const cr = VST.crypto;
  const cs = VST.cryptoScan;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const SCAN_KEY = 'vst.crypto.scan.v1';
  const SCAN_DAYS = 420;           // nến ngày cho MA200 + đỉnh 1 năm
  const MAX_ROWS = 100;
  const src = new VST.CryptoSource();
  const world = new VST.WorldSource(VST.config.globalAssets || []);
  const IN_QUANT = /quant$/.test(document.documentElement.dataset.page || '');
  const kl = {};                   // mã Đồ thị kỹ thuật → { at, bars, m } | { at, err }

  if (VST.helpTips) VST.helpTips.mount({
    'cr-scan-title': 'Lọc 100 coin lớn nhất theo vốn hóa, khối lượng, % thay đổi, chỉ báo kỹ thuật tính từ nến ngày (RSI, đường MA, vượt đỉnh, khối lượng đột biến, biến động) và funding của hợp đồng vĩnh cửu. Bấm một bộ lọc mẫu hoặc tích từng tiêu chí; coin phải đạt mọi tiêu chí đang bật.',
  });

  const state = {
    rows: [],
    scan: loadScan(),
    loading: null,
    results: [],
    fundAll: null,
    fundErr: '',
    fundBusy: false,
    marketsErr: '',
  };

  let FM = null;
  if (!IN_QUANT) VST.auth.mountUserBar($('user-bar'), ctx.profile, 'cr-scan');
  build();
  if (IN_QUANT) {
    let started = false;
    const start = function () { if (started) return; started = true; loadMarkets(); };
    document.addEventListener('vst:quant-tab', function (e) { if (e.detail && e.detail.tab === 'scan') start(); });
    const pane = document.querySelector('[data-pane="scan"]');
    if (pane && !pane.hidden) start();
  } else {
    loadMarkets();
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
  }

  function setStatus(kind, text) {
    if (IN_QUANT) {
      const el = $('crs-status');
      if (el) { el.className = 'sg-status ' + kind; el.textContent = text; }
      return;
    }
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function loadScan() {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(SCAN_KEY) || 'null') || {}; } catch (e) { /* bỏ qua */ }
    const keys = ['name', 'cap', 'chg24h', 'chg30', 'rsi', 'd50', 'vol30', 'volRatio', 'funding'];
    return {
      filters: o.filters && typeof o.filters === 'object' ? cs.clean(o.filters) : cs.preset('trend'),
      preset: typeof o.preset === 'string' ? o.preset : (o.filters ? '' : 'trend'),
      sortKey: keys.indexOf(o.sortKey) >= 0 ? o.sortKey : 'cap',
      sortDir: o.sortDir === 1 ? 1 : -1,
      code: typeof o.code === 'string' ? o.code : '', codeOn: !!o.codeOn, // công thức tự viết (js/scan-formula.js)
    };
  }
  function saveScan() {
    try { localStorage.setItem(SCAN_KEY, JSON.stringify(state.scan)); } catch (e) { /* bỏ qua */ }
  }

  async function loadMarkets(force) {
    setStatus('loading', 'Đang tải danh sách coin…');
    try {
      const r = await src.markets(force);
      state.rows = r.rows;
      state.marketsErr = '';
      setStatus('ok', 'Danh sách lúc ' + clock(r.at));
    } catch (e) {
      state.marketsErr = (e && e.message) || 'Không tải được danh sách coin.';
      setStatus('error', 'Lỗi tải danh sách coin');
      $('notice-text').textContent = 'Chưa tải được danh sách coin: ' + state.marketsErr;
      $('notice').hidden = false;
    }
    render();
  }

  function universe() {
    return state.rows.filter(function (r) { return !cr.isStable(r.symbol) && !cr.isWrapped(r.symbol) && cr.chartSymbol(r.symbol); });
  }

  async function loadKl(sym) {
    const c = kl[sym];
    if (c && c.bars && Date.now() - c.at < 1800000) return c.bars;
    const bars = await world.getHistory(sym, { resolution: 'D', days: SCAN_DAYS });
    kl[sym] = { at: Date.now(), bars: bars, m: null };
    return bars;
  }

  // Nến cho công thức: live = ngày đang chạy đã ước tính khối lượng cả ngày (VST.cryptoScan.fullDay), closed = chỉ các ngày đã chốt (để đo).
  // Giữ nguyên đối tượng khi chưa có coin nào tải thêm, để scan-formula.js không phải tính lại.
  let fmb = null;
  function fmBars() {
    const list = universe().map(function (r) { return cr.chartSymbol(r.symbol); }).filter(function (s) { return kl[s] && kl[s].bars; });
    const key = list.map(function (s) { return s + kl[s].at; }).join();
    if (!fmb || fmb.key !== key) {
      fmb = { key: key, live: {}, closed: {} };
      const today = Math.floor(Date.now() / 86400000) * 86400;
      list.forEach(function (s) { const b = kl[s].bars; fmb.live[s] = cs.fullDay(b, kl[s].at); fmb.closed[s] = b.length && b[b.length - 1].time >= today ? b.slice(0, -1) : b; });
    }
    return fmb;
  }

  function klMetrics(sym) {
    const c = kl[sym];
    if (!c || !c.bars) return null;
    if (!c.m) c.m = cs.metrics(c.bars);
    return c.m;
  }

  // Tải nến ngày mọi coin (6 lượt song song), vẽ lại dần.
  async function loadBars() {
    if (state.loading) return;
    const list = universe().map(function (r) { return cr.chartSymbol(r.symbol); }).filter(function (sym) {
      const c = kl[sym];
      return !c || Date.now() - c.at > 1800000;
    });
    if (!list.length) return;
    state.loading = { done: 0, total: list.length };
    let next = 0, since = 0;
    const worker = async function () {
      while (next < list.length) {
        const sym = list[next++];
        try { await loadKl(sym); } catch (e) { kl[sym] = { at: Date.now(), err: (e && e.message) || 'lỗi' }; }
        state.loading.done++;
        if (++since >= 10) { since = 0; render(); } else renderMsg();
      }
    };
    try {
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    } finally {
      state.loading = null;
      render();
    }
  }

  function loadFundAll() {
    if (state.fundBusy || state.fundAll || state.fundErr) return;
    state.fundBusy = true;
    src.funding(null).then(function (r) { state.fundAll = r.map; }).catch(function (e) {
      state.fundErr = (e && e.message) || 'Không đọc được funding.';
    }).then(function () { state.fundBusy = false; render(); });
  }

  function rows() {
    return universe().map(function (r) {
      const sym = cr.chartSymbol(r.symbol);
      const pair = cr.binancePair(r.symbol);
      const f = state.fundAll && pair && state.fundAll[pair];
      return Object.assign({}, r, { chart: sym, m: klMetrics(sym), funding: f && f.rate != null ? f.rate : null });
    });
  }

  function build() {
    $('crs-presets').innerHTML = cs.PRESETS.map(function (p) {
      return '<button type="button" data-preset="' + p.id + '" title="' + esc(p.desc) + '">' + esc(p.name) + '</button>';
    }).join('');
    $('crs-crit').innerHTML = cs.CRITERIA.map(function (c) {
      let input = '';
      if (c.kind === 'ma' || c.kind === 'mab') {
        input = '<select class="input crs-in" data-v="' + c.id + '" aria-label="' + esc(c.label) + '">' + c.options.map(function (o) {
          return '<option value="' + o + '">MA' + o + '</option>';
        }).join('') + '</select>';
      } else if (c.kind !== 'bool') {
        input = '<input class="input crs-in" type="number" inputmode="decimal" step="' + c.step + '" data-v="' + c.id + '" aria-label="' + esc(c.label) + '">';
      }
      return '<label class="crs-c"><input type="checkbox" data-c="' + c.id + '"><span class="crs-l">' + esc(c.label) + '</span>' + input +
        (c.unit ? '<span class="crs-u dim">' + esc(c.unit) + '</span>' : '') + '</label>';
    }).join('');
    if (VST.scanFormula) FM = VST.scanFormula.mount({
      el: document.querySelector('.crs-bar'), vn: false, vol: true, code: state.scan.code, on: state.scan.codeOn,
      minValue: 2e6 * VST.backtest.PRICE_UNIT, cost: 0.002, basket: 'coin có giá trị giao dịch trung bình 20 ngày từ 2 triệu USD trên Binance, trong 100 coin lớn nhất hiện nay (coin đã rớt khỏi nhóm không có mặt nên số đo đẹp hơn thực tế), phí hai chiều 0,2%',
      changed: function () { state.scan.code = FM.code(); state.scan.codeOn = FM.on(); saveScan(); render(); },
      data: async function () { await loadBars(); while (state.loading) await new Promise(function (ok) { setTimeout(ok, 300); }); return { bars: fmBars().closed, index: null }; },
      toQuant: IN_QUANT ? function (code) { document.dispatchEvent(new CustomEvent('vst:quant-formula', { detail: { code: code } })); } : null,
      watch: VST.coinWatch ? { key: VST.coinWatch.KEY, state: VST.coinWatch.state, set: VST.coinWatch.set, text: watchText } : null,
    });
    syncForm();

    $('crs-presets').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-preset]');
      if (!b) return;
      state.scan.filters = cs.preset(b.dataset.preset);
      state.scan.preset = b.dataset.preset;
      changed();
    });
    $('crs-crit').addEventListener('change', function (e) {
      const t = e.target;
      const id = t.dataset.c || t.dataset.v;
      if (!id) return;
      const c = cs.criterion(id);
      const box = $('crs-crit').querySelector('input[data-c="' + id + '"]');
      const inp = $('crs-crit').querySelector('[data-v="' + id + '"]');
      if (t.dataset.v && box) box.checked = true;
      if (box && box.checked) state.scan.filters[id] = c.kind === 'bool' ? true : (inp ? inp.value : c.def);
      else delete state.scan.filters[id];
      state.scan.filters = cs.clean(state.scan.filters);
      state.scan.preset = '';
      changed();
    });
    $('crs-clear').addEventListener('click', function () {
      state.scan.filters = {};
      state.scan.preset = '';
      changed();
    });
    $('crs-reload').addEventListener('click', function () {
      Object.keys(kl).forEach(function (k) { delete kl[k]; });
      state.fundAll = null;
      state.fundErr = '';
      loadMarkets(true);
    });
    const head = document.querySelector('.crs-table thead');
    const sortBy = function (th) {
      const k = th.dataset.ssort;
      if (state.scan.sortKey === k) state.scan.sortDir = -state.scan.sortDir;
      else { state.scan.sortKey = k; state.scan.sortDir = k === 'name' ? 1 : -1; }
      saveScan();
      render();
    };
    head.querySelectorAll('th[data-ssort]').forEach(function (th) { th.tabIndex = 0; th.setAttribute('role', 'button'); });
    head.addEventListener('click', function (e) { const th = e.target.closest('th[data-ssort]'); if (th) sortBy(th); });
    head.addEventListener('keydown', function (e) {
      const th = e.target.closest('th[data-ssort]');
      if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sortBy(th); }
    });
    $('crs-rows').addEventListener('click', function (e) {
      const tr = e.target.closest('tr[data-chart]');
      if (tr) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(tr.dataset.chart));
    });
    $('crs-rows').addEventListener('keydown', function (e) {
      const tr = e.target.closest('tr[data-chart]');
      if (tr && e.key === 'Enter') VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(tr.dataset.chart));
    });
  }

  function watchText(w, same) {
    if (!w.on) return 'Khi web đang mở, khoảng 10 phút xem lại một lần và báo coin vừa đạt công thức, cả cuối tuần. Đóng web thì không báo.';
    let off = false; try { off = localStorage.getItem('vst.picksNotify') === 'off'; } catch (e) { /* bỏ qua */ }
    if (off) return 'Đang bật, nhưng thông báo điểm mua đang tắt ở Tùy chỉnh hiển thị nên chưa báo được.';
    const seen = Object.keys(w.seen), t = seen.map(function (s) { return s + ' ' + w.seen[s] + (w.now.indexOf(s) < 0 ? ' (nay không còn đạt)' : ''); }).join(', ');
    return (same ? '' : 'Đang báo theo một công thức khác. ') + (w.err ? 'Lượt gần nhất lỗi: ' + w.err + ' Sẽ thử lại. ' : w.at ? 'Xem lần cuối lúc ' + clock(w.at) + (w.n ? ', ' + w.n + '/' + w.of + ' coin' : '') + '. ' : 'Sẽ xem lần đầu trong khoảng một phút. ') + (seen.length ? 'Đã báo từ 7:00 sáng: ' + t + '.' : w.n ? 'Chưa có coin nào vừa đạt từ 7:00 sáng.' : '');
  }

  function changed() {
    saveScan();
    syncForm();
    render();
  }

  function syncForm() {
    const f = state.scan.filters;
    $('crs-presets').querySelectorAll('button[data-preset]').forEach(function (b) {
      const on = b.dataset.preset === state.scan.preset;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    cs.CRITERIA.forEach(function (c) {
      const box = $('crs-crit').querySelector('input[data-c="' + c.id + '"]');
      const inp = $('crs-crit').querySelector('[data-v="' + c.id + '"]');
      const on = Object.prototype.hasOwnProperty.call(f, c.id);
      if (box) { box.checked = on; box.closest('.crs-c').classList.toggle('on', on); }
      if (inp && document.activeElement !== inp) inp.value = String(on ? f[c.id] : c.def);
    });
  }

  function renderMsg() {
    const el = $('crs-msg');
    const nd = cs.needs(state.scan.filters);
    const parts = [];
    let cls = '';
    if (!state.rows.length) {
      parts.push(state.marketsErr ? 'Chưa tải được danh sách coin' : 'Đang tải danh sách coin…');
      cls = state.marketsErr ? 'is-error' : 'is-loading';
    } else {
      const total = universe().length;
      const n = Object.keys(state.scan.filters).length;
      const byCode = FM && FM.on();
      parts.push(n || byCode ? state.results.length + '/' + total + ' coin đạt ' + (n ? n + ' tiêu chí' : '') + (n && byCode ? ' và ' : '') + (byCode ? 'công thức tự viết' : '') : 'Chưa bật tiêu chí nào: đang hiện cả ' + total + ' coin');
      if (state.loading) { parts.push('đang tải nến ngày ' + state.loading.done + '/' + state.loading.total + ' coin, kết quả sẽ thêm dần'); cls = 'is-loading'; }
      if (nd.funding && state.fundBusy) parts.push('đang đọc funding');
      if (nd.funding && state.fundErr) { parts.push('không đọc được funding từ Binance Futures (' + state.fundErr + ')'); cls = 'is-error'; }
      const failed = universe().filter(function (r) { const c = kl[cr.chartSymbol(r.symbol)]; return c && c.err; }).length;
      if (failed) parts.push(failed + ' coin không tải được nến');
    }
    el.className = 'crs-msg state-msg' + (cls ? ' ' + cls : '');
    el.textContent = parts.join('; ') + '.';
  }

  function pctHtml(v, dp) { return '<span class="' + cr.sign(v) + '">' + cr.fmtPct(v, dp) + '</span>'; }
  function safeImg(url) {
    return /^https:\/\//.test(url || '') ? '<img class="cr-logo" src="' + esc(url) + '" alt="" width="20" height="20" loading="lazy" decoding="async">' : '<i class="cr-logo cr-noimg"></i>';
  }

  function render() {
    if (state.rows.length) { loadBars(); loadFundAll(); }
    let list = cs.run(rows(), state.scan.filters);
    const fx = FM && FM.on() ? FM.result(fmBars().live, null) : null;
    if (FM) FM.count(fx ? Object.keys(fx.ok).length + ' coin đạt' : '');
    const cols = fx ? FM.cols(function (v, dp) { return Number(v).toLocaleString('vi-VN', { maximumFractionDigits: dp == null ? 2 : dp }); }) : [];
    if (fx) list = list.filter(function (r) { return fx.ok[r.chart]; }).map(function (r) { return Object.assign({}, r, { fx: fx.vals[r.chart] }); });
    if (state.scan.sortKey === 'name') {
      const d = state.scan.sortDir;
      list = list.slice().sort(function (a, b) { return d * String(a.symbol).localeCompare(String(b.symbol)); });
    } else list = cs.sortRows(list, state.scan.sortKey, state.scan.sortDir);
    state.results = list;
    document.querySelectorAll('.crs-table th[data-ssort]').forEach(function (th) {
      const on = th.dataset.ssort === state.scan.sortKey;
      th.classList.toggle('cr-sorted', on);
      th.classList.toggle('asc', on && state.scan.sortDir === 1);
      th.classList.toggle('desc', on && state.scan.sortDir === -1);
      th.setAttribute('aria-sort', on ? (state.scan.sortDir === 1 ? 'ascending' : 'descending') : 'none');
    });
    renderMsg();
    if (!state.rows.length) return;
    const body = $('crs-rows');
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="11" class="cr-empty dim">' +
        (state.loading ? 'Đang tải số liệu, chưa có coin đạt tiêu chí.' : 'Không có coin nào đạt mọi tiêu chí đang bật.') + '</td></tr>';
      return;
    }
    const fnd = function (v) { return v == null ? '<span class="dim">—</span>' : '<span class="' + cr.sign(v) + '">' + (v * 100).toFixed(4).replace('.', ',') + '%</span>'; };
    const pc = function (v) { return v == null ? '<span class="dim">—</span>' : pctHtml(v * 100); };
    body.innerHTML = list.slice(0, MAX_ROWS).map(function (r) {
      const m = r.m || {};
      return '<tr data-chart="' + esc(r.chart) + '" tabindex="0" title="Mở Đồ thị kỹ thuật ' + esc(r.symbol) + '">' +
        '<td class="cr-left"><span class="cr-coin">' + safeImg(r.image) +
          '<span class="cr-coin-t"><b>' + esc(r.symbol) + '</b><span class="cr-coin-n dim">' + esc(r.name) + '</span>' +
            (cols.length && r.fx ? '<span class="cr-coin-n crs-fx">' + cols.map(function (c) { const v = c.get(r); return esc(c.label) + ' ' + (v == null ? '–' : c.fmt(v)); }).join(' · ') + '</span>' : '') + '</span></span></td>' +
        '<td class="cr-num">' + cr.fmtPrice(r.price) + '</td>' +
        '<td class="cr-num">' + pctHtml(r.chg24h) + '</td>' +
        '<td class="cr-num cr-opt">' + pc(m.chg30) + '</td>' +
        '<td class="cr-num">' + (m.rsi != null ? '<span class="' + (m.rsi >= 70 ? 'down' : m.rsi <= 30 ? 'up' : '') + '">' + m.rsi.toFixed(0) + '</span>' : '<span class="dim">—</span>') + '</td>' +
        '<td class="cr-num cr-opt">' + pc(m.d50) + '</td>' +
        '<td class="cr-num cr-opt2">' + (m.vol30 != null ? Math.round(m.vol30 * 100) + '%' : '<span class="dim">—</span>') + '</td>' +
        '<td class="cr-num cr-opt2">' + (m.volRatio != null ? m.volRatio.toFixed(1).replace('.', ',') + '×' : '<span class="dim">—</span>') + '</td>' +
        '<td class="cr-num cr-opt2">' + fnd(r.funding) + '</td>' +
        '<td class="cr-num cr-opt">' + cr.fmtBig(r.cap) + '</td>' +
        '<td class="go-chart-col"><span class="go-chart" aria-hidden="true">' + VST.CHART_ICON + '</span></td></tr>';
    }).join('');
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
});
