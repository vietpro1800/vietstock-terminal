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
// Bản MỘT MÃ (thẻ ở Tổng quan một mã, computeSymbol): không có độ rộng thị trường nên dùng 6 thành phần tính từ chính nến ngày của mã
// (SYMBOL_COMPONENTS): đà so MA125, biến động kiểu VIX của chính mã, KL phiên tăng/giảm, vị trí trong biên độ 52 tuần, RSI 14, mạnh/yếu so với
// VN-Index 20 phiên. Cùng cách chấm (phân vị 250 phiên của chính mã), cùng 5 mức.
// Lịch sử dài (3 năm, 5 năm, toàn bộ): thành phần VN-Index / một mã có lịch sử từ năm 2000; 3 thành phần toàn thị trường chỉ có trong
// khoảng của kho giá (~330 phiên) → các phiên cũ hơn tính trên những thành phần có điểm (≥ minComps), số thành phần ghi ở n[i].
// Phiên đang diễn ra: nến VN-Index hôm nay (KL quy ra ước tính cả phiên) + một cột giá realtime ghép vào cuối BẢN SAO bảng giá (withLive,
// không đụng kho giá đóng cửa). Chưa nhận đủ giá realtime thì 3 thành phần toàn thị trường giữ nguyên số phiên trước (input.held).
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
      how: 'Số mã tăng trừ số mã giảm, cộng 10 phiên, chia tổng số mã tăng và giảm toàn thị trường.' },
    { id: 'ma50', name: 'Mã trên MA50', src: 'market',
      how: 'Tỷ lệ mã toàn thị trường có giá đóng cửa trên đường trung bình 50 phiên.' },
  ];
  // Bản một mã: thay 3 thành phần toàn thị trường bằng 3 thành phần của chính mã.
  const SYMBOL_COMPONENTS = [
    { id: 'momentum', name: 'Đà tăng', src: 'symbol',
      how: 'Giá đóng cửa so với đường trung bình 125 phiên của chính mã. Càng cao hơn đường này càng tham lam.' },
    { id: 'vol', name: 'Biến động (kiểu VIX)', src: 'symbol', invert: true,
      how: 'Độ lệch chuẩn lợi suất ngày 20 phiên của mã, năm hóa, so với trung bình 50 phiên của chính nó. Biến động tăng vọt là sợ hãi.' },
    { id: 'volume', name: 'Khối lượng tăng/giảm', src: 'symbol',
      how: 'Khối lượng các phiên mã tăng trừ các phiên giảm, chia tổng khối lượng 20 phiên.' },
    { id: 'range52', name: 'Vị trí trong biên độ 52 tuần', src: 'symbol',
      how: 'Giá đóng cửa nằm ở đâu giữa giá thấp nhất (0%) và cao nhất (100%) của 250 phiên gần nhất.' },
    { id: 'rsi', name: 'Sức mạnh giá (RSI 14)', src: 'symbol',
      how: 'Chỉ báo RSI 14 phiên (Wilder). RSI cao là lực mua áp đảo.' },
    { id: 'rel', name: 'Mạnh/yếu so với VN-Index', src: 'symbol',
      how: 'Mức tăng giảm 20 phiên của mã trừ mức tăng giảm của VN-Index cùng kỳ (điểm %). Mạnh hơn thị trường là tham lam.' },
  ];
  const DEFAULTS = {
    window: 250,     // số phiên so sánh khi chấm điểm (phân vị)
    minHist: 20,     // cần ít nhất ngần này giá trị để chấm
    minComps: 3,     // cần ít nhất ngần này thành phần để có chỉ số
    maLen: 125, volLen: 20, volAvg: 50, volumeLen: 20, sumLen: 10, hiLoLen: 250, breadthMa: 50, stale: 20,
    annual: 252, rsiLen: 14, relLen: 20,
    refDiff: 0.015, minLive: 100, liveShare: 0.3, // giá trong phiên (withLive): ngưỡng lệch tham chiếu, số mã tối thiểu có giá realtime
  };
  const GAUGE_BOUNDS = [0, 25, 45, 56, 76, 100];

  // 'YYYY-MM-DD' giờ VN của mốc Unix giây; nhớ sẵn theo ngày (gọi cho từng nến của ~1.500 mã: new Date + toISOString chậm gấp ~30 lần).
  const DAY_KEYS = {};
  function dateKey(t) { const d = Math.floor((t + 25200) / 86400); let s = DAY_KEYS[d]; if (s === undefined) s = DAY_KEYS[d] = new Date(d * 86400000).toISOString().slice(0, 10); return s; }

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
      const x = raw[i];
      if (x == null) continue;
      let lt = 0, eq = 0, n = 0;
      for (let k = Math.max(0, i - o.window + 1); k <= i; k++) {
        const v = raw[k];
        if (v == null) continue;
        n++;
        if (v < x) lt++;
        else if (v === x) eq++;
      }
      if (n < o.minHist) continue;
      const p = (lt + eq / 2) / n * 100;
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

  // Nến ngày VN-Index (nến cuối có thể là phiên đang diễn ra) → { dates, close, vix (biến động 20 phiên năm hóa, %), raw: { momentum, vol, volume } }.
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
    return { dates: dates, close: close, volu: volu, vix: vix, vixAvg: vixAvg, raw: { momentum: momentum, vol: vol, volume: volume } };
  }

  // Ghép giá realtime của phiên `date` vào cuối bản sao bảng giá. quoteOf(mã) → { price, ref } | null (null = hôm nay chưa khớp).
  // ref (tham chiếu) lệch giá đóng cửa trước > 1,5% ở HOSE/HNX = chia tách / cổ tức → quy giá về cùng gốc với kho (UPCoM tham chiếu
  // là giá bình quân nên bỏ qua). → { store, priced (số mã có giá), silent ([sàn] phiên trước có > 20 mã khớp mà hôm nay chưa mã nào có giá), ok (đủ mã để tính: ≥ minLive và ≥ liveShare số mã khớp phiên trước) }.
  function withLive(store, date, quoteOf, o) {
    o = Object.assign({}, DEFAULTS, o);
    const syms = {};
    const D = store.dates.length;
    let priced = 0, traded = 0;
    const was = {}, has = {}; // số mã khớp phiên trước / có giá hôm nay theo sàn
    const X = VST.exchanges || null;
    Object.keys(store.syms).forEach(function (s) {
      const x = store.syms[s], c = x.c, ex = X ? X.of(s, x.ex, date) : String(x.ex).toLowerCase();
      // Mã đang nghỉ để chuyển sàn: không có giá hôm nay là đúng, không tính là nguồn giá thiếu.
      if (X && X.halted(s, date)) { syms[s] = { ex: x.ex, c: c.concat(null) }; return; }
      if (c[D - 1] > 0) { traded++; was[ex] = (was[ex] || 0) + 1; }
      const q = quoteOf ? quoteOf(s) : null;
      let p = q && q.price > 0 ? +q.price : null;
      if (p) {
        priced++;
        has[ex] = 1;
        if (q.ref > 0 && ex !== 'upcom') {
          let last = 0;
          for (let i = D - 1; i >= 0 && !last; i--) if (c[i] > 0) last = +c[i];
          if (last && Math.abs(q.ref / last - 1) > o.refDiff) p = p * last / q.ref;
        }
      }
      syms[s] = { ex: x.ex, c: c.concat(p) };
    });
    return { store: { dates: store.dates.concat(date), syms: syms }, priced: priced, silent: Object.keys(was).filter((e) => was[e] > 20 && !has[e]), ok: priced >= Math.max(o.minLive, traded * o.liveShare) };
  }

  // Ghép nến gần nhất (tail) vào dãy nến dài (base): cùng ngày lấy nến có KL lớn hơn (KL phiên chỉ tăng), ngày mới hơn thì nối thêm.
  function mergeBars(base, tail) {
    if (!base || !base.length) return tail || [];
    if (!tail || !tail.length) return base;
    const out = base.slice();
    let last = dateKey(out[out.length - 1].time);
    tail.forEach(function (b) {
      if (!b || !(b.close > 0)) return;
      const d = dateKey(b.time);
      if (d === last) { if ((+b.volume || 0) >= (+out[out.length - 1].volume || 0)) out[out.length - 1] = b; }
      else if (d > last) { out.push(b); last = d; }
    });
    return out;
  }

  // Nhãn của phiên chưa chốt theo giờ VN. at = lúc nhận giá gần nhất (ms).
  function liveNote(date, now, at) {
    const m = Math.floor((now / 60000 + 420) % 1440);
    const d = date.slice(8, 10) + '/' + date.slice(5, 7);
    if (dateKey(now / 1000) !== date || m >= 885) return 'Phiên ' + d + ' · tạm tính, chờ giá chốt';
    if (m >= 690 && m < 780) return 'Nghỉ trưa ' + d + ' · tạm tính';
    const t = new Date((at || now) + 7 * 3600000).toISOString().slice(11, 16);
    return 'Đang chạy ' + d + ' · ' + t;
  }

  // Bảng giá đóng cửa toàn thị trường → đếm mỗi phiên: { dates, adv, dec, hi, lo, hiLoN (số mã đủ 250 phiên), up50, n50 }.
  function marketCounts(store, o) {
    o = Object.assign({}, DEFAULTS, o);
    const dates = (store && store.dates) || [];
    const D = dates.length;
    const z = () => new Array(D).fill(0);
    const adv = z(), dec = z(), hi = z(), lo = z(), hiLoN = z(), up50 = z(), n50 = z();
    const syms = (store && store.syms) || {};
    const X = VST.exchanges || null; // phiên mã HNX nghỉ để chuyển sang HOSE: không tính là mất thanh khoản
    const off = dates.map((d) => !!X && X.HALT.indexOf(d) >= 0);
    const L = o.hiLoLen - 1; // số phiên trước để so đỉnh/đáy
    const K = o.breadthMa;
    Object.keys(syms).forEach(function (sym) {
      const c = syms[sym] && syms[sym].c;
      if (!c) return;
      let start = -1;
      for (let i = 0; i < D; i++) if (c[i] > 0) { start = i; break; }
      if (start < 0) return;
      const moved = !!X && X.has(sym);
      const carried = new Float64Array(D);
      const P = new Float64Array(D + 1); // tổng tiền tố giá đã giữ
      // Hàng đợi đơn điệu (chỉ số) cho max / min của L phiên trước.
      const qMax = [], qMin = [];
      let hMax = 0, hMin = 0;
      let last = 0, run = 0;
      for (let i = start; i < D; i++) {
        const traded = c[i] > 0;
        const prev = last;
        if (traded) { last = +c[i]; run = 0; } else if (!(moved && off[i])) run++;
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

  // Tổng hợp. input = { index: nến ngày VN-Index (nến cuối có thể là phiên đang diễn ra), store: bảng giá toàn thị trường | null,
  //   held: 'YYYY-MM-DD' | null = phiên cuối của bảng giá chưa đủ giá realtime → 3 thành phần toàn thị trường giữ số phiên trước }
  // → { dates, value: [0–100 | null], n: [số thành phần], comps: { id: { raw, score } }, vix, vixAvg, close, counts, partial, components, label }.
  // Lịch = hợp lịch VN-Index và lịch bảng giá, đến phiên cuối của bảng giá: phiên trước bảng giá chỉ có 3 thành phần VN-Index (n = 3).
  // Không có bảng giá → chỉ 3 thành phần VN-Index, partial = true. marketFrom = phiên đầu có điểm thành phần toàn thị trường
  // (trước đó chỉ có 3 thành phần VN-Index).
  function compute(input, opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const ix = indexRaw(input && input.index, o);
    const ixScore = {};
    COMPONENTS.filter((c) => c.src === 'index').forEach(function (c) { ixScore[c.id] = scoreSeries(ix.raw[c.id], o, c.invert); });
    const store = input && input.store && input.store.dates && input.store.dates.length ? input.store : null;
    let counts = null, mRaw = null;
    const mScore = {}, mAt = {};
    let dates = ix.dates;
    if (store) {
      counts = marketCounts(store, o);
      mRaw = marketRaw(counts, o);
      const L = counts.dates.length - 1;
      if (input.held && L > 0 && counts.dates[L] === input.held) Object.keys(mRaw).forEach((k) => { mRaw[k][L] = mRaw[k][L - 1]; });
      COMPONENTS.filter((c) => c.src === 'market').forEach(function (c) { mScore[c.id] = scoreSeries(mRaw[c.id], o, c.invert); });
      counts.dates.forEach((d, j) => { mAt[d] = j; });
      // Không vượt phiên cuối của bảng giá (bảng giá có thể chậm hơn VN-Index 1 phiên: giữ đủ 6 thành phần cho phiên mới nhất).
      const seen = {}, end = counts.dates[counts.dates.length - 1];
      dates = ix.dates.concat(counts.dates).filter((d) => d <= end && (seen[d] ? false : (seen[d] = true))).sort();
    }
    const at = {};
    ix.dates.forEach((d, i) => { at[d] = i; });
    const comps = {};
    COMPONENTS.forEach(function (c) { comps[c.id] = { raw: [], score: [] }; });
    const value = [], n = [], vix = [], vixAvg = [], close = [];
    let marketFrom = null;
    const mIds = COMPONENTS.filter((c) => c.src === 'market').map((c) => c.id);
    dates.forEach(function (d) {
      const i = at[d], j = mAt[d];
      let s = 0, k = 0;
      COMPONENTS.forEach(function (c) {
        let raw = null, sc = null;
        if (c.src === 'index') { if (i != null) { raw = ix.raw[c.id][i]; sc = ixScore[c.id][i]; } }
        else if (mRaw && j != null) { raw = mRaw[c.id][j]; sc = mScore[c.id][j]; }
        comps[c.id].raw.push(raw);
        comps[c.id].score.push(sc);
        if (sc != null) { s += sc; k++; }
      });
      n.push(k);
      value.push(k >= o.minComps ? Math.round(s / k) : null);
      vix.push(i != null ? ix.vix[i] : null);
      vixAvg.push(i != null ? ix.vixAvg[i] : null);
      close.push(i != null ? ix.close[i] : null);
      if (marketFrom == null && mRaw && mIds.some((id) => comps[id].score[comps[id].score.length - 1] != null)) marketFrom = d;
    });
    return { dates: dates, value: value, n: n, comps: comps, vix: vix, vixAvg: vixAvg, close: close, counts: counts,
      partial: !store, components: COMPONENTS, label: 'VN-Index', marketFrom: marketFrom };
  }

  // RSI Wilder (chu kỳ k) trên chuỗi giá đóng cửa.
  function rsi(close, k) {
    const out = new Array(close.length).fill(null);
    let g = 0, l = 0;
    for (let i = 1; i < close.length; i++) {
      const d = close[i] - close[i - 1];
      const up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
      if (i <= k) {
        g += up; l += dn;
        if (i === k) { g /= k; l /= k; out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); }
        continue;
      }
      g = (g * (k - 1) + up) / k;
      l = (l * (k - 1) + dn) / k;
      out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
    }
    return out;
  }

  // Bản một mã. input = { bars: nến ngày của mã (nến cuối có thể là phiên đang diễn ra), index: nến ngày VN-Index | null, symbol, isIndex }
  // → cùng dạng kết quả với compute (components = SYMBOL_COMPONENTS, label = mã, counts = null, partial = false).
  // isIndex = mã chính là VN-Index → bỏ thành phần so với VN-Index (luôn 0).
  function computeSymbol(input, opts) {
    const o = Object.assign({}, DEFAULTS, opts);
    const sx = indexRaw(input && input.bars, o);
    const D = sx.dates.length;
    const range52 = new Array(D).fill(null);
    const L = o.hiLoLen;
    for (let i = L - 1; i < D; i++) {
      let hi = -Infinity, lo = Infinity;
      for (let j = i - L + 1; j <= i; j++) { const c = sx.close[j]; if (c > hi) hi = c; if (c < lo) lo = c; }
      range52[i] = hi > lo ? (sx.close[i] - lo) / (hi - lo) * 100 : 50;
    }
    const rs = rsi(sx.close, o.rsiLen);
    const rel = new Array(D).fill(null);
    if (input && input.index && !input.isIndex) {
      const ix = indexRaw(input.index, o);
      const at = {};
      ix.dates.forEach((d, i) => { at[d] = i; });
      const R = o.relLen;
      for (let i = R; i < D; i++) {
        const a = at[sx.dates[i]], b = at[sx.dates[i - R]];
        if (a == null || b == null) continue;
        rel[i] = ((sx.close[i] / sx.close[i - R]) - (ix.close[a] / ix.close[b])) * 100;
      }
    }
    const raw = { momentum: sx.raw.momentum, vol: sx.raw.vol, volume: sx.raw.volume, range52: range52, rsi: rs, rel: rel };
    const comps = {};
    SYMBOL_COMPONENTS.forEach(function (c) { comps[c.id] = { raw: raw[c.id], score: scoreSeries(raw[c.id], o, c.invert) }; });
    const value = [], n = [];
    for (let i = 0; i < D; i++) {
      let s = 0, k = 0;
      SYMBOL_COMPONENTS.forEach(function (c) { const sc = comps[c.id].score[i]; if (sc != null) { s += sc; k++; } });
      n.push(k);
      value.push(k >= o.minComps ? Math.round(s / k) : null);
    }
    const label = (input && input.symbol) || 'Mã';
    return { dates: sx.dates, value: value, n: n, comps: comps, vix: sx.vix, vixAvg: sx.vixAvg, close: sx.close, counts: null,
      partial: false, components: SYMBOL_COMPONENTS, label: label, marketFrom: null, noRel: !!(input && input.isIndex) };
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

  // Gộp điểm khi quá nhiều cột để vẽ (khung 3 năm, 5 năm, toàn bộ): mỗi nhóm k phiên liền nhau, nhóm xếp từ phiên mới nhất
  // (nhóm cuối kết thúc ở phiên cuối; nhóm đầu có thể ít phiên hơn). points = [{ date, value, n, close }]
  // → [{ date (phiên đầu), end (phiên cuối), value (TB làm tròn), n (ít nhất trong nhóm), close (phiên cuối), count }].
  function buckets(points, max) {
    const list = points || [];
    if (!max || list.length <= max) return list.map((p) => Object.assign({}, p, { end: p.date, count: 1 }));
    const k = Math.ceil(list.length / max);
    const out = [];
    for (let e = list.length; e > 0; e -= k) {
      const g = list.slice(Math.max(0, e - k), e);
      let s = 0, n = Infinity;
      g.forEach((p) => { s += p.value; if (p.n < n) n = p.n; });
      out.unshift({ date: g[0].date, end: g[g.length - 1].date, value: Math.round(s / g.length), n: n, close: g[g.length - 1].close, count: g.length });
    }
    return out;
  }

  // Câu mô tả giá trị thô của một thành phần.
  function describe(id, raw, res, i) {
    if (raw == null) return 'Chưa đủ dữ liệu';
    const f = (v, d) => (v > 0 ? '+' : '') + v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    const g = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    switch (id) {
      case 'momentum': return ((res && res.label) || 'VN-Index') + ' ' + (raw >= 0 ? 'cao hơn' : 'thấp hơn') + ' MA125 ' + g(Math.abs(raw), 1) + '%';
      case 'vol': {
        const v = res && res.vix[i], a = res && res.vixAvg[i];
        return (v != null ? 'Biến động ' + g(v, 1) + '%/năm' : 'Biến động') + (a != null ? ', TB 50 phiên ' + g(a, 1) + '%' : '') + ' (' + f(raw, 0) + '%)';
      }
      case 'volume': return 'Chênh KL phiên tăng − giảm ' + f(raw, 0) + '% (20 phiên)';
      case 'strength': {
        const c = res && res.counts;
        // i là vị trí trên lịch chung (VN-Index dài hơn bảng giá) → đổi sang vị trí của bảng giá theo ngày.
        const end = c && i != null ? c.dates.indexOf(res.dates[i]) : -1;
        if (end >= 0) {
          let h = 0, l = 0;
          for (let j = Math.max(0, end - DEFAULTS.sumLen + 1); j <= end; j++) { h += c.hi[j]; l += c.lo[j]; }
          return h + ' lượt lập đỉnh, ' + l + ' lượt lập đáy (10 phiên)';
        }
        return 'Chênh ' + f(raw, 0) + '%';
      }
      case 'breadth': {
        const c = res && res.counts;
        const end = c && i != null ? c.dates.indexOf(res.dates[i]) : -1;
        if (end >= 0) {
          let a = 0, d = 0;
          for (let j = Math.max(0, end - DEFAULTS.sumLen + 1); j <= end; j++) { a += c.adv[j]; d += c.dec[j]; }
          return a.toLocaleString('vi-VN') + ' lượt tăng, ' + d.toLocaleString('vi-VN') + ' lượt giảm (10 phiên)';
        }
        return 'Chênh ' + f(raw, 0) + '%';
      }
      case 'ma50': return g(raw, 1) + '% mã trên MA50';
      case 'range52': return 'Ở ' + g(raw, 0) + '% biên độ 52 tuần';
      case 'rsi': return 'RSI 14 = ' + g(raw, 0);
      case 'rel': return (raw >= 0 ? 'Mạnh hơn' : 'Yếu hơn') + ' VN-Index ' + g(Math.abs(raw), 1) + ' điểm % (20 phiên)';
      default: return String(raw);
    }
  }

  VST.fearGreed = {
    LEVELS: LEVELS, COMPONENTS: COMPONENTS, SYMBOL_COMPONENTS: SYMBOL_COMPONENTS, DEFAULTS: DEFAULTS, GAUGE_BOUNDS: GAUGE_BOUNDS,
    level: level, pctRank: pctRank, scoreSeries: scoreSeries, indexRaw: indexRaw, marketCounts: marketCounts,
    marketRaw: marketRaw, compute: compute, computeSymbol: computeSymbol, rsi: rsi, buckets: buckets, at: at, withLive: withLive, mergeBars: mergeBars, liveNote: liveNote, describe: describe, dateKey: dateKey,
  };
})();
