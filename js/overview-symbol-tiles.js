// Mặt ô của Tổng quan một mã (lưới ô js/wall.js): mỗi thẻ của mã rút về một số chính + một dòng phụ + một hình nhỏ. Chỉ đọc số các thẻ đã tính (js/overview-symbol.js), không gọi mạng.
// Thiếu số thì trả null: lưới ghi "đang tải" hoặc "Chưa có số" theo trạng thái của thẻ, không tự đặt số. Thẻ không áp dụng cho chỉ số / hợp đồng tương lai thì ẩn ô (show).
// VST.symbolTiles.build({ $ (tìm theo id), view: SymbolOverview, cw: CwCard | null, insider: InsiderCard | null, snow: SnowflakeView }) → danh sách ô cho VST.Wall. Kiểm thử: node tests/wall.test.js.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});
  const GROUPS = [{ id: 'ky-thuat', name: 'Giá và kỹ thuật', col: 0 }, { id: 'dong-tien', name: 'Dòng tiền', col: 1 }, { id: 'co-ban', name: 'Cơ bản và định giá', col: 1 }, { id: 'tin-tuc', name: 'Tin tức', col: 0 }];

  function build(c) {
    const S = c.view, $ = c.$, H = VST.overviewTiles._, ov = VST.overview;
    const num = H.num, pct = H.pct, dir = H.dir, esc = H.esc, line = H.line, bars = H.bars, rows = H.rows, ty = H.ty, dm = H.dm;
    const last = (a) => (a && a.length ? a[a.length - 1] : null), z = (size, small, big) => (size === 'l' ? big : small);
    const vol = (v) => (v >= 1e6 ? num(v / 1e6, 2) + ' tr' : v >= 1e4 ? num(v / 1e3, 1) + ' N' : num(v));
    const stock = () => S.kind() === 'stock', rp = (v) => (v == null ? null : num(v * 100, 1) + '%');
    const more = (list) => rows(list.filter((x) => x && x[1] != null)), T = []; // more: vài dòng số lấp phần trống dưới ô (foot), bỏ dòng thiếu số
    const add = (id, group, title, size, body, face, show, acts) => {
      const b = $(body), el = b && b.closest('section');
      if (el) T.push({ id: id, group: group, title: title, size: size, el: el, acts: acts, face: (s) => (S.symbol ? face(s) : null), show: () => !el.hidden && (!show || !S.symbol || show()) });
    };

    // ---------- Giá và kỹ thuật ----------
    // Ô giá của mã: giá, các mức giá trong phiên và ba nút hay dùng ngay trên ô; nút khác, ghi chú nằm trong phần nở ra.
    const SHORT = { 'Tham chiếu': 'TC', 'Mở cửa': 'Mở' };
    const press = (id, label, title) => ({ label: label, title: title, run: () => $(id).click(), show: () => !$(id).hidden });
    add('gia-ma', 'ky-thuat', 'Giá của mã', ['l', 'l'], 'ov-s-stats', function (size) {
      const q = S.quote(), info = $('ov-s-info').textContent, title = '<b class="tw-sym">' + esc(S.symbol) + '</b>' + (info ? ' ' + esc(info) : '');
      if (!q || !S.stats) return S.bars ? { none: true, title: title, sub: 'Chưa có số' } : { wait: true, title: title };
      const cls = dir(q.chg), chg = (q.chg > 0 ? '+' : q.chg < 0 ? '−' : '') + num(Math.abs(q.chg), 2), v = S.vol, held = $('ov-s-held');
      const cells = '<dl class="tz-px' + (S.stats.length < 5 ? ' n4' : '') + '">' + S.stats.map((x) => '<div title="' + x[0] + '"><dt>' + (SHORT[x[0]] || x[0]) + '</dt><dd class="' + x[2] + '">' + x[1] + '</dd></div>').join('') + '</dl>';
      // Ô lớn: thêm thanh vị trí giá giữa sàn và trần, rồi vài số đã có ở các thẻ khác; khối nào không vừa chiều cao thì tự ẩn.
      const L = S.stats.lim, y = ov.range52(S.bars, q.price, 250), w = ov.perf(S.bars, q.price), pf = (k) => { const x = w.find((t) => t.key === k); return x && x.pct != null ? [x.label, pct(x.pct, 1), dir(x.pct)] : null; };
      const extra = [stock() && v && v.vol ? ['GT khớp', ty(v.vol * q.price * 1000).replace('+', ''), ''] : null, v && v.avg ? ['KL TB20', vol(v.avg), ''] : null, pf('1w'), pf('1m'), y ? ['Đỉnh 1N', num(y.hi, 2), ''] : null, y ? ['Đáy 1N', num(y.lo, 2), ''] : null].filter(Boolean);
      const big = '<div class="tz-stack">' + cells + (L && L.ceil > L.floor ? '<div class="tz-band" title="Giá đang ở đâu giữa sàn và trần" style="--p:' + (Math.max(0, Math.min(1, (q.price - L.floor) / (L.ceil - L.floor))) * 100).toFixed(1) + '%"><i></i></div>' : '') +
        '<dl class="tz-px more">' + extra.map((x) => '<div><dt>' + x[0] + '</dt><dd class="' + x[2] + '">' + x[1] + '</dd></div>').join('') + '</dl>' + (held && !held.hidden ? '<p class="tz-held">' + held.innerHTML + '</p>' : '') + '</div>';
      return { title: title, v: num(q.price, 2), cls: cls, unit: size === 's' ? '' : '<i class="' + cls + '">' + (size === 'l' ? chg + ' (' + pct(q.pct) + ')' : pct(q.pct)) + '</i>',
        sub: size === 's' ? '<b class="' + cls + '">' + chg + ' (' + pct(q.pct) + ')</b>' : v && v.vol ? 'KL ' + vol(v.vol) + (v.ratio == null ? '' : ', bằng ' + num(v.ratio, 2) + ' lần TB 20 phiên') : '',
        viz: size === 'l' ? big : cells };
    }, null, [press('ov-s-chart-link', 'Đồ thị kỹ thuật', 'Mở Đồ thị kỹ thuật của mã này'), press('ov-s-motion', '▶ Bản tin', 'Bản tin động của mã này, có hình và nhạc'), press('ov-s-report', 'Báo cáo kỹ thuật', 'Báo cáo phân tích kỹ thuật như ở Xếp hạng cơ bản')]);
    add('gia', 'ky-thuat', 'Biểu đồ giá', ['l', 'w'], 'ov-s-plot', function (size) {
      const l = S.bars && ov.periodBars(S.bars, S.period);
      if (!l || l.length < 2) return null;
      const v = l.map((b) => b.close), p = ov.PERIODS.find((x) => x.key === S.period), r = last(v) / v[0] - 1, cls = dir(r);
      return { v: pct(r), cls: cls, sub: (p ? p.label.toLowerCase() : '') + (size === 's' ? '' : ', cao ' + num(Math.max.apply(null, v), 2) + ', thấp ' + num(Math.min.apply(null, v), 2)), viz: line(v, cls) };
    });
    add('hieu-suat', 'ky-thuat', 'Hiệu suất', ['w', 's'], 'ov-s-perfbody', function (size) {
      const q = S.quote(), l = S.bars && S.bars.length > 1 ? ov.perf(S.bars, q && q.price) : null, m = l && l.find((x) => x.key === '1m');
      if (!m || m.pct == null) return null;
      const xs = S.index && S.symbol !== S.cfg.backtest.indexSymbol ? ov.perf(S.index.bars) : null, of = (a, k) => { const x = a && a.find((t) => t.key === k); return x ? x.pct : null; }, ix = of(xs, '1m');
      const than = (k, name) => { const a = of(l, k), b = of(xs, k); return a == null || b == null ? null : [name, (a >= b ? '+' : '−') + num(Math.abs(a - b) * 100, 1) + ' điểm %', a >= b ? 'up' : 'down']; }; // hơn / kém VN-Index
      return { v: pct(m.pct, 1), cls: dir(m.pct), sub: '1 tháng' + (ix == null ? '' : ', VN-Index ' + pct(ix, 1)),
        foot: size === 's' ? more([than('1m', 'So VNI')]) : xs ? more([than('3m', 'So VNI 3T'), than('1y', 'So VNI 1N')]) : more(['3y', '5y'].map((k) => { const v = of(l, k); return v == null ? null : [k.charAt(0) + ' năm', pct(v, 1), dir(v)]; })),
        viz: rows(['3m', 'ytd', '1y', '1w', '6m'].concat(xs || size !== 'w' ? ['3y', '5y'] : []).map((k) => l.find((x) => x.key === k)).filter((x) => x && x.pct != null).map((x) => [x.label, pct(x.pct, 1), dir(x.pct)])) };
    });
    add('bien-do', 'ky-thuat', 'Biên độ giá', ['w', 's'], 'ov-s-rangebody', function (size) {
      const q = S.quote(), y = q && ov.range52(S.bars, q.price, 250);
      if (!y || y.fromHigh == null) return null;
      const i = S.intra, m = Math.round(y.pos * 100);
      return { v: pct(y.fromHigh, 1), cls: y.fromHigh > -0.03 ? 'up' : m < 25 ? 'down' : 'ref', sub: 'so với đỉnh 52 tuần', meter: m, foot: i && i.bars && i.bars.length > 2 || size === 's' ? more([['Đỉnh', num(y.hi, 2)], ['Đáy', num(y.lo, 2)]]) : '',
        viz: i && i.bars && i.bars.length > 2 ? line(i.bars.map((b) => b.close), dir(q.chg)) : rows([['Đỉnh 52 tuần', num(y.hi, 2)], ['Đáy 52 tuần', num(y.lo, 2)]]) };
    });
    add('so-hai-ma', 'ky-thuat', 'Sợ hãi & Tham lam', ['s', 's'], 'ov-s-fgbody', function () {
      const r = S.fgCard && S.fgCard.res, f = r && VST.fearGreed.at(r, 0);
      if (!f) return null;
      const cls = { xf: 'down', f: 'down', n: 'ref', g: 'up', xg: 'up' }[f.level];
      const was = (k, name) => { const x = VST.fearGreed.at(r, k); return x && x.value != null ? [name, num(x.value)] : null; };
      return { v: num(f.value), unit: '/100', cls: cls, sub: f.label, meter: f.value, foot: more([was(1, 'Phiên trước'), was(5, '1 tuần trước'), was(20, '1 tháng trước')]), viz: line(r.value.slice(-60), cls) };
    });
    add('hoi-chan', 'ky-thuat', 'Hội chẩn kỹ thuật', ['s', 's'], 'ov-s-consultbody', function (size) {
      const r = S.cs, s = r && last(r.cards);
      if (!s) return null;
      const cls = { 'MUA': 'up', 'BÁN': 'down' }[r.verdict] || 'ref';
      const parts = rows(r.cards.slice(0, 5).map((x) => [x.label.charAt(0) + x.label.slice(1).toLowerCase(), num(x.score * 100)]));
      return { v: esc(r.verdict.charAt(0) + r.verdict.slice(1).toLowerCase()), text: true, cls: cls, sub: 'điểm ' + num(s.score * 100) + '/100', meter: s.score * 100, foot: size === 's' ? parts : '', viz: parts };
    });
    add('mau-hinh', 'ky-thuat', 'Mẫu hình kỹ thuật', ['s', 's'], 'ov-s-patbody', function (size) {
      const l = S.patCard && S.patCard.list();
      if (!l || !l.length) return null;
      const h = l[0].hit, name = (x) => VST.patterns.get(x.id).label, st = (x) => (x.forming ? 'đang hình thành' : x.state === 'stop' ? 'đã hỏng' : 'báo ' + (x.dir > 0 ? 'tăng' : 'giảm'));
      return { v: esc(name(h)), text: true, cls: h.state === 'stop' ? '' : h.dir > 0 ? 'up' : 'down', sub: st(h) + (l.length > 1 ? ', còn ' + (l.length - 1) + ' mẫu' : ''), 
        foot: size === 's' ? rows(l.slice(1, 6).map((x) => [name(x.hit), x.hit.forming ? 'chờ' : x.hit.state === 'stop' ? 'hỏng' : x.hit.dir > 0 ? '▲' : '▼', x.hit.state === 'stop' ? '' : x.hit.dir > 0 ? 'up' : 'down'])) : '',
        viz: rows(l.slice(1, 11).map((x) => [name(x.hit), st(x.hit), x.hit.state === 'stop' ? '' : x.hit.dir > 0 ? 'up' : 'down'])) };
    });
    add('tin-hieu', 'ky-thuat', 'Tín hiệu chiến lược', ['s', 's'], 'ov-s-signals', function (size) {
      const l = S.sigs, name = (x) => { const s = VST.backtest.STRATEGIES[x.strategy]; return s ? s.name : x.strategy; };
      if (!l) return null;
      const quiet = (S.o.strategies || []).filter((x) => !l.some((y) => y.strategy === x.id)).slice(0, 6).map((x) => [name({ strategy: x.id }), '–']); // chiến lược chưa báo
      if (!l.length) return { v: 'Chưa có', text: true, sub: 'trong 60 phiên gần nhất', foot: rows(quiet) };
      const s = l[0], d = (x) => dm(ov.dateKey(x.time));
      return { v: s.side === 'buy' ? 'Mua' : 'Bán', text: true, cls: s.side === 'buy' ? 'up' : 'down', sub: esc(name(s)) + ', ' + d(s), 
        foot: size === 's' ? rows(l.slice(1, 6).map((x) => [x.strategy === s.strategy ? 'Lần trước ' + d(x) : name(x), x.side === 'buy' ? 'Mua' : 'Bán', x.side === 'buy' ? 'up' : 'down']).concat(quiet)) : '',
        viz: rows(l.slice(1, 11).map((x) => [name(x), (x.side === 'buy' ? 'Mua ' : 'Bán ') + d(x), x.side === 'buy' ? 'up' : 'down'])) };
    });

    // ---------- Dòng tiền ----------
    const part = (name, g) => (g && g.buyPct != null ? '<div class="tz-split"><span>' + name + ' ' + num(g.buyPct * 100) + '% mua</span><div class="ov-breadth-bar"><i class="bg-up" style="width:' + (g.buyPct * 100).toFixed(1) + '%"></i><i class="bg-down" style="width:' + (100 - g.buyPct * 100).toFixed(1) + '%"></i></div></div>' : '');
    add('dong-tien-ma', 'dong-tien', 'Dòng tiền trong phiên', ['w', 'w'], 'ov-s-flowbody', function () {
      const f = S.fl, a = f && f.active;
      if (a && !a.count && S.intra !== undefined && !S.ticksBusy) return { v: 'Chưa có lệnh', text: true, sub: 'khớp trong phiên' };
      if (!a || !a.count || a.buyPct == null) return null;
      // Mua trừ bán chủ động cộng dồn từ đầu phiên, vẽ lấp phần dưới các thanh.
      let sum = 0; const run = S.flowList().filter((t) => t.side === 'M' || t.side === 'B').map((t) => (sum += (t.side === 'M' ? 1 : -1) * t.price * t.vol)), st = Math.max(1, Math.ceil(run.length / 150));
      const big = [['Lệnh lớn', f.big], ['Siêu lớn', f.huge]].filter((x) => x[1].buyPct != null);
      return { v: ty(a.net), cls: dir(a.net), sub: (a.net >= 0 ? 'mua' : 'bán') + ' chủ động ròng' + (f.day ? ', phiên ' + dm(f.day) : ''), 
        foot: more([['Mua chủ động', ty(a.buy).replace('+', '')], ['Bán chủ động', ty(a.sell).replace('+', '')], big[0] ? ['Lệnh lớn ròng', ty(f.big.net), dir(f.big.net)] : null]), viz: [['Chủ động', a]].concat(big).map((x) => part(x[0], x[1])).join('') + (run.length > 5 ? '<div class="tz-fill">' + line(run.filter((x, i) => i % st === 0 || i === run.length - 1), dir(a.net)) + '</div>' : '') };
    }, stock);
    add('khoi-ngoai-ma', 'dong-tien', 'Khối ngoại', ['w', 'w'], 'ov-s-foreignbody', function () {
      const f = S.foreign;
      if (!f) return null;
      if (!f.rows || f.backup) return { none: true, sub: 'Chưa có số', tip: f.error || '' };
      const d = ov.foreignDays(f.rows, S.bars, S.rt && S.rt.foreign, 20), ok = d.filter((r) => !r.missing), l = last(ok);
      if (!l) return { v: 'Không có', text: true, sub: 'giao dịch khối ngoại' };
      const s5 = ok.slice(-5).reduce((a, r) => a + r.net, 0), s20 = ok.length >= 18 ? ok.reduce((a, r) => a + r.net, 0) : null, o = Array.isArray(S.fOwn) ? last(S.fOwn) : null;
      return { v: ty(l.net), cls: dir(l.net), sub: (l.live ? 'tạm tính' : 'phiên ' + dm(ov.dateKey(l.time))) + (ok.length >= 5 ? '. 5 phiên <b class="' + dir(s5) + '">' + ty(s5) + '</b>' : '') + (o && o.own != null ? '. Nắm ' + num(o.own, 1) + '%' : ''),
        foot: more([l.buyVal > 0 || l.sellVal > 0 ? ['Mua', ty(l.buyVal).replace('+', '')] : null, l.buyVal > 0 || l.sellVal > 0 ? ['Bán', ty(l.sellVal).replace('+', '')] : null, s20 == null ? null : [ok.length + ' phiên', ty(s20), dir(s20)]]), viz: bars(d.map((r) => (r.missing ? null : r.net))) };
    }, stock);
    add('so-lenh', 'dong-tien', 'Sổ lệnh', ['w', 's'], 'ov-s-bookbody', function (size) {
      const q = S.rt, l = S.tapeList || [], b = q && q.bids[0], a = q && q.asks[0], ref = q ? q.price - q.change : null, px = (p) => '<i class="' + dir(p - ref) + '">' + num(p, 2) + '</i>';
      const day = l.length ? dm(ov.dateKey(l[0].time)) : '', hm = (t) => new Date((t + 25200) * 1000).toISOString().slice(11, 16);
      // Bên phải: lệnh khớp mới nhất; bên trái dưới giá tốt nhất: các mức chờ kế tiếp.
      const lv = (x) => (x && x.price > 0 ? num(x.price, 2) + ' · ' + vol(x.vol || 0) : '–'), next = q ? [1, 2].filter((i) => (q.bids[i] && q.bids[i].price > 0) || (q.asks[i] && q.asks[i].price > 0)) : [];
      const viz = rows(l.slice(0, 14).map((t) => [hm(t.time) + '  ' + num(t.price, 2), vol(t.vol), t.side === 'M' ? 'up' : t.side === 'B' ? 'down' : '']));
      if (b && a && b.price > 0 && a.price > 0) return { v: px(b.price) + ' / ' + px(a.price), sub: 'mua ' + vol(b.vol || 0) + ', bán ' + vol(a.vol || 0), foot: size === 's' ? '' : rows(next.map((i) => [lv(q.bids[i]), lv(q.asks[i])])), viz: viz };
      return l.length ? { v: num(l[0].price, 2), sub: 'khớp cuối ' + hm(l[0].time) + ', ' + day, viz: viz } : null;
    }, stock);
    add('vong-quay-ma', 'dong-tien', 'Vòng quay vốn hóa', ['w', 's'], 'ov-s-turnbody', function () {
      const d = S.turn && S.turn.shares ? S.turnDaily() : null, s = d && d.length ? VST.turnover.summary(d, VST.turnover.buckets(d, '20d')) : null;
      if (!s) return null;
      const m = s.mult;
      return { v: num(s.last.ratio * 100, 2) + '%', sub: m == null ? 'phiên ' + dm(s.last.date) : 'gấp ' + num(m, 2) + ' lần TB20', tone: m >= 1.2 ? 'up' : m <= 0.8 ? 'down' : '',
        foot: more([['TB 20 phiên', s.avg20 == null ? null : num(s.avg20 * 100, 2) + '%'], S.turn.sector ? ['TB ngành', num(S.turn.sector.ratio * 100, 2) + '%'] : null]), viz: bars(d.slice(-20).map((x) => x.ratio), 'acc') };
    }, stock);

    // ---------- Cơ bản và định giá ----------
    add('dinh-gia-ma', 'co-ban', 'Dải định giá', ['w', 's'], 'ov-s-vbbody', (size) => H.valuation(S.vbCard, size), () => stock() || S.symbol === S.cfg.backtest.indexSymbol);
    add('chi-so', 'co-ban', 'Chỉ số cơ bản', ['w', 'w'], 'ov-s-fundbody', function (size) {
      const f = S.fund, ok = (x) => (x && !x.error ? x : null), q = S.quote();
      if (!f) return null;
      const d = ov.fundamentals(ok(f.ratio), ok(f.val), q && q.price), l = [['P/E', d.pe == null ? null : num(d.pe, 1)], ['P/B', d.pb == null ? null : num(d.pb, 2)], ['ROE', rp(d.roe)], ['Cổ tức', rp(d.dividendYield)], ['Biên LN gộp', rp(d.grossMargin)], ['Vốn hóa', d.mcap == null ? null : num(d.mcap / 1e9) + ' tỷ']].filter((x) => x[1] != null);
      const ext = [['Nợ / VCSH', d.debtToEquity == null ? null : num(d.debtToEquity, 2)], ['ROA', rp(d.roa)]].filter((x) => x[1] != null);
      return l.length ? { v: l[0][1], unit: ' ' + l[0][0], sub: l.length > 1 ? l[1][0] + ' ' + l[1][1] : '', foot: more([['EPS', d.eps == null ? null : num(d.eps) + ' đ'], ['Giá trị sổ sách', d.bvps == null ? null : num(d.bvps) + ' đ']]), viz: rows(l.slice(2).concat(ext)) } : null;
    }, stock);
    add('cung-nganh', 'co-ban', 'Cùng ngành', ['w', 's'], 'ov-s-peersbody', function (size) {
      const p = S.peers;
      if (!p || !p.rows || !p.rows.length) return null;
      const me = p.rows.find((r) => r.symbol === S.symbol);
      return { v: p.rank ? num(p.rank) : '–', unit: '/' + num(p.count), sub: 'vốn hóa ngành ' + esc(p.sector), foot: size === 's' ? '' : more([me && me.mcap ? ['Vốn hóa ' + S.symbol, ty(me.mcap).replace('+', '')] : null, me ? ['ROE ' + S.symbol, rp(me.roe)] : null, ['ROE giữa ngành', rp(p.median && p.median.roe)]]), viz: rows([['', 'ROE']].concat(p.rows.slice(0, 10).map((r) => [r.symbol, rp(r.roe) || '–', r.symbol === S.symbol ? 'ref' : '']))) };
    }, stock);
    add('bong-tuyet', 'co-ban', 'Bông tuyết cơ bản', ['w', 's'], 'ov-s-snowbody', function (size) {
      const r = c.snow && c.snow.res;
      if (!r || r.forSymbol !== S.symbol || r.none) return null;
      return { v: num(r.total), unit: '/30', cls: r.level >= 4 ? 'up' : r.level <= 2 ? 'down' : 'ref', sub: r.known < r.max ? 'có số liệu ' + r.known + '/' + r.max + ' mục' : 'đủ ' + r.max + ' mục', meter: r.total / 30 * 100, viz: rows(r.axes.map((a) => [a.full, a.known ? a.score + '/6' : '–'])) };
    }, stock);
    add('chung-quyen', 'co-ban', 'Chứng quyền', ['w', 'w'], 'ov-s-cwbody', function (size) {
      const l = c.cw && c.cw.rows;
      if (!l || !l.length) return null;
      const t = l.slice().sort((a, b) => b.value - a.value), s = l.reduce((a, r) => a + r.value, 0);
      return { v: num(l.length), sub: 'mã, giao dịch ' + num(s / 1e9, 1) + ' tỷ', viz: rows(t.slice(0, 10).map((r) => [r.sym, pct(r.chg, 1), dir(r.chg)])) };
    });

    // ---------- Tin tức ----------
    add('tin-ma', 'tin-tuc', 'Tin tức', ['w', 'w'], 'ov-s-newsbody', function (size) {
      const n = S.newsView, l = n && n.days ? n.hits : null;
      if (!l) return n && n.error ? { none: true, sub: 'Chưa có số', tip: n.error } : null;
      if (!l.length) return { v: 'Chưa có tin', text: true, sub: 'trong ' + n.days + ' ngày qua' };
      return size === 's' ? { v: num(l.length), sub: 'tin trong ' + n.days + ' ngày' }
        : { v: '', wide: true, text: true, viz: '<ul class="tz-news">' + l.slice(0, 8).map((x) => '<li><b>' + esc(x.title) + '</b> <span>· ' + VST.news.timeAgo(x.time) + '</span></li>').join('') + '</ul>' };
    });
    add('lanh-dao-ma', 'tin-tuc', 'Lãnh đạo mua bán', ['w', 'w'], 'ov-s-ins', function (size) {
      const k = c.insider, l = k && k.rows;
      if (!l) return null;
      if (!l.length) return { v: 'Chưa có', text: true, sub: 'công bố nào gần đây' };
      const d = new Date(); d.setFullYear(d.getFullYear() - 1);
      const y = l.filter((o) => o.d >= d.toISOString().slice(0, 10)), n = (k) => y.filter((o) => o.side === k).length, reg = y.filter((o) => o.k === 'reg').length, side = n('buy') + n('sell'); // l gồm cả công bố các năm trước
      return { v: num(y.length), sub: 'công bố trong một năm', foot: more([side || !reg ? null : ['Đăng ký giao dịch', num(reg)], side || y.length === reg ? null : ['Báo kết quả', num(y.length - reg)], n('buy') ? ['Công bố mua', num(n('buy')), 'up'] : null, n('sell') ? ['Công bố bán', num(n('sell')), 'down'] : null]), viz: rows(l.slice(0, 10).map((o) => [dm(o.d) || o.s, VST.InsiderCard.what(o).replace(/^Đăng ký /, 'ĐK '), o.side === 'buy' ? 'up' : o.side === 'sell' ? 'down' : ''])) };
    }, stock);
    return T;
  }

  VST.symbolTiles = { build: build, GROUPS: GROUPS };
})(typeof window !== 'undefined' ? window : globalThis);
