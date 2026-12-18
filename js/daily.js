// Trang "Chiến lược hôm nay" (daily.html) — hàm thuần (VST.daily), không đụng DOM hay mạng.
// 1) Xếp hạng chiến lược: chạy mọi chiến lược (52 chiến lược của Backtest trừ phái sinh, thư viện chiến lược nổi tiếng
//    của Quant, chiến lược người dùng đã lưu ở Quant) thành danh mục trên cùng rổ mã thanh khoản trong 1 năm gần nhất,
//    đo lợi nhuận 1 tuần (5 phiên), 1 tháng (21 phiên), 1 năm, tỷ lệ thắng, sụt giảm tối đa; điểm tổng hợp ưu tiên
//    chiến lược tốt đều ở cả ba khung (khung dài nặng hơn vì 1 tuần nhiễu).
// 2) Lọc mã: các chiến lược đứng đầu (loại có tín hiệu theo từng phiên) quét rổ mã với nến ngày mới nhất, kể cả phiên
//    đang diễn ra (khối lượng phiên đang chạy quy ra ước tính cả phiên), lấy 5–10 mã có tín hiệu mua mới nhất.
(function (root) {
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest;
  const Q = VST.quant;
  const DAY = 86400;
  const VN_OFFSET = 7 * 3600;

  // Khung đo hiệu suất (số phiên); 'y' = cả giai đoạn 1 năm.
  const WINDOWS = [
    { key: 'w', label: '1 tuần', sessions: 5, weight: 1 },
    { key: 'm', label: '1 tháng', sessions: 21, weight: 2 },
    { key: 'y', label: '1 năm', sessions: null, weight: 3 },
  ];

  // Thiết lập danh mục chung khi xếp hạng (như mặc định trang Quant).
  const PORTFOLIO = { capital: 1e9, maxPositions: 10, positionPct: 0.1, minValue: 5e9, rankBy: 'momentum', topN: 10 };

  // ---------- Danh sách chiến lược ----------
  // Trả về [{ id, name, source: 'backtest' | 'library' | 'saved', kind: 'signal' | 'factor', group, def?, weights?,
  //   stopLoss?, takeProfit?, desc }]. saved: [{ id, name, config }] (bảng quant_strategies).
  function strategies(saved) {
    const out = [];
    Object.keys(bt.STRATEGIES).forEach(function (key) {
      const st = bt.STRATEGIES[key];
      if (st.derivativeOnly || st.intraday) return;
      out.push({
        id: 'bt:' + key, name: st.no + '. ' + st.name, source: 'backtest', kind: 'signal', group: st.group,
        def: { mode: 'preset', strategy: key, params: bt.defaultParams(key) }, desc: st.desc || '',
      });
    });
    Q.LIBRARY.forEach(function (lib) {
      if (lib.kind === 'rules') {
        out.push({
          id: 'lib:' + lib.id, name: lib.name, source: 'library', kind: 'signal', def: { mode: 'rules', rules: lib.rules },
          stopLoss: (lib.stopLoss || 0) / 100, takeProfit: (lib.takeProfit || 0) / 100, desc: lib.rule,
        });
        return;
      }
      // Chỉ chiến lược nhân tố có toàn bộ trọng số là nhân tố có lịch sử giá mới backtest đúng được.
      const keys = Object.keys(lib.weights || {}).filter(function (k) { return lib.weights[k] > 0; });
      if (!keys.length || keys.some(function (k) { return Q.HISTORY_FACTORS.indexOf(k) < 0; })) return;
      out.push({ id: 'lib:' + lib.id, name: lib.name, source: 'library', kind: 'factor', weights: lib.weights,
        topN: lib.topN || PORTFOLIO.topN, desc: lib.rule });
    });
    (saved || []).forEach(function (s) {
      let c;
      try { c = Q.normalizeConfig(Object.assign({}, s.config, { universe: 'vn30', capital: PORTFOLIO.capital })); } catch (e) { return; }
      if (c.mode === 'preset') {
        const st = bt.STRATEGIES[c.strategy];
        if (!st || st.derivativeOnly || st.intraday) return;
      }
      out.push({
        id: 'saved:' + s.id, name: String(s.name || 'Chiến lược đã lưu').slice(0, 80), source: 'saved', kind: 'signal',
        def: c.mode === 'rules' ? { mode: 'rules', rules: c.rules } : { mode: 'preset', strategy: c.strategy, params: c.params },
        stopLoss: (c.stopLoss || 0) / 100, takeProfit: (c.takeProfit || 0) / 100, desc: Q.describe(c),
      });
    });
    return out;
  }

  // ---------- Thời gian phiên ----------

  function vnDay(t) { return Math.floor((t + VN_OFFSET) / DAY); }
  function vnMinutes(t) { return Math.floor(((t + VN_OFFSET) % DAY) / 60); }

  // Phiên của ngày `now` đã chốt chưa (sau 15:00 giờ VN).
  function sessionDone(now) { return vnMinutes(now) >= 15 * 60; }

  // Bỏ nến của phiên đang diễn ra (cùng ngày với `now`, trước 15:00 giờ VN): xếp hạng chỉ dùng phiên đã chốt.
  function completedBars(bars, now) {
    if (!bars || !bars.length) return bars;
    const last = bars[bars.length - 1];
    if (vnDay(last.time) === vnDay(now) && !sessionDone(now)) return bars.slice(0, -1);
    return bars;
  }

  // Phần phiên đã qua (0–1) tính theo thời gian khớp lệnh: 9:00–11:30 và 13:00–14:45 giờ VN (255 phút).
  function sessionFraction(now) {
    const m = vnMinutes(now);
    let done;
    if (m < 9 * 60) done = 0;
    else if (m < 11 * 60 + 30) done = m - 9 * 60;
    else if (m < 13 * 60) done = 150;
    else if (m < 14 * 60 + 45) done = 150 + m - 13 * 60;
    else done = 255;
    return done / 255;
  }

  // Nến có phiên đang diễn ra: thay KL phiên hôm nay bằng KL ước tính cả phiên (KL đến giờ / phần phiên đã qua,
  // phần phiên tối thiểu `minFrac` để đầu phiên không phóng đại quá). Trả về { bars, live, frac }.
  function projectToday(bars, now, minFrac) {
    if (!bars || !bars.length) return { bars: bars, live: false, frac: 1 };
    const last = bars[bars.length - 1];
    if (vnDay(last.time) !== vnDay(now) || sessionDone(now)) return { bars: bars, live: false, frac: 1 };
    const frac = sessionFraction(now);
    if (frac >= 1) return { bars: bars, live: true, frac: 1 };
    const f = Math.max(frac, minFrac == null ? 0.2 : minFrac);
    const out = bars.slice();
    out[out.length - 1] = Object.assign({}, last, { volume: last.volume / f });
    return { bars: out, live: true, frac: frac };
  }

  // ---------- Rổ mã ----------

  // Giá trị giao dịch TB 20 phiên (đồng) ở nến cuối.
  function avgValue20(bars) { return bars && bars.length ? Q.avgValue(bars, bars.length - 1, 20) : 0; }

  // Mã đang giao dịch (nến cuối trong 5 ngày so với mã mới nhất) và đủ thanh khoản, xếp theo GTGD giảm dần.
  function liquidSymbols(barsBySym, minValue, minBars) {
    let lastT = 0;
    Object.keys(barsBySym).forEach(function (s) {
      const b = barsBySym[s];
      if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time);
    });
    const rows = [];
    Object.keys(barsBySym).forEach(function (s) {
      const b = barsBySym[s];
      if (!b || b.length < (minBars || 60) || lastT - b[b.length - 1].time > 5 * DAY) return;
      const v = avgValue20(b);
      if (v >= minValue) rows.push({ s: s, v: v });
    });
    rows.sort(function (a, b) { return b.v - a.v || (a.s < b.s ? -1 : 1); });
    return rows.map(function (r) { return r.s; });
  }

  // ---------- Hiệu suất một chiến lược ----------

  // Lợi nhuận trên các khung của một đường vốn (theo số phiên tính từ cuối).
  function windowReturns(equity) {
    const out = {};
    const n = equity ? equity.length : 0;
    WINDOWS.forEach(function (w) {
      if (n < 2) { out[w.key] = null; return; }
      const from = w.sessions == null ? 0 : Math.max(0, n - 1 - w.sessions);
      const a = equity[from].value, b = equity[n - 1].value;
      out[w.key] = a > 0 ? b / a - 1 : null;
    });
    return out;
  }

  // Chạy một chiến lược trên dữ liệu chung. data: { symbols, bars, index }. opts: { start, costs }.
  // Trả về { id, ret: { w, m, y }, winRate, maxDrawdown, trades, open, exposure, error }.
  function evaluate(strat, data, opts) {
    const row = { id: strat.id, ret: { w: null, m: null, y: null }, winRate: null, maxDrawdown: null, trades: 0, open: 0, error: '' };
    try {
      const res = strat.kind === 'factor'
        ? Q.rotation(data, { capital: PORTFOLIO.capital, costs: opts.costs, start: opts.start, topN: strat.topN || PORTFOLIO.topN,
          weights: strat.weights, minValue: PORTFOLIO.minValue })
        : Q.portfolio(data, { def: strat.def, capital: PORTFOLIO.capital, costs: opts.costs, start: opts.start,
          maxPositions: PORTFOLIO.maxPositions, positionPct: PORTFOLIO.positionPct, stopLoss: strat.stopLoss || 0,
          takeProfit: strat.takeProfit || 0, minValue: PORTFOLIO.minValue, rankBy: PORTFOLIO.rankBy });
      const m = bt.metrics(res.equity, res.trades);
      row.ret = windowReturns(res.equity);
      row.winRate = m.winRate;
      row.maxDrawdown = m.maxDrawdown;
      row.trades = m.trades;
      row.open = res.trades.filter(function (t) { return t.open; }).length;
      row.sharpe = m.sharpe;
    } catch (e) {
      row.error = e && e.message ? e.message : 'Không chạy được.';
    }
    return row;
  }

  // ---------- Xếp hạng ----------

  // Thứ hạng phần trăm (0–1, cao = tốt) của từng giá trị trong mảng; null → 0.
  function percentiles(values) {
    const idx = values.map(function (v, i) { return { v: v == null || !isFinite(v) ? -Infinity : v, i: i }; });
    idx.sort(function (a, b) { return a.v - b.v; });
    const out = new Array(values.length).fill(0);
    const n = values.length;
    let k = 0;
    while (k < n) {
      let j = k;
      while (j + 1 < n && idx[j + 1].v === idx[k].v) j++;
      const p = n > 1 ? ((k + j) / 2) / (n - 1) : 1;
      for (let x = k; x <= j; x++) out[idx[x].i] = idx[x].v === -Infinity ? 0 : p;
      k = j + 1;
    }
    return out;
  }

  // Điểm tổng hợp 0–100 = trung bình có trọng số thứ hạng phần trăm ở 3 khung (tuần 1, tháng 2, năm 3).
  // Chiến lược lỗi hoặc không có giao dịch nào (kể cả đang giữ) xếp cuối. `steady` = cả 3 khung đều dương.
  function rank(rows) {
    const ok = rows.filter(function (r) { return !r.error && (r.trades + r.open) > 0; });
    const bad = rows.filter(function (r) { return ok.indexOf(r) < 0; });
    const wsum = WINDOWS.reduce(function (a, w) { return a + w.weight; }, 0);
    const pct = {};
    WINDOWS.forEach(function (w) { pct[w.key] = percentiles(ok.map(function (r) { return r.ret[w.key]; })); });
    const scored = ok.map(function (r, i) {
      const s = WINDOWS.reduce(function (a, w) { return a + w.weight * pct[w.key][i]; }, 0) / wsum;
      return Object.assign({}, r, {
        score: Math.round(s * 1000) / 10,
        steady: WINDOWS.every(function (w) { return r.ret[w.key] != null && r.ret[w.key] > 0; }),
      });
    });
    scored.sort(function (a, b) { return b.score - a.score || (b.ret.y || 0) - (a.ret.y || 0) || (a.id < b.id ? -1 : 1); });
    return scored.concat(bad.map(function (r) { return Object.assign({}, r, { score: null, steady: false }); }));
  }

  // ---------- Lọc mã hôm nay ----------

  // Số phiên liên tiếp (tính cả phiên cuối) tín hiệu mua đang bật; 0 = phiên cuối không có tín hiệu mua.
  function entryRun(sig, i) {
    let n = 0;
    while (i - n >= 0 && sig.entry[i - n] && !sig.exit[i - n]) n++;
    return n;
  }

  // strats: chiến lược đứng đầu (kind 'signal') theo thứ tự hạng, kèm { score }.
  // data: { symbols, bars (đã gồm phiên đang chạy, KL đã ước tính), index }.
  // opts: { max (10), min (5), freshMax (3 phiên), use (số chiến lược dùng trước, 5) }.
  // Mã được chọn khi phiên cuối có tín hiệu mua mới bật trong `freshMax` phiên. Ưu tiên tín hiệu mới hơn, nhiều chiến lược
  // cùng chọn hơn, điểm chiến lược cao hơn, rồi % tăng giá phiên cuối. Dùng `use` chiến lược đầu, nếu chưa đủ `min` mã thì
  // thêm dần chiến lược kế tiếp. Trả về { picks: [{ symbol, fresh, strategies: [id], score, change, volRatio, price, time }], used }.
  function picks(strats, data, opts) {
    opts = opts || {};
    const max = opts.max || 10, min = opts.min || 5, freshMax = opts.freshMax || 3;
    let use = Math.min(strats.length, opts.use || 5);
    const found = {};   // mã → mục
    let lastT = 0;
    data.symbols.forEach(function (s) { const b = data.bars[s]; if (b && b.length) lastT = Math.max(lastT, b[b.length - 1].time); });
    const scanned = [];
    const scan = function (st) {
      let sf;
      try { sf = Q.signalFn(st.def); } catch (e) { return; }
      scanned.push(st.id);
      data.symbols.forEach(function (s) {
        const b = data.bars[s];
        if (!b || b.length < 2 || b[b.length - 1].time !== lastT) return;
        let sig;
        try { sig = sf.fn(b, { index: data.index }); } catch (e) { return; }
        const i = b.length - 1;
        const run = entryRun(sig, i);
        if (!run || run > freshMax) return;
        const x = found[s] || (found[s] = { symbol: s, fresh: run, strategies: [], score: 0 });
        x.fresh = Math.min(x.fresh, run);
        x.strategies.push(st.id);
        x.score += st.score || 0;
      });
    };
    strats.slice(0, use).forEach(scan);
    while (Object.keys(found).length < min && use < strats.length) scan(strats[use++]);
    const rows = Object.keys(found).map(function (s) {
      const b = data.bars[s], i = b.length - 1;
      const prev = i > 0 ? b[i - 1].close : null;
      const avg = avgVolume(b, i, 20);
      return Object.assign(found[s], {
        price: b[i].close, time: b[i].time,
        change: prev > 0 ? b[i].close / prev - 1 : null,
        volRatio: avg > 0 ? b[i].volume / avg : null,
      });
    });
    rows.sort(function (a, b) {
      return a.fresh - b.fresh || b.strategies.length - a.strategies.length || b.score - a.score ||
        (b.change || 0) - (a.change || 0) || (a.symbol < b.symbol ? -1 : 1);
    });
    return { picks: rows.slice(0, max), used: scanned, total: rows.length };
  }

  // KL trung bình n phiên TRƯỚC phiên i.
  function avgVolume(bars, i, n) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - n); j < i; j++) { s += bars[j].volume; c++; }
    return c ? s / c : 0;
  }

  VST.daily = {
    WINDOWS: WINDOWS,
    PORTFOLIO: PORTFOLIO,
    strategies: strategies,
    vnDay: vnDay,
    sessionDone: sessionDone,
    completedBars: completedBars,
    sessionFraction: sessionFraction,
    projectToday: projectToday,
    liquidSymbols: liquidSymbols,
    windowReturns: windowReturns,
    evaluate: evaluate,
    percentiles: percentiles,
    rank: rank,
    entryRun: entryRun,
    picks: picks,
  };
})(typeof window !== 'undefined' ? window : globalThis);
