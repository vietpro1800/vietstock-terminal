// Mặt ô của Tổng quan Thị Trường Mỹ (lưới ô js/wall.js), hai lưới: cả thị trường (build) và một mã (symbol). Mỗi thẻ rút về một số chính + một dòng phụ + một hình nhỏ; chỉ đọc số trang và các thẻ đã tính, không gọi mạng.
// Thiếu số thì trả null: lưới ghi "đang tải", hoặc "Chưa có số" khi nguồn hỏng (bad), không tự đặt số.
// c chung = { $, state, health (VST.UsHealth), fund (VST.usFundCards), pat (PatternCard), fmt: { num, price, pct, usd, shown, name }, change(mã) → { price, pct } | null, scope('sp500' | 'ndx' | 'all'), index: [{ id, label }], idxLabel, periodText,
//   indexVals() → đường của thẻ Diễn biến, news(), symQuote(), symVals(), asset(mã), alerts() → [[chữ, giá trị]] }. Kiểm thử: node tests/wall-world.test.js.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});
  const GROUPS = [{ id: 'chi-so', name: 'Chỉ số', col: 0 }, { id: 'suc-khoe', name: 'Sức khỏe thị trường', col: 1 }, { id: 'co-phieu', name: 'Cổ phiếu', col: 0 }, { id: 'tin-tuc', name: 'Tin tức, theo dõi, cảnh báo', col: 1 }];
  const SYM_GROUPS = [{ id: 'ky-thuat', name: 'Giá và kỹ thuật', col: 0 }, { id: 'co-ban', name: 'Cơ bản', col: 1 }, { id: 'tin-tuc', name: 'Cùng ngành, tin tức', col: 1 }];

  function kit(c) {
    const H = VST.overviewTiles._, f = c.fmt, T = [];
    return { H: H, f: f, T: T, sg: (v) => (v == null || !isFinite(v) ? '' : v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'ref'),
      more: (list) => H.rows(list.filter((x) => x && x[1] != null && x[1] !== '–')), err: (k) => () => c.state.errors[k] || '',
      dl: (list, k) => '<dl class="tz-px' + (k ? ' ' + k : '') + '">' + list.filter((x) => x && x[1] != null && x[1] !== '–').map((x) => '<div><dt>' + x[0] + '</dt><dd class="' + (x[2] || '') + '">' + x[1] + '</dd></div>').join('') + '</dl>',
      add: function (id, group, title, size, body, face, bad, extra) {
        const b = c.$(body), el = b && b.closest('section');
        if (el) T.push(Object.assign({ id: id, group: group, title: title, size: size, el: el, face: face, bad: bad }, extra));
      } };
  }

  function build(c) {
    const S = c.state, k = kit(c), H = k.H, f = k.f, sg = k.sg, more = k.more, add = k.add, esc = H.esc, rows = H.rows, line = H.line, M = VST.usMarket, nf = f.num;

    // ---------- Chỉ số: bấm mở Đồ thị kỹ thuật ----------
    c.index.forEach(function (ix) {
      const fear = ix.id === 'VIXUS'; // VIX tăng là xấu: tô màu ngược
      k.T.push({ id: 'ix-' + ix.id.toLowerCase(), group: 'chi-so', title: ix.label, size: { SPX: ['l', 'w'], NASDAQ: ['w', 's'] }[ix.id] || ['s', 's'], el: null, href: 'dashboard.html?symbol=' + ix.id, bad: k.err('quotes'), face: function (z) {
        const q = c.change(ix.id), b = S.hist[ix.id];
        if (!q) return null;
        const col = (v) => sg(fear && v != null ? -v : v), cls = col(q.pct), per = (p) => (b ? M.periodChange(b, p, q.price) : null), v = b ? b.slice(-60).map((x) => x.close).concat(q.at ? [q.price] : []) : [];
        const long = [['1 tháng', per('m1')], ['Từ đầu năm', per('ytd')], ['1 năm', per('y1')]].map((x) => [x[0], x[1] == null ? null : f.pct(x[1], 1), col(x[1])]), year = b && z === 'l' ? b.slice(-252) : null;
        const chart = v.length > 2 ? line(v, cls || 'ref') : '';
        return { v: nf(q.price, 2), sub: q.pct == null ? '' : '<b class="' + cls + '">' + f.pct(q.pct) + '</b>' + (z === 's' ? '' : ' 1 ngày'), tone: cls, foot: more(long),
          viz: z === 'l' ? k.dl(long.concat(year ? [['Cao 1 năm', nf(Math.max.apply(null, year.map((x) => x.high || x.close)), 0)], ['Thấp 1 năm', nf(Math.min.apply(null, year.map((x) => x.low || x.close)), 0)]] : [])) + (chart ? '<div class="tz-fill">' + chart + '</div>' : '') : chart };
      } });
    });
    add('dien-bien', 'chi-so', 'Diễn biến chỉ số', ['w', 'w'], 'usp-chart', function (z) {
      const d = c.indexVals();
      if (!d || d.vals.length < 2 || d.pct == null) return null;
      return { v: f.pct(d.pct, 1), cls: sg(d.pct), sub: esc(c.idxLabel[S.chartIdx] || S.chartIdx) + ', ' + c.periodText[S.chartP], viz: line(d.vals, sg(d.pct)) };
    }, k.err('hist'));

    // ---------- Sức khỏe thị trường ----------
    const h = c.health || {}, ask = () => { const e = c.$('usp-mhl'); return e && e.querySelector('.us-ask') ? { v: 'Chưa tải', text: true, sub: 'bấm vào để tải một lần' } : null; };
    add('nhiet-ke', 'suc-khoe', 'Nhiệt kế thị trường Mỹ', ['s', 's'], 'usp-mhl', function (z) {
      const r = h.mhl && h.mhl.res;
      if (!r) return ask();
      const cls = { hot: 'up', warm: 'up', cool: 'ref', cold: 'down' }[r.zone.id];
      return { v: String(r.last.score), unit: '/100', cls: cls, sub: r.zone.label, meter: r.last.score, foot: more([r.prev ? ['5 phiên trước', String(r.prev.score)] : null, ['Cổ phiếu tham khảo', r.zone.alloc]]), viz: line(r.days.slice(-60).map((d) => d.score), cls) };
    });
    add('rs', 'suc-khoe', 'Sức mạnh giá RS', ['s', 's'], 'usp-rsr', function (z) {
      const r = h.rsr && h.rsr.res;
      if (!r) return ask();
      const l = VST.rsRating.pick(r, { view: 'top', min: 0, max: 13 }), it = l.slice(1).map((x) => [f.shown(x.symbol), String(x.rs)]);
      return l.length ? { v: esc(f.shown(l[0].symbol)) + ' ' + l[0].rs, sub: 'mạnh nhất', viz: rows(it), foot: z === 's' ? rows(it.slice(0, 6)) : '' } : null;
    });
    add('do-rong', 'suc-khoe', 'Độ rộng thị trường', ['w', 'w'], 'usp-breadth', function (z) {
      const b = S.screener ? M.breadth(c.scope('sp500')) : null;
      if (!b || !b.total) return null;
      const n = M.breadth(c.scope('ndx')), part = (name, x) => { const w = (v) => (v / x.total * 100).toFixed(1) + '%'; return x.total ? '<div class="tz-split"><span>' + name + '</span><div class="ov-breadth-bar"><i class="bg-up" style="width:' + w(x.up) + '"></i><i class="bg-ref" style="width:' + w(x.flat) + '"></i><i class="bg-down" style="width:' + w(x.down) + '"></i></div></div>' : ''; };
      const list = more([['Tăng từ 5%', nf(b.up5, 0) + ' mã', 'up'], ['Giảm từ 5%', nf(b.down5, 0) + ' mã', 'down'], b.mcapUpPct == null ? null : ['Vốn hóa đang tăng', nf(b.mcapUpPct, 0) + '%']]);
      return { v: '<i class="up">▲' + b.up + '</i> <i class="down">▼' + b.down + '</i>', sub: 'mã trong S&amp;P 500', tone: b.up >= b.down ? 'up' : 'down', foot: list, viz: part('S&amp;P 500', b) + part('Nasdaq 100', n) };
    }, k.err('screener'));
    add('nhip', 'suc-khoe', 'Nhịp thị trường', ['w', 's'], 'usp-mtm', function (z) {
      const l = h.mtm && h.mtm.last && h.mtm.last();
      if (!l) return null;
      const s = { up: ['Tăng xác nhận', 'up'], press: ['Chịu áp lực', 'ref'], corr: ['Điều chỉnh', 'down'] }[l.state];
      return { v: s[0], text: true, cls: s[1], sub: l.dist + (z === 's' ? ' ngày phân phối' : ' ngày phân phối trong 25 phiên'), viz: line(h.mtm.res.days.slice(-90).map((d) => d.close), s[1]) };
    });
    add('do-rong-nc', 'suc-khoe', 'Độ rộng nâng cao', ['w', 's'], 'usp-bav', function (z) {
      const v = h.bav && h.bav.view, a = v && v.mcc, m = a && a[a.length - 1];
      if (m == null) return ask();
      return { v: H.signed(m, 0), cls: H.dir(m), sub: 'McClellan' + (z === 's' ? '' : m > 0 ? ', phe mua chiếm ưu thế' : ', phe bán chiếm ưu thế'), foot: more([5, 20].map((n) => { const x = a[a.length - 1 - n]; return x == null ? null : [n + ' phiên trước', H.signed(x, 0), H.dir(x)]; })), viz: H.bars(a.slice(-45)) };
    });

    // ---------- Cổ phiếu ----------
    add('nganh', 'co-phieu', '11 ngành S&P 500', ['l', 'w'], 'usp-sectors', function (z) {
      const d = S.secList, l = d && d.list.filter((x) => x.v != null);
      if (!l || !l.length) return null;
      const it = (x) => [x.name, f.pct(x.v), sg(x.v)];
      return { v: esc(l[0].name), text: true, sub: '<b class="' + sg(l[0].v) + '">' + f.pct(l[0].v) + '</b>, mạnh nhất ' + d.text + (d.bench == null || z === 's' ? '' : ', S&amp;P 500 ' + f.pct(d.bench)), viz: rows(l.slice(1).map(it)), foot: z === 's' ? rows(l.slice(1, 6).map(it)) : '' };
    }, k.err('quotes'));
    add('noi-bat', 'co-phieu', 'Cổ phiếu nổi bật', ['l', 'w'], 'usp-movers', function (z) {
      if (!S.screener) return null;
      const r = c.scope('sp500'), up = M.movers(r, 'gainers', 12).filter((x) => x.pct > 0), dn = M.movers(r, 'losers', 12).filter((x) => x.pct < 0), m = up[0] || dn[0], it = (x) => [x.ticker, f.pct(x.pct, 1), sg(x.pct)];
      if (!m) return null;
      return { v: esc(m.ticker), text: true, sub: '<b class="' + sg(m.pct) + '">' + f.pct(m.pct, 1) + '</b>, ' + (up[0] ? 'tăng' : 'giảm') + ' mạnh nhất S&amp;P 500', tone: sg(m.pct), viz: '<div class="tz-two">' + rows(up.slice(1).map(it)) + rows(dn.map(it)) + '</div>', foot: z === 's' ? rows(dn.slice(0, 4).map(it)) : '' };
    }, k.err('screener'));

    // ---------- Tin tức, lịch, cảnh báo ----------
    add('theo-doi', 'tin-tuc', 'Danh mục theo dõi', ['l', 'w'], 'usp-watch', function (z) {
      if (!S.watch.length) return { v: 'Trống', text: true, sub: 'mở một mã rồi bấm Theo dõi' };
      const l = S.watch.map((s) => ({ s: f.shown(s), q: c.change(s) })).filter((x) => x.q);
      if (!l.length) return null;
      const up = l.filter((x) => x.q.pct > 0).length, dn = l.filter((x) => x.q.pct < 0).length, it = rows(l.map((x) => [x.s + '  ' + f.price(x.q.price), f.pct(x.q.pct), sg(x.q.pct)]));
      return { v: '<i class="up">▲' + up + '</i> <i class="down">▼' + dn + '</i>', sub: 'trong ' + S.watch.length + ' mã đang theo dõi', tone: up >= dn ? 'up' : 'down', viz: it, foot: z === 's' ? it : '' };
    }, k.err('quotes'));
    add('tin', 'tin-tuc', 'Tin chứng khoán Mỹ', ['w', 'l'], 'usp-news', (z) => H.newsFace(S.newsAll.length ? c.news() : null, z, 'Chưa có tin trong 7 ngày'), k.err('news'));
    add('lich-bao-cao', 'tin-tuc', 'Lịch báo cáo lợi nhuận', ['s', 's'], 'usp-cal', () => ({ v: '2 tuần tới', text: true, sub: 'bấm để xem công ty nào sắp công bố' })); // khung nhúng của trang ngoài, không đọc được số
    add('canh-bao', 'tin-tuc', 'Cảnh báo giá', ['s', 's'], 'usp-al-list', function (z) {
      const l = c.alerts();
      return { v: String(l.length), sub: l.length ? 'cảnh báo đang chờ' : 'chưa đặt cảnh báo nào', viz: rows(l), foot: z === 's' ? rows(l) : '' };
    });
    return k.T;
  }

  // ---------- Một mã ----------
  function symbol(c) {
    const S = c.state, k = kit(c), H = k.H, f = k.f, sg = k.sg, more = k.more, esc = H.esc, rows = H.rows, line = H.line, nf = f.num, F = VST.usFund, M = VST.usMarket;
    const add = (id, group, title, size, body, face, bad, extra) => k.add(id, group, title, size, body, (z) => (S.sym ? face(z) : null), bad, extra), dead = () => S.symErr || '';
    const stats = () => { const q = c.symQuote(); return S.symBars ? M.stats(S.symBars, S.sym === 'SPX' ? null : S.longHist.SPX, q && q.price) : null; };
    const press = (id, label, title) => ({ label: label, title: title, run: () => c.$(id).click(), show: () => !c.$(id).hidden });

    // Ô giá của mã: giá, vài mốc và nút hay dùng ngay trên ô; nút Theo dõi nằm trong phần nở ra.
    add('gia-ma', 'ky-thuat', 'Giá của mã', ['l', 'l'], 'usp-s-price', function (z) {
      const q = c.symQuote(), a = c.asset(S.sym), title = '<b class="tw-sym">' + esc(f.shown(S.sym)) + '</b> ' + esc(a ? a.name : '');
      if (!q) return S.symErr ? { none: true, title: title, sub: 'Chưa có số', tip: S.symErr } : { wait: true, title: title };
      const cls = sg(q.pct), t = S.quotes[S.sym], chg = t && t.prev ? q.price - t.prev : null, s = stats(), r = c.row(S.sym);
      const list = [['1 tháng', s && f.pct(s.m1, 1), sg(s && s.m1)], z === 'l' ? ['3 tháng', s && f.pct(s.m3, 1), sg(s && s.m3)] : null, ['Đầu năm', s && f.pct(s.ytd, 1), sg(s && s.ytd)], ['1 năm', s && f.pct(s.y1, 1), sg(s && s.y1)], ['Đỉnh 1N', s && f.price(s.hi)], ['Đáy 1N', s && f.price(s.lo)], z === 'l' && t && t.prev ? ['Đóng trước', f.price(t.prev)] : null, r && r.mcap ? ['Vốn hóa', f.usd(r.mcap)] : null, z === 'l' && s && s.avgValue && r ? ['GTGD TB', f.usd(s.avgValue).replace(' triệu $', ' tr $')] : null];
      return { title: title, v: f.price(q.price), cls: cls, unit: z === 's' ? '' : '<i class="' + cls + '">' + (chg != null && z === 'l' ? (chg > 0 ? '+' : '') + nf(chg, 2) + ' (' + f.pct(q.pct) + ')' : f.pct(q.pct)) + '</i>',
        sub: z === 's' ? '<b class="' + cls + '">' + f.pct(q.pct) + '</b>' : esc(c.kindText(S.sym)), viz: (z === 'l' ? '<div class="tz-stack">' : '') + k.dl(list) + (z === 'l' ? (s && s.pos != null ? '<div class="tz-band" title="Giá đang ở đâu giữa đáy và đỉnh một năm" style="--p:' + (s.pos * 100).toFixed(1) + '%"><i></i></div>' : '') + '</div>' : '') };
    }, null, { acts: [press('usp-s-chart', 'Đồ thị kỹ thuật', 'Mở Đồ thị kỹ thuật của mã này'), press('usp-s-report', 'Báo cáo 1 trang', 'Báo cáo tóm tắt mã này trong một trang'), press('usp-s-alert', 'Đặt cảnh báo', 'Báo khi giá chạm mức bạn đặt')] });
    add('gia', 'ky-thuat', 'Diễn biến giá', ['l', 'w'], 'usp-s-chartbody', function (z) {
      const d = c.symVals();
      if (!d || d.vals.length < 2 || d.pct == null) return null;
      return { v: f.pct(d.pct, 1), cls: sg(d.pct), sub: c.periodText[S.symP] + (d.bench == null ? '' : ', S&amp;P 500 ' + f.pct(d.bench, 1)), viz: line(d.vals, sg(d.pct)) };
    }, dead);
    add('so-lieu', 'ky-thuat', 'Số liệu chính', ['l', 'w'], 'usp-s-stats', function (z) {
      const s = stats(), ix = (c.asset(S.sym) || {}).kind === 'index';
      if (!s) return null;
      const list = [['Biến động năm hóa', s.vol == null ? null : nf(s.vol, 1) + '%'], ['Beta', s.beta == null ? null : nf(s.beta, 2)], ['So S&P 500 1 năm', s.rel1y == null ? null : (s.rel1y > 0 ? '+' : '') + nf(s.rel1y, 1) + ' điểm %', sg(s.rel1y)], ix ? null : ['GTGD TB 20 phiên', f.usd(s.avgValue)], ['Cao nhất 52 tuần', f.price(s.hi)], ['Thấp nhất 52 tuần', f.price(s.lo)]];
      const q = c.symQuote(), off = q && s.hi > 0 ? (q.price / s.hi - 1) * 100 : null;
      if (off == null) return null;
      return { v: f.pct(off, 1), cls: off > -3 ? 'up' : s.pos < 0.25 ? 'down' : 'ref', sub: 'so với đỉnh 52 tuần', meter: s.pos == null ? null : s.pos * 100, viz: more(list), foot: z === 's' ? more(list) : '' };
    }, dead);
    add('mau-hinh', 'ky-thuat', 'Mẫu hình kỹ thuật', ['w', 's'], 'usp-s-patbody', function (z) {
      const l = c.pat && c.pat.list();
      if (!l || !l.length) return null;
      const g = l[0].hit, name = (x) => VST.patterns.get(x.id).label, st = (x) => (x.forming ? 'đang hình thành' : x.state === 'stop' ? 'đã hỏng' : 'báo ' + (x.dir > 0 ? 'tăng' : 'giảm')), cls = (x) => (x.state === 'stop' ? '' : x.dir > 0 ? 'up' : 'down');
      return { v: esc(name(g)), text: true, cls: cls(g), sub: st(g) + (l.length > 1 ? ', còn ' + (l.length - 1) + ' mẫu' : ''), viz: rows(l.slice(1, 11).map((x) => [name(x.hit), st(x.hit), cls(x.hit)])), foot: z === 's' ? rows(l.slice(1, 6).map((x) => [name(x.hit), x.hit.dir > 0 ? '▲' : '▼', cls(x.hit)])) : '' };
    }, dead);
    add('hoi-chan', 'ky-thuat', 'Hội chẩn kỹ thuật', ['w', 's'], 'usp-s-consult', function (z) {
      const r = S.cs, s = r && r.cards[r.cards.length - 1];
      if (!s) return null;
      const part = rows(r.cards.slice(0, -1).map((x) => [x.label.charAt(0) + x.label.slice(1).toLowerCase(), nf(x.score * 100, 0)]));
      return { v: esc(r.verdict.charAt(0) + r.verdict.slice(1).toLowerCase()), text: true, cls: { 'MUA': 'up', 'BÁN': 'down' }[r.verdict] || 'ref', sub: 'điểm ' + nf(s.score * 100, 0) + '/100', meter: s.score * 100, viz: part, foot: z === 's' ? part : '' };
    }, dead);

    const D = () => { const d = (c.fund && c.fund.state.data) || {}; return { fin: d.fin && d.fin.fin, ins: d.ins && d.ins.ins, none: d.fin && d.fin.none }; }, E = (key) => () => { const e = c.fund && c.fund.state.err[key]; return e ? e.message || 'Chưa tải được số liệu' : ''; };
    const cash = (v) => (v < 0 ? '−' + f.usd(-v) : f.usd(v)); // lỗ thì ghi dấu trừ
    add('ket-qua', 'co-ban', 'Kết quả kinh doanh', ['l', 'w'], 'usp-fin', function (z) {
      const d = D().fin, r = c.row(S.sym);
      if (!d) return D().none ? { v: '–', sub: 'chưa có hồ sơ báo cáo quý' } : null;
      const m = F.metrics(d, c.cap(r)), g = (v) => (v == null ? null : f.pct(v, 1)), list = [['Doanh thu 4 quý', m.rev == null ? null : f.usd(m.rev)], ['Lợi nhuận 4 quý', m.net == null ? null : cash(m.net), m.net < 0 ? 'down' : ''], ['Doanh thu so cùng kỳ', g(m.revQ), sg(m.revQ)], ['Lợi nhuận so cùng kỳ', g(m.netQ), sg(m.netQ)],
        ['Biên lợi nhuận', m.margin == null ? null : nf(m.margin, 1) + '%'], ['ROE', m.roe == null ? null : nf(m.roe, 1) + '%'], ['P/S', m.ps == null ? null : nf(m.ps, 1)], ['P/B', m.pb == null ? null : nf(m.pb, 1)]];
      const v = m.pe != null ? { v: nf(m.pe, 1), unit: ' P/E', sub: 'theo lợi nhuận 4 quý' } : m.net != null ? { v: cash(m.net), cls: m.net < 0 ? 'down' : '', sub: 'lợi nhuận 4 quý' } : m.rev != null ? { v: f.usd(m.rev), sub: 'doanh thu 4 quý' } : null;
      return v && Object.assign(v, { viz: more(list), foot: z === 's' ? more(list) : '' });
    }, E('fin'));
    add('lanh-dao', 'co-ban', 'Lãnh đạo mua bán', ['l', 'w'], 'usp-ins', function (z) {
      const d = D().ins;
      if (!d) return null;
      const s = F.insSum(d, F.usToday(Date.now()), 90), l = d.rows.filter((x) => x.kind === 'buy' || x.kind === 'sell' || x.kind === 'plan').slice(0, 10).map((x) => [x.name, (x.kind === 'buy' ? 'mua ' : 'bán ') + (x.usd ? f.usd(x.usd) : ''), x.kind === 'buy' ? 'up' : 'down']);
      if (!s.buyN && !s.sellN) return { v: 'Không có', text: true, sub: 'mua bán trong 90 ngày', viz: rows(l) };
      const net = s.buy - s.sell;
      return { v: f.usd(Math.abs(net)), cls: H.dir(net), sub: (net >= 0 ? 'mua' : 'bán') + ' ròng 90 ngày, ' + s.buyN + ' lần mua, ' + s.sellN + ' lần bán', viz: rows(l), foot: z === 's' ? more([['Mua', f.usd(s.buy), 'up'], ['Bán', f.usd(s.sell), 'down']]) : '' };
    }, E('ins'));

    add('cung-nganh', 'tin-tuc', 'Cùng ngành', ['l', 'w'], 'usp-s-peers', function (z) {
      const l = (S.peers || []).filter((x) => x.pct != null), i = l.findIndex((x) => x.s === S.sym), o = l.filter((x) => x.s !== S.sym);
      if (!o.length) return null;
      const by = l.slice().sort((a, b) => b.pct - a.pct), it = (x) => [f.shown(x.s) + (z === 's' ? '' : '  ' + f.name(x.s)), f.pct(x.pct), sg(x.pct)], up = o.filter((x) => x.pct > 0).length;
      return i >= 0 ? { v: 'Thứ ' + (by.findIndex((x) => x.s === S.sym) + 1) + '/' + by.length, text: true, sub: 'mức tăng hôm nay trong nhóm vốn hóa lớn cùng ngành', viz: rows(o.map(it)), foot: z === 's' ? rows(o.slice(0, 5).map(it)) : '' }
        : { v: '<i class="up">▲' + up + '</i> <i class="down">▼' + o.filter((x) => x.pct < 0).length + '</i>', sub: 'trong ' + o.length + ' mã cùng loại', viz: rows(o.map(it)), foot: z === 's' ? rows(o.slice(0, 5).map(it)) : '' };
    }, k.err('screener'));
    add('tin-ma', 'tin-tuc', 'Tin liên quan', ['l', 'w'], 'usp-s-news', (z) => { // mã ít được báo Việt Nam nhắc tới: nói rõ rồi hiện tin chung của thị trường Mỹ
      if (!S.newsAll.length || !S.symNews) return null;
      const all = S.symNews.length ? [] : c.news(), n = H.newsFace(S.symNews.length ? S.symNews : all, z, 'Chưa có tin nhắc tới mã này trong 7 ngày');
      return !all.length ? n : z === 's' ? { none: true, sub: 'Chưa có tin' } : Object.assign(n, { sub: 'Chưa có tin nhắc tới mã này, dưới đây là tin chung' });
    }, k.err('news'));
    return k.T;
  }

  VST.usTiles = { build: build, symbol: symbol, GROUPS: GROUPS, SYM_GROUPS: SYM_GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.usTiles;
})(typeof window !== 'undefined' ? window : globalThis);
