// Điểm "Mạnh mà êm" và điểm mua đã kiểm chứng trên giá thật — hàm thuần (VST.edge), không đụng DOM hay mạng.
// Nguồn gốc: soát 2,4 triệu nến ngày của 869 mã từng đủ thanh khoản (cả mã đã hủy niêm yết), 2014 → 12/2026, bằng tests/strategy-audit.html.
//   - Mã sát đỉnh 1 năm, dao động ngày thấp, khối lượng đều, không vừa tăng nóng thì vài phiên tới hơn mức chung của rổ; mã biến động mạnh, xa đỉnh thì thua.
//   - Mua ngay phiên nổ khối lượng vượt đỉnh thì thua mức chung (luật cũ của tab Hôm nay); mua khi giá lùi lại 1–5 phiên sau vượt đỉnh thì hơn.
// Điểm = tổng trọng số × thứ hạng TRONG NGÀY của mã giữa các mã đủ thanh khoản, quy về 0–100 (80 = hơn 80% số mã). Mọi giá trị ở phiên i chỉ dùng
// dữ liệu đến phiên i. Đổi trọng số / luật ở đây thì chạy lại tests/strategy-audit.html?mode=edge và cập nhật FACTS.
(function (root) {
  const VST = root.VST = root.VST || {};
  const ind = VST.indicators;
  const DAY = 86400, VN = 7 * 3600;

  // Trọng số theo thứ hạng (dấu + : càng cao càng tốt).
  const WEIGHTS = { hi250: 1, hi60: 0.5, atr: -0.8, vstd: -0.6, max20: -0.3, illiq: -0.4, r3: -0.5, body: -0.3, wickdn: -0.4, vr5: -0.4, ovn20: -0.5, lo60: 0.5, r10: 0.5, since20: 0.4, sec5: 0.3 };
  // Nhóm để giải thích điểm.
  const PARTS = [
    { id: 'near', label: 'Sát đỉnh', desc: 'Giá so với đỉnh 60 phiên và đỉnh 1 năm', keys: ['hi250', 'hi60'] },
    { id: 'calm', label: 'Êm', desc: 'Dao động ngày thấp, khối lượng đều, không có phiên giật mạnh', keys: ['atr', 'vstd', 'max20', 'illiq'] },
    { id: 'cool', label: 'Chưa nóng', desc: '3 phiên gần nhất chưa tăng vội, khối lượng 5 phiên chưa phình', keys: ['r3', 'body', 'wickdn', 'vr5', 'ovn20'] },
    { id: 'trend', label: 'Đà tăng', desc: 'Tăng từ đáy 60 phiên, 10 phiên qua và nhóm ngành', keys: ['lo60', 'r10', 'since20', 'sec5'] },
  ];
  const RULE = {
    need: 121,          // cần ≥ 121 phiên (đỉnh 1 năm lấy tối đa 250 phiên, tối thiểu 120)
    minAvgValue: 5e9,   // GTGD TB 20 phiên ≥ 5 tỷ đồng (mức đã kiểm chứng)
    top: 80,            // điểm từ 80 mới báo mua
    retestMax: 5,       // vượt đỉnh 20 phiên cách đây 1–5 phiên
    retestDrop: -0.06,  // chưa lùi quá 6% dưới đỉnh 20 phiên
    nearDrop: -0.03,    // "sát đỉnh": cách đỉnh 20 phiên ≤ 3%
    chaseVol: 1.5,      // nổ: KL ≥ 1,5 lần TB 20 phiên
    chaseTop: 50,       // điểm phiên trước dưới 50 mà nổ vượt đỉnh: đừng đuổi
    avoid: 10,          // điểm dưới 10: nhóm kém nhất
  };

  function valueOf(b) { return b.val > 0 ? b.val : b.close * 1000 * b.volume; }
  function vnDay(t) { return Math.floor((t + VN) / DAY); }

  // Cao nhất k phần tử tính đến i (đầu chuỗi lấy phần đang có), O(n).
  function rollMax(a, k) {
    const out = new Float64Array(a.length), q = []; let head = 0;
    for (let i = 0; i < a.length; i++) {
      while (q.length > head && a[q[q.length - 1]] <= a[i]) q.pop();
      q.push(i);
      if (q[head] <= i - k) head++;
      out[i] = a[q[head]];
    }
    return out;
  }

  // Đặc điểm của mọi phiên từ `from`: { n, ok: Uint8Array, <tên>: Float64Array } (NaN = thiếu). ok = đủ lịch sử, đủ thanh khoản, không có bước nhảy dữ liệu.
  function series(bars, opts) {
    const o = Object.assign({}, RULE, opts || {}), n = bars.length;
    const from = Math.max(o.need - 1, o.from || 0);
    const names = ['hi250', 'hi60', 'atr', 'vstd', 'max20', 'illiq', 'r3', 'body', 'wickdn', 'vr5', 'ovn20', 'lo60', 'r10', 'since20', 'r5', 'r1', 'vr1', 'brk20', 'sb', 'avgValue'];
    const out = { n: n, ok: new Uint8Array(n) };
    names.forEach(function (k) { out[k] = new Float64Array(n).fill(NaN); });
    if (n < o.need) return out;
    const c = bars.map(function (b) { return b.close; }), h = bars.map(function (b) { return b.high; }), l = bars.map(function (b) { return b.low; }), v = bars.map(function (b) { return b.volume; });
    const a = ind.atr(h, l, c, 14), v20 = ind.sma(v, 20), v50 = ind.sma(v, 50), v5 = ind.sma(v, 5);
    const H20 = rollMax(h, 20), H60 = rollMax(h, 60), H250 = rollMax(h, 250);
    const start = Math.max(21, from - 40);
    let brkAt = -1;
    for (let i = start; i < n; i++) {
      const hp = H20[i - 1];
      out.brk20[i] = c[i] / hp - 1;
      if (out.brk20[i] > 0) brkAt = i;
      out.sb[i] = brkAt >= 0 ? i - brkAt : 999;
      if (i < from) continue;
      let val = 0, mx = -1, ov = 0, vs = 0, vv = 0, il = 0, hiAt = i, jump = false;
      const h20 = H20[i];
      for (let j = i - 24; j <= i; j++) if (Math.abs(c[j] / c[j - 1] - 1) > 0.25) jump = true;
      for (let j = i - 19; j <= i; j++) {
        const q = c[j] / c[j - 1] - 1, w = valueOf(bars[j]);
        val += w; if (q > mx) mx = q; ov += bars[j].open / c[j - 1] - 1; vs += v[j]; vv += v[j] * v[j];
        if (w > 0) il += Math.abs(q) / w * 1e9;
        if (h[j] >= h20) hiAt = j;
      }
      let lo = Infinity; for (let j = i - 59; j <= i; j++) if (l[j] < lo) lo = l[j];
      out.avgValue[i] = val / 20;
      out.ok[i] = val / 20 >= o.minAvgValue && !jump ? 1 : 0;
      out.hi250[i] = c[i] / H250[i]; out.hi60[i] = c[i] / H60[i]; out.lo60[i] = c[i] / lo;
      out.atr[i] = a[i] / c[i]; out.max20[i] = mx; out.ovn20[i] = ov; out.illiq[i] = il; out.since20[i] = i - hiAt;
      out.vstd[i] = Math.sqrt(Math.max(0, vv / 20 - vs * vs / 400)) / Math.max(1, vs / 20);
      out.r1[i] = c[i] / c[i - 1] - 1; out.r3[i] = c[i] / c[i - 3] - 1; out.r5[i] = c[i] / c[i - 5] - 1; out.r10[i] = c[i] / c[i - 10] - 1;
      out.body[i] = c[i] / bars[i].open - 1; out.wickdn[i] = (Math.min(c[i], bars[i].open) - l[i]) / c[i];
      out.vr1[i] = v20[i - 1] > 0 ? v[i] / v20[i - 1] : NaN; out.vr5[i] = v50[i] > 0 ? v5[i] / v50[i] : NaN;
    }
    return out;
  }

  // Thứ hạng −0,5 … 0,5 (giá trị bằng nhau lấy hạng giữa; thiếu số = 0).
  function rankOf(xs) {
    const out = new Array(xs.length).fill(0);
    const a = []; xs.forEach(function (x, i) { if (isFinite(x)) a.push(i); });
    if (a.length < 5) return out;
    a.sort(function (p, q) { return xs[p] - xs[q]; });
    for (let i = 0; i < a.length;) {
      let j = i; while (j + 1 < a.length && xs[a[j + 1]] === xs[a[i]]) j++;
      const r = (i + j) / 2 / (a.length - 1) - 0.5;
      for (let k = i; k <= j; k++) out[a[k]] = r;
      i = j + 1;
    }
    return out;
  }

  // Chấm một phiên. rows: [{ symbol, sector, f: { đặc điểm } }] = các mã đủ điều kiện của phiên đó. Ghi score (0–100) và parts (0–100 mỗi nhóm) vào từng dòng.
  function scoreRows(rows) {
    const sec = {};
    rows.forEach(function (r) { if (!r.sector) return; const s = sec[r.sector] || (sec[r.sector] = [0, 0]); if (isFinite(r.f.r5)) { s[0]++; s[1] += r.f.r5; } });
    rows.forEach(function (r) { const s = r.sector && sec[r.sector]; r.f.sec5 = s && s[0] >= 3 ? s[1] / s[0] : NaN; });
    const rk = {}; Object.keys(WEIGHTS).forEach(function (k) { rk[k] = rankOf(rows.map(function (r) { return r.f[k]; })); });
    const pct = function (vals) { const r = rankOf(vals); return r.map(function (x) { return Math.round((x + 0.5) * 100); }); };
    const sum = function (keys) { return rows.map(function (_, i) { return keys.reduce(function (s, k) { return s + WEIGHTS[k] * rk[k][i]; }, 0); }); };
    const all = pct(sum(Object.keys(WEIGHTS))), parts = PARTS.map(function (p) { return pct(sum(p.keys)); });
    rows.forEach(function (r, i) { r.score = all[i]; r.parts = {}; PARTS.forEach(function (p, k) { r.parts[p.id] = parts[k][i]; }); });
    return rows;
  }

  // Ưu tiên 0–100: giữa các mã cùng có điểm mua thì xem mã nào trước (đo ở mode=exit&what=port&money=10..12). Trung bình bốn thứ hạng so với mọi mã đủ điều kiện
  // của phiên: ngành có nhiều mã từ 80 điểm (hot), chưa chạy xa đáy 60 phiên (lo60 thấp), khối lượng đang nở (vstd cao), điểm phiên trước cao.
  function prioRows(rows) {
    const sec = {};
    rows.forEach(function (r) { if (!r.sector) return; const s = sec[r.sector] || (sec[r.sector] = [0, 0]); s[0]++; if (r.score >= RULE.top) s[1]++; });
    rows.forEach(function (r) { const s = r.sector && sec[r.sector]; r.f.hot = s && s[0] >= 3 ? s[1] / s[0] : NaN; });
    const h = rankOf(rows.map(function (r) { return r.f.hot; })), l = rankOf(rows.map(function (r) { return r.f.lo60; })), v = rankOf(rows.map(function (r) { return r.f.vstd; }));
    rows.forEach(function (r, i) { const q = [h[i] + 0.5, 0.5 - l[i], v[i] + 0.5, r.prev == null ? 0.5 : r.prev / 100]; r.prioParts = q; r.prio = Math.round((q[0] + q[1] + q[2] + q[3]) * 25); });
    return rows;
  }

  // Chấm mọi phiên trong `sessions` phiên cuối. data: { symbols, bars }. Trả về { days: [ngày VN tăng dần], at: Map(ngày → Map(mã → dòng)) };
  // dòng: { symbol, sector, i (vị trí nến), time, f, score, parts, prev (điểm phiên trước | null), kind }.
  function panel(data, sectorOf, opts) {
    const o = Object.assign({ sessions: 2 }, opts || {});
    const at = new Map();
    data.symbols.forEach(function (s) {
      const b = data.bars[s];
      if (!b || b.length < RULE.need) return;
      const x = series(b, { from: b.length - o.sessions - 1, minAvgValue: o.minAvgValue || RULE.minAvgValue });
      for (let i = Math.max(RULE.need - 1, b.length - o.sessions); i < b.length; i++) {
        if (!x.ok[i]) continue;
        const f = {}; Object.keys(x).forEach(function (k) { if (k !== 'n' && k !== 'ok') f[k] = x[k][i]; });
        const d = vnDay(b[i].time);
        if (!at.has(d)) at.set(d, []);
        at.get(d).push({ symbol: s, sector: (sectorOf && sectorOf(s)) || '', i: i, time: b[i].time, f: f });
      }
    });
    const days = Array.from(at.keys()).sort(function (p, q) { return p - q; });
    const out = new Map(), last = new Map(); // last: dòng gần nhất của từng mã (mã nghỉ giao dịch vài phiên vẫn nối đúng)
    days.forEach(function (d) {
      const m = new Map();
      scoreRows(at.get(d)).forEach(function (r) {
        const p = last.get(r.symbol);
        r.prev = p && p.i === r.i - 1 ? p.score : null;
        r.kind = kindOf(r);
        m.set(r.symbol, r);
      });
      prioRows(at.get(d));
      m.forEach(function (r, s) { last.set(s, r); });
      out.set(d, m);
    });
    return { days: days, at: out };
  }

  // Điểm từng phiên của cả rổ trong thời gian dài (backtest của Quant): data { bars, symbols }, opts { from: giây, minAvgValue, prio: {} (truyền vào thì ghi thêm độ ưu tiên từng phiên) }.
  // → { mã: Float64Array cùng độ dài với nến } (NaN = phiên đó không chấm: thiếu lịch sử hoặc GTGD TB 20 phiên dưới mức). Chỉ dùng số liệu đến hết phiên được chấm.
  function scoreHistory(data, sectorOf, opts) {
    const o = Object.assign({ from: 0 }, opts || {}), keys = Object.keys(WEIGHTS).filter(function (k) { return k !== 'sec5'; }).concat('r5');
    const at = new Map(), ser = {}, out = {};
    data.symbols.forEach(function (s) {
      const b = data.bars[s]; if (!b) return;
      out[s] = new Float64Array(b.length).fill(NaN);
      if (b.length < RULE.need) return;
      let from = RULE.need - 1; while (from < b.length && b[from].time < o.from) from++;
      const x = series(b, { from: from, minAvgValue: o.minAvgValue || RULE.minAvgValue }), keep = {}; let any = false;
      for (let i = from; i < b.length; i++) if (x.ok[i]) { const d = vnDay(b[i].time); if (!at.has(d)) at.set(d, []); at.get(d).push([s, i]); any = true; }
      if (any) { keys.forEach(function (k) { keep[k] = x[k]; }); ser[s] = keep; }
    });
    Array.from(at.keys()).sort(function (p, q) { return p - q; }).forEach(function (day) {
      const list = at.get(day);
      if (list.length < 5) return;
      const rows = list.map(function (e) { const x = ser[e[0]], f = {}; keys.forEach(function (k) { f[k] = x[k][e[1]]; }); return { symbol: e[0], sector: (sectorOf && sectorOf(e[0])) || '', i: e[1], f: f }; });
      scoreRows(rows).forEach(function (r) { out[r.symbol][r.i] = r.score; const p = r.i ? out[r.symbol][r.i - 1] : NaN; r.prev = isNaN(p) ? null : p; });
      if (o.prio) prioRows(rows).forEach(function (r) { (o.prio[r.symbol] || (o.prio[r.symbol] = new Float64Array(out[r.symbol].length).fill(NaN)))[r.i] = r.prio; });
    });
    return out;
  }

  // Loại điểm mua của một dòng đã chấm:
  //   'retest' vượt đỉnh 20 phiên cách đây 1–5 phiên, nay lùi lại chưa quá 6%, điểm ≥ 80 (điểm mua chính);
  //   'brk'    vượt đỉnh 20 phiên ngay phiên này, điểm ≥ 80 (điểm mua thứ hai, bán theo SELL thì ngang 'retest');
  //   'base'   vượt đỉnh ngay phiên này, phiên trước điểm ≥ 80 nhưng phiên này tụt dưới 80 (theo dõi, chờ lùi lại);
  //   'near'   điểm ≥ 80, cách đỉnh 20 phiên ≤ 3%, chưa vượt (theo dõi);
  //   'chase'  nổ khối lượng vượt đỉnh nhưng phiên trước điểm < 50 (đừng đuổi); 'avoid' điểm < 10; null còn lại.
  function kindOf(r, opts) {
    const o = Object.assign({}, RULE, opts || {}), f = r.f;
    if (f.brk20 > 0) {
      if (r.score >= o.top) return 'brk';
      if (r.prev != null && r.prev >= o.top) return 'base';
      if (r.prev != null && r.prev < o.chaseTop && f.vr1 >= o.chaseVol) return 'chase';
      return r.score < o.avoid ? 'avoid' : null;
    }
    if (r.score >= o.top) {
      if (f.sb >= 1 && f.sb <= o.retestMax && f.brk20 >= o.retestDrop) return 'retest';
      if (f.brk20 >= o.nearDrop) return 'near';
      return null;
    }
    return r.score < o.avoid ? 'avoid' : null;
  }

  // ---------- Kết quả đo trên giá thật (tests/strategy-audit.html?mode=edge, chạy 25/12/2026) ----------
  // % hơn mức chung của rổ đủ thanh khoản sau 5 / 10 / 20 phiên, mua giá mở cửa phiên sau, CHƯA trừ phí (~0,6% một vòng mua bán).
  // a = 2014–2021, b = 2022–12/2026, years = số năm hơn mức chung sau 10 phiên / 13 năm, n = số lượt. weak: chưa đủ chắc.
  const FACTS = {
    retest: { a: [0.45, 0.87, 1.58], b: [0.53, 1.17, 1.81], years: 13, n: 20128 },
    brk: { a: [0.31, 1.01, 1.76], b: [0.10, 0.63, 1.35], years: 12, n: 7085 },
    base: { a: [0.35, 0.74, 1.01], b: [0.07, 0.69, 1.19], years: 10, n: 2380 },
    near: { a: [0.34, 0.51, 0.97], b: [0.43, 0.75, 1.20], years: 10, n: 23600 },
    squeeze: { a: [0.45, 0.71, 1.04], b: [0.53, 0.98, 1.70], years: 12, n: 9273 },
    pullback: { a: [0.14, 0.35, 1.13], b: [0.87, 1.32, 2.04], years: 11, n: 2412 },
    flatTop: { a: [0.24, 0.34, 0.79], b: [0.47, 0.65, 0.81], years: 10, n: 3765 },
    quietFlow: { a: [0.30, 0.14, 0.11], b: [0.06, 0.53, 1.46], years: 10, n: 1093, weak: true },
    chase: { a: [-0.16, 0.09, 0.27], b: [-0.56, -0.63, -0.83], years: 5, n: 8784 },
    avoid: { a: [-0.99, -1.57, -2.47], b: [-0.83, -1.32, -1.85], years: 0, n: 49637 },
    old: { a: [-0.46, -0.33, -0.03], b: [-0.42, -0.33, -0.15], years: 2, n: 15157 }, // luật cũ của tab Hôm nay (nổ khối lượng, vượt đỉnh)
  };
  const FACT_YEARS = 13;
  const DECILES = [ // điểm 0–9, 10–19 … 90–100: % hơn mức chung sau 10 phiên [2014–2021, 2022–2026]
    [-1.55, -1.32], [-0.42, -0.53], [-0.04, -0.39], [0.08, -0.17], [0.35, 0.06], [0.32, 0.15], [0.39, 0.33], [0.38, 0.53], [0.37, 0.71], [0.59, 0.85]];

  // Lãi thật mỗi lệnh (%) sau trượt giá 0,1%, phí và thuế, giữ 3 / 5 / 10 / 20 phiên rồi bán (tests/strategy-audit.html?mode=dip, chạy 25/12/2026): a = 2014–2021, b = 2022–12/2026.
  const HOLD = { sessions: [3, 5, 10, 20], retest: { a: [-0.09, 0.06, 0.98, 2.11], b: [-0.65, -0.56, -0.32, -0.37] }, brk: { a: [-0.18, 0.11, 0.98, 2.28], b: [-0.99, -0.98, -0.75, -0.43] } };
  // Phép thử không nhìn trước (mode=wf): mỗi năm 2018–2026 chỉ học trọng số và luật từ các năm trước. ex / net = hơn mức chung / lãi thật sau phí từ 2022 sau 10 phiên.
  const WALK = { years: 9, hit: 9, ex: 0.93, net: -0.68 };
  // Bản trước bỏ mã Kiểm lại mở cửa cao hơn 0,5%. Đo lại 26/12/2026 (mode=intra&step=skip; money=5&px=avg&seeds=24) thì bỏ hay không bỏ như nhau: khớp giá trung bình phiên, bỏ nhóm để sau, từ 2022 lãi 7,6% mỗi năm khi mua mọi mức mở cửa, 8,3% khi bỏ,
  // riêng mã mở cao trên 0,5% vẫn 8,0%; biên may rủi 2 đến 15%. Phần kém cũ là do mua đúng giá mở cửa của ít lệnh đầu phiên, nên chỉ cần đợi (OPEN, openText).

  // Độ ưu tiên giữa các điểm mua (prioRows, đo ở mode=exit&what=port&money=12, chạy 26/12/2026): danh mục 10 mã bán theo SELL, [lãi %/năm từ 2014, từ 2022, lần thấp nhất, cao nhất từ 2022].
  // Trên mức cut thì cao hơn nữa không tốt thêm, nên chỉ chia hai nhóm. Chọn trọng số chỉ từ các năm trước (money=11) thì nhóm cao vẫn hơn nhóm thấp 8/10 năm.
  const LIVE = Date.UTC(2026, 11, 26) / 1000 - VN; // luật mua, bán, để sau chốt xong đêm 25/12/2026: điểm mua báo từ phiên sau đó mới là kết quả ngoài dữ liệu đã dùng để chọn luật
  const PRIO = { cut: 50, hi: [22.1, 8.0, 1.9, 12.0], lo: [8.6, -4.1, -5.8, -2.3], wf: [8, 10] };
  function later(r) { return r.prio != null && r.prio < PRIO.cut; }
  // Vì sao để sau / nên xem trước: các phần thấp (hoặc cao) nhất của prio, tối đa 2.
  function prioWhy(r) {
    const q = r.prioParts; if (!q) return []; const lo = later(r);
    const T = lo ? ['ngành ít mã khỏe', 'đã tăng xa đáy 60 phiên', 'khối lượng chưa nở', 'phiên trước điểm còn thấp'] : ['ngành có nhiều mã khỏe', 'chưa chạy xa đáy 60 phiên', 'khối lượng đang nở', 'phiên trước điểm đã cao'];
    return [0, 1, 2, 3].filter(function (k) { return lo ? q[k] < 0.4 : q[k] > 0.6; }).sort(function (a, b) { return lo ? q[a] - q[b] : q[b] - q[a]; }).slice(0, 2).map(function (k) { return T[k]; });
  }

  const KINDS = {
    retest: { label: 'Kiểm lại sau vượt đỉnh', short: 'Kiểm lại', desc: 'Mã êm và gần đỉnh hơn số đông (điểm từ 80), vừa vượt đỉnh 20 phiên cách đây 1 đến 5 phiên, nay giá lùi lại chưa quá 6% dưới đỉnh. Người mua đuổi đã chốt bớt, giá chưa gãy.' },
    brk: { label: 'Vượt đỉnh ở mã điểm cao', short: 'Vượt đỉnh', desc: 'Giá vượt đỉnh 20 phiên ngay phiên này và mã vẫn êm, sát đỉnh hơn số đông (điểm từ 80). Cũng là vượt đỉnh nhưng ở mã dưới 70 điểm thì lỗ nặng khi đo từ 2014.' },
    cheap: { label: 'Mạnh, rẻ, lãi quý tăng tốc', short: 'Rẻ, lãi tăng tốc', desc: 'Mã êm, điểm từ 80, cách đỉnh 20 phiên không quá 5%, lãi quý mới nhất tăng nhanh hơn quý trước và P/E rẻ hơn mức giữa thị trường. Không cần chờ vượt đỉnh.' },
    base: { label: 'Vượt đỉnh nhưng điểm tụt dưới 80', short: 'Vượt đỉnh, điểm hụt', desc: 'Giá vượt đỉnh 20 phiên, phiên trước điểm từ 80 nhưng phiên này tăng nóng nên điểm tụt dưới 80. Chờ giá lùi lại trong 1 đến 5 phiên sau.' },
    near: { label: 'Sát đỉnh, chờ vượt', short: 'Sát đỉnh', desc: 'Mã êm, điểm từ 80, giá cách đỉnh 20 phiên không quá 3% nhưng chưa vượt.' },
    chase: { label: 'Đừng đuổi', short: 'Đừng đuổi', desc: 'Nổ khối lượng vượt đỉnh nhưng trước đó mã biến động mạnh hoặc còn xa đỉnh 1 năm (điểm phiên trước dưới 50).' },
    avoid: { label: 'Nhóm kém nhất', short: 'Nên tránh', desc: 'Điểm dưới 10: xa đỉnh, dao động mạnh, khối lượng thất thường.' },
  };

  const f1 = function (x) { return (Math.round(Math.abs(x) * 10) / 10).toFixed(1).replace('.', ','); };
  const pc = function (x) { return f1(x * 100) + '%'; };

  // Lý do ngắn cho một dòng đã chấm (số thật của mã, không có mức giá mua / cắt lỗ / mục tiêu).
  function reasons(r) {
    const f = r.f, out = [];
    if (f.brk20 > 0) out.push('Vượt đỉnh 20 phiên' + (r.prev != null ? ' (điểm phiên trước ' + r.prev + ')' : ''));
    else if (f.sb >= 1 && f.sb <= RULE.retestMax) out.push('Vượt đỉnh 20 phiên ' + (f.sb === 1 ? 'hôm trước' : f.sb + ' phiên trước') + ', nay ' + (f.brk20 > -0.003 ? 'giữ sát đỉnh' : 'lùi ' + pc(f.brk20) + ' dưới đỉnh'));
    else out.push('Cách đỉnh 20 phiên ' + pc(f.brk20));
    out.push(f.hi250 >= 0.999 ? 'Đang ở đỉnh 1 năm' : 'Cách đỉnh 1 năm ' + pc(1 - f.hi250));
    out.push('Dao động ngày ' + pc(f.atr));
    if (f.vr5 < 0.8) out.push('KL 5 phiên bằng ' + Math.round(f.vr5 * 100) + '% TB 50 phiên');
    else if (f.vr1 >= 1.5) out.push('KL phiên gấp ' + f1(f.vr1) + ' lần TB 20 phiên');
    if (r.kind === 'cheap' && VST.earnings) { const x = VST.earnings.info(r.symbol), y = VST.peRank && VST.peRank.info(r.symbol); if (x && x.g != null) out.push('Lãi quý tăng ' + (x.g > 9.99 ? 'hơn 10 lần' : Math.round(x.g * 100) + '%')); if (y) out.push('P/E ' + f1(y.pe)); }
    if (r.sector && f.sec5 >= 0.015) out.push('Nhóm ' + r.sector + ' tăng ' + pc(f.sec5) + ' trong 5 phiên');
    return out;
  }

  // Điểm mua: 'retest' và, từ 26/12/2026, 'brk' (vượt đỉnh khi điểm vẫn từ 80): bán theo điểm (SELL) thì hai loại ngang nhau; bán sau 3 đến 20 phiên thì cả hai đều lỗ từ 2022.
  // 'cheap' (từ 26/12/2026) chỉ có ở phiên mới nhất (latest) vì cần lợi nhuận quý và P/E hiện tại (VST.earnings.best); các phiên trước thì markCheap gắn thêm theo số đã công bố lúc đó.
  function isBuy(kind) { return kind === 'retest' || kind === 'brk' || kind === 'cheap'; }
  // Đang thử: 'cheap' chọn trên chính số liệu đã đo và chưa hơn rõ hai điểm mua kia (xem CHEAP), nên luôn liệt kê riêng, sau các điểm mua kia, không vào "Nên xem trước". Bỏ chữ "đang thử" khi sổ điểm mua sau 26/12/2026 (E.LIVE) có đủ lượt và hơn cả rổ.
  function trial(r) { return !!r && r.kind === 'cheap'; }
  // Giới hạn số mã cùng ngành (best=7, luật mua đang dùng, 16 lần bốc), danh mục 10 mã: tối đa n mã mỗi ngành (0 = không giới hạn) → [% mỗi năm từ 2014, từ 2022, lần sụt sâu nhất từ 2022]. Nắm 5 mã cũng vậy.
  const SECCAP = { 0: [25.3, 9.2, 21], 1: [17.8, 3.4, 20], 2: [22.7, 8.7, 18], 3: [24.7, 9.9, 20], 4: [25.0, 9.0, 21] };
  const secText = 'Nắm nhiều mã cùng ngành thì không sao: danh mục 10 mã, giới hạn 2 đến 4 mã mỗi ngành hay không giới hạn đều lãi khoảng 9 đến 10% mỗi năm từ 2022 và có lúc sụt khoảng 20%. Bắt buộc mỗi ngành một mã thì chỉ còn 3,4%, vì các ngành khỏe thường có vài mã báo cùng lúc.';
  // Mua ngay trong phiên lúc giá vừa vượt đỉnh 20 phiên (money=28, từng lệnh sau phí, bán theo SELL): lãi TB mỗi lệnh, % [2014–2021, từ 2022].
  // cross: mua lúc vượt, mã từ 80 điểm cách đỉnh dưới 3%; close: đợi cuối phiên, chỉ mua khi còn trên đỉnh; fail: các lần vượt rồi cuối phiên tụt lại dưới đỉnh (44% số lần); low, lowFail: như cross, fail ở mã dưới 50 điểm.
  const CROSS = { hold: 56, cross: [3.29, 0.25], close: [3.55, 0.41], fail: [1.88, -1.26], low: [0.11, -0.96], lowFail: [-2.23, -2.70] };
  // Nến 15 phút 26/06–25/12/2026 (mode=intra&step=run, 177 mã, 894 lần vượt đỉnh trong phiên, 221 lần ở mã từ 80 điểm), % số lần cuối phiên còn trên đỉnh:
  // hold: 14:15 còn trên đỉnh [mọi mã, từ 80 điểm]; back: 14:15 đã tụt mà cuối phiên lên lại; early, late: vượt trước 10 giờ, từ 13 đến 14 giờ; vol: theo nhịp khối lượng lúc vượt so với bình thường [dưới 1,3 lần, 1,3–2,5, từ 2,5]: gần như không khác.
  // Kiểm lần hai (old=1): 220 lần ở 25 ngày lẻ 2022–2025 và hai nửa của đoạn trên đều cho 85–92% giữ được, 12–17% lên lại; mã từ 80 điểm, giữ 5 phiên sau phí: mua lúc vượt −0,2 | −1,1 | −1,1%, đợi 14:15 còn trên đỉnh mới mua 0,5 | 0,0 | −0,8%.
  const CROSS15 = { hold: [86, 83], back: [13, 19], early: [42, 45], late: [58, 65], vol: [48, 49, 51] };
  const cross15Text = 'Kiểm bằng nến 15 phút nửa cuối năm 2026, 894 lần vượt đỉnh: 14 giờ 15 còn trên đỉnh thì ' + CROSS15.hold[0] + '% số lần giữ được tới cuối phiên, đã tụt xuống thì chỉ ' + CROSS15.back[0] + '% lên lại. Vượt trước 10 giờ chỉ ' + CROSS15.early[0] + '% số lần giữ được. Khối lượng lớn lúc vượt không giúp phân biệt.';
  // Phiên sau điểm mua, giá từ mở cửa tới đóng cửa theo mức mở cửa so với giá đóng cửa phiên báo (mode=intra&step=gap, nến ngày): [TB 2014–2021, TB từ 2022, % số lần đóng cửa thấp hơn mở cửa từ 2022]. up1: cao hơn 1–2%, up2: cao hơn 2%; dn1: thấp hơn 1–2%, dn2: thấp hơn 2%.
  // Mọi mã từ 80 điểm cũng vậy ở cả hai giai đoạn. Mở cửa trong 1%: nến 15 phút nửa cuối 2026 (540 lần) giá từ 10 giờ 30 đến 13 giờ 30 rẻ hơn mở cửa khoảng 0,2%, tới đóng cửa thì hết.
  const OPEN = { wait: 0.01, up1: [-0.29, -0.67, 65], up2: [-0.73, -1.21, 59], dn1: [0.80, 0.47, 36], dn2: [1.80, 1.14, 34] };
  // Nến 15 phút nửa cuối 2026 (step=open15, 19.706 phiên-mã): giá mở cửa lệch trên 1% phần lớn chỉ là ít lệnh đầu phiên, 15 phút đầu đã kéo lại 0,3 đến 1,5%; sau đó mã từ 80 điểm mở cao không giảm thêm (−0,1%, t 0), mở thấp còn lên 0,4% (t 3,6). Đừng dùng số từ giá mở cửa ở trên như lãi mua được thật (step=dip15).
  const openText = 'Giá mở cửa lệch trên 1% thường chỉ do ít lệnh đầu phiên và kéo lại ngay trong 15 phút đầu. Mở cao thì đợi sau 9 giờ 30 hãy mua, không cần đợi tới cuối phiên. Mở thấp thì mua sớm: tới cuối phiên trung bình còn lên thêm khoảng 0,4%.';
  // Bán: mã vừa rơi dưới 70 điểm, phiên sau (mode=intra&step=sell, 11.427 lần từ 2022): mở cửa cao hơn 1% thì tới đóng cửa mất thêm 0,8%, thấp hơn 1% thì lấy lại 1,2%; cùng chiều ở 2014–2021. Mở cửa trong 1% thì sớm muộn như nhau (−0,1%).
  // Nhưng phần kéo lại nằm gọn trong 15 phút đầu (step=open15: sau 9:30 còn −0,1 đến 0,1%), nên không phải đợi tới cuối phiên.
  const openSellText = 'Mở cửa cao hơn 1% thì bán ngay, mở cửa thấp hơn 1% thì đợi sau 9 giờ 30 rồi bán, vì giá mở cửa lệch xa thường kéo lại trong 15 phút đầu. Đợi thêm tới cuối phiên không lợi hơn.';
  const crossText = 'Đừng mua ngay lúc giá vừa vượt đỉnh trong phiên: ở mã từ 80 điểm, 44% số lần cuối phiên giá tụt lại dưới đỉnh, từ 2022 các lần đó lỗ trung bình 1,3%. Đợi khoảng 14 giờ 15 trở đi, còn trên đỉnh mới mua thì kết quả không kém.';
  // Các luật lọc điểm mua, thử không nhìn trước (best=6, từ 2014, 16 lần bốc): mỗi năm chọn có hay không dùng luật từ lãi gộp các năm trước, % mỗi năm từ 2022.
  // none: mọi điểm mua; now: bỏ để sau, mã đắt mà lãi chưa tăng tốc, mã lãi quý giảm trên 20% (từ 2021 năm nào cũng được chọn); late: chỉ bỏ để sau; acc: chỉ mua mã lãi quý tăng tốc, tới 2024 mới được chọn nên chỉ dùng để xếp thứ tự.
  const WFRULE = { none: 6.5, late: 7.3, poor: 10.2, drop: 7.9, now: 9.6, acc: 7.6 };
  // Đo từ 2018 (P/E chỉ có từ cuối 2017), danh mục 10 mã, bán theo SELL, 16 lần bốc (money=26&val=3&earn=2&best=1…5): % mỗi năm từ 2022 [trung bình, thấp nhất, cao nhất].
  // port: chỉ nhóm này lúc chưa có hai điểm mua kia; mix: hai điểm mua kia (bỏ mã đắt mà lãi chưa tăng tốc) cộng nhóm này; two: chỉ hai điểm mua kia, cũng bỏ mã đó. mix hơn two trong biên may rủi.
  // lot: từng lệnh sau phí hơn cả rổ, % [2018–2021, từ 2022], lot2: hai điểm mua kia. q26: bốn quý năm 2026, từng lệnh hơn rổ. VN-Index trên hay dưới MA50, MA100, MA200 đều không đổi kết luận (best=4).
  // walk: mỗi năm chỉ học từ các năm trước (best=5) [được chọn giữa hai luật, chỉ hai điểm mua kia, luôn thêm nhóm này].
  const CHEAP = { gap: 0.05, port: [11.7, 10.1, 12.9], dd: 20, nobank: 9.9, other: 1.9, mix: [12.7, 8.7, 17.1], two: [9.8, 3.5, 14.7], lot: [0.12, 1.84], lot2: [0.76, 1.71], q26: [-1.99, 2.45, -0.55, -1.13], walk: [11.0, 10.2, 13.1] };
  const cheapText = 'Chưa đủ chắc nên để riêng. Từng lệnh sau phí, từ 2022 nhóm này hơn cả rổ 1,8%, ngang Kiểm lại và Vượt đỉnh (1,7%); 2018 đến 2021 gần như không hơn (0,1%); 3 trong 4 quý năm 2026 còn kém cả rổ. Thử kiểu không nhìn trước, mỗi năm chỉ học từ các năm trước, có thêm nhóm này lãi 11,0% mỗi năm từ 2022, không thêm 10,2%: chênh lệch nằm trong biên may rủi.';
  function cheapRow(r, test) {
    const X = VST.earnings, best = test || (X && X.best); if (!r || isBuy(r.kind) || r.kind === 'chase' || r.kind === 'avoid' || !(r.score >= RULE.top) || !(r.f.brk20 >= -CHEAP.gap) || !best || !best(r.symbol, r.time)) return r;
    return Object.assign({}, r, { kind: 'cheap', was: r.kind, prio: null, prioParts: null });
  }

  // Gắn 'cheap' cho các phiên trước phiên cuối của pn (sửa tại chỗ), để ledger, openCheck, recent tính cả điểm mua này. test(mã, giây) → lúc đó vừa rẻ vừa lãi quý tăng nhanh dần (mặc định bestOn). Gọi sau story vì số đo STORY chỉ có hai điểm mua theo giá.
  const bestOn = function (s, t) { const X = VST.earnings, P = VST.peRank; return !!X && !!P && X.accOn(s, t) === true && P.cheapOn(s, t) === true; };
  const pastKind = function (r) { return cheapRow(r, bestOn).kind; }; // loại điểm mua của một dòng ở phiên trước, không sửa pn (cần peRank.past đã tải)
  function markCheap(pn, test) {
    let n = 0; pn.days.slice(0, -1).forEach(function (d) { const m = pn.at.get(d); m.forEach(function (r, s) { const x = cheapRow(r, test || bestOn); if (x !== r) { m.set(s, x); n++; } }); });
    return n;
  }

  // Dòng của phiên mới nhất cho từng mã. waiting(mã, nến, t): mã đang nghỉ chuyển sàn vẫn lấy phiên cuối của nó.
  function latest(pn, data, waiting) {
    const d = pn.days[pn.days.length - 1], out = new Map(pn.at.get(d) || []);
    if (waiting) {
      let t = 0; out.forEach(function (r) { if (r.time > t) t = r.time; });
      pn.days.slice(-5, -1).reverse().forEach(function (q) {
        pn.at.get(q).forEach(function (r, s) { const b = data.bars[s]; if (!out.has(s) && b && r.i === b.length - 1 && waiting(s, b, t)) out.set(s, r); });
      });
    }
    out.forEach(function (r, s) { const x = cheapRow(r); if (x !== r) out.set(s, x); });
    return out;
  }

  // Danh sách cho tab Hôm nay: buy (retest và brk, mã nên xem trước rồi tới mã để sau, trong mỗi nhóm điểm cao trước), watch (sát trần, base, near), chase (nổ mạnh nhất trước), t, scanned.
  // rank(mã) (js/earnings.js): 0 nên xem trước, số lớn xem sau, xếp sau "để sau" và trước điểm.
  // ceil(dòng, nến): true = sát trần, không mua được → chuyển sang theo dõi.
  function picks(pn, data, opts) {
    const o = Object.assign({ max: 10, maxWatch: 5, maxChase: 8 }, opts || {}), rows = [];
    latest(pn, data, o.waiting).forEach(function (r) { rows.push(r); });
    const cmp = function (a, b) { return b.score - a.score || b.f.avgValue - a.f.avgValue || (a.symbol < b.symbol ? -1 : 1); };
    const rk = o.rank || function () { return 1; }, first = function (a, b) { return (later(a) ? 1 : 0) - (later(b) ? 1 : 0) || (trial(a) ? 1 : 0) - (trial(b) ? 1 : 0) || rk(a.symbol) - rk(b.symbol); };
    const isCeil = function (r) { return !!o.ceil && o.ceil(r, data.bars[r.symbol]); };
    const buyAll = rows.filter(function (r) { return isBuy(r.kind); });
    const base = rows.filter(function (r) { return r.kind === 'base'; }).sort(cmp);
    const stuck = buyAll.filter(isCeil), buy = buyAll.filter(function (r) { return stuck.indexOf(r) < 0; }).sort(function (a, b) { return first(a, b) || cmp(a, b); });
    const near = rows.filter(function (r) { return r.kind === 'near'; }).sort(function (a, b) { return first(a, b) || b.score - a.score || b.f.avgValue - a.f.avgValue; });
    const chase = rows.filter(function (r) { return r.kind === 'chase'; }).sort(function (a, b) { return b.f.vr1 - a.f.vr1; });
    let t = 0; rows.forEach(function (r) { if (r.time > t) t = r.time; });
    return { t: t, scanned: rows.length, buy: buy.slice(0, o.max), buyTotal: buy.length, watch: stuck.sort(cmp).map(function (r) { return Object.assign({ stuck: true }, r); }).concat(base, near).slice(0, o.maxWatch),
      watchTotal: near.length + base.length + stuck.length, chase: chase.slice(0, o.maxChase), chaseTotal: chase.length };
  }

  // Các phiên gần đây trong dữ liệu vừa tải: mua giá mở cửa phiên sau, giữ h phiên, so với trung bình mọi mã đủ điều kiện cùng ngày (chưa trừ phí).
  // tags(dòng) → [id]. Trả về { id: { n, ex (hơn mức chung), raw (lãi thô), win (tỷ lệ hơn mức chung) } }, có 'all' = mức chung.
  function recent(pn, data, h, tags) {
    const acc = {}, put = function (id, y, m) { const a = acc[id] || (acc[id] = { n: 0, ex: 0, raw: 0, win: 0 }); a.n++; a.ex += y - m; a.raw += y; if (y > m) a.win++; };
    pn.days.forEach(function (d) {
      const l = [];
      pn.at.get(d).forEach(function (r) {
        const b = data.bars[r.symbol], k = r.i + 1, m = r.i + h;
        if (!b || m >= b.length || !(b[k].open > 0)) return;
        const y = b[m].close / b[k].open - 1;
        if (Math.abs(y) < 0.6) l.push([r, y]);
      });
      if (l.length < 20) return;
      const mean = l.reduce(function (a, x) { return a + x[1]; }, 0) / l.length;
      l.forEach(function (x) { put('all', x[1], mean); tags(x[0]).forEach(function (id) { put(id, x[1], mean); }); });
    });
    Object.keys(acc).forEach(function (id) { const a = acc[id]; a.ex /= a.n; a.raw /= a.n; a.win /= a.n; });
    return acc;
  }

  // Một câu về kết quả đo nhiều năm: "13 năm qua hơn mức chung +1,0% sau 10 phiên, đúng 13/13 năm".
  function factText(id) {
    if (id === 'cheap') return 'từng lệnh sau phí hơn cả rổ ' + f1(CHEAP.lot[0]) + '% (2018–2021) và ' + f1(CHEAP.lot[1]) + '% (từ 2022), chưa đủ chắc';
    const x = FACTS[id]; if (!x) return '';
    const m = (x.a[1] + x.b[1]) / 2;
    return (m >= 0 ? 'hơn' : 'kém') + ' mức chung ' + f1(m) + '% sau 10 phiên, hơn ở ' + x.years + '/' + FACT_YEARS + ' năm' + (x.weak ? ', chưa đủ chắc' : '');
  }

  // Lãi thật theo số phiên giữ: "giữ 3 phiên −0,1% | −0,7%, …" → [{ n, a, b }] để trang tự trình bày.
  function holdRows(id) { const x = HOLD[id]; return x ? HOLD.sessions.map(function (n, i) { return { n: n, a: x.a[i], b: x.b[i] }; }) : []; }

  // Luật bán đo tốt nhất (tests/strategy-audit.html?mode=exit&what=port&money=4, chạy 26/12/2026): danh mục 10 mã, mỗi mã 1/10 vốn, đã trừ phí, thuế, trượt giá.
  // Mỗi số là trung bình 8 lần bốc mã ngẫu nhiên trong các điểm mua: [lãi %/năm từ 2014, từ 2022]; range = lần thấp nhất, cao nhất từ 2022.
  // Dòng đầu và range là bản đo lần hai: money=9&px=avg&seeds=24 (24 lần bốc, khớp giá trung bình phiên); bản đầu 8 lần bốc, giá mở cửa: 21,1 | 7,5 (3,9…10,5) và 20,0 | 6,5 (3,0…10,1). Các dòng giữ đúng số phiên vẫn là bản đầu.
  // Dòng đầu tính ở money=9: bán sớm nhất giá mở cửa T+3 vì hàng về chiều T+2 (bản trước cho bán ngay sáng T+2: 19,7 | 4,6 và 20,3 | 6,4). Chênh giữa hai bản vẫn trong biên may rủi.
  // any = mua bất kỳ mã đủ thanh khoản nào, giữ 33 phiên hoặc lỗ 7%; low = vượt đỉnh ở mã dưới 70 điểm, cùng luật bán. 25 cặp ngưỡng (điểm 30–70, lỗ 0–15%) đều lãi từ 2022.
  // wf: mỗi năm chỉ chọn cặp ngưỡng từ các năm trước (money=7), lãi %/năm 2022–2026.
  const SELL = { score: 70, loss: 0.07, wf: 6.8, win: 47, held: 30, dd: 28, ddLate: 15, any: [1.3, -14.6], low: [-16.6, -16.3],
    range: { retest: [0.5, 14.0], brk: [1.9, 11.0] },
    rows: [{ label: 'Điểm dưới 70 hoặc lỗ 7%', retest: [21.5, 7.3], brk: [19.6, 6.0] }, { label: 'Giữ đúng 40 phiên', retest: [11.5, -0.9], brk: [12.0, -2.2] }, { label: 'Giữ đúng 20 phiên', retest: [14.3, 0.7], brk: [12.3, -6.7] },
      { label: 'Giữ đúng 10 phiên', retest: [6.3, -8.1], brk: [4.5, -12.5] }, { label: 'Giữ đúng 5 phiên', retest: [-10.0, -23.4], brk: [-8.6, -21.2] }, { label: 'Giữ đúng 3 phiên', retest: [-14.9, -27.5], brk: [-14.0, -25.2] }] };
  // Bốn tiêu chí của Mua gì ngày mai (VST.tomorrow.SETUPS), bán theo SELL (mode=exit&what=port&money=13, chạy 26/12/2026, px=avg&seeds=24), 24 lần bốc ngẫu nhiên, khớp giá trung bình phiên.
  // top = mã từ 80 điểm, mid = mã 50–79 điểm (vì kém nên tab không hiện nữa): [lãi %/năm từ 2014, từ 2022, thấp nhất, cao nhất từ 2022].
  const SETUP_SELL = { squeeze: { top: [10.4, 5.8, 2.5, 10.4], mid: [3.0, 3.7, 1.0, 5.7] }, flatTop: { top: [9.4, 6.2, 5.0, 6.9], mid: [1.0, -0.2, -0.3, -0.2] },
    pullback: { top: [8.3, 2.9, -0.8, 5.7], mid: [-2.3, -10.1, -13.0, -7.1] }, quietFlow: { top: [6.6, 1.4, 0.7, 2.3], mid: [-1.1, -8.6, -9.5, -7.6] } };
  // → [từ 2014, từ 2022, thấp nhất, cao nhất] của một nhóm mã báo mua khi bán theo SELL | null
  function soldOf(id) { const r = SELL.rows[0]; return id === 'cheap' ? [null].concat(CHEAP.port) : SETUP_SELL[id] ? SETUP_SELL[id].top : SELL.range[id] ? r[id].concat(SELL.range[id]) : null; }
  // Lãi lỗ của mã đang nắm so với giá vốn, tính cả cổ tức. p: vị thế trong Nhật ký lệnh (rows: các dòng của vị thế, journal-holds.js gắn vào); bars: nến ĐÃ điều chỉnh cổ tức, chia tách.
  // Sổ có dòng cổ tức tiền thì cộng số đã nhận; sổ chưa ghi cổ tức, cổ phiếu thưởng thì giá mua ghi trong sổ cao hơn hẳn đỉnh phiên mua (trên 1,5%) là dấu hiệu nến đã
  // điều chỉnh sau đó → kéo giá mua về đỉnh phiên ấy. Không làm vậy thì phiên chốt quyền báo nhầm "lỗ hơn 7%". → { pnl, adj: đã chỉnh giá vốn } | null
  function holdPnl(p, bars) {
    if (!p || !(p.avgFee > 0) || !bars || !bars.length) return null;
    const l = p.rows || [], now = bars[bars.length - 1].close, div = l.reduce(function (t, f) { return t + (f.side === 'D' ? f.price * 0.95 : 0); }, 0); // cổ tức tiền sau thuế 5%, nghìn đồng mỗi cổ phiếu
    if (div > 0) return { pnl: (now + div) / p.avgFee - 1, adj: false };
    let k = 1, q = 0, w = 0;
    if (!l.some(function (f) { return f.side === 'D' || f.side === 'X'; })) {
      l.forEach(function (f) {
        if (f.side !== 'B' || !(f.price > 0) || !(f.qty > 0)) return;
        const d = Math.floor(Date.parse(f.date + 'T00:00:00Z') / 86400000); let b = null;
        for (let i = bars.length - 1; i >= 0; i--) { const t = vnDay(bars[i].time); if (t <= d) { if (t === d) b = bars[i]; break; } }
        const v = f.price * f.qty; q += v; w += v * (b && b.high > 0 && f.price > b.high * 1.015 ? b.high / f.price : 1);
      });
      if (q > 0) k = w / q;
    }
    return { pnl: now / (p.avgFee * k) - 1, adj: k < 0.99 };
  }

  // Mã đang nắm: điểm phiên gần nhất (null = không chấm được) và lãi lỗ so với giá vốn → { sell, why }.
  function sellCheck(score, pnl) {
    const w = [];
    if (score != null && score < SELL.score) w.push('điểm ' + score + ', dưới ' + SELL.score);
    if (pnl != null && pnl < -SELL.loss) w.push('lỗ ' + (-pnl * 100).toFixed(1).replace('.', ',') + '% so với giá vốn');
    return { sell: w.length > 0, why: w.join('; ') };
  }
  // Ngày đang nắm một điểm mua (mode=exit&what=port&money=19, chạy 26/12/2026): [chạm luật bán trong 5 phiên %, lãi còn lại % tới lúc bán], từ 2022.
  // Trước 2022 cùng chiều: 70–74 điểm 61 | 1,4; lỗ trên 5% 64 | 1,3; từ 90 điểm 11 | 8,9; mọi ngày 23 | 6,6.
  const LEFT = { s70: [59, 0.6], loss5: [60, -0.4], s90: [9, 4.3], all: [20, 3.3] };
  // Danh mục 10 mã đã đầy mà có điểm mua mới (mode=exit&what=port&money=20, chạy 26/12/2026), bán bớt để đổi: [% mỗi năm từ 2014, từ 2022]. 5 mã cũng cùng chiều.
  const SWAP = { none: [21.4, 6.8], weak: [21.2, 5.8], s90: [12.3, -4.3], win10: [15.1, 0.0], any: [-0.3, -17.5] }; // seeds=24
  // Chỉ mua khi các điểm mua đã bán xong trong 40 phiên trước lãi (good) hoặc lỗ (bad) trung bình (money=21, chạy 26/12/2026): [% mỗi năm từ 2014, từ 2022]. 20 và 60 phiên cũng không cho thấy nên nghỉ.
  const STREAK = { good: [19.4, 6.7], bad: [10.0, 6.5] };
  // Luật bán theo điểm cộng thêm mức chốt lời cố định (mode=exit&what=port&money=22, chạy 26/12/2026): [% mỗi năm từ 2014, từ 2022]. Mức cắt lỗ 3 đến 15% hay không cắt đều trong 5,1 đến 7,3 từ 2022, chỉ khác nhau cỡ may rủi.
  const TAKE = { none: [21.4, 6.8], t40: [22.2, 6.9], t20: [19.2, 5.5], t10: [15.7, 2.1], t6: [12.3, -1.4], t6s3: [7.7, -7.4], trail7: [18.6, 0.7], trail10: [20.5, 4.1] }; // seeds=24
  const takeText = 'Đừng chốt lời sớm: danh mục thử từ 2022 lãi 6,8% mỗi năm khi bán theo điểm; thêm mức chốt lời 10% thì còn 2,1%, chốt 6% thì lỗ 1,4%, chốt 6% kèm cắt lỗ 3% thì lỗ 7,4%. Cắt lỗ ở mức nào từ 3 đến 15% gần như ngang nhau.';
  // Số mã nên nắm (money=23, 24 lần bốc): [lãi % mỗi năm từ 2022, thấp nhất, cao nhất, sụt sâu nhất trung bình %, tệ nhất %]. Lãi chênh nhau trong mức may rủi, mức sụt thì khác rõ.
  const SLOTS = { 1: [10.5, -8.0, 36.2, 39, 66], 2: [10.1, -1.9, 25.0, 28, 43], 3: [9.2, -0.1, 19.9, 26, 42], 5: [8.0, -0.1, 15.1, 20, 33], 7: [7.1, 1.9, 15.7, 20, 26], 10: [6.8, 1.9, 12.0, 20, 24], 15: [6.3, 1.0, 10.2, 20, 24], 20: [4.6, 2.2, 6.6, 22, 26] };
  // Để so (cùng trang đo, chạy 26/12/2026): VN-Index từ cuối 2021 tới 25/12/2026 là 1.498,28 → 1.573,14, % mỗi năm chưa kể cổ tức và lần sụt sâu nhất.
  const INDEX = { cagr: 1.0, dd: 40 };
  const indexText = 'Danh mục thử 10 mã theo luật mua bán của web lãi trung bình ' + String(SLOTS[10][0]).replace('.', ',') + '% mỗi năm từ 2022 đến 25/12/2026, có lúc sụt ' + SLOTS[10][3] + '%. VN-Index cùng thời gian lên ' + INDEX.cagr.toFixed(1).replace('.', ',') + '% mỗi năm chưa kể cổ tức, có lúc sụt ' + INDEX.dd + '%.';
  const slotsText = 'Nên chia vốn cho 5 đến 10 mã: đo từ 2022, danh mục có lúc sụt trung bình 20%, còn dồn vào 1 mã thì sụt 39%, lần xấu nhất 66%. Lãi trung bình không chênh rõ.';
  // Mua một lần hay từng phần (money=24, seeds=24), danh mục 10 mã: [% mỗi năm từ 2014, từ 2022]. up5: nửa trước, đủ khi lãi 5% và điểm còn từ 80; dn3, dn5: nửa trước, đủ khi lỗ 3%, 5%.
  const PYR = { full: [21.4, 6.8], up3: [19.6, 7.3], up5: [19.0, 7.0], up10: [17.7, 6.8], dn3: [14.2, 4.5], dn5: [12.1, 4.0] };
  const pyrText = 'Mua đủ một lần hay mua nửa trước rồi mua đủ khi lãi 5% thì ngang nhau từ 2022 (6,8 và 7,0% mỗi năm). Đừng để dành tiền bình quân giá: mua nửa trước rồi mua đủ khi lỗ 3 đến 5% thì chỉ còn 4,0 đến 4,5%.';
  // Khối ngoại mua ròng 20 phiên ở điểm mua (money=25, từ 10/2018, VNDirect foreigns): hơn rổ sau 20 phiên [2018–2021, từ 2022] theo nhóm. Mua ròng mạnh lại là nhóm thấp nhất ở cả hai giai đoạn; cả danh mục: có mua ròng 6,8% mỗi năm từ 2022, không mua ròng 8,0%.
  const FOREIGN = { sell: [1.6, 1.9], none: [1.7, 1.6], buy: [0.9, 1.7], buyBig: [-0.9, 0.4] };
  const foreignText = 'Khối ngoại mua ròng không phải lý do để chọn: đo từ 10/2018, điểm mua có khối ngoại gom mạnh (trên 10% giá trị giao dịch 20 phiên) lại kém các điểm mua khác. Khuyến nghị mua của công ty chứng khoán cũng vậy: từ 2022, điểm mua ở mã có khuyến nghị mua trong 90 ngày lỗ trung bình 0,6% mỗi lệnh, mã không có báo cáo nào lãi 0,7%.';
  // Bỏ ngân hàng khỏi điểm mua (money=26, seeds=16): [từ 2014, từ 2022] của mọi điểm mua và phần còn lại. Từng lệnh từ 2022: ngân hàng +2,5%, mã khác −0,2%. Các nhóm khác (sàn, thị giá, thanh khoản, thứ trong tuần, tuổi niêm yết) không khác nhau đủ chắc nên không thêm luật.
  const NOBANK = { all: [21.6, 7.1], rest: [18.1, 4.1] };
  const nearSellText = 'Đo từ 2022, mã sắp chạm luật bán có ' + LEFT.s70[0] + '% số lần phải bán trong 5 phiên và tính tới lúc bán gần như không lãi thêm, còn mã từ 90 điểm trung bình lãi thêm ' + String(LEFT.s90[1]).replace('.', ',') + '%. Dù vậy bán sớm để đổi sang mã mới không lợi hơn: danh mục thử lãi 5,8% mỗi năm, còn đợi chạm luật mới bán lãi 6,8%.';
  // Còn giữ được nhưng sắp chạm luật bán (điểm 70–74 hoặc lỗ 5–7%) → câu ngắn | ''. Chỉ để ý sớm, chưa phải lúc bán.
  function sellNear(score, pnl) {
    if (sellCheck(score, pnl).sell) return '';
    const w = [];
    if (score != null && score < SELL.score + 5) w.push('điểm ' + score);
    if (pnl != null && pnl <= -(SELL.loss - 0.02)) w.push('lỗ ' + (-pnl * 100).toFixed(1).replace('.', ',') + '%');
    return w.join(', ');
  }

  // Điểm mua của phiên liền trước, xem giá mở cửa phiên cuối: { t, ok: [{ symbol, gap, now, score }], } (w: 1 = mở cao hơn OPEN.wait, đợi sau 9:30, -1 = mở thấp hơn, mua sớm). null khi phiên trước không có mã nào.
  function openCheck(pn, data) {
    const n = pn.days.length; if (n < 2) return null;
    const out = { t: 0, ok: [] };
    pn.at.get(pn.days[n - 2]).forEach(function (r) {
      const b = data.bars[r.symbol], k = r.i + 1;
      if (!isBuy(r.kind) || !b || k !== b.length - 1 || !(b[k].open > 0)) return;
      out.t = Math.max(out.t, r.time);
      const x = { symbol: r.symbol, score: r.score, kind: r.kind, prio: r.prio, gap: b[k].open / b[r.i].close - 1, now: b[k].close / b[k].open - 1 }; x.w = x.gap > OPEN.wait ? 1 : x.gap < -OPEN.wait ? -1 : 0;
      out.ok.push(x);
    });
    const cmp = function (a, b) { return b.score - a.score; }; out.ok.sort(cmp);
    return out.t ? out : null;
  }

  // Sổ điểm mua các phiên gần đây, tính lại từ giá: mỗi phiên lấy tối đa opts.top mã điểm mua (mã để sau xếp cuối, rồi điểm cao trước), mua giá mở cửa phiên sau, bán theo sellCheck (giá đóng cửa chạm luật thì bán giá mở cửa phiên kế, sớm nhất T+2).
  // Mã đang giữ thì không mua thêm; bỏ mã mở cửa ở trần. ret đã trừ phí 0,15% mua, 0,25% bán, trượt giá 0,1% mỗi chiều. mkt = trung bình các mã đủ điều kiện đi trong cùng thời gian.
  // → [{ symbol, sector, kind, t (phiên báo), days (số phiên giữ), ret, mkt, score (điểm nay | null), open, soon (đã chạm luật, chờ bán phiên sau), why, outT }], mới nhất trước.
  function ledger(pn, data, opts) {
    const o = Object.assign({ sessions: 60, top: 10 }, opts || {}), days = pn.days.slice(-o.sessions - 1), out = [], busy = {}, COST = (0.999 * 0.9975) / (1.001 * 1.0015);
    const idx = {}, at = {}; let lv = 1;
    pn.days.forEach(function (d) { // chỉ số rổ: trung bình % đổi mỗi phiên của các mã được chấm
      let s = 0, n = 0; pn.at.get(d).forEach(function (r) { if (Math.abs(r.f.r1) < 0.25) { s += r.f.r1; n++; } }); lv *= 1 + (n ? s / n : 0); idx[d] = lv;
    });
    const scoreOn = function (s, t) { const m = pn.at.get(vnDay(t)), r = m && m.get(s); return r ? r.score : null; };
    const sorted = function (d) { const l = []; pn.at.get(d).forEach(function (r) { if (isBuy(r.kind)) l.push(r); }); return l.sort(function (a, b) { return (later(a) ? 1 : 0) - (later(b) ? 1 : 0) || (trial(a) ? 1 : 0) - (trial(b) ? 1 : 0) || b.score - a.score || b.f.avgValue - a.f.avgValue || (a.symbol < b.symbol ? -1 : 1); }).slice(0, o.top); };
    days.forEach(function (d) {
      sorted(d).forEach(function (r) {
        const s = r.symbol, b = data.bars[s], k = r.i + 1;
        if (busy[s] >= k || !b || k >= b.length || !(b[k].open > 0)) return;
        const gap = b[k].open / b[r.i].close - 1;
        if (o.ceil && o.ceil(s, gap, b[k].time)) return;
        const x = { symbol: s, sector: r.sector, kind: r.kind, late: later(r), trial: trial(r), t: r.time, open: true, soon: false, why: '', outT: 0 }; let j = k, end = -1;
        for (j = k + 1; j < b.length; j++) {
          if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return; // chia tách chưa điều chỉnh
          if (j < k + 2) continue; // hàng về chiều T+2 nên sớm nhất bán giá mở cửa T+3
          const c = sellCheck(scoreOn(s, b[j].time), b[j].close / b[k].open - 1);
          if (c.sell) { x.why = c.why; if (j + 1 < b.length) { end = j + 1; x.open = false; x.outT = b[end].time; } else x.soon = true; break; }
        }
        const last = end > 0 ? end : b.length - 1, d0 = vnDay(b[k].time), d1 = vnDay(b[last].time);
        x.days = last - k + (end > 0 ? 0 : 1); x.ret = (end > 0 ? b[end].open : b[last].close) / b[k].open * COST - 1;
        x.mkt = idx[d0] && idx[d1] ? idx[d1] / idx[d0] - 1 : null; x.score = scoreOn(s, b[b.length - 1].time);
        busy[s] = end > 0 ? end : b.length; out.push(x);
      });
    });
    return out.sort(function (a, b) { return (b.open ? 1 : 0) - (a.open ? 1 : 0) || (b.open ? b.t - a.t : b.outT - a.outT) || (b.score || 0) - (a.score || 0); });
  }

  // Mã 'near' (chờ vượt đỉnh): từ 2022 bao nhiêu phần trăm thành điểm mua trong 5 phiên theo khoảng cách tới đỉnh; và danh mục mua sẵn nhóm này, bán theo SELL (mode=exit&what=port&money=17, chạy 26/12/2026).
  const NEAR = { chance: [[0.01, 34], [0.02, 25], [1, 18]], hi: [17.1, 7.0, 3.9, 9.7], lo: [8.7, -1.7, -2.5, -0.7] };
  function nearText(r) {
    const d = -r.f.brk20, c = NEAR.chance.find(function (x) { return d < x[0]; })[1], l = later(r), y = l ? NEAR.lo : NEAR.hi;
    return 'Còn cách đỉnh 20 phiên ' + f1(d * 100) + '%: từ 2022, cỡ này ' + c + '% số lần thành điểm mua trong 5 phiên. ' + (l ? 'Mã thuộc nhóm nên để sau, mua sẵn nhóm này khi đo từ 2022 lỗ ' + f1(-y[1]) + '% mỗi năm.'
      : 'Mua sẵn không chờ vượt đỉnh cũng không kém: danh mục thử từ 2022 lãi ' + f1(y[1]) + '% mỗi năm (' + f1(y[2]) + ' đến ' + f1(y[3]) + '%), bán khi điểm dưới 70 hoặc lỗ 7%.');
  }

  // Mã đang báo điểm mua là báo lần đầu hay đã báo từ trước: đọc các phiên có trong pn (thường 61 phiên).
  // → { gap: số phiên từ lần báo trước (null = không có trong dữ liệu), run: số phiên báo liền nhau, g: từ giá mở cửa sau điểm mua đầu của đợt này đến nay lên bao nhiêu (đợt hết khi chạm SELL), null = chưa có đợt } | null
  function story(pn, data, sym) {
    const b = data.bars[sym], ds = pn.days; if (!b) return null; let last = null, run = 0, pos = null, out = null;
    ds.forEach(function (d) {
      const r = pn.at.get(d).get(sym); if (!r) return; const i = r.i;
      if (pos && i >= pos.k + 2 && sellCheck(r.score, b[i].close / pos.e - 1).sell) pos = null;
      if (!isBuy(r.kind)) { out = null; return; }
      out = { gap: last == null ? null : i - last, run: 0, g: pos && i > pos.k ? b[i].close / pos.e - 1 : null };
      run = last === i - 1 ? run + 1 : 1; out.run = run; last = i;
      if (!pos && i + 1 < b.length && b[i + 1].open > 0) pos = { k: i + 1, e: b[i + 1].open };
    });
    return out;
  }
  // Đo ở mode=exit&what=port&money=14 (từng lệnh) và 15 (danh mục 10 mã), chạy 26/12/2026. port: [lãi %/năm từ 2014, từ 2022, thấp nhất, cao nhất từ 2022]; hold: lãi TB mỗi lệnh sau phí từ 2022 khi mua thêm mã đang nắm.
  // port đo lại cùng ngày với 24 lần bốc và giá trung bình phiên (px=avg&seeds=24; bản đầu 8 lần bốc, giá mở cửa: all 7,0, first −1,0, win 8,0 từ 2022). win chỉ hơn từ 2022, trước đó kém all, nên chỉ là thông tin; first kém ở cả hai giai đoạn.
  const STORY = { all: [19.4, 4.7, 0.2, 7.7], first: [14.4, 0.1, -4.2, 4.2], win: [16.3, 7.5, 6.5, 10.5], gap: 20, gain: 0.1, hold: { all: 1.8, up10: 3.5, up3: 2.9, flat: 0.8, down: -0.8 } };
  // 'first' = 20 phiên trước không báo; 'win' = đã lên hơn 10% từ điểm mua đầu mà vẫn báo; '' = còn lại.
  function storyKind(x) { return !x ? '' : x.g != null && x.g > STORY.gain ? 'win' : x.gap == null || x.gap > STORY.gap ? 'first' : ''; }
  // Đang nắm mà mã lại báo điểm mua: pnl = lãi lỗ so với giá vốn → { ok, text }.
  function addMore(pnl) {
    const h = STORY.hold, g = function (v) { return (v > 0 ? '+' : '−') + f1(v) + '%'; };
    return pnl > 0.1 ? { ok: true, text: 'Đang lãi hơn 10% mà mã vẫn báo điểm mua: mua thêm lúc này là nhóm tốt nhất khi đo, từ 2022 trung bình ' + g(h.up10) + ' mỗi lệnh sau phí, mọi điểm mua ' + g(h.all) + '.' }
      : pnl > 0.03 ? { ok: true, text: 'Đang lãi và mã vẫn báo điểm mua: mua thêm khi đo từ 2022 được trung bình ' + g(h.up3) + ' mỗi lệnh sau phí, mọi điểm mua ' + g(h.all) + '.' }
      : pnl >= -0.03 ? { ok: null, text: 'Giá quanh giá vốn: mua thêm lúc này khi đo từ 2022 chỉ được trung bình ' + g(h.flat) + ' mỗi lệnh sau phí, mọi điểm mua ' + g(h.all) + '.' }
      : { ok: false, text: 'Đang lỗ thì không nên mua bình quân giá dù mã báo điểm mua: đo từ 2022 trung bình ' + g(h.down) + ' mỗi lệnh sau phí.' };
  }

  VST.edge = { OPEN: OPEN, openText: openText, openSellText: openSellText, CROSS15: CROSS15, cross15Text: cross15Text, CROSS: CROSS, crossText: crossText, SECCAP: SECCAP, secText: secText, WFRULE: WFRULE, trial: trial, pastKind: pastKind, markCheap: markCheap, CHEAP: CHEAP, cheapText: cheapText, LIVE: LIVE, NEAR: NEAR, nearText: nearText, story: story, storyKind: storyKind, STORY: STORY, addMore: addMore, WEIGHTS: WEIGHTS, PARTS: PARTS, RULE: RULE, FACTS: FACTS, FACT_YEARS: FACT_YEARS, DECILES: DECILES, KINDS: KINDS, series: series, rankOf: rankOf, scoreRows: scoreRows, prioRows: prioRows, PRIO: PRIO, SETUP_SELL: SETUP_SELL, soldOf: soldOf, later: later, prioWhy: prioWhy,
    panel: panel, scoreHistory: scoreHistory, kindOf: kindOf, vnDay: vnDay, reasons: reasons, latest: latest, picks: picks, recent: recent, factText: factText,
    HOLD: HOLD, WALK: WALK, isBuy: isBuy, holdRows: holdRows, SELL: SELL, sellCheck: sellCheck, sellNear: sellNear, holdPnl: holdPnl, LEFT: LEFT, SWAP: SWAP, STREAK: STREAK, TAKE: TAKE, takeText: takeText, SLOTS: SLOTS, slotsText: slotsText, INDEX: INDEX, indexText: indexText, PYR: PYR, pyrText: pyrText, FOREIGN: FOREIGN, NOBANK: NOBANK, foreignText: foreignText, nearSellText: nearSellText, openCheck: openCheck, ledger: ledger };
})(typeof window !== 'undefined' ? window : globalThis);
