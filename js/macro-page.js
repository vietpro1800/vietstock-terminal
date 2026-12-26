// Trang Vĩ mô: ô chỉ số ảnh hưởng tới Việt Nam, lịch họp NHTW, lịch kinh tế tuần (có đếm ngược), tin vĩ mô theo chủ đề,
// bảng số liệu vĩ mô theo quốc gia và khối Việt Nam; bấm vào một ô / một sự kiện → biểu đồ lịch sử.
// Hàm xử lý số liệu ở js/macro.js, lấy dữ liệu qua VST.MacroSource (data.js). Chạy sau khi xác nhận đã đăng nhập.
VST.auth.guard().then(function (ctx) {
  const cfg = VST.config.macro || {};
  const mc = VST.macro;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.macro.v1';
  const DAY = 86400000;
  const src = new VST.MacroSource();
  const saved = new VST.MacroSource({ cacheOnly: true }); // bản đã lưu trên máy: vẽ ngay lúc mở, không gọi mạng
  const gold = new VST.BinanceSource(VST.config.globalAssets || []);
  const feedFallback = new VST.FeedSource({ proxies: (VST.config.reader && VST.config.reader.proxies) || [], cacheMs: 10 * 60000 });

  const prefs = loadPrefs();
  const state = {
    range: ['today', 'tomorrow', 'week'].indexOf(prefs.range) >= 0 ? prefs.range : 'week',
    minImpact: [1, 2, 3].indexOf(prefs.minImpact) >= 0 ? prefs.minImpact : 2,
    groups: Array.isArray(prefs.groups) ? prefs.groups : [],
    topic: prefs.topic || 'all',
    events: [],
    calAt: 0,
    calStale: false,
    calError: '',
    actualRaw: {},  // id FRED → chuỗi gốc (cho cột Thực tế)
    news: [],
    newsFailed: [],
    errors: {},     // khối → lỗi
    loading: 0,
    seenNews: null, // link các tin đã có từ lần xem trước (null = chưa có bản lưu nào) → tin khác được gắn "Mới"
  };

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'macro');
  $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });

  // Mỗi khối có hàm load(from): from = saved (bản trên máy, vẽ ngay, thiếu thì để nguyên) hoặc src (nguồn thật).
  const BLOCKS = [
    { srcs: ['ecb', 'vcb', 'fred'], load: loadQuotes },
    { srcs: ['ff', 'fred'], load: loadCalendar },
    { srcs: ['rss'], load: loadNews },
    { srcs: ['imf', 'bis', 'wb', 'fred'], load: loadTable },
    { srcs: ['wb'], load: loadVietnam },
    { srcs: ['wb', 'vcb'], load: loadVnMarket },
    { srcs: ['pink', 'usda', 'fred'], load: function (from) { return cmd ? cmd.load(from) : Promise.resolve(); } }, // khối Hàng hóa, có từ lần mở đầu tiên
  ];
  let cmd = null;
  function loadAll(from, keys) {
    const hit = keys && keys.reduce(function (o, k) { o[k.split('?')[0]] = 1; return o; }, {});
    return Promise.all(BLOCKS.filter(function (b) { return !hit || b.srcs.some(function (x) { return hit[x]; }); }).map(function (b) { return b.load(from); }));
  }

  // Hỏi kho dùng chung: nguồn nào có nội dung mới thì vẽ lại đúng khối của nguồn đó. → true nếu hỏi được kho.
  let pulling = null;
  function sync() {
    if (pulling) return pulling;
    pulling = src.pull().then(function (keys) {
      pulling = null;
      if (!keys) return false;
      if (keys.indexOf('vn?') >= 0 && vnStarted) VST.macroVnPage.refresh();
      return Promise.resolve(keys.length ? loadAll(saved, keys) : null).then(function () { showTimes(); return true; });
    }, function () { pulling = null; return false; });
    return pulling;
  }

  // ---------- Vẽ lại tại chỗ ----------
  const painted = new WeakMap(); // ô → chuỗi HTML đang vẽ
  const KEY_ATTRS = ['data-ev', 'data-q', 'data-cell', 'data-vn', 'data-vnf', 'data-cmd', 'href'];
  function keyOf(el) {
    for (let i = 0; i < KEY_ATTRS.length; i++) { const v = el.getAttribute(KEY_ATTRS[i]); if (v) return KEY_ATTRS[i] + '=' + v; }
    return '';
  }
  // Chỉ vẽ khi nội dung đổi; giữ chỗ đang cuộn (theo dòng đang ở mép trên, không theo số pixel) và ô đang được chọn bằng bàn phím.
  // opt.row: bộ chọn các dòng để giữ chỗ cuộn; opt.item, opt.val: xem settle().
  function paint(el, html, opt) {
    if (painted.get(el) === html) return false;
    opt = opt || {};
    const first = !painted.has(el);
    const top = el.scrollTop;
    const act = document.activeElement && el.contains(document.activeElement) ? keyOf(document.activeElement) : '';
    let anchor = '', gap = 0;
    if (!first && top > 0 && opt.row) {
      const y0 = el.getBoundingClientRect().top;
      const row = Array.prototype.find.call(el.querySelectorAll(opt.row), function (r) { return r.getBoundingClientRect().bottom > y0; });
      if (row) { anchor = keyOf(row); gap = row.getBoundingClientRect().top - y0; }
    }
    el.innerHTML = html;
    painted.set(el, html);
    if (top > 0) {
      el.scrollTop = top;
      const row = anchor && byKey(el, opt.row, anchor);
      if (row) el.scrollTop += row.getBoundingClientRect().top - el.getBoundingClientRect().top - gap;
    }
    if (act) { const f = byKey(el, '[' + act.split('=')[0] + ']', act); if (f) f.focus({ preventScroll: true }); }
    if (opt.val) applyMarks(el, opt);
    return true;
  }
  function byKey(el, sel, key) { return Array.prototype.find.call(el.querySelectorAll(sel), function (x) { return keyOf(x) === key; }); }
  // Số vừa đổi từ lúc mở trang: chấm nhỏ cạnh số, rê chuột xem giờ và số trước đó. settle() gọi khi một khối đã nhận đủ nguồn của lượt đó
  // (không so giữa chừng: ô CPI của Mỹ có lúc là số năm IMF rồi mới tới số tháng FRED). item = khung có khóa, val = ô số trong khung;
  // blank: ô đang trống mà có số cũng là mới (cột Thực tế của lịch).
  const known = {}; // khóa ô → chữ ở lượt đủ nguồn gần nhất
  const fresh = {}; // khóa ô → { at, was }
  const MARK = {
    quotes: { item: '.mc-q', val: '.mc-q-val' }, cal: { item: '[data-ev]', val: '.mc-act', row: '[data-ev]', blank: true },
    table: { item: '[data-cell]', val: '.mc-cell-v' }, vn: { item: '[data-vn]', val: '.mc-q-val' }, vnf: { item: '[data-vnf]', val: '.mc-q-val' },
  };
  function settle(el, opt) {
    el.querySelectorAll(opt.item).forEach(function (x) {
      const k = keyOf(x), v = x.querySelector(opt.val), txt = v ? v.textContent : '…';
      if (txt === '…' || (txt === '—' && !opt.blank)) return;
      if (known[k] != null && known[k] !== txt && txt !== '—') fresh[k] = { at: Date.now(), was: known[k] };
      known[k] = txt;
    });
    applyMarks(el, opt);
  }
  function applyMarks(el, opt) {
    el.querySelectorAll(opt.item).forEach(function (x) {
      const f = fresh[keyOf(x)], v = f && x.querySelector(opt.val);
      if (!v) return;
      v.classList.add('mc-upd');
      v.setAttribute('title', 'Vừa đổi lúc ' + clock(f.at) + (f.was === '—' ? '' : ', trước đó ' + f.was));
    });
  }

  // Giờ cập nhật ghi ở đầu từng khối: lần gần nhất nguồn của khối được lấy.
  function showTimes() {
    const put = function (id, srcs) { const t = src.lastAt(srcs); if ($(id)) $(id).textContent = t ? 'cập nhật ' + stamp(t) : ''; };
    put('mc-cal-at', ['ff']);
    put('mc-news-at', ['rss']);
    put('mc-tb-at', ['imf', 'bis', 'wb']);
    put('mc-vn-at', ['wb']);
    put('cmd-at', ['pink', 'usda']);
    if (!state.loading && !Object.keys(state.errors).length) okStatus();
  }
  function stamp(ms) {
    const d = new Date(ms + 7 * 3600000);
    return clock(ms) + (dateStr(+d) === dateStr(Date.now() + 7 * 3600000) ? '' : ' ngày ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1));
  }

  // ---------- Trạng thái ----------

  // Bản lưu trên máy (from = saved) không tính là đang tải, không báo lỗi.
  function begin(from) {
    if (from === saved) return;
    state.loading++;
    setStatus('loading', src.lastAt(['ff', 'imf', 'fred']) ? 'Đang xem có số mới không…' : 'Đang tải số liệu…');
  }
  function end(from) {
    if (from === saved) return;
    state.loading = Math.max(0, state.loading - 1);
    showTimes();
    if (state.loading) return;
    const bad = Object.keys(state.errors);
    if (bad.length) setStatus('error', 'Thiếu ' + bad.length + ' nhóm số liệu');
    else okStatus();
  }
  function okStatus() { const t = src.lastAt(['ff', 'fred', 'vcb', 'rss']); setStatus('ok', 'Cập nhật ' + stamp(t || Date.now())); }
  function fail(from, block, e) { if (from !== saved) state.errors[block] = (e && e.message) || 'lỗi'; }
  function okBlock(block) { delete state.errors[block]; }

  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }

  function clock(ms) { return mc.vnTime(ms); } // giờ Việt Nam như mọi giờ khác của trang
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function yearsAgo(n) { return Date.now() - n * 365.25 * DAY; }

  function fmt(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function fmtBig(v) { // USD → "405,1 tỷ USD"
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e9) return fmt(v / 1e9, 1) + ' tỷ USD';
    if (a >= 1e6) return fmt(v / 1e6, 1) + ' triệu USD';
    return fmt(v, 0) + ' USD';
  }
  function sign(v) { return v > 0 ? 'up' : v < 0 ? 'down' : ''; }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ range: state.range, minImpact: state.minImpact, groups: state.groups, topic: state.topic }));
    } catch (e) { /* bỏ qua */ }
  }

  // ---------- Điều khiển ----------

  function buildControls() {
    $('mc-groups').innerHTML = mc.CAL_GROUPS.map(function (g) {
      return '<label class="chip"><input type="checkbox" data-g="' + g.id + '"' + (state.groups.indexOf(g.id) >= 0 ? ' checked' : '') +
        '><span>' + esc(g.label) + '</span></label>';
    }).join('');
    $('mc-groups').addEventListener('change', function () {
      state.groups = Array.prototype.map.call($('mc-groups').querySelectorAll('input:checked'), function (i) { return i.dataset.g; });
      savePrefs();
      renderCalendar();
    });
    $('mc-range').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-range]');
      if (!b) return;
      state.range = b.dataset.range;
      savePrefs();
      renderCalendar();
    });
    $('mc-stars').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-min]');
      if (!b) return;
      state.minImpact = +b.dataset.min;
      savePrefs();
      renderCalendar();
    });
    $('mc-topics').innerHTML = '<button type="button" data-topic="all">Tất cả</button>' + mc.TOPICS.map(function (t) {
      return '<button type="button" data-topic="' + t.id + '">' + esc(t.label) + '</button>';
    }).join('');
    $('mc-topics').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-topic]');
      if (!b) return;
      state.topic = b.dataset.topic;
      savePrefs();
      renderNews();
    });
    $('mc-news-reload').addEventListener('click', function () { sync().then(function () { loadNews(src); }); });
    $('mc-ics').addEventListener('click', function () {
      const now = Date.now();
      const list = mc.filterCalendar(state.events, { groups: state.groups, minImpact: state.minImpact, range: state.range, now: now })
        .filter(function (e) { return e.t > now && e.impact > 0; });
      if (!list.length) return;
      downloadIcs(list.map(calItem), 'lich-kinh-te');
    });
    $('mc-meet').addEventListener('click', function (e) {
      const b = e.target.closest('[data-ics]');
      if (!b) return;
      const m = mc.nextMeetings(cfg.meetings || [], Date.now())[b.dataset.ics];
      if (m) downloadIcs([{ id: b.dataset.ics + '-' + m.t, t: m.t, title: 'Họp chính sách ' + b.dataset.ics + ' (công bố lãi suất)', desc: m.note || '' }], 'hop-' + b.dataset.ics.toLowerCase());
    });
    $('mc-cal-list').addEventListener('click', function (e) {
      const row = e.target.closest('[data-ev]');
      if (!row) return;
      const ev = state.events.find(function (x) { return x.id === row.dataset.ev; });
      if (ev) openEventChart(ev);
    });
    $('mc-cal-list').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-ev]')) { e.preventDefault(); e.target.click(); }
    });
  }

  function syncSeg() {
    $('mc-range').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.dataset.range === state.range); b.setAttribute('aria-pressed', String(b.dataset.range === state.range)); });
    $('mc-stars').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', +b.dataset.min === state.minImpact); b.setAttribute('aria-pressed', String(+b.dataset.min === state.minImpact)); });
    $('mc-topics').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.dataset.topic === state.topic); });
  }

  // ---------- Ô chỉ số ----------
  // Mỗi ô: { id, label, value, unit, dp, chg, date, note, chart() → Promise<{ title, series, freq, unit, note }> }.
  const QUOTES = [
    { id: 'dxy', label: 'DXY', dp: 2, note: 'tính từ tỷ giá ECB' },
    { id: 'usdvnd', label: 'USD/VND', dp: 0, note: 'Vietcombank bán ra' },
    { id: 'us10y', label: 'Lợi suất TPCP Mỹ 10 năm', dp: 2, unit: '%', note: 'FRED' },
    { id: 'brent', label: 'Dầu Brent', dp: 2, unit: ' USD', note: 'FRED, trễ vài ngày' },
    { id: 'gold', label: 'Vàng', dp: 0, unit: ' USD', note: 'PAXG trên Binance' },
  ];
  const quoteVal = {};

  function renderQuotes() {
    paint($('mc-quotes'), QUOTES.map(function (q) {
      const v = quoteVal[q.id];
      const val = v && v.v != null ? fmt(v.v, q.dp) + (q.unit || '') : v && v.error ? '—' : '…';
      const chg = v && v.chg != null ? '<span class="mc-q-chg ' + sign(v.chg) + '">' + (v.chg > 0 ? '+' : '') + fmt(v.chg, q.dp) +
        (v.pct != null ? ' (' + (v.pct > 0 ? '+' : '') + fmt(v.pct, 2) + '%)' : '') + '</span>' : '';
      const sub = v && v.error ? 'Không tải được' : (v && v.date ? v.date + ' · ' : '') + q.note;
      return '<button type="button" class="mc-q panel" data-q="' + q.id + '">' +
        '<span class="mc-q-label">' + esc(q.label) + '</span>' +
        '<span class="mc-q-val">' + esc(val) + '</span>' + chg +
        '<span class="mc-q-sub">' + esc(sub) + '</span></button>';
    }).join(''), MARK.quotes);
  }

  function setQuote(id, series, dateFreq) {
    const l = mc.latest(series);
    quoteVal[id] = l ? { v: l.v, chg: l.chg, pct: l.pct, date: mc.periodLabel(l.t, dateFreq || 'D') } : { error: true };
  }

  const goldKey = 'vst.macro.gold.v1';
  function loadQuotes(from) {
    if (from === saved) { // vàng lấy thẳng từ Binance, giữ riêng một bản nhỏ
      try { const g = JSON.parse(localStorage.getItem(goldKey) || 'null'); if (g && g.v) quoteVal.gold = g; } catch (e) { /* bỏ qua */ }
    }
    renderQuotes();
    const jobs = [
      from.ecb(dateStr(Date.now() - 20 * DAY)).then(function (j) { setQuote('dxy', mc.dxySeries(j)); }),
      from.vcb().then(function (v) {
        const r = v.rates.USD;
        quoteVal.usdvnd = { v: r.sell, chg: null, date: isFinite(v.time) ? vnDateTime(v.time) : '' };
      }),
      from.fred('DGS10', dateStr(Date.now() - 40 * DAY)).then(function (s) { setQuote('us10y', s); }),
      from.fred('DCOILBRENTEU', dateStr(Date.now() - 40 * DAY)).then(function (s) { setQuote('brent', s); }),
    ];
    if (from !== saved) jobs.push(gold.getHistory('XAUUSD', { resolution: 'D', days: 10 }).then(function (bars) {
      setQuote('gold', bars.map(function (b) { return [b.time * 1000, b.close]; }));
      try { localStorage.setItem(goldKey, JSON.stringify(quoteVal.gold)); } catch (e) { /* bỏ qua */ }
    }));
    const ids = ['dxy', 'usdvnd', 'us10y', 'brent', 'gold'];
    begin(from);
    if (from !== saved) jobs.forEach(function (j) { j.then(renderQuotes, function () {}); }); // ô nào xong trước hiện trước
    return Promise.allSettled(jobs).then(function (rs) {
      let bad = 0;
      rs.forEach(function (r, i) { if (r.status === 'rejected') { bad++; if (from !== saved && !(quoteVal[ids[i]] && quoteVal[ids[i]].v != null)) quoteVal[ids[i]] = { error: true }; } });
      if (bad === rs.length) fail(from, 'quotes', rs[0].reason); else okBlock('quotes');
      renderQuotes();
      settle($('mc-quotes'), MARK.quotes);
      end(from);
    });
  }

  function vnDateTime(ms) { return mc.vnTime(ms) + ' ' + mc.periodLabel(ms + 7 * 3600000, 'D').slice(0, 5); }

  $('mc-quotes').addEventListener('click', function (e) {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const id = b.dataset.q;
    const q = QUOTES.find(function (x) { return x.id === id; });
    if (id === 'dxy') {
      openChart(q.label, function () {
        return src.ecb(dateStr(yearsAgo(5))).then(function (j) {
          return { series: weekly(mc.dxySeries(j)), freq: 'D', dp: 2, note: 'DXY tính lại từ tỷ giá tham chiếu ECB (Frankfurter), giá trị cuối tuần, 5 năm.' };
        });
      });
    } else if (id === 'usdvnd') {
      openChart('Tỷ giá USD/VND', function () {
        return src.wb('PA.NUS.FCRF', ['VNM'], 15).then(function (o) {
          return { series: o.VNM || [], freq: 'A', dp: 0, note: 'Tỷ giá chính thức bình quân năm (World Bank). Giá hiện tại ở ô là giá bán ra của Vietcombank.' };
        });
      });
    } else if (id === 'us10y' || id === 'brent') {
      const fid = id === 'us10y' ? 'DGS10' : 'DCOILBRENTEU';
      openChart(q.label, function () {
        return src.fred(fid, dateStr(yearsAgo(cfg.historyYears || 10))).then(function (s) {
          return { series: weekly(s), freq: 'D', dp: 2, unit: q.unit, note: 'FRED (' + fid + '), giá trị cuối tuần, ' + (cfg.historyYears || 10) + ' năm.' };
        });
      });
    } else if (id === 'gold') {
      openChart('Vàng (USD/ounce)', function () {
        return gold.getHistory('XAUUSD', { resolution: 'D', aggregate: 'week', days: 365 * 6 }).then(function (bars) {
          return { series: bars.map(function (x) { return [x.time * 1000, x.close]; }), freq: 'D', dp: 0, unit: ' USD',
            note: 'Giá PAXG (token vàng 1 ounce) trên Binance, nến tuần.' };
        });
      });
    }
  });

  // Rút chuỗi ngày về giá trị cuối mỗi tuần (biểu đồ nhẹ hơn).
  function weekly(s) {
    const out = [];
    let key = null;
    s.forEach(function (p) {
      const k = Math.floor((p[0] / DAY + 3) / 7);
      if (k === key) out[out.length - 1] = p; else { out.push(p); key = k; }
    });
    return out;
  }

  // ---------- Lịch họp NHTW ----------
  function renderMeetings() {
    const m = mc.nextMeetings(cfg.meetings || [], Date.now());
    const row = function (bank, name) {
      const x = m[bank];
      if (!x) return '<div class="mc-meet-row"><b>' + esc(name) + '</b><span class="dim">Chưa có lịch</span></div>';
      return '<div class="mc-meet-row"><b>' + esc(name) + '</b><span>' + mc.vnDayLabel(x.t) +
        ' · ' + mc.vnTime(x.t) + (x.note ? ' <span class="dim">(' + esc(x.note) + ')</span>' : '') +
        '</span><span class="mc-cd" data-cd="' + x.t + '"></span>' +
        '<button type="button" class="mc-meet-ics" data-ics="' + bank + '" title="Tải tệp lịch .ics cho cuộc họp này">+ Lịch</button></div>';
    };
    $('mc-meet').innerHTML = '<div class="mc-meet-title">Họp chính sách sắp tới</div>' + row('Fed', 'Fed') + row('ECB', 'ECB') +
      '<div class="mc-meet-row"><b>NHNN</b><span class="dim">Không công bố lịch họp cố định</span></div>';
    tick();
  }

  // ---------- Lịch kinh tế ----------
  function loadCalendar(from) {
    begin(from);
    return from.calendar().then(function (r) {
      state.events = r.events;
      state.calAt = r.at;
      state.calStale = from !== saved && r.stale;
      state.calError = '';
      okBlock('calendar');
      if (from !== saved) renderCalendar();
      return loadActuals(from);
    }).then(function () {
      renderCalendar();
      settle($('mc-cal-list'), MARK.cal);
    }).catch(function (e) {
      if (from === saved) return;
      state.calError = e.message || 'Không tải được lịch.';
      fail(from, 'calendar', e);
      renderCalendar();
    }).then(function () { end(from); });
  }

  // Lấy chuỗi FRED cho các sự kiện Mỹ đã qua giờ công bố → điền cột Thực tế.
  function loadActuals(from) {
    const now = Date.now();
    const ids = {};
    state.events.forEach(function (e) {
      const s = mc.usActualSpec(e);
      if (s && e.t <= now && !e.actual) ids[s.id] = 1; // đọc lại mỗi lượt: số có thể vừa được công bố
    });
    const list = Object.keys(ids);
    if (!list.length) return null;
    const since = dateStr(Date.now() - 2 * 365 * DAY);
    return Promise.allSettled(list.map(function (id) {
      return from.fred(id, since).then(function (s) { state.actualRaw[id] = s; });
    }));
  }

  function actualOf(e) {
    if (e.actual) return e.actual;
    const s = mc.usActualSpec(e);
    return s ? mc.usActual(e, state.actualRaw[s.id], Date.now()) : '';
  }

  function stars(n) {
    if (!n) return '<span class="mc-stars mc-hol" title="Nghỉ lễ">Nghỉ</span>';
    return '<span class="mc-stars s' + n + '" title="' + n + ' sao">' + '★★★'.slice(0, n) + '<i>' + '★★★'.slice(n) + '</i></span>';
  }

  // Số trong lịch viết kiểu Mỹ ("-0.3%", "1,234K") → kiểu Việt Nam ("-0,3%", "1.234K").
  function viNum(s) {
    return String(s || '').replace(/\d[\d,]*(\.\d+)?/g, function (x) { return x.replace(/[.,]/g, function (c) { return c === '.' ? ',' : '.'; }); });
  }

  function renderCalendar() {
    syncSeg();
    const box = $('mc-cal-list');
    if (!state.events.length) {
      paint(box, '<p class="state-msg ' + (state.calError ? 'is-error' : 'is-empty') + '">' + esc(state.calError || 'Chưa có sự kiện.') + '</p>');
      $('mc-next').hidden = true;
      $('mc-ics').hidden = true;
      return;
    }
    const list = mc.filterCalendar(state.events, { groups: state.groups, minImpact: state.minImpact, range: state.range, now: Date.now() });
    const now = Date.now();
    const days = mc.groupByDay(list);
    let html = days.map(function (d) {
      return '<div class="mc-day"><div class="mc-day-h">' + esc(d.label) + '</div>' +
        '<div class="mc-row mc-row-h" aria-hidden="true"><span>Giờ</span><span>Nước</span><span>Sự kiện</span><span>Thực tế</span><span>Dự báo</span><span>Trước</span></div>' +
        d.events.map(function (e) {
          const act = actualOf(e);
          const sp = mc.surprise(act, e.forecast, mc.isInverse(e.title));
          const vi = mc.viTitle(e.title);
          const c = mc.BY_CUR[e.cur];
          const past = e.t <= now;
          return '<div class="mc-row' + (past ? ' past' : '') + (e.impact === 3 ? ' hi' : '') + '" data-ev="' + esc(e.id) + '" tabindex="0" role="button">' +
            '<span class="mc-time">' + mc.vnTime(e.t) + '</span>' +
            '<span class="mc-cur" title="' + esc(c ? c.name : e.cur) + '">' + esc(e.cur) + '</span>' +
            '<span class="mc-ev">' + stars(e.impact) + '<span class="mc-ev-t">' + esc(vi || e.title) + '</span>' +
            (vi ? '<span class="mc-ev-en">' + esc(e.title) + '</span>' : '') + '</span>' +
            '<span class="mc-num mc-act ' + (sp > 0 ? 'up' : sp < 0 ? 'down' : '') + '" data-l="Thực tế">' + esc(viNum(act) || '—') + '</span>' +
            '<span class="mc-num" data-l="Dự báo">' + esc(viNum(e.forecast) || '—') + '</span>' +
            '<span class="mc-num dim" data-l="Trước">' + esc(viNum(e.previous) || '—') + '</span></div>';
        }).join('') + '</div>';
    }).join('');
    if (!list.length) html = '<p class="state-msg is-empty">Không có sự kiện khớp bộ lọc.</p>';
    if (state.calStale) html = '<p class="form-hint">Không tải mới được lịch, đang hiện bản lúc ' + clock(state.calAt) + '.</p>' + html;
    paint(box, html, MARK.cal);
    $('mc-ics').hidden = !list.some(function (e) { return e.t > now && e.impact > 0; });
    renderNext();
  }

  // Sự kiện lịch → mục .ics: "USD ★★★ Tên tiếng Việt", phần mô tả ghi dự báo / kỳ trước.
  function calItem(e) {
    const vi = mc.viTitle(e.title);
    const desc = [vi ? e.title : '', e.forecast ? 'Dự báo: ' + viNum(e.forecast) : '', e.previous ? 'Kỳ trước: ' + viNum(e.previous) : '']
      .filter(Boolean).join(' · ');
    return { id: e.id, t: e.t, title: e.cur + ' ' + '★★★'.slice(0, e.impact) + ' ' + (vi || e.title), desc: desc };
  }
  function downloadIcs(items, name) {
    const blob = new Blob([mc.toIcs(items)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function renderNext() {
    const list = mc.filterCalendar(state.events, { groups: state.groups, minImpact: state.minImpact, range: 'week', now: Date.now() });
    const n = mc.nextEvent(list, Date.now());
    const box = $('mc-next');
    if (!n) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<span class="dim">Sắp công bố</span> ' + stars(n.impact) + ' <b>' + esc(n.cur) + '</b> ' +
      esc(mc.viTitle(n.title) || n.title) + ' <span class="dim">lúc ' + mc.vnTime(n.t) + '</span>' +
      '<span class="mc-cd mc-cd-big" data-cd="' + n.t + '"></span>';
    box.dataset.t = n.t;
  }

  function tick() {
    const now = Date.now();
    document.querySelectorAll('[data-cd]').forEach(function (el) {
      const t = +el.dataset.cd;
      el.textContent = t > now ? 'còn ' + mc.countdown(t - now) : 'đang công bố';
    });
    const nb = $('mc-next');
    if (!nb.hidden && +nb.dataset.t <= now - 60000) renderCalendar(); // sự kiện đã qua → chuyển sang sự kiện sau
  }

  function openEventChart(e) {
    const h = mc.historyFor(e);
    const c = mc.BY_CUR[e.cur];
    const title = (c ? c.name + ': ' : '') + (mc.viTitle(e.title) || e.title);
    if (!h) {
      openChart(title, function () { return Promise.resolve({ series: [], note: 'Chưa có nguồn lịch sử miễn phí cho chỉ tiêu này.' }); });
      return;
    }
    const years = cfg.historyYears || 10;
    if (h.kind === 'fred') {
      openChart(title, function () {
        return src.fred(h.id, dateStr(yearsAgo(years + 1))).then(function (raw) {
          let s = mc.since(mc.transform(raw, h.tf), yearsAgo(years));
          if (h.scale && h.scale !== 1) s = s.map(function (p) { return [p[0], p[1] * h.scale]; });
          if (h.freq === 'D' || h.freq === 'W') s = weekly(s);
          const unit = h.unit === 'K' ? 'K' : h.unit;
          return { series: s, freq: h.freq === 'Q' ? 'Q' : h.freq === 'M' ? 'M' : 'D', dp: h.unit === 'K' ? 0 : 1, unit: unit,
            bars: h.tf !== 'level', note: 'FRED (' + h.id + ')' + (h.tf === 'mom' ? ', % so tháng trước' : h.tf === 'yoy' ? ', % so cùng kỳ' : h.tf === 'diff' ? ', thay đổi so tháng trước (nghìn)' : '') + ', ' + years + ' năm.' };
        });
      });
    } else if (h.kind === 'bis') {
      openChart(title, function () {
        return src.bis([h.area], ym(yearsAgo(years))).then(function (o) {
          return { series: o[h.area] || [], freq: 'M', dp: 2, unit: '%', note: 'Lãi suất điều hành cuối tháng (BIS).' };
        });
      });
    } else {
      openChart(title, function () {
        return src.imf(h.ind, [h.code]).then(function (o) {
          return imfChart(o[h.code], h.ind === 'NGDP_RPCH' ? 'Tăng trưởng GDP năm' : h.ind === 'LUR' ? 'Thất nghiệp bình quân năm' : 'Lạm phát CPI bình quân năm');
        });
      });
    }
  }

  function ym(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); }

  function imfChart(series, what) {
    const y = new Date().getUTCFullYear();
    const s = (series || []).filter(function (p) { return p[0] >= Date.UTC(y - 15, 0, 1) && p[0] <= Date.UTC(y + 1, 0, 1); });
    return { series: s, freq: 'A', dp: 1, unit: '%', bars: true, forecastFrom: Date.UTC(y, 0, 1),
      note: what + ' (IMF World Economic Outlook). Cột nhạt là ước tính / dự báo của IMF.' };
  }

  // ---------- Tin vĩ mô ----------
  function loadNews(from) {
    const feeds = cfg.newsFeeds || [];
    begin(from);
    return Promise.allSettled(feeds.map(function (f) {
      return from.rss(f.url).catch(function (e) { if (from === saved) throw e; return feedFallback.getFeed(f.url); }).then(function (items) {
        return items.map(function (it) {
          let title = it.title || '';
          if (f.stripTitle && title.slice(-f.stripTitle.length) === f.stripTitle) title = title.slice(0, -f.stripTitle.length);
          return { title: title, link: it.link, summary: it.summary || '', time: it.time, source: f.name, always: !!f.always };
        });
      });
    })).then(function (rs) {
      const all = [];
      const failed = [];
      rs.forEach(function (r, i) { if (r.status === 'fulfilled') all.push.apply(all, r.value); else failed.push(feeds[i].name); });
      // Thông cáo NHTW (always) chỉ giữ 7 ngày gần nhất để không lấn tin mới.
      const cut = Date.now() / 1000 - 7 * 86400;
      if (from === saved && !all.length) return;
      state.news = mc.mergeNews(all.filter(function (x) { return !x.always || x.time > cut; }), cfg.newsMax || 60);
      if (from !== saved) state.newsFailed = failed;
      if (!state.seenNews) state.seenNews = state.news.reduce(function (o, n) { o[n.link] = 1; return o; }, {});
      if (!state.news.length && failed.length) fail(from, 'news', rs.find(function (r) { return r.status === 'rejected'; }).reason);
      else okBlock('news');
      renderNews();
    }).then(function () { end(from); });
  }

  function renderNews() {
    syncSeg();
    const label = {};
    mc.TOPICS.forEach(function (t) { label[t.id] = t.label; });
    const list = state.topic === 'all' ? state.news : state.news.filter(function (n) { return n.topics.indexOf(state.topic) >= 0; });
    const now = Date.now() / 1000;
    paint($('mc-news-list'), list.length ? list.slice(0, 40).map(function (n) {
      return '<a class="mc-news-item" href="' + esc(n.link) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="mc-news-t">' + esc(n.title) + '</span>' +
        '<span class="mc-news-m">' + (state.seenNews && !state.seenNews[n.link] ? '<span class="mc-newtag">Mới</span>' : '') + '<b>' + esc(n.source) + '</b> · ' + esc(mc.ago(n.time, now)) +
        n.topics.slice(0, 3).map(function (t) { return '<span class="mc-tag">' + esc(label[t]) + '</span>'; }).join('') + '</span></a>';
    }).join('') : '<p class="dim">' + (state.news.length ? 'Không có tin cho chủ đề này.' : 'Chưa tải được tin.') + '</p>', { row: 'a[href]' });
    const f = $('mc-news-failed');
    f.hidden = !state.newsFailed.length;
    f.textContent = state.newsFailed.length ? 'Chưa đọc được: ' + Array.from(new Set(state.newsFailed)).join(', ') + '.' : '';
  }

  // ---------- Bảng số liệu vĩ mô ----------
  const table = {}; // chỉ tiêu → mã nước (id) → { cell, series, freq, src }

  function loadTable(from) {
    const ctry = mc.TABLE_COUNTRIES.map(function (id) { return mc.BY_ID[id]; });
    const imfCodes = ctry.map(function (c) { return c.imf; });
    const years = cfg.historyYears || 10;
    renderTable();
    const jobs = [];
    mc.INDICATORS.forEach(function (ind) {
      table[ind.id] = table[ind.id] || {};
      if (ind.src === 'imf') {
        jobs.push(from.imf(ind.ind, imfCodes).then(function (o) {
          ctry.forEach(function (c) {
            const s = o[c.imf];
            if (table[ind.id][c.id] && table[ind.id][c.id].src === 'fred') return; // số tháng của Mỹ về trước thì giữ, không đè bằng số năm
            if (s && s.length) table[ind.id][c.id] = { cell: mc.annualCell(s, Date.now()), series: s, freq: 'A', src: 'imf' };
          });
        }));
      } else if (ind.src === 'wb') {
        jobs.push(from.wb(ind.ind, ctry.map(function (c) { return c.wb; }), 15).then(function (o) {
          ctry.forEach(function (c) {
            const s = o[c.wb];
            if (s && s.length) table[ind.id][c.id] = { cell: mc.seriesCell(s, 'A'), series: s, freq: 'A', src: 'wb' };
          });
        }));
      } else if (ind.src === 'bis') {
        const areas = ctry.filter(function (c) { return c.bis; });
        jobs.push(from.bis(areas.map(function (c) { return c.bis; }), ym(yearsAgo(years))).then(function (o) {
          areas.forEach(function (c) {
            const s = o[c.bis];
            if (s && s.length) table[ind.id][c.id] = { cell: mc.seriesCell(s, 'M'), series: s, freq: 'M', src: 'bis' };
          });
        }));
      }
    });
    // Mỹ: CPI và thất nghiệp theo tháng (FRED), mới hơn số năm của IMF.
    jobs.push(from.fred('CPIAUCNS', dateStr(yearsAgo(years + 1))).then(function (raw) {
      const s = mc.since(mc.transform(raw, 'yoy'), yearsAgo(years));
      if (s.length) table.cpi.US = { cell: mc.seriesCell(s, 'M'), series: s, freq: 'M', src: 'fred' };
    }));
    jobs.push(from.fred('UNRATE', dateStr(yearsAgo(years))).then(function (s) {
      if (s.length) table.unemp.US = { cell: mc.seriesCell(s, 'M'), series: s, freq: 'M', src: 'fred' };
    }));
    begin(from);
    if (from !== saved) jobs.forEach(function (j) { j.then(renderTable, function () {}); }); // nguồn nào xong trước hiện trước, không chờ nguồn chậm nhất
    return Promise.allSettled(jobs).then(function (rs) {
      const bad = rs.filter(function (r) { return r.status === 'rejected'; });
      if (bad.length === rs.length) fail(from, 'table', bad[0].reason); else okBlock('table');
      renderTable();
      settle($('mc-tb'), MARK.table);
      end(from);
    });
  }

  function renderTable() {
    const ctry = mc.TABLE_COUNTRIES.map(function (id) { return mc.BY_ID[id]; });
    const head = '<thead><tr><th scope="col">Quốc gia</th>' + mc.INDICATORS.map(function (ind) {
      return '<th scope="col" title="' + esc(ind.note) + '">' + esc(ind.label) + '</th>';
    }).join('') + '</tr></thead>';
    const body = '<tbody>' + ctry.map(function (c) {
      return '<tr><th scope="row">' + esc(c.name) + '</th>' + mc.INDICATORS.map(function (ind) {
        const x = table[ind.id] && table[ind.id][c.id];
        if (!x || !x.cell) {
          const why = !ind.src ? 'Chưa có nguồn miễn phí' : ind.id === 'rate' && !c.bis ? 'BIS không có số liệu' : 'Chưa có số';
          return '<td class="mc-empty" title="' + esc(why) + '">—</td>';
        }
        const cl = x.cell;
        const nextTxt = cl.next ? 'IMF dự báo ' + mc.periodLabel(cl.next.t, 'A') + ': ' + fmt(cl.next.v, 1) + '%' : '';
        return '<td class="mc-cell" data-ind="' + ind.id + '" data-c="' + c.id + '" data-cell="' + ind.id + '-' + c.id + '" tabindex="0" role="button" title="' + esc(nextTxt || ind.note) + '">' +
          '<span class="mc-cell-v">' + fmt(cl.v, ind.id === 'rate' ? 2 : 1) + (ind.unit || '') + '</span>' +
          '<span class="mc-cell-p">' + mc.periodLabel(cl.t, cl.freq) + '</span></td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    paint($('mc-tb'), head + body, MARK.table);
    $('mc-tb-notes').innerHTML = mc.INDICATORS.map(function (ind) {
      return '<li><b>' + esc(ind.label) + ':</b> ' + esc(ind.note) + '</li>';
    }).join('');
  }

  $('mc-tb').addEventListener('click', function (e) {
    const td = e.target.closest('td[data-ind]');
    if (!td) return;
    const ind = mc.INDICATORS.find(function (x) { return x.id === td.dataset.ind; });
    const c = mc.BY_ID[td.dataset.c];
    const x = table[ind.id][c.id];
    const title = c.name + ': ' + ind.label;
    if (x.src === 'imf') {
      openChart(title, function () { return Promise.resolve(imfChart(x.series, ind.label)); });
    } else {
      const y = cfg.historyYears || 10;
      const s = x.freq === 'A' ? x.series : mc.since(x.series, yearsAgo(y));
      openChart(title, function () {
        return Promise.resolve({ series: s, freq: x.freq, dp: ind.id === 'rate' ? 2 : 1, unit: ind.unit, bars: x.freq === 'A',
          note: x.src === 'bis' ? 'Lãi suất điều hành cuối tháng (BIS).' : x.src === 'fred' ? 'FRED, theo tháng.' : ind.note });
      });
    }
  });
  $('mc-tb').addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('td[data-ind]')) { e.preventDefault(); e.target.click(); }
  });

  // ---------- Khối Việt Nam ----------
  const VN_ITEMS = [
    { id: 'exp', label: 'Xuất khẩu hàng hóa và dịch vụ', ind: 'NE.EXP.GNFS.CD', big: true },
    { id: 'imp', label: 'Nhập khẩu hàng hóa và dịch vụ', ind: 'NE.IMP.GNFS.CD', big: true },
    { id: 'fdi', label: 'FDI vào ròng', ind: 'BX.KLT.DINV.CD.WD', big: true },
    { id: 'credit', label: 'Tín dụng khu vực tư nhân (% GDP)', ind: 'FS.AST.PRVT.GD.ZS', unit: '%' },
    { id: 'gdpv', label: 'Tăng trưởng GDP', ind: 'NY.GDP.MKTP.KD.ZG', unit: '%' },
    { id: 'fx', label: 'Tỷ giá chính thức bình quân', ind: 'PA.NUS.FCRF', dp: 0 },
  ];
  const vn = {};

  function loadVietnam(from) {
    renderVietnam();
    begin(from);
    return Promise.allSettled(VN_ITEMS.map(function (it) {
      return from.wb(it.ind, ['VNM'], 15).then(function (o) { vn[it.id] = o.VNM || []; });
    })).then(function (rs) {
      const bad = rs.filter(function (r) { return r.status === 'rejected'; });
      if (bad.length === rs.length) fail(from, 'vietnam', bad[0].reason); else okBlock('vietnam');
      renderVietnam();
      settle($('mc-vn-grid'), MARK.vn);
      end(from);
    });
  }

  function renderVietnam() {
    paint($('mc-vn-grid'), VN_ITEMS.map(function (it) {
      const s = vn[it.id];
      const l = mc.latest(s);
      const val = !s ? '…' : !l ? '—' : it.big ? fmtBig(l.v) : fmt(l.v, it.dp == null ? 1 : it.dp) + (it.unit || '');
      const chg = l && l.prev != null && it.big ? '<span class="mc-q-chg ' + sign(l.chg) + '">' + (l.pct > 0 ? '+' : '') + fmt(l.pct, 1) + '% so năm trước</span>' : '';
      return '<button type="button" class="mc-vn-item" data-vn="' + it.id + '"' + (l ? '' : ' disabled') + '>' +
        '<span class="mc-q-label">' + esc(it.label) + '</span><span class="mc-q-val">' + esc(val) + '</span>' + chg +
        '<span class="mc-q-sub">' + (l ? 'Năm ' + mc.periodLabel(l.t, 'A') + ' · World Bank' : 'World Bank') + '</span></button>';
    }).join(''), MARK.vn);
    $('mc-vn-notes').innerHTML = [
      'Lãi suất điều hành NHNN, tỷ giá trung tâm hằng ngày, tăng trưởng tín dụng và giải ngân FDI theo tháng, xuất nhập khẩu theo tháng: chưa có nguồn miễn phí đọc được từ trình duyệt nên để trống.',
      'Số năm của World Bank thường trễ 1 năm. Tỷ giá USD/VND hiện tại xem ở ô phía trên (Vietcombank).',
    ].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  }

  $('mc-vn-grid').addEventListener('click', function (e) {
    const b = e.target.closest('[data-vn]');
    if (!b) return;
    const it = VN_ITEMS.find(function (x) { return x.id === b.dataset.vn; });
    const s = vn[it.id] || [];
    openChart('Việt Nam: ' + it.label, function () {
      return Promise.resolve({ series: it.big ? s.map(function (p) { return [p[0], p[1] / 1e9]; }) : s, freq: 'A', bars: true,
        dp: it.big ? 1 : it.dp == null ? 1 : it.dp, unit: it.big ? ' tỷ USD' : it.unit, note: 'World Bank (' + it.ind + '), theo năm.' });
    });
  });

  // ---------- Thị trường tài chính Việt Nam ----------
  // Tỷ giá Vietcombank (cùng nguồn ô USD/VND phía trên, đã có bộ nhớ đệm) + lãi suất cho vay / huy động / chênh lệch / thực theo năm của World Bank.
  // Tỷ giá trung tâm NHNN, lãi suất liên ngân hàng, lợi suất trái phiếu Chính phủ: chưa có nguồn miễn phí đọc được từ trình duyệt → ghi chú, không tự đặt số.
  const VNF_RATES = [
    { id: 'lend', label: 'Lãi suất cho vay', ind: 'FR.INR.LEND' },
    { id: 'dep', label: 'Lãi suất huy động', ind: 'FR.INR.DPST' },
    { id: 'gap', label: 'Chênh lệch cho vay – huy động', ind: 'FR.INR.LNDP' },
    { id: 'real', label: 'Lãi suất thực', ind: 'FR.INR.RINR' },
  ];
  const vnf = { fx: null, fxErr: null, rates: {} };

  function loadVnMarket(from) {
    renderVnMarket();
    begin(from);
    const jobs = [from.vcb().then(function (v) { vnf.fx = v; vnf.fxErr = null; }, function (e) { if (from !== saved) vnf.fxErr = e; throw e; })]
      .concat(VNF_RATES.map(function (it) {
        return from.wb(it.ind, ['VNM'], 20).then(function (o) { vnf.rates[it.id] = o.VNM || []; });
      }));
    return Promise.allSettled(jobs).then(function (rs) {
      const bad = rs.filter(function (r) { return r.status === 'rejected'; });
      if (bad.length === rs.length) fail(from, 'vnmarket', bad[0].reason); else okBlock('vnmarket');
      renderVnMarket();
      settle($('mc-vnf-rates'), MARK.vnf);
      end(from);
    });
  }

  function renderVnMarket() {
    const rows = mc.vcbRows(vnf.fx);
    $('mc-vnf-time').textContent = vnf.fx && isFinite(vnf.fx.time) ? 'Cập nhật ' + vnDateTime(vnf.fx.time) : '';
    paint($('mc-vnf-fx'), rows.length ? rows.map(function (r) {
      const dp = r.sell < 1000 ? 2 : 0;
      return '<tr><td><b>' + esc(r.code) + '</b> <span class="dim">' + esc(r.name) + '</span></td>' +
        '<td class="num">' + fmt(r.buy, dp) + '</td><td class="num">' + fmt(r.transfer, dp) + '</td><td class="num">' + fmt(r.sell, dp) + '</td>' +
        '<td class="num">' + (r.spread == null ? '—' : fmt(r.spread, 2) + '%') + '</td></tr>';
    }).join('') : '<tr><td colspan="5" class="state-msg ' + (vnf.fxErr ? 'is-error">Không tải được tỷ giá Vietcombank.' : vnf.fx ? 'is-empty">Chưa có số liệu.' : 'is-loading">Đang tải tỷ giá…') + '</td></tr>');
    paint($('mc-vnf-rates'), VNF_RATES.map(function (it) {
      const s = vnf.rates[it.id];
      const l = mc.latest(s);
      const val = !s ? '…' : !l ? '—' : fmt(l.v, 2) + '%';
      const chg = l && l.prev != null ? '<span class="mc-q-chg ' + sign(l.chg) + '">' + (l.chg > 0 ? '+' : '') + fmt(l.chg, 2) + ' điểm % so năm trước</span>' : '';
      return '<button type="button" class="mc-vn-item" data-vnf="' + it.id + '"' + (l ? '' : ' disabled') + '>' +
        '<span class="mc-q-label">' + esc(it.label) + '</span><span class="mc-q-val">' + esc(val) + '</span>' + chg +
        '<span class="mc-q-sub">' + (l ? 'Năm ' + mc.periodLabel(l.t, 'A') + ' · World Bank' : 'World Bank') + '</span></button>';
    }).join(''), MARK.vnf);
    $('mc-vnf-notes').innerHTML = [
      'Nguồn: tỷ giá niêm yết của Vietcombank (cập nhật vài lần trong ngày); lãi suất bình quân năm của World Bank (FR.INR.LEND, FR.INR.DPST, FR.INR.LNDP, FR.INR.RINR), thường trễ 1–2 năm.',
      'Chênh mua bán = (giá bán − giá mua chuyển khoản) / giá bán.',
      'Tỷ giá trung tâm NHNN, lãi suất liên ngân hàng và lợi suất trái phiếu Chính phủ 10 năm: chưa có nguồn miễn phí đọc được từ trình duyệt (trang NHNN, HNX không cho đọc chéo) nên để trống, không tự đặt số.',
    ].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  }

  $('mc-vnf-rates').addEventListener('click', function (e) {
    const b = e.target.closest('[data-vnf]');
    if (!b) return;
    const it = VNF_RATES.find(function (x) { return x.id === b.dataset.vnf; });
    const s = vnf.rates[it.id] || [];
    openChart('Việt Nam: ' + it.label, function () {
      return Promise.resolve({ series: s, freq: 'A', bars: true, dp: 2, unit: '%', note: 'World Bank (' + it.ind + '), theo năm.' });
    });
  });

  // ---------- Hộp biểu đồ lịch sử ----------
  // Mỗi biểu đồ đã mở trong phiên được nhớ (tiêu đề → hàm tải) để so sánh tối đa MAX_CMP chỉ tiêu khác trên cùng biểu đồ
  // (mỗi chuỗi một thang riêng, thang chuỗi so sánh đầu tiên ở trục phải); "Tải CSV" xuất mọi chuỗi đang vẽ.
  let chartToken = 0;
  const MAX_CMP = 2;
  const seen = new Map(); // tiêu đề → load
  const loaded = new Map(); // tiêu đề → Promise dữ liệu (giữ trong phiên)
  const dlg = { title: '', data: null, extras: [] };

  function loadOnce(title, load) { // giữ 30 phút (trang mở lâu trong khung thì tải lại)
    const c = loaded.get(title);
    if (c && Date.now() - c.at < 30 * 60000) return c.p;
    const p = load();
    loaded.set(title, { p: p, at: Date.now() });
    p.catch(function () { loaded.delete(title); });
    return p;
  }
  function slug(t) {
    return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'chi-tieu';
  }
  function freqOf(d) { return d && (d.freq === 'A' || d.freq === 'Q' || d.freq === 'M') ? d.freq : 'D'; }
  function actual(d) { // bỏ phần dự báo khi tóm tắt
    return d.forecastFrom ? d.series.filter(function (p) { return p[0] < d.forecastFrom; }) : d.series;
  }

  function buildDialog() {
    $('mc-dlg-close').addEventListener('click', function () { $('mc-dialog').close(); });
    $('mc-dialog').addEventListener('click', function (e) { if (e.target === $('mc-dialog')) $('mc-dialog').close(); });
    $('mc-dlg-cmp').addEventListener('change', function () {
      const t = this.value;
      this.value = '';
      if (!t || !seen.has(t) || dlg.extras.length >= MAX_CMP) return;
      const my = chartToken;
      $('mc-dlg-note').textContent = 'Đang tải ' + t + '…';
      loadOnce(t, seen.get(t)).then(function (d) {
        if (my !== chartToken) return;
        if (!d.series || !d.series.length) throw new Error('“' + t + '” không có số liệu.');
        if (!dlg.extras.some(function (x) { return x.title === t; })) dlg.extras.push({ title: t, data: d });
        renderDialog();
      }).catch(function (e) {
        if (my !== chartToken) return;
        $('mc-dlg-note').textContent = e.message || 'Không tải được số liệu để so sánh.';
      });
    });
    $('mc-dlg-legend').addEventListener('click', function (e) {
      const b = e.target.closest('[data-rm]');
      if (!b) return;
      dlg.extras = dlg.extras.filter(function (x) { return x.title !== b.dataset.rm; });
      renderDialog();
    });
    $('mc-dlg-csv').addEventListener('click', function () {
      if (!dlg.data || !dlg.data.series || !dlg.data.series.length) return;
      const list = [{ title: dlg.title, data: dlg.data }].concat(dlg.extras).map(function (x) {
        return { title: x.title, series: x.data.series, freq: freqOf(x.data), unit: x.data.unit };
      });
      const blob = new Blob([mc.seriesCsv(list)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'vi-mo-' + slug(dlg.title) + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
  }

  // load() → Promise<{ series, freq, dp, unit, bars, forecastFrom, note }>.
  function openChart(title, load) {
    const my = ++chartToken;
    seen.delete(title); seen.set(title, load);
    while (seen.size > 30) seen.delete(seen.keys().next().value);
    dlg.title = title; dlg.data = null; dlg.extras = [];
    $('mc-dlg-title').textContent = title;
    $('mc-dlg-chart').innerHTML = '<p class="state-msg is-loading">Đang tải…</p>';
    $('mc-dlg-note').textContent = '';
    $('mc-dlg-sum').textContent = '';
    $('mc-dlg-legend').innerHTML = '';
    $('mc-dlg-tools').hidden = true;
    if (!$('mc-dialog').open) $('mc-dialog').showModal();
    const p = load(); // biểu đồ chính luôn tải mới (cùng tiêu đề có thể là hàm tải khác), lưu lại cho so sánh
    loaded.set(title, { p: p, at: Date.now() });
    p.catch(function () { if (loaded.get(title) && loaded.get(title).p === p) loaded.delete(title); });
    p.then(function (d) {
      if (my !== chartToken) return;
      dlg.data = d;
      renderDialog();
    }).catch(function (e) {
      if (my !== chartToken) return;
      $('mc-dlg-chart').innerHTML = '<p class="state-msg is-error">' + esc(e.message || 'Không tải được số liệu.') + '</p>';
    });
  }

  function renderDialog() {
    const d = dlg.data;
    $('mc-dlg-note').textContent = d.note || '';
    $('mc-dlg-cmphint').hidden = !!d.frame;
    if (d.frame) { seen.delete(dlg.title); $('mc-dlg-chart').innerHTML = d.frame; return; } // khung nhúng: không có số để so sánh hay tải CSV
    if (!d.series || !d.series.length) {
      $('mc-dlg-chart').innerHTML = '<p class="state-msg is-empty">Không có số liệu.</p>';
      $('mc-dlg-tools').hidden = true;
      return;
    }
    $('mc-dlg-tools').hidden = false;
    // Tóm tắt kỳ mới nhất so với kỳ trước.
    const sm = mc.seriesSummary(actual(d));
    const dp = d.dp == null ? 1 : d.dp, unit = d.unit || '', fq = freqOf(d);
    const sign = function (v) { return v > 0 ? '+' : ''; };
    $('mc-dlg-sum').innerHTML = !sm ? '' :
      '<span>Kỳ mới nhất <b>' + esc(mc.periodLabel(sm.lastT, fq)) + '</b>: ' + fmt(sm.last, dp) + esc(unit) + '</span>' +
      (sm.prev != null ? '<span>Kỳ trước ' + esc(mc.periodLabel(sm.prevT, fq)) + ': ' + fmt(sm.prev, dp) + esc(unit) +
        ' (<b class="' + (sm.chg > 0 ? 'up' : sm.chg < 0 ? 'down' : '') + '">' + sign(sm.chg) + fmt(sm.chg, dp) +
        (sm.pct != null && Math.abs(sm.last) > 0 && !/%/.test(unit) ? ', ' + sign(sm.pct) + fmt(sm.pct * 100, 1) + '%' : '') + '</b>)</span>' : '') +
      '<span>Cao nhất ' + fmt(sm.hi, dp) + ' (' + esc(mc.periodLabel(sm.hiT, fq)) + '), thấp nhất ' + fmt(sm.lo, dp) + ' (' + esc(mc.periodLabel(sm.loT, fq)) + ')</span>';
    // Danh sách so sánh: biểu đồ khác đã mở trong phiên.
    const used = [dlg.title].concat(dlg.extras.map(function (x) { return x.title; }));
    const opts = Array.from(seen.keys()).reverse().filter(function (t) { return used.indexOf(t) < 0; });
    const sel = $('mc-dlg-cmp');
    sel.disabled = !opts.length || dlg.extras.length >= MAX_CMP;
    sel.innerHTML = '<option value="">' + (dlg.extras.length >= MAX_CMP ? 'Tối đa ' + MAX_CMP + ' chỉ tiêu so sánh' :
      opts.length ? 'So sánh với…' : 'Mở thêm biểu đồ khác để so sánh') + '</option>' +
      opts.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    $('mc-dlg-legend').innerHTML = !dlg.extras.length ? '' :
      '<span class="mc-lg"><i class="k0"></i>' + esc(dlg.title) + '</span>' +
      dlg.extras.map(function (x, k) {
        return '<span class="mc-lg"><i class="k' + (k + 1) + '"></i>' + esc(x.title) +
          ' <button type="button" class="mc-lg-x" data-rm="' + esc(x.title) + '" aria-label="Bỏ so sánh ' + esc(x.title) + '">×</button></span>';
      }).join('');
    drawChart($('mc-dlg-chart'), d, dlg.extras);
  }

  // Biểu đồ SVG: đường (hoặc cột cho số năm / tăng giảm), trục 0 nếu có số âm, rê chuột hiện giá trị.
  // extras (so sánh): đường thêm, mỗi chuỗi một thang; khi có so sánh, chuỗi chính vẽ đường và trục thời gian chung.
  function drawChart(box, d, extras) {
    extras = extras || [];
    const cmp = extras.length > 0;
    const s = d.series;
    const bars = d.bars && !cmp;
    // Màn hẹp: vẽ đúng bề rộng khung (không kéo méo chữ trục, chấm) và thấp hơn; từ 640px giữ khung 640×300 như cũ.
    const boxW = Math.round(box.clientWidth || 0);
    const narrow = boxW > 0 && boxW < 640;
    const W = narrow ? Math.max(300, boxW) : 640, H = narrow && W < 480 ? 220 : 300, L = 52, R = cmp ? 52 : 12, T = 12, B = 28;
    const scale = function (ser, withZero) {
      let lo = Math.min.apply(null, ser.map(function (p) { return p[1]; }));
      let hi = Math.max.apply(null, ser.map(function (p) { return p[1]; }));
      if (withZero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (hi === lo) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.08;
      hi += pad; if (!(withZero && lo === 0)) lo -= pad;
      return { lo: lo, hi: hi, y: function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); } };
    };
    const main = scale(s, bars);
    const lo = main.lo, hi = main.hi, y = main.y;
    const all = [s].concat(extras.map(function (x) { return x.data.series; }));
    const t0 = Math.min.apply(null, all.map(function (q) { return q[0][0]; }));
    const t1 = Math.max.apply(null, all.map(function (q) { return q[q.length - 1][0]; }));
    const n = s.length;
    const xt = function (t) { return t1 === t0 ? (L + W - R) / 2 : L + (t - t0) / (t1 - t0) * (W - L - R); };
    const x = bars
      ? function (i) { return L + (i + 0.5) * (W - L - R) / n; }
      : function (i) { return xt(s[i][0]); };
    const dp = d.dp == null ? 1 : d.dp;
    const unit = d.unit || '';
    let g = '';
    const ex = extras.map(function (it) { return scale(it.data.series, false); });
    // Lưới ngang 5 mức (trục trái = chuỗi chính, trục phải = chuỗi so sánh đầu tiên).
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      g += '<line class="mc-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
        '<text class="mc-axis" x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + fmt(v, Math.min(dp, 2)) + '</text>';
      if (cmp) {
        const e0 = ex[0], v2 = e0.lo + (e0.hi - e0.lo) * k / 4, dp2 = extras[0].data.dp == null ? 1 : extras[0].data.dp;
        g += '<text class="mc-axis k1" x="' + (W - R + 6) + '" y="' + (e0.y(v2) + 4).toFixed(1) + '" text-anchor="start">' + fmt(v2, Math.min(dp2, 2)) + '</text>';
      }
    }
    if (lo < 0 && hi > 0) g += '<line class="mc-zero" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>';
    // Nhãn trục thời gian: tối đa 6 mốc.
    const tf = d.freq === 'D' ? 'M' : d.freq;
    if (cmp) {
      for (let k = 0; k <= 5; k++) {
        const t = t0 + (t1 - t0) * k / 5;
        g += '<text class="mc-axis" x="' + xt(t).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + mc.periodLabel(t, tf === 'A' ? 'A' : 'M') + '</text>';
      }
    } else {
      const step = Math.max(1, Math.ceil(n / 6));
      for (let i = 0; i < n; i += step) {
        g += '<text class="mc-axis" x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + mc.periodLabel(s[i][0], tf) + '</text>';
      }
    }
    if (bars) {
      const bw = Math.max(2, (W - L - R) / n * 0.7);
      s.forEach(function (p, i) {
        const y0 = y(0), y1 = y(p[1]);
        const fc = d.forecastFrom && p[0] >= d.forecastFrom;
        g += '<rect class="mc-bar ' + (p[1] >= 0 ? 'pos' : 'neg') + (fc ? ' fc' : '') + '" x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + Math.min(y0, y1).toFixed(1) +
          '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '"/>';
      });
    } else {
      g += '<path class="mc-line" d="' + s.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[1]).toFixed(1); }).join('') + '"/>';
    }
    extras.forEach(function (it, k) {
      g += '<path class="mc-line k' + (k + 1) + '" d="' + it.data.series.map(function (p, i) {
        return (i ? 'L' : 'M') + xt(p[0]).toFixed(1) + ' ' + ex[k].y(p[1]).toFixed(1);
      }).join('') + '"/>';
    });
    g += '<line id="mc-hl" class="mc-hl" y1="' + T + '" y2="' + (H - B) + '" x1="-10" x2="-10"/><circle id="mc-hp" class="mc-hp" r="3.5" cx="-10" cy="-10"/>';
    box.innerHTML = '<div class="mc-tip" id="mc-tip"></div><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"' + (narrow ? ' style="height:' + H + 'px"' : '') + ' role="img" aria-label="Biểu đồ lịch sử">' + g + '</svg>';
    const tip = box.querySelector('#mc-tip');
    const show = function (i) {
      const p = s[i];
      let txt = mc.periodLabel(p[0], d.freq === 'D' ? 'D' : d.freq) + ': ' + fmt(p[1], dp) + unit + (d.forecastFrom && p[0] >= d.forecastFrom ? ' (dự báo)' : '');
      extras.forEach(function (it) {
        const q = mc.valueAt(it.data.series, p[0]);
        txt += ' · ' + it.title + ': ' + (q ? fmt(q[1], it.data.dp == null ? 1 : it.data.dp) + (it.data.unit || '') : '—');
      });
      tip.textContent = txt;
      box.querySelector('#mc-hl').setAttribute('x1', x(i)); box.querySelector('#mc-hl').setAttribute('x2', x(i));
      box.querySelector('#mc-hp').setAttribute('cx', x(i)); box.querySelector('#mc-hp').setAttribute('cy', y(p[1]));
    };
    show(n - 1);
    const svg = box.querySelector('svg');
    const pick = function (clientX) {
      const r = svg.getBoundingClientRect();
      const px = (clientX - r.left) / r.width * W;
      let best = 0, bd = Infinity;
      for (let i = 0; i < n; i++) { const dd = Math.abs(x(i) - px); if (dd < bd) { bd = dd; best = i; } }
      show(best);
    };
    svg.addEventListener('mousemove', function (e) { pick(e.clientX); });
    svg.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') pick(e.clientX); });
    svg.addEventListener('touchmove', function (e) { if (e.touches[0]) pick(e.touches[0].clientX); }, { passive: true });
    svg.addEventListener('mouseleave', function () { show(n - 1); });
  }

  // ---------- Chọn phạm vi Thế giới / Việt Nam (js/macro-vn-page.js) / Hàng hóa (js/commodity-page.js); hai phần sau chỉ chạy khi mở lần đầu ----------
  const VIEW_KEY = 'vst.macro.view';
  let vnStarted = false, booted = false;
  function setView(v) {
    v = v === 'vn' || (v === 'cmd' && cfg.commodities) ? v : 'world';
    $('mc-main').dataset.view = v;
    document.body.classList.toggle('fitpage', v === 'cmd'); // bảng và chi tiết gói trong một màn hình, tự cuộn bên trong
    if (v === 'cmd') {
      if (!cmd && VST.commodityPage) {
        cmd = VST.commodityPage.start({ saved: saved, gold: gold, paint: paint, settle: settle, fmt: fmt, openChart: openChart, drawChart: drawChart,
          weekly: weekly, begin: begin, end: end, fail: fail, okBlock: okBlock });
        if (booted) cmd.load(saved).then(sync).then(function () { return cmd.load(src); }); // chưa khởi động xong thì loadAll bên dưới lo
      } else if (cmd) cmd.show();
    }
    $('mc-view').querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === v); b.setAttribute('aria-pressed', String(b.dataset.view === v)); });
    try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* bỏ qua */ }
    if (v === 'vn' && !vnStarted && VST.macroVnPage) { vnStarted = true; VST.macroVnPage.start(ctx, { openChart: openChart, serverSyncs: function () { return sync().then(function () { return src.storeAlive() && Date.now() - src.lastAt(['vn']) < 2 * DAY; }); } }); }
  }
  $('mc-view').addEventListener('click', function (e) {
    const b = e.target.closest('button[data-view]');
    if (b) setView(b.dataset.view);
  });

  // ---------- Khởi động (sau khi mọi hằng số ở trên đã khai báo) ----------
  $('mc-view').querySelector('[data-view="cmd"]').hidden = !cfg.commodities;
  setView(location.hash === '#vn' ? 'vn' : location.hash === '#hang-hoa' ? 'cmd' : location.hash === '#world' ? 'world' : (function () { try { return localStorage.getItem(VIEW_KEY); } catch (e) { return null; } })());
  buildControls();
  buildDialog();
  renderMeetings();
  // 1) vẽ ngay bản đã lưu trên máy; 2) hỏi kho dùng chung, vẽ lại khối có số mới; 3) còn thiếu gì mới gọi thẳng nguồn.
  booted = true;
  loadAll(saved).then(function () { showTimes(); return sync(); }).then(function () { return loadAll(src); });
  // Đang mở trang: mỗi phút hỏi kho một lượt nhỏ, có tin hoặc số mới là hiện ngay. Hỏi được kho thì các lượt dưới không gọi nguồn nào.
  const visible = function () { return !document.hidden; };
  setInterval(function () { if (visible()) sync(); }, cfg.pullMs || 60000);
  document.addEventListener('visibilitychange', function () { if (visible()) sync(); });
  setInterval(function () { if (visible()) loadCalendar(src); }, cfg.calendarRefreshMs || 600000);
  setInterval(function () { if (visible()) loadNews(src); }, cfg.newsRefreshMs || 300000);
  setInterval(function () { if (visible()) loadQuotes(src); }, cfg.stripRefreshMs || 600000);
  setInterval(tick, 1000);
  setInterval(renderNews, 60000); // cập nhật "x phút trước"
});
