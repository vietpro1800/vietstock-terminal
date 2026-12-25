// Danh mục theo dõi nổi ở khung ứng dụng (máy tính từ 1200px): ngăn bên phải mở được ở mọi trang (nút trên thanh, Alt+W,
// lệnh trong ô tìm nhanh). Danh sách = danh mục theo dõi của Đồ thị kỹ thuật (localStorage 'vst.board.v1' = { list },
// chưa lưu thì VST.config.boardSymbols). Giá: nến ngày VndirectSource (giá cuối + so với phiên trước), cổ phiếu cập nhật
// realtime qua VST.SsiBoardFeed khi ngăn đang mở và tab đang hiện. Bấm dòng → Đồ thị kỹ thuật (khi chia đôi màn hình mà
// Đồ thị đang ghim bên phải thì chỉ đổi mã bên đó). Chuột phải / rê chuột: menu và thẻ xem nhanh của js/sym-menu.js.
// Trạng thái mở lưu 'vst.shell.wl.v1'. Hàm thuần: VST.shellWatch.rows(list, quotes).
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const KEY = 'vst.board.v1', OPEN_KEY = 'vst.shell.wl.v1', MAX = 100;
  const RE = /^[A-Z0-9]{2,10}$/;

  // Dòng hiển thị: [{ symbol, price, chg, pct }] theo thứ tự danh mục; mã chưa có giá giữ null. Hàm thuần.
  function rows(list, quotes) {
    const q = quotes || {};
    return (list || []).map(function (s) {
      const x = q[s] || {};
      return { symbol: s, price: x.price == null ? null : x.price, chg: x.chg == null ? null : x.chg, pct: x.pct == null ? null : x.pct };
    });
  }
  // Danh mục đọc từ localStorage (đã dọn): mã hợp lệ, không trùng, tối đa 100.
  function clean(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (s) {
      const v = String(s || '').trim().toUpperCase();
      if (RE.test(v) && out.indexOf(v) < 0 && out.length < MAX) out.push(v);
    });
    return out;
  }
  // Thêm mã lên đầu (như TradingView); trả { list, error }. Hàm thuần.
  function add(l, sym) {
    const cur = clean(l), v = String(sym || '').trim().toUpperCase();
    if (!RE.test(v)) return { list: cur, error: 'Mã không hợp lệ.' };
    if (cur.indexOf(v) >= 0) return { list: cur, error: v + ' đã có trong danh mục.' };
    if (cur.length >= MAX) return { list: cur, error: 'Danh mục tối đa ' + MAX + ' mã.' };
    return { list: [v].concat(cur), error: null };
  }
  // Sắp xếp dùng chung với danh mục của Đồ thị kỹ thuật (js/board.js, localStorage 'vst.board.sort.v1' = { key, dir }):
  // key '' = theo thứ tự danh mục; dòng thiếu số liệu xuống cuối. Chạm cùng cột: giảm dần → tăng dần → bỏ (Mã: tăng → giảm → bỏ). Hàm thuần.
  const SORT_KEY = 'vst.board.sort.v1', SORT_COLS = ['symbol', 'price', 'chg', 'pct'];
  function cleanSort(s) { const key = s && SORT_COLS.indexOf(s.key) >= 0 ? s.key : ''; return { key: key, dir: key && s.dir > 0 ? 1 : -1 }; }
  function nextSort(cur, key) {
    const c = cleanSort(cur), first = key === 'symbol' ? 1 : -1;
    if (c.key !== key) return { key: key, dir: first };
    if (c.dir === first) return { key: key, dir: -first };
    return { key: '', dir: -1 };
  }
  function sortRows(rs, sort) {
    const c = cleanSort(sort), out = rs.map(function (r, i) { return { r: r, i: i }; });
    out.sort(function (a, b) {
      if (!c.key) return a.i - b.i;
      if (c.key === 'symbol') return c.dir * String(a.r.symbol).localeCompare(String(b.r.symbol)) || a.i - b.i;
      const x = a.r[c.key], y = b.r[c.key], nx = x == null || !isFinite(x), ny = y == null || !isFinite(y);
      if (nx || ny) return (nx ? 1 : 0) - (ny ? 1 : 0) || a.i - b.i;
      return c.dir * (x - y) || a.i - b.i;
    });
    return out.map(function (x) { return x.r; });
  }
  function readSort() { try { return cleanSort(JSON.parse(localStorage.getItem(SORT_KEY))); } catch (e) { return cleanSort(null); } }

  VST.shellWatch = { rows: rows, clean: clean, add: add, cleanSort: cleanSort, nextSort: nextSort, sortRows: sortRows };
  if (typeof document === 'undefined' || !document.body || !document.body.classList.contains('shell')) return;

  const mq = window.matchMedia ? window.matchMedia('(min-width: 1200px)') : null;
  const quotes = {};
  let box = null, open = false, feed = null, loaded = {}, list = [];

  function read() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) { v = null; }
    return v && Array.isArray(v.list) ? clean(v.list) : clean((VST.config && VST.config.boardSymbols) || []);
  }
  function write(l) {
    list = clean(l);
    try { localStorage.setItem(KEY, JSON.stringify({ list: list })); } catch (e) { /* bỏ qua */ }
    render(); loadDaily(); live(!document.hidden);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  const NFS = {}; // bộ định dạng dựng sẵn theo số chữ số thập phân (toLocaleString kèm tùy chọn chậm, gọi mỗi lần có giá)
  function fmt(v, d) { return v == null || !isFinite(v) ? '–' : (NFS[d] || (NFS[d] = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(Number(v)); }
  function cls(v) { return v == null || !isFinite(v) || Math.abs(v) < 1e-9 ? 'ref' : v > 0 ? 'up' : 'down'; }
  // Cổ phiếu VN chạm trần / sàn: tím / xanh lam như Bảng giá (VST.priceboard, sàn theo VST.universe); còn lại theo +/-.
  function rowCls(r) {
    const base = cls(r.chg), pb = VST.priceboard, info = VST.universe && VST.universe.info && VST.universe.info[r.symbol];
    if (!pb || !info || !(r.price > 0) || r.chg == null || !(r.price - r.chg > 0)) return base;
    const ref = r.price - r.chg, lim = pb.priceLimits(ref, VST.exchanges ? VST.exchanges.of(r.symbol, info.exchange, r.time) : info.exchange);
    return pb.priceClass(r.price, ref, lim.ceil, lim.floor) || base;
  }
  function isStock(s) { return !!(VST.universe && VST.universe.info && VST.universe.info[s]); }

  if (VST.journalHolds) VST.journalHolds.onChange(function () { render(); });

  // "Theo dõi từ dd/mm/yyyy" khi biết ngày thêm mã (VST.watchStore.since, js/watch-store.js); danh mục nổi chỉ có 10 phiên nên không tính %.
  let sinceMap = null, sinceAt = 0;
  function sinceTip(sym) {
    const WS = VST.watchStore;
    if (!WS || !WS.since) return '';
    if (!sinceMap || Date.now() - sinceAt > 5000) { sinceMap = WS.since(); sinceAt = Date.now(); }
    const t = sinceMap[sym];
    if (!(t > 0)) return '';
    const d = new Date(t + 7 * 3600000), p = (n) => String(n).padStart(2, '0');
    return 'Theo dõi từ ' + p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  function render() {
    if (!box) return;
    const body = box.querySelector('tbody');
    const sort = readSort(), rs = sortRows(rows(list, quotes), sort);
    box.querySelectorAll('th[data-sort]').forEach(function (th) {
      const on = th.dataset.sort === sort.key || (sort.key === 'chg' && th.dataset.sort === 'pct');
      th.setAttribute('aria-sort', on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');
      th.querySelector('i').textContent = on ? (sort.dir > 0 ? '▲' : '▼') : '';
    });
    const cnt = box.querySelector('.swl-count');
    if (cnt) cnt.textContent = rs.length ? '(' + rs.length + (rs.length >= MAX - 10 ? '/' + MAX : '') + ')' : '';
    body.innerHTML = rs.length ? rs.map(function (r) {
      const d = r.price != null && r.price >= 1000 ? 0 : 2, c = rowCls(r);
      const cn0 = VST.companyNames && VST.companyNames.get(r.symbol), st = sinceTip(r.symbol), cn = [cn0, st].filter(Boolean).join('\n');
      const JH = VST.journalHolds, hb = JH && JH.get() && JH.badge(r.symbol, r.price);
      return '<tr data-sym="' + esc(r.symbol) + '" tabindex="0"><td class="swl-s"' + (cn ? ' title="' + esc(cn) + '"' : '') + '>' + esc(r.symbol) +
        (hb ? ' <i class="wl-held ' + (hb.up ? 'up' : 'down') + '" title="' + esc(hb.tip) + '" aria-label="' + esc(hb.tip) + '">●</i>' : '') + '</td>' +
        '<td class="num ' + c + '">' + fmt(r.price, d) + '</td>' +
        '<td class="num ' + c + '">' + (r.pct == null ? '–' : (r.pct > 0 ? '+' : '') + fmt(r.pct, 2) + '%') + '</td>' +
        '<td class="swl-del-c"><button type="button" class="swl-del" data-del="' + esc(r.symbol) + '" aria-label="Bỏ ' + esc(r.symbol) + ' khỏi danh mục">×</button></td></tr>';
    }).join('') : '<tr><td colspan="4"><p class="state-msg is-empty">Danh mục trống. Gõ mã vào ô phía trên, hoặc chuột phải vào một mã ở trang bất kỳ → Thêm vào danh mục theo dõi.</p></td></tr>';
  }

  function flash(sym, up) {
    const tr = box && box.querySelector('tr[data-sym="' + sym + '"]');
    if (!tr) return;
    tr.classList.remove('px-flash-up', 'px-flash-down');
    void tr.offsetWidth;
    tr.classList.add(up ? 'px-flash-up' : 'px-flash-down');
  }

  async function loadDaily() {
    if (!VST.VndirectSource) return;
    const src = new VST.VndirectSource();
    const todo = list.filter((s) => !loaded[s] || Date.now() - loaded[s] > 300000);
    for (let i = 0; i < todo.length; i += 4) {
      await Promise.all(todo.slice(i, i + 4).map(async function (s) {
        try {
          const b = await src.getHistory(s, { resolution: 'D', days: 10 });
          if (!b || !b.length) return;
          const last = b[b.length - 1], prev = b.length > 1 ? b[b.length - 2] : null;
          if (!quotes[s] || !quotes[s].live) quotes[s] = { price: last.close, chg: prev ? last.close - prev.close : null, pct: prev ? (last.close / prev.close - 1) * 100 : null };
          loaded[s] = Date.now();
        } catch (e) { /* mã không có dữ liệu: để trống */ }
      }));
      if (open) render();
    }
  }

  function live(on) {
    if (!VST.SsiBoardFeed) return;
    if (!feed) feed = new VST.SsiBoardFeed();
    const syms = on ? list.filter(isStock) : [];
    feed.watch(syms, function (q) {
      if (!q || !q.symbol || !(q.price > 0)) return;
      const old = quotes[q.symbol];
      quotes[q.symbol] = { price: q.price, chg: q.change, pct: q.pct, live: true };
      if (!open) return;
      render();
      if (old && old.price != null && old.price !== q.price) flash(q.symbol, q.price > old.price);
    });
  }

  function build() {
    const frames = document.getElementById('shell-frames');
    if (!frames || box) return;
    const wrap = document.createElement('div');
    wrap.className = 'shell-body';
    frames.parentNode.insertBefore(wrap, frames);
    wrap.appendChild(frames);
    box = document.createElement('aside');
    box.className = 'shell-wl';
    box.id = 'shell-wl';
    box.setAttribute('aria-label', 'Danh mục theo dõi');
    box.hidden = true;
    box.innerHTML = '<div class="swl-head"><b>Danh mục theo dõi <span class="swl-count dim"></span></b><span class="swl-live dim"></span>' +
      '<button type="button" class="swl-x" data-act="close" title="Đóng (Alt+W)" aria-label="Đóng danh mục">×</button></div>' +
      '<form class="swl-add" autocomplete="off"><input class="input" maxlength="600" placeholder="Thêm mã, vd. HPG" title="Gõ mã hoặc tên công ty; dán nhiều mã cách nhau bằng dấu phẩy để thêm cả danh sách" aria-label="Thêm mã vào danh mục" spellcheck="false">' +
        '<button type="submit" class="btn btn-sm">Thêm</button></form>' +
      '<p class="swl-msg dim" role="status" aria-live="polite" hidden></p>' +
      '<div class="swl-scroll"><table class="swl-table"><thead><tr><th data-sort="symbol" title="Bấm để sắp xếp (dùng chung với danh mục ở Đồ thị kỹ thuật)">Mã <i></i></th><th class="num" data-sort="price" title="Bấm để sắp xếp">Giá <i></i></th><th class="num" data-sort="pct" title="Bấm để sắp xếp">% <i></i></th><th></th></tr></thead><tbody></tbody></table></div>' +
      '<p class="swl-foot dim">Bấm mã để mở Đồ thị kỹ thuật · chuột phải để xem thêm.</p>';
    wrap.appendChild(box);
    box.querySelector('.swl-add').addEventListener('submit', function (e) {
      e.preventDefault();
      const inp = this.querySelector('input');
      let v = inp.value.trim().toUpperCase();
      // Gõ tên công ty ("hoa phat") khi chữ gõ không phải mã cổ phiếu VN đã biết → mã khớp.
      const info = VST.universe && VST.universe.info;
      // Dán cả danh sách ("HPG, FPT, VNM"): thêm mọi mã hợp lệ lên đầu theo thứ tự dán.
      const WS = VST.watchStore;
      const parts = WS ? WS.split(inp.value, (w) => !!(info && info[w.toUpperCase()])) : null;
      if (parts) {
        const syms = parts.map(function (p) {
          let x = p.trim().toUpperCase();
          if (info && VST.companyNames && !info[x.replace(/\s+/g, '')]) { const n = VST.companyNames.find(p, info); if (n) x = n; }
          return x;
        }).filter((x) => RE.test(x));
        const r = WS.addFront(read(), syms);
        if (!r.added.length) { inp.setCustomValidity(r.full ? 'Danh mục đã đủ ' + WS.MAX + ' mã.' : syms.length ? 'Các mã này đã có trong danh mục.' : 'Không có mã hợp lệ.'); inp.reportValidity(); setTimeout(() => inp.setCustomValidity(''), 1500); return; }
        write(r.list); inp.value = '';
        return;
      }
      if (info && VST.companyNames && !info[v.replace(/\s+/g, '')]) { const byName = VST.companyNames.find(inp.value, info); if (byName) v = byName; }
      if (!RE.test(v)) { inp.focus(); return; }
      const r = add(read(), v);
      if (r.error) { inp.setCustomValidity(r.error); inp.reportValidity(); setTimeout(() => inp.setCustomValidity(''), 1500); return; }
      write(r.list); inp.value = '';
    });
    box.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="close"]')) { toggle(false); return; }
      const th = e.target.closest('th[data-sort]');
      if (th) { try { localStorage.setItem(SORT_KEY, JSON.stringify(nextSort(readSort(), th.dataset.sort))); } catch (er) { /* bỏ qua */ } render(); return; }
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        const sym = del.dataset.del, before = read(), at = before.indexOf(sym);
        write(before.filter((x) => x !== sym));
        // Danh mục dùng chung với Bảng giá, Đồ thị kỹ thuật: bỏ nhầm thì Hoàn tác đưa mã về chỗ cũ.
        const msg = box.querySelector('.swl-msg');
        if (msg && at >= 0) {
          msg.hidden = false; msg.textContent = 'Đã bỏ ' + sym + '. ';
          const u = document.createElement('button');
          u.type = 'button'; u.className = 'wl-undo'; u.textContent = 'Hoàn tác';
          u.addEventListener('click', function (ev) {
            ev.stopPropagation();
            const cur = read();
            if (cur.indexOf(sym) < 0 && cur.length >= MAX) { msg.textContent = 'Danh mục đã đủ ' + MAX + ' mã.'; return; }
            if (cur.indexOf(sym) < 0) { cur.splice(Math.min(at, cur.length), 0, sym); write(cur); }
            msg.hidden = true;
          });
          msg.appendChild(u);
        }
        return;
      }
      const tr = e.target.closest('tr[data-sym]');
      if (tr && VST.shell) VST.shell.open('dashboard', '?symbol=' + encodeURIComponent(tr.dataset.sym));
    });
    box.addEventListener('keydown', function (e) {
      const tr = e.target.closest && e.target.closest('tr[data-sym]');
      if (tr && e.key === 'Enter' && VST.shell) VST.shell.open('dashboard', '?symbol=' + encodeURIComponent(tr.dataset.sym));
    });
  }

  function toggle(on) {
    if (on == null) on = !open;
    if (on && mq && !mq.matches) on = false;
    build();
    open = !!on;
    box.hidden = !open;
    document.body.classList.toggle('has-wl', open);
    try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch (e) { /* bỏ qua */ }
    const b = document.getElementById('shell-wl-btn');
    if (b) b.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) {
      list = read(); render(); loadDaily(); live(!document.hidden);
      if (VST.companyNames) VST.companyNames.load().then(function () { if (open) render(); }).catch(function () {}); // tên công ty khi rê chuột vào mã
    } else live(false);
    try { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 30); } catch (e) { /* bỏ qua */ }
  }

  function setupButton() {
    const theme = document.getElementById('shell-theme-btn');
    if (!theme || document.getElementById('shell-wl-btn')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'shell-wl-btn';
    b.className = 'shell-fx-btn shell-wl-btn';
    b.title = 'Danh mục theo dõi nổi (Alt+W)';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h10M4 12h10M4 18h7M17 8l2 2 3-4M17 17l1.5-3 1.5 3"/></svg><span class="sr-only">Danh mục theo dõi nổi</span>';
    b.addEventListener('click', function () { toggle(); });
    theme.parentNode.insertBefore(b, theme);
  }

  window.addEventListener('storage', function (e) {
    if (e.key === KEY && open) { list = read(); render(); loadDaily(); live(!document.hidden); }
    if (e.key === SORT_KEY && open) render();
  });
  window.addEventListener('vst:watch', function () { if (open) { list = read(); render(); loadDaily(); live(!document.hidden); } });
  document.addEventListener('visibilitychange', function () { if (open) live(!document.hidden); });
  if (mq) {
    const onMq = function () { if (!mq.matches && open) toggle(false); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
  }
  document.addEventListener('keydown', function (e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW') { e.preventDefault(); toggle(); }
  });
  // Đợi khung đăng nhập xong (html bỏ auth-checking) rồi mới gắn nút / mở lại theo lần trước.
  (function wait(n) {
    if (document.documentElement.classList.contains('auth-checking') && n < 200) { setTimeout(function () { wait(n + 1); }, 150); return; }
    if (document.documentElement.classList.contains('auth-checking')) return;
    setupButton();
    let was = false;
    try { was = localStorage.getItem(OPEN_KEY) === '1'; } catch (e) { was = false; }
    if (was) setTimeout(function () { toggle(true); }, 1200);
  })(0);
  VST.shellWatch.toggle = toggle;
  if (VST.shell) VST.shell.watch = function () { toggle(); };
  VST.shellWatch.isOpen = function () { return open; };
})();
