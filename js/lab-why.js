// Phòng phân tích – công cụ Vì sao tăng giảm?: tách mức tăng giảm của một mã thành phần do thị trường, do ngành và phần riêng của mã.
// Phép tính ở js/drivers.js (VST.drivers).
(function () {
  'use strict';
  const VST = window.VST;
  const D = VST.drivers, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const COL = { mkt: 'var(--lab-c1)', sec: 'var(--lab-c4)', own: 'var(--lab-c7)' };
  const WIN = [{ id: '1', label: '1 phiên' }, { id: '5', label: '5 phiên' }, { id: '20', label: '1 tháng' }, { id: '60', label: '3 tháng' }, { id: '250', label: '1 năm' }];

  // Rổ cùng ngành của mã (không gồm chính nó) → { name, symbols } | null.
  function sectorOf(mk, sym) {
    if (mk === 'vn') {
      const l = VST.config.priceboard.sectors.filter(function (s) { return s.symbols.indexOf(sym) >= 0; })[0];
      if (l) return { name: l.name, symbols: l.symbols.filter(function (x) { return x !== sym; }) };
      const i = VST.universe && VST.universe.info[sym];
      if (!i) return null;
      const all = VST.universe.sectors.filter(function (s) { return s.name === i.sector; })[0].symbols.filter(function (x) { return x !== sym; });
      const same = all.filter(function (x) { return VST.universe.info[x].industry === i.industry; }), hose = function (x) { return VST.universe.info[x].exchange === 'hose'; };
      const list = same.filter(hose).concat(same.filter(function (x) { return !hose(x) && VST.universe.info[x].exchange === 'hnx'; }), all.filter(hose)).filter(function (x, k, a) { return a.indexOf(x) === k; }).slice(0, 10);
      return list.length >= 3 ? { name: same.length >= 5 ? i.industry : i.sector, symbols: list } : null;
    }
    if (mk === 'us') {
      const U = VST.usUniverse, r = U.stocks.filter(function (x) { return x[0] === sym; })[0], s = r && U.sectors.filter(function (x) { return x.id === r[3]; })[0];
      return s ? { name: s.name, symbols: [VST.assets.usFromTicker(s.etf)] } : null;
    }
    return null;
  }

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn', bench = env.benchmark, bn = env.nameOf(bench);
    const G = function (k, d) { return env.store.get('why.' + k, d); }, W = function (k, v) { env.store.set('why.' + k, v); };
    const dflt = vn ? 'HPG' : mk === 'us' ? 'NVDA' : 'ETHUSD', q0 = env.querySymbol();
    const st = { sym: (q0 && q0 !== bench ? q0 : null) || G('sym', dflt), win: String(G('win', '20')), token: 0 };
    const quick = vn ? ['HPG', 'FPT', 'VCB', 'SSI', 'VIC', 'MWG', 'GAS'] : mk === 'us' ? ['AAPL', 'NVDA', 'TSLA', 'JPM', 'XOM'] : ['ETHUSD', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Vì sao tăng giảm?</h2><p class="form-hint">Mã tăng vì cả thị trường tăng, vì ngành được mua, hay vì chuyện riêng của nó?</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Xem khoảng</span><div data-r="win"></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li><b>Do thị trường</b>: phần mã đáng lẽ tăng giảm theo ' + esc(bn) + ', với độ nhạy (beta) của chính nó.</li>' + (mk === 'cr' ? '' : '<li><b>Do ngành</b>: phần cả nhóm ngành đi khác thị trường.</li>') +
        '<li><b>Riêng của mã</b>: phần còn lại, thường đi cùng tin doanh nghiệp, kết quả kinh doanh, dòng tiền lớn.</li><li>Độ nhạy tính trên một năm trước từng thời điểm, nên không dùng số liệu của tương lai.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    env.seg(q('win'), WIN, st.win, function (v) { st.win = v; W('win', v); draw(); });
    pick(st.sym);

    async function pick(sym) {
      const token = ++st.token;
      if (sym === bench) { env.notice(bn + ' là mốc so sánh. Hãy chọn một mã khác.'); sym = dflt; }
      st.sym = sym; W('sym', sym); st.rows = null;
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải ' + esc(env.nameOf(sym)) + ' và các mã cùng ngành…</p></div>';
      env.status('Đang tải…', 'loading');
      const sec = sectorOf(mk, sym);
      try {
        const got = await env.data.many([sym, bench].concat(sec ? sec.symbols : []), 4);
        if (token !== st.token) return;
        if (!got[sym].bars) throw got[sym].error;
        if (!got[bench].bars) throw got[bench].error;
        const peers = sec ? sec.symbols.filter(function (s) { return got[s] && got[s].bars && got[s].bars.length > 60; }) : [];
        st.sec = peers.length ? { name: sec.name, peers: peers } : null;
        st.got = got;
        st.rows = D.split(got[sym].bars, got[bench].bars, peers.length ? D.basketRets(peers.map(function (s) { return got[s].bars; })) : null);
        env.status('Đã tải ' + env.nameOf(sym), 'ok');
        draw();
      } catch (e) {
        if (token !== st.token) return;
        env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>';
      }
    }

    function draw() {
      const rows = st.rows, name = esc(env.nameOf(st.sym));
      if (!st.got) return;
      if (!rows) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Mã này chưa đủ 80 phiên để tách.</p></div>'; return; }
      const keys = st.sec ? ['mkt', 'sec', 'own'] : ['mkt', 'own'];
      const LB = { mkt: 'Do thị trường', sec: 'Do ngành', own: 'Riêng của mã' };
      const n = Number(st.win), all = D.windows(rows, [1, 5, 20, 60, 120, 250]), w = D.windows(rows, [Math.min(n, rows.length)])[0], last = rows[rows.length - 1], sh = D.shares(rows.slice(-250));
      const lead = keys.slice().sort(function (a, b) { return Math.abs(w[b]) - Math.abs(w[a]); })[0];
      const up = w.total >= 0, main = { mkt: 'chủ yếu do thị trường chung', sec: 'chủ yếu nhờ cả ngành ' + (st.sec ? st.sec.name.toLowerCase() : ''), own: 'chủ yếu do chuyện riêng của mã' }[lead];
      const label = WIN.filter(function (x) { return x.id === st.win; })[0].label;
      const rank = st.sec ? [st.sym].concat(st.sec.peers).map(function (s) { const b = st.got[s].bars, k = b.length - 1 - n; return { s: s, v: k >= 0 ? b[b.length - 1].close / b[k].close - 1 : null }; }).filter(function (x) { return x.v != null; }).sort(function (a, b) { return b.v - a.v; }) : [];
      const sp = D.special(rows, 10, 250);
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + ' ' + F.signed(w.total, 1) + '</h2><span>' + label + ' đến ' + S.fmtDay(last.d) + '</span></div>' +
          '<p class="lab-lead">' + (Math.abs(w.total) < 0.003 ? 'Giá gần như đứng yên' : (up ? 'Tăng, ' : 'Giảm, ') + (Math.sign(w[lead]) === Math.sign(w.total) ? main : 'dù ' + { mkt: 'thị trường', sec: 'ngành', own: 'phần riêng' }[lead] + ' kéo ngược lại')) + '. ' + esc(bn) + ' cùng lúc ' + F.signed(w.index, 1) + '.</p>' +
          '<div class="lab-kpis">' + keys.map(function (k) { return '<div class="lab-kpi"><span><i class="lab-dotc" style="display:inline-block;background:' + COL[k] + '"></i>' + LB[k] + '</span><b class="' + F.cls(w[k]) + '">' + F.signed(w[k], 1) + '</b><small>' + (k === 'mkt' ? 'beta ' + F.dec(last.b1, 2) : k === 'sec' ? esc(st.sec.name) : 'phần không giải thích được bằng thị trường' + (st.sec ? ', ngành' : '')) + '</small></div>'; }).join('') + '</div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Cộng dồn trong khoảng này</h2></div><p class="lab-legend">' + keys.map(function (k) { return '<span style="color:' + COL[k] + '"><i></i><em class="dim">' + LB[k] + '</em></span>'; }).join('') + '<span style="color:var(--text)"><i></i><em class="dim">' + name + '</em></span></p><div class="lab-chart" data-r="cum"></div></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Theo từng khoảng thời gian</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Khoảng</th><th>' + name + '</th>' + keys.map(function (k) { return '<th>' + LB[k] + '</th>'; }).join('') + '</tr></thead><tbody>' +
            all.map(function (x) { return '<tr' + (x.n === n ? ' class="hl"' : '') + '><td>' + ({ 1: '1 phiên', 5: '5 phiên', 20: '1 tháng', 60: '3 tháng', 120: '6 tháng', 250: '1 năm' })[x.n] + '</td><td class="' + F.cls(x.total) + '"><b>' + F.signed(x.total, 1) + '</b></td>' + keys.map(function (k) { return '<td class="' + F.cls(x[k]) + '">' + F.signed(x[k], 1) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Một năm qua, mã này dao động vì đâu</h2></div>' + C.hbars(keys.map(function (k) { return { label: LB[k], v: sh[k], text: F.pct(sh[k], 0), color: COL[k] }; }), { max: 1 }) +
            '<p class="lab-note">' + (sh.own > 0.6 ? 'Mã này chủ yếu chạy theo chuyện riêng: đọc tin và báo cáo của doanh nghiệp quan trọng hơn đoán thị trường.' : sh.mkt > 0.55 ? 'Mã này bám sát thị trường: đoán đúng ' + esc(bn) + ' quan trọng hơn chọn đúng mã.' : 'Mã này chịu ảnh hưởng của cả thị trường lẫn chuyện riêng.') + '</p></div></div>' +
        (rank.length > 2 ? '<div class="panel lab-card"><div class="lab-head"><h2>So với cùng ngành, ' + label + '</h2></div>' + C.hbars(rank.map(function (x) { return { label: env.nameOf(x.s) + (x.s === st.sym ? ' ◂' : ''), v: x.v, text: F.signed(x.v, 1), color: x.v >= 0 ? 'var(--up)' : 'var(--down)' }; })) + '</div>' : '') +
        '<div class="panel lab-card"><div class="lab-head"><h2>Những phiên có chuyện riêng</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Ngày</th><th>' + name + '</th><th>' + esc(bn) + '</th><th>Phần riêng</th><th>Mức lạ</th></tr></thead><tbody>' + sp.map(function (x) {
            return '<tr><td>' + S.fmtDay(x.d) + '</td><td class="' + F.cls(x.r) + '">' + F.signed(x.r, 1) + '</td><td class="' + F.cls(x.index) + '">' + F.signed(x.index, 1) + '</td><td class="' + F.cls(x.own) + '">' + F.signed(x.own, 1) + '</td><td>gấp ' + F.dec(Math.abs(x.z), 1) + ' lần thường ngày</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">10 phiên trong một năm qua mà phần riêng lớn bất thường. Tìm tin của doanh nghiệp quanh các ngày này để hiểu điều gì làm giá mã chạy.</p></div>';
      const part = rows.slice(-Math.max(n, 2)), cum = { mkt: 0, sec: 0, own: 0, r: 0 }, ser = { mkt: [], sec: [], own: [], r: [] };
      const d0 = rows.length > part.length ? rows[rows.length - part.length - 1].d : part[0].d - 1;
      ['mkt', 'sec', 'own', 'r'].forEach(function (k) { ser[k].push([d0, 0]); });
      part.forEach(function (x) { ['mkt', 'sec', 'own', 'r'].forEach(function (k) { cum[k] += x[k]; ser[k].push([x.d, cum[k]]); }); });
      C.lines(q('cum'), { series: keys.map(function (k) { return { name: LB[k], color: COL[k], pts: ser[k] }; }).concat([{ name: env.nameOf(st.sym), color: 'var(--text)', w: 2.6, pts: ser.r }]), xTicks: n > 40 ? C.dayTicks : null, xFmt: function (d) { return S.fmtDay(Math.round(d)).slice(0, 5); }, tipX: S.fmtDay, zero: true, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 270, label: 'Đóng góp cộng dồn' });
    }
    return {};
  }

  VST.labTools.push({ id: 'why', label: 'Vì sao tăng giảm?', markets: ['vn', 'us', 'cr'], mount: mount });
})();
