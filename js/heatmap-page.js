// Trang bản đồ nhiệt: ô theo ngành (VST.universe), diện tích = GTGD bình quân N phiên, màu = % thay đổi giá.
// Nến ngày từ VNDirect (tải một lần, giữ trong phiên trình duyệt), giá khớp realtime từ bảng giá SSI.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
// Từ 19/12/2026 trang có 2 chế độ (js/flow-page.js giữ nút chọn): "Dòng tiền ngành" (mặc định) và "Từng mã" (phần này).
// Phần này chỉ chạy khi chế độ "Từng mã" được mở lần đầu (VST.hmTab.when), để không tải nến cả sàn khi không cần.
VST.auth.guard().then(function (ctx) {
  if (!ctx) return null;
  return (VST.hmTab ? VST.hmTab.when('stock') : Promise.resolve()).then(function () { return ctx; });
}).then(function (ctx) {
  if (!ctx) return;
  const cfg = VST.config.heatmap;
  const uni = VST.universe;
  const hm = VST.heatmap;
  const pb = VST.priceboard;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.heatmap.v1';
  const CACHE_KEY = 'vst.heatmap.cache.v1';
  const EX_LABEL = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  const HEADER_H = 16;
  const KEEP = Math.max.apply(null, cfg.periods.map((p) => p.n)) + 2; // số giá đóng cửa cần giữ mỗi mã

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const fund = new VST.FundamentalSource();
  const feed = new VST.SsiBoardFeed();
  const LOAD_TF = { label: 'Ngày', resolution: 'D', days: cfg.days, quick: true };
  const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

  // Phạm vi: của config, thêm "Mã đang nắm" (Nhật ký lệnh của máy này, js/journal-holds.js) sau Danh mục theo dõi.
  const SCOPES = cfg.scopes.slice();
  if (VST.journalHolds) SCOPES.splice(SCOPES.findIndex((s) => s.id === 'watch') + 1, 0, { id: 'held', label: '● Mã đang nắm (Nhật ký lệnh)' });
  const prefs = loadPrefs();
  let lastStatus = null; // trạng thái cuối trên thanh khung (ghi lại khi quay về chế độ này)
  const state = {
    scope: SCOPES.some((s) => s.id === prefs.scope) ? prefs.scope : cfg.defaultScope,
    period: cfg.periods.some((p) => p.id === prefs.period) ? prefs.period : cfg.periods[0].id,
    // Diện tích ô: 'value' = GTGD bình quân, 'cap' = vốn hóa (số cổ phiếu ratios.json × giá đóng cửa cuối).
    sizeBy: prefs.sizeBy === 'cap' ? 'cap' : 'value',
    // Ẩn bảng Hiệu suất ngành (chỉ còn dòng tiêu đề) để bản đồ chiếm hết chỗ; lưu trong vst.heatmap.v1.
    secHidden: prefs.secHidden === true,
    shares: null,      // { mã → số cổ phiếu } khi chọn vốn hóa
    sharesError: false,
    rows: {},          // { [mã]: { closes, lastDay, value, rt } }
    failed: new Set(), // mã không có dữ liệu (bỏ qua tới khi Tải lại)
    loadedAt: 0,
    loadToken: 0,
    tiles: {},         // { [mã]: phần tử ô }
    size: '',
    rtStatus: '',
    dirty: new Set(),  // mã có giá realtime mới, chờ vẽ lại
    sector: null,      // tên ngành đang phóng to (null = mọi ngành); không lưu
    secAt: 0,          // lần vẽ bảng hiệu suất ngành gần nhất (giới hạn khi giá realtime về liên tục)
  };

  if (!VST.hmTab) VST.auth.mountUserBar($('user-bar'), ctx.profile, 'heatmap'); // có VST.hmTab: js/flow-page.js đã gắn
  buildControls();
  restoreCache();
  load();
  if (VST.companyNames) VST.companyNames.load().catch(function () {}); // tên công ty trong hộp rê chuột

  // ---------- Điều khiển ----------

  function buildControls() {
    // Phạm vi không còn mã nào (danh mục chưa có cổ phiếu VN, HNX sau khi chuyển sàn) thì ẩn.
    renderScopes();
    // Mã đang nắm nạp sau (đọc Nhật ký): cập nhật danh sách phạm vi, đang chọn thì vẽ lại.
    if (VST.journalHolds) VST.journalHolds.onChange(function () { renderScopes(); if (state.scope === 'held') load(); });
    $('hm-scope').addEventListener('change', function () {
      state.scope = this.value;
      state.sector = null;
      savePrefs();
      load();
    });

    $('hm-period').innerHTML = cfg.periods.map((p) =>
      '<button type="button" data-v="' + p.id + '">' + esc(p.label) + '</button>').join('');
    $('hm-period').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.period) return;
      state.period = b.dataset.v;
      savePrefs();
      paintAll();
    });

    $('hm-sizeby').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.sizeBy) return;
      state.sizeBy = b.dataset.v;
      savePrefs();
      renderSizeBy();
      if (state.sizeBy === 'cap') ensureShares(); else render();
    });
    renderSizeBy();
    if (state.sizeBy === 'cap') ensureShares();

    $('hm-reload').addEventListener('click', function () {
      scopeSymbols(state.scope).forEach(function (s) { delete state.rows[s]; state.failed.delete(s); });
      load();
    });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    $('hm-find').addEventListener('submit', function (e) {
      e.preventDefault();
      findTile($('hm-find-input').value);
    });

    const map = $('hm-map');
    map.addEventListener('click', function (e) {
      const head = e.target.closest('.hm-group-name');
      if (head) { hideTip(); setSector(state.sector ? null : (head.dataset.sector || head.title)); return; }
      const tile = e.target.closest('.hm-tile');
      if (!tile) { hideTip(); return; }
      if (canHover) VST.nav.open(chartUrl(tile.dataset.sym));
      else showTip(tile, null);
    });
    if (canHover) {
      map.addEventListener('mousemove', function (e) {
        const tile = e.target.closest('.hm-tile');
        if (tile) showTip(tile, e); else hideTip();
      });
      map.addEventListener('mouseleave', hideTip);
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#hm-map, #hm-tip')) hideTip();
    });
    $('hm-sectors').addEventListener('click', function (e) {
      const b = e.target.closest('[data-sec]');
      if (b) setSector(b.dataset.sec === state.sector ? null : b.dataset.sec);
    });
    $('hm-sector-clear').addEventListener('click', function () { setSector(null); });
    $('hm-sec-toggle').addEventListener('click', function () {
      state.secHidden = !state.secHidden;
      savePrefs();
      renderSecToggle();
      if (!window.ResizeObserver && sizeKey() !== state.size) render();
    });
    renderSecToggle();

    if (window.ResizeObserver) {
      let timer = null;
      new ResizeObserver(function () {
        clearTimeout(timer);
        timer = setTimeout(function () { if (sizeKey() !== state.size) render(); }, 120);
      }).observe(map);
    } else {
      window.addEventListener('resize', function () { if (sizeKey() !== state.size) render(); });
    }
  }

  function period() { return cfg.periods.find((p) => p.id === state.period) || cfg.periods[0]; }

  function renderSizeBy() {
    $('hm-sizeby').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.v === state.sizeBy;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  // Số cổ phiếu lưu hành (một lần mỗi lần mở trang); lỗi thì quay về GTGD.
  async function ensureShares() {
    if (state.shares) { render(); return; }
    if (state.sharesLoading) return;
    state.sharesLoading = true;
    try {
      const all = await fund.getAllRatios();
      const sh = {};
      Object.keys(all || {}).forEach((k) => { if (all[k] && all[k].shares > 0) sh[k] = all[k].shares; });
      if (!Object.keys(sh).length) throw new Error('empty');
      state.shares = sh;
    } catch (e) {
      state.sizeBy = 'value';
      renderSizeBy();
      showNotice('Chưa tải được số cổ phiếu lưu hành nên chưa vẽ theo vốn hóa được, đang vẽ theo GTGD.');
    } finally {
      state.sharesLoading = false;
    }
    render();
  }

  // Vốn hóa (tỷ đồng) = số CP × giá đóng cửa cuối (nghìn đồng); không có số CP thì null (ô không vẽ).
  function capOf(sym) {
    const r = state.rows[sym], n = state.shares && state.shares[sym];
    if (!r || !n || !r.closes || !r.closes.length) return null;
    return n * r.closes[r.closes.length - 1] / 1e6;
  }

  function sizeOf(sym) {
    const r = state.rows[sym];
    if (!r) return 0;
    if (state.sizeBy === 'cap' && state.shares) return capOf(sym) || 0;
    return r.value;
  }

  function renderScopes() {
    $('hm-scope').innerHTML = SCOPES.map(function (s) {
      const n = scopeSymbols(s.id).length;
      return n || s.id === 'featured' || (s.id === 'held' && state.scope === 'held') ? '<option value="' + s.id + '">' + esc(s.label) + ' (' + n + ' mã)</option>' : '';
    }).join('');
    $('hm-scope').value = state.scope;
    if ($('hm-scope').value !== state.scope) { state.scope = cfg.defaultScope; $('hm-scope').value = state.scope; }
  }

  function scopeSymbols(id) {
    if (id === 'held') { const m = VST.journalHolds && VST.journalHolds.get(); return m ? Object.keys(m).filter((s) => uni.info[s]) : []; }
    if (id === 'featured') return cfg.featured.filter((s) => uni.info[s]);
    if (id === 'watch') return VST.watchStore ? VST.watchStore.list().filter((s) => uni.info[s]) : [];
    if (id === 'all') return uni.all;
    return uni.all.filter((s) => uni.info[s].exchange === id);
  }

  // ---------- Dữ liệu ----------

  async function load() {
    const token = ++state.loadToken;
    const need = scopeSymbols(state.scope).filter((s) => !state.rows[s] && !state.failed.has(s));
    hideTip();
    if (!need.length) {
      $('hm-loading').hidden = true;
      render();
      watchRealtime();
      return;
    }
    $('hm-reload').disabled = true;
    $('hm-loading').hidden = false;
    setStatus('loading', 'Đang tải dữ liệu…');
    progress(0, need.length);
    try {
      const res = await source.getHistoryBatch(need, LOAD_TF, function (done, total) {
        if (token === state.loadToken) progress(done, total);
      });
      if (token !== state.loadToken) return;
      let firstError = null;
      need.forEach(function (sym) {
        const r = res[sym];
        const bars = r.bars ? r.bars.filter((b) => b.close > 0) : [];
        if (bars.length < 2) {
          state.failed.add(sym);
          if (r.error && !firstError) firstError = r.error;
          return;
        }
        state.rows[sym] = {
          closes: bars.slice(-KEEP).map((b) => b.close),
          lastDay: hm.dayKey(bars[bars.length - 1].time),
          value: hm.avgValue(bars, cfg.valueDays),
          rt: null,
        };
      });
      state.loadedAt = Date.now();
      const ok = scopeSymbols(state.scope).filter((s) => state.rows[s]).length;
      if (!ok) showNotice('Không tải được dữ liệu các mã. ' + messageOf(firstError));
      else $('notice').hidden = true;
      saveCache();
      render();
      watchRealtime();
    } catch (err) {
      if (token !== state.loadToken) return;
      showNotice(messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
    } finally {
      if (token === state.loadToken) {
        $('hm-loading').hidden = true;
        $('hm-reload').disabled = false;
      }
    }
  }

  function progress(done, total) {
    $('hm-progress-text').textContent = 'Đang tải dữ liệu ' + done + '/' + total + ' mã…';
    $('hm-progress-bar').style.width = (total ? (100 * done) / total : 0) + '%';
  }

  // Giá khớp realtime cho các mã GTGD lớn nhất trong phạm vi đang xem.
  function watchRealtime() {
    const syms = scopeSymbols(state.scope).filter((s) => state.rows[s])
      .sort((a, b) => state.rows[b].value - state.rows[a].value).slice(0, cfg.realtimeMax);
    feed.watch(syms, onQuote, onFeedStatus);
  }

  function onQuote(q) {
    const row = state.rows[q.symbol];
    if (!row || !(q.price > 0)) return;
    row.rt = { price: q.price, ref: q.price - q.change };
    if (!state.dirty.size) requestAnimationFrame(flush);
    state.dirty.add(q.symbol);
  }

  function flush() {
    state.dirty.forEach(function (sym) {
      const el = state.tiles[sym];
      if (el) { paintTile(el, sym); el.classList.remove('hm-flash'); void el.offsetWidth; el.classList.add('hm-flash'); }
    });
    state.dirty.clear();
    renderSummary();
    if (Date.now() - state.secAt > 3000) renderSectors();
  }

  function onFeedStatus(s) {
    state.rtStatus = s;
    if (s === 'open') setStatus('ok', 'Giá khớp realtime');
    else if (s === 'connecting') setStatus('loading', 'Đang kết nối realtime…');
    else setStatus('error', 'Mất kết nối realtime, đang thử lại…');
  }

  // Nến ngày (đã rút gọn) giữ trong sessionStorage vài phút: đổi phạm vi / quay lại trang không phải tải lại.
  function restoreCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (!c || !c.rows || Date.now() - c.at > cfg.cacheMinutes * 60000) return;
      Object.keys(c.rows).forEach(function (sym) {
        if (!uni.info[sym]) return;
        const r = c.rows[sym];
        state.rows[sym] = { closes: r.c, lastDay: r.d, value: r.v, rt: null };
      });
      (c.failed || []).forEach((s) => state.failed.add(s));
      state.loadedAt = c.at;
    } catch (e) { /* bỏ qua */ }
  }

  function saveCache() {
    const rows = {};
    Object.keys(state.rows).forEach(function (sym) {
      const r = state.rows[sym];
      rows[sym] = { c: r.closes, d: r.lastDay, v: Math.round(r.value * 1000) / 1000 };
    });
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: state.loadedAt, rows: rows, failed: Array.from(state.failed) }));
    } catch (e) { /* bỏ qua: hết dung lượng hoặc bị chặn lưu trữ */ }
  }

  // ---------- Vẽ ----------

  function sizeKey() { return $('hm-map').clientWidth + 'x' + $('hm-map').clientHeight; }

  function render() {
    const map = $('hm-map');
    const W = map.clientWidth, H = map.clientHeight;
    state.size = sizeKey();
    const bySector = {};
    const groups = uni.sectors.map(function (s) {
      const g = { id: s.id, name: s.name, items: [] };
      bySector[s.name] = g;
      return g;
    });
    scopeSymbols(state.scope).forEach(function (sym) {
      const r = state.rows[sym];
      const v = r && r.value > 0 ? sizeOf(sym) : 0;
      if (v > 0) bySector[uni.info[sym].sector].items.push({ id: sym, value: v });
    });
    const shown = state.sector && bySector[state.sector] && bySector[state.sector].items.length
      ? [bySector[state.sector]] : groups;
    if (shown === groups) state.sector = null;
    const L = hm.layout(shown, W, H, { header: HEADER_H, gap: 3 });
    const px = (v) => Math.round(v * 10) / 10 + 'px';
    const box = (r) => 'left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h);

    let html = L.groups.map(function (g) {
      return '<div class="hm-group" style="' + box(g) + '">' +
        (g.header ? '<span class="hm-group-name" data-sector="' + esc(g.group.name) + '" title="' + esc(g.group.name) + '">' + esc(g.group.name) +
          (state.sector ? ' · bấm để xem mọi ngành' : '') + '</span>' : '') + '</div>';
    }).join('');
    html += L.tiles.map(function (t) {
      const sym = t.item.id;
      // Cỡ chữ theo kích thước ô; ô quá nhỏ chỉ còn màu.
      const fs = Math.max(9, Math.min(26, t.w / (sym.length * 0.72 + 1.2), t.h / 2.6));
      let inner = '';
      if (t.w >= 24 && t.h >= 14) {
        inner = '<b class="hm-sym" style="font-size:' + fs.toFixed(1) + 'px">' + sym + '</b>';
        if (t.h >= fs * 2.3 && t.w >= 40) inner += '<span class="hm-pct" style="font-size:' + Math.max(9, fs * 0.62).toFixed(1) + 'px"></span>';
      }
      return '<div class="hm-tile" data-sym="' + sym + '" style="' + box(t) + '">' + inner + '</div>';
    }).join('');
    map.innerHTML = html;

    state.tiles = {};
    map.querySelectorAll('.hm-tile').forEach(function (el) { state.tiles[el.dataset.sym] = el; });
    paintAll();
  }

  function paintAll() {
    $('hm-period').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.v === state.period;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    Object.keys(state.tiles).forEach((sym) => paintTile(state.tiles[sym], sym));
    renderSummary();
    renderLegend();
    renderSectors();
  }

  // ---------- Hiệu suất ngành ----------

  // Phóng to một ngành trên bản đồ (null = mọi ngành).
  function setSector(name) {
    state.sector = name || null;
    hideTip();
    render();
  }

  // Bảng xếp hạng ngành của phạm vi đang chọn: % thay đổi trung bình theo diện tích ô (GTGD hoặc vốn hóa), số mã tăng / giảm.
  function renderSectors() {
    state.secAt = Date.now();
    const per = period();
    const items = [];
    scopeSymbols(state.scope).forEach(function (sym) {
      const r = state.rows[sym];
      if (!r || !(r.value > 0)) return;
      const ch = changeOf(sym, per);
      items.push({ sector: uni.info[sym].sector, pct: ch ? ch.pct : null, size: sizeOf(sym) });
    });
    const list = hm.sectorStats(items);
    const max = list.reduce((m, g) => (g.pct == null ? m : Math.max(m, Math.abs(g.pct))), 0) || 1;
    $('hm-sector-clear').hidden = !state.sector;
    $('hm-sec-sub').textContent = per.label + ' · trung bình theo ' + (state.sizeBy === 'cap' && state.shares ? 'vốn hóa' : 'GTGD');
    $('hm-sectors').innerHTML = list.length ? list.map(function (g) {
      const cls = g.pct == null ? 'na' : g.pct >= 0.005 ? 'up' : g.pct <= -0.005 ? 'down' : 'ref';
      const w = g.pct == null ? 0 : Math.max(2, Math.abs(g.pct) / max * 100);
      const on = g.sector === state.sector;
      return '<button type="button" class="hm-sec' + (on ? ' on' : '') + '" data-sec="' + esc(g.sector) + '" aria-pressed="' + on + '"' +
        ' title="' + esc(g.sector) + ': ' + g.up + ' tăng, ' + g.down + ' giảm, ' + g.flat + ' đứng · bấm để ' + (on ? 'xem mọi ngành' : 'phóng to ngành này') + '">' +
        '<span class="hm-sec-name">' + esc(g.sector) + '</span>' +
        '<span class="hm-sec-bar"><i class="' + cls + '" style="width:' + w.toFixed(1) + '%"></i></span>' +
        '<b class="hm-sec-pct ' + cls + '">' + (g.pct == null ? '–' : fmtPct(g.pct)) + '</b>' +
        '<span class="hm-sec-cnt"><span class="up">' + g.up + '</span>/<span class="down">' + g.down + '</span></span>' +
        '</button>';
    }).join('') : '<p class="state-msg is-empty">Chưa có dữ liệu.</p>';
  }

  // % thay đổi của mã trong kỳ. Mã HNX đang nghỉ để chuyển sàn (24–27/12/2026): kỳ 1 phiên chưa có giá để so (null), không lấy phiên 23/12.
  function changeOf(sym, per) {
    if (per.n === 1 && VST.exchanges && VST.exchanges.waiting(sym)) return null;
    return hm.change(state.rows[sym], per.n, todayKey());
  }

  // Màu: trần/sàn (chỉ kỳ 1 phiên), tăng/giảm theo mức, đứng giá.
  function tileState(sym) {
    const per = period();
    const ch = changeOf(sym, per);
    if (!ch) return { ch: null, cls: 'na' };
    let cls = hm.bucket(ch.pct, cfg.steps, per.scale);
    if (per.n === 1) {
      const r = state.rows[sym], base = uni.info[sym].exchange;
      const lim = pb.priceLimits(ch.base, VST.exchanges ? VST.exchanges.of(sym, base, (r.rt ? todayKey() : r.lastDay) * 86400) : base);
      const pc = pb.priceClass(ch.price, ch.base, lim.ceil, lim.floor);
      if (pc === 'ceil' || pc === 'floor') cls = pc;
    }
    return { ch: ch, cls: cls };
  }

  function paintTile(el, sym) {
    const st = tileState(sym);
    el.className = 'hm-tile hm-' + st.cls;
    const pct = el.querySelector('.hm-pct');
    if (pct) pct.textContent = st.ch ? fmtPct(st.ch.pct) : '–';
  }

  function renderSummary() {
    const per = period();
    let up = 0, down = 0, flat = 0, n = 0;
    Object.keys(state.tiles).forEach(function (sym) {
      const ch = changeOf(sym, per);
      if (!ch) return;
      n++;
      if (ch.pct >= 0.005) up++; else if (ch.pct <= -0.005) down++; else flat++;
    });
    const missing = scopeSymbols(state.scope).filter((s) => state.failed.has(s) || (state.rows[s] && !(state.rows[s].value > 0))).length;
    const last = Object.keys(state.tiles).reduce(function (t, sym) {
      const r = state.rows[sym];
      return Math.max(t, r.rt ? todayKey() : r.lastDay);
    }, 0);
    $('hm-summary').innerHTML = [
      esc(per.label),
      n + ' mã',
      '<span class="up">' + up + ' tăng</span> / <span class="down">' + down + ' giảm</span> / <span class="ref">' + flat + ' đứng</span>',
      last ? 'đến ' + fmtDay(last) : '',
      missing ? '<span title="Không có dữ liệu hoặc không giao dịch trong ' + cfg.valueDays + ' phiên gần nhất">' + missing + ' mã không giao dịch</span>' : '',
    ].filter(Boolean).join(' · ');
  }

  function renderLegend() {
    const per = period();
    const th = cfg.steps.map((s) => s * per.scale);
    const lv = cfg.steps.length + 1;
    const range = function (k) { // k = 1…lv
      const lo = k === 1 ? 0 : th[k - 2], hi = th[k - 1];
      return hi == null ? '≥ ' + fmtNum(lo) + '%' : fmtNum(lo) + '–' + fmtNum(hi) + '%';
    };
    let sw = '';
    for (let k = lv; k >= 1; k--) sw += '<i class="hm-d' + k + '" title="Giảm ' + range(k) + '"></i>';
    sw += '<i class="hm-z" title="Đứng giá"></i>';
    for (let k = 1; k <= lv; k++) sw += '<i class="hm-u' + k + '" title="Tăng ' + range(k) + '"></i>';
    $('hm-legend').innerHTML =
      '<span class="hm-scale">Giảm ' + sw + ' Tăng</span>' +
      (per.n === 1 ? '<span class="hm-scale"><i class="hm-ceil"></i> Trần <i class="hm-floor"></i> Sàn</span>' : '') +
      '<span class="dim">Diện tích ô = ' + (state.sizeBy === 'cap' && state.shares ? 'vốn hóa' : 'GTGD bình quân ' + cfg.valueDays + ' phiên') + ' · ' +
      (per.n === 1 ? 'so với giá tham chiếu' : 'so với ' + per.n + ' phiên trước') + ' · giá khớp realtime' +
      (canHover ? ' · nhấn vào ô để xem biểu đồ' : ' · chạm vào ô để xem chi tiết') + '</span>';
  }

  // ---------- Chú thích khi rê chuột / chạm ----------

  function showTip(tile, ev) {
    const sym = tile.dataset.sym;
    const row = state.rows[sym];
    const info = uni.info[sym];
    if (!row || !info) return;
    const per = period();
    const st = tileState(sym);
    const ch = st.ch;
    const cls = ch ? (st.cls === 'ceil' || st.cls === 'floor' ? st.cls : ch.pct > 0.005 ? 'up' : ch.pct < -0.005 ? 'down' : 'ref') : '';
    const tip = $('hm-tip');
    tip.innerHTML =
      '<div><b>' + sym + '</b>' + (VST.companyNames && VST.companyNames.get(sym) ? ' ' + esc(VST.companyNames.get(sym)) : '') +
        ' <span class="dim">· ' + EX_LABEL[info.exchange] + ' · ' + esc(info.industry) + '</span></div>' +
      (ch
        ? '<div>Giá <b class="' + cls + '">' + fmtNum(ch.price) + '</b> <b class="' + cls + '">' + fmtPct(ch.pct) + '</b></div>' +
          '<div class="dim">' + (per.n === 1 ? 'Tham chiếu ' : 'Giá ' + per.n + ' phiên trước ') + fmtNum(ch.base) + (row.rt ? ' · realtime' : '') + '</div>'
        : '<div class="dim">' + (VST.exchanges && VST.exchanges.waiting(sym) ? esc(VST.exchanges.note(sym)) : 'Chưa đủ dữ liệu cho kỳ ' + esc(per.label)) + '</div>') +
      '<div class="dim">GTGD TB' + cfg.valueDays + ': ' + fmtNum(row.value) + ' tỷ' +
        (capOf(sym) ? ' · Vốn hóa: ' + fmtNum(capOf(sym)) + ' tỷ' : '') + '</div>' +
      (canHover ? '' : '<a class="btn btn-sm hm-tip-open" href="' + chartUrl(sym) + '">Xem biểu đồ ' + sym + '</a>');
    tip.hidden = false;

    const wrap = tip.parentElement.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x, y;
    if (ev) {
      x = ev.clientX - wrap.left + 14;
      y = ev.clientY - wrap.top + 14;
      if (x + tw > wrap.width) x = ev.clientX - wrap.left - tw - 14;
      if (y + th > wrap.height) y = ev.clientY - wrap.top - th - 14;
    } else {
      const r = tile.getBoundingClientRect();
      x = r.left - wrap.left + r.width / 2 - tw / 2;
      y = r.bottom - wrap.top + 6;
      if (y + th > wrap.height) y = r.top - wrap.top - th - 6;
    }
    tip.style.left = Math.max(4, Math.min(x, wrap.width - tw - 4)) + 'px';
    tip.style.top = Math.max(4, Math.min(y, wrap.height - th - 4)) + 'px';
  }

  function hideTip() { $('hm-tip').hidden = true; }

  // ---------- Tiện ích ----------

  function todayKey() { return hm.dayKey(Date.now() / 1000); }
  function chartUrl(sym) { return 'dashboard.html?symbol=' + encodeURIComponent(sym); }
  function fmtNum(v) { return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtPct(v) { return ((v > 0 ? '+' : '') + fmtNum(v)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function fmtDay(k) {
    const d = new Date(k * 86400000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  // Trạng thái trên thanh khung: chỉ ghi khi chế độ "Từng mã" đang mở; quay lại chế độ này thì ghi lại trạng thái cuối.
  function setStatus(kind, text) {
    lastStatus = [kind, text];
    if (VST.hmTab && VST.hmTab.current() !== 'stock') return;
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  if (VST.hmTab) VST.hmTab.onChange(function (id) { if (id === 'stock' && lastStatus) setStatus(lastStatus[0], lastStatus[1]); });

  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  // Tô viền và hiện hộp thông tin ô của một mã (ô tìm mã). Mã ở ngành khác khi đang phóng to ngành → trở về mọi ngành.
  function findTile(q) {
    let sym = String(q || '').trim().toUpperCase();
    if (!sym) return;
    // Gõ tên công ty ("hoa phat") khi chữ gõ không phải mã đã biết → mã khớp (VST.companyNames), như các ô tìm mã khác.
    if (!uni.info[sym] && VST.companyNames) sym = VST.companyNames.find(String(q).trim(), uni.info) || sym;
    if (!state.tiles[sym] && state.sector && uni.info[sym]) setSector(null);
    const tile = state.tiles[sym];
    if (!tile) {
      hideTip();
      showNotice(uni.info[sym] ? 'Mã ' + sym + ' không có trên bản đồ (ngoài phạm vi đang chọn hoặc chưa có dữ liệu giao dịch).' : 'Không tìm thấy mã ' + sym + '.');
      return;
    }
    $('notice').hidden = true;
    Object.keys(state.tiles).forEach(function (k) { state.tiles[k].classList.remove('hm-found'); });
    void tile.offsetWidth;
    tile.classList.add('hm-found');
    tile.scrollIntoView({ block: 'nearest' });
    showTip(tile, null);
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  // Ẩn / hiện bảng Hiệu suất ngành; bản đồ tự vẽ lại theo kích thước mới qua ResizeObserver.
  function renderSecToggle() {
    const hidden = state.secHidden;
    $('hm-secs').classList.toggle('is-collapsed', hidden);
    $('hm-sectors').hidden = hidden;
    const b = $('hm-sec-toggle');
    b.textContent = hidden ? 'Hiện ▴' : 'Ẩn ▾';
    b.setAttribute('aria-expanded', String(!hidden));
    b.title = hidden ? 'Hiện bảng hiệu suất ngành' : 'Ẩn bảng hiệu suất ngành để bản đồ nhiệt rộng hơn';
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ scope: state.scope, period: state.period, sizeBy: state.sizeBy, secHidden: state.secHidden }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
