// AI Art (trước là "Tự vẽ") trên Đồ thị kỹ thuật: tìm đỉnh / đáy rồi suy ra đường xu hướng, kênh giá, Fibonacci thoái lui / mở rộng,
// hỗ trợ / kháng cự, điểm xoay Pivot, mô hình giá, mô hình Harmonic, vùng cung cầu, Order block / FVG, khoảng trống giá, kênh hồi quy,
// phân kỳ RSI / MACD, sóng Elliott (gợi ý), vùng khối lượng lớn, mô hình nến và kịch bản giao dịch.
// Toàn bộ là thuật toán quy tắc cố định viết bằng code (không gọi mô hình ngôn ngữ), chạy trên máy người xem.
// Phần tính (VST.chartAuto.analyze và các hàm con) là hàm thuần để kiểm thử bằng Node: tests/chart-auto.test.js.
// Phần vẽ (overlay vstAuto*) chỉ đăng ký khi thư viện KLineChart đã nạp; chart.js tạo các hình theo kết quả phân tích.
// Nến đầu vào: [{ timestamp, open, high, low, close, volume }] tăng dần theo thời gian. Mọi chỉ số `i` là vị trí nến trong mảng đó.
window.VST = window.VST || {};

VST.chartAuto = (function () {
  const KC = typeof window !== 'undefined' ? window.klinecharts : null;
  const I = () => VST.indicators;

  // Các mục trong nút "AI Art" (thứ tự hiển thị).
  const ITEMS = [
    { key: 'trend', label: 'Đường xu hướng và kênh giá', hint: 'Nối các đáy (hỗ trợ) và các đỉnh (kháng cự) gần nhất mà giá chưa đóng cửa xuyên qua' },
    { key: 'fib', label: 'Fibonacci tự động', hint: 'Fibonacci thoái lui theo sóng lớn gần nhất' },
    { key: 'fibExt', label: 'Fibonacci mở rộng', hint: 'Mục tiêu giá 1 / 1,272 / 1,618 / 2 theo sóng A–B và nhịp điều chỉnh C gần nhất' },
    { key: 'reg', label: 'Kênh hồi quy', hint: 'Đường hồi quy giá đóng cửa từ đầu xu hướng hiện tại, hai biên ± 2 độ lệch chuẩn' },
    { key: 'sr', label: 'Vùng hỗ trợ, kháng cự', hint: 'Mức giá đã chạm từ 2 lần trở lên' },
    { key: 'pivot', label: 'Điểm xoay Pivot', hint: 'Pivot cổ điển (P, R1–R3, S1–S3) và Camarilla (H3, H4, L3, L4) theo kỳ trước: ngày (khung phút), tháng (khung ngày), năm (khung tuần, tháng)' },
    { key: 'patterns', label: 'Mô hình giá', hint: 'Hai đỉnh / đáy, ba đỉnh / đáy, vai đầu vai, tam giác, nêm, cờ, cờ đuôi nheo, cốc tay cầm, kèm giá mục tiêu' },
    { key: 'harmonic', label: 'Mô hình Harmonic', hint: 'Gartley, Bat, Butterfly, Crab theo tỷ lệ Fibonacci của 5 điểm X–A–B–C–D, kèm vùng đảo chiều tiềm năng. Hay báo sai, chỉ để tham khảo' },
    { key: 'sd', label: 'Vùng cung cầu', hint: 'Vùng nền giá ngay trước một nhịp tăng / giảm mạnh, giá chưa quay lại xuyên qua' },
    { key: 'smc', label: 'Order block và FVG', hint: 'Order block: nến ngược chiều cuối cùng trước nhịp bứt phá vượt đỉnh / thủng đáy. FVG: khoảng trống giá trị 3 nến chưa lấp' },
    { key: 'gaps', label: 'Khoảng trống giá chưa lấp', hint: 'Gap tăng / giảm mà giá chưa quay về lấp hết' },
    { key: 'div', label: 'Phân kỳ RSI, MACD', hint: 'Đỉnh / đáy của giá và chỉ báo đi ngược nhau. Bật chỉ báo RSI, MACD để thấy cả đường trên khung chỉ báo' },
    { key: 'elliott', label: 'Sóng Elliott (gợi ý)', hint: 'Đánh số sóng 1–5 và a–b–c theo quy tắc cơ bản. Hay sai, chỉ để tham khảo' },
    { key: 'vp', label: 'Vùng khối lượng lớn', hint: 'Mức giá khớp nhiều khối lượng nhất (POC) và vùng giá trị 70%' },
    { key: 'candles', label: 'Mô hình nến', hint: 'Nhấn chìm, búa, sao băng, sao mai, sao hôm' },
    { key: 'plan', label: 'Kịch bản và điểm vào lệnh', hint: 'Vượt kháng cự / thủng hỗ trợ thì đi đâu, kèm điểm mua, mục tiêu, cắt lỗ và tỷ lệ lời / lỗ' },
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

  // ---------- 1. Đường xu hướng và kênh giá ----------

  function trendlines(d, atr, from) {
    const last = d.n - 1;
    const piv = pivots(d, from, 4);
    const best = (type) => {
      const pts = piv.filter((p) => p.type === type);
      const cand = pts.slice(-8);
      let top = null;
      for (let x = 0; x < cand.length; x++) {
        for (let y = x + 1; y < cand.length; y++) {
          const a = cand[x], b = cand[y];
          if (b.i - a.i < 5) continue;
          const m = (b.price - a.price) / (b.i - a.i);
          const tol = 0.35 * atr[b.i];
          let ok = true;
          for (let j = a.i; j <= last && ok; j++) {
            const v = a.price + m * (j - a.i);
            if (type === 'L' ? d.c[j] < v - tol : d.c[j] > v + tol) ok = false;
          }
          if (!ok) continue;
          // Đường dốc quá (hơn 1,5 ATR mỗi nến) không có ý nghĩa xu hướng.
          if (Math.abs(m) > 1.5 * atr[b.i]) continue;
          let touches = 0;
          pts.forEach((p) => { if (p.i >= a.i && Math.abs(p.price - (a.price + m * (p.i - a.i))) <= tol) touches++; });
          const score = touches * 1000 + b.i + (b.i - a.i) * 0.5;
          if (!top || score > top.score) top = { kind: type === 'L' ? 'support' : 'resistance', p1: { i: a.i, price: a.price }, p2: { i: b.i, price: b.price }, touches: touches, score: score };
        }
      }
      return top;
    };
    const lines = [best('L'), best('H')].filter(Boolean);
    // Kênh giá: đường song song qua điểm xa nhất phía bên kia, của đường có nhiều điểm chạm hơn.
    let channel = null;
    const main = lines.slice().sort((a, b) => b.touches - a.touches || b.p2.i - a.p2.i)[0];
    if (main) {
      let off = 0, at = main.p1.i;
      for (let j = main.p1.i; j <= last; j++) {
        const v = lineAt(main, j);
        const dist = main.kind === 'support' ? d.h[j] - v : v - d.l[j];
        if (dist > off) { off = dist; at = j; }
      }
      if (off > 0 && off < 12 * atr[last]) {
        const k = main.kind === 'support' ? 1 : -1;
        channel = { base: main.kind, p1: { i: main.p1.i, price: main.p1.price + k * off }, p2: { i: main.p2.i, price: main.p2.price + k * off }, anchor: at };
      }
    }
    lines.forEach((ln) => { delete ln.score; });
    return { lines: lines, channel: channel };
  }

  // ---------- 2. Fibonacci theo sóng lớn gần nhất ----------

  function autoFib(d, atr, look) {
    const last = d.n - 1;
    const from = Math.max(0, d.n - look);
    const hi = argMax(d.h, from, last), lo = argMin(d.l, from, last);
    if (hi < 0 || lo < 0 || hi === lo) return null;
    if (d.h[hi] - d.l[lo] < 3 * atr[last]) return null;
    // Sóng tăng: điểm đầu = đáy, điểm cuối = đỉnh (mức 0 ở đỉnh, 1 ở đáy) và ngược lại.
    const up = lo < hi;
    return {
      dir: up ? 'up' : 'down',
      start: up ? { i: lo, price: d.l[lo] } : { i: hi, price: d.h[hi] },
      end: up ? { i: hi, price: d.h[hi] } : { i: lo, price: d.l[lo] },
    };
  }

  // ---------- 3. Vùng hỗ trợ / kháng cự ----------

  function srZones(d, atr, from, max) {
    const last = d.n - 1;
    const a = atr[last];
    const piv = pivots(d, from, 3).slice().sort((x, y) => x.price - y.price);
    const tol = 0.6 * a;
    const groups = [];
    piv.forEach((p) => {
      const g = groups[groups.length - 1];
      if (g && p.price - g.hi <= tol) {
        g.hi = Math.max(g.hi, p.price); g.lo = Math.min(g.lo, p.price); g.n++;
        g.first = Math.min(g.first, p.i); g.last = Math.max(g.last, p.i);
      } else groups.push({ lo: p.price, hi: p.price, n: 1, first: p.i, last: p.i });
    });
    const close = d.c[last];
    const zones = groups.filter((g) => g.n >= 2).map((g) => {
      const pad = Math.max(0, 0.3 * a - (g.hi - g.lo)) / 2;
      const lo = g.lo - pad, hi = g.hi + pad;
      return { lo: lo, hi: hi, touches: g.n, first: g.first, last: g.last, kind: (lo + hi) / 2 >= close ? 'resistance' : 'support' };
    });
    const above = zones.filter((z) => z.kind === 'resistance').sort((x, y) => x.lo - y.lo).slice(0, max);
    const below = zones.filter((z) => z.kind === 'support').sort((x, y) => y.hi - x.hi).slice(0, max);
    return below.reverse().concat(above);
  }

  // ---------- 4. Mô hình giá ----------

  const NAMES = {
    doubleTop: 'Hai đỉnh', doubleBottom: 'Hai đáy', tripleTop: 'Ba đỉnh', tripleBottom: 'Ba đáy',
    headShoulders: 'Vai đầu vai', invHeadShoulders: 'Vai đầu vai ngược',
    ascTriangle: 'Tam giác tăng', descTriangle: 'Tam giác giảm', symTriangle: 'Tam giác cân',
    risingWedge: 'Nêm tăng', fallingWedge: 'Nêm giảm',
    bullFlag: 'Cờ tăng', bearFlag: 'Cờ giảm', bullPennant: 'Cờ đuôi nheo tăng', bearPennant: 'Cờ đuôi nheo giảm',
    cupHandle: 'Cốc tay cầm',
  };

  // Giá đóng cửa sau nến `after` có vượt lên trên (dir > 0) / thủng xuống dưới (dir < 0) mức level(j)?
  function brokeAt(d, after, level, dir) {
    for (let j = after + 1; j < d.n; j++) {
      const v = typeof level === 'function' ? level(j) : level;
      if (dir > 0 ? d.c[j] > v : d.c[j] < v) return j;
    }
    return -1;
  }

  function reversalPatterns(d, atr, Z, recentFrom) {
    const out = [];
    const near = (a, b, i) => Math.abs(a - b) <= 0.6 * atr[i] + 0.008 * Math.max(a, b);
    for (let k = Z.length - 1; k >= 2; k--) {
      const p3 = Z[k];
      if (p3.i < recentFrom) break;
      const top = p3.type === 'H';
      const dir = top ? -1 : 1;
      const ext = (p) => (top ? p.price : -p.price); // càng lớn càng "cực trị" theo chiều mô hình
      // Vai đầu vai / ba đỉnh: 5 điểm.
      if (k >= 4) {
        const s1 = Z[k - 4], n1 = Z[k - 3], hd = Z[k - 2], n2 = Z[k - 1], s2 = p3;
        const a = atr[s2.i];
        const neck = { p1: { i: n1.i, price: n1.price }, p2: { i: n2.i, price: n2.price } };
        const neckAt = (j) => lineAt(neck, j);
        const shouldersAboveNeck = top ? Math.min(s1.price, s2.price) > Math.max(n1.price, n2.price) : Math.max(s1.price, s2.price) < Math.min(n1.price, n2.price);
        // Ba đỉnh / đáy: ba điểm gần bằng nhau.
        if (near(s1.price, hd.price, hd.i) && near(hd.price, s2.price, s2.i) && near(s1.price, s2.price, s2.i) && shouldersAboveNeck && s2.i - s1.i >= 12) {
          const level = top ? Math.min(n1.price, n2.price) : Math.max(n1.price, n2.price);
          const peak = top ? Math.max(s1.price, hd.price, s2.price) : Math.min(s1.price, hd.price, s2.price);
          const height = Math.abs(peak - level);
          if (height >= 2 * a && brokeAt(d, s2.i, peak + (top ? 1 : -1) * 0.5 * a, -dir) < 0) {
            const br = brokeAt(d, s2.i, level, dir);
            out.push({
              type: top ? 'tripleTop' : 'tripleBottom', dir: top ? 'down' : 'up',
              points: [{ i: s1.i, price: s1.price, label: top ? 'Đỉnh 1' : 'Đáy 1' }, { i: n1.i, price: n1.price }, { i: hd.i, price: hd.price, label: top ? 'Đỉnh 2' : 'Đáy 2' },
                { i: n2.i, price: n2.price }, { i: s2.i, price: s2.price, label: top ? 'Đỉnh 3' : 'Đáy 3' }],
              neckline: { p1: { i: n1.i, price: level }, p2: { i: s2.i, price: level } },
              breakout: level, target: level + dir * height, status: br >= 0 ? 'confirmed' : 'forming', end: s2.i,
            });
            k -= 4; // bỏ qua các điểm đã thuộc mô hình này
            continue;
          }
        }
        // Vai đầu vai: đầu cao (thấp) hơn hai vai ít nhất 1 ATR, hai vai gần bằng nhau.
        if (ext(hd) - Math.max(ext(s1), ext(s2)) >= 1 * a && Math.abs(s1.price - s2.price) <= 0.35 * Math.abs(hd.price - neckAt(hd.i)) && shouldersAboveNeck &&
            Math.abs(n2.price - n1.price) <= 0.5 * Math.abs(hd.price - neckAt(hd.i))) {
          const height = Math.abs(hd.price - neckAt(hd.i));
          if (height >= 2 * a && brokeAt(d, s2.i, hd.price, -dir) < 0) {
            const br = brokeAt(d, s2.i, neckAt, dir);
            const at = br >= 0 ? br : d.n - 1;
            out.push({
              type: top ? 'headShoulders' : 'invHeadShoulders', dir: top ? 'down' : 'up',
              points: [{ i: s1.i, price: s1.price, label: 'Vai trái' }, { i: n1.i, price: n1.price }, { i: hd.i, price: hd.price, label: 'Đầu' },
                { i: n2.i, price: n2.price }, { i: s2.i, price: s2.price, label: 'Vai phải' }],
              neckline: { p1: { i: n1.i, price: n1.price }, p2: { i: at, price: neckAt(at) } },
              breakout: neckAt(at), target: neckAt(at) + dir * height, status: br >= 0 ? 'confirmed' : 'forming', end: s2.i,
            });
            k -= 4;
            continue;
          }
        }
      }
      // Hai đỉnh / hai đáy: 3 điểm.
      const p1 = Z[k - 2], mid = Z[k - 1];
      const a = atr[p3.i];
      if (near(p1.price, p3.price, p3.i) && p3.i - p1.i >= 8) {
        const peak = top ? Math.max(p1.price, p3.price) : Math.min(p1.price, p3.price);
        const height = Math.abs(peak - mid.price);
        if (height >= 2.5 * a && brokeAt(d, p3.i, peak + (top ? 1 : -1) * 0.5 * a, -dir) < 0) {
          const br = brokeAt(d, p3.i, mid.price, dir);
          out.push({
            type: top ? 'doubleTop' : 'doubleBottom', dir: top ? 'down' : 'up',
            points: [{ i: p1.i, price: p1.price, label: top ? 'Đỉnh 1' : 'Đáy 1' }, { i: mid.i, price: mid.price }, { i: p3.i, price: p3.price, label: top ? 'Đỉnh 2' : 'Đáy 2' }],
            neckline: { p1: { i: mid.i, price: mid.price }, p2: { i: p3.i, price: mid.price } },
            breakout: mid.price, target: mid.price + dir * height, status: br >= 0 ? 'confirmed' : 'forming', end: p3.i,
          });
          k -= 2;
        }
      }
    }
    return out;
  }

  // Tam giác và nêm: hai đường nối 2 đỉnh và 2 đáy gần nhất (đã xác nhận) hội tụ.
  function convergingPatterns(d, atr, Z) {
    const conf = Z.filter((p) => !p.tentative);
    if (conf.length < 4) return [];
    const last = d.n - 1;
    const tail = conf.slice(-5);
    const H = tail.filter((p) => p.type === 'H').slice(-2), L = tail.filter((p) => p.type === 'L').slice(-2);
    if (H.length < 2 || L.length < 2) return [];
    const up = { p1: { i: H[0].i, price: H[0].price }, p2: { i: H[1].i, price: H[1].price } };
    const lo = { p1: { i: L[0].i, price: L[0].price }, p2: { i: L[1].i, price: L[1].price } };
    const start = Math.min(H[0].i, L[0].i);
    const span = last - start;
    if (span < 12 || last - Math.max(H[1].i, L[1].i) > 40) return [];
    const a = atr[last];
    const du = lineAt(up, last) - lineAt(up, start), dl = lineAt(lo, last) - lineAt(lo, start);
    const w0 = lineAt(up, start) - lineAt(lo, start), w1 = lineAt(up, last) - lineAt(lo, last);
    if (!(w0 > 0) || !(w1 > 0) || w1 > 0.8 * w0) return [];
    const flat = (x) => Math.abs(x) <= 1 * a;
    const rise = (x) => x > 1 * a, fall = (x) => x < -1 * a;
    let type = null, dir = null, target = null;
    const upper = lineAt(up, last), lower = lineAt(lo, last);
    if (flat(du) && rise(dl)) { type = 'ascTriangle'; dir = 'up'; target = upper + w0; }
    else if (fall(du) && flat(dl)) { type = 'descTriangle'; dir = 'down'; target = lower - w0; }
    else if (fall(du) && rise(dl)) {
      type = 'symTriangle';
      const before = Math.max(0, start - 20);
      dir = d.c[start] >= d.c[before] ? 'up' : 'down';
      target = dir === 'up' ? upper + w0 : lower - w0;
    } else if (rise(du) && rise(dl) && dl > du) { type = 'risingWedge'; dir = 'down'; target = lineAt(lo, start); }
    else if (fall(du) && fall(dl) && du < dl) { type = 'fallingWedge'; dir = 'up'; target = lineAt(up, start); }
    if (!type) return [];
    // Giá đóng cửa phải còn trong mô hình, hoặc mới phá ra trong 5 nến gần nhất.
    let status = 'forming';
    for (let j = Math.max(H[1].i, L[1].i) + 1; j <= last; j++) {
      const u = lineAt(up, j), w = lineAt(lo, j);
      if (d.c[j] > u + 0.2 * a || d.c[j] < w - 0.2 * a) {
        if (last - j > 5) return [];
        status = 'confirmed';
        dir = d.c[j] > u ? 'up' : 'down';
        if (type === 'symTriangle') target = dir === 'up' ? upper + w0 : lower - w0;
        break;
      }
    }
    return [{
      type: type, dir: dir, upper: { p1: up.p1, p2: { i: last, price: upper } }, lower: { p1: lo.p1, p2: { i: last, price: lower } },
      points: [], breakout: dir === 'up' ? upper : lower, target: target, status: status, end: last,
    }];
  }

  // Cờ và cờ đuôi nheo: một "cán cờ" tăng / giảm mạnh rồi giá đi ngang thu hẹp, hồi không quá 50%.
  function flagPatterns(d, atr) {
    const last = d.n - 1;
    const out = [];
    if (d.n < 30) return out;
    [1, -1].forEach((k) => {
      const series = k > 0 ? d.h : d.l;
      const e = k > 0 ? argMax(d.h, last - 25, last - 4) : argMin(d.l, last - 25, last - 4);
      if (e < 15) return;
      if (k > 0 ? maxIn(d.h, e + 1, last) > d.h[e] + 0.3 * atr[e] && d.c[last] <= d.h[e] : minIn(d.l, e + 1, last) < d.l[e] - 0.3 * atr[e] && d.c[last] >= d.l[e]) return;
      const s = k > 0 ? argMin(d.l, e - 15, e - 3) : argMax(d.h, e - 15, e - 3);
      const move = k > 0 ? d.h[e] - d.l[s] : d.h[s] - d.l[e];
      const base = k > 0 ? d.l[s] : d.h[s];
      if (move < 4 * atr[e] || move / base < 0.06) return;
      const len = last - e;
      if (len < 4 || len > Math.max(20, 2.5 * (e - s))) return;
      // Hồi tối đa 50% cán cờ.
      if (k > 0 ? minIn(d.l, e + 1, last) < d.h[e] - 0.5 * move : maxIn(d.h, e + 1, last) > d.l[e] + 0.5 * move) return;
      const xs = [], hs = [], ls = [];
      for (let j = e; j <= last; j++) { xs.push(j); hs.push(d.h[j]); ls.push(d.l[j]); }
      const fu = fit(xs, hs), fl = fit(xs, ls);
      if (!fu || !fl) return;
      const a = atr[last];
      const span = last - e;
      const du = fu.m * span, dl = fl.m * span;
      const w0 = (fu.m * e + fu.b) - (fl.m * e + fl.b), w1 = (fu.m * last + fu.b) - (fl.m * last + fl.b);
      let type = null;
      if (w1 < 0.65 * w0 && w1 > 0 && du <= 0.3 * a && dl >= -0.3 * a) type = k > 0 ? 'bullPennant' : 'bearPennant';
      else if (Math.abs(w1 - w0) <= 0.35 * Math.max(w0, a) && (k > 0 ? du <= 0.3 * a && dl <= 0.3 * a : du >= -0.3 * a && dl >= -0.3 * a)) type = k > 0 ? 'bullFlag' : 'bearFlag';
      if (!type) return;
      const upper = { p1: { i: e, price: fu.m * e + fu.b }, p2: { i: last, price: fu.m * last + fu.b } };
      const lower = { p1: { i: e, price: fl.m * e + fl.b }, p2: { i: last, price: fl.m * last + fl.b } };
      const level = k > 0 ? upper.p2.price : lower.p2.price;
      const status = k > 0 ? (d.c[last] > level ? 'confirmed' : 'forming') : (d.c[last] < level ? 'confirmed' : 'forming');
      out.push({
        type: type, dir: k > 0 ? 'up' : 'down', upper: upper, lower: lower,
        points: [{ i: s, price: base, label: '' }, { i: e, price: series[e], label: 'Cán cờ' }],
        breakout: level, target: level + k * move, status: status, end: last,
      });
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
      if (depth / top < 0.08 || depth / top > 0.5 || frac < 0.25 || frac > 0.75) continue;
      // Đáy tròn (chữ U, không phải chữ V): ít nhất 15% số nến nằm trong 1/4 dưới của cốc.
      let lowBars = 0;
      for (let j = A; j <= C; j++) if (d.l[j] <= d.l[B] + depth * 0.25) lowBars++;
      if (lowBars < Math.max(3, 0.15 * (C - A))) continue;
      // Một đáy duy nhất: giữa các nến chạm nửa dưới cốc không có nhịp hồi cao (loại mô hình hai đáy chữ W).
      let f = -1, g = -1;
      for (let j = A; j <= C; j++) if (d.l[j] <= d.l[B] + depth * 0.5) { if (f < 0) f = j; g = j; }
      if (f >= 0 && maxIn(d.h, f, g) > d.l[B] + 0.55 * depth) continue;
      // Tay cầm.
      const hlen = last - C;
      if (hlen > Math.max(5, (C - A) / 2)) return null;
      if (minIn(d.l, C + 1, last) < rim - depth / 3) return null;
      const broke = d.c[last] > rim;
      if (!broke && maxIn(d.h, C + 1, last) > rim + 0.3 * atr[C]) return null;
      return {
        type: 'cupHandle', dir: 'up',
        points: [{ i: A, price: d.h[A], label: 'Miệng trái' }, { i: B, price: d.l[B], label: 'Đáy cốc' }, { i: C, price: rim, label: 'Miệng phải' },
          { i: argMin(d.l, C + 1, last), price: minIn(d.l, C + 1, last), label: 'Tay cầm' }],
        cup: { a: A, b: B, c: C },
        neckline: { p1: { i: A, price: rim }, p2: { i: last, price: rim } },
        breakout: rim, target: rim + depth, status: broke ? 'confirmed' : 'forming', end: last,
      };
    }
    return null;
  }

  function patterns(d, atr, from) {
    const last = d.n - 1;
    const recentFrom = Math.max(0, d.n - 80);
    const Z = zigzag(d, from, (i) => Math.max(2 * atr[i], 0.02 * d.c[i]));
    let out = reversalPatterns(d, atr, Z, recentFrom).slice(0, 2);
    out = out.concat(convergingPatterns(d, atr, Z), flagPatterns(d, atr));
    const cup = cupHandle(d, atr);
    if (cup) out.push(cup);
    out.forEach((p) => { p.name = NAMES[p.type]; });
    // Gần nhất trước, tối đa 3 mô hình để biểu đồ không rối.
    const seen = {};
    return out.filter((p) => p.end >= recentFrom && last - p.end <= 80).sort((a, b) => b.end - a.end)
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
      let k = 0;
      if (Math.abs(body) >= 1.5 * a && Math.abs(body) >= 0.6 * range) k = Math.sign(body);
      else if (i + 1 <= last && Math.sign(body) === Math.sign(d.c[i + 1] - d.o[i + 1]) && Math.abs(d.c[i + 1] - d.o[i]) >= 2.5 * a) k = Math.sign(body);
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
      for (let q = i + 1; q <= last; q++) {
        if (k > 0 ? d.c[q] < lo : d.c[q] > hi) { alive = false; break; }
        const inside = k > 0 ? d.l[q] <= hi : d.h[q] >= lo;
        if (inside && away) { tests++; away = false; } else if (!inside) away = true;
      }
      if (!alive) continue;
      res.push({ kind: k > 0 ? 'demand' : 'supply', lo: lo, hi: hi, i0: b0, i: i, tests: tests });
    }
    // Bỏ vùng chồng nhau (giữ vùng mới hơn), lấy các vùng gần giá nhất.
    const close = d.c[last];
    const keep = [];
    res.sort((x, y) => y.i - x.i).forEach((z) => {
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

  // values: mảng giá trị chỉ báo theo nến. Trả phân kỳ thường gần nhất (tăng: giá đáy thấp hơn, chỉ báo đáy cao hơn; giảm: ngược lại).
  function divergence(d, values, from, minDiff, ind) {
    const last = d.n - 1;
    const piv = pivots(d, from, 3);
    const out = [];
    [['L', 'bull'], ['H', 'bear']].forEach((t) => {
      const pts = piv.filter((p) => p.type === t[0] && values[p.i] != null);
      for (let x = pts.length - 1; x >= 1; x--) {
        const b = pts[x];
        if (last - b.i > 30) break;
        let found = null;
        for (let y = x - 1; y >= 0; y--) {
          const a = pts[y];
          const gap = b.i - a.i;
          if (gap < 5) continue;
          if (gap > 60) break;
          const priceOk = t[1] === 'bull' ? b.price < a.price : b.price > a.price;
          const indOk = t[1] === 'bull' ? values[b.i] - values[a.i] >= minDiff : values[a.i] - values[b.i] >= minDiff;
          if (priceOk && indOk) { found = a; break; }
        }
        if (found) {
          out.push({ ind: ind, dir: t[1], a: { i: found.i, price: found.price, val: values[found.i] }, b: { i: b.i, price: b.price, val: values[b.i] } });
          break;
        }
      }
    });
    return out;
  }

  // ---------- 8. Sóng Elliott (gợi ý) ----------

  function elliott(d, atr, from) {
    const Z = zigzag(d, from, (i) => Math.max(2.5 * atr[i], 0.03 * d.c[i]));
    for (let s = Z.length - 6; s >= Math.max(0, Z.length - 14); s--) {
      const p = Z.slice(s, s + 6);
      const k = p[0].type === 'L' ? 1 : -1;
      const v = p.map((x) => k * x.price); // đổi về dạng sóng tăng để kiểm tra chung
      const w1 = v[1] - v[0], w3 = v[3] - v[2], w5 = v[5] - v[4];
      const ok = w1 > 0 && w3 > 0 && w5 > 0 &&
        v[2] > v[0] &&            // sóng 2 không hồi quá điểm đầu sóng 1
        v[3] > v[1] &&            // sóng 3 vượt đỉnh sóng 1
        !(w3 < w1 && w3 < w5) &&  // sóng 3 không ngắn nhất
        v[4] > v[1] &&            // sóng 4 không chồng lên vùng giá sóng 1
        v[5] > v[3];              // sóng 5 vượt đỉnh sóng 3
      if (!ok) continue;
      const waves = p.map((x, j) => ({ i: x.i, price: x.price, label: j === 0 ? '0' : String(j) }));
      // Sóng điều chỉnh a–b–c sau sóng 5 (nếu đã có).
      const rest = Z.slice(s + 6, s + 9);
      const r = rest.map((x) => k * x.price);
      const abc = [];
      if (rest.length >= 1 && r[0] < v[5]) abc.push({ i: rest[0].i, price: rest[0].price, label: 'a' });
      if (abc.length && rest.length >= 2 && r[1] < v[5] && r[1] > r[0]) abc.push({ i: rest[1].i, price: rest[1].price, label: 'b' });
      if (abc.length === 2 && rest.length >= 3 && r[2] < r[1]) abc.push({ i: rest[2].i, price: rest[2].price, label: 'c' });
      return { dir: k > 0 ? 'up' : 'down', waves: waves, abc: abc };
    }
    return null;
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
    return { from: from, poc: zone(poc), val: lo + a * step, vah: lo + (b + 1) * step, nodes: nodes.map(zone), bins: vol, lo: lo, step: step };
  }

  // ---------- 10. Mô hình nến ----------

  const CANDLE_NAMES = {
    bullEngulfing: 'Nhấn chìm tăng', bearEngulfing: 'Nhấn chìm giảm', hammer: 'Búa', shootingStar: 'Sao băng',
    morningStar: 'Sao mai', eveningStar: 'Sao hôm',
  };

  function candles(d, atr, look, max) {
    const last = d.n - 1;
    const out = [];
    const body = (i) => Math.abs(d.c[i] - d.o[i]);
    const down = (i) => i >= 6 && d.c[i - 1] < d.c[i - 6];
    const up = (i) => i >= 6 && d.c[i - 1] > d.c[i - 6];
    for (let i = Math.max(6, d.n - look); i <= last; i++) {
      const r = d.h[i] - d.l[i];
      if (!(r > 0)) continue;
      const b = body(i), bull = d.c[i] > d.o[i], bear = d.c[i] < d.o[i];
      const upper = d.h[i] - Math.max(d.o[i], d.c[i]), lower = Math.min(d.o[i], d.c[i]) - d.l[i];
      const p = i - 1;
      let type = null;
      if (bull && d.c[p] < d.o[p] && d.o[i] <= d.c[p] && d.c[i] >= d.o[p] && b > body(p) && b >= 0.5 * atr[i] && down(i)) type = 'bullEngulfing';
      else if (bear && d.c[p] > d.o[p] && d.o[i] >= d.c[p] && d.c[i] <= d.o[p] && b > body(p) && b >= 0.5 * atr[i] && up(i)) type = 'bearEngulfing';
      else if (i >= 8) {
        const q = i - 2;
        const b1 = body(q), b2 = body(p);
        if (d.c[q] < d.o[q] && b1 >= 0.6 * atr[q] && b2 <= 0.35 * b1 && bull && d.c[i] > (d.o[q] + d.c[q]) / 2 && Math.max(d.o[p], d.c[p]) <= d.c[q] + 0.1 * b1 && down(q)) type = 'morningStar';
        else if (d.c[q] > d.o[q] && b1 >= 0.6 * atr[q] && b2 <= 0.35 * b1 && bear && d.c[i] < (d.o[q] + d.c[q]) / 2 && Math.min(d.o[p], d.c[p]) >= d.c[q] - 0.1 * b1 && up(q)) type = 'eveningStar';
      }
      if (!type && b >= 0.05 * r && r >= 0.5 * atr[i]) {
        if (lower >= 2 * b && upper <= Math.max(0.3 * b, 0.1 * r) && down(i)) type = 'hammer';
        else if (upper >= 2 * b && lower <= Math.max(0.3 * b, 0.1 * r) && up(i)) type = 'shootingStar';
      }
      if (type) out.push({ i: i, type: type, name: CANDLE_NAMES[type], dir: ['bullEngulfing', 'hammer', 'morningStar'].indexOf(type) >= 0 ? 'up' : 'down' });
    }
    return out.slice(-max);
  }

  // ---------- 11. Kịch bản giao dịch ----------

  // Tỷ lệ lời / lỗ của lệnh mua: (mục tiêu − giá vào) / (giá vào − cắt lỗ).
  function rr(entry, target, stop) { return entry > stop ? (target - entry) / (entry - stop) : null; }

  function scenarios(d, atr, zones, look) {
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
    // Hai cách mua: mua khi vượt kháng cự, hoặc mua khi về gần hỗ trợ. Chọn cách có tỷ lệ lời / lỗ tốt hơn.
    // Cắt lỗ cách giá vào ít nhất 1 ATR để không bị nhiễu giá thường ngày quét mất (và tỷ lệ lời / lỗ không ảo).
    const brkEntry = R1.hi, pullEntry = Math.min(close, S1.hi + 0.2 * a);
    const brk = { kind: 'breakout', name: 'Mua khi vượt kháng cự', entry: brkEntry, target: upTarget, stop: Math.min(Math.max(S1.hi, brkEntry - 1.5 * a), brkEntry - a) };
    const pull = { kind: 'pullback', name: 'Mua khi về gần hỗ trợ', entry: pullEntry, target: R1.lo, stop: Math.min(S1.lo - 0.5 * a, pullEntry - a) };
    [brk, pull].forEach((t) => { t.rr = rr(t.entry, t.target, t.stop); t.targetPct = (t.target / t.entry - 1) * 100; t.stopPct = (t.stop / t.entry - 1) * 100; });
    const valid = [brk, pull].filter((t) => t.rr != null && t.target > t.entry);
    const trade = valid.sort((x, y) => y.rr - x.rr)[0] || null;
    return { close: close, up: up, down: down, trade: trade, alt: valid.filter((t) => t !== trade) };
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
    for (let i = Math.max(from, 1); i <= last - 1; i++) {
      const a = atr[i];
      if (d.l[i + 1] - d.h[i - 1] >= 0.25 * a) {
        let lo = d.h[i - 1], hi = d.l[i + 1];
        if (i + 2 <= last) hi = Math.min(hi, minIn(d.l, i + 2, last));
        if (hi - lo >= 0.1 * a) fvg.push({ kind: 'bull', i: i, lo: lo, hi: hi });
      } else if (d.l[i - 1] - d.h[i + 1] >= 0.25 * a) {
        let lo = d.h[i + 1], hi = d.l[i - 1];
        if (i + 2 <= last) lo = Math.max(lo, maxIn(d.h, i + 2, last));
        if (hi - lo >= 0.1 * a) fvg.push({ kind: 'bear', i: i, lo: lo, hi: hi });
      }
    }
    for (let k = Math.max(from, 10); k <= last - 2; k++) {
      const a = atr[k], end = Math.min(last, k + 3);
      if (d.c[k] < d.o[k]) {
        const top = maxIn(d.c, k + 1, end), swing = maxIn(d.h, k - 10, k - 1);
        if (top - d.h[k] >= 1.5 * a && top > swing && minIn(d.c, k + 1, last) >= d.l[k]) ob.push({ kind: 'bull', i: k, lo: d.l[k], hi: d.h[k] });
      } else if (d.c[k] > d.o[k]) {
        const bot = minIn(d.c, k + 1, end), swing = minIn(d.l, k - 10, k - 1);
        if (d.l[k] - bot >= 1.5 * a && bot < swing && maxIn(d.c, k + 1, last) <= d.h[k]) ob.push({ kind: 'bear', i: k, lo: d.l[k], hi: d.h[k] });
      }
    }
    // Vùng cùng loại chồng nhau: giữ vùng mới hơn.
    const pick = (list, kind) => {
      const out = [];
      list.filter((z) => z.kind === kind).sort((x, y) => y.i - x.i).forEach((z) => {
        if (!out.some((q) => z.lo <= q.hi && z.hi >= q.lo)) out.push(z);
      });
      return out.sort((x, y) => Math.abs((x.lo + x.hi) / 2 - close) - Math.abs((y.lo + y.hi) / 2 - close)).slice(0, max).sort((x, y) => x.i - y.i);
    };
    return { ob: pick(ob, 'bull').concat(pick(ob, 'bear')), fvg: pick(fvg, 'bull').concat(pick(fvg, 'bear')) };
  }

  // ---------- 16. Mô hình Harmonic ----------

  // Tỷ lệ (theo độ dài sóng): ab = AB/XA, bc = BC/AB, cd = CD/BC, xd = AD/XA (mức hồi của D so với sóng XA).
  const HARMONICS = [
    { type: 'gartley', name: 'Gartley', ab: [0.55, 0.68], bc: [0.382, 0.886], cd: [1.13, 1.618], xd: [0.74, 0.83] },
    { type: 'bat', name: 'Bat', ab: [0.35, 0.52], bc: [0.382, 0.886], cd: [1.618, 2.618], xd: [0.85, 0.92] },
    { type: 'butterfly', name: 'Butterfly', ab: [0.74, 0.83], bc: [0.382, 0.886], cd: [1.618, 2.24], xd: [1.24, 1.66] },
    { type: 'crab', name: 'Crab', ab: [0.35, 0.65], bc: [0.382, 0.886], cd: [2.24, 3.618], xd: [1.55, 1.68] },
  ];
  const within = (v, r) => v >= r[0] && v <= r[1];

  function harmonics(d, atr, from) {
    const last = d.n - 1;
    const Z = zigzag(d, from, (i) => Math.max(2 * atr[i], 0.02 * d.c[i]));
    const out = [];
    // D là một trong 2 điểm xoay gần nhất (điểm cuối có thể là điểm tạm → mô hình đang hình thành).
    for (let s = Z.length - 5; s >= Math.max(0, Z.length - 6) && out.length < 2; s--) {
      const P = Z.slice(s, s + 5);
      const X = P[0].price, A = P[1].price, B = P[2].price, C = P[3].price, D = P[4].price;
      const XA = Math.abs(A - X), AB = Math.abs(B - A), BC = Math.abs(C - B), CD = Math.abs(D - C);
      if (!XA || !AB || !BC || XA < 3 * atr[P[1].i]) continue;
      const r = { ab: AB / XA, bc: BC / AB, cd: CD / BC, xd: Math.abs(A - D) / XA };
      const h = HARMONICS.find((q) => within(r.ab, q.ab) && within(r.bc, q.bc) && within(r.cd, q.cd) && within(r.xd, q.xd));
      if (!h) continue;
      const bull = P[0].type === 'L'; // X là đáy → D là đáy → kỳ vọng tăng
      // D đã bị phá quá 1 ATR sau khi hình thành → mô hình hỏng.
      const a = atr[last];
      if (P[4].i < last && (bull ? minIn(d.l, P[4].i + 1, last) < D - a : maxIn(d.h, P[4].i + 1, last) > D + a)) continue;
      out.push({
        type: h.type, name: h.name, dir: bull ? 'up' : 'down', status: P[4].tentative ? 'forming' : 'done', ratios: r,
        points: P.map((p, k) => ({ i: p.i, price: p.price, label: 'XABCD'[k] })),
        prz: { lo: D - 0.5 * a, hi: D + 0.5 * a },
        targets: [D + 0.382 * (A - D), D + 0.618 * (A - D)],
      });
    }
    return out;
  }

  // ---------- Phân tích tổng ----------

  // opts: { only: [khóa cần tính], rsi: mảng RSI có sẵn, macd: mảng đường MACD có sẵn }
  function analyze(bars, opts) {
    opts = opts || {};
    const want = (k) => !opts.only || opts.only.indexOf(k) >= 0;
    const out = { n: bars ? bars.length : 0 };
    if (!bars || bars.length < 30) return out;
    const d = columns(bars);
    const atr = atrSeries(d);
    const from = Math.max(0, d.n - 300);
    const zones = want('sr') || want('plan') ? srZones(d, atr, from, 3) : [];
    if (want('trend')) out.trend = trendlines(d, atr, Math.max(0, d.n - 200));
    if (want('fib')) out.fib = autoFib(d, atr, 150);
    if (want('fibExt')) out.fibExt = fibExtension(d, atr, Math.max(0, d.n - 200));
    if (want('reg')) out.reg = regressionChannel(d, atr, from);
    if (want('sr')) out.sr = zones;
    if (want('pivot')) out.pivot = pivotLevels(d);
    if (want('harmonic')) out.harmonic = harmonics(d, atr, from);
    if (want('smc')) out.smc = smartMoney(d, atr, Math.max(1, d.n - 250), 2);
    if (want('patterns')) out.patterns = patterns(d, atr, from);
    if (want('sd')) out.sd = supplyDemand(d, atr, Math.max(4, d.n - 250), 2);
    if (want('gaps')) out.gaps = gaps(d, atr, from, 6);
    if (want('div')) {
      const ind = I();
      const rsi = opts.rsi || (ind ? ind.rsi(d.c, 14) : []);
      const macd = opts.macd || (ind ? ind.macd(d.c, 12, 26, 9).macd : []);
      const dfrom = Math.max(0, d.n - 150);
      out.div = divergence(d, rsi, dfrom, 1, 'rsi').concat(divergence(d, macd, dfrom, 0.05 * atr[d.n - 1], 'macd'));
    }
    if (want('elliott')) out.elliott = elliott(d, atr, from);
    if (want('vp')) out.vp = volumeNodes(d, 200, 40);
    if (want('candles')) out.candles = candles(d, atr, 60, 8);
    if (want('plan')) out.plan = scenarios(d, atr, zones, 150);
    out.atr = atr[d.n - 1];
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
        return x.lines.map((l) => (l.kind === 'support' ? 'hỗ trợ' : 'kháng cự') + ' ' + l.touches + ' điểm chạm').join(', ') + (x.channel ? ', có kênh giá' : '');
      }
      case 'fib': return x ? 'Sóng ' + (x.dir === 'up' ? 'tăng ' : 'giảm ') + fp(x.start.price) + ' → ' + fp(x.end.price) : 'Biên độ quá nhỏ';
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
      case 'harmonic': return x && x.length ? x.map((p) => p.name + (p.dir === 'up' ? ' tăng' : ' giảm') + (p.status === 'forming' ? ' (đang hình thành)' : '')).join(', ') : 'Không thấy mô hình';
      case 'smc': return x && (x.ob.length || x.fvg.length) ? x.ob.length + ' order block, ' + x.fvg.length + ' FVG còn hiệu lực' : 'Không có vùng còn hiệu lực';
      case 'patterns': return x && x.length ? x.map((p) => p.name + (p.status === 'forming' ? ' (đang hình thành)' : '')).join(', ') : 'Không thấy mô hình';
      case 'sd': return x && x.length ? x.filter((z) => z.kind === 'demand').length + ' vùng cầu, ' + x.filter((z) => z.kind === 'supply').length + ' vùng cung' : 'Không thấy vùng còn hiệu lực';
      case 'gaps': return x && x.length ? x.length + ' khoảng trống' : 'Không có';
      case 'div': return x && x.length ? x.map((v) => (v.ind === 'rsi' ? 'RSI ' : 'MACD ') + (v.dir === 'bull' ? 'tăng' : 'giảm')).join(', ') : 'Không thấy phân kỳ';
      case 'elliott': return x ? 'Sóng đẩy ' + (x.dir === 'up' ? 'tăng' : 'giảm') + (x.abc.length ? ', đang điều chỉnh ' + x.abc.map((w) => w.label).join('-') : '') : 'Không khớp quy tắc sóng';
      case 'vp': return x ? 'POC ' + fp((x.poc.lo + x.poc.hi) / 2) : 'Không có khối lượng';
      case 'candles': return x && x.length ? x.length + ' tín hiệu, gần nhất: ' + x[x.length - 1].name : 'Không có';
      case 'plan': {
        if (!x) return '';
        const t = x.trade;
        return 'Vượt ' + fp(x.up.level) + ' → ' + fp(x.up.target) + ', thủng ' + fp(x.down.level) + ' → ' + fp(x.down.target) +
          (t ? '. ' + t.name + ' ' + fp(t.entry) + ', mục tiêu ' + fp(t.target) + ', cắt lỗ ' + fp(t.stop) + ', lời/lỗ ' + (Math.round(t.rr * 10) / 10).toString().replace('.', ',') : '');
      }
    }
    return '';
  }

  const api = {
    ITEMS: ITEMS, KEYS: KEYS, NAMES: NAMES, CANDLE_NAMES: CANDLE_NAMES,
    analyze: analyze, summary: summary,
    // Xuất để kiểm thử.
    pivots: (bars, k) => pivots(columns(bars), 0, k),
    zigzag: (bars, mult) => { const d = columns(bars); const a = atrSeries(d); return zigzag(d, 0, (i) => mult * a[i]); },
    rr: rr,
  };
  if (!KC) return api;

  // ---------- Vẽ ----------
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
          figs.push(label(right ? Math.min(at.x, p.bounding.width) - 4 : at.x + 4, at.y + (e.textDy || -9), e.text, col, { align: right ? 'right' : 'left', bg: e.plain ? false : undefined, fg: e.plain ? col : undefined }));
        }
        return figs;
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
        if (e.text) figs.push(label(Math.max(x0 + 60, x1 - (e.toEdge ? e.edge || 0 : 0)) - 4, y0 + h / 2, e.text, col, { align: 'right' }));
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
        if (e.text) figs.push(label(x, y + k * 18, e.text, col, { align: 'center', size: 10 }));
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
        (e.labels || []).forEach((t, k) => {
          if (!t || !c[k]) return;
          const prev = c[k - 1], next = c[k + 1];
          // Điểm cao hơn hai bên (y nhỏ hơn) → nhãn phía trên.
          const above = (!prev || c[k].y <= prev.y) && (!next || c[k].y <= next.y) ? true : (!prev || c[k].y >= prev.y) && (!next || c[k].y >= next.y) ? false : (prev ? c[k].y < prev.y : c[k].y < next.y);
          figs.push(label(c[k].x, c[k].y + (above ? -12 : 12), t, col, { align: 'center', size: e.circle ? 12 : 10 }));
        });
        if (e.title) {
          const top = c.reduce((m, q) => (q.y < m.y ? q : m), c[0]);
          figs.push(label((c[0].x + c[c.length - 1].x) / 2, top.y - 30, e.title, col, { align: 'center' }));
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
        const x0 = c[0].x + 6;
        const room = Math.max(60, Math.min(220, W - x0 - 4));
        const yv = (v) => Y.convertToPixel(v);
        const figs = [];
        const t = e.trade;
        if (t) {
          const ye = yv(t.entry), yt = yv(t.target), ys = yv(t.stop);
          const bx = x0, bw = room * 0.55;
          figs.push(rect(bx, Math.min(ye, yt), bw, Math.abs(yt - ye), e.upColor, '33'));
          figs.push(rect(bx, Math.min(ye, ys), bw, Math.abs(ys - ye), e.downColor, '33'));
          figs.push(line([{ x: bx, y: ye }, { x: bx + bw, y: ye }], e.entryColor, { size: 1.5 }));
          // Nhãn mục tiêu / cắt lỗ nằm ngoài hộp để không đè nhãn giá vào khi hộp thấp.
          figs.push(label(bx + 2, yt + (yt < ye ? -9 : 9), t.texts.target, e.upColor, { size: 10 }));
          figs.push(label(bx + 2, ys + (ys > ye ? 9 : -9), t.texts.stop, e.downColor, { size: 10 }));
          figs.push(label(bx + 2, ye, t.texts.entry, e.entryColor, { size: 10 }));
        }
        const leg = (s, col) => {
          if (!s) return;
          const a = { x: x0 + room * 0.58, y: yv(s.from) }, b = { x: x0 + room * 0.72, y: yv(s.level) }, z = { x: x0 + room - 2, y: yv(s.target) };
          figs.push(line([[a, b], [b, z]], col, { dash: true, size: 1.5 }));
          figs.push(arrowHead(b, z, col));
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
