// Đo chất lượng hình tự vẽ AI Art (js/chart-auto.js) kiểu "đi từng bước": tại phiên T chỉ đưa nến đến T cho thuật toán,
// rồi xem các phiên sau T giá phản ứng ra sao. Có mốc so sánh ngẫu nhiên (vùng giả cùng khoảng cách, cùng bề rộng).
// Dùng ở Node (nến giả lập) và ở tests/aiart.html?eval=1 (nến thật tải từ nguồn công khai). Hàm thuần, không gọi mạng.
(function (root) {
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // Vùng [lo, hi] tại phiên T: kind 'support' | 'resistance'. level(j) dịch vùng theo thời gian (đường xu hướng) nếu có.
  // Trả 1 (giữ được: chạm rồi bật ≥ 1,5 ATR), 0 (bị đóng cửa xuyên qua trước), null (không chạm / chưa rõ).
  function holds(b, T, z, atr) {
    const sup = z.kind === 'support', end = Math.min(b.length - 1, T + 20);
    const lo = (j) => (z.loAt ? z.loAt(j) : z.lo), hi = (j) => (z.hiAt ? z.hiAt(j) : z.hi);
    for (let j = T + 1; j <= end; j++) {
      if (!(sup ? b[j].low <= hi(j) : b[j].high >= lo(j))) continue;
      const stop = Math.min(b.length - 1, j + 15);
      for (let q = j; q <= stop; q++) {
        if (sup ? b[q].close < lo(q) - 0.3 * atr : b[q].close > hi(q) + 0.3 * atr) return 0;
        if (q > j && (sup ? b[q].high >= hi(q) + 1.5 * atr : b[q].low <= lo(q) - 1.5 * atr)) return 1;
      }
      return null;
    }
    return null;
  }

  // Có hướng: đi đủ mục tiêu trước khi chạm cắt lỗ? p0 = xác suất của bước đi ngẫu nhiên = stop / (stop + target).
  function reach(b, T, dir, target, stop, look) {
    const k = dir === 'up' ? 1 : -1, c = b[T].close;
    const up = k * (target - c), dn = k * (c - stop);
    if (!(up > 0) || !(dn > 0)) return null;
    for (let j = T + 1; j <= Math.min(b.length - 1, T + look); j++) {
      if (k > 0 ? b[j].low <= stop : b[j].high >= stop) return { hit: 0, p0: dn / (up + dn) };
      if (k > 0 ? b[j].high >= target : b[j].low <= target) return { hit: 1, p0: dn / (up + dn) };
    }
    return null;
  }

  // A: VST.chartAuto (bản cần đo). series: [{ symbol, bars }]. Trả bảng số đếm.
  function evaluate(A, series, opts) {
    opts = opts || {};
    const step = opts.step || 10, r = rng(11), M = {};
    const cell = (k) => (M[k] = M[k] || { n: 0, ok: 0, base: 0, bn: 0 });
    const seen = {};
    const band = (c) => (c == null ? '' : c >= 65 ? ' cao' : c >= 45 ? ' vừa' : ' thấp');
    const zoneTest = (key, sym, b, T, z, atr, conf) => {
      if (conf != null) zoneTest(key + band(conf), sym, b, T, z, atr);
      const close = b[T].close;
      const mid = z.midAt ? z.midAt(T) : (z.lo + z.hi) / 2;
      if (Math.abs(mid - close) > 6 * atr) return;
      const h = holds(b, T, z, atr);
      const c = cell(key);
      if (h != null) { c.n++; c.ok += h; }
      // Mốc so sánh: cùng phía, cùng bề rộng, dời ngẫu nhiên 1–3 ATR (không vượt qua giá hiện tại).
      const s = (r() < 0.5 ? -1 : 1) * (1 + 2 * r()) * atr;
      const w = (z.hi - z.lo) / 2, sup = z.kind === 'support';
      let m = mid + s;
      if (sup ? m + w >= close : m - w <= close) m = mid - s;
      if (sup ? m + w >= close : m - w <= close) return;
      // Đường xu hướng: vùng giả cũng dốc y như đường thật để so sánh công bằng.
      const q = holds(b, T, z.midAt ? { kind: z.kind, loAt: (j) => z.midAt(j) + (m - mid) - w, hiAt: (j) => z.midAt(j) + (m - mid) + w } : { kind: z.kind, lo: m - w, hi: m + w }, atr);
      if (q != null) { c.bn++; c.base += q; }
    };
    let ms = 0, runs = 0;
    const stab = { sr: [0, 0], trend: [0, 0] };
    series.forEach((s) => {
      const b = s.bars;
      let prev = null;
      for (let T = Math.min(320, b.length - 60); T <= b.length - 21; T += step) {
        if (T < 60) continue;
        const slice = b.slice(Math.max(0, T - 749), T + 1), off = Math.max(0, T - 749);
        const t0 = Date.now();
        const x = A.analyze(slice, { limit: s.limit, tune: opts.tune });
        ms += Date.now() - t0; runs++;
        const atr = x.atr, abs = (i) => i + off;
        (x.sr || []).forEach((z) => zoneTest('sr', s.symbol, b, T, z, atr, z.conf));
        (x.sd || []).forEach((z) => zoneTest('sd', s.symbol, b, T, { lo: z.lo, hi: z.hi, kind: z.kind === 'demand' ? 'support' : 'resistance' }, atr, z.conf));
        if (x.smc) {
          x.smc.ob.forEach((z) => zoneTest('ob', s.symbol, b, T, { lo: z.lo, hi: z.hi, kind: z.kind === 'bull' ? 'support' : 'resistance' }, atr, z.conf));
          x.smc.fvg.forEach((z) => zoneTest('fvg', s.symbol, b, T, { lo: z.lo, hi: z.hi, kind: z.kind === 'bull' ? 'support' : 'resistance' }, atr, z.conf));
        }
        if (Array.isArray(x.conf)) x.conf.forEach((z) => zoneTest('conf', s.symbol, b, T, z, atr, z.conf));
        ((x.trend && x.trend.lines) || []).forEach((l) => {
          const m = (l.p2.price - l.p1.price) / (l.p2.i - l.p1.i);
          const at = (j) => l.p1.price + m * (j - abs(l.p1.i)), w = 0.35 * atr;
          const v = at(T);
          if (l.kind === 'support' ? v >= b[T].close : v <= b[T].close) return;
          zoneTest('trend', s.symbol, b, T, { kind: l.kind, lo: v - w, hi: v + w, loAt: (j) => at(j) - w, hiAt: (j) => at(j) + w, midAt: at }, atr, l.conf);
        });
        const once = (k) => { const q = s.symbol + '|' + k; if (seen[q]) return false; seen[q] = 1; return true; };
        const dirTest = (key, dir, target, stop, look, conf) => {
          if (conf != null) dirTest(key + band(conf), dir, target, stop, look);
          const h = reach(b, T, dir, target, stop, look);
          if (h) { const c = cell(key); c.n++; c.ok += h.hit; c.bn++; c.base += h.p0; }
        };
        (x.patterns || []).forEach((p) => {
          if (p.status === 'done') return;
          const first = p.points.length ? p.points[0].i : p.upper.p1.i;
          if (!once(p.type + p.status + Math.round(abs(first) / 5))) return;
          const size = Math.abs(p.target - p.breakout);
          dirTest('pat ' + p.status, p.dir, p.target, p.stop != null ? p.stop : p.breakout - (p.dir === 'up' ? 1 : -1) * 0.5 * size, 60, p.conf);
        });
        (x.harmonic || []).forEach((h) => {
          if (h.status === 'projected') return;
          const D = h.points[h.points.length - 1];
          if (!once('har' + abs(D.i))) return;
          const k = h.dir === 'up' ? 1 : -1;
          dirTest('harmonic', h.dir, h.targets[0], D.price - k * atr, 40, h.conf);
        });
        // Tín hiệu có hướng không kèm mục tiêu: thử ±1,5 ATR đối xứng (ngẫu nhiên = 50%).
        const sym = (key, dir, conf) => { const k = dir === 'up' ? 1 : -1, c = b[T].close; dirTest(key, dir, c + k * 1.5 * atr, c - k * 1.5 * atr, 20, conf); };
        (x.div || []).forEach((v) => { if (T - abs(v.b.i) <= step + 4 && once('div' + v.ind + (v.type || '') + abs(v.b.i))) sym('div' + (v.type === 'hidden' ? ' ẩn' : ''), v.dir === 'bull' ? 'up' : 'down', v.conf); });
        (x.candles || []).forEach((k) => { if (T - abs(k.i) <= 1 && once('c' + abs(k.i))) sym('candles', k.dir, k.conf); });
        if (x.struct && x.struct.bias !== 'flat') { const e = x.struct.events[x.struct.events.length - 1]; if (e && T - abs(e.i) <= 2 && once('st' + abs(e.i))) sym('struct ' + e.type, e.dir); }
        if (x.liq) x.liq.sweeps.forEach((v) => { if (T - abs(v.i) <= 2 && once('sw' + abs(v.i))) sym('quét', v.dir, v.conf); });
        (x.volx || []).forEach((v) => { if (v.dir !== 'flat' && T - abs(v.i) <= 2 && once('vx' + abs(v.i))) sym('volx ' + v.name, v.dir); });
        (x.darvas || []).forEach((v) => { if (v.status !== 'open' && T - abs(v.i1) <= 2 && once('dv' + abs(v.i1))) sym('darvas ' + v.status, v.status); });
        (x.keylv || []).forEach((v) => { if (Math.abs(v.price - b[T].close) > 0.3 * atr) zoneTest('keylv', s.symbol, b, T, { kind: v.price < b[T].close ? 'support' : 'resistance', lo: v.price - 0.2 * atr, hi: v.price + 0.2 * atr }, atr); });
        (x.avwap || []).forEach((v) => { if (Math.abs(v.value - b[T].close) > 0.3 * atr) zoneTest('avwap', s.symbol, b, T, { kind: v.above ? 'support' : 'resistance', lo: v.value - 0.2 * atr, hi: v.value + 0.2 * atr }, atr); });
        if (x.fib && x.fib.levels) x.fib.levels.forEach((v) => { if (Math.abs(v.price - b[T].close) > 0.3 * atr) zoneTest('fib ' + v.lv, s.symbol, b, T, { kind: v.price < b[T].close ? 'support' : 'resistance', lo: v.price - 0.2 * atr, hi: v.price + 0.2 * atr }, atr); });
        if (x.plan && x.plan.trade) {
          const t = x.plan.trade;
          // Lệnh mua theo kịch bản: chờ khớp giá vào trong 10 phiên rồi mới xét mục tiêu / cắt lỗ.
          const c = cell('plan');
          for (let j = T + 1; j <= Math.min(b.length - 1, T + 10); j++) {
            const fill = t.kind === 'breakout' ? b[j].high >= t.entry : b[j].low <= t.entry;
            if (!fill) continue;
            let res = null;
            for (let q = j + 1; q <= Math.min(b.length - 1, j + 40) && res == null; q++) { if (b[q].low <= t.stop) res = 0; else if (b[q].high >= t.target) res = 1; }
            if (res != null) { c.n++; c.ok += res; c.bn++; c.base += (t.entry - t.stop) / (t.target - t.stop); }
            break;
          }
        }
        // Độ ổn định: phân tích lại sau 1 nến, bao nhiêu vùng / đường còn nguyên.
        if (opts.stability !== false && runs % 3 === 0) {
          const y = A.analyze(b.slice(off, T + 2), { only: ['sr', 'trend'], limit: s.limit, tune: opts.tune });
          (x.sr || []).forEach((z) => { stab.sr[1]++; if ((y.sr || []).some((q) => Math.abs(q.lo + q.hi - z.lo - z.hi) / 2 <= 0.3 * atr)) stab.sr[0]++; });
          x.trend.lines.forEach((l) => { stab.trend[1]++; if (y.trend.lines.some((q) => q.kind === l.kind && Math.abs(q.p1.price + (q.p2.price - q.p1.price) / (q.p2.i - q.p1.i) * (slice.length - q.p1.i) - (l.p1.price + (l.p2.price - l.p1.price) / (l.p2.i - l.p1.i) * (slice.length - l.p1.i))) <= 0.3 * atr)) stab.trend[0]++; });
        }
      }
    });
    return { rows: M, ms: runs ? ms / runs : 0, runs: runs, stab: { sr: stab.sr[1] ? stab.sr[0] / stab.sr[1] : null, trend: stab.trend[1] ? stab.trend[0] / stab.trend[1] : null } };
  }

  function text(res) {
    const pc = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '—');
    const se = (c) => { const p = c.ok / c.n; return c.n > 1 ? (100 * Math.sqrt(p * (1 - p) / c.n)).toFixed(1) : '—'; };
    return Object.keys(res.rows).sort().map((k) => { const c = res.rows[k]; return k + ': n=' + c.n + ' đúng ' + pc(c.ok, c.n) + ' ±' + se(c) + ' | ngẫu nhiên ' + pc(c.base, c.bn); }).join('\n') +
      '\nổn định sau 1 nến: SR ' + pc(res.stab.sr, 1) + ', xu hướng ' + pc(res.stab.trend, 1) + ' | ' + res.ms.toFixed(1) + ' ms/lần, ' + res.runs + ' lần';
  }

  // Nến giả lập có biến động từng cụm (gần giống cổ phiếu), dùng khi không có nến thật.
  function sim(n, seed) {
    const r = rng(seed), g = () => { let s = 0; for (let k = 0; k < 6; k++) s += r(); return (s - 3) * 1.41; };
    const bars = []; let p = 20 + 40 * r(), vol = 0.018, mu = 0;
    for (let i = 0; i < n; i++) {
      if (r() < 0.02) mu = (r() - 0.48) * 0.008;
      vol = 0.9 * vol + 0.1 * 0.018 * (0.5 + 1.2 * r());
      const o = p * (1 + g() * vol * 0.25);
      let hi = o, lo = o, c = o;
      for (let q = 0; q < 8; q++) { c *= 1 + mu / 8 + g() * vol / 2.83; hi = Math.max(hi, c); lo = Math.min(lo, c); }
      bars.push({ timestamp: Date.UTC(2020, 0, 1) + i * 86400000, open: o, high: hi, low: lo, close: c, volume: Math.round(1e6 * (0.4 + r()) * (1 + 20 * Math.abs(c / p - 1))) });
      p = c;
    }
    return bars;
  }

  const api = { evaluate: evaluate, text: text, sim: sim, rng: rng };
  root.AIART_EVAL = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
