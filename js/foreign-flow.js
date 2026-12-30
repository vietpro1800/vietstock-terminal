// Khối ngoại toàn thị trường nhiều năm: hàm thuần, không DOM, không mạng; chạy được trong Node và trên máy chủ MCP.
// Dùng ở thẻ "Khối ngoại" của Tổng quan (vẽ: js/foreign-card.js), công cụ MCP thi_truong mục khoi_ngoai, khối nạp file Fiin ở Quản trị (js/foreign-import.js).
// Số do máy chủ giữ (bảng foreign_flow, mục 23 supabase/schema.sql): quá khứ từ file FiinProX, mỗi phiên mới máy chủ tự thêm từ VNDirect.
//
// Phiên: { date 'YYYY-MM-DD', HOSE, HNX, UPCOM: [mua, bán] theo đồng, hoặc null khi nguồn không có số }.
// EX: ba cách xem. HSX = HOSE + HNX (299 mã HNX đã sang HOSE từ 28/12/2026, quá khứ cộng gộp cho liền mạch); Tổng = HSX + UPCoM.
//   HOSE thiếu số → phiên đó thiếu ở Tổng và HSX; HNX, UPCoM thiếu thì tính là không có gì để cộng.
// decode(json)            → phiên từ hàm SQL foreign_history (triệu đồng), cũ → mới.
// merge(days, rows)       → thêm các phiên máy chủ chưa có, lấy từ ForeignSource.getMarket (rows có ex = số từng sàn).
// series(days, ex)        → [{ time, date, buyVal, sellVal, net }] cũ → mới, bỏ phiên thiếu số.
// buckets(rows, rangeId)  → cột của khung: 20 phiên = phiên; 1 năm = tuần; 5 năm = tháng; tất cả = quý. Mỗi cột = tổng các phiên trong đó.
// gaps(days, ex, phiên)   → các ngày giao dịch không đủ số, để thẻ ghi rõ thay vì coi là 0.
// parseSheet(rows)        → đọc một trang tính FiinProX hoặc bảng tự lập (Ngày, Sàn, mua, bán) thành dòng gửi lên máy chủ.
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
    const l = json && Array.isArray(json.rows) ? json.rows : [];
    const pair = (b, s) => (b == null || s == null || !(+b || +s) ? null : [+b * 1e6, +s * 1e6]);
    return l.filter((r) => Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(r[0]))
      .map((r) => ({ date: r[0], HOSE: pair(r[1], r[2]), HNX: pair(r[3], r[4]), UPCOM: pair(r[5], r[6]) }))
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

  // ---------- Đọc file của quản trị ----------
  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  function boardOf(v) {
    const s = fold(v).replace(/[\s_.-]+/g, '');
    if (/^(vnindex|hose|hsx)$/.test(s)) return 'HOSE';
    if (/^(hnxindex|hnx)$/.test(s)) return 'HNX';
    if (/^(upcomindex|upcom)$/.test(s)) return 'UPCOM';
    return null;
  }
  // Ngày trong ô: Date (SheetJS / Excel), số thứ tự ngày của Excel, 'dd/mm/yyyy', 'yyyy-mm-dd'.
  function dateIn(v) {
    if (v instanceof Date) return isNaN(v) ? null : iso(v.getTime() + 12 * 3600000 - v.getTimezoneOffset() * 60000);
    if (typeof v === 'number') return v > 30000 && v < 80000 ? iso(Math.round(v - 25569) * MS) : null;
    const s = String(v == null ? '' : v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y, mo, d;
    if (m) { y = m[1]; mo = m[2]; d = m[3]; } else { m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s); if (!m) return null; y = m[3]; mo = m[2]; d = m[1]; }
    const t = Date.UTC(+y, +mo - 1, +d), x = iso(t);
    return +x.slice(5, 7) === +mo && +x.slice(8) === +d ? x : null;
  }
  // Số trong ô; chữ kiểu Việt '1.234,5' và kiểu Anh '1,234.5' đều đọc được.
  function numIn(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v == null ? '' : v).replace(/\s/g, '');
    if (!s || !/^-?[\d.,]+$/.test(s)) return null;
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c >= 0) s = (s.match(/,/g).length > 1 || /^-?[1-9]\d{0,2},\d{3}$/.test(s)) ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (p >= 0 && s.match(/\./g).length > 1) s = s.replace(/\./g, '');
    return isFinite(+s) ? +s : null;
  }
  const UNITS = [[/nghin ty/, 1e12], [/\bty\b|\bbn\b|billion/, 1e9], [/trieu|\bmn\b|million/, 1e6], [/nghin|ngan/, 1e3], [/dong|vnd/, 1]];
  function unitOf(h) {
    const u = (/\(([^)]*)\)/.exec(h) || [])[1] || h;
    for (const x of UNITS) if (x[0].test(u)) return x[1];
    return null;
  }

  // rows: mảng các hàng (SheetJS header: 1). opts.board = sàn gợi ý (từ tên file) khi trang tính không ghi.
  // → { rows: [[ngày, sàn, mua, bán, KL mua, KL bán]] (đồng, cổ phiếu), boards: { sàn: { n, from, to } }, zero, partial, dup } hoặc { error }.
  //   zero = ngày nguồn để trống hoặc 0 (không gửi); partial = ngày số tổng nhỏ hơn phần khớp lệnh của chính nó, tức Fiin thiếu số (không gửi, web dùng VNDirect).
  function parseSheet(rows, opts) {
    const L = rows || [];
    let hi = -1, col = null;
    for (let i = 0; i < Math.min(L.length, 60) && hi < 0; i++) {
      const h = (L[i] || []).map(fold);
      const day = h.findIndex((x) => /^(ngay|date|tradingdate|ngay giao dich)$/.test(x));
      if (day < 0) continue;
      // Cột giá trị: ưu tiên "Tổng GT mua"; bảng tự lập có thể chỉ ghi "Mua", "Bán". Bỏ cột ròng, khối lượng, thỏa thuận.
      const find = function (side, vol, matched) {
        const no = side === 'mua' ? /\bban\b|\bsell/ : /\bmua\b|\bbuy/, yes = side === 'mua' ? /\bmua\b|buy/ : /\bban\b|sell/;
        const isVol = (x) => /\bkl\b|khoi luong|\bcp\b|vol/.test(x);
        const c = h.map((x, k) => ({ x: x, k: k })).filter((o) => o.x && yes.test(o.x) && !no.test(o.x) && !/rong|net|thoa thuan|room/.test(o.x) &&
          isVol(o.x) === !!vol && /khop/.test(o.x) === !!matched);
        const best = c.find((o) => /tong/.test(o.x)) || c[0];
        return best ? best.k : -1;
      };
      const c = { day: day, ex: h.findIndex((x) => /^(san|san giao dich|exchange|floor|chi so)$/.test(x)), b: find('mua'), s: find('ban'), bq: find('mua', true), sq: find('ban', true),
        mb: find('mua', false, true), ms: find('ban', false, true), h: h };
      if (c.b >= 0 && c.s >= 0) { hi = i; col = c; }
    }
    if (hi < 0) return { error: 'Không thấy hàng tiêu đề có cột Ngày, giá trị mua, giá trị bán.' };
    let board = null;
    // FiinProX ghi sàn ở ô riêng phía trên bảng ("Sàn giao dịch" … VNINDEX).
    for (let i = 0; i < hi && !board; i++) for (const v of L[i] || []) { const b = boardOf(v); if (b) { board = b; break; } }
    if (!board && col.ex < 0) board = (opts && opts.board) || null;
    if (!board && col.ex < 0) return { error: 'Không rõ file này của sàn nào. Cần ô ghi VNINDEX, HNXIndex, UpcomIndex hoặc cột Sàn.' };
    let ub = unitOf(col.h[col.b]), us = unitOf(col.h[col.s]);
    const at = (r, k) => (k >= 0 ? numIn(r[k]) : null);
    const raw = [];
    for (let i = hi + 1; i < L.length; i++) {
      const r = L[i] || [], date = dateIn(r[col.day]);
      if (!date) continue;
      const ex = col.ex >= 0 ? boardOf(r[col.ex]) || board : board;
      if (ex) raw.push({ date: date, ex: ex, r: r });
    }
    if (!raw.length) return { error: 'Không đọc được dòng ngày nào trong bảng.' };
    if (!ub || !us) {
      // Tiêu đề không ghi đơn vị: đoán theo độ lớn. Trung vị mỗi phiên của một sàn nằm trong khoảng 1 tỷ tới 100.000 tỷ đồng nên chỉ phân biệt đồng với tỷ.
      const v = raw.map((x) => at(x.r, col.b)).filter((x) => x > 0).sort((a, b) => a - b), med = v.length ? v[v.length >> 1] : 0;
      const g = med >= 1e8 ? 1 : med < 1e5 ? 1e9 : null;
      if (!g) return { error: 'Không rõ đơn vị của cột giá trị. Ghi thêm (tỷ VND) hoặc (đồng) vào tiêu đề cột.' };
      ub = ub || g; us = us || g;
    }
    const seen = {}, out = [], boards = {};
    let zero = 0, partial = 0, dup = 0;
    raw.forEach(function (x) {
      const k = x.date + x.ex, b = at(x.r, col.b), s = at(x.r, col.s);
      if (seen[k]) { dup++; return; }
      seen[k] = true;
      if (b == null && s == null || !(b || s) || b < 0 || s < 0) { zero++; return; }
      const mb = at(x.r, col.mb) || 0, ms = at(x.r, col.ms) || 0;
      if ((b || 0) < mb * 0.98 || (s || 0) < ms * 0.98) { partial++; return; }
      const q = (c) => { const n = at(x.r, c); return n == null || n < 0 ? null : Math.round(n); };
      out.push([x.date, x.ex, Math.round((b || 0) * ub), Math.round((s || 0) * us), q(col.bq), q(col.sq)]);
      const y = boards[x.ex] || (boards[x.ex] = { n: 0, from: x.date, to: x.date });
      y.n++; if (x.date < y.from) y.from = x.date; if (x.date > y.to) y.to = x.date;
    });
    return { rows: out, boards: boards, zero: zero, partial: partial, dup: dup };
  }

  VST.foreignFlow = {
    EX: EX, RANGES: RANGES, UNIT: UNIT, BOARDS: BOARDS, range: range, decode: decode, merge: merge, pick: pick, series: series, group: group, gaps: gaps, buckets: buckets, total: total,
    nameOf: nameOf, dateOf: dateOf, boardOf: boardOf, dateIn: dateIn, numIn: numIn, parseSheet: parseSheet,
  };
})(typeof window !== 'undefined' ? window : globalThis);
