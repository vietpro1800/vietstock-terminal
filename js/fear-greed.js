// Chỉ số Sợ hãi & Tham lam của chứng khoán Việt Nam (thẻ ở Tổng quan thị trường) — hàm thuần (không DOM, không mạng), chạy được trong Node.
//
// Đây là chỉ số TỰ TÍNH, phỏng theo cách làm của CNN Fear & Greed: 6 thành phần, mỗi thành phần chấm 0–100 theo vị trí của giá trị
// hôm nay so với chính nó trong 250 phiên gần nhất (phân vị: 80 = cao hơn 80% số phiên), rồi lấy trung bình cộng (tỷ trọng bằng nhau).
// Việt Nam không có quyền chọn chỉ số nên không tính được VIX thật (biến động kỳ vọng từ giá quyền chọn); thành phần "Biến động" dùng
// biến động thực tế của VN-Index (độ lệch chuẩn lợi suất 20 phiên, năm hóa) so với trung bình 50 phiên của chính nó — như CNN so VIX
// với đường trung bình 50 ngày. Biến động cao hơn bình thường = sợ hãi (điểm đảo ngược).
//
// Thành phần (dữ liệu chỉ đến phiên đang tính, không dùng dữ liệu tương lai):
//   momentum  Đà tăng VN-Index: giá đóng cửa so với SMA125 (%).
//   vol       Biến động kiểu VIX: biến động 20 phiên năm hóa / TB 50 phiên của nó − 1. Điểm = 100 − phân vị.
//   volume    Khối lượng tăng/giảm: (KL các phiên VN-Index tăng − KL các phiên giảm) / tổng KL, 20 phiên.
//   strength  Đỉnh/đáy 52 tuần: (số lần mã lập đỉnh − số lần lập đáy 250 phiên) / tổng, cộng 10 phiên, 3 sàn.
//   breadth   Tăng/giảm: (số mã tăng − số mã giảm) / tổng, cộng 10 phiên, 3 sàn.
//   ma50      % mã có giá đóng cửa trên SMA50, 3 sàn.
// Giá cổ phiếu: bảng giá đóng cửa theo lịch phiên (VST.MaBreadthSource: { dates, syms: { mã: { ex, c: [giá | null] } } }),
// phiên không khớp giữ giá trước; mã không khớp 20 phiên liền không tính (như thẻ Mã trên đường MA).
window.VST = window.VST || {};

(function () {
  const LEVELS = [
    { max: 24, level: 'xf', label: 'Sợ hãi tột độ' },
    { max: 44, level: 'f', label: 'Sợ hãi' },
    { max: 55, level: 'n', label: 'Trung lập' },
    { max: 75, level: 'g', label: 'Tham lam' },
    { max: 100, level: 'xg', label: 'Tham lam tột độ' },
  ];
  const COMPONENTS = [
    { id: 'momentum', name: 'Đà tăng VN-Index', src: 'index',
      how: 'Giá đóng cửa VN-Index so với đường trung bình 125 phiên. Càng cao hơn đường này càng tham lam.' },
    { id: 'vol', name: 'Biến động (kiểu VIX)', src: 'index', invert: true,
      how: 'Độ lệch chuẩn lợi suất ngày 20 phiên của VN-Index, năm hóa, so với trung bình 50 phiên của chính nó. Biến động tăng vọt là sợ hãi.' },
    { id: 'volume', name: 'Khối lượng tăng/giảm', src: 'index',
      how: 'Khối lượng các phiên VN-Index tăng trừ các phiên giảm, chia tổng khối lượng 20 phiên. Tiền vào mạnh ở phiên tăng là tham lam.' },
    { id: 'strength', name: 'Đỉnh/đáy 52 tuần', src: 'market',
      how: 'Số lần mã lập đỉnh 52 tuần trừ số lần lập đáy 52 tuần (giá đóng cửa), cộng 10 phiên, chia tổng.' },
    { id: 'breadth', name: 'Mã tăng/giảm', src: 'market',
      how: 'Số mã tăng trừ số mã giảm, cộng 10 phiên, chia tổng số mã tăng và giảm của 3 sàn.' },
    { id: 'ma50', name: 'Mã trên MA50', src: 'market',
      how: 'Tỷ lệ mã 3 sàn có giá đóng cửa trên đường trung bình 50 phiên.' },
  ];
  const DEFAULTS = {
    window: 250,     // số phiên so sánh khi chấm điểm (phân vị)
    minHist: 20,     // cần ít nhất ngần này giá trị để chấm
    minComps: 3,     // cần ít nhất ngần này thành phần để có chỉ số
    maLen: 125, volLen: 20, volAvg: 50, volumeLen: 20, sumLen: 10, hiLoLen: 250, breadthMa: 50, stale: 20,
    annual: 252,
  };
  const GAUGE_BOUNDS = [0, 25, 45, 56, 76, 100];

  function dateKey(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }

  function level(v) {
    if (v == null || !isFinite(v)) return { level: '', label: '—' };
    const lv = LEVELS.find((l) => v <= l.max) || LEVELS[LEVELS.length - 1];
    return { level: lv.level, label: lv.label };
  }

  // Phân vị của x trong mảng (bỏ null): (số nhỏ hơn + nửa số bằng) / n × 100.
  function pctRank(list, x) {
    let lt = 0, eq = 0, n = 0;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v == null) continue;
      n++;
      if (v < x) lt++;
      else if (v === x) eq++;
    }
    return n ? (lt + eq / 2) / n * 100 : null;
  }

  // Điểm 0–100 mỗi phiên: phân vị của giá trị phiên i trong `window` giá trị gần nhất (gồm phiên i).
  function scoreSeries(raw, o, invert) {
    const out = new Array(raw.length).fill(null);
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] == null) continue;
      const win = raw.slice(Math.max(0, i - o.window + 1), i + 1);
      let n = 0;
      for (let k = 0; k < win.length; k++) if (win[k] != null) n++;
      if (n < o.minHist) continue;
      const p = pctRank(win, raw[i]);
      out[i] = invert ? 100 - p : p;
    }
    return out;
  }

  function sma(arr, i, k) {
    if (i < k - 1) return null;
    let s = 0;
    for (let j = i - k + 1; j <= i; j++) { if (arr[j] == null) return null; s += arr[j]; }
    return s / k;
  }

  // Nến ngày VN-Index (đã bỏ phiên đang diễn ra) → { dates, close, vix (biến động 20 phiên năm hóa, %), raw: { momentum, vol, volume } }.
  function indexRaw(bars, o) {
    o = Object.assign({}, DEFAULTS, o);
    const list = (bars || []).filter((b) => b && b.close > 0).slice().sort((a, b) => a.time - b.time);
    const dates = [], close = [], volu = [];
    list.forEach(function (b) {
      const d = dateKey(b.time);
      if (dates.length && dates[dates.length - 1] === d) { close[close.length - 1] = +b.close; volu[volu.length - 1] = +b.volume || 0; return; }
      dates.push(d);
      close.push(+b.close);
      volu.push(+b.volume || 0);
    });
    const n = dates.length;
    const ret = close.map((c, i) => (i ? Math.log(c / close[i - 1]) : null));
    const vix = new Array(n).fill(null);
    for (let i = o.volLen; i < n; i++) {
      let s = 0, s2 = 0;
      for (let j = i - o.volLen + 1; j <= i; j++) { s += ret[j]; s2 += ret[j] * ret[j]; }
      const m = s / o.volLen;
      const v = Math.max(0, (s2 - o.volLen * m * m) / (o.volLen - 1));
      vix[i] = Math.sqrt(v) * Math.sqrt(o.annual) * 100;
    }
    const hasVol = volu.some((v) => v > 0);
    const momentum = [], vol = [], volume = [], vixAvg = [];
    for (let i = 0; i < n; i++) {
      const ma = sma(close, i, o.maLen);
      momentum.push(ma ? (close[i] / ma - 1) * 100 : null);
      const va = sma(vix, i, o.volAvg);
      vixAvg.push(va);
      vol.push(va && vix[i] != null ? (vix[i] / va - 1) * 100 : null);
      if (!hasVol || i < o.volumeLen) { volume.push(null); continue; }
      let up = 0, tot = 0;
      for (let j = i - o.volumeLen + 1; j <= i; j++) {
        const v = volu[j] || 0;
        tot += v;
        if (close[j] > close[j - 1]) up += v;
        else if (close[j] < close[j - 1]) up -= v;
      }
      volume.push(tot > 0 ? up / tot * 100 : null);
    }
    return { dates: dates, close: close, vix: vix, vixAvg: vixAvg, raw: { momentum: momentum, vol: vol, volume: volume } };
  }

  // Bảng giá đóng cửa toàn thị trường → đếm mỗi phiên: { dates, adv, dec, hi, lo, hiLoN (số mã đủ 250 phiên), up50, n50 }.
  function marketCounts(store, o) {
    o = Object.assign({}, DEFAULTS, o);
    const dates = (store && store.dates) || [];
    const D = dates.length;
    const z = () => new Array(D).fill(0);
    const adv = z(), dec = z(), hi = z(), lo = z(), hiLoN = z(), up50 = z(), n50 = z();
    const syms = (store && store.syms) || {};
    const L = o.hiLoLen - 1; // số phiên trước để so đỉnh/đáy
    const K = o.breadthMa;
    Object.keys(syms).forEach(function (sym) {
      const c = syms[sym] && syms[sym].c;
      if (!c) return;
      let start = -1;
      for (let i = 0; i < D; i++) if (c[i] > 0) { start = i; break; }
      if (start < 0) return;
      const carried = new Float64Array(D);
      const P = new Float64Array(D + 1); // tổng tiền tố giá đã giữ
      // Hàng đợi đơn điệu (chỉ số) cho max / min của L phiên trước.
      const qMax = [], qMin = [];
      let hMax = 0, hMin = 0;
      let last = 0, run = 0;
      for (let i = start; i < D; i++) {
        const traded = c[i] > 0;
        const prev = last;
        if (traded) { last = +c[i]; run = 0; } else run++;
        carried[i] = last;
        P[i + 1] = P[i] + last;
        const n = i - start + 1;
        if (run < o.stale) {
          if (traded && prev > 0) {
            if (last > prev) adv[i]++;
            else if (last < prev) dec[i]++;
          }
          if (n >= K) {
            n50[i]++;
            if (last * K > (P[i + 1] - P[i + 1 - K]) * (1 + 1e-9)) up50[i]++;
          }
          if (n > L) {
            // Cửa sổ [i − L, i − 1].
            while (hMax < qMax.length && qMax[hMax] < i - L) hMax++;
            while (hMin < qMin.length && qMin[hMin] < i - L) hMin++;
            hiLoN[i]++;
            if (traded) {
              if (last > carried[qMax[hMax]]) hi[i]++;
              else if (last < carried[qMin[hMin]]) lo[i]++;
            }
          }
        }
        // Thêm phiên i vào hàng đợi (cho các phiên sau).
        while (qMax.length > hMax && carried[qMax[qMax.length - 1]] <= last) qMax.pop();
        qMax.push(i);
        while (qMin.length > hMin && carried[qMin[qMin.length - 1]] >= last) qMin.pop();
        qMin.push(i);
      }
    });
    return { dates: dates.slice(), adv: adv, dec: dec, hi: hi, lo: lo, hiLoN: hiLoN, up50: up50, n50: n50 };
  }

  // Đếm → giá trị thô của 3 thành phần thị trường theo lịch dates của bảng giá.
  function marketRaw(cnt, o) {
    o = Object.assign({}, DEFAULTS, o);
    const D = cnt.dates.length;
    const strength = [], breadth = [], ma50 = [];
    for (let i = 0; i < D; i++) {
      ma50.push(cnt.n50[i] ? cnt.up50[i] / cnt.n50[i] * 100 : null);
      if (i < o.sumLen - 1) { strength.push(null); breadth.push(null); continue; }
      let a = 0, d = 0, h = 0, l = 0, okHl = true;
      for (let j = i - o.sumLen + 1; j <= i; j++) {
        a += cnt.adv[j]; d += cnt.dec[j]; h += cnt.hi[j]; l += cnt.lo[j];
        if (!cnt.hiLoN[j]) okHl = false;
      }
      breadth.push(a + d ? (a - d) / (a + d) * 100 : null);
      strength.push(okHl ? (h + l ? (h - l) / (h + l) * 100 : 0) : null);
    }
    return { strength: strength, breadth: breadth, ma50: ma50 };
  }

  // Tổng hợp. input = { index: nến ngày VN-Index (không có phiên đang diễn ra), store: bảng giá toàn thị trường | null }
  // → { dates, value: [0–100 | null], n: [số thành phần], comps: { id: { raw, score } }, vix, vixAvg, close, counts, partial }.
  // Lịch = lịch bảng giá (khi có), không thì lịch VN-Index (chỉ 3 thành phần VN-Index, partial = true).
  function compute(input, opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const ix = indexRaw(input && input.index, o);
    const ixScore = {};
    COMPONENTS.filter((c) => c.src === 'index').forEach(function (c) { ixScore[c.id] = scoreSeries(ix.raw[c.id], o, c.invert); });
    const store = input && input.store && input.store.dates && input.store.dates.length ? input.store : null;
    let dates, counts = null, mRaw = null, mScore = {};
    if (store) {
      counts = marketCounts(store, o);
      mRaw = marketRaw(counts, o);
      COMPONENTS.filter((c) => c.src === 'market').forEach(function (c) { mScore[c.id] = scoreSeries(mRaw[c.id], o, c.invert); });
      dates = counts.dates;
    } else dates = ix.dates;
    const at = {};
    ix.dates.forEach((d, i) => { at[d] = i; });
    const comps = {};
    COMPONENTS.forEach(function (c) { comps[c.id] = { raw: [], score: [] }; });
    const value = [], n = [], vix = [], vixAvg = [], close = [];
    dates.forEach(function (d, j) {
      const i = at[d];
      let s = 0, k = 0;
      COMPONENTS.forEach(function (c) {
        let raw = null, sc = null;
        if (c.src === 'index') { if (i != null) { raw = ix.raw[c.id][i]; sc = ixScore[c.id][i]; } }
        else if (mRaw) { raw = mRaw[c.id][j]; sc = mScore[c.id][j]; }
        comps[c.id].raw.push(raw);
        comps[c.id].score.push(sc);
        if (sc != null) { s += sc; k++; }
      });
      n.push(k);
      value.push(k >= o.minComps ? Math.round(s / k) : null);
      vix.push(i != null ? ix.vix[i] : null);
      vixAvg.push(i != null ? ix.vixAvg[i] : null);
      close.push(i != null ? ix.close[i] : null);
    });
    return { dates: dates, value: value, n: n, comps: comps, vix: vix, vixAvg: vixAvg, close: close, counts: counts, partial: !store };
  }

  // Giá trị phiên lùi `back` phiên từ phiên cuối có chỉ số (0 = mới nhất) → { date, value, level, label } | null.
  function at(res, back) {
    if (!res) return null;
    let last = -1;
    for (let i = res.value.length - 1; i >= 0; i--) if (res.value[i] != null) { last = i; break; }
    const i = last - (back || 0);
    if (last < 0 || i < 0 || res.value[i] == null) return null;
    const l = level(res.value[i]);
    return { index: i, date: res.dates[i], value: res.value[i], level: l.level, label: l.label };
  }

  // Câu mô tả giá trị thô của một thành phần.
  function describe(id, raw, res, i) {
    if (raw == null) return 'Chưa đủ dữ liệu';
    const f = (v, d) => (v > 0 ? '+' : '') + v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    const g = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    switch (id) {
      case 'momentum': return 'VN-Index ' + (raw >= 0 ? 'cao hơn' : 'thấp hơn') + ' MA125 ' + g(Math.abs(raw), 1) + '%';
      case 'vol': {
        const v = res && res.vix[i], a = res && res.vixAvg[i];
        return (v != null ? 'Biến động ' + g(v, 1) + '%/năm' : 'Biến động') + (a != null ? ', TB 50 phiên ' + g(a, 1) + '%' : '') + ' (' + f(raw, 0) + '%)';
      }
      case 'volume': return 'Chênh KL phiên tăng − giảm ' + f(raw, 0) + '% (20 phiên)';
      case 'strength': {
        const c = res && res.counts;
        if (c && i != null) {
          let h = 0, l = 0;
          for (let j = Math.max(0, i - DEFAULTS.sumLen + 1); j <= i; j++) { h += c.hi[j]; l += c.lo[j]; }
          return h + ' lượt lập đỉnh, ' + l + ' lượt lập đáy (10 phiên)';
        }
        return 'Chênh ' + f(raw, 0) + '%';
      }
      case 'breadth': {
        const c = res && res.counts;
        if (c && i != null) {
          let a = 0, d = 0;
          for (let j = Math.max(0, i - DEFAULTS.sumLen + 1); j <= i; j++) { a += c.adv[j]; d += c.dec[j]; }
          return a.toLocaleString('vi-VN') + ' lượt tăng, ' + d.toLocaleString('vi-VN') + ' lượt giảm (10 phiên)';
        }
        return 'Chênh ' + f(raw, 0) + '%';
      }
      case 'ma50': return g(raw, 1) + '% mã trên MA50';
      default: return String(raw);
    }
  }

  VST.fearGreed = {
    LEVELS: LEVELS, COMPONENTS: COMPONENTS, DEFAULTS: DEFAULTS, GAUGE_BOUNDS: GAUGE_BOUNDS,
    level: level, pctRank: pctRank, scoreSeries: scoreSeries, indexRaw: indexRaw, marketCounts: marketCounts,
    marketRaw: marketRaw, compute: compute, at: at, describe: describe, dateKey: dateKey,
  };
})();
