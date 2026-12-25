// Nhật ký lệnh — nhận lỗi hay gặp theo quy tắc cố định và đọc nhanh kết quả (thêm vào VST.journal; thuần, chạy được trong Node).
// Mỗi quy tắc: xét được trên những lệnh nào (base), phạm bao nhiêu lệnh (n), mất thêm bao nhiêu tiền nếu tính được (cost).
// Dưới RULES.minBase lệnh xét được thì chỉ hiện số đếm, không kết luận.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const J = VST.journal, R = J.RULES;

  const p1 = function (x) { return (Math.round(x * 1000) / 10).toString().replace('.', ','); };
  const pct = function (x) { return p1(x) + '%'; };
  const mean = function (a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; };

  // Nến ngày → { days: ['YYYY-MM-DD'], bars }. Nến VNDirect ghi 0:00 UTC hoặc 0:00 giờ VN đều ra đúng ngày.
  function indexBars(bars) { return { bars: bars, days: bars.map(function (b) { return J.dayOf(b.time * 1000); }) }; }
  function at(ix, date, after) { // phiên đầu tiên từ `date` trở đi (after) hoặc phiên cuối không sau `date`
    let lo = 0, hi = ix.days.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ix.days[m] < date) lo = m + 1; else hi = m; }
    if (after || ix.days[lo] === date) return lo < ix.days.length ? lo : -1;
    return lo - 1;
  }
  // Số liệu giá quanh lệnh. Nến đã điều chỉnh cổ tức / chia tách nên đưa giá vào, giá ra về cùng thang trước khi so:
  // giá ghi trong sổ nằm ngoài biên độ phiên hôm đó thì kéo về mép gần nhất (adj = true, độ chính xác kém hơn).
  function context(t, bars) {
    if (!bars || !(bars.days || bars).length) return null;
    const ix = bars.days ? bars : indexBars(bars), b = ix.bars;
    const i = at(ix, t.openDate, true), j = t.closeDate ? at(ix, t.closeDate) : b.length - 1;
    if (i < 0 || j < i || ix.days[i] > (t.closeDate || '9999')) return null;
    const fit = function (px, k) { return Math.min(b[k].high, Math.max(b[k].low, px)); };
    const first = t.adds && t.adds.length ? t.firstPrice : t.avgIn;
    const inn = fit(first, i), out = t.closeDate ? fit(t.lastPrice, j) : b[j].close;
    const r = { adj: Math.abs(inn / first - 1) > 0.01, i: i, j: j };
    if (i >= 5) r.run5 = inn / b[i - 5].close - 1;
    if (i >= 20) { let s = 0; for (let k = i - 20; k < i; k++) s += b[k].close; r.ma20 = inn / (s / 20) - 1; }
    // Lãi / lỗ lớn nhất từng có trong lúc nắm (không kể biến động trong phiên mua và phiên bán vì không biết thứ tự).
    let hi = Math.max(inn, out), lo = Math.min(inn, out);
    for (let k = i + 1; k < j; k++) { hi = Math.max(hi, b[k].high); lo = Math.min(lo, b[k].low); }
    r.mfe = t.side > 0 ? hi / inn - 1 : 1 - lo / inn;
    r.mae = t.side > 0 ? lo / inn - 1 : 1 - hi / inn;
    const after = b.slice(j + 1, j + 1 + R.afterSess).map(function (x) { return x.close; });
    r.afterN = t.closeDate ? after.length : 0;
    if (r.afterN) r.after = t.side > 0 ? Math.max.apply(null, after) / out - 1 : 1 - Math.min.apply(null, after) / out;
    // Giá đóng cửa gần nhất so với giá bán (dương: giá đi tiếp theo hướng lệnh sau khi đã thoát).
    r.nowN = t.closeDate ? b.length - 1 - j : 0;
    if (r.nowN > 0) r.now = t.side > 0 ? b[b.length - 1].close / out - 1 : 1 - b[b.length - 1].close / out;
    return r;
  }

  // ctx: { capital, bars: { MÃ: nến }, sellTax… }. Trả danh sách lỗi, lỗi hay gặp và tốn tiền lên trước.
  function mistakes(trades, ctx) {
    ctx = ctx || {};
    const bars = ctx.bars || {}, ixs = {};
    const cx = trades.map(function (t) {
      const b = bars[t.sym];
      if (!b || !b.length) return null;
      ixs[t.sym] = ixs[t.sym] || indexBars(b);
      return context(t, ixs[t.sym]);
    });
    const hasBars = cx.some(Boolean);
    const wins = trades.filter(function (t) { return t.pnl > 0; });
    const midWin = J.median(wins.map(function (t) { return t.sess; }));
    const midVal = J.median(trades.map(function (t) { return t.base; }));

    // test(t, i) → undefined: không xét được; false: xét được, không phạm; { text, cost } : phạm.
    const defs = [
      { id: 'nostop', title: 'Vào lệnh không đặt cắt lỗ', rule: 'Lệnh mở vị thế không ghi giá cắt lỗ.', fix: 'Ghi mức cắt lỗ ngay lúc vào lệnh. Chưa biết đặt ở đâu thì chưa mua.',
        test: function (t) { return t.stop0 ? false : { text: 'không có mức cắt lỗ' }; } },
      { id: 'late', title: 'Không bán theo cắt lỗ đã đặt', rule: 'Lệnh bán ở giá xấu hơn mức cắt lỗ quá ' + pct(R.stopSlip) + ', khi đã giữ quá ' + R.freshSess + ' phiên (hàng đã về).', fix: 'Đặt cảnh báo giá ở mức cắt lỗ và bán ngay khi chạm.',
        test: function (t) {
          if (!t.stopEnd || t.sess <= R.freshSess) return undefined;
          let cost = 0, worst = 0;
          t.exits.forEach(function (x) {
            const over = x.stop ? t.side * (x.stop - x.price) : 0;
            if (over > x.stop * R.stopSlip && J.sessions(t.openDate, x.date) > R.freshSess) { cost += over * x.qty * t.unit; worst = Math.max(worst, over / x.stop); }
          });
          if (cost) return { text: 'bán kém mức đã đặt ' + pct(worst), cost: cost };
          return t.pnl < 0 ? false : undefined;
        } },
      { id: 'loosen', title: 'Nới cắt lỗ ra xa hơn', rule: 'Có dòng "Dời mức" đưa cắt lỗ ra xa giá hơn mức trước đó.', fix: 'Chỉ dời cắt lỗ theo chiều có lãi, không dời để tránh bán lỗ.',
        test: function (t) { return !t.stop0 ? undefined : t.loosened ? { text: 'nới ' + t.loosened + ' lần' } : false; } },
      { id: 'hold', title: 'Gồng lỗ lâu hơn giữ lãi', rule: 'Lệnh lỗ giữ lâu hơn ' + String(R.holdTimes).replace('.', ',') + ' lần thời gian giữ thường gặp (trung vị) của các lệnh lãi. Cần ít nhất 5 lệnh lãi.', fix: 'Lệnh lỗ quá thời gian giữ thường ngày mà chưa hồi thì xem lại lý do mua.',
        test: function (t) {
          if (wins.length < 5 || !(t.pnl < 0)) return undefined;
          return t.sess > Math.max(midWin * R.holdTimes, midWin + 2) ? { text: 'giữ ' + t.sess + ' phiên, lệnh lãi thường ' + Math.round(midWin) + ' phiên' } : false;
        } },
      { id: 'chase', title: 'Mua đuổi', bars: true, rule: 'Giá vào đã tăng từ ' + pct(R.chaseRun) + ' so với 5 phiên trước, hoặc cao hơn đường trung bình 20 phiên từ ' + pct(R.chaseMa) + '.', fix: 'Chờ giá nghỉ hoặc lùi về gần MA20 rồi mới mua.',
        test: function (t, i) {
          const c = cx[i];
          if (t.side < 0 || t.kind !== 'stock' || !c || c.run5 == null) return undefined;
          if (c.run5 >= R.chaseRun) return { text: 'mua khi giá đã tăng ' + pct(c.run5) + ' trong 5 phiên' };
          return c.ma20 != null && c.ma20 >= R.chaseMa ? { text: 'mua cao hơn MA20 ' + pct(c.ma20) } : false;
        } },
      { id: 'early', title: 'Bán lãi quá sớm', bars: true, rule: 'Lệnh lãi, sau khi bán hết ' + R.afterSess + ' phiên giá đóng cửa có lúc cao hơn giá bán từ ' + pct(R.afterRise) + '.', fix: 'Bán một phần, phần còn lại giữ tới khi thủng mức giữ lãi.',
        test: function (t, i) {
          const c = cx[i];
          if (!(t.pnl > 0) || !c || c.afterN < R.afterSess) return undefined;
          return c.after >= R.afterRise ? { text: 'sau khi bán giá đi tiếp ' + pct(c.after) } : false;
        } },
      { id: 'giveback', title: 'Để lãi thành lỗ', bars: true, rule: 'Lệnh từng lãi từ ' + pct(R.gaveBack) + ' trong lúc nắm nhưng đóng lại bị lỗ.', fix: 'Khi lãi đủ xa, dời cắt lỗ lên ít nhất bằng giá vốn.',
        test: function (t, i) {
          const c = cx[i];
          if (!c || t.sess < 2 || c.mfe < R.gaveBack) return undefined;
          return t.pnl < 0 ? { text: 'từng lãi ' + pct(c.mfe) } : false;
        } },
      { id: 'avgdown', title: 'Mua thêm khi đang lỗ', rule: 'Mua thêm ở giá thấp hơn giá vốn từ ' + pct(R.avgDown) + '. Chỉ xét lệnh có mua thêm.', fix: 'Chỉ mua thêm khi lệnh trước đang có lãi, trừ khi đã định trước mua làm nhiều phần.',
        test: function (t) {
          if (!t.adds.length) return undefined;
          const d = t.adds.filter(function (a) { return t.side * (a.avg - a.price) >= a.avg * R.avgDown; });
          return d.length ? { text: 'mua thêm khi lỗ ' + d.length + ' lần' } : false;
        } },
      { id: 'revenge', title: 'Vào lệnh lớn ngay sau khi lỗ', rule: 'Mở lệnh trong ' + R.revengeSess + ' phiên sau khi đóng một lệnh lỗ, số tiền từ ' + String(R.revengeSize).replace('.', ',') + ' lần mức thường dùng (trung vị). Chỉ xét lệnh mở ngay sau lệnh lỗ.', fix: 'Sau một lệnh lỗ, lệnh kế tiếp giữ nguyên hoặc giảm số tiền.',
        test: function (t) {
          const prev = trades.filter(function (x) { return x !== t && x.pnl < 0 && x.closeDate <= t.openDate && J.sessions(x.closeDate, t.openDate) <= R.revengeSess && !(x.closeDate === t.openDate && x.at > t.at); });
          if (!prev.length) return undefined;
          return t.base >= midVal * R.revengeSize ? { text: 'gấp ' + (t.base / midVal).toFixed(1).replace('.', ',') + ' lần mức thường dùng, sau lệnh lỗ ' + prev[prev.length - 1].sym } : false;
        } },
      { id: 'big', title: 'Lệnh quá lớn so với vốn', capital: true, rule: 'Rủi ro tới cắt lỗ quá ' + pct(R.riskPct) + ' vốn, hoặc một mã chiếm quá ' + pct(R.sizePct) + ' vốn.', fix: 'Tính khối lượng từ số tiền chịu lỗ, có sẵn ở Phòng phân tích, mục Vị thế và rủi ro.',
        test: function (t) {
          if (!(ctx.capital > 0)) return undefined;
          const r = t.risk / ctx.capital, s = t.base / ctx.capital;
          return r > R.riskPct ? { text: 'rủi ro ' + pct(r) + ' vốn' } : s > R.sizePct ? { text: 'chiếm ' + pct(s) + ' vốn' } : false;
        } },
      { id: 'mood', title: 'Vào lệnh theo cảm xúc', rule: 'Cảm xúc khi vào ghi là Sợ lỡ sóng, Tham, Muốn gỡ hoặc Mệt, vội. Chỉ xét lệnh có ghi cảm xúc.', fix: 'Gặp các cảm xúc này thì chờ sang phiên sau rồi quyết lại.',
        test: function (t) { return !t.mood ? undefined : ['fomo', 'greedy', 'revenge', 'tired'].indexOf(t.mood) >= 0 ? { text: J.labelOf(J.MOODS, t.mood).toLowerCase() } : false; } },
      { id: 'noplan', title: 'Không ghi lý do mua', rule: 'Lệnh mở vị thế để trống cả chiến lược lẫn lý do vào.', fix: 'Viết một câu lý do trước khi đặt lệnh.',
        test: function (t) { return t.setup || t.reason ? false : { text: 'không có chiến lược, lý do' }; } },
    ];
    const order = { often: 0, some: 1, few: 2, none: 3, off: 4 };
    return defs.map(function (d) {
      const hits = [], ok = [];
      trades.forEach(function (t, i) { const r = d.test(t, i); if (r === undefined) return; if (r) hits.push({ trade: t, text: r.text, cost: r.cost || 0 }); else ok.push(t); });
      const n = hits.length, base = n + ok.length;
      const out = { id: d.id, title: d.title, rule: d.rule, fix: d.fix, n: n, base: base, rate: base ? n / base : null, hits: hits.reverse(),
        cost: hits.reduce(function (s, h) { return s + h.cost; }, 0), pnl: hits.reduce(function (s, h) { return s + h.trade.pnl; }, 0) };
      out.need = d.capital && !(ctx.capital > 0) ? 'capital' : d.bars && !hasBars && trades.length ? 'bars' : null;
      out.level = out.need ? 'off' : base < R.minBase ? 'few' : n >= 3 && out.rate >= R.often ? 'often' : n ? 'some' : 'none';
      // So kết quả hai nhóm chỉ khi mỗi nhóm có từ 5 lệnh và quy tắc không tự chọn theo lãi / lỗ.
      if (['late', 'hold', 'early', 'giveback'].indexOf(d.id) < 0 && n >= 5 && ok.length >= 5) out.compare = { hit: mean(hits.map(function (h) { return h.trade.pct; })), rest: mean(ok.map(function (t) { return t.pct; })) };
      return out;
    }).sort(function (a, b) { return order[a.level] - order[b.level] || (b.rate || 0) - (a.rate || 0); });
  }

  // Đọc nhanh: vài câu theo luật cố định, không khuyến nghị mua bán.
  function reading(s, o) {
    const out = [];
    if (!s.n) return out;
    if (s.n < 10) { out.push('Mới có ' + s.n + ' lệnh đã đóng, chưa đủ để kết luận. Từ khoảng 30 lệnh các tỷ lệ mới bắt đầu đáng tin.'); return out; }
    if (s.payoff != null) {
      out.push('Lệnh lãi trung bình bằng ' + s.payoff.toFixed(2).replace('.', ',') + ' lần lệnh lỗ, nên nếu lệnh nào cũng vào cùng số tiền thì cần thắng trên ' + pct(s.needRate) + ' mới có lãi. Đang thắng ' + pct(s.winRate) + '.');
      if (s.net > 0 && s.expectPct < 0) out.push('Tính theo tiền thì lãi, tính theo % thì lỗ: kết quả nhờ các lệnh lãi vào nhiều tiền hơn các lệnh lỗ.');
      if (s.net < 0 && s.expectPct > 0) out.push('Tính theo % thì lãi, tính theo tiền thì lỗ: các lệnh lỗ vào nhiều tiền hơn các lệnh lãi.');
    }
    if (s.n < 30) out.push('Tỷ lệ thắng thật có thể nằm trong khoảng ' + pct(s.winRange[0]) + ' tới ' + pct(s.winRange[1]) + ' vì mới có ' + s.n + ' lệnh.');
    else if (s.t != null) out.push(s.t >= 2 ? 'Lãi trung bình mỗi lệnh lớn hơn 0 rõ ràng, khó là do may mắn.' : s.t <= -2 ? 'Cách đánh hiện tại đang lỗ rõ ràng, không phải do xui.' : 'Lãi lỗ trung bình mỗi lệnh chưa khác 0 rõ ràng, có thể chỉ do may rủi.');
    if (s.top2 != null && s.top2 >= 1) out.push('Hai lệnh lãi nhiều nhất cộng lại đã bằng hoặc hơn cả tổng lãi. Bỏ hai lệnh này thì không còn lãi.');
    else if (s.top2 != null && s.top2 >= 0.6) out.push('Hai lệnh lãi nhiều nhất chiếm ' + pct(s.top2) + ' tổng lãi. Bỏ hai lệnh này thì kết quả kém đi nhiều.');
    if (s.feeShare != null && s.feeShare >= 0.15) out.push('Phí và thuế lấy mất ' + pct(s.feeShare) + ' số lãi trước phí của các lệnh thắng. Giao dịch thưa hơn sẽ giữ lại được nhiều hơn.');
    if (s.holdWin != null && s.holdLoss != null && s.losses >= 5 && s.wins >= 5 && s.holdLoss > s.holdWin * R.holdTimes) out.push('Lệnh lỗ thường giữ ' + Math.round(s.holdLoss) + ' phiên, lâu hơn lệnh lãi (' + Math.round(s.holdWin) + ' phiên).');
    if (o && o.curve && o.curve.dd.pct != null && o.curve.dd.pct >= 0.1) out.push('Có lúc tài khoản giảm ' + pct(o.curve.dd.pct) + ' từ đỉnh lãi (chỉ tính lệnh đã chốt).');
    return out;
  }

  Object.assign(J, { indexBars: indexBars, context: context, mistakes: mistakes, reading: reading });
})(typeof window !== 'undefined' ? window : globalThis);
