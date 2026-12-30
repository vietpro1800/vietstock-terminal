// Khối ngoại toàn thị trường nhiều năm: hàm thuần, không DOM, không mạng; chạy được trong Node và trên máy chủ MCP.
// Dùng ở thẻ "Khối ngoại" của Tổng quan (vẽ: js/foreign-card.js), công cụ MCP thi_truong mục khoi_ngoai, nút tải dữ liệu ở Quản trị (js/foreign-export.js).
// Số do máy chủ giữ (bảng foreign_flow, mục 23 supabase/schema.sql): quá khứ từ file FiinProX, mỗi phiên mới máy chủ tự thêm từ VNDirect.
//
// Phiên: { date 'YYYY-MM-DD', HOSE, HNX, UPCOM: [mua, bán] theo đồng, hoặc null khi nguồn không có số, own: % nước ngoài nắm của HSX gồm HNX hoặc null }.
// own do web tự cộng từ từng cổ phiếu (bảng foreign_own, supabase/functions/vst-own/own.js), từ 30/08/2018, không phải số của sở.
// EX: ba cách xem. HSX = HOSE + HNX (299 mã HNX đã sang HOSE từ 28/12/2026, quá khứ cộng gộp cho liền mạch); Tổng = HSX + UPCoM.
//   HOSE thiếu số → phiên đó thiếu ở Tổng và HSX; HNX, UPCoM thiếu thì tính là không có gì để cộng.
// decode(json)            → phiên từ hàm SQL foreign_history (triệu đồng), cũ → mới. Nhận cả { rows } lẫn chính mảng rows.
// merge(days, rows)       → thêm các phiên máy chủ chưa có, lấy từ ForeignSource.getMarket (rows có ex = số từng sàn).
// series(days, ex)        → [{ time, date, buyVal, sellVal, net }] cũ → mới, bỏ phiên thiếu số.
// ownOf(days)             → [{ date, own }] cũ → mới, chỉ phiên có số.
// buckets(rows, rangeId)  → cột của khung: 20 phiên = phiên; 1 năm = tuần; 5 năm = tháng; tất cả = quý. Mỗi cột = tổng các phiên trong đó.
// gaps(days, ex, phiên)   → các ngày giao dịch không đủ số, để thẻ ghi rõ thay vì coi là 0.
(function (root) {
  const VST = root.VST = root.VST || {};

  const EX = [
    { id: 'all', label: 'Tổng', name: 'toàn thị trường' },
    { id: 'hsx', label: 'HSX', name: 'HSX gồm cả HNX' },
    { id: 'upcom', label: 'UPCoM', name: 'UPCoM' },
  ];
  const RANGES = [
    { id: '20d', label: '20 phiên', bucket: 'day', sessions: 20 },
    { id: '1y', label: '1 năm', bucket: 'week', days: 366 },
    { id: '5y', label: '5 năm', bucket: 'month', days: 5 * 366 },
    { id: 'all', label: 'Tất cả', bucket: 'quarter' },
  ];
  const UNIT = { day: 'phiên', week: 'tuần', month: 'tháng', quarter: 'quý' };
  const BOARDS = ['HOSE', 'HNX', 'UPCOM'];
  function range(id) { return RANGES.find((r) => r.id === id) || RANGES[0]; }

  const MS = 86400000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const dayTime = (d) => Date.parse(d + 'T00:00:00Z') / 1000 - 7 * 3600; // 0 giờ VN, như các dòng của ForeignSource
  const dateOf = (t) => iso((t + 7 * 3600) * 1000);
  const addDays = (d, n) => iso(Date.parse(d + 'T00:00:00Z') + n * MS);
  function weekStart(d) { return addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
  function keyOf(d, bucket) {
    if (bucket === 'week') return weekStart(d);
    if (bucket === 'month') return d.slice(0, 7);
    if (bucket === 'quarter') return d.slice(0, 4) + '-Q' + Math.ceil(+d.slice(5, 7) / 3);
    if (bucket === 'year') return d.slice(0, 4);
    return d;
  }

  function decode(json) {
    const l = Array.isArray(json) ? json : json && Array.isArray(json.rows) ? json.rows : [];
    const pair = (b, s) => (b == null || s == null || !(+b || +s) ? null : [+b * 1e6, +s * 1e6]);
    return l.filter((r) => Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(r[0]))
      .map((r) => ({ date: r[0], HOSE: pair(r[1], r[2]), HNX: pair(r[3], r[4]), UPCOM: pair(r[5], r[6]), own: +r[8] > 0 ? +r[8] : null }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  function merge(days, rows) {
    const have = {}, out = (days || []).slice();
    out.forEach((d) => { have[d.date] = true; });
    (rows || []).forEach(function (r) {
      const date = r && r.time ? dateOf(r.time) : null;
      if (!date || have[date] || r.missing) return;
      have[date] = true;
      const e = r.ex || {}, ok = (p) => (p && (p[0] || p[1]) ? p : null);
      const d = { date: date, HOSE: ok(e.HOSE), HNX: ok(e.HNX), UPCOM: ok(e.UPCOM) };
      if (!d.HOSE) d.sum = [r.buyVal, r.sellVal]; // nguồn dự phòng không tách được sàn: chỉ có tổng
      out.push(d);
    });
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // Số của một phiên theo cách xem → [mua, bán] hoặc null.
  function pick(d, ex) {
    if (ex === 'upcom') return d.UPCOM || null;
    if (!d.HOSE) return ex === 'all' && d.sum ? d.sum : null;
    let b = d.HOSE[0], s = d.HOSE[1];
    if (d.HNX) { b += d.HNX[0]; s += d.HNX[1]; }
    if (ex !== 'hsx' && d.UPCOM) { b += d.UPCOM[0]; s += d.UPCOM[1]; }
    return [b, s];
  }

  function series(days, ex) {
    const out = [];
    (days || []).forEach(function (d) {
      const p = pick(d, ex);
      if (p) out.push({ time: dayTime(d.date), date: d.date, buyVal: p[0], sellVal: p[1], net: p[0] - p[1] });
    });
    return out;
  }

  function ownOf(days) { return (days || []).filter((d) => d.own > 0).map((d) => ({ date: d.date, own: d.own })); }

  // Gộp các phiên theo tuần / tháng / quý / năm: [{ key, from, to, n, buyVal, sellVal, net, live? }].
  function group(rows, bucket) {
    const map = {}, out = [];
    (rows || []).forEach(function (r) {
      if (r.missing) return;
      const date = r.date || dateOf(r.time), k = keyOf(date, bucket);
      let b = map[k];
      if (!b) { b = map[k] = { key: k, from: date, to: date, n: 0, buyVal: 0, sellVal: 0, net: 0 }; out.push(b); }
      b.to = date; b.n++; b.buyVal += r.buyVal; b.sellVal += r.sellVal; b.net += r.net;
      if (r.live) b.live = true;
    });
    return out;
  }

  function buckets(rows, rangeId) {
    const rg = range(rangeId), l = (rows || []).filter((r) => !r.missing);
    if (!l.length) return [];
    if (rg.bucket === 'day') return group(l.slice(-rg.sessions), 'day');
    if (!rg.days) return group(l, rg.bucket);
    // Bắt đầu từ đầu tuần / đầu tháng để cột đầu không bị cụt.
    const last = l[l.length - 1], end = last.date || dateOf(last.time), cut = addDays(end, -rg.days);
    const from = rg.bucket === 'week' ? weekStart(addDays(cut, 7)) : addDays(cut, 31).slice(0, 8) + '01';
    return group(l.filter((r) => (r.date || dateOf(r.time)) >= from), rg.bucket);
  }

  // Các phiên không đủ số giữa phiên đầu và phiên cuối của lịch sử: ngày giao dịch (sessions, tùy chọn: ngày của nến VN-Index) mà máy chủ không có dòng nào,
  // hoặc sàn đang xem để trống. HNX hết giao dịch sau 23/12/2026 (VST.exchanges) nên để trống từ đó là đúng. from: chỉ xét từ ngày này. → ['YYYY-MM-DD'] cũ → mới.
  const HNX_LAST = '2026-12-23';
  function gaps(days, ex, sessions, from) {
    const l = days || [], out = {};
    if (!l.length) return [];
    const have = {}, a = l[0].date, z = l[l.length - 1].date;
    l.forEach(function (d) {
      have[d.date] = true;
      if (!pick(d, ex) || (ex !== 'upcom' && d.HOSE && !d.HNX && d.date <= HNX_LAST)) out[d.date] = true;
    });
    (sessions || []).forEach((d) => { if (d > a && d < z && !have[d]) out[d] = true; });
    return Object.keys(out).filter((d) => !from || d >= from).sort();
  }

  function total(bars) {
    return (bars || []).reduce(function (a, b) { a.buyVal += b.buyVal; a.sellVal += b.sellVal; a.net += b.net; a.n += b.n; return a; }, { buyVal: 0, sellVal: 0, net: 0, n: 0 });
  }

  const vnDate = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  // Tên một cột để hiện: 'Tuần 21/12 – 24/12/2026', 'Tháng 12/2026', 'Quý 4/2026', 'Năm 2026', 'Phiên 29/12/2026'.
  function nameOf(b, bucket) {
    if (bucket === 'week') return 'Tuần ' + vnDate(b.from).slice(0, 5) + ' – ' + vnDate(b.to);
    if (bucket === 'month') return 'Tháng ' + b.key.slice(5, 7) + '/' + b.key.slice(0, 4);
    if (bucket === 'quarter') return 'Quý ' + b.key.slice(6) + '/' + b.key.slice(0, 4);
    if (bucket === 'year') return 'Năm ' + b.key;
    return 'Phiên ' + vnDate(b.from);
  }

  VST.foreignFlow = {
    EX: EX, RANGES: RANGES, UNIT: UNIT, BOARDS: BOARDS, range: range, decode: decode, merge: merge, pick: pick, series: series, ownOf: ownOf, group: group, gaps: gaps, buckets: buckets, total: total,
    nameOf: nameOf, dateOf: dateOf,
  };
})(typeof window !== 'undefined' ? window : globalThis);
