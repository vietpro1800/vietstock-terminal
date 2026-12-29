// Trang xếp hạng cơ bản: người dùng nạp file FiinPro → đọc bằng SheetJS (nạp khi cần) → VST.powerrank chấm điểm
// → tải giá hiện tại (VNDirect) cho phần định giá rồi chấm lại. Hai tab: Doanh nghiệp / Ngân hàng (loại file tự nhận).
// Tài khoản admin: nạp xong tự lưu bộ file lên Supabase Storage (VST.PowerrankStore, bucket riêng tư `powerrank`), mở trang tự tải bộ
// mới nhất về chấm lại, và ghi bản xem đã xử lý (publishShared) cho các tài khoản khác. Tài khoản thường được bật "Xem số liệu có sẵn"
// ở trang Quản trị: mở trang là có bảng xếp hạng từ bản xem đó (máy chủ quyết định bằng RLS), không đọc được file gốc. File họ tự nạp
// chỉ nằm trong bộ nhớ trang (không lưu, tải lại là mất).
// Thiết lập (tab, điểm vĩ mô, hệ số, phạm vi, cột sắp xếp) lưu vào localStorage.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.powerrank;
  const pr = VST.powerrank;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.powerrank.v2';
  const PRICE_KEY = 'vst.powerrank.prices.v1';
  const SYMBOL_RE = /^[A-Z0-9]{2,10}$/;
  const PAGE_SIZE = 200;
  const ANY_MAX = 80; // số mã tối đa trong danh sách "chỉ có báo cáo kỹ thuật"
  const KINDS = ['corp', 'bank'];
  const FILE_KINDS = KINDS.concat('sec'); // 'sec' = công ty chứng khoán: không chấm điểm, chỉ dùng cho mục Nền cơ bản của báo cáo kỹ thuật

  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const foreignSource = new VST.ForeignSource(cfg.report.foreign);
  const snapshot = new VST.MarketSnapshotSource();
  const fundSource = new VST.FundamentalSource(); // P/E, P/B, ROE có sẵn cho mã chưa có file FiinPro
  const INDICES = VST.config.priceboard.indices;  // chỉ số còn đang tính
  const PRICE_TF = { label: 'Ngày', resolution: 'D', days: cfg.priceDays };

  // Thiết lập theo loại: doanh nghiệp dùng cfg gốc, ngân hàng dùng cfg.bank.
  const KCFG = {
    corp: { ivFactor: cfg.ivFactor, weights: cfg.weights, excludeSectors: cfg.excludeSectors },
    bank: { ivFactor: cfg.bank.ivFactor, weights: cfg.bank.weights, listedExchanges: cfg.bank.listedExchanges },
  };

  const prefs = loadPrefs();
  const state = {
    kind: KINDS.indexOf(prefs.kind) >= 0 ? prefs.kind : 'corp',
    macro: num(prefs.macro, cfg.macro, 0, 10),
    ivFactor: {
      corp: num(prefs.ivFactor && prefs.ivFactor.corp, KCFG.corp.ivFactor, 1, 200),
      bank: num(prefs.ivFactor && prefs.ivFactor.bank, KCFG.bank.ivFactor, 1, 200),
    },
    view: {
      corp: viewPref(prefs.view && prefs.view.corp),
      bank: viewPref(prefs.view && prefs.view.bank),
    },
    search: '',
    shown: PAGE_SIZE,
    data: { corp: null, bank: null }, // { companies, files, result } — chỉ trong bộ nhớ
    prices: loadPriceCache(),
    pricedAt: null,
    selected: null,
    profile: null,     // mã đang mở hồ sơ doanh nghiệp (lớp phủ #pr-profile)
    reviewOpen: false, // khung đánh giá đang mở (tự viết lại khi đổi mã / chấm lại)
    valOpen: false,    // khung định giá cơ bản đang mở (hiện dưới khung đánh giá; mở được cả hai)
    noteEdits: {},     // mã → { concl: [đoạn], thesis: [đoạn] } người dùng sửa (chỉ trong bộ nhớ trang), dùng cho báo cáo chi tiết
    noteEditing: null, // 'concl' | 'thesis' đang mở ô sửa
    noteLoading: {},   // mã → true khi đang tải nến để viết kết luận
    valAssume: {      // giả định định giá người dùng sửa được (rf, mrp, g; số thập phân)
      rf: num(prefs.valuation && prefs.valuation.rf, cfg.valuation.rf, 0, 0.3),
      mrp: num(prefs.valuation && prefs.valuation.mrp, cfg.valuation.mrp, 0, 0.3),
      g: num(prefs.valuation && prefs.valuation.g, cfg.valuation.g, 0, 0.2),
    },
    priceToken: 0,
    saved: null,     // manifest bản lưu trên máy chủ (chỉ admin)
    unsaved: {},     // tên file → File đã nạp nhưng chưa lưu lên máy chủ (chỉ admin)
    storeMsg: '',    // dòng trạng thái lưu/tải bản lưu (chỉ admin)
  };
  // Bộ lọc nhanh / so sánh mã (khai báo trước bind() để tránh dùng trước khi khởi tạo).
  const scr = VST.prScreen;
  const SCR_KEY = 'vst.powerrank.filters.v1';
  const scrState = (function () {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(SCR_KEY)) || {}; } catch (e) { o = {}; }
    return { filter: scr.clean(o.filter), saved: scr.saved.clean(o.saved), cmp: scr.parseSymbols(Array.isArray(o.cmp) ? o.cmp.join(',') : '') };
  })();
  function saveScreen() {
    try { localStorage.setItem(SCR_KEY, JSON.stringify({ filter: scrState.filter, saved: scrState.saved, cmp: scrState.cmp })); } catch (e) { /* bỏ qua */ }
  }

  const store = ctx.profile && ctx.profile.role === 'admin' ? new VST.PowerrankStore() : null; // chỉ admin ghi được
  let saveChain = Promise.resolve();

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'powerrank');
  bind();
  switchKind(state.kind);
  if (store) restoreSaved(); else loadShared();

  function viewPref(v) {
    v = v || {};
    return { scope: typeof v.scope === 'string' ? v.scope : '', sort: v.sort && v.sort.key ? v.sort : { key: 'rank', dir: 1 } };
  }
  function model() { return pr.MODELS[state.kind]; }
  function cur() { return state.data[state.kind]; }
  function view() { return state.view[state.kind]; }

  function columns() {
    const groupCols = model().GROUPS.map((g) => ({ key: 'g:' + g.id, label: g.label, get: (r) => r.groups[g.id], fmt: fmtMark, mark: true }));
    const cols = [
      { key: 'rank', label: 'Hạng', get: (r) => r.rank, fmt: (v) => String(v), asc: true },
      { key: 'symbol', label: 'Mã', get: (r) => r.symbol, text: true },
      { key: 'exchange', label: 'Sàn', get: (r) => r.exchange, text: true, wide: true },
    ];
    if (state.kind === 'corp') cols.push({ key: 'sector', label: 'Ngành', get: (r) => r.sector, text: true, wide: true });
    return cols.concat([{ key: 'total', label: 'Tổng', get: (r) => r.total, fmt: (v) => fmtNum(v, 1), total: true }])
      .concat(groupCols).concat([
        { key: 'price', label: 'Giá', get: (r) => r.price, fmt: (v) => fmtNum(v, 2) },
        { key: 'iv', label: 'Giá trị NT', get: (r) => (r.iv ? r.iv / 1000 : null), fmt: (v) => fmtNum(v, 1) },
        { key: 'pe', label: 'P/E', get: (r) => r.pe, fmt: (v) => fmtNum(v, 1) },
        { key: 'pb', label: 'P/B', get: (r) => r.pb, fmt: (v) => fmtNum(v, 2) },
      ]);
  }

  function bind() {
    $('pr-macro').value = state.macro;
    $('pr-file').addEventListener('change', function () {
      const files = Array.prototype.slice.call(this.files || []);
      this.value = ''; // chọn lại cùng file vẫn chạy
      if (files.length) loadFiles(files);
    });
    $('pr-tabs').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-kind]');
      if (b && b.dataset.kind !== state.kind) switchKind(b.dataset.kind);
    });
    $('pr-macro').addEventListener('change', function () {
      state.macro = num(this.value, cfg.macro, 0, 10);
      this.value = state.macro;
      savePrefs();
      KINDS.forEach(rescore);
      refresh();
    });
    $('pr-iv').addEventListener('change', function () {
      state.ivFactor[state.kind] = num(this.value, KCFG[state.kind].ivFactor, 1, 200);
      this.value = state.ivFactor[state.kind];
      savePrefs();
      rescore(state.kind);
      refresh();
    });
    $('pr-scope').addEventListener('change', function () { view().scope = this.value; state.shown = PAGE_SIZE; savePrefs(); render(); });
    $('pr-search').addEventListener('input', function () {
      state.search = this.value.trim().toUpperCase();
      state.shown = PAGE_SIZE;
      render();
    });
    // Enter: bảng xếp hạng không có mã nào khớp thì mở luôn báo cáo của mã đứng đầu danh sách phía trên bảng.
    $('pr-search').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      const b = !$('pr-list').querySelector('tr[data-symbol]') && $('pr-any').querySelector('[data-any-tech]');
      if (b) { e.preventDefault(); this.blur(); openTechReport(b.dataset.anyTech); }
    });
    $('pr-any').addEventListener('click', function (e) {
      const t = e.target.closest('[data-any-tech]'), g = e.target.closest('[data-any-rank]');
      if (t) openTechReport(t.dataset.anyTech);
      else if (g) showRanked(g.dataset.anyRank, g.dataset.kind);
    });
    if (VST.companyNames) VST.companyNames.load().then(function () { if (state.search) renderAny(); }).catch(function () {});
    bindScreen();
    $('pr-head').addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const key = th.dataset.sort;
      const col = columns().find((c) => c.key === key);
      const v = view();
      v.sort = v.sort.key === key ? { key: key, dir: -v.sort.dir } : { key: key, dir: col.text || col.asc ? 1 : -1 };
      savePrefs();
      render();
    });
    $('pr-list').addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      const tr = e.target.closest('tr[data-symbol]');
      if (!tr) return;
      // Bấm vào mã → hồ sơ doanh nghiệp (vẫn chọn dòng để khung chi tiết theo); chỗ khác trên dòng → khung chi tiết như cũ.
      if (e.target.closest('.pr-sym')) openProfile(tr.dataset.symbol);
      else select(tr.dataset.symbol, true);
    });
    $('pr-more').addEventListener('click', function () { state.shown += PAGE_SIZE; render(); });
    $('pr-reprice').addEventListener('click', function () { loadPrices(true); });
    $('pr-detail').addEventListener('click', function (e) {
      if (e.target.closest('[data-action="close"]')) { state.selected = null; state.reviewOpen = false; state.valOpen = false; renderDetail(); render(); }
      if (e.target.closest('[data-action="review"]')) openReview();
      if (e.target.closest('[data-action="profile"]') && state.selected) openProfile(state.selected);
      if (e.target.closest('[data-action="valuation"]')) openValuation();
    });
    $('pr-val-close').addEventListener('click', function () { state.valOpen = false; renderValuation(); });
    $('pr-val-detail').addEventListener('click', openReport);
    $('pr-val-copy').addEventListener('click', copyValuation);
    $('pr-val-form').addEventListener('change', function (e) {
      const k = e.target.dataset.key;
      if (!k) return;
      const lim = k === 'g' ? 0.2 : 0.3;
      state.valAssume[k] = num(e.target.value === '' ? '' : Number(String(e.target.value).replace(',', '.')) / 100, cfg.valuation[k], 0, lim);
      savePrefs();
      renderValuation();
    });
    $('pr-val-body').addEventListener('input', function (e) {
      const el = e.target.closest('[data-dk]');
      if (el) el.classList.add('pr-dcf-dirty');
    });
    $('pr-val-body').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.closest('[data-dk]')) { e.preventDefault(); applyDcfInputs(); }
    });
    $('pr-val-body').addEventListener('click', function (e) {
      if (!state.selected) return;
      if (e.target.closest('[data-action="dcf-apply"]')) { applyDcfInputs(); return; }
      if (e.target.closest('[data-action="xls-export"]')) { exportAssumptions(); return; }
      if (e.target.closest('[data-action="xls-import"]')) { $('pr-val-xls').value = ''; $('pr-val-xls').click(); return; }
      const rb = e.target.closest('[data-action="dcf-reset"]');
      if (!rb) return;
      const o = dcfOverrides[state.selected] || {};
      Object.keys(o).forEach(function (k) { if ((DDM_KEYS.indexOf(k) >= 0) === (rb.dataset.scope === 'ddm')) delete o[k]; });
      if (!Object.keys(o).length) delete dcfOverrides[state.selected];
      saveDcfOverrides();
      renderValuation();
    });
    $('pr-val-xls').addEventListener('change', function (e) { if (e.target.files[0]) importAssumptions(e.target.files[0]); });
    $('pr-val-reset').addEventListener('click', function () {
      ['rf', 'mrp', 'g'].forEach(function (k) { state.valAssume[k] = cfg.valuation[k]; });
      savePrefs();
      renderValuation();
    });
    $('pr-review-close').addEventListener('click', function () { state.reviewOpen = false; renderReview(); });
    $('pr-review-copy').addEventListener('click', copyReview);
    $('pr-review-notes').addEventListener('click', noteAction);
    $('pr-review-detail').addEventListener('click', openReport);
    $('pr-report-close').addEventListener('click', closeReport);
    $('pr-report-print').addEventListener('click', printReport);
    $('pr-report-docx').addEventListener('click', exportDocx);
    $('pr-report-kind').innerHTML = cfg.report.kinds.map((k) => '<option value="' + k[0] + '">' + esc(k[1]) + '</option>').join('');
    $('pr-report-kind').value = cfg.report.defaultKind;
    $('pr-report-kind').addEventListener('change', function () { state.reportKind = this.value; if (state.report) showReport(); });
    $('pr-report-reset').addEventListener('click', resetReportEdits);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('pr-report').hidden) closeReport(); // báo cáo mở đè lên hồ sơ: đóng báo cáo trước
      else if (!$('pr-profile').hidden) closeProfile();
    });
    $('pr-profile-close').addEventListener('click', closeProfile);
    $('pr-profile-report').addEventListener('click', openReport);
    $('pr-profile-print').addEventListener('click', printProfile);
    $('pr-profile-body').addEventListener('click', function (e) {
      const b = e.target.closest('[data-profile]');
      if (b) openProfile(b.dataset.profile);
    });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
  }

  function switchKind(kind) {
    if (state.profile) closeProfile();
    state.kind = kind;
    state.selected = null;
    state.reviewOpen = false;
    state.valOpen = false;
    state.shown = PAGE_SIZE;
    $('pr-iv').value = state.ivFactor[kind];
    $('pr-iv-default').textContent = KCFG[kind].ivFactor;
    $('pr-tabs').querySelectorAll('button[data-kind]').forEach(function (b) {
      const on = b.dataset.kind === kind;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    savePrefs();
    refresh();
  }

  function refresh() {
    buildScopes();
    renderTabs();
    renderInfo();
    render();
    renderDetail();
    renderCompare();
    renderProfile(); // chấm lại / đổi giá khi hồ sơ đang mở
  }

  // ---------- Đọc file ----------

  // opts.restored = manifest khi nạp lại từ bản lưu (không lưu lại lần nữa).
  async function loadFiles(files, opts) {
    opts = opts || {};
    $('notice').hidden = true;
    let ok = false;
    busy(true, 'Đang đọc file…', 0);
    try {
      if (Array.from(files).some((f) => !f.sheets)) await loadXlsx();
      const read = {}; // tên file → trang tính, giữ lại cho lần mở sau
      let fresh = false, others = 0;
      const lists = { corp: [], bank: [], sec: [] };
      const names = { corp: [], bank: [], sec: [] };
      const parts = []; // file chứng khoán chỉ có vài chỉ tiêu: ghép thêm, không thay file đã nạp
      const supps = []; // file bổ sung (chỉ có chỉ tiêu định giá): ghép vào dữ liệu chính, xếp loại sau
      const errors = [];
      for (let i = 0; i < files.length; i++) {
        busy(true, 'Đang đọc ' + files[i].name + '…', i / files.length);
        await nextFrame();
        let sheets = files[i].sheets;
        if (!sheets) {
          const wb = window.XLSX.read(await files[i].arrayBuffer(), { type: 'array', dense: true });
          sheets = wb.SheetNames.map((name) => ({ name: name,
            rows: window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }) }));
          fresh = true;
        }
        read[files[i].name] = sheets;
        let ok = false;
        sheets.forEach(function (sheet) {
          const name = sheet.name, rows = sheet.rows;
          try {
            const p = pr.parseTable(rows);
            if (p.supplement) supps.push({ rows: rows, p: p, file: files[i].name });
            else {
              (p.partial ? parts : lists[p.kind]).push(p.companies);
              if (names[p.kind].indexOf(files[i].name) < 0) names[p.kind].push(files[i].name);
              others += p.others;
            }
            ok = true;
          } catch (err) {
            errors.push(files[i].name + (sheets.length > 1 ? ' (' + name + ')' : '') + ': ' + err.message);
          }
        });
        if (!ok && !errors.length) errors.push(files[i].name + ': không có dữ liệu.');
      }
      // File bổ sung: thuộc loại có nhiều mã trùng hơn (file chính cùng lượt, không có thì dữ liệu đang có).
      const symsOf = function (k) {
        const set = {};
        (lists[k].length ? lists[k] : state.data[k] ? [state.data[k].companies] : []).forEach((l) => l.forEach((c) => { set[c.symbol] = 1; }));
        return set;
      };
      const base = { corp: lists.corp.length > 0, bank: lists.bank.length > 0, sec: lists.sec.length > 0 || !state.data.sec };
      const extra = { corp: [], bank: [], sec: parts };
      if (supps.length) {
        const sets = { corp: symsOf('corp'), bank: symsOf('bank') };
        supps.forEach(function (x) {
          const hit = (k) => x.p.companies.filter((c) => sets[k][c.symbol]).length;
          const k = hit('bank') > hit('corp') ? 'bank' : 'corp';
          const p = k === x.p.kind ? x.p : pr.parseTable(x.rows, { kind: k });
          if (!base[k] && !state.data[k]) { errors.push(x.file + ': là file bổ sung, cần nạp kèm hoặc sau file chính.'); return; }
          extra[k].push(p.companies);
          if (names[k].indexOf(x.file) < 0) names[k].push(x.file);
        });
      }
      const loaded = FILE_KINDS.filter((k) => lists[k].length || extra[k].length);
      if (!loaded.length) throw new Error(errors[0] || 'Không đọc được file.');
      // FiinPro đặt tên file theo ngày xuất nên file nhóm này có thể trùng tên file đã lưu của nhóm khác: thêm tên nhóm để không ghi đè bản lưu.
      const alias = {};
      if (!opts.restored) loaded.forEach(function (k) {
        names[k] = names[k].map(function (n) {
          if (!FILE_KINDS.some((o) => loaded.indexOf(o) < 0 && state.data[o] && state.data[o].files.indexOf(n) >= 0)) return n;
          return (alias[n] = alias[n] || n.replace(/(\.\w+)?$/, ' (' + pr.MODELS[k].label.toLowerCase() + ')$1'));
        });
      });
      const warn = [];
      loaded.forEach(function (k) {
        // Nạp file chính loại nào thì thay dữ liệu loại đó; chỉ nạp file bổ sung thì ghép vào dữ liệu đang có.
        const keep = !base[k];
        const companies = pr.mergeCompanies((keep ? [state.data[k].companies] : lists[k]).concat(extra[k]));
        const files = keep ? state.data[k].files.concat(names[k].filter((n) => state.data[k].files.indexOf(n) < 0)) : names[k];
        state.data[k] = { companies: companies, files: files, result: null };
        const miss = missingFields(k, companies);
        if (k === 'sec') {
          if (miss.length) warn.push('File công ty chứng khoán thiếu chỉ tiêu: ' + miss.join(', ') + ' — báo cáo kỹ thuật bỏ các câu liên quan.');
          return;
        }
        if (miss.length) warn.push((k === 'bank' ? 'File ngân hàng' : 'File doanh nghiệp') + ' thiếu chỉ tiêu: ' + miss.join(', ') +
          ' — các tiêu chí liên quan sẽ được 0 điểm.');
        rescore(k);
      });
      if (others && !opts.restored) warn.push('File công ty chứng khoán có ' + others + ' mã ngành khác, không dùng tới.');
      if (errors.length) warn.push('Bỏ qua: ' + errors.join(' · '));
      if (warn.length) showNotice(warn.join(' '));
      if (store && !opts.restored) files.forEach(function (f) { state.unsaved[alias[f.name] || f.name] = f; });
      ok = true;
      if (store && opts.restored && fresh) store.keepSheets(opts.restored, read);
      const ranked = loaded.filter((k) => KINDS.indexOf(k) >= 0);
      switchKind(!ranked.length || ranked.indexOf(state.kind) >= 0 ? state.kind : ranked[0]);
      loadPrices(false);
    } catch (err) {
      showNotice(err && err.message ? err.message : 'Không đọc được file. Hãy dùng file .xlsx xuất từ FiinPro.');
    } finally {
      busy(false);
    }
    if (ok && store && !opts.restored) saveSet();
    return ok;
  }

  // ---------- Bản lưu trên máy chủ (chỉ admin) ----------

  function currentNames() {
    const out = [];
    FILE_KINDS.forEach(function (k) {
      (state.data[k] ? state.data[k].files : []).forEach(function (n) { if (out.indexOf(n) < 0) out.push(n); });
    });
    return out;
  }

  // Lưu bộ file đang dùng (file mới tải lên, file cũ lấy lại từ bản lưu); các lần lưu chạy lần lượt.
  function saveSet() {
    saveChain = saveChain.then(async function () {
      const names = currentNames();
      const fresh = {};
      names.forEach(function (n) { if (state.unsaved[n]) fresh[n] = state.unsaved[n]; });
      state.unsaved = fresh; // bỏ file không còn dùng
      if (!Object.keys(fresh).length) return;
      setStoreMsg('Đang lưu lên máy chủ…');
      try {
        const m = await store.save(names, fresh, state.saved, function (done, total) {
          setStoreMsg('Đang lưu lên máy chủ ' + done + '/' + total + ' file…');
        });
        state.saved = m;
        Object.keys(fresh).forEach(function (n) { if (state.unsaved[n] === fresh[n]) delete state.unsaved[n]; });
        setStoreMsg('Đã lưu lên máy chủ lúc ' + fmtStamp(m.savedAt) + ', lần sau mở trang sẽ tự nạp lại.');
        await publishShared();
      } catch (err) {
        setStoreMsg('Chưa lưu được lên máy chủ, dữ liệu vẫn dùng được trên trang này.');
        showNotice((err && err.name === 'DataError' ? err.message : 'Không lưu được file lên máy chủ.') + ' Nạp lại file để thử lưu lần nữa.');
      }
    });
    return saveChain;
  }

  async function restoreSaved() {
    busy(true, 'Đang tải bản lưu trên máy chủ…', 0);
    let got = null;
    try {
      got = await store.load(function (done, total) {
        busy(true, 'Đang tải bản lưu trên máy chủ ' + done + '/' + total + ' file…', total ? done / total : 0);
      });
    } catch (err) {
      busy(false);
      setStoreMsg('Không tải được bản lưu trên máy chủ.');
      showNotice((err && err.name === 'DataError' ? err.message : 'Không tải được bản lưu trên máy chủ.') + ' Tải lại trang để thử lại, hoặc nạp file.');
      return;
    }
    busy(false);
    if (!got) { setStoreMsg('Chưa có bản lưu trên máy chủ. Nạp file xong sẽ tự lưu.'); return; }
    if (currentNames().length) return; // người dùng đã tự nạp file trong lúc chờ: giữ bản họ vừa nạp
    state.saved = got.manifest;
    if (await loadFiles(got.files, { restored: got.manifest })) {
      setStoreMsg('Nạp từ bản lưu trên máy chủ lúc ' + fmtStamp(got.manifest.savedAt) + '.');
      saveChain = saveChain.then(publishShared);
    }
  }

  // Admin: ghi bản xem cho các tài khoản được bật, chỉ khi số liệu trên trang đúng là bộ file đã lưu (không lẫn file chưa lưu).
  async function publishShared() {
    const m = state.saved;
    if (!m || Object.keys(state.unsaved).length || currentNames().slice().sort().join('\n') !== m.files.map((f) => f.name).sort().join('\n')) return;
    try {
      await store.saveShared(m.savedAt, function () {
        const kinds = {};
        FILE_KINDS.forEach(function (k) { if (state.data[k]) kinds[k] = pr.packCompanies(state.data[k].companies); });
        return kinds;
      });
      if (state.saved === m) setStoreMsg(state.storeMsg + ' Các tài khoản được bật "Xem số liệu có sẵn" đang xem đúng bộ này.');
    } catch (err) {
      showNotice('Chưa cập nhật được số liệu cho các tài khoản khác. ' + (err && err.name === 'DataError' ? err.message : '') + ' Tải lại trang để thử lại.');
    }
  }

  // Tài khoản thường: bản xem do admin ghi. Không được bật / chưa có bản nào → như cũ, tự nạp file.
  async function loadShared() {
    busy(true, 'Đang tải số liệu xếp hạng…', 0.3);
    let got = null;
    try {
      got = await new VST.PowerrankStore().loadShared();
    } catch (err) {
      busy(false);
      setStoreMsg('Không tải được số liệu có sẵn.');
      showNotice((err && err.name === 'DataError' ? err.message : 'Không tải được số liệu có sẵn.') + ' Tải lại trang để thử lại.');
      return;
    }
    const kinds = got ? FILE_KINDS.filter((k) => got.kinds[k] && got.kinds[k].rows.length) : [];
    if (!kinds.length) { busy(false); return; }
    kinds.forEach(function (k) {
      state.data[k] = { companies: pr.unpackCompanies(got.kinds[k], k), files: [], shared: got.savedAt, result: null };
      if (k !== 'sec') rescore(k);
    });
    $('pr-file-label').parentElement.classList.remove('btn-primary'); // có số liệu rồi: nút nạp file chỉ còn là lựa chọn thêm
    busy(false);
    const ranked = kinds.filter((k) => k !== 'sec');
    switchKind(!ranked.length || ranked.indexOf(state.kind) >= 0 ? state.kind : ranked[0]);
    loadPrices(false);
  }

  function setStoreMsg(text) {
    state.storeMsg = text;
    renderInfo();
  }

  // Chỉ tiêu bắt buộc không có ở bất kỳ mã nào (đã ghép mọi file cùng loại).
  function missingFields(kind, companies) {
    return pr.MODELS[kind].FIELDS.filter(function (f) {
      if (f.optional) return false;
      if (f.key === 'shares') return !companies.some((c) => c.shares != null);
      if (kind === 'bank' && f.key === 'npl') return !companies.some((c) => c.v.npl || c.v.npl3 || c.v.npl4 || c.v.npl5);
      return !companies.some((c) => c.v[f.key]);
    }).map((f) => f.label);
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

  function scoredSymbols() {
    const out = [];
    KINDS.forEach(function (k) {
      const d = state.data[k];
      if (d && d.result) d.result.rows.forEach((r) => { if (out.indexOf(r.symbol) < 0) out.push(r.symbol); });
    });
    return out;
  }

  async function loadPrices(force) {
    const all = scoredSymbols();
    if (!all.length) return;
    const token = ++state.priceToken;
    const symbols = all.filter((s) => force || state.prices[s] == null);
    if (!symbols.length) { renderInfo(); scheduleSnowSave(); return; }
    $('pr-reprice').disabled = true;
    const prices = force ? {} : Object.assign({}, state.prices);
    let failed = 0;
    try {
      // Nhanh: giá đóng cửa cả 3 sàn trong 3 lệnh (chỉ khi phiên mới nhất đã có số liệu cả sàn),
      // mã còn thiếu (hoặc đang trong phiên) mới tải nến từng mã như cũ.
      renderInfo('Đang tải giá cả sàn…');
      const snap = await snapshotPrices();
      if (token !== state.priceToken) return;
      const rest = symbols.filter(function (s) {
        if (snap[s] > 0) { prices[s] = snap[s]; return false; }
        return true;
      });
      const res = rest.length ? await source.getHistoryBatch(rest, PRICE_TF, function (done, total) {
        if (token === state.priceToken) renderInfo('Đang tải giá ' + done + '/' + total + ' mã…');
      }) : {};
      if (token !== state.priceToken) return;
      rest.forEach(function (s) {
        const bars = res[s] && res[s].bars;
        const last = bars && bars.length ? bars[bars.length - 1] : null;
        if (last && last.close > 0) prices[s] = last.close;
        else failed++;
      });
      state.prices = prices;
      state.pricedAt = Date.now();
      savePriceCache();
      KINDS.forEach(rescore);
      refresh();
      scheduleSnowSave();
      if (rest.length && failed === symbols.length) showNotice('Không tải được giá cổ phiếu, phần định giá tạm tính 0 điểm. ' + messageOf((res[rest[0]] || {}).error));
    } catch (err) {
      if (token === state.priceToken) { showNotice(messageOf(err)); scheduleSnowSave(); }
    } finally {
      if (token === state.priceToken) {
        $('pr-reprice').disabled = false;
        renderInfo();
      }
    }
  }

  // Giá đóng cửa phiên mới nhất của mọi mã 3 sàn (VST.MarketSnapshotSource, 3 lệnh). Chỉ dùng khi phiên cuối của nến
  // VN-Index đã có số liệu cả sàn (sau giờ đóng cửa / ngoài phiên); đang trong phiên thì trả {} để tải nến từng mã (giá mới nhất).
  async function snapshotPrices() {
    try {
      const bars = await source.getHistory('VNINDEX', PRICE_TF);
      const last = bars && bars.length ? bars[bars.length - 1] : null;
      if (!last) return {};
      const date = new Date((last.time + 7 * 3600) * 1000).toISOString().slice(0, 10);
      const day = await snapshot.getDay(date);
      const out = {};
      Object.keys((day && day.rows) || {}).forEach(function (s) {
        const r = day.rows[s];
        if (r && r.close > 0) out[s] = r.close;
      });
      return out;
    } catch (e) {
      return {}; // lỗi: tải từng mã như cũ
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

  function rescore(kind) {
    const d = state.data[kind];
    if (!d) return;
    try {
      d.result = pr.score(d.companies, Object.assign({}, KCFG[kind], {
        kind: kind, prices: state.prices, macro: state.macro, ivFactor: state.ivFactor[kind],
      }));
    } catch (err) {
      d.result = null;
      showNotice(err.message);
    }
  }

  function renderTabs() {
    KINDS.forEach(function (k) {
      const d = state.data[k];
      const b = $('pr-tabs').querySelector('button[data-kind="' + k + '"] .count');
      b.textContent = d && d.result ? ' (' + d.result.rows.length + ')' : '';
    });
  }

  function watchSet() { return new Set(VST.watchStore ? VST.watchStore.list() : []); }
  // Mã đang nắm theo Nhật ký lệnh (js/journal-holds.js); null khi chưa có sổ hoặc đang tải.
  function heldSet() { const m = VST.journalHolds && VST.journalHolds.get(); return new Set(m ? Object.keys(m).filter((s) => m[s].side > 0) : []); }
  if (VST.journalHolds) VST.journalHolds.onChange(function () { if (cur() && cur().result) { buildScopes(); render(); } });

  function buildScopes() {
    const d = cur();
    const v = view();
    if (!d || !d.result) {
      $('pr-scope').innerHTML = '<option value="">Toàn bộ</option>';
      return;
    }
    const rows = d.result.rows;
    const count = (f) => rows.filter(f).length;
    const ex = ['HOSE', 'HNX', 'UPCoM'].filter((e) => count((r) => r.exchange === e));
    const opt = (val, label, n) => '<option value="' + esc(val) + '">' + esc(label) + ' (' + n + ' mã)</option>';
    // Danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật; js/watch-store.js): mã có trong file đang xem.
    const wset = watchSet(), nw = count((r) => wset.has(r.symbol)), hset = heldSet(), nh = count((r) => hset.has(r.symbol));
    let html = opt('', state.kind === 'bank' ? 'Toàn bộ ngân hàng' : 'Toàn thị trường', rows.length) +
      (nw ? opt('watch', '★ Danh mục theo dõi', nw) : '') +
      (nh ? opt('held', '● Mã đang nắm', nh) : '') +
      '<optgroup label="Theo sàn">' + ex.map((e) => opt('ex:' + e, 'Sàn ' + e, count((r) => r.exchange === e))).join('') + '</optgroup>';
    if (state.kind === 'corp') {
      const sectors = Object.keys(d.result.industries).sort((a, b) => a.localeCompare(b, 'vi'));
      html += '<optgroup label="Theo ngành">' + sectors.map((s) => opt('s:' + s, s, d.result.industries[s].count)).join('') + '</optgroup>';
    }
    $('pr-scope').innerHTML = html;
    if (!$('pr-scope').querySelector('option[value="' + cssEsc(v.scope) + '"]')) v.scope = '';
    $('pr-scope').value = v.scope;
  }

  function renderInfo(progressText) {
    const d = cur();
    if (!d || !d.result) {
      const other = KINDS.find((k) => k !== state.kind && state.data[k]);
      $('pr-info').innerHTML = state.kind === 'bank'
        ? 'Chưa có dữ liệu ngân hàng. Nạp file FiinPro mẫu ngân hàng (có thể chọn 2 file cùng lúc).'
        : 'Chưa có dữ liệu doanh nghiệp. Nạp file FiinPro mẫu "DE - Doanh nghiệp".';
      if (other) $('pr-info').innerHTML += ' Tab ' + esc(pr.MODELS[other].label) + ' đã có dữ liệu.';
      $('pr-info').innerHTML += '<br>' + secNote() + esc(storeNote());
      return;
    }
    const r = d.result;
    const per = r.period;
    const flags = r.rows.reduce(function (a, x) { Object.keys(x.flags).forEach((k) => { a[k] = (a[k] || 0) + 1; }); return a; }, {});
    const ex = r.excluded.reduce(function (a, x) { a[x.reason] = (a[x.reason] || 0) + 1; return a; }, {});
    const parts = [
      '<b>' + r.rows.length + '</b> ' + (state.kind === 'bank' ? 'ngân hàng' : 'mã') + ' được chấm',
      'năm ' + (per.year - 3) + '–' + per.year + (per.quarter ? ' + 4 quý đến <b>' + pr.quarterLabel(per.quarter) + '</b>' : ''),
    ];
    const notes = [];
    if (ex.sector) notes.push(ex.sector + ' mã ngân hàng/bảo hiểm chấm ở tab riêng hoặc chưa chấm');
    if (ex.noData) notes.push(ex.noData + ' mã không có số liệu ' + (state.kind === 'bank' ? 'thu nhập hoạt động' : 'doanh thu (quỹ ETF, công ty chứng khoán…)'));
    if (ex.unlisted) notes.push(ex.unlisted + ' ngân hàng chưa niêm yết (OTC) không chấm');
    if (flags.annualOnly) notes.push(flags.annualOnly + ' mã không có số quý, chỉ dùng 4 năm');
    if (flags.stale) notes.push(flags.stale + ' mã chậm 1 quý');
    if (flags.niEstimated) notes.push('LNST các năm file thiếu được ước từ LNTT');
    let price;
    if (progressText) price = progressText;
    else if (flags.noPrice) price = flags.noPrice + ' mã chưa có giá (định giá 0 điểm)';
    else price = 'giá cập nhật lúc ' + fmtClock(state.pricedAt || Date.now());
    $('pr-info').innerHTML = esc(d.shared ? 'Số liệu có sẵn, cập nhật lúc ' + fmtStamp(d.shared) : d.files.join(', ')) + '<br>' + parts.join(' · ') + '<br>' +
      (notes.length ? esc(notes.join('; ')) + '.<br>' : '') + esc(price) + '.<br>' + secNote() + esc(storeNote());
  }
  // Số công ty chứng khoán đang có (không chấm điểm): nói rõ dùng vào việc gì.
  function secNote() {
    const d = state.data.sec;
    if (!d) return '';
    const q = d.companies.reduce(function (m, c) { Object.keys(c.v.ni || c.v.rev || {}).forEach((k) => { if (/Q/.test(k) && k > m) m = k; }); return m; }, '');
    return '<b>' + d.companies.length + '</b> công ty chứng khoán' + (q ? ', số tới Q' + q.slice(5) + '/' + q.slice(0, 4) : '') + ': chỉ dùng cho mục Nền cơ bản trong báo cáo kỹ thuật, gõ mã ở ô Tìm mã.<br>';
  }

  // Dòng cuối khung thông tin: admin = trạng thái bản lưu; tài khoản khác = chỉ đọc trên trình duyệt.
  function storeNote() {
    if (store) return state.storeMsg || 'Nạp file xong sẽ tự lưu lên máy chủ (chỉ tài khoản quản trị).';
    const d = cur();
    if (d && d.shared) return 'Mở trang là có số liệu, không cần nạp file. File bạn tự nạp chỉ dùng trên trình duyệt này, tải lại trang sẽ về số liệu có sẵn.';
    if (state.storeMsg) return state.storeMsg;
    return 'File bạn nạp chỉ được đọc trên trình duyệt, không gửi lên máy chủ và không lưu lại. Tải lại trang là mất.';
  }

  // ---------- Mã chưa có trong bảng xếp hạng (js/powerrank-any.js): chỉ lấy báo cáo kỹ thuật, không trộn vào thứ hạng ----------

  function indexOf(sym) { return INDICES.find((x) => x.symbol === sym) || null; }
  function companyOf(sym) {
    for (const k of ['sec'].concat(KINDS)) {
      const c = state.data[k] && state.data[k].companies.find((x) => x.symbol === sym);
      if (c) return c;
    }
    return null;
  }
  function renderAny(rows) {
    const box = $('pr-any');
    if (!state.search) {
      box.innerHTML = '<p class="pr-any-t">Lấy báo cáo kỹ thuật không cần file: gõ mã bất kỳ, hoặc chọn chỉ số.</p><div class="pr-scr-chips">' +
        INDICES.map((x) => '<button type="button" class="btn btn-sm" data-any-tech="' + esc(x.symbol) + '">' + esc(x.name) + '</button>').join('') + '</div>';
      return;
    }
    const shown = {}, scored = {}, files = {};
    (rows || visibleRows(columns())).forEach((r) => { shown[r.symbol] = true; });
    KINDS.forEach(function (k) {
      const d = state.data[k];
      if (!d) return;
      d.companies.forEach((c) => { files[c.symbol] = c; });
      if (d.result) d.result.rows.forEach((r) => { scored[r.symbol] = k; });
    });
    const sec = {};
    if (state.data.sec) state.data.sec.companies.forEach((c) => { sec[c.symbol] = true; files[c.symbol] = files[c.symbol] || c; });
    const res = VST.prAny.find(state.search, { info: VST.universe && VST.universe.info, names: VST.companyNames ? VST.companyNames.all() : {},
      indices: INDICES, shown: shown, scored: scored, files: files }, ANY_MAX);
    if (!res.items.length) { box.innerHTML = Object.keys(shown).length ? '' : '<p class="pr-any-t">Không có mã hay chỉ số nào khớp "' + esc(state.search) + '".</p>'; return; }
    box.innerHTML = '<p class="pr-any-t"><b>Ngoài bảng xếp hạng đang hiện</b>' + (res.items.some((x) => x.index || x.listed) ? ', vẫn lấy được báo cáo kỹ thuật' : '') + ':</p><ul class="pr-any-list">' + res.items.map(function (x) {
      const note = x.kind ? (x.kind !== state.kind ? 'Đã chấm điểm ở tab ' + pr.MODELS[x.kind].label : 'Đã chấm điểm, đang bị Phạm vi hoặc Bộ lọc nhanh ẩn đi') : x.index ? '' : sec[x.symbol] ? 'Có nền cơ bản từ file FiinPro, không xếp hạng' : 'Chưa có xếp hạng';
      const flat = !x.index && !x.listed; // OTC, chưa niêm yết
      return '<li' + (x.index || flat ? '' : ' data-sym="' + esc(x.symbol) + '"') + '><div><b>' + esc(x.index ? x.name : x.symbol) + '</b> <span>' + esc((x.index ? ['Chỉ số'] : [x.name, x.exchange, x.sector]).filter(Boolean).join(' · ')) + '</span>' +
        (flat ? '<small>Chưa niêm yết nên không có giá, không có đồ thị để làm báo cáo kỹ thuật</small>' : note ? '<small>' + esc(note) + '</small>' : '') + '</div>' +
        (x.kind ? '<button type="button" class="btn btn-sm" data-any-rank="' + esc(x.symbol) + '" data-kind="' + x.kind + '">Xem xếp hạng</button>' : '') +
        (flat ? '' : '<button type="button" class="btn btn-sm btn-primary" data-any-tech="' + esc(x.symbol) + '">Báo cáo kỹ thuật</button>') + '</li>';
    }).join('') + '</ul>' + (res.more ? '<p class="pr-any-t">Còn ' + res.more + ' mã nữa, gõ thêm để thu hẹp.</p>' : '');
  }
  // Mã đã chấm nhưng nằm ở tab kia hoặc đang bị lọc ẩn: đưa về đúng tab, bỏ phạm vi và bộ lọc nhanh, chọn mã.
  function showRanked(sym, kind) {
    if (kind !== state.kind) switchKind(kind);
    view().scope = '';
    scrState.filter = {};
    saveScreen(); savePrefs(); fillScreen(); buildScopes();
    select(sym, true);
  }

  function visibleRows(cols) {
    const d = cur();
    if (!d || !d.result) return [];
    let rows = d.result.rows;
    const sc = view().scope;
    if (sc === 'watch') { const w = watchSet(); rows = rows.filter((r) => w.has(r.symbol)); }
    else if (sc === 'held') { const w = heldSet(); rows = rows.filter((r) => w.has(r.symbol)); }
    else if (sc.indexOf('ex:') === 0) rows = rows.filter((r) => r.exchange === sc.slice(3));
    else if (sc.indexOf('s:') === 0) rows = rows.filter((r) => r.sector === sc.slice(2));
    if (state.search) {
      // Mã bắt đầu bằng chữ gõ, hoặc (từ 3 ký tự) tên doanh nghiệp chứa chữ gõ, không dấu: "hoa phat" → HPG.
      const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
      const q = state.search, fq = fold(q);
      rows = rows.filter((r) => r.symbol.indexOf(q) === 0 || (fq.length >= 3 && r.name && fold(r.name).indexOf(fq) >= 0));
    }
    rows = scr.apply(rows, scrState.filter);
    const sort = view().sort;
    const col = cols.find((c) => c.key === sort.key) || cols[0];
    const dir = col.key === sort.key ? sort.dir : 1;
    return rows.slice().sort(function (a, b) {
      const x = col.get(a), y = col.get(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0) || a.rank - b.rank;
      if (col.text) return dir * String(x).localeCompare(String(y), 'vi') || a.rank - b.rank;
      return dir * (x - y) || a.rank - b.rank;
    });
  }

  // ---------- Bộ lọc nhanh, bộ lọc đã lưu, so sánh mã, xuất CSV ----------

  function bindScreen() {
    $('pr-scr-presets').innerHTML = scr.PRESETS.map((p, i) => '<button type="button" class="btn btn-sm" data-preset="' + i + '" title="' +
      esc(scr.describe(p.f)) + '">' + esc(p.name) + '</button>').join('');
    $('pr-scr-fields').innerHTML = scr.FIELDS.map(function (d) {
      if (d.type === 'flag') return '<label class="pr-scr-flag"><input type="checkbox" data-f="' + d.key + '"> ' + esc(d.label) + '</label>';
      return '<label class="form-field"><span>' + esc(d.label) + '</span><input class="input" type="text" inputmode="decimal" data-f="' + d.key + '"></label>';
    }).join('');
    const setFilter = function (f) {
      scrState.filter = scr.clean(f);
      saveScreen();
      fillScreen();
      state.shown = PAGE_SIZE;
      render();
    };
    $('pr-scr-presets').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-preset]');
      if (b) setFilter(scr.PRESETS[+b.dataset.preset].f);
    });
    $('pr-scr-fields').addEventListener('change', function () {
      const f = {};
      Array.prototype.forEach.call(this.querySelectorAll('[data-f]'), function (inp) {
        f[inp.dataset.f] = inp.type === 'checkbox' ? inp.checked : inp.value;
      });
      setFilter(f);
    });
    $('pr-scr-clear').addEventListener('click', function () { setFilter({}); });
    $('pr-scr-save').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('pr-scr-name').value.trim();
      if (!name) { $('pr-scr-name').focus(); return; }
      if (scr.isEmpty(scrState.filter)) { showNotice('Chưa có tiêu chí lọc nào để lưu.'); return; }
      scrState.saved = scr.saved.save(scrState.saved, name, scrState.filter);
      $('pr-scr-name').value = '';
      saveScreen();
      fillScreen();
    });
    $('pr-scr-saved').addEventListener('click', function (e) {
      const x = e.target.closest('button[data-del]');
      if (x) { scrState.saved = scr.saved.remove(scrState.saved, x.dataset.del); saveScreen(); fillScreen(); return; }
      const b = e.target.closest('button[data-saved]');
      const it = b && scrState.saved.find((s) => s.name === b.dataset.saved);
      if (it) setFilter(it.f);
    });
    $('pr-csv').addEventListener('click', exportCsv);
    $('pr-cmp-form').addEventListener('submit', function (e) {
      e.preventDefault();
      scrState.cmp = scr.parseSymbols(cmpByName($('pr-cmp-input').value));
      saveScreen();
      renderCompare();
    });
    $('pr-cmp-add').addEventListener('click', function () {
      if (!state.selected) { showNotice('Chọn một mã trong bảng trước.'); return; }
      scrState.cmp = scr.parseSymbols(scrState.cmp.filter((s) => s !== state.selected).concat(state.selected).slice(-scr.MAX_CMP).join(','));
      saveScreen();
      renderCompare();
    });
    $('pr-cmp-out').addEventListener('click', function (e) {
      const x = e.target.closest('button[data-cmp-del]');
      if (x) { scrState.cmp = scrState.cmp.filter((s) => s !== x.dataset.cmpDel); saveScreen(); renderCompare(); return; }
      const a = e.target.closest('button[data-cmp-sym]');
      if (a) select(a.dataset.cmpSym, true);
    });
    if (!scr.isEmpty(scrState.filter)) $('pr-scr').open = true;
    fillScreen();
  }

  function fillScreen() {
    const f = scrState.filter;
    Array.prototype.forEach.call($('pr-scr-fields').querySelectorAll('[data-f]'), function (inp) {
      if (inp.type === 'checkbox') inp.checked = !!f[inp.dataset.f];
      else inp.value = f[inp.dataset.f] != null ? String(f[inp.dataset.f]).replace('.', ',') : '';
    });
    $('pr-scr-on').textContent = scr.isEmpty(f) ? '' : '· đang lọc';
    $('pr-scr-saved').innerHTML = scrState.saved.length ? '<span class="dim">Bộ lọc của tôi:</span>' + scrState.saved.map((s) =>
      '<span class="pr-scr-item"><button type="button" class="btn btn-sm" data-saved="' + esc(s.name) + '" title="' + esc(scr.describe(s.f)) + '">' + esc(s.name) + '</button>' +
      '<button type="button" class="btn btn-sm pr-scr-x" data-del="' + esc(s.name) + '" aria-label="Xóa bộ lọc ' + esc(s.name) + '">×</button></span>').join('') : '';
    $('pr-cmp-input').value = scrState.cmp.join(', ');
  }

  // Ô So sánh: phần (ngăn bằng dấu phẩy) không phải mã có trong file đã nạp mà khớp tên doanh nghiệp thì đổi ra mã ("hoa phat, hoa sen" → HPG, HSG).
  function cmpByName(text) {
    const d = cur(), rows = d && d.result ? d.result.rows : [];
    if (!rows.length) return text;
    const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const have = {};
    rows.forEach((r) => { have[r.symbol] = true; });
    return String(text || '').split(/[,;]+/).map(function (part) {
      const t = part.trim(), code = t.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!t || have[code] || fold(t).length < 3) return t;
      const q = ' ' + fold(t);
      const hit = rows.filter((r) => r.name && (' ' + fold(r.name)).indexOf(q) >= 0).sort((a, b) => a.rank - b.rank)[0];
      return hit ? hit.symbol : t;
    }).join(', ');
  }

  function renderCompare() {
    const out = $('pr-cmp-out');
    $('pr-cmp-input').value = scrState.cmp.join(', ');
    const d = cur();
    if (!scrState.cmp.length) { out.innerHTML = ''; return; }
    if (!d || !d.result) { out.innerHTML = '<p class="state-msg is-empty">Nạp file FiinPro để so sánh.</p>'; return; }
    const c = scr.compare(d.result.rows, scrState.cmp, model().GROUPS);
    const miss = c.missing.length ? '<p class="dim">Không có trong tab ' + (state.kind === 'bank' ? 'Ngân hàng' : 'Doanh nghiệp') + ': ' + esc(c.missing.join(', ')) + '</p>' : '';
    if (!c.symbols.length) { out.innerHTML = miss; return; }
    const f = { int: (v) => String(v), d1: (v) => fmtNum(v, 1), d2: (v) => fmtNum(v, 2), mark: fmtMark,
      pct: (v) => (v > 0 ? '+' : '') + fmtNum(v * 100, 1) + '%' };
    out.innerHTML = miss + '<div class="table-scroll"><table class="board pr-cmp-table"><thead><tr><th>Chỉ tiêu</th>' +
      c.symbols.map((s, i) => '<th class="num"><button type="button" class="pr-sym" data-cmp-sym="' + esc(s) + '">' + esc(s) + '</button>' +
        '<button type="button" class="pr-scr-x" data-cmp-del="' + esc(s) + '" aria-label="Bỏ ' + esc(s) + '">×</button>' +
        '<small class="dim">' + esc(c.info[i].exchange || '') + '</small></th>').join('') + '</tr></thead><tbody>' +
      c.rows.map((r) => '<tr><td>' + esc(r.label) + '</td>' + r.values.map((v, i) =>
        '<td class="num' + (i === r.best ? ' pr-cmp-best' : '') + '">' + (v == null ? '–' : f[r.fmt](v)) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div><p class="form-hint">Ô tô đậm là mã tốt nhất ở chỉ tiêu đó (điểm, tiềm năng cao hơn; P/E, P/B, hạng thấp hơn).</p>';
  }

  function exportCsv() {
    const cols = columns();
    const rows = visibleRows(cols);
    if (!rows.length) return;
    const csvCols = cols.map(function (c) {
      if (c.key === 'iv') return { label: 'Giá trị nội tại (nghìn đồng)', get: c.get };
      if (c.key === 'price') return { label: 'Giá (nghìn đồng)', get: c.get };
      return { label: c.label, get: c.get };
    });
    const blob = new Blob([scr.toCsv(rows, csvCols)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'XepHang_' + (state.kind === 'bank' ? 'NganHang' : 'DoanhNghiep') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function renderHead(cols) {
    const sort = view().sort;
    $('pr-head').innerHTML = '<tr>' + cols.map(function (c) {
      const on = sort.key === c.key;
      const arrow = on ? (sort.dir > 0 ? ' ▲' : ' ▼') : '';
      const cls = [c.text ? '' : 'num', c.wide ? 'scan-sector' : '', on ? 'sorted' : ''].filter(Boolean).join(' ');
      return '<th class="' + cls + '" data-sort="' + c.key + '" aria-sort="' + (on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none') +
        '"><button type="button">' + esc(c.label) + arrow + '</button></th>';
    }).join('') + '</tr>';
  }

  function render() {
    const cols = columns();
    renderHead(cols);
    const d = cur();
    if (!d || !d.result) {
      renderAny([]);
      $('pr-summary').textContent = 'Chưa có dữ liệu xếp hạng.';
      $('pr-list').innerHTML = '<tr><td colspan="' + cols.length + '" class="dim center pr-empty">Bấm "Nạp file FiinPro" để chấm điểm ' +
        (state.kind === 'bank' ? 'ngân hàng' : 'doanh nghiệp') + '. Báo cáo kỹ thuật thì không cần file, gõ mã ở ô Tìm mã.</td></tr>';
      $('pr-more').hidden = true;
      return;
    }
    const rows = visibleRows(cols);
    renderAny(rows);
    const shown = rows.slice(0, state.shown);
    const scopeLabel = $('pr-scope').selectedOptions[0] ? $('pr-scope').selectedOptions[0].textContent.replace(/ \(\d+ mã\)$/, '') : '';
    $('pr-summary').innerHTML = '<b>' + rows.length + '</b> mã · ' + esc(scopeLabel) +
      (state.search ? ' · tìm "' + esc(state.search) + '"' : '') +
      (scr.isEmpty(scrState.filter) ? '' : ' · lọc: ' + esc(scr.describe(scrState.filter))) +
      ' · thang tổng điểm 0–100, vĩ mô ' + fmtNum(state.macro, 2) + '/10';
    if (!rows.length) {
      $('pr-list').innerHTML = '<tr><td colspan="' + cols.length + '" class="dim center pr-empty">Bảng xếp hạng không có mã nào khớp.</td></tr>';
    } else {
      $('pr-list').innerHTML = shown.map(function (x) {
        return '<tr data-symbol="' + esc(x.symbol) + '"' + (x.symbol === state.selected ? ' class="active"' : '') + '>' +
          cols.map(function (c) {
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
    $('pr-csv').disabled = !rows.length;
    $('pr-more').hidden = rows.length <= shown.length;
    $('pr-more').textContent = 'Hiện thêm (' + (rows.length - shown.length) + ' mã)';
  }

  function select(sym, scroll) {
    state.selected = sym;
    state.noteEditing = null;
    if (state.reviewOpen) loadNotes(sym);
    render();
    renderDetail();
    if (!scroll) return;
    if (window.matchMedia('(min-width: 1200px) and (min-height: 560px)').matches) $('pr-detail').scrollTop = 0; // cột chi tiết tự cuộn
    else if (window.matchMedia('(max-width: 999px)').matches) $('pr-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderDetail() {
    const box = $('pr-detail');
    const d = cur();
    const r = d && d.result;
    const x = r && state.selected ? r.rows.find((y) => y.symbol === state.selected) : null;
    if (!x) {
      // Chưa chọn mã: ô gợi ý (chỉ hiện khi màn rộng chia 3 cột, xem CSS .pr-detail.empty).
      // Chưa nạp file: 3 bước sử dụng.
      box.hidden = false;
      box.classList.add('empty');
      box.innerHTML = r ? '<p class="pr-dempty">Nhấn vào một dòng trong bảng xếp hạng để xem điểm từng tiêu chí, nhấn vào mã để mở hồ sơ doanh nghiệp.</p>'
        : '<ol class="pr-steps">' +
          '<li><b>Nạp file FiinPro</b><span>Doanh nghiệp hoặc ngân hàng, chọn nhiều file một lúc được. Xem "Mẫu xuất FiinPro cần có".</span></li>' +
          '<li><b>Chỉ cần báo cáo kỹ thuật?</b><span>Không cần file: gõ mã hoặc VNINDEX vào ô Tìm mã rồi bấm "Báo cáo kỹ thuật".</span></li>' +
          '<li><b>Chọn một mã</b><span>Nhấn vào mã trong bảng xếp hạng để mở hồ sơ doanh nghiệp, nhấn vào dòng để xem điểm từng tiêu chí.</span></li>' +
          '<li><b>Đánh giá, định giá, báo cáo</b><span>Nút trong khung chi tiết: đoạn đánh giá, định giá cơ bản (DCF, P/E, P/B…), xuất PDF / Word.</span></li>' +
          '</ol>';
      renderReview();
      renderValuation();
      return;
    }
    box.classList.remove('empty');
    const M = model();
    const W = KCFG[state.kind].weights;
    const wOf = (id) => (W[id] != null ? W[id] : M.otherWeight || 0);
    const bank = state.kind === 'bank';
    const flags = [];
    if (x.flags.stale) flags.push('Số liệu chậm 1 quý so với phần lớn thị trường.');
    if (x.flags.annualOnly) flags.push('Không có số quý: chỉ dùng 4 năm tài chính.');
    if (x.flags.niEstimated) flags.push('LNST các năm file thiếu được ước từ LNTT × tỷ lệ LNST/LNTT gần nhất.');
    if (x.flags.noPrice) flags.push('Chưa có giá: tiêu chí định giá tạm 0 điểm.');
    if (x.flags.noShares) flags.push('Thiếu số cổ phiếu lưu hành: không tính được định giá.');
    if (x.flags.niParentEst) flags.push('LNST công ty mẹ ước tính: LNST × (1 − lợi ích cổ đông không kiểm soát / VCSH).');
    if (x.missing) flags.push(x.missing + ' tiêu chí thiếu dữ liệu (0 điểm).');
    const groups = M.GROUPS.map(function (g) {
      const v = x.groups[g.id];
      const pct = v == null ? 0 : v * 10;
      return '<div class="pr-gbar"><span>' + esc(g.label) + '</span><div class="pr-gtrack"><i class="' + markClass(v) +
        '" style="width:' + pct.toFixed(0) + '%"></i></div><b class="' + markClass(v) + '">' + (v == null ? '–' : fmtNum(v, 1)) + '</b></div>';
    }).join('');
    const crit = M.GROUPS.map(function (g) {
      const items = M.CRITERIA.filter((c) => c.group === g.id).map(function (c) {
        const m = x.marks[c.id];
        const baseLabel = c.kind === 'industry' || c.kind === 'fixed' ? 'mốc 10đ ' : (c.id === 'iv' ? 'nội tại ' : (bank ? 'TB ' : 'ngành '));
        let xv = fmtVal(m.x, c.fmt), bv = fmtVal(m.base, c.fmt);
        if (c.id === 'intc' && m.mark === 10 && m.x == null) xv = 'không vay';
        const w = fmtNum(wOf(c.id) * 100, 1) + '%';
        return '<tr><td>' + esc(c.label) + '</td><td class="num">' + xv + '</td><td class="num dim">' +
          (m.base == null ? '–' : '<small>' + baseLabel + '</small>' + bv) + '</td><td class="num ' + markClass(m.mark) + '" title="Trọng số ' + w + '"><b>' +
          (m.mark == null ? '0*' : m.mark) + '</b></td><td class="num dim pr-w">' + w + '</td></tr>';
      }).join('');
      return '<tr class="pr-ghead"><th colspan="5">' + esc(g.label) + '</th></tr>' + items;
    }).join('');
    const per = (q) => (q ? pr.quarterLabel(q) : '');
    box.innerHTML =
      '<div class="pr-dhead">' +
        '<div><h2>' + esc(x.symbol) + ' <small class="dim">' + esc(x.exchange) + '</small></h2>' +
        '<p class="dim pr-dname">' + esc(x.name) + ' · ' + esc(x.sector) + '</p></div>' +
        '<div class="pr-dact"><button type="button" class="btn btn-sm btn-primary" data-action="profile">Hồ sơ</button>' +
        '<button type="button" class="btn btn-sm" data-action="review">Đánh giá</button>' +
        '<button type="button" class="btn btn-sm" data-action="valuation">Định giá cơ bản</button>' +
        '<button type="button" class="btn btn-sm" data-action="close" aria-label="Đóng">×</button></div>' +
      '</div>' +
      '<div class="pr-dscore"><b class="' + totalClass(x.total) + '">' + fmtNum(x.total, 1) + '</b><span>/100</span>' +
        '<p class="dim">Hạng ' + x.rank + '/' + r.rows.length + (bank ? '' : ' · trong ngành ' + x.sectorRank + '/' + x.sectorCount) + '</p></div>' +
      (flags.length ? '<ul class="pr-dflags">' + flags.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
      '<div class="pr-groups">' + groups + '</div>' +
      snowHtml(x) +
      '<p class="form-hint">Giá ' + (x.price ? fmtNum(x.price, 2) : '–') + ' · giá trị nội tại ' + (x.iv ? fmtNum(x.iv / 1000, 2) : '–') +
        ' (nghìn đồng) · EPS ' + (x.eps != null ? fmtNum(x.eps, 0) : '–') + ' · BVPS ' + (x.bvps != null ? fmtNum(x.bvps, 0) : '–') + ' đồng' +
        (x.ttmEnd ? ' · TTM đến ' + per(x.ttmEnd) : '') + '</p>' +
      '<div class="table-scroll"><table class="board pr-crit"><thead><tr><th>Tiêu chí</th><th class="num">Mã</th><th class="num">So với</th>' +
        '<th class="num">Điểm</th><th class="num pr-w">Trọng số</th></tr></thead><tbody>' + crit +
        '<tr class="pr-ghead"><th colspan="5">Vĩ mô</th></tr><tr><td>Điểm vĩ mô (nhập tay)</td><td class="num">–</td><td class="num dim">–</td>' +
        '<td class="num ' + markClass(state.macro) + '"><b>' + fmtNum(state.macro, 2) + '</b></td><td class="num dim pr-w">' + fmtNum((W.macro || 0) * 100, 1) + '%</td></tr>' +
      '</tbody></table></div>' +
      '<p class="form-hint">Giá trị của mã là trung bình 4 năm tài chính gần nhất và 12 tháng gần nhất (khoản mục cân đối lấy quý gần nhất). ' +
        'Điểm = 5 ± chênh lệch so với ' + (bank ? 'trung bình các ngân hàng' : 'ngành') + ' × 10, giới hạn 0–10. 0* = thiếu dữ liệu.</p>' +
      (SYMBOL_RE.test(x.symbol) ? '<a class="btn btn-block" href="dashboard.html?symbol=' + encodeURIComponent(x.symbol) + '">Mở biểu đồ ' + esc(x.symbol) + '</a>' : '');
    box.hidden = false;
    renderReview();
    renderValuation();
  }

  // ---------- Đánh giá (đoạn văn tự viết) ----------

  function openReview() {
    state.reviewOpen = true;
    renderReview();
    loadNotes(state.selected);
    const box = $('pr-review');
    if (!box.hidden && !window.matchMedia('(min-width: 1200px) and (min-height: 560px)').matches) {
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ---------- Báo cáo phân tích kỹ thuật chi tiết ----------

  const REPORT_TF = { label: 'Ngày', resolution: 'D', days: cfg.report.days };
  let indexCache = null; // { at, bars } — VN-Index dùng chung cho mọi mã trong vài phút
  let reportToken = 0;

  // Mở lớp phủ ở trạng thái đang tải → số thứ tự lượt (lượt sau mở thì lượt trước bỏ kết quả). Ô loại báo cáo về lựa chọn của người dùng
  // (báo cáo trước có thể đã ép về Kỹ thuật vì mã đó không có định giá).
  function reportStart(label, msg) {
    const token = ++reportToken;
    state.report = null;
    $('pr-report-kind').value = state.reportKind || cfg.report.defaultKind;
    state.reportEdits = {};
    state.reportShown = null;
    $('pr-report-reset').disabled = true;
    $('pr-report-kind').disabled = true;
    $('pr-report-title').textContent = 'Báo cáo ' + label;
    $('pr-report-body').innerHTML = '<p class="pr-report-msg state-msg is-loading">' + esc(msg) + '</p>';
    $('pr-report-print').disabled = true;
    $('pr-report-docx').disabled = true;
    $('pr-report').hidden = false;
    document.documentElement.classList.add('pr-report-open');
    return token;
  }
  function reportReady(rep) {
    const val = rep.valuation;
    state.report = rep;
    // Không có định giá (thiếu số liệu, mã chưa có file, chỉ số) thì chỉ chọn được báo cáo kỹ thuật.
    Array.prototype.forEach.call($('pr-report-kind').options, function (op) { op.disabled = op.value !== 'tech' && !(val && val.fair != null); });
    $('pr-report-kind').disabled = false;
    showReport();
  }
  function reportFailed(err) {
    $('pr-report-body').innerHTML = '<p class="pr-report-msg">' + esc((err && err.message) || 'Không lập được báo cáo. Vui lòng thử lại.') + '</p>';
  }

  async function openReport() {
    const d = cur();
    const sym = state.selected;
    if (!d || !d.result || !sym) return;
    const row = d.result.rows.find((y) => y.symbol === sym);
    const company = d.companies.find((c) => c.symbol === sym);
    const token = reportStart(sym, 'Đang tải dữ liệu giá ' + sym + ' và VN-Index…');
    try {
      const [pair, fr] = await Promise.all([
        loadBars(sym),
        // Khối ngoại: lỗi hoặc không có số liệu thì báo cáo ghi "chưa có dữ liệu".
        foreignSource.getHistory(sym, cfg.report.foreignSessions).catch(() => null),
      ]);
      const bars = pair.bars, idx = pair.index;
      if (token !== reportToken) return;
      // Định giá trong báo cáo dùng giá đóng cửa mới nhất của nến vừa tải (giá trong bảng xếp hạng có thể là giá cũ đã lưu),
      // để tiềm năng tăng giá khớp với "Giá hiện tại" trên báo cáo.
      const rv = currentReview() || pr.review(company, row, d.result, Object.assign({}, cfg.review, { weights: KCFG[state.kind].weights }));
      const rep = buildReport(sym, row, company, bars, idx, { review: rv, foreign: fr && fr.rows, foreignSource: fr && fr.source, texts: state.noteEdits[sym] || null });
      reportReady(rep);
    } catch (err) {
      if (token === reportToken) reportFailed(err);
    }
  }

  // Báo cáo kỹ thuật của mã không cần xếp hạng: mã chưa có trong file, mã chưa chấm (chứng khoán, bảo hiểm), chỉ số. Giá, khối ngoại, P/E, P/B
  // lấy từ nguồn chung của web; mã có trong file FiinPro thì phần cơ bản dùng số của file.
  const INDEX_FOREIGN = { VNINDEX: 'STOCK_HOSE', UPCOM: 'STOCK_UPCOM' }; // dòng tổng khối ngoại cả sàn trong bảng foreigns VNDirect; VN30 không có
  const SIDE_MS = 8000; // số phụ (khối ngoại, P/E, P/B) chậm hơn thì bỏ, không giữ báo cáo lại
  function within(job) { return Promise.race([job, new Promise((res) => setTimeout(() => res(null), SIDE_MS))]).catch(() => null); }
  async function openTechReport(sym) {
    const ix = indexOf(sym), fcode = ix ? INDEX_FOREIGN[sym] : sym;
    const token = reportStart(ix ? ix.name : sym, 'Đang tải dữ liệu giá ' + (ix ? ix.name : sym + ' và VN-Index') + '…');
    const info = !ix && VST.universe ? VST.universe.info[sym] : null, company = ix ? null : companyOf(sym);
    try {
      const say = (t) => { const el = $('pr-report-body').querySelector('.pr-report-msg'); if (token === reportToken && el) el.textContent = t; };
      const [pair, fr, val, ratio, market] = await Promise.all([
        loadBars(sym),
        fcode ? within(foreignSource.getHistory(fcode, cfg.report.foreignSessions)) : null,
        ix ? null : within(fundSource.getValuation(sym)),
        ix ? null : within(fundSource.getRatios(sym)),
        ix ? VST.indexReportData.load(sym, say) : null, // độ rộng, mã kéo đè, ngành, tâm lý, định giá; khối nào lỗi thì tự ghi thiếu
      ]);
      if (token !== reportToken) return;
      const bars = pair.bars, name = (VST.companyNames && VST.companyNames.get(sym)) || (company && company.name) || '';
      reportReady(VST.techReport.analyze(bars, {
        symbol: ix ? ix.name : sym, code: sym, isIndex: !!ix, name: ix ? 'Chỉ số ' + ix.name : name,
        exchange: info ? VST.exchanges.NAMES[info.exchange] : (company && company.exchange) || '',
        index: sym === cfg.report.indexSymbol ? null : pair.index, company: company, brand: cfg.report.brand, cfg: cfg.report,
        foreign: fr && fr.rows, foreignSource: fr && fr.source, market: market, fund: ix || !bars.length ? null : VST.prAny.fund(val, ratio, bars[bars.length - 1].close),
      }));
    } catch (err) {
      if (token === reportToken) reportFailed(err);
    }
  }

  // ---------- Hồ sơ doanh nghiệp (js/powerrank-profile.js) ----------
  // Mở ngay với số liệu file FiinPro + kết quả chấm; nến ngày (kỹ thuật, beta, giá mới nhất) và khối ngoại tải sau rồi vẽ lại.
  const PROFILE_FOREIGN = 20; // số phiên khối ngoại trong hồ sơ
  const profileData = {};     // mã → { techState, tech, techRaw, techError, bars, ownState, foreign }
  let profileToken = 0;

  function openProfile(sym) {
    const d = cur();
    if (!d || !d.result || !d.result.rows.some((y) => y.symbol === sym)) return;
    if (state.selected !== sym) select(sym, false);
    state.profile = sym;
    $('pr-profile').hidden = false;
    document.documentElement.classList.add('pr-profile-open');
    renderProfile(true);
    loadProfile(sym);
  }

  function closeProfile() {
    profileToken++;
    state.profile = null;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('pr-profile').hidden = true;
    document.documentElement.classList.remove('pr-profile-open');
  }

  async function loadProfile(sym) {
    const token = ++profileToken;
    const pd = profileData[sym] || (profileData[sym] = {});
    const fresh = pd.at && Date.now() - pd.at <= cfg.cacheMinutes * 60000;
    if (fresh && pd.techState !== 'error' && pd.ownState !== 'error') return;
    pd.techState = 'loading';
    pd.ownState = 'loading';
    renderProfile();
    const d = cur();
    const row = d.result.rows.find((y) => y.symbol === sym);
    const company = d.companies.find((c) => c.symbol === sym);
    const barsJob = loadBars(sym).then(function (pair) {
      pd.bars = pair.bars;
      betaOf[sym] = { info: VST.valuation.beta(pair.bars, pair.index, cfg.valuation.beta) };
      pd.techRaw = VST.techReport.analyze(pair.bars, { symbol: sym, name: row.name, exchange: row.exchange, index: pair.index, company: company, row: row, cfg: cfg.report });
      pd.tech = VST.prProfile.techSummary(pd.techRaw);
      pd.techState = 'ok';
    }).catch(function (err) {
      pd.techState = 'error';
      pd.techError = (err && err.message) || 'Không tải được dữ liệu giá.';
    }).then(function () { if (token === profileToken) renderProfile(); });
    const foreignJob = foreignSource.getHistory(sym, PROFILE_FOREIGN).then(function (fr) {
      pd.foreign = fr && fr.rows;
      pd.ownState = 'ok';
    }).catch(function () { pd.ownState = 'error'; }).then(function () { if (token === profileToken) renderProfile(); });
    await Promise.all([barsJob, foreignJob]);
    pd.at = Date.now();
  }

  // Số liệu hồ sơ của mã đang mở: giá, P/E, P/B, vốn hóa theo giá đóng cửa mới nhất của nến vừa tải (như báo cáo chi tiết).
  function profileModel(sym) {
    const d = cur();
    if (!d || !d.result) return null;
    const row0 = d.result.rows.find((y) => y.symbol === sym);
    const company = d.companies.find((c) => c.symbol === sym);
    if (!row0 || !company) return null;
    const pd = profileData[sym] || {};
    const lastClose = pd.bars && pd.bars.length ? pd.bars[pd.bars.length - 1].close : null;
    let row = row0;
    if (lastClose > 0) {
      const pVnd = lastClose * 1000;
      row = Object.assign({}, row0, { price: lastClose, pe: row0.eps > 0 ? pVnd / row0.eps : null, pb: row0.bvps > 0 ? pVnd / row0.bvps : null,
        cap: company.shares > 0 ? pVnd * company.shares : row0.cap });
    }
    const b = betaOf[sym];
    let val = null;
    try { val = valuationOf(row, company, b ? b.info : null); } catch (e) { val = null; }
    return {
      row: row, kind: state.kind, count: d.result.rows.length, colors: cfg.colors,
      groups: model().GROUPS.map((g) => ({ label: g.label, v: row0.groups[g.id] })),
      snow: snowHtml(row0), val: val, rec: VST.prProfile.recOf(val, pd.techRaw, cfg.report.valuationRecs),
      tech: pd.tech || null, techState: pd.techState || 'loading', techError: pd.techError,
      peers: VST.prProfile.peers(row0, d.result, state.kind, 10),
      own: VST.prProfile.ownership(pd.foreign, company.shares), ownState: pd.ownState || 'loading',
      minority: VST.prProfile.minority(company), betaPending: !b,
    };
  }

  function renderProfile(top) {
    if (!state.profile || $('pr-profile').hidden) return;
    const m = profileModel(state.profile);
    const body = $('pr-profile-body');
    $('pr-profile-title').textContent = 'Hồ sơ ' + state.profile + (m && m.row.name ? ' · ' + m.row.name : '');
    if (!m) {
      body.innerHTML = '<p class="pr-report-msg">Mã ' + esc(state.profile) + ' không còn trong kết quả chấm điểm.</p>';
      $('pr-profile-print').disabled = true;
      return;
    }
    // Giữ vị trí cuộn của từng khung khi vẽ lại (số liệu tải xong sau).
    const keep = top ? null : Array.prototype.map.call(body.querySelectorAll('.prf-cbody'), (el) => el.scrollTop);
    const outer = body.parentNode.scrollTop;
    body.innerHTML = VST.prProfile.render(m);
    if (keep) {
      body.querySelectorAll('.prf-cbody').forEach((el, i) => { if (keep[i]) el.scrollTop = keep[i]; });
      body.parentNode.scrollTop = outer;
    } else body.parentNode.scrollTop = 0;
    $('pr-profile-print').disabled = false;
  }

  // Xuất PDF hồ sơ: như báo cáo, mở tab riêng (Blob URL) chỉ chứa hồ sơ, giao diện sáng, khổ A4, rồi tự in; chặn pop-up thì in tại chỗ.
  function printProfile() {
    const el = $('pr-profile-body').querySelector('.prf');
    if (!el || !state.profile) return;
    const name = 'HoSo_' + state.profile + '_' + fileDate(Math.floor(Date.now() / 1000));
    const css = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((n) => '<link rel="stylesheet" href="' + esc(n.href) + '">').join('');
    const boot = 'window.addEventListener("load",function(){var f=document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve();' +
      'f.then(function(){setTimeout(function(){window.addEventListener("afterprint",function(){window.close();});window.print();},300);});});';
    const html = '<!DOCTYPE html><html lang="vi" data-theme="light" class="prf-doc"><head><meta charset="utf-8"><base href="' + esc(document.baseURI) + '">' +
      '<title>' + esc(name) + '</title>' + css + '<style>@page { size: A4; margin: 10mm; }</style></head><body>' + el.outerHTML +
      '<script>' + boot + '<\/script></body></html>';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    if (w) return;
    document.documentElement.classList.add('prf-printing');
    printHere(name, function () { document.documentElement.classList.remove('prf-printing'); });
  }

  // Phân tích kỹ thuật + định giá cho báo cáo (và cho kết luận / luận điểm trong khung đánh giá).
  // Định giá dùng giá đóng cửa mới nhất của nến (giá trong bảng xếp hạng có thể là giá cũ đã lưu), để tiềm năng khớp "Giá hiện tại".
  function buildReport(sym, row, company, bars, idx, extra) {
    const lastClose = bars.length ? bars[bars.length - 1].close : null;
    const val = valuationOf(lastClose > 0 ? Object.assign({}, row, { price: lastClose }) : row, company, VST.valuation.beta(bars, idx, cfg.valuation.beta));
    return VST.techReport.analyze(bars, Object.assign({
      symbol: sym, name: row.name, exchange: row.exchange, index: idx, company: company, row: row,
      brand: cfg.report.brand, cfg: cfg.report, valuation: val,
    }, extra || {}));
  }

  // Nến ngày của mã + VN-Index (dùng chung cho báo cáo và beta), giữ vài phút.
  const barsCache = {};
  async function loadBars(sym) {
    const fresh = (c) => c && Date.now() - c.at <= cfg.cacheMinutes * 60000;
    const needIndex = !fresh(indexCache);
    const [bars, idx] = await Promise.all([
      fresh(barsCache[sym]) ? barsCache[sym].bars : source.getHistory(sym, REPORT_TF),
      needIndex ? source.getHistory(cfg.report.indexSymbol, REPORT_TF).catch(() => null) : indexCache.bars,
    ]);
    barsCache[sym] = { at: Date.now(), bars: bars };
    if (needIndex && idx) indexCache = { at: Date.now(), bars: idx };
    return { bars: bars, index: idx || (indexCache && indexCache.bars) || null };
  }

  // ---------- Định giá cơ bản ----------

  const betaOf = {}; // mã → { info } (null = đã thử nhưng không tính được)
  // Giả định dự phóng nhập tay theo mã (số thập phân): doanh nghiệp { yg, ym, ydep, ycap, ynwc: [5 năm], gL, tax, wacc, ke },
  // ngân hàng { yroe, yga: [5 năm], gL, ke }; null = dùng số tự động. Bản cũ { g, m } vẫn đọc được.
  const DCF_KEY = 'vst.powerrank.dcf.v1';
  // Giới hạn ô nhập (số thập phân).
  const DCF_LIM = { yg: [-0.5, 1], ym: [-0.5, 0.9], ydep: [0, 1], ycap: [0, 1], ynwc: [-1, 1], gL: [-0.02, 0.1], tax: [0, 0.5], wacc: [0.02, 0.4], ke: [0.02, 0.4],
    yroe: [-0.2, 0.5], yga: [-0.3, 0.6], dg: [-0.5, 1], dp: [0, 1.5], dgL: [-0.02, 0.1], dr: [0.02, 0.4] };
  const DDM_KEYS = ['dg', 'dp', 'dgL', 'dr']; // giả định chiết khấu cổ tức (cùng lưu trong DCF_KEY)
  const dcfOverrides = (function () { try { return JSON.parse(localStorage.getItem(DCF_KEY)) || {}; } catch (e) { return {}; } })();
  function saveDcfOverrides() { try { localStorage.setItem(DCF_KEY, JSON.stringify(dcfOverrides)); } catch (e) { /* bỏ qua */ } }
  let valToken = 0;

  function valCfg() { return Object.assign({}, cfg.valuation, state.valAssume); }
  function valuationOf(row, company, bi) {
    return VST.valuation.analyze({ row: row, company: company, companies: cur().companies, result: cur().result, kind: state.kind,
      beta: bi && bi.adj, betaInfo: bi, overrides: dcfOverrides[row.symbol] }, valCfg());
  }

  function openValuation() {
    state.valOpen = true;
    renderValuation();
    const box = $('pr-val');
    if (!box.hidden && !window.matchMedia('(min-width: 1200px) and (min-height: 560px)').matches) {
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function currentValuation() {
    const d = cur();
    if (!state.valOpen || !d || !d.result || !state.selected) return null;
    const row = d.result.rows.find((y) => y.symbol === state.selected);
    const company = d.companies.find((c) => c.symbol === state.selected);
    if (!row || !company) return null;
    const b = betaOf[row.symbol];
    return valuationOf(row, company, b ? b.info : null);
  }

  function renderValuation() {
    const box = $('pr-val');
    const v = currentValuation();
    if (!v) { box.hidden = true; return; }
    const A = state.valAssume;
    [['rf', A.rf], ['mrp', A.mrp], ['g', A.g]].forEach(function (x) {
      const el = $('pr-val-' + x[0]);
      if (document.activeElement !== el) el.value = fmtNum(x[1] * 100, 1).replace(/\./g, '');
    });
    $('pr-val-title').textContent = 'Định giá cơ bản ' + v.symbol;
    const k = (x) => (x == null ? '–' : fmtNum(x / 1000, 2));
    const pending = !(v.symbol in betaOf);
    const head = v.fair == null ? '' :
      '<div class="pr-vsum"><div><span class="dim">Giá trị hợp lý</span><b>' + k(v.fair) + '</b><small class="dim">nghìn đồng/cp</small></div>' +
      '<div><span class="dim">Thị giá</span><b>' + (v.price ? fmtNum(v.price, 2) : '–') + '</b><small class="dim">biên độ ' + k(v.lo) + ' – ' + k(v.hi) + '</small></div>' +
      '<div><span class="dim">Biên an toàn</span><b class="' + (v.upside == null ? 'dim' : v.upside >= 0.1 ? 'up' : v.upside > -0.1 ? 'ref' : 'down') + '">' +
        (v.upside == null ? '–' : (v.upside >= 0 ? '+' : '') + fmtNum(v.upside * 100, 1) + '%') + '</b><small>' + esc(v.verdict || '') + '</small></div></div>';
    const rows = v.methods.map(function (m) {
      return '<tr><td>' + esc(m.label) + '<small class="dim">' + esc(m.note) + '</small></td><td class="num"><b>' + k(m.value) + '</b></td>' +
        '<td class="num dim">' + (m.value == null ? '–' : fmtNum(m.wUsed * 100, 0) + '%') + '</td><td class="pr-vbasis dim">' + esc(m.basis) + '</td></tr>';
    }).join('');
    const dirty = {}; // ô đang sửa chưa bấm Cập nhật: giữ lại khi khung vẽ lại (vd. beta vừa tính xong)
    $('pr-val-body').querySelectorAll('.pr-dcf-dirty').forEach((el) => { dirty[el.dataset.dk + ':' + (el.dataset.t || 0)] = el.value; });
    $('pr-val-body').innerHTML = head +
      '<div class="table-scroll"><table class="board pr-vtable"><thead><tr><th>Phương pháp</th><th class="num">Giá trị</th><th class="num">Tỷ trọng</th>' +
        '<th class="pr-vbasis">Cách tính</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      dcfHtml(v) + ddmHtml(v) + xlsHtml() +
      '<div class="pr-rbody">' + v.paragraphs.map((p) => '<p>' + esc(p) + '</p>').join('') + '</div>' +
      '<p class="form-hint">Beta ' + (pending ? 'đang tính…' : v.betaInfo ? fmtNum(v.beta, 2) + ' (gốc ' + fmtNum(v.betaInfo.raw, 2) + ', ' + v.betaInfo.n + ' phiên so với VN-Index)' : 'không tính được, tạm lấy 1') +
        ' · chi phí vốn chủ r = ' + fmtNum(v.r * 100, 1) + '%' + (v.r > v.rCapm ? ' (mức sàn; theo CAPM ' + fmtNum(v.rCapm * 100, 1) + '%)' : '') + '. Giá trị tính bằng nghìn đồng/cp.</p>';
    Object.keys(dirty).forEach(function (key) {
      const pr = key.split(':');
      const el = $('pr-val-body').querySelector('[data-dk="' + pr[0] + '"]' + (pr[1] !== '0' ? '[data-t="' + pr[1] + '"]' : ':not([data-t])'));
      if (el) { el.value = dirty[key]; el.classList.add('pr-dcf-dirty'); }
    });
    renderNotes(); // luận điểm đầu tư trong khung đánh giá theo giả định định giá mới
    $('pr-val-copy').textContent = 'Sao chép';
    box.hidden = false;
    if (pending) loadBeta(v.symbol);
  }

  // Khối DCF: bảng giả định dự phóng (điền sẵn số tự động, bấm ô để sửa, "Cập nhật định giá" để tính lại),
  // dòng kết quả từng năm, độ nhạy. Doanh nghiệp: FCFF + FCFE; ngân hàng: thu nhập thặng dư 5 năm theo ROE / tăng trưởng tài sản.
  function dcfHtml(v) {
    const bank = state.kind === 'bank';
    const d = bank ? v.fcfe : v.dcf;
    if (!d) return '';
    const ov = dcfOverrides[v.symbol] || {};
    const has = Object.keys(ov).some((k) => DDM_KEYS.indexOf(k) < 0);
    const pc = (x, n) => (x == null || !isFinite(x) ? '–' : fmtNum(x * 100, n == null ? 1 : n) + '%');
    const inVal = (x) => (x == null || !isFinite(x) ? '' : fmtNum(x * 100, 1).replace(/\./g, ''));
    const bn = (x) => (x == null || !isFinite(x) ? '–' : fmtNum(x / 1e9, 0));
    const kv = (x) => (x == null ? 'không áp dụng' : fmtNum(x / 1000, 2) + ' nghìn đ/cp');
    const fe = v.fcfe;
    const sum = bank ? 'Thu nhập thặng dư (dự phóng 5 năm): ' + kv(d.value) :
      'DCF – FCFF: ' + kv(d.value) + (fe && !fe.bank ? ' · FCFE: ' + kv(fe.value) : '');
    let h = '<details class="pr-vdcf"' + (d.value != null || has || (fe && fe.value != null) ? ' open' : '') + '><summary>' + esc(sum) + '</summary>';
    const ins = d.inputs;
    if (!ins) return h + '<p class="form-hint">' + esc(d.reason || 'không áp dụng') + '.</p></details>';
    if (d.value == null) h += '<p class="form-hint">' + esc(d.reason || '') + (d.gated ? '. Sửa giả định trong bảng rồi bấm "Cập nhật định giá" để tự tính cho mã này.' : '.') + '</p>';
    // Tên năm: 2026F… nếu năm gốc là năm tài chính đủ 12 tháng, không thì "Năm 1".
    const fy = bank ? (/^\d{4}$/.test(String(d.base)) ? Number(d.base) : 0) : (!d.baseEnd || d.baseEnd.q === 4 ? Math.floor(d.baseYear || 0) : 0);
    const yl = (t) => (fy ? (fy + t) + 'F' : 'Năm ' + t);
    const L = VST.valuation.INPUT_LABELS;
    const cell = (key, t, used, auto, edited) => '<input class="input pr-dcf-in' + (edited ? ' pr-dcf-ed' : '') + '" data-dk="' + key + '"' + (t ? ' data-t="' + t + '"' : '') +
      ' data-auto="' + (auto == null || !isFinite(auto) ? '' : auto) + '" type="text" inputmode="decimal" autocomplete="off" aria-label="' + esc(L[key] + (t ? ' ' + yl(t) : '')) + '"' +
      ' value="' + inVal(used) + '" placeholder="' + inVal(auto) + '"' + (edited ? ' title="Số tự động: ' + pc(auto) + '"' : '') + '>';
    const hist = { yg: bank ? 'tăng trưởng tài sản/năm' : 'tăng trưởng/năm', yroe: 'bình quân', yga: 'tăng trưởng/năm', ynwc: 'năm gốc' };
    const proj = d.proj || [];
    const out = (label, f, cls) => '<tr class="pr-dcf-out' + (cls ? ' ' + cls : '') + '"><td>' + label + '</td><td class="num dim">tỷ đ</td>' + proj.map((y, i) => '<td class="num">' + f(y, i) + '</td>').join('') + '</tr>';
    h += '<div class="table-scroll"><table class="board pr-dcf-tbl"><thead><tr><th>Giả định (%)</th><th class="num">Lịch sử</th>' +
      ins.years.map((t) => '<th class="num">' + yl(t) + '</th>').join('') + '</tr></thead><tbody>' +
      ins.rows.map((r) => '<tr><td>' + esc(L[r.key]) + '</td><td class="num dim" title="' + esc(hist[r.key] || 'bình quân lịch sử') + '">' + pc(r.hist) + '</td>' +
        r.used.map((x, i) => '<td>' + cell(r.key, i + 1, x, r.auto[i], r.edited[i]) + '</td>').join('') + '</tr>').join('') +
      (bank ? out('Lợi nhuận sau thuế', (y) => bn(y.ni)) + out('Chi phí vốn chủ', (y) => bn(y.charge)) + out('<b>Thu nhập thặng dư</b>', (y) => '<b>' + bn(y.ri) + '</b>') :
        out('Doanh thu', (y) => bn(y.rev)) + out('EBIT', (y) => bn(y.ebit)) + out('<b>FCFF</b>', (y) => '<b>' + bn(y.fcff) + '</b>') +
        (fe && fe.proj && !fe.bank ? out('<b>FCFE</b>', (y, i) => '<b>' + bn(fe.proj[i].fcfe) + '</b>') : '')) +
      '</tbody></table></div>';
    const sHint = { gL: 'tự động = g chung', tax: 'bình quân lịch sử', wacc: 'theo cơ cấu vốn', ke: 'theo CAPM' };
    h += '<div class="pr-vform pr-dcf-scal">' + ins.scalars.map((x) => '<label class="form-field"><span>' + esc(L[x.key]) + ' (%)</span>' +
      cell(x.key, 0, x.used, x.auto, x.edited) + '<small class="dim">' + (x.edited ? 'tự động ' + pc(x.auto) : sHint[x.key] || '') + '</small></label>').join('') + '</div>' +
      actHtml('dcf', has) +
      '<p class="form-hint">Bảng điền sẵn số tự động (suy từ lịch sử). Bấm vào ô để sửa, ô <span class="pr-dcf-key">tô vàng</span> là số nhập tay; xóa trắng ô để quay về số tự động. ' +
      'Giả định lưu trên trình duyệt này theo từng mã và dùng cho báo cáo PDF (đánh dấu *).' + (bank ? '' : ' Vốn lưu động tính theo % doanh thu của từng năm; năm dài hạn giữ tỷ lệ năm cuối, đầu tư TSCĐ không thấp hơn khấu hao.') + '</p>';
    if (d.value != null && d.sens) {
      const rowsV = bank ? d.sens.kes : d.sens.waccs;
      h += '<div class="table-scroll"><table class="board pr-vkv pr-vsens"><thead><tr><th>' + (bank ? 'r' : 'WACC') + ' ↓ · g →</th>' + d.sens.gs.map((g) => '<th class="num">' + pc(g) + '</th>').join('') + '</tr></thead><tbody>' +
        rowsV.map((w, i) => '<tr><td>' + pc(w) + '</td>' + d.sens.grid[i].map((x, j) => '<td class="num' + (i === (rowsV.length >> 1) && j === (d.sens.gs.length >> 1) ? ' pr-vsens-base' : '') + '">' +
          (x == null ? '–' : fmtNum(x / 1000, 1)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' +
        '<p class="form-hint">Độ nhạy: giá trị ' + (bank ? 'thu nhập thặng dư' : 'FCFF') + ' (nghìn đồng/cp) khi ' + (bank ? 'chi phí vốn chủ' : 'WACC') + ' và tăng trưởng dài hạn lệch ±1%' +
        (bank ? '' : '; WACC ' + pc(d.wacc) + ', chi phí nợ ' + pc(d.kd) + ', tỷ trọng nợ ' + pc(d.wD, 0) + ', giá trị cuối kỳ chiếm ' + pc(d.tvShare, 0) + ' EV') + '.</p>';
    }
    return h + '</details>';
  }

  // ---- Xuất / nhập file Excel giả định dự phóng (định dạng: VST.valuation.assumptionSheet) ----
  let xlsMsg = null; // { ok, text } — thông báo lần nhập/xuất gần nhất, hiện dưới 2 nút
  function xlsHtml() {
    const n = Object.keys(dcfOverrides).length;
    return '<div class="pr-dcf-act pr-xls"><button type="button" class="btn" data-action="xls-export">Xuất Excel giả định</button>' +
      '<button type="button" class="btn" data-action="xls-import">Nhập Excel giả định</button></div>' +
      (xlsMsg ? '<p class="form-hint ' + (xlsMsg.ok ? 'up' : 'down') + '">' + esc(xlsMsg.text) + '</p>' : '') +
      '<p class="form-hint">File gồm mã đang xem (kèm cột số tự động để tham khảo)' + (n ? ' và ' + n + ' mã đã có giả định nhập tay' : '') +
      '. Sửa cột "Năm 1…5" / "Giá trị" theo %, để trống = dùng số tự động, rồi nhập lại; một file chứa được nhiều mã.</p>';
  }
  function kindOf(sym) {
    if (sym === state.selected) return state.kind;
    return state.data.bank && state.data.bank.companies.some((c) => c.symbol === sym) ? 'bank' : 'corp';
  }
  // Số tự động + tên năm của mã đang xem (để điền cột tham khảo).
  function autoOf(v) {
    const au = {};
    let names = null;
    [state.kind === 'bank' ? v.fcfe : v.dcf, v.ddm].forEach(function (d) {
      const ins = d && d.inputs;
      if (!ins) return;
      ins.rows.forEach((r) => { au[r.key] = r.auto; });
      ins.scalars.forEach((x) => { au[x.key] = x.auto; });
    });
    const d = state.kind === 'bank' ? v.fcfe : v.dcf;
    if (d) {
      const fy = state.kind === 'bank' ? (/^\d{4}$/.test(String(d.base)) ? Number(d.base) : 0) : (!d.baseEnd || d.baseEnd.q === 4 ? Math.floor(d.baseYear || 0) : 0);
      if (fy) names = [1, 2, 3, 4, 5].map((t) => (fy + t) + 'F');
    }
    return { auto: au, names: names };
  }
  async function exportAssumptions() {
    const v = currentValuation();
    if (!v) return;
    try {
      await loadXlsx();
      const a = autoOf(v);
      const syms = [v.symbol].concat(Object.keys(dcfOverrides).filter((x) => x !== v.symbol).sort());
      const rows = VST.valuation.assumptionSheet(syms.map((sym) => ({ symbol: sym, kind: kindOf(sym), overrides: dcfOverrides[sym] || {},
        auto: sym === v.symbol ? a.auto : null, yearNames: sym === v.symbol ? a.names : null })));
      const X = window.XLSX, wb = X.utils.book_new();
      const ws = X.utils.aoa_to_sheet(rows);
      ws['!cols'] = [6, 6, 36].concat(new Array(12).fill(11)).map((w) => ({ wch: w }));
      X.utils.book_append_sheet(wb, ws, 'GiaDinh');
      const guide = X.utils.aoa_to_sheet([['Giả định dự phóng định giá — ThảoChi Stock'], [],
        ['Số tính theo %: 15 = 15%. Ô "Năm 1…5" (giả định theo năm) hoặc "Giá trị" (một số) để trống = dùng số tự động.'],
        ['Cột "Tự động …" chỉ để tham khảo (số web tự tính lúc xuất), khi nhập bị bỏ qua.'],
        ['Một file chứa được nhiều mã; mỗi mã trong file sẽ thay toàn bộ giả định nhập tay đang lưu của mã đó.'],
        ['Không sửa cột "Mã" và "Khóa". Khóa: ' + Object.keys(VST.valuation.INPUT_LABELS).map((k) => k + ' = ' + VST.valuation.INPUT_LABELS[k]).join('; ') + '.']]);
      guide['!cols'] = [{ wch: 120 }];
      X.utils.book_append_sheet(wb, guide, 'HuongDan');
      X.writeFile(wb, 'GiaDinh_' + v.symbol + '_' + fileDate(Date.now() / 1000) + '.xlsx');
      xlsMsg = { ok: true, text: 'Đã xuất ' + syms.length + ' mã: ' + syms.join(', ') + '.' };
    } catch (err) {
      xlsMsg = { ok: false, text: (err && err.message) || 'Không xuất được file Excel.' };
    }
    renderValuation();
  }
  async function importAssumptions(file) {
    try {
      await loadXlsx();
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(buf, { type: 'array' });
      const name = wb.SheetNames.indexOf('GiaDinh') >= 0 ? 'GiaDinh' : wb.SheetNames[0];
      // raw: false → ô định dạng % của Excel ra chữ "15%" (đọc đúng), số thường ra "15".
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: null, blankrows: false });
      const res = VST.valuation.parseAssumptionSheet(rows, DCF_LIM);
      res.symbols.forEach(function (sym) {
        if (Object.keys(res.data[sym]).length) dcfOverrides[sym] = res.data[sym]; else delete dcfOverrides[sym];
      });
      if (res.symbols.length) saveDcfOverrides();
      const err = res.errors.length ? ' Lỗi: ' + res.errors.slice(0, 3).join(' ') + (res.errors.length > 3 ? ' (còn ' + (res.errors.length - 3) + ' lỗi)' : '') : '';
      xlsMsg = { ok: res.symbols.length > 0 && !res.errors.length,
        text: (res.symbols.length ? 'Đã nhập giả định ' + res.symbols.length + ' mã: ' + res.symbols.join(', ') + '.' : 'Không nhập được mã nào.') + err };
    } catch (err) {
      xlsMsg = { ok: false, text: 'Không đọc được file Excel. Hãy dùng file xuất từ nút "Xuất Excel giả định".' };
    }
    renderValuation();
  }

  function actHtml(scope, has) {
    return '<div class="pr-dcf-act"><button type="button" class="btn btn-primary" data-action="dcf-apply">Cập nhật định giá</button>' +
      '<button type="button" class="btn" data-action="dcf-reset" data-scope="' + scope + '"' + (has ? '' : ' disabled') + '>Dùng số tự động</button></div>';
  }

  // Khối chiết khấu cổ tức: bảng tăng trưởng EPS / tỷ lệ chi trả theo năm (sửa được) + tăng trưởng dài hạn, chi phí vốn chủ.
  function ddmHtml(v) {
    const d = v.ddm;
    if (!d) return '';
    const ov = dcfOverrides[v.symbol] || {};
    const has = Object.keys(ov).some((k) => DDM_KEYS.indexOf(k) >= 0);
    const pc = (x, n) => (x == null || !isFinite(x) ? '–' : fmtNum(x * 100, n == null ? 1 : n) + '%');
    const inVal = (x) => (x == null || !isFinite(x) ? '' : fmtNum(x * 100, 1).replace(/\./g, ''));
    const k = (x) => (x == null || !isFinite(x) ? '–' : fmtNum(x, 0));
    let h = '<details class="pr-vdcf"' + (has ? ' open' : '') + '><summary>' + esc('Chiết khấu cổ tức: ' + (d.value == null ? 'không áp dụng' : fmtNum(d.value / 1000, 2) + ' nghìn đ/cp')) + '</summary>';
    const ins = d.inputs;
    if (!ins) return h + '<p class="form-hint">' + esc(d.reason || 'không áp dụng') + '.</p></details>';
    if (d.value == null) h += '<p class="form-hint">' + esc(d.reason || '') + (d.gated ? '. Nhập giả định trong bảng rồi bấm "Cập nhật định giá" để tự tính cho mã này.' : '.') + '</p>';
    const fy = /^\d{4}$/.test(String(d.base)) ? Number(d.base) : 0;
    const yl = (t) => (fy ? (fy + t) + 'F' : 'Năm ' + t);
    const L = VST.valuation.INPUT_LABELS;
    const cell = (key, t, used, auto, edited) => '<input class="input pr-dcf-in' + (edited ? ' pr-dcf-ed' : '') + '" data-dk="' + key + '"' + (t ? ' data-t="' + t + '"' : '') +
      ' data-auto="' + (auto == null || !isFinite(auto) ? '' : auto) + '" type="text" inputmode="decimal" autocomplete="off" aria-label="' + esc(L[key] + (t ? ' ' + yl(t) : '')) + '"' +
      ' value="' + inVal(used) + '" placeholder="' + inVal(auto) + '"' + (edited ? ' title="Số tự động: ' + pc(auto) + '"' : '') + '>';
    const hist = { dg: 'ROE × (1 − tỷ lệ chi trả)', dp: 'tỷ lệ chi trả năm gốc' };
    const out = (label, f) => '<tr class="pr-dcf-out"><td>' + label + '</td><td class="num dim">đồng</td>' + d.rows.map((y) => '<td class="num">' + f(y) + '</td>').join('') + '</tr>';
    h += '<div class="table-scroll"><table class="board pr-dcf-tbl"><thead><tr><th>Giả định (%)</th><th class="num">Gốc</th>' +
      ins.years.map((t) => '<th class="num">' + yl(t) + '</th>').join('') + '</tr></thead><tbody>' +
      ins.rows.map((r) => '<tr><td>' + esc(L[r.key]) + '</td><td class="num dim" title="' + esc(hist[r.key] || '') + '">' + pc(r.hist) + '</td>' +
        r.used.map((x, i) => '<td>' + cell(r.key, i + 1, x, r.auto[i], r.edited[i]) + '</td>').join('') + '</tr>').join('') +
      out('EPS', (y) => k(y.eps)) + out('<b>Cổ tức/cp</b>', (y) => '<b>' + k(y.dps) + '</b>') + out('Hiện giá', (y) => k(y.pv)) +
      '</tbody></table></div>';
    const sHint = { dgL: 'tự động = g chung', dr: 'theo CAPM' };
    h += '<div class="pr-vform pr-dcf-scal">' + ins.scalars.map((x) => '<label class="form-field"><span>' + esc(L[x.key]) + ' (%)</span>' +
      cell(x.key, 0, x.used, x.auto, x.edited) + '<small class="dim">' + (x.edited ? 'tự động ' + pc(x.auto) : sHint[x.key] || '') + '</small></label>').join('') + '</div>' +
      actHtml('ddm', has) +
      '<p class="form-hint">Cổ tức/cp = EPS × tỷ lệ chi trả tiền mặt; sau năm 5 cổ tức tăng đều theo tăng trưởng dài hạn. Số tự động: EPS tăng theo ROE × (1 − tỷ lệ chi trả) giảm dần về g, ' +
        'tỷ lệ chi trả tăng dần về mức bền vững 1 − g/ROE. Ô <span class="pr-dcf-key">tô vàng</span> là số nhập tay, lưu theo mã và dùng cho báo cáo PDF.' +
        (d.value != null ? ' Hiện giá 5 năm ' + k(d.sumPv) + ' + giai đoạn ổn định ' + k(d.pvTv) + ' đồng/cp.' : '') + '</p>';
    return h + '</details>';
  }

  // Đọc bảng giả định → lưu số khác số tự động làm giả định nhập tay → tính lại định giá.
  function applyDcfInputs() {
    const sym = state.selected;
    if (!sym) return;
    const o = {};
    $('pr-val-body').querySelectorAll('[data-dk]').forEach(function (el) {
      const k = el.dataset.dk, t = Number(el.dataset.t || 0);
      const raw = String(el.value).trim().replace(/\s/g, '').replace(',', '.');
      let x = raw === '' || !isFinite(Number(raw)) ? null : Number(raw) / 100;
      const auto = el.dataset.auto === '' ? null : Number(el.dataset.auto);
      if (x != null && auto != null && Math.abs(x - Math.round(auto * 1000) / 1000) < 5e-7) x = null; // trùng số tự động (đã làm tròn) → không ghi đè
      if (x != null && DCF_LIM[k]) x = Math.min(DCF_LIM[k][1], Math.max(DCF_LIM[k][0], x));
      if (t) {
        if (x == null) return;
        (o[k] || (o[k] = [null, null, null, null, null]))[t - 1] = x;
      } else if (x != null) o[k] = x;
    });
    if (Object.keys(o).length) dcfOverrides[sym] = o; else delete dcfOverrides[sym];
    saveDcfOverrides();
    renderValuation();
  }

  // ---------- Bông tuyết điểm cơ bản (js/snowflake.js) ----------
  // Khung chi tiết mã: bông tuyết 5 trục tính từ file FiinPro đang nạp (trung vị ngành theo cả bộ file) + giá trị hợp lý của
  // VST.valuation. Admin: sau khi có giá (cả khi tự nạp bộ file đã lưu), cả bộ được gói gọn (VST.snowflake.pack, kèm manifestAt)
  // và lưu snowflake.json lên bucket riêng tư để Đồ thị kỹ thuật và Tổng quan mã của admin dùng bản đầy đủ (hai trang đó
  // cũng tự dựng từ bộ file đã lưu nếu bản này thiếu hoặc cũ, xem js/snowflake-build.js).
  const SF = VST.snowflake;
  const snowCache = {}; // loại → { result, data: { mã → số liệu } }
  function companyMap(d) {
    const map = {};
    d.companies.forEach((c) => { map[c.symbol] = c; });
    return map;
  }
  function snowData(kind) {
    const d = state.data[kind];
    if (!d || !d.result) return null;
    const c = snowCache[kind];
    if (c && c.result === d.result) return c.data;
    const map = companyMap(d);
    const data = SF.buildFiin(d.result.rows.map((row) => ({ row: row, company: map[row.symbol] })), d.result, kind);
    snowCache[kind] = { result: d.result, data: data };
    return data;
  }
  function fairOf(kind, d, row, company) {
    try {
      const b = betaOf[row.symbol];
      const bi = b ? b.info : null;
      const v = VST.valuation.analyze({ row: row, company: company, companies: d.companies, result: d.result, kind: kind,
        beta: bi && bi.adj, betaInfo: bi, overrides: dcfOverrides[row.symbol] }, valCfg());
      return v && v.fair != null ? v.fair : null;
    } catch (e) { return null; }
  }
  function snowHtml(x) {
    const d = cur();
    const data = snowData(state.kind);
    const m0 = data && data[x.symbol];
    if (!m0) return '';
    const company = d.companies.find((c) => c.symbol === x.symbol);
    const m = Object.assign({}, m0, { fair: fairOf(state.kind, d, x, company) });
    const res = SF.score(m, VST.config.snowflake || {});
    return '<section class="pr-snow"><h3>Bông tuyết điểm cơ bản</h3>' +
      SF.html(res, { note: 'Theo file FiinPro đang nạp' + (m.period ? ' (' + esc(m.period) + ')' : '') + ', so với ' + (state.kind === 'bank' ? 'các ngân hàng trong file' : 'ngành') + '.' }) +
      '</section>';
  }

  let snowTimer = null, snowToken = 0;
  function scheduleSnowSave() {
    if (!store) return;
    clearTimeout(snowTimer);
    snowTimer = setTimeout(saveSnow, 3000);
  }
  async function saveSnow() {
    const token = ++snowToken;
    const all = {};
    let n = 0;
    for (const kind of KINDS) {
      const d = state.data[kind];
      if (!d || !d.result) continue;
      const map = companyMap(d);
      const items = [];
      for (let i = 0; i < d.result.rows.length; i++) {
        const row = d.result.rows[i];
        const company = map[row.symbol];
        items.push({ row: row, company: company, fair: company ? fairOf(kind, d, row, company) : null });
        if (i % 40 === 39) {
          await new Promise((r) => setTimeout(r, 0)); // nhường trình duyệt, không đứng trang
          if (token !== snowToken || state.data[kind] !== d) return;
        }
      }
      Object.assign(all, SF.buildFiin(items, d.result, kind));
      n += items.length;
    }
    if (!n || token !== snowToken) return;
    await saveChain; // chờ lưu bộ file xong để ghi đúng bộ file đã dùng (manifestAt)
    if (token !== snowToken) return;
    const packed = SF.pack(all, { savedAt: Date.now(), manifestAt: state.saved ? state.saved.savedAt : 0 });
    try {
      await store.saveSnowflake(packed);
      new VST.SnowflakeSource().put(packed); // các trang khác trong khung dùng ngay bản mới
    } catch (err) {
      showNotice('Không lưu được bông tuyết điểm cơ bản lên máy chủ. ' + messageOf(err));
    }
  }

  async function loadBeta(sym) {
    const token = ++valToken;
    let info = null;
    try {
      const pair = await loadBars(sym);
      info = VST.valuation.beta(pair.bars, pair.index, cfg.valuation.beta);
    } catch (e) { info = null; }
    betaOf[sym] = { info: info };
    if (token === valToken && state.valOpen && state.selected === sym) renderValuation();
  }

  async function copyValuation() {
    const v = currentValuation();
    if (!v) return;
    const btn = $('pr-val-copy');
    try {
      await navigator.clipboard.writeText('Định giá cơ bản ' + v.symbol + '\n' + v.paragraphs.join('\n'));
    } catch (e) {
      const range = document.createRange();
      range.selectNodeContents($('pr-val-body'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      btn.textContent = 'Đã chọn, nhấn Ctrl+C';
      return;
    }
    btn.textContent = 'Đã sao chép';
    setTimeout(function () { btn.textContent = 'Sao chép'; }, 1500);
  }

  // Vẽ báo cáo đã tính (state.report) theo loại đang chọn: kỹ thuật / định giá / kết hợp.
  const REPORT_FILE = { tech: 'BaoCao_PTKT_', val: 'BaoCao_DinhGia_', full: 'BaoCao_PhanTich_' };
  // Bản đã sửa (VST.reportEdit) giữ theo từng loại báo cáo trong state.reportEdits khi đổi loại, mở báo cáo khác thì xóa.
  function showReport(fresh) {
    const rep = state.report, sel = $('pr-report-kind');
    let kind = sel.value;
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) kind = sel.value = 'tech';
    const name = (cfg.report.kinds.find((k) => k[0] === kind) || [kind, ''])[1];
    const body = $('pr-report-body'), edits = state.reportEdits || (state.reportEdits = {});
    const prev = state.reportShown, prevArt = body.querySelector('.rp-paper');
    if (prev && edits[prev] && prevArt) edits[prev] = prevArt.outerHTML;
    if (fresh) delete edits[kind];
    $('pr-report-title').textContent = 'Báo cáo ' + name.toLowerCase() + ' ' + rep.symbol;
    body.innerHTML = edits[kind] || VST.techReport.render(rep, { kind: kind, titles: cfg.report.titles, recs: cfg.report.valuationRecs, buyMargin: cfg.report.buyMargin });
    state.reportShown = kind;
    const art = body.querySelector('.rp-paper');
    if (art && VST.reportEdit) {
      VST.reportEdit.enable(art, { onInput: function () { edits[kind] = edits[kind] || true; $('pr-report-reset').disabled = false; } });
    }
    $('pr-report-reset').disabled = !edits[kind];
    if (!fresh) body.parentNode.scrollTop = 0;
    $('pr-report-print').disabled = false;
    const docxOk = (cfg.report.docxKinds || []).indexOf(kind) >= 0;
    $('pr-report-docx').disabled = !docxOk;
    $('pr-report-docx').title = docxOk ? 'Tải file Word (.docx) sửa được' : 'Loại báo cáo này chưa hỗ trợ xuất Word';
    state.reportName = REPORT_FILE[kind] + (rep.code || rep.symbol) + '_' + fileDate(rep.created || rep.date);
  }

  // Xuất Word: nạp thư viện docx (lần đầu), chuyển báo cáo đang hiển thị sang .docx (js/report-docx.js) rồi tải về.
  let docxPromise = null;
  function loadDocx() {
    if (window.docx && window.docx.Document) return Promise.resolve();
    if (docxPromise) return docxPromise;
    docxPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = cfg.report.docxUrl;
      s.async = true;
      s.onload = function () { window.docx && window.docx.Document ? resolve() : reject(new Error('Thư viện tạo file Word nạp không đúng.')); };
      s.onerror = function () {
        docxPromise = null;
        s.remove();
        reject(new Error('Không tải được thư viện tạo file Word. Kiểm tra kết nối mạng rồi thử lại.'));
      };
      document.head.appendChild(s);
    });
    return docxPromise;
  }
  async function exportDocx() {
    const btn = $('pr-report-docx'), art = $('pr-report-body').querySelector('.rp-paper');
    if (!art || btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Đang tạo…';
    try {
      await loadDocx();
      const blob = await VST.reportDocx.build(art, { lib: window.docx, font: cfg.report.docxFont, title: state.reportName });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (state.reportName || 'BaoCao') + '.docx';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    } catch (err) {
      window.alert((err && err.message) || 'Không tạo được file Word. Vui lòng thử lại.'); // khung thông báo trang nằm dưới lớp phủ báo cáo
    } finally {
      btn.textContent = 'Xuất Word';
      btn.disabled = false;
    }
  }

  // "Bản gốc": bỏ mọi chỗ đã sửa của loại báo cáo đang xem, vẽ lại bản tự động.
  function resetReportEdits() {
    if (!state.report || $('pr-report-reset').disabled) return;
    if (!window.confirm('Bỏ các chỗ đã sửa trên báo cáo này và quay về bản tự động?')) return;
    showReport(true);
  }

  function closeReport() {
    reportToken++;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('pr-report').hidden = true;
    document.documentElement.classList.remove('pr-report-open');
  }

  // Xuất PDF: mở báo cáo trong một tab riêng chỉ chứa báo cáo rồi gọi hộp thoại In ("Lưu dưới dạng PDF").
  // Không in thẳng từ trang này: trang chạy trong iframe của khung ứng dụng và có cả bảng dữ liệu lớn (ẩn khi in),
  // Chrome có lúc tạo file PDF 0 KB khi in kiểu đó. Tab bị chặn bật lên thì in ngay tại trang như trước.
  function printReport() {
    const art = $('pr-report-body').querySelector('.rp-paper');
    const name = state.reportName || 'BaoCao';
    if (!art) return;
    if (document.activeElement && art.contains(document.activeElement)) document.activeElement.blur();
    const unfit = fitPages(art);
    const css = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((n) => '<link rel="stylesheet" href="' + esc(n.href) + '">').join('');
    // Trang tạm tự in khi đã nạp xong CSS, phông, ảnh; đóng tab sau khi in / hủy.
    const boot = 'window.addEventListener("load",function(){var f=document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve();' +
      'f.then(function(){setTimeout(function(){window.addEventListener("afterprint",function(){window.close();});window.print();},300);});});';
    const html = '<!DOCTYPE html><html lang="vi" class="pr-report-open"><head><meta charset="utf-8"><base href="' + esc(document.baseURI) + '">' +
      '<title>' + esc(name) + '</title>' + css + '</head><body><div id="pr-report" class="pr-report"><div class="pr-report-scroll"><div id="pr-report-body">' +
      (VST.reportEdit ? VST.reportEdit.cleanHtml(art) : art.outerHTML) + '</div></div></div><script>' + boot + '<\/script></body></html>';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    if (w) unfit(); else printHere(name, unfit);
  }
  // Đo từng .rp-page trên bản sao kiểu in (khổ Letter); trang cao hơn 1 tờ thì gắn .rp-fit + --rp-fit (hệ số thu nhỏ,
  // tối thiểu 0,8) để khi in vẫn gói trong 1 trang thay vì đẩy chân trang sang trang trống. Trả hàm gỡ bỏ.
  function fitPages(art) {
    const pages = Array.from(art.querySelectorAll('.rp-page'));
    const clear = function () { pages.forEach(function (pg) { pg.classList.remove('rp-fit'); pg.style.removeProperty('--rp-fit'); }); };
    clear();
    const pc = VST.reportDocx && VST.reportDocx.printClone ? VST.reportDocx.printClone(art) : null;
    if (!pc) return clear;
    const limit = 10.95 * 96 - 2;
    Array.from(pc.el.querySelectorAll('.rp-page')).forEach(function (pg, i) {
      pg.style.minHeight = '0';
      let s = 1;
      for (let k = 0; k < 6; k++) {
        const h = pg.getBoundingClientRect().height;
        if (h <= limit) break;
        s = Math.floor(s * (limit / h) * 1000) / 1000 - 0.003;
        if (s < 0.8) { s = 1; break; }
        pg.classList.add('rp-fit');
        pg.style.setProperty('--rp-fit', String(s));
      }
      if (s < 1 && pages[i]) { pages[i].classList.add('rp-fit'); pages[i].style.setProperty('--rp-fit', String(s)); }
    });
    pc.remove();
    return clear;
  }
  function printHere(name, unfit) {
    const old = document.title;
    document.title = name;
    const restore = function () { document.title = old; if (unfit) unfit(); window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 1500);
  }

  function fileDate(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + p(d.getUTCMonth() + 1) + d.getUTCFullYear();
  }

  function currentReview() {
    const d = cur();
    if (!state.reviewOpen || !d || !d.result || !state.selected) return null;
    const row = d.result.rows.find((y) => y.symbol === state.selected);
    const company = d.companies.find((c) => c.symbol === state.selected);
    if (!row || !company) return null;
    return pr.review(company, row, d.result, Object.assign({}, cfg.review, { weights: KCFG[state.kind].weights }));
  }

  function renderReview() {
    const box = $('pr-review');
    const rv = currentReview();
    if (!rv) { box.hidden = true; return; }
    $('pr-review-title').textContent = 'Đánh giá ' + rv.symbol + (rv.period ? ' · ' + rv.period : '');
    $('pr-review-body').innerHTML = rv.paragraphs.map(function (p, i) {
      let html = esc(p);
      if (i === rv.paragraphs.length - 1) {
        html = html.replace('Đánh giá chung: ' + esc(rv.verdict), 'Đánh giá chung: <b class="' + verdictClass(rv.verdict) + '">' + esc(rv.verdict) + '</b>');
      }
      return '<p>' + html + '</p>';
    }).join('');
    $('pr-review-copy').textContent = 'Sao chép';
    box.hidden = false;
    renderNotes();
  }

  // ---------- Kết luận PTKT + Luận điểm đầu tư trong khung đánh giá (sửa được, dùng cho báo cáo chi tiết) ----------

  const NOTES = [['concl', 'Kết luận phân tích kỹ thuật'], ['thesis', 'Luận điểm đầu tư']];
  async function loadNotes(sym) {
    if (!sym || barsCache[sym] || state.noteLoading[sym]) { renderNotes(); return; }
    state.noteLoading[sym] = true;
    renderNotes();
    try { await loadBars(sym); } catch (e) { /* báo lỗi trong khung */ }
    state.noteLoading[sym] = false;
    if (state.selected === sym) renderNotes();
  }
  // Bản tự động: tính lại mỗi lần vẽ (theo giả định định giá đang dùng), từ nến đã tải.
  function notesAuto(sym) {
    const d = cur(), c = barsCache[sym];
    if (!d || !d.result || !c) return null;
    const row = d.result.rows.find((y) => y.symbol === sym), company = d.companies.find((x) => x.symbol === sym);
    if (!row || !company) return null;
    try {
      const rep = buildReport(sym, row, company, c.bars, indexCache && indexCache.bars);
      const thesis = rep.valuation && rep.valuation.fair != null ? VST.techReport._.investmentThesis(rep, { recs: cfg.report.valuationRecs, buyMargin: cfg.report.buyMargin }) : [];
      return { concl: VST.techReport._.conclusion(rep), thesis: thesis };
    } catch (e) { return { error: (e && e.message) || 'Không viết được kết luận.' }; }
  }
  function notesOf(sym) {
    const auto = notesAuto(sym), ed = state.noteEdits[sym] || {};
    if (!auto) return null;
    return { auto: auto, concl: ed.concl || auto.concl || [], thesis: ed.thesis || auto.thesis || [], edited: { concl: !!ed.concl, thesis: !!ed.thesis } };
  }
  function renderNotes() {
    const box = $('pr-review-notes');
    if (!box || $('pr-review').hidden) return;
    const sym = state.selected;
    if (state.noteEditing && box.querySelector('textarea')) return; // đang sửa: không vẽ lại mất chữ
    const n = notesOf(sym);
    if (!n) { box.innerHTML = '<p class="dim">' + (state.noteLoading[sym] ? 'Đang tải dữ liệu giá ' + esc(sym) + ' để viết kết luận…' : 'Chưa tải được dữ liệu giá để viết kết luận.') + '</p>'; return; }
    if (n.auto.error) { box.innerHTML = '<p class="dim">' + esc(n.auto.error) + '</p>'; return; }
    box.innerHTML = NOTES.map(function (x) {
      const key = x[0], paras = n[key], editing = state.noteEditing === key;
      const head = '<div class="pr-note-head"><h3>' + esc(x[1]) + '</h3>' + (n.edited[key] ? '<span class="pr-note-tag">Đã sửa</span>' : '') +
        (editing ? '' : (paras.length ? '<button type="button" class="btn btn-sm" data-note-act="edit" data-note="' + key + '">Sửa</button>' : '') +
          (n.edited[key] ? '<button type="button" class="btn btn-sm" data-note-act="auto" data-note="' + key + '">Dùng bản tự động</button>' : '')) + '</div>';
      if (!paras.length) return '<div class="pr-note">' + head + '<p class="dim">Chưa đủ dữ liệu định giá.</p></div>';
      if (editing) {
        return '<div class="pr-note">' + head + '<textarea class="input pr-note-ta" data-note="' + key + '" rows="12" aria-label="' + esc(x[1]) + '">' + esc(paras.join('\n\n')) + '</textarea>' +
          '<p class="form-hint">Mỗi đoạn cách nhau một dòng trống.</p><div class="pr-note-act">' +
          '<button type="button" class="btn btn-sm btn-primary" data-note-act="save" data-note="' + key + '">Lưu</button>' +
          '<button type="button" class="btn btn-sm" data-note-act="cancel" data-note="' + key + '">Hủy</button></div></div>';
      }
      return '<div class="pr-note">' + head + '<div class="pr-rbody">' + paras.map((t) => '<p>' + esc(t) + '</p>').join('') + '</div></div>';
    }).join('') + '<p class="form-hint">Bản đã sửa được dùng khi bấm "Đánh giá chi tiết" (giữ đến khi tải lại trang).</p>';
  }
  function noteAction(e) {
    const b = e.target.closest('[data-note-act]');
    if (!b || !state.selected) return;
    const key = b.dataset.note, act = b.dataset.noteAct, sym = state.selected;
    if (act === 'edit') { state.noteEditing = key; renderNotesNow(); const ta = $('pr-review-notes').querySelector('textarea'); if (ta) ta.focus(); return; }
    if (act === 'cancel') { state.noteEditing = null; renderNotesNow(); return; }
    if (act === 'save') {
      const ta = $('pr-review-notes').querySelector('textarea[data-note="' + key + '"]');
      const paras = ta ? ta.value.split(/\n\s*\n/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean) : [];
      const auto = (notesAuto(sym) || {})[key] || [];
      const ed = state.noteEdits[sym] = state.noteEdits[sym] || {};
      if (!paras.length || paras.join('\n') === auto.join('\n')) delete ed[key]; else ed[key] = paras;
      state.noteEditing = null;
      renderNotesNow();
      return;
    }
    if (act === 'auto') {
      if (state.noteEdits[sym]) delete state.noteEdits[sym][key];
      renderNotesNow();
    }
  }
  function renderNotesNow() { const ed = state.noteEditing; state.noteEditing = null; $('pr-review-notes').innerHTML = ''; state.noteEditing = ed; renderNotes(); }

  function verdictClass(v) {
    const list = cfg.review.verdict.ge;
    const i = list.findIndex((x) => x[1] === v);
    return i <= 0 ? 'up' : i === list.length - 1 ? 'down' : i === 1 ? 'up' : 'ref';
  }

  async function copyReview() {
    const rv = currentReview();
    if (!rv) return;
    const btn = $('pr-review-copy');
    try {
      const n = notesOf(rv.symbol);
      await navigator.clipboard.writeText(rv.text + (n ? NOTES.filter((x) => n[x[0]].length).map((x) => '\n\n' + x[1] + '\n' + n[x[0]].join('\n')).join('') : ''));
    } catch (e) {
      // Trình duyệt chặn clipboard: chọn sẵn đoạn văn để người dùng tự sao chép.
      const range = document.createRange();
      range.selectNodeContents($('pr-review-body'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      btn.textContent = 'Đã chọn, nhấn Ctrl+C';
      return;
    }
    btn.textContent = 'Đã sao chép';
    setTimeout(function () { btn.textContent = 'Sao chép'; }, 1500);
  }

  // ---------- Tiện ích ----------

  function busy(on, text, frac) {
    $('pr-loading').hidden = !on;
    $('pr-file').disabled = !!on;
    $('pr-file-label').textContent = on ? 'Đang đọc…' : (hasShared() ? 'Dùng file của riêng bạn' : state.data.corp || state.data.bank || state.data.sec ? 'Nạp file khác' : 'Nạp file FiinPro');
    if (on) {
      $('pr-progress-text').textContent = text;
      $('pr-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
    }
  }
  function hasShared() { return FILE_KINDS.some((k) => state.data[k] && state.data[k].shared); }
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
    if (kind === 'num') return fmtNum(v, 0);
    return fmtNum(v, 2);
  }
  function fmtClock(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fmtStamp(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return fmtClock(ms) + ' ngày ' + p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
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
      localStorage.setItem(STORE_KEY, JSON.stringify({ kind: state.kind, macro: state.macro, ivFactor: state.ivFactor, view: state.view, valuation: state.valAssume }));
    } catch (e) { /* bỏ qua: chế độ ẩn danh hoặc bị chặn lưu trữ */ }
  }
});
