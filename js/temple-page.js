// Trang "Khấn mã" (temple.html, giao diện 2026): 3 khung theo hệ thiết kế chung.
//  1. Điện: giá mã đang khấn (realtime), thanh sàn–tham chiếu–trần, bàn thờ vẽ bằng canvas (bát hương, nén nhang cháy dần,
//     khói, vòng sóng khi gõ mõ, cánh sen rơi khi tím trần), thắp nhang / gõ mõ / xin xăm, lời khấn mẫu và ô khấn.
//  2. Gieo quẻ tử vi: ngày giờ sinh + giới tính → lá số Tử vi Đẩu số (VST.tuvi) và quẻ cho mã đang khấn.
//  3. Tab Lời khấn (temple_prayers, Supabase realtime + presence; chưa có bảng thì lưu tạm trên máy) / Bảng giá VN30 /
//     Đông khách (mã được khấn nhiều nhất 24h) / Sổ linh (giá lúc khấn so với giá hiện tại, lưu trên máy).
// Chỉ để vui, không phải khuyến nghị đầu tư. Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.temple;
  const tp = VST.temple;
  const tv = VST.tuvi;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const client = VST.auth.client;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.temple.v1';
  const LOCAL_KEY = 'vst.temple.local.v1';  // lời khấn khi chưa bật bảng temple_prayers (chỉ máy này)
  const WISH_KEY = 'vst.temple.wishes.v1';  // sổ linh nghiệm: giá lúc khấn / thắp nhang (chỉ máy này)
  const TUVI_KEY = 'vst.temple.tuvi.v1';    // ngày giờ sinh cho phần gieo quẻ tử vi (chỉ máy này)
  const PEOPLE_KEY = 'vst.temple.tuvi.people.v1'; // sổ người xem tử vi: tên + ngày giờ sinh (chỉ máy này)
  const WISH_MAX = 100;
  const MAX_STICKS = 9;
  const group = (VST.config.priceboard.groups.find((g) => g.id === cfg.boardGroup) || { name: cfg.boardGroup, symbols: [] });

  // Đổi nguồn dữ liệu tại đây (cùng lớp với các trang khác).
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const feed = new VST.SsiBoardFeed();
  const TF = { label: 'Ngày', resolution: 'D', days: cfg.days };

  const prefs = loadPrefs();
  const me = ctx.user || (ctx.session && ctx.session.user) || { id: ctx.profile.id };
  const dharma = tp.dharmaName(me.id || ctx.profile.id);
  const state = {
    symbol: '',
    quotes: {},        // { [mã]: { price, ref, ex, rt } }
    indices: [],       // [{ name, q }]
    rows: [],          // lời khấn / nén nhang của mã đang xem (mới nhất cuối)
    offline: false,    // chưa có bảng temple_prayers → lưu tạm trên máy
    channel: null,
    channelState: '',
    online: 1,
    token: 0,
    rtStatus: '',
    tiles: {},
    dirty: new Set(),
    omenKey: '',
    sending: false,
    tab: 'log',
    ledgerPx: {},      // { [mã]: giá đóng cửa gần nhất } cho mã trong sổ linh nghiệm không có trên bảng giá
    ledgerLoading: false,
    fresh: '',         // id lời khấn vừa thêm (hiệu ứng)
    tvMale: true,
    tvBusy: false,
  };
  const audio = { ctx: null, music: null };
  const altar = createAltar($('tp-canvas'));

  $('tp-dharma').textContent = dharma;
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'temple');
  bindUi();
  const tview = new VST.TuviView({
    esc: esc,
    industryOf: (sym) => (uni.info[sym] ? uni.info[sym].industry : ''),
    basket: () => boardSymbols(),
    isTradingDay: VST.marketClock ? VST.marketClock.isTradingDay : null,
    onPick: function (sym) { if (validSymbol(sym) && sym !== state.symbol) enter(sym); },
    notice: function (t) { showNotice(t); },
  });
  initTuvi();
  // ?tab=tuvi (link cũ tuvi.html, lối tắt) mở thẳng chế độ Tử vi; ?sec=… chọn mục. Khung gọi VST.pageNav khi mở lại trang với ?tab mới.
  modeFromSearch(location.search);
  VST.pageNav = function (search) { modeFromSearch(search || ''); };
  renderMerit();
  renderToggles();

  const urlSym = (new URLSearchParams(location.search).get('symbol') || '').trim().toUpperCase();
  enter(validSymbol(urlSym) || validSymbol(prefs.symbol) || VST.config.defaultSymbol, !!urlSym && !validSymbol(urlSym));

  setInterval(tick, cfg.refreshMs);
  setInterval(function () { renderIncense(); renderSession(); }, 30000);
  renderSession();

  // ---------- Giao diện ----------

  function bindUi() {
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    $('tp-mo').addEventListener('click', knock);
    $('tp-sound').addEventListener('click', function () {
      prefs.sound = !soundOn();
      savePrefs();
      renderToggles();
    });
    $('tp-music').addEventListener('click', function () {
      prefs.music = !prefs.music;
      savePrefs();
      renderToggles();
    });
    $('tp-chart').addEventListener('click', function () {
      VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(state.symbol));
    });
    // Chế độ Điện khấn mã | Tử vi (dịch vụ tử vi đầy đủ, js/tuvi-service.js) trong cùng trang.
    $('tp-modes').addEventListener('click', function (e) { const b = e.target.closest('[data-mode]'); if (b) setPageMode(b.dataset.mode, true); });
    $('tv-open-svc').addEventListener('click', function (e) { e.preventDefault(); setPageMode('tuvi', true); });
    $('tp-fortune').addEventListener('click', showFortune);
    $('tp-dialog-close').addEventListener('click', closeDialog);
    $('tp-dialog').addEventListener('click', function (e) { if (e.target === this) closeDialog(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('tp-dialog').hidden) closeDialog(); });

    $('tp-switch').addEventListener('click', function () {
      const f = $('tp-pick');
      f.hidden = !f.hidden;
      this.setAttribute('aria-expanded', String(!f.hidden));
      if (!f.hidden) { $('tp-pick-input').value = ''; $('tp-pick-input').focus(); if (VST.companyNames) VST.companyNames.load().catch(function () {}); }
    });
    // Gợi ý: mã trong Danh mục theo dõi chung trước, rồi VN30 và mã mặc định.
    const mineVn = VST.watchStore ? VST.watchStore.vnOnly(VST.watchStore.list(), VST.universe && VST.universe.info) : [];
    $('tp-pick-list').innerHTML = mineVn.concat(group.symbols, VST.config.boardSymbols || [])
      .filter((s, i, a) => a.indexOf(s) === i).map((s) => '<option value="' + esc(s) + '">').join('');
    $('tp-pick').addEventListener('submit', function (e) {
      e.preventDefault();
      let sym = $('tp-pick-input').value.trim().toUpperCase();
      // Gõ tên công ty ("hoa phat") → mã khớp.
      if (!validSymbol(sym) && VST.companyNames) sym = VST.companyNames.find($('tp-pick-input').value, uni.info) || sym;
      if (!validSymbol(sym)) { showNotice('Không tìm thấy mã "' + sym + '" trong danh sách cổ phiếu Việt Nam.'); return; }
      this.hidden = true;
      $('tp-switch').setAttribute('aria-expanded', 'false');
      enter(sym, false);
    });
    $('tp-grid').addEventListener('click', function (e) {
      const t = e.target.closest('.tp-tile[data-sym]');
      if (t && t.dataset.sym !== state.symbol) enter(t.dataset.sym, false);
    });

    $('tp-presets').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-text]');
      if (b) pray(b.dataset.text);
    });
    $('tp-form').addEventListener('submit', function (e) {
      e.preventDefault();
      pray($('tp-input').value);
    });
    $('tp-light').addEventListener('click', lightIncense);
    $('tp-list').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-del]');
      if (b) removeRow(b.dataset.del);
    });

    // Tab khung phải (mũi tên trái/phải chuyển tab theo chuẩn tablist).
    const tabs = Array.from(document.querySelectorAll('.tp-side .tp-tabs [role="tab"]'));
    tabs.forEach(function (b, i) {
      b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1;
      b.addEventListener('click', function () { selectTab(b.id.replace('tp-tab-', '')); });
      b.addEventListener('keydown', function (e) {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const next = tabs[(i + d + tabs.length) % tabs.length];
        selectTab(next.id.replace('tp-tab-', ''));
        next.focus();
      });
    });

    $('tp-hot-list').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-sym]');
      if (b && validSymbol(b.dataset.sym)) enter(b.dataset.sym, false);
    });
    $('tp-ledger-clear').addEventListener('click', function () {
      if (!window.confirm('Xóa toàn bộ sổ linh nghiệm trên máy này?')) return;
      saveWishes([]);
      renderLedger();
    });
    renderLedger();

    document.addEventListener('visibilitychange', function () { syncMusic(); altar.wake(); });
    if (VST.theme && VST.theme.onChange) VST.theme.onChange(function () { altar.recolor(); });
  }

  function selectTab(id) {
    state.tab = id;
    document.querySelectorAll('.tp-side .tp-tabs [role="tab"]').forEach(function (b) {
      const on = b.id === 'tp-tab-' + id;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('.tp-panes > .tp-pane').forEach(function (p) { p.hidden = p.id !== 'tp-pane-' + id; });
    if (id === 'hot') loadHot();
    if (id === 'ledger') loadLedgerPrices();
  }

  function validSymbol(s) { return s && uni.info[s] ? s : ''; }

  // Vào điện của một mã: tải giá, lời khấn, theo dõi realtime, gieo lại quẻ tử vi nếu đã có ngày sinh.
  function enter(sym, badUrl) {
    if (badUrl) showNotice('Không tìm thấy mã trong địa chỉ, đã mở điện ' + sym + '.');
    state.symbol = sym;
    state.omenKey = '';
    prefs.symbol = sym;
    savePrefs();
    const info = uni.info[sym];
    $('tp-sym').textContent = sym;
    $('tp-plaque').textContent = sym;
    $('tp-ind').textContent = info ? info.industry + ' · ' + info.exchange.toUpperCase() : '';
    document.title = 'Khấn ' + sym + ' · ThảoChi Stock';
    $('tp-input').placeholder = 'Lời khấn cho ' + sym + '…';
    $('tp-presets').innerHTML = tp.presets(sym).map((t) =>
      '<button type="button" class="tp-chip" data-text="' + esc(t) + '">' + esc(t) + '</button>').join('');
    $('tp-chart').title = 'Xem đồ thị kỹ thuật ' + sym;
    $('tv-sym-lbl').textContent = 'cho ' + sym;
    $('tv-go-sym').textContent = sym;
    tview.setSymbol(sym);
    if (state.tab === 'hot') loadHot();
    renderBoard();
    renderTuviSaved();
    loadPrices();
    openChannel();
  }

  // ---------- Giá ----------

  function boardSymbols() {
    return [state.symbol].concat(group.symbols.filter((s) => s !== state.symbol));
  }

  async function loadPrices() {
    const token = ++state.token;
    setStatus('loading', 'Đang tải bảng giá…');
    const syms = boardSymbols();
    const need = syms.filter((s) => !state.quotes[s]);
    try {
      const [res, ix] = await Promise.all([
        need.length ? source.getHistoryBatch(need, TF) : Promise.resolve({}),
        loadIndices(),
      ]);
      if (token !== state.token) return;
      let firstError = null;
      need.forEach(function (sym) {
        const r = res[sym] || {};
        const q = r.bars ? tp.fromBars(r.bars) : null;
        if (q) state.quotes[sym] = { price: q.price, ref: q.ref, ex: exchangeOf(sym, q.time), rt: false };
        else if (r.error && !firstError) firstError = r.error;
      });
      state.indices = ix;
      if (!state.quotes[state.symbol]) showNotice('Không tải được giá ' + state.symbol + '. ' + messageOf(firstError));
      renderBoard();
      feed.watch(syms, onQuote, onFeedStatus);
      if (state.rtStatus !== 'open') setStatus('ok', 'Giá đóng cửa gần nhất');
    } catch (err) {
      if (token !== state.token) return;
      showNotice(messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
    }
  }

  async function loadIndices() {
    const res = await Promise.all(cfg.indices.map(function (ix) {
      return source.getHistory(ix.symbol, TF).then((bars) => tp.fromBars(bars), () => null);
    }));
    return cfg.indices.map((ix, i) => ({ name: ix.name, q: res[i] }));
  }

  // Trong giờ giao dịch: làm mới chỉ số (giá khớp từng mã là realtime).
  async function tick() {
    if (!pageVisible() || tp.session(Date.now()).id !== 'open') return;
    const ix = await loadIndices();
    if (ix.some((x) => x.q)) { state.indices = ix; renderIndices(); }
  }

  function onQuote(q) {
    const cur = state.quotes[q.symbol];
    if (!(q.price > 0)) return;
    state.quotes[q.symbol] = { price: q.price, ref: q.price - q.change, ex: exchangeOf(q.symbol), rt: true };
    if (!state.dirty.size) requestAnimationFrame(flush);
    state.dirty.add(q.symbol);
  }

  function flush() {
    state.dirty.forEach(function (sym) {
      const el = state.tiles[sym];
      if (!el) return;
      paintTile(el, sym);
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    });
    if (state.dirty.has(state.symbol)) renderQuote();
    state.dirty.clear();
    renderFoot();
    if (state.tab === 'ledger') renderLedger();
  }

  function onFeedStatus(s) {
    state.rtStatus = s;
    if (s === 'open') setStatus('ok', 'Giá khớp realtime');
    else if (s === 'connecting') setStatus('loading', 'Đang kết nối realtime…');
    else setStatus('error', 'Mất kết nối realtime, đang thử lại…');
  }

  // Sàn vào ngày của nến (giây), không truyền = hôm nay.
  function exchangeOf(sym, time) {
    const base = uni.info[sym] ? uni.info[sym].exchange : 'hose';
    return VST.exchanges ? VST.exchanges.of(sym, base, time) : base;
  }

  function stateOf(sym) {
    const q = state.quotes[sym];
    return q ? tp.quoteState(q.price, q.ref, q.ex) : null;
  }

  // Đầu khung Điện: giá, thay đổi, thanh sàn–trần, điềm báo khi trần / sàn.
  function renderQuote() {
    const s = stateOf(state.symbol);
    const sym = state.symbol;
    $('tp-price').className = 'tp-price' + (s ? ' c-' + s.cls : '');
    $('tp-chg').className = 'tp-chg' + (s ? ' c-' + s.cls : '');
    $('tp-price').textContent = s ? fmt2(s.price) : '—';
    $('tp-chg').textContent = s ? arrow(s.chg) + ' ' + sign(s.chg) + fmt2(s.chg) + ' (' + sign(s.chg) + fmt2(s.pct) + '%)' : '';
    $('tp-floor').textContent = s && s.floor ? fmt2(s.floor) : '—';
    $('tp-ref').textContent = s ? fmt2(s.ref) : '—';
    $('tp-ceil').textContent = s && s.ceil ? fmt2(s.ceil) : '—';
    const dot = $('tp-range-dot');
    if (s && s.ceil && s.floor && s.ceil > s.floor) {
      const x = Math.max(0, Math.min(1, (s.price - s.floor) / (s.ceil - s.floor)));
      dot.style.left = (x * 100).toFixed(1) + '%';
      dot.hidden = false;
    } else dot.hidden = true;
    altar.setMood(s ? s.cls : 'ref');
    if (!s) { $('tp-target').textContent = ''; $('tp-omen').hidden = true; return; }
    $('tp-target').textContent = s.cls === 'ceil' ? 'Đã tím trần ' + fmt2(s.ceil)
      : s.toCeil != null ? 'Còn +' + fmt2(s.toCeil) + '% nữa là chạm trần' : '';
    const omen = $('tp-omen');
    if (s.cls === 'ceil' || s.cls === 'floor') {
      omen.className = 'tp-omen ' + s.cls;
      omen.textContent = s.cls === 'ceil' ? '🙏 Linh nghiệm! ' + sym + ' đã tím trần ' + fmt2(s.ceil)
        : 'Nam mô… ' + sym + ' nằm sàn ' + fmt2(s.floor) + '. Bình tâm, giữ đạo.';
      omen.hidden = false;
      const key = sym + '|' + s.cls + '|' + tp.dayKey(Date.now());
      if (s.cls === 'ceil' && state.omenKey !== key) { state.omenKey = key; altar.petals(); bell(); }
    } else {
      omen.hidden = true;
    }
  }

  // ---------- Bảng giá trong điện (tab) ----------

  function renderBoard() {
    renderIndices();
    $('tp-grid').innerHTML = boardSymbols().map(function (sym, i) {
      const star = i === 0;
      return '<button type="button" class="tp-tile' + (star ? ' star' : '') + '" data-sym="' + esc(sym) + '"' +
        (star ? ' aria-current="true"' : ' title="Vào điện ' + esc(sym) + '"') + '>' +
        '<b>' + esc(sym) + '</b><span class="tp-t-price">—</span><span class="tp-t-chg"></span></button>';
    }).join('');
    state.tiles = {};
    $('tp-grid').querySelectorAll('.tp-tile').forEach(function (el) {
      state.tiles[el.dataset.sym] = el;
      paintTile(el, el.dataset.sym);
    });
    renderFoot();
    renderQuote();
  }

  function paintTile(el, sym) {
    const s = stateOf(sym);
    el.className = 'tp-tile' + (sym === state.symbol ? ' star' : '') + (s ? ' c-' + s.cls : '');
    el.querySelector('.tp-t-price').textContent = s ? fmt2(s.price) : '—';
    el.querySelector('.tp-t-chg').textContent = s ? arrow(s.chg) + ' ' + sign(s.chg) + fmt2(s.pct) + '%' : '';
  }

  function renderIndices() {
    $('tp-ix').innerHTML = state.indices.map(function (x) {
      if (!x.q) return '<div class="tp-ix-item"><b>' + esc(x.name) + '</b><span class="dim">—</span></div>';
      const chg = x.q.price - x.q.ref;
      const cls = chg > 0.005 ? 'up' : chg < -0.005 ? 'down' : 'ref';
      return '<div class="tp-ix-item"><b>' + esc(x.name) + '</b><span class="' + cls + '">' + fmt2(x.q.price) + '</span>' +
        '<em class="' + cls + '">' + arrow(chg) + ' ' + sign(chg) + fmt2(x.q.ref ? (chg / x.q.ref) * 100 : 0) + '%</em></div>';
    }).join('');
  }

  function renderFoot() {
    const now = new Date(Date.now() + 7 * 3600000);
    const p = (n) => String(n).padStart(2, '0');
    $('tp-board-foot').textContent = group.name + ' · cập nhật ' + p(now.getUTCHours()) + ':' + p(now.getUTCMinutes()) + ':' +
      p(now.getUTCSeconds()) + ' · Nguồn: ' + (state.rtStatus === 'open' ? 'SSI realtime' : 'VNDirect') + '. Bấm một mã để vào điện.';
  }

  // ---------- Gõ mõ ----------

  function knock() {
    prefs.merit = (prefs.merit || 0) + 1;
    savePrefs();
    renderMerit();
    const mo = $('tp-mo');
    mo.classList.remove('hit'); void mo.offsetWidth; mo.classList.add('hit');
    const rip = document.createElement('span');
    rip.className = 'tp-ripple';
    mo.appendChild(rip);
    setTimeout(function () { rip.remove(); }, 650);
    floatText('+1 công đức', mo);
    altar.ring();
    woodblock();
  }

  function renderMerit() {
    $('tp-merit').textContent = fmtInt(prefs.merit || 0) + ' công đức';
  }

  function renderSession() {
    const s = tp.session(Date.now());
    $('tp-session').textContent = s.label;
    $('tp-session').className = 'tp-session ' + s.id;
  }

  // ---------- Lời khấn & nhang (Supabase) ----------

  function openChannel() {
    const sym = state.symbol;
    const token = state.token;
    state.rows = [];
    renderRows();
    if (state.channel) { try { client.removeChannel(state.channel); } catch (e) { /* bỏ qua */ } state.channel = null; }
    state.online = 1;
    renderOnline();
    if (!client) { goOffline(sym); return; }

    const since = new Date(Date.now() - cfg.prayerHours * 3600000).toISOString();
    client.from('temple_prayers')
      .select('id, symbol, user_id, author_name, kind, body, created_at')
      .eq('symbol', sym).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(cfg.prayerLimit)
      .then(function (res) {
        if (token !== state.token || sym !== state.symbol) return;
        if (res.error) {
          if (missingTable(res.error)) goOffline(sym);
          else showNotice(messageOf(res.error));
          return;
        }
        state.offline = false;
        state.rows = res.data.reverse();
        renderRows();
        renderOnline();
      }, function () { if (sym === state.symbol) goOffline(sym); });

    try {
      const ch = client.channel('temple-' + sym, { config: { presence: { key: me.id || dharma } } });
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'temple_prayers', filter: 'symbol=eq.' + sym },
        function (p) { if (sym === state.symbol) addRow(p.new, true); })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'temple_prayers' },
          function (p) { if (sym === state.symbol && p.old) dropRow(p.old.id); })
        .on('presence', { event: 'sync' }, function () {
          state.online = Math.max(1, Object.keys(ch.presenceState()).length);
          renderOnline();
        })
        .subscribe(function (status) {
          state.channelState = status;
          if (status === 'SUBSCRIBED') ch.track({ name: dharma, at: Date.now() });
          renderOnline();
        });
      state.channel = ch;
    } catch (e) { /* không có realtime: vẫn khấn được, chỉ không thấy người khác ngay */ }
  }

  function goOffline(sym) {
    state.offline = true;
    const all = loadLocal();
    const from = Date.now() - cfg.prayerHours * 3600000;
    state.rows = (all[sym] || []).filter((r) => Date.parse(r.created_at) >= from);
    renderRows();
    renderOnline();
  }

  function renderOnline() {
    $('tp-online').textContent = state.online;
    const b = $('tp-mode');
    if (state.offline) { b.textContent = 'chỉ lưu trên máy này'; b.title = 'Lời khấn chung chưa bật trên máy chủ, lời khấn đang lưu tạm trên máy này.'; b.hidden = false; }
    else if (state.channelState && state.channelState !== 'SUBSCRIBED') { b.textContent = 'mất kết nối'; b.title = ''; b.hidden = false; }
    else b.hidden = true;
  }

  async function pray(text) {
    const body = tp.cleanPrayer(text, cfg.maxLen);
    if (!body) { $('tp-input').focus(); return; }
    const ok = await send('pray', body);
    if (!ok) return;
    $('tp-input').value = '';
    floatText('🙏 ' + body, $('tp-pray'));
    altar.puff();
    bell();
  }

  async function lightIncense() {
    const ok = await send('incense', '');
    if (!ok) return;
    floatText('+1 nén nhang', $('tp-light'));
    bell();
  }

  async function send(kind, body) {
    if (state.sending) return false;
    const sym = state.symbol;
    if (state.offline || !client) {
      const row = { id: 'l' + Date.now(), symbol: sym, user_id: me.id, author_name: dharma, kind: kind, body: body,
        created_at: new Date().toISOString() };
      const all = loadLocal();
      all[sym] = (all[sym] || []).concat(row).slice(-cfg.prayerLimit);
      saveLocal(all);
      addRow(row, false);
      recordWish(sym, kind);
      return true;
    }
    state.sending = true;
    $('tp-pray').disabled = $('tp-light').disabled = true;
    let res;
    try {
      res = await client.from('temple_prayers').insert({ symbol: sym, kind: kind, body: body })
        .select('id, symbol, user_id, author_name, kind, body, created_at').single();
    } catch (err) {
      res = { error: err };
    }
    state.sending = false;
    $('tp-pray').disabled = $('tp-light').disabled = false;
    if (res.error) {
      if (missingTable(res.error)) { goOffline(sym); return send(kind, body); }
      showNotice(messageOf(res.error));
      return false;
    }
    addRow(res.data, false);
    recordWish(sym, kind);
    return true;
  }

  async function removeRow(id) {
    if (!window.confirm('Xóa lời khấn này?')) return;
    if (state.offline) {
      const all = loadLocal();
      all[state.symbol] = (all[state.symbol] || []).filter((r) => String(r.id) !== id);
      saveLocal(all);
      dropRow(id);
      return;
    }
    let res;
    try { res = await client.from('temple_prayers').delete().eq('id', Number(id)); } catch (err) { res = { error: err }; }
    if (res.error) { showNotice(messageOf(res.error)); return; }
    dropRow(id);
  }

  function addRow(row, fromOthers) {
    if (!row || row.symbol !== state.symbol || state.rows.some((r) => String(r.id) === String(row.id))) return;
    state.rows.push(row);
    if (state.rows.length > cfg.prayerLimit * 2) state.rows.shift();
    state.fresh = String(row.id);
    renderRows();
    if (row.kind === 'incense') altar.spark();
    if (fromOthers && row.user_id !== me.id) {
      floatText(row.kind === 'incense' ? (row.author_name || 'Đạo hữu') + ' thắp nhang' : '🙏 ' + row.body, $('tp-plaque'));
    }
  }

  function dropRow(id) {
    const n = state.rows.length;
    state.rows = state.rows.filter((r) => String(r.id) !== String(id));
    if (state.rows.length !== n) renderRows();
  }

  function renderRows() {
    const prayers = state.rows.filter((r) => r.kind === 'pray');
    $('tp-count').textContent = prayers.length;
    $('tp-log-n').textContent = state.rows.length;
    const admin = ctx.profile.role === 'admin';
    $('tp-list').innerHTML = state.rows.length ? state.rows.slice().reverse().map(function (r) {
      const mine = r.user_id === me.id;
      const name = mine ? dharma : (r.author_name || 'Đạo hữu');
      const del = mine || admin ? '<button type="button" class="tp-del" data-del="' + esc(String(r.id)) + '" aria-label="Xóa lời khấn" title="Xóa">×</button>' : '';
      const inc = r.kind === 'incense';
      return '<li class="tp-row' + (mine ? ' mine' : '') + (String(r.id) === state.fresh ? ' fresh' : '') + '">' +
        '<span class="tp-ava' + (inc ? ' incense' : '') + '" aria-hidden="true">' + (inc ? '🪔' : esc(initial(name))) + '</span>' +
        '<span><span class="tp-row-meta"><b>' + (mine ? 'Bạn' : esc(name)) + '</b> · ' + fmtTime(r.created_at) + '</span>' +
        '<span class="tp-row-body">' + (inc ? 'Thắp một nén nhang' + (r.body ? ': ' + esc(r.body) : '') : esc(r.body)) + '</span></span>' +
        '<span class="tp-row-side">' + del + '</span></li>';
    }).join('') : '<li class="tp-foot">Chưa có lời khấn nào cho ' + esc(state.symbol) + '. Hãy là người đầu tiên.</li>';
    state.fresh = '';
    renderIncense();
  }

  // Nén nhang = lượt thắp trong N phút gần nhất (nhang tàn dần theo thời gian).
  function renderIncense() {
    const now = Date.now();
    const span = cfg.incenseMinutes * 60000;
    const lit = state.rows.filter(function (r) {
      return r.kind === 'incense' && Date.parse(r.created_at) >= now - span;
    });
    $('tp-incense').textContent = lit.length;
    altar.setSticks(lit.slice(-MAX_STICKS).map((r) => Math.max(0.2, Math.min(1, 1 - (now - Date.parse(r.created_at)) / span))));
  }

  // ---------- Điện đông khách ----------

  // Mã được khấn / thắp nhang nhiều nhất 24 giờ qua (tối đa 1000 lượt gần nhất; demo offline: lời khấn trên máy này).
  async function loadHot() {
    const list = $('tp-hot-list');
    list.innerHTML = '<li class="tp-foot">Đang tải…</li>';
    const since = Date.now() - cfg.prayerHours * 3600000;
    let rows = [];
    if (state.offline || !client) {
      const all = loadLocal();
      Object.keys(all).forEach(function (sym) {
        (all[sym] || []).forEach(function (r) { if (Date.parse(r.created_at) >= since) rows.push(r); });
      });
    } else {
      let res;
      try {
        res = await client.from('temple_prayers').select('symbol, kind, user_id')
          .gte('created_at', new Date(since).toISOString()).order('created_at', { ascending: false }).limit(1000);
      } catch (err) { res = { error: err }; }
      if (res.error) {
        if (missingTable(res.error)) { goOffline(state.symbol); return loadHot(); }
        list.innerHTML = '<li class="tp-foot">' + esc(messageOf(res.error)) + '</li>';
        return;
      }
      rows = res.data || [];
    }
    const hot = tp.hotSymbols(rows, 10);
    const top = hot.length ? Math.max(1, hot[0].pray + hot[0].incense) : 1;
    list.innerHTML = hot.length ? hot.map(function (h, i) {
      const w = Math.max(6, Math.round(((h.pray + h.incense) / top) * 100));
      return '<li><button type="button" class="tp-hot-b' + (h.symbol === state.symbol ? ' on' : '') + '" data-sym="' + esc(h.symbol) + '">' +
        '<span class="tp-hot-i">' + (i + 1) + '</span><b>' + esc(h.symbol) + '</b>' +
        '<span><span class="tp-hot-n">' + h.pray + ' lời khấn · ' + h.incense + ' nén nhang · ' + h.people + ' đạo hữu</span>' +
        '<i class="tp-hot-bar" style="width:' + w + '%"></i></span></button></li>';
    }).join('') : '<li class="tp-foot">Chưa có ai khấn trong ' + cfg.prayerHours + ' giờ qua.</li>';
  }

  // ---------- Sổ linh nghiệm ----------

  function recordWish(sym, kind) {
    const q = state.quotes[sym];
    if (!q || !(q.price > 0)) return;
    saveWishes(tp.addWish(loadWishes(), { sym: sym, price: q.price, at: Date.now(), kind: kind }, WISH_MAX));
    renderLedger();
  }

  function priceOf(sym) {
    const q = state.quotes[sym];
    return q && q.price > 0 ? q.price : state.ledgerPx[sym] || null;
  }

  // Mã trong sổ không có trên bảng giá: tải giá đóng cửa gần nhất khi mở sổ (tối đa 20 mã mỗi lần).
  async function loadLedgerPrices() {
    renderLedger();
    if (state.ledgerLoading) return;
    const need = Array.from(new Set(loadWishes().map((w) => w.sym))).filter((s) => !priceOf(s) && uni.info[s]).slice(0, 20);
    if (!need.length) return;
    state.ledgerLoading = true;
    try {
      const res = await source.getHistoryBatch(need, TF);
      need.forEach(function (sym) {
        const q = res[sym] && res[sym].bars ? tp.fromBars(res[sym].bars) : null;
        if (q && q.price > 0) state.ledgerPx[sym] = q.price;
      });
    } catch (err) { /* giữ "–" cho mã chưa có giá */ }
    state.ledgerLoading = false;
    renderLedger();
  }

  function renderLedger() {
    const L = tp.ledger(loadWishes(), priceOf);
    $('tp-ledger-n').textContent = L.rows.length;
    $('tp-ledger-clear').hidden = !L.rows.length;
    const sum = $('tp-ledger-sum');
    if (!L.rows.length) {
      sum.innerHTML = '<p class="tp-foot" style="grid-column:1/-1">Mỗi lần khấn hoặc thắp nhang, giá lúc đó được ghi vào sổ để xem lời khấn có linh không.</p>';
    } else if (!L.total) {
      sum.innerHTML = '<p class="tp-foot" style="grid-column:1/-1">' + (state.ledgerLoading ? 'Đang tải giá…' : 'Chưa có giá hiện tại để đối chiếu.') + '</p>';
    } else {
      const cls = L.avg >= 0.005 ? 'up' : L.avg <= -0.005 ? 'down' : 'ref';
      sum.innerHTML = '<div><b>' + L.hit + '/' + L.total + '</b><span>lần linh</span></div>' +
        '<div><b>' + Math.round(L.rate * 100) + '%</b><span>tỷ lệ linh</span></div>' +
        '<div><b class="' + cls + '">' + sign(L.avg / 100) + fmt2(L.avg) + '%</b><span>bình quân từ lúc khấn</span></div>';
    }
    $('tp-ledger-list').innerHTML = L.rows.slice(0, 50).map(function (r) {
      const cls = r.pct == null ? '' : r.pct >= 0.005 ? 'up' : r.pct <= -0.005 ? 'down' : 'ref';
      return '<li class="tp-row"><span class="tp-ava' + (r.kind === 'incense' ? ' incense' : '') + '" aria-hidden="true">' +
        (r.kind === 'incense' ? '🪔' : '🙏') + '</span>' +
        '<span><span class="tp-row-meta"><b>' + esc(r.sym) + '</b> · ' + (r.kind === 'incense' ? 'thắp nhang' : 'khấn') + ' · ' +
        fmtTime(new Date(r.at).toISOString()) + '</span><span class="tp-row-body">' + fmt2(r.price) + ' → ' + (r.now ? fmt2(r.now) : '–') +
        (r.pct == null ? '' : r.hit ? ' · linh' : ' · chưa linh') + '</span></span>' +
        '<span class="tp-row-side ' + cls + '">' + (r.pct == null ? '' : sign(r.pct / 100) + fmt2(r.pct) + '%') + '</span></li>';
    }).join('');
  }

  function loadWishes() {
    try { return tp.cleanWishes(JSON.parse(localStorage.getItem(WISH_KEY)), WISH_MAX); } catch (e) { return []; }
  }

  function saveWishes(list) {
    try { localStorage.setItem(WISH_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Xin xăm (lắc ống, rút một que) ----------

  function showFortune() {
    const f = tp.fortune(me.id || dharma, state.symbol, tp.dayKey(Date.now()));
    const tube = $('tp-tube');
    $('tp-dialog-title').textContent = 'Đang lắc ống xăm…';
    $('tp-dialog-body').innerHTML = '<p class="tp-note">Thành tâm nghĩ về ' + esc(state.symbol) + '.</p>';
    tube.classList.remove('drawn');
    tube.classList.add('shake');
    $('tp-dialog').hidden = false;
    $('tp-dialog-close').focus();
    woodblock();
    setTimeout(function () {
      if ($('tp-dialog').hidden) return;
      tube.classList.remove('shake');
      tube.classList.add('drawn');
      $('tp-dialog-title').textContent = 'Quẻ ' + state.symbol + ' hôm nay';
      $('tp-dialog-body').innerHTML =
        '<p class="tp-fortune-rank ' + f.rank + '">Quẻ ' + esc(f.title) + '</p>' +
        '<p class="tp-fortune-text">' + esc(f.text) + '</p>' +
        '<p class="tp-note">Mỗi ngày một quẻ cho mỗi mã. Chỉ để vui, không phải khuyến nghị đầu tư.</p>';
      bell();
    }, reducedMotion() ? 0 : 1100);
  }

  function closeDialog() { $('tp-dialog').hidden = true; $('tp-fortune').focus(); }

  // ---------- Gieo quẻ tử vi ----------

  function initTuvi() {
    const sel = $('tv-hour');
    sel.required = true;
    const p = (n) => String(n).padStart(2, '0');
    sel.innerHTML = '<option value="" disabled selected>Chọn giờ sinh</option>' + tv.HOURS.map(function (h) {
      return '<option value="' + h.id + '">Giờ ' + h.name + ' (' + p(h.from) + 'h–' + p(h.to) + 'h)</option>';
    }).join('');
    const saved = loadTv();
    if (saved) {
      $('tv-date').value = saved.date;
      sel.value = String(saved.hour);
      state.tvMale = saved.male;
    }
    paintSex();
    const first = readBirth();
    if (first) { tview.setBirth(first); showWho(first); }
    $('tv-edit').addEventListener('click', function () { $('tv-who').hidden = true; $('tv-keep-form').hidden = true; $('tv-form').hidden = false; $('tv-date').focus(); });
    $('tv-keep').addEventListener('click', function () { $('tv-keep-form').hidden = false; $('tv-keep-name').focus(); });
    $('tv-keep-cancel').addEventListener('click', function () { $('tv-keep-form').hidden = true; });
    $('tv-keep-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const cur = loadTv();
      const name = $('tv-keep-name').value.trim();
      if (!cur || !name) return;
      savePeople(VST.tuviPro.people.save(loadPeople(), { name: name, date: cur.date, hour: cur.hour, male: cur.male }));
      $('tv-keep-form').hidden = true;
      $('tv-keep-name').value = '';
      const b = readBirth();
      if (b) showWho(b);
    });
    $('tv-drop').addEventListener('click', function () {
      const cur = loadTv();
      const hit = cur && VST.tuviPro.people.find(loadPeople(), cur);
      if (!hit) return;
      savePeople(VST.tuviPro.people.remove(loadPeople(), hit.id));
      const b = readBirth();
      if (b) showWho(b);
    });
    $('tv-person').addEventListener('change', function () {
      const p = loadPeople().find((x) => x.id === this.value);
      if (!p) return;
      $('tv-date').value = p.date;
      $('tv-hour').value = String(p.hour);
      state.tvMale = p.male;
      paintSex();
      const b = readBirth();
      if (!b) return;
      saveTv({ date: p.date, hour: p.hour, male: p.male });
      tview.setBirth(b);
      showWho(b);
      castTuvi(b, false);
    });
    document.querySelectorAll('.tv-form .seg button').forEach(function (b) {
      b.addEventListener('click', function () { state.tvMale = b.dataset.male === '1'; paintSex(); });
    });
    $('tv-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const birth = readBirth();
      if (!birth) { showNotice('Ngày sinh chưa hợp lệ (từ 1900 đến 2100).'); return; }
      saveTv({ date: $('tv-date').value, hour: birth.hour, male: birth.male });
      tview.setBirth(birth);
      showWho(birth);
      if (tview.tab() !== 'que') tview.show('que');
      castTuvi(birth, true);
    });
  }

  // Đã có ngày sinh: thu gọn form thành một dòng tóm tắt + nút Sửa.
  function showWho(b) {
    const c = tv.chart(b);
    if (!c) return;
    const p = (n) => String(n).padStart(2, '0');
    $('tv-who-text').innerHTML = 'Sinh <b>' + p(b.d) + '/' + p(b.m) + '/' + b.y + '</b> · giờ ' + esc(c.hourName) + ' · ' + (b.male ? 'Nam' : 'Nữ') +
      ' · tuổi <b>' + esc(c.year.name) + '</b> · mệnh ' + esc(c.napAm.name);
    $('tv-who').hidden = false;
    $('tv-form').hidden = true;
    // Sổ người xem: chọn nhanh người khác, lưu / xóa người đang xem.
    const list = loadPeople();
    const cur = { date: b.y + '-' + p(b.m) + '-' + p(b.d), hour: b.hour, male: b.male };
    const hit = VST.tuviPro.people.find(list, cur);
    if (hit) $('tv-who-text').innerHTML = '<b>' + esc(hit.name) + '</b> · ' + $('tv-who-text').innerHTML;
    const sel = $('tv-person');
    sel.hidden = !list.length;
    sel.innerHTML = (hit ? '' : '<option value="" selected>Người đang xem</option>') +
      list.map((x) => '<option value="' + esc(x.id) + '"' + (hit && hit.id === x.id ? ' selected' : '') + '>' + esc(x.name) + ' (' + esc(x.date.slice(0, 4)) + ')</option>').join('');
    $('tv-keep').hidden = !!hit;
    $('tv-drop').hidden = !hit;
  }

  function loadPeople() {
    try { return VST.tuviPro.people.clean(JSON.parse(localStorage.getItem(PEOPLE_KEY))); } catch (e) { return []; }
  }
  function savePeople(list) {
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(list)); } catch (e) { /* bỏ qua */ }
  }

  function paintSex() {
    document.querySelectorAll('.tv-form .seg button').forEach(function (b) {
      const on = (b.dataset.male === '1') === state.tvMale;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    });
  }

  function readBirth() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec($('tv-date').value || '');
    const hour = parseInt($('tv-hour').value, 10);
    if (!m || !(hour >= 0 && hour <= 11)) return null;
    const b = { y: +m[1], m: +m[2], d: +m[3], hour: hour, male: state.tvMale };
    return tv.validDate(b.y, b.m, b.d) ? b : null;
  }

  // Đổi mã: gieo lại ngay (không hiệu ứng) nếu đã có ngày sinh lưu trên máy; chưa có thì hiện lời mời.
  function renderTuviSaved() {
    if (state.tvBusy) return;
    const saved = loadTv();
    const m = saved && /^(\d{4})-(\d{2})-(\d{2})$/.exec(saved.date);
    if (m && tv.validDate(+m[1], +m[2], +m[3])) castTuvi({ y: +m[1], m: +m[2], d: +m[3], hour: saved.hour, male: saved.male }, false);
    else $('tv-out').innerHTML = '<div class="tv-empty">' + baguaSvg() +
      '<p>Nhập ngày giờ sinh để lập lá số và gieo quẻ cho <b>' + esc(state.symbol) + '</b>.</p></div>';
  }

  function castTuvi(birth, animate) {
    const out = $('tv-out');
    const sym = state.symbol;
    const chart = tv.chart(birth);
    if (!chart) { showNotice('Không lập được lá số cho ngày sinh này.'); return; }
    const info = uni.info[sym];
    const reading = tv.reading(chart, { sym: sym, industry: info ? info.industry : '', nowMs: Date.now() });
    if (!animate || reducedMotion()) { out.innerHTML = tuviHtml(chart, reading); fillRing(); return; }
    state.tvBusy = true;
    $('tv-go').disabled = true;
    out.innerHTML = '<div class="tv-coins" aria-label="Đang gieo quẻ"><i class="tv-coin"></i><i class="tv-coin"></i><i class="tv-coin"></i></div>' +
      '<p class="tv-hint" style="text-align:center">Gieo ba đồng xu sáu lần…</p>';
    woodblock();
    setTimeout(function () {
      state.tvBusy = false;
      $('tv-go').disabled = false;
      if (sym !== state.symbol) { renderTuviSaved(); return; }
      out.innerHTML = tuviHtml(chart, reading);
      $('tv-panes').scrollTop = 0;
      fillRing();
      bell(0.08);
    }, 1300);
  }

  function fillRing() {
    const fg = $('tv-out').querySelector('.tv-ring .fg');
    if (!fg) return;
    requestAnimationFrame(function () { requestAnimationFrame(function () { fg.style.strokeDashoffset = fg.dataset.to; }); });
  }

  function tuviHtml(c, r) {
    const C = 2 * Math.PI * 46;
    const rank = r.rank;
    const hours = r.hours.all.map(function (h) {
      const on = r.hours.trading.some((x) => x.id === h.id);
      return '<span' + (on ? ' class="on"' : '') + '>' + esc(h.name) + ' ' + h.from + '–' + h.to + 'h</span>';
    }).join('');
    const parts = r.parts.map(function (p) {
      return '<li><span class="num ' + (p.pts > 0 ? 'up' : p.pts < 0 ? 'down' : 'ref') + '">' + (p.pts > 0 ? '+' : '') + p.pts + '</span>' +
        '<span>' + esc(p.text) + '</span></li>';
    }).join('');
    return '<div class="tv-result">' +
        '<div class="tv-ring tv-rank-' + rank.id + '" role="img" aria-label="Điểm quẻ ' + r.score + ' trên 100">' +
          '<svg viewBox="0 0 104 104" aria-hidden="true"><circle class="bg" cx="52" cy="52" r="46"/>' +
          '<circle class="fg" cx="52" cy="52" r="46" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) +
          '" data-to="' + (C * (1 - r.score / 100)).toFixed(1) + '"/></svg>' +
          '<b>' + r.score + '<small>/ 100</small></b></div>' +
        '<div><p class="tv-title tv-rank-' + rank.id + '">Quẻ ' + esc(rank.title) + ' · ' + esc(r.sym) + '</p>' +
          '<p class="tv-sub">' + esc(rank.text) + '</p>' +
          '<p class="tv-hint">Mệnh ' + esc(r.userElement) + ' · ' + esc(r.sym) + ' hành ' + esc(r.symElement) + ' · ngày ' + esc(r.day.name) + ' (hành ' + esc(r.dayElement) + ')</p>' +
          '<div class="tv-hex" aria-hidden="true">' + r.lines.map((b, i) => '<i' + (b ? ' class="yang"' : '') + ' style="animation-delay:' + (i * 0.12).toFixed(2) + 's"></i>').join('') + '</div>' +
        '</div></div>' +
      '<ul class="tv-parts">' + parts + '</ul>' +
      '<div class="tv-card"><h3>Lời quẻ</h3><p>' + esc(r.advice) + '</p></div>' +
      yearCard(c, r) +
      '<div class="tv-card"><h3>Giờ hoàng đạo hôm nay</h3><div class="tv-hours">' + hours + '</div>' +
        '<p class="tv-hint">Tô vàng là giờ rơi vào phiên giao dịch.</p></div>' +
      (r.trait.length ? '<div class="tv-card"><h3>Cung Mệnh: ' + esc(c.menhEmpty ? 'vô chính diệu' : r.menhStars.join(', ')) + '</h3>' +
        r.trait.map((t) => '<p>' + esc(t) + '</p>').join('') + '</div>' : '') +
      '<div class="tv-goto"><button type="button" class="btn btn-sm" data-tvgo="chart">Xem lá số đầy đủ</button>' +
        '<button type="button" class="btn btn-sm" data-tvgo="bazi">Tứ trụ</button><button type="button" class="btn btn-sm" data-tvgo="dich">Gieo quẻ Kinh Dịch</button></div>';
  }

  // Vận năm (đại vận, tiểu hạn ở cung Tài Bạch / Quan Lộc / Mệnh) và quẻ Kinh Dịch theo mã (VST.tuviPro).
  function yearCard(c, r) {
    const P = VST.tuviPro;
    if (!P) return '';
    const cp = P.chartPro(c.birth, { nowMs: Date.now() });
    const ip = P.interpret(cp);
    const v = cp.view;
    const th = cp.palaces[v.tieuHan], ithT = ip.palaces[v.tieuHan];
    const dv = v.daiVan >= 0 ? cp.palaces[v.daiVan] : null;
    const tone = { good: 'thuận', mid: 'bình', bad: 'cần giữ gìn' };
    const q = P.castMaiHoa(Date.now(), P.symbolNumber(r.sym));
    const lines = [
      'Năm ' + v.name + ' (' + v.tuoi + ' tuổi): tiểu hạn ở cung ' + th.name + ', ' + tone[ithT.tone] + '.',
      dv ? 'Đại vận ' + dv.daiVan + '–' + (dv.daiVan + 9) + ' tuổi ở cung ' + dv.name + ', ' + tone[ip.palaces[dv.chi].tone] + '.' : '',
      'Quẻ Dịch theo mã ' + r.sym + ' lúc này: ' + q.main.full + ' (' + q.verdict.title + '). ' + q.main.text,
    ].filter(Boolean);
    return '<div class="tv-card"><h3>Vận năm và quẻ Dịch</h3><ul class="tv-lines">' + lines.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
      '<p class="tv-hint">Xem chi tiết ở tab Lá số và tab Kinh Dịch.</p></div>';
  }

  function baguaSvg() {
    return '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">' +
      '<circle cx="32" cy="32" r="12"/><path d="M32 20a6 6 0 0 1 0 12a6 6 0 0 0 0 12"/>' +
      '<path d="M24 6h16M24 10h6M34 10h6M54 24v16M58 24v16M24 58h16M24 54h16M6 24v6M6 34v6M10 24v16"/></svg>';
  }

  function loadTv() {
    try {
      const v = JSON.parse(localStorage.getItem(TUVI_KEY));
      if (!v || typeof v.date !== 'string' || !(v.hour >= 0 && v.hour <= 11)) return null;
      return { date: v.date, hour: v.hour | 0, male: v.male !== false };
    } catch (e) { return null; }
  }

  function saveTv(v) {
    try { localStorage.setItem(TUVI_KEY, JSON.stringify(v)); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Bàn thờ (canvas) ----------

  // Vẽ bát hương, nén nhang (cao theo phần còn lại), đốm lửa, khói, vòng sóng khi gõ mõ, cánh sen khi tím trần.
  // Chỉ chạy khi trang hiển thị; giảm chuyển động thì vẽ một khung tĩnh.
  function createAltar(canvas) {
    const g = canvas.getContext && canvas.getContext('2d');
    const S = { w: 0, h: 0, dpr: 1, sticks: [], smoke: [], rings: [], petals: [], motes: [], mood: 'ref', col: {}, raf: 0, last: 0, t: 0 };
    const noop = function () {};
    if (!g) return { setSticks: noop, setMood: noop, ring: noop, puff: noop, spark: noop, petals: noop, recolor: noop, wake: noop };
    for (let i = 0; i < 14; i++) S.motes.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.4, v: 0.004 + Math.random() * 0.01, p: Math.random() * 6.28 });
    recolor();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener('resize', resize);
    resize();
    // Khung ứng dụng ẩn/hiện iframe bằng class, không phát visibilitychange → hỏi lại định kỳ.
    setInterval(wake, 2000);

    function recolor() {
      const cs = getComputedStyle(document.documentElement);
      const v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d;
      S.col = {
        gold: v('--tp-gold', '#f5b942'), gold2: v('--tp-gold-2', '#ff7a45'), hi: v('--tp-gold-hi', '#fff1b8'),
        deep: v('--tp-gold-deep', '#9a6a12'), smoke: v('--tp-smoke', '#c9d1de'), up: v('--up', '#0ecb81'),
        ceil: v('--ceil', '#d946ef'), floor: v('--floor', '#22d3ee'), down: v('--down', '#f6465d'), dim: v('--text-dim', '#8b93a7'),
      };
      draw();
    }

    function resize() {
      const r = canvas.getBoundingClientRect();
      S.dpr = Math.min(2, window.devicePixelRatio || 1);
      S.w = Math.max(1, r.width); S.h = Math.max(1, r.height);
      canvas.width = Math.round(S.w * S.dpr); canvas.height = Math.round(S.h * S.dpr);
      draw();
      wake();
    }

    function geo() {
      const bw = Math.min(150, S.w * 0.36);
      const rimY = S.h - 58;
      return { cx: S.w / 2, rimY: rimY, bw: bw, maxH: Math.max(40, rimY - 54) };
    }

    function tips() {
      const G = geo(), n = S.sticks.length;
      return S.sticks.map(function (left, i) {
        const x = G.cx + (n === 1 ? 0 : (i / (n - 1) - 0.5) * G.bw * 0.62);
        return { x: x + (x - G.cx) * 0.08, y: G.rimY - G.maxH * (0.45 + 0.55 * left), bx: x, by: G.rimY + 4 };
      });
    }

    function step(dt) {
      S.t += dt;
      tips().forEach(function (q) {
        if (Math.random() < dt * 9) S.smoke.push({ x: q.x, y: q.y - 2, vx: (Math.random() - 0.5) * 6, vy: -(14 + Math.random() * 10), r: 1.5, a: 0.32, ph: Math.random() * 6.28 });
      });
      S.smoke = S.smoke.filter(function (p) {
        p.ph += dt * 1.6;
        p.x += (p.vx + Math.sin(p.ph) * 7) * dt; p.y += p.vy * dt;
        p.r += dt * 5.5; p.a -= dt * 0.085;
        return p.a > 0 && p.y > -20;
      });
      if (S.smoke.length > 260) S.smoke.splice(0, S.smoke.length - 260);
      S.rings = S.rings.filter(function (r) { r.k += dt / 0.9; return r.k < 1; });
      S.petals = S.petals.filter(function (p) {
        p.y += p.vy * dt; p.x += Math.sin(S.t * p.f + p.ph) * 18 * dt; p.rot += p.vr * dt;
        return p.y < S.h + 20;
      });
      S.motes.forEach(function (m) { m.y -= m.v * dt * 3; if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); } });
    }

    function draw() {
      if (!S.w || !S.col.gold) return;
      const c = S.col, G = geo();
      g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      g.clearRect(0, 0, S.w, S.h);

      // Vầng hào quang, màu theo trạng thái giá của mã.
      const moodCol = S.mood === 'ceil' ? c.ceil : S.mood === 'floor' ? c.floor : S.mood === 'up' ? c.up : S.mood === 'down' ? c.down : c.gold;
      const pulse = 0.5 + 0.5 * Math.sin(S.t * 1.3);
      const hy = G.rimY - G.maxH * 0.55;
      const halo = g.createRadialGradient(G.cx, hy, 4, G.cx, hy, Math.max(60, G.maxH * 0.95));
      halo.addColorStop(0, alpha(moodCol, 0.2 + pulse * 0.06));
      halo.addColorStop(1, alpha(moodCol, 0));
      g.fillStyle = halo;
      g.fillRect(0, 0, S.w, S.h);

      // Bụi vàng lơ lửng.
      S.motes.forEach(function (m) {
        const k = Math.sin(S.t + m.p);
        g.fillStyle = alpha(c.gold, 0.18 + 0.2 * k * k);
        g.beginPath(); g.arc(m.x * S.w, m.y * S.h, m.r, 0, 6.283); g.fill();
      });

      // Vòng sóng khi gõ mõ.
      S.rings.forEach(function (r) {
        g.strokeStyle = alpha(c.gold, 0.5 * (1 - r.k));
        g.lineWidth = 2;
        g.beginPath(); g.ellipse(G.cx, G.rimY, G.bw * 0.5 + r.k * S.w * 0.45, 10 + r.k * 46, 0, 0, 6.283); g.stroke();
      });

      // Khói.
      S.smoke.forEach(function (p) {
        g.fillStyle = alpha(c.smoke, Math.max(0, p.a) * 0.55);
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      });

      // Nén nhang: chưa có ai thắp thì vẽ 3 nén chưa cháy, mờ.
      const T = tips();
      const unlit = !T.length;
      const list = unlit ? [-1, 0, 1].map((k) => ({ x: G.cx + k * G.bw * 0.16, y: G.rimY - G.maxH * 0.75, bx: G.cx + k * G.bw * 0.16, by: G.rimY + 4 })) : T;
      list.forEach(function (s, i) {
        g.strokeStyle = unlit ? alpha(c.dim, 0.5) : alpha(c.deep, 0.95);
        g.lineWidth = 2.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(s.bx, s.by); g.lineTo(s.x, s.y); g.stroke();
        if (unlit) return;
        const fl = 0.75 + 0.25 * Math.sin(S.t * 9 + i * 1.7) * Math.sin(S.t * 5.3 + i);
        const glow = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, 11);
        glow.addColorStop(0, alpha(c.hi, 0.95 * fl));
        glow.addColorStop(0.35, alpha(c.gold2, 0.7 * fl));
        glow.addColorStop(1, alpha(c.gold2, 0));
        g.fillStyle = glow;
        g.beginPath(); g.arc(s.x, s.y, 11, 0, 6.283); g.fill();
      });

      // Bát hương.
      const bw = G.bw, y = G.rimY;
      const body = g.createLinearGradient(G.cx - bw / 2, 0, G.cx + bw / 2, 0);
      body.addColorStop(0, alpha(c.deep, 0.9)); body.addColorStop(0.45, alpha(c.gold, 0.95)); body.addColorStop(1, alpha(c.deep, 0.9));
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(G.cx - bw / 2, y);
      g.bezierCurveTo(G.cx - bw / 2, y + 30, G.cx - bw * 0.3, y + 38, G.cx - bw * 0.22, y + 40);
      g.lineTo(G.cx + bw * 0.22, y + 40);
      g.bezierCurveTo(G.cx + bw * 0.3, y + 38, G.cx + bw / 2, y + 30, G.cx + bw / 2, y);
      g.closePath(); g.fill();
      g.fillStyle = alpha(c.deep, 0.95);
      g.beginPath(); g.ellipse(G.cx, y, bw / 2, 8, 0, 0, 6.283); g.fill();
      g.strokeStyle = alpha(c.hi, 0.6); g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(G.cx, y, bw / 2, 8, 0, 3.3, 6.12); g.stroke();
      g.strokeStyle = alpha(c.hi, 0.35);
      g.beginPath(); g.moveTo(G.cx - bw * 0.36, y + 18); g.quadraticCurveTo(G.cx, y + 26, G.cx + bw * 0.36, y + 18); g.stroke();

      // Cánh sen rơi.
      S.petals.forEach(function (p) {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.fillStyle = alpha(p.c, 0.85);
        g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, 6.283); g.fill();
        g.restore();
      });
    }

    function frame(ts) {
      S.raf = 0;
      if (!pageVisible()) return;
      const dt = S.last ? Math.min(0.05, (ts - S.last) / 1000) : 0.016;
      S.last = ts;
      step(dt);
      draw();
      if (!reducedMotion()) S.raf = requestAnimationFrame(frame);
    }

    function wake() {
      if (S.raf || !pageVisible()) return;
      S.last = 0;
      if (reducedMotion()) { draw(); return; }
      S.raf = requestAnimationFrame(frame);
    }

    function alpha(col, a) {
      const s = String(col).trim();
      let r, gg, b;
      if (s[0] === '#') {
        const h = s.length === 4 ? s.slice(1).split('').map((x) => x + x).join('') : s.slice(1, 7);
        r = parseInt(h.slice(0, 2), 16); gg = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
      } else {
        const m = s.match(/[\d.]+/g) || [200, 200, 200];
        r = +m[0]; gg = +m[1]; b = +m[2];
      }
      return 'rgba(' + r + ',' + gg + ',' + b + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
    }

    return {
      setSticks: function (arr) { S.sticks = arr; draw(); wake(); },
      setMood: function (m) { S.mood = m || 'ref'; draw(); },
      ring: function () { if (!reducedMotion()) { S.rings.push({ k: 0 }); wake(); } },
      puff: function () {
        if (reducedMotion()) return;
        const G = geo();
        for (let i = 0; i < 18; i++) S.smoke.push({ x: G.cx + (Math.random() - 0.5) * G.bw * 0.5, y: G.rimY - 6, vx: (Math.random() - 0.5) * 18, vy: -(20 + Math.random() * 18), r: 2, a: 0.4, ph: Math.random() * 6.28 });
        wake();
      },
      spark: function () { if (!reducedMotion()) { S.rings.push({ k: 0.3 }); wake(); } },
      petals: function () {
        if (reducedMotion()) return;
        const cols = [S.col.ceil, '#f9a8d4', S.col.gold];
        for (let i = 0; i < 30; i++) {
          S.petals.push({ x: Math.random() * S.w, y: -10 - Math.random() * S.h * 0.6, vy: 30 + Math.random() * 40, s: 4 + Math.random() * 4,
            rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 3, f: 1 + Math.random(), ph: Math.random() * 6.28, c: cols[i % 3] });
        }
        wake();
      },
      recolor: recolor,
      wake: wake,
    };
  }

  // ---------- Hiệu ứng chữ bay ----------

  function floatText(text, from) {
    const fx = $('tp-fx');
    const r = from.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'tp-float';
    el.textContent = text;
    el.style.left = Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)) + 'px';
    el.style.top = Math.max(20, r.top) + 'px';
    fx.appendChild(el);
    setTimeout(function () { el.remove(); }, 1900);
  }

  // ---------- Âm thanh (Web Audio, tự tổng hợp — không tải file) ----------

  function soundOn() { return prefs.sound !== false; }

  function ac() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!audio.ctx) audio.ctx = new C();
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return audio.ctx;
  }

  // Tiếng mõ gỗ: sóng sin tắt nhanh.
  function woodblock() {
    if (!soundOn()) return;
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    [[620, 0.5], [1240, 0.18]].forEach(function (p) {
      const o = a.createOscillator(), gn = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(p[0], t);
      o.frequency.exponentialRampToValueAtTime(p[0] * 0.82, t + 0.12);
      gn.gain.setValueAtTime(p[1], t);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(gn).connect(a.destination);
      o.start(t);
      o.stop(t + 0.18);
    });
  }

  // Tiếng chuông: vài họa âm tắt chậm.
  function bell(vol) {
    if (!soundOn()) return;
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const v = vol || 0.12;
    [[392, 1], [784, 0.45], [1047, 0.3], [1568, 0.15]].forEach(function (p) {
      const o = a.createOscillator(), gn = a.createGain();
      o.type = 'sine';
      o.frequency.value = p[0];
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(v * p[1], t + 0.02);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(gn).connect(a.destination);
      o.start(t);
      o.stop(t + 3.3);
    });
  }

  // Nhạc thiền: nốt trầm ngân + chuông nhỏ định kỳ. Dừng khi trang không hiển thị.
  function syncMusic() {
    const want = prefs.music && soundOn() && pageVisible();
    if (want && !audio.music) {
      const a = ac();
      if (!a) return;
      const gn = a.createGain();
      gn.gain.setValueAtTime(0.0001, a.currentTime);
      gn.gain.exponentialRampToValueAtTime(0.035, a.currentTime + 2);
      gn.connect(a.destination);
      const oscs = [110, 164.8, 220.5].map(function (f) {
        const o = a.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        o.connect(gn);
        o.start();
        return o;
      });
      const timer = setInterval(function () { bell(0.05); }, 8000);
      audio.music = { g: gn, oscs: oscs, timer: timer };
    } else if (!want && audio.music) {
      const m = audio.music;
      audio.music = null;
      clearInterval(m.timer);
      const t = audio.ctx.currentTime;
      m.g.gain.cancelScheduledValues(t);
      m.g.gain.setValueAtTime(m.g.gain.value || 0.0001, t);
      m.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      m.oscs.forEach((o) => o.stop(t + 0.7));
    }
  }

  function renderToggles() {
    const s = soundOn();
    const snd = $('tp-sound');
    snd.setAttribute('aria-pressed', String(s));
    snd.querySelector('use').setAttribute('href', s ? '#i-sound' : '#i-mute');
    snd.title = 'Âm thanh: ' + (s ? 'Bật' : 'Tắt');
    $('tp-music').setAttribute('aria-pressed', String(!!prefs.music));
    $('tp-music').title = 'Nhạc thiền: ' + (prefs.music ? 'Bật' : 'Tắt');
    syncMusic();
  }

  // Trang đang được nhìn thấy: tab trình duyệt hiện và (trong khung ứng dụng) iframe của trang đang mở.
  function pageVisible() {
    if (document.hidden) return false;
    try {
      const fe = window.frameElement;
      if (fe && getComputedStyle(fe).visibility === 'hidden') return false;
    } catch (e) { /* khác nguồn gốc */ }
    return true;
  }
  setInterval(function () { if (prefs.music) syncMusic(); }, 1500);

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // ---------- Tiện ích ----------

  function fmt2(v) { return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtInt(v) { return v.toLocaleString('vi-VN'); }
  function sign(v) { return v > 0.0005 ? '+' : ''; }
  function arrow(v) { return v > 0.0005 ? '▲' : v < -0.0005 ? '▼' : '■'; }
  function initial(name) { const w = String(name).trim().split(/\s+/); return (w[w.length - 1] || '?').charAt(0).toUpperCase(); }

  // Hôm nay: "13:20"; ngày khác: "29/09 13:20" (giờ Việt Nam).
  function fmtTime(iso) {
    const t = Date.parse(iso);
    if (!isFinite(t)) return '';
    const d = new Date(t + 7 * 3600000);
    const p = (n) => String(n).padStart(2, '0');
    const hm = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
    return tp.dayKey(t) === tp.dayKey(Date.now()) ? hm : p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + ' ' + hm;
  }

  function missingTable(err) {
    const msg = String((err && err.message) || '');
    return !!err && (err.code === '42P01' || err.code === 'PGRST205' || (/temple_prayers/.test(msg) && /does not exist|schema cache/.test(msg)));
  }

  // ---------- Chế độ trang: Điện khấn mã | Tử vi ----------
  function modeFromSearch(search) {
    const q = new URLSearchParams(search || '');
    if (q.get('tab') === 'tuvi') { setPageMode('tuvi', false); if (q.get('sec')) VST.TuviService.go(q.get('sec')); }
    else if (q.get('tab') === 'dien') setPageMode('dien', false);
  }
  function setPageMode(mode, push) {
    const tuvi = mode === 'tuvi';
    $('tp-main').hidden = tuvi;
    $('tvs-root').hidden = !tuvi;
    $('tp-modes').querySelectorAll('[data-mode]').forEach(function (b) {
      const on = (b.dataset.mode === 'tuvi') === tuvi;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (tuvi) VST.TuviService.start();
    if (push) {
      try {
        const q = new URLSearchParams(location.search);
        if (tuvi) q.set('tab', 'tuvi'); else { q.delete('tab'); q.delete('sec'); }
        const qs = q.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      } catch (e) { /* bỏ qua */ }
    }
  }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function messageOf(err) {
    if (!err) return 'Vui lòng thử lại sau.';
    if (err.name === 'DataError') return err.message;
    const msg = String(err.message || '');
    if (msg.indexOf('gửi quá nhanh') >= 0) return 'Đạo hữu khấn nhanh quá, xin đợi một lát.';
    if (err.code === '23514') return 'Lời khấn phải có từ 1 đến ' + cfg.maxLen + ' ký tự.';
    if (err.code || err.status) return VST.auth.errorMessage(err);
    return 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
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
      localStorage.setItem(STORE_KEY, JSON.stringify({ symbol: prefs.symbol, merit: prefs.merit || 0, sound: prefs.sound, music: !!prefs.music }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }

  function loadLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch (e) { return {}; }
  }

  function saveLocal(all) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); } catch (e) { /* bỏ qua */ }
  }
});
