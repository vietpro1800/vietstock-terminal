// Phòng phân tích – công cụ "Lịch sử lặp lại": các giai đoạn quá khứ có đường giá giống hiện tại nhất và diễn biến sau đó, kèm điểm kiểm chứng.
// Phép tính ở js/precedent.js (VST.precedent.analog, validate).
(function () {
  'use strict';
  const VST = window.VST;
  const P = VST.precedent, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const LEN = [{ id: '30', label: '30' }, { id: '60', label: '60' }, { id: '120', label: '120' }, { id: '250', label: '250' }];
  const AHEAD = [{ id: '10', label: '10' }, { id: '20', label: '20' }, { id: '40', label: '40' }, { id: '60', label: '60' }];
  const POOL = {
    vn: ['VNINDEX', 'VN30', 'VCB', 'BID', 'CTG', 'TCB', 'MBB', 'ACB', 'VPB', 'STB', 'HPG', 'HSG', 'FPT', 'MWG', 'PNJ', 'VNM', 'MSN', 'SAB', 'GAS', 'PLX', 'PVD', 'PVS', 'SSI', 'VND', 'HCM', 'VIC', 'VHM', 'NVL', 'KDH', 'DXG', 'GMD', 'REE', 'DGC', 'DCM', 'DPM'],
    us: ['SPX', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'JPM', 'KO', 'XOM', 'WMT', 'INTC', 'AMD'],
    cr: ['BTCUSD', 'ETHUSD', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'LINKUSDT', 'LTCUSDT', 'AVAXUSDT'],
    fx: ['XAUUSD', 'USOIL', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCHF', 'USDCAD', 'NZDUSD'],
  };

  function mount(pane, env) {
    const mk = env.mk;
    const G = function (k, d) { return env.store.get('analog.' + k, d); }, W = function (k, v) { env.store.set('analog.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', env.defaultSymbol), len: String(G('len', '60')), ahead: String(G('ahead', '40')), pool: G('pool', 'self'), pick: 0, token: 0 };
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Lịch sử lặp lại</h2><p class="form-hint">Tìm trong quá khứ những đoạn có đường giá giống hiện tại nhất, rồi xem sau đó giá đi đâu.' + (env.mk === 'vn' ? ' <span class="ref">' + VST.precedent.TESTED.analog + '</span>' : '') + '</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + POOL[mk].slice(0, 2).concat(POOL[mk].slice(mk === 'vn' ? 10 : 2, mk === 'vn' ? 15 : 7)).map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>So hình dạng của bao nhiêu phiên gần nhất</span><div data-r="len"></div></div><div class="form-field"><span>Xem tiếp bao nhiêu phiên sau đó</span><div data-r="ahead"></div></div>' +
      '<div class="form-field"><span>Tìm trong</span><div data-r="pool"></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Độ giống so cả <b>hình dạng</b> lẫn <b>biên độ</b>: 100% là trùng khít, dưới 40% là chỉ hao hao.</li><li>Mắt người rất dễ thấy hình giống nhau ở chỗ ngẫu nhiên. Vì vậy hãy xem phần <b>Kiểm chứng</b> trước khi tin.</li><li>Nên dùng để hình dung các kịch bản và biên dao động, không dùng để đoán một con số.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) { st.sym = s; W('sym', s); load(); });
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) { st.sym = b.dataset.s; W('sym', st.sym); load(); } });
    env.seg(q('len'), LEN, st.len, function (v) { st.len = v; W('len', v); compute(); });
    env.seg(q('ahead'), AHEAD, st.ahead, function (v) { st.ahead = v; W('ahead', v); compute(); });
    env.seg(q('pool'), [{ id: 'self', label: 'Chính mã này' }, { id: 'all', label: 'Thêm ' + (POOL[mk].length - 1) + ' mã khác' }], st.pool, function (v) { st.pool = v; W('pool', v); load(); });
    out.addEventListener('click', function (e) { const b = e.target.closest('[data-m]'); if (b) { st.pick = Number(b.dataset.m); paint(); } });
    load();

    async function load() {
      const token = ++st.token;
      env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === st.sym); });
      const need = st.pool === 'all' ? [st.sym].concat(POOL[mk].filter(function (s) { return s !== st.sym; })) : [st.sym];
      out.innerHTML = '<div class="panel lab-card"><div class="lab-load"><span>Đang tải giá' + (need.length > 1 ? ' ' + need.length + ' mã' : ' ' + esc(env.nameOf(st.sym))) + '…</span><div class="lab-prog"><i></i></div></div></div>';
      env.status('Đang tải…', 'loading');
      const bar = out.querySelector('.lab-prog i');
      const got = await env.data.many(need, 0, function (d, t) { if (token === st.token) bar.style.width = Math.round(d / t * 100) + '%'; });
      if (token !== st.token) return;
      if (!got[st.sym].bars) { st.src = null; env.status('Lỗi tải dữ liệu', 'error'); out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(got[st.sym].error)) + '</p></div>'; return; }
      st.src = need.filter(function (s) { return got[s].bars && got[s].bars.length > 200; }).map(function (s) { return { symbol: s, bars: got[s].bars }; });
      st.cur = { symbol: st.sym, bars: got[st.sym].bars };
      env.status('Đã tải ' + st.src.length + ' mã', 'ok');
      compute();
    }

    function compute() {
      if (!st.cur) return;
      const o = { len: Number(st.len), ahead: Number(st.ahead), k: st.pool === 'all' ? 12 : 8 };
      const token = st.token;
      st.res = P.analog(st.cur, st.src, o);
      st.pick = 0;
      if (!st.res) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Mã này chưa đủ lịch sử để so. Hãy chọn số phiên ngắn hơn hoặc tìm trong nhiều mã.</p></div>'; return; }
      render();
      // Kiểm chứng tính sau để trang hiện kết quả trước.
      setTimeout(function () { if (token !== st.token || !q('val')) return; q('val').innerHTML = valText(P.validate(st.cur.bars, o)); }, 40);
    }

    function valText(v) {
      if (!v) return '<p class="state-msg is-empty">Lịch sử của mã chưa đủ dài để kiểm chứng.</p>';
      const base = Math.max(v.up, 1 - v.up), good = v.hit > base + 0.05 && v.corr > 0.1;
      return '<div class="lab-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="lab-kpi"><span>Đoán đúng chiều</span><b>' + F.pct(v.hit, 0) + '</b><small>trong ' + v.n + ' lần thử</small></div><div class="lab-kpi"><span>Luôn đoán một chiều</span><b>' + F.pct(base, 0) + '</b><small>' + (v.up >= 0.5 ? 'luôn đoán tăng' : 'luôn đoán giảm') + '</small></div><div class="lab-kpi"><span>Tương quan</span><b>' + F.dec(v.corr, 2) + '</b><small>dự báo và thực tế</small></div></div>' +
        '<p class="lab-warn' + (good ? '' : ' bad') + '">' + (good ? 'Với mã này, cách so hình đã đoán khá hơn cách đơn giản trong quá khứ. Vẫn nên dùng kèm cách khác.' : 'Với mã này, so hình <b>không</b> đoán tốt hơn cách đơn giản. Hãy coi biểu đồ trên là các kịch bản để tham khảo.') + '</p>' +
        '<p class="lab-note">Lùi về từng thời điểm trong quá khứ, chỉ tìm giai đoạn giống trong dữ liệu có trước lúc đó, rồi so với điều thực sự xảy ra.</p>';
    }

    function render() {
      const r = st.res, L = r.ahead, e = r.fan[L].s, name = esc(env.nameOf(st.sym));
      const avgScore = r.matches.reduce(function (s, m) { return s + m.score; }, 0) / r.matches.length;
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + r.matches.length + ' giai đoạn giống ' + r.len + ' phiên gần nhất</span></div><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Sau ' + L + ' phiên, ở giữa</span><b class="' + F.cls(e.median) + '">' + F.signed(e.median, 1) + '</b><small>ngày bất kỳ: ' + F.signed(r.base.median, 1) + '</small></div>' +
          '<div class="lab-kpi"><span>Số lần tăng</span><b>' + Math.round(e.win * e.n) + '/' + e.n + '</b><small>ngày bất kỳ: ' + F.pct(r.base.win, 0) + '</small></div>' +
          '<div class="lab-kpi"><span>Biên kết quả</span><b>' + F.signed(e.min, 0) + ' … ' + F.signed(e.max, 0) + '</b><small>tệ nhất đến tốt nhất</small></div>' +
          '<div class="lab-kpi"><span>Độ giống trung bình</span><b>' + F.pct(avgScore, 0) + '</b><small>' + (avgScore > 0.65 ? 'khá giống' : avgScore > 0.45 ? 'giống vừa phải' : 'chỉ hao hao') + '</small></div></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Hiện tại và các giai đoạn giống nhất</h2></div><p class="lab-legend"><span style="color:var(--text)"><i style="height:4px"></i><em class="dim">Hiện tại</em></span><span style="color:var(--lab-c2)"><i></i><em class="dim">Giai đoạn đang chọn</em></span><span style="color:var(--lab-c1)"><i style="opacity:.45"></i><em class="dim">Các giai đoạn khác</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">Nửa số kết quả nằm trong</em></span></p><div class="lab-chart" data-r="main"></div></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Các giai đoạn</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Giai đoạn</th><th>Giống</th>' + [Math.round(L / 4), Math.round(L / 2), L].map(function (h) { return '<th>+' + h + ' phiên</th>'; }).join('') + '</tr></thead><tbody data-r="list"></tbody></table></div><p class="lab-note">Bấm một dòng để tô đậm trên biểu đồ.</p></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Kiểm chứng: cách này có đoán đúng không?</h2></div><div data-r="val"><p class="state-msg is-loading">Đang thử lại trong quá khứ…</p></div></div></div>';
      paint();
    }

    function paint() {
      const r = st.res, L = r.ahead, n = r.len;
      const tag = function (m) { return (m.symbol === st.sym ? '' : env.nameOf(m.symbol) + ' ') + S.fmtDay(m.from) + ' – ' + S.fmtDay(m.to); };
      q('list').innerHTML = r.matches.map(function (m, i) {
        return '<tr data-m="' + i + '" class="lab-click' + (i === st.pick ? ' hl' : '') + '"><td>' + esc(tag(m)) + '</td><td>' + F.pct(m.score, 0) + '</td>' + [Math.round(L / 4), Math.round(L / 2), L].map(function (h) { return '<td class="' + F.cls(m.next[h]) + '">' + F.signed(m.next[h], 1) + '</td>'; }).join('') + '</tr>'; }).join('');
      const line = function (m) { return m.past.map(function (v, j) { return [j - n + 1, v]; }).concat(m.next.slice(1).map(function (v, j) { return [j + 1, v]; })); };
      const sel = r.matches[st.pick];
      C.lines(q('main'), {
        bands: [{ color: 'var(--lab-c1)', op: 0.17, pts: r.fan.map(function (f) { return [f.k, f.s.p25, f.s.p75]; }) }],
        series: r.matches.filter(function (m) { return m !== sel; }).map(function (m) { return { name: tag(m), color: 'var(--lab-c1)', w: 1.1, faded: true, noTip: true, pts: line(m) }; })
          .concat([{ name: tag(sel), color: 'var(--lab-c2)', w: 2.4, pts: line(sel) }, { name: 'Ở giữa', color: 'var(--lab-c1)', w: 2.4, dash: '6 4', pts: r.fan.map(function (f) { return [f.k, f.s.median]; }) }, { name: 'Hiện tại', color: 'var(--text)', w: 3, pts: r.now.map(function (v, j) { return [j - n + 1, v]; }) }]),
        vlines: [{ x: 0, label: 'Hôm nay' }], zero: true, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); },
        xTicks: function (a, b, k) { const step = C.ticks(a, b, k); return step.map(function (x) { return { x: x, label: x > 0 ? '+' + F.trim(x, 0) : F.trim(x, 0).replace('-', '−') }; }); },
        tipX: function (x) { return x === 0 ? 'Hôm nay' : x > 0 ? 'Sau ' + x + ' phiên' : 'Trước ' + -x + ' phiên'; }, h: 330, label: 'So đường giá hiện tại với các giai đoạn giống nhất' });
    }
    return {};
  }

  VST.labTools.push({ id: 'analog', label: 'Lịch sử lặp lại', mount: mount });
})();
