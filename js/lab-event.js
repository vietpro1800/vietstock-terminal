// Phòng phân tích – công cụ "Rồi sao nữa?": chọn một điều kiện (giảm mạnh, RSI quá bán, đỉnh 1 năm…) → trong quá khứ giá đi tiếp thế nào so với ngày bất kỳ.
// Phép tính ở js/precedent.js (VST.precedent).
(function () {
  'use strict';
  const VST = window.VST;
  const P = VST.precedent, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const YEARS = [{ id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '0', label: 'Toàn bộ' }];
  const PRE = [['Giảm sốc', [{ id: 'drop', args: { x: 5, n: 3 } }]], ['Rơi 20% từ đỉnh', [{ id: 'dd', args: { x: 20 } }]], ['Quá bán', [{ id: 'rsilo', args: { x: 30 } }]], ['Đỉnh mới 1 năm', [{ id: 'high' }]],
    ['Vượt trung bình 200', [{ id: 'maup', args: { n: 200 } }]], ['Giảm 5 phiên liền', [{ id: 'down', args: { n: 5 } }]], ['Quá bán khi xu hướng tăng', [{ id: 'rsilo', args: { x: 35 } }, { id: 'above' }]]];

  function mount(pane, env) {
    const mk = env.mk;
    const G = function (k, d) { return env.store.get('event.' + k, d); }, W = function (k, v) { env.store.set('event.' + k, v); };
    const clean = function (l) { return (Array.isArray(l) ? l : []).filter(function (x) { return x && P.cond(x.id); }).slice(0, 2).map(function (x) { return { id: x.id, args: P.cleanArgs(P.cond(x.id), x.args) }; }); };
    const st = { sym: env.querySymbol() || G('sym', env.defaultSymbol), years: String(G('years', '0')), gap: G('gap', 10), list: clean(G('list', null)), h: G('h', 20), token: 0 };
    if (!st.list.length) st.list = clean(PRE[0][1]);
    const hasVol = !env.def || env.def.hasVol;
    const FM = VST.formula, conds = P.CONDITIONS.filter(function (c) { return hasVol || !c.vol; }).concat(FM ? [P.OWN] : []);
    if (!FM) st.list = st.list.filter(function (x) { return x.id !== 'own'; });
    const FS = FM ? FM.SCANS.filter(function (x) { const f = FM.compile(x.code, 'scan'); return (mk === 'vn' || !f.needsIndex) && (hasVol || !f.needsVolume); }) : [];
    // Công thức đang dùng: của công cụ này, chưa có thì lấy công thức ở tab Lọc mã của cùng thị trường.
    st.code = G('code', '') || (function () { try { return JSON.parse(localStorage.getItem('vst.scan.' + (mk === 'vn' ? '' : mk + '.') + 'v1')).code || ''; } catch (e) { return ''; } })() || (FS.length ? FS[FS.length - 1].code : '');
    if (!st.list.length) st.list = clean(PRE[0][1]);
    const quick = mk === 'vn' ? [['VNINDEX', 'VN-Index'], ['VN30', 'VN30'], ['HPG', 'HPG'], ['FPT', 'FPT'], ['VCB', 'VCB'], ['SSI', 'SSI']] : mk === 'us' ? [['SPX', 'S&P 500'], ['QQQ', 'QQQ'], ['AAPL', 'AAPL'], ['NVDA', 'NVDA']]
      : mk === 'cr' ? [['BTCUSD', 'BTC'], ['ETHUSD', 'ETH'], ['SOLUSDT', 'SOL']] : [['XAUUSD', 'Vàng'], ['EURUSD', 'EUR/USD'], ['USDJPY', 'USD/JPY'], ['USOIL', 'Dầu WTI']];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Rồi sao nữa?</h2><p class="form-hint">Chọn một tình huống, trang tìm mọi lần nó từng xảy ra và xem giá đi tiếp thế nào.</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Tình huống mẫu</span><div class="lab-chips" data-r="pre">' + PRE.map(function (p, i) { return '<button type="button" class="lab-pill" data-p="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '</div></div>' +
      '<div data-r="conds" class="lab-conds"></div>' +
      '<div class="form-field"><span>Dữ liệu</span><div data-r="years"></div></div><label class="form-field"><span>Hai lần cách nhau ít nhất (phiên)</span><input class="input" data-n="gap"></label>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Con số đáng xem nhất là <b>chênh so với ngày bất kỳ</b>: thị trường vốn hay tăng, nên "sau đó tăng 2%" chưa chắc đã đặc biệt.</li>' +
        '<li>Dấu ● nghĩa là chênh lệch khó giải thích bằng may rủi (ít nhất 10 lần, |t| trên 2). Thử nhiều tình huống thì sẽ luôn gặp vài dấu ● tình cờ.</li><li>Dưới 10 lần xảy ra thì chỉ nên coi là câu chuyện, không phải quy luật.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    q('pre').addEventListener('click', function (e) { const b = e.target.closest('[data-p]'); if (b) { st.list = clean(PRE[b.dataset.p][1]); W('list', st.list); drawConds(); draw(); } });
    env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; W('years', v); draw(); });
    VST.lab.bindNumber(pane.querySelector('[data-n="gap"]'), st.gap, { min: 1, max: 250, d: 0 }, function (v) { st.gap = v; W('gap', v); draw(); });
    out.addEventListener('click', function (e) { const b = e.target.closest('[data-h]'); if (b) { st.h = Number(b.dataset.h); W('h', st.h); draw(); out.scrollTop = 0; } });
    drawConds();
    pick(st.sym);

    function drawConds() {
      const box = q('conds');
      box.innerHTML = [0, 1].map(function (k) {
        const cur = st.list[k], c = cur && P.cond(cur.id);
        return '<div class="lab-cond"><label class="form-field"><span>' + (k ? 'Và cùng lúc (không bắt buộc)' : 'Khi giá') + '</span><select class="input" data-c="' + k + '">' + (k ? '<option value="">Không thêm</option>' : '') +
          conds.map(function (x) { return '<option value="' + x.id + '"' + (cur && cur.id === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('') + '</select></label>' +
          (c && c.params.length ? '<div class="form-row">' + c.params.map(function (p) {
            return '<label class="form-field"><span>' + esc(p.label) + '</span>' + (p.choices ? '<select class="input" data-a="' + k + ':' + p.key + '">' + p.choices.map(function (v) { return '<option' + (cur.args[p.key] === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>' : '<input class="input" data-a="' + k + ':' + p.key + '">') + '</label>'; }).join('') + '</div>' : '') + '</div>';
      }).join('');
      if (st.list.some(function (x) { return x.id === 'own'; })) {
        box.insertAdjacentHTML('beforeend', '<div class="qt-formula"><div class="qt-fm-samples">' + FS.map(function (x) { return '<button type="button" class="btn btn-sm" data-fm="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') + '</div><textarea class="input qt-code" data-r="code" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="' + FM.MAX_LEN + '" aria-label="Công thức tự viết"></textarea><p class="form-hint" data-r="codemsg" role="status"></p>' +
          VST.formulaUi.help(mk === 'vn', '<li>Bắt buộc có dòng <code>loc = …</code>. Mỗi đợt chỉ tính phiên đầu tiên công thức đúng.</li>') + '</div>');
        const ta = q('code'), msg = function () { try { FM.compile(ta.value, 'scan'); q('codemsg').textContent = 'Công thức đúng.'; q('codemsg').className = 'form-hint up'; return true; } catch (e) { q('codemsg').textContent = e.message; q('codemsg').className = 'form-hint down'; return false; } };
        const use = function () { if (msg()) { st.code = ta.value; W('code', st.code); draw(); } };
        let tm = 0; ta.value = st.code; msg();
        ta.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(use, 500); });
        box.querySelectorAll('[data-fm]').forEach(function (b) { b.onclick = function () { ta.value = FS.filter(function (x) { return x.id === b.dataset.fm; })[0].code; use(); }; });
      }
      box.querySelectorAll('[data-c]').forEach(function (s) { s.onchange = function () { const k = Number(s.dataset.c); if (!s.value) st.list.splice(k, 1); else st.list[k] = { id: s.value, args: P.cleanArgs(P.cond(s.value), {}) }; st.list = clean(st.list); W('list', st.list); drawConds(); draw(); }; });
      box.querySelectorAll('[data-a]').forEach(function (i) {
        const a = i.dataset.a.split(':'), cur = st.list[a[0]], p = P.cond(cur.id).params.filter(function (x) { return x.key === a[1]; })[0];
        const set = function (v) { cur.args[p.key] = v; cur.args = P.cleanArgs(P.cond(cur.id), cur.args); W('list', st.list); draw(); };
        if (p.choices) i.onchange = function () { set(Number(i.value)); };
        else VST.lab.bindNumber(i, cur.args[p.key], { min: p.min, max: p.max, d: p.int ? 0 : 1 }, set);
      });
    }

    async function pick(sym) {
      const token = ++st.token;
      st.sym = sym; W('sym', sym); env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải giá ' + esc(env.nameOf(sym)) + '…</p></div>';
      env.status('Đang tải…', 'loading');
      try {
        const bars = await env.data.load(sym, 0);
        if (token !== st.token) return;
        st.bars = bars; st.P = P.prep(bars);
        env.status('Đã tải ' + env.nameOf(sym), 'ok');
        draw();
      } catch (e) {
        if (token !== st.token) return;
        st.P = null; env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>';
      }
    }

    function draw() {
      if (!st.P) return;
      const p = st.P, y = Number(st.years), t0 = y ? Date.now() / 1000 - y * 365.25 * 86400 : 0;
      let start = 0; while (start < p.n && p.bars[start].time < t0) start++;
      if (st.list.some(function (x) { return x.id === 'own'; })) {
        let f; try { f = FM.compile(st.code, 'scan'); } catch (e) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(e.message) + '</p></div>'; return; }
        if (f.needsIndex && !st.index) {
          out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải VN-Index…</p></div>';
          env.data.load('VNINDEX', 0).then(function (b) { st.index = b; draw(); }, function () { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">Không tải được VN-Index. Thử lại sau ít phút.</p></div>'; });
          return;
        }
        p.own = f.run(p.bars, { index: st.index }).pass; start = Math.max(start, Math.min(p.n - 1, f.lookback()));
      }
      const idx = P.find(p, st.list, st.gap).filter(function (i) { return i >= start; });
      const text = st.list.map(function (x) { return P.cond(x.id).text(x.args); }).join(' và ');
      const name = esc(env.nameOf(st.sym));
      const now = idx.length && idx[idx.length - 1] === p.n - 1;
      if (!idx.length) { out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + S.fmtDay(S.dayOf(p.bars[start || 0].time)) + ' đến nay</span></div><p class="state-msg is-empty">Chưa lần nào ' + esc(text) + '. Hãy nới điều kiện hoặc chọn khoảng dữ liệu dài hơn.</p></div>'; return; }
      const s = P.study(p, idx, { start: start }), rows = s.rows;
      const cur = rows.filter(function (r) { return r.h === st.h; })[0] || rows[3], ev = cur.ev, b = cur.base;
      const hText = function (h) { return h + ' phiên' + (h === 20 ? ' (1 tháng)' : h === 60 ? ' (1 quý)' : h === 120 ? ' (nửa năm)' : h === 5 ? ' (1 tuần)' : ''); };
      const verdict = !ev ? '' : ev.n < 10 ? 'Mới có ' + ev.n + ' lần nên chưa kết luận được gì chắc chắn.' : cur.sig ? (cur.diff > 0 ? 'Tốt hơn ngày bất kỳ, khó giải thích chỉ bằng may rủi.' : 'Kém hơn ngày bất kỳ, khó giải thích chỉ bằng may rủi.') : 'Chênh lệch này vẫn có thể chỉ là may rủi.';
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + idx.length + ' lần ' + esc(text) + ' · từ ' + S.fmtDay(S.dayOf(p.bars[start || 0].time)) + '</span></div>' +
          (now ? '<p class="lab-warn">Phiên gần nhất đang đúng tình huống này.</p>' : '') +
          (ev ? '<div class="lab-kpis" style="margin-top:8px"><div class="lab-kpi"><span>Sau ' + hText(cur.h) + '</span><b class="' + F.cls(ev.mean) + '">' + F.signed(ev.mean, 1) + '</b><small>trung bình ' + ev.n + ' lần, ở giữa ' + F.signed(ev.median, 1) + '</small></div>' +
            '<div class="lab-kpi"><span>Số lần tăng</span><b>' + F.pct(ev.win, 0) + '</b><small>ngày bất kỳ: ' + F.pct(b.win, 0) + '</small></div><div class="lab-kpi"><span>Hơn ngày bất kỳ</span><b class="' + F.cls(cur.diff) + '">' + F.signed(cur.diff, 1) + (cur.sig ? '<b class="sig"> ●</b>' : '') + '</b><small>ngày bất kỳ trung bình ' + F.signed(b.mean, 1) + '</small></div>' +
            '<div class="lab-kpi"><span>Tệ nhất / tốt nhất</span><b>' + F.signed(ev.min, 0) + ' / ' + F.signed(ev.max, 0) + '</b><small>nửa số lần trong ' + F.signed(ev.p25, 0) + ' … ' + F.signed(ev.p75, 0) + '</small></div></div><p class="lab-lead" style="margin-top:10px">' + verdict + '</p>' + mktHtml() : '<p class="state-msg is-empty">Lần gần đây nhất chưa đủ ' + cur.h + ' phiên phía sau.</p>') + '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Đường đi trước và sau</h2></div><p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">Ở giữa</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">50% và 80% số lần</em></span><span style="color:var(--lab-c2)"><i class="dash"></i><em class="dim">Ngày bất kỳ (trung bình)</em></span></p><div class="lab-chart" data-r="path"></div></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Theo thời gian nắm giữ</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Sau</th><th>Số lần</th><th>Trung bình</th><th>Ngày bất kỳ</th><th>Chênh</th><th>Tỷ lệ tăng</th></tr></thead><tbody>' + rows.map(function (r) {
            return '<tr' + (r.h === cur.h ? ' class="hl"' : '') + '><td><button type="button" class="lab-link" data-h="' + r.h + '">' + r.h + ' phiên</button></td><td>' + (r.ev ? r.ev.n : 0) + '</td><td class="' + F.cls(r.ev && r.ev.mean) + '">' + F.signed(r.ev && r.ev.mean, 1) + '</td><td>' + F.signed(r.base && r.base.mean, 1) + '</td><td class="' + F.cls(r.diff) + '">' + F.signed(r.diff, 1) + (r.sig ? ' <span class="sig">●</span>' : '') + '</td><td>' + (r.ev ? F.pct(r.ev.win, 0) : '–') + '</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">Bấm vào số phiên để xem chi tiết mốc đó. Chưa trừ phí mua bán.</p></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Phân bố sau ' + cur.h + ' phiên</h2></div>' + (ev && ev.n >= 8 ? '<div class="lab-chart" data-r="hist"></div>' : '<p class="state-msg is-empty">Quá ít lần để vẽ phân bố.</p>') + '</div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Từng lần đã xảy ra</h2><button type="button" class="btn btn-sm" data-r="csv">Xuất CSV</button></div><div class="table-scroll lab-maxh"><table class="lab-table"><thead><tr><th>Ngày</th><th>Giá</th>' + P.HORIZONS.map(function (h) { return '<th>' + h + ' phiên</th>'; }).join('') + '</tr></thead><tbody>' +
          s.events.slice().reverse().map(function (e) { return '<tr><td>' + S.fmtDay(e.day) + '</td><td>' + F.trim(e.close, 2) + '</td>' + P.HORIZONS.map(function (h) { return '<td class="' + F.cls(e.fwd[h]) + '">' + F.signed(e.fwd[h], 1) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>';
      const pts = function (k) { return s.path.map(function (x) { return [x.k, x.s ? x.s[k] : null]; }); };
      const band = function (a, z, op) { return { color: 'var(--lab-c1)', op: op, pts: s.path.map(function (x) { return x.s ? [x.k, x.s[a], x.s[z]] : [x.k, null, null]; }) }; };
      C.lines(q('path'), { bands: [band('p10', 'p90', 0.13), band('p25', 'p75', 0.2)], series: [{ name: 'Ở giữa', color: 'var(--lab-c1)', w: 2.6, pts: pts('median') }, { name: 'Ngày bất kỳ', color: 'var(--lab-c2)', dash: '5 4', noTip: true, pts: [[0, 0]].concat(s.baseline.filter(function (x) { return x[0] <= 60; })) }],
        vlines: [{ x: 0, label: 'Lúc xảy ra' }], zero: true, xTicks: function () { return [-20, -10, 0, 10, 20, 30, 40, 50, 60].map(function (x) { return { x: x, label: x > 0 ? '+' + x : String(x).replace('-', '−') }; }); },
        tipX: function (x) { return x === 0 ? 'Phiên xảy ra' : x > 0 ? 'Sau ' + x + ' phiên' : 'Trước ' + -x + ' phiên'; }, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); },
        tipMore: function (x) { const z = s.path.filter(function (r) { return r.k === x; })[0]; return z && z.s ? '<span><i>Nửa số lần</i>' + F.signed(z.s.p25, 1) + ' … ' + F.signed(z.s.p75, 1) + '</span>' : ''; }, h: 280, label: 'Đường giá trung vị quanh thời điểm xảy ra' });
      if (ev && ev.n >= 8) C.hist(q('hist'), { bins: C.binOf(s.events.map(function (e) { return e.fwd[cur.h]; }).filter(function (v) { return v != null; }), Math.min(24, Math.max(8, Math.round(Math.sqrt(ev.n) * 1.8)))), fmt: F.axis, h: 230, label: 'Phân bố lợi suất' });
      q('csv').onclick = function () {
        VST.lab.download(st.sym + '-roi-sao-nua_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv', '﻿Ngày,Giá,' + P.HORIZONS.map(function (h) { return 'Sau ' + h + ' phiên (%)'; }).join(',') + '\n' + s.events.map(function (e) { return [S.fmtDay(e.day), e.close].concat(P.HORIZONS.map(function (h) { return e.fwd[h] == null ? '' : (e.fwd[h] * 100).toFixed(2); })).join(','); }).join('\n'));
      };
    }
    // Tình huống này đo gộp cả thị trường (chỉ cổ phiếu Việt Nam, tham số mặc định).
    function mktHtml() {
      const m = mk === 'vn' && VST.universe && VST.universe.info[st.sym] && P.market(st.list);
      return m ? '<p class="lab-lead"><b class="' + m.cls + '">' + m.head + '</b> ' + m.text + '</p>' : '';
    }
    return {};
  }

  VST.labTools.push({ id: 'event', label: 'Rồi sao nữa?', mount: mount });
})();
