// Quant – tối ưu nhiều tham số có kiểm chống khớp quá mức (VST.quantOpt), phần tính toán thuần, không DOM. Giao diện: js/quant-opt-ui.js.
// Luồng: fieldsOf(conf) → chọn tham số, khoảng → combos() (đủ lưới, quá nhiều thì bốc mẫu cố định) → mỗi bộ chạy MỘT lần cả kỳ → analyse().
// Chọn bộ theo "vùng tốt": trung bình Sharpe của bộ đó và các bộ sát bên, để không vớ phải một đỉnh nhọn do may.
// Ba phép kiểm: (1) chọn trước chạy sau (5 đoạn, mỗi đoạn chỉ chọn bằng dữ liệu trước nó); (2) xác suất khớp quá mức PBO (Bailey, López de Prado:
// chia 8 khối, 70 cách chia đôi, bộ tốt nhất ở nửa này đứng dưới giữa ở nửa kia); (3) mức Sharpe mà riêng việc thử nhiều bộ đã có thể tạo ra.
(function () {
  const VST = window.VST = window.VST || {};
  const MAX_VALS = 12, MAX_FIELDS = 6, MIN_TRADES = 5, FOLDS = 5, BLOCKS = 8;
  const VN = function (x) { return String(x).replace('.', ','); };
  function err(m) { const e = new Error(m); e.name = 'QuantError'; return e; }
  const round = function (v) { return +(+v).toFixed(6); };

  // ---------- Tham số có thể tối ưu ----------
  // Mỗi mục: { id, label, def (đang dùng), min, max, step (bước nhập), from, to, by (khoảng gợi ý), on }.
  function field(id, label, def, min, max, int, on) {
    let from = def * 0.5, to = def * 1.5, by = (to - from) / 4;
    if (int) { from = Math.max(min, Math.round(from)); to = Math.min(max, Math.max(from + 1, Math.round(to))); by = Math.max(1, Math.round((to - from) / 4)); }
    else { by = +by.toPrecision(1) || 0.5; from = Math.max(min, Math.round(from / by) * by); to = Math.min(max, Math.round(to / by) * by); }
    return { id: id, label: label, def: def, min: min, max: max, int: !!int, from: round(from), to: round(to), by: round(by), on: !!on };
  }
  function fixed(id, label, def, r, max) { return { id: id, label: label, def: def, min: 0, max: max, int: false, from: r[0], to: r[1], by: r[2], on: false }; }

  function fieldsOf(conf) {
    const bt = VST.backtest, Q = VST.quant, out = [];
    if (conf.mode === 'formula') {
      VST.formula.compile(conf.code).params.forEach(function (p) {
        const v = p.value, int = v === Math.floor(v) && Math.abs(v) >= 2, f = field('f:' + p.name, p.label, Math.abs(v), int ? 1 : 0, 1e9, int, out.length < 3);
        if (v < 0) { f.def = v; const a = f.from; f.from = -f.to; f.to = -a; f.min = -1e9; f.max = 0; }
        if (v) out.push(f);
      });
    } else if (conf.mode === 'rules') {
      const seen = {};
      ['entry', 'exit'].forEach(function (sd) {
        conf.rules[sd].conds.forEach(function (c, k) {
          if (c.s != null) return;
          ['a', 'b'].forEach(function (w) {
            const o = c[w];
            if (o.n) {
              if (!seen[o.n]) { seen[o.n] = { f: field('n:' + o.n, '', o.n, 2, 400, true, out.length < 3), names: [] }; out.push(seen[o.n].f); }
              const nm = Q.OPERANDS[o.k].label.replace(/ N phiên( trước)?/, '');
              if (seen[o.n].names.indexOf(nm) < 0) seen[o.n].names.push(nm);
            } else if (o.v) {
              const v = o.v, f = field('c:' + sd + ':' + k + ':' + w, 'Mức ' + VN(v) + ' trong "' + Q.condLabel(c) + '"', Math.abs(v), 0, 1e9, false, false);
              if (v < 0) { f.def = v; const a = f.from; f.from = -f.to; f.to = -a; f.min = -1e9; }
              out.push(f);
            }
          });
        });
      });
      Object.keys(seen).forEach(function (n) { seen[n].f.label = 'Chu kỳ ' + n + ' (' + seen[n].names.join(', ') + ')'; });
    } else {
      bt.STRATEGIES[conf.strategy].params.forEach(function (d) {
        if (d.options || typeof conf.params[d.key] !== 'number') return;
        out.push(field('p:' + d.key, d.label, conf.params[d.key], d.min, d.max, d.step >= 1, out.length < 3));
      });
    }
    const pre = conf.mode === 'preset' && bt.STRATEGIES[conf.strategy].params.some(function (d) { return /^Cắt lỗ/.test(d.label); });
    if (pre) out.forEach(function (f) { if (/^Cắt lỗ/.test(f.label)) f.label = 'Cắt lỗ trong chiến lược (%)'; });
    if (!pre || conf.byScore) out.push(fixed('r:stopLoss', pre ? 'Cắt lỗ theo giá vốn (%)' : 'Cắt lỗ (%)', conf.stopLoss || 0, [4, 12, 2], 99));
    out.push(fixed('r:takeProfit', 'Chốt lời (%)', conf.takeProfit || 0, [10, 40, 10], 1000));
    out.push(fixed('r:trailStop', 'Cắt lỗ động (%)', conf.trailStop || 0, [6, 18, 4], 99));
    out.push(fixed('r:atrStop', 'Cắt lỗ theo ATR (số lần)', conf.atrStop || 0, [2, 5, 1], 10));
    if (conf.inParts > 1) { const f = fixed('r:inStep', 'Mua phần kế khi giá đổi (%)', conf.inStep, conf.inStep > 0 ? [2, 10, 2] : [-8, -2, 2], 50); f.min = -50; out.push(f); }
    if (conf.outAt) out.push(fixed('r:outAt', 'Bán bớt mỗi khi lãi thêm (%)', conf.outAt, [5, 25, 5], 1000));
    if (conf.universe !== 'symbol') { const f = field('r:maxPositions', 'Số mã tối đa (vốn chia đều)', conf.maxPositions, 1, 30, true, false); out.push(f); }
    return out;
  }

  function valuesOf(f) {
    const a = Number(f.from), b = Number(f.to), s = Number(f.by);
    if (![f.from, f.to, f.by].every(function (x) { return x !== '' && x != null && isFinite(Number(x)); }) || !(s > 0)) throw err(f.label + ': nhập đủ từ, đến và bước lớn hơn 0.');
    const lo = Math.max(f.min, Math.min(a, b)), hi = Math.min(f.max, Math.max(a, b)), out = [];
    for (let k = 0; lo + k * s <= hi + 1e-9; k++) {
      const v = f.int ? Math.round(lo + k * s) : round(lo + k * s);
      if (out[out.length - 1] !== v) out.push(v);
      if (out.length > MAX_VALS) throw err(f.label + ': tối đa ' + MAX_VALS + ' giá trị, tăng bước hoặc thu hẹp khoảng.');
    }
    if (!out.length) throw err(f.label + ': khoảng không hợp lệ.');
    return out;
  }

  // fields: các mục đã chọn. Trả { total, list: [{ id: giá trị }], sampled }. Quá budget bộ thì bốc đều, cố định (cùng thiết lập ra cùng mẫu).
  function combos(fields, budget) {
    if (!fields.length) throw err('Chọn ít nhất một tham số để tối ưu.');
    if (fields.length > MAX_FIELDS) throw err('Tối ưu tối đa ' + MAX_FIELDS + ' tham số một lần: càng nhiều tham số càng dễ khớp vào quá khứ.');
    const vals = fields.map(valuesOf), total = vals.reduce(function (a, v) { return a * v.length; }, 1);
    if (total < 2) throw err('Khoảng đã chọn chỉ có một bộ tham số.');
    const at = function (k) { const o = {}; for (let j = fields.length - 1; j >= 0; j--) { o[fields[j].id] = vals[j][k % vals[j].length]; k = Math.floor(k / vals[j].length); } return o; };
    if (total <= budget) return { total: total, sampled: false, list: Array.from({ length: total }, function (_, k) { return at(k); }) };
    const pick = new Set();
    let seed = 20261227;
    while (pick.size < budget) { seed = (seed * 48271) % 2147483647; pick.add(Math.floor(seed / 2147483647 * total)); }
    return { total: total, sampled: true, list: Array.from(pick).sort(function (a, b) { return a - b; }).map(at) };
  }

  // Cấu hình mới khi thay các giá trị trong c; null khi bộ tham số không hợp lệ (vd. MA nhanh ≥ MA chậm).
  function applyTo(conf, c) {
    const out = JSON.parse(JSON.stringify(conf)), fp = {};
    Object.keys(c).forEach(function (id) {
      const p = id.split(':'), v = c[id];
      if (p[0] === 'p') out.params[p[1]] = v;
      else if (p[0] === 'f') fp[p[1]] = v;
      else if (p[0] === 'c') out.rules[p[1]].conds[+p[2]][p[3]].v = v;
      else if (p[0] === 'n') {
        ['entry', 'exit'].forEach(function (sd) {
          conf.rules[sd].conds.forEach(function (x, k) { if (x.s == null) ['a', 'b'].forEach(function (w) { if (x[w].n === +p[1]) out.rules[sd].conds[k][w].n = v; }); });
        });
      } else {
        out[p[1]] = v;
        if (p[1] === 'maxPositions') out.positionPct = Math.max(1, Math.floor(100 / v));
      }
    });
    if (out.mode === 'formula') { try { out.code = VST.formula.compile(VST.formula.compile(conf.code).withParams(fp)).code; } catch (e) { return null; } }
    const st = out.mode === 'preset' ? VST.backtest.STRATEGIES[out.strategy] : null;
    if (st && st.validate && st.validate(out.params)) return null;
    if (out.inParts > 1 && out.inStep < 0 && out.stopLoss && -out.inStep >= out.stopLoss) return null;
    return out;
  }
  // Phần đổi trong tùy chọn của Q.portfolio (đơn vị tỷ lệ) theo cấu hình đã thay.
  function optsOf(conf) {
    return Object.assign({ stopLoss: conf.stopLoss / 100, takeProfit: conf.takeProfit / 100, trailStop: (conf.trailStop || 0) / 100, atrStop: conf.atrStop || 0,
      maxPositions: conf.maxPositions, positionPct: conf.positionPct / 100 }, VST.quantParts ? VST.quantParts.opts(conf) : {});
  }

  // Gọn một lần chạy: lợi nhuận từng phiên + thời điểm vào lệnh. res: kết quả Q.portfolio.
  function pack(res, m) {
    const e = res.equity, r = new Float64Array(e.length);
    for (let i = 1; i < e.length; i++) r[i] = e[i - 1].value > 0 ? e[i].value / e[i - 1].value - 1 : 0;
    const at = new Map(e.map(function (x, i) { return [x.time, i]; }));
    return { r: r, entries: res.trades.map(function (t) { return at.get(t.entryTime); }).filter(function (i) { return i != null; }).sort(function (a, b) { return a - b; }), m: m };
  }

  // ---------- Thống kê ----------
  function ncdf(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
  function nppf(p) { let lo = -8, hi = 8; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (ncdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function sums(r) { const a = new Float64Array(r.length + 1), b = new Float64Array(r.length + 1); for (let i = 0; i < r.length; i++) { a[i + 1] = a[i] + r[i]; b[i + 1] = b[i] + r[i] * r[i]; } return { a: a, b: b }; }
  function srOf(n, s, q) { if (n < 20) return null; const v = (q - s * s / n) / (n - 1); return v > 1e-14 ? s / n / Math.sqrt(v) : null; }
  function curve(r, years) {
    let v = 1, pk = 1, dd = 0; const n = r.length; let s = 0, q = 0;
    r.forEach(function (x) { v *= 1 + x; if (v > pk) pk = v; dd = Math.max(dd, 1 - v / pk); s += x; q += x * x; });
    return { totalReturn: v - 1, cagr: years > 0 && v > 0 ? Math.pow(v, 1 / years) - 1 : null, maxDrawdown: dd, sr: srOf(n, s, q) };
  }

  // runs: [pack()] cùng lịch phiên; list: [{ id: giá trị }] tương ứng; fields: mục đã chọn; times: thời gian từng phiên; base: chỉ số của bộ đang dùng.
  // runs[k] null = bộ không chạy được. ppy: số phiên một năm.
  function analyse(runs, list, fields, times, base, ppy) {
    const T = times.length, ann = Math.sqrt(ppy || 252), YEAR = 365.25 * 86400;
    const ok = runs.map(function (x, i) { return x ? i : -1; }).filter(function (i) { return i >= 0; });
    if (T < 200) throw err('Cần ít nhất 200 phiên để kiểm chứng. Chọn thời gian dài hơn.');
    if (ok.length < 4) throw err('Có quá ít bộ tham số chạy được để so.');
    const P = runs.map(function (x) { return x ? sums(x.r) : null; });
    const sr = function (i, a, b) { return srOf(b - a, P[i].a[b] - P[i].a[a], P[i].b[b] - P[i].b[a]); };
    const cnt = function (i, a, b) { let n = 0; runs[i].entries.forEach(function (e) { if (e >= a && e < b) n++; }); return n; };
    // Bộ sát bên: lệch tổng cộng không quá 1,5 bước (theo bước của từng tham số), tối đa 2 × số tham số bộ gần nhất.
    const near = {};
    ok.forEach(function (i) {
      const d = [];
      ok.forEach(function (j) {
        if (i === j) return;
        let s = 0; fields.forEach(function (f) { const x = (list[i][f.id] - list[j][f.id]) / f.by; s += x * x; });
        d.push([Math.sqrt(s), j]);
      });
      d.sort(function (a, b) { return a[0] - b[0]; });
      const lim = Math.max(1.5, d.length > 1 ? d[1][0] : 0);
      near[i] = d.filter(function (x) { return x[0] <= lim + 1e-9; }).slice(0, 2 * fields.length).map(function (x) { return x[1]; });
    });
    const zone = function (i, a, b) {
      if (cnt(i, a, b) < MIN_TRADES) return null;
      const own = sr(i, a, b); if (own == null) return null;
      let s = own, n = 1; near[i].forEach(function (j) { s += sr(j, a, b) || 0; n++; });
      return s / n;
    };
    const argmax = function (a, b) { let best = -1, v = -Infinity; ok.forEach(function (i) { const z = zone(i, a, b); if (z != null && z > v) { v = z; best = i; } }); return best; };

    // 1) Chọn trước, chạy sau.
    const cut = function (k) { return Math.round(T * k / FOLDS); };
    const folds = []; let rc = [], rb = [];
    for (let k = 1; k < FOLDS; k++) {
      const a = cut(k), b = cut(k + 1), i = argmax(0, a), use = i >= 0 ? i : base;
      const x = Array.from(runs[use].r.subarray(a, b)), y = Array.from(runs[base].r.subarray(a, b));
      folds.push({ from: times[a], to: times[b - 1], pick: use, found: i >= 0, ret: curve(x).totalReturn, base: curve(y).totalReturn, trades: cnt(use, a, b) });
      rc = rc.concat(x); rb = rb.concat(y);
    }
    const yrs = (times[T - 1] - times[cut(1)]) / YEAR, chain = curve(rc, yrs), chainBase = curve(rb, yrs);

    // 2) Xác suất khớp quá mức.
    let pbo = null;
    if (ok.length >= 8) {
      const B = Array.from({ length: BLOCKS }, function (_, k) { return [Math.round(1 + (T - 1) * k / BLOCKS), Math.round(1 + (T - 1) * (k + 1) / BLOCKS)]; });
      const bl = ok.map(function (i) { return B.map(function (x) { return [x[1] - x[0], P[i].a[x[1]] - P[i].a[x[0]], P[i].b[x[1]] - P[i].b[x[0]]]; }); });
      const part = function (c, mask, want) { let n = 0, s = 0, q = 0; for (let k = 0; k < BLOCKS; k++) if (!!(mask >> k & 1) === want) { n += c[k][0]; s += c[k][1]; q += c[k][2]; } const v = srOf(n, s, q); return v == null ? -9 : v; };
      let bad = 0, all = 0;
      for (let mask = 0; mask < 1 << BLOCKS; mask++) {
        let bits = 0; for (let k = 0; k < BLOCKS; k++) bits += mask >> k & 1;
        if (bits !== BLOCKS / 2) continue;
        let bi = 0, bv = -Infinity;
        const oos = bl.map(function (c, j) { const v = part(c, mask, true); if (v > bv) { bv = v; bi = j; } return part(c, mask, false); });
        const mine = oos[bi]; let below = 0; oos.forEach(function (v) { if (v < mine) below++; else if (v === mine) below += 0.5; });
        if (below / oos.length < 0.5) bad++;
        all++;
      }
      pbo = { p: bad / all, bad: bad, all: all };
    }

    // 3) Sharpe do riêng việc thử nhiều bộ: N hiệu dụng giảm theo tương quan giữa các bộ.
    const S = ok.map(function (i) { return sr(i, 1, T) || 0; }), mean = S.reduce(function (a, b) { return a + b; }, 0) / S.length;
    const sd = Math.sqrt(S.reduce(function (a, x) { return a + (x - mean) * (x - mean); }, 0) / (S.length - 1));
    const sub = ok.filter(function (_, k) { return k % Math.ceil(ok.length / 40) === 0; }); let cs = 0, cn = 0;
    sub.forEach(function (i, x) { for (let y = x + 1; y < sub.length; y++) {
      const j = sub[y], a = runs[i].r, b = runs[j].r; let q = 0; for (let t = 1; t < T; t++) q += a[t] * b[t];
      const n = T - 1, ma = P[i].a[T] / n, mb = P[j].a[T] / n, va = P[i].b[T] / n - ma * ma, vb = P[j].b[T] / n - mb * mb;
      if (va > 1e-14 && vb > 1e-14) { cs += (q / n - ma * mb) / Math.sqrt(va * vb); cn++; }
    } });
    const rho = cn ? Math.max(0, Math.min(1, cs / cn)) : 0, N = Math.max(2, rho + (1 - rho) * ok.length), g = 0.5772;
    const luck = Math.max(0, sd * ((1 - g) * nppf(1 - 1 / N) + g * nppf(1 - 1 / (N * Math.E))));

    const rows = ok.map(function (i) { return { i: i, v: list[i], m: runs[i].m, zone: zone(i, 1, T), sharpe: sr(i, 1, T), trades: runs[i].entries.length }; })
      .sort(function (a, b) { return (b.zone == null ? -99 : b.zone) - (a.zone == null ? -99 : a.zone); });
    rows.forEach(function (r) { r.zone = r.zone == null ? null : r.zone * ann; r.sharpe = r.sharpe == null ? null : r.sharpe * ann; });
    const best = rows[0], bs = (best.sharpe || 0) / ann;
    // Độ chắc: xác suất Sharpe thật của bộ tốt nhất cao hơn mức do may (Sharpe đã trừ phần thử nhiều lần, có xét lệch và đuôi dày).
    let k3 = 0, k4 = 0; const rr = runs[best.i].r, mu = P[best.i].a[T] / (T - 1), vv = P[best.i].b[T] / (T - 1) - mu * mu, ss = Math.sqrt(vv) || 1;
    for (let t = 1; t < T; t++) { const z = (rr[t] - mu) / ss; k3 += z * z * z; k4 += z * z * z * z; }
    k3 /= T - 1; k4 /= T - 1;
    const sure = ncdf((bs - luck) * Math.sqrt(T - 2) / Math.sqrt(Math.max(1e-6, 1 - k3 * bs + (k4 - 1) / 4 * bs * bs)));

    // Ảnh hưởng từng tham số: Sharpe trung bình của mọi bộ có giá trị đó.
    const sens = fields.map(function (f) {
      const g2 = {}; ok.forEach(function (i, k) { const v = list[i][f.id]; (g2[v] = g2[v] || []).push(S[k]); });
      const vals = Object.keys(g2).map(Number).sort(function (a, b) { return a - b; }).map(function (v) { return { v: v, s: g2[v].reduce(function (a, b) { return a + b; }, 0) / g2[v].length * ann, n: g2[v].length }; });
      const ss2 = vals.map(function (x) { return x.s; });
      return { id: f.id, label: f.label, vals: vals, range: Math.max.apply(null, ss2) - Math.min.apply(null, ss2) };
    });

    const distinct = new Set(folds.map(function (x) { return x.pick; })).size;
    const out = { rows: rows, best: best, base: base, folds: folds, chain: chain, chainBase: chainBase, pbo: pbo, luck: luck * ann, sure: sure, tried: ok.length, sens: sens, distinct: distinct };
    [chain, chainBase].forEach(function (c) { c.sharpe = c.sr == null ? null : c.sr * ann; });
    out.level = verdict(out);
    return out;
  }

  // 'few' | 'none' (chọn trước chạy sau vẫn lỗ) | 'keep' (nên giữ tham số đang dùng) | 'ok'.
  function verdict(o) {
    if (!o.best || o.best.zone == null || o.best.trades < 20) return 'few';
    if (!(o.chain.cagr > 0)) return 'none';
    if (o.best.i === o.base) return 'keep';
    if (o.chain.cagr <= (o.chainBase.cagr || 0) || (o.pbo && o.pbo.p > 0.4) || o.sure < 0.9) return 'keep';
    return 'ok';
  }

  VST.quantOpt = { MAX_FIELDS: MAX_FIELDS, fieldsOf: fieldsOf, valuesOf: valuesOf, combos: combos, applyTo: applyTo, optsOf: optsOf, pack: pack, analyse: analyse };
})();
