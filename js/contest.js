// Giải đấu đầu tư giả lập (tab "Giải đấu" của Danh mục giả lập). Hàm thuần: không đụng DOM, không gọi mạng; chạy được trong Node.
// Mỗi mùa = 1 tháng dương lịch (theo giờ VN với Chứng khoán VN, giờ New York với Chứng khoán Mỹ). Người chơi tham gia mùa
// (bảng paper_contest_entries) với vốn ảo như nhau rồi tự đặt lệnh mua/bán (bảng paper_contest_orders: mã, chiều, số lượng,
// giờ đặt do máy chủ ghi). Lệnh khớp theo giá đóng cửa: đặt trước giờ chốt (VN 14:30, Mỹ 15:50 giờ New York) của một ngày
// giao dịch thì khớp giá đóng cửa (ATC) phiên đó, đặt sau thì khớp giá đóng cửa phiên kế tiếp. Kết quả của mọi người được
// tính lại từ giờ đặt lệnh + nến ngày công khai, nên ai cũng kiểm lại được và không sửa được giá khớp.
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN_OFFSET = 7 * 3600;

  class ContestError extends Error {
    constructor(message) {
      super(message);
      this.name = 'ContestError';
    }
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function isoOf(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(date, n) {
    const a = date.split('-').map(Number);
    return isoOf(new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)));
  }
  function weekday(date) {
    const a = date.split('-').map(Number);
    const wd = new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay();
    return wd !== 0 && wd !== 6;
  }
  // Giây Unix của một mốc (số giây, số ms hoặc chuỗi ISO của Supabase).
  function toSec(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v > 1e11 ? Math.floor(v / 1000) : v;
    const ms = Date.parse(v);
    return isFinite(ms) ? Math.floor(ms / 1000) : null;
  }

  // Giờ VN / New York của mốc t (giây): { date 'YYYY-MM-DD', min (phút trong ngày) }.
  function vnLocal(t) {
    const d = new Date((t + VN_OFFSET) * 1000);
    return { date: isoOf(d), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
  function usLocal(t) {
    if (VST.usMarket && VST.usMarket.nyParts) {
      const p = VST.usMarket.nyParts(t * 1000);
      return { date: p.date, min: p.h * 60 + p.mi };
    }
    const d = new Date((t - 5 * 3600) * 1000); // dự phòng: UTC−5
    return { date: isoOf(d), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }

  function vnTradingDay(date) {
    if (!weekday(date)) return false;
    const mc = VST.marketClock;
    if (!mc || !mc.isTradingDay) return true;
    const a = date.split('-').map(Number);
    return mc.isTradingDay(Date.UTC(a[0], a[1] - 1, a[2], 5)); // 12:00 giờ VN
  }
  function usTradingDay(date) {
    return VST.usMarket && VST.usMarket.isTradingDay ? VST.usMarket.isTradingDay(date) : weekday(date);
  }

  // Luật từng thị trường. unit: số tiền cho 1 đơn vị giá (VN: giá nến tính bằng nghìn đồng).
  const RULES = {
    vn: {
      market: 'vn', name: 'Chứng Khoán Việt Nam', capital: 1e9, currency: 'đ', unit: 1000, lot: 100,
      buyFee: 0.0015, sellFee: 0.0015, sellTax: 0.001, settle: 2,
      cutoff: 14 * 60 + 30, final: 15 * 60, // chốt lệnh 14:30 (vào ATC), giá đóng cửa chắc chắn sau 15:00
      cutoffLabel: '14:30', benchmark: 'VNINDEX', benchmarkLabel: 'VN-Index',
      local: vnLocal, barDate: function (t) { return vnLocal(t).date; }, isTradingDay: vnTradingDay,
    },
    us: {
      market: 'us', name: 'Chứng khoán Mỹ', capital: 1e5, currency: 'USD', unit: 1, lot: 1,
      buyFee: 0.0005, sellFee: 0.0005, sellTax: 0, settle: 0,
      cutoff: 15 * 60 + 50, final: 16 * 60 + 20, // chốt 15:50 giờ New York, giá đóng cửa chắc chắn sau 16:20
      cutoffLabel: '15:50 giờ New York', benchmark: 'SPX', benchmarkLabel: 'S&P 500',
      local: usLocal, barDate: function (t) { return isoOf(new Date(t * 1000)); }, isTradingDay: usTradingDay,
    },
  };
  function rulesOf(market) { return RULES[market === 'us' ? 'us' : 'vn']; }

  // ---------- Mùa giải ----------

  function seasonOf(t, market) { return rulesOf(market).local(toSec(t)).date.slice(0, 7); }
  function validSeason(s) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || '')); }
  function seasonRange(season) {
    const a = season.split('-').map(Number);
    const last = new Date(Date.UTC(a[0], a[1], 0)).getUTCDate();
    return { start: season + '-01', end: season + '-' + pad(last) };
  }
  function seasonLabel(season) { const a = season.split('-'); return 'Mùa ' + Number(a[1]) + '/' + a[0]; }
  function shiftSeason(season, n) {
    const a = season.split('-').map(Number);
    const d = new Date(Date.UTC(a[0], a[1] - 1 + n, 1));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
  }
  // Mùa đã kết thúc: phiên cuối của tháng đã có giá đóng cửa chắc chắn.
  function seasonFinished(season, market, now) {
    const r = rulesOf(market);
    const loc = r.local(toSec(now));
    const end = seasonRange(season).end;
    return loc.date > end || (loc.date === end && loc.min >= r.final);
  }

  // ---------- Lệnh ----------

  function cleanNickname(s) {
    const v = String(s || '').replace(/\s+/g, ' ').trim();
    if (v.length < 2) throw new ContestError('Tên hiển thị cần ít nhất 2 ký tự.');
    if (v.length > 30) throw new ContestError('Tên hiển thị tối đa 30 ký tự.');
    if (/[<>]/.test(v)) throw new ContestError('Tên hiển thị không được chứa ký tự < hoặc >.');
    return v;
  }

  // Kiểm tra lệnh trước khi gửi. opts: { isSymbol(mã) }.
  function cleanOrder(raw, market, opts) {
    const r = rulesOf(market);
    const symbol = String(raw.symbol || '').trim().toUpperCase();
    if (!/^[A-Z0-9.]{1,12}$/.test(symbol)) throw new ContestError('Nhập mã cần giao dịch.');
    if (opts && opts.isSymbol && !opts.isSymbol(symbol)) throw new ContestError('Không tìm thấy mã ' + symbol + '.');
    const side = raw.side === 'sell' ? 'sell' : raw.side === 'buy' ? 'buy' : null;
    if (!side) throw new ContestError('Chọn mua hoặc bán.');
    const qty = Number(raw.qty);
    if (!(qty > 0) || Math.floor(qty) !== qty) throw new ContestError('Số lượng phải là số nguyên dương.');
    if (qty % r.lot) throw new ContestError('Số lượng phải là bội số của ' + r.lot + ' (lô chẵn).');
    if (qty > 1e8) throw new ContestError('Số lượng quá lớn.');
    return { symbol: symbol, side: side, qty: qty };
  }

  // Ngày (theo lịch) lệnh sẽ khớp: ngày giao dịch đầu tiên từ ngày đặt (đặt trước giờ chốt) hoặc từ hôm sau.
  function candidateDate(createdAt, r) {
    const loc = r.local(toSec(createdAt));
    let d = loc.min < r.cutoff ? loc.date : addDays(loc.date, 1);
    for (let k = 0; k < 20 && !r.isTradingDay(d); k++) d = addDays(d, 1);
    return d;
  }

  // Hủy có hiệu lực khi bấm trước giờ chốt của ngày khớp.
  function cancelEffective(canceledAt, fillDate, r) {
    const t = toSec(canceledAt);
    if (t == null) return false;
    const c = r.local(t);
    return c.date < fillDate || (c.date === fillDate && c.min < r.cutoff);
  }

  // Lệnh còn hủy được lúc `now` không (chưa qua giờ chốt của ngày khớp theo lịch).
  function cancelable(order, market, now) {
    if (order.canceled_at) return false;
    const r = rulesOf(market);
    return cancelEffective(toSec(now), candidateDate(order.created_at, r), r);
  }

  function costBuy(price, qty, r) {
    const value = Math.round(price * r.unit * qty * 100) / 100;
    const fee = Math.round(value * r.buyFee * 100) / 100;
    return { value: value, fee: fee, total: value + fee };
  }
  function proceedsSell(price, qty, r) {
    const value = Math.round(price * r.unit * qty * 100) / 100;
    const fee = Math.round(value * r.sellFee * 100) / 100;
    const tax = Math.round(value * r.sellTax * 100) / 100;
    return { value: value, fee: fee, tax: tax, net: value - fee - tax };
  }
  function maxBuy(cash, price, r) {
    if (!(price > 0) || !(cash > 0)) return 0;
    let lots = Math.floor(cash / (price * r.unit * r.lot * (1 + r.buyFee)));
    while (lots > 0 && costBuy(price, lots * r.lot, r).total > cash + 1e-6) lots--;
    return Math.max(0, lots) * r.lot;
  }

  // ---------- Tính lại kết quả một người chơi ----------
  // inp: { market, season, entry: { created_at }, orders: [{ id, symbol, side, qty, created_at, canceled_at }],
  //        bars: { mã: [{ time, open, high, low, close }] | Error }, bench: bars | null, now (giây/ms), prices: { mã: giá realtime } }.
  function replay(inp) {
    const r = rulesOf(inp.market);
    const now = toSec(inp.now != null ? inp.now : Date.now());
    const nowLoc = r.local(now);
    const range = seasonRange(inp.season);
    const prices = inp.prices || {};
    const joined = r.local(toSec(inp.entry.created_at)).date;
    const startDate = joined > range.start ? joined : range.start;
    // Phiên đã có giá đóng cửa chắc chắn (hôm nay chỉ sau giờ final).
    const isFinal = (date) => date < nowLoc.date || (date === nowLoc.date && nowLoc.min >= r.final);

    // Nến theo ngày của từng mã.
    const series = {};
    Object.keys(inp.bars || {}).forEach(function (sym) {
      const b = inp.bars[sym];
      if (!Array.isArray(b)) return;
      series[sym] = b.map((x) => ({ date: r.barDate(x.time), close: x.close, open: x.open, time: x.time }))
        .filter((x) => x.close > 0).sort((a, b2) => (a.date < b2.date ? -1 : a.date > b2.date ? 1 : 0));
    });
    const benchSeries = Array.isArray(inp.bench)
      ? inp.bench.map((x) => ({ date: r.barDate(x.time), close: x.close, open: x.open })).filter((x) => x.close > 0) : [];

    const out = {
      market: r.market, season: inp.season, capital: r.capital, startDate: startDate,
      fills: [], rejected: [], pending: [], canceled: [], errors: [],
    };

    // 1) Xếp lệnh: khớp / chờ / hủy / hết mùa / lỗi dữ liệu.
    const toFill = [];
    const orders = (inp.orders || []).slice().sort((a, b) => toSec(a.created_at) - toSec(b.created_at) || (a.id || 0) - (b.id || 0));
    orders.forEach(function (o) {
      const cand = candidateDate(o.created_at, r);
      const bars = inp.bars ? inp.bars[o.symbol] : null;
      if (bars && !Array.isArray(bars)) {
        out.errors.push({ order: o, reason: (bars && bars.message) || 'Không tải được giá mã ' + o.symbol + '.' });
        return;
      }
      const s = series[o.symbol] || [];
      const bar = s.find((x) => x.date >= cand) || null;
      const fillDate = bar ? bar.date : cand;
      if (o.canceled_at && cancelEffective(o.canceled_at, fillDate, r)) { out.canceled.push({ order: o, date: fillDate }); return; }
      if (fillDate > range.end) { out.rejected.push({ order: o, date: fillDate, reason: 'Hết mùa trước phiên khớp' }); return; }
      if (bar && isFinal(bar.date)) { toFill.push({ order: o, date: bar.date, price: bar.close }); return; }
      const est = prices[o.symbol] > 0 ? prices[o.symbol] : bar ? bar.close : s.length ? s[s.length - 1].close : null;
      out.pending.push({ order: o, date: fillDate, estPrice: est, today: fillDate === nowLoc.date });
    });

    // 2) Trục ngày giao dịch trong mùa (từ ngày tham gia).
    const dateSet = {};
    benchSeries.forEach((x) => { if (x.date >= startDate && x.date <= range.end && isFinal(x.date)) dateSet[x.date] = 1; });
    Object.keys(series).forEach((sym) => series[sym].forEach((x) => {
      if (x.date >= startDate && x.date <= range.end && isFinal(x.date)) dateSet[x.date] = 1;
    }));
    toFill.forEach((f) => { dateSet[f.date] = 1; });
    const dates = Object.keys(dateSet).sort();
    const dIndex = {};
    dates.forEach((d, i) => { dIndex[d] = i; });
    const byDate = {};
    toFill.forEach((f) => { (byDate[f.date] = byDate[f.date] || []).push(f); });

    // Giá đóng cửa của mã tại ngày (hoặc phiên gần nhất trước đó).
    const ptr = {};
    function closeAt(sym, date) {
      const s = series[sym];
      if (!s || !s.length) return null;
      let i = ptr[sym] == null ? -1 : ptr[sym];
      while (i + 1 < s.length && s[i + 1].date <= date) i++;
      ptr[sym] = i;
      return i >= 0 ? s[i].close : null;
    }

    let cash = r.capital, realized = 0, fees = 0, wins = 0, closes = 0;
    let peak = r.capital, maxDD = 0, maxHeld = 0, bestSell = null;
    const pos = {}; // mã → { lots: [{ qty, idx }], qty, cost (tổng giá vốn gồm phí mua) }
    const equity = [];

    dates.forEach(function (date) {
      const idx = dIndex[date];
      const list = (byDate[date] || []).slice().sort(function (a, b) {
        if (a.order.side !== b.order.side) return a.order.side === 'sell' ? -1 : 1; // bán trước để có tiền mua
        return toSec(a.order.created_at) - toSec(b.order.created_at);
      });
      list.forEach(function (f) {
        const o = f.order;
        const qtyWant = Number(o.qty);
        if (o.side === 'sell') {
          const p = pos[o.symbol];
          const sellable = p ? p.lots.reduce((s, l) => s + (idx - l.idx >= r.settle ? l.qty : 0), 0) : 0;
          const qty = Math.min(qtyWant, sellable);
          if (!(qty > 0)) {
            out.rejected.push({ order: o, date: date, reason: p && p.qty ? 'Cổ phiếu chưa về tài khoản (T+' + r.settle + ')' : 'Không có cổ phiếu để bán' });
            return;
          }
          const pr = proceedsSell(f.price, qty, r);
          const avg = p.cost / p.qty;
          const pnl = pr.net - avg * qty;
          let left = qty;
          for (const l of p.lots) {
            if (!left) break;
            if (idx - l.idx < r.settle) continue;
            const take = Math.min(l.qty, left);
            l.qty -= take; left -= take;
          }
          p.lots = p.lots.filter((l) => l.qty > 0);
          p.cost -= avg * qty; p.qty -= qty;
          if (p.qty <= 0) delete pos[o.symbol];
          cash += pr.net; realized += pnl; fees += pr.fee + pr.tax; closes++;
          if (pnl > 0) wins++;
          const pct = avg > 0 ? pnl / (avg * qty) : 0;
          if (!bestSell || pct > bestSell.pct) bestSell = { symbol: o.symbol, pct: pct, pnl: pnl, date: date };
          out.fills.push({ order: o, side: 'sell', symbol: o.symbol, date: date, price: f.price, qty: qty, partial: qty < qtyWant,
            value: pr.value, fee: pr.fee + pr.tax, pnl: pnl, pnlPct: pct });
        } else {
          const qty = Math.min(qtyWant, maxBuy(cash, f.price, r));
          if (!(qty > 0)) { out.rejected.push({ order: o, date: date, reason: 'Không đủ tiền mặt' }); return; }
          const c = costBuy(f.price, qty, r);
          const p = pos[o.symbol] = pos[o.symbol] || { lots: [], qty: 0, cost: 0 };
          p.lots.push({ qty: qty, idx: idx });
          p.qty += qty; p.cost += c.total;
          cash -= c.total; fees += c.fee;
          out.fills.push({ order: o, side: 'buy', symbol: o.symbol, date: date, price: f.price, qty: qty, partial: qty < qtyWant,
            value: c.value, fee: c.fee });
        }
      });
      maxHeld = Math.max(maxHeld, Object.keys(pos).length);
      let mv = 0;
      Object.keys(pos).forEach(function (sym) { mv += pos[sym].qty * (closeAt(sym, date) || 0) * r.unit; });
      const nav = cash + mv;
      equity.push({ date: date, value: nav });
      peak = Math.max(peak, nav);
      maxDD = Math.max(maxDD, peak > 0 ? (peak - nav) / peak : 0);
    });

    // 3) Giá hiện tại (realtime nếu có, mùa đã kết thúc thì giá đóng cửa phiên cuối mùa).
    const finished = seasonFinished(inp.season, inp.market, now);
    const lastIdx = dates.length - 1;
    const positions = Object.keys(pos).map(function (sym) {
      const p = pos[sym];
      const s = series[sym] || [];
      const inSeason = s.filter((x) => x.date <= range.end);
      const last = inSeason.length ? inSeason[inSeason.length - 1].close : null;
      const price = !finished && prices[sym] > 0 ? prices[sym] : last;
      const value = p.qty * (price || 0) * r.unit;
      const sellable = p.lots.reduce((t, l) => t + (lastIdx + 1 - l.idx >= r.settle ? l.qty : 0), 0);
      return {
        symbol: sym, qty: p.qty, sellable: sellable, avgPrice: p.cost / p.qty / r.unit, price: price, value: value,
        cost: p.cost, pnl: value - p.cost, pnlPct: p.cost > 0 ? (value - p.cost) / p.cost : 0,
      };
    }).sort((a, b) => b.value - a.value);
    const marketValue = positions.reduce((t, p) => t + p.value, 0);
    const nav = cash + marketValue;
    if (!finished && equity.length && positions.length) {
      const today = nowLoc.date;
      if (equity[equity.length - 1].date === today) equity[equity.length - 1] = { date: today, value: nav, live: true };
      else if (today <= range.end) equity.push({ date: today, value: nav, live: true });
    }
    peak = Math.max(peak, nav);
    maxDD = Math.max(maxDD, peak > 0 ? (peak - nav) / peak : 0);

    // Chỉ số cùng kỳ: đóng cửa trước ngày tham gia → đóng cửa gần nhất trong mùa.
    let benchPct = null;
    if (benchSeries.length) {
      const before = benchSeries.filter((x) => x.date < startDate);
      const inside = benchSeries.filter((x) => x.date >= startDate && x.date <= range.end);
      const base = before.length ? before[before.length - 1].close : inside.length ? inside[0].open : null;
      const lastB = inside.length ? inside[inside.length - 1].close : null;
      if (base > 0 && lastB > 0) benchPct = lastB / base - 1;
    }

    out.rejected.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return Object.assign(out, {
      cash: cash, marketValue: marketValue, nav: nav, pnl: nav - r.capital, pnlPct: nav / r.capital - 1,
      realized: realized, unrealized: marketValue - positions.reduce((t, p) => t + p.cost, 0), fees: fees,
      positions: positions, equity: equity, closes: closes, wins: wins, winRate: closes ? wins / closes : null,
      maxDrawdown: maxDD, maxHeld: maxHeld, bestSell: bestSell, benchPct: benchPct, finished: finished,
    });
  }

  // Bảng xếp hạng: lợi nhuận % giảm dần, bằng nhau thì ai tham gia trước đứng trên.
  function leaderboard(rows) {
    const list = rows.filter((x) => x.result).slice().sort(function (a, b) {
      const d = b.result.pnlPct - a.result.pnlPct;
      if (Math.abs(d) > 1e-12) return d;
      return toSec(a.entry.created_at) - toSec(b.entry.created_at);
    });
    let rank = 0, prev = null;
    list.forEach(function (x, i) {
      if (prev == null || Math.abs(x.result.pnlPct - prev) > 1e-12) rank = i + 1;
      x.rank = rank;
      prev = x.result.pnlPct;
    });
    return list;
  }

  // Tiền mặt còn dùng được cho lệnh mua mới (trừ lệnh mua đang chờ theo giá ước tính) và số cổ phiếu còn bán được.
  function available(result, market) {
    const r = rulesOf(market);
    let cash = result.cash;
    const held = {};
    result.positions.forEach((p) => { held[p.symbol] = p.qty; });
    result.pending.forEach(function (x) {
      if (x.order.side === 'buy') cash -= costBuy(x.estPrice || 0, Number(x.order.qty), r).total;
      else held[x.order.symbol] = (held[x.order.symbol] || 0) - Number(x.order.qty);
    });
    return { cash: Math.max(0, cash), held: held };
  }

  // ---------- Huy hiệu ----------
  // seasons: [{ season, result, rank, total, finished }] của một người chơi ở một thị trường.
  const BADGES = [
    { id: 'first', icon: '🎯', name: 'Ra quân', desc: 'Có lệnh khớp đầu tiên.' },
    { id: 'active', icon: '⚡', name: 'Năng nổ', desc: 'Có từ 20 lệnh khớp trong một mùa.' },
    { id: 'p5', icon: '📈', name: 'Lãi 5%', desc: 'Lợi nhuận mùa đạt từ 5%.' },
    { id: 'p10', icon: '🚀', name: 'Lãi 10%', desc: 'Lợi nhuận mùa đạt từ 10%.' },
    { id: 'p20', icon: '💎', name: 'Lãi 20%', desc: 'Lợi nhuận mùa đạt từ 20%.' },
    { id: 'beat', icon: '🏁', name: 'Thắng chỉ số', desc: 'Kết thúc mùa với lợi nhuận cao hơn chỉ số chuẩn.' },
    { id: 'sniper', icon: '🎖️', name: 'Chốt lời đẹp', desc: 'Một lần bán lãi từ 10% so với giá vốn.' },
    { id: 'diverse', icon: '🧺', name: 'Đa dạng', desc: 'Nắm giữ cùng lúc từ 5 mã.' },
    { id: 'safe', icon: '🛡️', name: 'Giữ vốn', desc: 'Kết thúc mùa không lỗ với từ 5 lệnh khớp.' },
    { id: 'podium', icon: '🥉', name: 'Lên bục', desc: 'Vào top 3 một mùa đã kết thúc (từ 3 người chơi).' },
    { id: 'champ', icon: '🏆', name: 'Vô địch', desc: 'Hạng 1 một mùa đã kết thúc (từ 2 người chơi).' },
    { id: 'veteran', icon: '🗓️', name: 'Bền bỉ', desc: 'Tham gia từ 3 mùa.' },
  ];

  function badges(seasons) {
    const got = {};
    const mark = (id, season) => { if (!got[id]) got[id] = season; };
    (seasons || []).forEach(function (s) {
      const res = s.result;
      if (!res) return;
      if (res.fills.length) mark('first', s.season);
      if (res.fills.length >= 20) mark('active', s.season);
      if (res.fills.length) {
        if (res.pnlPct >= 0.05) mark('p5', s.season);
        if (res.pnlPct >= 0.10) mark('p10', s.season);
        if (res.pnlPct >= 0.20) mark('p20', s.season);
      }
      if (res.bestSell && res.bestSell.pct >= 0.10) mark('sniper', s.season);
      if (res.maxHeld >= 5) mark('diverse', s.season);
      if (s.finished && res.fills.length) {
        if (res.benchPct != null && res.pnlPct > res.benchPct) mark('beat', s.season);
        if (res.pnlPct >= 0 && res.fills.length >= 5) mark('safe', s.season);
        if (s.total >= 3 && s.rank <= 3) mark('podium', s.season);
        if (s.total >= 2 && s.rank === 1) mark('champ', s.season);
      }
    });
    if ((seasons || []).length >= 3) mark('veteran', seasons[seasons.length - 1].season);
    return BADGES.filter((b) => got[b.id]).map((b) => Object.assign({ season: got[b.id] }, b));
  }

  VST.contest = {
    ContestError: ContestError,
    RULES: RULES,
    BADGES: BADGES,
    rulesOf: rulesOf,
    toSec: toSec,
    addDays: addDays,
    seasonOf: seasonOf,
    validSeason: validSeason,
    seasonRange: seasonRange,
    seasonLabel: seasonLabel,
    shiftSeason: shiftSeason,
    seasonFinished: seasonFinished,
    cleanNickname: cleanNickname,
    cleanOrder: cleanOrder,
    candidateDate: candidateDate,
    cancelEffective: cancelEffective,
    cancelable: cancelable,
    costBuy: costBuy,
    proceedsSell: proceedsSell,
    maxBuy: maxBuy,
    replay: replay,
    leaderboard: leaderboard,
    available: available,
    badges: badges,
  };
})(typeof window !== 'undefined' ? window : globalThis);
