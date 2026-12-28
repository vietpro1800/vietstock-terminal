// AI Art (trước là "Tự vẽ") trên Đồ thị kỹ thuật: tìm đỉnh / đáy rồi suy ra 27 loại hình: đường xu hướng, kênh giá, Fibonacci thoái lui / mở rộng,
// hỗ trợ / kháng cự, điểm xoay Pivot, mô hình giá, mô hình Harmonic, vùng cung cầu, Order block / FVG, khoảng trống giá, kênh hồi quy,
// phân kỳ RSI / MACD, sóng Elliott (gợi ý), vùng khối lượng lớn, mô hình nến và kịch bản giao dịch.
// Toàn bộ là thuật toán quy tắc cố định viết bằng code (không gọi mô hình ngôn ngữ), chạy trên máy người xem.
// Phần tính (VST.chartAuto.analyze và các hàm con) là hàm thuần để kiểm thử bằng Node: tests/chart-auto.test.js.
// Phần vẽ (overlay vstAuto*) chỉ đăng ký khi thư viện KLineChart đã nạp; chart.js tạo các hình theo kết quả phân tích.
// Độ tin cậy được chỉnh theo kết quả đo trên giá thật (hàm calibrate); cách đo và bảng kết quả ở js/chart-auto-check.js.
// Nến đầu vào: [{ timestamp, open, high, low, close, volume }] tăng dần theo thời gian. Mọi chỉ số `i` là vị trí nến trong mảng đó.
window.VST = window.VST || {};

VST.chartAuto = (function () {
  const KC = typeof window !== 'undefined' ? window.klinecharts : null;
  const I = () => VST.indicators;

  // Các mục trong nút "AI Art" (thứ tự hiển thị).
  // g: nhóm hiển thị trong hộp chọn.
  const ITEMS = [
    { key: 'trend', g: 'Xu hướng', label: 'Đường xu hướng và kênh giá', hint: 'Nối các đáy (hỗ trợ) và các đỉnh (kháng cự) gần nhất mà giá chưa đóng cửa xuyên qua' },
    { key: 'struct', g: 'Xu hướng', label: 'Cấu trúc thị trường', hint: 'Đỉnh / đáy cao dần hay thấp dần (HH, HL, LH, LL), BOS là phá vỡ theo xu hướng, CHoCH là dấu hiệu đổi chiều đầu tiên' },
    { key: 'reg', g: 'Xu hướng', label: 'Kênh hồi quy', hint: 'Đường hồi quy giá đóng cửa từ đầu xu hướng hiện tại, hai biên ± 2 độ lệch chuẩn' },
    { key: 'pitch', g: 'Xu hướng', label: 'Chĩa ba Andrews', hint: 'Đường giữa và hai nhánh từ 3 điểm xoay; tự chọn kiểu chuẩn, Schiff hoặc Schiff sửa hợp với giá nhất' },
    { key: 'sr', g: 'Mức giá', label: 'Vùng hỗ trợ, kháng cự', hint: 'Mức giá đã chạm từ 2 lần trở lên' },
    { key: 'keylv', g: 'Mức giá', label: 'Mốc giá quan trọng', hint: 'Đỉnh / đáy hôm qua, tuần trước, tháng trước, 52 tuần, mở cửa đầu năm (tùy khung thời gian)' },
    { key: 'conf', g: 'Mức giá', label: 'Vùng hội tụ', hint: 'Nơi từ 3 phương pháp độc lập trở lên cho cùng một mức giá: hỗ trợ / kháng cự, Fibonacci, Pivot, VWAP neo, khối lượng, đường xu hướng, MA…' },
    { key: 'pivot', g: 'Mức giá', label: 'Điểm xoay Pivot', hint: 'Pivot cổ điển (P, R1–R3, S1–S3) và Camarilla (H3, H4, L3, L4) theo kỳ trước: ngày (khung phút), tháng (khung ngày), năm (khung tuần, tháng)' },
    { key: 'vp', g: 'Mức giá', label: 'Vùng khối lượng lớn', hint: 'Mức giá khớp nhiều khối lượng nhất (POC) và vùng giá trị 70%' },
    { key: 'avwap', g: 'Mức giá', label: 'VWAP neo', hint: 'Giá trung bình theo khối lượng tính từ đỉnh, đáy và phiên khối lượng lớn nhất gần đây' },
    { key: 'patterns', g: 'Mô hình', label: 'Mô hình giá', hint: 'Hai đỉnh / đáy, ba đỉnh / đáy, vai đầu vai, tam giác, nêm, chữ nhật, mở rộng, cờ, cờ đuôi nheo, cốc tay cầm (xuôi và ngược), kèm giá mục tiêu và mức hỏng mô hình' },
    { key: 'candles', g: 'Mô hình', label: 'Mô hình nến', hint: '18 mẫu đảo chiều: nhấn chìm, búa, sao băng, sao mai / hôm, xuyên thấu, mây đen, ba lính trắng, ba quạ đen, harami, nhíp, doji…' },
    { key: 'darvas', g: 'Mô hình', label: 'Hộp Darvas', hint: 'Hộp giá đi ngang theo quy tắc 3 nến của Nicolas Darvas; đóng cửa ra khỏi hộp là tín hiệu' },
    { key: 'harmonic', g: 'Mô hình', label: 'Mô hình Harmonic', hint: 'Gartley, Bat, Butterfly, Crab, Shark, Cypher, AB=CD theo tỷ lệ Fibonacci của các điểm X–A–B–C–D, kèm vùng đảo chiều; chưa tới D thì chiếu trước vùng D. Hay báo sai, chỉ để tham khảo' },
    { key: 'elliott', g: 'Mô hình', label: 'Sóng Elliott (gợi ý)', hint: 'Đánh số sóng 1–5 và a–b–c theo quy tắc cơ bản; mới xong sóng 4 thì chiếu vùng mục tiêu sóng 5. Hay sai, chỉ để tham khảo' },
    { key: 'wyckoff', g: 'Mô hình', label: 'Tích lũy, phân phối Wyckoff (gợi ý)', hint: 'Vùng đi ngang sau một nhịp mạnh kết thúc bằng khối lượng rất lớn, đánh dấu SC, AR, ST, Spring, SOS (hoặc BC, UT, SOW). Rút gọn theo quy tắc, chỉ để tham khảo' },
    { key: 'fib', g: 'Fibonacci', label: 'Fibonacci tự động', hint: 'Fibonacci thoái lui theo sóng lớn gần nhất' },
    { key: 'fibExt', g: 'Fibonacci', label: 'Fibonacci mở rộng', hint: 'Mục tiêu giá 1 / 1,272 / 1,618 / 2 theo sóng A–B và nhịp điều chỉnh C gần nhất' },
    { key: 'fibFan', g: 'Fibonacci', label: 'Quạt Fibonacci', hint: 'Các tia 0,382 / 0,5 / 0,618 từ đầu sóng lớn gần nhất' },
    { key: 'fibTime', g: 'Fibonacci', label: 'Vùng thời gian Fibonacci', hint: 'Các mốc thời gian 0,618 / 1 / 1,618 / 2,618 của một nhịp trước đó, chọn bộ có nhiều mốc đã trùng điểm xoay. Độ tin cậy thấp, chỉ để tham khảo' },
    { key: 'sd', g: 'Dòng tiền', label: 'Vùng cung cầu', hint: 'Vùng nền giá ngay trước một nhịp tăng / giảm mạnh, giá chưa quay lại xuyên qua' },
    { key: 'smc', g: 'Dòng tiền', label: 'Order block và FVG', hint: 'Order block: nến ngược chiều cuối cùng trước nhịp bứt phá vượt đỉnh / thủng đáy. FVG: khoảng trống giá trị 3 nến chưa lấp' },
    { key: 'liq', g: 'Dòng tiền', label: 'Thanh khoản và quét đỉnh đáy', hint: 'Các đỉnh / đáy gần bằng nhau chưa bị vượt (nơi hay đặt lệnh dừng) và các phiên quét qua đỉnh / đáy cũ rồi đóng cửa quay lại' },
    { key: 'gaps', g: 'Dòng tiền', label: 'Khoảng trống giá chưa lấp', hint: 'Gap tăng / giảm mà giá chưa quay về lấp hết' },
    { key: 'volx', g: 'Dòng tiền', label: 'Phiên khối lượng đột biến', hint: 'Khối lượng từ 2,2 lần trung bình 20 phiên trước: bùng nổ mua, xả mạnh, hấp thụ' },
    { key: 'div', g: 'Dòng tiền', label: 'Phân kỳ RSI, MACD', hint: 'Phân kỳ thường (đảo chiều) và phân kỳ ẩn (tiếp diễn): đỉnh / đáy của giá và chỉ báo đi ngược nhau. Bật chỉ báo RSI, MACD để thấy cả đường trên khung chỉ báo' },
    { key: 'plan', g: 'Giao dịch', label: 'Kịch bản và điểm vào lệnh', hint: 'Vượt kháng cự / thủng hỗ trợ thì đi đâu, kèm điểm mua, mục tiêu, cắt lỗ và tỷ lệ lời / lỗ' },
  ];
  // Bộ chọn nhanh trong hộp AI Art.
  const PRESETS = [
    { id: 'basic', label: 'Cơ bản', keys: ['trend', 'sr', 'patterns', 'plan'] },
    { id: 'momentum', label: 'Theo đà', keys: ['struct', 'darvas', 'volx'] }, // nhóm duy nhất đo được hơn ngẫu nhiên (js/chart-auto-check.js MEASURED)
    { id: 'money', label: 'Dòng tiền', keys: ['struct', 'smc', 'liq', 'volx', 'avwap'] },
    { id: 'fibo', label: 'Fibonacci', keys: ['fib', 'fibExt', 'conf'] },
    { id: 'levels', label: 'Mức giá', keys: ['sr', 'keylv', 'conf', 'vp'] },
  ];
  const KEYS = ITEMS.map((x) => x.key);

  // ---------- Hàm phụ ----------

  function columns(bars) {
    const n = bars.length;
    const o = new Array(n), h = new Array(n), l = new Array(n), c = new Array(n), v = new Array(n);
    const t = new Array(n);
    for (let i = 0; i < n; i++) { const b = bars[i]; o[i] = b.open; h[i] = b.high; l[i] = b.low; c[i] = b.close; v[i] = b.volume || 0; t[i] = b.timestamp; }
    return { o: o, h: h, l: l, c: c, v: v, t: t, n: n };
  }

  // ATR 14 (Wilder); nến đầu chưa đủ dữ liệu dùng biên độ trung bình của các nến đã có.
  function atrSeries(d) {
    const a = I() && I().atr ? I().atr(d.h, d.l, d.c, 14) : new Array(d.n).fill(null);
    let sum = 0;
    for (let i = 0; i < d.n; i++) {
      sum += d.h[i] - d.l[i];
      if (a[i] == null) a[i] = sum / (i + 1);
    }
    for (let i = 0; i < d.n; i++) if (!(a[i] > 0)) a[i] = Math.max(Math.abs(d.c[i]) * 0.005, 1e-9);
    return a;
  }

  const maxIn = (arr, a, b) => { let m = -Infinity; for (let i = Math.max(0, a); i <= b; i++) if (arr[i] > m) m = arr[i]; return m; };
  const minIn = (arr, a, b) => { let m = Infinity; for (let i = Math.max(0, a); i <= b; i++) if (arr[i] < m) m = arr[i]; return m; };
  const argMax = (arr, a, b) => { let k = -1; for (let i = Math.max(0, a); i <= b; i++) if (k < 0 || arr[i] > arr[k]) k = i; return k; };
  const argMin = (arr, a, b) => { let k = -1; for (let i = Math.max(0, a); i <= b; i++) if (k < 0 || arr[i] < arr[k]) k = i; return k; };

  // Đỉnh / đáy cục bộ (fractal): cao nhất (thấp nhất) so với k nến hai bên.
  function pivots(d, from, k) {
    const out = [];
    for (let i = Math.max(from, k); i <= d.n - 1 - k; i++) {
      let hi = true, lo = true;
      for (let j = 1; j <= k && (hi || lo); j++) {
        if (!(d.h[i] > d.h[i - j]) || d.h[i] < d.h[i + j]) hi = false;
        if (!(d.l[i] < d.l[i - j]) || d.l[i] > d.l[i + j]) lo = false;
      }
      if (hi) out.push({ i: i, type: 'H', price: d.h[i] });
      if (lo) out.push({ i: i, type: 'L', price: d.l[i] });
    }
    return out;
  }

  // ZigZag: đỉnh và đáy xen kẽ, đổi chiều khi giá đi ngược ít nhất dev(i). Điểm cuối là điểm tạm (tentative).
  function zigzag(d, from, dev) {
    const pts = [];
    const n = d.n;
    if (n - from < 3) return pts;
    let trend = 0, hiI = from, loI = from, cand = from;
    for (let i = from + 1; i < n; i++) {
      if (trend === 0) {
        if (d.h[i] > d.h[hiI]) hiI = i;
        if (d.l[i] < d.l[loI]) loI = i;
        if (d.h[hiI] - d.l[loI] >= dev(Math.max(hiI, loI))) {
          if (loI < hiI) { pts.push({ i: loI, type: 'L', price: d.l[loI] }); trend = 1; cand = hiI; }
          else { pts.push({ i: hiI, type: 'H', price: d.h[hiI] }); trend = -1; cand = loI; }
        }
      } else if (trend === 1) {
        if (d.h[i] >= d.h[cand]) cand = i;
        else if (d.h[cand] - d.l[i] >= dev(cand)) { pts.push({ i: cand, type: 'H', price: d.h[cand] }); trend = -1; cand = i; }
      } else {
        if (d.l[i] <= d.l[cand]) cand = i;
        else if (d.h[i] - d.l[cand] >= dev(cand)) { pts.push({ i: cand, type: 'L', price: d.l[cand] }); trend = 1; cand = i; }
      }
    }
    if (trend === 1) pts.push({ i: cand, type: 'H', price: d.h[cand], tentative: true });
    else if (trend === -1) pts.push({ i: cand, type: 'L', price: d.l[cand], tentative: true });
    return pts;
  }

  // Hồi quy tuyến tính trên các cặp (x, y).
  function fit(xs, ys) {
    const n = xs.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (let k = 0; k < n; k++) { sx += xs[k]; sy += ys[k]; sxy += xs[k] * ys[k]; sxx += xs[k] * xs[k]; }
    const den = n * sxx - sx * sx;
    if (!den) return null;
    const m = (n * sxy - sx * sy) / den;
    return { m: m, b: (sy - m * sx) / n };
  }

  const lineAt = (ln, i) => ln.p1.price + ((ln.p2.price - ln.p1.price) * (i - ln.p1.i)) / (ln.p2.i - ln.p1.i || 1);

  // ---------- Độ tin cậy ----------

  // Điểm 0–100 = tổng (tỷ trọng × điểm thành phần 0–1), làm tròn. parts: [[tỷ trọng, điểm, 'lý do khi điểm ≥ 0,5']].
  // Đây là điểm khớp quy tắc (số lần chạm, độ mới, khối lượng…), không phải xác suất thắng.
  function confOf(parts) {
    let s = 0, w = 0;
    const why = [];
    parts.forEach((p) => {
      const v = Math.max(0, Math.min(1, isFinite(p[1]) ? p[1] : 0));
      s += p[0] * v; w += p[0];
      if (p[2] && v >= 0.5) why.push(p[2]);
    });
    return { conf: w ? Math.round((100 * s) / w) : 0, why: why };
  }
  const num = (v) => (Math.round(v * 100) / 100).toString().replace('.', ',');
  const CONF_LEVELS = { high: 65, mid: 45 };
  const confName = (c) => (c >= CONF_LEVELS.high ? 'cao' : c >= CONF_LEVELS.mid ? 'vừa' : 'thấp');

  // Khối lượng TB 20 phiên TRƯỚC phiên i (không tính phiên i); chưa đủ 5 phiên hoặc không có khối lượng → null.
  function volAvg(d, i) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 20); j < i; j++) if (d.v[j] > 0) { s += d.v[j]; c++; }
    return c >= 5 ? s / c : null;
  }
  const relVol = (d, i) => { const a = volAvg(d, i); return a ? d.v[i] / a : null; };

  // Phiên giá bị nhảy do chia tách / thưởng / phát hành thêm mà nguồn chưa điều chỉnh: mở cửa lệch giá đóng cửa trước quá mức
  // không thể xảy ra trong giao dịch thường (limit = biên độ sàn, vd. 0.07; không biết thì 45%). Trả vị trí phiên cuối như vậy, không có thì 0.
  function lastJump(d, limit) {
    const cut = Math.log(1 + (limit > 0 ? Math.max(limit * 1.6, limit + 0.035) : 0.45));
    for (let i = d.n - 1; i > 0; i--) {
      const p = d.c[i - 1];
      if (p > 0 && d.o[i] > 0 && Math.abs(Math.log(d.o[i] / p)) > cut) return i;
    }
    return 0;
  }

  // Độ nổi bật của một đỉnh / đáy: giá phải đi bao nhiêu ATR về phía ngược lại ở cả hai bên (tối đa `win` nến mỗi bên) trước khi bị vượt.
  function prominence(d, atr, p, win) {
    const hi = p.type === 'H', a = atr[p.i];
    const side = (k) => {
      let m = 0;
      for (let j = p.i + k, c = 0; j >= 0 && j < d.n && c < win; j += k, c++) {
        if (hi ? d.h[j] > p.price : d.l[j] < p.price) break;
        m = Math.max(m, hi ? p.price - d.l[j] : d.h[j] - p.price);
      }
      return m / a;
    };
    return Math.min(side(-1), side(1));
  }

  // Đỉnh / đáy có nghĩa: fractal k nến hai bên và độ nổi bật ≥ min ATR.
  function swings(d, atr, from, k, min) {
    return pivots(d, from, k).map((p) => { p.prom = prominence(d, atr, p, 40); return p; }).filter((p) => p.prom >= min);
  }

  // ---------- 1. Đường xu hướng và kênh giá ----------

  // Mỗi cặp đỉnh (đáy) đáng kể cho một đường; giữ đường mà giá đóng cửa chưa xuyên qua, chấm điểm theo số lần chạm riêng biệt,
  // độ khớp, độ mới của lần chạm cuối, độ dài, khoảng cách tới giá hiện tại và khối lượng ở các lần chạm.
  function trendlines(d, atr, from, T) {
    const last = d.n - 1, aL = atr[last];
    const piv = swings(d, atr, from, 3, T.trendProm);
    const scan = (type, until) => {
      const L = type === 'L';
      const pts = piv.filter((p) => p.type === type && p.i <= until);
      const cand = pts.slice(-14);
      const out = [];
      for (let x = 0; x < cand.length; x++) {
        for (let y = x + 1; y < cand.length; y++) {
          const a = cand[x], b = cand[y];
          if (b.i - a.i < 8) continue;
          const m = (b.price - a.price) / (b.i - a.i);
          if (Math.abs(m) > 0.6 * atr[b.i]) continue; // dốc hơn 0,6 ATR mỗi nến: không giữ được lâu
          let ok = true;
          for (let j = a.i; j <= until && ok; j++) {
            const v = a.price + m * (j - a.i), tol = 0.3 * atr[j];
            if (L ? d.c[j] < v - tol : d.c[j] > v + tol) ok = false;
          }
          if (!ok) continue;
          const v1 = a.price + m * (last - a.i);
          if (!(v1 > 0)) continue;
          // Lần chạm riêng biệt: cách nhau ≥ 5 nến, sai số ≤ 0,35 ATR tại nến đó.
          let touches = 0, prev = -99, err = 0, vol = 0, vn = 0, lastT = b.i;
          pts.forEach((p) => {
            if (p.i < a.i) return;
            const e = Math.abs(p.price - (a.price + m * (p.i - a.i))) / (0.35 * atr[p.i]);
            if (e > 1) return;
            if (p.i - prev >= 5) { touches++; err += e; prev = p.i; lastT = p.i; const rv = relVol(d, p.i); if (rv != null) { vol += rv; vn++; } }
          });
          if (touches < 2) continue;
          const dist = Math.abs(v1 - d.c[until]) / aL;
          const q = confOf([
            [35, touches >= 5 ? 1 : touches === 4 ? 0.85 : touches === 3 ? 0.65 : 0.1, touches + ' lần chạm'],
            [15, 1 - err / touches, 'chạm sát đường'],
            [15, 1 - (until - lastT) / 60, 'chạm lần cuối cách ' + (last - lastT) + ' nến'],
            [15, (until - a.i) / 100, 'kéo dài ' + (last - a.i) + ' nến'],
            [15, 1 - Math.max(0, dist - 1) / 6, 'gần giá hiện tại'],
            [5, vn ? vol / vn - 0.6 : 0, 'khối lượng tăng khi chạm'],
          ]);
          out.push({ kind: L ? 'support' : 'resistance', p1: { i: a.i, price: a.price }, p2: { i: b.i, price: b.price }, touches: touches,
            conf: q.conf, why: q.why, at: v1, m: m, dist: dist });
        }
      }
      return out.sort((u, v) => v.conf - u.conf || v.p2.i - u.p2.i);
    };
    const lines = [];
    ['L', 'H'].forEach((type) => {
      const all = scan(type, last).filter((l) => l.dist <= (l.touches > 2 ? 8 : 4.5)); // đường 2 chạm ở xa giá không nói lên gì
      if (!all.length) return;
      lines.push(all[0]);
      // Đường phụ: phải có ≥ 3 lần chạm và khác hẳn đường chính.
      const alt = all.find((l) => l.touches >= 3 && Math.abs(l.at - all[0].at) > 1.5 * aL && l.conf >= 50);
      if (alt) { alt.minor = true; lines.push(alt); }
    });
    // Đường ≥ 3 lần chạm vừa bị đóng cửa xuyên qua trong 8 nến gần nhất và giá chưa quay lại.
    const broken = [];
    ['L', 'H'].forEach((type) => {
      for (let u = last - 1; u >= Math.max(from + 30, last - 8); u--) {
        const l = scan(type, u).find((q) => q.touches >= 3 && q.conf >= 50);
        if (!l) continue;
        const v = (j) => l.p1.price + l.m * (j - l.p1.i), L = type === 'L';
        if (!(L ? d.c[u + 1] < v(u + 1) - 0.3 * atr[u + 1] : d.c[u + 1] > v(u + 1) + 0.3 * atr[u + 1])) continue;
        if (L ? d.c[last] > v(last) : d.c[last] < v(last)) continue;
        l.broken = u + 1;
        broken.push(l);
        break;
      }
    });
    // Kênh giá: đường song song phía bên kia, đi qua một đỉnh (đáy) sao cho bao gần hết giá và có nhiều lần chạm nhất.
    let channel = null;
    const main = lines.filter((l) => !l.minor).sort((a, b) => b.conf - a.conf)[0];
    if (main) {
      const L = main.kind === 'support', k = L ? 1 : -1;
      const v = (j) => main.p1.price + main.m * (j - main.p1.i);
      const opp = piv.filter((p) => p.type === (L ? 'H' : 'L') && p.i >= main.p1.i).map((p) => ({ i: p.i, off: k * (p.price - v(p.i)) })).filter((p) => p.off > 1.5 * aL);
      let best = null;
      opp.forEach((o) => {
        let out = 0, touch = 0, prev = -99;
        for (let j = main.p1.i; j <= last; j++) if (k * (d.c[j] - v(j)) > o.off + 0.3 * atr[j]) out++;
        opp.forEach((p) => { if (Math.abs(p.off - o.off) <= 0.5 * atr[p.i] && p.i - prev >= 5) { touch++; prev = p.i; } });
        if (out > 0.03 * (last - main.p1.i + 1) || touch < 2) return;
        if (!best || touch > best.touch || (touch === best.touch && o.off > best.off)) best = { off: o.off, touch: touch, i: o.i };
      });
      if (best && best.off < 14 * aL) {
        channel = { base: main.kind, p1: { i: main.p1.i, price: main.p1.price + k * best.off }, p2: { i: main.p2.i, price: main.p2.price + k * best.off },
          anchor: best.i, touches: best.touch, conf: Math.round((main.conf + Math.min(100, 30 + 20 * best.touch)) / 2),
          why: ['song song đường ' + (L ? 'hỗ trợ' : 'kháng cự'), best.touch + ' lần chạm biên bên kia'] };
      }
    }
    return { lines: lines, broken: broken.slice(0, 2), channel: channel };
  }

  // ---------- 2. Fibonacci theo sóng lớn gần nhất ----------

  function autoFib(d, atr, look, floor) {
    const last = d.n - 1;
    const from = Math.max(floor || 0, d.n - look);
    let hi = argMax(d.h, from, last), lo = argMin(d.l, from, last);
    if (hi < 0 || lo < 0 || hi === lo) return null;
    const range = d.h[hi] - d.l[lo];
    if (range < 3 * atr[last]) return null;
    // Sóng tăng: điểm đầu = đáy, điểm cuối = đỉnh (mức 0 ở đỉnh, 1 ở đáy) và ngược lại.
    let up = lo < hi, flipped = false;
    // Sóng lớn đã bị hồi hơn 78,6%: sóng đó coi như xong, chuyển sang sóng ngược chiều tính từ điểm cuối của nó.
    const e = up ? hi : lo;
    if (e < last - 4) {
      const back = up ? argMin(d.l, e + 1, last) : argMax(d.h, e + 1, last);
      const ret = up ? (d.h[hi] - d.l[back]) / range : (d.h[back] - d.l[lo]) / range;
      if (ret > 0.786) { if (up) lo = back; else hi = back; up = !up; flipped = true; }
    }
    const S = up ? { i: lo, price: d.l[lo] } : { i: hi, price: d.h[hi] }, E = up ? { i: hi, price: d.h[hi] } : { i: lo, price: d.l[lo] };
    const span = E.price - S.price;
    const levels = [0.236, 0.382, 0.5, 0.618, 0.786].map((lv) => {
      const price = E.price - span * lv;
      // Số lần giá xoay (đỉnh / đáy cục bộ) sát mức này sau khi sóng kết thúc.
      let hits = 0;
      pivots(d, E.i + 1, 2).forEach((p) => { if (Math.abs(p.price - price) <= 0.4 * atr[p.i]) hits++; });
      return { lv: lv, price: price, hits: hits };
    });
    const near = levels.slice().sort((a, b) => Math.abs(a.price - d.c[last]) - Math.abs(b.price - d.c[last]))[0];
    const hits = levels.reduce((s, l) => s + l.hits, 0);
    const q = confOf([
      [40, (Math.abs(span) / atr[last] - 3) / 12, 'sóng dài ' + Math.round(Math.abs(span) / atr[last]) + ' ATR'],
      [30, hits / 3, hits + ' lần giá xoay sát các mức'],
      [30, 1 - (last - E.i) / 90, 'sóng kết thúc cách ' + (last - E.i) + ' nến'],
    ]);
    return { dir: up ? 'up' : 'down', start: S, end: E, levels: levels, near: Math.abs(near.price - d.c[last]) <= 0.6 * atr[last] ? near : null, flipped: flipped, conf: q.conf, why: q.why };
  }

  // ---------- 3. Vùng hỗ trợ / kháng cự ----------

  // Gom nến theo nhóm 5 (gần bằng tuần với khung ngày) để xem đỉnh / đáy có nổi ở khung lớn hơn không.
  function bigSwings(d, atr, from) {
    const out = [];
    const k = 5, g = [];
    for (let e = d.n; e - k >= from; e -= k) g.push({ hi: argMax(d.h, e - k, e - 1), lo: argMin(d.l, e - k, e - 1) });
    g.reverse();
    for (let j = 2; j < g.length - 2; j++) {
      const H = d.h[g[j].hi], L = d.l[g[j].lo];
      if ([1, 2].every((q) => H >= d.h[g[j - q].hi] && H >= d.h[g[j + q].hi])) out.push({ i: g[j].hi, price: H });
      if ([1, 2].every((q) => L <= d.l[g[j - q].lo] && L <= d.l[g[j + q].lo])) out.push({ i: g[j].lo, price: L });
    }
    return out;
  }

  // Mỗi đỉnh / đáy là một "phiếu" cho mức giá của nó, nặng hơn khi nổi bật, mới và có khối lượng. Vùng = cụm phiếu trong ± 0,5 ATR;
  // chọn cụm nặng nhất trước rồi bỏ các cụm chồng lên. Mức bị giá đóng cửa đi xuyên qua nhiều lần thì giảm điểm.
  function srZones(d, atr, from, max, T) {
    const last = d.n - 1, a = atr[last], close = d.c[last];
    const piv = swings(d, atr, from, 2, T.srProm).map((p) => {
      const rv = relVol(d, p.i);
      p.w = Math.min(2, 0.6 + p.prom / 4) * (0.45 + 0.55 * Math.exp(-(last - p.i) / 160)) * (rv == null ? 1 : Math.max(0.8, Math.min(1.4, 0.7 + 0.3 * rv)));
      return p;
    });
    const big = bigSwings(d, atr, from);
    const half = T.srHalf * a;
    const cands = piv.map((c) => {
      const mem = piv.filter((p) => Math.abs(p.price - c.price) <= half).sort((x, y) => x.i - y.i);
      let touches = 0, prev = -99, w = 0;
      mem.forEach((p) => { if (p.i - prev >= 4) { touches++; w += p.w; prev = p.i; } });
      return { mem: mem, touches: touches, w: w };
    }).filter((g) => g.touches >= 2).sort((x, y) => y.w - x.w);
    const zones = [];
    cands.forEach((g) => {
      let lo = Infinity, hi = -Infinity;
      g.mem.forEach((p) => { lo = Math.min(lo, p.price); hi = Math.max(hi, p.price); });
      const mid = (lo + hi) / 2, h = Math.max((hi - lo) / 2, 0.15 * a);
      lo = mid - h; hi = mid + h;
      if (zones.some((z) => lo - 0.5 * a <= z.hi && hi + 0.5 * a >= z.lo)) return;
      const first = g.mem[0].i, lastT = g.mem[g.mem.length - 1].i;
      let cross = 0, side = 0;
      for (let j = first; j <= last; j++) { const s = d.c[j] > hi ? 1 : d.c[j] < lo ? -1 : 0; if (s && side && s !== side) cross++; if (s) side = s; }
      const flip = g.mem.some((p) => p.type === 'H') && g.mem.some((p) => p.type === 'L');
      const htf = big.some((p) => p.price >= lo - 0.3 * a && p.price <= hi + 0.3 * a);
      let rv = 0, rn = 0;
      g.mem.forEach((p) => { const r = relVol(d, p.i); if (r != null) { rv += r; rn++; } });
      const q = confOf([
        [35, (g.touches - 1) / 4, g.touches + ' lần chạm'],
        [20, 1 - cross / (g.touches + 1), cross ? 'bị xuyên ' + cross + ' lần' : 'chưa từng bị đóng cửa xuyên qua'],
        [15, 1 - (last - lastT) / 120, 'chạm lần cuối cách ' + (last - lastT) + ' nến'],
        [15, htf ? 1 : 0, 'trùng đỉnh / đáy khung lớn hơn'],
        [10, rn ? rv / rn - 0.7 : 0, 'khối lượng tăng khi chạm'],
        [5, flip ? 1 : 0, 'từng đổi vai hỗ trợ ↔ kháng cự'],
      ]);
      zones.push({ lo: lo, hi: hi, touches: g.touches, first: first, last: lastT, kind: mid >= close ? 'resistance' : 'support', conf: q.conf, why: q.why, flip: flip, htf: htf, cross: cross });
    });
    // Mỗi phía giữ tối đa `max` vùng: gần giá nhất trước, nhưng vùng yếu (dưới 30 điểm) nhường chỗ cho vùng mạnh hơn trong tầm 10 ATR.
    const pick = (list, dist) => {
      const inR = list.filter((z) => dist(z) <= 10 * a);
      const pool = inR.filter((z) => z.conf >= T.srMin);
      return (pool.length ? pool : inR).sort((x, y) => dist(x) - dist(y)).slice(0, max);
    };
    const above = pick(zones.filter((z) => z.kind === 'resistance'), (z) => Math.max(0, z.lo - close)).sort((x, y) => x.lo - y.lo);
    const below = pick(zones.filter((z) => z.kind === 'support'), (z) => Math.max(0, close - z.hi)).sort((x, y) => x.hi - y.hi);
    return below.concat(above);
  }

  // ---------- 4. Mô hình giá ----------

  const NAMES = {
    doubleTop: 'Hai đỉnh', doubleBottom: 'Hai đáy', tripleTop: 'Ba đỉnh', tripleBottom: 'Ba đáy',
    headShoulders: 'Vai đầu vai', invHeadShoulders: 'Vai đầu vai ngược',
    ascTriangle: 'Tam giác tăng', descTriangle: 'Tam giác giảm', symTriangle: 'Tam giác cân',
    risingWedge: 'Nêm tăng', fallingWedge: 'Nêm giảm', rectangle: 'Hình chữ nhật', broadening: 'Mô hình mở rộng',
    bullFlag: 'Cờ tăng', bearFlag: 'Cờ giảm', bullPennant: 'Cờ đuôi nheo tăng', bearPennant: 'Cờ đuôi nheo giảm',
    cupHandle: 'Cốc tay cầm', invCupHandle: 'Cốc tay cầm ngược',
  };

  const STATUS = { forming: ' (đang hình thành)', confirmed: ' (đã phá vỡ)', done: ' (đã đạt mục tiêu)', faded: ' (phá vỡ hụt)' };

  // Giá đóng cửa sau nến `after` có vượt lên trên (dir > 0) / thủng xuống dưới (dir < 0) mức level(j)?
  function brokeAt(d, after, level, dir) {
    for (let j = after + 1; j < d.n; j++) {
      const v = typeof level === 'function' ? level(j) : level;
      if (dir > 0 ? d.c[j] > v : d.c[j] < v) return j;
    }
    return -1;
  }

  // Trạng thái sau khi phá vỡ: đã chạm mục tiêu → 'done'; quay lại đóng cửa quá điểm hỏng (stop) → 'failed'; không thì 'confirmed'.
  function afterBreak(d, br, target, stop, dir) {
    for (let j = br; j < d.n; j++) {
      if (dir > 0 ? d.h[j] >= target : d.l[j] <= target) return 'done';
      if (j > br && (dir > 0 ? d.c[j] < stop : d.c[j] > stop)) return 'failed';
    }
    return 'confirmed';
  }

  // Khối lượng: phiên phá vỡ cao hơn TB 20 phiên; trong mô hình thì giảm dần (nửa sau thấp hơn nửa đầu).
  function volShape(d, i0, i1, br) {
    const mid = Math.floor((i0 + i1) / 2);
    let a = 0, b = 0;
    for (let j = i0; j <= mid; j++) a += d.v[j];
    for (let j = mid + 1; j <= i1; j++) b += d.v[j];
    const dry = a > 0 && i1 - mid > 2 ? (b / (i1 - mid)) / (a / (mid - i0 + 1)) : null;
    return { dry: dry, brk: br >= 0 ? relVol(d, br) : null };
  }
  const volParts = (v) => [
    [15, v.brk == null ? 0 : (v.brk - 0.8) / 0.9, 'khối lượng phiên phá vỡ gấp ' + (v.brk ? (Math.round(v.brk * 10) / 10).toString().replace('.', ',') : '') + ' lần TB'],
    [10, v.dry == null ? 0 : (1.15 - v.dry) / 0.4, 'khối lượng cạn dần trong mô hình'],
  ];

  // Mô hình đảo chiều. Điều kiện chung: trước mô hình phải có nhịp đi tới nó dài ít nhất bằng chiều cao mô hình (đảo chiều thì phải có xu hướng để đảo),
  // điểm cuối còn tạm thì giá phải quay đầu ít nhất 0,7 ATR mới tính.
  function reversalPatterns(d, atr, Z, recentFrom) {
    const out = [], last = d.n - 1;
    const near = (a, b, i) => Math.abs(a - b) <= 0.6 * atr[i] + 0.008 * Math.max(a, b);
    for (let k = Z.length - 1; k >= 2; k--) {
      const p3 = Z[k];
      if (p3.i < recentFrom) break;
      const top = p3.type === 'H';
      const dir = top ? -1 : 1;
      if (p3.tentative && dir * (d.c[last] - p3.price) < 0.7 * atr[last]) continue;
      const ext = (p) => (top ? p.price : -p.price); // càng lớn càng "cực trị" theo chiều mô hình
      // Nhịp dẫn vào: từ điểm xoay trước mô hình tới đỉnh (đáy) đầu tiên.
      const leadIn = (s, level) => {
        const p0 = Z[s - 1], i0 = p0 ? p0.i : Math.max(0, Z[s].i - 40);
        const base = p0 ? p0.price : top ? minIn(d.l, i0, Z[s].i) : maxIn(d.h, i0, Z[s].i);
        return top ? base <= level : base >= level;
      };
      const finish = (type, pts, level, levelAt, neck, height, stop, sym) => {
        const s0 = pts[0].i, e = pts[pts.length - 1].i;
        const br = brokeAt(d, e, levelAt, dir);
        const at = br >= 0 ? br : last;
        const lv = typeof levelAt === 'function' ? levelAt(at) : levelAt;
        const target = lv + dir * height;
        // Mục tiêu giảm quá 60% giá là vô lý với cách đo này.
        if (!(target > 0.4 * lv)) return false;
        const status = br >= 0 ? afterBreak(d, br, target, stop, dir) : 'forming';
        // Chưa phá vỡ mà giá đã đóng cửa quá điểm cuối của mô hình: không còn là đỉnh (đáy) nữa.
        if (status === 'forming' && dir * (d.c[last] - pts[pts.length - 1].price) < 0) return true;
        if (status === 'failed' || (br >= 0 && last - br > 60)) return true; // đã hỏng / quá cũ: bỏ, nhưng coi như đã dùng các điểm này
        const v = volShape(d, s0, e, br);
        const q = confOf([
          [25, sym, 'hai bên cân đối'],
          [20, (height / atr[e] - 2) / 4, 'cao ' + (Math.round((height / atr[e]) * 10) / 10).toString().replace('.', ',') + ' ATR'],
          [20, br >= 0 ? 1 : 0, 'đã đóng cửa phá đường cổ'],
          [10, 1 - (last - e) / 60, 'mới hình thành'],
        ].concat(volParts(v)));
        out.push({ type: type, dir: top ? 'down' : 'up', points: pts, neckline: neck(at, lv), breakout: lv, target: target, stop: stop, status: status, brk: br, end: e, conf: q.conf, why: q.why });
        return true;
      };
      const ratio = (x, y) => Math.min(x, y) / Math.max(x, y, 1e-9);
      // Vai đầu vai / ba đỉnh: 5 điểm.
      if (k >= 4) {
        const s1 = Z[k - 4], n1 = Z[k - 3], hd = Z[k - 2], n2 = Z[k - 1], s2 = p3;
        const a = atr[s2.i];
        const neck = { p1: { i: n1.i, price: n1.price }, p2: { i: n2.i, price: n2.price } };
        const neckAt = (j) => lineAt(neck, j);
        const shouldersAboveNeck = top ? Math.min(s1.price, s2.price) > Math.max(n1.price, n2.price) : Math.max(s1.price, s2.price) < Math.min(n1.price, n2.price);
        const timeSym = ratio(hd.i - s1.i, s2.i - hd.i);
        // Ba đỉnh / đáy: ba điểm gần bằng nhau.
        if (near(s1.price, hd.price, hd.i) && near(hd.price, s2.price, s2.i) && near(s1.price, s2.price, s2.i) && shouldersAboveNeck && s2.i - s1.i >= 12) {
          const level = top ? Math.min(n1.price, n2.price) : Math.max(n1.price, n2.price);
          const peak = top ? Math.max(s1.price, hd.price, s2.price) : Math.min(s1.price, hd.price, s2.price);
          const height = Math.abs(peak - level), stop = peak - dir * 0.5 * a;
          if (height >= 2 * a && brokeAt(d, s2.i, stop, -dir) < 0 && leadIn(k - 4, level)) {
            const used = finish(top ? 'tripleTop' : 'tripleBottom',
              [{ i: s1.i, price: s1.price, label: top ? 'Đỉnh 1' : 'Đáy 1' }, { i: n1.i, price: n1.price }, { i: hd.i, price: hd.price, label: top ? 'Đỉnh 2' : 'Đáy 2' },
                { i: n2.i, price: n2.price }, { i: s2.i, price: s2.price, label: top ? 'Đỉnh 3' : 'Đáy 3' }],
              level, level, (at) => ({ p1: { i: n1.i, price: level }, p2: { i: Math.max(s2.i, at), price: level } }), height, stop, 0.5 * timeSym + 0.5);
            if (used) { k -= 4; continue; } // bỏ qua các điểm đã thuộc mô hình này
          }
        }
        // Vai đầu vai: đầu cao (thấp) hơn hai vai ít nhất 1 ATR, hai vai gần bằng nhau và không lệch thời gian quá 3 lần.
        const headH = Math.abs(hd.price - neckAt(hd.i));
        if (ext(hd) - Math.max(ext(s1), ext(s2)) >= 1 * a && Math.abs(s1.price - s2.price) <= 0.35 * headH && shouldersAboveNeck &&
            Math.abs(n2.price - n1.price) <= 0.5 * headH && timeSym >= 0.33) {
          const stop = hd.price;
          if (headH >= 2 * a && brokeAt(d, s2.i, stop, -dir) < 0 && leadIn(k - 4, n1.price)) {
            const used = finish(top ? 'headShoulders' : 'invHeadShoulders',
              [{ i: s1.i, price: s1.price, label: 'Vai trái' }, { i: n1.i, price: n1.price }, { i: hd.i, price: hd.price, label: 'Đầu' },
                { i: n2.i, price: n2.price }, { i: s2.i, price: s2.price, label: 'Vai phải' }],
              null, neckAt, (at, lv) => ({ p1: { i: n1.i, price: n1.price }, p2: { i: at, price: lv } }), headH, s2.price - dir * 0.5 * a,
              0.5 * timeSym + 0.5 * (1 - Math.abs(s1.price - s2.price) / (0.35 * headH)));
            if (used) { k -= 4; continue; }
          }
        }
      }
      // Hai đỉnh / hai đáy: 3 điểm.
      const p1 = Z[k - 2], mid = Z[k - 1];
      const a = atr[p3.i];
      if (near(p1.price, p3.price, p3.i) && p3.i - p1.i >= 8) {
        const peak = top ? Math.max(p1.price, p3.price) : Math.min(p1.price, p3.price);
        const height = Math.abs(peak - mid.price), stop = peak - dir * 0.5 * a;
        if (height >= 2.5 * a && brokeAt(d, p3.i, stop, -dir) < 0 && leadIn(k - 2, mid.price)) {
          const used = finish(top ? 'doubleTop' : 'doubleBottom',
            [{ i: p1.i, price: p1.price, label: top ? 'Đỉnh 1' : 'Đáy 1' }, { i: mid.i, price: mid.price }, { i: p3.i, price: p3.price, label: top ? 'Đỉnh 2' : 'Đáy 2' }],
            mid.price, mid.price, (at) => ({ p1: { i: mid.i, price: mid.price }, p2: { i: Math.max(p3.i, at), price: mid.price } }), height, stop,
            0.5 * ratio(mid.i - p1.i, p3.i - mid.i) + 0.5 * (1 - Math.abs(p1.price - p3.price) / Math.max(1e-9, 0.6 * a + 0.008 * peak)));
          if (used) k -= 2;
        }
      }
    }
    return out;
  }

  // Mô hình hai đường biên (tam giác, nêm, chữ nhật, mở rộng): mỗi biên là đường khớp nhất qua 2–4 đỉnh (đáy) gần nhất đã xác nhận,
  // giá đóng cửa phải nằm giữa hai biên suốt mô hình. Bị phá ngược hướng dự kiến thì mục tiêu đổi theo hướng phá thật.
  function boundedPatterns(d, atr, Z) {
    const conf = Z.filter((p) => !p.tentative);
    if (conf.length < 4) return [];
    const last = d.n - 1;
    let best = null;
    // Thử mọi cửa sổ 4–8 điểm xoay kết thúc ở 1 trong 3 điểm cuối (nhịp hồi nhỏ ngay sau khi phá vỡ không làm mất mô hình).
    const wins = [];
    [0, 1, 2].forEach((sk) => [8, 7, 6, 5, 4].forEach((c) => wins.push([c, conf.length - sk])));
    wins.forEach((wn) => {
      const cnt = wn[0], tail = conf.slice(Math.max(0, wn[1] - cnt), wn[1]);
      if (tail.length < cnt) return;
      const H = tail.filter((p) => p.type === 'H'), L = tail.filter((p) => p.type === 'L');
      if (H.length < 2 || L.length < 2) return;
      const mk = (pts) => {
        const f = fit(pts.map((p) => p.i), pts.map((p) => p.price));
        let err = 0;
        pts.forEach((p) => { err = Math.max(err, Math.abs(p.price - (f.m * p.i + f.b)) / atr[p.i]); });
        return { at: (j) => f.m * j + f.b, m: f.m, err: err };
      };
      const up = mk(H), lo = mk(L);
      if (up.err > 0.6 || lo.err > 0.6) return;
      const start = tail[0].i, lastPt = tail[tail.length - 1].i, span = last - start;
      if (span < 15 || last - lastPt > 40) return;
      const a = atr[last];
      // Tìm phiên phá vỡ đầu tiên; trước đó mọi giá đóng cửa phải nằm trong hai biên.
      let br = -1, side = 0;
      for (let j = start; j <= last; j++) {
        const o = d.c[j] - up.at(j) > 0.25 * atr[j] ? 1 : lo.at(j) - d.c[j] > 0.25 * atr[j] ? -1 : 0;
        if (!o) continue;
        if (j <= lastPt) return;
        br = j; side = o; break;
      }
      const e = br >= 0 ? br : last;
      const w0 = up.at(start) - lo.at(start), w1 = up.at(e) - lo.at(e);
      if (!(w0 > 0) || !(w1 > 0.08 * w0) || Math.max(w0, w1) < 2 * a || Math.max(w0, w1) > 20 * a) return;
      const du = up.at(e) - up.at(start), dl = lo.at(e) - lo.at(start);
      const flat = (x) => Math.abs(x) <= 0.22 * Math.max(w0, w1);
      let type = null, dir = 0;
      const pre = Math.max(0, start - 20);
      const lead = d.c[start] >= d.c[pre] ? 1 : -1;
      if (w1 <= 0.75 * w0) {
        if (flat(du) && dl > 0) { type = 'ascTriangle'; dir = 1; }
        else if (flat(dl) && du < 0) { type = 'descTriangle'; dir = -1; }
        else if (du < 0 && dl > 0) { type = 'symTriangle'; dir = lead; }
        else if (du > 0 && dl > 0) { type = 'risingWedge'; dir = -1; }
        else if (du < 0 && dl < 0) { type = 'fallingWedge'; dir = 1; }
      } else if (w1 >= 1.4 * w0 && du > 0 && dl < 0) { type = 'broadening'; dir = -lead; }
      else if (flat(du) && flat(dl)) { type = 'rectangle'; dir = lead; }
      if (!type) return;
      if (side) dir = side;
      const lv = dir > 0 ? up.at(e) : lo.at(e);
      const wedge = type === 'risingWedge' || type === 'fallingWedge';
      const natural = type === 'risingWedge' ? -1 : 1;
      // Nêm phá đúng chiều: mục tiêu = điểm bắt đầu nêm; còn lại: chiều cao tại chỗ rộng nhất tính từ điểm phá.
      let target = wedge && dir === natural ? (dir < 0 ? lo.at(start) : up.at(start)) : lv + dir * Math.max(w0, w1);
      if (dir > 0 ? target < lv + 0.5 * w0 : target > lv - 0.5 * w0) target = lv + dir * w0;
      if (!(target > 0.4 * lv)) return;
      const stop = dir > 0 ? Math.max(lo.at(e), lv - 0.6 * Math.max(w0, w1)) : Math.min(up.at(e), lv + 0.6 * Math.max(w0, w1));
      const status = br >= 0 ? afterBreak(d, br, target, stop, dir) : 'forming';
      if (status === 'failed' || (br >= 0 && last - br > 40)) return;
      const n = H.length + L.length;
      const q = confOf([
        [30, (n - 3) / 3, n + ' lần chạm hai biên'],
        [20, 1 - Math.max(up.err, lo.err) / 0.6, 'chạm sát biên'],
        [15, br >= 0 ? 1 : 0, 'đã đóng cửa phá biên'],
        [10, span / 60, 'kéo dài ' + span + ' nến'],
      ].concat(volParts(volShape(d, start, Math.max(start + 1, br >= 0 ? br - 1 : last), br))));
      const p = {
        type: type, dir: dir > 0 ? 'up' : 'down',
        upper: { p1: { i: start, price: up.at(start) }, p2: { i: e, price: up.at(e) } }, lower: { p1: { i: start, price: lo.at(start) }, p2: { i: e, price: lo.at(e) } },
        points: [], breakout: lv, target: target, stop: stop, status: status, brk: br, end: e, touches: n, conf: q.conf, why: q.why,
      };
      if (!best || p.conf > best.conf) best = p;
    });
    return best ? [best] : [];
  }

  // Cờ và cờ đuôi nheo: một "cán cờ" tăng / giảm mạnh rồi giá đi ngang thu hẹp, hồi không quá 50%. Hai biên chỉ tính từ các nến trước phiên phá vỡ.
  function flagPatterns(d, atr) {
    const last = d.n - 1;
    const out = [];
    if (d.n < 30) return out;
    [1, -1].forEach((k) => {
      let best = null;
      // Đỉnh cán cờ: cao (thấp) nhất trong 25 nến, tối thiểu 5 nến trước.
      for (let e = last - 25; e <= last - 4; e++) {
        if (e < 15) continue;
        const ex = k > 0 ? d.h[e] : d.l[e];
        const s = k > 0 ? argMin(d.l, e - 15, e - 3) : argMax(d.h, e - 15, e - 3);
        const move = k > 0 ? d.h[e] - d.l[s] : d.h[s] - d.l[e], base = k > 0 ? d.l[s] : d.h[s];
        if (move < 4 * atr[s] || move / base < 0.05) continue;
        if (k > 0 ? maxIn(d.h, s, e) > ex : minIn(d.l, s, e) < ex) continue;
        // Phiên phá vỡ đầu tiên: đóng cửa vượt đỉnh cán cờ, hoặc vượt đường biên (xét sau).
        let end = last;
        for (let j = e + 1; j <= last; j++) if (k > 0 ? d.c[j] > ex : d.c[j] < ex) { end = j - 1; break; }
        const len = end - e;
        if (len < 4 || len > Math.max(15, 2 * (e - s))) continue;
        const back = k > 0 ? ex - minIn(d.l, e + 1, end) : maxIn(d.h, e + 1, end) - ex;
        if (back > 0.5 * move) continue;
        const xs = [], hs = [], ls = [];
        for (let j = e + 1; j <= end; j++) { xs.push(j); hs.push(d.h[j]); ls.push(d.l[j]); }
        const fu = fit(xs, hs), fl = fit(xs, ls);
        if (!fu || !fl) continue;
        const a = atr[end];
        const U = (j) => fu.m * j + fu.b, W = (j) => fl.m * j + fl.b;
        const du = U(end) - U(e + 1), dl = W(end) - W(e + 1), w0 = U(e + 1) - W(e + 1), w1 = U(end) - W(end);
        let type = null;
        if (w0 > 0 && w1 > 0 && w1 < 0.65 * w0 && du <= 0.3 * a && dl >= -0.3 * a) type = k > 0 ? 'bullPennant' : 'bearPennant';
        else if (w1 > 0 && Math.abs(w1 - w0) <= 0.4 * Math.max(w0, a) && (k > 0 ? du <= 0.3 * a && dl <= 0.3 * a : du >= -0.3 * a && dl >= -0.3 * a)) type = k > 0 ? 'bullFlag' : 'bearFlag';
        if (!type) continue;
        const lvAt = k > 0 ? U : W;
        let br = -1;
        for (let j = e + 5; j <= last; j++) if (k > 0 ? d.c[j] > Math.min(ex, lvAt(j)) + 0.1 * a : d.c[j] < Math.max(ex, lvAt(j)) - 0.1 * a) { br = j; break; }
        const at = br >= 0 ? br : last, level = k > 0 ? Math.min(ex, lvAt(at)) : Math.max(ex, lvAt(at));
        const target = level + k * move, stop = k > 0 ? minIn(d.l, e + 1, end) - 0.2 * a : maxIn(d.h, e + 1, end) + 0.2 * a;
        if (!(target > 0.4 * level)) continue;
        const status = br >= 0 ? afterBreak(d, br, target, stop, k) : 'forming';
        if (status === 'failed') continue;
        const v = volShape(d, s, end, br);
        const q = confOf([
          [30, (move / atr[s] - 3) / 5, 'cán cờ dài ' + Math.round(move / atr[s]) + ' ATR'],
          [20, 1 - back / (0.5 * move), 'chỉ hồi ' + Math.round((100 * back) / move) + '% cán cờ'],
          [15, br >= 0 ? 1 : 0, 'đã phá khỏi cờ'],
          [10, len / 6, len + ' nến đi ngang'],
        ].concat(volParts(v)));
        const p = {
          type: type, dir: k > 0 ? 'up' : 'down', upper: { p1: { i: e + 1, price: U(e + 1) }, p2: { i: at, price: U(at) } }, lower: { p1: { i: e + 1, price: W(e + 1) }, p2: { i: at, price: W(at) } },
          points: [{ i: s, price: base, label: '' }, { i: e, price: ex, label: 'Cán cờ' }],
          breakout: level, target: target, stop: stop, status: status, brk: br, end: at, conf: q.conf, why: q.why,
        };
        if (!best || p.conf > best.conf) best = p;
      }
      if (best) out.push(best);
    });
    return out;
  }

  // Cốc tay cầm: hai miệng cốc gần bằng nhau, đáy tròn ở giữa (sâu 8–50%), tay cầm hồi không quá 1/3 độ sâu.
  function cupHandle(d, atr) {
    const last = d.n - 1;
    if (d.n < 40) return null;
    const C = argMax(d.h, last - 40, last - 3);
    if (C < 25) return null;
    const rim = d.h[C];
    for (let A = C - 20; A >= Math.max(0, C - 160); A--) {
      if (Math.abs(d.h[A] - rim) > Math.max(0.03 * rim, 1.5 * atr[C])) continue;
      if (maxIn(d.h, A + 1, C - 1) > Math.min(d.h[A], rim) + 0.3 * atr[C]) continue;
      const B = argMin(d.l, A + 1, C - 1);
      const top = Math.min(d.h[A], rim);
      const depth = top - d.l[B];
      const frac = (B - A) / (C - A);
      if (depth / top < 0.08 || depth / top > 0.5 || depth < 4 * atr[C] || frac < 0.25 || frac > 0.75) continue;
      // Đáy tròn (chữ U, không phải chữ V): ít nhất 15% số nến nằm trong 1/4 dưới của cốc.
      let lowBars = 0;
      for (let j = A; j <= C; j++) if (d.l[j] <= d.l[B] + depth * 0.25) lowBars++;
      if (lowBars < Math.max(3, 0.15 * (C - A))) continue;
      // Một đáy duy nhất: giữa các nến chạm nửa dưới cốc không có nhịp hồi cao (loại mô hình hai đáy chữ W).
      let f = -1, g = -1;
      for (let j = A; j <= C; j++) if (d.l[j] <= d.l[B] + depth * 0.5) { if (f < 0) f = j; g = j; }
      if (f >= 0 && maxIn(d.h, f, g) > d.l[B] + 0.55 * depth) continue;
      // Tay cầm: ngắn hơn nửa cốc (cốc này không đạt thì thử cốc rộng hơn), không hồi quá 1/3 độ sâu trước khi phá vỡ.
      const br = brokeAt(d, C + 2, rim, 1);
      const hEnd = br >= 0 ? br - 1 : last;
      if (hEnd - C > Math.max(5, (C - A) / 2)) continue;
      const hLow = argMin(d.l, C + 1, Math.max(C + 1, hEnd));
      if (d.l[hLow] < rim - depth / 3) return null;
      const target = rim + depth, stop = d.l[hLow] - 0.2 * atr[C];
      const status = br >= 0 ? afterBreak(d, br, target, stop, 1) : 'forming';
      if (status === 'failed' || (br >= 0 && last - br > 40)) return null;
      const q = confOf([
        [25, 1 - Math.abs(d.h[A] - rim) / Math.max(0.03 * rim, 1.5 * atr[C]), 'hai miệng cốc bằng nhau'],
        [20, lowBars / (0.35 * (C - A)), 'đáy tròn'],
        [15, 1 - Math.abs(frac - 0.5) * 4, 'đáy nằm giữa'],
        [15, br >= 0 ? 1 : 0, 'đã vượt miệng cốc'],
      ].concat(volParts(volShape(d, A, Math.max(A + 1, hEnd), br))));
      return {
        type: 'cupHandle', dir: 'up',
        points: [{ i: A, price: d.h[A], label: 'Miệng trái' }, { i: B, price: d.l[B], label: 'Đáy cốc' }, { i: C, price: rim, label: 'Miệng phải' },
          { i: hLow, price: d.l[hLow], label: 'Tay cầm' }],
        cup: { a: A, b: B, c: C },
        neckline: { p1: { i: A, price: rim }, p2: { i: br >= 0 ? br : last, price: rim } },
        breakout: rim, target: target, stop: stop, status: status, brk: br, end: br >= 0 ? br : last, conf: q.conf, why: q.why,
      };
    }
    return null;
  }

  // Lật ngược giá quanh (cao nhất + thấp nhất) để dùng lại luật cốc tay cầm cho cốc ngược, rồi lật kết quả về.
  function invCup(d, atr) {
    const K = maxIn(d.h, 0, d.n - 1) + minIn(d.l, 0, d.n - 1), f = (v) => K - v;
    const p = cupHandle({ n: d.n, t: d.t, v: d.v, o: d.o.map(f), c: d.c.map(f), h: d.l.map(f), l: d.h.map(f) }, atr);
    if (!p) return null;
    p.type = 'invCupHandle'; p.dir = 'down';
    p.points.forEach((q) => { q.price = f(q.price); });
    p.points[1].label = 'Đỉnh cốc';
    p.neckline.p1.price = f(p.neckline.p1.price); p.neckline.p2.price = f(p.neckline.p2.price);
    ['breakout', 'target', 'stop'].forEach((k) => { p[k] = f(p[k]); });
    p.why = p.why.map((w) => w.replace('đáy', 'đỉnh').replace('vượt miệng', 'thủng miệng'));
    return p.target > 0.4 * p.breakout ? p : null;
  }

  function patterns(d, atr, from) {
    const last = d.n - 1;
    const recentFrom = Math.max(from, d.n - 80);
    const Z = zigzag(d, from, (i) => Math.max(2 * atr[i], 0.02 * d.c[i]));
    let out = reversalPatterns(d, atr, Z, recentFrom).slice(0, 2);
    out = out.concat(boundedPatterns(d, atr, Z), flagPatterns(d, atr));
    const cups = from === 0 ? [cupHandle(d, atr), invCup(d, atr)] : [];
    cups.forEach((c) => { if (c) out.push(c); });
    out.forEach((p) => {
      p.name = NAMES[p.type];
      // Phá vỡ hụt: đã vượt mức phá vỡ nhưng hiện đóng cửa quay lại hẳn phía bên kia (hơn 0,5 ATR). Mục tiêu cũ không còn đáng vẽ.
      const k = p.dir === 'up' ? 1 : -1;
      if (p.status === 'confirmed' && p.brk < last && k * (d.c[last] - p.breakout) < -0.5 * atr[last]) {
        p.status = 'faded'; p.conf = Math.round(p.conf * 0.6);
        p.why = ['đóng cửa đã quay lại sau khi phá vỡ'].concat(p.why || []);
      }
    });
    // Còn giá trị nhất trước (chưa đạt mục tiêu, điểm cao), tối đa 3 mô hình để biểu đồ không rối.
    const seen = {};
    return out.filter((p) => p.end >= recentFrom && last - p.end <= 80)
      .sort((a, b) => /done|faded/.test(a.status) - /done|faded/.test(b.status) || b.conf - a.conf || b.end - a.end)
      .filter((p) => (seen[p.type] ? false : (seen[p.type] = true))).slice(0, 3);
  }

  // ---------- 5. Vùng cung cầu ----------

  function supplyDemand(d, atr, from, max) {
    const last = d.n - 1;
    const res = [];
    for (let i = Math.max(from, 4); i <= last - 1; i++) {
      const a = atr[i - 1];
      const body = d.c[i] - d.o[i], range = d.h[i] - d.l[i];
      // Nhịp mạnh: thân ≥ 1,5 ATR và ≥ 60% biên độ (hoặc 2 nến liền cùng chiều cộng lại ≥ 2,5 ATR).
      let k = 0, end = i;
      if (Math.abs(body) >= 1.5 * a && Math.abs(body) >= 0.6 * range) k = Math.sign(body);
      else if (i + 1 <= last && Math.sign(body) === Math.sign(d.c[i + 1] - d.o[i + 1]) && Math.abs(d.c[i + 1] - d.o[i]) >= 2.5 * a) { k = Math.sign(body); end = i + 1; }
      if (!k) continue;
      // Nền giá: 1–3 nến thân nhỏ ngay trước.
      let j = i - 1, cnt = 0;
      while (j >= from && cnt < 3 && Math.abs(d.c[j] - d.o[j]) <= 0.6 * atr[j]) { j--; cnt++; }
      if (!cnt) continue;
      const b0 = j + 1, b1 = i - 1;
      let lo = minIn(d.l, b0, b1), hi = -Infinity;
      for (let q = b0; q <= b1; q++) hi = Math.max(hi, Math.max(d.o[q], d.c[q]));
      if (k < 0) { hi = maxIn(d.h, b0, b1); lo = Infinity; for (let q = b0; q <= b1; q++) lo = Math.min(lo, Math.min(d.o[q], d.c[q])); }
      if (!(hi > lo)) hi = lo + 0.2 * a;
      // Còn hiệu lực: sau đó chưa có giá đóng cửa xuyên qua vùng.
      let alive = true, tests = 0, away = false;
      for (let q = end + 1; q <= last; q++) {
        if (k > 0 ? d.c[q] < lo : d.c[q] > hi) { alive = false; break; }
        const inside = k > 0 ? d.l[q] <= hi : d.h[q] >= lo;
        if (inside && away) { tests++; away = false; } else if (!inside) away = true;
      }
      // Vùng đã bị thử từ 3 lần trở lên coi như lệnh chờ đã khớp gần hết; vùng dày hơn 3 ATR không còn là "nền giá".
      if (!alive || tests >= 3 || hi - lo > 3 * a) continue;
      const move = Math.abs(d.c[end] - (k > 0 ? hi : lo)) / a, rv = relVol(d, i);
      const q = confOf([
        [30, (move - 1) / 3, 'nhịp bứt ra dài ' + (Math.round(move * 10) / 10).toString().replace('.', ',') + ' ATR'],
        [30, tests === 0 ? 1 : tests === 1 ? 0.45 : 0.1, tests ? 'đã bị thử ' + tests + ' lần' : 'chưa bị thử lại'],
        [20, rv == null ? 0 : (rv - 0.8) / 1.2, 'khối lượng nhịp bứt ra gấp ' + (rv ? (Math.round(rv * 10) / 10).toString().replace('.', ',') : '') + ' lần TB'],
        [20, 1 - (last - i) / 200, 'hình thành cách ' + (last - i) + ' nến'],
      ]);
      res.push({ kind: k > 0 ? 'demand' : 'supply', lo: lo, hi: hi, i0: b0, i: i, tests: tests, conf: q.conf, why: q.why });
    }
    // Bỏ vùng chồng nhau (giữ vùng điểm cao hơn), lấy các vùng gần giá nhất.
    const close = d.c[last];
    const keep = [];
    res.sort((x, y) => y.conf - x.conf || y.i - x.i).forEach((z) => {
      if (!keep.some((q) => q.kind === z.kind && z.lo <= q.hi && z.hi >= q.lo)) keep.push(z);
    });
    const dist = (z) => Math.min(Math.abs(close - z.lo), Math.abs(close - z.hi));
    const dem = keep.filter((z) => z.kind === 'demand' && z.hi <= close * 1.02).sort((x, y) => dist(x) - dist(y)).slice(0, max);
    const sup = keep.filter((z) => z.kind === 'supply' && z.lo >= close * 0.98).sort((x, y) => dist(x) - dist(y)).slice(0, max);
    return dem.concat(sup);
  }

  // ---------- 6. Khoảng trống giá chưa lấp ----------

  function gaps(d, atr, from, max) {
    const last = d.n - 1;
    const out = [];
    for (let i = Math.max(1, from); i <= last; i++) {
      const minSize = Math.max(0.05 * atr[i], d.c[i] * 0.001);
      if (d.l[i] - d.h[i - 1] >= minSize) {
        // Gap tăng [cao nến trước, thấp nến này]; giá về sau xuống tới đâu thì phần đó đã lấp.
        let top = d.l[i];
        const bottom = d.h[i - 1];
        for (let j = i + 1; j <= last && top > bottom; j++) top = Math.min(top, d.l[j]);
        if (top - bottom >= minSize) out.push({ dir: 'up', i: i, lo: bottom, hi: top, size: d.l[i] - d.h[i - 1] });
      } else if (d.l[i - 1] - d.h[i] >= minSize) {
        let bottom = d.h[i];
        const top = d.l[i - 1];
        for (let j = i + 1; j <= last && bottom < top; j++) bottom = Math.max(bottom, d.h[j]);
        if (top - bottom >= minSize) out.push({ dir: 'down', i: i, lo: bottom, hi: top, size: d.l[i - 1] - d.h[i] });
      }
    }
    return out.slice(-max);
  }

  // ---------- 7. Phân kỳ RSI, MACD ----------

  // values: mảng giá trị chỉ báo theo nến. Phân kỳ thường (đảo chiều): giá đáy thấp hơn, chỉ báo đáy cao hơn (đỉnh ngược lại).
  // Phân kỳ ẩn (tiếp diễn): giá đáy cao hơn, chỉ báo đáy thấp hơn. Giá trị chỉ báo lấy ở cực trị của chính nó trong ± 2 nến quanh đỉnh / đáy giá.
  // Bỏ khi: đường nối hai đỉnh (đáy) bị giá hoặc chỉ báo cắt qua ở giữa, RSI không ở vùng cần thiết, hoặc giá đã đóng cửa vượt điểm thứ hai.
  function divergence(d, atr, values, from, minDiff, ind) {
    const last = d.n - 1;
    const piv = pivots(d, from, 3);
    const out = [];
    [['L', 'bull'], ['H', 'bear']].forEach((t) => {
      const L = t[0] === 'L', k = L ? 1 : -1;
      const pts = piv.filter((p) => p.type === t[0]).map((p) => {
        let j = -1;
        for (let q = Math.max(0, p.i - 2); q <= Math.min(last, p.i + 2); q++) if (values[q] != null && (j < 0 || k * values[q] <= k * values[j])) j = q;
        return { i: p.i, price: p.price, vi: j, val: j < 0 ? null : values[j] };
      }).filter((p) => p.val != null);
      ['regular', 'hidden'].forEach((type) => {
        for (let x = pts.length - 1; x >= 1; x--) {
          const b = pts[x];
          if (last - b.i > 30) break;
          // Giá đóng cửa vượt quá điểm thứ hai: phân kỳ đã hỏng.
          if (L ? minIn(d.c, b.i + 1, last) < b.price : maxIn(d.c, b.i + 1, last) > b.price) continue;
          let found = null;
          for (let y = x - 1; y >= 0; y--) {
            const a = pts[y], gap = b.i - a.i;
            if (gap < 5) continue;
            if (gap > 60) break;
            const dp = k * (b.price - a.price), dv = k * (b.val - a.val);
            if (type === 'regular' ? !(dp < -0.1 * atr[b.i] && dv >= minDiff) : !(dp > 0.3 * atr[b.i] && dv <= -minDiff)) continue;
            // RSI: phân kỳ thường phải bắt đầu từ vùng yếu (mạnh) rõ; phân kỳ ẩn thì không ở vùng quá bán / quá mua sâu.
            if (ind === 'rsi' && type === 'regular' && (L ? a.val > 42 : a.val < 58)) continue;
            let cut = false;
            for (let j = a.i + 1; j < b.i && !cut; j++) {
              const lp = a.price + ((b.price - a.price) * (j - a.i)) / gap;
              if (k * ((L ? d.l[j] : d.h[j]) - lp) < -0.25 * atr[j]) cut = true;
            }
            for (let j = a.vi + 2; j < b.vi - 1 && !cut; j++) {
              const lv = a.val + ((b.val - a.val) * (j - a.vi)) / (b.vi - a.vi || 1);
              if (values[j] != null && k * (values[j] - lv) < -0.5 * minDiff) cut = true;
            }
            if (cut) continue;
            found = a;
            break;
          }
          if (found) {
            const dv = Math.abs(b.val - found.val) / minDiff, dp = Math.abs(b.price - found.price) / atr[b.i];
            const q = confOf([
              [35, (dv - 1) / 4, 'chỉ báo lệch rõ'],
              [20, dp / 2, 'giá lệch ' + (Math.round(dp * 10) / 10).toString().replace('.', ',') + ' ATR'],
              [25, 1 - (last - b.i) / 25, 'mới xuất hiện cách ' + (last - b.i) + ' nến'],
              [20, k * (d.c[last] - d.c[b.i]) > 0 ? 1 : 0, 'giá đã bắt đầu quay đầu'],
            ]);
            out.push({ ind: ind, type: type, dir: t[1], a: { i: found.i, price: found.price, val: found.val, vi: found.vi }, b: { i: b.i, price: b.price, val: b.val, vi: b.vi }, conf: q.conf, why: q.why });
            break;
          }
        }
      });
    });
    return out;
  }

  // ---------- 8. Sóng Elliott (gợi ý) ----------

  // Quy tắc bắt buộc: sóng 2 không hồi quá đầu sóng 1, sóng 3 không ngắn nhất, sóng 4 không chồng vùng giá sóng 1.
  // Điểm = mức khớp các tỷ lệ thường gặp (sóng 2 hồi 0,5–0,786; sóng 3 dài 1,3–2,8 lần sóng 1; sóng 4 hồi 0,2–0,5; sóng 2 và 4 khác kiểu).
  // Có thể mới xong sóng 4: khi đó chiếu vùng mục tiêu sóng 5.
  function elliott(d, atr, from) {
    const last = d.n - 1;
    let best = null;
    [2.5, 4].forEach((mult) => {
      const Z = zigzag(d, from, (i) => Math.max(mult * atr[i], 0.012 * mult * d.c[i]));
      const rateOf = (v, x) => (v >= x[0] && v <= x[1] ? 1 : Math.max(0, 1 - Math.min(Math.abs(v - x[0]), Math.abs(v - x[1])) / 0.4));
      for (let s = Z.length - 5; s >= Math.max(0, Z.length - 14); s--) {
        const full = s + 5 < Z.length;
        if (!full && s !== Z.length - 5) continue;
        const p = Z.slice(s, s + (full ? 6 : 5));
        const k = p[0].type === 'L' ? 1 : -1;
        const v = p.map((x) => k * x.price); // đổi về dạng sóng tăng để kiểm tra chung
        const w1 = v[1] - v[0], w3 = v[3] - v[2], w5 = full ? v[5] - v[4] : null;
        const ok = w1 > 0 && w3 > 0 &&
          v[2] > v[0] &&            // sóng 2 không hồi quá điểm đầu sóng 1
          v[3] > v[1] &&            // sóng 3 vượt đỉnh sóng 1
          v[4] > v[1] &&            // sóng 4 không chồng lên vùng giá sóng 1
          (full ? w5 > 0 && !(w3 < w1 && w3 < w5) && v[5] > v[3] : w3 >= w1); // sóng 3 không ngắn nhất, sóng 5 vượt đỉnh sóng 3
        if (!ok) continue;
        const r2 = (v[1] - v[2]) / w1, r3 = w3 / w1, r4 = (v[3] - v[4]) / w3;
        const end = p[p.length - 1].i;
        // Sau sóng 5, nếu giá đã đi ngược quá điểm đầu sóng 1 thì đếm sóng này hết giá trị.
        if (full && (k > 0 ? minIn(d.l, end, last) : -maxIn(d.h, end, last)) < v[0]) continue;
        const q = confOf([
          [30, rateOf(r2, [0.5, 0.786]), 'sóng 2 hồi ' + Math.round(r2 * 100) + '%'], [30, rateOf(r3, [1.3, 2.8]), 'sóng 3 dài ' + num(r3) + ' lần sóng 1'],
          [20, rateOf(r4, [0.2, 0.5]), 'sóng 4 hồi ' + Math.round(r4 * 100) + '%'], [20, 1 - (last - end) / 100, 'sóng cuối cách ' + (last - end) + ' nến'],
        ]);
        const waves = p.map((x, j) => ({ i: x.i, price: x.price, label: j === 0 ? '0' : String(j) }));
        // Sóng điều chỉnh a–b–c sau sóng 5 (nếu đã có).
        const rest = Z.slice(s + 6, s + 9);
        const r = rest.map((x) => k * x.price);
        const abc = [];
        if (full) {
          if (rest.length >= 1 && r[0] < v[5]) abc.push({ i: rest[0].i, price: rest[0].price, label: 'a' });
          if (abc.length && rest.length >= 2 && r[1] < v[5] && r[1] > r[0]) abc.push({ i: rest[1].i, price: rest[1].price, label: 'b' });
          if (abc.length === 2 && rest.length >= 3 && r[2] < r[1]) abc.push({ i: rest[2].i, price: rest[2].price, label: 'c' });
        }
        // Mục tiêu sóng 5: bằng sóng 1, và 0,618 lần quãng 0–3.
        const next = full ? null : [k * (v[4] + w1), k * (v[4] + 0.618 * (v[3] - v[0]))].sort((x, y) => x - y);
        const it = { dir: k > 0 ? 'up' : 'down', waves: waves, abc: abc, next: next && next[0] > 0 && k * next[k > 0 ? 1 : 0] > v[3] ? { lo: next[0], hi: next[1] } : null, conf: Math.min(60, q.conf), why: q.why };
        if (!full && !it.next) continue;
        if (!best || it.conf > best.conf + (full ? 0 : 5)) best = it;
      }
    });
    return best;
  }

  // ---------- 9. Vùng khối lượng lớn ----------

  function volumeNodes(d, look, bins) {
    const last = d.n - 1;
    const from = Math.max(0, d.n - look);
    const lo = minIn(d.l, from, last), hi = maxIn(d.h, from, last);
    if (!(hi > lo)) return null;
    const step = (hi - lo) / bins;
    const vol = new Array(bins).fill(0);
    let total = 0;
    for (let i = from; i <= last; i++) {
      const v = d.v[i];
      if (!(v > 0)) continue;
      const a = Math.min(bins - 1, Math.floor((d.l[i] - lo) / step)), b = Math.min(bins - 1, Math.floor((d.h[i] - lo) / step));
      const share = v / (b - a + 1);
      for (let k = a; k <= b; k++) vol[k] += share;
      total += v;
    }
    if (!total) return null;
    const poc = argMax(vol, 0, bins - 1);
    // Vùng giá trị 70%: mở rộng từ POC sang phía có khối lượng lớn hơn.
    let a = poc, b = poc, acc = vol[poc];
    while (acc < 0.7 * total && (a > 0 || b < bins - 1)) {
      const left = a > 0 ? vol[a - 1] : -1, right = b < bins - 1 ? vol[b + 1] : -1;
      if (right >= left) acc += vol[++b]; else acc += vol[--a];
    }
    // Đỉnh khối lượng cục bộ (≥ 60% POC), cách nhau ít nhất 3 ô.
    const peaks = [];
    for (let k = 0; k < bins; k++) {
      if (vol[k] < 0.6 * vol[poc]) continue;
      if ((k > 0 && vol[k - 1] > vol[k]) || (k < bins - 1 && vol[k + 1] > vol[k])) continue;
      peaks.push(k);
    }
    peaks.sort((x, y) => vol[y] - vol[x]);
    const nodes = [];
    peaks.forEach((k) => { if (nodes.length < 3 && nodes.every((q) => Math.abs(q - k) >= 3)) nodes.push(k); });
    const zone = (k) => ({ lo: lo + k * step, hi: lo + (k + 1) * step, vol: vol[k], share: vol[k] / total, poc: k === poc });
    return { from: from, poc: zone(poc), val: lo + a * step, vah: lo + (b + 1) * step, nodes: nodes.map(zone), bins: vol, lo: lo, step: step, conf: Math.round(Math.min(90, 30 + 600 * vol[poc] / total)), why: ['POC chiếm ' + num((100 * vol[poc]) / total) + '% khối lượng ' + (d.n - from) + ' nến'] };
  }

  // ---------- 10. Mô hình nến ----------

  const CANDLE_NAMES = {
    bullEngulfing: 'Nhấn chìm tăng', bearEngulfing: 'Nhấn chìm giảm', hammer: 'Búa', shootingStar: 'Sao băng',
    morningStar: 'Sao mai', eveningStar: 'Sao hôm', piercing: 'Xuyên thấu', darkCloud: 'Mây đen che phủ',
    threeSoldiers: 'Ba chàng lính trắng', threeCrows: 'Ba con quạ đen', bullHarami: 'Harami tăng', bearHarami: 'Harami giảm',
    tweezerBottom: 'Đáy nhíp', tweezerTop: 'Đỉnh nhíp', invHammer: 'Búa ngược', hangingMan: 'Người treo cổ',
    dragonfly: 'Doji chuồn chuồn', gravestone: 'Doji bia mộ',
  };
  const BULL_CANDLES = ['bullEngulfing', 'hammer', 'morningStar', 'piercing', 'threeSoldiers', 'bullHarami', 'tweezerBottom', 'invHammer', 'dragonfly'];
  // Mẫu mạnh (nhiều nến, thân lớn) được cộng điểm; mẫu một nến yếu hơn.
  const CANDLE_BASE = { morningStar: 1, eveningStar: 1, bullEngulfing: 0.9, bearEngulfing: 0.9, threeSoldiers: 0.8, threeCrows: 0.8, piercing: 0.7, darkCloud: 0.7,
    hammer: 0.6, shootingStar: 0.6, dragonfly: 0.55, gravestone: 0.55, tweezerBottom: 0.5, tweezerTop: 0.5, bullHarami: 0.35, bearHarami: 0.35, invHammer: 0.35, hangingMan: 0.35 };

  // Chỉ tính mẫu đảo chiều khi trước nó có nhịp đi rõ (≥ 1,2 ATR trong 6 nến). Điểm: loại mẫu, vị trí ở đáy / đỉnh 20 nến, khối lượng, thân nến.
  function candles(d, atr, look, max) {
    const last = d.n - 1;
    const out = [];
    const body = (i) => Math.abs(d.c[i] - d.o[i]);
    const isUp = (i) => d.c[i] > d.o[i], isDn = (i) => d.c[i] < d.o[i];
    const down = (i) => i >= 7 && d.c[i - 1] - d.c[i - 7] < -1.2 * atr[i - 1];
    const up = (i) => i >= 7 && d.c[i - 1] - d.c[i - 7] > 1.2 * atr[i - 1];
    for (let i = Math.max(8, d.n - look); i <= last; i++) {
      const r = d.h[i] - d.l[i];
      if (!(r > 0)) continue;
      const b = body(i), bull = isUp(i), bear = isDn(i), a = atr[i];
      const upper = d.h[i] - Math.max(d.o[i], d.c[i]), lower = Math.min(d.o[i], d.c[i]) - d.l[i];
      const p = i - 1, q = i - 2, b1 = body(q), b2 = body(p), eps = 0.02 * a;
      let type = null;
      if (isDn(q) && b1 >= 0.6 * atr[q] && b2 <= 0.35 * b1 && bull && d.c[i] > (d.o[q] + d.c[q]) / 2 && Math.max(d.o[p], d.c[p]) <= d.c[q] + 0.1 * b1 && down(q)) type = 'morningStar';
      else if (isUp(q) && b1 >= 0.6 * atr[q] && b2 <= 0.35 * b1 && bear && d.c[i] < (d.o[q] + d.c[q]) / 2 && Math.min(d.o[p], d.c[p]) >= d.c[q] - 0.1 * b1 && up(q)) type = 'eveningStar';
      else if (bull && isDn(p) && d.o[i] <= d.c[p] + eps && d.c[i] >= d.o[p] && b > b2 && b >= 0.5 * a && down(i)) type = 'bullEngulfing';
      else if (bear && isUp(p) && d.o[i] >= d.c[p] - eps && d.c[i] <= d.o[p] && b > b2 && b >= 0.5 * a && up(i)) type = 'bearEngulfing';
      else if (isUp(i) && isUp(p) && isUp(q) && [i, p, q].every((j) => body(j) >= 0.5 * atr[j] && d.h[j] - d.c[j] <= 0.35 * body(j)) && d.c[i] > d.c[p] && d.c[p] > d.c[q] && d.o[i] <= d.c[p] + 0.1 * a && d.o[p] <= d.c[q] + 0.1 * a && down(q)) type = 'threeSoldiers';
      else if (isDn(i) && isDn(p) && isDn(q) && [i, p, q].every((j) => body(j) >= 0.5 * atr[j] && d.c[j] - d.l[j] <= 0.35 * body(j)) && d.c[i] < d.c[p] && d.c[p] < d.c[q] && d.o[i] >= d.c[p] - 0.1 * a && d.o[p] >= d.c[q] - 0.1 * a && up(q)) type = 'threeCrows';
      else if (bull && isDn(p) && b2 >= 0.6 * a && d.o[i] < d.c[p] + eps && d.c[i] > (d.o[p] + d.c[p]) / 2 && d.c[i] < d.o[p] && down(i)) type = 'piercing';
      else if (bear && isUp(p) && b2 >= 0.6 * a && d.o[i] > d.c[p] - eps && d.c[i] < (d.o[p] + d.c[p]) / 2 && d.c[i] > d.o[p] && up(i)) type = 'darkCloud';
      if (!type && r >= 0.6 * a) {
        const tail = Math.max(0.3 * b, 0.12 * r);
        if (b <= 0.08 * r) {
          if (lower >= 0.7 * r && down(i)) type = 'dragonfly'; else if (upper >= 0.7 * r && up(i)) type = 'gravestone';
        } else if (lower >= 2 * b && upper <= tail) type = down(i) ? 'hammer' : up(i) && bear ? 'hangingMan' : null;
        else if (upper >= 2 * b && lower <= tail) type = up(i) ? 'shootingStar' : down(i) && bull ? 'invHammer' : null;
      }
      if (!type && r >= 0.5 * a && b2 >= 0.4 * a) {
        if (Math.abs(d.l[i] - d.l[p]) <= 0.04 * a && isDn(p) && bull && down(p) && d.l[i] <= minIn(d.l, i - 10, i) + eps) type = 'tweezerBottom';
        else if (Math.abs(d.h[i] - d.h[p]) <= 0.04 * a && isUp(p) && bear && up(p) && d.h[i] >= maxIn(d.h, i - 10, i) - eps) type = 'tweezerTop';
      }
      if (!type && b2 >= a && b <= 0.45 * b2 && b >= 0.05 * b2) {
        if (isDn(p) && bull && d.o[i] > d.c[p] && d.c[i] < d.o[p] && down(p)) type = 'bullHarami';
        else if (isUp(p) && bear && d.o[i] < d.c[p] && d.c[i] > d.o[p] && up(p)) type = 'bearHarami';
      }
      if (!type) continue;
      const dirUp = BULL_CANDLES.indexOf(type) >= 0, rv = relVol(d, i);
      const lo20 = minIn(d.l, i - 20, i), hi20 = maxIn(d.h, i - 20, i), pos = hi20 > lo20 ? (dirUp ? (Math.min(d.l[i], d.l[p]) - lo20) : (hi20 - Math.max(d.h[i], d.h[p]))) / (hi20 - lo20) : 1;
      const w = confOf([
        [40, CANDLE_BASE[type]],
        [25, 1 - pos / 0.3, dirUp ? 'nằm ở đáy 20 nến' : 'nằm ở đỉnh 20 nến'],
        [25, rv == null ? 0 : (rv - 0.7) / 1.1, 'khối lượng gấp ' + (rv ? (Math.round(rv * 10) / 10).toString().replace('.', ',') : '') + ' lần TB'],
        [10, b / a, 'thân nến lớn'],
      ]);
      const prev = out[out.length - 1];
      // Hai mẫu cùng hướng ở hai nến liền nhau: giữ mẫu điểm cao hơn.
      const it = { i: i, type: type, name: CANDLE_NAMES[type], dir: dirUp ? 'up' : 'down', conf: w.conf, why: w.why };
      if (prev && prev.dir === it.dir && i - prev.i <= 1) { if (it.conf > prev.conf) out[out.length - 1] = it; continue; }
      out.push(it);
    }
    // Quá nhiều mẫu thì giữ các mẫu điểm cao, nhưng luôn giữ mẫu của 3 nến cuối.
    const keep = out.slice().sort((x, y) => (y.i >= last - 2) - (x.i >= last - 2) || y.conf - x.conf).slice(0, max);
    return out.filter((x) => keep.indexOf(x) >= 0);
  }

  // ---------- 11. Kịch bản giao dịch ----------

  // Tỷ lệ lời / lỗ của lệnh mua: (mục tiêu − giá vào) / (giá vào − cắt lỗ).
  function rr(entry, target, stop) { return entry > stop ? (target - entry) / (entry - stop) : null; }

  const MIN_RR = 1.5;
  function scenarios(d, atr, zones, look, side) {
    const last = d.n - 1;
    const close = d.c[last], a = atr[last];
    const from = Math.max(0, d.n - look);
    const res = zones.filter((z) => z.lo > close).sort((x, y) => x.lo - y.lo);
    const sup = zones.filter((z) => z.hi < close).sort((x, y) => y.hi - x.hi);
    const hiW = maxIn(d.h, from, last), loW = minIn(d.l, from, last);
    // Kháng cự gần nhất R1 (mức phá vỡ = cạnh trên vùng), hỗ trợ gần nhất S1 (mức thủng = cạnh dưới vùng).
    const R1 = res[0] || (hiW > close + 0.5 * a ? { lo: hiW - 0.3 * a, hi: hiW } : { lo: close + 2 * a, hi: close + 2 * a });
    const S1 = sup[0] || (loW < close - 0.5 * a ? { lo: loW, hi: loW + 0.3 * a } : { lo: close - 2 * a, hi: close - 2 * a });
    const range = Math.max(R1.hi - S1.lo, 2 * a);
    const upTarget = res[1] ? res[1].lo : R1.hi + range;
    const downTarget = sup[1] ? sup[1].hi : Math.max(S1.lo - range, S1.lo * 0.5);
    const up = { level: R1.hi, target: upTarget };
    const down = { level: S1.lo, target: downTarget };
    // Hai cách mua: mua khi vượt kháng cự, hoặc mua khi về gần hỗ trợ. Đo trên giá quá khứ, mua về hỗ trợ kém hơn lệnh đặt bất kỳ,
    // nhất là khi xu hướng đang giảm: ưu tiên cách vượt kháng cự nếu đủ lời / lỗ, và không gợi ý mua về hỗ trợ khi giá dưới MA50 đang xuống.
    // Cắt lỗ cách giá vào ít nhất 1 ATR để không bị nhiễu giá thường ngày quét mất (và tỷ lệ lời / lỗ không ảo).
    const brkEntry = R1.hi, pullEntry = Math.min(close, S1.hi + 0.2 * a);
    const brk = { kind: 'breakout', name: 'Mua khi vượt kháng cự', entry: brkEntry, target: upTarget, stop: Math.min(Math.max(S1.hi, brkEntry - 1.5 * a), brkEntry - a) };
    const pull = { kind: 'pullback', name: 'Mua khi về gần hỗ trợ', entry: pullEntry, target: R1.lo, stop: Math.min(S1.lo - 0.5 * a, pullEntry - a) };
    [brk, pull].forEach((t) => { t.rr = rr(t.entry, t.target, t.stop); t.targetPct = (t.target / t.entry - 1) * 100; t.stopPct = (t.stop / t.entry - 1) * 100; });
    // Lời / lỗ dưới 1,5 thì không vẽ lệnh mua: lãi kỳ vọng không đủ bù những lần cắt lỗ và phí, thuế.
    const valid = [brk, pull].filter((t) => t.rr != null && t.target > t.entry).sort((x, y) => y.rr - x.rr);
    const fit = valid.filter((t) => t.rr >= MIN_RR), noPull = side < 0 && fit.indexOf(pull) >= 0;
    const trade = fit.indexOf(brk) >= 0 ? brk : noPull ? null : fit[0] || null;
    return { close: close, up: up, down: down, trade: trade, skip: !trade && noPull ? 'xu hướng đang giảm nên không gợi ý mua về hỗ trợ' : null, best: valid[0] ? valid[0].rr : null, alt: valid.filter((t) => t !== trade) };
  }

  // ---------- 12. Fibonacci mở rộng ----------

  const FIB_EXT = [1, 1.272, 1.618, 2];

  // Sóng A–B gần nhất đủ lớn (≥ 3 ATR) và nhịp điều chỉnh B–C hồi 23,6–88,6% (C chưa bị phá) → mục tiêu C + (B − A) × mức.
  function fibExtension(d, atr, from) {
    const Z = zigzag(d, from, (i) => Math.max(2 * atr[i], 0.02 * d.c[i]));
    for (let s = Z.length - 3; s >= Math.max(0, Z.length - 6); s--) {
      const A = Z[s], B = Z[s + 1], C = Z[s + 2];
      const ab = B.price - A.price;
      if (Math.abs(ab) < 3 * atr[B.i]) continue;
      const ret = (B.price - C.price) / ab;
      if (!(ret >= 0.236 && ret <= 0.886)) continue;
      const up = ab > 0;
      // Sau C giá không được thủng C (sóng mới còn hiệu lực).
      const brk = up ? minIn(d.l, C.i + 1, d.n - 1) < C.price : maxIn(d.h, C.i + 1, d.n - 1) > C.price;
      if (brk) continue;
      return {
        dir: up ? 'up' : 'down', a: { i: A.i, price: A.price }, b: { i: B.i, price: B.price }, c: { i: C.i, price: C.price }, retrace: ret,
        levels: FIB_EXT.map((lv) => ({ lv: lv, price: C.price + ab * lv })),
        conf: Math.round(100 * (0.4 * Math.min(1, Math.abs(ab) / atr[B.i] / 10) + 0.35 * Math.max(0, 1 - Math.abs(ret - 0.5) / 0.4) + 0.25 * Math.max(0, 1 - (d.n - 1 - C.i) / 50))),
        why: ['sóng A–B dài ' + Math.round(Math.abs(ab) / atr[B.i]) + ' ATR', 'C hồi ' + Math.round(ret * 100) + '%'],
      };
    }
    return null;
  }

  // ---------- 13. Kênh hồi quy ----------

  // Hồi quy giá đóng cửa từ đỉnh / đáy lớn gần nhất cách ít nhất 30 nến (đầu xu hướng hiện tại), tối đa 150 nến; biên ± 2 độ lệch chuẩn.
  function regressionChannel(d, atr, from) {
    const last = d.n - 1;
    const Z = zigzag(d, from, (i) => Math.max(3 * atr[i], 0.04 * d.c[i]));
    let i0 = Math.max(0, last - 100);
    for (let k = Z.length - 1; k >= 0; k--) if (!Z[k].tentative && last - Z[k].i >= 30) { i0 = Z[k].i; break; }
    i0 = Math.max(i0, last - 150, 0);
    const n = last - i0 + 1;
    if (n < 20) return null;
    const xs = [], ys = [];
    for (let i = i0; i <= last; i++) { xs.push(i - i0); ys.push(d.c[i]); }
    const f = fit(xs, ys);
    if (!f) return null;
    let ss = 0, st = 0;
    const mean = ys.reduce((a, b) => a + b, 0) / n;
    for (let k = 0; k < n; k++) { const e = ys[k] - (f.b + f.m * k); ss += e * e; st += (ys[k] - mean) * (ys[k] - mean); }
    const sd = Math.sqrt(ss / n);
    const endMid = f.b + f.m * (n - 1);
    return {
      i0: i0, i1: last, start: f.b, end: endMid, sd: sd, r2: st ? 1 - ss / st : 0,
      dir: f.m > 0 ? 'up' : f.m < 0 ? 'down' : 'flat', slopePct: endMid ? (f.m / endMid) * 100 : 0,
      upper: endMid + 2 * sd, lower: endMid - 2 * sd, pos: sd ? (d.c[last] - endMid) / sd : 0,
      conf: Math.round(100 * (st ? Math.max(0, 1 - ss / st) : 0)), why: ['R² ' + num(st ? 1 - ss / st : 0), n + ' nến'],
    };
  }

  // ---------- 14. Điểm xoay Pivot ----------

  // Kỳ theo độ dài nến: khung phút / giờ → ngày, khung ngày → tháng, khung tuần / tháng → năm. Mốc theo giờ Việt Nam (UTC+7).
  function periodKey(ts, kind) {
    const dt = new Date(ts + 7 * 3600000);
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth(), day = dt.getUTCDate();
    return kind === 'day' ? y * 10000 + (m + 1) * 100 + day : kind === 'month' ? y * 100 + m + 1 : y;
  }

  function pivotLevels(d) {
    const n = d.n, last = n - 1;
    if (n < 3 || d.t[last] == null) return null;
    const gaps = [];
    for (let i = Math.max(1, n - 30); i < n; i++) if (d.t[i] > d.t[i - 1]) gaps.push(d.t[i] - d.t[i - 1]);
    gaps.sort((a, b) => a - b);
    const dt = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 86400000;
    const kind = dt < 20 * 3600000 ? 'day' : dt < 5 * 86400000 ? 'month' : 'year';
    const cur = periodKey(d.t[last], kind);
    let from = last;
    while (from > 0 && periodKey(d.t[from - 1], kind) === cur) from--;
    if (from === 0) return null;
    const prevKey = periodKey(d.t[from - 1], kind);
    let p0 = from - 1;
    while (p0 > 0 && periodKey(d.t[p0 - 1], kind) === prevKey) p0--;
    const H = maxIn(d.h, p0, from - 1), L = minIn(d.l, p0, from - 1), C = d.c[from - 1];
    if (!(H >= L)) return null;
    const P = (H + L + C) / 3, R = H - L;
    const levels = [
      { name: 'R3', price: H + 2 * (P - L), kind: 'classic' }, { name: 'R2', price: P + R, kind: 'classic' }, { name: 'R1', price: 2 * P - L, kind: 'classic' },
      { name: 'P', price: P, kind: 'classic' },
      { name: 'S1', price: 2 * P - H, kind: 'classic' }, { name: 'S2', price: P - R, kind: 'classic' }, { name: 'S3', price: L - 2 * (H - P), kind: 'classic' },
      { name: 'H4', price: C + 1.1 * R / 2, kind: 'cam' }, { name: 'H3', price: C + 1.1 * R / 4, kind: 'cam' },
      { name: 'L3', price: C - 1.1 * R / 4, kind: 'cam' }, { name: 'L4', price: C - 1.1 * R / 2, kind: 'cam' },
    ];
    return { period: kind, from: from, prev: { high: H, low: L, close: C }, levels: levels };
  }

  // ---------- 15. Order block và FVG ----------

  // FVG (khoảng trống giá trị): nến i−1 và i+1 không chồng nhau (≥ 0,25 ATR). Phần đã bị giá quay lại lấp được cắt bỏ; lấp hết thì bỏ.
  // Order block: nến ngược chiều cuối cùng trước nhịp bứt phá ≥ 1,5 ATR trong 3 nến, vượt đỉnh (thủng đáy) 10 nến trước đó;
  // bỏ khi giá đóng cửa xuyên qua vùng. Giữ tối đa `max` vùng mỗi loại mỗi phía, gần giá nhất.
  function smartMoney(d, atr, from, max) {
    const last = d.n - 1, close = d.c[last];
    const fvg = [], ob = [];
    // Điểm: nhịp bứt phá mạnh, khối lượng nhịp đó, chưa bị giá quay lại chạm, còn mới.
    const rate = (z, type, move) => {
      const a = atr[z.i], j0 = type === 'OB' ? z.i + 4 : z.i + 2, bull = z.kind === 'bull';
      let vm = 0, tested = false;
      for (let j = z.i; j <= Math.min(last, z.i + 2); j++) vm = Math.max(vm, relVol(d, j) || 0);
      for (let j = j0; j <= last && !tested; j++) if (bull ? d.l[j] <= z.hi : d.h[j] >= z.lo) tested = true;
      const size = type === 'OB' ? move / a : (z.hi - z.lo) / a;
      const q = confOf([[35, type === 'OB' ? (size - 1.2) / 2.5 : size / 1.2, type === 'OB' ? 'bứt phá ' + num(size) + ' ATR' : 'còn trống ' + num(size) + ' ATR'], [25, (vm - 0.8) / 1.2, 'khối lượng nhịp đó gấp ' + num(vm) + ' lần TB'],
        [25, tested ? 0.2 : 1, 'chưa bị quay lại chạm'], [15, 1 - (last - z.i) / 150, 'cách ' + (last - z.i) + ' nến']]);
      z.conf = q.conf; z.why = q.why; z.tested = tested;
      return z;
    };
    for (let i = Math.max(from, 1); i <= last - 1; i++) {
      const a = atr[i];
      if (d.l[i + 1] - d.h[i - 1] >= 0.25 * a) {
        let lo = d.h[i - 1], hi = d.l[i + 1];
        if (i + 2 <= last) hi = Math.min(hi, minIn(d.l, i + 2, last));
        if (hi - lo >= 0.1 * a) fvg.push(rate({ kind: 'bull', i: i, lo: lo, hi: hi }, 'FVG'));
      } else if (d.l[i - 1] - d.h[i + 1] >= 0.25 * a) {
        let lo = d.h[i + 1], hi = d.l[i - 1];
        if (i + 2 <= last) lo = Math.max(lo, maxIn(d.h, i + 2, last));
        if (hi - lo >= 0.1 * a) fvg.push(rate({ kind: 'bear', i: i, lo: lo, hi: hi }, 'FVG'));
      }
    }
    for (let k = Math.max(from, 10); k <= last - 2; k++) {
      const a = atr[k], end = Math.min(last, k + 3);
      if (d.c[k] < d.o[k]) {
        const top = maxIn(d.c, k + 1, end), swing = maxIn(d.h, k - 10, k - 1);
        if (top - d.h[k] >= 1.5 * a && top > swing && minIn(d.c, k + 1, last) >= d.l[k]) ob.push(rate({ kind: 'bull', i: k, lo: d.l[k], hi: d.h[k] }, 'OB', top - d.h[k]));
      } else if (d.c[k] > d.o[k]) {
        const bot = minIn(d.c, k + 1, end), swing = minIn(d.l, k - 10, k - 1);
        if (d.l[k] - bot >= 1.5 * a && bot < swing && maxIn(d.c, k + 1, last) <= d.h[k]) ob.push(rate({ kind: 'bear', i: k, lo: d.l[k], hi: d.h[k] }, 'OB', d.l[k] - bot));
      }
    }
    // Vùng cùng loại chồng nhau: giữ vùng điểm cao hơn.
    const pick = (list, kind) => {
      const out = [];
      list.filter((z) => z.kind === kind).sort((x, y) => y.conf - x.conf || y.i - x.i).forEach((z) => {
        if (!out.some((q) => z.lo <= q.hi && z.hi >= q.lo)) out.push(z);
      });
      return out.sort((x, y) => Math.abs((x.lo + x.hi) / 2 - close) - Math.abs((y.lo + y.hi) / 2 - close)).slice(0, max).sort((x, y) => x.i - y.i);
    };
    return { ob: pick(ob, 'bull').concat(pick(ob, 'bear')), fvg: pick(fvg, 'bull').concat(pick(fvg, 'bear')) };
  }

  // ---------- 16. Mô hình Harmonic ----------

  // Tỷ lệ (theo độ dài sóng): ab = AB/XA, bc = BC/AB, cd = CD/BC, xd = AD/XA (mức hồi của D so với sóng XA).
  // Cypher đo C theo XA (xc) và D theo XC (xcd). ideal = tỷ lệ chuẩn của điểm quyết định, dùng để chấm điểm.
  const HARMONICS = [
    { type: 'gartley', name: 'Gartley', ab: [0.55, 0.68], bc: [0.382, 0.886], cd: [1.13, 1.618], xd: [0.74, 0.83], ideal: { ab: 0.618, xd: 0.786 } },
    { type: 'bat', name: 'Bat', ab: [0.35, 0.52], bc: [0.382, 0.886], cd: [1.618, 2.618], xd: [0.85, 0.92], ideal: { ab: 0.45, xd: 0.886 } },
    { type: 'butterfly', name: 'Butterfly', ab: [0.74, 0.83], bc: [0.382, 0.886], cd: [1.618, 2.24], xd: [1.24, 1.66], ideal: { ab: 0.786, xd: 1.27 } },
    { type: 'crab', name: 'Crab', ab: [0.35, 0.65], bc: [0.382, 0.886], cd: [2.24, 3.618], xd: [1.55, 1.68], ideal: { ab: 0.5, xd: 1.618 } },
    { type: 'shark', name: 'Shark', ab: [0.35, 0.65], bc: [1.13, 1.618], cd: [1.618, 2.24], xd: [0.886, 1.13], ideal: { ab: 0.5, xd: 1 } },
    { type: 'cypher', name: 'Cypher', ab: [0.382, 0.618], xc: [1.272, 1.414], xcd: [0.74, 0.83], ideal: { ab: 0.5, xcd: 0.786 } },
  ];
  const within = (v, r) => !r || (v >= r[0] && v <= r[1]);
  const RK = ['ab', 'bc', 'cd', 'xd', 'xc', 'xcd'];

  function harmonics(d, atr, from) {
    const last = d.n - 1, a = atr[last];
    const Z = zigzag(d, from, (i) => Math.max(2 * atr[i], 0.02 * d.c[i]));
    const out = [];
    const closeness = (h, r, skip) => {
      const ks = Object.keys(h.ideal).filter((k) => k !== skip);
      return ks.reduce((s, k) => s + Math.max(0, 1 - Math.abs(r[k] - h.ideal[k]) / (0.12 * h.ideal[k])), 0) / ks.length;
    };
    // D là một trong 2 điểm xoay gần nhất (điểm cuối có thể là điểm tạm → mô hình đang hình thành).
    for (let s = Z.length - 5; s >= Math.max(0, Z.length - 6) && out.length < 2; s--) {
      const P = Z.slice(s, s + 5);
      const X = P[0].price, A = P[1].price, B = P[2].price, C = P[3].price, D = P[4].price;
      const XA = Math.abs(A - X), AB = Math.abs(B - A), BC = Math.abs(C - B), CD = Math.abs(D - C), XC = Math.abs(C - X);
      if (!XA || !AB || !BC || XA < 3 * atr[P[1].i]) continue;
      const r = { ab: AB / XA, bc: BC / AB, cd: CD / BC, xd: Math.abs(A - D) / XA, xc: XC / XA, xcd: XC ? CD / XC : 0 };
      const h = HARMONICS.filter((q) => RK.every((k) => within(r[k], q[k]))).sort((x, y) => closeness(y, r) - closeness(x, r))[0];
      if (!h) continue;
      const bull = P[0].type === 'L'; // X là đáy → D là đáy → kỳ vọng tăng
      const k = bull ? 1 : -1;
      // D đã bị phá quá 1 ATR sau khi hình thành → mô hình hỏng.
      if (P[4].i < last && (bull ? minIn(d.l, P[4].i + 1, last) < D - a : maxIn(d.h, P[4].i + 1, last) > D + a)) continue;
      const targets = [D + 0.382 * (A - D), D + 0.618 * (A - D)];
      const q = confOf([
        [45, closeness(h, r), 'tỷ lệ sát chuẩn (AB ' + num(r.ab) + ', D ' + num(h.ideal.xcd ? r.xcd : r.xd) + ')'],
        [25, k * (d.c[last] - D) / (1.5 * a), 'giá đã bật khỏi D'],
        [15, XA / atr[P[1].i] / 8, 'sóng XA dài ' + Math.round(XA / atr[P[1].i]) + ' ATR'],
        [15, 1 - (last - P[4].i) / 40, 'D cách ' + (last - P[4].i) + ' nến'],
      ]);
      out.push({
        type: h.type, name: h.name, dir: bull ? 'up' : 'down', status: P[4].tentative ? 'forming' : 'done', ratios: r,
        points: P.map((p, j) => ({ i: p.i, price: p.price, label: 'XABCD'[j] })),
        prz: { lo: D - 0.5 * a, hi: D + 0.5 * a }, targets: targets, stop: D - k * a, conf: Math.min(75, q.conf), why: q.why,
      });
    }
    // Chưa có D: X-A-B-C đã đúng tỷ lệ và giá đang đi về phía D → chiếu trước vùng D (chỉ 1 mô hình, điểm thấp hơn vì chưa hoàn thành).
    if (!out.length) {
      const conf = Z.filter((p) => !p.tentative), P = conf.slice(-4), tip = Z[Z.length - 1];
      if (P.length === 4 && tip && tip.tentative) {
        const X = P[0].price, A = P[1].price, B = P[2].price, C = P[3].price, XA = Math.abs(A - X), AB = Math.abs(B - A), k = A > X ? 1 : -1;
        const r = { ab: XA ? AB / XA : 0, bc: AB ? Math.abs(C - B) / AB : 0, xc: XA ? Math.abs(C - X) / XA : 0 };
        const h = XA >= 4 * atr[P[1].i] && HARMONICS.filter((q) => within(r.ab, q.ab) && within(r.bc, q.bc) && within(r.xc, q.xc)).sort((x, y) => Math.abs(r.ab - x.ideal.ab) - Math.abs(r.ab - y.ideal.ab))[0];
        if (h) {
          const D = h.ideal.xcd ? C - h.ideal.xcd * (C - X) : A - h.ideal.xd * (A - X);
          const left = k * (d.c[last] - D);
          if (D > 0 && left > 0.5 * a && left < 15 * a && k * (C - d.c[last]) > 0.2 * k * (C - D)) {
            out.push({ type: h.type, name: h.name, dir: k > 0 ? 'up' : 'down', status: 'projected', ratios: r, points: P.map((p, j) => ({ i: p.i, price: p.price, label: 'XABC'[j] })),
              prz: { lo: D - 0.5 * a, hi: D + 0.5 * a }, targets: [], stop: D - k * a, conf: 35, why: ['X-A-B-C đúng tỷ lệ, chưa tới D'] });
          }
        }
      }
    }
    // AB = CD: hai nhịp cùng chiều dài và thời gian gần bằng nhau, nhịp BC hồi 38,2–88,6%.
    if (!out.some((x) => x.status !== 'projected')) {
      for (let s = Z.length - 4; s >= Math.max(0, Z.length - 5); s--) {
        const P = Z.slice(s, s + 4), A = P[0], B = P[1], C = P[2], D = P[3];
        const AB = Math.abs(B.price - A.price), CD = Math.abs(D.price - C.price), r = { bc: Math.abs(C.price - B.price) / AB, cd: CD / AB, t: (D.i - C.i) / Math.max(1, B.i - A.i) };
        if (AB < 5 * atr[B.i] || r.bc < 0.382 || r.bc > 0.886 || Math.abs(r.cd - 1) > 0.1 || r.t < 0.6 || r.t > 1.67) continue;
        const k = D.type === 'L' ? 1 : -1;
        if (D.i < last && (k > 0 ? minIn(d.l, D.i + 1, last) < D.price - a : maxIn(d.h, D.i + 1, last) > D.price + a)) continue;
        const q = confOf([[45, 1 - Math.abs(r.cd - 1) / 0.1, 'CD bằng ' + num(r.cd) + ' lần AB'], [25, 1 - Math.abs(Math.log(r.t)) / 0.5, 'thời gian hai nhịp gần bằng'], [30, k * (d.c[last] - D.price) / (1.5 * a), 'giá đã bật khỏi D']]);
        out.push({ type: 'abcd', name: 'AB=CD', dir: k > 0 ? 'up' : 'down', status: D.tentative ? 'forming' : 'done', ratios: { ab: 1, bc: r.bc, cd: r.cd, xd: 1 },
          points: P.map((p, j) => ({ i: p.i, price: p.price, label: 'ABCD'[j] })), prz: { lo: D.price - 0.5 * a, hi: D.price + 0.5 * a },
          targets: [D.price + 0.382 * (A.price - D.price), D.price + 0.618 * (A.price - D.price)], stop: D.price - k * a, conf: Math.min(65, q.conf), why: q.why });
        break;
      }
    }
    return out.slice(0, 2);
  }

  const TL = VST.chartAutoTools ? VST.chartAutoTools({ maxIn: maxIn, minIn: minIn, argMax: argMax, argMin: argMin, confOf: confOf, relVol: relVol, zigzag: zigzag, pivots: pivots, swings: swings,
    atrLast: (d) => atrSeries(d)[d.n - 1] }) : null;

  // Nguồn mức giá cho vùng hội tụ: mỗi họ phương pháp (fam) một phiếu, trọng số w.
  function confSources(d, r, zones) {
    const out = [], last = d.n - 1, add = (fam, name, price, w) => { if (price != null) out.push({ fam: fam, name: name, price: price, w: w }); };
    zones.forEach((z) => add('sr', z.kind === 'support' ? 'hỗ trợ cũ' : 'kháng cự cũ', (z.lo + z.hi) / 2, 1.3));
    if (r.trend) r.trend.lines.forEach((l) => add('trend', 'đường xu hướng', l.at, 1.1));
    if (r.fib) r.fib.levels.forEach((l) => add('fib', 'Fibonacci ' + num(l.lv), l.price, l.lv === 0.5 || l.lv === 0.618 || l.lv === 0.382 ? 1.1 : 0.8));
    if (r.pivot) r.pivot.levels.forEach((l) => { if (l.kind === 'classic') add('pivot', 'Pivot ' + l.name, l.price, 0.8); });
    if (r.vp) { add('vp', 'POC', (r.vp.poc.lo + r.vp.poc.hi) / 2, 1.2); add('vp', 'biên vùng giá trị', r.vp.vah, 0.8); add('vp', 'biên vùng giá trị', r.vp.val, 0.8); }
    (r.keylv || []).forEach((l) => add('key', l.name.charAt(0).toLowerCase() + l.name.slice(1), l.price, l.big ? 1.3 : 1));
    (r.avwap || []).forEach((v) => add('vwap', 'VWAP neo', v.value, 1));
    [50, 200].forEach((n) => { if (d.n >= n) { let s = 0; for (let j = last - n + 1; j <= last; j++) s += d.c[j]; add('ma', 'MA' + n, s / n, 1); } });
    (r.sd || []).forEach((z) => add('sd', z.kind === 'demand' ? 'vùng cầu' : 'vùng cung', (z.lo + z.hi) / 2, 1));
    if (r.smc) r.smc.ob.forEach((z) => add('sd', 'order block', (z.lo + z.hi) / 2, 1));
    if (r.liq) r.liq.eq.forEach((e) => add('liq', e.kind === 'high' ? 'đỉnh bằng nhau' : 'đáy bằng nhau', e.price, 0.8));
    return out;
  }

  // ---------- Phân tích tổng ----------

  // Ngưỡng chọn được khi đo trên nến thật (tests/aiart.html?eval=1&tune=…). Đổi ở đây thì đo lại.
  const TUNE = { trendProm: 1, srProm: 0.8, srHalf: 0.5, srMin: 35 };

  // Cộng `by` vào mọi vị trí nến trong kết quả (các khóa i, i0, i1, from, first, last, end, brk, vi, ci, broken, anchor và cup.a/b/c).
  const IDX = { i: 1, i0: 1, i1: 1, from: 1, first: 1, last: 1, end: 1, brk: 1, vi: 1, ci: 1, broken: 1, anchor: 1 };
  function shiftIdx(o, by) {
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (typeof v === 'number') { if (IDX[k] && !(k === 'end' && 'r2' in o) && v >= 0 && Number.isInteger(v)) o[k] = v + by; } else if (k === 'cup' && v) ['a', 'b', 'c'].forEach((q) => { v[q] += by; }); else if (k !== 'bins') shiftIdx(v, by);
    });
  }

  // opts: { only: [khóa cần tính], rsi: mảng RSI có sẵn, macd: mảng đường MACD có sẵn }
  // Xu hướng tại nến i: giá trên MA50 và MA50 đang lên → 1; dưới MA50 và MA50 đang xuống → −1; còn lại 0.
  function trendSide(d) {
    const sum = [0];
    for (let i = 0; i < d.n; i++) sum.push(sum[i] + d.c[i]);
    const ma = (e) => (sum[e + 1] - sum[e - 49]) / 50;
    return (i) => { if (i < 60) return 0; const m = ma(i), up = m - ma(i - 10); return d.c[i] > m && up > 0 ? 1 : d.c[i] < m && up < 0 ? -1 : 0; };
  }

  // Chỉnh độ tin cậy theo kết quả đo trên giá thật: chỉ những khác biệt lặp lại ở cả 4 mẫu đo độc lập
  // (3 nhóm 30 mã 2021–2026 và 50 mã 2016–2021, so với lệnh cùng chiều đặt ở phiên bất kỳ; cách đo ở js/chart-auto-check.js).
  function calibrate(out, side) {
    const adj = (x, by, note) => { x.conf = Math.max(0, Math.min(100, (x.conf || 0) + by)); if (note) x.why = (x.why || []).concat(note); };
    const along = (i, dir) => side(i) * (dir === 'up' ? 1 : -1);
    if (out.struct) out.struct.events.forEach((e) => {
      const a = along(e.i, e.dir);
      e.conf = 50;
      adj(e, a > 0 ? 20 : a < 0 ? -10 : 0, a > 0 ? 'thuận xu hướng MA50, loại này đo trên giá quá khứ hơn ngẫu nhiên' : a < 0 ? 'ngược xu hướng MA50' : null);
    });
    (out.darvas || []).forEach((b) => { if (b.status !== 'open') { const a = along(b.i1, b.status); adj(b, a > 0 ? 12 : a < 0 ? -8 : 4, a > 0 ? 'phá hộp thuận xu hướng MA50' : a < 0 ? 'phá hộp ngược xu hướng MA50' : null); } });
    (out.volx || []).forEach((v) => {
      if (v.dir === 'flat') return;
      const a = along(v.i, v.dir);
      if (v.name === 'Hấp thụ bán') adj(v, -20, 'đo trên giá quá khứ: giá thường giảm tiếp chứ không bật lên');
      else adj(v, a > 0 ? 12 : a < 0 ? -12 : 0, a > 0 ? 'thuận xu hướng MA50' : a < 0 ? 'ngược xu hướng MA50, hay sai' : null);
    });
    (out.candles || []).forEach((k) => {
      if (k.type === 'hammer') adj(k, -30, 'đo trên giá quá khứ: sau mẫu Búa giá giảm tiếp nhiều hơn bật lên');
      else if (along(k.i, k.dir) < 0) adj(k, -10, 'ngược xu hướng MA50, hay sai');
    });
    if (out.liq) {
      out.liq.sweeps.forEach((v) => adj(v, -15, 'đo trên giá quá khứ: sau khi quét, giá đi tiếp nhiều hơn đảo chiều'));
      out.liq.eq.forEach((v) => adj(v, -10, 'mức kiểu này hay bị xuyên qua hơn là giữ được'));
    }
    (out.sd || []).forEach((z) => { if (z.tests) adj(z, -8, 'đã bị thử lại, vùng chưa thử giữ tốt hơn'); });
    if (out.trend) out.trend.lines.forEach((l) => { if (l.touches >= 3) adj(l, 0, 'chạm càng nhiều lần càng dễ bị phá ở lần tới'); });
  }

  function analyze(bars, opts) {
    opts = opts || {};
    const want = (k) => !opts.only || opts.only.indexOf(k) >= 0;
    const out = { n: bars ? bars.length : 0 };
    if (!bars || bars.length < 30) return out;
    const T = Object.assign({}, TUNE, opts.tune);
    const jump = lastJump(columns(bars), opts.limit);
    // Giá bị nhảy do chưa điều chỉnh: chỉ phân tích phần sau phiên đó (còn ≥ 30 nến), rồi cộng lại vị trí nến.
    if (jump > 0 && bars.length - jump >= 30) {
      const r = analyze(bars.slice(jump), Object.assign({}, opts, { limit: 0, rsi: opts.rsi && opts.rsi.slice(jump), macd: opts.macd && opts.macd.slice(jump) }));
      shiftIdx(r, jump);
      r.n = bars.length; r.jump = jump;
      return r;
    }
    const d = columns(bars);
    const atr = atrSeries(d);
    const from = Math.max(0, d.n - 300);
    const cf = TL && want('conf'); // vùng hội tụ cần kết quả của các mục khác
    const zones = want('sr') || want('plan') || cf ? srZones(d, atr, from, 3, T) : [];
    if (want('trend') || cf) out.trend = trendlines(d, atr, Math.max(0, d.n - 200), T);
    if (want('fib') || want('fibFan') || cf) out.fib = autoFib(d, atr, 150, 0);
    if (want('fibExt')) out.fibExt = fibExtension(d, atr, Math.max(0, d.n - 200));
    if (want('reg')) out.reg = regressionChannel(d, atr, from);
    if (want('sr')) out.sr = zones;
    if (want('pivot') || cf) out.pivot = pivotLevels(d);
    if (want('harmonic')) out.harmonic = harmonics(d, atr, from);
    if (want('smc') || cf) out.smc = smartMoney(d, atr, Math.max(1, d.n - 250), 2);
    if (want('patterns')) out.patterns = patterns(d, atr, from);
    if (want('sd') || cf) out.sd = supplyDemand(d, atr, Math.max(4, d.n - 250), 2);
    if (want('gaps')) out.gaps = gaps(d, atr, from, 6);
    if (want('div')) {
      const ind = I();
      const rsi = opts.rsi || (ind ? ind.rsi(d.c, 14) : []);
      const macd = opts.macd || (ind ? ind.macd(d.c, 12, 26, 9).macd : []);
      const dfrom = Math.max(0, d.n - 150);
      out.div = divergence(d, atr, rsi, dfrom, 2, 'rsi').concat(divergence(d, atr, macd, dfrom, 0.08 * atr[d.n - 1], 'macd'));
    }
    if (want('elliott')) out.elliott = elliott(d, atr, from);
    if (want('vp') || cf) out.vp = volumeNodes(d, 200, 40);
    if (want('candles')) out.candles = candles(d, atr, 60, 8);
    if (TL) {
      const steps = [];
      for (let i = Math.max(1, d.n - 30); i < d.n; i++) if (d.t[i] > d.t[i - 1]) steps.push(d.t[i] - d.t[i - 1]);
      steps.sort((a, b) => a - b);
      const dt = steps.length ? steps[steps.length >> 1] : 86400000;
      if (want('struct')) out.struct = TL.structure(d, atr, from);
      if (want('liq') || cf) out.liq = TL.liquidity(d, atr, from);
      if (want('keylv') || cf) out.keylv = TL.keyLevels(d, dt);
      if (want('avwap') || cf) out.avwap = TL.anchoredVwaps(d, atr, from);
      if (want('pitch')) out.pitch = TL.pitchfork(d, atr, from);
      if (want('fibTime')) out.fibTime = TL.fibTime(d, atr, from);
      if (want('darvas')) out.darvas = TL.darvas(d, atr, Math.max(0, d.n - 200));
      if (want('wyckoff')) out.wyckoff = TL.wyckoff(d, atr, from);
      if (want('volx')) out.volx = TL.volumeSpikes(d, atr, 120, 6);
      if (cf) out.conf = TL.confluence(d, atr, confSources(d, out, zones), 2);
    }
    if (want('fibFan')) out.fibFan = out.fib;
    const side = trendSide(d);
    if (want('plan')) out.plan = scenarios(d, atr, zones, 150, side(d.n - 1));
    calibrate(out, side);
    out.side = side(d.n - 1);
    out.atr = atr[d.n - 1];
    return out;
  }

  // "Đọc nhanh": 2–4 câu ghép từ kết quả đã tính (cần analyze đủ mục). at(i) → chữ ngày của nến i. Chỉ dùng loại tín hiệu đo được
  // hơn ngẫu nhiên (phá cấu trúc, phá hộp, khối lượng thuận xu hướng) để nói về chiều; mức giá chỉ nêu là mốc theo dõi.
  function brief(r, fp, at) {
    if (!r || !r.n || r.n < 60) return [];
    const out = [], n = r.n - 1, ago = (i) => (n - i === 0 ? 'phiên cuối' : at ? at(i) : 'cách ' + (n - i) + ' nến');
    const sig = [];
    if (r.struct) r.struct.events.forEach((e) => sig.push({ i: e.i, dir: e.dir, txt: (e.dir === 'up' ? 'vượt đỉnh ' : 'thủng đáy ') + fp(e.price) }));
    (r.darvas || []).forEach((b) => { if (b.status !== 'open') sig.push({ i: b.i1, dir: b.status, txt: b.status === 'up' ? 'vượt hộp ' + fp(b.hi) : 'thủng hộp ' + fp(b.lo) }); });
    (r.volx || []).forEach((v) => { if (v.name === 'Bùng nổ mua' || v.name === 'Xả mạnh') sig.push({ i: v.i, dir: v.dir, txt: v.name === 'Xả mạnh' ? 'xả mạnh khối lượng gấp ' + num(v.rv) + ' lần' : 'bùng nổ mua khối lượng gấp ' + num(v.rv) + ' lần' }); });
    const near = sig.filter((x) => n - x.i <= 30).sort((a, b) => b.i - a.i), last = near[0];
    const trend = r.side > 0 ? 'Xu hướng tăng: giá trên MA50 và MA50 đang lên' : r.side < 0 ? 'Xu hướng giảm: giá dưới MA50 và MA50 đang xuống' : 'Xu hướng chưa rõ: giá và MA50 chưa cùng chiều';
    out.push(trend + '.');
    if (last) {
      const d = last.dir === 'up' ? 1 : -1, same = r.side * d;
      const cnt = near.filter((x) => x.dir === last.dir).length;
      out.push('Tín hiệu theo đà gần nhất: ' + last.txt + ' (' + ago(last.i) + '), ' + (same > 0 ? 'thuận xu hướng' : same < 0 ? 'ngược xu hướng nên độ tin thấp hơn' : 'chờ xu hướng xác nhận') +
        (cnt > 1 ? '; ' + cnt + ' tín hiệu cùng chiều trong 30 nến' : '') + '.');
    } else out.push('Chưa có tín hiệu theo đà trong 30 nến gần nhất.');
    if (r.plan) {
      const h = r.struct && r.struct.hold;
      out.push('Mốc theo dõi: vượt ' + fp(r.plan.up.level) + ' hoặc thủng ' + fp(r.plan.down.level) + (h ? '; ' + (r.struct.bias === 'up' ? 'cấu trúc tăng hỏng nếu đóng cửa dưới ' : 'cấu trúc giảm hỏng nếu đóng cửa trên ') + fp(h.price) : '') + '.');
    }
    return out;
  }

  // Tóm tắt ngắn từng mục cho danh sách tích chọn. fp: hàm định dạng giá.
  function summary(r, key, fp) {
    fp = fp || ((v) => String(Math.round(v * 100) / 100));
    if (!r || !r.n || r.n < 30) return 'Cần ít nhất 30 nến';
    const x = r[key];
    switch (key) {
      case 'trend': {
        if (!x || !x.lines.length) return 'Chưa có đường hợp lệ';
        return x.lines.map((l) => (l.kind === 'support' ? 'hỗ trợ' : 'kháng cự') + ' ' + l.touches + ' điểm chạm').join(', ') + (x.channel ? ', có kênh giá' : '') +
          (x.broken && x.broken.length ? '; vừa ' + x.broken.map((l) => (l.kind === 'support' ? 'thủng hỗ trợ' : 'vượt kháng cự')).join(', ') + ' xu hướng' : '');
      }
      case 'fib': return x ? 'Sóng ' + (x.dir === 'up' ? 'tăng ' : 'giảm ') + fp(x.start.price) + ' → ' + fp(x.end.price) + (x.near ? ', giá đang quanh mức ' + String(x.near.lv).replace('.', ',') : '') : 'Biên độ quá nhỏ';
      case 'sr': return x && x.length ? x.length + ' vùng' : 'Chưa có mức chạm 2 lần';
      case 'fibExt': return x ? 'Sóng ' + (x.dir === 'up' ? 'tăng ' : 'giảm ') + fp(x.a.price) + ' → ' + fp(x.b.price) + ', hồi về ' + fp(x.c.price) +
        '; mục tiêu 1,618: ' + fp(x.levels[2].price) : 'Chưa có sóng và nhịp hồi phù hợp';
      case 'reg': return x ? 'Kênh ' + (x.dir === 'up' ? 'tăng' : x.dir === 'down' ? 'giảm' : 'đi ngang') + ' ' + (x.i1 - x.i0 + 1) + ' nến, giá đang ' +
        (x.pos >= 1.5 ? 'sát biên trên' : x.pos <= -1.5 ? 'sát biên dưới' : x.pos >= 0 ? 'trên đường giữa' : 'dưới đường giữa') : 'Chưa đủ dữ liệu';
      case 'pivot': {
        if (!x) return 'Chưa đủ dữ liệu kỳ trước';
        const g = (nm) => x.levels.find((q) => q.name === nm).price;
        return 'Theo ' + (x.period === 'day' ? 'ngày' : x.period === 'month' ? 'tháng' : 'năm') + ' trước: P ' + fp(g('P')) + ', R1 ' + fp(g('R1')) + ', S1 ' + fp(g('S1'));
      }
      case 'harmonic': return x && x.length ? x.map((p) => p.name + (p.dir === 'up' ? ' tăng' : ' giảm') + (p.status === 'forming' ? ' (đang hình thành)' : p.status === 'projected' ? ' (chờ tới vùng D)' : '')).join(', ') : 'Không thấy mô hình';
      case 'smc': return x && (x.ob.length || x.fvg.length) ? x.ob.length + ' order block, ' + x.fvg.length + ' FVG còn hiệu lực' : 'Không có vùng còn hiệu lực';
      case 'patterns': return x && x.length ? x.map((p) => p.name + STATUS[p.status]).join(', ') : 'Không thấy mô hình';
      case 'sd': return x && x.length ? x.filter((z) => z.kind === 'demand').length + ' vùng cầu, ' + x.filter((z) => z.kind === 'supply').length + ' vùng cung' : 'Không thấy vùng còn hiệu lực';
      case 'gaps': return x && x.length ? x.length + ' khoảng trống' : 'Không có';
      case 'div': return x && x.length ? x.map((v) => (v.ind === 'rsi' ? 'RSI ' : 'MACD ') + (v.dir === 'bull' ? 'tăng' : 'giảm') + (v.type === 'hidden' ? ' (ẩn)' : '')).join(', ') : 'Không thấy phân kỳ';
      case 'elliott': return x ? 'Sóng đẩy ' + (x.dir === 'up' ? 'tăng' : 'giảm') + (x.next ? ', có thể đang ở sóng 5, mục tiêu ' + fp(x.next.lo) + '–' + fp(x.next.hi) : '') + (x.abc.length ? ', đang điều chỉnh ' + x.abc.map((w) => w.label).join('-') : '') : 'Không khớp quy tắc sóng';
      case 'struct': return x ? 'Xu hướng ' + (x.bias === 'up' ? 'tăng' : x.bias === 'down' ? 'giảm' : 'chưa rõ') + (x.labels.length ? ', gần nhất: ' + x.labels.slice(-4).map((l) => l.label).join(' ') : '') +
        (x.hold ? '; ' + (x.bias === 'up' ? 'giữ khi còn trên ' : 'giữ khi còn dưới ') + fp(x.hold.price) : '') : 'Chưa đủ đỉnh đáy';
      case 'liq': return x && (x.eq.length || x.sweeps.length) ? x.eq.length + ' mức đỉnh / đáy bằng nhau, ' + x.sweeps.length + ' lần quét gần đây' : 'Không có';
      case 'keylv': return x && x.length ? x.map((l) => l.name + ' ' + fp(l.price)).join(', ') : 'Chưa đủ dữ liệu';
      case 'avwap': return x && x.length ? x.map((v) => 'từ ' + v.tag + ' ' + fp(v.value) + (v.above ? ' (giá ở trên)' : ' (giá ở dưới)')).join(', ') : 'Không có khối lượng';
      case 'pitch': return x ? x.name + ' ' + (x.dir === 'up' ? 'tăng' : 'giảm') + ', đường giữa ' + fp(x.median) : 'Không có bộ 3 điểm mà giá còn nằm trong hai nhánh';
      case 'fibFan': return x ? 'Theo sóng ' + (x.dir === 'up' ? 'tăng ' : 'giảm ') + fp(x.start.price) + ' → ' + fp(x.end.price) : 'Biên độ quá nhỏ';
      case 'fibTime': return x ? 'Mốc kế tiếp ' + num(x.next.lv) + (x.next.bars ? ' sau khoảng ' + x.next.bars + ' nến' : ' là hôm nay') + ', ' + x.hit + '/' + x.past + ' mốc đã qua trùng điểm xoay' : 'Chưa đủ điểm xoay';
      case 'darvas': {
        if (!x || !x.length) return 'Không thấy hộp';
        const b = x[x.length - 1];
        return 'Hộp gần nhất ' + fp(b.lo) + '–' + fp(b.hi) + (b.status === 'open' ? ', giá còn trong hộp' : b.status === 'up' ? ', đã vượt lên' : ', đã thủng xuống');
      }
      case 'wyckoff': return x ? (x.kind === 'accumulation' ? 'Có thể là tích lũy ' : 'Có thể là phân phối ') + fp(x.lo) + '–' + fp(x.hi) + ': ' + x.marks.map((m) => m.label).join(', ') : 'Không thấy vùng phù hợp';
      case 'volx': return x && x.length ? x.length + ' phiên, gần nhất: ' + x[x.length - 1].name + ' (gấp ' + num(x[x.length - 1].rv) + ' lần)' : 'Không có';
      case 'conf': return x && x.length ? x.map((z) => (z.kind === 'support' ? 'đỡ ' : 'cản ') + fp(z.lo) + '–' + fp(z.hi) + ' (' + z.n + ' phương pháp)').join(', ') : 'Không có mức nào trùng 3 phương pháp';
      case 'vp': return x ? 'POC ' + fp((x.poc.lo + x.poc.hi) / 2) : 'Không có khối lượng';
      case 'candles': return x && x.length ? x.length + ' tín hiệu, gần nhất: ' + x[x.length - 1].name : 'Không có';
      case 'plan': {
        if (!x) return '';
        const t = x.trade;
        return 'Vượt ' + fp(x.up.level) + ' → ' + fp(x.up.target) + ', thủng ' + fp(x.down.level) + ' → ' + fp(x.down.target) +
          (t ? '. ' + t.name + ' ' + fp(t.entry) + ', mục tiêu ' + fp(t.target) + ', cắt lỗ ' + fp(t.stop) + ', lời/lỗ ' + (Math.round(t.rr * 10) / 10).toString().replace('.', ',')
            : x.skip ? '. Chưa vẽ lệnh mua: ' + x.skip : '. Chưa có điểm mua đạt lời/lỗ từ 1,5' + (x.best != null ? ' (cao nhất ' + (Math.round(x.best * 10) / 10).toString().replace('.', ',') + ')' : ''));
      }
    }
    return '';
  }

  // Độ tin cậy cao nhất trong một mục (null = mục không chấm điểm hoặc không có hình).
  const LISTS = { trend: (x) => x.lines, smc: (x) => x.ob.concat(x.fvg), liq: (x) => x.eq.concat(x.sweeps), struct: (x) => x.events.slice(-1) };
  function topConf(r, key) {
    const x = r && r[key];
    if (!x || ['pivot', 'keylv', 'gaps', 'plan', 'fibFan'].indexOf(key) >= 0) return null;
    const l = (LISTS[key] ? LISTS[key](x) : Array.isArray(x) ? x : [x]).map((z) => z.conf).filter((c) => c != null);
    return l.length ? Math.max.apply(null, l) : null;
  }

  const wide10 = (str) => String(str).length * 5.8 + 8; // bề rộng ước tính của nhãn cỡ 10
  // Nhãn tại nến (mẫu nến, quét, khối lượng, HH / HL…) đè nhau thì dời ra xa nến từng nấc; quá 4 nấc thì chỉ giữ hình, bỏ chữ.
  // taken = [{ x (tâm), y, w (nửa bề rộng) }]: nhãn mép phải đã đặt; cố tránh, hết chỗ thì chấp nhận nằm chung vùng với chúng.
  function placeMarks(items, taken) {
    const box = [], out = items.map(() => null);
    items.map((x, k) => ({ x: x, k: k })).filter((q) => isFinite(q.x.x) && isFinite(q.x.y)).sort((a, b) => b.x.pr - a.x.pr || a.k - b.k).forEach((q) => {
      const w = wide10(q.x.text) / 2;
      const hit = (l, y) => l.some((b) => Math.abs(b.x - q.x.x) < b.w + w && Math.abs(b.y - y) < 14);
      for (let t = 0; t < (taken && taken.length ? 10 : 5); t++) {
        const y = q.x.y + q.x.k * 15 * (t % 5);
        if (hit(box, y) || (t < 5 && taken && hit(taken, y))) continue;
        box.push({ x: q.x.x, y: y, w: w });
        out[q.k] = y;
        break;
      }
    });
    return out;
  }

  // Xếp nhãn theo chiều dọc không chồng nhau: items [{ y, pr }] → mảng vị trí y (null = bỏ nhãn vì hết chỗ, bỏ nhãn ưu tiên thấp trước).
  // Các nhãn sát nhau gộp thành khối, khối đặt ở vị trí trung bình nên nhãn lệch ít nhất so với mức giá của nó.
  function layoutLabels(items, height, gap, max) {
    const out = items.map(() => null);
    const cap = Math.max(1, Math.min(max, Math.floor((height - 12) / gap)));
    const use = items.map((x, k) => ({ y: x.y, pr: x.pr || 0, k: k })).filter((x) => isFinite(x.y) && x.y >= 0 && x.y <= height)
      .sort((a, b) => b.pr - a.pr || a.k - b.k).slice(0, cap).sort((a, b) => a.y - b.y || a.k - b.k);
    const blocks = [];
    const place = (b) => { b.top = Math.max(gap / 2, Math.min(height - gap / 2 - (b.n - 1) * gap, b.sum / b.n)); };
    use.forEach((x) => {
      let b = { n: 1, sum: x.y, ks: [x.k] };
      place(b);
      while (blocks.length && blocks[blocks.length - 1].top + blocks[blocks.length - 1].n * gap > b.top) {
        const p = blocks.pop();
        // Vị trí mong muốn của phần tử thứ j trong khối quy về đỉnh khối: y − j × gap.
        b = { n: p.n + b.n, sum: p.sum + b.sum - b.n * p.n * gap, ks: p.ks.concat(b.ks) };
        place(b);
      }
      blocks.push(b);
    });
    blocks.forEach((b) => b.ks.forEach((k, j) => { out[k] = b.top + j * gap; }));
    return out;
  }

  const api = {
    topConf: topConf, layoutLabels: layoutLabels, placeMarks: placeMarks,
    REV: '2026-12-23.8', // đổi khi sửa thuật toán, hiện ở trang xem thử tests/aiart.html
    ITEMS: ITEMS, KEYS: KEYS, PRESETS: PRESETS, HARMONICS: HARMONICS, NAMES: NAMES, STATUS: STATUS, CONF_LEVELS: CONF_LEVELS, confName: confName, TUNE: TUNE, CANDLE_NAMES: CANDLE_NAMES,
    analyze: analyze, summary: summary, brief: brief,
    // Xuất để kiểm thử.
    pivots: (bars, k) => pivots(columns(bars), 0, k),
    zigzag: (bars, mult) => { const d = columns(bars); const a = atrSeries(d); return zigzag(d, 0, (i) => mult * a[i]); },
    rr: rr,
  };
  if (!KC) return api;

  // ---------- Vẽ ----------

  // Nhãn ở mép phải của mọi hình AI Art trên một biểu đồ được xếp chung để không đè nhau. chart.js gọi setLabels mỗi lần vẽ lại;
  // từng overlay hỏi slot() lúc vẽ, vị trí tính lại khi khung nhìn hoặc thang giá đổi.
  const LABELS = new WeakMap();
  let lastSet = null;
  api.setLabels = function (chart, specs, raw, edge, wide) {
    const idx = {};
    raw.forEach((b, i) => { idx[b.timestamp] = i; });
    // Điểm của Jarvis có thể không trùng mốc nến của khung đang xem: lấy nến gần nhất phía trước, ngày tương lai kéo dài theo khoảng cách hai nến cuối.
    const at = (t) => {
      const n = raw.length - 1;
      if (idx[t] != null || n < 1) return idx[t];
      if (t > raw[n].timestamp) return n + (t - raw[n].timestamp) / (raw[n].timestamp - raw[n - 1].timestamp);
      let a = 0, b = n; while (a < b) { const m = (a + b + 1) >> 1; if (raw[m].timestamp <= t) a = m; else b = m - 1; }
      return a;
    };
    const list = specs.filter((s) => !s.paneId && ((s.name === 'vstAutoPath' && s.extendData.tail && s.extendData.title) || (s.extendData.text && ((s.name === 'vstAutoZone' && s.extendData.toEdge) || (s.name === 'vstAutoLine' && s.extendData.textAt === 'edge')))))
      .map((s) => (s.name === 'vstAutoPath' ? { sig: s._sig, tail: true, i1: at(s.points[s.points.length - 1].timestamp), v0: s.points[s.points.length - 1].value, v1: s.points[s.points.length - 1].value, dy: s.points[s.points.length - 1].value >= s.points[0].value ? -12 : 12, e: Object.assign({}, s.extendData, { text: s.extendData.title }), pr: 140 } : {
        sig: s._sig, zone: s.name === 'vstAutoZone', i0: at(s.points[0].timestamp), i1: at(s.points[1].timestamp), v0: s.points[0].value, v1: s.points[1].value,
        e: s.extendData, dy: s.extendData.plain && s.name === 'vstAutoLine' ? s.extendData.textDy || -9 : 0, // chữ trơn không nền: nằm trên đường, không để đường gạch ngang chữ
        pr: (s._m && s._m.conf != null ? s._m.conf : 50) + ({ plan: 60, conf: 30, trend: 25, sr: 25, patterns: 25 }[s._k] || 0),
      }));
    const marks = specs.filter((s) => !s.paneId && s.extendData.text && at(s.points[0].timestamp) != null && (s.name === 'vstAutoMark' || (s.name === 'vstAutoLine' && s.extendData.textAt !== 'edge')))
      .map((s) => {
        const e = s.extendData, p0 = s.points[0], p1 = s.points[1] || p0, a = e.textAt === 'start' || s.name === 'vstAutoMark' ? p0 : p1, b = e.textAt === 'mid' ? p0 : a;
        return { sig: s._sig, line: s.name === 'vstAutoLine', i: at(a.timestamp), j: at(b.timestamp), v: a.value, w: b.value, e: e, pr: ({ patterns: 95 }[s._k]) || (e.plain ? 90 : s._m && s._m.conf != null ? s._m.conf : 50) };
      });
    const rec = { list: list, marks: marks, edge: edge, max: wide ? 26 : 10, key: '', y: {} };
    LABELS.set(chart, rec);
    lastSet = rec;
  };
  function slot(p, sig, y) {
    const rec = LABELS.get(p.chart) || lastSet;
    if (!rec || !sig || !rec.list.some((x) => x.sig === sig)) return y;
    const W = p.bounding.width, H = p.bounding.height, Y = (v) => p.yAxis.convertToPixel(v), X = (i) => p.xAxis.convertToPixel(i);
    const a = rec.list[0], key = [W, H, X(0), X(100), Y(a.v0), Y(a.v0 * 1.1)].map((v) => Math.round(v * 10)).join();
    if (key !== rec.key) {
      rec.key = key;
      const ys = rec.list.map((x) => {
        const y0 = Y(x.v0), y1 = Y(x.v1), ex = W - (x.e.edge != null ? x.e.edge : rec.edge);
        if (x.tail) return X(x.i1) < 0 || X(x.i1) > W + 30 || y1 < -20 || y1 > H + 20 ? NaN : y1 + x.dy; // tên kịch bản cạnh đầu mũi tên
        // Vùng bị cắt một phần: nhãn nằm giữa phần còn nhìn thấy.
        if (x.zone) { const t = Math.min(y0, y1), b = Math.max(y0, y1); return b < 0 || t > H ? NaN : (Math.max(0, t) + Math.min(H, b)) / 2; }
        const x0 = X(x.i0), x1 = X(x.i1);
        return x.dy + (x1 > x0 && Math.abs(y1 - y0) > 0.01 ? y0 + ((y1 - y0) * (Math.max(x1, ex) - x0)) / (x1 - x0) : y1);
      });
      const pos = layoutLabels(ys.map((v, k) => ({ y: v, pr: rec.list[k].pr })), H, 17, rec.max);
      rec.y = {};
      rec.list.forEach((x, k) => { rec.y[x.sig] = pos[k]; });
    }
    return rec.y[sig];
  }
  const small = (p) => p.bounding.width < 620;
  // Nhãn mép phải quá dài (giá nhiều chữ số như Bitcoin): dùng nhãn ngắn để không lấn lên nến.
  const textOf = (e, p) => (e.short && (small(p) || ((e.toEdge || e.textAt === 'edge') && String(e.text).length > 30)) ? e.short : e.text);
  // Nhãn canh giữa không bị cắt ở mép trái / phải khung giá.
  const keepIn = (x, str, W) => { const w = wide10(str) / 2 + 2; return x < -w || x > W + w ? x : Math.max(w, Math.min(W - w, x)); };
  const markY = (y, e) => y + (e.pos === 'above' ? -1 : 1) * (e.shape === 'none' ? 12 : 24);
  function markSlot(p, e, y) {
    const rec = LABELS.get(p.chart) || lastSet, me = rec && rec.marks.find((m) => m.sig === e.src);
    if (!me) return y;
    const Y = (v) => p.yAxis.convertToPixel(v), X = (i) => p.xAxis.convertToPixel(i);
    const v0 = rec.marks[0].v, view = [X(0), X(100), Y(v0), Y(v0 * 1.1)].map((v) => Math.round(v * 10)).join(); // cả nhóm chỉ xếp lại khi khung nhìn đổi
    if (rec.mkey !== view) {
      rec.mkey = view;
      if (rec.list.length) slot(p, rec.list[0].sig, 0);
      const right = p.bounding.width - rec.edge - 4;
      const taken = rec.list.filter((x) => rec.y[x.sig] != null).map((x) => { const w = wide10(textOf(x.e, p)) / 2 + 4; return { x: right - w, y: rec.y[x.sig], w: w }; });
      const pos = placeMarks(rec.marks.map((m) => {
        if (!m.line) {
          const y = markY(Y(m.v), m.e), top = y < 10 && Y(m.v) > -4; // sát mép trên khung: đặt ngay mép rồi xếp xuống dưới
          return { x: X(m.i), y: top ? 10 : y, k: top || m.e.pos !== 'above' ? 1 : -1, text: m.e.text, pr: m.pr };
        }
        // Chữ dọc theo đường (tên mô hình, phân kỳ, BOS): đặt đúng như overlay vstAutoLine rồi tính tâm chữ.
        const x = (X(m.i) + X(m.j)) / 2, tx = textOf(m.e, p), dy = m.e.textDy || -9, h = wide10(tx) / 2 + 4;
        return { x: x > p.bounding.width - 120 ? Math.min(x, p.bounding.width) - h : x + h, y: (Y(m.v) + Y(m.w)) / 2 + dy, k: dy < 0 ? -1 : 1, text: tx, pr: m.pr };
      }), taken);
      rec.my = {};
      rec.marks.forEach((m, k) => { rec.my[m.sig] = pos[k]; });
    }
    return rec.my[e.src];
  }
  // Nhãn bị dời khỏi mức giá thật hơn 12px: nét chấm nối nhãn với mức đó.
  const lead = (figs, x, sy, y, col) => {
    if (Math.abs(sy - y) <= 12) return;
    figs.push({ type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: x, y: sy }, { x: x + 12, y: y }] }, styles: { color: tint(col, 'aa'), size: 1, style: 'dashed', dashedValue: [2, 2] } });
  };
  // Hình AI Art chọn / kéo / đổi màu được như hình vẽ tay: chỉ nét chính (đường, cạnh vùng, tam giác nhãn nến) nhận chuột,
  // phần tô nền và nhãn chữ bỏ qua sự kiện (ignoreEvent) để không chặn thao tác kéo biểu đồ.
  // extendData.fixed = chỉ xem (hồ sơ khối lượng, sóng Elliott, kịch bản, đường trên khung chỉ báo dưới): mọi nét bỏ qua chuột.
  // Màu / độ dày / nét đứt người dùng chọn nằm ở overlay.styles.line, được ưu tiên hơn extendData.

  const HEX = /^#[0-9a-f]{6}$/i;
  const tint = (c, a) => (HEX.test(c) ? c + a : c);
  function ext(o) {
    const e = Object.assign({}, o.extendData || {});
    const l = o.styles && o.styles.line;
    if (l) {
      if (HEX.test(l.color || '')) e.color = l.color;
      if (l.size > 0) e.size = l.size;
      if (l.style) e.dash = l.style === 'dashed';
    }
    return e;
  }

  function label(x, y, str, color, o) {
    o = o || {};
    return {
      type: 'text', ignoreEvent: true,
      attrs: { x: x, y: y, text: str, align: o.align || 'left', baseline: o.baseline || 'middle' },
      styles: {
        style: 'fill', color: o.fg || '#ffffff', size: o.size || 11, weight: o.weight || '600',
        backgroundColor: o.bg === false ? 'transparent' : tint(color, 'e6'), borderColor: 'transparent', borderSize: 0, borderRadius: 3,
        paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2,
      },
    };
  }
  const line = (pts, color, o) => ({
    type: 'line', ignoreEvent: !(o && o.ev), attrs: Array.isArray(pts[0]) ? pts.map((p) => ({ coordinates: p })) : { coordinates: pts },
    styles: { color: color, size: (o && o.size) || 1, style: o && o.dash ? 'dashed' : 'solid', dashedValue: [5, 4] },
  });
  const poly = (pts, color, a, ev) => ({ type: 'polygon', ignoreEvent: !ev, attrs: { coordinates: pts }, styles: { style: 'fill', color: tint(color, a || '22') } });
  const rect = (x, y, w, h, color, a) => ({ type: 'rect', ignoreEvent: true, attrs: { x: x, y: y, width: w, height: h }, styles: { style: 'fill', color: tint(color, a || '22') } });

  function farPoint(a, b, width) {
    const dx = b.x - a.x;
    if (Math.abs(dx) < 1e-6) return { x: b.x, y: b.y };
    return { x: width, y: a.y + ((b.y - a.y) * (width - a.x)) / dx };
  }

  function arrowHead(from, to, color) {
    const ang = Math.atan2(to.y - from.y, to.x - from.x), L = 9, w = 0.45;
    return poly([to, { x: to.x - L * Math.cos(ang - w), y: to.y - L * Math.sin(ang - w) }, { x: to.x - L * Math.cos(ang + w), y: to.y - L * Math.sin(ang + w) }], color, 'ff');
  }

  // Đầu mũi tên hở, nét mảnh như công cụ vẽ tay (đường kịch bản của Jarvis).
  function openHead(from, to, color, size) {
    const ang = Math.atan2(to.y - from.y, to.x - from.x), L = 10, w = 0.5, wing = (k) => ({ x: to.x - L * Math.cos(ang + k * w), y: to.y - L * Math.sin(ang + k * w) });
    return line([wing(-1), to, wing(1)], color, { size: size });
  }

  const base = { totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, lock: true };
  const live = (e) => !e.fixed; // nét chính nhận chuột (chọn, kéo) khi hình không phải loại chỉ xem

  const OVERLAYS = [
    // Đường 2 điểm. extendData: { color, dash, size, extend: 'right' | 'none', text, textAt: 'end' | 'start' | 'mid' | 'edge', edge }
    // edge: số px chừa ở mép phải cho kịch bản; nhãn 'edge' đặt ở đó thay vì sát mép để không đè hình kịch bản.
    Object.assign({}, base, {
      name: 'vstAutoLine', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay);
        if (c.length < 2) return [];
        const col = e.color || '#2962ff';
        const end = e.extend === 'right' && c[1].x >= c[0].x ? farPoint(c[0], c[1], p.bounding.width) : c[1];
        const figs = [line([c[0], end], col, { dash: e.dash, size: e.size, ev: live(e) })];
        if (e.text) {
          const edgeX = p.bounding.width - (e.edge || 0);
          const atEdge = e.textAt === 'edge' ? (end.x > edgeX && c[1].x < edgeX ? farPoint(c[0], c[1], edgeX) : end) : null;
          const at = e.textAt === 'start' ? c[0] : e.textAt === 'mid' ? { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 } : atEdge || c[1];
          const right = !!atEdge || at.x > p.bounding.width - 120;
          const sy = atEdge ? slot(p, e.src, at.y + (e.textDy || -9)) : markSlot(p, e, at.y + (e.textDy || -9));
          if (atEdge && sy != null) lead(figs, at.x - 4, sy, at.y, col);
          if (sy != null) figs.push(label(right ? Math.min(at.x, p.bounding.width) - 4 : at.x + 4, sy, textOf(e, p), col, { size: small(p) ? 10 : 11, align: right ? 'right' : 'left', bg: e.plain ? false : undefined, fg: e.plain ? col : undefined }));
        }
        return figs;
      },
      // extendData.axis: nhãn giá trên trục giá cùng màu đường (đường cảnh báo giá, như TradingView).
      createYAxisFigures: function (p) {
        const e = ext(p.overlay), pt = p.overlay.points[0], c = p.coordinates[0];
        if (!e.axis || !pt || !c || !Number.isFinite(pt.value) || !Number.isFinite(c.y)) return [];
        const sym = p.chart.getSymbol && p.chart.getSymbol();
        const d = sym && Number.isFinite(sym.pricePrecision) ? sym.pricePrecision : 2;
        return [{ type: 'text', ignoreEvent: true, attrs: { x: 0, y: c.y, text: pt.value.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }), align: 'left', baseline: 'middle' },
          styles: { style: 'fill', color: '#111111', size: 11, family: 'Helvetica Neue', weight: 'normal', backgroundColor: e.color || '#f0b90b',
            paddingLeft: 4, paddingRight: 4, paddingTop: 3, paddingBottom: 3, borderRadius: 2, borderSize: 0, borderColor: 'transparent' } }];
      },
    }),
    // Vùng giá: điểm 1 = (thời điểm đầu, cạnh trên), điểm 2 = (thời điểm cuối, cạnh dưới). extendData: { color, text, toEdge, alpha, border, edge }
    Object.assign({}, base, {
      name: 'vstAutoZone', totalStep: 3,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay);
        if (c.length < 2) return [];
        const col = e.color || '#2962ff';
        const x0 = Math.min(c[0].x, c[1].x), x1 = e.toEdge ? p.bounding.width : Math.max(c[0].x, c[1].x);
        const y0 = Math.min(c[0].y, c[1].y), h = Math.max(1, Math.abs(c[1].y - c[0].y));
        const figs = [rect(x0, y0, Math.max(1, x1 - x0), h, col, e.alpha || '26')];
        // Cạnh trên / dưới: nét chính để chọn, kéo vùng (vùng không viền thì vẽ rất mờ).
        figs.push(line([[{ x: x0, y: y0 }, { x: x1, y: y0 }], [{ x: x0, y: y0 + h }, { x: x1, y: y0 + h }]], tint(col, e.border ? '99' : '33'),
          { dash: e.dash, size: e.size, ev: live(e) }));
        if (e.text && e.toEdge) {
          const sy = slot(p, e.src, y0 + h / 2);
          if (sy != null) lead(figs, Math.max(x0 + 60, x1 - (e.edge || 0)) - 4, sy, y0 + h / 2, col);
          if (sy != null) figs.push(label(Math.max(x0 + 60, x1 - (e.edge || 0)) - 4, sy, textOf(e, p), col, { align: 'right', size: small(p) ? 10 : 11 }));
        } else if (e.text) figs.push(label(x0 + 3, y0 + 9, textOf(e, p), col, { size: 10 })); // hộp có điểm cuối: tên ở góc trên trái
        return figs;
      },
    }),
    // Nhãn tại một nến. extendData: { text, color, pos: 'above' | 'below', shape: 'tri' | 'none' }
    Object.assign({}, base, {
      name: 'vstAutoMark', totalStep: 2,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay);
        if (!c.length) return [];
        const col = e.color || '#2962ff';
        const k = e.pos === 'above' ? -1 : 1;
        const y = c[0].y + k * 6, x = c[0].x;
        const figs = [];
        if (e.shape !== 'none') figs.push(poly([{ x: x, y: y }, { x: x - 5, y: y + k * 8 }, { x: x + 5, y: y + k * 8 }], col, 'ff', live(e)));
        const ly = e.text ? markSlot(p, e, markY(c[0].y, e)) : null;
        if (ly != null) figs.push(label(keepIn(x, e.text, p.bounding.width), ly, e.text, col, { align: 'center', size: 10, bg: e.plain ? false : undefined, fg: e.plain ? col : undefined }));
        return figs;
      },
    }),
    // Đường gấp khúc qua nhiều điểm, nhãn ở từng điểm. extendData: { color, labels: [], dash, circle: true (nhãn tròn kiểu Elliott), title }
    Object.assign({}, base, {
      name: 'vstAutoPath', totalStep: 99,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay);
        if (c.length < 2) return [];
        const col = e.color || '#2962ff';
        const figs = [line(c.slice(0, -1).map((pt, k) => [pt, c[k + 1]]), col, { dash: e.dash, size: e.size || 1.5, ev: live(e) })];
        if (e.arrow) figs.push((e.tail ? openHead : arrowHead)(c[c.length - 2], c[c.length - 1], col, e.size || 1.5));
        // Nhãn từng điểm: điểm cao hơn hai bên (y nhỏ hơn) → phía trên; hai điểm sát nhau thì nhãn sau dời ra xa để không đè.
        const marks = [];
        (e.labels || []).forEach((t, k) => {
          if (!t || !c[k]) return;
          const prev = c[k - 1], next = c[k + 1];
          const above = (!prev || c[k].y <= prev.y) && (!next || c[k].y <= next.y) ? true : (!prev || c[k].y >= prev.y) && (!next || c[k].y >= next.y) ? false : (prev ? c[k].y < prev.y : c[k].y < next.y);
          marks.push({ x: c[k].x, y: c[k].y + (above ? -12 : 12), k: above ? -1 : 1, text: t, pr: 1 });
        });
        const ys = placeMarks(marks);
        marks.forEach((m, k) => { if (ys[k] != null) figs.push(label(m.x, ys[k], m.text, col, { align: 'center', size: e.circle ? 12 : 10 })); });
        if (e.title && e.tail) { // tên ở cuối đường (kịch bản của Jarvis), xếp chung với nhãn mép phải
          // Đủ chỗ thì đặt bên phải mũi tên để không che các nhịp; khung hẹp thì đặt trên / dưới mũi tên, sát mép phải.
          const z = c[c.length - 1], t = small(p) && e.short ? e.short : e.title, w = wide10(t) + 8, W = p.bounding.width - 4, side = z.x + 10 + w <= W;
          const y = side ? z.y : z.y + (z.y <= c[0].y ? -12 : 12), sy = slot(p, e.src, y);
          if (sy != null) { const x = Math.max(w, side ? z.x + 10 + w : Math.min(W, z.x + w)); if (Math.abs(sy - y) > 12) lead(figs, side ? z.x + 16 : x - 12, sy, z.y, col); figs.push(label(x, sy, t, col, { align: 'right', size: small(p) ? 10 : 11 })); }
        } else if (e.title) {
          const top = c.reduce((m, q) => (q.y < m.y ? q : m), c[0]);
          const tt = small(p) && e.short ? e.short : e.title;
          const ty = ys.reduce((m, y) => (y != null ? Math.min(m, y - 17) : m), top.y - 14);
          figs.push(label(keepIn((c[0].x + c[c.length - 1].x) / 2, tt, p.bounding.width), ty, tt, col, { align: 'center', size: small(p) ? 10 : 11 }));
        }
        return figs;
      },
    }),
    // Kịch bản ở bên phải nến cuối: mũi tên vượt kháng cự / thủng hỗ trợ và hộp lệnh mua (giá vào, mục tiêu, cắt lỗ).
    // Điểm 1 = nến cuối. extendData: { up: { level, target, text }, down: {…}, trade: { entry, target, stop, texts }, upColor, downColor, entryColor }
    Object.assign({}, base, {
      name: 'vstAutoPlan', totalStep: 2,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay), Y = p.yAxis;
        if (!c.length || !Y) return [];
        const W = p.bounding.width;
        const x0 = c[0].x + 6 + (e.shift || 0);
        const room = Math.max(60, Math.min(220, W - x0 - 4));
        const yv = (v) => Y.convertToPixel(v);
        const figs = [];
        const t = e.trade;
        const T = t && small(p) && t.short ? t.short : t && t.texts;
        if (t) {
          const ye = yv(t.entry), yt = yv(t.target), ys = yv(t.stop);
          const bx = x0, bw = room * 0.55;
          figs.push(rect(bx, Math.min(ye, yt), bw, Math.abs(yt - ye), e.upColor, '33'));
          figs.push(rect(bx, Math.min(ye, ys), bw, Math.abs(ys - ye), e.downColor, '33'));
          figs.push(line([{ x: bx, y: ye }, { x: bx + bw, y: ye }], e.entryColor, { size: 1.5 }));
          // Nhãn mục tiêu / cắt lỗ nằm ngoài hộp để không đè nhãn giá vào khi hộp thấp.
          figs.push(label(bx + 2, yt + (yt < ye ? -9 : 9), T.target, e.upColor, { size: 10 }));
          figs.push(label(bx + 2, ys + (ys > ye ? 9 : -9), T.stop, e.downColor, { size: 10 }));
          figs.push(label(bx + 2, ye, T.entry, e.entryColor, { size: 10 }));
        }
        const leg = (s, col) => {
          if (!s) return;
          const a = { x: x0 + room * 0.58, y: yv(s.from) }, b = { x: x0 + room * 0.72, y: yv(s.level) }, z = { x: x0 + room - 2, y: yv(s.target) };
          figs.push(line([[a, b], [b, z]], col, { dash: true, size: 1.5 }));
          figs.push(arrowHead(b, z, col));
          if (t && small(p)) return; // màn hẹp: hộp lệnh đã ghi giá, mũi tên không cần chữ nữa
          // Mục tiêu ngoài khung nhìn: giữ nhãn trong mép trên / dưới của khung giá.
          const ly = Math.max(10, Math.min(p.bounding.height - 10, z.y + (z.y < b.y ? -11 : 11)));
          figs.push(label(Math.min(z.x, W - 2), ly, s.text, col, { align: 'right', size: 10 }));
        };
        leg(e.up, e.upColor);
        leg(e.down, e.downColor);
        return figs;
      },
    }),
    // Hồ sơ khối lượng nằm ngang, mọc từ nến đầu vùng tính sang phải (không đè kịch bản ở mép phải).
    // Điểm 1 = (nến đầu vùng tính, giá thấp nhất). extendData: { bins, lo, step, poc, color, pocColor }
    Object.assign({}, base, {
      name: 'vstAutoVp', totalStep: 2,
      createPointFigures: function (p) {
        const c = p.coordinates, e = ext(p.overlay), Y = p.yAxis;
        if (!Y || !c.length || !e.bins || !e.bins.length) return [];
        const W = p.bounding.width, max = Math.max.apply(null, e.bins) || 1;
        const x0 = Math.max(0, c[0].x);
        const width = Math.max(0, Math.min(140, W * 0.22, W - x0 - 4));
        return e.bins.map((v, k) => {
          const y1 = Y.convertToPixel(e.lo + k * e.step), y2 = Y.convertToPixel(e.lo + (k + 1) * e.step);
          const w = (v / max) * width;
          return rect(x0, Math.min(y1, y2) + 0.5, w, Math.max(1, Math.abs(y2 - y1) - 1), k === e.poc ? e.pocColor : e.color, k === e.poc ? '88' : '40');
        });
      },
    }),
  ];

  OVERLAYS.forEach((o) => KC.registerOverlay(o));
  api.names = OVERLAYS.map((o) => o.name);
  return api;
})();

if (typeof module !== 'undefined') module.exports = VST.chartAuto;
