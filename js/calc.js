// Máy tính cho Phòng phân tích, hàm thuần (VST.calc): định giá mỗi cổ phiếu, khối lượng vào lệnh theo rủi ro, lãi kép.
// Mọi tỷ lệ là số thập phân (0,12 = 12%). Tiền: đồng (VN) hoặc USD, cùng đơn vị cho mọi tham số của một phép tính.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const ok = function (v) { return v != null && isFinite(v); };

  // ---------- Định giá mỗi cổ phiếu ----------

  // Tăng trưởng từng năm: n năm đầu = g, sau đó giảm đều về gL trong `fade` năm.
  function growthPath(g, gL, n, fade) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(g);
    for (let i = 1; i <= fade; i++) out.push(g + (gL - g) * i / (fade + 1));
    return out;
  }

  // Dòng tiền cho cổ đông của năm t = EPS_t × (1 − g_(t+1) / ROE): muốn lớn thêm g thì phải giữ lại g/ROE lợi nhuận.
  // Giá trị cuối kỳ: ROE phần vốn mới giảm về r (không còn lợi thế) nên giá trị = EPS_(N+1) / r khi roeL = r (mặc định);
  // truyền roeL để dùng ROE dài hạn khác. o = { eps, g, gL, r, roe, n, fade, roeL }.
  function dcf(o) {
    const n = o.n || 5, fade = o.fade == null ? 5 : o.fade;
    if (!(o.eps > 0) || !(o.r > o.gL) || !(o.roe > 0)) return null;
    const path = growthPath(o.g, o.gL, n, fade), rows = [];
    let eps = o.eps, pv = 0, df = 1;
    path.forEach(function (g, i) {
      eps *= 1 + g;
      df /= 1 + o.r;
      const keep = (i + 1 < path.length ? path[i + 1] : o.gL) / o.roe; // giữ lại để có tăng trưởng của năm sau
      const cf = eps * (1 - keep);
      pv += cf * df;
      rows.push({ year: i + 1, g: g, eps: eps, keep: keep, cf: cf, df: df, pv: cf * df });
    });
    const roeL = o.roeL > 0 ? o.roeL : o.r;
    const next = eps * (1 + o.gL);
    const tv = next * (1 - o.gL / roeL) / (o.r - o.gL);
    const pvTv = tv * df;
    return { value: pv + pvTv, pv: pv, tv: tv, pvTv: pvTv, tvShare: pvTv / (pv + pvTv), rows: rows };
  }

  // Tăng trưởng n năm đầu mà giá hiện tại đang ngầm đòi hỏi (giải ngược dcf). Ngoài khoảng −30% … +60% → { g: biên, out: 'low' | 'high' }.
  function impliedGrowth(price, o) {
    const f = function (g) { const d = dcf(Object.assign({}, o, { g: g })); return d ? d.value - price : NaN; };
    // Giá trị chỉ tăng theo g khi ROE > r; nếu không thì tăng trưởng không tạo thêm giá trị, không giải được.
    if (!(price > 0) || !(o.roe > o.r)) return null;
    let lo = -0.3, hi = 0.6;
    const a = f(lo), b = f(hi);
    if (!isFinite(a) || !isFinite(b)) return null;
    if (a >= 0) return { g: lo, out: 'low' };
    if (b <= 0) return { g: hi, out: 'high' };
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
    return { g: (lo + hi) / 2, out: null };
  }

  function sensitivity(o, gs, rs) {
    return gs.map(function (g) { return rs.map(function (r) { const d = dcf(Object.assign({}, o, { g: g, r: r })); return d ? d.value : null; }); });
  }

  // Chỉ số Graham: √(22,5 × EPS × BVPS) = P/E 15 và P/B 1,5 cùng lúc.
  function grahamNumber(eps, bvps) { return eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null; }
  // Graham có tăng trưởng (bản 1974): EPS × (8,5 + 2g) × 4,4 / Y; g tính theo điểm %, chặn 0 … 15 cho thận trọng; Y = lợi suất trái phiếu doanh nghiệp (thập phân).
  function grahamGrowth(eps, g, y) { return eps > 0 && y > 0 ? eps * (8.5 + 2 * Math.max(0, Math.min(15, g * 100))) * 4.4 / (y * 100) : null; }

  // Chiết khấu cổ tức: cổ tức lớn theo g trong n năm, giảm dần về gL rồi giữ mãi.
  function ddm(o) {
    if (!(o.dps > 0) || !(o.r > o.gL)) return null;
    let d = o.dps, df = 1, pv = 0;
    growthPath(o.g, o.gL, o.n || 5, o.fade == null ? 5 : o.fade).forEach(function (g) { d *= 1 + g; df /= 1 + o.r; pv += d * df; });
    const pvTv = d * (1 + o.gL) / (o.r - o.gL) * df;
    return { value: pv + pvTv, tvShare: pvTv / (pv + pvTv) };
  }

  // P/B hợp lý theo ROE = (ROE − g) / (r − g); giá trị = × BVPS.
  function pbRoe(bvps, roe, r, gL) {
    if (!(bvps > 0) || !(r > gL) || !(roe > gL)) return null;
    const pb = (roe - gL) / (r - gL);
    return { pb: pb, value: pb * bvps };
  }

  const METHODS = [
    { id: 'dcf', label: 'Chiết khấu dòng tiền', short: 'DCF', desc: 'Tiền cổ đông thực nhận trong tương lai, quy về hôm nay' },
    { id: 'pe', label: 'P/E mục tiêu', short: 'P/E', desc: 'EPS năm tới nhân mức P/E thường thấy' },
    { id: 'pb', label: 'P/B theo ROE', short: 'P/B', desc: 'Vốn sinh lời càng cao thì P/B hợp lý càng lớn' },
    { id: 'graham', label: 'Chỉ số Graham', short: 'Graham', desc: 'Mức trần cho nhà đầu tư phòng thủ: P/E 15 và P/B 1,5' },
    { id: 'gg', label: 'Graham có tăng trưởng', short: 'Graham tăng trưởng', desc: 'EPS × (8,5 + 2 × tăng trưởng), chỉnh theo lãi suất' },
    { id: 'ddm', label: 'Chiết khấu cổ tức', short: 'Cổ tức', desc: 'Chỉ hợp với công ty trả cổ tức tiền mặt đều' },
  ];

  // Tính mọi cách. p = { price, eps, bvps, dps, g, gL, r, n, roe, pe, peLo, peHi, y }.
  // → [{ id, label, value, lo, hi, why }] ; lo/hi = khi tăng trưởng lệch ± 3 điểm và chi phí vốn lệch ∓ 1 điểm (P/E: khoảng P/E); value null + why khi thiếu số liệu.
  function valueAll(p) {
    const roe = ok(p.roe) ? p.roe : p.bvps > 0 && ok(p.eps) ? p.eps / p.bvps : null;
    const span = function (fn) {
      const v = fn(p.g, p.r);
      if (!ok(v) || !(v > 0)) return { value: null, lo: null, hi: null };
      const a = fn(p.g - 0.03, p.r + 0.01), b = fn(p.g + 0.03, Math.max(p.gL + 0.02, p.r - 0.01));
      const xs = [v, a, b].filter(function (x) { return ok(x) && x > 0; });
      return { value: v, lo: Math.min.apply(null, xs), hi: Math.max.apply(null, xs) };
    };
    const val = function (x) { return x ? x.value : null; };
    const F = {
      dcf: function () { return span(function (g, r) { return val(dcf({ eps: p.eps, g: g, gL: p.gL, r: r, roe: roe, n: p.n })); }); },
      pe: function () {
        if (!(p.eps > 0) || !(p.pe > 0)) return { value: null };
        const e = p.eps * (1 + p.g);
        return { value: e * p.pe, lo: e * (p.peLo > 0 ? Math.min(p.peLo, p.pe) : p.pe * 0.85), hi: e * (p.peHi > 0 ? Math.max(p.peHi, p.pe) : p.pe * 1.15) };
      },
      pb: function () { return span(function (g, r) { return val(pbRoe(p.bvps, roe, r, p.gL)); }); },
      graham: function () { const v = grahamNumber(p.eps, p.bvps); return { value: v, lo: v, hi: v }; },
      gg: function () { return span(function (g) { return grahamGrowth(p.eps, g, p.y); }); },
      ddm: function () { return span(function (g, r) { return val(ddm({ dps: p.dps, g: g, gL: p.gL, r: r, n: p.n })); }); },
    };
    const why = {
      dcf: !(p.eps > 0) ? 'EPS không dương' : 'chi phí vốn phải lớn hơn tăng trưởng dài hạn',
      pe: !(p.eps > 0) ? 'EPS không dương' : 'chưa có P/E mục tiêu',
      pb: !(p.bvps > 0) ? 'chưa có giá trị sổ sách' : 'ROE thấp hơn tăng trưởng dài hạn',
      graham: !(p.eps > 0) ? 'EPS không dương' : 'chưa có giá trị sổ sách',
      gg: 'EPS không dương', ddm: 'không có cổ tức tiền mặt',
    };
    return METHODS.map(function (m) {
      const r = F[m.id]();
      const good = ok(r.value) && r.value > 0;
      return Object.assign({}, m, { value: good ? r.value : null, lo: good ? r.lo : null, hi: good ? r.hi : null, why: good ? null : why[m.id] });
    });
  }

  // Gộp các cách đang chọn: trung bình cộng, độ lệch cao/thấp, chênh so với giá, giá mua có biên an toàn.
  function blend(list, use, price, mos) {
    const xs = list.filter(function (m) { return m.value != null && use.indexOf(m.id) >= 0; }).map(function (m) { return m.value; }).sort(function (a, b) { return a - b; });
    if (!xs.length) return null;
    const mean = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    return { n: xs.length, value: mean, lo: xs[0], hi: xs[xs.length - 1], spread: (xs[xs.length - 1] - xs[0]) / mean, upside: price > 0 ? mean / price - 1 : null, buy: mean * (1 - (mos || 0)) };
  }

  // Gợi ý từ lịch sử quý (12 tháng gần nhất mỗi cổ phiếu): rows [{ year, quarter, eps, bvps }] → { eps, bvps, roe, gEps, gBv, g, years }.
  function fromHistory(rows) {
    const r = (rows || []).filter(function (x) { return x && ok(x.eps); });
    if (!r.length) return null;
    const last = r[r.length - 1], key = function (x) { return x.year * 4 + (x.quarter || 4); };
    const back = function (field, yrs) {
      for (let y = yrs; y >= 1; y--) {
        const t = r.filter(function (x) { return key(x) === key(last) - y * 4; })[0];
        if (t && t[field] > 0 && last[field] > 0) return { g: Math.pow(last[field] / t[field], 1 / y) - 1, y: y };
      }
      return null;
    };
    const ge = back('eps', 5), gb = back('bvps', 5);
    const roes = r.slice(-12).filter(function (x) { return x.bvps > 0; }).map(function (x) { return x.eps / x.bvps; }).sort(function (a, b) { return a - b; });
    const roe = roes.length ? roes[roes.length >> 1] : null;
    // Tăng trưởng gợi ý: số thấp hơn trong hai số EPS / giá trị sổ sách (thận trọng), kẹp 0 … 20% và không quá 90% ROE.
    const gs = [ge && ge.g, gb && gb.g].filter(ok);
    let g = gs.length ? Math.min.apply(null, gs) : 0.05;
    g = Math.max(0, Math.min(0.2, g, roe > 0 ? roe * 0.9 : 0.2));
    return { eps: last.eps, bvps: last.bvps, roe: roe, gEps: ge, gBv: gb, g: g, period: 'quý ' + (last.quarter || 4) + '/' + last.year };
  }

  // P/E từng phiên từ EPS 12 tháng theo quý (có hiệu lực sau `lag` ngày kể từ cuối quý). bars giá cùng đơn vị với EPS × scale.
  // → { pts: [[ngày từ 1970, P/E]], median, p25, p75, last, rank (tỷ lệ phiên rẻ hơn hiện tại) } | null.
  function peSeries(bars, rows, scale, lag) {
    const q = (rows || []).filter(function (x) { return x && ok(x.eps); }).map(function (x) { return { t: Date.UTC(x.year, (x.quarter || 4) * 3, 1) / 1000 + (lag == null ? 45 : lag) * 86400, eps: x.eps }; });
    const pts = [];
    let j = -1;
    (bars || []).forEach(function (b) {
      while (j + 1 < q.length && q[j + 1].t <= b.time) j++;
      if (j < 0 || !(q[j].eps > 0)) return;
      const v = b.close * (scale || 1) / q[j].eps;
      if (v > 0 && v < 100) pts.push([Math.floor(b.time / 86400), v]);
    });
    return peStats(pts);
  }
  // Như trên nhưng P/E theo ngày có sẵn ([{ date: 'YYYY-MM-DD', v }]), từ ngày `from` (giây).
  function peDaily(rows, from) {
    return peStats((rows || []).map(function (x) { return [Math.floor(Date.parse(x.date + 'T00:00:00Z') / 86400000), x.v]; }).filter(function (p) { return p[0] * 86400 >= from && p[1] > 0 && p[1] < 100; }));
  }
  function peStats(pts) {
    if (pts.length < 60) return null;
    const s = pts.map(function (p) { return p[1]; }).sort(function (a, b) { return a - b; });
    const at = function (k) { return s[Math.min(s.length - 1, Math.floor(s.length * k))]; };
    const last = pts[pts.length - 1][1];
    return { pts: pts, median: at(0.5), p25: at(0.25), p75: at(0.75), last: last, rank: s.filter(function (x) { return x < last; }).length / s.length };
  }

  // ---------- Vị thế và rủi ro ----------

  // Khối lượng sao cho lỗ khi chạm cắt lỗ (kể cả phí, thuế) = capital × risk; không vượt quá maxWeight × vốn × leverage.
  // o = { capital, risk, entry, stop, target, side (1 | −1), feeBuy, feeSell, tax, lot, maxWeight, leverage, mult (giá trị 1 đơn vị giá, mặc định 1) }.
  function position(o) {
    const side = o.side === -1 ? -1 : 1, mult = o.mult || 1, lot = o.lot || 1, lev = o.leverage || 1;
    const fIn = side === 1 ? o.feeBuy || 0 : (o.feeSell || 0) + (o.tax || 0), fOut = side === 1 ? (o.feeSell || 0) + (o.tax || 0) : o.feeBuy || 0;
    if (!(o.capital > 0) || !(o.entry > 0) || !(o.stop > 0) || !(o.risk > 0)) return null;
    if ((o.entry - o.stop) * side <= 0) return { error: side === 1 ? 'Giá cắt lỗ phải thấp hơn giá mua.' : 'Giá cắt lỗ phải cao hơn giá bán khống.' };
    const pnl = function (x) { return ((x - o.entry) * side - o.entry * fIn - x * fOut) * mult; };
    const lossPer = -pnl(o.stop);
    const budget = o.capital * o.risk;
    const byRisk = budget / lossPer;
    const byCash = o.capital * (o.maxWeight || 1) * lev / (o.entry * mult * (1 + (lev > 1 ? 0 : fIn)));
    const raw = Math.min(byRisk, byCash);
    const qty = Math.floor(raw / lot + 1e-9) * lot;
    const be = side === 1 ? o.entry * (1 + fIn) / (1 - fOut) : o.entry * (1 - fIn) / (1 + fOut);
    const out = {
      qty: qty, raw: raw, limited: byCash < byRisk ? 'cash' : 'risk', value: qty * o.entry * mult, weight: qty * o.entry * mult / o.capital,
      loss: qty * lossPer, lossPct: qty * lossPer / o.capital, stopPct: (o.stop / o.entry - 1), breakeven: be, costs: qty * o.entry * mult * (fIn + fOut),
      perLot: lossPer * lot, minCapital: Math.max(lossPer * lot / o.risk, o.entry * mult * lot * (1 + (lev > 1 ? 0 : fIn)) / ((o.maxWeight || 1) * lev)),
    };
    if (o.target > 0 && (o.target - o.entry) * side > 0) {
      const g = pnl(o.target);
      out.gain = qty * g; out.r = g / lossPer; out.winNeed = lossPer / (lossPer + g); out.targetPct = o.target / o.entry - 1;
    }
    if (lev > 1) out.liq = liquidation(o.entry, lev, side, o.maint == null ? 0.005 : o.maint);
    return out;
  }

  // ATR (Wilder) nến cuối.
  function atr(bars, n) {
    n = n || 14;
    if (!bars || bars.length < n + 1) return null;
    let a = 0;
    for (let i = 1; i < bars.length; i++) {
      const b = bars[i], c = bars[i - 1].close, tr = Math.max(b.high - b.low, Math.abs(b.high - c), Math.abs(b.low - c));
      a = i <= n ? a + tr / n : (a * (n - 1) + tr) / n;
    }
    return a;
  }
  // Các mức cắt lỗ thường dùng tính từ nến ngày: bội số ATR, đáy / đỉnh N phiên, đường trung bình. side 1 mua, −1 bán khống.
  // → [{ id, label, price }] chỉ gồm mức nằm đúng phía của giá vào.
  function stopLevels(bars, entry, side) {
    const a = atr(bars, 14), out = [], s = side === -1 ? -1 : 1;
    if (!bars || !bars.length) return out;
    const add = function (id, label, price) { if (price > 0 && (entry - price) * s > entry * 0.002) out.push({ id: id, label: label, price: price }); };
    if (a) [1.5, 2, 3].forEach(function (k) { add('atr' + k, String(k).replace('.', ',') + ' lần biên độ TB ngày', entry - s * k * a); });
    [10, 20].forEach(function (n) {
      if (bars.length < n) return;
      const w = bars.slice(-n);
      add('ext' + n, (s === 1 ? 'Dưới đáy ' : 'Trên đỉnh ') + n + ' phiên', s === 1 ? Math.min.apply(null, w.map(function (b) { return b.low; })) * 0.995 : Math.max.apply(null, w.map(function (b) { return b.high; })) * 1.005);
    });
    [20, 50].forEach(function (n) {
      if (bars.length < n) return;
      const m = bars.slice(-n).reduce(function (x, b) { return x + b.close; }, 0) / n;
      add('ma' + n, (s === 1 ? 'Dưới' : 'Trên') + ' đường trung bình ' + n + ' phiên', m * (1 - s * 0.01));
    });
    return out;
  }

  // Giá cháy tài khoản xấp xỉ của vị thế ký quỹ riêng (isolated): lỗ = ký quỹ − ký quỹ duy trì.
  function liquidation(entry, lev, side, maint) { return entry * (1 - side * (1 / lev - (maint || 0))); }

  // Cổ phiếu VN: mua xong 2 phiên mới bán được. Lỗ nếu các phiên đầu đều giảm sàn (limit) trước khi kịp cắt.
  function floorGap(entry, limit, sessions, weight) { const p = entry * Math.pow(1 - limit, sessions); return { price: p, pct: p / entry - 1, capital: (p / entry - 1) * (weight || 0) }; }

  // Giá vốn sau khi mua thêm; needQty: cần mua thêm bao nhiêu ở giá buy để giá vốn về target.
  function average(qty, avg, addQty, buy) { const q = qty + addQty; return { qty: q, avg: q > 0 ? (qty * avg + addQty * buy) / q : null, cost: addQty * buy }; }
  function needQty(qty, avg, buy, target) { return (target > buy && target < avg) || (target < buy && target > avg) ? qty * (avg - target) / (target - buy) : null; }

  // Thua k lệnh liên tiếp, mỗi lệnh mất `risk` vốn còn lại → còn lại, cần lãi bao nhiêu để về mức cũ.
  function losingStreak(risk, k) { const left = Math.pow(1 - risk, k); return { left: left, need: 1 / left - 1 }; }
  // Tỷ lệ Kelly: p = xác suất thắng, b = lãi / lỗ. ≤ 0 là không nên đánh.
  function kelly(p, b) { return b > 0 ? p - (1 - p) / b : null; }
  function expectancy(p, b) { return p * b - (1 - p); }
  // Xác suất có chuỗi thua ≥ k trong n lệnh (tính đúng bằng quy hoạch động).
  function streakProb(p, k, n) {
    let s = new Array(k).fill(0), hit = 0;
    s[0] = 1;
    for (let i = 0; i < n; i++) {
      const t = new Array(k).fill(0);
      for (let j = 0; j < k; j++) { t[0] += s[j] * p; if (j + 1 === k) hit += s[j] * (1 - p); else t[j + 1] += s[j] * (1 - p); }
      s = t;
    }
    return hit;
  }

  function rng(seed) { let s = seed | 0; return function () { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Giả lập: mỗi lệnh thắng với xác suất p lãi b × risk, thua mất risk (theo vốn hiện tại). → phân vị đường vốn, xác suất tụt sâu quá ddLimit, lỗ.
  function simulateTrades(o) {
    const n = o.n || 100, paths = o.paths || 2000, r = rng(o.seed || 7), cols = [];
    for (let i = 0; i <= n; i++) cols.push(new Float64Array(paths));
    const dds = new Float64Array(paths);
    let hit = 0, loss = 0;
    for (let k = 0; k < paths; k++) {
      let e = 1, peak = 1, dd = 0;
      cols[0][k] = 1;
      for (let i = 1; i <= n; i++) {
        e *= r() < o.p ? 1 + o.b * o.risk : 1 - o.risk;
        if (e > peak) peak = e;
        dd = Math.max(dd, 1 - e / peak);
        cols[i][k] = e;
      }
      dds[k] = dd;
      if (dd >= (o.ddLimit || 0.3)) hit++;
      if (e < 1) loss++;
    }
    const q = {};
    [5, 25, 50, 75, 95].forEach(function (x) { q[x] = []; });
    cols.forEach(function (c) { c.sort(); [5, 25, 50, 75, 95].forEach(function (x) { q[x].push(c[Math.min(paths - 1, Math.floor(paths * x / 100))]); }); });
    dds.sort();
    return { q: q, pDd: hit / paths, pLoss: loss / paths, ddMed: dds[paths >> 1], dd95: dds[Math.floor(paths * 0.95)] };
  }

  // Vay ký quỹ: own vốn tự có, loan tiền vay, call / force = tỷ lệ tài sản ròng tối thiểu (vốn ròng / giá trị cổ phiếu).
  // Giá trị cổ phiếu V còn (V − loan) / V = tỷ lệ → V = loan / (1 − tỷ lệ).
  function margin(own, loan, call, force, rate, days) {
    const v0 = own + loan;
    if (!(own > 0) || !(loan >= 0)) return null;
    const at = function (m) { return loan > 0 ? loan / (1 - m) / v0 - 1 : null; };
    const interest = loan * (rate || 0) * (days || 0) / 365;
    return { value: v0, ratio: own / v0, lever: v0 / own, dropCall: at(call), dropForce: at(force), dropZero: loan / v0 - 1, interest: interest, hurdle: interest / v0 };
  }

  // ---------- Lãi kép ----------

  // Mỗi tháng nộp monthly (cuối tháng), sau mỗi năm tăng stepUp; lãi tháng = (1 + rate)^(1/12) − 1.
  // → { months: [{ m, value, invested, real }], value, invested, interest, real }.
  function compound(o) {
    const i = Math.pow(1 + (o.rate || 0), 1 / 12) - 1, f = Math.pow(1 + (o.inflation || 0), 1 / 12), N = Math.round((o.years || 0) * 12);
    let v = o.start || 0, inv = v, pay = o.monthly || 0;
    const months = [{ m: 0, value: v, invested: inv, real: v }];
    for (let m = 1; m <= N; m++) {
      v = v * (1 + i) + pay;
      inv += pay;
      if (m % 12 === 0) pay *= 1 + (o.stepUp || 0);
      months.push({ m: m, value: v, invested: inv, real: v / Math.pow(f, m) });
    }
    return { months: months, value: v, invested: inv, interest: v - inv, real: v / Math.pow(f, N) };
  }
  // Số tháng để đạt target (tối đa 100 năm) | null.
  function monthsTo(target, o) {
    if ((o.start || 0) >= target) return 0;
    const r = compound(Object.assign({}, o, { years: 100 })).months;
    const hit = r.filter(function (x) { return x.value >= target; })[0];
    return hit ? hit.m : null;
  }
  // Cần nộp mỗi tháng bao nhiêu (năm đầu) / lãi suất bao nhiêu mỗi năm để đạt target.
  function monthlyFor(target, o) {
    const a = compound(Object.assign({}, o, { monthly: 0 })).value;
    if (a >= target) return 0;
    const b = compound(Object.assign({}, o, { start: 0, monthly: 1 })).value;
    return b > 0 ? (target - a) / b : null;
  }
  function rateFor(target, o) {
    const f = function (r) { return compound(Object.assign({}, o, { rate: r })).value - target; };
    if (f(0) >= 0) return 0;
    if (f(1) < 0) return null;
    let lo = 0, hi = 1;
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }
  // Rút dần: vốn start, mỗi tháng rút spend (theo giá hôm nay, tăng theo lạm phát). → số tháng dùng được, tối đa 100 năm (forever).
  function drawdown(o) {
    const i = Math.pow(1 + (o.rate || 0), 1 / 12) - 1, f = Math.pow(1 + (o.inflation || 0), 1 / 12);
    let v = o.start, s = o.spend;
    const pts = [v];
    for (let m = 1; m <= 1200; m++) {
      v = v * (1 + i) - s;
      s *= f;
      if (v <= 0) return { months: m, forever: false, pts: pts };
      pts.push(v);
    }
    return { months: 1200, forever: true, pts: pts };
  }

  VST.calc = {
    METHODS: METHODS, growthPath: growthPath, dcf: dcf, impliedGrowth: impliedGrowth, sensitivity: sensitivity, grahamNumber: grahamNumber, grahamGrowth: grahamGrowth, ddm: ddm, pbRoe: pbRoe,
    valueAll: valueAll, blend: blend, fromHistory: fromHistory, peSeries: peSeries, peDaily: peDaily,
    position: position, atr: atr, stopLevels: stopLevels, liquidation: liquidation, floorGap: floorGap, average: average, needQty: needQty, losingStreak: losingStreak, kelly: kelly, expectancy: expectancy, streakProb: streakProb,
    simulateTrades: simulateTrades, margin: margin,
    compound: compound, monthsTo: monthsTo, monthlyFor: monthlyFor, rateFor: rateFor, drawdown: drawdown,
  };
})(typeof window !== 'undefined' ? window : globalThis);
