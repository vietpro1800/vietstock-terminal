// Mặt ô của trang Coin (lưới ô js/wall.js): mỗi thẻ rút về một số chính + một dòng phụ + một hình nhỏ. Chỉ đọc số trang và các thẻ đã tính, không gọi mạng.
// Thiếu số thì trả null: lưới ghi "đang tải", hoặc "Chưa có số" khi nguồn hỏng (bad), không tự đặt số.
// VST.cryptoTiles.build(c) → danh sách ô cho VST.Wall. c = { $, state, alt (AltseasonCard), breadth (BreadthAdvCard), flow (VST.coinFlowCards), conv() → { from, to }, closes(coin) → giá đóng cửa 30 ngày (khi nguồn không trả đường giá 7 ngày), news(), healthErr() }. Kiểm thử: node tests/wall-world.test.js.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});
  const GROUPS = [{ id: 'thi-truong', name: 'Thị trường', col: 0 }, { id: 'tam-ly', name: 'Tâm lý, chu kỳ', col: 1 }, { id: 'dong-tien', name: 'Dòng tiền và đòn bẩy', col: 1 }, { id: 'tin-tuc', name: 'Tin tức, quy đổi', col: 1 }];

  function build(c) {
    const $ = c.$, S = c.state, H = VST.overviewTiles._, cr = VST.crypto, CF = VST.coinFlow;
    const esc = H.esc, line = H.line, rows = H.rows, bars = H.bars, T = [], pc = (v, d) => cr.fmtPct(v, d), sg = (v) => cr.sign(v), nf = (v, d) => cr.fmtNum(v, d || 0);
    const more = (list) => rows(list.filter((x) => x && x[1] != null && x[1] !== '—'));
    const err = (k) => () => S.errors[k] || '';
    const add = (id, group, title, size, body, face, bad) => {
      const b = $(body), el = b && b.closest('section');
      if (el) T.push({ id: id, group: group, title: title, size: size, el: el, face: face, bad: bad });
    };
    const chg = (r) => [r.symbol, pc(r.chg24h, 1), sg(r.chg24h)], pair = (a, b) => (a && b ? '<div class="tz-two">' + a + b + '</div>' : a || b);

    // Ô giá: bấm mở Đồ thị kỹ thuật.
    const coin = (sym, name, size) => T.push({
      id: 'gia-' + sym.toLowerCase(), group: 'thi-truong', title: name, size: size, el: null, href: 'dashboard.html?symbol=' + sym + 'USD', bad: err('markets'),
      face: function (z) {
        const r = S.rows.find((x) => x.symbol === sym);
        if (!r || r.price == null) return null;
        const cls = sg(r.chg24h), v = (Array.isArray(r.spark) && r.spark.length > 3 ? r.spark : c.closes ? c.closes(sym) : []).concat(r.price), s = cr.stats(r) || {};
        const cell = (k, x, k2) => (x == null || x === '—' ? '' : '<div><dt>' + k + '</dt><dd class="' + (k2 || '') + '">' + x + '</dd></div>');
        const chart = v.length > 3 ? line(v, sg(v[v.length - 1] - v[0]) || 'ref') : '';
        return { v: cr.fmtPrice(r.price), unit: ' USD', sub: r.chg24h == null ? '' : '<b class="' + cls + '">' + pc(r.chg24h) + '</b> 24 giờ', tone: cls, foot: more([['1 giờ', pc(r.chg1h), sg(r.chg1h)], ['7 ngày', pc(r.chg7d), sg(r.chg7d)], ['Vốn hóa', cr.fmtBig(r.cap)]]),
          viz: z === 'l' ? '<dl class="tz-px">' + cell('1 giờ', pc(r.chg1h), sg(r.chg1h)) + cell('7 ngày', pc(r.chg7d), sg(r.chg7d)) + cell('Vốn hóa', cr.fmtBig(r.cap)) + cell('KL 24 giờ', cr.fmtBig(r.vol)) + cell('Cao 24 giờ', cr.fmtPrice(r.high24)) + cell('Thấp 24 giờ', cr.fmtPrice(r.low24)) + '</dl>' +
            (chart ? '<div class="tz-fill">' + chart + '</div>' : '') : chart };
      },
    });
    coin('BTC', 'Bitcoin', ['l', 'w']);
    add('toan-thi-truong', 'thi-truong', 'Toàn thị trường coin', ['l', 'w'], 'cr-global', function (z) {
      const g = S.global;
      if (!g || !(g.cap > 0)) return null;
      const b = cr.breadth(S.rows, 'chg24h'), h = S.rows.length ? cr.capHistory(S.rows, S.marketsAt || Date.now()) : null, v = h && h.values.length > 3 ? h.values : null;
      const list = [['KL 24 giờ', cr.fmtBig(g.vol)], ['Bitcoin chiếm', g.btcDom == null ? null : nf(g.btcDom, 1) + '%'], ['Ethereum chiếm', g.ethDom == null ? null : nf(g.ethDom, 1) + '%'],
        ['Coin lớn tăng / giảm', b.total ? b.up + ' / ' + b.down : null, b.up >= b.down ? 'up' : 'down']];
      const chart = v ? line(v, sg((v[v.length - 1] / v[0] - 1) * 100) || 'ref') : '';
      return { v: cr.fmtBig(g.cap), unit: ' USD', sub: g.capChg24h == null ? 'tổng vốn hóa' : '<b class="' + sg(g.capChg24h) + '">' + pc(g.capChg24h) + '</b> 24 giờ', tone: sg(g.capChg24h), foot: more(list),
        viz: z === 'l' ? '<dl class="tz-px n4">' + list.filter((x) => x[1] != null).map((x) => '<div><dt>' + x[0] + '</dt><dd class="' + (x[2] || '') + '">' + x[1] + '</dd></div>').join('') + '</dl>' + (chart ? '<div class="tz-fill">' + chart + '</div>' : '<div class="tz-fill">' + rows(cr.categoryPerf(S.rows).filter((x) => x.chg24h != null).slice(0, 12).map((x) => [x.name, pc(x.chg24h, 1), sg(x.chg24h)])) + '</div>') : chart || more(list) };
    }, err('global'));
    coin('ETH', 'Ethereum', ['w', 's']);
    add('top-100', 'thi-truong', 'Top 100 coin', ['w', 'w'], 'cr-rows', function (z) {
      const l = S.rows.filter((r) => cr.chartSymbol(r.symbol) && ['BTC', 'ETH'].indexOf(r.symbol) < 0 && r.chg24h != null), b = cr.breadth(S.rows, 'chg24h');
      if (!b.total) return null;
      const list = l.slice(0, 16).map((r) => [r.symbol + '  ' + cr.fmtPrice(r.price), pc(r.chg24h, 1), sg(r.chg24h)]);
      return { v: '<i class="up">▲' + b.up + '</i> <i class="down">▼' + b.down + '</i>', sub: z === 's' ? 'coin trong 24 giờ' : 'coin tăng, giảm trong 24 giờ', tone: b.up >= b.down ? 'up' : 'down', viz: rows(list), foot: z === 's' ? rows(l.slice(0, 5).map(chg)) : '' };
    }, err('markets'));
    add('ban-do-nhiet', 'thi-truong', 'Bản đồ nhiệt', ['l', 'w'], 'cr-heat', function (z) {
      const g = cr.heatmapGroups(S.rows, { n: z === 'l' ? 40 : 20 }), l = [].concat.apply([], g.map((x) => x.items)).sort((a, b) => b.value - a.value);
      if (!l.length) return null;
      const W = 200, Hh = z === 'l' ? 116 : 50, r = VST.heatmap.squarify(l.map((x) => x.value), 0, 0, W, Hh), key = S.heat, m = l.map((x) => x.row).filter((x) => x[key] != null).sort((a, b) => Math.abs(b[key]) - Math.abs(a[key]))[0];
      const q = (v, d) => (v / d * 100).toFixed(2) + '%', per = { chg1h: '1 giờ', chg24h: '24 giờ', chg7d: '7 ngày' }[key];
      return { v: m ? esc(m.symbol) : '', text: true, sub: m ? '<b class="' + sg(m[key]) + '">' + pc(m[key], 1) + '</b>, biến động mạnh nhất ' + per : per, viz: '<div class="tz-map">' + l.map(function (x, i) {
        const b = r[i], w = x.row;
        return '<i class="cr-b-' + (cr.bucket(w[key], key) || 'na') + '" style="left:' + q(b.x, W) + ';top:' + q(b.y, Hh) + ';width:' + q(b.w, W) + ';height:' + q(b.h, Hh) + '">' + (b.w > w.symbol.length * 3.4 + 4 && b.h > 9 ? esc(w.symbol) : '') + '</i>';
      }).join('') + '</div>' };
    }, err('markets'));
    add('tang-giam', 'thi-truong', 'Tăng, giảm mạnh 24 giờ', ['w', 'w'], 'cr-movers', function (z) {
      const m = cr.movers(S.rows, 12, 5e6), a = m.up[0] || m.down[0];
      if (!a) return null;
      return { v: esc(a.symbol), text: true, sub: '<b class="' + sg(a.chg24h) + '">' + pc(a.chg24h, 1) + '</b>, ' + (m.up[0] ? 'tăng' : 'giảm') + ' mạnh nhất', tone: sg(a.chg24h), viz: pair(rows(m.up.slice(1).map(chg)), rows(m.down.map(chg))), foot: z === 's' ? rows(m.down.slice(0, 4).map(chg)) : '' };
    }, err('markets'));
    add('quan-tam', 'thi-truong', 'Đang được quan tâm', ['w', 's'], 'cr-trend', function (z) {
      const l = S.trending;
      if (!l) return null;
      if (!l.length) return { none: true, sub: 'Chưa có số' };
      const it = (x) => [x.symbol + (z === 's' ? '' : ' ' + x.name), x.chg24h == null ? '' : pc(x.chg24h, 1), sg(x.chg24h)];
      return { v: esc(l[0].symbol), text: true, sub: 'được tìm nhiều nhất' + (l[0].chg24h == null ? '' : ', <b class="' + sg(l[0].chg24h) + '">' + pc(l[0].chg24h, 1) + '</b>'), viz: rows(l.slice(1, 15).map(it)), foot: z === 's' ? rows(l.slice(1, 5).map(it)) : '' };
    }, err('trending'));

    // ---------- Tâm lý, chu kỳ ----------
    const FC = { xf: 'down', f: 'down', n: 'ref', g: 'up', xg: 'up' };
    add('so-hai', 'tam-ly', 'Sợ hãi & Tham lam', ['w', 's'], 'cr-fng', function () {
      const l = S.fng && S.fng.list, n = l && l[0];
      if (!n) return null;
      const at = (d, name) => { const x = l.find((y) => n.time - y.time >= d * 86400000 - 3600000); return x ? [name, String(x.value), FC[x.level]] : null; }, cls = FC[n.level];
      return { v: String(n.value), unit: '/100', cls: cls, sub: esc(n.label), meter: n.value, foot: more([at(1, 'Hôm qua'), at(7, 'Tuần trước'), at(29, 'Tháng trước')]), viz: line(l.slice(0, 60).map((x) => x.value).reverse(), cls) };
    }, err('fng'));
    add('mua-altcoin', 'tam-ly', 'Mùa altcoin', ['w', 's'], 'cr-alt', function (z) {
      const r = c.alt && c.alt.res;
      if (!r) return null;
      const cls = r.now >= 75 ? 'up' : r.now <= 25 ? 'ref' : '';
      return { v: nf(r.now), unit: '/100', cls: cls, sub: esc(r.zone.label), meter: r.now, foot: more([['Tuần trước', r.week == null ? null : nf(r.week)], ['Tháng trước', r.month == null ? null : nf(r.month)], r.rows[0] ? ['Hơn Bitcoin nhất', r.rows[0].symbol] : null]), viz: line(r.value.filter((x) => x != null).slice(-120), 'acc') };
    }, c.healthErr);
    add('do-rong', 'tam-ly', 'Độ rộng thị trường coin', ['w', 's'], 'cr-bav', function (z) {
      const v = c.breadth && c.breadth.view, a = v && v.mcc, m = a && a[a.length - 1];
      if (m == null) return null;
      const s = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x));
      return { v: s(m), cls: H.dir(m), sub: 'McClellan' + (z === 's' ? '' : m > 0 ? ', phe mua chiếm ưu thế' : ', phe bán chiếm ưu thế'), foot: more([7, 30].map((k) => { const x = a[a.length - 1 - k]; return x == null ? null : [k + ' ngày trước', s(x), H.dir(x)]; })), viz: bars(a.slice(-45)) };
    }, c.healthErr);
    const F = () => (c.flow ? c.flow.state.data : {});
    add('chu-ky', 'tam-ly', 'Chu kỳ Bitcoin', ['w', 's'], 'cr-cycle', function (z) {
      const d = F().cycle, x = d && CF.cycle(d.m.data);
      if (!x) return null;
      const h = d.h ? CF.halving(d.h, Date.now()) : null;
      const list = [['Giá vốn trung bình', cr.fmtUsd(x.realized)], ['So với đỉnh cũ', x.fromTop > -0.005 ? 'đang ở đỉnh' : pc(x.fromTop * 100, 0), x.fromTop > -0.005 ? 'up' : 'down'], ['So đường 200 tuần', x.w200x == null ? null : nf(x.w200x, 2) + ' lần'], ['Puell', x.puell == null ? null : nf(x.puell, 2)],
        h ? ['Halving', 'còn ' + nf(h.days) + ' ngày'] : null];
      return { v: nf(x.mvrv, 2), unit: ' lần', cls: x.mvrv < 1 ? 'down' : '', sub: 'giá so với giá vốn' + (z === 's' ? '' : ' của người nắm giữ'), viz: more(list), foot: z === 's' ? more(list) : '' };
    });

    // ---------- Dòng tiền và đòn bẩy ----------
    const usd = (v) => cr.fmtBig(v) + ' USD', sgn = (v) => (v >= 0 ? '+' : '−') + cr.fmtBig(Math.abs(v));
    add('thanh-ly', 'dong-tien', 'Thanh lý lệnh vay', ['w', 'w'], 'cr-liq', function (z) {
      const d = F().liq;
      if (!d) return null;
      const part = d.from > d.at - 86400000 + 600000, r = CF.sumLiq(part ? d.list.filter((x) => x.t >= d.from) : d.list, d.at, 24);
      if (!r.total) return { none: true, sub: 'Chưa có lệnh nào bị thanh lý' };
      const list = [['Mua bị quét', cr.fmtBig(r.long), 'down'], ['Bán khống bị quét', cr.fmtBig(r.short), 'up']].concat(r.bySym.slice(0, 6).map((x) => [x.sym, cr.fmtBig(x.total), x.long >= x.short ? 'down' : 'up']));
      return { v: cr.fmtBig(r.total), unit: ' USD', sub: (part ? 'chưa đủ 24 giờ' : '24 giờ') + ', sàn OKX', tone: r.long >= r.short ? 'down' : 'up', viz: rows(list), foot: z === 's' ? rows(list) : '' };
    });
    add('quyen-chon', 'dong-tien', 'Quyền chọn', ['w', 'w'], 'cr-opt', function (z) {
      const d = F().opt, q = d && d.o;
      if (!q) return null;
      const mv = (n) => { const m = d.vol && CF.move(d.vol.now, n); return m ? '±' + nf(m, 1) + '%' : null; }, big = q.expiries.slice().sort((a, b) => b.usd - a.usd)[0];
      const list = [['Biên độ 30 ngày', mv(30)], ['Bán / mua', q.ratio == null ? null : nf(q.ratio, 2)], big ? ['Max pain', cr.fmtUsd(big.pain)] : null, ['HĐ đang mở', usd(q.usd)]], w = mv(7);
      if (!w) return { v: nf(q.ratio, 2), sub: 'quyền bán / quyền mua ' + c.flow.state.cur, viz: more(list) };
      return { v: w, sub: 'biên độ ' + (c.flow.state.cur === 'ETH' ? 'Ethereum' : 'Bitcoin') + ' chờ đợi 7 ngày tới', viz: more(list), foot: z === 's' ? more(list) : '' };
    });
    add('tien-vao-ra', 'dong-tien', 'Tiền đang vào hay ra', ['w', 'w'], 'cr-cash', function (z) {
      const d = F().cash;
      if (!d) return null;
      const v = d.s.data.s.v, mo = CF.change(v, 30), w = CF.change(v, 7), n = d.m ? CF.netflow(d.m.data, 60) : null;
      if (!mo) return null;
      const list = [['7 ngày', w ? sgn(w.abs) : null, w ? sg(w.abs) : ''], ['Tổng stablecoin', cr.fmtBig(v[v.length - 1])], n && n.s7 != null ? ['BTC ' + (n.s7 > 0 ? 'nạp sàn' : 'rút sàn') + ' 7 ngày', cr.fmtBig(Math.abs(n.s7)), n.s7 > 0 ? 'down' : 'up'] : null];
      return { v: sgn(mo.abs), unit: ' USD', cls: sg(mo.abs), sub: 'stablecoin trong 30 ngày' + (Math.abs(mo.pct) <= 0.5 ? ', gần như đi ngang' : ''), tone: sg(mo.abs), viz: z === 'l' ? line(v.slice(-180), 'acc') : more(list), foot: z === 's' ? more(list) : '' };
    });
    add('phai-sinh', 'dong-tien', 'Phái sinh, funding', ['w', 'w'], 'cr-deriv', function (z) {
      const d = S.deriv;
      if (!d) return null;
      const l = d.pairs.filter((p) => d.f.map[p] && d.f.map[p].rate != null).map((p) => ({ s: p.replace(/USDT$/, ''), r: d.f.map[p].rate * 100, oi: d.oi[p] && d.f.map[p].mark > 0 ? d.oi[p].oi * d.f.map[p].mark : 0 }));
      if (!l.length) return null;
      const avg = l.reduce((a, x) => a + x.r, 0) / l.length, r4 = (v) => (v > 0 ? '+' : '') + nf(v, 4) + '%', oi = l.reduce((a, x) => a + x.oi, 0), list = (oi ? [['Hợp đồng mở', usd(oi)]] : []).concat(l.map((x) => [x.s, r4(x.r), sg(x.r * 100)]));
      return { v: r4(avg), cls: sg(avg * 100), sub: 'funding trung bình' + (z === 's' ? '' : ', ' + (avg > 0.02 ? 'bên mua trả phí cao' : avg > 0 ? 'nghiêng nhẹ về mua' : avg < 0 ? 'bên bán đang trả phí' : 'cân bằng')), viz: rows(list), foot: z === 's' ? rows(list) : '' };
    }, err('deriv'));

    // ---------- Tin tức, quy đổi ----------
    add('tin', 'tin-tuc', 'Tin tiền mã hóa', ['w', 'l'], 'cr-news', (z) => H.newsFace(S.newsAll ? c.news() : null, z, 'Chưa có tin trong 7 ngày'), err('news'));
    add('quy-doi', 'tin-tuc', 'Quy đổi', ['w', 'w'], 'cr-conv-out', function (z) {
      const v = c.conv();
      if (!v) return null;
      return { v: v.to, sub: esc(v.from), viz: rows(v.list), foot: z === 's' ? rows(v.list) : '' };
    }, err('markets'));
    return T;
  }

  VST.cryptoTiles = { build: build, GROUPS: GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.cryptoTiles;
})(typeof window !== 'undefined' ? window : globalThis);
