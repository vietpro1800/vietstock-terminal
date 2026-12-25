// Phòng phân tích – công cụ Cặp mã: hai mã có đi cùng nhau không, khoảng cách hiện tại rộng hay hẹp so với bình thường, quét cặp trong một nhóm,
// chạy thử luân phiên (chỉ mua) hoặc mua – bán khống. Phép tính ở js/pairs.js (VST.pairs), khớp ngày ở js/correl.js.
(function () {
  'use strict';
  const VST = window.VST;
  const P = VST.pairs, R = VST.correl, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const YEARS = [{ id: '2', label: '2 năm' }, { id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }];
  const WIN = [{ id: '40', label: '40' }, { id: '60', label: '60' }, { id: '120', label: '120' }, { id: '250', label: '250' }];
  const GROUP = {
    vn: [['Ngân hàng', ['VCB', 'BID', 'CTG', 'TCB', 'MBB', 'ACB', 'VPB', 'STB', 'HDB', 'VIB', 'SHB', 'TPB']], ['Chứng khoán', ['SSI', 'VND', 'HCM', 'VCI', 'SHS', 'MBS', 'FTS', 'BSI', 'CTS']], ['Thép', ['HPG', 'HSG', 'NKG', 'TVN', 'SMC', 'TLH']],
      ['Dầu khí', ['GAS', 'PLX', 'PVD', 'PVS', 'BSR', 'OIL', 'PVT']], ['Bất động sản', ['VHM', 'NVL', 'KDH', 'NLG', 'DXG', 'PDR', 'DIG', 'CEO', 'KBC']], ['Phân bón, hóa chất', ['DPM', 'DCM', 'DGC', 'CSV', 'BFC', 'LAS']]],
    us: [['Công nghệ lớn', ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'NVDA', 'AVGO', 'ORCL']], ['Ngân hàng', ['JPM', 'BAC', 'WFC', 'C', 'GS', 'MS']], ['Tiêu dùng', ['KO', 'PEP', 'PG', 'CL', 'WMT', 'COST', 'TGT']], ['Dầu khí', ['XOM', 'CVX', 'COP', 'SLB', 'EOG']]],
    cr: [['Coin lớn', ['BTCUSD', 'ETHUSD', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'LTCUSDT', 'LINKUSDT', 'AVAXUSDT', 'DOTUSDT']]],
    fx: [['Cặp chính', ['EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD', 'USDCHF', 'USDCAD', 'USDJPY']]],
  };
  const DEF = { vn: ['BID', 'CTG'], us: ['KO', 'PEP'], cr: ['ETHUSD', 'BTCUSD'], fx: ['AUDUSD', 'NZDUSD'] };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const G = function (k, d) { return env.store.get('pairs.' + k, d); }, W = function (k, v) { env.store.set('pairs.' + k, v); };
    const st = { a: G('a', DEF[mk][0]), b: G('b', DEF[mk][1]), years: String(G('years', '3')), w: String(G('w', '60')), mode: G('mode', 'ratio'), enter: G('enter', 2), short: vn ? '0' : String(G('short', '1')), slot: 'a', token: 0 };
    const fee = vn ? 0.002 : mk === 'cr' ? 0.001 : 0.0005;
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Cặp mã</h2><p class="form-hint">Hai công ty giống nhau thường đi cùng nhau. Khi khoảng cách giá giãn ra bất thường, mã bị bỏ lại có thể đuổi kịp.' + (vn && VST.precedent ? ' <span class="ref">' + VST.precedent.TESTED.pairs + '</span>' : '') + '</p>' +
      '<div class="lab-pairbox"><button type="button" class="lab-pairbtn" data-slot="a"></button><button type="button" class="lab-pairswap" data-r="swap" aria-label="Đổi chỗ hai mã" title="Đổi chỗ">⇄</button><button type="button" class="lab-pairbtn" data-slot="b"></button></div>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Mã thứ nhất…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Chọn</button></form>' +
      '<div class="form-field"><span>Quét cả nhóm để tìm cặp đi cùng nhau</span><div class="lab-chips" data-r="groups">' + GROUP[mk].map(function (g, i) { return '<button type="button" class="lab-pill" data-g="' + i + '">' + esc(g[0]) + '</button>'; }).join('') + '</div></div>' +
      '<div class="form-field"><span>Dữ liệu</span><div data-r="years"></div></div><div class="form-field"><span>So với trung bình bao nhiêu phiên</span><div data-r="w"></div></div><div class="form-field"><span>Cách đo khoảng cách</span><div data-r="mode"></div></div>' +
      (vn ? '' : '<div class="form-field"><span>Cách giao dịch thử</span><div data-r="short"></div></div>') + '<label class="form-field"><span>Vào khi lệch từ (lần độ lệch chuẩn)</span><input class="input" data-n="enter"></label>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li><b>Độ lệch</b> 0 là bình thường. Trên +2: mã thứ nhất đang đắt hơn hẳn so với mã thứ hai. Dưới −2: đang rẻ hơn hẳn.</li><li><b>Gắn kết</b> kiểm tra xem khoảng cách có thực sự quay về không. Cặp không gắn kết thì giãn ra có thể giãn mãi.</li>' +
        '<li>Quét nhiều cặp thì luôn có vài cặp trông gắn kết do tình cờ. Hãy chọn cặp cùng ngành, cùng mô hình kinh doanh.</li>' + (vn ? '<li>Cổ phiếu Việt Nam không bán khống được nên trang thử cách <b>luân phiên</b>: luôn cầm mã đang rẻ tương đối.</li>' : '') + '</ul></details></div>' +
      '<div class="lab-main fit-pane"><div data-r="scan"></div><div class="lab-main" data-r="out"></div></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out'), scanBox = q('scan'), input = pane.querySelector('form.lab-add input');
    const label = function () { pane.querySelectorAll('[data-slot]').forEach(function (b) { const k = b.dataset.slot; b.textContent = env.nameOf(st[k]); b.classList.toggle('active', st.slot === k); b.title = 'Bấm rồi gõ mã khác ở ô dưới'; }); input.placeholder = st.slot === 'a' ? 'Đổi mã thứ nhất…' : 'Đổi mã thứ hai…'; };
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) {
      const o = st.slot === 'a' ? 'b' : 'a';
      if (st[o] === s) { env.notice('Hãy chọn hai mã khác nhau.'); return; }
      st[st.slot] = s; W(st.slot, s); st.slot = o; label(); load();
    });
    pane.querySelectorAll('[data-slot]').forEach(function (b) { b.onclick = function () { st.slot = b.dataset.slot; label(); input.focus(); }; });
    q('swap').onclick = function () { const t = st.a; setPair(st.b, t); };
    q('groups').addEventListener('click', function (e) { const b = e.target.closest('[data-g]'); if (b) scan(Number(b.dataset.g)); });
    scanBox.addEventListener('click', function (e) { const t = e.target.closest('[data-pair]'); if (t) { const x = t.dataset.pair.split('|'); setPair(x[0], x[1]); } else if (e.target.closest('[data-close]')) { scanBox.innerHTML = ''; st.group = null; } });
    env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; W('years', v); if (st.group != null) scan(st.group); load(); });
    env.seg(q('w'), WIN, st.w, function (v) { st.w = v; W('w', v); draw(); });
    env.seg(q('mode'), [{ id: 'ratio', label: 'Tỷ lệ giá', title: 'Giá mã một chia giá mã hai' }, { id: 'fit', label: 'Theo hồi quy', title: 'Tự tìm hệ số giữa hai mã' }], st.mode, function (v) { st.mode = v; W('mode', v); draw(); });
    if (!vn) env.seg(q('short'), [{ id: '1', label: 'Mua và bán khống' }, { id: '0', label: 'Luân phiên' }], st.short, function (v) { st.short = v; W('short', Number(v)); draw(); });
    VST.lab.bindNumber(pane.querySelector('[data-n="enter"]'), st.enter, { min: 0.5, max: 4, d: 1 }, function (v) { st.enter = v; W('enter', v); draw(); });
    label(); load();

    function setPair(a, b) { st.a = a; st.b = b; W('a', a); W('b', b); label(); load(); }

    // Khớp giá đóng cửa hai mã theo ngày.
    function join(x, y) {
      const m = new Map(), days = [], a = [], b = [];
      R.sample(y, 'D').forEach(function (r) { m.set(r.k, r.c); });
      R.sample(x, 'D').forEach(function (r) { const c = m.get(r.k); if (c != null) { days.push(r.d); a.push(r.c); b.push(c); } });
      return { days: days, a: a, b: b };
    }

    async function load() {
      const token = ++st.token;
      env.notice('');
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải giá hai mã…</p></div>';
      env.status('Đang tải…', 'loading');
      const got = await env.data.many([st.a, st.b], Number(st.years) + 0.02);
      if (token !== st.token) return;
      const bad = [st.a, st.b].filter(function (s) { return !got[s].bars; });
      if (bad.length) { st.j = null; env.status('Lỗi tải dữ liệu', 'error'); out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">Không tải được ' + bad.map(function (s) { return esc(env.nameOf(s)); }).join(', ') + '. ' + esc(env.errorText(got[bad[0]].error)) + '</p></div>'; return; }
      st.j = join(got[st.a].bars, got[st.b].bars);
      env.status('Đã tải ' + env.nameOf(st.a) + ', ' + env.nameOf(st.b), 'ok');
      draw();
    }

    const G3 = ['Không thấy gắn kết', 'Gắn kết yếu', 'Có gắn kết', 'Gắn kết rõ'];
    function draw() {
      if (!st.j) return;
      const j = st.j, w = Number(st.w), n = j.a.length, A = esc(env.nameOf(st.a)), B = esc(env.nameOf(st.b));
      if (n < w + 80) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Hai mã chỉ có ' + n + ' phiên chung, chưa đủ để tính.</p></div>'; return; }
      const r = P.analyze(j.a, j.b, { mode: st.mode, w: w }), short = st.short === '1';
      const bt = P.backtest(j.a, j.b, r.s, { w: w, enter: st.enter, exit: 0.5, stop: Math.max(4, st.enter + 2), fee: fee, short: short });
      const pf = P.perf(bt.curve, env.ppy), ph = P.perf(bt.base, env.ppy), z = r.zNow, half = r.adf && r.adf.half;
      const cheap = z < 0 ? A : B, dear = z < 0 ? B : A, big = Math.abs(z) >= st.enter;
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + A + ' và ' + B + '</h2><span>' + S.fmtDay(j.days[0]) + ' – ' + S.fmtDay(j.days[n - 1]) + ' · ' + n + ' phiên chung</span></div><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Độ lệch hiện tại</span><b>' + (z > 0 ? '+' : '') + F.dec(z, 1) + '</b><small>' + (Math.abs(z) < 1 ? 'khoảng cách bình thường' : cheap + ' đang rẻ hơn thường lệ') + '</small></div>' +
          '<div class="lab-kpi"><span>Gắn kết</span><b class="' + (r.grade >= 2 ? 'up' : r.grade ? '' : 'down') + '">' + G3[r.grade] + '</b><small>kiểm định ' + F.dec(r.adf && r.adf.t, 2) + ', cần dưới −3,34</small></div>' +
          '<div class="lab-kpi"><span>Quay về một nửa sau</span><b>' + (half && half < 250 ? Math.max(1, Math.round(half)) + ' phiên' : half ? 'Rất lâu' : 'Không quay về') + '</b><small>tốc độ thu hẹp khoảng cách</small></div>' +
          '<div class="lab-kpi"><span>Tương quan ngày</span><b>' + F.dec(r.corr, 2) + '</b><small>' + (st.mode === 'fit' ? 'hệ số ' + F.dec(r.beta, 2) : 'đo bằng tỷ lệ giá') + '</small></div></div>' +
          '<p class="lab-warn' + (r.grade >= 2 ? '' : ' bad') + '">' + (r.grade >= 2 ? (big ? '<b>' + cheap + '</b> đang rẻ bất thường so với <b>' + dear + '</b>, và cặp này từng có xu hướng quay về.' : 'Cặp này có xu hướng quay về, nhưng hiện khoảng cách chưa đủ rộng.') : (big ? 'Khoảng cách đang rộng, nhưng chưa có bằng chứng là nó sẽ thu hẹp lại. Có thể một trong hai công ty đã thay đổi thật.' : 'Chưa thấy hai mã này gắn với nhau trong giai đoạn đang xem.')) + '</p></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Độ lệch theo thời gian</h2></div><p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">Trên 0: ' + A + ' đắt tương đối. Dưới 0: ' + A + ' rẻ tương đối</em></span></p><div class="lab-chart" data-r="z"></div></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Giá hai mã, cùng xuất phát từ 0%</h2></div><p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">' + A + '</em></span><span style="color:var(--lab-c2)"><i></i><em class="dim">' + B + '</em></span></p><div class="lab-chart" data-r="px"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>' + (short ? 'Thử mua mã rẻ, bán khống mã đắt' : 'Thử luôn cầm mã đang rẻ') + '</h2></div><p class="lab-legend"><span style="color:var(--lab-c3)"><i></i><em class="dim">Theo tín hiệu</em></span><span class="dim"><i class="dash"></i>Giữ mỗi mã một nửa</span></p><div class="lab-chart" data-r="bt"></div>' +
            '<div class="table-scroll"><table class="lab-table"><thead><tr><th></th><th>Lãi mỗi năm</th><th>Sharpe</th><th>Sụt sâu nhất</th></tr></thead><tbody><tr class="hl"><td>Theo tín hiệu</td><td class="' + F.cls(pf.cagr) + '">' + F.signed(pf.cagr, 1) + '</td><td>' + F.dec(pf.sharpe, 2) + '</td><td>' + F.signed(pf.dd, 0) + '</td></tr><tr><td>Giữ mỗi mã một nửa</td><td class="' + F.cls(ph.cagr) + '">' + F.signed(ph.cagr, 1) + '</td><td>' + F.dec(ph.sharpe, 2) + '</td><td>' + F.signed(ph.dd, 0) + '</td></tr></tbody></table></div>' +
            '<p class="lab-note">' + bt.trades + ' lần đổi vị thế, đã trừ phí ' + F.pct(fee, 2) + ' mỗi chiều. ' + (st.mode === 'fit' ? 'Hệ số hồi quy tính trên cả giai đoạn nên kết quả thử hơi đẹp hơn thực tế. ' : '') + (bt.now.a > bt.now.b ? 'Hiện đang nghiêng về <b>' + A + '</b>.' : bt.now.b > bt.now.a ? 'Hiện đang nghiêng về <b>' + B + '</b>.' : 'Hiện chưa có vị thế.') + '</p></div></div>';
      const thin = Math.max(1, Math.floor(n / 800)), keep = function (i) { return i % thin === 0 || i === n - 1; };
      const pts = function (f) { const o = []; for (let i = 0; i < n; i++) if (keep(i)) o.push([j.days[i], f(i)]); return o; };
      C.lines(q('z'), { series: [{ name: 'Độ lệch', color: 'var(--lab-c1)', w: 1.8, pts: pts(function (i) { return r.z[i]; }).filter(function (x) { return x[1] != null; }) }], hlines: [{ y: st.enter, label: A + ' đắt', color: 'var(--down)', fit: true }, { y: -st.enter, label: A + ' rẻ', color: 'var(--up)', fit: true }], zero: true,
        xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: function (v) { return (v > 0 ? '+' : '') + F.trim(v, 1).replace('-', '−'); }, tipFmt: function (v) { return (v > 0 ? '+' : '') + F.dec(v, 2); }, h: 240, label: 'Độ lệch của cặp' });
      C.lines(q('px'), { series: [{ name: env.nameOf(st.a), color: 'var(--lab-c1)', pts: pts(function (i) { return j.a[i] / j.a[0] - 1; }) }, { name: env.nameOf(st.b), color: 'var(--lab-c2)', pts: pts(function (i) { return j.b[i] / j.b[0] - 1; }) }], zero: true, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 260, label: 'Giá hai mã' });
      const cv = function (x) { return x.map(function (v, i) { return [j.days[bt.start + i], v - 1]; }).filter(function (v, i) { return keep(i) || i === x.length - 1; }); };
      C.lines(q('bt'), { series: [{ name: 'Theo tín hiệu', color: 'var(--lab-c3)', w: 2.2, pts: cv(bt.curve) }, { name: 'Giữ mỗi mã một nửa', color: 'var(--text-dim)', dash: '5 4', w: 1.5, pts: cv(bt.base) }], zero: true, xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 200, label: 'Kết quả chạy thử' });
    }

    async function scan(g) {
      st.group = g;
      const token = st.scanToken = (st.scanToken || 0) + 1, name = GROUP[mk][g][0], list = GROUP[mk][g][1];
      q('groups').querySelectorAll('[data-g]').forEach(function (b) { b.classList.toggle('active', Number(b.dataset.g) === g); });
      scanBox.innerHTML = '<div class="panel lab-card"><div class="lab-load"><span>Đang tải ' + list.length + ' mã nhóm ' + esc(name) + '…</span><div class="lab-prog"><i></i></div></div></div>';
      const bar = scanBox.querySelector('.lab-prog i');
      const got = await env.data.many(list, Number(st.years) + 0.02, function (d, t) { if (token === st.scanToken) bar.style.width = Math.round(d / t * 100) + '%'; });
      if (token !== st.scanToken) return;
      const ok = list.filter(function (s) { return got[s].bars && got[s].bars.length > 200; }), rows = [];
      for (let i = 0; i < ok.length; i++) for (let k = i + 1; k < ok.length; k++) {
        const j = join(got[ok[i]].bars, got[ok[k]].bars);
        if (j.a.length < 200) continue;
        const r = P.analyze(j.a, j.b, { mode: st.mode, w: Number(st.w) });
        if (r.adf) rows.push({ a: ok[i], b: ok[k], t: r.adf.t, grade: r.grade, half: r.adf.half, z: r.zNow, corr: r.corr });
      }
      rows.sort(function (x, y) { return x.t - y.t; });
      const good = rows.filter(function (r) { return r.grade >= 2; }).length;
      scanBox.innerHTML = rows.length ? '<div class="panel lab-card"><div class="lab-head"><h2>Nhóm ' + esc(name) + ': ' + good + '/' + rows.length + ' cặp có gắn kết</h2><button type="button" class="btn btn-sm" data-close="1">Đóng</button></div><div class="table-scroll lab-maxh" style="max-height:300px"><table class="lab-table"><thead><tr><th>Cặp</th><th>Gắn kết</th><th>Kiểm định</th><th>Về một nửa sau</th><th>Độ lệch nay</th><th>Tương quan</th></tr></thead><tbody>' + rows.slice(0, 20).map(function (r) {
        return '<tr class="lab-click" data-pair="' + r.a + '|' + r.b + '"><td><b>' + esc(env.nameOf(r.a)) + ' / ' + esc(env.nameOf(r.b)) + '</b></td><td>' + ['–', 'Yếu', 'Có', 'Rõ'][r.grade] + '</td><td>' + F.dec(r.t, 2) + '</td><td>' + (r.half ? (r.half < 250 ? Math.max(1, Math.round(r.half)) + ' phiên' : 'rất lâu') : '–') + '</td><td>' + (r.z > 0 ? '+' : '') + F.dec(r.z, 1) + (Math.abs(r.z) >= st.enter ? ' <span class="sig">●</span>' : '') + '</td><td>' + F.dec(r.corr, 2) + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="lab-note">Bấm một dòng để xem cặp đó. Dấu ● là đang lệch từ ' + F.trim(st.enter, 1) + ' lần trở lên. Thử ' + rows.length + ' cặp thì tình cờ cũng có khoảng ' + Math.max(1, Math.round(rows.length * 0.05)) + ' cặp đạt mức "Có".</p></div>' : '<div class="panel lab-card"><p class="state-msg is-empty">Không đủ dữ liệu để quét nhóm này.</p></div>';
    }
    return {};
  }

  VST.labTools.push({ id: 'pairs', label: 'Cặp mã', mount: mount });
})();
