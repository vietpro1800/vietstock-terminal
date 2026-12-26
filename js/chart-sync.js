// Đồng bộ hình vẽ Đồ thị kỹ thuật theo tài khoản (bảng Supabase public.chart_drawings, mỗi tài khoản chỉ thấy dòng của mình).
// Máy này vẫn lưu ở localStorage 'vst.drawings.v1' như cũ (không vào được máy chủ thì đồ thị vẫn chạy bình thường);
// file này đưa lên / tải về theo mã. Sổ ghi 'vst.drawings.sync.v1' = { user, base: { mã: updated_at máy chủ đã biết }, dirty: { mã: ms sửa ở máy này } }.
// - Lần đầu (chưa có base): hình đang có ở máy này được đưa lên, không mất; mã máy chủ đã có thì gộp hai bên (không bên nào xóa bên nào).
// - Máy khác sửa (updated_at mới hơn base) trong lúc máy này cũng sửa (dirty): gộp hai danh sách, bỏ hình trùng hẳn.
// - Lưu sau khi ngừng vẽ 3 giây (không gửi mỗi lần kéo); ghi có điều kiện updated_at = base, lệch thì tải lại, gộp, ghi lại.
// Hàm thuần (kiểm thử): merge, plan.
window.VST = window.VST || {};

VST.chartSync = (function () {
  const DRAW_KEY = 'vst.drawings.v1', META_KEY = 'vst.drawings.sync.v1', TABLE = 'chart_drawings';
  const SYM_RE = /^[A-Z0-9.^=_-]{1,16}$/, MAX_BYTES = 95000, DELAY = 3000;

  // Gộp hai danh sách hình (giữ thứ tự: a trước, rồi các hình của b chưa có trong a). Hàm thuần.
  function merge(a, b) {
    const seen = {}, out = [];
    (a || []).concat(b || []).forEach((d) => {
      if (!d) return;
      const k = JSON.stringify(d);
      if (seen[k]) return;
      seen[k] = true;
      out.push(d);
    });
    return out;
  }
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

  // So máy này với máy chủ → việc cần làm. local: { mã: [hình] }; rows: [{ symbol, items, updated_at }]; meta như trên;
  // fresh: true khi chưa từng đồng bộ cho tài khoản này. → { local: { mã: danh sách mới | null (xóa) }, push: [mã], base: {...} }. Hàm thuần.
  function plan(local, rows, meta, fresh) {
    local = local || {};
    const base = Object.assign({}, (meta && meta.base) || {}), dirty = (meta && meta.dirty) || {};
    const out = { local: {}, push: [], base: base };
    const server = {};
    (rows || []).forEach((r) => { if (r && SYM_RE.test(r.symbol) && Array.isArray(r.items)) server[r.symbol] = r; });
    Object.keys(server).forEach((s) => {
      const r = server[s], mine = Array.isArray(local[s]) ? local[s] : [];
      const changedThere = base[s] !== r.updated_at;
      if (fresh || (dirty[s] && changedThere)) {
        const m = merge(mine, r.items);
        if (!same(m, mine)) out.local[s] = m.length ? m : null;
        if (!same(m, r.items)) out.push.push(s);
      } else if (dirty[s]) {
        if (!same(mine, r.items)) out.push.push(s);
      } else if (changedThere && !same(mine, r.items)) {
        out.local[s] = r.items.length ? r.items : null;
      }
      base[s] = r.updated_at;
    });
    Object.keys(local).forEach((s) => {
      if (server[s] || !SYM_RE.test(s) || !Array.isArray(local[s]) || !local[s].length) return;
      if (fresh || dirty[s] || !base[s]) out.push.push(s); // chưa có trên máy chủ: đưa lên
      else { out.local[s] = null; delete base[s]; } // máy khác đã xóa hết hình của mã, máy này không sửa gì: xóa theo
    });
    Object.keys(base).forEach((s) => { if (!server[s] && !(local[s] && local[s].length)) delete base[s]; });
    return out;
  }

  // ---------- Vào ra ----------
  function readJson(k, f) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? f : v; } catch (e) { return f; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  // ready: đã tải về thành công ít nhất một lần cho tài khoản này. Trước đó không đưa gì lên (tránh đẩy hình của tài khoản
  // trước, hoặc ghi đè khi chưa biết máy chủ có gì); hình vẽ lúc mất mạng vẫn mang dấu dirty, lần tải về sau sẽ đưa lên.
  let user = null, timer = 0, busy = false, again = false, started = false, ready = false, pulling = null;
  const queue = {};

  function client() { return window.VST && VST.auth && VST.auth.client; }
  function meta() {
    const m = readJson(META_KEY, null);
    return m && typeof m === 'object' ? { user: m.user || null, base: m.base || {}, dirty: m.dirty || {} } : { user: null, base: {}, dirty: {} };
  }
  // Báo đồ thị đang mở vẽ lại các mã vừa đổi (VST.ChartView.reloadDrawings ở js/chart.js).
  function reload(syms) { if (syms.length && VST.ChartView && VST.ChartView.reloadDrawings) VST.ChartView.reloadDrawings(syms); }

  function pull() {
    if (!pulling) pulling = doPull().finally(() => { pulling = null; });
    return pulling;
  }
  async function doPull() {
    const c = client();
    if (!c || !user) return;
    const res = await c.from(TABLE).select('symbol, items, updated_at').limit(400);
    if (res.error) throw res.error;
    const m = meta(), fresh = m.user !== user;
    // Trình duyệt này trước đó đồng bộ với tài khoản khác: không đẩy hình của người đó lên tài khoản này, chỉ tải về.
    const foreign = m.user && m.user !== user;
    const local = foreign ? {} : readJson(DRAW_KEY, {}) || {};
    const p = plan(local, res.data, foreign ? { base: {}, dirty: {} } : m, fresh && !foreign);
    const all = foreign ? {} : readJson(DRAW_KEY, {}) || {};
    const changed = Object.keys(p.local);
    changed.forEach((s) => { if (p.local[s]) all[s] = p.local[s]; else delete all[s]; });
    if (foreign) (res.data || []).forEach((r) => { if (SYM_RE.test(r.symbol) && Array.isArray(r.items) && r.items.length) all[r.symbol] = r.items; });
    if (changed.length || foreign) writeJson(DRAW_KEY, all);
    const dirty = foreign ? {} : m.dirty;
    p.push.forEach((s) => { dirty[s] = dirty[s] || Date.now(); });
    writeJson(META_KEY, { user: user, base: p.base, dirty: dirty });
    reload(foreign ? Object.keys(all) : changed);
    ready = true;
    p.push.forEach((s) => { queue[s] = true; });
    if (p.push.length) await flush();
  }

  // Đưa một mã lên: còn hình → ghi (có điều kiện updated_at khớp base); hết hình → xóa dòng.
  async function pushOne(s, tries) {
    const c = client(), m = meta();
    const list = (readJson(DRAW_KEY, {}) || {})[s] || [];
    const done = (stamp) => {
      const n = meta();
      if (stamp) n.base[s] = stamp; else delete n.base[s];
      delete n.dirty[s];
      writeJson(META_KEY, { user: user, base: n.base, dirty: n.dirty });
    };
    if (!list.length) {
      const r = await c.from(TABLE).delete().eq('symbol', s);
      if (r.error) throw r.error;
      done(null);
      return;
    }
    if (JSON.stringify(list).length > MAX_BYTES) { done(m.base[s] || null); return; } // quá lớn: chỉ giữ ở máy này
    let r;
    if (m.base[s]) r = await c.from(TABLE).update({ items: list }).eq('symbol', s).eq('updated_at', m.base[s]).select('updated_at');
    else r = await c.from(TABLE).insert({ symbol: s, items: list }).select('updated_at');
    if (!r.error && r.data && r.data.length) { done(r.data[0].updated_at); return; }
    if (r.error && !/duplicate|23505/i.test((r.error.code || '') + ' ' + (r.error.message || ''))) throw r.error;
    // Máy khác vừa ghi (updated_at lệch, hoặc dòng đã có): tải dòng đó, gộp với máy này rồi ghi lại.
    if (tries > 2) return;
    const g = await c.from(TABLE).select('items, updated_at').eq('symbol', s).maybeSingle();
    if (g.error) throw g.error;
    const all = readJson(DRAW_KEY, {}) || {};
    const mergedList = merge(all[s] || [], (g.data && g.data.items) || []);
    if (mergedList.length) all[s] = mergedList; else delete all[s];
    writeJson(DRAW_KEY, all);
    const n = meta();
    if (g.data) n.base[s] = g.data.updated_at; else delete n.base[s];
    writeJson(META_KEY, { user: user, base: n.base, dirty: n.dirty });
    reload([s]);
    await pushOne(s, (tries || 0) + 1);
  }

  async function flush() {
    if (!user || !client()) return;
    if (!ready) { pull().catch(() => {}); return; } // chưa tải về được (mất mạng lúc mở trang): tải về trước, nó sẽ đưa các mã dirty lên
    if (busy) { again = true; return; }
    busy = true;
    try {
      for (;;) {
        const syms = Object.keys(queue);
        if (!syms.length) break;
        for (const s of syms) { delete queue[s]; await pushOne(s, 0); }
      }
    } catch (e) {
      // Mạng / máy chủ lỗi: giữ dấu "chưa đưa lên" (dirty), lần mở trang sau hoặc lần vẽ sau thử lại.
    } finally {
      busy = false;
      if (again) { again = false; flush(); }
    }
  }

  // js/chart.js gọi sau mỗi lần lưu hình của một mã.
  function touch(symbol) {
    if (!SYM_RE.test(symbol || '')) return;
    const m = meta();
    m.dirty[symbol] = Date.now();
    writeJson(META_KEY, { user: m.user, base: m.base, dirty: m.dirty });
    if (!user) return;
    queue[symbol] = true;
    clearTimeout(timer);
    timer = setTimeout(flush, DELAY);
  }

  // Bắt đầu khi trang có đồ thị mở: lấy phiên đăng nhập, tải về một lần. Không đăng nhập / lỗi mạng: im lặng, dùng hình ở máy.
  async function start() {
    if (started) return;
    started = true;
    const c = client();
    if (!c || !c.auth) return;
    try {
      const s = await c.auth.getSession();
      user = s && s.data && s.data.session ? s.data.session.user.id : null;
      if (user) await pull();
    } catch (e) { /* bỏ qua */ }
  }
  // Rời trang khi còn hình chưa đưa lên: thử gửi ngay.
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', () => { if (Object.keys(queue).length) flush(); });
    // Có mạng lại: chưa tải về thì tải về (đưa luôn hình vẽ lúc mất mạng), đã tải về thì gửi phần còn chờ.
    window.addEventListener('online', () => { if (!user) return; if (!ready) pull().catch(() => {}); else if (Object.keys(queue).length) flush(); });
  }

  return { merge: merge, plan: plan, touch: touch, start: start, pull: pull, flush: flush, TABLE: TABLE, META_KEY: META_KEY };
})();

if (typeof module !== 'undefined') module.exports = VST.chartSync;
