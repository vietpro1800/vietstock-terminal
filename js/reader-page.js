// Trang đọc báo: gộp tin từ RSS các báo (VnEconomy, CafeF, Vietstock, Investing, Reuters, Bloomberg…) theo chuyên mục,
// lọc theo báo và từ khóa. Hàm xử lý tin ở js/reader.js, lấy dữ liệu qua VST.FeedSource / VST.NewsSource (data.js).
// Chỉ chạy sau khi xác nhận đã đăng nhập và tài khoản đang hoạt động.
VST.auth.guard().then(function (ctx) {
  const rcfg = VST.config.reader;
  const rd = VST.reader;
  const esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'vst.reader.v1';
  const CAT_LABEL = {};
  rcfg.categories.forEach((c) => { CAT_LABEL[c.id] = c.label; });
  CAT_LABEL.saved = 'Đã lưu';
  CAT_LABEL.watch = 'Mã theo dõi';
  const MINE_KEY = 'vst.reader.saved.v1'; // { saved: [tin gọn], read: [link] }

  const feeds = new VST.FeedSource({ proxies: rcfg.proxies, cacheMs: rcfg.cacheMinutes * 60000 });

  const prefs = loadPrefs();
  const state = {
    cat: CAT_LABEL[prefs.cat] ? prefs.cat : 'all',
    off: new Set(Array.isArray(prefs.off) ? prefs.off : []), // id báo đang tắt
    q: '',
    lists: {},      // khóa feed → tin đã gắn báo/mục
    failed: {},     // id báo → số feed lỗi
    items: [],      // tin đã gộp
    shown: rcfg.pageSize,
    loading: false,
    token: 0,
    lastLoad: 0,
    saved: [],
    lastHits: [],
    read: [],
    unread: !!prefs.unread, // chỉ hiện tin chưa đọc
  };
  (function () {
    let m = {};
    try { m = JSON.parse(localStorage.getItem(MINE_KEY)) || {}; } catch (e) { /* dữ liệu hỏng: bỏ */ }
    state.saved = rd.cleanSaved(m.saved);
    state.read = rd.markRead(m.read, null);
  })();

  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'reader');
  buildControls();
  load(false);
  if (state.cat === 'watch') loadNames();
  setInterval(function () { if (!state.loading) load(true); }, rcfg.refreshMs);
  setInterval(renderList, 60000); // cập nhật "x phút trước"

  // ---------- Điều khiển ----------

  function buildControls() {
    $('rd-cats').innerHTML = rcfg.categories.map((c) =>
      '<button type="button" data-cat="' + c.id + '">' + esc(c.label) + '</button>').join('') +
      '<button type="button" data-cat="watch" title="Tin nhắc tới mã trong danh mục theo dõi (Bảng giá, Đồ thị kỹ thuật) và mã đang nắm theo Nhật ký lệnh">★ Mã theo dõi</button>' +
      '<button type="button" data-cat="saved">★ Đã lưu <span id="rd-saved-n" class="count"></span></button>';
    $('rd-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.rd-save');
      if (btn) {
        e.preventDefault();
        const link = btn.dataset.link;
        const it = state.items.find((x) => x.link === link) || state.saved.find((x) => x.link === link);
        state.saved = rd.toggleSaved(state.saved, it);
        saveMine();
        renderList();
        return;
      }
      const sb = e.target.closest('.rd-sym');
      if (sb) { if (VST.nav && VST.nav.open) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(sb.dataset.sym)); return; }
      const a = e.target.closest('a.rd-link');
      if (a) {
        state.read = rd.markRead(state.read, a.getAttribute('href'));
        saveMine();
        const art = a.closest('.rd-item');
        if (art) art.classList.add('rd-read');
        // Cập nhật số "chưa đọc" và nút Đã đọc hết; đang lọc "Chỉ tin chưa đọc" thì giữ tin vừa bấm tại chỗ tới lần vẽ sau.
        if (!state.unread) setTimeout(renderList, 0);
      }
    });
    $('rd-cats').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-cat]');
      if (!b) return;
      state.cat = b.dataset.cat;
      state.shown = rcfg.pageSize;
      savePrefs();
      render();
      if (state.cat === 'watch') loadNames();
      listTop();
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });

    $('rd-sources').innerHTML = rcfg.sources.map((s) =>
      '<label class="chip"><input type="checkbox" data-src="' + s.id + '"' + (state.off.has(s.id) ? '' : ' checked') + '>' +
      '<span>' + esc(s.name) + '</span><span class="count" data-count="' + s.id + '"></span></label>').join('');
    $('rd-sources').addEventListener('change', function (e) {
      const id = e.target.dataset.src;
      if (!id) return;
      if (e.target.checked) state.off.delete(id); else state.off.add(id);
      state.shown = rcfg.pageSize;
      savePrefs();
      render();
      listTop();
    });
    $('rd-all').addEventListener('click', function () {
      state.off.clear();
      $('rd-sources').querySelectorAll('input[data-src]').forEach((i) => { i.checked = true; });
      savePrefs();
      render();
    });

    let timer = 0;
    // Tên công ty cho ô tìm (gõ mã ra cả tin ghi tên): tải lần đầu bấm vào ô, xong thì lọc lại nếu đang có chữ gõ.
    $('rd-search').addEventListener('focus', function () {
      if (VST.companyNames) VST.companyNames.load().then(function () { if (state.q) render(); }).catch(function () {});
    }, { once: true });
    $('rd-search').addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = $('rd-search').value;
        state.shown = rcfg.pageSize;
        render();
        listTop();
      }, 200);
    });

    $('rd-reload').addEventListener('click', function () { load(true); });
    $('rd-unread').checked = state.unread;
    $('rd-unread').addEventListener('change', function () { state.unread = this.checked; state.shown = rcfg.pageSize; savePrefs(); renderList(); });
    $('rd-markall').addEventListener('click', function () {
      const links = state.lastHits.filter((it) => state.read.indexOf(it.link) < 0).map((it) => it.link);
      if (!links.length) return;
      state.read = rd.markAllRead(state.read, links);
      saveMine();
      renderList();
    });
    $('rd-more').addEventListener('click', function () { state.shown += rcfg.pageSize; renderList(); });
    $('notice-close').addEventListener('click', function () { $('notice').hidden = true; });
    // Ảnh bị báo chặn tải từ trang khác: bỏ ảnh, giữ tin.
    $('rd-list').addEventListener('error', function (e) {
      if (e.target.tagName === 'IMG') e.target.closest('.rd-thumb').remove();
    }, true);
  }

  // Màn rộng: danh sách tin cuộn trong khung riêng → đổi chuyên mục / nguồn / từ khóa thì về đầu danh sách.
  function listTop() {
    const box = $('rd-scroll');
    if (box) box.scrollTop = 0;
  }

  // ---------- Tải tin ----------

  // Mỗi feed RSS là một tác vụ; tin hiện dần khi từng feed về. force: bỏ qua bộ nhớ đệm.
  async function load(force) {
    const token = ++state.token;
    state.loading = true;
    state.failed = {};
    const tasks = [];
    rcfg.sources.forEach(function (src) {
      if (src.crawler) tasks.push({ key: src.id, src: src, run: (s) => loadCrawler(s, force) });
      else src.feeds.forEach((f) => tasks.push({ key: f.url, src: src, run: () => feeds.getFeed(f.url, force).then((it) => rd.tag(it, src, f.cat)) }));
    });
    let done = 0;
    setStatus('loading', 'Đang tải tin… 0/' + tasks.length);
    render();

    let next = 0;
    async function worker() {
      while (next < tasks.length) {
        const t = tasks[next++];
        try {
          const items = await t.run(t.src);
          if (token !== state.token) return;
          state.lists[t.key] = items;
        } catch (err) {
          if (token !== state.token) return;
          if (!state.lists[t.key]) state.failed[t.src.id] = (state.failed[t.src.id] || 0) + 1;
        }
        done++;
        setStatus('loading', 'Đang tải tin… ' + done + '/' + tasks.length);
        rebuild();
      }
    }
    const n = Math.min(rcfg.batchSize, tasks.length);
    await Promise.all(Array.from({ length: n }, worker));
    if (token !== state.token) return;

    state.loading = false;
    state.lastLoad = Date.now();
    rebuild();
    if (!state.items.length) {
      setStatus('error', 'Không tải được tin');
      showNotice('Không tải được tin từ các báo. Có thể do mạng hoặc máy chủ trung gian đang quá tải — vui lòng thử lại sau.');
    } else {
      $('notice').hidden = true;
      setStatus('ok', 'Cập nhật ' + fmtClock(state.lastLoad));
    }
  }

  // Kho news-crawler: tin Vietstock gắn vào báo Vietstock, các báo khác vào nhóm "Tổng hợp VN".
  // force (nút Tải lại / tự làm mới): đọc lại file hôm nay trong bộ nhớ đệm chung → mọi trang khác cũng thấy tin mới.
  async function loadCrawler(src, force) {
    const items = await new VST.NewsSource().getDays(0, rcfg.crawlerDays, force);
    const byName = {};
    rcfg.sources.forEach((s) => { byName[rd.fold(s.name)] = s; });
    return items.map(function (it) {
      const own = byName[rd.fold(it.source)];
      return rd.tag([it], own && !own.crawler ? own : src, src.cat)[0];
    });
  }

  function rebuild() {
    // Feed RSS trước để tin trùng giữ chuyên mục của báo; tin news-crawler sau.
    const keys = Object.keys(state.lists).sort((a, b) => (a === 'crawler') - (b === 'crawler'));
    state.items = rd.merge(keys.map((k) => state.lists[k]));
    render();
  }

  // ---------- Hiển thị ----------

  // Từ gõ là mã cổ phiếu 3 ký tự có tên công ty → tên gọi ngắn ("hpg" → ["hoa phat"]).
  // Tên công ty (để khớp tin ghi "Hòa Phát" với mã HPG): tải một lần, xong thì lọc lại.
  function loadNames() {
    if (VST.companyNames) VST.companyNames.load().then(function () { if (state.cat === 'watch') render(); }).catch(function () {});
  }
  // Mục "Mã theo dõi": cổ phiếu VN trong danh mục chung (js/watch-store.js), mã đang nắm theo Nhật ký lệnh (js/journal-holds.js)
  // và tên thương hiệu của từng mã ("hoa phat").
  if (VST.journalHolds) VST.journalHolds.onChange(function () { if (state.cat === 'watch') render(); });
  function watchOpts() {
    if (state.cat !== 'watch') return {};
    return myWatch();
  }
  // Mã trong danh mục theo dõi và mã đang nắm, kèm tên thương hiệu (nếu đã có tên công ty trên máy).
  function myWatch() {
    const info = VST.universe && VST.universe.info;
    const held = VST.journalHolds ? Object.keys(VST.journalHolds.get() || {}) : [];
    const syms = (VST.watchStore ? VST.watchStore.list() : []).concat(held)
      .filter((s, i, a) => a.indexOf(s) === i && (info ? info[s] : /^[A-Z0-9]{3}$/.test(s)));
    const names = {};
    if (VST.companyNames) syms.forEach((s) => { const b = rd.brand(VST.companyNames.get(s)); if (b) names[s] = b; });
    return { watch: syms, names: names };
  }

  function brandOf(term) {
    if (!/^[a-z0-9]{3}$/.test(term) || !VST.companyNames) return null;
    const b = rd.brand(VST.companyNames.get(term));
    return b ? [b] : null;
  }

  function render() {
    $('rd-cats').querySelectorAll('button').forEach(function (b) {
      const on = b.dataset.cat === state.cat;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });

    const isSaved = state.cat === 'saved';
    const inCat = rd.filter(isSaved ? state.saved : state.items, Object.assign({ cat: isSaved ? 'all' : state.cat }, watchOpts()));
    const counts = {};
    inCat.forEach((it) => { counts[it.sourceId] = (counts[it.sourceId] || 0) + 1; });
    rcfg.sources.forEach(function (s) {
      const el = $('rd-sources').querySelector('[data-count="' + s.id + '"]');
      if (el) el.textContent = counts[s.id] ? counts[s.id] : (state.failed[s.id] && !state.loading ? '!' : '');
    });

    const failed = rcfg.sources.filter((s) => state.failed[s.id] && !counts[s.id] && !state.items.some((it) => it.sourceId === s.id));
    $('rd-failed').hidden = state.loading || !failed.length;
    $('rd-failed').innerHTML = failed.length ? 'Chưa tải được: ' + failed.map((s) =>
      '<a href="' + esc(s.home) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a>').join(', ') +
      ' (mở trang báo để xem trực tiếp).' : '';

    renderList();
  }

  function renderList() {
    const sources = new Set(rcfg.sources.filter((s) => !state.off.has(s.id)).map((s) => s.id));
    const isSaved = state.cat === 'saved';
    let hits = isSaved ? rd.filter(state.saved, { q: state.q, alias: brandOf })
      : rd.filter(state.items, Object.assign({ cat: state.cat, sources: sources, q: state.q, alias: brandOf }, watchOpts()));
    const readSet = new Set(state.read);
    const all = hits.length, unreadN = isSaved ? 0 : hits.filter((it) => !readSet.has(it.link)).length;
    state.lastHits = isSaved ? [] : hits;
    if (state.unread && !isSaved) hits = hits.filter((it) => !readSet.has(it.link));
    const page = hits.slice(0, state.shown);
    const savedSet = new Set(state.saved.map((x) => x.link));
    $('rd-markall').hidden = isSaved || !unreadN;
    $('rd-unread').parentNode.hidden = isSaved;
    $('rd-saved-n').textContent = state.saved.length ? state.saved.length : '';

    if (isSaved) {
      $('rd-summary').textContent = state.saved.length
        ? hits.length + ' tin đã lưu' + (state.q.trim() ? ' khớp “' + state.q.trim() + '”' : '') + ' (lưu trên máy này)'
        : 'Chưa lưu tin nào. Bấm ☆ ở góc tin để lưu đọc sau.';
    } else if (!state.items.length) {
      $('rd-summary').textContent = state.loading ? 'Đang tải tin…' : 'Chưa có tin.';
    } else {
      $('rd-summary').textContent = state.unread && all && !hits.length ? 'Đã đọc hết ' + all + ' tin đang lọc.'
        : hits.length
        ? hits.length + (state.unread ? ' tin chưa đọc' : ' tin') + (state.cat !== 'all' ? ' mục ' + CAT_LABEL[state.cat] : '') + (state.q.trim() ? ' khớp “' + state.q.trim() + '”' : '') +
          (!state.unread && unreadN < all ? ' (' + unreadN + ' chưa đọc)' : '')
        : state.cat === 'watch' && !state.q.trim() ? 'Chưa có tin nào nhắc tới mã trong danh mục theo dõi hoặc mã đang nắm.'
        : 'Không có tin phù hợp. Thử chuyên mục khác, bật thêm báo hoặc đổi từ khóa.';
    }

    const mine = myWatch(), held = VST.journalHolds ? VST.journalHolds.get() || {} : {};
    $('rd-list').innerHTML = page.map(function (it) {
      const syms = mine.watch.length ? rd.mentioned(it, mine.watch, mine.names, 4) : [];
      const cat = state.cat === 'all' || isSaved ? CAT_LABEL[it.cats[0]] || '' : '';
      const on = savedSet.has(it.link);
      return '<article class="rd-item' + (readSet.has(it.link) ? ' rd-read' : '') + '">' +
        '<button type="button" class="rd-save' + (on ? ' on' : '') + '" data-link="' + esc(it.link) + '" aria-pressed="' + on + '" title="' +
          (on ? 'Bỏ lưu' : 'Lưu đọc sau') + '" aria-label="' + (on ? 'Bỏ lưu tin' : 'Lưu tin đọc sau') + '">' + (on ? '★' : '☆') + '</button>' +
        '<a class="rd-link" href="' + esc(it.link) + '" title="' + esc(it.title) + '" target="_blank" rel="noopener noreferrer">' +
          (it.image ? '<span class="rd-thumb"><img src="' + esc(it.image) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></span>' : '') +
          '<span class="rd-body">' +
            '<span class="rd-title">' + esc(it.title) + '</span>' +
            '<span class="rd-meta"><b>' + esc(it.source) + '</b> · ' + timeAgo(it.time) + (cat ? ' · ' + esc(cat) : '') + '</span>' +
            (it.summary ? '<span class="rd-sum">' + esc(it.summary) + '</span>' : '') +
          '</span>' +
        '</a>' +
        (syms.length ? '<span class="rd-syms">' + syms.map((x) => '<button type="button" class="rd-sym' + (held[x] && held[x].side > 0 ? ' held' : '') +
          '" data-sym="' + esc(x) + '" title="Tin nhắc tới ' + esc(x) + (held[x] && held[x].side > 0 ? ' (đang nắm)' : ' (danh mục theo dõi)') + '. Bấm để mở Đồ thị kỹ thuật">' + esc(x) + '</button>').join('') + '</span>' : '') +
      '</article>';
    }).join('');

    $('rd-more').hidden = hits.length <= state.shown;
    $('rd-more').textContent = 'Xem thêm (còn ' + (hits.length - page.length) + ' tin)';
  }

  function saveMine() {
    try { localStorage.setItem(MINE_KEY, JSON.stringify({ saved: state.saved, read: state.read })); } catch (e) { /* bộ nhớ đầy */ }
  }

  // ---------- Tiện ích ----------

  function timeAgo(t) {
    const sec = Date.now() / 1000 - t;
    if (sec < 60) return 'vừa xong';
    if (sec < 3600) return Math.floor(sec / 60) + ' phút trước';
    if (sec < 86400) return Math.floor(sec / 3600) + ' giờ trước';
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  function fmtClock(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function setStatus(kind, text) {
    $('status-dot').className = 'dot ' + kind;
    $('status-text').textContent = text;
  }
  function showNotice(msg) { $('notice-text').textContent = msg; $('notice').hidden = false; }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ cat: state.cat, off: Array.from(state.off), unread: state.unread }));
    } catch (e) { /* bỏ qua */ }
  }
});
