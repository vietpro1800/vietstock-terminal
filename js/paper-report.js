// Báo cáo 1 trang của một danh mục giả lập (nút "Báo cáo PDF" ở Danh mục giả lập VN / Mỹ). Hàm thuần, chạy được trong Node.
// Khung xem / in: js/symbol-report-view.js, kiểu chữ css/symbol-report.css (lớp srp, hd, kv, bx, wt; lớp riêng jr-*, pr-*).
// build({ name, desc, stats: [[nhãn, chữ, lớp]], nav: [{ time, value }], bench: [{ time, value }], capital, benchName,
//   positions, trades (mới nhất trước), years (VST.backtest.monthlyReturns), reasons: { mã lý do: chữ }, fmt: { money, signed, pct, short, date, qty, sym }, created })
//   → r | null (chưa mô phỏng xong); render(r, { logo }) → HTML.
window.VST = window.VST || {};

(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
  const MAX_TRADES = 15;

  function build(d) {
    if (!d || !d.fmt || !d.nav) return null;
    const created = d.created || Math.floor(Date.now() / 1000), years = (d.years || []).slice(-4).reverse();
    // Giữ vừa một tờ A4: càng nhiều mã đang nắm và năm thì càng ít dòng giao dịch đã đóng (ít nhất 5).
    const keep = Math.max(5, MAX_TRADES + 2 - (d.positions || []).length - years.length);
    return { name: d.name || 'Danh mục', desc: d.desc || '', stats: d.stats || [], nav: d.nav, bench: d.bench || [], capital: d.capital, benchName: d.benchName || 'VN-Index',
      positions: d.positions || [], trades: (d.trades || []).slice(0, keep), nTrades: (d.trades || []).length, years: years,
      reasons: d.reasons || {}, fmt: d.fmt, date: created, created: created };
  }

  // Đường giá trị danh mục và chỉ số cùng số vốn (SVG nền sáng, rộng 734).
  function chart(r) {
    const nav = r.nav, f = r.fmt;
    if (!nav || nav.length < 2) return '<p class="jr-none">Biểu đồ cần từ 2 phiên trở lên.</p>';
    const W = 734, H = 170, L = 62, R = 8, T = 8, B = 20, series = [[r.bench, '#9aa6b8', '4 3'], [nav, '#14315f', '']].filter((x) => x[0].length > 1);
    let lo = r.capital, hi = r.capital;
    series.forEach((x) => x[0].forEach((p) => { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }));
    const sp = hi - lo || hi * 0.01 || 1; lo -= sp * 0.06; hi += sp * 0.06;
    const t0 = nav[0].time, t1 = nav[nav.length - 1].time;
    const X = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let s = '<svg class="pr-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Giá trị danh mục theo thời gian">';
    for (let k = 0; k <= 3; k++) { const v = lo + (hi - lo) * k / 3; s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e5eaf1"/><text x="' + (L - 5) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + esc(f.short(v)) + '</text>'; }
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(r.capital).toFixed(1) + '" y2="' + Y(r.capital).toFixed(1) + '" stroke="#b7791f" stroke-dasharray="2 3"/>';
    series.forEach((x) => { s += '<path fill="none" stroke="' + x[1] + '" stroke-width="' + (x[2] ? 1.4 : 2) + '"' + (x[2] ? ' stroke-dasharray="' + x[2] + '"' : '') + ' d="' + x[0].map((p, i) => (i ? 'L' : 'M') + X(p.time).toFixed(1) + ' ' + Y(p.value).toFixed(1)).join('') + '"/>'; });
    return s + '<text x="' + L + '" y="' + (H - 5) + '">' + esc(f.date(t0)) + '</text><text x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end">' + esc(f.date(t1)) + '</text></svg>' +
      '<p class="jr-note">Đường liền: giá trị danh mục. Đường đứt: ' + esc(r.benchName) + ' nếu để cả số vốn vào chỉ số. Vạch vàng: vốn ban đầu.</p>';
  }

  function render(r, o) {
    o = o || {};
    const f = r.fmt, side = (x) => (x.side === 'short' ? ' <small>bán khống</small>' : '');
    const dt = (t) => { const x = new Date((t + 7 * 3600) * 1000); return String(x.getUTCDate()).padStart(2, '0') + '/' + String(x.getUTCMonth() + 1).padStart(2, '0') + '/' + x.getUTCFullYear(); };
    let h = '<article class="srp jr">' +
      '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Danh mục giả lập</span></div><div class="dt">Lập ngày ' + dt(r.created) + '</div></header>' +
      '<section class="pr-top"><h1>' + esc(r.name) + '</h1><p>' + esc(r.desc) + '</p></section>' +
      '<dl class="kv jr-kv pr-kv">' + r.stats.map((x) => '<div><dt>' + esc(x[0]) + '</dt><dd class="' + (x[2] === 'down' ? 'dn' : x[2] === 'up' ? 'up' : '') + '">' + esc(x[1]) + '</dd></div>').join('') + '</dl>' +
      '<section class="bx"><h2>Giá trị danh mục</h2>' + chart(r) + '</section>';
    if (r.years.length) {
      const cell = (v) => (v == null ? '<td class="n">–</td>' : '<td class="n ' + cls(v) + '">' + esc(f.pct(v)) + '</td>');
      h += '<section class="bx"><h2>Lợi nhuận từng tháng</h2><table class="wt jr-t pr-m"><thead><tr><th>Năm</th>' + ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'].map((m) => '<th class="n">' + m + '</th>').join('') + '<th class="n">Cả năm</th></tr></thead><tbody>' +
        r.years.map((y) => '<tr><td>' + y.year + '</td>' + y.months.map(cell).join('') + cell(y.total) + '</tr>').join('') + '</tbody></table></section>';
    }
    h += '<section class="bx"><h2>Đang nắm giữ <small>' + r.positions.length + ' mã</small></h2>' + (r.positions.length ? '<table class="wt jr-t"><thead><tr><th>Mã</th><th class="n">Khối lượng</th><th class="n">Giá vốn</th><th class="n">Giá</th><th class="n">Giá trị</th><th class="n">Lãi lỗ</th><th class="n">%</th><th>Ngày mở</th></tr></thead><tbody>' +
      r.positions.map((p) => '<tr><td><b>' + esc(f.sym(p.symbol)) + '</b>' + side(p) + '</td><td class="n">' + esc(f.qty(p.symbol, p.shares)) + '</td><td class="n">' + esc(f.price(p.entryPrice)) + '</td><td class="n">' + esc(f.price(p.price)) + '</td><td class="n">' + esc(f.money(p.value)) + '</td><td class="n ' + cls(p.pnl) + '">' + esc(f.signed(p.pnl)) + '</td><td class="n ' + cls(p.pnl) + '">' + esc(f.pct(p.pnlPct)) + '</td><td>' + esc(f.date(p.entryTime)) + '</td></tr>').join('') + '</tbody></table>' : '<p class="jr-none">Không nắm giữ mã nào.</p>') + '</section>';
    h += '<section class="bx"><h2>Giao dịch đã đóng <small>' + (r.nTrades > r.trades.length ? r.trades.length + ' gần nhất / ' + r.nTrades : r.nTrades) + ' lệnh</small></h2>' + (r.trades.length ? '<table class="wt jr-t"><thead><tr><th>Mã</th><th>Mở</th><th class="n">Giá mở</th><th>Đóng</th><th class="n">Giá đóng</th><th class="n">Lãi lỗ</th><th class="n">%</th><th>Lý do</th></tr></thead><tbody>' +
      r.trades.map((t) => '<tr><td><b>' + esc(f.sym(t.symbol)) + '</b>' + side(t) + '</td><td>' + esc(f.date(t.entryTime)) + '</td><td class="n">' + esc(f.price(t.entryPrice)) + '</td><td>' + esc(f.date(t.exitTime)) + '</td><td class="n">' + esc(f.price(t.exitPrice)) + '</td><td class="n ' + cls(t.pnl) + '">' + esc(f.signed(t.pnl)) + '</td><td class="n ' + cls(t.pnl) + '">' + esc(f.pct(t.pnlPct)) + '</td><td>' + esc(r.reasons[t.reason] || '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="jr-none">Chưa có giao dịch nào được đóng.</p>') + '</section>';
    h += '<footer>Danh mục giả lập: lệnh do chiến lược tự đặt trên giá lịch sử, có phí và thuế, không phải giao dịch thật. Kết quả quá khứ không bảo đảm cho tương lai, không phải lời khuyên mua bán.</footer></article>';
    return h;
  }

  VST.paperReport = { build: build, render: render };
})();
