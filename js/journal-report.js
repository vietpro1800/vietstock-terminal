// Báo cáo giao dịch 1 trang từ Nhật ký lệnh (nút "Báo cáo PDF" ở tab Thống kê) — hàm thuần, chạy được trong Node.
// Dùng khung xem / in của js/symbol-report-view.js và css/symbol-report.css (lớp srp, hd, tx, bx, wt).
// build({ period, capital, stats (VST.journal.stats), curve (VST.journal.curve), monthly, groups (theo chiến lược), trades, open: [{ p, m }],
//   reading: [câu], notes: [{ date, text }] (ghi chú phiên trong kỳ, mới trước), created }) → r | null (chưa có lệnh đã chốt và không có vị thế đang nắm); render(r, { logo }) → HTML.
window.VST = window.VST || {};

(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
  const pc = (v, d) => (v == null || !isFinite(v) ? '–' : sgn(v) + nf(Math.abs(v) * 100, d == null ? 1 : d) + '%');
  const rate = (v) => (v == null || !isFinite(v) ? '–' : nf(v * 100, 0) + '%');
  const tr = (v) => (v == null || !isFinite(v) ? '–' : sgn(v) + nf(Math.abs(v) / 1e6, Math.abs(v) >= 1e9 ? 0 : 2) + ' tr');
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
  const day = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '–');

  const NOTES = 8, NOTE_LEN = 400;
  function build(d) {
    if (!d) return null;
    const trades = (d.trades || []).slice(), open = d.open || [];
    if (!trades.length && !open.length) return null;
    const s = d.stats || {}, c = d.curve || { total: 0, dd: {} };
    const best = trades.slice().sort((a, b) => b.pnl - a.pnl).filter((t) => t.pnl > 0).slice(0, 5);
    const worst = trades.slice().sort((a, b) => a.pnl - b.pnl).filter((t) => t.pnl < 0).slice(0, 5);
    const openPnl = open.reduce((a, x) => a + (x.m ? x.m.pnl : 0), 0);
    const created = d.created || Math.floor(Date.now() / 1000);
    return { period: d.period || 'Tất cả', capital: d.capital || 0, s: s, c: c, monthly: (d.monthly || []).slice(-12), groups: (d.groups || []).slice(0, 8),
      best: best, worst: worst, open: open, openPnl: openPnl, reading: (d.reading || []).slice(0, 6), notes: (d.notes || []).filter((x) => x && x.date && x.text).slice(0, NOTES), n: trades.length, date: created, created: created };
  }

  function kv(l, v, c) { return '<div><dt>' + l + '</dt><dd class="' + (c || '') + '">' + v + '</dd></div>'; }

  function render(r, o) {
    o = o || {};
    const s = r.s, c = r.c, cap = r.capital;
    const dt = (t) => { const x = new Date((t + 7 * 3600) * 1000); return String(x.getUTCDate()).padStart(2, '0') + '/' + String(x.getUTCMonth() + 1).padStart(2, '0') + '/' + x.getUTCFullYear(); };
    const tradeRows = (list) => list.map((t) => '<tr><td><b>' + esc(t.sym) + '</b></td><td>' + day(t.openDate) + '</td><td>' + day(t.closeDate) + '</td><td class="n">' + nf(t.sess, 0) + '</td><td class="n ' + cls(t.pnl) + '">' + tr(t.pnl) + '</td><td class="n ' + cls(t.pnl) + '">' + pc(t.pct) + '</td><td>' + esc((t.setup || '').slice(0, 28)) + '</td></tr>').join('');
    const tradeTable = (title, list) => '<section class="bx"><h2>' + title + '</h2>' + (list.length ? '<table class="wt jr-t"><thead><tr><th>Mã</th><th>Vào</th><th>Ra</th><th class="n">Phiên</th><th class="n">Lãi lỗ</th><th class="n">%</th><th>Chiến lược</th></tr></thead><tbody>' + tradeRows(list) + '</tbody></table>' : '<p class="jr-none">Không có.</p>') + '</section>';
    let h = '<article class="srp jr">' +
      '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Báo cáo giao dịch · ' + esc(r.period) + '</span></div><div class="dt">Lập ngày ' + dt(r.created) + '</div></header>';
    if (r.reading.length) h += '<section class="tx"><div class="main ' + (c.total > 0 ? 'pos' : c.total < 0 ? 'neg' : '') + '"><h2>Nhận xét</h2><p>' + r.reading.map(esc).join(' ') + '</p></div></section>';
    h += '<dl class="kv jr-kv">' + kv('Lãi lỗ đã chốt', tr(c.total) + (cap ? ' <small>' + pc(c.total / cap) + ' vốn</small>' : ''), cls(c.total)) + kv('Lệnh đã đóng', nf(r.n, 0)) +
      kv('Tỷ lệ thắng', s.n ? rate(s.winRate) : '–') + kv('Lãi TB / lỗ TB', (s.avgWinPct == null ? '–' : '+' + nf(s.avgWinPct * 100, 1) + '%') + ' / ' + (s.avgLossPct == null ? '–' : '−' + nf(s.avgLossPct * 100, 1) + '%')) +
      kv('Kỳ vọng mỗi lệnh', s.n ? tr(s.expect) : '–', cls(s.expect)) + kv('Hệ số lợi nhuận', s.pf == null || !isFinite(s.pf) ? (s.n && s.losses === 0 ? 'chưa lỗ' : '–') : nf(s.pf, 2)) +
      kv('Sụt giảm lớn nhất', c.dd && c.dd.value ? '−' + nf(c.dd.value / 1e6, 2) + ' tr' : '0', c.dd && c.dd.value ? 'dn' : '') + kv('Giữ lệnh (trung vị)', s.n ? nf(s.hold, 0) + ' phiên' : '–') + '</dl>';
    if (r.monthly.length) {
      const max = Math.max.apply(null, r.monthly.map((m) => Math.abs(m.pnl))) || 1;
      h += '<section class="bx"><h2>Lãi lỗ từng tháng <small>' + r.monthly.length + ' tháng gần nhất</small></h2><div class="jr-months">' + r.monthly.map((m) =>
        '<div class="jr-m"><span class="jr-bar ' + cls(m.pnl) + '" style="height:' + Math.max(2, Math.round(Math.abs(m.pnl) / max * 56)) + 'px"></span><b class="' + cls(m.pnl) + '">' + tr(m.pnl).replace(' tr', '') + '</b><small>' + m.month.slice(5) + '/' + m.month.slice(2, 4) + '</small></div>').join('') + '</div><p class="jr-note">Cột: lãi lỗ đã chốt trong tháng (triệu đồng), sau phí và thuế.</p></section>';
    }
    h += '<div class="jr-two">' + tradeTable('5 lệnh lãi lớn nhất', r.best) + tradeTable('5 lệnh lỗ lớn nhất', r.worst) + '</div>';
    if (r.groups.length) h += '<section class="bx"><h2>Theo chiến lược</h2><table class="wt jr-t"><thead><tr><th>Chiến lược</th><th class="n">Số lệnh</th><th class="n">Thắng</th><th class="n">TB mỗi lệnh</th><th class="n">Tổng lãi lỗ</th></tr></thead><tbody>' +
      r.groups.map((g) => '<tr><td>' + esc(g.key) + (g.n < 5 ? ' <small>ít lệnh</small>' : '') + '</td><td class="n">' + g.n + '</td><td class="n">' + rate(g.winRate) + '</td><td class="n ' + cls(g.expectPct) + '">' + pc(g.expectPct) + '</td><td class="n ' + cls(g.net) + '">' + tr(g.net) + '</td></tr>').join('') + '</tbody></table></section>';
    if (r.open.length) h += '<section class="bx"><h2>Vị thế đang nắm <small class="' + cls(r.openPnl) + '">tạm tính ' + tr(r.openPnl) + '</small></h2><table class="wt jr-t"><thead><tr><th>Mã</th><th class="n">Khối lượng</th><th class="n">Giá vốn</th><th class="n">Giá</th><th class="n">Lãi lỗ</th><th class="n">%</th><th class="n">Cắt lỗ</th><th class="n">Chốt lời</th></tr></thead><tbody>' +
      r.open.map((x) => { const p = x.p, m = x.m; return '<tr><td><b>' + esc(p.sym) + '</b>' + (p.side < 0 ? ' <small>bán khống</small>' : '') + '</td><td class="n">' + nf(p.qty, 0) + '</td><td class="n">' + nf(p.avgFee, 2) + '</td><td class="n">' + (m ? nf(m.price, 2) : '–') + '</td><td class="n ' + cls(m && m.pnl) + '">' + (m ? tr(m.pnl) : '–') + '</td><td class="n ' + cls(m && m.pnl) + '">' + (m ? pc(m.pct) : '–') + '</td><td class="n">' + (p.stop ? nf(p.stop, 2) : '–') + '</td><td class="n">' + (p.target ? nf(p.target, 2) : '–') + '</td></tr>'; }).join('') + '</tbody></table></section>';
    if (r.notes.length) h += '<section class="bx"><h2>Ghi chú phiên <small>' + r.notes.length + ' ngày gần nhất</small></h2><ul class="jr-notes">' + r.notes.map((x) =>
      '<li><b>' + day(x.date) + '</b> ' + esc(x.text.length > NOTE_LEN ? x.text.slice(0, NOTE_LEN) + '…' : x.text) + '</li>').join('') + '</ul></section>';
    h += '<footer>Lập tự động từ Nhật ký lệnh lưu trên trình duyệt này, theo ngày đóng lệnh, sau phí và thuế. Giá cổ phiếu theo nghìn đồng. ' + (cap ? 'Vốn đã khai ' + nf(cap / 1e6, 0) + ' triệu đồng. ' : '') + 'Chỉ để tự xem lại cách giao dịch, không phải lời khuyên mua bán.</footer></article>';
    return h;
  }

  VST.journalReport = { build: build, render: render };
})();
