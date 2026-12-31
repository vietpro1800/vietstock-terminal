// Bốn khối "Dòng tiền & đòn bẩy" của trang Coin: Thanh lý, Quyền chọn, Tiền vào hay ra, Chu kỳ Bitcoin. Tính và lấy số ở js/coin-flow.js, biểu đồ VST.miniChart.
// VST.coinFlowCards.mount({ liq, opt, cash, cycle }) — mỗi ô { body, note } là phần tử; chỉ tải khi cuộn gần tới, tự làm mới khi trang đang hiện.
window.VST = window.VST || {};

(function () {
  const F = () => VST.coinFlow, C = () => VST.crypto, esc = (s) => VST.escapeHtml(s);
  const DAY = 86400000, HOUR = 3600000, KEY = 'vst.crypto.flow.v1';
  const MIN = { liq: 60000, opt: 600000, cash: 3600000, cycle: 3600000 };
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const hm = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dm = (k, y) => k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '');
  const dmy = (ms) => { const d = new Date(ms); return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
  const nf = (v, d) => C().fmtNum(v, d || 0);
  const usd = (v) => (v == null ? '—' : (v < 0 ? '−' : '') + '$' + C().fmtBig(Math.abs(v)));
  const sgn = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + '$' + C().fmtBig(Math.abs(v)));
  const pct = (v, d) => { if (v == null) return '—'; const k = d == null ? 1 : d, x = +v.toFixed(k); return (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), k) + '%'; };
  const usd0 = (v) => '$' + nf(v); // giá đỉnh nhiều năm: không cần phần lẻ
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
  const kpi = (k, v, x, c) => '<li><span class="dim">' + k + '</span><b' + (c ? ' class="' + c + '"' : '') + '>' + v + '</b>' + (x ? '<small class="dim">' + x + '</small>' : '') + '</li>';
  const seg = (name, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-' + name + '="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'active' : '') + '" aria-pressed="' + (String(x[0]) === String(cur)) + '">' + x[1] + '</button>').join('') + '</div>';

  function mount(o) {
    const src = o.src || new VST.CoinFlowSource();
    let pref = {};
    try { pref = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
    const st = { hours: [4, 24].indexOf(pref.hours) >= 0 ? pref.hours : 24, cur: pref.cur === 'ETH' ? 'ETH' : 'BTC', exp: null, near: {}, at: {}, busy: {}, data: {}, charts: {} };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ hours: st.hours, cur: st.cur })); } catch (e) { /* bỏ qua */ } };

    function chart(id, el, opts) { // vẽ lại biểu đồ khi khung HTML vừa dựng lại
      if (st.charts[id]) st.charts[id].destroy();
      st.charts[id] = el ? VST.miniChart(el, opts) : null;
    }
    function fail(id, e) {
      if (st.data[id]) return;
      o[id].body.innerHTML = '<p class="state-msg is-error">' + esc((e && e.message && e.message.length < 160 && /[À-ỹ]/.test(e.message)) ? e.message : 'Chưa tải được số liệu, sẽ tự thử lại sau.') + '</p>';
    }
    async function load(id, force) {
      if (!o[id] || !st.near[id] || st.busy[id] || (!force && Date.now() - (st.at[id] || 0) < MIN[id])) return;
      st.busy[id] = true; st.at[id] = Date.now();
      try { await LOAD[id](); } catch (e) { fail(id, e); st.at[id] = Date.now() - MIN[id] + 60000; }
      st.busy[id] = false;
    }

    const LOAD = {
      liq: async () => { st.data.liq = await src.liquidations(24); drawLiq(); },
      opt: async () => {
        const cur = st.cur, r = await src.options(cur);
        if (cur !== st.cur) { st.at.opt = 0; return; }
        st.data.opt = r; drawOpt();
      },
      cash: async () => {
        const a = await Promise.all([src.stable(), src.metrics().catch(() => null)]);
        st.data.cash = { s: a[0], m: a[1] }; drawCash();
      },
      cycle: async () => {
        const a = await Promise.all([src.metrics(), src.height().catch(() => null)]);
        st.data.cycle = { m: a[0], h: a[1] }; drawCycle();
      },
    };

    // ---------- Thanh lý ----------
    function drawLiq() {
      const d = st.data.liq, now = d.at, part = d.from > now - st.hours * HOUR + 600000;
      const r = F().sumLiq(part ? d.list.filter((x) => x.t >= d.from) : d.list, now, st.hours), b = o.liq.body, mx = r.bySym.length ? r.bySym[0].total : 1;
      o.liq.note.textContent = 'Sàn OKX · ' + hm(d.at);
      const lead = !r.total ? 'Không có lệnh nào bị thanh lý trong khoảng này.' : r.longPct >= 60 ? 'Phần lớn là lệnh mua (long) bị quét: giá giảm đẩy người vay mua ra.' : r.longPct <= 40 ? 'Phần lớn là lệnh bán khống (short) bị quét: giá tăng đẩy người bán khống ra.' : 'Hai bên mua và bán khống bị quét gần như nhau.';
      b.innerHTML = '<div class="cf-ctl">' + seg('h', [[4, '4 giờ'], [24, '24 giờ']], st.hours, 'Khoảng thời gian') + '<span class="dim">' + (part ? 'Đủ số liệu từ ' + hm(d.from) : '10 coin lớn, hợp đồng USDT') + '</span></div>' +
        '<ul class="cf-kpi">' + kpi('Tổng bị thanh lý', usd(r.total), nf(r.n) + ' lệnh') + kpi('Lệnh mua (long)', usd(r.long), r.longPct == null ? '' : nf(r.longPct) + '%', 'down') + kpi('Lệnh bán khống (short)', usd(r.short), r.longPct == null ? '' : nf(100 - r.longPct) + '%', 'up') + '</ul>' +
        '<p class="cf-lead">' + lead + '</p><div class="cf-ch"></div>' +
        '<p class="mch-legend"><span class="mch-lg">Lệnh mua bị quét</span><span class="mch-sh">Lệnh bán khống bị quét</span></p>' +
        '<div class="cf-two"><div><h3 class="cr-sub">Theo coin</h3><ul class="cf-rows">' + (r.bySym.slice(0, 8).map((x) => '<li><b>' + x.sym + '</b><i class="cf-split" title="Long ' + usd(x.long) + ', short ' + usd(x.short) + '"><u class="dn" style="width:' + (x.long / mx * 100).toFixed(1) + '%"></u><u class="upx" style="width:' + (x.short / mx * 100).toFixed(1) + '%"></u></i><span>' + usd(x.total) + '</span></li>').join('') || '<li class="dim">Chưa có</li>') + '</ul></div>' +
        '<div><h3 class="cr-sub">Lệnh lớn nhất</h3><ul class="cf-rows cf-big">' + (r.big.map((x) => '<li><span class="dim">' + hm(x.t) + '</span><b>' + x.sym + '</b><span class="' + (x.side === 'long' ? 'down' : 'up') + '">' + x.side + '</span><span class="dim">' + C().fmtPrice(x.px) + '</span><span>' + usd(x.usd) + '</span></li>').join('') || '<li class="dim">Chưa có</li>') + '</ul></div></div>' +
        '<p class="cr-note dim">Thanh lý là khi sàn tự đóng lệnh vay vì hết tiền ký quỹ. Chỉ tính sàn OKX nên nhỏ hơn con số toàn thị trường.' + (d.miss.length ? ' Chưa lấy được: ' + d.miss.join(', ') + '.' : '') + '</p>';
      chart('liq', b.querySelector('.cf-ch'), { h: 190, xs: r.byHour.map((x) => x.t), xFmt: (t) => pad(new Date(t).getHours()) + 'h', yFmt: (v) => (v ? C().fmtBig(Math.abs(v)) : '0'),
        series: [{ type: 'bar', ys: r.byHour.map((x) => -x.long), cls: 'mch-down' }, { type: 'bar', ys: r.byHour.map((x) => x.short), cls: 'mch-up' }], hlines: [{ y: 0 }], label: 'Giá trị bị thanh lý theo giờ, USD',
        tip: (i) => { const x = r.byHour[i]; return '<b>' + hm(x.t) + ' đến ' + hm(x.t + HOUR) + '</b><span>Long <i class="down">' + usd(x.long) + '</i></span><span>Short <i class="up">' + usd(x.short) + '</i></span>'; } });
    }

    // ---------- Quyền chọn ----------
    function drawOpt() {
      const d = st.data.opt, q = d.o, vol = d.vol, b = o.opt.body, big = q.expiries.slice().sort((a, c) => c.usd - a.usd)[0];
      const e = q.expiries.find((x) => x.exp === st.exp) || big, bars = F().strikeBars(e, q.spot, 26), name = st.cur === 'ETH' ? 'Ethereum' : 'Bitcoin';
      o.opt.note.textContent = 'Sàn Deribit · ' + hm(d.at);
      const mv = (n) => { const m = vol && F().move(vol.now, n); return m ? '±' + nf(m, 1) + '%' : '—'; };
      const lead = q.ratio == null ? '' : q.ratio < 0.7 ? 'Quyền mua nhiều hơn hẳn quyền bán: người chơi quyền chọn nghiêng về cửa tăng.' : q.ratio > 1 ? 'Quyền bán nhiều hơn quyền mua: nhiều người đang mua bảo hiểm phòng giá giảm.' : 'Quyền mua và quyền bán khá cân bằng.';
      const near = bars.length ? bars.reduce((a, x, i) => (Math.abs(x.k - q.spot) < Math.abs(bars[a].k - q.spot) ? i : a), 0) : -1;
      b.innerHTML = '<div class="cf-ctl">' + seg('cur', [['BTC', 'Bitcoin'], ['ETH', 'Ethereum']], st.cur, 'Coin') + '<span class="dim">Giá ' + C().fmtUsd(q.spot) + '</span></div>' +
        '<ul class="cf-kpi">' + kpi('Dao động đang chờ đợi', vol ? nf(vol.now, 0) + '%/năm' : '—', vol ? 'cao hơn ' + nf(vol.rank) + '% số ngày trong một năm' : 'chưa có số') +
          kpi('Biên độ 7 ngày tới', mv(7), '30 ngày: ' + mv(30)) + kpi('Quyền bán / quyền mua', q.ratio == null ? '—' : nf(q.ratio, 2), usd(q.usd) + ' đang mở') + '</ul>' +
        '<p class="cf-lead">' + lead + ' Mức dao động chờ đợi nói giá có thể đi xa bao nhiêu, không nói đi lên hay xuống.</p>' +
        '<div class="cf-ctl"><label class="cf-exp"><span class="dim">Kỳ đáo hạn</span><select class="input" data-exp>' + q.expiries.map((x) => '<option value="' + x.exp + '"' + (x === e ? ' selected' : '') + '>' + dmy(x.exp) + ' (' + usd(x.usd) + ')</option>').join('') + '</select></label>' +
          '<span>Mức giá người mua quyền thiệt nhất: <b>' + C().fmtUsd(e.pain) + '</b> <small class="dim">(' + pct((e.pain / q.spot - 1) * 100) + ' so với hiện tại)</small></span></div>' +
        '<div class="cf-ch"></div><p class="mch-legend"><span class="mch-sh">Quyền mua (đặt cửa tăng)</span><span class="mch-lg">Quyền bán (phòng giảm)</span></p>' +
        '<p class="cr-note dim">Cột là số ' + st.cur + ' của các hợp đồng đang mở ở từng mức giá thực hiện, kỳ ' + dmy(e.exp) + '. Biên độ là khoảng giá mà thị trường quyền chọn coi có khoảng 68% khả năng nằm trong. Deribit là sàn quyền chọn coin lớn nhất, chưa phải toàn thị trường.</p>';
      chart('opt', b.querySelector('.cf-ch'), { h: 215, xs: bars.map((x) => x.k), xFmt: (k) => C().fmtBig(k), yFmt: (v) => (v ? C().fmtBig(Math.abs(v)) : '0'), empty: 'Kỳ này chưa có hợp đồng quanh giá hiện tại.',
        series: [{ type: 'bar', ys: bars.map((x) => x.c), cls: 'mch-up' }, { type: 'bar', ys: bars.map((x) => -x.p), cls: 'mch-down' }], hlines: [{ y: 0 }], vlines: near >= 0 ? [{ x: near, label: 'giá hiện tại' }] : [], label: 'Hợp đồng quyền chọn ' + name + ' theo giá thực hiện',
        tip: (i) => '<b>Giá thực hiện ' + C().fmtUsd(bars[i].k) + '</b><span>Quyền mua <i class="up">' + nf(bars[i].c) + '</i></span><span>Quyền bán <i class="down">' + nf(bars[i].p) + '</i></span>' });
    }

    // ---------- Tiền vào hay ra ----------
    function drawCash() {
      const s = st.data.cash.s.data, m = st.data.cash.m, b = o.cash.body, v = s.s.v, w = F().change(v, 7), mo = F().change(v, 30), q = F().change(v, 90), n = m ? F().netflow(m.data, 60) : null;
      o.cash.note.textContent = 'Ngày ' + dm(s.s.d[s.s.d.length - 1]) + (st.data.cash.s.stale ? ' (số cũ)' : '');
      const lead = !mo ? '' : mo.pct > 0.5 ? 'Lượng stablecoin tăng trong 30 ngày: tiền mới đang vào thị trường coin.' : mo.pct < -0.5 ? 'Lượng stablecoin giảm trong 30 ngày: tiền đang rút khỏi thị trường coin.' : 'Lượng stablecoin gần như đi ngang trong 30 ngày.';
      const flow = !n || n.s7 == null ? '' : ' 7 ngày qua Bitcoin ' + (n.s7 > 0 ? 'nạp lên sàn nhiều hơn rút ra (' + usd(n.s7) + '), thường là để sẵn sàng bán.' : 'rút khỏi sàn nhiều hơn nạp vào (' + usd(-n.s7) + '), thường là để cất giữ.');
      b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('Tổng stablecoin', usd(v[v.length - 1])) + [['7 ngày', w], ['30 ngày', mo], ['90 ngày', q]].map((x) => kpi(x[0], x[1] ? sgn(x[1].abs) : '—', x[1] ? pct(x[1].pct, 2) : '', x[1] ? cls(x[1].abs) : '')).join('') + '</ul>' +
        '<p class="cf-lead">' + lead + flow + '</p>' +
        '<div class="cf-two"><div><h3 class="cr-sub">Tổng stablecoin, một năm</h3><div class="cf-ch cf-c1"></div></div><div><h3 class="cr-sub">Bitcoin nạp trừ rút khỏi sàn, 60 ngày</h3><div class="cf-ch cf-c2"></div></div></div>' +
        (s.list.length ? '<div class="cr-table-wrap"><table class="cr-table cf-table"><thead><tr><th class="cr-left">Stablecoin</th><th class="cr-num">Đang lưu hành</th><th class="cr-num">7 ngày</th><th class="cr-num">30 ngày</th></tr></thead><tbody>' + s.list.map((x) => '<tr><td class="cr-left"><b>' + esc(x.sym) + '</b> <span class="dim">' + esc(x.name) + '</span></td><td class="cr-num">' + usd(x.now) + '</td>' +
          [x.week, x.month].map((p) => { const c = p > 0 ? (x.now / p - 1) * 100 : null; return '<td class="cr-num"><span class="' + (c == null ? 'dim' : cls(Math.round(c * 100))) + '">' + pct(c, 2) + '</span></td>'; }).join('') + '</tr>').join('') + '</tbody></table></div>' : '') +
        '<p class="cr-note dim">Stablecoin là coin neo theo đô la (USDT, USDC), được coi như tiền mặt chờ mua. Số của DefiLlama; nạp rút sàn của Coin Metrics, vài ngày gần nhất còn có thể được chỉnh lại.</p>';
      const L = s.s.d.length, k = Math.max(0, L - 366), d1 = s.s.d.slice(k), v1 = v.slice(k);
      chart('c1', b.querySelector('.cf-c1'), { h: 170, xs: d1, xFmt: (x) => dm(x), yFmt: (x) => nf(x / 1e9), series: [{ type: 'line', ys: v1, area: false }], label: 'Tổng stablecoin một năm, tỷ USD', tip: (i) => '<b>' + dm(d1[i], true) + '</b><span>Tổng <i>' + usd(v1[i]) + '</i></span>' });
      chart('c2', b.querySelector('.cf-c2'), { h: 170, xs: n ? n.d : [], xFmt: (x) => dm(x), yFmt: (x) => nf(x / 1e9, 1), empty: 'Chưa có số liệu nạp rút.', series: [{ type: 'bar', ys: n ? n.v : [], clsOf: (y) => (y > 0 ? 'mch-down' : 'mch-up') }], hlines: [{ y: 0 }], label: 'Bitcoin nạp trừ rút khỏi sàn mỗi ngày, tỷ USD',
        tip: (i) => '<b>' + dm(n.d[i], true) + '</b><span>' + (n.v[i] > 0 ? 'Nạp nhiều hơn' : 'Rút nhiều hơn') + ' <i>' + usd(Math.abs(n.v[i])) + '</i></span>' });
    }

    // ---------- Chu kỳ Bitcoin ----------
    function drawCycle() {
      const m = st.data.cycle.m, c = F().cycle(m.data), h = st.data.cycle.h ? F().halving(st.data.cycle.h, Date.now()) : null, b = o.cycle.body;
      if (!c) { b.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử giá Bitcoin.</p>'; return; }
      o.cycle.note.textContent = 'Ngày ' + dm(c.day, true) + (m.stale ? ' (số cũ)' : '');
      const lead = c.mvrv < 1 ? 'Giá đang thấp hơn giá vốn trung bình của người nắm giữ: tính chung họ đang lỗ.' : 'Giá đang bằng ' + nf(c.mvrv, 2) + ' lần giá vốn trung bình của người nắm giữ: tính chung họ đang lãi ' + nf((c.mvrv - 1) * 100) + '%.';
      const D = m.data.d, step = 7, idx = []; for (let i = D.indexOf('2012-01-01') >= 0 ? D.indexOf('2012-01-01') : 0; i < D.length; i += step) idx.push(i);
      const xs = idx.map((i) => D[i]), ys = idx.map((i) => m.data.mvrv[i]);
      b.innerHTML = '<ul class="cf-kpi cf-kpi4">' + kpi('Giá / giá vốn (MVRV)', nf(c.mvrv, 2), 'cao hơn ' + nf(c.mvrvRank) + '% số ngày từ 2012') + kpi('Giá vốn trung bình', C().fmtUsd(c.realized), 'giá hiện tại ' + C().fmtUsd(c.price)) +
          kpi('So với đường 200 tuần', c.w200x == null ? '—' : nf(c.w200x, 2) + ' lần', c.w200 ? 'đường này ở ' + C().fmtUsd(c.w200) : '') + kpi('Thu nhập thợ đào (Puell)', c.puell == null ? '—' : nf(c.puell, 2), 'so với trung bình một năm') + '</ul>' +
        '<p class="cf-lead">' + lead + (c.fromTop > -0.005 ? ' Giá đang ở vùng đỉnh lịch sử.' : ' Giá thấp hơn đỉnh ' + C().fmtUsd(c.top) + ' (' + dm(c.topDay, true) + ') ' + nf(-c.fromTop * 100) + '%, đã ' + nf(c.topDays) + ' ngày.') + '</p>' +
        (h ? '<div class="cf-half"><p><b>Còn khoảng ' + nf(h.days) + ' ngày</b> tới lần giảm nửa phần thưởng đào (ước tính ' + dmy(h.at) + ', còn ' + nf(h.left) + ' khối)</p><div class="cf-prog" role="img" aria-label="Đã qua ' + nf(h.pct) + '% chu kỳ"><i style="width:' + h.pct.toFixed(1) + '%"></i></div><p class="dim">Phần thưởng hiện tại ' + nf(h.reward, 3) + ' BTC mỗi khối. Lần trước 20/04/2024, cách đây ' + nf(h.since) + ' ngày.</p></div>' : '') +
        '<div class="cf-two"><div><h3 class="cr-sub">MVRV từ 2012 (vạch xanh: bằng giá vốn)</h3><div class="cf-ch"></div></div><div><h3 class="cr-sub">Các lần giảm hơn một nửa</h3><div class="cr-table-wrap"><table class="cr-table cf-table"><thead><tr><th class="cr-left">Đỉnh</th><th class="cr-num">Giá đỉnh</th><th class="cr-num">Giảm</th><th class="cr-num">Đến đáy</th></tr></thead><tbody>' +
          c.dd.slice().reverse().map((x) => '<tr><td class="cr-left">' + dm(x.peak, true) + '</td><td class="cr-num">' + (x.top >= 100 ? usd0(x.top) : C().fmtUsd(x.top)) + '</td><td class="cr-num"><span class="down">−' + nf(x.depth * 100) + '%</span></td><td class="cr-num">' + nf(x.days) + ' ngày' + (x.open ? '<span class="dim" title="Giá chưa vượt lại đỉnh, đáy này có thể còn thay đổi">*</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>' + (c.dd.some((x) => x.open) ? '<p class="cr-note dim">* Giá chưa vượt lại đỉnh nên đáy này có thể còn thay đổi.</p>' : '') + '</div></div>' +
        '<p class="cr-note dim">Các mức này mô tả giá đang rẻ hay đắt so với lịch sử, không báo trước điểm mua bán: Bitcoin mới qua vài chu kỳ nên chưa đủ để kết luận. Số của Coin Metrics, chiều cao khối từ mempool.space.</p>';
      chart('cy', b.querySelector('.cf-ch'), { h: 200, xs: xs, xFmt: (x) => x.slice(0, 4), yFmt: (x) => nf(x, 1), series: [{ type: 'line', ys: ys }], hlines: [{ y: 1, cls: 'mch-ok' }], label: 'MVRV của Bitcoin từ 2012', tip: (i) => '<b>' + dm(xs[i], true) + '</b><span>MVRV <i>' + nf(ys[i], 2) + '</i></span><span>Giá <i>' + C().fmtUsd(m.data.price[idx[i]]) + '</i></span>' });
    }

    if (o.liq) o.liq.body.addEventListener('click', (e) => { const x = e.target.closest('button[data-h]'); if (!x || !st.data.liq) return; st.hours = +x.dataset.h; save(); drawLiq(); const n = o.liq.body.querySelector('button[data-h="' + st.hours + '"]'); if (n) n.focus({ preventScroll: true }); });
    if (o.opt) {
      o.opt.body.addEventListener('click', (e) => { const x = e.target.closest('button[data-cur]'); if (!x || x.dataset.cur === st.cur) return; st.cur = x.dataset.cur; st.exp = null; save(); o.opt.body.querySelectorAll('button[data-cur]').forEach((n) => { const on = n.dataset.cur === st.cur; n.classList.toggle('active', on); n.setAttribute('aria-pressed', on); }); o.opt.note.textContent = 'Đang tải…'; load('opt', true); });
      o.opt.body.addEventListener('change', (e) => { if (e.target.matches('select[data-exp]')) { st.exp = +e.target.value; drawOpt(); const n = o.opt.body.querySelector('select[data-exp]'); if (n) n.focus({ preventScroll: true }); } });
    }
    const ids = Object.keys(LOAD).filter((k) => o[k]);
    const wake = (id) => { st.near[id] = true; load(id); };
    if (o.now || typeof IntersectionObserver === 'undefined') ids.forEach(wake); // now: tải luôn, không chờ cuộn tới (lưới ô)
    else ids.forEach((id) => { const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); wake(id); } }, { rootMargin: '500px' }); io.observe(o[id].body); });
    const tick = () => { if (!document.hidden) ids.forEach((id) => load(id)); };
    setInterval(tick, 15000);
    document.addEventListener('visibilitychange', tick);
    return { reload: (id) => load(id, true), state: st };
  }

  VST.coinFlowCards = { mount: mount };
})();
