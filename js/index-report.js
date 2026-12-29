// Báo cáo kỹ thuật riêng cho chỉ số (VN-Index, VN30, UPCoM) — hàm thuần, chạy được trong Node. Bố cục khác báo cáo cổ phiếu: không có vùng mua, cắt lỗ,
// giá trần sàn, nền cơ bản doanh nghiệp; thay bằng tỷ trọng cổ phiếu, độ rộng, mã kéo đè, ngành, tâm lý và định giá cả thị trường.
//   build(raw) → market (gắn vào VST.techReport.analyze(bars, { isIndex: true, market })): số liệu từng khối, khối thiếu số thì null và ghi tên ở miss.
//     raw = { code, day (phiên đã chốt gần nhất), index (nến VN-Index ~10 năm), snap: { date, rows } | null, shares, store (kho giá đóng cửa), days (phiên gọn VST.sectorFlow.pack),
//             ftop: { date, by: { mã: { net } } }, val: { pe, pb: [{ date, v }] }, miss: [tên khối tải lỗi] }.
//   pages(r, K) → 5 trang HTML (mỗi phần tử một <section class="rp-page">); K = các hàm dựng bảng, biểu đồ của js/tech-report.js.
// Phép tính dùng lại module của Tổng quan nên số khớp các thẻ ở đó: overview.js, flow.js, impact.js, sector-flow.js, breadth-adv.js, market-timing.js, market-health.js, fear-greed.js, pe-bands.js.
window.VST = window.VST || {};

(function () {
  const SCOPE = { VNINDEX: { ex: 'hose', name: 'HOSE' }, UPCOM: { ex: 'upcom', name: 'UPCoM' } };
  const FLOW_DAYS = 5, SPAN = '10Y';
  const PART_NAMES = { snap: 'giá cả sàn của phiên', store: 'giá đóng cửa các mã (độ rộng, tâm lý)', days: 'dòng tiền theo ngành', ftop: 'khối ngoại theo mã', val: 'định giá thị trường', shares: 'số cổ phiếu (tác động lên chỉ số)' };
  const sec = (day) => Date.parse(day + 'T02:00:00Z') / 1000;
  const lastOf = (a) => a[a.length - 1];
  // Khoảng thời gian thật của P/E, P/B: đủ 10 năm thì ghi "10 năm", chưa đủ thì ghi tháng bắt đầu (nến VN-Index của VNDirect chỉ có từ 8/2017).
  function sinceOf(v) {
    const d = new Date((v.from + 7 * 3600) * 1000);
    return v.to - v.from >= 9.9 * 365.25 * 86400 ? '10 năm' : 'từ ' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  // Mã thuộc chỉ số: VN30 theo rổ khai ở Bảng giá, còn lại theo sàn của mã trong phiên đó.
  function scopeOf(code) {
    if (SCOPE[code]) return { name: SCOPE[code].name, has: (sym, ex) => ex === SCOPE[code].ex, group: SCOPE[code].ex, index: true };
    const g = (VST.config.priceboard.groups || []).find((x) => x.id === code);
    const set = {};
    ((g && g.symbols) || []).forEach((s) => { set[s] = 1; });
    return { name: 'rổ ' + (g ? g.name : code), has: (sym) => !!set[sym], group: 'all', set: set };
  }

  function build(raw) {
    const sc = scopeOf(raw.code), info = VST.universe.info, ov = VST.overview;
    const m = { code: raw.code, scope: sc.name, day: raw.day, breadth: null, impact: null, movers: null, sectors: null, flow: null, ma: null, health: null, timing: null, fg: null, val: null, ftop: null,
      miss: (raw.miss || []).slice() };
    if (raw.snap) {
      const rows = ov.boardRows(raw.snap.rows, {}, true, VST.priceboard.priceLimits, raw.snap.date).filter((r) => sc.has(r.symbol, r.exchange));
      const t = { up: 0, down: 0, flat: 0, ceil: 0, floor: 0, total: 0, value: 0 }, by = ov.breadthBy(rows);
      Object.keys(by).forEach((e) => { Object.keys(t).forEach((k) => { t[k] += by[e][k]; }); });
      if (t.total) m.breadth = Object.assign(t, { date: raw.snap.date });
      const pct = (r) => (r.price > 0 && r.ref > 0 ? r.price / r.ref - 1 : null);
      m.sectors = VST.flow.sectorAgg(rows.filter((r) => info[r.symbol]).map((r) => ({ sector: info[r.symbol].sector, value: r.value, pct: pct(r) == null ? null : pct(r) * 100 })))
        .filter((s) => s.pct != null && s.value >= 1e10).sort((a, b) => b.pct - a.pct);
      const ix = raw.index || [], at = ix.findIndex((b) => ov.dateKey(b.time) === raw.snap.date);
      if (raw.code === 'VNINDEX' && raw.shares && at > 0) {
        const x = VST.impact.vnindex(rows, raw.shares, ix[at - 1].close), l = VST.impact.top(x.list, 6);
        if (l.up.length + l.down.length) m.impact = { up: l.up, down: l.down, change: ix[at].close - ix[at - 1].close, sumUp: x.list.reduce((s, v) => s + Math.max(0, v.points), 0), sumDown: x.list.reduce((s, v) => s + Math.min(0, v.points), 0), date: raw.snap.date };
      } else if (raw.code !== 'VNINDEX') {
        const l = rows.filter((r) => pct(r) != null && r.value >= 1e9).map((r) => ({ symbol: r.symbol, pct: pct(r) })).sort((a, b) => b.pct - a.pct);
        m.movers = { up: l.filter((x) => x.pct > 0).slice(0, 6), down: l.filter((x) => x.pct < 0).slice(-6).reverse(), date: raw.snap.date };
      }
    }
    if (raw.index && raw.index.length > 60) m.timing = lastOf(VST.marketTiming.run(raw.index).days);
    if (raw.store) {
      const A = VST.breadthAdv, all = A.counts(raw.store);
      let store = raw.store;
      if (sc.set) { store = { dates: raw.store.dates, syms: {} }; Object.keys(raw.store.syms).forEach((s) => { if (sc.set[s]) store.syms[s] = raw.store.syms[s]; }); }
      const s = A.series(sc.set ? A.counts(store) : all, sc.group, { hl: 250 }), i = s.dates.length - 1, at = (k, j) => (s.ma[k][j] != null ? s.ma[k][j] : null);
      if (i >= 20) {
        m.ma = { date: s.dates[i], n20: at(20, i), n50: at(50, i), n200: at(200, i), p20: at(20, i - 20), p50: at(50, i - 20), p200: at(200, i - 20), hi: s.hi[i], lo: s.lo[i], mcc: s.mcc[i],
          days: s.dates.slice(-120).map((d, j) => { const k = s.dates.length - Math.min(120, s.dates.length) + j; return { t: sec(d), a: at(20, k), b: at(50, k), c: at(200, k) }; }),
          notes: sc.index ? A.reading(s, raw.code === 'VNINDEX' ? A.alignIndex(s.dates, raw.index) : null, 'VN-Index').filter((x) => /McClellan|không xác nhận|không tạo đáy|Zweig/.test(x.text)) : [] };
      }
      const h = raw.index && VST.marketHealth.build({ index: raw.index, series: A.series(all, 'all', { hl: 250 }), timing: VST.marketTiming.run(raw.index) });
      if (h) m.health = { score: h.last.score, prev: h.prev ? h.prev.score : null, date: h.last.date, label: h.zone.label, alloc: h.zone.alloc, advice: h.zone.advice, up: VST.marketHealth.zone(Math.min(100, h.last.score + 20)).alloc, down: VST.marketHealth.zone(Math.max(0, h.last.score - 20)).alloc,
        parts: VST.marketHealth.PARTS.map((p) => ({ name: p[1], w: p[2], score: h.last.parts[p[0]] == null ? null : h.last.parts[p[0]], text: VST.marketHealth.describe(p[0], h.last) })) };
      const F = VST.fearGreed, f = raw.index && F.compute({ index: raw.index, store: raw.store }), z = f && F.at(f);
      if (z && f.n[z.index] >= f.components.length) {
        const old = (n) => { const x = F.at(f, n); return x && x.value; };
        m.fg = { value: z.value, label: z.label, date: z.date, d5: old(5), d20: old(20), comps: f.components.map((c) => ({ name: c.name, score: f.comps[c.id].score[z.index], text: F.describe(c.id, f.comps[c.id].raw[z.index], f, z.index) })) };
      }
    }
    if (raw.days && raw.days.length) {
      const days = raw.days.slice(-FLOW_DAYS), use = {};
      Object.keys(info).forEach((s) => { if (sc.has(s, info[s].exchange)) use[s] = info[s]; });
      const l = VST.sectorFlow.table(VST.sectorFlow.matrix(days, use), days.length), st = VST.sectorFlow.stocks(days, use, null, days.length, 5);
      if (l.length) m.flow = { n: days.length, from: days[0].date, to: lastOf(days).date, rows: l, in: st.in, out: st.out };
    }
    if (raw.ftop) {
      const l = Object.keys(raw.ftop.by).filter((s) => sc.has(s, info[s] && info[s].exchange)).map((s) => ({ symbol: s, net: raw.ftop.by[s].net })).filter((x) => Math.abs(x.net) >= 1e9).sort((a, b) => b.net - a.net);
      if (l.length) m.ftop = { date: raw.ftop.date, buy: l.filter((x) => x.net > 0).slice(0, 6), sell: l.filter((x) => x.net < 0).slice(-6).reverse(), net: Object.keys(raw.ftop.by).reduce((t, s) => t + (sc.has(s, info[s] && info[s].exchange) ? raw.ftop.by[s].net : 0), 0) };
    }
    if (raw.val && raw.index && raw.code === 'VNINDEX') {
      const v = {};
      ['pe', 'pb'].forEach(function (id) {
        const c = raw.val[id] && raw.val[id].length ? VST.peBands.compute(raw.index, VST.peBands.fromRatios(raw.index, raw.val[id]), { span: SPAN, metric: id }) : null;
        if (!c || !c.enough || !(c.current > 0)) return;
        const xs = c.points.filter((p) => p.mult > 0), low = xs.filter((p) => p.mult <= c.current).length / xs.length, vs = xs.map((p) => p.mult);
        v[id] = { now: c.current, mean: c.mean, sd: c.sd, pctile: low, fund: c.fund, fair: c.fund * c.mean, lo: Math.min.apply(null, vs), hi: Math.max.apply(null, vs), from: xs[0].t, to: lastOf(xs).t,
          series: VST.peBands.downsample(xs, 420).map((p) => ({ t: p.t, v: p.mult })) };
      });
      if (v.pe || v.pb) m.val = v;
    }
    return m;
  }

  // ---------- Biểu đồ ----------
  // Cột ngang hai chiều (điểm hoặc %): [[nhãn, giá trị]] → SVG.
  function hbars(K, rows, d, unit) {
    const W = 360, H = 19, mx = Math.max.apply(null, rows.map((x) => Math.abs(x[1])).concat([1e-9])), L = rows.reduce((n, x) => Math.max(n, x[0].length), 0) > 6 ? 176 : 48, w = W - L - 62;
    return '<svg class="rp-ihb" viewBox="0 0 ' + W + ' ' + (rows.length * H + 2) + '" role="img" aria-label="Biểu đồ cột">' + rows.map(function (x, i) {
      const y = i * H, bw = Math.max(1, Math.abs(x[1]) / mx * w);
      return '<text class="rp-ihl" x="0" y="' + (y + 13) + '">' + K.esc(x[0].length > 29 ? x[0].slice(0, 28).trim() + '…' : x[0]) + '</text><rect class="' + (x[1] >= 0 ? 'rp-f-up' : 'rp-f-dn') + '" x="' + L + '" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="' + (H - 7) + '"/>' +
        '<text class="rp-ihv" x="' + (L + bw + 5).toFixed(1) + '" y="' + (y + 13) + '">' + K.sgn(x[1], d) + (unit || '') + '</text>';
    }).join('') + '</svg>';
  }
  // % số mã nằm trên MA20, MA50, MA200 qua 120 phiên (0–100).
  function maSvg(K, days) {
    const W = 720, H = 190, L = 30, R = 8, T = 8, B = 22, n = days.length, X = (i) => L + (W - L - R) * i / Math.max(1, n - 1), Y = (v) => T + (H - T - B) * (1 - v / 100);
    let g = '';
    [0, 25, 50, 75, 100].forEach((v) => { g += '<line class="rp-h-grid' + (v === 50 ? ' rp-h-mid' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="rp-h-ax" x="' + (L - 4) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + v + '</text>'; });
    for (let k = 0; k < 6; k++) { const i = Math.round(k * (n - 1) / 5); g += '<text class="rp-h-ax" x="' + X(i).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + (k === 0 ? 'start' : k === 5 ? 'end' : 'middle') + '">' + K.dateOf(days[i].t) + '</text>'; }
    [['a', 'rp-m20'], ['b', 'rp-m50'], ['c', 'rp-m200']].forEach((s) => { const p = []; days.forEach((d, i) => { if (d[s[0]] != null) p.push(X(i).toFixed(1) + ',' + Y(d[s[0]]).toFixed(1)); }); if (p.length > 1) g += '<polyline class="' + s[1] + '" points="' + p.join(' ') + '"/>'; });
    return '<svg class="rp-hchart rp-mchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Tỷ lệ mã trên đường MA">' + g + '</svg><p class="rp-h-leg"><i class="rp-m20k"></i>% mã trên MA20 <i class="rp-m50k"></i>trên MA50 <i class="rp-m200k"></i>trên MA200</p>';
  }
  // Thanh tăng, đứng giá, giảm.
  function splitSvg(b) {
    const W = 720, n = b.up + b.down + b.flat || 1; let x = 0;
    return '<svg class="rp-split" viewBox="0 0 ' + W + ' 16" role="img" aria-label="' + b.up + ' mã tăng, ' + b.flat + ' mã đứng giá, ' + b.down + ' mã giảm">' +
      [['rp-f-up', b.up], ['rp-f-flat', b.flat], ['rp-f-dn', b.down]].map((s) => { const w = s[1] / n * W, o = '<rect class="' + s[0] + '" x="' + x.toFixed(1) + '" y="0" width="' + Math.max(0, w - 1.5).toFixed(1) + '" height="16"/>'; x += w; return o; }).join('') + '</svg>';
  }

  // ---------- Câu nhận định ----------
  const STANCE = { pos: 'TÍCH CỰC', neu: 'TRUNG LẬP', neg: 'THẬN TRỌNG' };
  // Quan điểm chung: có Nhiệt kế thị trường thì theo điểm của nó, chưa có thì theo xu hướng của chỉ số.
  function viewOf(r) {
    const h = r.market && r.market.health;
    if (h) return { cls: h.score >= 70 ? 'pos' : h.score >= 50 ? (r.stance.cls === 'neg' ? 'neu' : r.stance.cls) : h.score >= 30 ? 'neu' : 'neg', alloc: h.alloc };
    return { cls: r.stance.cls, alloc: null };
  }
  function names(K, l, f) { return K.joinList(l.slice(0, 3).map(f)); }
  function breadthText(r, K) {
    const m = r.market, b = m.breadth, a = m.ma, out = [];
    if (b) {
      const same = K.dateOf(r.date, true) === K.dateOf(sec(b.date), true), up = r.chg1 > 0.0005, dn = r.chg1 < -0.0005;
      out.push(m.scope + ' có ' + b.up + ' mã tăng, ' + b.down + ' mã giảm' + (b.ceil + b.floor ? ' (' + b.ceil + ' trần, ' + b.floor + ' sàn)' : '') + (same ? '' : ' ở phiên ' + K.dateOf(sec(b.date))) +
        (!same ? '' : up && b.down > b.up * 1.1 ? ': chỉ số xanh nhưng số mã giảm nhiều hơn, điểm tăng dựa vào ít mã' : dn && b.up > b.down * 1.1 ? ': chỉ số đỏ nhưng số mã tăng nhiều hơn, lực giảm nằm ở vài mã lớn' : up && b.up > b.down * 2 ? ': đà tăng lan rộng' : dn && b.down > b.up * 2 ? ': lực bán lan rộng' : '') + '.');
    }
    if (a && a.n50 != null) {
      const d = a.p50 != null ? a.n50 - a.p50 : null;
      out.push(K.fmt(a.n50, 0) + '% số mã nằm trên MA50' + (d == null ? '' : Math.abs(d) < 1 ? ', gần như không đổi sau 20 phiên' : ', ' + (d > 0 ? 'tăng ' : 'giảm ') + K.fmt(Math.abs(d), 0) + ' điểm % sau 20 phiên') +
        (a.n200 != null ? '; ' + K.fmt(a.n200, 0) + '% trên MA200' : '') + '.');
    }
    return out;
  }
  function leadText(r, K) {
    const m = r.market, i = m.impact, s = m.sectors, out = [];
    const f = (x) => x.symbol + ' ' + K.sgn(x.points, 2);
    if (i) {
      const big = i.change > 0 ? i.up[0] : i.down[0], share = big && i.change ? big.points / i.change : 0;
      out.push((i.up.length ? 'Kéo tăng nhiều nhất là ' + names(K, i.up, f) + ' điểm' : '') + (i.up.length && i.down.length ? '; ' : '') + (i.down.length ? (i.up.length ? 'đè' : 'Đè') + ' nhiều nhất là ' + names(K, i.down, f) + ' điểm' : '') +
        (share >= 0.4 ? '. Riêng ' + big.symbol + ' bằng ' + K.fmt(share * 100, 0) + '% mức thay đổi của chỉ số' : '') + '.');
    } else if (m.movers && m.movers.up.length + m.movers.down.length) {
      const g = (x) => x.symbol + ' ' + K.pct(x.pct, 1);
      out.push([m.movers.up.length ? 'Tăng mạnh nhất là ' + names(K, m.movers.up, g) : '', m.movers.down.length ? (m.movers.up.length ? 'giảm' : 'Giảm') + ' mạnh nhất là ' + names(K, m.movers.down, g) : ''].filter(Boolean).join('; ') + '.');
    }
    if (s && s.length >= 4) out.push('Ngành khỏe nhất phiên là ' + s[0].sector + ' (' + K.pct(s[0].pct / 100, 1) + '), yếu nhất là ' + lastOf(s).sector + ' (' + K.pct(lastOf(s).pct / 100, 1) + ').');
    return out;
  }
  function moodText(r, K) {
    const m = r.market, out = [], v = m.val && m.val.pe;
    if (m.fg) out.push('Sợ hãi & Tham lam ' + m.fg.value + '/100, ' + m.fg.label.toLowerCase() + (m.fg.d20 != null ? ' (20 phiên trước ' + m.fg.d20 + ')' : '') + '.');
    if (v) out.push('P/E ' + K.fmt(v.now, 1) + ' lần, ' + (Math.abs(v.now / v.mean - 1) < 0.03 ? 'ngang' : (v.now > v.mean ? 'cao hơn ' : 'thấp hơn ') + K.apct(v.now / v.mean - 1, 0) + ' so với') + ' trung bình ' + sinceOf(v) + ' (' + K.fmt(v.mean, 1) + ' lần)' +
      (v.now < v.mean - v.sd ? ', thuộc vùng rẻ' : v.now > v.mean + v.sd ? ', thuộc vùng đắt' : '') + '.');
    return out;
  }

  // ---------- Các trang ----------
  function pages(r, K) {
    const m = r.market || { miss: [] }, p = r.plan, S = K.esc(r.symbol), w = K.indexWords, f = K.fmt, num = K.num, H2 = K.H2, view = viewOf(r), rec = STANCE[view.cls];
    const lvl = (x) => f(x, 0), day = (d) => K.dateOf(sec(d), true), ty = (v, d) => f(v / 1e9, d || 0);
    const wrap = (h, first) => '<section class="rp-page">' + (first ? K.banner(r) : K.pageHead(r)) + h + K.pageFoot(r) + '</section>';
    const cols = (a, b) => (a && b ? '<div class="rp-cols rp-cols-eq"><div>' + a + '</div><div>' + b + '</div></div>' : a + b);
    const out = [], h = m.health, b = m.breadth, a = m.ma, para = K.summaryParagraphs(r).map(w);
    const pick = (re) => para.find((t) => re.test(t));

    // ===== Trang 1: kết luận, tóm tắt, đồ thị =====
    const say = [];
    say.push('<b>Diễn biến:</b> ' + K.esc(para[0]));
    const trend = pick(/^Về bản chất/); if (trend) say.push('<b>Xu hướng:</b> ' + K.esc(trend.replace(/^Về bản chất, /, '')));
    const bt = breadthText(r, K); if (bt.length) say.push('<b>Độ rộng:</b> ' + K.esc(bt.join(' ')));
    const lt = leadText(r, K); if (lt.length) say.push('<b>Dẫn dắt:</b> ' + K.esc(lt.join(' ')));
    const mt = moodText(r, K); if (mt.length) say.push('<b>Tâm lý và định giá:</b> ' + K.esc(mt.join(' ')));
    const turn = p.pivot && r.close < p.pivot.p ? ' Xu hướng lớn chỉ đổi chiều khi vượt ' + p.pivot.label + ' (' + lvl(p.pivot.p) + ').' : '';
    const L = H2('Chiến lược tỷ trọng') + K.table(null, [
      [{ cls: 'rp-tag', html: 'GIỮ' }, { html: (view.alloc ? 'Tỷ trọng cổ phiếu tham khảo <b>' + view.alloc + '</b>. ' : '') + K.esc(h ? h.advice : rec === 'TÍCH CỰC' ? 'Xu hướng của chỉ số đang ủng hộ việc nắm giữ.' : rec === 'THẬN TRỌNG' ? 'Xu hướng đang giảm, nên giữ tỷ trọng thấp.' : 'Tín hiệu chưa rõ, chưa cần đổi tỷ trọng.') }],
      [{ cls: 'rp-tag rp-up', html: 'NÂNG' }, { html: view.cls === 'neg' ? 'Chưa vội. Chỉ xem lại khi chỉ số ' + (p.breakout ? 'đóng cửa trên <b>' + lvl(p.breakout) + '</b> với khối lượng không thấp hơn trung bình 20 phiên.' : 'lấy lại MA20.') : 'Khi chỉ số lùi về <b>' + lvl(p.buyLo) + ' – ' + lvl(p.buyHi) + '</b> và giữ được' + (p.breakout ? ', hoặc đóng cửa trên <b>' + lvl(p.breakout) + '</b> với khối lượng không thấp hơn trung bình 20 phiên.' : '.') }],
      [{ cls: 'rp-tag rp-dn', html: 'HẠ' }, { html: 'Từng phần quanh <b>' + lvl(p.t1) + ' – ' + lvl(p.t2) + '</b>; hạ mạnh nếu đóng cửa dưới <b>' + lvl(p.stop) + '</b>.' + turn }],
    ], 'rp-strategy') + H2('Tóm tắt thị trường') + K.bullets(say) + H2('Đồ thị ' + r.symbol) + K.chartSvg(r);
    const kv = [['Điểm đóng cửa', num('<b>' + f(r.close) + '</b> <small class="' + (r.chg1 >= 0 ? 'rp-up' : 'rp-dn') + '">' + K.pct(r.chg1) + '</small>')], ['Trạng thái', num('<b class="rp-state-' + r.state.id + '">' + K.esc(r.state.label) + '</b>')]];
    if (h) kv.push(['Nhiệt kế thị trường', num('<b>' + h.score + '/100</b> <small>' + K.esc(h.label.toLowerCase()) + '</small>')]);
    if (m.timing) kv.push(['Ngày phân phối, 25 phiên', num('<b>' + m.timing.dist + '</b>')]);
    if (b) kv.push(['Mã tăng / giảm', num('<b class="rp-up">' + b.up + '</b> / <b class="rp-dn">' + b.down + '</b>')], ['Khớp lệnh ' + m.scope, num(ty(b.value) + ' tỷ')]);
    if (r.volRatio != null) kv.push(['KL so với TB 20 phiên', num(f(r.volRatio) + ' lần')]);
    if (r.foreign) kv.push(['Khối ngoại ' + r.foreign.n + ' phiên', { cls: 'num ' + (r.foreign.sum >= 0 ? 'rp-up' : 'rp-dn'), html: K.sgn(r.foreign.sum / 1e9, 0) + ' tỷ' }]);
    if (m.fg) kv.push(['Sợ hãi & Tham lam', num('<b>' + m.fg.value + '</b> <small>' + K.esc(m.fg.label.toLowerCase()) + '</small>')]);
    if (m.val) kv.push(['P/E, P/B', num((m.val.pe ? f(m.val.pe.now, 1) : '–') + ' / ' + (m.val.pb ? f(m.val.pb.now, 2) : '–'))]);
    const R = H2('Quan điểm') + '<div class="rp-ticker rp-itk"><div class="rp-tk-sym">' + S + '</div><div class="rp-tk-r"><b class="rp-tk-rec rp-' + view.cls + '">' + rec + '</b>' +
      (view.alloc ? '<span>Tỷ trọng cổ phiếu</span><b class="rp-itk-a">' + view.alloc.replace(' đến ', ' – ') + '</b>' : '<span>' + lvl(r.close) + ' điểm</span>') + '</div></div>' + H2('Số chính') + K.table(null, kv, 'rp-kv') + K.indicatorTables(r);
    out.push(wrap('<h1 class="rp-title">' + K.esc(K.headline(r)) + '</h1><div class="rp-cols rp-fill"><div>' + L + '</div><div class="rp-side">' + R + '</div></div>', true));

    // ===== Trang 2: xu hướng, mốc điểm =====
    const pos = [], q = r.bar;
    [/^Tuy nhiên/, /^Mặt tích cực/].forEach((re) => { const t = pick(re); if (t) pos.push(K.esc(t)); });
    pos.push('<b>Phiên cuối:</b> mở ' + f(q.open) + ', cao ' + f(q.high) + ', thấp ' + f(q.low) + ', đóng ' + f(q.close) + '. ' + (r.candlePos >= 0.8 ? 'Đóng cửa sát mức cao nhất, bên mua giữ thế chủ động.' : r.candlePos <= 0.2 ? 'Đóng cửa sát mức thấp nhất, bên bán chiếm ưu thế.' : 'Đóng cửa ở giữa biên độ, hai bên giằng co.') + ' Một phiên bình thường dao động khoảng ' + f(r.atr, 1) + ' điểm (ATR14).');
    if (r.lastLows.length === 2) pos.push('<b>Hai đáy gần nhất:</b> ' + f(r.lastLows[0].p) + ' (' + K.dateOf(r.lastLows[0].t) + ') rồi ' + f(r.lastLows[1].p) + ' (' + K.dateOf(r.lastLows[1].t) + '), đáy sau ' + (r.higherLow ? 'cao hơn.' : 'thấp hơn.'));
    if (r.lastHighs.length >= 2) pos.push('<b>Chuỗi đỉnh ' + (r.lowerHighs ? 'thấp dần' : r.higherHighs ? 'cao dần' : 'đan xen') + ':</b> ' + r.lastHighs.map((x) => f(x.p)).join(' → ') + '.');
    pos.push('<b>Vị trí trong biên độ:</b> ' + f(r.win[20].pos * 100, 0) + '% của 20 phiên' + (r.win[60].full ? ', ' + f(r.win[60].pos * 100, 0) + '% của 60 phiên' : '') + (r.win[250].full ? ', ' + f(r.win[250].pos * 100, 0) + '% của 250 phiên' : '') + ' (100% là đỉnh).');
    if (m.timing) pos.push('<b>Nhịp thị trường:</b> ' + K.esc(VST.marketTiming.STATE[m.timing.state].toLowerCase() + ', ' + m.timing.dist + ' ngày phân phối trong 25 phiên. ' + VST.marketTiming.ADVICE[m.timing.state]));
    let side = H2('Hiệu suất') + K.table(['Khung', 'Thay đổi'], r.perf.map((x) => [x.k + ' phiên', x.v == null ? '–' : K.tone(x.v)]), 'rp-kv');
    if (r.idx) side += H2('So với VN-Index') + K.table(['Chỉ tiêu', r.symbol, 'VN-Index'], [['20 phiên', r.perf[2].v == null ? '–' : K.tone(r.perf[2].v), K.tone(r.idx.chg20)], ['RSI14', num(f(r.rsi, 1)), num(f(r.idx.rsi, 1))]], 'rp-kv');
    side += H2('So với đường trung bình') + K.table(['Đường', 'Điểm', 'Cách'], [['MA20', r.ma20], ['MA50', r.ma50], ['MA200', r.ma200]].filter((x) => x[1]).map((x) => [x[0], num(f(x[1])), K.tone(r.close / x[1] - 1)]), 'rp-kv');
    const lv = (x, k, n, cls) => [{ cls: cls, html: '<b>' + n + ' ' + (k + 1) + '</b>' }, num('<b>' + f(x.p) + '</b>'), K.tone(x.d), w(x.basis)];
    let h2 = '<div class="rp-cols"><div>' + H2('Xu hướng và cấu trúc') + K.bullets(pos) + '</div><div>' + side + '</div></div><hr class="rp-rule">' + H2('Kháng cự và hỗ trợ theo điểm') +
      K.table(['Loại', 'Mốc điểm', 'Khoảng cách', 'Cơ sở'], r.res.map((x, k) => lv(x, k, 'KC', 'rp-dn')).concat(r.sup.map((x, k) => lv(x, k, 'HT', 'rp-up'))), 'rp-levels');
    out.push(wrap(h2));

    // ===== Trang 3: độ rộng, mã kéo đè, ngành, dòng tiền =====
    let h3 = '';
    if (b || a) {
      h3 += H2('Độ rộng ' + m.scope) + (b ? splitSvg(b) + '<p class="rp-isplit"><span class="rp-up">' + b.up + ' tăng (' + b.ceil + ' trần)</span><span>' + b.flat + ' đứng giá, không khớp</span><span class="rp-dn">' + b.down + ' giảm (' + b.floor + ' sàn)</span></p>' : '') +
        (a ? K.bullets(breadthText(r, K).slice(b ? 1 : 0).map(K.esc).concat(a.hi != null ? [a.hi + ' mã lập đỉnh 52 tuần, ' + a.lo + ' mã lập đáy 52 tuần.'] : [], a.notes.map((x) => K.esc(x.text)))) + maSvg(K, a.days) : '');
    }
    const im = m.impact || m.movers, val = (x) => (m.impact ? x.points : x.pct * 100);
    const imp = im && im.up.length + im.down.length ? H2(m.impact ? 'Mã kéo và đè chỉ số (điểm)' : 'Mã tăng, giảm mạnh') + hbars(K, im.up.concat(im.down.slice().reverse()).map((x) => [x.symbol, val(x)]), m.impact ? 2 : 1, m.impact ? '' : '%') +
      '<p class="rp-src">Phiên ' + day(im.date) + (m.impact ? ', ước theo vốn hóa; các mã tăng góp ' + K.sgn(im.sumUp, 1) + ', các mã giảm ' + K.sgn(im.sumDown, 1) + ' điểm' : '') + '.</p>' : '';
    const sl = m.sectors || [], ss = sl.length > 12 ? sl.slice(0, 6).concat(sl.slice(-6)) : sl;
    const secs = ss.length >= 3 ? H2('Ngành khỏe và yếu') + hbars(K, ss.map((x) => [x.sector, x.pct]), 2, '%') + '<p class="rp-src">Bình quân theo giá trị giao dịch, phiên ' + day(b.date) + '.</p>' : '';
    h3 += cols(imp, secs);
    if (h3) out.push(wrap(h3));
    let h4 = '';
    if (m.flow) {
      const fr = m.flow.rows, l = fr.length > 10 ? fr.slice(0, 5).concat(fr.slice(-5)) : fr, g = (x) => K.esc(x.symbol) + ' ' + K.sgn(x.net / 1000, 0);
      h4 += H2('Tiền vào, ra theo ngành ' + m.flow.n + ' phiên') + K.table(['Ngành', 'Vào trừ ra (tỷ)', 'So với giá trị khớp', 'Tỷ trọng thanh khoản'], l.map((x) => [x.sector, { cls: 'num ' + (x.net >= 0 ? 'rp-up' : 'rp-dn'), html: K.sgn(x.net / 1000, 0) }, K.tone(x.ratio, 0), num(f(x.share * 100, 1) + '%')]), 'rp-kv') +
        '<p>Hút tiền nhiều nhất: ' + (m.flow.in.length ? m.flow.in.map(g).join(', ') + ' tỷ' : 'không có') + '. Mất tiền nhiều nhất: ' + (m.flow.out.length ? m.flow.out.map(g).join(', ') + ' tỷ' : 'không có') + '.</p>' +
        '<p class="rp-src">Từ ' + K.dateOf(sec(m.flow.from)) + ' đến ' + day(m.flow.to) + '. Tiền vào là giá trị khớp của mã tăng, tiền ra là của mã giảm: ước theo chiều giá, không phải lệnh chủ động.</p>';
    }
    const fo = r.foreign, net = (l) => l.map((x) => [x.symbol, x.net / 1e9]);
    const fa = fo ? H2('Khối ngoại ' + fo.n + ' phiên (tỷ đồng)') + K.foreignSvg(fo) + '<p>' + (fo.sum >= 0 ? 'Mua ròng ' : 'Bán ròng ') + ty(Math.abs(fo.sum)) + ' tỷ trong ' + fo.n + ' phiên, ' + fo.buys + ' phiên mua ròng; 3 phiên gần nhất ' + (fo.last3 >= 0 ? 'mua ròng ' : 'bán ròng ') + ty(Math.abs(fo.last3)) + ' tỷ.</p>' : '';
    const fb = m.ftop ? H2('Khối ngoại theo mã, phiên ' + K.dateOf(sec(m.ftop.date))) + hbars(K, net(m.ftop.buy).concat(net(m.ftop.sell).reverse()), 0, ' tỷ') : '';
    h4 += cols(fa, fb);
    // ===== Tâm lý, định giá =====
    const bar = (v) => '<span class="rp-ibar"><i style="width:' + Math.max(0, Math.min(100, v || 0)).toFixed(0) + '%"></i></span>';
    const score = (v) => ({ cls: 'rp-iscore', html: v == null ? '–' : bar(v) + '<b>' + f(v, 0) + '</b>' });
    const hp = h ? H2('Nhiệt kế thị trường ' + h.score + '/100') + K.table(['Phần', 'Điểm', 'Diễn giải'], h.parts.map((x) => [x.name, score(x.score), x.text]), 'rp-iparts') + '<p class="rp-src">Độ rộng ở bảng này tính mọi mã đang giao dịch, gồm cả UPCoM, nên khác tỷ lệ riêng của ' + m.scope + '.</p>' : '';
    const fp = m.fg ? H2('Sợ hãi & Tham lam ' + m.fg.value + '/100') + K.table(['Thành phần', 'Điểm', 'Diễn giải'], m.fg.comps.map((x) => [x.name, score(x.score), x.text]), 'rp-iparts') +
      '<p class="rp-src">5 phiên trước ' + (m.fg.d5 == null ? '–' : m.fg.d5) + ', 20 phiên trước ' + (m.fg.d20 == null ? '–' : m.fg.d20) + '. Dưới 25 là sợ hãi tột độ, trên 75 là tham lam tột độ.</p>' : '';
    if (h4) out.push(wrap(h4));
    let h5 = cols(hp, fp);
    if (m.val) {
      const one = (id, n, d) => { const v = m.val[id]; return v ? H2(n + ' thị trường ' + sinceOf(v)) + K.histSvg(v, n) : ''; };
      const row = (n, v, d) => (v ? [[n, num('<b>' + f(v.now, d) + '</b>'), num(f(v.mean, d)), num(f(v.mean - v.sd, d) + ' – ' + f(v.mean + v.sd, d)), num(f(v.pctile * 100, 0) + '%'), num(lvl(v.fair))]] : []);
      h5 += cols(one('pe', 'P/E'), one('pb', 'P/B')) + K.table(['', 'Hiện tại', 'TB ' + sinceOf(m.val.pe || m.val.pb), 'Vùng thường gặp', 'Cao hơn % thời gian', 'VN-Index nếu về TB'], row('P/E', m.val.pe, 1).concat(row('P/B', m.val.pb, 2)), 'rp-kv') +
        '<p class="rp-src">Vùng thường gặp là trung bình cộng trừ một độ lệch chuẩn. Cột cuối giữ nguyên lợi nhuận, giá trị sổ sách hiện tại; dùng để so sánh, không phải dự báo.</p>';
    }
    if (h5) out.push(wrap(h5));

    // ===== Trang cuối: kịch bản, kết luận =====
    const more = { pos: !h ? 'nâng từng phần' : h.up === h.alloc ? 'giữ trong khung ' + h.up : 'nâng dần về khung ' + h.up, neu: h ? 'giữ quanh khung ' + h.alloc : 'giữ nguyên', neg: !h ? 'hạ từng phần' : h.down === h.alloc ? 'giữ thấp trong khung ' + h.down : 'hạ về khung ' + h.down };
    const wide = a && a.n50 != null ? { pos: a.n50 < 50 ? 'tỷ lệ mã trên MA50 (đang ' + f(a.n50, 0) + '%) vượt lại 50%' : 'tỷ lệ mã trên MA50 (đang ' + f(a.n50, 0) + '%) giữ trên 50%', neg: 'tỷ lệ mã trên MA50 tụt dưới ' + f(Math.max(5, Math.min(40, a.n50 - 10)), 0) + '%' } : {};
    let z = H2('Ba kịch bản cho các phiên tới') + '<div class="rp-scns">' + r.scenarios.map(function (sc) {
      const rows = sc.rows.map((x) => [x[0].replace('Mục tiêu giảm', 'Vùng giảm tới'), x[1]]).concat(wide[sc.cls] ? [['Độ rộng', wide[sc.cls] + '.']] : [], [['Tỷ trọng cổ phiếu', more[sc.cls] + '.']]);
      return '<section class="rp-scn rp-' + sc.cls + '"><header><b>' + K.esc(sc.title.replace(/^KỊCH BẢN \d — /, '')) + '</b><span>' + sc.prob + '%</span></header>' + rows.map((x) => '<p><b>' + K.esc(x[0]) + ':</b> ' + K.esc(w(x[1])) + '</p>').join('') + '</section>';
    }).join('') + '</div><p class="rp-src">Xác suất là ước lượng theo quy tắc cố định (MA20, MA200, RSI, khối lượng), không phải kết quả mô hình thống kê.</p>';
    const concl = K.conclusion(r).map(w), mid = breadthText(r, K).concat(leadText(r, K).slice(0, 1), moodText(r, K));
    if (mid.length) concl.splice(1, 0, mid.join(' '));
    if (h) concl.push('Nhiệt kế thị trường đang ở ' + h.score + '/100' + (h.prev != null ? ' (5 phiên trước ' + h.prev + ')' : '') + ', tương ứng tỷ trọng cổ phiếu tham khảo ' + h.alloc + '.');
    const watch = [], mark = (v, t) => num('<b>' + lvl(v) + '</b>' + (t ? ' <small>' + t + '</small>' : ''));
    if (r.kc1) watch.push([mark(r.kc1.p, r.kc1.ma), 'Kháng cự gần nhất. Đóng cửa trên mốc này với khối lượng không thấp hơn trung bình 20 phiên thì theo kịch bản bứt phá.']);
    r.supP.slice(0, 3).forEach((x, k) => watch.push([mark(x.p, x.ma), k === 0 ? 'Hỗ trợ gần nhất. Giữ được thì nhịp hiện tại còn nguyên, đóng cửa dưới là cảnh báo đầu tiên.' : x.ma === 'MA20' ? 'Ranh giới nhịp ngắn hạn. Mất mốc này kèm khối lượng tăng thì theo kịch bản xấu.' : w(x.basis)]));
    if (r.ma200 && r.close < r.ma200) watch.push([mark(r.ma200, 'MA200'), 'Mốc xác nhận đảo chiều xu hướng lớn.']);
    if (r.win[250].full && !r.supP.slice(0, 3).some((x) => lvl(x.p) === lvl(r.win[250].lo))) watch.push([mark(r.win[250].lo), 'Đáy 250 phiên. Thủng là phá cấu trúc dài hạn.']);
    if (a && a.n50 != null) watch.push([num('<b>' + f(a.n50, 0) + '%</b> <small>trên MA50</small>'), 'Độ rộng. Chỉ số tăng mà tỷ lệ này giảm thì đà tăng đang hẹp lại.']);
    if (m.timing) watch.push([num('<b>' + m.timing.dist + '</b> <small>ngày phân phối</small>'), 'Từ 5 ngày trở lên trong 25 phiên là dấu hiệu dòng tiền lớn bán ra.']);
    z += H2('Kết luận') + concl.map((t) => '<p>' + K.esc(t) + '</p>').join('') + H2('Mốc theo dõi') + K.table(['Mốc', 'Ý nghĩa và hành động'], watch, 'rp-watch');
    if (m.miss.length) z += '<p class="rp-alert"><b>Chưa tải được:</b> ' + K.esc(m.miss.map((x) => PART_NAMES[x] || x).join('; ')) + '. Các mục này không có trong báo cáo lần này.</p>';
    out.push(wrap(z));
    return out;
  }

  VST.indexReport = { build: build, pages: pages, scopeOf: scopeOf, PART_NAMES: PART_NAMES, FLOW_DAYS: FLOW_DAYS };
})();
