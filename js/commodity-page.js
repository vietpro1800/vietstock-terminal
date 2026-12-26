// Giao diện khối "Hàng hóa" của trang Vĩ mô (VST.commodityPage): bảng giá hàng hóa và cước tàu biển, khung chi tiết có biểu đồ.
// Danh mục và cách tính ở js/commodity.js; macro-page.js gọi start(ctx) khi mở lần đầu, load(from) mỗi khi kho có số mới.
// Màn từ 1000px: bấm một dòng → khung chi tiết bên phải. Màn hẹp: bấm → hộp biểu đồ chung của trang.
(function () {
  const VST = window.VST = window.VST || {};
  const PREF = 'vst.macro.cmd.v1', GOLD_KEY = 'vst.macro.cmdgold.v1';
  const DAY = 86400000;

  function start(ctx) {
    const C = VST.commodity, mc = VST.macro, esc = VST.escapeHtml, fmt = ctx.fmt;
    const $ = function (id) { return document.getElementById(id); };
    const prefs = readJson(PREF) || {};
    const state = {
      group: C.GROUPS.some(function (g) { return g.id === prefs.group; }) ? prefs.group : 'all',
      sel: C.BY_ID[prefs.sel] ? prefs.sel : 'brent',
      years: [1, 3, 5, 10].indexOf(prefs.years) >= 0 ? prefs.years : 3,
    };
    const series = {}; // mã hàng → chuỗi
    const bad = {};    // nguồn → true khi vừa hỏi mà lỗi
    let tried = false;
    const wide = window.matchMedia ? window.matchMedia('(min-width: 1000px)') : { matches: true };
    const MARK = { item: 'tr[data-cmd]', val: '.cmd-v', row: 'tr[data-cmd]' };

    function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function save() { try { localStorage.setItem(PREF, JSON.stringify({ group: state.group, sel: state.sel, years: state.years })); } catch (e) { /* bỏ qua */ } }
    function since(years) { const d = new Date(Date.now()); return Date.UTC(d.getUTCFullYear() - years, d.getUTCMonth(), d.getUTCDate()); }
    function day(ms) { return new Date(ms).toISOString().slice(0, 10); }

    // ---------- Lấy số ----------
    function load(from) {
      const real = from !== ctx.saved;
      const put = function (src, pick) {
        C.ITEMS.forEach(function (it) { if (it.src === src) { const s = pick(it); if (s && s.length) series[it.id] = s; } });
      };
      const jobs = [
        from.pink().then(function (o) { put('pink', function (it) { return o.s[it.col]; }); }),
        from.usda().then(function (o) { put('usda', function (it) { return o[it.col]; }); }),
      ];
      const names = ['pink', 'usda'];
      C.ITEMS.forEach(function (it) {
        if (it.src !== 'eia' && it.src !== 'bls') return;
        names.push(it.id);
        jobs.push(from.fred(it.col, day(since(11))).then(function (s) { if (s.length) series[it.id] = s; }));
      });
      names.push('gold');
      if (real) {
        jobs.push(ctx.gold.getHistory('XAUUSD', { resolution: 'D', days: 1100 }).then(function (bars) {
          const s = bars.map(function (b) { return [Math.floor(b.time * 1000 / DAY) * DAY, b.close]; }).filter(function (p) { return p[1] > 0; });
          if (!s.length) return;
          series.gold = s;
          try { localStorage.setItem(GOLD_KEY, JSON.stringify(s)); } catch (e) { /* đầy: bỏ qua */ }
        }));
      } else {
        const g = readJson(GOLD_KEY);
        if (Array.isArray(g) && g.length) series.gold = g;
        jobs.push(Promise.resolve());
      }
      ctx.begin(from);
      return Promise.allSettled(jobs).then(function (rs) {
        rs.forEach(function (r, i) { if (r.status === 'fulfilled') delete bad[names[i]]; else if (real) bad[names[i]] = true; });
        if (real) tried = true;
        const lost = rs.filter(function (r) { return r.status === 'rejected'; });
        if (real && lost.length && !Object.keys(series).length) ctx.fail(from, 'commodity', lost[0].reason); else ctx.okBlock('commodity');
        render();
        ctx.settle($('cmd-body'), MARK);
        ctx.end(from);
      });
    }

    // ---------- Vẽ ----------
    function pct(v) {
      if (v == null) return '<span class="dim">—</span>';
      const r = Math.round(v * 10) / 10;
      return '<span class="' + (r > 0 ? 'up' : r < 0 ? 'down' : '') + '">' + (r > 0 ? '+' : '') + fmt(r === 0 ? 0 : r, 1) + '%</span>';
    }
    function period(it, t) { return it.freq === 'D' ? 'Ngày ' + mc.periodLabel(t, 'D') : 'Bình quân ' + mc.periodLabel(t, 'M'); }
    function link(s) { return '<a class="cmd-sym" data-sym="' + s + '" href="dashboard.html?symbol=' + s + '">' + s + '</a>'; }
    function relHtml(it) {
      return it.rel.map(function (r) { return '<span class="cmd-rel">' + r.s.map(link).join(' ') + (r.s.length ? ' ' : '') + '<span class="dim">' + esc(r.t) + '</span></span>'; }).join('');
    }
    function spark(r) {
      const d = sparkPath(r.spark, 90, 24);
      return d ? '<svg class="cmd-spark" viewBox="0 0 90 24" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>' : '';
    }
    function sparkPath(v, w, h) {
      if (!v || v.length < 2) return '';
      const lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), span = hi - lo || 1;
      return v.map(function (x, i) { return (i ? 'L' : 'M') + (i / (v.length - 1) * w).toFixed(1) + ' ' + (1 + (1 - (x - lo) / span) * (h - 2)).toFixed(1); }).join('');
    }
    function rows() { const now = Date.now(); return C.ITEMS.map(function (it) { return C.row(it, series[it.id], now); }); }

    function render() {
      const all = rows();
      const html = C.GROUPS.filter(function (g) { return state.group === 'all' || state.group === g.id; }).map(function (g) {
        return '<tr class="cmd-g"><th scope="rowgroup" colspan="7">' + esc(g.label) + '</th></tr>' + all.filter(function (r) { return r.it.g === g.id; }).map(rowHtml).join('');
      }).join('');
      ctx.paint($('cmd-body'), html, MARK);
      const m = C.movers(all, 3);
      const say = function (list) { return list.map(function (r) { return '<b>' + esc(r.it.label) + '</b> ' + pct(r.m1); }).join(', '); };
      const have = all.filter(function (r) { return r.v != null; }).length;
      $('cmd-line').innerHTML = !have ? (tried ? 'Chưa tải được số liệu hàng hóa.' : 'Đang tải số liệu…') :
        'So với một tháng trước: ' + [m.up.length ? 'tăng mạnh nhất ' + say(m.up) : '', m.down.length ? 'giảm mạnh nhất ' + say(m.down) : ''].filter(Boolean).join('; ') + '.';
      renderDetail();
    }

    function rowHtml(r) {
      const it = r.it, on = it.id === state.sel;
      const head = '<tr data-cmd="' + it.id + '" tabindex="0" class="cmd-row' + (on ? ' on' : '') + '" aria-selected="' + on + '"><th scope="row"><span class="cmd-n">' + esc(it.label) + '</span>';
      if (it.frame) {
        return head + '<span class="cmd-p">Số cuối ngày, xem trong khung TradingView</span></th><td class="num"><span class="cmd-v cmd-open">Xem biểu đồ</span></td>' +
          '<td></td><td class="cmd-m3"></td><td></td><td class="cmd-w"></td><td class="cmd-w">' + relHtml(it) + '</td></tr>';
      }
      if (r.v == null) {
        return head + '<span class="cmd-p">' + (tried ? 'Chưa có số' : 'Đang tải…') + '</span></th><td class="num"><span class="cmd-v">' + (tried ? '—' : '…') + '</span></td>' +
          '<td></td><td class="cmd-m3"></td><td></td><td class="cmd-w"></td><td class="cmd-w">' + relHtml(it) + '</td></tr>';
      }
      return head + '<span class="cmd-p' + (r.old ? ' old' : '') + '">' + esc(period(it, r.t)) + (r.old ? ', số cũ' : '') + '</span></th>' +
        '<td class="num"><span class="cmd-v">' + fmt(r.v, it.dp) + '</span><span class="cmd-p">' + esc(it.unit) + '</span></td>' +
        '<td class="num">' + pct(r.m1) + '</td><td class="num cmd-m3">' + pct(r.m3) + '</td><td class="num">' + pct(r.y1) + '</td>' +
        '<td class="cmd-w">' + spark(r) + '</td><td class="cmd-w">' + relHtml(it) + '</td></tr>';
    }

    // Dữ liệu biểu đồ: chuỗi ngày dài hơn 1 năm rút về cuối tuần cho nhẹ.
    function chartData(it, years) {
      let s = mc.since(series[it.id], since(years));
      if (it.freq === 'D' && years > 1) s = ctx.weekly(s);
      return { series: s, freq: it.freq, dp: it.dp, unit: ' ' + it.unit, note: it.spec + '. ' + C.SOURCES[it.src].note };
    }

    // Khung nhúng của TradingView: chỉ tạo khi người dùng mở dòng đó, giữ nguyên khi bảng làm mới. Mã của họ nằm trong trang riêng tv-frame.html,
    // không chạy trong trang chính; sandbox chặn nó chuyển trang (phải có allow-same-origin, thiếu thì biểu đồ bên trong không chạy).
    function frameHtml(it) {
      const th = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      return '<iframe class="cmd-frame" title="Biểu đồ ' + esc(it.label) + ' của TradingView" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="strict-origin-when-cross-origin" src="tv-frame.html?s=' +
        encodeURIComponent(it.frame) + '&amp;theme=' + th + '"></iframe>';
    }

    function renderDetail() {
      const it = C.BY_ID[state.sel], s = series[it.id], r = C.row(it, s, Date.now());
      $('cmd-d-title').textContent = it.label;
      $('cmd-range').querySelectorAll('button').forEach(function (b) { const on = +b.dataset.y === state.years; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
      const facts = [];
      if (r.v != null) {
        facts.push(['Giá', fmt(r.v, it.dp) + ' ' + it.unit]);
        facts.push(['Kỳ số liệu', period(it, r.t) + (r.old ? ' (số cũ)' : '')]);
        if (it.freq === 'D' && r.d1 != null) facts.push(['So phiên trước', (r.d1 > 0 ? '+' : '') + fmt(r.d1, 2) + '%']);
      }
      facts.push(['Loại hàng', it.spec]);
      facts.push(['Nguồn', C.SOURCES[it.src].label + '. ' + C.SOURCES[it.src].note]);
      ctx.paint($('cmd-info'), '<dl class="cmd-facts">' + facts.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') +
        (it.rel.length ? '<dt>Cổ phiếu liên quan</dt><dd>' + relHtml(it) + '</dd>' : '') + '</dl>' +
        '<p class="form-hint">Cổ phiếu liên quan chỉ nêu mối liên hệ với giá bán hoặc chi phí, không phải gợi ý mua bán.</p>');
      const box = $('cmd-chart');
      $('cmd-range').hidden = !!it.frame;
      if (!wide.matches) { box.innerHTML = ''; box._frame = ''; return; }
      if (it.frame) {
        const h = frameHtml(it);
        if (box._frame !== h || !box.querySelector('iframe')) { box.innerHTML = h; box._frame = h; }
        return;
      }
      box._frame = '';
      const d = s && s.length ? chartData(it, state.years) : null;
      if (d && d.series.length > 1) ctx.drawChart(box, d);
      else box.innerHTML = '<p class="state-msg ' + (tried ? 'is-empty">Chưa có số liệu.' : 'is-loading">Đang tải…') + '</p>';
    }

    function choose(id) {
      const it = C.BY_ID[id];
      if (!it) return;
      state.sel = id;
      save();
      $('cmd-body').querySelectorAll('tr[data-cmd]').forEach(function (tr) { const on = tr.getAttribute('data-cmd') === id; tr.classList.toggle('on', on); tr.setAttribute('aria-selected', String(on)); });
      renderDetail();
      if (wide.matches) { $('cmd-detail').scrollTop = 0; return; }
      if (it.frame) { ctx.openChart(it.label, function () { return Promise.resolve({ frame: frameHtml(it), note: it.spec + '. ' + C.SOURCES[it.src].note }); }); return; }
      if (!series[id]) return;
      ctx.openChart(it.label, function () {
        const d = chartData(it, 10), rel = it.rel.map(function (x) { return (x.s.length ? x.s.join(', ') + ': ' : '') + x.t; }).join('; ');
        if (rel) d.note += ' Cổ phiếu liên quan: ' + rel + '.';
        return Promise.resolve(d);
      });
    }

    // ---------- Điều khiển ----------
    $('cmd-groups').innerHTML = [{ id: 'all', label: 'Tất cả' }].concat(C.GROUPS).map(function (g) { return '<button type="button" data-g="' + g.id + '">' + esc(g.label) + '</button>'; }).join('');
    function syncGroups() { $('cmd-groups').querySelectorAll('button').forEach(function (b) { const on = b.dataset.g === state.group; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }); }
    $('cmd-groups').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-g]');
      if (!b) return;
      state.group = b.dataset.g;
      save(); syncGroups(); render();
      $('cmd-scroll').scrollTop = 0;
    });
    $('cmd-range').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-y]');
      if (!b) return;
      state.years = +b.dataset.y;
      save(); renderDetail();
    });
    $('cmd-body').addEventListener('click', function (e) {
      if (e.target.closest('a')) return; // mã cổ phiếu: mở đồ thị
      const tr = e.target.closest('tr[data-cmd]');
      if (tr) choose(tr.getAttribute('data-cmd'));
    });
    $('cmd-body').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-cmd]')) { e.preventDefault(); choose(e.target.getAttribute('data-cmd')); }
    });
    $('cmd-missing').innerHTML = C.MISSING.map(function (x) {
      return '<li>' + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.label) + '</a>' : esc(x.label)) + ': ' + esc(x.why) + '.</li>';
    }).join('');
    let timer = 0;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(renderDetail, 150); });
    if (VST.theme && VST.theme.onChange) VST.theme.onChange(function () { if (C.BY_ID[state.sel].frame) renderDetail(); }); // khung nhúng có màu riêng
    syncGroups();
    render();
    return { load: load, show: renderDetail };
  }

  VST.commodityPage = { start: start };
})();
