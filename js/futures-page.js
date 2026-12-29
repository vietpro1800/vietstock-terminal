// Tab "Phái sinh VN30" của trang Chứng quyền & Phái sinh (warrants.html). Tính toán ở js/futures.js, biểu đồ VST.miniChart.
// VST.futuresPage({ source, status, line, active }) → { show(), refresh(force), setSnapshot(snap) }
// Giá, khối lượng: nến VNDirect (VN30F1M…, VN30). Khối lượng mở và khối ngoại từng phiên: VST.WarrantSource.getFutures (VNDirect), lỗi thì số đã lưu,
// bảng SSI người dùng dán hoặc bản chép sẵn. Bảng SSI ghi khối lượng mở cuối phiên LIỀN TRƯỚC (bảng ngày 22/12 là số cuối 21/12), nên ghi vào đúng phiên đó.
VST.futuresPage = function (ctx) {
  const F = VST.futures, cfg = VST.config.warrants, D = VST.config.derivatives;
  const $ = (id) => document.getElementById(id);
  const VN = 7 * 3600, DAY = 86400, STORE = 'vst.futures.v1', SNAP = 'vst.futures.snap.v1', OI = 'vst.futures.oi.v2';
  const SPANS = [['d', 'Trong phiên'], ['60', '3T'], ['120', '6T'], ['250', '1N'], ['750', '3N']];
  let prefs = {}; try { prefs = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { prefs = {}; }
  const st = { at: 0, loading: false, bars: {}, daily: [], intra: null, intraAt: 0, span: SPANS.some((s) => s[0] === prefs.span) ? prefs.span : '120', calc: ['pnl', 'size', 'hedge'].indexOf(prefs.calc) >= 0 ? prefs.calc : 'pnl',
    kind: prefs.kind === 'roll' || prefs.kind === 'habit' ? prefs.kind : 'basis', hmode: ['day', 'night', 'full'].indexOf(prefs.hmode) >= 0 ? prefs.hmode : 'day', habit: null, roll: [], oi: {}, nn: {}, oiOk: null,
    chart: null, conv: null, form: prefs.form || {} };
  try { const h = JSON.parse(localStorage.getItem(OI) || 'null'); if (h) keepVnd(h); localStorage.removeItem('vst.futures.oi.v1'); } catch (e) { /* bỏ qua */ } // v1 ghi lệch một phiên
  try { const s = JSON.parse(localStorage.getItem(SNAP) || 'null'); if (s && s.date && Array.isArray(s.contracts)) keepSnap(s); } catch (e) { /* bỏ qua */ }
  keepSnap(VST.futuresSnapshot);

  const nf = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
  const num = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('vi-VN', nf(d || 0)));
  const sg = (v, d) => (v == null || !isFinite(v) ? '—' : (Math.abs(v) < 0.5 * Math.pow(10, -(d || 0)) ? '' : v > 0 ? '+' : '−') + num(Math.abs(v), d));
  const pct = (v, d) => (v == null || !isFinite(v) ? '—' : sg(v * 100, d == null ? 2 : d) + '%');
  const cls = (v) => (v == null ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');
  const vnd = (v) => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return s + (a >= 1e9 ? num(a / 1e9, 2) + ' tỷ' : a >= 1e6 ? num(a / 1e6, 1) + ' tr' : num(a) + ' đ'); };
  const iso2 = (s) => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
  const dm = (t, y) => { const d = new Date((t + VN) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (y ? '/' + String(d.getUTCFullYear()).slice(2) : ''); };
  const hm = (t) => { const d = new Date((t + VN) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
  const phase = () => VST.marketClock.phase(Date.now());
  const dayOf = (t) => Math.floor((t + VN) / DAY);

  $('fup-span').innerHTML = SPANS.map((s) => '<button type="button" data-span="' + s[0] + '">' + s[1] + '</button>').join('');
  $('fup-span').addEventListener('click', function (e) { const b = e.target.closest('[data-span]'); if (!b) return; st.span = b.dataset.span; save(); if (st.span === 'd') loadIntra(); renderBasis(); });
  $('fup-kind').addEventListener('click', function (e) { const b = e.target.closest('[data-kind]'); if (!b) return; st.kind = b.dataset.kind; if (st.kind === 'roll' && st.span === 'd') st.span = '60'; save(); renderBasis(); });
  $('fup-hmode').addEventListener('click', function (e) { const b = e.target.closest('[data-hmode]'); if (!b) return; st.hmode = b.dataset.hmode; save(); renderHabit(); });
  $('fup-calc-tabs').addEventListener('click', function (e) { const b = e.target.closest('[data-calc]'); if (!b) return; st.calc = b.dataset.calc; save(); renderCalc(); });
  $('fup-calc-body').addEventListener('input', onForm);
  $('fup-calc-body').addEventListener('click', function (e) { if (e.target.closest('[data-log]')) { logTrade(); return; } const b = e.target.closest('[data-side]'); if (!b) return; st.form.side = b.dataset.side; save(); renderCalc(); });
  setInterval(function () { if (ctx.active() && !document.hidden && phase().live && !st.loading && Date.now() - st.at > 60000) refresh(); }, 15000);
  renderCalc();

  function save() { try { localStorage.setItem(STORE, JSON.stringify({ kind: st.kind, hmode: st.hmode, span: st.span, calc: st.calc, form: st.form })); } catch (e) { /* bỏ qua */ } }
  function show() { ctx.line('Basis là chênh lệch giữa giá hợp đồng tương lai và chỉ số VN30, luôn về gần 0 vào ngày đáo hạn.'); if (!st.at || Date.now() - st.at > 600000) refresh(); else { ctx.status('ok', label()); renderAll(); } }
  function label() { const b = st.bars.VN30F1M; return phase().live ? 'Cập nhật ' + hm(Date.now() / 1000) : b ? 'Phiên ' + dm(b[b.length - 1].time) : 'Đã tải'; }

  async function refresh() {
    if (st.loading) return;
    st.loading = true; if (ctx.active()) ctx.status('loading', 'Đang tải phái sinh…');
    try {
      const syms = F.ALIAS.concat(['VN30']);
      const r = await ctx.source.getHistoryBatch(syms, { label: 'Ngày', resolution: 'D', days: cfg.futuresDays });
      syms.forEach((s) => { if (r[s].bars) st.bars[s] = r[s].bars; });
      if (!st.bars.VN30 || !st.bars.VN30F1M) throw r.VN30F1M.error || r.VN30.error;
      st.daily = F.basisSeries(st.bars.VN30F1M, st.bars.VN30, true);
      st.roll = st.bars.VN30F2M ? F.basisSeries(st.bars.VN30F2M, st.bars.VN30F1M, true) : [];
      const w = new VST.WarrantSource();
      try { keepVnd(await w.getFutures()); st.oiOk = true; try { localStorage.setItem(OI, JSON.stringify({ oi: st.oi, nn: st.nn })); } catch (e) { /* hết chỗ lưu */ } } catch (e) { st.oiOk = false; }
      if (!st.oiOk && w.canReadSsi()) { try { const s = F.parseSsi(await w.getSsiFutures()); if (s) keepSnap(s); } catch (e) { /* giữ bản có sẵn */ } }
      st.at = Date.now();
      if (ctx.active()) ctx.status('ok', label());
      if (st.span === 'd') loadIntra(true);
    } catch (e) {
      if (ctx.active()) ctx.status('error', 'Lỗi tải phái sinh');
      if (!st.at) { const m = '<p class="state-msg is-error">Không tải được giá phái sinh từ VNDirect. Bấm Tải lại để thử lần nữa.</p>'; $('fup-body').innerHTML = '<tr><td colspan="10">' + m + '</td></tr>'; $('fup-chart').innerHTML = m; }
    } finally { st.loading = false; }
    if (st.at) renderAll();
  }

  async function loadIntra(force) {
    if (!st.at || (st.intra && !force && Date.now() - st.intraAt < 60000)) return;
    const last = st.bars.VN30F1M[st.bars.VN30F1M.length - 1].time, from = dayOf(last) * DAY - VN;
    try {
      const a = await Promise.all(['VN30F1M', 'VN30'].map((s) => ctx.source.getHistoryRange(s, from, from + DAY, '1')));
      st.intra = F.basisSeries(a[0], a[1], false).filter((x) => dayOf(x.time) === dayOf(last)); st.intraAt = Date.now();
    } catch (e) { st.intra = st.intra || []; }
    renderBasis();
  }

  // Số VNDirect theo đúng ngày: thay số đang có của ngày đó. Giữ 120 phiên.
  function keepVnd(r) {
    ['oi', 'nn'].forEach(function (k) {
      Object.keys(r[k] || {}).forEach((d) => { st[k][d] = Object.assign({}, st[k][d], r[k][d]); });
      Object.keys(st[k]).sort().slice(0, -120).forEach((d) => { delete st[k][d]; });
    });
  }
  function prevSession(day) { let t = Date.parse(day + 'T05:00:00Z'); do t -= DAY * 1000; while (!VST.marketClock.isTradingDay(t)); return F.iso(t); }
  // Bảng SSI: chỉ bù phiên chưa có số, không đè số VNDirect.
  function keepSnap(s) {
    const d = prevSession(s.date);
    s.contracts.forEach(function (c) {
      if (c.oi > 0 && !(st.oi[d] && st.oi[d][c.code] != null)) (st.oi[d] = st.oi[d] || {})[c.code] = c.oi;
      if (c.fBuy != null && c.fSell != null && !(st.nn[s.date] && st.nn[s.date][c.code] != null)) (st.nn[s.date] = st.nn[s.date] || {})[c.code] = c.fBuy - c.fSell;
    });
  }
  // Ngày mới nhất có số của một hợp đồng → 'YYYY-MM-DD' | null.
  function lastDay(map, code) { return Object.keys(map).filter((d) => map[d][code] != null).sort().pop() || null; }
  function renderAll() { renderContracts(); renderBasis(); renderConv(); renderExpiry(); renderOi(); renderCalc(); }
  function renderExpiry() {
    const s = F.expiryStudy(st.bars.VN30, 36), el = $('fup-expiry');
    if (!s) { el.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử.</p>'; return; }
    const r = s.avg.range / s.normal.range;
    el.innerHTML = '<p class="cwp-hint fup-first">' + s.list.length + ' kỳ gần nhất: VN30 tăng ' + num(s.avg.up * 100) + '% số lần, biên độ trong ngày trung bình ' + num(s.avg.range * 100, 2) + '%, ' + (r > 1.1 ? 'rộng hơn ngày thường ' + num((r - 1) * 100) + '%' : r < 0.9 ? 'hẹp hơn ngày thường ' + num((1 - r) * 100) + '%' : 'tương đương ngày thường') + '. Năm phiên sau đó thay đổi trung bình ' + pct(s.avg.next5) + '.</p>' +
      '<div class="table-scroll"><table class="board fup-mv"><thead><tr><th>Ngày đáo hạn</th><th class="num">VN30</th><th class="num">Biên độ</th><th class="num">5 phiên sau</th></tr></thead><tbody>' + s.list.slice(0, 12).map((x) => '<tr><td>' + iso2(x.date) + '</td><td class="num ' + cls(x.chg) + '">' + pct(x.chg) + '</td><td class="num">' + num(x.range * 100, 2) + '%</td><td class="num ' + cls(x.next5) + '">' + pct(x.next5) + '</td></tr>').join('') + '</tbody></table></div>';
  }
  function renderOi() {
    const days = Object.keys(st.oi).sort(), code = F.contracts(Date.now())[0].code, a = days.filter((d) => st.oi[d][code] != null).slice(-15).reverse(), el = $('fup-oi');
    if (a.length < 2) { el.innerHTML = ''; return; }
    el.innerHTML = '<h3 class="fup-sub">Khối lượng mở từng phiên</h3><div class="table-scroll"><table class="board fup-mv"><thead><tr><th>Phiên</th><th class="num">KL mở</th><th class="num">Thay đổi</th></tr></thead><tbody>' + a.map((d, i) => { const v = st.oi[d][code], p = a[i + 1] ? st.oi[a[i + 1]][code] : null; return '<tr><td>' + iso2(d) + '</td><td class="num">' + num(v) + '</td><td class="num ' + (p == null ? '' : cls(v - p)) + '">' + (p == null ? '—' : sg(v - p, 0)) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }

  function renderContracts() {
    const now = Date.now(), list = F.contracts(now), v = st.bars.VN30, S = v[v.length - 1].close, pv = v[v.length - 2].close, day = dayOf(v[v.length - 1].time);
    const oiDay = lastDay(st.oi, list[0].code), today = F.iso(day * DAY * 1000), oi = (oiDay && st.oi[oiDay]) || {};
    $('fup-asof').innerHTML = 'VN30 <b class="' + cls(S - pv) + '">' + num(S, 2) + '</b> <span class="' + cls(S - pv) + '">' + sg(S - pv, 2) + ' (' + pct(S / pv - 1) + ')</span>, ' + dm(v[v.length - 1].time, true);
    $('fup-body').innerHTML = list.map(function (c) {
      const b = st.bars[c.alias], l = b && b[b.length - 1], stale = !l || dayOf(l.time) !== day;
      const p = l ? l.close : null, prev = b && b.length > 1 ? b[b.length - 2].close : null, d = p && prev ? p - prev : null, fv = F.fairValue(S, cfg.futuresRate, cfg.dividend, c.days);
      return '<tr><td><button type="button" class="cwp-link" data-open="' + c.alias + '"' + (c.alias === 'VN30F1M' || c.alias === 'VN30F2M' ? '' : ' disabled') + '><b class="sym">' + c.name + '</b></button><small class="dim">' + c.code + '</small></td><td class="num ' + cls(d) + '">' + num(p, 1) + '</td><td class="num ' + cls(d) + '">' + sg(d, 1) + '</td><td class="num ' + cls(d) + '">' + pct(d == null ? null : d / prev) + '</td>' +
        '<td class="num">' + (stale ? '0' : num(l.volume)) + '</td><td class="num">' + (oi[c.code] != null ? num(oi[c.code]) : '—') + '</td><td class="num ' + (p ? cls(p - S) : '') + '">' + (p ? sg(p - S, 1) + '<small class="dim">' + pct((p - S) / S) + '</small>' : '—') + '</td>' +
        '<td class="num">' + num(fv, 1) + '</td><td class="num">' + iso2(c.last) + '</td><td class="num"><span class="' + (c.days <= 3 ? 'down' : '') + '">' + F.sessionsLeft(c.last, now) + ' phiên</span></td></tr>';
    }).join('');
    $('fup-body').querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => VST.nav.open('dashboard.html?symbol=' + b.dataset.open)));
    const nd = lastDay(st.nn, list[0].code), nn = nd ? st.nn[nd][list[0].code] : null;
    $('fup-note').textContent = (oiDay ? 'KL mở là số cuối phiên ' + iso2(oiDay) : 'Chưa có KL mở của kỳ này') + (st.oiOk === false ? ', chưa lấy được số mới từ VNDirect: bấm Tải lại' : oiDay && oiDay < today ? '; số phiên ' + iso2(today) + ' có sau khi sở công bố' : '') + '.' +
      (nn != null ? ' Phiên ' + iso2(nd) + ' khối ngoại ' + (nn >= 0 ? 'mua' : 'bán') + ' ròng ' + num(Math.abs(nn)) + ' hợp đồng ' + list[0].name + '.' : '') + ' Giá hợp lý tính với lãi suất ' + num(cfg.futuresRate * 100, 1) + '%/năm, cổ tức ' + num(cfg.dividend * 100, 1) + '%/năm.';
  }

  function renderBasis() {
    $('fup-span').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.span === st.span));
    const roll = st.kind === 'roll';
    $('fup-kind').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.kind === st.kind));
    $('fup-span').querySelector('[data-span="d"]').hidden = roll;
    $('fup-ctitle').textContent = roll ? 'VN30F2M − VN30F1M' : 'Basis VN30F1M − VN30';
    const hb = st.kind === 'habit';
    $('fup-span').hidden = hb; $('fup-hmode').hidden = !hb; $('fup-basis-body').hidden = hb; $('fup-habit').hidden = !hb;
    if (hb) { $('fup-ctitle').textContent = 'Thói quen giá VN30F1M'; if (st.at) renderHabit(); return; }
    if (!st.at) return;
    const src = roll ? st.roll : st.daily, intra = !roll && st.span === 'd', a = intra ? st.intra : src.slice(-(+st.span)), el = $('fup-chart');
    const s = F.basisStats(src, intra ? 60 : +st.span), last = src[src.length - 1];
    const cell = (l, v, t) => '<div' + (t ? ' title="' + t + '"' : '') + '><span>' + l + '</span><b>' + v + '</b></div>';
    $('fup-stats').innerHTML = s ? cell('Hiện tại', '<i class="' + cls(s.last) + '">' + sg(s.last, 1) + '</i>') + cell('Trung bình', sg(s.mean, 1)) + cell('Cao / thấp', sg(s.max, 1) + ' / ' + sg(s.min, 1)) + cell('Lệch chuẩn (z)', sg(s.z, 1), 'Basis hiện tại cách trung bình bao nhiêu lần độ lệch chuẩn. Trên 2 hoặc dưới −2 là bất thường') + cell('Phiên dương', num(s.positive * 100) + '%') : '';
    $('fup-read').textContent = last ? (roll ? (last.basis >= 0 ? 'Hợp đồng tháng sau cao hơn tháng gần: thị trường chấp nhận trả thêm để giữ vị thế mua sang kỳ sau.' : 'Hợp đồng tháng sau thấp hơn tháng gần: chuyển vị thế mua sang kỳ sau đang có lợi, tâm lý trung hạn thận trọng.') : F.describeBasis(last.basis, last.s)) + (s && Math.abs(s.z) >= 2 ? ' Mức này lệch bất thường so với ' + s.n + ' phiên gần đây.' : '') : '';
    if (!a) { el.innerHTML = '<p class="state-msg is-loading">Đang tải nến phút…</p>'; if (st.chart) { st.chart.destroy(); st.chart = null; } return; }
    const fold = a.length > 260 ? a.filter((x, i) => (a.length - 1 - i) % Math.ceil(a.length / 260) === 0) : a;
    const o = { h: 250, xs: fold.map((x) => x.time), series: [{ type: 'bar', ys: fold.map((x) => x.basis), clsOf: (v) => (v >= 0 ? 'mch-up' : 'mch-down') }, { type: 'line', axis: 'r', ys: fold.map((x) => x.s), cls: 'mch-b' }],
      hlines: s && !intra ? [{ y: s.mean, cls: 'mch-dim', label: 'Trung bình' }] : [], xFmt: (t) => (intra ? hm(t) : dm(t, +st.span > 120)), yFmt: (v) => num(v, Math.abs(v) < 5 && v % 1 ? 1 : 0), rFmt: (v) => num(v), label: roll ? 'Chênh lệch kỳ hạn' : 'Basis VN30F1M', empty: 'Không có nến phút của phiên này.',
      tip: (i) => { const x = fold[i]; return '<b>' + (intra ? hm(x.time) : dm(x.time, true)) + '</b><span>' + (roll ? 'Chênh lệch' : 'Basis') + ' <i class="' + cls(x.basis) + '">' + sg(x.basis, 1) + ' (' + pct(x.pct) + ')</i></span><span>' + (roll ? 'VN30F2M' : 'VN30F1M') + ' <i>' + num(x.f, 1) + '</i></span><span>' + (roll ? 'VN30F1M' : 'VN30') + ' <i>' + num(x.s, 1) + '</i></span><span>KL <i>' + num(x.vol) + '</i></span>'; } };
    if (st.chart) st.chart.update(o); else { el.innerHTML = ''; st.chart = VST.miniChart(el, o); }
  }

  // Thói quen giá: lời lỗ nếu mua một hợp đồng theo từng khung giữ và từng điều kiện, 3 năm gần nhất.
  function renderHabit() {
    $('fup-hmode').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.hmode === st.hmode));
    const b = st.bars.VN30F1M, t0 = F.trade({ side: 'long', entry: price0(), exit: price0(), qty: 1, mult: D.multiplier, margin: D.margin, fee: D.feePerContract, taxRate: D.taxRate, call: 0.8 }), cost = (t0.fees + t0.tax) / D.multiplier + 0.2;
    const h = F.habits(b, st.bars.VN30, st.hmode, cost), W = { day: 'mua lúc mở cửa, bán lúc đóng cửa', night: 'mua lúc đóng cửa, bán lúc mở cửa hôm sau', full: 'mua lúc đóng cửa, bán lúc đóng cửa hôm sau' };
    if (!h) { $('fup-habit-body').innerHTML = '<tr><td colspan="6" class="dim center">Chưa đủ lịch sử.</td></tr>'; return; }
    const a = h.rows[0], sig = h.rows.filter((r) => r.side && r.id !== 'all');
    $('fup-habit-read').textContent = 'Trong ' + num(a.n) + ' phiên gần nhất, ' + W[st.hmode] + ': trung bình ' + sg(a.points, 1) + ' điểm mỗi lần, ' + num(a.up * 100) + '% số lần tăng. Phí, thuế và trượt giá khoảng ' + num(cost, 1) + ' điểm mỗi vòng. ' +
      (sig.length ? 'Điều kiện lệch rõ: ' + sig.map((r) => r.label.charAt(0).toLowerCase() + r.label.slice(1) + ' (' + (r.side === 'long' ? 'nghiêng mua' : 'nghiêng bán') + ')').join(', ') + '.' : 'Không điều kiện nào lệch đủ rõ để dùng riêng.');
    $('fup-habit-body').innerHTML = h.rows.map((r) => '<tr><td>' + r.label + '</td><td class="num">' + num(r.n) + '</td><td class="num ' + cls(r.points) + '"><b>' + sg(r.points, 1) + '</b></td><td class="num">' + num(r.up * 100) + '%</td><td class="num">' + sg(r.t, 1) + '</td><td>' + (r.side ? '<span class="cwp-st cwp-st-' + (r.side === 'long' ? 'itm">Nghiêng mua' : 'otm">Nghiêng bán') + '</span>' : '<span class="dim">Không rõ</span>') + '</td></tr>').join('');
    const c = h.curve, step = Math.ceil(c.length / 260), f = c.filter((x, i) => (c.length - 1 - i) % step === 0);
    const o = { h: 230, xs: f.map((x) => x.time), series: [{ type: 'line', cls: 'mch-a', ys: f.map((x) => x.day) }, { type: 'line', cls: 'mch-b', ys: f.map((x) => x.night) }], hlines: [{ y: 0, cls: 'mch-dim' }], xFmt: (t) => dm(t, true).slice(3), yFmt: (v) => num(v), label: 'Điểm cộng dồn trong phiên và qua đêm',
      tip: (i) => '<b>' + dm(f[i].time, true) + '</b><span>Trong phiên <i class="' + cls(f[i].day) + '">' + sg(f[i].day, 0) + '</i></span><span>Qua đêm <i class="' + cls(f[i].night) + '">' + sg(f[i].night, 0) + '</i></span>' };
    if (st.habit) st.habit.update(o); else st.habit = VST.miniChart($('fup-habit-chart'), o);
  }

  function renderConv() {
    const g = F.byExpiry(st.daily), el = $('fup-conv');
    if (!g.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử.</p>'; return; }
    const cur = F.sessionsLeft(F.contracts(Date.now())[0].last, Date.now()) - 1;
    const o = { h: 150, xs: g.map((x) => x.left), series: [{ type: 'bar', ys: g.map((x) => x.abs), clsOf: (v, i) => (g[i].left === cur ? 'mch-a mch-fill' : 'mch-c') }], xFmt: (x) => (x === 0 ? 'Đáo hạn' : String(x)), yFmt: (v) => num(v, v % 1 ? 1 : 0), label: 'Độ lớn basis trung bình theo số phiên còn lại',
      tip: (i) => '<b>' + (g[i].left ? 'Còn ' + g[i].left + ' phiên' : 'Ngày đáo hạn') + '</b><span>Độ lớn TB <i>' + num(g[i].abs, 1) + '</i></span><span>Trung bình <i>' + sg(g[i].mean, 1) + '</i></span><span>Số lần <i>' + g[i].n + '</i></span>' };
    if (st.conv) st.conv.update(o); else st.conv = VST.miniChart(el, o);
  }

  // ---------- Máy tính ----------
  function price0() { const b = st.bars.VN30F1M; return b ? b[b.length - 1].close : VST.futuresSnapshot.contracts[0].price; }
  function val(k, d) { const v = st.form[k]; return v == null || v === '' || !isFinite(v) ? d : +v; }
  function field(k, l, d, step) { return '<label class="cwp-f"><span>' + l + '</span><input class="input" type="number" inputmode="decimal" step="' + (step || 1) + '" data-k="' + k + '" value="' + val(k, d) + '"></label>'; }
  function onForm(e) { const k = e.target.dataset.k; if (!k) return; const v = parseFloat(String(e.target.value).replace(',', '.')); st.form[k] = isFinite(v) ? v : null; save(); renderResult(); }
  function defaults() { const p = price0(); return { entry: p, exit: Math.round((p + 10) * 10) / 10, qty: 1, margin: Math.round(D.margin * 1000) / 10, fee: D.feePerContract, cap: 100, use: 70, risk: 2, sp: p, stop: Math.round((p - 8) * 10) / 10, val: 1000, beta: 1, tgt: 0.3 }; }
  function renderCalc() {
    $('fup-calc-tabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.calc === st.calc; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    const d = defaults(), side = st.form.side === 'short' ? 'short' : 'long';
    // Giá vào / ra để theo thị trường: không lưu sang ngày sau.
    const f = st.calc === 'pnl' ? '<div class="seg fup-side"><button type="button" data-side="long" class="' + (side === 'long' ? 'active' : '') + '">Mua (Long)</button><button type="button" data-side="short" class="' + (side === 'short' ? 'active' : '') + '">Bán (Short)</button></div>' + field('entry', 'Giá vào', d.entry, 0.1) + field('exit', 'Giá ra', d.exit, 0.1) + field('qty', 'Số hợp đồng', d.qty) + field('margin', 'Ký quỹ (%)', d.margin, 0.1) + field('fee', 'Phí mỗi chiều (đ/HĐ)', d.fee, 500)
      : st.calc === 'size' ? field('cap', 'Vốn (triệu đồng)', d.cap) + field('use', 'Dùng tối đa (% vốn)', d.use) + field('sp', 'Giá vào', d.sp, 0.1) + field('stop', 'Giá cắt lỗ', d.stop, 0.1) + field('risk', 'Chịu lỗ tối đa (% vốn)', d.risk, 0.1) + field('margin', 'Ký quỹ (%)', d.margin, 0.1)
        : field('val', 'Giá trị danh mục (triệu đồng)', d.val, 10) + field('beta', 'Beta danh mục so với VN30', d.beta, 0.05) + field('tgt', 'Beta muốn còn lại', d.tgt, 0.05) + field('margin', 'Ký quỹ (%)', d.margin, 0.1);
    $('fup-calc-body').innerHTML = '<div class="fup-form">' + f + '</div><div id="fup-res"></div>';
    renderResult();
  }
  function kv(l, v, c) { return '<div><span>' + l + '</span><b class="' + (c || '') + '">' + v + '</b></div>'; }
  function renderResult() {
    const d = defaults(), g = (k) => val(k, d[k]), el = $('fup-res'), m = g('margin') / 100, M = D.multiplier;
    if (st.calc === 'pnl') {
      const side = st.form.side === 'short' ? 'short' : 'long', base = { side: side, entry: g('entry'), qty: g('qty'), mult: M, margin: m, fee: g('fee'), taxRate: D.taxRate, call: 0.8 };
      const t = F.trade(Object.assign({ exit: g('exit') }, base)); if (!t) { el.innerHTML = '<p class="state-msg is-empty">Nhập giá vào và số hợp đồng lớn hơn 0.</p>'; return; }
      const moves = [-30, -20, -10, -5, 5, 10, 20, 30];
      el.innerHTML = '<div class="cwd-res">' + kv('Lãi lỗ sau phí thuế', (t.net > 0 ? '+' : '') + vnd(t.net), cls(t.net)) + kv('Trên tiền ký quỹ', pct(t.roe, 1), cls(t.net)) + kv('Tiền ký quỹ', vnd(t.deposit)) + kv('Giá trị hợp đồng', vnd(t.notional)) + kv('Phí và thuế', vnd(t.fees + t.tax)) + kv('Giá hòa vốn', num(t.be, 1)) + kv('Ký quỹ còn 80% tại', num(t.call, 1), 'ref') + kv('Mất hết ký quỹ tại', num(t.zero, 1), 'down') + '</div>' +
        '<h3 class="fup-sub">Nếu VN30F đi thêm từ giá vào</h3><table class="board fup-mv"><thead><tr><th>Điểm</th><th class="num">Giá</th><th class="num">Lãi lỗ</th><th class="num">% ký quỹ</th></tr></thead><tbody>' +
        moves.map((x) => { const q = F.trade(Object.assign({ exit: base.entry + x }, base)); return '<tr><td>' + sg(x, 0) + '</td><td class="num">' + num(base.entry + x, 1) + '</td><td class="num ' + cls(q.net) + '">' + (q.net > 0 ? '+' : '') + vnd(q.net) + '</td><td class="num ' + cls(q.net) + '">' + pct(q.roe, 0) + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<p class="cwp-hint">1 điểm = 100.000 đồng mỗi hợp đồng. Mức gọi bổ sung ký quỹ tùy công ty chứng khoán.</p>' +
        (VST.nav && VST.nav.open ? '<button type="button" class="btn btn-sm fup-log" data-log title="Mở Nhật ký lệnh, điền sẵn hợp đồng tháng gần nhất, chiều, giá vào, số hợp đồng; giá ra thành chốt lời hoặc cắt lỗ">Ghi lệnh vào Nhật ký</button>' : '');
    } else if (st.calc === 'size') {
      const s = F.sizing({ capital: g('cap') * 1e6, price: g('sp'), margin: m, use: g('use') / 100, risk: g('risk') / 100, stop: g('stop'), mult: M, fee: g('fee') });
      if (!s) { el.innerHTML = '<p class="state-msg is-empty">Nhập vốn và giá lớn hơn 0.</p>'; return; }
      el.innerHTML = '<p class="fup-big">Tối đa <b>' + num(s.n) + '</b> hợp đồng</p><div class="cwd-res">' + kv('Theo ký quỹ', num(s.byMargin)) + kv('Theo mức chịu lỗ', num(s.byRisk)) + kv('Ký quỹ mỗi hợp đồng', vnd(s.perMargin)) + kv('Lỗ mỗi hợp đồng nếu cắt', s.lossPer ? vnd(s.lossPer) : '—') + kv('Tổng giá trị vị thế', vnd(s.notional)) + kv('Đòn bẩy trên vốn', num(s.leverage, 1) + ' lần') + '</div>' +
        (s.n === 0 ? '<p class="cwp-hint down">Với mức chịu lỗ và cắt lỗ này, vốn chưa đủ cho 1 hợp đồng.</p>' : '<p class="cwp-hint">Lấy số nhỏ hơn giữa hai cách tính để vừa đủ ký quỹ vừa không lỗ quá mức chịu được.</p>' +
          (VST.nav && VST.nav.open ? '<button type="button" class="btn btn-sm fup-log" data-log title="Mở Nhật ký lệnh, điền sẵn hợp đồng tháng gần nhất, giá vào, số hợp đồng tối đa và giá cắt lỗ">Ghi lệnh vào Nhật ký</button>' : ''));
    } else {
      const h = F.hedge({ value: g('val') * 1e6, beta: g('beta'), target: g('tgt'), price: price0(), mult: M, margin: m });
      if (!h) { el.innerHTML = '<p class="state-msg is-empty">Nhập giá trị danh mục lớn hơn 0.</p>'; return; }
      el.innerHTML = '<p class="fup-big">' + (h.n >= 0 ? 'Bán ' : 'Mua ') + '<b>' + num(Math.abs(h.n)) + '</b> hợp đồng VN30F1M</p><div class="cwd-res">' + kv('Beta sau phòng hộ', num(h.betaAfter, 2)) + kv('Tiền ký quỹ', vnd(h.deposit)) + '</div><table class="board fup-mv"><thead><tr><th>VN30</th><th class="num">Cổ phiếu</th><th class="num">Phái sinh</th><th class="num">Còn lại</th></tr></thead><tbody>' +
        [-0.1, -0.05, -0.03, 0.03, 0.05, 0.1].map((x) => { const r = h.drop(x); return '<tr><td class="' + cls(x) + '">' + pct(x, 0) + '</td><td class="num">' + vnd(r.stocks) + '</td><td class="num">' + vnd(r.futures) + '</td><td class="num ' + cls(r.net) + '">' + vnd(r.net) + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<p class="cwp-hint">Giả định cổ phiếu đi đúng theo beta và basis không đổi.</p>';
    }
  }

  // Máy tính Lãi lỗ → Nhật ký lệnh: hợp đồng tháng gần nhất (mã thật, giữ đúng khi qua kỳ đáo hạn), chiều, giá vào, số hợp đồng.
  // Giá ra cùng chiều có lãi thành chốt lời, ngược chiều thành cắt lỗ.
  // Máy tính Số hợp đồng: cắt lỗ dưới giá vào là Mua, trên giá vào là Bán; số hợp đồng tối đa.
  function logTrade() {
    const d = defaults(), g = (k) => val(k, d[k]);
    if (st.calc === 'size') {
      const sp = g('sp'), stop = g('stop'), s = F.sizing({ capital: g('cap') * 1e6, price: sp, margin: g('margin') / 100, use: g('use') / 100, risk: g('risk') / 100, stop: stop, mult: D.multiplier, fee: g('fee') });
      const c0 = F.contracts(Date.now())[0];
      if (!c0 || !s || !s.n || !(sp > 0)) return;
      VST.nav.open('journal.html?symbol=' + encodeURIComponent(c0.name) + '&side=' + (stop > sp ? 'S' : 'B') + '&price=' + sp + '&qty=' + s.n + (stop > 0 && stop !== sp ? '&stop=' + stop : ''));
      return;
    }
    const side = st.form.side === 'short' ? 'S' : 'B';
    const c = F.contracts(Date.now())[0], entry = g('entry'), exit = g('exit'), qty = Math.round(g('qty'));
    if (!c || !(entry > 0)) return;
    const win = exit > 0 && (side === 'B' ? exit > entry : exit < entry), lose = exit > 0 && exit !== entry && !win;
    VST.nav.open('journal.html?symbol=' + encodeURIComponent(c.name) + '&side=' + side + '&price=' + entry + (qty > 0 ? '&qty=' + qty : '') +
      (win ? '&target=' + exit : '') + (lose ? '&stop=' + exit : ''));
  }

  // Số liệu cho bản tin (js/cw-bulletin.js); tải nếu chưa có.
  async function bulletin() {
    if (!st.at) await refresh();
    while (st.loading) await new Promise((r) => setTimeout(r, 200));
    if (!st.at) return null;
    const now = Date.now(), b = st.bars.VN30F1M, c = F.contracts(b[b.length - 1].time * 1000 + 5 * 3600000)[0], day = dayOf(b[b.length - 1].time);
    const at = F.iso(day * DAY * 1000), prev = prevSession(at), of = (m, d) => (m[d] && m[d][c.code] != null ? m[d][c.code] : null), oi = of(st.oi, at);
    return { name: c.name, bars: b, index: st.bars.VN30, sessions: F.sessionsLeft(c.last, now), oi: oi, oiPrev: oi != null ? of(st.oi, prev) : null, foreign: of(st.nn, at) || 0 };
  }

  return { bulletin: bulletin, show: show, refresh: refresh, hasOi: (s) => !!(s && s.date) && s.contracts.every((c) => { const d = lastDay(st.oi, c.code); return !!d && d >= prevSession(s.date); }),
    setSnapshot: function (s) { if (!s || !s.date) return false; keepSnap(s); try { localStorage.setItem(SNAP, JSON.stringify(s)); } catch (e) { /* hết chỗ lưu */ } if (st.at) { renderContracts(); renderOi(); } return true; } };
};
