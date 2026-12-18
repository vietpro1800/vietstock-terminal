// Trang "Chiến lược hôm nay" (daily.html), 2 chế độ. Ngắn hạn: mỗi lần mở trang / F5 tìm nhóm ngành hút tiền trong phiên và
// báo mã đang nổ trong các nhóm đó (VST.daily.sectorFlow / burstPicks), kèm kiểm chứng 1 năm với luật giữ ngắn (tính 1 lần
// sau mỗi phiên đã chốt). Theo chiến lược: xếp hạng chiến lược theo hiệu suất 1 tuần / 1 tháng / 1 năm (tính 1 lần sau
// mỗi phiên đã chốt, lưu localStorage) và lọc 5–10 mã bằng các chiến lược đứng đầu mỗi lần mở trang / F5 (giá phiên
// đang chạy). Hàm thuần ở js/daily.js; chiến lược và bộ máy backtest dùng chung với Backtest (js/backtest.js) và Quant
// (js/quant.js). Chỉ chạy sau khi xác nhận đã đăng nhập.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config;
  const dcfg = cfg.daily;
  const bt = VST.backtest;
  const D = VST.daily;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const client = VST.auth.client;
  const $ = (id) => document.getElementById(id);
  const DAY = 86400;
  const RANK_KEY = 'vst.daily.rank.v1';
  const PREF_KEY = 'vst.daily.v1';
  const CHECK_KEY = 'vst.daily.short.v1';
  const SYMS_KEY = 'vst.daily.syms.v1';
  const sectorOf = (s) => (uni.info[s] && uni.info[s].sector) || '';
  const SOURCE_LABEL = { backtest: 'Backtest', library: 'Nổi tiếng', saved: 'Của bạn' };

  const source = new VST.VndirectSource({ batchSize: dcfg.batchSize });
  const snap = new VST.MarketSnapshotSource();

  const prefs = loadPrefs();
  const state = {
    sort: ['score', 'w', 'm', 'y'].indexOf(prefs.sort) >= 0 ? prefs.sort : 'score',
    mode: prefs.mode === 'long' ? 'long' : 'short',
    pending: false,
    showAll: false,
    strats: [],        // định nghĩa chiến lược (VST.daily.strategies)
    rank: null,        // { at, day, rows, symbols, bench }
    busy: false,
    timer: 0,
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'daily');
  $('notice-close').addEventListener('click', () => { $('notice').hidden = true; });
  $('dly-refresh').addEventListener('click', () => refresh(false));
  $('dly-rerank').addEventListener('click', () => refresh(true));
  $('dly-more').addEventListener('click', () => { state.showAll = !state.showAll; renderRank(); });
  $('dly-sort').querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => { state.sort = b.dataset.v; savePrefs(); renderRank(); });
  });
  $('dly-mode').querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.v === state.mode) return;
      state.mode = b.dataset.v;
      savePrefs();
      showMode();
      if (state.busy) state.pending = true; else refresh(false);
    });
  });
  ['dly-picks', 'dly-burst'].forEach((id) => {
    $(id).addEventListener('click', openSymbol);
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') openSymbol(e); });
  });
  showMode();

  start();

  async function start() {
    state.strats = D.strategies(await loadSaved());
    const cached = readRank();
    if (cached) { state.rank = cached; renderRank(); }
    const chk = readStored(CHECK_KEY);
    if (chk) renderCheck(chk);
    await refresh(false);
    // Trong giờ giao dịch tự lọc lại định kỳ khi trang đang hiện.
    state.timer = setInterval(() => {
      if (!document.hidden && liveNow() && !state.busy) refresh(false);
    }, dcfg.refreshMs);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && liveNow() && !state.busy && Date.now() - (state.lastPick || 0) > dcfg.refreshMs) refresh(false);
    });
  }

  // ---------- Luồng chính ----------

  // force: tính lại bảng xếp hạng dù đã có bản trong ngày.
  async function refresh(force) {
    if (state.busy) return;
    state.busy = true;
    setButtons(true);
    $('notice').hidden = true;
    try {
      const now = Math.floor(Date.now() / 1000);
      if (state.mode === 'short') {
        await runShort(now, force);
        setStatus('ok', liveNow() ? 'Đã lọc lúc ' + clock(new Date()) : 'Đã cập nhật');
        return;
      }
      let rank = force ? null : readRank();
      const missing = rank ? state.strats.filter((s) => !rank.rows.some((r) => r.id === s.id)) : [];
      if (!rank || missing.length) {
        rank = await buildRank(now, rank, missing);
        state.rank = rank;
        writeRank(rank);
        renderRank();
      } else if (!state.rank) {
        state.rank = rank;
        renderRank();
      }
      await runPicks(now);
      setStatus('ok', liveNow() ? 'Đã lọc lúc ' + clock(new Date()) : 'Đã cập nhật');
    } catch (e) {
      showNotice(messageOf(e));
      setStatus('error', 'Lỗi');
    } finally {
      state.busy = false;
      setButtons(false);
      progress(null);
      if (state.pending) { state.pending = false; refresh(false); }
    }
  }

  // Ngắn hạn: nhóm hút tiền + mã nổ trên nến có phiên đang chạy; kiểm chứng 1 năm trên nến đã chốt (lưu đến phiên sau).
  async function runShort(now, force) {
    setStatus('loading', 'Đang tìm nhóm hút tiền…');
    const symbols = await shortSymbols(now, force);
    const loaded = await loadBars(symbols, dcfg.pickDays, 'Tải giá mới nhất');
    const syms = Object.keys(loaded);
    if (syms.length < 20) throw new Error('Không tải đủ dữ liệu giá. Thử lại sau ít phút.');
    const bars = {};
    let live = false, lastT = 0;
    syms.forEach((s) => {
      const p = D.projectToday(loaded[s], now, dcfg.minSessionFrac);
      bars[s] = p.bars;
      if (p.live) live = true;
      lastT = Math.max(lastT, p.bars[p.bars.length - 1].time);
    });
    const data = { symbols: syms, bars: bars };
    const flow = D.sectorFlow(data, sectorOf, lastT);
    const res = D.burstPicks(data, sectorOf, flow, { max: dcfg.maxPicks, min: dcfg.minPicks });
    state.lastPick = Date.now();
    renderFlow(flow, lastT, live);
    renderBurst(res, live, syms.length);

    let chk = force ? null : readStored(CHECK_KEY);
    if (!chk) {
      setStatus('loading', 'Đang kiểm chứng…');
      progress('Đang kiểm chứng cách lọc trên 1 năm…', 0.5);
      await tick();
      const done = {};
      let doneT = 0;
      syms.forEach((s) => {
        done[s] = D.completedBars(loaded[s], now);
        if (done[s].length) doneT = Math.max(doneT, done[s][done[s].length - 1].time);
      });
      const check = D.shortCheck({ symbols: syms, bars: done }, sectorOf, { start: doneT - 365 * DAY });
      chk = { v: 1, at: Date.now(), lastT: doneT, n: syms.length, check: check };
      writeStored(CHECK_KEY, chk);
    }
    renderCheck(chk);
  }

  // Rổ mã cho chế độ Ngắn hạn (lọc sơ theo GTGD phiên gần nhất), dùng lại tới phiên sau.
  async function shortSymbols(now, force) {
    const c = force ? null : readStored(SYMS_KEY);
    if (c && Array.isArray(c.list) && c.list.length) return c.list;
    const list = await candidateSymbols(now);
    writeStored(SYMS_KEY, { v: 1, at: Date.now(), list: list });
    return list;
  }

  // Xếp hạng: rổ mã thanh khoản (lọc sơ bằng giá trị giao dịch phiên gần nhất), nến ngày ~2 năm, chạy mọi chiến lược
  // trên 1 năm gần nhất bằng các phiên đã chốt. prev + only: chỉ chạy thêm các chiến lược mới (vd. vừa lưu ở Quant).
  async function buildRank(now, prev, only) {
    setStatus('loading', 'Đang xếp hạng chiến lược…');
    const symbols = prev && only.length ? prev.symbols : await candidateSymbols(now);
    const loaded = await loadBars(symbols.concat(['VNINDEX']), dcfg.rankDays, 'Tải giá để xếp hạng');
    const index = loaded.VNINDEX ? D.completedBars(loaded.VNINDEX, now) : null;
    delete loaded.VNINDEX;
    const bars = {};
    Object.keys(loaded).forEach((s) => { bars[s] = D.completedBars(loaded[s], now); });
    const liquid = D.liquidSymbols(bars, D.PORTFOLIO.minValue, 120);
    if (liquid.length < 10) throw new Error('Không tải đủ dữ liệu giá để xếp hạng chiến lược. Thử lại sau ít phút.');
    let lastT = 0;
    liquid.forEach((s) => { lastT = Math.max(lastT, bars[s][bars[s].length - 1].time); });
    const startT = lastT - 365 * DAY;
    const data = { symbols: liquid, bars: bars, index: index };
    const list = prev && only.length ? only : state.strats;
    const rows = prev && only.length ? prev.rows.filter((r) => state.strats.some((s) => s.id === r.id)) : [];
    for (let k = 0; k < list.length; k++) {
      progress('Đang chạy chiến lược ' + (k + 1) + '/' + list.length + ': ' + list[k].name, (k + 1) / list.length);
      await tick();
      rows.push(D.evaluate(list[k], data, { start: startT, costs: bt.DEFAULT_COSTS }));
    }
    let bench = prev && only.length ? prev.bench : null;
    if (!bench && index) {
      const eq = index.filter((b) => b.time >= startT).map((b) => ({ time: b.time, value: b.close }));
      bench = D.windowReturns(eq);
    }
    return { v: 1, at: Date.now(), day: D.vnDay(lastT), lastT: lastT, rows: D.rank(rows), symbols: liquid, bench: bench };
  }

  // Lọc sơ: mã có giá trị giao dịch phiên gần nhất ≥ dcfg.prefilterValue (1 lệnh mỗi sàn). Không lấy được thì dùng HOSE + HNX.
  async function candidateSymbols(now) {
    progress('Đang lấy danh sách mã thanh khoản…', 0);
    for (let k = 0; k < 7; k++) {
      const date = isoDay(now - k * DAY);
      let res;
      try { res = await snap.getDay(date); } catch (e) { break; }
      const rows = Object.keys(res.rows).map((s) => res.rows[s]);
      if (!rows.length) continue;
      const list = rows.filter((r) => r.value >= dcfg.prefilterValue && uni.info[r.symbol]).map((r) => r.symbol);
      if (list.length >= 50) return list;
    }
    return uni.all.filter((s) => uni.info[s].exchange !== 'upcom');
  }

  async function runPicks(now) {
    const rank = state.rank;
    if (!rank) return;
    setStatus('loading', 'Đang lọc mã…');
    const loaded = await loadBars(rank.symbols.concat(['VNINDEX']), dcfg.pickDays, 'Tải giá mới nhất');
    const index = loaded.VNINDEX || null;
    delete loaded.VNINDEX;
    const bars = {};
    let live = false;
    Object.keys(loaded).forEach((s) => {
      const p = D.projectToday(loaded[s], now, dcfg.minSessionFrac);
      bars[s] = p.bars;
      if (p.live) live = true;
    });
    const byId = {};
    state.strats.forEach((s) => { byId[s.id] = s; });
    const top = rank.rows.filter((r) => r.score != null && byId[r.id] && byId[r.id].kind === 'signal')
      .map((r) => Object.assign({}, byId[r.id], { score: r.score }));
    const res = D.picks(top, { symbols: Object.keys(bars), bars: bars, index: index },
      { max: dcfg.maxPicks, min: dcfg.minPicks, freshMax: dcfg.freshMax, use: dcfg.useStrategies });
    state.lastPick = Date.now();
    renderPicks(res, live, Object.keys(bars).length, top);
  }

  // Nến ngày nhiều mã; trả về { mã: nến } (bỏ mã lỗi).
  async function loadBars(symbols, days, label) {
    progress(label + '…', 0);
    const res = await source.getHistoryBatch(symbols, { label: 'Ngày', resolution: 'D', days: days }, (done, total) => {
      progress(label + ': ' + done + '/' + total + ' mã', done / total);
    });
    const out = {};
    symbols.forEach((s) => { if (res[s] && res[s].bars && res[s].bars.length) out[s] = res[s].bars; });
    return out;
  }

  async function loadSaved() {
    try {
      const res = await client.from('quant_strategies').select('id, name, config').order('created_at', { ascending: false });
      if (res.error) throw res.error;
      return (res.data || []).map((r) => ({ id: r.id, name: r.name, config: r.config }));
    } catch (e) {
      try {
        const arr = JSON.parse(localStorage.getItem('vst.quant.saved.v1') || '[]');
        return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.config) : [];
      } catch (e2) { return []; }
    }
  }

  // ---------- Hiển thị ----------

  function renderRank() {
    const rank = state.rank;
    if (!rank) return;
    const byId = {};
    state.strats.forEach((s) => { byId[s.id] = s; });
    const rows = rank.rows.filter((r) => byId[r.id]);
    const ok = rows.filter((r) => r.score != null);
    const key = state.sort;
    const sorted = key === 'score' ? ok.slice() : ok.slice().sort((a, b) => (b.ret[key] == null ? -Infinity : b.ret[key]) - (a.ret[key] == null ? -Infinity : a.ret[key]));
    const shown = state.showAll ? sorted : sorted.slice(0, dcfg.rankShown);
    $('dly-sort').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === key));
    $('dly-rank-note').textContent = 'Tính đến phiên ' + fmtDay(rank.lastT) + ' trên ' + rank.symbols.length +
      ' mã có giá trị giao dịch TB 20 phiên từ 5 tỷ đồng. ' + ok.length + ' chiến lược có giao dịch' +
      (rows.length > ok.length ? ', ' + (rows.length - ok.length) + ' chiến lược không có lệnh nào trong năm' : '') + '.';
    const bench = rank.bench ? '<tr class="dly-bench"><td></td><td>VN-Index (để so sánh)</td>' +
      D.WINDOWS.map((w) => '<td class="num">' + pct(rank.bench[w.key]) + '</td>').join('') + '<td class="num">—</td><td class="num">—</td><td class="num">—</td></tr>' : '';
    $('dly-rank').innerHTML = bench + shown.map((r) => {
      const st = byId[r.id];
      const pos = ok.indexOf(r) + 1;
      return '<tr' + (pos <= dcfg.useStrategies && st.kind === 'signal' ? ' class="dly-top"' : '') + '><td class="num">' + pos + '</td>' +
        '<td class="dly-name"><span>' + esc(st.name) + '</span> <span class="dly-tag dly-src-' + st.source + '">' + SOURCE_LABEL[st.source] + '</span>' +
        (st.kind === 'factor' ? ' <span class="dly-tag" title="Đổi danh mục hằng tháng, không có tín hiệu từng phiên nên không dùng để lọc mã">Xoay tháng</span>' : '') +
        (r.steady ? ' <span class="dly-tag dly-steady" title="Lãi ở cả 3 khung 1 tuần, 1 tháng, 1 năm">Đều</span>' : '') + '</td>' +
        D.WINDOWS.map((w) => '<td class="num">' + pct(r.ret[w.key]) + '</td>').join('') +
        '<td class="num">' + (r.winRate == null ? '—' : num(r.winRate * 100, 0) + '%') + '</td>' +
        '<td class="num">' + (r.maxDrawdown == null ? '—' : '<span class="down">−' + num(r.maxDrawdown * 100, 1) + '%</span>') + '</td>' +
        '<td class="num"><b>' + num(r.score, 0) + '</b></td></tr>';
    }).join('');
    $('dly-more').hidden = sorted.length <= dcfg.rankShown;
    $('dly-more').textContent = state.showAll ? 'Thu gọn' : 'Xem cả ' + sorted.length + ' chiến lược';
  }

  function renderPicks(res, live, scanned, top) {
    const byId = {};
    state.strats.forEach((s) => { byId[s.id] = s; });
    const usedNames = res.used.map((id) => byId[id] ? byId[id].name : id);
    $('dly-picks-note').textContent = 'Lọc lúc ' + clock(new Date()) + ' trên ' + scanned + ' mã bằng ' + res.used.length +
      ' chiến lược đứng đầu: ' + usedNames.join(', ') + '. ' +
      (live ? 'Phiên đang diễn ra: giá là giá mới nhất, khối lượng đã quy ra ước tính cả phiên.' : 'Theo giá đóng cửa phiên gần nhất.');
    if (!top.length) {
      $('dly-picks').innerHTML = '<tr><td colspan="6" class="state-msg is-empty">Chưa có chiến lược nào đủ dữ liệu để lọc mã.</td></tr>';
      return;
    }
    if (!res.picks.length) {
      $('dly-picks').innerHTML = '<tr><td colspan="6" class="state-msg is-empty">Hôm nay chưa có mã nào vừa có tín hiệu mua theo các chiến lược đứng đầu.</td></tr>';
      return;
    }
    $('dly-picks').innerHTML = res.picks.map((p) => {
      const fresh = p.fresh === 1 ? '<span class="dly-tag dly-new">Mới hôm nay</span>' : '<span class="dly-tag">' + p.fresh + ' phiên</span>';
      const cls = p.change > 0 ? 'up' : p.change < 0 ? 'down' : 'ref';
      return '<tr class="dly-pick" tabindex="0" role="button" data-sym="' + esc(p.symbol) + '">' +
        '<td class="sym">' + esc(p.symbol) + '</td>' +
        '<td class="num ' + cls + '">' + num(p.price, 2) + '</td>' +
        '<td class="num ' + cls + '">' + pct(p.change) + '</td>' +
        '<td class="num">' + (p.volRatio == null ? '—' : num(p.volRatio, 1) + ' lần') + '</td>' +
        '<td>' + fresh + '</td>' +
        '<td class="dly-by">' + p.strategies.map((id) => esc(byId[id] ? byId[id].name : id)).join(', ') + '</td></tr>';
    }).join('');
  }

  function showMode() {
    $('dly-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === state.mode));
    $('dly-short').hidden = state.mode !== 'short';
    $('dly-long').hidden = state.mode !== 'long';
  }

  function renderFlow(flow, lastT, live) {
    const rows = flow.rows.filter((r) => r.n >= D.SHORT.sectorMinSymbols);
    $('dly-flow-note').textContent = 'Phiên ' + fmtDay(lastT) + (live ? ' (đang diễn ra, giá trị giao dịch đã quy ra ước tính cả phiên)' : '') +
      '. ' + (flow.hot.length ? 'Nhóm hút tiền: ' + flow.hot.join(', ') + '.' : 'Chưa có nhóm nào vừa hút tiền hơn bình thường vừa tăng giá.');
    if (!rows.length) {
      $('dly-flow').innerHTML = '<tr><td colspan="4" class="state-msg is-empty">Chưa có dữ liệu phiên này.</td></tr>';
      return;
    }
    $('dly-flow').innerHTML = rows.map((r) => '<tr' + (flow.hot.indexOf(r.sector) >= 0 ? ' class="dly-hot"' : '') + '>' +
      '<td>' + esc(r.sector) + '</td>' +
      '<td class="num">' + num(r.ratio, 2) + ' lần</td>' +
      '<td class="num">' + pct(r.change) + '</td>' +
      '<td class="num">' + r.up + '/' + r.n + '</td></tr>').join('');
  }

  function renderBurst(res, live, scanned) {
    $('dly-burst-note').textContent = 'Lọc lúc ' + clock(new Date()) + ' trên ' + scanned + ' mã. ' +
      (live ? 'Phiên đang diễn ra: giá mới nhất, khối lượng và giá trị giao dịch đã quy ra ước tính cả phiên.' : 'Theo giá đóng cửa phiên gần nhất.') +
      (res.extra.length ? ' Lấy thêm ở nhóm ' + res.extra.join(', ') + ' vì nhóm hút tiền chưa đủ 5 mã.' : '');
    if (!res.picks.length) {
      $('dly-burst').innerHTML = '<tr><td colspan="7" class="state-msg is-empty">Chưa có mã nào đang nổ trong các nhóm đang tăng. Bấm Lọc lại sau ít phút.</td></tr>';
      return;
    }
    $('dly-burst').innerHTML = res.picks.map((p) => {
      const cls = p.change > 0 ? 'up' : p.change < 0 ? 'down' : 'ref';
      const tag = p.breakout ? '<span class="dly-tag dly-new">Vượt đỉnh 20 phiên</span>' : '<span class="dly-tag">Tăng mạnh</span>';
      return '<tr class="dly-pick" tabindex="0" role="button" data-sym="' + esc(p.symbol) + '">' +
        '<td class="sym">' + esc(p.symbol) + '</td>' +
        '<td class="dly-by">' + esc(p.sector) + (p.extra ? ' <span class="dly-tag">Nhóm thêm</span>' : '') + '</td>' +
        '<td class="num ' + cls + '">' + num(p.price, 2) + '</td>' +
        '<td class="num">' + pct(p.change) + '</td>' +
        '<td class="num">' + num(p.volRatio, 1) + ' lần</td>' +
        '<td class="num">' + num(p.value / 1e9, 0) + '</td>' +
        '<td>' + tag + '</td></tr>';
    }).join('');
  }

  function renderCheck(chk) {
    const c = chk.check;
    $('dly-check-note').textContent = 'Tính đến phiên ' + fmtDay(chk.lastT) + ' trên ' + chk.n + ' mã.';
    const cell = (x) => x.trades ? pct(x.avgRet) + '<br><span class="dim small">' +
      (x.winRate == null ? '' : 'thắng ' + num(x.winRate * 100, 0) + '% · ') + x.trades + ' lệnh</span>' : '<span class="dim">Không có lệnh</span>';
    const row = (name, x, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="dly-name">' + name + '</td>' +
      D.WINDOWS.map((w) => '<td class="num">' + cell(x[w.key]) + '</td>').join('') + '</tr>';
    $('dly-check').innerHTML = row('Nổ trong nhóm hút tiền (đang dùng)', c.hot, 'dly-top') + row('Nổ ở mọi nhóm ngành (để so sánh)', c.all, '');
  }

  function openSymbol(e) {
    const tr = e.target.closest('tr[data-sym]');
    if (tr) VST.nav.open('overview.html?symbol=' + encodeURIComponent(tr.dataset.sym));
  }

  // ---------- Lưu trữ ----------

  // Bảng xếp hạng còn dùng được tới khi có phiên mới chốt (15:00 ngày làm việc kế tiếp sau lúc tính).
  function readRank() {
    try {
      const r = JSON.parse(localStorage.getItem(RANK_KEY) || 'null');
      if (!r || r.v !== 1 || !Array.isArray(r.rows) || !Array.isArray(r.symbols)) return null;
      return rankFresh(r.at, Date.now()) ? r : null;
    } catch (e) { return null; }
  }
  function writeRank(r) {
    try { localStorage.setItem(RANK_KEY, JSON.stringify(r)); } catch (e) { /* đầy bộ nhớ */ }
  }
  function readStored(key) {
    try {
      const r = JSON.parse(localStorage.getItem(key) || 'null');
      return r && r.v === 1 && rankFresh(r.at, Date.now()) ? r : null;
    } catch (e) { return null; }
  }
  function writeStored(key, r) {
    try { localStorage.setItem(key, JSON.stringify(r)); } catch (e) { /* đầy bộ nhớ */ }
  }
  function rankFresh(at, nowMs) {
    if (!(at > 0) || nowMs - at > 4 * DAY * 1000) return false;
    const VN = 7 * 3600000, dayMs = DAY * 1000;
    for (let d = Math.floor((at + VN) / dayMs); d <= Math.floor((nowMs + VN) / dayMs); d++) {
      const wd = new Date(d * dayMs).getUTCDay();
      const close = d * dayMs - VN + 15 * 3600000;
      if (wd >= 1 && wd <= 5 && close > at && close <= nowMs) return false;
    }
    return true;
  }
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ sort: state.sort, mode: state.mode })); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Tiện ích ----------

  function liveNow() {
    const now = Math.floor(Date.now() / 1000);
    const d = new Date((now + 7 * 3600) * 1000);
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
  function tick() { return new Promise((r) => setTimeout(r, 0)); }
  function progress(text, frac) {
    const box = $('dly-progress');
    if (text == null) { box.hidden = true; return; }
    box.hidden = false;
    $('dly-progress-text').textContent = text;
    $('dly-progress-bar').style.width = Math.round((frac || 0) * 100) + '%';
  }
  function setButtons(dis) { $('dly-refresh').disabled = dis; $('dly-rerank').disabled = dis; }
  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function messageOf(err) {
    return err && err.message && (err.name === 'DataError' || err.name === 'QuantError' || err.name === 'Error')
      ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }
});
