// Quant cho tài sản thế giới (Forex, vàng, coin, chứng khoán Mỹ) — hàm thuần, không DOM, không mạng; chạy được trong Node.
// Dùng lại công cụ backtest chung (VST.backtest.run / metrics / rank) với quy tắc giao dịch riêng:
//   - không T+2 (khớp phiên sau khi có tín hiệu), không biên độ trần/sàn, không thuế bán, không lô 100;
//   - bán khống được (forex, vàng, coin đều có cả 2 chiều qua CFD / hợp đồng vĩnh cửu), đòn bẩy tùy chọn;
//   - phí = chênh lệch mua bán / phí sàn mỗi chiều (% giá trị); số lượng lẻ (lô tự chọn theo giá để làm tròn nhỏ).
// Không mô phỏng phí qua đêm (swap / funding) và cháy tài khoản khi dùng đòn bẩy: trang ghi rõ giới hạn này.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});

  // Phí mặc định mỗi chiều (tỷ lệ) và số phiên mỗi năm (năm hóa Sharpe) theo loại tài sản.
  const KINDS = {
    forex: { fee: 0.0001, ppy: 260, label: 'Forex' },  // ~1 pip EUR/USD
    gold: { fee: 0.0002, ppy: 260, label: 'Vàng' },
    coin: { fee: 0.001, ppy: 365, label: 'Crypto' },     // phí taker Binance spot 0,1%
    usstock: { fee: 0.0005, ppy: 252, label: 'Thị Trường Mỹ' }, // không hoa hồng, ~0,05% chênh lệch giá + phí SEC/FINRA
  };
  const LEVERAGES = [1, 2, 3, 5, 10];
  const PERIODS = [
    { id: '1y', days: 365, label: '1 năm' },
    { id: '2y', days: 730, label: '2 năm' },
    { id: '3y', days: 1095, label: '3 năm' },
    { id: '5y', days: 1825, label: '5 năm' },
  ];
  // Chiến lược dùng khối lượng nằm ngoài nhóm D (giá và khối lượng).
  const VOLUME_EXTRA = ['trendTemplate'];

  function bt() { return VST.backtest; }

  function kindOf(symbol, isCoin) {
    if (isCoin) return 'coin';
    return /^XAU|^XAG/.test(symbol || '') ? 'gold' : 'forex';
  }

  // Lô = 10^k sao cho giá trị 1 lô ≈ vốn / 10.000 → làm tròn số lượng không đáng kể và vòng lặp mua nhanh.
  function lotFor(price, capital) {
    if (!(price > 0) || !(capital > 0)) return 1;
    return Math.pow(10, Math.floor(Math.log10(capital / price / 1e4)));
  }

  // Phí / quy tắc cho VST.backtest.run. o: { fee (tỷ lệ mỗi chiều), leverage, price, capital }.
  function costs(kind, o) {
    o = o || {};
    const k = KINDS[kind] || KINDS.forex;
    const fee = o.fee != null && isFinite(o.fee) && o.fee >= 0 ? Math.min(o.fee, 0.05) : k.fee;
    const lev = LEVERAGES.indexOf(+o.leverage) >= 0 ? +o.leverage : 1;
    return {
      buyFee: fee, sellFee: fee, sellTax: 0, settleDays: 0, shortable: true,
      unit: 1, margin: 1 / lev, feePerUnit: 0, lotSize: lotFor(o.price, o.capital),
    };
  }

  // Chiến lược dùng được: bỏ chiến lược phái sinh, trong ngày, cần VN-Index / VN30; không có khối lượng thì bỏ chiến lược dùng KL.
  function strategies(hasVolume) {
    const S = bt().STRATEGIES;
    return Object.keys(S).filter(function (id) {
      const s = S[id];
      if (s.derivativeOnly || s.intraday || s.needsIndex || s.needsVn30) return false;
      if (!hasVolume && (s.group === 'D' || VOLUME_EXTRA.indexOf(id) >= 0)) return false;
      return true;
    });
  }

  // HTML <option> theo nhóm, chỉ các chiến lược trong ids.
  function selectOptions(ids, esc) {
    const B = bt();
    return B.GROUPS.map(function (g) {
      const list = ids.filter(function (id) { return B.STRATEGIES[id].group === g.id; });
      if (!list.length) return '';
      return '<optgroup label="' + esc(g.name) + '">' + list.map(function (id) {
        return '<option value="' + id + '">' + B.STRATEGIES[id].no + '. ' + esc(B.STRATEGIES[id].name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }

  // Phiên đầu tiên trong khoảng `days` ngày gần nhất (tính từ nến cuối), chừa đủ nến làm nóng chỉ báo nếu được.
  function startIndex(bars, days) {
    if (!bars || !bars.length) return 0;
    const from = bars[bars.length - 1].time - days * 86400;
    for (let i = 0; i < bars.length; i++) if (bars[i].time >= from) return Math.max(1, i);
    return bars.length - 1;
  }

  // Tham số đã kẹp trong [min, max] (ô chọn giữ giá trị hợp lệ), thiếu thì lấy mặc định.
  function cleanParams(id, p) {
    const st = bt().STRATEGIES[id];
    const out = {};
    if (!st) return out;
    st.params.forEach(function (d) {
      const v = p && p[d.key];
      if (d.options) {
        out[d.key] = d.options.some(function (o) { return o[0] === v; }) ? v : d.def;
      } else {
        const n = +v;
        out[d.key] = v === '' || v == null || !isFinite(n) ? d.def
          : Math.min(d.max != null ? d.max : Infinity, Math.max(d.min != null ? d.min : -Infinity, n));
      }
    });
    return out;
  }

  // Chạy một chiến lược trên một tài sản. o: { strategy, params, direction, capital, kind, fee, leverage, days, stopLoss, takeProfit }.
  // Trả { metrics, hold, trades, open, pending, start, first, last, equity } hoặc ném BacktestError.
  function runOne(bars, o) {
    const B = bt();
    if (!bars || bars.length < 30) throw new B.BacktestError('Chưa đủ dữ liệu giá (cần ít nhất 30 phiên).');
    const start = startIndex(bars, o.days || 365);
    const kind = o.kind || 'forex';
    const capital = +o.capital > 0 ? +o.capital : 10000;
    const c = costs(kind, { fee: o.fee, leverage: o.leverage, price: bars[start].close, capital: capital });
    const r = B.run(bars, {
      strategy: o.strategy, params: o.params, direction: o.direction || 'long', capital: capital, costs: c,
      startIndex: start, stopLoss: o.stopLoss, takeProfit: o.takeProfit,
    });
    const m = B.metrics(r.equity, r.trades, { periodsPerYear: (KINDS[kind] || KINDS.forex).ppy });
    const last = bars[bars.length - 1];
    const base = bars[start].close;
    const open = r.trades.filter(function (t) { return t.open; })[0] || null;
    return {
      metrics: m, hold: base > 0 ? last.close / base - 1 : null, trades: r.trades, open: open, pending: r.pending,
      start: start, first: bars[start].time, last: last.time, price: last.close, equity: r.equity, direction: r.direction,
    };
  }

  // Trạng thái hiện tại để hiển thị: { tone: 'buy'|'sell'|'long'|'short'|'flat', label, since (giây) }.
  function stateOf(res) {
    const p = res && res.pending;
    if (p && !p.waiting) {
      if (p.open === 'long') return { tone: 'buy', label: p.close ? 'Đảo sang mua' : 'Mua phiên tới' };
      if (p.open === 'short') return { tone: 'sell', label: p.close ? 'Đảo sang bán' : 'Bán khống phiên tới' };
      if (p.close === 'long') return { tone: 'sell', label: 'Đóng mua phiên tới' };
      if (p.close === 'short') return { tone: 'buy', label: 'Đóng bán phiên tới' };
    }
    const o = res && res.open;
    if (o) return { tone: o.side === 'short' ? 'short' : 'long', label: o.side === 'short' ? 'Đang bán khống' : 'Đang nắm mua', since: o.entryTime, pnl: o.pnlPct };
    return { tone: 'flat', label: 'Đứng ngoài' };
  }

  // Chạy một chiến lược trên nhiều tài sản. items: [{ symbol, label, bars, kind, error }]. Không ném lỗi: dòng lỗi có `error`.
  function runMany(items, o) {
    return (items || []).map(function (it) {
      const row = { symbol: it.symbol, label: it.label || it.symbol, kind: it.kind || o.kind, error: it.error || '' };
      if (row.error) return row;
      try {
        row.res = runOne(it.bars, Object.assign({}, o, { kind: row.kind }));
        row.state = stateOf(row.res);
      } catch (e) {
        row.error = e && e.name === 'BacktestError' ? e.message : 'Lỗi khi chạy chiến lược.';
      }
      return row;
    });
  }

  const SORTS = {
    ret: function (r) { return r.res && r.res.metrics.totalReturn; },
    edge: function (r) { return r.res && r.res.metrics.totalReturn != null && r.res.hold != null ? r.res.metrics.totalReturn - r.res.hold : null; },
    dd: function (r) { return r.res && r.res.metrics.maxDrawdown != null ? -r.res.metrics.maxDrawdown : null; },
    sharpe: function (r) { return r.res && r.res.metrics.sharpe; },
    win: function (r) { return r.res && r.res.metrics.winRate; },
    trades: function (r) { return r.res && r.res.metrics.trades; },
    label: null,
  };

  // Sắp xếp (dòng lỗi / thiếu số xếp cuối). key ∈ SORTS, dir 1 tăng | −1 giảm (mặc định giảm).
  function sortRows(rows, key, dir) {
    const d = dir === 1 ? 1 : -1;
    const out = rows.slice();
    if (key === 'label') return out.sort(function (a, b) { return d * String(a.label).localeCompare(String(b.label)); });
    const f = SORTS[key] || SORTS.ret;
    return out.sort(function (a, b) {
      const x = f(a), y = f(b);
      const nx = x == null || isNaN(x), ny = y == null || isNaN(y);
      if (nx && ny) return String(a.label).localeCompare(String(b.label));
      if (nx) return 1;
      if (ny) return -1;
      return d * (x - y);
    });
  }

  // Tóm tắt: số tài sản chạy được, có lãi, thắng mua và giữ, lợi nhuận trung bình, đang có tín hiệu mua / bán phiên tới.
  function summary(rows) {
    const ok = (rows || []).filter(function (r) { return r.res; });
    const out = { total: (rows || []).length, ok: ok.length, profit: 0, beat: 0, avg: null, buy: 0, sell: 0, long: 0, short: 0 };
    let sum = 0, n = 0;
    ok.forEach(function (r) {
      const m = r.res.metrics;
      if (m.totalReturn > 0) out.profit++;
      if (m.totalReturn != null && r.res.hold != null && m.totalReturn > r.res.hold) out.beat++;
      if (m.totalReturn != null) { sum += m.totalReturn; n++; }
      if (r.state) out[r.state.tone] = (out[r.state.tone] || 0) + 1;
    });
    if (n) out.avg = sum / n;
    return out;
  }

  // Xếp hạng mọi chiến lược dùng được trên một tài sản (cùng thiết lập). o như runOne + by (khóa RANK_KEYS).
  function rankAll(bars, o) {
    const B = bt();
    if (!bars || bars.length < 30) throw new B.BacktestError('Chưa đủ dữ liệu giá (cần ít nhất 30 phiên).');
    const start = startIndex(bars, o.days || 365);
    const kind = o.kind || 'forex';
    const capital = +o.capital > 0 ? +o.capital : 10000;
    return B.rank(bars, {
      ids: strategies(o.hasVolume !== false), capital: capital, direction: o.direction || 'long', startIndex: start,
      costs: costs(kind, { fee: o.fee, leverage: o.leverage, price: bars[start].close, capital: capital }),
      stopLoss: o.stopLoss, takeProfit: o.takeProfit, by: o.by, periodsPerYear: (KINDS[kind] || KINDS.forex).ppy,
    });
  }

  // Thiết lập đọc lại từ localStorage → giá trị hợp lệ.
  function normalize(cfg, kind) {
    cfg = cfg && typeof cfg === 'object' ? cfg : {};
    const ids = strategies(true);
    const strategy = ids.indexOf(cfg.strategy) >= 0 ? cfg.strategy : 'maCross';
    const k = KINDS[kind] || KINDS.forex;
    const num = function (v, lo, hi, def) { const n = +v; return v === '' || v == null || !isFinite(n) ? def : Math.min(hi, Math.max(lo, n)); };
    return {
      strategy: strategy,
      params: cleanParams(strategy, cfg.params),
      direction: bt().DIRECTIONS.indexOf(cfg.direction) >= 0 ? cfg.direction : 'long',
      period: PERIODS.some(function (p) { return p.id === cfg.period; }) ? cfg.period : '2y',
      feePct: num(cfg.feePct, 0, 5, k.fee * 100),
      leverage: LEVERAGES.indexOf(+cfg.leverage) >= 0 ? +cfg.leverage : 1,
      stopPct: num(cfg.stopPct, 0, 90, 0),
      takePct: num(cfg.takePct, 0, 1000, 0),
      symbols: Array.isArray(cfg.symbols) ? cfg.symbols.filter(function (s) { return typeof s === 'string' && /^[A-Z0-9]{2,20}$/.test(s); }).slice(0, 20) : null,
    };
  }

  // Thiết lập → tham số runOne / runMany.
  function toRunOpts(cfg) {
    const p = PERIODS.filter(function (x) { return x.id === cfg.period; })[0] || PERIODS[1];
    return {
      strategy: cfg.strategy, params: cfg.params, direction: cfg.direction, capital: 10000, days: p.days,
      fee: cfg.feePct / 100, leverage: cfg.leverage, stopLoss: cfg.stopPct / 100, takeProfit: cfg.takePct / 100,
    };
  }

  VST.assetQuant = {
    KINDS: KINDS, LEVERAGES: LEVERAGES, PERIODS: PERIODS, SORTS: Object.keys(SORTS),
    kindOf: kindOf, lotFor: lotFor, costs: costs, strategies: strategies, selectOptions: selectOptions,
    startIndex: startIndex, cleanParams: cleanParams, runOne: runOne, stateOf: stateOf, runMany: runMany,
    sortRows: sortRows, summary: summary, rankAll: rankAll, normalize: normalize, toRunOpts: toRunOpts,
  };
})();
