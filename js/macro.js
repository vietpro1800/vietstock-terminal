// Tab Vĩ mô: hàm thuần đọc và xử lý số liệu vĩ mô thế giới (lịch kinh tế, lãi suất, GDP, CPI, tỷ giá, tin).
// Không DOM, không mạng — chạy được trong Node (kiểm thử: node tests/macro.test.js). Lấy dữ liệu: VST.MacroSource trong data.js.
(function (root) {
  const VST = root.VST = root.VST || {};
  const DAY = 86400000;
  const VN_OFFSET = 7 * 3600000;

  // ---------- Quốc gia ----------
  // cur: mã tiền tệ trong lịch Forex Factory; imf: mã IMF DataMapper; wb: mã World Bank; bis: mã BIS (lãi suất điều hành).
  const COUNTRIES = [
    { id: 'US', cur: 'USD', name: 'Mỹ', imf: 'USA', wb: 'USA', bis: 'US', bank: 'Fed' },
    { id: 'CN', cur: 'CNY', name: 'Trung Quốc', imf: 'CHN', wb: 'CHN', bis: 'CN', bank: 'PBoC' },
    { id: 'EU', cur: 'EUR', name: 'Khu vực Euro', imf: 'EURO', wb: 'EMU', bis: 'XM', bank: 'ECB' },
    { id: 'JP', cur: 'JPY', name: 'Nhật Bản', imf: 'JPN', wb: 'JPN', bis: 'JP', bank: 'BoJ' },
    { id: 'KR', cur: 'KRW', name: 'Hàn Quốc', imf: 'KOR', wb: 'KOR', bis: 'KR', bank: 'BoK' },
    { id: 'GB', cur: 'GBP', name: 'Anh', imf: 'GBR', wb: 'GBR', bis: 'GB', bank: 'BoE' },
    { id: 'IN', cur: 'INR', name: 'Ấn Độ', imf: 'IND', wb: 'IND', bis: 'IN', bank: 'RBI' },
    { id: 'VN', cur: 'VND', name: 'Việt Nam', imf: 'VNM', wb: 'VNM', bis: null, bank: 'NHNN' },
    { id: 'AU', cur: 'AUD', name: 'Úc', imf: 'AUS', wb: 'AUS', bis: 'AU', bank: 'RBA', calOnly: true },
    { id: 'CA', cur: 'CAD', name: 'Canada', imf: 'CAN', wb: 'CAN', bis: 'CA', bank: 'BoC', calOnly: true },
    { id: 'CH', cur: 'CHF', name: 'Thụy Sĩ', imf: 'CHE', wb: 'CHE', bis: 'CH', bank: 'SNB', calOnly: true },
    { id: 'NZ', cur: 'NZD', name: 'New Zealand', imf: 'NZL', wb: 'NZL', bis: 'NZ', bank: 'RBNZ', calOnly: true },
  ];
  const BY_CUR = {};
  const BY_ID = {};
  COUNTRIES.forEach(function (c) { BY_CUR[c.cur] = c; BY_ID[c.id] = c; });

  // Nhóm nút lọc quốc gia của lịch (OTHER = Úc, Canada, Thụy Sĩ, New Zealand, khác).
  const CAL_GROUPS = [
    { id: 'US', label: 'Mỹ', curs: ['USD'] },
    { id: 'CN', label: 'Trung Quốc', curs: ['CNY'] },
    { id: 'EU', label: 'EU', curs: ['EUR'] },
    { id: 'JP', label: 'Nhật', curs: ['JPY'] },
    { id: 'GB', label: 'Anh', curs: ['GBP'] },
    { id: 'OTHER', label: 'Khác', curs: null },
  ];

  function groupOf(cur) {
    for (let i = 0; i < CAL_GROUPS.length; i++) if (CAL_GROUPS[i].curs && CAL_GROUPS[i].curs.indexOf(cur) >= 0) return CAL_GROUPS[i].id;
    return 'OTHER';
  }

  // ---------- Số và định dạng ----------
  // "0.3%", "215K", "-1.2B", "<0.25%", "3.75|4.00%" → { v, unit, raw }. Không đọc được → null.
  function parseNum(s) {
    const raw = String(s == null ? '' : s).trim();
    if (!raw) return null;
    const m = raw.replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*([%KMBT]?)/i);
    if (!m) return null;
    const v = parseFloat(m[1]);
    return isFinite(v) ? { v: v, unit: m[2].toUpperCase(), raw: raw } : null;
  }

  // Số thực tế so với dự báo: 1 = cao hơn, -1 = thấp hơn, 0 = bằng, null = thiếu số. inverse: chỉ tiêu "càng thấp càng tốt".
  // Màu theo quy ước lịch kinh tế: tốt cho đồng tiền nước đó = xanh, xấu = đỏ.
  function surprise(actual, forecast, inverse) {
    const a = parseNum(actual), f = parseNum(forecast);
    if (!a || !f) return null;
    const d = a.v - f.v;
    if (Math.abs(d) < 1e-9) return 0;
    const s = d > 0 ? 1 : -1;
    return inverse ? -s : s;
  }

  // Chỉ tiêu mà số cao hơn là xấu (thất nghiệp, đơn xin trợ cấp thất nghiệp, thâm hụt).
  function isInverse(title) {
    return /unemployment|jobless|claims|deficit|bankruptc/i.test(String(title || ''));
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Ngày giờ VN của mốc ms UTC.
  function vnParts(ms) {
    const d = new Date(ms + VN_OFFSET);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay() };
  }
  function vnDayKey(ms) { const p = vnParts(ms); return p.y + '-' + pad(p.m) + '-' + pad(p.d); }
  function vnTime(ms) { const p = vnParts(ms); return pad(p.h) + ':' + pad(p.mi); }
  const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  function vnDayLabel(ms) { const p = vnParts(ms); return WEEKDAYS[p.wd] + ', ' + pad(p.d) + '/' + pad(p.m) + '/' + p.y; }

  // Đếm ngược: ms → "2 ngày 03:04:05" | "03:04:05".
  function countdown(ms) {
    if (!(ms > 0)) return '00:00:00';
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
    return (d ? d + ' ngày ' : '') + pad(h) + ':' + pad(mi) + ':' + pad(se);
  }

  // ---------- Lịch kinh tế (bản xuất JSON công khai của Forex Factory) ----------
  // Mỗi phần tử { title, country (mã tiền tệ), date (ISO có múi giờ), impact (High|Medium|Low|Holiday|Non-Economic), forecast, previous }.
  // → [{ id, t (ms UTC), cur, group, title, impact 0..3 (0 = nghỉ lễ / không xếp hạng), holiday, forecast, previous, actual }] theo giờ.
  const IMPACT = { high: 3, medium: 2, low: 1, holiday: 0, 'non-economic': 0 };
  function parseCalendar(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    arr.forEach(function (e, i) {
      if (!e || typeof e.title !== 'string') return;
      const t = Date.parse(e.date);
      if (!isFinite(t)) return;
      const cur = String(e.country || '').toUpperCase().slice(0, 4);
      const imp = IMPACT[String(e.impact || '').toLowerCase()];
      out.push({
        id: cur + '|' + t + '|' + e.title + '|' + i,
        t: t, cur: cur, group: groupOf(cur), title: e.title.trim().slice(0, 160),
        impact: imp === undefined ? 1 : imp, holiday: /holiday/i.test(e.impact || ''),
        forecast: String(e.forecast || '').trim().slice(0, 20), previous: String(e.previous || '').trim().slice(0, 20),
        actual: e.actual ? String(e.actual).trim().slice(0, 20) : '',
      });
    });
    out.sort(function (a, b) { return a.t - b.t || a.cur.localeCompare(b.cur); });
    return out;
  }

  // Lọc lịch. opts: { groups: ['US', …] (rỗng = tất cả), minImpact 1..3, range 'today' | 'tomorrow' | 'week', now (ms) }.
  // Ngày nghỉ lễ (impact 0) chỉ hiện khi minImpact ≤ 1.
  function filterCalendar(events, opts) {
    opts = opts || {};
    const now = opts.now || Date.now();
    const groups = opts.groups && opts.groups.length ? opts.groups : null;
    const min = opts.minImpact || 1;
    const today = vnDayKey(now), tomorrow = vnDayKey(now + DAY);
    return events.filter(function (e) {
      if (groups && groups.indexOf(e.group) < 0) return false;
      if (e.impact === 0 ? min > 1 : e.impact < min) return false;
      if (opts.range === 'today') return vnDayKey(e.t) === today;
      if (opts.range === 'tomorrow') return vnDayKey(e.t) === tomorrow;
      return true;
    });
  }

  // Gom theo ngày VN: [{ key, label, events }].
  function groupByDay(events) {
    const out = [];
    let cur = null;
    events.forEach(function (e) {
      const k = vnDayKey(e.t);
      if (!cur || cur.key !== k) { cur = { key: k, label: vnDayLabel(e.t), events: [] }; out.push(cur); }
      cur.events.push(e);
    });
    return out;
  }

  // Sự kiện kế tiếp (chưa diễn ra, không phải nghỉ lễ) trong danh sách đã lọc.
  function nextEvent(events, now) {
    now = now || Date.now();
    for (let i = 0; i < events.length; i++) if (events[i].t > now && !events[i].holiday) return events[i];
    return null;
  }

  // Tên tiếng Việt cho tiêu đề sự kiện (cụm từ hay gặp). Không khớp gì → ''.
  const TITLE_VI = [
    [/^Federal Funds Rate$/i, 'Lãi suất Fed'],
    [/^FOMC Statement$/i, 'Tuyên bố chính sách của FOMC'],
    [/^FOMC Press Conference$/i, 'Họp báo sau cuộc họp FOMC'],
    [/^FOMC Economic Projections$/i, 'Dự báo kinh tế của FOMC'],
    [/^FOMC Meeting Minutes$/i, 'Biên bản họp FOMC'],
    [/^Main Refinancing Rate$/i, 'Lãi suất tái cấp vốn ECB'],
    [/^Monetary Policy Statement$/i, 'Tuyên bố chính sách tiền tệ'],
    [/^ECB Press Conference$/i, 'Họp báo ECB'],
    [/^BOJ Policy Rate$/i, 'Lãi suất BoJ'],
    [/^Official Bank Rate$/i, 'Lãi suất BoE'],
    [/^Cash Rate$/i, 'Lãi suất RBA'],
    [/^Official Cash Rate$/i, 'Lãi suất RBNZ'],
    [/^Overnight Rate$/i, 'Lãi suất BoC'],
    [/^SNB Policy Rate$/i, 'Lãi suất SNB'],
    [/^Non-Farm Employment Change$/i, 'Việc làm phi nông nghiệp (NFP)'],
    [/^Unemployment Rate$/i, 'Tỷ lệ thất nghiệp'],
    [/^Unemployment Claims$/i, 'Đơn xin trợ cấp thất nghiệp'],
    [/^Average Hourly Earnings m\/m$/i, 'Thu nhập bình quân theo giờ (so tháng trước)'],
    [/^Core CPI m\/m$/i, 'CPI lõi (so tháng trước)'],
    [/^Core CPI y\/y$/i, 'CPI lõi (so cùng kỳ)'],
    [/^CPI m\/m$/i, 'CPI (so tháng trước)'],
    [/^CPI y\/y$/i, 'CPI (so cùng kỳ)'],
    [/^CPI q\/q$/i, 'CPI (so quý trước)'],
    [/^PPI m\/m$/i, 'PPI (so tháng trước)'],
    [/^PPI y\/y$/i, 'PPI (so cùng kỳ)'],
    [/^Core PPI m\/m$/i, 'PPI lõi (so tháng trước)'],
    [/^Core PCE Price Index m\/m$/i, 'Chỉ số giá PCE lõi (so tháng trước)'],
    [/^Retail Sales m\/m$/i, 'Doanh số bán lẻ (so tháng trước)'],
    [/^Retail Sales y\/y$/i, 'Doanh số bán lẻ (so cùng kỳ)'],
    [/^Core Retail Sales m\/m$/i, 'Doanh số bán lẻ lõi (so tháng trước)'],
    [/^(Advance|Prelim|Final) GDP q\/q$/i, 'GDP quý (so quý trước, năm hóa)'],
    [/^GDP q\/q$/i, 'GDP (so quý trước)'],
    [/^GDP y\/y$/i, 'GDP (so cùng kỳ)'],
    [/^GDP m\/m$/i, 'GDP (so tháng trước)'],
    [/^ISM Manufacturing PMI$/i, 'PMI sản xuất ISM'],
    [/^ISM Services PMI$/i, 'PMI dịch vụ ISM'],
    [/Manufacturing PMI$/i, 'PMI sản xuất'],
    [/Services PMI$/i, 'PMI dịch vụ'],
    [/^Trade Balance$/i, 'Cán cân thương mại'],
    [/^Industrial Production m\/m$/i, 'Sản xuất công nghiệp (so tháng trước)'],
    [/^Industrial Production y\/y$/i, 'Sản xuất công nghiệp (so cùng kỳ)'],
    [/^Prelim UoM Consumer Sentiment$/i, 'Niềm tin tiêu dùng ĐH Michigan (sơ bộ)'],
    [/^CB Consumer Confidence$/i, 'Niềm tin tiêu dùng (Conference Board)'],
    [/^JOLTS Job Openings$/i, 'Số việc làm trống JOLTS'],
    [/^ADP Non-Farm Employment Change$/i, 'Việc làm ADP'],
    [/^Building Permits$/i, 'Giấy phép xây dựng'],
    [/^Housing Starts$/i, 'Nhà khởi công'],
    [/^Existing Home Sales$/i, 'Doanh số nhà cũ'],
    [/^New Home Sales$/i, 'Doanh số nhà mới'],
    [/^Crude Oil Inventories$/i, 'Tồn kho dầu thô Mỹ'],
    [/^Durable Goods Orders m\/m$/i, 'Đơn hàng lâu bền (so tháng trước)'],
    [/^Bank Holiday$/i, 'Nghỉ lễ ngân hàng'],
    [/^Treasury Currency Report$/i, 'Báo cáo tiền tệ của Bộ Tài chính Mỹ'],
    [/^New Loans$/i, 'Tín dụng mới (Trung Quốc)'],
    [/^M2 Money Supply y\/y$/i, 'Cung tiền M2 (so cùng kỳ)'],
  ];
  function viTitle(title) {
    let t = String(title || '').trim();
    let prefix = '';
    const g = t.match(/^(German|French|Italian|Spanish) (.+)$/i);
    if (g) {
      prefix = { german: 'Đức: ', french: 'Pháp: ', italian: 'Ý: ', spanish: 'Tây Ban Nha: ' }[g[1].toLowerCase()];
      t = g[2];
    }
    // "Prelim CPI m/m", "Flash Services PMI": bỏ chữ chỉ bản số liệu rồi tra lại, ghi chú (sơ bộ) / (chính thức).
    // GDP Mỹ (Advance/Prelim/Final GDP q/q) có tên riêng trong bảng.
    const q = t.match(/^(Prelim|Flash|Advance|Final|Revised) (.+)$/i);
    if (q && !/^GDP q\/q$/i.test(q[2])) {
      const h2 = matchTitle(q[2]);
      if (h2) return prefix + h2 + (/final|revised/i.test(q[1]) ? ' (chính thức)' : ' (sơ bộ)');
    }
    const hit = matchTitle(t);
    if (hit) return prefix + hit;
    if (/ Speaks$/i.test(t)) return prefix + t.replace(/ Speaks$/i, '') + ' phát biểu';
    return prefix ? prefix + t : '';
  }
  function matchTitle(t) {
    for (let i = 0; i < TITLE_VI.length; i++) {
      if (TITLE_VI[i][1] && TITLE_VI[i][0].test(t)) return TITLE_VI[i][1];
    }
    return '';
  }

  // ---------- Chuỗi số liệu ----------
  // Một chuỗi = [[ms UTC, giá trị], …] cũ → mới.

  // FRED fredgraph.csv: "observation_date,ID\n2025-01-02,4.57\n2025-01-03,\n" (ô trống / "." = thiếu).
  function parseFredCsv(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (!lines.length || !/^(observation_date|DATE)\s*,/i.test(lines[0])) return [];
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const p = lines[i].split(',');
      if (p.length < 2) continue;
      const t = Date.parse(p[0] + 'T00:00:00Z');
      const v = parseFloat(p[1]);
      if (isFinite(t) && isFinite(v) && p[1].trim() !== '.') out.push([t, v]);
    }
    return out;
  }

  // CSV có ngoặc kép ("a, b" là một ô) → mảng dòng, mỗi dòng mảng ô.
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.length > 1 || (r[0] || '').trim(); });
  }

  function periodMs(p) {
    p = String(p || '').trim();
    let m = p.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    m = p.match(/^(\d{4})-(\d{2})$/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, 1);
    m = p.match(/^(\d{4})-?Q([1-4])$/i);
    if (m) return Date.UTC(+m[1], (+m[2] - 1) * 3, 1);
    m = p.match(/^(\d{4})$/);
    if (m) return Date.UTC(+m[1], 0, 1);
    return NaN;
  }

  // BIS WS_CBPOL (CSV): cột REF_AREA, TIME_PERIOD, OBS_VALUE → { 'US': [[ms, %], …], … }.
  function parseBisCsv(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) return {};
    const h = rows[0].map(function (x) { return x.trim().toUpperCase(); });
    const iA = h.indexOf('REF_AREA'), iT = h.indexOf('TIME_PERIOD'), iV = h.indexOf('OBS_VALUE');
    if (iA < 0 || iT < 0 || iV < 0) return {};
    const out = {};
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const t = periodMs(r[iT]), v = parseFloat(r[iV]);
      if (!r[iA] || !isFinite(t) || !isFinite(v)) continue;
      (out[r[iA].trim()] = out[r[iA].trim()] || []).push([t, v]);
    }
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a[0] - b[0]; }); });
    return out;
  }

  // IMF DataMapper: { values: { IND: { USA: { '2024': 2.8, … } } } } → { USA: [[ms 1/1, giá trị], …] } (chỉ mã cần).
  function parseImf(json, ind, codes) {
    const v = json && json.values && json.values[ind];
    const out = {};
    if (!v) return out;
    (codes || Object.keys(v)).forEach(function (c) {
      const o = v[c];
      if (!o) return;
      out[c] = Object.keys(o).map(function (y) { return [Date.UTC(+y, 0, 1), +o[y]]; })
        .filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); })
        .sort(function (a, b) { return a[0] - b[0]; });
    });
    return out;
  }

  // World Bank v2: [meta, [{ countryiso3code, date: '2024', value }]] → { VNM: [[ms 1/1, giá trị], …] }.
  function parseWb(json) {
    const out = {};
    if (!Array.isArray(json) || !Array.isArray(json[1])) return out;
    json[1].forEach(function (r) {
      if (!r || r.value == null) return;
      const c = r.countryiso3code || (r.country && r.country.id);
      const t = periodMs(r.date);
      if (!c || !isFinite(t) || !isFinite(+r.value)) return;
      (out[c] = out[c] || []).push([t, +r.value]);
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a[0] - b[0]; }); });
    return out;
  }

  // Vietcombank XML: <DateTime>12/12/2026 12:09:00 PM</DateTime><Exrate CurrencyCode="USD" Buy="25,840.00" Transfer=… Sell=…/>
  // → { time (ms, giờ VN), rates: { USD: { buy, transfer, sell } } }. Ô "-" = không có.
  function parseVcb(xml) {
    xml = String(xml || '');
    const out = { time: NaN, rates: {} };
    const dm = xml.match(/<DateTime>\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?\s*<\/DateTime>/i);
    if (dm) {
      let h = +dm[4];
      if (dm[7]) { const pm = /pm/i.test(dm[7]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
      out.time = Date.UTC(+dm[3], +dm[1] - 1, +dm[2], h, +dm[5], +(dm[6] || 0)) - VN_OFFSET;
    }
    const re = /<Exrate\s([^>]*)\/?>/gi;
    let m;
    const num = function (s) { const v = parseFloat(String(s || '').replace(/,/g, '')); return isFinite(v) && v > 0 ? v : null; };
    const attr = function (a, k) { const x = a.match(new RegExp('\\b' + k + '="([^"]*)"', 'i')); return x ? x[1] : ''; };
    while ((m = re.exec(xml))) {
      const code = attr(m[1], 'CurrencyCode').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) continue;
      out.rates[code] = { buy: num(attr(m[1], 'Buy')), transfer: num(attr(m[1], 'Transfer')), sell: num(attr(m[1], 'Sell')) };
    }
    return out;
  }

  // Bảng tỷ giá Vietcombank cho khối "Thị trường tài chính Việt Nam": các mã trong codes theo thứ tự, bỏ mã không có;
  // spread = (bán − mua chuyển khoản) / bán × 100 (%), lấy mua tiền mặt nếu không có mua chuyển khoản.
  const VCB_CODES = ['USD', 'EUR', 'JPY', 'CNY', 'GBP', 'AUD', 'SGD', 'KRW', 'THB', 'CHF', 'CAD', 'HKD'];
  const CCY_NAMES = { USD: 'Đô la Mỹ', EUR: 'Euro', JPY: 'Yên Nhật', CNY: 'Nhân dân tệ', GBP: 'Bảng Anh', AUD: 'Đô la Úc', SGD: 'Đô la Singapore',
    KRW: 'Won Hàn Quốc', THB: 'Baht Thái', CHF: 'Franc Thụy Sĩ', CAD: 'Đô la Canada', HKD: 'Đô la Hồng Kông' };
  function vcbRows(v, codes) {
    const rates = (v && v.rates) || {};
    return (codes || VCB_CODES).filter(function (c) { return rates[c] && rates[c].sell > 0; }).map(function (c) {
      const r = rates[c];
      const b = r.transfer || r.buy;
      return { code: c, name: CCY_NAMES[c] || c, buy: r.buy, transfer: r.transfer, sell: r.sell,
        spread: b > 0 ? (r.sell - b) / r.sell * 100 : null };
    });
  }

  // ---------- DXY ----------
  // Công thức ICE: DXY = 50,14348112 × EURUSD^-0,576 × USDJPY^0,136 × GBPUSD^-0,119 × USDCAD^0,091 × USDSEK^0,042 × USDCHF^0,036.
  // r = tỷ giá theo USD (1 USD = r[EUR] EUR …) như Frankfurter/ECB trả về → EURUSD = 1/r.EUR, GBPUSD = 1/r.GBP.
  function dxy(r) {
    if (!r) return null;
    const need = ['EUR', 'JPY', 'GBP', 'CAD', 'SEK', 'CHF'];
    for (let i = 0; i < need.length; i++) if (!(r[need[i]] > 0)) return null;
    return 50.14348112 * Math.pow(1 / r.EUR, -0.576) * Math.pow(r.JPY, 0.136) * Math.pow(1 / r.GBP, -0.119) *
      Math.pow(r.CAD, 0.091) * Math.pow(r.SEK, 0.042) * Math.pow(r.CHF, 0.036);
  }

  // Frankfurter (latest hoặc chuỗi thời gian) → [[ms, DXY], …].
  function dxySeries(json) {
    if (!json || !json.rates) return [];
    if (json.date && typeof json.rates.EUR === 'number') {
      const v = dxy(json.rates);
      return v ? [[periodMs(json.date), v]] : [];
    }
    return Object.keys(json.rates).sort().map(function (d) { return [periodMs(d), dxy(json.rates[d])]; })
      .filter(function (p) { return isFinite(p[0]) && p[1]; });
  }

  // ---------- Biến đổi chuỗi ----------
  // mom: % so kỳ trước, yoy: % so cùng kỳ (12 kỳ tháng / 4 kỳ quý theo ngày), diff: chênh lệch kỳ trước, level: giữ nguyên.
  // Chuỗi tháng / quý thiếu một kỳ (vd. CPI Mỹ tháng 10/2025 không công bố): bỏ điểm mom / diff ngay sau chỗ trống, không so 2 tháng.
  function transform(series, tf) {
    if (!series || !series.length || !tf || tf === 'level') return (series || []).slice();
    const out = [];
    if (tf === 'mom' || tf === 'diff') {
      const steps = [];
      for (let i = 1; i < series.length; i++) steps.push(series[i][0] - series[i - 1][0]);
      const usual = steps.slice().sort(function (x, y) { return x - y; })[Math.floor(steps.length / 2)] || 0;
      const maxGap = usual > 20 * 86400000 ? usual * 1.5 : Infinity; // chỉ xét chuỗi tháng trở lên
      for (let i = 1; i < series.length; i++) {
        if (series[i][0] - series[i - 1][0] > maxGap) continue;
        const a = series[i - 1][1], b = series[i][1];
        out.push([series[i][0], tf === 'diff' ? b - a : (a ? (b / a - 1) * 100 : NaN)]);
      }
    } else if (tf === 'yoy') {
      const idx = {};
      series.forEach(function (p) { const d = new Date(p[0]); idx[d.getUTCFullYear() * 12 + d.getUTCMonth()] = p[1]; });
      series.forEach(function (p) {
        const d = new Date(p[0]);
        const prev = idx[(d.getUTCFullYear() - 1) * 12 + d.getUTCMonth()];
        if (prev) out.push([p[0], (p[1] / prev - 1) * 100]);
      });
    }
    return out.filter(function (p) { return isFinite(p[1]); });
  }

  function last(series) { return series && series.length ? series[series.length - 1] : null; }

  // Giá trị cuối và thay đổi so với điểm trước: { t, v, prev, chg, pct }.
  function latest(series) {
    if (!series || !series.length) return null;
    const a = series[series.length - 1];
    const b = series.length > 1 ? series[series.length - 2] : null;
    return { t: a[0], v: a[1], prev: b ? b[1] : null, chg: b ? a[1] - b[1] : null, pct: b && b[1] ? (a[1] / b[1] - 1) * 100 : null };
  }

  // Chuỗi cắt từ mốc from (ms).
  function since(series, from) { return (series || []).filter(function (p) { return p[0] >= from; }); }

  // Nhãn kỳ: freq 'D' → 11/12/2026, 'M' → T11/2026, 'Q' → Q3/2026, 'A' → 2026.
  function periodLabel(t, freq) {
    const d = new Date(t);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    if (freq === 'A') return String(y);
    if (freq === 'Q') return 'Q' + (Math.floor((m - 1) / 3) + 1) + '/' + y;
    if (freq === 'M') return 'T' + m + '/' + y;
    return pad(d.getUTCDate()) + '/' + pad(m) + '/' + y;
  }

  // ---------- Số thực tế cho lịch (Mỹ, từ FRED) ----------
  // Bản xuất lịch không có cột "thực tế" → sau giờ công bố, các chỉ tiêu Mỹ chính lấy từ chuỗi FRED tương ứng.
  // ref: kỳ số liệu so với ngày công bố — 'month1' = tháng trước, 'quarter' = quý đã kết thúc gần nhất,
  // 'week' = tuần kết thúc thứ Bảy trước đó, 'after' = quan sát đầu tiên sau ngày công bố (lãi suất Fed).
  const US_ACTUALS = [
    { re: /^CPI m\/m$/i, id: 'CPIAUCSL', tf: 'mom', ref: 'month1', dp: 1, unit: '%' },
    { re: /^CPI y\/y$/i, id: 'CPIAUCNS', tf: 'yoy', ref: 'month1', dp: 1, unit: '%' },
    { re: /^Core CPI m\/m$/i, id: 'CPILFESL', tf: 'mom', ref: 'month1', dp: 1, unit: '%' },
    { re: /^Core CPI y\/y$/i, id: 'CPILFENS', tf: 'yoy', ref: 'month1', dp: 1, unit: '%' },
    { re: /^PPI m\/m$/i, id: 'PPIFIS', tf: 'mom', ref: 'month1', dp: 1, unit: '%' },
    { re: /^Core PCE Price Index m\/m$/i, id: 'PCEPILFE', tf: 'mom', ref: 'month1', dp: 1, unit: '%' },
    { re: /^Unemployment Rate$/i, id: 'UNRATE', tf: 'level', ref: 'month1', dp: 1, unit: '%' },
    { re: /^Non-Farm Employment Change$/i, id: 'PAYEMS', tf: 'diff', ref: 'month1', dp: 0, unit: 'K' },
    { re: /^Retail Sales m\/m$/i, id: 'RSAFS', tf: 'mom', ref: 'month1', dp: 1, unit: '%' },
    { re: /^(Advance|Prelim|Final) GDP q\/q$/i, id: 'A191RL1Q225SBEA', tf: 'level', ref: 'quarter', dp: 1, unit: '%' },
    { re: /^Unemployment Claims$/i, id: 'ICSA', tf: 'level', ref: 'week', dp: 0, unit: 'K', scale: 0.001 },
    { re: /^Federal Funds Rate$/i, id: 'DFEDTARU', tf: 'level', ref: 'after', dp: 2, unit: '%' },
  ];
  function usActualSpec(e) {
    if (!e || e.cur !== 'USD') return null;
    for (let i = 0; i < US_ACTUALS.length; i++) if (US_ACTUALS[i].re.test(e.title)) return US_ACTUALS[i];
    return null;
  }

  // Số thực tế của sự kiện e từ chuỗi FRED gốc raw (chưa biến đổi). Chưa tới giờ / chưa có kỳ → ''.
  function usActual(e, raw, now) {
    const spec = usActualSpec(e);
    if (!spec || !raw || !raw.length || (now || Date.now()) < e.t) return '';
    const s = transform(raw, spec.tf);
    const d = new Date(e.t - 5 * 3600000); // ngày theo giờ New York (xấp xỉ)
    let hit = null;
    if (spec.ref === 'month1') {
      const want = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
      hit = s.find(function (p) { return p[0] === want; });
    } else if (spec.ref === 'quarter') {
      const q = Math.floor(d.getUTCMonth() / 3);
      const want = Date.UTC(d.getUTCFullYear(), (q - 1) * 3, 1);
      hit = s.find(function (p) { return p[0] === want; });
    } else if (spec.ref === 'week') {
      const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      const cands = s.filter(function (p) { return p[0] <= day0 - 4 * DAY && p[0] >= day0 - 12 * DAY; });
      hit = cands.length ? cands[cands.length - 1] : null;
    } else if (spec.ref === 'after') {
      const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      hit = s.find(function (p) { return p[0] > day0; }) || null;
    }
    if (!hit) return '';
    const v = hit[1] * (spec.scale || 1);
    return v.toFixed(spec.dp) + spec.unit;
  }

  // ---------- Chuỗi lịch sử cho sự kiện lịch ----------
  // Mỹ: chuỗi FRED tháng/quý (10 năm). Nước khác: IMF năm (GDP, lạm phát, thất nghiệp) hoặc BIS (lãi suất điều hành).
  // → { kind: 'fred', id, tf, freq } | { kind: 'imf', ind, code } | { kind: 'bis', area } | null.
  function historyFor(e) {
    if (!e) return null;
    const spec = usActualSpec(e);
    if (spec) {
      return { kind: 'fred', id: spec.id, tf: spec.tf, freq: spec.ref === 'quarter' ? 'Q' : spec.ref === 'week' ? 'W' : spec.ref === 'after' ? 'D' : 'M',
        scale: spec.scale || 1, unit: spec.unit };
    }
    const c = BY_CUR[e.cur];
    if (!c) return null;
    const t = e.title;
    if (/(^|\s)(rate|cash rate|policy rate|refinancing rate|bank rate|overnight rate|lpr)\b/i.test(t) && !/unemployment|participation|growth|exchange/i.test(t)) {
      return c.bis ? { kind: 'bis', area: c.bis } : null;
    }
    if (/\bCPI\b|inflation|price index/i.test(t) && !/PPI|import|export|house|PCE/i.test(t)) return { kind: 'imf', ind: 'PCPIPCH', code: c.imf };
    if (/\bGDP\b/i.test(t)) return { kind: 'imf', ind: 'NGDP_RPCH', code: c.imf };
    if (/unemployment rate/i.test(t)) return { kind: 'imf', ind: 'LUR', code: c.imf };
    return null;
  }

  // ---------- Bảng số liệu vĩ mô theo quốc gia ----------
  // Mỗi cột: nguồn và cách đọc. PMI (S&P Global / ISM) không có nguồn miễn phí → để trống có ghi chú.
  const INDICATORS = [
    { id: 'rate', label: 'Lãi suất điều hành', unit: '%', src: 'bis', freq: 'M',
      note: 'BIS, cuối tháng. Việt Nam: BIS không có, chưa có nguồn miễn phí cho lãi suất NHNN.' },
    { id: 'gdp', label: 'Tăng trưởng GDP', unit: '%', src: 'imf', ind: 'NGDP_RPCH', freq: 'A', note: 'IMF WEO, % so năm trước.' },
    { id: 'cpi', label: 'Lạm phát CPI', unit: '%', src: 'imf', ind: 'PCPIPCH', freq: 'A',
      note: 'IMF WEO, CPI bình quân năm. Mỹ: CPI tháng so cùng kỳ từ FRED.' },
    { id: 'unemp', label: 'Thất nghiệp', unit: '%', src: 'imf', ind: 'LUR', freq: 'A', note: 'IMF WEO, % lực lượng lao động. Mỹ: tháng từ FRED.' },
    { id: 'pmi', label: 'PMI sản xuất', unit: '', src: null, freq: null,
      note: 'Chưa có nguồn miễn phí (PMI thuộc S&P Global và ISM, cần trả phí).' },
    { id: 'trade', label: 'Cán cân TM (% GDP)', unit: '%', src: 'wb', ind: 'NE.RSB.GNFS.ZS', freq: 'A',
      note: 'World Bank, xuất khẩu trừ nhập khẩu hàng hóa và dịch vụ, % GDP.' },
    { id: 'debt', label: 'Nợ công (% GDP)', unit: '%', src: 'imf', ind: 'GGXWDG_NGDP', freq: 'A', note: 'IMF WEO, nợ gộp chính phủ, % GDP.' },
  ];
  const TABLE_COUNTRIES = ['US', 'CN', 'EU', 'JP', 'KR', 'GB', 'IN', 'VN'];

  // Ô của bảng: chuỗi năm IMF có cả dự báo → lấy năm gần nhất ≤ năm trước (đã có số), kèm dự báo năm nay nếu có.
  // → { v, t, freq, est (true = ước tính/dự báo), next: { t, v } | null }.
  function annualCell(series, now) {
    if (!series || !series.length) return null;
    const y = new Date(now || Date.now()).getUTCFullYear();
    const cut = Date.UTC(y - 1, 0, 1);
    let cur = null, next = null;
    series.forEach(function (p) {
      if (p[0] <= cut) cur = p;
      else if (!next && p[0] === Date.UTC(y, 0, 1)) next = p;
    });
    if (!cur) return null;
    return { v: cur[1], t: cur[0], freq: 'A', next: next ? { t: next[0], v: next[1] } : null };
  }

  function seriesCell(series, freq) {
    const l = last(series);
    return l ? { v: l[1], t: l[0], freq: freq, next: null } : null;
  }

  // ---------- Tin vĩ mô ----------
  const TOPICS = [
    { id: 'fed', label: 'Fed', re: /\b(Fed|FOMC|Powell|Federal Reserve)\b|Cục Dự trữ Liên bang/i },
    { id: 'ecb', label: 'NHTW khác', re: /\b(ECB|Lagarde|BOJ|BoJ|Bank of Japan|Bank of England|BoE|PBOC|PBoC|People's Bank of China|RBA|SNB)\b|ngân hàng trung ương/i },
    { id: 'sbv', label: 'NHNN', re: /NHNN|Ngân hàng Nhà nước|State Bank of Vietnam/i },
    { id: 'inflation', label: 'Lạm phát', re: /inflation|\bCPI\b|\bPCE\b|\bPPI\b|lạm phát|giá tiêu dùng/i },
    { id: 'rates', label: 'Lãi suất', re: /interest rate|rate cut|rate hike|\byields?\b|treasur|bond|lãi suất|trái phiếu|lợi suất/i },
    { id: 'fx', label: 'Tỷ giá', re: /\bdollar\b|\bUSD\b|\byen\b|\byuan\b|\beuro\b|\bDXY\b|currenc|tỷ giá|đồng bạc xanh|ngoại tệ/i },
    { id: 'growth', label: 'Tăng trưởng', re: /\bGDP\b|growth|recession|\bPMI\b|\bjobs?\b|payroll|unemployment|tăng trưởng|suy thoái|việc làm|thất nghiệp/i },
    { id: 'tariff', label: 'Thuế quan', re: /tariff|trade war|trade deal|sanction|thuế quan|thuế đối ứng|thương chiến|cấm vận/i },
    { id: 'oil', label: 'Dầu', re: /\boil\b|crude|Brent|\bWTI\b|OPEC|giá dầu|dầu thô|xăng dầu/i },
    { id: 'gold', label: 'Vàng', re: /\bgold\b|giá vàng|vàng thế giới|vàng miếng/i },
    { id: 'china', label: 'Trung Quốc', re: /\bChina\b|Chinese|Beijing|Trung Quốc|Bắc Kinh/i },
  ];

  // Số tiền trong bài ("35 triệu euro", "308 USD", "$2 billion") không phải tin tỷ giá.
  const AMOUNT = /[$€¥£]\s?\d[\d.,]*\s*(tỷ|tỉ|triệu|nghìn|billion|million|trillion|bn|mn)?|\d[\d.,]*[\s-]*(tỷ|tỉ|triệu|nghìn|ngàn|billion|million|trillion|bn|mn)?\s*(USD|EUR|euros?|yên|yen|yuan|đô la|dollars?)(?![\p{L}\p{N}\/])/giu;
  // Tin nhắc Trung Quốc chỉ là tin vĩ mô khi có ngữ cảnh kinh tế.
  const ECON = /kinh tế|xuất khẩu|nhập khẩu|thương mại|\bchip|bán dẫn|đất hiếm|tín dụng|ngân hàng|bất động sản|công nghiệp|sản xuất|nhu cầu|vay nợ|econom|export|import|\btrade|semiconductor|rare.earth|stimulus|property|factory|industr|demand|\bdebt|market|invest/i;

  function topicsOf(text) {
    const s = String(text || '');
    const noAmount = s.replace(AMOUNT, ' ');
    const out = TOPICS.filter(function (t) { return t.re.test(t.id === 'fx' ? noAmount : s); }).map(function (t) { return t.id; });
    return out.length === 1 && out[0] === 'china' && !ECON.test(s) ? [] : out;
  }

  // Bài có liên quan không: tiêu đề phải thuộc một chủ đề, hoặc phần tóm tắt nhắc tới ít nhất 2 chủ đề
  // (một chữ "tăng trưởng" lẫn trong tóm tắt không đủ).
  function newsTopics(title, summary) {
    const all = topicsOf(title + ' ' + (summary || ''));
    return topicsOf(title).length || all.length >= 2 ? all : [];
  }

  // Gộp tin nhiều nguồn: bỏ trùng link/tiêu đề, gắn chủ đề (theo tiêu đề + tóm tắt), bỏ tin không có chủ đề nào
  // trừ nguồn `always` (thông cáo NHTW), mới nhất trước, tối đa max tin. items: [{ title, link, summary, time (giây), source, always }].
  function mergeNews(items, max) {
    const seen = {};
    const out = [];
    (items || []).forEach(function (it) {
      if (!it || !it.title || !/^https?:\/\//i.test(it.link || '')) return;
      const k1 = it.link.replace(/[?#].*$/, '');
      const k2 = it.title.toLowerCase().replace(/\s+/g, ' ').trim();
      if (seen[k1] || seen[k2]) return;
      seen[k1] = seen[k2] = 1;
      const topics = newsTopics(it.title, it.summary);
      if (!topics.length && !it.always) return;
      out.push({ title: it.title, link: it.link, summary: it.summary || '', time: it.time, source: it.source || '', topics: topics });
    });
    out.sort(function (a, b) { return b.time - a.time; });
    return max ? out.slice(0, max) : out;
  }

  // "5 phút trước", "3 giờ trước", "2 ngày trước". time, now: giây Unix.
  function ago(time, now) {
    const s = Math.max(0, Math.floor(now - time));
    if (s < 60) return 'vừa xong';
    if (s < 3600) return Math.floor(s / 60) + ' phút trước';
    if (s < 86400) return Math.floor(s / 3600) + ' giờ trước';
    return Math.floor(s / 86400) + ' ngày trước';
  }

  // ---------- Lịch họp NHTW ----------
  // meetings: [{ bank, at (ISO UTC), note }] → cuộc họp kế tiếp của từng NHTW (chưa qua, so với now).
  function nextMeetings(meetings, now) {
    now = now || Date.now();
    const out = {};
    (meetings || []).forEach(function (m) {
      const t = Date.parse(m.at);
      if (!isFinite(t) || t < now - 3 * 3600000) return; // còn hiện 3 giờ sau giờ công bố
      if (!out[m.bank] || t < out[m.bank].t) out[m.bank] = { bank: m.bank, t: t, note: m.note || '' };
    });
    return out;
  }

  // ---------- Kho số liệu dùng chung ----------
  // Mọi trang hỏi IMF / BIS bằng cùng một danh sách nước → kho (macro_store) chỉ có một dòng cho mỗi chỉ tiêu.
  const IMF_CODES = COUNTRIES.map(function (c) { return c.imf; });
  const BIS_AREAS = COUNTRIES.filter(function (c) { return c.bis; }).map(function (c) { return c.bis; });
  const VN_WB = { 15: ['NE.EXP.GNFS.CD', 'NE.IMP.GNFS.CD', 'BX.KLT.DINV.CD.WD', 'FS.AST.PRVT.GD.ZS', 'NY.GDP.MKTP.KD.ZG', 'PA.NUS.FCRF'],
    20: ['FR.INR.LEND', 'FR.INR.DPST', 'FR.INR.LNDP', 'FR.INR.RINR'] };

  // Các dòng trang Vĩ mô luôn cần → [{ src, params }] (không có from). supabase/schema.sql mục 11b ghi sẵn đúng danh sách này; đổi nguồn tin,
  // chỉ tiêu, nước ở đây thì chuỗi mới tự vào kho khi có người mở (macro_want), hoặc thêm vào schema.sql để có sẵn ngay (kiểm thử nhắc).
  // Chuỗi FRED của khối Hàng hóa (trùng VST.commodity.FRED, kiểm thử so hai bên).
  const CMD_FRED = ['DCOILBRENTEU', 'DCOILWTICO', 'DJFUELUSGULF', 'DDFUELUSGULF', 'DHHNGSP', 'PCU483111483111'];
  function storeSeeds(cfg) {
    const out = [{ src: 'ff', params: { week: 'this' } }, { src: 'vcb', params: {} }, { src: 'ecb', params: {} }, { src: 'vn', params: {} },
      { src: 'pink', params: {} }, { src: 'usda', params: {} }];
    const fred = ['DGS10', 'DCOILBRENTEU', 'CPIAUCNS'].concat(US_ACTUALS.map(function (a) { return a.id; }), CMD_FRED);
    fred.filter(function (id, i) { return fred.indexOf(id) === i; }).forEach(function (id) { out.push({ src: 'fred', params: { id: id } }); });
    out.push({ src: 'bis', params: { areas: BIS_AREAS.join(' ') } });
    const wbCodes = TABLE_COUNTRIES.map(function (id) { return BY_ID[id].wb; }).join(';');
    INDICATORS.forEach(function (ind) {
      if (ind.src === 'imf') out.push({ src: 'imf', params: { ind: ind.ind, c: IMF_CODES.join(',') } });
      if (ind.src === 'wb') out.push({ src: 'wb', params: { ind: ind.ind, c: wbCodes, n: '15' } });
    });
    Object.keys(VN_WB).forEach(function (n) { VN_WB[n].forEach(function (id) { out.push({ src: 'wb', params: { ind: id, c: 'VNM', n: n } }); }); });
    const seen = {};
    ((cfg && cfg.newsFeeds) || []).forEach(function (f) { if (!seen[f.url]) { seen[f.url] = 1; out.push({ src: 'rss', params: { u: f.url } }); } });
    return out;
  }

  // ---------- Hộp biểu đồ: tóm tắt, so sánh, CSV ----------
  // seriesSummary([[t, v]…]) → { last, prev, chg, pct, lastT, prevT, hi, lo, hiT, loT, n } (kỳ mới nhất so với kỳ ngay trước; null nếu rỗng).
  function seriesSummary(s) {
    const pts = (s || []).filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]); });
    if (!pts.length) return null;
    const a = pts[pts.length - 1], b = pts.length > 1 ? pts[pts.length - 2] : null;
    let hi = pts[0], lo = pts[0];
    pts.forEach(function (p) { if (p[1] > hi[1]) hi = p; if (p[1] < lo[1]) lo = p; });
    return { last: a[1], lastT: a[0], prev: b ? b[1] : null, prevT: b ? b[0] : null,
      chg: b ? a[1] - b[1] : null, pct: b && b[1] !== 0 ? (a[1] - b[1]) / Math.abs(b[1]) : null,
      hi: hi[1], hiT: hi[0], lo: lo[1], loT: lo[0], n: pts.length };
  }
  // Giá trị gần nhất tại hoặc trước thời điểm t (chuỗi tăng dần theo thời gian); null nếu t trước điểm đầu.
  function valueAt(s, t) {
    let lo = 0, hi = (s || []).length - 1, out = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid][0] <= t) { out = s[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return out;
  }
  // CSV nhiều chuỗi (BOM UTF-8, dấu phẩy): cột Kỳ + mỗi chuỗi một cột, ghép theo nhãn kỳ (khác tần suất thì ô trống).
  // list: [{ title, series, freq, unit }].
  function seriesCsv(list) {
    const cell = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = new Map();
    list.forEach(function (it, k) {
      (it.series || []).forEach(function (p) {
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return;
        const key = periodLabel(p[0], it.freq === 'A' || it.freq === 'Q' || it.freq === 'M' ? it.freq : 'D');
        let r = rows.get(key);
        if (!r) { r = { t: p[0], v: [] }; rows.set(key, r); }
        if (p[0] < r.t) r.t = p[0];
        r.v[k] = p[1];
      });
    });
    const head = ['Kỳ'].concat(list.map(function (it) { return it.title + (it.unit ? ' (' + String(it.unit).trim() + ')' : ''); }));
    const body = Array.from(rows.entries()).sort(function (a, b) { return a[1].t - b[1].t; }).map(function (e) {
      return [e[0]].concat(list.map(function (_, k) { return e[1].v[k] == null ? '' : e[1].v[k]; }));
    });
    return '\ufeff' + [head].concat(body).map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
  }

  // Sự kiện lịch → tệp lịch .ics (mở bằng Lịch Google / Outlook / iPhone). items: [{ id, t (ms), title, desc }].
  // Mỗi sự kiện dài 30 phút, nhắc trước remindMin phút (mặc định 15). Giờ ghi theo UTC nên ứng dụng lịch tự đổi sang giờ máy.
  function toIcs(items, opts) {
    opts = opts || {};
    const rem = opts.remindMin === 0 ? 0 : Math.max(1, Math.min(1440, +opts.remindMin || 15));
    const stamp = function (ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
    // Ký tự đặc biệt của iCalendar và dòng dài quá 75 byte (cắt theo ký tự, không cắt giữa chữ có dấu).
    const txt = function (v) { return String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); };
    const fold = function (line) {
      const out = []; let cur = '', n = 0;
      for (const ch of line) {
        const b = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(ch).length : unescape(encodeURIComponent(ch)).length;
        if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
        cur += ch; n += b;
      }
      out.push(cur);
      return out.join('\r\n ');
    };
    const now = stamp(opts.now != null ? opts.now : Date.now());
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ThaoChi Stock//Lich kinh te//VI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    (Array.isArray(items) ? items : []).forEach(function (e) {
      if (!e || !isFinite(e.t) || !e.title) return;
      const uid = String(e.id || e.t + e.title).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 80) + '@thaochi-stock';
      lines.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + now, 'DTSTART:' + stamp(e.t), 'DTEND:' + stamp(e.t + 30 * 60000),
        fold('SUMMARY:' + txt(e.title)));
      if (e.desc) lines.push(fold('DESCRIPTION:' + txt(e.desc)));
      if (rem) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold('DESCRIPTION:' + txt(e.title)), 'TRIGGER:-PT' + rem + 'M', 'END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  VST.macro = {
    COUNTRIES: COUNTRIES, BY_CUR: BY_CUR, BY_ID: BY_ID, CAL_GROUPS: CAL_GROUPS, INDICATORS: INDICATORS, TABLE_COUNTRIES: TABLE_COUNTRIES,
    TOPICS: TOPICS, US_ACTUALS: US_ACTUALS,
    groupOf: groupOf, parseNum: parseNum, surprise: surprise, isInverse: isInverse,
    vnDayKey: vnDayKey, vnTime: vnTime, vnDayLabel: vnDayLabel, countdown: countdown,
    parseCalendar: parseCalendar, filterCalendar: filterCalendar, groupByDay: groupByDay, nextEvent: nextEvent, viTitle: viTitle,
    parseFredCsv: parseFredCsv, parseCsv: parseCsv, parseBisCsv: parseBisCsv, parseImf: parseImf, parseWb: parseWb, parseVcb: parseVcb, vcbRows: vcbRows, VCB_CODES: VCB_CODES,
    periodMs: periodMs, dxy: dxy, dxySeries: dxySeries, transform: transform, latest: latest, since: since, periodLabel: periodLabel,
    usActualSpec: usActualSpec, usActual: usActual, historyFor: historyFor, annualCell: annualCell, seriesCell: seriesCell,
    topicsOf: topicsOf, mergeNews: mergeNews, ago: ago, nextMeetings: nextMeetings,
    seriesSummary: seriesSummary, valueAt: valueAt, seriesCsv: seriesCsv, toIcs: toIcs,
    IMF_CODES: IMF_CODES, BIS_AREAS: BIS_AREAS, storeSeeds: storeSeeds, CMD_FRED: CMD_FRED,
  };
})(typeof window !== 'undefined' ? window : globalThis);
