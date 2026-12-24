// Thẻ "% mã trên đường MA" ở Tổng quan thị trường — hàm thuần (không DOM, không mạng), chạy được trong Node.
//
// Với mỗi phiên và mỗi sàn: tỷ lệ mã có giá đóng cửa ngày > SMA(10, 20, 50, 100, 200) của chính nó; chọn nhiều đường
// cùng lúc = mã nằm trên TẤT CẢ các đường đã chọn (điều kiện "và").
//   - Giá theo lịch phiên của VN-Index: phiên mã không khớp lệnh thì giữ giá đóng cửa trước (như giá tham chiếu).
//   - Số phiên của mã = số phiên kể từ phiên khớp đầu tiên trong dữ liệu. Mã chưa đủ phiên cho đường dài nhất đã chọn
//     không vào mẫu (đếm riêng là "chưa đủ phiên").
//   - Mã không khớp lệnh `stale` (20) phiên liền không vào mẫu (giá đứng yên làm méo tỷ lệ), đếm riêng.
//   - So sánh: giá > MA, tức giá × k > tổng k giá (gồm giá hôm đó). Bằng nhau = không nằm trên.
// Mỗi phiên, mỗi sàn lưu một bảng đếm 256 ô: ô v = (mức << 5) | mặt nạ, mức = số đường tính được (0–5, đường ngắn trước),
// bit i của mặt nạ = giá trên PERIODS[i]. Tỷ lệ của tổ hợp bất kỳ đọc thẳng từ bảng đếm (share).
// Sàn của mã tính theo từng phiên (js/exchanges.js): 299 mã HNX chuyển sang HOSE từ 28/12/2026 thì các phiên trước đó vẫn đếm ở HNX;
// 2 phiên nghỉ để chuyển sàn (24, 25/12) giữ giá cũ và không tính là "không khớp lệnh".
// Phiên đang diễn ra tính tạm bằng ngưỡng: tổng k − 1 giá gần nhất (thresholds) + giá realtime (live).
window.VST = window.VST || {};

(function () {
  const PERIODS = [10, 20, 50, 100, 200];
  const EXCHANGES = ['hose', 'hnx', 'upcom'];
  const GROUPS = EXCHANGES.concat('all');
  const NAMES = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM', all: 'Tất cả' };
  const STALE = 20;
  const ALL = (1 << PERIODS.length) - 1;
  const EPS = 1e-9;

  // 'YYYY-MM-DD' giờ VN của mốc Unix giây; nhớ sẵn theo ngày (gọi cho từng nến của ~1.500 mã: new Date + toISOString chậm gấp ~30 lần).
  const DAY_KEYS = {};
  function dateKey(t) { const d = Math.floor((t + 25200) / 86400); let s = DAY_KEYS[d]; if (s === undefined) s = DAY_KEYS[d] = new Date(d * 86400000).toISOString().slice(0, 10); return s; }

  // Số đường MA tính được khi mã có n phiên.
  function levelOf(n) {
    let l = 0;
    while (l < PERIODS.length && PERIODS[l] <= n) l++;
    return l;
  }

  // Giá trên MA khi tổng k giá (gồm giá đó) là sum.
  function above(price, sum, k) { return price * k > sum * (1 + EPS); }

  // Nến ngày [{ time, close, volume }] → giá đóng cửa theo lịch dates ('YYYY-MM-DD'); phiên không khớp (không có nến hoặc
  // KL 0) = null.
  function align(dates, bars) {
    const map = {};
    (bars || []).forEach(function (b) {
      if (!b || !(b.close > 0) || b.volume === 0) return;
      map[dateKey(b.time)] = +b.close;
    });
    return dates.map((d) => (map[d] != null ? map[d] : null));
  }

  // Chọn đường: số nguyên bit 1–31 (bit i = PERIODS[i]). Sai → MA50.
  function cleanSel(v) {
    v = Math.floor(+v);
    return v >= 1 && v <= ALL ? v : 1 << 2;
  }
  function selList(sel) { return PERIODS.filter((p, i) => sel & (1 << i)); }
  function describe(sel) {
    const l = selList(cleanSel(sel)).map((p) => 'MA' + p);
    return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' và ' + l[l.length - 1];
  }
  // Số đường cần tính được (= vị trí đường dài nhất đã chọn + 1).
  function needLevel(sel) {
    let need = 0;
    for (let i = 0; i < PERIODS.length; i++) if (sel & (1 << i)) need = i + 1;
    return need;
  }

  // Bảng đếm → { above, total, short, pct } của tổ hợp sel (pct = null khi không có mã nào đủ phiên).
  function share(hist, sel) {
    sel = cleanSel(sel);
    const need = needLevel(sel);
    let up = 0, total = 0, short = 0;
    if (hist) {
      for (let v = 0; v < 192; v++) {
        const c = hist[v];
        if (!c) continue;
        if ((v >> 5) < need) { short += c; continue; }
        total += c;
        if (((v & 31) & sel) === sel) up += c;
      }
    }
    return { above: up, total: total, short: short, pct: total ? up / total * 100 : null };
  }

  // Nhóm sàn có mã trong một phiên (HNX trống từ 28/12/2026 → bỏ dòng này).
  function groupsOf(hist) {
    return GROUPS.filter((g) => { const s = hist && hist[g] ? share(hist[g], 1) : null; return g === 'all' || (!!s && s.total + s.short > 0); });
  }

  function newHist() { return typeof Uint32Array === 'function' ? new Uint32Array(256) : new Array(256).fill(0); }

  // store = { dates: ['YYYY-MM-DD'], syms: { mã: { ex, c: [giá | null] } } } → {
  //   dates (days phiên cuối), hist: { hose|hnx|upcom|all: [bảng đếm mỗi phiên] }, stale: { sàn: [số mã bỏ mỗi phiên] },
  //   listed: { sàn: số mã có dữ liệu }, thr: { mã: { ex, n, run, last, s: [tổng k − 1 giá gần nhất | null] } } }
  function compute(store, opts) {
    opts = opts || {};
    const dates = (store && store.dates) || [];
    const D = dates.length;
    const days = Math.max(1, Math.min(D, opts.days || D));
    const stale = opts.stale || STALE;
    const from = D - days;
    const hist = {}, staleN = {}, listed = {};
    GROUPS.forEach(function (g) {
      hist[g] = [];
      staleN[g] = [];
      listed[g] = 0;
      for (let j = 0; j < days; j++) { hist[g].push(newHist()); staleN[g].push(0); }
    });
    const thr = {};
    const syms = (store && store.syms) || {};
    const X = VST.exchanges || null;
    let cut = D; // phiên đầu sau ngày chuyển sàn
    if (X) for (let i = D - 1; i >= 0 && dates[i] >= X.DAY; i--) cut = i;
    const off = dates.map((d) => !!X && X.HALT.indexOf(d) >= 0);
    Object.keys(syms).forEach(function (sym) {
      const o = syms[sym];
      const moved = !!X && X.has(sym);
      let ex = o && EXCHANGES.indexOf(o.ex) >= 0 ? o.ex : null;
      const c = o && o.c;
      if (!ex || !c) return;
      let start = -1;
      for (let i = 0; i < D; i++) if (c[i] > 0) { start = i; break; }
      if (start < 0) return;
      if (moved) ex = cut < D ? 'hose' : 'hnx';
      listed[ex]++;
      listed.all++;
      // Tổng tiền tố của giá đã giữ (carry) từ phiên đầu.
      const P = new Float64Array(D - start + 1);
      let last = 0, run = 0;
      for (let i = start; i < D; i++) {
        const traded = c[i] > 0;
        if (traded) { last = +c[i]; run = 0; } else if (!(moved && off[i])) run++;
        P[i - start + 1] = P[i - start] + last;
        if (i < from) continue;
        const j = i - from;
        const at = moved ? (i >= cut ? 'hose' : 'hnx') : ex;
        if (run >= stale) { staleN[at][j]++; staleN.all[j]++; continue; }
        const n = i - start + 1;
        const lvl = levelOf(n);
        let mask = 0;
        for (let li = 0; li < lvl; li++) {
          const k = PERIODS[li];
          if (above(last, P[n] - P[n - k], k)) mask |= 1 << li;
        }
        const v = (lvl << 5) | mask;
        hist[at][j][v]++;
        hist.all[j][v]++;
      }
      const n = D - start;
      thr[sym] = {
        ex: ex, n: n, run: run, last: last,
        s: PERIODS.map((k) => (n >= k - 1 ? P[n] - P[n - (k - 1)] : null)),
      };
    });
    return { dates: dates.slice(from), hist: hist, stale: staleN, listed: listed, thr: thr };
  }

  // Phiên đang diễn ra: priceOf(mã) → giá khớp hôm nay (null = chưa khớp → giữ giá trước) → { hist, stale } một phiên. opts.date = ngày phiên đó (mặc định hôm nay).
  function live(thr, priceOf, opts) {
    const stale = (opts && opts.stale) || STALE;
    const hist = {}, staleN = {};
    GROUPS.forEach((g) => { hist[g] = newHist(); staleN[g] = 0; });
    const X = VST.exchanges || null, date = (opts && opts.date) || (X ? X.today() : '');
    Object.keys(thr || {}).forEach(function (sym) {
      const t = thr[sym];
      const ex = X ? X.of(sym, t.ex, date) : t.ex, rest = !!X && X.halted(sym, date);
      const p = priceOf && !rest ? priceOf(sym) : null;
      const traded = p > 0;
      const price = traded ? +p : t.last;
      const run = traded ? 0 : t.run + (rest ? 0 : 1);
      if (!(price > 0)) return;
      if (run >= stale) { staleN[ex]++; staleN.all++; return; }
      const lvl = levelOf(t.n + 1);
      let mask = 0;
      for (let li = 0; li < lvl; li++) {
        const k = PERIODS[li];
        if (t.s[li] != null && above(price, t.s[li] + price, k)) mask |= 1 << li;
      }
      const v = (lvl << 5) | mask;
      hist[ex][v]++;
      hist.all[v]++;
    });
    return { hist: hist, stale: staleN };
  }

  // Chuỗi % theo phiên của một sàn cho tổ hợp sel.
  function series(hists, sel) { return (hists || []).map((h) => share(h, sel).pct); }

  VST.maBreadth = {
    PERIODS: PERIODS, EXCHANGES: EXCHANGES, GROUPS: GROUPS, NAMES: NAMES, STALE: STALE, ALL: ALL,
    dateKey: dateKey, levelOf: levelOf, align: align, cleanSel: cleanSel, selList: selList, describe: describe,
    needLevel: needLevel, share: share, groupsOf: groupsOf, compute: compute, live: live, series: series,
  };
})();
