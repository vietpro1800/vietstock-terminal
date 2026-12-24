// Trang Luyện đọc đồ thị (practice.html). Bốn tab: Tập vào lệnh | Bài đoán | Từ điển | Thành tích (?tab=trade|quiz|terms|record, ?tab=terms&q=…).
// Phép tính ở file thuần: js/practice.js (bài tập, khớp lệnh, thống kê), js/practice-quiz.js (câu hỏi), js/practice-terms.js (từ điển), js/practice-chart.js (biểu đồ).
// Nến ngày ~9 năm của một mã ngẫu nhiên trong nhóm đang chọn, tải từng mã; bài kế tiếp được tải sẵn. Tên mã và ngày chỉ ghi ra trang sau khi bài xong.
// Lưu localStorage vst.practice.v1 = { opts, runs, quiz } (chỉ trên máy này).
VST.auth.guard().then(function (ctx) {
  const PR = VST.practice, Q = VST.practiceQuiz, T = VST.practiceTerms, W = VST.watchlist;
  const $ = (id) => document.getElementById(id), esc = VST.escapeHtml, root = document.querySelector('main.pra');
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'practice');

  const DAYS = 3300, TRIES = 7, CACHE_MAX = 24;
  const TABS = ['trade', 'quiz', 'terms', 'record'];
  const LENS = [30, 60, 120];
  const read = () => { try { return JSON.parse(localStorage.getItem(PR.KEY)) || {}; } catch (e) { return {}; } };
  const data = read(), sv = data.opts || {};
  const oneOf = (v, l, d) => (l.indexOf(v) >= 0 ? v : d);
  let runs = PR.cleanRuns(data.runs), log = Q.cleanLog(data.quiz);

  // ---------- Nhóm mã ----------
  const pb = VST.config.priceboard, uni = VST.universe;
  const watching = () => { let v = null; try { v = JSON.parse(localStorage.getItem(W.KEY)); } catch (e) { /* bỏ qua */ } return W.clean(v && Array.isArray(v.list) ? v.list : null, VST.config.boardSymbols || []).filter((s) => uni.info[s]); };
  const POOLS = [{ id: 'all', name: 'Mọi nhóm bên dưới', get: () => Array.from(new Set([].concat.apply([], pb.groups.concat(pb.sectors).map((g) => g.symbols)))) }]
    .concat(pb.groups.map((g) => ({ id: g.id, name: 'Rổ ' + g.name, get: () => g.symbols })), [{ id: 'watch', name: 'Danh mục theo dõi của bạn', get: watching }], pb.sectors.map((g) => ({ id: g.id, name: 'Ngành ' + g.name, get: () => g.symbols })));
  const opts = {
    pool: oneOf(sv.pool, POOLS.map((p) => p.id), 'VN30'), len: oneOf(sv.len, LENS, 60), ma: sv.ma !== false, bb: !!sv.bb, rsi: !!sv.rsi, amt: oneOf(sv.amt, ['25', '50', '100', 'r1', 'r2'], '50'), sell: oneOf(sv.sell, [0.5, 1], 1), fast: !!sv.fast,
    kind: oneOf(sv.kind, ['', 'pattern', 'next', 'read', 'money'], ''), group: oneOf(sv.group, ['', 'price', 'candle', 'flow'], ''),
  };
  function save() { try { localStorage.setItem(PR.KEY, JSON.stringify({ opts: opts, runs: runs, quiz: log })); } catch (e) { /* bộ nhớ đầy: vẫn dùng tiếp trong phiên */ } }

  // ---------- Chữ ----------
  const num = (v) => Math.round(v).toLocaleString('vi-VN');
  const price = (v) => v.toFixed(2).replace('.', ',');
  const pct = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(d == null ? 1 : d).replace('.', ',') + '%';
  const pct0 = (v, d) => Math.abs(v * 100).toFixed(d == null ? 0 : d).replace('.', ',') + '%';
  const cls = (v) => (v > 0.00005 ? 'up' : v < -0.00005 ? 'down' : 'ref');
  const tone = (v, d) => '<b class="' + cls(v) + '">' + pct(v, d) + '</b>';
  const money = (v) => (v / 1e6).toFixed(1).replace('.', ',') + ' triệu';
  const day = (t) => { const d = new Date((t + 25200) * 1000); return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '/' + d.getUTCFullYear(); };
  const parse = (s) => { const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? v : null; };
  const symLink = (s) => '<a class="pra-sym" data-sym="' + esc(s) + '" href="dashboard.html?symbol=' + encodeURIComponent(s) + '">' + esc(s) + '</a>';
  function status(k, text) { $('status-dot').className = 'dot ' + k; $('status-text').textContent = text; }
  const wait = (t) => '<p class="state-msg is-loading">' + esc(t) + '</p>';
  const failed = (t, act) => '<div class="pra-fail"><p class="state-msg is-error">' + esc(t) + '</p><button type="button" class="btn btn-primary" data-do="' + act + '">Thử lại</button></div>';

  // Màn hẹp các khung xếp dọc: đưa khung cần xem vào màn hình.
  function into(el) { if (el && el.scrollIntoView && innerWidth < 900) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  const pane2 = () => document.querySelector('.pra-quiz');

  // ---------- Lấy nến ----------
  const source = new VST.VndirectSource(), cache = new Map(), recent = [], dead = new Set();
  function load(sym) {
    if (!cache.has(sym)) {
      const now = Math.floor(Date.now() / 1000);
      const p = source.getHistoryRange(sym, now - DAYS * 86400, now);
      p.catch(() => cache.delete(sym));
      cache.set(sym, p);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
    return cache.get(sym);
  }
  // Bốc mã ngẫu nhiên trong nhóm, đổi mã khác khi không lấy được giá hoặc use(nến, mã) trả về null (không có đoạn phù hợp).
  async function draw(use, poolId) {
    const all = POOLS.find((p) => p.id === (poolId || opts.pool)).get();
    if (!all.length) throw new Error(opts.pool === 'watch' ? 'Danh mục theo dõi chưa có cổ phiếu nào. Hãy chọn nhóm mã khác.' : 'Nhóm này chưa có mã nào.');
    const avoid = trade.s && !trade.s.done ? trade.s.symbol : '';
    let list = all.filter((s) => s !== avoid && !dead.has(s) && recent.indexOf(s) < 0);
    if (list.length < 3) list = all.filter((s) => s !== avoid);
    let net = 0, err = null;
    for (let k = 0; k < TRIES && list.length; k++) {
      const s = list.splice(Math.floor(Math.random() * list.length), 1)[0];
      let bars = null;
      try { bars = await load(s); } catch (e) {
        err = e;
        if (e && e.kind) { if (++net >= 2) break; } else dead.add(s);
        continue;
      }
      const r = bars && bars.length > 320 ? use(bars, s) : null;
      if (r) { recent.push(s); if (recent.length > Math.min(8, all.length / 3)) recent.shift(); return r; }
      dead.add(s);
    }
    if (net) throw new Error('Nguồn giá VNDirect chưa trả lời. Kiểm tra mạng rồi thử lại.');
    throw new Error(err ? 'Nguồn giá không có dữ liệu cho các mã vừa bốc. Thử lại hoặc chọn nhóm mã khác.' : 'Chưa tìm được đoạn giá phù hợp trong nhóm này. Thử lại hoặc chọn nhóm mã khác.');
  }

  // ==================== Tập vào lệnh ====================
  const trade = { s: null, r: null, chart: null, busy: false, seq: 0, next: null, timer: 0, msg: '', runs0: 0 };
  const BAND = { hose: 0.07, hnx: 0.1, upcom: 0.15 };
  function build(bars, sym, len) {
    const w = PR.pickWindow(bars, { len: len, minValue: 5 }) || PR.pickWindow(bars, { len: len, minValue: 0.5 });
    if (!w) return null;
    const from = Math.max(0, w.start - 260), cut = bars.slice(from, Math.min(bars.length, w.end + 13));
    const ex = (uni.info[sym] || {}).exchange;
    return PR.create({ bars: cut, start: w.start - from, end: w.end - from, scale: PR.scaleFor(bars[w.start - 1].close), band: (VST.exchanges && ex ? VST.exchanges.band(sym, ex) : BAND[ex]) || 0.15, symbol: sym });
  }
  const spec = () => opts.pool + '|' + opts.len;
  function preload() { const k = spec(), len = opts.len; trade.next = { k: k, p: draw((b, s) => build(b, s, len)).then((x) => x, () => null) }; }

  async function start() {
    const id = ++trade.seq;
    stopAuto();
    trade.s = null; trade.r = null; trade.msg = ''; trade.busy = true;
    $('pra-cover').innerHTML = wait('Đang chọn một đoạn quá khứ ngẫu nhiên…');
    status('loading', 'Đang tải…');
    drawTrade();
    let s = null, err = null;
    try {
      const nx = trade.next; trade.next = null;
      if (nx && nx.k === spec()) s = await nx.p;
      if (!s) { const len = opts.len; s = await draw((b, m) => build(b, m, len)); }
    } catch (e) { err = e; }
    if (id !== trade.seq) return;
    trade.busy = false;
    if (err) { $('pra-cover').innerHTML = failed(err.message, 'start'); status('error', 'Chưa tải được giá'); drawTrade(); return; }
    trade.s = s;
    $('pra-cover').innerHTML = '';
    status('ok', 'Bài mới, mã đang giấu');
    paint(true); drawTrade();
    setTimeout(() => { if (id === trade.seq && !trade.next) preload(); }, 2500);
  }

  function chartOf() {
    if (!trade.chart) trade.chart = VST.practiceChart($('pra-chart'), {
      onDrag: function (id, v) { const i = $(id === 'stop' ? 'pra-stop' : 'pra-target'); if (i) i.value = price(v); hintOf(); },
      onDrop: function (id, v) { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); setLevel(id, v); },
      onTool: function () { toolbar(); },
    });
    return trade.chart;
  }
  function levels(s) {
    const l = [];
    if (s.done) return l;
    if (s.pos) l.push({ id: 'avg', price: s.pos.avg, label: 'Giá vốn', cls: 'avg' });
    if (s.stop != null) l.push({ id: 'stop', price: s.stop, label: 'Cắt lỗ', cls: 'stop', drag: true });
    if (s.target != null) l.push({ id: 'target', price: s.target, label: 'Chốt lời', cls: 'target', drag: true });
    return l;
  }
  function paint(reset) {
    const s = trade.s, c = chartOf();
    const o = { ma: opts.ma ? [20, 50] : [], bb: opts.bb, rsi: opts.rsi, marks: s.marks, levels: levels(s), reset: !!reset, zero: s.start - 1 };
    if (s.done) {
      // Xong bài: thêm ngày thật và vài phiên sau đó.
      const n = s.bars.length, v = PR.view(Object.assign({}, s, { i: n - 1 }));
      Object.assign(o, { d: v, dates: s.bars.map((b) => b.time), split: s.start, splitText: 'Bắt đầu bài', show: reset ? Math.min(150, n - s.start + 25) : undefined, band: s.end + 1 < n ? [s.end + 1, n - 1] : null });
    } else Object.assign(o, { d: PR.view(s), split: s.start, splitText: 'Bắt đầu bài' });
    c.set(o);
  }

  function toolbar() {
    const s = trade.s, c = trade.chart;
    $('pra-tools').querySelectorAll('[data-ind]').forEach((b) => { const on = opts[b.dataset.ind]; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    const on = c && c.el.classList.contains('is-tool') ? trade.tool : null;
    $('pra-tools').querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === on));
    $('pra-tools').querySelector('[data-do="clear"]').hidden = !(c && c.lines());
    $('pra-tools').querySelectorAll('button').forEach((b) => { b.disabled = !s; });
  }

  // Số cổ phiếu sẽ mua theo lựa chọn; { n, err }.
  function plan() {
    const s = trade.s, c = s.bars[s.i].close, px = c * (1 + s.slip), max = VST.backtest.maxShares(s.cash, px, s.costs), lot = s.costs.lotSize;
    if (opts.amt[0] !== 'r') { const f = +opts.amt / 100; return { n: f === 1 ? max : Math.floor(max * f / lot) * lot, frac: f }; }
    if (s.stop == null) return { n: 0, err: 'Đặt cắt lỗ trước, web sẽ tính số cổ phiếu theo mức chịu lỗ.' };
    const want = Math.floor(PR.value(s) * (+opts.amt[1]) / 100 / ((px - s.stop) * s.costs.unit) / lot) * lot;
    return want > 0 ? { n: Math.min(want, max), capped: want > max } : { n: 0, err: 'Cắt lỗ xa quá so với vốn: chưa mua được một lô.' };
  }
  function atrOf(s) { const b = s.bars; let x = 0; for (let k = s.i - 13; k <= s.i; k++) x += Math.max(b[k].high - b[k].low, Math.abs(b[k].high - b[k - 1].close), Math.abs(b[k].low - b[k - 1].close)); return x / 14; }

  function setLevel(id, v) {
    const s = trade.s;
    if (!s || s.done) return;
    trade.msg = (id === 'stop' ? PR.setStop(s, v) : PR.setTarget(s, v)) || '';
    if (s.buy && opts.amt[0] === 'r') { PR.cancel(s); trade.msg = trade.msg || 'Mức cắt lỗ đã đổi nên lệnh mua đang chờ bị hủy, hãy đặt lại.'; }
    paint(); drawTrade();
  }
  function buy() {
    const s = trade.s; if (!s || s.done) return;
    const p = plan();
    trade.msg = p.err || PR.orderBuy(s, p.frac === 1 ? { frac: 1 } : { shares: p.n }) || '';
    if (p.n === 0 && !p.err) trade.msg = 'Hết tiền mặt hoặc số tiền này chưa đủ một lô 100 cổ phiếu.';
    drawTrade();
  }
  function sell() { const s = trade.s; if (!s || s.done) return; trade.msg = PR.orderSell(s, opts.sell) || ''; drawTrade(); }
  function go(manual) {
    const s = trade.s; if (!s || s.done || trade.busy) return;
    if (manual) stopAuto();
    const r = PR.step(s);
    // Mức đặt sẵn khi chưa mua mà giá đã đi qua thì bỏ, nếu không lệnh mua sau sẽ bị bán ngay.
    if (!s.done && !s.pos) { const c = r.bar.close; if (s.stop != null && s.stop >= c) { PR.setStop(s, null); trade.msg = 'Giá đã xuống dưới mức cắt lỗ đặt sẵn nên mức này được bỏ.'; } else trade.msg = ''; if (s.target != null && s.target <= c) PR.setTarget(s, null); } else trade.msg = '';
    if (r.notes.length) stopAuto();
    if (s.done) over(); else { paint(); drawTrade(); }
  }
  function over() {
    const s = trade.s;
    stopAuto();
    trade.r = PR.result(s); trade.msg = '';
    runs.push(PR.pack(s, trade.r)); runs = PR.cleanRuns(runs); save();
    status('ok', 'Xong bài');
    paint(true); drawTrade();
    $('pra-side').scrollTop = 0; into($('pra-side'));
    if (tab === 'record') drawRecord();
  }
  function stopAuto() { if (trade.timer) { clearInterval(trade.timer); trade.timer = 0; } }
  function auto() {
    if (trade.timer) { stopAuto(); drawTrade(); return; }
    if (!trade.s || trade.s.done) return;
    trade.timer = setInterval(function () { if (document.hidden || tab !== 'trade') { stopAuto(); drawTrade(); return; } go(false); }, opts.fast ? 350 : 900);
    drawTrade();
  }

  const seg = (id, list, cur, label) => '<div class="seg" role="group" aria-label="' + label + '" data-seg="' + id + '">' + list.map((x) => '<button type="button" data-v="' + x[0] + '"' + (x[2] ? ' title="' + esc(x[2]) + '"' : '') + (String(cur) === String(x[0]) ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"') + '>' + x[1] + '</button>').join('') + '</div>';
  function setupHtml(open) {
    return '<details class="pra-setup"' + (open ? ' open' : '') + '><summary>Đổi bài: ' + esc(POOLS.find((p) => p.id === opts.pool).name) + ', ' + opts.len + ' phiên</summary>' +
      '<label class="form-field"><span>Lấy mã từ</span><select id="pra-pool" class="input">' + POOLS.map((p) => '<option value="' + p.id + '"' + (p.id === opts.pool ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</select></label>' +
      '<div class="form-field"><span>Độ dài bài</span>' + seg('len', [[30, '30 phiên'], [60, '60 phiên'], [120, '120 phiên']], opts.len, 'Độ dài bài') + '</div>' +
      '<button type="button" class="btn" data-do="start">Bốc bài khác</button></details>';
  }

  function hintOf() {
    const s = trade.s; if (!s || s.done) return;
    const c = s.bars[s.i].close;
    [['pra-stop', 'pra-stop-h'], ['pra-target', 'pra-target-h']].forEach(function (q) { const i = $(q[0]), h = $(q[1]); if (!i || !h) return; const v = parse(i.value); h.innerHTML = v ? tone(v / c - 1) + ' so với giá hiện tại' : 'Chưa đặt'; });
  }

  function drawTrade() {
    const s = trade.s, side = $('pra-side'), act = $('pra-act'), strip = $('pra-strip');
    toolbar();
    if (!s) {
      strip.innerHTML = '<span>Mã và ngày được giấu tới khi xong bài</span>'; $('pra-prog').style.width = '0';
      act.innerHTML = '<button type="button" class="btn btn-primary" data-do="start"' + (trade.busy ? ' disabled' : '') + '>' + (trade.busy ? 'Đang chuẩn bị bài…' : 'Bắt đầu') + '</button>';
      side.innerHTML = '<h2>Cách tập</h2><ul class="pra-how"><li>Đồ thị là giá thật của một cổ phiếu trong quá khứ, giấu tên và ngày.</li><li>Xem nến, đặt lệnh, rồi bấm Phiên sau. Lệnh khớp ở giá mở cửa phiên kế.</li><li>Có phí 0,15%, thuế bán 0,1%, lô 100, T+2, trần sàn như thật.</li><li>Hết bài mới biết tên mã, và so với mua rồi giữ.</li></ul>' + setupHtml(!trade.busy);
      return;
    }
    const n = Math.max(0, s.i - s.start + 1), len = s.end - s.start + 1, val = PR.value(s), sh = PR.shares(s), c = s.bars[s.i].close;
    $('pra-prog').style.width = (n / len * 100).toFixed(1) + '%';
    if (s.done) { drawResult(); return; }
    strip.innerHTML = '<span>Phiên <b>' + n + '/' + len + '</b></span><span>Tài sản <b>' + money(val) + '</b> ' + tone(val / s.capital - 1) + '</span>' + (s.pos ? '<span>Đang giữ <b>' + num(sh) + '</b> cp ' + tone(c / s.pos.avg - 1) + '</span>' : '<span>Chưa giữ cổ phiếu</span>');
    const p = plan(), keep = document.activeElement && /^pra-(stop|target)$/.test(document.activeElement.id) ? document.activeElement.id : '';
    const wt = s.pos && !PR.settled(s, s.i + 1) ? PR.waitOf(s) : 0;
    const A = atrOf(s), risk = s.pos && s.stop != null ? (c - s.stop) * sh * s.costs.unit : 0;
    const pend = s.buy ? 'Chờ mua ' + num(s.buy.shares) + ' cp ở giá mở cửa phiên sau' : s.sell ? 'Chờ bán ' + num(s.sell.shares) + ' cp ở phiên sau' : '';
    side.innerHTML = '<h2>Đặt lệnh</h2>' +
      '<dl class="pra-kv"><div><dt>Giá hiện tại</dt><dd>' + price(c) + '</dd></div><div><dt>Tiền mặt</dt><dd>' + money(s.cash) + '</dd></div>' +
      (s.pos ? '<div><dt>Giá vốn</dt><dd>' + price(s.pos.avg) + '</dd></div><div><dt>Lãi, lỗ tạm tính</dt><dd>' + tone(c / s.pos.avg - 1) + '</dd></div>' : '') + '</dl>' +
      (wt ? '<p class="pra-note is-warn">Cổ phiếu chưa về, bán được sau ' + wt + ' phiên nữa (T+2).</p>' : '') + (s.due ? '<p class="pra-note is-warn">Đã chạm mức ' + (s.due === 'stop' ? 'cắt lỗ' : 'chốt lời') + ', sẽ bán ngay khi bán được.</p>' : '') +
      '<div class="form-field"><span>Mỗi lần mua</span>' + seg('amt', [['25', '25%'], ['50', '50%'], ['100', '100%'], ['r1', 'Lỗ 1%', 'Tính số cổ phiếu sao cho chạm cắt lỗ thì mất 1% vốn'], ['r2', 'Lỗ 2%', 'Tính số cổ phiếu sao cho chạm cắt lỗ thì mất 2% vốn']], opts.amt, 'Mỗi lần mua') +
      '<small>' + (p.err ? esc(p.err) : p.n ? 'Khoảng ' + num(p.n) + ' cổ phiếu, ' + money(p.n * c * s.costs.unit) + (p.capped ? ' (hết tiền mặt)' : '') : 'Không đủ tiền mua thêm một lô') + '</small></div>' +
      '<div class="pra-two"><label class="form-field"><span>Cắt lỗ</span><input id="pra-stop" class="input num" inputmode="decimal" autocomplete="off" placeholder="Giá" value="' + (s.stop != null ? price(s.stop) : '') + '"><small id="pra-stop-h"></small></label>' +
      '<label class="form-field"><span>Chốt lời</span><input id="pra-target" class="input num" inputmode="decimal" autocomplete="off" placeholder="Giá" value="' + (s.target != null ? price(s.target) : '') + '"><small id="pra-target-h"></small></label></div>' +
      '<div class="pra-chips" role="group" aria-label="Đặt nhanh cắt lỗ"><button type="button" data-stop="' + (c * 0.95) + '">Cắt lỗ −5%</button><button type="button" data-stop="' + (c * 0.93) + '">−7%</button><button type="button" data-stop="' + (c - 2 * A) + '" title="Hai lần mức dao động trung bình 14 phiên (ATR)">2 ATR</button>' + (s.pos && c > s.pos.avg * 1.02 ? '<button type="button" data-stop="' + s.pos.avg + '">Về giá vốn</button>' : '') + (s.stop != null || s.target != null ? '<button type="button" data-do="nolevel">Bỏ mức</button>' : '') + '</div>' +
      (risk > 0 ? '<p class="pra-note">Nếu chạm cắt lỗ, mất thêm khoảng ' + pct0(risk / val, 1) + ' tài sản tính từ lúc này.</p>' : '') +
      (s.pos ? '<div class="form-field"><span>Mỗi lần bán</span>' + seg('sell', [[0.5, 'Một nửa'], [1, 'Bán hết']], opts.sell, 'Mỗi lần bán') + '</div>' : '') +
      (s.notes.length ? '<h3>Diễn biến</h3><ol class="pra-log">' + s.notes.slice(-6).reverse().map((q) => '<li class="k-' + q.kind + '"><span>Phiên ' + (q.i - s.start + 1) + '</span> ' + esc(q.text) + '</li>').join('') + '</ol>' : '') +
      (n >= 10 ? '<button type="button" class="btn btn-sm" data-do="end">Kết thúc sớm và xem kết quả</button>' : '') + setupHtml(false);
    hintOf();
    if (keep) { const i = $(keep); i.focus(); }
    const was = document.activeElement && act.contains(document.activeElement) ? document.activeElement.dataset.do : '';
    act.innerHTML = '<p class="pra-pend' + (trade.msg || pend ? '' : ' is-idle') + '" aria-live="polite">' + (trade.msg ? '<span class="is-msg">' + esc(trade.msg) + '</span>' : pend ? esc(pend) + ' <button type="button" class="link-btn" data-do="cancel">Hủy lệnh</button>' : 'Đặt mức cắt lỗ và chốt lời ở khung lệnh, hoặc kéo ngay trên đồ thị') + '</p>' +
      '<button type="button" class="btn pra-buy" data-do="buy"' + (s.buy || (!p.n && !p.err) ? ' disabled' : '') + ' title="Mua ở giá mở cửa phiên sau (M)">Mua</button>' +
      '<button type="button" class="btn pra-sell" data-do="sell"' + (!s.pos || s.sell || wt ? ' disabled' : '') + ' title="Bán ở giá mở cửa phiên sau (B)">Bán</button>' +
      '<button type="button" class="btn pra-auto' + (trade.timer ? ' active' : '') + '" data-do="auto" title="Tự chạy, dừng khi có lệnh khớp (P)">' + (trade.timer ? 'Dừng' : 'Tự chạy') + '</button>' +
      '<button type="button" class="btn btn-primary pra-next" data-do="step" title="Sang phiên kế tiếp (→)">Phiên sau</button>';
    if (was) { const b = act.querySelector('[data-do="' + was + '"]'); if (b && !b.disabled) b.focus({ preventScroll: true }); }
  }

  // Hai đường tài sản: bài làm và mua rồi giữ.
  function equitySvg(a, b) {
    const n = a.length, lo = Math.min.apply(null, a.concat(b)), hi = Math.max.apply(null, a.concat(b)), w = 300, h = 84, X = (i) => (i / Math.max(1, n - 1) * w).toFixed(1), Y = (v) => (4 + (hi - v) / (hi - lo || 1) * (h - 8)).toFixed(1);
    const p = (l) => 'M' + l.map((v, i) => X(i) + ' ' + Y(v)).join('L');
    return '<figure class="pra-eq"><svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="Tài sản theo phiên: bài làm và mua rồi giữ"><path class="z" d="M0 ' + Y(a[0]) + 'H' + w + '"/><path class="b" d="' + p(b) + '"/><path class="a" d="' + p(a) + '"/></svg><figcaption><span class="a">Bài làm</span><span class="b">Mua rồi giữ</span></figcaption></figure>';
  }
  function drawResult() {
    const s = trade.s, r = trade.r, info = uni.info[s.symbol] || {}, win = r.excess;
    $('pra-strip').innerHTML = '<span>Mã là ' + symLink(s.symbol) + '</span><span>' + day(r.from) + ' đến ' + day(r.to) + '</span>' + (s.end + 1 < s.bars.length ? '<span class="dim">Nền tô là các phiên sau khi hết bài</span>' : '');
    const head = !r.trades ? 'Bài này không có lệnh nào.' : Math.abs(win) < 0.005 ? 'Ngang với mua rồi giữ.' : win > 0 ? 'Hơn mua rồi giữ ' + pct0(win, 1) + '.' : 'Kém mua rồi giữ ' + pct0(win, 1) + '.';
    $('pra-side').innerHTML = '<h2>' + symLink(s.symbol) + '<small>' + esc(info.industry || info.sector || '') + '</small></h2><p class="pra-head">' + head + '</p>' +
      '<dl class="pra-kv"><div><dt>Bài làm</dt><dd>' + tone(r.ret) + '</dd></div><div><dt>Mua rồi giữ</dt><dd>' + tone(r.hold) + '</dd></div><div><dt>Sụt giảm lớn nhất</dt><dd>' + pct0(r.dd, 1) + '</dd></div><div><dt>Mua rồi giữ sụt</dt><dd>' + pct0(r.holdDd, 1) + '</dd></div><div><dt>Lệnh có lãi</dt><dd>' + r.wins + '/' + r.trades + '</dd></div><div><dt>Phí và thuế</dt><dd>' + pct0(r.fees, 2) + '</dd></div></dl>' +
      equitySvg(s.equity, r.holdCurve) +
      '<h3>Nhận xét</h3><ul class="pra-tips">' + r.tips.map((t) => '<li class="' + (t.good ? 'ok' : 'bad') + '">' + esc(t.text) + '</li>').join('') + '</ul>' +
      (s.trades.length ? '<h3>Các lệnh</h3><div class="pra-scroll"><table class="pra-table"><thead><tr><th>Mua</th><th>Bán</th><th>Lãi, lỗ</th><th>Giữ</th><th>Lý do bán</th></tr></thead><tbody>' + s.trades.map((t) => '<tr><td>' + day(s.bars[t.entryIndex].time).slice(0, 5) + '</td><td>' + day(s.bars[t.exitIndex].time).slice(0, 5) + '</td><td>' + tone(t.pct) + '</td><td>' + t.sessions + ' phiên</td><td>' + ({ manual: 'Tự bán', stop: 'Cắt lỗ', target: 'Chốt lời', end: 'Hết bài' }[t.reason]) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
      '<p class="pra-note">Giá trên đồ thị đã nhân một hệ số để giấu mã, nên khác giá thật. Các tỷ lệ phần trăm giữ nguyên.</p>' + setupHtml(false);
    $('pra-act').innerHTML = '<p class="pra-pend">Một bài chưa nói lên nhiều. Từ 20 bài, tab Thành tích sẽ cho kết luận.</p><a class="btn" href="dashboard.html?symbol=' + encodeURIComponent(s.symbol) + '">Mở đồ thị ' + esc(s.symbol) + '</a><button type="button" class="btn btn-primary pra-next" data-do="start" title="Bài mới (Enter)">Bài mới</button>';
  }

  // ==================== Bài đoán ====================
  const quiz = { q: null, sym: '', pick: -1, chart: null, busy: false, seq: 0, next: null, ids: null, sub: null, ok: 0, n: 0 };
  const qspec = () => [opts.kind, opts.group, quiz.ids || '', quiz.sub || '', opts.pool].join('|');
  function makeQuiz() {
    const kind = opts.kind || Q.KINDS[Math.floor(Math.random() * Q.KINDS.length)].id, o = { group: kind === 'pattern' ? opts.group || null : null, ids: quiz.ids, sub: quiz.sub };
    if (kind === 'money') return Promise.resolve({ q: Q.make('money', null, o), sym: '' });
    const use = (b, s) => { let q = null; try { q = Q.make(kind, b, o); } catch (e) { console.warn('Không ra được câu hỏi cho ' + s, e); } return q && { q: q, sym: s }; };
    // Mẫu hiếm (luyện riêng một mẫu) cần nhiều mã hơn: hết lượt thì bốc từ mọi nhóm.
    return draw(use).catch((e) => { if (quiz.ids && !/VNDirect/.test(e.message)) return draw(use, 'all'); throw e; });
  }
  async function ask() {
    const id = ++quiz.seq;
    if (quiz.pick >= 0) into(pane2());
    quiz.q = null; quiz.pick = -1; quiz.busy = true;
    drawQuiz();
    let x = null, err = null;
    try { const nx = quiz.next; quiz.next = null; if (nx && nx.k === qspec()) x = await nx.p; if (!x) x = await makeQuiz(); if (!x || !x.q) throw new Error('Chưa ra được câu hỏi phù hợp. Thử lại hoặc chọn loại khác.'); } catch (e) { err = e; }
    if (id !== quiz.seq) return;
    quiz.busy = false;
    if (err) { quiz.err = err.message; drawQuiz(); status('error', 'Chưa ra được câu hỏi'); return; }
    quiz.err = ''; quiz.q = x.q; quiz.sym = x.sym;
    status('ok', 'Câu hỏi sẵn sàng');
    drawQuiz(true);
    setTimeout(function () { if (id === quiz.seq && !quiz.next) quiz.next = { k: qspec(), p: makeQuiz().then((y) => y, () => null) }; }, 900);
  }
  function answer(k) {
    const q = quiz.q; if (!q || quiz.pick >= 0 || !(k >= 0 && k < q.options.length)) return;
    quiz.pick = k; const ok = k === q.answer;
    quiz.n++; if (ok) quiz.ok++;
    log.push({ k: q.kind, s: q.sub || '', id: q.id || '', ok: ok, n: q.options.length }); log = Q.cleanLog(log); save();
    drawQuiz(true);
    const a = $('prq-box').querySelector('.prq-after'); if (a && a.scrollIntoView && innerWidth < 900) a.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }
  function drawQuiz(reset) {
    const q = quiz.q, box = $('prq-box'), done = quiz.pick >= 0, pane = document.querySelector('.pra-quiz');
    $('prq-kinds').innerHTML = [{ id: '', label: 'Trộn cả bốn' }].concat(Q.KINDS).map((k) => '<button type="button" data-kind="' + k.id + '"' + (k.desc ? ' title="' + esc(k.desc) + '"' : '') + (k.id === opts.kind ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(k.label) + '</button>').join('');
    const only = quiz.ids || quiz.sub;
    $('prq-groups').hidden = opts.kind !== 'pattern' && !only;
    $('prq-groups').innerHTML = only ? '<button type="button" class="active" data-do="unfocus" title="Trở về mọi câu">' + esc(quiz.focus || 'Đang luyện riêng') + ' ×</button>' : [{ id: '', label: 'Mọi nhóm' }].concat(Q.GROUPS).map((g) => '<button type="button" data-group="' + g.id + '"' + (g.id === opts.group ? ' class="active"' : '') + '>' + esc(g.label) + '</button>').join('');
    $('prq-score').innerHTML = quiz.n ? 'Lần này đúng <b>' + quiz.ok + '/' + quiz.n + '</b> câu' : 'Bấm đáp án, hoặc phím 1 đến ' + (q && q.options ? q.options.length : 4) + '. Enter để sang câu sau.';
    if (!q) {
      pane.classList.remove('no-chart');
      $('prq-cover').innerHTML = quiz.busy ? wait('Đang chọn câu hỏi…') : quiz.err ? failed(quiz.err, 'ask') : '';
      box.innerHTML = quiz.busy ? '<p class="dim">Đáp án được máy tính từ giá thật, không soạn sẵn.</p>' : '';
      return;
    }
    $('prq-cover').innerHTML = '';
    pane.classList.toggle('no-chart', !q.view);
    const ok = done && quiz.pick === q.answer;
    box.innerHTML = '<h3>' + esc(q.q) + '</h3><div class="prq-opts">' + q.options.map((o, i) => '<button type="button" data-opt="' + i + '"' + (done ? ' disabled' : '') + ' class="' + (!done ? '' : i === q.answer ? 'right' : i === quiz.pick ? 'wrong' : 'rest') + '"><kbd>' + (i + 1) + '</kbd><span>' + esc(o) + '</span></button>').join('') + '</div>' +
      (done ? '<div class="prq-after"><p class="prq-res ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Đúng rồi.' : 'Chưa đúng. Đáp án là: ' + esc(q.options[q.answer]) + '.') + '</p>' + (q.reveal.notes || []).map((t) => '<p>' + esc(t) + '</p>').join('') + (quiz.sym ? '<p class="dim">Mã ' + symLink(quiz.sym) + ', nến cuối của câu hỏi ngày ' + day(q.t) + '. Giá trên đồ thị đã nhân hệ số để giấu mã.</p>' : '') + '<button type="button" class="btn btn-primary" data-do="ask">Câu tiếp</button></div>' : '');
    if (q.view && tab === 'quiz') {
      if (!quiz.chart) quiz.chart = VST.practiceChart($('prq-chart'), {});
      const v = done ? q.reveal : q.view;
      quiz.chart.set(Object.assign({ ma: [], reset: !!reset, zero: q.view.d.n - 1, splitText: 'Sau câu hỏi' }, v, q.sub === 'candle' && innerWidth < 700 ? { show: done ? 36 : 24 } : null)); // điện thoại: ít nến hơn cho dễ nhìn thân và bóng nến
    }
  }
  function focusQuiz(x, label) {
    opts.kind = x.kind; opts.group = x.group || ''; quiz.ids = x.ids || null; quiz.sub = x.sub || null; quiz.focus = 'Luyện: ' + label; quiz.next = null; save();
    setTab('quiz'); ask();
  }

  // ==================== Từ điển ====================
  const terms = { g: '', q: '' };
  function drawTerms() {
    $('prt-groups').innerHTML = [{ id: '', label: 'Tất cả' }].concat(T.GROUPS).map((g) => '<button type="button" data-g="' + g.id + '"' + (g.id === terms.g ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(g.label) + '</button>').join('');
    const l = T.search(terms.q, terms.g), lab = {}; T.GROUPS.forEach((g) => { lab[g.id] = g.label; });
    $('prt-list').innerHTML = l.length ? l.map((t) => '<article class="prt-card"><header><h3>' + esc(t.name) + '</h3><span class="prt-tag' + (t.dir ? (t.dir > 0 ? ' up' : ' down') : '') + '">' + (t.dir ? (t.dir > 0 ? 'Báo tăng' : 'Báo giảm') : esc(lab[t.g])) + '</span></header>' + (t.sk ? T.sketch(t.sk) : '') + '<p>' + esc(t.text) + '</p>' + (t.more && !t.dir ? '<p class="dim">' + esc(t.more) + '</p>' : '') +
      '<footer>' + (t.quiz ? '<button type="button" class="link-btn" data-train="' + t.id + '">Luyện ngay</button>' : '') + (t.link ? '<a href="' + esc(t.link[0]) + '">' + esc(t.link[1]) + '</a>' : '') + '</footer></article>').join('')
      : '<p class="state-msg is-empty">Không có thuật ngữ nào khớp “' + esc(terms.q) + '”. Thử từ ngắn hơn, hoặc chọn Tất cả.</p>';
  }

  // ==================== Thành tích ====================
  const VER = { few: 'Chưa đủ bài để kết luận (cần từ 20 bài).', better: 'Hơn mua rồi giữ một cách rõ ràng, khó là do may.', worse: 'Kém mua rồi giữ một cách rõ ràng.', same: 'Chưa thấy khác mua rồi giữ. Chênh lệch này có thể chỉ do may rủi.' };
  function drawRecord() {
    const st = PR.stats(runs), sc = Q.score(log), el = $('pra-record');
    let h = '';
    if (!st) h += '<section class="panel"><h2>Tập vào lệnh</h2><p class="state-msg is-empty">Chưa có bài nào. Xong một bài thì kết quả hiện ở đây.</p><button type="button" class="btn btn-primary" data-go="trade">Tập bài đầu tiên</button></section>';
    else {
      const last = runs.slice(-40), mx = Math.max.apply(null, last.map((x) => Math.abs(x.ret - x.hold)).concat(0.02));
      h += '<section class="panel"><h2>Tập vào lệnh</h2><p class="pra-head">' + VER[st.verdict] + '</p><dl class="pra-kv is-wide"><div><dt>Số bài</dt><dd>' + st.n + '</dd></div><div><dt>Lãi trung bình mỗi bài</dt><dd>' + tone(st.ret) + '</dd></div><div><dt>Mua rồi giữ</dt><dd>' + tone(st.hold) + '</dd></div><div><dt>Hơn mua rồi giữ</dt><dd>' + pct0(st.beat) + ' số bài</dd></div><div><dt>Lệnh có lãi</dt><dd>' + (st.winRate == null ? 'Chưa có lệnh' : pct0(st.winRate) + ' của ' + st.trades) + '</dd></div><div><dt>Tổng lãi / tổng lỗ</dt><dd>' + (st.pf == null ? 'Chưa có' : st.pf.toFixed(2).replace('.', ',')) + '</dd></div></dl>' +
        '<h3>Chênh lệch so với mua rồi giữ, ' + last.length + ' bài gần nhất</h3><div class="pra-bars" role="img" aria-label="Mỗi cột là một bài">' + last.map((x) => { const e = x.ret - x.hold; return '<i class="' + (e >= 0 ? 'up' : 'down') + '" style="--h:' + (Math.abs(e) / mx * 100).toFixed(1) + '%" title="' + esc(x.sym) + ': ' + pct(e) + '"></i>'; }).join('') + '</div></section>';
      h += '<section class="panel"><h2>Thói quen hay mắc</h2>' + (st.flags.length ? '<ul class="pra-flags">' + st.flags.map((f) => '<li><span>' + esc(f.label) + '</span><i style="--w:' + (f.n / st.n * 100).toFixed(0) + '%"></i><b>' + f.n + '/' + st.n + ' bài</b></li>').join('') + '</ul>' : '<p class="state-msg is-empty">Chưa mắc lỗi nào trong danh sách kiểm tra.</p>') + '</section>';
    }
    h += '<section class="panel"><h2>Bài đoán</h2>' + (sc.n ? '<p class="pra-head">Đúng ' + sc.ok + '/' + sc.n + ' câu, chuỗi đúng dài nhất ' + sc.best + ' câu.</p><div class="pra-scroll"><table class="pra-table"><thead><tr><th>Loại</th><th>Đúng</th><th>Đoán bừa</th><th>Nhận xét</th></tr></thead><tbody>' + Q.KINDS.map((k) => { const b = sc.by[k.id]; return '<tr><td>' + esc(k.label) + '</td><td>' + (b.n ? pct0(b.rate) + ' (' + b.ok + '/' + b.n + ')' : 'Chưa làm') + '</td><td>' + (b.n ? pct0(b.chance) : '') + '</td><td>' + (b.n ? { few: 'Cần từ 20 câu', better: 'Hơn đoán bừa rõ', worse: 'Kém đoán bừa', same: 'Chưa khác đoán bừa' }[b.verdict] : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (sc.weak.length ? '<h3>Mẫu hình hay nhầm, bấm để luyện</h3><div class="pra-chips">' + sc.weak.slice(0, 8).map((w) => { const p = VST.patterns.get(w.id); return p ? '<button type="button" data-weak="' + w.id + '">' + esc(p.label) + ' ' + w.ok + '/' + w.n + '</button>' : ''; }).join('') + '</div>' : '') : '<p class="state-msg is-empty">Chưa trả lời câu nào.</p><button type="button" class="btn" data-go="quiz">Làm thử một câu</button>') + '</section>';
    if (st) h += '<section class="panel is-full"><div class="pra-rowhead"><h2>Các bài đã làm</h2><button type="button" class="btn btn-sm" data-do="csv">Xuất CSV</button></div><div class="pra-scroll pra-runs"><table class="pra-table"><thead><tr><th>Mã</th><th>Giai đoạn</th><th>Bài làm</th><th>Mua rồi giữ</th><th>Chênh lệch</th><th>Lệnh lãi</th><th>Ngày tập</th></tr></thead><tbody>' + runs.slice().reverse().slice(0, 100).map((x) => '<tr><td>' + symLink(x.sym) + '</td><td>' + day(x.from) + ' đến ' + day(x.to) + '</td><td>' + tone(x.ret) + '</td><td>' + tone(x.hold) + '</td><td>' + tone(x.ret - x.hold) + '</td><td>' + (x.wins || 0) + '/' + (x.trades || 0) + '</td><td>' + day(x.at / 1000) + '</td></tr>').join('') + '</tbody></table></div></section>';
    if (st || sc.n) h += '<p class="pra-foot">Kết quả chỉ lưu trên máy này. <button type="button" class="link-btn" data-do="wipe">Xóa hết thành tích</button></p>';
    el.innerHTML = h;
  }
  function csv() {
    const N = (v) => (v * 100).toFixed(2), rows = [['Mã', 'Từ', 'Đến', 'Số phiên', 'Bài làm %', 'Mua rồi giữ %', 'Chênh lệch %', 'Sụt giảm %', 'Số lệnh', 'Lệnh lãi', 'Ngày tập']].concat(runs.map((x) => [x.sym, day(x.from), day(x.to), x.len, N(x.ret), N(x.hold), N(x.ret - x.hold), N(x.dd || 0), x.trades || 0, x.wins || 0, day(x.at / 1000)]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'luyen-doc-do-thi_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ==================== Tab, nút, phím ====================
  let tab = '';
  function setTab(t, quiet) {
    if (TABS.indexOf(t) < 0) t = 'trade';
    tab = t; root.dataset.tab = t;
    $('pra-tabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    if (t !== 'trade' && trade.timer) { stopAuto(); drawTrade(); }
    if (t === 'trade' && !trade.s && !trade.busy) start();
    if (t === 'quiz') { if (!quiz.q && !quiz.busy && !quiet) ask(); else drawQuiz(true); }
    if (t === 'terms') drawTerms();
    if (t === 'record') drawRecord();
    if (t === 'terms' || t === 'record') status('ok', t === 'terms' ? T.all().length + ' thuật ngữ' : 'Lưu trên máy này');
  }
  function openUrl(search) {
    const q = new URLSearchParams(search || ''), t = q.get('tab');
    if (q.get('q')) { terms.q = q.get('q').slice(0, 60); terms.g = ''; $('prt-q').value = terms.q; }
    setTab(t || (q.get('q') ? 'terms' : tab || 'trade'));
  }
  const DO = {
    start: start, ask: ask, buy: buy, sell: sell, auto: auto, step: () => go(true), csv: csv,
    cancel: function () { PR.cancel(trade.s); trade.msg = ''; drawTrade(); },
    end: function () { PR.finish(trade.s); over(); },
    nolevel: function () { PR.setStop(trade.s, null); PR.setTarget(trade.s, null); paint(); drawTrade(); },
    clear: function () { trade.chart.clearLines(); toolbar(); }, in: () => trade.chart.zoom(1), out: () => trade.chart.zoom(-1), now: () => trade.chart.now(),
    unfocus: function () { quiz.ids = quiz.sub = null; quiz.next = null; ask(); },
    wipe: function (b) { if (b.dataset.sure) { runs = []; log = []; quiz.n = quiz.ok = 0; save(); drawRecord(); } else { b.dataset.sure = 1; b.textContent = 'Bấm lần nữa để xóa hẳn ' + (runs.length + log.length) + ' kết quả'; } },
  };
  root.addEventListener('click', function (e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.tab) { setTab(d.tab); return; }
    if (d.go) { setTab(d.go); return; }
    if (d.do && DO[d.do]) { DO[d.do](b); return; }
    if (d.ind) { opts[d.ind] = !opts[d.ind]; save(); if (trade.s) paint(); toolbar(); return; }
    if (d.tool) { const on = trade.chart.el.classList.contains('is-tool') && trade.tool === d.tool; trade.tool = on ? null : d.tool; trade.chart.tool(trade.tool); toolbar(); return; }
    if (d.stop) { setLevel('stop', +d.stop); return; }
    if (d.opt) { answer(+d.opt); return; }
    if (d.kind != null) { opts.kind = d.kind; quiz.ids = quiz.sub = null; save(); ask(); return; }
    if (d.group != null) { opts.group = d.group; save(); ask(); return; }
    if (d.g != null) { terms.g = d.g; drawTerms(); $('prt-list').scrollTop = 0; return; }
    if (d.train) { const t = T.get(d.train); focusQuiz(t.quiz, t.name); return; }
    if (d.weak) { focusQuiz({ kind: 'pattern', ids: [d.weak] }, VST.patterns.get(d.weak).label); return; }
    const sg = b.closest('[data-seg]');
    if (sg) { const k = sg.dataset.seg; opts[k] = k === 'amt' ? d.v : +d.v; save(); if (k === 'len') { trade.next = null; const open = b.closest('details'); drawTrade(); if (open) { const x = document.querySelector('.pra-setup'); if (x) x.open = true; } } else drawTrade(); }
  });
  root.addEventListener('change', function (e) {
    if (e.target.id === 'pra-pool') { opts.pool = e.target.value; trade.next = quiz.next = null; dead.clear(); save(); drawTrade(); const x = document.querySelector('.pra-setup'); if (x) x.open = true; }
    if (e.target.id === 'pra-stop' || e.target.id === 'pra-target') setLevel(e.target.id === 'pra-stop' ? 'stop' : 'target', parse(e.target.value));
  });
  root.addEventListener('input', function (e) {
    if (e.target.id === 'pra-stop' || e.target.id === 'pra-target') hintOf();
    if (e.target.id === 'prt-q') { terms.q = e.target.value; drawTerms(); $('prt-list').scrollTop = 0; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    const t = e.target, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName), onBtn = t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SUMMARY', k = e.key.toLowerCase();
    if (typing) { if (k === 'enter' && /^pra-(stop|target)$/.test(t.id)) { e.preventDefault(); setLevel(t.id.slice(4), parse(t.value)); const i = $(t.id); if (i && i.blur) i.blur(); } return; }
    if (tab === 'trade' && trade.s) {
      if (trade.s.done) { if (k === 'enter' && !onBtn) { e.preventDefault(); start(); } return; }
      if (k === 'arrowright' || (k === ' ' && !onBtn)) { e.preventDefault(); go(true); } else if (k === 'm') buy(); else if (k === 'b') sell(); else if (k === 'p') auto();
    } else if (tab === 'quiz') {
      if (/^[1-4]$/.test(k)) answer(+k - 1); else if (k === 'enter' && quiz.pick >= 0 && !onBtn) { e.preventDefault(); ask(); }
    }
  });
  window.addEventListener('storage', function (e) { if (e.key === PR.KEY) { const v = read(); runs = PR.cleanRuns(v.runs); log = Q.cleanLog(v.quiz); if (tab === 'record') drawRecord(); } });
  VST.pageNav = openUrl;
  openUrl(location.search);
});
