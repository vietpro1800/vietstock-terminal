// Tab "Hôm nay" của Quant VN: một bảng duy nhất, top mã đang báo điểm mua. Mỗi lần mở trang / F5 (và 5 phút/lần trong giờ
// giao dịch khi tab đang hiện) tải nến ngày mới nhất của rổ mã thanh khoản, quy KL phiên đang chạy ra ước tính cả phiên rồi
// chấm điểm bằng VST.edge (js/edge.js: điểm và điểm mua đã đo trên giá thật từ 2014). Không có vùng mua, cắt lỗ, mục tiêu.
// Chỉ chạy sau khi xác nhận đã đăng nhập.
// Từ 18/12/2026 bộ máy này chạy trong tab "Hôm nay" của trang Quant (quant.html; daily.html cũ chỉ còn chuyển hướng).
// Ở đó (IN_QUANT) không gắn thanh tài khoản, trạng thái ghi vào #dly-status của tab, chỉ lọc khi tab Hôm nay đang mở:
// lần đầu mở tab, mỗi lần quay lại tab sau hơn 5 phút, và 5 phút/lần trong giờ giao dịch khi tab đang hiện.
VST.auth.guard().then(function (ctx) {
  const dcfg = VST.config.daily;
  const D = VST.daily;
  const E = VST.edge;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const HIST_KEY = 'vst.daily.hist.v2'; // v1 = danh sách theo luật cũ (nổ khối lượng), không trộn vào thành tích luật mới
  const sectorOf = VST.edgeData.sectorOf, exchangeOf = VST.edgeData.exchangeOf;
  const state = { busy: false, pending: false, lastRun: 0 };
  const IN_QUANT = /quant$/.test(document.documentElement.dataset.page || '');
  const pane = IN_QUANT ? document.querySelector('[data-pane="daily"]') : null;
  // Trang đang hiện và (trong Quant) tab Hôm nay đang mở.
  const shown = () => !document.hidden && (!pane || !pane.hidden);

  if (!IN_QUANT) {
    VST.auth.mountUserBar($('user-bar'), ctx.profile, 'daily');
    $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });
  }
  $('dly-refresh').addEventListener('click', () => { if (state.busy) state.pending = true; else refresh(); });
  // Thêm mã đang báo Điểm mua (thứ tự điểm) lên đầu danh mục theo dõi chung (js/watch-store.js); không có thì thêm cả mã Theo dõi.
  if ($('dly-watch')) $('dly-watch').addEventListener('click', function () {
    const WS = VST.watchStore, picks = state.picks || [];
    if (!WS || !picks.length) return;
    const buy = picks.filter((p) => p.tier === 'buy').map((p) => p.symbol);
    const syms = buy.length ? buy : picks.map((p) => p.symbol);
    const r = WS.addFront(WS.list(), syms);
    WS.save(r.list);
    try { window.dispatchEvent(new CustomEvent('vst:watch')); } catch (e) { /* bỏ qua */ }
    const had = syms.length - r.added.length - r.full;
    const parts = [];
    if (r.added.length) parts.push('Đã thêm ' + r.added.length + ' mã vào Danh mục theo dõi: ' + r.added.join(', ') + '.');
    if (had) parts.push(r.added.length ? had + ' mã đã có sẵn.' : 'Các mã này đã có trong Danh mục theo dõi.');
    if (r.full) parts.push(r.full + ' mã chưa thêm được vì danh mục đã đủ ' + WS.MAX + ' mã.');
    $('dly-note').innerHTML = esc(parts.join(' ')) + (r.added.length ? ' <button type="button" class="wl-undo" data-undo="' + esc(r.added.join(',')) + '">Hoàn tác</button>' : '');
    if (state.picks) renderRows(state.picks);
  });
  // Hoàn tác: bỏ đúng các mã vừa thêm.
  $('dly-note').addEventListener('click', function (e) {
    const b = e.target.closest('[data-undo]'), WS = VST.watchStore;
    if (!b || !WS) return;
    const drop = b.dataset.undo.split(',');
    WS.save(WS.list().filter((s) => drop.indexOf(s) < 0));
    $('dly-note').textContent = 'Đã bỏ ' + drop.length + ' mã vừa thêm khỏi Danh mục theo dõi.';
    if (state.picks) renderRows(state.picks);
  });
  if (VST.journalHolds) VST.journalHolds.onChange(function () { if (state.picks) renderRows(state.picks); });
  // ★ mã đã có trong Danh mục theo dõi, ● mã đang nắm theo Nhật ký lệnh (rê chuột xem giá vốn).
  // Mã "Điểm mua" có trong bao nhiêu danh sách Điểm mua liền trước (VST.tomorrow.streak, HIST_KEY); curT = phiên đang xem.
  let curT = 0, histCache = null;
  function histStreak(sym) {
    const T = VST.tomorrow;
    if (!T || !T.streak || !curT) return 0;
    if (!histCache || histCache.t !== curT) { let h = []; try { h = JSON.parse(localStorage.getItem(HIST_KEY) || '[]') || []; } catch (e) { h = []; } histCache = { t: curT, h: h }; }
    return T.streak(histCache.h, curT, sym);
  }
  function mineTag(sym, buy) {
    const k = buy ? histStreak(sym) : 0;
    const st = k >= 1 ? ' <span class="dly-tag tmr-streak" title="Cũng có trong ' + k + ' danh sách liền trước (tính các phiên có mở trang này trên máy)">' + (k + 1) + ' phiên liền</span>' : '';
    const WS = VST.watchStore, JH = VST.journalHolds;
    const w = WS && WS.list().indexOf(sym) >= 0, hb = JH && JH.get() && JH.badge(sym, null);
    return (w ? ' <i class="tmr-star" title="Đã có trong Danh mục theo dõi">★</i>' : '') +
      (hb ? ' <i class="wl-held ' + (hb.up ? 'up' : 'down') + '" title="' + esc(hb.tip) + '">●</i>' : '') + st;
  }
  $('dly-picks').addEventListener('click', openSymbol);
  if (VST.journalHolds && VST.journalHolds.onChange) VST.journalHolds.onChange(() => renderSell());
  ['dly-answer', 'dly-chase', 'dly-open', 'dly-sell', 'dly-led'].forEach((id) => { if ($(id)) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-sym]'); if (b) VST.nav.open('overview.html?symbol=' + encodeURIComponent(b.dataset.sym)); }); });
  $('dly-picks').addEventListener('keydown', (e) => { if (e.key === 'Enter') openSymbol(e); });

  if (shown()) refresh();
  if (IN_QUANT) {
    // Mở tab Hôm nay: lần đầu thì lọc, quay lại sau hơn 5 phút thì lọc lại (giá đã khác).
    document.addEventListener('vst:quant-tab', (e) => {
      if (!e.detail || e.detail.tab !== 'daily' || state.busy) return;
      if (!state.lastRun || Date.now() - state.lastRun > dcfg.refreshMs) refresh();
    });
  }
  // Trong giờ giao dịch tự lọc lại định kỳ khi trang (tab) đang hiện.
  setInterval(() => {
    if (shown() && liveNow() && !state.busy) refresh();
  }, dcfg.refreshMs);
  document.addEventListener('visibilitychange', () => {
    if (!shown() || state.busy) return;
    if (!state.lastRun || (liveNow() && Date.now() - state.lastRun > dcfg.refreshMs)) refresh();
  });

  async function refresh() {
    if (state.busy) return;
    state.busy = true;
    $('dly-refresh').disabled = true;
    $('notice').hidden = true;
    setStatus('loading', 'Đang lọc…');
    try {
      const earn = VST.earnings ? VST.earnings.ready(15000) : null; // tải song song với giá
      const got = await VST.edgeData.load({ onProgress: progress, extra: Object.keys((VST.journalHolds && VST.journalHolds.get()) || {}).filter((s) => VST.universe.info[s]) });
      const now = got.now, loaded = got.bars, indexBars = got.index, syms = Object.keys(loaded);
      progress('Đang chấm điểm…', 1);
      const bars = {};
      let live = false;
      syms.forEach((s) => {
        const p = D.projectToday(loaded[s], now, dcfg.minSessionFrac);
        bars[s] = p.bars;
        if (p.live) live = true;
      });
      const data = { symbols: syms, bars: bars }, H = dcfg.checkHold;
      await new Promise((r) => setTimeout(r, 20));
      const pn = E.panel(data, sectorOf, { sessions: dcfg.checkSessions + H + 1 });
      if (!pn.days.length) throw new Error('Không tải đủ dữ liệu giá. Thử lại sau ít phút.');
      if (earn) await Promise.race([earn, new Promise((ok) => setTimeout(ok, 2500))]);
      const pk = E.picks(pn, data, { rank: VST.earnings ? VST.earnings.rank : null, max: dcfg.maxPicks, maxWatch: dcfg.maxWatch, maxChase: dcfg.maxChase,
        ceil: (r, b) => { const m = D.metricsAt(b, r.i, exchangeOf(r.symbol)); return !!m && m.nearCeil; } });
      const row = (r, tier) => { const b = bars[r.symbol]; return { symbol: r.symbol, sector: r.sector, price: b[r.i].close, change: b[r.i].close / b[r.i - 1].close - 1,
        volRatio: r.f.vr1, agree: VST.strategyFacts && VST.strategyFacts.agree ? VST.strategyFacts.agree(b) : [], score: r.score, prio: r.prio, prioParts: r.prioParts, parts: r.parts, kind: r.kind, near: r.kind === 'near' ? E.nearText(r) : '', story: tier === 'buy' && r.kind !== 'cheap' ? E.story(pn, data, r.symbol) : null, stuck: !!r.stuck, reasons: E.reasons(r), tier: tier }; };
      const res = { t: pk.t, buy: pk.buyTotal, watch: pk.watchTotal, scanned: pk.scanned, chase: pk.chase.map((r) => row(r, 'chase')), chaseTotal: pk.chaseTotal,
        picks: pk.buy.map((r) => row(r, 'buy')).concat(pk.watch.map((r) => row(r, 'watch'))) };
      state.lastRun = Date.now();
      const ms = D.marketState(indexBars && live ? indexBars.slice(0, -1) : indexBars);
      res.more = VST.pickLine ? VST.pickLine.watch(E.latest(pn, data), res.picks.filter((p) => p.tier === 'buy').map((p) => p.symbol)) : [];
      render(res, live);
      renderMarket(ms);
      renderFollow(res, loaded);
      renderOpen(live ? E.openCheck(pn, data) : null);
      state.sellCtx = { pn: pn, data: data, live: live }; renderSell();
      const old = () => { renderLedger(pn, data); renderCheck(E.recent(pn, data, H, (r) => E.isBuy(r.kind) ? (E.trial(r) ? [r.kind] : [r.kind, 'buy']) : r.kind ? [r.kind] : [])); };
      // Điểm mua Rẻ, lãi tăng tốc ở các phiên trước cần P/E cuối tháng lúc đó: tải xong mới vẽ sổ, mất mạng thì sổ chỉ có hai điểm mua theo giá.
      const at = (k) => { let t = 0; pn.at.get(pn.days[k]).forEach((r) => { t = Math.max(t, r.time); }); return t; };
      if (VST.peRank && VST.peRank.past && VST.earnings) VST.peRank.past(at(0), at(pn.days.length - 1)).catch(() => 0).then(() => { if (E.markCheap(pn) && live) renderOpen(E.openCheck(pn, data)); old(); });
      else old();
      if (VST.corpEvents) VST.corpEvents.load().then(() => { if (state.picks) renderRows(state.picks); renderSell(); });
      setStatus('ok', 'Đã lọc lúc ' + clock(new Date()));
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
      // Lần lọc đầu lỗi: bỏ dòng "Đang lọc…" (bảng và ghi chú), báo lỗi ngay trong bảng. Đã có kết quả cũ thì giữ.
      const body = $('dly-picks');
      if (body && body.querySelector('.is-loading')) {
        const m = messageOf(e);
        body.innerHTML = '<tr><td colspan="6" class="state-msg is-error">' + esc(m + (/thử lại/i.test(m) ? '' : ' Bấm Lọc lại để thử lại.')) + '</td></tr>';
        if ($('dly-note')) $('dly-note').textContent = 'Chưa lọc được.';
      }
    } finally {
      state.busy = false;
      $('dly-refresh').disabled = false;
      progress(null);
      if (state.pending) { state.pending = false; refresh(); }
    }
  }

  function render(res, live) {
    const buyN = res.picks.filter((p) => p.tier === 'buy').length;
    $('dly-note').textContent = 'Lọc lúc ' + clock(new Date()) + ' trên ' + res.scanned + ' mã đủ thanh khoản' +
      (res.t ? ', phiên ' + fmtDay(res.t) : '') + '. ' +
      (live ? 'Phiên đang diễn ra: khối lượng đã quy ra ước tính cả phiên. ' : 'Theo giá đóng cửa phiên gần nhất. ') +
      (res.buy ? res.buy + ' mã đạt điểm mua' + ((n) => (n ? ' (' + n + ' mã thuộc điểm mua đang thử)' : ''))(res.picks.filter((p) => p.tier === 'buy' && E.trial(p)).length) + (res.buy > buyN ? ', hiện ' + buyN + ' mã điểm cao nhất.' : '.')
        : 'Chưa mã nào đạt đủ điều kiện điểm mua.') +
      (res.watch ? ' ' + res.watch + ' mã theo dõi, hiện ' + (res.picks.length - buyN) + ' mã ở cuối bảng.' : '');
    const an = $('dly-answer');
    if (an && VST.pickLine) { VST.pickLine.save(res.t, res.picks.filter((p) => p.tier === 'buy')); an.innerHTML = VST.pickLine.html(res.picks.filter((p) => p.tier === 'buy'), 'Chưa có mã nào báo điểm mua.', res.more); an.hidden = false; }
    state.picks = res.picks;
    renderChase(res);
    if ($('dly-watch')) $('dly-watch').disabled = !res.picks.length;
    if (!res.picks.length) {
      $('dly-picks').innerHTML = '<tr><td colspan="6" class="state-msg is-empty">Chưa có mã nào báo điểm mua. Bấm Lọc lại sau ít phút.</td></tr>';
      return;
    }
    curT = res.t || 0;
    renderRows(res.picks);
  }

  // Mã đang nổ khối lượng vượt đỉnh nhưng thuộc nhóm hay thất bại: một dòng nhắc, không nằm trong bảng.
  function renderChase(res) {
    const el = $('dly-chase');
    if (!el) return;
    el.hidden = !res.chase.length;
    if (!res.chase.length) return;
    const x = E.FACTS.chase;
    el.innerHTML = '<b class="down">Đừng đuổi:</b> ' + res.chase.map((p) => '<button type="button" class="dly-sym" data-sym="' + esc(p.symbol) + '" title="KL gấp ' + num(p.volRatio, 1) + ' lần TB 20 phiên, điểm ' + p.score + '">' + esc(p.symbol) + '</button> ' + pct(p.change)).join(', ') +
      (res.chaseTotal > res.chase.length ? ' và ' + (res.chaseTotal - res.chase.length) + ' mã khác' : '') +
      '. <span class="dim">Nổ khối lượng vượt đỉnh nhưng trước đó biến động mạnh hoặc còn xa đỉnh 1 năm. Từ 2022 nhóm này kém mức chung ' + num(Math.abs(x.b[1]), 1) + '% sau 10 phiên.</span>';
  }

  // Giờ mã lần đầu lọt danh sách trong phiên (và lần đầu báo Điểm mua), theo các lần lọc trên máy này: 'vst.daily.seen.v1' =
  // { day, any: { mã: ms }, buy: { mã: ms } }. Chỉ ghi khi đang trong giờ giao dịch của chính phiên đó, nên mở trang sau giờ thì không có giờ.
  const SEEN_KEY = 'vst.daily.seen.v1';
  function markSeen(picks) {
    const now = Date.now(), vn = new Date(now + 7 * 3600000), day = vn.toISOString().slice(0, 10), mins = vn.getUTCHours() * 60 + vn.getUTCMinutes();
    let o = null; try { o = JSON.parse(localStorage.getItem(SEEN_KEY)); } catch (e) { o = null; }
    if (!o || o.day !== day) o = { day: day, any: {}, buy: {}, px: {} };
    o.px = o.px || {};
    const resDay = curT ? new Date((curT + 7 * 3600) * 1000).toISOString().slice(0, 10) : '';
    if (resDay === day && mins >= 9 * 60 && mins <= 15 * 60) {
      picks.forEach((p) => { if (!o.any[p.symbol]) o.any[p.symbol] = now; if (p.tier === 'buy' && !o.buy[p.symbol]) { o.buy[p.symbol] = now; if (p.price > 0) o.px[p.symbol] = p.price; } });
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(o)); } catch (e) { /* đầy bộ nhớ */ }
    }
    return resDay === day ? o : null;
  }
  function seenTag(p, o) {
    const t = o && (p.tier === 'buy' ? o.buy[p.symbol] : o.any[p.symbol]);
    if (!t) return '';
    const d = new Date(t + 7 * 3600000), hm = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
    const b = p.tier === 'buy' && o.px && o.px[p.symbol], g = b > 0 && p.price > 0 ? p.price / b - 1 : null;
    const gt = g == null ? '' : ', <span class="' + (g > 0.0005 ? 'up' : g < -0.0005 ? 'down' : 'ref') + '">' + (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%</span>';
    return ' <span class="dim dly-seen" title="Giờ mã lần đầu ' + (p.tier === 'buy' ? 'báo Điểm mua trong phiên và giá đã đi bao nhiêu từ lúc đó' : 'lọt danh sách trong phiên') + ', theo các lần lọc trên máy này">từ ' + hm + gt + '</span>';
  }
  // Điểm mua thuộc nhóm kém khi đo (VST.edge.PRIO): xếp cuối danh sách, có nhãn "Để sau".
  function laterTag(p) {
    if (p.tier !== 'buy' || !E.later(p)) return '';
    const P = E.PRIO, w = E.prioWhy(p), g = (v) => (v > 0 ? '+' : '−') + num(Math.abs(v), 1) + '%';
    return ' <span class="dly-tag" title="' + esc('Vẫn đạt điểm mua nhưng thuộc nhóm kém hơn' + (w.length ? ': ' + w.join(', ') : '') + '. Đo từ 2022: chỉ mua nhóm này thì ' + g(P.lo[1]) + ' mỗi năm, nhóm còn lại ' + g(P.hi[1]) + '.') + '">Để sau</span>';
  }
  // Báo lần đầu sau hơn 20 phiên, hay đã lên hơn 10% từ điểm mua đầu của đợt này (VST.edge.story, STORY).
  function storyTag(p) {
    const k = E.storyKind(p.story), S = E.STORY, g = (v) => (v > 0 ? '+' : '−') + num(Math.abs(v), 1) + '%'; if (!k) return '';
    return k === 'win' ? ' <span class="dly-tag' + (E.later(p) ? '' : ' dly-buy') + '" title="' + esc('Đã lên ' + num(p.story.g * 100, 0) + '% từ điểm mua đầu của đợt này mà vẫn còn báo mua. Đo từ 2022: chỉ mua mã kiểu này lãi ' + num(S.win[1], 1) + '% mỗi năm (' + num(S.win[2], 1) + ' đến ' + num(S.win[3], 1) + ').' + (E.later(p) ? ' Nhưng mã thuộc nhóm để sau: có cả hai thì từ 2022 vẫn lỗ khoảng 3% mỗi năm.' : '')) + '">Đã lên ' + num(p.story.g * 100, 0) + '%</span>'
      : ' <span class="dly-tag" title="' + esc('20 phiên trước chưa báo điểm mua. Đo từ 2022: chỉ mua mã mới báo lần đầu thì ' + g(S.first[1]) + ' mỗi năm (từ ' + g(S.first[2]) + ' đến ' + g(S.first[3]) + '), mọi điểm mua ' + g(S.all[1]) + '. Không cần vội, mã khỏe thường báo lại ở các phiên sau.') + '">Mới báo lần đầu</span>';
  }
  // Bao nhiêu trong 10 chiến lược hợp mã điểm cao cũng báo mua mã này trong 3 phiên (VST.strategyFacts.agree).
  function agreeTag(p) {
    const l = p.agree || [], A = VST.strategyFacts && VST.strategyFacts.AGREE, g = (v) => (v > 0 ? '+' : '−') + num(Math.abs(v), 1) + '%';
    if (!l.length || !A) return '';
    return ' <span class="dly-tag" title="' + esc('Cũng báo mua trong 3 phiên: ' + l.map((id) => VST.backtest.STRATEGIES[id].name).join(', ') + '. Đo từ 2022 ở mã từ 80 điểm: có từ 2 chiến lược cùng báo thì lãi ' + g(A.two[1]) + ' mỗi năm, không chiến lược nào báo thì ' + g(A.none[1]) + '. Nhưng đã bỏ nhóm để sau thì khác biệt này gần như mất, chỉ hơn ở 5/13 năm.') + '">' + l.length + ' chiến lược cùng báo</span>';
  }
  // Sự kiện sắp tới, bị nhắc nhở (js/corp-events.js); tải xong sau danh sách thì vẽ lại.
  const evTag = (p) => (VST.earnings ? VST.earnings.tag(p.symbol, E.later(p)) : '') + (VST.corpEvents ? VST.corpEvents.tags(p.symbol) : '');
  function renderRows(picks) {
    if (!picks || !picks.length) return;
    const seen = markSeen(picks);
    $('dly-picks').innerHTML = picks.map((p) => {
      const cls = p.change > 0 ? 'up' : p.change < 0 ? 'down' : 'ref';
      const k = E.KINDS[p.kind] || {};
      const tag = p.tier === 'buy' ? '<span class="dly-tag' + (E.trial(p) ? '' : ' dly-buy') + '" title="' + esc(k.desc || '') + ' ' + esc(p.kind === 'cheap' ? E.cheapText : 'Khi đo từ 2014: ' + E.factText(p.kind) + '.') + '">' + (E.trial(p) ? 'Đang thử · ' : 'Điểm mua · ') + esc(k.short || '') + '</span>'
        : '<span class="dly-tag" title="' + (p.stuck ? 'Đạt điểm mua nhưng giá đang sát trần, khó khớp' : p.kind === 'near' && p.near ? esc(p.near) : esc(k.desc || '')) + '">' + (p.stuck ? 'Theo dõi · Sát trần' : 'Theo dõi · ' + esc(k.short || '')) + '</span>';
      const why = p.parts ? E.PARTS.map((q) => q.label + ' ' + p.parts[q.id]).join(', ') : '';
      return '<tr class="dly-pick" tabindex="0" role="button" data-sym="' + esc(p.symbol) + '">' +
        '<td class="sym">' + esc(p.symbol) + mineTag(p.symbol, p.tier === 'buy') + '</td>' +
        '<td class="num ' + cls + '">' + num(p.price, 2) + '</td>' +
        '<td class="num">' + pct(p.change) + '</td>' +
        '<td class="dly-sector">' + esc(p.sector) + '</td>' +
        '<td class="num" title="' + esc(why) + '"><b>' + p.score + '</b></td>' +
        '<td class="dly-by">' + tag + laterTag(p) + evTag(p) + storyTag(p) + agreeTag(p) + seenTag(p, seen) + ' ' + esc(VST.daily.joinReasons(p.reasons)) + logBtn(p) + '</td></tr>';
    }).join('');
  }

  // Danh sách "Điểm mua" của phiên trước (lưu trên máy) đi thế nào tới giá mới nhất; lưu danh sách phiên này (lần lọc cuối trong ngày).
  function renderFollow(res, loaded) {
    const T = VST.tomorrow, el = $('dly-prev'), KEY = HIST_KEY;
    if (!T || !T.followUp || !el || !res.t) return;
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { /* hỏng: bỏ */ }
    const f = T.followUp(hist, loaded, res.t), rec = T.record ? T.record(hist, loaded, res.t) : null;
    const buys = res.picks.filter((p) => p.tier === 'buy').map((p) => p.symbol);
    if (buys.length) { try { localStorage.setItem(KEY, JSON.stringify(T.rememberPicks(hist, res.t, buys, 20))); } catch (e) { /* đầy bộ nhớ */ } }
    el.hidden = !f;
    if (!f) return;
    const tag = (r) => '<b>' + esc(r.symbol) + '</b> ' + pct(r.chg);
    const best = f.rows.filter((r) => r.chg > 0).slice(0, 3), worst = f.rows.filter((r) => r.chg < 0).slice(-2).reverse();
    el.innerHTML = 'Mã báo Điểm mua phiên ' + fmtDay(f.t) + ' (' + f.n + ' mã) tới giá mới nhất: trung bình <b>' + pct(f.avg) + '</b>, ' + f.up + '/' + f.n + ' mã tăng.' +
      (best.length ? ' Tăng nhiều nhất ' + best.map(tag).join(', ') + '.' : '') + (worst.length ? ' Giảm nhiều nhất ' + worst.map(tag).join(', ') + '.' : '') +
      (rec && rec.lists >= 3 ? ' Tính chung ' + rec.lists + ' danh sách Điểm mua đã lưu (' + rec.n + ' lượt mã): phiên kế tiếp trung bình <b>' + pct(rec.avg) + '</b>, ' + Math.round(rec.up * 100) + '% lượt tăng.' : '') +
      ' <span class="dim">Tính từ giá đóng cửa phiên có danh sách, chưa trừ phí, chỉ gồm lần lọc cuối của phiên đó trên máy này.</span>';
  }

  // Mã đang nắm (Nhật ký lệnh) chạm luật bán đo tốt nhất: js/held-sell.js, chung với Mua gì ngày mai.
  function renderSell() {
    const el = $('dly-sell'), H = VST.journalHolds, c = state.sellCtx;
    if (!el || !H || !c || !VST.heldSell) return;
    const h = VST.heldSell.html(VST.heldSell.group(H.get(), c.pn, c.data.bars), c.live ? 'live' : '');
    el.hidden = !h; el.innerHTML = h;
  }

  // Sổ điểm mua 60 phiên gần đây (E.ledger): mã nào mua theo web mà luật bán vẫn cho giữ, mã nào đã bán, lãi lỗ ra sao. Không nêu mức giá.
  function renderLedger(pn, data) {
    const el = $('dly-led'); if (!el) return;
    const N = dcfg.checkSessions, l = E.ledger(pn, data, { sessions: N, top: dcfg.maxPicks, ceil: (s, g, t) => { const X = VST.exchanges, u = VST.universe.info[s]; return g >= X.bandAt(X.band(s, (u && u.exchange) || 'hose'), t) - 0.005; } });
    el.hidden = !l.length; if (!l.length) return; const m = l.filter((x) => !x.trial), hd = m.length ? m : l; // số trung bình ở đầu chỉ tính hai điểm mua chính
    const open = l.filter((x) => x.open), hold = open.filter((x) => !x.soon && !x.trial), done = hd.filter((x) => !x.open), avg = (a, k) => a.reduce((t, x) => t + (x[k] || 0), 0) / a.length, was = el.open;
    const cell = (v) => '<td class="num ' + (v > 0 ? 'up' : v < 0 ? 'down' : '') + '">' + pct(v) + '</td>';
    el.innerHTML = '<summary><b>Điểm mua cũ còn giữ được:</b> ' + (hold.length ? hold.slice(0, 12).map((x) => esc(x.symbol)).join(', ') + (hold.length > 12 ? ' và ' + (hold.length - 12) + ' mã khác' : '') : 'không có mã nào') +
      '. ' + N + ' phiên qua, ' + hd.length + ' lần mua theo web trung bình ' + pct(avg(hd, 'ret')) + ' sau phí, cả rổ cùng lúc đó ' + pct(avg(hd, 'mkt')) + '</summary>' +
      '<div class="dly-led-box"><table class="pp-table"><thead><tr><th>Mã</th><th>Ngày báo</th><th>Loại</th><th class="num">Lãi lỗ sau phí</th><th class="num">Cả rổ</th><th class="num">Số phiên</th><th class="num">Điểm nay</th><th>Trạng thái</th></tr></thead><tbody>' +
      l.map((x) => '<tr><td class="sym"><button type="button" class="dly-sym" data-sym="' + esc(x.symbol) + '">' + esc(x.symbol) + '</button></td><td>' + fmtDay(x.t).slice(0, 5) + '</td><td>' + esc(E.KINDS[x.kind].short) + '</td>' + cell(x.ret) + cell(x.mkt) + '<td class="num">' + x.days + '</td><td class="num">' + (x.score == null ? '–' : x.score) + '</td><td class="dly-led-st">' +
        (x.soon ? '<b class="down">Chạm luật bán</b> (' + esc(x.why) + ')' : x.open ? '<b class="up">Còn giữ</b>' : 'Đã bán ' + fmtDay(x.outT).slice(0, 5) + ' (' + esc(x.why) + ')') + '</td></tr>').join('') + '</tbody></table></div>' +
      '<p class="dim">Tính lại từ giá, không phải lệnh thật: mỗi phiên mua tối đa ' + dcfg.maxPicks + ' mã điểm cao nhất ở giá mở cửa phiên sau, bán khi điểm dưới ' + E.SELL.score + ' hoặc lỗ hơn 7%.' + (done.length ? ' ' + done.length + ' lần đã bán, ' + done.filter((x) => x.ret > 0).length + ' lần có lãi.' : '') + ledSplit(l, avg) +
      (avg(hd, 'ret') < 0 ? ' Vừa qua lỗ chưa phải lý do nghỉ mua: đo từ 2022, chỉ mua khi các điểm mua 40 phiên trước đó lỗ vẫn lãi ' + num(E.STREAK.bad[1], 1) + '% mỗi năm, ngang mua khi chúng đang lãi (' + num(E.STREAK.good[1], 1) + '%).' : '') + '</p>';
    el.open = was;
  }

  // Tách mã nên để sau, và kết quả từ khi chốt luật (E.LIVE): chỉ phần này là giá mà luật chưa từng được chỉnh theo.
  function ledSplit(l, avg) {
    const c = l.filter((x) => x.trial), a = l.filter((x) => !x.late && !x.trial), b = l.filter((x) => x.late), v = l.filter((x) => x.t >= E.LIVE), one = (k) => '<b>' + pct(avg(k, 'ret')) + '</b>';
    return (a.length && b.length ? ' Bỏ mã Để sau: ' + a.length + ' lần, trung bình ' + one(a) + '; riêng mã Để sau: ' + b.length + ' lần, ' + one(b) + '.' : '') +
      (c.length ? ' Điểm mua đang thử (' + esc(E.KINDS.cheap.short) + ') tính riêng: ' + c.length + ' lần, ' + one(c) + ', cả rổ cùng lúc ' + pct(avg(c, 'mkt')) + '; loại này tính theo P/E cuối tháng trước và lãi quý đã qua hạn công bố lúc đó.' : '') +
      (v.length === l.length ? ' Tất cả đều báo sau khi chốt luật ngày 26/12/2026.' : v.length ? ' Từ khi chốt luật ngày 26/12/2026: ' + v.length + ' lần, trung bình ' + one(v) + ', cả rổ ' + pct(avg(v, 'mkt')) + '. Đây mới là kết quả đáng tin nhất, vì luật không được chỉnh theo các phiên này.'
        : ' Luật chốt ngày 26/12/2026, nên các phiên sau ngày đó mới là phép thử thật; chưa có lần nào.');
  }

  function renderOpen(o) {
    const el = $('dly-open');
    if (!el) return;
    el.hidden = !o;
    if (!o) return;
    const one = (x) => '<button type="button" class="dly-sym" data-sym="' + esc(x.symbol) + '" title="Điểm ' + x.score + ', từ giá mở cửa tới giờ ' + num(x.now * 100, 1) + '%">' + esc(x.symbol) + '</button> ' + pct(x.gap);
    const sp = VST.pickLine ? VST.pickLine.split(o.ok) : { first: o.ok, next: [], trial: [], last: [] }, main = sp.first; // cùng cách xếp với dòng Nên xem trước
    el.innerHTML = 'Điểm mua phiên ' + fmtDay(o.t) + ', giá mở cửa hôm nay so với giá đóng cửa phiên đó: ' +
      [['up', 'mở thấp, mua sớm', main.filter((x) => x.w < 0)], ['up', 'mua được', main.filter((x) => !x.w)], ['ref', 'mở cao, đợi sau 9 giờ 30', main.filter((x) => x.w > 0)], ['down', 'mở cao, nên bỏ', o.skip], ['dim', 'xếp sau', sp.next], ['dim', 'đang thử', sp.trial], ['dim', 'để sau', sp.last]]
        .filter((g) => g[2].length).map((g) => (g[0] === 'dim' ? '<span class="dim">' + g[1] + '</span> ' : '<b class="' + g[0] + '">' + g[1] + '</b> ') + g[2].slice(0, 10).map(one).join(', ')).join('; ') +
      '.' + (main.some((x) => x.w) ? ' <span class="dim">' + esc(E.openText) + '</span>' : '') + (o.skip.length ? ' <span class="dim">Mã Kiểm lại mở cửa cao hơn 0,5% thì gần như không còn hơn mức chung, nên bỏ; mã Vượt đỉnh không cần bỏ.</span>' : '');
  }

  // Trạng thái VN-Index (đóng cửa phiên đã xong).
  function renderMarket(ms) {
    const el = $('dly-market');
    if (!el) return;
    if (!ms) { el.hidden = true; return; }
    const cls = ms.level === 'strong' ? 'up' : ms.level === 'weak' ? 'down' : 'ref';
    el.innerHTML = 'VN-Index: <b class="' + cls + '">' + esc(ms.label) + '</b> (' + num(ms.close, 2) + ', MA20 ' + num(ms.ma20, 2) + ', MA50 ' + num(ms.ma50, 2) + (ms.ma100 != null ? ', MA100 ' + num(ms.ma100, 2) : '') +
      (ms.ret20 != null ? ', 20 phiên ' + pct(ms.ret20) : '') + '). ' +
      esc(D.marketNote(ms));
    el.hidden = false;
  }

  // Cách dùng điểm mua, gom các kết quả đo thành việc cần làm (E.SLOTS, E.TAKE, E.SWAP); đứng đầu phần chi tiết của "Đo trên giá thật".
  function rulesHtml() {
    const sg = (v) => '<span class="' + (v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'ref') + '">' + (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + num(Math.abs(v), 1) + '%</span>';
    const use = [['Mua', 'mã ở Nên xem trước; bỏ Xếp sau và Để sau, mã Đang thử chỉ để theo dõi.'],
      ['Vào lệnh', 'cuối phiên báo hay mở cửa phiên sau đều được, đừng mua ngay lúc vừa vượt đỉnh. Mã Kiểm lại mở cửa cao hơn ' + num(E.GAP * 100, 1) + '% thì bỏ, mã khác mở cửa cao hơn 1% thì đợi sau 9 giờ 30.'],
      ['Chia vốn', '5 đến 10 mã, vài mã cùng ngành cũng được.'],
      ['Mua thêm', 'chỉ khi đang lãi, đừng bình quân giá khi đang lỗ.'],
      ['Bán', 'khi điểm dưới ' + E.SELL.score + ' hoặc lỗ hơn 7%, đừng chốt lời sớm. Phiên bán mở cửa cao thì bán ngay, mở cửa thấp thì đợi sau 9 giờ 30.'],
      ['Đủ mã rồi', 'cứ giữ, đừng bán để đổi sang điểm mua mới.']];
    return '<ul class="dly-use">' + use.map((x) => '<li><b>' + x[0] + ':</b> ' + esc(x[1]) + '</li>').join('') + '</ul><!--why--><p><b>Luật mua hiện nay:</b> hai điểm mua Kiểm lại và Vượt đỉnh, bỏ mã ghi Để sau và mã xếp sau. Danh mục thử theo luật này từ 2022 lãi ' + sg(E.CHEAP.two[0]) + ' mỗi năm (' + num(E.CHEAP.two[1], 1) + ' đến ' + num(E.CHEAP.two[2], 1) + '%), có lúc sụt khoảng 20%. Thử không nhìn trước, mỗi năm chỉ chọn luật từ các năm trước, vẫn được ' + sg(E.WFRULE.now) + '; mua mọi điểm mua thì ' + sg(E.WFRULE.none) + '.</p>' +
      '<p><b>Điểm mua đang thử, Rẻ, lãi tăng tốc:</b> ' + esc(E.cheapText) + ' Vì vậy mã loại này được liệt kê riêng.</p>' +
      '<p><b>Mua mã nào:</b> mã không ghi Để sau, xem trước mã ghi Lãi quý tăng nhanh dần (lãi quý mới nhất tăng so cùng kỳ, và tăng nhanh hơn quý trước). Danh mục thử chỉ mua mã đó lãi ' + sg(VST.earnings.FACT.acc.port[0]) + ' | ' + sg(VST.earnings.FACT.acc.port[1]) + ' mỗi năm từ 2014 | từ 2022, các điểm mua còn lại ' + sg(VST.earnings.FACT.rest.port[0]) + ' | ' + sg(VST.earnings.FACT.rest.port[1]) + '. Nhãn này chỉ để xếp thứ tự xem: thử không nhìn trước thì chỉ mua nhóm này không hơn rõ (' + sg(E.WFRULE.acc) + ' so với ' + sg(E.WFRULE.late) + '). Mã lãi quý giảm trên 20% thì nên tránh: ' + sg(VST.earnings.FACT.drop.port[0]) + ' | ' + sg(VST.earnings.FACT.drop.port[1]) + '. ' + (VST.peRank ? 'Mã ghi Không rẻ, lãi chưa tăng tốc cũng xếp sau. ' + esc(VST.peRank.factText) + ' ' : '') + esc(E.foreignText) + '</p>' +
      '<p><b>Mua lúc vừa vượt đỉnh:</b> ' + esc(E.crossText + ' ' + E.cross15Text) + ' Ở mã dưới 50 điểm thì mua lúc vượt lỗ trung bình ' + num(-E.CROSS.low[1], 1) + '% mỗi lệnh, lần nào tụt lại thì lỗ ' + num(-E.CROSS.lowFail[1], 1) + '%.</p>' +
      '<p><b>So với VN-Index:</b> ' + esc(E.indexText) + '</p>' +
      '<p><b>Nắm mấy mã:</b> ' + esc(E.slotsText) + '</p>' +
      '<p><b>Mấy mã cùng ngành:</b> ' + esc(E.secText) + '</p>' +
      '<p><b>Mua một lần hay từng phần:</b> ' + esc(E.pyrText) + '</p>' +
      '<p><b>Chốt lời, cắt lỗ:</b> ' + esc(E.takeText) + '</p>' +
      '<p><b>Đang nắm đủ mã mà có điểm mua mới:</b> cứ giữ, đừng bán để đổi. Lãi mỗi năm từ 2014 | từ 2022: không đổi mã ' + [['none', ''], ['weak', 'chỉ đổi mã sắp chạm luật bán '], ['win10', 'chốt mã lãi trên 10% để đổi '], ['any', 'phiên nào có điểm mua mới cũng đổi ']].map((x) => x[1] + sg(E.SWAP[x[0]][0]) + ' | ' + sg(E.SWAP[x[0]][1])).join('; ') + '.</p>';
  }

  // Lãi thật mỗi lệnh theo số phiên giữ (E.HOLD), đã trừ trượt giá, phí, thuế.
  function holdTable() {
    const sg = (v) => '<span class="' + (v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'ref') + '">' + (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + num(Math.abs(v), 1) + '%</span>';
    const S = E.SELL, rg = S.range, n1 = (v) => num(v, 1);
    return '<p><b>Lãi mỗi năm theo cách bán</b> (chạy thử danh mục 10 mã, đã trừ phí, thuế, trượt giá), từ 2014 | từ 2022:<br>' + S.rows.map((r, i) => (i ? '' : '<b>') + esc(r.label) + (i ? '' : '</b>') + ': Kiểm lại ' + sg(r.retest[0]) + ' | ' + sg(r.retest[1]) + ', Vượt đỉnh ' + sg(r.brk[0]) + ' | ' + sg(r.brk[1])).join('<br>') +
      '<br>So sánh: mua bất kỳ mã thanh khoản nào ' + sg(S.any[0]) + ' | ' + sg(S.any[1]) + '; vượt đỉnh ở mã dưới 70 điểm ' + sg(S.low[0]) + ' | ' + sg(S.low[1]) + '.</p>' +
      '<p>Mỗi số ở bảng này là trung bình 8 lần bốc mã ngẫu nhiên. Từ 2022, tùy bốc trúng mã nào, luật bán theo điểm lãi ' + n1(rg.retest[0]) + ' đến ' + n1(rg.retest[1]) + '% mỗi năm với Kiểm lại, ' + n1(rg.brk[0]) + ' đến ' + n1(rg.brk[1]) + '% với Vượt đỉnh. Giữ trung bình ' + S.held + ' phiên, thắng ' + S.win + '% số lệnh, có lúc danh mục sụt ' + S.dd + '%. Phần lớn lãi đến từ năm 2021, năm 2026 đang lỗ. Từ 2022 lãi dựa nhiều vào nhóm ngân hàng: bỏ nhóm này thì chỉ còn ' + n1(E.NOBANK.rest[1]) + '% mỗi năm. Thử kiểu không nhìn trước, mỗi năm chỉ chọn ngưỡng bán từ các năm trước: từ 2022 lãi ' + n1(S.wf) + '% mỗi năm.</p>';
  }

  // Kết quả đo: nhiều năm (E.FACTS, đo sẵn) và các phiên gần đây trên dữ liệu vừa tải (E.recent). Dòng tóm tắt luôn hiện, bấm để xem cách tính.
  function renderCheck(rc) {
    const el = $('dly-check');
    if (!el) return;
    const H = dcfg.checkHold, N = dcfg.checkSessions, r = rc.buy, F = E.FACTS;
    const enough = r && r.n >= 20, sg = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), 1) + '%';
    const line = (id) => { const k = E.KINDS[id], f = F[id], x = rc[id];
      return '<b>' + esc(k.label) + ':</b> 2014–2021 ' + sg(f.a[1]) + ', 2022–2026 ' + sg(f.b[1]) + ', hơn ở ' + f.years + '/' + E.FACT_YEARS + ' năm' +
        (x && x.n >= 10 ? '; ' + N + ' phiên gần đây ' + pct(x.ex) + ' (' + x.n + ' lượt)' : '') + '.'; };
    const wasOpen = el.dataset.ready ? el.open : false, why = el.querySelector('.dly-why'), whyOpen = !!why && why.open;
    el.innerHTML = '<summary><b>Cách dùng và kết quả đo:</b> bán khi điểm dưới ' + E.SELL.score + ' hoặc lỗ 7% thì từ 2022 lãi khoảng ' + num((E.SELL.rows[0].retest[1] + E.SELL.rows[0].brk[1]) / 2, 0) + '% mỗi năm (' + num(Math.min(E.SELL.range.retest[0], E.SELL.range.brk[0]), 0) + ' đến ' + num(Math.max(E.SELL.range.retest[1], E.SELL.range.brk[1]), 0) + '%, tùy mã mua được); giữ 3 đến 5 phiên thì lỗ hơn 20% mỗi năm' +
      (enough ? ' · ' + N + ' phiên gần đây hơn mức chung ' + pct(r.ex) + (r.ex > 0 ? '' : ', <b>đang kém mức chung</b>') : '') + '</summary>' +
      rulesHtml().replace('<!--why-->', '<details class="dly-why"><summary>Số đo của từng luật</summary>') + '<p>Mức hơn, kém so với trung bình mọi mã đủ thanh khoản cùng ngày sau ' + H + ' phiên:<br>' + ['retest', 'brk', 'base', 'near', 'chase', 'avoid'].map(line).join('<br>') +
      (enough && rc.all ? '<br>Cả rổ trong ' + N + ' phiên gần đây đi ' + pct(rc.all.raw) + ' mỗi ' + H + ' phiên, mã báo Điểm mua đi ' + pct(r.raw) + ', ' + num(r.win * 100, 0) + '% lượt hơn mức chung.' : '') + '</p>' +
      holdTable() + '<p class="dim">Thử lại kiểu không nhìn trước (mỗi năm chỉ học từ các năm trước): hơn mức chung ' + E.WALK.hit + '/' + E.WALK.years + ' năm, nhưng từ 2022 lãi thật sau phí vẫn ' + sg(E.WALK.net) + ' mỗi 10 phiên vì phần lớn mã đi xuống. ' +
      'Luật cũ của mục này (mua khi nổ khối lượng vượt đỉnh) chỉ hơn mức chung 2/13 năm nên đã thay.</p></details>';
    el.open = wasOpen; el.querySelector('.dly-why').open = whyOpen; el.dataset.ready = '1';
    el.className = 'qt-verdict tmr-check ' + (enough && r.ex > 0 ? 'qt-v-ok' : 'qt-v-few');
    el.hidden = false;
  }

  // Ghi lệnh mua vào Nhật ký: chỉ điền mã và giá hiện tại (trang này không đưa vùng mua, cắt lỗ, chốt lời; chọn mức ở Nhật ký).
  function logBtn(p) {
    if (!VST.nav || !(p.price > 0) || !/^[A-Z0-9]{3}$/.test(p.symbol)) return '';
    return ' <button type="button" class="tmr-alert" data-log="' + esc(p.symbol) + '" data-p="' + Math.round(p.price * 100) / 100 + '" title="Mở Nhật ký lệnh, điền sẵn mã và giá hiện tại">Ghi lệnh</button>';
  }
  function openSymbol(e) {
    const lb = e.target.closest('[data-log]');
    if (lb) { e.stopPropagation(); VST.nav.open('journal.html?symbol=' + encodeURIComponent(lb.dataset.log) + '&side=B&price=' + lb.dataset.p); return; }
    const tr = e.target.closest('tr[data-sym]');
    if (tr) VST.nav.open('overview.html?symbol=' + encodeURIComponent(tr.dataset.sym));
  }

  // ---------- Tiện ích ----------

  function liveNow() {
    const d = new Date(Date.now() + 7 * 3600000);
    const wd = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return wd >= 1 && wd <= 5 && m >= 9 * 60 && m < 15 * 60;
  }
  function fmtDay(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  function clock(d) { return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }); }
  function num(v, dig) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dig, maximumFractionDigits: dig }); }
  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
    v = Math.round(v * 1000) / 1000 || 0;
    const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'ref';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, 1) + '%</span>';
  }
  function progress(text, frac) {
    const box = $('dly-progress');
    if (text == null) { box.hidden = true; return; }
    box.hidden = false;
    $('dly-progress-text').textContent = text;
    $('dly-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
  }
  function setStatus(kind, text) {
    if (IN_QUANT) {
      // Không ghi đè trạng thái chung của trang Quant: ghi vào dòng trạng thái riêng của tab Hôm nay.
      const el = $('dly-status');
      if (el) { el.className = 'sg-status ' + kind; el.textContent = text; }
      return;
    }
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function messageOf(err) {
    return err && err.message && (err.name === 'DataError' || err.name === 'Error')
      ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
});
