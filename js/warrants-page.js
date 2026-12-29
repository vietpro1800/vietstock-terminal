// Trang Chứng quyền & Phái sinh (warrants.html): tab Chứng quyền (file này) và tab Phái sinh VN30 (js/futures-page.js).
// Điều khoản: VST.WarrantSource.loadTerms (js/data.js): lấy mới từ VNDirect mỗi lần mở trang; lỗi thì lần lấy trước, bản người dùng dán hoặc bảng nền js/warrants-data.js, bản nào mới nhất thì dùng và trang ghi rõ ngày.
// Giá: nến ngày VNDirect (mã CW và mã cơ sở), trong phiên thêm giá realtime SSI. Tính toán ở js/warrants.js.
VST.auth.guard().then(function (ctx) {
  const W = VST.warrants, cfg = VST.config.warrants;
  const $ = (id) => document.getElementById(id), esc = VST.escapeHtml;
  const DAY = 86400, VN = 7 * 3600;
  const STORE = 'vst.warrants.v1', TERMS = 'vst.warrants.terms.v1';
  const PAGE_ROWS = VST.previewRows || 100, ALERTS = 'vst.warrants.alerts.v1';
  const main = document.querySelector('.cwp');
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const list = new VST.WarrantSource();
  const feed = new VST.SsiBoardFeed();
  const TF = { label: 'Ngày', resolution: 'D', days: cfg.days };

  const prefs = load(STORE) || {};
  const saved = load(TERMS);
  const state = {
    tab: 'cw', side: ['under', 'issuer', 'expiry', 'fresh'].indexOf(prefs.side) >= 0 ? prefs.side : 'under',
    cols: prefs.cols, sort: prefs.sort || { key: 'value', dir: 'desc' }, hv: prefs.hv === 20 ? 20 : 60,
    filter: { q: '', under: '', issuer: '', state: '', f: {} }, preset: 'all', limit: PAGE_ROWS, watch: Array.isArray(prefs.watch) ? prefs.watch.filter((s) => /^C[A-Z0-9]{7}$/.test(s)) : [],
    alerts: VST.priceAlerts.normalize(load(ALERTS)), lastPx: {},
    terms: {}, termsDate: VST.warrantTerms.date, termsBy: 'wait', pasted: false, custom: saved && saved.terms && saved.date ? saved : null,
    bars: {}, under: {}, live: {}, rows: [], shown: [], session: null, extra: [], loading: false, at: 0, detail: null, dirty: false, errors: 0,
  };
  { const s = list.savedPick(state.custom); useTerms(s); if (!s.fresh) state.termsBy = 'wait'; }

  // ---------- Định dạng ----------
  const nf = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
  const NFS = {}; // Intl.NumberFormat dựng sẵn theo số chữ số (toLocaleString kèm tùy chọn chậm ~50 lần, bảng có hàng nghìn ô)
  const num = (v, d) => (v == null || !isFinite(v) ? '—' : (NFS[d || 0] || (NFS[d || 0] = new Intl.NumberFormat('vi-VN', nf(d || 0)))).format(v));
  const pct = (v, d, sign) => (v == null || !isFinite(v) ? '—' : (sign && v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, d == null ? 1 : d) + '%');
  const money = (v) => (v == null ? '—' : v >= 1e9 ? num(v / 1e9, 2) + ' tỷ' : v >= 1e6 ? num(v / 1e6, 1) + ' tr' : num(v));
  const cls = (v) => (v == null ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');
  const stateTag = (s) => (s ? '<span class="cwp-st cwp-st-' + s + '">' + W.STATE[s] + '</span>' : '—');
  const dateShort = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1].slice(2) : '—'; };

  // ---------- Cột ----------
  const COL = {
    sym: { label: 'Mã', left: true, html: (r) => '<button type="button" class="cwp-star" data-star="' + r.sym + '" aria-pressed="' + starred(r.sym) + '" aria-label="Theo dõi ' + r.sym + '">' + (starred(r.sym) ? '★' : '☆') + '</button><b class="sym">' + r.sym + '</b>' + heldDot(r) },
    under: { label: 'Cơ sở', left: true, html: (r) => r.under },
    issuer: { label: 'Phát hành', left: true, html: (r) => esc(r.issuer) },
    price: { label: 'Giá', title: 'Giá chứng quyền (đồng)', html: (r) => '<span class="' + cls(r.chg) + '">' + num(r.price) + '</span>' },
    chg: { label: '%', title: 'Thay đổi so với phiên trước', html: (r) => '<span class="' + cls(r.chg) + '">' + pct(r.chg, 1, true) + '</span>' },
    vol: { label: 'KL', html: (r) => (r.vol ? num(r.vol) : '<span class="dim">0</span>') },
    value: { label: 'GTGD', title: 'Giá trị giao dịch phiên gần nhất, ước tính theo khối lượng × giá', html: (r) => (r.value ? money(r.value) : '<span class="dim">0</span>') },
    S: { label: 'Giá cơ sở', title: 'Giá cổ phiếu cơ sở (đồng)', html: (r) => '<span class="' + cls(r.underChg) + '">' + num(r.S) + '</span>' },
    strike: { label: 'Giá thực hiện', title: 'Đã điều chỉnh theo cổ tức (đồng)', html: (r) => num(r.strike) },
    ratio: { label: 'Tỷ lệ', title: 'Số chứng quyền đổi 1 cổ phiếu', html: (r) => num(r.ratio, r.ratio % 1 ? 2 : 0) + ':1' },
    days: { label: 'Ngày còn', title: 'Số ngày lịch tới ngày đáo hạn', html: (r) => '<span class="' + (r.days <= 21 ? 'down' : '') + '" title="Giao dịch cuối ' + W.fmtDate(r.last) + ', đáo hạn ' + W.fmtDate(r.maturity) + '">' + r.days + '</span>' },
    state: { label: 'Trạng thái', title: 'Trong giá: giá cơ sở cao hơn giá thực hiện quá 2%', html: (r) => stateTag(r.state) },
    moneyness: { label: 'So giá thực hiện', title: 'Giá cơ sở cao / thấp hơn giá thực hiện bao nhiêu %', html: (r) => '<span class="' + cls(r.moneyness) + '">' + pct(r.moneyness, 1, true) + '</span>' },
    breakeven: { label: 'Hòa vốn', title: 'Giá cơ sở cần đạt khi đáo hạn để hòa vốn (đồng)', html: (r) => num(r.breakeven) },
    toBreakeven: { label: 'Cần tăng', title: '% giá cơ sở phải tăng để hòa vốn khi đáo hạn', html: (r) => '<span class="' + (r.toBreakeven == null ? '' : r.toBreakeven <= 0 ? 'up' : r.toBreakeven > 0.2 ? 'down' : '') + '">' + pct(r.toBreakeven, 1, true) + '</span>' },
    effLev: { label: 'Đòn bẩy', title: 'Đòn bẩy hiệu dụng: cổ phiếu tăng 1% thì chứng quyền tăng khoảng bấy nhiêu %', html: (r) => (r.effLev == null ? '—' : num(r.effLev, 1)) },
    theo: { label: 'Giá lý thuyết', title: 'Black-Scholes theo biến động lịch sử (đồng)', html: (r) => num(r.theo) },
    diff: { label: 'So lý thuyết', title: 'Giá thị trường cao (đắt) hay thấp (rẻ) hơn giá lý thuyết', html: (r) => (r.ivWeak ? '<span class="dim">—</span>' : '<span class="' + (r.diff == null ? '' : r.diff <= -0.05 ? 'up' : r.diff >= 0.05 ? 'down' : '') + '">' + (r.diff > 9.99 ? '> 999%' : pct(r.diff, 0, true)) + '</span>') },
    peer: { label: 'So cùng cơ sở', title: 'Đắt hay rẻ hơn mức các chứng quyền cùng cổ phiếu đang giao dịch (theo đường biến động ngụ ý chung)', html: (r) => (r.peer == null ? '—' : '<span class="' + (r.peer <= -0.05 ? 'up' : r.peer >= 0.05 ? 'down' : '') + '">' + pct(r.peer, 0, true) + '</span>') },
    iv: { label: 'BĐ ngụ ý', title: 'Biến động ngụ ý: mức biến động mà giá thị trường đang trả tiền', html: (r) => (r.iv == null ? '—' : (r.ivWeak ? '<span class="dim" title="Giá ở mức thấp nhất 10 đồng nên số này chỉ là cận trên">≤ ' : '<span>') + pct(r.iv, 0) + '</span>') },
    sigma: { label: 'BĐ lịch sử', title: 'Biến động lịch sử của cổ phiếu cơ sở, năm hóa', html: (r) => pct(r.sigma, 0) },
    delta: { label: 'Delta', title: 'Giá trị quyền của 1 cổ phiếu thay đổi bao nhiêu khi cổ phiếu tăng 1 đồng', html: (r) => num(r.delta, 2) },
    gamma: { label: 'Gamma', title: 'Delta thay đổi bao nhiêu khi cổ phiếu tăng 1.000 đồng', html: (r) => (r.gamma == null ? '—' : num(r.gamma * 1000, 3)) },
    thetaPct: { label: 'Theta/ngày', title: '% giá trị chứng quyền mất đi mỗi ngày nếu mọi thứ đứng yên', html: (r) => (r.thetaPct == null || r.ivWeak ? '—' : '<span class="' + (r.thetaPct < -0.02 ? 'down' : '') + '">' + pct(r.thetaPct, 1) + '</span>') },
    vega: { label: 'Vega', title: 'Giá chứng quyền tăng bao nhiêu đồng khi biến động tăng 1 điểm %', html: (r) => num(r.vega, 1) },
    probBe: { label: 'XS hòa vốn', title: 'Xác suất hòa vốn nếu giữ tới đáo hạn, theo mô hình', html: (r) => pct(r.probBe, 0) },
  };
  const COLSETS = {
    trade: { label: 'Giao dịch', cols: ['sym', 'under', 'issuer', 'price', 'chg', 'vol', 'value', 'S', 'strike', 'ratio', 'days', 'state', 'toBreakeven', 'effLev', 'diff'] },
    value: { label: 'Định giá', cols: ['sym', 'under', 'price', 'chg', 'theo', 'diff', 'peer', 'iv', 'sigma', 'S', 'strike', 'breakeven', 'toBreakeven', 'probBe', 'days', 'value'] },
    risk: { label: 'Rủi ro', cols: ['sym', 'under', 'price', 'chg', 'state', 'moneyness', 'effLev', 'delta', 'gamma', 'thetaPct', 'vega', 'probBe', 'days', 'value'] },
  };
  if (!COLSETS[state.cols]) state.cols = 'trade';
  if (!COL[state.sort.key]) state.sort = { key: 'value', dir: 'desc' };

  function starred(s) { return state.watch.indexOf(s) >= 0; }
  // Nhật ký lệnh (js/journal-holds.js): chứng quyền và cổ phiếu đang nắm. Giá chứng quyền trong Nhật ký tính theo nghìn đồng.
  const JH = VST.journalHolds;
  function heldMap() { const m = JH && JH.get(); return m || {}; }
  if (JH) JH.onChange(function () { if (state.rows.length && state.tab === 'cw') { fillSelects(activeTerms()); renderTable(); } });
  function isHeld(s) { const p = heldMap()[s]; return !!(p && p.side > 0); }
  function heldDot(r) {
    const b = isHeld(r.sym) && JH.badge(r.sym, r.price != null ? r.price / 1000 : null);
    return b ? ' <span class="cwp-held ' + (b.up ? 'up' : 'down') + '" title="' + esc(b.tip) + '">●</span>' : '';
  }
  function toggleStar(s) { state.watch = starred(s) ? state.watch.filter((x) => x !== s) : [s].concat(state.watch).slice(0, 60); save(); renderTable(); }

  // ---------- Khởi tạo ----------
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'warrants');
  $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
  bind();
  const futures = VST.futuresPage({ source: source, status: setStatus, line: setLine, active: () => state.tab === 'futures' });
  const lab = VST.futuresLabPage({ source: source, status: (k, t) => { if (state.tab === 'strat') setStatus(k, t); }, line: setLine });
  const picker = VST.warrantsPick({ rows: () => state.rows, cfg: cfg, open: (s) => openDetail(s), notice: notice });
  const study = VST.cwStudyView({ source: source, terms: activeTerms, cfg: cfg, open: (s) => openDetail(s), done: () => { if (!state.at) refresh(); } });
  VST.pageNav = nav;
  nav(location.search, true);
  setInterval(tick, 1000);
  setInterval(function () { if (!document.hidden && !isFut() && phase().live && !state.loading && Date.now() - state.at > cfg.refreshMs) refresh(); }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { feed.watch([], null, null); return; }
    if (!isFut()) { watch(); if (phase().live && Date.now() - state.at > cfg.refreshMs) refresh(); }
  });

  function nav(search, first) {
    const q = new URLSearchParams(search || '');
    const t = q.get('tab') || (first ? prefs.tab : null);
    const cw = String(q.get('cw') || '').toUpperCase();
    setTab(cw ? 'cw' : ['futures', 'pick', 'study', 'strat'].indexOf(t) >= 0 ? t : 'cw');
    if (cw) { state.detail = cw; if (state.at) openDetail(cw); }
    const under = String(q.get('under') || '').toUpperCase();
    if (/^[A-Z0-9]{3}$/.test(under)) { state.pending = under; if (state.at) applyUnder(); }
  }
  function applyUnder() { const u = state.pending; state.pending = null; if (!u) return; state.preset = ''; state.filter.under = u; $('cwp-under').value = u; top(); renderSide(); }
  function phase() { return VST.marketClock.phase(Date.now()); }

  function bind() {
    $('cwp-tabs').addEventListener('click', function (e) { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
    $('cwp-reload').addEventListener('click', function () { if (state.tab === 'futures') futures.refresh(true); else if (state.tab === 'strat') lab.refresh(); else if (state.tab === 'study') study.reload(); else refresh(); });
    $('cwp-presets').innerHTML = '<button type="button" class="chip" data-preset="watch" title="Các mã đã bấm sao">★ Theo dõi</button><button type="button" class="chip" data-preset="held" title="Chứng quyền đang nắm theo Nhật ký lệnh" hidden>● Đang nắm</button>' + W.PRESETS.map((p) => '<button type="button" class="chip" data-preset="' + p.id + '"' + (p.hint ? ' title="' + esc(p.hint) + '"' : '') + '>' + p.label + '</button>').join('');
    $('cwp-presets').addEventListener('click', function (e) { const b = e.target.closest('[data-preset]'); if (b) applyPreset(b.dataset.preset); });
    $('cwp-cols').innerHTML = Object.keys(COLSETS).map((k) => '<button type="button" data-cols="' + k + '">' + COLSETS[k].label + '</button>').join('');
    $('cwp-cols').addEventListener('click', function (e) { const b = e.target.closest('[data-cols]'); if (!b) return; state.cols = b.dataset.cols; save(); renderTable(); });
    $('cwp-more').innerHTML = Object.keys(W.FILTERS).map((k) => '<label class="cwp-f"><span>' + W.FILTERS[k].label + (W.FILTERS[k].unit ? ' (' + W.FILTERS[k].unit + ')' : '') + '</span><input class="input" type="number" step="any" inputmode="decimal" data-f="' + k + '"></label>').join('');
    $('cwp-more').addEventListener('input', function (e) { const k = e.target.dataset.f; if (!k) return; state.filter.f[k] = e.target.value; state.preset = ''; top(); });
    $('cwp-more-btn').addEventListener('click', function () { const open = $('cwp-more').hidden; $('cwp-more').hidden = !open; this.setAttribute('aria-expanded', open); });
    $('cwp-q').addEventListener('focus', function () { if (VST.companyNames) VST.companyNames.load().catch(function () {}); }, { once: true });
    $('cwp-q').addEventListener('input', function () {
      // Gõ tên công ty của mã cơ sở ("hoa phat") mà không khớp mã CW, mã cơ sở hay tổ chức phát hành nào → lọc theo mã cơ sở khớp tên.
      let q = this.value;
      if (q.trim().length >= 3 && VST.companyNames && !W.filter(state.rows, { q: q }).length) {
        const unders = {};
        state.rows.forEach((r) => { unders[r.under] = true; });
        q = VST.companyNames.find(q, unders) || q;
      }
      state.filter.q = q;
      top();
    });
    ['under', 'issuer', 'state'].forEach((k) => $('cwp-' + k).addEventListener('change', function () { state.filter[k] = this.value; top(); }));
    $('cwp-hv').value = String(state.hv);
    $('cwp-hv').addEventListener('change', function () { state.hv = +this.value; save(); compute(); render(); });
    $('cwp-head').addEventListener('click', function (e) {
      const b = e.target.closest('[data-key]'); if (!b) return;
      const k = b.dataset.key, left = COL[k].left;
      state.sort = state.sort.key === k ? { key: k, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: left ? 'asc' : 'desc' };
      save(); top();
    });
    $('cwp-body').addEventListener('click', function (e) { const st = e.target.closest('[data-star]'); if (st) { toggleStar(st.dataset.star); return; } const tr = e.target.closest('[data-cw]'); if (tr) openDetail(tr.dataset.cw); });
    $('cwp-body').addEventListener('keydown', function (e) { const tr = e.target.closest('[data-cw]'); if (tr && e.target === tr && e.key === 'Enter') openDetail(tr.dataset.cw); });
    $('cwp-show-more').addEventListener('click', function () { state.limit += PAGE_ROWS; renderTable(); });
    $('cwp-csv').addEventListener('click', exportCsv);
    $('cwp-side-tabs').addEventListener('click', function (e) { const b = e.target.closest('[data-side]'); if (!b) return; state.side = b.dataset.side; save(); renderSide(); $('cwp-side-body').scrollTop = 0; });
    $('cwp-side-body').addEventListener('click', function (e) {
      const g = e.target.closest('[data-group]'), s = e.target.closest('[data-cw]');
      if (s) { openDetail(s.dataset.cw); return; }
      if (!g) return;
      const k = g.dataset.group, v = g.dataset.val;
      state.filter[k] = state.filter[k] === v ? '' : v;
      $('cwp-' + k).value = state.filter[k]; top(); renderSide();
    });
    ['cwp-detail', 'cwp-terms', 'cwp-news', 'cwp-compare'].forEach(function (id) {
      const d = $(id);
      d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    });
    $('cwp-detail').addEventListener('close', function () { closeDetail(); });
    bindTerms(); bindNews();
  }

  // Tab phái sinh dùng nguồn giá riêng, không cần giá chứng quyền.
  function isFut() { return state.tab === 'futures' || state.tab === 'strat'; }
  function setTab(t) {
    state.tab = t; main.dataset.tab = t; save();
    $('cwp-tabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    document.querySelectorAll('.cwp-only-cw').forEach((b) => { b.hidden = t !== 'cw'; });
    if (t === 'pick') picker.show(); else picker.hide();
    if (t === 'study') study.show(); else study.hide();
    if (t === 'strat') { feed.watch([], null, null); lab.show(); return; }
    lab.hide();
    if (t !== 'futures') { if (!state.at && !state.loading) { if (t !== 'study') refresh(); } else watch(); updateLine(); } else { feed.watch([], null, null); futures.show(); }
  }
  function top() { state.limit = PAGE_ROWS; const s = document.querySelector('.cwp-scroll'); if (s) s.scrollTop = 0; renderTable(); }
  function applyPreset(id) {
    if (id === 'watch' || id === 'held') { state.preset = id; state.filter = { q: '', under: '', issuer: '', state: '', f: {} }; syncFilter(); top(); renderSide(); return; }
    const p = W.PRESETS.find((x) => x.id === id); if (!p) return;
    state.preset = id;
    state.filter = { q: '', under: id === 'all' ? '' : state.filter.under, issuer: id === 'all' ? '' : state.filter.issuer, state: p.state || '', f: Object.assign({}, p.f) };
    syncFilter(); top(); renderSide();
  }
  function syncFilter() {
    $('cwp-q').value = ''; ['under', 'issuer', 'state'].forEach((k) => { $('cwp-' + k).value = state.filter[k]; });
    $('cwp-more').querySelectorAll('[data-f]').forEach((i) => { i.value = state.filter.f[i.dataset.f] == null ? '' : state.filter.f[i.dataset.f]; });
  }

  // ---------- Dữ liệu ----------
  function useTerms(r) { state.terms = r.terms; state.termsDate = r.date; state.termsBy = r.by; state.pasted = r.pasted; }
  async function takeTerms() {
    let r = await list.loadTerms(state.custom);
    // Trong app Android gọi thẳng được bảng giá SSI (không vướng CORS): dùng khi VNDirect lỗi.
    if (r.by !== 'vnd' && list.canReadSsi()) {
      try { const x = W.parseSsi(await list.getSsi()); if (x.count > 100 && x.date >= r.date) r = { terms: W.mergeTerms(r.terms, x.terms), date: x.date, by: 'ssi', pasted: false }; } catch (e) { /* dùng bảng đã có */ }
    }
    useTerms(r);
  }
  function activeTerms() { const now = Date.now(); return Object.keys(state.terms).map((s) => state.terms[s]).filter((t) => W.daysTo(t.last, now) >= 0); }

  async function refresh() {
    if (state.loading) return;
    state.loading = true; state.errors = 0;
    setStatus('loading', 'Đang tải giá…');
    try {
      await takeTerms();
      const terms = activeTerms();
      const unders = Array.from(new Set(terms.map((t) => t.under)));
      const u = await source.getHistoryBatch(unders, TF);
      unders.forEach((s) => { if (u[s] && u[s].bars) state.under[s] = u[s].bars; });
      if (!unders.some((s) => state.under[s])) throw (u[unders[0]] && u[unders[0]].error) || new Error('network');
      state.failed = false;
      state.session = Math.max.apply(null, unders.map((s) => { const b = state.under[s]; return b ? b[b.length - 1].time : 0; }));
      fillSelects(terms); applyUnder(); compute(); render(); watch();
      // Giá từng CW: chia lô ≥ 100 mã để dùng chung bộ nhớ nến ngày, xong lô nào hiện lô đó. Mã cơ sở được giao dịch nhiều đi trước.
      const syms = terms.map((t) => t.sym), size = Math.max(100, Math.ceil(syms.length / Math.max(1, Math.floor(syms.length / 100))));
      let done = 0;
      for (let i = 0; i < syms.length; i += size) {
        const part = syms.slice(i, i + size), base = done;
        const r = await source.getHistoryBatch(part, TF, (n) => setStatus('loading', 'Đang tải giá chứng quyền ' + (base + n) + '/' + syms.length));
        part.forEach((s) => { if (r[s].bars) state.bars[s] = r[s].bars; else state.errors++; });
        done += part.length; compute(); render();
      }
      state.at = Date.now();
      if (syms.length && !syms.some((s) => state.bars[s])) notice('Không tải được giá chứng quyền từ VNDirect. Bảng vẫn hiện điều khoản và giá lý thuyết.');
      setStatus('ok', phase().live ? 'Giá realtime' : 'Giá phiên ' + dayText(state.session));
      loadNew();
    } catch (e) {
      setStatus('error', 'Lỗi tải giá');
      notice((e && e.name === 'DataError' && e.message) || 'Không tải được giá cổ phiếu cơ sở. Kiểm tra mạng rồi bấm Tải lại.');
      // Ô tổng quan thôi chờ (hiện "—"), ô lọc Cơ sở / Tổ chức phát hành vẫn có danh sách theo điều khoản.
      state.failed = true;
      if (!state.rows.length) { fillSelects(activeTerms()); compute(); }
      render();
    } finally {
      state.loading = false; updateLine();
      if (state.detail && !$('cwp-detail').open) openDetail(state.detail);
    }
  }
  // Mã mới niêm yết mà bảng điều khoản chưa có (danh sách VNDirect).
  async function loadNew() {
    try {
      const a = W.parseVndList(await list.getList());
      const now = Date.now();
      state.extra = a.filter((x) => !state.terms[x.sym] && x.delisted && W.daysTo(x.delisted, now) >= 0);
      updateLine(); if (state.side === 'fresh') renderSide();
    } catch (e) { /* không bắt buộc */ }
  }

  function watch() {
    if (document.hidden || isFut() || !state.session) return;
    const p = phase();
    if (!p.live && p.id !== 'lunch') { feed.watch([], null, null); return; }
    const t = activeTerms();
    feed.watch(t.map((x) => x.sym).concat(Array.from(new Set(t.map((x) => x.under)))), function (q) {
      if (!(q.price > 0)) return;
      state.live[q.symbol] = { price: Math.round(q.price * 1000), chg: q.pct / 100, vol: q.totalVol, at: Date.now() };
      state.dirty = true;
    }, function () {});
  }
  function tick() {
    if (!state.dirty || document.hidden || isFut()) return;
    state.dirty = false; compute(); render(); refreshDetailPrice();
  }

  const dayOf = (t) => Math.floor((t + VN) / DAY);
  function underInfo(s) {
    const b = state.under[s]; if (!b || !b.length) return {};
    const l = state.live[s], n = b.length, last = b[n - 1], prev = b[n - 2];
    const S = l ? l.price : Math.round(last.close * 1000);
    const closes = b.map((x) => x.close); if (l) closes[n - 1] = dayOf(last.time) === dayOf(Date.now() / 1000) ? l.price / 1000 : closes[n - 1];
    return { S: S, chg: l ? l.chg : prev ? last.close / prev.close - 1 : null, hv20: W.histVol(closes, 20), hv60: W.histVol(closes, 60) };
  }
  function compute() {
    const now = Date.now(), info = {};
    state.rows = activeTerms().map(function (t) {
      const u = info[t.under] || (info[t.under] = underInfo(t.under));
      const b = state.bars[t.sym], l = state.live[t.sym];
      let price = null, chg = null, vol = null, avg = null;
      if (b && b.length) {
        const last = b[b.length - 1], prev = b[b.length - 2], today = dayOf(last.time) === dayOf(state.session);
        price = Math.round(last.close * 100) * 10; vol = today ? last.volume : 0;
        chg = today && prev ? last.close / prev.close - 1 : 0;
        const m = b.slice(-20); avg = m.reduce((a, x) => a + x.volume * x.close * 1000, 0) / m.length;
      }
      if (l) { price = l.price; chg = l.chg; vol = l.vol; }
      return Object.assign({}, t, W.analyze(t, { price: price, S: u.S, sigma: state.hv === 20 ? u.hv20 || u.hv60 : u.hv60 || u.hv20, r: cfg.rate, now: now }),
        { chg: chg, vol: vol, value: vol != null && price ? vol * price : null, avgValue: avg, underChg: u.chg, hv20: u.hv20, hv60: u.hv60 });
    });
    W.peerGaps(state.rows, cfg.rate);
  }

  // ---------- Vẽ ----------
  const WATCH_U = '*watch', HELD_U = '*held';
  function watchUnders() { return new Set(VST.watchStore ? VST.watchStore.list() : []); }
  function fillSelects(terms) {
    const opt = (id, all, vals, text) => { const el = $(id), v = el.value; el.innerHTML = '<option value="">' + all + '</option>' + vals.map((x) => '<option value="' + esc(x) + '">' + esc(text ? text(x) : x) + '</option>').join(''); el.value = vals.indexOf(v) >= 0 ? v : ''; };
    const cnt = {}; terms.forEach((t) => { cnt[t.under] = (cnt[t.under] || 0) + 1; });
    // Mục đầu: chứng quyền có mã cơ sở trong danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật).
    const w = watchUnders(), nw = terms.filter((t) => w.has(t.under)).length, nh = terms.filter((t) => isHeld(t.under)).length;
    opt('cwp-under', 'Tất cả', (nw ? [WATCH_U] : []).concat(nh ? [HELD_U] : [], Object.keys(cnt).sort()), (x) => x === WATCH_U ? '★ Danh mục (' + nw + ')' : x === HELD_U ? '● Cổ phiếu đang nắm (' + nh + ')' : x + ' (' + cnt[x] + ')');
    opt('cwp-issuer', 'Tất cả', Array.from(new Set(terms.map((t) => t.issuer))).sort());
  }
  function render() { checkAlerts(); if (state.tab === 'study') { updateLine(); return; } if (state.tab === 'pick') { picker.update(); updateLine(); return; } renderTiles(); renderTable(); renderSide(); updateLine(); }

  function renderTiles() {
    const s = W.summary(state.rows), ready = Object.keys(state.bars).length > 0;
    const g = W.byGroup(state.rows, 'under')[0];
    const ratio = W.median(state.rows.filter((r) => !r.ivWeak && r.iv > 0 && r.sigma > 0 && r.days >= 14).map((r) => r.iv / r.sigma));
    const best = state.rows.filter((r) => r.vol > 0 && r.price >= 50 && r.value >= 5e7).sort((a, b) => b.chg - a.chg)[0];
    const tile = (label, val, sub, c) => '<div class="cwp-tile"><span>' + label + '</span><b class="' + (c || '') + '">' + val + '</b><small>' + (sub || '&nbsp;') + '</small></div>';
    const wait = state.failed ? '—' : '<i class="skeleton cwp-sk"></i>';
    $('cwp-tiles').innerHTML =
      tile('Đang niêm yết', num(s.total) + ' mã', ready ? num(s.traded) + ' mã có giao dịch' : '') +
      tile('Giá trị giao dịch', ready ? money(s.value) : wait, ready ? 'phiên ' + dayText(state.session) : '') +
      tile('Tăng / giảm', ready ? '<i class="up">' + s.up + '</i> / <i class="down">' + s.down + '</i>' : wait, ready ? s.flat + ' mã đứng giá' : '') +
      tile('Trong giá', state.session ? num(s.itm) + ' mã' : wait, state.session ? s.atm + ' ngang, ' + s.otm + ' ngoài giá' : '') +
      tile('Biến động ngụ ý', ready ? pct(s.iv, 0) : wait, ready && ratio ? 'gấp ' + num(ratio, 1) + ' lần lịch sử' : '') +
      tile('Sôi động nhất', ready && g ? g.key : wait, ready && g ? pct(g.share, 0) + ' giá trị giao dịch' : '') +
      tile('Tăng mạnh nhất', ready ? (best ? '<button type="button" class="cwp-link" data-cw="' + best.sym + '">' + best.sym + '</button>' : '—') : wait, best ? pct(best.chg, 1, true) + ', ' + money(best.value) : '', '') +
      tile('Đáo hạn trong 21 ngày', num(s.soon) + ' mã', ready ? s.floor10 + ' mã ở giá 10 đồng' : '');
    const b = $('cwp-tiles').querySelector('[data-cw]'); if (b) b.addEventListener('click', () => openDetail(b.dataset.cw));
  }

  function renderTable() {
    const cols = COLSETS[state.cols].cols;
    $('cwp-cols').querySelectorAll('button').forEach((b) => { b.classList.toggle('active', b.dataset.cols === state.cols); b.setAttribute('aria-pressed', String(b.dataset.cols === state.cols)); });
    $('cwp-presets').querySelectorAll('button').forEach((b) => { const on = b.dataset.preset === state.preset; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('cwp-head').innerHTML = '<tr>' + cols.map(function (k) {
      const c = COL[k], on = state.sort.key === k;
      return '<th class="' + (c.left ? '' : 'num') + '"' + (on ? ' aria-sort="' + (state.sort.dir === 'asc' ? 'ascending' : 'descending') + '"' : '') + '><button type="button" class="cwp-sort" data-key="' + k + '"' + (c.title ? ' title="' + esc(c.title) + '"' : '') + '>' + c.label + (on ? '<i>' + (state.sort.dir === 'asc' ? '▲' : '▼') + '</i>' : '') + '</button></th>';
    }).join('') + '</tr>';
    const hb = $('cwp-presets').querySelector('[data-preset=held]'), nHeld = state.rows.filter((r) => isHeld(r.sym)).length;
    if (hb) { hb.hidden = !nHeld; hb.textContent = '● Đang nắm (' + nHeld + ')'; }
    if (state.preset === 'held' && !nHeld) state.preset = 'all';
    let base = state.preset === 'watch' ? state.rows.filter((r) => starred(r.sym)) : state.preset === 'held' ? state.rows.filter((r) => isHeld(r.sym)) : state.rows, f = state.filter;
    if (f.under === WATCH_U) { const w = watchUnders(); base = base.filter((r) => w.has(r.under)); f = Object.assign({}, f, { under: '' }); }
    else if (f.under === HELD_U) { base = base.filter((r) => isHeld(r.under)); f = Object.assign({}, f, { under: '' }); }
    state.shown = W.sortRows(W.filter(base, f), state.sort.key, state.sort.dir);
    const part = state.shown.slice(0, state.limit);
    $('cwp-body').innerHTML = part.length ? part.map((r) => '<tr data-cw="' + r.sym + '" tabindex="0"' + (state.detail === r.sym ? ' class="active"' : '') + '>' + cols.map((k) => '<td class="' + (COL[k].left ? '' : 'num') + '">' + COL[k].html(r) + '</td>').join('') + '</tr>').join('')
      : '<tr><td colspan="' + cols.length + '"><p class="state-msg is-empty">' + (state.preset === 'watch' && !state.watch.length ? 'Chưa theo dõi mã nào. Bấm ☆ trước mã chứng quyền để thêm.' : state.rows.length ? 'Không có chứng quyền nào khớp bộ lọc. Nới điều kiện hoặc bấm "Tất cả".' : 'Chưa có dữ liệu.') + '</p></td></tr>';
    $('cwp-count').textContent = state.shown.length + ' / ' + state.rows.length + ' mã';
    $('cwp-csv').disabled = !state.shown.length;
    const rest = state.shown.length - part.length, more = $('cwp-show-more');
    more.hidden = rest <= 0; more.textContent = 'Hiện thêm ' + Math.min(rest, PAGE_ROWS) + ' mã (còn ' + rest + ')';
  }

  function renderSide() {
    $('cwp-side-tabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.side === state.side; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    const el = $('cwp-side-body');
    if (state.side === 'expiry') {
      const e = W.expiries(state.rows, 60);
      el.innerHTML = e.length ? e.map((x) => '<div class="cwp-exp"><div class="cwp-exp-h"><b>' + W.fmtDate(x.date) + '</b><span class="' + (x.days <= 7 ? 'down' : 'dim') + '">' + (x.days === 0 ? 'hôm nay' : 'còn ' + x.days + ' ngày') + ', ' + x.items.length + ' mã</span></div><div class="cwp-exp-l">' +
        x.items.map((r) => '<button type="button" data-cw="' + r.sym + '" class="cwp-chip cwp-st-' + (r.state || 'na') + '" title="' + (W.STATE[r.state] || '') + ', giá ' + num(r.price) + ' đồng">' + r.sym + '</button>').join('') + '</div></div>').join('') + '<p class="cwp-hint">Ngày giao dịch cuối cùng trong 60 ngày tới.</p>'
        : '<p class="state-msg is-empty">Không có chứng quyền nào hết hạn trong 60 ngày tới.</p>';
      return;
    }
    if (state.side === 'fresh') {
      const now = Date.now(), recent = state.rows.filter((r) => r.first && W.daysTo(r.first, now) >= -30).sort((a, b) => (a.first < b.first ? 1 : a.first > b.first ? -1 : (b.value || 0) - (a.value || 0)));
      const g = {}; recent.forEach((r) => { (g[r.first] = g[r.first] || []).push(r); });
      el.innerHTML = (state.extra.length ? '<div class="cwp-exp"><div class="cwp-exp-h"><b>Chưa có giá thực hiện</b><span class="dim">' + state.extra.length + ' mã</span></div><div class="cwp-exp-l">' +
        state.extra.map((x) => '<span class="cwp-chip cwp-st-na" title="' + esc(x.issuer) + (x.months ? ', kỳ hạn ' + x.months + ' tháng' : '') + (x.listed ? ', lên sàn ' + W.fmtDate(x.listed) : '') + '">' + x.sym + '</span>').join('') + '</div><p class="cwp-hint">Nguồn chưa công bố đủ điều khoản. Cần gấp thì bấm Cập nhật số liệu và dán bảng SSI.</p></div>' : '') +
        Object.keys(g).map((d) => '<div class="cwp-exp"><div class="cwp-exp-h"><b>Lên sàn ' + W.fmtDate(d) + '</b><span class="dim">' + g[d].length + ' mã</span></div><div class="cwp-exp-l">' + g[d].map((r) => '<button type="button" data-cw="' + r.sym + '" class="cwp-chip cwp-st-' + (r.state || 'na') + '">' + r.sym + '</button>').join('') + '</div></div>').join('') ||
        '<p class="state-msg is-empty">Không có mã nào lên sàn trong 30 ngày qua.</p>';
      return;
    }
    const k = state.side, g = W.byGroup(state.rows, k), max = g.length ? g[0].share || 0 : 0;
    el.innerHTML = '<table class="board fit-sticky cwp-gt"><thead><tr><th>' + (k === 'under' ? 'Cơ sở' : 'Tổ chức') + '</th><th class="num">Số mã</th>' + (k === 'under' ? '<th class="num">Giá</th>' : '') +
      '<th class="num">GTGD</th><th class="num" title="Trung vị biến động ngụ ý">BĐ ngụ ý</th>' + (k === 'under' ? '<th class="num" title="Biến động lịch sử 60 phiên">BĐ lịch sử</th>' : '<th class="num" title="Trung vị chênh lệch giá so với lý thuyết">So lý thuyết</th>') + '</tr></thead><tbody>' +
      g.map((x) => '<tr' + (k === 'under' ? ' data-sym="' + x.key + '"' : '') + ' data-group="' + k + '" data-val="' + esc(x.key) + '" class="' + (state.filter[k] === x.key ? 'active' : '') + '" tabindex="0" title="' + esc(k === 'issuer' ? W.ISSUERS[x.key] || x.key : 'Lọc ' + x.key) + '"><td><b class="sym">' + esc(x.key) + '</b></td><td class="num">' + x.n + '</td>' +
        (k === 'under' ? '<td class="num ' + cls(x.underChg) + '">' + (x.S ? num(x.S / 1000, 2) : '—') + '</td>' : '') +
        '<td class="num cwp-barcell"><i style="width:' + (max ? Math.round((x.share || 0) / max * 100) : 0) + '%"></i><span>' + (x.value ? money(x.value) : '—') + '</span></td><td class="num">' + pct(x.iv, 0) + '</td>' +
        (k === 'under' ? '<td class="num">' + pct(x.hv60, 0) + '</td>' : '<td class="num ' + (x.diff == null ? '' : x.diff <= 0 ? 'up' : x.diff > 0.2 ? 'down' : '') + '">' + pct(x.diff, 0, true) + '</td>') + '</tr>').join('') + '</tbody></table>';
  }

  function dayText(t) { if (!t) return '—'; const d = new Date((t + VN) * 1000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
  function updateLine() {
    if (isFut()) return;
    if (state.tab === 'pick') { setLine('Nhập nhận định về cổ phiếu, trang tính mã chứng quyền nào lời nhiều nhất và mất bao nhiêu nếu sai.'); return; }
    if (state.tab === 'study') { setLine('Đo trên giá quá khứ: mua theo từng kiểu rồi giữ vài phiên thì lãi hay lỗ, sau phí và thuế.'); return; }
    const x = state.extra.length;
    const old = state.termsBy !== 'vnd' && state.termsBy !== 'ssi' && state.termsBy !== 'wait';
    if (state.termsBy === 'wait') { setLine('Đang lấy điều khoản mới từ VNDirect…'); return; }
    setLine((old ? 'Chưa lấy được điều khoản mới từ VNDirect, đang dùng bảng ngày ' + W.fmtDate(state.termsDate) + ': mã niêm yết hoặc điều chỉnh sau ngày đó có thể thiếu hoặc sai' : 'Điều khoản ngày ' + W.fmtDate(state.termsDate) + (state.pasted ? ', có số bạn dán hôm nay' : '')) + (x ? '. Có ' + x + ' mã mới chưa có giá thực hiện (' + state.extra.slice(0, 3).map((e) => e.sym).join(', ') + (x > 3 ? '…' : '') + '): bấm Cập nhật số liệu.' : '. Bấm một dòng để xem chi tiết và tính kịch bản.'));
  }
  function setLine(t) { $('cwp-line').textContent = t; }
  function setStatus(kind, text) { $('status-dot').className = 'dot ' + (kind === 'ok' ? 'ok' : kind === 'error' ? 'error' : 'loading'); $('status-text').textContent = text; }
  function notice(t) { $('notice-text').textContent = t; $('notice').hidden = false; }

  // ---------- Hộp chi tiết ----------
  const charts = {};
  let calc = null;
  function row(sym) { return state.rows.find((r) => r.sym === sym); }
  function openDetail(sym) {
    const r = row(sym);
    if (!r) { if (state.at) { state.detail = null; notice('Không có chứng quyền ' + sym + ' trong danh sách đang niêm yết.'); } return; }
    state.detail = sym;
    calc = { buy: r.price || Math.max(10, Math.round((r.theo || 10) / 10) * 10), qty: 10000, vol: Math.round((r.ivWeak || r.iv == null ? r.sigma || 0.35 : r.iv) * 1000) / 10, target: r.S ? Math.round(r.S * 1.1 / 50) * 50 : r.strike, after: Math.min(30, Math.max(1, r.days - 1)) };
    renderDetail();
    const d = $('cwp-detail');
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    drawCharts();
    renderTable();
  }
  function closeDetail() { state.detail = null; Object.keys(charts).forEach((k) => { charts[k].destroy(); delete charts[k]; }); $('cwp-detail').innerHTML = ''; renderTable(); }
  function step(dir) {
    const l = state.shown, i = l.findIndex((r) => r.sym === state.detail); if (i < 0 || !l.length) return;
    openDetail(l[(i + dir + l.length) % l.length].sym);
  }
  function statHtml(r) {
    const c = (l, v, t) => '<div' + (t ? ' title="' + esc(t) + '"' : '') + '><span>' + l + '</span><b>' + v + '</b></div>';
    return c('Giá cơ sở', '<i class="' + cls(r.underChg) + '">' + num(r.S) + '</i>') + c('Giá thực hiện', num(r.strike)) + c('Tỷ lệ', num(r.ratio, r.ratio % 1 ? 4 : 0) + ':1') + c('Trạng thái', stateTag(r.state)) +
      c('Giao dịch cuối', dateShort(r.last), 'Đáo hạn ' + W.fmtDate(r.maturity)) + c('Còn lại', r.days + ' ngày') + c('Hòa vốn', num(r.breakeven), 'Giá cơ sở khi đáo hạn để hòa vốn') + c('Cần tăng', pct(r.toBreakeven, 1, true)) +
      c('Giá lý thuyết', num(r.theo), 'Black-Scholes, biến động lịch sử ' + pct(r.sigma, 0) + ', lãi suất ' + pct(cfg.rate, 1)) + c('So lý thuyết', r.ivWeak ? '—' : pct(r.diff, 0, true)) + c('Biến động ngụ ý', (r.ivWeak ? '≤ ' : '') + pct(r.iv, 0)) + c('Biến động lịch sử', pct(r.hv20, 0) + ' / ' + pct(r.hv60, 0), '20 phiên / 60 phiên') +
      c('Đòn bẩy hiệu dụng', r.effLev == null ? '—' : num(r.effLev, 1) + ' lần') + c('Delta', num(r.delta, 3)) + c('Gamma', r.gamma == null ? '—' : num(r.gamma * 1000, 3), 'Cho mỗi 1.000 đồng cổ phiếu') + c('Theta', r.thetaDay == null ? '—' : num(r.thetaDay, 1) + ' đ/ngày') +
      c('Vega', r.vega == null ? '—' : num(r.vega, 1) + ' đ', 'Khi biến động tăng 1 điểm %') + c('Giá trị nội tại', num(r.intrinsic)) + c('Giá trị thời gian', num(r.timeValue)) + c('Xác suất hòa vốn', pct(r.probBe, 0), 'Nếu giữ tới đáo hạn, theo mô hình');
  }
  function heldLine(r) {
    const b = isHeld(r.sym) && JH.badge(r.sym, r.price != null ? r.price / 1000 : null);
    return b ? '<p class="cwd-held ' + (b.up ? 'up' : 'down') + '">● ' + esc(b.tip) + '</p>' : '';
  }
  function priceHtml(r) { return '<b class="' + cls(r.chg) + '">' + num(r.price) + '</b><span class="' + cls(r.chg) + '">' + pct(r.chg, 1, true) + '</span><span class="dim">KL ' + num(r.vol) + (r.value ? ', ' + money(r.value) : '') + '</span>'; }
  function renderDetail() {
    const r = row(state.detail), alt = W.alternatives(state.rows, r.sym, 6);
    $('cwp-detail').innerHTML =
      '<div class="cwd-head"><div class="cwd-title"><h2 id="cwd-sym">' + r.sym + '</h2><span class="dim">Quyền mua ' + r.under + ', ' + esc(W.ISSUERS[r.issuer] || r.issuer) + '</span><div id="cwd-price" class="cwd-price">' + priceHtml(r) + '</div>' + heldLine(r) + '</div>' +
      '<div class="cwd-nav"><button type="button" class="cwd-x" id="cwd-star" aria-pressed="' + starred(r.sym) + '" title="Theo dõi mã này">' + (starred(r.sym) ? '★' : '☆') + '</button><button type="button" class="cwd-x" data-step="-1" aria-label="Mã phía trên">‹</button><button type="button" class="cwd-x" data-step="1" aria-label="Mã phía dưới">›</button><button type="button" class="cwd-x" data-close aria-label="Đóng">×</button></div></div>' +
      '<div class="cwd-grid"><div class="cwd-left"><div id="cwd-stats" class="cwd-stats">' + statHtml(r) + '</div><ul id="cwd-notes" class="cwd-notes">' + notesHtml(r) + '</ul>' +
      '<h3>Cảnh báo giá</h3><div id="cwd-alerts" class="cwd-alerts"></div>' +
      '<h3>So với chứng quyền ' + r.under + ' tương tự</h3><div class="table-scroll"><table class="board cwd-alt"><thead><tr><th>Mã</th><th class="num">Giá</th><th class="num">Thực hiện</th><th class="num">Còn</th><th class="num">Cần tăng</th><th class="num">Đòn bẩy</th><th class="num">BĐ ngụ ý</th></tr></thead><tbody>' +
      alt.map((a) => '<tr data-alt="' + a.sym + '" tabindex="0" class="' + (a.sym === r.sym ? 'active' : '') + '"><td><b class="sym">' + a.sym + '</b></td><td class="num">' + num(a.price) + '</td><td class="num">' + num(a.strike) + '</td><td class="num">' + a.days + '</td><td class="num">' + pct(a.toBreakeven, 1, true) + '</td><td class="num">' + (a.effLev == null ? '—' : num(a.effLev, 1)) + '</td><td class="num">' + pct(a.iv, 0) + '</td></tr>').join('') +
      '</tbody></table></div><p class="cwp-hint">Xếp từ mã có biến động ngụ ý thấp nhất (rẻ nhất) tới cao nhất.</p></div>' +
      '<div class="cwd-right"><h3>Máy tính kịch bản</h3><div class="cwd-form">' +
      inp('buy', 'Giá mua (đồng)', calc.buy, 10) + inp('qty', 'Số chứng quyền', calc.qty, 100) + inp('vol', 'Biến động (%)', calc.vol, 1) + inp('target', r.under + ' lên / xuống tới (đồng)', calc.target, 50) + inp('after', 'Sau số ngày', calc.after, 1) + '</div>' +
      '<div id="cwd-res" class="cwd-res"></div><h3>Lãi lỗ theo giá ' + r.under + '</h3><div id="cwd-payoff"></div><h3>Lãi lỗ theo giá và thời gian</h3><div class="table-scroll"><table id="cwd-matrix" class="cwd-matrix"></table></div>' +
      '<h3>Giá và biến động ngụ ý</h3><div id="cwd-hist"></div></div></div>' +
      '<div class="cwd-actions cwd-pad"><button type="button" class="btn btn-primary" id="cwd-cmp">' + (picker.has(r.sym) ? 'Bỏ khỏi so sánh' : 'Thêm vào so sánh') + '</button><button type="button" class="btn" data-go="chart">Đồ thị ' + r.under + '</button><button type="button" class="btn" data-go="over">Tổng quan ' + r.under + '</button>' +
      (VST.nav && VST.nav.open ? '<button type="button" class="btn" id="cwd-log" title="Mở Nhật ký lệnh, điền sẵn mã chứng quyền và giá hiện tại">' + (isHeld(r.sym) ? 'Ghi lệnh bán' : 'Ghi lệnh mua') + '</button>' : '') + '</div>';
    const d = $('cwp-detail');
    renderAlerts();
    $('cwd-star').addEventListener('click', function () { toggleStar(r.sym); this.textContent = starred(r.sym) ? '★' : '☆'; this.setAttribute('aria-pressed', starred(r.sym)); });
    $('cwd-cmp').addEventListener('click', function () { picker.toggle(r.sym); this.textContent = picker.has(r.sym) ? 'Bỏ khỏi so sánh' : 'Thêm vào so sánh'; });
    d.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => step(+b.dataset.step)));
    d.querySelectorAll('[data-alt]').forEach((b) => b.addEventListener('click', () => openDetail(b.dataset.alt)));
    // Nhật ký lệnh lưu giá chứng quyền theo nghìn đồng (bảng này tính bằng đồng).
    if ($('cwd-log')) $('cwd-log').addEventListener('click', function () { d.close(); VST.nav.open('journal.html?symbol=' + encodeURIComponent(r.sym) + '&side=' + (isHeld(r.sym) ? 'S' : 'B') + (r.price > 0 ? '&price=' + r.price / 1000 : '')); });
    d.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', function () { const s = r.under; d.close(); VST.nav.open((b.dataset.go === 'chart' ? 'dashboard' : 'overview') + '.html?symbol=' + s); }));
    d.querySelectorAll('[data-c]').forEach((i) => i.addEventListener('input', function () { const v = parseFloat(String(i.value).replace(',', '.')); if (v > 0) { calc[i.dataset.c] = v; renderCalc(); } }));
  }
  function inp(k, label, v, st) { return '<label class="cwp-f"><span>' + label + '</span><input class="input" type="number" inputmode="decimal" min="0" step="' + st + '" value="' + v + '" data-c="' + k + '"></label>'; }
  function notesHtml(r) { return W.notes(r).map((n) => '<li class="cwn-' + n.kind + '">' + esc(n.text) + '</li>').join(''); }
  function refreshDetailPrice() {
    const r = state.detail && row(state.detail); if (!r || !$('cwp-detail').open) return;
    $('cwd-price').innerHTML = priceHtml(r); $('cwd-stats').innerHTML = statHtml(r); $('cwd-notes').innerHTML = notesHtml(r);
  }
  function drawCharts() { renderCalc(); drawHistory(); }

  function renderCalc() {
    const r = row(state.detail); if (!r || !r.S) { $('cwd-res').innerHTML = '<p class="state-msg is-empty">Chưa có giá cổ phiếu cơ sở để tính.</p>'; return; }
    const now = Date.now(), sig = calc.vol / 100, cost = calc.buy * calc.qty;
    const left = Math.max(0, r.days - calc.after), est = W.theoAt(r, calc.target, left, sig, cfg.rate);
    const sell = est * calc.qty, fee = cost * cfg.fee + sell * (cfg.fee + cfg.tax), net = sell - cost - fee;
    const move = calc.target / r.S - 1, stock = cost * move;
    const kv = (l, v, c) => '<div><span>' + l + '</span><b class="' + (c || '') + '">' + v + '</b></div>';
    $('cwd-res').innerHTML = kv('Vốn bỏ ra', money(cost)) + kv('Giá CW ước tính', num(est) + ' đ') + kv('Lãi lỗ sau phí thuế', (net > 0 ? '+' : net < 0 ? '−' : '') + money(Math.abs(net)), cls(net)) + kv('Tỷ suất', pct(net / cost, 0, true), cls(net)) +
      kv('Nếu mua thẳng ' + r.under, (stock > 0 ? '+' : stock < 0 ? '−' : '') + money(Math.abs(stock)) + ' (' + pct(move, 1, true) + ')', cls(stock)) + kv('Mất tối đa', money(cost));
    // Đường lãi lỗ
    const p = W.payoff(r, calc.buy, r.S, 0.3, 60), be = r.strike + calc.buy * r.ratio;
    const nowLine = p.map((x) => { const v = W.theoAt(r, x.S, r.days, sig, cfg.rate); return v / calc.buy - 1; });
    const o = { h: 210, num: true, xs: p.map((x) => x.S / 1000), series: [
      { type: 'line', ys: nowLine.map((v) => Math.min(v, 6) * 100), cls: 'mch-b' }, { type: 'line', ys: p.map((x) => Math.min(x.pnl, 6) * 100), cls: 'mch-a' }],
    hlines: [{ y: 0, cls: 'mch-dim' }], vlines: [{ x: r.S / 1000, label: 'Hiện tại', cls: 'mch-dim' }, { x: be / 1000, label: 'Hòa vốn', cls: 'mch-ok' }],
    xFmt: (v) => num(v, v % 1 ? 1 : 0), yFmt: (v) => num(v) + '%', label: 'Lãi lỗ theo giá cơ sở',
    tip: (i) => '<b>' + r.under + ' ' + num(p[i].S) + '</b><span>Khi đáo hạn <i class="' + cls(p[i].pnl) + '">' + pct(p[i].pnl, 0, true) + '</i></span><span>Nếu ngay hôm nay <i class="' + cls(nowLine[i]) + '">' + pct(nowLine[i], 0, true) + '</i></span>' };
    if (charts.payoff) charts.payoff.update(o); else charts.payoff = VST.miniChart($('cwd-payoff'), o);
    if (!$('cwd-payoff').nextElementSibling.classList.contains('mch-legend')) $('cwd-payoff').insertAdjacentHTML('afterend', '<p class="mch-legend"><span class="mch-a">Khi đáo hạn</span><span class="mch-b">Nếu ngay hôm nay</span></p>');
    // Bảng giá × thời gian
    const moves = [0.2, 0.15, 0.1, 0.05, 0, -0.05, -0.1, -0.15], q = r.days, days = Array.from(new Set([0, Math.round(q / 4), Math.round(q / 2), Math.round(q * 3 / 4), q]));
    const m = W.scenario(r, { S: r.S, buy: calc.buy, sigma: sig, r: cfg.rate, now: now, moves: moves, days: days });
    $('cwd-matrix').innerHTML = '<thead><tr><th>' + r.under + '</th>' + days.map((d) => '<th>' + (d === 0 ? 'Hôm nay' : d === q ? 'Đáo hạn' : 'Sau ' + d + ' ngày') + '</th>').join('') + '</tr></thead><tbody>' +
      m.map((line, i) => '<tr><th>' + num(line[0].S / 1000, 2) + '<small class="' + cls(moves[i]) + '">' + pct(moves[i], 0, true) + '</small></th>' + line.map((c) => '<td style="--k:' + Math.round(Math.min(1, Math.abs(c.pnl)) * 46 + 4) + '%" class="' + (c.pnl >= 0 ? 'pos' : 'neg') + '" title="Giá chứng quyền ' + num(c.price) + ' đồng">' + pct(c.pnl, 0, true) + '</td>').join('') + '</tr>').join('') + '</tbody>';
  }
  function drawHistory() {
    const r = row(state.detail), b = state.bars[r.sym], el = $('cwd-hist');
    if (!b || !b.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có lịch sử giá.</p>'; return; }
    const h = W.ivHistory(r, b, state.under[r.under], cfg.rate);
    charts.hist = VST.miniChart(el, { h: 200, xs: h.map((x) => x.time), series: [{ type: 'line', ys: h.map((x) => x.price), cls: 'mch-a', area: true }, { type: 'line', ys: h.map((x) => (x.iv == null ? null : x.iv * 100)), cls: 'mch-b', axis: 'r', join: true }],
      hlines: r.hv60 ? [{ y: r.hv60 * 100, axis: 'r', cls: 'mch-dim', label: 'Biến động lịch sử', fit: true }] : [], xFmt: dayText, yFmt: (v) => num(v), rFmt: (v) => num(v) + '%', label: 'Lịch sử giá và biến động ngụ ý',
      tip: (i) => '<b>' + dayText(h[i].time) + '</b><span>Giá <i>' + num(h[i].price) + ' đ</i></span><span>' + r.under + ' <i>' + num(h[i].S) + '</i></span><span>Biến động ngụ ý <i>' + pct(h[i].iv, 0) + '</i></span><span>KL <i>' + num(h[i].vol) + '</i></span>' });
    el.insertAdjacentHTML('afterend', '<p class="mch-legend"><span class="mch-a">Giá chứng quyền</span><span class="mch-b">Biến động ngụ ý (trục phải)</span></p>');
  }

  // ---------- Cảnh báo giá (chỉ khi trang đang mở; giá CW theo đồng) ----------
  function saveAlerts() { try { localStorage.setItem(ALERTS, JSON.stringify(state.alerts)); } catch (e) { /* bỏ qua */ } }
  // Khung web (js/shell-alerts.js) cũng kiểm cảnh báo CW ở mọi trang → đọc lại khi danh sách đổi để không báo hai lần.
  window.addEventListener('storage', function (e) {
    if (e.key !== ALERTS) return;
    state.alerts = VST.priceAlerts.normalize(load(ALERTS));
    if (state.detail) renderAlerts();
  });
  function renderAlerts() {
    const el = $('cwd-alerts'), r = row(state.detail); if (!el || !r) return;
    const mine = state.alerts.filter((a) => a.symbol === r.sym || a.symbol === r.under);
    const text = (a) => a.symbol + ' ' + (a.op === 'gte' ? 'từ ' : 'dưới hoặc bằng ') + num(a.value) + ' đồng';
    el.innerHTML = '<div class="cwd-al-form"><select class="input" id="cwa-sym" aria-label="Mã"><option value="' + r.sym + '">' + r.sym + '</option><option value="' + r.under + '">' + r.under + '</option></select><select class="input" id="cwa-op" aria-label="Điều kiện"><option value="gte">Giá từ</option><option value="lte">Giá xuống tới</option></select><input class="input" id="cwa-val" type="number" inputmode="decimal" min="0" step="10" value="' + (r.price || '') + '" aria-label="Mức giá (đồng)"><button type="button" class="btn btn-sm" id="cwa-add">Đặt</button></div>' +
      (mine.length ? '<ul class="cwd-al-list">' + mine.map((a) => { const ex = !a.firedAt && VST.priceAlerts.expired && VST.priceAlerts.expired(a); return '<li class="' + (a.firedAt || ex ? 'dim' : '') + '">' + text(a) + (a.firedAt ? ', đã báo ở ' + num(a.firedPrice) : ex ? ', đã hết hạn' : a.until && VST.priceAlerts.untilText ? ', tới ' + VST.priceAlerts.untilText(a) : '') + '<button type="button" class="cwk-x" data-al="' + esc(a.id) + '" aria-label="Xóa cảnh báo">×</button></li>'; }).join('') + '</ul>' : '') + '<p class="cwp-hint">Báo ở bất kỳ trang nào của web đang mở, theo giá realtime, tới hết ngày giao dịch cuối của chứng quyền (' + dateShort(r.last) + ').</p>';
    $('cwa-sym').addEventListener('change', function () { $('cwa-val').value = (this.value === r.sym ? r.price : r.S) || ''; });
    $('cwa-add').addEventListener('click', function () {
      const a = VST.priceAlerts.clean({ symbol: $('cwa-sym').value, op: $('cwa-op').value, value: parseFloat($('cwa-val').value), created: Date.now() });
      if (!a) { notice('Nhập mức giá lớn hơn 0.'); return; }
      // Cảnh báo đặt ở hộp chứng quyền chỉ còn ý nghĩa tới hết ngày giao dịch cuối của chứng quyền (23:59 giờ VN).
      if (r.last && /^\d{4}-\d{2}-\d{2}$/.test(r.last)) a.until = Date.parse(r.last + 'T23:59:59Z') - 7 * 3600000;
      // Giá CW và cổ phiếu tính bằng đồng (thấp nhất 10 đồng). Gõ "1.250" theo kiểu Việt thì ô số hiểu là 1,25: báo lại thay vì đặt mức sai.
      if (a.value < 10) { notice('Mức giá tính bằng đồng, ví dụ 1250. Không dùng dấu chấm ngăn hàng nghìn.'); return; }
      if (state.alerts.filter((x) => !x.firedAt).length >= VST.priceAlerts.MAX) { notice('Đã có ' + VST.priceAlerts.MAX + ' cảnh báo. Xóa bớt rồi đặt lại.'); return; }
      state.alerts = VST.priceAlerts.normalize([a].concat(state.alerts)); saveAlerts(); renderAlerts();
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission();
    });
    el.querySelectorAll('[data-al]').forEach((b) => b.addEventListener('click', function () { state.alerts = state.alerts.filter((x) => x.id !== b.dataset.al); saveAlerts(); renderAlerts(); }));
  }
  function checkAlerts() {
    if (!state.alerts.some((a) => !a.firedAt && !(VST.priceAlerts.expired && VST.priceAlerts.expired(a)))) return;
    const px = {}; state.rows.forEach((r) => { if (r.price) px[r.sym] = r.price; if (r.S) px[r.under] = r.S; });
    let hit = false;
    state.alerts.forEach(function (a) {
      const p = px[a.symbol]; if (!p) return;
      if (VST.priceAlerts.check(a, state.lastPx[a.symbol] || null, { price: p })) {
        a.firedAt = Date.now(); a.firedPrice = p; hit = true;
        const t = a.symbol + ' đã ' + (a.op === 'gte' ? 'lên ' : 'xuống ') + num(p) + ' đồng (mức đặt ' + num(a.value) + ').';
        notice(t);
        try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Cảnh báo giá chứng quyền', { body: t }); } catch (e) { /* bỏ qua */ }
      }
      state.lastPx[a.symbol] = p;
    });
    if (hit) { saveAlerts(); if (state.detail) renderAlerts(); }
  }

  // ---------- Soạn bản tin ----------
  function bindNews() {
    let variant = 0;
    async function write() {
      const msg = $('cwb-msg'), box = $('cwb-text');
      msg.textContent = 'Đang tổng hợp số liệu…'; box.value = '';
      if (!state.at && !state.loading) refresh();
      while (state.loading) await new Promise((r) => setTimeout(r, 300));
      const ps = await futures.bulletin().catch(() => null);
      if (!state.session || !Object.keys(state.bars).length) { msg.textContent = 'Chưa tải được giá chứng quyền nên chưa viết được bản tin. Bấm Tải lại rồi thử lần nữa.'; return; }
      box.value = VST.cwBulletin.build({ session: state.session, rows: state.rows, history: VST.cwBulletin.history(state.bars), ps: ps }, { variant: variant }).text;
      msg.textContent = (phase().live || phase().id === 'lunch' ? 'Phiên hôm nay chưa kết thúc, số liệu còn thay đổi. ' : '') + (ps ? '' : 'Chưa tải được giá phái sinh nên bản tin chỉ có phần chứng quyền. ') + 'Sửa trực tiếp trong ô rồi bấm Sao chép.';
    }
    $('cwp-news-btn').addEventListener('click', function () { $('cwp-news').showModal(); write(); });
    $('cwb-next').addEventListener('click', function () { variant++; write(); });
    $('cwb-copy').addEventListener('click', async function () {
      const box = $('cwb-text'); let done = false;
      try { await navigator.clipboard.writeText(box.value); done = true; } catch (e) { box.focus(); box.select(); try { done = document.execCommand('copy'); } catch (x) { done = false; } }
      $('cwb-msg').textContent = done ? 'Đã sao chép bản tin.' : 'Trình duyệt chặn sao chép: bấm vào ô, Ctrl + A rồi Ctrl + C.';
    });
  }

  // ---------- Cập nhật điều khoản ----------
  let parsed = null;
  function bindTerms() {
    $('cwp-terms-btn').addEventListener('click', function () { $('cwt-text').value = ''; parsed = null; $('cwt-apply').disabled = true; $('cwt-msg').textContent = ''; termsNow(); $('cwp-terms').showModal(); });
    $('cwt-text').addEventListener('input', function () {
      const fu = VST.futures.parseSsi(this.value); // dán bảng phái sinh SSI: cập nhật khối lượng mở
      if (fu) { parsed = { futures: fu, count: 1 }; $('cwt-apply').disabled = false; $('cwt-msg').textContent = 'Đọc được khối lượng mở của ' + fu.contracts.length + ' hợp đồng VN30' + (fu.date ? ', bảng ngày ' + W.fmtDate(fu.date) : '') + '.' + (futures.hasOi(fu) ? ' Trang đã có số bằng hoặc mới hơn từ VNDirect nên giữ số đó.' : ''); return; }
      parsed = W.parsePaste(this.value);
      $('cwt-apply').disabled = !parsed.count;
      if (!parsed.count) { $('cwt-msg').textContent = this.value.trim() ? parsed.error : ''; return; }
      const k = Object.keys(parsed.terms), fresh = k.filter((s) => !state.terms[s]).length;
      const diff = k.filter((s) => state.terms[s] && (state.terms[s].strike !== parsed.terms[s].strike || Math.abs(state.terms[s].ratio - parsed.terms[s].ratio) > 1e-4)).length;
      $('cwt-msg').textContent = 'Đọc được ' + parsed.count + ' mã' + (parsed.date ? ' (phiên ' + W.fmtDate(parsed.date) + ')' : '') + ': ' + fresh + ' mã mới, ' + diff + ' mã đổi giá thực hiện hoặc tỷ lệ.' + (parsed.bad ? ' Bỏ qua ' + parsed.bad + ' dòng thiếu số.' : '');
    });
    $('cwt-apply').addEventListener('click', function () {
      if (!parsed || !parsed.count) return;
      if (parsed.futures) { futures.setSnapshot(parsed.futures); $('cwp-terms').close(); setTab('futures'); return; }
      // Lần dán trước chỉ gộp khi cùng ngày, để số dán cũ không mang ngày mới rồi đè số vừa lấy từ VNDirect.
      const date = parsed.date || isoToday(), old = state.custom && state.custom.date === date ? state.custom.terms : {};
      state.custom = { terms: Object.assign({}, old, parsed.terms), date: date };
      try { localStorage.setItem(TERMS, JSON.stringify(state.custom)); } catch (e) { notice('Trình duyệt hết chỗ lưu: bản cập nhật chỉ dùng được tới khi đóng trang.'); }
      $('cwp-terms').close(); useTerms(list.savedPick(state.custom)); state.extra = []; refresh();
    });
    $('cwt-reset').addEventListener('click', function () { state.custom = null; try { localStorage.removeItem(TERMS); } catch (e) { /* bỏ qua */ } useTerms(list.savedPick(null)); $('cwp-terms').close(); refresh(); });
  }
  function termsNow() { $('cwt-now').textContent = 'Trang tự lấy điều khoản chứng quyền và khối lượng mở phái sinh từ VNDirect. Đang dùng điều khoản ngày ' + W.fmtDate(state.termsDate) + ' (' + activeTerms().length + ' mã). Chỉ cần dán tay khi nguồn lỗi hoặc thiếu mã mới; số dán cũ hơn không đè lên số VNDirect.'; }
  function isoToday() { const d = new Date(Date.now() + VN * 1000); return d.toISOString().slice(0, 10); }

  function exportCsv() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([W.toCsv(state.shown)], { type: 'text/csv;charset=utf-8' }));
    a.download = 'chung-quyen-' + isoToday() + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify({ tab: state.tab, side: state.side, cols: state.cols, sort: state.sort, hv: state.hv, watch: state.watch })); } catch (e) { /* bỏ qua */ } }
});
