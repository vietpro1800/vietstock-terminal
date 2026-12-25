// Phòng phân tích – công cụ Tương quan: ma trận tương quan nhiều mã / ngành / thị trường, beta so với chỉ số, tương quan trượt theo
// thời gian, đồ thị phân tán và độ trễ của từng cặp. Phép tính ở js/correl.js (VST.correl).
(function () {
  'use strict';
  const VST = window.VST;
  const R = VST.correl, C = VST.labChart, esc = C.esc, F = VST.lab.fmt;
  const MAX = 20;
  const POS = 'var(--lab-c1)', NEG = 'var(--lab-c2)';
  const FREQ = [{ id: 'D', label: 'Ngày' }, { id: 'W', label: 'Tuần' }, { id: 'M', label: 'Tháng' }];
  const PPY = { W: 52, M: 12 };
  const YEARS = [{ id: '0.5', label: '6 tháng' }, { id: '1', label: '1 năm' }, { id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }];

  function presetsOf(env) {
    if (env.mk === 'vn') {
      const secs = VST.config.priceboard.sectors;
      const out = [{ id: 'sector', label: '16 ngành', items: secs.map(function (s) { return 'S:' + s.id; }).concat('VNINDEX') },
        { id: 'global', label: 'Liên thị trường', items: ['VNINDEX', 'SPX', 'XAUUSD', 'BTCUSD', 'USOIL', 'USDCNY', 'EURUSD', 'USDJPY'], freq: 'W' },
        { id: 'big', label: 'Vốn hóa lớn', items: ['VCB', 'BID', 'TCB', 'VPB', 'MBB', 'HPG', 'FPT', 'VHM', 'VIC', 'MWG', 'GAS', 'VNM', 'SSI', 'MSN'] }];
      // Danh mục theo dõi chung (Bảng giá, Đồ thị kỹ thuật): cổ phiếu VN trong danh mục, tối đa MAX − 1 mã kèm VN-Index.
      const info = VST.universe && VST.universe.info;
      const mine = VST.watchStore ? VST.watchStore.list().filter(function (x) { return info ? !!info[x] : /^[A-Z0-9]{3}$/.test(x); }) : [];
      if (mine.length >= 2) out.push({ id: 'watch', label: '★ Danh mục theo dõi', items: mine.slice(0, MAX - 1).concat('VNINDEX') });
      // Mã đang nắm theo Nhật ký lệnh (js/journal-holds.js), từ 2 mã, kèm VN-Index.
      const hm = VST.journalHolds && VST.journalHolds.get();
      const held = hm ? Object.keys(hm).filter(function (x) { return hm[x].side > 0 && (info ? !!info[x] : /^[A-Z0-9]{3}$/.test(x)); }) : [];
      if (held.length >= 2) out.push({ id: 'held', label: '● Mã đang nắm', items: held.slice(0, MAX - 1).concat('VNINDEX') });
      const bk = VST.pickLine ? VST.pickLine.basket(MAX - 1) : []; if (bk.length) out.push({ id: 'picks', label: 'Đang nắm + điểm mua', items: bk.concat('VNINDEX') }); // danh sách Hôm nay gần nhất
      ['bank', 'sec', 'realestate', 'steel', 'oil'].forEach(function (id) {
        const s = secs.filter(function (x) { return x.id === id; })[0];
        if (s) out.push({ id: id, label: s.name.replace(' & Bảo hiểm', '').replace(' & Vật liệu', ''), items: s.symbols.slice(0, 12).concat('VNINDEX') });
      });
      return out;
    }
    if (env.mk === 'fx') return [{ id: 'major', label: 'Cặp chính + vàng', items: ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD'] },
      { id: 'asia', label: 'Châu Á', items: ['USDCNY', 'USDKRW', 'USDSGD', 'USDTHB', 'USDIDR', 'USDMYR', 'USDINR', 'USDPHP', 'USDJPY'] },
      { id: 'global', label: 'Hàng hóa, chứng khoán', items: ['XAUUSD', 'USOIL', 'UKOIL', 'NATGAS', 'EURUSD', 'USDJPY', 'SPX', 'BTCUSD'], freq: 'W' }];
    if (env.mk === 'cr') return [{ id: 'top', label: 'Top 12 coin', items: VST.markets.coins(12) },
      { id: 'global', label: 'Coin và tài sản khác', items: ['BTCUSD', 'ETHUSD', 'SOLUSDT', 'XAUUSD', 'SPX', 'NDXUS', 'EURUSD', 'USOIL'], freq: 'W' }];
    const U = VST.usUniverse;
    return [{ id: 'mag', label: '7 cổ phiếu lớn', items: VST.markets.MAG7.concat('SPX') },
      { id: 'sector', label: '11 ngành', items: U.sectors.map(function (x) { return VST.assets.usFromTicker(x.etf); }).filter(Boolean).concat('SPX') },
      { id: 'global', label: 'Liên thị trường', items: ['SPX', 'NDXUS', 'GLD', 'TLTUS', 'EEM', 'BTCUSD', 'USOIL', 'EURUSD', 'VNINDEX'], freq: 'W' }];
  }

  function mount(pane, env) {
    let presets = presetsOf(env);
    const sectors = env.mk === 'vn' ? VST.config.priceboard.sectors : [];
    const st = {
      items: env.store.get('correl.items', null), years: String(env.store.get('correl.years', '1')), freq: env.store.get('correl.freq', 'D'),
      method: env.store.get('correl.method', 'pearson'), sort: env.store.get('correl.sort', true), win: Number(env.store.get('correl.win', 60)),
      pair: null, token: 0, samples: null, res: null, bars: {},
    };
    const valid = function (x) { return /^S:/.test(x) ? sectors.some(function (s) { return 'S:' + s.id === x; }) : !!env.norm(x) || VST.lab.isVn(x); };
    if (!Array.isArray(st.items) || !(st.items = st.items.filter(valid)).length) st.items = presets[env.mk === 'vn' ? 2 : 0].items.slice(0, MAX);

    pane.innerHTML =
      '<div class="panel lab-side fit-pane"><h2>Tương quan</h2>' +
        '<form class="lab-add"><input class="input" type="text" placeholder="Thêm mã…" autocomplete="off" aria-label="Thêm mã"><button class="btn btn-sm" type="submit">Thêm</button></form>' +
        '<div class="lab-chips" data-r="items"></div>' +
        '<div class="form-field"><span>Chọn nhanh một nhóm</span><div class="lab-chips" data-r="presets">' + presets.map(function (p) { return '<button type="button" class="lab-pill" data-p="' + p.id + '">' + esc(p.label) + '</button>'; }).join('') + '</div></div>' +
        '<div class="form-field"><span>Khoảng thời gian</span><div data-r="years"></div></div>' +
        '<div class="form-field"><span>Lợi suất theo</span><div data-r="freq"></div></div>' +
        '<label class="lab-check"><input type="checkbox" data-r="sort"' + (st.sort ? ' checked' : '') + '><span>Xếp mã giống nhau cạnh nhau</span></label>' +
        '<label class="lab-check"><input type="checkbox" data-r="spear"' + (st.method === 'spearman' ? ' checked' : '') + '><span>Tương quan theo thứ hạng (bớt nhiễu do phiên đột biến)</span></label>' +
        '<details class="lab-details"><summary>Cách đọc</summary><ul>' +
          '<li><b>1</b>: đi cùng nhau hoàn toàn. <b>0</b>: không liên quan. <b>−1</b>: ngược nhau hoàn toàn.</li>' +
          '<li>Danh mục toàn mã tương quan trên 0,7 thì gần như chỉ là một vị thế lớn.</li>' +
          '<li>Khi thị trường rơi mạnh, tương quan thường tăng vọt đúng lúc cần phân tán nhất: xem đường tương quan trượt.</li>' +
          '<li>So tài sản ở nhiều múi giờ (VN, Mỹ, coin) thì nên chọn theo Tuần.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');

    env.symbolBox(pane.querySelector('form.lab-add'), function (s) {
      if (st.items.indexOf(s) >= 0) return;
      if (st.items.length >= MAX) { env.notice('Tối đa ' + MAX + ' mã một lần. Bỏ bớt mã rồi thêm.'); return; }
      st.items.push(s); changed();
    });
    q('items').addEventListener('click', function (e) {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      st.items = st.items.filter(function (x) { return x !== b.dataset.x; });
      changed();
    });
    if (VST.journalHolds && env.mk === 'vn') VST.journalHolds.onChange(function () {
      presets = presetsOf(env);
      q('presets').innerHTML = presets.map(function (p) { return '<button type="button" class="lab-pill" data-p="' + p.id + '">' + esc(p.label) + '</button>'; }).join('');
    });
    q('presets').addEventListener('click', function (e) {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      const p = presets.filter(function (x) { return x.id === b.dataset.p; })[0];
      st.items = p.items.slice(0, MAX);
      if (p.freq && st.freq === 'D') { st.freq = p.freq; if (Number(st.years) < 1) st.years = '1'; paintFreq(st.freq); paintYears(st.years); }
      changed();
    });
    const paintYears = env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; env.store.set('correl.years', v); load(); });
    const paintFreq = env.seg(q('freq'), FREQ, st.freq, function (v) { st.freq = v; env.store.set('correl.freq', v); compute(); });
    q('sort').addEventListener('change', function () { st.sort = this.checked; env.store.set('correl.sort', st.sort); compute(); });
    q('spear').addEventListener('change', function () { st.method = this.checked ? 'spearman' : 'pearson'; env.store.set('correl.method', st.method); compute(); });
    changed();

    function name(x) {
      if (/^S:/.test(x)) { const s = sectors.filter(function (y) { return 'S:' + y.id === x; })[0]; return s ? s.name.replace(/ & .*$/, '').replace(/,.*$/, '') : x; }
      return env.nameOf(x);
    }
    function changed() {
      env.store.set('correl.items', st.items);
      env.store.set('correl.freq', st.freq); env.store.set('correl.years', st.years);
      q('items').innerHTML = st.items.map(function (x) { return '<span class="lab-chip">' + esc(name(x)) + '<button type="button" data-x="' + esc(x) + '" aria-label="Bỏ ' + esc(name(x)) + '">×</button></span>'; }).join('');
      load();
    }
    function symbolsOf(x) { return /^S:/.test(x) ? sectors.filter(function (y) { return 'S:' + y.id === x; })[0].symbols.slice(0, 8) : [x]; }

    async function load() {
      const token = ++st.token;
      if (st.items.length < 2) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Thêm ít nhất 2 mã để so sánh.</p></div>'; st.res = null; return; }
      const need = [];
      const add = function (s) { if (need.indexOf(s) < 0) need.push(s); };
      st.items.forEach(function (x) { symbolsOf(x).forEach(add); });
      if (env.benchmark) add(env.benchmark);
      out.innerHTML = '<div class="panel lab-card"><div class="lab-load"><span data-r="ptext">Đang tải giá ' + need.length + ' mã…</span><div class="lab-prog"><i></i></div></div></div>';
      env.status('Đang tải…', 'loading');
      const bar = out.querySelector('.lab-prog i');
      const got = await env.data.many(need, Number(st.years) + 0.05, function (d, n) { if (token === st.token) bar.style.width = Math.round(d / n * 100) + '%'; });
      if (token !== st.token) return;
      st.bars = got;
      const bad = st.items.filter(function (x) { return symbolsOf(x).every(function (s) { return !got[s].bars; }); });
      env.notice(bad.length ? 'Không tải được: ' + bad.map(name).join(', ') + '.' : '');
      env.status(bad.length ? 'Thiếu ' + bad.length + ' mã' : 'Đã tải ' + need.length + ' mã', bad.length ? 'error' : 'ok');
      compute();
    }

    function sampleOf(x) {
      const list = symbolsOf(x).map(function (s) { return st.bars[s] && st.bars[s].bars; }).filter(Boolean).map(function (b) { return R.sample(b, st.freq); });
      if (!list.length) return null;
      return /^S:/.test(x) ? R.basket(list, Math.min(3, list.length)) : list[0];
    }

    function compute() {
      const samples = {};
      const minN = st.freq === 'M' ? 6 : 10;
      let items = st.items.filter(function (x) { const s = sampleOf(x); if (s && s.length > minN) { samples[x] = s; return true; } return false; });
      if (items.length < 2) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Chưa đủ số liệu để tính. Hãy chọn khoảng thời gian dài hơn hoặc lợi suất theo ngày.</p></div>'; return; }
      let mx = R.matrix(samples, items, st.method, minN);
      if (st.sort && items.length > 2) { const o = R.order(mx.m); items = o.map(function (i) { return items[i]; }); mx = R.matrix(samples, items, st.method, minN); }
      st.res = { items: items, m: mx.m, n: mx.n, samples: samples, bench: env.benchmark && st.bars[env.benchmark] && st.bars[env.benchmark].bars ? R.sample(st.bars[env.benchmark].bars, st.freq) : null };
      if (!st.pair || items.indexOf(st.pair[0]) < 0 || items.indexOf(st.pair[1]) < 0) { const p = R.pairs(mx.m, items); st.pair = p.length ? [p[0].a, p[0].b] : [items[0], items[1]]; }
      render();
    }

    function render() {
      const r = st.res, items = r.items;
      const ps = R.pairs(r.m, items);
      const avg = ps.length ? R.mean(ps.map(function (p) { return p.r; })) : 0;
      const eff = items.length / (1 + (items.length - 1) * Math.max(0, avg));
      const top = ps[0], low = ps[ps.length - 1];
      const pairTxt = function (p) { return p ? esc(name(p.a)) + ' – ' + esc(name(p.b)) : ''; };
      out.innerHTML =
        '<div class="panel lab-card"><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Tương quan trung bình</span><b>' + F.dec(avg, 2) + '</b><small>' + ps.length + ' cặp</small></div>' +
          '<div class="lab-kpi"><span>Phân tán thực tế</span><b>' + F.dec(eff, 1) + ' mã</b><small>cầm đều ' + items.length + ' mã này tương đương chừng đó mã độc lập</small></div>' +
          (top ? '<div class="lab-kpi"><span>Giống nhau nhất</span><b>' + F.dec(top.r, 2) + '</b><small>' + pairTxt(top) + '</small></div>' : '') +
          (low ? '<div class="lab-kpi"><span>Khác nhau nhất</span><b>' + F.dec(low.r, 2) + '</b><small>' + pairTxt(low) + '</small></div>' : '') + '</div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Ma trận tương quan</h2><button type="button" class="btn btn-sm" data-r="csv">Xuất CSV</button></div>' +
          '<p class="lab-legend"><span style="color:' + POS + '"><i class="area" style="opacity:.6"></i><em class="dim">Cùng chiều</em></span><span style="color:' + NEG + '"><i class="area" style="opacity:.6"></i><em class="dim">Ngược chiều</em></span><span>Bấm một ô để xem chi tiết cặp đó ở dưới</span></p><div data-r="matrix"></div></div>' +
        '<div class="panel lab-card" data-r="pairbox"></div>' +
        (items.length > 3 ? '<div class="panel lab-card"><div class="lab-head"><h2>Bản đồ quan hệ</h2></div><p class="lab-note" data-r="treenote" style="margin-top:0"></p><div class="lab-chart" data-r="tree"></div></div>' : '') +
        (r.bench ? '<div class="panel lab-card"><div class="lab-head"><h2>Beta so với ' + esc(env.nameOf(env.benchmark)) + '</h2></div><div class="lab-grid2"><div data-r="beta"></div><div class="table-scroll" data-r="btable"></div></div>' +
          '<p class="lab-note">Beta 1,3: khi ' + esc(env.nameOf(env.benchmark)) + ' đi 1% thì mã thường đi 1,3% cùng chiều. "Beta khi giảm" chỉ tính các phiên chỉ số giảm: cao hơn "khi tăng" là mã rơi nhiều hơn lên. R² là phần biến động của mã do chỉ số giải thích, phần còn lại là chuyện riêng của mã.</p></div>' : '');
      drawMatrix(); drawPair(); if (items.length > 3) drawTree(); if (r.bench) drawBeta();
      q('csv').addEventListener('click', function () {
        const n = function (v) { return v == null ? '' : v.toFixed(3); };
        VST.lab.download('tuong-quan_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv', '\ufeff,' + items.map(name).join(',') + '\n' + items.map(function (x, i) { return name(x) + ',' + r.m[i].map(n).join(','); }).join('\n'));
      });
      q('matrix').addEventListener('click', function (e) {
        const td = e.target.closest('td[data-pair]');
        if (!td) return;
        const ij = td.dataset.pair.split('-').map(Number);
        st.pair = [items[ij[0]], items[ij[1]]];
        q('matrix').querySelectorAll('td.sel').forEach(function (x) { x.classList.remove('sel'); });
        td.classList.add('sel');
        drawPair();
      });
    }

    function drawMatrix() {
      const r = st.res, items = r.items;
      q('matrix').innerHTML = C.heat({ corner: '', max: 1, pos: POS, neg: NEG,
        head: items.map(function (x) { return name(x); }),
        rows: items.map(function (x, i) {
          return { label: name(x), cells: items.map(function (y, j) {
            const v = r.m[i][j];
            if (i === j) return { v: null, text: '·' };
            return { v: v, text: v == null ? '' : F.dec(v, 2), cls: x === st.pair[0] && y === st.pair[1] ? 'sel' : '', attr: ' data-pair="' + i + '-' + j + '"',
              tip: '<b>' + esc(name(x)) + ' – ' + esc(name(y)) + '</b><span><i>Tương quan</i>' + F.dec(v, 2) + '</span><p>' + (v == null ? '' : R.word(v)) + ', ' + r.n[i][j] + ' kỳ</p>' };
          }) };
        }) });
    }

    // Bản đồ quan hệ: mỗi mã nối với mã nó đi cùng nhất, mã làm trung tâm nằm giữa.
    function drawTree() {
      const r = st.res, items = r.items, t = R.tree(r.m), el = q('tree');
      const near = function (i) { let b = -1; items.forEach(function (x, j) { if (j !== i && r.m[i][j] != null && (b < 0 || r.m[i][j] > r.m[i][b])) b = j; }); return b; };
      const weak = t.edges.slice().sort(function (a, b) { return a.r - b.r; })[0], loner = items.map(function (x, i) { return { i: i, r: near(i) < 0 ? 0 : r.m[i][near(i)] }; }).sort(function (a, b) { return a.r - b.r; })[0];
      q('treenote').innerHTML = 'Mỗi mã nối với mã nó đi cùng nhất. <b>' + esc(name(items[t.root])) + '</b> là trung tâm, nối với ' + t.deg[t.root] + ' mã. <b>' + esc(name(items[loner.i])) + '</b> đứng riêng nhất (gần nhất cũng chỉ ' + F.dec(loner.r, 2) + '), hợp để phân tán. Nét càng đậm là đi cùng càng chặt; bấm một nét để xem cặp đó.';
      C.mount(el, function (w) {
        const h = Math.min(520, Math.max(320, w * 0.62)), mx = w < 500 ? 40 : 70, my = 30;
        const X = function (p) { return w / 2 + p.x * (w / 2 - mx); }, Y = function (p) { return h / 2 + p.y * (h / 2 - my); };
        let s = '<svg class="lab-svg lab-tree" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Bản đồ quan hệ giữa các mã">';
        t.edges.forEach(function (e) {
          const a = t.pos[e.i], b = t.pos[e.j], x1 = X(a), y1 = Y(a), x2 = X(b), y2 = Y(b), v = Math.max(0, e.r);
          const tipH = '<b>' + esc(name(items[e.i])) + ' – ' + esc(name(items[e.j])) + '</b><span><i>Tương quan</i>' + F.dec(e.r, 2) + '</span><p>' + R.word(e.r) + (e === weak ? ', mối nối lỏng nhất' : '') + '</p>';
          s += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + (e.r >= 0 ? POS : NEG) + '" stroke-width="' + (1 + v * 5).toFixed(1) + '" stroke-opacity="' + (0.25 + v * 0.6).toFixed(2) + '"/>' +
            '<line class="lab-hit" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" data-e="' + e.i + '-' + e.j + '" data-tip="' + esc(tipH) + '"/>';
        });
        items.forEach(function (x, i) {
          const p = t.pos[i], n = near(i), px = X(p), py = Y(p), rad = 6 + Math.min(4, t.deg[i]) * 2;
          const tipH = '<b>' + esc(name(x)) + '</b>' + (n >= 0 ? '<span><i>Đi cùng nhất</i>' + esc(name(items[n])) + ' ' + F.dec(r.m[i][n], 2) + '</span>' : '') + '<span><i>Số mối nối</i>' + t.deg[i] + '</span>';
          s += '<g data-tip="' + esc(tipH) + '"><circle cx="' + px + '" cy="' + py + '" r="' + rad + '" class="lab-node' + (i === t.root ? ' root' : '') + '"/><text class="lab-ptlabel" x="' + px + '" y="' + (py + (p.y > 0.15 ? rad + 13 : -rad - 5)) + '" text-anchor="middle">' + esc(name(x)) + '</text></g>';
        });
        el.innerHTML = s + '</svg>';
      });
      el.addEventListener('click', function (e) {
        const l = e.target.closest('[data-e]');
        if (!l) return;
        const ij = l.dataset.e.split('-').map(Number);
        st.pair = [items[ij[0]], items[ij[1]]];
        drawPair();
        q('pairbox').scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }

    function drawPair() {
      const r = st.res, a = st.pair[0], b = st.pair[1];
      const p = R.pair(r.samples[a], r.samples[b]);
      const box = q('pairbox');
      const rr = R.pearson(p.a, p.b), rg = R.regress(p.a, p.b, st.freq === 'D' ? env.ppy : PPY[st.freq]);
      const wins = st.freq === 'D' ? [20, 60, 120] : st.freq === 'W' ? [13, 26, 52] : [12, 24];
      let win = wins.indexOf(st.win) >= 0 ? st.win : wins[Math.min(1, wins.length - 1)];
      const unit = st.freq === 'D' ? 'phiên' : st.freq === 'W' ? 'tuần' : 'tháng';
      const lg = R.lags(p, 5), noise = R.noise(p.a.length);
      const lead = lg.filter(function (x) { return x.k !== 0; }).sort(function (x, y) { return Math.abs(y.r) - Math.abs(x.r); })[0];
      box.innerHTML = '<div class="lab-title"><h2>' + esc(name(a)) + ' và ' + esc(name(b)) + '</h2><span>' + p.a.length + ' ' + unit + '</span></div>' +
        '<p class="lab-lead">Tương quan <b>' + F.dec(rr, 2) + '</b>, ' + (rr == null ? 'chưa đủ số liệu' : R.word(rr)) + '. ' +
          (rg ? 'Khi ' + esc(name(b)) + ' tăng 1% thì ' + esc(name(a)) + ' thường ' + (rg.beta >= 0 ? 'tăng' : 'giảm') + ' ' + F.dec(Math.abs(rg.beta), 2) + '%.' : '') + '</p>' +
        '<div class="lab-grid2" style="margin-top:var(--sp-3)">' +
          '<div><div class="lab-head"><b>Tương quan theo thời gian</b><div data-r="win"></div></div><div class="lab-chart" data-r="roll"></div></div>' +
          '<div><div class="lab-head"><b>Từng ' + unit + '</b></div><div class="lab-chart" data-r="scat"></div></div>' +
          '<div class="lab-span"><div class="lab-head"><b>Ai đi trước?</b></div><div class="lab-chart" data-r="lag"></div><p class="lab-note">' +
            (lead && Math.abs(lead.r) > Math.max(noise * 1.5, 0.08) ? 'Lệch pha rõ nhất: <b>' + esc(name(lead.k > 0 ? b : a)) + '</b> đi trước ' + Math.abs(lead.k) + ' ' + unit + ' (tương quan ' + F.dec(lead.r, 2) + '). Mức này yếu hơn cùng kỳ thì chỉ nên coi là gợi ý.'
              : 'Không bên nào đi trước rõ ràng: tương quan lệch pha đều nằm trong vùng nhiễu ±' + F.dec(noise, 2) + '.') + '</p></div></div>';
      const drawRoll = function () {
        const s = R.rolling(p, win);
        if (!s.length) { q('roll').innerHTML = '<p class="state-msg is-empty">Cần hơn ' + win + ' ' + unit + ' để tính.</p>'; return; }
        const fd = VST.season ? VST.season.fmtDay : String;
        C.lines(q('roll'), { series: [{ name: 'Tương quan ' + win + ' ' + unit, color: POS, pts: s }], xTicks: C.dayTicks, tipX: fd, yFmt: function (v) { return F.dec(v, 1); }, tipFmt: function (v) { return F.dec(v, 2); },
          hlines: [{ y: rr, label: 'cả kỳ ' + F.dec(rr, 2) }], zero: true, max: Math.min(1.02, Math.max.apply(null, s.map(function (x) { return x[1] || 0; })) + 0.1), min: Math.max(-1.02, Math.min(0, Math.min.apply(null, s.map(function (x) { return x[1] || 0; })) - 0.05)), h: 250, label: 'Tương quan trượt' });
      };
      env.seg(q('win'), wins.map(function (w) { return { id: w, label: w + ' ' + unit }; }), win, function (v) { win = st.win = Number(v); env.store.set('correl.win', win); drawRoll(); });
      drawRoll();
      const fd = VST.season.fmtDay;
      const xs = p.b.slice().sort(function (x, y) { return x - y; }), lo = xs[0], hi = xs[xs.length - 1];
      C.scatter(q('scat'), { cloud: { pts: p.b.map(function (x, i) { return [x, p.a[i]]; }), color: POS, size: 5, op: 0.45,
        tip: function (i) { return '<b>' + fd(p.days[i]) + '</b><span><i>' + esc(name(b)) + '</i>' + F.signed(p.b[i], 2) + '</span><span><i>' + esc(name(a)) + '</i>' + F.signed(p.a[i], 2) + '</span>'; } },
      lines: rg ? [{ color: NEG, pts: [[lo, rg.alpha / (st.freq === 'D' ? env.ppy : PPY[st.freq]) + rg.beta * lo], [hi, rg.alpha / (st.freq === 'D' ? env.ppy : PPY[st.freq]) + rg.beta * hi]], noFit: true }] : [],
      xFmt: F.axis, yFmt: F.axis, xLabel: name(b), yLabel: name(a), h: 250, label: 'Phân tán lợi suất' });
      C.bars(q('lag'), { items: lg.map(function (x) {
        const t = x.k === 0 ? 'Cùng lúc' : (x.k > 0 ? name(b) : name(a)) + ' trước ' + Math.abs(x.k);
        return { label: t, v: x.r, color: x.r >= 0 ? POS : NEG, faded: Math.abs(x.r) < noise,
          tip: '<b>' + esc(t) + (x.k ? ' ' + unit : '') + '</b><span><i>Tương quan</i>' + F.dec(x.r, 2) + '</span>' + (Math.abs(x.r) < noise ? '<p>Trong vùng nhiễu</p>' : '') };
      }), fmt: function (v) { return F.dec(v, 2); }, h: 170, labelMin: 96, label: 'Tương quan lệch pha' });
    }

    function drawBeta() {
      const r = st.res, ppy = st.freq === 'D' ? env.ppy : PPY[st.freq];
      const rows = r.items.filter(function (x) { return x !== env.benchmark; }).map(function (x) { const p = R.pair(r.samples[x], r.bench); return { x: x, g: R.regress(p.a, p.b, ppy) }; })
        .filter(function (o) { return o.g; }).sort(function (a, b) { return b.g.beta - a.g.beta; });
      if (!rows.length) { q('beta').innerHTML = '<p class="state-msg is-empty">Chưa đủ số liệu.</p>'; return; }
      q('beta').innerHTML = C.hbars(rows.map(function (o) {
        return { label: name(o.x), v: o.g.beta, text: F.dec(o.g.beta, 2), color: o.g.beta >= 0 ? POS : NEG, tip: '<b>' + esc(name(o.x)) + '</b><span><i>Beta</i>' + F.dec(o.g.beta, 2) + ' ± ' + F.dec(1.96 * o.g.se, 2) + '</span><span><i>R²</i>' + F.pct(o.g.r2, 0) + '</span>' };
      }));
      q('btable').innerHTML = '<table class="lab-table"><thead><tr><th>Mã</th><th>Khi tăng</th><th>Khi giảm</th><th>R²</th><th>Biến động năm</th><th title="Phần lợi suất năm không do chỉ số">Alpha năm</th></tr></thead><tbody>' + rows.map(function (o) {
        const g = o.g;
        return '<tr><td>' + esc(name(o.x)) + '</td><td>' + (g.up ? F.dec(g.up.beta, 2) : '–') + '</td><td>' + (g.down ? F.dec(g.down.beta, 2) : '–') + '</td><td>' + F.pct(g.r2, 0) + '</td><td>' + F.pct(g.vol, 0) + '</td><td class="' + F.cls(g.alpha) + '">' + F.signed(g.alpha, 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
    }
    return {};
  }

  VST.labTools.push({ id: 'correl', label: 'Tương quan', mount: mount });
})();
