// Trang Phòng phân tích (lab.html: Chứng khoán VN; fx-lab.html, cr-lab.html, us-lab.html: Forex & Vàng, Coin, Chứng khoán Mỹ).
// File này: khung trang (tab công cụ, dòng báo, ô tìm mã, bộ nhớ nến dùng chung). Mỗi công cụ ở một file js/lab-<tên>.js,
// tự đăng ký vào VST.labTools: { id, label, markets?, mount(pane, env) → { show() } | undefined }.
// env = { mk ('vn' | 'fx' | 'cr' | 'us'), def (VST.markets hoặc bản VN), data, profile, store, fmt, el, symbolBox, chips, seg }.
// Mở thẳng công cụ: lab.html?tab=correl; kèm mã: ?tab=season&symbol=HPG.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  VST.labTools = VST.labTools || [];
  const esc = VST.escapeHtml || VST.labChart.esc;

  // ---------- Định dạng số kiểu Việt Nam ----------
  const fmt = {
    num: function (v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); },
    // v là tỷ lệ (0,05 = 5%).
    pct: function (v, d) { return v == null || !isFinite(v) ? '–' : (v * 100).toFixed(d == null ? 1 : d).replace('.', ',') + '%'; },
    signed: function (v, d) { return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) * 100).toFixed(d == null ? 1 : d).replace('.', ',') + '%'; },
    dec: function (v, d) { return v == null || !isFinite(v) ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 2 : d).replace('.', ','); },
    cls: function (v) { return v == null || !isFinite(v) || v === 0 ? '' : v > 0 ? 'up' : 'down'; },
    // Tiền đồng rút gọn: 1.250.000.000 → 1,25 tỷ.
    vnd: function (v) {
      if (v == null || !isFinite(v)) return '–';
      const a = Math.abs(v);
      if (a >= 1e9) return fmt.trim(v / 1e9, 2) + ' tỷ';
      if (a >= 1e6) return fmt.trim(v / 1e6, 1) + ' triệu';
      return Math.round(v).toLocaleString('vi-VN') + ' đ';
    },
    trim: function (v, d) { return v.toLocaleString('vi-VN', { maximumFractionDigits: d }); },
  };

  // Đọc số người dùng gõ: "1.250.000,5" (kiểu VN) hoặc "1250000.5"; rỗng / sai → null.
  function parseNum(s) {
    s = String(s == null ? '' : s).trim().replace(/\s|đ|%|usd/gi, '').replace(/−/g, '-');
    if (!s) return null;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const v = Number(s);
    return isFinite(v) ? v : null;
  }

  // ---------- Kho nhớ lựa chọn (localStorage, mỗi thị trường một khóa) ----------
  function makeStore(mk) {
    const KEY = 'vst.lab.' + mk + '.v1';
    let o = null;
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { o = null; }
    o = o && typeof o === 'object' ? o : {};
    return {
      get: function (k, d) { return o[k] === undefined || o[k] === null ? d : o[k]; },
      set: function (k, v) { o[k] = v; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* đầy: bỏ qua */ } },
    };
  }

  // ---------- Nến ngày dùng chung cho mọi công cụ ----------
  // load(mã, số năm | 0 = toàn bộ) → Promise<nến>; bản dài hơn đã tải thì cắt ra dùng. many(mã[], năm, onProgress) → { mã: { bars } | { error } }.
  const MAX_FROM = Date.UTC(2000, 6, 1) / 1000;
  function makeData() {
    const vn = new VST.VndirectSource({ batchSize: 6 });
    const world = VST.WorldSource && VST.assets ? new VST.WorldSource((VST.config && VST.config.globalAssets) || []) : null;
    const mem = {}; // mã → { from, p, at }
    function isWorld(sym) { return !!(world && world.has(sym)); }
    function load(sym, years) {
      const now = Math.floor(Date.now() / 1000);
      const from = years ? Math.max(MAX_FROM, now - Math.round(years * 365.25) * 86400) : MAX_FROM;
      const hit = mem[sym];
      const cut = function (bars) { return bars.filter(function (b) { return b.time >= from - 86400; }); };
      if (hit && hit.from <= from + 86400 && Date.now() - hit.at < 20 * 60000) return hit.p.then(cut);
      const src = isWorld(sym) ? world : vn;
      const p = src.getHistoryRange(sym, from, now + 3600);
      mem[sym] = { from: from, p: p, at: Date.now() };
      p.catch(function () { if (mem[sym] && mem[sym].p === p) delete mem[sym]; });
      return p.then(cut);
    }
    async function many(symbols, years, onProgress) {
      const out = {};
      let next = 0, done = 0;
      const worker = async function () {
        while (next < symbols.length) {
          const s = symbols[next++];
          try { out[s] = { bars: await load(s, years) }; } catch (e) { out[s] = { error: e }; }
          done++;
          if (onProgress) onProgress(done, symbols.length);
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, symbols.length) }, worker));
      return out;
    }
    return { load: load, many: many, isWorld: isWorld, vn: vn, world: world };
  }

  // ---------- Mã ----------
  const INDEX_NAME = { VNINDEX: 'VN-Index', VN30: 'VN30', HNX: 'HNX-Index', HNX30: 'HNX30', UPCOM: 'UPCoM-Index', VN30F1M: 'VN30F1M', VN30F2M: 'VN30F2M' };
  function isVn(s) { return !!INDEX_NAME[s] || !!(VST.universe && VST.universe.info[s]); }
  function normSymbol(raw, prefer) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const A = VST.assets;
    const up = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!prefer && isVn(up)) return up;
    const c = A ? A.canonical(s, isVn, prefer || null) : up;
    if (c && (isVn(c) || (A && A.world(c)))) return c;
    return isVn(up) ? up : null;
  }
  function nameOf(sym) {
    if (INDEX_NAME[sym]) return INDEX_NAME[sym];
    const w = VST.assets && VST.assets.world(sym);
    if (!w) return sym;
    if (w.type === 'fx') return sym.slice(0, 3) + '/' + sym.slice(3);
    if (w.type === 'crypto') return sym.replace(/USDT?$/, '');
    if (sym === 'XAUUSD') return 'Vàng';
    return w.type === 'us' ? (w.kind === 'index' ? w.name : w.ticker) : w.name.replace(/ \(.*\)$/, '');
  }

  // Tải chuỗi về máy thành file.
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  VST.lab = { download: download, fmt: fmt, parseNum: parseNum, normSymbol: normSymbol, nameOf: nameOf, isVn: isVn, makeStore: makeStore, makeData: makeData, INDEX_NAME: INDEX_NAME };

  if (typeof document === 'undefined' || !document.getElementById('lab')) return;

  VST.auth.guard().then(function (ctx) {
    const page = document.documentElement.dataset.page || 'lab';
    const def = VST.markets && VST.markets.current();
    const mk = def ? def.id : 'vn';
    const $ = function (id) { return document.getElementById(id); };
    VST.auth.mountUserBar($('user-bar'), ctx.profile, page);
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });

    const store = makeStore(mk);
    const data = makeData();
    const tools = VST.labTools.filter(function (t) { return !t.markets || t.markets.indexOf(mk) >= 0; });
    const host = $('lab');
    const inst = {};
    const qs = new URLSearchParams(location.search);
    let current = null;

    host.innerHTML = '<nav class="tabs lab-tabs" role="tablist" aria-label="Công cụ phân tích">' + tools.map(function (t) {
      return '<button type="button" role="tab" id="lab-tab-' + t.id + '" data-tab="' + t.id + '" aria-controls="lab-pane-' + t.id + '" aria-selected="false">' + esc(t.label) + '</button>';
    }).join('') + '</nav>' + tools.map(function (t) {
      return '<section class="lab-pane" role="tabpanel" id="lab-pane-' + t.id + '" aria-labelledby="lab-tab-' + t.id + '" hidden></section>';
    }).join('');

    const env = {
      mk: mk, def: def, data: data, profile: ctx.profile, store: store, fmt: fmt, parseNum: parseNum, nameOf: nameOf,
      norm: function (raw) { return normSymbol(raw, def ? def.prefer : null); },
      // Mã mặc định, chỉ số so sánh của thị trường.
      defaultSymbol: def ? def.defaultSymbol : 'VNINDEX',
      benchmark: def ? def.benchmark : 'VNINDEX',
      ppy: def ? def.ppy : 250,
      status: function (text, state) { $('status-text').textContent = text; $('status-dot').className = 'dot ' + (state || ''); },
      notice: function (text) { $('notice-text').textContent = text || ''; $('notice').hidden = !text; },
      querySymbol: function () { const s = qs.get('symbol'); return s ? env.norm(s) : null; },
      errorText: function (e) { return e && e.name === 'DataError' ? e.message : 'Không tải được dữ liệu. Vui lòng thử lại.'; },
      symbolBox: symbolBox, seg: seg, catalog: catalog, open: setTab,
    };

    function catalog() {
      const c = VST.config.derivatives;
      return VST.assets.catalog({ universe: VST.universe, derivatives: VST.universe && c ? c.contracts : [] });
    }

    // Ô nhập mã có danh sách gợi ý (js/symbol-search.js). onPick(mã đã chuẩn hóa).
    function symbolBox(form, onPick) {
      const input = form.querySelector('input');
      const go = function (sym) {
        const s = env.norm(sym);
        if (!s) { env.notice('Không tìm thấy mã "' + String(sym).trim().toUpperCase() + '". Hãy chọn trong danh sách gợi ý.'); return; }
        env.notice('');
        input.value = '';
        input.blur();
        onPick(s);
      };
      if (VST.SymbolSearch && VST.assets) {
        VST.SymbolSearch.attach(input, {
          catalog: catalog,
          popular: function () { return def ? VST.markets.suggestions(def).slice(0, 30) : ['VNINDEX', 'VN30'].concat(VST.config.boardSymbols); },
          onPick: go,
          loadCrypto: mk === 'cr' && data.world ? function () { return data.world.cryptoList(); } : null,
        });
      }
      form.addEventListener('submit', function (e) { e.preventDefault(); if (input.value.trim()) go(input.value); });
    }

    // Hàng nút chọn một: seg(phần tử, [{ id, label }], đang chọn, fn(id)).
    function seg(box, items, value, fn) {
      const paint = function (v) {
        box.querySelectorAll('button').forEach(function (b) {
          const on = b.dataset.v === String(v);
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on);
        });
      };
      box.classList.add('seg', 'lab-seg');
      box.innerHTML = items.map(function (x) { return '<button type="button" data-v="' + esc(x.id) + '"' + (x.title ? ' title="' + esc(x.title) + '"' : '') + '>' + esc(x.label) + '</button>'; }).join('');
      paint(value);
      box.onclick = function (e) {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        paint(b.dataset.v);
        fn(b.dataset.v);
      };
      return paint;
    }

    function setTab(id, focus) {
      const t = tools.filter(function (x) { return x.id === id; })[0] || tools[0];
      if (!t) return;
      current = t.id;
      store.set('tab', t.id);
      host.querySelectorAll('.lab-tabs button').forEach(function (b) {
        const on = b.dataset.tab === t.id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on);
        b.tabIndex = on ? 0 : -1;
        if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (on && focus) b.focus();
      });
      tools.forEach(function (x) { $('lab-pane-' + x.id).hidden = x.id !== t.id; });
      env.notice('');
      env.status('Sẵn sàng', 'ok');
      if (!inst[t.id]) inst[t.id] = t.mount($('lab-pane-' + t.id), env) || {};
      else if (inst[t.id].show) inst[t.id].show();
    }
    host.querySelector('.lab-tabs').addEventListener('click', function (e) {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab);
    });
    host.querySelector('.lab-tabs').addEventListener('keydown', function (e) {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const i = tools.findIndex(function (t) { return t.id === current; });
      setTab(tools[(i + d + tools.length) % tools.length].id, true);
    });
    VST.pageNav = function (search) { const t = new URLSearchParams(search).get('tab'); if (t) setTab(t); };
    setTab(qs.get('tab') || store.get('tab', tools[0] && tools[0].id));
  });
})(typeof window !== 'undefined' ? window : globalThis);
