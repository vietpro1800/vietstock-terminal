// Bản đồ nhiệt chứng khoán Mỹ (us-heatmap.html): ô theo 11 ngành GICS (VST.usUniverse), diện tích = vốn hóa hoặc
// GTGD phiên gần nhất, màu = % thay đổi giá. Kỳ 1 phiên lấy từ bảng Nasdaq (một lần gọi cho mọi mã, làm mới 3 phút);
// kỳ dài hơn tải nến ngày từ Yahoo Finance qua VST.UsSource (một lần, khi chọn kỳ đó).
// Dùng chung thuật toán xếp ô và thang màu với bản đồ nhiệt Việt Nam (js/heatmap.js), giao diện hm-* trong style.css.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const A = VST.assets;
  const um = VST.usMarket;
  const hm = VST.heatmap;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.usheatmap.v1';
  const HEADER_H = 16;
  const HIST_TF = { label: 'Ngày', resolution: 'D', days: 400, quick: true }; // ~275 phiên: đủ cho kỳ 1 năm
  const REFRESH_MS = 180000; // bảng Nasdaq (máy chủ trung gian giữ 3 phút)
  const STEPS = [1, 2, 3, 5]; // ngưỡng % đổi mức màu (× scale của kỳ)
  const PERIODS = [
    { id: 'd1', label: '1 phiên', scale: 1 },
    { id: 'w1', label: '1 tuần', scale: 2 },
    { id: 'm1', label: '1 tháng', scale: 4 },
    { id: 'm3', label: '3 tháng', scale: 6 },
    { id: 'ytd', label: 'Từ đầu năm', scale: 8 },
    { id: 'y1', label: '1 năm', scale: 10 },
  ];
  const SCOPES = [
    { id: 'sp500', label: 'S&P 500' },
    { id: 'ndx', label: 'Nasdaq 100' },
    { id: 'all', label: 'Toàn bộ danh sách' },
  ];
  const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

  const src = new VST.UsSource();
  const list = A.usList().filter((a) => a.kind === 'stock');
  const info = {};
  list.forEach((a) => { info[a.symbol] = a; });
  const sectors = VST.usUniverse.sectors;

  const prefs = loadPrefs();
  const state = {
    scope: SCOPES.some((s) => s.id === prefs.scope) ? prefs.scope : 'sp500',
    period: PERIODS.some((p) => p.id === prefs.period) ? prefs.period : 'd1',
    sizeBy: prefs.sizeBy === 'value' ? 'value' : 'cap',
    secHidden: prefs.secHidden === true,
    quotes: {},        // { mã: { price, pct, mcap, value } } từ bảng Nasdaq
    quotesAt: 0,
    bars: {},          // { mã: nến ngày } cho kỳ dài
    failed: new Set(), // mã không tải được nến
    histToken: 0,
    histLoading: false,
    tiles: {},
    size: '',
    sector: null,
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'us-heatmap');
  buildControls();
  loadQuotes(true);
  setInterval(function () { if (!document.hidden) loadQuotes(false); }, REFRESH_MS);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - state.quotesAt > REFRESH_MS) loadQuotes(false);
  });

  // ---------- Điều khiển ----------

  function buildControls() {
    $('hm-scope').innerHTML = SCOPES.map(function (s) {
      return '<option value="' + s.id + '">' + esc(s.label) + ' (' + scopeSymbols(s.id).length + ' mã)</option>';
    }).join('');
    $('hm-scope').value = state.scope;
    $('hm-scope').addEventListener('change', function () {
      state.scope = this.value;
      state.sector = null;
      savePrefs();
      render();
      if (period().id !== 'd1') loadHist();
    });

    $('hm-period').innerHTML = PERIODS.map((p) => '<button type="button" data-v="' + p.id + '">' + esc(p.label) + '</button>').join('');
    $('hm-period').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.period) return;
      state.period = b.dataset.v;
      savePrefs();
      paintAll();
      if (state.period !== 'd1') loadHist();
    });

    $('hm-sizeby').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === state.sizeBy) return;
      state.sizeBy = b.dataset.v;
      savePrefs();
      renderSizeBy();
      render();
    });
    renderSizeBy();

    $('hm-reload').addEventListener('click', function () {
      state.failed.clear();
      if (period().id !== 'd1') scopeSymbols(state.scope).forEach((s) => { delete state.bars[s]; });
      loadQuotes(true);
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

  function period() { return PERIODS.find((p) => p.id === state.period) || PERIODS[0]; }

  function renderSizeBy() {
    $('hm-sizeby').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.v === state.sizeBy;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  function scopeSymbols(id) {
    if (id === 'sp500') return list.filter((a) => a.sp500).map((a) => a.symbol);
    if (id === 'ndx') return list.filter((a) => a.ndx).map((a) => a.symbol);
    return list.map((a) => a.symbol);
  }

  // Diện tích ô: vốn hóa (USD) hoặc GTGD phiên gần nhất (giá × khối lượng, USD).
  function sizeOf(sym) {
    const q = state.quotes[sym];
    if (!q) return 0;
    return (state.sizeBy === 'cap' ? q.mcap : q.value) || (state.noSize ? 1 : 0); // không mã nào có số → ô bằng nhau
  }

  // % thay đổi theo kỳ đang chọn: 1 phiên từ bảng Nasdaq, kỳ dài từ nến ngày (giá hiện tại lấy từ bảng Nasdaq).
  function changeOf(sym) {
    const q = state.quotes[sym];
    const per = period();
    if (per.id === 'd1') return q && q.pct != null && isFinite(q.pct) ? { price: q.price, pct: q.pct } : null;
    const bars = state.bars[sym];
    if (!bars) return null;
    const last = bars[bars.length - 1];
    // Bảng Nasdaq có giá mới hơn nến cuối (đang trong phiên): coi nến cuối là phiên trước.
    const series = q && q.price > 0 && last && sameDayNy(last.time) === false ? bars.concat([{ time: last.time + 86400, close: q.price }]) : bars;
    const price = q && q.price > 0 ? q.price : last.close;
    const pct = um.periodChange(series, per.id, price);
    return pct == null || !isFinite(pct) ? null : { price: price, pct: pct };
  }

  // Nến cuối có phải phiên hôm nay (giờ New York) không; null khi không xác định.
  function sameDayNy(t) {
    const s = um.session(Date.now());
    if (!s || !s.nyDate) return null;
    if (s.state === 'closed' || s.state === 'pre') return true; // ngoài phiên: bảng Nasdaq là giá đóng cửa phiên trước
    return new Date(t * 1000).toISOString().slice(0, 10) === s.nyDate;
  }

  // ---------- Dữ liệu ----------

  async function loadQuotes(first) {
    $('hm-reload').disabled = true;
    if (first && !Object.keys(state.quotes).length) { $('hm-loading').hidden = false; progressText('Đang tải bảng giá Mỹ…', 0); }
    setStatus('loading', 'Đang tải…');
    try {
      const res = await src.screener();
      const q = {};
      (res.rows || []).forEach(function (r) {
        if (!r.symbol || !info[r.symbol] || !(r.price > 0)) return;
        q[r.symbol] = {
          price: r.price,
          pct: typeof r.pct === 'number' ? r.pct : null,
          mcap: r.mcap > 0 ? r.mcap : 0,
          value: r.vol > 0 ? r.vol * r.price : 0,
        };
      });
      if (!Object.keys(q).length) throw dataError('Bảng giá Nasdaq chưa trả về mã nào.');
      state.quotes = q;
      state.partial = !!res.partial;
      // Bảng Nasdaq thường chỉ lỗi trong chốc lát: thử lại sớm hơn nhịp thường để có vốn hóa.
      clearTimeout(state.retryTimer);
      if (res.partial) state.retryTimer = setTimeout(function () { if (!document.hidden) loadQuotes(false); }, 50000);
      state.quotesAt = (res.at ? res.at * (res.at < 1e12 ? 1000 : 1) : Date.now());
      $('notice').hidden = true;
      setStatus('ok', 'Cập nhật ' + timeText(state.quotesAt) + ' (giờ VN)' + (res.partial ? ' · giá Yahoo' : '') + ' · trễ ~15 phút');
    } catch (err) {
      if (!Object.keys(state.quotes).length) showNotice('Chưa tải được bảng giá Mỹ. ' + messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
    } finally {
      $('hm-loading').hidden = true;
      $('hm-reload').disabled = false;
    }
    render();
    if (period().id !== 'd1') loadHist();
  }

  // Nến ngày cho các mã trong phạm vi chưa có (kỳ dài). Mã đã tải giữ trong trang tới khi bấm Tải lại.
  async function loadHist() {
    const need = scopeSymbols(state.scope).filter((s) => !state.bars[s] && !state.failed.has(s));
    if (!need.length) { paintAll(); return; }
    const token = ++state.histToken;
    state.histLoading = true;
    $('hm-loading').hidden = false;
    progressText('Đang tải nến ngày 0/' + need.length + ' mã…', 0);
    try {
      const res = await src.getHistoryBatch(need, HIST_TF, function (done, total) {
        if (token === state.histToken) progressText('Đang tải nến ngày ' + done + '/' + total + ' mã…', total ? done / total : 0);
      });
      if (token !== state.histToken) return;
      let firstError = null;
      need.forEach(function (sym) {
        const r = res[sym] || {};
        const bars = r.bars ? r.bars.filter((b) => b.close > 0) : [];
        if (bars.length < 2) { state.failed.add(sym); if (r.error && !firstError) firstError = r.error; return; }
        state.bars[sym] = bars.map((b) => ({ time: b.time, close: b.close }));
      });
      if (!scopeSymbols(state.scope).some((s) => state.bars[s])) showNotice('Không tải được nến ngày các mã. ' + messageOf(firstError));
    } catch (err) {
      if (token !== state.histToken) return;
      showNotice(messageOf(err));
    } finally {
      if (token === state.histToken) { state.histLoading = false; $('hm-loading').hidden = true; }
    }
    paintAll();
  }

  function progressText(text, frac) {
    $('hm-progress-text').textContent = text;
    $('hm-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
  }

  // ---------- Vẽ ----------

  function sizeKey() { return $('hm-map').clientWidth + 'x' + $('hm-map').clientHeight; }

  function render() {
    const map = $('hm-map');
    const W = map.clientWidth, H = map.clientHeight;
    state.size = sizeKey();
    const qs = Object.keys(state.quotes);
    state.noSize = qs.length > 0 && !qs.some((s) => (state.sizeBy === 'cap' ? state.quotes[s].mcap : state.quotes[s].value) > 0);
    state.noCap = state.noSize || state.sizeBy !== 'cap' ? 0 : scopeSymbols(state.scope).filter((s) => state.quotes[s] && !(state.quotes[s].mcap > 0)).length;
    const bySector = {};
    const groups = sectors.map(function (s) {
      const g = { id: s.id, name: s.name, items: [] };
      bySector[s.name] = g;
      return g;
    });
    scopeSymbols(state.scope).forEach(function (sym) {
      const v = sizeOf(sym);
      const g = bySector[info[sym].sectorName];
      if (v > 0 && g) g.items.push({ id: sym, value: v });
    });
    const shown = state.sector && bySector[state.sector] && bySector[state.sector].items.length ? [bySector[state.sector]] : groups;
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
      const label = A.display(sym);
      const fs = Math.max(9, Math.min(26, t.w / (label.length * 0.72 + 1.2), t.h / 2.6));
      let inner = '';
      if (t.w >= 24 && t.h >= 14) {
        inner = '<b class="hm-sym" style="font-size:' + fs.toFixed(1) + 'px">' + esc(label) + '</b>';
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

  function setSector(name) {
    state.sector = name || null;
    hideTip();
    render();
  }

  // Xếp hạng ngành: % trung bình có trọng số theo diện tích ô, số mã tăng / giảm.
  function renderSectors() {
    const per = period();
    const items = [];
    scopeSymbols(state.scope).forEach(function (sym) {
      const size = sizeOf(sym);
      if (!(size > 0)) return;
      const ch = changeOf(sym);
      items.push({ sector: info[sym].sectorName, pct: ch ? ch.pct : null, size: size });
    });
    const rows = hm.sectorStats(items);
    const max = rows.reduce((m, g) => (g.pct == null ? m : Math.max(m, Math.abs(g.pct))), 0) || 1;
    $('hm-sector-clear').hidden = !state.sector;
    $('hm-sec-sub').textContent = per.label + (state.noSize ? ' · trung bình cộng các mã' : ' · trung bình theo ' + (state.sizeBy === 'cap' ? 'vốn hóa' : 'GTGD'));
    $('hm-sectors').innerHTML = rows.length ? rows.map(function (g) {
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

  function tileState(sym) {
    const ch = changeOf(sym);
    if (!ch) return { ch: null, cls: 'na' };
    return { ch: ch, cls: hm.bucket(ch.pct, STEPS, period().scale) };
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
      const ch = changeOf(sym);
      if (!ch) return;
      n++;
      if (ch.pct >= 0.005) up++; else if (ch.pct <= -0.005) down++; else flat++;
    });
    const scope = scopeSymbols(state.scope);
    const missing = scope.filter((s) => !(sizeOf(s) > 0)).length;
    const waiting = per.id !== 'd1' && state.histLoading;
    $('hm-summary').innerHTML = [
      esc(per.label),
      n + ' mã',
      '<span class="up">' + up + ' tăng</span> / <span class="down">' + down + ' giảm</span> / <span class="ref">' + flat + ' đứng</span>',
      waiting ? 'đang tải nến ngày…' : '',
      missing ? '<span title="Bảng giá Nasdaq không có mã này hoặc thiếu ' + (state.sizeBy === 'cap' ? 'vốn hóa' : 'khối lượng') + '">' + missing + ' mã thiếu dữ liệu</span>' : '',
    ].filter(Boolean).join(' · ');
  }

  function renderLegend() {
    const per = period();
    const th = STEPS.map((s) => s * per.scale);
    const lv = STEPS.length + 1;
    const range = function (k) {
      const lo = k === 1 ? 0 : th[k - 2], hi = th[k - 1];
      return hi == null ? '≥ ' + fmtNum(lo) + '%' : fmtNum(lo) + '–' + fmtNum(hi) + '%';
    };
    let sw = '';
    for (let k = lv; k >= 1; k--) sw += '<i class="hm-d' + k + '" title="Giảm ' + range(k) + '"></i>';
    sw += '<i class="hm-z" title="Đứng giá"></i>';
    for (let k = 1; k <= lv; k++) sw += '<i class="hm-u' + k + '" title="Tăng ' + range(k) + '"></i>';
    $('hm-legend').innerHTML =
      '<span class="hm-scale">Giảm ' + sw + ' Tăng</span>' +
      '<span class="dim">' + (state.noSize ? 'Các ô bằng nhau vì chưa có ' + (state.sizeBy === 'cap' ? 'vốn hóa' : 'khối lượng của phiên này') : 'Diện tích ô = ' + (state.sizeBy === 'cap' ? 'vốn hóa' : 'GTGD phiên gần nhất')) + ' · ' +
      (per.id === 'd1' ? 'so với giá đóng cửa phiên trước' : per.id === 'ytd' ? 'so với giá đóng cửa cuối năm trước' : 'so với ' + per.label + ' trước') +
      (state.partial ? ' · giá Yahoo trễ ~15 phút, vốn hóa = giá × số cổ phiếu trong hồ sơ SEC' : ' · giá Nasdaq trễ ~15 phút') +
      (state.noCap ? ' · ' + state.noCap + ' mã chưa có số cổ phiếu nên không vẽ' : '') +
      (canHover ? ' · nhấn vào ô để xem biểu đồ' : ' · chạm vào ô để xem chi tiết') + '</span>';
  }

  // ---------- Chú thích khi rê chuột / chạm ----------

  function showTip(tile, ev) {
    const sym = tile.dataset.sym;
    const a = info[sym];
    const q = state.quotes[sym];
    if (!a || !q) return;
    const per = period();
    const ch = changeOf(sym);
    const cls = ch ? (ch.pct > 0.005 ? 'up' : ch.pct < -0.005 ? 'down' : 'ref') : '';
    const tip = $('hm-tip');
    tip.innerHTML =
      '<div><b>' + esc(A.display(sym)) + '</b> <span class="dim">· ' + esc(a.name) + '</span></div>' +
      '<div class="dim">' + esc(a.sectorName || '') + '</div>' +
      (ch
        ? '<div>Giá <b class="' + cls + '">' + fmtNum(ch.price) + ' USD</b> <b class="' + cls + '">' + fmtPct(ch.pct) + '</b> <span class="dim">(' + esc(per.label) + ')</span></div>'
        : '<div class="dim">Chưa đủ dữ liệu cho kỳ ' + esc(per.label) + '</div>') +
      '<div class="dim">' + (q.mcap ? 'Vốn hóa ' + fmtBig(q.mcap) : '') + (q.value ? (q.mcap ? ' · ' : '') + 'GTGD ' + fmtBig(q.value) : '') + '</div>' +
      (canHover ? '' : '<div class="hm-tip-acts"><a class="btn btn-sm hm-tip-open" href="' + chartUrl(sym) + '">Biểu đồ</a> ' +
        '<a class="btn btn-sm hm-tip-open" href="us.html?symbol=' + encodeURIComponent(sym) + '">Tổng quan mã</a></div>');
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

  // Tìm theo mã thật (BRK.B, CAT) hoặc tên công ty.
  function findTile(q) {
    const raw = String(q || '').trim();
    if (!raw) return;
    const up = raw.toUpperCase();
    let sym = A.usFromTicker(up) || (info[up] ? up : null);
    if (!sym) {
      const low = raw.toLowerCase();
      const hit = list.find((a) => a.name.toLowerCase().indexOf(low) === 0) || list.find((a) => a.name.toLowerCase().indexOf(low) >= 0);
      sym = hit ? hit.symbol : null;
    }
    if (sym && !state.tiles[sym] && state.sector && info[sym]) setSector(null);
    const tile = sym && state.tiles[sym];
    if (!tile) {
      hideTip();
      showNotice(sym && info[sym] ? 'Mã ' + A.display(sym) + ' không có trên bản đồ (ngoài phạm vi đang chọn hoặc thiếu dữ liệu).' : 'Không tìm thấy cổ phiếu "' + raw + '" trong danh sách.');
      return;
    }
    $('notice').hidden = true;
    Object.keys(state.tiles).forEach(function (k) { state.tiles[k].classList.remove('hm-found'); });
    void tile.offsetWidth;
    tile.classList.add('hm-found');
    tile.scrollIntoView({ block: 'nearest' });
    showTip(tile, null);
  }

  // ---------- Tiện ích ----------

  function chartUrl(sym) { return 'dashboard.html?symbol=' + encodeURIComponent(sym); }
  function fmtNum(v) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtPct(v) { return ((v > 0 ? '+' : '') + fmtNum(v)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function fmtBig(v) {
    if (v >= 1e12) return fmtNum(v / 1e12) + ' nghìn tỷ USD';
    if (v >= 1e9) return fmtNum(v / 1e9) + ' tỷ USD';
    return fmtNum(v / 1e6) + ' triệu USD';
  }
  function timeText(ms) {
    return new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  }
  function dataError(msg) { const e = new Error(msg); e.name = 'DataError'; return e; }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Máy chủ dữ liệu không phản hồi, vui lòng thử lại sau ít phút.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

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
