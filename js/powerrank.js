// Xếp hạng cơ bản (Power Rank) — hàm thuần, không DOM, không mạng; chạy được cả trong Node.
// Phỏng theo file "MBS Power Rank": mỗi tiêu chí 0–10 điểm, cộng theo trọng số rồi xếp hạng.
//
// Dữ liệu vào: bảng xuất từ FiinPro (mẫu "DE - Doanh nghiệp"), mỗi dòng một mã, tiêu đề cột dạng
//   "1. Doanh thu bán hàng và cung cấp dịch vụ\nHợp nhất\nQuý: Hàng năm\nNăm: 2025\nĐơn vị: VND"
//   "A. TỔNG CỘNG TÀI SẢN\nHợp nhất\nQuý: Q3\nNăm: 2026\nĐơn vị: VND"
// Thứ tự cột không quan trọng; cột thừa (quý chưa có số, chỉ tiêu khác) bị bỏ qua.
//
// Kỳ dùng để tính "trung bình 5 năm" (như file gốc): 4 năm tài chính gần nhất (Y-3 … Y) + kỳ gần nhất "L":
//   - khoản mục kết quả kinh doanh: TTM = tổng 4 quý gần nhất;
//   - khoản mục cân đối kế toán: số quý gần nhất.
// Mã nộp chậm 1 quý: lùi về 4 quý trước đó (cờ "stale"). Mã không có số quý (nhiều mã UPCoM): chỉ dùng 4 năm.
//
// Công thức điểm so với ngành (ICB cấp 2):  điểm = cắt[0,10]( phần nguyên( 5 ± (x − TB ngành) / |TB ngành| × 10 ) )
//   (+ khi càng cao càng tốt, − với nợ, P/E, P/B). Dùng |TB ngành| để ngành có TB âm không bị đảo dấu.
// TB ngành: chỉ tiêu quy mô = trung bình các mã; tỷ số = Σ tử số / Σ mẫu số của cả ngành mỗi kỳ, rồi trung bình các kỳ.
// Thiếu dữ liệu → 0 điểm (như file gốc) và được đếm vào "thiếu".
// Thay đổi so với file gốc (đã thống nhất): bỏ tiêu chí Vốn đầu tư; biên lãi gộp ngành = LN gộp / doanh thu
// (file gốc lỡ dùng LNST / doanh thu); không có chi phí lãi vay → 10 điểm khả năng trả lãi; mã lỗ → P/E 0 điểm;
// P/E, P/B dùng giá hiện tại (không trung bình 5 năm vì giá lịch sử chưa điều chỉnh chia tách);
// tổng điểm quy về thang 0–100.
window.VST = window.VST || {};

(function () {
  // ---------- Đọc bảng FiinPro ----------

  // Chỉ tiêu cần (khóa nội bộ → mẫu tên chỉ tiêu đã bỏ dấu, chữ thường, bỏ số thứ tự đầu dòng).
  // is: thuộc kết quả kinh doanh (cộng 4 quý thành TTM); còn lại lấy số cuối kỳ.
  const FIELDS = [
    { key: 'rev', is: true, label: 'Doanh thu bán hàng và cung cấp dịch vụ', re: /^doanh thu (thuan )?(ve )?ban hang va cung cap dich vu$/ },
    { key: 'gp', is: true, label: 'Lợi nhuận gộp về bán hàng và cung cấp dịch vụ', re: /^loi nhuan gop/ },
    { key: 'sell', is: true, label: 'Chi phí bán hàng', re: /^chi phi ban hang$/ },
    { key: 'admin', is: true, label: 'Chi phí quản lý doanh nghiệp', re: /^chi phi quan ly doanh nghiep$/ },
    { key: 'int', is: true, label: 'Chi phí lãi vay', re: /chi phi lai vay$/ },
    { key: 'ni', is: true, label: 'Lợi nhuận sau thuế thu nhập doanh nghiệp', re: /^loi nhuan sau thue thu nhap doanh nghiep$/ },
    { key: 'ta', label: 'Tổng cộng tài sản', re: /^tong cong tai san$/ },
    { key: 'ca', label: 'Tài sản ngắn hạn', re: /^tai san ngan han$/ },
    { key: 'inv', label: 'Hàng tồn kho, ròng', re: /^hang ton kho/ },
    { key: 'tl', label: 'Nợ phải trả', re: /^no phai tra$/ },
    { key: 'cl', label: 'Nợ ngắn hạn', re: /^no ngan han$/ },
    { key: 'll', label: 'Nợ dài hạn', re: /^no dai han$/ },
    { key: 'eq', label: 'Vốn chủ sở hữu', re: /^von chu so huu$/ },
    { key: 'shares', label: 'Số cổ phiếu lưu hành', re: /^so (luong )?co phieu (dang )?luu hanh/, noPeriod: true },
  ];
  const FIELD = {};
  FIELDS.forEach(function (f) { FIELD[f.key] = f; });

  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Tên chỉ tiêu (dòng đầu tiêu đề) → bỏ "1.", "7.1.", "A.", "II.", "Trong đó:".
  function metricName(head) {
    let s = fold(String(head).split(/\r?\n/)[0]);
    // Tiêu đề không xuống dòng (một số kiểu lưu CSV): cắt ở phần mô tả kỳ.
    s = s.split(/ (?=(hop nhat|cong ty me|rieng|quy:|nam:|don vi:|chi so ttm)\b)/)[0];
    s = s.replace(/^([a-z]|[ivx]+|\d+(\.\d+)*)\.\s*/, '').replace(/^trong do:\s*/, '');
    return s.trim();
  }

  // Kỳ trong tiêu đề: { y, q } — q = 0 là cả năm; null nếu không có.
  function parsePeriod(head) {
    const s = fold(head);
    const y = /nam:\s*(\d{4})/.exec(s);
    if (!y) return null;
    const q = /quy:\s*(hang nam|q?\s*([1-4]))/.exec(s);
    if (!q) return null;
    return { y: Number(y[1]), q: q[1] === 'hang nam' ? 0 : Number(q[2]) };
  }

  function periodKey(p) { return p.q ? p.y + 'Q' + p.q : String(p.y); }
  // Chỉ số quý liên tục (để lùi/tiến quý): y*4 + (q-1).
  function qIndex(y, q) { return y * 4 + q - 1; }
  function qFromIndex(i) { return { y: Math.floor(i / 4), q: (i % 4) + 1 }; }

  function toNumber(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).trim().replace(/\s/g, '');
    if (!s || s === '-' || s === '--' || /^n\/?a$/i.test(s)) return null;
    // "1.234.567" hoặc "1,234,567" → bỏ dấu phân cách nghìn; "(123)" → âm.
    let t = s.replace(/^\((.*)\)$/, '-$1');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
    else t = t.replace(/,/g, '');
    const n = Number(t);
    return isFinite(n) ? n : null;
  }

  // rows: mảng 2 chiều (mỗi phần tử là một dòng, như XLSX.utils.sheet_to_json(ws, { header: 1 })).
  // Trả về { companies, columns: số cột nhận được, missing: [nhãn chỉ tiêu thiếu], kind } hoặc ném lỗi tiếng Việt.
  function parseTable(rows) {
    if (!Array.isArray(rows)) throw new Error('File không có dữ liệu dạng bảng.');
    let hi = -1;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const r = rows[i] || [];
      if (r.some((v) => /^ma( ck| chung khoan)?$/.test(fold(v)))) { hi = i; break; }
    }
    if (hi < 0) throw new Error('Không tìm thấy dòng tiêu đề có cột "Mã". Hãy dùng đúng file xuất từ FiinPro.');
    const head = rows[hi];
    const info = { symbol: -1, name: -1, exchange: -1, sector: -1 };
    const cols = []; // { j, key, pk }
    const found = {};
    head.forEach(function (h, j) {
      if (h == null) return;
      const f = fold(h);
      if (info.symbol < 0 && /^ma( ck| chung khoan)?$/.test(f)) { info.symbol = j; return; }
      if (info.name < 0 && /^ten( cong ty)?$/.test(f)) { info.name = j; return; }
      if (info.exchange < 0 && /^san( giao dich)?$/.test(f)) { info.exchange = j; return; }
      if (info.sector < 0 && /icb/.test(f) && /(l|cap:?\s*)2\b/.test(f)) { info.sector = j; return; }
      const name = metricName(h);
      const fd = FIELDS.find((x) => x.re.test(name));
      if (!fd) return;
      if (fd.noPeriod) {
        if (!found.shares) { cols.push({ j: j, key: 'shares', pk: '' }); found.shares = true; }
        return;
      }
      const p = parsePeriod(h);
      if (!p) return;
      const pk = periodKey(p);
      // Cùng chỉ tiêu + kỳ xuất hiện 2 lần: giữ cột đầu.
      if (cols.some((c) => c.key === fd.key && c.pk === pk)) return;
      cols.push({ j: j, key: fd.key, pk: pk });
      found[fd.key] = true;
    });
    if (info.sector < 0) throw new Error('Thiếu cột "Phân ngành - ICB L2" (ngành cấp 2) trong file.');
    const isBank = head.some((h) => /thu nhap lai thuan/.test(fold(h)));
    const isBroker = head.some((h) => /doanh thu (hoat dong )?moi gioi/.test(fold(h)));
    if (!cols.length) {
      if (isBank || isBroker) throw new Error('Đây là file ' + (isBank ? 'ngân hàng' : 'công ty chứng khoán') +
        '. Trang hiện mới chấm điểm doanh nghiệp thường (mẫu "DE - Doanh nghiệp").');
      throw new Error('Không nhận ra chỉ tiêu nào trong file. Hãy dùng mẫu xuất FiinPro "DE - Doanh nghiệp".');
    }

    const companies = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const sym = String(r[info.symbol] == null ? '' : r[info.symbol]).trim().toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(sym)) continue; // bỏ dòng trống, dòng chú thích cuối file
      const c = {
        symbol: sym,
        name: info.name >= 0 && r[info.name] != null ? String(r[info.name]).trim() : '',
        exchange: info.exchange >= 0 && r[info.exchange] != null ? normExchange(r[info.exchange]) : '',
        sector: r[info.sector] != null ? String(r[info.sector]).trim() : '',
        shares: null,
        v: {}, // v[key][periodKey] = số
      };
      cols.forEach(function (col) {
        const n = toNumber(r[col.j]);
        if (n == null) return;
        if (col.key === 'shares') { c.shares = n; return; }
        (c.v[col.key] || (c.v[col.key] = {}))[col.pk] = n;
      });
      companies.push(c);
    }
    if (!companies.length) throw new Error('File không có dòng dữ liệu mã nào.');
    const missing = FIELDS.filter((f) => !found[f.key]).map((f) => f.label);
    return { companies: companies, columns: cols.length, missing: missing };
  }

  function normExchange(v) {
    const s = fold(v);
    if (/hose|hsx/.test(s)) return 'HOSE';
    if (/hnx/.test(s)) return 'HNX';
    if (/upcom/.test(s)) return 'UPCoM';
    return String(v).trim();
  }

  // Gộp nhiều bảng (nhiều file/sheet) theo mã: số liệu bảng sau bổ sung ô còn trống của bảng trước.
  function mergeCompanies(lists) {
    const by = {};
    const out = [];
    lists.forEach(function (list) {
      list.forEach(function (c) {
        const old = by[c.symbol];
        if (!old) { by[c.symbol] = c; out.push(c); return; }
        ['name', 'exchange', 'sector'].forEach(function (k) { if (!old[k] && c[k]) old[k] = c[k]; });
        if (old.shares == null) old.shares = c.shares;
        Object.keys(c.v).forEach(function (k) {
          const dst = old.v[k] || (old.v[k] = {});
          Object.keys(c.v[k]).forEach(function (pk) { if (dst[pk] == null) dst[pk] = c.v[k][pk]; });
        });
      });
    });
    return out;
  }

  // ---------- Kỳ dữ liệu ----------

  // Năm tài chính gần nhất (Y) và quý gần nhất (cur) mà phần lớn các mã đã có số.
  // Quý/năm "có số" khi số mã có doanh thu hoặc tổng tài sản ≥ ratio × mức cao nhất của các kỳ cùng loại.
  function detectPeriods(companies, ratio) {
    ratio = ratio == null ? 0.5 : ratio;
    const years = {}, quarters = {};
    companies.forEach(function (c) {
      const seen = {};
      ['rev', 'ta'].forEach(function (k) { Object.keys(c.v[k] || {}).forEach(function (pk) { seen[pk] = true; }); });
      Object.keys(seen).forEach(function (pk) {
        const m = /^(\d{4})(Q([1-4]))?$/.exec(pk);
        if (!m) return;
        if (m[3]) { const qi = qIndex(+m[1], +m[3]); quarters[qi] = (quarters[qi] || 0) + 1; }
        else years[m[1]] = (years[m[1]] || 0) + 1;
      });
    });
    const pick = function (obj) {
      const keys = Object.keys(obj).map(Number);
      if (!keys.length) return null;
      const max = Math.max.apply(null, keys.map((k) => obj[k]));
      const ok = keys.filter((k) => obj[k] >= ratio * max);
      return Math.max.apply(null, ok);
    };
    const y = pick(years);
    const cur = pick(quarters);
    return { year: y, quarter: cur == null ? null : qFromIndex(cur), quarterIndex: cur };
  }

  function quarterLabel(q) { return q ? 'Q' + q.q + '/' + q.y : ''; }

  // ---------- Chấm điểm ----------

  // Tiêu chí: id, nhóm, nhãn, trọng số (cfg.weights[id]), cách tính.
  //   kind 'size'  : x = TB các kỳ của chỉ tiêu; ngành = TB các mã.
  //   kind 'ratio' : x = TB các kỳ của tử/mẫu; ngành = TB các kỳ của Σtử/Σmẫu.
  //   kind 'fixed' : ngưỡng cố định (CR, QR).
  //   kind 'value' : định giá theo giá hiện tại.
  //   kind 'industry': điểm của cả ngành (giống nhau với mọi mã cùng ngành).
  // dir: +1 càng cao càng tốt, −1 càng thấp càng tốt.
  const GROUPS = [
    { id: 'industry', label: 'Ngành' },
    { id: 'size', label: 'Quy mô' },
    { id: 'liquidity', label: 'Thanh khoản' },
    { id: 'efficiency', label: 'Hiệu quả' },
    { id: 'capital', label: 'Cơ cấu vốn' },
    { id: 'valuation', label: 'Định giá' },
  ];

  const CRITERIA = [
    { id: 'indShare', group: 'industry', kind: 'industry', label: 'Tỷ trọng doanh thu ngành / thị trường', fmt: 'pct' },
    { id: 'revShare', group: 'industry', kind: 'industry', label: 'Thị phần doanh thu trong ngành', fmt: 'pct' },
    { id: 'indRevG', group: 'industry', kind: 'industry', label: 'Tăng trưởng doanh thu ngành', fmt: 'pct' },
    { id: 'indRoe', group: 'industry', kind: 'industry', label: 'ROE ngành', fmt: 'pct' },
    { id: 'indRoa', group: 'industry', kind: 'industry', label: 'ROA ngành', fmt: 'pct' },
    { id: 'rev', group: 'size', kind: 'size', dir: 1, label: 'Doanh thu', fmt: 'bn' },
    { id: 'revG', group: 'size', kind: 'ratio', dir: 1, label: 'Tăng trưởng doanh thu', fmt: 'pct', growth: true },
    { id: 'ta', group: 'size', kind: 'size', dir: 1, label: 'Tổng tài sản', fmt: 'bn' },
    { id: 'ni', group: 'size', kind: 'size', dir: 1, label: 'Lợi nhuận sau thuế', fmt: 'bn' },
    { id: 'cr', group: 'liquidity', kind: 'fixed', label: 'Thanh toán hiện hành (CR)', fmt: 'x' },
    { id: 'qr', group: 'liquidity', kind: 'fixed', label: 'Thanh toán nhanh (QR)', fmt: 'x' },
    { id: 'wcts', group: 'liquidity', kind: 'ratio', dir: 1, label: 'Vốn lưu động / doanh thu', fmt: 'pct' },
    { id: 'intc', group: 'liquidity', kind: 'ratio', dir: 1, label: 'Khả năng trả lãi vay (EBIT / lãi vay)', fmt: 'x' },
    { id: 'roe', group: 'efficiency', kind: 'ratio', dir: 1, label: 'ROE', fmt: 'pct' },
    { id: 'roa', group: 'efficiency', kind: 'ratio', dir: 1, label: 'ROA', fmt: 'pct' },
    { id: 'gm', group: 'efficiency', kind: 'ratio', dir: 1, label: 'Biên lợi nhuận gộp', fmt: 'pct' },
    { id: 'at', group: 'efficiency', kind: 'ratio', dir: 1, label: 'Vòng quay tài sản', fmt: 'x' },
    { id: 'le', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ phải trả / VCSH', fmt: 'x' },
    { id: 'cle', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ ngắn hạn / VCSH', fmt: 'x' },
    { id: 'lle', group: 'capital', kind: 'ratio', dir: -1, label: 'Nợ dài hạn / VCSH', fmt: 'x' },
    { id: 'pe', group: 'valuation', kind: 'value', dir: -1, label: 'P/E', fmt: 'x' },
    { id: 'pb', group: 'valuation', kind: 'value', dir: -1, label: 'P/B', fmt: 'x' },
    { id: 'iv', group: 'valuation', kind: 'value', label: 'Giá so với giá trị nội tại', fmt: 'vnd' },
  ];

  // Tử số / mẫu số theo kỳ cho tiêu chí 'ratio' (g(p) lấy giá trị chỉ tiêu ở kỳ p; prev = kỳ trước của doanh thu).
  // Mẫu số phải > 0 (riêng tăng trưởng: doanh thu kỳ trước > 0).
  const RATIO = {
    revG: function (g) { return [g('rev'), g('revPrev')]; },
    wcts: function (g) { const ca = g('ca'), cl = g('cl'); return [ca == null || cl == null ? null : ca - cl, g('rev')]; },
    intc: function (g) { return [g('ebit'), absOrNull(g('int'))]; },
    roe: function (g) { return [g('ni'), g('eq')]; },
    roa: function (g) { return [g('ni'), g('ta')]; },
    gm: function (g) { return [g('gp'), g('rev')]; },
    at: function (g) { return [g('rev'), g('ta')]; },
    le: function (g) { return [g('tl'), g('eq')]; },
    cle: function (g) { return [g('cl'), g('eq')]; },
    lle: function (g) { return [g('ll'), g('eq')]; },
    cr: function (g) { return [g('ca'), g('cl')]; },
    qr: function (g) { const ca = g('ca'); return [ca == null ? null : ca - (g('inv') || 0), g('cl')]; },
  };

  function absOrNull(v) { return v == null ? null : Math.abs(v); }
  function mean(a) {
    const b = a.filter((x) => x != null && isFinite(x));
    return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null;
  }
  function clampMark(v) {
    if (v == null || !isFinite(v)) return null;
    return Math.min(10, Math.max(0, Math.trunc(v)));
  }
  // Điểm so với mốc: 5 ± (x − mốc) / |mốc| × 10.
  function relMark(x, base, dir) {
    if (x == null || base == null || !isFinite(x) || !isFinite(base) || base === 0) return null;
    return clampMark(5 + dir * (x - base) / Math.abs(base) * 10);
  }
  // Điểm theo ngưỡng: 5 + (x − mốc) / bước.
  function stepMark(x, base, step) {
    if (x == null || !isFinite(x)) return null;
    return clampMark(5 + (x - base) / step);
  }

  // Chuẩn bị số liệu theo kỳ cho một mã. Trả về { periods: [...], get(p, key), latest(key), flags }.
  // periods: các kỳ dùng tính trung bình, ví dụ ['2022','2023','2024','2025','L'].
  function prepare(c, per) {
    const Y = per.year;
    const years = [Y - 3, Y - 2, Y - 1, Y];
    const flags = {};
    const val = function (key, pk) { const m = c.v[key]; return m && m[pk] != null ? m[pk] : null; };

    // TTM: 4 quý liên tiếp có doanh thu, kết thúc ở quý hiện tại, hoặc lùi 1 quý (nộp chậm).
    let ttmEnd = null;
    if (per.quarterIndex != null) {
      for (let back = 0; back <= 1 && ttmEnd == null; back++) {
        const end = per.quarterIndex - back;
        let ok = true;
        for (let k = 0; k < 4; k++) {
          const q = qFromIndex(end - k);
          if (val('rev', q.y + 'Q' + q.q) == null) { ok = false; break; }
        }
        if (ok) ttmEnd = end;
      }
    }
    // Cân đối kế toán: quý hiện tại hoặc lùi 1 quý.
    let bsEnd = null;
    if (per.quarterIndex != null) {
      for (let back = 0; back <= 1 && bsEnd == null; back++) {
        const q = qFromIndex(per.quarterIndex - back);
        if (val('ta', q.y + 'Q' + q.q) != null) bsEnd = per.quarterIndex - back;
      }
    }
    if (per.quarterIndex != null) {
      if (ttmEnd == null && bsEnd == null) flags.annualOnly = true;
      else if ((ttmEnd != null && ttmEnd < per.quarterIndex) || (bsEnd != null && bsEnd < per.quarterIndex)) flags.stale = true;
    }

    const ttm = {};
    const ttmVal = function (key) {
      if (ttmEnd == null) return null;
      if (key in ttm) return ttm[key];
      let s = 0, any = false;
      for (let k = 0; k < 4; k++) {
        const q = qFromIndex(ttmEnd - k);
        const v = val(key, q.y + 'Q' + q.q);
        if (v != null) { s += v; any = true; }
      }
      return (ttm[key] = any ? s : null);
    };
    const bsQ = bsEnd == null ? null : qFromIndex(bsEnd);

    // Giá trị gốc ở kỳ p (năm 'YYYY' hoặc 'L').
    const raw = function (p, key) {
      const f = FIELD[key];
      if (p === 'L') {
        if (f.is) return ttmVal(key);
        return bsQ ? val(key, bsQ.y + 'Q' + bsQ.q) : null;
      }
      return val(key, p);
    };
    // Giá trị dẫn xuất.
    const get = function (p, key) {
      if (key === 'ebit') {
        const gp = raw(p, 'gp');
        if (gp == null) return null;
        return gp - Math.abs(raw(p, 'sell') || 0) - Math.abs(raw(p, 'admin') || 0);
      }
      if (key === 'revPrev') {
        // Tăng trưởng của TTM so với năm Y (như file gốc); của năm y so với năm y−1.
        return p === 'L' ? val('rev', String(Y)) : val('rev', String(Number(p) - 1));
      }
      return raw(p, key);
    };

    const periods = years.map(String);
    // Kỳ L chỉ thêm khi có ít nhất TTM hoặc số quý cân đối; tiêu chí cần chỉ tiêu nào mà kỳ L thiếu thì tự bỏ qua.
    if (ttmEnd != null || bsEnd != null) periods.push('L');
    return {
      periods: periods,
      get: get,
      flags: flags,
      ttmEnd: ttmEnd == null ? null : qFromIndex(ttmEnd),
      bsEnd: bsQ,
      // Số gần nhất: kỳ L nếu có, không thì năm Y.
      latest: function (key) {
        const l = periods.indexOf('L') >= 0 ? get('L', key) : null;
        return l != null ? l : get(String(Y), key);
      },
    };
  }

  function ratioAt(id, P, p) {
    const nd = RATIO[id](function (k) { return P.get(p, k); });
    const n = nd[0], d = nd[1];
    if (n == null || d == null || !(d > 0)) return null;
    return { n: n, d: d, v: id === 'revG' ? n / d - 1 : n / d };
  }

  // Chấm điểm. companies: kết quả parseTable (đã gộp). opts:
  //   prices: { [mã]: giá nghìn đồng } — thiếu thì tiêu chí định giá 0 điểm;
  //   macro (0–10), ivFactor (hệ số giá trị nội tại), weights, excludeSectors, periodRatio.
  // Trả về { rows: [...] xếp theo tổng điểm giảm dần, industries: {...}, period, excluded: [...] }.
  function score(companies, opts) {
    opts = opts || {};
    const W = opts.weights || {};
    const macro = opts.macro == null ? 7 : opts.macro;
    const ivFactor = opts.ivFactor == null ? 30 : opts.ivFactor;
    const prices = opts.prices || {};
    const excl = (opts.excludeSectors || []).map(fold);

    const per = detectPeriods(companies, opts.periodRatio);
    if (per.year == null) throw new Error('File không có số liệu năm nào (cần doanh thu hoặc tổng tài sản theo năm).');

    // Lọc mã: bỏ ngành loại trừ (ngân hàng, bảo hiểm…) và mã không có doanh thu kỳ nào (quỹ ETF, công ty chứng khoán).
    const excluded = [];
    const list = [];
    companies.forEach(function (c) {
      if (excl.indexOf(fold(c.sector)) >= 0) { excluded.push({ symbol: c.symbol, reason: 'sector' }); return; }
      if (!c.sector) { excluded.push({ symbol: c.symbol, reason: 'noSector' }); return; }
      const P = prepare(c, per);
      const hasRev = P.periods.some((p) => P.get(p, 'rev') != null && P.get(p, 'rev') !== 0);
      if (!hasRev) { excluded.push({ symbol: c.symbol, reason: 'noData' }); return; }
      list.push({ c: c, P: P });
    });

    // Giá trị của mã cho từng tiêu chí.
    list.forEach(function (it) {
      const P = it.P, c = it.c;
      const x = {};
      ['rev', 'ta', 'ni'].forEach(function (k) { x[k] = mean(P.periods.map((p) => P.get(p, k))); });
      Object.keys(RATIO).forEach(function (id) {
        x[id] = mean(P.periods.map(function (p) { const r = ratioAt(id, P, p); return r ? r.v : null; }));
      });
      // Không có chi phí lãi vay kỳ nào (nhưng có LN gộp) → không vay nợ.
      it.noDebt = x.intc == null && P.periods.every((p) => !P.get(p, 'int')) && P.periods.some((p) => P.get(p, 'gp') != null);
      // Định giá theo giá hiện tại.
      const price = prices[c.symbol];
      const pVnd = price > 0 ? price * 1000 : null;
      const sh = c.shares > 0 ? c.shares : null;
      const niL = P.latest('ni'), eqL = P.latest('eq');
      it.price = price > 0 ? price : null;
      it.cap = pVnd && sh ? pVnd * sh : null;
      it.niL = niL; it.eqL = eqL; it.revL = P.latest('rev');
      x.pe = it.cap && niL > 0 ? it.cap / niL : null;
      x.pb = it.cap && eqL > 0 ? it.cap / eqL : null;
      const eps = sh && niL != null ? niL / sh : null;
      const bvps = sh && eqL != null ? eqL / sh : null;
      it.eps = eps; it.bvps = bvps;
      it.iv = eps > 0 && bvps > 0 ? Math.sqrt(ivFactor * eps * bvps) : null; // đồng/cổ phiếu
      x.iv = pVnd;
      it.x = x;
    });

    // Mốc ngành.
    const bySector = {};
    list.forEach(function (it) { (bySector[it.c.sector] || (bySector[it.c.sector] = [])).push(it); });
    const allPeriods = [String(per.year - 3), String(per.year - 2), String(per.year - 1), String(per.year), 'L'];
    const marketRev = list.reduce((s, it) => s + (it.revL > 0 ? it.revL : 0), 0);
    const industries = {};
    Object.keys(bySector).forEach(function (name) {
      const items = bySector[name];
      const b = {};
      ['rev', 'ta', 'ni'].forEach(function (k) { b[k] = mean(items.map((it) => it.x[k])); });
      Object.keys(RATIO).forEach(function (id) {
        b[id] = mean(allPeriods.map(function (p) {
          let n = 0, d = 0, cnt = 0;
          items.forEach(function (it) {
            if (it.P.periods.indexOf(p) < 0) return;
            const r = ratioAt(id, it.P, p);
            if (r) { n += r.n; d += r.d; cnt++; }
          });
          if (!cnt || !(d > 0)) return null;
          return id === 'revG' ? n / d - 1 : n / d;
        }));
      });
      // P/E, P/B ngành = Σ vốn hóa / Σ LNST (hoặc VCSH) của các mã có lãi (VCSH dương) và có giá.
      let cap1 = 0, ni1 = 0, cap2 = 0, eq2 = 0;
      items.forEach(function (it) {
        if (!it.cap) return;
        if (it.niL > 0) { cap1 += it.cap; ni1 += it.niL; }
        if (it.eqL > 0) { cap2 += it.cap; eq2 += it.eqL; }
      });
      b.pe = ni1 > 0 ? cap1 / ni1 : null;
      b.pb = eq2 > 0 ? cap2 / eq2 : null;
      const revSum = items.reduce((s, it) => s + (it.revL > 0 ? it.revL : 0), 0);
      b.revSum = revSum;
      b.share = marketRev > 0 ? revSum / marketRev : null;
      b.count = items.length;
      industries[name] = b;
    });

    // Điểm.
    const totalW = CRITERIA.reduce((s, cr) => s + (W[cr.id] || 0), 0) + (W.macro || 0);
    const rows = list.map(function (it) {
      const b = industries[it.c.sector];
      const x = it.x;
      const m = {}; // id → { x, base, mark }
      const put = function (id, xv, base, mark) { m[id] = { x: xv, base: base, mark: mark }; };
      const revShare = b.revSum > 0 && it.revL != null ? it.revL / b.revSum : null;
      put('indShare', b.share, 0.05, stepMark(b.share, 0.025, 0.005));
      put('revShare', revShare, 0.2, stepMark(revShare, 0.1, 0.02));
      put('indRevG', b.revG, 0.1, stepMark(b.revG, 0.05, 0.01));
      put('indRoe', b.roe, 0.2, stepMark(b.roe, 0.1, 0.02));
      put('indRoa', b.roa, 0.1, stepMark(b.roa, 0.05, 0.01));
      put('cr', x.cr, 1, stepMark(x.cr, 0.5, 0.1));
      put('qr', x.qr, 0.5, stepMark(x.qr, 0.25, 0.05));
      CRITERIA.forEach(function (cr) {
        if (cr.kind === 'size' || cr.kind === 'ratio') put(cr.id, x[cr.id], b[cr.id], relMark(x[cr.id], b[cr.id], cr.dir));
      });
      if (it.noDebt) m.intc.mark = 10;
      // Định giá: mã lỗ / VCSH âm → 0 điểm (không để P/E âm thành "rẻ").
      put('pe', x.pe, b.pe, x.pe == null ? null : relMark(x.pe, b.pe, -1));
      put('pb', x.pb, b.pb, x.pb == null ? null : relMark(x.pb, b.pb, -1));
      put('iv', x.iv, it.iv, it.iv ? relMark(x.iv, it.iv, -1) : null);

      let sum = (W.macro || 0) * macro, missing = 0;
      const groups = {};
      GROUPS.forEach(function (g) { groups[g.id] = { s: 0, w: 0 }; });
      CRITERIA.forEach(function (cr) {
        const w = W[cr.id] || 0;
        const mk = m[cr.id].mark;
        if (mk == null) missing++;
        const v = mk == null ? 0 : mk;
        sum += w * v;
        groups[cr.group].s += w * v;
        groups[cr.group].w += w;
      });
      const g = {};
      GROUPS.forEach(function (gr) { g[gr.id] = groups[gr.id].w ? groups[gr.id].s / groups[gr.id].w : null; });
      const flags = Object.assign({}, it.P.flags);
      if (!it.price) flags.noPrice = true;
      if (!(it.c.shares > 0)) flags.noShares = true;
      return {
        symbol: it.c.symbol, name: it.c.name, exchange: it.c.exchange, sector: it.c.sector,
        total: totalW ? (sum / totalW) * 10 : 0,
        groups: g, marks: m, missing: missing, flags: flags,
        price: it.price, iv: it.iv, pe: x.pe, pb: x.pb, cap: it.cap, eps: it.eps, bvps: it.bvps,
        ttmEnd: it.P.ttmEnd, bsEnd: it.P.bsEnd,
      };
    });

    rows.sort((a, b) => b.total - a.total || a.symbol.localeCompare(b.symbol));
    rows.forEach(function (r, i) { r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1; });
    // Hạng trong ngành.
    const seen = {};
    rows.forEach(function (r) {
      const s = seen[r.sector] || (seen[r.sector] = { n: 0, last: null, rank: 0 });
      s.n++;
      if (s.last !== r.total) s.rank = s.n;
      s.last = r.total;
      r.sectorRank = s.rank;
      r.sectorCount = industries[r.sector].count;
    });
    return { rows: rows, industries: industries, period: per, excluded: excluded };
  }

  VST.powerrank = {
    FIELDS: FIELDS,
    GROUPS: GROUPS,
    CRITERIA: CRITERIA,
    parseTable: parseTable,
    mergeCompanies: mergeCompanies,
    detectPeriods: detectPeriods,
    score: score,
    quarterLabel: quarterLabel,
    // Dùng cho kiểm thử.
    _: { fold: fold, metricName: metricName, parsePeriod: parsePeriod, toNumber: toNumber, relMark: relMark, stepMark: stepMark, prepare: prepare },
  };
})();
