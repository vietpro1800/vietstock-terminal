// Đồng bộ chỉ báo và giao diện Đồ thị kỹ thuật theo tài khoản (bảng Supabase public.chart_prefs, mục 22 supabase/schema.sql; mỗi tài khoản một dòng, chỉ thấy dòng của mình).
// Theo tài khoản: chỉ báo của từng ô (thông số, màu, độ dày, khung, đang ẩn), kiểu biểu đồ, thang giá, hộp Cài đặt của ô (c0…c3), mẫu chỉ báo (tpl), giao diện mặc định (look).
// Vẫn riêng từng máy: mã đang xem, khung thời gian, cách chia ô, cột phải, chiều cao khung, thu gọn tên chỉ báo, bố cục đã lưu. Chỉ báo của Jarvis (uid jv_…) không bao giờ đưa lên.
// - Lần đầu của tài khoản: chỉ MÁY TÍNH đã chỉnh đồ thị mới được đưa bản của mình lên làm gốc. Điện thoại, máy tính bảng, máy chưa chỉnh gì thì chờ, không ghi gì.
// - Máy nào gặp bản của tài khoản lần đầu thì cất bản cũ của mình vào 'vst.chart.prefs.bak.v1' (menu Bố cục › Dùng lại chỉ báo cũ của máy này) rồi dùng bản tài khoản.
// - Sau đó sửa máy nào cũng được. Từng phần: phần máy này không sửa thì theo máy chủ; hai máy cùng sửa một phần thì lần sửa sau thắng.
//   Phần đã sửa mà chưa gửi giữ trong sổ kèm giờ sửa và nội dung, nên mất mạng hay thẻ khác ghi đè localStorage cũng không mất và máy mở lại sau nhiều ngày không đẩy bản cũ lên.
// - Sổ 'vst.chart.prefs.sync.v1' = { user, raw: bản máy chủ đang giữ, stamp: updated_at, dirty: { phần: { at, v } }, others: { tài khoản khác trên trình duyệt này } }.
// - Không đăng nhập / mất mạng / bảng chưa có: im lặng, đồ thị chạy bằng localStorage như trước.
// Hàm thuần (kiểm thử tests/chart-prefs.test.js): same, resolve, isDesktop, custom.
window.VST = window.VST || {};

VST.chartPrefs = (function () {
  'use strict';
  const TABLE = 'chart_prefs', META = 'vst.chart.prefs.sync.v1', BAK = 'vst.chart.prefs.bak.v1', STORE = 'vst.prefs.v1', DRAW_META = 'vst.drawings.sync.v1';
  const FIELDS = ['studies', 'chartType', 'scale', 'look'], CELLS = ['c0', 'c1', 'c2', 'c3'], PARTS = CELLS.concat(['tpl', 'look']);
  const DELAY = 1500, EVERY = 60000, GAP = 5000, MAX_CHARS = 200000, MAX_OTHERS = 3;
  const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // JSON với khóa xếp theo thứ tự: máy chủ (jsonb) trả khóa theo thứ tự khác lúc ghi.
  function stable(x) {
    if (Array.isArray(x)) return '[' + x.map((v) => stable(v === undefined ? null : v)).join(',') + ']';
    if (x && typeof x === 'object') return '{' + Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}';
    return JSON.stringify(x === undefined ? null : x);
  }
  const same = (a, b) => stable(a) === stable(b);

  // Dọn một phần đọc từ máy chủ / localStorage. undefined = không có hoặc hỏng.
  function clean(k, v) {
    const S = VST.chartStudies, L = VST.chartLook;
    if (k === 'tpl') return Array.isArray(v) ? S.templates.clean(v) : undefined;
    if (k === 'look') return v && typeof v === 'object' ? L.clean(v) : v === null ? null : undefined;
    if (!v || !Array.isArray(v.studies)) return undefined;
    return {
      studies: S.normalizeList(v.studies.filter((x) => x && !/^jv_/.test(x.uid))),
      chartType: typeof v.chartType === 'string' ? v.chartType : 'candle_solid', scale: typeof v.scale === 'string' ? v.scale : 'normal',
      look: v.look ? L.clean(v.look) : null,
    };
  }
  function cleanParts(p) {
    const out = {};
    PARTS.forEach((k) => { const v = has(obj(p), k) ? clean(k, p[k]) : undefined; if (v !== undefined) out[k] = v; });
    return out;
  }

  // base, server: { phần: nội dung }; at: { phần: ms sửa trên máy chủ }; dirty: { phần: { at, v } } sửa ở máy này chưa gửi.
  // → { parts: bản sau khi gộp, push: [phần cần gửi] }. Phần chỉ sửa ở máy này, hoặc sửa ở đây sau lần sửa trên máy chủ → bản máy này; còn lại → bản máy chủ. Hàm thuần.
  function resolve(base, server, at, dirty) {
    const parts = Object.assign({}, server), push = [];
    Object.keys(dirty || {}).forEach((k) => {
      const d = dirty[k];
      if (!d || same(d.v, server[k])) return;
      if (has(server, k) && !same(server[k], base[k]) && !(d.at > (+obj(at)[k] || 0))) return; // máy khác sửa sau
      parts[k] = d.v; push.push(k);
    });
    return { parts: parts, push: push };
  }

  // Máy tính có chuột hay không (e: { ua, touch: maxTouchPoints, fine: con trỏ chính là chuột, app: đang ở app }). Hàm thuần.
  function isDesktop(e) {
    if (e.app || !e.fine || /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(e.ua || '')) return false;
    return !(/Macintosh/.test(e.ua || '') && e.touch > 1); // iPad báo như máy Mac
  }

  // Bộ cài đặt này đã được chỉnh khác mặc định chưa (không xét màu vì màu mặc định đổi theo nền sáng / tối). defs = danh sách chỉ báo mặc định. Hàm thuần.
  function custom(parts, defs) {
    const sig = (l) => l.map((x) => [x.id, x.params, x.hidden, x.width, x.vis, x.tf, x.pane, !!x.on]);
    return CELLS.some((k) => parts[k] && (parts[k].look || parts[k].chartType !== 'candle_solid' || parts[k].scale !== 'normal' || !same(sig(parts[k].studies), sig(defs || [])))) ||
      !!(parts.tpl && parts.tpl.length) || !!parts.look;
  }

  // ---------- Sổ trên máy ----------
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  function meta() { const m = obj(read(META)); return { user: m.user || null, raw: m.raw && typeof m.raw === 'object' ? m.raw : null, stamp: m.stamp || null, dirty: obj(m.dirty), others: obj(m.others) }; }
  const baseOf = (m) => (m.raw ? cleanParts(m.raw.parts) : {});
  // Bản máy này phải hiện: bản máy chủ đang giữ + phần đã sửa chưa gửi.
  function target(m) { const t = baseOf(m); Object.keys(m.dirty).forEach((k) => { const v = PARTS.indexOf(k) >= 0 && m.dirty[k] ? clean(k, m.dirty[k].v) : undefined; if (v !== undefined) t[k] = v; }); return t; }
  const keyOf = (k) => (k === 'tpl' ? VST.chartStudies.templates.KEY : VST.chartLook.DEFAULT_KEY);
  const shared = () => cleanParts({ tpl: read(keyOf('tpl')) || [], look: read(keyOf('look')) });
  function cellParts(cells) { const o = {}; (cells || []).slice(0, CELLS.length).forEach((c, i) => { const v = clean(CELLS[i], c); if (v) o[CELLS[i]] = v; }); return o; }

  let user = null, opts = null, seen = {}, shown = {}, timer = 0, busy = null, again = false, last = 0, applying = false;
  const client = () => VST.auth && VST.auth.client;
  const now = () => Date.now();

  // Gọi trước khi trang đọc cài đặt đã lưu. Trình duyệt này lần trước do tài khoản khác dùng: cất bản của người đó, đặt lại bản của tài khoản này (chưa có thì về mặc định).
  function begin(id) {
    if (!UUID.test(id || '') || !client()) return; // trang xem thử không đăng nhập: không đụng gì
    user = id;
    const m = meta(), owner = m.user || obj(read(DRAW_META)).user || id;
    if (owner !== id) {
      const p = obj(read(STORE)), cells = Array.isArray(p.cells) && p.cells.length ? p.cells : [p];
      const mine = m.others[id] || {}, ui = Object.assign({}, obj(mine.ui), target({ raw: mine.raw || null, dirty: obj(mine.dirty) }));
      delete m.others[id];
      m.others[owner] = { at: now(), raw: m.raw, stamp: m.stamp, dirty: m.dirty, ui: Object.assign(cellParts(cells), shared()) };
      Object.keys(m.others).sort((a, b) => (m.others[b].at || 0) - (m.others[a].at || 0)).slice(MAX_OTHERS).forEach((k) => { delete m.others[k]; });
      m.raw = mine.raw || null; m.stamp = mine.stamp || null; m.dirty = obj(mine.dirty);
      m.user = id;
      if (!write(META, m)) { user = null; return; } // không cất được bản cũ thì không thay gì
      FIELDS.concat('indicators').forEach((f) => { delete p[f]; });
      p.cells = cells.map((c, i) => { const o = Object.assign({}, c); FIELDS.forEach((f) => { delete o[f]; }); return Object.assign(o, ui[CELLS[i]]); });
      write(STORE, p);
      ['tpl', 'look'].forEach((k) => write(keyOf(k), ui[k] || null));
      return;
    }
    if (m.user !== id) { m.user = id; write(META, m); }
  }

  // Cài đặt theo tài khoản của ô i (ô mới mở khi chia thêm ô), null nếu chưa có.
  function cell(i) { return user ? target(meta())[CELLS[i]] || null : null; }

  // o = { cells(): các ô đang có, apply(parts): trang hiện các phần vừa đổi, defaults: chỉ báo mặc định, desktop, busy(): đang mở hộp thoại, notice(chữ) }.
  function start(o) {
    if (!user || opts) return Promise.resolve();
    opts = o;
    seen = ui();
    show(target(meta()));
    window.addEventListener('storage', (e) => { if (e.key === META && !blocked()) show(target(meta())); }); // thẻ khác cùng trình duyệt vừa sửa hoặc vừa tải về
    window.addEventListener('online', () => sync());
    window.addEventListener('pagehide', () => { if (Object.keys(meta().dirty).length) sync(true); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && now() - last > GAP) sync(); });
    setInterval(() => { if (!document.hidden) sync(); }, EVERY);
    return sync();
  }
  const ui = () => Object.assign(cellParts(opts.cells()), shared());
  const blocked = () => !!(opts.busy && opts.busy());

  // Hiện các phần khác với đang có trên trang. Phần đã đưa ra trang rồi thì không đưa lại (trang có thể dọn khác đi một chút).
  function show(t) {
    const cur = ui(), ch = {};
    PARTS.forEach((k) => { if (has(t, k) && !(has(shown, k) && same(shown[k], t[k]) && same(seen[k], cur[k])) && !same(cur[k], t[k])) ch[k] = t[k]; });
    PARTS.forEach((k) => { if (has(t, k)) shown[k] = t[k]; });
    if (!Object.keys(ch).length) return false;
    ['tpl', 'look'].forEach((k) => { if (has(ch, k)) write(keyOf(k), ch[k]); });
    applying = true; // trang lưu lại trong lúc hiện: không phải người dùng sửa
    try { opts.apply(ch); } finally { applying = false; }
    const after = ui();
    Object.keys(ch).forEach((k) => { seen[k] = after[k]; });
    return true;
  }

  // Trang vừa lưu cài đặt (cells: bản sắp dùng sau khi tải lại trang, vd. mở bố cục đã lưu). Phần nào đổi so với lần trước ở trang này thì ghi giờ sửa, gửi sau 1,5 giây.
  function touch(cells) {
    if (!user || !opts || applying) return;
    const cur = cells ? Object.assign(cellParts(cells), shared()) : ui(), keys = PARTS.filter((k) => has(cur, k) && !same(cur[k], seen[k]));
    if (!keys.length) return;
    const m = meta(), base = baseOf(m);
    if (m.user !== user) return; // thẻ khác vừa đăng nhập tài khoản khác
    keys.forEach((k) => {
      seen[k] = cur[k];
      if (m.raw && same(cur[k], base[k])) delete m.dirty[k];
      else if (!m.dirty[k] || !same(m.dirty[k].v, cur[k])) m.dirty[k] = { at: now(), v: cur[k] };
    });
    write(META, m);
    clearTimeout(timer); timer = setTimeout(sync, DELAY);
  }

  function sync(leaving) {
    if (!user || !opts || !client()) return Promise.resolve();
    if (busy) { again = true; return busy; }
    if (leaving !== true && blocked()) { clearTimeout(timer); timer = setTimeout(sync, 2000); return Promise.resolve(); } // đang chỉnh trong hộp thoại: đợi đóng
    last = now();
    busy = run(0).catch(() => { /* mạng / máy chủ lỗi: phần chưa gửi còn trong sổ, lần sau thử lại */ })
      .then(() => { busy = null; if (again) { again = false; return sync(); } });
    return busy;
  }

  async function run(tries) {
    if (tries > 4 || meta().user !== user) return;
    const db = client().from(TABLE);
    let m = meta(), raw = m.raw, stamp = m.stamp;
    const h = await db.select('updated_at').maybeSingle();
    if (h.error) throw h.error;
    if (!h.data) return seed(tries);
    if (h.data.updated_at !== stamp) {
      const r = await client().from(TABLE).select('data, updated_at').maybeSingle();
      if (r.error) throw r.error;
      if (!r.data) return;
      raw = obj(r.data.data); stamp = r.data.updated_at;
    }
    if (blocked()) { again = false; clearTimeout(timer); timer = setTimeout(sync, 2000); return; }
    m = meta();
    if (m.user !== user) return;
    const first = !m.raw, server = cleanParts(raw.parts);
    if (first) {
      m.dirty = {}; // lần đầu máy này gặp bản của tài khoản: dùng bản đó, bản đang có cất lại
      const cur = ui();
      if (custom(cur, opts.defaults) && Object.keys(server).some((k) => has(cur, k) && !same(cur[k], server[k]))) {
        if (!write(BAK, { user: user, at: now(), parts: cur })) return; // không cất được thì chưa thay
        if (opts.notice) opts.notice('Đã dùng chỉ báo và giao diện theo tài khoản. Bản cũ của máy này nằm trong nút Bố cục.');
      }
    }
    const r = resolve(baseOf(m), server, raw.at, m.dirty), dirty = {};
    r.push.forEach((k) => { dirty[k] = m.dirty[k]; });
    write(META, Object.assign(m, { raw: raw, stamp: stamp, dirty: dirty }));
    show(r.parts);
    if (!r.push.length) return;
    const data = Object.assign({}, raw, { v: 1, parts: Object.assign({}, raw.parts), at: Object.assign({}, raw.at) });
    r.push.forEach((k) => { data.parts[k] = dirty[k].v; data.at[k] = dirty[k].at; });
    if (JSON.stringify(data).length > MAX_CHARS) return; // quá lớn: chỉ giữ ở máy này
    const w = await client().from(TABLE).update({ data: data }).eq('user_id', user).eq('updated_at', stamp).select('updated_at');
    if (w.error) throw w.error;
    if (!w.data || !w.data.length) return run(tries + 1); // máy khác vừa ghi: tải lại, gộp, ghi lại
    sent(data, w.data[0].updated_at, dirty);
  }

  // Tài khoản chưa có bản nào: chỉ máy tính đã chỉnh đồ thị được đưa lên làm gốc.
  async function seed(tries) {
    const m = meta(), known = !!m.raw, cur = Object.assign({}, known ? target(m) : ui());
    if (!known && !(opts.desktop && (custom(cur, opts.defaults) || Object.keys(m.dirty).length))) return;
    const data = { v: 1, parts: cur, at: {} };
    Object.keys(cur).forEach((k) => { data.at[k] = m.dirty[k] ? m.dirty[k].at : now(); });
    if (JSON.stringify(data).length > MAX_CHARS) return;
    const w = await client().from(TABLE).insert({ data: data }).select('updated_at');
    if (w.error) {
      if (/duplicate|23505/i.test((w.error.code || '') + ' ' + (w.error.message || ''))) return run(tries + 1); // máy tính khác vừa đưa lên trước
      throw w.error;
    }
    sent(data, w.data[0].updated_at, m.dirty);
  }

  // Đã ghi xong: phần nào không sửa tiếp trong lúc gửi thì coi như đã gửi.
  function sent(data, stamp, dirty) {
    const m = meta();
    if (m.user !== user) return;
    m.raw = data; m.stamp = stamp;
    const base = baseOf(m);
    Object.keys(m.dirty).forEach((k) => { if ((dirty[k] && dirty[k].at === m.dirty[k].at) || same(m.dirty[k].v, base[k])) delete m.dirty[k]; });
    write(META, m);
    if (Object.keys(m.dirty).length) again = true;
  }

  // ---------- Bản cũ của máy này ----------
  function backup() { const b = user ? read(BAK) : null; return b && b.user === user && b.parts ? { at: b.at } : null; }
  // Đổi chỗ bản đang dùng với bản đã cất; bản được dùng lại coi như vừa sửa nên các máy khác cũng đổi theo.
  function restore() {
    const b = backup() && read(BAK);
    if (!b) return false;
    const cur = ui(), m = meta(), parts = cleanParts(b.parts), t = now();
    if (!write(BAK, { user: user, at: t, parts: cur })) return false;
    Object.keys(parts).forEach((k) => { m.dirty[k] = { at: t, v: parts[k] }; });
    write(META, m);
    show(target(m));
    sync();
    return true;
  }

  return { begin: begin, start: start, cell: cell, touch: touch, sync: sync, backup: backup, restore: restore, same: same, resolve: resolve, isDesktop: isDesktop, custom: custom, META: META, BAK: BAK };
})();

if (typeof module !== 'undefined') module.exports = VST.chartPrefs;
