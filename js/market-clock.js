// Đồng hồ phiên giao dịch cổ phiếu HOSE (giờ VN) cho thanh trạng thái thị trường dưới cùng khung (js/market-bar.js).
// Hàm thuần, không DOM, không mạng — chạy được trong Node. Không tính ngày lễ (chỉ thứ Bảy, Chủ nhật nghỉ).
//   phase(ms)   → { id, label, live, next: { label, at } } — id: pre | ato | open | lunch | atc | pt | closed;
//                 next.at = thời điểm (ms) chuyển sang giai đoạn kế tiếp, next.label = tên giai đoạn đó.
//   countdown(ms) → 'h:mm:ss' / 'mm:ss' (ms còn lại, âm coi như 0).
//   vnTime(ms)  → 'HH:MM:SS' giờ VN.
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600000;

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

  // Đầu ngày (0:00 giờ VN) của ms, theo trục giờ VN (ms + 7 giờ).
  function dayStartVn(ms) { const v = ms + VN; return v - (((v % 86400000) + 86400000) % 86400000); }

  // Ngày giao dịch kế tiếp sau ngày (theo trục giờ VN) d0, trả đầu ngày.
  function nextTradingDay(d0) {
    let d = d0 + 86400000;
    while (!isWeekday(d)) d += 86400000;
    return d;
  }

  function phase(ms) {
    const d0 = dayStartVn(ms);
    const min = (ms + VN - d0) / 60000;
    if (!isWeekday(d0)) {
      const nd = nextTradingDay(d0);
      return { id: 'closed', label: 'Nghỉ cuối tuần', live: false, next: { label: 'mở cửa', at: nd + 9 * 3600000 - VN } };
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

  function pad(n) { return String(n).padStart(2, '0'); }

  function countdown(ms) {
    const t = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }

  function vnTime(ms) {
    const d = new Date(ms + VN);
    return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
  }

  VST.marketClock = { phase: phase, countdown: countdown, vnTime: vnTime };
})(typeof window !== 'undefined' ? window : globalThis);
