// Báo cáo 1 trang cho mã ngoài thị trường Việt Nam (cổ phiếu, ETF, chỉ số Mỹ; coin; cặp tiền, vàng) — hàm thuần, chạy được trong Node.
// Dùng lại phần kỹ thuật, đồ thị, kết luận và kiểu trình bày của js/symbol-report.js. Các thị trường này không có số liệu cơ bản, định giá, khối ngoại miễn phí
// nên chấm 4 nhóm khác, chỉ từ giá và khối lượng (WEIGHTS), nhóm thiếu số liệu thì bỏ và chia lại trọng số:
//   Kỹ thuật 50%            như báo cáo mã VN (trạng thái xu hướng, động lượng, 60 phiên so với mốc).
//   Sức mạnh tương đối 20%  hạng RS nếu có, và chênh lệch lợi suất 3, 6, 12 tháng so với mốc (S&P 500, Bitcoin…).
//   Dòng tiền 15%           khối lượng phiên tăng trừ phiên giảm 20 phiên, KL 20 phiên so với 60 phiên trước (theo chiều giá).
//   Ổn định 15%             biến động 20 phiên so với một năm của chính mã, mức sụt từ đỉnh 52 tuần (điểm cao = êm hơn).
// d = { symbol, name, sub, bars, index, indexName, quote: { price, chg, pct }, tech: VST.techReport.analyze(...), kv: [[nhãn, giá trị]], ppy (phiên/năm), year (phiên trong 52 tuần),
//   dec, money(v) (chữ), hasVol, rs: { rs } | null, rsNote, fg: { value, label } | null, peers: { title, rows: [{ symbol, name, pct (số thập phân), cap (chữ) }] } | null, note, created }
window.VST = window.VST || {};

(function () {
  const WEIGHTS = { tech: 0.5, rel: 0.2, flow: 0.15, calm: 0.15 };
  const NAMES = { tech: 'Kỹ thuật', rel: 'Tương đối', flow: 'Dòng tiền', calm: 'Ổn định' };
  const S = () => VST.symbolReport, X = () => VST.symbolReport._;

  function sd(a) { if (a.length < 2) return null; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1)); }

  // Biến động năm hóa, sụt giảm sâu nhất, phiên tệ nhất, beta trong một năm; vol20Rank = tỷ lệ phiên có biến động 20 phiên thấp hơn hiện tại.
  function risk(d) {
    const Y = d.year || 250, ppy = d.ppy || 252, l = d.bars.slice(-(Y + 1)), rets = [];
    for (let i = 1; i < l.length; i++) rets.push(l[i].close / l[i - 1].close - 1);
    let peak = 0, dd = 0, worst = 0, wt = null;
    l.forEach((b, i) => { peak = Math.max(peak, b.close); dd = Math.min(dd, b.close / peak - 1); if (i && rets[i - 1] < worst) { worst = rets[i - 1]; wt = b.time; } });
    const v20 = [];
    for (let i = 20; i <= rets.length; i++) v20.push(sd(rets.slice(i - 20, i)));
    const now = v20[v20.length - 1], hi = Math.max.apply(null, l.slice(-Y).map((b) => b.high)), lo = Math.min.apply(null, l.slice(-Y).map((b) => b.low)), c = l[l.length - 1].close;
    let beta = null;
    if (d.index && d.index.length) {
      const m = {}, a = [], b = [];
      d.index.forEach((x) => { m[x.time] = x.close; });
      for (let i = 1; i < l.length; i++) { const p = m[l[i - 1].time], q = m[l[i].time]; if (p > 0 && q > 0) { a.push(rets[i - 1]); b.push(q / p - 1); } }
      if (a.length >= 100) {
        const ma = X().avg(a), mb = X().avg(b);
        let cv = 0, vb = 0;
        a.forEach((x, i) => { cv += (x - ma) * (b[i] - mb); vb += (b[i] - mb) * (b[i] - mb); });
        beta = vb > 0 ? cv / vb : null;
      }
    }
    return { vol: sd(rets) == null ? null : sd(rets) * Math.sqrt(ppy), vol20: now == null ? null : now * Math.sqrt(ppy), rank: v20.length >= 60 ? v20.filter((x) => x < now).length / v20.length : null, dd: dd, worst: worst, worstAt: wt,
      off: c / hi - 1, hi: hi, lo: lo, pos: hi > lo ? (c - lo) / (hi - lo) : null, beta: beta };
  }

  // Lợi suất 12 tháng gần nhất (tháng cuối là tháng đang chạy).
  function months(bars) {
    const o = [];
    bars.forEach((b) => { const x = new Date((b.time + 7 * 3600) * 1000), k = x.getUTCFullYear() * 12 + x.getUTCMonth(); if (!o.length || o[o.length - 1].k !== k) o.push({ k: k, m: x.getUTCMonth() + 1, c: b.close }); else o[o.length - 1].c = b.close; });
    return o.map((x, i) => ({ m: x.m, r: i ? x.c / o[i - 1].c - 1 : null })).filter((x) => x.r != null).slice(-12);
  }

  function groups(d, k) {
    const x = X(), g = { tech: S().scoreTech(d) }, Y = d.year || 250, f = Y / 250;
    const rel = [63, 126, 250].map(function (n) { n = Math.round(n * f); const a = x.ret(d.bars, n), b = d.index && d.index.length ? x.ret(d.index, n) : null; return a == null || b == null ? null : a - b; });
    const rl = rel.map((v) => (v == null ? null : x.clamp(50 + v * 120)));
    if (d.rs) rl.push(d.rs.rs, d.rs.rs);
    const rs = x.avg(rl);
    g.rel = rs == null ? null : { score: Math.round(rs), d: rel };
    if (d.hasVol !== false) {
      const b = d.bars.slice(-21), vol = (l) => x.avg(l.map((q) => q.volume || 0));
      let up = 0, dn = 0;
      for (let i = 1; i < b.length; i++) { if (b[i].close > b[i - 1].close) up += b[i].volume || 0; else if (b[i].close < b[i - 1].close) dn += b[i].volume || 0; }
      const v1 = vol(d.bars.slice(-20)), v0 = vol(d.bars.slice(-80, -20)), ch = x.ret(d.bars, 20);
      if (up + dn > 0) g.flow = { score: Math.round(x.clamp(50 + (up - dn) / (up + dn) * 60 + (v0 > 0 ? Math.max(-15, Math.min(15, (v1 / v0 - 1) * 40)) * (ch >= 0 ? 1 : -1) : 0))), upShare: up / (up + dn), more: v0 > 0 ? v1 / v0 - 1 : null };
    }
    if (k.rank != null) g.calm = { score: Math.round(x.clamp(100 - k.rank * 100) * 0.5 + x.clamp(100 + k.off * 200) * 0.5) };
    return g;
  }

  function build(d) {
    if (!d || !d.bars || d.bars.length < 60 || !d.tech) return null;
    X().dec(d.dec == null ? 2 : d.dec);
    try {
      const k = risk(d), g = groups(d, k), x = X(), f = (d.year || 250) / 250;
      let w = 0, s = 0;
      Object.keys(WEIGHTS).forEach((q) => { if (g[q]) { w += WEIGHTS[q]; s += WEIGHTS[q] * g[q].score; } });
      const total = Math.round(s / w);
      let v = S().grade(total);
      if (v.id === 'pos' && g.tech.score < 50) v = { id: 'neu', label: 'TRUNG LẬP', capped: true };
      const r = Object.assign({}, d, { groups: g, risk: k, total: total, verdict: v, months: months(d.bars), date: d.tech.date, missing: Object.keys(WEIGHTS).filter((q) => !g[q]).map((q) => NAMES[q]) });
      r.perf = [['1 tuần', 5], ['1 tháng', 21], ['3 tháng', 63], ['6 tháng', 126], ['1 năm', 250]].map((p) => { const n = Math.round(p[1] * f); return { label: p[0], sym: x.ret(d.bars, n), ix: d.index && d.index.length ? x.ret(d.index, n) : null }; });
      r.text = texts(r);
      return r;
    } finally { X().dec(2); }
  }

  function texts(r) {
    const x = X(), t = r.tech, k = r.risk, out = [];
    const ma = [['MA20', t.ma20], ['MA50', t.ma50], ['MA200', t.ma200]].filter((q) => x.ok(q[1]));
    const on = ma.filter((q) => t.close > q[1]).map((q) => q[0]), un = ma.filter((q) => t.close <= q[1]).map((q) => q[0]);
    out.push({ head: 'Kỹ thuật', text: r.symbol + ' đang trong trạng thái ' + t.state.label.toLowerCase() + ' (' + t.state.sub + ')' + (on.length ? ', giá trên ' + on.join(', ') : '') + (un.length ? (on.length ? ' nhưng dưới ' : ', giá dưới ') + un.join(', ') : '') + '. RSI ' + x.nf(t.rsi, 0) + ' (' + t.rsiZone + ')' +
      (x.ok(t.ind.hist) ? ', MACD ' + (t.ind.hist > 0 ? 'trên' : 'dưới') + ' đường tín hiệu' : '') + '.' });
    const g = r.groups.rel, a = [];
    if (g) {
      const d3 = g.d[0], d12 = g.d[2], say = (v) => (Math.abs(v) < 0.005 ? 'ngang' : (v > 0 ? 'mạnh hơn' : 'yếu hơn')) + ' ' + r.indexName + (Math.abs(v) < 0.005 ? '' : ' ' + x.nf(Math.abs(v) * 100, 1) + ' điểm %');
      if (d3 != null) a.push('3 tháng qua ' + say(d3) + (d12 != null ? ', một năm qua ' + say(d12) : '') + '.');
      if (r.rs) a.push('Hạng sức mạnh giá RS ' + r.rs.rs + (r.rsNote ? ' ' + r.rsNote : '') + '.');
    }
    a.push('Giá ' + (k.off > -0.005 ? 'đang ở đỉnh 52 tuần' : 'thấp hơn đỉnh 52 tuần ' + x.nf(-k.off * 100, 1) + '%') + (k.pos != null ? ' và ở ' + x.nf(k.pos * 100, 0) + '% khoảng dao động một năm' : '') + '.');
    out.push({ head: 'Sức mạnh và vị thế', text: a.join(' ') });
    const b = [], f = r.groups.flow;
    if (k.vol != null) b.push('Biến động năm hóa ' + x.nf(k.vol * 100, 0) + '%' + (k.rank != null ? ', gần đây ' + (k.rank >= 0.7 ? 'cao hơn hẳn thường lệ' : k.rank <= 0.3 ? 'êm hơn thường lệ' : 'ở mức thường lệ') : '') + '. Sụt giảm sâu nhất trong một năm ' + x.nf(-k.dd * 100, 1) + '%.');
    if (f) b.push('Khối lượng ở các phiên tăng chiếm ' + x.nf(f.upShare * 100, 0) + '% trong 20 phiên' + (f.upShare >= 0.6 ? ', lực mua áp đảo' : f.upShare <= 0.4 ? ', lực bán áp đảo' : '') + '.');
    if (r.fg && x.ok(r.fg.value)) b.push('Chỉ số Sợ hãi & Tham lam của mã ở ' + x.nf(r.fg.value, 0) + ' (' + r.fg.label.toLowerCase() + ').');
    out.push({ head: 'Rủi ro và dòng tiền', text: b.join(' ') });
    out.push({ head: 'Kết luận', text: x.conclusion(r, NAMES), main: true });
    return out;
  }

  function monthBars(l) {
    const x = X();
    if (l.length < 3) return '<p class="na">Chưa đủ lịch sử giá.</p>';
    const mx = Math.max.apply(null, l.map((q) => Math.abs(q.r)).concat([0.001]));
    return '<div class="wm">' + l.map((q) => '<div class="' + x.cls(q.r) + '"><i class="p"><b style="height:' + (q.r > 0 ? q.r / mx * 100 : 0).toFixed(0) + '%"></b></i><i class="q"><b style="height:' + (q.r < 0 ? -q.r / mx * 100 : 0).toFixed(0) + '%"></b></i><em>' + x.sg(q.r * 100, 0) + '</em><span>T' + q.m + '</span></div>').join('') + '</div>';
  }

  function render(r, o) {
    o = o || {};
    const x = X(), t = r.tech, p = t.plan, q = r.quote || {}, k = r.risk, px = x.px, nf = x.nf, pc = x.pc, esc = x.esc, cls = x.cls, i = t.ind || {};
    x.dec(r.dec == null ? 2 : r.dec);
    try {
      const li = (a, b, c) => '<div><dt>' + a + '</dt><dd class="' + (c || '') + '">' + b + '</dd></div>';
      const tr = (a, b, c) => '<tr><td>' + a + '</td><td class="n ' + (c || '') + '">' + b + '</td></tr>';
      const score = (g) => { const v = r.groups[g]; return '<div class="sc"><span>' + NAMES[g] + '</span><i><b class="' + (v ? S().grade(v.score).id : '') + '" style="width:' + (v ? v.score : 0) + '%"></b></i><em>' + (v ? v.score : '–') + '</em></div>'; };
      const lvl = (l, name) => (l || []).filter((v) => !v.lim).slice(0, 3).map((v, j) => '<tr><td>' + name + ' ' + (j + 1) + '</td><td class="n">' + px(v.p) + '</td><td class="n ' + cls(v.d) + '">' + pc(v.d) + '</td><td class="ba">' + esc(x.basis(v.basis)) + '</td></tr>').join('');
      const sig = (name, v, good, txt) => '<tr><td>' + name + '</td><td class="n">' + v + '</td><td class="sig ' + (good == null ? '' : good ? 'up' : 'dn') + '">' + txt + '</td></tr>';
      const maS = (n, v) => (x.ok(v) ? sig(n, px(v), t.close > v, t.close > v ? 'Giá trên' : 'Giá dưới') : '');
      const peers = r.peers && r.peers.rows.length ? '<section class="bx"><h2>' + esc(r.peers.title) + '</h2><table class="wpe">' + r.peers.rows.map((y) => '<tr' + (y.symbol === r.symbol ? ' class="me"' : '') + '><td><b>' + esc(y.symbol) + '</b> <span>' + esc(y.name || '') + '</span></td><td class="n">' + esc(y.cap || '') + '</td><td class="n ' + cls(y.pct) + '">' + pc(y.pct, 2) + '</td></tr>').join('') + '</table></section>' : '';
      return '<article class="srp wr">' +
        '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Báo cáo mã một trang</span></div><div class="dt">Dữ liệu phiên ' + x.date(t.date, true) + '</div></header>' +
        '<section class="top"><div class="id"><h1>' + esc(r.symbol) + '</h1><p>' + esc([r.name, r.sub].filter(Boolean).join(' · ')) + '</p></div>' +
          '<div class="pr ' + cls(q.chg) + '"><b>' + px(q.price) + '</b><span>' + x.sg(q.chg, r.dec == null ? 2 : r.dec) + ' (' + pc(q.pct, 2) + ')</span></div>' +
          '<div class="vd ' + r.verdict.id + '">' + x.gauge(r.total, 92) + '<div><b>' + r.verdict.label + '</b><span>' + r.total + '/100 điểm</span></div></div></section>' +
        '<dl class="kv">' + (r.kv || []).concat(x.ok(t.atr) ? [['Dao động TB một phiên', nf(t.atr / t.close * 100, 1) + '%']] : [], [['Biến động năm', k.vol == null ? '–' : nf(k.vol * 100, 0) + '%']], k.beta == null ? [] : [['Beta', nf(k.beta, 2)]], [['52 tuần', px(k.lo) + ' – ' + px(k.hi)]]).map((v) => li(esc(v[0]), esc(v[1]))).join('') + '</dl>' +
        '<div class="cols"><div class="l"><section class="bx"><h2>Đồ thị ' + t.chart.bars.length + ' phiên <small><i class="k m20"></i>MA20 <i class="k m50"></i>MA50 <i class="k m200"></i>MA200</small></h2>' + x.chart(r) + '</section>' +
          '<div class="two"><section class="bx"><h2>Chỉ báo</h2><table>' + maS('MA20', t.ma20) + maS('MA50', t.ma50) + maS('MA200', t.ma200) +
            sig('RSI 14', nf(t.rsi, 0), t.rsi >= 70 || t.rsi <= 30 ? null : t.rsi >= 50, esc(t.rsiZone.charAt(0).toUpperCase() + t.rsiZone.slice(1))) +
            (x.ok(i.hist) ? sig('MACD', nf(i.macd, r.dec == null ? 2 : r.dec), i.hist > 0, i.hist > 0 ? 'Trên tín hiệu' : 'Dưới tín hiệu') : '') +
            (x.ok(i.adx) ? sig('ADX 14', nf(i.adx, 0), i.adx < 20 ? null : i.pdi > i.mdi, i.adx < 20 ? 'Xu hướng yếu' : i.pdi > i.mdi ? 'Bên mua mạnh' : 'Bên bán mạnh') : '') +
            (r.rs ? sig('Sức mạnh RS', nf(r.rs.rs, 0), r.rs.rs >= 60 ? true : r.rs.rs < 40 ? false : null, r.rs.rs >= 80 ? 'Rất mạnh' : r.rs.rs >= 60 ? 'Mạnh' : r.rs.rs >= 40 ? 'Trung bình' : 'Yếu') : '') +
            (r.hasVol !== false && x.ok(t.volRatio) ? sig('KL / TB 20', nf(t.volRatio, 1) + ' lần', t.volRatio >= 1.2 ? t.chg1 >= 0 : null, t.volRatio >= 1.2 ? 'Sôi động' : t.volRatio <= 0.7 ? 'Trầm lắng' : 'Bình thường') : '') + '</table></section>' +
          '<section class="bx"><h2>Mốc giá</h2><table>' + lvl(t.res, 'Kháng cự') + lvl(t.sup, 'Hỗ trợ') + '</table><dl class="pl">' + li('Vùng mua', px(p.buyLo) + ' – ' + px(p.buyHi)) + li('Cắt lỗ', px(p.stop), 'dn') + li('Mục tiêu', px(p.t1) + ' – ' + px(p.t2), 'up') + '</dl></section></div>' +
        '</div><div class="r">' +
          '<section class="bx"><h2>Điểm từng phần</h2>' + Object.keys(WEIGHTS).map(score).join('') + '</section>' +
          '<section class="bx"><h2>Rủi ro một năm</h2>' + (k.pos == null ? '' : '<div class="w52"><i style="left:' + (k.pos * 100).toFixed(1) + '%"></i></div><p class="ax"><span>Đáy ' + px(k.lo) + '</span><span>Đỉnh ' + px(k.hi) + '</span></p>') +
            '<table>' + tr('So với đỉnh 52 tuần', pc(k.off), k.off < -0.2 ? 'dn' : '') + tr('Sụt giảm sâu nhất', pc(k.dd), 'dn') + tr('Phiên giảm mạnh nhất' + (k.worstAt ? ' (' + x.date(k.worstAt) + ')' : ''), pc(k.worst), 'dn') +
            tr('Biến động 20 phiên, năm hóa', k.vol20 == null ? '–' : nf(k.vol20 * 100, 0) + '%') + (k.beta == null ? '' : tr('Beta so với ' + esc(r.indexName), nf(k.beta, 2))) + '</table></section>' +
          '<section class="bx"><h2>Lợi suất 12 tháng gần nhất <small>%</small></h2>' + monthBars(r.months) + '</section>' +
          (r.fg && x.ok(r.fg.value) ? '<section class="bx"><h2>Sợ hãi &amp; Tham lam <small>' + nf(r.fg.value, 0) + ' · ' + esc(r.fg.label) + '</small></h2><div class="fg"><i style="left:' + r.fg.value + '%"></i></div></section>' : '') +
          '<section class="bx"><h2>Hiệu suất</h2><table class="pf"><tr><th></th>' + r.perf.map((v) => '<th>' + v.label + '</th>').join('') + '</tr><tr><td>' + esc(r.symbol) + '</td>' + r.perf.map((v) => '<td class="' + cls(v.sym) + '">' + pc(v.sym) + '</td>').join('') + '</tr>' +
            (r.index && r.index.length ? '<tr><td>' + esc(r.indexName) + '</td>' + r.perf.map((v) => '<td class="' + cls(v.ix) + '">' + pc(v.ix) + '</td>').join('') + '</tr>' : '') + '</table></section>' + peers +
        '</div></div>' +
        '<section class="tx">' + r.text.map((v) => '<div class="' + (v.main ? 'main ' + r.verdict.id : '') + '"><h2>' + v.head + '</h2><p>' + esc(v.text) + '</p></div>').join('') + '</section>' +
        '<footer>Tạo tự động ngày ' + x.date(r.created || t.created, true) + ' theo quy tắc cố định: kỹ thuật 50%, sức mạnh tương đối 20%, dòng tiền 15%, ổn định 15%' + (r.missing.length ? '; phần ' + r.missing.join(', ').toLowerCase() + ' chưa có số liệu nên không tính' : '') +
          '. Chưa xét kết quả kinh doanh và định giá. ' + esc(r.note || '') + ' Chỉ để tham khảo, không phải lời khuyên mua bán.</footer></article>';
    } finally { x.dec(2); }
  }

  // Số chữ số lẻ khi in giá: gọn hơn đồ thị vì một dòng có nhiều giá (khoảng 4 chữ số có nghĩa).
  function decimals(p) { return p >= 1000 ? 0 : p >= 10 ? 2 : p > 0 ? Math.min(8, Math.max(3, 3 - Math.floor(Math.log10(p)))) : 2; }

  // Gom đủ d cho build từ nến đã chốt phiên: thêm phân tích kỹ thuật, Sợ hãi & Tham lam, giá cuối. o = các trường của d trừ tech, quote, fg; bars = null / quá ngắn → null.
  function prepare(o) {
    const b = o.bars, n = b ? b.length : 0;
    if (n < 60) return null;
    const ix = o.index && o.index.length ? o.index : null, q = b[n - 1], q0 = b[n - 2];
    let fg = null;
    try { const f = VST.fearGreed && VST.fearGreed.computeSymbol({ bars: b, index: ix, symbol: o.symbol, isIndex: !ix }), z = f && VST.fearGreed.at(f); fg = z && z.value != null ? { value: z.value, label: z.label } : null; } catch (e) { fg = null; }
    return Object.assign({ created: Math.floor(Date.now() / 1000) }, o, { index: ix, fg: fg, quote: { price: q.close, chg: q.close - q0.close, pct: q.close / q0.close - 1 },
      tech: VST.techReport.analyze(b, { symbol: o.symbol, exchange: '', index: ix, cfg: { chartBars: 180 } }) });
  }

  VST.worldReport = { prepare: prepare, decimals: decimals, build: build, render: render, risk: risk, months: months, WEIGHTS: WEIGHTS, NAMES: NAMES };
})();
