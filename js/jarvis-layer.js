// Lớp hình của Jarvis trên Đồ thị kỹ thuật (VST.jarvis): Claude của chủ web đọc nến rồi vẽ qua máy chủ MCP (supabase/functions/vst-mcp/draw.js) vào bảng jarvis_layers
// (mục 19 supabase/schema.sql); file này tải về, giữ lựa chọn của người dùng và dựng hộp nút "Jarvis". Chỉ tài khoản quản trị (Jarvis chỉ ghi vào tài khoản đó).
// - Mỗi mã một dòng: layer = { at, tf, day, close, note, items: [{ id, name, points, styles, extendData, ten, why, pct, vis }], studies: [{ id, params }] } do máy chủ ghi;
//   state = { hide, off: [id nét đã xóa hoặc đã sửa thành hình của mình rồi xóa], studies: { uid: null | chỉ báo đã chỉnh }, back: [id lần xóa đã khôi phục] } do trang này ghi;
//   trash = nét của người dùng mà Jarvis đã xóa sau khi được đồng ý, và nét Jarvis bản cũ đã được bản mới thay (kind 'cu'); khôi phục được ở hộp Jarvis.
//   layer.gone = các bản vẽ trước đã bị thay; state.on = { at, ds: tên mọi chỉ báo người dùng đang bật, panes: [{ id, p }] loại ở khung riêng, tính vào giới hạn 2 chỉ báo } để máy chủ biết Jarvis còn được thêm mấy cái.
//   Chỉ báo theo ô đồ thị chứ không theo mã, nên mỗi lần đổi hoặc mở mã đều ghi lại; mã Jarvis chưa vẽ thì ghi nhờ dòng vừa đổi gần nhất. Máy chủ lấy bản ghi mới nhất của mọi mã.
// - Bài ý kiến ở bảng jarvis_notes (mục 20 schema.sql, mỗi mã nhiều bài), file này tải, xóa; js/jarvis-view.js hiện ở tab Jarvis cột phải.
// - Vẽ: js/chart.js (_jarvisSpecs) dùng chung nhóm hình với AI Art. Kéo / đổi màu / khóa / sửa một nét thì nó lưu cùng hình vẽ của người dùng (dấu src 'jv:<id>').
//   Jarvis vẽ lại mã đó thì mọi nét mang dấu của bản cũ được thay, kể cả nét đã sửa (trigger ở mục 19 schema.sql + replaced ở đây); nhân bản hoặc khôi phục thì nét mất dấu, thành nét của người dùng.
// - Hỏi máy chủ mỗi 20 giây khi trang đang hiện (chỉ cột giờ; có gì mới mới tải nội dung).
// Hàm thuần (kiểm thử tests/jarvis-layer.test.js): view, userStudies, ago.
window.VST = window.VST || {};

VST.jarvis = (function () {
  const TABLE = 'jarvis_layers', NOTES = 'jarvis_notes', PAGE = 8, SEEN = 'vst.jarvis.seen.v1', EVERY = 20000, OLD_DAYS = 10;
  const rows = {}; // mã → { symbol, updated_at, layer, state, trash, v: view() }
  let list = [], opts = null, on = false, timer = 0, busy = null, first = true, panel = null, anchor = null;
  let noted = null; // chỉ báo vừa ghi lần cuối ở lượt mở trang này
  const subs = []; // tab Ý kiến Jarvis nghe để vẽ lại khi lớp của một mã đổi
  const tell = () => subs.forEach((f) => f());
  const saving = {};
  const notes = {}; // mã → { list: bài đã tải (mới trước), total }
  let index = [], sig = null; // index: [{ symbol, at, kind }] mọi bài, mới trước (không kèm nội dung); sig: dấu hiệu để biết có bài mới / bớt bài

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const strs = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string') : []);

  // Dòng của bảng → thứ đồ thị cần: nét còn hiện (bỏ nét người dùng đã xóa), chỉ báo Jarvis bật. clean = VST.chartTools.cleanDrawing. null nếu chưa có bản vẽ. Hàm thuần.
  function view(row, clean) {
    const L = obj(row && row.layer), st = obj(row && row.state), off = strs(st.off), ss = obj(st.studies);
    if (!L.at || !Array.isArray(L.items)) return null;
    const all = L.items.slice(0, 40).map((x) => {
      const d = x && typeof x.id === 'string' ? clean(x) : null;
      return d ? Object.assign(d, { id: x.id, ten: String(x.ten || 'Nét của Jarvis').slice(0, 120), why: String(x.why || '').slice(0, 300), pct: +x.pct > 0 ? +x.pct : undefined }) : null;
    }).filter(Boolean);
    const studies = (Array.isArray(L.studies) ? L.studies : []).slice(0, 2).map((x, i) => {
      const uid = 'jv_' + (i + 1);
      return ss[uid] === null ? null : ss[uid] ? Object.assign({}, ss[uid], { uid: uid }) : { uid: uid, id: x.id, params: obj(x.params) };
    }).filter(Boolean);
    return { at: L.at, tf: L.tf, day: L.day, note: String(L.note || ''), hide: st.hide === true, all: all, items: all.filter((x) => off.indexOf(x.id) < 0), studies: studies, studyList: Array.isArray(L.studies) ? L.studies : [] };
  }

  // Danh sách chỉ báo sau khi người dùng sửa → { list: phần của người dùng (để lưu vào ô), studies: thay đổi với chỉ báo Jarvis }. before = chỉ báo Jarvis đang bật. Hàm thuần.
  function userStudies(before, after) {
    const mine = [], got = {}, ch = {};
    (after || []).forEach((x) => { if (/^jv_/.test(x.uid)) got[x.uid] = x; else mine.push(x); });
    (before || []).forEach((b) => {
      const g = got[b.uid];
      if (!g) ch[b.uid] = null; // đã bỏ
      else if (['id', 'params', 'colors', 'hidden', 'width', 'tf', 'pane'].some((k) => JSON.stringify(g[k] || null) !== JSON.stringify(b[k] || null))) ch[b.uid] = g;
    });
    return { list: mine, studies: ch };
  }

  // src của một hình vẽ có thuộc bản vẽ Jarvis đã bị thay không. gone = layer.gone. Hàm thuần.
  const tagOf = (src) => { const m = /^jv:([0-9a-z]{4,12})-\d+$/.exec(src || ''); return m ? m[1] : null; };
  function isGone(gone, src) { const t = tagOf(src); return !!t && Array.isArray(gone) && gone.indexOf(t) >= 0; }
  const replaced = (sym, src) => !!rows[sym] && isGone(obj(rows[sym].layer).gone, src);

  function ago(day, now) { const d = Math.floor((now - Date.parse(day)) / 86400000); return d >= OLD_DAYS ? 'Bản vẽ này đã ' + d + ' ngày. Nên nhờ Jarvis đọc lại nến và vẽ mới.' : ''; }

  // ---------- Tải và lưu ----------
  const client = () => VST.auth && VST.auth.client;
  const CV = () => VST.ChartView;
  const clean = (d) => VST.chartTools.cleanDrawing(d);
  function put(r) { r.v = view(r, clean); rows[r.symbol] = r; return r; }

  function poll() {
    if (!on || busy || !client()) return busy || Promise.resolve();
    busy = pollOnce().catch(() => { /* mất mạng: lần sau hỏi lại, đồ thị vẫn chạy */ }).finally(() => { busy = null; });
    return busy;
  }
  async function pollOnce() {
    const c = client(), r = await c.from(TABLE).select('symbol, updated_at, at:layer->>at').order('updated_at', { ascending: false }).limit(60);
    if (r.error) throw r.error;
    const before = {}; list.forEach((x) => { before[x.symbol] = x; });
    list = r.data || [];
    const open = CV().symbols(), want = list.filter((x) => (open.indexOf(x.symbol) >= 0 || rows[x.symbol]) && !saving[x.symbol] && (!rows[x.symbol] || rows[x.symbol].updated_at !== x.updated_at)).map((x) => x.symbol);
    const fresh = first ? [] : list.filter((x) => x.at && (!before[x.symbol] || before[x.symbol].at !== x.at)).map((x) => x.symbol); // Jarvis vừa vẽ khi trang đang mở
    const wrote = await pollNotes().catch(() => []); // bảng bài lỗi thì nét vẽ vẫn chạy
    first = false;
    if (want.length) await load(want, fresh);
    if (noted === null && opts.studies) noteStudies(active(), opts.studies()); // mã đang mở chưa được Jarvis vẽ: vẫn ghi chỉ báo đang bật
    const chat = wrote.filter((s) => fresh.indexOf(s) < 0); if (chat.length && opts.notice) opts.notice('Jarvis vừa lưu ý kiến ' + chat.join(', ') + '. ' + (chat.some((s) => open.indexOf(s) >= 0) ? 'Đọc ở tab Jarvis bên phải.' : 'Mở mã này rồi vào tab Jarvis để đọc.'));
    if (fresh.length && opts.notice) {
      const here = fresh.filter((s) => open.indexOf(s) >= 0), away = fresh.filter((s) => open.indexOf(s) < 0);
      opts.notice('Jarvis vừa vẽ ' + here.concat(away).join(', ') + '. ' + (away.length ? 'Bấm nút Jarvis để mở.' : here.length && wrote.indexOf(here[0]) >= 0 ? 'Ý kiến ở tab Jarvis bên phải.' : 'Bấm nút Jarvis để đọc nhận định.'));
    }
    renderBtn(); renderPanel();
  }
  // Hỏi bài mới: mỗi lượt chỉ một dòng + số bài; đổi thì mới tải lại danh sách (không nội dung) và nội dung của mã đang mở. Trả các mã vừa có bài mới khi trang đang mở.
  async function pollNotes() {
    const c = client(), a = await c.from(NOTES).select('id, updated_at', { count: 'exact' }).order('updated_at', { ascending: false }).limit(1);
    if (a.error) throw a.error;
    const s = (a.count || 0) + '|' + ((a.data[0] && a.data[0].id + a.data[0].updated_at) || ''), start = sig === null; if (s === sig) { await openNotes(); return []; }
    const r = await c.from(NOTES).select('symbol, at').order('at', { ascending: false }).limit(1000); if (r.error) throw r.error;
    const had = {}; index.forEach((x) => { had[x.symbol + x.at] = 1; }); const neu = start ? [] : r.data.filter((x) => !had[x.symbol + x.at]).map((x) => x.symbol).filter((x, i, l) => l.indexOf(x) === i);
    index = r.data; Object.keys(notes).forEach((k) => { notes[k].old = true; }); await openNotes(); sig = s;
    return neu;
  }
  const newest = (sym) => { const x = index.find((n) => n.symbol === sym); return x ? x.at : ''; };
  async function openNotes() { for (const s of CV().symbols()) if (newest(s) ? !notes[s] || notes[s].old : notes[s]) await loadNotes(s, notes[s] ? notes[s].list.length : 0); }
  async function loadNotes(sym, n) {
    const r = await client().from(NOTES).select('id, symbol, at, kind, view', { count: 'exact' }).eq('symbol', sym).order('at', { ascending: false }).limit(Math.max(PAGE, n || 0));
    if (r.error) throw r.error;
    notes[sym] = { list: r.data || [], total: r.count || 0 };
  }
  function moreNotes(sym) { return loadNotes(sym, (notes[sym] ? notes[sym].list.length : 0) + PAGE); }
  async function removeNote(sym, id) {
    try {
      const r = await client().from(NOTES).delete().eq('id', id).select('id'); if (r.error) throw r.error;
      await loadNotes(sym, notes[sym].list.length); index = index.filter((x) => x.symbol !== sym).concat(notes[sym].list.map((x) => ({ symbol: sym, at: x.at }))).sort((a, b) => (a.at < b.at ? 1 : -1)); sig = '';
    } catch (e) { if (opts && opts.notice) opts.notice('Chưa xóa được bài. Kiểm tra mạng rồi thử lại.'); }
  }
  // Ghi nhớ bản vẽ đã xem trên máy này. Trả true nếu là bản chưa xem.
  function seen(sym, at) {
    let m = {}; try { m = obj(JSON.parse(localStorage.getItem(SEEN))); } catch (e) { /* bỏ qua */ }
    if (m[sym] === at) return false;
    m[sym] = at; try { localStorage.setItem(SEEN, JSON.stringify(m)); } catch (e) { /* bỏ qua */ }
    return true;
  }
  async function load(syms, fresh) {
    const r = await client().from(TABLE).select('symbol, layer, state, trash, updated_at').in('symbol', syms);
    if (r.error) throw r.error;
    let dropped = false;
    (r.data || []).forEach((x) => {
      const old = rows[x.symbol], n = (x.trash || []).length; if (old && JSON.stringify(old.trash) !== JSON.stringify(x.trash) && n) dropped = true;
      put(x); list.forEach((q) => { if (q.symbol === x.symbol) { q.updated_at = x.updated_at; q.at = obj(x.layer).at; } });
      if (opts && opts.studies && x.symbol === active() && (!old || !obj(obj(x.state).on).at)) noteStudies(x.symbol, opts.studies());
      if (CV().sweepReplaced) CV().sweepReplaced(x.symbol); // Jarvis đã vẽ lại: bỏ nét bản cũ mà máy này còn giữ
      const unseen = !!x.v && CV().symbols().indexOf(x.symbol) >= 0 && seen(x.symbol, x.v.at); // bản vẽ chưa xem lần nào ở máy này: thu phóng cho thấy trọn các nét
      CV().refreshJarvis([x.symbol], unseen || !!(fresh && fresh.indexOf(x.symbol) >= 0));
    });
    if (dropped && VST.chartSync && VST.chartSync.pull) VST.chartSync.pull().catch(() => {}); // Jarvis vừa xóa nét cũ (đã được đồng ý): tải lại hình vẽ
  }

  // Đổi lựa chọn của người dùng cho một mã: áp ngay, lưu sau 0,4 giây. Máy chủ vừa có bản vẽ mới thì tải bản đó, bỏ lựa chọn cũ.
  function set(sym, patch) {
    const r = rows[sym]; if (!r) return;
    r.state = Object.assign({}, obj(r.state), patch); put(r); CV().refreshJarvis([sym], false); renderBtn(); renderPanel();
    clearTimeout(saving[sym]); saving[sym] = setTimeout(() => save(sym), 400);
  }
  async function save(sym) {
    const r = rows[sym];
    try {
      const x = await client().from(TABLE).update({ state: r.state }).eq('symbol', sym).eq('updated_at', r.updated_at).select('updated_at');
      if (x.error) throw x.error;
      delete saving[sym];
      if (x.data && x.data.length) { r.updated_at = x.data[0].updated_at; list.forEach((q) => { if (q.symbol === sym) q.updated_at = r.updated_at; }); } else await load([sym]);
    } catch (e) { delete saving[sym]; if (opts && opts.notice) opts.notice('Chưa lưu được lựa chọn với nét của Jarvis. Kiểm tra mạng rồi thử lại.'); }
  }
  function off(sym, id) { const r = rows[sym]; if (!r || !r.v || !r.v.all.some((x) => x.id === id)) return; const l = strs(obj(r.state).off); if (l.indexOf(id) < 0) set(sym, { off: l.concat(id).slice(-60) }); }
  function studies(sym, after) {
    const r = rows[sym]; if (!r || !r.v || r.v.hide) return after.filter((x) => !/^jv_/.test(x.uid));
    const norm = VST.chartStudies.normalizeList(r.v.studies), shown = norm.filter((b) => (CV().shows ? CV().shows(sym, b.uid) : true)), q = userStudies(shown, after);
    noteStudies(sym, q.list);
    if (Object.keys(q.studies).length) { r.state = Object.assign({}, obj(r.state), { studies: Object.assign({}, obj(obj(r.state).studies), q.studies) }); put(r); clearTimeout(saving[sym]); saving[sym] = setTimeout(() => save(sym), 400); renderPanel(); }
    return q.list;
  }
  // Khôi phục nét Jarvis bản cũ: bỏ dấu nguồn để nó là nét của người dùng, lần vẽ sau không thay nữa.
  function free(sym, d) {
    if (!d || !d.extendData || !replaced(sym, d.extendData.src)) return d;
    const e = Object.assign({}, d.extendData); delete e.src; const o = Object.assign({}, d, { extendData: e }); if (!Object.keys(e).length) delete o.extendData; return o;
  }
  // Ghi các chỉ báo người dùng đang bật (không tính của Jarvis) để máy chủ biết Jarvis còn được thêm mấy cái. Chỉ khi mở mã hoặc đổi chỉ báo; vẫn như lần ghi trước thì thôi.
  function noteStudies(sym, list) {
    if (!VST.chartStudies || !list) return;
    const S = VST.chartStudies, mine = S.normalizeList(list).filter((x) => !/^jv_/.test(x.uid) && !x.hidden), panes = VST.chartTools && VST.chartTools.ownPanes ? VST.chartTools.ownPanes(mine) : [];
    const o = { ds: mine.map((x) => S.get(x.id).name + ' [' + x.id + ']').slice(0, 25), panes: panes.map((x) => ({ id: x.id, p: x.params })).slice(0, 8) }, key = JSON.stringify(o);
    const to = rows[sym] ? sym : list0(), r = rows[to]; if (!to) return;
    if (!r) { load([to]).then(() => { if (rows[to]) noteStudies(sym, list); }, () => {}); return; }
    const was = obj(obj(r.state).on); if (noted === key && was.at && JSON.stringify({ ds: was.ds, panes: was.panes }) === key) return;
    noted = key; r.state = Object.assign({}, obj(r.state), { on: Object.assign({ at: new Date().toISOString() }, o) }); clearTimeout(saving[to]); saving[to] = setTimeout(() => save(to), 400);
  }
  const list0 = () => (list[0] ? list[0].symbol : null);
  function restore(sym, id) {
    const r = rows[sym], t = r && (r.trash || []).find((x) => x.id === id); if (!t) return;
    const n = CV().addDrawings(sym, (t.items || []).map((d) => free(sym, d))); set(sym, { back: strs(obj(r.state).back).concat(id).slice(-40) });
    if (opts.notice) opts.notice(n ? 'Đã khôi phục ' + n + ' nét vẽ trên ' + sym + '.' : 'Các nét này đang có sẵn trên ' + sym + '.');
  }

  // ---------- Nút và hộp ----------
  const active = () => (opts && opts.symbol ? opts.symbol() : null);
  function renderBtn() {
    tell();
    if (!anchor) return;
    const r = rows[active()], n = r && r.v && !r.v.hide ? r.v.items.length : 0, c = anchor.querySelector('.ca-count');
    anchor.classList.toggle('on', n > 0); c.textContent = n || ''; c.hidden = !n;
  }
  const time = (iso) => { const d = new Date(Date.parse(iso) + 7 * 3600000), p = (x) => String(x).padStart(2, '0'); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' ' + p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1); };
  const btn = (act, text, id, cls) => '<button type="button" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</button>';
  // Nội dung hộp của một mã (chữ của Jarvis luôn qua esc).
  function html(sym, r, others) {
    const v = r && r.v, name = (s) => (VST.assets ? VST.assets.display(s) : s), back = strs(obj(r && r.state).back), trash = ((r && r.trash) || []).filter((t) => back.indexOf(t.id) < 0).slice().reverse();
    let h = '<div class="jv-head"><h3>Jarvis vẽ ' + esc(name(sym)) + '</h3>' + btn('close', '×', '', 'jv-x') + '</div><div class="jv-body">';
    if (!v) h += '<p class="jv-empty">Jarvis chưa vẽ mã này. Vào project Jarvis bên Claude, nhắn ví dụ “vẽ ' + esc(name(sym)) + '”, nét vẽ sẽ tự hiện ở đây.</p>';
    else {
      const scen = v.all.filter((x) => x.pct), net = v.all.filter((x) => !x.pct), gone = v.all.length - v.items.length, live = (x) => v.items.indexOf(x) >= 0, warn = ago(v.day, Date.now());
      h += '<p class="jv-meta">Vẽ lúc ' + time(v.at) + (v.tf === 'W' ? ', nến tuần' : v.tf === 'M' ? ', nến tháng' : '') + '</p>' + (warn ? '<p class="jv-warn">' + warn + '</p>' : '') + (opts && opts.intraday && opts.intraday() ? '<p class="jv-warn">Khung phút, giờ chỉ hiện các mức ngang. ' + btn('daily', 'Mở khung Ngày') + '</p>' : '') + '<p class="jv-note">' + esc(v.note) + '</p>' + (newest(sym) && opts && opts.opinion ? '<p>' + btn('opinion', 'Đọc ý kiến kỹ thuật và cơ bản') + '</p>' : '');
      const li = (x) => '<li class="' + (live(x) ? '' : 'off') + '"><i style="background:' + esc((x.extendData && x.extendData.color) || (x.styles && x.styles.line.color) || '#8a93a6') + '"></i><span><b>' + esc(x.ten) + '</b><small>' + esc(x.why) + '</small></span>' + (live(x) ? btn('off', '×', x.id, 'jv-x') : btn('on', 'Hiện', x.id)) + '</li>';
      if (scen.length) h += '<h4>Kịch bản</h4><ul class="jv-list">' + scen.map(li).join('') + '</ul>';
      if (net.length) h += '<h4>Nét vẽ</h4><ul class="jv-list">' + net.map(li).join('') + '</ul>';
      if (v.studyList.length && VST.chartStudies) {
        const wait = v.studies.filter((x) => CV().shows && !CV().shows(sym, x.uid)).length;
        h += '<p class="jv-meta">Chỉ báo Jarvis chọn: ' + v.studyList.map((x) => esc(VST.chartStudies.label(x))).join(', ') + (wait && !v.hide ? '. Có ' + wait + ' chỉ báo không bật vì đồ thị giữ tối đa 2, ưu tiên chỉ báo của bạn' : '') + '</p>';
      }
      h += '<p class="jv-meta">Kéo, khóa hay sửa được từng nét. Khi Jarvis vẽ lại mã này, mọi nét Jarvis cũ được thay, kể cả nét bạn đã sửa. Cần lại nét cũ thì bấm Khôi phục ở cuối hộp này.</p>';
      h += '<div class="jv-foot">' + btn('hide', v.hide ? 'Hiện nét Jarvis' : 'Ẩn nét Jarvis') + (v.items.length ? btn('fit', 'Vừa khung') + btn('clear', 'Xóa hết nét Jarvis') : '') + (gone ? btn('all', 'Hiện lại ' + gone + ' nét đã xóa') : '') + '</div>';
    }
    const bin = (title, l) => (l.length ? '<h4>' + title + '</h4><ul class="jv-list">' + l.map((t) => '<li><span><b>' + (t.items || []).length + ' nét, ' + time(t.at) + '</b><small>' + esc(t.why) + '</small></span>' + btn('restore', 'Khôi phục', t.id) + '</li>').join('') + '</ul>' : '');
    h += bin('Nét của bạn Jarvis đã xóa', trash.filter((t) => t.kind !== 'cu')) + bin('Nét Jarvis bản cũ đã được thay', trash.filter((t) => t.kind === 'cu'));
    if (others.length) h += '<h4>Mã khác Jarvis đã vẽ</h4><div class="jv-syms">' + others.map((s) => btn('open', esc(name(s)), s)).join('') + '</div>';
    return h + '</div>';
  }
  function renderPanel() {
    if (!panel || panel.hidden) return;
    const sym = active(), body = panel.querySelector('.jv-body'), top = body ? body.scrollTop : 0;
    panel.innerHTML = html(sym, rows[sym], list.filter((x) => x.at && x.symbol !== sym).map((x) => x.symbol).slice(0, 24));
    const b = panel.querySelector('.jv-body'); if (b) b.scrollTop = top;
  }
  function close() { if (panel) panel.hidden = true; if (anchor) anchor.setAttribute('aria-expanded', 'false'); }
  function toggle() {
    if (panel && !panel.hidden) { close(); return; }
    if (!panel) {
      panel = document.createElement('div'); panel.className = 'jv-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Nét vẽ của Jarvis'); document.body.appendChild(panel);
      panel.addEventListener('click', act);
      document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !panel.contains(e.target) && !anchor.contains(e.target)) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });
    }
    panel.hidden = false; anchor.setAttribute('aria-expanded', 'true'); renderPanel();
    const a = anchor.getBoundingClientRect(), m = panel.getBoundingClientRect();
    panel.style.left = Math.max(4, Math.min(a.left, window.innerWidth - m.width - 4)) + 'px'; panel.style.top = Math.max(4, Math.min(a.bottom + 4, window.innerHeight - m.height - 4)) + 'px';
    poll();
  }
  function act(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const sym = active(), r = rows[sym], id = b.dataset.id, v = r && r.v, offs = strs(obj(r && r.state).off);
    switch (b.dataset.act) {
      case 'close': close(); break;
      case 'hide': set(sym, { hide: !v.hide }); break;
      case 'off': off(sym, id); break;
      case 'on': set(sym, { hide: false, off: offs.filter((x) => x !== id) }); break;
      case 'clear': set(sym, { off: v.all.map((x) => x.id), studies: { jv_1: null, jv_2: null } }); break;
      case 'all': set(sym, { hide: false, off: [], studies: {} }); break;
      case 'fit': CV().refreshJarvis([sym], true); close(); break;
      case 'opinion': close(); opts.opinion(); break;
      case 'daily': close(); opts.daily(); break;
      case 'restore': restore(sym, id); break;
      case 'open': close(); opts.open(id); break;
    }
  }

  // Đồ thị vừa sang mã khác (js/app.js gọi): cập nhật nút, tải lớp của mã đó nếu có mà chưa tải.
  function symbolChanged() {
    renderBtn(); renderPanel();
    if (!on || !client()) return;
    const open = CV().symbols(), want = list.filter((x) => open.indexOf(x.symbol) >= 0 && !rows[x.symbol]).map((x) => x.symbol);
    if (want.length) load(want).then(() => { renderBtn(); renderPanel(); }, () => {});
    openNotes().then(tell, () => {});
    if (opts && opts.studies) noteStudies(active(), opts.studies());
  }
  // o = { button, symbol(): mã ô đang chọn, open(mã), notice(chữ), opinion(): mở tab Ý kiến Jarvis }; chỉ gọi cho tài khoản quản trị.
  function start(o) {
    if (on || !client()) return;
    on = true; opts = o; anchor = o.button;
    if (anchor) { anchor.hidden = false; anchor.addEventListener('click', toggle); }
    const tick = () => { if (!document.hidden) poll(); };
    timer = setInterval(tick, EVERY); document.addEventListener('visibilitychange', tick); window.addEventListener('focus', tick);
    return poll();
  }

  return {
    start: start, poll: poll, set: set, off: off, studies: studies, replaced: replaced, isGone: isGone, free: free, symbolChanged: symbolChanged,
    of: (sym) => (rows[sym] && rows[sym].v) || null,
    row: (sym) => rows[sym] || null, ready: () => !first, onChange: (f) => { subs.push(f); }, written: () => index.map((x) => x.symbol).filter((x, i, l) => l.indexOf(x) === i),
    notes: (sym) => notes[sym] || null, newest: newest, moreNotes: moreNotes, removeNote: removeNote,
    view: view, userStudies: userStudies, ago: ago, html: html,
    // Trang xem thử (tests/jarvis-preview.html) nạp sẵn một dòng, không cần máy chủ.
    demo: function (row, o) { on = true; opts = o; anchor = o.button; anchor.hidden = false; anchor.addEventListener('click', toggle); list = [{ symbol: row.symbol, at: row.layer.at, updated_at: row.updated_at }].concat(o.others || []); put(row); CV().refreshJarvis([row.symbol], true); renderBtn(); },
  };
})();

if (typeof module !== 'undefined') module.exports = VST.jarvis;
