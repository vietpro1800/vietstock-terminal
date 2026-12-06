// Tác động của từng mã lên chỉ số (thẻ "Tác động chỉ số" ở trang Tổng quan). Hàm thuần, không DOM, không mạng; chạy được trong Node.
//
// VN-Index: chỉ số vốn hóa toàn bộ (không điều chỉnh tự do chuyển nhượng, không giới hạn tỷ trọng):
//   VNINDEX = Σ(P × Q) / Hệ số chia, với Hệ số chia = Σ(P_tc × Q) / VNINDEX_tc (P_tc = giá tham chiếu).
//   → điểm tác động của mã i = VNINDEX_tc × (P_i − P_tc,i) × Q_i / Σ_j (P_tc,j × Q_j)   (j = mọi cổ phiếu HOSE).
//   Q = số cổ phiếu (vnstock-js ratios.json, theo quý; là số lưu hành nên lệch nhẹ với số niêm yết Sở dùng).
//   Tổng điểm của mọi mã = mức thay đổi của chỉ số (trừ phần mã thiếu số cổ phiếu).
//
// VN30: VN30 = Σ(P × Q × f × c) / Hệ số chia (f = tỷ lệ tự do chuyển nhượng làm tròn, c = hệ số giới hạn tỷ trọng; HOSE công bố
//   mỗi kỳ xét lại). Giữa hai kỳ, w_i = Q_i × f_i × c_i / Hệ số chia gần như không đổi → điểm tác động = w_i × (P_i − P_tc,i).
//   Không có nguồn API cho f, c → fitWeights ước lượng w từ lịch sử: ΔVN30_t ≈ Σ w_i × ΔP_i,t qua N phiên gần nhất,
//   bình phương tối thiểu có ràng buộc (ridge) kéo về trọng số tiên nghiệm theo vốn hóa giới hạn `cap` (10%), w ≥ 0.
//   Trả kèm R² để biết mức khớp; giá chưa điều chỉnh nên phiên giao dịch không hưởng quyền làm sai số tăng nhẹ.
(function (root) {
  const VST = root.VST = root.VST || {};

  // rows: [{ symbol, ref, price }] (nghìn đồng; price null = chưa giao dịch → 0 điểm). shares: { mã → số CP }.
  // indexRef: điểm chỉ số tham chiếu. → { list: [{ symbol, pct, points }], total, denom, missing: [mã thiếu số CP] }
  function vnindex(rows, shares, indexRef) {
    let denom = 0;
    const missing = [];
    (rows || []).forEach(function (r) {
      const q = shares && shares[r.symbol];
      if (!(r.ref > 0)) return;
      if (q > 0) denom += r.ref * q; else missing.push(r.symbol);
    });
    const list = [];
    let total = 0;
    if (denom > 0 && indexRef > 0) {
      rows.forEach(function (r) {
        const q = shares[r.symbol];
        if (!(q > 0) || !(r.ref > 0) || !(r.price > 0)) return;
        const points = indexRef * (r.price - r.ref) * q / denom;
        total += points;
        list.push({ symbol: r.symbol, pct: (r.price - r.ref) / r.ref, points: points });
      });
    }
    return { list: list, total: total, denom: denom, missing: missing };
  }

  // Điểm tác động theo trọng số w (điểm chỉ số / 1 nghìn đồng thay đổi giá). → { list, total }
  function weighted(rows, weights) {
    const list = [];
    let total = 0;
    (rows || []).forEach(function (r) {
      const w = weights && weights[r.symbol];
      if (!(w >= 0) || !(r.ref > 0) || !(r.price > 0)) return;
      const points = w * (r.price - r.ref);
      total += points;
      list.push({ symbol: r.symbol, pct: (r.price - r.ref) / r.ref, points: points });
    });
    return { list: list, total: total };
  }

  // Top n mã kéo lên / kéo xuống (theo điểm). Cùng điểm thì theo mã A→Z.
  function top(list, n) {
    const by = (dir) => (list || []).filter((x) => dir * x.points > 1e-9)
      .sort((a, b) => dir * (b.points - a.points) || (a.symbol < b.symbol ? -1 : 1)).slice(0, n || 5);
    return { up: by(1), down: by(-1) };
  }

  // Tỷ trọng theo vốn hóa có giới hạn: mã vượt cap bị cắt về cap, phần dư chia lại theo tỷ lệ cho các mã còn lại.
  // caps: { mã → vốn hóa } → { mã → tỷ trọng (tổng 1) }.
  function capWeights(caps, cap) {
    const syms = Object.keys(caps || {}).filter((s) => caps[s] > 0);
    const out = {};
    if (!syms.length) return out;
    cap = cap > 0 && cap * syms.length >= 1 ? cap : 1;
    const fixed = {};
    for (let iter = 0; iter < syms.length; iter++) {
      const free = syms.filter((s) => !fixed[s]);
      const left = 1 - Object.keys(fixed).length * cap;
      const sum = free.reduce((a, s) => a + caps[s], 0);
      let changed = false;
      free.forEach(function (s) {
        out[s] = sum > 0 ? left * caps[s] / sum : 0;
        if (out[s] > cap + 1e-12) { fixed[s] = true; changed = true; }
      });
      Object.keys(fixed).forEach((s) => { out[s] = cap; });
      if (!changed) break;
    }
    return out;
  }

  // Ước lượng w cho chỉ số có trọng số điều chỉnh (VN30) từ nến ngày.
  // indexBars: nến chỉ số; barsBy: { mã → nến }; symbols: rổ hiện tại; opts: { days, lambda, cap, shares: { mã → số CP } }.
  // → { weights: { mã → w }, r2, days } hoặc null nếu thiếu dữ liệu.
  function fitWeights(indexBars, barsBy, symbols, opts) {
    opts = opts || {};
    const days = opts.days || 40, lambda = opts.lambda != null ? opts.lambda : 0.3;
    if (!Array.isArray(indexBars) || indexBars.length < 10 || !symbols || !symbols.length) return null;
    const syms = symbols.filter((s) => Array.isArray(barsBy[s]) && barsBy[s].length);
    if (syms.length < symbols.length * 0.8) return null;
    const ix = indexBars.slice(-(days + 1));
    const times = ix.map((b) => b.time);
    // Giá đóng cửa của mã tại từng phiên của chỉ số (phiên mã không giao dịch → lấy giá gần nhất trước đó).
    const px = syms.map(function (s) {
      const bars = barsBy[s];
      const out = [];
      let j = 0, last = null;
      times.forEach(function (t) {
        while (j < bars.length && bars[j].time <= t + 43200) { last = bars[j].close; j++; }
        out.push(last);
      });
      return out;
    });
    const T = times.length - 1, n = syms.length;
    const rowsX = [], y = [];
    for (let t = 1; t <= T; t++) {
      if (px.some((p) => p[t] == null || p[t - 1] == null)) continue;
      rowsX.push(px.map((p) => p[t] - p[t - 1]));
      y.push(ix[t].close - ix[t - 1].close);
    }
    if (rowsX.length < Math.min(10, days / 2)) return null;
    const m = rowsX.length;
    // Tiên nghiệm: tỷ trọng vốn hóa có giới hạn, quy ra điểm / nghìn đồng tại phiên cuối.
    const lastI = ix[ix.length - 1].close;
    const caps = {};
    syms.forEach(function (s, i) {
      const q = opts.shares && opts.shares[s];
      const p = px[i][px[i].length - 1];
      if (q > 0 && p > 0) caps[s] = q * p;
    });
    const omega = capWeights(caps, opts.cap || 0.1);
    const known = Object.keys(omega);
    const fallback = known.length ? Math.min.apply(null, known.map((s) => omega[s])) : 1 / n;
    const w0 = syms.map(function (s, i) {
      const p = px[i][px[i].length - 1];
      return p > 0 ? (omega[s] != null ? omega[s] : fallback) * lastI / p : 0;
    });
    // Độ lớn biến động từng mã để phạt cùng thang điểm.
    const scale = syms.map(function (s, i) {
      let ss = 0;
      rowsX.forEach((r) => { ss += r[i] * r[i]; });
      return ss / m || 1e-9;
    });
    const zero = {};
    let w = null;
    for (let iter = 0; iter <= n; iter++) {
      const idx = [];
      for (let i = 0; i < n; i++) if (!zero[i]) idx.push(i);
      const k = idx.length;
      const A = [], b = [];
      for (let a = 0; a < k; a++) {
        A.push(new Array(k).fill(0));
        let s = 0;
        for (let r = 0; r < m; r++) s += rowsX[r][idx[a]] * y[r];
        const pen = lambda * m * scale[idx[a]];
        b.push(s + pen * w0[idx[a]]);
        for (let c = 0; c < k; c++) {
          let v = 0;
          for (let r = 0; r < m; r++) v += rowsX[r][idx[a]] * rowsX[r][idx[c]];
          A[a][c] = v + (a === c ? pen : 0);
        }
      }
      const sol = solve(A, b);
      if (!sol) return null;
      w = new Array(n).fill(0);
      idx.forEach((i, a) => { w[i] = sol[a]; });
      let neg = false;
      idx.forEach(function (i) { if (w[i] < 0) { zero[i] = true; neg = true; } });
      if (!neg) break;
    }
    w = w.map((v) => Math.max(0, v));
    let ssr = 0, sst = 0;
    const ym = y.reduce((a, v) => a + v, 0) / m;
    for (let r = 0; r < m; r++) {
      let f = 0;
      for (let i = 0; i < n; i++) f += w[i] * rowsX[r][i];
      ssr += (y[r] - f) * (y[r] - f);
      sst += (y[r] - ym) * (y[r] - ym);
    }
    const weights = {};
    syms.forEach((s, i) => { weights[s] = w[i]; });
    return { weights: weights, r2: sst > 0 ? 1 - ssr / sst : null, days: m };
  }

  // Giải hệ tuyến tính A x = b (khử Gauss, chọn phần tử trội). Suy biến → null.
  function solve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.slice().concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      const tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        if (!f) continue;
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[n] / row[i]);
  }

  VST.impact = { vnindex: vnindex, weighted: weighted, top: top, capWeights: capWeights, fitWeights: fitWeights, solve: solve };
})(typeof window !== 'undefined' ? window : globalThis);
