// Trang bảng giá (priceboard.html): biểu đồ chỉ số trong ngày ở đầu trang, bảng giá theo nhóm
// (Danh mục của tôi, VN30, HNX30, ngành). Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.priceboard;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.priceboard.v1';
  // "Danh mục của tôi" = danh mục theo dõi chung với Đồ thị kỹ thuật (js/watch-store.js, localStorage vst.board.v1).
  const WS = VST.watchStore;
  const SYMBOL_RE = /^[A-Z0-9]{3,10}$/;
  const VN_OFFSET = 7 * 3600;
  const DAILY_TF = { label: 'Ngày', resolution: 'D', days: 45 }; // ~30 phiên: đủ TB20 KL cho ô Tổng KL đột biến
  const INTRADAY_TF = { label: '5 phút', resolution: '5', days: 7, intraday: true };
  const INTRADAY_FALLBACK = { label: '15 phút', resolution: '15', days: 7, intraday: true };
  const RT_TEXT = { connecting: 'Đang kết nối realtime…', open: 'Realtime', closed: 'Mất kết nối realtime, đang thử lại…' };

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const feed = new VST.SsiBoardFeed();

  // Nhóm: danh mục của tôi, các rổ chỉ số, rồi các ngành (cùng danh sách với trang RRG / Lọc mã).
  // Cả sàn HOSE / HNX / UPCoM (như tab sàn của SSI): mã lấy từ VST.universe, giá phiên qua 1 lệnh gọi mỗi sàn.
  const U = VST.universe;
  const X = VST.exchanges; // sàn theo ngày: HNX không còn cổ phiếu niêm yết từ 28/12/2026
  const exGroups = U ? (X ? X.list() : [['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']]).map(function (e) {
    return { id: 'ex-' + e[0], name: e[1], exchange: e[0], bulk: true, symbols: U.all.filter((s) => U.info[s].exchange === e[0]).sort() };
  }) : [];
  const snapSrc = VST.MarketSnapshotSource ? new VST.MarketSnapshotSource() : null;
  // Thỏa thuận: tổng giao dịch thỏa thuận cả phiên theo mã (cùng lệnh gọi cả sàn), không phải bảng giá.
  const ptGroup = snapSrc ? [{ id: 'pt', name: 'Thỏa thuận', pt: true, symbols: [] }] : [];
  // 'held': mã đang nắm theo Nhật ký lệnh của máy này (VST.journalHolds), tab chỉ hiện khi có vị thế.
  const groups = [{ id: 'mine', name: 'Danh mục của tôi' }, { id: 'held', name: 'Đang nắm', title: 'Mã đang nắm theo Nhật ký lệnh của máy này, kèm lãi lỗ tạm tính' }]
    .concat(cfg.groups)
    .concat(exGroups)
    .concat(ptGroup)
    .concat(VST.config.priceboard.sectors.map((s) => ({ id: 'sec-' + s.id, name: s.name, symbols: s.symbols, sector: true })));
  const JH = VST.journalHolds;
  const groupById = {};
  groups.forEach((g) => { groupById[g.id] = g; });

  const prefs = loadPrefs();
  const state = {
    // priceboard.html?group=held (vd. từ Nhật ký lệnh) mở thẳng nhóm đó; không thì nhóm xem lần trước.
    group: groupById[new URLSearchParams(location.search).get('group')] ? new URLSearchParams(location.search).get('group') : groupById[prefs.group] ? prefs.group : cfg.defaultGroup,
    compact: typeof prefs.compact === 'boolean' ? prefs.compact : window.innerWidth < 768,
    watchlist: WS.list(), // cả danh mục (có thể có mã Forex / coin / CK Mỹ thêm ở Đồ thị kỹ thuật); bảng chỉ hiện mã Việt Nam
    loadToken: 0,
    refreshing: false,
    lastRefresh: 0,
    rt: 'connecting',
    sort: prefs.sort || null,
    ptEx: ['all', 'hose', 'hnx', 'upcom'].indexOf(prefs.ptEx) >= 0 ? prefs.ptEx : 'all',
    quick: VST.priceboard.QUICK[prefs.quick] ? prefs.quick : '', // lọc nhanh (VST.priceboard.QUICK)
    pt: null, // { date, rows, isToday, at }
    detail: null, // mã đang mở trong hộp chi tiết
  };

  let breadthQueued = false;
  const table = new VST.PriceTable($('pb-table'), {
    onOpen: (s) => openDetail(s),
    onPin: togglePin,
    isPinned: (s) => state.watchlist.indexOf(s) >= 0,
    sort: prefs.sort || null,
    onSort: (s) => { state.sort = s; savePrefs(); },
    onSpike: (s, v) => spikeNote(s, v),
    onLimit: (s, lim, v) => limitNote(s, lim, v),
    onBreak: (s, v) => breakNote(s, v),
    onLose: (s, v) => breakNote(s, v, true),
    // Tab Đang nắm: lãi lỗ % tạm tính cạnh mã (như Nhật ký lệnh: đã trừ phí, thuế nếu bán hết ở giá hiện tại).
    symExtra: (s, v) => {
      if (state.group !== 'held') return null;
      const map = JH.get(), p = map && map[s], m = p && v.n ? JH.mark(p, v.n.price) : null;
      if (!m) return null;
      const t = (m.pct > 0 ? '+' : m.pct < 0 ? '−' : '') + Math.abs(m.pct * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
      const b = JH.badge(s, v.n.price);
      return { text: t, cls: m.pnl > 0 ? 'up' : m.pnl < 0 ? 'down' : 'ref', tip: b ? b.tip : '' };
    },
    onQuick: () => { if (!breadthQueued) { breadthQueued = true; requestAnimationFrame(() => { breadthQueued = false; renderBreadth(); }); } },
  });
  table.compact = state.compact;

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'priceboard');
  buildIndexCards();
  buildControls();
  renderHeldTab();
  showGroup();
  // Tên công ty (rê chuột vào mã, hộp chi tiết, gợi ý ô tìm theo tên): tải nền một lần / 7 ngày.
  if (VST.companyNames) VST.companyNames.load().then(function () { table.refreshNames(); fillSearchList(); if (state.detail) renderDetail(); }).catch(function () {});
  setInterval(tick, cfg.refreshMs);
  // Dòng độ rộng của nhóm đang xem (số mã tăng / đứng / giảm, GTGD, mạnh nhất / yếu nhất), vẽ lại 2 giây một lần khi trang hiện.
  setInterval(function () { if (!document.hidden) renderBreadth(); }, 2000);
  $('pb-breadth').addEventListener('click', function (e) {
    const o = e.target.closest('[data-open]');
    if (o) { openDetail(o.dataset.open); return; }
    if (!e.target.closest('[data-act="quick-off"]')) return;
    state.quick = ''; $('pb-quick').value = ''; $('pb-quick').classList.remove('active');
    table.setQuick(''); savePrefs(); renderBreadth();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - state.lastRefresh >= cfg.refreshMs) refreshAll();
  });
  window.addEventListener('online', refreshAll);

  // ---------- Điều khiển ----------

  function buildControls() {
    const tabs = groups.filter((g) => !g.sector);
    $('pb-groups').innerHTML = tabs.map((g) =>
      '<button type="button" data-group="' + g.id + '"' + (g.title ? ' title="' + esc(g.title) + '"' : '') + (g.id === 'held' ? ' hidden' : '') + '>' + esc(g.name) + '</button>').join('');
    $('pb-groups').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-group]');
      if (b) setGroup(b.dataset.group);
    });

    $('pb-sector').innerHTML = '<option value="">Ngành…</option>' + groups.filter((g) => g.sector).map((g) =>
      '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
    $('pb-sector').addEventListener('change', function () { if (this.value) setGroup(this.value); });
    const Q = VST.priceboard.QUICK;
    $('pb-quick').innerHTML = '<option value="">Lọc nhanh…</option>' + Object.keys(Q).map((k) => '<option value="' + k + '">' + esc(Q[k].label) + '</option>').join('');
    $('pb-quick').value = state.quick;
    $('pb-quick').classList.toggle('active', !!state.quick);
    table.setQuick(state.quick);
    $('pb-quick').addEventListener('change', function () {
      state.quick = this.value;
      this.classList.toggle('active', !!state.quick);
      table.setQuick(state.quick);
      savePrefs();
      renderBreadth();
    });

    $('pb-view').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-compact]');
      if (!b) return;
      state.compact = b.dataset.compact === '1';
      savePrefs();
      renderView();
      table.setCompact(state.compact);
    });
    renderView();

    $('pb-search').addEventListener('submit', function (e) {
      e.preventDefault();
      const input = $('pb-search-input');
      // Dán cả danh sách ("HPG, FPT, VNM"): thêm mọi mã Việt Nam tìm thấy lên đầu Danh mục của tôi.
      const vn = (w) => SYMBOL_RE.test(w) && WS.isVn(w, U && U.info);
      const parts = WS.split(input.value, (w) => vn(w.toUpperCase()));
      if (parts) {
        const syms = [], bad = [];
        parts.forEach(function (p) { const x = byName(p) || p.toUpperCase(); if (vn(x)) syms.push(x); else bad.push(p.toUpperCase()); });
        const r = WS.addFront(WS.list(), syms);
        input.value = '';
        input.blur();
        const msgs = [];
        if (bad.length) msgs.push('Không có trên bảng giá Việt Nam: ' + bad.slice(0, 8).join(', ') + (bad.length > 8 ? '…' : '') + '.');
        if (r.full) msgs.push(r.full + ' mã chưa thêm được vì danh mục đã đủ ' + WS.MAX + ' mã.');
        if (msgs.length) showNotice(msgs.join(' ')); else hideNotice();
        if (!syms.length) return;
        state.watchlist = r.list;
        WS.save(state.watchlist);
        if (state.group === 'mine') showGroup(); else setGroup('mine');
        table.highlight(syms[0]);
        return;
      }
      const s = byName(input.value) || input.value.trim().toUpperCase();
      if (!SYMBOL_RE.test(s)) { showNotice('Mã chứng khoán không hợp lệ: "' + input.value.trim() + '".'); return; }
      input.value = '';
      input.blur();
      if (table.hasSymbol(s)) { table.highlight(s); return; }
      // Mã chưa có trong nhóm đang xem: thêm lên đầu danh mục của tôi (chung với Đồ thị kỹ thuật) rồi chuyển sang đó.
      state.watchlist = WS.list();
      if (state.watchlist.indexOf(s) < 0) {
        if (!WS.hasRoom(state.watchlist)) { showNotice('Danh mục đã đủ ' + WS.MAX + ' mã. Bỏ bớt mã rồi thêm ' + s + '.'); return; }
        state.watchlist.unshift(s);
      }
      WS.save(state.watchlist);
      if (state.group === 'mine') showGroup(); else setGroup('mine');
      table.highlight(s);
    });
    fillSearchList();
    // Gõ thẳng chữ / số ở bất kỳ đâu trên trang (không đang gõ trong ô nhập, không mở hộp chi tiết): nhảy vào ô tìm mã, như Đồ thị kỹ thuật.
    // Esc trong ô tìm: xóa và rời ô.
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !/[A-Za-z0-9]/.test(e.key)) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, select, textarea, [contenteditable="true"], dialog[open]')) return;
      if ($('pb-detail').open) return;
      const input = $('pb-search-input');
      e.preventDefault();
      input.value = e.key.toUpperCase();
      input.focus();
    });
    $('pb-search-input').addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && this.value) { e.preventDefault(); e.stopPropagation(); this.value = ''; this.blur(); }
    });

    $('notice-close').addEventListener('click', hideNotice);
    bindDetail();

    $('pb-pt-ex').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-ptex]');
      if (!b) return;
      state.ptEx = b.dataset.ptex;
      savePrefs();
      renderPt();
    });
    $('pb-pt-body').addEventListener('click', function (e) {
      const tr = e.target.closest('tr[data-symbol]');
      if (tr) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(tr.dataset.symbol));
    });
  }

  // Gợi ý ô tìm: mã + tên công ty (trình duyệt lọc theo cả hai, gõ "hoa phat" thấy HPG).
  function fillSearchList() {
    const names = VST.companyNames ? VST.companyNames.all() : {};
    // Mã trong Danh mục của tôi đứng trước trong gợi ý (trình duyệt lọc theo chữ gõ, giữ thứ tự này).
    const mine = state.watchlist.filter((s) => U && U.info && U.info[s]), seen = {};
    $('pb-search-list').innerHTML = mine.concat(allSymbols()).filter((s) => !seen[s] && (seen[s] = 1)).map((s) => '<option value="' + s + '"' + (names[s] ? ' label="' + esc(names[s]) + '"' : '') + '>').join('');
  }
  // Chữ gõ không phải mã đã biết: tìm theo tên công ty (VST.companyNames.find).
  function byName(text) {
    const raw = String(text || '').trim();
    if (!raw || !VST.companyNames) return null;
    const ok = {};
    allSymbols().forEach((s) => { ok[s] = true; });
    return ok[raw.toUpperCase()] ? null : VST.companyNames.find(raw, ok);
  }

  function setGroup(id) {
    if (!groupById[id] || id === state.group) return;
    state.group = id;
    savePrefs();
    showGroup();
  }

  function renderGroupTabs() {
    $('pb-groups').querySelectorAll('button[data-group]').forEach(function (b) {
      const on = b.dataset.group === state.group;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    const sel = $('pb-sector');
    sel.value = groupById[state.group].sector ? state.group : '';
    sel.classList.toggle('active', !!sel.value);
  }

  function renderView() {
    $('pb-view').querySelectorAll('button[data-compact]').forEach(function (b) {
      const on = (b.dataset.compact === '1') === state.compact;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  function renderBreadth() {
    const el = $('pb-breadth'), g = groupById[state.group];
    if (!el) return;
    if (!g || g.pt) { el.hidden = true; return; }
    const b = table.breadth();
    if (!b.n && !state.quick) { el.hidden = true; return; }
    const pct = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    const bil = b.value / 1e9;
    const parts = ['<b>' + esc(g.name) + '</b>',
      '<span class="up">' + b.up + ' tăng' + (b.ceil ? ' (' + b.ceil + ' trần)' : '') + '</span>',
      '<span class="ref">' + b.ref + ' đứng</span>',
      '<span class="down">' + b.down + ' giảm' + (b.floor ? ' (' + b.floor + ' sàn)' : '') + '</span>'];
    if (bil >= 0.1) parts.push('GTGD ' + bil.toLocaleString('vi-VN', { maximumFractionDigits: bil >= 100 ? 0 : 1 }) + ' tỷ');
    if (b.n > 1 && b.best && b.worst && b.best.symbol !== b.worst.symbol) {
      parts.push('Mạnh nhất <button type="button" class="pb-bsym" data-open="' + esc(b.best.symbol) + '" title="Mở chi tiết ' + esc(b.best.symbol) + '">' + esc(b.best.symbol) + '</button> <span class="' + (b.best.pct > 0 ? 'up' : b.best.pct < 0 ? 'down' : 'ref') + '">' + pct(b.best.pct) + '</span>');
      parts.push('Yếu nhất <button type="button" class="pb-bsym" data-open="' + esc(b.worst.symbol) + '" title="Mở chi tiết ' + esc(b.worst.symbol) + '">' + esc(b.worst.symbol) + '</button> <span class="' + (b.worst.pct > 0 ? 'up' : b.worst.pct < 0 ? 'down' : 'ref') + '">' + pct(b.worst.pct) + '</span>');
    }
    if (state.quick) {
      const shown = table.visibleCount(), all = table.symbols.length;
      parts.unshift('<b>Lọc: ' + esc(VST.priceboard.QUICK[state.quick].label) + '</b> ' + (shown ? shown + '/' + all + ' mã' : 'chưa mã nào khớp trong ' + all + ' mã') +
        ((state.quick === 'break20' || state.quick === 'lose20') && g && g.bulk && !shown ? ' <span class="dim">(nhóm cả sàn chỉ tải giá một phiên, chưa có ' + (state.quick === 'lose20' ? 'đáy' : 'đỉnh') + ' 20 phiên; xem trong nhóm ngành, VN30 hoặc danh mục)</span>' : '') +
        ' <button type="button" class="wl-undo" data-act="quick-off">Bỏ lọc</button>');
    }
    if (state.group === 'held') {
      const h = heldPnl();
      if (h.known) {
        const f = (x) => Math.abs(x).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const sg = h.pnl > 0 ? '+' : h.pnl < 0 ? '−' : '';
        const money = Math.abs(h.pnl) >= 1e9 ? f(h.pnl / 1e9) + ' tỷ' : f(h.pnl / 1e6) + ' tr';
        parts.splice(1, 0, 'Lãi lỗ tạm tính <b class="' + (h.pnl > 0 ? 'up' : h.pnl < 0 ? 'down' : 'ref') + '">' + sg + money +
          (h.base ? ' (' + sg + Math.abs(h.pnl / h.base * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%)' : '') + '</b>' +
          (h.known < h.n ? ' <span class="dim">thiếu giá ' + (h.n - h.known) + ' mã</span>' : ''));
        if (h.dayN) {
          const ds = h.day > 0 ? '+' : h.day < 0 ? '−' : '', dm = Math.abs(h.day) >= 1e9 ? f(h.day / 1e9) + ' tỷ' : f(h.day / 1e6) + ' tr';
          parts.splice(2, 0, '<span title="Phần đã nắm từ trước hôm nay nhân với thay đổi giá so với tham chiếu; phần mua trong ngày không tính">Phiên này <b class="' + (h.day > 0 ? 'up' : h.day < 0 ? 'down' : 'ref') + '">' + ds + dm + '</b></span>');
        }
      }
    }
    el.innerHTML = parts.join(' · ');
    el.hidden = false;
  }

  function groupSymbols() {
    const g = groupById[state.group];
    if (g.id === 'held') return WS.vnOnly(heldSymbols(), U && U.info);
    return g.id === 'mine' ? WS.vnOnly(state.watchlist, U && U.info) : g.symbols.slice();
  }

  function showGroup() {
    // Đang nắm mà sổ không còn vị thế nào (đã bán hết / xóa sổ): về Danh mục của tôi.
    if (state.group === 'held' && JH.get() && !WS.vnOnly(heldSymbols(), U && U.info).length) { state.group = 'mine'; renderHeldTab(); }
    renderGroupTabs();
    const g = groupById[state.group];
    $('pb-mine-note').hidden = true;
    $('pb-table').hidden = !!g.pt;
    $('pb-pt').hidden = !g.pt;
    if (g.pt) {
      feed.watch([], () => {}, setRealtime);
      renderPt();
      loadDaily(); // không chờ lượt làm mới đang chạy (lượt đó có thể đang tải nhóm trước)
      return;
    }
    const symbols = groupSymbols();
    // Danh mục chung có mã Forex / coin / CK Mỹ (thêm ở Đồ thị kỹ thuật): bảng giá VN không hiện, nói rõ để khỏi tưởng mất mã.
    const other = g.id === 'mine' ? state.watchlist.filter((s) => symbols.indexOf(s) < 0) : [];
    $('pb-mine-note').hidden = !other.length;
    $('pb-mine-note').textContent = other.length ? other.length + ' mã khác trong danh mục (' + other.slice(0, 4).join(', ') + (other.length > 4 ? '…' : '') +
      ') không phải mã Việt Nam nên chỉ hiện ở Đồ thị kỹ thuật.' : '';
    table.setSymbols(symbols, g.exchange || 'hose');
    feed.watch(symbols, (q) => {
      table.pushQuote(q);
      if (state.detail === q.symbol) scheduleDetail();
    }, setRealtime);
    if (!symbols.length) setRealtime(state.rt);
    if (state.lastRefresh === 0) refreshAll(); else loadDaily();
  }

  function togglePin(s) {
    state.watchlist = WS.list(); // đọc lại: trang khác có thể vừa sửa danh mục
    const i = state.watchlist.indexOf(s);
    if (i < 0 && !WS.hasRoom(state.watchlist)) { showNotice('Danh mục đã đủ ' + WS.MAX + ' mã. Bỏ bớt mã rồi thêm ' + s + '.'); return false; }
    if (i >= 0) state.watchlist.splice(i, 1); else state.watchlist.unshift(s);
    WS.save(state.watchlist);
    if (state.group !== 'mine') { table.refreshPins(); return; }
    showGroup();
    if (i < 0) return;
    // Bỏ ghim trong "Danh mục của tôi" làm dòng biến mất: cho Hoàn tác để đưa mã về chỗ cũ.
    const note = $('pb-mine-note'), keep = note.hidden ? '' : note.textContent + ' ';
    note.hidden = false;
    note.textContent = keep + 'Đã bỏ ' + s + ' khỏi danh mục. ';
    const undo = document.createElement('button');
    undo.type = 'button'; undo.className = 'wl-undo'; undo.textContent = 'Hoàn tác';
    undo.addEventListener('click', function () {
      state.watchlist = WS.list();
      if (state.watchlist.indexOf(s) < 0 && !WS.hasRoom(state.watchlist)) { showNotice('Danh mục đã đủ ' + WS.MAX + ' mã, chưa đưa ' + s + ' lại được.'); return; }
      if (state.watchlist.indexOf(s) < 0) { state.watchlist.splice(Math.min(i, state.watchlist.length), 0, s); WS.save(state.watchlist); }
      if (state.group === 'mine') showGroup(); else table.refreshPins();
    });
    note.appendChild(undo);
  }

  // Danh mục sửa ở trang khác (Đồ thị kỹ thuật, ngăn nổi, menu chuột phải): cập nhật nhóm "Danh mục của tôi" và dấu ghim.
  const onWatch = function () {
    state.watchlist = WS.list();
    if (state.group === 'mine') showGroup(); else table.refreshPins();
    if (state.detail) renderDetail();
  };
  window.addEventListener('storage', function (e) { if (e.key === WS.KEY) onWatch(); });
  window.addEventListener('vst:watch', onWatch); // menu chuột phải ngay trang này

  function allSymbols() {
    if (U) return U.all.slice().sort();
    const seen = {};
    groups.forEach((g) => (g.symbols || []).forEach((s) => { seen[s] = 1; }));
    return Object.keys(seen).sort();
  }

  // ---------- Dữ liệu ----------

  // Nến ngày cho TC, cao, thấp, KL (và giá khi chưa có realtime).
  async function loadDaily() {
    const token = ++state.loadToken;
    const g = groupById[state.group];
    if (g.pt) return loadPt(token);
    const symbols = groupSymbols();
    if (!symbols.length) return true;
    if (g.bulk) {
      // Cả sàn: tối đa 1 lần / 5 phút (giá trong phiên cập nhật realtime). Lỗi nguồn cả sàn → tải nến từng mã (chậm).
      if (g.loadedAt && Date.now() - g.loadedAt < 300000) return true;
      const r = snapSrc ? await loadSnapshot(token, symbols) : false;
      if (r === true) { g.loadedAt = Date.now(); return true; }
      if (token !== state.loadToken) return true;
      g.loadedAt = Date.now();
    }

    const res = await source.getHistoryBatch(symbols, DAILY_TF);
    if (token !== state.loadToken) return true; // đã đổi nhóm
    const errors = [];
    symbols.forEach(function (s) {
      const r = res[s];
      if (r.error) errors.push(r.error); else table.setDaily(s, r.bars);
    });
    if (errors.length === symbols.length) {
      showNotice('Không tải được bảng giá. ' + messageOf(errors[0]));
      return false;
    }
    if (errors.length) {
      showNotice('Không tải được ' + errors.length + ' mã: ' + errors.map((e) => e.symbol).join(', ') + '.');
      return 'partial';
    }
    return true;
  }

  // Cả sàn: giá phiên hôm nay (hoặc phiên gần nhất, lùi tối đa 7 ngày) của mọi mã trong 1 lệnh gọi mỗi sàn.
  async function loadSnapshot(token, symbols) {
    let rows = null, isToday = false;
    try {
      for (let i = 0; i < 8 && !rows; i++) {
        const d = await snapSrc.getDay(vnDate(i));
        if (token !== state.loadToken) return true;
        if (d && d.rows && Object.keys(d.rows).length) { rows = d.rows; isToday = i === 0; }
      }
    } catch (e) {
      return false;
    }
    if (!rows) return false;
    symbols.forEach(function (s) { if (rows[s]) table.setSnap(s, rows[s], isToday); });
    loadAvgValues(token);
    return true;
  }

  // TB20 GTGD cho nhóm cả sàn: chỉ đọc các phiên đã lưu của thẻ "Tiền vào / ra theo ngành" ở Tổng quan (IndexedDB),
  // không tải thêm; chưa mở Tổng quan thì chưa tô ô Tổng KL ở nhóm cả sàn.
  async function loadAvgValues(token) {
    if (!VST.SectorFlowSource) return;
    try {
      const src = new VST.SectorFlowSource();
      const st = await src.kv.get(src.key);
      if (token !== state.loadToken || !st || typeof st !== 'object') return;
      table.setAvgValues(VST.priceboard.avgValueOf(Object.keys(st).map((k) => st[k]), vnDate(0)));
    } catch (e) { /* không bắt buộc */ }
  }

  // ---------- Hộp chi tiết mã (bấm một dòng, như SSI iBoard) ----------

  let detailTimer = 0;
  function scheduleDetail() {
    if (detailTimer) return;
    detailTimer = setTimeout(function () { detailTimer = 0; renderDetail(); }, 250);
  }

  function openDetail(s) {
    const d = $('pb-detail');
    if (!table.detail(s) || typeof d.showModal !== 'function') { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s)); return; }
    state.detail = s;
    renderDetail();
    if (!d.open) d.showModal();
  }

  // Đồ thị trong phiên của mã trong hộp chi tiết (nến 5 phút, như ô chỉ số). Giữ 60 giây theo mã.
  const sparks = {};
  async function loadDetailSpark(s) {
    const hit = sparks[s];
    let bars = hit && Date.now() - hit.at < 60000 ? hit.bars : null;
    if (!bars) {
      try { bars = await source.getHistory(s, INTRADAY_TF).catch(() => source.getHistory(s, INTRADAY_FALLBACK)); } catch (e) { bars = null; }
      if (bars && bars.length) sparks[s] = { at: Date.now(), bars: bars };
    }
    const d = $('pb-detail'), el = d.dataset.sym === s ? d.querySelector('.pbd-chart') : null;
    if (!el) return;
    if (!bars || !bars.length) { el.innerHTML = '<span class="dim">Chưa tải được diễn biến trong phiên.</span>'; return; }
    const map = JH.get(), p = map && map[s];
    el.innerHTML = sparkSvg('d', sessionOf(bars), p ? [{ v: p.avgFee, label: 'Giá vốn ' + p.avgFee.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }] : null);
  }
  setInterval(function () {
    if ($('pb-detail').open && state.detail && !document.hidden) loadDetailSpark(state.detail);
  }, 60000);

  // Hiệu suất của mã trong hộp chi tiết: % 1 tuần / 1 tháng / 3 tháng / 1 năm và đỉnh, đáy 52 tuần (nến ngày ~1 năm, giữ 10 phút theo mã).
  // Giá hiện tại lấy từ bảng (realtime) nên số tự đúng khi giá đổi; chỉ tải lại nến khi mở mã khác.
  const perfs = {};
  // Mã cùng ngành trong hộp chi tiết: tối đa 24 mã cùng ngành (VST.universe, HOSE trước), lấy nến ngày, hiện 6 mã GTGD TB 20 phiên lớn nhất
  // kèm % phiên gần nhất. Dữ liệu giữ 5 phút mỗi ngành.
  const peerCache = {};
  function industryOf(s) {
    const U = VST.universe;
    if (!U || !U.sectors) return null;
    for (const sec of U.sectors) for (const ind of sec.industries) {
      const all = ['hose', 'hnx', 'upcom'].reduce((a, ex) => a.concat(ind[ex] ? ind[ex].split(' ') : []), []);
      if (all.indexOf(s) >= 0) return { name: ind.name, syms: all };
    }
    return null;
  }
  async function loadPeers(s) {
    const ind = industryOf(s);
    const el = () => { const d = $('pb-detail'); return d.dataset.sym === s ? d.querySelector('.pbd-peers') : null; };
    if (!ind || ind.syms.length < 2) { if (el()) el().innerHTML = ''; return; }
    let hit = peerCache[ind.name];
    if (!hit || Date.now() - hit.at > 300000) {
      const want = ind.syms.slice(0, 25);
      let res = {};
      try { res = await source.getHistoryBatch(want, { label: 'Ngày', resolution: 'D', days: 40 }); } catch (e) { res = {}; }
      const rows = want.map((x) => {
        const b = res[x] && res[x].bars;
        if (!b || b.length < 2) return null;
        const tail = b.slice(-21, -1), val = tail.reduce((a, k) => a + k.close * k.volume, 0) / (tail.length || 1);
        return { sym: x, pct: b[b.length - 1].close / b[b.length - 2].close - 1, val: val };
      }).filter(Boolean);
      hit = peerCache[ind.name] = { at: Date.now(), rows: rows };
    }
    const box = el();
    if (!box) return;
    const top = hit.rows.filter((r) => r.sym !== s).sort((a, b) => b.val - a.val).slice(0, 6);
    if (!top.length) { box.innerHTML = ''; return; }
    const avg = hit.rows.reduce((a, r) => a + r.pct, 0) / hit.rows.length;
    const pc = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    const cl = (v) => (v > 0.0005 ? 'up' : v < -0.0005 ? 'down' : 'ref');
    box.innerHTML = '<p class="pbd-peers-h">Cùng ngành ' + esc(ind.name) + ' <span class="dim">· TB ' + hit.rows.length + ' mã <b class="' + cl(avg) + '">' + pc(avg) + '</b> phiên gần nhất</span></p>' +
      '<div class="pbd-peers-row">' + top.map((r) => '<button type="button" class="pbd-peer" data-peer="' + esc(r.sym) + '" title="Xem ' + esc(r.sym) + '"><b>' + esc(r.sym) + '</b> <span class="' + cl(r.pct) + '">' + pc(r.pct) + '</span></button>').join('') + '</div>';
  }
  async function loadDetailPerf(s) {
    const hit = perfs[s];
    let bars = hit && Date.now() - hit.at < 600000 ? hit.bars : null;
    if (!bars) {
      try { bars = await source.getHistory(s, { label: 'Ngày', resolution: 'D', days: 380 }); } catch (e) { bars = null; }
      if (bars && bars.length) perfs[s] = { at: Date.now(), bars: bars };
    }
    renderDetailPerf(s);
  }
  // Ngày thêm mã vào Danh mục theo dõi (js/watch-store.js since) → giá mốc: đóng cửa phiên trước ngày thêm; thêm sau 15:00 hoặc
  // ngày nghỉ thì lấy đóng cửa phiên gần nhất tới ngày đó. Không rõ ngày (mã có từ trước khi có tính năng) → null.
  function sinceBase(s, bars) {
    const WS = VST.watchStore, m = WS && WS.since ? WS.since() : null;
    return m && WS.sinceRef ? WS.sinceRef(m[s], bars) : null;
  }
  function renderDetailPerf(s) {
    const d = $('pb-detail'), el = d.dataset.sym === s ? d.querySelector('.pbd-perf') : null;
    if (!el) return;
    const bars = perfs[s] && perfs[s].bars;
    if (!bars || bars.length < 6) { el.innerHTML = ''; return; }
    const dv = table.detail(s), live = dv && dv.view.n && dv.view.n.price > 0 ? dv.view.n.price : bars[bars.length - 1].close;
    // Phiên cuối của nến có thể là hôm nay (đang chạy): mốc so sánh tính từ phiên trước đó.
    const last = bars.length - 1;
    const back = (n) => (last - n >= 0 ? bars[last - n].close : null);
    const fmt = (x, dg) => x.toLocaleString('vi-VN', { minimumFractionDigits: dg, maximumFractionDigits: dg });
    const pc = (from) => {
      if (!(from > 0)) return '<b>—</b>';
      const v = (live / from - 1) * 100;
      return '<b class="' + (v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'ref') + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), 1) + '%</b>';
    };
    const yr = bars.slice(-250);
    const hi = Math.max(live, ...yr.map((b) => b.high)), lo = Math.min(live, ...yr.map((b) => b.low));
    const pos = hi > lo ? (live - lo) / (hi - lo) * 100 : 50;
    const sb = sinceBase(s, bars);
    // Từ đầu năm: so với giá đóng cửa phiên cuối của năm trước (theo giờ VN).
    const yOf = (t) => new Date((t + 7 * 3600) * 1000).getUTCFullYear(), yNow = yOf(Date.now() / 1000);
    let ytd = 0;
    for (let i = bars.length - 1; i >= 0; i--) if (yOf(bars[i].time) < yNow) { ytd = bars[i].close; break; }
    el.innerHTML = '<div class="pbd-perf-row"><span>1 tuần ' + pc(back(5)) + '</span><span>1 tháng ' + pc(back(21)) + '</span><span>3 tháng ' + pc(back(63)) + '</span>' +
      (ytd > 0 ? '<span title="So với giá đóng cửa phiên cuối năm ' + (yNow - 1) + '">Từ đầu năm ' + pc(ytd) + '</span>' : '') + '<span>1 năm ' + pc(back(Math.min(249, last))) + '</span>' +
      (sb ? '<span title="So với giá tham chiếu lúc thêm mã vào Danh mục theo dõi (sau 15:00 thì lấy giá đóng cửa phiên đó)">Từ lúc theo dõi ' + sb.label + ' ' + pc(sb.close) + '</span>' : '') + '</div>' +
      '<div class="pbd-52"><span class="down">' + fmt(lo, 2) + '</span><div class="pbd-52-track" title="Vị trí giá hiện tại trong vùng cao thấp 52 tuần"><i style="left:' + pos.toFixed(1) + '%"></i></div><span class="up">' + fmt(hi, 2) + '</span></div>' +
      '<p class="pbd-52-note">Vùng giá 52 tuần · cách đỉnh ' + fmt((1 - live / hi) * 100, 1) + '% · trên đáy ' + fmt((live / lo - 1) * 100, 1) + '%</p>';
  }

  // Room khối ngoại của mã trong hộp chi tiết (VNDirect /v4/foreigns qua ForeignSource, phiên mới nhất có số room).
  // Giữ theo mã trong 1 giờ; lỗi thì không hiện dòng room.
  const rooms = {};
  let foreignSrc = null;
  async function loadRoom(s) {
    const hit = rooms[s];
    if (hit && Date.now() - hit.at < 3600000) return;
    if (!VST.ForeignSource || !/^[A-Z0-9]{3}$/.test(s)) return;
    rooms[s] = { at: Date.now(), room: null };
    try {
      foreignSrc = foreignSrc || new VST.ForeignSource();
      const r = await foreignSrc.getHistory(s, 3);
      if (r.backup) return;
      const x = r.rows.slice().reverse().find((o) => o.totalRoom > 0 && o.currentRoom >= 0 && o.currentRoom <= o.totalRoom * 1.001);
      if (!x) return;
      rooms[s].room = { left: Math.min(x.currentRoom, x.totalRoom), used: (x.totalRoom - Math.min(x.currentRoom, x.totalRoom)) / x.totalRoom * 100, time: x.time };
      if (state.detail === s) renderDetail();
    } catch (e) { /* không bắt buộc */ }
  }
  // Mã trong Danh mục của tôi hoặc đang nắm (Nhật ký lệnh) vừa có KL đột biến trong phiên (≥ 2 lần TB20 cùng giờ, GTGD ≥ 1 tỷ):
  // thông báo một lần mỗi mã mỗi ngày, qua khung web (kèm âm báo nếu bật). Chỉ khi Bảng giá đang mở và nhóm đang xem có mã đó.
  const spikeSeen = { day: '', set: new Set() };
  function spikeNote(s, v) {
    const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    if (spikeSeen.day !== day) { spikeSeen.day = day; spikeSeen.set = new Set(); }
    if (spikeSeen.set.has(s)) return;
    const hm = JH.get(), mine = WS.list().indexOf(s) >= 0, held = !!(hm && hm[s]);
    if (!mine && !held) return;
    spikeSeen.set.add(s);
    const n = v.n || {};
    const text = 'KL đột biến: ' + s + (held ? ' (đang nắm)' : '') + ' thanh khoản gấp ' + (n.pace ? n.pace.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : '2') +
      ' lần TB20 cùng giờ' + (n.pct != null ? ', giá ' + (n.pct > 0 ? '+' : '') + n.pct.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%' : '') + '.';
    notifyShell(text, s);
  }

  // Mã trong danh mục / đang nắm vừa chạm giá trần hoặc sàn: báo một lần mỗi mã, mỗi loại, mỗi ngày (như KL đột biến).
  function limitNote(s, lim, v) {
    const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    if (spikeSeen.day !== day) { spikeSeen.day = day; spikeSeen.set = new Set(); }
    const key = s + '|' + lim;
    if (spikeSeen.set.has(key)) return;
    const hm = JH.get(), held = !!(hm && hm[s]);
    if (WS.list().indexOf(s) < 0 && !held) return;
    spikeSeen.set.add(key);
    const n = v.n || {};
    notifyShell(s + (held ? ' (đang nắm)' : '') + (lim === 'ceil' ? ' chạm giá trần ' : ' chạm giá sàn ') + (n.price ? n.price.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '') + '.', s);
  }
  // Mã trong danh mục / đang nắm vừa vượt đỉnh (hoặc thủng đáy) 20 phiên trong phiên: báo một lần mỗi mã mỗi ngày (như KL đột biến).
  // lose = true: vừa thủng đáy 20 phiên (mã đang nắm thì đáng xem lại mức cắt lỗ).
  function breakNote(s, v, lose) {
    const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    if (spikeSeen.day !== day) { spikeSeen.day = day; spikeSeen.set = new Set(); }
    const key = s + (lose ? '|lose20' : '|break20');
    if (spikeSeen.set.has(key)) return;
    const hm = JH.get(), held = !!(hm && hm[s]);
    if (WS.list().indexOf(s) < 0 && !held) return;
    spikeSeen.set.add(key);
    const n = v.n || {}, f2 = (x) => x.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    notifyShell(s + (held ? ' (đang nắm)' : '') + (lose ? ' thủng đáy 20 phiên ' + f2(n.lo20) : ' vượt đỉnh 20 phiên ' + f2(n.hi20)) + ', giá ' + f2(n.price) + (n.pct != null ? ' (' + (n.pct > 0 ? '+' : '') + n.pct.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%)' : '') + '.', s);
  }
  function notifyShell(text, sym) {
    try {
      const P = window.parent && window.parent !== window && window.parent.VST && window.parent.VST.shellAlerts;
      if (P && P.notify) { P.notify(text, sym); return; }
    } catch (e) { /* khác nguồn: báo ngay trong trang */ }
    showNotice(text);
  }

  // Vị thế đang nắm theo Nhật ký lệnh của máy này (giá vốn, lãi lỗ tạm tính đã trừ phí, thuế khi bán, như trang Nhật ký).
  // Chỉ nạp journal.js + backtest.js khi máy có sổ; sổ đổi ở tab khác thì dựng lại.
  JH.onChange(() => {
    renderHeldTab();
    if (state.group === 'held') showGroup();
    if ($('pb-detail').open) { renderDetail(); renderDetailAlerts(); if (state.detail) loadDetailSpark(state.detail); }
  });
  function heldSymbols() { const m = JH.get(); return m ? Object.keys(m).filter((s) => m[s].side > 0 || m[s].side < 0) : []; }
  function renderHeldTab() {
    const b = $('pb-groups').querySelector('button[data-group="held"]');
    if (!b) return;
    const n = WS.vnOnly(heldSymbols(), U && U.info).length;
    b.hidden = !n && state.group !== 'held';
    b.textContent = 'Đang nắm' + (n ? ' (' + n + ')' : '');
  }
  // Lãi lỗ tạm tính cả nhóm Đang nắm theo giá trên bảng → { pnl, base, known, n }.
  function heldPnl() {
    const m = JH.get() || {}, out = { pnl: 0, base: 0, known: 0, n: 0, day: 0, dayN: 0 };
    const td = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    table.symbols.forEach((s) => {
      const p = m[s];
      if (!p) return;
      out.n++;
      const d = table.detail(s), n = d && d.view.n, price = n ? n.price : null;
      const k = JH.mark(p, price);
      if (!k) return;
      out.known++; out.pnl += k.pnl; out.base += p.cost * p.costs.margin;
      // Lãi lỗ của phiên: phần đã nắm từ trước hôm nay × (giá − tham chiếu); phần mua hôm nay không tính (chưa có giá từng lô).
      const old = (p.lots || []).reduce((a, l) => a + (l.date < td ? l.qty : 0), 0);
      if (n.chg != null && isFinite(n.chg) && old > 0) { out.day += (p.side < 0 ? -1 : 1) * old * n.chg * ((p.costs && p.costs.unit) || 1000); out.dayN++; }
    });
    return out;
  }
  // Ghi chú riêng của mã (js/sym-notes.js, sửa ở Tổng quan mã).
  // Thông báo gần đây của mã (nút chuông ở khung web, 'vst.alertlog.v1'): tối đa 2 dòng, như Tổng quan mã.
  function noticesHtml(s) {
    let items = [];
    try { const o = JSON.parse(localStorage.getItem('vst.alertlog.v1')) || {}; items = Array.isArray(o.items) ? o.items : []; } catch (e) { items = []; }
    const mine = items.filter((x) => x && x.sym === s).slice(0, 2);
    if (!mine.length) return '';
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const when = (t) => { const d = new Date(t + 7 * 3600000).toISOString(); return (d.slice(0, 10) === today ? '' : d.slice(8, 10) + '/' + d.slice(5, 7) + ' ') + d.slice(11, 16); };
    return '<p class="pbd-note pbd-notices"><b>Thông báo:</b> ' + mine.map((x) => when(x.t) + ' ' + esc(String(x.text || ''))).join(' · ') + '</p>';
  }
  function noteHtml(s) {
    const t = VST.symNotes ? VST.symNotes.get(s) : '';
    return t ? '<p class="pbd-note"><b>Ghi chú:</b> ' + esc(t) + ' <button type="button" class="wl-undo" data-act="overview">Sửa</button></p>' : '';
  }
  function holdHtml(s, price) {
    const map = JH.get(), p = map && map[s];
    if (!p) {
      // Không nắm nhưng đã từng giao dịch: tóm tắt các lệnh đã đóng.
      const c = map && JH.closedOf ? JH.closedOf(s) : null;
      if (!c) return '';
      const cl = c.pnl > 0 ? 'up' : c.pnl < 0 ? 'down' : 'ref';
      return '<p class="pbd-hold">Theo Nhật ký lệnh: đã đóng <b>' + c.n + '</b> lệnh với ' + esc(s) + ' (' + c.win + ' lãi), tổng <b class="' + cl + '">' +
        (c.pnl > 0 ? '+' : c.pnl < 0 ? '−' : '') + (Math.abs(c.pnl) / 1e6).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' tr</b>' +
        ' <button type="button" class="wl-undo" data-act="journal">Mở Nhật ký</button></p>';
    }
    const m = JH.mark(p, price);
    const fmt = (x, dg) => x.toLocaleString('vi-VN', { minimumFractionDigits: dg, maximumFractionDigits: dg });
    const money = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + (Math.abs(x) >= 1e9 ? fmt(Math.abs(x) / 1e9, 2) + ' tỷ' : fmt(Math.abs(x) / 1e6, 2) + ' tr');
    const cl = m ? (m.pnl > 0 ? 'up' : m.pnl < 0 ? 'down' : 'ref') : '';
    const pctT = m ? (m.pct > 0 ? '+' : m.pct < 0 ? '−' : '') + fmt(Math.abs(m.pct) * 100, 1) + '%' : '';
    return '<p class="pbd-hold">' + (p.side < 0 ? 'Đang bán khống ' : 'Đang nắm ') + '<b>' + p.qty.toLocaleString('vi-VN') + '</b> CP theo Nhật ký lệnh · giá vốn <b>' + fmt(p.avgFee, 2) + '</b>' +
      (m ? ' · lãi lỗ tạm tính <b class="' + cl + '">' + money(m.pnl) + ' (' + pctT + ')</b>' : '') +
      (p.stop ? ' · cắt lỗ ' + fmt(p.stop, 2) + (m && m.broke ? ' <b class="down">đã thủng</b>' : '') : '') +
      (p.target ? ' · chốt lời ' + fmt(p.target, 2) : '') +
      ' <button type="button" class="wl-undo" data-act="journal">Mở Nhật ký</button></p>';
  }

  function roomHtml(s) {
    const r = rooms[s] && rooms[s].room;
    if (!r) return '';
    const fmt = (x, dg) => x.toLocaleString('vi-VN', { maximumFractionDigits: dg });
    const cp = r.left >= 1e9 ? fmt(r.left / 1e9, 2) + ' tỷ CP' : r.left >= 1e6 ? fmt(r.left / 1e6, 1) + ' triệu CP' : fmt(r.left, 0) + ' CP';
    const d = new Date(r.time * 1000 + VN_OFFSET * 1000);
    const day = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
    return '<p class="pbd-room">' + (r.used >= 99.9 ? '<b class="down">Hết room khối ngoại</b>' : 'Room NN còn <b>' + cp + '</b> · đã dùng ' + fmt(r.used, 0) + '%') +
      ' <span>(phiên ' + day + ')</span></p>';
  }

  function renderDetail() {
    const d = $('pb-detail');
    const s = state.detail;
    const r = s && table.detail(s);
    if (!r) { if (d.open) d.close(); return; }
    if (!rooms[s] || Date.now() - rooms[s].at >= 3600000) loadRoom(s);
    const v = r.view;
    const t = (k) => esc((v[k] && v[k][0]) || '—');
    const c = (k) => (v[k] && v[k][1]) || '';
    const info = U && U.info[s];
    const EXN = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
    const cell = (label, k, cls) => '<div><span>' + label + '</span><b class="' + (cls != null ? cls : c(k)) + '">' + t(k) + '</b></div>';
    const pinned = state.watchlist.indexOf(s) >= 0;
    // Hàng thêm: GTGD (tỷ đồng), thanh khoản so TB20 cùng giờ, khối ngoại mua − bán ròng (KL).
    const n = v.n || {};
    const box = (label, text, cls) => '<div><span>' + label + '</span><b class="' + cls + '">' + esc(text) + '</b></div>';
    const fmt = (x, dg) => x.toLocaleString('vi-VN', { maximumFractionDigits: dg });
    const val = n.total > 0 && n.price > 0 ? n.total * n.price * 1000 : null;
    const gtgd = val == null ? '—' : val >= 1e9 ? fmt(val / 1e9, val >= 1e11 ? 0 : 1) + ' tỷ' : fmt(val / 1e6, 0) + ' tr';
    const pace = n.pace != null ? fmt(n.pace, 1) + '×' : '—';
    const fn = n.fbuy != null || n.fsell != null ? (n.fbuy || 0) - (n.fsell || 0) : null;
    const fnet = fn == null ? '—' : (fn > 0 ? '+' : '') + fmt(fn, 0);
    const fnetCls = fn > 0 ? 'up' : fn < 0 ? 'down' : '';
    // Khung tĩnh (ô cảnh báo giá giữ chữ đang gõ) dựng lại chỉ khi đổi mã; phần giá cập nhật theo realtime.
    if (d.dataset.sym !== s || !d.querySelector('.pbd-live')) {
      d.dataset.sym = s;
      d.innerHTML = '<div class="pbd-live"></div>' +
        '<div class="pbd-spark"><p class="pbd-spark-h">Diễn biến phiên gần nhất <span class="dim">· nến 5 phút, nét đứt là giá tham chiếu</span></p>' +
        '<div class="pb-ix-chart pbd-chart"><span class="dim">Đang tải diễn biến trong phiên…</span></div></div>' +
        '<div class="pbd-perf" aria-live="off"></div><div class="pbd-peers" aria-live="off"></div>' + alertForm() +
        '<div class="pbd-actions"><button type="button" class="btn btn-sm btn-primary" data-act="chart">Đồ thị kỹ thuật</button>' +
        '<button type="button" class="btn btn-sm" data-act="overview">Tổng quan mã</button>' +
        '<button type="button" class="btn btn-sm" data-act="log" data-side="B" title="Mở Nhật ký lệnh, điền sẵn mã và giá đang khớp">Ghi lệnh mua</button>' +
        '<button type="button" class="btn btn-sm" data-act="log" data-side="S" title="Mở Nhật ký lệnh, điền sẵn mã và giá đang khớp" hidden>Ghi lệnh bán</button>' +
        '<button type="button" class="btn btn-sm" data-act="pin"></button></div>';
      renderDetailAlerts();
      loadDetailSpark(s);
      loadDetailPerf(s);
      loadPeers(s);
    }
    if (perfs[s]) renderDetailPerf(s);
    const pinBtn = d.querySelector('[data-act="pin"]'), full = !pinned && !WS.hasRoom(state.watchlist);
    pinBtn.textContent = pinned ? 'Bỏ khỏi danh mục' : full ? 'Danh mục đã đủ ' + WS.MAX + ' mã' : 'Thêm vào danh mục';
    pinBtn.disabled = full;
    const hm = JH.get(), sellBtn = d.querySelector('[data-act="log"][data-side="S"]');
    if (sellBtn) sellBtn.hidden = !(hm && hm[s] && hm[s].side > 0);
    d.querySelector('.pbd-live').innerHTML =
      '<div class="pbd-head"><div class="pbd-title"><b class="pbd-sym">' + esc(s) + '</b><span class="pbd-ex">' + (EXN[r.exchange] || '') + '</span>' +
      (info ? '<small>' + esc((VST.companyNames && VST.companyNames.get(s) ? VST.companyNames.get(s) + ' · ' : '') + info.industry) + '</small>' : '') + '</div>' +
      '<div class="pbd-nav"><button type="button" class="pbd-x" data-act="prev" title="Mã phía trên trong bảng (phím ↑)" aria-label="Mã phía trên">‹</button>' +
      '<button type="button" class="pbd-x" data-act="next" title="Mã phía dưới trong bảng (phím ↓)" aria-label="Mã phía dưới">›</button>' +
      '<button type="button" class="pbd-x" data-act="close" aria-label="Đóng">×</button></div></div>' +
      '<div class="pbd-price"><b class="' + c('price') + '">' + t('price') + '</b><span class="' + c('chg') + '">' + t('chg') + ' (' + t('pct') + ')</span></div>' +
      '<div class="pbd-grid">' + cell('Trần', 'ceil', 'ceil') + cell('TC', 'ref', 'ref') + cell('Sàn', 'floor', 'floor') +
      cell('Cao', 'high') + cell('Thấp', 'low') + cell('Tổng KL', 'total', '') +
      cell('KL khớp cuối', 'vol', '') + cell('NN mua (KL)', 'fbuy', '') + cell('NN bán (KL)', 'fsell', '') +
      box('GTGD', gtgd, '') + box('So TB20', pace, n.pace >= VST.priceboard.SPIKE ? 'pb-spike' : '') + box('NN ròng (KL)', fnet, fnetCls) + '</div>' +
      (X && X.note(s) ? '<p class="pbd-room">' + esc(X.note(s)) + '</p>' : '') + roomHtml(s) + holdHtml(s, n.price) + noteHtml(s) + noticesHtml(s) +
      '<table class="pbd-book"><thead><tr><th>KL mua</th><th>Giá mua</th><th>Giá bán</th><th>KL bán</th></tr></thead><tbody>' +
      [1, 2, 3].map((i) => '<tr><td>' + t('bv' + i) + '</td><td class="' + c('b' + i) + '">' + t('b' + i) + '</td>' +
        '<td class="' + c('a' + i) + '">' + t('a' + i) + '</td><td>' + t('av' + i) + '</td></tr>').join('') + '</tbody></table>';
  }

  // ---------- Cảnh báo giá trong hộp chi tiết mã (chung danh sách với tab Cảnh báo: js/price-alerts.js, vst.pricealerts.v1) ----------
  const PA = VST.priceAlerts;
  const ALERT_KEY = 'vst.pricealerts.v1';

  function readAlerts() {
    try { return PA.normalize(JSON.parse(localStorage.getItem(ALERT_KEY))); } catch (e) { return []; }
  }

  function alertForm() {
    if (!PA) return '';
    return '<form class="pbd-alert" novalidate><div class="pbd-alert-h">Cảnh báo giá</div>' +
      '<div class="pbd-alert-row"><select aria-label="Điều kiện">' + PA.OPS.map((o) => '<option value="' + o.id + '">' + esc(o.label) + '</option>').join('') + '</select>' +
      '<input type="text" inputmode="decimal" autocomplete="off" aria-label="Mức giá" placeholder="Giá, nghìn đồng">' +
      '<button type="submit" class="btn btn-sm">Đặt</button></div>' + (PA.untilSelect ? '<label class="pbd-alert-until"><span>Hết hạn</span>' + PA.untilSelect() + '</label>' : '') + '<div class="pbd-alert-lv"></div>' +
      '<ul class="pbd-alert-list"></ul><p class="pbd-alert-note">Báo một lần khi giá khớp chạm điều kiện, ở bất kỳ trang nào của web đang mở.</p></form>';
  }

  function renderDetailAlerts() {
    const d = $('pb-detail'), s = state.detail;
    const ul = d.querySelector('.pbd-alert-list');
    if (!ul || !s) return;
    // Nút gợi ý mức: đỉnh / đáy 20 phiên trước (PriceTable.setDaily), chỉ khi mức còn ở phía trước giá đang khớp.
    const lv = d.querySelector('.pbd-alert-lv'), dv = table.detail(s), n = dv && dv.view.n, px = n && (n.price || n.ref);
    if (lv) {
      const f2 = (x) => x.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      lv.innerHTML = (px && n.hi20 > px ? '<button type="button" class="chip" data-alert-lv="gte" data-v="' + n.hi20 + '" title="Điền sẵn: báo khi giá vượt giá cao nhất 20 phiên trước">Vượt đỉnh 20 phiên ' + f2(n.hi20) + '</button>' : '') +
        (px && n.lo20 > 0 && n.lo20 < px ? '<button type="button" class="chip" data-alert-lv="lte" data-v="' + n.lo20 + '" title="Điền sẵn: báo khi giá thủng giá thấp nhất 20 phiên trước">Thủng đáy 20 phiên ' + f2(n.lo20) + '</button>' : '');
    }
    const mine = readAlerts().filter((a) => a.symbol === s);
    ul.innerHTML = mine.map((a) => '<li><span>' + esc(PA.describe(a).replace(s + ' ', '')) + (a.firedAt ? ' <small>đã báo</small>' : PA.expired && PA.expired(a) ? ' <small>hết hạn</small>' : a.until && PA.untilText ? ' <small>tới ' + PA.untilText(a) + '</small>' : '') + '</span>' +
      '<button type="button" data-alert-del="' + esc(a.id) + '" aria-label="Xóa cảnh báo" title="Xóa">×</button></li>').join('');
    // Cắt lỗ / chốt lời theo Nhật ký lệnh: khung web tự báo, nêu ra để khỏi đặt trùng.
    const hm = JH.get(), hp = hm && hm[s];
    if (hp && (hp.stop > 0 || hp.target > 0)) {
      const f2 = (x) => x.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      ul.insertAdjacentHTML('beforeend', '<li><span>Theo Nhật ký lệnh: ' + [hp.stop > 0 ? 'cắt lỗ ' + f2(hp.stop) : '', hp.target > 0 ? 'chốt lời ' + f2(hp.target) : ''].filter(Boolean).join(', ') +
        ' <small>tự báo</small></span></li>');
    }
  }

  function addDetailAlert(form) {
    const s = state.detail, note = form.querySelector('.pbd-alert-note');
    const sel = form.querySelector('select'), inp = form.querySelector('input');
    const a = PA.clean({ id: s + '-' + Date.now(), symbol: s, op: sel.value, value: PA.parseVn(inp.value), created: Date.now() });
    const us = form.querySelector('.pbd-alert-until select');
    if (a && us && us.value && PA.untilAfter) a.until = PA.untilAfter(+us.value);
    if (!a) { note.textContent = PA.op(sel.value).unit === 'pct' ? 'Nhập mức % hợp lệ, vd. 5.' : 'Nhập mức giá hợp lệ (số lớn hơn 0).'; return; }
    const r = table.detail(s), px = r && r.view && r.view.n ? r.view.n.price || r.view.n.ref : null;
    const k = U && U.info && U.info[s] ? PA.stockValue(a, px) : PA.inThousands(a, px); // gõ 25400 hay 25.400 (đồng) → 25,4 nghìn đồng
    if (k != null) a.value = k;
    const list = readAlerts();
    if (list.length >= PA.MAX) { note.textContent = 'Tối đa ' + PA.MAX + ' cảnh báo giá.'; return; }
    list.unshift(a);
    try { localStorage.setItem(ALERT_KEY, JSON.stringify(list)); } catch (e) { /* bộ nhớ đầy */ }
    // Lần đầu đặt cảnh báo: xin quyền thông báo của trình duyệt (người dùng chọn).
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* bỏ qua */ }
    inp.value = '';
    note.innerHTML = esc('Đã đặt: ' + PA.describe(a) + (k != null ? ' (hiểu là nghìn đồng)' : '') + '. ') + '<button type="button" class="pbd-alert-go" data-act="alerts">Xem, sửa ở tab Cảnh báo</button>';
    renderDetailAlerts();
  }

  // Mã kế tiếp theo đúng thứ tự đang hiện trên bảng (kể cả khi đang sắp xếp); hết bảng thì vòng lại.
  function stepDetail(dir) {
    const list = Array.from(table.tbody.querySelectorAll('tr[data-symbol]')).map((tr) => tr.dataset.symbol);
    if (list.length < 2 || !state.detail) return;
    let i = list.indexOf(state.detail);
    for (let k = 0; k < list.length; k++) {
      i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
      if (table.detail(list[i])) { state.detail = list[i]; renderDetail(); return; }
    }
  }

  function bindDetail() {
    const d = $('pb-detail');
    d.addEventListener('click', function (e) {
      if (e.target === d) { d.close(); return; }
      const pr = e.target.closest('[data-peer]');
      if (pr) {
        const ps = pr.dataset.peer;
        if (table.detail(ps)) openDetail(ps); else { d.close(); VST.nav.open('overview.html?symbol=' + encodeURIComponent(ps)); }
        return;
      }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const s = state.detail;
      if (b.dataset.act === 'close') d.close();
      else if (b.dataset.act === 'prev' || b.dataset.act === 'next') stepDetail(b.dataset.act === 'next' ? 1 : -1);
      else if (b.dataset.act === 'journal') { d.close(); VST.nav.open('journal.html'); }
      else if (b.dataset.act === 'alerts') { d.close(); VST.nav.open('quant.html?tab=signals'); }
      else if (b.dataset.act === 'log') {
        const dv = table.detail(s), px = dv && dv.view.n ? dv.view.n.price : null;
        d.close();
        VST.nav.open('journal.html?symbol=' + encodeURIComponent(s) + '&side=' + (b.dataset.side === 'S' ? 'S' : 'B') + (px > 0 ? '&price=' + px : ''));
      }
      else if (b.dataset.act === 'chart') { d.close(); VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s)); }
      else if (b.dataset.act === 'overview') { d.close(); VST.nav.open('overview.html?symbol=' + encodeURIComponent(s)); }
      else if (b.dataset.act === 'pin') {
        // Danh mục đầy: báo ngay trên nút (thông báo của trang nằm dưới hộp chi tiết).
        if (togglePin(s) === false) { renderDetail(); return; }
        if (table.detail(s)) renderDetail(); else d.close();
      }
    });
    d.addEventListener('click', function (e) {
      const lvb = e.target.closest('[data-alert-lv]');
      if (lvb) {
        const f = lvb.closest('.pbd-alert'), sel = f.querySelector('select'), inp = f.querySelector('input');
        sel.value = lvb.dataset.alertLv; sel.dispatchEvent(new Event('change', { bubbles: true }));
        inp.value = Number(lvb.dataset.v).toLocaleString('vi-VN', { maximumFractionDigits: 2 }); inp.focus();
        return;
      }
      const del = e.target.closest('[data-alert-del]');
      if (!del) return;
      const list = readAlerts().filter((a) => a.id !== del.dataset.alertDel);
      try { localStorage.setItem(ALERT_KEY, JSON.stringify(list)); } catch (err) { /* bỏ qua */ }
      renderDetailAlerts();
    });
    d.addEventListener('submit', function (e) { e.preventDefault(); if (PA && state.detail) addDetailAlert(e.target); });
    d.addEventListener('change', function (e) {
      if (!PA || e.target.tagName !== 'SELECT' || !e.target.closest('.pbd-alert')) return;
      const inp = e.target.closest('.pbd-alert').querySelector('input');
      inp.placeholder = PA.op(e.target.value).unit === 'pct' ? 'Mức %, vd. 5' : 'Giá, nghìn đồng';
    });
    window.addEventListener('storage', function (e) { if (e.key === ALERT_KEY && d.open) renderDetailAlerts(); });
    d.addEventListener('close', function () { state.detail = null; d.dataset.sym = ''; });
    // ↑ / ↓ (ngoài ô nhập) chuyển sang mã phía trên / dưới trong bảng, như lướt bảng giá.
    d.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      stepDetail(e.key === 'ArrowDown' ? 1 : -1);
    });
  }

  // ---------- Giao dịch thỏa thuận ----------

  // Phiên gần nhất có dữ liệu cả sàn (lùi tối đa 7 ngày); đọc lại tối đa 1 lần / 2 phút.
  async function loadPt(token) {
    if (state.pt && Date.now() - state.pt.at < 120000) { renderPt(); return true; }
    let got = null;
    try {
      for (let i = 0; i < 8 && !got; i++) {
        const date = vnDate(i);
        const d = await snapSrc.getDay(date);
        if (token !== state.loadToken) return true;
        if (d && d.rows && Object.keys(d.rows).length) got = { date: date, rows: d.rows, isToday: i === 0, at: Date.now() };
      }
    } catch (e) {
      if (token !== state.loadToken) return true;
      $('pb-pt-body').innerHTML = '<p class="pbt-empty">Không tải được số liệu thỏa thuận. ' + esc(messageOf(e)) + '</p>';
      return false;
    }
    if (token !== state.loadToken) return true;
    if (!got) {
      $('pb-pt-body').innerHTML = '<p class="pbt-empty">Chưa có số liệu phiên nào trong 7 ngày gần đây.</p>';
      return false;
    }
    state.pt = got;
    renderPt();
    return true;
  }

  function renderPt() {
    // Sau phiên 23/12/2026 không còn giao dịch cổ phiếu trên HNX: bỏ nút và thẻ HNX khi phiên đang xem là phiên sau đó.
    const noHnx = !!X && (state.pt ? state.pt.date : X.today()) > X.LAST_DAY;
    if (noHnx && state.ptEx === 'hnx') state.ptEx = 'all';
    $('pb-pt-ex').querySelectorAll('button[data-ptex]').forEach(function (b) {
      const on = b.dataset.ptex === state.ptEx;
      if (b.dataset.ptex === 'hnx') b.hidden = noHnx;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    const P = state.pt;
    if (!P) { $('pb-pt-date').textContent = ''; $('pb-pt-body').innerHTML = '<p class="pbt-empty state-msg is-loading">Đang tải…</p>'; return; }
    const d = P.date.split('-');
    $('pb-pt-date').textContent = 'Phiên ' + d[2] + '/' + d[1] + '/' + d[0] + (P.isToday ? ' (đang cập nhật)' : '');
    const r = VST.priceboard.putThrough(P.rows, state.ptEx);
    if (!r.has) {
      $('pb-pt-body').innerHTML = '<p class="pbt-empty">Nguồn dữ liệu chưa có số liệu thỏa thuận cho phiên này.</p>';
      return;
    }
    const bn = (v) => (v / 1e9).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const pct = (v) => (v == null ? '—' : (v * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
    const EX = { all: 'Toàn thị trường', hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
    const cards = ['all', 'hose', 'hnx', 'upcom'].filter((k) => k !== 'hnx' || !noHnx).map(function (k) {
      const t = r.totals[k];
      return '<div class="pbt-card' + (k === state.ptEx ? ' active' : '') + '"><span class="pbt-k">' + EX[k] + '</span>' +
        '<b>' + bn(t.value) + ' tỷ</b><span class="pbt-sub">' + fmtVol(t.vol) + ' CP · ' + t.count + ' mã · ' + pct(t.share) + ' GTGD</span></div>';
    }).join('');
    const rows = r.items.map(function (it, i) {
      const c = it.vsRef == null ? '' : it.vsRef > 0.05 ? 'up' : it.vsRef < -0.05 ? 'down' : 'ref';
      return '<tr data-symbol="' + esc(it.symbol) + '"><td class="pbt-n">' + (i + 1) + '</td><td class="pbt-sym">' + esc(it.symbol) + '</td>' +
        '<td>' + EX[it.exchange] + '</td><td class="num">' + fmtVol(it.vol) + '</td><td class="num">' + bn(it.value) + '</td>' +
        '<td class="num ' + c + '">' + fmt2(it.avg) + '</td>' +
        '<td class="num ' + c + '">' + (it.vsRef == null ? '—' : (it.vsRef > 0 ? '+' : '') + fmt2(it.vsRef) + '%') + '</td>' +
        '<td class="num">' + pct(it.ofVol) + '</td></tr>';
    }).join('');
    $('pb-pt-body').innerHTML = '<div class="pbt-cards">' + cards + '</div>' +
      (r.items.length
        ? '<div class="pbt-scroll"><table class="pbt-table"><thead><tr><th>#</th><th>Mã</th><th>Sàn</th><th class="num">KL</th>' +
          '<th class="num">GT (tỷ)</th><th class="num">Giá TB</th><th class="num">So TC</th><th class="num">KL/khớp</th></tr></thead><tbody>' +
          rows + '</tbody></table></div>'
        : '<p class="pbt-empty">Không có giao dịch thỏa thuận ở sàn này trong phiên.</p>') +
      '<p class="pbt-note">Tổng thỏa thuận cả phiên theo mã. Giá TB = giá trị / khối lượng thỏa thuận; KL/khớp = KL thỏa thuận so với KL khớp lệnh. Bấm mã để mở đồ thị.</p>';
  }

  // Ngày 'YYYY-MM-DD' theo giờ VN, lùi back ngày.
  function vnDate(back) {
    const d = new Date(Date.now() + VN_OFFSET * 1000 - back * 86400000);
    return d.toISOString().slice(0, 10);
  }

  async function refreshAll() {
    if (state.refreshing) return;
    state.refreshing = true;
    setStatus('loading', 'Đang cập nhật…');
    const results = await Promise.all([loadDaily(), loadIndices()]);
    state.lastRefresh = Date.now();
    state.refreshing = false;
    const ok = results.every((r) => r !== false);
    if (results.every((r) => r === true)) hideNotice();
    const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    setStatus(ok ? 'ok' : 'error', (ok ? 'Cập nhật ' : 'Lỗi lúc ') + time);
  }

  function tick() {
    if (document.hidden) return; // không gọi API khi tab bị ẩn
    refreshAll();
  }

  // ---------- Chỉ số ----------

  function buildIndexCards() {
    $('pb-indices').style.setProperty('--n', Math.min(4, cfg.indices.length));
    $('pb-indices').innerHTML = cfg.indices.map((ix, i) =>
      '<article class="pb-ix" data-i="' + i + '">' +
        '<div class="pb-ix-chart skeleton" aria-label="Đang tải…"></div>' +
        '<div class="pb-ix-info">' +
          '<b class="pb-ix-name">' + esc(ix.name) + '</b>' +
          '<span class="pb-ix-value"></span>' +
          '<span class="pb-ix-chg"></span>' +
          '<span class="pb-ix-vol dim"></span>' +
        '</div>' +
      '</article>').join('');
    $('pb-ix-rows').innerHTML = cfg.indices.map((ix, i) =>
      '<tr data-i="' + i + '"><td>' + esc(ix.name) + '</td><td class="v">—</td><td class="c"></td><td class="p"></td><td class="k"></td></tr>').join('');
  }

  async function loadIndices() {
    const res = await Promise.all(cfg.indices.map(function (ix) {
      // Nến ngày: giá đóng cửa chính thức và tham chiếu (nến phút của UPCoM lệch với giá đóng cửa sàn công bố).
      return Promise.all([
        source.getHistory(ix.symbol, INTRADAY_TF).catch(() => source.getHistory(ix.symbol, INTRADAY_FALLBACK)),
        source.getHistory(ix.symbol, { label: 'Ngày', resolution: 'D', days: 20 }).catch(() => null),
      ]).then((x) => ({ bars: x[0], daily: x[1] }), (err) => ({ error: err }));
    }));
    res.forEach(function (r, i) { renderIndex(i, r); });
    return res.some((r) => r.bars) ? true : 'partial';
  }

  function renderIndex(i, r) {
    const card = $('pb-indices').querySelector('[data-i="' + i + '"]');
    const box = card.querySelector('.pb-ix-chart');
    box.classList.remove('skeleton');
    if (r.error || !r.bars.length) {
      if (!card.classList.contains('has-data')) box.innerHTML = '<span class="dim">Không tải được dữ liệu</span>';
      card.title = r.error ? r.error.message : '';
      return;
    }
    card.title = '';
    card.classList.add('has-data');
    const day = sessionOf(r.bars);
    const d = VST.priceboard.dailyRef(r.daily, day.day0);
    if (d.ref > 0) day.ref = d.ref;
    const end = day.bars[day.bars.length - 1];
    const last = d.close > 0 ? d.close : end.close;
    if (last !== end.close) day.bars = day.bars.slice(0, -1).concat(Object.assign({}, end, { close: last }));
    const chg = last - day.ref;
    const cls = chg > 0.005 ? 'up' : chg < -0.005 ? 'down' : 'ref';
    const sign = chg > 0.005 ? '+' : '';
    const value = card.querySelector('.pb-ix-value');
    value.textContent = fmt2(last);
    value.className = 'pb-ix-value ' + cls;
    const ch = card.querySelector('.pb-ix-chg');
    ch.textContent = (chg > 0.005 ? '▲ ' : chg < -0.005 ? '▼ ' : '■ ') + sign + fmt2(chg) + ' (' + sign + fmt2(day.ref ? chg / day.ref * 100 : 0) + '%)';
    ch.className = 'pb-ix-chg ' + cls;
    const vol = day.bars.reduce((s, b) => s + b.volume, 0);
    card.querySelector('.pb-ix-vol').textContent = vol ? 'KL ' + fmtVol(vol) + ' CP · ' + day.label : day.label;
    box.innerHTML = sparkSvg(i, day);

    const row = $('pb-ix-rows').querySelector('[data-i="' + i + '"]');
    const set = (sel, text) => { const td = row.querySelector(sel); td.textContent = text; td.className = sel.slice(1) + ' ' + cls; };
    set('.v', fmt2(last));
    set('.c', sign + fmt2(chg));
    set('.p', sign + fmt2(day.ref ? chg / day.ref * 100 : 0) + '%');
    row.querySelector('.k').textContent = vol ? fmtVol(vol) : '';
  }

  // Phiên gần nhất trong dữ liệu trong ngày; giá tham chiếu = giá đóng cửa phiên trước.
  function sessionOf(bars) {
    const dayKey = (t) => Math.floor((t + VN_OFFSET) / 86400);
    const key = dayKey(bars[bars.length - 1].time);
    let start = bars.length - 1;
    while (start > 0 && dayKey(bars[start - 1].time) === key) start--;
    const d = new Date(key * 86400000);
    const p = (n) => String(n).padStart(2, '0');
    return {
      bars: bars.slice(start),
      ref: start > 0 ? bars[start - 1].close : bars[start].open,
      day0: key * 86400 - VN_OFFSET,
      label: p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1),
    };
  }

  // Đường giá 9:00–15:00 (giờ VN): phần trên tham chiếu xanh, dưới đỏ; KL dạng cột mờ phía dưới.
  // lines: đường mức thêm (hộp chi tiết: giá vốn theo Nhật ký lệnh) [{ v, label }], vẽ khi nằm gần vùng giá trong phiên.
  function sparkSvg(i, day, lines) {
    const W = 300, H = 96, PH = 72; // PH: chiều cao vùng giá
    const t0 = day.day0 + 9 * 3600, t1 = day.day0 + 15 * 3600;
    const bars = day.bars.filter((b) => b.time >= t0 - 1800 && b.time <= t1);
    if (!bars.length) return '<span class="dim">Chưa có giao dịch</span>';
    let lo = day.ref, hi = day.ref, vmax = 1;
    bars.forEach((b) => { lo = Math.min(lo, b.low, b.close); hi = Math.max(hi, b.high, b.close); vmax = Math.max(vmax, b.volume); });
    const span0 = (hi - lo) || hi * 0.02;
    const extra = (lines || []).filter((l) => l.v > 0 && l.v > lo - span0 * 1.5 && l.v < hi + span0 * 1.5);
    extra.forEach((l) => { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); });
    const pad = (hi - lo) * 0.08 || 1;
    lo -= pad; hi += pad;
    const x = (t) => ((Math.min(t1, Math.max(t0, t)) - t0) / (t1 - t0) * W).toFixed(1);
    const y = (v) => ((hi - v) / (hi - lo) * PH + 2).toFixed(1);
    const yRef = y(day.ref);
    const pts = bars.map((b) => x(b.time) + ',' + y(b.close)).join(' ');
    const bw = Math.max(1, W / ((t1 - t0) / 300) - 0.6);
    const vols = bars.map((b) => {
      const h = (b.volume / vmax) * (H - PH - 4);
      return '<rect x="' + x(b.time) + '" y="' + (H - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
    }).join('');
    const ticks = [9, 10, 11, 13, 14, 15].map((h) => '<line x1="' + x(day.day0 + h * 3600) + '" x2="' + x(day.day0 + h * 3600) + '" y1="0" y2="' + (PH + 2) + '"/>').join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><clipPath id="pbu' + i + '"><rect x="0" y="0" width="' + W + '" height="' + yRef + '"/></clipPath>' +
      '<clipPath id="pbd' + i + '"><rect x="0" y="' + yRef + '" width="' + W + '" height="' + (H - yRef) + '"/></clipPath></defs>' +
      '<g class="pb-ix-grid">' + ticks + '</g>' +
      '<g class="pb-ix-bars">' + vols + '</g>' +
      '<line class="pb-ix-ref" x1="0" x2="' + W + '" y1="' + yRef + '" y2="' + yRef + '"/>' +
      '<polyline class="pb-ix-line up" clip-path="url(#pbu' + i + ')" points="' + pts + '"/>' +
      '<polyline class="pb-ix-line down" clip-path="url(#pbd' + i + ')" points="' + pts + '"/>' +
      extra.map((l) => '<line class="pb-ix-cost" x1="0" x2="' + W + '" y1="' + y(l.v) + '" y2="' + y(l.v) + '"><title>' + esc(l.label) + '</title></line>').join('') +
      '</svg>' + (extra.length ? '<span class="pb-ix-costlbl">' + esc(extra.map((l) => l.label).join(' · ')) + '</span>' : '');
  }

  function fmtVol(v) {
    if (v >= 1e6) return (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tr';
    if (v >= 1e3) return (v / 1e3).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' N';
    return v.toLocaleString('vi-VN');
  }

  function fmt2(v) { return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  // ---------- Trạng thái & thông báo ----------

  function setRealtime(s) {
    state.rt = s;
    $('pb-rt-dot').className = 'dot ' + (s === 'open' ? 'ok' : s === 'connecting' ? 'loading' : 'error');
    $('pb-rt-text').textContent = RT_TEXT[s] || RT_TEXT.closed;
  }

  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  function hideNotice() { $('notice').hidden = true; }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  // ---------- Lưu tùy chọn (chỉ trên trình duyệt này) ----------

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ group: state.group, compact: state.compact, sort: state.sort, ptEx: state.ptEx, quick: state.quick }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
