// Trang quản trị: duyệt, khóa, mở khóa, đổi quyền tài khoản, cấp từng mục chức năng (bảng tích chọn).
// Quyền thật sự do RLS trong Supabase kiểm soát; kiểm tra ở đây chỉ để hiển thị.
(function () {
  const auth = VST.auth;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);

  const STATUS_LABEL = { pending: 'Chờ duyệt', active: 'Hoạt động', locked: 'Đã khóa' };
  const ROLE_LABEL = { admin: 'Admin', user: 'Người dùng' };

  const state = { me: null, rows: [], filter: null, search: '', defaults: null, dataDefault: false, saving: {},
    seen: null, seenAt: 0, logins: null }; // seen: { id tài khoản: dòng user_seen } lấy lúc seenAt; null = chưa lấy được (chưa có bảng)
  const COLS = 'id, email, role, status, created_at, pages, powerrank_data';
  // Cột riêng cạnh cột "Xếp hạng cơ bản": bật / tắt xem số liệu có sẵn (bản xem lập từ bộ file admin đã nạp). Lưu ở cột
  // powerrank_data của profiles / page_defaults, máy chủ chặn bằng RLS (mục 6b, 12 supabase/schema.sql).
  const DATA_COL = 'powerrank_data';
  // Các mục cấp được (trừ trang Quản trị, chỉ admin): mỗi mục một cột, kèm danh sách trang mở theo (VST.auth.permColumns).
  const PERM_PAGES = auth.permColumns();
  const DEFAULT_KEY = '__default';
  const SEEN_MS = 30000; // nhịp lấy lại lần online khi trang đang mở

  auth.guard({ admin: true }).then(function (ctx) {
    state.me = ctx.profile;
    auth.mountUserBar($('user-bar'), ctx.profile, 'admin');
    bind();
    load();
    if (VST.mcpKey && $('mcp-key')) VST.mcpKey.mount($('mcp-key'), auth.client, VST.config.supabase.url + '/functions/v1/vst-mcp');
    if (VST.foreignExport && $('foreign-export')) VST.foreignExport.mount($('foreign-export'), auth.client);
    if (VST.priceArchive && $('price-archive')) VST.priceArchive.mount($('price-archive'));
  });

  function bind() {
    $('filter').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-filter]');
      if (!b) return;
      state.filter = b.dataset.filter;
      render();
    });
    $('search').addEventListener('input', function (e) {
      state.search = e.target.value.trim().toLowerCase();
      render();
    });
    $('reload').addEventListener('click', load);
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    $('list').addEventListener('click', onAction);
    $('perm').addEventListener('change', onPermChange);
    $('perm-data').addEventListener('click', onDataAll);
    // Lần online: tự cập nhật khi trang đang hiện. Chỉ đổi chữ tại chỗ, không xếp lại danh sách (tránh nút chạy khỏi ngón tay).
    setInterval(function () { if (!document.hidden && state.seen) refreshSeen(); }, SEEN_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && state.seen) refreshSeen(); });
  }

  // ---------- Đang online / lần online gần nhất (bảng user_seen, js/seen.js) ----------
  async function loadSeen() {
    try {
      const res = await auth.client.from('user_seen').select('user_id, page, seen_at');
      if (res.error) throw res.error;
      const map = {};
      (res.data || []).forEach(function (r) { map[r.user_id] = r; });
      state.seen = map;
      state.seenAt = Date.now();
    } catch (err) { /* giữ số liệu lần trước, tính theo giờ lần trước; chưa có bảng thì không hiện phần này */ }
  }

  // Lần đăng nhập gần nhất theo Supabase Auth (hàm account_logins, chỉ admin gọi được). Chưa có hàm / lỗi: trang như cũ.
  async function loadLogins() {
    try {
      const res = await auth.client.rpc('account_logins');
      if (res.error) throw res.error;
      const map = {};
      (res.data || []).forEach(function (r) { map[r.user_id] = r; });
      state.logins = map;
    } catch (err) { /* giữ số liệu lần trước */ }
  }
  function loginOf(id) { return state.logins ? state.logins[id] : null; }

  async function refreshSeen() {
    await loadSeen();
    paintSeen();
  }

  function seenOf(id) { return VST.seen.status(state.seen[id], state.seenAt, auth.PAGES, loginOf(id)); }

  function seenTitle(id) {
    const r = state.seen[id];
    if (r) return 'Lần online gần nhất: ' + fmtDate(r.seen_at);
    const l = loginOf(id);
    return l && l.active_at ? 'Web còn mở lúc ' + fmtDate(l.active_at) + ' (theo phiên đăng nhập); chưa ghi được trang đang xem' : 'Tài khoản chưa mở web từ khi có phần ghi online';
  }

  function seenHtml(id) {
    if (!state.seen) return '';
    const s = seenOf(id);
    return '<div class="user-seen' + (s.online ? ' is-on' : '') + '" title="' + esc(seenTitle(id)) + '"><i class="seen-dot" aria-hidden="true"></i><span>' + esc(s.text) + '</span></div>';
  }

  function paintSeen() {
    if (!state.seen) return;
    $('list').querySelectorAll('.user-row').forEach(function (el) {
      const box = el.querySelector('.user-seen');
      if (!box) return;
      const s = seenOf(el.dataset.id), t = box.querySelector('span');
      box.classList.toggle('is-on', s.online);
      box.title = seenTitle(el.dataset.id);
      if (t.textContent !== s.text) t.textContent = s.text;
    });
    paintOnline();
  }

  // Số người đang online ở đầu trang; quá 2 phút không lấy được số mới thì ghi rõ số liệu lúc nào.
  function paintOnline() {
    const el = $('online');
    el.hidden = !state.seen;
    if (!state.seen) return;
    const n = VST.seen.count(state.rows, state.seen, state.seenAt), stale = Date.now() - state.seenAt > 120000;
    el.classList.toggle('is-on', n > 0 && !stale);
    el.innerHTML = '<i class="seen-dot" aria-hidden="true"></i>' + n + ' đang online' + (stale ? ' (lúc ' + fmtDate(state.seenAt).slice(-5) + ')' : '');
  }

  async function load() {
    $('reload').disabled = true;
    try {
      const res = await auth.client
        .from('profiles')
        .select(COLS)
        .order('created_at', { ascending: false });
      if (res.error) throw res.error;
      state.rows = res.data || [];
      const def = await auth.client.from('page_defaults').select('pages, ' + DATA_COL).maybeSingle();
      if (def.error) throw def.error;
      state.defaults = def.data ? def.data.pages || [] : [];
      state.dataDefault = !!(def.data && def.data[DATA_COL]);
      await Promise.all([loadSeen(), loadLogins()]);
      if (!state.filter) state.filter = state.rows.some((r) => r.status === 'pending') ? 'pending' : 'all';
      $('notice').hidden = true;
      render();
    } catch (err) {
      notice(auth.errorMessage(err));
      if (!state.rows.length) {
        $('list').innerHTML = '<p class="state-msg is-error">Không tải được danh sách tài khoản.</p>';
        $('perm').innerHTML = '<p class="state-msg is-error">Không tải được bảng quyền.</p>';
      }
    } finally {
      $('reload').disabled = false;
    }
  }

  function render() {
    const counts = { all: state.rows.length, pending: 0, active: 0, locked: 0 };
    state.rows.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
    $('filter').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.filter === state.filter);
      b.querySelector('.count').textContent = '(' + (counts[b.dataset.filter] || 0) + ')';
    });

    paintOnline();
    let rows = state.rows.filter(function (r) {
      return (state.filter === 'all' || r.status === state.filter) &&
        (!state.search || r.email.toLowerCase().includes(state.search));
    });
    if (state.seen) rows = VST.seen.order(rows, state.seen, state.seenAt, state.logins);
    $('list').innerHTML = rows.length ? rows.map(rowHtml).join('') : '<p class="dim center">Không có tài khoản nào.</p>';
    renderPerm();
  }

  // ---------- Quyền từng mục ----------
  // Bảng tích chọn: mỗi tài khoản một dòng (theo ô tìm email), mỗi mục một cột; dòng đầu = mặc định cho tài khoản mới.
  function renderPerm() {
    if (state.defaults == null) return;
    const rows = state.rows.filter((r) => !state.search || r.email.toLowerCase().includes(state.search));
    const head = '<tr><th scope="col" class="perm-acc">Tài khoản</th>' +
      PERM_PAGES.map(function (p) {
        const tip = p.desc + (p.extras.length ? '\nMở kèm: ' + p.extras.join(', ') : '');
        return '<th scope="col" title="' + esc(tip) + '">' + esc(p.label) +
          (p.extras.length ? '<span class="perm-sub">+' + p.extras.length + ' trang</span>' : '') + '</th>' +
          (p.id === 'powerrank' ? '<th scope="col" class="perm-data" title="Bật: mở trang Xếp hạng cơ bản là thấy ngay bảng xếp hạng từ bộ file bạn đã nạp.\nTắt: vẫn mở được trang nhưng phải tự nạp file.">Xem số liệu có sẵn<span class="perm-sub">của Xếp hạng</span></th>' : '');
      }).join('') +
      '<th scope="col">Tất cả</th></tr>';
    const body = [permRow(DEFAULT_KEY, '<b>Mặc định cho tài khoản mới</b>', state.defaults, false, 'perm-default', state.dataDefault)]
      .concat(rows.map(function (r) {
        const admin = r.role === 'admin';
        const label = '<span class="perm-email">' + esc(r.email) + '</span>' +
          (admin ? ' <span class="badge role-admin">Admin</span>' : r.status !== 'active'
            ? ' <span class="badge st-' + esc(r.status) + '">' + esc(STATUS_LABEL[r.status] || r.status) + '</span>' : '');
        return permRow(r.id, label, r.pages || [], admin, '', r[DATA_COL]);
      }));
    $('perm-missing').innerHTML = missingHtml();
    $('perm-extras').innerHTML = extrasHtml();
    $('perm').innerHTML = '<table class="perm-table"><thead>' + head + '</thead><tbody>' + body.join('') + '</tbody></table>' +
      (rows.length ? '' : '<p class="dim center">Không có tài khoản nào.</p>');
  }

  function permRow(key, label, pages, admin, cls, data) {
    const busy = !!state.saving[key];
    const dis = admin || busy ? ' disabled' : '';
    const all = admin || PERM_PAGES.every((p) => auth.hasPerm(pages, p.id));
    const cell = function (id, on, name) {
      return '<td><input type="checkbox" data-page="' + id + '"' + (on ? ' checked' : '') + dis +
        ' aria-label="' + esc(name) + '"></td>';
    };
    const who = key === DEFAULT_KEY ? 'tài khoản mới' : (state.rows.find((r) => r.id === key) || {}).email || '';
    return '<tr data-key="' + esc(key) + '" class="' + cls + (busy ? ' busy' : '') + '"' +
      (admin ? ' title="Admin luôn có mọi mục"' : '') + '>' +
      '<th scope="row" class="perm-acc">' + label + '</th>' +
      PERM_PAGES.map((p) => cell(p.id, admin || auth.hasPerm(pages, p.id), p.label + ' – ' + who) +
        (p.id === 'powerrank' ? '<td class="perm-data' + (admin || auth.hasPerm(pages, p.id) ? '' : ' is-off" title="Cần tích thêm cột Xếp hạng cơ bản thì mới xem được') + '"><input type="checkbox" data-shared' +
          (admin || data ? ' checked' : '') + dis + ' aria-label="' + esc('Xem số liệu xếp hạng có sẵn – ' + who) + '"></td>' : '')).join('') +
      cell('*', all, 'Tất cả các mục – ' + who) + '</tr>';
  }

  // Mục chưa cấp cho tài khoản thường nào và chưa có trong mặc định (thường là mục mới thêm vào web): chỉ báo, không tự cấp.
  function missingHtml() {
    const cols = auth.ungranted(state.rows, state.defaults);
    if (!cols.length) return '';
    const users = state.rows.filter((r) => r.role !== 'admin' && r.status === 'active').length;
    return '<p class="perm-missing" role="status"><b>Mục chưa cấp:</b> ' + cols.map((c) => esc(c.label)).join(', ') +
      (users ? ' chưa mở cho tài khoản thường nào (' + users + ' tài khoản đang hoạt động)' : '') +
      ' và chưa có trong mặc định cho tài khoản mới. Tích ở bảng dưới nếu muốn mở.</p>';
  }

  // Ghi chú dưới bảng: mỗi mục mở kèm những trang nào.
  function extrasHtml() {
    const list = PERM_PAGES.filter((p) => p.extras.length);
    if (!list.length) return '';
    return '<p class="dim small perm-legend-h">Mỗi mục mở kèm các trang:</p><ul class="perm-legend">' +
      list.map((p) => '<li><b>' + esc(p.label) + ':</b> ' + esc(p.extras.join(', ')) + '</li>').join('') + '</ul>';
  }

  async function onPermChange(e) {
    const box = e.target.closest('input[data-page], input[data-shared]');
    if (!box) return;
    const key = box.closest('tr').dataset.key;
    const row = key === DEFAULT_KEY ? null : state.rows.find((r) => r.id === key);
    if (key !== DEFAULT_KEY && (!row || row.role === 'admin')) return;
    const current = row ? row.pages || [] : state.defaults;
    const isData = !box.dataset.page;
    const patch = isData ? { [DATA_COL]: box.checked } : { pages: auth.nextPerms(current, box.dataset.page, box.checked) };
    state.saving[key] = true;
    renderPerm();
    try {
      if (row) {
        const res = await auth.client.from('profiles').update(patch).eq('id', key).select(COLS).single();
        if (res.error) throw res.error;
        Object.assign(row, res.data);
      } else {
        const res = await auth.client.from('page_defaults').update(patch).eq('id', true).select('pages, ' + DATA_COL).single();
        if (res.error) throw res.error;
        state.defaults = res.data.pages || [];
        state.dataDefault = !!res.data[DATA_COL];
      }
      $('notice').hidden = true;
      toast((isData ? (patch[DATA_COL] ? 'Đã bật' : 'Đã tắt') + ' xem số liệu xếp hạng có sẵn: ' : 'Đã lưu quyền: ') + (row ? row.email : 'mặc định cho tài khoản mới'));
    } catch (err) {
      notice(auth.errorMessage(err));
    } finally {
      delete state.saving[key];
      renderPerm();
    }
  }

  // Bật / tắt xem số liệu có sẵn cho mọi tài khoản thường và cho tài khoản mới.
  async function onDataAll(e) {
    const b = e.target.closest('button[data-all]');
    if (!b) return;
    const on = b.dataset.all === 'on';
    const btns = $('perm-data').querySelectorAll('button');
    btns.forEach((x) => { x.disabled = true; });
    try {
      const res = await auth.client.from('profiles').update({ [DATA_COL]: on }).neq('role', 'admin').select(COLS);
      if (res.error) throw res.error;
      (res.data || []).forEach(function (d) { const r = state.rows.find((x) => x.id === d.id); if (r) Object.assign(r, d); });
      const def = await auth.client.from('page_defaults').update({ [DATA_COL]: on }).eq('id', true);
      if (def.error) throw def.error;
      state.dataDefault = on;
      $('notice').hidden = true;
      toast((on ? 'Đã bật' : 'Đã tắt') + ' xem số liệu xếp hạng có sẵn cho mọi tài khoản');
    } catch (err) {
      notice(auth.errorMessage(err));
    } finally {
      btns.forEach((x) => { x.disabled = false; });
      renderPerm();
    }
  }

  function rowHtml(r) {
    const isMe = r.id === state.me.id;
    const actions = [];
    if (!isMe) {
      if (r.status === 'pending') actions.push(btn('approve', 'Duyệt', 'btn-primary'));
      if (r.status !== 'locked') actions.push(btn('lock', 'Khóa', 'btn-danger'));
      if (r.status === 'locked') actions.push(btn('unlock', 'Mở khóa'));
      actions.push(r.role === 'admin' ? btn('demote', 'Bỏ quyền admin') : btn('promote', 'Đặt làm admin'));
    }
    return '<div class="user-row" data-id="' + esc(r.id) + '">' +
      '<div class="user-info">' +
        '<div class="user-email">' + esc(r.email) + (isMe ? ' <span class="dim">(bạn)</span>' : '') + '</div>' +
        seenHtml(r.id) +
        '<div class="user-meta">' +
          '<span class="badge st-' + esc(r.status) + '">' + esc(STATUS_LABEL[r.status] || r.status) + '</span>' +
          '<span class="badge role-' + esc(r.role) + '">' + esc(ROLE_LABEL[r.role] || r.role) + '</span>' +
          '<span class="dim">Đăng ký ' + fmtDate(r.created_at) + '</span>' +
          loginHtml(r.id) +
        '</div>' +
      '</div>' +
      '<div class="user-actions">' + (isMe ? '<span class="dim small">Không thể tự sửa tài khoản của mình</span>' : actions.join('')) + '</div>' +
      '</div>';
  }

  function loginHtml(id) {
    const l = loginOf(id);
    return l ? '<span class="dim user-login">' + (l.signed_in_at ? 'Đăng nhập gần nhất ' + fmtDate(l.signed_in_at) : 'Chưa từng đăng nhập') + '</span>' : '';
  }

  function btn(action, label, cls) {
    return '<button type="button" class="btn btn-sm ' + (cls || '') + '" data-action="' + action + '">' + label + '</button>';
  }

  const ACTIONS = {
    approve: { patch: { status: 'active' }, done: 'Đã duyệt' },
    lock: { patch: { status: 'locked' }, done: 'Đã khóa', confirm: 'Khóa tài khoản {email}? Người này sẽ không vào được dashboard.' },
    unlock: { patch: { status: 'active' }, done: 'Đã mở khóa' },
    promote: { patch: { role: 'admin' }, done: 'Đã đặt làm admin', confirm: 'Đặt {email} làm admin? Người này sẽ quản lý được mọi tài khoản.' },
    demote: { patch: { role: 'user' }, done: 'Đã bỏ quyền admin', confirm: 'Bỏ quyền admin của {email}?' },
  };

  async function onAction(e) {
    const b = e.target.closest('button[data-action]');
    if (!b) return;
    const id = b.closest('.user-row').dataset.id;
    const row = state.rows.find((r) => r.id === id);
    const act = ACTIONS[b.dataset.action];
    if (!row || !act) return;
    if (act.confirm && !window.confirm(act.confirm.replace('{email}', row.email))) return;

    b.closest('.user-actions').querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try {
      const res = await auth.client.from('profiles').update(act.patch).eq('id', id)
        .select(COLS).single();
      if (res.error) throw res.error;
      Object.assign(row, res.data);
      $('notice').hidden = true;
      render();
      toast(act.done + ': ' + row.email);
    } catch (err) {
      notice(auth.errorMessage(err));
      render();
    }
  }

  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function notice(text) {
    $('notice-text').textContent = text;
    $('notice').hidden = false;
  }

  let toastTimer;
  function toast(text) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }
})();
