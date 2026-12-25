// Phòng phân tích – công cụ Kiểm trước khi mua (chỉ chứng khoán VN): một mã đang có điểm mua không, điểm bao nhiêu so với cả thị trường, vướng gì
// (thị trường, thanh khoản, độ nóng, chờ hàng về), chiến lược nào đang giữ; hoặc chấm cả danh mục theo dõi / mã đang nắm / toàn thị trường.
// Phép tính ở js/pre-buy.js (VST.preBuy) và js/edge.js; dữ liệu tải bằng VST.edgeData (rổ mã và nến chung với tab Hôm nay của Quant).
(function () {
  'use strict';
  const VST = window.VST;
  const E = VST.edge, P = VST.preBuy, D = VST.daily, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt, X = VST.edgeData;
  const MODES = [{ id: 'one', label: 'Một mã' }, { id: 'watch', label: 'Theo dõi' }, { id: 'held', label: 'Đang nắm' }, { id: 'past', label: 'Đã mua' }, { id: 'all', label: 'Tất cả' }];
  const ICON = { good: ['✓', 'up'], warn: ['!', 'ref'], bad: ['✕', 'down'], info: ['•', 'dim'] };

  function heldSyms() { const J = VST.journalHolds, m = J && J.get && J.get(); return m ? Object.keys(m).filter(function (s) { return VST.universe.info[s]; }) : []; }

  function pastSyms() { const J = VST.journalHolds, l = (J && J.all && J.all()) || [], o = {}; l.forEach(function (t) { if (VST.universe.info[t.sym]) o[t.sym] = 1; }); return Object.keys(o).slice(0, 60); }

  const SESS = 61;
  let loaded = false; // đã tải rổ ít nhất một lần
  const market = async function (extra, say) { const m = await X.market(extra, say); loaded = true; return m; }; // cả rổ đã chấm điểm, giữ 5 phút, dùng lại khi đổi mã

  function mount(pane, env) {
    const G = function (k, d) { return env.store.get('check.' + k, d); }, W = function (k, v) { env.store.set('check.' + k, v); };
    const stock = function (s) { return !!VST.universe.info[s]; };
    const q0 = env.querySymbol(), st = { sym: q0 && stock(q0) ? q0 : G('sym', 'HPG'), mode: q0 && stock(q0) ? 'one' : G('mode', 'one'), sort: G('sort', 'score'), token: 0 };
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Kiểm trước khi mua</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Kiểm</button></form>' +
      '<div class="form-field"><span>Chấm</span><div data-r="mode"></div></div>' +
      '<div class="form-field"><span>Đang có điểm mua</span><div class="lab-chips" data-r="buys"><span class="dim">Đang tải…</span></div></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li><b>Điểm 0–100</b> so mã với mọi mã giao dịch từ 5 tỷ đồng mỗi phiên trong cùng ngày: 80 là hơn 80% số mã. Bốn phần: Sát đỉnh, Êm, Chưa nóng, Đà tăng.</li>' +
        '<li>Điểm và điểm mua giống tab Hôm nay của Quant, đã đo trên giá thật của 869 mã từ 2014.</li><li><b>Hơn mức chung</b> là so với trung bình mọi mã cùng ngày. Khi cả thị trường giảm, mã hơn mức chung vẫn có thể lỗ.</li>' +
        '<li>Một vòng mua bán tốn khoảng 0,6%, nên giữ 3 đến 5 phiên thường chưa bù đủ phí. Từ 2022 lãi thật trung bình của điểm mua vẫn quanh hoặc dưới hòa vốn.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); }, out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) {
      if (!stock(s)) { env.notice('Công cụ này chỉ chấm cổ phiếu Việt Nam.'); return; }
      open(s);
    });
    const paint = env.seg(q('mode'), MODES, st.mode, function (v) { st.mode = v; W('mode', v); run(); });
    pane.addEventListener('click', function (e) {
      const b = e.target.closest('[data-s]'); if (b) { open(b.dataset.s); return; }
      const g = e.target.closest('[data-go]'); if (g) { env.useSymbol(st.sym, 'check'); env.open(g.dataset.go); return; }
      const h = e.target.closest('[data-sort]'); if (h) { st.sort = h.dataset.sort; W('sort', st.sort); run(); }
    });
    pane.addEventListener('keydown', function (e) { const b = e.key === 'Enter' && e.target.closest('tr[data-s]'); if (b) open(b.dataset.s); });
    if (VST.journalHolds && VST.journalHolds.onChange) VST.journalHolds.onChange(function () { if ((st.mode === 'held' || st.mode === 'past') && loaded) run(); });
    heldSyms(); // nạp trước sổ lệnh
    run();

    function open(s) { st.sym = s; st.mode = 'one'; W('sym', s); W('mode', 'one'); paint('one'); env.notice(''); run(); out.scrollTop = 0; }

    async function run() {
      const token = ++st.token, list = st.mode === 'one' ? [st.sym] : st.mode === 'watch' ? (VST.watchStore ? VST.watchStore.list().filter(stock) : []) : st.mode === 'held' ? heldSyms() : st.mode === 'past' ? pastSyms() : [];
      const say = function (t) { if (token !== st.token) return; const el = out.querySelector('.is-loading'); if (el) el.textContent = t; else out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">' + esc(t) + '</p></div>'; };
      if (!loaded) say('Đang tải…');
      env.status('Đang tải…', 'loading');
      try {
        const CE = VST.corpEvents, evs = CE ? Promise.race([Promise.all([CE.load(), VST.earnings && VST.earnings.load()]), new Promise(function (ok) { setTimeout(ok, 3500); })]) : null; // sự kiện tải song song, chậm quá thì bỏ qua
        const m = await market(list, say); await evs;
        if (token !== st.token) return;
        env.status('Đã chấm ' + m.pn.at.get(m.pn.days[m.pn.days.length - 1]).size + ' mã', 'ok');
        buys(m);
        if (st.mode === 'one') one(m, token); else if (st.mode === 'past') past(m); else table(m, list);
      } catch (e) {
        if (token !== st.token) return;
        env.status('Lỗi tải dữ liệu', 'error');
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-error">' + esc(e && e.name === 'Error' && e.message ? e.message : env.errorText(e)) + '</p></div>';
      }
    }

    function buys(m) {
      const l = E.picks(m.pn, m.data, { max: 12, rank: VST.earnings ? VST.earnings.rank : null }).buy;
      q('buys').innerHTML = l.length ? l.map(function (r) { return '<button type="button" class="lab-pill' + (r.symbol === st.sym && st.mode === 'one' ? ' active' : '') + '" data-s="' + r.symbol + '" title="' + esc(E.KINDS[r.kind].label) + ', điểm ' + r.score + (E.later(r) ? '. Nên để sau: ' + esc(E.prioWhy(r)) : '') + '">' + r.symbol + (E.later(r) ? ' <small class="dim">để sau</small>' : E.trial(r) ? ' <small class="dim">đang thử</small>' : '') + '</button>'; }).join('') : '<span class="dim">Phiên này chưa có mã nào.</span>';
    }

    function one(m, token) {
      const s = st.sym, b = m.bars[s], ms = D.marketState(m.index), mt = b && D.metricsAt(b, b.length - 1, X.exchangeOf(s));
      const r = P.build({ sym: s, sector: X.sectorOf(s), pn: m.pn, data: m.data, index: m.index, nearCeil: !!mt && mt.nearCeil, below100: ms && ms.above100 != null ? !ms.above100 : null, note: VST.exchanges ? VST.exchanges.note(s, new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)) : '', events: VST.corpEvents ? { list: VST.corpEvents.of(s), day: VST.corpEvents.today() } : null, earn: VST.earnings ? VST.earnings.info(s) : null });
      const head = '<div class="panel lab-card lab-ck-head"><div class="lab-title"><h2>' + esc(s) + '</h2><span>' + esc(X.sectorOf(s)) + (b ? ' · phiên ' + S.fmtDay(S.dayOf(b[b.length - 1].time)) + (m.live ? ', khối lượng quy ra cả phiên' : '') : '') + '</span></div>';
      if (!r.row) { out.innerHTML = head + '<p class="lab-lead"><b>' + esc(r.head.title) + '.</b> ' + esc(b ? r.head.text : 'Không có dữ liệu giá của mã này.') + '</p></div>'; return; }
      const f = r.row, T = VST.strategyFacts;
      const hs = heldState(s, f, r.thin, b);
      out.innerHTML = head + '<p class="lab-ck-verdict ' + r.head.cls + '">' + esc(r.head.title) + '</p><p class="lab-lead">' + esc(r.head.text) + '</p>' +
        (hs ? '<p class="lab-lead">Đang nắm, lãi lỗ so với giá vốn <b class="' + F.cls(hs.pnl) + '">' + F.signed(hs.pnl, 1) + '</b>. ' + (hs.sell ? '<b class="down">Chạm luật bán:</b> ' + esc(hs.why) + '. Phiên tới: ' + esc(E.openSellText) : hs.near ? '<b class="ref">Sắp chạm luật bán:</b> ' + esc(hs.near) + '. Bán khi điểm dưới 70 hoặc lỗ hơn 7%. ' + esc(E.nearSellText) : '<b class="up">Còn giữ được</b> theo luật bán khi điểm dưới 70 hoặc lỗ hơn 7%.') + (!hs.sell && E.isBuy(f.kind) ? ' ' + esc(E.addMore(hs.pnl).text) : '') + '</p>' : '') +
          '<div class="lab-kpis lab-ck-kpis"><div class="lab-kpi lab-ck-score"><span>Điểm so với cả thị trường</span><b>' + f.score + '</b><small>' + (f.prev != null ? 'phiên trước ' + f.prev : 'trên thang 100') + '</small></div>' +
          E.PARTS.map(function (p) { const v = f.parts[p.id]; return '<div class="lab-kpi" title="' + esc(p.desc) + '"><span>' + esc(p.label) + '</span><b>' + v + '</b><div class="lab-hb-t"><i style="width:' + v + '%;background:' + (v >= 70 ? 'var(--up)' : v >= 40 ? 'var(--ref)' : 'var(--down)') + '"></i></div></div>'; }).join('') + '</div>' +
          '<p class="lab-note">' + esc(D.joinReasons(E.reasons(f))) + '.' + (r.why ? ' <b>Vì sao chưa có điểm mua:</b> ' + esc(r.why) : '') + '</p><div class="lab-row lab-ck-act"><button type="button" class="btn btn-sm" data-go="risk">Tính khối lượng, mức cắt lỗ</button><button type="button" class="btn btn-sm" data-go="event">Tiền lệ của mã</button><button type="button" class="btn btn-sm" data-r="chart">Đồ thị</button>' + breakBtn(s, f, b) + '</div></div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Soát trước khi mua</h2></div><ul class="lab-ck-list">' + r.checks.map(function (c) { const i = ICON[c.level]; return '<li><i class="' + i[1] + '" aria-hidden="true">' + i[0] + '</i><div><b>' + esc(c.title) + '</b><p>' + esc(c.text) + '</p></div></li>'; }).join('') + '</ul></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Điểm ' + SESS + ' phiên qua</h2></div><div class="lab-chart" data-r="hist"></div><p class="lab-note">Vạch 80: từ mức này mới xét điểm mua. Chấm tròn là phiên có điểm mua.</p>' +
          '<div class="lab-head" style="margin-top:12px"><h2>Chiến lược đang nói gì</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Chiến lược</th><th class="txt">Trạng thái</th><th>So mức chung từ 2022</th></tr></thead><tbody>' + r.strategies.map(function (x) {
            const t = T.get(x.id);
            return '<tr' + (x.on ? ' class="hl"' : '') + '><td title="' + esc(T.text(x.id)) + '">' + esc(x.name) + '<br><small class="' + t.cls + '">' + esc(t.label) + '</small></td><td class="txt">' + (x.on ? (x.ago === 0 ? '<b class="up">Vừa báo mua</b>' : '<b class="up">Đang giữ</b><br><small class="dim">báo mua ' + x.ago + ' phiên trước</small>') : '<span class="dim">Không giữ</span>') + '</td><td class="' + F.cls(t.b.ex) + '">' + F.signed(t.b.ex / 100, 1) + ' mỗi lệnh</td></tr>'; }).join('') + '</tbody></table></div></div></div>' +
        (E.holdRows(f.kind).length ? holdCard(f.kind) : '') + '<div class="panel lab-card" data-r="own" hidden></div>' +
        (r.peers.length ? '<div class="panel lab-card"><div class="lab-head"><h2>Cùng nhóm ' + esc(f.sector || X.sectorOf(s)) + '</h2></div>' + rowsHtml(r.peers.slice(0, 6).concat(f).sort(function (a, c) { return c.score - a.score; }), m, s) + '</div>' : '');
      const bk = q('brk'); if (bk) bk.addEventListener('click', function () { setBreak(bk, s); });
      const go = q('chart'); if (go) go.addEventListener('click', function () { VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(s)); });
      const h = r.history, days = m.pn.days, dm = function (i) { return days[i] == null ? '' : S.fmtDay(days[i]).slice(0, 5); };
      const draw = function () { C.lines(q('hist'), { series: [{ name: 'Điểm', color: 'var(--lab-c1)', w: 2, pts: h.map(function (x) { return [x[0], x[1]]; }) }, { name: 'Có điểm mua', color: 'var(--up)', w: 0.01, dots: true, noTip: true, pts: h.filter(function (x) { return E.isBuy(x[2]); }).map(function (x) { return [x[0], x[1]]; }) }], hlines: [{ y: E.RULE.top, label: '80', color: 'var(--ref)' }], label: 'Điểm từng phiên', min: 0, max: 100, h: 190,
        xTicks: function (a, c, n) { const t = [], k = Math.max(5, Math.ceil((c - a) / Math.max(2, n))); for (let i = c; i >= a; i -= k) t.unshift({ x: i, label: dm(i) }); return t; }, xFmt: dm, yFmt: function (v) { return String(Math.round(v)); }, tipX: function (i) { const k = h.find(function (x) { return x[0] === i; }); return (days[i] == null ? '' : S.fmtDay(days[i])) + (k && k[2] ? ' · ' + E.KINDS[k[2]].label : ''); } }); };
      if (h.length > 1) {
        draw();
        // Chấm của điểm mua Rẻ, lãi tăng tốc ở các phiên trước cần P/E cuối tháng lúc đó: có rồi thì vẽ thêm.
        const ro = h.map(function (x) { return m.pn.at.get(days[x[0]]).get(s); });
        if (VST.peRank && VST.peRank.past && VST.earnings) VST.peRank.past(ro[0].time, ro[ro.length - 1].time).then(function () {
          if (token !== st.token) return; let n = 0; h.slice(0, -1).forEach(function (x, i) { const k = E.pastKind(ro[i]); if (k !== x[2]) { x[2] = k; n++; } }); if (n) draw();
        }).catch(function () { /* giữ nguyên */ });
      }
      else q('hist').innerHTML = '<p class="state-msg is-empty">Mã chưa đủ thanh khoản trong ' + SESS + ' phiên qua.</p>';
      own(s, token);
    }

    // "Báo khi vượt đỉnh 20 phiên": chỉ hiện ở mã từ 70 điểm chưa vượt đỉnh (dưới 70 điểm mua vượt đỉnh lỗ nặng khi đo). Ghi vào danh sách cảnh báo giá chung, hết hạn sau 5 phiên.
    const PA_KEY = 'vst.pricealerts.v1';
    function paList() { try { const v = JSON.parse(localStorage.getItem(PA_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
    function breakBtn(s, f, bars) {
      const PA = VST.priceAlerts, v = P.breakLevel(f, bars);
      if (!PA || !v) return '';
      const on = paList().some(function (a) { return a && a.symbol === s && a.op === 'gte' && !a.firedAt && !PA.expired(a) && Math.abs(a.value - v) < 0.005; });
      return '<button type="button" class="btn btn-sm" data-r="brk" data-v="' + v + '"' + (on ? ' disabled' : '') + ' title="Báo ở mọi trang khi giá vượt đỉnh 20 phiên, hết hạn sau 5 phiên. Vượt đỉnh chỉ là điểm mua khi điểm vẫn từ 80, nên nhận báo thì mở lại trang này xem điểm.">' + (on ? 'Đã đặt báo vượt đỉnh' : 'Báo khi vượt đỉnh') + '</button>';
    }
    function setBreak(btn, s) {
      const PA = VST.priceAlerts, l = paList(), now = Date.now();
      if (l.length >= PA.MAX) { btn.textContent = 'Đã đủ ' + PA.MAX + ' cảnh báo, xóa bớt ở tab Cảnh báo'; return; }
      l.unshift({ id: s + '-' + now, symbol: s, op: 'gte', value: +btn.dataset.v, note: 'Vượt đỉnh 20 phiên, đợi sau 14:15 còn giữ trên đỉnh rồi hãy mua', created: now, firedAt: 0, firedPrice: 0, until: PA.untilAfter(5) });
      try { localStorage.setItem(PA_KEY, JSON.stringify(l)); } catch (e) { btn.textContent = 'Không lưu được'; return; }
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* bỏ qua */ }
      btn.disabled = true; btn.textContent = 'Đã đặt báo vượt đỉnh';
    }

    // Lãi thật mỗi lệnh theo số phiên giữ, đo trên cả thị trường.
    function holdCard(kind) {
      const l = E.holdRows(kind), c = function (v) { return '<td class="' + (v > 0.05 ? 'up' : v < -0.05 ? 'down' : '') + '">' + F.signed(v / 100, 1) + '</td>'; };
      return '<div class="panel lab-card"><div class="lab-head"><h2>Mua điểm này thì giữ bao lâu?</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Lãi TB mỗi lệnh sau phí</th>' + l.map(function (r) { return '<th>' + r.n + ' phiên</th>'; }).join('') + '</tr></thead><tbody><tr><td>2014–2021</td>' + l.map(function (r) { return c(r.a); }).join('') + '</tr><tr><td>2022–2026</td>' + l.map(function (r) { return c(r.b); }).join('') + '</tr></tbody></table></div><p class="lab-note">Đo trên mọi mã đủ thanh khoản, mua giá mở cửa phiên sau, đã trừ trượt giá, phí, thuế. Từ 2022 giữ đúng một số phiên rồi bán thì lỗ hoặc hòa, nên bán theo luật ở bảng dưới.</p>' + sellTable(kind) + '</div>';
    }

    // Cách bán sau điểm mua, chạy thử cả danh mục (E.SELL).
    function sellTable(kind) {
      const S = E.SELL, rg = S.range[kind], c = function (v) { return '<td class="' + F.cls(v) + '">' + F.signed(v / 100, 1) + '</td>'; };
      return '<div class="lab-head" style="margin-top:12px"><h2>Bán lúc nào thì tốt?</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Cách bán</th><th>Mỗi năm từ 2014</th><th>Từ 2022</th></tr></thead><tbody>' + S.rows.map(function (r, i) {
        return '<tr' + (i ? '' : ' class="hl"') + '><td>' + esc(r.label) + '</td>' + c(r[kind][0]) + c(r[kind][1]) + '</tr>'; }).join('') +
        '</tbody></table></div><p class="lab-note">Chạy thử danh mục 10 mã mua ở điểm ' + esc(E.KINDS[kind].short) + ', đã trừ phí, thuế, trượt giá, trung bình 8 lần bốc mã ngẫu nhiên. Từ 2022, tùy bốc trúng mã nào, luật bán theo điểm lãi ' + F.num(rg[0], 1) + ' đến ' + F.num(rg[1], 1) + '% mỗi năm, giữ trung bình ' + S.held + ' phiên. Phần lớn lãi đến từ năm 2021, năm 2026 đang lỗ.</p><p class="lab-note">' + esc(E.takeText) + '</p>';
    }
    // Mã đang nắm: có chạm luật bán không → { sell, why, pnl } | null.
    function heldState(s, row, thin, bars) {
      const J = VST.journalHolds, p = J && J.get && J.get() && J.get()[s]; if (!p || !(p.side > 0) || !(p.avgFee > 0) || !bars || !bars.length) return null;
      const pnl = E.holdPnl(p, bars).pnl; return Object.assign(E.sellCheck(row && !thin ? row.score : null, pnl), { pnl: pnl, near: E.sellNear(row && !thin ? row.score : null, pnl) });
    }

    // Hai chiến lược tốt nhất khi đo lại trên chính mã này, từ khi có dữ liệu.
    async function own(s, token) {
      let bars; try { bars = await env.data.load(s, 0); } catch (e) { return; }
      const el = q('own'); if (token !== st.token || !el) return;
      const rows = ['retest', 'calmHigh'].map(function (id) { return [VST.backtest.STRATEGIES[id].name, P.ownHistory(id, bars)]; }).filter(function (x) { return x[1]; });
      if (!rows.length) return;
      el.innerHTML = '<div class="lab-head"><h2>Trên chính ' + esc(s) + ' từ ' + S.fmtDay(S.dayOf(bars[0].time)).slice(3) + '</h2></div><p class="lab-lead">' + rows.map(function (x) {
        const r = x[1]; return '<b>' + esc(x[0]) + ':</b> ' + (r.n ? r.n + ' lệnh đã đóng, thắng ' + F.pct(r.win, 0) + ', trung bình <b class="' + F.cls(r.avg) + '">' + F.signed(r.avg, 1) + '</b> mỗi lệnh sau phí.' : 'chưa có lệnh nào.'); }).join('<br>') + '</p><p class="lab-note">Một mã chỉ có ít lệnh nên số này dao động mạnh, hãy tin kết quả đo trên cả thị trường hơn.</p>';
      el.hidden = false;
    }

    // Bảng nhiều mã.
    function rowsHtml(rows, m, cur) {
      const COL = [['score', 'Điểm'], ['near', 'Sát đỉnh'], ['calm', 'Êm'], ['cool', 'Chưa nóng'], ['trend', 'Đà tăng']], sortable = !cur;
      return '<div class="table-scroll"><table class="lab-table lab-ck-table"><thead><tr><th>Mã</th><th class="txt">Trạng thái</th>' + COL.map(function (c) { return '<th' + (sortable ? ' data-sort="' + c[0] + '" class="lab-ck-sort' + (st.sort === c[0] ? ' on' : '') + '"' : '') + '>' + c[1] + (sortable && st.sort === c[0] ? ' ↓' : '') + '</th>'; }).join('') + '<th>% phiên</th><th>Dao động ngày</th><th>GTGD TB</th></tr></thead><tbody>' +
        rows.map(function (r) {
          const f = r.f, k = r.kind, buy = E.isBuy(k), cell = function (v) { return '<td class="' + (v >= 80 ? 'up' : v < 20 ? 'down' : '') + '">' + v + '</td>'; };
          return '<tr data-s="' + r.symbol + '" tabindex="0" class="lab-ck-row' + (r.symbol === cur ? ' hl' : '') + '"><td><b>' + r.symbol + '</b></td><td class="txt">' + (r.hold ? (r.hold.sell ? '<b class="down">Chạm luật bán</b> <span class="dim">' + esc(r.hold.why) + '</span>' : r.hold.near ? '<b class="ref">Sắp chạm luật bán</b> <span class="dim">' + esc(r.hold.near) + '</span>' : '<b class="up">Giữ</b> <span class="dim">' + F.signed(r.hold.pnl, 1) + (r.thin ? ', ít giao dịch nên chỉ xét lỗ' : '') + '</span>') : r.thin ? '<span class="dim">Thanh khoản thấp</span>' : E.trial(r) ? '<b class="ref">Đang thử · ' + E.KINDS[k].short + '</b>' : buy ? '<b class="up">Điểm mua · ' + E.KINDS[k].short + '</b>' + (E.later(r) ? ' <span class="dim">để sau</span>' : '') : k === 'base' ? 'Vượt đỉnh, điểm hụt' : k === 'near' ? 'Chờ vượt đỉnh <span class="dim">còn ' + F.pct(-f.brk20, 1) + '</span>' : k === 'chase' ? '<span class="down">Đừng đuổi</span>' : k === 'avoid' ? '<span class="down">Nên tránh</span>' : '<span class="dim" title="' + esc(P.whyNot(r)) + '">Chưa có</span>' + (st.mode === 'watch' && !cur ? '<br><small class="dim lab-ck-why">' + esc(P.whyShort(r)) + '</small>' : '')) + '</td>' +
            '<td><b>' + r.score + '</b></td>' + E.PARTS.map(function (p) { return cell(r.parts[p.id]); }).join('') + '<td class="' + F.cls(f.r1) + '">' + F.signed(f.r1, 1) + '</td><td>' + F.pct(f.atr, 1) + '</td><td>' + F.num(f.avgValue / 1e9, f.avgValue < 1e10 ? 1 : 0) + ' tỷ</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    // Đã mua: các lệnh trong Nhật ký, lúc mua được mấy điểm, lãi thật, và nếu bán theo luật điểm.
    function past(m) {
      const J = VST.journalHolds, src = J && J.all ? J.all() : null, l = (src || []).filter(function (t) { return stock(t.sym); }).map(function (t) { return t.pos && m.bars[t.sym] ? Object.assign({}, t, { pct: E.holdPnl(t.pos, m.bars[t.sym]) && E.holdPnl(t.pos, m.bars[t.sym]).pnl }) : t; });
      const head = '<div class="panel lab-card"><div class="lab-title"><h2>Lệnh đã mua</h2><span>' + l.length + ' lệnh trong Nhật ký</span></div>';
      if (!l.length) { out.innerHTML = head + '<p class="state-msg is-empty">Nhật ký lệnh chưa có lệnh mua cổ phiếu nào. Ghi lệnh ở Danh mục giả lập, thẻ Nhật ký lệnh, rồi quay lại đây xem.</p></div>'; return; }
      const rows = P.pastTrades(l, m.data, X.sectorOf), s = P.pastSum(rows), few = !s.all || s.all.n < 20;
      const g = function (x, name) { return x ? '<tr><td>' + name + '</td><td>' + x.n + '</td><td class="' + F.cls(x.avg) + '">' + F.signed(x.avg, 1) + '</td><td class="' + F.cls(x.rule) + '">' + F.signed(x.rule, 1) + '</td><td>' + F.pct(x.win, 0) + '</td></tr>' : ''; };
      out.innerHTML = head + (s.all ? '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Lúc mua</th><th>Lệnh</th><th>Lãi của bạn</th><th>Bán theo luật</th><th>Có lãi</th></tr></thead><tbody>' + g(s.hi, 'Từ 80 điểm') + g(s.lo, 'Dưới 80 điểm') + g(s.chase, 'Dưới 80 điểm, mua lúc vượt đỉnh') + g(s.all, 'Tất cả') + '</tbody></table></div>' : '') +
        '<p class="lab-note">' + (few ? 'Mới có ' + (s.all ? s.all.n : 0) + ' lệnh chấm được, dưới 20 lệnh thì chưa nói lên điều gì chắc. ' : '') + 'Lãi là trung bình mỗi lệnh sau phí. Điểm lúc mua là điểm chốt phiên trước ngày mua. Bán theo luật là bán khi điểm dưới 70 hoặc lỗ hơn 7%, chưa chạm thì tính tới giá mới nhất. Chỉ chấm được lệnh trong khoảng 7 tháng gần đây.</p></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Từng lệnh</h2></div><div class="table-scroll"><table class="lab-table lab-ck-table"><thead><tr><th>Mã</th><th>Điểm lúc mua</th><th>Lãi của bạn</th><th>Bán theo luật</th><th>Ngày mua</th><th class="txt">Mua lúc vượt đỉnh</th></tr></thead><tbody>' + rows.map(function (r) {
          return '<tr data-s="' + esc(r.sym) + '" tabindex="0" class="lab-ck-row"><td><b>' + esc(r.sym) + '</b></td><td>' + (r.score == null ? '<span class="dim" title="Lệnh quá cũ, hoặc mã ít giao dịch lúc đó">chưa chấm được</span>' : '<b class="' + (r.score >= 80 ? 'up' : r.score < 50 ? 'down' : '') + '">' + r.score + '</b>') + '</td><td class="' + F.cls(r.pct) + '">' + (r.pct == null ? '-' : F.signed(r.pct, 1)) + (r.close ? '' : ' <small class="dim">đang nắm</small>') + '</td><td' + (r.rule ? ' class="' + F.cls(r.rule.ret) + '">' + F.signed(r.rule.ret, 1) + ' <small class="dim">' + (r.rule.done ? r.rule.days + ' phiên' : 'chưa chạm') + '</small>' : '>-') + '</td><td>' + r.open.slice(8, 10) + '/' + r.open.slice(5, 7) + '/' + r.open.slice(0, 4) + '</td><td class="txt">' + (r.brk ? 'có' : '<span class="dim">không</span>') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
    }
    function table(m, list) {
      let rows, miss = [];
      if (st.mode === 'all') { rows = []; E.latest(m.pn, m.data).forEach(function (r) { rows.push(r); }); }
      else rows = list.map(function (s) { const g = P.rowOf(m.pn, m.data, s, X.sectorOf(s)); if (!g.row) miss.push(s); return g.row && Object.assign({}, g.row, { thin: g.thin, hold: st.mode === 'held' ? heldState(s, g.row, g.thin, m.bars[s]) : null }); }).filter(Boolean);
      const stage = function (r) { return r.thin ? 3 : E.isBuy(r.kind) ? (E.later(r) || E.trial(r) ? 1 : 0) : r.kind === 'near' ? 2 : 3; }; // Theo dõi: mã có điểm mua lên đầu, rồi mã chờ vượt đỉnh
      const alarm = function (r) { return !r.hold ? 0 : r.hold.sell ? 2 : r.hold.near ? 1 : 0; }; // Đang nắm: chạm luật bán, rồi sắp chạm, rồi mã còn giữ
      const key = st.sort, val = function (r) { return key === 'score' ? r.score : r.parts[key]; };
      rows.sort(function (a, b) { return (st.mode === 'held' ? alarm(b) - alarm(a) : st.mode === 'watch' && key === 'score' ? stage(a) - stage(b) : 0) || val(b) - val(a) || b.score - a.score; });
      const name = st.mode === 'watch' ? 'Danh mục theo dõi' : st.mode === 'held' ? 'Mã đang nắm' : 'Cả thị trường', n = function (fn) { return rows.filter(fn).length; };
      const low = rows.filter(function (r) { return r.score < 20; }).map(function (r) { return r.symbol; });
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + name + '</h2><span>' + rows.length + ' mã</span></div>' + (rows.length ? '<p class="lab-lead">' + (st.mode === 'held' ? '<b class="' + (n(function (r) { return r.hold && r.hold.sell; }) ? 'down' : 'up') + '">' + n(function (r) { return r.hold && r.hold.sell; }) + ' mã chạm luật bán</b> (điểm dưới 70 hoặc lỗ hơn 7% so với giá vốn), ' + n(function (r) { return alarm(r) === 1; }) + ' mã sắp chạm. ' : '') + n(function (r) { return E.isBuy(r.kind); }) + ' mã có điểm mua, ' + n(function (r) { return r.score >= 80; }) + ' mã điểm từ 80, ' + low.length + ' mã điểm dưới 20' +
          (st.mode !== 'all' && low.length ? ' (' + low.slice(0, 8).join(', ') + '). Khi đo từ 2014, nhóm dưới 20 kém mức chung khoảng 1% sau 10 phiên' : '') + '. Bấm mã để xem chi tiết, bấm tên cột để xếp lại.</p>' + rowsHtml(rows, m, null) + (miss.length ? '<p class="lab-note">Chưa chấm được: ' + miss.join(', ') + ' (thiếu dữ liệu giá).</p>' : '')
        : '<p class="state-msg is-empty">' + (st.mode === 'held' ? 'Nhật ký lệnh chưa có mã nào đang nắm.' : 'Danh mục theo dõi đang trống.') + '</p>') + '</div>';
    }
    return {};
  }

  VST.labTools.unshift({ id: 'check', label: 'Kiểm trước khi mua', markets: ['vn'], mount: mount });
})();
