// Ba khối đặc thù của trang Forex & Vàng: "Quỹ lớn đang mua hay bán" (COT), "Bạc và tỷ lệ vàng / bạc", "Cặp nào đang biến động mạnh".
// Tính và lấy số ở js/fx-flow.js, biểu đồ VST.miniChart, lớp CSS cf- (css/market-plus.css).
//   const c = VST.fxFlowCards.mount({ cot, metal, range, usdVnd, openPair, openChart })  — cot / metal / range = { body, note } phần tử; usdVnd() → tỷ giá bán USD hoặc null
//   c.ranges(series)  vẽ lại khối biên độ khi trang có lịch sử tỷ giá mới; c.redraw('metal') khi có tỷ giá Vietcombank.
window.VST = window.VST || {};

(function () {
  const X = () => VST.fxFlow, F = () => VST.forex, esc = (s) => VST.escapeHtml(s);
  const KEY = 'vst.forex.flow.v1', MIN = { cot: 1800000, metal: 300000 };
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const hm = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dm = (k, y) => k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '');
  const my = (k) => k.slice(5, 7) + '/' + k.slice(0, 4);
  const nf = (v, d) => F().fmtNum(v, d || 0);
  const sg = (v, d) => (v == null ? '—' : (v > 0 ? '+' : '') + nf(v, d));
  const pct = (v, d) => (v == null ? '—' : F().fmtPct(v, d == null ? 1 : d));
  const cls = (v, e) => (v == null ? 'dim' : F().sign(v, e == null ? 0.05 : e));
  const kpi = (k, v, x) => '<li><span class="dim">' + k + '</span><b>' + v + '</b>' + (x ? '<small class="dim">' + x + '</small>' : '') + '</li>';
  const seg = (name, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-' + name + '="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'active' : '') + '" aria-pressed="' + (String(x[0]) === String(cur)) + '">' + x[1] + '</button>').join('') + '</div>';
  const SPANS = [['1', '1 năm'], ['10', '10 năm'], ['all', 'Từ 1991']];

  function mount(o) {
    const src = o.src || new VST.FxFlowSource();
    let pref = {};
    try { pref = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
    const st = { asset: X().ASSETS.some((a) => a.id === pref.asset) ? pref.asset : 'XAU', span: SPANS.some((x) => x[0] === pref.span) ? pref.span : '10', near: {}, at: {}, busy: {}, data: {}, charts: {} };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ asset: st.asset, span: st.span })); } catch (e) { /* bỏ qua */ } };
    function chart(id, el, opts) { if (st.charts[id]) st.charts[id].destroy(); st.charts[id] = el ? VST.miniChart(el, opts) : null; }

    async function load(id) {
      if (!o[id] || !st.near[id] || st.busy[id] || Date.now() - (st.at[id] || 0) < MIN[id]) return;
      st.busy[id] = true; st.at[id] = Date.now();
      try { await LOAD[id](); } catch (e) {
        if (!st.data[id]) o[id].body.innerHTML = '<p class="state-msg is-error">' + esc(e && e.message && e.message.length < 160 && /[À-ỹ]/.test(e.message) ? e.message : 'Chưa tải được số liệu, sẽ tự thử lại sau.') + '</p>';
        st.at[id] = Date.now() - MIN[id] + 60000;
      }
      st.busy[id] = false;
    }
    const LOAD = {
      cot: async () => { st.data.cot = await src.cot(); DRAW.cot(); },
      metal: async () => {
        const a = await Promise.all([src.ratio(), src.metals(), src.live().catch(() => ({}))]);
        st.data.metal = { r: a[0], m: a[1], live: a[2] || {} }; DRAW.metal();
      },
    };

    const DRAW = {
      // ---------- Vị thế quỹ ----------
      cot() {
        const d = st.data.cot; if (!d) return;
        const A = X().ASSETS, all = {}, b = o.cot.body;
        A.forEach((a) => { const s = X().cotStat(d.data.cot[a.id]); if (s) all[a.id] = s; });
        const a = A.find((x) => x.id === st.asset && all[x.id]) || A.find((x) => all[x.id]), s = all[a.id], c = d.data.cot[a.id];
        o.cot.note.textContent = 'Chốt ' + dm(s.date, true) + (d.stale ? ' (số cũ)' : '');
        const buy = s.net >= 0, yen = a.id === 'JPY' || a.id === 'CAD' || a.id === 'CHF';
        const chg = s.chg == null ? '' : ' Một tuần qua họ ' + (s.chg > 0 ? 'nghiêng thêm về mua ' : s.chg < 0 ? 'nghiêng thêm về bán ' : 'giữ nguyên ') + (s.chg ? nf(Math.abs(s.chg)) + ' hợp đồng.' : '.');
        const lead = '<b>' + a.name + ':</b> quỹ đầu cơ lớn đang ' + (buy ? 'mua ròng ' : 'bán khống ròng ') + '<b class="' + (buy ? 'up' : 'down') + '">' + nf(Math.abs(s.net)) + ' hợp đồng</b>' + (s.flip ? ' (từ ' + dm(s.flip, true) + ')' : ' (suốt 3 năm)') + ', vị thế mua cao hơn ' + nf(s.rank) + '% số tuần trong 3 năm.' + chg +
          (yen ? ' Với ' + a.name.toLowerCase() + ', ' + (buy ? 'mua nghĩa là đặt cửa USD/' + a.id + ' giảm.' : 'bán nghĩa là đặt cửa USD/' + a.id + ' tăng.') : '');
        const mx = Math.max.apply(null, A.map((x) => (all[x.id] ? Math.abs(all[x.id].pct) : 0))) || 1;
        const px = d.data.week ? X().priceAt(d.data.week, a.id, c.d, a.unit) : [], hasPx = px.some((v) => v != null);
        const pxName = a.id === 'USD' ? 'Chỉ số DXY' : a.id === 'XAU' || a.id === 'XAG' ? 'Giá ' + a.name.toLowerCase() + ', USD/ounce' : 'Giá ' + (a.unit > 1 ? a.unit + ' ' : '') + a.id + ', USD';
        b.innerHTML = '<p class="cf-lead">' + lead + '</p><div class="cf-ch"></div><p class="mch-legend"><span class="mch-sh">Mua ròng</span><span class="mch-lg">Bán ròng (nghìn hợp đồng)</span>' + (hasPx ? '<span class="mch-b">' + pxName + ' (trục phải)</span>' : '') + '</p>' +
          '<div class="cr-table-wrap"><table class="cr-table cf-table cf-pick"><thead><tr><th class="cr-left">Tài sản</th><th class="cr-num">Mua trừ bán</th><th class="cf-dv" title="Vị thế ròng chia cho tổng số hợp đồng đang mở">% hợp đồng mở</th><th class="cr-num">Đổi 1 tuần</th><th class="cr-num" title="Vị thế mua cao hơn bao nhiêu % số tuần trong 3 năm">So 3 năm</th></tr></thead><tbody>' +
          A.filter((x) => all[x.id]).map((x) => { const v = all[x.id], w = Math.abs(v.pct) / mx * 50; return '<tr tabindex="0" data-a="' + x.id + '"' + (x === a ? ' class="on" aria-current="true"' : '') + '><td class="cr-left"><b>' + x.name + '</b></td><td class="cr-num"><span class="' + (v.net >= 0 ? 'up' : 'down') + '">' + sg(v.net) + '</span></td>' +
            '<td class="cf-dv"><i class="cf-div"><u class="' + (v.net >= 0 ? 'upx' : 'dn') + '" style="' + (v.net >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w.toFixed(1) + '%"></u></i><span>' + pct(v.pct, 0) + '</span></td><td class="cr-num"><span class="' + cls(v.chg, 0.5) + '">' + sg(v.chg) + '</span></td><td class="cr-num">' + nf(v.rank) + '%</td></tr>'; }).join('') + '</tbody></table></div>' +
          '<p class="cr-note dim">Báo cáo COT của CFTC: hợp đồng tương lai tại Mỹ, nhóm quỹ đầu cơ lớn, chốt thứ Ba và công bố tối thứ Sáu nên luôn chậm vài ngày. "So 3 năm" gần 100% là họ mua nhiều hiếm thấy, gần 0% là bán nhiều hiếm thấy; vị thế có thể ở mức đó rất lâu nên đây không phải tín hiệu đảo chiều.</p>';
        chart('cot', b.querySelector('.cf-ch'), { h: 190, xs: c.d, xFmt: (x) => my(x), yFmt: (v) => nf(v / 1000, Math.max(s.hi, -s.lo) < 5000 ? 1 : 0), rFmt: (v) => nf(v, a.dp),
          series: [{ type: 'bar', ys: c.net, clsOf: (v) => (v >= 0 ? 'mch-up' : 'mch-down') }].concat(hasPx ? [{ type: 'line', ys: px, axis: 'r', cls: 'mch-b', join: true }] : []), hlines: [{ y: 0 }], label: 'Vị thế ròng của quỹ đầu cơ, ' + a.name + ', 3 năm',
          tip: (i) => '<b>' + dm(c.d[i], true) + '</b><span>Mua <i>' + nf(c.long[i]) + '</i></span><span>Bán <i>' + nf(c.short[i]) + '</i></span><span>Mua trừ bán <i class="' + (c.net[i] >= 0 ? 'up' : 'down') + '">' + sg(c.net[i]) + '</i></span>' + (px[i] != null ? '<span>Giá <i>' + nf(px[i], a.dp + 1) + '</i></span>' : '') });
      },

      // ---------- Bạc và tỷ lệ vàng / bạc ----------
      metal() {
        const d = st.data.metal; if (!d) return;
        const M = X().METALS, b = o.metal.body, day = d.m.data, live = (k) => (d.live[k] ? d.live[k].px : null), both = live('XAU') && live('XAG');
        const rows = {}; M.forEach((m) => { rows[m.id] = X().metalRow(day, m.id, both ? d.live[m.id] || null : null); });
        const au = rows.XAU, ag = rows.XAG;
        if (!au || !ag) throw new VST.DataError('Chưa đọc được giá bạc.');
        const s = X().ratioStat(d.r.data, au.now / ag.now), rate = o.usdVnd ? o.usdVnd() : null, vn = F().goldVnd(ag.now, rate);
        st.metal = { stat: s, rows: rows }; // mặt ô ở lưới (js/forex-tiles.js) đọc lại
        o.metal.note.textContent = both ? 'Giá lúc ' + hm(Math.min(d.live.XAU.at, d.live.XAG.at)) : 'Ngày ' + dm(ag.date) + (d.m.stale ? ' (số cũ)' : '');
        const say = s.rank >= 70 ? 'Bạc đang rẻ so với vàng khi nhìn cả lịch sử.' : s.rank <= 30 ? 'Bạc đang đắt so với vàng khi nhìn cả lịch sử.' : 'Tỷ lệ đang ở khoảng giữa của lịch sử.';
        const all = d.r.data, L = all.d.length, from = st.span === 'all' ? '' : new Date(Date.parse(all.d[L - 1]) - (+st.span) * 365.25 * 86400000).toISOString().slice(0, 10), k = all.d.findIndex((x) => x >= from), xs = all.d.slice(k), ys = all.v.slice(k);
        b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('Giá bạc', nf(ag.now, 2), 'USD/ounce, 1 ngày ' + pct(ag.d1)) + kpi('Bạc quy đổi', vn ? nf(vn.perLuong / 1e6, 2) + ' triệu' : '—', vn ? 'đồng/lượng, chưa thuế và gia công' : 'chờ tỷ giá Vietcombank') +
            kpi('Vàng / bạc', nf(s.now, 1), 'cao hơn ' + nf(s.rank) + '% số tuần từ 1991') + kpi('Trung bình từ 1991', nf(s.avg, 1), 'thấp ' + nf(s.lo) + ' (' + my(s.loD) + '), cao ' + nf(s.hi) + ' (' + my(s.hiD) + ')') + '</ul>' +
          '<p class="cf-lead">Một ounce vàng đổi được ' + nf(s.now, 1) + ' ounce bạc. ' + say + (s.rank10 == null ? '' : ' So với 10 năm gần đây, tỷ lệ này cao hơn ' + nf(s.rank10) + '% số tuần.') + '</p>' +
          '<div class="cf-ctl"><h3 class="cr-sub">Tỷ lệ vàng / bạc</h3>' + seg('sp', SPANS, st.span, 'Khoảng thời gian') + '</div><div class="cf-ch"></div>' +
          '<div class="cr-table-wrap"><table class="cr-table cf-table cf-pick"><thead><tr><th class="cr-left">Kim loại</th><th class="cr-num">USD/ounce</th><th class="cr-num">1 ngày</th><th class="cr-num">1 tuần</th><th class="cr-num">1 tháng</th><th class="cr-num">1 năm</th><th class="cr-num" title="So với giá cao nhất trong một năm">Từ đỉnh</th></tr></thead><tbody>' +
          M.filter((m) => rows[m.id]).map((m) => { const r = rows[m.id]; return '<tr' + (o.openChart ? ' tabindex="0" data-c="' + m.id + 'USD"' : '') + '><td class="cr-left"><b>' + m.name + '</b></td><td class="cr-num">' + nf(r.now, m.dp) + '</td>' + [r.d1, r.w1, r.m1, r.y1, r.fromHi].map((v) => '<td class="cr-num"><span class="' + cls(v) + '">' + pct(v) + '</span></td>').join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
          '<p class="cr-note dim">Lịch sử là tỷ giá tham chiếu tổng hợp từ các ngân hàng trung ương (Frankfurter), giá hiện tại của vàng và bạc từ gold-api.com. Bạc biến động mạnh hơn vàng và dùng nhiều trong công nghiệp, nên tỷ lệ này có thể lệch khỏi trung bình nhiều năm.</p>';
        chart('metal', b.querySelector('.cf-ch'), { h: 180, xs: xs, xFmt: (x) => (st.span === '1' ? dm(x) : x.slice(0, 4)), yFmt: (v) => nf(v), series: [{ type: 'line', ys: ys }], hlines: [{ y: s.avg, fit: false }], label: 'Tỷ lệ vàng trên bạc theo tuần',
          tip: (i) => '<b>Tuần ' + dm(xs[i], true) + '</b><span>Vàng / bạc <i>' + nf(ys[i], 1) + '</i></span><span>Trung bình từ 1991 <i>' + nf(s.avg, 1) + '</i></span>' });
      },

      // ---------- Biên độ mỗi ngày ----------
      range() {
        const r = st.data.range; if (!r || !o.range) return;
        const b = o.range.body, mx = Math.max.apply(null, r.list.map((x) => x.x).concat(1.5)), hot = r.list[0], calm = r.list[r.list.length - 1], lb = (p) => (p === 'XAUUSD' ? 'Vàng' : F().label(p));
        o.range.note.textContent = '20 phiên tới ' + dm(r.date);
        b.innerHTML = '<p class="cf-lead">' + (hot.x >= 1.15 ? '<b>' + lb(hot.pair) + '</b> đang chạy mạnh nhất so với chính nó, mỗi ngày gấp ' + nf(hot.x, 1) + ' lần thường ngày.' : 'Không cặp nào chạy mạnh hơn hẳn thường ngày.') + (calm.x <= 0.85 ? ' <b>' + lb(calm.pair) + '</b> lặng nhất, chỉ bằng ' + nf(calm.x, 1) + ' lần.' : '') + '</p>' +
          '<div class="cr-table-wrap"><table class="cr-table cf-table cf-pick"><thead><tr><th class="cr-left">Cặp</th><th class="cr-num">Mỗi ngày</th><th class="cr-num">Theo %</th><th class="cf-dv">So với thường ngày</th></tr></thead><tbody>' +
          r.list.map((x) => '<tr tabindex="0" data-p="' + x.pair + '"><td class="cr-left"><b>' + lb(x.pair) + '</b></td><td class="cr-num">' + (x.pair === 'XAUUSD' ? nf(x.pips / 10, 1) + ' USD' : nf(x.pips) + ' pip') + '</td><td class="cr-num">' + nf(x.pct, 2) + '%</td><td class="cf-dv"><i class="cf-meter"><u class="' + (x.x >= 1.15 ? 'hot' : '') + '" style="width:' + (x.x / mx * 100).toFixed(1) + '%"></u><s style="left:' + (100 / mx).toFixed(1) + '%"></s></i><span>' + nf(x.x, 2) + '×</span></td></tr>').join('') + '</tbody></table></div>' +
          '<p class="cr-note dim">Mức đổi trung bình giữa hai ngày liền nhau trong 20 phiên (tỷ giá tham chiếu ECB, vàng theo PAXG); vạch đứng là mức trung bình một năm. Trong ngày giá còn dao động rộng hơn số này, nên dừng lỗ đặt gần hơn mức đó dễ bị chạm chỉ vì dao động bình thường.</p>';
      },
    };

    const pick = (id, sel, fn) => {
      if (!o[id]) return;
      const go = (e) => { const x = e.target.closest(sel); if (!x) return; if (e.type === 'keydown') { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); } fn(x); };
      o[id].body.addEventListener('click', go);
      o[id].body.addEventListener('keydown', (e) => { if (e.target.tagName === 'TR') go(e); });
    };
    pick('cot', 'tr[data-a]', (x) => { const top = o.cot.body.scrollTop; st.asset = x.dataset.a; save(); DRAW.cot(); o.cot.body.scrollTop = top; const n = o.cot.body.querySelector('tr[data-a="' + st.asset + '"]'); if (n) n.focus({ preventScroll: true }); });
    pick('metal', 'button[data-sp]', (x) => { st.span = x.dataset.sp; save(); DRAW.metal(); const n = o.metal.body.querySelector('button[data-sp="' + st.span + '"]'); if (n) n.focus({ preventScroll: true }); });
    pick('metal', 'tr[data-c]', (x) => { if (o.openChart) o.openChart(x.dataset.c); });
    pick('range', 'tr[data-p]', (x) => { if (o.openPair) o.openPair(x.dataset.p); });

    const ids = Object.keys(LOAD).filter((k) => o[k]), wake = (id) => { st.near[id] = true; load(id); };
    if (o.now || typeof IntersectionObserver === 'undefined') ids.forEach(wake); // now: tải luôn, không chờ cuộn tới (lưới ô)
    else ids.forEach((id) => { const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); wake(id); } }, { rootMargin: '500px' }); io.observe(o[id].body); });
    const tick = () => { if (!document.hidden) ids.forEach(load); };
    setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return { state: st, redraw: (id) => DRAW[id](), ranges: (series) => {
      const g = F().GROUPS, list = X().ranges(g[0].pairs.concat(g[1].pairs, ['XAUUSD']), series, 20);
      if (list.length) { st.data.range = { list: list, date: series.dates[series.dates.length - 1] }; DRAW.range(); }
    } };
  }

  VST.fxFlowCards = { mount: mount };
})();
