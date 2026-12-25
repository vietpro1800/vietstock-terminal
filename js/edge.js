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
    const hiOf = function (i, k) { let x = -Infinity; for (let j = Math.max(0, i - k + 1); j <= i; j++) if (h[j] > x) x = h[j]; return x; };
    const start = Math.max(21, from - 40);
    let brkAt = -1;
    for (let i = start; i < n; i++) {
      const hp = hiOf(i - 1, 20);
      out.brk20[i] = c[i] / hp - 1;
      if (out.brk20[i] > 0) brkAt = i;
      out.sb[i] = brkAt >= 0 ? i - brkAt : 999;
      if (i < from) continue;
      let val = 0, mx = -1, ov = 0, vs = 0, vv = 0, il = 0, hiAt = i, jump = false;
      const h20 = hiOf(i, 20);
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
      out.hi250[i] = c[i] / hiOf(i, 250); out.hi60[i] = c[i] / hiOf(i, 60); out.lo60[i] = c[i] / lo;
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
    const out = new Map(); let before = null;
    days.forEach(function (d) {
      const m = new Map();
      scoreRows(at.get(d)).forEach(function (r) {
        const p = before && before.get(r.symbol);
        r.prev = p && p.i === r.i - 1 ? p.score : null;
        r.kind = kindOf(r);
        m.set(r.symbol, r);
      });
      out.set(d, m); before = m;
    });
    return { days: days, at: out };
  }

  // Loại điểm mua của một dòng đã chấm:
  //   'retest' vượt đỉnh 20 phiên cách đây 1–5 phiên, nay lùi lại chưa quá 6%, điểm ≥ 80 (điểm mua chính);
  //   'base'   vượt đỉnh ngay phiên này, phiên trước điểm ≥ 80 (nền êm rồi mới vượt);
  //   'near'   điểm ≥ 80, cách đỉnh 20 phiên ≤ 3%, chưa vượt (theo dõi);
  //   'chase'  nổ khối lượng vượt đỉnh nhưng phiên trước điểm < 50 (đừng đuổi); 'avoid' điểm < 10; null còn lại.
  function kindOf(r, opts) {
    const o = Object.assign({}, RULE, opts || {}), f = r.f;
    if (f.brk20 > 0) {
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

  VST.edge = { WEIGHTS: WEIGHTS, PARTS: PARTS, RULE: RULE, series: series, rankOf: rankOf, scoreRows: scoreRows, panel: panel, kindOf: kindOf, vnDay: vnDay };
})(typeof window !== 'undefined' ? window : globalThis);
