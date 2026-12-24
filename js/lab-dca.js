// Phòng phân tích – công cụ Tích sản & lãi kép: mua đều mỗi tháng trên giá quá khứ so với chờ giảm / mua một lần / gửi tiết kiệm, mọi điểm bắt đầu;
// kế hoạch tương lai (lãi kép, cần nộp bao nhiêu, bao lâu, rút dần). Phép tính ở js/dca.js (VST.dca) và js/calc.js (VST.calc).
(function () {
  'use strict';
  const VST = window.VST;
  const D = VST.dca, K = VST.calc, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt, J = VST.lab.sjc;
  const SPAN = [{ id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '0', label: 'Toàn bộ' }];
  const NAME = { dca: 'Mua đều mỗi tháng', dip: 'Chờ giảm mới mua', save: 'Gửi tiết kiệm', lump: 'Có sẵn tiền, mua một lần' };
  const COLOR = { dca: 'var(--lab-c1)', dip: 'var(--lab-c2)', save: 'var(--lab-c3)', lump: 'var(--lab-c7)' };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn';
    const $m = function (v) { return VST.lab.money(mk, v); };
    const G = function (k, d) { return env.store.get('dca.' + k, d); }, W = function (k, v) { env.store.set('dca.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', vn ? 'VNINDEX' : mk === 'us' ? 'SPY' : env.defaultSymbol), span: String(G('span', '5')), pay: G('pay', vn ? 5e6 : 200), day: G('day', 5), fee: G('fee', vn ? 0.15 : 0.1), rate: G('rate', vn ? 5.5 : 4), dip: G('dip', 15), up: G('up', 0),
      fs: G('fs', vn ? 100e6 : 5000), fm: G('fm', vn ? 5e6 : 200), fr: G('fr', 10), fy: G('fy', 15), fu: G('fu', 5), fi: G('fi', vn ? 4 : 3), ft: G('ft', vn ? 3e9 : 150000), fw: G('fw', vn ? 15e6 : 1500), token: 0 };
    if (J.first(env, 'dca') && G('sym', '') === J.world) { W('sym', J.id); if (!env.querySymbol()) st.sym = J.id; }
    const nameOf = function (s) { return J.name(env, s); };
    const num = function (k, label) { return '<label class="form-field"><span>' + label + '</span><input class="input" data-n="' + k + '"></label>'; };
    const quick = vn ? [['VNINDEX', 'VN-Index'], ['VN30', 'VN30'], ['FPT', 'FPT'], ['VCB', 'VCB'], ['HPG', 'HPG'], ['XAUSJC', 'Vàng SJC'], ['BTCUSD', 'BTC']] : mk === 'us' ? [['SPY', 'SPY'], ['QQQ', 'QQQ'], ['AAPL', 'AAPL'], ['MSFT', 'MSFT'], ['GLD', 'GLD']]
      : mk === 'cr' ? [['BTCUSD', 'BTC'], ['ETHUSD', 'ETH'], ['SOLUSDT', 'SOL'], ['BNBUSDT', 'BNB']] : [['XAUUSD', 'Vàng'], ['EURUSD', 'EUR/USD'], ['USDJPY', 'USD/JPY']];
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Tích sản trên giá quá khứ</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + quick.map(function (x) { return '<button type="button" class="lab-pill" data-s="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Bắt đầu từ cách đây</span><div data-r="span"></div></div>' +
      '<div class="lab-fields">' + num('pay', 'Mỗi tháng (' + (vn ? 'đồng' : 'USD') + ')') + num('up', 'Tăng tiền góp mỗi năm (%)') + num('day', 'Mua vào ngày') + num('fee', 'Phí mua (%)') + num('rate', 'Lãi tiết kiệm (%/năm)') + num('dip', 'Chờ giảm từ đỉnh (%)') + '</div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li><b>Lãi mỗi năm</b> tính theo ngày từng khoản tiền được góp vào (lợi suất nội bộ), so thẳng được với lãi tiết kiệm.</li>' +
        '<li><b>Chờ giảm mới mua</b>: tiền nằm ở tiết kiệm, khi giá thấp hơn đỉnh 250 phiên đủ mức thì mua hết số đang có.</li>' +
        '<li><b>Mua một lần</b> giả sử đã có sẵn toàn bộ số tiền từ đầu, nên không cùng điều kiện với người góp dần.</li><li>Coin và cổ phiếu còn sống tới nay luôn đẹp hơn thực tế: những mã đã biến mất không có trong danh sách.</li>' +
        (vn ? '<li><b>Vàng SJC</b> là vàng miếng trong nước, tính bằng đồng: mỗi lần mua trả theo giá tiệm <b>bán ra</b>, vàng đang giữ tính theo giá tiệm <b>mua vào</b>. Phần chênh lệch đó thay cho ô Phí mua. Giá niêm yết tại TP.HCM, có từ 1/1/2016.</li><li>Vàng thế giới, dầu, coin tính theo USD, chưa cộng phần USD tăng giá so với đồng.</li>' : '') + '</ul></details></div>' +
      '<div class="lab-main fit-pane"><div data-r="hist" class="lab-main"></div>' +
      '<div class="panel lab-card"><div class="lab-title"><h2>Kế hoạch tương lai</h2><span>lãi kép, chưa trừ thuế</span></div><div class="lab-form4">' +
        num('fs', 'Đang có') + num('fm', 'Góp mỗi tháng') + num('fr', 'Lợi suất (%/năm)') + num('fy', 'Số năm') + num('fu', 'Tăng tiền góp mỗi năm (%)') + num('fi', 'Lạm phát (%/năm)') + num('ft', 'Mục tiêu') + num('fw', 'Sau đó rút mỗi tháng (giá hôm nay)') + '</div><div data-r="plan"></div></div></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    env.seg(q('span'), SPAN, st.span, function (v) { st.span = v; W('span', v); pick(st.sym); });
    const big = vn ? 1e13 : 1e10;
    [['pay', { min: 1, max: big, d: 0 }], ['up', { min: 0, max: 100 }], ['day', { min: 1, max: 28, d: 0 }], ['fee', { min: 0, max: 5, d: 3 }], ['rate', { min: 0, max: 30 }], ['dip', { min: 1, max: 80 }]].forEach(function (x) { bind(x, drawHist); });
    [['fs', { min: 0, max: big, d: 0 }], ['fm', { min: 0, max: big, d: 0 }], ['fr', { min: 0, max: 50 }], ['fy', { min: 1, max: 50, d: 0 }], ['fu', { min: 0, max: 50 }], ['fi', { min: 0, max: 30 }], ['ft', { min: 0, max: big * 10, d: 0, empty: true }], ['fw', { min: 0, max: big, d: 0, empty: true }]].forEach(function (x) { bind(x, drawPlan); });
    function bind(x, fn) { VST.lab.bindNumber(pane.querySelector('[data-n="' + x[0] + '"]'), st[x[0]], x[1], function (v) { st[x[0]] = v; W(x[0], v); fn(); }); }
    drawPlan();
    pick(st.sym);

    async function pick(sym) {
      const token = ++st.token;
      st.sym = sym; W('sym', sym); env.notice('');
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      q('hist').innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải giá ' + esc(nameOf(sym)) + '…</p></div>';
      env.status('Đang tải…', 'loading');
      try {
        const bars = await env.data.load(sym, 0);
        if (token !== st.token) return;
        st.bars = bars;
        env.status('Đã tải ' + nameOf(sym), 'ok');
        drawHist();
      } catch (e) {
        if (token !== st.token) return;
        st.bars = null;
        env.status('Lỗi tải dữ liệu', 'error');
        q('hist').innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(env.errorText(e)) + '</p></div>';
      }
    }

    function drawHist() {
      if (!st.bars) return;
      const y = Number(st.span), from = y ? Date.now() / 1000 - y * 365.25 * 86400 : 0;
      const bars = st.bars.filter(function (b) { return b.time >= from; });
      const sj = st.sym === J.id, fee = sj ? 0 : st.fee / 100; // vàng SJC: chênh lệch mua bán thay cho phí
      const o = { monthly: st.pay, day: st.day, fee: fee, rate: st.rate / 100, dip: st.dip / 100, stepUp: st.up / 100 };
      const r = D.run(bars, o), box = q('hist');
      if (!r || r.months < 6) { box.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Mã này chưa đủ 6 tháng dữ liệu trong khoảng đã chọn.</p></div>'; return; }
      const by = {}; r.sets.forEach(function (s) { by[s.id] = s; });
      const a = by.dca, name = esc(nameOf(st.sym));
      const fair = [by.dca, by.dip, by.save].slice().sort(function (x, z) { return z.value - x.value; });
      const px = function (v) { return sj ? J.price(v) : vn && !env.data.isWorld(st.sym) && !VST.lab.INDEX_NAME[st.sym] ? F.num(v * 1000, 0) + ' đ' : F.trim(v, v < 1 ? 5 : 2); };
      const roll = {}; [1, 3, 5].forEach(function (n) { roll[n] = D.rolling(st.bars, n, st.day, fee); });
      const R = roll[3] || roll[1], Rn = roll[3] ? 3 : 1;
      const days = D.bestDay(bars, o), dv = days.map(function (d) { return d.profit; }).filter(function (v) { return v != null; }), spread = Math.max.apply(null, dv) - Math.min.apply(null, dv);
      box.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + S.fmtDay(r.from) + ' – ' + S.fmtDay(r.to) + ' · góp ' + r.months + ' tháng</span></div>' +
          '<div class="lab-kpis"><div class="lab-kpi"><span>Đã góp</span><b>' + $m(r.invested) + '</b><small>' + r.months + ' lần mua</small></div><div class="lab-kpi"><span>Bây giờ có</span><b class="' + F.cls(a.profit) + '">' + $m(a.value) + '</b><small>' + F.signed(a.profit, 1) + ' so với tiền góp</small></div>' +
          '<div class="lab-kpi"><span>Lãi mỗi năm</span><b class="' + F.cls(a.irr) + '">' + F.signed(a.irr, 1) + '</b><small>gửi tiết kiệm: ' + F.signed(by.save.irr, 1) + '</small></div><div class="lab-kpi"><span>Lúc tệ nhất</span><b class="' + F.cls(a.minRatio) + '">' + F.signed(a.minRatio, 0) + '</b><small>so với tiền đã góp lúc đó</small></div></div>' +
          '<p class="lab-lead" style="margin-top:10px">Cùng số tiền góp mỗi tháng, cách tốt nhất trong giai đoạn này là <b>' + NAME[fair[0].id].toLowerCase() + '</b>, hơn cách kém nhất ' + $m(fair[0].value - fair[2].value) + '. Giá mua bình quân ' + px(r.avgCost) + (sj ? ', nay bán lại được ' : ', giá gần nhất ') + px(r.last) + '.</p>' +
          (sj ? '<p class="lab-note">Mua đều đã gom được <b>' + F.trim(r.units / 1e6, 2) + ' lượng</b> vàng SJC. Mỗi lần mua tính theo giá tiệm bán ra (ngày ' + S.fmtDay(J.last(bars).day) + ' là ' + J.price(J.last(bars).bar.ask) + '), số vàng đang giữ tính theo giá tiệm mua vào, không cộng thêm phí mua.' + J.stale(bars) + '</p>' : '') +
          '<p class="lab-legend" style="margin-top:8px">' + ['dca', 'dip', 'save', 'lump'].map(function (k) { return '<span style="color:' + COLOR[k] + '"><i' + (k === 'lump' ? ' class="dash"' : '') + '></i><em class="dim">' + NAME[k] + '</em></span>'; }).join('') + '<span class="dim"><i class="dash"></i>Tiền đã góp</span></p><div class="lab-chart" data-r="hc"></div>' +
          '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Cách</th><th>Giá trị cuối</th><th>Lãi trên tiền góp</th><th>Lãi mỗi năm</th><th>Lúc tệ nhất</th></tr></thead><tbody>' + r.sets.map(function (s) {
            return '<tr' + (s.id === 'dca' ? ' class="hl"' : '') + '><td>' + NAME[s.id] + (s.id === 'dip' ? ' ≥ ' + F.trim(st.dip, 1) + '%' : '') + '</td><td>' + $m(s.value) + '</td><td class="' + F.cls(s.profit) + '">' + F.signed(s.profit, 1) + '</td><td class="' + F.cls(s.irr) + '">' + F.signed(s.irr, 1) + '</td><td>' + F.signed(s.minRatio, 0) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
          '<p class="lab-note">Cách chờ giảm đã mua ' + r.dipBuys + ' lần' + (r.dipCash > 0 ? ', hiện còn ' + $m(r.dipCash) + ' chưa dùng' : '') + '. Biết trước giai đoạn nào sẽ giảm sâu thì cách này thắng, nhưng ở thị trường tăng dài nó thường bỏ lỡ.</p></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Nếu bắt đầu ở tháng khác thì sao?</h2></div>' + (R ? '<p class="lab-lead">Góp đủ ' + Rn + ' năm rồi dừng, thử ' + R.n + ' tháng bắt đầu khác nhau: <b>' + F.pct(R.pLoss, 0) + '</b> số lần bị lỗ.</p><div class="lab-chart" data-r="rc"></div>' +
            '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Góp trong</th><th>Khả năng lỗ</th><th>Tệ nhất</th><th>Ở giữa</th><th>Tốt nhất</th></tr></thead><tbody>' + [1, 3, 5].filter(function (n) { return roll[n]; }).map(function (n) { const x = roll[n]; return '<tr><td>' + n + ' năm</td><td>' + F.pct(x.pLoss, 0) + '</td><td class="' + F.cls(x.worst) + '">' + F.signed(x.worst, 0) + '</td><td class="' + F.cls(x.median) + '">' + F.signed(x.median, 0) + '</td><td class="' + F.cls(x.best) + '">' + F.signed(x.best, 0) + '</td></tr>'; }).join('') + '</tbody></table></div>'
            : '<p class="state-msg is-empty">Lịch sử chưa đủ dài để thử nhiều điểm bắt đầu.</p>') + '</div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Mua ngày nào trong tháng?</h2></div><div class="lab-chart" data-r="dc"></div><p class="lab-note">Lãi cuối kỳ khi luôn mua vào ngày đó. ' + (spread < 0.05 ? 'Chênh nhau chỉ ' + F.pct(spread, 1) + ', chọn ngày nào cũng gần như nhau.' : 'Ngày tốt nhất hơn ngày kém nhất ' + F.pct(spread, 1) + ', nhưng phần lớn là do may rủi của giai đoạn này.') + '</p></div></div>';
      const thin = Math.max(1, Math.floor(r.dates.length / 500));
      const pts = function (k) { const o2 = []; for (let i = 0; i < r.dates.length; i++) if (i % thin === 0 || i === r.dates.length - 1) o2.push([r.dates[i], r.curves[k][i]]); return o2; };
      C.lines(q('hc'), { series: ['dca', 'dip', 'save', 'lump'].map(function (k) { return { name: NAME[k], color: COLOR[k], w: k === 'dca' ? 2.8 : 1.8, dash: k === 'lump' ? '5 4' : null, pts: pts(k) }; }).concat([{ name: 'Tiền đã góp', color: 'var(--text-dim)', dash: '4 4', w: 1.5, pts: pts('invested') }]),
        xTicks: C.dayTicks, tipX: S.fmtDay, padL: 62, yFmt: short, tipFmt: $m, min: 0, h: 290, label: 'Giá trị tích sản theo thời gian' });
      if (R) C.lines(q('rc'), { series: [{ name: 'Lãi sau ' + Rn + ' năm', color: 'var(--lab-c1)', pts: R.list.map(function (x) { return [x.from, x.profit]; }) }], zero: true, xTicks: C.dayTicks, tipX: function (d) { return 'Bắt đầu ' + S.fmtDay(d); }, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, h: 200, label: 'Lãi theo tháng bắt đầu' });
      const best = Math.max.apply(null, dv);
      C.bars(q('dc'), { items: days.map(function (d) { return { label: 'Ngày ' + d.day, v: d.profit, faded: d.profit !== best }; }), fmt: F.axis, valFmt: function (v) { return F.signed(v, 1); }, h: 220, label: 'Lãi theo ngày mua trong tháng' });
    }

    function short(v) { return vn ? (Math.abs(v) >= 1e9 ? F.trim(v / 1e9, 1) + ' tỷ' : F.trim(v / 1e6, 0) + ' tr') : Math.abs(v) >= 1e6 ? F.trim(v / 1e6, 1) + ' tr' : F.trim(v, 0); }
    function span(m) { return m >= 12 ? Math.floor(m / 12) + ' năm' + (m % 12 ? ' ' + m % 12 + ' tháng' : '') : m + ' tháng'; }

    function drawPlan() {
      const o = { start: st.fs, monthly: st.fm, rate: st.fr / 100, years: st.fy, stepUp: st.fu / 100, inflation: st.fi / 100 };
      const r = K.compound(o), box = q('plan');
      const cross = r.months.filter(function (x) { return x.value - x.invested > x.invested; })[0];
      const goal = st.ft > 0 ? { t: K.monthsTo(st.ft, o), need: K.monthlyFor(st.ft, o), rate: K.rateFor(st.ft, o), real: st.ft / Math.pow(1 + st.fi / 100, st.fy) } : null;
      // Rút dần: số tiền muốn rút tính theo giá hôm nay, tới lúc rút đã đắt lên theo lạm phát.
      const spend0 = st.fw * Math.pow(1 + st.fi / 100, st.fy);
      const dd = st.fw > 0 ? K.drawdown({ start: r.value, spend: spend0, rate: o.rate * 0.7, inflation: o.inflation }) : null;
      const cases = [st.fr - 4, st.fr - 2, st.fr, st.fr + 2, st.fr + 4].filter(function (x) { return x >= 0; });
      const yrs = [5, 10, 15, 20, 30];
      box.innerHTML = '<div class="lab-kpis" style="margin-top:var(--sp-3)"><div class="lab-kpi"><span>Sau ' + st.fy + ' năm có</span><b>' + $m(r.value) + '</b><small>bằng ' + $m(r.real) + ' theo giá hôm nay</small></div>' +
        '<div class="lab-kpi"><span>Tiền tự bỏ ra</span><b>' + $m(r.invested) + '</b><small>' + F.pct(r.invested / (r.value || 1), 0) + ' tổng số</small></div><div class="lab-kpi"><span>Tiền do lãi sinh ra</span><b class="up">' + $m(r.interest) + '</b><small>' + (cross ? 'lãi vượt vốn sau ' + span(cross.m) : 'lãi chưa vượt vốn') + '</small></div>' +
        '<div class="lab-kpi"><span>Tiền tăng gấp đôi sau</span><b>' + (o.rate > 0 ? F.dec(Math.log(2) / Math.log(1 + o.rate), 1) + ' năm' : '–') + '</b><small>với lợi suất ' + F.trim(st.fr, 1) + '%/năm</small></div></div>' +
        '<p class="lab-legend" style="margin-top:10px"><span style="color:var(--lab-c1)"><i></i><em class="dim">Tổng tài sản</em></span><span style="color:var(--lab-c3)"><i></i><em class="dim">Theo giá hôm nay</em></span><span class="dim"><i class="dash"></i>Tiền tự bỏ ra</span></p><div class="lab-chart" data-r="pc"></div>' +
        (goal ? '<h3 class="lab-h3">Muốn có ' + $m(st.ft) + '</h3><div class="lab-kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="lab-kpi"><span>Với kế hoạch trên</span><b>' + (goal.t == null ? 'Trên 100 năm' : goal.t === 0 ? 'Đã đủ' : span(goal.t)) + '</b><small>sẽ chạm mục tiêu</small></div>' +
          '<div class="lab-kpi"><span>Để kịp trong ' + st.fy + ' năm</span><b>' + $m(goal.need) + '</b><small>góp mỗi tháng ở năm đầu</small></div><div class="lab-kpi"><span>Hoặc cần lợi suất</span><b>' + (goal.rate == null ? 'Trên 100%' : F.pct(goal.rate, 1)) + '</b><small>mỗi năm' + (goal.rate > 0.15 ? ', rất khó giữ lâu dài' : '') + '</small></div>' +
          '<div class="lab-kpi"><span>Sức mua lúc đó</span><b>' + $m(goal.real) + '</b><small>theo giá hôm nay</small></div></div>' : '') +
        (dd ? '<h3 class="lab-h3">Sau ' + st.fy + ' năm, rút ' + $m(st.fw) + ' mỗi tháng</h3><p class="lab-lead">' + (dd.forever ? 'Số tiền này đủ dùng <b>trên 100 năm</b>, coi như không cạn.' : 'Đủ dùng khoảng <b>' + span(dd.months) + '</b>.') + ' Lúc bắt đầu rút, số tiền đó tương đương ' + $m(spend0) + ' vì giá cả đã tăng. Để rút mãi gần như không cạn, cần khoảng <b>' + $m(spend0 * 12 / 0.04) + '</b> (quy tắc rút 4% mỗi năm).</p><p class="lab-note">Trong giai đoạn rút, trang dùng lợi suất ' + F.trim(st.fr * 0.7, 1) + '%/năm (70% mức trên) vì lúc đó nên giữ tài sản an toàn hơn.</p>' : '') +
        '<h3 class="lab-h3">Nếu lợi suất và số năm khác đi</h3>' + C.heat({ corner: 'Lợi suất', head: yrs.map(function (y) { return { label: y + ' năm', hl: y === st.fy }; }), max: 1, pos: 'var(--lab-c1)',
          rows: (function () { const all = cases.map(function (c) { return yrs.map(function (y) { return K.compound(Object.assign({}, o, { rate: c / 100, years: y })).value; }); }); const mx = Math.log(Math.max.apply(null, all.map(function (a) { return a[4]; }))), mn = Math.log(Math.max(1, Math.min.apply(null, all.map(function (a) { return a[0]; }))));
            return cases.map(function (c, i) { return { label: F.trim(c, 1) + '%/năm', cells: all[i].map(function (v) { return { v: (Math.log(Math.max(1, v)) - mn) / (mx - mn || 1), text: short(v), cls: c === st.fr ? 'sum' : '' }; }) }; }); })() }) +
        '<p class="lab-note">Lợi suất đều đặn mỗi năm chỉ có trên giấy. VN-Index có năm tăng trên 40% và có năm giảm hơn 30%, nên hãy coi đây là mức trung bình dài hạn.</p>';
      const line = function (k) { return r.months.filter(function (x) { return x.m % 3 === 0 || x.m === r.months.length - 1; }).map(function (x) { return [x.m, x[k]]; }); };
      C.lines(q('pc'), { bands: [{ color: 'var(--lab-c1)', op: 0.12, pts: r.months.filter(function (x) { return x.m % 3 === 0; }).map(function (x) { return [x.m, x.invested, x.value]; }) }],
        series: [{ name: 'Tổng tài sản', color: 'var(--lab-c1)', w: 2.5, pts: line('value') }, { name: 'Theo giá hôm nay', color: 'var(--lab-c3)', pts: line('real') }, { name: 'Tiền tự bỏ ra', color: 'var(--text-dim)', dash: '5 4', w: 1.5, pts: line('invested') }],
        hlines: st.ft > 0 ? [{ y: st.ft, label: 'Mục tiêu', color: 'var(--ref)' }] : [], min: 0, padL: 62, yFmt: short, tipFmt: $m,
        xTicks: function (a, b, k) { const step = Math.max(1, Math.ceil(st.fy / k)), o2 = []; for (let i = 0; i <= st.fy; i += step) o2.push({ x: i * 12, label: i ? i + ' năm' : 'Nay' }); return o2; }, tipX: function (m) { return m ? 'Sau ' + span(m) : 'Hôm nay'; }, h: 260, label: 'Lãi kép theo thời gian' });
    }
    return {};
  }

  VST.labTools.push({ id: 'dca', label: 'Tích sản & lãi kép', mount: mount });
})();
