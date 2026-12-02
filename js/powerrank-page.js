// Trang xếp hạng cơ bản: người dùng nạp file FiinPro → đọc bằng SheetJS (nạp khi cần) → VST.powerrank chấm điểm
// → tải giá hiện tại (VNDirect) cho phần định giá rồi chấm lại. Dữ liệu tài chính chỉ nằm trong bộ nhớ trang
// (không lưu); chỉ lưu thiết lập (điểm vĩ mô, hệ số, phạm vi, cột sắp xếp) vào localStorage.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.powerrank;
  const pr = VST.powerrank;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.powerrank.v1';
  const PRICE_KEY = 'vst.powerrank.prices.v1';
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;
  const PAGE_SIZE = 200;

  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const PRICE_TF = { label: 'Ngày', resolution: 'D', days: cfg.priceDays };

  const GROUP_COLS = pr.GROUPS.map((g) => ({ key: 'g:' + g.id, label: g.label, get: (r) => r.groups[g.id], fmt: fmtMark, mark: true }));
  const COLUMNS = [
    { key: 'rank', label: 'Hạng', get: (r) => r.rank, fmt: (v) => String(v), asc: true },
    { key: 'symbol', label: 'Mã', get: (r) => r.symbol, text: true },
    { key: 'exchange', label: 'Sàn', get: (r) => r.exchange, text: true, wide: true },
    { key: 'sector', label: 'Ngành', get: (r) => r.sector, text: true, wide: true },
    { key: 'total', label: 'Tổng', get: (r) => r.total, fmt: (v) => fmtNum(v, 1), total: true },
  ].concat(GROUP_COLS).concat([
    { key: 'price', label: 'Giá', get: (r) => r.price, fmt: (v) => fmtNum(v, 2) },
    { key: 'iv', label: 'Giá trị NT', get: (r) => (r.iv ? r.iv / 1000 : null), fmt: (v) => fmtNum(v, 1) },
    { key: 'pe', label: 'P/E', get: (r) => r.pe, fmt: (v) => fmtNum(v, 1) },
    { key: 'pb', label: 'P/B', get: (r) => r.pb, fmt: (v) => fmtNum(v, 2) },
  ]);

  const prefs = loadPrefs();
  const state = {
    macro: num(prefs.macro, cfg.macro, 0, 10),
    ivFactor: num(prefs.ivFactor, cfg.ivFactor, 1, 200),
    scope: typeof prefs.scope === 'string' ? prefs.scope : '',
    sort: prefs.sort && prefs.sort.key ? prefs.sort : { key: 'rank', dir: 1 },
    search: '',
    shown: PAGE_SIZE,
    companies: null,   // dữ liệu đã đọc từ file (chỉ trong bộ nhớ)
    files: [],
    result: null,
    prices: loadPriceCache(),
    pricedAt: null,
    selected: null,
    priceToken: 0,
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'powerrank');
  bind();
  renderHead();

  function bind() {
    $('pr-macro').value = state.macro;
    $('pr-iv').value = state.ivFactor;
    $('pr-file').addEventListener('change', function () {
      const files = Array.prototype.slice.call(this.files || []);
      this.value = ''; // chọn lại cùng file vẫn chạy
      if (files.length) loadFiles(files);
    });
    $('pr-macro').addEventListener('change', function () {
      state.macro = num(this.value, cfg.macro, 0, 10);
      this.value = state.macro;
      savePrefs();
      rescore();
    });
    $('pr-iv').addEventListener('change', function () {
      state.ivFactor = num(this.value, cfg.ivFactor, 1, 200);
      this.value = state.ivFactor;
      savePrefs();
      rescore();
    });
    $('pr-scope').addEventListener('change', function () { state.scope = this.value; state.shown = PAGE_SIZE; savePrefs(); render(); });
    $('pr-search').addEventListener('input', function () {
      state.search = this.value.trim().toUpperCase();
      state.shown = PAGE_SIZE;
      render();
    });
    $('pr-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const key = th.dataset.sort;
      const col = COLUMNS.find((c) => c.key === key);
      state.sort = state.sort.key === key ? { key: key, dir: -state.sort.dir } : { key: key, dir: col.text || col.asc ? 1 : -1 };
      savePrefs();
      render();
    });
    $('pr-list').addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      const tr = e.target.closest('tr[data-symbol]');
      if (tr) select(tr.dataset.symbol, true);
    });
    $('pr-more').addEventListener('click', function () { state.shown += PAGE_SIZE; render(); });
    $('pr-reprice').addEventListener('click', function () { loadPrices(true); });
    $('pr-detail').addEventListener('click', function (e) {
      if (e.target.closest('[data-action="close"]')) { state.selected = null; renderDetail(); render(); }
    });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
  }

  // ---------- Đọc file ----------

  async function loadFiles(files) {
    $('notice').hidden = true;
    busy(true, 'Đang đọc file…', 0);
    try {
      await loadXlsx();
      const lists = [];
      const errors = [];
      const missing = {};
      for (let i = 0; i < files.length; i++) {
        busy(true, 'Đang đọc ' + files[i].name + '…', i / files.length);
        await nextFrame();
        const buf = await files[i].arrayBuffer();
        const wb = window.XLSX.read(buf, { type: 'array', dense: true });
        let ok = false;
        wb.SheetNames.forEach(function (name) {
          const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
          try {
            const p = pr.parseTable(rows);
            lists.push(p.companies);
            p.missing.forEach(function (m) { missing[m] = (missing[m] || 0) + 1; });
            ok = true;
          } catch (err) {
            errors.push(files[i].name + (wb.SheetNames.length > 1 ? ' (' + name + ')' : '') + ': ' + err.message);
          }
        });
        if (!ok && !errors.length) errors.push(files[i].name + ': không có dữ liệu.');
      }
      if (!lists.length) throw new Error(errors[0] || 'Không đọc được file.');
      state.companies = pr.mergeCompanies(lists);
      state.files = files.map((f) => f.name);
      state.selected = null;
      // Chỉ tiêu thiếu ở mọi bảng mới báo (ví dụ số năm và số quý xuất 2 file thì mỗi file thiếu một phần là bình thường).
      const stillMissing = Object.keys(missing).filter((m) => missing[m] === lists.length);
      const warn = [];
      if (stillMissing.length) warn.push('File thiếu chỉ tiêu: ' + stillMissing.join(', ') + ' — các tiêu chí liên quan sẽ được 0 điểm.');
      if (errors.length && lists.length) warn.push('Bỏ qua: ' + errors.join(' · '));
      if (warn.length) showNotice(warn.join(' '));
      rescore();
      buildScopes();
      render();
      renderDetail();
      loadPrices(false);
    } catch (err) {
      showNotice(err && err.message ? err.message : 'Không đọc được file. Hãy dùng file .xlsx xuất từ FiinPro.');
    } finally {
      busy(false);
    }
  }

  // Thư viện SheetJS (~900 KB) chỉ nạp khi người dùng chọn file lần đầu.
  let xlsxPromise = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (xlsxPromise) return xlsxPromise;
    xlsxPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = cfg.xlsxUrl;
      s.async = true;
      s.onload = function () { window.XLSX ? resolve() : reject(new Error('Thư viện đọc Excel nạp không đúng.')); };
      s.onerror = function () {
        xlsxPromise = null;
        s.remove();
        reject(new Error('Không tải được thư viện đọc Excel. Kiểm tra kết nối mạng rồi thử lại.'));
      };
      document.head.appendChild(s);
    });
    return xlsxPromise;
  }

  // ---------- Giá ----------

  async function loadPrices(force) {
    if (!state.result) return;
    const token = ++state.priceToken;
    const symbols = state.result.rows.map((r) => r.symbol).filter((s) => force || state.prices[s] == null);
    if (!symbols.length) { renderInfo(); return; }
    $('pr-reprice').disabled = true;
    const prices = force ? {} : Object.assign({}, state.prices);
    let failed = 0;
    try {
      const res = await source.getHistoryBatch(symbols, PRICE_TF, function (done, total) {
        if (token === state.priceToken) renderInfo('Đang tải giá ' + done + '/' + total + ' mã…');
      });
      if (token !== state.priceToken) return;
      symbols.forEach(function (s) {
        const bars = res[s] && res[s].bars;
        const last = bars && bars.length ? bars[bars.length - 1] : null;
        if (last && last.close > 0) prices[s] = last.close;
        else failed++;
      });
      state.prices = prices;
      state.pricedAt = Date.now();
      savePriceCache();
      rescore();
      render();
      renderDetail();
      if (failed === symbols.length) showNotice('Không tải được giá cổ phiếu, phần định giá tạm tính 0 điểm. ' + messageOf((res[symbols[0]] || {}).error));
    } catch (err) {
      if (token === state.priceToken) showNotice(messageOf(err));
    } finally {
      if (token === state.priceToken) {
        $('pr-reprice').disabled = false;
        renderInfo();
      }
    }
  }

  function loadPriceCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(PRICE_KEY));
      if (c && c.prices && Date.now() - c.at < cfg.cacheMinutes * 60000) return c.prices;
    } catch (e) { /* bỏ qua */ }
    return {};
  }
  function savePriceCache() {
    try { sessionStorage.setItem(PRICE_KEY, JSON.stringify({ at: state.pricedAt, prices: state.prices })); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Chấm điểm & hiển thị ----------

  function rescore() {
    if (!state.companies) return;
    try {
      state.result = pr.score(state.companies, {
        prices: state.prices, macro: state.macro, ivFactor: state.ivFactor,
        weights: cfg.weights, excludeSectors: cfg.excludeSectors,
      });
    } catch (err) {
      state.result = null;
      showNotice(err.message);
    }
    renderInfo();
    render();
    renderDetail();
  }

  function buildScopes() {
    if (!state.result) return;
    const rows = state.result.rows;
    const count = (f) => rows.filter(f).length;
    const ex = ['HOSE', 'HNX', 'UPCoM'].filter((e) => count((r) => r.exchange === e));
    const sectors = Object.keys(state.result.industries).sort((a, b) => a.localeCompare(b, 'vi'));
    const opt = (v, label, n) => '<option value="' + esc(v) + '">' + esc(label) + ' (' + n + ' mã)</option>';
    $('pr-scope').innerHTML = opt('', 'Toàn thị trường', rows.length) +
      '<optgroup label="Theo sàn">' + ex.map((e) => opt('ex:' + e, 'Sàn ' + e, count((r) => r.exchange === e))).join('') + '</optgroup>' +
      '<optgroup label="Theo ngành">' + sectors.map((s) => opt('s:' + s, s, state.result.industries[s].count)).join('') + '</optgroup>';
    if (!$('pr-scope').querySelector('option[value="' + cssEsc(state.scope) + '"]')) state.scope = '';
    $('pr-scope').value = state.scope;
  }

  function renderInfo(progressText) {
    const r = state.result;
    if (!r) return;
    const per = r.period;
    const flags = r.rows.reduce(function (a, x) { Object.keys(x.flags).forEach((k) => { a[k] = (a[k] || 0) + 1; }); return a; }, {});
    const ex = r.excluded.reduce(function (a, x) { a[x.reason] = (a[x.reason] || 0) + 1; return a; }, {});
    const parts = [
      '<b>' + r.rows.length + '</b> mã được chấm',
      'năm ' + (per.year - 3) + '–' + per.year + (per.quarter ? ' + 4 quý đến <b>' + pr.quarterLabel(per.quarter) + '</b>' : ''),
    ];
    const notes = [];
    if (ex.sector) notes.push(ex.sector + ' mã ngân hàng/bảo hiểm chưa chấm');
    if (ex.noData) notes.push(ex.noData + ' mã không có doanh thu (quỹ ETF, công ty chứng khoán…)');
    if (flags.annualOnly) notes.push(flags.annualOnly + ' mã không có số quý, chỉ dùng 4 năm');
    if (flags.stale) notes.push(flags.stale + ' mã chậm 1 quý');
    let price;
    if (progressText) price = progressText;
    else if (flags.noPrice) price = flags.noPrice + ' mã chưa có giá (định giá 0 điểm)';
    else price = 'giá cập nhật lúc ' + fmtClock(state.pricedAt || Date.now());
    $('pr-info').innerHTML = esc(state.files.join(', ')) + '<br>' + parts.join(' · ') + '<br>' +
      (notes.length ? esc(notes.join('; ')) + '.<br>' : '') + esc(price) + '.';
  }

  function visibleRows() {
    if (!state.result) return [];
    let rows = state.result.rows;
    const sc = state.scope;
    if (sc.indexOf('ex:') === 0) rows = rows.filter((r) => r.exchange === sc.slice(3));
    else if (sc.indexOf('s:') === 0) rows = rows.filter((r) => r.sector === sc.slice(2));
    if (state.search) rows = rows.filter((r) => r.symbol.indexOf(state.search) === 0);
    const col = COLUMNS.find((c) => c.key === state.sort.key) || COLUMNS[0];
    const dir = state.sort.dir;
    return rows.slice().sort(function (a, b) {
      const x = col.get(a), y = col.get(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0) || a.rank - b.rank;
      if (col.text) return dir * String(x).localeCompare(String(y), 'vi') || a.rank - b.rank;
      return dir * (x - y) || a.rank - b.rank;
    });
  }

  function renderHead() {
    $('pr-head').innerHTML = '<tr>' + COLUMNS.map(function (c) {
      const on = state.sort.key === c.key;
      const arrow = on ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : '';
      const cls = [c.text ? '' : 'num', c.wide ? 'scan-sector' : '', on ? 'sorted' : ''].filter(Boolean).join(' ');
      return '<th class="' + cls + '" data-sort="' + c.key + '" aria-sort="' + (on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none') +
        '"><button type="button">' + esc(c.label) + arrow + '</button></th>';
    }).join('') + '</tr>';
  }

  function render() {
    renderHead();
    const r = state.result;
    if (!r) return;
    const rows = visibleRows();
    const shown = rows.slice(0, state.shown);
    const scopeLabel = $('pr-scope').selectedOptions[0] ? $('pr-scope').selectedOptions[0].textContent.replace(/ \(\d+ mã\)$/, '') : '';
    $('pr-summary').innerHTML = '<b>' + rows.length + '</b> mã · ' + esc(scopeLabel) +
      (state.search ? ' · tìm "' + esc(state.search) + '"' : '') +
      ' · thang tổng điểm 0–100, vĩ mô ' + fmtNum(state.macro, 2) + '/10';
    if (!rows.length) {
      $('pr-list').innerHTML = '<tr><td colspan="' + COLUMNS.length + '" class="dim center pr-empty">Không có mã nào khớp.</td></tr>';
    } else {
      $('pr-list').innerHTML = shown.map(function (x) {
        return '<tr data-symbol="' + esc(x.symbol) + '"' + (x.symbol === state.selected ? ' class="active"' : '') + '>' +
          COLUMNS.map(function (c) {
            if (c.key === 'symbol') {
              const warn = x.flags.stale || x.flags.annualOnly ? '<span class="pr-flag" title="' +
                esc(x.flags.stale ? 'Số liệu chậm 1 quý' : 'Không có số quý, chỉ dùng số năm') + '">⚠</span>' : '';
              return '<td class="sym"><button type="button" class="pr-sym">' + esc(x.symbol) + '</button>' + warn + '</td>';
            }
            if (c.key === 'exchange') return '<td class="dim scan-sector">' + esc(x.exchange) + '</td>';
            if (c.key === 'sector') return '<td class="dim scan-sector" title="' + esc(x.sector) + '">' + esc(x.sector) + '</td>';
            const v = c.get(x);
            let cls = 'num';
            if (c.total) cls += ' pr-total ' + totalClass(v);
            else if (c.mark && v != null) cls += ' ' + markClass(v);
            else if (c.key === 'price' && v != null && x.iv) cls += v * 1000 <= x.iv ? ' up' : ' down';
            return '<td class="' + cls + '">' + (v == null ? '–' : c.fmt(v)) + '</td>';
          }).join('') + '</tr>';
      }).join('');
    }
    $('pr-more').hidden = rows.length <= shown.length;
    $('pr-more').textContent = 'Hiện thêm (' + (rows.length - shown.length) + ' mã)';
  }

  function select(sym, scroll) {
    state.selected = sym;
    render();
    renderDetail();
    if (scroll && window.matchMedia('(max-width: 999px)').matches) {
      $('pr-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderDetail() {
    const box = $('pr-detail');
    const r = state.result;
    const x = r && state.selected ? r.rows.find((y) => y.symbol === state.selected) : null;
    if (!x) { box.hidden = true; box.innerHTML = ''; return; }
    const W = cfg.weights;
    const flags = [];
    if (x.flags.stale) flags.push('Số liệu chậm 1 quý so với phần lớn thị trường.');
    if (x.flags.annualOnly) flags.push('Không có số quý: chỉ dùng 4 năm tài chính.');
    if (x.flags.noPrice) flags.push('Chưa có giá: tiêu chí định giá tạm 0 điểm.');
    if (x.flags.noShares) flags.push('Thiếu số cổ phiếu lưu hành: không tính được định giá.');
    if (x.missing) flags.push(x.missing + ' tiêu chí thiếu dữ liệu (0 điểm).');
    const groups = pr.GROUPS.map(function (g) {
      const v = x.groups[g.id];
      const pct = v == null ? 0 : v * 10;
      return '<div class="pr-gbar"><span>' + esc(g.label) + '</span><div class="pr-gtrack"><i class="' + markClass(v) +
        '" style="width:' + pct.toFixed(0) + '%"></i></div><b class="' + markClass(v) + '">' + (v == null ? '–' : fmtNum(v, 1)) + '</b></div>';
    }).join('');
    const crit = pr.GROUPS.map(function (g) {
      const items = pr.CRITERIA.filter((c) => c.group === g.id).map(function (c) {
        const m = x.marks[c.id];
        const baseLabel = c.kind === 'industry' || c.kind === 'fixed' ? 'mốc 10đ ' : (c.id === 'iv' ? 'nội tại ' : 'ngành ');
        let xv = fmtVal(m.x, c.fmt), bv = fmtVal(m.base, c.fmt);
        if (c.id === 'intc' && m.mark === 10 && m.x == null) xv = 'không vay';
        return '<tr><td>' + esc(c.label) + '</td><td class="num">' + xv + '</td><td class="num dim">' +
          (m.base == null ? '–' : '<small>' + baseLabel + '</small>' + bv) + '</td><td class="num ' + markClass(m.mark) + '" title="Trọng số ' + fmtNum((W[c.id] || 0) * 100, 1) + '%"><b>' +
          (m.mark == null ? '0*' : m.mark) + '</b></td><td class="num dim pr-w">' + fmtNum((W[c.id] || 0) * 100, 1) + '%</td></tr>';
      }).join('');
      return '<tr class="pr-ghead"><th colspan="5">' + esc(g.label) + '</th></tr>' + items;
    }).join('');
    const per = (q) => (q ? pr.quarterLabel(q) : '');
    box.innerHTML =
      '<div class="pr-dhead">' +
        '<div><h2>' + esc(x.symbol) + ' <small class="dim">' + esc(x.exchange) + '</small></h2>' +
        '<p class="dim pr-dname">' + esc(x.name) + ' · ' + esc(x.sector) + '</p></div>' +
        '<button type="button" class="btn btn-sm" data-action="close" aria-label="Đóng">×</button>' +
      '</div>' +
      '<div class="pr-dscore"><b class="' + totalClass(x.total) + '">' + fmtNum(x.total, 1) + '</b><span>/100</span>' +
        '<p class="dim">Hạng ' + x.rank + '/' + r.rows.length + ' · trong ngành ' + x.sectorRank + '/' + x.sectorCount + '</p></div>' +
      (flags.length ? '<ul class="pr-dflags">' + flags.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
      '<div class="pr-groups">' + groups + '</div>' +
      '<p class="form-hint">Giá ' + (x.price ? fmtNum(x.price, 2) : '–') + ' · giá trị nội tại ' + (x.iv ? fmtNum(x.iv / 1000, 2) : '–') +
        ' (nghìn đồng) · EPS ' + (x.eps != null ? fmtNum(x.eps, 0) : '–') + ' · BVPS ' + (x.bvps != null ? fmtNum(x.bvps, 0) : '–') + ' đồng' +
        (x.ttmEnd ? ' · TTM đến ' + per(x.ttmEnd) : '') + '</p>' +
      '<div class="table-scroll"><table class="board pr-crit"><thead><tr><th>Tiêu chí</th><th class="num">Mã</th><th class="num">So với</th>' +
        '<th class="num">Điểm</th><th class="num pr-w">Trọng số</th></tr></thead><tbody>' + crit +
        '<tr class="pr-ghead"><th colspan="5">Vĩ mô</th></tr><tr><td>Điểm vĩ mô (nhập tay)</td><td class="num">–</td><td class="num dim">–</td>' +
        '<td class="num ' + markClass(state.macro) + '"><b>' + fmtNum(state.macro, 2) + '</b></td><td class="num dim pr-w">' + fmtNum((W.macro || 0) * 100, 1) + '%</td></tr>' +
      '</tbody></table></div>' +
      '<p class="form-hint">Giá trị của mã là trung bình 4 năm tài chính gần nhất và 12 tháng gần nhất (tỷ số cân đối lấy quý gần nhất). ' +
        'Điểm = 5 ± chênh lệch so với ngành × 10, giới hạn 0–10. 0* = thiếu dữ liệu.</p>' +
      (SYMBOL_RE.test(x.symbol) ? '<a class="btn btn-block" href="dashboard.html?symbol=' + encodeURIComponent(x.symbol) + '">Mở biểu đồ ' + esc(x.symbol) + '</a>' : '');
    box.hidden = false;
  }

  // ---------- Tiện ích ----------

  function busy(on, text, frac) {
    $('pr-loading').hidden = !on;
    $('pr-file').disabled = !!on;
    $('pr-file-label').textContent = on ? 'Đang đọc…' : (state.companies ? 'Nạp file khác' : 'Nạp file FiinPro');
    if (on) {
      $('pr-progress-text').textContent = text;
      $('pr-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
    }
  }
  function nextFrame() { return new Promise((res) => setTimeout(res, 30)); }

  function markClass(v) { return v == null ? 'dim' : v >= 7 ? 'up' : v >= 4 ? 'ref' : 'down'; }
  function totalClass(v) { return v == null ? 'dim' : v >= cfg.colors.high ? 'up' : v >= cfg.colors.low ? 'ref' : 'down'; }
  function fmtMark(v) { return fmtNum(v, 1); }
  function fmtNum(v, d) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fmtVal(v, kind) {
    if (v == null || !isFinite(v)) return '–';
    if (kind === 'pct') return fmtNum(v * 100, 1) + '%';
    if (kind === 'bn') return fmtNum(v / 1e9, 0) + ' tỷ';
    if (kind === 'vnd') return fmtNum(v / 1000, 2);
    return fmtNum(v, 2);
  }
  function fmtClock(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function num(v, def, lo, hi) {
    const n = Number(v);
    if (v === '' || v == null || !isFinite(n)) return def;
    return Math.min(hi, Math.max(lo, n));
  }
  function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }
  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi khi tải giá. Vui lòng thử lại.';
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
      localStorage.setItem(STORE_KEY, JSON.stringify({ macro: state.macro, ivFactor: state.ivFactor, scope: state.scope, sort: state.sort }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
