// Trang bảng giá (priceboard.html): biểu đồ chỉ số trong ngày ở đầu trang, bảng giá theo nhóm
// (Danh mục của tôi, VN30, HNX30, ngành). Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.priceboard;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.priceboard.v1';
  const SYMBOL_RE = /^[A-Z0-9]{3,10}$/;
  const VN_OFFSET = 7 * 3600;
  const DAILY_TF = { label: 'Ngày', resolution: 'D', days: 15 };
  const INTRADAY_TF = { label: '5 phút', resolution: '5', days: 7, intraday: true };
  const INTRADAY_FALLBACK = { label: '15 phút', resolution: '15', days: 7, intraday: true };
  const RT_TEXT = { connecting: 'Đang kết nối realtime…', open: 'Realtime', closed: 'Mất kết nối realtime, đang thử lại…' };

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const feed = new VST.SsiBoardFeed();

  // Nhóm: danh mục của tôi, các rổ chỉ số, rồi các ngành (cùng danh sách với trang RRG / Lọc mã).
  // Cả sàn HOSE / HNX / UPCoM (như tab sàn của SSI): mã lấy từ VST.universe, giá phiên qua 1 lệnh gọi mỗi sàn.
  const U = VST.universe;
  const exGroups = U ? [['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']].map(function (e) {
    return { id: 'ex-' + e[0], name: e[1], exchange: e[0], bulk: true, symbols: U.all.filter((s) => U.info[s].exchange === e[0]).sort() };
  }) : [];
  const snapSrc = VST.MarketSnapshotSource ? new VST.MarketSnapshotSource() : null;
  // Giao dịch thỏa thuận cả 3 sàn (như tab "Thỏa thuận" của SSI iBoard): tổng KL / GT thỏa thuận từng mã trong phiên gần nhất.
  const ptGroup = snapSrc && VST.putThrough ? [{ id: 'pt', name: 'Thỏa thuận', pt: true, symbols: [] }] : [];
  const groups = [{ id: 'mine', name: 'Danh mục của tôi' }]
    .concat(cfg.groups)
    .concat(exGroups)
    .concat(ptGroup)
    .concat(VST.config.priceboard.sectors.map((s) => ({ id: 'sec-' + s.id, name: s.name, symbols: s.symbols, sector: true })));
  const groupById = {};
  groups.forEach((g) => { groupById[g.id] = g; });

  const prefs = loadPrefs();
  const state = {
    group: groupById[prefs.group] ? prefs.group : cfg.defaultGroup,
    compact: typeof prefs.compact === 'boolean' ? prefs.compact : window.innerWidth < 768,
    watchlist: Array.isArray(prefs.watchlist) ? prefs.watchlist.filter((s) => SYMBOL_RE.test(s)) : cfg.defaultWatchlist.slice(),
    loadToken: 0,
    refreshing: false,
    lastRefresh: 0,
    rt: 'connecting',
    sort: prefs.sort || null,
    pt: { ex: 'all', sort: 'ptValue', dir: -1, data: null, at: 0, note: '' },
  };

  const table = new VST.PriceTable($('pb-table'), {
    onOpen: (s) => { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s)); },
    onPin: togglePin,
    isPinned: (s) => state.watchlist.indexOf(s) >= 0,
    sort: prefs.sort || null,
    onSort: (s) => { state.sort = s; savePrefs(); },
  });
  table.compact = state.compact;

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'priceboard');
  buildIndexCards();
  buildControls();
  showGroup();
  setInterval(tick, cfg.refreshMs);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - state.lastRefresh >= cfg.refreshMs) refreshAll();
  });
  window.addEventListener('online', refreshAll);

  // ---------- Điều khiển ----------

  function buildControls() {
    const tabs = groups.filter((g) => !g.sector);
    $('pb-groups').innerHTML = tabs.map((g) =>
      '<button type="button" data-group="' + g.id + '">' + esc(g.name) + '</button>').join('');
    $('pb-groups').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-group]');
      if (b) setGroup(b.dataset.group);
    });

    $('pb-sector').innerHTML = '<option value="">Ngành…</option>' + groups.filter((g) => g.sector).map((g) =>
      '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
    $('pb-sector').addEventListener('change', function () { if (this.value) setGroup(this.value); });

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
      const s = input.value.trim().toUpperCase();
      if (!SYMBOL_RE.test(s)) { showNotice('Mã chứng khoán không hợp lệ: "' + input.value.trim() + '".'); return; }
      input.value = '';
      input.blur();
      if (table.hasSymbol(s)) { table.highlight(s); return; }
      // Mã chưa có trong nhóm đang xem: thêm vào danh mục của tôi rồi chuyển sang đó.
      if (state.watchlist.indexOf(s) < 0) state.watchlist.push(s);
      savePrefs();
      if (state.group === 'mine') showGroup(); else setGroup('mine');
      table.highlight(s);
    });
    $('pb-search-list').innerHTML = allSymbols().map((s) => '<option value="' + s + '">').join('');

    $('notice-close').addEventListener('click', hideNotice);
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

  function groupSymbols() {
    const g = groupById[state.group];
    return g.id === 'mine' ? state.watchlist.slice() : g.symbols.slice();
  }

  function showGroup() {
    renderGroupTabs();
    const g = groupById[state.group];
    $('pb-main').hidden = !!g.pt;
    $('pb-pt').hidden = !g.pt;
    if (g.pt) renderPutThrough();
    const symbols = groupSymbols();
    table.setSymbols(symbols, g.exchange || 'hose');
    feed.watch(symbols, (q) => table.pushQuote(q), setRealtime);
    if (!symbols.length) setRealtime(state.rt);
    if (state.lastRefresh === 0) refreshAll(); else loadDaily();
  }

  function togglePin(s) {
    const i = state.watchlist.indexOf(s);
    if (i >= 0) state.watchlist.splice(i, 1); else state.watchlist.push(s);
    savePrefs();
    if (state.group === 'mine') showGroup(); else table.refreshPins();
  }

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
    const symbols = groupSymbols();
    const g = groupById[state.group];
    if (!symbols.length && !g.pt) return true;
    if (g.pt) return loadPutThrough(token);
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
    return true;
  }

  // ---------- Giao dịch thỏa thuận ----------

  // Phiên gần nhất có số liệu thỏa thuận (lùi tối đa 7 ngày), giữ 5 phút. Nguồn chỉ có tổng cả phiên của từng mã,
  // phiên đang diễn ra thường chưa có → hiện phiên trước và ghi rõ ngày.
  async function loadPutThrough(token) {
    const P = state.pt;
    if (P.data && Date.now() - P.at < 300000) { renderPutThrough(); return true; }
    if (!P.data) renderPutThrough(true);
    let found = null, todayEmpty = false, lastErr = null;
    for (let i = 0; i < 8 && !found; i++) {
      let d = null;
      try { d = await snapSrc.getDay(vnDate(i)); } catch (e) { lastErr = e; continue; }
      if (token !== state.loadToken) return true;
      const rows = (d && d.rows) || {};
      const has = Object.keys(rows).some((k) => rows[k].ptVol > 0);
      if (has) found = { date: d.date || vnDate(i), rows: rows, today: i === 0 };
      else if (i === 0 && Object.keys(rows).length) todayEmpty = true;
    }
    if (token !== state.loadToken) return true;
    if (!found) {
      if (!P.data) {
        P.note = lastErr ? 'Không tải được số liệu thỏa thuận. ' + messageOf(lastErr) : 'Chưa có số liệu giao dịch thỏa thuận trong 7 ngày gần nhất.';
        renderPutThrough();
      }
      return lastErr && !P.data ? false : true;
    }
    P.data = found; P.at = Date.now();
    P.note = todayEmpty || !found.today ? 'Phiên hôm nay chưa có số liệu thỏa thuận, đang hiện phiên gần nhất.' : '';
    renderPutThrough();
    return true;
  }

  function renderPutThrough(loading) {
    const box = $('pb-pt');
    if (!box.dataset.ready) {
      box.dataset.ready = '1';
      box.addEventListener('click', onPtClick);
      box.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('tr[data-sym], th[data-k]')) { e.preventDefault(); onPtClick(e); }
      });
    }
    const P = state.pt, PT = VST.putThrough;
    const EX = [['all', 'Tất cả'], ['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']];
    const tabs = '<div class="seg pbt-ex" role="group" aria-label="Sàn">' + EX.map((e) =>
      '<button type="button" data-ex="' + e[0] + '" class="' + (P.ex === e[0] ? 'active' : '') + '" aria-pressed="' + (P.ex === e[0]) + '">' + e[1] + '</button>').join('') + '</div>';
    if (!P.data) {
      box.innerHTML = '<div class="pbt-bar">' + tabs + '</div>' + (loading
        ? '<div class="pbt-sum">' + '<div class="pbt-tile skeleton"></div>'.repeat(4) + '</div><div class="pbt-empty"><span class="loading">Đang tải giao dịch thỏa thuận…</span></div>'
        : '<div class="pbt-empty">' + esc(P.note || 'Chưa có số liệu giao dịch thỏa thuận.') + '</div>');
      return;
    }
    const list = PT.sort(PT.rows(P.data.rows, P.ex), P.sort, P.dir);
    const sum = PT.summary(list, P.data.rows, P.ex);
    const dd = P.data.date.split('-');
    const tile = (label, value, sub, cls) => '<div class="pbt-tile"><span class="pbt-k">' + label + '</span><b class="pbt-v' + (cls ? ' ' + cls : '') + '">' + value + '</b>' +
      (sub ? '<span class="pbt-s">' + sub + '</span>' : '') + '</div>';
    const head = [['symbol', 'Mã'], ['exchange', 'Sàn'], ['ref', 'TC', true], ['ptPrice', 'Giá TT TB'], ['ptPct', '+/- so TC'],
      ['ptVol', 'KL thỏa thuận'], ['ptValue', 'GT thỏa thuận (tỷ)'], ['value', 'GT khớp lệnh (tỷ)'], ['share', 'TT / tổng GT']];
    const th = head.map((h) => {
      const on = P.sort === h[0];
      const attr = h[2] ? '' : ' data-k="' + h[0] + '" tabindex="0" aria-sort="' + (on ? (P.dir === 1 ? 'ascending' : 'descending') : 'none') + '"';
      return '<th class="pbt-c-' + h[0] + (on ? ' sorted' : '') + '"' + attr + '>' + h[1] + (on ? (P.dir === 1 ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('');
    const EXN = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
    const body = list.length ? list.map(function (r) {
      const t = PT.tone(r.ptPct);
      const sign = r.ptPct > 0 ? '+' : '';
      return '<tr data-sym="' + esc(r.symbol) + '" tabindex="0" title="Mở biểu đồ ' + esc(r.symbol) + '">' +
        '<td class="pbt-c-symbol ' + t + '">' + esc(r.symbol) + '</td>' +
        '<td class="pbt-c-exchange dim">' + (EXN[r.exchange] || '') + '</td>' +
        '<td class="ref">' + (r.ref ? fmtPx(r.ref) : '—') + '</td>' +
        '<td class="' + t + '">' + fmtPx(r.ptPrice) + '</td>' +
        '<td class="' + t + '">' + (r.ptPct == null ? '—' : sign + fmt2(r.ptPct) + '%') + '</td>' +
        '<td>' + Math.round(r.ptVol).toLocaleString('vi-VN') + '</td>' +
        '<td class="pbt-strong">' + fmtBn(r.ptValue) + '</td>' +
        '<td>' + fmtBn(r.value) + '</td>' +
        '<td class="pbt-c-share"><span class="pbt-meter"><i style="width:' + Math.max(2, Math.min(100, r.share)).toFixed(1) + '%"></i></span>' + fmt2(r.share) + '%</td>' +
        '</tr>';
    }).join('') : '<tr><td class="pb-empty" colspan="9">Không có giao dịch thỏa thuận trên sàn này.</td></tr>';
    box.innerHTML = '<div class="pbt-bar">' + tabs +
        '<span class="pbt-date">Phiên ' + dd[2] + '/' + dd[1] + '/' + dd[0] + '</span>' +
        (P.note ? '<span class="pbt-note">' + esc(P.note) + '</span>' : '') + '</div>' +
      '<div class="pbt-sum">' +
        tile('GT thỏa thuận', fmtBn(sum.ptValue) + ' tỷ', fmt2(sum.share) + '% tổng GTGD') +
        tile('KL thỏa thuận', fmtVol(sum.ptVol), 'cổ phiếu') +
        tile('Số mã', String(sum.count), 'GT khớp lệnh ' + fmtBn(sum.value) + ' tỷ') +
        '<div class="pbt-tile"><span class="pbt-k">Giá TT so với TC</span><b class="pbt-v pbt-tone">' +
          '<span class="up">▲ ' + sum.up + '</span><span class="ref">■ ' + sum.ref + '</span><span class="down">▼ ' + sum.down + '</span></b>' +
          '<span class="pbt-s">giá bình quân = GT / KL</span></div>' +
      '</div>' +
      '<div class="pbt-wrap"><table class="pb-table pbt-table"><thead><tr>' + th + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  function onPtClick(e) {
    const P = state.pt;
    const ex = e.target.closest('button[data-ex]');
    if (ex) { P.ex = ex.dataset.ex; renderPutThrough(); return; }
    const h = e.target.closest('th[data-k]');
    if (h) {
      const k = h.dataset.k;
      if (P.sort === k) P.dir = -P.dir; else { P.sort = k; P.dir = k === 'symbol' || k === 'exchange' ? 1 : -1; }
      renderPutThrough();
      const again = $('pb-pt').querySelector('th[data-k="' + k + '"]');
      if (again && e.type === 'keydown') again.focus();
      return;
    }
    const tr = e.target.closest('tr[data-sym]');
    if (tr) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(tr.dataset.sym));
  }

  function fmtPx(v) { return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtBn(v) { return (v / 1e9).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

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
    $('pb-indices').innerHTML = cfg.indices.map((ix, i) =>
      '<article class="pb-ix" data-i="' + i + '">' +
        '<div class="pb-ix-chart"><span class="dim">Đang tải…</span></div>' +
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
      return source.getHistory(ix.symbol, INTRADAY_TF)
        .catch(() => source.getHistory(ix.symbol, INTRADAY_FALLBACK))
        .then((bars) => ({ bars: bars }), (err) => ({ error: err }));
    }));
    res.forEach(function (r, i) { renderIndex(i, r); });
    return res.some((r) => r.bars) ? true : 'partial';
  }

  function renderIndex(i, r) {
    const card = $('pb-indices').querySelector('[data-i="' + i + '"]');
    const box = card.querySelector('.pb-ix-chart');
    if (r.error || !r.bars.length) {
      if (!card.classList.contains('has-data')) box.innerHTML = '<span class="dim">Không tải được dữ liệu</span>';
      card.title = r.error ? r.error.message : '';
      return;
    }
    card.title = '';
    card.classList.add('has-data');
    const day = sessionOf(r.bars);
    const last = day.bars[day.bars.length - 1].close;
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
  function sparkSvg(i, day) {
    const W = 300, H = 96, PH = 72; // PH: chiều cao vùng giá
    const t0 = day.day0 + 9 * 3600, t1 = day.day0 + 15 * 3600;
    const bars = day.bars.filter((b) => b.time >= t0 - 1800 && b.time <= t1);
    if (!bars.length) return '<span class="dim">Chưa có giao dịch</span>';
    let lo = day.ref, hi = day.ref, vmax = 1;
    bars.forEach((b) => { lo = Math.min(lo, b.low, b.close); hi = Math.max(hi, b.high, b.close); vmax = Math.max(vmax, b.volume); });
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
      '</svg>';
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
      localStorage.setItem(STORE_KEY, JSON.stringify({ group: state.group, compact: state.compact, watchlist: state.watchlist, sort: state.sort }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
