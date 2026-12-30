// Số liệu báo cáo danh mục theo dõi. Hàm thuần, chạy được trong Node. Từ 30/12/2026 chỉ công cụ cua_toi (mục bao_cao_theo_doi) của máy chủ MCP dùng, trên web đã bỏ nút này.
// Mỗi mã một dòng: giá, % 1 phiên / 1 tuần / 1 tháng, xu hướng, RSI, khối lượng, khoảng cách tới hỗ trợ và kháng cự, điểm kỹ thuật
// (VST.symbolReport.scoreTech), kèm nhận xét cả danh mục (text) và lý do cần chú ý từng mã (tags). Quy tắc cố định, không gọi mô hình AI.
// item.note = ghi chú của người dùng cho mã (VST.symNotes).
// item.since = { close, label 'dd/mm' } (giá mốc lúc thêm vào danh mục, VST.watchStore.sinceRef).
// Mã đang nắm theo Nhật ký lệnh: item.hold = { qty, avg (giá vốn gồm phí), stop, target, pnl (đồng), pct } tính ở giá đóng cửa cuối.
// build({ items: [{ symbol, exchange, industry, bars, hold }], index (nến VN-Index), missing: [mã không có dữ liệu], created }) → r | null.
window.VST = window.VST || {};

(function () {
  const nf = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pc = (v) => (v == null || !isFinite(v) ? '–' : Math.abs(v) < 0.0005 ? '0,0%' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, 1) + '%');
  const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]);
  const ret = (b, k) => (b.length > k ? b[b.length - 1].close / b[b.length - 1 - k].close - 1 : null);
  const avg = (l) => { const a = l.filter((x) => x != null && isFinite(x)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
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

  VST.watchReport = { build: build, MAX: MAX };
})();
