// Đồng hồ phiên giao dịch cổ phiếu HOSE (giờ VN) cho thanh trạng thái thị trường dưới cùng khung (js/market-bar.js).
// Hàm thuần, không DOM, không mạng — chạy được trong Node. Nghỉ thứ Bảy, Chủ nhật và ngày lễ (ước tính theo luật, xem holidays()).
//   holidays(năm) → { 'YYYY-MM-DD': tên } — Tết Dương lịch 1/1, Tết Nguyên đán (ngày cuối năm âm lịch → mùng 4, 5 ngày, rơi cuối tuần thì bù),
//                 Giỗ Tổ 10/3 âm lịch, 30/4, 1/5, Quốc khánh 2/9 (+ 1/9), Ngày Văn hóa Việt Nam 24/11 (từ 2026); lễ rơi vào thứ Bảy / Chủ nhật thì nghỉ bù ngày làm việc kế tiếp.
//                 Lịch âm tính theo thuật toán Hồ Ngọc Đức (múi giờ +7). Lịch nghỉ thật do Bộ LĐ-TB-XH / Sở GDCK công bố hằng năm có thể khác:
//                 sửa bằng VST.config.marketHolidays = { add: ['YYYY-MM-DD', …], remove: [...] } (nạp config.js trước thanh trạng thái).
//   isTradingDay(ms) → true nếu ngày (giờ VN) có giao dịch.
//   phase(ms)   → { id, label, live, next: { label, at } } — id: pre | ato | open | lunch | atc | pt | closed;
//                 next.at = thời điểm (ms) chuyển sang giai đoạn kế tiếp, next.label = tên giai đoạn đó.
//   countdown(ms) → 'n ngày h:mm:ss' / 'h:mm:ss' / 'mm:ss' (ms còn lại, âm coi như 0).
//   vnTime(ms)  → 'HH:MM:SS' giờ VN.
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600000;
  function pad(n) { return String(n).padStart(2, '0'); }

  // Các mốc trong ngày giao dịch (phút từ 0:00 giờ VN).
  const STEPS = [
    { from: 0, id: 'pre', label: 'Chưa mở cửa' },
    { from: 9 * 60, id: 'ato', label: 'Phiên mở cửa ATO' },
    { from: 9 * 60 + 15, id: 'open', label: 'Khớp lệnh liên tục' },
    { from: 11 * 60 + 30, id: 'lunch', label: 'Nghỉ trưa' },
    { from: 13 * 60, id: 'open', label: 'Khớp lệnh liên tục' },
    { from: 14 * 60 + 30, id: 'atc', label: 'Phiên đóng cửa ATC' },
    { from: 14 * 60 + 45, id: 'pt', label: 'Giao dịch thỏa thuận' },
    { from: 15 * 60, id: 'closed', label: 'Đã đóng cửa' },
  ];
  const NEXT_LABEL = { ato: 'ATO', open: 'khớp lệnh', lunch: 'nghỉ trưa', atc: 'ATC', pt: 'thỏa thuận', closed: 'đóng cửa' };

  function isWeekday(dayStart) { const d = new Date(dayStart).getUTCDay(); return d >= 1 && d <= 5; }


  // --- Lịch âm Việt Nam (Hồ Ngọc Đức, https://www.informatik.uni-leipzig.de/~duc/amlich/) ---
  const PI = Math.PI;
  function jdFromDate(dd, mm, yy) {
    const a = Math.floor((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
    return dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  }
  function newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
    let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return Jd1 + C1 - deltat;
  }
  function sunLongitude(jdn) {
    const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L -= PI * 2 * Math.floor(L / (PI * 2));
    return L;
  }
  const TZ = 7;
  function newMoonDay(k) { return Math.floor(newMoon(k) + 0.5 + TZ / 24); }
  function sunLongDay(day) { return Math.floor(sunLongitude(day - 0.5 - TZ / 24) / PI * 6); }
  function lunarMonth11(yy) {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = Math.floor(off / 29.530588853);
    let nm = newMoonDay(k);
    if (sunLongDay(nm) >= 9) nm = newMoonDay(k - 1);
    return nm;
  }
  function leapOffset(a11) {
    const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last, i = 1, arc = sunLongDay(newMoonDay(k + i));
    do { last = arc; i++; arc = sunLongDay(newMoonDay(k + i)); } while (arc !== last && i < 14);
    return i - 1;
  }
  // Ngày âm (không nhuận) → số ngày Julius.
  function lunarToJd(ld, lm, ly) {
    let a11, b11;
    if (lm < 11) { a11 = lunarMonth11(ly - 1); b11 = lunarMonth11(ly); } else { a11 = lunarMonth11(ly); b11 = lunarMonth11(ly + 1); }
    const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    let off = lm - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) { const lo = leapOffset(a11); let lmLeap = lo - 2; if (lmLeap < 0) lmLeap += 12; if (off >= lo) off += 1; }
    return newMoonDay(k + off) + ld - 1;
  }
  // Số ngày Julius → ms 0:00 UTC của ngày dương lịch đó (dùng làm khóa ngày).
  function jdToMs(jd) { return (jd - 2440588) * 86400000; }
  function key(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }

  const cache = {};
  function holidays(year) {
    if (cache[year]) return cache[year];
    const out = {};
    const add = function (ms, name, shift) {
      let d = ms;
      if (shift) { while (out[key(d)] || !isWeekday(d)) d += 86400000; }
      if (isWeekday(d) && !out[key(d)]) out[key(d)] = name;
    };
    const fixed = function (m, d, name) { add(Date.UTC(year, m - 1, d), name, true); };
    fixed(1, 1, 'Tết Dương lịch');
    // Tết: ngày cuối năm âm lịch trước → mùng 4 (5 ngày theo Bộ luật Lao động 2019).
    const tet = jdToMs(lunarToJd(1, 1, year));
    for (let i = -1; i <= 3; i++) add(tet + i * 86400000, 'Tết Nguyên đán', true);
    add(jdToMs(lunarToJd(10, 3, year)), 'Giỗ Tổ Hùng Vương', true);
    fixed(4, 30, 'Giải phóng miền Nam');
    fixed(5, 1, 'Quốc tế Lao động');
    fixed(9, 2, 'Quốc khánh');
    // Quốc khánh nghỉ 2 ngày (2/9 và 1/9 hoặc 3/9 do Chính phủ chọn): ước tính lấy ngày nối với cuối tuần nếu có, không thì 1/9.
    const qk = new Date(Date.UTC(year, 8, 2)).getUTCDay();
    add(Date.UTC(year, 8, qk === 4 ? 3 : 1), 'Quốc khánh', true);
    // Ngày Văn hóa Việt Nam 24/11: nghỉ hưởng lương hằng năm từ 2026 (HOSE, HNX nghỉ giao dịch 24/11/2026).
    if (year >= 2026) fixed(11, 24, 'Ngày Văn hóa Việt Nam');
    const cfg = (VST.config && VST.config.marketHolidays) || {};
    (cfg.add || []).forEach(function (s) { if (String(s).slice(0, 4) === String(year)) out[String(s).slice(0, 10)] = String(s).slice(11) || 'Nghỉ lễ'; }); // 'YYYY-MM-DD Tên ngày lễ'
    (cfg.remove || []).forEach(function (s) { delete out[s]; });
    cache[year] = out;
    return out;
  }
  function holidayName(dayStart) { return holidays(new Date(dayStart).getUTCFullYear())[key(dayStart)] || null; }
  function isTradingDay(ms) { const d0 = dayStartVn(ms); return isWeekday(d0) && !holidayName(d0); }

  // Đầu ngày (0:00 giờ VN) của ms, theo trục giờ VN (ms + 7 giờ).
  function dayStartVn(ms) { const v = ms + VN; return v - (((v % 86400000) + 86400000) % 86400000); }

  // Ngày giao dịch kế tiếp sau ngày (theo trục giờ VN) d0, trả đầu ngày.
  function nextTradingDay(d0) {
    let d = d0 + 86400000;
    while (!isWeekday(d) || holidayName(d)) d += 86400000;
    return d;
  }

  function phase(ms) {
    const d0 = dayStartVn(ms);
    const min = (ms + VN - d0) / 60000;
    const hol = isWeekday(d0) ? holidayName(d0) : null;
    if (!isWeekday(d0) || hol) {
      const nd = nextTradingDay(d0);
      return { id: 'closed', label: hol ? 'Nghỉ lễ ' + hol : 'Nghỉ cuối tuần', holiday: hol, live: false, next: { label: 'mở cửa', at: nd + 9 * 3600000 - VN } };
    }
    let i = STEPS.length - 1;
    while (i > 0 && min < STEPS[i].from) i--;
    const s = STEPS[i];
    let next;
    if (s.id === 'closed') next = { label: 'mở cửa', at: nextTradingDay(d0) + 9 * 3600000 - VN };
    else if (s.id === 'pre') next = { label: 'mở cửa', at: d0 + STEPS[1].from * 60000 - VN };
    else next = { label: NEXT_LABEL[STEPS[i + 1].id], at: d0 + STEPS[i + 1].from * 60000 - VN };
    return { id: s.id, label: s.label, live: s.id === 'ato' || s.id === 'open' || s.id === 'atc', next: next };
  }

  function countdown(ms) {
    const t = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
    // Quá 1 ngày (nghỉ lễ, cuối tuần) ghi số ngày, tránh "70:59:49".
    if (h >= 24) return Math.floor(h / 24) + ' ngày ' + (h % 24) + ':' + pad(m) + ':' + pad(s);
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }

  function vnTime(ms) {
    const d = new Date(ms + VN);
    return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
  }

  VST.marketClock = { phase: phase, countdown: countdown, vnTime: vnTime, holidays: holidays, isTradingDay: isTradingDay,
    _: { lunarToJd: lunarToJd, jdToMs: jdToMs, key: key } };
})(typeof window !== 'undefined' ? window : globalThis);
