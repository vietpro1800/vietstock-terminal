// Phòng phân tích – công cụ Mùa vụ: lợi suất theo tháng (bản đồ nhiệt năm × tháng), ngày trong tuần, đầu / cuối tháng, quanh Tết,
// ngày đáo hạn… cho chỉ số và từng mã. Phép tính ở js/season.js (VST.season), biểu đồ ở js/lab-chart.js.
(function () {
  'use strict';
  const VST = window.VST;
  const S = VST.season, C = VST.labChart, esc = C.esc;
  const F = VST.lab.fmt;
  const MONTHS = ['Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6', 'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12'];
  const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const PERIODS = [{ id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '15', label: '15 năm' }, { id: '0', label: 'Toàn bộ' }];
  const QUICK = {
    vn: ['VNINDEX', 'VN30', 'UPCOM', 'HPG', 'FPT', 'VCB', 'SSI', 'MWG', 'VIC'],
    fx: ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCNY', 'USOIL'],
    cr: ['BTCUSD', 'ETHUSD', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT'],
    us: ['SPX', 'NDXUS', 'DJI', 'AAPL', 'NVDA', 'MSFT', 'TSLA', 'GLD'],
  };

  function mount(pane, env) {
    const events = S.EVENTS.filter(function (e) { return e.markets.indexOf(env.mk) >= 0; });
    const st = {
      sym: env.querySymbol() || env.store.get('season.sym', env.mk === 'us' ? 'SPX' : env.defaultSymbol),
      years: String(env.store.get('season.years', '10')), ex: !!env.store.get('season.ex', false),
      stat: env.store.get('season.stat', 'mean'), ev: env.store.get('season.ev', events[0] && events[0].id), bars: null, bench: null, token: 0,
    };
    if (!env.norm(st.sym)) st.sym = env.defaultSymbol;
    if (!events.some(function (e) { return e.id === st.ev; })) st.ev = events[0] && events[0].id;

    pane.innerHTML =
      '<div class="panel lab-side fit-pane">' +
        '<h2>Mùa vụ</h2>' + (env.mk === 'vn' && VST.precedent ? '<p class="form-hint ref">' + VST.precedent.TESTED.season + '</p>' : '') +
        '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã cần xem"><button class="btn btn-sm" type="submit">Xem</button></form>' +
        '<div class="lab-chips" data-r="quick">' + QUICK[env.mk].filter(function (s) { return env.norm(s); }).map(function (s) {
          return '<button type="button" class="lab-pill" data-sym="' + s + '">' + esc(env.nameOf(s)) + '</button>';
        }).join('') + '</div>' +
        '<div class="form-field"><span>Khoảng thống kê</span><div data-r="period"></div></div>' +
        '<label class="lab-check" data-r="exwrap"><input type="checkbox" data-r="ex"' + (st.ex ? ' checked' : '') + '><span data-r="exlabel"></span></label>' +
        '<details class="lab-details"><summary>Cách đọc</summary><ul>' +
          '<li><b>Trung bình</b>: lợi suất trung bình của tháng đó qua các năm. <b>Tỷ lệ tăng</b>: bao nhiêu phần trăm số năm tháng đó tăng.</li>' +
          '<li>Dấu <b class="sig">●</b> nghĩa là mức trung bình khác 0 rõ rệt về thống kê (p &lt; 5%). Không có dấu thì rất có thể chỉ là ngẫu nhiên.</li>' +
          '<li>Xem 12 tháng cùng lúc thì cứ 20 phép thử có 1 phép "có ý nghĩa" do may rủi, nên đừng mua bán chỉ vì một ô xanh.</li>' +
          '<li>Trung vị ít bị một vài năm đột biến kéo lệch hơn trung bình.</li></ul></details>' +
      '</div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');

    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-sym]'); if (b) pick(b.dataset.sym); });
    env.seg(q('period'), PERIODS, st.years, function (v) { st.years = v; env.store.set('season.years', v); render(); });
    q('ex').addEventListener('change', function () { st.ex = this.checked; env.store.set('season.ex', st.ex); load(); });
    load();

    function pick(sym) { st.sym = sym; env.store.set('season.sym', sym); load(); }
    function benchOf() { return env.benchmark && st.sym !== env.benchmark && !VST.lab.INDEX_NAME[st.sym] ? env.benchmark : null; }

    async function load() {
      const token = ++st.token;
      const b = benchOf();
      q('exwrap').hidden = !b;
      q('exlabel').textContent = b ? 'Trừ đi mức tăng của ' + env.nameOf(b) : '';
      pane.querySelectorAll('[data-sym]').forEach(function (x) { x.classList.toggle('active', x.dataset.sym === st.sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải lịch sử giá ' + esc(env.nameOf(st.sym)) + '…</p><div class="skeleton lab-skel"></div></div>';
      env.status('Đang tải ' + env.nameOf(st.sym), 'loading');
      try {
        const got = await Promise.all([env.data.load(st.sym, 0), b && st.ex ? env.data.load(b, 0) : null]);
        if (token !== st.token) return;
        st.bars = got[0]; st.bench = got[1];
        env.status('Dữ liệu đến ' + S.fmtDay(S.dayOf(got[0][got[0].length - 1].time)), 'ok');
        render();
      } catch (e) {
        if (token !== st.token) return;
        env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p><button type="button" class="btn btn-sm" data-r="retry">Thử lại</button></div>';
        q('retry').addEventListener('click', load);
      }
    }

    function render() {
      if (!st.bars) return;
      const full0 = S.toSeries(st.bars);
      const full = st.bench ? S.excess(full0, S.toSeries(st.bench)) : full0;
      if (full.length < 60) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Mã này mới có ' + full.length + ' phiên, chưa đủ để thống kê mùa vụ.</p></div>'; return; }
      const today = S.dayOf(Date.now() / 1000);
      const now = S.ymd(today);
      const Y = Number(st.years);
      const firstYear = full[0].y;
      // Khoảng N năm = N năm dương lịch gần nhất, tính cả năm nay.
      const fromYear = Y ? Math.max(firstYear, now.y - Y + 1) : firstYear;
      const table = S.monthly(full, today);
      const years = table.years.filter(function (y) { return y >= fromYear; });
      const ms = S.monthStats(table, { fromYear: fromYear });
      const d0 = S.dayFrom(fromYear, 0, 1);
      const part = S.since(full, d0);
      const what = st.bench ? env.nameOf(st.sym) + ' trừ ' + env.nameOf(env.benchmark) : env.nameOf(st.sym);
      const span = fromYear + '–' + years[years.length - 1];

      const ranked = ms.map(function (s, m) { return { m: m, s: s }; }).filter(function (x) { return x.s.n >= 2; }).sort(function (a, b) { return b.s.mean - a.s.mean; });
      const cur = ms[now.m], best = ranked[0], worst = ranked[ranked.length - 1];
      const next = ms[(now.m + 1) % 12];

      out.innerHTML =
        '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(what) + '</h2><span>' + esc(span) + ' · ' + years.length + ' năm · ' + part.length.toLocaleString('vi-VN') + ' phiên</span></div>' +
          '<div class="lab-kpis">' +
            kpi('Tháng ' + (now.m + 1) + ' (tháng này)', cur) + kpi('Tháng ' + ((now.m + 1) % 12 + 1) + ' (tháng sau)', next) +
            (best ? kpi('Mạnh nhất: tháng ' + (best.m + 1), best.s) : '') + (worst ? kpi('Yếu nhất: tháng ' + (worst.m + 1), worst.s) : '') +
          '</div></div>' +
        '<div class="lab-grid2">' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Theo tháng</h2><div data-r="stat"></div></div><div class="lab-chart" data-r="months"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Đường đi trong năm</h2></div><div data-r="ylegend"></div><div class="lab-chart" data-r="year"></div></div>' +
        '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Bản đồ nhiệt năm × tháng</h2><button type="button" class="btn btn-sm" data-r="csv">Xuất CSV</button></div><div data-r="heat"></div></div>' +
        '<div class="lab-grid2">' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Ngày trong tuần</h2></div><div class="lab-chart" data-r="wd"></div><p class="lab-note" data-r="wdnote"></p></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Cuối tháng và đầu tháng</h2></div><div class="lab-chart" data-r="tom"></div><p class="lab-note" data-r="tomnote"></p></div>' +
        '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Quanh sự kiện</h2><div data-r="ev"></div></div><div data-r="evout"></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Bảng số liệu theo tháng</h2></div><div class="table-scroll">' + monthTable(ms) + '</div></div>';

      env.seg(q('stat'), [{ id: 'mean', label: 'Trung bình' }, { id: 'median', label: 'Trung vị' }, { id: 'up', label: 'Tỷ lệ tăng' }], st.stat, function (v) {
        st.stat = v; env.store.set('season.stat', v); drawMonths(ms, now.m);
      });
      drawMonths(ms, now.m);
      drawYear(full, fromYear, now.y);
      drawHeat(table, years, ms);
      drawWeekday(part);
      drawTom(part);
      env.seg(q('ev'), events.map(function (e) { return { id: e.id, label: e.label }; }), st.ev, function (v) { st.ev = v; env.store.set('season.ev', v); drawEvent(full, fromYear, now.y); });
      drawEvent(full, fromYear, now.y);
      q('csv').addEventListener('click', function () { exportCsv(table, years, what); });
    }

    function sig(s) { return s && s.p != null && s.p < 0.05 && s.n >= 5 ? ' <b class="sig" title="Khác 0 rõ rệt về thống kê (p &lt; 5%)">●</b>' : ''; }
    function kpi(label, s) {
      if (!s || !s.n) return '<div class="lab-kpi"><span>' + esc(label) + '</span><b>–</b><small>chưa đủ số liệu</small></div>';
      return '<div class="lab-kpi"><span>' + esc(label) + '</span><b class="' + F.cls(s.mean) + '">' + F.signed(s.mean) + sig(s) + '</b><small>tăng ' + Math.round(s.up * s.n) + '/' + s.n + ' năm, trung vị ' + F.signed(s.median) + '</small></div>';
    }
    function tipOf(title, s, unit) {
      if (!s.n) return '<b>' + esc(title) + '</b><p>Chưa có số liệu</p>';
      return '<b>' + esc(title) + '</b><span><i>Trung bình</i>' + F.signed(s.mean, 2) + '</span><span><i>Trung vị</i>' + F.signed(s.median, 2) + '</span><span><i>Tăng</i>' +
        Math.round(s.up * s.n) + '/' + s.n + ' ' + unit + '</span><span><i>Cao nhất</i>' + F.signed(s.best, 1) + '</span><span><i>Thấp nhất</i>' + F.signed(s.worst, 1) + '</span>' +
        (s.p != null ? '<span><i>p</i>' + F.dec(s.p, 2) + '</span>' : '');
    }
    function statItems(list, names, unit, key, hl) {
      return list.map(function (s, i) {
        const v = !s.n ? null : key === 'up' ? s.up : s[key];
        return { label: names[i], v: v, tip: tipOf(names[i], s, unit), hl: i === hl, sub: key === 'up' ? null : s.n ? Math.round(s.up * 100) + '%' : '',
          color: key === 'up' && v != null ? (v >= 0.5 ? 'var(--up)' : 'var(--down)') : null };
      });
    }
    function drawMonths(ms, curM) {
      const up = st.stat === 'up';
      C.bars(q('months'), { items: statItems(ms, MONTHS, 'năm', st.stat, curM), fmt: up ? function (v) { return F.pct(v, 0); } : function (v) { return F.signed(v, 1); },
        h: 220, label: 'Lợi suất theo tháng', max: up ? 1 : null, valueMin: 34 });
    }

    function drawYear(full, fromYear, curYear) {
      const p = S.yearPath(full, { fromYear: fromYear, curYear: curYear });
      const pts = function (a) { return a.map(function (v, i) { return [i, v]; }); };
      q('ylegend').innerHTML = '<p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">Trung vị ' + p.n + ' năm</em></span>' +
        '<span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">Nửa số năm nằm trong dải</em></span>' +
        (p.cur ? '<span style="color:var(--lab-c2)"><i></i><em class="dim">Năm ' + p.curYear + '</em></span>' : '') + '</p>';
      const y0 = p.curYear;
      const dlabel = function (k) { const x = S.ymd(S.dayFrom(y0, 0, 1) + k); return String(x.dom).padStart(2, '0') + '/' + String(x.m + 1).padStart(2, '0'); };
      C.lines(q('year'), {
        series: [{ name: 'Trung vị', color: 'var(--lab-c1)', pts: pts(p.median) }, p.cur ? { name: 'Năm ' + p.curYear, color: 'var(--lab-c2)', pts: pts(p.cur) } : null],
        band: { color: 'var(--lab-c1)', pts: p.lo.map(function (v, i) { return [i, v, p.hi[i]]; }) },
        yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, tipX: function (k) { return 'Ngày ' + dlabel(k); }, zero: true, h: 220,
        xTicks: function (a, b, n) {
          const o = [];
          for (let m = 0; m < 12; m += n >= 11 ? 1 : n >= 5 ? 2 : 3) o.push({ x: S.dayFrom(y0, m, 1) - S.dayFrom(y0, 0, 1), label: 'Th' + (m + 1) });
          return o;
        }, label: 'Đường đi trung vị trong năm',
      });
    }

    function drawHeat(table, years, ms) {
      const all = [];
      years.forEach(function (y) { table.cells[y].forEach(function (v) { if (v != null) all.push(Math.abs(v)); }); });
      all.sort(function (a, b) { return a - b; });
      const max = all.length ? all[Math.floor(all.length * 0.92)] : 0.1;
      const tot = years.map(function (y) { return Math.abs(table.total[y]); }).sort(function (a, b) { return a - b; });
      const tmax = tot[Math.floor(tot.length * 0.85)] || 0.3;
      const rows = years.slice().reverse().map(function (y) {
        const cells = table.cells[y].map(function (v, m) {
          const liveNow = table.live && table.live.y === y && table.live.m === m;
          return { v: v, text: F.signed(v, 1), cls: liveNow ? 'live' : '', tip: '<b>Tháng ' + (m + 1) + '/' + y + '</b><span><i>Lợi suất</i>' + F.signed(v, 2) + '</span>' + (liveNow ? '<p>Tháng đang chạy, chưa tính vào trung bình</p>' : '') };
        });
        // Cột cả năm dùng thang màu riêng (biên độ năm lớn hơn tháng nhiều).
        cells.push({ v: table.total[y] / tmax * max, text: F.signed(table.total[y], 1), cls: 'sum', tip: '<b>Cả năm ' + y + '</b><span><i>Lợi suất</i>' + F.signed(table.total[y], 2) + '</span>' });
        return { label: String(y), cells: cells };
      });
      const foot = function (label, key, fmtFn) {
        return { label: label, cls: 'foot', cells: ms.map(function (s) { return s.n ? { v: key === 'up' ? (s.up - 0.5) * 2 * max : s[key] * 2, text: fmtFn(s[key]) } : null; }).concat([null]) };
      };
      rows.push(foot('Trung bình', 'mean', function (v) { return F.signed(v, 1); }), foot('Tỷ lệ tăng', 'up', function (v) { return F.pct(v, 0); }));
      q('heat').innerHTML = C.heat({ corner: 'Năm', head: MONTHS.concat(['Cả năm']), rows: rows, max: max }) +
        '<p class="lab-note">Ô viền đứt là tháng đang chạy. Lợi suất tính theo giá đóng cửa đã điều chỉnh của nguồn dữ liệu.</p>';
    }

    function drawWeekday(part) {
      const w = S.weekday(part);
      const order = env.mk === 'cr' ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
      const list = order.map(function (d) { return w[d]; });
      const names = order.map(function (d) { return WD[d]; });
      C.bars(q('wd'), { items: statItems(list, names, 'phiên', 'mean').map(function (x) { x.label = x.label.replace('Thứ ', 'T.').replace('Chủ nhật', 'CN'); return x; }),
        fmt: function (v) { return F.signed(v, 2); }, h: 190, label: 'Lợi suất trung bình theo ngày trong tuần' });
      const s = list.map(function (x, i) { return { n: names[i], s: x }; }).filter(function (x) { return x.s.n > 20; });
      const strong = s.filter(function (x) { return x.s.p < 0.05; });
      q('wdnote').innerHTML = strong.length ? 'Khác 0 rõ rệt: ' + strong.map(function (x) { return '<b>' + esc(x.n) + '</b> (' + F.signed(x.s.mean, 2) + '/phiên)'; }).join(', ') + '.'
        : 'Không ngày nào có mức trung bình khác 0 rõ rệt: chênh lệch giữa các ngày nhiều khả năng là ngẫu nhiên.';
    }

    function drawTom(part) {
      const t = S.turnOfMonth(part, 5);
      C.bars(q('tom'), { items: t.offsets.map(function (s) { return { label: s.off > 0 ? 'Đầu ' + s.off : 'Cuối ' + s.off, v: s.mean, sub: s.n ? Math.round(s.up * 100) + '%' : '',
        tip: tipOf(s.off > 0 ? 'Phiên thứ ' + s.off + ' đầu tháng' : s.off === -1 ? 'Phiên cuối tháng' : 'Phiên thứ ' + -s.off + ' từ cuối tháng', s, 'tháng') }; }),
      fmt: function (v) { return F.signed(v, 2); }, h: 190, labelMin: 40, label: 'Lợi suất các phiên cuối và đầu tháng' });
      const sum = t.offsets.filter(function (s) { return s.off >= -3 && s.off <= 3; }).reduce(function (a, s) { return a + (s.mean || 0); }, 0);
      q('tomnote').innerHTML = 'Giữ 3 phiên cuối tháng và 3 phiên đầu tháng: trung bình <b class="' + F.cls(sum) + '">' + F.signed(sum, 2) + '</b> cho 6 phiên. Các phiên giữa tháng trung bình <b>' + F.signed(t.rest.mean, 2) + '</b> mỗi phiên. Số nhỏ dưới cột là tỷ lệ tăng.';
    }

    function drawEvent(full, fromYear, curYear) {
      const e = events.filter(function (x) { return x.id === st.ev; })[0];
      const box = q('evout');
      if (!e) { box.innerHTML = ''; return; }
      const minDay = e.from ? Math.round(Date.parse(e.from + 'T00:00:00Z') / 86400000) : 0;
      const days = e.days(fromYear, curYear + 1).filter(function (d) { return d >= minDay; });
      const r = S.events(full, days, e);
      const done = r.list.filter(function (x) { return x.post != null || x.pre != null; });
      if (!done.length) { box.innerHTML = '<p class="state-msg is-empty">Chưa có lần nào trong khoảng đang xem.</p>'; return; }
      const nb = e.before, na = e.after;
      const txt = function (label, s) { return s && s.n ? kpi(label, s).replace(/ năm, /, ' lần, ') : ''; };
      box.innerHTML = '<div class="lab-kpis">' + txt(nb + ' phiên trước', r.pre) + (r.day0 ? txt('Đúng ngày', r.day0) : '') + txt(na + ' phiên sau', r.post) + '</div>' +
        '<div class="lab-grid2" style="margin-top:var(--sp-3)"><div><p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">Trung bình ' + done.length + ' lần</em></span><span style="color:var(--lab-c3)"><i class="dash"></i><em class="dim">Trung vị</em></span></p><div class="lab-chart" data-r="evpath"></div></div>' +
        '<div class="table-scroll" style="max-height:290px;overflow:auto"><table class="lab-table fit-sticky"><thead><tr><th>' + (e.traded ? 'Ngày' : 'Sự kiện') + '</th><th>' + nb + ' phiên trước</th>' + (r.day0 ? '<th>Đúng ngày</th>' : '') + '<th>' + na + ' phiên sau</th></tr></thead><tbody>' +
        done.slice().reverse().map(function (x) {
          const td = function (v) { return '<td class="' + F.cls(v) + '">' + F.signed(v, 1) + '</td>'; };
          return '<tr><td>' + S.fmtDay(x.day) + '</td>' + td(x.pre) + (r.day0 ? td(x.day0) : '') + td(x.post) + '</tr>';
        }).join('') + '</tbody></table></div></div><p class="lab-note">' + esc(e.note) + ' Đường biểu đồ lấy mốc 0% ở ' + (e.traded ? 'giá đóng cửa phiên liền trước.' : 'phiên cuối trước sự kiện.') + '</p>';
      const xs = r.avg.map(function (v, i) { return i - nb; });
      C.lines(q('evpath'), {
        series: [{ name: 'Trung bình', color: 'var(--lab-c1)', pts: xs.map(function (x, i) { return [x, r.avg[i]]; }) },
          { name: 'Trung vị', color: 'var(--lab-c3)', dash: '4 4', pts: xs.map(function (x, i) { return [x, r.median[i]]; }) },
          { name: 'Tỷ lệ tăng', color: 'var(--text-dim)', pts: [] }],
        yFmt: function (v) { return F.signed(v, 1); }, tipFmt: function (v) { return F.signed(v, 2); }, xFmt: function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)); },
        tipX: function (v) { return v === 0 ? (e.traded ? 'Đúng ngày sự kiện' : 'Phiên cuối trước sự kiện') : Math.abs(v) + ' phiên ' + (v < 0 ? 'trước' : 'sau'); },
        tipMore: function (v) { const u = r.up[v + nb]; return u == null || v === 0 && !e.traded ? '' : '<span><i>Số lần cao hơn mốc</i>' + F.pct(u, 0) + '</span>'; },
        vlines: [{ x: e.traded ? 0 : 0.5, label: e.traded ? 'Ngày sự kiện' : 'Nghỉ' }], zero: true, h: 240, label: 'Lợi suất cộng dồn quanh ' + e.label,
      });
    }

    function monthTable(ms) {
      return '<table class="lab-table"><thead><tr><th>Tháng</th><th>Số năm</th><th>Trung bình</th><th>Trung vị</th><th>Tỷ lệ tăng</th><th>Cao nhất</th><th>Thấp nhất</th><th>Độ lệch chuẩn</th><th>p</th></tr></thead><tbody>' +
        ms.map(function (s, m) {
          return '<tr><td>Tháng ' + (m + 1) + '</td><td>' + s.n + '</td><td class="' + F.cls(s.mean) + '">' + F.signed(s.mean, 2) + sig(s) + '</td><td class="' + F.cls(s.median) + '">' + F.signed(s.median, 2) + '</td><td>' + F.pct(s.up, 0) +
            '</td><td>' + F.signed(s.best, 1) + '</td><td>' + F.signed(s.worst, 1) + '</td><td>' + F.pct(s.sd, 1) + '</td><td>' + F.dec(s.p, 2) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    function exportCsv(table, years, what) {
      const n = function (v) { return v == null ? '' : (v * 100).toFixed(2); };
      const lines = ['Năm,' + MONTHS.join(',') + ',Cả năm'].concat(years.map(function (y) { return y + ',' + table.cells[y].map(n).join(',') + ',' + n(table.total[y]); }));
      VST.lab.download('mua-vu-' + st.sym + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv', '\ufeff' + '"' + what.replace(/"/g, '""') + ' – lợi suất tháng (%)"\n' + lines.join('\n'));
    }
    return {};
  }

  VST.labTools.push({ id: 'season', label: 'Mùa vụ', mount: mount });
})();
