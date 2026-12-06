// Trang Tổng quan (overview.html): lưới bento gồm lời chào + trạng thái phiên, thẻ chỉ số có đường giá nhỏ,
// độ rộng và top tăng/giảm của rổ VN30, danh mục theo dõi (của trang Bảng giá), tín hiệu mới theo các chiến lược
// đang bật ở trang Cảnh báo, danh mục giả lập và lối tắt tới các trang. Hàm tính nằm ở js/overview.js.
// Ô tìm kiếm trong thẻ lời chào chọn một mã → chế độ "tổng quan mã" (js/overview-symbol.js) thay cho các thẻ thị trường;
// hàng chip chuyển giữa Thị trường và các mã xem gần đây (lưu localStorage vst.overview.v1). overview.html?symbol=HPG mở thẳng mã.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const ocfg = cfg.overview;
  const ov = VST.overview;
  const bt = VST.backtest;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const SPARK_W = 120, SPARK_H = 36;
  const STORE_KEY = 'vst.overview.v1';
  const MAX_RECENT = 5; // số mã gần đây hiện ở hàng chip
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: ocfg.batchSize });
  const feed = new VST.SsiBoardFeed();

  const group = cfg.priceboard.groups.find((g) => g.id === ocfg.group) || cfg.priceboard.groups[0];
  const watchlist = loadWatchlist();
  const strategies = loadStrategies();
  const state = {
    bars: {},       // mã → nến ngày
    live: {},       // mã → { price, change } realtime
    signals: null,  // [{ symbol, sig }] hoặc null khi chưa tính
    lastLoad: 0,
    loading: false,
    dirty: false,
    symbol: null,   // mã đang xem tổng quan; null = Thị trường
    recent: loadRecent(),
  };
  const symView = new VST.SymbolOverview({
    source: source,
    foreign: new VST.ForeignSource(),
    fund: new VST.FundamentalSource(),
    news: new VST.NewsSource(),
    strategies: strategies,
    cfg: cfg,
    onStatus: function (kind, text) { if (state.symbol) setStatus(kind, text); },
    onError: function (msg) { if (state.symbol) showNotice(msg); },
  });

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'overview');
  $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });
  $('ov-symlist').innerHTML = uniq(cfg.priceboard.indices.map((ix) => ix.symbol)
    .concat(cfg.derivatives.contracts.map((c) => c.symbol), VST.universe ? VST.universe.all : cfg.boardSymbols))
    .map((s) => '<option value="' + esc(s) + '">').join('');
  $('ov-search').addEventListener('submit', function (e) {
    e.preventDefault();
    const v = $('ov-search-input').value.trim().toUpperCase().replace(/\s+/g, '');
    if (!v) return;
    if (!SYMBOL_RE.test(v)) { showNotice('Mã không hợp lệ. Nhập 2–10 chữ cái hoặc số, ví dụ HPG.'); return; }
    $('ov-search-input').value = '';
    $('ov-search-input').blur();
    openSymbol(v);
  });
  $('ov-chips').addEventListener('click', function (e) {
    const x = e.target.closest('button[data-close]');
    if (x) {
      state.recent = state.recent.filter((s) => s !== x.dataset.close);
      saveRecent();
      if (state.symbol === x.dataset.close) openSymbol(null);
      else renderChips();
      return;
    }
    const b = e.target.closest('button[data-symbol]');
    if (b) openSymbol(b.dataset.symbol || null);
  });
  $('ov-group-name').textContent = group.name;
  renderHero();
  renderSkeletons();
  renderShortcuts();
  loadPaper();
  const urlSymbol = (new URLSearchParams(location.search).get('symbol') || '').trim().toUpperCase();
  openSymbol(SYMBOL_RE.test(urlSymbol) ? urlSymbol : null);
  load();
  setInterval(renderHero, 30000);
  setInterval(function () {
    if (document.hidden) return;
    const live = ov.session(Date.now()).live;
    if (live && Date.now() - state.lastLoad >= ocfg.refreshMs) load();
    symView.tick(live, ocfg.refreshMs);
  }, 15000);

  // ---------- Chế độ xem: Thị trường / một mã ----------

  function openSymbol(sym) {
    state.symbol = sym;
    $('notice').hidden = true;
    document.querySelector('main.ov').classList.toggle('sym-mode', !!sym);
    if (sym) {
      state.recent = [sym].concat(state.recent.filter((s) => s !== sym)).slice(0, MAX_RECENT);
      saveRecent();
      symView.open(sym);
    } else if (state.lastLoad) {
      setStatus('ok', 'Cập nhật ' + clock(state.lastLoad));
    }
    renderChips();
    watchRealtime();
  }

  function renderChips() {
    const chip = (sym, label) => '<span class="ov-chip' + (state.symbol === sym ? ' active' : '') + '">' +
      '<button type="button" data-symbol="' + esc(sym || '') + '" aria-pressed="' + (state.symbol === sym) + '">' + esc(label) + '</button>' +
      (sym ? '<button type="button" class="ov-chip-x" data-close="' + esc(sym) + '" aria-label="Bỏ ' + esc(sym) + ' khỏi danh sách">×</button>' : '') +
      '</span>';
    $('ov-chips').innerHTML = chip(null, 'Thị trường') + state.recent.map((s) => chip(s, s)).join('');
  }

  function loadRecent() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY));
      if (v && Array.isArray(v.recent)) return v.recent.filter((s) => SYMBOL_RE.test(s)).slice(0, MAX_RECENT);
    } catch (e) { /* bỏ qua */ }
    return [];
  }
  function saveRecent() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ recent: state.recent })); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Thẻ tĩnh ----------

  function renderHero() {
    const now = Date.now();
    const s = ov.session(now);
    const name = ctx.profile && ctx.profile.email ? ctx.profile.email.split('@')[0] : '';
    $('ov-greet').textContent = ov.greeting(now) + (name ? ', ' + name : '');
    $('ov-date').textContent = new Date(now).toLocaleDateString('vi-VN', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
    });
    const el = $('ov-session');
    el.className = 'ov-session ' + s.id;
    el.lastElementChild.textContent = s.label;
  }

  function renderSkeletons() {
    $('ov-indices').innerHTML = cfg.priceboard.indices.map((ix) =>
      '<div class="panel ov-ix" data-s="' + esc(ix.symbol) + '"><span class="ov-ix-name">' + esc(ix.name) + '</span>' +
      '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-spark"></div></div>').join('');
    const sk = '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>';
    ['ov-gainers', 'ov-losers', 'ov-watch', 'ov-signals'].forEach((id) => { $(id).innerHTML = sk + sk + sk; });
  }

  // Lối tắt: các trang trong VST.auth.PAGES (trừ Tổng quan; trang quản trị chỉ cho admin).
  function renderShortcuts() {
    const admin = ctx.profile && ctx.profile.role === 'admin';
    $('ov-shortcuts').innerHTML = VST.auth.PAGES.filter((p) => p.id !== 'overview' && (!p.admin || admin)).map((p) =>
      '<a class="panel ov-short" href="' + esc(p.id) + '.html"><b>' + esc(p.label) + '</b>' +
      '<span>' + esc(p.desc || '') + '</span></a>').join('');
  }

  // ---------- Dữ liệu ----------

  async function load() {
    if (state.loading) return;
    state.loading = true;
    if (!state.symbol) setStatus('loading', state.lastLoad ? 'Đang cập nhật…' : 'Đang tải…');
    const symbols = uniq(cfg.priceboard.indices.map((ix) => ix.symbol)
      .concat(group.symbols, watchlist, needsIndex() ? [cfg.backtest.indexSymbol] : []));
    try {
      const res = await source.getHistoryBatch(symbols, { label: 'Ngày', resolution: 'D', days: daysNeeded() });
      let ok = 0, firstErr = null;
      symbols.forEach(function (s) {
        const r = res[s];
        if (r && r.bars && r.bars.length) { state.bars[s] = r.bars; ok++; } else if (r && r.error && !firstErr) firstErr = r.error;
      });
      if (!ok) {
        if (!state.symbol) {
          showNotice('Không tải được dữ liệu thị trường. ' + messageOf(firstErr));
          setStatus('error', 'Lỗi tải dữ liệu');
        }
      } else {
        if (!state.symbol) $('notice').hidden = true;
        state.lastLoad = Date.now();
        if (!state.symbol) setStatus('ok', 'Cập nhật ' + clock(state.lastLoad));
      }
      computeSignals();
      render();
      watchRealtime();
    } catch (err) {
      showNotice(messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
    } finally {
      state.loading = false;
    }
  }

  function watchRealtime() {
    const syms = uniq(group.symbols.concat(watchlist, state.symbol && symView.kind(state.symbol) === 'stock' ? [state.symbol] : []))
      .filter((s) => !bt.isDerivative(s, cfg.derivatives));
    feed.watch(syms, onQuote, function () {});
  }

  function onQuote(q) {
    if (!(q.price > 0)) return;
    if (q.symbol === state.symbol) symView.onQuote(q);
    state.live[q.symbol] = { price: q.price, change: q.change };
    if (!state.dirty) {
      state.dirty = true;
      requestAnimationFrame(function () { state.dirty = false; renderMarket(); });
    }
  }

  function quoteOf(sym) {
    return ov.withLive(ov.quote(state.bars[sym]), state.live[sym]);
  }

  // ---------- Vẽ ----------

  function render() {
    renderIndices();
    renderMarket();
    renderSignals();
  }

  function renderIndices() {
    $('ov-indices').innerHTML = cfg.priceboard.indices.map(function (ix) {
      const bars = state.bars[ix.symbol];
      const q = ov.quote(bars);
      if (!q) {
        return '<div class="panel ov-ix" data-s="' + esc(ix.symbol) + '"><span class="ov-ix-name">' + esc(ix.name) + '</span>' +
          '<span class="dim">Chưa có dữ liệu</span></div>';
      }
      const cls = dirClass(q.chg);
      const sp = ov.spark(bars.slice(-ocfg.sparkDays).map((b) => b.close), SPARK_W, SPARK_H);
      return '<a class="panel ov-ix ' + cls + '" href="dashboard.html?symbol=' + encodeURIComponent(ix.symbol) + '">' +
        '<span class="ov-ix-name">' + esc(ix.name) + '</span>' +
        '<b class="ov-ix-val">' + num(q.price, 2) + '</b>' +
        '<span class="ov-ix-chg">' + signed(q.chg, 2) + ' (' + pct(q.pct) + ')</span>' +
        sparkSvg(sp) + '</a>';
    }).join('');
  }

  function renderMarket() {
    const rows = group.symbols.map((s) => ({ symbol: s, q: quoteOf(s) }));
    const br = ov.breadth(rows);
    if (br.total) {
      const w = (n) => (n / br.total * 100).toFixed(2) + '%';
      $('ov-breadth').innerHTML =
        '<div class="ov-breadth-bar" role="img" aria-label="' + br.up + ' mã tăng, ' + br.flat + ' đứng giá, ' + br.down + ' mã giảm">' +
        '<i class="bg-up" style="width:' + w(br.up) + '"></i><i class="bg-ref" style="width:' + w(br.flat) + '"></i>' +
        '<i class="bg-down" style="width:' + w(br.down) + '"></i></div>' +
        '<div class="ov-breadth-legend"><span class="up"><b>' + br.up + '</b> tăng</span>' +
        '<span class="ref"><b>' + br.flat + '</b> đứng</span><span class="down"><b>' + br.down + '</b> giảm</span></div>';
    } else if (state.lastLoad) {
      $('ov-breadth').innerHTML = '<p class="dim">Chưa có dữ liệu</p>';
    }
    if (!state.lastLoad && !Object.keys(state.live).length) return;
    const mv = ov.movers(rows, ocfg.movers);
    $('ov-gainers').innerHTML = listHtml(mv.gainers, 'Chưa có mã tăng');
    $('ov-losers').innerHTML = listHtml(mv.losers, 'Chưa có mã giảm');
    $('ov-watch').innerHTML = watchlist.length
      ? watchlist.map(function (s) {
        const bars = state.bars[s];
        const sp = bars ? ov.spark(bars.slice(-ocfg.sparkDays).map((b) => b.close), 64, 22) : null;
        return rowHtml({ symbol: s, q: quoteOf(s) }, sparkSvg(sp, 64, 22));
      }).join('')
      : '<li class="ov-empty dim">Chưa có mã. Thêm mã ở trang Bảng giá (Danh mục của tôi).</li>';
  }

  function listHtml(rows, empty) {
    return rows.length ? rows.map((r) => rowHtml(r, '')).join('') : '<li class="ov-empty dim">' + empty + '</li>';
  }

  function rowHtml(r, extra) {
    const q = r.q;
    const cls = q ? dirClass(q.chg) : '';
    return '<li><a class="ov-row" href="dashboard.html?symbol=' + encodeURIComponent(r.symbol) + '">' +
      '<b class="ov-sym">' + esc(r.symbol) + '</b>' + extra +
      '<span class="ov-price ' + cls + '">' + (q ? num(q.price, 2) : '–') + '</span>' +
      '<span class="ov-pct ' + cls + '">' + (q && q.pct != null ? pct(q.pct) : '–') + '</span></a></li>';
  }

  function renderSignals() {
    const note = $('ov-signal-note');
    if (!strategies.length) {
      note.textContent = '';
      $('ov-signals').innerHTML = '<li class="ov-empty dim">Chưa bật chiến lược nào ở trang Cảnh báo.</li>';
      return;
    }
    note.textContent = ocfg.signalWindow + ' phiên gần nhất · ' + group.name + ' + danh mục theo dõi · ' +
      strategies.map((s) => bt.STRATEGIES[s.id].name).join(', ');
    const list = (state.signals || []).slice(0, ocfg.signalMax);
    $('ov-signals').innerHTML = list.length ? list.map(function (r) {
      const st = bt.STRATEGIES[r.sig.strategy];
      const buy = r.sig.side === 'buy';
      return '<li><a class="ov-row" href="dashboard.html?symbol=' + encodeURIComponent(r.symbol) + '">' +
        '<b class="ov-sym">' + esc(r.symbol) + '</b>' +
        '<span class="ov-badge ' + (buy ? 'buy' : 'sell') + '">' + (buy ? 'Mua' : 'Bán') + '</span>' +
        '<span class="ov-sig-name">' + esc(st ? st.name : r.sig.strategy) + '</span>' +
        '<span class="ov-sig-date dim">' + day(r.sig.time) + '</span></a></li>';
    }).join('') : '<li class="ov-empty dim">Không có tín hiệu mới.</li>';
  }

  function sparkSvg(sp, w, h) {
    w = w || SPARK_W; h = h || SPARK_H;
    if (!sp) return '<svg class="ov-spark" aria-hidden="true"></svg>';
    return '<svg class="ov-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="a" d="' + sp.area + '"/><path class="l" d="' + sp.line + '" vector-effect="non-scaling-stroke"/></svg>';
  }

  // ---------- Tín hiệu ----------

  function computeSignals() {
    if (!strategies.length) { state.signals = []; return; }
    const ctxSig = { index: state.bars[cfg.backtest.indexSymbol] };
    const out = [];
    uniq(group.symbols.concat(watchlist)).forEach(function (s) {
      const bars = state.bars[s];
      if (!bars || bars.length < 2) return;
      const list = strategies.filter((x) => !(bt.STRATEGIES[x.id].needsVn30));
      VST.signals.find(bars, list, ocfg.signalWindow, ctxSig).forEach((sig) => out.push({ symbol: s, sig: sig }));
    });
    out.sort((a, b) => b.sig.time - a.sig.time || (a.symbol < b.symbol ? -1 : 1));
    state.signals = out;
  }

  // Chiến lược đang bật ở trang Cảnh báo (localStorage vst.signals.v1), bỏ chiến lược trong ngày / chỉ cho phái sinh.
  function loadStrategies() {
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem('vst.signals.v1')) || {}; } catch (e) { /* bỏ qua */ }
    return Object.keys(bt.STRATEGIES).filter(function (id) {
      const st = bt.STRATEGIES[id];
      if (st.intraday || st.derivativeOnly) return false;
      const p = prefs.strategies && prefs.strategies[id];
      return p ? !!p.on : cfg.signals.defaultStrategies.indexOf(id) >= 0;
    }).map(function (id) {
      const p = prefs.strategies && prefs.strategies[id];
      return { id: id, params: Object.assign(bt.defaultParams(id), p && p.params) };
    });
  }
  function needsIndex() { return strategies.some((s) => bt.STRATEGIES[s.id].needsIndex); }
  function daysNeeded() {
    const look = strategies.reduce((m, s) => Math.max(m, bt.STRATEGIES[s.id].lookback(s.params)), 20);
    return Math.max(ocfg.days, Math.ceil((look + ocfg.signalWindow + 10) * 1.5) + 10);
  }

  // "Danh mục của tôi" của trang Bảng giá (localStorage vst.priceboard.v1).
  function loadWatchlist() {
    try {
      const v = JSON.parse(localStorage.getItem('vst.priceboard.v1'));
      if (v && Array.isArray(v.watchlist)) return v.watchlist.filter((s) => typeof s === 'string').slice(0, 12);
    } catch (e) { /* bỏ qua */ }
    return cfg.priceboard.defaultWatchlist.slice();
  }

  // ---------- Danh mục giả lập (Supabase) ----------

  async function loadPaper() {
    const el = $('ov-paper');
    el.innerHTML = '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>';
    let res;
    try {
      res = await VST.auth.client.from('paper_portfolios').select('id, name, config').order('created_at', { ascending: true });
    } catch (e) {
      res = { error: e };
    }
    if (res.error) {
      el.innerHTML = '<li class="ov-empty dim">Chưa đọc được danh mục giả lập.</li>';
      return;
    }
    const rows = res.data || [];
    el.innerHTML = rows.length ? rows.slice(0, 6).map(function (r) {
      const c = r.config || {};
      const st = bt.STRATEGIES[c.strategy];
      const syms = Array.isArray(c.symbols) ? c.symbols : [];
      return '<li><a class="ov-row ov-paper-row" href="paper.html">' +
        '<b class="ov-paper-name">' + esc(r.name || 'Danh mục') + '</b>' +
        '<span class="dim">' + esc(st ? st.name : '–') + ' · ' + esc(syms.slice(0, 4).join(', ') + (syms.length > 4 ? '…' : '')) + '</span></a></li>';
    }).join('') : '<li class="ov-empty dim">Chưa có danh mục. Tạo ở trang Danh mục giả lập.</li>';
  }

  // ---------- Tiện ích ----------

  function uniq(arr) { return arr.filter((x, i) => x && arr.indexOf(x) === i); }
  function dirClass(chg) { return chg == null ? '' : chg > 1e-9 ? 'up' : chg < -1e-9 ? 'down' : 'ref'; }
  function num(v, d) { return v == null ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function signed(v, d) { return v == null ? '–' : (v > 0 ? '+' : '') + num(v, d); }
  function pct(r) { return r == null ? '–' : (r > 0 ? '+' : '') + num(r * 100, 2) + '%'; }
  function day(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  function clock(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
});
