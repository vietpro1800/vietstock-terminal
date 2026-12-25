// Báo cáo danh mục theo dõi (nút "Báo cáo danh mục" ở thẻ Bản tin thị trường, Tổng quan) — hàm thuần, chạy được trong Node.
// Mỗi mã một dòng trên tờ A4: giá, % 1 phiên / 1 tuần / 1 tháng, xu hướng, RSI, khối lượng, khoảng cách tới hỗ trợ và kháng cự, điểm kỹ thuật
// (VST.symbolReport.scoreTech); phía trên là nhận xét cả danh mục và các mã cần chú ý. Quy tắc cố định, không gọi mô hình AI.
// item.note = ghi chú của người dùng cho mã (VST.symNotes) → mục "Ghi chú của bạn".
// item.since = { close, label 'dd/mm' } (giá mốc lúc thêm vào danh mục, VST.watchStore.sinceRef) → mục "Từ lúc theo dõi".
// Mã đang nắm theo Nhật ký lệnh: item.hold = { qty, avg (giá vốn gồm phí), stop, target, pnl (đồng), pct } tính ở giá đóng cửa cuối → bảng "Vị thế đang nắm".
// build({ items: [{ symbol, exchange, industry, bars, hold }], index (nến VN-Index), missing: [mã không có dữ liệu], created }) → r | null; render(r, { logo }) → HTML (css/symbol-report.css, lớp wr-).
window.VST = window.VST || {};

(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pc = (v) => (v == null || !isFinite(v) ? '–' : Math.abs(v) < 0.0005 ? '0,0%' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, 1) + '%');
  const cls = (v) => (v >= 0.0005 ? 'up' : v <= -0.0005 ? 'dn' : '');
  const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]);
  const ret = (b, k) => (b.length > k ? b[b.length - 1].close / b[b.length - 1 - k].close - 1 : null);
  const avg = (l) => { const a = l.filter((x) => x != null && isFinite(x)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
  const STATE = { up: ['Tăng', 'up'], pullback: ['Điều chỉnh', 'rf'], recover: ['Hồi phục', 'up'], side: ['Đi ngang', 'rf'], rebound: ['Hồi kỹ thuật', 'rf'], down: ['Giảm', 'dn'] };
  const MAX = 30;

  function row(x, index) {
    if (!x.bars || x.bars.length < 60) return null;
    const t = VST.techReport.analyze(x.bars, { symbol: x.symbol, exchange: x.exchange || 'hose', index: index });
    const g = VST.symbolReport.scoreTech({ tech: t, bars: x.bars, index: index });
    const c = x.bars, n = c.length, prev = c[n - 2].close, s20 = c.slice(-21, -1).reduce((a, b) => a + b.close, 0) / 20;
    const sup = t.supP && t.supP[0], res = t.kc1;
    const tags = [];
    if (t.ma20 && prev <= s20 && t.close > t.ma20) tags.push(['up', 'vừa vượt MA20']);
    if (t.ma20 && prev >= s20 && t.close < t.ma20) tags.push(['dn', 'vừa mất MA20']);
    const hi = Math.max.apply(null, c.slice(-21, -1).map((b) => b.high)), lo = Math.min.apply(null, c.slice(-21, -1).map((b) => b.low));
    if (t.close > hi) tags.push(['up', 'vượt đỉnh 20 phiên']);
    if (t.close < lo) tags.push(['dn', 'thủng đáy 20 phiên']);
    if (t.volRatio >= 2) tags.push([t.chg1 >= 0 ? 'up' : 'dn', 'khối lượng gấp ' + nf(t.volRatio, 1) + ' lần']);
    if (t.rsi >= 75) tags.push(['rf', 'quá mua']);
    if (t.rsi <= 25) tags.push(['rf', 'quá bán']);
    if (!tags.length && sup && sup.d > -0.02 && t.state.id !== 'down') tags.push(['rf', 'sát hỗ trợ ' + nf(sup.p, 2)]);
    if (!tags.length && res && res.d < 0.02) tags.push(['rf', 'sát kháng cự ' + nf(res.p, 2)]);
    const since = x.since && x.since.close > 0 ? { label: x.since.label, close: x.since.close, g: t.close / x.since.close - 1 } : null;
    return { note: x.note ? String(x.note).slice(0, 300) : '', since: since, hold: x.hold || null, symbol: x.symbol, industry: x.industry || '', close: t.close, d1: ret(c, 1), w1: ret(c, 5), m1: ret(c, 21), m3: ret(c, 63), state: t.state.id, rsi: t.rsi, vol: t.volRatio,
      sup: sup ? sup.p : null, supD: sup ? sup.d : null, res: res ? res.p : null, resD: res ? res.d : null, stop: t.plan.stop, score: g.score, rel: g.rel, tags: tags, date: t.date, spark: c.slice(-60).map((b) => b.close) };
  }

  function build(d) {
    if (!d || !d.items) return null;
    const missing = (d.missing || []).slice(), rows = [];
    d.items.slice(0, MAX).forEach(function (x) { const r = row(x, d.index); if (r) rows.push(r); else missing.push(x.symbol); });
    if (!rows.length) return null;
    rows.sort((a, b) => b.score - a.score || (b.m1 || 0) - (a.m1 || 0));
    const n = rows.length, up = rows.filter((r) => r.state === 'up' || r.state === 'recover').length, dn = rows.filter((r) => r.state === 'down').length;
    const ix = d.index && d.index.length > 25 ? { d1: ret(d.index, 1), w1: ret(d.index, 5), m1: ret(d.index, 21), m3: ret(d.index, 63) } : null;
    const mean = { d1: avg(rows.map((r) => r.d1)), w1: avg(rows.map((r) => r.w1)), m1: avg(rows.map((r) => r.m1)), m3: avg(rows.map((r) => r.m3)), score: Math.round(avg(rows.map((r) => r.score))) };
    const held = rows.filter((x) => x.hold), since = rows.filter((x) => x.since).sort((a, b) => b.since.g - a.since.g);
    const r = { since: since, held: held, rows: rows, missing: missing, extra: Math.max(0, d.items.length - MAX), ix: ix, mean: mean, up: up, down: dn, date: Math.max.apply(null, rows.map((x) => x.date)), created: d.created };
    r.text = text(r);
    return r;
  }

  function text(r) {
    const n = r.rows.length, o = [];
    if (r.held.length) {
      const pnl = r.held.reduce((a, x) => a + x.hold.pnl, 0), under = r.held.filter((x) => x.hold.pct < 0).map((x) => x.symbol);
      const near = r.held.filter((x) => x.hold.stop && Math.abs(x.close / x.hold.stop - 1) <= 0.03).map((x) => x.symbol);
      o.push('Đang nắm ' + r.held.length + ' mã, lãi lỗ tạm tính ' + (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + nf(Math.abs(pnl) / 1e6, 2) + ' triệu đồng sau phí' +
        (under.length ? ', ' + join(under) + ' dưới giá vốn' : '') + '.' + (near.length ? ' ' + join(near) + ' cách mức cắt lỗ không quá 3%.' : ''));
    }
    if (r.since.length >= 2) {
      const sn = r.since, win = sn.filter((x) => x.since.g >= 0.0005).length, b = sn[0], w = sn[sn.length - 1];
      o.push('So với giá lúc đưa vào danh mục, ' + win + '/' + sn.length + ' mã đang cao hơn' + (b.since.g >= 0.0005 ? ', tốt nhất ' + b.symbol + ' ' + pc(b.since.g) : '') +
        (w.since.g <= -0.0005 ? ', kém nhất ' + w.symbol + ' ' + pc(w.since.g) : '') + '.');
    }
    o.push(r.up + '/' + n + ' mã đang trong xu hướng tăng hoặc hồi phục, ' + r.down + ' mã trong xu hướng giảm; điểm kỹ thuật trung bình ' + r.mean.score + '/100.');
    if (r.ix && r.mean.m1 != null) {
      const k = r.mean.m1 - r.ix.m1;
      o.push('Một tháng qua các mã tăng giảm trung bình ' + pc(r.mean.m1) + ', ' + (Math.abs(k) < 0.005 ? 'ngang VN-Index' : (k > 0 ? 'mạnh hơn' : 'yếu hơn') + ' VN-Index ' + nf(Math.abs(k) * 100, 1) + ' điểm %') + '.');
    }
    if (n >= 4) {
      const best = r.rows.filter((x) => x.score >= 60).slice(0, 3), weak = r.rows.filter((x) => x.score < 40).slice(-3).reverse();
      if (best.length) o.push('Khỏe nhất: ' + join(best.map((x) => x.symbol + ' (' + x.score + ')')) + '.');
      if (weak.length) o.push('Yếu nhất: ' + join(weak.map((x) => x.symbol + ' (' + x.score + ')')) + ', nên xem lại lý do nắm giữ.');
    }
    // Trùng ngành: ≥ 40% số mã (tối thiểu 3) cùng một ngành.
    const by = {};
    r.rows.forEach((x) => { if (x.industry) (by[x.industry] = by[x.industry] || []).push(x.symbol); });
    const top = Object.keys(by).sort((a, b) => by[b].length - by[a].length)[0];
    if (top && by[top].length >= 3 && by[top].length >= n * 0.4) o.push('Danh mục nghiêng về ngành ' + top + ' với ' + by[top].length + ' mã, các mã này thường tăng giảm cùng nhau.');
    return o.join(' ');
  }

  function spark(a) {
    const lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), k = hi > lo ? 18 / (hi - lo) : 0;
    return '<svg class="wsp ' + (a[a.length - 1] >= a[0] ? 'up' : 'dn') + '" viewBox="0 0 60 20" aria-hidden="true"><path d="' + a.map((v, i) => (i ? 'L' : 'M') + (i / (a.length - 1) * 59 + 0.5).toFixed(1) + ' ' + (19 - (v - lo) * k).toFixed(1)).join('') + '"/></svg>';
  }

  function heldTable(rows, lv) {
    const mn = (v) => '<td class="n ' + (v > 0 ? 'up' : v < 0 ? 'dn' : '') + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) / 1e6, 2) + '</td>';
    const dist = (x, p) => (p ? lv(p, x.close / p - 1) : '<td class="n">–</td>');
    const tot = rows.reduce((a, x) => a + x.hold.pnl, 0), cost = rows.reduce((a, x) => a + x.hold.avg * x.hold.qty * 1000, 0);
    return '<section class="bx"><h2>Vị thế đang nắm (Nhật ký lệnh)</h2><div class="wscroll"><table class="wt"><thead><tr><th>Mã</th><th>Khối lượng</th><th>Giá vốn</th><th>Giá</th><th>Lãi lỗ</th><th>Lãi lỗ (tr đ)</th><th>Cắt lỗ</th><th>Chốt lời</th></tr></thead><tbody>' +
      rows.map((x) => '<tr><td><b>' + esc(x.symbol) + '</b></td><td class="n">' + nf(x.hold.qty, 0) + '</td><td class="n">' + nf(x.hold.avg, 2) + '</td><td class="n">' + nf(x.close, 2) + '</td><td class="n ' + cls(x.hold.pct) + '">' + pc(x.hold.pct) + '</td>' + mn(x.hold.pnl) +
        dist(x, x.hold.stop) + dist(x, x.hold.target) + '</tr>').join('') +
      '<tr class="wsum"><td colspan="4">Tổng</td><td class="n ' + cls(cost ? tot / cost : 0) + '">' + (cost ? pc(tot / cost) : '–') + '</td>' + mn(tot) + '<td colspan="2"></td></tr></tbody></table></div>' +
      '<p class="wnote">Lãi lỗ tạm tính ở giá đóng cửa phiên gần nhất, đã trừ phí và thuế nếu bán hết. Cắt lỗ, chốt lời kèm khoảng cách từ giá hiện tại.</p></section>';
  }

  function sinceTable(rows) {
    return '<section class="bx"><h2>Từ lúc theo dõi</h2><div class="wscroll"><table class="wt"><thead><tr><th>Mã</th><th>Theo dõi từ</th><th>Giá mốc</th><th>Giá</th><th>Thay đổi</th></tr></thead><tbody>' +
      rows.map((x) => '<tr><td><b>' + esc(x.symbol) + '</b></td><td class="n">' + esc(x.since.label) + '</td><td class="n">' + nf(x.since.close, 2) + '</td><td class="n">' + nf(x.close, 2) + '</td><td class="n ' + cls(x.since.g) + '">' + pc(x.since.g) + '</td></tr>').join('') +
      '</tbody></table></div><p class="wnote">Giá mốc là giá tham chiếu ngày thêm mã vào danh mục trên thiết bị này (thêm sau 15:00 thì lấy giá đóng cửa phiên đó). Mã có từ trước khi web ghi ngày thêm không có ở đây.</p></section>';
  }

  function render(r, o) {
    o = o || {};
    const p = (n) => String(n).padStart(2, '0'), dt = (t) => { const d = new Date((t + 7 * 3600) * 1000); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
    const G = VST.symbolReport.grade, c = (v) => '<td class="n ' + cls(v) + '">' + pc(v) + '</td>';
    const lv = (v, d) => '<td class="n">' + nf(v, 2) + (d != null ? ' <small>' + pc(d) + '</small>' : '') + '</td>';
    const note = r.rows.filter((x) => x.tags.length);
    const sum = (name, m) => '<tr class="wsum"><td colspan="3">' + name + '</td>' + c(m.d1) + c(m.w1) + c(m.m1) + c(m.m3) + '<td colspan="5"></td><td class="n">' + (m.score != null ? m.score : '') + '</td></tr>';
    return '<article class="srp wr">' +
      '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Báo cáo danh mục theo dõi</span></div><div class="dt">Dữ liệu phiên ' + dt(r.date) + '</div></header>' +
      '<section class="tx"><div class="main ' + G(r.mean.score).id + '"><h2>Nhận xét chung</h2><p>' + esc(r.text) + '</p></div></section>' +
      '<div class="wscroll"><table class="wt"><thead><tr><th>Mã</th><th>60 phiên</th><th>Giá</th><th>1 phiên</th><th>1 tuần</th><th>1 tháng</th><th>3 tháng</th><th>Xu hướng</th><th>RSI</th><th>KL/TB</th><th>Hỗ trợ</th><th>Kháng cự</th><th>Điểm</th></tr></thead><tbody>' +
      r.rows.map((x) => '<tr><td><b>' + esc(x.symbol) + '</b>' + (x.hold ? ' <span class="wh" title="Đang nắm">●</span>' : '') + '</td><td>' + spark(x.spark) + '</td><td class="n">' + nf(x.close, 2) + '</td>' + c(x.d1) + c(x.w1) + c(x.m1) + c(x.m3) + '<td class="st ' + STATE[x.state][1] + '">' + STATE[x.state][0] + '</td><td class="n">' + nf(x.rsi, 0) + '</td><td class="n">' + nf(x.vol, 1) + '</td>' +
        lv(x.sup, x.supD) + lv(x.res, x.resD) + '<td class="n"><span class="wsc ' + G(x.score).id + '">' + x.score + '</span></td></tr>').join('') +
      sum('Trung bình danh mục', r.mean) + (r.ix ? sum('VN-Index', r.ix) : '') + '</tbody></table></div>' +
      (r.held.length ? heldTable(r.held, lv) : '') +
      (r.since.length ? sinceTable(r.since) : '') +
      (r.rows.some((x) => x.note) ? '<section class="bx"><h2>Ghi chú của bạn</h2><ul class="wn">' + r.rows.filter((x) => x.note).map((x) => '<li><b>' + esc(x.symbol) + '</b> ' + esc(x.note) + '</li>').join('') + '</ul></section>' : '') +
      (note.length ? '<section class="bx"><h2>Mã cần chú ý</h2><ul class="wn">' + note.map((x) => '<li><b>' + esc(x.symbol) + '</b> ' + x.tags.map((t) => '<span class="' + t[0] + '">' + esc(t[1]) + '</span>').join(', ') + '</li>').join('') + '</ul></section>' : '') +
      '<footer>Tạo tự động ngày ' + dt(r.created || r.date) + ' theo quy tắc cố định. Điểm kỹ thuật 0–100 gồm xu hướng, động lượng và sức mạnh so với VN-Index. Giá theo nghìn đồng, hỗ trợ và kháng cự kèm khoảng cách tới giá hiện tại.' +
        (r.missing.length ? ' Chưa đủ dữ liệu: ' + esc(r.missing.join(', ')) + '.' : '') + (r.extra ? ' Chỉ xét ' + MAX + ' mã đầu của danh mục.' : '') + ' Chỉ để tham khảo, không phải lời khuyên mua bán.</footer></article>';
  }

  VST.watchReport = { build: build, render: render, MAX: MAX };
})();
