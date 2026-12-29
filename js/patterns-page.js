// Trang Quét mẫu hình (patterns.html): tải nến ngày cả sàn (chung bộ nhớ DailyBarCache với Lọc mã, RRG…), gửi từng lô vào
// Web Worker (js/pattern-worker.js) chạy VST.patterns, hiện kết quả dần, rồi tính thống kê từng mẫu trên cả thị trường.
// Trang có <html data-market="fx|cr|us"> dùng chung bộ máy này cho Forex & Vàng, Crypto, Thị Trường Mỹ (VST.markets).
// Bấm một mã → khung chi tiết: đồ thị có vẽ mẫu hình, mức tham khảo, xác suất trên chính mã (tải thêm 5 năm nến của mã đó).
// "Mở Đồ thị kỹ thuật" ghi hình vẽ vào localStorage vst.pattern.mark.v1 để trang đó vẽ lại (js/app.js, ChartView.setPatternMark).
VST.auth.guard().then(function (ctx) {
  const P = VST.patterns, PC = VST.patternChart;
  const M = VST.markets || null, MK = M ? M.current() : null;
  const cfg = VST.config.patterns, mc = cfg[MK ? MK.id : 'vn'];
  const uni = MK ? null : VST.universe;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const PAGE = document.documentElement.dataset.page || 'patterns';
  const KEY = 'vst.' + (MK ? MK.id + '-' : '') + 'patterns.v1';
  const STAT_KEY = KEY + '.stats';
  const MARK_KEY = 'vst.pattern.mark.v1';
  const UNIT = 1e6; // giá × KL → tỷ đồng (giá nghìn đồng) hoặc triệu USD
  const UNIT_LABEL = MK ? 'triệu USD' : 'tỷ';
  const EX = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  const VERDICT = { edge: 'Có lợi thế', weak: 'Nghiêng về có', none: 'Không rõ', against: 'Ngược kỳ vọng', few: 'Ít dữ liệu' };
  const CARD_STEP = 24, ROW_STEP = 150;

  // Mẫu dùng được ở thị trường này (tỷ giá ECB không có cao / thấp, khối lượng).
  const USABLE = P.LIST.filter((p) => !(MK && MK.id === 'fx' && (p.ohlc || p.vol)));
  const PRESETS = P.PRESETS.filter((x) => !x.ids || x.ids.some((id) => USABLE.some((p) => p.id === id)));
  const HAS_VOL = !MK || MK.hasVol;
  const DAYS = MK && MK.id === 'us' ? [400, 1130] : [420, 1130];

  const source = MK ? new VST.WorldSource(VST.config.globalAssets || []) : new VST.VndirectSource({ batchSize: cfg.batchSize });
  const display = (s) => (MK ? M.display(s) : s);
  const nameOf = (s) => (MK ? M.label(s).replace(/^.*? – /, '') : uni.info[s] ? uni.info[s].industry : '');
  const usSector = {};
  if (MK && MK.id === 'us' && VST.usUniverse) {
    const lab = {};
    VST.usUniverse.sectors.forEach((x) => { lab[x.id] = x.name; });
    VST.usUniverse.stocks.forEach((r) => { usSector[r[0]] = lab[r[3]] || ''; });
  }

  // Danh mục theo dõi của Đồ thị kỹ thuật (vst.board.v1), chỉ mã cổ phiếu trong 3 sàn.
  function watching() {
    const W = VST.watchlist, v = W ? read(W.KEY) : null;
    return new Set(W ? W.clean(v && Array.isArray(v.list) ? v.list : null, VST.config.boardSymbols || []).filter((s) => uni.info[s]) : []);
  }
  // Mã đang nắm theo Nhật ký lệnh của máy này (js/journal-holds.js; nạp xong thì cập nhật số mã và lọc lại).
  function holding() {
    const m = VST.journalHolds ? VST.journalHolds.get() : null;
    return new Set(m ? Object.keys(m).filter((s) => uni.info[s]) : []);
  }
  // Phạm vi. VN: tải cả ba sàn một lần rồi lọc tại chỗ; thị trường khác: mỗi nhóm là một danh sách mã, chọn nhóm lớn thì tải thêm.
  const SCOPES = MK
    ? MK.universes.map((u) => { const x = M.universe(MK, u.id); return { id: u.id, label: x.label, symbols: x.symbols, test: ((set) => (r) => set.has(r.s))(new Set(x.symbols)) }; })
    : [{ id: '', label: 'Toàn thị trường', test: null, count: uni.all.length }, { id: 'watch', label: '★ Danh mục theo dõi', count: watching().size, test: null }]
      .concat(VST.journalHolds ? [{ id: 'held', label: '● Mã đang nắm (Nhật ký lệnh)', count: holding().size, test: null }] : [])
      .concat(Object.keys(EX).filter((e) => uni.count[e] > 0).map((e) => ({ id: 'ex:' + e, label: 'Sàn ' + EX[e], count: uni.count[e], test: (r) => uni.info[r.s].exchange === e })))
      .concat(uni.sectors.map((s) => ({ id: s.id, label: s.name, count: s.symbols.length, test: (r) => uni.info[r.s].sector === s.name, sector: true })));
  const exRank = { hose: 0, hnx: 1, upcom: 2 };
  const ALL = MK ? null : uni.all.slice().sort((a, b) => exRank[uni.info[a].exchange] - exRank[uni.info[b].exchange]);

  const saved = read(KEY) || {};
  // Khung tuần dùng lại mọi câu chữ của khung ngày: "phiên" thành "tuần".
  const isW = () => state.tf === 'W';
  const T = (s) => (isW() ? s.replace(/phiên đang chạy/g, 'tuần đang chạy').replace(/[Nn]gày bất kỳ/g, (x) => (x[0] === 'N' ? 'Tuần bất kỳ' : 'tuần bất kỳ')).replace(/cùng ngày/g, 'cùng tuần').replace(/% ngày/g, '% tuần').replace(/phiên/g, 'tuần').replace(/Phiên/g, 'Tuần') : s);
  const frame = (bars) => { const c = P.columns(bars); return isW() ? P.weekly(c) : c; };
  const span = () => (isW() ? Math.max(state.days, DAYS[1]) : state.days); // tuần cần ít nhất 3 năm nến ngày
  const statKey = () => STAT_KEY + (isW() ? '.w' : '');
  const scanOpts = () => ({ minPct: mc.minPct * (isW() ? 2 : 1), year: isW() ? 52 : MK && MK.id === 'cr' ? 365 : 250, vol: HAS_VOL ? undefined : false });
  const oneOf = (v, list, def) => (list.indexOf(v) >= 0 ? v : def);
  const state = {
    tab: (/[?&]tab=(stats|sim)\b/.exec(location.search) || [0, 'scan'])[1],
    preset: PRESETS.some((x) => x.id === saved.preset) ? saved.preset : saved.preset === null ? null : 'trend',
    ids: new Set(Array.isArray(saved.ids) ? saved.ids.filter((id) => USABLE.some((p) => p.id === id)) : []),
    scope: SCOPES.some((x) => x.id === saved.scope) ? saved.scope : MK ? { fx: 'all', cr: 'top40', us: 'ndx' }[MK.id] : SCOPES[0].id,
    within: oneOf(saved.within, [1, 3, 5, 10], 3),
    forming: saved.forming !== false,
    onlyForming: !!saved.onlyForming,
    live: saved.live !== false,
    edge: !!saved.edge,
    liq: mc.liq ? oneOf(saved.liq, mc.liq, mc.defLiq) : 0,
    onlyNew: false, seen: null, mySets: P.saved.clean(read(KEY + '.sets')),
    conf: saved.conf >= 0 && saved.conf <= 90 ? +saved.conf : 0,
    days: oneOf(saved.days, DAYS, DAYS[0]), tf: saved.tf === 'W' ? 'W' : 'D',
    view: saved.view === 'cards' ? 'cards' : 'table',
    sort: saved.sort && typeof saved.sort.key === 'string' ? { key: saved.sort.key, dir: saved.sort.dir === 1 ? 1 : -1 } : { key: 'score', dir: -1 },
    h: oneOf(saved.h, P.HORIZONS, 10), sdir: saved.sdir === -1 ? -1 : 1, rg: oneOf(saved.rg, ['', 'up', 'dn'], ''), ssort: { key: 'edge', dir: -1 },
    rows: [], bySym: {}, cols: {}, failed: [], stats: null, statsLive: false,
    run: 0, loading: false, loaded: new Set(), loadedAt: 0,
    back: 0, cut: null, // nhìn lại ngày cũ: số phiên lùi và ngày cắt (ngày thứ mấy từ 1970)
    all: [], list: [], shown: 0, q: '', pq: '', // all: mọi mã khớp bộ lọc; list: phần đang hiện (có ô tìm q); pq: ô tìm mẫu
    sel: null, selHit: null, selPat: null, own: {},
  };
  if (state.preset) applyPreset(state.preset, true);
  if (!state.ids.size) USABLE.forEach((p) => state.ids.add(p.id));
  // Thống kê lần quét đầy đủ gần nhất: có điểm tin cậy ngay trong lúc chờ quét lại.
  useOldStats();
  function useOldStats() { const q = read(statKey()); state.stats = q && q.byId && q.base ? q : null; state.statsLive = false; }

  // Khung gọi khi mở trang với ?tab=… mà trang đã nạp sẵn.
  VST.pageNav = function (search) {
    const t = new URLSearchParams(search).get('tab');
    if (t === 'stats' || t === 'scan' || t === 'sim') setTab(t);
  };

  // ---------- Bộ lọc ----------

  function buildForm() {
    $('ptn-presets').innerHTML = PRESETS.map((x) => '<button type="button" data-preset="' + x.id + '">' + esc(x.label) + '</button>').join('');
    const opt = (s) => '<option value="' + esc(s.id) + '">' + esc(s.label) + ' (' + (s.count != null ? s.count : s.symbols.length) + ' mã)</option>';
    $('ptn-scope').innerHTML = MK ? SCOPES.map(opt).join('')
      : SCOPES.filter((s) => !s.sector).map(opt).join('') + '<optgroup label="Theo ngành">' + SCOPES.filter((s) => s.sector).map(opt).join('') + '</optgroup>';
    if (mc.liq) {
      $('ptn-liq-label').textContent = 'GTGD trung bình 20 phiên từ (' + UNIT_LABEL + ')';
      $('ptn-liq').innerHTML = mc.liq.map((v) => '<button type="button" data-v="' + v + '">' + (v ? v.toLocaleString('vi-VN') : 'Mọi mã') + '</button>').join('');
    } else $('ptn-liq').closest('.form-field').hidden = true;
    if (MK) {
      $('ptn-days').options[0].textContent = '1 năm (nhanh)';
      $('ptn-days').options[0].value = DAYS[0];
    }
    $('ptn-groups').innerHTML = P.GROUPS.map(function (g) {
      const list = USABLE.filter((p) => p.group === g.id);
      if (!list.length) return '';
      return '<details class="ptn-group" data-g="' + g.id + '"><summary><span class="ptn-ghead"><input type="checkbox" data-group="' + g.id + '" aria-label="Chọn cả nhóm ' + esc(g.label) + '"></span>' +
        '<span class="ptn-gname">' + esc(g.label) + '</span><span class="ptn-n" data-gn="' + g.id + '"></span></summary><div class="ptn-pats">' +
        list.map((p) => '<label class="ptn-pat" title="' + esc(p.desc) + '"><input type="checkbox" data-pat="' + p.id + '"><span class="ptn-pname">' + esc(p.label) + '</span>' + arrow(p.dir) +
          '<span class="ptn-n" data-pn="' + p.id + '"></span></label>').join('') + '</div></details>';
    }).join('');
  }

  // Tìm mẫu trong bộ lọc: chỉ ẩn / hiện, không đụng tới các mẫu đã tích. Xóa ô tìm thì các nhóm đóng mở như trước khi tìm.
  function findPats() {
    const box = $('ptn-groups'), on = !!state.pq.trim(), ids = P.findPatterns(state.pq, USABLE, (p) => T(p.label)), first = on && !box.classList.contains('finding');
    box.classList.toggle('finding', on);
    box.querySelectorAll('.ptn-pat').forEach((el) => { el.hidden = on && !ids.has(el.querySelector('[data-pat]').dataset.pat); });
    box.querySelectorAll('.ptn-group').forEach(function (g) {
      if (first) g.dataset.open = g.open ? '1' : '';
      g.hidden = on && !g.querySelector('.ptn-pat:not([hidden])');
      if (on) g.open = !g.hidden; else if (g.dataset.open !== undefined) { g.open = !!g.dataset.open; delete g.dataset.open; }
    });
    $('ptn-pq-note').hidden = !on;
    $('ptn-pq-note').textContent = !on ? '' : ids.size ? ids.size + ' mẫu khớp. Các mẫu đã tích khác vẫn giữ nguyên.' : 'Không có mẫu nào tên như vậy.';
  }

  // Nút kính lúp: bấm mở ô tìm, bấm lần nữa (hoặc Esc) thì xóa chữ và gấp lại.
  function finder(btn, input, key, apply, enter) {
    const b = $(btn), el = $(input);
    const toggle = function (open) {
      el.hidden = !open;
      b.setAttribute('aria-expanded', String(open));
      if (open) el.focus(); else if (state[key]) { el.value = state[key] = ''; apply(); }
    };
    b.addEventListener('click', () => toggle(el.hidden));
    el.addEventListener('input', function () { if (state[key] === el.value) return; state[key] = el.value; apply(); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toggle(false); b.focus(); }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); el.blur(); if (enter) enter(); }
    });
    return toggle;
  }
  let closeFind = null;

  function bind() {
    finder('ptn-pq-btn', 'ptn-pq', 'pq', findPats);
    closeFind = finder('ptn-rq-btn', 'ptn-rq', 'q', function () {
      if (state.q && !MK && VST.companyNames) VST.companyNames.load().then(() => { if (state.q && !state.list.length) show(); }, () => {});
      $('ptn-pane-scan').scrollTop = 0;
      show();
    }, () => { if (state.q.trim() && state.list.length) openSymbol(state.list[0].row.s, null, true); });
    $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });
    $('ptn-form').addEventListener('submit', (e) => e.preventDefault());
    $('ptn-toggle').addEventListener('click', function () { // điện thoại: mở / gấp phần lọc chi tiết
      const open = $('ptn-form').classList.toggle('open');
      this.textContent = open ? 'Gấp bộ lọc ▴' : 'Thêm bộ lọc ▾';
      this.setAttribute('aria-expanded', String(open));
    });
    $('ptn-presets').addEventListener('click', function (e) {
      const b = e.target.closest('[data-preset]');
      if (b) { applyPreset(b.dataset.preset); changed(); }
    });
    $('ptn-sets').addEventListener('click', function (e) {
      const x = e.target.closest('[data-del]'), b = e.target.closest('[data-set]');
      if (x) { state.mySets = P.saved.remove(state.mySets, x.dataset.del); write(KEY + '.sets', state.mySets); renderSets(); } else if (b) applySet(b.dataset.set);
    });
    $('ptn-save').addEventListener('click', function () {
      const q = P.saved.save(state.mySets, $('ptn-save-name').value, Object.assign({}, state, { ids: Array.from(state.ids) }));
      $('ptn-save-msg').textContent = q.error || 'Đã lưu.';
      if (q.error) return;
      state.mySets = q.list; $('ptn-save-name').value = '';
      write(KEY + '.sets', q.list); renderSets();
    });
    $('ptn-save-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('ptn-save').click(); } });
    box0('ptn-new', 'onlyNew', (v) => { if (v) { state.within0 = state.within; state.within = 10; state.onlyForming = false; } else if (state.within0) { state.within = state.within0; state.within0 = 0; } });
    if (!MK && VST.journalHolds) VST.journalHolds.onChange(function () {
      const h = SCOPES.find((s) => s.id === 'held'), o = $('ptn-scope').querySelector('option[value="held"]');
      if (!h || !o) return;
      h.count = holding().size;
      o.textContent = h.label + ' (' + h.count + ' mã)';
      if (state.scope === 'held') changed();
    });
    $('ptn-scope').addEventListener('change', function () { state.scope = this.value; changed(); if (MK && scopeSymbols().some((s) => !state.loaded.has(s))) load(); });
    seg('ptn-within', (v) => { state.within = +v; state.onlyForming = false; changed(); });
    seg('ptn-tf', (v) => { if (v === state.tf) return; state.tf = v; useOldStats(); changed(); load(true); });
    seg('ptn-liq', (v) => { state.liq = +v; changed(); });
    seg('ptn-view', (v) => { state.view = v; changed(); });
    seg('ptn-h', (v) => { state.h = +v; changed(true); });
    seg('ptn-sdir', (v) => { state.sdir = +v; changed(true); });
    seg('ptn-rg', (v) => { state.rg = v; changed(true); });
    const box = box0;
    box('ptn-forming', 'forming', (v) => { if (!v) state.onlyForming = false; });
    box('ptn-only-forming', 'onlyForming', (v) => { if (v) state.forming = true; });
    box('ptn-live', 'live');
    box('ptn-edge', 'edge');
    $('ptn-conf').addEventListener('input', function () { state.conf = +this.value; $('ptn-conf-val').textContent = this.value; });
    $('ptn-conf').addEventListener('change', () => changed());
    $('ptn-back').addEventListener('change', function () { state.back = +this.value; changed(); rescan(); });
    $('ptn-main-note').addEventListener('click', (e) => { if (e.target.closest('button')) { state.back = 0; changed(); rescan(); } });
    $('ptn-days').addEventListener('change', function () { state.days = +this.value; changed(); load(true); });
    $('ptn-groups').addEventListener('change', function (e) {
      const t = e.target;
      if (t.dataset.pat) { if (t.checked) state.ids.add(t.dataset.pat); else state.ids.delete(t.dataset.pat); } else if (t.dataset.group) {
        USABLE.filter((p) => p.group === t.dataset.group).forEach((p) => { if (t.checked) state.ids.add(p.id); else state.ids.delete(p.id); });
      } else return;
      state.preset = null;
      changed();
    });
    $('ptn-groups').addEventListener('click', (e) => { if (e.target.dataset.group) e.stopPropagation(); });
    $('ptn-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
    $('ptn-reload').addEventListener('click', () => load(true));
    $('ptn-export').addEventListener('click', exportCsv);
    $('ptn-more').addEventListener('click', () => more());
    $('ptn-thead').addEventListener('click', function (e) {
      const th = e.target.closest('[data-sort]');
      if (!th) return;
      const k = th.dataset.sort;
      state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: k === 'symbol' || k === 'when' ? 1 : -1 };
      changed();
    });
    const pick = function (e) {
      const el = e.target.closest('[data-sym]');
      if (el) openSymbol(el.dataset.sym, null, true);
    };
    $('ptn-tbody').addEventListener('click', pick);
    $('ptn-cards').addEventListener('click', pick);
    $('ptn-stats-head').addEventListener('click', function (e) {
      const th = e.target.closest('[data-sort]');
      if (!th) return;
      const k = th.dataset.sort;
      state.ssort = state.ssort.key === k ? { key: k, dir: -state.ssort.dir } : { key: k, dir: k === 'label' ? 1 : -1 };
      renderStats();
    });
    $('ptn-stats-body').addEventListener('click', function (e) {
      const tr = e.target.closest('[data-pid]');
      if (tr) openPattern(tr.dataset.pid, true);
    });
    $('ptn-detail').addEventListener('click', onDetail);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('ptn-detail').classList.remove('open'); });
    // Phím ↑ ↓ chuyển mã trong danh sách khi không ở ô nhập.
    document.addEventListener('keydown', function (e) {
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.ctrlKey || e.altKey || e.metaKey || state.tab !== 'scan' || !state.sel) return;
      if (e.target.closest && e.target.closest('input, select, textarea, [contenteditable]')) return;
      const i = state.list.findIndex((x) => x.row.s === state.sel), n = state.list[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (i < 0 || !n) return;
      e.preventDefault();
      openSymbol(n.row.s, null, false);
      const el = document.querySelector('#ptn-pane-scan [data-sym="' + n.row.s + '"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    });
    let timer = 0;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(drawDetailChart, 150); });
  }

  function box0(id, key, fn) { $(id).addEventListener('change', function () { state[key] = this.checked; if (fn) fn(this.checked); changed(); }); }

  function renderSets() {
    $('ptn-sets').innerHTML = state.mySets.map((x) => '<span class="ptn-set"><button type="button" data-set="' + esc(x.name) + '">' + esc(x.name) + '</button><button type="button" data-del="' + esc(x.name) + '" aria-label="Xóa bộ lọc ' + esc(x.name) + '">×</button></span>').join('');
    $('ptn-sets').hidden = !state.mySets.length;
  }
  function applySet(name) {
    const x = state.mySets.find((q) => q.name === name);
    if (!x) return;
    const v = x.set, before = state.scope;
    state.ids = new Set(v.ids.filter((id) => USABLE.some((p) => p.id === id)));
    ['within', 'forming', 'onlyForming', 'live', 'edge', 'conf'].forEach((k) => { state[k] = v[k]; });
    if (mc.liq && mc.liq.indexOf(v.liq) >= 0) state.liq = v.liq;
    if (SCOPES.some((q) => q.id === v.scope)) state.scope = v.scope;
    state.preset = null; state.onlyNew = false;
    changed();
    if (MK && state.scope !== before && scopeSymbols().some((q) => !state.loaded.has(q))) load();
  }

  function seg(id, fn) {
    $(id).addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) fn(b.dataset.v); });
  }

  function applyPreset(id, quiet) {
    const x = PRESETS.find((q) => q.id === id);
    if (!x) return;
    state.preset = id;
    state.ids = new Set((x.ids || USABLE.map((p) => p.id)).filter((q) => USABLE.some((p) => p.id === q)));
    if (!quiet && id === 'candle') { state.within = Math.min(state.within, 3); }
  }

  function syncForm() {
    const on = (id, v) => $(id).querySelectorAll('button').forEach((b) => { const a = b.dataset.v === String(v); b.classList.toggle('active', a); b.setAttribute('aria-pressed', a); });
    $('ptn-presets').querySelectorAll('button').forEach((b) => { const a = b.dataset.preset === state.preset; b.classList.toggle('active', a); b.setAttribute('aria-pressed', a); });
    on('ptn-within', state.onlyForming ? '' : state.within); on('ptn-liq', state.liq); on('ptn-tf', state.tf);
    words(); on('ptn-view', state.view); on('ptn-h', state.h); on('ptn-sdir', state.sdir); on('ptn-rg', state.rg);
    $('ptn-scope').value = state.scope;
    $('ptn-days').value = String(state.days);
    $('ptn-back').value = String(state.back);
    $('ptn-forming').checked = state.forming; $('ptn-only-forming').checked = state.onlyForming; $('ptn-live').checked = state.live; $('ptn-edge').checked = state.edge;
    const nw = state.seen && state.seen.prev && !state.back;
    $('ptn-new').checked = state.onlyNew && nw; $('ptn-new').disabled = !nw;
    $('ptn-new-text').textContent = nw ? 'Chỉ tín hiệu mới từ sau ' + dayText(state.seen.prev).slice(0, 5) + ' (lần xem trước)' : 'Chỉ tín hiệu mới từ lần xem trước';
    $('ptn-conf').value = state.conf; $('ptn-conf-val').textContent = state.conf;
    $('ptn-groups').querySelectorAll('[data-pat]').forEach((c) => { c.checked = state.ids.has(c.dataset.pat); });
    $('ptn-groups').querySelectorAll('[data-group]').forEach(function (c) {
      const list = USABLE.filter((p) => p.group === c.dataset.group), k = list.filter((p) => state.ids.has(p.id)).length;
      c.checked = k === list.length;
      c.indeterminate = k > 0 && k < list.length;
    });
  }

  // Chữ tĩnh trong trang (nút, nhãn, chú thích) theo khung ngày / tuần.
  function words() {
    document.querySelectorAll('#ptn-within button, #ptn-h button, #ptn-liq-label, #ptn-back option, #ptn-groups .ptn-pat, #ptn-groups .ptn-pname').forEach(function (el) {
      const k = el.classList.contains('ptn-pat') ? 'title' : 'textContent';
      if (el.dataset.w === undefined) el.dataset.w = el[k] || '';
      el[k] = T(el.dataset.w);
    });
    $('ptn-days').closest('.form-field').hidden = isW();
  }

  function changed(statsOnly) {
    save();
    syncForm();
    if (statsOnly) renderStats();
    else { $('ptn-pane-scan').scrollTop = 0; render(); }
  }

  function setTab(t) {
    state.tab = t;
    document.querySelector('.ptn').dataset.tab = t;
    document.querySelector('.ptn').classList.toggle('has-sel', !!(state.sel || state.selPat));
    $('ptn-tabs').querySelectorAll('button').forEach((b) => { const a = b.dataset.tab === t; b.classList.toggle('active', a); b.setAttribute('aria-selected', a); });
    $('ptn-pane-scan').hidden = t !== 'scan';
    $('ptn-pane-stats').hidden = t !== 'stats';
    $('ptn-pane-sim').hidden = t !== 'sim';
    $('ptn-view').hidden = t !== 'scan';
    $('ptn-export').hidden = t !== 'scan';
    $('ptn-rq-btn').hidden = t !== 'scan';
    $('ptn-rq').hidden = t !== 'scan' || $('ptn-rq-btn').getAttribute('aria-expanded') !== 'true';
    if (t === 'stats') { renderStats(); if (!state.selPat) emptyDetail(); }
    if (t === 'sim') simView().show();
    summary();
    backNote();
    renderDetail();
  }

  // ---------- Tải và quét ----------

  function scopeSymbols() {
    if (!MK) return ALL;
    return SCOPES.find((s) => s.id === state.scope).symbols;
  }

  // Bộ chạy quét: Web Worker; không tạo được (trình duyệt cũ, chặn) thì chạy trên trang theo lô nhỏ.
  function engine(opts, onRows, onStats) {
    let w = null, local = null;
    const own = Array.prototype.find.call(document.scripts, (s) => /patterns-page\.js/.test(s.src));
    const v = own ? (own.src.split('?')[1] || '') : '';
    const useLocal = function () {
      local = P.session(opts);
    };
    const queue = []; // giữ các lô đã gửi để chạy lại trên trang nếu worker hỏng
    let dead = false;
    const drain = async function () {
      while (queue.length && !dead) {
        const m = queue.shift();
        if (m.type === 'finish') { onStats(local.finish()); continue; }
        if (m.type === 'sim') { let r = null; try { r = local.sim(m.cfg); } catch (e) { r = null; } answer(m.id, r); continue; }
        for (let i = 0; i < m.rows.length && !dead; i += 20) {
          onRows(local.rows(m.rows.slice(i, i + 20)));
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    };
    let running = null;
    const kick = () => { running = (running || Promise.resolve()).then(drain); };
    try {
      w = new Worker('js/pattern-worker.js' + (v ? '?' + v : ''));
      w.onmessage = function (e) {
        const m = e.data;
        if (dead) return;
        if (m.type === 'rows') { queue.shift(); onRows(m.rows); } else if (m.type === 'stats') { queue.shift(); onStats(m.stats); } else if (m.type === 'sim') { queue.shift(); answer(m.id, m.res); } else fail();
      };
      w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); fail(); };
      w.postMessage({ type: 'init', opts: opts });
    } catch (e) { w = null; useLocal(); }
    // Worker hỏng giữa chừng: thống kê phải tính lại từ đầu nên quét lại mọi lô đã gửi.
    const sent = [];
    function fail() {
      if (!w || dead) return;
      w.terminate(); w = null;
      useLocal();
      queue.length = 0;
      sent.forEach((m) => queue.push(m));
      kick();
    }
    // Chạy thử danh mục: mỗi lượt hỏi có số riêng; dừng bộ quét thì báo lỗi cho lượt đang chờ.
    const asks = new Map();
    let askNo = 0;
    function answer(id, res) { const p = asks.get(id); asks.delete(id); if (p) { if (res) p[0](res); else p[1](new Error('sim')); } }
    const send = function (m) {
      if (m.type === 'sim') { const k = sent.findIndex((x) => x.type === 'sim'); if (k >= 0) sent.splice(k, 1); }
      sent.push(m); queue.push(m);
      if (w) w.postMessage(m); else kick();
    };
    return { rows: (rows) => send({ type: 'rows', rows: rows }), finish: () => send({ type: 'finish' }),
      sim: (c) => new Promise((ok, no) => { const id = ++askNo; asks.set(id, [ok, no]); send({ type: 'sim', id: id, cfg: c }); }),
      stop: () => { dead = true; if (w) w.terminate(); Array.from(asks.keys()).forEach((id) => answer(id, null)); } };
  }

  // Tab Chạy thử (js/pattern-sim-view.js), chỉ dựng khi mở lần đầu.
  let sim = null, ixCache = null;
  function simView() {
    return sim || (sim = VST.PatternSimView($('ptn-pane-sim'), {
      MK: MK, patterns: USABLE, presets: PRESETS.filter((x) => x.ids), ids: () => state.ids, ready: () => !state.loading && state.rows.length > 0, loading: () => state.loading, days: span, unit: UNIT, week: isW, T: T,
      loadLong: () => { state.days = DAYS[DAYS.length - 1]; save(); syncForm(); load(true); },
      run: (c) => eng.sim(c), open: (s) => openSymbol(s, null, true), display: display, price: price, date: date, num: num, pct: pctText, tone: tone, read: read, write: write,
      index: function () {
        const code = MK ? MK.benchmark : 'VNINDEX';
        if (!code) return Promise.resolve(null);
        if (!ixCache) {
          ixCache = { p: source.getHistory(code, { label: 'Ngày', resolution: 'D', days: span() }).then((b) => { const c = frame(b); return { t: c.t, c: c.c }; }) };
          const mine = ixCache;
          mine.p.catch(() => { if (ixCache === mine) ixCache = null; });
        }
        return ixCache.p;
      },
    }));
  }

  let eng = null;
  async function load(force) {
    const run = ++state.run;
    ixCache = null;
    const symbols = scopeSymbols();
    const tf = { label: 'Ngày', resolution: 'D', days: span() };
    state.loading = true;
    state.rows = []; state.bySym = {}; state.cols = {}; state.failed = []; state.own = {}; state.loaded = new Set(); state.statsLive = false;
    $('notice').hidden = true;
    $('ptn-reload').disabled = true;
    setStatus('loading', 'Đang quét…');
    progress(0, symbols.length);
    render();
    const total = symbols.length;
    state.cut = null;
    const job = begin(run);
    // Chia đều để mọi lô đều đủ lớn cho DailyBarCache.
    const parts = Math.max(1, Math.round(total / cfg.chunk)), size = Math.ceil(total / parts);
    let done = 0, firstErr = null;
    const t0 = Date.now();
    for (let k = 0; k < total; k += size) {
      const chunk = symbols.slice(k, k + size);
      let res;
      try {
        res = await source.getHistoryBatch(chunk, tf, (d) => { if (run === state.run) progress(done + d, total); }, mc.batchSize);
      } catch (e) { res = {}; chunk.forEach((s) => { res[s] = { error: e }; }); }
      if (run !== state.run) return;
      done += chunk.length;
      progress(done, total);
      const out = [];
      chunk.forEach(function (s) {
        state.loaded.add(s);
        const b = res[s] && res[s].bars;
        if (!b || b.length < 60) { if (res[s] && res[s].error && !firstErr) firstErr = res[s].error; state.failed.push(s); return; }
        const c = frame(b);
        if (c.n < 60) { state.failed.push(s); return; }
        state.cols[s] = c;
        out.push([s, c]);
      });
      job.rows(out);
      // Chưa mã nào tải được, cả lô lỗi mạng / máy chủ và đã hỏng hơn 20 giây: dừng luôn, khỏi chờ tải hết hơn 1.500 mã chắc chắn cũng lỗi
      // (máy chủ chập chờn vài giây thì lô sau vẫn tải tiếp).
      const netDown = chunk.every((s) => res[s] && res[s].error && /^(timeout|network|http)$/.test(res[s].error.kind || ''));
      if (!Object.keys(state.cols).length && netDown && Date.now() - t0 >= 20000) break;
    }
    state.loadedAt = Date.now();
    if (!Object.keys(state.cols).length) {
      state.loading = false;
      $('ptn-progress').hidden = true;
      $('ptn-reload').disabled = false;
      setStatus('error', 'Lỗi tải dữ liệu');
      notice(messageOf(firstErr) + ' Bấm "Tải lại" để thử lại.');
      render();
      if (sim) sim.loaded();
      return;
    }
    job.end();
  }

  // Một lượt quét trên nến đã tải: { rows(lô), end() }. Nhìn lại ngày cũ thì cắt nến tới ngày đó trước khi quét, nên kết quả, thống kê và
  // điểm tin cậy đều chỉ biết những gì đã xảy ra tới hôm ấy.
  function begin(run) {
    if (eng) eng.stop();
    const total = scopeSymbols().length;
    const onRows = function (rows) {
      if (run !== state.run) return;
      rows.forEach(function (r) { if (r.ctx) { state.rows.push(r); state.bySym[r.s] = r; } });
      later();
    };
    const onStats = function (stats) {
      if (run !== state.run) return;
      if (!state.back && state.rows.length) { // mốc lần xem trước, để đánh dấu tín hiệu mới
        const k = KEY + (isW() ? '.w' : '') + '.seen';
        state.seen = P.seen(read(k), P.dayOf(state.rows.reduce((t, r) => Math.max(t, r.ctx.time), 0)));
        write(k, state.seen);
        syncForm();
      }
      if (stats && stats.symbols) {
        state.stats = stats; state.statsLive = true;
        if (!state.back) { stats.at = Date.now(); stats.days = span(); write(statKey(), stats); }
      }
      finish();
    };
    const mine = eng = engine(Object.assign(scanOpts(), { keep: cfg.keep, minValue: mc.statMin * UNIT, cuts: mc.cuts ? mc.cuts.map((x) => x * UNIT) : null }), onRows, onStats);
    return {
      rows: function (list) {
        if (state.back && state.cut == null) state.cut = P.cutDay(list.map((x) => x[1]), state.back);
        const out = state.back ? list.map((x) => [x[0], P.cutAt(x[1], state.cut)]).filter((x) => x[1].n >= 60) : list;
        if (out.length) mine.rows(out);
      },
      end: function () { $('ptn-progress-text').textContent = 'Đang tính thống kê từng mẫu…'; mine.finish(); },
    };

    function finish() {
      state.loading = false;
      $('ptn-progress').hidden = true;
      $('ptn-reload').disabled = false;
      setStatus('ok', state.back && state.cut != null ? 'Đang xem lại ' + (isW() ? 'tuần ' : 'ngày ') + dayText(state.cut) : 'Đã quét lúc ' + clock(state.loadedAt || Date.now()));
      if (state.failed.length > total * 0.2) notice('Có ' + state.failed.length + ' mã không tải được hoặc chưa đủ 60 ' + T('phiên') + ' nên không quét.');
      render();
      if (sim) sim.loaded();
    }
  }

  // Đổi mốc nhìn lại: quét lại trên nến đã tải, không tải thêm.
  function rescan() {
    const all = Object.keys(state.cols);
    if (state.loading || !all.length) { load(); return; }
    const run = ++state.run;
    state.rows = []; state.bySym = {}; state.own = {}; state.cut = null; state.loading = true;
    state.sel = null; state.selHit = null;
    if (state.back) { state.stats = null; state.statsLive = false; } else useOldStats();
    setStatus('loading', 'Đang quét lại…');
    $('ptn-reload').disabled = true;
    progress(1, 1);
    $('ptn-progress-text').textContent = 'Đang quét lại trên giá đã tải…';
    render();
    const job = begin(run);
    for (let k = 0; k < all.length; k += cfg.chunk) job.rows(all.slice(k, k + cfg.chunk).map((s) => [s, state.cols[s]]));
    job.end();
  }

  let lateT = 0;
  function later() { if (!lateT) lateT = setTimeout(() => { lateT = 0; render(true); }, 350); }

  function progress(done, total) {
    $('ptn-progress').hidden = false;
    $('ptn-progress-text').textContent = 'Đang tải nến ' + done.toLocaleString('vi-VN') + '/' + total.toLocaleString('vi-VN') + ' mã, quét tới đâu hiện tới đó…';
    $('ptn-progress-bar').style.width = (total ? (100 * done) / total : 0) + '%';
  }

  // ---------- Kết quả ----------

  function filter(over) {
    const scope = SCOPES.find((s) => s.id === state.scope);
    return Object.assign({
      ids: state.ids, dir: 0, within: state.within, forming: state.forming || state.onlyForming, signals: !state.onlyForming, live: state.live && !state.back, edge: state.edge, newer: state.onlyNew && !state.back && state.seen ? state.seen.prev : null,
      // Danh mục theo dõi: đọc một lần cho cả lượt lọc (không đọc lại bộ nhớ cho từng mã).
      minConf: state.conf, minValue: state.liq * UNIT, test: scope.id === 'watch' ? (function (set) { return (r) => set.has(r.s); })(watching())
        : scope.id === 'held' ? (function (set) { return (r) => set.has(r.s); })(holding()) : scope.test,
    }, over || {});
  }

  const SORTS = {
    symbol: (x) => display(x.row.s), score: (x) => x.score, when: (x) => (x.best.hit.forming ? 100 + Math.abs(x.best.hit.dist) : x.best.hit.ago),
    price: (x) => x.row.ctx.price, chg1: (x) => x.row.ctx.chg1, vol: (x) => x.row.ctx.volRatio, value: (x) => x.row.ctx.value20, hits: (x) => x.hits.length,
    after: (x) => { const q = afterOf(x.row.s, x.best.hit); return q ? q.ret : null; },
    hist: (x) => { const q = statOf(x.best.hit.id, 10); return q && q.up != null ? x.best.hit.dir * (q.up - 0.5) : null; },
  };

  function render(keep) {
    state.all = P.filterRows(state.rows, filter(), state.stats, mc.scale);
    const get = SORTS[state.sort.key] || SORTS.score, dir = state.sort.dir;
    state.all.sort(function (a, b) {
      const x = get(a), y = get(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
      const c = typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y;
      return dir * c || b.score - a.score || b.row.ctx.value20 - a.row.ctx.value20;
    });
    counts();
    show(keep);
  }

  // Vẽ phần khớp ô tìm của danh sách đã lọc (gõ tới đâu vẽ tới đó, không lọc lại cả thị trường).
  function show(keep) {
    state.list = P.findRows(state.all, state.q, { symbol: display, patterns: USABLE, label: (p) => T(p.label),
      name: (s) => (MK ? nameOf(s) + ' ' + (usSector[s] || '') : ((VST.companyNames && VST.companyNames.get(s)) || '') + ' ' + nameOf(s)) });
    summary();
    backNote();
    $('ptn-export').disabled = !state.list.length;
    $('ptn-table').hidden = state.view !== 'table';
    $('ptn-cards').hidden = state.view !== 'cards';
    if (state.view === 'table') head();
    const step = state.view === 'cards' ? CARD_STEP : ROW_STEP;
    const n = Math.max(step, keep ? state.shown : 0);
    state.shown = 0;
    $('ptn-tbody').innerHTML = ''; $('ptn-cards').innerHTML = '';
    if (!state.list.length) {
      // Chưa quét được mã nào (tải nến lỗi hết): nói đúng lý do thay vì gợi ý nới bộ lọc.
      const msg = state.loading ? 'Đang quét, kết quả sẽ hiện dần…'
        : !state.rows.length && state.failed.length ? 'Chưa tải được giá nến nên chưa quét được mã nào. Bấm "Tải lại" để thử lại.'
          : state.all.length ? noFind()
          : 'Không có mã nào khớp bộ lọc. Thử nới số ' + T('phiên') + ', hạ điểm tin cậy hoặc chọn thêm mẫu.';
      if (state.view === 'table') $('ptn-tbody').innerHTML = '<tr><td colspan="9" class="ptn-empty">' + msg + '</td></tr>';
      else $('ptn-cards').innerHTML = '<p class="ptn-empty">' + msg + '</p>';
      $('ptn-more').hidden = true;
    } else more(n);
    if (state.tab === 'stats') renderStats();
    if (!state.sel && !state.selPat) {
      if (state.list.length && window.matchMedia && window.matchMedia('(min-width: 1200px)').matches && state.tab === 'scan') openSymbol(state.list[0].row.s, null, false);
      else emptyDetail();
    } else if (state.sel && !state.loading) renderDetail();
  }

  // Ô tìm không ra: mã có quét nhưng bị bộ lọc loại thì nói rõ, vì người tìm dễ tưởng trang thiếu mã.
  function noFind() {
    const q = state.q.trim(), r = state.rows.find((x) => display(x.s).toLowerCase() === q.toLowerCase());
    return r ? 'Mã ' + esc(display(r.s)) + ' đã được quét nhưng không có mẫu nào khớp bộ lọc đang chọn.' : 'Không thấy “' + esc(q) + '” trong ' + state.all.length + ' mã đang lọc.';
  }

  // Số mã theo từng mẫu với các điều kiện khác giữ nguyên (không phụ thuộc mẫu đang chọn).
  function counts() {
    const n = {}, g = {};
    P.filterRows(state.rows, filter({ ids: null }), state.stats, mc.scale).forEach(function (x) {
      const seen = new Set();
      x.hits.forEach((q) => { n[q.hit.id] = (n[q.hit.id] || 0) + 1; seen.add(P.get(q.hit.id).group); });
      seen.forEach((id) => { g[id] = (g[id] || 0) + 1; });
    });
    $('ptn-groups').querySelectorAll('[data-pn]').forEach((el) => { el.textContent = n[el.dataset.pn] || '·'; });
    $('ptn-groups').querySelectorAll('[data-gn]').forEach((el) => { el.textContent = (g[el.dataset.gn] || 0) + ' mã'; });
  }

  function summary() {
    const el = $('ptn-summary');
    if (state.tab === 'stats' || state.tab === 'sim') {
      const s = state.stats;
      el.innerHTML = s ? 'Đếm trên <b>' + s.symbols.toLocaleString('vi-VN') + '</b> mã, từ ' + dayText(s.from) + ' đến ' + dayText(s.to) + (state.statsLive ? '' : ' · số của lần quét trước, đang tính lại') : 'Đang chờ quét xong để tính…';
      return;
    }
    const up = state.list.filter((x) => x.best.hit.dir > 0).length;
    const last = state.rows.reduce((t, r) => Math.max(t, r.ctx.time), 0);
    const live = isW() ? Date.now() / 86400000 - last / 86400 < 4.6 : !MK && VST.DailyBarCache && VST.DailyBarCache.live(Date.now());
    el.innerHTML = T([state.q.trim() ? 'Tìm “' + esc(state.q.trim()) + '”: <b>' + state.list.length + '</b> trong ' + state.all.length + ' mã' : '<b>' + state.list.length + '</b> mã khớp' + (state.list.length ? ' (' + up + ' báo tăng, ' + (state.list.length - up) + ' báo giảm)' : ''),
      'đã quét ' + state.rows.length.toLocaleString('vi-VN') + ' mã', state.statsLive && state.stats.regime && state.stats.regime.share != null ? num(state.stats.regime.share * 100, 0) + '% mã trên MA50' : '', last && !state.back ? 'dữ liệu đến ' + date(last) : '',
      live && !state.back ? (isW() ? 'tuần này chưa đóng, tín hiệu có thể đổi tới cuối tuần' : 'phiên đang chạy, tín hiệu có thể đổi tới lúc đóng cửa') : ''].filter(Boolean).join(' · '));
  }

  function head() {
    const cols = [['symbol', 'Mã'], ['hits', 'Mẫu hình'], ['when', 'Khi nào'], ['score', 'Tin cậy'], ['price', 'Giá', 'num'], ['chg1', '% ngày', 'num'],
      ['vol', 'KL/TB20', 'num ptn-hide-s', HAS_VOL], ['value', 'GTGD TB20', 'num ptn-hide-s', HAS_VOL], state.back ? ['after', 'Từ đó đến nay', 'num'] : ['hist', 'Tăng sau 10 phiên', 'num ptn-hide-s']];
    $('ptn-thead').innerHTML = T('<tr>' + cols.filter((c) => c[3] !== false).map(function (c) {
      const on = state.sort.key === c[0];
      return '<th class="' + (c[2] || '') + (on ? ' sorted' : '') + '" aria-sort="' + (on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none') + '"' +
        (c[0] === 'hist' ? ' title="Tỷ lệ mã tăng giá 10 phiên sau khi mẫu này xuất hiện, đếm trên cả thị trường"' : '') + '><button type="button" data-sort="' + c[0] + '">' + c[1] + (on ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
    }).join('') + '</tr>');
  }

  function more(n) {
    const step = state.view === 'cards' ? CARD_STEP : ROW_STEP;
    const next = state.list.slice(state.shown, state.shown + (n || step));
    if (state.view === 'table') $('ptn-tbody').insertAdjacentHTML('beforeend', T(next.map(rowHtml).join('')));
    else $('ptn-cards').insertAdjacentHTML('beforeend', T(next.map(cardHtml).join('')));
    state.shown += next.length;
    $('ptn-more').hidden = state.shown >= state.list.length;
    $('ptn-more').textContent = 'Xem thêm ' + Math.min(step, state.list.length - state.shown) + ' mã';
  }

  function tag(h, cls) {
    const p = P.get(h.id);
    return '<span class="ptn-tag ' + (h.dir > 0 ? 'up' : 'down') + (h.forming ? ' wait' : '') + (cls || '') + '" title="' + esc(p.label + (h.forming ? ' (đang hình thành)' : '') + '. ' + p.desc) + '">' + esc(p.label) + '</span>';
  }

  function isNew(h) { return !state.back && state.seen && state.seen.prev && !h.forming && P.dayOf(h.t) > state.seen.prev; }

  function whenText(h) {
    if (h.forming) return ['Chờ ' + (h.dir > 0 ? 'vượt' : 'thủng'), (h.dist > 0 ? 'còn ' : 'còn ') + num(Math.abs(h.dist) * 100, 1) + '%'];
    const a = h.ago === 0 ? 'Phiên cuối' : h.ago + ' phiên trước';
    if (!h.ago) return [a, ''];
    return [a, h.state === 'stop' ? 'đã chạm cắt lỗ' : h.state === 'target' ? 'đã chạm mục tiêu' : pctText(h.since * 100) + ' từ đó'];
  }

  function rowHtml(x) {
    const r = x.row, c = r.ctx, h = x.best.hit, w = whenText(h), q = statOf(h.id, 10);
    const tags = x.hits.slice(0, 2).map((y) => tag(y.hit)).join('') + (x.hits.length > 2 ? '<span class="ptn-tag more">+' + (x.hits.length - 2) + '</span>' : '') +
      (x.hits.some((y) => isNew(y.hit)) ? '<span class="ptn-tag new" title="Báo sau lần mở trang trước">Mới</span>' : '');
    return '<tr data-sym="' + esc(r.s) + '"' + (r.s === state.sel ? ' class="on"' : '') + '>' +
      '<td class="ptn-sym">' + esc(display(r.s)) + '<small>' + esc(MK ? usSector[r.s] || nameOf(r.s) : EX[uni.info[r.s].exchange] + ' · ' + nameOf(r.s)) + '</small></td>' +
      '<td><div class="ptn-tags">' + tags + '</div></td>' +
      '<td class="ptn-when">' + w[0] + (w[1] ? '<small>' + w[1] + '</small>' : '') + '</td>' +
      '<td><span class="ptn-score">' + meter(x.score) + x.score + '</span></td>' +
      '<td class="num">' + price(r.s, c.price) + '</td><td class="num ' + tone(c.chg1) + '">' + pctText(c.chg1) + '</td>' +
      (HAS_VOL ? '<td class="num ptn-hide-s">' + (c.volRatio == null ? '–' : num(c.volRatio, 1) + '×') + '</td><td class="num ptn-hide-s">' + num(c.value20 / UNIT, c.value20 / UNIT < 10 ? 1 : 0) + '</td>' : '') +
      (state.back ? afterCell(r.s, h) : '<td class="num ptn-hide-s">' + (q && q.n ? num(q.up * 100, 0) + '%' : '–') + '</td>') + '</tr>';
  }

  // Nhìn lại ngày cũ: giá mở cửa phiên sau ngày đó → giá đóng cửa mới nhất, và chạm mức nào trước.
  function afterOf(sym, h) {
    if (!state.back || state.cut == null || !state.cols[sym]) return null;
    return P.after(state.cols[sym], state.cut, h);
  }
  function afterCell(sym, h) {
    const q = afterOf(sym, h);
    if (!q) return '<td class="num">–</td>';
    return '<td class="num ' + tone(q.ret) + '">' + pctText(q.ret * 100) + (h && !h.forming && q.hit ? '<small class="ptn-hit">' + (q.hit === 'target' ? 'chạm mục tiêu' : h.dir > 0 ? 'chạm cắt lỗ' : 'hỏng mẫu') + '</small>' : '') + '</td>';
  }

  // Dòng tổng kết khi nhìn lại: các mã báo tăng của danh sách so với mua đều mọi mã đủ thanh khoản cùng ngày.
  function backNote() {
    const el = $('ptn-main-note');
    el.hidden = !state.back || state.tab !== 'scan';
    if (el.hidden) return;
    if (state.cut == null) { el.innerHTML = 'Đang quét lại…'; return; }
    const mean = (l) => l.reduce((a, v) => a + v, 0) / l.length;
    const mine = state.all.filter((x) => x.best.hit.dir > 0 && !x.best.hit.forming).map((x) => afterOf(x.row.s, x.best.hit)).filter(Boolean).map((q) => q.ret);
    const all = state.rows.filter((r) => !state.liq || r.ctx.value20 >= state.liq * UNIT).map((r) => afterOf(r.s, null)).filter(Boolean).map((q) => q.ret);
    const a = mine.length ? mean(mine) : null, b = all.length ? mean(all) : null;
    el.innerHTML = 'Xem như đang ở ' + (isW() ? 'tuần từ ' : 'ngày ') + '<b>' + dayText(state.cut) + '</b>, trang không biết gì về các phiên sau đó. ' +
      (a == null ? 'Danh sách này không có mã nào đã báo tăng. ' : 'Mua ' + mine.length + ' mã đã báo tăng ở phiên kế tiếp thì đến nay trung bình <b class="' + tone(a) + '">' + pctText(a * 100) + '</b>, ' + num((mine.filter((v) => v > 0).length / mine.length) * 100, 0) + '% số mã có lãi. ') +
      (b == null ? '' : 'Mua đều mọi mã cùng mức thanh khoản: <b class="' + tone(b) + '">' + pctText(b * 100) + '</b>. ') + 'Chưa trừ phí. <button type="button" class="btn btn-sm">Về hôm nay</button>';
    el.innerHTML = T(el.innerHTML);
  }

  function cardHtml(x) {
    const r = x.row, h = x.best.hit, w = whenText(h);
    return '<button type="button" class="ptn-card' + (r.s === state.sel ? ' on' : '') + '" data-sym="' + esc(r.s) + '">' +
      '<span class="ptn-card-top"><b>' + esc(display(r.s)) + '</b><span class="' + tone(r.ctx.chg1) + '">' + price(r.s, r.ctx.price) + ' ' + pctText(r.ctx.chg1) + '</span></span>' +
      PC.svg(state.cols[r.s], h, { w: 280, h: 130, mini: true }) +
      '<span class="ptn-card-sub">' + tag(h) + '<span>' + w[0] + ' · tin cậy ' + x.score + '</span></span></button>';
  }

  // ---------- Chi tiết một mã ----------

  function hitsOf(sym) {
    // Ưu tiên các mẫu khớp bộ lọc; mã mở từ nơi khác thì lấy mọi mẫu trong 10 phiên.
    const r = state.bySym[sym];
    if (!r) return [];
    const all = P.filterRows([r], { ids: null, within: cfg.keep, forming: true, signals: true }, state.stats, mc.scale)[0];
    const mine = state.list.find((x) => x.row.s === sym) || state.all.find((x) => x.row.s === sym);
    const list = mine ? mine.hits.slice() : [];
    (all ? all.hits : []).forEach((q) => { if (!list.some((y) => y.hit === q.hit)) list.push(q); });
    // Cùng một mẫu báo nhiều lần thì giữ lần đứng trước (khớp bộ lọc, điểm cao hơn).
    return list.filter((q, i) => list.findIndex((y) => y.hit.id === q.hit.id && !!y.hit.forming === !!q.hit.forming) === i).slice(0, 10);
  }

  function openSymbol(sym, key, overlay) {
    state.sel = sym; state.selHit = key; state.selPat = null;
    if (!document.querySelector('.ptn').classList.contains('has-sel')) { document.querySelector('.ptn').classList.add('has-sel'); if (state.tab === 'sim' && sim) setTimeout(() => sim.show(), 0); }
    document.querySelectorAll('#ptn-pane-scan [data-sym]').forEach((el) => el.classList.toggle('on', el.dataset.sym === sym));
    // Mở lớp phủ trước khi vẽ để biểu đồ đo đúng bề rộng (đang ẩn thì clientWidth = 0).
    if (overlay) $('ptn-detail').classList.add('open');
    renderDetail();
    $('ptn-detail').scrollTop = 0;
    loadOwn(sym);
  }

  const keyOf = (h) => h.id + ':' + h.t + (h.forming ? 'f' : '');
  function curHit() {
    const list = hitsOf(state.sel);
    return { list: list, cur: list.find((q) => keyOf(q.hit) === state.selHit) || list[0] };
  }

  function emptyDetail() {
    if (state.sel || state.selPat) return;
    $('ptn-detail').innerHTML = '<p class="ptn-empty">' + (state.tab === 'stats' ? 'Chọn một mẫu trong bảng để xem cách nhận diện và kết quả quá khứ.' : 'Chọn một mã để xem đồ thị có vẽ mẫu hình, mức tham khảo và xác suất trong quá khứ.') + '</p>';
  }

  function renderDetail() {
    if (state.selPat) { renderPattern(); return; }
    if (!state.sel) { emptyDetail(); return; }
    const sym = state.sel, r = state.bySym[sym];
    if (!r) return;
    const x = curHit(), c = r.ctx, box = $('ptn-detail');
    const headHtml = '<div class="ptn-dhead"><div><h2>' + esc(display(sym)) + '</h2><p>' + esc(MK ? nameOf(sym) : EX[uni.info[sym].exchange] + ' · ' + nameOf(sym)) + '</p></div>' +
      '<div class="ptn-dprice"><b class="' + tone(c.chg1) + '">' + price(sym, c.price) + '</b><span class="' + tone(c.chg1) + '">' + pctText(c.chg1) + '</span></div>' +
      '<button type="button" class="ptn-x" data-act="close" aria-label="Đóng">×</button></div>';
    if (!x.cur) { box.innerHTML = headHtml + '<p class="ptn-empty">Mã này không có mẫu hình nào trong 10 ' + T('phiên') + ' gần nhất.</p>' + acts(); return; }
    const h = x.cur.hit, p = P.get(h.id), w = whenText(h);
    const part = (lab, v, tip) => (v == null ? '' : '<div class="ptn-part" title="' + esc(tip) + '"><span>' + lab + '</span>' + meter(v) + '<b>' + v + '</b></div>');
    const lv = (lab, v, cls) => '<div>' + lab + '<b class="' + (cls || '') + '">' + v + '</b></div>';
    const pc = (v) => pctText((v / h.entry - 1) * 100);
    box.innerHTML = headHtml + T(
      '<div class="ptn-dtabs" role="group" aria-label="Các mẫu của mã">' + x.list.map((q) => '<button type="button" class="ptn-tag ' + (q.hit.dir > 0 ? 'up' : 'down') + (q.hit.forming ? ' wait' : '') +
        (q === x.cur ? ' on' : '') + '" aria-pressed="' + (q === x.cur) + '" data-hit="' + esc(keyOf(q.hit)) + '">' + esc(P.get(q.hit.id).label) + '</button>').join('') + '</div>' +
      '<div id="ptn-chart" class="ptn-chart"></div>' +
      '<p class="ptn-desc-p"><b>' + esc(p.label) + '</b>' + (h.forming ? ' (đang hình thành)' : (isW() ? ' tuần từ ' : ' ngày ') + date(h.t)) + (w[1] ? ', ' + w[1] : '') + '. ' + esc(p.desc) + (h.geo.label ? ' Lần này: ' + esc(h.geo.label) + '.' : '') + '</p>' +
      '<h3>Mức tham khảo theo hình</h3><div class="ptn-lv">' +
        lv(h.forming ? (h.dir > 0 ? 'Vượt' : 'Thủng') : 'Giá lúc báo', price(sym, h.entry)) + lv('Mục tiêu', price(sym, h.target), h.dir > 0 ? 'up' : 'down') + lv(h.dir > 0 ? 'Cắt lỗ' : 'Hỏng mẫu', price(sym, h.stop), h.dir > 0 ? 'down' : 'up') +
        lv('Lời / lỗ', num(h.rr, 1)) + '</div><p class="ptn-desc-p">Mục tiêu ' + pc(h.target) + ', ' + (h.dir > 0 ? 'cắt lỗ ' : 'mẫu hỏng ở ') + pc(h.stop) + '. Tính theo chiều cao mẫu và ATR, không phải khuyến nghị.</p>' +
      '<h3>Điểm tin cậy ' + x.cur.score + '/100</h3><div class="ptn-parts">' +
        part('Hình dạng', x.cur.parts.shape, 'Mẫu cân đối, rõ tới đâu (30%)') + part('Khối lượng', x.cur.parts.vol, 'Khối lượng phiên báo so với trung bình 20 phiên (25%)') +
        part('Xu hướng', x.cur.parts.trend, 'Giá và các đường trung bình có thuận chiều mẫu không (20%)') + part('Quá khứ cả thị trường', x.cur.parts.hist, '50 = ngang trung bình thị trường; cao hơn là từng tốt hơn (25%)') + '</div>' +
      '<h3>Xác suất trong quá khứ</h3><div id="ptn-prob">' + probHtml(sym, h) + '</div>') + acts();
    drawDetailChart();
  }

  function acts() {
    return '<div class="ptn-acts"><button type="button" class="btn btn-primary" data-act="chart">Mở Đồ thị kỹ thuật</button>' +
      (MK ? '' : '<button type="button" class="btn" data-act="overview">Tổng quan mã</button>') +
      (VST.watchlist ? (inWatch(state.sel) ? '<button type="button" class="btn" disabled>★ Đang theo dõi</button>'
        : '<button type="button" class="btn" data-act="watch">+ Theo dõi</button>') : '') + tradeActs() + '</div>';
  }
  // Cổ phiếu VN, mẫu tăng: đặt cảnh báo khi giá vượt điểm kích hoạt (mẫu đang hình thành) và ghi lệnh mua vào Nhật ký với mức của mẫu.
  const PA_KEY = 'vst.pricealerts.v1', PA_MAX = 50;
  function paList() { const v = read(PA_KEY); return Array.isArray(v) ? v : []; }
  function hasAlert(sym, v) { return paList().some((a) => a && a.symbol === sym && a.op === 'gte' && !a.firedAt && !(VST.priceAlerts && VST.priceAlerts.expired && VST.priceAlerts.expired(a)) && Math.abs(a.value - v) < 0.005); }
  function tradeActs() {
    const x = curHit(), h = x && x.cur && x.cur.hit, sym = state.sel;
    if (MK || !h || !(h.dir > 0) || !/^[A-Z0-9]{3}$/.test(sym || '') || !(h.entry > 0)) return '';
    const r2 = (v) => Math.round(v * 100) / 100, e = r2(h.entry);
    let out = '';
    if (h.forming) out += hasAlert(sym, e) ? '<button type="button" class="btn" disabled>Đã đặt báo vượt ' + price(sym, e) + '</button>'
      : '<button type="button" class="btn" data-act="alert" data-v="' + e + '" title="Báo (kèm âm báo) khi giá khớp lên từ điểm kích hoạt của mẫu">Báo khi vượt ' + price(sym, e) + '</button>';
    if (VST.nav) out += '<button type="button" class="btn" data-act="log" data-p="' + e + '" data-st="' + (h.stop > 0 ? r2(h.stop) : '') + '" data-tg="' + (h.target > 0 ? r2(h.target) : '') + '" title="Mở Nhật ký lệnh, điền sẵn giá ' + price(sym, e) + (h.stop > 0 ? ', cắt lỗ ' + price(sym, h.stop) : '') + (h.target > 0 ? ', mục tiêu ' + price(sym, h.target) : '') + ' của mẫu">Ghi lệnh mua</button>';
    return out;
  }
  function addAlert(sym, v, b) {
    const list = paList();
    if (!(v > 0) || hasAlert(sym, v)) { b.disabled = true; return; }
    if (list.length >= PA_MAX) { b.textContent = 'Đã đủ ' + PA_MAX + ' cảnh báo'; return; }
    const now = Date.now(), x = curHit();
    list.unshift({ id: sym + '-' + now, symbol: sym, op: 'gte', value: v, note: 'Mẫu ' + (x && x.cur ? P.get(x.cur.hit.id).label.toLowerCase() : 'hình') + ' (Quét mẫu hình)', created: now, firedAt: 0, firedPrice: 0 });
    if (!write(PA_KEY, list)) { b.textContent = 'Không lưu được'; return; }
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* bỏ qua */ }
    b.disabled = true;
    b.textContent = 'Đã đặt báo vượt ' + price(sym, v);
  }

  function drawDetailChart() {
    const el = $('ptn-chart');
    if (!el || !state.sel || !state.cols[state.sel]) return;
    const x = curHit();
    if (!x.cur) return;
    const o = state.own[state.sel], c = o && o.cols ? o.cols : state.cols[state.sel];
    const w = Math.round(el.clientWidth || 380);
    el.innerHTML = PC.svg(c, x.cur.hit, { w: w, h: Math.max(250, Math.min(360, Math.round(w * 0.66))), levels: true, dec: decimals(state.sel) });
  }

  // Bảng: sau 5 / 10 / 20 phiên, tỷ lệ tăng và lãi trung bình của mẫu trên chính mã, ngày bất kỳ của mã, và trên cả thị trường.
  function probHtml(sym, h) {
    const o = state.own[sym], mk = state.stats && state.stats.byId[h.id];
    const cell = (q) => (q && q.n ? '<b>' + num(q.up * 100, 0) + '%</b> <small>' + pctText(q.avg * 100) + '</small>' : '–');
    const line = (lab, get) => '<tr><td>' + lab + '</td>' + P.HORIZONS.map((k) => '<td class="num">' + get(k) + '</td>').join('') + '</tr>';
    let html = '<table class="board ptn-prob"><thead><tr><th>Tỷ lệ tăng, lãi TB</th>' + P.HORIZONS.map((k) => '<th class="num">' + k + ' phiên</th>').join('') + '</tr></thead><tbody>';
    let past = '';
    if (o && o.stats) {
      const s = o.stats.byId[h.id];
      html += line(esc(display(sym)) + ', sau mẫu này', (k) => cell(s && s.h[k])) + line(esc(display(sym)) + ', ngày bất kỳ', (k) => cell(o.stats.base[k]));
      const n = s ? s.h[5].n : 0;
      past = '<p class="ptn-desc-p">' + (n ? 'Mẫu này đã xuất hiện <b>' + s.n + ' lần</b> trên ' + esc(display(sym)) + ' từ ' + date(o.stats.from) + (n < 10 ? ', quá ít để tin vào tỷ lệ riêng của mã; nên nhìn dòng cả thị trường.' : '.')
        : 'Chưa từng thấy mẫu này trên ' + esc(display(sym)) + ' từ ' + date(o.stats.from) + '.') + '</p>' + pastHtml(o, h);
    } else html += '<tr><td colspan="4" class="dim">' + (o && o.error ? esc(o.error) : 'Đang tải 5 năm nến của ' + esc(display(sym)) + '…') + '</td></tr>';
    if (mk) html += line('Cả thị trường, sau mẫu này', (k) => cell(mk.h[k])) + line('Cả thị trường, ngày bất kỳ', (k) => cell(state.stats.base[k]));
    return html + '</tbody></table>' + past + (mk ? '<p class="ptn-desc-p">' + verdictText(h.id, mk) + '</p>' : '');
  }

  function pastHtml(o, h) {
    const ev = o.events.filter((e) => e.id === h.id && e.r10 != null).slice(-8).reverse();
    return ev.length ? '<div class="ptn-past" title="Lãi lỗ 10 phiên sau các lần gần đây">' + ev.map((e) => '<span>' + date(e.t).slice(0, 5) + '/' + date(e.t).slice(8) + ' <b class="' + tone(e.r10) + '">' + pctText(e.r10 * 100) + '</b></span>').join('') + '</div>' : '';
  }

  function verdictText(id, mk) {
    const p = P.get(id), q = mk.h[10], v = P.verdict(id, mk, 10);
    if (v === 'few') return 'Cả thị trường mới có ' + q.n + ' lần đếm được, chưa đủ để kết luận.';
    const a = 'Sau 10 phiên, mã có mẫu này ' + (q.ex >= 0 ? 'hơn' : 'kém') + ' trung bình các mã cùng ngày ' + num(Math.abs(q.ex) * 100, 2) + ' điểm %. ';
    return a + ({
      edge: 'Chênh lệch này đủ lớn so với độ nhiễu và giữ được ở cả hai nửa thời gian.',
      weak: 'Chênh lệch nghiêng về phía ' + (p.dir > 0 ? 'mua' : 'bán') + ' nhưng chưa chắc.',
      none: 'Chênh lệch nằm trong mức nhiễu, mẫu này không tự nó tạo lợi thế.',
      against: 'Thực tế đi ngược điều sách vở nói, đừng dùng riêng mẫu này.',
    })[v] + nowText(mk);
  }

  // Kết quả của mẫu trong đúng trạng thái thị trường hiện nay.
  function nowText(mk) {
    const g = state.stats && state.stats.regime, x = g && g.now && mk.rg && mk.rg[g.now][10];
    if (!x) return '';
    return ' Hiện ' + num(g.share * 100, 0) + '% mã trên MA50 (thị trường ' + (g.now === 'up' ? 'tốt' : 'xấu') + ')' + (x.n < 30 ? '; mẫu này mới có ' + x.n + ' lần trong hoàn cảnh như vậy.' : '; trong hoàn cảnh như vậy mẫu này ' + (x.ex >= 0 ? 'hơn' : 'kém') + ' trung bình ' + num(Math.abs(x.ex) * 100, 2) + ' điểm % (' + num(x.n, 0) + ' lần).');
  }

  async function loadOwn(sym) {
    if (state.own[sym]) return;
    const o = state.own[sym] = { loading: true };
    let bars = null;
    try {
      bars = await source.getHistory(sym, { label: 'Ngày', resolution: 'D', days: cfg.longDays });
    } catch (e) {
      const c = state.cols[sym]; // lỗi thì đếm trên phần nến đã có
      if (c) { fill(c); o.error = null; } else o.error = messageOf(e);
      refresh();
      return;
    }
    fill(frame(bars));
    refresh();
    function fill(cols) {
      const res = P.scan(state.back && state.cut != null ? P.cutAt(cols, state.cut) : cols, scanOpts());
      o.stats = P.ownStats(res);
      o.events = res.events.map((e) => ({ id: e.id, t: cols.t[e.i], r10: P.forward(res.d, e.i, 10) }));
      o.cols = cols;
      o.loading = false;
    }
    function refresh() {
      if (state.sel !== sym || state.selPat) return;
      const x = curHit(), el = $('ptn-prob');
      if (el && x.cur) el.innerHTML = T(probHtml(sym, x.cur.hit));
      drawDetailChart();
    }
  }

  function onDetail(e) {
    const hit = e.target.closest('[data-hit]');
    if (hit) { state.selHit = hit.dataset.hit; renderDetail(); return; }
    const s = e.target.closest('[data-sym]');
    if (s) { openSymbol(s.dataset.sym, null, true); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'close') $('ptn-detail').classList.remove('open');
    else if (a === 'chart') openChart();
    else if (a === 'overview') VST.nav.open('overview.html?symbol=' + encodeURIComponent(state.sel));
    else if (a === 'watch') addWatch(state.sel, b);
    else if (a === 'alert') addAlert(state.sel, +b.dataset.v, b);
    else if (a === 'log') VST.nav.open('journal.html?symbol=' + encodeURIComponent(state.sel) + '&side=B&price=' + b.dataset.p + (b.dataset.st ? '&stop=' + b.dataset.st : '') + (b.dataset.tg ? '&target=' + b.dataset.tg : ''));
    else if (a === 'sim') {
      const id = state.selPat;
      $('ptn-detail').classList.remove('open');
      simView().reset(id);
      setTab('sim');
    } else if (a === 'only') {
      state.ids = new Set([state.selPat]); state.preset = null; state.selPat = null; state.onlyForming = false; state.forming = true; state.edge = false; state.conf = 0;
      if (state.within < 5) state.within = 5;
      $('ptn-detail').classList.remove('open');
      closeFind(false);
      setTab('scan'); changed();
    }
  }

  function openChart() {
    const x = curHit();
    if (x.cur) {
      const h = x.cur.hit;
      write(MARK_KEY, P.markOf(state.sel, h, isW() ? (state.own[state.sel] && state.own[state.sel].cols) || state.cols[state.sel] : null));
    }
    VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(state.sel));
  }

  // Mã đã có trong danh mục theo dõi chung chưa (mọi thị trường, không lọc theo sàn VN).
  function inWatch(sym) {
    const W = VST.watchlist, v = W ? read(W.KEY) : null;
    return !!W && W.clean(v && Array.isArray(v.list) ? v.list : null, VST.config.boardSymbols || []).indexOf(sym) >= 0;
  }
  function addWatch(sym, btn) {
    const W = VST.watchlist, v = read(W.KEY);
    const r = W.addMany(W.clean(v && Array.isArray(v.list) ? v.list : null, VST.config.boardSymbols || []), [sym]);
    if (r.added.length) write(W.KEY, { list: r.list });
    btn.textContent = r.added.length ? 'Đã thêm' : r.skipped ? 'Đã có sẵn' : 'Danh mục đầy';
    btn.disabled = true;
  }

  // ---------- Thống kê từng mẫu ----------

  function statOf(id, h) { const s = state.stats && state.stats.byId[id]; return s ? s.h[h] : null; }

  function renderStats() {
    const s = state.stats, h = state.h, dir = state.sdir;
    const cols = [['label', 'Mẫu hình'], ['n', 'Số lần', 'num'], ['up', 'Tỷ lệ tăng', 'num'], ['avg', 'Lãi TB', 'num ptn-hide-s'], ['ex', 'Hơn thị trường', 'num'], ['t', 'Độ chắc (t)', 'num ptn-hide-s'], ['edge', 'Đánh giá']];
    $('ptn-stats-head').innerHTML = '<tr>' + cols.map(function (c) {
      const on = state.ssort.key === c[0];
      return '<th class="' + (c[2] || '') + (on ? ' sorted' : '') + '"><button type="button" data-sort="' + c[0] + '">' + c[1] + (on ? (state.ssort.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
    }).join('') + '</tr>';
    if (!s) {
      $('ptn-stats-note').innerHTML = 'Cần quét xong cả danh sách mới đếm được. Xin chờ thanh tiến trình chạy hết.';
      $('ptn-stats-body').innerHTML = '<tr><td colspan="7" class="ptn-empty">Đang quét…</td></tr>';
      return;
    }
    const rg = s.baseRg && state.rg ? state.rg : '';
    $('ptn-rg').hidden = !s.baseRg;
    const b = rg ? s.baseRg[rg][h] : s.base[h];
    if (!b.n) {
      $('ptn-stats-note').innerHTML = 'Trong thời gian đã tải chưa có ngày nào thị trường ' + (rg === 'up' ? 'tốt' : 'xấu') + '. Chọn dữ liệu 3 năm ở Bộ lọc để có đủ cả hai giai đoạn.';
      $('ptn-stats-body').innerHTML = '<tr><td colspan="7" class="ptn-empty">Chưa có số liệu.</td></tr>';
      return;
    }
    $('ptn-stats-note').innerHTML = T((rg ? 'Chỉ tính các ngày thị trường <b>' + (rg === 'up' ? 'tốt</b> (ít nhất nửa số mã trên MA50)' : 'xấu</b> (dưới nửa số mã trên MA50)') + ', có ' + s.regime[rg] + ' phiên như vậy. ' : '') + 'Mỗi lần mẫu xuất hiện: giả định mua giá mở cửa phiên sau, bán giá đóng cửa sau <b>' + h + ' phiên</b>, chưa trừ phí. Mua đại một mã bất kỳ trong thời gian này: <b>' + num(b.up * 100, 1) + '%</b> số lần tăng, lãi trung bình <b>' + pctText(b.avg * 100) +
      '</b>. Cột "Hơn thị trường" so với trung bình các mã cùng ngày nên đã loại phần cả thị trường cùng lên. Chỉ đếm mã đủ thanh khoản' + (mc.statMin ? ' (GTGD từ ' + mc.statMin + ' ' + UNIT_LABEL + ')' : '') +
      '. Độ chắc từ 2 trở lên mới đáng để ý; thử ' + USABLE.length + ' mẫu thì vài mẫu vẫn vượt 2 do may rủi.' + confHtml(s, h));
    const rank = { edge: 4, weak: 3, none: 2, against: 1, few: 0 };
    const rows = USABLE.filter((p) => p.dir === dir).map(function (p) {
      const x0 = s.byId[p.id], x = x0 && rg ? { h: x0.rg[rg] } : x0, q = x && x.h[h];
      const v = P.verdict(p.id, x, h);
      return { p: p, q: q, v: v, label: p.label, n: q ? q.n : 0, up: q && q.n ? dir * q.up : null, avg: q && q.n ? dir * q.avg : null, ex: q && q.n ? dir * q.ex : null, t: q && q.t != null ? dir * q.t : null,
        edge: rank[v] * 1000 + (q && q.t != null ? dir * q.t : -99) };
    });
    const k = state.ssort.key, sd = state.ssort.dir;
    rows.sort((x, y) => (k === 'label' ? sd * x.label.localeCompare(y.label, 'vi') : (x[k] == null ? 1 : 0) - (y[k] == null ? 1 : 0) || sd * (x[k] - y[k])));
    $('ptn-stats-body').innerHTML = T(rows.map(function (r) {
      const q = r.q;
      return '<tr data-pid="' + r.p.id + '"' + (state.selPat === r.p.id ? ' class="active"' : '') + '><td class="ptn-sname">' + esc(r.p.label) + '</td><td class="num">' + (q ? q.n.toLocaleString('vi-VN') : 0) + '</td>' +
        (q && q.n ? '<td class="num">' + num(q.up * 100, 1) + '%</td><td class="num ptn-hide-s ' + tone(q.avg) + '">' + pctText(q.avg * 100) + '</td><td class="num ' + tone(q.ex) + '">' + pctText(q.ex * 100) + '</td><td class="num ptn-hide-s">' + (q.t == null ? '–' : num(q.t, 1)) + '</td>'
          : '<td class="num">–</td><td class="num ptn-hide-s">–</td><td class="num">–</td><td class="num ptn-hide-s">–</td>') +
        '<td><span class="ptn-verdict ' + r.v + '">' + VERDICT[r.v] + '</span></td></tr>';
    }).join(''));
  }

  // Nhiều mẫu báo tăng cùng lúc (trong 3 phiên) có hơn một mẫu lẻ không.
  function confHtml(s, h) {
    if (!s.conf || !s.conf[0][h].n) return '';
    const lab = ['1 mẫu', '2 mẫu', 'Từ 3 mẫu'];
    return '<details class="ptn-conf"><summary>Nhiều mẫu báo tăng cùng lúc có tốt hơn không?</summary><table class="board ptn-prob"><thead><tr><th>Trong 3 phiên có</th><th class="num">Số lần</th><th class="num">Tỷ lệ tăng</th><th class="num">Hơn thị trường</th><th class="num">Độ chắc (t)</th></tr></thead><tbody>' +
      s.conf.map(function (c, i) {
        const q = c[h];
        return '<tr><td>' + lab[i] + '</td><td class="num">' + num(q.n, 0) + '</td><td class="num">' + (q.n ? num(q.up * 100, 1) + '%' : '–') + '</td><td class="num ' + tone(q.ex) + '">' + (q.n ? pctText(q.ex * 100) : '–') + '</td><td class="num">' + num(q.t, 1) + '</td></tr>';
      }).join('') + '</tbody></table></details>';
  }

  function openPattern(id, overlay) {
    state.selPat = id;
    $('ptn-stats-body').querySelectorAll('[data-pid]').forEach((el) => el.classList.toggle('active', el.dataset.pid === id));
    renderPattern();
    $('ptn-detail').scrollTop = 0;
    if (overlay) $('ptn-detail').classList.add('open');
  }

  function renderPattern() {
    const id = state.selPat, p = P.get(id), x = state.stats && state.stats.byId[id];
    const line = (lab, f) => '<tr><td>' + lab + '</td>' + P.HORIZONS.map((h) => '<td class="num">' + (x && x.h[h].n ? f(x.h[h]) : '–') + '</td>').join('') + '</tr>';
    const pc = (v) => (v == null ? '–' : '<span class="' + tone(v) + '">' + pctText(v * 100) + '</span>');
    const now = P.filterRows(state.rows, { ids: new Set([id]), within: 5, forming: true, signals: true, minValue: state.liq * UNIT }, state.stats, mc.scale).sort((a, b) => b.score - a.score);
    $('ptn-detail').innerHTML = T('<div class="ptn-dhead"><div><h2>' + esc(p.label) + '</h2><p>' + esc(P.GROUPS.find((g) => g.id === p.group).label) + ' · ' + (p.dir > 0 ? 'báo tăng' : 'báo giảm') + '</p></div><button type="button" class="ptn-x" data-act="close" aria-label="Đóng" style="margin-left:auto">×</button></div>' +
      '<p class="ptn-desc-p">' + esc(p.desc) + '</p>' +
      '<h3>Kết quả trong quá khứ</h3><table class="board ptn-prob"><thead><tr><th></th>' + P.HORIZONS.map((h) => '<th class="num">' + h + ' phiên</th>').join('') + '</tr></thead><tbody>' +
        line('Số lần đếm được', (q) => q.n.toLocaleString('vi-VN')) + line('Tỷ lệ tăng', (q) => num(q.up * 100, 1) + '%') + line('Lãi trung bình', (q) => pc(q.avg)) + line('Lãi ở giữa (trung vị)', (q) => pc(q.med)) +
        line('10% lần xấu nhất dưới', (q) => pc(q.p10)) + line('10% lần tốt nhất trên', (q) => pc(q.p90)) + line('Hơn thị trường', (q) => pc(q.ex)) + line('Nửa đầu thời gian', (q) => pc(q.ex1)) + line('Nửa sau thời gian', (q) => pc(q.ex2)) + '</tbody></table>' +
      (x ? '<p class="ptn-desc-p">' + verdictText(id, x) + '</p>' : '') + splitHtml(x) +
      '<h3>Mã đang có mẫu này (5 phiên gần nhất)</h3>' + (now.length ? '<div class="ptn-past">' + now.slice(0, 40).map((q) => '<button type="button" class="ptn-tag ' + (p.dir > 0 ? 'up' : 'down') + (q.best.hit.forming ? ' wait' : '') + '" style="border:0;cursor:pointer;min-height:32px" data-sym="' + esc(q.row.s) + '">' + esc(display(q.row.s)) + '</button>').join('') + '</div>' : '<p class="ptn-desc-p">Chưa có mã nào.</p>') +
      '<div class="ptn-acts"><button type="button" class="btn btn-primary" data-act="only">Lọc riêng mẫu này</button>' + (p.dir > 0 ? '<button type="button" class="btn" data-act="sim">Chạy thử mua theo mẫu này</button>' : '') + '</div>');
  }

  // Mẫu này hợp với lúc nào, mã cỡ nào: phần hơn trung bình thị trường (và số lần) theo từng nhóm.
  function splitHtml(x) {
    if (!x || !x.rg) return '';
    const cell = (q) => '<td class="num">' + (q && q.n >= 10 ? '<b class="' + tone(q.ex) + '">' + pctText(q.ex * 100) + '</b> <small>' + num(q.n, 0) + '</small>' : '–') + '</td>';
    const row = (lab, o) => '<tr><td>' + lab + '</td>' + P.HORIZONS.map((h) => cell(o[h])).join('') + '</tr>';
    const c = mc.cuts, u = ' ' + UNIT_LABEL;
    return '<h3>Hợp với lúc nào, mã cỡ nào</h3><table class="board ptn-prob"><thead><tr><th>Hơn thị trường, số lần</th>' + P.HORIZONS.map((h) => '<th class="num">' + h + ' phiên</th>').join('') + '</tr></thead><tbody>' +
      row('Thị trường tốt', x.rg.up) + row('Thị trường xấu', x.rg.dn) +
      (x.liq && c ? row('GTGD dưới ' + c[0] + u, x.liq[0]) + row(c[0] + ' đến ' + c[1] + u, x.liq[1]) + row('Từ ' + c[1] + u, x.liq[2]) : '') + '</tbody></table>' +
      '<p class="ptn-desc-p">Thị trường tốt là ngày có ít nhất nửa số mã trên MA50.</p>';
  }

  // ---------- CSV ----------

  function exportCsv() {
    if (!state.list.length) return;
    const cell = (v) => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
    const head = ['Mã', 'Nhóm', 'Mẫu hình', 'Chiều', 'Trạng thái', 'Ngày báo', 'Điểm tin cậy', 'Giá', '% ngày', 'KL/TB20', 'GTGD TB20 (' + UNIT_LABEL + ')', 'Giá vào', 'Mục tiêu', 'Cắt lỗ', 'Tỷ lệ tăng 10 phiên cả thị trường (%)'];
    const rows = [];
    state.list.forEach((x) => x.hits.forEach(function (y) {
      const h = y.hit, c = x.row.ctx, q = statOf(h.id, 10);
      rows.push([display(x.row.s), MK ? nameOf(x.row.s) : uni.info[x.row.s].sector, P.get(h.id).label, h.dir > 0 ? 'Tăng' : 'Giảm', h.forming ? 'Đang hình thành' : h.state === 'stop' ? 'Đã chạm cắt lỗ' : h.state === 'target' ? 'Đã chạm mục tiêu' : 'Đã báo',
        h.forming ? '' : date(h.t), y.score, c.price, c.chg1, c.volRatio, c.value20 / UNIT, h.entry, h.target, h.stop, q && q.n ? q.up * 100 : null]);
    }));
    const text = '\ufeff' + T([head].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'mau-hinh' + (isW() ? '-tuan' : '') + (MK ? '-' + MK.id : '') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- Tiện ích ----------

  function arrow(d) { return '<span class="ptn-arrow ' + (d > 0 ? 'up' : 'down') + '" aria-label="' + (d > 0 ? 'báo tăng' : 'báo giảm') + '">' + (d > 0 ? '▲' : '▼') + '</span>'; }
  function meter(v) { return '<span class="ptn-meter"><i style="width:' + Math.max(0, Math.min(100, v)) + '%"></i></span>'; }
  function tone(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  const NFS = {}; // Intl.NumberFormat dựng sẵn theo số chữ số (toLocaleString kèm tùy chọn chậm ~50 lần)
  function num(v, d) { if (v < 0 && v > -0.5 / Math.pow(10, d || 0)) v = 0; return v == null || !isFinite(v) ? '–' : (NFS[d] || (NFS[d] = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(v); }
  function pctText(v) { if (Math.abs(v) < 0.05) v = 0; return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + num(v, Math.abs(v) >= 100 ? 0 : 1) + '%'; }
  function decimals(s) { const r = state.bySym[s]; return MK ? M.decimals(s, r ? r.ctx.price : null) : 2; }
  function price(s, v) { return num(v, decimals(s)); }
  function date(t) { const d = new Date((t + 25200) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); }
  function dayText(k) { return k == null ? '–' : date(k * 86400 - 25200); }
  function clock(ms) { const d = new Date(ms + 25200000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }
  function setStatus(kind, text) { $('status-dot').className = 'dot ' + kind; $('status-text').textContent = text; }
  function notice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
  function messageOf(err) { return err && err.name === 'DataError' ? err.message : 'Không tải được dữ liệu.'; }
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function save() {
    write(KEY, { preset: state.preset, ids: Array.from(state.ids), scope: state.scope, within: state.within, forming: state.forming, onlyForming: state.onlyForming, live: state.live, edge: state.edge, tf: state.tf,
      liq: state.liq, conf: state.conf, days: state.days, view: state.view, sort: state.sort, h: state.h, sdir: state.sdir, rg: state.rg });
  }

  // ---------- Khởi chạy ----------

  VST.auth.mountUserBar($('user-bar'), ctx.profile, PAGE);
  buildForm();
  renderSets();
  bind();
  syncForm();
  render();
  setTab(state.tab);
  load();
});
