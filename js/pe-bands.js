// Dải định giá kiểu Bloomberg "Price Bands" (P/E bands): hàm thuần, không DOM, không mạng — chạy được trong Node
// (kiểm thử tests/pe-bands.test.js). Giao diện ở js/pe-bands-card.js, dữ liệu ở VST.ValuationHistorySource (js/data.js).
//
// Cách tính (như ảnh Bloomberg "LTM P/E bands"):
//   - Số liệu mỗi cổ phiếu "fund" (EPS, giá trị sổ sách, dòng tiền kinh doanh, doanh thu mỗi cổ phiếu) theo 4 quý gần nhất,
//     đi từng bậc: mỗi kỳ báo cáo chỉ dùng từ sau ngày kết thúc kỳ + lag ngày (giả định ngày công bố), không dùng số tương lai.
//   - Bội số mỗi phiên = giá đóng cửa / fund của phiên đó (fund ≤ 0 hoặc bội số quá cao `max` thì bỏ phiên đó).
//   - Trong khung đang chọn (3 tháng … 10 năm, toàn bộ): trung bình (mean) và độ lệch chuẩn (σ, tổng thể) của bội số.
//   - 5 dải = fund(t) × (mean + kσ), k = 2, 1, 0, −1, −2 — đi bậc theo quý vì fund đổi theo quý.
//   - Chú thích: "Giá = fund hiện tại × mức bội số" cho từng dải; bảng: hiện tại, TB, σ, TB ± σ, fund, giá tại TB / TB ± σ.
// Không có "12M Fwd" (cần dự phóng của nhà phân tích, không có nguồn miễn phí).
//
// Dạng dữ liệu:
//   bars: [{ time (Unix giây, 0 giờ giờ VN), close }] cũ → mới.
//   fund series: [{ t (Unix giây, có hiệu lực từ t), v }] cũ → mới, cùng đơn vị giá (nghìn đồng với cổ phiếu, điểm với chỉ số).
window.VST = window.VST || {};

(function () {
  const DAY = 86400;
  const VN = 7 * 3600;
  const MIN_POINTS = 20;

  const METRICS = [
    { id: 'pe', label: 'P/E', fund: 'EPS', name: 'Lợi nhuận mỗi cổ phiếu (4 quý)', max: 100 },
    { id: 'pb', label: 'P/B', fund: 'BVPS', name: 'Giá trị sổ sách mỗi cổ phiếu', max: 20 },
    { id: 'pcf', label: 'P/CF', fund: 'CFPS', name: 'Dòng tiền kinh doanh mỗi cổ phiếu (4 quý)', max: 200 },
    { id: 'ps', label: 'P/S', fund: 'SPS', name: 'Doanh thu mỗi cổ phiếu (4 quý)', max: 50 },
  ];
  const SPANS = [
    { id: '3M', label: '3T', title: '3 tháng', months: 3 },
    { id: '6M', label: '6T', title: '6 tháng', months: 6 },
    { id: '1Y', label: '1N', title: '1 năm', months: 12 },
    { id: '3Y', label: '3N', title: '3 năm', months: 36 },
    { id: '5Y', label: '5N', title: '5 năm', months: 60 },
    { id: '10Y', label: '10N', title: '10 năm', months: 120 },
    { id: 'ALL', label: 'Toàn bộ', title: 'Toàn bộ lịch sử', months: 0 },
  ];
  // Thứ tự vẽ / chú thích như Bloomberg: +2σ, +1σ, TB, −1σ, −2σ.
  const LEVELS = [
    { k: 2, id: 'p2', label: 'TB + 2σ' },
    { k: 1, id: 'p1', label: 'TB + 1σ' },
    { k: 0, id: 'm', label: 'Trung bình' },
    { k: -1, id: 'n1', label: 'TB − 1σ' },
    { k: -2, id: 'n2', label: 'TB − 2σ' },
  ];

  function metric(id) { return METRICS.find((m) => m.id === id) || null; }
  function span(id) { return SPANS.find((s) => s.id === id) || null; }

  // Unix giây → 'YYYY-MM-DD' theo giờ VN.
  function dateKey(t) { return new Date((t + VN) * 1000).toISOString().slice(0, 10); }
  // 'YYYY-MM-DD' → Unix giây lúc 0 giờ giờ VN (cùng cách lưu với nến ngày).
  function dayTime(date) {
    const p = String(date).slice(0, 10).split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]) / 1000 - VN;
  }
  // Lùi `months` tháng lịch từ phiên t (ngày cuối tháng đích nếu tháng đó ngắn hơn).
  function monthsBack(t, months) {
    const d = new Date((t + VN) * 1000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() - months, day = d.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Date.UTC(y, m, Math.min(day, last)) / 1000 - VN;
  }
  // Ngày kết thúc quý (0 giờ giờ VN) + lag ngày.
  function quarterEnd(y, q, lag) { return Date.UTC(y, q * 3, 0) / 1000 - VN + (lag || 0) * DAY; }

  // Kỳ 'YYYYQn' | 'YYYY' (năm = quý 4) hoặc { year, quarter } → { y, q } | null.
  function periodOf(p) {
    if (p && typeof p === 'object') {
      const y = +p.year, q = p.quarter == null || p.quarter === '' ? 4 : +p.quarter;
      return y > 1990 && q >= 1 && q <= 4 ? { y: y, q: q, annual: p.quarter == null || p.quarter === '' } : null;
    }
    const a = /^(\d{4})(?:Q([1-4]))?$/.exec(String(p || '').trim());
    return a ? { y: +a[1], q: a[2] ? +a[2] : 4, annual: !a[2] } : null;
  }

  // Bảng theo kỳ → chuỗi fund. rows: [{ period | year+quarter, [field]: số }]. opts: { lag (ngày, mặc định 45), scale (nhân, vd 1/1000 đổi đồng → nghìn đồng) }.
  // Cùng kỳ có cả số quý và số năm thì lấy số quý.
  function fromQuarterly(rows, field, opts) {
    opts = opts || {};
    const lag = opts.lag == null ? 45 : opts.lag, scale = opts.scale == null ? 1 : opts.scale;
    const by = {};
    (rows || []).forEach(function (r) {
      if (!r) return;
      const p = periodOf(r.period != null ? r.period : r);
      const v = Number(r[field]);
      if (!p || r[field] == null || r[field] === '' || !isFinite(v)) return;
      const key = p.y * 10 + p.q;
      if (by[key] && !by[key].annual && p.annual) return;
      by[key] = { t: quarterEnd(p.y, p.q, lag), v: v * scale, annual: p.annual };
    });
    return Object.keys(by).map(Number).sort((a, b) => a - b).map((k) => ({ t: by[k].t, v: by[k].v }));
  }

  // Bảng số liệu mỗi cổ phiếu FiinPro đã gói (VST.snowflake.perShareHistory): [[kỳ, eps, bvps, cfps, sps], …] (nghìn đồng).
  const FIIN_COL = { pe: 1, pb: 2, pcf: 3, ps: 4 };
  function fromFiin(vh, id, opts) {
    const col = FIIN_COL[id];
    if (!col || !Array.isArray(vh)) return [];
    return fromQuarterly(vh.filter(Array.isArray).map((r) => ({ period: r[0], v: r[col] })), 'v', opts);
  }

  // Chuỗi bội số theo ngày của nguồn (P/E, P/B mỗi phiên) → chuỗi fund = giá đóng cửa / bội số, giữ nguyên khi đổi < hold
  // (mặc định 0,5%: sai số làm tròn bội số / giá), nên fund đi bậc như số liệu theo quý. rows: [{ date: 'YYYY-MM-DD', v }].
  // Bội số ≤ 0 (lỗ) bỏ qua. Phiên của bội số = phiên gần nhất ≤ ngày đó (lệch tối đa 7 ngày).
  function fromRatios(bars, rows, opts) {
    opts = opts || {};
    const hold = opts.hold == null ? 0.005 : opts.hold;
    const list = (rows || []).filter((r) => r && r.date && Number(r.v) > 0).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const out = [];
    let j = 0;
    list.forEach(function (r) {
      const t = dayTime(r.date);
      while (j + 1 < bars.length && bars[j + 1].time <= t + DAY / 2) j++;
      const b = bars[j];
      if (!b || b.time > t + DAY / 2 || t - b.time > 7 * DAY || !(b.close > 0)) return;
      const v = b.close / Number(r.v);
      const prev = out.length ? out[out.length - 1] : null;
      if (prev && Math.abs(v - prev.v) <= Math.abs(prev.v) * hold) return;
      if (prev && prev.t === t) { prev.v = v; return; }
      out.push({ t: t, v: v });
    });
    return out;
  }

  function stats(xs) {
    const n = xs.length;
    if (!n) return null;
    let s = 0;
    for (let i = 0; i < n; i++) s += xs[i];
    const mean = s / n;
    let q = 0;
    for (let i = 0; i < n; i++) q += (xs[i] - mean) * (xs[i] - mean);
    return { mean: mean, sd: Math.sqrt(q / n), n: n };
  }

  // Tính dải cho một chỉ tiêu. opts: { span ('3M'…'ALL', mặc định '10Y'), max (bội số tối đa, mặc định theo chỉ tiêu), metric }.
  // → null (thiếu dữ liệu) hoặc { points: [{ t, date, close, fund, mult }], from, to, enough, mean, sd, n, current, fund, price,
  //   levels: [{ k, id, label, mult, px }] } — px = fund hiện tại × mức bội số.
  function compute(bars, fund, opts) {
    opts = opts || {};
    bars = bars || [];
    fund = fund || [];
    if (!bars.length || !fund.length) return null;
    const m = metric(opts.metric);
    const max = opts.max != null ? opts.max : m ? m.max : 100;
    const sp = span(opts.span || '10Y') || span('10Y');
    const last = bars[bars.length - 1].time;
    const from = sp.months ? monthsBack(last, sp.months) : fund[0].t;
    const pts = [];
    const vals = [];
    let j = -1;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      while (j + 1 < fund.length && fund[j + 1].t <= b.time) j++;
      if (b.time < from) continue;
      const f = j >= 0 ? fund[j].v : null;
      let mult = f > 0 && b.close > 0 ? b.close / f : null;
      if (mult != null && mult > max) mult = null;
      if (mult != null) vals.push(mult);
      pts.push({ t: b.time, date: dateKey(b.time), close: b.close, fund: f, mult: mult });
    }
    if (!pts.length) return null;
    const lastPt = pts[pts.length - 1];
    const st = stats(vals);
    const out = { points: pts, from: pts[0].t, to: lastPt.t, span: sp.id, n: vals.length, enough: !!st && st.n >= MIN_POINTS,
      mean: null, sd: null, current: lastPt.mult, fund: lastPt.fund, price: lastPt.close, levels: [] };
    if (!out.enough) return out;
    out.mean = st.mean;
    out.sd = st.sd;
    out.levels = LEVELS.map((L) => {
      const mult = st.mean + L.k * st.sd;
      // Độ lệch chuẩn lớn hơn trung bình → bội số âm, không có nghĩa: để trống.
      return { k: L.k, id: L.id, label: L.label, mult: mult > 0 ? mult : null, px: lastPt.fund > 0 && mult > 0 ? lastPt.fund * mult : null };
    });
    return out;
  }

  // Bảng như Bloomberg: mỗi chỉ tiêu có chuỗi fund một dòng. funds: { pe: [...], pb: [...], … }.
  // → [{ id, label, fundLabel, missing } | { …, current, mean, sd, plus, minus, fund, pxMean, pxPlus, pxMinus, n }].
  function table(bars, funds, spanId) {
    return METRICS.map(function (m) {
      const base = { id: m.id, label: m.label, fundLabel: m.fund, name: m.name };
      const f = funds && funds[m.id];
      const r = f && f.length ? compute(bars, f, { span: spanId, metric: m.id }) : null;
      if (!r || !r.enough) return Object.assign(base, { missing: true, short: !!r });
      return Object.assign(base, {
        current: r.current, mean: r.mean, sd: r.sd, plus: r.mean + r.sd, minus: r.mean > r.sd ? r.mean - r.sd : null, fund: r.fund, n: r.n,
        pxMean: r.fund > 0 ? r.fund * r.mean : null,
        pxPlus: r.fund > 0 ? r.fund * (r.mean + r.sd) : null,
        pxMinus: r.fund > 0 && r.mean > r.sd ? r.fund * (r.mean - r.sd) : null,
      });
    });
  }

  // Vị trí bội số hiện tại so với dải: 'p2' (trên +2σ) … 'n2' (dưới −2σ) | null.
  function zone(r) {
    if (!r || !r.enough || r.current == null || !(r.sd > 0)) return null;
    const z = (r.current - r.mean) / r.sd;
    return z >= 2 ? 'p2' : z >= 1 ? 'p1' : z > -1 ? 'm' : z > -2 ? 'n1' : 'n2';
  }

  // Giá trị của dải k tại một điểm (fund × mức bội số); null khi điểm chưa có fund, đang lỗ hoặc mức bội số ≤ 0.
  function bandAt(r, p, k) {
    if (!p || !(p.fund > 0) || !r || !r.enough) return null;
    const m = r.mean + k * r.sd;
    return m > 0 ? p.fund * m : null;
  }

  // Bớt điểm để vẽ (giữ điểm đầu, cuối và mọi phiên fund đổi bậc để các dải vẫn đi bậc đúng chỗ).
  function downsample(points, max) {
    const n = points.length;
    if (n <= max) return points.slice();
    const step = Math.ceil(n / max);
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const changed = i > 0 && p.fund !== points[i - 1].fund;
      if (i % step === 0 || i === n - 1 || changed) out.push(p);
    }
    return out;
  }

  VST.peBands = {
    METRICS: METRICS, SPANS: SPANS, LEVELS: LEVELS, MIN_POINTS: MIN_POINTS,
    metric: metric, span: span, dateKey: dateKey, dayTime: dayTime, monthsBack: monthsBack, quarterEnd: quarterEnd, periodOf: periodOf,
    fromQuarterly: fromQuarterly, fromFiin: fromFiin, fromRatios: fromRatios, stats: stats, compute: compute, table: table,
    zone: zone, bandAt: bandAt, downsample: downsample,
  };
})();
