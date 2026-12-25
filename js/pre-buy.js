// Kiểm một mã trước khi mua, hàm thuần (VST.preBuy): gộp điểm và điểm mua đã đo trên giá thật (js/edge.js), chiến lược còn lợi thế (js/strategy-facts.js),
// thanh khoản, độ nóng, rủi ro chờ hàng về T+2, ngành, thị trường. Không đưa mức giá mua, cắt lỗ, mục tiêu; mọi câu là số của mã hoặc kết quả đo.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const E = VST.edge, bt = VST.backtest;
  const STRATS = ['retest', 'calmHigh', 'vcp', 'supertrend', 'maCross', 'linreg']; // còn lợi thế, rồi chưa đủ chắc

  const n1 = function (x) { return (Math.round(Math.abs(x) * 10) / 10).toFixed(1).replace('.', ','); };
  const pc = function (x) { return n1(x * 100) + '%'; };
  const sg = function (x) { const t = n1(x * 100); return (t === '0,0' ? '' : x > 0 ? '+' : '−') + t + '%'; };

  // Dòng đã chấm của mã ở phiên cuối. Mã thiếu thanh khoản / đứt giá không nằm trong bảng điểm → chấm tạm chung với bảng đó, thin = lý do.
  // Trả về { row, thin: '' | 'value' | 'jump', none: '' | 'short' }.
  function rowOf(pn, data, sym, sector) {
    const all = E.latest(pn, data, function (s, b, t) { return s === sym && b[b.length - 1].time >= t - 5 * 86400; });
    if (all.has(sym)) return { row: all.get(sym), thin: '', rows: all };
    const b = data.bars[sym];
    if (!b || b.length < E.RULE.need) return { row: null, thin: '', none: 'short', rows: all };
    const x = E.series(b, { from: b.length - 2, minAvgValue: 0 }), f = {}, i = b.length - 1;
    Object.keys(x).forEach(function (k) { if (k !== 'n' && k !== 'ok') f[k] = x[k][i]; });
    const mine = { symbol: sym, sector: sector || '', i: i, time: b[i].time, f: f };
    const rows = []; all.forEach(function (r) { rows.push({ symbol: r.symbol, sector: r.sector, f: Object.assign({}, r.f) }); });
    rows.push(mine); E.scoreRows(rows);
    mine.prev = null; mine.kind = E.kindOf(mine);
    return { row: mine, thin: x.ok[i] ? 'value' : 'jump', rows: all };
  }

  // Trạng thái một chiến lược ở nến cuối: { on (đang giữ), ago (số phiên từ lần báo mua gần nhất), time } | null khi chưa đủ dữ liệu.
  function stateOf(id, bars, ctx) {
    const st = bt.STRATEGIES[id], p = bt.defaultParams(id);
    if (!bars || bars.length < st.lookback(p) + 5) return null;
    const s = st.signals(bars, p, ctx || {}), n = bars.length;
    let on = false, at = -1;
    for (let i = 0; i < n; i++) { if (on && s.exit[i]) on = false; if (!on && s.entry[i] && !s.exit[i]) { on = true; at = i; } }
    return { id: id, no: st.no, name: st.name, on: on, ago: at < 0 ? null : n - 1 - at, time: at < 0 ? null : bars[at].time };
  }

  // Rủi ro chờ hàng về: mua giá mở cửa phiên sau, tới giá đóng cửa T+2 (lúc sớm nhất bán được). → { n, bad (mức 5% xấu nhất), loss (tỷ lệ lỗ) }
  function waitRisk(bars, look) {
    const r = [];
    for (let i = Math.max(1, bars.length - (look || 500)); i + 2 < bars.length; i++) if (bars[i].open > 0) { const v = bars[i + 2].close / bars[i].open - 1; if (Math.abs(v) < 0.5) r.push(v); }
    if (r.length < 60) return null;
    r.sort(function (a, b) { return a - b; });
    return { n: r.length, bad: r[Math.floor(r.length * 0.05)], loss: r.filter(function (v) { return v < 0; }).length / r.length };
  }

  // Lệnh của một chiến lược trên chính mã này: { n, win, avg } sau phí (nến dài). null khi chưa có lệnh đóng.
  function ownHistory(id, bars) {
    if (!bars || bars.length < 300) return null;
    let r; try { r = bt.run(bars, { strategy: id, capital: 1e9 }); } catch (e) { return null; }
    const c = r.trades.filter(function (t) { return !t.open; });
    return c.length ? { n: c.length, win: c.filter(function (t) { return t.pnlPct > 0; }).length / c.length, avg: c.reduce(function (a, t) { return a + t.pnlPct; }, 0) / c.length } : { n: 0 };
  }

  // Vì sao mã chưa có điểm mua ('' khi đang có).
  function whyNot(r) {
    const R = E.RULE, f = r.f, lo = [];
    if (E.isBuy(r.kind)) return '';
    if (r.kind === 'base') return 'vừa vượt đỉnh 20 phiên nhưng điểm tụt còn ' + r.score + ', cần từ ' + R.top + '. Chờ giá lùi lại trong 1 đến 5 phiên sau.';
    if (r.kind === 'near') return 'điểm đã đủ, còn cách đỉnh 20 phiên ' + pc(-f.brk20) + ', chờ đóng cửa vượt đỉnh.';
    if (f.brk20 > 0) return 'đang vượt đỉnh 20 phiên nhưng điểm chỉ ' + r.score + ', cần từ ' + R.top + '.' + (r.score < 70 ? ' Đo từ 2014, mua vượt đỉnh ở mã dưới 70 điểm lỗ khoảng 16% mỗi năm.' : '');
    if (r.score < R.top) {
      E.PARTS.forEach(function (p) { if (r.parts[p.id] < 40) lo.push(p.label + ' ' + r.parts[p.id]); });
      return 'điểm ' + r.score + ', cần từ ' + R.top + (lo.length ? '. Yếu nhất: ' + lo.join(', ') : '') + '.';
    }
    if (f.sb >= 1 && f.sb <= R.retestMax) return 'điểm đã đủ nhưng giá đã lùi ' + pc(-f.brk20) + ' dưới đỉnh, quá mức ' + pc(-R.retestDrop) + '.';
    return 'điểm đã đủ nhưng giá còn cách đỉnh 20 phiên ' + pc(-f.brk20) + (f.sb < 250 ? ', lần vượt đỉnh gần nhất đã ' + f.sb + ' phiên trước' : '') + '.';
  }

  // Bản ngắn cho bảng nhiều mã.
  function whyShort(r) { return r.score < E.RULE.top ? 'cần từ ' + E.RULE.top + ' điểm' : 'còn cách đỉnh 20 phiên ' + pc(-r.f.brk20); }
  // Mức vượt đỉnh 20 phiên để đặt cảnh báo giá: mã từ 70 điểm và giá chưa vượt; còn lại null.
  function breakLevel(r, bars) {
    if (!r || !bars || bars.length < 20 || r.score < E.SELL.score || E.isBuy(r.kind) || r.f.brk20 > 0) return null;
    let h = 0; for (let i = bars.length - 20; i < bars.length; i++) h = Math.max(h, bars[i].high);
    return h > bars[bars.length - 1].close ? Math.round(h * 100) / 100 : null;
  }

  // Tình huống (VST.precedent.CONDITIONS, tham số mặc định) có kết quả đo rõ, xảy ra trong 3 phiên gần nhất; ưu tiên tình huống xấu, rồi gần nhất.
  function recent(PC, b) {
    const pr = PC.prep(b), n = b.length, l = [];
    PC.CONDITIONS.forEach(function (c) {
      const m = PC.market([{ id: c.id }]); if (!m || m.cls === 'ref') return;
      const a = PC.cleanArgs(c, {});
      for (let i = n - 1; i >= n - 3; i--) if (c.test(pr, i, a)) { l.push({ c: c, m: m, ago: n - 1 - i }); break; }
    });
    return l.sort(function (x, y) { return (x.m.cls === 'down' ? 0 : 1) - (y.m.cls === 'down' ? 0 : 1) || x.ago - y.ago; })[0] || null;
  }

  const KIND_HEAD = { cheap: ['Điểm mua đang thử', 'ref'], retest: ['Đang có điểm mua', 'up'], brk: ['Đang có điểm mua', 'up'], base: ['Vừa vượt đỉnh, nên chờ lùi lại', 'ref'], near: ['Chưa có điểm mua, đang chờ vượt đỉnh', 'ref'], chase: ['Đừng đuổi', 'down'], avoid: ['Nên tránh lúc này', 'down'] };

  // o = { sym, sector, pn, data, index (nến VN-Index), nearCeil, below100 (VN-Index dưới MA100 | null), note (ghi chú đổi sàn), events: { list, day } (js/corp-events.js), earn: VST.earnings.info(mã) }.
  // → { row, thin, head: { title, cls, text }, checks: [{ level: 'good' | 'warn' | 'bad' | 'info', title, text }], strategies, history: [[k, điểm]], peers, sectorRank }
  function build(o) {
    const g = rowOf(o.pn, o.data, o.sym, o.sector), r = g.row, b = o.data.bars[o.sym], out = { row: r, thin: g.thin, none: g.none || '', checks: [], strategies: [], history: [], peers: [] };
    if (!r) { out.head = { title: 'Chưa chấm được', cls: '', text: 'Mã cần ít nhất ' + E.RULE.need + ' phiên giao dịch để chấm điểm.' }; return out; }
    const f = r.f, dec = Math.min(9, Math.floor(r.score / 10)), D = E.DECILES[dec], C = out.checks, add = function (level, title, text) { C.push({ level: level, title: title, text: text }); };
    const h = KIND_HEAD[r.kind] || [r.score >= 50 ? 'Chưa có điểm mua' : 'Chưa có điểm mua, điểm thấp', r.score >= 50 ? 'ref' : 'down'];
    const kd = r.kind && E.KINDS[r.kind];
    out.head = { title: h[0] + (E.isBuy(r.kind) ? ': ' + kd.label : ''), cls: h[1],
      text: r.kind === 'cheap' ? kd.desc + ' ' + E.cheapText : r.kind === 'near' ? 'Mã êm, điểm từ 80. ' + E.nearText(r) : kd ? kd.desc + ' Khi đo từ 2014, nhóm này ' + E.factText(r.kind) + ' (chưa trừ phí).'
        : 'Nhóm điểm ' + dec * 10 + ' đến ' + (dec === 9 ? 100 : dec * 10 + 9) + ' khi đo từ 2014: ' + ((D[0] + D[1]) / 2 >= 0 ? 'hơn' : 'kém') + ' mức chung ' + n1((D[0] + D[1]) / 2) + '% sau 10 phiên (chưa trừ phí).' };
    if (g.thin) { out.head.cls = 'down'; out.head.title = g.thin === 'value' ? 'Thanh khoản quá thấp' : 'Giá có bước nhảy bất thường'; out.head.text = g.thin === 'value' ? 'Điểm chỉ để tham khảo: kết quả đo chỉ áp dụng cho mã giao dịch từ 5 tỷ đồng mỗi phiên.' : 'Trong 25 phiên gần đây có phiên giá đổi quá 25%, thường do chia tách chưa điều chỉnh, nên điểm không đáng tin.'; }

    out.why = g.thin || r.kind === 'near' || r.kind === 'base' ? '' : whyNot(r);

    // Thị trường, trần, độ nóng
    if (o.below100 != null) add(o.below100 ? 'warn' : 'good', 'Thị trường', o.below100 ? 'VN-Index dưới MA100. Khi chạy thử cả danh mục, nghỉ mua lúc này làm lỗ sâu nhất giảm từ 28% còn 24%, lãi gần như không đổi.' : 'VN-Index trên MA100.');
    if (o.nearCeil) add('bad', 'Sát trần', 'Giá đang sát mức trần, mua khó khớp và thường là mua đuổi.');
    const v = f.avgValue / 1e9;
    add(v >= 20 ? 'good' : v >= 5 ? 'info' : 'bad', 'Thanh khoản', 'Giao dịch trung bình ' + (v >= 10 ? Math.round(v).toLocaleString('vi-VN') : n1(v)) + ' tỷ mỗi phiên. Để dễ ra vào, nên giữ lệnh dưới khoảng ' + (function (x) { return x >= 1e9 ? n1(x / 1e9) + ' tỷ' : Math.max(1, Math.round(x / 1e6)).toLocaleString('vi-VN') + ' triệu'; })(f.avgValue * 0.02) + ' (2% giá trị giao dịch).');
    const hot = f.r3 > 0.08 || f.r10 > 0.2, vol = f.vr5 > 2;
    add(hot ? 'bad' : f.r3 > 0.05 || vol ? 'warn' : 'good', 'Độ nóng', '3 phiên ' + sg(f.r3) + ', 10 phiên ' + sg(f.r10) + ', KL 5 phiên bằng ' + Math.round(f.vr5 * 100) + '% trung bình 50 phiên.' + (hot ? ' Đã tăng vội, mua lúc này hay gặp nhịp rung.' : ''));
    add(f.atr <= 0.025 ? 'good' : f.atr <= 0.04 ? 'info' : 'warn', 'Dao động ngày', 'Mỗi phiên dao động khoảng ' + pc(f.atr) + '.' + (f.atr > 0.04 ? ' Mã biến động mạnh kém mức chung khi đo từ 2014, nếu mua thì mua ít.' : ''));
    add(f.hi250 >= 0.9 ? 'good' : f.hi250 >= 0.75 ? 'info' : 'warn', 'So với đỉnh 1 năm', f.hi250 >= 0.999 ? 'Đang ở đỉnh 1 năm.' : 'Thấp hơn đỉnh 1 năm ' + pc(1 - f.hi250) + '.' + (f.hi250 < 0.75 ? ' Nhiều người còn kẹt giá cao phía trên.' : ''));
    // Tình huống đặc biệt trong 3 phiên gần nhất, đo gộp cả thị trường (điểm mua đã đo riêng nên bỏ qua).
    const PC = VST.precedent, ev = PC && !E.isBuy(r.kind) && b.length > 260 ? recent(PC, b) : null;
    if (ev) add(ev.m.cls === 'down' ? 'bad' : 'info', 'Vừa xảy ra', ev.c.label + (ev.ago ? ' ' + ev.ago + ' phiên trước. ' : ' phiên gần nhất. ') + ev.m.head + ' ' + ev.m.text);
    const w = waitRisk(b);
    if (w) add(w.bad > -0.05 ? 'good' : w.bad > -0.09 ? 'info' : 'warn', 'Chờ hàng về T+2', 'Trong ' + w.n + ' phiên gần đây, cứ 20 lần mua thì 1 lần lỗ từ ' + pc(w.bad) + ' trở lên trước khi bán được.');

    const SF = VST.strategyFacts, ag = SF && SF.agree && r.score >= E.RULE.top ? SF.agree(b) : null;
    if (ag) add('info', 'Đồng thuận', (ag.length ? ag.length + ' trong 10 chiến lược hợp mã điểm cao báo mua trong 3 phiên: ' + ag.map(function (id) { return VST.backtest.STRATEGIES[id].name; }).join(', ') + '.' : 'Chưa chiến lược nào trong 10 chiến lược hợp mã điểm cao báo mua trong 3 phiên.') + ' Đo từ 2022, có từ 2 chiến lược cùng báo thì lãi khoảng 8% mỗi năm, không có thì khoảng 2%; nhưng ở mã không thuộc nhóm để sau thì khác biệt này gần như mất.');
    if (E.isBuy(r.kind) && r.prio != null) {
      const w = E.prioWhy(r).join(', '), lo = E.later(r);
      add(lo ? 'warn' : 'good', 'So với các điểm mua khác', (lo ? 'Nên để sau' : 'Nên xem trước') + (w ? ': ' + w : '') + '. Đo từ 2022, chỉ mua nhóm nên xem trước thì lãi khoảng 7% mỗi năm, chỉ mua nhóm để sau thì lỗ 3 đến 4%.');
    }
    const sy = E.isBuy(r.kind) && r.kind !== 'cheap' ? E.story(o.pn, o.data, r.symbol) : null, sk = E.storyKind(sy);
    if (sy) add(sk === 'first' ? 'warn' : 'info', 'Báo mua từ bao giờ', sk === 'win' ? 'Đã lên ' + n1(sy.g * 100) + '% từ điểm mua đầu của đợt này mà vẫn báo mua. Nhóm này đo từ 2022 lãi khoảng 7,5% mỗi năm, mọi điểm mua khoảng 5%; nhưng các năm 2014–2021 thì không hơn.'
      : sk === 'first' ? 'Mới báo lần đầu, 20 phiên trước chưa báo. Chỉ mua mã mới báo thì đo từ 2022 gần như không lãi, mọi điểm mua lãi khoảng 5% mỗi năm. Không cần vội, mã khỏe thường báo lại.'
      : 'Báo mua ' + sy.run + ' phiên liền' + (sy.g != null ? ', ' + sg(sy.g) + ' từ điểm mua đầu của đợt này' : '') + '.');
    if (r.kind === 'retest') add('info', 'Lúc vào lệnh', 'Mua cuối phiên này hay phiên sau đều được. Nếu mua phiên sau: ' + E.openText);
    if (r.kind === 'cheap') add('info', 'Lúc vào lệnh', 'Kết quả đo tính theo mua giá mở cửa phiên sau. Không gấp: nhóm này không cần đúng phiên, chỉ cần điểm còn từ 80 và giá cách đỉnh 20 phiên không quá 5%.');
    if (r.kind === 'brk') add('info', 'Lúc vào lệnh', 'Kết quả đo tính theo mua giá mở cửa phiên sau. Mở cửa cao hơn vẫn mua được, trừ khi sát trần. ' + E.crossText + ' Nếu mua phiên sau: ' + E.openText);
    if (r.kind === 'near') add('info', 'Lúc vào lệnh', E.crossText + ' ' + E.cross15Text);

    // Ngành: hạng của ngành theo tăng 5 phiên, mã cùng ngành điểm cao hơn
    const sec = {}, mine = r.sector || o.sector || '';
    g.rows.forEach(function (x) { if (!x.sector || !isFinite(x.f.r5)) return; const s = sec[x.sector] || (sec[x.sector] = [0, 0]); s[0]++; s[1] += x.f.r5; });
    const rank = Object.keys(sec).filter(function (k) { return sec[k][0] >= 3; }).map(function (k) { return [k, sec[k][1] / sec[k][0]]; }).sort(function (a, c) { return c[1] - a[1]; });
    const at = rank.findIndex(function (x) { return x[0] === mine; });
    if (at >= 0) add(at < rank.length / 3 ? 'good' : at >= rank.length * 2 / 3 ? 'warn' : 'info', 'Nhóm ngành', mine + ' đi ' + sg(rank[at][1]) + ' trong 5 phiên, đứng thứ ' + (at + 1) + '/' + rank.length + ' nhóm.');
    if (o.note) add('info', 'Lưu ý', o.note);
    if (o.earn && VST.earnings) add(o.earn.kind === 'acc' ? 'good' : o.earn.kind === 'drop' || o.earn.kind === 'loss' ? 'warn' : 'info', 'Lợi nhuận quý', (VST.earnings.text(o.sym) + ' ' + VST.earnings.fact(o.earn.kind)).trim());
    const PE = VST.peRank, px = PE ? PE.info(o.sym) : null, poor = !!px && !!VST.earnings && VST.earnings.poor(o.sym);
    if (px) add(poor || px.pos == null || px.pos >= 0.8 ? 'warn' : px.pos < 0.5 ? 'good' : 'info', 'P/E so với thị trường', PE.text(o.sym) + ' ' + (poor ? PE.factText : VST.earnings && VST.earnings.best(o.sym) ? VST.earnings.bestText
      : px.pos < 0.2 ? 'Một phần năm rẻ nhất hơn mức chung ' + n1(PE.FACT.all60.low[1]) + '% sau 60 phiên khi đo từ 2022, nhưng chỉ hơn ở ' + PE.FACT.all60.low[2] + '/10 năm.'
      : px.pos >= 0.8 ? 'Một phần năm đắt nhất kém mức chung ' + n1(-PE.FACT.all60.high[1]) + '% sau 60 phiên khi đo từ 2022, kém ở ' + (10 - PE.FACT.all60.high[2]) + '/10 năm.' : ''));
    const CE = o.events && VST.corpEvents, en = CE ? CE.next(o.events.list, o.events.day, 30, true) : [], ew = CE ? CE.warns(o.events.list, o.events.day) : [];
    if (en.length) add('info', 'Sự kiện 30 ngày tới', en.slice(0, 4).map(CE.full).join('; ') + '.' + (en.some(CE.cuts) ? ' Phiên không hưởng quyền giá tham chiếu bị trừ phần quyền, giá xuống phiên đó chưa chắc là lỗ.' : ''));
    if (ew.length) add(ew.some(CE.serious) ? 'warn' : 'info', ew.some(CE.serious) ? 'Bị sở cảnh báo' : 'Bị sở nhắc nhở', ew.slice(0, 3).map(CE.full).join('; ') + '. ' + CE.warnText);
    g.rows.forEach(function (x) { if (mine && x.sector === mine && x.symbol !== o.sym) out.peers.push(x); });
    out.peers.sort(function (a, c) { return c.score - a.score; });

    out.strategies = STRATS.map(function (id) { return stateOf(id, b, { index: o.index }); }).filter(Boolean);
    o.pn.days.forEach(function (d, k) { const x = o.pn.at.get(d).get(o.sym); if (x) out.history.push([k, x.score, k === o.pn.days.length - 1 ? r.kind : x.kind]); });
    return out;
  }

  // Xem lại các lệnh đã ghi trong Nhật ký: lúc mua mã được mấy điểm (điểm chốt phiên trước, là số nhìn thấy khi đặt lệnh), có mua lúc vượt đỉnh 20 phiên không, và nếu bán theo E.SELL thì ra sao.
  // list: [{ sym, open: 'YYYY-MM-DD', close: 'YYYY-MM-DD' | '', px (giá mua, nghìn đồng), pct (lãi thật sau phí, 0,1 = 10%) }] → [{ ...lệnh, score | null, brk, rule: { ret, days, done } | null }] mới mua trước.
  function pastTrades(list, data, sectorOf) {
    const day = function (s) { return Math.floor(Date.parse(s + 'T00:00:00Z') / 86400000); }, use = list.filter(function (t) { return data.bars[t.sym] && data.bars[t.sym].length; });
    const from = use.reduce(function (m, t) { return Math.min(m, day(t.open)); }, Infinity), sc = use.length ? E.scoreHistory(data, sectorOf, { from: (from - 12) * 86400 }) : {};
    return list.map(function (t) {
      const o = Object.assign({}, t, { score: null, brk: false, rule: null }), b = data.bars[t.sym], s = sc[t.sym]; if (!b || !b.length || !s) return o;
      const d0 = day(t.open); let i = b.length - 1; while (i >= 0 && E.vnDay(b[i].time) > d0) i--;
      if (i < 21 || E.vnDay(b[i].time) !== d0) return o;
      if (!isNaN(s[i - 1])) o.score = s[i - 1];
      let hi = 0; for (let k = i - 20; k < i; k++) hi = Math.max(hi, b[k].high);
      const e = Math.min(b[i].high, Math.max(b[i].low, t.px)); o.brk = b[i].high > hi && e >= hi * 0.995; // nến đã điều chỉnh cổ tức nên kéo giá mua về trong biên phiên đó
      let out = -1; for (let j = i + 2; j < b.length; j++) if (E.sellCheck(isNaN(s[j]) ? null : s[j], b[j].close / e - 1).sell) { out = j; break; }
      const k = out < 0 ? b.length - 1 : Math.min(out + 1, b.length - 1), px = out >= 0 && out + 1 < b.length ? b[k].open : b[k].close;
      o.rule = { ret: px / e * 0.9945 - 1, days: k - i, done: out >= 0 && out + 1 < b.length }; return o;
    }).sort(function (a, c) { return a.open < c.open ? 1 : a.open > c.open ? -1 : a.sym < c.sym ? -1 : 1; });
  }
  // Tóm tắt theo nhóm: → { all, hi (từ 80 điểm), lo (dưới 80), brk, first (dưới 80 mà mua lúc vượt đỉnh) }, mỗi nhóm { n, avg, win, rule } | null khi không có lệnh.
  function pastSum(rows) {
    const g = function (f) { const l = rows.filter(function (r) { return r.score != null && r.pct != null && f(r); }), n = l.length, m = function (h) { return l.reduce(function (t, r) { return t + h(r); }, 0) / n; }; return n ? { n: n, avg: m(function (r) { return r.pct; }), win: m(function (r) { return r.pct > 0 ? 1 : 0; }), rule: m(function (r) { return r.rule ? r.rule.ret : 0; }) } : null; };
    return { all: g(function () { return true; }), hi: g(function (r) { return r.score >= E.RULE.top; }), lo: g(function (r) { return r.score < E.RULE.top; }), chase: g(function (r) { return r.score < E.RULE.top && r.brk; }) };
  }

  VST.preBuy = { pastTrades: pastTrades, pastSum: pastSum, breakLevel: breakLevel, whyShort: whyShort, build: build, rowOf: rowOf, stateOf: stateOf, waitRisk: waitRisk, ownHistory: ownHistory, whyNot: whyNot, recent: recent, STRATS: STRATS };
})(typeof window !== 'undefined' ? window : globalThis);
