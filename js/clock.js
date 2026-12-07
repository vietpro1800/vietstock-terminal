// Đồng hồ chuẩn cho cả web: máy người dùng có thể chạy sai giờ (vd. nhanh 15 phút) → giờ phiên giao dịch, "Đang giao dịch",
// Radar, Dòng tiền, đồng hồ biểu đồ… đều sai. Nạp trong <head> mọi trang, ngay sau theme.js, TRƯỚC mọi script khác:
// thay window.Date bằng lớp con cộng thêm độ lệch (giờ máy chủ − giờ máy) cho Date.now() và new Date() không tham số,
// nên mọi code (cả thư viện biểu đồ) tự dùng giờ đúng. new Date(x) có tham số giữ nguyên.
// Độ lệch lưu localStorage 'vst.clock.v1' = { offset (ms), at } (khung và trang con dùng chung, áp ngay khi nạp trang);
// đo lại bằng VST.ClockSource (js/data.js, tiêu đề HTTP Date của máy chủ web) qua VST.clock.sync() — khung gọi sau khi vào web.
// Lệch dưới THRESHOLD_MS coi như đúng giờ (tiêu đề Date chỉ chính xác tới giây).
// VST.clock = { offset(), set(offset), sync(source), apply(raw, server, rtt) hàm thuần tính độ lệch, THRESHOLD_MS }.
(function () {
  const VST = window.VST = window.VST || {};
  const KEY = 'vst.clock.v1';
  const THRESHOLD_MS = 2000;
  const RealDate = window.Date.__real || window.Date;
  let offset = 0;

  function read() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      return o && isFinite(o.offset) ? o.offset : 0;
    } catch (e) { return 0; }
  }
  function norm(v) { return isFinite(v) && Math.abs(v) >= THRESHOLD_MS ? Math.round(v) : 0; }
  offset = norm(read());

  if (!window.Date.__real) {
    // Lớp con giữ nguyên mọi hàm của Date (UTC, parse, prototype, instanceof Date đều đúng).
    class SyncDate extends RealDate {
      constructor() {
        if (arguments.length) super(...arguments);
        else super(RealDate.now() + offset);
      }
      static now() { return RealDate.now() + offset; }
    }
    // Date() gọi như hàm (không new) trả chuỗi giờ hiện tại.
    const DateFn = new Proxy(SyncDate, {
      apply: function () { return new SyncDate().toString(); },
    });
    Object.defineProperty(SyncDate, '__real', { value: RealDate });
    window.Date = DateFn;
  }

  // Hàm thuần: độ lệch (ms) từ giờ máy lúc gửi/nhận (raw: { sent, received }, ms theo giờ máy) và giờ máy chủ (ms,
  // tiêu đề Date làm tròn xuống giây → cộng 500 ms). Giờ máy chủ ứng với điểm giữa của lượt gọi.
  function apply(raw, server) {
    if (!raw || !isFinite(server) || !(raw.received >= raw.sent)) return null;
    return server + 500 - (raw.sent + raw.received) / 2;
  }

  function set(v) {
    offset = norm(v);
    try { localStorage.setItem(KEY, JSON.stringify({ offset: offset, at: RealDate.now() })); } catch (e) { /* bỏ qua */ }
    return offset;
  }

  // Đo lại độ lệch (source = VST.ClockSource). Lỗi mạng → giữ độ lệch cũ.
  async function sync(source) {
    try {
      const r = await source.measure();
      const v = apply(r, r.server);
      if (v != null) set(v);
    } catch (e) { /* giữ độ lệch cũ */ }
    return offset;
  }

  // Khung đo lại → trang con (iframe) nhận sự kiện storage và đổi theo.
  window.addEventListener('storage', function (e) { if (e.key === KEY) offset = norm(read()); });

  VST.clock = {
    THRESHOLD_MS: THRESHOLD_MS,
    offset: function () { return offset; },
    realNow: function () { return RealDate.now(); },
    set: set,
    sync: sync,
    apply: apply,
  };
})();
