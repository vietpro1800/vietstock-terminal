// Tab "Mua gì ngày mai" của Quant VN — hàm thuần (VST.tomorrow), không đụng DOM hay mạng.
// Chỉ dùng nến ngày ĐÃ CHỐT (bỏ nến phiên đang chạy), tìm mã đang ở thế đáng mua cho phiên giao dịch kế tiếp, chia theo
// tiêu chí (SETUPS): tích lũy chờ nổ, pullback về hỗ trợ trong xu hướng tăng, nền phẳng sát đỉnh, tiền vào âm thầm.
// Mỗi mã có điểm 0–100 và lý do. Không có vùng mua, cắt lỗ, mục tiêu (ý Việt). Mã đã vượt nền ngay phiên vừa chốt
// thuộc tab Hôm nay, không lặp lại ở đây.
(function (root) {
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest;
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;

  const P = {
    need: 61,             // cần ≥ 61 phiên (MA50 + độ dốc MA50 10 phiên, OBV 60 phiên)
    minAvgValue: 3e9,     // GTGD TB 20 phiên ≥ 3 tỷ đồng
    limits: { hose: 0.07, hnx: 0.10, upcom: 0.15 },
    perGroup: 8,          // tối đa 8 mã mỗi tiêu chí
    // Kiểm chứng (như tab Hôm nay): mua giá mở cửa phiên sau, bán khi lãi 6% / lỗ 3% / giữ 4 phiên, sớm nhất T+2.
    takeProfit: 0.06,
    stopLoss: 0.03,
    maxHold: 4,
  };

  function vnDay(t) { return Math.floor((t + VN_OFFSET) / DAY); }
  function vnMinutes(t) { return Math.floor(((t + VN_OFFSET) % DAY) / 60); }
  function barValue(b) { return b.close * bt.PRICE_UNIT * b.volume; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  // Thang tuyến tính: x = good → 1, x = bad → 0 (good có thể nhỏ hơn bad).
  function lin(x, bad, good) { return clamp01((x - bad) / (good - bad)); }

  // Bỏ nến của phiên chưa chốt: nến cuối là hôm nay (giờ VN) và chưa tới 15:00.
  function closedBars(bars, now) {
    if (!bars || !bars.length) return bars;
    const last = bars[bars.length - 1];
    if (vnDay(last.time) === vnDay(now) && vnMinutes(now) < 15 * 60) return bars.slice(0, -1);
    return bars;
  }

  // Ngày giao dịch kế tiếp sau phiên t (giây). isTradingDay(ms) — mặc định VST.marketClock (ngày lễ VN), không có thì thứ 2–6.
  function nextSession(t, isTradingDay) {
    const f = isTradingDay || (VST.marketClock && VST.marketClock.isTradingDay) || function (ms) {
      const wd = new Date(ms + VN_OFFSET * 1000).getUTCDay();
      return wd >= 1 && wd <= 5;
    };
    let d = vnDay(t) + 1;
    for (let k = 0; k < 20 && !f(d * DAY * 1000 - VN_OFFSET * 1000 + 12 * 3600000); k++) d++;
    return d * DAY - VN_OFFSET; // 0:00 giờ VN của ngày đó (giây)
  }

  function sma(bars, i, n) {
    if (i - n + 1 < 0) return null;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += bars[j].close;
    return s / n;
  }
  function maxHigh(bars, a, b) { let h = -Infinity; for (let j = Math.max(0, a); j <= b; j++) h = Math.max(h, bars[j].high); return h; }
  function minLow(bars, a, b) { let l = Infinity; for (let j = Math.max(0, a); j <= b; j++) l = Math.min(l, bars[j].low); return l; }
  function avgVol(bars, a, b) { let s = 0, n = 0; for (let j = Math.max(0, a); j <= b; j++) { s += bars[j].volume; n++; } return n ? s / n : 0; }

  // Biên độ của mã vào ngày của một nến. exchange: tên sàn, hoặc { cut, before, after } cho mã đổi sàn (VST.exchanges.spec).
  function limitAt(p, exchange, time) {
    const e = exchange && typeof exchange === 'object' ? (time >= exchange.cut ? exchange.after : exchange.before) : exchange;
    return p.limits[e] || p.limits.hose;
  }

  // Chỉ số của nến i (đã chốt). null khi chưa đủ P.need phiên.
  function features(bars, i, exchange) {
    if (!bars || i < P.need - 1 || i >= bars.length) return null;
    const b = bars[i], prev = bars[i - 1].close;
    const ma20 = sma(bars, i, 20), ma50 = sma(bars, i, 50), ma50p = sma(bars, i - 10, 50);
    let val = 0;
    for (let j = i - 19; j <= i; j++) val += barValue(bars[j]);
    // OBV 60 phiên gần nhất, KL ngày tăng / ngày giảm 20 phiên.
    let obv = 0, obvMax20 = -Infinity, upV = 0, dnV = 0;
    for (let j = i - 59; j <= i; j++) {
      const ch = bars[j].close - bars[j - 1].close;
      obv += ch > 0 ? bars[j].volume : ch < 0 ? -bars[j].volume : 0;
      if (j >= i - 20 && j < i) obvMax20 = Math.max(obvMax20, obv);
      if (j > i - 20) { if (ch > 0) upV += bars[j].volume; else if (ch < 0) dnV += bars[j].volume; }
    }
    const range = b.high - b.low;
    const change = prev > 0 ? b.close / prev - 1 : 0;
    const limit = limitAt(P, exchange, b.time);
    return {
      close: b.close, change: change, ma20: ma20, ma50: ma50, ma50Up: ma50p != null && ma50 > ma50p,
      avgValue: val / 20, value: barValue(b),
      avgVol20: avgVol(bars, i - 20, i - 1), avgVol50: avgVol(bars, i - 50, i - 1),
      vol3: avgVol(bars, i - 2, i), vol5: avgVol(bars, i - 4, i), vol10: avgVol(bars, i - 9, i),
      hi5: maxHigh(bars, i - 4, i), lo5: minLow(bars, i - 4, i),
      hi15: maxHigh(bars, i - 14, i), lo15: minLow(bars, i - 14, i), prevHi15: maxHigh(bars, i - 14, i - 1),
      hi20: maxHigh(bars, i - 19, i), lo20: minLow(bars, i - 19, i), prevHi20: maxHigh(bars, i - 19, i - 1),
      hi10: maxHigh(bars, i - 9, i), hi55: maxHigh(bars, i - 54, i), hi120: maxHigh(bars, i - 119, i),
      low2: Math.min(b.low, bars[i - 1].low),
      ret10: bars[i - 10].close > 0 ? b.close / bars[i - 10].close - 1 : 0,
      obvHigh: obv >= obvMax20, upDown: dnV > 0 ? upV / dnV : (upV > 0 ? 9 : 0),
      closePos: range > 0 ? (b.close - b.low) / range : (change > 0 ? 1 : 0.5),
      nearFloor: change <= -limit * 0.9,
    };
  }

  function n1(x) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }
  function pc(x) { return n1(x * 100) + '%'; }

  // ---------- Tiêu chí ----------
  // test(f) → null | { score (0–100), reasons: [] }.

  const SETUPS = [
    {
      id: 'squeeze', label: 'Tích lũy chờ nổ', short: 'Tích lũy',
      desc: 'Giá đi ngang trong nền hẹp 15 phiên (biên độ ≤ 12%), 5 phiên gần nhất càng co hẹp (≤ 6%), khối lượng cạn dần ' +
        '(KL 5 phiên ≤ 85% TB 50 phiên), giá ở sát cạnh trên của nền (cách ≤ 5%), trên MA50. Chờ một phiên nổ khối lượng vượt nền.',
      test: function (f) {
        const depth = f.hi15 / f.lo15 - 1, tight5 = f.hi5 / f.lo5 - 1, dry = f.avgVol50 > 0 ? f.vol5 / f.avgVol50 : 9;
        const gap = 1 - f.close / f.prevHi15;
        if (!(f.close > f.ma50 && f.ma20 >= f.ma50 * 0.97)) return null;
        if (depth > 0.12 || tight5 > 0.06 || tight5 > depth * 0.75 || dry > 0.85 || gap > 0.05 || gap < 0) return null;
        const nearTop = f.hi15 >= f.hi120 * 0.9;
        const s = 30 * lin(depth, 0.12, 0.04) + 25 * lin(dry, 0.85, 0.4) + 20 * lin(gap, 0.05, 0) +
          (f.ma20 > f.ma50 ? 10 : 0) + (nearTop ? 10 : 0) + (f.change > 0 ? 5 : 0);
        const r = ['Nền 15 phiên biên độ ' + pc(depth), '5 phiên gần nhất chỉ dao động ' + pc(tight5),
          'KL 5 phiên bằng ' + Math.round(dry * 100) + '% TB 50 phiên', 'Cách đỉnh nền ' + pc(gap)];
        if (nearTop) r.push('Nền nằm sát đỉnh 6 tháng');
        return { score: Math.round(s), reasons: r, level: f.prevHi15 }; // level: đỉnh nền, vượt mức này là nổ
      },
    },
    {
      id: 'pullback', label: 'Pullback về hỗ trợ', short: 'Pullback',
      desc: 'Xu hướng tăng (MA20 trên MA50, MA50 đi lên), giá vừa điều chỉnh 4–15% từ đỉnh gần (đỉnh 15 phiên sát đỉnh 55 phiên) về chạm MA20 ' +
        'hoặc MA50, khối lượng lúc điều chỉnh thấp hơn TB 20 phiên, phiên cuối có lực đỡ (đóng cửa ở nửa trên biên độ, giảm không quá 1%).',
      test: function (f) {
        if (!(f.ma20 > f.ma50 && f.ma50Up && f.close > f.ma50)) return null;
        const drop = 1 - f.close / f.hi10;
        if (drop < 0.04 || drop > 0.15 || f.hi15 < f.hi55 * 0.97) return null;
        let sup = null;
        if (f.close >= f.ma20 * 0.98 && f.low2 <= f.ma20 * 1.02) sup = 'MA20';
        else if (f.close >= f.ma50 * 0.98 && f.low2 <= f.ma50 * 1.02) sup = 'MA50';
        if (!sup) return null;
        const dry = f.avgVol20 > 0 ? f.vol3 / f.avgVol20 : 9;
        if (dry > 0.9 || f.closePos < 0.5 || f.change < -0.01) return null;
        const trend = f.ma20 / f.ma50 - 1;
        const s = 20 * lin(trend, 0, 0.08) + 20 * (drop <= 0.1 ? 1 : lin(drop, 0.15, 0.1)) + 20 * lin(dry, 0.9, 0.45) +
          15 * f.closePos + (f.change > 0 ? 10 : 0) + (sup === 'MA20' ? 5 : 0) + (f.hi15 >= f.hi55 ? 10 : 5);
        return {
          score: Math.round(s), reasons: ['Xu hướng tăng, MA20 trên MA50 ' + pc(trend), 'Điều chỉnh ' + pc(drop) + ' từ đỉnh gần về ' + sup,
            'KL 3 phiên bằng ' + Math.round(dry * 100) + '% TB 20 phiên', f.change > 0 ? 'Phiên cuối hồi lại ' + pc(f.change) : 'Phiên cuối có lực đỡ cuối phiên'],
        };
      },
    },
    {
      id: 'flatTop', label: 'Nền phẳng sát đỉnh', short: 'Sát đỉnh',
      desc: 'Giá đi ngang 20 phiên trong biên độ ≤ 8% ngay sát đỉnh 6 tháng (đỉnh nền cách đỉnh 120 phiên ≤ 3%), đóng cửa cách đỉnh nền ≤ 3%, ' +
        'trên MA20 và MA50, MA50 đi lên. Vượt đỉnh nền là vượt luôn đỉnh 6 tháng, ít người kẹt hàng phía trên.',
      test: function (f) {
        const flat = f.hi20 / f.lo20 - 1, gap = 1 - f.close / f.prevHi20, toTop = 1 - f.hi20 / f.hi120;
        if (!(f.close > f.ma20 && f.close > f.ma50 && f.ma50Up)) return null;
        if (flat > 0.08 || toTop > 0.03 || gap > 0.03 || gap < 0) return null;
        const s = 30 * lin(1 - f.close / f.hi120, 0.06, 0.005) + 25 * lin(flat, 0.08, 0.03) + (f.ma20 > f.ma50 ? 15 : 0) +
          15 * lin(f.upDown, 0.8, 2) + 15 * f.closePos;
        return {
          score: Math.round(s), reasons: ['Nền 20 phiên biên độ ' + pc(flat), 'Cách đỉnh 6 tháng ' + pc(1 - f.close / f.hi120),
            'KL ngày tăng gấp ' + n1(Math.min(f.upDown, 9)) + ' lần ngày giảm'].concat(f.ma20 > f.ma50 ? ['MA20 trên MA50, MA50 đi lên'] : ['MA50 đi lên']),
          level: f.prevHi20,
        };
      },
    },
    {
      id: 'quietFlow', label: 'Tiền vào âm thầm', short: 'Tiền vào',
      desc: 'Giá gần như đứng yên 10 phiên (±5%) nhưng 20 phiên qua khối lượng ngày tăng gấp ≥ 1,5 lần ngày giảm và OBV lập đỉnh 20 phiên, ' +
        'KL 10 phiên không thấp hơn 90% TB 50 phiên, giá chưa ở đỉnh 20 phiên, không dưới MA50 quá 3%. Dấu hiệu có người gom dần.',
      test: function (f) {
        if (Math.abs(f.ret10) > 0.05 || f.upDown < 1.5 || !f.obvHigh || f.close < f.ma50 * 0.97) return null;
        const act = f.avgVol50 > 0 ? f.vol10 / f.avgVol50 : 0;
        if (act < 0.9 || f.close >= f.prevHi20 * 0.98) return null;
        const s = 35 * lin(f.upDown, 1.5, 3) + 20 + 15 * lin(Math.abs(f.ret10), 0.05, 0.01) + 10 * lin(act, 0.9, 1.5) +
          (f.close > f.ma20 ? 10 : 0) + (f.ma20 > f.ma50 ? 10 : 0);
        return {
          score: Math.round(s), reasons: ['KL ngày tăng gấp ' + n1(Math.min(f.upDown, 9)) + ' lần ngày giảm (20 phiên)', 'OBV lập đỉnh 20 phiên',
            'Giá 10 phiên ' + (f.ret10 >= 0 ? '+' : '−') + pc(Math.abs(f.ret10)), 'KL 10 phiên bằng ' + Math.round(act * 100) + '% TB 50 phiên'],
        };
      },
    },
  ];

  // Mã qua bộ lọc chung (thanh khoản, không sàn) ở nến i → features, còn không null.
  function eligible(bars, i, exchange) {
    const f = features(bars, i, exchange);
    if (!f || f.avgValue < P.minAvgValue || f.nearFloor) return null;
    return f;
  }

  // Kết quả các tiêu chí của nến i: [{ id, score, reasons }].
  function evaluate(bars, i, exchange) {
    const f = eligible(bars, i, exchange);
    if (!f) return [];
    const out = [];
    SETUPS.forEach(function (st) {
      const r = st.test(f);
      if (r) out.push(Object.assign({ id: st.id, score: Math.max(0, Math.min(100, r.score)), reasons: r.reasons }, r.level > 0 ? { level: r.level } : {}));
    });
    return out;
  }

  // Mã HNX nghỉ 24, 25/12/2026 để chuyển sàn: nến cuối 23/12 vẫn là phiên mới nhất của mã, giao dịch lại ngay phiên 28/12.
  function resting(sym, bars, t) {
    const X = VST.exchanges;
    return !!X && X.waiting(sym, t) && X.dayOf(bars[bars.length - 1].time) === X.LAST_DAY;
  }

  // Danh sách cho phiên mai. data: { symbols, bars } (nến đã chốt, xem closedBars); sectorOf(mã), exchangeOf(mã).
  // Chỉ xét mã có nến cuối là phiên mới nhất t. Trả về { t, groups: [{ id, label, desc, total, picks: [{ symbol, sector,
  // price, change, value, score, reasons, also: [id khác] }] }], scanned }.
  function pick(data, sectorOf, exchangeOf, opts) {
    const p = Object.assign({}, P, opts || {});
    let t = 0;
    data.symbols.forEach(function (s) { const b = data.bars[s]; if (b && b.length) t = Math.max(t, b[b.length - 1].time); });
    const lists = {};
    SETUPS.forEach(function (st) { lists[st.id] = []; });
    let scanned = 0;
    data.symbols.forEach(function (s) {
      const bars = data.bars[s];
      if (!bars || !bars.length || (bars[bars.length - 1].time !== t && !resting(s, bars, t))) return;
      scanned++;
      const i = bars.length - 1;
      const res = evaluate(bars, i, exchangeOf(s));
      res.forEach(function (r) {
        lists[r.id].push({
          symbol: s, sector: sectorOf(s) || '', price: bars[i].close, change: bars[i].close / bars[i - 1].close - 1,
          value: barValue(bars[i]), score: r.score, reasons: r.reasons, level: r.level || null,
          also: res.filter(function (x) { return x.id !== r.id; }).map(function (x) { return x.id; }),
        });
      });
    });
    const order = function (a, b) { return b.score - a.score || b.value - a.value || (a.symbol < b.symbol ? -1 : 1); };
    return {
      t: t, scanned: scanned,
      groups: SETUPS.map(function (st) {
        const l = lists[st.id].sort(order);
        return { id: st.id, label: st.label, short: st.short, desc: st.desc, total: l.length, picks: l.slice(0, p.perGroup) };
      }),
    };
  }

  // Kiểm chứng từng tiêu chí trên các phiên đã qua (giống tab Hôm nay): tín hiệu theo giá đóng cửa phiên i, mua giá mở
  // cửa phiên i + 1 (+ trượt giá; mở cửa ở trần thì bỏ), sớm nhất bán ở giá đóng cửa T+2, bán khi lãi ≥ takeProfit,
  // lỗ ≥ stopLoss hoặc đã giữ maxHold phiên; sàn trắng thì chờ. Sau phí, thuế. index: nến VN-Index → so với VN-Index.
  // opts: { from, costs, slippage, index }. Trả về { [id]: { trades, open, winRate, avgRet, avgAlpha } }.
  function replay(data, exchangeOf, opts) {
    const p = Object.assign({}, P, opts || {});
    const costs = Object.assign({}, bt.DEFAULT_COSTS, p.costs || {});
    const slip = p.slippage == null ? 0.001 : p.slippage;
    const settle = costs.settleDays == null ? 2 : costs.settleDays;
    const idx = p.index && p.index.length ? p.index : null;
    const idxMap = new Map();
    if (idx) idx.forEach(function (b, k) { idxMap.set(vnDay(b.time), k); });
    const acc = {};
    SETUPS.forEach(function (st) { acc[st.id] = []; });
    data.symbols.forEach(function (s) {
      const bars = data.bars[s] || [];
      const ex = exchangeOf(s);
      const busy = {};
      for (let i = Math.max(p.from || 0, P.need - 1); i < bars.length - 1; i++) {
        const res = evaluate(bars, i, ex);
        if (!res.length) continue;
        const k = i + 1;
        if (bars[k].open >= bars[i].close * (1 + limitAt(p, ex, bars[k].time)) * 0.995) continue;
        const entry = bars[k].open * (1 + slip), paid = entry * (1 + costs.buyFee);
        let exit = -1;
        for (let j = k + settle; j < bars.length; j++) {
          const b = bars[j], pc0 = bars[j - 1].close;
          const locked = b.close <= pc0 * (1 - limitAt(p, ex, b.time)) * 1.005 && b.high - b.low <= b.close * 1e-6;
          const r = b.close / entry - 1;
          if ((r >= p.takeProfit || r <= -p.stopLoss || j - k >= p.maxHold) && !locked) { exit = j; break; }
        }
        const j = exit >= 0 ? exit : bars.length - 1;
        const ret = bars[j].close * (1 - slip) * (1 - costs.sellFee - costs.sellTax) / paid - 1;
        let alpha = null;
        if (idx) {
          const a = idxMap.get(vnDay(bars[k].time)), b2 = idxMap.get(vnDay(bars[j].time));
          if (a != null && b2 != null && idx[a].open > 0) alpha = ret - (idx[b2].close / idx[a].open - 1);
        }
        res.forEach(function (r) {
          if (i <= (busy[r.id] == null ? -1 : busy[r.id])) return;
          busy[r.id] = j;
          acc[r.id].push({ ret: ret, alpha: alpha, open: exit < 0 });
        });
      }
    });
    const out = {};
    Object.keys(acc).forEach(function (id) {
      const closed = acc[id].filter(function (x) { return !x.open; });
      const al = closed.filter(function (x) { return x.alpha != null; });
      out[id] = {
        trades: closed.length, open: acc[id].length - closed.length,
        winRate: closed.length ? closed.filter(function (x) { return x.ret > 0; }).length / closed.length : null,
        avgRet: closed.length ? closed.reduce(function (a, x) { return a + x.ret; }, 0) / closed.length : null,
        avgAlpha: al.length ? al.reduce(function (a, x) { return a + x.alpha; }, 0) / al.length : null,
      };
    });
    return out;
  }

  // Lưu danh sách mã của từng phiên (theo ngày VN của nến chốt t), giữ keep phiên gần nhất, mỗi phiên tối đa 40 mã.
  // groups (không bắt buộc): { mã: [id tiêu chí] } để sau này tính thành tích theo từng tiêu chí (record(..., gid)).
  function rememberPicks(hist, t, syms, keep, groups) {
    const ok = (x) => x && isFinite(x.t) && Array.isArray(x.syms);
    const list = (Array.isArray(hist) ? hist.filter(ok) : []).filter((x) => vnDay(x.t) !== vnDay(t));
    if (t && Array.isArray(syms) && syms.length) {
      const e = { t: t, syms: syms.filter((x) => typeof x === 'string').slice(0, 40) };
      if (groups && typeof groups === 'object') { e.g = {}; e.syms.forEach((x) => { if (Array.isArray(groups[x]) && groups[x].length) e.g[x] = groups[x].slice(0, 6); }); }
      list.push(e);
    }
    list.sort((a, b) => a.t - b.t);
    return list.slice(-(keep || 20));
  }
  // Mã sym có mặt bao nhiêu danh sách liền nhau ngay trước phiên t (theo các phiên đã lưu, tức những phiên có mở trang). Hàm thuần.
  function streak(hist, t, sym) {
    const prev = (Array.isArray(hist) ? hist : []).filter((x) => x && Array.isArray(x.syms) && vnDay(x.t) < vnDay(t)).sort((a, b) => b.t - a.t);
    let n = 0;
    for (; n < prev.length && prev[n].syms.indexOf(sym) >= 0; n++);
    return n;
  }
  // Danh sách của phiên gần nhất trước phiên t: mỗi mã đi được bao nhiêu % từ giá đóng cửa phiên đó tới nến cuối trong bars.
  // → { t, rows: [{ symbol, chg }] (cao xuống thấp), avg, up, n } hoặc null khi chưa có danh sách cũ / chưa có phiên mới.
  function followUp(hist, bars, t) {
    const prev = (Array.isArray(hist) ? hist : []).filter((x) => x && vnDay(x.t) < vnDay(t)).sort((a, b) => b.t - a.t)[0];
    if (!prev) return null;
    const rows = [];
    prev.syms.forEach(function (sym) {
      const b = bars && bars[sym];
      if (!b || !b.length) return;
      let i0 = -1;
      for (let i = b.length - 1; i >= 0; i--) { const d = vnDay(b[i].time); if (d === vnDay(prev.t)) { i0 = i; break; } if (d < vnDay(prev.t)) break; }
      const last = b[b.length - 1];
      if (i0 < 0 || !(b[i0].close > 0) || last.time <= b[i0].time) return;
      rows.push({ symbol: sym, chg: last.close / b[i0].close - 1 });
    });
    if (!rows.length) return null;
    rows.sort((a, b) => b.chg - a.chg);
    return { t: prev.t, rows: rows, n: rows.length, up: rows.filter((r) => r.chg > 0).length, avg: rows.reduce((a, r) => a + r.chg, 0) / rows.length };
  }

  // Thành tích các danh sách đã lưu trước phiên t: mỗi mã đi bao nhiêu % ở phiên kế tiếp (đóng cửa phiên có danh sách → đóng cửa phiên sau).
  // → { lists (số danh sách đủ dữ liệu), n (lượt mã), avg (trung bình các lượt), up (tỷ lệ lượt tăng) } hoặc null. Hàm thuần.
  // gid: chỉ tính các mã thuộc tiêu chí đó (danh sách lưu từ khi có h.g; danh sách cũ không có h.g bị bỏ qua).
  function record(hist, bars, t, gid) {
    let lists = 0, n = 0, sum = 0, up = 0;
    (Array.isArray(hist) ? hist : []).filter((x) => x && Array.isArray(x.syms) && vnDay(x.t) < vnDay(t) && (!gid || (x.g && typeof x.g === 'object'))).forEach(function (h) {
      const D = vnDay(h.t);
      let got = 0;
      h.syms.forEach(function (sym) {
        if (gid && !(Array.isArray(h.g[sym]) && h.g[sym].indexOf(gid) >= 0)) return;
        const b = bars && bars[sym];
        if (!b || b.length < 2) return;
        for (let i = b.length - 2; i >= 0; i--) {
          const d = vnDay(b[i].time);
          if (d < D) break;
          if (d === D) { if (b[i].close > 0 && b[i + 1].close > 0) { const r = b[i + 1].close / b[i].close - 1; sum += r; n++; got++; if (r > 0) up++; } break; }
        }
      });
      if (got) lists++;
    });
    return n ? { lists: lists, n: n, avg: sum / n, up: up / n } : null;
  }

  VST.tomorrow = {
    rememberPicks: rememberPicks, streak: streak, record: record,
    followUp: followUp,
    P: P,
    SETUPS: SETUPS,
    closedBars: closedBars,
    nextSession: nextSession,
    features: features,
    evaluate: evaluate,
    pick: pick,
    replay: replay,
  };
})(typeof window !== 'undefined' ? window : globalThis);
