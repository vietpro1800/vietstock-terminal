// Chép danh mục theo dõi, ghi chú mã, cảnh báo giá, chiến lược và bộ lọc đã lưu của TÀI KHOẢN QUẢN TRỊ lên bảng Supabase public.user_prefs
// (mục 21 supabase/schema.sql) để Jarvis đọc được qua máy chủ MCP Thảo Chi (công cụ cua_toi, chỉ đọc).
// - Một chiều: máy này → tài khoản. Không bao giờ tải về, không sửa gì trên máy; localStorage vẫn là bản gốc như trước.
// - Mỗi máy (trình duyệt) một bộ riêng theo mã ngẫu nhiên, vì điện thoại và máy tính đang giữ hai danh sách khác nhau.
// - Tài khoản thường không gửi gì (start chỉ chạy khi role = admin; hàm prefs_put cũng tự kiểm). Nhật ký lệnh ('vst.journal.*') không bao giờ gửi.
// - Chỉ gửi phần vừa đổi: khi trang con ghi localStorage (sự kiện storage), mỗi 2 phút khi tab đang hiện, và lúc rời tab. Lỗi thì giãn dần tới 15 phút.
// Hàm thuần: collect(get) → { key: nội dung | null }, changed(cur, sent) → { rows, sent }.
window.VST = window.VST || {};

VST.mySync = (function () {
  const META = 'vst.mysync.v1', FN = 'prefs_put';
  const SETTLE_MS = 6000, GAP_MS = 20000, BEAT_MS = 120000, MAX_WAIT_MS = 900000, MAX_BYTES = 180000;

  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
  const arr = (x) => (Array.isArray(x) ? x : null);
  // Các trường có giá trị; không có trường nào → null (xóa dòng trên máy chủ).
  function keep(o) {
    const r = {}; let n = 0;
    Object.keys(o).forEach((k) => { if (o[k] != null) { r[k] = o[k]; n++; } });
    return n ? r : null;
  }

  // Đọc localStorage (get(khóa) → chuỗi | null) thành các phần gọn. Phần nào thêm ở đây thì thêm chỗ đọc ở supabase/functions/vst-mcp/own.js.
  function collect(get) {
    const js = (k) => { try { return JSON.parse(get(k)); } catch (e) { return null; } };
    const at = (k, f) => { const o = obj(js(k)); return o ? arr(o[f]) : null; };
    const alerts = (k) => arr(js(k));
    const watch = obj(js('vst.quant.watch.v1')), told = {};
    if (watch) Object.keys(watch).forEach((id) => { const x = watch[id]; if (x) told[id] = { day: x.day !== false, live: !!x.live }; });
    const pr = obj(js('vst.powerrank.v2')) || {}, coin = obj(js('vst.crypto.scan.v1')), fm = obj(js('vst.crypto.fmwatch.v1'));
    return {
      theo_doi: keep({ vn: at('vst.board.v1', 'list'), tu: obj(js('vst.board.since.v1')), my: at('vst.us.v1', 'watch'), fx: at('vst.forex.v1', 'watch'), coin: at('vst.crypto.v1', 'watch'), cw: at('vst.warrants.v1', 'watch') }),
      ghi_chu: obj(js('vst.symnotes.v1')),
      canh_bao: keep({ vn: alerts('vst.pricealerts.v1'), chi_bao: alerts('vst.studyalerts.v1'), my: alerts('vst.us.alerts.v1'), fx: alerts('vst.forex.alerts.v1'), coin: alerts('vst.crypto.alerts.v1'), cw: alerts('vst.warrants.alerts.v1') }),
      thong_bao: at('vst.alertlog.v1', 'items'),
      chien_luoc: keep({ vn: alerts('vst.quant.saved.v1'), my: alerts('vst.quant.us.saved.v1'), fx: alerts('vst.quant.fx.saved.v1'), coin: alerts('vst.quant.cr.saved.v1'), bao: Object.keys(told).length ? told : null }),
      bo_loc: keep({ vn: alerts('vst.scan.saved.v1'), my: alerts('vst.scan.us.saved.v1'), fx: alerts('vst.scan.fx.saved.v1'), coin: coin ? keep({ filters: obj(coin.filters), code: coin.code || null }) : null, coin_bao: fm && fm.on ? { code: fm.code || '' } : null,
        mau_hinh: alerts('vst.patterns.v1.sets'), xep_hang: at('vst.powerrank.filters.v1', 'saved') }),
      xep_hang: keep({ macro: pr.macro, ivFactor: obj(pr.ivFactor), valuation: obj(pr.valuation), dcf: obj(js('vst.powerrank.dcf.v1')) }),
    };
  }

  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return s.length + '.' + h.toString(36); }
  // cur = collect(); sent = { key: dấu vân tay bản đã gửi } → phần cần gửi. Phần trống mà chưa từng gửi thì bỏ qua. Phần quá lớn không gửi.
  function changed(cur, sent) {
    const rows = {}, next = Object.assign({}, sent);
    Object.keys(cur).forEach((k) => {
      const v = cur[k];
      if (v == null) { if (next[k]) { rows[k] = null; delete next[k]; } return; }
      const s = JSON.stringify(v), h = hash(s);
      if (s.length > MAX_BYTES || next[k] === h) return;
      rows[k] = v; next[k] = h;
    });
    return { rows: rows, sent: next };
  }

  // ---------- Gửi ----------
  let client = null, user = '', timer = 0, last = 0, wait = 0, retryAt = 0, busy = false;
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  function meta() {
    let m = null; try { m = JSON.parse(read(META)); } catch (e) { m = null; }
    if (!m || !/^[a-z0-9]{12}$/.test(m.dev || '')) { let d = ''; const r = new Uint8Array(12); crypto.getRandomValues(r); r.forEach((x) => { d += 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]; }); m = { dev: d, user: user, sent: {} }; }
    if (m.user !== user) { m.user = user; m.sent = {}; }
    if (!obj(m.sent)) m.sent = {};
    return m;
  }
  const label = () => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'Điện thoại' : 'Máy tính');

  async function push() {
    clearTimeout(timer); timer = 0;
    if (!client || busy) return;
    const now = Date.now();
    if (now < retryAt) return;
    const left = GAP_MS - (now - last);
    if (left > 0 && left <= GAP_MS) { timer = setTimeout(push, left); return; }
    const m = meta(), c = changed(collect(read), m.sent);
    if (!Object.keys(c.rows).length) return;
    busy = true; last = now;
    try {
      const r = await client.rpc(FN, { p_device: m.dev, p_label: label(), p_rows: c.rows });
      if (r && r.error) throw r.error;
      m.sent = c.sent; wait = 0;
      try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) { /* bỏ qua */ }
    } catch (e) { wait = Math.min(MAX_WAIT_MS, wait ? wait * 2 : 60000); retryAt = Date.now() + wait; }
    busy = false;
  }
  function soon() { if (client && !timer) timer = setTimeout(push, SETTLE_MS); }

  // ctx = kết quả VST.auth.guard() của khung. Chỉ tài khoản quản trị mới gửi.
  function start(c, profile) {
    if (client || !c || !profile || profile.role !== 'admin' || !profile.id) return false;
    client = c; user = profile.id;
    window.addEventListener('storage', (e) => { if (e.key && e.key !== META && /^vst\./.test(e.key)) soon(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) push(); });
    setInterval(() => { if (!document.hidden) push(); }, BEAT_MS);
    soon();
    return true;
  }

  return { collect: collect, changed: changed, start: start, push: push, META: META };
})();
