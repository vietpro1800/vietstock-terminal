// Các khối số liệu công ty và lịch sự kiện của trang Chứng khoán Mỹ. Đọc / tính ở js/us-fund.js, biểu đồ VST.miniChart, lớp CSS cf- (css/market-plus.css).
//   const c = VST.usFundCards.mount({ cal, ipo, fin, est, pay, ins, quote, open, src })
//     cal, ipo: { body, note } — lịch báo cáo lợi nhuận / cổ tức theo tuần, IPO theo tháng (tải khi cuộn gần tới)
//     fin, est, pay, ins: { tile, body, note } — kết quả kinh doanh, dự báo của chuyên gia, cổ tức và bán khống, lãnh đạo mua bán của mã đang xem
//     quote(): { price, cap } của mã đang xem; open(ticker): mở một mã; can(ticker): web có mã đó không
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
  const eps = (v) => (v == null ? '—' : nf(v, 2) + ' $');
  const dm = (k, y) => (k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '') : '—');
  const qName = (m) => (m ? m.slice(5, 7) + '/' + m.slice(0, 4) : '—');
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], wd = (d) => WD[new Date(d + 'T00:00:00Z').getUTCDay()];
  const kpi = (k, v, x, c) => '<li><span class="dim">' + k + '</span><b' + (c ? ' class="' + c + '"' : '') + '>' + v + '</b>' + (x ? '<small class="dim">' + x + '</small>' : '') + '</li>';
  const seg = (name, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-' + name + '="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'active' : '') + '" aria-pressed="' + (String(x[0]) === String(cur)) + '">' + x[1] + '</button>').join('') + '</div>';
  const table = (heads, rows, pick) => '<div class="cr-table-wrap"><table class="cr-table cf-table' + (pick ? ' cf-pick' : '') + '"><thead><tr>' + heads.map((h, i) => '<th class="' + (i && h[0] !== '<' ? 'cr-num' : 'cr-left') + '">' + h.replace(/^</, '') + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  const td = (v, c) => '<td class="cr-num">' + (c ? '<span class="' + c + '">' + v + '</span>' : v) + '</td>', tl = (v) => '<td class="cr-left">' + v + '</td>';
  const none = (t) => '<p class="state-msg is-empty">' + t + '</p>', wait = '<p class="state-msg is-loading">Đang tải…</p>';
  const err = (e) => '<p class="state-msg is-error">' + esc(e && e.message && /[À-ỹ]/.test(e.message) && e.message.length < 160 ? e.message : 'Chưa tải được số liệu, sẽ thử lại sau.') + '</p>';
  const SYM = ['fin', 'est', 'pay', 'ins'], CAPS = [[2e9, 'Trên 2 tỷ $'], [1e10, 'Trên 10 tỷ $'], [0, 'Tất cả']];

  function mount(o) {
    const src = o.src || new VST.UsFundSource();
    let pref = {};
    try { pref = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
    const st = { tab: pref.tab === 'xd' ? 'xd' : 'earn', cap: CAPS.some((c) => c[0] === pref.cap) ? pref.cap : 2e9, per: pref.per === 'y' ? 'y' : 'q', week: 0, day: null, cal: null, calErr: null, sym: null, data: null, err: null, charts: {}, near: {}, at: {}, seq: 0 };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ tab: st.tab, cap: st.cap, per: st.per })); } catch (e) { /* bỏ qua */ } };
    function chart(id, el, opts) { if (st.charts[id]) st.charts[id].destroy(); st.charts[id] = el ? VST.miniChart(el, opts) : null; }
    const openTr = (s) => (o.can && !o.can(s) ? '<tr class="cf-off">' : '<tr tabindex="0" data-s="' + esc(s) + '">'); // chỉ mã web có trong danh sách mới mở được
    const today = () => F().usToday(Date.now());

    // ---------- Lịch báo cáo lợi nhuận, cổ tức ----------
    async function loadCal() {
      const id = ++st.seq, list = F().weekDays(today(), st.week);
      st.at.cal = Date.now(); st.cal = null; st.calErr = null; st.days = list; drawCal();
      try { const r = await src.days(st.tab, list); if (id === st.seq) st.cal = r; } catch (e) { if (id === st.seq) st.calErr = e; }
      if (id === st.seq) { if (st.cal && list.indexOf(st.day) < 0) st.day = list.indexOf(today()) >= 0 ? today() : list[0]; drawCal(); }
    }
    const shown = (rows) => (!rows ? [] : st.tab === 'earn' ? rows.filter((r) => !st.cap || r.cap >= st.cap) : rows);
    function drawCal() {
      const b = o.cal.body, ds = st.days, xd = st.tab === 'xd';
      const head = '<div class="cf-ctl">' + seg('tab', [['earn', 'Báo cáo lợi nhuận'], ['xd', 'Cổ tức']], st.tab, 'Loại lịch') + (xd ? '' : seg('cap', CAPS, st.cap, 'Vốn hóa')) + '</div>' +
        '<div class="cf-week"><button type="button" class="btn btn-sm" data-w="-1" aria-label="Tuần trước">‹</button>' + ds.map((d) => { const x = st.cal && st.cal.find((q) => q.d === d); return '<button type="button" data-d="' + d + '" class="cf-day' + (d === st.day ? ' on' : '') + '" aria-pressed="' + (d === st.day) + '"><small>' + wd(d) + (d === today() ? ', hôm nay' : '') + '</small><b>' + dm(d) + '</b><small>' + (!x ? '…' : x.rows ? shown(x.rows).length + ' mã' : 'lỗi') + '</small></button>'; }).join('') + '<button type="button" class="btn btn-sm" data-w="1" aria-label="Tuần sau">›</button></div>';
      let body = wait;
      if (st.calErr) body = err(st.calErr);
      else if (st.cal) {
        const x = st.cal.find((q) => q.d === st.day), all = shown(x && x.rows), rows = all.slice(0, 80);
        if (!x || !x.rows) body = err(null);
        else if (!rows.length) body = none(xd ? 'Không có cổ phiếu nào tới ngày không hưởng quyền trong ngày này.' : 'Không có công ty nào ở mức vốn hóa này báo cáo trong ngày.');
        else if (xd) body = table(['Mã', '<Công ty', 'Cổ tức', 'Cả năm', 'Ngày trả'], rows.map((r) => openTr(r.sym) + tl('<b>' + esc(r.sym) + '</b>') + '<td class="cr-left cf-nm">' + esc(r.name) + '</td>' + td(nf(r.amt, r.amt < 0.1 ? 3 : 2) + ' $') + td(r.annual ? nf(r.annual, 2) + ' $' : '—') + td(dm(r.pay)) + '</tr>'), true);
        else body = table(['Mã', '<Công ty', 'Vốn hóa', 'Lúc', 'Dự báo', 'Năm trước'], rows.map((r) => openTr(r.sym) + tl('<b>' + esc(r.sym) + '</b>') + '<td class="cr-left cf-nm">' + esc(r.name) + '</td>' + td(usd(r.cap)) + td(r.when === 'pre' ? 'Trước phiên' : r.when === 'post' ? 'Sau phiên' : 'Chưa rõ', r.when ? '' : 'dim') + td(eps(r.eps), r.eps != null && r.last != null ? cls(r.eps - r.last) : '') + td(eps(r.last)) + '</tr>'), true);
        if (all.length > rows.length) body += '<p class="cr-note dim">Đang hiện 80 mã lớn nhất trong ' + all.length + ' mã.</p>';
      }
      o.cal.note.textContent = 'Ngày theo giờ New York';
      b.innerHTML = head + body + '<p class="cr-note dim">' + (xd ? 'Mua từ ngày này trở đi thì không được nhận kỳ cổ tức đó. Đã bỏ cổ phiếu ưu đãi.' : 'Lợi nhuận tính trên mỗi cổ phiếu; dự báo là trung bình của các chuyên gia. Trước phiên thường là buổi chiều tối giờ Việt Nam, sau phiên là rạng sáng hôm sau. Ngày của các tuần xa có thể còn đổi.') + '</p>';
    }

    // ---------- IPO ----------
    async function loadIpo() {
      st.at.ipo = Date.now();
      const m = today().slice(0, 7), d = new Date(m + '-15T00:00:00Z'), near = (n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 15)).toISOString().slice(0, 7);
      try {
        const a = await Promise.all([src.ipo(m), src.ipo(near(1)).catch(() => null), src.ipo(near(-1)).catch(() => null)]), seen = {};
        const join = (k) => [].concat(...a.filter(Boolean).map((x) => x[k])).filter((r) => { const id = k + r.name + r.date; if (seen[id]) return false; seen[id] = 1; return true; });
        st.ipo = { up: join('up').filter((r) => r.date >= today()).sort((x, y) => (x.date < y.date ? -1 : 1)), priced: join('priced').sort((x, y) => (x.date < y.date ? 1 : -1)), filed: join('filed').sort((x, y) => (x.date < y.date ? 1 : -1)) };
        drawIpo();
      } catch (e) { if (!st.ipo) o.ipo.body.innerHTML = err(e); st.at.ipo = Date.now() - 3600000 + 120000; }
    }
    function drawIpo() {
      const r = st.ipo, row = (x) => '<tr>' + tl('<b>' + (esc(x.sym) || '—') + '</b>') + '<td class="cr-left cf-nm">' + esc(x.name) + (x.spac ? ' <small class="dim">(công ty rỗng)</small>' : '') + '</td>' + td(x.px ? esc(x.px.replace(/\./g, ',')) + ' $' : '—') + td(x.usd ? usd(x.usd) : '—') + td(dm(x.date)) + '</tr>';
      const part = (t, l, empty) => '<h3 class="cr-sub">' + t + (l.length ? ' (' + l.length + ')' : '') + '</h3>' + (l.length ? table(['Mã', '<Công ty', 'Giá', 'Huy động', 'Ngày'], l.slice(0, 30).map(row)) : '<p class="cr-note dim">' + empty + '</p>');
      o.ipo.note.textContent = 'Theo hồ sơ gửi cơ quan chứng khoán Mỹ';
      o.ipo.body.innerHTML = part('Sắp chào sàn', r.up, 'Hiện chưa có đợt nào được xếp ngày.') + part('Vừa chào sàn', r.priced, 'Hai tháng gần đây chưa có đợt nào.') + part('Mới nộp hồ sơ', r.filed, 'Chưa có hồ sơ mới.') +
        '<p class="cr-note dim">"Công ty rỗng" (SPAC) là công ty lập ra chỉ để gom tiền rồi đi mua một công ty khác, chưa có hoạt động kinh doanh.</p>';
    }

    // ---------- Một mã ----------
    async function loadSym() {
      const s = st.sym; if (!s) return;
      try { const r = await src.company(s); if (st.sym === s) { st.data = r; st.err = null; } } catch (e) { if (st.sym === s && !st.data) st.err = e; }
      if (st.sym === s) drawSym();
    }
    function drawSym() {
      SYM.forEach((k) => { if (!o[k]) return; o[k].note.textContent = ''; if (st.data) DRAW[k](o[k].body, st.data, o[k]); else { chart(k, null); o[k].body.innerHTML = st.err ? err(st.err) : wait; } });
    }
    const quote = () => (o.quote && o.quote()) || {};
    const miss = (d, ks) => ks.some((k) => d.miss.indexOf(k) >= 0);

    const DRAW = {
      fin(b, d, c) {
        chart('fin', null);
        if (!d.fq && !d.fy) { b.innerHTML = miss(d, ['fq', 'fy']) ? err(null) : none('Nasdaq không có báo cáo tài chính của mã này.'); return; }
        const cap = quote().cap || null, m = F().metrics(d.fq, d.fy, cap), per = st.per === 'y' && d.fy ? 'y' : d.fq ? 'q' : 'y', x = per === 'y' ? d.fy : d.fq, last = x.p[x.p.length - 1];
        c.note.textContent = 'Kỳ gần nhất ' + dm(d.fq ? d.fq.p[d.fq.p.length - 1] : last, true);
        const lead = m.net == null ? '' : m.loss ? 'Bốn quý gần nhất công ty lỗ ' + usd(-m.net) + ', nên không có P/E.' : 'Bốn quý gần nhất công ty lãi ' + usd(m.net) + ' trên ' + usd(m.rev) + ' doanh thu' + (m.pe ? '. Giá hiện tại bằng ' + nf(m.pe, 1) + ' lần số lãi đó.' : '.');
        const yr = m.year ? ' Năm tài chính ' + m.year.slice(0, 4) + ': doanh thu ' + pct(m.revG) + (m.netG != null ? ', lợi nhuận ' + pct(m.netG) : '') + ' so với năm trước.' : '';
        b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('P/E', m.pe ? nf(m.pe, 1) : '—', m.loss ? 'đang lỗ' : 'giá / lãi 4 quý') + kpi('P/S', m.ps ? nf(m.ps, 1) : '—', 'giá / doanh thu') + kpi('Biên lợi nhuận', m.margin == null ? '—' : nf(m.margin, 1) + '%', '4 quý gần nhất') + kpi('ROE', m.roe == null ? '—' : nf(m.roe, 1) + '%', 'lãi / vốn chủ sở hữu') +
            kpi('Doanh thu 4 quý', usd(m.rev)) + kpi('Nợ vay', usd(m.debt)) + kpi('Tiền và đầu tư ngắn hạn', usd(m.cash)) + kpi('Dòng tiền tự do', usd(m.fcf), m.year ? 'năm ' + m.year.slice(0, 4) : '') + '</ul>' +
          (lead || yr ? '<p class="cf-lead">' + lead + yr + '</p>' : '') + '<div class="cf-ctl"><h3 class="cr-sub">Doanh thu và lợi nhuận ròng</h3>' + (d.fq && d.fy ? seg('per', [['q', 'Theo quý'], ['y', 'Theo năm']], per, 'Kỳ') : '') + '</div><div class="cf-ch"></div>' +
          '<p class="mch-legend"><span>Doanh thu</span><span class="mch-sh">Lãi ròng</span><span class="mch-lg">Lỗ ròng</span></p>' +
          table(['Kỳ kết thúc', 'Doanh thu', 'Lãi gộp', 'Lãi kinh doanh', 'Lãi ròng', 'Biên ròng'], x.p.map((p, i) => '<tr>' + tl(dm(p, true)) + td(usd(x.rev[i])) + td(usd(x.gross[i])) + td(usd(x.op[i]), x.op[i] < 0 ? 'down' : '') + td(usd(x.net[i]), x.net[i] < 0 ? 'down' : '') + td(x.rev[i] > 0 && x.net[i] != null ? nf(x.net[i] / x.rev[i] * 100, 1) + '%' : '—') + '</tr>').reverse()) +
          '<p class="cr-note dim">Số từ báo cáo công ty nộp, lấy qua Nasdaq. P/E, P/S, ROE do web tự tính từ bốn quý gần nhất và vốn hóa hiện tại, có thể lệch nhẹ với trang khác. Dòng tiền tự do = tiền từ kinh doanh trừ tiền đầu tư tài sản.</p>';
        chart('fin', b.querySelector('.cf-ch'), { h: 170, xs: x.p, xFmt: (p) => (per === 'y' ? p.slice(0, 4) : qName(p)), yFmt: (v) => nf(v / 1e9, Math.max(...x.rev.map((r) => r || 0)) < 5e9 ? 1 : 0), series: [{ type: 'bar', ys: x.rev, cls: 'mch-c' }, { type: 'bar', ys: x.net, clsOf: (v) => (v >= 0 ? 'mch-up' : 'mch-down') }], hlines: [{ y: 0 }], label: 'Doanh thu và lợi nhuận ròng, tỷ USD',
          tip: (i) => '<b>Kỳ tới ' + dm(x.p[i], true) + '</b><span>Doanh thu <i>' + usd(x.rev[i]) + '</i></span><span>Lãi ròng <i class="' + cls(x.net[i]) + '">' + usd(x.net[i]) + '</i></span>' });
      },

      est(b, d, c) {
        const t = d.tgt, s = d.sur, n = d.next, px = quote().price;
        if (!t && !s.length && !n) { b.innerHTML = miss(d, ['tgt', 'sur', 'next']) ? err(null) : none('Chưa có chuyên gia nào theo dõi mã này.'); return; }
        const up = t && px > 0 ? (t.avg / px - 1) * 100 : null, beat = s.filter((x) => x.pct > 0).length;
        const left = n ? Math.round((Date.parse(n.date) - Date.parse(d.today)) / DAY) : null;
        c.note.textContent = n && left >= 0 ? 'Báo cáo tới: ' + dm(n.date, true) : '';
        let h = '';
        if (n && left >= 0) h += '<p class="cf-lead">Dự kiến báo cáo ngày <b>' + dm(n.date, true) + '</b> (' + (left ? 'còn ' + left + ' ngày' : 'hôm nay') + (n.eps != null ? '), dự báo lãi ' + eps(n.eps) + ' mỗi cổ phiếu' + (n.n ? ' theo ' + n.n + ' chuyên gia' : '') : ')') + '. Ngày này là ước tính, công ty có thể đổi.</p>';
        if (t) {
          const lo = Math.min(t.low || t.avg, px || t.avg), hi = Math.max(t.high || t.avg, px || t.avg), at = (v) => (hi > lo ? (v - lo) / (hi - lo) * 100 : 50).toFixed(1) + '%';
          h += '<ul class="cf-kpi">' + kpi('Giá mục tiêu trung bình', nf(t.avg, 2) + ' $', up == null ? '' : pct(up) + ' so với giá hiện tại', up == null ? '' : cls(up)) + kpi('Thấp nhất', nf(t.low, 2) + ' $') + kpi('Cao nhất', nf(t.high, 2) + ' $') + '</ul>' +
            '<div class="cf-rng" role="img" aria-label="Khoảng giá mục tiêu"><i style="left:' + at(t.low || t.avg) + ';right:calc(100% - ' + at(t.high || t.avg) + ')"></i><b style="left:' + at(t.avg) + '" title="Giá mục tiêu trung bình"></b>' + (px > 0 ? '<u style="left:' + at(px) + '" title="Giá hiện tại"></u>' : '') + '</div><p class="mch-legend"><span>Giá mục tiêu trung bình</span>' + (px > 0 ? '<span class="mch-b">Giá hiện tại ' + nf(px, 2) + ' $</span>' : '') + '</p>' +
            (t.n ? '<div class="cf-vote"><span class="cf-split"><u class="upx" style="width:' + (t.buy / t.n * 100) + '%"></u><u class="mid" style="width:' + (t.hold / t.n * 100) + '%"></u><u class="dn" style="width:' + (t.sell / t.n * 100) + '%"></u></span><p><b class="up">' + t.buy + ' mua</b>, <b>' + t.hold + ' giữ</b>, <b class="down">' + t.sell + ' bán</b> trong ' + t.n + ' chuyên gia</p></div>' : '');
        }
        if (s.length) h += '<h3 class="cr-sub">Bốn quý gần nhất so với dự báo' + (s.length === 4 ? ' (vượt ' + beat + ' trên 4)' : '') + '</h3>' + table(['Quý tới', 'Ngày báo cáo', 'Thực tế', 'Dự báo', 'Chênh'], s.map((x) => '<tr>' + tl(qName(x.q)) + td(dm(x.date, true)) + td(eps(x.eps)) + td(eps(x.fc)) + td(pct(x.pct), cls(x.pct)) + '</tr>'));
        b.innerHTML = h + '<p class="cr-note dim">Lợi nhuận tính trên mỗi cổ phiếu. Giá mục tiêu là ý kiến của chuyên gia cho 12 tháng tới, thường đặt cao hơn giá hiện tại và hay đổi theo giá, nên chỉ để tham khảo.</p>';
      },

      pay(b, d, c) {
        chart('short', null);
        const v = d.div, s = d.short, q = quote(), shares = q.cap > 0 && q.price > 0 ? q.cap / q.price : null; let h = '';
        c.note.textContent = v && v.next ? 'Chốt quyền ' + dm(v.next.ex, true) : '';
        if (v) {
          const y = q.price > 0 && v.annual > 0 ? v.annual / q.price * 100 : v.yield, l = v.rows[0];
          h += '<h3 class="cr-sub">Cổ tức</h3><ul class="cf-kpi">' + kpi('Tỷ suất một năm', y == null ? '—' : nf(y, 2) + '%', v.annual ? nf(v.annual, 2) + ' $ mỗi cổ phiếu' : '') + kpi(v.next ? 'Ngày không hưởng quyền tới' : 'Kỳ gần nhất', dm((v.next || l).ex, true), nf((v.next || l).amt, 2) + ' $ mỗi cổ phiếu') + kpi('Ngày trả tiền', dm((v.next || l).pay, true)) + '</ul>' +
            table(['Không hưởng quyền', 'Số tiền', 'Ngày trả'], v.rows.slice(0, 6).map((r) => '<tr>' + tl(dm(r.ex, true)) + td(nf(r.amt, r.amt < 0.1 ? 3 : 2) + ' $') + td(dm(r.pay, true)) + '</tr>'));
        } else h += '<h3 class="cr-sub">Cổ tức</h3><p class="cr-note dim">' + (miss(d, ['div']) ? 'Chưa tải được, sẽ thử lại sau.' : 'Công ty không trả cổ tức tiền mặt.') + '</p>';
        if (s.length) {
          const l = s[s.length - 1], p = s.length > 1 ? s[s.length - 2] : null, share = shares ? l.n / shares * 100 : null;
          h += '<h3 class="cr-sub">Đang bị bán khống</h3><ul class="cf-kpi">' + kpi('Số cổ phiếu', qty(l.n), (p ? pct((l.n / p.n - 1) * 100) + ' so với kỳ trước, ' : '') + 'chốt ' + dm(l.d)) + kpi('Phần cổ phiếu đang có', share == null ? '—' : nf(share, 1) + '%', 'trên tổng số cổ phiếu') + kpi('Số ngày để mua trả hết', nf(l.cover, 1), 'theo khối lượng trung bình') + '</ul><div class="cf-ch"></div>';
        } else h += '<h3 class="cr-sub">Đang bị bán khống</h3><p class="cr-note dim">' + (miss(d, ['short']) ? 'Chưa tải được, sẽ thử lại sau.' : 'Nguồn miễn phí chỉ có số này cho cổ phiếu niêm yết trên sàn Nasdaq.') + '</p>';
        b.innerHTML = h + '<p class="cr-note dim">Bán khống là vay cổ phiếu để bán, chờ giá giảm rồi mua trả. Số bị bán khống cao nghĩa là nhiều người đặt cửa giảm; sàn công bố hai tuần một lần.</p>';
        if (s.length) chart('short', b.querySelector('.cf-ch'), { h: 140, xs: s.map((x) => x.d), xFmt: (x) => qName(x), yFmt: (x) => nf(x / 1e6, Math.max(...s.map((r) => r.n)) < 5e6 ? 1 : 0), series: [{ type: 'bar', ys: s.map((x) => x.n), cls: 'mch-c' }], label: 'Số cổ phiếu bị bán khống, triệu', tip: (i) => '<b>' + dm(s[i].d, true) + '</b><span>Bị bán khống <i>' + qty(s[i].n) + '</i></span><span>Ngày để trả hết <i>' + nf(s[i].cover, 1) + '</i></span>' });
      },

      ins(b, d, c) {
        const r = d.ins; if (!r) { b.innerHTML = miss(d, ['ins']) ? err(null) : none('Hai năm gần đây không có giao dịch nào của lãnh đạo.'); return; }
        const a = F().insSum(r, d.today, 90), y = F().insSum(r, d.today, 365), K = F().KINDS;
        c.note.textContent = 'Gần nhất ' + dm(r.rows[0].date, true);
        const lead = !a.buyN && !a.sellN ? 'Ba tháng qua không ai mua hay bán trên sàn.' : a.buy > a.sell ? 'Ba tháng qua lãnh đạo và cổ đông lớn mua trên sàn nhiều hơn bán.' : a.buyN ? 'Ba tháng qua họ bán nhiều hơn mua trên sàn.' : 'Ba tháng qua họ chỉ bán, không ai mua trên sàn' + (a.sell > 0 && a.plan / a.sell > 0.5 ? '; phần lớn là bán theo lịch đặt sẵn từ trước.' : '.');
        b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('Mua, 3 tháng', a.buyN ? usd(a.buy) : 'Không có', a.buyN ? a.buyN + ' lần' : '', a.buyN ? 'up' : '') + kpi('Bán, 3 tháng', a.sellN ? usd(a.sell) : 'Không có', a.sellN ? a.sellN + ' lần' : '', a.sellN ? 'down' : '') + kpi('Mua, 1 năm', y.buyN ? usd(y.buy) : 'Không có', y.buyN ? y.buyN + ' lần' : '', y.buyN ? 'up' : '') + kpi('Bán, 1 năm', y.sellN ? usd(y.sell) : 'Không có', y.sellN ? y.sellN + ' lần' + (y.cut ? ' trở lên' : '') : '', y.sellN ? 'down' : '') + '</ul>' +
          '<p class="cf-lead">' + lead + '</p>' + table(['Người', '<Việc', 'Cổ phiếu', 'Giá', 'Giá trị', 'Ngày'], r.rows.slice(0, 40).map((x) => '<tr><td class="cr-left cf-nm"><b>' + esc(x.name) + '</b><br><small class="dim">' + esc(x.role) + '</small></td>' + tl('<span class="' + (x.kind === 'buy' ? 'up' : x.kind === 'sell' || x.kind === 'plan' ? 'down' : 'dim') + '">' + K[x.kind] + '</span>') + td(qty(x.n)) + td(x.px ? nf(x.px, 2) + ' $' : '—') + td(x.usd ? usd(x.usd) : '—') + td(dm(x.date)) + '</tr>')) +
          '<p class="cr-note dim">Chỉ mua và bán trên sàn mới được cộng vào phần tổng; cổ phiếu thưởng và quyền mua thì không. Lãnh đạo bán có nhiều lý do (đóng thuế, chia bớt tài sản), nên bán không có nghĩa là họ nghĩ giá sẽ giảm.' + (y.cut ? ' Nguồn chỉ cho 100 giao dịch gần nhất nên số một năm có thể còn thiếu.' : '') + '</p>';
      },
    };

    // ---------- Bấm, phím, tự làm mới ----------
    const on = (id, sel, fn) => {
      if (!o[id]) return;
      const go = (e) => { const x = e.target.closest(sel); if (!x) return; if (e.type === 'keydown') { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); } fn(x); };
      o[id].body.addEventListener('click', go); o[id].body.addEventListener('keydown', (e) => { if (e.target.tagName === 'TR') go(e); });
    };
    const focus = (id, sel) => { const n = o[id].body.querySelector(sel); if (n) n.focus({ preventScroll: true }); };
    on('cal', 'button[data-tab]', (x) => { if (st.tab === x.dataset.tab) return; st.tab = x.dataset.tab; save(); loadCal(); focus('cal', 'button[data-tab="' + st.tab + '"]'); });
    on('cal', 'button[data-cap]', (x) => { st.cap = +x.dataset.cap; save(); drawCal(); focus('cal', 'button[data-cap="' + st.cap + '"]'); });
    on('cal', 'button[data-w]', (x) => { st.week = Math.max(-8, Math.min(12, st.week + +x.dataset.w)); st.day = null; loadCal(); focus('cal', 'button[data-w="' + x.dataset.w + '"]'); });
    on('cal', 'button[data-d]', (x) => { st.day = x.dataset.d; drawCal(); focus('cal', 'button[data-d="' + st.day + '"]'); });
    on('cal', 'tr[data-s]', (x) => { if (o.open) o.open(x.dataset.s); });
    on('fin', 'button[data-per]', (x) => { st.per = x.dataset.per; save(); if (st.data) DRAW.fin(o.fin.body, st.data, o.fin); focus('fin', 'button[data-per="' + st.per + '"]'); });

    const wake = { cal: loadCal, ipo: loadIpo };
    Object.keys(wake).filter((k) => o[k]).forEach((k) => {
      const run = () => { st.near[k] = true; wake[k](); };
      if (typeof IntersectionObserver === 'undefined') { run(); return; }
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); run(); } }, { rootMargin: '400px' }); io.observe(o[k].body);
    });
    const tickAll = () => {
      if (document.hidden) return;
      if (st.near.cal && st.calErr && Date.now() - st.at.cal > 60000) loadCal();
      if (st.near.ipo && Date.now() - st.at.ipo > 3600000) loadIpo();
      if (st.sym && Date.now() - st.at.sym > (st.err || (st.data && st.data.miss.length) ? 60000 : 3600000)) { st.at.sym = Date.now(); loadSym(); }
    };
    setInterval(tickAll, 30000);
    document.addEventListener('visibilitychange', tickAll);

    let sig = '';
    return {
      state: st,
      symbol: (s) => { st.sym = s || null; st.data = null; st.err = null; st.at.sym = Date.now(); sig = ''; SYM.forEach((k) => { if (o[k] && o[k].tile) o[k].tile.hidden = !s; }); if (s) { drawSym(); loadSym(); } },
      refresh: () => { if (!st.data) return; const q = quote(), k = (q.price ? 1 : 0) + '|' + (q.cap ? q.cap.toPrecision(3) : ''); if (k === sig) return; sig = k; drawSym(); }, // chỉ vẽ lại khi có giá / vốn hóa lần đầu hoặc đổi đáng kể
    };
  }

  VST.usFundCards = { mount: mount };
})();
