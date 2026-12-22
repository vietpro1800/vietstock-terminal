// Trang Chứng quyền & Phái sinh: tab "Chiến lược phái sinh" – chạy các chiến lược của web trên VN30F1M với 1 hợp đồng. Tính ở VST.futuresLab, biểu đồ VST.miniChart.
// Nạp indicators.js, backtest.js, futures-lab.js khi mở tab lần đầu. VST.futuresLabPage({ source, status, line }) → { show(), hide(), refresh() }
VST.futuresLabPage = function (ctx) {
  const D = VST.config.derivatives, $ = (id) => document.getElementById(id), esc = VST.escapeHtml, STORE = 'vst.futures.lab.v1';
  const DIRS = [['both', 'Mua và bán'], ['long', 'Chỉ mua'], ['short', 'Chỉ bán']], STOPS = [0, 0.01, 0.015, 0.02, 0.03], YEARS = [[0, 'Toàn bộ'], [5, '5 năm'], [3, '3 năm'], [2, '2 năm']];
  let p = {}; try { p = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { p = {}; }
  const f = { dir: DIRS.some((x) => x[0] === p.dir) ? p.dir : 'both', stop: STOPS.indexOf(p.stop) >= 0 ? p.stop : 0, years: YEARS.some((x) => x[0] === p.years) ? p.years : 5, slip: p.slip >= 0 && p.slip !== null && isFinite(p.slip) ? +p.slip : 0.2, id: p.id || '' };
  let data = null, out = null, busy = false, visible = false, chart = null, run = 0;

  const nf = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
  const num = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('vi-VN', nf(d || 0)));
  const sg = (v, d) => (v == null || !isFinite(v) ? '—' : (Math.abs(v) < 0.5 * Math.pow(10, -(d || 0)) ? '' : v > 0 ? '+' : '−') + num(Math.abs(v), d));
  const cls = (v) => (v == null ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');
  const dm = (t) => { const d = new Date((t + 25200) * 1000), q = (n) => String(n).padStart(2, '0'); return q(d.getUTCDate()) + '/' + q(d.getUTCMonth() + 1) + '/' + String(d.getUTCFullYear()).slice(2); };
  const VT = { edge: 'itm', weak: 'atm', none: 'otm', few: 'na' }, vtag = (v) => '<span class="cwp-st cwp-st-' + VT[v.id] + '">' + v.text + '</span>';
  const POS = (r) => (r.next === 'long' ? ['Mua phiên tới', 'itm'] : r.next === 'short' ? ['Bán phiên tới', 'otm'] : r.next === 'close' ? ['Đóng phiên tới', 'atm'] : r.pos > 0 ? ['Đang giữ mua', 'up'] : r.pos < 0 ? ['Đang giữ bán', 'down'] : ['Đứng ngoài', 'dim']);
  const ptag = (r) => { const x = POS(r); return x[1] === 'up' || x[1] === 'down' || x[1] === 'dim' ? '<span class="' + x[1] + '">' + x[0] + '</span>' : '<span class="cwp-st cwp-st-' + x[1] + '">' + x[0] + '</span>'; };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(f)); } catch (e) { /* bỏ qua */ } };
  // Chi phí mỗi chiều theo điểm: phí + thuế trên ký quỹ + trượt giá.
  const cost = () => { const px = data ? data.f1[data.f1.length - 1].close : 1700; return D.feePerContract / D.multiplier + px * D.margin / 2 * D.taxRate + f.slip; };

  const sel = (k, l, a) => '<label class="cwp-f"><span>' + l + '</span><select class="input" data-k="' + k + '">' + a.map((x) => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select></label>';
  $('fsl-form').innerHTML = sel('dir', 'Chiều', DIRS) + sel('years', 'Thời gian', YEARS) + sel('stop', 'Cắt lỗ', STOPS.map((x) => [x, x ? num(x * 100, x * 100 % 1 ? 1 : 0) + '% theo giá' : 'Không'])) + '<label class="cwp-f"><span>Trượt giá (điểm/chiều)</span><input class="input" type="number" inputmode="decimal" min="0" step="0.1" data-k="slip"></label>';
  $('fsl-form').querySelectorAll('[data-k]').forEach((i) => { i.value = f[i.dataset.k]; });
  $('fsl-form').addEventListener('change', function (e) { const k = e.target.dataset.k; if (!k) return; if (k === 'dir') f.dir = e.target.value; else { const v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v) || v < 0) return; f[k] = v; } save(); if (data) compute(); });
  const pickRow = (e) => { const r = e.target.closest('[data-id]'); if (!r) return; f.id = r.dataset.id; save(); paint(); };
  $('fsl-body').addEventListener('click', pickRow);
  $('fsl-body').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-id]')) { e.preventDefault(); const id = e.target.closest('[data-id]').dataset.id; pickRow(e); const n = $('fsl-body').querySelector('[data-id="' + id + '"]'); if (n) n.focus(); } });

  function need(file, has) {
    if (has()) return Promise.resolve();
    const me = document.querySelector('script[src*="js/warrants-page.js"]'), v = me ? (/\?.*$/.exec(me.getAttribute('src')) || [''])[0] : '';
    return new Promise(function (ok, no) { const s = document.createElement('script'); s.src = 'js/' + file + v; s.onload = () => (has() ? ok() : no(new Error('script'))); s.onerror = () => no(new Error('script')); document.head.appendChild(s); });
  }
  const say = (t, c) => { $('fsl-sum').innerHTML = '<p class="state-msg ' + (c || 'is-loading') + '">' + t + '</p>'; };

  async function load() {
    if (busy) return; busy = true;
    say('Đang tải lịch sử giá phái sinh…'); if (visible) ctx.status('loading', 'Đang tải…');
    try {
      await need('indicators.js', () => !!VST.indicators); await need('backtest.js', () => !!(VST.backtest && VST.backtest.STRATEGIES)); await need('futures-lab.js', () => !!VST.futuresLab);
      const syms = ['VN30F1M', 'VN30F2M', 'VN30', 'VNINDEX'], r = await ctx.source.getHistoryBatch(syms, { label: 'Ngày', resolution: 'D', days: 3400 });
      if (!r.VN30F1M.bars || r.VN30F1M.bars.length < 320) throw r.VN30F1M.error || new Error('short');
      data = { f1: r.VN30F1M.bars, f2: r.VN30F2M.bars || [], vn30: r.VN30.bars || [], vnindex: r.VNINDEX.bars || [] };
      if (visible) ctx.status('ok', 'Phiên ' + dm(data.f1[data.f1.length - 1].time).slice(0, 5));
      await compute();
    } catch (e) {
      say(((e && e.name === 'DataError' && e.message) || 'Chưa tải được dữ liệu để chạy chiến lược.') + ' <button type="button" class="btn btn-sm" id="fsl-retry">Thử lại</button>', 'is-error');
      $('fsl-retry').addEventListener('click', load); if (visible) ctx.status('error', 'Lỗi tải phái sinh');
    } finally { busy = false; }
  }
  async function compute() {
    const my = ++run, b = VST.futuresLab.builder(data, { dir: f.dir, cost: cost(), stop: f.stop, years: f.years }); let t = Date.now();
    while (!b.next()) { if (Date.now() - t > 40) { say('Đang chạy chiến lược ' + Math.round(b.progress() * 100) + '%'); await new Promise((ok) => setTimeout(ok, 0)); if (my !== run) return; t = Date.now(); } }
    out = b.result(); paint();
  }

  function paint() {
    if (!out) return;
    const rows = out.rows, good = rows.filter((r) => r.v.id === 'edge'), vote = good.reduce((a, r) => { const s = r.res.next ? (r.res.next === 'long' ? 1 : r.res.next === 'short' ? -1 : 0) : r.res.pos; a[s > 0 ? 0 : s < 0 ? 1 : 2]++; return a; }, [0, 0, 0]);
    if (!rows.some((r) => r.id === f.id)) f.id = rows[0].id;
    $('fsl-sum').innerHTML = '<p class="cwk-lead">' + (good.length ? '<b>' + good.length + '/' + rows.length + '</b> chiến lược có lợi thế cả trước và gần đây. Theo nhóm này, phiên tới: ' + (vote[0] ? '<b class="up">' + vote[0] + ' nghiêng mua</b>' : '') + (vote[0] && vote[1] ? ', ' : '') + (vote[1] ? '<b class="down">' + vote[1] + ' nghiêng bán</b>' : '') + (vote[2] ? (vote[0] || vote[1] ? ', ' : '') + vote[2] + ' đứng ngoài' : '') + '.'
      : '<b>Không chiến lược nào</b> có lợi thế rõ ở cả hai giai đoạn với thiết lập này.') + ' Luôn giữ mua trong cùng thời gian: <b class="' + cls(out.hold.all.points) + '">' + sg(out.hold.all.points, 0) + ' điểm</b>.</p>';
    $('fsl-body').innerHTML = rows.map((r) => '<tr tabindex="0" data-id="' + r.id + '" class="' + (r.id === f.id ? 'is-on' : '') + '" aria-selected="' + (r.id === f.id) + '"><td class="fsl-name">' + r.no + '. ' + esc(r.name) + '</td><td class="num ' + cls(r.all.points) + '"><b>' + sg(r.all.points, 0) + '</b></td><td class="num">' + num(r.all.sharpe, 2) + '</td><td class="num">' + num(r.all.dd) + '</td><td class="num">' + num(r.all.trades) + '</td><td class="num">' + (r.all.win == null ? '—' : num(r.all.win * 100) + '%') + '</td><td class="num ' + cls(r.b.points) + '">' + sg(r.b.points, 0) + '</td><td>' + ptag(r.res) + '</td><td>' + vtag(r.v) + '</td></tr>').join('');
    detail(rows.find((r) => r.id === f.id));
  }

  function detail(r) {
    const B = out.bars, cum = (pnl) => { let e = 0; return pnl.map((x) => (e += x)); }, a = cum(r.res.pnl.slice(out.start)), h = cum(out.hold.res.pnl.slice(out.start)), n = a.length, step = Math.ceil(n / 260), ix = []; for (let i = n - 1; i >= 0; i -= step) ix.unshift(i);
    $('fsl-title').textContent = r.no + '. ' + r.name; $('fsl-desc').textContent = r.desc;
    const cell = (l, v) => '<div><span>' + l + '</span><b>' + v + '</b></div>', pts = (v, d) => '<i class="' + cls(v) + '">' + sg(v, d || 0) + '</i>';
    $('fsl-stats').innerHTML = cell('Mỗi năm', pts(r.all.perYear)) + cell('70% đầu', pts(r.a.points)) + cell('30% cuối', pts(r.b.points)) + cell('Mỗi lệnh', pts(r.all.avg, 1)) + cell('Lãi / lỗ', num(r.all.pf, 2)) + cell('Tiền mỗi năm (1 HĐ)', '<i class="' + cls(r.all.perYear) + '">' + sg(r.all.perYear * D.multiplier / 1e6, 1) + ' tr</i>');
    const o = { h: 230, xs: ix.map((i) => B[out.start + i].time), series: [{ type: 'line', cls: 'mch-c', ys: ix.map((i) => h[i]) }, { type: 'line', cls: 'mch-a', area: true, ys: ix.map((i) => a[i]) }], hlines: [{ y: 0, cls: 'mch-dim' }], vlines: [{ x: B[ix.reduce((m, i) => (Math.abs(out.start + i - out.split) < Math.abs(m - out.split) ? out.start + i : m), 0)].time, label: '30% cuối', cls: 'mch-dim' }],
      xFmt: (t) => dm(t).slice(3), yFmt: (v) => num(v), label: 'Điểm cộng dồn', tip: (k) => '<b>' + dm(B[out.start + ix[k]].time) + '</b><span>Chiến lược <i class="' + cls(a[ix[k]]) + '">' + sg(a[ix[k]], 0) + '</i></span><span>Giữ mua <i class="' + cls(h[ix[k]]) + '">' + sg(h[ix[k]], 0) + '</i></span>' };
    if (chart) chart.update(o); else chart = VST.miniChart($('fsl-chart'), o);
    const raw = data.f1, last = r.res.pos ? '<tr><td>' + (r.res.pos > 0 ? '<span class="up">Mua</span>' : '<span class="down">Bán</span>') + '</td><td>' + dm(B[r.res.since].time) + '</td><td class="dim">Đang giữ</td><td class="num">' + num(raw[r.res.since].open, 1) + '</td><td class="num">' + num(raw[raw.length - 1].close, 1) + '</td><td class="num ' + cls(r.res.pos * (B[B.length - 1].close - r.res.entry)) + '">' + sg(r.res.pos * (B[B.length - 1].close - r.res.entry), 1) + '</td></tr>' : '';
    $('fsl-trades').innerHTML = last + r.res.trades.slice(-40).reverse().map((t) => '<tr><td>' + (t.side === 'long' ? '<span class="up">Mua</span>' : '<span class="down">Bán</span>') + '</td><td>' + dm(B[t.i].time) + '</td><td>' + dm(B[t.j].time) + (t.reason === 'stop' ? ' <span class="dim">cắt lỗ</span>' : '') + '</td><td class="num">' + num(raw[t.i].open, 1) + '</td><td class="num">' + num(raw[t.j].open, 1) + '</td><td class="num ' + cls(t.points) + '">' + sg(t.points, 1) + '</td></tr>').join('') || '<tr><td colspan="6" class="dim center">Chưa có lệnh nào.</td></tr>';
  }

  return {
    show: function () { visible = true; ctx.line('Chạy các chiến lược của web trên VN30F1M, mỗi lần 1 hợp đồng, tính bằng điểm sau phí, thuế và trượt giá.'); if (!data) load(); else { ctx.status('ok', 'Phiên ' + dm(data.f1[data.f1.length - 1].time).slice(0, 5)); paint(); } },
    hide: function () { visible = false; }, refresh: function () { data = null; out = null; load(); },
  };
};
