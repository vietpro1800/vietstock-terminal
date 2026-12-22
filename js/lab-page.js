// Trang Phòng phân tích (lab.html: Chứng khoán VN; fx-lab.html, cr-lab.html, us-lab.html: Forex & Vàng, Coin, Chứng khoán Mỹ).
// File này: khung trang (tab công cụ, dòng báo, ô tìm mã). Phần dùng chung ở js/lab-core.js; mỗi công cụ ở một file js/lab-<tên>.js
// tự đăng ký vào VST.labTools: { id, label, markets?, mount(pane, env) → { show() } | undefined }.
// env = { mk ('vn' | 'fx' | 'cr' | 'us'), def (VST.markets, null với VN), data, profile, store, fmt, symbolBox, seg… }.
// Mở thẳng công cụ: lab.html?tab=correl; kèm mã: ?tab=season&symbol=HPG.
(function (root) {
  'use strict';
  const VST = root.VST;
  if (typeof document === 'undefined' || !document.getElementById('lab')) return;
  const esc = VST.labChart.esc;
  const L = VST.lab, fmt = L.fmt, parseNum = L.parseNum, normSymbol = L.normSymbol, nameOf = L.nameOf, makeStore = L.makeStore, makeData = L.makeData;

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
