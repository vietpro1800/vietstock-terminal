// Trang Chứng quyền & Phái sinh: tab "Kiểm chứng" – mua chứng quyền kiểu nào thì có lãi, đo trên giá quá khứ. Tính ở VST.cwStudy, biểu đồ VST.miniChart.
// VST.cwStudyView({ source, terms: () => [điều khoản đang dùng], cfg, open: (mã) => mở hộp chi tiết, status }) → { show(), hide() }
VST.cwStudyView = function (ctx) {
  const C = VST.cwStudy, cfg = ctx.cfg, $ = (id) => document.getElementById(id);
  const STORE = 'vst.warrants.study.v1', TF = { label: 'Ngày', resolution: 'D', days: cfg.studyDays || 400 }, TU = { label: 'Ngày', resolution: 'D', days: (cfg.studyDays || 400) + 130 };
  let p = {}; try { p = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { p = {}; }
  const f = { hold: C.HOLDS.indexOf(p.hold) >= 0 ? p.hold : 5, stop: C.STOPS.indexOf(p.stop) >= 0 ? p.stop : 0, min: p.min >= 0 && p.min !== null && isFinite(p.min) ? +p.min : 50, pick: {} };
  C.FACTORS.forEach((x) => { if (p.pick && x.groups.some((g) => g[0] === p.pick[x.id])) f.pick[x.id] = p.pick[x.id]; });
  let set = null, loading = false, visible = false, rets = null, tab = null, chart = null;

  const num = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const pct = (v, d) => { if (v == null || !isFinite(v)) return '—'; const s = num(Math.abs(v) * 100, d == null ? 1 : d), z = /^[0,.]+$/.test(s); return (z ? '' : v > 0 ? '+' : '−') + s + '%'; };
  const cls = (v) => (v == null ? '' : v > 5e-4 ? 'up' : v < -5e-4 ? 'down' : 'ref');
  const money = (v) => (v >= 1e9 ? num(v / 1e9, 2) + ' tỷ' : num(v / 1e6, 1) + ' tr');
  const date = (d) => { const t = new Date(d * 864e5); return ('0' + t.getUTCDate()).slice(-2) + '/' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '/' + String(t.getUTCFullYear()).slice(2); };
  const VTAG = { edge: 'itm', weak: 'atm', none: 'otm', few: 'na' };
  const vtag = (v) => '<span class="cwp-st cwp-st-' + VTAG[v.id] + '">' + v.text + '</span>';
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(f)); } catch (e) { /* bỏ qua */ } };
  const picked = () => C.FACTORS.filter((x) => f.pick[x.id]);
  const nameOf = (x) => x.groups.find((g) => g[0] === f.pick[x.id])[1];

  $('cws-form').innerHTML =
    '<label class="cwp-f"><span>Giữ</span><select class="input" data-k="hold">' + C.HOLDS.map((h) => '<option value="' + h + '">' + h + ' phiên</option>').join('') + '</select></label>' +
    '<label class="cwp-f"><span>Cắt lỗ</span><select class="input" data-k="stop">' + C.STOPS.map((s) => '<option value="' + s + '">' + (s ? 'Khi lỗ ' + s * 100 + '%' : 'Không') + '</option>').join('') + '</select></label>' +
    '<label class="cwp-f"><span>Thanh khoản từ (triệu/phiên)</span><input class="input" type="number" inputmode="decimal" min="0" step="10" data-k="min"></label>' +
    C.FACTORS.map((x) => '<label class="cwp-f"><span>' + x.label + '</span><select class="input" data-f="' + x.id + '"><option value="">Bất kỳ</option>' + x.groups.map((g) => '<option value="' + g[0] + '">' + g[1] + '</option>').join('') + '</select></label>').join('');
  sync();
  function sync() {
    $('cws-form').querySelectorAll('[data-k]').forEach((i) => { if (document.activeElement !== i) i.value = f[i.dataset.k]; });
    $('cws-form').querySelectorAll('[data-f]').forEach((i) => { i.value = f.pick[i.dataset.f] || ''; });
    $('cws-clear').hidden = !picked().length;
  }
  $('cws-form').addEventListener('input', function (e) {
    const k = e.target.dataset.k, id = e.target.dataset.f;
    if (k) { const v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v) || v < 0) return; f[k] = v; rets = null; }
    if (id) { if (e.target.value) f.pick[id] = e.target.value; else delete f.pick[id]; }
    save(); sync(); render();
  });
  $('cws-clear').addEventListener('click', function () { f.pick = {}; save(); sync(); render(); });
  $('cws-body').addEventListener('click', choose);
  $('cws-body').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { if (e.target.closest('[data-g]')) e.preventDefault(); choose(e); } });
  function choose(e) {
    const r = e.target.closest('[data-g]'); if (!r) return;
    const id = r.dataset.id, g = r.dataset.g;
    if (f.pick[id] === g) delete f.pick[id]; else f.pick[id] = g;
    save(); sync(); render();
    const again = $('cws-body').querySelector('[data-id="' + id + '"][data-g="' + g + '"]'); if (again && e.type === 'keydown') again.focus();
  }
  $('cws-today').addEventListener('click', function (e) { const b = e.target.closest('[data-cw]'); if (b) ctx.open(b.dataset.cw); });

  async function load() {
    if (loading) return; loading = true;
    const say = (t) => { $('cws-sum').innerHTML = '<p class="state-msg is-loading">' + t + '</p>'; };
    try {
      const terms = ctx.terms().filter((t) => t.type !== 'P'), unders = Array.from(new Set(terms.map((t) => t.under))), bars = {}, under = {};
      say('Đang tải giá quá khứ của ' + unders.length + ' cổ phiếu cơ sở…');
      const u = await ctx.source.getHistoryBatch(unders, TU);
      unders.forEach((s) => { if (u[s] && u[s].bars) under[s] = u[s].bars; });
      if (!Object.keys(under).length) throw new Error('network');
      const syms = terms.map((t) => t.sym), r = await ctx.source.getHistoryBatch(syms, TF, (n) => say('Đang tải giá quá khứ của chứng quyền ' + n + '/' + syms.length));
      syms.forEach((s) => { if (r[s] && r[s].bars) bars[s] = r[s].bars; });
      if (Object.keys(bars).length < syms.length / 2) throw new Error('network');
      const b = C.builder({ terms: terms, bars: bars, under: under }, { rate: cfg.rate });
      while (!b.next(40)) { say('Đang tính ' + Math.round(b.progress() * 100) + '%'); await new Promise((ok) => setTimeout(ok, 0)); }
      set = b.result(); rets = null;
    } catch (e) {
      $('cws-sum').innerHTML = '<p class="state-msg is-error">' + ((e && e.name === 'DataError' && e.message) || 'Chưa tải được giá quá khứ của chứng quyền.') + ' <button type="button" class="btn btn-sm" id="cws-retry">Thử lại</button></p>';
      $('cws-retry').addEventListener('click', load);
    } finally { loading = false; }
    if (set && visible) render();
    if (set && ctx.done) ctx.done();
  }

  function render() {
    if (!set) return;
    if (!rets) { rets = C.returns(set, { hold: f.hold, stop: f.stop, fee: cfg.fee, tax: cfg.tax, minValue: f.min * 1e6 }); tab = C.table(set, rets, f.hold); }
    const r = C.test(set, rets, f.pick, f.hold), v = C.verdict(r, f.hold), all = picked().length ? C.test(set, rets, {}, f.hold) : r;
    const days = set.rows.filter((x, i) => rets[i] != null).map((x) => x.day), from = days.reduce((a, x) => Math.min(a, x), Infinity), to = days.reduce((a, x) => Math.max(a, x), 0);
    const what = picked().length ? 'Mua kiểu này' : 'Mua bất kỳ chứng quyền nào';
    $('cws-sum').innerHTML = !r.n ? '<p class="state-msg is-empty">Chưa có lần nào đủ các điều kiện này. Bỏ bớt điều kiện hoặc giảm mức thanh khoản.</p>' :
      '<p class="cwk-lead">' + what + ' rồi giữ ' + f.hold + ' phiên: trung bình <b class="' + cls(r.avg) + '">' + (r.avg >= 0 ? 'lãi ' : 'lỗ ') + pct(r.avg).replace(/[+−]/, '') + '</b> mỗi lần, thắng ' + num(r.win * 100) + '% số lần. ' +
        (picked().length && all.n ? (r.excess >= 0 ? 'Hơn' : 'Kém') + ' mức chung cùng ngày ' + num(Math.abs(r.excess) * 100, 1) + ' điểm %. ' : '') + vtag(v) + '</p>' +
      '<div class="fup-stats cws-stats">' + [['Số lần', num(r.n)], ['Số mã', num(r.syms)], ['Lần giữa', '<i class="' + cls(r.med) + '">' + pct(r.med) + '</i>'], ['10% lần xấu nhất', '<i class="' + cls(r.p10) + '">từ ' + pct(r.p10, 0) + '</i>'], ['10% lần tốt nhất', '<i class="' + cls(r.p90) + '">từ ' + pct(r.p90, 0) + '</i>'],
        ['Nửa đầu | nửa sau', '<i class="' + cls(r.half[0]) + '">' + pct(r.half[0]) + '</i> | <i class="' + cls(r.half[1]) + '">' + pct(r.half[1]) + '</i>']].map((x) => '<div><span class="dim">' + x[0] + '</span><b>' + x[1] + '</b></div>').join('') + '</div>';
    const h = C.hist(r.rets), lab = (x) => (x.to === Infinity ? 'Trên ' + num(x.from * 100) + '%' : x.from === -1 ? 'Dưới ' + num(x.to * 100).replace('-', '−') + '%' : num(x.from * 100).replace('-', '−') + '% đến ' + num(x.to * 100).replace('-', '−') + '%');
    const o = { h: 190, xs: h.map((x) => x.from), series: [{ type: 'bar', ys: h.map((x) => (r.n ? x.n / r.n * 100 : 0)), clsOf: (y, i) => (h[i].from >= -1e-9 ? 'mch-up' : 'mch-down') }], xFmt: (x, i) => (i === 0 ? '<−60%' : i === h.length - 1 ? '>60%' : num(x * 100).replace('-', '−') + '%'), yFmt: (y) => num(y) + '%',
      label: 'Phân bố lãi lỗ mỗi lần mua', empty: 'Chưa có số liệu.', tip: (i) => '<b>' + lab(h[i]) + '</b><span>' + num(h[i].n) + ' lần (' + num(h[i].n / (r.n || 1) * 100, 1) + '%)</span>' };
    if (chart) chart.update(o); else chart = VST.miniChart($('cws-chart'), o);
    $('cws-note').textContent = isFinite(from) ? 'Tín hiệu từ ' + date(from) + ' đến ' + date(to) + ', ' + set.count + ' mã đang niêm yết (không có mã đã đáo hạn). Mua giá mở cửa phiên sau cộng 10 đồng, bán giá đóng cửa, đã trừ phí và thuế. Một giai đoạn ngắn chưa nói được cho mọi thị trường.' : '';

    $('cws-body').innerHTML = tab.map((t) => '<tr class="cws-gh"><th colspan="6">' + t.label + '</th></tr>' + t.rows.map((g) => '<tr tabindex="0" data-id="' + t.id + '" data-g="' + g.id + '" aria-selected="' + (f.pick[t.id] === g.id) + '" class="' + (f.pick[t.id] === g.id ? 'is-on' : '') + '"><td>' + g.label + '</td><td class="num">' + num(g.r.n) + '</td><td class="num ' + cls(g.r.avg) + '"><b>' + pct(g.r.avg) + '</b></td><td class="num">' + (g.r.win == null ? '—' : num(g.r.win * 100) + '%') + '</td><td class="num ' + cls(g.r.excess) + '">' + pct(g.r.excess) + '</td><td>' + vtag(g.v) + '</td></tr>').join('')).join('');
    const now = C.today(set, f.pick, f.min * 1e6);
    $('cws-today-h').textContent = 'Đạt điều kiện ở phiên ' + date(set.session).slice(0, 5) + ': ' + now.length + ' mã';
    $('cws-today').innerHTML = !picked().length ? '<p class="cwp-hint">Chọn ít nhất một điều kiện để xem các mã đang đạt.</p>' : !now.length ? '<p class="cwp-hint">Không có mã nào.</p>' :
      now.slice(0, 24).map((x) => '<button type="button" class="chip cws-chip" data-cw="' + x.sym + '" title="Thanh khoản trung bình ' + money(x.avgValue) + ' mỗi phiên, còn ' + x.days + ' ngày"><b>' + x.sym + '</b> ' + num(x.price) + '</button>').join('') + (now.length > 24 ? '<span class="dim">và ' + (now.length - 24) + ' mã khác</span>' : '');
  }
  return { show: function () { visible = true; if (!set) load(); else render(); }, hide: function () { visible = false; }, reload: function () { set = null; if (visible) load(); } };
};
