// Phòng phân tích – công cụ Đua tài sản: cổ phiếu, vàng, coin, dầu, ngoại tệ, tiết kiệm từ cùng một ngày; lãi từng năm và bảng xếp hạng theo năm.
// Phép tính ở js/asset-race.js (VST.assetRace).
(function () {
  'use strict';
  const VST = window.VST;
  const A = VST.assetRace, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const MAX = 8, COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return 'var(--lab-c' + i + ')'; });
  const SPAN = [{ id: '1', label: '1 năm' }, { id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '0', label: 'Dài nhất' }];
  const PRE = {
    vn: [['Các kênh đầu tư', ['VNINDEX', 'XAUSJC', 'BTCUSD', 'EURUSD', 'USOIL']], ['Vốn hóa lớn', ['VCB', 'FPT', 'HPG', 'VNM', 'VIC', 'GAS', 'MWG']], ['Các chỉ số', ['VNINDEX', 'VN30', 'HNX', 'UPCOM']]],
    us: [['Các kênh đầu tư', ['SPX', 'QQQ', 'XAUUSD', 'BTCUSD', 'TLTUS', 'USOIL']], ['Công nghệ lớn', ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA']]],
    cr: [['Coin lớn', ['BTCUSD', 'ETHUSD', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT']], ['Coin và vàng', ['BTCUSD', 'ETHUSD', 'XAUUSD']]],
    fx: [['Vàng, dầu, tiền tệ', ['XAUUSD', 'USOIL', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD']]],
  };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const G = function (k, d) { return env.store.get('race.' + k, d); }, W = function (k, v) { env.store.set('race.' + k, v); };
    const st = { items: G('items', null), span: String(G('span', '5')), rate: G('rate', vn ? 5.5 : 4), amount: G('amount', vn ? 100e6 : 10000), log: !!G('log', false), token: 0 };
    // Trang VN: danh sách đã lưu từ trước khi có vàng SJC đổi vàng thế giới sang SJC một lần; sau đó ai muốn xem vàng thế giới thì thêm lại được.
    if (vn && !G('sjc', false)) { if (Array.isArray(st.items)) st.items = st.items.map(function (s) { return s === 'XAUUSD' && st.items.indexOf('XAUSJC') < 0 ? 'XAUSJC' : s; }); W('sjc', true); }
    if (!Array.isArray(st.items) || !(st.items = st.items.filter(function (s) { return !!env.norm(s) || VST.lab.isVn(s); }).slice(0, MAX)).length) st.items = PRE[mk][0][1].slice();
    const $m = function (v) { return VST.lab.money(mk, v); };
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Đua tài sản</h2><p class="form-hint">Bỏ cùng một số tiền vào nhiều nơi, cùng một ngày, thì bây giờ ai về trước?</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Thêm mã, vàng, coin…" autocomplete="off" aria-label="Thêm tài sản"><button class="btn btn-sm" type="submit">Thêm</button></form><div class="lab-chips" data-r="items"></div>' +
      '<div class="form-field"><span>Nhóm mẫu</span><div class="lab-chips" data-r="pre">' + PRE[mk].map(function (p, i) { return '<button type="button" class="lab-pill" data-p="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '</div></div>' +
      '<div class="form-field"><span>Bắt đầu cách đây</span><div data-r="span"></div></div><div class="lab-fields"><label class="form-field"><span>Số tiền (' + (vn ? 'đồng' : 'USD') + ')</span><input class="input" data-n="amount"></label><label class="form-field"><span>Lãi tiết kiệm (%/năm)</span><input class="input" data-n="rate"></label></div>' +
      '<label class="lab-check"><input type="checkbox" data-r="log"' + (st.log ? ' checked' : '') + '> Thang logarit (dễ so khi chênh nhau nhiều)</label>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Mọi đường cùng xuất phát ở ngày mà tài sản "trẻ" nhất bắt đầu có giá.</li>' +
        (vn ? '<li><b>Vàng SJC</b> là vàng miếng trong nước, tính bằng đồng: mua theo giá tiệm <b>bán ra</b>, bán lại theo giá tiệm <b>mua vào</b>, nên vừa mua đã lỗ phần chênh lệch. Giá niêm yết tại TP.HCM, có từ 1/1/2016.</li><li>Vàng thế giới, dầu, coin' : '<li>Vàng, dầu, coin') + ' tính theo USD. Người Việt giữ các tài sản này còn được thêm phần USD tăng giá so với đồng.</li>' +
        '<li>Đừng chỉ nhìn ai lãi nhất: xem cả cột <b>Sụt sâu nhất</b>, đó là lúc hầu hết mọi người bỏ cuộc.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) { if (st.items.indexOf(s) >= 0) return; if (st.items.length >= MAX) { env.notice('Tối đa ' + MAX + ' tài sản.'); return; } st.items.push(s); changed(); });
    q('items').addEventListener('click', function (e) { const b = e.target.closest('[data-x]'); if (b) { st.items = st.items.filter(function (x) { return x !== b.dataset.x; }); changed(); } });
    q('pre').addEventListener('click', function (e) { const b = e.target.closest('[data-p]'); if (b) { st.items = PRE[mk][b.dataset.p][1].slice(); changed(); } });
    env.seg(q('span'), SPAN, st.span, function (v) { st.span = v; W('span', v); draw(); });
    q('log').onchange = function () { st.log = q('log').checked; W('log', st.log); draw(); };
    VST.lab.bindNumber(pane.querySelector('[data-n="amount"]'), st.amount, { min: 1, max: 1e13, d: 0 }, function (v) { st.amount = v; W('amount', v); draw(); });
    VST.lab.bindNumber(pane.querySelector('[data-n="rate"]'), st.rate, { min: 0, max: 30 }, function (v) { st.rate = v; W('rate', v); draw(); });
    changed();

    // Có vàng SJC nên ở trang VN phải gọi rõ vàng nào.
    function assetName(id) { return vn && id === 'XAUUSD' ? 'Vàng thế giới' : env.nameOf(id); }
    const colorOf = function (id) { return id === 'save' ? 'var(--text-dim)' : COLORS[st.items.indexOf(id)] || 'var(--text)'; };
    function nameOf(id) { return id === 'save' ? 'Tiết kiệm' : assetName(id); }

    function changed() {
      W('items', st.items);
      q('items').innerHTML = st.items.map(function (x, i) { return '<span class="lab-chip"><i class="lab-dotc" style="background:' + COLORS[i] + '"></i>' + esc(assetName(x)) + '<button type="button" data-x="' + esc(x) + '" aria-label="Bỏ ' + esc(assetName(x)) + '">×</button></span>'; }).join('');
      load();
    }

    async function load() {
      const token = ++st.token;
      st.src = null;
      if (!st.items.length) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Thêm ít nhất một tài sản.</p></div>'; return; }
      out.innerHTML = '<div class="panel lab-card"><div class="lab-load"><span>Đang tải ' + st.items.length + ' tài sản…</span><div class="lab-prog"><i></i></div></div></div>';
      env.status('Đang tải…', 'loading');
      const bar = out.querySelector('.lab-prog i');
      const got = await env.data.many(st.items.slice(), 0, function (d, t) { if (token === st.token) bar.style.width = Math.round(d / t * 100) + '%'; });
      if (token !== st.token) return;
      const bad = st.items.filter(function (s) { return !got[s].bars; });
      env.notice(bad.length ? 'Không tải được: ' + bad.map(assetName).join(', ') + '.' : '');
      env.status(bad.length ? 'Thiếu ' + bad.length + ' tài sản' : 'Đã tải ' + st.items.length + ' tài sản', bad.length ? 'error' : 'ok');
      st.src = st.items.filter(function (s) { return got[s].bars && got[s].bars.length; }).map(function (s) { return { id: s, bars: got[s].bars }; });
      draw();
    }

    // Người về nhất có giữ được ngôi năm sau không.
    function keepText(qs) {
      const q = qs.filter(function (c) { return !c.live && c.cells.length > 1; });
      let k = 0;
      for (let i = 1; i < q.length; i++) if (q[i].cells[0].id === q[i - 1].cells[0].id) k++;
      return q.length < 3 ? '' : k ? 'Trong ' + (q.length - 1) + ' lần sang năm mới, người về nhất giữ được ngôi ' + k + ' lần.' : 'Chưa lần nào người về nhất giữ được ngôi sang năm sau.';
    }

    // Vàng SJC: nói rõ mua giá nào, bán lại giá nào, giá mới nhất ngày nào.
    function goldNote(r) {
      const x = r.rows.filter(function (v) { return v.id === 'XAUSJC'; })[0];
      if (!x) return '';
      const bars = st.src.filter(function (s) { return s.id === 'XAUSJC'; })[0].bars, real = bars.filter(function (b) { return !b.carry; }).pop() || bars[bars.length - 1], d = A.dayOf(real);
      const tr = function (v) { return F.trim(v, 2) + ' triệu/lượng'; };
      return '<p class="lab-note">Vàng SJC: mua ' + tr(x.pay) + ' (giá tiệm bán ra ngày ' + S.fmtDay(r.from) + '), nay bán lại ' + tr(x.get) + ' (giá tiệm mua vào ngày ' + S.fmtDay(d) + ').' +
        (Date.now() / 86400000 - d > 12 ? ' Nguồn giá SJC đã ' + Math.floor(Date.now() / 86400000 - d) + ' ngày chưa có số mới.' : '') + '</p>';
    }

    function draw() {
      if (!st.src) return;
      const y = Number(st.span), from = y ? Math.floor(Date.now() / 86400000 - y * 365.25) : 0, r = A.race(st.src, { from: from, rate: st.rate / 100 });
      if (!r) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Chưa đủ dữ liệu chung để so.</p></div>'; return; }
      const rank = r.rows.slice().sort(function (a, b) { return b.total - a.total; }), win = rank[0], last = rank[rank.length - 1], save = r.rows.filter(function (x) { return x.id === 'save'; })[0];
      const beat = r.rows.filter(function (x) { return x.id !== 'save' && x.total > save.total; }).length, qs = A.quilt(st.src, st.rate / 100, 10);
      const maxG = Math.max.apply(null, rank.map(function (x) { return 1 + x.total; }));
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(nameOf(win.id)) + ' về nhất</h2><span>từ ' + S.fmtDay(r.from) + ', ' + F.dec((r.to - r.from) / 365.25, 1) + ' năm</span></div>' +
          '<p class="lab-lead">' + $m(st.amount) + ' ngày đó bỏ vào <b>' + esc(nameOf(win.id)) + '</b> nay thành <b>' + $m(st.amount * (1 + win.total)) + '</b>, bỏ vào ' + esc(nameOf(last.id)) + ' thành ' + $m(st.amount * (1 + last.total)) + '. ' + beat + '/' + (r.rows.length - 1) + ' tài sản hơn gửi tiết kiệm.</p>' +
          '<div class="lab-race">' + rank.map(function (x, i) { return '<div class="lab-race-r"><span class="lab-race-n">' + (i + 1) + '</span><span class="lab-race-l">' + esc(nameOf(x.id)) + '</span><div class="lab-race-t"><i style="width:' + Math.max(1, (1 + x.total) / maxG * 100).toFixed(1) + '%;background:' + colorOf(x.id) + '"></i></div><b>' + $m(st.amount * (1 + x.total)) + '</b><small class="' + F.cls(x.total) + '">' + F.signed(x.total, 0) + '</small></div>'; }).join('') + '</div>' +
          (r.late.length && y ? '<p class="lab-note">Xuất phát bị lùi tới ngày này vì ' + r.late.map(function (s) { return esc(assetName(s)); }).join(', ') + ' chưa có giá sớm hơn.</p>' : '') + goldNote(r) + '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Chặng đường</h2></div><p class="lab-legend">' + r.rows.map(function (x) { return '<span style="color:' + colorOf(x.id) + '"><i' + (x.id === 'save' ? ' class="dash"' : '') + '></i><em class="dim">' + esc(nameOf(x.id)) + '</em></span>'; }).join('') + '</p><div class="lab-chart" data-r="race"></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Bảng xếp hạng từng năm</h2></div><div class="lab-heat-wrap"><div class="lab-quilt" style="grid-template-columns:repeat(' + qs.length + ',minmax(76px,1fr))">' + qs.map(function (c) {
            return '<div><h4>' + c.year + (c.live ? '*' : '') + '</h4>' + c.cells.map(function (x) { return '<div class="lab-q" style="--q:' + colorOf(x.id) + '" title="' + esc(nameOf(x.id)) + ' năm ' + c.year + ': ' + F.signed(x.v, 1) + '"><span>' + esc(nameOf(x.id)) + '</span><b class="' + F.cls(x.v) + '">' + F.signed(x.v, 0) + '</b></div>'; }).join('') + '</div>'; }).join('') + '</div></div><p class="lab-note">Mỗi cột là một năm, ô trên cùng là tài sản lãi nhất năm đó. ' + keepText(qs) + ' Dấu * là năm đang chạy.</p></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>So cả lãi lẫn rủi ro</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Tài sản</th><th>Tổng lãi</th><th>Lãi mỗi năm</th><th>Biến động</th><th>Sụt sâu nhất</th><th>Lãi mỗi đơn vị rủi ro</th></tr></thead><tbody>' + rank.map(function (x) {
            return '<tr><td>' + esc(nameOf(x.id)) + '</td><td class="' + F.cls(x.total) + '">' + F.signed(x.total, 0) + '</td><td class="' + F.cls(x.cagr) + '">' + F.signed(x.cagr, 1) + '</td><td>' + F.pct(x.vol, 0) + '</td><td>' + F.signed(x.dd, 0) + '</td><td>' + (x.id === 'save' || !(x.vol > 0.005) ? '–' : F.dec((x.cagr - st.rate / 100) / x.vol, 2)) + '</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">Cột cuối là phần lãi hơn tiết kiệm chia cho mức biến động: càng cao thì càng đáng với những lần thót tim. Giá cổ phiếu là giá đã điều chỉnh của nguồn dữ liệu, chưa trừ phí, thuế.' + (st.items.indexOf('XAUSJC') >= 0 ? ' Bảng từng năm tính vàng SJC theo giá mua vào cuối năm so với cuối năm trước, không trừ chênh lệch mua bán mỗi năm.' : '') + '</p></div>';
      C.lines(q('race'), { series: r.rows.map(function (x) { return { name: nameOf(x.id), color: colorOf(x.id), w: x === win ? 3 : 1.9, dash: x.id === 'save' ? '5 4' : null, pts: x.curve.map(function (v, i) { return [r.grid[i], v * st.amount]; }) }; }), log: st.log, xTicks: C.dayTicks, tipX: S.fmtDay, padL: 66,
        yFmt: function (v) { return vn ? (v >= 1e9 ? F.trim(v / 1e9, 1) + ' tỷ' : F.trim(v / 1e6, v < 1e7 ? 1 : 0) + ' tr') : F.trim(v, 0); }, tipFmt: $m, h: 320, label: 'Giá trị theo thời gian' });
    }
    return {};
  }

  VST.labTools.push({ id: 'race', label: 'Đua tài sản', mount: mount });
})();
