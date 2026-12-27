// Lần online gần nhất của từng tài khoản (bảng Supabase public.user_seen, mỗi tài khoản một dòng: trang đang xem + giờ máy chủ).
// - Khung (js/shell.js) và trang Dựng Nước (js/dn-boot.js) gọi VST.seen.start(client, trang) sau khi đăng nhập, VST.seen.page(trang) khi đổi trang:
//   ghi qua hàm touch_seen lúc mở, lúc đổi trang và mỗi phút khi tab đang hiện. Tab bị ẩn thì không ghi.
// - Chỉ giữ lần gần nhất; không lưu lịch sử, địa chỉ mạng hay thiết bị. Chỉ admin đọc được (RLS, mục 15 supabase/schema.sql).
// - Ghi lỗi (mất mạng, chưa có bảng) thì giãn dần tới 15 phút, không báo gì, web vẫn chạy bình thường.
// - Trang Quản trị (js/admin.js) dùng các hàm thuần status, summary, order.
window.VST = window.VST || {};

VST.seen = (function () {
  const BEAT_MS = 60000;       // nhịp ghi khi tab đang hiện
  const GAP_MS = 15000;        // hai lần ghi cách nhau ít nhất chừng này (máy chủ cũng bỏ qua ghi dày hơn khi trang không đổi)
  const SETTLE_MS = 2000;      // đổi trang liên tục: chờ dừng lại rồi mới ghi
  const ONLINE_MS = 150000;    // ghi trong 2,5 phút gần đây = đang online (cho phép lỡ 1 nhịp)
  const MAX_WAIT_MS = 900000;
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

  // ---------- Hàm thuần ----------
  // Trang của ứng dụng → tên hiện ở Quản trị. pages = VST.auth.PAGES.
  function pageLabel(id, pages) {
    if (!id) return '';
    if (id === 'dungnuoc') return 'Đế Chế Việt';
    const p = (pages || []).find((x) => x.id === id);
    return p ? p.label : '';
  }
  // Khoảng cách tới lần online gần nhất, làm tròn xuống: "5 phút", "2 giờ", "3 ngày".
  function ago(ms) {
    if (ms < HOUR) return Math.max(1, Math.floor(ms / MIN)) + ' phút';
    if (ms < DAY) return Math.floor(ms / HOUR) + ' giờ';
    return Math.floor(ms / DAY) + ' ngày';
  }
  const ms = (v) => (v ? Date.parse(v) : NaN);
  // Giờ gần nhất biết được từ Supabase Auth (hàm account_logins): phiên tự gia hạn khi web đang mở, hoặc lần đăng nhập. Không có → NaN.
  function loginAt(login) {
    const a = ms(login && login.active_at), b = ms(login && login.signed_in_at);
    return isFinite(a) && isFinite(b) ? Math.max(a, b) : isFinite(a) ? a : b;
  }
  // Dòng của một tài khoản (hoặc không có) → { online, text }. now = giờ lúc lấy số liệu.
  // login (tùy chọn) = dòng account_logins: dùng khi tài khoản chưa có dòng user_seen (chưa mở bản web ghi lần online).
  function status(row, now, pages, login) {
    const at = ms(row && row.seen_at);
    if (!isFinite(at)) {
      if (!login) return { online: false, known: false, text: 'Chưa có dữ liệu online' };
      const l = loginAt(login);
      if (!isFinite(l)) return { online: false, known: true, text: 'Chưa từng đăng nhập' };
      return { online: false, known: true, text: (l > ms(login.signed_in_at) + MIN ? 'Mở web ' : 'Đăng nhập ') + ago(Math.max(0, now - l)) + ' trước' };
    }
    const d = Math.max(0, now - at), page = pageLabel(row.page, pages);
    if (d < ONLINE_MS) return { online: true, known: true, text: 'Đang online' + (page ? ' · đang xem ' + page : '') };
    return { online: false, known: true, text: 'Online ' + ago(d) + ' trước' + (page ? ' · xem ' + page : '') };
  }
  // Xếp danh sách: đang online trước, rồi tới người online gần đây hơn, chưa có dữ liệu cuối cùng; bằng nhau thì giữ thứ tự cũ.
  // logins (tùy chọn): { id: dòng account_logins }, thay cho lần online khi chưa có.
  function order(rows, seen, now, logins) {
    const at = (r) => {
      const t = ms(seen[r.id] && seen[r.id].seen_at), l = loginAt(logins && logins[r.id]);
      return isFinite(t) ? (now - t < ONLINE_MS ? Infinity : t) : isFinite(l) ? l : -1;
    };
    return rows.map((r, i) => [r, i, at(r)]).sort((a, b) => (a[2] === b[2] ? a[1] - b[1] : b[2] > a[2] ? 1 : -1)).map((x) => x[0]);
  }
  // Số tài khoản đang online trong danh sách rows.
  function count(rows, seen, now) { return rows.filter((r) => status(seen[r.id], now).online).length; }

  // ---------- Ghi ----------
  let client = null, current = null, sent = null, last = 0, wait = 0, retryAt = 0, timer = 0, busy = false;

  async function beat() {
    clearTimeout(timer);
    timer = 0;
    if (!client || busy || document.hidden) return;
    const now = Date.now();
    if (now < retryAt) return;
    const left = GAP_MS - (now - last);
    if (left > 0 && left <= GAP_MS) { if (current !== sent) timer = setTimeout(beat, left); return; }
    busy = true;
    last = now;
    const page = current;
    let ok = false;
    try {
      const res = await client.rpc('touch_seen', { p_page: page });
      ok = !res.error;
    } catch (e) { ok = false; }
    busy = false;
    if (ok) {
      sent = page;
      wait = 0;
      retryAt = 0;
      if (current !== sent) later();
    } else {
      wait = Math.min(MAX_WAIT_MS, wait ? wait * 2 : 2 * BEAT_MS);
      retryAt = Date.now() + wait;
    }
  }
  function later() {
    clearTimeout(timer);
    timer = setTimeout(beat, SETTLE_MS);
  }
  function page(id) {
    if (id === current) return;
    current = id || null;
    if (client) later();
  }
  function start(c, id) {
    if (client || !c) return;
    client = c;
    if (id) current = id;
    later();
    setInterval(beat, BEAT_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) beat(); });
  }

  return { start: start, page: page, status: status, order: order, count: count, ago: ago, pageLabel: pageLabel, BEAT_MS: BEAT_MS, ONLINE_MS: ONLINE_MS };
})();
