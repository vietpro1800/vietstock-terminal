// Độ rộng thị trường nâng cao (thẻ ở Tổng quan thị trường) — hàm thuần (không DOM, không mạng), chạy được trong Node.
//
// Đầu vào = bảng giá đóng cửa toàn thị trường của thẻ "Mã trên đường MA" (VST.MaBreadthSource, ~330 phiên):
//   { dates: ['YYYY-MM-DD'], syms: { mã: { ex: 'hose'|'hnx'|'upcom', c: [giá | null] } } } (null = phiên không khớp, giữ giá trước).
// Mã không khớp 20 phiên liền không vào mẫu. Mỗi phiên, mỗi sàn:
//   adv / dec / flat   số mã tăng / giảm / đứng giá so với giá đóng cửa trước (chỉ mã có khớp).
//   ad                 đường tăng/giảm (Advance–Decline line) = cộng dồn (tăng − giảm), bắt đầu từ 0 ở phiên đầu bảng giá.
//   mcc                dao động McClellan (bản điều chỉnh theo tỷ lệ) = EMA19 − EMA39 của (tăng − giảm) / (tăng + giảm) × 1000.
//                      39 phiên đầu bỏ trống vì EMA chưa ổn định.
//   sum                chỉ số tổng McClellan = cộng dồn mcc từ phiên đầu có mcc.
//   thrust             Zweig Breadth Thrust: EMA10 của tăng / (tăng + giảm), %. Tín hiệu khi đi từ dưới 40% lên trên 61,5% trong 10 phiên.
//   hi / lo            số mã đóng cửa cao hơn mọi phiên / thấp hơn mọi phiên trong `hl` phiên gần nhất (20 hoặc 250 = 52 tuần).
//   ma[20|50|200]      % mã có giá đóng cửa trên SMA20 / 50 / 200.
window.VST = window.VST || {};

(function () {
  const GROUPS = ['all', 'hose', 'hnx', 'upcom'];
  const NAMES = { all: 'Tất cả', hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  const MAS = [20, 50, 200];
  const HL = [20, 250];
  const STALE = 20;
  const WARM = 39;
  const EPS = 1e-9;

  function zeros(n) { return new Array(n).fill(0); }

  // Đếm thô theo phiên cho mọi sàn (một lượt duyệt).
  // groups: danh sách nhóm (mặc định 3 sàn VN); `ex` của mã có thể gồm nhiều nhóm cách nhau dấu cách ('sp500 ndx').
  // Mã HNX chuyển sang HOSE từ 28/12/2026 (js/exchanges.js): các phiên trước vẫn đếm ở HNX, phiên nghỉ 24, 25/12 không tính là mất thanh khoản.
  function counts(store, groups) {
    const dates = (store && store.dates) || [];
    const D = dates.length;
    const X = !groups || groups.indexOf('hose') >= 0 ? VST.exchanges || null : null;
    let cut = D;
    if (X) for (let i = D - 1; i >= 0 && dates[i] >= X.DAY; i--) cut = i;
    const off = dates.map((d) => !!X && X.HALT.indexOf(d) >= 0);
    const syms = (store && store.syms) || {};
    const out = {};
    (groups || GROUPS).forEach(function (g) {
      out[g] = { adv: zeros(D), dec: zeros(D), flat: zeros(D), hi: {}, lo: {}, hlN: {}, up: {}, n: {}, listed: 0 };
      HL.forEach((k) => { out[g].hi[k] = zeros(D); out[g].lo[k] = zeros(D); out[g].hlN[k] = zeros(D); });
      MAS.forEach((k) => { out[g].up[k] = zeros(D); out[g].n[k] = zeros(D); });
    });
    Object.keys(syms).forEach(function (sym) {
      const o = syms[sym];
      const c = o && o.c;
      const moved = !!X && X.has(sym);
      let T = !c ? [] : moved ? [out[cut < D ? 'hose' : 'hnx']].filter(Boolean) : String(o.ex).split(' ').filter((x) => x !== 'all' && out[x]).map((x) => out[x]);
      if (!T.length && !moved) return;
      T.unshift(out.all);
      let start = -1;
      for (let i = 0; i < D; i++) if (c[i] > 0) { start = i; break; }
      if (start < 0) return;
      T.forEach((t) => { t.listed++; });
      const px = new Float64Array(D);
      const P = new Float64Array(D + 1);
      // Hàng đợi đơn điệu cho max / min của k − 1 phiên trước.
      const q = HL.map(() => ({ x: [], xh: 0, m: [], mh: 0 }));
      let last = 0, run = 0;
      for (let i = start; i < D; i++) {
        const traded = c[i] > 0;
        const prev = last;
        if (traded) { last = +c[i]; run = 0; } else if (!(moved && off[i])) run++;
        if (moved && (i === start || i === cut)) T = [out.all, out[i >= cut ? 'hose' : 'hnx']].filter(Boolean);
        px[i] = last;
        P[i + 1] = P[i] + last;
        const n = i - start + 1;
        if (run < STALE) {
          if (traded && prev > 0) {
            const key = last > prev ? 'adv' : last < prev ? 'dec' : 'flat';
            T.forEach((t) => { t[key][i]++; });
          }
          MAS.forEach(function (k) {
            if (n < k) return;
            T.forEach((t) => { t.n[k][i]++; });
            if (last * k > (P[i + 1] - P[i + 1 - k]) * (1 + EPS)) T.forEach((t) => { t.up[k][i]++; });
          });
          HL.forEach(function (k, j) {
            const L = k - 1;
            if (n <= L) return;
            const w = q[j];
            while (w.x[w.xh] < i - L) w.xh++;
            while (w.m[w.mh] < i - L) w.mh++;
            T.forEach((t) => { t.hlN[k][i]++; });
            if (!traded) return;
            if (last > px[w.x[w.xh]]) T.forEach((t) => { t.hi[k][i]++; });
            else if (last < px[w.m[w.mh]]) T.forEach((t) => { t.lo[k][i]++; });
          });
        }
        q.forEach(function (w) {
          while (w.x.length > w.xh && px[w.x[w.x.length - 1]] <= last) w.x.pop();
          w.x.push(i);
          while (w.m.length > w.mh && px[w.m[w.m.length - 1]] >= last) w.m.pop();
          w.m.push(i);
        });
      }
    });
    return { dates: dates.slice(), by: out };
  }

  function ema(prev, x, k) { return prev == null ? x : prev + (x - prev) * 2 / (k + 1); }

  // Đếm của một sàn → các chuỗi chỉ báo. opts.hl = 20 | 250.
  function series(cnt, group, opts) {
    const g = cnt.by[group] || cnt.by.all;
    const hl = opts && HL.indexOf(opts.hl) >= 0 ? opts.hl : 250;
    const D = cnt.dates.length;
    const r = { dates: cnt.dates, group: cnt.by[group] ? group : 'all', hl: hl, adv: g.adv, dec: g.dec, flat: g.flat, listed: g.listed,
      ad: [], mcc: [], sum: [], thrust: [], hi: [], lo: [], ma: { 20: [], 50: [], 200: [] } };
    let cum = 0, e19 = null, e39 = null, e10 = null, sum = 0, seen = 0;
    for (let i = 0; i < D; i++) {
      const a = g.adv[i], d = g.dec[i];
      cum += a - d;
      r.ad.push(i ? cum : 0);
      if (a + d > 0) {
        seen++;
        const x = (a - d) / (a + d) * 1000;
        e19 = ema(e19, x, 19);
        e39 = ema(e39, x, 39);
        e10 = ema(e10, a / (a + d) * 100, 10);
      }
      const ok = seen >= WARM;
      if (ok) sum += e19 - e39;
      r.mcc.push(ok ? e19 - e39 : null);
      r.sum.push(ok ? sum : null);
      r.thrust.push(seen >= 10 ? e10 : null);
      const has = g.hlN[hl][i] > 0;
      r.hi.push(has ? g.hi[hl][i] : null);
      r.lo.push(has ? g.lo[hl][i] : null);
      MAS.forEach((k) => { r.ma[k].push(g.n[k][i] ? g.up[k][i] / g.n[k][i] * 100 : null); });
    }
    return r;
  }

  // Thêm phiên đang diễn ra: priceOf(mã) → giá khớp hôm nay | null. Trả bảng giá mới, không sửa bảng cũ.
  function withLive(store, date, priceOf) {
    if (!store || !date || !store.dates || store.dates[store.dates.length - 1] >= date) return store;
    const syms = {};
    let any = false;
    Object.keys(store.syms).forEach(function (s) {
      const p = priceOf(s);
      if (p > 0) any = true;
      syms[s] = { ex: store.syms[s].ex, c: store.syms[s].c.concat(p > 0 ? +p : null) };
    });
    return any ? { dates: store.dates.concat(date), syms: syms, live: true } : store;
  }

  // Điểm chỉ số theo lịch phiên của bảng giá (thiếu phiên → null).
  function alignIndex(dates, bars) {
    const m = {};
    (bars || []).forEach(function (b) { if (b && b.close > 0) m[new Date((b.time + 7 * 3600) * 1000).toISOString().slice(0, 10)] = +b.close; });
    return dates.map((d) => (m[d] != null ? m[d] : null));
  }

  // Các phiên có tín hiệu Zweig Breadth Thrust (từ dưới 40% lên trên 61,5% trong ≤ 10 phiên).
  function thrusts(t) {
    const out = [];
    for (let i = 1; i < t.length; i++) {
      if (t[i] == null || t[i - 1] == null || !(t[i] > 61.5 && t[i - 1] <= 61.5)) continue;
      for (let j = i - 1; j >= Math.max(0, i - 10); j--) if (t[j] != null && t[j] < 40) { out.push(i); break; }
    }
    return out;
  }

  // Phân kỳ giữa chỉ số và đường A/D trong `n` phiên: chỉ số lập đỉnh mới ở 5 phiên cuối mà A/D không → 'neg'; ngược lại với đáy → 'pos'.
  function divergence(ix, ad, n) {
    n = n || 60;
    const D = ix.length, from = D - n;
    if (from < 0) return null;
    let hx = -1, hn = -1, ax = -1, an = -1, ok = 0;
    for (let i = from; i < D; i++) {
      if (ix[i] == null) continue;
      ok++;
      if (hx < 0 || ix[i] >= ix[hx]) hx = i;
      if (hn < 0 || ix[i] <= ix[hn]) hn = i;
      if (ax < 0 || ad[i] >= ad[ax]) ax = i;
      if (an < 0 || ad[i] <= ad[an]) an = i;
    }
    if (ok < n * 0.8) return null;
    if (hx >= D - 5 && ax < D - 10) return 'neg';
    if (hn >= D - 5 && an < D - 10) return 'pos';
    return null;
  }

  // Câu nhận xét theo quy tắc cố định cho phiên cuối: [{ tone: 'up'|'down'|'ref', text }].
  function reading(s, ix, ixName, year) {
    const i = s.dates.length - 1;
    const out = [];
    if (i < 0) return out;
    const n0 = (v) => Math.round(v).toLocaleString('vi-VN');
    const n1 = (v) => v.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const m = s.mcc[i], mp = s.mcc[i - 1];
    if (m != null) {
      let t = 'ref', x = 'quanh vùng cân bằng';
      if (m >= 70) { t = 'ref'; x = 'rất cao, đà tăng lan rộng nhưng dễ rung lắc ngắn hạn'; }
      else if (m <= -70) { t = 'ref'; x = 'rất thấp, bán lan rộng và gần vùng quá bán'; }
      else if (m > 0) { t = 'up'; x = 'dương, số mã tăng đang nhiều hơn trung bình gần đây'; }
      else if (m < 0) { t = 'down'; x = 'âm, số mã giảm đang nhiều hơn trung bình gần đây'; }
      const cross = mp != null && m > 0 && mp <= 0 ? ' Vừa cắt lên 0 trong phiên này.' : mp != null && m < 0 && mp >= 0 ? ' Vừa cắt xuống 0 trong phiên này.' : '';
      out.push({ tone: t, text: 'Dao động McClellan ' + (m > 0 ? '+' : '') + n1(m) + ': ' + x + '.' + cross });
    }
    const m50 = s.ma[50][i], b50 = s.ma[50][i - 20];
    if (m50 != null) {
      const d = b50 != null ? m50 - b50 : null;
      out.push({ tone: m50 >= 60 ? 'up' : m50 < 40 ? 'down' : 'ref', text: n1(m50) + '% mã nằm trên MA50' +
        (d != null ? ', ' + (Math.abs(d) < 1 ? 'gần như không đổi' : (d > 0 ? 'tăng ' : 'giảm ') + n1(Math.abs(d)) + ' điểm %') + ' so với 20 phiên trước' : '') + '.' });
    }
    if (s.hi[i] != null) {
      const h = s.hi[i], l = s.lo[i], lbl = s.hl === 250 ? year || '52 tuần' : s.hl + ' phiên';
      out.push({ tone: h > l * 1.5 ? 'up' : l > h * 1.5 ? 'down' : 'ref', text: n0(h) + ' mã lập đỉnh ' + lbl + ', ' + n0(l) + ' mã lập đáy ' + lbl + '.' });
    }
    if (ix) {
      const dv = divergence(ix, s.ad, 60);
      if (dv === 'neg') out.push({ tone: 'down', text: ixName + ' vừa lập đỉnh 60 phiên nhưng đường tăng/giảm không xác nhận: đà tăng dựa vào ít mã.' });
      if (dv === 'pos') out.push({ tone: 'up', text: ixName + ' vừa lập đáy 60 phiên nhưng đường tăng/giảm không tạo đáy mới: áp lực bán đã hẹp lại.' });
    }
    const th = thrusts(s.thrust);
    const k = th.length ? th[th.length - 1] : -1;
    if (k >= 0 && i - k <= 20) out.push({ tone: 'up', text: 'Có tín hiệu bứt phá độ rộng (Zweig Breadth Thrust) ở phiên ' + s.dates[k].slice(8, 10) + '/' + s.dates[k].slice(5, 7) + '.' });
    return out;
  }

  VST.breadthAdv = { GROUPS: GROUPS, NAMES: NAMES, MAS: MAS, HL: HL, WARM: WARM, counts: counts, series: series, withLive: withLive,
    alignIndex: alignIndex, thrusts: thrusts, divergence: divergence, reading: reading };
})();
