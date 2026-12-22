// Kiểm chứng hình tự vẽ AI Art trên giá quá khứ (VST.chartAutoCheck), nạp sau js/chart-auto.js. Hàm thuần, không gọi mạng.
// Cách đo "đi từng bước": tại phiên T chỉ đưa nến đến T cho thuật toán, rồi xem các phiên SAU T giá phản ứng ra sao.
//  - Mức giá, vùng, đường (hỗ trợ / kháng cự, cung cầu, FVG…): khi giá chạm tới trong 20 phiên, "đúng" = bật lại ≥ 1,5 ATR trước khi đóng cửa xuyên qua.
//    Mốc so sánh = 3 vùng giả cùng phía, cùng bề rộng (cùng độ dốc nếu là đường), dời ngẫu nhiên 1–3 ATR.
//  - Mô hình, Harmonic, kịch bản: "đúng" = tới mục tiêu trước khi tới mức hỏng / cắt lỗ. Mốc so sánh = vào lệnh cùng chiều,
//    cùng khoảng cách mục tiêu / cắt lỗ (tính theo ATR) ở 4 phiên bất kỳ của chính mã đó, nên đã trừ xu hướng chung của mã và cách tính thận trọng.
//  - Tín hiệu có hướng (mẫu nến, phân kỳ, BOS / CHoCH, quét, khối lượng, Darvas): đi 1,5 ATR đúng hướng trước 1,5 ATR ngược hướng trong 20 phiên; cùng mốc so sánh trên.
window.VST = window.VST || {};

VST.chartAutoCheck = (function () {
  const ZONES = ['trend', 'sr', 'keylv', 'conf', 'pivot', 'vp', 'avwap', 'fib', 'sd', 'smc', 'patterns', 'harmonic', 'plan', 'liq', 'pitch', 'reg'];
  const EVENTS = ['candles', 'div', 'struct', 'volx', 'darvas', 'liq'];

  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // z: { kind: 'support' | 'resistance', lo(j), hi(j) }. Trả { hit: 1 giữ được | 0 bị xuyên, at: nến chạm }; null = không chạm / chưa rõ.
  function holds(b, T, z, atr) {
    const sup = z.kind === 'support', end = Math.min(b.length - 1, T + 20);
    for (let j = T + 1; j <= end; j++) {
      if (!(sup ? b[j].low <= z.hi(j) : b[j].high >= z.lo(j))) continue;
      const stop = Math.min(b.length - 1, j + 15);
      for (let q = j; q <= stop; q++) {
        if (sup ? b[q].close < z.lo(q) - 0.3 * atr : b[q].close > z.hi(q) + 0.3 * atr) return { hit: 0, at: j };
        if (q > j && (sup ? b[q].high >= z.hi(q) + 1.5 * atr : b[q].low <= z.lo(q) - 1.5 * atr)) return { hit: 1, at: j };
      }
      return null;
    }
    return null;
  }

  // Tới mục tiêu trước mức hỏng? Cùng một nến chạm cả hai thì tính là hỏng (thận trọng).
  function reach(b, T, dir, target, stop, look) {
    const k = dir === 'up' ? 1 : -1, c = b[T].close;
    const up = k * (target - c), dn = k * (c - stop);
    if (!(up > 0) || !(dn > 0)) return null;
    for (let j = T + 1; j <= Math.min(b.length - 1, T + look); j++) {
      if (k > 0 ? b[j].low <= stop : b[j].high >= stop) return { hit: 0 };
      if (k > 0 ? b[j].high >= target : b[j].low <= target) return { hit: 1 };
    }
    return null;
  }

  const bandOf = (c) => (c == null ? null : c >= 65 ? 'cao' : c >= 45 ? 'vừa' : 'thấp');

  // Bộ đo một mã. opts: { limit, tune, step (mặc định 5), from, bands: true = tách theo độ tin cậy, detail: true = tách nhỏ theo loại }.
  // Trả { total, next(ms) → true khi xong, rows } để giao diện chạy từng đoạn ngắn không đứng trang.
  function runner(A, b, opts) {
    opts = opts || {};
    const step = opts.step || 5, W = 750, rows = opts.rows || {}, r = rng(11), seen = {};
    const from = Math.max(opts.from || 150, 60), last = b.length - 21;
    const cell = (k) => (rows[k] = rows[k] || { n: 0, ok: 0, bn: 0, base: 0 });
    // Xu hướng tại T: giá trên MA50 và MA50 đang lên = 1, ngược lại = −1, còn lại 0. Để xem hình thuận xu hướng có đáng tin hơn không.
    const ma = new Float64Array(b.length + 1);
    b.forEach((x, i) => { ma[i + 1] = ma[i] + x.close; });
    const trendAt = (T) => {
      if (T < 70) return 0;
      const m = (e) => (ma[e + 1] - ma[e - 49]) / 50, u = m(T) - m(T - 10);
      return b[T].close > m(T) && u > 0 ? 1 : b[T].close < m(T) && u < 0 ? -1 : 0;
    };
    // ATR 14 phiên (trung bình trượt) để đặt lệnh đối chứng ở phiên bất kỳ.
    const tr = new Float64Array(b.length + 1);
    b.forEach((x, i) => { tr[i + 1] = tr[i] + (i ? Math.max(x.high, b[i - 1].close) - Math.min(x.low, b[i - 1].close) : x.high - x.low); });
    const atrAt = (T) => (tr[T + 1] - tr[T - 13]) / 14;
    // Lệnh đối chứng: cùng chiều, cùng khoảng cách theo ATR, ở phiên bất kỳ. Trả { n, hit }.
    const control = (dir, up, dn, look) => {
      const k = dir === 'up' ? 1 : -1, g = { n: 0, hit: 0 };
      for (let q = 0; q < 4; q++) {
        const j = from + Math.floor(r() * (last - from + 1)), c = b[j].close, a = atrAt(j), h = a > 0 ? reach(b, j, dir, c + k * up * a, c - k * dn * a, look) : null;
        if (h) { g.n++; g.hit += h.hit; }
      }
      return g;
    };
    let side = 0; // chiều kỳ vọng của hình đang đo × xu hướng: 1 thuận, −1 ngược
    const keysOf = (key, sub, conf) => {
      const out = [key];
      if (opts.detail && side) out.push(key + ' · ' + (side > 0 ? 'thuận xu hướng' : 'ngược xu hướng'));
      if (opts.detail && sub) out.push(key + ' · ' + sub);
      if (opts.bands && conf != null) out.push(key + ' · ' + bandOf(conf));
      return out;
    };
    const once = (k) => { if (seen[k]) return false; seen[k] = 1; return true; };
    // Vùng hoặc đường: at(j) = giá giữa vùng tại nến j, half = nửa bề rộng.
    const zone = (key, sub, conf, T, atr, kind, at, half) => {
      const close = b[T].close, sup = kind === 'support', mid = at(T);
      if (!(mid > 0) || Math.abs(mid - close) > 6 * atr || (sup ? mid + half >= close : mid - half <= close)) return;
      side = trendAt(T) * (sup ? 1 : -1);
      const h = holds(b, T, { kind: kind, lo: (j) => at(j) - half, hi: (j) => at(j) + half }, atr);
      const ks = keysOf(key, sub, conf);
      // Cùng một mức được vẽ lại qua nhiều phiên và cùng một lần chạm chỉ tính một lần (nếu không số mẫu bị thổi phồng).
      const bucket = (h2, v) => kind[0] + h2.at + '|' + Math.round(Math.log(v) / 0.01);
      if (h != null) ks.forEach((k) => { if (!once(k + bucket(h, at(h.at)))) return; const c = cell(k); c.n++; c.ok += h.hit; });
      for (let q = 0; q < 3; q++) {
        let s = (r() < 0.5 ? -1 : 1) * (1 + 2 * r()) * atr;
        const bad = (x) => (sup ? mid + x + half >= close : mid + x - half <= close);
        if (bad(s)) s = -s;
        if (bad(s)) continue;
        const g = holds(b, T, { kind: kind, lo: (j) => at(j) + s - half, hi: (j) => at(j) + s + half }, atr);
        if (g != null) ks.forEach((k) => { if (!once('x' + k + bucket(g, at(g.at) + s))) return; const c = cell(k); c.bn++; c.base += g.hit; });
      }
    };
    const flat = (key, sub, conf, T, atr, kind, lo, hi) => { const m = (lo + hi) / 2; zone(key, sub, conf, T, atr, kind, () => m, (hi - lo) / 2); };
    const level = (key, sub, conf, T, atr, price) => { if (price > 0 && Math.abs(price - b[T].close) > 0.35 * atr) flat(key, sub, conf, T, atr, price < b[T].close ? 'support' : 'resistance', price - 0.2 * atr, price + 0.2 * atr); };
    const dirT = (key, sub, conf, T, dir, target, stop, look) => {
      const h = reach(b, T, dir, target, stop, look);
      side = trendAt(T) * (dir === 'up' ? 1 : -1);
      if (!h) return;
      const a = atrAt(T), g = control(dir, Math.abs(target - b[T].close) / a, Math.abs(b[T].close - stop) / a, look);
      keysOf(key, sub, conf).forEach((k) => { const c = cell(k); c.n++; c.ok += h.hit; c.bn += g.n; c.base += g.hit; });
    };
    const event = (key, sub, conf, T, atr, dir) => { const k = dir === 'up' ? 1 : -1, c = b[T].close; dirT(key, sub, conf, T, dir, c + k * 1.5 * atr, c - k * 1.5 * atr, 20); };

    function shapes(T) {
      const off = Math.max(0, T - W + 1), abs = (i) => i + off, x = A.analyze(b.slice(off, T + 1), { limit: opts.limit, tune: opts.tune, only: ZONES });
      const atr = x.atr;
      if (!(atr > 0)) return;
      (x.sr || []).forEach((z) => flat('sr', z.htf ? 'trùng khung lớn' : 'thường', z.conf, T, atr, z.kind, z.lo, z.hi));
      (x.sd || []).forEach((z) => flat('sd', z.tests ? 'đã thử' : 'chưa thử', z.conf, T, atr, z.kind === 'demand' ? 'support' : 'resistance', z.lo, z.hi));
      if (x.smc) ['ob', 'fvg'].forEach((q) => x.smc[q].forEach((z) => flat('smc', q.toUpperCase(), z.conf, T, atr, z.kind === 'bull' ? 'support' : 'resistance', z.lo, z.hi)));
      (Array.isArray(x.conf) ? x.conf : []).forEach((z) => flat('conf', z.n + ' phương pháp', z.conf, T, atr, z.kind, z.lo, z.hi));
      ((x.trend && x.trend.lines) || []).forEach((l) => {
        const m = (l.p2.price - l.p1.price) / (l.p2.i - l.p1.i), at = (j) => l.p1.price + m * (j - abs(l.p1.i));
        zone('trend', l.touches + ' chạm', l.conf, T, atr, l.kind, at, 0.35 * atr);
      });
      (x.keylv || []).forEach((l) => level('keylv', l.big ? '52 tuần' : 'kỳ trước', null, T, atr, l.price));
      ((x.pivot && x.pivot.levels) || []).forEach((l) => level('pivot', l.name, null, T, atr, l.price));
      if (x.vp) { level('vp', 'POC', null, T, atr, (x.vp.poc.lo + x.vp.poc.hi) / 2); level('vp', 'biên', null, T, atr, x.vp.vah); level('vp', 'biên', null, T, atr, x.vp.val); }
      (x.avwap || []).forEach((v) => level('avwap', v.tag, v.conf, T, atr, v.value));
      ((x.fib && x.fib.levels) || []).forEach((v) => level('fib', String(v.lv), x.fib.conf, T, atr, v.price));
      ((x.liq && x.liq.eq) || []).forEach((v) => level('liq', 'đỉnh đáy bằng nhau', v.conf, T, atr, v.price));
      if (x.reg) { level('reg', 'biên', x.reg.conf, T, atr, x.reg.upper); level('reg', 'biên', x.reg.conf, T, atr, x.reg.lower); }
      if (x.pitch) [x.pitch.lower, x.pitch.median, x.pitch.upper].forEach((v) => level('pitch', '', x.pitch.conf, T, atr, v));
      (x.patterns || []).forEach((p) => {
        if (p.status === 'done' || p.status === 'faded') return;
        const first = p.points.length ? p.points[0].i : p.upper.p1.i, size = Math.abs(p.target - p.breakout);
        if (once(p.type + p.status + Math.round(abs(first) / 6))) dirT('patterns', p.status === 'forming' ? 'đang hình thành' : 'đã phá vỡ', p.conf, T, p.dir, p.target, p.stop != null ? p.stop : p.breakout - (p.dir === 'up' ? 1 : -1) * 0.5 * size, 60);
      });
      (x.harmonic || []).forEach((h) => {
        const D = h.points[h.points.length - 1];
        if (h.status !== 'projected' && once('har' + abs(D.i))) dirT('harmonic', h.name, h.conf, T, h.dir, h.targets[0], D.price - (h.dir === 'up' ? 1 : -1) * atr, 40);
      });
      const t = x.plan && x.plan.trade;
      if (t) {
        // Lệnh mua theo kịch bản: chờ khớp giá vào trong 10 phiên rồi mới xét mục tiêu / cắt lỗ.
        for (let j = T + 1; j <= Math.min(b.length - 1, T + 10); j++) {
          if (!(t.kind === 'breakout' ? b[j].high >= t.entry : b[j].low <= t.entry)) continue;
          let res = null;
          for (let q = j + 1; q <= Math.min(b.length - 1, j + 40) && res == null; q++) { if (b[q].low <= t.stop) res = 0; else if (b[q].high >= t.target) res = 1; }
          side = trendAt(T);
          if (res != null) {
            const a = atrAt(T), g = control('up', (t.target - t.entry) / a, (t.entry - t.stop) / a, 40);
            keysOf('plan', t.kind === 'breakout' ? 'vượt cản' : 'về hỗ trợ', null).forEach((k) => { const c = cell(k); c.n++; c.ok += res; c.bn += g.n; c.base += g.hit; });
          }
          break;
        }
      }
    }

    // Tín hiệu: xét ở đúng phiên xuất hiện.
    function events(T) {
      const off = Math.max(0, T - 320 + 1), abs = (i) => i + off, x = A.analyze(b.slice(off, T + 1), { limit: opts.limit, tune: opts.tune, only: EVENTS });
      const atr = x.atr;
      if (!(atr > 0)) return;
      (x.candles || []).forEach((k) => { 
        if (abs(k.i) === T) event('candles', k.name, k.conf, T, atr, k.dir);
        // Thử thêm: chờ phiên sau đóng cửa vượt đỉnh / thủng đáy cây nến theo đúng hướng rồi mới tính.
        else if (opts.detail && abs(k.i) === T - 1 && (k.dir === 'up' ? b[T].close > b[T - 1].high : b[T].close < b[T - 1].low)) event('nến có xác nhận', k.name, null, T, atr, k.dir);
      });
      (x.div || []).forEach((v) => { if (T - abs(v.b.i) <= 6 && once('div' + v.ind + v.type + abs(v.b.i))) event('div', (v.type === 'hidden' ? 'ẩn ' : 'thường ') + v.ind, v.conf, T, atr, v.dir === 'bull' ? 'up' : 'down'); });
      if (x.struct) x.struct.events.forEach((e) => { if (abs(e.i) === T) event('struct', e.type + ' ' + e.dir, null, T, atr, e.dir); });
      if (x.liq) x.liq.sweeps.forEach((v) => { if (abs(v.i) === T) event('liq', 'quét', v.conf, T, atr, v.dir); });
      (x.volx || []).forEach((v) => { if (abs(v.i) === T && v.dir !== 'flat') event('volx', v.name, null, T, atr, v.dir); });
      (x.darvas || []).forEach((v) => { if (v.status !== 'open' && abs(v.i1) === T) event('darvas', v.status === 'up' ? 'vượt hộp' : 'thủng hộp', null, T, atr, v.status); });
    }

    let T = from;
    const ev = opts.eventStep || 1;
    return {
      rows: rows, total: Math.max(0, last - from + 1),
      done: () => Math.max(0, Math.min(last, T) - from),
      next: function (ms) {
        const t0 = Date.now();
        while (T <= last) {
          if ((T - from) % step === 0) shapes(T);
          if ((T - from) % ev === 0) events(T);
          T++;
          if (ms != null && Date.now() - t0 >= ms) break;
        }
        return T > last;
      },
    };
  }

  function run(A, b, opts) { const q = runner(A, b, opts); q.next(null); return q.rows; }

  // Nhận xét một dòng: so tỷ lệ đúng với mốc ngẫu nhiên, chỉ kết luận khi lệch từ 2,5 lần sai số chuẩn (đo nhiều mục cùng lúc nên phải chặt hơn 2).
  function verdict(c) {
    if (!c || c.n < 1 || !c.bn) return null;
    const p = c.ok / c.n, q = c.base / c.bn, se = Math.sqrt((q * (1 - q)) / c.n + (q * (1 - q)) / c.bn);
    const z = se > 0 ? (p - q) / se : 0;
    return { p: p, base: q, n: c.n, z: z, level: c.n < 20 ? 'few' : z >= 2.5 ? 'better' : z <= -2.5 ? 'worse' : 'same' };
  }

  const pc = (v) => (Math.round(v * 1000) / 10).toFixed(1).replace('.', ',') + '%';
  // "đúng 45,2% (52 lần), ngẫu nhiên 44,0%: không khác ngẫu nhiên"
  function describe(c) {
    const v = verdict(c);
    if (!v) return 'chưa có lần nào để đo';
    return 'đúng ' + pc(v.p) + ' (' + v.n + ' lần), ngẫu nhiên ' + pc(v.base) + ': ' + { few: 'quá ít lần để kết luận', better: 'tốt hơn ngẫu nhiên', worse: 'kém hơn ngẫu nhiên', same: 'không khác ngẫu nhiên' }[v.level];
  }

  function text(rows) {
    return Object.keys(rows).sort().map((k) => { const v = verdict(rows[k]); return v ? k + ': ' + pc(v.p) + ' / ' + pc(v.base) + ' n=' + v.n + ' z=' + v.z.toFixed(1) : ''; }).filter(Boolean).join('\n');
  }

  // Kết quả đo sẵn trên cổ phiếu Việt Nam, nến ngày (chạy tests/aiart.html?eval=1 ngày 23/12/2026): 4 mẫu độc lập = 3 nhóm 30 mã 2021–2026
  // và 50 mã 2016–2021, tổng ~174 nghìn nến. [số lần, % đúng, % của mốc ngẫu nhiên, kết luận]; kết luận 1 / −1 chỉ khi cả 4 mẫu cùng chiều
  // và lệch ≥ 3 lần sai số, còn lại 0. Sửa thuật toán ở js/chart-auto*.js thì đo lại rồi cập nhật bảng này.
  const MEASURED = {
    label: '90 mã, nến ngày 2016–2026',
    rows: {
      avwap: [23125, 44.2, 43.7, 0],
      candles: [10112, 46.9, 49.4, -1],
      conf: [36099, 45.2, 46.4, -1],
      darvas: [5495, 54.1, 49.9, 1],
      div: [13160, 49.9, 49.9, 0],
      fib: [25447, 43.6, 44.5, 0],
      harmonic: [404, 50.2, 50.2, 0],
      keylv: [43055, 41.3, 43.2, -1],
      liq: [7051, 42.1, 46.3, -1],
      patterns: [13874, 28.4, 27.4, 0],
      pitch: [23623, 41.7, 42.7, 0],
      pivot: [56255, 42.4, 43.0, 0],
      plan: [8801, 31.7, 33.1, 0],
      reg: [23714, 41.4, 42.7, 0],
      sd: [5665, 49.7, 49.3, 0],
      smc: [24902, 48.3, 48.2, 0],
      sr: [34677, 46.7, 47.5, 0],
      struct: [6142, 54.4, 50.1, 1],
      trend: [19425, 40.2, 41.7, -1],
      volx: [4899, 53.4, 51.2, 0],
      vp: [14985, 43.2, 42.4, 0],
    },
  };
  // Nhãn ngắn và câu giải thích cho hộp AI Art; mục chưa đo → null.
  function measured(key) {
    const m = MEASURED.rows[key];
    if (!m) return null;
    const vi = (v) => v.toFixed(1).replace('.', ','), gap = m[1] - m[2];
    return {
      level: m[3] > 0 ? 'better' : m[3] < 0 ? 'worse' : 'same',
      text: m[3] > 0 ? '▲ ' + vi(gap) : m[3] < 0 ? '▼ ' + vi(-gap) : '≈',
      title: 'Đo ' + String(m[0]).replace(/\B(?=(\d{3})+$)/g, '.') + ' lần trên ' + MEASURED.label + ': đúng ' + vi(m[1]) + '%, đặt ngẫu nhiên ' + vi(m[2]) + '% → ' +
        (m[3] > 0 ? 'hơn ngẫu nhiên' : m[3] < 0 ? 'kém ngẫu nhiên' : 'không khác ngẫu nhiên rõ rệt') + '. Kết quả quá khứ, không bảo đảm cho tương lai.',
    };
  }

  return { MEASURED: MEASURED, measured: measured, runner: runner, run: run, verdict: verdict, describe: describe, text: text, bandOf: bandOf, rng: rng };
})();

if (typeof module !== 'undefined') module.exports = VST.chartAutoCheck;
