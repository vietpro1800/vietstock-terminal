// Trang Tổng quan (bento): hàm thuần, không DOM, không mạng; chạy được trong Node.
// quote(bars)      → giá cuối, giá phiên trước, thay đổi, % (tỷ lệ), thời điểm.
// withLive(q, rt)  → ghép giá realtime (VST.SsiBoardFeed: price, change) vào quote.
// movers(rows, n)  → top tăng / top giảm theo %.
// breadth(rows)    → số mã tăng / giảm / đứng giá.
// spark(values, w, h) → đường SVG (d) cho biểu đồ nhỏ, kèm vùng tô (area).
// session(ms)      → trạng thái phiên HOSE theo giờ VN: open | lunch | pre | ato | atc | closed (+ nhãn tiếng Việt).
// greeting(ms)     → lời chào theo giờ VN.
// Tổng quan một mã (js/overview-symbol.js):
// PERIODS, periodStart(key, lastTime) → mốc đầu kỳ (1 tuần … 5 năm, từ đầu năm) để tính hiệu suất / cắt biểu đồ.
// perf(bars, price)  → % thay đổi theo từng kỳ so với giá đóng cửa phiên cuối trước mốc.
// range52(bars, price, n) → cao / thấp n phiên (mặc định 250 ≈ 52 tuần), vị trí giá hiện tại, cách đỉnh / đáy.
// volume(bars, n, liveVol) → KL phiên cuối (hoặc realtime), KL TB n phiên trước, tỷ lệ.
// foreign(rows)      → khối ngoại: phiên gần nhất, tổng 5 / 20 phiên, số phiên mua/bán ròng liên tiếp.
// fundamentals(ratio, val, price) → P/E, P/B, EPS, BVPS, vốn hóa, ROE… gộp từ 2 nguồn (xem FundamentalSource trong data.js).
(function (root) {
  const VST = root.VST = root.VST || {};

  // bars: nến ngày tăng dần theo thời gian. null nếu chưa có dữ liệu.
  function quote(bars) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const last = bars[bars.length - 1];
    const prev = bars.length > 1 ? bars[bars.length - 2].close : null;
    const chg = prev != null ? last.close - prev : null;
    return { price: last.close, prev: prev, chg: chg, pct: prev ? chg / prev : null, time: last.time };
  }

  // rt: { price, change } theo nghìn đồng (bảng giá SSI). Giá tham chiếu = price − change.
  function withLive(q, rt) {
    if (!rt || !(rt.price > 0)) return q;
    const ref = rt.change != null && isFinite(rt.change) ? rt.price - rt.change : (q && q.prev);
    const chg = ref != null ? rt.price - ref : null;
    return Object.assign({}, q || {}, { price: rt.price, prev: ref, chg: chg, pct: ref ? chg / ref : null, live: true });
  }

  // rows: [{ symbol, q }] (q từ quote/withLive). Bỏ mã thiếu %. Cùng % thì theo mã A→Z.
  function movers(rows, n) {
    n = n || 5;
    const ok = (rows || []).filter((r) => r && r.q && r.q.pct != null && isFinite(r.q.pct));
    const by = (dir) => ok.slice().sort((a, b) => dir * (b.q.pct - a.q.pct) || (a.symbol < b.symbol ? -1 : 1));
    return {
      gainers: by(1).filter((r) => r.q.pct > 0).slice(0, n),
      losers: by(-1).filter((r) => r.q.pct < 0).slice(0, n),
    };
  }

  function breadth(rows) {
    const out = { up: 0, down: 0, flat: 0, total: 0 };
    (rows || []).forEach(function (r) {
      if (!r || !r.q || r.q.chg == null) return;
      out.total++;
      if (r.q.chg > 1e-9) out.up++;
      else if (r.q.chg < -1e-9) out.down++;
      else out.flat++;
    });
    return out;
  }

  // Đường giá thu vào khung w × h (gốc trên-trái). Trả về { line, area, last: {x, y} } hoặc null nếu < 2 điểm.
  function spark(values, w, h, pad) {
    const v = (values || []).filter((x) => x != null && isFinite(x));
    if (v.length < 2) return null;
    pad = pad == null ? 2 : pad;
    let lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    if (hi === lo) { hi += 1; lo -= 1; }
    const x = (i) => (i / (v.length - 1)) * w;
    const y = (val) => pad + (1 - (val - lo) / (hi - lo)) * (h - 2 * pad);
    const r = (n) => Math.round(n * 100) / 100;
    const pts = v.map((val, i) => r(x(i)) + ',' + r(y(val)));
    const line = 'M' + pts.join('L');
    return { line: line, area: line + 'L' + r(w) + ',' + h + 'L0,' + h + 'Z', last: { x: r(x(v.length - 1)), y: r(y(v[v.length - 1])) } };
  }

  // Giờ giao dịch HOSE (giờ VN): ATO 9:00–9:15, liên tục 9:15–11:30, nghỉ trưa 11:30–13:00, liên tục 13:00–14:30,
  // ATC 14:30–14:45. Ngày lễ: theo VST.marketClock (js/market-clock.js) nếu trang có nạp → "Nghỉ lễ …", không chạy realtime.
  function session(ms) {
    const mc = typeof VST !== 'undefined' && VST.marketClock;
    if (mc && typeof mc.isTradingDay === 'function' && !mc.isTradingDay(ms)) {
      const p = mc.phase(ms);
      if (p && p.holiday) return { id: 'closed', label: 'Nghỉ lễ ' + p.holiday, live: false, holiday: p.holiday };
    }
    const d = new Date(ms + 7 * 3600 * 1000);
    const day = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    const at = (h, mm) => h * 60 + (mm || 0);
    let id = 'closed';
    if (day >= 1 && day <= 5) {
      if (m < at(9)) id = 'pre';
      else if (m < at(9, 15)) id = 'ato';
      else if (m < at(11, 30)) id = 'open';
      else if (m < at(13)) id = 'lunch';
      else if (m < at(14, 30)) id = 'open';
      else if (m < at(14, 45)) id = 'atc';
      else if (m < at(15)) id = 'pt'; // còn giao dịch thỏa thuận, khớp với thanh thị trường (js/market-clock.js)
    }
    const LABEL = { pre: 'Chưa mở cửa', ato: 'Phiên mở cửa (ATO)', open: 'Đang giao dịch', lunch: 'Nghỉ trưa',
      atc: 'Phiên đóng cửa (ATC)', pt: 'Giao dịch thỏa thuận', closed: 'Đã đóng cửa' };
    return { id: id, label: LABEL[id], live: id === 'open' || id === 'ato' || id === 'atc' };
  }

  function greeting(ms) {
    const h = new Date(ms + 7 * 3600 * 1000).getUTCHours();
    return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }

  // ---------- Tổng quan một mã ----------

  const DAY = 86400;
  const PERIODS = [
    { key: '1w', label: '1 tuần', days: 7 },
    { key: '1m', label: '1 tháng', days: 30 },
    { key: '3m', label: '3 tháng', days: 91 },
    { key: '6m', label: '6 tháng', days: 182 },
    { key: 'ytd', label: 'Từ đầu năm' },
    { key: '1y', label: '1 năm', days: 365 },
    { key: '3y', label: '3 năm', days: 1095 },
    { key: '5y', label: '5 năm', days: 1826 },
  ];

  // Mốc thời gian (Unix giây) đầu kỳ tính từ phiên cuối lastTime. 'ytd' = 0 giờ ngày 1/1 (giờ VN) năm của phiên cuối.
  function periodStart(key, lastTime) {
    if (key === 'ytd') {
      const y = new Date((lastTime + 7 * 3600) * 1000).getUTCFullYear();
      return Date.UTC(y, 0, 1) / 1000 - 7 * 3600;
    }
    const p = PERIODS.find((x) => x.key === key);
    return p ? lastTime - p.days * DAY : null;
  }

  // Chỉ số phiên cuối cùng có time < mốc (giá đóng cửa đầu kỳ). -1 nếu dữ liệu không đủ dài.
  function baseIndex(bars, start) {
    if (!bars.length || bars[0].time >= start) return -1;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bars[mid].time < start) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  // price: giá hiện tại (realtime) nếu có, không thì giá đóng cửa phiên cuối. pct là tỷ lệ (0,05 = 5%).
  function perf(bars, price) {
    if (!Array.isArray(bars) || bars.length < 2) return PERIODS.map((p) => ({ key: p.key, label: p.label, pct: null }));
    const last = bars[bars.length - 1];
    const px = price > 0 ? price : last.close;
    return PERIODS.map(function (p) {
      const i = baseIndex(bars, periodStart(p.key, last.time));
      const base = i >= 0 ? bars[i].close : null;
      return { key: p.key, label: p.label, pct: base > 0 ? px / base - 1 : null };
    });
  }

  // Phần nến để vẽ biểu đồ kỳ key: từ phiên đầu kỳ (tính cả phiên làm gốc) tới phiên cuối.
  function periodBars(bars, key) {
    if (!Array.isArray(bars) || !bars.length) return [];
    const i = baseIndex(bars, periodStart(key, bars[bars.length - 1].time));
    return bars.slice(Math.max(0, i));
  }

  function range52(bars, price, n) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const list = bars.slice(-(n || 250));
    let hi = -Infinity, lo = Infinity;
    list.forEach(function (b) { if (b.high > hi) hi = b.high; if (b.low > 0 && b.low < lo) lo = b.low; });
    const px = price > 0 ? price : bars[bars.length - 1].close;
    hi = Math.max(hi, px); lo = Math.min(lo, px);
    return {
      hi: hi, lo: lo, price: px, sessions: list.length,
      pos: hi > lo ? (px - lo) / (hi - lo) : 0.5,
      fromHigh: hi > 0 ? px / hi - 1 : null,
      fromLow: lo > 0 ? px / lo - 1 : null,
    };
  }

  function volume(bars, n, liveVol) {
    if (!Array.isArray(bars) || !bars.length) return null;
    n = n || 20;
    const vol = liveVol > 0 ? liveVol : bars[bars.length - 1].volume || 0;
    const prev = bars.slice(-(n + 1), -1);
    const avg = prev.length ? prev.reduce((s, b) => s + (b.volume || 0), 0) / prev.length : null;
    return { vol: vol, avg: avg, ratio: avg > 0 ? vol / avg : null };
  }

  // Room khối ngoại của phiên mới nhất có số room (VNDirect /v4/foreigns: totalRoom = số CP tối đa NN được nắm,
  // currentRoom = số CP NN còn mua được). shares: số CP lưu hành (không có → không tính tỷ lệ sở hữu).
  // → { time, total, left, usedPct, own, limit } | null; own, limit = % số CP lưu hành (hàm thuần).
  function foreignRoom(rows, shares) {
    const r = (rows || []).slice().reverse().find((x) => x && x.totalRoom > 0 && x.currentRoom >= 0 && x.currentRoom <= x.totalRoom * 1.001);
    if (!r) return null;
    const left = Math.min(r.currentRoom, r.totalRoom), held = r.totalRoom - left;
    const ok = shares > 0 && r.totalRoom <= shares * 1.001;
    return { time: r.time, total: r.totalRoom, left: left, usedPct: held / r.totalRoom * 100,
      own: ok ? held / shares * 100 : null, limit: ok ? r.totalRoom / shares * 100 : null };
  }

  // rows: ForeignSource.getHistory().rows (cũ → mới), net theo đồng.
  function foreign(rows) {
    const list = (rows || []).filter((r) => r && r.net != null && isFinite(r.net));
    if (!list.length) return null;
    const sum = (k) => list.slice(-k).reduce((s, r) => s + r.net, 0);
    const last = list[list.length - 1];
    const sign = Math.sign(last.net);
    let streak = 0;
    for (let i = list.length - 1; i >= 0 && sign && Math.sign(list[i].net) === sign; i--) streak++;
    return { last: last, sum5: sum(5), sum20: sum(20), sessions: list.length, streak: sign * streak };
  }

  // Khối ngoại theo phiên cho thẻ Khối ngoại: rows lịch sử (ForeignSource, cũ → mới) + phiên giao dịch thiếu số liệu
  // (có trong nến ngày `bars` sau phiên đầu của rows mà kho không ghi → { missing: true, net: null }) + phiên đang diễn ra
  // từ realtime SSI (`live` = { buyVal, sellVal, buyVol, sellVol } cộng dồn trong ngày, gán cho ngày của nến ngày cuối,
  // thay dòng cùng ngày nếu có → { live: true }). Trả tối đa `n` phiên gần nhất, cũ → mới.
  function foreignDays(rows, bars, live, n) {
    const byDay = {};
    (rows || []).forEach(function (r) { if (r && r.time) byDay[dateKey(r.time)] = r; });
    const keys = Object.keys(byDay).sort();
    const first = keys.length ? keys[0] : null;
    const lastBar = bars && bars.length ? bars[bars.length - 1] : null;
    const liveDay = lastBar ? dateKey(lastBar.time) : null;
    if (first && bars) {
      bars.forEach(function (b) {
        const k = dateKey(b.time);
        if (k > first && !byDay[k] && k !== liveDay) byDay[k] = { time: b.time, net: null, missing: true };
      });
    }
    if (live && liveDay && (live.buyVal > 0 || live.sellVal > 0) && (!first || liveDay >= keys[keys.length - 1])) {
      byDay[liveDay] = { time: lastBar.time, buyVol: live.buyVol, sellVol: live.sellVol, buyVal: live.buyVal, sellVal: live.sellVal,
        netVol: live.buyVol - live.sellVol, net: live.buyVal - live.sellVal, live: true };
    }
    const out = Object.keys(byDay).sort().map(function (k) { return byDay[k]; });
    return n ? out.slice(-n) : out;
  }

  // ratio: dòng của ratios.json (vnstock-js): roe, roa, grossMargin, ebitMargin, debtToEquity, dividendYield (tỷ lệ), shares, period.
  // val: { pe, pb, eps?, bvps?, date, source } (FundamentalSource.getValuation). price theo nghìn đồng.
  // EPS / BVPS không có thì suy ra từ giá đóng cửa và P/E, P/B (ước tính). Vốn hóa theo đồng.
  function fundamentals(ratio, val, price) {
    const ok = (v) => v != null && isFinite(v);
    const r = ratio || {}, v = val || {};
    const pe = ok(v.pe) && v.pe > 0 ? v.pe : null, pb = ok(v.pb) && v.pb > 0 ? v.pb : null;
    const eps = ok(v.eps) && v.eps !== 0 ? v.eps : pe && price > 0 ? price * 1000 / pe : null;
    const bvps = ok(v.bvps) && v.bvps > 0 ? v.bvps : pb && price > 0 ? price * 1000 / pb : null;
    return {
      pe: pe, pb: pb, eps: eps, bvps: bvps,
      epsEstimated: !ok(v.eps) && eps != null, bvpsEstimated: !ok(v.bvps) && bvps != null,
      mcap: r.shares > 0 && price > 0 ? r.shares * price * 1000 : null,
      shares: r.shares > 0 ? r.shares : null,
      roe: ok(r.roe) ? r.roe : null, roa: ok(r.roa) ? r.roa : null,
      grossMargin: ok(r.grossMargin) && r.grossMargin !== 0 ? r.grossMargin : null,
      ebitMargin: ok(r.ebitMargin) && r.ebitMargin !== 0 ? r.ebitMargin : null,
      debtToEquity: ok(r.debtToEquity) ? r.debtToEquity : null,
      dividendYield: ok(r.dividendYield) ? r.dividendYield : null,
      period: r.period || null, valDate: v.date || null, valSource: v.source || null,
    };
  }

  // ---------- Độ rộng toàn thị trường (giá cả sàn từ VST.MarketSnapshotSource + realtime SSI) ----------

  // snap: { mã → dòng getDay } của phiên `sameDay` (true: dữ liệu của chính phiên đang xem — ref/close/trần/sàn có sẵn)
  //   hoặc của phiên trước (false: giá tham chiếu = giá đóng cửa phiên trước, giá hiện tại chỉ có khi có realtime).
  // live: { mã → { price, change, totalVol } } (SSI, nghìn đồng). limits(ref, sàn) → { ceil, floor } (VST.priceboard.priceLimits).
  // day (tùy chọn): 'YYYY-MM-DD' phiên đang xem → sàn (và biên độ) của mã theo đúng phiên đó (VST.exchanges: 299 mã HNX sang HOSE từ 28/12/2026);
  //   mã đang nghỉ để chuyển sàn có halted: true, price null (không phải đứng giá).
  // → [{ symbol, exchange, ref, price, ceil, floor, value }] (price null = chưa giao dịch; value theo đồng).
  function boardRows(snap, live, sameDay, limits, day) {
    const out = [];
    const X = day && VST.exchanges ? VST.exchanges : null;
    Object.keys(snap || {}).forEach(function (sym) {
      const r = snap[sym];
      const ex = X ? X.of(sym, r.exchange, day) : r.exchange;
      if (X && X.halted(sym, day)) {
        if (r.close > 0) out.push({ symbol: sym, exchange: ex, ref: r.close, price: null, ceil: null, floor: null, value: 0, vol: 0, halted: true });
        return;
      }
      let ref = sameDay ? r.ref : r.close;
      let price = sameDay ? r.close : null;
      let value = sameDay ? r.value || 0 : 0;
      let vol = sameDay ? r.vol || 0 : 0;
      let ceil = sameDay ? r.ceil : null, floor = sameDay ? r.floor : null;
      const q = live && live[sym];
      if (q && q.price > 0) {
        if (q.change != null && isFinite(q.change)) {
          const lr = Math.round((q.price - q.change) * 1000) / 1000;
          if (lr > 0 && lr !== ref) { ref = lr; ceil = null; floor = null; }
        }
        price = q.price;
        if (q.totalVol > 0) { value = Math.max(value, q.totalVol * q.price * 1000); vol = Math.max(vol, q.totalVol); }
      }
      if (!(ref > 0)) return;
      if ((ceil == null || floor == null) && limits) {
        const lim = limits(ref, ex);
        ceil = lim.ceil; floor = lim.floor;
      }
      out.push({ symbol: sym, exchange: ex, ref: ref, price: price > 0 ? price : null, ceil: ceil, floor: floor, value: value, vol: vol });
    });
    return out;
  }

  // rows từ boardRows → { hose|hnx|upcom: { up, down, flat, ceil, floor, total (đã giao dịch), listed, value } }.
  // Mã chưa giao dịch (price null) không tính tăng/giảm/đứng (giống bảng giá các CTCK).
  function breadthBy(rows) {
    const mk = () => ({ up: 0, down: 0, flat: 0, ceil: 0, floor: 0, total: 0, listed: 0, value: 0 });
    const out = { hose: mk(), hnx: mk(), upcom: mk() };
    (rows || []).forEach(function (r) {
      const b = out[r.exchange];
      if (!b) return;
      b.listed++;
      b.value += r.value || 0;
      if (!(r.price > 0)) return;
      b.total++;
      const p = Math.round(r.price * 1000), ref = Math.round(r.ref * 1000);
      if (p > ref) b.up++; else if (p < ref) b.down++; else b.flat++;
      if (r.ceil > 0 && p >= Math.round(r.ceil * 1000)) b.ceil++;
      else if (r.floor > 0 && p <= Math.round(r.floor * 1000)) b.floor++;
    });
    return out;
  }

  // ---------- Nổi bật phiên (thẻ "Nổi bật phiên" ở Tổng quan thị trường) ----------

  // rows từ boardRows → danh sách nổi bật (hàm thuần). kind: 'value' (GTGD lớn nhất) | 'vol' (KL lớn nhất) |
  //   'ceil' (mã đang ở giá trần) | 'floor' (giá sàn); trần/sàn xếp theo GTGD. Chỉ mã đã khớp (price > 0).
  // → [{ symbol, exchange, price, ref, pct (tỷ lệ, 0.05 = 5%), value, vol }], tối đa n dòng.
  function hotList(rows, kind, n) {
    const ok = (rows || []).filter((r) => r && r.price > 0 && r.ref > 0);
    const atCeil = (r) => r.ceil > 0 && Math.round(r.price * 1000) >= Math.round(r.ceil * 1000);
    const atFloor = (r) => r.floor > 0 && Math.round(r.price * 1000) <= Math.round(r.floor * 1000);
    let list;
    if (kind === 'ceil') list = ok.filter(atCeil);
    else if (kind === 'floor') list = ok.filter(atFloor);
    else list = ok.filter((r) => (kind === 'vol' ? r.vol : r.value) > 0);
    const key = kind === 'vol' ? 'vol' : 'value';
    list = list.slice().sort((a, b) => (b[key] || 0) - (a[key] || 0) || (a.symbol < b.symbol ? -1 : 1));
    return list.slice(0, n > 0 ? n : 10).map((r) => ({ symbol: r.symbol, exchange: r.exchange, price: r.price, ref: r.ref,
      pct: (r.price - r.ref) / r.ref, value: r.value || 0, vol: r.vol || 0 }));
  }

  // Thanh khoản phiên so với trung bình n phiên đã chốt trước đó (hàm thuần).
  // today: breadthBy(rows) của phiên đang xem; daily: [{ date, ex: { hose|hnx|upcom: { value } } }] cũ → mới
  //   (VST.TurnoverSource.getMarket); session: 'YYYY-MM-DD' phiên đang xem (các phiên ≥ session trong daily bị bỏ).
  // → { hose|hnx|upcom|all: { today, avg (null nếu thiếu), ratio (null nếu thiếu), n } }.
  function liquidity(today, daily, session, n) {
    n = n > 0 ? n : 20;
    // Từ 28/12/2026 mã HNX nằm trong HOSE: TB của HOSE cộng cả GTGD HNX các phiên trước để so cùng một nhóm mã.
    const X = VST.exchanges || null, after = !!X && !!session && X.switched(session);
    const exs = after ? ['hose', 'upcom'] : ['hose', 'hnx', 'upcom'];
    const past = (d, e) => (d.ex[e] ? +d.ex[e].value || 0 : 0) + (after && e === 'hose' && d.date < X.DAY && d.ex.hnx ? +d.ex.hnx.value || 0 : 0);
    const prev = (daily || []).filter((d) => d && d.date && (!session || d.date < session) && d.ex).slice(-n);
    const out = {};
    if (after) out.hnx = { today: 0, avg: null, ratio: null, n: 0 };
    let tAll = 0, aAll = 0, allOk = prev.length > 0;
    exs.forEach(function (e) {
      const t = (today && today[e] && today[e].value) || 0;
      const vals = prev.map((d) => past(d, e)).filter((v) => v > 0);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      out[e] = { today: t, avg: avg, ratio: avg > 0 && t > 0 ? t / avg : null, n: vals.length };
      tAll += t;
      if (avg == null) allOk = false; else aAll += avg;
    });
    out.all = { today: tAll, avg: allOk ? aAll : null, ratio: allOk && aAll > 0 && tAll > 0 ? tAll / aAll : null, n: prev.length };
    return out;
  }

  // 'YYYY-MM-DD' theo giờ VN của nến (Unix giây).
  // 'YYYY-MM-DD' giờ VN của mốc Unix giây; nhớ sẵn theo ngày (gọi cho từng nến của ~1.500 mã: new Date + toISOString chậm gấp ~30 lần).
  const DAY_KEYS = {};
  function dateKey(t) { const d = Math.floor((t + 25200) / 86400); let s = DAY_KEYS[d]; if (s === undefined) s = DAY_KEYS[d] = new Date(d * 86400000).toISOString().slice(0, 10); return s; }

  // ---------- Dòng tiền (thẻ "Dòng tiền" của tổng quan một mã) ----------

  // Lệnh khớp trong phiên (realtime SSI từ lúc mở trang): [{ price (nghìn đồng), vol, side 'M' mua chủ động | 'B' bán chủ động }].
  // cfg: { big, huge } ngưỡng giá trị 1 lần khớp (đồng): lệnh lớn = [big, huge), siêu lớn = ≥ huge (2 nhóm không chồng nhau).
  // → { active, big, huge }: mỗi mục { buy, sell, net, buyPct, count } (giá trị theo đồng; buyPct null nếu chưa có).
  function flow(trades, cfg) {
    const big = (cfg && cfg.big) || 1e9, huge = (cfg && cfg.huge) || 5e9;
    const mk = () => ({ buy: 0, sell: 0, count: 0 });
    const out = { active: mk(), big: mk(), huge: mk() };
    (trades || []).forEach(function (t) {
      if (!t || !(t.price > 0) || !(t.vol > 0) || (t.side !== 'M' && t.side !== 'B')) return;
      const v = t.price * 1000 * t.vol;
      const k = t.side === 'M' ? 'buy' : 'sell';
      out.active[k] += v; out.active.count++;
      if (t.est) return; // ước tính từ nến phút: 1 nến gộp nhiều lệnh → không xếp lệnh lớn/siêu lớn
      const g = v >= huge ? out.huge : v >= big ? out.big : null;
      if (g) { g[k] += v; g.count++; }
    });
    Object.keys(out).forEach(function (k) { finishFlow(out[k]); });
    return out;
  }

  // Ước tính lệnh khớp từ nến phút (khi không có lịch sử khớp từng lệnh): mỗi nến = 1 "lệnh" KL cả phút ở giá đóng cửa,
  // phía theo quy tắc tick: đóng cửa cao hơn phút trước → 'M', thấp hơn → 'B', bằng → giữ phía trước (đầu phiên so với ref,
  // không có ref thì so với giá mở cửa của nến). Đánh dấu est: true để flow() không tính vào lệnh lớn/siêu lớn.
  function barTrades(bars, ref) {
    const out = [];
    let prev = ref > 0 ? ref : null, side = '';
    (bars || []).forEach(function (b) {
      if (!b || !(b.close > 0) || !(b.volume > 0)) { if (b && b.close > 0) prev = b.close; return; }
      const base = prev != null ? prev : b.open;
      if (b.close > base) side = 'M';
      else if (b.close < base) side = 'B';
      prev = b.close;
      if (side) out.push({ time: b.time, price: b.close, vol: b.volume, side: side, est: true });
    });
    return out;
  }

  // Lịch sử khớp lệnh chưa phủ tới đầu phiên (nguồn chỉ trả phần gần nhất) → thêm ước tính từ nến 1 phút cho các phút
  // trọn trước lệnh đầu tiên (est: true, không tính lệnh lớn/siêu lớn). Trả { trades, from } (from = giây của lệnh khớp
  // thật đầu tiên nếu có thêm phần ước tính, không thì null).
  function fillTicks(ticks, bars, ref) {
    ticks = ticks || [];
    if (!ticks.length) return { trades: barTrades(bars, ref), from: null };
    const cut = Math.floor(ticks[0].time / 60) * 60;
    const before = (bars || []).filter(function (b) { return b && b.time + 60 <= cut; });
    const est = barTrades(before, ref);
    return { trades: est.concat(ticks), from: est.length ? ticks[0].time : null };
  }

  // Ghép nguồn nền (lịch sử khớp lệnh hoặc ước tính từ nến phút, có hiệu lực đến mốc until — giây) với lệnh khớp realtime:
  // nền lấy phần trước until (nến phút: các phút đã trọn trước until), realtime lấy từ until trở đi → không đếm trùng.
  function mergeFlow(base, live) {
    live = live || [];
    if (!base || !base.trades) return live.slice();
    const until = base.until || Infinity;
    const cut = base.kind === 'bars' ? Math.floor(until / 60) * 60 : until;
    const a = base.trades.filter(function (t) { return base.kind === 'bars' ? t.time + 60 <= cut : t.time <= cut; });
    return a.concat(live.filter(function (t) { return t.time > cut || (base.kind === 'bars' && t.time >= cut); }));
  }

  // Danh sách khớp lệnh trong phiên cho sổ lệnh (mới nhất trước, tối đa cap): nền từ đầu phiên + realtime (như mergeFlow).
  function tape(base, live, cap) {
    const all = mergeFlow(base, live);
    all.reverse();
    return cap ? all.slice(0, cap) : all;
  }

  // Danh sách cuộn ảo (sổ lệnh có thể tới hàng chục nghìn dòng): chỉ vẽ các dòng đang nhìn thấy ± overscan.
  // total dòng cao rowH px, khung cuộn ở scrollTop, cao viewH → { start, end } (dòng [start, end)), padTop/padBottom = chiều cao phần không vẽ.
  // start luôn chẵn để màu hàng chẵn/lẻ không nhảy khi cuộn.
  function rowWindow(total, scrollTop, viewH, rowH, overscan) {
    total = Math.max(0, total | 0);
    rowH = rowH > 0 ? rowH : 28;
    overscan = overscan == null ? 20 : overscan;
    const first = Math.floor(Math.max(0, scrollTop || 0) / rowH);
    let start = Math.max(0, first - overscan);
    start -= start % 2;
    const end = Math.min(total, first + Math.ceil(Math.max(viewH || 0, rowH) / rowH) + overscan);
    if (start > end) start = Math.max(0, end - (end % 2));
    return { start: start, end: end, padTop: start * rowH, padBottom: (total - end) * rowH };
  }

  function finishFlow(o) {
    o.net = o.buy - o.sell;
    o.buyPct = o.buy + o.sell > 0 ? o.buy / (o.buy + o.sell) : null;
    return o;
  }

  // Trục thời gian trong phiên HOSE bỏ giờ nghỉ trưa: 9:00–11:30 + 13:00–14:45 = 255 phút → 0…1.
  // t: Unix giây. Trước 9:00 → 0, giờ nghỉ trưa → mốc 11:30, sau 14:45 → 1.
  const SESSION_MIN = 255;
  function sessionPos(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const m = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    let x;
    if (m <= 540) x = 0;
    else if (m <= 690) x = m - 540;
    else if (m <= 780) x = 150;
    else x = Math.min(SESSION_MIN, 150 + m - 780);
    return x / SESSION_MIN;
  }

  // Nến phút của phiên chứa thời điểm dayT (Unix giây, ngày theo giờ VN), chỉ trong giờ giao dịch 9:00–14:45.
  function sessionBars(bars, dayT) {
    const key = dateKey(dayT);
    return (bars || []).filter(function (b) {
      if (dateKey(b.time) !== key) return false;
      const d = new Date((b.time + 7 * 3600) * 1000);
      const m = d.getUTCHours() * 60 + d.getUTCMinutes();
      return m >= 540 && m <= 885;
    });
  }


  // Biến động và rủi ro 1 năm (kiểu Simply Wall St): biến động tuần = độ lệch chuẩn lợi suất 5 phiên (mỗi 5 phiên một mẫu,
  // tính từ phiên cuối lùi lại), biến động năm = độ lệch chuẩn lợi suất ngày × √250, beta = cov / var theo lợi suất ngày khớp ngày
  // với chỉ số, sụt giảm tối đa từ đỉnh trong cửa sổ. n = số phiên (mặc định 250). Thiếu dữ liệu → null.
  function risk(bars, indexBars, n) {
    n = n || 250;
    if (!Array.isArray(bars) || bars.length < 30) return null;
    const list = bars.slice(-(n + 1));
    const closes = list.map((b) => b.close);
    const rets = [];
    for (let i = 1; i < closes.length; i++) if (closes[i - 1] > 0 && closes[i] > 0) rets.push(closes[i] / closes[i - 1] - 1);
    const sd = function (a) {
      if (a.length < 2) return null;
      const m = a.reduce((x, y) => x + y, 0) / a.length;
      return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1));
    };
    const weekly = function (c) {
      const out = [];
      for (let i = c.length - 1; i - 5 >= 0; i -= 5) if (c[i - 5] > 0 && c[i] > 0) out.push(c[i] / c[i - 5] - 1);
      return out;
    };
    let peak = -Infinity, mdd = 0;
    closes.forEach(function (c) { if (c > peak) peak = c; if (peak > 0 && c / peak - 1 < mdd) mdd = c / peak - 1; });
    const out = {
      sessions: list.length - 1,
      weekVol: sd(weekly(closes)),
      annVol: sd(rets) == null ? null : sd(rets) * Math.sqrt(250),
      maxDrawdown: mdd,
      beta: null, idxWeekVol: null, idxMaxDrawdown: null,
    };
    if (Array.isArray(indexBars) && indexBars.length > 30) {
      const ix = {};
      indexBars.forEach(function (b) { ix[dateKey(b.time)] = b.close; });
      const a = [], b = [];
      for (let i = 1; i < list.length; i++) {
        const p0 = ix[dateKey(list[i - 1].time)], p1 = ix[dateKey(list[i].time)];
        if (p0 > 0 && p1 > 0 && list[i - 1].close > 0 && list[i].close > 0) { a.push(list[i].close / list[i - 1].close - 1); b.push(p1 / p0 - 1); }
      }
      if (a.length >= 30) {
        const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
        let cov = 0, vb = 0;
        for (let i = 0; i < a.length; i++) { cov += (a[i] - ma) * (b[i] - mb); vb += (b[i] - mb) * (b[i] - mb); }
        out.beta = vb > 0 ? cov / vb : null;
      }
      const t0 = list[0].time;
      const ic = indexBars.filter((x) => x.time >= t0).map((x) => x.close);
      out.idxWeekVol = sd(weekly(ic));
      let pk = -Infinity, dd = 0;
      ic.forEach(function (c) { if (c > pk) pk = c; if (pk > 0 && c / pk - 1 < dd) dd = c / pk - 1; });
      out.idxMaxDrawdown = ic.length > 1 ? dd : null;
    }
    return out;
  }


  // Doanh nghiệp cùng ngành (kiểu Vietstock / Simply Wall St): syms = mã cùng ngành ICB cấp 2 (VST.universe),
  // ratios = { mã → dòng ratios.json }, prices = { mã → giá nghìn đồng } (phiên cuối). Vốn hóa = số CP × giá.
  // → { rows (vốn hóa giảm dần, tối đa max, luôn có mã đang xem), median { roe, roa, grossMargin, debtToEquity, dividendYield },
  //     rank (thứ hạng vốn hóa của mã trong ngành, null nếu không tính được), count (số mã có vốn hóa) }.
  function peers(symbol, syms, ratios, prices, max) {
    max = max || 8;
    ratios = ratios || {}; prices = prices || {};
    const fin = (v) => (v != null && isFinite(v) ? +v : null);
    const all = (syms || []).map(function (s) {
      const r = ratios[s] || {};
      const px = fin(prices[s]);
      return {
        symbol: s, price: px,
        mcap: r.shares > 0 && px > 0 ? r.shares * px * 1000 : null,
        roe: fin(r.roe), roa: fin(r.roa),
        grossMargin: fin(r.grossMargin) || null,
        debtToEquity: fin(r.debtToEquity), dividendYield: fin(r.dividendYield),
      };
    });
    const ranked = all.filter((x) => x.mcap != null).sort((a, b) => b.mcap - a.mcap);
    const pos = ranked.findIndex((x) => x.symbol === symbol);
    let rows = ranked.slice(0, max);
    const me = all.find((x) => x.symbol === symbol);
    if (me && rows.indexOf(me) < 0) rows = rows.slice(0, max - 1).concat([me]);
    const med = function (key) {
      const v = all.map((x) => x[key]).filter((x) => x != null).sort((a, b) => a - b);
      if (v.length < 3) return null;
      const m = v.length >> 1;
      return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
    };
    return {
      rows: rows, count: ranked.length, rank: pos >= 0 ? pos + 1 : null,
      median: { roe: med('roe'), roa: med('roa'), grossMargin: med('grossMargin'), debtToEquity: med('debtToEquity'), dividendYield: med('dividendYield') },
    };
  }

  VST.overview = { quote: quote, withLive: withLive, movers: movers, breadth: breadth, spark: spark, session: session, greeting: greeting,
    PERIODS: PERIODS, periodStart: periodStart, perf: perf, periodBars: periodBars, range52: range52, volume: volume,
    foreign: foreign, foreignRoom: foreignRoom, fundamentals: fundamentals, boardRows: boardRows, breadthBy: breadthBy, dateKey: dateKey, hotList: hotList, liquidity: liquidity,
    flow: flow, barTrades: barTrades,
    fillTicks: fillTicks, mergeFlow: mergeFlow, tape: tape, rowWindow: rowWindow, foreignDays: foreignDays, sessionPos: sessionPos, sessionBars: sessionBars, risk: risk, peers: peers };
})(typeof window !== 'undefined' ? window : globalThis);
