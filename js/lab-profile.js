// Phòng phân tích – công cụ Hồ sơ rủi ro: mã này dao động cỡ nào, từng sụt sâu bao nhiêu, bao lâu mới về lại, vùng giá có thể tới trong ít phiên nữa
// và khả năng chạm một mức giá. Phép tính ở js/risk-profile.js (VST.riskProfile).
(function () {
  'use strict';
  const VST = window.VST;
  const R = VST.riskProfile, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const YEARS = [{ id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '0', label: 'Toàn bộ' }];
  const DAYS = [{ id: '5', label: '5 phiên' }, { id: '20', label: '20 phiên' }, { id: '60', label: '60 phiên' }];
  const LIMIT = { hose: 0.07, hnx: 0.1, upcom: 0.15 };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const G = function (k, d) { return env.store.get('prof.' + k, d); }, W = function (k, v) { env.store.set('prof.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', env.defaultSymbol), years: String(G('years', '10')), days: String(G('days', '20')), target: null, stop: null, token: 0 };
    const quick = vn ? ['VNINDEX', 'HPG', 'FPT', 'VCB', 'SSI', 'VIC'] : mk === 'us' ? ['SPX', 'AAPL', 'NVDA', 'TSLA'] : mk === 'cr' ? ['BTCUSD', 'ETHUSD', 'SOLUSDT', 'DOGEUSDT'] : ['XAUUSD', 'EURUSD', 'USDJPY', 'GBPUSD', 'USOIL'];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Hồ sơ rủi ro</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Dữ liệu</span><div data-r="years"></div></div><div class="form-field"><span>Vùng giá sắp tới trong</span><div data-r="days"></div></div>' +
      '<div class="lab-fields"><label class="form-field"><span>Khả năng lên tới giá</span><input class="input" data-n="target"></label><label class="form-field"><span>Khả năng rơi tới giá</span><input class="input" data-n="stop"></label></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li><b>Ngày xấu</b>: cứ 20 phiên thì khoảng 1 phiên mất từ mức này trở lên.</li><li><b>Vùng giá sắp tới</b> dùng mức dao động gần đây và các phiên cũ của chính mã. Trang không đoán giá sẽ lên hay xuống, chỉ cho biết giá có thể đi xa tới đâu.</li>' +
        '<li>Mã càng dao động mạnh thì càng nên mua ít. Công cụ <b>Vị thế & rủi ro</b> tính giúp số lượng.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out'), set = {};
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; W('years', v); draw(); });
    env.seg(q('days'), DAYS, st.days, function (v) { st.days = v; W('days', v); suggest(); drawCone(); });
    ['target', 'stop'].forEach(function (k) { set[k] = VST.lab.bindNumber(pane.querySelector('[data-n="' + k + '"]'), null, { min: 0, max: 1e10, d: 6, empty: true }, function (v) { if (stock() && v >= 1000) { v = v / 1000; set[k](v); } st[k] = v; drawCone(); }); });
    pick(st.sym);

    function stock() { return vn && !VST.lab.INDEX_NAME[st.sym] && !env.data.isWorld(st.sym); }
    const px = function (v) { return stock() ? F.num(Math.round(v * 100) * 10, 0) : F.trim(v, v < 1 ? 5 : v < 100 ? 3 : 2); };

    async function pick(sym) {
      const token = ++st.token;
      st.sym = sym; W('sym', sym); env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải giá ' + esc(env.nameOf(sym)) + '…</p></div>';
      env.status('Đang tải…', 'loading');
      try {
        const bars = await env.data.load(sym, 0);
        if (token !== st.token) return;
        st.all = bars; st.last = bars[bars.length - 1].close;
        env.status('Đã tải ' + env.nameOf(sym), 'ok');
        suggest(); draw();
      } catch (e) {
        if (token !== st.token) return;
        st.all = null; env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>';
      }
    }
    // Gợi ý hai mức giá ± một lần biến động của kỳ đang xem.
    function suggest() {
      if (!st.all) return;
      const r = R.rets(st.all.slice(-61)), sd = Math.sqrt(r.reduce(function (a, b) { return a + b * b; }, 0) / Math.max(1, r.length)) * Math.sqrt(Number(st.days));
      const rd = function (v) { return Number(v.toPrecision(3)); };
      st.target = rd(st.last * (1 + sd)); st.stop = rd(st.last * (1 - Math.min(0.9, sd)));
      set.target(st.target); set.stop(st.stop);
    }

    function draw() {
      if (!st.all) return;
      const y = Number(st.years), bars = y ? st.all.filter(function (b) { return b.time >= Date.now() / 1000 - y * 365.25 * 86400; }) : st.all;
      if (bars.length < 150) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Mã này chưa đủ 150 phiên để tính.</p></div>'; return; }
      st.bars = bars;
      const name = esc(env.nameOf(st.sym)), v1 = R.varOf(bars, 1, 0.05), v5 = R.varOf(bars, 5, 0.05), v20 = R.varOf(bars, 20, 0.05), sh = R.shape(bars), dd = R.drawdowns(bars, 0.1), cone = R.volCone(bars, env.ppy), c20 = cone.filter(function (c) { return c.n === 20; })[0];
      const deep = dd[0], open = dd.filter(function (d) { return d.open; })[0], done = dd.filter(function (d) { return !d.open; }), med = done.length ? done.map(function (d) { return d.down + d.up; }).sort(function (a, b) { return a - b; })[done.length >> 1] : null;
      const miss = R.missing(bars), cov = R.coverage(bars);
      const volWord = !c20 ? '' : c20.rank > 0.8 ? 'cao hơn hẳn bình thường' : c20.rank > 0.6 ? 'hơi cao' : c20.rank < 0.2 ? 'yên ắng hiếm thấy' : c20.rank < 0.4 ? 'hơi thấp' : 'ở mức bình thường';
      const td = function (n) { return n >= env.ppy ? F.dec(n / env.ppy, 1) + ' năm' : n >= 40 ? Math.round(n / (env.ppy / 12)) + ' tháng' : n + ' phiên'; };
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + S.fmtDay(S.dayOf(bars[0].time)) + ' – nay · ' + F.num(bars.length, 0) + ' phiên</span></div><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Ngày xấu (1 trong 20)</span><b class="down">' + F.signed(v1.var, 1) + '</b><small>khi đã xấu thì trung bình ' + F.signed(v1.es, 1) + '</small></div>' +
          '<div class="lab-kpi"><span>Tháng xấu (1 trong 20)</span><b class="down">' + F.signed(v20 && v20.var, 0) + '</b><small>tuần xấu: ' + F.signed(v5 && v5.var, 1) + '</small></div>' +
          '<div class="lab-kpi"><span>Sụt sâu nhất</span><b class="down">' + F.signed(deep ? deep.depth : 0, 0) + '</b><small>' + (deep ? S.fmtDay(deep.peak).slice(3) + ' – ' + S.fmtDay(deep.trough).slice(3) : 'chưa lần nào quá 10%') + '</small></div>' +
          '<div class="lab-kpi"><span>Biến động hiện tại</span><b>' + F.pct(c20 && c20.last, 0) + '</b><small>mỗi năm, ' + volWord + '</small></div></div>' +
          (open ? '<p class="lab-warn">Đang thấp hơn đỉnh ngày ' + S.fmtDay(open.peak) + ' là <b>' + F.pct(-open.now, 0) + '</b>, cần tăng <b>' + F.pct(1 / (1 + open.now) - 1, 0) + '</b> để về lại.</p>' : '') + '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2 data-r="ctitle">Vùng giá sắp tới</h2></div><div data-r="cone"></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Thấp hơn đỉnh cũ bao nhiêu</h2></div><div class="lab-chart" data-r="uw"></div>' + (dd.length ? '<div class="table-scroll" style="margin-top:8px"><table class="lab-table"><thead><tr><th>Đợt giảm</th><th>Mức giảm</th><th>Thời gian rơi</th><th>Thời gian về lại đỉnh</th><th>Lãi cần để về lại</th></tr></thead><tbody>' + dd.slice(0, 8).map(function (d) {
            return '<tr' + (d.open ? ' class="hl"' : '') + '><td>' + S.fmtDay(d.peak) + ' – ' + S.fmtDay(d.trough) + '</td><td class="down">' + F.signed(d.depth, 1) + '</td><td>' + td(d.down) + '</td><td>' + (d.open ? 'chưa về lại' : td(d.up)) + '</td><td>' + F.signed(1 / (1 + d.depth) - 1, 0) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
            '<p class="lab-note">Có ' + dd.length + ' đợt giảm từ 10% trở lên' + (med ? ', một đợt thường mất khoảng ' + td(med) + ' từ lúc rơi tới lúc về lại đỉnh' : '') + '.</p>' : '') + '</div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Phân bố lợi suất mỗi phiên</h2></div><div class="lab-chart" data-r="hist"></div><p class="lab-note">' + F.pct(sh.up, 0) + ' số phiên tăng. Có <b>' + sh.big + '</b> phiên biến động rất mạnh (trên ' + F.pct(3 * sh.sd, 1) + '), trong khi lý thuyết phân phối chuẩn chỉ khoảng ' + Math.max(1, Math.round(sh.bigNormal)) + '. ' + (sh.skew < -0.3 ? 'Các cú giảm sốc thường mạnh hơn các cú tăng sốc.' : sh.skew > 0.3 ? 'Các cú tăng sốc thường mạnh hơn các cú giảm sốc.' : '') + '</p></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Biến động so với chính nó</h2></div><div class="lab-chart" data-r="vol"></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Tính trên</th><th>Hiện tại</th><th>Thấp nhất</th><th>Ở giữa</th><th>Cao nhất</th><th>Cao hơn</th></tr></thead><tbody>' + cone.map(function (c) { return '<tr><td>' + c.n + ' phiên</td><td><b>' + F.pct(c.last, 0) + '</b></td><td>' + F.pct(c.min, 0) + '</td><td>' + F.pct(c.med, 0) + '</td><td>' + F.pct(c.max, 0) + '</td><td>' + F.pct(c.rank, 0) + ' thời gian</td></tr>'; }).join('') + '</tbody></table></div></div>' +
          '<div class="panel lab-card lab-span"><div class="lab-head"><h2>Chỉ vài phiên quyết định cả chặng đường</h2></div><div class="lab-chart" data-r="miss"></div><p class="lab-note">Trong ' + F.dec(miss.years, 1) + ' năm này, mua rồi giữ được ' + F.signed(miss.all, 0) + '. Bỏ lỡ 10 phiên tăng mạnh nhất thì chỉ còn ' + F.signed((miss.rows[1] || miss.rows[0] || {}).best, 0) + '. Các phiên tăng mạnh nhất thường nằm sát các phiên giảm mạnh nhất, nên rất khó tránh phiên xấu mà vẫn giữ được phiên tốt.</p></div></div>';
      const thin = function (a) { const k = Math.max(1, Math.floor(a.length / 900)); return a.filter(function (x, i) { return i % k === 0 || i === a.length - 1; }); };
      const uw = thin(R.underwater(bars));
      C.lines(q('uw'), { bands: [{ color: 'var(--down)', op: 0.22, pts: uw.map(function (x) { return [x[0], x[1], 0]; }) }], series: [{ name: 'So với đỉnh cũ', color: 'var(--down)', w: 1.6, pts: uw }], max: 0, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 210, label: 'Mức thấp hơn đỉnh cũ' });
      C.hist(q('hist'), { bins: C.binOf(R.rets(bars).map(function (x) { return Math.exp(x) - 1; }), 41), fmt: F.axis, unit: 'Số phiên', marks: [{ x: v1.var, label: 'ngày xấu ' + F.signed(v1.var, 1), color: 'var(--ref)' }], h: 230, label: 'Phân bố lợi suất ngày' });
      C.lines(q('vol'), { series: [{ name: 'Biến động 20 phiên', color: 'var(--lab-c1)', w: 1.6, pts: thin(R.volSeries(bars, 20, env.ppy)) }], hlines: c20 ? [{ y: c20.med, label: 'ở giữa', color: 'var(--text-dim)' }] : [], min: 0, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: function (v) { return F.pct(v, 0); }, tipFmt: function (v) { return F.pct(v, 1); }, h: 200, label: 'Biến động theo thời gian' });
      C.bars(q('miss'), { items: [{ label: 'Giữ suốt', v: miss.all, color: 'var(--lab-c1)' }].concat(miss.rows.map(function (r) { return { label: 'Lỡ ' + r.k, v: r.best, color: 'var(--lab-c2)', tip: '<b>Bỏ lỡ ' + r.k + ' phiên tăng mạnh nhất</b><span><i>Tổng lãi</i>' + F.signed(r.best, 0) + '</span>' }; })).concat(miss.rows.map(function (r) { return { label: 'Tránh ' + r.k, v: r.worst, color: 'var(--lab-c3)', tip: '<b>Tránh được ' + r.k + ' phiên giảm mạnh nhất</b><span><i>Tổng lãi</i>' + F.signed(r.worst, 0) + '</span>' }; })), fmt: F.axis, valFmt: function (v) { return F.signed(v, 0); }, h: 230, label: 'Tổng lãi khi bỏ lỡ hoặc tránh được các phiên lớn nhất' });
      st.cov = cov;
      drawCone();
    }

    function drawCone() {
      const box = q('cone');
      if (!box || !st.bars) return;
      const N = Number(st.days), ex = stock() && VST.universe && VST.universe.info[st.sym];
      const c = R.cone(st.bars.slice(-1500), { days: N, target: st.target, stop: st.stop, limit: ex ? LIMIT[VST.exchanges ? VST.exchanges.next(st.sym, ex.exchange, st.bars[st.bars.length - 1].time) : ex.exchange] : null, paths: 3000, wide: !!ex });
      if (!c) { box.innerHTML = '<p class="state-msg is-empty">Chưa đủ dữ liệu.</p>'; return; }
      const p = st.last, at = function (k) { return p * (1 + c.q[k][N]); }, T = c.touch;
      const dirT = st.target >= p ? 'Lên tới ' : 'Rơi tới ', dirS = st.stop <= p ? 'Rơi tới ' : 'Lên tới ';
      q('ctitle').textContent = 'Vùng giá trong ' + N + ' phiên tới';
      box.innerHTML = '<p class="lab-lead">Từ giá ' + px(p) + ', sau ' + N + ' phiên có 90% khả năng nằm trong <b>' + px(at(5)) + ' – ' + px(at(95)) + '</b> và 50% khả năng trong ' + px(at(25)) + ' – ' + px(at(75)) + '.</p>' +
        '<div class="lab-kpis" style="margin-top:10px">' + (T.target != null ? '<div class="lab-kpi"><span>' + dirT + px(st.target) + '</span><b>' + F.pct(T.target, 0) + '</b><small>khả năng chạm ít nhất một lần</small></div>' : '') + (T.stop != null ? '<div class="lab-kpi"><span>' + dirS + px(st.stop) + '</span><b>' + F.pct(T.stop, 0) + '</b><small>khả năng chạm ít nhất một lần</small></div>' : '') +
          (T.target != null && T.stop != null ? '<div class="lab-kpi"><span>Chạm ' + px(st.target) + ' trước</span><b>' + F.pct(T.targetFirst, 0) + '</b><small>chạm ' + px(st.stop) + ' trước: ' + F.pct(T.stopFirst, 0) + '</small></div><div class="lab-kpi"><span>Không chạm mức nào</span><b>' + F.pct(T.neither, 0) + '</b><small>trong ' + N + ' phiên</small></div>' : '') + '</div>' +
        '<p class="lab-legend" style="margin-top:10px"><span style="color:var(--text)"><i></i><em class="dim">Giá đã qua</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">50% và 90% khả năng</em></span></p><div class="lab-chart" data-r="cc"></div>' +
        '<p class="lab-note">Giả lập 3.000 lần từ các phiên cũ của mã, không giả định giá thiên về chiều nào, chỉ tính theo giá đóng cửa.' + (ex ? ' Dải đã nới theo kết quả đo 4.730 lần trên cổ phiếu Việt Nam từ 2015, vì giá trần sàn làm giá hay đi tiếp cùng chiều.' : '') + (st.cov ? ' Kiểm chứng: dải 90% cho phiên kế tiếp đã đúng ' + F.pct(st.cov.rate, 1) + ' trong ' + F.num(st.cov.n, 0) + ' phiên quá khứ.' : '') + ' Tin bất ngờ có thể đẩy giá ra ngoài dải.</p>';
      const back = Math.max(30, N * 2), past = st.bars.slice(-back - 1).map(function (b, i, a) { return [i - a.length + 1, b.close]; });
      const band = function (a, b, op) { return { color: 'var(--lab-c1)', op: op, pts: c.q[a].map(function (v, i) { return [i, p * (1 + v), p * (1 + c.q[b][i])]; }) }; };
      const hl = []; if (st.target > 0) hl.push({ y: st.target, label: px(st.target), color: 'var(--up)' }); if (st.stop > 0) hl.push({ y: st.stop, label: px(st.stop), color: 'var(--down)' });
      C.lines(q('cc'), { bands: [band(5, 95, 0.15), band(25, 75, 0.22)], series: [{ name: 'Giá', color: 'var(--text)', w: 2, pts: past }, { name: 'Ở giữa', color: 'var(--lab-c1)', dash: '5 4', w: 1.6, pts: c.q[50].map(function (v, i) { return [i, p * (1 + v)]; }) }], hlines: hl, vlines: [{ x: 0, label: 'Hôm nay' }], padL: 58, yFmt: px, tipFmt: px,
        xTicks: function (a, b, k) { return C.ticks(a, b, k).map(function (x) { return { x: x, label: x > 0 ? '+' + F.trim(x, 0) : F.trim(x, 0).replace('-', '−') }; }); }, tipX: function (x) { return x === 0 ? 'Hôm nay' : x > 0 ? 'Sau ' + x + ' phiên' : 'Trước ' + -x + ' phiên'; },
        tipMore: function (x) { return x > 0 ? '<span><i>90% khả năng</i>' + px(p * (1 + c.q[5][x])) + ' – ' + px(p * (1 + c.q[95][x])) + '</span>' : ''; }, h: 280, label: 'Vùng giá sắp tới' });
    }
    return {};
  }

  VST.labTools.push({ id: 'profile', label: 'Hồ sơ rủi ro', mount: mount });
})();
