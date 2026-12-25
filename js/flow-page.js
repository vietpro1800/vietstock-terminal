// Bản đồ dòng tiền theo ngành (heatmap.html, chế độ "Dòng tiền ngành", mặc định). Chế độ "Từng mã" = bản đồ nhiệt cũ (js/heatmap-page.js).
//   Ô ngành: diện tích = GTGD khớp lệnh trong phiên, màu = % thay đổi bình quân theo GTGD; bấm ngành → các mã trong ngành.
//   Khối ngoại theo ngành: mua − bán ròng (realtime SSI trong phiên, VNDirect /v4/foreigns cho phiên đã xong).
//   Tiền đang vào: GTGD tăng thêm từng ngành trong `windowMin` phút trước mốc đang xem.
//   Phát lại phiên 9:15–14:45: nến 1 phút VNDirect của các mã (GTGD ước = KL × giá đóng cửa từng phút) + giá realtime nối tiếp;
//   khối ngoại theo giờ chỉ có ở các phút trang đã mở (ghi localStorage `flow.recKey`).
// Không có tự doanh: chưa có nguồn công khai đáng tin cho tự doanh theo mã trong phiên.

// Nút chọn chế độ dùng chung cho 2 phần của trang. when(id) → Promise xong khi chế độ được mở lần đầu.
VST.hmTab = (function () {
  const shown = {}, waiters = {}, listeners = [];
  let cur = null;
  return {
    current: function () { return cur; },
    when: function (id) {
      if (shown[id]) return Promise.resolve();
      return new Promise(function (r) { (waiters[id] = waiters[id] || []).push(r); });
    },
    show: function (id) {
      cur = id;
      listeners.forEach(function (fn) { fn(id); });
      if (!shown[id]) {
        shown[id] = true;
        (waiters[id] || []).forEach(function (r) { r(); });
        waiters[id] = [];
      }
    },
    onChange: function (fn) { listeners.push(fn); },
  };
})();

VST.auth.guard().then(function (ctx) {
  if (!ctx) return;
  const cfg = VST.config.flow;
  const hcfg = VST.config.heatmap;
  const F = VST.flow;
  const hm = VST.heatmap;
  const uni = VST.universe;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.flow.v1';
  const EX_LABEL = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

  // Đổi nguồn dữ liệu tại đây (cùng lớp với dashboard).
  const source = new VST.VndirectSource({ batchSize: cfg.batchSize });
  const snapSrc = new VST.MarketSnapshotSource();
  const foreignSrc = new VST.ForeignSource();
  const feed = new VST.SsiBoardFeed();

  const prefs = loadPrefs();
  const state = {
    view: prefs.view === 'stock' ? 'stock' : 'flow',
    scope: cfg.scopes.some((s) => s.id === prefs.scope) ? prefs.scope : cfg.defaultScope,
    live: false,      // phiên hôm nay đang diễn ra (nhận giá realtime)
    day: null,        // dayKey phiên đang xem
    date: '', prevDate: '',
    syms: [],
    ref: {},          // mã → giá tham chiếu
    fin: null,        // giá cả sàn chốt của phiên (phiên đã xong) hoặc null
    ser: {},          // mã → chuỗi theo mốc (VST.flow.series)
    quote: {},        // mã → tin realtime gần nhất
    fday: null,       // khối ngoại từng mã của phiên đã xong
    rec: loadRec(),
    pos: null,        // mốc đang phát lại (null = mới nhất)
    sector: null,     // ngành đang phóng to
    loading: false, barsDone: 0, barsTotal: 0,
    token: 0,
    timer: null, playTimer: null, recAt: -1,
    lastStatus: null,
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'heatmap');
  VST.hmTab.onChange(onMode);
  buildControls();
  const q = new URLSearchParams(location.search).get('view');
  setMode(q === 'stock' || q === 'flow' ? q : state.view, true);
  // Trong phiên: thanh thời gian tiến theo phút kể cả khi chưa có tin giá mới.
  setInterval(function () { if (state.live && !document.hidden) schedule(); }, 30000);

  // ---------- Chế độ ----------

  function setMode(id, first) {
    state.view = id;
    if (!first) savePrefs();
    VST.hmTab.show(id);
  }

  function onMode(id) {
    $('mf').hidden = id !== 'flow';
    $('hm').hidden = id !== 'stock';
    document.querySelectorAll('[data-hm-mode] button').forEach(function (b) {
      const on = b.dataset.v === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
    if (id === 'flow') {
      if (!state.day && !state.loading) load();
      else if (state.lastStatus) setStatus(state.lastStatus[0], state.lastStatus[1]);
      requestAnimationFrame(render);
    }
  }

  // ---------- Điều khiển ----------

  function buildControls() {
    document.querySelectorAll('[data-hm-mode]').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        const b = e.target.closest('button[data-v]');
        if (b && b.dataset.v !== state.view) setMode(b.dataset.v);
      });
    });
    $('mf-scope').innerHTML = cfg.scopes.map((s) => '<option value="' + s.id + '">' + esc(s.label) + '</option>').join('');
    $('mf-scope').value = state.scope;
    $('mf-scope').addEventListener('change', function () {
      state.scope = this.value;
      state.sector = null;
      savePrefs();
      load();
    });
    $('mf-reload').addEventListener('click', function () { load(); });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });

    const map = $('mf-map');
    map.addEventListener('click', function (e) {
      const t = e.target.closest('[data-sec], [data-sym]');
      if (!t) { hideTip(); return; }
      if (t.dataset.sec) { hideTip(); setSector(t.dataset.sec); return; }
      if (canHover) VST.nav.open(chartUrl(t.dataset.sym));
      else showTip(t, null);
    });
    if (canHover) {
      map.addEventListener('mousemove', function (e) {
        const t = e.target.closest('[data-sec], [data-sym]');
        if (t) showTip(t, e); else hideTip();
      });
      map.addEventListener('mouseleave', hideTip);
    }
    document.addEventListener('click', function (e) { if (!e.target.closest('#mf-map, #mf-tip')) hideTip(); });
    $('mf-back').addEventListener('click', function () { setSector(null); });
    $('mf-foreign').addEventListener('click', function (e) {
      const b = e.target.closest('[data-sec]');
      if (b) setSector(b.dataset.sec === state.sector ? null : b.dataset.sec);
    });
    $('mf-hot').addEventListener('click', function (e) {
      const b = e.target.closest('[data-sec]');
      if (b) setSector(b.dataset.sec === state.sector ? null : b.dataset.sec);
    });

    // Phát lại phiên.
    const range = $('mf-range');
    range.max = F.N - 1;
    range.addEventListener('input', function () {
      stopPlay();
      const v = +this.value;
      state.pos = v >= maxPos() ? null : v;
      render();
    });
    $('mf-play').addEventListener('click', function () { if (state.playTimer) stopPlay(); else startPlay(); });
    $('mf-now').addEventListener('click', function () { stopPlay(); state.pos = null; render(); });
    $('mf-spark').addEventListener('click', function (e) {
      const r = this.getBoundingClientRect();
      if (!r.width) return;
      stopPlay();
      const v = Math.round((e.clientX - r.left) / r.width * (F.N - 1));
      state.pos = v >= maxPos() ? null : Math.max(0, v);
      render();
    });

    if (window.ResizeObserver) {
      let t = null, key = '';
      new ResizeObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () {
          const k = map.clientWidth + 'x' + map.clientHeight;
          if (k !== key) { key = k; renderMap(); }
        }, 120);
      }).observe(map);
    } else {
      window.addEventListener('resize', renderMap);
    }
  }

  function setSector(name) {
    state.sector = name || null;
    hideTip();
    render();
  }

  // Mốc xa nhất có thể xem: phiên đang chạy = phút hiện tại, phiên đã xong = cuối phiên.
  function maxPos() {
    if (!state.live) return F.N - 1;
    return F.indexOfTime(Date.now() / 1000);
  }
  function curPos() { return state.pos == null ? maxPos() : Math.min(state.pos, maxPos()); }

  function startPlay() {
    if (state.pos == null || state.pos >= maxPos()) state.pos = 0;
    $('mf-play').textContent = '❚❚';
    $('mf-play').setAttribute('aria-label', 'Tạm dừng phát lại');
    state.playTimer = setInterval(function () {
      const next = (state.pos == null ? 0 : state.pos) + 1;
      if (next >= maxPos()) { state.pos = null; stopPlay(); }
      else state.pos = next;
      render();
    }, cfg.playMs);
  }

  function stopPlay() {
    clearInterval(state.playTimer);
    state.playTimer = null;
    $('mf-play').textContent = '▶';
    $('mf-play').setAttribute('aria-label', 'Phát lại phiên');
  }

  function scopeSymbols() {
    if (state.scope === 'all') return uni.all;
    return uni.all.filter((s) => uni.info[s].exchange === state.scope);
  }

  // ---------- Dữ liệu ----------

  async function load() {
    const token = ++state.token;
    stopPlay();
    feed.watch([], null, null);
    Object.assign(state, { day: null, syms: [], ref: {}, fin: null, ser: {}, quote: {}, fday: null, fwait: true, pos: null, loading: true, barsDone: 0, barsTotal: 0 });
    $('mf-reload').disabled = true;
    $('mf-loading').hidden = false;
    $('mf-progress-text').textContent = 'Đang tìm phiên giao dịch…';
    $('mf-progress-bar').style.width = '0%';
    setStatus('loading', 'Đang tải dữ liệu…');
    try {
      // Phiên đang xem = nến ngày cuối của VN-Index (trong phiên có nến hôm nay).
      const now = Date.now() / 1000;
      const ix = (await source.getHistoryRange('VNINDEX', now - 25 * 86400, now + 3600, 'D')).filter((b) => b.close > 0);
      if (ix.length < 2) throw new Error('ix');
      if (token !== state.token) return;
      const last = ix[ix.length - 1], prev = ix[ix.length - 2];
      state.day = F.dayKey(last.time);
      state.date = dateOf(last.time);
      state.prevDate = dateOf(prev.time);
      const m = F.minuteOfDay(now);
      state.live = state.day === F.dayKey(now) && m >= 8 * 60 + 45 && m < 15 * 60;

      // Giá cả sàn: phiên đã xong lấy số chốt của phiên; trong phiên (hoặc nguồn chưa chốt) lấy phiên trước làm tham chiếu.
      $('mf-progress-text').textContent = 'Đang tải giá cả sàn…';
      let base = null;
      if (!state.live) {
        try {
          const d = await snapSrc.getDay(state.date);
          if (Object.keys(d.rows).length) { state.fin = d.rows; base = d.rows; }
        } catch (e) { /* thử phiên trước */ }
      }
      let prevRows = null;
      if (!base) {
        prevRows = (await snapSrc.getDay(state.prevDate)).rows;
        base = prevRows;
      }
      if (token !== state.token) return;
      // Mã HNX nghỉ 24, 25/12/2026 để chuyển sàn: phiên nghỉ thì bỏ; phiên 28/12 lấy GTGD phiên 23/12 (lastValue) để xếp thanh khoản.
      const X = VST.exchanges;
      const liq = (s) => { const r = base[s]; return !r || (X && X.halted(s, state.date)) ? 0 : r.halted ? r.lastValue || 0 : r.value || 0; };
      const syms = scopeSymbols().filter((s) => liq(s) > 0)
        .sort((a, b) => liq(b) - liq(a)).slice(0, cfg.symbols);
      if (!syms.length) throw new Error('empty');
      state.syms = syms;
      syms.forEach(function (s) {
        const r = base[s];
        state.ref[s] = state.fin ? r.ref || r.close : r.close;
      });
      state.loading = true;
      if (state.live) feed.watch(syms, onQuote, onFeedStatus);
      $('mf-loading').hidden = true; // bản đồ vẽ ngay; diễn biến trong phiên tải dần (tiến độ ở dòng tóm tắt)
      render();
      // Khối ngoại phiên đã xong (từng mã).
      if (!state.live) {
        foreignSrc.getDaySymbols(state.date).then(function (f) {
          if (token !== state.token) return;
          state.fwait = false;
          state.fday = Object.keys(f).length ? f : null;
          render();
        }, function () { // không có khối ngoại
          if (token !== state.token) return;
          state.fwait = false;
          render();
        });
      }
      await loadBars(token);
      if (token !== state.token) return;
      state.loading = false;
      $('notice').hidden = true;
      if (!state.live) setStatus('ok', 'Phiên ' + shortDate(state.date) + (state.fin ? '' : ' · chưa có số chốt'));
      render();
    } catch (err) {
      if (token !== state.token) return;
      state.loading = false;
      state.fwait = false;
      showNotice(messageOf(err));
      setStatus('error', 'Lỗi tải dữ liệu');
      render();
    } finally {
      if (token === state.token) {
        $('mf-loading').hidden = true;
        $('mf-reload').disabled = false;
      }
    }
  }

  // Nến 1 phút của phiên cho mọi mã (hàng đợi `batchSize` request song song); vẽ lại dần khi có thêm mã.
  async function loadBars(token) {
    const syms = state.syms.slice();
    const t0 = dayStart(state.day);
    const from = t0 + 8 * 3600 + 30 * 60, to = t0 + 15 * 3600 + 10 * 60;
    state.barsTotal = syms.length;
    state.barsDone = 0;
    let next = 0, lastPaint = 0;
    const worker = async function () {
      while (next < syms.length) {
        const sym = syms[next++];
        let bars = null;
        try { bars = await source.getHistoryRange(sym, from, to, '1'); } catch (e) { bars = null; }
        if (token !== state.token) return;
        const s = F.series(bars, state.day);
        if (s) {
          const fin = state.fin && state.fin[sym];
          const end = F.at(s.val, F.N - 1);
          if (fin && fin.value > 0 && end > 0) {
            const k = fin.value / end;
            if (k > 0.5 && k < 2) F.scale(s, k); // khớp tổng cuối phiên với GTGD chốt
          }
          state.ser[sym] = s;
          const qt = state.quote[sym];
          if (qt) F.push(s, F.indexOfTime(qt.time), qt.price, qt.totalVol);
        }
        state.barsDone++;
        $('mf-progress-text').textContent = 'Đang tải diễn biến trong phiên ' + state.barsDone + '/' + state.barsTotal + ' mã…';
        $('mf-progress-bar').style.width = (100 * state.barsDone / state.barsTotal) + '%';
        if (Date.now() - lastPaint > 1500) { lastPaint = Date.now(); schedule(); }
      }
    };
    const n = Math.max(1, Math.min(cfg.batchSize, syms.length));
    const ws = [];
    for (let i = 0; i < n; i++) ws.push(worker());
    await Promise.all(ws);
  }

  function onQuote(q) {
    if (!(q.price > 0) || !state.live) return;
    const sym = q.symbol;
    state.quote[sym] = q;
    const ref = Math.round((q.price - q.change) * 1000) / 1000;
    if (ref > 0) state.ref[sym] = ref;
    const i = F.indexOfTime(Date.now() / 1000);
    const s = state.ser[sym] || (state.ser[sym] = F.empty());
    F.push(s, i, q.price, q.totalVol);
    schedule();
  }

  function onFeedStatus(s) {
    if (s === 'open') setStatus('ok', 'Giá khớp realtime');
    else if (s === 'connecting') setStatus('loading', 'Đang kết nối realtime…');
    else setStatus('error', 'Mất kết nối realtime, đang thử lại…');
  }

  // Giá realtime về liên tục: gộp lần vẽ (tối đa 1 lần mỗi renderMs); đang kéo thanh thời gian thì chỉ cập nhật thanh.
  function schedule() {
    if (state.timer) return;
    state.timer = setTimeout(function () {
      state.timer = null;
      if (state.live) recordForeign();
      if (VST.hmTab.current() === 'flow') render();
    }, cfg.renderMs);
  }

  // ---------- Số liệu tại một mốc ----------

  // items cho VST.flow.sectorAgg ở mốc i; atEnd = mốc mới nhất (dùng khối ngoại từng mã).
  function itemsAt(i, atEnd) {
    return state.syms.map(function (sym) {
      const s = state.ser[sym];
      let value = s ? F.at(s.val, i) : NaN, price = s ? F.at(s.px, i) : NaN;
      const fin = state.fin && state.fin[sym];
      if (atEnd && !state.live && fin && fin.close > 0) { value = fin.value; price = fin.vol > 0 ? fin.close : NaN; }
      const ref = state.ref[sym];
      const it = { sym: sym, sector: uni.info[sym].sector, value: value > 0 ? value : 0, price: price > 0 ? price : null,
        pct: price > 0 && ref > 0 ? (price / ref - 1) * 100 : null };
      if (atEnd) {
        const f = state.live ? (state.quote[sym] && state.quote[sym].foreign) : state.fday && state.fday[sym];
        if (f) { it.fBuy = f.buyVal || 0; it.fSell = f.sellVal || 0; }
        else if (!state.live && state.fday) { it.fBuy = 0; it.fSell = 0; }
      }
      return it;
    });
  }

  // Ghi khối ngoại theo ngành ở phút hiện tại (để phát lại sau).
  function recordForeign() {
    const i = F.indexOfTime(Date.now() / 1000);
    if (i === state.recAt) return;
    const agg = F.sectorAgg(itemsAt(i, true));
    if (!agg.some((g) => g.hasForeign)) return;
    state.recAt = i;
    state.rec = F.record(state.rec, state.day, i, agg);
    try { localStorage.setItem(cfg.recKey, JSON.stringify(state.rec)); } catch (e) { /* bỏ qua */ }
  }

  // ---------- Vẽ ----------

  function render() {
    if (VST.hmTab.current() !== 'flow') return;
    const i = curPos();
    const atEnd = state.pos == null || i >= maxPos();
    const items = itemsAt(i, atEnd);
    const agg = F.sectorAgg(items);
    // Khối ngoại khi phát lại: bản ghi theo phút (nếu trang từng mở lúc đó).
    let fNote = '';
    if (!atEnd) {
      const r = state.rec && state.rec.day === state.day ? F.recAt(state.rec, i) : null;
      agg.forEach(function (g) {
        const x = r && r.data[g.sector];
        g.hasForeign = !!x;
        g.fBuy = x ? x.fBuy : 0; g.fSell = x ? x.fSell : 0; g.net = x ? x.net : 0;
      });
      fNote = r ? 'Lúc ' + F.label(r.i) : 'Chưa ghi khối ngoại lúc ' + F.label(i);
    } else if (state.live) {
      fNote = agg.some((g) => g.hasForeign) ? 'Realtime' : 'Chờ giá realtime';
    } else {
      fNote = state.fday ? 'Cả phiên ' + shortDate(state.date) : state.fwait ? 'Đang tải…' : 'Chưa có số liệu';
    }
    state.view_ = { i: i, atEnd: atEnd, items: items, agg: agg };
    renderMap();
    renderSummary(agg, i, atEnd);
    renderForeign(agg, fNote);
    renderHot(i);
    renderTime(i, atEnd);
    renderLegend();
  }

  function renderSummary(agg, i, atEnd) {
    const total = agg.reduce((t, g) => t + g.value, 0);
    const up = agg.filter((g) => g.pct != null && g.pct >= 0.005).length;
    const down = agg.filter((g) => g.pct != null && g.pct <= -0.005).length;
    const when = state.day == null ? '' : (state.live ? 'Hôm nay' : 'Phiên ' + shortDate(state.date)) + (atEnd ? '' : ' lúc ' + F.label(i));
    $('mf-summary').innerHTML = state.day == null || !state.syms.length ? (state.loading ? 'Đang tải…' : 'Chưa tải được dữ liệu.') : [
      esc(when),
      state.syms.length + ' mã',
      'GTGD ' + fmtTy(total),
      '<span class="up">' + up + ' ngành tăng</span> / <span class="down">' + down + ' giảm</span>',
      state.loading && state.barsTotal ? 'đang tải diễn biến ' + state.barsDone + '/' + state.barsTotal : '',
    ].filter(Boolean).join(' · ');
  }

  // Ô ngành (hoặc các mã của ngành đang phóng to).
  function renderMap() {
    const map = $('mf-map');
    const v = state.view_;
    if (!v) return;
    const W = map.clientWidth, H = map.clientHeight;
    if (!W || !H) return;
    const px = (n) => Math.round(n * 10) / 10 + 'px';
    const box = (r) => 'left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h);
    let html = '';
    const sec = state.sector && v.agg.some((g) => g.sector === state.sector && g.value > 0) ? state.sector : null;
    if (!sec) state.sector = null;
    $('mf-back').hidden = !sec;
    $('mf-map-title').textContent = sec ? sec : 'Ô ngành';
    // Mã đang nắm (Nhật ký lệnh) và mã trong Danh mục theo dõi: chấm ● / sao ★ trên ô mã, số mã đang nắm trên ô ngành.
    const JH = VST.journalHolds, hm0 = JH && JH.get ? JH.get() || {} : {}, held = (sym) => !!hm0[sym];
    const wl = VST.watchStore ? VST.watchStore.list() : [], watched = (sym) => wl.indexOf(sym) >= 0;
    if (!sec) {
      const list = v.agg.filter((g) => g.value > 0);
      const heldBy = {};
      v.items.forEach((it) => { if (held(it.sym)) (heldBy[it.sector] = heldBy[it.sector] || []).push(it.sym); });
      const rects = hm.squarify(list.map((g) => g.value), 0, 0, W, H);
      html = list.map(function (g, k) {
        const r = rects[k];
        const cls = F.bucket(g.pct, cfg.steps);
        const big = r.w >= 90 && r.h >= 52, mid = r.w >= 54 && r.h >= 30;
        const fs = Math.max(10, Math.min(18, r.w / 9, r.h / 3.2));
        let inner = '';
        if (mid) {
          inner = '<b class="mf-name" style="font-size:' + fs.toFixed(1) + 'px">' + esc(g.sector) + '</b>' +
            '<span class="mf-pct">' + (g.pct == null ? '–' : fmtPct(g.pct)) + '</span>';
          if (big) inner += '<span class="mf-val">' + fmtTy(g.value) + '</span>';
          if (big && g.hasForeign && r.h >= 74) {
            inner += '<span class="mf-nn ' + (g.net >= 0 ? 'buy' : 'sell') + '">NN ' + signTy(g.net) + '</span>';
          }
        }
        const hs = heldBy[g.sector];
        if (hs && mid) inner += '<i class="mf-held" title="Đang nắm theo Nhật ký lệnh: ' + esc(hs.join(', ')) + '">● ' + hs.length + '</i>';
        return '<div class="mf-tile hm-' + cls + '" data-sec="' + esc(g.sector) + '" style="' + box(r) + '">' + inner + '</div>';
      }).join('');
    } else {
      const list = v.items.filter((it) => it.sector === sec && it.value > 0).sort((a, b) => b.value - a.value);
      const rects = hm.squarify(list.map((it) => it.value), 0, 0, W, H);
      html = list.map(function (it, k) {
        const r = rects[k];
        const cls = it.pct == null ? 'na' : hm.bucket(it.pct, hcfg.steps, 1);
        const fs = Math.max(9, Math.min(24, r.w / (it.sym.length * 0.72 + 1.2), r.h / 2.6));
        let inner = '';
        if (r.w >= 24 && r.h >= 14) {
          inner = '<b class="hm-sym" style="font-size:' + fs.toFixed(1) + 'px">' + it.sym + (held(it.sym) ? ' <i class="mf-mk" title="Đang nắm theo Nhật ký lệnh">●</i>' : watched(it.sym) ? ' <i class="mf-mk" title="Trong Danh mục theo dõi">★</i>' : '') + '</b>';
          if (r.h >= fs * 2.3 && r.w >= 40) inner += '<span class="hm-pct" style="font-size:' + Math.max(9, fs * 0.62).toFixed(1) + 'px">' +
            (it.pct == null ? '–' : fmtPct(it.pct)) + '</span>';
        }
        return '<div class="mf-tile mf-stk hm-' + cls + '" data-sym="' + it.sym + '" style="' + box(r) + '">' + inner + '</div>';
      }).join('');
    }
    map.innerHTML = html || '<p class="state-msg ' + (state.loading ? 'is-loading' : 'is-empty') + ' mf-empty">' +
      (state.loading ? 'Đang chờ giá khớp…' : 'Chưa có giao dịch ở mốc này.') + '</p>';
  }

  // Khối ngoại mua − bán ròng theo ngành, thanh 2 phía (mua ròng phải, bán ròng trái).
  function renderForeign(agg, note) {
    $('mf-foreign-note').textContent = note;
    const list = agg.filter((g) => g.hasForeign && (g.fBuy || g.fSell)).sort((a, b) => b.net - a.net);
    if (!list.length) {
      $('mf-foreign').innerHTML = '<p class="state-msg ' + (state.fwait && state.pos == null && !state.live ? 'is-loading' : 'is-empty') + '">' + (state.pos != null
        ? 'Khối ngoại theo giờ chỉ có ở các phút trang này đang mở trong phiên.'
        : state.live ? 'Số liệu hiện khi có giá realtime.' : state.fwait ? 'Đang tải khối ngoại…' : 'Chưa có số liệu khối ngoại của phiên này.') + '</p>';
      return;
    }
    const max = list.reduce((m, g) => Math.max(m, Math.abs(g.net)), 0) || 1;
    const sum = list.reduce((t, g) => t + g.net, 0);
    $('mf-foreign').innerHTML = '<div class="mf-ftot">Tổng ròng <b class="' + (sum >= 0 ? 'up' : 'down') + '">' + signTy(sum) + '</b></div>' +
      list.map(function (g) {
        const w = Math.max(1, Math.abs(g.net) / max * 50);
        const on = g.sector === state.sector;
        return '<button type="button" class="mf-frow' + (on ? ' on' : '') + '" data-sec="' + esc(g.sector) + '" title="' + esc(g.sector) +
          ': mua ' + fmtTy(g.fBuy) + ', bán ' + fmtTy(g.fSell) + '">' +
          '<span class="mf-fname">' + esc(g.sector) + '</span>' +
          '<span class="mf-fbar"><i class="' + (g.net >= 0 ? 'buy' : 'sell') + '" style="' + (g.net >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w.toFixed(1) + '%"></i></span>' +
          '<b class="mf-fval ' + (g.net >= 0 ? 'up' : 'down') + '">' + signTy(g.net) + '</b></button>';
      }).join('');
  }

  // Ngành hút tiền trong windowMin phút trước mốc đang xem.
  function renderHot(i) {
    const from = Math.max(0, i - cfg.windowMin);
    $('mf-hot-note').textContent = i > 0 ? F.label(from) + ' → ' + F.label(i) : '';
    if (i <= 0) { $('mf-hot').innerHTML = '<p class="state-msg is-empty">Chưa đủ thời gian để so sánh.</p>'; return; }
    const rows = F.flowWindow(F.sectorAgg(itemsAt(from, false)), F.sectorAgg(itemsAt(i, false))).slice(0, 8);
    if (!rows.length) {
      const wait = state.loading && state.barsDone < Math.max(1, state.barsTotal);
      $('mf-hot').innerHTML = '<p class="state-msg ' + (wait ? 'is-loading">Đang tải diễn biến trong phiên…' : 'is-empty">Không có giao dịch trong khoảng này.') + '</p>';
      return;
    }
    const max = rows[0].share || 1;
    $('mf-hot').innerHTML = rows.map(function (r) {
      const cls = r.pct == null ? 'ref' : r.pct >= 0.005 ? 'up' : r.pct <= -0.005 ? 'down' : 'ref';
      return '<button type="button" class="mf-hrow" data-sec="' + esc(r.sector) + '">' +
        '<span class="mf-fname">' + esc(r.sector) + '</span>' +
        '<span class="mf-hbar"><i class="' + cls + '" style="width:' + Math.max(2, r.share / max * 100).toFixed(1) + '%"></i></span>' +
        '<span class="mf-hval">' + fmtTy(r.value) + ' · ' + r.share.toFixed(0) + '%</span></button>';
    }).join('');
  }

  // Thanh thời gian: cột GTGD từng phút (toàn bộ mã trên bản đồ) + vạch mốc đang xem.
  function renderTime(i, atEnd) {
    const mx = maxPos();
    const range = $('mf-range');
    range.value = i;
    range.style.setProperty('--mf-max', ((mx / (F.N - 1)) * 100).toFixed(2) + '%');
    $('mf-clock').textContent = state.day == null ? '--:--' : F.label(i);
    $('mf-now').textContent = state.live ? 'Trực tiếp' : 'Cuối phiên';
    $('mf-now').classList.toggle('on', atEnd);
    // GTGD mỗi phút = chênh lệch tổng cộng dồn.
    const tot = new Float64Array(F.N);
    state.syms.forEach(function (sym) {
      const s = state.ser[sym];
      if (!s) return;
      let last = 0;
      for (let k = 0; k < F.N; k++) {
        const v = s.val[k];
        if (!isNaN(v)) last = v;
        tot[k] += last;
      }
    });
    const per = new Float64Array(F.N);
    let peak = 0;
    for (let k = 0; k < F.N; k++) {
      per[k] = k > mx ? 0 : Math.max(0, tot[k] - (k ? tot[k - 1] : 0));
      if (k > 0 && per[k] > peak) peak = per[k]; // mốc đầu gồm cả ATO, không lấy làm thang
    }
    const W = F.N, H = 40;
    let bars = '';
    for (let k = 0; k < F.N; k++) {
      if (!(per[k] > 0)) continue;
      const h = Math.min(H, (per[k] / (peak || 1)) * H);
      bars += '<rect x="' + k + '" y="' + (H - h).toFixed(2) + '" width="0.8" height="' + h.toFixed(2) + '"' + (k <= i ? '' : ' class="after"') + '/>';
    }
    const lunch = F.SEGMENTS[0][1] - F.SEGMENTS[0][0] + 0.5;
    $('mf-spark').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<line class="mf-lunch" x1="' + lunch + '" x2="' + lunch + '" y1="0" y2="' + H + '"/>' + bars +
      '<line class="mf-cursor" x1="' + (i + 0.4) + '" x2="' + (i + 0.4) + '" y1="0" y2="' + H + '"/></svg>';
  }

  function renderLegend() {
    const th = cfg.steps;
    let sw = '';
    for (let k = th.length + 1; k >= 1; k--) sw += '<i class="hm-d' + k + '"></i>';
    sw += '<i class="hm-z"></i>';
    for (let k = 1; k <= th.length + 1; k++) sw += '<i class="hm-u' + k + '"></i>';
    $('mf-legend').innerHTML = '<span class="hm-scale">Giảm ' + sw + ' Tăng</span>' +
      '<span class="dim">Diện tích ô = GTGD khớp lệnh trong phiên (' + state.syms.length + ' mã GTGD lớn nhất), màu = % thay đổi bình quân theo GTGD · ' +
      'diễn biến trong phiên ước tính từ nến 1 phút · chưa có số liệu tự doanh' +
      (canHover ? ' · bấm ô ngành để xem từng mã' : ' · chạm ô ngành để xem từng mã') + '</span>';
  }

  // ---------- Chú thích ----------

  function showTip(el, ev) {
    const v = state.view_;
    if (!v) return;
    const tip = $('mf-tip');
    if (el.dataset.sec) {
      const g = v.agg.find((x) => x.sector === el.dataset.sec);
      if (!g) return;
      const top = v.items.filter((it) => it.sector === g.sector && it.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
      tip.innerHTML = '<div><b>' + esc(g.sector) + '</b></div>' +
        '<div>' + pctHtml(g.pct) + ' · GTGD ' + fmtTy(g.value) + '</div>' +
        '<div class="dim">' + g.up + ' tăng, ' + g.down + ' giảm, ' + g.flat + ' đứng · ' + g.n + ' mã</div>' +
        (g.hasForeign ? '<div class="dim">Khối ngoại: mua ' + fmtTy(g.fBuy) + ', bán ' + fmtTy(g.fSell) + ', ròng <b class="' + (g.net >= 0 ? 'up' : 'down') + '">' + signTy(g.net) + '</b></div>' : '') +
        (top.length ? '<div class="dim">Hút tiền nhất: ' + top.map((it) => it.sym + ' ' + (it.pct == null ? '' : fmtPct(it.pct))).join(', ') + '</div>' : '');
    } else {
      const it = v.items.find((x) => x.sym === el.dataset.sym);
      if (!it) return;
      const info = uni.info[it.sym];
      tip.innerHTML = '<div><b>' + it.sym + '</b> <span class="dim">· ' + EX_LABEL[info.exchange] + ' · ' + esc(info.industry || '') + '</span></div>' +
        (it.price ? '<div>Giá <b>' + fmtNum(it.price) + '</b> ' + pctHtml(it.pct) + '</div>' : '<div class="dim">Chưa khớp lệnh</div>') +
        '<div class="dim">GTGD ' + fmtTy(it.value) + (it.fBuy != null ? ' · NN ròng ' + signTy(it.fBuy - it.fSell) : '') + '</div>' +
        (canHover ? '' : '<a class="btn btn-sm hm-tip-open" href="' + chartUrl(it.sym) + '">Xem biểu đồ ' + it.sym + '</a>');
    }
    tip.hidden = false;
    const wrap = tip.parentElement.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x, y;
    if (ev) {
      x = ev.clientX - wrap.left + 14; y = ev.clientY - wrap.top + 14;
      if (x + tw > wrap.width) x = ev.clientX - wrap.left - tw - 14;
      if (y + th > wrap.height) y = ev.clientY - wrap.top - th - 14;
    } else {
      const r = el.getBoundingClientRect();
      x = r.left - wrap.left + r.width / 2 - tw / 2; y = r.bottom - wrap.top + 6;
      if (y + th > wrap.height) y = r.top - wrap.top - th - 6;
    }
    tip.style.left = Math.max(4, Math.min(x, wrap.width - tw - 4)) + 'px';
    tip.style.top = Math.max(4, Math.min(y, wrap.height - th - 4)) + 'px';
  }

  function hideTip() { $('mf-tip').hidden = true; }

  // ---------- Tiện ích ----------

  function dateOf(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }
  function dayStart(day) { return day * 86400 - 7 * 3600; } // 0:00 giờ VN của dayKey
  function shortDate(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; }
  function chartUrl(sym) { return 'dashboard.html?symbol=' + encodeURIComponent(sym); }
  const NF2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // dựng sẵn: gọi cho mọi ô khi có giá
  function fmtNum(v) { return NF2.format(v); }
  function fmtPct(v) { return ((v > 0 ? '+' : '') + fmtNum(v)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
  function pctHtml(p) {
    if (p == null) return '<span class="dim">–</span>';
    return '<b class="' + (p >= 0.005 ? 'up' : p <= -0.005 ? 'down' : 'ref') + '">' + fmtPct(p) + '</b>';
  }
  // Đồng → "1.234 tỷ" (dưới 10 tỷ giữ 1 số lẻ).
  function fmtTy(v) {
    const t = (v || 0) / 1e9;
    return t.toLocaleString('vi-VN', { maximumFractionDigits: Math.abs(t) < 10 ? 1 : 0 }) + ' tỷ';
  }
  function signTy(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + fmtTy(Math.abs(v)); }

  function setStatus(kind, text) {
    state.lastStatus = [kind, text];
    if (VST.hmTab.current() !== 'flow') return;
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function messageOf(err) {
    if (err && err.name === 'DataError') return err.message;
    if (err && err.message === 'empty' && state.scope === 'hnx' && VST.exchanges && state.date > VST.exchanges.LAST_DAY) return 'Các mã HNX nghỉ giao dịch 24 và 25/12 để chuyển sang HOSE, giao dịch lại từ 28/12. Chọn phạm vi khác để xem dòng tiền.';
    if (err && err.message === 'empty') return 'Chưa có giá cả sàn của phiên gần nhất nên chưa vẽ được bản đồ dòng tiền.';
    if (err && err.message === 'ix') return 'Không tải được nến VN-Index để xác định phiên giao dịch.';
    return 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  function showNotice(msg) {
    $('notice-text').textContent = msg;
    $('notice').hidden = false;
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ view: state.view, scope: state.scope })); } catch (e) { /* bỏ qua */ }
  }
  function loadRec() {
    try { return JSON.parse(localStorage.getItem(cfg.recKey)) || null; } catch (e) { return null; }
  }
});
