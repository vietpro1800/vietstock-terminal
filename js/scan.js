// Bộ lọc cổ phiếu (scanner) — hàm thuần, không đụng DOM, không gọi mạng; chạy được cả trong Node.
// 1) metrics(bars): tính một lần các chỉ số của mỗi mã từ nến ngày.
// 2) run(rows, filters): lọc theo các tiêu chí đang bật, tức thì, không cần tải lại dữ liệu.
window.VST = window.VST || {};

VST.scan = (function () {
  const ind = VST.indicators;
  const PERF_PERIODS = [5, 20, 60, 120];
  const BREAKOUT_PERIODS = [20, 50];
  const YEAR_BARS = 250; // ~52 tuần giao dịch

  function last(arr) { return arr.length ? arr[arr.length - 1] : null; }
  function pct(a, b) { return b > 0 ? (a / b - 1) * 100 : null; }

  // bars: nến ngày [{time, open, high, low, close, volume}] tăng dần theo thời gian, giá theo nghìn đồng.
  // Trả về null nếu quá ít dữ liệu. Giá trị nào chưa đủ dữ liệu để tính thì là null.
  // opts.volFrac (0–1, tùy chọn): phiên gần nhất đang diễn ra và đã khớp phần này KL cả phiên → volRatio so KL ước tính
  // cả phiên (KL / volFrac) với TB 20 phiên, volEst = true. KL hiển thị (vol) vẫn là KL thật đến giờ.
  function metrics(bars, opts) {
    if (!bars || bars.length < 30) return null;
    const n = bars.length;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => b.volume);
    const price = closes[n - 1];
    const vf = opts && opts.volFrac;
    const volFrac = vf > 0 && vf < 1 ? vf : 1;

    const chg = {};
    PERF_PERIODS.forEach(function (p) { chg[p] = n > p ? pct(price, closes[n - 1 - p]) : null; });

    const ma = {};
    [20, 50, 200].forEach(function (p) { ma[p] = last(ind.sma(closes, p)); });

    const m = ind.macd(closes);
    let macdCrossAgo = null;
    for (let i = n - 1; i > 0 && n - 1 - i <= 60; i--) {
      const a = m.hist[i], b = m.hist[i - 1];
      if (a == null || b == null) break;
      if (a > 0 && b <= 0) { macdCrossAgo = n - 1 - i; break; }
    }

    // KL bình quân 20 phiên TRƯỚC phiên gần nhất, để so phiên gần nhất có đột biến hay không.
    let avgVol20 = null;
    if (n > 20) {
      let s = 0;
      for (let i = n - 21; i < n - 1; i++) s += vols[i];
      avgVol20 = s / 20;
    }
    // Giá trị giao dịch bình quân 20 phiên, tỷ đồng (giá nghìn đồng × KL / 1e6).
    let value20 = 0;
    const k20 = Math.min(20, n);
    for (let i = n - k20; i < n; i++) value20 += closes[i] * vols[i];
    value20 = value20 / k20 / 1e6;

    let high52 = -Infinity, low52 = Infinity;
    for (let i = Math.max(0, n - YEAR_BARS); i < n; i++) {
      high52 = Math.max(high52, bars[i].high);
      low52 = Math.min(low52, bars[i].low);
    }

    // Đỉnh cao nhất của N phiên liền trước phiên gần nhất (không tính phiên gần nhất).
    const prevHigh = {};
    BREAKOUT_PERIODS.forEach(function (p) {
      if (n <= p) { prevHigh[p] = null; return; }
      let h = -Infinity;
      for (let i = n - 1 - p; i < n - 1; i++) h = Math.max(h, bars[i].high);
      prevHigh[p] = h;
    });

    return {
      time: bars[n - 1].time,
      price: price,
      chg1: pct(price, closes[n - 2]),
      chg: chg,
      ma: ma,
      rsi: last(ind.rsi(closes, 14)),
      macd: last(m.macd),
      signal: last(m.signal),
      hist: last(m.hist),
      macdCrossAgo: macdCrossAgo,
      vol: vols[n - 1],
      avgVol20: avgVol20,
      volRatio: avgVol20 > 0 ? vols[n - 1] / volFrac / avgVol20 : null,
      volEst: volFrac < 1,
      value20: value20,
      high52: high52,
      low52: low52,
      fromHigh52: pct(price, high52),   // ≤ 0: % thấp hơn đỉnh 52 tuần
      prevHigh: prevHigh,
    };
  }

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const between = (v, lo, hi) => isNum(v) && (!isNum(lo) || v >= lo) && (!isNum(hi) || v <= hi);

  // Định nghĩa tiêu chí. params: các ô nhập trên giao diện; test(m, p) → true nếu mã đạt.
  const BUY = ['retest', 'brk', 'cheap']; // điểm mua (VST.edge.isBuy); m.edgeNext: điểm mua xếp sau vì lãi quý xấu hoặc đắt (VST.earnings.rank từ 2)
  const CRITERIA = [
    {
      id: 'liquidity', label: 'Thanh khoản',
      hint: 'Giá trị giao dịch bình quân 20 phiên',
      params: [{ key: 'min', label: 'Tối thiểu (tỷ đồng)', type: 'number', def: 10, step: 1 }],
      test: (m, p) => between(m.value20, p.min, null),
    },
    {
      id: 'price', label: 'Vùng giá',
      hint: 'Giá đóng cửa gần nhất (nghìn đồng)',
      params: [
        { key: 'min', label: 'Từ', type: 'number', def: 10, step: 1 },
        { key: 'max', label: 'Đến', type: 'number', def: 200, step: 1 },
      ],
      test: (m, p) => between(m.price, p.min, p.max),
    },
    {
      id: 'aboveMa', label: 'Giá trên đường MA',
      hint: 'Giá đóng cửa nằm trên đường trung bình',
      params: [{ key: 'ma', label: 'Đường MA', type: 'select', def: '50', options: [['20', 'MA20'], ['50', 'MA50'], ['200', 'MA200']] }],
      test: (m, p) => isNum(m.ma[p.ma]) && m.price > m.ma[p.ma],
    },
    {
      id: 'maTrend', label: 'Xu hướng MA',
      hint: 'Các đường MA xếp theo thứ tự tăng',
      params: [{ key: 'mode', label: 'Điều kiện', type: 'select', def: '20>50>200',
        options: [['20>50', 'MA20 > MA50'], ['50>200', 'MA50 > MA200'], ['20>50>200', 'MA20 > MA50 > MA200']] }],
      test: function (m, p) {
        const list = String(p.mode).split('>');
        for (let i = 0; i < list.length - 1; i++) {
          const a = m.ma[list[i]], b = m.ma[list[i + 1]];
          if (!isNum(a) || !isNum(b) || !(a > b)) return false;
        }
        return true;
      },
    },
    {
      id: 'rsi', label: 'RSI (14)',
      hint: 'Dưới 30: quá bán · trên 70: quá mua',
      params: [
        { key: 'min', label: 'Từ', type: 'number', def: 50, step: 1 },
        { key: 'max', label: 'Đến', type: 'number', def: 70, step: 1 },
      ],
      test: (m, p) => between(m.rsi, p.min, p.max),
    },
    {
      id: 'macd', label: 'MACD',
      hint: 'MACD (12, 26, 9) so với đường tín hiệu',
      params: [
        { key: 'mode', label: 'Điều kiện', type: 'select', def: 'cross',
          options: [['cross', 'Cắt lên đường tín hiệu'], ['above', 'Nằm trên đường tín hiệu'], ['positive', 'MACD > 0 và trên tín hiệu']] },
        { key: 'within', label: 'Cắt lên trong (phiên)', type: 'number', def: 5, step: 1, showIf: { mode: 'cross' } },
      ],
      test: function (m, p) {
        if (!isNum(m.macd) || !isNum(m.signal)) return false;
        if (p.mode === 'above') return m.macd > m.signal;
        if (p.mode === 'positive') return m.macd > 0 && m.macd > m.signal;
        return m.macdCrossAgo != null && m.macdCrossAgo <= (isNum(p.within) ? p.within : 5) && m.macd > m.signal;
      },
    },
    {
      id: 'volSpike', label: 'Khối lượng đột biến',
      hint: 'KL phiên gần nhất so với bình quân 20 phiên trước (trong phiên: KL ước tính cả phiên)',
      params: [{ key: 'ratio', label: 'Gấp ít nhất (lần)', type: 'number', def: 1.5, step: 0.1 }],
      test: (m, p) => between(m.volRatio, p.ratio, null),
    },
    {
      id: 'perf', label: 'Hiệu suất giá',
      hint: '% thay đổi giá trong N phiên (nhập số âm để tìm mã giảm)',
      params: [
        { key: 'period', label: 'Số phiên', type: 'select', def: '20', options: PERF_PERIODS.map((p) => [String(p), p + ' phiên']) },
        { key: 'min', label: 'Tối thiểu (%)', type: 'number', def: 5, step: 1 },
      ],
      test: (m, p) => between(m.chg[p.period], p.min, null),
    },
    {
      id: 'nearHigh', label: 'Gần đỉnh 52 tuần',
      hint: 'Giá thấp hơn đỉnh cao nhất 52 tuần không quá X%',
      params: [{ key: 'within', label: 'Cách đỉnh tối đa (%)', type: 'number', def: 10, step: 1 }],
      test: (m, p) => isNum(m.fromHigh52) && -m.fromHigh52 <= (isNum(p.within) ? p.within : 0),
    },
    {
      id: 'breakout', label: 'Vượt đỉnh (breakout)',
      hint: 'Giá đóng cửa vượt đỉnh cao nhất của N phiên trước',
      params: [{ key: 'period', label: 'Đỉnh của', type: 'select', def: '20', options: BREAKOUT_PERIODS.map((p) => [String(p), p + ' phiên']) }],
      test: (m, p) => isNum(m.prevHigh[p.period]) && m.price > m.prevHigh[p.period],
    },
    // Chỉ chứng khoán VN (only: 'vn'): trang gắn m.edge (điểm 0–100), m.edgeKind, m.edgeLate (thuộc nhóm để sau) từ VST.edge sau khi tải đủ mã; mã dưới 5 tỷ mỗi phiên không có điểm.
    {
      id: 'edge', label: 'Điểm mạnh mà êm', only: 'vn',
      hint: 'So với mọi mã từ 5 tỷ đồng mỗi phiên: sát đỉnh, êm, chưa nóng, có đà. 80 là hơn 80% số mã',
      params: [{ key: 'min', label: 'Tối thiểu', type: 'number', def: 80, step: 5 }],
      test: (m, p) => between(m.edge, p.min, null),
    },
    {
      id: 'buyPoint', label: 'Điểm mua', only: 'vn',
      hint: 'Cùng luật với tab Hôm nay',
      params: [{ key: 'kind', label: 'Trạng thái', type: 'select', def: 'retest', options: [['first', 'Điểm mua nên xem trước'], ['buy', 'Đang có điểm mua (cả ba loại)'], ['cheap', 'Đang thử: mạnh, rẻ, lãi quý tăng tốc'], ['retest', 'Kiểm lại sau vượt đỉnh'], ['brk', 'Vượt đỉnh ở mã điểm cao'], ['base', 'Vượt đỉnh nhưng điểm tụt dưới 80'], ['near', 'Sát đỉnh, chờ vượt'], ['safe', 'Không thuộc nhóm nên tránh']] }],
      test: (m, p) => (p.kind === 'first' ? BUY.indexOf(m.edgeKind) >= 0 && m.edgeKind !== 'cheap' && !m.edgeLate && !m.edgeNext : p.kind === 'buy' ? BUY.indexOf(m.edgeKind) >= 0 : p.kind === 'safe' ? isNum(m.edge) && m.edgeKind !== 'chase' && m.edgeKind !== 'avoid' : m.edgeKind === p.kind),
    },
    // m.earn (loại), m.earnG (tăng so cùng kỳ) từ VST.earnings; mã không có số liệu thì không đạt.
    {
      id: 'earn', label: 'Lợi nhuận quý', only: 'vn',
      hint: 'Quý mới nhất đã công bố, so cùng kỳ năm trước',
      params: [{ key: 'kind', label: 'Trạng thái', type: 'select', def: 'acc', options: [['acc', 'Tăng, và nhanh hơn quý trước'], ['up', 'Tăng, hoặc từ lỗ thành lãi'], ['up25', 'Tăng từ 25%'], ['ok', 'Không lỗ, không giảm trên 20%'], ['drop', 'Giảm trên 20%'], ['loss', 'Đang lỗ']] }],
      test: (m, p) => (p.kind === 'up' ? m.earn === 'acc' || m.earn === 'up' || m.earn === 'turn' : p.kind === 'up25' ? m.earnG >= 0.25 && m.earn !== 'loss' : p.kind === 'ok' ? !!m.earn && m.earn !== 'drop' && m.earn !== 'loss' : m.earn === p.kind),
    },
    // m.pePos (0 rẻ nhất, 1 đắt nhất, null khi lỗ) từ VST.peRank; mã không có số liệu thì không đạt.
    {
      id: 'pe', label: 'P/E so với thị trường', only: 'vn',
      hint: 'So với mọi mã đang có lãi, P/E 4 quý gần nhất',
      params: [{ key: 'kind', label: 'Mức', type: 'select', def: 'half', options: [['half', 'Rẻ hơn mức giữa'], ['low', 'Một phần năm rẻ nhất'], ['high', 'Một phần năm đắt nhất']] }],
      test: (m, p) => isNum(m.pePos) && (p.kind === 'low' ? m.pePos < 0.2 : p.kind === 'high' ? m.pePos >= 0.8 : m.pePos < 0.5),
    },
  ];

  const BY_ID = {};
  CRITERIA.forEach(function (c) { BY_ID[c.id] = c; });

  // Bộ lọc mẫu: { tiêu chí: tham số } (tham số thiếu thì lấy mặc định).
  const PRESETS = [
    { id: 'buyFirst', label: 'Điểm mua nên xem trước', only: 'vn', filters: { buyPoint: { kind: 'first' } } },
    { id: 'buyEarn', label: 'Điểm mua, lãi quý tăng nhanh dần', only: 'vn', filters: { buyPoint: { kind: 'first' }, earn: { kind: 'acc' } } },
    { id: 'edgeEarn', label: 'Mạnh mà êm, lãi quý tăng nhanh dần', only: 'vn', filters: { edge: { min: 80 }, earn: { kind: 'acc' } } },
    { id: 'edgeBest', label: 'Mạnh mà êm, lãi tăng nhanh dần, P/E rẻ', only: 'vn', filters: { edge: { min: 80 }, earn: { kind: 'acc' }, pe: { kind: 'half' } } },
    { id: 'edgePe', label: 'Mạnh mà êm, P/E rẻ nhất', only: 'vn', filters: { edge: { min: 80 }, pe: { kind: 'low' } } },
    { id: 'edge', label: 'Mạnh mà êm', only: 'vn', filters: { edge: { min: 80 } } },
    { id: 'retest', label: 'Kiểm lại sau vượt đỉnh', only: 'vn', filters: { buyPoint: { kind: 'retest' } } },
    { id: 'brk', label: 'Vượt đỉnh ở mã điểm cao', only: 'vn', filters: { buyPoint: { kind: 'brk' } } },
    { id: 'trend', label: 'Xu hướng tăng mạnh', filters: {
      liquidity: { min: 10 }, aboveMa: { ma: '50' }, maTrend: { mode: '20>50>200' }, rsi: { min: 50, max: 75 }, nearHigh: { within: 15 } } },
    { id: 'breakout', label: 'Bứt phá có khối lượng', filters: {
      liquidity: { min: 5 }, breakout: { period: '20' }, volSpike: { ratio: 1.5 }, aboveMa: { ma: '20' } } },
    { id: 'rebound', label: 'Quá bán chờ hồi', filters: {
      liquidity: { min: 5 }, rsi: { min: 0, max: 40 }, macd: { mode: 'cross', within: 5 } } },
    { id: 'money', label: 'Dòng tiền vào', filters: {
      liquidity: { min: 20 }, volSpike: { ratio: 2 }, perf: { period: '5', min: 3 } } },
  ];

  // Kết quả đo trên giá thật Việt Nam (tests/strategy-audit.html?mode=scan, chạy 25/12/2026), tham số mặc định, mã từ 5 tỷ mỗi phiên:
  // [% hơn mức chung sau 10 phiên 2014–2021, từ 2022, số năm hơn / 13]. Khóa 'p:' là bộ lọc mẫu.
  const FACTS = { 'p:edge': [0.48, 0.76, 10], 'p:retest': [0.88, 1.05, 13], 'p:brk': [1.01, 0.63, 12], 'p:trend': [0.37, 0.29, 12], 'p:breakout': [0.69, -0.25, 6], 'p:rebound': [-0.73, 1.33, 7], 'p:money': [0.83, -0.30, 5],
    aboveMa: [0.48, 0.14, 12], breakout: [0.72, -0.17, 9], buyPoint: [0.88, 1.05, 13], earn: [0.26, 0.16, 11], edge: [0.48, 0.76, 10], maTrend: [0.45, 0.05, 8], macd: [0.16, 0.24, 11], nearHigh: [0.82, 0.68, 12], perf: [0.57, 0.03, 12], rsi: [0.33, 0.09, 11], volSpike: [0.05, -0.22, 3] };
  // → { text, cls } | null. good: hơn mức chung ít nhất 0,25% ở cả hai giai đoạn và ít nhất 10/13 năm; bad: từ 2022 kém mức chung hoặc hơn không quá 7 năm.
  function fact(key) {
    if (key === 'p:buyFirst') return { cls: 'up', text: 'Danh mục thử 10 mã, bán khi điểm dưới 70 hoặc lỗ 7%, đã trừ phí: +9,8% mỗi năm từ 2022 (tùy mã mua được, 3,5 đến 14,7%), có lúc sụt 20%. Điểm mua nên để sau: −4,1%.' }; // VST.edge.CHEAP.two, PRIO
    if (key === 'p:buyEarn') return { cls: 'up', text: 'Danh mục thử 10 mã, bán theo điểm, đã trừ phí: +22,3% mỗi năm từ 2014, +9,5% từ 2022 (tùy mã mua được, 5,3 đến 12,3%). Các điểm mua còn lại: +3,9% từ 2022.' }; // VST.earnings.FACT
    if (key === 'p:edgeEarn') return { cls: 'up', text: 'So các mã khác cũng từ 80 điểm, sau 20 phiên: +0,4% (2014–2021), +0,4% (từ 2022), hơn ở 10/13 năm.' };
    if (key === 'p:edgeBest') return { cls: 'up', text: 'Danh mục thử 10 mã, bán theo điểm, đã trừ phí: +10,5% mỗi năm từ 2022 (tùy mã mua được, 7,3 đến 15,3%). Mọi mã từ 80 điểm: +3,3%.' }; // VST.earnings.BEST
    if (key === 'p:edgePe') return { cls: 'up', text: 'So các mã khác cũng từ 80 điểm, sau 60 phiên: +4,4% (2018–2021), +2,1% (từ 2022), hơn ở 7/10 năm. Giữ 20 phiên thì chỉ hơn +0,5% từ 2022.' }; // VST.peRank.FACT.top60
    if (key === 'pe') return { cls: 'ref', text: 'Đo từ 2018, giữ 60 phiên: một phần năm rẻ nhất hơn mức chung +3,1% (2018–2021), +1,6% (từ 2022), hơn ở 6/10 năm. Một phần năm đắt nhất: −3,9%, −1,8%, chỉ hơn ở 1/10 năm.' }; // VST.peRank.FACT.all60
    const x = FACTS[key]; if (!x) return null;
    const f = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace('.', ',') + '%'; };
    const good = x[0] >= 0.25 && x[1] >= 0.25 && x[2] >= 10, bad = x[1] < 0 || x[2] <= 7;
    return { cls: good ? 'up' : bad ? 'down' : 'ref', text: 'So mức chung sau 10 phiên: ' + f(x[0]) + ' (2014–2021), ' + f(x[1]) + ' (từ 2022), hơn ở ' + x[2] + '/13 năm.' };
  }

  function defaults(id) {
    const out = {};
    BY_ID[id].params.forEach(function (p) { out[p.key] = p.def; });
    return out;
  }

  // Ép tham số về đúng kiểu: number → số (ô trống = null, tức bỏ qua cận đó), select → giá trị hợp lệ.
  function normalize(id, params) {
    const c = BY_ID[id];
    const out = {};
    c.params.forEach(function (p) {
      let v = params && Object.prototype.hasOwnProperty.call(params, p.key) ? params[p.key] : p.def;
      if (p.type === 'number') {
        v = v === '' || v == null ? null : Number(v);
        if (!isFinite(v)) v = null;
      } else if (!p.options.some((o) => o[0] === String(v))) {
        v = p.def;
      } else {
        v = String(v);
      }
      out[p.key] = v;
    });
    return out;
  }

  // rows: [{ symbol, m }]; filters: { [id]: params } chỉ gồm tiêu chí đang bật.
  // maxMiss: số tiêu chí được phép trượt (0 = phải đạt tất cả).
  // Trả về các dòng đạt, kèm passed (số tiêu chí đạt) và failed (mảng id trượt).
  function run(rows, filters, maxMiss) {
    const ids = Object.keys(filters || {}).filter((id) => BY_ID[id]);
    const norm = {};
    ids.forEach(function (id) { norm[id] = normalize(id, filters[id]); });
    const out = [];
    rows.forEach(function (r) {
      if (!r.m) return;
      const failed = ids.filter((id) => !BY_ID[id].test(r.m, norm[id]));
      if (failed.length <= (maxMiss || 0)) out.push(Object.assign({}, r, { passed: ids.length - failed.length, failed: failed }));
    });
    return out;
  }

  // Bảng → chuỗi CSV (phân cách dấu phẩy, số dùng dấu chấm thập phân, chữ có dấu phẩy / ngoặc kép / xuống dòng
  // được bọc ngoặc kép). Có BOM UTF-8 để Excel đọc đúng tiếng Việt.
  function toCsv(header, rows) {
    const cell = function (v) {
      if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '';
      if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
      const t = String(v);
      return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    return '\ufeff' + [header].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // ---------- Bộ lọc của tôi (người dùng lưu, như "Saved screens" của TradingView) ----------
  // [{ name, filters: { id tiêu chí → tham số } }], cùng dạng PRESETS.filters; tối đa SAVED_MAX, tên không trùng (không phân biệt hoa thường).
  const SAVED_KEY = 'vst.scan.saved.v1';
  const SAVED_MAX = 20;
  function cleanFilters(f) {
    const out = {};
    Object.keys(f || {}).forEach(function (id) { if (BY_ID[id]) out[id] = normalize(id, f[id]); });
    return out;
  }
  function cleanSaved(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      if (!x || typeof x.name !== 'string' || out.length >= SAVED_MAX) return;
      const name = x.name.trim().replace(/\s+/g, ' ').slice(0, 40);
      const filters = cleanFilters(x.filters);
      const code = typeof x.code === 'string' && x.code.trim() ? x.code.slice(0, 4000) : ''; // công thức lọc (js/scan-formula.js)
      if (!name || !(Object.keys(filters).length || code)) return;
      if (out.some((o) => o.name.toLowerCase() === name.toLowerCase())) return;
      out.push(code ? { name: name, filters: filters, code: code } : { name: name, filters: filters });
    });
    return out;
  }
  // on: { id → true }, params: { id → tham số } (trạng thái trang) → { list, error }. Cùng tên thì ghi đè, mới lên đầu.
  function saveFilter(list, name, on, params, code) {
    list = cleanSaved(list);
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) return { list: list, error: 'Nhập tên bộ lọc.' };
    const f = {};
    Object.keys(on || {}).forEach(function (id) { if (on[id] && BY_ID[id]) f[id] = normalize(id, (params || {})[id]); });
    if (!Object.keys(f).length && !code) return { list: list, error: 'Chưa bật tiêu chí nào để lưu.' };
    const rest = list.filter((x) => x.name.toLowerCase() !== name.toLowerCase());
    if (rest.length === list.length && list.length >= SAVED_MAX) return { list: list, error: 'Tối đa ' + SAVED_MAX + ' bộ lọc, hãy xóa bớt.' };
    return { list: [code ? { name: name, filters: f, code: code } : { name: name, filters: f }].concat(rest), error: null };
  }
  function removeFilter(list, name) { return cleanSaved(list).filter((x) => x.name !== name); }

  // Mã mới lọt vào kết quả của cùng một bộ lọc (sig) so với phiên trước. store = { sig: { day, syms, prev, at } }, day = số ngày giờ VN
  // của nến cuối. Phiên mới: kết quả cũ thành prev; cùng phiên: giữ prev, cập nhật syms. Giữ SEEN_MAX bộ lọc dùng gần nhất.
  // → { store, prev (mảng mã phiên trước | null), prevDay, runs ({ mã: số phiên liền có trong kết quả }) }. Trang chỉ gọi khi kết quả ≤ SEEN_ROWS mã. Hàm thuần.
  const SEEN_MAX = 30, SEEN_ROWS = 300;
  function seen(store, sig, day, syms, now) {
    const st = store && typeof store === 'object' ? Object.assign({}, store) : {};
    const old = st[sig] && Array.isArray(st[sig].syms) ? st[sig] : null;
    let prev = null, prevDay = null;
    if (old && old.day < day) { prev = old.syms; prevDay = old.day; }
    else if (old && old.day === day && Array.isArray(old.prev)) { prev = old.prev; prevDay = old.prevDay || null; }
    // runs: mỗi mã lọt kết quả bao nhiêu lần chạy liền nhau (mỗi phiên tính một lần) tính tới phiên này; base = runs của phiên trước.
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const base = old && old.day < day ? obj(old.runs) : old && old.day === day ? obj(old.base) : {}, runs = {};
    syms.forEach((x) => { runs[x] = (base[x] || 0) + 1; });
    st[sig] = { day: day, syms: syms.slice(), prev: prev ? prev.slice() : null, prevDay: prevDay, at: now || 0, base: base, runs: runs };
    const keys = Object.keys(st).sort((a, b) => (st[b].at || 0) - (st[a].at || 0));
    keys.slice(SEEN_MAX).forEach((k) => { delete st[k]; });
    return { store: st, prev: prev, prevDay: prevDay, runs: runs };
  }

  return {
    saved: { KEY: SAVED_KEY, MAX: SAVED_MAX, clean: cleanSaved, save: saveFilter, remove: removeFilter },
    CRITERIA: CRITERIA, PRESETS: PRESETS, FACTS: FACTS, fact: fact, PERF_PERIODS: PERF_PERIODS, toCsv: toCsv,
    metrics: metrics, run: run, defaults: defaults, normalize: normalize,
    criterion: (id) => BY_ID[id] || null, seen: seen, SEEN_ROWS: SEEN_ROWS,
  };
})();
