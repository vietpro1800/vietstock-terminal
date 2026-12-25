// Tab "Giải đấu" của Danh mục giả lập (paper.html, us-paper.html): giải đấu đầu tư giả lập theo mùa (1 tháng).
// Người chơi tham gia mùa (bảng paper_contest_entries), tự đặt lệnh (paper_contest_orders); kết quả, bảng xếp hạng, hồ sơ
// và huy hiệu tính lại trong trình duyệt bằng VST.contest (js/contest.js) từ giờ đặt lệnh + nến ngày công khai.
// js/paper-page.js gọi VST.contestPage(ctx) sau khi xác nhận đăng nhập.
(function () {
  // Trạng thái trên thanh khung (#status-dot, #status-text) dùng chung cho các tab của trang: mỗi tab (mine | contest | journal) giữ câu
  // của mình, chỉ câu của tab đang mở được hiện (tab chạy nền xong việc không đè lên).
  VST.ppStatus = (function () {
    const last = {};
    let cur = null;
    function paint(x) {
      document.getElementById('status-dot').className = 'dot ' + x[0];
      document.getElementById('status-text').textContent = x[1];
    }
    return {
      set: function (tab, kind, text) { last[tab] = [kind, text]; if (cur === null || cur === tab) paint(last[tab]); },
      show: function (tab) { cur = tab; if (last[tab]) paint(last[tab]); },
    };
  })();

  VST.contestPage = function (ctx) {
    const US = document.documentElement.dataset.market === 'us';
    const MKT = US ? 'us' : 'vn';
    const MK = US ? VST.markets.get('us') : null;
    const C = VST.contest;
    const R = C.rulesOf(MKT);
    const cfg = VST.config;
    const ccfg = Object.assign({ refreshMs: 120000, pastSeasons: 12 }, cfg.contest || {});
    const esc = VST.escapeHtml;
    const client = VST.auth.client;
    const me = ctx.user.id;
    const $ = (id) => document.getElementById(id);
    const DAY = 86400;
    const E_TABLE = 'paper_contest_entries';
    const O_TABLE = 'paper_contest_orders';
    const STORE_KEY = 'vst.contest.v1';
    const disp = (s) => (US ? VST.assets.display(s) : s);
    const nowSec = () => Math.floor(Date.now() / 1000);
    const STATUS = { fill: 'Đã khớp', partial: 'Khớp một phần', wait: 'Chờ khớp', cancel: 'Đã hủy', reject: 'Không khớp', error: 'Lỗi giá' };

    const source = US ? new VST.UsSource() : new VST.VndirectSource({ batchSize: cfg.batchSize });
    const feed = US ? usFeed() : new VST.SsiBoardFeed();

    const state = {
      tab: 'mine',
      season: C.seasonOf(nowSec(), MKT),
      current: C.seasonOf(nowSec(), MKT),
      data: {},        // mùa → { entries, orders, at, promise, rows (đã tính), error }
      bars: {},        // mã → { from, at, promise }
      prices: {},      // giá realtime
      profile: me,     // user_id đang xem hồ sơ
      history: {},     // user_id → Promise<[{ season, entry }]>
      side: 'buy',
      started: false,
      dirty: false,
      missing: false,  // chưa có bảng trong Supabase
    };

    // Tab Nhật ký lệnh (js/journal-page.js) chỉ có ở trang VN; khởi động khi mở tab lần đầu.
    const TABS = ['mine', 'contest'].concat(!US && VST.journalPage && $('jn') ? ['journal'] : []);
    let journal = null;

    bindTabs();

    // ---------- Tab ----------

    function tabFromSearch(search) {
      const m = /[?&]tab=([a-z-]+)/.exec(search || '');
      return m && TABS.indexOf(m[1]) >= 0 ? m[1] : null;
    }

    function bindTabs() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { saved = {}; }
      $('pp-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
        b.addEventListener('click', function () { setTab(b.dataset.tab); });
      });
      VST.pageNav = function (search) { const t = tabFromSearch(search); if (t) setTab(t, search); };
      const first = tabFromSearch(location.search);
      if (first) setTab(first, location.search);
      else setTab(TABS.indexOf(saved.tab) >= 0 ? saved.tab : 'mine');
    }

    // search: địa chỉ mở tab ('?tab=journal&symbol=HPG…'), chỉ tab Nhật ký lệnh dùng các tham số kèm theo.
    function setTab(tab, search) {
      state.tab = tab;
      VST.ppStatus.show(tab);
      document.querySelector('main.pp').dataset.tab = tab;
      $('pp-tabs').querySelectorAll('[data-tab]').forEach(function (b) {
        const on = b.dataset.tab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // điện thoại: hàng tab cuộn ngang
      });
      try {
        const saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
        saved.tab = tab;
        localStorage.setItem(STORE_KEY, JSON.stringify(saved));
      } catch (e) { /* bỏ qua */ }
      if (tab === 'contest') {
        if (!state.started) start();
        else { watchPrices(); load(state.season, false); }
      } else {
        feed.watch([], null, null);
      }
      if (tab !== 'journal') { if (journal) journal.show(false); }
      else if (!journal) journal = VST.journalPage(search);
      else { journal.show(true); if (search) journal.nav(search); }
      // Biểu đồ danh mục vẽ xong lúc tab còn ẩn (vào thẳng tab khác) thì đo theo khung rộng 0: vẽ lại khi hiện.
      if (tab === 'mine') window.dispatchEvent(new Event('resize'));
    }

    function start() {
      state.started = true;
      bindEvents();
      renderRules();
      $('ct-join-capital').textContent = fmtMoney(R.capital);
      $('ct-sym').placeholder = US ? 'AAPL' : 'HPG';
      $('ct-qty').step = R.lot;
      $('ct-qty').min = R.lot;
      $('ct-nick').value = 'Nhà đầu tư ' + me.replace(/-/g, '').slice(0, 4).toUpperCase();
      load(state.season, false);
      setInterval(function () {
        if (document.hidden || state.tab !== 'contest') return;
        state.current = C.seasonOf(nowSec(), MKT);
        if (state.season === state.current) load(state.season, true);
      }, ccfg.refreshMs);
    }

    // ---------- Dữ liệu ----------

    function dbMessage(err) {
      const msg = String((err && err.message) || '');
      if ((err && (err.code === 'PGRST205' || err.code === '42P01')) || /paper_contest/.test(msg)) {
        state.missing = true;
        return 'Giải đấu chưa được bật: Supabase chưa có bảng lưu giải đấu. Quản trị viên cần chạy lại file supabase/schema.sql ' +
          '(mục 8b) trong Supabase → SQL Editor.';
      }
      if (/Chỉ tham gia|Mùa giải đã kết thúc|chưa tham gia|tối đa|Tối đa/i.test(msg)) return msg;
      if (/duplicate key|paper_contest_entries_once/.test(msg)) return 'Bạn đã tham gia mùa này rồi.';
      return VST.auth.errorMessage(err);
    }

    // Đọc hết các dòng (Supabase trả tối đa 1.000 dòng mỗi lần).
    async function fetchAll(build) {
      const out = [];
      for (let from = 0; from < 20000; from += 1000) {
        const res = await build().range(from, from + 999);
        if (res.error) throw res.error;
        out.push.apply(out, res.data);
        if (res.data.length < 1000) break;
      }
      return out;
    }

    function barsFor(sym, from, force) {
      const c = state.bars[sym];
      if (c && !force && c.from <= from && Date.now() - c.at < ccfg.refreshMs) return c.promise;
      const start = c && c.from < from ? c.from : from;
      const promise = source.getHistoryRange(sym, start, nowSec(), 'D');
      state.bars[sym] = { from: start, at: Date.now(), promise: promise };
      promise.catch(function () { if (state.bars[sym] && state.bars[sym].promise === promise) delete state.bars[sym]; });
      return promise;
    }

    function seasonFrom(season) {
      const a = C.seasonRange(season).start.split('-').map(Number);
      return Date.UTC(a[0], a[1] - 1, a[2]) / 1000 - 12 * DAY; // thêm vài phiên trước mùa để có giá tham chiếu chỉ số
    }

    // Tải người chơi + lệnh + nến của một mùa (dùng lại trong refreshMs).
    function fetchSeason(season, force) {
      const c = state.data[season];
      const fresh = c && (c.final || Date.now() - c.at < ccfg.refreshMs);
      if (c && c.promise && !force && fresh) return c.promise;
      const promise = (async function () {
        const entries = await fetchAll(() => client.from(E_TABLE).select('id, market, season, user_id, nickname, created_at')
          .eq('market', MKT).eq('season', season).order('created_at', { ascending: true }));
        const ids = entries.map((e) => e.id);
        let orders = [];
        for (let i = 0; i < ids.length; i += 100) {
          const part = ids.slice(i, i + 100);
          orders = orders.concat(await fetchAll(() => client.from(O_TABLE)
            .select('id, entry_id, symbol, side, qty, created_at, canceled_at').in('entry_id', part).order('id', { ascending: true })));
        }
        const syms = [];
        orders.forEach((o) => { if (syms.indexOf(o.symbol) < 0) syms.push(o.symbol); });
        const from = seasonFrom(season);
        const finished = C.seasonFinished(season, MKT, nowSec());
        const jobs = syms.map((s) => barsFor(s, from, force && !finished));
        jobs.push(barsFor(R.benchmark, from, force && !finished));
        const res = await Promise.allSettled(jobs);
        const bars = {};
        syms.forEach(function (s, i) {
          bars[s] = res[i].status === 'fulfilled' ? res[i].value
            : new Error((res[i].reason && res[i].reason.name === 'DataError' && res[i].reason.message) || 'Không tải được giá mã ' + disp(s) + '.');
        });
        const b = res[syms.length];
        return { entries: entries, orders: orders, bars: bars, bench: b.status === 'fulfilled' ? b.value : null, finished: finished };
      })();
      state.data[season] = { promise: promise, at: Date.now(), final: false, rows: c && c.rows, raw: c && c.raw };
      promise.then(function (raw) {
        const d = state.data[season];
        if (!d || d.promise !== promise) return;
        d.raw = raw;
        d.final = raw.finished;
        compute(season);
      }).catch(function () {
        if (state.data[season] && state.data[season].promise === promise) delete state.data[season];
      });
      return promise;
    }

    // Tính lại kết quả mọi người chơi của mùa (giá realtime chỉ áp cho mùa đang diễn ra).
    function compute(season) {
      const d = state.data[season];
      if (!d || !d.raw) return null;
      const raw = d.raw;
      const byEntry = {};
      raw.orders.forEach((o) => { (byEntry[o.entry_id] = byEntry[o.entry_id] || []).push(o); });
      const live = season === state.current ? state.prices : {};
      const rows = raw.entries.map(function (e) {
        const orders = byEntry[e.id] || [];
        const bars = {};
        orders.forEach((o) => { bars[o.symbol] = raw.bars[o.symbol]; });
        let result = null, error = '';
        try {
          result = C.replay({ market: MKT, season: season, entry: e, orders: orders, bars: bars, bench: raw.bench, now: nowSec(), prices: live });
        } catch (err) { error = 'Không tính được kết quả.'; }
        return { entry: e, orders: orders, result: result, error: error };
      });
      d.rows = C.leaderboard(rows);
      d.total = d.rows.length;
      return d.rows;
    }

    async function load(season, force) {
      const first = !state.data[season] || !state.data[season].rows;
      if (first) renderBoard(null);
      setStatus('loading', 'Đang tải giải đấu…');
      try {
        await fetchSeason(season, force);
        if (state.season !== season) return;
        if (!state.msgOk) hideMsg();
        setStatus('ok', 'Giải đấu cập nhật ' + fmtClock(Date.now()));
        renderAll();
        watchPrices();
      } catch (err) {
        if (state.season !== season) return;
        showMsg(dbMessage(err));
        setStatus('error', 'Lỗi tải giải đấu');
        renderAll();
      }
    }

    // Giá realtime cho mã đang nắm giữ / chờ khớp của mọi người chơi mùa đang diễn ra.
    function watchPrices() {
      if (state.tab !== 'contest') return;
      const d = state.data[state.current];
      const syms = [];
      if (state.season === state.current && d && d.rows) {
        d.rows.forEach(function (x) {
          if (!x.result) return;
          x.result.positions.forEach((p) => { if (syms.indexOf(p.symbol) < 0) syms.push(p.symbol); });
          x.result.pending.forEach((p) => { if (syms.indexOf(p.order.symbol) < 0) syms.push(p.order.symbol); });
        });
      }
      const typed = normSym($('ct-sym').value);
      if (typed && isSymbol(typed) && syms.indexOf(typed) < 0) syms.push(typed);
      feed.watch(syms.slice(0, 200), onQuote, function () {});
    }

    function onQuote(q) {
      if (!(q.price > 0)) return;
      state.prices[q.symbol] = q.price;
      // Mã đang nhập ở ô đặt lệnh có giá realtime mới: tính lại ô ước tính (trước đó có thể đang dùng giá đóng cửa cũ).
      if (q.symbol === normSym($('ct-sym').value)) state.estDirty = true;
      if (state.dirty) return;
      state.dirty = true;
      requestAnimationFrame(function () {
        state.dirty = false;
        if (state.season === state.current) compute(state.current);
        renderAll(true);
        if (state.estDirty) { state.estDirty = false; estimate(); }
      });
    }

    // ---------- Vẽ ----------

    function myRow(season) {
      const d = state.data[season];
      return d && d.rows ? d.rows.find((x) => x.entry.user_id === me) || null : null;
    }

    function renderAll(pricesOnly) {
      renderSeason();
      renderAccount();
      renderBoard(state.data[state.season] && state.data[state.season].rows);
      renderProfile(pricesOnly);
      if (!pricesOnly) estimate();
    }

    function renderSeason() {
      const s = state.season;
      const range = C.seasonRange(s);
      const finished = C.seasonFinished(s, MKT, nowSec());
      $('ct-season-title').textContent = C.seasonLabel(s) + (US ? ' · Mỹ' : '');
      $('ct-season-sub').textContent = (finished ? 'Đã kết thúc' : s === state.current ? 'Đang diễn ra' : 'Sắp diễn ra') +
        ' · ' + fmtDay(range.start) + ' – ' + fmtDay(range.end);
      $('ct-next').disabled = s >= state.current;
      $('ct-prev').disabled = s <= '2026-12';
    }

    function renderAccount() {
      const s = state.season;
      const d = state.data[s];
      const mine = myRow(s);
      const current = s === state.current;
      const loaded = !!(d && d.rows);
      $('ct-join').hidden = !(current && loaded && !mine && !state.missing);
      $('ct-account').hidden = !mine;
      $('ct-order').hidden = !(current && mine);
      $('ct-rename').hidden = !current;
      $('ct-pending-wrap').hidden = !(mine && mine.result && mine.result.pending.length);
      if (!mine) return;
      const r = mine.result;
      $('ct-acc-name').textContent = mine.entry.nickname + ' · hạng ' + mine.rank + '/' + d.rows.length;
      if (!r) { $('ct-acc-stats').innerHTML = '<p class="dim small">' + esc(mine.error || 'Đang tính…') + '</p>'; return; }
      const av = C.available(r, MKT);
      const items = [
        ['Giá trị tài khoản', fmtMoney(r.nav), ''],
        ['Lãi/lỗ', fmtPct(r.pnlPct), cls(r.pnl)],
        ['Tiền mặt dùng được', fmtMoney(av.cash), ''],
        [R.benchmarkLabel + ' cùng kỳ', r.benchPct == null ? '–' : fmtPct(r.benchPct), r.benchPct == null ? '' : cls(r.benchPct)],
      ];
      $('ct-acc-stats').innerHTML = items.map((x) =>
        '<div class="pp-stat"><span>' + esc(x[0]) + '</span><b class="' + x[2] + '">' + esc(x[1]) + '</b></div>').join('');
      renderPending(mine);
    }

    function renderPending(mine) {
      const list = mine.result.pending;
      $('ct-pending').innerHTML = '<ul class="ct-pending">' + list.map(function (x) {
        const o = x.order;
        const buy = o.side === 'buy';
        const can = C.cancelable(o, MKT, nowSec());
        return '<li><span><b class="' + (buy ? 'up' : 'down') + '">' + (buy ? 'MUA' : 'BÁN') + ' ' + fmtNum(o.qty, 0, 0) + ' ' + esc(disp(o.symbol)) + '</b>' +
          ' <span class="dim">' + esc(whenText(x.date)) + (x.estPrice ? ' · giá hiện tại ' + fmtPrice(x.estPrice) : '') +
          (o.canceled_at ? ' · hủy sau giờ chốt, lệnh vẫn khớp' : '') + '</span></span>' +
          (can ? '<button type="button" class="btn btn-sm" data-cancel="' + o.id + '">Hủy</button>' : '') + '</li>';
      }).join('') + '</ul>';
    }

    function renderBoard(rows) {
      const el = $('ct-board');
      if (!rows) {
        $('ct-count').textContent = '';
        el.innerHTML = '<tbody><tr><td class="dim ct-empty">' + (state.missing ? 'Giải đấu chưa được bật.' : 'Đang tải…') + '</td></tr></tbody>';
        return;
      }
      $('ct-count').textContent = rows.length + ' người chơi';
      if (!rows.length) {
        el.innerHTML = '<tbody><tr><td class="dim ct-empty">' + (state.season === state.current
          ? 'Chưa có ai tham gia mùa này. Hãy là người đầu tiên!' : 'Mùa này không có người chơi.') + '</td></tr></tbody>';
        return;
      }
      el.innerHTML = '<thead><tr><th>Hạng</th><th>Nhà đầu tư</th><th class="num">Lãi/lỗ</th><th class="num">Giá trị</th>' +
        '<th class="num">Lệnh khớp</th><th>Đang giữ</th></tr></thead><tbody>' +
        rows.map(function (x) {
          const r = x.result;
          const medal = x.rank === 1 ? '🥇' : x.rank === 2 ? '🥈' : x.rank === 3 ? '🥉' : x.rank;
          const held = r ? r.positions.slice(0, 3).map((p) => disp(p.symbol)).join(', ') + (r.positions.length > 3 ? '…' : '') : '';
          const isMe = x.entry.user_id === me;
          return '<tr data-user="' + esc(x.entry.user_id) + '" tabindex="0" class="' + (isMe ? 'me ' : '') +
            (x.entry.user_id === state.profile ? 'active' : '') + '">' +
            '<td class="ct-rank">' + medal + '</td>' +
            '<td class="ct-name" title="' + esc(x.entry.nickname) + '">' + esc(x.entry.nickname) + (isMe ? ' <small class="dim">(bạn)</small>' : '') + '</td>' +
            '<td class="num ' + (r ? cls(r.pnl) : '') + '">' + (r ? fmtPct(r.pnlPct) : '–') + '</td>' +
            '<td class="num">' + (r ? fmtMoneyShort(r.nav) : '–') + '</td>' +
            '<td class="num">' + (r ? r.fills.length : '–') + '</td>' +
            '<td class="dim">' + esc(held || '–') + '</td></tr>';
        }).join('') + '</tbody>';
    }

    // ---------- Hồ sơ nhà đầu tư ----------

    // Các lượt tham gia của một người (mọi mùa của thị trường này), mới nhất cuối.
    function historyOf(uid) {
      if (!state.history[uid]) {
        state.history[uid] = client.from(E_TABLE).select('id, market, season, user_id, nickname, created_at')
          .eq('market', MKT).eq('user_id', uid).order('season', { ascending: true }).limit(60)
          .then(function (res) { if (res.error) throw res.error; return res.data; });
        state.history[uid].catch(function () { delete state.history[uid]; });
      }
      return state.history[uid];
    }

    let profileJob = 0;
    async function renderProfile(pricesOnly) {
      const el = $('ct-profile');
      const uid = state.profile;
      const d = state.data[state.season];
      const row = d && d.rows ? d.rows.find((x) => x.entry.user_id === uid) : null;
      if (!d || !d.rows) { if (!pricesOnly) el.innerHTML = '<p class="state-msg is-loading">Đang tải…</p>'; return; }
      if (!row && uid === me && !pricesOnly) {
        el.innerHTML = '<p class="dim">' + (state.season === state.current ? 'Bạn chưa tham gia mùa này. Tham gia ở ô bên trái để có hồ sơ và lên bảng xếp hạng.'
          : 'Bạn không tham gia mùa này. Chọn một nhà đầu tư trên bảng xếp hạng để xem hồ sơ.') + '</p>';
        return;
      }
      if (!row) {
        if (!pricesOnly) el.innerHTML = '<p class="dim">Nhà đầu tư này không tham gia mùa đang xem.</p>';
        return;
      }
      if (pricesOnly && el.dataset.user === uid && el.dataset.season === state.season) {
        // Chỉ cập nhật phần số theo giá realtime.
        const r = row.result;
        if (r) {
          const st = el.querySelector('.ct-pf-stats');
          if (st) st.innerHTML = statsHtml(row, d.rows.length);
          const pos = el.querySelector('.ct-pf-pos');
          if (pos) pos.innerHTML = positionsHtml(r);
        }
        return;
      }
      if (pricesOnly) return;
      const job = ++profileJob;
      el.dataset.user = uid;
      el.dataset.season = state.season;
      el.innerHTML = profileHtml(row, d.rows.length, null);
      el.scrollTop = 0;
      drawChart(el.querySelector('.ct-pf-chart'), row.result);
      // Các mùa khác (hạng, lợi nhuận, huy hiệu): tải lần lượt, mùa đã xong dùng lại.
      try {
        const hist = await historyOf(uid);
        const seasons = hist.map((e) => e.season).filter((s) => s !== state.season).slice(-ccfg.pastSeasons);
        const results = [];
        for (const s of seasons) {
          await fetchSeason(s, false).catch(function () { /* bỏ qua mùa lỗi */ });
          const dd = state.data[s];
          const rr = dd && dd.rows ? dd.rows.find((x) => x.entry.user_id === uid) : null;
          if (rr) results.push({ season: s, result: rr.result, rank: rr.rank, total: dd.rows.length, finished: C.seasonFinished(s, MKT, nowSec()) });
        }
        if (job !== profileJob) return;
        results.push({ season: state.season, result: row.result, rank: row.rank, total: d.rows.length, finished: C.seasonFinished(state.season, MKT, nowSec()) });
        results.sort((a, b) => (a.season < b.season ? -1 : 1));
        const bEl = el.querySelector('.ct-pf-badges');
        if (bEl) bEl.innerHTML = badgesHtml(C.badges(results));
        const sEl = el.querySelector('.ct-pf-seasons');
        if (sEl) sEl.innerHTML = seasonsHtml(results);
      } catch (err) {
        const bEl = el.querySelector('.ct-pf-badges');
        if (bEl && job === profileJob) bEl.innerHTML = '<p class="dim small">Không tải được lịch sử các mùa.</p>';
      }
    }

    function profileHtml(row, total) {
      const r = row.result;
      const e = row.entry;
      const isMe = e.user_id === me;
      let h = '<div class="ct-pf-head"><div><h2>' + esc(e.nickname) + (isMe ? ' <small class="dim">(bạn)</small>' : '') + '</h2>' +
        '<p class="dim small">Tham gia ' + esc(C.seasonLabel(e.season)) + ' từ ' + fmtDateTime(e.created_at) + (US ? ' giờ New York' : '') + '</p></div>' +
        '<div class="ct-pf-rank">#' + row.rank + '<small class="dim">/' + total + '</small></div></div>';
      if (!r) return h + '<p class="dim">' + esc(row.error || 'Chưa tính được kết quả.') + '</p>';
      h += '<div class="pp-stats ct-pf-stats">' + statsHtml(row, total) + '</div>';
      h += '<h3 class="pp-h3">Huy hiệu</h3><div class="ct-badges ct-pf-badges">' + badgesHtml(C.badges([{ season: e.season, result: r, rank: row.rank,
        total: total, finished: r.finished }])) + '</div>';
      h += '<div class="pp-chart-wrap"><div class="pp-chart-legend"><i class="pp-l-nav"></i> Giá trị tài khoản trong mùa</div>' +
        '<div class="pp-chart ct-pf-chart"></div></div>';
      h += '<h3 class="pp-h3">Đang nắm giữ</h3><div class="pp-table-wrap"><table class="pp-table ct-pf-pos">' + positionsHtml(r) + '</table></div>';
      h += '<h3 class="pp-h3">Lịch sử lệnh</h3><div class="pp-table-wrap"><table class="pp-table">' + ordersHtml(r) + '</table></div>';
      h += '<h3 class="pp-h3">Các mùa đã chơi</h3><div class="pp-table-wrap"><table class="pp-table ct-pf-seasons">' +
        '<tbody><tr><td class="dim">Đang tải…</td></tr></tbody></table></div>';
      return h;
    }

    function statsHtml(row, total) {
      const r = row.result;
      const items = [
        ['Lãi/lỗ', fmtPct(r.pnlPct), cls(r.pnl)],
        ['Giá trị tài khoản', fmtMoney(r.nav), ''],
        [R.benchmarkLabel + ' cùng kỳ', r.benchPct == null ? '–' : fmtPct(r.benchPct), r.benchPct == null ? '' : cls(r.benchPct)],
        ['Đã chốt', fmtSigned(r.realized), cls(r.realized)],
        ['Lệnh khớp', String(r.fills.length), ''],
        ['Tỷ lệ bán có lãi', r.winRate == null ? '–' : fmtNum(r.winRate * 100, 0, 0) + '%', ''],
        ['Sụt giảm tối đa', fmtNum(r.maxDrawdown * 100, 1, 1) + '%', r.maxDrawdown > 0 ? 'down' : ''],
        ['Phí và thuế đã trả', fmtMoney(r.fees), ''],
      ];
      return items.map((x) => '<div class="pp-stat"><span>' + esc(x[0]) + '</span><b class="' + x[2] + '">' + esc(x[1]) + '</b></div>').join('');
    }

    function badgesHtml(list) {
      const got = {};
      list.forEach((b) => { got[b.id] = b; });
      return C.BADGES.map(function (b) {
        const g = got[b.id];
        return '<span class="ct-badge' + (g ? '' : ' off') + '" title="' + esc(b.desc + (g ? ' Đạt ở ' + C.seasonLabel(g.season) + '.' : ' Chưa đạt.')) + '">' +
          '<span aria-hidden="true">' + b.icon + '</span>' + esc(b.name) + '</span>';
      }).join('');
    }

    function positionsHtml(r) {
      if (!r.positions.length) return '<tbody><tr><td class="dim">Không nắm giữ mã nào.</td></tr></tbody>';
      return '<thead><tr><th>Mã</th><th class="num">KL</th><th class="num">Giá vốn</th><th class="num">Giá</th>' +
        '<th class="num">Giá trị</th><th class="num">Lãi/lỗ</th>' + (R.settle ? '<th class="num">Bán được</th>' : '') + '</tr></thead><tbody>' +
        r.positions.map(function (p) {
          return '<tr><td class="sym"><a href="dashboard.html?symbol=' + encodeURIComponent(p.symbol) + '">' + esc(disp(p.symbol)) + '</a></td>' +
            '<td class="num">' + fmtNum(p.qty, 0, 0) + '</td><td class="num">' + fmtPrice(p.avgPrice) + '</td>' +
            '<td class="num ' + cls(p.price - p.avgPrice) + '">' + (p.price ? fmtPrice(p.price) : '–') + '</td>' +
            '<td class="num">' + fmtMoney(p.value) + '</td>' +
            '<td class="num ' + cls(p.pnl) + '">' + fmtPct(p.pnlPct) + '</td>' +
            (R.settle ? '<td class="num">' + fmtNum(p.sellable, 0, 0) + '</td>' : '') + '</tr>';
        }).join('') + '</tbody>';
    }

    // Mọi lệnh của người chơi trong mùa (công khai trong giải), mới nhất trên cùng.
    function ordersHtml(r) {
      const list = [];
      r.fills.forEach((f) => list.push({ o: f.order, st: f.partial ? 'partial' : 'fill', f: f }));
      r.pending.forEach((p) => list.push({ o: p.order, st: 'wait', p: p }));
      r.canceled.forEach((p) => list.push({ o: p.order, st: 'cancel' }));
      r.rejected.forEach((p) => list.push({ o: p.order, st: 'reject', reason: p.reason }));
      r.errors.forEach((p) => list.push({ o: p.order, st: 'error', reason: p.reason }));
      if (!list.length) return '<tbody><tr><td class="dim">Chưa đặt lệnh nào.</td></tr></tbody>';
      list.sort((a, b) => C.toSec(b.o.created_at) - C.toSec(a.o.created_at) || b.o.id - a.o.id);
      return '<thead><tr><th' + (US ? ' title="Giờ New York, theo phiên sàn Mỹ">Giờ đặt (New York)' : '>Giờ đặt') + '</th><th>Lệnh</th><th class="num">KL đặt</th><th class="num">KL khớp</th>' +
        '<th class="num">Giá khớp</th><th>Phiên</th><th>Trạng thái</th></tr></thead><tbody>' +
        list.map(function (x) {
          const buy = x.o.side === 'buy';
          const stCls = x.st === 'fill' || x.st === 'partial' ? 'ct-status-fill' : x.st === 'wait' ? 'ct-status-wait' : 'ct-status-off';
          const pnl = x.f && x.f.side === 'sell' ? ' <span class="' + cls(x.f.pnl) + '">' + fmtPct(x.f.pnlPct) + '</span>' : '';
          return '<tr><td>' + fmtDateTime(x.o.created_at) + '</td>' +
            '<td><b class="' + (buy ? 'up' : 'down') + '">' + (buy ? 'Mua' : 'Bán') + '</b> ' + esc(disp(x.o.symbol)) + '</td>' +
            '<td class="num">' + fmtNum(x.o.qty, 0, 0) + '</td>' +
            '<td class="num">' + (x.f ? fmtNum(x.f.qty, 0, 0) : '–') + '</td>' +
            '<td class="num">' + (x.f ? fmtPrice(x.f.price) : '–') + pnl + '</td>' +
            '<td>' + (x.f ? fmtDay(x.f.date) : x.p ? fmtDay(x.p.date) : '–') + '</td>' +
            '<td class="' + stCls + '" title="' + esc(x.reason || '') + '">' + esc(STATUS[x.st]) + (x.reason ? ': ' + esc(x.reason) : '') + '</td></tr>';
        }).join('') + '</tbody>';
    }

    function seasonsHtml(results) {
      if (!results.length) return '<tbody><tr><td class="dim">Chưa có mùa nào.</td></tr></tbody>';
      return '<thead><tr><th>Mùa</th><th class="num">Hạng</th><th class="num">Lãi/lỗ</th><th class="num">' + esc(R.benchmarkLabel) + '</th>' +
        '<th class="num">Lệnh khớp</th></tr></thead><tbody>' +
        results.slice().reverse().map(function (s) {
          const r = s.result;
          return '<tr><td>' + esc(C.seasonLabel(s.season)) + (s.finished ? '' : ' <small class="dim">(đang diễn ra)</small>') + '</td>' +
            '<td class="num">' + s.rank + '/' + s.total + '</td>' +
            '<td class="num ' + (r ? cls(r.pnl) : '') + '">' + (r ? fmtPct(r.pnlPct) : '–') + '</td>' +
            '<td class="num">' + (r && r.benchPct != null ? fmtPct(r.benchPct) : '–') + '</td>' +
            '<td class="num">' + (r ? r.fills.length : '–') + '</td></tr>';
        }).join('') + '</tbody>';
    }

    // Đường giá trị tài khoản theo phiên (SVG), nét đứt = vốn ban đầu.
    function drawChart(el, r) {
      if (!el) return;
      const pts = r ? [{ date: r.startDate, value: r.capital }].concat(r.equity.filter((p) => p.date >= r.startDate)) : [];
      if (pts.length < 2) {
        el.innerHTML = '<p class="dim center pp-chart-empty">Biểu đồ hiện khi tài khoản có từ 1 phiên giao dịch.</p>';
        return;
      }
      const W = Math.max(260, el.clientWidth), H = Math.max(140, el.clientHeight);
      const padL = 58, padR = 8, padT = 8, padB = 22;
      let lo = r.capital, hi = r.capital;
      pts.forEach((p) => { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); });
      const span = hi - lo || hi * 0.01 || 1;
      lo -= span * 0.08; hi += span * 0.08;
      const X = (i) => padL + (i / (pts.length - 1)) * (W - padL - padR);
      const Y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
      let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Giá trị tài khoản theo phiên">';
      for (let k = 0; k <= 3; k++) {
        const v = lo + ((hi - lo) * k) / 3;
        svg += '<line class="pp-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
          '<text class="pp-axis" x="' + (padL - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + esc(fmtMoneyShort(v)) + '</text>';
      }
      svg += '<line class="pp-base" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(r.capital) + '" y2="' + Y(r.capital) + '"/>';
      svg += '<path class="pp-nav" d="' + pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.value).toFixed(1)).join('') + '"/>';
      svg += '<text class="pp-axis" x="' + padL + '" y="' + (H - 6) + '">' + fmtDay(pts[0].date) + '</text>' +
        '<text class="pp-axis" x="' + (W - padR) + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDay(pts[pts.length - 1].date) + '</text></svg>';
      el.innerHTML = svg;
    }

    function renderRules() {
      const items = [
        'Mỗi mùa kéo dài 1 tháng dương lịch' + (US ? ' (theo giờ New York)' : '') + '. Ai tham gia cũng nhận ' + fmtMoney(R.capital) +
          ' vốn ảo, xếp hạng theo % lãi/lỗ của giá trị tài khoản.',
        'Lệnh đặt trước ' + R.cutoffLabel + ' của một ngày giao dịch khớp theo giá đóng cửa phiên đó' + (US ? '' : ' (như lệnh ATC)') +
          ', đặt sau giờ đó khớp giá đóng cửa phiên kế tiếp. Hủy được trước giờ chốt của phiên khớp.',
        US ? 'Phí ~0,05% mỗi chiều, mua bán từng cổ phiếu, bán được ngay (T+0), không bán khống, không vay ký quỹ.'
          : 'Phí mua/bán 0,15%, thuế bán 0,1%, lô 100 cổ phiếu, cổ phiếu về tài khoản sau 2 phiên (T+2), không bán khống, không vay ký quỹ.',
        'Thiếu tiền thì lệnh mua khớp phần mua được; bán quá số cổ phiếu được bán thì chỉ khớp phần có.',
        'Mọi người trong giải xem được bảng xếp hạng, hồ sơ và lịch sử lệnh của nhau. Kết quả tính lại từ giờ đặt lệnh và giá đóng cửa công khai.',
        'Chỉ để giải trí và luyện tập, không phải khuyến nghị đầu tư.',
      ];
      $('ct-rules').innerHTML = items.map((t) => '<li>' + esc(t) + '</li>').join('');
    }

    // ---------- Đặt lệnh ----------

    function normSym(text) {
      const t = String(text || '').trim();
      if (!t) return '';
      return US ? (VST.markets.normSymbol(MK, t) || t.toUpperCase()) : t.toUpperCase();
    }
    function isSymbol(s) {
      if (US) { const a = VST.assets.us(s); return !!a && a.kind !== 'index'; }
      return !!(VST.universe && VST.universe.info && VST.universe.info[s]);
    }

    let priceJob = 0;
    // Giá tham khảo của mã đang nhập: giá realtime, nếu chưa có thì giá đóng cửa gần nhất.
    async function refPrice(sym) {
      if (state.prices[sym] > 0) return state.prices[sym];
      try {
        const bars = await barsFor(sym, nowSec() - 15 * DAY, false);
        return bars.length ? bars[bars.length - 1].close : null;
      } catch (e) { return null; }
    }

    async function estimate() {
      const sym = normSym($('ct-sym').value);
      const qty = Number($('ct-qty').value);
      const job = ++priceJob;
      $('ct-submit').textContent = state.side === 'buy' ? 'Đặt lệnh mua' : 'Đặt lệnh bán';
      $('ct-submit').className = 'btn ' + (state.side === 'buy' ? 'btn-primary' : 'btn-danger');
      $('ct-when').textContent = 'Lệnh đặt lúc này khớp ' + whenText(C.candidateDate(nowSec(), R)) + '.';
      if (!sym || !isSymbol(sym)) { $('ct-est').textContent = sym ? 'Không tìm thấy mã ' + sym + '.' : ''; return; }
      const price = await refPrice(sym);
      if (job !== priceJob) return;
      const mine = myRow(state.season);
      const av = mine && mine.result ? C.available(mine.result, MKT) : null;
      const parts = [];
      if (price) parts.push((state.prices[sym] > 0 ? 'Giá ' : 'Giá gần nhất ') + fmtPrice(price));
      if (price && qty > 0) {
        const c = state.side === 'buy' ? C.costBuy(price, qty, R) : C.proceedsSell(price, qty, R);
        parts.push('≈ ' + fmtMoney(c.value) + (state.side === 'buy' ? ' + phí ' + fmtMoney(c.fee) : ' − phí, thuế ' + fmtMoney(c.fee + c.tax)));
      }
      if (av) parts.push(state.side === 'buy' ? 'tiền dùng được ' + fmtMoney(av.cash) : 'đang có ' + fmtNum(Math.max(0, av.held[sym] || 0), 0, 0) + ' cp');
      $('ct-est').textContent = parts.join(' · ');
    }

    async function fillMax() {
      const sym = normSym($('ct-sym').value);
      const mine = myRow(state.season);
      if (!sym || !isSymbol(sym) || !mine || !mine.result) return;
      const av = C.available(mine.result, MKT);
      if (state.side === 'sell') { $('ct-qty').value = Math.max(0, av.held[sym] || 0); estimate(); return; }
      const price = await refPrice(sym);
      if (price) { $('ct-qty').value = C.maxBuy(av.cash, price * 1.02, R); estimate(); } // chừa 2% cho giá đóng cửa cao hơn
    }

    async function placeOrder(e) {
      e.preventDefault();
      const mine = myRow(state.season);
      if (!mine) return;
      // Ô số không hiểu dấu chấm ngăn nghìn: "1.000" thành 1 cổ phiếu rồi báo "phải là bội số của 100". Báo cách gõ cho đúng.
      const q = $('ct-qty');
      if ((q.validity && q.validity.badInput) || /[.,]/.test(q.value)) { orderError('Số lượng: gõ số liền, không dấu chấm, ví dụ ' + (US ? '10' : '1000') + '.'); return; }
      // VN: gõ tên công ty ("hoa phat") → đổi thành mã khớp trong ô rồi đặt lệnh.
      if (!US && VST.companyNames && VST.universe && VST.universe.info) {
        const t = $('ct-sym').value.trim();
        if (t && !VST.universe.info[normSym(t)]) { const byName = VST.companyNames.find(t, VST.universe.info); if (byName) $('ct-sym').value = byName; }
      }
      let o;
      try {
        o = C.cleanOrder({ symbol: normSym($('ct-sym').value), side: state.side, qty: $('ct-qty').value }, MKT, { isSymbol: isSymbol });
      } catch (err) { orderError(err.name === 'ContestError' ? err.message : 'Lệnh chưa hợp lệ.'); return; }
      const av = mine.result ? C.available(mine.result, MKT) : null;
      if (av && o.side === 'sell' && (av.held[o.symbol] || 0) < o.qty) {
        orderError('Bạn chỉ còn ' + fmtNum(Math.max(0, av.held[o.symbol] || 0), 0, 0) + ' cổ phiếu ' + disp(o.symbol) + ' có thể bán.');
        return;
      }
      if (av && o.side === 'buy') {
        const price = await refPrice(o.symbol);
        if (price && C.costBuy(price, o.qty, R).total > av.cash) {
          orderError('Không đủ tiền: lệnh cần khoảng ' + fmtMoney(C.costBuy(price, o.qty, R).total) + ', bạn còn ' + fmtMoney(av.cash) + '.');
          return;
        }
      }
      $('ct-order-error').hidden = true;
      $('ct-submit').disabled = true;
      try {
        const res = await client.from(O_TABLE).insert({ entry_id: mine.entry.id, symbol: o.symbol, side: o.side, qty: o.qty }).select('id, created_at').single();
        if (res.error) { orderError(dbMessage(res.error)); return; }
        $('ct-qty').value = '';
        showMsg('Đã đặt lệnh ' + (o.side === 'buy' ? 'MUA ' : 'BÁN ') + fmtNum(o.qty, 0, 0) + ' ' + disp(o.symbol) + ', khớp ' +
          whenText(C.candidateDate(res.data.created_at, R)) + '.', true);
        await load(state.season, true);
      } finally {
        $('ct-submit').disabled = false;
      }
    }

    async function cancelOrder(id) {
      const mine = myRow(state.season);
      const x = mine && mine.result && mine.result.pending.find((p) => String(p.order.id) === String(id));
      if (!x || !window.confirm('Hủy lệnh ' + (x.order.side === 'buy' ? 'mua ' : 'bán ') + fmtNum(x.order.qty, 0, 0) + ' ' + disp(x.order.symbol) + '?')) return;
      const res = await client.from(O_TABLE).update({ canceled_at: new Date().toISOString() }).eq('id', x.order.id);
      if (res.error) { showMsg(dbMessage(res.error)); return; }
      await load(state.season, true);
    }

    async function join(e) {
      e.preventDefault();
      let nick;
      try { nick = C.cleanNickname($('ct-nick').value); } catch (err) { showMsg(err.message); return; }
      $('ct-join-btn').disabled = true;
      try {
        const res = await client.from(E_TABLE).insert({ market: MKT, season: state.current, nickname: nick }).select('id').single();
        if (res.error) { showMsg(dbMessage(res.error)); return; }
        delete state.history[me];
        state.profile = me;
        await load(state.current, true);
      } finally {
        $('ct-join-btn').disabled = false;
      }
    }

    async function rename() {
      const mine = myRow(state.current);
      if (!mine) return;
      const v = window.prompt('Tên hiển thị mới (2–30 ký tự):', mine.entry.nickname);
      if (v == null) return;
      let nick;
      try { nick = C.cleanNickname(v); } catch (err) { showMsg(err.message); return; }
      const res = await client.from(E_TABLE).update({ nickname: nick }).eq('id', mine.entry.id);
      if (res.error) { showMsg(dbMessage(res.error)); return; }
      await load(state.current, true);
    }

    function orderError(msg) {
      $('ct-order-error').textContent = msg;
      $('ct-order-error').hidden = false;
    }

    function bindEvents() {
      $('ct-prev').addEventListener('click', function () { goSeason(C.shiftSeason(state.season, -1)); });
      $('ct-next').addEventListener('click', function () { goSeason(C.shiftSeason(state.season, 1)); });
      $('ct-reload').addEventListener('click', function () { load(state.season, true); });
      $('ct-join').addEventListener('submit', join);
      $('ct-rename').addEventListener('click', rename);
      $('ct-order').addEventListener('submit', placeOrder);
      $('ct-max').addEventListener('click', fillMax);
      document.querySelectorAll('.ct-side-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          state.side = b.dataset.side;
          document.querySelectorAll('.ct-side-btn').forEach(function (x) {
            const on = x === b;
            x.classList.toggle('active', on);
            x.setAttribute('aria-checked', on ? 'true' : 'false');
          });
          $('ct-order-error').hidden = true;
          estimate();
        });
      });
      let t = null;
      if (!US) $('ct-sym').addEventListener('focus', function () { if (VST.companyNames) VST.companyNames.load().catch(function () {}); }, { once: true });
      $('ct-sym').addEventListener('input', function () {
        $('ct-order-error').hidden = true;
        clearTimeout(t);
        t = setTimeout(function () { estimate(); watchPrices(); }, 300);
      });
      $('ct-qty').addEventListener('input', function () { $('ct-order-error').hidden = true; estimate(); });
      $('ct-pending').addEventListener('click', function (ev) {
        const b = ev.target.closest('button[data-cancel]');
        if (b) cancelOrder(b.dataset.cancel);
      });
      const pick = function (ev) {
        const tr = ev.target.closest('tr[data-user]');
        if (!tr) return;
        state.profile = tr.dataset.user;
        renderBoard(state.data[state.season] && state.data[state.season].rows);
        renderProfile();
        if (window.innerWidth < 1000) $('ct-profile').scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      $('ct-board').addEventListener('click', pick);
      $('ct-board').addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(ev); } });
      let rt = null;
      window.addEventListener('resize', function () {
        clearTimeout(rt);
        rt = setTimeout(function () { if (state.tab === 'contest') { const el = $('ct-profile'); el.dataset.user = ''; renderProfile(); } }, 200);
      });
    }

    function goSeason(s) {
      if (s > state.current) return;
      hideMsg();
      state.season = s;
      $('ct-profile').dataset.user = '';
      load(s, false);
    }

    // ---------- Tiện ích ----------

    // "giá đóng cửa hôm nay (ATC)" / "giá đóng cửa phiên 22/12".
    function whenText(date) {
      const today = R.local(nowSec()).date;
      return date === today ? 'giá đóng cửa hôm nay' + (US ? '' : ' (ATC)') : 'giá đóng cửa phiên ' + fmtDay(date);
    }

    // Mỹ: không có luồng giá realtime, hỏi giá mỗi phút (cùng giao diện watch của SsiBoardFeed).
    function usFeed() {
      let syms = [], cb = null, timer = null;
      async function poll() {
        if (!syms.length || !cb || document.hidden) return;
        try {
          const q = await source.quotes(syms);
          Object.keys(q || {}).forEach(function (k) { if (cb && q[k] && q[k].price > 0) cb({ symbol: k, price: q[k].price }); });
        } catch (e) { /* lần sau thử lại */ }
      }
      return {
        watch(list, onQ) {
          syms = list || [];
          cb = onQ;
          clearInterval(timer);
          timer = null;
          if (syms.length && cb) { poll(); timer = setInterval(poll, 60000); }
        },
      };
    }

    function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
    function fmtNum(v, min, max) { return Number(v).toLocaleString('vi-VN', { minimumFractionDigits: min, maximumFractionDigits: max }); }
    function fmtMoney(v) {
      return US ? fmtNum(v, 2, 2) + ' USD' : Math.round(v).toLocaleString('vi-VN') + ' đ';
    }
    function fmtSigned(v) { return (v > 0 ? '+' : '') + fmtMoney(v); }
    function fmtPct(v) { return ((v > 0 ? '+' : '') + fmtNum(v * 100, 2, 2)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; }
    function fmtPrice(p) { return US ? fmtNum(p, 2, 2) : fmtNum(p, 2, 2); }
    function fmtMoneyShort(v) {
      const a = Math.abs(v);
      if (US) return a >= 1e6 ? fmtNum(v / 1e6, 0, 2) + ' tr USD' : a >= 1e4 ? fmtNum(v / 1e3, 0, 1) + ' nghìn USD' : fmtNum(v, 0, 0) + ' USD';
      if (a >= 1e9) return fmtNum(v / 1e9, 0, 3) + ' tỷ';
      if (a >= 1e6) return fmtNum(v / 1e6, 0, 1) + ' tr';
      return fmtNum(v, 0, 0);
    }
    function fmtDay(date) { const a = String(date).split('-'); return a[2] + '/' + a[1]; }
    function fmtDateTime(v) {
      const l = R.local(C.toSec(v));
      return fmtDay(l.date) + ' ' + String(Math.floor(l.min / 60)).padStart(2, '0') + ':' + String(l.min % 60).padStart(2, '0');
    }
    function fmtClock(ms) {
      const d = new Date(ms);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    function setStatus(kind, text) { VST.ppStatus.set('contest', kind, text); }
    // ok = true: thông báo thành công, giữ lại qua lần tải lại ngay sau đó.
    function showMsg(msg, ok) { state.msgOk = !!ok; $('ct-msg').textContent = msg; $('ct-msg').hidden = false; }
    function hideMsg() { state.msgOk = false; $('ct-msg').hidden = true; }
  };
})();
