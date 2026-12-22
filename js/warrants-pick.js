// Trang Chứng quyền & Phái sinh: tab "Chọn theo nhận định" và hộp So sánh nhiều chứng quyền. Tính ở VST.warrants.pick, biểu đồ VST.miniChart.
// VST.warrantsPick({ rows: () => [dòng đã analyze], cfg, open: (mã) => mở hộp chi tiết, notice }) → { show(), update(), addCompare(mã), has(mã) }
VST.warrantsPick = function (ctx) {
  const W = VST.warrants, cfg = ctx.cfg, $ = (id) => document.getElementById(id);
  const STORE = 'vst.warrants.pick.v1', MAX = 4, COLORS = ['mch-a', 'mch-b', 'mch-e', 'mch-f'];
  let p = {}; try { p = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { p = {}; }
  const f = { under: p.under || '', move: isFinite(p.move) && p.move !== null ? +p.move : 10, after: p.after > 0 ? +p.after : 30, cap: p.cap > 0 ? +p.cap : 20, min: p.min >= 0 && p.min !== null ? +p.min : 50 };
  let cmp = [], chart = null, cmpChart = null, visible = false, list = [], view = 'win';

  const nf = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
  const num = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('vi-VN', nf(d || 0)));
  const pct = (v, d) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, d || 0) + '%');
  const cls = (v) => (v == null ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');
  const money = (v) => { const a = Math.abs(v), s = v > 0 ? '+' : v < 0 ? '−' : ''; return s + (a >= 1e9 ? num(a / 1e9, 2) + ' tỷ' : num(a / 1e6, 1) + ' tr'); };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(f)); } catch (e) { /* bỏ qua */ } };

  $('cwk-form').addEventListener('input', function (e) {
    const k = e.target.dataset.k; if (!k) return;
    if (k === 'under') f.under = e.target.value; else { const v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v)) return; f[k] = v; }
    if (k === 'moveR') { f.move = +e.target.value; delete f.moveR; $('cwk-form').querySelector('[data-k="move"]').value = f.move; }
    if (k === 'move') $('cwk-form').querySelector('[data-k="moveR"]').value = f.move;
    save(); render();
  });
  $('cwk-view').addEventListener('click', function (e) { const b = e.target.closest('[data-view]'); if (!b) return; view = b.dataset.view; paintView(); if (chart) { chart.destroy(); chart = null; } render(); });
  function paintView() { $('cwk-view').querySelectorAll('button').forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }); }
  paintView();
  $('cwk-body').addEventListener('click', function (e) {
    const c = e.target.closest('[data-add]'); if (c) { toggle(c.dataset.add); return; }
    const r = e.target.closest('[data-cw]'); if (r) ctx.open(r.dataset.cw);
  });
  $('cwk-tray').addEventListener('click', function (e) {
    const x = e.target.closest('[data-del]'); if (x) { toggle(x.dataset.del); return; }
    if (e.target.closest('[data-go]')) openCompare();
    if (e.target.closest('[data-clear]')) { cmp = []; tray(); render(); }
  });
  $('cwp-compare').addEventListener('click', function (e) { const o = e.target.closest('[data-cw]'); if (o) { this.close(); ctx.open(o.dataset.cw); } });
  $('cwp-compare').addEventListener('close', function () { if (cmpChart) { cmpChart.destroy(); cmpChart = null; } });

  function show() { visible = true; update(); }
  function update() {
    const rows = ctx.rows(), cnt = {};
    rows.forEach((r) => { if (r.S) cnt[r.under] = (cnt[r.under] || 0) + 1; });
    const keys = Object.keys(cnt).sort(), sel = $('cwk-form').querySelector('[data-k="under"]');
    if (keys.length && !cnt[f.under]) { const g = W.byGroup(rows, 'under')[0]; f.under = g ? g.key : keys[0]; }
    if (sel.options.length !== keys.length) sel.innerHTML = keys.map((k) => '<option value="' + k + '">' + k + ' (' + cnt[k] + ' mã)</option>').join('');
    sel.value = f.under;
    ['move', 'after', 'cap', 'min'].forEach((k) => { const i = $('cwk-form').querySelector('[data-k="' + k + '"]'); if (document.activeElement !== i) i.value = f[k]; });
    $('cwk-form').querySelector('[data-k="moveR"]').value = f.move;
    if (visible) render();
  }

  function render() {
    const rows = ctx.rows(), base = rows.find((r) => r.under === f.under && r.S > 0);
    if (!base) { $('cwk-sum').innerHTML = '<p class="state-msg is-loading">Đang tải giá cổ phiếu cơ sở…</p>'; return; }
    const S = base.S, target = S * (1 + f.move / 100);
    const anyPrice = rows.some((r) => r.under === f.under && r.price != null);
    list = W.pick(rows, { under: f.under, target: target, after: Math.round(f.after), r: cfg.rate, fee: cfg.fee, tax: cfg.tax, valueMin: f.min * 1e6 });
    const best = list[0], cap = f.cap * 1e6;
    $('cwk-form').querySelector('#cwk-target').textContent = f.under + ' từ ' + num(S) + (f.move >= 0 ? ' lên ' : ' xuống ') + num(target) + ' đồng';
    $('cwk-sum').innerHTML = !list.length ? '<p class="state-msg is-empty">' + (anyPrice ? 'Không có chứng quyền ' + f.under + ' nào còn giao dịch sau ' + f.after + ' ngày và đủ thanh khoản. Giảm số ngày hoặc mức thanh khoản tối thiểu.' : 'Đang tải giá chứng quyền ' + f.under + '…') + '</p>'
      : best.win <= 0 ? '<p class="cwk-lead">Với nhận định này <b>không mã nào có lãi</b>: ' + f.under + ' cần đi xa hơn hoặc nhanh hơn mới bù được giá trị thời gian. Mã lỗ ít nhất là <b>' + best.row.sym + '</b> (' + pct(best.win) + ').</p>'
        : '<p class="cwk-lead">Nếu đúng, <b>' + best.row.sym + '</b> lời nhiều nhất: ' + num(f.cap) + ' triệu đồng thành <b class="up">' + money(cap * (1 + best.win)).replace('+', '') + '</b> (' + pct(best.win) + '). Nếu ' + f.under + ' đứng yên thì ' + (best.flat < 0 ? 'mất ' + pct(best.flat).replace('−', '') : 'vẫn lời ' + pct(best.flat)) + '. Mua thẳng cổ phiếu lời ' + pct(f.move / 100) + '.</p>';
    $('cwk-body').innerHTML = list.map((x) => { const r = x.row; return '<tr data-cw="' + r.sym + '" tabindex="0"><td><b class="sym">' + r.sym + '</b><small class="dim">' + r.issuer + '</small></td><td class="num">' + num(r.price) + '</td><td class="num">' + num(x.est) + '</td><td class="num ' + cls(x.win) + '"><b>' + pct(x.win) + '</b></td><td class="num ' + cls(x.flat) + '">' + pct(x.flat) + '</td><td class="num ' + cls(x.down) + '">' + pct(x.down) + '</td><td class="num">' + (x.ratio == null ? '—' : num(x.ratio, 1)) + '</td><td class="num">' + num(x.need) + '</td><td class="num">' + r.days + '</td><td class="num">' + (r.avgValue || r.value ? money(r.avgValue || r.value).replace('+', '') : '—') + '</td><td><button type="button" class="cwp-star" data-add="' + r.sym + '" aria-pressed="' + has(r.sym) + '" title="' + (has(r.sym) ? 'Bỏ khỏi so sánh' : 'Thêm vào so sánh (tối đa 4 mã)') + '">' + (has(r.sym) ? '✓' : '+') + '</button></td></tr>'; }).join('');
    const o = view === 'iv' ? ivChart(rows) : winChart();
    $('cwk-hint').textContent = view === 'iv' ? 'Mỗi chấm là một chứng quyền ' + f.under + '. Đường nét là mức chung; chấm xanh dưới đường là mã rẻ hơn các mã cùng cổ phiếu, chấm đỏ trên đường là mã đắt hơn (lệch từ 10% giá).' : 'Giả định biến động ngụ ý giữ nguyên, đã trừ phí mua bán và thuế. Chấm càng cao và càng về bên phải càng tốt.';
    if (chart) chart.update(o); else chart = VST.miniChart($('cwk-chart'), o);
  }

  function winChart() {
    const dots = list.slice().sort((a, b) => a.flat - b.flat), top = list.slice(0, 3).map((x) => x.row.sym);
    return { h: 260, num: true, xs: dots.map((x) => x.flat * 100), series: [{ type: 'dot', ys: dots.map((x) => x.win * 100), clsOf: (v, i) => (top.indexOf(dots[i].row.sym) >= 0 ? 'mch-dot-a' : 'mch-dot'), text: (i) => (top.indexOf(dots[i].row.sym) >= 0 ? dots[i].row.sym : '') }], hlines: [{ y: 0, cls: 'mch-dim' }],
      xFmt: (v) => num(v) + '%', yFmt: (v) => num(v) + '%', label: 'Lãi nếu đúng so với lỗ nếu đứng yên', empty: 'Chưa có mã phù hợp.', tip: (i) => '<b>' + dots[i].row.sym + '</b><span>Nếu đúng <i class="' + cls(dots[i].win) + '">' + pct(dots[i].win) + '</i></span><span>Nếu đứng yên <i class="' + cls(dots[i].flat) + '">' + pct(dots[i].flat) + '</i></span>' };
  }
  // Biến động ngụ ý theo giá thực hiện: mã nào rẻ, mã nào đắt so với các mã cùng cơ sở.
  function ivChart(rows) {
    const a = rows.filter((r) => r.under === f.under && r.peer != null).sort((x, y) => x.strike - y.strike), ext = a.slice().sort((x, y) => x.peer - y.peer), mark = ext.filter((r) => r.peer <= -0.1).slice(0, 3).concat(ext.filter((r) => r.peer >= 0.1).slice(-2)).map((r) => r.sym);
    return { h: 260, num: true, xs: a.map((r) => (r.strike / r.S - 1) * 100), vlines: [{ x: 0, label: 'Giá hiện tại', cls: 'mch-dim' }],
      series: [{ type: 'line', cls: 'mch-a', ys: a.map((r) => r.peerIv * 100) }, { type: 'dot', ys: a.map((r) => r.iv * 100), clsOf: (v, i) => (a[i].peer <= -0.1 ? 'mch-up' : a[i].peer >= 0.1 ? 'mch-down' : 'mch-dot'), text: (i) => (mark.indexOf(a[i].sym) >= 0 ? a[i].sym : '') }],
      xFmt: (v) => pct(v / 100), yFmt: (v) => num(v) + '%', label: 'Biến động ngụ ý theo giá thực hiện', empty: 'Cần ít nhất 6 chứng quyền có giá.', tip: (i) => '<b>' + a[i].sym + '</b><span>Giá thực hiện ' + num(a[i].strike) + '</span><span>Biến động ngụ ý ' + num(a[i].iv * 100) + '%</span><span>So cùng cơ sở <i class="' + cls(-a[i].peer) + '">' + pct(a[i].peer) + '</i></span>' };
  }

  // ---------- So sánh ----------
  function has(sym) { return cmp.indexOf(sym) >= 0; }
  function toggle(sym) {
    if (has(sym)) cmp = cmp.filter((s) => s !== sym);
    else if (cmp.length >= MAX) { ctx.notice('So sánh tối đa ' + MAX + ' chứng quyền. Bỏ bớt một mã rồi thêm lại.'); return false; }
    else cmp.push(sym);
    tray(); if (visible) render(); return true;
  }
  function tray() {
    const t = $('cwk-tray'); t.hidden = !cmp.length;
    t.innerHTML = '<span class="dim">So sánh</span>' + cmp.map((s) => '<span class="cwp-chip cwp-st-na">' + s + ' <button type="button" class="cwk-x" data-del="' + s + '" aria-label="Bỏ ' + s + '">×</button></span>').join('') + '<button type="button" class="btn btn-sm btn-primary" data-go' + (cmp.length < 2 ? ' disabled title="Chọn ít nhất 2 mã"' : '') + '>Xem</button><button type="button" class="btn btn-sm" data-clear>Xóa</button>';
  }
  function openCompare() {
    const rs = cmp.map((s) => ctx.rows().find((r) => r.sym === s)).filter(Boolean); if (rs.length < 2) return;
    const LINES = [['Giá', (r) => num(r.price) + ' đ'], ['Cơ sở', (r) => r.under + ' ' + num(r.S)], ['Tổ chức phát hành', (r) => W.ISSUERS[r.issuer] || r.issuer], ['Giá thực hiện', (r) => num(r.strike)], ['Tỷ lệ', (r) => num(r.ratio, r.ratio % 1 ? 2 : 0) + ':1'],
      ['Ngày còn', (r) => r.days, (r) => r.days, 1], ['Trạng thái', (r) => W.STATE[r.state] || '—'], ['Hòa vốn', (r) => num(r.breakeven)], ['Cần tăng', (r) => pct(r.toBreakeven, 1), (r) => r.toBreakeven, -1], ['Đòn bẩy hiệu dụng', (r) => num(r.effLev, 1) + ' lần', (r) => r.effLev, 1],
      ['Biến động ngụ ý', (r) => (r.ivWeak ? '≤ ' : '') + pct(r.iv).replace('+', ''), (r) => (r.ivWeak ? null : r.iv), -1], ['So mã cùng cơ sở', (r) => pct(r.peer), (r) => r.peer, -1], ['So lý thuyết', (r) => (r.ivWeak ? '—' : pct(r.diff)), (r) => (r.ivWeak ? null : r.diff), -1], ['Mất mỗi ngày', (r) => (r.ivWeak ? '—' : pct(r.thetaPct, 1)), (r) => (r.ivWeak ? null : r.thetaPct), 1], ['Xác suất hòa vốn', (r) => pct(r.probBe).replace('+', ''), (r) => r.probBe, 1], ['Giá trị giao dịch', (r) => (r.value ? money(r.value).replace('+', '') : '0'), (r) => r.value, 1]];
    const same = rs.every((r) => r.under === rs[0].under);
    $('cwp-compare').innerHTML = '<div class="cwd-head"><h2 id="cwc-title">So sánh chứng quyền</h2><button type="button" class="cwd-x" data-close aria-label="Đóng">×</button></div><div class="cwd-pad"><div class="table-scroll"><table class="board cwc-table"><thead><tr><th></th>' + rs.map((r, i) => '<th class="num"><button type="button" class="cwp-link cwc-k ' + COLORS[i] + '" data-cw="' + r.sym + '">' + r.sym + '</button></th>').join('') + '</tr></thead><tbody>' +
      LINES.map(function (l) { let b = null; if (l[2]) { const v = rs.map(l[2]).filter((x) => x != null && isFinite(x)); if (v.length > 1) b = l[3] > 0 ? Math.max.apply(null, v) : Math.min.apply(null, v); } return '<tr><td>' + l[0] + '</td>' + rs.map((r) => '<td class="num' + (b != null && l[2](r) === b ? ' cwc-best' : '') + '">' + l[1](r) + '</td>').join('') + '</tr>'; }).join('') +
      '</tbody></table></div><h3>' + (same ? 'Lãi lỗ khi đáo hạn theo giá ' + rs[0].under : 'Lãi lỗ khi đáo hạn theo % thay đổi của cổ phiếu cơ sở') + '</h3><div id="cwc-chart"></div><p class="mch-legend">' + rs.map((r, i) => '<span class="' + COLORS[i] + '">' + r.sym + '</span>').join('') + '</p><p class="cwp-hint">Ô tô màu là mã tốt nhất ở dòng đó. Đường lãi lỗ tính theo giá mua hiện tại, chưa trừ phí.</p></div>';
    $('cwp-compare').showModal();
    const moves = []; for (let m = -30; m <= 40; m += 1) moves.push(m);
    const pnl = rs.map((r) => moves.map((m) => (r.price > 0 ? Math.max(0, (r.type === 'P' ? -1 : 1) * (r.S * (1 + m / 100) - r.strike)) / r.ratio / r.price - 1 : null)));
    cmpChart = VST.miniChart($('cwc-chart'), { h: 250, num: true, xs: same ? moves.map((m) => rs[0].S * (1 + m / 100) / 1000) : moves, series: pnl.map((a, i) => ({ type: 'line', cls: COLORS[i], ys: a.map((v) => (v == null ? null : Math.min(v, 5) * 100)) })), hlines: [{ y: 0, cls: 'mch-dim' }], vlines: [{ x: same ? rs[0].S / 1000 : 0, label: 'Hiện tại', cls: 'mch-dim' }],
      xFmt: (v) => (same ? num(v, v % 1 ? 1 : 0) : num(v) + '%'), yFmt: (v) => num(v) + '%', label: 'So sánh lãi lỗ', tip: (i) => '<b>' + (same ? rs[0].under + ' ' + num(rs[0].S * (1 + moves[i] / 100)) : 'Cơ sở') + ' (' + pct(moves[i] / 100) + ')</b>' + rs.map((r, k) => '<span>' + r.sym + ' <i class="' + cls(pnl[k][i]) + '">' + pct(pnl[k][i]) + '</i></span>').join('') });
  }
  return { show: show, hide: function () { visible = false; }, update: update, toggle: toggle, has: has };
};
