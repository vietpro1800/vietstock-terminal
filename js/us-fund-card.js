// Các khối số liệu công ty của trang Thị Trường Mỹ. Đọc / tính ở js/us-fund.js, biểu đồ VST.miniChart, lớp CSS cf- (css/market-plus.css).
//   const c = VST.usFundCards.mount({ cal, fin, ins, quote, src })
//     cal: { body } — lịch báo cáo lợi nhuận, khung nhúng chính thức của Regards of Wallstreet (CC BY 4.0, giữ dòng ghi nguồn trong khung, không đọc số ra ngoài)
//     fin, ins: { tile, body, note } — kết quả kinh doanh, lãnh đạo mua bán của mã đang xem (hồ sơ SEC), tải khi cuộn gần tới
//     quote(): { price, cap } của mã đang xem
//   c.symbol('AAPL' | null)  đổi mã (null: chỉ số, quỹ ETF, không có số liệu công ty → ẩn khối); c.refresh()  vẽ lại khi có giá mới.
window.VST = window.VST || {};

(function () {
  const F = () => VST.usFund, esc = (s) => VST.escapeHtml(s);
  const KEY = 'vst.us.fund.v1', DAY = 86400000;
  const nf = (v, d) => { if (v == null || !isFinite(v)) return '—'; const p = Math.abs(v).toFixed(d || 0).split('.'); return (v < 0 && +Math.abs(v).toFixed(d || 0) ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); };
  const pct = (v, d) => { if (v == null || !isFinite(v)) return '—'; const k = d == null ? 1 : d, x = +v.toFixed(k); return (x > 0 ? '+' : '') + nf(x, k) + '%'; };
  const cls = (v) => (v == null || !isFinite(v) ? 'dim' : v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'ref');
  const usd = (v) => { if (v == null || !isFinite(v)) return '—'; const a = Math.abs(v), s = v < 0 ? '-' : ''; return s + (a >= 1e12 ? nf(a / 1e12, 2) + ' nghìn tỷ $' : a >= 1e9 ? nf(a / 1e9, a >= 1e11 ? 0 : 1) + ' tỷ $' : a >= 1e6 ? nf(a / 1e6, a >= 1e8 ? 0 : 1) + ' triệu $' : nf(a, 0) + ' $'); };
  const qty = (v) => (v == null ? '—' : v >= 1e9 ? nf(v / 1e9, 2) + ' tỷ' : v >= 1e6 ? nf(v / 1e6, 1) + ' triệu' : nf(v));
  const dm = (k, y) => (k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '') : '—');
  const qName = (m) => (m ? m.slice(5, 7) + '/' + m.slice(0, 4) : '—');
  const kpi = (k, v, x, c) => '<li><span class="dim">' + k + '</span><b' + (c ? ' class="' + c + '"' : '') + '>' + v + '</b>' + (x ? '<small class="dim">' + x + '</small>' : '') + '</li>';
  const seg = (name, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-' + name + '="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'active' : '') + '" aria-pressed="' + (String(x[0]) === String(cur)) + '">' + x[1] + '</button>').join('') + '</div>';
  const table = (heads, rows, pick) => '<div class="cr-table-wrap"><table class="cr-table cf-table' + (pick ? ' cf-pick' : '') + '"><thead><tr>' + heads.map((h, i) => '<th class="' + (i && h[0] !== '<' ? 'cr-num' : 'cr-left') + '">' + h.replace(/^</, '') + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  const td = (v, c) => '<td class="cr-num">' + (c ? '<span class="' + c + '">' + v + '</span>' : v) + '</td>', tl = (v) => '<td class="cr-left">' + v + '</td>';
  const none = (t) => '<p class="state-msg is-empty">' + t + '</p>', wait = '<p class="state-msg is-loading">Đang tải…</p>';
  const err = (e) => '<p class="state-msg is-error">' + esc(e && e.message && /[À-ỹ]/.test(e.message) && e.message.length < 160 ? e.message : 'Chưa tải được số liệu, sẽ thử lại sau.') + '</p>';
  const SYM = ['fin', 'ins'], EMBED = 'https://www.regardsofwallstreet.com/embed/earnings-week?days=14';
  const out = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>';

  function mount(o) {
    const src = o.src || new VST.UsFundSource();
    let pref = {};
    try { pref = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
    const st = { per: pref.per === 'y' ? 'y' : 'q', sym: null, data: {}, err: {}, near: {}, at: {}, busy: {}, charts: {} };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ per: st.per })); } catch (e) { /* bỏ qua */ } };
    function chart(id, el, opts) { if (st.charts[id]) st.charts[id].destroy(); st.charts[id] = el ? VST.miniChart(el, opts) : null; }
    const today = () => F().usToday(Date.now());

    // ---------- Lịch báo cáo lợi nhuận (khung nhúng) ----------
    const dark = () => document.documentElement.dataset.theme !== 'light';
    function drawCal() {
      const t = dark(); if (st.calDark === t) return; st.calDark = t;
      o.cal.body.innerHTML = '<iframe class="cf-frame" src="' + EMBED + (t ? '&theme=dark' : '') + '" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-popups allow-popups-to-escape-sandbox" title="Lịch báo cáo lợi nhuận hai tuần tới, Regards of Wallstreet"></iframe>' +
        '<p class="cr-note dim">Khung tiếng Anh do trang Regards of Wallstreet cung cấp, chỉ gồm các công ty lớn đã xác nhận ngày. "Before open" là trước phiên (tối giờ Việt Nam), "After close" là sau phiên (rạng sáng hôm sau). Số ± là mức biến động mà giá quyền chọn đang tính tới quanh ngày báo cáo, không nói hướng tăng hay giảm. Lịch đủ mọi công ty: ' + out('https://www.nasdaq.com/market-activity/earnings', 'lịch của Nasdaq') + '.</p>';
    }

    // ---------- Một mã ----------
    async function load(k) {
      const s = st.sym; if (!s || !st.near[k] || st.busy[k] === s) return;
      st.busy[k] = s; st.at[k] = Date.now();
      try { const r = await src[k](s); if (st.sym === s) { st.data[k] = r; st.err[k] = null; } } catch (e) { if (st.sym === s && !st.data[k]) st.err[k] = e; }
      if (st.busy[k] === s) st.busy[k] = null;
      if (st.sym === s) draw(k);
    }
    function draw(k) {
      const c = o[k]; if (!c) return;
      c.note.textContent = '';
      if (st.data[k]) DRAW[k](c.body, st.data[k], c); else { chart(k, null); c.body.innerHTML = st.err[k] ? err(st.err[k]) : wait; }
    }
    const quote = () => (o.quote && o.quote()) || {};

    const DRAW = {
      fin(b, d, c) {
        chart('fin', null);
        const f = d.fin;
        if (!f) { b.innerHTML = none(d.none ? 'Công ty này không nộp báo cáo quý theo chuẩn kế toán Mỹ bằng USD (thường là công ty nước ngoài), nên không có số liệu ở đây.' : 'Hồ sơ của mã này chưa có số liệu đọc được.'); return; }
        const qt = quote(), own = F().capOf(f, qt.price, st.sym), cap = qt.cap || own, m = F().metrics(f, cap), per = st.per === 'y' && f.y ? 'y' : f.q ? 'q' : 'y', x = per === 'y' ? f.y : f.q, lastP = f.q ? f.q.p[f.q.p.length - 1] : f.y.p[f.y.p.length - 1];
        c.note.textContent = 'Kỳ gần nhất ' + dm(lastP, true) + (f.filed ? ', nộp ' + dm(f.filed, true) : '');
        const lead = m.net == null ? '' : m.loss ? 'Bốn quý gần nhất công ty lỗ ' + usd(-m.net) + ', nên không có P/E.' : 'Bốn quý gần nhất công ty lãi ' + usd(m.net) + (m.rev != null ? ' trên ' + usd(m.rev) + ' doanh thu' : '') + (m.pe ? '. Giá hiện tại bằng ' + nf(m.pe, 1) + ' lần số lãi đó.' : '.');
        const yoy = m.revQ != null || m.netQ != null ? ' Quý gần nhất so với cùng quý năm trước: ' + [m.revQ != null ? 'doanh thu ' + pct(m.revQ) : '', m.netQ != null ? 'lợi nhuận ' + pct(m.netQ) : ''].filter(Boolean).join(', ') + '.' : '';
        const yr = m.year && (m.revG != null || m.netG != null) ? ' Năm tài chính kết thúc ' + dm(m.year, true) + ': ' + [m.revG != null ? 'doanh thu ' + pct(m.revG) : '', m.netG != null ? 'lợi nhuận ' + pct(m.netG) : ''].filter(Boolean).join(', ') + ' so với năm trước.' : '';
        const big = Math.max(...x.rev.map((r) => r || 0), ...x.net.map((r) => Math.abs(r || 0)));
        b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('P/E', m.pe ? nf(m.pe, 1) : '—', m.loss ? 'đang lỗ' : !cap ? 'chưa có vốn hóa' : 'giá / lãi 4 quý') + kpi('P/S', m.ps ? nf(m.ps, 1) : '—', 'giá / doanh thu') + kpi('Biên lợi nhuận', m.margin == null ? '—' : nf(m.margin, 1) + '%', '4 quý gần nhất') + kpi('ROE', m.roe == null ? '—' : nf(m.roe, 1) + '%', 'lãi / vốn chủ sở hữu') +
            kpi('Doanh thu 4 quý', usd(m.rev)) + kpi('Nợ vay dài hạn', usd(m.debt)) + kpi(m.withInv ? 'Tiền và đầu tư ngắn hạn' : 'Tiền mặt', usd(m.cash)) + kpi('Dòng tiền tự do', usd(m.fcf), m.fcf != null ? 'năm tới ' + dm(m.year, true) : '') + '</ul>' +
          (lead || yoy || yr ? '<p class="cf-lead">' + lead + yoy + yr + '</p>' : '') + '<div class="cf-ctl"><h3 class="cr-sub">Doanh thu và lợi nhuận ròng</h3>' + (f.q && f.y ? seg('per', [['q', 'Theo quý'], ['y', 'Theo năm']], per, 'Kỳ') : '') + '</div><div class="cf-ch"></div>' +
          '<p class="mch-legend"><span>Doanh thu</span><span class="mch-sh">Lãi ròng</span><span class="mch-lg">Lỗ ròng</span></p>' +
          table(['Kỳ kết thúc', 'Doanh thu', 'Lãi gộp', 'Lãi kinh doanh', 'Lãi ròng', 'Biên ròng'], x.p.map((p, i) => '<tr>' + tl(dm(p, true)) + td(usd(x.rev[i])) + td(usd(x.gross[i])) + td(usd(x.op[i]), x.op[i] < 0 ? 'down' : '') + td(usd(x.net[i]), x.net[i] < 0 ? 'down' : '') + td(x.rev[i] > 0 && x.net[i] != null ? nf(x.net[i] / x.rev[i] * 100, 1) + '%' : '—') + '</tr>').reverse()) +
          '<p class="cr-note dim">Số công ty nộp cho cơ quan chứng khoán Mỹ (SEC)' + (f.name ? ', hồ sơ ' + esc(f.name) : '') + '. Quý không ghi riêng thì lấy số lũy kế trừ quý trước. P/E, P/S, ROE do web tự tính từ bốn quý gần nhất' + (!qt.cap && own ? ', vốn hóa ước tính theo số cổ phiếu trong hồ sơ' : '') + ', có thể lệch nhẹ với trang khác. Dòng tiền tự do = tiền từ kinh doanh trừ tiền mua sắm tài sản. Ô "—" là công ty không ghi dòng đó. Số bị bán khống: xem ' + out('https://www.finra.org/finra-data/browse-catalog/equity-short-interest/data', 'trang của FINRA') + '.</p>';
        chart('fin', b.querySelector('.cf-ch'), { h: 170, xs: x.p, xFmt: (p) => (per === 'y' ? p.slice(0, 4) : qName(p)), yFmt: (v) => nf(v / 1e9, big < 5e9 ? 1 : 0), series: [{ type: 'bar', ys: x.rev, cls: 'mch-c' }, { type: 'bar', ys: x.net, clsOf: (v) => (v >= 0 ? 'mch-up' : 'mch-down') }], hlines: [{ y: 0 }], label: 'Doanh thu và lợi nhuận ròng, tỷ USD',
          tip: (i) => '<b>Kỳ tới ' + dm(x.p[i], true) + '</b><span>Doanh thu <i>' + usd(x.rev[i]) + '</i></span><span>Lãi ròng <i class="' + cls(x.net[i]) + '">' + usd(x.net[i]) + '</i></span>' });
      },

      ins(b, d, c) {
        const r = d.ins; if (!r) { b.innerHTML = none('Các hồ sơ gần đây không có giao dịch nào của lãnh đạo hay cổ đông lớn.'); return; }
        const t = today(), a = F().insSum(r, t, 90), y = F().insSum(r, t, 365), K = F().KINDS, more = (n, s) => (n ? n + ' lần' + (s.cut ? ' trở lên' : '') : '');
        c.note.textContent = 'Gần nhất ' + dm(r.rows[0].date, true);
        const lead = !a.buyN && !a.sellN ? 'Ba tháng qua không ai mua hay bán.' : a.buy > a.sell ? 'Ba tháng qua lãnh đạo và cổ đông lớn mua nhiều hơn bán.' : a.buyN ? 'Ba tháng qua họ bán nhiều hơn mua.' : 'Ba tháng qua họ chỉ bán, không ai mua' + (a.sell > 0 && a.plan / a.sell > 0.5 ? '; phần lớn là bán theo lịch đặt sẵn từ trước.' : '.');
        b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('Mua, 3 tháng', a.buyN ? usd(a.buy) : 'Không có', more(a.buyN, a), a.buyN ? 'up' : '') + kpi('Bán, 3 tháng', a.sellN ? usd(a.sell) : 'Không có', more(a.sellN, a), a.sellN ? 'down' : '') + kpi('Mua, 1 năm', y.buyN ? usd(y.buy) : 'Không có', more(y.buyN, y), y.buyN ? 'up' : '') + kpi('Bán, 1 năm', y.sellN ? usd(y.sell) : 'Không có', more(y.sellN, y), y.sellN ? 'down' : '') + '</ul>' +
          '<p class="cf-lead">' + lead + '</p>' + table(['Người', '<Việc', 'Cổ phiếu', 'Giá', 'Giá trị', 'Ngày'], r.rows.slice(0, 60).map((x) => '<tr><td class="cr-left cf-nm"><b>' + esc(x.name) + '</b><br><small class="dim">' + esc(x.role) + '</small></td>' + tl('<span class="' + (x.kind === 'buy' ? 'up' : x.kind === 'sell' || x.kind === 'plan' ? 'down' : 'dim') + '">' + K[x.kind] + '</span>') + td(qty(x.n)) + td(x.px ? nf(x.px, 2) + ' $' : '—') + td(x.usd ? usd(x.usd) : '—') + td(dm(x.date, true)) + '</tr>')) +
          '<p class="cr-note dim">Từ hồ sơ họ phải nộp cho cơ quan chứng khoán Mỹ (SEC) trong hai ngày làm việc. Chỉ mua và bán mới cộng vào phần tổng; cổ phiếu thưởng, quyền mua, chuyển loại cổ phiếu, phần trừ thuế và tặng cho thì không. Họ bán có nhiều lý do (đóng thuế, chia bớt tài sản), nên bán không có nghĩa là họ nghĩ giá sẽ giảm.' + (y.cut ? ' Web đọc 30 hồ sơ mới nhất, từ ' + dm(r.from, true) + ', nên số một năm còn thiếu.' : '') + '</p>';
      },
    };

    // ---------- Bấm, tự làm mới ----------
    if (o.fin) o.fin.body.addEventListener('click', (e) => { const x = e.target.closest('button[data-per]'); if (!x) return; st.per = x.dataset.per; save(); draw('fin'); const n = o.fin.body.querySelector('button[data-per="' + st.per + '"]'); if (n) n.focus({ preventScroll: true }); });
    const near = (k, el, run) => {
      const go = () => { st.near[k] = true; run(); };
      if ((o.now && k !== 'cal') || typeof IntersectionObserver === 'undefined') { go(); return; } // now: tải luôn (lưới ô), trừ khung lịch nhúng của trang ngoài
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '400px' }); io.observe(el);
    };
    if (o.cal) { near('cal', o.cal.body, drawCal); new MutationObserver(() => { if (st.near.cal) drawCal(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); }
    SYM.forEach((k) => { if (o[k]) near(k, o[k].tile, () => load(k)); });
    const tick = () => { if (!document.hidden && st.sym) SYM.forEach((k) => { if (o[k] && st.near[k] && Date.now() - (st.at[k] || 0) > (st.err[k] ? 120000 : 3600000)) load(k); }); };
    setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);

    let sig = '';
    return {
      state: st,
      cal: () => { if (o.cal) { st.near.cal = true; drawCal(); } }, // ô Lịch báo cáo vừa mở: nạp khung nhúng
      symbol: (s) => { st.sym = s || null; st.data = {}; st.err = {}; sig = ''; SYM.forEach((k) => { if (!o[k]) return; o[k].tile.hidden = !s; if (s) { draw(k); load(k); } }); },
      refresh: () => { if (!st.data.fin) return; const q = quote(), k = (q.price ? q.price.toPrecision(3) : '') + '|' + (q.cap ? q.cap.toPrecision(3) : ''); if (k === sig) return; sig = k; draw('fin'); }, // chỉ vẽ lại khi giá / vốn hóa đổi đáng kể
    };
  }

  VST.usFundCards = { mount: mount };
})();
