// Tab "Mua gì ngày mai" của Quant VN (quant.html?tab=tomorrow): mã đáng mua cho phiên kế tiếp, chia theo tiêu chí
// (VST.tomorrow.SETUPS trong js/tomorrow.js). Chỉ dùng nến ngày đã chốt (trong phiên thì bỏ nến hôm nay), rổ mã chung với
// tab Hôm nay (`vst.daily.syms.v1`). Lọc khi mở tab lần đầu, khi quay lại tab mà đã có phiên mới chốt, hoặc khi bấm Lọc lại.
// Không có vùng mua, cắt lỗ, mục tiêu. Chỉ chạy sau khi xác nhận đã đăng nhập.
VST.auth.guard().then(function () {
  const pane = document.querySelector('[data-pane="tomorrow"]');
  if (!pane) return;
  const dcfg = VST.config.daily;
  const tcfg = VST.config.tomorrow || {};
  const T = VST.tomorrow;
  const D = VST.daily;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const DAY = 86400;
  const SYMS_KEY = 'vst.daily.syms.v1';
  const PREF_KEY = 'vst.tomorrow.v1';
  const HIST_KEY = 'vst.tomorrow.hist.v1'; // danh sách mã từng phiên, để xem danh sách phiên trước đi thế nào
  const sectorOf = (s) => (uni.info[s] && uni.info[s].sector) || '';
  // Mã HNX nghỉ 24 và 25/12/2026 để chuyển sàn: vẫn được xét nhưng chỉ mua được từ phiên 28/12, giá và % là của phiên 23/12.
  function restNote(sym, t) {
    const X = VST.exchanges;
    return X && X.waiting(sym, t) ? ' <b class="ref">Đang nghỉ chuyển sàn, chỉ mua được từ phiên 28/12 (giá phiên 23/12).</b>' : '';
  }
  // Sàn của mã; mã HNX chuyển sang HOSE từ 28/12/2026 trả { cut, before, after } để kiểm chứng quá khứ dùng đúng biên độ cũ.
  const exchangeOf = (s) => { const e = (uni.info[s] && uni.info[s].exchange) || 'hose'; return VST.exchanges ? VST.exchanges.spec(s, e) : e; };
  const LABEL = {};
  T.SETUPS.forEach((s) => { LABEL[s.id] = s.short; });

  const source = new VST.VndirectSource({ batchSize: dcfg.batchSize });
  const snap = new VST.MarketSnapshotSource();
  const state = { busy: false, pending: false, lastRun: 0, base: 0, res: null, check: null, group: readPref().group || 'all' };
  const shown = () => !document.hidden && !pane.hidden;

  renderSeg();
  $('tmr-refresh').addEventListener('click', () => { if (state.busy) state.pending = true; else refresh(); });
  // Thêm các mã đang hiện (tiêu chí đang chọn) lên đầu Danh mục theo dõi chung (js/watch-store.js), như tab Hôm nay.
  $('tmr-watch').addEventListener('click', function () {
    const WS = VST.watchStore, syms = shownSymbols();
    if (!WS || !syms.length) return;
    const r = WS.addFront(WS.list(), syms);
    WS.save(r.list);
    const had = syms.length - r.added.length - r.full, parts = [];
    if (r.added.length) parts.push('Đã thêm ' + r.added.length + ' mã vào Danh mục theo dõi: ' + r.added.join(', ') + '.');
    if (had) parts.push(r.added.length ? had + ' mã đã có sẵn.' : 'Các mã này đã có trong Danh mục theo dõi.');
    if (r.full) parts.push(r.full + ' mã chưa thêm được vì danh mục đã đủ ' + WS.MAX + ' mã.');
    $('tmr-note').innerHTML = esc(parts.join(' ')) + (r.added.length ? ' <button type="button" class="wl-undo" data-undo="' + esc(r.added.join(',')) + '">Hoàn tác</button>' : '');
    renderTable();
  });
  if ($('tmr-alerts')) $('tmr-alerts').addEventListener('click', addAlertsAll);
  $('tmr-note').addEventListener('click', function (e) {
    const ua = e.target.closest('[data-undo-alerts]');
    if (ua) {
      const ids = ua.dataset.undoAlerts.split(',');
      try { localStorage.setItem(PA_KEY, JSON.stringify(paList().filter((a) => !a || ids.indexOf(a.id) < 0))); } catch (x) { /* bỏ qua */ }
      $('tmr-note').textContent = 'Đã bỏ ' + ids.length + ' cảnh báo vừa đặt.';
      renderTable();
      return;
    }
    const b = e.target.closest('[data-undo]'), WS = VST.watchStore;
    if (!b || !WS) return;
    const drop = b.dataset.undo.split(',');
    WS.save(WS.list().filter((s) => drop.indexOf(s) < 0));
    $('tmr-note').textContent = 'Đã bỏ ' + drop.length + ' mã vừa thêm khỏi Danh mục theo dõi.';
    renderTable();
  });
  function shownSymbols() {
    const res = state.res;
    if (!res) return [];
    const groups = state.group === 'all' ? res.groups : res.groups.filter((g) => g.id === state.group);
    const out = [];
    groups.forEach((g) => g.picks.forEach((p) => { if (out.indexOf(p.symbol) < 0) out.push(p.symbol); }));
    return out;
  }
  if (VST.journalHolds) VST.journalHolds.onChange(function () { if (state.res) renderTable(); });
  $('tmr-picks').addEventListener('click', openSymbol);
  $('tmr-picks').addEventListener('keydown', (e) => { if (e.key === 'Enter') openSymbol(e); });
  $('tmr-seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    state.group = b.dataset.g;
    writePref({ group: state.group });
    renderSeg();
    renderTable();
    const wrap = $('tmr-picks').closest('.fit-grow');
    if (wrap) wrap.scrollTop = 0;
  });

  if (shown()) refresh();
  document.addEventListener('vst:quant-tab', (e) => {
    if (!e.detail || e.detail.tab !== 'tomorrow' || state.busy) return;
    if (stale()) refresh();
  });
  document.addEventListener('visibilitychange', () => { if (shown() && !state.busy && stale()) refresh(); });

  // Cần lọc lại: chưa lọc, hoặc đã có phiên mới chốt sau phiên đang dùng (đợi tới 15:10 cho dữ liệu chốt), hoặc quá 6 giờ.
  function stale() {
    if (!state.lastRun) return true;
    if (Date.now() - state.lastRun > 6 * 3600000) return true;
    const now = Math.floor(Date.now() / 1000), m = Math.floor(((now + 7 * 3600) % DAY) / 60);
    return state.base && D.vnDay(now) > D.vnDay(state.base) && m >= 15 * 60 + 10 && isTrading(now) &&
      Date.now() - state.lastRun > 10 * 60000;
  }
  function isTrading(t) {
    return VST.marketClock ? VST.marketClock.isTradingDay(t * 1000) : [1, 2, 3, 4, 5].indexOf(new Date((t + 7 * 3600) * 1000).getUTCDay()) >= 0;
  }

  async function refresh() {
    if (state.busy) return;
    state.busy = true;
    $('tmr-refresh').disabled = true;
    $('notice').hidden = true;
    setStatus('loading', 'Đang lọc…');
    try {
      const now = Math.floor(Date.now() / 1000);
      const symbols = await candidates(now);
      const IDX = VST.config.backtest.indexSymbol;
      const loaded = await loadBars(symbols.indexOf(IDX) < 0 ? symbols.concat([IDX]) : symbols);
      const indexBars = loaded[IDX] ? T.closedBars(loaded[IDX], now) : null;
      delete loaded[IDX];
      const bars = {};
      Object.keys(loaded).forEach((s) => { const b = T.closedBars(loaded[s], now); if (b && b.length) bars[s] = b; });
      const syms = Object.keys(bars);
      if (syms.length < 20) throw new Error('Không tải đủ dữ liệu giá. Thử lại sau ít phút.');
      progress('Đang chấm điểm…', 1);
      await new Promise((r) => setTimeout(r, 20));
      const res = T.pick({ symbols: syms, bars: bars }, sectorOf, exchangeOf, { perGroup: tcfg.perGroup || T.P.perGroup });
      state.res = res;
      state.base = res.t;
      // Danh sách phiên trước đi thế nào tới phiên này (tính trước khi lưu danh sách mới).
      const hist = readHist(), all = [], gmap = {};
      res.groups.forEach((g) => g.picks.forEach((p) => { if (all.indexOf(p.symbol) < 0) all.push(p.symbol); (gmap[p.symbol] = gmap[p.symbol] || []).push(g.id); }));
      state.follow = T.followUp(hist, bars, res.t);
      state.record = T.record ? T.record(hist, bars, res.t) : null;
      state.recordBy = {};
      if (T.record) res.groups.forEach((g) => { state.recordBy[g.id] = T.record(hist, bars, res.t, g.id); });
      writeHist(T.rememberPicks(hist, res.t, all, 20, gmap));
      histCache = { t: res.t, h: hist };
      state.lastRun = Date.now();
      state.ms = D.marketState(indexBars);
      progress('Đang kiểm chứng tiêu chí trên dữ liệu vừa tải…', 1);
      await new Promise((r) => setTimeout(r, 20));
      let maxLen = 0;
      syms.forEach((s) => { maxLen = Math.max(maxLen, bars[s].length); });
      const sessions = tcfg.checkSessions || dcfg.checkSessions || 120;
      state.check = T.replay({ symbols: syms, bars: bars }, exchangeOf, { from: Math.max(T.P.need, maxLen - sessions), index: indexBars });
      state.sessions = sessions;
      renderAll();
      setStatus('ok', 'Đã lọc lúc ' + clock(new Date()));
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
      // Lần lọc đầu lỗi: bỏ dòng "Đang lọc…" (bảng và ghi chú), báo lỗi ngay trong bảng. Đã có kết quả cũ thì giữ.
      const body = $('tmr-picks');
      if (body && body.querySelector('.is-loading')) {
        const m = messageOf(e);
        body.innerHTML = '<tr><td colspan="6" class="state-msg is-error">' + esc(m + (/thử lại/i.test(m) ? '' : ' Bấm Lọc lại để thử lại.')) + '</td></tr>';
        if ($('tmr-note')) $('tmr-note').textContent = 'Chưa lọc được.';
      }
    } finally {
      state.busy = false;
      $('tmr-refresh').disabled = false;
      progress(null);
      if (state.pending) { state.pending = false; refresh(); }
    }
  }

  // Rổ mã chung với tab Hôm nay: mã có GTGD phiên gần nhất từ prefilterValue (ảnh chụp thị trường), lưu đến phiên chốt kế tiếp.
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
    progress('Tải giá…', 0);
    const res = await source.getHistoryBatch(symbols, { label: 'Ngày', resolution: 'D', days: dcfg.days }, (done, total) => {
      progress('Tải giá: ' + done + '/' + total + ' mã', done / total);
    });
    const out = {};
    symbols.forEach((s) => { if (res[s] && res[s].bars && res[s].bars.length) out[s] = res[s].bars; });
    return out;
  }

  // ---------- Vẽ ----------

  function renderAll() {
    const res = state.res;
    const total = res.groups.reduce((a, g) => a + g.picks.length, 0);
    const next = res.t ? T.nextSession(res.t) : 0;
    $('tmr-note').innerHTML = 'Theo giá đóng cửa phiên <b>' + fmtDay(res.t) + '</b>, cho phiên <b>' + weekday(next) + ' ' + fmtDay(next) + '</b>. ' +
      'Lọc lúc ' + clock(new Date()) + ' trên ' + res.scanned + ' mã thanh khoản' + '. ' +
      (total ? res.groups.map((g) => esc(g.short) + ' ' + g.total + ' mã').join(', ') + '.' : 'Chưa mã nào đạt tiêu chí nào.');
    const f = state.follow, fe = $('tmr-prev');
    if (fe) {
      fe.hidden = !f;
      if (f) {
        const tag = (r) => '<b>' + esc(r.symbol) + '</b> ' + pct(r.chg);
        const best = f.rows.filter((r) => r.chg > 0).slice(0, 3), worst = f.rows.filter((r) => r.chg < 0).slice(-2).reverse();
        fe.innerHTML = 'Danh sách phiên ' + fmtDay(f.t) + ' (' + f.n + ' mã) tới phiên ' + fmtDay(res.t) + ': trung bình <b>' + pct(f.avg) + '</b>, ' + f.up + '/' + f.n + ' mã tăng.' + (best.length ? ' Tăng nhiều nhất ' + best.map(tag).join(', ') + '.' : '') + (worst.length ? ' Giảm nhiều nhất ' + worst.map(tag).join(', ') + '.' : '') +
          recordText(state.record) + ' <span class="dim">Tính từ giá đóng cửa phiên có danh sách, chưa trừ phí, chỉ gồm danh sách đã lọc trên máy này.</span>';
      }
    }
    const ms = state.ms, el = $('tmr-market');
    if (ms) {
      const cls = ms.level === 'strong' ? 'up' : ms.level === 'weak' ? 'down' : 'ref';
      el.innerHTML = 'VN-Index: <b class="' + cls + '">' + esc(ms.label) + '</b> (' + num(ms.close, 2) + ', MA20 ' + num(ms.ma20, 2) + ', MA50 ' + num(ms.ma50, 2) + '). ' +
        (ms.level === 'weak' ? 'Thị trường đang giảm: nền giá dễ thủng, nên chờ phiên nổ thật sự rồi mới mua, tỷ trọng nhỏ.'
          : ms.level === 'neutral' ? 'Thị trường chưa rõ xu hướng: chỉ mua khi mã xác nhận vượt nền, giải ngân từng phần.'
            : 'Thị trường thuận lợi cho mua theo nền.');
      el.hidden = false;
    } else el.hidden = true;
    renderSeg();
    renderTable();
  }

  function renderSeg() {
    const res = state.res;
    const count = (id) => res ? (res.groups.find((g) => g.id === id) || {}).total || 0 : null;
    const btn = (id, label, n) => '<button type="button" data-g="' + id + '" class="' + (state.group === id ? 'active' : '') + '" aria-pressed="' +
      (state.group === id) + '">' + esc(label) + (n != null ? ' <span class="tmr-n">' + n + '</span>' : '') + '</button>';
    $('tmr-seg').innerHTML = btn('all', 'Tất cả', res ? res.groups.reduce((a, g) => a + g.total, 0) : null) +
      T.SETUPS.map((s) => btn(s.id, s.label, count(s.id))).join('');
  }

  function renderTable() {
    const res = state.res;
    if (!res) return;
    const groups = state.group === 'all' ? res.groups : res.groups.filter((g) => g.id === state.group);
    const gr = state.group !== 'all' && state.recordBy ? state.recordBy[state.group] : null;
    $('tmr-desc').textContent = state.group === 'all' ? 'Mỗi tiêu chí hiện tối đa ' + (tcfg.perGroup || T.P.perGroup) + ' mã điểm cao nhất. Bấm tên tiêu chí ở trên để xem riêng và đọc cách lọc.'
      : ((T.SETUPS.find((s) => s.id === state.group) || {}).desc || '') +
        (gr && gr.n >= 10 ? ' Trên ' + gr.lists + ' danh sách đã lưu trên máy này, mã của tiêu chí này đi ' + (gr.avg > 0 ? '+' : gr.avg < 0 ? '−' : '') + Math.abs(gr.avg * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '% trung bình ở phiên kế tiếp, ' + Math.round(gr.up * 100) + '% lượt tăng (' + gr.n + ' lượt, chưa trừ phí).' : '');
    const open = $('tmr-check').open;
    $('tmr-check').innerHTML = checkLine(groups);
    $('tmr-check').open = open;
    $('tmr-check').hidden = !state.check;
    const html = groups.map((g) => {
      const gr = state.recordBy && state.recordBy[g.id];
      const head = '<tr class="tmr-group"><th colspan="6">' + esc(g.label) +
        (g.total > g.picks.length ? ' <span class="dim">· ' + g.picks.length + '/' + g.total + ' mã</span>' : g.total ? ' <span class="dim">· ' + g.total + ' mã</span>' : '') +
        (gr && gr.n >= 10 ? ' <span class="dim tmr-grec" title="Các danh sách đã lưu trên máy này: mã của tiêu chí này đi trung bình bao nhiêu ở phiên kế tiếp, tỷ lệ lượt tăng (' + gr.n + ' lượt, chưa trừ phí)">· phiên sau TB ' + pct(gr.avg) + ', ' + Math.round(gr.up * 100) + '% tăng</span>' : '') + '</th></tr>';
      if (!g.picks.length) return head + '<tr class="tmr-none"><td colspan="6" class="state-msg is-empty">Phiên này chưa có mã nào đạt tiêu chí.</td></tr>';
      return head + g.picks.map((p) => {
        const cls = p.change > 0 ? 'up' : p.change < 0 ? 'down' : 'ref';
        const also = p.also.length ? ' <span class="dly-tag" title="Mã cũng đạt tiêu chí này">+ ' + esc(p.also.map((id) => LABEL[id]).join(', ')) + '</span>' : '';
        return '<tr class="dly-pick" tabindex="0" role="button" data-sym="' + esc(p.symbol) + '">' +
          '<td class="sym">' + esc(p.symbol) + mineTag(p.symbol) + '</td>' +
          '<td class="num ' + cls + '">' + num(p.price, 2) + '</td>' +
          '<td class="num">' + pct(p.change) + '</td>' +
          '<td class="dly-sector">' + esc(p.sector) + '</td>' +
          '<td class="num"><b>' + p.score + '</b></td>' +
          '<td class="dly-by"><span class="dly-tag dly-buy">' + esc(g.short) + '</span>' + also + restNote(p.symbol, state.res.t) + ' ' + esc(VST.daily.joinReasons(p.reasons)) + alertBtn(p) + '</td></tr>';
      }).join('');
    }).join('');
    $('tmr-picks').innerHTML = html || '<tr><td colspan="6" class="state-msg is-empty">Chưa có dữ liệu.</td></tr>';
    $('tmr-watch').disabled = !shownSymbols().length;
    if ($('tmr-alerts')) $('tmr-alerts').disabled = !shownSymbols().length;
  }

  // Kết quả kiểm chứng của các tiêu chí đang xem: dòng tóm tắt (bấm mở chi tiết, cách tính).
  function checkLine(groups) {
    const c = state.check;
    if (!c) return '';
    const short = [], long = [];
    groups.forEach((g) => {
      const r = c[g.id];
      if (!r || !r.trades) { short.push(esc(g.short) + ' chưa có lệnh'); long.push(esc(g.label) + ': chưa có lệnh đã đóng.'); return; }
      short.push(esc(g.short) + ' thắng ' + num(r.winRate * 100, 0) + '%, TB ' + pct(r.avgRet));
      long.push(esc(g.label) + ': ' + r.trades + ' lệnh đã đóng' + (r.open ? ' (+' + r.open + ' đang mở)' : '') + ', thắng ' + num(r.winRate * 100, 0) +
        '%, lãi TB mỗi lệnh ' + pct(r.avgRet) + (r.avgAlpha != null ? ', so với VN-Index cùng thời gian ' + pct(r.avgAlpha) : '') + '.');
    });
    return '<summary><b>Kiểm chứng ' + state.sessions + ' phiên gần đây:</b> ' + short.join(' · ') + '</summary>' +
      '<p>' + long.join('<br>') + '</p><p class="dim">Mua giá mở cửa phiên sau tín hiệu (+0,1% trượt giá), bán giá đóng cửa khi lãi ' + num(T.P.takeProfit * 100, 0) + '% / lỗ ' +
      num(T.P.stopLoss * 100, 0) + '% / giữ đủ ' + T.P.maxHold + ' phiên, sớm nhất T+2, đã trừ phí 0,15% mỗi chiều và thuế 0,1%, trên rổ mã thanh khoản hiện tại ' +
      '(kết quả có thể đẹp hơn thực tế). Mỗi tiêu chí một lệnh một lúc trên mỗi mã.</p>';
  }

  // ★ mã đã có trong Danh mục theo dõi, ● mã đang nắm theo Nhật ký lệnh (rê chuột xem giá vốn, lãi lỗ tạm tính).
  // Mã có trong bao nhiêu danh sách liền trước phiên đang xem (VST.tomorrow.streak, lịch sử HIST_KEY).
  let histCache = null;
  function histStreak(sym) {
    const T = VST.tomorrow;
    if (!T || !T.streak || !state.res || !state.res.t) return 0;
    if (!histCache || histCache.t !== state.res.t) histCache = { t: state.res.t, h: readHist() };
    return T.streak(histCache.h, state.res.t, sym);
  }
  // Câu tổng kết các danh sách đã lưu (VST.tomorrow.record), từ 3 danh sách trở lên.
  function recordText(r) {
    return r && r.lists >= 3 ? ' Tính chung ' + r.lists + ' danh sách đã lưu (' + r.n + ' lượt mã): phiên kế tiếp trung bình <b>' + pct(r.avg) + '</b>, ' + Math.round(r.up * 100) + '% lượt tăng.' : '';
  }
  function mineTag(sym) {
    const T = VST.tomorrow, k = histStreak(sym);
    const st = k >= 1 ? ' <span class="dly-tag tmr-streak" title="Cũng có trong ' + k + ' danh sách liền trước (tính các phiên có mở trang này trên máy)">' + (k + 1) + ' phiên liền</span>' : '';
    const WS = VST.watchStore, JH = VST.journalHolds;
    const w = WS && WS.list().indexOf(sym) >= 0, hb = JH && JH.get() && JH.badge(sym, null);
    return (w ? ' <i class="tmr-star" title="Đã có trong Danh mục theo dõi">★</i>' : '') +
      (hb ? ' <i class="wl-held ' + (hb.up ? 'up' : 'down') + '" title="' + esc(hb.tip) + '">●</i>' : '') + st;
  }

  // Đặt cảnh báo giá "vượt đỉnh nền" (danh sách chung 'vst.pricealerts.v1': khung web báo theo giá realtime ở mọi trang).
  const PA_KEY = 'vst.pricealerts.v1', PA_MAX = 50;
  function paList() { try { const v = JSON.parse(localStorage.getItem(PA_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function lvOf(p) { return p.level > 0 ? Math.round(p.level * 100) / 100 : 0; }
  function hasAlert(sym, v) { return paList().some((a) => a && a.symbol === sym && a.op === 'gte' && !a.firedAt && !(VST.priceAlerts && VST.priceAlerts.expired && VST.priceAlerts.expired(a)) && Math.abs(a.value - v) < 0.005); }
  function alertBtn(p) {
    const v = lvOf(p);
    if (!v || !/^[A-Z0-9]{3}$/.test(p.symbol)) return '';
    const on = hasAlert(p.symbol, v);
    return ' <button type="button" class="tmr-alert" data-alert="' + esc(p.symbol) + '" data-v="' + v + '"' + (on ? ' disabled' : '') + ' title="Đặt cảnh báo giá: báo (kèm âm báo) khi giá vượt đỉnh nền. Xem và sửa ở tab Cảnh báo.">' +
      (on ? 'Đã đặt báo vượt nền' : 'Báo khi vượt nền') + '</button>';
  }
  // Cảnh báo vượt nền chỉ còn ý nghĩa vài phiên: hết hạn sau 2 phiên tính từ phiên kế tiếp của danh sách (VST.priceAlerts.untilAfter).
  function alertUntil() {
    const PA = VST.priceAlerts, T = VST.tomorrow, res = state.res;
    if (!PA || !PA.untilAfter || !res || !res.t || !T.nextSession) return 0;
    return PA.untilAfter(2, T.nextSession(res.t) * 1000);
  }
  function newAlert(sym, v, now) {
    const un = alertUntil();
    return Object.assign({ id: sym + '-' + now, symbol: sym, op: 'gte', value: v, note: 'Vượt đỉnh nền (Mua gì ngày mai)', created: now, firedAt: 0, firedPrice: 0 }, un ? { until: un } : {});
  }
  // Đặt cảnh báo vượt nền cho mọi mã đang hiện chưa có cảnh báo cùng mức; ghi một lần, có Hoàn tác.
  function addAlertsAll() {
    const res = state.res;
    if (!res) return;
    const groups = state.group === 'all' ? res.groups : res.groups.filter((g) => g.id === state.group), picks = [];
    groups.forEach((g) => g.picks.forEach((p) => { if (!picks.some((x) => x.symbol === p.symbol)) picks.push(p); }));
    const list = paList(), now = Date.now(), added = [];
    let had = 0, full = 0;
    picks.forEach(function (p, i) {
      const v = lvOf(p);
      if (!v || !/^[A-Z0-9]{3}$/.test(p.symbol)) return;
      if (hasAlert(p.symbol, v)) { had++; return; }
      if (list.length >= PA_MAX) { full++; return; }
      const a = newAlert(p.symbol, v, now + i);
      list.unshift(a); added.push(a);
    });
    if (added.length) { try { localStorage.setItem(PA_KEY, JSON.stringify(list)); } catch (e) { $('tmr-note').textContent = 'Không lưu được cảnh báo (bộ nhớ trình duyệt đầy).'; return; } }
    try { if (added.length && window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* bỏ qua */ }
    const un = added[0] && added[0].until, parts = [];
    if (added.length) parts.push('Đã đặt ' + added.length + ' cảnh báo vượt nền: ' + added.map((a) => a.symbol).join(', ') + (un ? ', hết hạn sau phiên ' + fmtDay(Math.floor(un / 1000)) : '') + '.');
    if (had) parts.push(had + ' mã đã có cảnh báo cùng mức.');
    if (full) parts.push(full + ' mã chưa đặt được vì đã đủ ' + PA_MAX + ' cảnh báo.');
    if (!parts.length) parts.push('Không có mã nào có mức vượt nền để đặt cảnh báo.');
    $('tmr-note').innerHTML = esc(parts.join(' ')) + (added.length ? ' <button type="button" class="wl-undo" data-undo-alerts="' + esc(added.map((a) => a.id).join(',')) + '">Hoàn tác</button>' : '');
    renderTable();
  }
  function addAlert(b) {
    const sym = b.dataset.alert, v = +b.dataset.v, list = paList();
    if (!(v > 0) || hasAlert(sym, v)) { b.disabled = true; return; }
    if (list.length >= PA_MAX) { b.textContent = 'Đã đủ ' + PA_MAX + ' cảnh báo, xóa bớt ở tab Cảnh báo'; return; }
    const now = Date.now();
    list.unshift(newAlert(sym, v, now));
    try { localStorage.setItem(PA_KEY, JSON.stringify(list)); } catch (e) { b.textContent = 'Không lưu được'; return; }
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* bỏ qua */ }
    b.disabled = true;
    b.textContent = 'Đã đặt báo vượt nền';
  }
  function openSymbol(e) {
    const ab = e.target.closest('[data-alert]');
    if (ab) { e.stopPropagation(); addAlert(ab); return; }
    if (e.target.closest('button')) return;
    const tr = e.target.closest('tr[data-sym]');
    if (tr) VST.nav.open('overview.html?symbol=' + encodeURIComponent(tr.dataset.sym));
  }

  // ---------- Tiện ích ----------

  function readHist() { try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]') || []; } catch (e) { return []; } }
  function writeHist(h) { try { localStorage.setItem(HIST_KEY, JSON.stringify(h)); } catch (e) { /* đầy bộ nhớ */ } }
  function readPref() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function writePref(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) { /* đầy bộ nhớ */ } }
  function readStored(key) {
    try {
      const r = JSON.parse(localStorage.getItem(key) || 'null');
      return r && r.v === 2 && fresh(r.at, Date.now()) ? r : null;
    } catch (e) { return null; }
  }
  function writeStored(key, r) {
    try { localStorage.setItem(key, JSON.stringify(r)); } catch (e) { /* đầy bộ nhớ */ }
  }
  // Còn dùng được đến khi có phiên chốt (15:00 ngày thường) sau lúc lưu, tối đa 4 ngày (giống tab Hôm nay).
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
  function isoDay(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }
  function fmtDay(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  function weekday(t) {
    const wd = new Date((t + 7 * 3600) * 1000).getUTCDay();
    return wd === 0 ? 'Chủ nhật' : 'thứ ' + ['', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy'][wd];
  }
  function clock(d) { return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }); }
  function num(v, dig) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dig, maximumFractionDigits: dig }); }
  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
    const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'ref';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, 1) + '%</span>';
  }
  function progress(text, frac) {
    const box = $('tmr-progress');
    if (text == null) { box.hidden = true; return; }
    box.hidden = false;
    $('tmr-progress-text').textContent = text;
    $('tmr-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
  }
  function setStatus(kind, text) {
    const el = $('tmr-status');
    if (el) { el.className = 'sg-status ' + kind; el.textContent = text; }
  }
  function messageOf(err) {
    return err && err.message && (err.name === 'DataError' || err.name === 'Error')
      ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
});
