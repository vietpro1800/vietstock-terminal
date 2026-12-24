// Trang giới thiệu (login.html): phần dưới màn đăng nhập Trái Đất — dải số liệu thị trường chạy trực tiếp, thẻ
// "Thị trường hôm nay" (VN-Index trong phiên, chỉ số, vàng, coin, rổ VN30), giới thiệu 4 thị trường và các tính năng,
// hiệu ứng hiện dần khi cuộn. Người chưa đăng nhập xem được: chỉ dùng nguồn công khai gọi thẳng từ trình duyệt
// (VST.VndirectSource, VST.BinanceSource trong data.js), không gọi Supabase / edge function.
// Hàm thuần ở VST.landing (kiểm thử: node tests/landing.test.js); phần trang chỉ chạy khi có #lp.
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600; // giờ VN = UTC + 7 (giây)

  // ---------- Hàm thuần ----------
  // Nến "giữ chỗ" VNDirect tạo cho phiên hôm nay lúc mở cửa khi chưa có giao dịch: khối lượng 0, O = H = L = C = giá
  // đóng cửa phiên trước. Hàm thuần.
  function emptyBar(b, prev) {
    return !!(b && prev && b.volume === 0 && b.high === b.low && b.close === prev.close);
  }
  // Giá cuối, thay đổi so với nến trước. bars: [{ time, close }] tăng dần theo thời gian. Nến giữ chỗ cuối cùng bị bỏ qua
  // (đầu phiên mọi chỉ số / mã sẽ hiện 0,00% dù chưa có số mới) → hiện thay đổi của phiên gần nhất có giao dịch.
  function quote(bars) {
    if (bars && bars.length > 2 && emptyBar(bars[bars.length - 1], bars[bars.length - 2])) bars = bars.slice(0, -1);
    if (!bars || bars.length < 2) return null;
    const last = bars[bars.length - 1], prev = bars[bars.length - 2];
    const chg = last.close - prev.close;
    return { close: last.close, prev: prev.close, chg: chg, pct: prev.close ? chg / prev.close * 100 : 0, time: last.time };
  }

  // 'up' | 'down' | 'ref' theo thay đổi (eps để số làm tròn 0,00 không thành tăng / giảm).
  function tone(chg, eps) {
    const e = eps == null ? 1e-9 : eps;
    return chg > e ? 'up' : chg < -e ? 'down' : 'ref';
  }

  // Ngày theo giờ VN (số ngày kể từ 1970) của một mốc Unix giây.
  function vnDay(t) { return Math.floor((t + VN) / 86400); }

  // Nến của phiên cuối cùng (cùng ngày giờ VN với nến cuối).
  function lastSession(bars) {
    if (!bars || !bars.length) return [];
    const d = vnDay(bars[bars.length - 1].time);
    let i = bars.length - 1;
    while (i > 0 && vnDay(bars[i - 1].time) === d) i--;
    return bars.slice(i);
  }

  // Đường SVG nối các giá trị trong khung w×h (cách mép pad). ref (tùy chọn) được tính vào khoảng giá trị để
  // đường tham chiếu luôn nằm trong khung. Trả { line, area, y(v), x(i), min, max }.
  function sparkPath(values, w, h, pad, ref) {
    const vals = (values || []).filter(function (v) { return isFinite(v); });
    const p = pad == null ? 2 : pad;
    if (vals.length < 2) return { line: '', area: '', min: NaN, max: NaN, x: function () { return 0; }, y: function () { return h / 2; } };
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (isFinite(ref)) { min = Math.min(min, ref); max = Math.max(max, ref); }
    if (max === min) { max += 1; min -= 1; }
    const n = vals.length;
    const x = function (i) { return p + (w - 2 * p) * (n === 1 ? 0 : i / (n - 1)); };
    const y = function (v) { return p + (h - 2 * p) * (1 - (v - min) / (max - min)); };
    let line = '';
    for (let i = 0; i < n; i++) line += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(vals[i]).toFixed(1);
    const area = line + 'L' + x(n - 1).toFixed(1) + ' ' + (h - p).toFixed(1) + 'L' + x(0).toFixed(1) + ' ' + (h - p).toFixed(1) + 'Z';
    return { line: line, area: area, min: min, max: max, x: x, y: y };
  }

  // Độ đậm ô nhiệt 0..1 theo % thay đổi (biên độ HOSE ±7% = đậm nhất).
  function heat(pct, cap) {
    const c = cap || 7;
    if (!isFinite(pct)) return 0;
    return Math.min(1, Math.abs(pct) / c);
  }

  // Đếm số mã tăng / giảm / đứng từ { mã: { pct } }.
  function breadth(quotes) {
    const out = { up: 0, down: 0, ref: 0 };
    Object.keys(quotes || {}).forEach(function (k) {
      const q = quotes[k];
      if (q && isFinite(q.pct)) out[tone(q.pct, 0.005)]++;
    });
    return out;
  }

  // Số kiểu VN: 1.234,56.
  function fmt(v, d) {
    if (!isFinite(v)) return '—';
    const dd = d == null ? 2 : d;
    return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: dd, maximumFractionDigits: dd });
  }
  function signed(v, d) { return (v > 0 ? '+' : '') + fmt(v, d); }

  // Bộ sinh số ngẫu nhiên có hạt giống (hình minh họa vẽ giống nhau mỗi lần tải).
  function rng(seed) {
    let s = seed | 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Chuỗi nến giả lập (hình minh họa khi chưa có dữ liệu thật): đi ngẫu nhiên có xu hướng tăng nhẹ.
  function fakeBars(n, seed) {
    const r = rng(seed || 7);
    const out = [];
    let c = 100;
    for (let i = 0; i < n; i++) {
      const o = c;
      c = Math.max(10, o * (1 + (r() - 0.46) * 0.04));
      const hi = Math.max(o, c) * (1 + r() * 0.012), lo = Math.min(o, c) * (1 - r() * 0.012);
      out.push({ time: i * 86400, open: o, high: hi, low: lo, close: c, volume: 50 + r() * 100 });
    }
    return out;
  }

  // Trung bình động đơn giản (null ở các nến đầu chưa đủ kỳ).
  function sma(values, k) {
    const out = [];
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= k) sum -= values[i - k];
      out.push(i >= k - 1 ? sum / k : null);
    }
    return out;
  }

  const L = { quote: quote, emptyBar: emptyBar, tone: tone, vnDay: vnDay, lastSession: lastSession, sparkPath: sparkPath, heat: heat,
    breadth: breadth, fmt: fmt, signed: signed, rng: rng, fakeBars: fakeBars, sma: sma };
  VST.landing = L;

  if (typeof document === 'undefined') return;
  const page = document.getElementById('lp');
  if (!page) return;

  // ---------- Trang ----------
  const doc = document;
  const $ = function (sel, el) { return (el || doc).querySelector(sel); };
  const $$ = function (sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); };
  const reduced = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  if (reduced) doc.documentElement.classList.add('lp-still');
  else if ('IntersectionObserver' in root) doc.documentElement.classList.add('lp-anim');

  const INDEXES = [
    { symbol: 'VNINDEX', name: 'VN-Index', d: 2 }, { symbol: 'VN30', name: 'VN30', d: 2 }, { symbol: 'HNX', name: 'HNX', d: 2 },
    { symbol: 'UPCOM', name: 'UPCoM', d: 2 }, { symbol: 'VN30F1M', name: 'VN30F1M', d: 1 },
  ].filter(function (x) { return !VST.exchanges || VST.exchanges.liveIndex(x.symbol); }); // HNX-Index ngừng tính sau 23/12/2026
  const WORLD = [
    { symbol: 'XAUUSD', name: 'Vàng', d: 2, unit: 'USD/oz' }, { symbol: 'BTCUSD', name: 'Bitcoin', d: 0, unit: 'USD' },
    { symbol: 'ETHUSD', name: 'Ethereum', d: 2, unit: 'USD' }, { symbol: 'EURUSD', name: 'EUR/USD', d: 4, unit: '' },
  ];
  const ALL = INDEXES.concat(WORLD);
  const cfg = VST.config || {};
  const groups = (cfg.priceboard && cfg.priceboard.groups) || [];
  const vn30Group = groups.filter(function (g) { return g.id === 'VN30'; })[0];
  const VN30 = vn30Group ? vn30Group.symbols.slice() : [];
  const LIVE_MS = 60000, IDLE_MS = 10 * 60000;
  const clock = VST.marketClock;

  const startAt = Date.now() + 600; // để thẻ đăng nhập (và lệnh chuyển trang khi đã đăng nhập) chạy trước
  const state = { daily: {}, quotes: {}, intraday: null, vn30: {}, at: 0, loading: false, vn30At: 0 };
  const vnd = VST.VndirectSource ? new VST.VndirectSource({ batchSize: 5 }) : null;
  const bin = VST.BinanceSource ? new VST.BinanceSource(cfg.globalAssets || []) : null;

  // ---- Dải số liệu chạy dưới màn đầu ----
  const track = $('#lp-track');
  function tickerItem(x, hidden) {
    const q = state.quotes[x.symbol];
    const t = q ? tone(q.chg, 0.00005) : '';
    const bars = state.daily[x.symbol];
    let spark = '';
    if (bars && bars.length > 2) {
      const sp = sparkPath(bars.slice(-30).map(function (b) { return b.close; }), 46, 16, 1.5);
      spark = '<svg class="lp-tk-spark" viewBox="0 0 46 16" aria-hidden="true"><path d="' + sp.line + '"/></svg>';
    }
    return '<span class="lp-tk ' + t + '"' + (hidden ? ' aria-hidden="true"' : '') + '><b>' + esc(x.name) + '</b>' +
      (q ? '<span class="lp-tk-px num">' + fmt(q.close, x.d) + '</span>' + spark +
        '<span class="lp-tk-chg num">' + (t === 'up' ? '▲' : t === 'down' ? '▼' : '■') + ' ' + signed(q.pct, 2) + '%</span>'
        : '<span class="lp-tk-px dim">—</span>') + '</span>';
  }
  function renderTicker() {
    if (!track) return;
    const run = function (hidden) { return '<div class="lp-tk-run">' + ALL.map(function (x) { return tickerItem(x, hidden); }).join('') + '</div>'; };
    track.innerHTML = run(false) + run(true);
  }

  // ---- Trạng thái phiên HOSE (đồng hồ chạy mỗi giây) ----
  function tickClock() {
    if (!clock || doc.hidden) return;
    const now = Date.now(), p = clock.phase(now);
    $$('[data-lp-phase]').forEach(function (el) { el.textContent = p.label; });
    $$('[data-lp-next]').forEach(function (el) { el.textContent = p.next.label + ' sau ' + clock.countdown(p.next.at - now); });
    $$('.lp-phase').forEach(function (el) { el.dataset.phase = p.id; });
    // Lần tải trước không lấy được gì (mạng, máy chủ lỗi): thử lại mỗi phút kể cả ngoài giờ.
    if (!state.loading && now >= startAt && now - state.at >= (p.live || state.failed ? LIVE_MS : IDLE_MS)) load();
  }

  // ---- Tải số liệu ----
  async function load() {
    if (state.loading || doc.hidden) return;
    state.loading = true;
    const jobs = [];
    if (vnd) {
      jobs.push(vnd.getHistoryBatch(INDEXES.map(function (x) { return x.symbol; }), { label: 'Ngày', resolution: 'D', days: 75 })
        .then(function (res) { INDEXES.forEach(function (x) { const r = res[x.symbol]; if (r && r.bars && r.bars.length) state.daily[x.symbol] = r.bars; }); })
        .catch(function () {}));
      const now = Math.floor(Date.now() / 1000);
      jobs.push(vnd.getHistoryRange('VNINDEX', now - 7 * 86400, now, '1')
        .then(function (bars) { const s = lastSession(bars); if (s.length > 1) state.intraday = s; })
        .catch(function () {}));
    }
    if (bin) {
      WORLD.forEach(function (x) {
        if (!bin.has(x.symbol)) return;
        jobs.push(bin.getHistory(x.symbol, { label: 'Ngày', resolution: 'D', days: 75 })
          .then(function (bars) { if (bars && bars.length) state.daily[x.symbol] = bars; })
          .catch(function () {}));
      });
    }
    await Promise.all(jobs);
    ALL.forEach(function (x) { const q = quote(state.daily[x.symbol]); if (q) state.quotes[x.symbol] = q; });
    state.failed = !Object.keys(state.quotes).length;
    state.at = Date.now();
    state.loading = false;
    renderAll();
    // Rổ VN30: 30 lượt gọi, chỉ tải khi khối Thị trường hôm nay sắp hiện ra và tối đa mỗi phút một lần.
    if (marketSeen) loadVn30();
  }

  async function loadVn30() {
    if (!vnd || !VN30.length || Date.now() - state.vn30At < LIVE_MS - 2000) return;
    state.vn30At = Date.now();
    try {
      const res = await vnd.getHistoryBatch(VN30, { label: 'Ngày', resolution: 'D', days: 10 });
      VN30.forEach(function (s) { const q = res[s] && quote(res[s].bars); if (q) state.vn30[s] = q; });
    } catch (e) { /* lỗi mạng: giữ số cũ */ }
    renderHeat();
  }

  function renderAll() {
    renderTicker();
    renderVni();
    renderCards();
    renderHeat();
    renderArtCandles();
    $$('[data-lp-mirror]').forEach(function (el) {
      const q = state.quotes[el.dataset.lpMirror];
      if (q) { el.textContent = fmt(q.close, 2); el.dataset.tone = tone(q.chg, 0.005); }
    });
    const stamp = clock ? clock.vnTime(state.at).slice(0, 5) : '';
    $$('[data-lp-stamp]').forEach(function (el) { el.textContent = state.failed ? 'Chưa có số liệu' : stamp ? 'Cập nhật ' + stamp : ''; });
  }

  // ---- Thẻ VN-Index trong phiên ----
  const vni = $('#lp-vni');
  function renderVni() {
    if (!vni) return;
    const q = state.quotes.VNINDEX;
    if (q) {
      const t = tone(q.chg, 0.005);
      const px = $('.lp-vni-px', vni), chg = $('.lp-vni-chg', vni);
      const old = px.dataset.v;
      px.textContent = fmt(q.close, 2);
      px.dataset.v = q.close;
      chg.textContent = signed(q.chg, 2) + ' (' + signed(q.pct, 2) + '%)';
      vni.dataset.tone = t;
      if (old && +old !== q.close && !reduced) flash(px, +old < q.close ? 'up' : 'down');
    }
    const bars = state.intraday;
    const svg = $('svg.lp-vni-chart', vni);
    if (!bars && !q && state.at) $('.lp-vni-date', vni).textContent = 'Chưa lấy được số liệu. Trang tự thử lại sau 1 phút.';
    if (!bars || !svg) return;
    if (svg._lp) svg.classList.add('lp-drawn'); // lượt cập nhật sau: không vẽ lại hiệu ứng
    const W = 640, H = 240, P = 8;
    const ref = q ? q.prev : bars[0].open;
    const vals = bars.map(function (b) { return b.close; });
    const sp = sparkPath(vals, W, H, P, ref);
    const yRef = sp.y(ref).toFixed(1);
    const lastX = sp.x(vals.length - 1).toFixed(1), lastY = sp.y(vals[vals.length - 1]).toFixed(1);
    const d0 = new Date((bars[0].time + VN) * 1000);
    const dateTxt = String(d0.getUTCDate()).padStart(2, '0') + '/' + String(d0.getUTCMonth() + 1).padStart(2, '0');
    svg.innerHTML =
      '<defs><linearGradient id="lp-vni-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="lp-g0"/><stop offset="1" class="lp-g1"/></linearGradient></defs>' +
      '<line class="lp-vni-ref" x1="' + P + '" x2="' + (W - P) + '" y1="' + yRef + '" y2="' + yRef + '"/>' +
      '<path class="lp-vni-area" d="' + sp.area + '"/>' +
      '<path class="lp-vni-line" pathLength="1" d="' + sp.line + '"/>' +
      '<circle class="lp-vni-dot" cx="' + lastX + '" cy="' + lastY + '" r="4"/>' +
      '<line class="lp-vni-cross" x1="0" x2="0" y1="' + P + '" y2="' + (H - P) + '" hidden/>';
    $('.lp-vni-date', vni).textContent = 'Phiên ' + dateTxt + ' · ' + bars.length + ' phút';
    svg._lp = { bars: bars, sp: sp, W: W, ref: ref };
  }
  if (vni) {
    const svg = $('svg.lp-vni-chart', vni), tip = $('.lp-vni-tip', vni);
    const hide = function () { tip.hidden = true; const c = $('.lp-vni-cross', svg); if (c) c.setAttribute('hidden', ''); };
    svg.addEventListener('pointermove', function (e) {
      const m = svg._lp;
      if (!m) return;
      const r = svg.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const i = Math.max(0, Math.min(m.bars.length - 1, Math.round(fx * (m.bars.length - 1))));
      const b = m.bars[i], x = m.sp.x(i);
      const c = $('.lp-vni-cross', svg);
      c.setAttribute('x1', x); c.setAttribute('x2', x); c.removeAttribute('hidden');
      const d = new Date((b.time + VN) * 1000);
      tip.innerHTML = '<b class="num">' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + '</b> ' +
        '<span class="num">' + fmt(b.close, 2) + '</span> <span class="num ' + tone(b.close - m.ref, 0.005) + '">' + signed(b.close - m.ref, 2) + '</span>';
      tip.hidden = false;
      // Kẹp theo px để hộp số (canh giữa bằng translateX(-50%)) không lấn ra ngoài khung ở màn hẹp.
      const boxW = (tip.offsetParent || svg).clientWidth || r.width, half = tip.offsetWidth / 2;
      tip.style.left = Math.min(Math.max(x / m.W * boxW, half), Math.max(half, boxW - half)) + 'px';
    });
    svg.addEventListener('pointerleave', hide);
  }

  // ---- Thẻ nhỏ: chỉ số, vàng, coin ----
  const cardsEl = $('#lp-cards');
  function renderCards() {
    if (!cardsEl) return;
    const items = ALL.filter(function (x) { return x.symbol !== 'VNINDEX'; });
    if (!cardsEl.children.length) {
      cardsEl.innerHTML = items.map(function (x) {
        return '<div class="lp-card" data-sym="' + x.symbol + '"><div class="lp-card-head"><b>' + esc(x.name) + '</b>' +
          (x.unit ? '<small>' + esc(x.unit) + '</small>' : '') + '</div>' +
          '<div class="lp-card-px num">—</div><div class="lp-card-chg num"></div>' +
          '<svg class="lp-card-spark" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"></svg></div>';
      }).join('');
    }
    items.forEach(function (x) {
      const el = cardsEl.querySelector('[data-sym="' + x.symbol + '"]');
      const q = state.quotes[x.symbol], bars = state.daily[x.symbol];
      if (!el || !q) return;
      const t = tone(q.chg, 0.00005);
      el.dataset.tone = t;
      const px = $('.lp-card-px', el), old = px.dataset.v;
      px.textContent = fmt(q.close, x.d);
      px.dataset.v = q.close;
      if (old && +old !== q.close && !reduced) flash(px, +old < q.close ? 'up' : 'down');
      $('.lp-card-chg', el).textContent = signed(q.chg, x.d) + ' (' + signed(q.pct, 2) + '%)';
      if (bars && bars.length > 2) {
        const sp = sparkPath(bars.slice(-40).map(function (b) { return b.close; }), 120, 34, 2);
        $('.lp-card-spark', el).innerHTML = '<path class="lp-sp-area" d="' + sp.area + '"/><path class="lp-sp-line" d="' + sp.line + '"/>';
      }
    });
  }

  // ---- Rổ VN30 ----
  const heatEl = $('#lp-heat');
  function renderHeat() {
    if (!heatEl || !VN30.length) return;
    if (!heatEl.children.length) {
      heatEl.innerHTML = VN30.map(function (s) {
        return '<div class="lp-ht" data-sym="' + s + '"><b>' + s + '</b><span class="num">—</span></div>';
      }).join('');
    }
    VN30.forEach(function (s) {
      const el = heatEl.querySelector('[data-sym="' + s + '"]');
      const q = state.vn30[s];
      if (!el || !q) return;
      el.dataset.tone = tone(q.pct, 0.005);
      el.style.setProperty('--a', (0.18 + 0.82 * heat(q.pct)).toFixed(2));
      el.querySelector('span').textContent = signed(q.pct, 2) + '%';
      el.title = s + ': ' + fmt(q.close, 2) + ' (' + signed(q.pct, 2) + '%)';
    });
    const b = breadth(state.vn30);
    const sum = $('#lp-heat-sum');
    if (sum && !(b.up + b.down + b.ref) && state.vn30At && !Object.keys(state.vn30).length) sum.textContent = 'Chưa lấy được số liệu';
    if (sum && b.up + b.down + b.ref) {
      sum.innerHTML = '<span class="up">' + b.up + ' tăng</span> · <span class="ref">' + b.ref + ' đứng</span> · <span class="down">' + b.down + ' giảm</span>';
    }
  }

  function flash(el, dir) {
    el.classList.remove('lp-flash-up', 'lp-flash-down');
    void el.offsetWidth;
    el.classList.add('lp-flash-' + dir);
  }

  // ---------- Hình minh họa tính năng (SVG vẽ bằng JS) ----------
  function svgEl(vb, cls) {
    const s = doc.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', vb);
    s.setAttribute('class', 'lp-art-svg ' + (cls || ''));
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  // Đồ thị kỹ thuật: nến + MA20 + khối lượng. Dùng 60 phiên VN-Index thật khi đã tải, chưa có thì nến giả lập.
  function candlesSvg(bars) {
    const W = 400, H = 230, top = 10, priceH = 160, volTop = 180, volH = 40;
    const b = bars.slice(-60);
    const closes = b.map(function (x) { return x.close; });
    const ma = sma(closes, Math.min(20, Math.max(2, b.length - 1)));
    let lo = Infinity, hi = -Infinity, vmax = 0;
    b.forEach(function (x) { lo = Math.min(lo, x.low); hi = Math.max(hi, x.high); vmax = Math.max(vmax, x.volume || 0); });
    if (hi === lo) hi = lo + 1;
    const step = W / b.length, cw = Math.max(2, step * 0.62);
    const y = function (v) { return top + priceH * (1 - (v - lo) / (hi - lo)); };
    let out = '';
    for (let g = 0; g <= 3; g++) out += '<line class="lp-a-grid" x1="0" x2="' + W + '" y1="' + (top + priceH * g / 3).toFixed(1) + '" y2="' + (top + priceH * g / 3).toFixed(1) + '"/>';
    b.forEach(function (x, i) {
      const cx = step * i + step / 2, up = x.close >= x.open;
      const y1 = y(Math.max(x.open, x.close)), y2 = y(Math.min(x.open, x.close));
      out += '<g class="lp-a-c ' + (up ? 'up' : 'down') + '" style="--i:' + i + '">' +
        '<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + y(x.high).toFixed(1) + '" y2="' + y(x.low).toFixed(1) + '"/>' +
        '<rect x="' + (cx - cw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + Math.max(1, y2 - y1).toFixed(1) + '"/>' +
        (vmax ? '<rect class="lp-a-vol" x="' + (cx - cw / 2).toFixed(1) + '" y="' + (volTop + volH * (1 - (x.volume || 0) / vmax)).toFixed(1) +
          '" width="' + cw.toFixed(1) + '" height="' + (volH * (x.volume || 0) / vmax).toFixed(1) + '"/>' : '') + '</g>';
    });
    let path = '';
    ma.forEach(function (v, i) { if (v != null) path += (path ? 'L' : 'M') + (step * i + step / 2).toFixed(1) + ' ' + y(v).toFixed(1); });
    out += '<path class="lp-a-ma" pathLength="1" d="' + path + '"/>';
    return out;
  }
  function renderArtCandles() {
    const el = $('[data-art="candles"]');
    if (!el) return;
    const real = state.daily.VNINDEX && state.daily.VNINDEX.length > 30;
    if (el.dataset.real === '1' && !real) return;
    if (el.dataset.real === '1' && real && el._n === state.daily.VNINDEX.length && el._last === state.quotes.VNINDEX.close) return;
    const bars = real ? state.daily.VNINDEX : fakeBars(60, 11);
    let s = el.querySelector('svg');
    if (!s) { s = svgEl('0 0 400 230', 'lp-art-candles'); el.prepend(s); } else if (el.closest('.is-in')) s.classList.add('lp-drawn');
    s.innerHTML = candlesSvg(bars);
    el.dataset.real = real ? '1' : '0';
    const cap = el.querySelector('.lp-art-cap');
    if (cap) cap.textContent = real ? 'VN-Index 60 phiên gần nhất' : 'Hình minh họa';
    if (real) { el._n = bars.length; el._last = state.quotes.VNINDEX.close; }
  }

  // Quant: bảng xếp hạng chiến lược (minh họa).
  function artRank(el) {
    const rows = [['Phá đỉnh 20 phiên', 0.92], ['MACD cắt lên', 0.78], ['SuperTrend', 0.66], ['RSI quá bán', 0.54], ['Bollinger bật đáy', 0.41], ['Ichimoku', 0.3]];
    el.insertAdjacentHTML('afterbegin', '<ol class="lp-a-rank">' + rows.map(function (r, i) {
      return '<li style="--i:' + i + ';--w:' + r[1] + '"><span>' + (i + 1) + '</span><b>' + r[0] + '</b><i></i></li>';
    }).join('') + '</ol>');
  }

  // Xếp hạng cơ bản: bông tuyết 5 trục (minh họa).
  function artSnow(el) {
    const axes = ['Định giá', 'Tăng trưởng', 'Hiệu quả', 'Sức khỏe', 'Cổ tức'];
    const v = [0.72, 0.86, 0.9, 0.64, 0.5];
    const cx = 150, cy = 118, R = 88;
    const pt = function (i, k) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / axes.length;
      return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k];
    };
    const poly = function (k) { return axes.map(function (_, i) { return pt(i, typeof k === 'number' ? k : k[i]).map(function (n) { return n.toFixed(1); }).join(','); }).join(' '); };
    let out = '';
    [0.25, 0.5, 0.75, 1].forEach(function (k) { out += '<polygon class="lp-a-web" points="' + poly(k) + '"/>'; });
    axes.forEach(function (name, i) {
      const p = pt(i, 1), q = pt(i, 1.2);
      out += '<line class="lp-a-web" x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '"/>' +
        '<text class="lp-a-lbl" x="' + q[0].toFixed(1) + '" y="' + (q[1] + 4).toFixed(1) + '" text-anchor="middle">' + name + '</text>';
    });
    out += '<polygon class="lp-a-snow" points="' + poly(v) + '"/>';
    const s = svgEl('0 0 300 236', 'lp-art-snow');
    s.innerHTML = out;
    el.prepend(s);
  }

  // Bảng giá & bản đồ nhiệt: các ô ngành to nhỏ khác nhau (minh họa).
  function artHeat(el) {
    const r = rng(23);
    const names = ['VCB', 'BID', 'CTG', 'TCB', 'HPG', 'FPT', 'VHM', 'VIC', 'MWG', 'GAS', 'SSI', 'MSN', 'VNM', 'ACB', 'MBB', 'VPB', 'PLX', 'POW', 'DGC', 'REE'];
    el.insertAdjacentHTML('afterbegin', '<div class="lp-a-heat">' + names.map(function (n, i) {
      const pct = (r() - 0.45) * 13;
      const span = i < 3 ? 'w2 h2' : i < 7 ? 'w2' : '';
      return '<span class="' + span + '" data-tone="' + tone(pct, 0.05) + '" style="--a:' + (0.25 + 0.75 * heat(pct)).toFixed(2) + ';--i:' + i + '"><b>' + n + '</b>' + signed(pct, 1) + '%</span>';
    }).join('') + '</div>');
  }

  // Vĩ mô: cột + đường (minh họa).
  function artMacro(el) {
    const r = rng(5);
    const W = 400, H = 220, n = 16;
    let out = '';
    let line = '';
    for (let i = 0; i < n; i++) {
      const v = 0.35 + r() * 0.5, x = 16 + i * (W - 32) / n, bw = (W - 32) / n * 0.6;
      out += '<rect class="lp-a-bar" style="--i:' + i + '" x="' + x.toFixed(1) + '" y="' + (H - 20 - v * 150).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (v * 150).toFixed(1) + '"/>';
      const lv = 0.5 + Math.sin(i / 2.4) * 0.22 + r() * 0.06;
      line += (i ? 'L' : 'M') + (x + bw / 2).toFixed(1) + ' ' + (H - 20 - lv * 160).toFixed(1);
    }
    out += '<line class="lp-a-grid" x1="0" x2="' + W + '" y1="' + (H - 20) + '" y2="' + (H - 20) + '"/>';
    out += '<path class="lp-a-ma" pathLength="1" d="' + line + '"/>';
    const s = svgEl('0 0 400 220', 'lp-art-macro');
    s.innerHTML = out;
    el.prepend(s);
  }

  // Danh mục giả lập: đường tài sản so với VN-Index, điểm mua / bán (minh họa).
  function artPaper(el) {
    const a = fakeBars(70, 31).map(function (b) { return b.close; });
    const r = rng(3);
    const bench = []; let c = 100;
    for (let i = 0; i < 70; i++) { c *= 1 + (r() - 0.48) * 0.018; bench.push(c); }
    const all = a.concat(bench);
    const W = 400, H = 220;
    // hai đường cùng một thang
    const min = Math.min.apply(null, all), max = Math.max.apply(null, all);
    const y = function (v) { return 14 + (H - 28) * (1 - (v - min) / (max - min)); };
    const x = function (i) { return 14 + (W - 28) * i / (a.length - 1); };
    const path = function (arr) { return arr.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(''); };
    let out = '<path class="lp-a-bench" d="' + path(bench) + '"/><path class="lp-a-eq" pathLength="1" d="' + path(a) + '"/>';
    [[12, 'up'], [27, 'down'], [38, 'up'], [55, 'down'], [61, 'up']].forEach(function (m, i) {
      out += '<circle class="lp-a-mark ' + m[1] + '" style="--i:' + i + '" cx="' + x(m[0]).toFixed(1) + '" cy="' + y(a[m[0]]).toFixed(1) + '" r="5"/>';
    });
    const s = svgEl('0 0 400 220', 'lp-art-paper');
    s.innerHTML = out;
    el.prepend(s);
  }

  const ARTS = { rank: artRank, snow: artSnow, heat: artHeat, macro: artMacro, paper: artPaper };
  $$('[data-art]').forEach(function (el) { const f = ARTS[el.dataset.art]; if (f) f(el); });
  renderArtCandles();

  // ---------- Hiện dần khi cuộn, đếm số ----------
  function countUp(el) {
    const end = +el.dataset.count, suffix = el.dataset.suffix || '';
    if (reduced || !root.requestAnimationFrame) { el.textContent = fmt(end, 0) + suffix; return; }
    const t0 = performance.now(), dur = 1400;
    const step = function (t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(end * e), 0) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  let marketSeen = false;
  function onSeen(el) {
    el.classList.add('is-in');
    $$('[data-count]', el).forEach(countUp);
    if (el.id === 'lp-market' || el.closest('#lp-market')) { marketSeen = true; loadVn30(); }
  }
  const reveal = $$('.lp-reveal');
  if ('IntersectionObserver' in root && !reduced) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { onSeen(en.target); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
    reveal.forEach(function (el) { io.observe(el); });
    // Khối thị trường: tải rổ VN30 sớm hơn một chút (trước khi cuộn tới).
    const mk = $('#lp-market');
    if (mk) {
      const io2 = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { marketSeen = true; loadVn30(); io2.disconnect(); } }, { rootMargin: '400px 0px' });
      io2.observe(mk);
    }
  } else {
    reveal.forEach(onSeen);
    marketSeen = true;
  }

  // ---------- Thanh trên cùng hiện khi cuộn qua màn đầu; video Trái Đất dừng khi bị che ----------
  const hero = $('.auth-hero'), bar = $('#lp-bar'), video = $('#hz-video');
  if (hero && 'IntersectionObserver' in root) {
    new IntersectionObserver(function (en) {
      const out = !en[0].isIntersecting;
      if (bar) bar.classList.toggle('is-on', out);
      if (video && !reduced) { if (out) video.pause(); else video.play().catch(function () {}); }
    }, { threshold: 0.15 }).observe(hero);
  }

  // Nút Đăng nhập / Tạo tài khoản ở phần giới thiệu: login.js đổi màn trong thẻ (data-goto), ở đây cuộn lên thẻ.
  $$('#lp [data-goto], #lp-bar [data-goto], .lp-cue').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      if (btn.classList.contains('lp-cue')) return; // liên kết neo xuống khối thị trường: để trình duyệt cuộn
      e.preventDefault();
      const card = $('.auth-card');
      root.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      const input = card && card.querySelector('[data-view="' + btn.dataset.goto + '"] input');
      if (input) setTimeout(function () { try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); } }, reduced ? 0 : 450);
    });
  });

  // ---------- Khởi động ----------
  renderTicker();
  renderCards();
  renderHeat();
  tickClock();
  setInterval(tickClock, 1000);
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) tickClock(); });
  if (!clock) setTimeout(load, 600);
})(typeof window !== 'undefined' ? window : globalThis);
