// Phòng phân tích – công cụ Đêm qua thế giới (chỉ chứng khoán VN): chứng khoán Mỹ, vàng, dầu, tỷ giá, Bitcoin chạy trong lúc VN nghỉ thì phiên VN
// kế tiếp mở cửa và đóng cửa ra sao. Phép tính ở js/drivers.js (VST.drivers). Giá thế giới chỉ dùng phiên đã đóng trước giờ mở cửa VN.
(function () {
  'use strict';
  const VST = window.VST;
  const D = VST.drivers, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const DRV = [['SPX', 'S&P 500'], ['NASDAQ', 'Nasdaq'], ['SOX', 'Bán dẫn Mỹ'], ['VIXUS', 'Chỉ số sợ hãi VIX'], ['EEM', 'Thị trường mới nổi (EEM)'], ['BTCUSD', 'Bitcoin'], ['XAUUSD', 'Vàng'], ['USOIL', 'Dầu WTI'], ['USDCNY', 'USD/CNY'], ['USDJPY', 'USD/JPY']];
  const YEARS = [{ id: '1', label: '1 năm' }, { id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }];
  const label = function (s) { const d = DRV.filter(function (x) { return x[0] === s; })[0]; return d ? d[1] : s; };

  function mount(pane, env) {
    const G = function (k, d) { return env.store.get('night.' + k, d); }, W = function (k, v) { env.store.set('night.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', 'VNINDEX'), years: String(G('years', '3')), drv: G('drv', 'SPX'), token: 0 };
    if (env.data.isWorld(st.sym)) st.sym = 'VNINDEX';
    const quick = ['VNINDEX', 'VN30', 'HPG', 'FPT', 'SSI', 'GAS', 'PVD', 'VCB'];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Đêm qua thế giới</h2><p class="form-hint">Mỹ, vàng, dầu chạy lúc mình ngủ. Sáng nay chứng khoán Việt Nam thường phản ứng ra sao?</p>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã Việt Nam…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x + '">' + esc(env.nameOf(x)) + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Dữ liệu</span><div data-r="years"></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Mỗi phiên Việt Nam được ghép với phần thế giới biến động từ sau phiên trước tới trước giờ mở cửa.</li><li><b>Mở cửa</b> phản ứng mạnh mà <b>từ mở cửa tới đóng cửa</b> gần 0 nghĩa là tin đã vào giá ngay lúc mở: mua đuổi buổi sáng thường không được gì.</li>' +
        '<li><b>Mức ảnh hưởng</b> từ 0 tới 1. Dưới 0,1 là gần như không liên quan.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    const take = function (s) { if (env.data.isWorld(s)) { env.notice('Công cụ này chỉ xem mã Việt Nam.'); return; } st.sym = s; W('sym', s); load(); };
    env.symbolBox(pane.querySelector('form.lab-add'), take);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) take(b.dataset.s); });
    env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; W('years', v); load(); });
    out.addEventListener('click', function (e) { const b = e.target.closest('[data-d]'); if (b) { st.drv = b.dataset.d; W('drv', st.drv); draw(); } });
    out.addEventListener('keydown', function (e) { const b = e.target.closest('tr[data-d]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); } });
    load();

    async function load() {
      const token = ++st.token;
      env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === st.sym); });
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải ' + esc(env.nameOf(st.sym)) + ' và ' + DRV.length + ' tài sản thế giới…</p></div>';
      env.status('Đang tải…', 'loading');
      const got = await env.data.many([st.sym].concat(DRV.map(function (d) { return d[0]; })), Number(st.years) + 0.05);
      if (token !== st.token) return;
      if (!got[st.sym].bars) { env.status('Lỗi tải dữ liệu', 'error'); out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(got[st.sym].error)) + '</p></div>'; return; }
      const bars = got[st.sym].bars;
      st.list = DRV.map(function (d) {
        const b = got[d[0]].bars;
        if (!b || b.length < 60) return null;
        const rows = D.overnight(bars, b), day = D.effect(rows, 'day'), gap = D.effect(rows, 'gap'), intra = D.effect(rows, 'intra');
        return day ? { id: d[0], name: d[1], rows: rows, day: day, gap: gap, intra: intra, fresh: D.fresh(bars, b) } : null;
      }).filter(Boolean).sort(function (a, b) { return Math.abs(b.day.r) - Math.abs(a.day.r); });
      st.lastDay = D.dayOf(bars[bars.length - 1].time);
      const miss = DRV.length - st.list.length;
      env.status(miss ? 'Thiếu ' + miss + ' tài sản thế giới' : 'Đã tải xong', miss ? 'error' : 'ok');
      draw();
    }

    function draw() {
      const L = st.list, name = esc(env.nameOf(st.sym));
      if (!L.length) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Chưa tải được giá thế giới. Hãy thử lại sau ít phút.</p></div>'; return; }
      const cur = L.filter(function (x) { return x.id === st.drv; })[0] || L[0], fr = cur.fresh;
      const strong = function (x) { return Math.abs(x.day.r) >= 0.1 && Math.abs(x.day.t) >= 2; };
      const bk = D.buckets(cur.rows), sim = fr ? D.similar(cur.rows, fr.x, Math.max(30, Math.round(cur.rows.length * 0.08))) : null;
      const cutTxt = function (b) { return b.lo === -Infinity ? 'giảm trên ' + F.pct(-b.hi, 1) : b.hi === Infinity ? 'tăng trên ' + F.pct(b.lo, 1) : b.lo < 0 && b.hi > 0 ? 'gần đứng yên' : b.hi <= 0 ? 'giảm ' + F.dec(-b.hi * 100, 1) + '–' + F.pct(-b.lo, 1) : 'tăng ' + F.dec(b.lo * 100, 1) + '–' + F.pct(b.hi, 1); };
      const sumFresh = L.filter(function (x) { return x.fresh && strong(x); });
      const lean = sumFresh.reduce(function (a, x) { return a + x.day.beta * x.fresh.x * Math.abs(x.day.r); }, 0) / (sumFresh.reduce(function (a, x) { return a + Math.abs(x.day.r); }, 0) || 1);
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>Tin mới sau phiên ' + S.fmtDay(st.lastDay) + '</h2><span>' + name + '</span></div>' +
          (sumFresh.length ? '<p class="lab-lead">Thế giới đang nghiêng về phía <b class="' + F.cls(lean) + '">' + (Math.abs(lean) < 0.0008 ? 'trung tính' : lean > 0 ? 'tích cực' : 'tiêu cực') + '</b> cho phiên tới: tính theo các tài sản có liên quan rõ, mức ảnh hưởng trung bình khoảng <b>' + F.signed(lean, 2) + '</b>. Đây chỉ là một phần nhỏ của biến động cả ngày.</p>'
            : '<p class="lab-lead">' + (L.some(function (x) { return x.fresh; }) ? 'Có giá mới nhưng không tài sản nào liên quan rõ tới ' + name + ' trong ' + YEARS.filter(function (y) { return y.id === st.years; })[0].label + ' qua.' : 'Chưa có phiên thế giới nào mới hơn phiên Việt Nam gần nhất. Mở lại vào buổi sáng, sau khi phố Wall đóng cửa.') + '</p>') +
          '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Tài sản</th><th>Vừa rồi</th><th title="0 = không liên quan, 1 = đi cùng hoàn toàn">Mức ảnh hưởng</th><th>Mở cửa cùng chiều</th><th>Đóng cửa cùng chiều</th><th title="Khi tài sản này đi 1% thì mã thường đi bao nhiêu cả ngày">Khi đi 1%</th></tr></thead><tbody>' + L.map(function (x) {
            return '<tr class="lab-click' + (x === cur ? ' hl' : '') + '" tabindex="0" data-d="' + x.id + '"' + (strong(x) ? '' : ' style="opacity:.6"') + '><td>' + esc(x.name) + '</td><td class="' + (x.fresh ? F.cls(x.fresh.x) : 'dim') + '">' + (x.fresh ? F.signed(x.fresh.x, 1) : 'chưa có') + '</td><td>' + F.dec(x.day.r, 2) + (strong(x) ? ' <b class="sig">●</b>' : '') + '</td><td>' + (x.gap && x.gap.hit != null ? F.pct(Math.sign(x.gap.r) < 0 ? 1 - x.gap.hit : x.gap.hit, 0) : '–') + (x.gap && x.gap.r < 0 ? ' <small class="dim">ngược</small>' : '') + '</td><td>' + F.pct(Math.sign(x.day.r) < 0 ? 1 - x.day.hit : x.day.hit, 0) + (x.day.r < 0 ? ' <small class="dim">ngược</small>' : '') + '</td><td>' + F.signed(x.day.beta / 100, 2) + '</td></tr>'; }).join('') +
          '</tbody></table></div><p class="lab-note">Dấu ● là liên quan đủ rõ để để ý. Bấm một dòng để xem chi tiết. "Cùng chiều" chỉ tính các phiên tài sản đó biến động rõ; 50% là tung đồng xu; "ngược" là thường đi ngược chiều.</p></div>' +
        (sim ? '<div class="panel lab-card"><div class="lab-head"><h2>' + esc(cur.name) + ' ' + F.signed(fr.x, 1) + ': ' + sim.n + ' lần giống vậy nhất</h2></div><div class="lab-kpis">' +
            (sim.gap ? '<div class="lab-kpi"><span>' + name + ' mở cửa</span><b class="' + F.cls(sim.gap.mid) + '">' + F.signed(sim.gap.mid, 2) + '</b><small>tăng ' + F.pct(sim.gap.up, 0) + ' số lần</small></div>' : '') +
            '<div class="lab-kpi"><span>Đóng cửa cả ngày</span><b class="' + F.cls(sim.day.mid) + '">' + F.signed(sim.day.mid, 2) + '</b><small>tăng ' + F.pct(sim.day.up, 0) + ' số lần</small></div>' +
            (sim.intra ? '<div class="lab-kpi"><span>Từ mở cửa tới đóng cửa</span><b class="' + F.cls(sim.intra.mid) + '">' + F.signed(sim.intra.mid, 2) + '</b><small>tăng ' + F.pct(sim.intra.up, 0) + ' số lần</small></div>' : '') +
            '<div class="lab-kpi"><span>8 trên 10 lần nằm trong</span><b style="font-size:16px">' + F.signed(sim.day.lo, 1) + ' … ' + F.signed(sim.day.hi, 1) + '</b><small>cả ngày</small></div></div></div>' : '') +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>' + esc(cur.name) + ' đi mạnh yếu, ' + name + ' ra sao</h2></div><p class="lab-legend"><span style="color:var(--lab-c4)"><i class="area" style="opacity:1"></i><em class="dim">Lúc mở cửa</em></span><span style="color:var(--lab-c1)"><i class="area" style="opacity:1"></i><em class="dim">Mở cửa tới đóng cửa</em></span></p><div class="lab-chart" data-r="bk"></div>' +
            '<p class="lab-note">' + fade(cur, name) + '</p></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Từng phiên</h2></div><div class="lab-chart" data-r="sc"></div><p class="lab-note">' + cur.rows.length + ' phiên. ' + esc(cur.name) + ' giải thích được ' + F.pct(cur.day.r * cur.day.r, 0) + ' biến động cả ngày của ' + name + ', phần còn lại là chuyện trong nước.</p></div></div>';
      C.mount(q('bk'), function (w) { q('bk').innerHTML = grouped(bk, w, cutTxt); });
      const xs = cur.rows.map(function (r) { return r.x; }).sort(function (a, b) { return a - b; }), lo = xs[Math.floor(xs.length * 0.005)], hi = xs[Math.ceil(xs.length * 0.995) - 1];
      const rs = cur.rows.filter(function (r) { return r.x >= lo && r.x <= hi; });
      C.scatter(q('sc'), { cloud: { pts: rs.map(function (r) { return [r.x, r.day]; }), color: 'var(--lab-c1)', size: 4, op: 0.4, tip: function (i) { return '<b>' + S.fmtDay(rs[i].d) + '</b><span><i>' + esc(cur.name) + '</i>' + F.signed(rs[i].x, 2) + '</span><span><i>' + name + '</i>' + F.signed(rs[i].day, 2) + '</span>'; } },
        lines: [{ color: 'var(--lab-c2)', pts: [[lo, cur.day.alpha + cur.day.beta * lo], [hi, cur.day.alpha + cur.day.beta * hi]], noFit: true }], xFmt: F.axis, yFmt: F.axis, xLabel: cur.name, yLabel: env.nameOf(st.sym), h: 270, label: 'Biến động đêm trước và phiên Việt Nam' });
    }

    // Mở cửa phản ứng rồi trong ngày đi tiếp hay trả lại.
    function fade(cur, name) {
      if (!cur.gap || !cur.intra || Math.abs(cur.gap.t) < 2) return 'Lúc mở cửa, ' + name + ' chưa cho thấy phản ứng rõ với ' + esc(cur.name) + '.';
      const a = cur.gap.beta, b = cur.intra.beta, sig = Math.abs(cur.intra.t) >= 2;
      if (!sig) return 'Phản ứng dồn hết vào lúc mở cửa. Từ mở cửa tới đóng cửa không còn xu hướng rõ, nên mua đuổi theo tin đêm qua thường không có lợi.';
      return a * b > 0 ? 'Mở cửa phản ứng rồi trong ngày còn đi tiếp cùng chiều: tin chưa vào hết giá lúc mở.' : 'Mở cửa phản ứng nhưng trong ngày hay trả lại một phần: phản ứng đầu giờ thường quá tay.';
    }
    // Hai cột cạnh nhau cho mỗi mức.
    function grouped(bk, w, cutTxt) {
      const h = 250, padL = 48, padB = 38, padT = 12, H = h - padT - padB, vals = [].concat.apply([], bk.map(function (b) { return [b.gap || 0, b.intra || 0]; }));
      let hi = Math.max(0, Math.max.apply(null, vals)), lo = Math.min(0, Math.min.apply(null, vals)); const pad = (hi - lo) * 0.12 || 0.001; hi += pad; lo -= pad;
      const Y = function (v) { return padT + (hi - v) / (hi - lo) * H; }, gw = (w - padL) / bk.length, bw = Math.min(26, gw * 0.32);
      let s = '<svg class="lab-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Phản ứng theo mức biến động đêm trước">';
      C.ticks(lo, hi, 4).forEach(function (t) { s += '<line class="lab-grid' + (Math.abs(t) < 1e-12 ? ' zero' : '') + '" x1="' + padL + '" x2="' + w + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text class="lab-axis" x="' + (padL - 6) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + F.axis(t) + '</text>'; });
      bk.forEach(function (b, i) {
        const cx = padL + gw * (i + 0.5);
        [['gap', -bw - 1, 'var(--lab-c4)'], ['intra', 1, 'var(--lab-c1)']].forEach(function (k) {
          const v = b[k[0]]; if (v == null) return;
          s += '<rect x="' + (cx + k[1]).toFixed(1) + '" y="' + Math.min(Y(0), Y(v)).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(Y(v) - Y(0))).toFixed(1) + '" rx="3" fill="' + k[2] + '"/>';
        });
        const t = cutTxt(b).split(' '), a = t.slice(0, t.length > 2 ? 2 : 1).join(' '), c = t.slice(t.length > 2 ? 2 : 1).join(' ');
        s += '<text class="lab-axis" x="' + cx + '" y="' + (h - 20) + '" text-anchor="middle">' + esc(a) + '</text><text class="lab-axis" x="' + cx + '" y="' + (h - 6) + '" text-anchor="middle">' + esc(c) + '</text>';
        s += '<rect x="' + (cx - gw / 2) + '" y="0" width="' + gw + '" height="' + h + '" fill="transparent" data-tip="' + esc('<b>Đêm trước ' + cutTxt(b) + '</b><span><i>Lúc mở cửa</i>' + F.signed(b.gap, 2) + '</span><span><i>Mở cửa tới đóng cửa</i>' + F.signed(b.intra, 2) + '</span><span><i>Cả ngày</i>' + F.signed(b.day, 2) + '</span><p>' + b.n + ' phiên, ' + F.pct(b.up, 0) + ' số phiên tăng</p>') + '"/>';
      });
      return s + '</svg>';
    }
    return {};
  }

  VST.labTools.push({ id: 'night', label: 'Đêm qua thế giới', markets: ['vn'], mount: mount });
})();
