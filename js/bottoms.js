// Đáy lớn của VN-Index và thứ tự các nhóm ngành tạo đáy (VST.bottoms) — hàm thuần, chạy được trong Node. Giao diện: js/lab-bottom.js.
//   find(closes, fall, rise)      → các đáy: chỉ số giảm ≥ fall từ đỉnh trước, rồi tăng ≥ rise từ đáy; đợt cuối chưa tăng đủ thì confirmed = false.
//   groups(universe, detail)      → [{ id, name, symbols }] ngành ICB cấp 2, hoặc nhóm nhỏ hơn (cấp 3); symbolsOf = mã cần tải giá.
//   align(days, rec)              → giá và phiên có khớp lệnh theo lịch VN-Index; member(a) → lợi suất log từng phiên của mã đủ thanh khoản.
//   backfill(days, px, list)      → VN-Index ước tính cho các năm nguồn không có (vốn hóa mã HOSE), kèm độ khớp với chỉ số thật.
//   groupIndex(members, n)        → chỉ số nhóm: mọi mã nặng như nhau, trung bình nhân (nối lợi suất log), kèm số mã mỗi phiên.
//   episode(px, gr, ep)           → thứ tự các nhóm ở một đáy; symbolsAt(...) → thứ tự từng mã trong nhóm; summary(list) → gộp nhiều đáy.
//   after(gr, px, ep, n)          → hiệu suất từng nhóm sau đáy, mốc 0 chung là ngày VN-Index tạo đáy; ranking(a, N) → xếp nhóm ở T+N; afterSummary(list, N) → gộp nhiều đáy.
// Vì sao trung bình nhân: trung bình cộng lợi suất ngày bị các mã giật lên xuống đẩy chỉ số tăng dần, làm đáy tính ra sớm hơn thật.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const P = {
    maxMove: 0.16,   // biến động ngày lớn hơn mọi biên độ sàn: do chia tách chưa điều chỉnh, bỏ qua
    active: 20, minTraded: 15, // mã được tính khi có khớp lệnh ≥ 15 trong 20 phiên gần nhất
    minMembers: 3,   // nhóm cần ít nhất chừng này mã trong suốt đợt giảm
    after: 60,       // tìm đáy của nhóm từ đỉnh VN-Index tới 60 phiên sau đáy VN-Index
    minFall: 0.08,   // nhóm giảm ít hơn thì coi là không giảm theo
    same: 2,         // lệch ≤ 2 phiên coi là cùng lúc
    minGroups: 6,    // ít nhóm hơn thì không xếp thứ tự
  };
  const STEPS = [5, 10, 20, 60, 120, 250]; // các mốc T+N

  // closes: mảng giá đóng cửa. → [{ peak, low, next, fall, rise, confirmed }] (vị trí phiên; next = đỉnh sau đó, hoặc phiên cuối).
  function find(closes, fall, rise) {
    const out = [];
    let peak = 0, low = -1;
    for (let i = 1; i < closes.length; i++) {
      const c = closes[i];
      if (low < 0) {
        if (c > closes[peak]) peak = i;
        else if (c <= closes[peak] * (1 - fall) * (1 + 1e-9)) low = i;
      } else if (c < closes[low]) low = i;
      else if (c >= closes[low] * (1 + rise) * (1 - 1e-9)) {
        out.push({ peak: peak, low: low, next: i, confirmed: true });
        peak = i; low = -1;
      }
      if (low < 0 && out.length) out[out.length - 1].next = peak;
    }
    if (low >= 0) {
      let top = low;
      for (let i = low; i < closes.length; i++) if (closes[i] > closes[top]) top = i;
      out.push({ peak: peak, low: low, next: top, confirmed: false });
    }
    out.forEach(function (e) { e.fall = closes[e.low] / closes[e.peak] - 1; e.rise = closes[e.next] / closes[e.low] - 1; });
    return out;
  }

  // Nhóm ngành từ VST.universe. HOSE + HNX; ngành có dưới 8 mã ở hai sàn này thì thêm UPCoM (Dầu khí, Viễn thông).
  function pick(universe, sector) {
    const main = sector.symbols.filter(function (s) { return universe.info[s].exchange !== 'upcom'; });
    return main.length >= 8 ? main : sector.symbols.slice();
  }
  function groups(universe, detail) {
    const out = [];
    universe.sectors.forEach(function (s) {
      const list = pick(universe, s);
      if (!detail) { out.push({ id: s.id, name: s.name, symbols: list }); return; }
      s.industries.forEach(function (ind) {
        const l = list.filter(function (x) { return universe.info[x].industry === ind.name; });
        if (l.length >= 5) out.push({ id: s.id + '/' + ind.name, name: ind.name, sector: s.name, symbols: l });
      });
    });
    return out;
  }
  function symbolsOf(universe) { return [].concat.apply([], universe.sectors.map(function (s) { return pick(universe, s); })); }

  // rec = { d: ngày (số ngày từ 1970), c: giá, v: 1 nếu có khớp lệnh }; days = lịch phiên VN-Index (tăng dần). Phiên thiếu = 0.
  function align(days, rec) {
    const n = days.length, c = new Float64Array(n), v = new Uint8Array(n);
    let j = 0;
    for (let i = 0; i < n && j < rec.d.length; i++) {
      while (j < rec.d.length && rec.d[j] < days[i]) j++;
      if (j < rec.d.length && rec.d[j] === days[i] && rec.c[j] > 0) { c[i] = rec.c[j]; v[i] = rec.v[j] ? 1 : 0; }
    }
    return { c: c, v: v };
  }
  // Lợi suất log mỗi phiên khi mã đủ thanh khoản; NaN = phiên đó không tính mã này.
  function member(a) {
    const n = a.c.length, r = new Float64Array(n).fill(NaN);
    let traded = 0;
    for (let i = 0; i < n; i++) {
      traded += a.v[i] - (i >= P.active ? a.v[i - P.active] : 0);
      if (i < P.active || traded < P.minTraded || !(a.c[i] > 0) || !(a.c[i - 1] > 0)) continue;
      const x = a.c[i] / a.c[i - 1] - 1;
      if (Math.abs(x) <= P.maxMove) r[i] = Math.log(1 + x);
    }
    return r;
  }
  // Nguồn chỉ có VN-Index từ 24/8/2017 nhưng giá từng mã có từ 2013: ước tính phần trước bằng lợi suất theo vốn hóa của các mã HOSE
  // (số cổ phiếu hiện nay × giá điều chỉnh phiên trước), nối ngược vào giá trị thật đầu tiên.
  // list = [{ rec, shares }]. → { days, px (chỉ phần trước days[0]), corr, sessions (so lợi suất ngày với chỉ số thật ở 750 phiên đầu) } | null.
  function backfill(days, px, list) {
    const first = days[0], seen = new Map();
    list.forEach(function (x) { for (let i = 0; i < x.rec.d.length && x.rec.d[i] < first; i++) seen.set(x.rec.d[i], (seen.get(x.rec.d[i]) || 0) + 1); });
    let most = 0;
    seen.forEach(function (k) { if (k > most) most = k; });
    if (most < 50) return null;
    // Ngày chỉ vài mã có giá là ngày ghi nhầm, không phải phiên.
    const old = Array.from(seen.keys()).filter(function (d) { return seen.get(d) >= Math.max(40, most * 0.3); }).sort(function (a, b) { return a - b; });
    const m = old.length, z = Math.min(days.length, 750), cal = old.concat(Array.from(days).slice(0, z)), top = new Float64Array(cal.length), bot = new Float64Array(cal.length);
    if (m < 100) return null;
    list.forEach(function (x) {
      const c = align(cal, x.rec).c;
      let last = 0; // phiên không khớp giữ giá trước, để khi khớp lại không mất phần thay đổi
      for (let i = 0; i < cal.length; i++) {
        if (!(c[i] > 0)) { if (last) bot[i] += last * x.shares, top[i] += last * x.shares; continue; }
        if (last && Math.abs(c[i] / last - 1) <= P.maxMove) { bot[i] += last * x.shares; top[i] += c[i] * x.shares; }
        last = c[i];
      }
    });
    const out = new Array(m), r = function (i) { return bot[i] > 0 ? top[i] / bot[i] : 1; };
    for (let i = m - 1, v = px[0]; i >= 0; i--) { v /= r(i + 1); out[i] = v; }
    const a = [], b = [];
    for (let k = 1; k < z; k++) { a.push(r(m + k) - 1); b.push(px[k] / px[k - 1] - 1); }
    return { days: old, px: out, corr: pearson(a, b), sessions: a.length };
  }
  function groupIndex(members, n) {
    const px = new Float64Array(n), count = new Uint16Array(n);
    let v = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0, k = 0;
      for (let m = 0; m < members.length; m++) { const x = members[m][i]; if (x === x) { sum += x; k++; } }
      if (k >= P.minMembers) v += sum / k;
      px[i] = 100 * Math.exp(v);
      count[i] = k;
    }
    return { px: px, count: count };
  }

  // Đáy của một chuỗi giá trong đợt giảm của VN-Index. from = đỉnh, low = đáy VN-Index, end = hết cửa sổ.
  function lowOf(px, from, low, end) {
    let i = -1;
    for (let k = from; k <= end; k++) if (px[k] > 0 && (i < 0 || px[k] < px[i])) i = k;
    if (i < 0) return null;
    let top = 0;
    for (let k = Math.max(0, from - 20); k <= i; k++) if (px[k] > top) top = px[k];
    const fall = px[i] / top - 1, lead = low - i;
    const gain = function (k) { return k < px.length && px[k] > 0 ? px[k] / px[i] - 1 : null; };
    // none: hầu như không giảm theo; late: vẫn đang ở mức thấp nhất khi hết cửa sổ, chưa thấy đáy.
    const status = fall > -P.minFall ? 'none' : i >= end - 2 && lead < -P.same ? 'late' : 'ok';
    return { i: i, lead: lead, fall: fall, status: status, already: lead > 0 ? gain(low) : null };
  }
  function windowOf(ep, n) {
    let end = Math.min(n - 1, ep.low + P.after);
    if (ep.confirmed && ep.next > ep.low) end = Math.min(end, Math.max(ep.next, ep.low + 5));
    return end;
  }
  // Cùng ngày thì nhóm có nhiều mã đã tạo đáy sớm hơn đứng trước (ahead, xem episode).
  function order(a, b) { return a.i - b.i || (b.ahead || 0) - (a.ahead || 0) || a.fall - b.fall; }
  function tied(a, b) { return a.i === b.i && (a.ahead || 0) === (b.ahead || 0); }

  // gr: [{ id, name, px, count, syms? (mã đã khớp lịch, như symbolsAt) }]. → { ep, end, rows (theo thứ tự tạo đáy, rank từ 1), none, missing, full }.
  // row.ahead = tỷ lệ mã trong nhóm tạo đáy sớm hơn VN-Index quá P.same phiên: lúc bán tháo mọi nhóm thường chạm đáy cùng một ngày, số này mới tách được thứ tự.
  function episode(gr, ep, n) {
    const end = windowOf(ep, n), rows = [], none = [], missing = [];
    gr.forEach(function (g) {
      let min = Infinity;
      for (let k = ep.peak; k <= Math.min(end, n - 1); k++) if (g.count[k] < min) min = g.count[k];
      if (!(min >= P.minMembers)) { missing.push(g.id); return; }
      const r = lowOf(g.px, ep.peak, ep.low, end);
      r.id = g.id; r.name = g.name; r.n = g.count[ep.low];
      if (g.syms) {
        const l = symbolsAt(g.syms, ep, n);
        r.syms = l.length;
        r.ahead = l.length ? l.filter(function (x) { return x.lead > P.same; }).length / l.length : null;
      }
      if (r.status === 'none') none.push(r); else rows.push(r);
    });
    rows.sort(order);
    rows.forEach(function (r, k) { r.rank = k && tied(rows[k - 1], r) ? rows[k - 1].rank : k + 1; });
    return { ep: ep, end: end, rows: rows, none: none, missing: missing, enough: rows.length >= P.minGroups, full: n - 1 >= ep.low + P.after };
  }

  // syms: [{ symbol, c, v }] đã khớp lịch. Mã phải có giá từ đỉnh và đủ thanh khoản quanh đáy.
  function symbolsAt(syms, ep, n) {
    const end = windowOf(ep, n), out = [];
    syms.forEach(function (s) {
      let traded = 0;
      for (let k = Math.max(0, ep.low - P.active + 1); k <= ep.low; k++) traded += s.v[k];
      if (traded < P.minTraded || !(s.c[ep.peak] > 0)) return;
      const r = lowOf(s.c, ep.peak, ep.low, end);
      if (!r || r.status === 'none') return;
      r.symbol = s.symbol;
      out.push(r);
    });
    return out.sort(order);
  }

  function median(a) {
    if (!a.length) return null;
    const s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  // Xác suất ≥ k lần trong n lần khi mỗi lần có khả năng p.
  function tail(k, n, p) {
    let s = 0;
    for (let i = k; i <= n; i++) { let c = 1; for (let j = 0; j < i; j++) c = c * (n - j) / (j + 1); s += c * Math.pow(p, i) * Math.pow(1 - p, n - i); }
    return Math.min(1, s);
  }
  function ranks(a) {
    const o = a.map(function (v, i) { return i; }).sort(function (x, y) { return a[x] - a[y]; }), r = [];
    for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && a[o[j + 1]] === a[o[i]]) j++; for (let k = i; k <= j; k++) r[o[k]] = (i + j) / 2; i = j + 1; }
    return r;
  }
  function spearman(a, b) { return pearson(ranks(a), ranks(b)); }
  function pearson(x, y) {
    const mx = mean(x), my = mean(y);
    let xy = 0, xx = 0, yy = 0;
    x.forEach(function (v, i) { xy += (v - mx) * (y[i] - my); xx += (v - mx) * (v - mx); yy += (y[i] - my) * (y[i] - my); });
    return xx && yy ? xy / Math.sqrt(xx * yy) : null;
  }

  // Thứ tự giữa các đáy giống nhau bao nhiêu: tương quan hạng trung bình của mọi cặp đáy.
  function agreement(list) {
    const cs = [];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const m = {};
      list[b].rows.forEach(function (r) { m[r.id] = r.rank; });
      const both = list[a].rows.filter(function (r) { return m[r.id] != null; });
      if (both.length < P.minGroups) continue;
      const c = spearman(both.map(function (r) { return r.rank; }), both.map(function (r) { return m[r.id]; }));
      if (c != null) cs.push(c);
    }
    return { agree: mean(cs), pairs: cs.length };
  }

  // ---------- Hiệu suất sau đáy ----------
  // Giá của một mã so với ngày i0, từng phiên tới len phiên sau; phiên không khớp giữ giá trước. null = mã không đủ thanh khoản quanh i0.
  // Giá nhảy quá biên độ sàn (chia tách chưa điều chỉnh) thì bỏ phần nhảy, tính tiếp từ giá mới.
  function growth(s, i0, len) {
    let traded = 0, at = -1;
    for (let k = Math.max(0, i0 - P.active + 1); k <= i0; k++) { traded += s.v[k]; if (s.c[k] > 0) at = k; }
    if (traded < P.minTraded || at < 0) return null;
    const out = new Float64Array(len + 1).fill(1);
    let g = 1;
    for (let k = 1; k <= len; k++) {
      const i = i0 + k, c = s.c[i];
      if (c > 0) {
        const x = c / s.c[at];
        if (Math.abs(Math.log(x)) <= (i - at) * Math.log(1 + P.maxMove) + 1e-9) g *= x;
        at = i;
      }
      out[k] = g;
    }
    return out;
  }
  // Nhóm = chia tiền đều cho mọi mã tại ngày VN-Index tạo đáy rồi giữ nguyên. gr như ở episode (cần syms).
  // → { ep, len (số phiên đã có sau đáy, tối đa 250), ref (VN-Index, ref[k] = lợi suất sau k phiên), rows: [{ id, name, n, path, at: { N: { beat: tỷ lệ mã hơn VN-Index, mid: trung vị } } }] }.
  function after(gr, px, ep, n) {
    const i0 = ep.low, len = Math.min(STEPS[STEPS.length - 1], n - 1 - i0), ref = [], rows = [];
    for (let k = 0; k <= len; k++) ref.push(px[i0 + k] / px[i0] - 1);
    gr.forEach(function (g) {
      const all = g.syms.map(function (s) { return growth(s, i0, len); }).filter(Boolean);
      if (all.length < P.minMembers) return;
      const path = new Float64Array(len + 1), at = {};
      for (let k = 0; k <= len; k++) { let t = 0; for (let m = 0; m < all.length; m++) t += all[m][k]; path[k] = t / all.length - 1; }
      STEPS.forEach(function (N) {
        if (N > len) return;
        const v = all.map(function (x) { return x[N] - 1; });
        at[N] = { beat: v.filter(function (x) { return x > ref[N]; }).length / v.length, mid: median(v) };
      });
      rows.push({ id: g.id, name: g.name, n: all.length, path: path, at: at });
    });
    return { ep: ep, len: len, ref: ref, rows: rows };
  }
  // Xếp nhóm theo hiệu suất ở T+N. Chưa đủ N phiên sau đáy hoặc quá ít nhóm → null. ex = hơn (kém) VN-Index bao nhiêu điểm %.
  function ranking(a, N) {
    if (N > a.len || a.rows.length < P.minGroups) return null;
    const rows = a.rows.map(function (r) { return { id: r.id, name: r.name, n: r.n, v: r.path[N], ex: r.path[N] - a.ref[N], beat: r.at[N].beat, mid: r.at[N].mid }; })
      .sort(function (x, y) { return y.v - x.v; });
    rows.forEach(function (r, k) { r.rank = k + 1; });
    return { ep: a.ep, N: N, ref: a.ref[N], rows: rows };
  }
  // Đáng chú ý (★): ≥ 5 đáy, quá nửa số lần đi đầu, khả năng do may rủi dưới 5% sau khi nhân với số nhóm đang so (so nhiều nhóm thì dễ có nhóm gặp may).
  function star(rows) { rows.forEach(function (r) { r.lead1 = r.n >= 5 && r.first / r.n > 0.5 && r.p * rows.length < 0.05; }); }
  // Gộp nhiều đáy ở T+N: v, ex = trung vị; first = số lần trong một phần ba nhóm tăng mạnh nhất; beat = số lần hơn VN-Index; p, lead1, agree như summary.
  function afterSummary(list, N) {
    const used = list.map(function (a) { return ranking(a, N); }).filter(Boolean), by = {};
    used.forEach(function (e, k) {
      const third = e.rows.length / 3, hit = Math.floor(third) / e.rows.length;
      e.rows.forEach(function (r) {
        const o = by[r.id] = by[r.id] || { id: r.id, name: r.name, cells: {}, v: [], ex: [], first: 0, beat: 0, chance: [] };
        o.cells[k] = r; o.v.push(r.v); o.ex.push(r.ex); o.chance.push(hit);
        if (r.rank <= third) o.first++;
        if (r.ex > 0) o.beat++;
      });
    });
    const rows = Object.keys(by).map(function (id) {
      const o = by[id], n = o.v.length;
      return { id: id, name: o.name, cells: o.cells, n: n, v: median(o.v), ex: median(o.ex), first: o.first, beat: o.beat, p: tail(o.first, n, mean(o.chance)) };
    }).sort(function (a, b) { return b.ex - a.ex; });
    star(rows);
    const g = agreement(used);
    return { episodes: used, rows: rows, ref: median(used.map(function (e) { return e.ref; })), short: list.filter(function (a) { return a.len < N; }), agree: g.agree, pairs: g.pairs };
  }

  // Gộp nhiều đáy: list = các episode đủ nhóm. first = số lần nằm trong một phần ba nhóm tạo đáy sớm nhất, p = khả năng đạt được bấy nhiêu lần do may rủi.
  // agree = thứ tự giữa các đáy giống nhau bao nhiêu (tương quan hạng trung bình của mọi cặp đáy: 0 = như xáo bài, 1 = y hệt).
  function summary(list) {
    list = list.filter(function (e) { return e.enough; });
    const by = {};
    list.forEach(function (e, k) {
      const third = e.rows.length / 3;
      const hit = e.rows.filter(function (r) { return r.rank <= third; }).length / e.rows.length;
      e.rows.forEach(function (r) {
        const o = by[r.id] = by[r.id] || { id: r.id, name: r.name, cells: {}, leads: [], ahead: [], early: 0, same: 0, late: 0, first: 0, chance: [] };
        o.cells[k] = r;
        o.leads.push(r.lead);
        if (r.lead > P.same) o.early++; else if (r.lead < -P.same) o.late++; else o.same++;
        if (r.rank <= third) o.first++;
        o.chance.push(hit);
        if (r.ahead != null) o.ahead.push(r.ahead);
      });
    });
    const rows = Object.keys(by).map(function (id) {
      const o = by[id], n = o.leads.length;
      return { id: id, name: o.name, cells: o.cells, n: n, lead: median(o.leads), early: o.early, same: o.same, late: o.late, first: o.first, p: tail(o.first, n, mean(o.chance)), ahead: mean(o.ahead) };
    }).sort(function (a, b) { return b.first / b.n - a.first / a.n || b.lead - a.lead || (b.ahead || 0) - (a.ahead || 0); });
    star(rows);
    const g = agreement(list);
    return { episodes: list, rows: rows, agree: g.agree, pairs: g.pairs };
  }

  VST.bottoms = { PARAMS: P, STEPS: STEPS, growth: growth, after: after, ranking: ranking, afterSummary: afterSummary, find: find, groups: groups, symbolsOf: symbolsOf, align: align, member: member, backfill: backfill, groupIndex: groupIndex, episode: episode, symbolsAt: symbolsAt, summary: summary, spearman: spearman, tail: tail, median: median };
})(typeof window !== 'undefined' ? window : globalThis);
