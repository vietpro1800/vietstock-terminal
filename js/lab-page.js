// Trang Phòng phân tích (lab.html: Chứng khoán VN; fx-lab.html, cr-lab.html, us-lab.html: Forex & Vàng, Crypto, Thị Trường Mỹ).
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
    const tools = [{ id: 'home', label: 'Chọn công cụ', mount: mountHome }].concat(VST.labTools.filter(function (t) { return !t.markets || t.markets.indexOf(mk) >= 0; }));
    const host = $('lab');
    const inst = {};
    const qs = new URLSearchParams(location.search);
    let current = null, forced = null, homePick = null; // forced: mã chọn ở trang "Chọn công cụ", áp cho mọi công cụ xem một mã

    host.innerHTML = '<nav class="tabs lab-tabs" role="tablist" aria-label="Công cụ phân tích">' + tools.map(function (t) {
      return '<button type="button" role="tab" id="lab-tab-' + t.id + '" data-tab="' + t.id + '" aria-controls="lab-pane-' + t.id + '" aria-selected="false">' + esc(t.label) + '</button>';
    }).join('') + '</nav>' + tools.map(function (t) {
      return '<section class="lab-pane" role="tabpanel" id="lab-pane-' + t.id + '" aria-labelledby="lab-tab-' + t.id + '" hidden></section>';
    }).join('');

    if (!(def && def.prefer) && VST.companyNames) VST.companyNames.load().catch(function () {}); // tên công ty cho ô mã
    const env = {
      mk: mk, def: def, data: data, profile: ctx.profile, store: store, fmt: fmt, parseNum: parseNum, nameOf: nameOf,
      // Forex, Coin, Mỹ: không ra mã thì tìm theo tên trong danh sách của thị trường ("ethereum", "euro", "apple").
      norm: function (raw) { return normSymbol(raw, def ? def.prefer : null) || (def && VST.markets ? VST.markets.normSymbol(def, raw) : null); },
      // Mã mặc định, chỉ số so sánh của thị trường.
      defaultSymbol: def ? def.defaultSymbol : 'VNINDEX',
      benchmark: def ? def.benchmark : 'VNINDEX',
      ppy: def ? def.ppy : 250,
      status: function (text, state) { $('status-text').textContent = text; $('status-dot').className = 'dot ' + (state || ''); },
      notice: function (text) { $('notice-text').textContent = text || ''; $('notice').hidden = !text; },
      querySymbol: function () { const s = forced || qs.get('symbol'); return s ? env.norm(s) : null; },
      errorText: function (e) { return e && e.name === 'DataError' ? e.message : 'Không tải được dữ liệu. Vui lòng thử lại.'; },
      symbolBox: symbolBox, seg: seg, catalog: catalog, open: setTab,
      // Dùng một mã cho mọi công cụ xem một mã (trừ công cụ gọi): công cụ đã mở thì dựng lại với mã mới.
      useSymbol: function (s, keep) { forced = s; tools.forEach(function (t) { if (t.id !== keep && INFO[t.id] && INFO[t.id][3] && inst[t.id]) reset(t.id); }); },
    };

    // Bỏ công cụ đã mở để lần sau dựng lại từ đầu (đổi mã chung).
    function reset(id) { delete inst[id]; const old = $('lab-pane-' + id); old.replaceWith(old.cloneNode(false)); }

    // ---------- Trang chọn công cụ ----------
    // [nhóm, mô tả, nét vẽ biểu tượng 24×24, xem một mã?]
    const INFO = {
      check: [0, 'Đang có điểm mua không, điểm so với cả thị trường, vướng gì', 'M4 12l5 5L20 6', 1],
      season: [0, 'Tháng nào, thứ mấy hay tăng; quanh Tết, đáo hạn', 'M4 20V10M9 20V5M14 20v-8M19 20V8', 1], event: [0, 'Giảm sốc, quá bán, đỉnh mới… sau đó giá đi đâu', 'M3 15h5l3-9 4 13 2-6h4', 1],
      analog: [0, 'Đoạn quá khứ có đường giá giống hiện tại nhất', 'M3 17c4 0 4-9 8-9s4 9 10 4M3 21c4 0 4-9 8-9', 1], profile: [0, 'Ngày xấu mất bao nhiêu, vùng giá sắp tới', 'M3 12h4M7 12l14-7M7 12l14 7M7 12h14', 1],
      session: [0, 'Giờ nào hay tăng, lấp khoảng trống, lãi qua đêm', 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l4 2', 1],
      why: [0, 'Do thị trường, do ngành hay chuyện riêng của mã', 'M12 4v6M12 10l-7 9M12 10l7 9M9 4h6', 1], night: [0, 'Mỹ, vàng, dầu chạy đêm qua thì sáng nay ra sao', 'M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z', 1],
      value: [0, '6 cách định giá, giá mua an toàn, giá đang kỳ vọng gì', 'M12 3v18M7 7h7a3 3 0 010 6H9a3 3 0 000 6h8', 1], correl: [1, 'Mã nào đi cùng nhau, beta, phân tán thật', 'M6 6h5v5H6zM13 6h5v5h-5zM6 13h5v5H6zM13 13h5v5h-5z', 0],
      pairs: [1, 'Hai mã cùng ngành, mã nào đang rẻ hơn', 'M3 9c5 0 5-4 9-4s4 4 9 4M3 15c5 0 5 4 9 4s4-4 9-4', 0], race: [1, 'Cổ phiếu, vàng, coin, tiết kiệm: ai về trước', 'M4 6h14M4 12h9M4 18h16', 0],
      channel: [0, 'Giá đang rẻ hay đắt so với xu hướng nhiều năm', 'M3 20L21 9M3 14L21 3M3 17l5-1 4-5 4 1 5-6', 1], bottom: [1, 'Ở mỗi đáy lớn của VN-Index, nhóm nào tạo đáy trước', 'M3 5l5 9 3-4 3 8 7-13M9 21h10', 0], alloc: [2, 'Cổ phiếu, vàng, tiết kiệm theo tỷ lệ, cân bằng lại', 'M4 20h16M6 20V9h4v11M14 20V4h4v16', 0],
      folio: [2, 'Chia vốn cho nhiều mã, kiểm chứng và giả lập', 'M12 3a9 9 0 109 9h-9zM15 3.5A9 9 0 0120.5 9H15z', 0], risk: [2, 'Mua bao nhiêu, cắt lỗ ở đâu, Kelly, ký quỹ', 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z', 1],
      dca: [2, 'Mua đều mỗi tháng, lãi kép, kế hoạch dài hạn', 'M4 19c6 0 12-4 16-13M15 6h5v5', 1],
    };
    function mountHome(pane) {
      const groups = ['Hiểu một mã', 'So nhiều mã', 'Lập kế hoạch'];
      const card = function (t) {
        const x = INFO[t.id] || [2, '', 'M4 12h16', 0];
        return '<button type="button" class="lab-tool" data-go="' + t.id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + x[2] + '"/></svg><b>' + esc(t.label) + '</b><small>' + esc(x[1]) + '</small></button>';
      };
      pane.classList.add('lab-home');
      pane.innerHTML = '<div class="panel lab-homebar"><div><h2>Phòng phân tích</h2><p>Gõ một mã để khám nhanh và dùng cho mọi công cụ, hoặc chọn thẳng công cụ bên dưới.</p></div><form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã dùng cho mọi công cụ"><button class="btn btn-primary btn-sm" type="submit">Khám nhanh</button></form><p class="lab-homesym" hidden></p></div><div class="lab-check-box"></div>' +
        groups.map(function (g, i) {
          const l = tools.filter(function (t) { return t.id !== 'home' && (INFO[t.id] ? INFO[t.id][0] : 2) === i; });
          return l.length ? '<section><h3>' + g + '</h3><div class="lab-tools">' + l.map(card).join('') + '</div></section>' : '';
        }).join('');
      pane.addEventListener('click', function (e) { const b = e.target.closest('[data-go]'); if (b) setTab(b.dataset.go); });
      homePick = function (s) {
        env.useSymbol(s);
        const p = pane.querySelector('.lab-homesym');
        p.hidden = false;
        p.innerHTML = 'Đang dùng <b>' + esc(nameOf(s)) + '</b> cho mọi công cụ.';
        check(s);
      };
      symbolBox(pane.querySelector('form'), function (s) { homePick(s); });
      const box = pane.querySelector('.lab-check-box');
      let run = 0;
      if (forced || qs.get('symbol')) check(env.querySymbol());

      // Khám nhanh: vài dòng kết luận từ các công cụ, bấm để mở công cụ đó (js/quick-check.js).
      async function check(sym) {
        const id = ++run, bench = L.INDEX_NAME[sym];
        if (!sym || !VST.quickCheck) return;
        box.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang khám nhanh ' + esc(nameOf(sym)) + '…</p></div>';
        try {
          const vnStock = mk === 'vn' && !bench && !data.isWorld(sym);
          const got = await Promise.all([data.load(sym, 0), vnStock && VST.ValuationHistorySource ? new VST.ValuationHistorySource().get(sym).catch(function () { return null; }) : null]);
          if (id !== run) return;
          const bars = got[0], K = VST.calc, h = got[1] && got[1].quarterly ? K.fromHistory(got[1].quarterly) : null;
          let value = null;
          if (h && h.eps > 0) {
            const price = bars[bars.length - 1].close * 1000, pe = K.peSeries(bars.filter(function (b) { return b.time > Date.now() / 1000 - 5 * 365.25 * 86400; }), got[1].quarterly, 1000, 45);
            const list = K.valueAll({ price: price, eps: h.eps, bvps: h.bvps, dps: null, roe: h.roe, g: h.g, gL: 0.04, r: 0.13, n: 5, pe: pe ? Math.min(30, pe.median) : null, peLo: pe && pe.p25, peHi: pe && pe.p75, y: 0.08 });
            const b = K.blend(list, list.map(function (m) { return m.id; }), price, 0.25);
            if (b) value = { upside: b.upside, n: b.n };
          }
          const info = vnStock && VST.universe && VST.universe.info[sym];
          const items = VST.quickCheck.run({ bars: bars, ppy: env.ppy, today: VST.season.dayOf(Date.now() / 1000), limit: info ? { hose: 0.07, hnx: 0.1, upcom: 0.15 }[VST.exchanges ? VST.exchanges.next(sym, info.exchange, bars[bars.length - 1].time) : info.exchange] : null, value: value, vn: !!info, hasVol: !def || def.hasVol,
            px: function (v) { return vnStock ? fmt.num(Math.round(v * 100) * 10, 0) : fmt.trim(v, v < 1 ? 5 : v < 100 ? 3 : 2); } });
          box.innerHTML = items.length ? '<div class="panel lab-card"><div class="lab-title"><h2>Khám nhanh ' + esc(nameOf(sym)) + '</h2><span>đến ' + VST.season.fmtDay(VST.season.dayOf(bars[bars.length - 1].time)) + '</span></div><div class="lab-cards lab-checks">' + items.map(function (x, i) {
            return '<button type="button" class="lab-opt" data-go="' + x.tool + '" data-i="' + i + '"><small>' + esc(x.title) + '</small><b class="' + x.cls + '">' + esc(x.value) + '</b><p>' + esc(x.text) + '</p></button>'; }).join('') + '</div></div>'
            : '<div class="panel lab-card"><p class="state-msg is-empty">Mã này chưa đủ một năm dữ liệu để khám.</p></div>';
          // Ô "Đang xảy ra": mở đúng tình huống đó.
          items.forEach(function (x, i) { if (x.cond) box.querySelector('[data-i="' + i + '"]').addEventListener('click', function () { store.set('event.list', x.cond); if (inst.event) reset('event'); }); });
        } catch (e) { if (id === run) box.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>'; }
      }
    }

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
          // VN: đưa danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật) lên đầu danh sách gợi ý.
          popular: function () { return def ? VST.markets.suggestions(def).slice(0, 30) : ['VNINDEX', 'VN30'].concat(VST.watchStore ? VST.watchStore.list().slice(0, 30) : VST.config.boardSymbols); },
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
        if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' });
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
    // Trang khác mở lab.html?symbol=…&tab=… khi trang này đang chạy: đổi mã, không tải lại trang.
    VST.pageNav = function (search) {
      const p = new URLSearchParams(search), t = p.get('tab'), s = p.get('symbol') ? env.norm(p.get('symbol')) : null;
      if (!s) { if (t) setTab(t); return; }
      setTab('home');
      homePick(s);
      if (t && t !== 'home') setTab(t);
    };
    setTab(qs.get('tab') || (qs.get('symbol') ? 'home' : store.get('tab', 'home')));
    // Phông chữ nạp xong thì hàng tab rộng thêm: đưa lại tab đang mở vào giữa.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { const b = $('lab-tab-' + current); if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
