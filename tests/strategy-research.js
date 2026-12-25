// Nghiên cứu điểm mua trên giá thật (nạp cùng tests/strategy-audit.html, chế độ feat | model | rule | score | cond | edge | short | wf | entry | mkt | dip | scan | persist | lab | sig | exit). Không nạp ở trang nào của web.
// feat: mỗi đặc điểm của mã cuối phiên i xếp hạng trong ngày, chia 10 nhóm, đo mức hơn rổ sau N phiên (mua mở cửa phiên sau) ở hai giai đoạn.
// model: hồi quy ridge trên thứ hạng trong ngày, học các năm trước rồi chấm năm sau (không nhìn trước), xem top K mỗi phiên lãi thật bao nhiêu.
(function (root) {
  const VST = root.VST, A = VST.audit, M = A.modes, day = A.day, pc = A.pc, mean = A.mean, f1 = A.f1;
  const NAMES = ['r1', 'r3', 'r5', 'r10', 'r20', 'r60', 'r120', 'mom12', 'hi20', 'hi60', 'hi250', 'lo60', 'vr1', 'vr5', 'cpos', 'gap', 'atr', 'ma20', 'ma50', 'ma200', 'rsi2', 'rsi14',
    'tight10', 'updn', 'val', 'max20', 'body', 'wickdn', 'ovn20', 'intra20', 'vstd', 'sec5', 'sec1', 'since20', 'streak', 'illiq'];

  // Đặc điểm của mọi phiên đủ thanh khoản: X[đặc điểm] = Float32Array theo hàng; hàng = (ngày, mã, i).
  function table(P, opts) {
    const H = opts.h || [2, 4, 9, 19];
    let n = 0;
    P.syms.forEach((s) => { const x = P.S[s]; for (let i = 60; i < x.bars.length - 1; i++) if (x.ok[i] && x.bars[i].time >= opts.from) n++; });
    const X = {}; NAMES.forEach((k) => { X[k] = new Float32Array(n).fill(NaN); });
    const Y = H.map(() => new Float32Array(n).fill(NaN)), YC = H.map(() => new Float32Array(n).fill(NaN)), D = new Int32Array(n), S = new Int32Array(n), I = new Int32Array(n);
    let r = 0;
    const sec = new Map();
    P.syms.forEach((s, si) => {
      const x = P.S[s], b = x.bars, N = b.length, ind = VST.indicators;
      const c = b.map((q) => q.close), v = b.map((q) => q.volume), h = b.map((q) => q.high), l = b.map((q) => q.low);
      const m20 = ind.sma(c, 20), m50 = ind.sma(c, 50), m200 = ind.sma(c, 200), v20 = ind.sma(v, 20), v50 = ind.sma(v, 50), v5 = ind.sma(v, 5), atr = ind.atr(h, l, c, 14), r2 = ind.rsi(c, 2), r14 = ind.rsi(c, 14);
      const h20 = ind.highest(h, 20), h60 = ind.highest(h, 60), h250 = ind.highest(h, 250), l60 = ind.lowest(l, 60), h10 = ind.highest(h, 10), l10 = ind.lowest(l, 10);
      const ret = (i, k) => (i >= k ? c[i] / c[i - k] - 1 : NaN);
      let streak = 0;
      for (let i = 1; i < N - 1; i++) {
        streak = c[i] > c[i - 1] ? Math.max(1, streak + 1) : c[i] < c[i - 1] ? Math.min(-1, streak - 1) : 0;
        if (i < 60 || !x.ok[i] || b[i].time < opts.from) continue;
        D[r] = day(b[i].time); S[r] = si; I[r] = i;
        X.r1[r] = ret(i, 1); X.r3[r] = ret(i, 3); X.r5[r] = ret(i, 5); X.r10[r] = ret(i, 10); X.r20[r] = ret(i, 20); X.r60[r] = ret(i, 60); X.r120[r] = ret(i, 120);
        X.mom12[r] = i >= 250 ? c[i - 20] / c[i - 250] - 1 : NaN;
        X.hi20[r] = c[i] / h20[i]; X.hi60[r] = c[i] / h60[i]; X.hi250[r] = h250[i] ? c[i] / h250[i] : NaN; X.lo60[r] = c[i] / l60[i];
        X.vr1[r] = v20[i - 1] > 0 ? v[i] / v20[i - 1] : NaN; X.vr5[r] = v50[i] > 0 ? v5[i] / v50[i] : NaN;
        X.cpos[r] = h[i] > l[i] ? (c[i] - l[i]) / (h[i] - l[i]) : 0.5; X.gap[r] = b[i].open / c[i - 1] - 1; X.body[r] = c[i] / b[i].open - 1;
        X.wickdn[r] = (Math.min(c[i], b[i].open) - l[i]) / c[i];
        X.atr[r] = atr[i] / c[i]; X.ma20[r] = c[i] / m20[i] - 1; X.ma50[r] = c[i] / m50[i] - 1; X.ma200[r] = m200[i] ? c[i] / m200[i] - 1 : NaN;
        X.rsi2[r] = r2[i]; X.rsi14[r] = r14[i]; X.tight10[r] = h10[i] / l10[i] - 1; X.streak[r] = streak;
        let up = 0, dn = 0, val = 0, mx = -1, ov = 0, it = 0, vs = 0, vv = 0, il = 0, hiAt = i;
        for (let j = i - 19; j <= i; j++) {
          const q = c[j] / c[j - 1] - 1; if (q > 0) up += v[j]; else if (q < 0) dn += v[j];
          const w = b[j].val || c[j] * 1000 * v[j]; val += w; mx = Math.max(mx, q); ov += b[j].open / c[j - 1] - 1; it += c[j] / b[j].open - 1; vs += v[j]; vv += v[j] * v[j]; if (w > 0) il += Math.abs(q) / w * 1e9;
          if (h[j] >= h20[i]) hiAt = j;
        }
        X.updn[r] = up / Math.max(1, dn); X.val[r] = val / 20; X.max20[r] = mx; X.ovn20[r] = ov; X.intra20[r] = it; X.vstd[r] = Math.sqrt(Math.max(0, vv / 20 - vs * vs / 400)) / Math.max(1, vs / 20); X.illiq[r] = il; X.since20[r] = i - hiAt;
        const key = D[r] + '|' + x.sector; let a = sec.get(key); if (!a) sec.set(key, a = [0, 0, 0]); a[0]++; a[1] += X.r5[r]; a[2] += X.r1[r];
        if (!(b[i + 1].open >= c[i] * (1 + A.band(x.ex, b[i + 1].time)) * 0.995) && b[i + 1].volume > 0) {
          const o = P.O.get(D[r] === day(b[i + 1].time) ? D[r] : day(b[i + 1].time)), c0 = P.C.get(D[r]);
          H.forEach((k, z) => {
            const m = i + 1 + k; if (m >= N) return;
            for (let j = i + 1; j <= m; j++) if (Math.abs(c[j] / c[j - 1] - 1) > 0.25) return;
            const e = P.C.get(day(b[m].time));
            if (o && e) Y[z][r] = c[m] / b[i + 1].open - e / o;
            if (c0 && e) YC[z][r] = c[m - 1] / c[i] - P.C.get(day(b[m - 1].time)) / c0;
          });
        }
        r++;
      }
    });
    for (let q = 0; q < n; q++) { const a = sec.get(D[q] + '|' + P.S[P.syms[S[q]]].sector); if (a && a[0] >= 3) { X.sec5[q] = a[1] / a[0]; X.sec1[q] = a[2] / a[0]; } }
    // Gom hàng theo ngày.
    const ord = Array.from({ length: n }, (_, q) => q).sort((p, q) => D[p] - D[q]);
    const groups = []; let g = null;
    ord.forEach((q) => { if (!g || D[g[0]] !== D[q]) groups.push(g = []); g.push(q); });
    return { n: n, X: X, Y: Y, YC: YC, D: D, S: S, I: I, groups: groups, H: H };
  }
  // Thứ hạng trong ngày −0,5 … 0,5 (thiếu = 0).
  function ranks(T, k) {
    const x = T.X[k], out = new Float32Array(T.n);
    T.groups.forEach((g) => {
      const a = g.filter((q) => isFinite(x[q])).sort((p, q) => x[p] - x[q]);
      const m = a.length; if (m < 10) return;
      for (let i = 0; i < m;) { let j = i; while (j + 1 < m && x[a[j + 1]] === x[a[i]]) j++; const v = ((i + j) / 2) / (m - 1) - 0.5; for (let q = i; q <= j; q++) out[a[q]] = v; i = j + 1; }
    });
    return out;
  }

  M.feat = async function (P, opts, log, tick, q) {
    const T = table(P, opts), cutD = opts.cut / 86400, z = opts.z == null ? 1 : opts.z;
    log(T.n + ' phiên × mã, ' + T.groups.length + ' phiên. Mỗi dòng: hơn rổ % sau ' + (T.H[z] + 1) + ' phiên theo nhóm 1 (thấp nhất) … 10 (cao nhất), học | kiểm chứng, IC = tương quan hạng TB theo ngày (t)');
    const want = (q.get('ids') || '').split(',').filter(Boolean);
    for (const k of NAMES.filter((x) => !want.length || want.indexOf(x) >= 0)) {
      const R = ranks(T, k), Y = T.Y[z];
      const s = [0, 1].map(() => Array.from({ length: 10 }, () => [0, 0])), ic = [[], []];
      T.groups.forEach((g) => {
        const p = T.D[g[0]] >= cutD ? 1 : 0; let sx = 0, m = 0;
        const ys = g.filter((r) => isFinite(Y[r])).sort((a, b) => Y[a] - Y[b]);
        ys.forEach((r, i) => { const d = Math.min(9, Math.floor((R[r] + 0.5) * 10)); s[p][d][0]++; s[p][d][1] += Y[r]; sx += R[r] * (i / Math.max(1, ys.length - 1) - 0.5); m++; });
        if (m >= 30) ic[p].push(sx / m * 12);
      });
      log(k + ' | ' + s.map((a, p) => a.map((c) => pc(c[1] / Math.max(1, c[0]))).join(' ') + ' IC ' + f1(mean(ic[p]), 3) + ' (' + f1(A.tstat(ic[p]) / Math.sqrt(T.H[z] + 1)) + ')').join(' | '));
      await tick();
    }
  };

  // Ridge: beta = (X'X + λI)^-1 X'y.
  function solve(G, g) {
    const n = g.length, a = G.map((r, i) => r.concat([g[i]]));
    for (let i = 0; i < n; i++) {
      let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
      [a[i], a[p]] = [a[p], a[i]];
      for (let j = 0; j < n; j++) if (j !== i) { const f = a[j][i] / a[i][i]; for (let k = i; k <= n; k++) a[j][k] -= f * a[i][k]; }
    }
    return a.map((r, i) => r[n] / r[i]);
  }
  M.model = async function (P, opts, log, tick, q) {
    const T = table(P, opts), z = opts.z == null ? 1 : opts.z, keys = opts.keys || NAMES, Y = T.Y[z], lam = opts.lam || 0.02;
    const R = {}; for (const k of keys) { R[k] = ranks(T, k); await tick(); }
    const K = keys.length, yearOf = (d) => new Date(d * 86400000).getUTCFullYear();
    // Tích lũy theo năm để học các năm trước.
    const byY = {};
    T.groups.forEach((g) => {
      const y = yearOf(T.D[g[0]]), a = byY[y] = byY[y] || { G: Array.from({ length: K }, () => new Float64Array(K)), g: new Float64Array(K), n: 0 };
      const w = 1 / g.length;
      g.forEach((r) => {
        const yy = Y[r]; if (!isFinite(yy)) return; const c = Math.max(-0.2, Math.min(0.2, yy));
        for (let i = 0; i < K; i++) { const v = R[keys[i]][r]; if (!v) continue; a.g[i] += w * v * c; const Gi = a.G[i]; for (let j = 0; j < K; j++) Gi[j] += w * v * R[keys[j]][r]; }
      });
      a.n++;
    });
    const years = Object.keys(byY).map(Number).sort();
    const res = {}; let last = null;
    const tops = opts.tops || [5, 10, 20], cost = 0.006;
    for (const y of years) {
      if (y < years[0] + (opts.train || 4)) continue;
      const G = Array.from({ length: K }, () => new Array(K).fill(0)), g = new Array(K).fill(0); let n = 0;
      years.filter((t) => t < y).forEach((t) => { const a = byY[t]; n += a.n; for (let i = 0; i < K; i++) { g[i] += a.g[i]; for (let j = 0; j < K; j++) G[i][j] += a.G[i][j]; } });
      for (let i = 0; i < K; i++) G[i][i] += lam * n;
      const beta = last = solve(G, g);
      const dec = Array.from({ length: 10 }, () => [0, 0]), tp = tops.map(() => []), tr = tops.map(() => []);
      T.groups.forEach((gr) => {
        if (yearOf(T.D[gr[0]]) !== y) return;
        const sc = gr.map((r) => { let s = 0; for (let i = 0; i < K; i++) s += beta[i] * R[keys[i]][r]; return [s, r]; }).sort((a, b) => b[0] - a[0]);
        sc.forEach((a, i) => { const v = Y[a[1]]; if (isFinite(v)) { const d = dec[Math.min(9, Math.floor(i / sc.length * 10))]; d[0]++; d[1] += v; } });
        tops.forEach((k, t) => { const v = sc.slice(0, k).map((a) => Y[a[1]]).filter(isFinite); if (v.length) tp[t].push(mean(v)); });
      });
      res[y] = tp;
      log(y + ': nhóm điểm cao → thấp ' + dec.map((d) => pc(d[1] / Math.max(1, d[0]))).join(' ') + ' | top ' + tops.map((k, t) => k + ': ' + pc(mean(tp[t])) + ' (t' + f1(A.tstat(tp[t]) / Math.sqrt(T.H[z] + 1)) + ')').join(', '));
      await tick();
    }
    log('Mọi năm kiểm chứng: ' + tops.map((k, t) => { const a = [].concat.apply([], Object.keys(res).map((y) => res[y][t])); return 'top ' + k + ' hơn rổ ' + pc(mean(a)) + '% chưa trừ phí (phí ~' + cost * 100 + '%), t' + f1(A.tstat(a) / Math.sqrt(T.H[z] + 1)); }).join('; '));
    log('Hệ số lần học cuối: ' + keys.map((k, i) => [k, last[i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map((a) => a[0] + ' ' + f1(a[1] * 100, 2)).join(', '));
  };
  A.table = table; A.ranks = ranks; A.NAMES = NAMES;

  // Luật Hôm nay (VST.daily.metricsAt) và Mua gì ngày mai (VST.tomorrow.evaluate) trên lịch sử dài: thống kê theo giai đoạn, theo điểm.
  M.rule = async function (P, opts, log, tick) {
    const D = VST.daily, TM = VST.tomorrow, o = Object.assign({}, D.BUY, opts.buy || {}), ex = opts.exit || A.FAST;
    const groups = {}; const add = (k, t) => { (groups[k] = groups[k] || []).push(t); };
    let n = 0;
    for (const s of P.syms) {
      const x = P.S[s], busy = {};
      for (let i = 61; i < x.bars.length - 3; i++) {
        if (!x.ok[i] || x.bars[i].time < opts.from) continue;
        const put = (k, sc) => {
          if (busy[k] > i) return;
          const t = A.trade(P, x, i, ex); if (!t) return;
          busy[k] = t.m; t.score = sc; t.f5 = A.forward(P, x, i, 4); t.f10 = A.forward(P, x, i, 9); add(k, t);
        };
        const m = D.metricsAt(x.bars, i, x.ex, o);
        if (m && m.buy) put('homnay', D.score(m, false, false));
        if (opts.tomorrow !== false) TM.evaluate(x.bars, i, x.ex).forEach((r) => put(r.id, r.score));
      }
      if (++n % 40 === 0) await tick();
    }
    const show = (k, l) => { const a = A.split(l, opts.cut), fw = (l2, key) => pc(mean(l2.map((t) => t[key]).filter((v) => v != null))); const p1 = l.filter((t) => t.t < opts.cut), p2 = l.filter((t) => t.t >= opts.cut);
      log(k + ' | ' + A.row(a[0]) + ' f5 ' + fw(p1, 'f5') + ' f10 ' + fw(p1, 'f10') + ' | ' + A.row(a[1]) + ' f5 ' + fw(p2, 'f5') + ' f10 ' + fw(p2, 'f10')); };
    Object.keys(groups).forEach((k) => {
      show(k, groups[k]);
      const sc = groups[k].map((t) => t.score).sort((a, b) => a - b), q1 = sc[Math.floor(sc.length / 3)], q2 = sc[Math.floor(sc.length * 2 / 3)];
      show('  điểm < ' + q1, groups[k].filter((t) => t.score < q1)); show('  điểm ' + q1 + '–' + q2, groups[k].filter((t) => t.score >= q1 && t.score < q2)); show('  điểm ≥ ' + q2, groups[k].filter((t) => t.score >= q2));
    });
  };

  // score: điểm cố định = tổng trọng số × thứ hạng trong ngày (json.w = { đặc điểm: trọng số }). In theo năm: nhóm điểm, top K; rồi top K với
  // từng cách thoát; rồi điểm này tách được tín hiệu của từng luật / chiến lược hay không (json.trig = danh sách id, mặc định các luật của web).
  function scoreOf(T, w) {
    const out = new Float32Array(T.n);
    Object.keys(w).forEach((k) => { const R = ranks(T, k); for (let i = 0; i < T.n; i++) out[i] += w[k] * R[i]; });
    // Quy về phần trăm trong ngày (0 … 1).
    const pr = new Float32Array(T.n);
    T.groups.forEach((g) => { const a = g.slice().sort((p, q) => out[p] - out[q]); a.forEach((r, i) => { pr[r] = a.length > 1 ? i / (a.length - 1) : 0.5; }); });
    return pr;
  }
  M.score = async function (P, opts, log, tick) {
    const T = table(P, opts), pr = scoreOf(T, opts.w || {}), yearOf = (d) => new Date(d * 86400000).getUTCFullYear();
    await tick();
    [[T.Y, 'mua mở cửa phiên sau'], [T.YC, 'mua giá đóng cửa phiên báo']].forEach((yy) => {
      if (opts.brief && yy[0] === T.YC) return;
      T.H.forEach((h, z) => {
        const Y = yy[0][z], dec = [0, 1].map(() => Array.from({ length: 10 }, () => [0, 0])), top = [[], []], yr = {};
        T.groups.forEach((g) => {
          const p = T.D[g[0]] * 86400 >= opts.cut ? 1 : 0, y = yearOf(T.D[g[0]]);
          const a = g.slice().sort((q, r) => pr[r] - pr[q]);
          a.forEach((r) => { if (isFinite(Y[r])) { const d = dec[p][9 - Math.min(9, Math.floor(pr[r] * 10))]; d[0]++; d[1] += Y[r]; } });
          const v = a.slice(0, 10).map((r) => Y[r]).filter(isFinite); if (v.length) { const m = mean(v); top[p].push(m); (yr[y] = yr[y] || []).push(m); }
        });
        log(yy[1] + ', sau ' + (h + 1) + ' phiên: ' + dec.map((d) => d.map((c) => pc(c[1] / Math.max(1, c[0]))).join(' ')).join(' | ') + ' || top 10 ' + top.map((t) => pc(mean(t)) + ' (t' + f1(A.tstat(t) / Math.sqrt(h + 1)) + ')').join(' | ') +
          (h === 4 || h === 9 ? ' || theo năm ' + Object.keys(yr).map((y) => y.slice(2) + ':' + pc(mean(yr[y]))).join(' ') : ''));
      });
    });
    await tick();
    const at = P.syms.map(() => new Map()); for (let r = 0; r < T.n; r++) at[T.S[r]].set(T.I[r], pr[r]);
    // Top K mỗi phiên, từng cách thoát (mỗi mã một lệnh một lúc), lãi sau phí.
    const K = opts.k || 10, picks = [];
    T.groups.forEach((g) => g.slice().sort((q, r) => pr[r] - pr[q]).slice(0, K).forEach((r) => picks.push(r)));
    const exits = opts.exits || [{ tp: 0.06, sl: 0.03, hold: 3 }, { hold: 4 }, { hold: 9 }, { hold: 19 }, { sl: 0.05, hold: 9 }, { sl: 0.07, hold: 19 }, { tp: 0.1, sl: 0.05, hold: 19 }, { sl: 0.07, hold: 39 }];
    for (const ex of exits) {
      const busy = {}, l = [];
      picks.forEach((r) => { const s = T.S[r]; if (busy[s] > T.D[r]) return; const x = P.S[P.syms[s]], t = A.trade(P, x, T.I[r], ex); if (!t) return; busy[s] = day(x.bars[t.m].time); l.push(t); });
      const a = A.split(l, opts.cut); log('top ' + K + ' thoát ' + JSON.stringify(ex) + ' | ' + A.row(a[0]) + ' | ' + A.row(a[1])); await tick();
    }
    // Luật có sẵn × điểm.
    const D = VST.daily, TM = VST.tomorrow, bt = VST.backtest, ids = opts.trig || ['homnay', 'tomorrow'], ex = opts.exit || { hold: 4 };
    const G = {}, put = (k, t) => { (G[k] = G[k] || []).push(t); };
    let n = 0;
    for (let si = 0; si < P.syms.length; si++) {
      const x = P.S[P.syms[si]], m = at[si]; if (!m.size) continue;
      const sig = {}; ids.forEach((id) => { if (bt.STRATEGIES[id]) sig[id] = bt.STRATEGIES[id].signals(x.bars, bt.defaultParams(id), { index: P.index }).entry; });
      m.forEach((p, i) => {
        const hit = [];
        if (ids.indexOf('homnay') >= 0) { const q = D.metricsAt(x.bars, i, x.ex, D.BUY); if (q && q.buy) hit.push('homnay'); }
        if (ids.indexOf('tomorrow') >= 0) TM.evaluate(x.bars, i, x.ex).forEach((r) => hit.push(r.id));
        Object.keys(sig).forEach((id) => { if (sig[id][i]) hit.push(id); });
        if (!hit.length) return;
        const t = A.trade(P, x, i, ex); if (!t) return;
        hit.forEach((h) => put(h + (p >= 0.9 ? ' điểm ≥ 90' : p >= 0.7 ? ' điểm 70–90' : p >= 0.3 ? ' điểm 30–70' : ' điểm < 30'), t));
      });
      if (++n % 60 === 0) await tick();
    }
    Object.keys(G).sort().forEach((k) => { const a = A.split(G[k], opts.cut); log(k + ' | ' + A.row(a[0]) + ' | ' + A.row(a[1])); });
  };
  // cond: đo bất kỳ điều kiện nào ghép từ URL, không cần sửa mã. json = { w: trọng số điểm, rows: [{ n: tên, c: [[đặc điểm, từ, đến], …] }] }.
  // Đặc điểm thô (r1, vr1, hi250…), '#tên' = thứ hạng trong ngày 0…1, 'pr' = điểm tổng 0…1, 'mk50' / 'mk20' = rổ chia đều so MA50 / MA20 (−/+),
  // 'brk20' / 'brk55' = đóng cửa so với đỉnh 20 / 55 phiên TRƯỚC (tỷ lệ −1), 'sb' = số phiên từ lần vượt đỉnh 20 phiên gần nhất, 'prP' = điểm phiên trước.
  M.cond = async function (P, opts, log, tick) {
    const T = table(P, opts), pr = scoreOf(T, opts.w || {}), X = Object.assign({ pr: pr }, T.X), n = T.n;
    const used = new Set(); (opts.rows || []).forEach((r) => r.c.forEach((c) => used.add(c[0])));
    used.forEach((k) => { if (k[0] === '#') { const R = ranks(T, k.slice(1)); X[k] = R.map((v) => v + 0.5); } });
    const C = P.days.map((d) => P.C.get(d)), ma = (k) => { const m = new Map(); let s = 0; C.forEach((v, i) => { s += v; if (i >= k) s -= C[i - k]; if (i >= k - 1) m.set(P.days[i], v / (s / k) - 1); }); return m; };
    const m50 = ma(50), m20 = ma(20);
    ['mk50', 'mk20', 'brk20', 'brk55', 'sb', 'prP', 'abs'].forEach((k) => { X[k] = new Float32Array(n).fill(NaN); });
    const seen = P.syms.map(() => ({}));
    for (let r = 0; r < n; r++) {
      const b = P.S[P.syms[T.S[r]]].bars, i = T.I[r]; X.mk50[r] = m50.get(T.D[r]); X.mk20[r] = m20.get(T.D[r]);
      const hh = (j, k) => { let h = 0; for (let q = Math.max(0, j - k); q < j; q++) h = Math.max(h, b[q].high); return h; };
      X.brk20[r] = b[i].close / hh(i, 20) - 1; X.brk55[r] = b[i].close / hh(i, 55) - 1;
      const o = seen[T.S[r]]; if (X.brk20[r] > 0) o.at = i; X.sb[r] = o.at != null ? i - o.at : 999;
      X.prP[r] = o.i === i - 1 ? o.pr : NaN; o.i = i; o.pr = pr[r];
      if (i + 10 < b.length && isFinite(T.Y[2][r])) X.abs[r] = b[i + 10].close / b[i + 1].open - 1;
    }
    await tick();
    log('mỗi ô: số phiên × mã, hơn rổ % sau 3 / 5 / 10 / 20 phiên (t của 10 phiên), lãi thô 10 phiên %, tỷ lệ tăng sau 10 phiên; học | kiểm chứng; năm dương');
    // r.x = [[lãi, lỗ, giữ], …]: chạy thử thành lệnh thật (tối đa r.top mã điểm cao nhất mỗi phiên, mỗi mã một lệnh một lúc), sau phí.
    const sim = async function (R, hit) {
      const by = new Map(); hit.forEach((r) => { const d = T.D[r]; if (!by.has(d)) by.set(d, []); by.get(d).push(r); });
      const days = Array.from(by.keys()).sort((p, q) => p - q);
      for (const e of R.x) {
        const ex = { tp: e[0], sl: e[1], hold: e[2] }, busy = {}, l = [];
        days.forEach((d) => by.get(d).sort((p, q) => pr[q] - pr[p]).slice(0, R.top || 10).forEach((r) => {
          const si = T.S[r]; if (busy[si] > d) return; const x = P.S[P.syms[si]], t = A.trade(P, x, T.I[r], ex); if (!t) return; busy[si] = day(x.bars[t.m].time); l.push(t);
        }));
        const a = A.split(l, opts.cut); log('   lệnh ' + JSON.stringify(e) + ' | ' + A.row(a[0]) + ' | ' + A.row(a[1])); await tick();
      }
    };
    for (const R of opts.rows || []) {
      const hit = [];
      const acc = [0, 1].map(() => ({ n: 0, y: T.H.map(() => [0, 0]), a: [0, 0, 0], d: new Map(), c: T.H.map(() => [0, 0]) })), yr = {};
      for (let r = 0; r < n; r++) {
        let ok = true; for (const c of R.c) { const v = X[c[0]][r]; if (!(v >= c[1] && v < c[2])) { ok = false; break; } }
        if (!ok) continue;
        if (R.x) hit.push(r);
        const a = acc[T.D[r] * 86400 >= opts.cut ? 1 : 0]; a.n++;
        T.H.forEach((h, z) => { const v = T.Y[z][r]; if (isFinite(v)) { a.y[z][0]++; a.y[z][1] += v; } const u = T.YC[z][r]; if (isFinite(u)) { a.c[z][0]++; a.c[z][1] += u; } });
        if (isFinite(X.abs[r])) { a.a[0]++; a.a[1] += X.abs[r]; if (X.abs[r] > 0) a.a[2]++; }
        const v = T.Y[2][r]; if (isFinite(v)) { const w = Math.floor((T.D[r] + 3) / 14); if (!a.d.has(w)) a.d.set(w, []); a.d.get(w).push(v); const y = new Date(T.D[r] * 86400000).getUTCFullYear(); (yr[y] = yr[y] || []).push(v); }
      }
      log(R.n + ' | ' + acc.map((a) => a.n + ' ' + a.y.map((c) => pc(c[1] / Math.max(1, c[0]))).join('/') + ' (t' + f1(A.tstat(Array.from(a.d.values()).map(mean))) + ') ' + pc(a.a[1] / Math.max(1, a.a[0])) + ' ' + Math.round(100 * a.a[2] / Math.max(1, a.a[0])) + '%').join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length + (opts.close ? ' | mua giá đóng cửa: ' + acc.map((a) => a.c.map((c) => pc(c[1] / Math.max(1, c[0]))).join('/')).join(' | ') : ''));
      await tick();
      if (R.x) await sim(R, hit);
    }
  };
  // edge: kiểm đúng mã đang chạy trên web (js/edge.js): nhóm điểm, từng loại điểm mua, từng tiêu chí Mua gì ngày mai chia theo điểm.
  // Mỗi ô: số phiên × mã, hơn rổ % sau 5 / 10 / 20 phiên (chưa trừ phí ~0,6%), t của 10 phiên (theo cụm 2 tuần), tỷ lệ hơn rổ sau 10 phiên; học | kiểm chứng; số năm dương.
  M.edge = async function (P, opts, log, tick) {
    const E = VST.edge, TM = VST.tomorrow, D = VST.daily, H = [4, 9, 19];
    const bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    let mk = null;
    if (P.index && opts.mkt) { const ix = P.index, lv = new Map(); for (let i = 50; i < ix.length; i++) { const q = D.marketState(ix.slice(i - 59 < 0 ? 0 : i - 59, i + 1)); if (q) lv.set(E.vnDay(ix[i].time), q.level); } mk = (d) => lv.get(d); }
    const G = {}, order = [];
    const put = (k, d, y) => { let g = G[k]; if (!g) { g = G[k] = []; order.push(k); } g.push([d, y]); };
    let c = 0;
    for (const d of pn.days) {
      if (d * 86400 < opts.from) continue;
      pn.at.get(d).forEach((r) => {
        const x = P.S[r.symbol], y = H.map((h) => A.forward(P, x, r.i, h));
        if (y[1] == null) return;
        put('điểm ' + Math.min(9, Math.floor(r.score / 10)) + '0', d, y);
        if (r.kind) put('loại ' + r.kind, d, y);
        if (r.f.brk20 > 0) put('vượt đỉnh hôm nay, điểm ' + (r.score >= 80 ? '≥ 80' : r.prev >= 80 ? '< 80, phiên trước ≥ 80' : '< 80, phiên trước < 80'), d, y);
        if (mk) { // lãi thật (không trừ mức chung), đã trừ phí 0,6%, theo trạng thái VN-Index ở phiên tín hiệu
          const lv = mk(d), raw = H.map((h) => { const e = r.i + 1 + h; return e < x.bars.length ? x.bars[e].close / x.bars[r.i + 1].open - 1.006 : null; });
          if (lv && raw[1] != null) { put('lãi thật cả rổ, thị trường ' + lv, d, raw); if (r.kind === 'retest' || ((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80)) put('lãi thật điểm mua, thị trường ' + lv, d, raw); }
        }
        if (r.kind === 'retest' && r.score >= 90) put('retest ≥ 90', d, y);
        const bin = r.score >= 80 ? ' ≥ 80' : r.score >= 50 ? ' 50–80' : ' < 50';
        TM.evaluate(x.bars, r.i, x.ex).forEach((q) => { put(q.id, d, y); put(q.id + bin, d, y); });
        const m = D.metricsAt(x.bars, r.i, x.ex, D.BUY); if (m && m.buy) { put('luật cũ Hôm nay', d, y); put('luật cũ Hôm nay' + bin, d, y); }
      });
      if (++c % 200 === 0) await tick();
    }
    const cutD = opts.cut / 86400;
    order.sort().forEach((k) => {
      const yr = {};
      const s = [0, 1].map((p) => {
        const l = G[k].filter((q) => (q[0] >= cutD ? 1 : 0) === p), w = new Map();
        l.forEach((q) => { const z = Math.floor((q[0] + 3) / 14); if (!w.has(z)) w.set(z, []); w.get(z).push(q[1][1]); const y = new Date(q[0] * 86400000).getUTCFullYear(); (yr[y] = yr[y] || []).push(q[1][1]); });
        return l.length + ' ' + H.map((_, z) => pc(mean(l.map((q) => q[1][z]).filter((v) => v != null)))).join('/') + ' t' + f1(A.tstat(Array.from(w.values()).map(mean))) + ' ' + Math.round(100 * l.filter((q) => q[1][1] > 0).length / Math.max(1, l.length)) + '%';
      });
      log(k + ' | ' + s.join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length);
    });
  };
  // Điểm mua hợp với giữ vài phiên: chia điểm mua của VST.edge theo từng điều kiện phụ, đo sau 3 / 5 / 10 phiên. Mỗi ô: hơn mức chung | lãi thật sau phí 0,6%.
  M.short = async function (P, opts, log, tick) {
    const E = VST.edge, H = [2, 4, 9], bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    const ix = new Map(); P.index.forEach((b, i) => { if (i >= 100) { let m = 0; for (let j = i - 99; j <= i; j++) m += P.index[j].close; let m20 = 0; for (let j = i - 19; j <= i; j++) m20 += P.index[j].close; ix.set(E.vnDay(b.time), { a: b.close > m / 100, a20: b.close > m20 / 20, r1: b.close / P.index[i - 1].close - 1, r5: b.close / P.index[i - 5].close - 1 }); } });
    const G = {}, put = (k, d, v) => { (G[k] = G[k] || []).push([d, v]); };
    const streak = new Map(), sig = {}; let lost = 0, tot = 0;
    for (const d of pn.days) {
      const rows = Array.from(pn.at.get(d).values()), I = ix.get(d);
      const up = rows.filter((r) => r.f.r1 > 0).length / rows.length, hi = rows.filter((r) => r.f.hi60 >= 0.97).length / rows.length;
      const sec = {}; rows.forEach((r) => { if (isFinite(r.f.sec5)) sec[r.sector] = r.f.sec5; }); const sr = Object.keys(sec).sort((a, b) => sec[b] - sec[a]);
      const buys = rows.filter((r) => r.kind === 'retest' || ((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80)), now = new Map();
      buys.forEach((r) => now.set(r.symbol, (streak.get(r.symbol) || 0) + 1));
      streak.clear(); now.forEach((v, k) => streak.set(k, v));
      if (d * 86400 < opts.from) continue;
      rows.forEach((r) => {
        const x = P.S[r.symbol], b = x.bars, f = r.f, k = r.i + 1, buy = r.kind === 'retest' || ((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80);
        const dip = r.score >= 80 && f.r3 <= -0.04, tight = r.score >= 80;
        if (!buy && !dip && !tight) return;
        if (buy) { tot++; if (k + 9 >= b.length && b[b.length - 1].time < P.index[P.index.length - 20].time) lost++; (sig[r.symbol] = sig[r.symbol] || []).push([r.i, r.kind, I]); }
        const ex = H.map((h) => A.forward(P, x, r.i, h)); if (ex[2] == null) return;
        const v = [ex, H.map((h) => b[k + h].close / b[k].open - 1.006)], q = (n) => put(n, d, v);
        if (dip) q('điểm≥80 và 3 phiên giảm ≥4%'); if (r.score >= 80 && f.r3 <= -0.06) q('điểm≥80 và 3 phiên giảm ≥6%');
        if (r.score >= 80 && f.r1 <= -0.03) q('điểm≥80 và phiên giảm ≥3%');
        if (r.score >= 95) q('điểm≥95, không cần điểm mua');
        if (!buy) return;
        const gap = b[k].open / b[k - 1].close - 1, st = now.get(r.symbol), n = buys.length;
        q('0 mọi điểm mua'); q('1 ' + r.kind);
        q('2 phiên liền ' + (st >= 6 ? '6+' : st >= 3 ? '3-5' : st));
        q('3 điểm ' + (r.score >= 95 ? '95+' : r.score >= 90 ? '90-94' : '80-89'));
        q('4 lùi ' + (f.brk20 > 0 ? 'a vượt' : f.brk20 > -0.01 ? 'b 0-1%' : f.brk20 > -0.02 ? 'c 1-2%' : f.brk20 > -0.04 ? 'd 2-4%' : 'e 4-6%'));
        q('5 phiên tín hiệu ' + (f.r1 <= -0.02 ? 'a giảm>2' : f.r1 < 0 ? 'b giảm' : f.r1 < 0.01 ? 'c 0-1' : f.r1 < 0.03 ? 'd 1-3' : 'e >3'));
        q('6 KL phiên ' + (f.vr1 < 0.6 ? 'a <0,6' : f.vr1 < 1 ? 'b <1' : f.vr1 < 1.5 ? 'c <1,5' : 'd >1,5'));
        q('7 mở cửa sau ' + (gap <= -0.01 ? 'a thấp≥1' : gap < 0 ? 'b thấp' : gap <= 0.005 ? 'c 0-0,5' : gap <= 0.015 ? 'd 0,5-1,5' : 'e cao>1,5'));
        if (I) { q('8 VN-Index ' + (I.a ? 'trên' : 'dưới') + ' MA100'); q('8b VN-Index ' + (I.a ? 'trên' : 'dưới') + ' MA100, ' + (I.a20 ? 'trên' : 'dưới') + ' MA20'); q('9 VN-Index phiên ' + (I.r1 < -0.01 ? 'a giảm>1' : I.r1 < 0 ? 'b giảm' : I.r1 < 0.01 ? 'c tăng' : 'd tăng>1')); q('9b VN-Index 5 phiên ' + (I.r5 < -0.03 ? 'a giảm>3' : I.r5 < 0 ? 'b giảm' : I.r5 < 0.03 ? 'c tăng' : 'd tăng>3')); }
        q('A mã sát đỉnh 60 phiên ' + (hi < 0.1 ? 'a <10%' : hi < 0.2 ? 'b <20%' : hi < 0.35 ? 'c <35%' : 'd >35%'));
        q('B số điểm mua ' + (n <= 3 ? 'a ≤3' : n <= 8 ? 'b ≤8' : n <= 15 ? 'c ≤15' : 'd >15'));
        const sk = sr.indexOf(r.sector); if (sk >= 0) q('C ngành ' + (sk < sr.length / 3 ? 'a mạnh' : sk < sr.length * 2 / 3 ? 'b giữa' : 'c yếu'));
        q('D thứ ' + (new Date(d * 86400000).getUTCDay() + 1)); q('E dao động ' + (f.atr < 0.015 ? 'a <1,5%' : f.atr < 0.025 ? 'b <2,5%' : 'c >2,5%'));
        q('F GTGD ' + (f.avgValue < 2e10 ? 'a <20 tỷ' : f.avgValue < 1e11 ? 'b <100' : 'c >100'));
      });
      if (d % 40 === 0) await tick();
    }
    const cutD = opts.cut / 86400;
    log('Điểm mua bị bỏ vì mã ngừng giao dịch trong 10 phiên sau: ' + lost + '/' + tot + '; mã không còn trên web hiện nay: ' + P.syms.filter((s) => !VST.universe.info[s]).length + '/' + P.syms.length);
    log('ô: số lần, hơn mức chung 3/5/10 (t của 5 phiên), lãi thật sau phí 3/5/10, tỷ lệ lãi sau 5 phiên | nửa sau | số năm hơn (5 phiên)');
    Object.keys(G).sort().forEach((k) => {
      const yr = {}, out = [0, 1].map((p) => {
        const l = G[k].filter((q) => (q[0] >= cutD ? 1 : 0) === p), w = new Map(); if (!l.length) return '0';
        l.forEach((q) => { const z = Math.floor((q[0] + 3) / 7); if (!w.has(z)) w.set(z, []); w.get(z).push(q[1][0][1]); const y = new Date(q[0] * 86400000).getUTCFullYear(); (yr[y] = yr[y] || []).push(q[1][0][1]); });
        const m = (z) => H.map((_, i) => pc(mean(l.map((q) => q[1][z][i]).filter((v) => v != null)))).join('/');
        return l.length + ' ' + m(0) + ' t' + f1(A.tstat(Array.from(w.values()).map(mean))) + ' » ' + m(1) + ' ' + Math.round(100 * l.filter((q) => q[1][1][1] > 0).length / l.length) + '%';
      });
      log(k + ' | ' + out.join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length);
    });
    await tick();
    log('Luật thoát (lệnh thật, sau phí): số lệnh, thắng, lãi TB, PF, hơn mức chung, t, phiên giữ, năm hơn');
    [['mọi điểm mua', () => true], ['VN-Index trên MA100', (q) => q[2] && q[2].a]].forEach((g) => {
      [[6, 3, 3], [8, 4, 5], [0, 5, 5], [0, 0, 5], [0, 5, 10], [0, 0, 10], [0, 7, 20], [0, 0, 20], [15, 7, 20], [0, 7, 40]].forEach((e) => {
        let all = [];
        P.syms.forEach((s) => { if (!sig[s]) return; const x = P.S[s], en = new Array(x.bars.length).fill(false); sig[s].forEach((q) => { if (g[1](q)) en[q[0]] = true; }); all = all.concat(A.tradesOf(P, x, { entry: en }, { tp: e[0] / 100, sl: e[1] / 100, hold: e[2] }, opts.from)); });
        log(g[0] + ', chốt ' + (e[0] || '-') + ' cắt ' + (e[1] || '-') + ' giữ ' + e[2] + ' | ' + A.split(all, opts.cut).map(A.row).join(' | '));
      });
    });
  };

  // Phép thử không nhìn trước: mỗi năm Y, trọng số các đặc điểm và luật điểm mua chỉ học từ các năm trước Y, rồi chấm năm Y.
  M.wf = async function (P, opts, log, tick) {
    const E = VST.edge, bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    const K = ['hi250', 'hi60', 'lo60', 'atr', 'max20', 'ovn20', 'illiq', 'since20', 'vstd', 'r1', 'r3', 'r5', 'r10', 'body', 'wickdn', 'vr1', 'vr5', 'sec5'];
    const D = [];
    for (const d of pn.days) {
      if (d * 86400 < opts.from) continue;
      const rows = Array.from(pn.at.get(d).values()); if (rows.length < 30) continue;
      const R = K.map((k) => E.rankOf(rows.map((r) => r.f[k])));
      const y = rows.map((r) => A.forward(P, P.S[r.symbol], r.i, 9)), y2 = rows.map((r) => A.forward(P, P.S[r.symbol], r.i, 19));
      const raw = (h) => rows.map((r) => { const b = P.S[r.symbol].bars, k = r.i + 1; return k + h < b.length ? b[k + h].close / b[k].open - 1.006 : null; });
      const ry = E.rankOf(y.map((v) => (v == null ? NaN : v)));
      D.push({ d: d, y: new Date(d * 86400000).getUTCFullYear(), rows: rows, R: R, ex: y, ex2: y2, n1: raw(9), n2: raw(19), ic: R.map((q) => { let a = 0; q.forEach((v, i) => { a += v * ry[i]; }); return a / rows.length * 12; }) });
      if (D.length % 60 === 0) await tick();
    }
    const GRID = []; [70, 80, 90].forEach((top) => [[1, 5], [1, 10], [0, 0], [0, 5], [6, 40]].forEach((sb) => [-0.03, -0.06, -0.1].forEach((dr) => GRID.push({ top: top, sb: sb, dr: dr }))));
    const years = Array.from(new Set(D.map((q) => q.y))), T = [[], []];
    for (const Y of years.filter((v) => v >= years[0] + 4)) {
      const tr = D.filter((q) => q.y < Y && !(q.y === Y - 1 && new Date(q.d * 86400000).getUTCMonth() === 11)); // bỏ tháng 12 để kết quả 20 phiên không lấn sang năm Y
      const W = K.map((_, k) => { const l = tr.filter((q, i) => i % 5 === 0).map((q) => q.ic[k]), t = A.tstat(l); return Math.abs(t) >= 2 ? mean(l) : 0; });
      const score = (q) => E.rankOf(q.rows.map((_, i) => W.reduce((a, w, k) => a + w * q.R[k][i], 0))).map((v) => (v + 0.5) * 100);
      const pickOf = (q, s, g) => { const o = []; q.rows.forEach((r, i) => { if (s[i] >= g.top && r.f.sb >= g.sb[0] && r.f.sb <= g.sb[1] && r.f.brk20 >= g.dr) o.push(i); }); return o; };
      const acc = GRID.map(() => new Map());
      tr.forEach((q) => { const s = score(q); GRID.forEach((g, j) => { const l = pickOf(q, s, g).map((i) => q.ex[i]).filter((v) => v != null); if (l.length) { const z = Math.floor(q.d / 14); if (!acc[j].has(z)) acc[j].set(z, []); acc[j].get(z).push(mean(l)); } }); });
      let best = 0, bt = -9; acc.forEach((m, j) => { const l = Array.from(m.values()).map(mean); const t = l.length >= 30 ? A.tstat(l) : -9; if (t > bt) { bt = t; best = j; } });
      const g = GRID[best], o = [[], [], [], []], base = [[], []];
      D.filter((q) => q.y === Y).forEach((q) => { const s = score(q); pickOf(q, s, g).forEach((i) => { [q.ex, q.ex2, q.n1, q.n2].forEach((a, k) => { if (a[i] != null && q.ex[i] != null) o[k].push(a[i]); }); }); [q.n1, q.n2].forEach((a, k) => a.forEach((v) => { if (v != null) base[k].push(v); })); });
      T[Y < 2022 ? 0 : 1].push(o);
      log(Y + ': điểm ≥ ' + g.top + ', vượt đỉnh ' + g.sb.join('-') + ' phiên trước, lùi ≤ ' + -g.dr * 100 + '% (t học ' + f1(bt) + ') | ' + o[0].length + ' lần, hơn mức chung 10/20 phiên ' + pc(mean(o[0])) + '/' + pc(mean(o[1])) + ', lãi thật sau phí ' + pc(mean(o[2])) + '/' + pc(mean(o[3])) + ' (cả rổ ' + pc(mean(base[0])) + '/' + pc(mean(base[1])) + ')' +
        ' | trọng số ' + K.map((k, j) => (W[j] ? k + ' ' + f1(W[j] * 100) : '')).filter(Boolean).join(' '));
      await tick();
    }
    T.forEach((l, j) => { const c = [0, 1, 2, 3].map((k) => [].concat(...l.map((o) => o[k]))); log((j ? 'Từ 2022' : 'Trước 2022') + ': ' + c[0].length + ' lần, hơn mức chung ' + pc(mean(c[0])) + '/' + pc(mean(c[1])) + ', lãi thật sau phí ' + pc(mean(c[2])) + '/' + pc(mean(c[3])) + ', năm hơn ' + l.filter((o) => mean(o[0]) > 0).length + '/' + l.length); });
  };
  // Cách vào lệnh: cùng một điểm mua nhưng mua lúc mở cửa, đóng cửa phiên sau, hay đặt lệnh chờ thấp hơn giá đóng cửa phiên tín hiệu. Lãi thật sau phí khi bán ở giá đóng cửa sau 3 / 5 / 10 phiên.
  M.entry = async function (P, opts, log, tick) {
    const E = VST.edge, H = [2, 4, 9], bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    const G = {}, cutD = opts.cut / 86400;
    const WAYS = [['a mở cửa', (b, k) => b[k].open], ['b đóng cửa', (b, k) => b[k].close], ['c chờ 0%', 0], ['d chờ −1%', 0.01], ['e chờ −2%', 0.02], ['f chờ −3%', 0.03], ['g mở cửa, bỏ nếu cao hơn 0,5%', (b, k) => (b[k].open <= b[k - 1].close * 1.005 ? b[k].open : null)], ['h chờ −1% trong 3 phiên', -1]];
    for (const d of pn.days) {
      if (d * 86400 < opts.from) continue;
      pn.at.get(d).forEach((r) => {
        const x = P.S[r.symbol], b = x.bars, f = r.f, k = r.i + 1, names = [];
        if (r.kind === 'retest') { names.push('1 kiểm lại'); if (f.r1 < 0) names.push('2 kiểm lại, phiên giảm'); if (f.r1 <= -0.02) names.push('3 kiểm lại, phiên giảm ≥2%'); if (r.score >= 90 && f.r1 < 0.01) names.push('4 kiểm lại, điểm≥90, phiên tăng <1%'); }
        if (((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80)) names.push('5 vượt đỉnh từ nền êm');
        if (r.score >= 80) [0.04, 0.05, 0.06, 0.07, 0.08, 0.1].forEach((q) => { if (f.r3 <= -q) names.push('6 điểm≥80, 3 phiên giảm ≥' + Math.round(q * 100) + '%'); });
        if (r.score >= 70 && f.r3 <= -0.06) names.push('7 điểm≥70, 3 phiên giảm ≥6%'); if (r.score >= 90 && f.r3 <= -0.06) names.push('7 điểm≥90, 3 phiên giảm ≥6%');
        if (r.score < 50 && f.r3 <= -0.06) names.push('8 điểm<50, 3 phiên giảm ≥6%');
        if (!names.length || k + 12 >= b.length) return;
        for (let j = k; j <= k + 11; j++) if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return;
        const bn = A.band(x.ex, b[k].time), c0 = b[k - 1].close;
        WAYS.forEach((w) => {
          let px = null, at = k;
          if (w[1] === -1) { for (let j = k; j < k + 3 && px == null; j++) if (b[j].low < c0 * 0.99) { px = Math.min(b[j].open, c0 * 0.99); at = j; } }
          else if (typeof w[1] === 'number') { const lim = c0 * (1 - w[1]); if (b[k].low < lim * (w[1] ? 1 : 1.0001)) px = Math.min(b[k].open, lim); }
          else { px = w[1](b, k); if (px != null && px >= c0 * (1 + bn) * 0.995) px = null; }
          const o = P.O.get(day(b[at].time)), v = px == null ? null : H.map((h) => b[at + h].close / px - 1.006);
          const e = v && H.map((h, i) => v[i] + 0.006 - (P.C.get(day(b[at + h].time)) / o - 1));
          names.forEach((n) => { const g = G[n + ' · ' + w[0]] = G[n + ' · ' + w[0]] || []; g.push([d, v, e]); });
        });
      });
      if (d % 40 === 0) await tick();
    }
    log('ô: số tín hiệu, tỷ lệ khớp | lãi thật sau phí 3/5/10 phiên (t theo tuần của 5 phiên), tỷ lệ lãi 5 phiên, hơn mức chung 3/5/10 | nửa sau | số năm lãi thật > 0 (5 phiên)');
    Object.keys(G).sort().forEach((k) => {
      const yr = {}, out = [0, 1].map((p) => {
        const all = G[k].filter((q) => (q[0] >= cutD ? 1 : 0) === p), l = all.filter((q) => q[1]), w = new Map(); if (!l.length) return '0';
        l.forEach((q) => { const z = Math.floor((q[0] + 3) / 7); if (!w.has(z)) w.set(z, []); w.get(z).push(q[1][1]); const y = new Date(q[0] * 86400000).getUTCFullYear(); (yr[y] = yr[y] || []).push(q[1][1]); });
        const m = (z) => H.map((_, i) => pc(mean(l.map((q) => q[z][i])))).join('/');
        return all.length + ' ' + Math.round(100 * l.length / all.length) + '% » ' + m(1) + ' t' + f1(A.tstat(Array.from(w.values()).map(mean))) + ' ' + Math.round(100 * l.filter((q) => q[1][1] > 0).length / l.length) + '% a' + m(2) + ' ' + w.size + 'tuần';
      });
      log(k + ' | ' + out.join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length);
    });
  };

  // Lúc nào nên mua: chia theo trạng thái chung của thị trường cuối phiên, đo lãi thật sau phí của điểm mua và của cả rổ sau 5 / 10 / 20 phiên (mỗi phiên một số, t gom theo tháng).
  M.mkt = async function (P, opts, log, tick) {
    const E = VST.edge, H = [4, 9, 19], ind = VST.indicators, bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    const a50 = new Map(), a20 = new Map(), nh = new Map(), nl = new Map(), add = (m, d, v) => { const q = m.get(d) || [0, 0]; q[0]++; if (v) q[1]++; m.set(d, q); };
    P.syms.forEach((s) => { const x = P.S[s], c = x.bars.map((q) => q.close), m50 = ind.sma(c, 50), m20 = ind.sma(c, 20), h = ind.highest(c, 60), l = ind.lowest(c, 60); for (let i = 60; i < c.length; i++) if (x.ok[i]) { const d = E.vnDay(x.bars[i].time); add(a50, d, c[i] > m50[i]); add(a20, d, c[i] > m20[i]); add(nh, d, c[i] >= h[i]); add(nl, d, c[i] <= l[i]); } });
    const rt = (m, d) => { const q = m.get(d); return q && q[0] >= 20 ? q[1] / q[0] : null; };
    const bd = P.days, eq = bd.map((d) => P.C.get(d)), e20 = ind.sma(eq, 20), e50 = ind.sma(eq, 50), e100 = ind.sma(eq, 100), pos = new Map(bd.map((d, i) => [d, i]));
    const ic = P.index.map((b) => b.close), ix = new Map(P.index.map((b, i) => [E.vnDay(b.time), i])), i20 = ind.sma(ic, 20), i50 = ind.sma(ic, 50), i100 = ind.sma(ic, 100), i200 = ind.sma(ic, 200);
    const G = {}, put = (k, d, v) => { (G[k] = G[k] || []).push([d, v]); }, cutD = opts.cut / 86400;
    const cut = (v, a) => { for (let i = 0; i < a.length; i++) if (v < a[i]) return i + ' <' + Math.round(a[i] * 1000) / 10 + '%'; return a.length + ' ≥' + Math.round(a[a.length - 1] * 1000) / 10 + '%'; };
    for (const d of pn.days) {
      if (d * 86400 < opts.from) continue;
      const i = pos.get(d); if (i == null || i < 100 || i + 20 >= bd.length) continue;
      const net = (r, h) => { const b = P.S[r.symbol].bars, k = r.i + 1; return k + h < b.length && b[k].open > 0 ? b[k + h].close / b[k].open - 1.006 : null; };
      const buys = Array.from(pn.at.get(d).values()).filter((r) => r.kind === 'retest' && r.score >= 80);
      const v = [H.map((h) => mean(buys.map((r) => net(r, h)).filter((q) => q != null && Math.abs(q) < 1))), H.map((h) => P.C.get(bd[i + 1 + h]) / P.O.get(bd[i + 1]) - 1.006), buys.length];
      if (!buys.length) v[0] = H.map(() => NaN);
      const q = (n) => put(n, d, v), A5 = rt(a50, d), A2 = rt(a20, d), N = rt(nh, d), L = rt(nl, d), j = ix.get(d);
      q('0 mọi phiên');
      if (A5 != null) { q('1 mã trên MA50 ' + cut(A5, [0.2, 0.35, 0.5, 0.65, 0.8])); q('2 mã trên MA20 ' + cut(A2, [0.2, 0.35, 0.5, 0.65, 0.8])); q('3 mã ở đỉnh 60 phiên ' + cut(N, [0.02, 0.05, 0.1, 0.2])); q('4 mã ở đáy 60 phiên ' + cut(L, [0.01, 0.03, 0.08, 0.2])); q('5 đỉnh trừ đáy ' + cut(N - L, [-0.1, -0.02, 0.02, 0.1])); }
      q('6 rổ đều ' + (eq[i] > e20[i] ? 'trên' : 'dưới') + ' MA20'); q('6 rổ đều ' + (eq[i] > e50[i] ? 'trên' : 'dưới') + ' MA50'); q('6 rổ đều ' + (eq[i] > e100[i] ? 'trên' : 'dưới') + ' MA100'); q('6b rổ đều ' + (eq[i] > e20[i] && e20[i] > e50[i] ? 'trên MA20 > MA50' : eq[i] < e20[i] && e20[i] < e50[i] ? 'dưới MA20 < MA50' : 'lẫn lộn'));
      q('7 rổ đều 20 phiên ' + cut(eq[i] / eq[i - 20] - 1, [-0.06, -0.02, 0.02, 0.06])); q('7b rổ đều 5 phiên ' + cut(eq[i] / eq[i - 5] - 1, [-0.04, -0.01, 0.01, 0.04]));
      if (j != null && j >= 200) { [['MA20', i20], ['MA50', i50], ['MA100', i100], ['MA200', i200]].forEach((m) => q('8 VN-Index ' + (ic[j] > m[1][j] ? 'trên' : 'dưới') + ' ' + m[0])); q('8b VN-Index 20 phiên ' + cut(ic[j] / ic[j - 20] - 1, [-0.05, 0, 0.05])); if (A5 != null) q('8c VN-Index trên MA100 ' + (ic[j] > i100[j]) + ', mã trên MA50 ≥50% ' + (A5 >= 0.5)); }
      q('9 số điểm mua ' + (buys.length === 0 ? '0' : buys.length < 4 ? '1 (1-3)' : buys.length < 9 ? '2 (4-8)' : buys.length < 16 ? '3 (9-15)' : '4 (16+)'));
      if (d % 40 === 0) await tick();
    }
    log('ô: số phiên | điểm mua Kiểm lại: lãi thật sau phí 5/10/20 phiên (t tháng của 10) | cả rổ 5/10/20 | nửa sau tương tự | số năm lãi thật > 0 (10 phiên)');
    Object.keys(G).sort().forEach((k) => {
      const yr = {}, out = [0, 1].map((p) => {
        const l = G[k].filter((q) => (q[0] >= cutD ? 1 : 0) === p), w = new Map(); if (!l.length) return '0';
        const ok = l.filter((q) => isFinite(q[1][0][1]) && q[1][0][1] != null);
        ok.forEach((q) => { const t = new Date(q[0] * 86400000), z = t.getUTCFullYear() * 12 + t.getUTCMonth(); if (!w.has(z)) w.set(z, []); w.get(z).push(q[1][0][1]); const y = t.getUTCFullYear(); (yr[y] = yr[y] || []).push(q[1][0][1]); });
        const m = (z, a) => H.map((_, i) => pc(mean(a.map((q) => q[1][z][i])))).join('/');
        return l.length + ' » ' + (ok.length ? m(0, ok) + ' t' + f1(A.tstat(Array.from(w.values()).map(mean))) : '-') + ' rổ ' + m(1, l);
      });
      log(k + ' | ' + out.join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length);
    });
  };
  // Kiểm bằng lệnh mô phỏng (trượt giá 0,1%, bỏ khi mở cửa ở trần, bán từ T+2, trừ phí thuế) và danh mục 10 mã, mỗi mã 10% vốn, cho các nhóm điểm mua mới.
  M.dip = async function (P, opts, log, tick, q) {
    const E = VST.edge, ind = VST.indicators, bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    const m20 = {}; P.syms.forEach((s) => { m20[s] = ind.sma(P.S[s].bars.map((q) => q.close), 20); });
    const sets = {}, add = (k, d, r) => { const g = sets[k] = sets[k] || new Map(); if (!g.has(d)) g.set(d, []); g.get(d).push(r); };
    const wide = new Map();
    for (const d of pn.days) {
      const rows = Array.from(pn.at.get(d).values()), w = rows.filter((r) => P.S[r.symbol].bars[r.i].close > m20[r.symbol][r.i]).length / Math.max(1, rows.length);
      if (rows.length >= 20) wide.set(d, w);
      if (d * 86400 < opts.from) continue;
      const edge = w < 0.2 || w >= 0.8;
      rows.forEach((r) => {
        const f = r.f;
        if (r.kind === 'retest') { add('1 kiểm lại', d, r); add(edge ? '2 kiểm lại, <20% hoặc ≥80% mã trên MA20' : '3 kiểm lại, 20–80% mã trên MA20', d, r); if (w < 0.2) add('2a kiểm lại, <20% mã trên MA20', d, r); if (w >= 0.8) add('2b kiểm lại, ≥80% mã trên MA20', d, r); }
        if (((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80)) add('4 vượt đỉnh từ nền êm', d, r); if (f.brk20 > 0 && r.score >= 80) add('4a vượt đỉnh hôm nay, điểm ≥80', d, r); if (f.brk20 > 0 && r.score < 80 && r.prev >= 80) add('4b vượt đỉnh hôm nay, điểm <80, phiên trước ≥80', d, r);
        if (r.score >= 80) { [0.05, 0.06, 0.07, 0.08].forEach((q) => { if (f.r3 <= -q) add('5 bán dội ≥' + q * 100 + '%, điểm ≥80', d, r); }); if (f.r3 <= -0.06 && w < 0.2) add('6 bán dội ≥6%, <20% mã trên MA20', d, r); if (f.r3 <= -0.06 && w >= 0.2) add('6 bán dội ≥6%, ≥20% mã trên MA20', d, r); if (f.r3 <= -0.06 && f.r1 > 0) add('6 bán dội ≥6%, phiên cuối đã tăng', d, r); if (f.r3 <= -0.06 && f.r1 <= -0.03) add('6 bán dội ≥6%, phiên cuối còn giảm ≥3%', d, r);
          if (f.r5 <= -0.08) add('7 5 phiên giảm ≥8%, điểm ≥80', d, r); }
        if (r.score >= 90 && f.r3 <= -0.06) add('5b bán dội ≥6%, điểm ≥90', d, r);
        if (r.score >= 80 && f.r3 <= -0.06 || r.kind === 'retest' && edge) add('8 gộp: bán dội ≥6% + kiểm lại lúc hai đầu', d, r);
        if (r.score >= 80 && f.r3 <= -0.06 || r.kind === 'retest') add('9 gộp: bán dội ≥6% + mọi kiểm lại', d, r);
      });
    }
    if (q && q.get('set')) Object.keys(sets).forEach((k) => { if (k.split(' ')[0].indexOf(q.get('set')) !== 0) delete sets[k]; }); // set=4: chỉ các nhóm bắt đầu bằng 4
    const yearOf = (d) => new Date(d * 86400000).getUTCFullYear();
    log('Lệnh mô phỏng: số lệnh, thắng, lãi TB sau phí, PF, hơn mức chung, t, phiên giữ, năm hơn | từ 2022');
    for (const k of Object.keys(sets).sort()) {
      [[0, 0, 2], [0, 0, 4], [0, 0, 9], [0, 0, 19], [0.07, 0.05, 4]].forEach((e) => {
        const by = {}; sets[k].forEach((l) => l.forEach((r) => { (by[r.symbol] = by[r.symbol] || []).push(r.i); })); let all = [];
        Object.keys(by).forEach((s) => { const x = P.S[s], en = new Array(x.bars.length).fill(false); by[s].forEach((i) => { en[i] = true; }); all = all.concat(A.tradesOf(P, x, { entry: en }, { tp: e[0], sl: e[1], hold: e[2] - 1 }, opts.from)); });
        const yr = {}; all.forEach((t) => { const y = new Date(t.t * 1000).getUTCFullYear(); (yr[y] = yr[y] || []).push(t.ret); });
        log(k + ' · ' + (e[0] ? 'chốt 7 cắt 5, tối đa ' : 'giữ ') + (e[2] + 1) + ' phiên | ' + A.split(all, opts.cut).map(A.row).join(' | ') + ' | năm lãi thật: ' + Object.keys(yr).map((y) => y.slice(2) + ':' + f1(mean(yr[y]) * 100)).join(' '));
      });
      await tick();
    }
    // Danh mục: 10 chỗ, mỗi chỗ 10% vốn lúc mua, ưu tiên điểm cao, giữ đúng H phiên rồi bán giá đóng cửa.
    log('Danh mục 10 mã: CAGR, sụt sâu nhất, % thời gian có hàng, số lệnh | từ 2022 | từng năm');
    const days = P.days.filter((d) => d * 86400 >= opts.from), idx = {}; P.syms.forEach((s) => { idx[s] = new Map(P.S[s].bars.map((b, i) => [day(b.time), i])); });
    const sim = (g, H) => {
      let cash = 1, hold = [], used = 0, n = 0; const eq = [];
      days.forEach((d, di) => {
        const prev = days[di - 1], want = prev != null && g.get(prev) || [];
        want.slice().sort((a, b) => b.score - a.score).forEach((r) => {
          if (hold.length >= 10 || hold.some((h) => h.s === r.symbol)) return;
          const b = P.S[r.symbol].bars, i = r.i + 1; if (!b[i] || day(b[i].time) !== d || b[i].open >= b[i - 1].close * (1 + A.band(P.S[r.symbol].ex, b[i].time)) * 0.995) return;
          const v = Math.min(cash, (eq.length ? eq[eq.length - 1][1] : 1) * 0.1); if (v < 0.02 * (eq.length ? eq[eq.length - 1][1] : 1)) return;
          cash -= v; n++; hold.push({ s: r.symbol, i: i, q: v / (b[i].open * 1.001 * 1.0015), last: b[i].open });
        });
        hold = hold.filter((h) => { const b = P.S[h.s].bars, j = idx[h.s].get(d); if (j == null) { h.gone = (h.gone || 0) + 1; if (h.gone > 30) { cash += h.q * h.last * 0.5; return false; } return true; } h.last = b[j].close; if (j - h.i >= H && b[j].high > b[j].low) { cash += h.q * b[j].close * 0.999 * 0.9975; return false; } return true; });
        used += hold.length / 10; eq.push([d, cash + hold.reduce((a, h) => a + h.q * h.last, 0)]);
      });
      const met = (l) => { let pk = 0, dd = 0; l.forEach((e) => { pk = Math.max(pk, e[1]); dd = Math.max(dd, 1 - e[1] / pk); }); return pc(Math.pow(l[l.length - 1][1] / l[0][1], 365 / (l[l.length - 1][0] - l[0][0])) - 1) + '%/năm sụt ' + pc(dd); };
      const y = {}; eq.forEach((e) => { const k = yearOf(e[0]); (y[k] = y[k] || [null, null]); if (y[k][0] == null) y[k][0] = eq[Math.max(0, eq.indexOf(e) - 1)][1]; y[k][1] = e[1]; });
      return met(eq) + ' có hàng ' + Math.round(100 * used / days.length) + '% ' + n + ' lệnh | ' + met(eq.filter((e) => e[0] * 86400 >= opts.cut)) + ' | ' + Object.keys(y).map((k) => k.slice(2) + ':' + Math.round((y[k][1] / y[k][0] - 1) * 100)).join(' ');
    };
    for (const k of Object.keys(sets).sort()) { for (const H of [2, 4, 9, 19]) log(k + ' · giữ ' + (H + 1) + ' phiên | ' + sim(sets[k], H)); await tick(); }
    const last = pn.days.slice(-15); log('Tỷ lệ mã trên MA20, 15 phiên cuối: ' + last.map((d) => (wide.has(d) ? Math.round(100 * wide.get(d)) + '%' : '-')).join(' ')); log('Bán dội ≥6% gần nhất: ' + Array.from(sets['5 bán dội ≥6%, điểm ≥80'] || []).slice(-6).map((q) => new Date(q[0] * 86400000).toISOString().slice(0, 10) + ' ' + q[1].map((r) => r.symbol).slice(0, 8).join(',')).join(' · '));
  };
  // Bộ lọc mẫu và từng tiêu chí của tab Lọc mã (js/scan.js, tham số mặc định): 3 phiên lấy một lần, mỗi mã nhìn 260 nến gần nhất như trang thật.
  M.scan = async function (P, opts, log, tick) {
    const SC = VST.scan, E = VST.edge, H = [4, 9, 19], G = {}, cutD = opts.cut / 86400;
    const bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 });
    await tick();
    let c = 0;
    for (const d of pn.days) {
      if (d * 86400 < opts.from || ++c % 3) continue;
      pn.at.get(d).forEach((r) => {
        const x = P.S[r.symbol], y = H.map((h) => A.forward(P, x, r.i, h)); if (y[1] == null) return;
        const m = SC.metrics(x.bars.slice(Math.max(0, r.i - 259), r.i + 1)); if (!m) return;
        m.edge = r.score; m.edgeKind = r.kind;
        const row = [{ symbol: r.symbol, m: m }], k = r.i + 1, v = [y, H.map((h) => (k + h < x.bars.length ? x.bars[k + h].close / x.bars[k].open - 1.006 : null))];
        const hit = (n, f) => { if (SC.run(row, f, 0).length) (G[n] = G[n] || []).push([d, v]); };
        SC.PRESETS.forEach((q) => hit('mẫu ' + q.id, q.filters)); SC.CRITERIA.forEach((q) => { if (q.id !== 'liquidity' && q.id !== 'price') hit('tiêu chí ' + q.id, { [q.id]: {} }); });
      });
      if (c % 60 === 0) await tick();
    }
    log('ô: số lượt, hơn mức chung 5/10/20 phiên (t của 10, gom theo 2 tuần), lãi thật sau phí 5/10/20 | từ 2022 | số năm hơn mức chung');
    Object.keys(G).sort().forEach((k) => {
      const yr = {}, out = [0, 1].map((p) => {
        const l = G[k].filter((q) => (q[0] >= cutD ? 1 : 0) === p), w = new Map(); if (!l.length) return '0';
        l.forEach((q) => { const z = Math.floor((q[0] + 3) / 14); if (!w.has(z)) w.set(z, []); w.get(z).push(q[1][0][1]); const yy = new Date(q[0] * 86400000).getUTCFullYear(); (yr[yy] = yr[yy] || []).push(q[1][0][1]); });
        const m = (z) => H.map((_, i) => pc(mean(l.map((q) => q[1][z][i]).filter((v) => v != null)))).join('/');
        return l.length + ' ' + m(0) + ' t' + f1(A.tstat(Array.from(w.values()).map(mean))) + ' » ' + m(1);
      });
      log(k + ' | ' + out.join(' | ') + ' | ' + Object.keys(yr).filter((y) => mean(yr[y]) > 0).length + '/' + Object.keys(yr).length);
    });
  };
  // Chiến lược đứng đầu 3 năm qua có tốt tiếp ở năm sau không (bảng Xếp hạng chiến lược): theo từng mã và cho cả rổ.
  // Mỗi năm Y: xếp chiến lược theo lãi gộp các lệnh của [Y−3, Y), chỉ tính lệnh đã bán trước năm Y, rồi xem các lệnh của năm Y so với trung bình mọi chiến lược trên chính mã đó.
  M.persist = async function (P, opts, log, tick) {
    const bt = VST.backtest, ids = Object.keys(bt.STRATEGIES).filter((id) => !bt.STRATEGIES[id].derivativeOnly), year = (t) => new Date(t * 1000).getUTCFullYear();
    const all = {}, top = { 1: {}, 3: {}, 5: {}, last: {} }, quint = [[], [], [], [], []]; let nx = 0, same = 0, cases = 0;
    const put = (o, y, v) => { (o[y] = o[y] || []).push(v); };
    for (const s of P.syms) {
      const x = P.S[s], tr = {};
      ids.forEach((id) => {
        const st = bt.STRATEGIES[id]; let sig; try { sig = st.signals(x.bars, bt.defaultParams(id), { index: P.index }); } catch (e) { return; }
        const by = {}; A.tradesOf(P, x, sig, null, opts.from).forEach((t) => { if (t.alpha != null) { t.y2 = year(x.bars[t.m].time); t.s = s; put(by, year(t.t), t); } }); tr[id] = by;
        Object.keys(by).forEach((y) => { const o = all[y] = all[y] || {}; (o[id] = o[id] || []).push.apply(o[id], by[y]); });
      });
      for (let y = 2017; y <= 2026; y++) {
        const l = Object.keys(tr).map((id) => {
          const p = [1, 2, 3].reduce((a, k) => a.concat(tr[id][y - k] || []), []).filter((t) => t.y2 < y); if (p.length < 3) return null;
          const n = tr[id][y] || []; return { id: id, past: p.reduce((a, t) => a * (1 + t.ret), 1), next: n.length ? mean(n.map((t) => t.alpha)) : null, net: n.length ? mean(n.map((t) => t.ret)) : null };
        }).filter(Boolean).sort((a, b) => b.past - a.past);
        const ok = l.filter((r) => r.next != null); if (l.length < 15 || ok.length < 10) continue;
        const avg = mean(ok.map((r) => r.next)); cases++;
        [1, 3, 5].forEach((k) => { const g = l.slice(0, k).filter((r) => r.next != null); if (g.length) put(top[k], y, [mean(g.map((r) => r.next)) - avg, mean(g.map((r) => r.net)), mean(g.map((r) => r.next))]); });
        const e = l.slice(-5).filter((r) => r.next != null); if (e.length) put(top.last, y, [mean(e.map((r) => r.next)) - avg, mean(e.map((r) => r.net)), mean(e.map((r) => r.next))]);
        l.forEach((r, i) => { if (r.next != null) quint[Math.min(4, Math.floor(i / l.length * 5))].push([r.next - avg, r.net]); });
        const best = ok.slice().sort((a, b) => b.next - a.next)[0]; if (best.id === l[0].id) same++;
      }
      if (++nx % 25 === 0) await tick();
    }
    log('theo từng mã: ' + cases + ' lượt mã × năm; đứng đầu 3 năm qua lại đứng đầu năm sau: ' + pc(same / Math.max(1, cases)) + '%');
    log('nhóm: số lượt, mỗi lệnh năm sau so với trung bình mọi chiến lược trên mã đó (t theo năm), lãi thật mỗi lệnh, hơn mức chung | từng năm');
    Object.keys(top).forEach((k) => { const ys = Object.keys(top[k]), f = (i) => ys.map((y) => mean(top[k][y].map((v) => v[i]))), a = [].concat.apply([], ys.map((y) => top[k][y]));
      log((k === 'last' ? '5 cuối bảng' : 'đầu bảng ' + k) + ' | ' + a.length + ' ' + pc(mean(a.map((v) => v[0]))) + ' t' + f1(A.tstat(f(0))) + ' ' + pc(mean(a.map((v) => v[1]))) + ' ' + pc(mean(a.map((v) => v[2]))) + ' | ' + ys.map((y, i) => y.slice(2) + ':' + pc(f(0)[i])).join(' ')); });
    log('chia 5 nhóm theo hạng 3 năm qua (hạng cao trước): ' + quint.map((q) => pc(mean(q.map((v) => v[0]))) + '/' + pc(mean(q.map((v) => v[1])))).join(' '));
    const g30 = ((VST.config.priceboard || {}).groups || []).find((g) => g.id === 'VN30'), v30 = new Set(g30 ? g30.symbols : []);
    [['cả rổ', () => true, 60, 10], ['VN30 hiện tại', (t) => v30.has(t.s), 20, 5]].forEach(([name, use, np, nn]) => {
      log(name + ': xếp chiến lược theo mức hơn rổ mỗi lệnh 3 năm trước, năm sau so với trung bình mọi chiến lược');
      const cors = [], b5 = [], w5 = [];
      for (let y = 2017; y <= 2026; y++) {
        const l = ids.map((id) => { const p = [1, 2, 3].reduce((a, k) => a.concat((all[y - k] || {})[id] || []), []).filter((t) => t.y2 < y && use(t)), n = ((all[y] || {})[id] || []).filter(use); return p.length >= np && n.length >= nn ? { id: id, p: mean(p.map((t) => t.alpha)), n: mean(n.map((t) => t.alpha)) } : null; }).filter(Boolean).sort((a, b) => b.p - a.p);
        if (l.length < 15) continue;
        const m = mean(l.map((r) => r.n)), rn = l.slice().sort((a, b) => b.n - a.n), N = l.length, c = 1 - 6 * l.reduce((a, r, i) => { const d = i - rn.indexOf(r); return a + d * d; }, 0) / (N * (N * N - 1));
        const h = mean(l.slice(0, 5).map((r) => r.n)) - m, z = mean(l.slice(-5).map((r) => r.n)) - m; cors.push(c); b5.push(h); w5.push(z);
        log(y + ' | ' + N + ' chiến lược, tương quan hạng ' + f1(c, 2) + ' | 5 đầu ' + pc(h) + ', 5 cuối ' + pc(z) + ' | ' + l.slice(0, 5).map((r) => r.id).join(', '));
      }
      if (cors.length) log('trung bình | tương quan hạng ' + f1(mean(cors), 2) + ' t' + f1(A.tstat(cors)) + ' | 5 đầu ' + pc(mean(b5)) + ' t' + f1(A.tstat(b5)) + ', 5 cuối ' + pc(mean(w5)) + ' t' + f1(A.tstat(w5)));
    });
  };
  // Công cụ của Phòng phân tích có báo trước được gì không: Sau sự kiện (gộp mọi mã), Mùa vụ, Giai đoạn giống nhất, Vùng giá 20 phiên.
  M.lab = async function (P, opts, log, tick, q) {
    const PC = VST.precedent, SE = VST.season, RP = VST.riskProfile, cut = opts.cut, yr = (t) => new Date(t * 1000).getUTCFullYear(), part = (q && q.get('part')) || 'event,season,analog,cone';
    const wk = (t) => Math.floor((t / 86400 + 3) / 14), tw = (l) => { const m = new Map(); l.forEach((v) => { const k = wk(v[0]); if (!m.has(k)) m.set(k, []); m.get(k).push(v[1]); }); return A.tstat(Array.from(m.values()).map(mean)); };
    const years = (l) => { const o = {}; l.forEach((v) => { const y = yr(v[0]); (o[y] = o[y] || []).push(v[1]); }); const k = Object.keys(o).filter((y) => o[y].length >= 10); return k.filter((y) => mean(o[y]) > 0).length + '/' + k.length; };
    let c = 0;
    if (part.indexOf('event') >= 0) {
      const G = {}; PC.CONDITIONS.forEach((k) => { if (!k.state) G[k.id] = []; });
      for (const s of P.syms) {
        const x = P.S[s], pr = PC.prep(x.bars);
        PC.CONDITIONS.forEach((k) => { if (k.state) return; PC.find(pr, [{ id: k.id }], 10).forEach((i) => { if (!x.ok[i] || x.bars[i].time < opts.from) return; const a = A.forward(P, x, i, 9), b = A.forward(P, x, i, 19); if (b != null) G[k.id].push([x.bars[i].time, b, a]); }); });
        if (++c % 100 === 0) await tick();
      }
      log('SỰ KIỆN: số lần, hơn mức chung sau 10 / 20 phiên (t của 20) | từ 2022 | số năm hơn');
      PC.CONDITIONS.forEach((k) => { if (k.state) return; const f = (l) => (l.length ? l.length + ' ' + pc(mean(l.map((v) => v[2]))) + '/' + pc(mean(l.map((v) => v[1]))) + ' t' + f1(tw(l)) : '0'); log(k.id + ' | ' + f(G[k.id].filter((v) => v[0] < cut)) + ' | ' + f(G[k.id].filter((v) => v[0] >= cut)) + ' | ' + years(G[k.id])); });
      await tick();
    }
    if (part.indexOf('season') >= 0) {
      const by = new Map();
      P.syms.forEach((s) => {
        const x = P.S[s], tb = SE.monthly(SE.toSeries(x.bars), null), okM = new Set(); x.bars.forEach((b, i) => { if (x.ok[i]) { const d = new Date(b.time * 1000); okM.add(d.getUTCFullYear() * 12 + d.getUTCMonth()); } });
        tb.years.forEach((y) => tb.cells[y].forEach((v, m) => { if (v == null || Math.abs(v) > 1 || !okM.has(y * 12 + m - 1) || y < 2016) return; const h = tb.years.filter((z) => z < y && z >= y - 10 && tb.cells[z][m] != null).map((z) => tb.cells[z][m]); if (h.length < 4) return; const k = y * 12 + m; if (!by.has(k)) by.set(k, []); by.get(k).push({ p: mean(h), u: h.filter((r) => r > 0).length / h.length, v: v }); }));
      });
      const Q5 = [[], [], [], [], []], hi = [], lo = [];
      by.forEach((l, k) => { if (l.length < 25) return; const t = Date.UTC(Math.floor(k / 12), k % 12, 15) / 1000, a = mean(l.map((r) => r.v)); l.sort((x, y) => y.p - x.p); l.forEach((r, i) => { Q5[Math.min(4, Math.floor(i / l.length * 5))].push([t, r.v - a]); if (r.u >= 0.75) hi.push([t, r.v - a, r.v]); if (r.u <= 0.25) lo.push([t, r.v - a, r.v]); }); });
      const f = (l) => l.length + ' ' + pc(mean(l.map((v) => v[1]))) + ' t' + f1(tw(l)) + ' ' + years(l);
      log('MÙA VỤ (mã × tháng, xếp theo lãi TB cùng tháng các năm trước, so trung bình mọi mã cùng tháng, nhóm cao trước): ' + Q5.map(f).join(' | '));
      log('tháng tăng ≥ 75% số năm trước: ' + f(hi) + ' | ≤ 25%: ' + f(lo)); await tick();
    }
    if (part.indexOf('analog') >= 0) {
      const R = []; c = 0;
      for (const s of P.syms) {
        const x = P.S[s], b = x.bars;
        for (let i = 700 + (c * 7) % 50; i < b.length - 21; i += 50) { if (!x.ok[i] || b[i].time < opts.from) continue; const y = A.forward(P, x, i, 19); if (y == null) continue; const h = b.slice(0, i + 1), a = PC.analog({ symbol: s, bars: h }, [{ symbol: s, bars: h }], { len: 60, ahead: 20, k: 8 }); if (!a || a.fan[20].s.n < 5) continue; R.push([b[i].time, y, a.fan[20].s.median, b[i + 20].close / b[i].close - 1, a.fan[20].s.win]); }
        if (++c % 20 === 0) await tick();
      }
      const u = R.filter((r) => r[2] > 0), d = R.filter((r) => r[2] <= 0), f = (l) => l.length + ' ' + pc(mean(l.map((v) => v[1]))) + ' t' + f1(tw(l)) + ' ' + years(l), S = R.slice().sort((a, b) => b[2] - a[2]);
      if (R.length) { log('GIAI ĐOẠN GIỐNG NHẤT: ' + R.length + ' lần đoán, đúng chiều ' + pc(R.filter((r) => (r[2] > 0) === (r[3] > 0)).length / R.length) + '%, luôn đoán tăng đúng ' + pc(R.filter((r) => r[3] > 0).length / R.length) + '%');
        log('đoán tăng, hơn mức chung 20 phiên: ' + f(u) + ' | đoán giảm: ' + f(d) + ' | 20% đoán tăng mạnh nhất: ' + f(S.slice(0, Math.floor(S.length / 5))) + ' | 20% đoán giảm mạnh nhất: ' + f(S.slice(-Math.floor(S.length / 5))) + ' | ≥ 7/8 lần tăng: ' + f(R.filter((r) => r[4] >= 0.85))); }
      await tick();
    }
    const line = (n, l) => { const f = (z) => (z.length ? z.length + ' ' + pc(mean(z.map((v) => v[1]))) + ' t' + f1(tw(z)) : '0'); return n + ' | ' + f(l.filter((v) => v[0] < cut)) + ' | ' + f(l.filter((v) => v[0] >= cut)) + ' | ' + years(l); };
    if (part.indexOf('channel') >= 0) {
      // Vùng của Kênh giá dài hạn (đường xu hướng chỉ tính từ dữ liệu cũ, ít nhất 4 năm) → hơn mức chung sau 13 và 26 tuần.
      const LC = VST.longChannel, base = (d) => { for (let k = d; k > d - 12; k--) if (P.C.has(k)) return P.C.get(k); return null; }, Z = { 13: [[], [], [], [], []], 26: [[], [], [], [], []] }; c = 0;
      for (const s of P.syms) {
        const x = P.S[s], w = LC.weekly(x.bars), okD = new Set(); x.bars.forEach((b, i) => { if (x.ok[i]) okD.add(Math.floor(b.time / 604800)); });
        [13, 26].forEach((H) => LC.past(w, 'exp', H, 4).points.forEach((q2) => { const t = q2.d * 86400; if (t < opts.from || !okD.has(Math.floor(t / 604800)) || Math.abs(q2.r) > 3) return; const m1 = base(q2.d), m2 = base(q2.d + H * 7); if (m1 && m2) Z[H][q2.z].push([t, q2.r - (m2 / m1 - 1)]); }));
        if (++c % 60 === 0) await tick();
      }
      [13, 26].forEach((H) => ['rất rẻ', 'hơi rẻ', 'quanh xu hướng', 'hơi đắt', 'rất đắt'].forEach((n, z) => log(line('KÊNH ' + H + ' tuần, ' + n, Z[H][z])))); await tick();
    }
    if (part.indexOf('pairs') >= 0) {
      // Cặp cùng ngành (8 mã giao dịch nhiều nhất mỗi ngành): độ lệch 60 phiên vừa chạm ±2 → 20 phiên sau mã rẻ so với mã đắt, và so mức chung. Gắn kết đo bằng 750 phiên trước đó.
      const PR = VST.pairs, sec = {}, D1 = [], D2 = [], G1 = [], G2 = []; P.syms.forEach((s) => { const x = P.S[s], b = x.bars.slice(-750); if (x.sector) (sec[x.sector] = sec[x.sector] || []).push([s, mean(b.map((r) => r.close * r.volume))]); });
      for (const k of Object.keys(sec)) {
        const L = sec[k].sort((a, b) => b[1] - a[1]).slice(0, 8).map((v) => v[0]);
        for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
          const A1 = P.S[L[i]], B1 = P.S[L[j]], m = new Map(); B1.bars.forEach((b, n) => m.set(A.day(b.time), n)); const I = []; A1.bars.forEach((b, n) => { const q2 = m.get(A.day(b.time)); if (q2 != null) I.push([n, q2]); });
          if (I.length < 300) continue; const sp = I.map((v) => Math.log(A1.bars[v[0]].close / B1.bars[v[1]].close)), z = PR.zscore(sp, 60).z; let last = -99;
          for (let n = 61; n < I.length; n++) {
            if (Math.abs(z[n]) < 2 || Math.abs(z[n - 1]) >= 2 || n - last < 20) continue; const u = I[n]; if (!A1.ok[u[0]] || !B1.ok[u[1]] || A1.bars[u[0]].time < opts.from) continue;
            const fa = A.forward(P, A1, u[0], 19), fb = A.forward(P, B1, u[1], 19); if (fa == null || fb == null) continue; last = n;
            const ch = z[n] < 0 ? fa : fb, de = z[n] < 0 ? fb : fa, t = A1.bars[u[0]].time; D1.push([t, ch - de]); D2.push([t, ch]);
            if (n >= 750) { const q2 = PR.adf(sp.slice(n - 750, n + 1), 1); if (q2 && PR.grade(q2.t) >= 2) { G1.push([t, ch - de]); G2.push([t, ch]); } }
          }
        }
        await tick();
      }
      log(line('CẶP: mã rẻ trừ mã đắt', D1)); log(line('CẶP: mã rẻ so mức chung', D2)); log(line('CẶP có gắn kết: mã rẻ trừ mã đắt', G1)); log(line('CẶP có gắn kết: mã rẻ so mức chung', G2)); await tick();
    }
    if (part.indexOf('cone') >= 0) {
      // Nới dải quanh trung vị (thang log) k lần: tìm k để vùng 90% chứa đúng 90%, học ở trước mốc, kiểm ở sau mốc.
      const KS = [1, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4], R = KS.map(() => [[0, 0, 0, 0], [0, 0, 0, 0]]), Y = {}; c = 0; const L = (v) => Math.log(1 + v), wide = Number(q && q.get('wide')) || 0;
      for (const s of P.syms) {
        const x = P.S[s], b = x.bars;
        for (let i = 500 + (c * 13) % 100; i < b.length - 21; i += 100) {
          if (!x.ok[i] || A.forward(P, x, i, 19) == null) continue;
          const k = RP.cone(b.slice(Math.max(0, i - 1499), i + 1), { days: 20, limit: A.band(x.ex, b[i].time), paths: 400, wide: wide || 1 }); if (!k) continue;
          const m = L(k.q[50][20]), r = L(b[i + 20].close / b[i].close - 1) - m, h = b[i].time >= cut ? 1 : 0, g = (p) => L(k.q[p][20]) - m, y = yr(b[i].time);
          KS.forEach((w, z) => { const o = R[z][h]; o[0]++; if (r < w * g(5)) o[1]++; if (r > w * g(95)) o[2]++; if (r >= w * g(25) && r <= w * g(75)) o[3]++; });
          Y[y] = Y[y] || [0, 0]; Y[y][1]++; if (r >= g(5) && r <= g(95)) Y[y][0]++;
        }
        if (++c % 20 === 0) await tick();
      }
      log('VÙNG GIÁ 20 PHIÊN (trước | sau mốc): số lần, trong vùng 90%, thủng dưới, vượt trên, trong vùng 50%');
      KS.forEach((w, z) => log('nới ' + w + ' lần | ' + R[z].map((o) => o[0] + ' ' + pc(1 - (o[1] + o[2]) / o[0]) + ' ' + pc(o[1] / o[0]) + ' ' + pc(o[2] / o[0]) + ' ' + pc(o[3] / o[0])).join(' | ')));
      log('từng năm, chưa nới: ' + Object.keys(Y).map((y) => y.slice(2) + ':' + Math.round(Y[y][0] / Y[y][1] * 100)).join(' '));
    }
  };
  // Rổ mã của Hôm nay chỉ tải nến mã có GTGD phiên gần nhất từ 2 tỷ: bao nhiêu điểm mua (TB 20 phiên từ 5 tỷ) bị sót, và nếu lấy phiên cao nhất trong 2, 3, 5 phiên thì còn sót bao nhiêu.
  M.cover = async function (P, opts, log, tick) {
    const E = VST.edge, bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; }); const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 1300 }); await tick();
    const val = (b) => (b.val != null && b.val > 0 ? b.val : b.close * 1000 * b.volume), W = [1, 2, 3, 5], T = {}; let n = 0;
    pn.days.forEach((d) => pn.at.get(d).forEach((r) => { if (r.time < opts.cut) return; const y = new Date(r.time * 1000).getUTCFullYear(), t = T[y] || (T[y] = { all: 0, buy: 0, sa: [0, 0, 0, 0], sb: [0, 0, 0, 0] }), buy = E.isBuy(r.kind); t.all++; if (buy) { t.buy++; n++; }
      W.forEach((w, k) => { let m = 0; for (let j = 0; j < w; j++) m = Math.max(m, val(bars[r.symbol][r.i - j])); if (m < 2e9) { t.sa[k]++; if (buy) t.sb[k]++; } }); }));
    log('năm: lượt mã đủ thanh khoản, sót khi xét 1 / 2 / 3 / 5 phiên | điểm mua, sót khi xét 1 / 2 / 3 / 5 phiên'); Object.keys(T).forEach((y) => { const t = T[y]; log(y + ': ' + t.all + ', ' + t.sa.map((v) => pc(v / t.all)).join(' / ') + ' | ' + t.buy + ', ' + t.sb.map((v) => pc(v / t.buy)).join(' / ')); });
  };
  // Phái sinh: mọi chiến lược trên VN30F1M, không đòn bẩy (ký quỹ 100%), phí 20.000 đồng + trượt 0,2 điểm mỗi hợp đồng mỗi chiều. Nến ngày từ 2017; ORB trên nến phút, ngắn hơn.
  // data: { fut, vn30, m: { '5': nến, '15': …, '30': … } } để thử trong node, không có thì tải từ dchart.
  M.deriv = async function (P, opts, log, tick, q, data) {
    const bt = VST.backtest, now = Math.floor(Date.now() / 1000);
    const get = async (sym, res, from) => { const j = await (await fetch('https://dchart-api.vndirect.com.vn/dchart/history?resolution=' + res + '&symbol=' + sym + '&from=' + from + '&to=' + now)).json(); return (j.t || []).map((t, i) => ({ time: res === 'D' ? Math.floor(t / 86400) * 86400 : t, open: j.o[i], high: j.h[i], low: j.l[i], close: j.c[i], volume: j.v[i] })).filter((b) => b.close > 0); };
    const D = data || { fut: await get('VN30F1M', 'D', 1483228800), vn30: await get('VN30', 'D', 1483228800), m: { 5: await get('VN30F1M', '5', now - 3 * 365 * 86400), 15: await get('VN30F1M', '15', now - 6 * 365 * 86400), 30: await get('VN30F1M', '30', now - 6 * 365 * 86400) } };
    const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10), costs = { buyFee: 0.0001, sellFee: 0.0001, sellTax: 0, lotSize: 1, settleDays: 0, shortable: true, unit: 100000, margin: 1, feePerUnit: 40000 };
    log('VN30F1M: ' + D.fut.length + ' nến ngày từ ' + iso(D.fut[0].time) + '; VN30 ' + D.vn30.length + '; ' + Object.keys(D.m).map((k) => k + ' phút: ' + D.m[k].length + (D.m[k].length ? ' từ ' + iso(D.m[k][0].time) : '')).join(', ')); await tick();
    const go = (b, id, params, dir, from, to) => { let e = b.findIndex((x) => x.time > to); if (e < 0) e = b.length; const c = b.slice(0, e), st = c.findIndex((x) => x.time >= from); if (st < 0 || c.length - st < 60) return null; const r = bt.run(c, { strategy: id, params: params, capital: 1e10, costs: costs, startIndex: st, direction: dir, index: P.index, vn30: D.vn30 }); return bt.metrics(r.equity, r.trades); };
    const show = (m) => (m ? pc(m.cagr) + ' (Sharpe ' + f1(m.sharpe || 0, 2) + ', sụt ' + f1(m.maxDrawdown * 100, 0) + '%, ' + m.trades + ' lệnh)' : '-'), hold = (b, from, to) => { const l = b.filter((x) => x.time >= from && x.time <= to), y = (l[l.length - 1].time - l[0].time) / (365.25 * 86400); return Math.pow(l[l.length - 1].close / l[0].close, 1 / y) - 1; };
    const A0 = D.fut[0].time, C = opts.cut, Z = 9e9; log('giữ hợp đồng: trước 2022 ' + pc(hold(D.fut, A0, C)) + ', từ 2022 ' + pc(hold(D.fut, C, Z)));
    log('ORB, nến phút: khung, vùng đầu phiên, giờ đóng, chiều | nửa đầu | nửa sau');
    for (const tf of ['5', '15', '30']) for (const rg of [15, 30, 60]) { if (rg < +tf || D.m[tf].length < 500) continue; for (const dir of ['long', 'short', 'both']) { const b = D.m[tf], h = b[Math.floor(b.length / 2)].time, pr = { tf: tf, range: rg, cut: '1415' }; log(tf + 'p, ' + rg + ', ' + dir + ' | ' + show(go(b, 'orb', pr, dir, b[0].time, h)) + ' | ' + show(go(b, 'orb', pr, dir, h, Z))); } await tick(); }
    log('Basis: chu kỳ, ngưỡng, chiều | trước 2022 | từ 2022');
    for (const pe of [10, 20, 40]) for (const k of [1, 1.5, 2]) for (const dir of ['long', 'both']) log(pe + ', ' + k + ', ' + dir + ' | ' + show(go(D.fut, 'basis', { period: pe, k: k }, dir, A0, C - 1)) + ' | ' + show(go(D.fut, 'basis', { period: pe, k: k }, dir, C, Z))); await tick();
    log('mọi chiến lược nến ngày, tham số mặc định: chỉ mua | mua và bán khống (trước 2022; từ 2022), xếp theo Sharpe thấp hơn của hai giai đoạn khi đánh hai chiều'); const out = [];
    for (const id of Object.keys(bt.STRATEGIES)) { const st = bt.STRATEGIES[id]; if (st.intraday) continue; const r = []; try { for (const dir of ['long', 'both']) for (const z of [[A0, C - 1], [C, Z]]) r.push(go(D.fut, id, null, dir, z[0], z[1])); } catch (e) { log(id + ' lỗi ' + e.message); continue; } const sh = (m) => (m && m.sharpe) || 0; out.push([Math.min(sh(r[2]), sh(r[3])), st.no + ' ' + st.name + ' | ' + show(r[0]) + '; ' + show(r[1]) + ' | ' + show(r[2]) + '; ' + show(r[3]), Math.min(sh(r[0]), sh(r[1]))]); await tick(); }
    out.sort((x, y) => y[0] - x[0]).forEach((x) => log(x[1])); log('số chiến lược Sharpe > 0 cả hai giai đoạn: hai chiều ' + out.filter((x) => x[0] > 0).length + ', chỉ mua ' + out.filter((x) => x[2] > 0).length + ' trên ' + out.length);
  };
  // Tín hiệu mua của mọi chiến lược (tab Cảnh báo) chia theo điểm Mạnh mà êm của mã ở phiên báo.
  M.sig = async function (P, opts, log, tick) {
    const bt = VST.backtest, E = VST.edge, bars = {}, B = {}, by = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 }), nm = ['≥ 80', '50–79', '20–49', '< 20']; let c = 0; await tick();
    for (const s of P.syms) {
      const x = P.S[s];
      for (const id of Object.keys(bt.STRATEGIES)) {
        const st = bt.STRATEGIES[id]; if (st.derivativeOnly) continue; let sg; try { sg = st.signals(x.bars, bt.defaultParams(id), { index: P.index }); } catch (e) { continue; }
        for (let i = 26; i < x.bars.length - 3; i++) {
          if (!sg.entry[i] || !x.ok[i] || x.bars[i].time < opts.from) continue; const d = pn.at.get(A.day(x.bars[i].time)), r = d && d.get(s); if (!r) continue; const y = A.forward(P, x, i, 9); if (y == null) continue;
          const k = r.score >= 80 ? 0 : r.score >= 50 ? 1 : r.score >= 20 ? 2 : 3, v = [x.bars[i].time, y]; (B[k] = B[k] || []).push(v); by[id] = by[id] || [[], [], [], []]; by[id][k].push(v);
        }
      }
      if (++c % 20 === 0) await tick();
    }
    const yrs = (l) => { const o = {}; l.forEach((v) => { const y = new Date(v[0] * 1000).getUTCFullYear(); (o[y] = o[y] || []).push(v[1]); }); const k = Object.keys(o); return k.filter((y) => mean(o[y]) > 0).length + '/' + k.length; };
    log('điểm của mã lúc báo mua: số tín hiệu, hơn mức chung sau 10 phiên | từ 2022 | số năm hơn');
    [0, 1, 2, 3].forEach((k) => { const l = B[k] || [], a = l.filter((v) => v[0] < opts.cut), b = l.filter((v) => v[0] >= opts.cut); log(nm[k] + ' | ' + a.length + ' ' + pc(mean(a.map((v) => v[1]))) + ' | ' + b.length + ' ' + pc(mean(b.map((v) => v[1]))) + ' | ' + yrs(l)); });
    const g = [0, 0, 0, 0]; Object.keys(by).forEach((id) => { const f = (l, z) => { const m = l.filter((v) => (v[0] >= opts.cut) === z); return m.length >= 30 ? mean(m.map((v) => v[1])) : null; }; [false, true].forEach((z, i) => { const h = f(by[id][0], z), w = f(by[id][2].concat(by[id][3]), z); if (h != null && w != null) { g[i * 2 + 1]++; if (h > w) g[i * 2]++; } }); });
    log('số chiến lược có tín hiệu ở mã ≥ 80 tốt hơn ở mã < 50: ' + g[0] + '/' + g[1] + ' (trước mốc), ' + g[2] + '/' + g[3] + ' (từ mốc)');
  };
  // Mua ở điểm Kiểm lại rồi bán khi nào: so các cách bán (tín hiệu bán theo giá đóng cửa, bán giá mở cửa phiên sau, sớm nhất từ T+2), phí 0,6% cả vòng.
  // Khối ngoại mua ròng theo mã, có từ 30/08/2018: giữ trong IndexedDB của trình duyệt (mỗi mã một bản ghi { d: ngày, v: tỷ đồng }) để lần sau khỏi tải lại.
  const FDB = { open: () => new Promise((ok, no) => { const r = indexedDB.open('vst-audit-foreign', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
    all: (db) => new Promise((ok, no) => { const o = {}, r = db.transaction('f').objectStore('f').openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return ok(o); o[c.key] = c.value; c.continue(); }; r.onerror = () => no(r.error); }),
    put: (db, k, v) => new Promise((ok, no) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }) };
  // foreign: khối ngoại mua bán ròng (VNDirect finfo /v4/foreigns). step=load: tải các mã từng đủ thanh khoản từ 09/2018 (4 mã một lúc). step=probe: dữ liệu có từ bao giờ, một mã nặng bao nhiêu.
  M.foreign = async function (P, opts, log, tick, q) {
    const U = 'https://api-finfo.vndirect.com.vn/v4/foreigns?';
    if ((q.get('step') || 'probe') === 'probe') {
      for (const s of (q.get('ids') || 'HPG,VNM,NAF').split(',')) for (const f of ['', '&fields=code,tradingDate,netVal,buyVal,sellVal']) {
        const t = Date.now(); try { const r = await fetch(U + 'q=code:' + s + '&sort=tradingDate:asc&size=5000' + f), x = await r.text(), j = JSON.parse(x), d = j.data || []; const y = {}; d.forEach((o) => { const k = String(o.tradingDate).slice(0, 4); y[k] = y[k] || [0, 0]; y[k][0]++; if (+o.buyVal || +o.sellVal) y[k][1]++; }); log(s + ' ' + (f ? 'ít trường' : 'đủ trường') + ' | ' + r.status + ' | ' + d.length + ' bản ghi, tổng ' + j.totalElements + ' | ' + Math.round(x.length / 1024) + ' KB, ' + (Date.now() - t) + ' ms | ' + JSON.stringify(d[0])); log('   năm: số phiên, có giao dịch | ' + Object.keys(y).map((k) => k + ':' + y[k].join('/')).join(' ')); } catch (e) { log(s + ' lỗi ' + e.message); } await tick();
      }
      return;
    }
    if (q.get('step') === 'load') {
      const db = await FDB.open(), have = await FDB.all(db), F0 = Date.UTC(2018, 8, 1) / 1000, need = P.syms.filter((s) => { if (have[s]) return false; const x = P.S[s]; let n = 0; x.bars.forEach((b, i) => { if (b.time >= F0 && x.ok[i]) n++; }); return n >= 60; });
      log('đã có ' + Object.keys(have).length + ' mã, cần tải ' + need.length); let k = 0, bad = 0, done = 0;
      const one = async () => { while (k < need.length) { const s = need[k++]; try { const r = await fetch(U + 'q=code:' + s + '&sort=tradingDate:asc&size=5000&fields=tradingDate,netVal'), j = await r.json(), l = (j.data || []).filter((o) => o.tradingDate); await FDB.put(db, s, { d: Int32Array.from(l, (o) => Math.floor(Date.parse(o.tradingDate + 'T00:00:00Z') / 86400000)), v: Float32Array.from(l, (o) => (+o.netVal || 0) / 1e9) }); done++; if (done % 50 === 0) log('… ' + done + '/' + need.length); } catch (e) { bad++; } } };
      await Promise.all([one(), one(), one(), one()]); log('tải xong ' + done + ' mã, lỗi ' + bad);
    }
  };
  // intra: nến trong phiên (VNDirect dchart). step=probe: có từ bao giờ, một mã nặng bao nhiêu.
  M.intra = async function (P, opts, log, tick, q) {
    const U = 'https://dchart-api.vndirect.com.vn/dchart/history?', now = Math.floor(Date.now() / 1000), get = async (s, res, a, b) => { const r = await fetch(U + 'resolution=' + res + '&symbol=' + s + '&from=' + a + '&to=' + b); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    if ((q.get('step') || 'probe') === 'probe') {
      for (const s of ['HPG', 'NT2']) for (const res of ['5', '15', '30', '60']) for (const y of [2015, 2018, 2020, 2022, 2024, 2025, 2026]) {
        const t = Date.now(), a = Date.UTC(y, 0, 1) / 1000; try { const j = await get(s, res, a, Math.min(now, a + 366 * 86400)), n = (j.t || []).length; log(s + ' ' + res + ' phút, năm ' + y + ' | ' + n + ' nến' + (n ? ' | ' + new Date(j.t[0] * 1000).toISOString().slice(0, 16) + ' → ' + new Date(j.t[n - 1] * 1000).toISOString().slice(0, 16) : '') + ' | ' + (Date.now() - t) + ' ms'); } catch (e) { log(s + ' ' + res + ' ' + y + ' lỗi ' + e.message); }
      }
      return;
    }
    // step=skip: điểm mua Kiểm lại mở cửa cao trên 0,5% thì nên bỏ hẳn hay chỉ cần đợi: hơn cả rổ bao nhiêu sau 10, 20 phiên khi mua giá mở cửa, giá trung bình phiên, giá đóng cửa (cả rổ tính cùng kiểu giá).
    if (q.get('step') === 'skip') {
      const bs = {}; P.syms.forEach((s) => { bs[s] = P.S[s].bars; }); const p9 = VST.edge.panel({ symbols: P.syms, bars: bs }, (s) => P.S[s].sector, { sessions: 3300 }), O = []; await tick();
      p9.days.forEach((d) => { const L = []; p9.at.get(d).forEach((r, s) => { const b = bs[s]; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m].time < r.time) lo = m + 1; else hi = m; } const k = lo + 1; if (k + 20 >= b.length || !(b[k].open > 0) || b[k].high === b[k].low) return; const z = b[k], pr = [z.open, (z.open + z.high + z.low + z.close) / 4, z.close]; L.push({ r: r, y: new Date(z.time * 1000).getUTCFullYear(), d: A.day(z.time), g: z.open / b[lo].close - 1, x: pr.map((p0) => [b[k + 10].close / p0 - 1, b[k + 20].close / p0 - 1]) }); });
        if (L.length < 20) return; const m = [0, 1, 2].map((i) => [0, 1].map((j) => mean(L.map((x) => x.x[i][j])))); L.forEach((x) => { const kd = VST.edge.kindOf(x.r); if ((kd !== 'retest' && kd !== 'brk') || VST.edge.later(x.r)) return; O.push({ k: kd, y: x.y, d: x.d, g: x.g, e: [0, 1, 2].map((i) => [0, 1].map((j) => x.x[i][j] - m[i][j])), a: x.x }); }); });
      const cl = (l, f) => { const m = {}; l.forEach((x) => { (m[x.d] = m[x.d] || []).push(f(x)); }); return pc(mean(l.map(f))) + ' (t ' + f1(A.tstat(Object.keys(m).map((k) => mean(m[k]))), 1) + ')'; };
      [['Kiểm lại', 'retest'], ['Vượt đỉnh', 'brk']].forEach((kk) => [['2014–2021', 0, 2021], ['từ 2022', 2022, 9999]].forEach((yy) => [['thấp hơn 0,5%', -1, -0.005], ['trong 0,5%', -0.005, 0.005], ['cao 0,5–1%', 0.005, 0.01], ['cao 1–2%', 0.01, 0.02], ['cao hơn 2%', 0.02, 1]].forEach((g) => { const l = O.filter((x) => x.k === kk[1] && x.y >= yy[1] && x.y <= yy[2] && x.g > g[1] && x.g <= g[2]); if (l.length < 10) { log(kk[0] + ' ' + yy[0] + ' ' + g[0] + ' | ' + l.length); return; } log(kk[0] + ', ' + yy[0] + ', mở ' + g[0] + ' | ' + l.length + ' | hơn rổ sau 10 phiên: mua mở cửa ' + cl(l, (x) => x.e[0][0]) + ', TB phiên ' + cl(l, (x) => x.e[1][0]) + ', đóng cửa ' + cl(l, (x) => x.e[2][0]) + ' | sau 20 phiên: ' + cl(l, (x) => x.e[0][1]) + ', ' + cl(l, (x) => x.e[1][1]) + ', ' + cl(l, (x) => x.e[2][1])); })));
      return;
    }
    // step=dip: mua đầu phiên mã mở cửa thấp hẳn so với hôm trước, bán giá đóng cửa T+2, T+3, T+5, sau phí 0,6%. Giá mua cộng thêm 0,5% vì phải thấy giá mở cửa rồi mới đặt được.
    if (q.get('step') === 'dip') {
      const bs = {}; P.syms.forEach((s) => { bs[s] = P.S[s].bars; }); const p9 = VST.edge.panel({ symbols: P.syms, bars: bs }, (s) => P.S[s].sector, { sessions: 3300 }), O = [], mk = new Map(); await tick();
      p9.days.forEach((d) => { const G = [], L = []; p9.at.get(d).forEach((r, s) => { const b = bs[s]; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m].time < r.time) lo = m + 1; else hi = m; } const k = lo + 1; if (k >= b.length || !(b[k].open > 0) || b[k].high === b[k].low || b[k].open < b[k].low * 0.999) return; const g = b[k].open / b[lo].close - 1; if (Math.abs(g) > 0.16) return; G.push(g);
        const e = b[k].open * 1.005, f = (n) => (k + n < b.length ? b[k + n].close / e - 1.006 : null); L.push({ s: s, d: A.day(b[k].time), y: new Date(b[k].time * 1000).getUTCFullYear(), g: g, sc: r.score, r1: b[lo].close / b[lo - 1].close - 1, c0: f(0), r2: f(2), r3: f(3), r5: f(5), r10: f(10) }); });
        const mg = mean(G); let m3 = L.filter((x) => x.r3 != null); m3 = mean(m3.map((x) => x.r3)); L.forEach((x) => { x.mg = mg; x.m3 = m3; if (x.g < -0.01) O.push(x); }); });
      const med = (l) => { const v = l.slice().sort((x, y) => x - y); return v.length ? v[v.length >> 1] : null; };
      const row = (n, l) => { const u = l.filter((x) => x.r5 != null); if (u.length < 15) { log(n + ' | ' + u.length); return; } const D = {}; u.forEach((x) => { (D[x.d] = D[x.d] || []).push(x); }); const dk = Object.keys(D), by = (f) => dk.map((k) => mean(D[k].map(f)));
        log(n + ' | ' + u.length + ' lệnh, ' + dk.length + ' phiên | T+2 ' + pc(mean(u.map((x) => x.r2))) + ', T+3 ' + pc(mean(u.map((x) => x.r3))) + ', T+5 ' + pc(mean(u.map((x) => x.r5))) + ', T+10 ' + pc(mean(u.filter((x) => x.r10 != null).map((x) => x.r10))) + ' | T+3: thắng ' + f1(100 * u.filter((x) => x.r3 > 0).length / u.length, 0) + '%, giữa ' + pc(med(u.map((x) => x.r3))) + ', cả rổ cùng cách ' + pc(mean(u.map((x) => x.m3))) + ' | TB theo phiên T+3 ' + pc(mean(by((x) => x.r3))) + ' (t ' + f1(A.tstat(by((x) => x.r3)), 1) + '), T+5 ' + pc(mean(by((x) => x.r5))) + ' (t ' + f1(A.tstat(by((x) => x.r5)), 1) + ')'); };
      [['2014–2021', (x) => x.y < 2022], ['từ 2022', (x) => x.y >= 2022]].forEach((y) => { [['từ 80 điểm', (x) => x.sc >= 80], ['50–79', (x) => x.sc >= 50 && x.sc < 80], ['dưới 50', (x) => x.sc < 50]].forEach((z) => [[-0.02, -0.01], [-0.03, -0.02], [-0.045, -0.03], [-1, -0.045]].forEach((g) => row(y[0] + ', ' + z[0] + ', mở thấp ' + f1(-g[1] * 100, 1) + '–' + (g[0] < -0.5 ? '...' : f1(-g[0] * 100, 1)) + '%', O.filter((x) => y[1](x) && z[1](x) && x.g > g[0] && x.g <= g[1])))); });
      const T = O.filter((x) => x.sc >= 80 && x.g <= -0.02);
      [['cả thị trường mở thấp trên 1%', (x) => x.mg < -0.01], ['thị trường mở thấp 0,3–1%', (x) => x.mg >= -0.01 && x.mg < -0.003], ['thị trường mở bình thường', (x) => x.mg >= -0.003]].forEach((z) => ['2014–2021', 'từ 2022'].forEach((y, i) => row('từ 80 điểm, mở thấp từ 2%, ' + z[0] + ', ' + y, T.filter((x) => z[1](x) && (x.y >= 2022) === !!i))));
      for (let y = 2014; y <= 2026; y++) row('từ 80 điểm, mở thấp từ 2%, ' + y, T.filter((x) => x.y === y));
      return;
    }
    // step=gap: nến ngày từ 2014, phiên sau khi mã từ 80 điểm hoặc báo điểm mua, giá từ mở cửa tới đóng cửa và 5, 20 phiên sau theo mức mở cửa cao thấp.
    if (q.get('step') === 'gap' || q.get('step') === 'sell') { const sell = q.get('step') === 'sell';
      const bs = {}; P.syms.forEach((s) => { bs[s] = P.S[s].bars; }); const p9 = VST.edge.panel({ symbols: P.syms, bars: bs }, (s) => P.S[s].sector, { sessions: 3300 }), O = []; await tick();
      p9.days.forEach((d) => { p9.at.get(d).forEach((r, s) => { if (sell ? !(r.score < 70 && r.prev >= 70) : r.score < 80) return; const b = bs[s]; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m].time < r.time) lo = m + 1; else hi = m; } const k = lo + 1; if (k >= b.length || !(b[k].open > 0)) return; const o = b[k].open, f = (n) => (k + n < b.length ? b[k + n].close / o - 1 : null);
        O.push({ y: new Date(b[k].time * 1000).getUTCFullYear(), d: A.day(b[k].time), buy: sell ? r.score < 60 : VST.edge.isBuy(VST.edge.kindOf(r)), g: o / b[lo].close - 1, c: f(0), r5: f(5), r20: f(20), top: b[k].high === b[k].low }); }); });
      const cl = (l, f) => { l = l.filter((x) => f(x) != null); const m = {}; l.forEach((x) => { (m[x.d] = m[x.d] || []).push(f(x)); }); return pc(mean(l.map(f))) + ' (t ' + f1(A.tstat(Object.keys(m).map((k) => mean(m[k]))), 1) + ')'; };
      (sell ? [['vừa rơi dưới 70 điểm', () => true], ['rơi thẳng dưới 60', (x) => x.buy]] : [['từ 80 điểm', () => true], ['điểm mua', (x) => x.buy]]).forEach((g) => [['2014–2021', (x) => x.y < 2022], ['từ 2022', (x) => x.y >= 2022]].forEach((y) => [['thấp hơn 2%', -1, -0.02], ['−2 đến −1%', -0.02, -0.01], ['−1 đến 0%', -0.01, 0], ['0 đến 1%', 0, 0.01], ['1 đến 2%', 0.01, 0.02], ['cao hơn 2%', 0.02, 1], ['mọi mức', -1, 1]].forEach((z) => { const l = O.filter((x) => g[1](x) && y[1](x) && x.g > z[1] && x.g <= z[2] && !x.top); log(g[0] + ', ' + y[0] + ', mở cửa ' + z[0] + ' | ' + l.length + ' | mở → đóng cửa ' + cl(l, (x) => x.c) + ', thấp hơn mở cửa ' + f1(100 * l.filter((x) => x.c < 0).length / Math.max(1, l.length), 0) + '% số lần | sau 5 phiên ' + cl(l, (x) => x.r5) + ' | sau 20 phiên ' + cl(l, (x) => x.r20)); })));
      return;
    }
    // step=fresh: mã đang niêm yết mà danh sách của web (js/universe.js) chưa có, và mã web ghi sai sàn hoặc đã hủy.
    if (q.get('step') === 'fresh') {
      const L = []; for (const f of ['HOSE', 'HNX', 'UPCOM']) { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/stocks?q=type:STOCK~status:LISTED~floor:' + f + '&size=3000')).json(); (j.data || []).forEach((x) => L.push(x)); } const I = VST.universe.info, by = {}; L.forEach((x) => { by[x.code] = x; });
      log(L.length + ' mã đang niêm yết, web có ' + Object.keys(I).length); L.filter((x) => !I[x.code]).sort((x, y) => (x.listedDate < y.listedDate ? 1 : -1)).forEach((x) => log(x.code + ' | ' + x.floor + ' | ' + x.listedDate + ' | ' + x.shortName + ' | ' + x.companyName + ' | ' + (x.industryName || x.sectorName || '')));
      const NEW = L.filter((x) => !I[x.code]).map((x) => x.code), F = L.filter((x) => I[x.code] && x.floor.toLowerCase() !== I[x.code].exchange).map((x) => x.code);
      for (const s of NEW.concat(F)) { try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date:desc&size=20&fields=code,date,floor,adClose,nmValue&q=code:' + s)).json(), l = j.data || []; log(s + ' | ' + l.length + ' phiên | tới ' + (l[0] || {}).date + ' sàn ' + (l[0] || {}).floor + ' giá ' + (l[0] || {}).adClose + ' | GTGD TB ' + (l.reduce((t, x) => t + (+x.nmValue || 0), 0) / Math.max(1, l.length) / 1e9).toFixed(1) + ' tỷ'); } catch (e) { log(s + ' lỗi ' + e.message); } }
      try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/industry_classification?size=9999')).json(), l = j.data || []; log('Ngành: ' + l.length + ' dòng, ví dụ ' + JSON.stringify(l[0]).slice(0, 300)); NEW.forEach((s) => log(s + ' ngành: ' + l.filter((x) => (',' + (x.codeList || '') + ',').includes(',' + s + ',')).map((x) => x.industryLevel + ' ' + x.vietnameseName).join(' > '))); } catch (e) { log('ngành lỗi ' + e.message); }
      log('Web còn mà nguồn không còn niêm yết: ' + Object.keys(I).filter((s) => !by[s] && /^[A-Z0-9]{3}$/.test(s)).join(' ')); log('Khác sàn: ' + Object.keys(I).filter((s) => by[s] && by[s].floor.toLowerCase() !== I[s].exchange).map((s) => s + ' web ' + I[s].exchange + ' nguồn ' + by[s].floor).join(', '));
      return;
    }
    // step=dead: mã đã hủy niêm yết có trong nguồn không (rổ đo chỉ có mã còn niêm yết, nên có thể đẹp hơn thật).
    if (q.get('step') === 'dead') {
      { const gone = P.syms.filter((s) => !VST.universe.info[s]); log('Trong rổ đo có ' + gone.length + ' mã không còn trong danh sách web: ' + gone.map((s) => { const b = P.S[s].bars, n = b.length; return s + ' ' + new Date(b[n - 1].time * 1000).toISOString().slice(0, 7); }).join(', ')); }
      for (const s of ['FLC', 'ROS', 'HAI', 'KLF', 'HVG', 'GAB']) { try { const r = await fetch('https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date:desc&size=3800&fields=code,date,adClose,nmValue&q=code:' + s + '~date:gte:2013-01-01'), j = await r.json(), l = j.data || []; log('stock_prices ' + s + ' | ' + l.length + ' phiên' + (l.length ? ' | tới ' + l[0].date + ' giá ' + l[0].adClose : '')); } catch (e) { log(s + ' lỗi ' + e.message); } }
      { const r = await fetch('https://api-finfo.vndirect.com.vn/v4/stock_prices?size=9000&fields=code,date,nmValue,type&q=type:STOCK~date:gte:2021-06-10~date:lte:2021-06-11'), j = await r.json(), l = j.data || [], S2 = {}; l.forEach((x) => { S2[x.code] = Math.max(S2[x.code] || 0, +x.nmValue || 0); }); const miss = Object.keys(S2).filter((c) => /^[A-Z0-9]{3}$/.test(c) && S2[c] >= 3e9 && !P.S[c]); log('Ảnh chụp 10/6/2021: ' + Object.keys(S2).length + ' mã, đủ thanh khoản mà không có trong rổ: ' + (miss.join(' ') || 'không') + ' | có FLC: ' + !!S2.FLC); }
      for (const st of ['DELISTED', 'delisted', 'SUSPENDED', '']) { try { const r = await fetch('https://api-finfo.vndirect.com.vn/v4/stocks?q=type:STOCK' + (st ? '~status:' + st : '') + '&size=3000'), j = await r.json(), l = j.data || []; const by = {}; l.forEach((x) => { by[x.status + '/' + x.floor] = (by[x.status + '/' + x.floor] || 0) + 1; }); log((st || 'mọi mã') + ' | ' + l.length + ' | ' + JSON.stringify(by) + ' | ' + l.slice(0, 5).map((x) => JSON.stringify(x)).join(' ').slice(0, 900)); } catch (e) { log(st + ' lỗi ' + e.message); } }
      for (const s of ['FLC', 'ROS', 'HAI', 'AMD', 'KLF', 'GAB', 'TGG', 'IBC', 'VKC', 'FTM', 'HVG', 'TS4', 'KSH', 'PXS']) { try { const j = await get(s, 'D', Date.UTC(2013, 0, 1) / 1000, now), n = (j.t || []).length; log(s + ' | trong rổ web: ' + !!VST.universe.info[s] + ' | ' + n + ' nến' + (n ? ' | ' + new Date(j.t[0] * 1000).toISOString().slice(0, 10) + ' → ' + new Date(j.t[n - 1] * 1000).toISOString().slice(0, 10) + ', giá cuối ' + j.c[n - 1] : '')); } catch (e) { log(s + ' lỗi ' + e.message); } }
      return;
    }
    // step=run: nến 15 phút khoảng 6 tháng gần nhất. Giá vượt đỉnh 20 phiên trong phiên thì lúc 14:15 và cuối phiên còn trên đỉnh không, theo giờ vượt, điểm phiên trước, nhịp khối lượng.
    const bars = {}; P.syms.forEach((s) => { bars[s] = P.S[s].bars; }); const pn = VST.edge.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: q.get('old') ? 1300 : 200 }), pt = new Map(); pn.days.forEach((d) => { const m = pn.at.get(d); let k = null; m.forEach((r) => { if (k == null) k = A.day(r.time); }); if (k != null) pt.set(k, m); }); await tick();
    const F0 = Date.UTC(q.get('old') ? 2022 : 2026, q.get('old') ? 0 : 5, 1) / 1000 /* old=1: thêm các ngày lẻ có nến 15 phút từ 2022 (thường là ngày cuối tháng) */, list = P.syms.filter((s) => { const x = P.S[s], n = x.bars.length; let c = 0; for (let i = Math.max(0, n - 140); i < n; i++) if (x.ok[i]) c++; return c >= 60; }), ev = []; let k0 = 0, bad = 0, sess = 0, t0 = 0;
    // step=dip15: mã mở cửa thấp từ 2% có mua được thật quanh giá mở cửa không: nến 15 phút đầu đóng cửa ở đâu, khối lượng bao nhiêu, mua giá đó thì còn lãi không (sau phí 0,6%).
    if (q.get('step') === 'dip15') {
      const O = [], go = async () => { while (k0 < list.length) { const s = list[k0++]; try { const j = await get(s, '15', F0, now), D = {}; (j.t || []).forEach((t, i) => { const d = A.day(t); (D[d] = D[d] || []).push([(t % 86400) / 3600 + 7, j.o[i], j.h[i], j.l[i], j.c[i], j.v[i]]); });
        const b = bars[s], ix = {}; b.forEach((x, i) => { ix[A.day(x.time)] = i; });
        Object.keys(D).forEach((d) => { const l = D[d], k = ix[+d]; if (k == null || k < 25 || l.length < 12 || +d >= A.day(now)) return; const g = b[k].open / b[k - 1].close - 1; if (g > -0.02 || g < -0.16) return; const pm = pt.get(A.day(b[k - 1].time)), r = pm && pm.get(s); if (!r) return; let v = 0; for (let i = k - 20; i < k; i++) v += b[i].volume / 20; const o = l[0][1], f = (n, p) => (k + n < b.length ? b[k + n].close / (b[k].close * p / l[l.length - 1][4]) - 1.006 : null);
          O.push({ s: s, d: +d, g: g, sc: r.score, t0: l[0][0], c1: l[0][4] / o - 1, h1: l[0][2] / o - 1, l1: l[0][3] / o - 1, c2: l[1][4] / o - 1, v1: l[0][5] / v, r0: f(3, o * 1.005), r1: f(3, l[0][4]), r2: f(3, l[1][4]), r5: f(5, l[0][4]) }); }); } catch (e) { bad++; } } };
      await Promise.all([1, 2, 3, 4, 5, 6].map(go)); log(O.length + ' lần mở thấp từ 2%, lỗi ' + bad);
      [[-0.03, -0.02], [-0.045, -0.03], [-1, -0.045]].forEach((g) => [['mọi mã', () => true], ['từ 80 điểm', (x) => x.sc >= 80]].forEach((z) => { const l = O.filter((x) => x.g > g[0] && x.g <= g[1] && z[1](x) && x.r5 != null); if (!l.length) return; const m = (f) => pc(mean(l.map(f))); log(z[0] + ', mở thấp ' + f1(-g[1] * 100, 1) + '% trở lên | ' + l.length + ' lần, ' + new Set(l.map((x) => x.d)).size + ' phiên | nến 15 phút đầu so với mở cửa: đóng ' + m((x) => x.c1) + ', cao ' + m((x) => x.h1) + ', thấp ' + m((x) => x.l1) + ', nến thứ hai đóng ' + m((x) => x.c2) + ', KL nến đầu bằng ' + f1(100 * mean(l.map((x) => x.v1)), 0) + '% cả ngày thường | T+3 mua giá mở +0,5% ' + m((x) => x.r0) + ', mua sau 15 phút ' + m((x) => x.r1) + ', sau 30 phút ' + m((x) => x.r2) + ', T+5 mua sau 15 phút ' + m((x) => x.r5)); }));
      O.filter((x) => x.g <= -0.045).sort((x, y) => y.d - x.d).slice(0, 25).forEach((x) => log(x.s + ' ' + new Date(x.d * 86400000).toISOString().slice(0, 10) + ' điểm ' + x.sc + ' mở ' + pc(x.g) + ' | 15 phút đầu đóng ' + pc(x.c1) + ', cao ' + pc(x.h1) + ', KL ' + f1(100 * x.v1, 0) + '% | T+3 ' + pc(x.r1)));
      return;
    }
    // step=open15: giá mở cửa cao thấp trên 1% có phải chỉ là vài lệnh lẻ không: đo tiếp từ sau 15 phút, 30 phút, 10 giờ tới đóng cửa.
    if (q.get('step') === 'open15') {
      const O = [], go = async () => { while (k0 < list.length) { const s = list[k0++]; try { const j = await get(s, '15', F0, now), D = {}; (j.t || []).forEach((t, i) => { const d = A.day(t); (D[d] = D[d] || []).push([j.o[i], j.c[i], j.v[i]]); });
        const b = bars[s], ix = {}; b.forEach((x, i) => { ix[A.day(x.time)] = i; });
        Object.keys(D).forEach((d) => { const l = D[d], k = ix[+d]; if (k == null || k < 25 || l.length < 12 || +d >= A.day(now) || b[k].high === b[k].low) return; const g = b[k].open / b[k - 1].close - 1; if (Math.abs(g) > 0.16) return; const pm = pt.get(A.day(b[k - 1].time)), r = pm && pm.get(s); if (!r) return; const c = l[l.length - 1][1];
          O.push({ d: +d, g: g, sc: r.score, pv: r.prev, a: c / l[0][0] - 1, b: c / l[0][1] - 1, e: c / l[1][1] - 1, h: c / l[Math.min(3, l.length - 1)][1] - 1, f: l[0][1] / l[0][0] - 1 }); }); } catch (e) { bad++; } } };
      await Promise.all([1, 2, 3, 4, 5, 6].map(go)); log(O.length + ' phiên-mã, lỗi ' + bad); const cl2 = (l, f) => { const m = {}; l.forEach((x) => { (m[x.d] = m[x.d] || []).push(f(x)); }); return pc(mean(l.map(f))) + ' (t ' + f1(A.tstat(Object.keys(m).map((k) => mean(m[k]))), 1) + ')'; };
      [['mọi mã', () => true], ['từ 80 điểm', (x) => x.sc >= 80], ['vừa rơi dưới 70', (x) => x.sc < 70 && x.pv >= 70]].forEach((z) => [['cao hơn 2%', 0.02, 1], ['cao 1–2%', 0.01, 0.02], ['trong 1%', -0.01, 0.01], ['thấp 1–2%', -0.02, -0.01], ['thấp hơn 2%', -1, -0.02]].forEach((g) => { const l = O.filter((x) => z[1](x) && x.g > g[1] && x.g <= g[2]); if (l.length < 5) return; log(z[0] + ', mở ' + g[0] + ' | ' + l.length + ' lần | 15 phút đầu ' + cl2(l, (x) => x.f) + ' | tới đóng cửa: từ mở cửa ' + cl2(l, (x) => x.a) + ', sau 15 phút ' + cl2(l, (x) => x.b) + ', sau 30 phút ' + cl2(l, (x) => x.e) + ', từ 10 giờ ' + cl2(l, (x) => x.h)); }));
      return;
    }
    // step=next: phiên sau khi báo điểm mua thì giờ nào giá rẻ nhất, đặt thấp hơn giá mở cửa có lợi không. Giá so với giá mở cửa phiên đó.
    if (q.get('step') === 'next') {
      const SL = [9.25, 9.5, 10, 10.5, 11, 11.25, 13, 13.5, 14, 14.25, 14.75], O = []; const go = async () => { while (k0 < list.length) { const s = list[k0++]; try { const j = await get(s, '15', F0, now), D = {}; (j.t || []).forEach((t, i) => { const d = A.day(t); (D[d] = D[d] || []).push([(t % 86400) / 3600 + 7, j.o[i], j.h[i], j.l[i], j.c[i]]); });
        const b = bars[s], ix = {}; b.forEach((x, i) => { ix[A.day(x.time)] = i; });
        Object.keys(D).forEach((d) => { const l = D[d], k = ix[+d]; if (k == null || k < 25 || l.length < 12 || +d >= A.day(now)) return; const pm = pt.get(A.day(b[k - 1].time)), r = pm && pm.get(s); if (!r || r.score < 80) return; const o = l[0][1], cl = l[l.length - 1][4], at = (h) => { let v = null; l.forEach((x) => { if (x[0] + 0.249 < h) v = x[4]; }); return v == null ? l[0][4] : v; }, lo = Math.min.apply(null, l.map((x) => x[3]));
          O.push({ d: +d, buy: VST.edge.isBuy(VST.edge.kindOf(r)), gap: b[k].open / b[k - 1].close - 1, p: SL.map((h) => (h > 14.5 ? cl : at(h)) / o - 1), lo: lo / o - 1, cl: cl / o - 1 }); }); } catch (e) { bad++; } } };
      await Promise.all([1, 2, 3, 4, 5, 6].map(go)); log(O.length + ' phiên-mã từ 80 điểm, trong đó ' + O.filter((x) => x.buy).length + ' phiên ngay sau điểm mua, lỗi ' + bad); const cl2 = (l, f) => { const m = {}; l.forEach((x) => { (m[x.d] = m[x.d] || []).push(f(x)); }); const v = Object.keys(m).map((k) => mean(m[k])); return pc(mean(l.map(f))) + ' (t ' + f1(A.tstat(v), 1) + ')'; };
      const show = (n, l) => { if (!l.length) return; log(n + ' | ' + l.length + ' | giá so với mở cửa: ' + SL.map((h, i) => Math.floor(h) + ':' + ('0' + Math.round((h % 1) * 60)).slice(-2) + ' ' + cl2(l, (x) => x.p[i])).join(', ')); log('   đặt thấp hơn mở cửa, không khớp thì mua cuối phiên: ' + [0.005, 0.01, 0.015, 0.02, 0.03].map((c) => f1(c * 100, 1) + '% khớp ' + f1(100 * l.filter((x) => x.lo < -c).length / l.length, 0) + '%, giá mua TB ' + cl2(l, (x) => (x.lo < -c ? -c : x.cl))).join(' | ')); };
      [['từ 80 điểm', O], ['ngay sau điểm mua', O.filter((x) => x.buy)]].forEach((g) => { show(g[0], g[1]); show(g[0] + ', mở cửa cao hơn 1%', g[1].filter((x) => x.gap > 0.01)); show(g[0] + ', mở cửa trong 1%', g[1].filter((x) => Math.abs(x.gap) <= 0.01)); show(g[0] + ', mở cửa thấp hơn 1%', g[1].filter((x) => x.gap < -0.01)); });
      return;
    }
    const one = async () => { while (k0 < list.length) { const s = list[k0++]; try { const j = await get(s, '15', F0, now), D = {}; (j.t || []).forEach((t, i) => { const d = A.day(t); (D[d] = D[d] || []).push([t % 86400, j.o[i], j.h[i], j.l[i], j.c[i], j.v[i]]); });
      const b = bars[s], ix = {}; b.forEach((x, i) => { ix[A.day(x.time)] = i; }); let run = 0;
      Object.keys(D).forEach((d) => { const l = D[d], k = ix[+d]; if (k == null || k < 25 || l.length < 12 || +d >= A.day(now)) return; run++; t0 = t0 ? Math.min(t0, +d) : +d; sess++; const pm = pt.get(A.day(b[k - 1].time)), r = pm && pm.get(s); if (!r || r.f.brk20 > 0) return;
        const g = b[k].close / l[l.length - 1][4]; if (!(Math.abs(g - 1) < 0.6)) return; let H = 0, V = 0; for (let i = k - 20; i < k; i++) { H = Math.max(H, b[i].high); V += b[i].volume / 20; }
        const c = l.findIndex((x) => x[2] * g > H * 1.0005); if (c < 0) return; const at = l.filter((x) => x[0] < 7.25 * 3600), p15 = at.length ? at[at.length - 1][4] * g : null; let cum = 0; for (let i = 0; i <= c; i++) cum += l[i][5]; const tm = l[c][0] / 3600 + 7, frac = tm < 12 ? (tm - 9 + 0.25) / 4.75 : (tm - 13 + 2.5 + 0.25) / 4.75;
        const fw = (n) => (k + n < b.length && b[k + n].open > 0 ? b[k + n].open : null), e = Math.max(l[c][1] * g, H) * 1.002;
        ev.push({ d: +d, r14: p15 && fw(6) ? fw(6) / p15 * 0.9945 - 1 : null, sc: r.score, dist: -r.f.brk20, tm: tm, first: c === 0 && l[0][1] * g > H, pace: V > 0 ? cum / V / Math.max(0.05, frac) : 0, p15: p15 > H, late: c >= at.length, close: b[k].close > H, m15: p15 ? b[k].close / p15 - 1 : 0, e: e, c: b[k].close, r5: fw(6) ? [fw(6) / e * 0.9945 - 1, fw(6) / b[k].close * 0.9945 - 1] : null }); });
    } catch (e) { bad++; } } };
    await Promise.all([1, 2, 3, 4, 5, 6].map(one)); log(list.length + ' mã, ' + sess + ' phiên-mã từ ' + new Date(t0 * 86400000).toISOString().slice(0, 10) + ', lỗi ' + bad + ', số lần vượt đỉnh trong phiên ' + ev.length);
    const pct = (l, f) => (l.length ? f1(100 * l.filter(f).length / l.length, 0) + '%' : '-'), row = (n, l) => { const y = l.filter((x) => x.p15 && !x.late), z = l.filter((x) => !x.p15 && !x.late), h = l.filter((x) => x.r5); log(n + ' | ' + l.length + ' lần, cuối phiên còn trên đỉnh ' + pct(l, (x) => x.close) + ' | 14:15 còn trên: ' + pct(l.filter((x) => !x.late), (x) => x.p15) + ', trong đó cuối phiên còn trên ' + pct(y, (x) => x.close) + ', từ 14:15 tới cuối phiên ' + pc(mean(y.map((x) => x.m15))) + ' | 14:15 đã tụt mà cuối phiên lên lại ' + pct(z, (x) => x.close) + ' | giữ 5 phiên sau phí: mua lúc vượt ' + pc(mean(h.map((x) => x.r5[0]))) + ', mua cuối phiên nếu còn trên ' + pc(mean(h.filter((x) => x.close).map((x) => x.r5[1]))) + ' (' + h.length + ')'); };
    { const ds = Array.from(new Set(ev.map((x) => x.d))).sort((x, y) => x - y), D6 = Date.UTC(2026, 5, 20) / 86400000, rec = ds.filter((d) => d > D6), mid = rec[rec.length >> 1]; [['trước 6/2026 (ngày lẻ)', (x) => x.d <= D6], ['nửa đầu', (x) => x.d > D6 && x.d < mid], ['nửa sau', (x) => x.d >= mid]].forEach((h) => [['mọi mã', 0], ['từ 80 điểm', 80]].forEach((z) => { const l = ev.filter((x) => h[1](x) && x.sc >= z[1]); if (!l.length) return; row(h[0] + ', ' + z[0], l); const y = l.filter((x) => x.p15 && !x.late && x.r14 != null && x.r5); log('   ' + new Set(l.map((x) => x.d)).size + ' phiên; 14:15 còn trên đỉnh, giữ 5 phiên sau phí: mua lúc vượt ' + pc(mean(y.map((x) => x.r5[0]))) + ', mua 14:15 ' + pc(mean(y.map((x) => x.r14))) + ' (' + y.length + ') | 14:15 đã tụt mà lỡ mua lúc vượt ' + pc(mean(l.filter((x) => !x.p15 && !x.late && x.r5).map((x) => x.r5[0])))); })); }
    const SC = [['từ 80 điểm', (x) => x.sc >= 80], ['50 đến 79 điểm', (x) => x.sc >= 50 && x.sc < 80], ['dưới 50 điểm', (x) => x.sc < 50]]; row('mọi mã', ev); SC.forEach((s) => row(s[0], ev.filter(s[1])));
    [['mở cửa đã trên đỉnh', (x) => x.first], ['vượt trước 10 giờ', (x) => !x.first && x.tm < 10], ['10 giờ tới nghỉ trưa', (x) => x.tm >= 10 && x.tm < 12], ['13 tới 14 giờ', (x) => x.tm >= 13 && x.tm < 14], ['sau 14 giờ', (x) => x.tm >= 14]].forEach((s) => { row(s[0], ev.filter(s[1])); row('  ' + s[0] + ', từ 80 điểm', ev.filter((x) => s[1](x) && x.sc >= 80)); });
    [['nhịp KL lúc vượt dưới 0,7 lần', (x) => x.pace < 0.7], ['0,7 đến 1,3 lần', (x) => x.pace >= 0.7 && x.pace < 1.3], ['1,3 đến 2,5 lần', (x) => x.pace >= 1.3 && x.pace < 2.5], ['từ 2,5 lần', (x) => x.pace >= 2.5]].forEach((s) => { row(s[0], ev.filter(s[1])); row('  ' + s[0] + ', từ 80 điểm', ev.filter((x) => s[1](x) && x.sc >= 80)); });
  };
  M.exit = async function (P, opts, log, tick, q) {
    const E = VST.edge, bars = {}, kind = (q && q.get('kind')) || 'retest'; P.syms.forEach((s) => { bars[s] = P.S[s].bars; });
    const pn = E.panel({ symbols: P.syms, bars: bars }, (s) => P.S[s].sector, { sessions: 5000 }), MAX = 120; await tick();
    const sma = (b, n) => { const o = new Float64Array(b.length); let t = 0; for (let i = 0; i < b.length; i++) { t += b[i].close; if (i >= n) t -= b[i - n].close; o[i] = i >= n - 1 ? t / n : NaN; } return o; };
    const X = { 'giữ 10 phiên': (c) => c.h >= 9, 'giữ 20 phiên': (c) => c.h >= 19, 'giữ 40 phiên': (c) => c.h >= 39, 'giữ 60 phiên': (c) => c.h >= 59, 'điểm dưới 80': (c) => c.sc != null && c.sc < 80, 'điểm dưới 50': (c) => c.sc != null && c.sc < 50, 'điểm dưới 20': (c) => c.sc != null && c.sc < 20,
      'thủng MA20': (c) => c.p < c.m20, 'thủng MA50': (c) => c.p < c.m50, 'thủng đáy 10 phiên': (c) => c.p < c.lo10, 'lùi 7% từ đỉnh sau mua': (c) => c.p < c.top * 0.93, 'lùi 12% từ đỉnh sau mua': (c) => c.p < c.top * 0.88,
      'lỗ 7% hoặc giữ 40': (c) => c.p < c.e * 0.93 || c.h >= 39, 'lỗ 5% hoặc giữ 20': (c) => c.p < c.e * 0.95 || c.h >= 19, 'lãi 10% / lỗ 5% / giữ 20': (c) => c.p > c.e * 1.1 || c.p < c.e * 0.95 || c.h >= 19, 'điểm dưới 50 hoặc lỗ 7%': (c) => (c.sc != null && c.sc < 50) || c.p < c.e * 0.93, 'điểm dưới 20 hoặc thủng MA50': (c) => (c.sc != null && c.sc < 20) || c.p < c.m50 };
    // what=port: danh mục tối đa 10 mã, mỗi mã 1/10 vốn, chọn điểm cao trước; phí 0,15% mua, 0,25% bán, trượt giá 0,1% mỗi chiều; mua, bán giá mở cửa phiên sau.
    if (q && q.get('what') === 'port') {
      const ma = {}, m200 = {}, m50i = {}, idx = P.index || [], days = P.days.filter((d) => d * 86400 >= opts.from), at = {}, sm = {}; let t = 0; idx.forEach((b, i) => { t += b.close; if (i >= 100) t -= idx[i - 100].close; if (i >= 99) ma[A.day(b.time)] = b.close >= t / 100; }); [[50, m50i], [200, m200]].forEach((v) => { const z = sma(idx, v[0]); idx.forEach((b, i) => { if (z[i] === z[i]) v[1][A.day(b.time)] = b.close >= z[i]; }); });
      // px=avg|close: khớp ở giá trung bình phiên hoặc giá đóng cửa, thay cho giá mở cửa (giá mở cửa có khi chỉ là ít lệnh). Điểm và luật bán không đổi.
      if (q.get('px')) { const PX = q.get('px'); P.syms.forEach((s) => { bars[s] = bars[s].map((b) => Object.assign({}, b, { o0: b.open, open: PX === 'close' ? b.close : (b.open + b.high + b.low + b.close) / 4 })); }); log('giá khớp: ' + PX); }
      P.syms.forEach((s) => { const m = new Map(); bars[s].forEach((b, i) => m.set(A.day(b.time), i)); at[s] = m; }); const pt = new Map(); pn.days.forEach((d) => { const m = pn.at.get(d); let k = null; for (const r of m.values()) { k = A.day(r.time); break; } if (k != null) pt.set(k, m); });
      // o: { mk(d) → phần vốn mỗi mã 0–1 theo thị trường, can(r) lọc điểm mua, ord(r) thứ tự chọn (lớn trước), sec tối đa số mã một ngành, wt(r) tỷ trọng theo mã }
      const sim = (exit, filter, top, slots, o) => { const SL = slots || 10; o = o || {}; const O = o;
        let cash = 1, pos = [], sell = [], buy = [], n = 0, win = 0, days2 = 0; const eq = [], last = {};
        days.forEach((d, di) => {
          sell = sell.filter((o) => { const i = at[o.s].get(d); if (i == null) return true; const b = bars[o.s], lock = b[i].high === b[i].low && b[i].close <= b[i - 1].close * (1 - A.band(P.S[o.s].ex, b[i].time)) * 1.005; if (lock) return true; const v = o.q * b[i].open * 0.999 * 0.9975; cash += v; n++; if (v > o.cost) win++; days2 += di - o.d0; pos = pos.filter((x) => x !== o); return false; });
          pos = pos.filter((o) => { if (at[o.s].has(d)) { o.seen = di; return true; } if (di - o.seen <= 30) return true; cash += o.q * last[o.s] * 0.7; n++; return false; }); sell = sell.filter((o) => pos.indexOf(o) >= 0); // ngừng giao dịch 30 phiên: coi như bán lỗ thêm 30%
          const now = () => cash + pos.reduce((a2, o) => a2 + o.q * (last[o.s] || o.e), 0), E0 = now();
          const fill = (pk, E0) => { buy.forEach((r) => { if (pos.length >= SL || pos.some((o) => o.s === r.symbol)) return; const i = at[r.symbol].get(d), b = bars[r.symbol]; if (i == null || b[i][pk] >= b[i - 1].close * (1 + A.band(P.S[r.symbol].ex, b[i].time)) * 0.995 || (o.gap != null && (b[i].o0 || b[i][pk]) > b[i - 1].close * (1 + o.gap)) || (o.gapMin != null && (b[i].o0 || b[i][pk]) <= b[i - 1].close * (1 + o.gapMin))) return; if (o.sec && pos.filter((x) => P.S[x.s].sector === P.S[r.symbol].sector).length >= o.sec) return; const want = E0 / SL * r.w * (O.pyr ? O.pyr.first : 1), amt = Math.min(cash, want); if (!(want > 0) || amt < want / 2) return; const px = b[i][pk] * 1.001 * 1.0015; pos.push({ s: r.symbol, q: amt / px, e: b[i][pk], cost: amt, d0: di, seen: di, top: b[i][pk] }); last[r.symbol] = b[i][pk]; cash -= amt; }); buy = []; };
          // pyr { first, at, sc, down }: vào trước một phần, khi lãi từ at (down: khi lỗ quá at) mà điểm còn từ sc thì phiên sau mua nốt phần còn lại; giá vốn tính lại theo bình quân.
          if (O.pyr) pos.forEach((x) => { if (!x.want || x.added || sell.indexOf(x) >= 0) return; const i = at[x.s].get(d); if (i == null) return; const b = bars[x.s], amt = Math.min(cash, E0 / SL * (1 - O.pyr.first)); x.want = false; if (!(amt > 0) || b[i].open >= b[i - 1].close * (1 + A.band(P.S[x.s].ex, b[i].time)) * 0.995) return; const q2 = amt / (b[i].open * 1.001 * 1.0015); x.e = (x.e * x.q + b[i].open * q2) / (x.q + q2); x.q += q2; x.cost += amt; cash -= amt; x.added = true; });
          fill('open', E0);
          const m = pt.get(d);
          pos.forEach((o) => { const i = at[o.s].get(d); if (i == null) return; const b = bars[o.s], g = b[i].close / b[i - 1].close; if (Math.abs(g - 1) > 0.25) { o.q /= g; o.e *= g; o.top *= g; } last[o.s] = b[i].close; o.top = Math.max(o.top, b[i].close); const r = m && m.get(o.s), z = cache2(o.s); if (O.pyr && !o.added) { const g2 = b[i].close / o.e - 1; o.want = (O.pyr.down ? g2 <= -O.pyr.at : g2 >= O.pyr.at) && !!r && r.score >= (O.pyr.sc || 80); } if (O.swap) o.st = { h: di - o.d0 + 1, g: b[i].close / o.e - 1, sc: r ? r.score : null }; if (di - o.d0 >= (O.late || 1) && sell.indexOf(o) < 0 && exit({ s: o.s, d: d, d0: days[o.d0], h: di - o.d0 + 1, p: b[i].close, e: o.e, top: o.top, sc: r ? r.score : null, atr: r ? r.f.atr : null, m20: z.m20[i], m50: z.m50[i] })) { const lk = b[i].high === b[i].low && b[i].close <= b[i - 1].close * (1 - A.band(P.S[o.s].ex, b[i].time)) * 1.005; if (!O.sc || di - o.d0 < 2 || lk) { sell.push(o); return; } const v = o.q * b[i].close * 0.999 * 0.9975; cash += v; n++; if (v > o.cost) win++; days2 += di - o.d0; pos = pos.filter((x) => x !== o); } });
          eq.push([d, now()]);
          if (m && !(filter && ma[d] === false)) buy = Array.from(m.values()).filter((r) => (o.can ? o.can(r) : top ? r.score >= top : r.kind === kind)).map((r) => ({ symbol: r.symbol, score: r.score, f: r.f, k: o.ord ? o.ord(r, d) : r.score, w: (o.wt ? o.wt(r) : 1) * (o.mk ? o.mk(d) : 1) })).sort((x, y) => y.k - x.k || y.f.r60 - x.f.r60 || (x.symbol < y.symbol ? -1 : 1)).slice(0, 20);
          // swap(st): danh mục đã đầy mà có điểm mua mới thì bán bớt mã yếu (st = { h, g, sc }) để lấy chỗ, mỗi phiên tối đa bằng số mã mới; yếu nhất (điểm thấp) bán trước.
          if (o.swap && buy.length) { let need = buy.filter((r) => !pos.some((x) => x.s === r.symbol)).length - (SL - pos.length + sell.length); if (need > 0) pos.filter((x) => sell.indexOf(x) < 0 && x.st && x.st.sc != null && di - x.d0 >= (O.late || 1) && o.swap(x.st)).sort((x, y) => x.st.sc - y.st.sc || x.st.g - y.st.g).slice(0, need).forEach((x) => sell.push(x)); }
          if (o.bc && buy.length) fill('close', now());
        });
        const st = (l) => { if (l.length < 50) return '-'; const y = (l[l.length - 1][0] - l[0][0]) / 365.25; let pk = 0, dd = 0; l.forEach((v) => { pk = Math.max(pk, v[1]); dd = Math.max(dd, 1 - v[1] / pk); }); return pc(Math.pow(l[l.length - 1][1] / l[0][1], 1 / y) - 1) + ' DD' + f1(dd * 100, 0); }, by = {}; eq.forEach((v) => { const y = yr0(v[0]); (by[y] = by[y] || []).push(v[1]); }); let pv = 1;
        const cutD = opts.cut / 86400; return st(eq) + ' | ' + st(eq.filter((v) => v[0] >= cutD)) + ' | ' + n + ' lệnh, thắng ' + pc(win / n) + ', giữ ' + f1(days2 / n, 0) + ' | ' + Object.keys(by).map((y) => { const e2 = by[y][by[y].length - 1], o = y.slice(2) + ':' + Math.round((e2 / pv - 1) * 100); pv = e2; return o; }).join(' ');
      };
      const yr0 = (d) => String(new Date(d * 86400000).getUTCFullYear()), c2 = {}, cache2 = (s) => c2[s] || (c2[s] = { m20: sma(bars[s], 20), m50: sma(bars[s], 50) });
      { const f = (y) => { const l = idx.filter((b) => new Date(b.time * 1000).getUTCFullYear() >= y), p0 = idx.filter((b) => new Date(b.time * 1000).getUTCFullYear() < y).pop(); if (!p0 || !l.length) return '-'; const z = l[l.length - 1], n = (z.time - p0.time) / 86400 / 365.25; let pk = p0.close, dd = 0; l.forEach((b) => { pk = Math.max(pk, b.close); dd = Math.max(dd, 1 - b.close / pk); }); return f1(p0.close, 2) + ' → ' + f1(z.close, 2) + ', ' + pc(Math.pow(z.close / p0.close, 1 / n) - 1) + ' mỗi năm, sụt sâu nhất ' + f1(dd * 100, 0) + '%'; }; log('VN-Index (chưa kể cổ tức) từ 2018 ' + f(2018) + ' | từ 2022 ' + f(2022)); }
      log('danh mục 10 mã: lãi mỗi năm, sụt sâu nhất | từ 2022 | số lệnh | từng năm');
      // grid=1: độ bền của luật "điểm dưới X hoặc lỗ Y%" khi đổi X, Y và số mã nắm.
      if (q.get('grid')) {
        const R2 = (x, y) => (c) => (c.sc != null && c.sc < x) || (y && c.p < c.e * (1 - y / 100));
        for (const x of [30, 40, 50, 60, 70]) for (const y of [0, 5, 7, 10, 15]) { log('dưới ' + x + ', lỗ ' + (y || 'không') + ' | ' + sim(R2(x, y), 0)); await tick(); }
        for (const n of [5, 7, 15, 20]) { log('dưới 50, lỗ 7, nắm ' + n + ' mã | ' + sim(R2(50, 7), 0, 0, n)); await tick(); }
        return;
      }
      // money=1: luật bán đã chọn (điểm dưới 70 hoặc lỗ 7%), so cách chọn mã, tỷ trọng và lọc thị trường. Dòng "chọn ngẫu nhiên" cho biết kết quả dao động bao nhiêu khi cùng luật mà bốc mã khác.
      if (q.get('money')) {
        const EX = (c) => (c.sc != null && c.sc < 70) || c.p < c.e * 0.93, rnd = (seed) => (r, d) => { let h = seed * 7919 + d; for (let i = 0; i < r.symbol.length; i++) h = (h * 31 + r.symbol.charCodeAt(i)) | 0; h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
        const br = {}; pn.days.forEach((d) => { const m = pn.at.get(d); let n = 0, u = 0, k = null; m.forEach((r) => { k = k == null ? A.day(r.time) : k; n++; if (r.f.r10 > 0) u++; }); if (k != null) br[k] = n ? u / n : 0; });
        // money=2: cùng luật bán, bốc ngẫu nhiên 8 lần trong từng nhóm mã, lấy trung bình và biên thấp, cao: hơn nhau do nhóm mã hay do may rủi.
        if (Number(q.get('money')) >= 2) {
          const G = Number(q.get('money')) >= 3 ? null : [['Kiểm lại', (r) => r.kind === 'retest'], ['Vượt đỉnh từ nền êm', (r) => ((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80)], ['từ 95 điểm', (r) => r.score >= 95], ['từ 90 điểm', (r) => r.score >= 90], ['từ 80 điểm', (r) => r.score >= 80], ['từ 80 điểm, không phải Kiểm lại', (r) => r.score >= 80 && r.kind !== 'retest'], ['từ 80 điểm, vượt đỉnh 20 phiên hôm nay', (r) => r.score >= 80 && r.f.brk20 > 0], ['từ 80 điểm, 5 phiên giảm', (r) => r.score >= 80 && r.f.r5 < 0], ['70–79 điểm', (r) => r.score >= 70 && r.score < 80]];
          const CTL = (c) => c.p < c.e * 0.93 || c.h >= 33; log('nhóm: lãi mỗi năm TB (thấp…cao) | từ 2022 TB (thấp…cao)');
          const SEEDS = Number(q.get('seeds')) || 8; /* seeds=24: nhiều lần bốc hơn, số chắc hơn */ const run = async (n, can, ex, slots, xo) => { const a = [], b2 = []; for (let k = 1; k <= SEEDS; k++) { const v = sim(ex, 0, 0, slots || 10, Object.assign({ can: can, ord: rnd(k) }, xo)).split(' | '); a.push(parseFloat(v[0])); b2.push(parseFloat(v[1])); await tick(); } const f = (l) => f1(mean(l)) + ' (' + f1(Math.min.apply(null, l)) + '…' + f1(Math.max.apply(null, l)) + ')'; log(n + ' | ' + f(a) + ' | ' + f(b2)); };
          // money=3: độ bền của "vượt đỉnh 20 phiên hôm nay, điểm từ 80" khi đổi ngưỡng điểm, khối lượng, mức tăng, số mã nắm; gộp với Kiểm lại.
          // money=4: cùng nhóm điểm mua, các cách bán khác nhau, mỗi dòng 8 lần bốc ngẫu nhiên.
          if (q.get('money') === '4') {
            const K = [['Kiểm lại', (r) => r.kind === 'retest'], ['vượt đỉnh từ 80', (r) => r.f.brk20 > 0 && r.score >= 80], ['gộp', (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)]], Z = [['điểm dưới 70 hoặc lỗ 7%', EX], ['giữ 3', (c) => c.h >= 3], ['giữ 5', (c) => c.h >= 4], ['giữ 10', (c) => c.h >= 9], ['giữ 20', (c) => c.h >= 19], ['giữ 40', (c) => c.h >= 39]];
            for (const z of Z) for (const k of K) await run(k[0] + ', ' + z[0], k[1], z[1]); return;
          }
          // money=6: tín hiệu mua của từng chiến lược trong thư viện, chỉ ở mã từ 80 điểm, bán theo luật điểm. 4 lần bốc ngẫu nhiên.
          if (q.get('money') === '6') {
            const bt = VST.backtest, HIT = {}; let c6 = 0;
            for (const s of P.syms) { const x = P.S[s]; for (const id of Object.keys(bt.STRATEGIES)) { const st6 = bt.STRATEGIES[id]; if (st6.derivativeOnly) continue; let sg; try { sg = st6.signals(x.bars, bt.defaultParams(id), { index: P.index }); } catch (e) { continue; } const H6 = HIT[id] || (HIT[id] = new Set()); for (let i = 26; i < x.bars.length; i++) if (sg.entry[i] && x.bars[i].time >= opts.from) H6.add(s + x.bars[i].time); } if (++c6 % 20 === 0) await tick(); }
            const out = []; for (const id of Object.keys(HIT)) { const a = [], b2 = []; let n = 0; for (let k = 1; k <= 4; k++) { const v = sim(EX, 0, 0, 10, { can: (r) => r.score >= 80 && HIT[id].has(r.symbol + r.time), ord: rnd(k) }).split(' | '); a.push(parseFloat(v[0])); b2.push(parseFloat(v[1])); n = parseInt(v[2], 10); } out.push([mean(b2), bt.STRATEGIES[id].name + ' (' + id + ') | ' + f1(mean(a)) + ' | ' + f1(mean(b2)) + ' (' + f1(Math.min.apply(null, b2)) + '…' + f1(Math.max.apply(null, b2)) + ') | ' + n + ' lệnh']); await tick(); }
            out.sort((x, y) => y[0] - x[0]).forEach((x) => log(x[1])); return;
          }
          // money=8: đồng thuận: bao nhiêu trong 10 chiến lược của nút #sg-scored cùng báo mua một mã trong 3 phiên gần nhất, chỉ ở mã từ 80 điểm.
          if (q.get('money') === '8') {
            const bt = VST.backtest, ids = ['vcp', 'maCross', 'cmf', 'aroon', 'pocketPivot', 'calmHigh', 'keltner', 'supertrend', 'breakout', 'highTight'], CN = {}; let c8 = 0;
            for (const s of P.syms) { const x = P.S[s], m = CN[s] = new Uint8Array(x.bars.length); ids.forEach((id) => { let sg; try { sg = bt.STRATEGIES[id].signals(x.bars, bt.defaultParams(id), { index: P.index }); } catch (e) { return; } for (let i = 26; i < x.bars.length; i++) if (sg.entry[i] || sg.entry[i - 1] || sg.entry[i - 2]) m[i]++; }); if (++c8 % 20 === 0) await tick(); }
            for (const n of [0, 1, 2, 3, 4, 5]) await run('từ 80 điểm, đúng ' + n + ' chiến lược', (r) => r.score >= 80 && CN[r.symbol][r.i] === n, EX);
            for (const n of [1, 2, 3, 4]) await run('từ 80 điểm, từ ' + n + ' chiến lược', (r) => r.score >= 80 && CN[r.symbol][r.i] >= n, EX);
            for (const n of [1, 2, 3]) await run('điểm mua Hôm nay, từ ' + n + ' chiến lược', (r) => (r.kind === 'retest' || r.kind === 'brk') && CN[r.symbol][r.i] >= n, EX);
            await run('điểm mua Hôm nay, không chiến lược nào', (r) => (r.kind === 'retest' || r.kind === 'brk') && !CN[r.symbol][r.i], EX);
            return;
          }
          // money=7: không nhìn trước: mỗi năm chọn cặp ngưỡng (điểm bán, mức lỗ) lãi nhất tính tới hết năm trước, rồi lấy kết quả năm đó. Mỗi cặp chạy 3 lần bốc.
          if (q.get('money') === '7') {
            const can = (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80), C = [];
            for (const x of [30, 40, 50, 60, 70, 80]) for (const y of [0, 5, 7, 10, 15]) { const Y = {}; for (let k = 1; k <= 3; k++) { sim((c) => (c.sc != null && c.sc < x) || (y && c.p < c.e * (1 - y / 100)), 0, 0, 10, { can: can, ord: rnd(k) }).split(' | ').pop().split(' ').forEach((v) => { const w = v.split(':'); Y[w[0]] = (Y[w[0]] || 0) + w[1] / 300; }); await tick(); } C.push({ n: 'dưới ' + x + ', lỗ ' + y, Y: Y }); }
            const ys = Object.keys(C[0].Y).sort(), cum = (c, l) => l.reduce((t, y) => t * (1 + c.Y[y]), 1); let w = 1, w22 = 1, fix = 1, fix22 = 1; const F = C.find((c) => c.n === 'dưới 70, lỗ 7');
            ys.forEach((y, i) => { if (i < 3) return; const past = ys.slice(0, i), best = C.slice().sort((a, b) => cum(b, past) - cum(a, past))[0]; w *= 1 + best.Y[y]; fix *= 1 + F.Y[y]; if (+y >= 22) { w22 *= 1 + best.Y[y]; fix22 *= 1 + F.Y[y]; } const rk = C.map((c) => c.Y[y]).sort((a, b) => b - a); log('20' + y + ': chọn ' + best.n + ' → ' + pc(best.Y[y]) + ' | dưới 70, lỗ 7: ' + pc(F.Y[y]) + ' | giữa bảng ' + pc(rk[15]) + ', tốt nhất ' + pc(rk[0]) + ', kém nhất ' + pc(rk[29])); });
            const n7 = ys.length - 3, n22 = ys.filter((y) => +y >= 22).length; log('mỗi năm: chọn theo quá khứ ' + pc(Math.pow(w, 1 / n7) - 1) + ', từ 2022 ' + pc(Math.pow(w22, 1 / n22) - 1) + ' | luật cố định ' + pc(Math.pow(fix, 1 / n7) - 1) + ', từ 2022 ' + pc(Math.pow(fix22, 1 / n22) - 1)); return;
          }
          // money=9: mua, bán ngay ở giá đóng cửa phiên báo (đặt lệnh trước ATC) so với chờ giá mở cửa phiên sau. late=2: hàng về chiều T+2 nên sớm nhất bán ở phiên mở cửa T+3.
          if (q.get('money') === '9') {
            const bk = (r) => r.f.brk20 > 0 && r.score >= 80;
            for (const k of [['Kiểm lại', (r) => r.kind === 'retest'], ['vượt đỉnh từ 80', bk], ['gộp', (r) => r.kind === 'retest' || bk(r)]]) for (const g of [['mua mở cửa, bán mở cửa', {}], ['như trên, bán sớm nhất T+3', { late: 2 }], ['mua đóng cửa, bán mở cửa', { bc: 1, late: 2 }], ['mua mở cửa, bán đóng cửa', { sc: 1, late: 2 }], ['mua đóng cửa, bán đóng cửa', { bc: 1, sc: 1, late: 2 }]]) await run(k[0] + ', ' + g[0], k[1], EX, 10, g[1]);
            return;
          }
          // money=10: trong các điểm mua của Hôm nay nên lấy mã nào trước: từng lệnh bán theo luật điểm (sớm nhất T+3), chia ba theo mỗi đặc điểm trong từng quý, lãi sau phí mỗi lệnh.
          if (q.get('money') === '10' || q.get('money') === '11') {
            const bt = VST.backtest, CN = {}, T10 = []; let c10 = 0;
            const good = ['vcp', 'maCross', 'cmf', 'aroon', 'pocketPivot', 'calmHigh', 'keltner', 'supertrend', 'breakout', 'highTight'];
            for (const s of P.syms) { const x = P.S[s], m = CN[s] = new Uint8Array(x.bars.length); good.forEach((id) => { let sg; try { sg = bt.STRATEGIES[id].signals(x.bars, bt.defaultParams(id), { index: P.index }); } catch (e) { return; } for (let i = 26; i < x.bars.length; i++) if (sg.entry[i] || sg.entry[i - 1] || sg.entry[i - 2]) m[i]++; }); if (++c10 % 20 === 0) await tick(); }
            const busy10 = {}, strk = {}; // busy10: mã đang trong một lệnh thì không tính lệnh mới; strk: số phiên liền nhau có điểm từ 80
            pn.days.forEach((d) => { const m = pn.at.get(d), hot = {}; m.forEach((r) => { strk[r.symbol] = r.score >= 80 ? (strk[r.symbol] || 0) + 1 : 0; r.f.streak = strk[r.symbol]; if (r.sector) { const h = hot[r.sector] || (hot[r.sector] = [0, 0]); h[0]++; if (r.score >= 80) h[1]++; } });
              m.forEach((r) => { if (r.time < opts.from || !(r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80))) return; const b = bars[r.symbol], i = r.i; if (i <= (busy10[r.symbol] || 0) || i + 3 >= b.length || !(b[i + 1].open > 0) || b[i + 1].open >= b[i].close * (1 + A.band(P.S[r.symbol].ex, b[i + 1].time)) * 0.995) return; const e = b[i + 1].open; let j = i + 3, z = null;
                for (; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(r.symbol); if ((w && w.score < 70) || b[j].close < e * 0.93) { z = b[j + 1].open; break; } } if (z == null) return; busy10[r.symbol] = j;
                const g = Object.assign({}, r.f, { prio: r.prio, score: r.score, prev: r.prev == null ? NaN : r.prev, agree: CN[r.symbol][i], hot: r.sector && hot[r.sector][0] >= 3 ? hot[r.sector][1] / hot[r.sector][0] : NaN, gapSkip: b[i + 1].open / b[i].close - 1, price: b[i].close, val: r.f.avgValue }); Object.keys(r.parts || {}).forEach((k) => { g['nhóm ' + k] = r.parts[k]; });
                T10.push({ t: r.time, y: z / e * 0.999 * 0.9975 / 1.0025 - 1, h: j - i, g: g, k: r.kind }); }); });
            await tick(); const Q10 = (t) => { const x = new Date(t * 1000); return x.getUTCFullYear() * 4 + Math.floor(x.getUTCMonth() / 3); }, by = {}; T10.forEach((x) => { const k = Q10(x.t); (by[k] = by[k] || []).push(x); });
            const av = (l, z) => { const m = l.filter((x) => (x.t >= opts.cut) === z).map((x) => x.y); return m.length ? mean(m) : 0; };
            log('tất cả ' + T10.length + ' lệnh: lãi TB mỗi lệnh ' + pc(av(T10, false)) + ' | từ 2022 ' + pc(av(T10, true)) + ', thắng ' + pc(T10.filter((x) => x.y > 0).length / T10.length)); log('đặc điểm: nhóm thấp, giữa, cao trước 2022 | từ 2022 | số năm nhóm cao hơn nhóm thấp');
            // money=11: điểm ưu tiên gộp các đặc điểm. Trọng số mỗi năm chỉ học từ các năm trước (tương quan hạng với lãi mỗi lệnh), và vài bộ cố định để đối chiếu.
            if (q.get('money') === '11') {
              const FS = ['prio', 'vstd', 'lo60', 'since20', 'sb', 'hot', 'score', 'prev', 'r10', 'ovn20', 'nhóm near', 'atr', 'nhóm calm', 'r3', 'brk20', 'nhóm cool', 'max20', 'r5', 'agree', 'vr1', 'vr5', 'hi250', 'hi60', 'sec5', 'illiq', 'price', 'nhóm trend', 'body', 'r1', 'wickdn'], ky = Object.keys(by).map(Number).sort((a, b) => a - b);
              ky.forEach((k) => { const l = by[k], ym = mean(l.map((x) => x.y)); FS.forEach((f) => { const rk = E.rankOf(l.map((x) => x.g[f])); l.forEach((x, i) => { (x.r = x.r || {})[f] = l.length < 9 ? 0 : rk[i]; }); }); l.forEach((x) => { x.d = Math.max(-0.3, Math.min(0.5, x.y)) - ym; }); });
              const learn = (k0, fs) => { const w = {}, L = T10.filter((x) => Q10(x.t) < k0 - 1); fs.forEach((f) => { w[f] = L.reduce((a, x) => a + x.r[f] * x.d, 0) / Math.max(1, L.length); }); const m = Math.max.apply(null, fs.map((f) => Math.abs(w[f]))) || 1; fs.forEach((f) => { w[f] /= m; }); return w; };
              const test = (n, wOf, from) => { const B = [[], [], []], Y = {}; ky.forEach((k) => { if (k < from) return; const l = by[k]; if (l.length < 9) return; const w = wOf(k), rk = E.rankOf(l.map((x) => Object.keys(w).reduce((a, f) => a + w[f] * x.r[f], 0))); l.forEach((x, i) => { const n2 = rk[i] < -1 / 6 ? 0 : rk[i] > 1 / 6 ? 2 : 1; B[n2].push(x); const y = Math.floor(k / 4); (Y[y] = Y[y] || [[], [], []])[n2].push(x.y); }); });
                const ys = Object.keys(Y); log(n + ' | trước 2022 ' + B.map((l) => pc(av(l, false))).join(' ') + ' | từ 2022 ' + B.map((l) => pc(av(l, true))).join(' ') + ' | hơn ' + ys.filter((y) => mean(Y[y][2]) > mean(Y[y][0])).length + '/' + ys.length + ' | ' + ys.map((y) => y.slice(2) + ':' + pc(mean(Y[y][2]) - mean(Y[y][0]))).join(' ')); };
              if (q.get('fix')) { const TT = [[-1, 35], [35, 45], [45, 55], [55, 65], [65, 101]]; log('ưu tiên (E.prio): số lệnh, lãi TB trước 2022 | từ 2022, thắng'); TT.forEach((t) => { const l = T10.filter((x) => x.g.prio >= t[0] && x.g.prio < t[1]), l2 = l.filter((x) => x.t >= opts.cut); log(t[0] + '–' + t[1] + ' | ' + (l.length - l2.length) + ' ' + pc(av(l, false)) + ' | ' + l2.length + ' ' + pc(av(l, true)) + ' | ' + pc(l.filter((x) => x.y > 0).length / (l.length || 1)) + ' ' + pc(l2.filter((x) => x.y > 0).length / (l2.length || 1))); }); test('E.prio', () => ({ prio: 1 }), 2014 * 4); return; }
              const F0 = 2017 * 4; log('điểm ưu tiên: lãi TB mỗi lệnh nhóm thấp, giữa, cao | số năm cao hơn thấp | chênh từng năm');
              const FL = FS.slice(1); test('học từ quá khứ, mọi đặc điểm', (k) => learn(k, FL), F0); const c22 = learn(2022 * 4, FL); test('học tới hết 2021, dùng từ 2022', () => c22, 2022 * 4); log('trọng số tới 2021: ' + FL.map((f) => f + ' ' + f1(c22[f], 2)).join(', ')); const cA = learn(9e9, FL); log('trọng số mọi năm: ' + FL.map((f) => f + ' ' + f1(cA[f], 2)).join(', '));
              [['KL nở', { vstd: 1 }], ['chưa chạy xa', { lo60: -1 }], ['ngành nóng', { hot: 1 }], ['ngành nóng + chưa chạy xa', { hot: 1, lo60: -1 }], ['ngành nóng + chưa chạy xa + KL nở', { hot: 1, lo60: -1, vstd: 1 }], ['ngành nóng + chưa chạy xa + điểm hôm trước', { hot: 1, lo60: -1, prev: 1 }], ['ngành nóng + chưa chạy xa + KL nở + điểm hôm trước', { hot: 1, lo60: -1, vstd: 1, prev: 1 }], ['thêm mới vượt đỉnh', { hot: 1, lo60: -1, vstd: 1, prev: 1, since20: -1 }]].forEach((v) => test(v[0], () => v[1], 2014 * 4)); return;
            }
            const out10 = []; Object.keys(T10[0].g).forEach((f) => { const B = [[], [], []]; Object.keys(by).forEach((k) => { const l = by[k].filter((x) => isFinite(x.g[f])); if (l.length < 9) return; const rk = E.rankOf(l.map((x) => x.g[f])); l.forEach((x, i) => B[rk[i] < -1 / 6 ? 0 : rk[i] > 1 / 6 ? 2 : 1].push(x)); });
              const a = B.map((l) => av(l, false)), b = B.map((l) => av(l, true)), Y = {}; [0, 2].forEach((n) => B[n].forEach((x) => { const y = yr0(Math.floor(x.t / 86400)); (Y[y] = Y[y] || [[], [], []])[n].push(x.y); })); const ks = Object.keys(Y).filter((y) => Y[y][0].length && Y[y][2].length), up = ks.filter((y) => mean(Y[y][2]) > mean(Y[y][0])).length;
              out10.push([Math.abs(up - ks.length / 2), f + ' | ' + a.map((v) => pc(v)).join(' ') + ' | ' + b.map((v) => pc(v)).join(' ') + ' | ' + up + '/' + ks.length + ' | ' + B.map((l) => l.length).join(' ')]); });
            out10.sort((x, y) => y[0] - x[0]).forEach((x) => log(x[1])); return;
          }
          // money=12: danh mục chỉ lấy điểm mua có ưu tiên (E.prio) từ một mức, hoặc xếp theo ưu tiên.
          if (q.get('money') === '12') {
            const buy = (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80);
            for (const t of [0, 40, 45, 50, 55, 60]) await run('điểm mua, ưu tiên từ ' + t, (r) => buy(r) && r.prio >= t, EX, 10, { late: 2 });
            await run('điểm mua, ưu tiên dưới 50', (r) => buy(r) && r.prio < 50, EX, 10, { late: 2 });
            for (const t of [50, 55]) for (const n of [5, 7, 15]) await run('ưu tiên từ ' + t + ', nắm ' + n, (r) => buy(r) && r.prio >= t, EX, n, { late: 2 });
            for (const n of [5, 10]) log('xếp theo ưu tiên, nắm ' + n + ' | ' + sim(EX, 0, 0, n, { can: buy, ord: (r) => r.prio, late: 2 }));
            for (const n of [5, 10]) log('xếp theo điểm, nắm ' + n + ' | ' + sim(EX, 0, 0, n, { can: buy, late: 2 }));
            for (const t of [50, 60]) await run('từ 80 điểm bất kỳ, ưu tiên từ ' + t, (r) => r.score >= 80 && r.prio >= t, EX, 10, { late: 2 });
            return;
          }
          // money=16: nhiều mã cùng báo mà chỉ còn ít chỗ thì lấy mã nào trước (ô "Ưu tiên khi nhiều mã" của Quant). Thứ hạng của đặc điểm trong các mã từ 80 điểm cùng phiên, cộng nhiễu ngẫu nhiên tới nửa thang để có 8 lần bốc.
          if (q.get('money') === '16') {
            const bt = VST.backtest, HS = new Set(), RK = {}, FE = { 'tăng 20 phiên': (r) => { const b = bars[r.symbol]; return b[r.i].close / b[r.i - 20].close; }, 'thanh khoản': (r) => r.f.avgValue, 'xa đáy 60 phiên': (r) => r.f.lo60, 'điểm': (r) => r.score, 'ưu tiên': (r) => r.prio, 'dao động (ATR)': (r) => r.f.atr }; let c16 = 0;
            for (const s of P.syms) { ['vcp', 'maCross', 'cmf', 'aroon', 'pocketPivot', 'calmHigh', 'keltner', 'supertrend', 'breakout', 'highTight'].forEach((id) => { let sg; try { sg = bt.STRATEGIES[id].signals(bars[s], bt.defaultParams(id), { index: P.index }); } catch (e) { return; } for (let i = 26; i < bars[s].length; i++) if (sg.entry[i]) HS.add(s + bars[s][i].time); }); if (++c16 % 20 === 0) await tick(); }
            pn.days.forEach((d) => { const l = Array.from(pn.at.get(d).values()).filter((r) => r.score >= 80); Object.keys(FE).forEach((k) => { const v = VST.edge.rankOf(l.map(FE[k])); l.forEach((r, i) => { (RK[k] = RK[k] || {})[r.symbol + r.time] = v[i]; }); }); });
            const sets = [['điểm mua Hôm nay', (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)], ['10 chiến lược, mã từ 80', (r) => r.score >= 80 && HS.has(r.symbol + r.time)]];
            // cut=1: chia hẳn hai nhóm thay vì xếp thứ tự, và đếm số năm nhóm trên hơn nhóm dưới.
            if (q.get('cut')) {
              const at16 = (r) => (RK['dao động (ATR)'][r.symbol + r.time] || 0) <= 0, C16 = [['ưu tiên từ 50', (r) => r.prio >= 50, 'ưu tiên dưới 50'], ['nửa ít dao động', at16, 'nửa dao động mạnh'], ['ưu tiên từ 50 và ít dao động', (r) => r.prio >= 50 && at16(r), 'còn lại']];
              for (const z of sets) for (const c of C16) {
                const res = [0, 1].map((no) => { const a = [], b2 = [], Y = {}; for (let k = 1; k <= 8; k++) { const w = sim(EX, 0, 0, 10, { can: (r) => z[1](r) && !!c[1](r) === !no, late: 2, ord: rnd(k) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); w[3].split(' ').forEach((x) => { const m = x.split(':'); (Y[m[0]] = Y[m[0]] || []).push(Number(m[1])); }); } return { a: a, b: b2, Y: Y }; });
                const f = (l) => f1(mean(l)) + ' (' + f1(Math.min.apply(null, l)) + '…' + f1(Math.max.apply(null, l)) + ')', ys = Object.keys(res[0].Y).filter((y) => res[1].Y[y]), won = ys.filter((y) => mean(res[0].Y[y]) > mean(res[1].Y[y]));
                log(z[0] + ', ' + c[0] + ' | ' + f(res[0].a) + ' | ' + f(res[0].b) + ' || ' + c[2] + ' | ' + f(res[1].a) + ' | ' + f(res[1].b) + ' || hơn ' + won.length + '/' + ys.length + ' năm: ' + won.join(' ')); await tick();
              }
              return;
            }
            for (const z of sets) for (const v of [['ngẫu nhiên', null, 0]].concat(...Object.keys(FE).map((k) => [[k + ' cao trước', k, 1], [k + ' thấp trước', k, -1]]))) {
              const a = [], b2 = []; for (let k = 1; k <= 8; k++) { const u = rnd(k), w = sim(EX, 0, 0, 10, { can: z[1], late: 2, ord: (r, d) => u(r, d) * (v[1] ? 0.5 : 1) + (v[1] ? v[2] * (RK[v[1]][r.symbol + r.time] || 0) : 0) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); await tick(); }
              const f = (l) => f1(mean(l)) + ' (' + f1(Math.min.apply(null, l)) + '…' + f1(Math.max.apply(null, l)) + ')'; log(z[0] + ', ' + v[0] + ' | ' + f(a) + ' | ' + f(b2));
            }
            return;
          }
          // money=17: mã từ 80 điểm chưa có điểm mua thì bao lâu nữa thành điểm mua (Kiểm lại hoặc Vượt đỉnh), theo khoảng cách tới đỉnh 20 phiên; và lãi nếu mua chờ sẵn, bán theo luật điểm.
          if (q.get('money') === '17') {
            const isB = (r) => r.kind === 'retest' || r.kind === 'brk', KB = {}; pn.days.forEach((d) => pn.at.get(d).forEach((r) => { if (isB(r)) (KB[r.symbol] = KB[r.symbol] || new Set()).add(r.i); }));
            const bk = [['cách đỉnh dưới 1%', -0.01, 0.0001], ['1–2%', -0.02, -0.01], ['2–3%', -0.03, -0.02], ['3–5%', -0.05, -0.03], ['5–8%', -0.08, -0.05], ['trên 8%', -9, -0.08]], sc17 = [['từ 80 điểm', 80, 101], ['70–79 điểm', 70, 80], ['từ 80, ưu tiên từ 50', 80, 101, 1], ['từ 80, ưu tiên dưới 50', 80, 101, -1]];
            log('nhóm | số lượt | thành điểm mua trong 1, 3, 5, 10 phiên (2014–2021) | (từ 2022)');
            for (const s of sc17) for (const b of bk) {
              const c = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]; pn.days.forEach((d) => pn.at.get(d).forEach((r) => { if (r.time < opts.from || isB(r) || r.score < s[1] || r.score >= s[2] || r.f.brk20 < b[1] || r.f.brk20 >= b[2] || (s[3] && (s[3] > 0) !== (r.prio >= 50))) return; if (r.i + 10 >= bars[r.symbol].length) return; const k = c[r.time >= opts.cut ? 1 : 0], z = KB[r.symbol]; k[0]++; let f = 99; if (z) for (let j = 1; j <= 10; j++) if (z.has(r.i + j)) { f = j; break; } [1, 3, 5, 10].forEach((n, i) => { if (f <= n) k[i + 1]++; }); }));
              log(s[0] + ', ' + b[0] + ' | ' + (c[0][0] + c[1][0]) + ' | ' + c.map((k) => k.slice(1).map((v) => (k[0] ? Math.round(v / k[0] * 100) : 0) + '%').join(' ')).join(' | ')); await tick();
            }
            for (const v of [['chờ vượt đỉnh, cách dưới 3%', (r) => r.kind === 'near'], ['chờ vượt đỉnh, ưu tiên từ 50', (r) => r.kind === 'near' && r.prio >= 50], ['chờ vượt đỉnh, ưu tiên dưới 50', (r) => r.kind === 'near' && r.prio < 50], ['từ 80 điểm, cách đỉnh trên 5%', (r) => r.score >= 80 && r.f.brk20 < -0.05], ['từ 80 điểm, cách đỉnh trên 5%, ưu tiên từ 50', (r) => r.score >= 80 && r.f.brk20 < -0.05 && r.prio >= 50]]) await run(v[0], v[1], EX, 10, { late: 2 });
            return;
          }
          // money=20: danh mục đầy thì có nên bán mã yếu để đổi sang điểm mua mới không.
          if (q.get('money') === '20') {
            const buy = (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50, W = [['không đổi mã', null], ['đổi mã dưới 75 điểm hoặc lỗ trên 5%', (c) => c.sc < 75 || c.g < -0.05], ['đổi mã dưới 80 điểm', (c) => c.sc < 80], ['đổi mã dưới 90 điểm', (c) => c.sc < 90], ['đổi mã lỗ trên 3%', (c) => c.g < -0.03], ['đổi mã nắm trên 20 phiên, lãi dưới 3%', (c) => c.h > 20 && c.g < 0.03], ['đổi mã lãi trên 10%', (c) => c.g > 0.1], ['đổi mã bất kỳ, điểm thấp trước', () => true]];
            for (const n of [10, 5]) for (const w of W) await run('nắm ' + n + ', ' + w[0], buy, EX, n, w[1] ? { late: 2, swap: w[1] } : { late: 2 });
            return;
          }
          // money=26: điểm mua (không thuộc nhóm để sau) chia theo sàn, tuổi niêm yết, thị giá, cỡ thanh khoản, ngành, thứ trong tuần, VN-Index phiên báo: cả danh mục, chỉ nhận một nhóm.
          if (q.get('money') === '27') { // Giá VNDirect đã điều chỉnh chưa: đếm phiên giảm quá mọi biên độ sàn (trên 15,5%) mà không nghỉ giao dịch trước đó, mã đủ 20 phiên và GTGD phiên đó từ 1 tỷ
            const Y27 = {}, L27 = []; let all27 = 0, sy27 = 0;
            for (const s of P.syms) { const b = bars[s]; let hit = 0; for (let i = 20; i < b.length; i++) { if (b[i].close * b[i].volume < 1e6 || A.day(b[i].time) - A.day(b[i - 1].time) > 10) continue; all27++; const m = b[i].close / b[i - 1].close - 1; if (m > -0.155) continue; hit = 1; const y = yr0(A.day(b[i].time)); Y27[y] = (Y27[y] || 0) + 1; L27.push(s + ' ' + new Date(b[i].time * 1000).toISOString().slice(0, 10) + ' ' + pc(m)); } sy27 += hit; }
            log('phiên giảm quá 15,5%: ' + L27.length + ' trên ' + all27 + ' phiên, ' + sy27 + ' mã | theo năm ' + JSON.stringify(Y27)); log('từ 2022: ' + L27.filter((x) => x.split(' ')[1] >= '2022').join('; '));
            return;
          }
          if (q.get('money') === '26') {
            const good = (r) => q.get('nb') ? r.score >= 80 && r.kind !== 'retest' && !(r.f.brk20 > 0) : /* nb=1: mã từ 80 điểm lúc KHÔNG báo điểm mua, để thử lại phát hiện trên lệnh khác */ (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && (q.get('weak') ? r.prio < 50 : r.prio >= 50), ix = {}; idx.forEach((b, i) => { if (i) ix[A.day(b.time)] = b.close / idx[i - 1].close - 1; });
            const px = (r) => bars[r.symbol][r.i].close, ex = (r) => P.S[r.symbol].ex, sec = (r) => P.S[r.symbol].sector || '', wd = (r) => new Date(r.time * 1000).getUTCDay(), v = (r) => r.f.avgValue / 1e9, xi = (r) => ix[A.day(r.time)];
            const cnt = {}; pn.days.forEach((d) => pn.at.get(d).forEach((r) => { if (r.time >= opts.from && good(r)) cnt[sec(r)] = (cnt[sec(r)] || 0) + 1; }));
            const G26 = [['mọi điểm mua', () => true], ['HOSE', (r) => ex(r) === 'hose'], ['HNX', (r) => ex(r) === 'hnx'], ['UPCoM', (r) => ex(r) === 'upcom'], ['niêm yết dưới 250 phiên', (r) => r.i < 250 && bars[r.symbol][0].time > Date.UTC(2013, 6, 1) / 1000], ['niêm yết 250–750 phiên', (r) => r.i >= 250 && r.i < 750 && bars[r.symbol][0].time > Date.UTC(2013, 6, 1) / 1000], ['niêm yết trên 750 phiên', (r) => r.i >= 750],
              ['thị giá dưới 10', (r) => px(r) < 10], ['thị giá 10–30', (r) => px(r) >= 10 && px(r) < 30], ['thị giá từ 30', (r) => px(r) >= 30], ['GTGD 5–15 tỷ', (r) => v(r) < 15], ['GTGD 15–60 tỷ', (r) => v(r) >= 15 && v(r) < 60], ['GTGD từ 60 tỷ', (r) => v(r) >= 60],
              ['thứ Hai, Ba', (r) => wd(r) <= 2], ['thứ Tư, Năm, Sáu', (r) => wd(r) >= 3], ['VN-Index phiên đó giảm trên 0,5%', (r) => xi(r) < -0.005], ['VN-Index phiên đó tăng trên 0,5%', (r) => xi(r) > 0.005]];
            Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x]).slice(0, 6).forEach((k) => G26.push(['ngành ' + k + ' (' + cnt[k] + ')', (r) => sec(r) === k])); G26.push(['không phải ngân hàng', (r) => !/ngân hàng/i.test(sec(r))]);
            if (q.get('ev')) { // ev=1 (kèm lots=1): sự kiện doanh nghiệp quanh điểm mua (VNDirect finfo /v4/events), chỉ dùng sự kiện đã công bố trước ngày có điểm mua
              const EV = {}, TY = {}, YR = {}, W = []; for (let y = 2018; y <= 2026; y++) for (let k = 0; k < 4; k++) W.push([y + '-' + ['01-01', '04-01', '07-01', '10-01'][k], y + '-' + ['03-31', '06-30', '09-30', '12-31'][k]]); let wi = 0, bad = 0;
              const dn = (t) => Math.floor(Date.parse(String(t).slice(0, 10) + 'T00:00:00Z') / 86400000);
              const one = async () => { while (wi < W.length) { const w = W[wi++]; try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/events?q=locale:VN~effectiveDate:gte:' + w[0] + '~effectiveDate:lte:' + w[1] + '&size=9000')).json(); (j.data || []).forEach((e) => { const k = e.group + '/' + e.type; TY[k] = (TY[k] || 0) + 1; const y = w[0].slice(0, 4); YR[y] = (YR[y] || 0) + 1; (EV[e.code] = EV[e.code] || []).push({ t: e.type, d: dn(e.effectiveDate), p: dn(e.disclosureDate || e.effectiveDate), n: +e.numberOfShares || 0, r: +e.ratio || 0, div: +e.dividend || 0 }); }); if (j.totalElements > (j.data || []).length) log('thiếu ' + w[0] + ' ' + j.data.length + '/' + j.totalElements); } catch (e) { bad++; } } };
              await Promise.all([one(), one(), one(), one()]); log('sự kiện theo năm ' + JSON.stringify(YR) + ', lỗi ' + bad); log('loại ' + JSON.stringify(TY));
              const near = (r, ty, a, z, f) => { const d = A.day(r.time); return (EV[r.symbol] || []).some((e) => ty.indexOf(e.t) >= 0 && e.p <= d && e.d - d >= a && e.d - d <= z && (!f || f(e, r))); }, has = (r) => r.time >= Date.UTC(2018, 0, 1) / 1000;
              const big = (e, r) => e.n * px(r) * 1000 >= 5 * r.f.avgValue, CASH = ['DIVIDEND'], STK = ['STOCKDIV', 'KINDDIV'], AL = Object.keys(TY).filter((k) => /^stockAlert/.test(k)).map((k) => k.split('/')[1]), warn = AL.filter((k) => !/listed|lastTrade|suspend|first/i.test(k));
              G26.length = 0; G26.push(['từ 2018, mọi điểm mua', has], ['cổ tức tiền trong 14 ngày tới', (r) => has(r) && near(r, CASH, 1, 14)], ['cổ tức tiền từ 3% giá', (r) => has(r) && near(r, CASH, 1, 14, (e, x) => e.div / 1000 >= 0.03 * px(x))], ['cổ tức tiền 14 ngày vừa qua', (r) => has(r) && near(r, CASH, -14, 0)], ['chia cổ phiếu trong 14 ngày tới', (r) => has(r) && near(r, STK, 1, 14)], ['chia cổ phiếu 30 ngày vừa qua', (r) => has(r) && near(r, STK, -30, 0)], ['quyền mua thêm trong 21 ngày tới', (r) => has(r) && near(r, ['ISSUE'], 1, 21)], ['quyền mua thêm 45 ngày vừa qua', (r) => has(r) && near(r, ['ISSUE'], -45, 0)],
                ['cổ phiếu mới về trong 21 ngày tới', (r) => has(r) && near(r, ['LISTED'], 1, 21)], ['như trên, từ 5 phiên giao dịch', (r) => has(r) && near(r, ['LISTED'], 1, 21, big)], ['cổ phiếu mới về 14 ngày vừa qua', (r) => has(r) && near(r, ['LISTED'], -14, 0)], ['như trên, từ 5 phiên giao dịch ', (r) => has(r) && near(r, ['LISTED'], -14, 0, big)], ['đại hội trong 14 ngày tới', (r) => has(r) && near(r, ['MEETING'], 0, 14)], ['bị nhắc nhở, cảnh báo 180 ngày qua', (r) => has(r) && near(r, warn, -180, 0)], ['không có sự kiện nào kể trên', (r) => has(r) && !near(r, CASH.concat(STK, ['ISSUE', 'LISTED', 'MEETING']), -14, 21)]);
              const W5 = ['noticed', 'alert', 'control', 'halt', 'nomargin'], h22 = (r) => r.time >= Date.UTC(2022, 0, 1) / 1000; W5.forEach((k) => [90, 180, 365].forEach((n) => G26.push([k + ' ' + n + ' ngày qua', (r) => h22(r) && near(r, [k], -n, 0)])));
              [90, 180, 365].forEach((n) => { G26.push(['cả 5 loại ' + n + ' ngày qua', (r) => h22(r) && near(r, W5, -n, 0)]); G26.push(['không bị loại nào ' + n + ' ngày qua', (r) => h22(r) && !near(r, W5, -n, 0)]); });
              if (q.get('warn')) { const run0 = []; for (const n of [90, 180, 365]) run0.push(['bỏ mã bị nhắc nhở, cảnh báo ' + n + ' ngày qua', (r) => !near(r, W5, -n, 0)], ['chỉ mã đó ' + n, (r) => near(r, W5, -n, 0)]); await run('mọi điểm mua', good, EX, 10, { late: 2 }); for (const g of run0) await run(g[0], (r) => good(r) && g[1](r), EX, 10, { late: 2 }); return; }
              Object.keys(cnt).forEach((k) => { delete cnt[k]; });
            }
            let valAt = null, valRaw = null;
            if (q.get('val')) { // val=1 (kèm lots=1 để so ở điểm mua): P/E, P/B cuối mỗi tháng (VNDirect finfo /v4/ratios, 51006 = P/E, 51012 = P/B), mã rẻ có hơn mã đắt không
              const ME = [], V = {}, days = pn.days.map((d) => { let k = null; pn.at.get(d).forEach((r) => { if (k == null) k = r.time; }); return { d: d, t: k }; }).filter((x) => x.t != null); days.forEach((x, i) => { const n = days[i + 1]; if (n && new Date(x.t * 1000).getUTCMonth() !== new Date(n.t * 1000).getUTCMonth() && x.t >= opts.from - 40 * 86400) ME.push(x); }); let wi = 0, bad = 0, nr = 0;
              const one = async () => { while (wi < ME.length) { const x = ME[wi++], iso = new Date(x.t * 1000).toISOString().slice(0, 10); try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/ratios?q=itemCode:51006,51012~reportDate:' + iso + '&size=9000&fields=code,itemCode,value')).json(), m = {}; (j.data || []).forEach((e) => { const o = m[e.code] || (m[e.code] = {}); o[+e.itemCode === 51006 ? 'pe' : 'pb'] = +e.value; nr++; }); V[A.day(x.t)] = m; } catch (e) { bad++; } } };
              await Promise.all([one(), one(), one(), one()]); const cy = {}; Object.keys(V).forEach((k) => { const y = yr0(+k); cy[y] = (cy[y] || 0) + Object.keys(V[k]).length; }); log('P/E, P/B: ' + ME.length + ' tháng, ' + nr + ' bản ghi, lỗi ' + bad + ' | số mã theo năm ' + JSON.stringify(cy));
              for (const lo of [0, 80]) for (const H of [20, 60]) for (const f of ['pe', 'pb']) { const G5 = ['rẻ nhất 20%', '20–40%', '40–60%', '60–80%', 'đắt nhất 20%', 'âm'], R = G5.map(() => ({})); ME.forEach((x) => { const m = V[A.day(x.t)]; if (!m) return; const l = []; pn.at.get(x.d).forEach((r) => { if (r.score < lo) return; const b = bars[r.symbol], v = m[r.symbol] && m[r.symbol][f]; if (v == null || r.i + H + 1 >= b.length || !(b[r.i + 1].open > 0)) return; const y = b[r.i + 1 + H].open / b[r.i + 1].open - 1; if (Math.abs(y) < 2) l.push([v, y]); }); if (l.length < (lo ? 15 : 50)) return; const mm = mean(l.map((z) => z[1])), p = l.filter((z) => z[0] > 0).sort((u, w) => u[0] - w[0]), y = yr0(A.day(x.t)); G5.forEach((g, k) => { const z = k === 5 ? l.filter((u) => u[0] <= 0) : p.slice(Math.floor(p.length * k / 5), Math.floor(p.length * (k + 1) / 5)); if (z.length < 3) return; (R[k][y] = R[k][y] || []).push(mean(z.map((u) => u[1])) - mm); }); });
                log((f === 'pe' ? 'P/E' : 'P/B') + ', điểm từ ' + lo + ', giữ ' + H + ' phiên, hơn mức chung % (2014–2021 | từ 2022 | số năm hơn)'); G5.forEach((g, k) => { const ys = Object.keys(R[k]), a1 = [], a2 = []; ys.forEach((y) => (y < '2022' ? a1 : a2).push(...R[k][y])); if (ys.length) log('   ' + g + ' | ' + pc(mean(a1)) + ' | ' + pc(mean(a2)) + ' | ' + ys.filter((y) => mean(R[k][y]) > 0).length + '/' + ys.length); }); await tick(); }
              const ks = Object.keys(V).map(Number).sort((x, y) => x - y), rk = {}; ks.forEach((k) => { ['pe', 'pb'].forEach((f) => { const l = Object.keys(V[k]).filter((s2) => P.S[s2] && V[k][s2][f] > 0).sort((x, y) => V[k][x][f] - V[k][y][f]); l.forEach((s2, i) => { (rk[k + f] = rk[k + f] || {})[s2] = i / l.length; }); }); });
              const at = (r, f) => { const d = A.day(r.time); let i = ks.length - 1; while (i >= 0 && ks[i] > d) i--; if (i < 0 || d - ks[i] > 45) return null; const m = rk[ks[i] + f]; return m && m[r.symbol] != null ? m[r.symbol] : null; }, GV = (f, a, z) => (r) => { const x = at(r, f); return x != null && x >= a && x < z; };
              { const med = (l) => { l.sort((x, y) => x - y); return l.length ? l[l.length >> 1].toFixed(1) + ' (' + l.length + ')' : '-'; }; log('P/E mức giữa: rổ đo | mọi mã 3 chữ: ' + ks.filter((k, i) => i % 12 === 0 || i >= ks.length - 1).map((k) => { const c = Object.keys(V[k]).filter((s2) => V[k][s2].pe > 0); return new Date(k * 86400000).toISOString().slice(0, 7) + ' ' + med(c.filter((s2) => P.S[s2]).map((s2) => V[k][s2].pe)) + ' | ' + med(c.filter((s2) => /^[A-Z0-9]{3}$/.test(s2)).map((s2) => V[k][s2].pe)); }).join('; ')); }
              valAt = at; valRaw = (r, f) => { const d = A.day(r.time); let i = ks.length - 1; while (i >= 0 && ks[i] > d) i--; if (i < 0 || d - ks[i] > 45) return null; const m = V[ks[i]][r.symbol]; return m && m[f] != null ? m[f] : null; };
              if (q.get('peek')) for (const s2 of q.get('peek').split(',')) { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/ratios?q=itemCode:51006~code:' + s2 + '~reportDate:gte:2024-01-01~reportDate:lte:2025-06-30&sort=reportDate:asc&size=600&fields=reportDate,value')).json(), px2 = {}; bars[s2].forEach((b) => { px2[new Date(b.time * 1000).toISOString().slice(0, 10)] = b.close; }); let le = null; const out = []; (j.data || []).forEach((e) => { const c = px2[e.reportDate]; if (!c || !e.value) return; const eps = c / e.value; if (le && Math.abs(eps / le - 1) > 0.015) out.push(e.reportDate + ' ' + (le * 1000).toFixed(0) + '→' + (eps * 1000).toFixed(0)); le = eps; }); log('EPS ngầm của ' + s2 + ' đổi ngày: ' + out.join('; ')); }
              const sr = {}; ks.forEach((k) => { const g = {}; Object.keys(V[k]).forEach((s2) => { if (P.S[s2] && V[k][s2].pe > 0) (g[P.S[s2].sector] = g[P.S[s2].sector] || []).push(s2); }); const o = {}; Object.keys(g).forEach((c) => { if (g[c].length < 6) return; g[c].sort((x, y) => V[k][x].pe - V[k][y].pe).forEach((s2, i) => { o[s2] = i / g[c].length; }); }); sr[k] = o; });
              const atS = (r) => { const d = A.day(r.time); let i = ks.length - 1; while (i >= 0 && ks[i] > d) i--; if (i < 0 || d - ks[i] > 45) return null; const v = sr[ks[i]][r.symbol]; return v == null ? null : v; }, nbk = (r) => !/ngân hàng/i.test(sec(r));
              G26.length = 0; if (q.get('val') === '2') { G26.push(['có P/E', (r) => valRaw(r, 'pe') != null], ['P/E rẻ nhất một phần ba', GV('pe', 0, 1 / 3)], ['còn lại', (r) => valRaw(r, 'pe') != null && !GV('pe', 0, 1 / 3)(r)], ['P/E rẻ nửa dưới', GV('pe', 0, 0.5)], ['P/E nửa trên hoặc âm', (r) => valRaw(r, 'pe') != null && !GV('pe', 0, 0.5)(r)], ['P/E dưới 8', (r) => { const v2 = valRaw(r, 'pe'); return v2 > 0 && v2 < 8; }], ['P/E 8–12', (r) => { const v2 = valRaw(r, 'pe'); return v2 >= 8 && v2 < 12; }], ['P/E 12–20', (r) => { const v2 = valRaw(r, 'pe'); return v2 >= 12 && v2 < 20; }], ['P/E từ 20 hoặc âm', (r) => { const v2 = valRaw(r, 'pe'); return v2 != null && (v2 >= 20 || v2 <= 0); }],
                ['không ngân hàng, P/E rẻ một phần ba', (r) => nbk(r) && GV('pe', 0, 1 / 3)(r)], ['không ngân hàng, còn lại', (r) => nbk(r) && valRaw(r, 'pe') != null && !GV('pe', 0, 1 / 3)(r)], ['rẻ hơn một nửa mã cùng ngành', (r) => { const v2 = atS(r); return v2 != null && v2 < 0.5; }], ['đắt hơn một nửa mã cùng ngành', (r) => { const v2 = atS(r); return v2 != null && v2 >= 0.5; }]); }
              else ['pe', 'pb'].forEach((f) => { const n = f === 'pe' ? 'P/E' : 'P/B'; G26.push([n + ' rẻ nhất một phần ba', GV(f, 0, 1 / 3)], [n + ' giữa', GV(f, 1 / 3, 2 / 3)], [n + ' đắt nhất một phần ba', GV(f, 2 / 3, 2)]); });
              if (q.get('pf') && !q.get('earn')) { for (const g of G26) await run(g[0], (r) => good(r) && r.time >= Date.UTC(2018, 0, 1) / 1000 && g[1](r), EX, 10, { late: 2 }); return; }
              Object.keys(cnt).forEach((k) => { delete cnt[k]; });
            }
            if (q.get('rec')) { // rec=1 (kèm lots=1): khuyến nghị của công ty chứng khoán (VNDirect finfo /v4/recommendations: BUY/HOLD/SELL, giá mục tiêu, ngày báo cáo), tính từ ngày sau ngày báo cáo
              const RC = {}, TY = {}, YC = {}; let bad = 0, nr = 0; const YS = []; for (let y = 2013; y <= 2026; y++) YS.push(y); let wi = 0;
              const one = async () => { while (wi < YS.length) { const y = YS[wi++]; try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/recommendations?q=reportDate:gte:' + y + '-01-01~reportDate:lte:' + y + '-12-31&size=9900')).json(); (j.data || []).forEach((e) => { nr++; TY[e.type] = (TY[e.type] || 0) + 1; YC[y] = (YC[y] || 0) + 1; (RC[e.code] = RC[e.code] || []).push({ d: Math.floor(Date.parse(e.reportDate + 'T00:00:00Z') / 86400000), t: e.type, up: e.targetPrice > 0 && e.reportPrice > 0 ? e.targetPrice / e.reportPrice - 1 : null, f: e.firm }); }); if (j.totalElements > (j.data || []).length) log('thiếu ' + y + ' ' + (j.data || []).length + '/' + j.totalElements); } catch (e) { bad++; } } };
              await Promise.all([one(), one(), one()]); Object.keys(RC).forEach((s2) => RC[s2].sort((x, y) => x.d - y.d)); log('khuyến nghị: ' + nr + ' báo cáo, ' + Object.keys(RC).length + ' mã, lỗi ' + bad + ' | loại ' + JSON.stringify(TY) + ' | năm ' + JSON.stringify(YC));
              const rc = (r, n) => { const d = A.day(r.time); return (RC[r.symbol] || []).filter((e) => e.d < d && d - e.d <= n); }, buyT = (e) => /BUY|OUTPERFORM|ADD|ACCUM/i.test(e.t), last2 = (r, n) => { const l = rc(r, n); return l.length ? l[l.length - 1] : null; };
              // Sau ngày báo cáo: lãi 10, 20, 60 phiên so với mức chung cùng ngày, theo loại và mức kỳ vọng
              const T8 = [['mua', (e) => buyT(e)], ['nắm giữ', (e) => /HOLD|NEUTRAL|MARKET/i.test(e.t)], ['bán', (e) => /SELL|UNDER|REDUCE/i.test(e.t)], ['mua, kỳ vọng dưới 15%', (e) => buyT(e) && e.up != null && e.up < 0.15], ['mua, kỳ vọng 15–30%', (e) => buyT(e) && e.up >= 0.15 && e.up < 0.3], ['mua, kỳ vọng từ 30%', (e) => buyT(e) && e.up >= 0.3]];
              for (const H of [10, 20, 60]) { const MK2 = {}, R = T8.map(() => [[], []]); pn.days.forEach((d) => { const l = []; let k = null; pn.at.get(d).forEach((r) => { k = k == null ? A.day(r.time) : k; const b = bars[r.symbol]; if (r.i + H + 1 >= b.length || !(b[r.i + 1].open > 0)) return; const y = b[r.i + 1 + H].open / b[r.i + 1].open - 1; if (Math.abs(y) < 2) l.push([r, y]); }); if (l.length < 40) return; const m = mean(l.map((z) => z[1])); l.forEach((z) => { const r = z[0]; (RC[r.symbol] || []).forEach((e) => { if (k - e.d < 1 || k - e.d > 4 || MK2[r.symbol + e.d + e.f]) return; MK2[r.symbol + e.d + e.f] = 1; T8.forEach((t, i) => { if (t[1](e)) R[i][r.time >= opts.cut ? 1 : 0].push(z[1] - m); }); }); }); });
                log('sau báo cáo ' + H + ' phiên, hơn mức chung % (trước 2022 | từ 2022)'); T8.forEach((t, i) => log('   ' + t[0] + ' | ' + R[i].map((l) => (l.length ? l.length + ' ' + pc(mean(l)) : '-')).join(' | '))); await tick(); }
              G26.length = 0; G26.push(['mọi điểm mua', () => true], ['có báo cáo trong 90 ngày', (r) => rc(r, 90).length > 0], ['không có báo cáo trong 90 ngày', (r) => !rc(r, 90).length], ['có khuyến nghị mua trong 30 ngày', (r) => rc(r, 30).some(buyT)], ['có khuyến nghị mua trong 90 ngày', (r) => rc(r, 90).some(buyT)], ['báo cáo gần nhất (180 ngày) không phải mua', (r) => { const e = last2(r, 180); return !!e && !buyT(e); }], ['từ 2 công ty khuyến nghị mua trong 90 ngày', (r) => new Set(rc(r, 90).filter(buyT).map((e) => e.f)).size >= 2], ['kỳ vọng từ 20% (90 ngày)', (r) => { const e = last2(r, 90); return !!e && e.up >= 0.2; }], ['kỳ vọng dưới 20% (90 ngày)', (r) => { const e = last2(r, 90); return !!e && e.up != null && e.up < 0.2; }]);
              Object.keys(cnt).forEach((k) => { delete cnt[k]; });
            }
            if (q.get('prop')) { // prop=1 (kèm lots=1): tự doanh mua ròng 5 phiên tới ngày có điểm mua / GTGD trung bình (VNDirect finfo /v4/proprietary_trading, có từ giữa 2022)
              const PT = {}, MS = []; for (let y = 2022; y <= 2026; y++) for (let m = 1; m <= 12; m++) for (const h of [['01', '15'], ['16', '31']]) MS.push([y + '-' + String(m).padStart(2, '0') + '-' + h[0], y + '-' + String(m).padStart(2, '0') + '-' + (h[1] === '31' ? String(new Date(Date.UTC(y, m, 0)).getUTCDate()) : h[1])]); let wi = 0, bad = 0, nr = 0;
              const one = async () => { while (wi < MS.length) { const w = MS[wi++]; try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/proprietary_trading?q=type:STOCK~date:gte:' + w[0] + '~date:lte:' + w[1] + '&size=9900&fields=code,date,netVal')).json(); (j.data || []).forEach((e) => { (PT[e.code] = PT[e.code] || {})[Math.floor(Date.parse(e.date + 'T00:00:00Z') / 86400000)] = +e.netVal || 0; nr++; }); if (j.totalElements > (j.data || []).length) log('thiếu ' + w[0] + ' ' + j.data.length + '/' + j.totalElements); } catch (e) { bad++; } } };
              await Promise.all([one(), one(), one(), one()]); log('tự doanh: ' + nr + ' bản ghi, ' + Object.keys(PT).length + ' mã, lỗi ' + bad);
              const h22 = (r) => r.time >= Date.UTC(2022, 8, 1) / 1000, flow = (r, n) => { const m = PT[r.symbol]; if (!m) return null; const b = bars[r.symbol]; let u = 0, k = 0; for (let i = r.i; i > r.i - n && i >= 0; i--) { const v = m[A.day(b[i].time)]; if (v != null) { u += v; k++; } } return k ? u / r.f.avgValue / n : null; }, F = (n, f) => (r) => { if (!h22(r)) return false; const x = flow(r, n); return x != null && f(x); };
              G26.length = 0; G26.push(['từ 9/2022, có số tự doanh', F(5, () => true)]); for (const n of [1, 5, 20]) G26.push([n + ' phiên: mua ròng từ 2% GTGD', F(n, (x) => x >= 0.02)], [n + ' phiên: mua ròng 0–2%', F(n, (x) => x > 0 && x < 0.02)], [n + ' phiên: bán ròng 0–2%', F(n, (x) => x <= 0 && x > -0.02)], [n + ' phiên: bán ròng từ 2%', F(n, (x) => x <= -0.02)]);
              Object.keys(cnt).forEach((k) => { delete cnt[k]; });
            }
            if (q.get('earn')) { // earn=1 (kèm lots=1): lợi nhuận quý mới nhất đã công bố trước ngày có điểm mua (VNDirect finfo /v4/financial_statements, 23000 = LNST cổ đông công ty mẹ, 23800 = LNST)
              const Q = {}, QS = [], N = {}, LAG = {}; for (let y = 2012; y <= 2026; y++) for (let k = 0; k < 4; k++) { const d = y + '-' + ['03-31', '06-30', '09-30', '12-31'][k]; if (d < '2026-12-01') QS.push(d); } let wi = 0, bad = 0;
              const dn = (t) => Math.floor(Date.parse(String(t).slice(0, 10) + 'T00:00:00Z') / 86400000);
              const one = async () => { while (wi < QS.length) { const d = QS[wi++]; for (const it of ['23000', '23800']) { try { const j = await (await fetch('https://api-finfo.vndirect.com.vn/v4/financial_statements?q=reportType:QUARTER~itemCode:' + it + '~fiscalDate:' + d + '&size=5000&fields=code,numericValue,createdDate,modelType')).json(); (j.data || []).forEach((e) => { const m = Q[e.code] || (Q[e.code] = {}), qe = dn(d), c = dn(e.createdDate); if (it === '23800' && m[d]) return; const lag = c - qe; m[d] = [+e.numericValue || 0, lag >= 5 && lag <= 120 ? c + 1 : qe + 46]; if (it === '23000') { const y = d.slice(0, 4); N[y] = (N[y] || 0) + 1; const g = LAG[y] || (LAG[y] = [0, 0]); g[0]++; if (lag >= 5 && lag <= 120) g[1]++; } }); if (j.totalElements > (j.data || []).length) log('thiếu ' + d + ' ' + it + ' ' + j.data.length + '/' + j.totalElements); } catch (e) { bad++; } } } };
              await Promise.all([one(), one(), one(), one()]); log('bản ghi 23000 theo năm ' + JSON.stringify(N) + ', lỗi ' + bad); log('có ngày công bố hợp lý ' + JSON.stringify(LAG)); log('VCB ' + JSON.stringify(Q.VCB && Q.VCB['2026-09-30']) + ' SSI ' + JSON.stringify(Q.SSI && Q.SSI['2026-09-30']) + ' BVH ' + JSON.stringify(Q.BVH && Q.BVH['2026-09-30']) + ' MSB ' + JSON.stringify(Q.MSB && Q.MSB['2026-09-30']) + ' FPT ' + JSON.stringify(Q.FPT && Q.FPT['2026-09-30']));
              const memo = {}, info = (r) => { const d = A.day(r.time), k = r.symbol + d; if (memo[k] !== undefined) return memo[k]; const m = Q[r.symbol]; if (!m) return memo[k] = null; let i = QS.length - 1; while (i >= 0 && !(m[QS[i]] && m[QS[i]][1] <= d)) i--; if (i < 5 || d - dn(QS[i]) > 200) return memo[k] = null; const v = (j) => (m[QS[j]] ? m[QS[j]][0] : null), a = v(i), b0 = v(i - 4), p1 = v(i - 1), p5 = v(i - 5); if (a == null || b0 == null) return memo[k] = null; let t0 = 0, t1 = 0, ok = true, top = true; for (let j = 0; j < 4; j++) { if (v(i - j) == null || v(i - 4 - j) == null) ok = false; else { t0 += v(i - j); t1 += v(i - 4 - j); } } for (let j = 1; j <= 8; j++) if (v(i - j) != null && v(i - j) >= a) top = false;
                return memo[k] = { a: a, b: b0, g: b0 > 0 ? a / b0 - 1 : null, gp: p5 > 0 && p1 != null ? p1 / p5 - 1 : null, ttm: ok && t1 > 0 ? t0 / t1 - 1 : null, age: d - m[QS[i]][1], top: top }; };
              const G = (f) => (r) => { const x = info(r); return !!x && f(x); };
              G26.length = 0; G26.push(['có số lợi nhuận', G(() => true)], ['quý mới nhất tăng từ 50%', G((x) => x.a > 0 && x.g >= 0.5)], ['tăng 25–50%', G((x) => x.g >= 0.25 && x.g < 0.5)], ['tăng 0–25%', G((x) => x.g >= 0 && x.g < 0.25)], ['giảm, vẫn lãi', G((x) => x.g < 0 && x.a > 0)], ['đang lỗ', G((x) => x.a <= 0)], ['từ lỗ thành lãi', G((x) => x.a > 0 && x.b <= 0)], ['tăng từ 25% (gồm từ lỗ thành lãi)', G((x) => x.a > 0 && (x.b <= 0 || x.g >= 0.25))], ['không tăng tới 25%', G((x) => !(x.a > 0 && (x.b <= 0 || x.g >= 0.25)))],
                ['tăng từ 25% hai quý liền', G((x) => x.g >= 0.25 && x.gp >= 0.25)], ['tăng nhanh hơn quý trước', G((x) => x.g > 0 && x.gp != null && x.g > x.gp)], ['bốn quý gần nhất tăng từ 20%', G((x) => x.ttm >= 0.2)], ['bốn quý gần nhất giảm', G((x) => x.ttm < 0)], ['quý lãi cao nhất 2 năm', G((x) => x.top && x.a > 0)], ['không phải quý cao nhất', G((x) => !x.top)],
                ['công bố trong 20 ngày, tăng từ 25%', G((x) => x.age <= 20 && x.a > 0 && (x.b <= 0 || x.g >= 0.25))], ['công bố trong 20 ngày, còn lại', G((x) => x.age <= 20 && !(x.a > 0 && (x.b <= 0 || x.g >= 0.25)))], ['công bố đã lâu hơn 45 ngày', G((x) => x.age > 45)]);
              Object.keys(cnt).forEach((k) => { delete cnt[k]; });
              if (q.get('earn') === '3') { // mọi mã trong rổ, cứ 10 phiên một lần: lãi 20 phiên sau so mức chung cùng ngày, theo nhóm lợi nhuận quý
                const up = (x) => x.a > 0 && (x.b <= 0 || x.a >= x.b), acc = (x) => x.g > 0 && x.gp != null && x.g > x.gp, T = [['tăng nhanh hơn quý trước', acc], ['tăng nhưng chậm lại', (x) => up(x) && !acc(x)], ['tăng nhanh dần, từ 25%', (x) => acc(x) && x.g >= 0.25], ['giảm dưới 20%', (x) => x.a > 0 && x.g < 0 && x.g >= -0.2], ['giảm trên 20%', (x) => x.a > 0 && x.g < -0.2], ['đang lỗ', (x) => x.a <= 0], ['bốn quý tăng', (x) => x.ttm >= 0], ['bốn quý giảm', (x) => x.ttm < 0]];
                for (const lo of [0, 50, 80]) for (const H of [10, 20]) { const R = T.map(() => ({})), C = T.map(() => 0); pn.days.forEach((d, di) => { if (di % 10) return; const l = []; pn.at.get(d).forEach((r) => { if (r.time < opts.from || r.score < lo) return; const b = bars[r.symbol]; if (r.i + H + 1 >= b.length || !(b[r.i + 1].open > 0)) return; const y = b[r.i + 1 + H].open / b[r.i + 1].open - 1; if (Math.abs(y) < 1) l.push([r, y]); }); if (l.length < (lo ? 10 : 40)) return; const m = mean(l.map((x) => x[1])), y = yr0(A.day(l[0][0].time)); T.forEach((t, k) => { const z = l.filter((x) => { const e = info(x[0]); return e && t[1](e); }); if (z.length < 3) return; (R[k][y] = R[k][y] || []).push(mean(z.map((x) => x[1])) - m); C[k] += z.length; }); });
                  log('điểm từ ' + lo + ', giữ ' + H + ' phiên: hơn mức chung cùng ngày % (2014–2021 | từ 2022 | số năm hơn)'); T.forEach((t, k) => { const ys = Object.keys(R[k]), a1 = [], a2 = []; ys.forEach((y) => (y < '2022' ? a1 : a2).push(...R[k][y])); log('   ' + t[0] + ' | ' + C[k] + ' | ' + pc(mean(a1)) + ' | ' + pc(mean(a2)) + ' | ' + ys.filter((y) => mean(R[k][y]) > 0).length + '/' + ys.length + ' | ' + ys.map((y) => y.slice(2) + ':' + pc(mean(R[k][y]))).join(' ')); }); await tick(); }
                return;
              }
              if (q.get('earn') === '2') { // bộ nhóm thứ hai: chia đôi rổ điểm mua, để hai nhánh đều đủ lệnh
                const up = (x) => x.a > 0 && (x.b <= 0 || x.a >= x.b), acc = (x) => x.g > 0 && x.gp != null && x.g > x.gp; G26.length = 0;
                G26.push(['lãi quý tăng, hoặc từ lỗ thành lãi', G(up)], ['lãi quý giảm, hoặc lỗ', G((x) => !up(x))], ['bỏ mã lãi quý giảm (giữ mã không có số)', (r) => { const x = info(r); return !x || up(x); }], ['giảm dưới 20%', G((x) => x.a > 0 && x.g < 0 && x.g >= -0.2)], ['giảm trên 20%', G((x) => x.a > 0 && x.g < -0.2)], ['bỏ mã giảm trên 20%', (r) => { const x = info(r); return !(x && x.a > 0 && x.g < -0.2); }],
                  ['tăng nhanh hơn quý trước', G(acc)], ['còn lại', G((x) => !acc(x))], ['lãi quý tăng nhưng chậm lại', G((x) => up(x) && !acc(x))], ['bốn quý tăng', G((x) => x.ttm >= 0)], ['bốn quý giảm', G((x) => x.ttm < 0)], ['cả quý và bốn quý tăng', G((x) => up(x) && x.ttm >= 0)], ['quý giảm, bốn quý tăng', G((x) => !up(x) && x.ttm >= 0)]);
                const nb = (r) => !/ngân hàng/i.test(sec(r)); G26.push(['không ngân hàng, lãi quý tăng', (r) => nb(r) && G(up)(r)], ['không ngân hàng, lãi quý giảm', (r) => nb(r) && G((x) => !up(x))(r)]);
              }
              if (valAt) { const up = (x) => x.a > 0 && (x.b <= 0 || x.a >= x.b), acc = (x) => x.g > 0 && x.gp != null && x.g > x.gp, ch = (r) => { const v2 = valAt(r, 'pe'); return v2 == null ? null : v2 < 0.5; }, hv = (r) => valRaw(r, 'pe') != null && !!info(r), A2 = (r) => { const x = info(r); return !!x && acc(x); };
                G26.length = 0; G26.push(['có đủ P/E và lợi nhuận quý', hv], ['tăng nhanh dần và P/E nửa rẻ', (r) => hv(r) && A2(r) && ch(r) === true], ['tăng nhanh dần, P/E nửa đắt', (r) => hv(r) && A2(r) && ch(r) !== true], ['không tăng nhanh dần, P/E nửa rẻ', (r) => hv(r) && !A2(r) && ch(r) === true], ['cả hai đều không', (r) => hv(r) && !A2(r) && ch(r) !== true], ['ít nhất một trong hai', (r) => hv(r) && (A2(r) || ch(r) === true)], ['lãi quý tăng và P/E nửa rẻ', (r) => hv(r) && up(info(r)) && ch(r) === true]); const nb2 = (r) => !/ngân hàng/i.test(sec(r)), cx = (r, x) => { const v2 = valAt(r, 'pe'); return v2 != null && v2 < x; }, NO = (x) => (r) => hv(r) && !A2(r) && !cx(r, x);
                if (q.get('deep')) { G26.length = 0; G26.push(['tăng nhanh dần và P/E nửa rẻ', (r) => hv(r) && A2(r) && ch(r) === true], ['không ngân hàng, tăng nhanh dần và P/E nửa rẻ', (r) => nb2(r) && hv(r) && A2(r) && ch(r) === true], ['ngân hàng, tăng nhanh dần và P/E nửa rẻ', (r) => !nb2(r) && hv(r) && A2(r) && ch(r) === true], ['ngân hàng', (r) => !nb2(r) && hv(r)], ['không ngân hàng', (r) => hv(r) && nb2(r)], ['không ngân hàng, ít nhất một', (r) => hv(r) && nb2(r) && (A2(r) || cx(r, 0.5))], ['không ngân hàng, cả hai đều không', (r) => nb2(r) && NO(0.5)(r)]); [0.3, 0.4, 0.5, 0.6, 0.7].forEach((x) => G26.push(['không tăng nhanh dần, đắt hơn ' + x * 100 + '% thị trường', NO(x)], ['phần còn lại ' + x * 100, (r) => hv(r) && !NO(x)(r)])); } }
              if (valAt && q.get('best')) { // best=1 (kèm val=3&earn=2): mã điểm cao, lãi quý tăng nhanh dần, P/E rẻ, mua bất kỳ phiên nào: độ bền khi đổi ngưỡng, từng năm
                const t18 = Date.UTC(2018, 0, 1) / 1000, pe = (r, x) => { const v2 = valAt(r, 'pe'); return v2 != null && v2 < x; }, ac = (r, g) => { const x = info(r); return !!x && x.g > (g || 0) && x.gp != null && x.g > x.gp; }, bk = (r) => /ngân hàng/i.test(sec(r)), buy0 = (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80), bad0 = (r) => r.kind === 'chase' || r.kind === 'avoid';
                const run3 = async (n, can, ex, slots, flt) => { const a = [], b2 = [], Y = {}, dd = []; let nt = 0; for (let k = 1; k <= SEEDS; k++) { const w = sim(ex || EX, flt || 0, 0, slots || 10, { can: (r) => r.time >= t18 && can(r), late: 2, ord: rnd(k) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); dd.push(parseFloat(w[1].split('DD')[1])); nt += parseInt(w[2], 10); w[3].split(' ').forEach((x) => { const m = x.split(':'); (Y[m[0]] = Y[m[0]] || []).push(Number(m[1])); }); await tick(); } log(n + ' | từ 2022 ' + f1(mean(b2)) + ' (' + f1(Math.min.apply(null, b2)) + '…' + f1(Math.max.apply(null, b2)) + '), sụt ' + f1(mean(dd), 0) + ' | ' + Math.round(nt / SEEDS) + ' lệnh | ' + Object.keys(Y).filter((y) => y >= '18').map((y) => y + ':' + f1(mean(Y[y]), 0)).join(' ')); };
                                const B0 = (r) => r.score >= 80 && ac(r) && pe(r, 0.5);
                if (q.get('best') === '3') { // best=3: luật ghép điểm mua (bỏ nhóm đắt mà lãi chưa tăng tốc) và nhóm này khi sát đỉnh
                  const lt = (r) => buy0(r) && r.prio < 50, gd = (r) => good(r) && (ac(r) || pe(r, 0.5) || !info(r) || valRaw(r, 'pe') == null), near = (x) => (r) => gd(r) || (B0(r) && !lt(r) && r.f.brk20 >= -x);
                  await run3('điểm mua, bỏ nhóm đắt mà chưa tăng tốc', gd); await run3('ghép, cách đỉnh không quá 5%, trừ để sau', near(0.05)); await run3('ghép, kể cả để sau', (r) => gd(r) || (B0(r) && r.f.brk20 >= -0.05)); await run3('riêng nhóm để sau mà rẻ, tăng tốc', (r) => lt(r) && B0(r));
                  for (const x of [0.02, 0.03, 0.04, 0.07, 0.1]) await run3('ghép, cách đỉnh không quá ' + x * 100 + '%', near(x)); await run3('ghép 5%, nắm 5 mã', near(0.05), EX, 5); await run3('ghép 5%, không ngân hàng', (r) => near(0.05)(r) && !bk(r)); await run3('điểm mua bỏ nhóm đắt, không ngân hàng', (r) => gd(r) && !bk(r));
                  await run3('riêng nhóm mới 5%, không ngân hàng', (r) => B0(r) && !buy0(r) && r.f.brk20 >= -0.05 && !bk(r)); await run3('riêng nhóm mới 5%, chưa có điểm mua', (r) => B0(r) && !buy0(r) && r.f.brk20 >= -0.05); await run3('từ 80 điểm, cách đỉnh 5%, chưa có điểm mua, không rẻ hoặc chưa tăng tốc', (r) => r.score >= 80 && !B0(r) && !buy0(r) && r.f.brk20 >= -0.05);
                  return;
                }
                if (q.get('best') === '7') { // best=7: giới hạn số mã cùng ngành trong danh mục, luật mua đang dùng, từ 2014
                  const dr = (r) => { const x = info(r); return !!x && x.a > 0 && x.g != null && x.g < -0.2; }, poor = (r) => { const v2 = valAt(r, 'pe'); return v2 != null && v2 >= 0.5 && !!info(r) && !ac(r); }, now = (r) => good(r) && !poor(r) && !dr(r);
                  for (const n of [10, 5]) for (const s of [0, 1, 2, 3, 4]) { if (s >= n) continue; const a = [], b2 = [], d1 = [], d2 = []; for (let k = 1; k <= SEEDS; k++) { const w = sim(EX, 0, 0, n, { can: now, late: 2, ord: rnd(k), sec: s || null }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); d1.push(parseFloat(w[0].split('DD')[1])); d2.push(parseFloat(w[1].split('DD')[1])); await tick(); }
                    log('nắm ' + n + ', ' + (s ? 'tối đa ' + s + ' mã mỗi ngành' : 'không giới hạn') + ' | từ 2014 ' + f1(mean(a)) + ' (' + f1(Math.min.apply(null, a)) + '…' + f1(Math.max.apply(null, a)) + ') sụt ' + f1(mean(d1), 0) + ' | từ 2022 ' + f1(mean(b2)) + ' (' + f1(Math.min.apply(null, b2)) + '…' + f1(Math.max.apply(null, b2)) + ') sụt ' + f1(mean(d2), 0) + ' (xấu nhất ' + f1(Math.max.apply(null, d2), 0) + ')'); }
                  return;
                }
                if (q.get('best') === '6') { // best=6: rà các luật lọc điểm mua đang dùng theo kiểu không nhìn trước, từ 2014; mỗi năm chọn giữa có và không có luật, dựa vào lãi gộp các năm trước
                  const dr = (r) => { const x = info(r); return !!x && x.a > 0 && x.g != null && x.g < -0.2; }, ex = (r) => { const v2 = valAt(r, 'pe'); return v2 != null && v2 >= 0.5; }, poor = (r) => ex(r) && !!info(r) && !ac(r), bk2 = (r) => buy0(r) && !bad0(r);
                  const C6 = [['cả hai điểm mua, kể cả để sau', bk2], ['bỏ để sau', good], ['bỏ để sau và mã đắt mà chưa tăng tốc', (r) => good(r) && !poor(r)], ['bỏ để sau và mã lãi quý giảm trên 20%', (r) => good(r) && !dr(r)], ['bỏ cả ba', (r) => good(r) && !poor(r) && !dr(r)], ['bỏ để sau, chỉ lãi quý tăng tốc', (r) => good(r) && ac(r)], ['bỏ để sau, chỉ Kiểm lại', (r) => good(r) && r.kind === 'retest'], ['bỏ để sau, chỉ Vượt đỉnh', (r) => good(r) && r.kind !== 'retest'], ['chỉ để sau', (r) => bk2(r) && !good(r)]];
                  const YR = [14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26], T = [];
                  for (const c of C6) { const S = []; for (let k = 1; k <= SEEDS; k++) { const w = sim(EX, 0, 0, 10, { can: c[1], late: 2, ord: rnd(k) }).split(' | '), y = {}; w[3].split(' ').forEach((x) => { const m = x.split(':'); y[+m[0]] = Number(m[1]); }); S.push(y); await tick(); } T.push(YR.map((y) => mean(S.map((s) => s[y] || 0)))); log(c[0] + ' | ' + YR.map((y, i) => y + ':' + f1(T[T.length - 1][i], 1)).join(' ')); }
                  const walk = (set) => { let g = 1; const o = []; YR.forEach((y, i) => { if (i < 3) return; let b = -1, z = 0; set.forEach((k) => { const v = T[k].slice(0, i).reduce((p2, u) => p2 * (1 + u / 100), 1); if (v > b) { b = v; z = k; } }); g *= y >= 22 ? 1 + T[z][i] / 100 : 1; o.push(y + ':' + z); }); return f1((Math.pow(g, 1 / 4.98) - 1) * 100, 1) + '% mỗi năm từ 2022 | năm:luật được chọn ' + o.join(' '); };
                  [[0, 1], [1, 2], [1, 3], [1, 4], [1, 5], [6, 7], [0, 1, 2, 3, 4, 5]].forEach((s) => log('chọn trong ' + s.join(',') + ' | ' + walk(s) + ' | giữ nguyên từng luật: ' + s.map((k) => k + ' ' + walk([k]).split('%')[0]).join(', ')));
                  return;
                }
                if (q.get('best') === '5') { // best=5: không nhìn trước: mỗi năm chọn luật lãi gộp cao nhất của các năm trước (từ 2018), xem có chọn điểm mua thứ ba không và lãi năm đó
                  const lt = (r) => buy0(r) && r.prio < 50, gd = (r) => good(r) && (ac(r) || pe(r, 0.5) || !info(r) || valRaw(r, 'pe') == null), ch = (sc, x, g) => (r) => gd(r) || (r.score >= sc && ac(r) && pe(r, x) && !lt(r) && !buy0(r) && !bad0(r) && r.f.brk20 >= -g);
                  const C5 = [['chỉ hai điểm mua kia', gd]]; [0.02, 0.05, 0.1].forEach((g) => C5.push(['thêm, cách đỉnh ' + g * 100 + '%', ch(80, 0.5, g)])); C5.push(['thêm, từ 90 điểm', ch(90, 0.5, 0.05)]); [0.3, 0.4, 0.6, 0.7].forEach((x) => C5.push(['thêm, P/E dưới ' + x * 100 + '% thị trường', ch(80, x, 0.05)]));
                  const YR = [18, 19, 20, 21, 22, 23, 24, 25, 26], T = [];
                  for (const c of C5) { const S = []; for (let k = 1; k <= SEEDS; k++) { const w = sim(EX, 0, 0, 10, { can: (r) => r.time >= t18 && c[1](r), late: 2, ord: rnd(k) }).split(' | '), y = {}; w[3].split(' ').forEach((x) => { const m = x.split(':'); y[+m[0]] = Number(m[1]); }); S.push(y); await tick(); } T.push(YR.map((y) => mean(S.map((s) => s[y] || 0)))); log(c[0] + ' | ' + YR.map((y, i) => y + ':' + f1(T[T.length - 1][i], 1)).join(' ')); }
                  const walk = (set) => { let g = 1; const o = []; YR.forEach((y, i) => { if (i < 2) return; let b = -1, z = 0; set.forEach((k) => { const v = T[k].slice(0, i).reduce((p2, u) => p2 * (1 + u / 100), 1); if (v > b) { b = v; z = k; } }); g *= y >= 22 ? 1 + T[z][i] / 100 : 1; o.push(y + ' chọn ' + C5[z][0] + ' ' + f1(T[z][i], 1)); }); return f1((Math.pow(g, 1 / 4.98) - 1) * 100, 1) + '% mỗi năm từ 2022 | ' + o.join('; '); };
                  log('hai lựa chọn | ' + walk([0, 2])); log('chín lựa chọn | ' + walk(C5.map((x, i) => i))); log('chỉ hai điểm mua kia | ' + walk([0])); log('luôn thêm 5% | ' + walk([2]));
                  return;
                }
                if (q.get('best') === '4') { // best=4: điểm mua thứ ba theo trạng thái VN-Index: từng lệnh rồi cả danh mục
                  const lt = (r) => buy0(r) && r.prio < 50, gd = (r) => good(r) && (ac(r) || pe(r, 0.5) || !info(r) || valRaw(r, 'pe') == null), ch = (r) => B0(r) && !lt(r) && !buy0(r) && !bad0(r) && r.f.brk20 >= -0.05, D = (r) => A.day(r.time);
                  const lv = {}; let L = 1; pn.days.forEach((d) => { let u = 0, n = 0, k = null; pn.at.get(d).forEach((r) => { k = k == null ? A.day(r.time) : k; if (Math.abs(r.f.r1) < 0.25) { u += r.f.r1; n++; } }); L *= 1 + (n ? u / n : 0); if (k != null) lv[k] = L; });
                  const lots = (can) => { const o = []; for (const s of P.syms) { const b = bars[s]; let i = 0; while (i < b.length - 4) { const m0 = pt.get(A.day(b[i].time)), r = m0 && m0.get(s); if (!r || r.time < t18 || !can(r) || !(b[i + 1].open > 0)) { i++; continue; } const e = b[i + 1].open; let out = 0; for (let j = i + 1; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) break; if (j < i + 3) continue; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s); if ((w && w.score < 70) || b[j].close < e * 0.93) { out = j + 1; break; } } if (!out) { i += 3; continue; } const y = b[out].open / e * 0.9945 - 1; o.push([r, y, y - (lv[A.day(b[out].time)] / lv[A.day(b[i + 1].time)] - 1 || 0)]); i = out; } } return o; };
                  const st = (l) => l.length ? l.length + ' ' + pc(mean(l.map((x) => x[1]))) + ' ' + pc(mean(l.map((x) => x[2]))) : '-', two = (l) => st(l.filter((x) => x[0].time < opts.cut)) + ' | ' + st(l.filter((x) => x[0].time >= opts.cut));
                  const RG = [['trên MA100', (r) => ma[D(r)] === true], ['dưới MA100', (r) => ma[D(r)] === false], ['trên MA50', (r) => m50i[D(r)] === true], ['dưới MA50', (r) => m50i[D(r)] === false], ['trên MA200', (r) => m200[D(r)] === true], ['dưới MA200', (r) => m200[D(r)] === false]];
                  log('nhóm | số lệnh, lãi TB sau phí, hơn rổ: 2018–2021 | từ 2022'); for (const g of [['điểm mua thứ ba', ch], ['hai điểm mua kia', gd]]) { const l = lots(g[1]); log(g[0] + ' | ' + two(l)); RG.forEach((z) => log('  ' + z[0] + ' | ' + two(l.filter((x) => z[1](x[0]))))); const Q = {}; l.filter((x) => x[0].time >= opts.cut).forEach((x) => { const d = new Date(x[0].time * 1000), k = d.getUTCFullYear() + 'Q' + (Math.floor(d.getUTCMonth() / 3) + 1); (Q[k] = Q[k] || []).push(x); }); log('  từng quý: ' + Object.keys(Q).sort().map((k) => k + ' ' + st(Q[k])).join('; ')); await tick(); }
                  await run3('ghép ba điểm mua', (r) => gd(r) || ch(r));
                  for (const z of [['MA100', ma], ['MA50', m50i], ['MA200', m200]]) { await run3('điểm mua thứ ba chỉ khi trên ' + z[0], (r) => gd(r) || (ch(r) && z[1][D(r)] !== false)); await run3('cả ba chỉ khi trên ' + z[0], (r) => (gd(r) || ch(r)) && z[1][D(r)] !== false); }
                  await run3('hai điểm mua kia', gd);
                  return;
                }
                if (q.get('best') === '2') { // best=2: cách giảm sụt sâu của nhóm này khi thị trường giảm
                  const B1 = (r) => B0(r), up = (r) => r.f.r60 > 0, nr = (r, x) => r.f.brk20 >= -x;
                  for (const v of [['80 điểm, tăng nhanh dần, rẻ', B1], ['chỉ mua khi VN-Index trên MA100', B1, EX, 10, 1], ['điểm mua đang dùng, chỉ khi VN-Index trên MA100', good, EX, 10, 1], ['cách đỉnh 20 phiên không quá 3%', (r) => B1(r) && nr(r, 0.03)], ['cách đỉnh 20 phiên không quá 5%', (r) => B1(r) && nr(r, 0.05)], ['cách đỉnh 20 phiên trên 5%', (r) => B1(r) && !nr(r, 0.05)], ['60 phiên qua tăng', (r) => B1(r) && up(r)], ['60 phiên qua giảm', (r) => B1(r) && !up(r)], ['từ 90 điểm, cách đỉnh không quá 5%', (r) => B1(r) && r.score >= 90 && nr(r, 0.05)], ['bán khi dưới 80 điểm', B1, (c) => (c.sc != null && c.sc < 80) || c.p < c.e * 0.93], ['chính nhóm này ở điểm mua', (r) => good(r) && B1(r)], ['điểm mua, thêm nhóm này khi cách đỉnh không quá 5%', (r) => (good(r) && (ac(r) || pe(r, 0.5))) || (B1(r) && nr(r, 0.05))]]) await run3(v[0], v[1], v[2], v[3], v[4]);
                  return;
                }
                await run3('mọi mã từ 80 điểm', (r) => r.score >= 80); await run3('điểm mua đang dùng', good); await run3('80 điểm, tăng nhanh dần, rẻ', B0); await run3('như trên, bỏ nhóm nên tránh', (r) => B0(r) && !bad0(r)); await run3('như trên, không ngân hàng', (r) => B0(r) && !bk(r)); await run3('như trên hoặc điểm mua không thuộc nhóm đắt', (r) => B0(r) || (good(r) && (ac(r) || pe(r, 0.5))));
                for (const sc of [60, 70, 90]) await run3('từ ' + sc + ' điểm', (r) => r.score >= sc && ac(r) && pe(r, 0.5), sc < 80 ? (c) => (c.sc != null && c.sc < sc - 15) || c.p < c.e * 0.93 : EX);
                for (const x of [0.3, 0.4, 0.6, 0.7]) await run3('rẻ hơn ' + Math.round((1 - x) * 100) + '% thị trường', (r) => r.score >= 80 && ac(r) && pe(r, x));
                for (const g of [0.1, 0.25]) await run3('lãi quý tăng từ ' + g * 100 + '%', (r) => r.score >= 80 && ac(r, g) && pe(r, 0.5));
                await run3('lãi quý tăng nhưng không nhanh dần, rẻ', (r) => { const x = info(r); return r.score >= 80 && !!x && x.g > 0 && !ac(r) && pe(r, 0.5); });
                for (const n of [5, 20]) await run3('nắm ' + n + ' mã', B0, EX, n);
                await run3('chỉ mã dưới 80 điểm, tăng nhanh dần, rẻ', (r) => r.score >= 40 && r.score < 80 && ac(r) && pe(r, 0.5), (c) => (c.sc != null && c.sc < 25) || c.p < c.e * 0.93);
                return;
              }
              if (q.get('sellq')) { // sellq=1: mã đang nắm vừa công bố lợi nhuận quý xấu thì có nên bán ngay không (công bố sau phiên mua)
                const at2 = (c) => info({ symbol: c.s, time: c.d * 86400 }), fresh = (c) => { const x = at2(c); return x && c.d - x.age >= c.d0 ? x : null; }, acc = (x) => !!x && x.g > 0 && x.gp != null && x.g > x.gp, T = (c, n) => (c.sc != null && c.sc < n) || c.p < c.e * 0.93;
                let hit = 0; const V6 = [['luật đang dùng', EX], ['thêm: vừa công bố lãi quý giảm trên 20%', (c) => { const x = fresh(c), y = !!x && x.a > 0 && x.g != null && x.g < -0.2; if (y) hit++; return EX(c) || y; }], ['thêm: vừa công bố lãi quý giảm hoặc lỗ', (c) => { const x = fresh(c); return EX(c) || (!!x && (x.a <= 0 || (x.g != null && x.g < 0))); }], ['thêm: vừa công bố mà không tăng nhanh dần', (c) => { const x = fresh(c); return EX(c) || (!!x && !acc(x)); }],
                  ['mã tăng nhanh dần thì giữ tới dưới 60 điểm', (c) => T(c, acc(at2(c)) ? 60 : 70)], ['mã tăng nhanh dần thì giữ tới dưới 50 điểm', (c) => T(c, acc(at2(c)) ? 50 : 70)], ['mã không tăng nhanh dần thì bán từ dưới 80 điểm', (c) => T(c, acc(at2(c)) ? 70 : 80)], ['mã lãi quý giảm trên 20% thì bán từ dưới 80 điểm', (c) => { const x = at2(c); return T(c, x && x.a > 0 && x.g != null && x.g < -0.2 ? 80 : 70); }]];
                for (const v of V6) { await run(v[0], good, v[1], 10, { late: 2 }); if (hit) { log('   số lượt bán thêm / lần bốc: ' + f1(hit / SEEDS)); hit = 0; } } return;
              }
              if (valAt && q.get('pf') === '2') { // pf=2 (kèm val=3&earn=2): không bỏ mã nào, chỉ đổi thứ tự chọn khi nhiều điểm mua hơn chỗ trống; 18 = từ 2018 mới có P/E
                const acc = (x) => !!x && x.g > 0 && x.gp != null && x.g > x.gp, dr = (x) => !!x && x.a > 0 && x.g != null && x.g < -0.2, ch = (r) => { const v2 = valAt(r, 'pe'); return v2 != null && v2 < 0.5; }, g18 = (r) => good(r) && r.time >= Date.UTC(2018, 0, 1) / 1000;
                const e0 = (r) => { const x = info(r); return acc(x) ? 2 : dr(x) ? 0 : 1; }, O2 = [['ngẫu nhiên', () => 0], ['lãi quý (đang dùng)', e0], ['P/E nửa rẻ trước', (r) => (ch(r) ? 1 : 0)], ['lãi quý, rồi P/E', (r) => e0(r) * 2 + (ch(r) ? 1 : 0)], ['tăng nhanh dần hoặc rẻ trước', (r) => (acc(info(r)) || ch(r) ? 1 : 0)], ['cộng điểm lãi quý và P/E', (r) => e0(r) + (ch(r) ? 1 : 0)]];
                for (const n of [10, 5]) for (const o of O2) { const a = [], b2 = []; for (let k = 1; k <= SEEDS; k++) { const u = rnd(k), w = sim(EX, 0, 0, n, { can: g18, late: 2, ord: (r, d) => u(r, d) * 0.5 + o[1](r) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); await tick(); } log('nắm ' + n + ', ' + o[0] + ' | ' + f1(mean(a)) + ' (' + f1(Math.min.apply(null, a)) + '…' + f1(Math.max.apply(null, a)) + ') | ' + f1(mean(b2)) + ' (' + f1(Math.min.apply(null, b2)) + '…' + f1(Math.max.apply(null, b2)) + ')'); }
                return;
              }
              if (q.get('pf')) { await run('mọi điểm mua', good, EX, 10, { late: 2 }); for (const g of G26) await run(g[0], (r) => good(r) && g[1](r), EX, 10, { late: 2 }); return; }
            }
            if (q.get('lots')) { // lots=1: từng lệnh riêng (mỗi mã một lệnh một lúc), để so nhóm ít tín hiệu với nhóm nhiều tín hiệu
              const lv = {}; let L = 1; pn.days.forEach((d) => { let u = 0, n = 0, k = null; pn.at.get(d).forEach((r) => { k = k == null ? A.day(r.time) : k; if (Math.abs(r.f.r1) < 0.25) { u += r.f.r1; n++; } }); L *= 1 + (n ? u / n : 0); if (k != null) lv[k] = L; }); const LT = [];
              for (const s of P.syms) { const b = bars[s]; let i = 0; while (i < b.length - 4) { const m0 = pt.get(A.day(b[i].time)), r = m0 && m0.get(s); if (!r || r.time < opts.from || !good(r) || !(b[i + 1].open > 0)) { i++; continue; } const e = b[i + 1].open; let out = 0; for (let j = i + 1; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) break; if (j < i + 3) continue; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s); if ((w && w.score < 70) || b[j].close < e * 0.93) { out = j + 1; break; } } if (!out) { i += 3; continue; } const y = b[out].open / e * 0.9945 - 1; LT.push([r, y, y - (lv[A.day(b[out].time)] / lv[A.day(b[i + 1].time)] - 1 || 0)]); i = out; } }
              log('nhóm | số lệnh, lãi TB mỗi lệnh sau phí, hơn rổ (2014–2021) | (từ 2022) | số năm lãi TB hơn mức của mọi điểm mua'); const Y0 = {}; LT.forEach((x) => { const y = yr0(A.day(x[0].time)); (Y0[y] = Y0[y] || []).push(x[1]); });
              const more = []; Object.keys(cnt).filter((k) => cnt[k] >= 300).forEach((k) => { if (!G26.some((g) => g[0].indexOf('ngành ' + k + ' ') === 0)) more.push(['ngành ' + k + ' (' + cnt[k] + ')', (r) => sec(r) === k]); });
              if (q.get('perm')) { // perm=1: xáo nhãn giữa các cặp (mã, quý) 4000 lần, xem chênh lệch lãi mỗi lệnh có thể do may rủi không
                let sd = 7; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
                const LP = /^có /.test(G26[0][0]) ? LT.filter((x) => G26[0][1](x[0])) : LT; // chỉ so trong các lệnh có số liệu
                for (const g of G26) { const K = {}, L2 = []; LP.forEach((x) => { const d = new Date(x[0].time * 1000), k = x[0].symbol + d.getUTCFullYear() + Math.floor(d.getUTCMonth() / 3); if (!K[k]) { K[k] = { l: [], on: 0 }; L2.push(K[k]); } K[k].l.push(x); if (g[1](x[0])) K[k].on++; });
                  const lab = L2.map((k) => k.on * 2 > k.l.length), dif = (lb) => { const o = [[0, 0, 0, 0], [0, 0, 0, 0]]; L2.forEach((k, i) => k.l.forEach((x) => { const z = o[x[0].time < opts.cut ? 0 : 1], j = lb[i] ? 0 : 2; z[j] += x[2]; z[j + 1]++; })); return o.map((z) => z[0] / Math.max(1, z[1]) - z[2] / Math.max(1, z[3])); };
                  const d0 = dif(lab); let c = [0, 0, 0]; for (let n = 0; n < 4000; n++) { const p2 = lab.slice(); for (let i = p2.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = p2[i]; p2[i] = p2[j]; p2[j] = t; } const d1 = dif(p2); if (d1[0] >= d0[0]) c[0]++; if (d1[1] >= d0[1]) c[1]++; if (d1[0] + d1[1] >= d0[0] + d0[1]) c[2]++; }
                  log(g[0] + ' | hơn phần còn lại mỗi lệnh ' + pc(d0[0]) + ' (2014–2021), ' + pc(d0[1]) + ' (từ 2022) | xáo nhãn mà bằng hoặc hơn: ' + c.map((v) => (v / 40).toFixed(1) + '%').join(', ') + ' (trước, sau, gộp)'); await tick(); }
                return;
              }
              for (const g of G26.concat(more)) { const l = LT.filter((x) => g[1](x[0])), Y = {}; l.forEach((x) => { const y = yr0(A.day(x[0].time)); (Y[y] = Y[y] || []).push(x[1]); }); const ys = Object.keys(Y).filter((y) => Y[y].length >= 5), z = [l.filter((x) => x[0].time < opts.cut), l.filter((x) => x[0].time >= opts.cut)]; log(g[0] + ' | ' + z.map((m) => m.length ? m.length + ' ' + pc(mean(m.map((x) => x[1]))) + ' ' + pc(mean(m.map((x) => x[2]))) : '-').join(' | ') + ' | ' + ys.filter((y) => mean(Y[y]) > mean(Y0[y])).length + '/' + ys.length); }
              return;
            }
            for (const g of G26) await run(g[0], (r) => good(r) && g[1](r), EX, 10, { late: 2 });
            return;
          }
          // money=25 (chạy mode=foreign&step=load trước, dùng from=2018-10-15): khối ngoại mua ròng 5, 20 phiên có tách được điểm mua tốt và kém không.
          if (q.get('money') === '25') {
            const FR = await FDB.all(await FDB.open()), FX = {}; log('có số khối ngoại của ' + Object.keys(FR).length + ' mã');
            Object.keys(FR).forEach((s) => { const m = new Map(), x = FR[s]; for (let i = 0; i < x.d.length; i++) m.set(x.d[i], i); FX[s] = { m: m, v: x.v }; });
            const fr = (r, n) => { const x = FX[r.symbol], i = x && x.m.get(A.day(r.time)); if (i == null || i < n) return null; let t = 0; for (let j = i - n + 1; j <= i; j++) t += x.v[j]; return t * 1e9 / (n * (r.f.avgValue || 1e18)); }; // phần GTGD bình quân mà khối ngoại mua ròng
            const buy = (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80), good = (r) => buy(r) && r.prio >= 50;
            // So với cả rổ sau 10, 20 phiên, theo nhóm mua ròng 5 và 20 phiên.
            const ret = (r, h) => { const b = bars[r.symbol]; return r.i + h < b.length && b[r.i + 1].open > 0 ? b[r.i + h].close / b[r.i + 1].open - 1 : null; };
            const G5 = {}, put = (k, z, d, y) => { const g = (G5[k] = G5[k] || [{}, {}])[z]; (g[d] = g[d] || []).push(y); };
            for (const d of pn.days) { const l = []; pn.at.get(d).forEach((r) => { if (r.time >= opts.from) l.push(r); }); if (!l.length) continue; for (const h of [10, 20]) { const y = l.map((r) => ret(r, h)), ok = y.filter((v) => v != null && Math.abs(v) < 1), mk = ok.length ? mean(ok) : 0, z = l[0].time >= opts.cut ? 1 : 0; l.forEach((r, i) => { if (y[i] == null || Math.abs(y[i]) >= 1) return; for (const n of [5, 20]) { const f = fr(r, n); if (f == null) continue; const c = f < -0.1 ? '1 bán ròng trên 10%' : f < -0.02 ? '2 bán ròng 2–10%' : f <= 0.02 ? '3 gần như không' : f <= 0.1 ? '4 mua ròng 2–10%' : '5 mua ròng trên 10%'; put('mọi mã | ' + n + ' phiên | ' + c + ' | sau ' + h, z, d, y[i] - mk); if (r.score >= 80) put('từ 80 điểm | ' + n + ' phiên | ' + c + ' | sau ' + h, z, d, y[i] - mk); if (good(r)) put('điểm mua | ' + n + ' phiên | ' + c + ' | sau ' + h, z, d, y[i] - mk); } }); } }
            log('nhóm | hơn rổ TB % (số lượt) học | kiểm chứng'); Object.keys(G5).sort().forEach((k) => log(k + ' | ' + G5[k].map((g) => { const a = Object.keys(g).map((d) => mean(g[d])), n = Object.keys(g).reduce((t, d) => t + g[d].length, 0); return a.length ? pc(mean(a)) + ' (' + n + ', t' + f1(A.tstat(a) / Math.sqrt(10)) + ')' : '-'; }).join(' | '))); await tick();
            for (const n of [5, 20]) for (const v of [['mua ròng', (f) => f > 0.02], ['không mua ròng', (f) => f <= 0.02], ['bán ròng', (f) => f < -0.02]]) await run('điểm mua, khối ngoại ' + n + ' phiên ' + v[0], (r) => { if (!good(r)) return false; const f = fr(r, n); return f != null && v[1](f); }, EX, 10, { late: 2 });
            await run('mọi điểm mua', good, EX, 10, { late: 2 });
            return;
          }
          // money=24: mua một lần hay mua từng phần (mua thêm khi lãi, hoặc bình quân khi lỗ).
          if (q.get('money') === '24') {
            const buy = (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50;
            for (const v of [['mua đủ một lần', null], ['1/2 trước, đủ khi lãi 3%', { first: 0.5, at: 0.03 }], ['1/2 trước, đủ khi lãi 5%', { first: 0.5, at: 0.05 }], ['1/2 trước, đủ khi lãi 10%', { first: 0.5, at: 0.1 }], ['1/3 trước, đủ khi lãi 5%', { first: 1 / 3, at: 0.05 }], ['1/2 trước, đủ khi lỗ 3%', { first: 0.5, at: 0.03, down: 1, sc: 70 }], ['1/2 trước, đủ khi lỗ 5%', { first: 0.5, at: 0.05, down: 1, sc: 70 }], ['1/2 trước, không mua thêm', { first: 0.5, at: 99 }]]) for (const n of [10, 5]) await run('nắm ' + n + ', ' + v[0], buy, EX, n, { late: 2, pyr: v[1] });
            return;
          }
          // money=28: mua ngay trong phiên khi giá vừa vượt đỉnh 20 phiên (khớp ở đỉnh cũ hoặc giá mở cửa nếu mở cao hơn, trượt 0,2%) so với đợi cuối phiên, đợi mở cửa phiên sau. Từng lệnh, mỗi mã một lệnh một lúc, bán theo luật điểm hoặc giữ cố định.
          if (q.get('money') === '28') {
            const lv = {}; let L = 1; pn.days.forEach((d) => { let u = 0, n = 0, k = null; pn.at.get(d).forEach((r) => { k = k == null ? A.day(r.time) : k; if (Math.abs(r.f.r1) < 0.25) { u += r.f.r1; n++; } }); L *= 1 + (n ? u / n : 0); if (k != null) lv[k] = L; });
            const go = (pick, entry, hold) => { const o = []; for (const s of P.syms) { const b = bars[s], ex = P.S[s].ex; let i = 21; while (i < b.length - 5) { const m0 = pt.get(A.day(b[i].time)), r = m0 && m0.get(s); if (!r || r.time < opts.from || !pick(r)) { i++; continue; }
              let H = 0; for (let j = i - 19; j <= i; j++) H = Math.max(H, b[j].high); const k = i + 1, c = b[k], up = b[i].close * (1 + A.band(ex, c.time)) * 0.995; if (!(c.high > H) || !(c.open > 0) || !(H < up)) { i++; continue; }
              let e = 0, k0 = k; if (entry === 'cross') e = Math.max(c.open, H) * 1.002; else if (entry === 'close') { if (!(c.close > H)) { i++; continue; } e = c.close * 1.001; } else if (entry === 'open2') { if (!(c.close > H)) { i++; continue; } k0 = k + 1; if (b[k0].open >= c.close * (1 + A.band(ex, b[k0].time)) * 0.995) { i++; continue; } e = b[k0].open * 1.001; } else if (entry === 'fail') { if (c.close > H) { i++; continue; } e = Math.max(c.open, H) * 1.002; }
              if (entry !== 'open2' && e >= up) { i++; continue; }
              let out = 0; for (let j = k0; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) { out = -1; break; } if (j < k0 + 2) continue; if (hold) { if (j - k0 >= hold - 1) { out = j + 1; break; } continue; } const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s); if ((w && w.score < 70) || b[j].close < e * 0.93) { out = j + 1; break; } }
              if (out <= 0) { i = k0 + 2; continue; } const y = b[out].open * 0.999 * 0.9975 / (e * 1.0015) - 1, d0 = A.day(b[entry === 'close' ? k0 : k0 - 1].time); o.push([r.time, y, y - (lv[A.day(b[out].time)] / lv[d0] - 1 || 0), c.close > H ? 1 : 0]); i = out; } } return o; };
            const st = (l) => l.length ? l.length + ' ' + pc(mean(l.map((x) => x[1]))) + ' ' + pc(mean(l.map((x) => x[2]))) : '-', sp = (l) => st(l.filter((x) => x[0] < opts.cut)) + ' | ' + st(l.filter((x) => x[0] >= opts.cut));
            const near = (a, z, g) => (r) => r.score >= a && r.score < z && r.f.brk20 <= 0 && r.f.brk20 >= -(g || 0.03), PK = [['từ 80 điểm, cách đỉnh dưới 3%', near(80, 101)], ['từ 80 điểm, dưới 3%, ưu tiên từ 50', (r) => near(80, 101)(r) && !(r.prio < 50)], ['60 đến 79 điểm', near(60, 80)], ['dưới 50 điểm', near(0, 50)], ['từ 80 điểm, cách đỉnh dưới 1%', near(80, 101, 0.01)]];
            log('nhóm (điểm phiên trước) | cách mua | số lệnh, lãi TB sau phí, hơn rổ: 2014–2021 | từ 2022');
            for (const h of [0, 3, 5, 10]) for (const p of PK) { if (h && p !== PK[0] && p !== PK[3]) continue; for (const e of [['ngay khi vượt', 'cross'], ['cuối phiên nếu còn trên đỉnh', 'close'], ['mở cửa phiên sau', 'open2'], ['vượt rồi tụt lại', 'fail']]) { const l = go(p[1], e[1], h); log((h ? 'giữ ' + h + ' phiên, ' : '') + p[0] + ' | ' + e[0] + ' | ' + sp(l) + (e[1] === 'cross' ? ' | còn trên đỉnh cuối phiên ' + f1(100 * mean(l.map((x) => x[3])), 0) + '%' : '')); } await tick(); }
            return;
          }
          // money=23: nên chia vốn cho mấy mã. Mỗi dòng 24 lần bốc ngẫu nhiên: lãi mỗi năm TB (thấp…cao), số lần lỗ từ 2022, sụt sâu nhất TB (tệ nhất).
          if (q.get('money') === '23') {
            const buy = (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50;
            for (const n of [1, 2, 3, 5, 7, 10, 15, 20]) {
              const a = [], b2 = [], dd = []; for (let k = 1; k <= 24; k++) { const w = sim(EX, 0, 0, n, { can: buy, late: 2, ord: rnd(k) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); dd.push(parseFloat(w[1].split('DD')[1])); if (k % 4 === 0) await tick(); }
              const f = (l) => f1(mean(l)) + ' (' + f1(Math.min.apply(null, l)) + '…' + f1(Math.max.apply(null, l)) + ')'; log('nắm ' + n + ' mã | ' + f(a) + ' | ' + f(b2) + ' | lỗ ' + b2.filter((v) => v < 0).length + '/24 | sụt ' + f1(mean(dd)) + '% (' + f1(Math.max.apply(null, dd)) + '%)');
            }
            return;
          }
          // money=22: cùng luật điểm dưới 70, đổi mức cắt lỗ và thêm mức chốt lời (xét giá đóng cửa, bán mở cửa phiên sau).
          if (q.get('money') === '22') {
            const buy = (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50, sc = (c) => c.sc != null && c.sc < 70, ls = (x) => (c) => c.p < c.e * (1 - x), tp = (x) => (c) => c.p > c.e * (1 + x);
            const V = [['không cắt lỗ', () => false], ['lỗ 3%', ls(0.03)], ['lỗ 5%', ls(0.05)], ['lỗ 7%', ls(0.07)], ['lỗ 10%', ls(0.1)], ['lỗ 15%', ls(0.15)], ['lỗ 2 lần dao động ngày', (c) => c.atr && c.p < c.e * (1 - 2 * c.atr)], ['lỗ 3 lần dao động ngày', (c) => c.atr && c.p < c.e * (1 - 3 * c.atr)], ['lùi 7% từ đỉnh', (c) => c.p < c.top * 0.93], ['lùi 10% từ đỉnh', (c) => c.p < c.top * 0.9], ['lỗ 7%, chốt lời 6%', (c) => ls(0.07)(c) || tp(0.06)(c)], ['lỗ 3%, chốt lời 6%', (c) => ls(0.03)(c) || tp(0.06)(c)], ['lỗ 7%, chốt lời 10%', (c) => ls(0.07)(c) || tp(0.1)(c)], ['lỗ 7%, chốt lời 20%', (c) => ls(0.07)(c) || tp(0.2)(c)], ['lỗ 7%, chốt lời 40%', (c) => ls(0.07)(c) || tp(0.4)(c)]];
            for (const v of V) await run('điểm dưới 70 hoặc ' + v[0], buy, (c) => sc(c) || v[1](c), 10, { late: 2 });
            return;
          }
          // money=21: kết quả các điểm mua vừa rồi có cho biết lúc nào nên mua tiếp, lúc nào nên nghỉ không. Mỗi điểm mua là một lệnh riêng, bán theo luật; phiên d chỉ nhìn các lệnh đã bán xong trước d.
          if (q.get('money') === '21') {
            const buy = (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50, dl = [], di2 = {}, CL = []; pt.forEach((m, k) => dl.push(k)); dl.sort((x, y) => x - y); dl.forEach((k, i) => { di2[k] = i; CL.push([]); });
            for (const s of P.syms) { const b = bars[s]; let i = 0; while (i < b.length - 4) { const m0 = pt.get(A.day(b[i].time)), r = m0 && m0.get(s); if (!r || !buy(r) || !(b[i + 1].open > 0)) { i++; continue; } const e = b[i + 1].open; let out = 0; for (let j = i + 1; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) break; if (j < i + 3) continue; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s); if ((w && w.score < 70) || b[j].close < e * 0.93) { out = j + 1; break; } } if (!out) { i += 3; continue; } const k = di2[A.day(b[out].time)]; if (k != null) CL[k].push(b[out].open / e * 0.9945 - 1); i = out; } }
            const past = {}; for (const n of [20, 40, 60]) { past[n] = {}; dl.forEach((k, i) => { let u = 0, c = 0, w = 0; for (let j = Math.max(0, i - n); j < i; j++) CL[j].forEach((v) => { u += v; c++; if (v > 0) w++; }); past[n][k] = c >= 5 ? [u / c, w / c] : null; }); }
            const g = (n, f) => (r) => { if (!buy(r)) return false; const v = past[n][A.day(r.time)]; return !!v && f(v); };
            await run('mua mọi lúc', buy, EX, 10, { late: 2 });
            for (const n of [20, 40, 60]) for (const v of [['lãi TB trên 0', (x) => x[0] > 0], ['lãi TB dưới 0', (x) => x[0] <= 0], ['lãi TB dưới −3%', (x) => x[0] <= -0.03]]) await run(n + ' phiên trước ' + v[0], g(n, v[1]), EX, 10, { late: 2 });
            return;
          }
          // money=19: đang nắm một điểm mua thì điểm và lãi lỗ hiện tại báo trước việc chạm luật bán ra sao: tỷ lệ chạm trong 1, 3, 5 phiên và lãi còn lại từ giờ tới lúc bán.
          if (q.get('money') === '19') {
            const C = {}, put = (k, z, d, y) => { const c = (C[k] = C[k] || [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]])[z]; c[0]++; [1, 3, 5].forEach((n, i) => { if (d <= n) c[i + 1]++; }); c[4] += y; }; let c19 = 0;
            for (const s of P.syms) {
              const b = bars[s]; let i = 0;
              while (i < b.length - 4) {
                const pm0 = pt.get(A.day(b[i].time)), r = pm0 && pm0.get(s); if (!r || r.time < opts.from || !(r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) || !(b[i + 1].open > 0)) { i++; continue; }
                const e = b[i + 1].open, D = []; let out = 0;
                for (let j = i + 1; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) break; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s), g = b[j].close / e - 1; if (j >= i + 3 && ((w && w.score < 70) || g < -0.07)) { out = j; break; } if (j >= i + 2 && w) D.push([j, w.score, g, w.prev]); }
                if (!out) { i = i + 3; continue; }
                D.forEach((x) => { const z = b[x[0]].time >= opts.cut ? 1 : 0, d = out - x[0], y = b[out + 1].open / b[x[0]].close - 1, sc = x[1] < 70 ? 'dưới 70 (chưa bán được)' : x[1] < 75 ? '70–74' : x[1] < 80 ? '75–79' : x[1] < 90 ? '80–89' : 'từ 90', pl = x[2] < -0.05 ? 'lỗ trên 5%' : x[2] < -0.03 ? 'lỗ 3–5%' : x[2] < 0.03 ? 'quanh giá vốn' : x[2] < 0.1 ? 'lãi 3–10%' : 'lãi trên 10%';
                  put('điểm ' + sc, z, d, y); put(pl, z, d, y); if (x[1] >= 70 && x[1] < 75) put('điểm 70–74, ' + pl, z, d, y); if (x[1] >= 80 && x[2] < -0.05) put('điểm từ 80, lỗ trên 5%', z, d, y); if (x[3] != null && x[1] >= 70 && x[3] - x[1] >= 10) put('điểm vừa giảm từ 10 trong một phiên, còn từ 70', z, d, y); put('mọi ngày nắm', z, d, y); });
                i = out + 1;
              }
              if (++c19 % 30 === 0) await tick();
            }
            log('đang nắm | số ngày, chạm luật bán trong 1, 3, 5 phiên, lãi còn lại tới lúc bán (2014–2021) | (từ 2022)');
            Object.keys(C).sort().forEach((k) => log(k + ' | ' + C[k].map((c) => c[0] + ' ' + [1, 2, 3].map((i) => Math.round(c[i] / (c[0] || 1) * 100) + '%').join(' ') + ' ' + pc(c[4] / (c[0] || 1))).join(' | ')));
            return;
          }
          // money=18: trong các mã không thuộc nhóm để sau (điểm mua hoặc chờ vượt đỉnh), thêm một điều kiện nữa có tách được mã đáng xem nhất không. Mỗi dòng: nhóm đạt || nhóm không đạt || số năm nhóm đạt hơn.
          if (q.get('money') === '18') {
            const bt = VST.backtest, ids = ['vcp', 'maCross', 'cmf', 'aroon', 'pocketPivot', 'calmHigh', 'keltner', 'supertrend', 'breakout', 'highTight'], CN = {}; let c18 = 0;
            for (const s of P.syms) { const m = CN[s] = new Uint8Array(bars[s].length); ids.forEach((id) => { let sg; try { sg = bt.STRATEGIES[id].signals(bars[s], bt.defaultParams(id), { index: P.index }); } catch (e) { return; } for (let i = 26; i < bars[s].length; i++) if (sg.entry[i] || sg.entry[i - 1] || sg.entry[i - 2]) m[i]++; }); if (++c18 % 20 === 0) await tick(); }
            const buy = (r) => r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80), base = [['điểm mua', (r) => buy(r) && r.prio >= 50], ['điểm mua và chờ vượt đỉnh', (r) => (buy(r) || r.kind === 'near') && r.prio >= 50]];
            const V = [['từ 1 chiến lược cùng báo', (r) => CN[r.symbol][r.i] >= 1], ['từ 2 chiến lược cùng báo', (r) => CN[r.symbol][r.i] >= 2], ['điểm từ 90', (r) => r.score >= 90], ['ưu tiên từ 65', (r) => r.prio >= 65], ['cách đỉnh 1 năm dưới 5%', (r) => r.f.hi250 >= 0.95], ['KL 5 phiên trên TB', (r) => r.f.vr5 >= 1], ['GTGD từ 20 tỷ', (r) => r.f.avgValue >= 2e10], ['VN-Index trên MA100', (r) => ma[A.day(r.time)] !== false]];
            for (const z of base) for (const c of V) {
              const res = [0, 1].map((no) => { const a = [], b2 = [], Y = {}; for (let k = 1; k <= 8; k++) { const w = sim(EX, 0, 0, 10, { can: (r) => z[1](r) && !!c[1](r) === !no, late: 2, ord: rnd(k) }).split(' | '); a.push(parseFloat(w[0])); b2.push(parseFloat(w[1])); w[3].split(' ').forEach((x) => { const m = x.split(':'); (Y[m[0]] = Y[m[0]] || []).push(Number(m[1])); }); } return { a: a, b: b2, Y: Y }; });
              const f = (l) => f1(mean(l)) + ' (' + f1(Math.min.apply(null, l)) + '…' + f1(Math.max.apply(null, l)) + ')', ys = Object.keys(res[0].Y).filter((y) => res[1].Y[y]), won = ys.filter((y) => mean(res[0].Y[y]) > mean(res[1].Y[y]));
              log(z[0] + ', ' + c[0] + ' | ' + f(res[0].a) + ' | ' + f(res[0].b) + ' || ' + f(res[1].a) + ' | ' + f(res[1].b) + ' || ' + won.length + '/' + ys.length); await tick();
            }
            return;
          }
          // money=13: từng tiêu chí của Mua gì ngày mai, mã từ 50 / 80 điểm (tab chỉ hiện từ T.P.minEdge), bán theo luật điểm; thêm: bỏ mã ưu tiên dưới 50.
          if (q.get('money') === '13') {
            const TM = VST.tomorrow, HT = {}, LO = 50; let c13 = 0;
            for (const s of P.syms) { const x = P.S[s]; for (let i = 130; i < x.bars.length; i++) { if (!x.ok[i] || x.bars[i].time < opts.from) continue; const d = pt.get(A.day(x.bars[i].time)), r = d && d.get(s); if (!r || r.score < LO) continue; TM.evaluate(x.bars, i, x.ex).forEach((v) => { (HT[v.id] = HT[v.id] || new Set()).add(s + r.time); }); } if (++c13 % 20 === 0) await tick(); }
            for (const st of TM.SETUPS || TM.GROUPS.filter((g) => !g.edge)) { const h = HT[st.id]; if (!h) { log(st.label + ' | không có'); continue; } const f = (lo, hi, pr) => (r) => r.score >= lo && r.score < hi && h.has(r.symbol + r.time) && !(r.prio < pr); await run(st.label + ', từ 80 điểm', f(80, 101, 0), EX, 10, { late: 2 }); await run(st.label + ', từ 80 điểm, ưu tiên từ 50', f(80, 101, 50), EX, 10, { late: 2 }); await run(st.label + ', ' + LO + '–79 điểm', f(LO, 80, 0), EX, 10, { late: 2 }); }
            return;
          }
          // money=14: mỗi điểm mua là một lệnh riêng (được chồng nhau), chia theo tình huống của mã: báo lần đầu hay báo lại, mới bán lỗ xong, đang nắm mà báo tiếp (mua thêm khi lãi, bình quân khi lỗ).
          if (q.get('money') === '14' || q.get('money') === '15') {
            const S14 = {}, TG = {}, G14 = {}, put = (k, t, y, m) => { (G14[k] = G14[k] || []).push([t, y, m]); }; let lv = 1; const ix = {}; // ix: chỉ số rổ theo phiên
            pn.days.forEach((d) => { let u = 0, n = 0, k = null; pn.at.get(d).forEach((r) => { k = k == null ? A.day(r.time) : k; if (Math.abs(r.f.r1) < 0.25) { u += r.f.r1; n++; } }); lv *= 1 + (n ? u / n : 0); if (k != null) ix[k] = lv; });
            const one = (s, i) => { const b = bars[s]; if (i + 3 >= b.length || !(b[i + 1].open > 0) || b[i + 1].open >= b[i].close * (1 + A.band(P.S[s].ex, b[i + 1].time)) * 0.995) return null; const e = b[i + 1].open; for (let j = i + 3; j < b.length - 1; j++) { if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return null; const pm = pt.get(A.day(b[j].time)), w = pm && pm.get(s); if ((w && w.score < 70) || b[j].close < e * 0.93) { const a0 = ix[A.day(b[i + 1].time)], a1 = ix[A.day(b[j + 1].time)]; return { i: i, e: e, out: j + 1, y: b[j + 1].open / e * 0.999 * 0.9975 / 1.0025 - 1, m: a0 && a1 ? a1 / a0 - 1 : 0 }; } } return null; };
            pn.days.forEach((d) => pn.at.get(d).forEach((r) => { if (r.time < opts.from || !(r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80))) return; const s = r.symbol, i = r.i, z = S14[s] || (S14[s] = { last: -999, run: 0, pos: null, sold: null }), x = one(s, i); if (z.pos && z.pos.out <= i) { z.sold = z.pos; z.pos = null; }
              const gapN = i - z.last; z.run = gapN === 1 ? z.run + 1 : 1; z.last = i; TG[s + r.time] = { run: z.run, gap: gapN, g: z.pos ? bars[s][i].close / z.pos.e - 1 : null }; if (!x) return; const t = r.time, c = bars[s][i].close; put('tất cả', t, x.y, x.m);
              put(gapN > 60 ? 'lần đầu sau hơn 60 phiên' : gapN > 20 ? 'lần đầu sau 21–60 phiên' : gapN > 1 ? 'báo lại sau 2–20 phiên' : 'phiên thứ ' + (z.run > 4 ? '5 trở đi' : z.run) + ' liên tiếp', t, x.y, x.m);
              if (z.pos) { const g = c / z.pos.e - 1; put(g > 0.1 ? 'đang nắm, lãi trên 10%' : g > 0.03 ? 'đang nắm, lãi 3–10%' : g > -0.03 ? 'đang nắm, quanh giá vốn' : 'đang nắm, lỗ 3–7%', t, x.y, x.m); }
              else { if (z.sold && i - z.sold.out <= 10) put(z.sold.y < 0 ? 'vừa bán lỗ trong 10 phiên' : 'vừa bán lãi trong 10 phiên', t, x.y, x.m); else if (z.sold && i - z.sold.out <= 40) put(z.sold.y < 0 ? 'bán lỗ 11–40 phiên trước' : 'bán lãi 11–40 phiên trước', t, x.y, x.m); else put('chưa nắm, không mới bán', t, x.y, x.m); z.pos = x; } }));
            // money=15: cả danh mục, chỉ nhận điểm mua theo tình huống (nhìn được ngay ở phiên báo).
            if (q.get('money') === '15') {
              const is = (f) => (r) => { const t = TG[r.symbol + r.time]; return !!t && f(t, r); }, V = [['mọi điểm mua', () => true], ['báo từ phiên thứ 5 liên tiếp', (t) => t.run >= 5], ['báo phiên 1–4', (t) => t.run < 5], ['báo lần đầu sau hơn 20 phiên', (t) => t.gap > 20], ['đã lãi trên 10% từ điểm mua đầu', (t) => t.g > 0.1], ['đã lãi 3–10% từ điểm mua đầu', (t) => t.g > 0.03 && t.g <= 0.1], ['đã lãi trên 3% từ điểm mua đầu', (t) => t.g > 0.03], ['chưa lãi quá 3% hoặc mới báo', (t) => t.g == null || t.g <= 0.03], ['đang dưới điểm mua đầu hơn 3%', (t) => t.g != null && t.g < -0.03], ['lãi trên 3% và ưu tiên từ 50', (t, r) => t.g > 0.03 && r.prio >= 50], ['chưa lãi quá 3% và ưu tiên từ 50', (t, r) => (t.g == null || t.g <= 0.03) && r.prio >= 50], ['chưa lãi quá 3% và ưu tiên dưới 50', (t, r) => (t.g == null || t.g <= 0.03) && r.prio < 50], ['lãi trên 3% và ưu tiên dưới 50', (t, r) => t.g > 0.03 && r.prio < 50]];
              for (const v of V) await run(v[0], is(v[1]), EX, 10, { late: 2 }); return;
            }
            const av = (l, z, k) => { const m = l.filter((x) => (x[0] >= opts.cut) === z).map((x) => x[1] - (k ? x[2] : 0)); return m.length ? mean(m) : 0; };
            log('tình huống: số lệnh, lãi TB mỗi lệnh sau phí, hơn rổ | từ 2022: số lệnh, lãi, hơn rổ | số năm hơn mức của tất cả'); const all = {}; G14['tất cả'].forEach((x) => { const y = yr0(Math.floor(x[0] / 86400)); (all[y] = all[y] || []).push(x[1]); });
            Object.keys(G14).forEach((k) => { const l = G14[k], n2 = l.filter((x) => x[0] >= opts.cut).length, Y = {}; l.forEach((x) => { const y = yr0(Math.floor(x[0] / 86400)); (Y[y] = Y[y] || []).push(x[1]); }); const ys = Object.keys(Y).filter((y) => Y[y].length >= 5); log(k + ' | ' + (l.length - n2) + ' ' + pc(av(l, false)) + ' ' + pc(av(l, false, 1)) + ' | ' + n2 + ' ' + pc(av(l, true)) + ' ' + pc(av(l, true, 1)) + ' | ' + ys.filter((y) => mean(Y[y]) > mean(all[y])).length + '/' + ys.length); }); return;
          }
          // money=5: phiên sau mở cửa cao bao nhiêu thì thôi mua.
          if (q.get('money') === '5') {
            for (const k of [['Kiểm lại', (r) => r.kind === 'retest'], ['Kiểm lại, bỏ Để sau', (r) => r.kind === 'retest' && r.prio >= 50], ['cả hai điểm mua, bỏ Để sau', (r) => (r.kind === 'retest' || (r.f.brk20 > 0 && r.score >= 80)) && r.prio >= 50], ['vượt đỉnh từ 80', (r) => r.f.brk20 > 0 && r.score >= 80]]) for (const g of [['mua mọi mức mở cửa', {}], ['bỏ nếu mở cao hơn 0,5%', { gap: 0.005 }], ['bỏ nếu mở cao hơn 1%', { gap: 0.01 }], ['bỏ nếu mở cao hơn 2%', { gap: 0.02 }], ['chỉ mua khi mở cao hơn 0,5%', { gapMin: 0.005 }], ['chỉ mua khi mở cao hơn 1%', { gapMin: 0.01 }]]) await run(k[0] + ', ' + g[0], k[1], EX, 10, g[1]);
            return;
          }
          if (!G) {
            const bk = (r) => r.f.brk20 > 0 && r.score >= 80, H = [['vượt đỉnh, điểm từ 70', (r) => r.f.brk20 > 0 && r.score >= 70], ['vượt đỉnh, điểm từ 75', (r) => r.f.brk20 > 0 && r.score >= 75], ['vượt đỉnh, điểm từ 80', bk], ['vượt đỉnh, điểm từ 85', (r) => r.f.brk20 > 0 && r.score >= 85], ['vượt đỉnh, điểm từ 90', (r) => r.f.brk20 > 0 && r.score >= 90], ['vượt đỉnh, điểm dưới 70', (r) => r.f.brk20 > 0 && r.score < 70],
              ['từ 80, phiên trước cũng từ 80', (r) => bk(r) && r.prev >= 80], ['từ 80, phiên trước dưới 80', (r) => bk(r) && r.prev != null && r.prev < 80], ['từ 80, KL trên 1,5 lần', (r) => bk(r) && r.f.vr1 >= 1.5], ['từ 80, KL dưới 1,5 lần', (r) => bk(r) && r.f.vr1 < 1.5], ['từ 80, phiên tăng trên 3%', (r) => bk(r) && r.f.r1 >= 0.03], ['từ 80, phiên tăng dưới 3%', (r) => bk(r) && r.f.r1 < 0.03], ['từ 80, đang ở đỉnh 1 năm', (r) => bk(r) && r.f.hi250 >= 0.97], ['từ 80, còn dưới đỉnh 1 năm 3% trở lên', (r) => bk(r) && r.f.hi250 < 0.97],
              ['gộp: vượt đỉnh hoặc Kiểm lại', (r) => bk(r) || r.kind === 'retest']];
            for (const g of H) await run(g[0], g[1], EX);
            for (const n of [5, 7, 15, 20]) { await run('vượt đỉnh từ 80, nắm ' + n, bk, EX, n); await run('Kiểm lại, nắm ' + n, (r) => r.kind === 'retest', EX, n); }
            return;
          }
          for (const g of G) await run(g[0], g[1], EX);
          await run('mọi mã đủ thanh khoản, lỗ 7% hoặc giữ 33 phiên', () => true, CTL); await run('từ 80 điểm, lỗ 7% hoặc giữ 33 phiên', (r) => r.score >= 80, CTL); await run('Kiểm lại, lỗ 7% hoặc giữ 33 phiên', (r) => r.kind === 'retest', CTL);
          return;
        }
        const T = [['mốc: Kiểm lại, 10 mã đều nhau', {}], ['Kiểm lại + Vượt đỉnh từ nền êm', { can: (r) => r.kind === 'retest' || ((r.kind === 'brk' || r.kind === 'base') && r.prev >= 80) }], ['mọi mã từ 80 điểm', { can: (r) => r.score >= 80 }], ['mọi mã từ 95 điểm', { can: (r) => r.score >= 95 }], ['Kiểm lại, điểm từ 90', { can: (r) => r.kind === 'retest' && r.score >= 90 }],
          ['tối đa 2 mã một ngành', { sec: 2 }], ['tối đa 3 mã một ngành', { sec: 3 }], ['tỷ trọng ngược dao động', { wt: (r) => Math.max(0.5, Math.min(1.5, 0.025 / (r.f.atr || 0.02))) }],
          ['nghỉ mua khi VN-Index dưới MA50', { mk: (d) => (m50i[d] === false ? 0 : 1) }], ['nghỉ mua khi dưới MA100', { mk: (d) => (ma[d] === false ? 0 : 1) }], ['nghỉ mua khi dưới MA200', { mk: (d) => (m200[d] === false ? 0 : 1) }], ['nửa tỷ trọng khi dưới MA100', { mk: (d) => (ma[d] === false ? 0.5 : 1) }], ['nửa tỷ trọng khi dưới MA200', { mk: (d) => (m200[d] === false ? 0.5 : 1) }],
          ['nghỉ mua khi dưới 40% mã tăng 10 phiên', { mk: (d) => (br[d] < 0.4 ? 0 : 1) }], ['nghỉ mua khi trên 70% mã tăng 10 phiên', { mk: (d) => (br[d] > 0.7 ? 0 : 1) }]];
        for (const v of T) { log(v[0] + ' | ' + sim(EX, 0, 0, 10, v[1])); await tick(); }
        for (let k = 1; k <= 8; k++) { log('chọn ngẫu nhiên lần ' + k + ' | ' + sim(EX, 0, 0, 10, { ord: rnd(k) })); await tick(); }
        return;
      }
      for (const n of ['giữ 10 phiên', 'giữ 20 phiên', 'giữ 40 phiên', 'điểm dưới 80', 'điểm dưới 50', 'điểm dưới 20', 'thủng MA50', 'lỗ 7% hoặc giữ 40', 'điểm dưới 50 hoặc lỗ 7%']) for (const f of [0, 1]) { log(n + (f ? ', không mua mới khi VN-Index dưới MA100' : '') + ' | ' + sim(X[n], f)); await tick(); }
      for (const f of [0, 1]) { log('mua mọi mã từ 90 điểm, bán dưới 50' + (f ? ', có lọc MA100' : '') + ' | ' + sim(X['điểm dưới 50'], f, 90)); await tick(); }
      return;
    }
    const names = Object.keys(X), R = {}; names.forEach((n) => { R[n] = []; }); const cache = {}; let c = 0;
    const scoreAt = (s, t) => { const m = pn.at.get(E.vnDay(t)), r = m && m.get(s); return r ? r.score : null; };
    for (const d of pn.days) {
      for (const r of pn.at.get(d).values()) {
        if (r.kind !== kind || r.time < opts.from) continue; const x = P.S[r.symbol], b = x.bars, k = r.i + 1; if (k + 3 >= b.length || b[k].open >= b[k - 1].close * (1 + A.band(x.ex, b[k].time)) * 0.995) continue;
        const z = cache[r.symbol] || (cache[r.symbol] = { m20: sma(b, 20), m50: sma(b, 50) }), left = new Set(names), o = P.O.get(A.day(b[k].time)); if (!o) continue; let top = b[k].open, bad = false;
        for (let j = k; j < b.length - 1 && left.size && j - k < MAX; j++) {
          if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) { bad = true; break; } top = Math.max(top, b[j].close);
          let lo = Infinity; for (let u = Math.max(0, j - 10); u < j; u++) lo = Math.min(lo, b[u].close);
          const st = { h: j - k + 1, p: b[j].close, e: b[k].open, top: top, m20: z.m20[j], m50: z.m50[j], lo10: lo, sc: scoreAt(r.symbol, b[j].time) };
          left.forEach((n) => { if (j < k + 2) return; if (!X[n](st) && j - k < MAX - 1) return; const m = j + 1, e2 = P.O.get(A.day(b[m].time)); left.delete(n); if (!e2) return; const g = b[m].open / b[k].open - 1; R[n].push([b[k].time, g - (e2 / o - 1), g - 0.006, m - k]); });
        }
        if (bad) continue;
      }
      if (++c % 100 === 0) await tick();
    }
    const yr = (l) => { const o = {}; l.forEach((v) => { const y = new Date(v[0] * 1000).getUTCFullYear(); (o[y] = o[y] || []).push(v[1]); }); const w = Object.keys(o); return w.filter((y) => mean(o[y]) > 0).length + '/' + w.length; };
    log('cách bán: số lệnh, thắng, lãi thật TB, hơn mức chung, giữ TB (phiên), hơn mức chung mỗi 10 phiên giữ | từ 2022 | số năm hơn mức chung');
    names.forEach((n) => { const f = (l) => (l.length ? l.length + ' ' + Math.round(l.filter((v) => v[2] > 0).length / l.length * 100) + '% ' + pc(mean(l.map((v) => v[2]))) + ' a' + pc(mean(l.map((v) => v[1]))) + ' g' + f1(mean(l.map((v) => v[3]))) + ' /' + pc(mean(l.map((v) => v[1])) / mean(l.map((v) => v[3])) * 10) : '0'); log(n + ' | ' + f(R[n].filter((v) => v[0] < opts.cut)) + ' | ' + f(R[n].filter((v) => v[0] >= opts.cut)) + ' | ' + yr(R[n])); });
  };
  A.scoreOf = scoreOf;
})(typeof window !== 'undefined' ? window : globalThis);
