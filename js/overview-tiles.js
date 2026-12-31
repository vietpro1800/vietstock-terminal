// Mặt ô của Tổng quan thị trường (lưới ô js/wall.js): mỗi thẻ rút về một số chính + một dòng phụ + một hình nhỏ. Chỉ đọc kết quả các thẻ đã tính, không gọi mạng, không tính lại chỉ số.
// Thiếu số thì trả null: lưới ghi "đang tải" hoặc "Chưa có số" theo trạng thái của thẻ, không tự đặt số.
// VST.overviewTiles.build(c) → danh sách ô cho VST.Wall. c = { $ (tìm theo id), state, sparkDays, indices, bars(mã), cards: { health, fear, timing, ma, breadth, sector, flow, val, rs, bulletin, insider },
//   by() (ov.breadthBy của phiên), liquidity() → { today, ratio, share, approx } | null, hot(n) → mã GTGD lớn nhất, sess() → ov.session, run: { motion, report } }.
// GROUPS, và các hàm hình nhỏ (bars, line, rows, split) ở VST.overviewTiles._ cho kiểm thử: node tests/overview-tiles.test.js.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});
  // col: cột trái (0) / phải (1) ở màn rộng; điện thoại xếp theo thứ tự danh sách này.
  const GROUPS = [{ id: 'thi-truong', name: 'Thị trường', col: 0 }, { id: 'tam-ly', name: 'Tâm lý', col: 1 }, { id: 'dong-tien', name: 'Dòng tiền', col: 0 },
    { id: 'dinh-gia', name: 'Định giá', col: 1 }, { id: 'tin-tuc', name: 'Tin tức', col: 1 }];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const signed = (v, d) => ((v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d)).replace(/^[+−](?=[0.,]+$)/, '');
  const pct = (r, d) => signed(r * 100, d == null ? 2 : d) + '%';
  const dir = (v) => (v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');
  const ty = (v) => signed(v / 1e9, Math.abs(v) < 1e10 ? 1 : 0) + ' tỷ';
  const dm = (k) => (k ? k.slice(8, 10) + '/' + k.slice(5, 7) : '');
  const last = (a) => (a && a.length ? a[a.length - 1] : null);

  // ---------- Hình nhỏ ----------
  // Đường + vùng tô, co giãn theo ô.
  function line(vals, cls) {
    const s = VST.overview.spark(vals, 200, 60, 3);
    return s ? '<svg class="tz-line ' + (cls || '') + '" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="' + s.area + '"/><path class="l" d="' + s.line + '" vector-effect="non-scaling-stroke"/></svg>' : '';
  }
  // Cột: có số âm thì đường 0 nằm đúng chỗ, xanh / đỏ theo dấu; cls ép một màu.
  function bars(vals, cls) {
    const v = vals.map((x) => (x == null || !isFinite(x) ? null : x)), ok = v.filter((x) => x != null);
    if (ok.length < 2) return '';
    const hi = Math.max.apply(null, ok.concat(0)), lo = Math.min.apply(null, ok.concat(0)), span = hi - lo || 1, w = 200 / v.length, y = (x) => 2 + (hi - x) / span * 56;
    return '<svg class="tz-bars" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">' + v.map((x, i) => {
      if (x == null) return '';
      const a = y(Math.max(x, 0)), h = Math.max(1, y(Math.min(x, 0)) - a);
      return '<rect class="' + (cls || dir(x)) + (i === v.length - 1 ? ' now' : '') + '" x="' + (i * w + w * 0.15).toFixed(2) + '" width="' + (w * 0.7).toFixed(2) + '" y="' + a.toFixed(2) + '" height="' + h.toFixed(2) + '"/>';
    }).join('') + '</svg>';
  }
  // Hàng chữ nhỏ: [[tên, giá trị, lớp màu]].
  function rows(list) {
    return list.length ? '<ul class="tz-rows">' + list.map((r) => '<li><span>' + esc(r[0]) + '</span><b class="' + (r[2] || '') + '">' + esc(r[1]) + '</b></li>').join('') + '</ul>' : '';
  }
  // Danh sách tin [{ title, time (giây) }]: CSS tự hiện đủ số tin vừa chiều cao ô.
  const newsList = (list, n) => '<ul class="tz-news' + (list.length < n / 2 ? ' few' : '') + '">' + list.slice(0, n).map((x) => '<li><b>' + esc(x.title) + '</b> <span>· ' + VST.news.timeAgo(x.time) + '</span></li>').join('') + '</ul>';
  // Mặt ô của một thẻ tin: ô nhỏ chỉ ghi số tin. list null = đang tải.
  function newsFace(list, size, none) {
    if (!list) return null;
    if (!list.length) return { none: true, sub: none || 'Chưa có tin mới' };
    return size === 's' ? { v: String(list.length), sub: 'tin gần đây' } : { v: '', wide: true, text: true, list: true, viz: newsList(list, size === 'l' ? 14 : 8) };
  }
  // Thanh trần / tăng / đứng / giảm / sàn của một nhóm mã.
  function split(name, b) {
    const t = b.total || 1, w = (n) => (n / t * 100).toFixed(2) + '%';
    return '<div class="tz-split"><span>' + esc(name) + '</span><div class="ov-breadth-bar"><i class="bg-ceil" style="width:' + w(b.ceil) + '"></i><i class="bg-up" style="width:' + w(b.up - b.ceil) + '"></i><i class="bg-ref" style="width:' + w(b.flat) +
      '"></i><i class="bg-down" style="width:' + w(b.down - b.floor) + '"></i><i class="bg-floor" style="width:' + w(b.floor) + '"></i></div></div>';
  }

  // Mặt ô của thẻ Dải định giá (VST.PeBandsCard), dùng cho VN-Index và từng mã.
  // Xếp loại theo độ lệch chuẩn (như thẻ mở ra). Trong khoảng ±1σ mà số hiện tại vẫn cách trung bình từ 10% thì nói đúng là thấp / cao hơn bao nhiêu, không gọi là "quanh mức".
  const VZ = { p2: ['rất đắt so với', 'down'], p1: ['đắt hơn', 'down'], m: ['quanh mức', 'ref'], n1: ['rẻ hơn', 'up'], n2: ['rất rẻ so với', 'up'] };
  const more = (list) => rows(list.filter((x) => x && x[1] != null)); // vài dòng số lấp phần trống dưới ô (foot), bỏ dòng thiếu số
  function valuation(card, size) {
    const r = card && card.res, B = VST.peBands;
    if (!r) return null;
    if (r.current == null) return r.enough ? { v: '–', unit: ' ' + B.metric(card.metric).label, cls: '', sub: 'đang lỗ hoặc lãi quá nhỏ nên không so được, trung bình ' + num(r.mean, 1), viz: line(B.downsample(r.points.filter((p) => p.mult > 0), 120).map((p) => p.mult), 'acc') } : { none: true, sub: 'Chưa có số' };
    const zn = VZ[B.zone(r)] || null, m = B.metric(card.metric), sp = B.span(card.span), ok = r.points.filter((p) => p.mult > 0), pts = B.downsample(ok, 120), gap = r.mean > 0 ? r.current / r.mean - 1 : 0, far = zn && B.zone(r) === 'm' && Math.abs(gap) >= 0.1;
    const all = ok.map((p) => p.mult).sort((a, b) => a - b), avg = 'trung bình' + (size === 's' ? '' : ' ' + num(r.mean, 1) + (sp ? ' (' + esc(sp.title.toLowerCase()) + ')' : ''));
    return { v: num(r.current, 1), unit: ' ' + m.label, cls: '', tone: zn ? zn[1] : '', sub: zn ? far ? '<b class="ref">' + (gap < 0 ? 'thấp' : 'cao') + ' hơn ' + num(Math.abs(gap) * 100) + '%</b> so với ' + avg : '<b class="' + zn[1] + '">' + zn[0] + '</b> ' + avg : 'Chưa đủ lịch sử để so',
      foot: zn ? rows([['Trung vị', num(all[all.length >> 1], 1)], ['Thấp nhất', num(all[0], 1)], ['Cao nhất', num(all[all.length - 1], 1)]]) : '', viz: line(pts.map((p) => p.mult), 'acc') };
  }

  function build(c) {
    const $ = c.$, S = c.state, K = c.cards;
    const sec = (id) => { const e = $(id); return e ? e.closest('section') : null; };
    const z = (size, small, big) => (size === 'l' ? big : small);
    const T = [];
    const add = (id, group, title, size, body, face, more) => { const el = sec(body); if (el) T.push(Object.assign({ id: id, group: group, title: title, size: size, el: el, face: face }, more)); };

    // Chỉ số: đường dẫn sang Đồ thị kỹ thuật như trước.
    c.indices.forEach(function (ix, i) {
      T.push({ id: 'ix-' + ix.symbol, group: 'thi-truong', title: ix.name, size: i ? ['w', 's'] : ['l', 'w'], el: null, href: 'dashboard.html?symbol=' + encodeURIComponent(ix.symbol), face: function (size) {
        const b = c.bars(ix.symbol), q = VST.overview.quote(b);
        if (!q) return S.lastLoad || S.failAt ? { none: true, sub: 'Chưa có số' } : null;
        const cls = dir(q.chg);
        return { v: num(q.price, 2), sub: '<b class="' + cls + '">' + signed(q.chg, 2) + ' (' + pct(q.pct) + ')</b>', tone: cls, viz: line(b.slice(-(c.sparkDays || 60)).map((x) => x.close), cls) };
      } });
    });

    // ---------- Tâm lý ----------
    const ZONE = { hot: 'up', warm: 'up', cool: 'ref', cold: 'down' };
    add('nhiet-ke', 'tam-ly', 'Nhiệt kế thị trường', ['s', 's'], 'ov-mhl', function (size) {
      const r = K.health && K.health.res;
      if (!r) return null;
      const cls = ZONE[r.zone.id];
      return { v: String(r.last.score), unit: '/100', cls: cls, sub: r.zone.label + (size === 's' ? '' : '. Tỷ trọng cổ phiếu tham khảo ' + r.zone.alloc), meter: r.last.score,
        foot: size === 's' ? more([r.prev ? ['5 phiên trước', String(r.prev.score)] : null, ['Cổ phiếu tham khảo', r.zone.alloc]]) : '', viz: line(r.days.slice(-60).map((d) => d.score), cls) };
    });
    add('so-hai', 'tam-ly', 'Sợ hãi & Tham lam', ['s', 's'], 'ov-fg', function () {
      const r = K.fear.res, f = r && VST.fearGreed.at(r, 0);
      if (!f) return null;
      const was = (k, name) => { const x = VST.fearGreed.at(r, k); return x && x.value != null ? [name, num(x.value)] : null; };
      const cls = { xf: 'down', f: 'down', n: 'ref', g: 'up', xg: 'up' }[f.level], all = r.components ? r.components.length : 0;
      return { v: num(f.value), unit: '/100', cls: cls, sub: f.label + (r.n && r.n[f.index] < all ? ', chưa đủ thành phần' : ''), meter: f.value, foot: more([was(1, 'Phiên trước'), was(5, '1 tuần trước'), was(20, '1 tháng trước')]), viz: line(r.value.slice(-60), cls) };
    });
    add('do-rong', 'tam-ly', 'Độ rộng thị trường', ['w', 'w'], 'ov-breadth', function (size) {
      const by = c.by();
      if (!by || !by.hose.total) return null;
      const h = by.hose, more = [['HOSE', h], ['UPCoM', by.upcom]].concat(by.vn30 ? [['VN30', by.vn30]] : []).filter((x) => x[1].total);
      return { v: '<i class="up">▲' + num(h.up) + '</i> <i class="down">▼' + num(h.down) + '</i>', sub: size === 's' ? 'HOSE, ' + num(h.flat) + ' đứng giá' : 'HOSE, ' + num(h.flat) + ' mã đứng giá' + (h.ceil || h.floor ? ', ' + h.ceil + ' trần, ' + h.floor + ' sàn' : ''),
        tone: h.up >= h.down ? 'up' : 'down', viz: more.map((x) => split(x[0], x[1])).join('') };
    });
    const ST = { up: ['Tăng xác nhận', 'up'], press: ['Chịu áp lực', 'ref'], corr: ['Điều chỉnh', 'down'] };
    add('nhip', 'tam-ly', 'Nhịp thị trường', ['w', 's'], 'ov-mtm', function (size) {
      const l = K.timing && K.timing.last();
      if (!l) return null;
      const s = ST[l.state];
      return { v: s[0], text: true, cls: s[1], sub: l.dist + (size === 's' ? ' ngày phân phối' : ' ngày phân phối trong 25 phiên'), viz: line(K.timing.res.days.slice(-z(size, 60, 120)).map((d) => d.close), s[1]) };
    });
    add('ma', 'tam-ly', 'Mã trên đường MA', ['s', 's'], 'ov-ma', function (size) {
      if (!K.ma.data) return null;
      const M = VST.maBreadth, p = K.ma.pointsOf(), l = last(p), sh = (d) => (x) => M.share(x.hist.all, 1 << M.PERIODS.indexOf(d)).pct, m = l && sh(50)(l);
      if (m == null) return null;
      const cls = m >= 50 ? 'up' : m < 30 ? 'down' : 'ref', o = (d) => { const v = sh(d)(l); return v == null ? '' : 'MA' + d + ' ' + num(v) + '%'; };
      return { v: num(m) + '%', cls: cls, sub: 'trên MA50' + (size === 's' ? '' : '. ' + [o(20), o(200)].filter(Boolean).join(', ')), meter: m, foot: size === 's' ? more([20, 200].map((d) => { const v = sh(d)(l); return v == null ? null : ['trên MA' + d, num(v) + '%']; })) : '', viz: line(p.map(sh(50)), cls) };
    });
    add('do-rong-nc', 'tam-ly', 'Độ rộng nâng cao', ['s', 's'], 'ov-bav', function (size) {
      const v = K.breadth && K.breadth.view, m = v && last(v.mcc);
      if (m == null) return null;
      return { v: signed(m, 0), cls: dir(m), sub: 'McClellan' + (size === 's' ? '' : m > 0 ? ', phe mua chiếm ưu thế' : ', phe bán chiếm ưu thế'),
        foot: more([5, 20].map((k) => { const x = v.mcc[v.mcc.length - 1 - k]; return x == null ? null : [k + ' phiên trước', signed(x, 0), dir(x)]; })), viz: bars(v.mcc.slice(-z(size, 30, 60))) };
    });

    // ---------- Dòng tiền ----------
    add('noi-bat', 'dong-tien', 'Nổi bật phiên', ['w', 's'], 'ov-hot', function (size) {
      const l = c.liquidity();
      if (!l || !(l.today > 0)) return null;
      const r = l.ratio, cls = r == null ? '' : r >= 1.2 ? 'up' : r <= 0.8 ? 'down' : 'ref';
      return { v: (l.approx ? '≈ ' : '') + num(l.today / 1e9), unit: ' tỷ', sub: r == null ? 'Giá trị khớp lệnh' : '<b class="' + cls + '">× ' + num(r, 2) + '</b> TB20' + (l.share < 1 ? ' cùng giờ' : ''), tone: cls,
        viz: rows(c.hot(10).map((x) => [x.symbol, x.pct == null ? '–' : pct(x.pct), dir(x.pct || 0)])) };
    });
    add('khoi-ngoai', 'dong-tien', 'Khối ngoại', ['w', 'w'], 'ov-foreign', function () {
      const f = (S.fRows || []).filter((r) => !r.missing), l = last(f);
      if (!l) return null;
      const s5 = f.slice(-5).reduce((a, r) => a + r.net, 0), s20 = f.reduce((a, r) => a + r.net, 0);
      return { v: ty(l.net), cls: dir(l.net), sub: (l.live ? 'tạm tính' : 'phiên ' + dm(VST.overview.dateKey(l.time))) + (f.length >= 5 ? '. 5 phiên <b class="' + dir(s5) + '">' + ty(s5) + '</b>' : ''),
        foot: more([l.buyVal > 0 ? ['Mua', ty(l.buyVal).replace('+', '')] : null, l.sellVal > 0 ? ['Bán', ty(l.sellVal).replace('+', '')] : null, f.length >= 18 ? [f.length + ' phiên', ty(s20), dir(s20)] : null]), viz: bars(S.fRows.map((r) => (r.missing ? null : r.net))) };
    });
    add('tac-dong', 'dong-tien', 'Tác động chỉ số', ['w', 's'], 'ov-impact', function (size) {
      const t = S.impactTop;
      if (!t || !(t.up.length || t.down.length)) return null;
      const u = t.up[0], d = t.down[0], m = !d || (u && u.points >= -d.points) ? u : d;
      const n = 8, col = (l, cls) => rows(l.slice(0, n).map((x) => [x.symbol, signed(x.points, 2), cls]));
      return { v: esc(m.symbol) + ' ' + signed(m.points, 2), cls: dir(m.points), sub: 'điểm ' + (t.ix === 'VN30' ? 'VN30' : 'VN-Index') + (m === u ? ', kéo mạnh nhất' : ', đè mạnh nhất'), viz: '<div class="tz-two">' + col(t.up, 'up') + col(t.down, 'down') + '</div>' };
    });
    add('nganh', 'dong-tien', 'Dòng tiền theo ngành', ['w', 's'], 'ov-flow', function (size) {
      const a = K.flow && K.flow.agg, m = a && a.slice().sort((x, y) => y.value - x.value)[0];
      if (!m) return null;
      const l = a.slice().sort((x, y) => y.value - x.value), W = 200, H = z(size, 100, 130), r = VST.heatmap.squarify(l.map((g) => g.value), 0, 0, W, H);
      const steps = (VST.config && VST.config.flow && VST.config.flow.steps) || [0.5, 1, 2, 3];
      return { v: esc(m.sector), text: true, sub: num(m.value / 1e9) + ' tỷ' + (m.pct == null ? '' : ', <b class="' + dir(m.pct) + '">' + signed(m.pct, 2) + '%</b>'), viz: '<div class="tz-map">' + l.map((g, i) => {
        const b = r[i], show = b.w > 50 && b.h > 26;
        return '<i class="hm-' + VST.flow.bucket(g.pct, steps) + '" style="left:' + (b.x / W * 100).toFixed(2) + '%;top:' + (b.y / H * 100).toFixed(2) + '%;width:' + (b.w / W * 100).toFixed(2) + '%;height:' + (b.h / H * 100).toFixed(2) + '%">' + (show ? esc(g.sector) : '') + '</i>';
      }).join('') + '</div>' };
    });
    add('vao-ra', 'dong-tien', 'Tiền vào / ra theo ngành', ['w', 's'], 'ov-sfl', function (size) {
      const k = K.sector, d = k && k.days.length ? k.list() : null;
      if (!d || !d.length) return null;
      const n = Math.min(k.k, d.length), t = VST.sectorFlow.table(VST.sectorFlow.matrix(d, VST.universe.info), n), up = t.filter((r) => r.net > 0), dn = t.filter((r) => r.net < 0).reverse(), m = up[0] || dn[0];
      if (!m) return null;
      const f = (r) => ty(r.net * 1e6);
      return { v: esc(m.sector), text: true, cls: dir(m.net), sub: (up[0] ? 'hút ' : 'mất ') + f(m).replace(/^[+−]/, '') + ' trong ' + n + ' phiên', viz: rows(t.filter((r) => r !== m && r.net).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, 10).map((r) => [r.sector, f(r), dir(r.net)])) };
    });
    add('vong-quay', 'dong-tien', 'Vòng quay vốn hóa', ['s', 's'], 'ov-turn', function () {
      const d = S.turn && S.turn.daily, s = d && VST.turnover.summary(d, VST.turnover.buckets(d, '20d'));
      if (!s) return null;
      const m = s.mult;
      return { v: num(s.last.ratio * 100, 2) + '%', sub: m == null ? 'phiên ' + dm(s.last.date) : 'gấp ' + num(m, 2) + ' lần TB20', tone: m >= 1.2 ? 'up' : m <= 0.8 ? 'down' : '',
        foot: more([['TB 20 phiên', s.avg20 == null ? null : num(s.avg20 * 100, 2) + '%']]), viz: bars(d.slice(-20).map((x) => x.ratio), 'acc') };
    });
    add('radar', 'dong-tien', 'Radar', ['s', 's'], 'ov-radar-grid', function (size) {
      if (!S.radarSyms.length) return null;
      const live = c.sess().live, n = S.feed.length;
      if (!live && !n) return { v: 'Nghỉ', text: true, sub: 'quét 9:00 đến 14:45', tone: '' };
      return { v: String(n), sub: size === 's' ? 'sự kiện' : 'sự kiện, đang quét ' + S.radarSyms.length + ' mã', cls: '', foot: size === 's' ? rows(S.feed.slice(0, 6).map((e) => [e.symbol, e.label])) : '', viz: rows(S.feed.slice(0, 10).map((e) => [e.symbol, e.label])) };
    });

    // ---------- Định giá ----------
    add('dinh-gia', 'dinh-gia', 'Dải định giá VN-Index', ['w', 's'], 'ov-vb', (size) => valuation(K.val, size));
    add('rs', 'dinh-gia', 'Sức mạnh giá RS', ['w', 's'], 'ov-rsr', function (size) {
      const k = K.rs;
      if (!k || !k.res) return null;
      const l = VST.rsRating.pick(k.res, { view: 'top', min: k.hasVal ? 5e9 : 0, max: 11 });
      if (!l.length) return null;
      return { v: esc(l[0].symbol) + ' ' + l[0].rs, sub: 'mạnh nhất' + (size === 's' ? '' : ', GTGD từ 5 tỷ'), viz: rows(l.slice(1).map((r) => [r.symbol, String(r.rs)])) };
    });

    // ---------- Tin tức ----------
    const acts = [];
    if (c.run.motion) acts.push({ label: '▶ Xem bản tin', title: 'Bản tin động có hình và nhạc', run: c.run.motion });
    if (c.run.report) acts.push({ label: 'Báo cáo VN-Index', title: 'Báo cáo phân tích kỹ thuật VN-Index', run: c.run.report });
    add('ban-tin', 'tin-tuc', 'Bản tin thị trường', ['w', 'w'], 'ov-bul', function () {
      const b = K.bulletin && K.bulletin.b;
      return b ? { v: esc(b.headline), text: true, wide: true, sub: (b.morning ? 'Trước phiên ' : b.week ? 'Tuần, đến ' : b.live ? 'Tạm tính ' : 'Phiên ') + dm(b.date) } : null;
    }, { acts: acts });
    add('tin', 'tin-tuc', 'Tin thị trường', ['l', 'l'], 'ov-news', (size) => newsFace(S.news, size));
    add('lanh-dao', 'tin-tuc', 'Lãnh đạo mua bán', ['w', 'w'], 'ov-ins', function (size) {
      const k = K.insider, l = k && k.rows;
      if (!l) return null;
      const deal = l.filter((o) => o.side && /\d/.test(VST.InsiderCard.what(o))); // công bố đã rõ mua hay bán bao nhiêu
      return { v: num(l.length), sub: 'công bố trong ' + k.p.days + ' ngày', viz: rows((deal.length ? deal : l).slice(0, 10).map((o) => [o.s, VST.InsiderCard.what(o), o.side === 'buy' ? 'up' : o.side === 'sell' ? 'down' : ''])) };
    });
    return T;
  }

  VST.overviewTiles = { build: build, GROUPS: GROUPS, _: { line: line, bars: bars, rows: rows, split: split, signed: signed, ty: ty, num: num, pct: pct, dir: dir, esc: esc, dm: dm, valuation: valuation, newsFace: newsFace } };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.overviewTiles;
})(typeof window !== 'undefined' ? window : globalThis);
