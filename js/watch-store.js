// Danh mục theo dõi chung: một danh sách cho "Danh mục của tôi" ở Bảng giá và "Danh mục theo dõi" ở Đồ thị kỹ thuật
// (cùng ngăn nổi, menu chuột phải, Lọc mã…). Lưu localStorage 'vst.board.v1' = { list }.
// Lần đầu chạy trên máy: gộp danh mục cũ của Bảng giá (vst.priceboard.v1 → watchlist) vào sau danh mục Đồ thị kỹ thuật,
// giữ đủ mã của cả hai, rồi đánh dấu đã gộp (vst.watch.merged.v1) để không gộp lại mã người dùng đã xóa.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const KEY = 'vst.board.v1', OLD_KEY = 'vst.priceboard.v1', FLAG = 'vst.watch.merged.v1';
  const MAX = 100, RE = /^[A-Z0-9]{2,10}$/;

  function parse(raw) { try { return JSON.parse(raw); } catch (e) { return null; } }

  // Mã viết hoa, hợp lệ, không trùng, giữ thứ tự (không cắt độ dài). Hàm thuần.
  function norm(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (s) {
      const v = String(s || '').trim().toUpperCase();
      if (RE.test(v) && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  }

  // Danh mục Đồ thị kỹ thuật trước, mã chỉ có ở Bảng giá nối sau. Hàm thuần.
  function merge(main, old) {
    const out = norm(main);
    norm(old).forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    return out.slice(0, MAX);
  }

  // Gộp một lần. defaults = danh mục mặc định của Đồ thị kỹ thuật khi chưa từng lưu. Trả danh sách đã gộp hoặc null nếu đã gộp trước đó.
  function migrate(store, defaults) {
    if (!store) return null;
    try {
      if (store.getItem(FLAG) === '1') return null;
      const b = parse(store.getItem(KEY)), o = parse(store.getItem(OLD_KEY));
      const base = b && Array.isArray(b.list) ? b.list : (defaults || []);
      const old = o && Array.isArray(o.watchlist) ? o.watchlist : [];
      const list = merge(base, old);
      if ((b && Array.isArray(b.list)) || old.length) store.setItem(KEY, JSON.stringify({ list: list }));
      store.setItem(FLAG, '1');
      return list;
    } catch (e) { return null; } // chế độ ẩn danh / bị chặn lưu trữ
  }

  function defaults() { return (VST.config && VST.config.boardSymbols) || []; }

  function list() {
    let v = null;
    try { v = parse(localStorage.getItem(KEY)); } catch (e) { v = null; }
    return (v && Array.isArray(v.list) ? norm(v.list) : norm(defaults())).slice(0, MAX);
  }

  function save(l) {
    try { localStorage.setItem(KEY, JSON.stringify({ list: norm(l).slice(0, MAX) })); } catch (e) { /* bỏ qua */ }
    since();
  }

  // Mã của thị trường Việt Nam (cổ phiếu 3 sàn, chỉ số, phái sinh, chứng quyền, ETF); bỏ Forex, coin, CK Mỹ. Hàm thuần.
  function isVn(s, info) {
    if (/^(VNINDEX|VN30|HNX|HNX30|HNXINDEX|UPCOM|UPCOMINDEX|VN100)$/.test(s) || /^VN30F/.test(s)) return true;
    if (/^C[A-Z]{3}\d{4}$/.test(s) || /^(E1VF|FUE)[A-Z0-9]+$/.test(s)) return true;
    return info ? !!info[s] : /^[A-Z0-9]{3}$/.test(s);
  }
  function vnOnly(l, info) { return norm(l).filter(function (s) { return isVn(s, info); }); }

  // Ô thêm mã nhận cả danh sách dán vào ("HPG, FPT; VNM" hoặc mỗi mã một dòng). Trả mảng mục đã tách, hoặc null nếu là một mục
  // (một mã, hay tên công ty "hoa phat" có dấu cách). isCode(mục) báo mục là mã đã biết: khi chỉ tách bằng dấu cách,
  // mọi mục phải là mã đã biết thì mới coi là danh sách. Hàm thuần.
  function split(text, isCode) {
    const t = String(text || '').trim();
    if (!t) return null;
    if (/[,;\n\t|]/.test(t)) {
      const parts = t.split(/[,;\n\t|]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      return parts.length > 1 ? parts : null;
    }
    const words = t.split(/\s+/);
    if (words.length < 2 || !isCode) return null;
    return words.every(function (w) { return isCode(w); }) ? words : null;
  }

  // Thêm nhiều mã lên đầu theo thứ tự đưa vào (mã đã có giữ chỗ cũ). Danh mục đầy thì không thêm nữa (không đẩy mã cũ
  // ở cuối ra ngoài). Trả { list, added, full: số mã chưa thêm được vì đã đủ MAX }. Hàm thuần.
  function addFront(l, syms) {
    const base = norm(l), fresh = [];
    norm(syms).forEach(function (s) { if (base.indexOf(s) < 0) fresh.push(s); });
    const added = fresh.slice(0, Math.max(0, MAX - base.length));
    return { list: added.concat(base), added: added, full: fresh.length - added.length };
  }
  // Còn chỗ thêm một mã không (danh mục chưa đủ MAX).
  function hasRoom(l) { return norm(l).length < MAX; }

  migrate((function () { try { return window.localStorage; } catch (e) { return null; } })(), defaults());

  // Ngày bắt đầu theo dõi từng mã: { MÃ: ms } ('vst.board.since.v1'). Đối chiếu với danh mục mỗi lần đọc: mã mới có thì ghi lúc
  // này, mã đã bỏ thì xóa. Lần đầu chạy trên máy, các mã đang có ghi 0 (không rõ ngày) để không báo sai "theo dõi từ hôm nay". Hàm thuần.
  const SINCE_KEY = 'vst.board.since.v1';
  function reconcile(map, l, now) {
    const first = !map || typeof map !== 'object', out = {};
    let changed = first;
    norm(l).forEach(function (s) {
      if (!first && Object.prototype.hasOwnProperty.call(map, s)) out[s] = +map[s] || 0;
      else { out[s] = first ? 0 : now; changed = true; }
    });
    if (!first && Object.keys(map).some(function (s) { return !Object.prototype.hasOwnProperty.call(out, s); })) changed = true;
    return { map: out, changed: changed };
  }
  function since() {
    let m = null;
    try { m = parse(localStorage.getItem(SINCE_KEY)); } catch (e) { m = null; }
    const r = reconcile(m, list(), Date.now());
    if (r.changed) { try { localStorage.setItem(SINCE_KEY, JSON.stringify(r.map)); } catch (e) { /* bỏ qua */ } }
    return r.map;
  }

  // Giá mốc "từ lúc theo dõi" theo nến ngày (time = giây): đóng cửa phiên trước ngày thêm; thêm sau 15:00 giờ VN hoặc ngày nghỉ thì
  // đóng cửa phiên gần nhất tới ngày đó. → { close, label 'dd/mm' } hoặc null (không rõ ngày / thiếu nến). Hàm thuần.
  function sinceRef(t, bars) {
    if (!(t > 0) || !Array.isArray(bars) || !bars.length) return null;
    const vd = function (x) { return Math.floor((x + 7 * 3600) / 86400); }, sec = t / 1000, D = vd(sec), after = (sec + 7 * 3600) % 86400 >= 15 * 3600;
    for (let i = bars.length - 1; i >= 0; i--) {
      const d = vd(bars[i].time);
      if ((d < D || (after && d === D)) && bars[i].close > 0) {
        const dt = new Date((sec + 7 * 3600) * 1000);
        return { close: bars[i].close, label: String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') };
      }
    }
    return null;
  }

  // Trang khác (hoặc khung web) sửa danh mục → ghi ngày theo dõi ngay, không đợi tới lần mở hộp chi tiết.
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', function (e) { if (e.key === KEY) since(); });
  }

  VST.watchStore = { KEY: KEY, OLD_KEY: OLD_KEY, FLAG: FLAG, MAX: MAX, norm: norm, merge: merge, migrate: migrate, list: list, save: save, isVn: isVn, vnOnly: vnOnly, split: split, addFront: addFront, hasRoom: hasRoom, SINCE_KEY: SINCE_KEY, reconcile: reconcile, since: since, sinceRef: sinceRef };
})();
