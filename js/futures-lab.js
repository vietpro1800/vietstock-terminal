// Thử chiến lược trên hợp đồng tương lai VN30F1M (thuần, không DOM, không mạng). Chiến lược lấy từ VST.backtest.STRATEGIES (nạp trước backtest.js, indicators.js, futures.js).
// Luôn giao dịch đúng 1 hợp đồng, lãi lỗ tính bằng điểm (1 điểm = 100.000 đồng). Tín hiệu theo giá đóng cửa, khớp ở giá mở cửa phiên sau.
// VST.futuresLab = { adjust(f1, f2), simulate(bars, sig, o), stats(res, from, to), builder(data, o), verdict(r), IDS() }
(function (root) {
  const VST = (root.VST = root.VST || {});
  const VN = 7 * 3600000;
  const dayKey = (b) => new Date(b.time * 1000 + VN).toISOString().slice(0, 10);

  // Nối giá qua các kỳ hạn: chuỗi F1 nhảy sang hợp đồng mới sau ngày đáo hạn, cộng dồn chênh lệch F2 − F1 của ngày đáo hạn vào các phiên trước để đường giá liền mạch.
  // Trả { bars, rolls: [chỉ số phiên đáo hạn], missing: số kỳ không có giá F2 (coi chênh lệch = 0) }. Phiên mới nhất giữ nguyên giá thật.
  function adjust(f1, f2) {
    const by = {}; (f2 || []).forEach((b) => { by[dayKey(b)] = b.close; });
    const isX = {}, rolls = []; let missing = 0;
    if (f1.length) { const a = new Date(f1[0].time * 1000 + VN), z = new Date(f1[f1.length - 1].time * 1000 + VN); for (let y = a.getUTCFullYear(), m = a.getUTCMonth() + 1, e = z.getUTCFullYear() * 12 + z.getUTCMonth() + 1; y * 12 + m <= e;) { isX[VST.futures.iso(VST.futures.lastTradingDay(y, m))] = 1; if (++m > 12) { m = 1; y++; } } }
    const out = new Array(f1.length); let off = 0;
    for (let i = f1.length - 1; i >= 0; i--) {
      const b = f1[i], k = dayKey(b);
      if (isX[k] && i < f1.length - 1) { rolls.unshift(i); if (by[k] != null) off += by[k] - b.close; else missing++; }
      out[i] = { time: b.time, open: b.open + off, high: b.high + off, low: b.low + off, close: b.close + off, volume: b.volume };
    }
    return { bars: out, rolls: rolls, missing: missing };
  }

  // o: { dir: 'both' | 'long' | 'short', cost: điểm mỗi chiều, stop: tỷ lệ cắt lỗ theo giá đóng cửa (0 = tắt), rolls }
  // → { pnl: [điểm mỗi phiên, đã trừ phí], trades: [{ side, i, j, entry, exit, points, reason }], pos: 0 | 1 | −1, since, entry, next: 'long' | 'short' | 'close' | null }
  function simulate(bars, sig, o) {
    const n = bars.length, pnl = new Array(n).fill(0), trades = [], c = o.cost || 0, dir = o.dir || 'both', roll = {}; (o.rolls || []).forEach((i) => { roll[i] = 1; });
    let pos = 0, entry = 0, at = 0, paid = 0, want = null, why = '';
    const close = function (i, px, reason) { pnl[i] += pos * (px - bars[i - 1].close) - c; paid += c; trades.push({ side: pos > 0 ? 'long' : 'short', i: at, j: i, entry: entry, exit: px, points: pos * (px - entry) - paid, reason: reason }); pos = 0; };
    for (let i = 0; i < n; i++) {
      const b = bars[i]; let held = pos;
      if (want !== null && i > 0) {
        if (pos && want !== pos) { close(i, b.open, why); held = 0; }
        if (!pos && want) { pos = want; entry = b.open; at = i; paid = c; pnl[i] += pos * (b.close - b.open) - c; held = 0; }
        want = null;
      }
      if (pos && held === pos && i > 0) { pnl[i] += pos * (b.close - bars[i - 1].close); if (roll[i - 1]) { pnl[i] -= 2 * c; paid += 2 * c; } }   // giữ qua kỳ hạn: đóng và mở lại
      if (o.stop > 0 && pos && pos * (b.close / entry - 1) <= -o.stop) { want = 0; why = 'stop'; }
      const up = !!sig.entry[i], dn = !!sig.exit[i];
      if (up !== dn) {
        if (up && pos <= 0) { want = dir === 'short' ? (pos ? 0 : null) : 1; why = 'signal'; }
        if (dn && pos >= 0) { want = dir === 'long' ? (pos ? 0 : null) : -1; why = 'signal'; }
      }
    }
    return { pnl: pnl, trades: trades, pos: pos, since: pos ? at : null, entry: pos ? entry : null, next: want === null ? null : want > 0 ? 'long' : want < 0 ? 'short' : 'close' };
  }

  // Chỉ số của các phiên [from, to): điểm, điểm mỗi năm, Sharpe, sụt giảm lớn nhất (điểm), số lệnh, tỷ lệ thắng, lãi / lỗ, t của lãi mỗi phiên.
  function stats(res, from, to) {
    const a = res.pnl.slice(from, to), n = a.length, sum = a.reduce((x, y) => x + y, 0), m = n ? sum / n : 0, sd = n > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (n - 1)) : 0;
    let e = 0, pk = 0, dd = 0; a.forEach((x) => { e += x; if (e > pk) pk = e; if (pk - e > dd) dd = pk - e; });
    const tr = res.trades.filter((t) => t.j >= from && t.j < to), win = tr.filter((t) => t.points > 0), gp = win.reduce((x, t) => x + t.points, 0), gl = tr.reduce((x, t) => x + (t.points < 0 ? -t.points : 0), 0);
    return { points: sum, perYear: n ? sum / n * 250 : 0, sharpe: sd > 0 ? m / sd * Math.sqrt(250) : null, t: sd > 0 ? m / (sd / Math.sqrt(n)) : null, dd: dd, trades: tr.length, win: tr.length ? win.length / tr.length : null, pf: gl > 0 ? gp / gl : null, avg: tr.length ? tr.reduce((x, t) => x + t.points, 0) / tr.length : null };
  }

  // Kết luận theo luật cố định. all = cả giai đoạn, a = 70% đầu, b = 30% cuối.
  function verdict(r) {
    if (r.all.trades < 15) return { id: 'few', text: 'Quá ít lệnh' };
    if (r.all.points <= 0) return { id: 'none', text: 'Lỗ' };
    if (r.a.points > 0 && r.b.points > 0 && r.all.t >= 2) return { id: 'edge', text: 'Có lợi thế' };
    return { id: 'weak', text: r.b.points <= 0 ? 'Gần đây lỗ' : 'Có lãi, chưa chắc' };
  }
  const IDS = () => Object.keys(VST.backtest.STRATEGIES).filter((id) => !VST.backtest.STRATEGIES[id].intraday);

  // data { f1, f2, vn30, vnindex } ; o { dir, cost, stop, years (0 = tất cả) } → { next(): xong?, progress(), result() } tính từng chiến lược để không đứng trang.
  // result: { bars, start, split, rows: [{ id, no, name, desc, group, res, all, a, b, v }] xếp theo Sharpe, hold (luôn giữ mua), missing }
  function builder(data, o) {
    const adj = adjust(data.f1, data.f2), bars = adj.bars, bt = VST.backtest, ids = IDS(), rows = [], n = bars.length, errors = [];
    const from = o.years ? bars[n - 1].time - o.years * 365.25 * 86400 : 0; let start = 250; while (start < n - 60 && bars[start].time < from) start++;
    start = Math.min(start, Math.max(0, n - 60)); const split = start + Math.floor((n - start) * 0.7), so = { dir: o.dir, cost: o.cost, stop: o.stop, rolls: adj.rolls };
    // chiến lược basis cần giá chưa nối kỳ hạn
    const cut = (sig) => ({ entry: sig.entry.map((x, i) => i >= start - 1 && x), exit: sig.exit.map((x, i) => i >= start - 1 && x) });
    const pack = (res) => ({ res: res, all: stats(res, start, n), a: stats(res, start, split), b: stats(res, split, n) });
    let k = 0;
    return {
      next: function () {
        if (k >= ids.length) return true;
        const id = ids[k++], st = bt.STRATEGIES[id];
        try {
          const sig = st.signals(st.needsVn30 ? data.f1 : bars, bt.defaultParams(id), { index: data.vnindex, vn30: data.vn30 });
          const r = pack(simulate(bars, cut(sig), so)); r.id = id; r.no = st.no; r.name = st.name; r.desc = st.desc; r.group = st.group; r.v = verdict(r); rows.push(r);
        } catch (e) { errors.push(id); }
        return k >= ids.length;
      },
      progress: () => k / ids.length,
      result: function () {
        const hold = pack(simulate(bars, { entry: bars.map((b, i) => i === start - 1), exit: bars.map(() => false) }, { dir: 'long', cost: o.cost, rolls: adj.rolls }));
        rows.sort((x, y) => (y.all.trades >= 15) - (x.all.trades >= 15) || (y.all.sharpe == null ? -9 : y.all.sharpe) - (x.all.sharpe == null ? -9 : x.all.sharpe));
        return { bars: bars, start: start, split: split, rows: rows, hold: hold, missing: adj.missing, rolls: adj.rolls, errors: errors };
      },
    };
  }

  VST.futuresLab = { adjust: adjust, simulate: simulate, stats: stats, verdict: verdict, builder: builder, IDS: IDS };
})(typeof window !== 'undefined' ? window : globalThis);
