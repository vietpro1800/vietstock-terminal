// Trang "Hôm nay" (daily.html): một bảng duy nhất, top mã đang báo điểm mua. Mỗi lần mở trang / F5 (và 5 phút/lần
// trong giờ giao dịch khi trang đang hiện) tải nến ngày mới nhất của rổ mã thanh khoản, quy KL phiên đang chạy ra ước
// tính cả phiên rồi chấm điểm bằng VST.daily.buyPoints (luật ở js/daily.js). Không có vùng mua, cắt lỗ, mục tiêu.
// Chỉ chạy sau khi xác nhận đã đăng nhập.
// Từ 18/12/2026 bộ máy này chạy trong tab "Hôm nay" của trang Quant (quant.html; daily.html cũ chỉ còn chuyển hướng).
// Ở đó (IN_QUANT) không gắn thanh tài khoản, trạng thái ghi vào #dly-status của tab, chỉ lọc khi tab Hôm nay đang mở:
// lần đầu mở tab, mỗi lần quay lại tab sau hơn 5 phút, và 5 phút/lần trong giờ giao dịch khi tab đang hiện.
VST.auth.guard().then(function (ctx) {
  const dcfg = VST.config.daily;
  const D = VST.daily;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const DAY = 86400;
  const SYMS_KEY = 'vst.daily.syms.v1';
  const WEAK_MIN = 75; // thị trường giảm: điểm tối thiểu để vẫn giữ hạng "Điểm mua"
  const sectorOf = (s) => (uni.info[s] && uni.info[s].sector) || '';
  // Sàn của mã; mã HNX chuyển sang HOSE từ 28/12/2026 trả { cut, before, after } để kiểm chứng quá khứ dùng đúng biên độ cũ.
  const exchangeOf = (s) => { const e = (uni.info[s] && uni.info[s].exchange) || 'hose'; return VST.exchanges ? VST.exchanges.spec(s, e) : e; };

  const source = new VST.VndirectSource({ batchSize: dcfg.batchSize });
  const snap = new VST.MarketSnapshotSource();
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
  // Mã "Điểm mua" có trong bao nhiêu danh sách Điểm mua liền trước (VST.tomorrow.streak, 'vst.daily.hist.v1'); curT = phiên đang xem.
  let curT = 0, histCache = null;
  function histStreak(sym) {
    const T = VST.tomorrow;
    if (!T || !T.streak || !curT) return 0;
    if (!histCache || histCache.t !== curT) { let h = []; try { h = JSON.parse(localStorage.getItem('vst.daily.hist.v1') || '[]') || []; } catch (e) { h = []; } histCache = { t: curT, h: h }; }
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
      const now = Math.floor(Date.now() / 1000);
      const symbols = await candidates(now);
      const IDX = VST.config.backtest.indexSymbol;
      const loaded = await loadBars(symbols.indexOf(IDX) < 0 ? symbols.concat([IDX]) : symbols);
      const indexBars = loaded[IDX] || null;
      delete loaded[IDX];
      const syms = Object.keys(loaded);
      if (syms.length < 20) throw new Error('Không tải đủ dữ liệu giá. Thử lại sau ít phút.');
      progress('Đang chấm điểm…', 1);
      const bars = {};
      let live = false;
      syms.forEach((s) => {
        const p = D.projectToday(loaded[s], now, dcfg.minSessionFrac);
        bars[s] = p.bars;
        if (p.live) live = true;
      });
      const res = D.buyPoints({ symbols: syms, bars: bars }, sectorOf, exchangeOf, { min: dcfg.minPicks, max: dcfg.maxPicks });
      state.lastRun = Date.now();
      const ms = D.marketState(indexBars && live ? indexBars.slice(0, -1) : indexBars);
      // Thị trường đang giảm: chỉ giữ hạng "Điểm mua" cho mã điểm từ WEAK_MIN, còn lại hạ xuống "Theo dõi".
      if (ms && ms.level === 'weak') res.picks.forEach((p) => { if (p.tier === 'buy' && p.score < WEAK_MIN) { p.tier = 'watch'; p.demoted = true; } });
      render(res, live, syms.length);
      progress('Đang kiểm chứng luật trên dữ liệu vừa tải…', 1);
      await new Promise((r) => setTimeout(r, 20));
      renderMarket(ms, res.picks.some((p) => p.demoted));
      renderFollow(res, loaded);
      renderCheck(syms, loaded, indexBars, live);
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

  // Rổ mã: mã có GTGD phiên gần nhất từ prefilterValue (ảnh chụp thị trường), lưu đến phiên chốt kế tiếp.
  async function candidates(now) {
    const c = readStored(SYMS_KEY);
    if (c && Array.isArray(c.list) && c.list.length) return c.list;
    progress('Đang lấy danh sách mã thanh khoản…', 0);
    let list = null;
    for (let k = 0; k < 7 && !list; k++) {
      let res;
      try { res = await snap.getDay(isoDay(now - k * DAY)); } catch (e) { break; }
      const rows = Object.keys(res.rows).map((s) => res.rows[s]);
      const l = rows.filter((r) => (r.halted ? r.lastValue : r.value) >= dcfg.prefilterValue && uni.info[r.symbol]).map((r) => r.symbol); // mã HNX nghỉ chuyển sàn: GTGD phiên 23/12
      if (l.length >= 50) list = l;
    }
    if (!list) list = uni.all.filter((s) => uni.info[s].exchange !== 'upcom');
    writeStored(SYMS_KEY, { v: 2, at: Date.now(), list: list });
    return list;
  }

  async function loadBars(symbols) {
    progress('Tải giá mới nhất…', 0);
    const res = await source.getHistoryBatch(symbols, { label: 'Ngày', resolution: 'D', days: dcfg.days }, (done, total) => {
      progress('Tải giá mới nhất: ' + done + '/' + total + ' mã', done / total);
    });
    const out = {};
    symbols.forEach((s) => { if (res[s] && res[s].bars && res[s].bars.length) out[s] = res[s].bars; });
    return out;
  }

  function render(res, live, scanned) {
    const buyN = res.picks.filter((p) => p.tier === 'buy').length;
    $('dly-note').textContent = 'Lọc lúc ' + clock(new Date()) + ' trên ' + scanned + ' mã' +
      (res.t ? ', phiên ' + fmtDay(res.t) : '') + '. ' +
      (live ? 'Phiên đang diễn ra: khối lượng và giá trị giao dịch đã quy ra ước tính cả phiên. ' : 'Theo giá đóng cửa phiên gần nhất. ') +
      (res.buy ? res.buy + ' mã đạt điểm mua' + (res.buy > buyN ? ', hiện ' + buyN + ' mã điểm cao nhất.' : '.')
        : 'Chưa mã nào đạt đủ điều kiện điểm mua.') +
      (res.picks.length > buyN ? ' Thêm ' + (res.picks.length - buyN) + ' mã gần đạt để theo dõi.' : '');
    state.picks = res.picks;
    if ($('dly-watch')) $('dly-watch').disabled = !res.picks.length;
    if (!res.picks.length) {
      $('dly-picks').innerHTML = '<tr><td colspan="6" class="state-msg is-empty">Chưa có mã nào báo điểm mua. Bấm Lọc lại sau ít phút.</td></tr>';
      return;
    }
    curT = res.t || 0;
    renderRows(res.picks);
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
  function renderRows(picks) {
    if (!picks || !picks.length) return;
    const seen = markSeen(picks);
    $('dly-picks').innerHTML = picks.map((p) => {
      const cls = p.change > 0 ? 'up' : p.change < 0 ? 'down' : 'ref';
      const tag = p.tier === 'buy' ? '<span class="dly-tag dly-buy">Điểm mua</span>'
        : '<span class="dly-tag"' + (p.demoted ? ' title="Đạt điểm mua nhưng thị trường đang giảm và điểm dưới ' + WEAK_MIN + '"' : '') + '>Theo dõi</span>';
      return '<tr class="dly-pick" tabindex="0" role="button" data-sym="' + esc(p.symbol) + '">' +
        '<td class="sym">' + esc(p.symbol) + mineTag(p.symbol, p.tier === 'buy') + '</td>' +
        '<td class="num ' + cls + '">' + num(p.price, 2) + '</td>' +
        '<td class="num">' + pct(p.change) + '</td>' +
        '<td class="dly-sector">' + esc(p.sector) + '</td>' +
        '<td class="num"><b>' + p.score + '</b></td>' +
        '<td class="dly-by">' + tag + seenTag(p, seen) + ' ' + esc(VST.daily.joinReasons(p.reasons)) + logBtn(p) + '</td></tr>';
    }).join('');
  }

  // Danh sách "Điểm mua" của phiên trước (lưu trên máy) đi thế nào tới giá mới nhất; lưu danh sách phiên này (lần lọc cuối trong ngày).
  function renderFollow(res, loaded) {
    const T = VST.tomorrow, el = $('dly-prev'), KEY = 'vst.daily.hist.v1';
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

  // Trạng thái VN-Index (đóng cửa phiên đã xong): mua đuổi điểm phá vỡ thường thất bại nhiều hơn khi thị trường đang giảm.
  function renderMarket(ms, demoted) {
    const el = $('dly-market');
    if (!el) return;
    if (!ms) { el.hidden = true; return; }
    const cls = ms.level === 'strong' ? 'up' : ms.level === 'weak' ? 'down' : 'ref';
    el.innerHTML = 'VN-Index: <b class="' + cls + '">' + esc(ms.label) + '</b> (' + num(ms.close, 2) + ', MA20 ' + num(ms.ma20, 2) + ', MA50 ' + num(ms.ma50, 2) +
      (ms.ret20 != null ? ', 20 phiên ' + pct(ms.ret20) : '') + '). ' +
      (ms.level === 'weak' ? 'Thị trường đang giảm: điểm mua phá vỡ dễ thất bại, nên giảm tỷ trọng hoặc chỉ quan sát.' +
        (demoted ? ' Mã điểm dưới ' + WEAK_MIN + ' đã được hạ xuống "Theo dõi".' : '')
        : ms.level === 'neutral' ? 'Thị trường chưa rõ xu hướng: nên giải ngân từng phần, cắt lỗ chặt.' : 'Thị trường thuận lợi cho điểm mua.');
    el.hidden = false;
  }

  // Chạy lại luật trên ~120 phiên gần nhất của rổ mã vừa tải (VST.daily.replay) để biết luật đang hiệu quả hay không.
  function renderCheck(syms, loaded, indexBars, live) {
    const el = $('dly-check');
    if (!el) return;
    const data = { symbols: syms, bars: {} };
    let maxLen = 0;
    syms.forEach((s) => { const b = live ? loaded[s].slice(0, -1) : loaded[s]; data.bars[s] = b; maxLen = Math.max(maxLen, b.length); });
    const from = Math.max(D.BUY.longLookback, maxLen - (dcfg.checkSessions || 120));
    const r = D.replay(data, exchangeOf, { from: from, index: indexBars, slippage: 0.001 });
    const p = D.BUY;
    if (!r.trades) {
      el.innerHTML = '<summary><b>Kiểm chứng luật:</b> chưa có lệnh nào đã đóng trong ' + (dcfg.checkSessions || 120) + ' phiên gần đây để đánh giá.</summary>';
      el.className = 'qt-verdict tmr-check qt-v-few';
      el.hidden = false;
      return;
    }
    const good = r.avgRet > 0 && (r.avgAlpha == null || r.avgAlpha > 0) && r.trades >= 20;
    const bad = r.avgRet <= 0 || (r.avgAlpha != null && r.avgAlpha <= 0);
    const seg = (st, label) => st.trades ? label + ': ' + st.trades + ' lệnh, thắng ' + num(st.winRate * 100, 0) + '%, TB ' + pct(st.avgRet) : '';
    const parts = [
      '<b>Kiểm chứng luật ' + (dcfg.checkSessions || 120) + ' phiên gần đây</b> trên rổ mã hiện tại: ' + r.trades + ' lệnh đã đóng' +
        (r.open ? ' (+' + r.open + ' đang mở)' : '') + ', thắng ' + num(r.winRate * 100, 0) + '%, lãi TB mỗi lệnh ' + pct(r.avgRet) +
        ' (trung vị ' + pct(r.medianRet) + ')' + (r.avgAlpha != null ? ', so với VN-Index cùng thời gian ' + pct(r.avgAlpha) : '') +
        ', giữ TB ' + num(r.avgHold, 1) + ' phiên.',
      [seg(r.high, 'Điểm từ 70'), seg(r.low, 'Điểm dưới 70')].filter(Boolean).join('; ') + (r.blocked ? '; ' + r.blocked + ' lần mở cửa ở trần không mua được.' : '.'),
      [seg(r.up, 'Khi VN-Index trên MA50'), seg(r.down, 'dưới MA50')].filter(Boolean).join('; ') + (r.up.trades || r.down.trades ? '.' : ''),
      good ? 'Luật đang có lợi thế trong giai đoạn này.'
        : bad ? 'Luật đang <b>không hiệu quả</b> trong giai đoạn này (sau phí, thuế, trượt giá): nên đứng ngoài hoặc chỉ mua mã điểm cao khi thị trường tăng.'
          : 'Kết quả chưa rõ ràng (ít lệnh hoặc lãi mỏng).',
      '<span class="dim">Cách tính: mua giá mở cửa phiên sau tín hiệu (+0,1% trượt giá), bán giá đóng cửa khi lãi ' + num(p.takeProfit * 100, 0) + '% / lỗ ' +
        num(p.stopLoss * 100, 0) + '% / giữ đủ ' + p.maxHold + ' phiên, sớm nhất T+2, đã trừ phí 0,15% mỗi chiều và thuế 0,1%. Rổ mã là mã thanh khoản hôm nay nên kết quả có thể đẹp hơn thực tế.</span>',
    ];
    // Dòng tóm tắt luôn hiện (kết luận + số chính); chi tiết bấm để mở. Màn rộng mở sẵn như trước, điện thoại thu gọn cho danh sách lên trên.
    const verdict = good ? 'luật đang có lợi thế' : bad ? '<b>luật đang không hiệu quả</b>' : 'kết quả chưa rõ ràng';
    const wasOpen = el.dataset.ready ? el.open : !(window.matchMedia && window.matchMedia('(max-width: 899px)').matches);
    el.innerHTML = '<summary><b>Kiểm chứng ' + (dcfg.checkSessions || 120) + ' phiên gần đây:</b> ' + r.trades + ' lệnh, thắng ' + num(r.winRate * 100, 0) + '%, TB ' + pct(r.avgRet) + ' · ' + verdict + '</summary><p>' + parts.join(' ') + '</p>';
    el.open = wasOpen; el.dataset.ready = '1';
    el.className = 'qt-verdict tmr-check ' + (good ? 'qt-v-ok' : bad ? 'qt-v-error' : 'qt-v-few');
    el.hidden = false;
    // Lịch sử của luật trên từng mã đang hiện: số lần báo mua trong các phiên kiểm chứng và lãi TB sau phí.
    const by = {};
    r.list.forEach((t) => { if (!t.open) (by[t.symbol] = by[t.symbol] || []).push(t.ret); });
    $('dly-picks').querySelectorAll('tr[data-sym]').forEach((tr) => {
      const a = by[tr.dataset.sym];
      const cell = tr.lastElementChild;
      if (!cell || cell.querySelector('.dly-hist')) return;
      const span = document.createElement('span');
      span.className = 'dly-hist dim';
      if (!a || !a.length) span.textContent = ' · ' + (dcfg.checkSessions || 120) + ' phiên qua chưa báo mua mã này';
      else {
        const avg = a.reduce((x, y) => x + y, 0) / a.length;
        span.innerHTML = ' · ' + (dcfg.checkSessions || 120) + ' phiên qua báo ' + a.length + ' lần, TB ' + pct(avg) +
          ', thắng ' + a.filter((x) => x > 0).length + '/' + a.length;
      }
      cell.appendChild(span);
    });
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

  function readStored(key) {
    try {
      const r = JSON.parse(localStorage.getItem(key) || 'null');
      return r && r.v === 2 && fresh(r.at, Date.now()) ? r : null;
    } catch (e) { return null; }
  }
  function writeStored(key, r) {
    try { localStorage.setItem(key, JSON.stringify(r)); } catch (e) { /* đầy bộ nhớ */ }
  }
  // Còn dùng được đến khi có phiên chốt (15:00 ngày thường) sau lúc lưu, tối đa 4 ngày.
  function fresh(at, nowMs) {
    if (!(at > 0) || nowMs - at > 4 * DAY * 1000) return false;
    const VN = 7 * 3600000, dayMs = DAY * 1000;
    for (let d = Math.floor((at + VN) / dayMs); d <= Math.floor((nowMs + VN) / dayMs); d++) {
      const wd = new Date(d * dayMs).getUTCDay();
      const close = d * dayMs - VN + 15 * 3600000;
      if (wd >= 1 && wd <= 5 && close > at && close <= nowMs) return false;
    }
    return true;
  }
  function liveNow() {
    const d = new Date(Date.now() + 7 * 3600000);
    const wd = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return wd >= 1 && wd <= 5 && m >= 9 * 60 && m < 15 * 60;
  }
  function isoDay(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }
  function fmtDay(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  function clock(d) { return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }); }
  function num(v, dig) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dig, maximumFractionDigits: dig }); }
  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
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
