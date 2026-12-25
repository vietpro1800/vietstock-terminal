// Trang RRG: sức mạnh tương đối của các ngành và các mã trong từng ngành so với VN-Index.
// Danh sách ngành & mã: toàn bộ HOSE/HNX/UPCoM (VST.universe, js/universe.js).
// Trang chứng khoán Mỹ (us-rrg.html, <html data-market="us">): 11 ngành GICS so với S&P 500; màn hình các ngành dùng
// ETF ngành SPDR (XLK, XLF…) làm chỉ số ngành, xem một ngành thì là các cổ phiếu trong VST.usUniverse; dữ liệu VST.UsSource.
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const US = document.documentElement.dataset.market === 'us';
  const cfg = US ? Object.assign({}, VST.config.rrg, VST.config.rrg.us) : VST.config.rrg;
  const A = VST.assets;
  const sectors = US ? usSectors() : VST.universe.sectors;
  const BENCH_NAME = US ? 'S&P 500' : 'VN-Index';
  const VALUE_UNIT = US ? ' tr USD' : ' tỷ';
  const rrg = VST.rrg;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.rrg.v1';
  const Q_ORDER = { leading: 0, improving: 1, weakening: 2, lagging: 3 };
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = US ? new VST.UsSource() : new VST.VndirectSource({ batchSize: cfg.batchSize });
  const LOAD_TF = { label: 'Ngày', resolution: 'D', days: cfg.days, quick: true };

  const prefs = loadPrefs();
  const state = {
    tf: cfg.timeframes[prefs.tf] ? prefs.tf : 'D',
    tail: cfg.tails.indexOf(prefs.tail) >= 0 ? prefs.tail : cfg.defaultTail,
    bench: prefs.bench === 'sector' ? 'sector' : 'index',
    liq: cfg.liquidity.indexOf(prefs.liq) >= 0 ? prefs.liq : cfg.defaultLiquidity, // GTGD TB20 tối thiểu (tỷ đồng; trang Mỹ: triệu USD)
    sector: null,       // null = xem tất cả ngành
    hidden: {},         // { [khóa màn hình]: Set id bị ẩn }
    benchBars: null,
    bars: {},           // { [mã]: [{time, close}] } — chỉ giữ giá đóng cửa cho nhẹ bộ nhớ (~1500 mã)
    value: {},          // { [mã]: GTGD trung bình 20 phiên, tỷ đồng }
    loadToken: 0,
    items: [],
    back: 0,            // xem lùi bao nhiêu kỳ (0 = mới nhất)
    maxBack: 0,
    playTimer: null,
  };

  const chart = new VST.RrgChart($('rrg-chart'), { onSelect: onSelect, fmtTip: fmtTip });

  VST.auth.mountUserBar($('user-bar'), ctx.profile, US ? 'us-rrg' : 'rrg');
  buildControls();
  readHash();
  window.addEventListener('hashchange', function () { readHash(); render(); });
  load();

  // ---------- Điều khiển ----------

  function buildControls() {
    renderViewOptions();
    if (!US && VST.journalHolds) VST.journalHolds.onChange(function () {
      renderViewOptions();
      if (location.hash.slice(1) === 'held') { readHash(); render(); }
    });
    $('rrg-view').addEventListener('change', function () { go(this.value || null); });
    $('rrg-back').addEventListener('click', function () { go(null); });

    $('rrg-tf').innerHTML = Object.keys(cfg.timeframes).map((k) =>
      '<button type="button" data-v="' + k + '">' + cfg.timeframes[k].label + '</button>').join('');
    $('rrg-tail').innerHTML = cfg.tails.map((n) => '<button type="button" data-v="' + n + '">' + n + '</button>').join('');
    segHandler('rrg-tf', function (v) { state.tf = v; state.back = 0; });
    segHandler('rrg-tail', function (v) { state.tail = Number(v); });
    $('rrg-liq').innerHTML = cfg.liquidity.map((n) =>
      '<button type="button" data-v="' + n + '">' + (n ? '≥' + n + VALUE_UNIT : 'Tất cả') + '</button>').join('');
    segHandler('rrg-liq', function (v) { state.liq = Number(v); });
    $('rrg-bench').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-bench]');
      if (!b) return;
      state.bench = b.dataset.bench;
      savePrefs();
      render();
    });

    $('rrg-reload').addEventListener('click', load);
    $('rrg-date').addEventListener('input', function () { stopPlay(); setBack(state.maxBack - Number(this.value)); });
    // Thả thanh trượt → khung nhìn vừa đủ các đuôi của ngày đang xem (lúc kéo / chạy giữ trục cố định cho dễ theo dõi).
    $('rrg-date').addEventListener('change', function () { renderChart(false); });
    $('rrg-newonly').addEventListener('change', function () { state.newOnly = this.checked; renderList(); renderChart(true); });
    $('rrg-play').addEventListener('click', function () { if (state.playTimer) stopPlay(); else startPlay(); });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });

    $('rrg-export').addEventListener('click', exportCsv);
    $('rrg-list').addEventListener('change', function (e) {
      const cb = e.target.closest('input[data-toggle]');
      if (!cb) return;
      const set = hiddenSet();
      if (cb.checked) set.delete(cb.dataset.toggle); else set.add(cb.dataset.toggle);
      renderChart(true);
    });
    $('rrg-list').addEventListener('click', function (e) {
      if (e.target.closest('input, a, label')) return;
      const tr = e.target.closest('tr[data-id]');
      if (tr) onSelect(tr.dataset.id);
    });
  }

  function segHandler(id, apply) {
    $(id).addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      apply(b.dataset.v);
      savePrefs();
      render();
    });
  }

  function markSeg(id, value) {
    $(id).querySelectorAll('button').forEach(function (b) {
      const on = (b.dataset.v || b.dataset.bench) === String(value);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  // Điều hướng bằng #mã-ngành để nút Quay lại của trình duyệt/điện thoại hoạt động.
  function go(sectorId) {
    if (sectorId) {
      // Đổi hash sẽ phát sự kiện hashchange → readHash() + render().
      if (location.hash !== '#' + sectorId) { location.hash = sectorId; return; }
    } else if (location.hash) {
      history.pushState(null, '', location.pathname + location.search);
    }
    readHash();
    render();
  }

  function renderViewOptions() {
    const wg = watchGroup(), hg = heldGroup();
    $('rrg-view').innerHTML = '<option value="">Tất cả ngành</option>' +
      (wg ? '<option value="watch">★ Danh mục theo dõi (' + wg.symbols.length + ' mã)</option>' : '') +
      (hg ? '<option value="held">● Mã đang nắm (' + hg.symbols.length + ' mã)</option>' : '') + sectors.map((s) =>
      '<option value="' + s.id + '">' + esc(s.name) + ' (' + s.symbols.length + ' mã)</option>').join('');
    $('rrg-view').value = state.sector ? state.sector.id : '';
  }

  function readHash() {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* địa chỉ có ký tự % sai */ }
    state.sector = (id === 'watch' ? watchGroup() : id === 'held' ? heldGroup() : null) || sectors.find((s) => s.id === id) || null;
    chart.setPinned(null);
  }

  // Danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật; js/watch-store.js): cổ phiếu 3 sàn trong danh mục, xem như một nhóm.
  // Chỉ trang VN; danh mục chưa có cổ phiếu nào thì không có nhóm này.
  function watchGroup() {
    if (US || !VST.watchStore) return null;
    const info = VST.universe.info;
    const syms = VST.watchStore.list().filter((s) => info[s]);
    return syms.length ? { id: 'watch', name: 'Danh mục theo dõi', symbols: syms, watch: true } : null;
  }

  // Mã đang nắm theo Nhật ký lệnh của máy này (js/journal-holds.js), xem như một nhóm. Chỉ trang VN.
  function heldGroup() {
    if (US || !VST.journalHolds) return null;
    const info = VST.universe.info, m = VST.journalHolds.get();
    const syms = m ? Object.keys(m).filter((s) => info[s]) : [];
    return syms.length ? { id: 'held', name: 'Mã đang nắm', symbols: syms, watch: true } : null;
  }

  function onSelect(id) {
    if (!state.sector) { go(id); return; }
    chart.setPinned(chart.pinned === id ? null : id);
    markPinnedRow();
  }

  // Bảng xếp hạng đang hiện ra CSV (BOM UTF-8 để Excel đọc đúng tiếng Việt), theo ngày đang xem trên thanh thời gian.
  function exportCsv() {
    const rows = (state.lastList || []).filter((it) => it.summary);
    if (!rows.length) { showNotice('Chưa có dữ liệu để xuất.'); return; }
    const cell = (v) => { const t = v == null ? '' : String(v); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const r2 = (v) => (v == null || !isFinite(v) ? '' : Math.round(v * 100) / 100);
    const day = $('rrg-date-text').textContent.replace(/\s*\(.*\)$/, '');
    const lines = [[state.sector ? 'Mã' : 'Ngành', 'Vùng', 'RS-Ratio', 'RS-Momentum', '% giá', 'Ngày']].concat(rows.map((it) =>
      [it.name, rrg.QUADRANTS[it.summary.quadrant], r2(it.summary.ratio), r2(it.summary.momentum), r2(it.summary.change * 100), day]));
    const blob = new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'rrg_' + (state.sector ? 'nganh' : 'cac-nganh') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // Mã/ngành đang ẩn trên biểu đồ. Lần đầu xem một ngành: chỉ bật sẵn cfg.maxShown mã thanh khoản cao nhất
  // (state.items đã xếp theo GTGD giảm dần) để biểu đồ không rối.
  function hiddenSet() {
    const key = state.sector ? state.sector.id + ':' + state.liq : '_all';
    if (!state.hidden[key]) {
      state.hidden[key] = new Set(state.sector ? state.items.slice(cfg.maxShown).map((it) => it.id) : []);
    }
    return state.hidden[key];
  }

  // ---------- Dữ liệu ----------

  async function load() {
    const token = ++state.loadToken;
    const symbols = US ? usSymbols() : VST.universe.all;
    $('rrg-reload').disabled = true;
    progress(0, symbols.length);
    $('rrg-loading').hidden = false;
    try {
      // Trang Mỹ: 11 ETF ngành đủ để vẽ màn hình "Tất cả ngành" → hiện ngay, hơn 500 cổ phiếu tải tiếp phía sau.
      const etfs = US ? sectors.map((s) => s.etf).filter(Boolean) : [];
      const [benchBars, first] = await Promise.all([source.getHistory(cfg.benchmark, LOAD_TF),
        etfs.length ? source.getHistoryBatch(etfs, LOAD_TF, null, 6) : null]);
      if (token !== state.loadToken) return;
      if (first && !state.benchBars) {
        etfs.forEach(function (sym) { const b = first[sym] && first[sym].bars; if (b) state.bars[sym] = b.map((x) => ({ time: x.time, close: x.close })); });
        if (Object.keys(state.bars).length) {
          state.benchBars = benchBars;
          state.partial = true;
          state.hidden = {};
          render();
        }
      }
      const res = await source.getHistoryBatch(symbols, LOAD_TF, function (done, total) {
        if (token === state.loadToken) progress(done, total);
      }, cfg.batchSize);
      if (token !== state.loadToken) return;
      state.benchBars = benchBars;
      state.bars = {};
      state.value = {};
      state.hidden = {};
      state.partial = false;
      const failed = [];
      symbols.forEach(function (sym) {
        const bars = res[sym] && res[sym].bars;
        if (!bars || !bars.length) { failed.push(sym); return; }
        let value = 0;
        const end = bars.length - (bars[bars.length - 1].est ? 1 : 0); // nến nối từ giá nhanh không có khối lượng
        const k = Math.min(20, end);
        for (let i = end - k; i < end; i++) value += bars[i].close * bars[i].volume;
        state.value[sym] = value / k / 1e6;
        state.bars[sym] = bars.map((b) => ({ time: b.time, close: b.close }));
      });
      if (failed.length === symbols.length) {
        showNotice('Không tải được dữ liệu các mã. ' + messageOf(res[symbols[0]] && res[symbols[0]].error));
      } else if (failed.length) {
        showNotice('Không tải được ' + failed.length + ' mã (đã bỏ qua): ' +
          failed.slice(0, 40).map(label).join(', ') + (failed.length > 40 ? ', …' : '.'));
      } else {
        $('notice').hidden = true;
      }
      render();
    } catch (err) {
      if (token !== state.loadToken) return;
      showNotice('Không tải được ' + BENCH_NAME + ' nên chưa tính được RRG. ' + messageOf(err));
      $('rrg-summary').textContent = 'Chưa có dữ liệu.';
      if (!state.benchBars) VST.ui.boxesFailed(['rrg-list'], 'Chưa tải được dữ liệu. Bấm "Tải lại" để thử lại.');
    } finally {
      if (token === state.loadToken) {
        $('rrg-loading').hidden = true;
        $('rrg-reload').disabled = false;
      }
    }
  }

  // Đã vẽ được các ngành bằng ETF thì không che biểu đồ nữa, tiến độ ghi ở dòng tóm tắt; xem một ngành thì vẫn chờ.
  function placeLoading() {
    if (state.partial) $('rrg-loading').hidden = !state.sector;
  }

  function progress(done, total) {
    state.progress = done + '/' + total;
    if (state.partial) {
      const el = $('rrg-more');
      if (el) el.textContent = moreText();
    }
    $('rrg-progress-text').textContent = 'Đang tải dữ liệu ' + done + '/' + total + ' mã…';
    $('rrg-progress-bar').style.width = (total ? (100 * done) / total : 0) + '%';
  }

  function moreText() { return 'đang tải thêm cổ phiếu từng ngành ' + (state.progress || '') + '…'; }

  // ---------- Tính toán ----------

  function computeItems() {
    const params = cfg.timeframes[state.tf];
    const benchC = rrg.toCloses(state.benchBars, state.tf);
    // Giữ toàn bộ chuỗi điểm (full) để thanh trượt ngày chỉ cần cắt lại, không tính lại chỉ số ngành.
    const run = function (series, bench) {
      const full = rrg.compute(series, bench, params);
      return { full: full, summary: rrg.summarize(full, state.tail, state.back) };
    };
    // Thành viên ngành đủ thanh khoản, xếp theo GTGD giảm dần.
    const members = (s) => s.symbols.filter((sym) => state.bars[sym] && state.value[sym] >= state.liq)
      .sort((a, b) => state.value[b] - state.value[a]);

    if (!state.sector) {
      return sectors.map(function (s) {
        const ok = members(s);
        const base = { id: s.id, name: s.name, count: ok.length, total: s.symbols.length };
        // Trang Mỹ: ETF ngành (vốn hóa, như RRG gốc) nếu tải được; không thì chỉ số đồng tỷ trọng các mã.
        if (s.etf && state.bars[s.etf]) return Object.assign(base, { etf: s.etf }, run(rrg.toCloses(state.bars[s.etf], state.tf), benchC));
        if (!ok.length) return Object.assign(base, { summary: null, full: [] });
        const idx = rrg.sectorIndex(ok.map((sym) => state.bars[sym]), state.benchBars);
        return Object.assign(base, run(rrg.toCloses(idx, state.tf), benchC));
      });
    }

    const s = state.sector;
    const ok = members(s);
    let bench = benchC;
    if (state.bench === 'sector' && ok.length) {
      bench = rrg.toCloses(rrg.sectorIndex(ok.map((sym) => state.bars[sym]), state.benchBars), state.tf);
    }
    return ok.map(function (sym) {
      return Object.assign({ id: sym, name: label(sym), value: state.value[sym] }, run(rrg.toCloses(state.bars[sym], state.tf), bench));
    });
  }

  // ---------- Hiển thị ----------

  function render() {
    const s = state.sector;
    markSeg('rrg-tf', state.tf);
    markSeg('rrg-tail', state.tail);
    markSeg('rrg-bench', state.bench);
    markSeg('rrg-liq', state.liq);
    $('rrg-view').value = s ? s.id : '';
    $('rrg-back').hidden = !s;
    $('rrg-bench-field').hidden = !s;
    $('rrg-title').textContent = s ? (s.watch ? s.name : 'Ngành ' + s.name) : 'Sức mạnh tương đối các ngành';
    $('rrg-list-title').textContent = s ? (s.watch ? 'Các mã trong danh mục' : 'Các mã trong ngành') : 'Bảng xếp hạng ngành';
    const sb = $('rrg-bench').querySelector('[data-bench="sector"]');
    if (sb) sb.textContent = s && s.watch ? 'Trung bình danh mục' : 'Chỉ số ngành';
    $('rrg-col-name').textContent = s ? 'Mã' : 'Ngành';
    $('rrg-col-change').textContent = '% ' + state.tail + ' kỳ';
    document.title = (s ? s.name + ' · ' : '') + (US ? 'RRG Mỹ' : 'RRG ngành') + ' · ThảoChi Stock';
    if (!state.benchBars) return;
    placeLoading();

    stopPlay();
    state.items = computeItems();
    // Lùi tối đa: chuỗi dài nhất trừ 1 điểm, không quá cfg.maxBack kỳ.
    const longest = state.items.reduce((m, it) => Math.max(m, it.full ? it.full.length : 0), 0);
    state.maxBack = Math.max(0, Math.min(cfg.maxBack || 120, longest - 1));
    if (state.back > state.maxBack) { state.back = state.maxBack; state.items.forEach(resum); }
    renderSummary();
    renderList();
    renderChart(false);
    renderDate();
  }

  // ---------- Xem lùi theo ngày ----------

  function resum(it) { it.summary = it.full && it.full.length ? rrg.summarize(it.full, state.tail, state.back) : null; }

  function setBack(n) {
    state.back = Math.max(0, Math.min(state.maxBack, n));
    state.items.forEach(resum);
    renderSummary();
    renderList();
    renderChart(true);
    renderDate();
  }

  function renderDate() {
    const r = $('rrg-date');
    r.max = String(state.maxBack);
    r.value = String(state.maxBack - state.back);
    r.disabled = !state.maxBack;
    const last = state.items.reduce((t, it) => Math.max(t, it.summary ? it.summary.time : 0), 0);
    $('rrg-date-text').textContent = last ? fmtDate(last) + (state.back ? ' (lùi ' + state.back + ' kỳ)' : ' (mới nhất)') : '—';
    $('rrg-play').textContent = state.playTimer ? '⏸' : '▶';
    $('rrg-play').setAttribute('aria-label', state.playTimer ? 'Dừng' : 'Chạy lại theo thời gian');
    $('rrg-play').disabled = !state.maxBack;
  }

  // Chạy: đang ở mới nhất thì quay về mốc xa nhất của thanh trượt rồi tiến dần tới hiện tại.
  function startPlay() {
    if (!state.maxBack) return;
    if (state.back === 0) setBack(Math.min(state.maxBack, cfg.playFrom || 40));
    state.playTimer = setInterval(function () {
      if (state.back <= 0) { stopPlay(); return; }
      setBack(state.back - 1);
    }, cfg.playMs || 600);
    renderDate();
  }

  function stopPlay() {
    if (!state.playTimer) return;
    clearInterval(state.playTimer);
    state.playTimer = null;
    renderChart(false);
    renderDate();
  }

  function renderSummary() {
    const s = state.sector;
    const valid = state.items.filter((it) => it.summary);
    const count = { leading: 0, weakening: 0, lagging: 0, improving: 0 };
    valid.forEach((it) => { count[it.summary.quadrant]++; });
    const last = valid.reduce((t, it) => Math.max(t, it.summary.time), 0);
    const benchName = s && state.bench === 'sector' ? 'chỉ số ngành' : BENCH_NAME;
    $('rrg-summary').innerHTML = [
      'Khung ' + cfg.timeframes[state.tf].label.toLowerCase(),
      valid.length + (s ? ' mã' : ' ngành'),
      'đuôi ' + state.tail + ' kỳ',
      'so với ' + benchName,
      '<span class="q-leading">Dẫn dắt ' + count.leading + '</span>',
      '<span class="q-weakening">Suy yếu ' + count.weakening + '</span>',
      '<span class="q-lagging">Tụt hậu ' + count.lagging + '</span>',
      '<span class="q-improving">Cải thiện ' + count.improving + '</span>',
      last ? (state.back ? 'đang xem ngày ' : 'dữ liệu đến ') + fmtDate(last) : '',
      movesText(valid),
      state.partial ? '<span class="dim" id="rrg-more">' + moreText() + '</span>' : '',
    ].filter(Boolean).join(' · ');
  }

  // Dòng "Mới vào Dẫn dắt: …, Mới vào Cải thiện: …" (tối đa 5 tên mỗi vùng).
  function movesText(valid) {
    return ['leading', 'improving'].map(function (q) {
      const xs = valid.filter((it) => it.summary.quadrant === q && moved(it.summary));
      if (!xs.length) return '';
      return '<span class="q-' + q + '">Mới vào ' + rrg.QUADRANTS[q] + ':</span> ' + xs.slice(0, 5).map((it) => esc(it.name)).join(', ') +
        (xs.length > 5 ? ' +' + (xs.length - 5) : '');
    }).filter(Boolean).join(' · ');
  }

  function renderChart(keepView) {
    const hidden = hiddenSet();
    const visible = state.items.filter((it) => it.summary && !hidden.has(it.id) && (!state.newOnly || moved(it.summary))).map((it) => ({
      id: it.id, name: it.name, points: it.summary.points, quadrant: it.summary.quadrant, item: it,
    }));
    chart.setData(visible, keepView);
  }

  function renderList() {
    const s = state.sector;
    const hidden = hiddenSet();
    const rows = state.items.filter((it) => !state.newOnly || moved(it.summary)).sort(function (a, b) {
      if (!a.summary || !b.summary) return (a.summary ? 0 : 1) - (b.summary ? 0 : 1);
      return Q_ORDER[a.summary.quadrant] - Q_ORDER[b.summary.quadrant] || b.summary.ratio - a.summary.ratio;
    });
    if (state.newOnly && !rows.length) {
      $('rrg-list').innerHTML = '<tr><td colspan="7" class="dim center">Không có ' + (s ? 'mã' : 'ngành') + ' nào vừa chuyển vùng ở kỳ đang xem.</td></tr>';
      state.lastList = rows;
      $('rrg-export').disabled = true;
      return;
    }
    $('rrg-list').innerHTML = rows.map(function (it) {
      const m = it.summary;
      const name = s
        ? '<b>' + esc(it.name) + '</b> <span class="dim small" title="GTGD trung bình 20 phiên">' + fmtNum(it.value) + VALUE_UNIT + '</span>'
        : '<b>' + esc(it.name) + '</b> <span class="dim small">' + (it.etf ? esc(label(it.etf)) + ' · ' : '') + (state.partial ? it.total : it.count + (it.count < it.total ? '/' + it.total : '')) + ' mã</span>';
      const link = s && SYMBOL_RE.test(it.id)
        ? '<a class="rrg-open" href="dashboard.html?symbol=' + encodeURIComponent(it.id) + '" title="Xem biểu đồ ' + esc(it.name) + '">Biểu đồ</a>'
        : (!s ? '<span class="rrg-open dim" aria-hidden="true">›</span>' : '');
      if (!m) {
        return '<tr data-id="' + esc(it.id) + '"><td></td><td>' + name + '</td><td colspan="4" class="dim">' +
          'Chưa đủ dữ liệu</td><td>' + link + '</td></tr>';
      }
      const chg = m.change;
      return '<tr data-id="' + esc(it.id) + '">' +
        '<td><label class="rrg-check"><input type="checkbox" data-toggle="' + esc(it.id) + '"' + (hidden.has(it.id) ? '' : ' checked') +
          ' aria-label="Hiện ' + esc(it.name) + ' trên biểu đồ"></label></td>' +
        '<td>' + name + '</td>' +
        '<td><span class="q-' + m.quadrant + '">' + rrg.QUADRANTS[m.quadrant] + '</span>' + moveTag(m) + '</td>' +
        '<td class="num">' + fmtNum(m.ratio) + '</td>' +
        '<td class="num">' + fmtNum(m.momentum) + '</td>' +
        '<td class="num ' + (chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref') + '">' + (chg > 0 ? '+' : '') + fmtNum(chg * 100) + '%</td>' +
        '<td>' + link + '</td></tr>';
    }).join('');
    markPinnedRow();
    state.lastList = rows;
    $('rrg-export').disabled = !rows.some((it) => it.summary);
  }

  // Vừa chuyển vùng ở kỳ đang xem: nhãn "mới", di chuột xem vùng kỳ trước.
  function moved(m) { return m && m.prevQuadrant && m.prevQuadrant !== m.quadrant; }
  function moveTag(m) {
    return moved(m) ? ' <span class="rrg-new" title="Kỳ trước ở vùng ' + rrg.QUADRANTS[m.prevQuadrant] + ', kỳ này chuyển sang ' +
      rrg.QUADRANTS[m.quadrant] + '">mới</span>' : '';
  }

  function markPinnedRow() {
    $('rrg-list').querySelectorAll('tr[data-id]').forEach(function (tr) {
      tr.classList.toggle('active', tr.dataset.id === chart.pinned);
    });
  }

  function fmtTip(v) {
    const it = v.item, m = it.summary;
    const chg = m.change;
    return '<b>' + esc(it.name) + '</b> · <span class="q-' + m.quadrant + '">' + rrg.QUADRANTS[m.quadrant] + '</span><br>' +
      'RS-Ratio <b>' + fmtNum(m.ratio) + '</b> · RS-Momentum <b>' + fmtNum(m.momentum) + '</b><br>' +
      (state.sector ? 'Giá' : it.etf ? 'ETF ' + esc(label(it.etf)) : 'Chỉ số ngành') + ' ' + state.tail + ' kỳ: <b class="' + (chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref') + '">' +
      (chg > 0 ? '+' : '') + fmtNum(chg * 100) + '%</b> · ' + fmtDate(m.time) +
      (state.sector ? '' : '<br><span class="dim">Nhấn để xem các mã trong ngành</span>');
  }

  // ---------- Tiện ích ----------

  // Mỹ: ngành GICS từ VST.usUniverse, mỗi ngành gồm các cổ phiếu trong danh sách và ETF ngành (mã nội bộ, ví dụ XLV → XLVUS).
  function usSectors() {
    const stocks = A.usList().filter((a) => a.kind === 'stock');
    return VST.usUniverse.sectors.map(function (s) {
      return {
        id: s.id,
        name: s.name,
        etf: A.us(s.etf) ? s.etf : A.usFromTicker(s.etf),
        symbols: stocks.filter((a) => a.sectorName === s.name).map((a) => a.symbol),
      };
    });
  }

  function usSymbols() {
    const out = [];
    sectors.forEach(function (s) {
      if (s.etf) out.push(s.etf);
      s.symbols.forEach((sym) => out.push(sym));
    });
    return out;
  }

  function label(sym) { return US ? A.display(sym) : sym; }

  function fmtNum(v) { return v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtDate(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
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
      localStorage.setItem(STORE_KEY, JSON.stringify({ tf: state.tf, tail: state.tail, bench: state.bench, liq: state.liq }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
