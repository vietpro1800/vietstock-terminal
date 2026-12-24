// Phòng phân tích – công cụ Trong phiên: khung giờ nào hay tăng, lúc nào hay đặt đỉnh / đáy, giờ đầu có báo trước cả ngày không,
// lãi qua đêm so với trong phiên, khoảng trống lúc mở cửa. Phép tính ở js/session-stats.js (VST.sessionStats). Nến 15 phút (coin 30 phút).
(function () {
  'use strict';
  const VST = window.VST;
  const T = VST.sessionStats, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const OFF = 7 * 3600;

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const G = function (k, d) { return env.store.get('sess.' + k, d); }, W = function (k, v) { env.store.set('sess.' + k, v); };
    const RANGE = mk === 'cr' || mk === 'fx' ? [{ id: '30', label: '30 ngày' }, { id: '90', label: '90 ngày' }, { id: '180', label: '180 ngày' }] : mk === 'us' ? [{ id: '20', label: '1 tháng' }, { id: '55', label: '2 tháng' }] : [{ id: '60', label: '2 tháng' }, { id: '180', label: '6 tháng' }, { id: '365', label: '1 năm' }];
    const st = { sym: env.querySymbol() || G('sym', env.defaultSymbol), range: String(G('range', RANGE[1].id)), token: 0 };
    if (!RANGE.some(function (r) { return r.id === st.range; })) st.range = RANGE[1].id;
    const quick = vn ? ['VNINDEX', 'VN30F1M', 'HPG', 'SSI', 'FPT', 'VIC'] : mk === 'us' ? ['SPX', 'SPY', 'AAPL', 'NVDA', 'TSLA'] : mk === 'cr' ? ['BTCUSD', 'ETHUSD', 'SOLUSDT'] : ['XAUUSD', 'EURUSD'];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Trong phiên và qua đêm</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Nến phút của</span><div data-r="range"></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Phần khung giờ dùng nến ' + (mk === 'cr' || mk === 'fx' ? '30' : '15') + ' phút của khoảng thời gian đã chọn. Phần qua đêm và khoảng trống dùng nến ngày 5 năm.</li><li>Dấu ● là khung giờ có lợi suất khác 0 rõ rệt. Có hơn chục khung giờ nên thỉnh thoảng sẽ gặp dấu ● tình cờ.</li>' +
        '<li><b>Lấp khoảng trống</b>: trong ngày giá có quay lại chạm giá đóng cửa hôm trước.</li>' + (vn ? '<li>Cổ phiếu Việt Nam mua xong 2 phiên sau mới bán được, nên phần trong phiên hữu ích nhất cho phái sinh và để chọn giờ đặt lệnh.</li>' : '') + '</ul></details></div><div class="lab-main fit-pane"><div class="lab-main" data-r="intra"></div><div class="lab-main" data-r="daily"></div></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) { st.sym = s; W('sym', s); load(); });
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) { st.sym = b.dataset.s; W('sym', st.sym); load(); } });
    env.seg(q('range'), RANGE, st.range, function (v) { st.range = v; W('range', v); loadIntra(); });
    load();

    function load() {
      ++st.token;
      env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === st.sym); });
      loadIntra(); loadDaily();
    }
    function wait(t) { return '<div class="panel lab-card"><p class="state-msg is-loading">' + t + '</p></div>'; }
    function fail(t) { return '<div class="panel lab-card"><p class="state-msg is-empty">' + t + '</p></div>'; }

    async function loadIntra() {
      const token = st.token, range = st.range, sym = st.sym, box = q('intra'), now = Math.floor(Date.now() / 1000);
      box.innerHTML = wait('Đang tải nến phút ' + esc(env.nameOf(sym)) + '…');
      env.status('Đang tải…', 'loading');
      let bars = null, err = null;
      const w = env.data.isWorld(sym), info = w && VST.assets.world(sym);
      if (info && info.src !== 'binance' && info.src !== 'us') err = 'Nguồn của ' + env.nameOf(sym) + ' chỉ có giá mỗi ngày một lần, không có nến phút.';
      else try { bars = await (w ? env.data.world : env.data.vn).getHistoryRange(sym, now - Number(range) * 86400, now + 3600, mk === 'cr' || mk === 'fx' || (info && info.src === 'binance') ? '30' : '15'); } catch (e) { err = env.errorText(e); }
      if (token !== st.token || range !== st.range) return;
      if (!bars) { env.status('Thiếu nến phút', 'error'); box.innerHTML = fail(esc(err)); return; }
      const off = info && info.src === 'us' ? T.newYork : OFF, p = T.profile(bars, { off: off, firstMin: 60 });
      if (!p) { env.status('Thiếu nến phút', 'error'); box.innerHTML = fail('Chưa đủ nến phút để thống kê (cần ít nhất 10 ngày).'); return; }
      env.status('Đã tải ' + env.nameOf(sym), 'ok');
      drawIntra(p, info && info.src === 'us' ? 'giờ New York' : 'giờ Việt Nam');
    }

    function drawIntra(p, tz) {
      const box = q('intra'), rows = p.rows, h = function (r) { return T.hhmm(r.slot); };
      const best = rows.slice().sort(function (a, b) { return b.r.mean - a.r.mean; }), wide = rows.slice().sort(function (a, b) { return b.range - a.range; })[0];
      const hi = rows.slice().sort(function (a, b) { return b.hi - a.hi; })[0], lo = rows.slice().sort(function (a, b) { return b.lo - a.lo; })[0], f = p.first, dense = rows.length > 24;
      const say = f.corr == null ? '' : Math.abs(f.corr) < 0.1 ? 'Giờ đầu gần như không nói gì về phần còn lại.' : f.corr > 0 ? 'Giờ đầu đi hướng nào thì phần còn lại hay đi tiếp hướng đó.' : 'Giờ đầu đi hướng nào thì phần còn lại hay đi ngược lại.';
      box.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(env.nameOf(st.sym)) + '</h2><span>' + p.days + ' ngày, ' + S.fmtDay(p.from) + ' – ' + S.fmtDay(p.to) + ' · ' + tz + '</span></div><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Khung giờ tốt nhất</span><b class="up">' + h(best[0]) + '</b><small>trung bình ' + F.signed(best[0].r.mean, 2) + ', tăng ' + F.pct(best[0].r.win, 0) + ' số ngày</small></div><div class="lab-kpi"><span>Khung giờ kém nhất</span><b class="down">' + h(best[best.length - 1]) + '</b><small>trung bình ' + F.signed(best[best.length - 1].r.mean, 2) + '</small></div>' +
          '<div class="lab-kpi"><span>Hay đặt đỉnh / đáy lúc</span><b>' + h(hi) + ' / ' + h(lo) + '</b><small>' + F.pct(hi.hi, 0) + ' và ' + F.pct(lo.lo, 0) + ' số ngày</small></div><div class="lab-kpi"><span>Dao động mạnh nhất</span><b>' + h(wide) + '</b><small>biên độ trung bình ' + F.pct(wide.range, 2) + '</small></div></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Đường đi trung bình trong ngày</h2></div><div class="lab-chart" data-r="path"></div><p class="lab-note">So với giá mở cửa, trung bình ' + p.days + ' ngày.</p></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Lợi suất từng khung giờ</h2></div><div class="lab-chart" data-r="ret"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>' + (rows.some(function (r) { return r.vol > 0; }) ? 'Khối lượng dồn vào lúc nào' : 'Dao động từng khung giờ') + '</h2></div><div class="lab-chart" data-r="vol"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Đỉnh và đáy ngày rơi vào lúc nào</h2></div><p class="lab-legend"><span style="color:var(--up)"><i></i><em class="dim">Đỉnh ngày</em></span><span style="color:var(--down)"><i></i><em class="dim">Đáy ngày</em></span></p><div class="lab-chart" data-r="hl"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Giờ đầu có báo trước cả ngày không?</h2></div><p class="lab-lead">' + say + ' Cùng chiều trong ' + F.pct(f.same, 0) + ' số ngày, tương quan ' + F.dec(f.corr, 2) + '.</p><div class="table-scroll" style="margin-top:8px"><table class="lab-table"><thead><tr><th>Giờ đầu</th><th>Số ngày</th><th>Phần còn lại, trung bình</th><th>Tỷ lệ tăng tiếp</th></tr></thead><tbody>' +
            [['Tăng', f.upRest], ['Giảm', f.downRest]].map(function (x) { return x[1] ? '<tr><td>' + x[0] + '</td><td>' + x[1].n + '</td><td class="' + F.cls(x[1].mean) + '">' + F.signed(x[1].mean, 2) + '</td><td>' + F.pct(x[1].win, 0) + '</td></tr>' : ''; }).join('') + '</tbody></table></div><p class="lab-note">Lấy 60 phút đầu so với từ đó tới cuối ngày.</p></div></div>';
      const lab = function (r, i) { return dense && r.slot % 120 ? '' : h(r); };
      C.lines(q('path'), { series: [{ name: 'So với mở cửa', color: 'var(--lab-c1)', w: 2.4, pts: [[-1, 0]].concat(rows.map(function (r, i) { return [i, r.path]; })) }], zero: true, xTicks: function (a, b, k) { const s = Math.max(1, Math.ceil(rows.length / k)); return rows.map(function (r, i) { return { x: i, label: h(r), i: i }; }).filter(function (x) { return x.i % s === 0; }); }, tipX: function (i) { return i < 0 ? 'Mở cửa' : 'Hết khung ' + h(rows[i]); }, yFmt: function (v) { return F.signed(v, 2); }, tipFmt: function (v) { return F.signed(v, 2); }, h: 230, label: 'Đường đi trung bình trong ngày' });
      C.bars(q('ret'), { items: rows.map(function (r, i) { return { label: lab(r, i), v: r.r.mean, faded: Math.abs(r.r.t) < 2, tip: '<b>' + h(r) + '</b><span><i>Trung bình</i>' + F.signed(r.r.mean, 3) + (Math.abs(r.r.t) >= 2 ? ' ●' : '') + '</span><span><i>Tỷ lệ tăng</i>' + F.pct(r.r.win, 0) + '</span><span><i>Số ngày</i>' + r.r.n + '</span>' }; }), values: false, labelMin: dense ? 1 : 34, fmt: function (v) { return F.signed(v, 2); }, h: 220, label: 'Lợi suất trung bình từng khung giờ' });
      const hasV = rows.some(function (r) { return r.vol > 0; });
      const vMax = Math.max.apply(null, rows.map(function (r) { return hasV ? r.vol : r.range; }).concat(0)); // mỗi khung dưới 10% thì trục ghi 1 số lẻ, tránh hai vạch cùng là "1%"
      C.bars(q('vol'), { items: rows.map(function (r, i) { return { label: lab(r, i), v: hasV ? r.vol : r.range, color: 'var(--lab-c1)', tip: '<b>' + h(r) + '</b>' + (hasV ? '<span><i>Tỷ trọng khối lượng</i>' + F.pct(r.vol, 1) + '</span>' : '') + '<span><i>Biên độ trung bình</i>' + F.pct(r.range, 2) + '</span>' }; }), values: false, labelMin: dense ? 1 : 34, fmt: function (v) { return F.pct(v, hasV && vMax >= 0.1 ? 0 : 1); }, h: 220, label: 'Khối lượng theo khung giờ' });
      C.lines(q('hl'), { series: [{ name: 'Đỉnh ngày', color: 'var(--up)', pts: rows.map(function (r, i) { return [i, r.hi]; }) }, { name: 'Đáy ngày', color: 'var(--down)', pts: rows.map(function (r, i) { return [i, r.lo]; }) }], min: 0, xTicks: function (a, b, k) { const s = Math.max(1, Math.ceil(rows.length / k)); return rows.map(function (r, i) { return { x: i, label: h(r), i: i }; }).filter(function (x) { return x.i % s === 0; }); }, tipX: function (i) { return 'Khung ' + h(rows[i]); }, yFmt: function (v) { return F.pct(v, 0); }, tipFmt: function (v) { return F.pct(v, 0) + ' số ngày'; }, h: 200, label: 'Khung giờ đặt đỉnh và đáy' });
    }

    async function loadDaily() {
      const token = st.token, box = q('daily');
      box.innerHTML = '';
      let bars = null;
      try { bars = await env.data.load(st.sym, 5); } catch (e) { return; }
      if (token !== st.token) return;
      if (!T.hasOpen(bars) || bars.length < 150) { box.innerHTML = fail('Nguồn không có giá mở cửa của mã này nên không tách được phần qua đêm và khoảng trống.'); return; }
      const o = T.overnight(bars, OFF), g = T.gaps(bars), name = ['Hở xuống trên 2%', 'Hở xuống 1 đến 2%', 'Hở xuống 0,3 đến 1%', 'Gần như không hở', 'Hở lên 0,3 đến 1%', 'Hở lên 1 đến 2%', 'Hở lên trên 2%'];
      const small = g.filter(function (x, i) { return i !== 3 && x.n >= 15; }), avgFill = small.length ? small.reduce(function (a, x) { return a + x.fill * x.n; }, 0) / small.reduce(function (a, x) { return a + x.n; }, 0) : null;
      box.innerHTML = '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Lãi đến lúc ngủ hay lúc thức?</h2></div><p class="lab-lead">Trong 5 năm, phần qua đêm cộng dồn <b class="' + F.cls(o.totalOn) + '">' + F.signed(o.totalOn, 0) + '</b>, phần trong phiên <b class="' + F.cls(o.totalId) + '">' + F.signed(o.totalId, 0) + '</b>.</p>' +
          '<p class="lab-legend"><span style="color:var(--lab-c7)"><i></i><em class="dim">Qua đêm (đóng cửa tới mở cửa)</em></span><span style="color:var(--lab-c4)"><i></i><em class="dim">Trong phiên (mở cửa tới đóng cửa)</em></span></p><div class="lab-chart" data-r="on"></div><p class="lab-note">Chưa trừ phí. Mua đóng cửa bán mở cửa mỗi ngày thì phí mua bán sẽ ăn hết phần này' + (vn ? ', và cổ phiếu còn vướng 2 phiên chờ về' : '') + '.</p></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Khoảng trống lúc mở cửa</h2></div><p class="lab-lead">' + (avgFill == null ? 'Ít khi mở cửa hở đáng kể.' : 'Khi mở cửa hở từ 0,3%, có <b>' + F.pct(avgFill, 0) + '</b> số lần giá quay lại lấp ngay trong ngày.') + '</p><div class="table-scroll" style="margin-top:8px"><table class="lab-table"><thead><tr><th>Lúc mở cửa</th><th>Số lần</th><th>Lấp trong ngày</th><th>Mở tới đóng</th><th>Phiên sau</th></tr></thead><tbody>' + g.map(function (x, i) {
          return x.n ? '<tr><td>' + name[i] + '</td><td>' + x.n + '</td><td>' + (i === 3 ? '–' : F.pct(x.fill, 0)) + '</td><td class="' + F.cls(x.oc.mean) + '">' + F.signed(x.oc.mean, 2) + (Math.abs(x.oc.t) >= 2 && x.n >= 10 ? ' <span class="sig">●</span>' : '') + '</td><td class="' + F.cls(x.next && x.next.mean) + '">' + F.signed(x.next && x.next.mean, 2) + '</td></tr>' : ''; }).join('') + '</tbody></table></div><p class="lab-note">"Mở tới đóng" là lãi trung bình nếu mua ở giá mở cửa và tính tới giá đóng cửa cùng ngày.</p></div></div>';
      const k = Math.max(1, Math.floor(o.curve.length / 600)), c = o.curve.filter(function (x, i) { return i % k === 0 || i === o.curve.length - 1; });
      C.lines(q('on'), { series: [{ name: 'Qua đêm', color: 'var(--lab-c7)', pts: c.map(function (x) { return [x[0], x[1]]; }) }, { name: 'Trong phiên', color: 'var(--lab-c4)', pts: c.map(function (x) { return [x[0], x[2]]; }) }], zero: true, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 230, label: 'Lãi qua đêm và trong phiên cộng dồn' });
    }
    return {};
  }

  VST.labTools.push({ id: 'session', label: 'Trong phiên', mount: mount });
})();
