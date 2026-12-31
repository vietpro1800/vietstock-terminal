// Mặt ô của trang Forex & Vàng (lưới ô js/wall.js): mỗi thẻ rút về một số chính + một dòng phụ + một hình nhỏ. Chỉ đọc số trang và các thẻ đã tính, không gọi mạng.
// Thiếu số thì trả null: lưới ghi "đang tải", hoặc "Chưa có số" khi nguồn hỏng (bad), không tự đặt số.
// VST.forexTiles.build(c) → danh sách ô cho VST.Wall. c = { $, state, quote(id) → { price, dp, chg, vals, d1, w1, m1, y1 }, strength() → [{ ccy, value }], heat() / corr() → { names, cells, key }, gold() → { usd, vnd, rows },
//   banks, cal(ít nhất mấy sao) → sự kiện sắp tới, calPast() → sự kiện đã qua trong tuần, mới nhất trước, meet() → { bank, t }, flow (VST.fxFlowCards), conv() → { from, to }, lots() → { text, pair }, alerts() → số cảnh báo đang chờ, news() }. Kiểm thử: node tests/wall-world.test.js.
(function (root) {
  'use strict';
  const VST = (root.VST = root.VST || {});
  const GROUPS = [{ id: 'ty-gia', name: 'Tỷ giá', col: 0 }, { id: 'vang', name: 'Vàng, bạc', col: 1 }, { id: 'bien-dong', name: 'Mạnh yếu và biến động', col: 0 },
    { id: 'lai-suat', name: 'Tin tức, lịch, lãi suất', col: 1 }];

  function build(c) {
    const $ = c.$, S = c.state, H = VST.overviewTiles._, F = VST.forex, mc = VST.macro, X = VST.fxFlow;
    const esc = H.esc, line = H.line, rows = H.rows, T = [], pc = (v, d) => F.fmtPct(v, d), sg = (v) => F.sign(v);
    const more = (list) => rows(list.filter((x) => x && x[1] != null && x[1] !== '—'));
    const err = (keys) => () => keys.map((k) => S.errors[k]).filter(Boolean)[0] || '';
    const add = (id, group, title, size, body, face, bad, extra) => {
      const b = $(body), el = b && b.closest('section');
      if (el) T.push(Object.assign({ id: id, group: group, title: title, size: size, el: el, face: face, bad: bad }, extra));
    };
    const name = (p) => (p === 'XAUUSD' ? 'Vàng' : F.label(p));

    // Ô giá: bấm mở Đồ thị kỹ thuật (DXY, USD/VND chỉ xem số).
    const px = (id, group, title, size, unit) => T.push({
      id: 'gia-' + id.toLowerCase(), group: group, title: title, size: size, el: null, href: id === 'DXY' || id === 'USDVND' ? '' : 'dashboard.html?symbol=' + id,
      bad: err(id === 'USDVND' ? ['vcb'] : id === 'XAUUSD' ? ['live', 'gold'] : ['live']),
      face: function (z) {
        const q = c.quote(id);
        if (!q || q.price == null) return null;
        if (id === 'USDVND') return { v: F.fmtNum(q.price, 0), unit: unit, sub: 'Vietcombank bán ra', foot: more([['Mua vào', S.vcb.buy ? F.fmtNum(S.vcb.buy, 0) : null], ['Chênh mua bán', S.vcb.buy ? F.fmtNum(q.price - S.vcb.buy, 0) + ' đ' : null]]), viz: rows((S.vcb.list || []).slice(0, 10).map((x) => [x.code + '/VND', F.fmtNum(x.sell, x.sell < 1000 ? 2 : 0)])) };
        const g = id === 'XAUUSD' && S.goldTick, cls = sg(q.chg), long = [['1 tuần', q.w1], ['1 tháng', q.m1], ['1 năm', q.y1]].map((x) => (x[1] == null ? null : [x[0], pc(x[1], 1), sg(x[1])]));
        const cell = (k, v, k2) => (v == null ? '' : '<div><dt>' + k + '</dt><dd class="' + (k2 || '') + '">' + v + '</dd></div>');
        const big = '<dl class="tz-px">' + long.filter(Boolean).map((x) => cell(x[0], x[1], x[2])).join('') + (g && g.high ? cell('Cao 24 giờ', F.fmtNum(g.high, 2)) + cell('Thấp 24 giờ', F.fmtNum(g.low, 2)) : '') + '</dl>';
        const chart = q.vals.length > 2 ? line(q.vals, cls || 'ref') : '';
        return { v: F.fmtNum(q.price, q.dp), unit: unit, sub: q.chg == null ? '' : '<b class="' + cls + '">' + pc(q.chg) + '</b> ' + (g ? '24 giờ' : '1 ngày'), tone: cls, foot: more(long),
          viz: z === 'l' ? big + (chart ? '<div class="tz-fill">' + chart + '</div>' : '') : chart };
      },
    });
    px('EURUSD', 'ty-gia', 'EUR/USD', ['l', 'w']);
    px('DXY', 'ty-gia', 'DXY, sức mạnh đô la', ['w', 's']);
    px('USDJPY', 'ty-gia', 'USD/JPY', ['s', 's']);
    px('GBPUSD', 'ty-gia', 'GBP/USD', ['s', 's']);
    px('USDVND', 'ty-gia', 'USD/VND', ['w', 's'], ' đ');
    add('bang-ty-gia', 'ty-gia', 'Bảng tỷ giá', ['w', 'w'], 'fxp-rows', function (z) {
      if (!S.live && !S.series) return null;
      const l = F.PAIRS.map((p) => ({ p: p, c: F.changes(p, S.series, c.live()) })).filter((x) => x.c.price != null && x.c.d1 != null).sort((a, b) => Math.abs(b.c.d1) - Math.abs(a.c.d1)), m = l[0];
      if (!m) return null;
      return { v: name(m.p), text: true, sub: '<b class="' + sg(m.c.d1) + '">' + pc(m.c.d1) + '</b>, đổi nhiều nhất hôm nay', tone: sg(m.c.d1), viz: rows(l.slice(1, z === 'l' ? 24 : 12).map((x) => [name(x.p), pc(x.c.d1), sg(x.c.d1)])),
        foot: z === 's' ? more(l.slice(1, 5).map((x) => [name(x.p), pc(x.c.d1), sg(x.c.d1)])) : '' };
    }, err(['live', 'ecb']));

    // ---------- Vàng, bạc ----------
    px('XAUUSD', 'vang', 'Vàng thế giới', ['l', 'l'], ' USD');
    add('vang-vn', 'vang', 'Vàng trong nước', ['w', 'w'], 'fxp-gold', function (z) {
      const g = c.gold(), m = g.rows.filter((r) => r.sell)[0];
      if (!m) return g.vnd && S.vnGoldErr ? { v: F.fmtMil(g.vnd.perLuong).replace(/ triệu$/, ''), unit: ' triệu/lượng', sub: 'vàng thế giới quy đổi, chưa có giá trong nước' } : null;
      const gap = (r) => (g.vnd && r.sell ? r.sell - g.vnd.perLuong : null), d = gap(m);
      return { v: F.fmtMil(m.sell).replace(/ triệu$/, ''), unit: ' triệu', sub: esc(m.name) + ' bán ra', foot: more([['Mua vào', m.buy ? F.fmtMil(m.buy) : null], d == null ? null : ['Chênh thế giới', (d > 0 ? '+' : '') + F.fmtMil(d)]]),
        viz: rows(g.rows.filter((r) => r !== m && r.sell).map((r) => [r.name, F.fmtMil(r.sell)]).concat(g.vnd ? [['Thế giới quy đổi', F.fmtMil(g.vnd.perLuong)]] : [])) };
    }, () => (S.vnGoldErr && !c.gold().vnd ? S.vnGoldErr : ''));
    add('bac', 'vang', 'Tỷ lệ vàng / bạc', ['w', 'w'], 'fxp-metal', function () {
      const m = c.flow && c.flow.state.metal;
      if (!m) return null;
      const s = m.stat, N = X.METALS, ag = m.rows.XAG;
      return { v: F.fmtNum(s.now, 1), sub: s.rank >= 70 ? 'bạc đang rẻ so với vàng' : s.rank <= 30 ? 'bạc đang đắt so với vàng' : 'ở khoảng giữa của lịch sử', foot: more([['Giá bạc', F.fmtNum(ag.now, 2) + ' USD'], ['Trung bình từ 1991', F.fmtNum(s.avg, 1)]]),
        viz: rows(N.filter((x) => m.rows[x.id]).map((x) => { const r = m.rows[x.id]; return [x.name, F.fmtNum(r.now, x.dp) + (r.d1 == null ? '' : ' (' + pc(r.d1, 1) + ')'), sg(r.d1)]; })) };
    });

    // ---------- Mạnh yếu và biến động ----------
    const PER = { d1: 'hôm nay', w1: 'trong 1 tuần', m1: 'trong 1 tháng', y1: 'trong 1 năm' };
    add('suc-manh', 'bien-dong', 'Sức mạnh tiền tệ', ['w', 'w'], 'fxp-str', function (z) {
      const l = c.strength(), n = l.length;
      if (!n) return null;
      return { v: l[0].ccy, sub: 'mạnh nhất ' + (z === 's' ? '' : PER[S.strP]) + ', yếu nhất <b>' + l[n - 1].ccy + '</b>', cls: 'up', viz: rows(l.map((x) => [x.ccy, pc(x.value), sg(x.value)])), foot: z === 's' ? more([l[0], l[1], l[n - 2], l[n - 1]].map((x) => [x.ccy, pc(x.value), sg(x.value)])) : '' };
    }, err(['ecb']));
    // Bảng ô màu thu nhỏ của hai thẻ ma trận, cùng thang màu với thẻ mở ra.
    const mini = (m) => '<div class="tz-mx" style="--n:' + m.names.length + '">' + m.cells.map((r, i) => r.map((v, j) => '<i class="' + (i === j ? '' : 'fxp-b-' + (F.bucket(v, m.key) || 'na')) + '"></i>').join('')).join('') + '</div>';
    const peak = (m, score) => { let best = null; m.cells.forEach((r, i) => r.forEach((v, j) => { if (i !== j && v != null && score(v, i, j) && (!best || Math.abs(v) > Math.abs(best.v))) best = { v: v, a: m.names[i], b: m.names[j] }; })); return best; };
    add('ty-gia-cheo', 'bien-dong', 'Bản đồ nhiệt tỷ giá chéo', ['w', 's'], 'fxp-heat', function (z) {
      const m = c.heat(), b = m && peak(m, (v) => v > 0);
      if (!b) return null;
      return { v: esc(b.a + '/' + b.b), text: true, sub: '<b class="up">' + pc(b.v) + '</b>, ' + (z === 's' ? '' : 'tăng nhiều nhất ') + PER[S.heatP], viz: mini(m) };
    }, err(['ecb']));
    add('bien-do', 'bien-dong', 'Cặp biến động mạnh', ['w', 's'], 'fxp-range', function (z) {
      const r = c.flow && c.flow.state.data.range, m = r && r.list[0];
      if (!m) return null;
      const x = (q) => '× ' + F.fmtNum(q.x, 2), k = (q) => (q.x >= 1.15 ? 'up' : q.x <= 0.85 ? 'ref' : '');
      return { v: name(m.pair), text: true, sub: '<b>' + x(m) + '</b> mức thường ngày', viz: rows(r.list.slice(1).map((q) => [name(q.pair), x(q), k(q)])), foot: z === 's' ? more(r.list.slice(1, 5).map((q) => [name(q.pair), x(q), k(q)])) : '' };
    }, err(['ecb']));
    add('tuong-quan', 'bien-dong', 'Tương quan 60 phiên', ['s', 's'], 'fxp-corr', function () {
      const m = c.corr(), b = m && peak(m, (v, i, j) => i < j && v > 0), o = m && peak(m, (v, i, j) => i < j && v < 0);
      if (!b) return null;
      return { v: F.fmtNum(b.v, 2), sub: esc(b.a) + ' và ' + esc(b.b) + ' cùng chiều nhất', foot: o ? rows([['Ngược chiều nhất', F.fmtNum(o.v, 2), 'down'], [o.a + ' và ' + o.b, '']]) : '', viz: mini(m) };
    }, err(['ecb']));
    add('phien', 'bien-dong', 'Phiên giao dịch', ['s', 'w'], 'fxp-ses', function (z) {
      const s = F.sessions(Date.now()), on = s.list.filter((x) => x.isOpen), next = s.list.slice().sort((a, b) => a.open - b.open)[0];
      const all = s.list.map((x) => [x.name, x.isOpen ? 'đóng ' + x.closeVn : 'mở ' + x.openVn, x.isOpen ? 'up' : '']);
      return { v: on.length ? esc(on.map((x) => x.name).join(', ')) : 'Đang nghỉ', text: true, cls: on.length ? 'up' : 'ref', sub: on.length ? 'đang mở cửa' : s.marketOpen ? esc(next.name) + ' mở lúc ' + next.openVn : 'nghỉ cuối tuần', foot: z === 's' ? rows(all) : '', viz: rows(all) };
    });

    // ---------- Tin tức, lịch, lãi suất, dòng tiền ----------
    add('tin', 'lai-suat', 'Tin Forex & Vàng', ['l', 'l'], 'fxp-news', (z) => H.newsFace(S.newsAll ? c.news() : null, z, 'Chưa có tin trong 7 ngày'), err(['news']));
    add('lich', 'lai-suat', 'Lịch kinh tế', ['w', 'w'], 'fxp-cal', function (z) {
      if (!S.events.length) return null;
      const big = c.cal(3), l = c.cal(2), m = big[0] || l[0];
      const t = (e) => mc.vnTime(e.t) + ' ' + c.dayMonth(e.t), n = (e) => mc.viTitle(e.title) || e.title;
      if (!m) { // cuối tuần, tuần nghỉ lễ: đã hết sự kiện thì nhắc lại các sự kiện vừa qua
        const past = c.calPast();
        return past.length ? { v: 'Hết sự kiện', text: true, sub: 'tuần này đã công bố', viz: rows(past.slice(0, 14).map((e) => [e.cur + ' · ' + n(e), t(e)])) } : { none: true, sub: 'Tuần này không có sự kiện nào' };
      }
      return { v: esc(n(m)), text: true, sub: esc(m.cur) + ', ' + t(m) + (z === 's' ? '' : ', ' + (big[0] ? 'sự kiện lớn kế tiếp' : 'sự kiện kế tiếp')), tone: big[0] ? 'ref' : '', viz: rows(l.filter((e) => e !== m).slice(0, 14).map((e) => [e.cur + ' · ' + n(e), t(e)])) };
    }, () => (S.events.length ? '' : S.calErr));
    add('lai-suat', 'lai-suat', 'Lãi suất ngân hàng trung ương', ['w', 'w'], 'fxp-rates', function () {
      const v = (a) => { const s = S.bis && S.bis[a]; return s && s.length ? s[s.length - 1][1] : null; }, fed = v('US'), m = c.meet();
      if (fed == null) return null;
      return { v: F.fmtNum(fed, 2) + '%', unit: ' Fed', sub: m ? 'họp ' + m.bank + ' ' + c.dayMonth(m.t) : 'lãi suất điều hành', viz: rows(c.banks.filter((b) => b.area !== 'US' && v(b.area) != null).map((b) => [b.bank + ' (' + b.cur + ')', F.fmtNum(v(b.area), 2) + '%'])) };
    }, err(['bis']));
    add('quy-lon', 'lai-suat', 'Quỹ lớn mua hay bán', ['w', 'w'], 'fxp-cot', function () {
      const d = c.flow && c.flow.state.data.cot;
      if (!d) return null;
      const l = X.ASSETS.map((a) => ({ a: a, s: X.cotStat(d.data.cot[a.id]) })).filter((x) => x.s), m = l.find((x) => x.a.id === c.flow.state.asset) || l[0];
      if (!m) return null;
      const k = (v) => (v > 0 ? '+' : '') + F.fmtNum(v / 1000, Math.abs(v) < 1e4 ? 1 : 0) + ' N', way = (v) => (v >= 0 ? 'up' : 'down');
      return { v: esc(m.a.name), text: true, sub: '<b class="' + way(m.s.net) + '">' + (m.s.net >= 0 ? 'mua' : 'bán khống') + ' ròng ' + F.fmtNum(Math.abs(m.s.net) / 1000) + ' nghìn</b> hợp đồng', tone: way(m.s.net), viz: rows(l.filter((x) => x !== m).map((x) => [x.a.name, k(x.s.net), way(x.s.net)])) };
    });

    add('cong-cu', 'lai-suat', 'Quy đổi và công cụ', ['w', 'w'], 'fxp-cv-out', function (z) {
      const v = c.conv(), l = c.lots(), n = c.alerts();
      if (!v) return null;
      const list = [l ? ['Lệnh ' + l.pair, l.text] : null, ['Cảnh báo đang chờ', String(n)]].filter(Boolean);
      return { v: v.to, sub: esc(v.from), foot: z === 's' ? rows(list) : '', viz: rows(list) };
    }, err(['live']));
    return T;
  }

  VST.forexTiles = { build: build, GROUPS: GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.forexTiles;
})(typeof window !== 'undefined' ? window : globalThis);
