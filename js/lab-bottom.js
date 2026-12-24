// Phòng phân tích – công cụ Đáy thị trường: tự dò các đáy lớn của VN-Index theo hai mức % người dùng đặt (giảm từ đỉnh, tăng từ đáy), rồi xếp
// các nhóm ngành theo hiệu suất T+N sau đáy (mặc định) hoặc theo thứ tự tạo đáy, ở từng đáy và gộp nhiều đáy. Phép tính ở js/bottoms.js (VST.bottoms); giá dài hạn từng mã ở VST.LongCloseSource (js/data.js).
(function () {
  'use strict';
  const VST = window.VST;
  const B = VST.bottoms, C = VST.labChart, esc = C.esc, F = VST.lab.fmt;
  const P = B.PARAMS;
  const EARLY = 'var(--lab-c1)', LATE = 'var(--lab-c2)', SAME = 'var(--lab-c4)';
  const QUICK = [10, 15, 20, 30];

  function mount(pane, env) {
    const fd = VST.season.fmtDay, dayOf = VST.season.dayOf;
    const lim = function (v) { v = Number(v); return v >= 5 && v <= 60 ? v : 20; };
    const st = { fall: lim(env.store.get('bottom.fall', 20)), rise: lim(env.store.get('bottom.rise', 20)), detail: env.store.get('bottom.detail', '0') === '1',
      view: env.store.get('bottom.view', 'perf') === 'order' ? 'order' : 'perf', N: B.STEPS.indexOf(Number(env.store.get('bottom.n', 20))) >= 0 ? Number(env.store.get('bottom.n', 20)) : 20, aft: null,
      days: null, px: null, real: 0, corr: null, eps: [], sel: null, open: null, syms: null, groups: {}, all: null, loading: false };

    pane.innerHTML =
      '<div class="panel lab-side fit-pane"><h2>Đáy thị trường</h2>' +
        '<div class="form-field"><span>Đáy lớn là khi VN-Index</span><div class="lab-fields">' +
          '<label class="form-field"><span>Giảm từ đỉnh ít nhất (%)</span><input class="input" data-r="fall"></label>' +
          '<label class="form-field"><span>Rồi tăng từ đáy ít nhất (%)</span><input class="input" data-r="rise"></label></div></div>' +
        '<div class="lab-chips" data-r="quick" role="group" aria-label="Chọn nhanh mức phần trăm">' + QUICK.map(function (v) { return '<button type="button" class="lab-pill" data-q="' + v + '">' + v + '%</button>'; }).join('') + '</div>' +
        '<div class="form-field"><span>Chia nhóm</span><div data-r="detail"></div></div>' +
        '<div class="form-field"><span data-r="count">Các đáy dò được</span><div class="btm-list" data-r="list"></div></div>' +
        '<details class="lab-details"><summary>Cách tính và giới hạn</summary><ul>' +
          '<li><b>Hiệu suất T+N</b>: coi như chia tiền đều cho mọi mã trong nhóm ở giá đóng cửa ngày VN-Index tạo đáy, giữ nguyên N phiên, chưa trừ phí. Mọi nhóm chung một mốc nên so được với nhau. VN-Index nghiêng về mã vốn hóa lớn, còn nhóm tính mọi mã như nhau.</li>' +
          '<li><b>Đáy của nhóm</b>: ngày chỉ số nhóm đóng cửa thấp nhất, tìm từ đỉnh VN-Index đến ' + P.after + ' phiên sau đáy VN-Index. Lệch không quá ' + P.same + ' phiên coi là cùng lúc.</li>' +
          '<li><b>Chỉ số nhóm</b> do web tự tính: mọi mã nặng như nhau, gồm mã HOSE (kể cả mã từ HNX chuyển sang) có khớp lệnh ít nhất ' + P.minTraded + ' trong ' + P.active + ' phiên gần nhất. Dầu khí và Viễn thông ít mã nên tính cả UPCoM. Kết quả có thể khác chỉ số ngành tính theo vốn hóa.</li>' +
          '<li>Nhóm giảm chưa tới ' + P.minFall * 100 + '% thì coi là không giảm theo và không xếp hạng.</li>' +
          '<li>Danh sách mã và cách chia ngành là của hiện nay, nên thiếu các mã đã hủy niêm yết. Giá từng mã có từ 2013, càng về trước càng ít mã.</li>' +
          '<li>Nguồn có VN-Index thật từ 24/08/2017. Trước đó web ước tính bằng số cổ phiếu hiện nay nhân giá các mã HOSE, nên ngày đáy gần đúng còn mức điểm và phần trăm có thể lệch.</li>' +
          '<li>Chỉ biết một ngày là đáy sau khi giá đã tăng lại. Đây là số liệu nhìn lại, không phải tín hiệu mua.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"><div class="panel lab-card" data-r="index"><p class="state-msg is-loading">Đang tải VN-Index…</p></div>' +
        '<div data-r="one"></div><div data-r="more"></div><div data-r="sum"></div></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };

    const setFall = VST.lab.bindNumber(q('fall'), st.fall, { min: 5, max: 60, d: 1 }, function (v) { st.fall = v; changed(); });
    const setRise = VST.lab.bindNumber(q('rise'), st.rise, { min: 5, max: 60, d: 1 }, function (v) { st.rise = v; changed(); });
    q('quick').addEventListener('click', function (e) {
      const b = e.target.closest('[data-q]');
      if (!b) return;
      st.fall = st.rise = Number(b.dataset.q);
      setFall(st.fall); setRise(st.rise);
      changed();
    });
    env.seg(q('detail'), [{ id: '0', label: '19 ngành' }, { id: '1', label: 'Nhóm nhỏ hơn' }], st.detail ? '1' : '0', function (v) { st.detail = v === '1'; st.open = null; env.store.set('bottom.detail', v); paint(); });
    q('list').addEventListener('click', function (e) { const b = e.target.closest('[data-day]'); if (b) pick(Number(b.dataset.day)); });
    q('out').addEventListener('click', function (e) {
      if (e.target.closest('[data-again]')) { start(); return; }
      if (e.target.closest('[data-csv]')) { csv(); return; }
      const h = e.target.closest('[data-n]'), v = e.target.closest('[data-view]');
      if (h || v) {
        if (h) { st.N = Number(h.dataset.n); env.store.set('bottom.n', st.N); } else { st.view = v.dataset.view; env.store.set('bottom.view', st.view); }
        // Giữ nguyên chỗ đang xem khi phần phía trên đổi độ dài.
        const box = (h || v).closest('[data-r]').dataset.r, top = q(box).getBoundingClientRect().top;
        paintOne(); paintSum();
        const moved = function () { return q(box).getBoundingClientRect().top - top; };
        q('out').scrollTop += moved();
        if (Math.abs(moved()) > 1) window.scrollBy(0, moved()); // điện thoại: cả trang cuộn, không phải ô này
        return;
      }
      const d = e.target.closest('[data-pick]');
      if (d) { st.open = d.dataset.g || st.open; pick(Number(d.dataset.pick)); q('one').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      const g = e.target.closest('[data-g]');
      if (g) { st.open = st.open === g.dataset.g ? null : g.dataset.g; paintOne(); if (st.open) q('more').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    });
    start();

    function changed() { env.store.set('bottom.fall', st.fall); env.store.set('bottom.rise', st.rise); paint(); }
    function pick(day) { st.sel = day; paintList(); paintOne(); }
    const dayAt = function (i) { return st.days[i]; };
    const pts = function (v) { return F.num(v, v < 1000 ? 1 : 0); };

    // ---------- Tải ----------
    async function start() {
      if (st.loading) return;
      st.loading = true;
      env.status('Đang tải…', 'loading');
      try {
        const today = VST.ForeignSource.vnToday();
        const day = function (d) { return Math.round(Date.parse(d + 'T00:00:00Z') / 86400000); };
        const by = {}, end = day(today.date) - (today.closed ? 0 : 1);
        (await env.data.load('VNINDEX', 0)).forEach(function (b) { if (b.close > 0) by[dayOf(b.time)] = b.close; });
        st.days = Object.keys(by).map(Number).filter(function (d) { return d <= end; }).sort(function (a, b) { return a - b; });
        st.px = st.days.map(function (d) { return by[d]; });
        st.real = st.days[0];
        if (st.days.length < 300) { st.days = null; throw new VST.DataError('Chưa đủ lịch sử VN-Index.'); }
        paint();
        await loadSymbols(new Date(st.days[st.days.length - 1] * 86400000).toISOString().slice(0, 10));
      } catch (e) {
        env.status('Lỗi tải dữ liệu', 'error');
        q(st.days ? 'one' : 'index').innerHTML = (st.days ? '<div class="panel lab-card">' : '') + '<p class="state-msg is-error">' + esc(env.errorText(e)) + '</p><button type="button" class="btn btn-sm" data-again>Tải lại</button>' + (st.days ? '</div>' : '');
      }
      st.loading = false;
    }
    async function loadSymbols(last) {
      if (st.syms) return;
      const list = B.symbolsOf(VST.universe);
      let bar = null, txt = null;
      q('one').innerHTML = '<div class="panel lab-card"><div class="lab-load"><span data-r="ptext">Đang tải giá các mã…</span><div class="lab-prog"><i></i></div><small>Lần đầu tải giá từ khi niêm yết của ' + list.length + ' mã nên hơi lâu. Các lần sau chỉ tải phiên mới.</small></div></div>';
      txt = q('ptext'); bar = q('one').querySelector('.lab-prog i');
      const got = await new VST.LongCloseSource().load(list, { last: last, onProgress: function (d, n) { bar.style.width = Math.round(d / n * 100) + '%'; txt.textContent = 'Đang tải giá các mã: ' + d + ' / ' + n; } });
      await extend(got.syms);
      st.syms = {};
      Object.keys(got.syms).forEach(function (s) { const a = B.align(st.days, got.syms[s]); st.syms[s] = { symbol: s, c: a.c, v: a.v, r: B.member(a) }; });
      env.status(got.missing.length ? 'Thiếu giá ' + got.missing.length + ' mã' : 'Đã có giá ' + list.length + ' mã', 'ok');
      paint();
    }
    // Các năm nguồn không có VN-Index (trước 24/8/2017) mà từng mã có giá: dùng chỉ số ước tính theo vốn hóa, ghi rõ trên trang.
    async function extend(recs) {
      try {
        // 299 mã HNX chuyển sang HOSE từ 28/12/2026 không nằm trong VN-Index các năm này nên không tính.
        const all = await new VST.FundamentalSource().getAllRatios(), list = [];
        Object.keys(recs).forEach(function (s) { const n = all[s] && all[s].shares; if (n > 0 && VST.universe.info[s].exchange === 'hose' && !(VST.exchanges && VST.exchanges.has(s))) list.push({ rec: recs[s], shares: n }); });
        const b = B.backfill(st.days, st.px, list);
        if (!b || !(b.corr >= 0.9)) return; // không khớp chỉ số thật thì thôi, chỉ dùng phần có thật
        st.days = b.days.concat(st.days); st.px = b.px.concat(st.px); st.corr = b.corr;
      } catch (e) { /* thiếu số cổ phiếu thì chỉ dùng phần có VN-Index thật */ }
    }
    const est = function (i) { return st.days[i] < st.real; };
    function groups() {
      const k = st.detail ? 'b' : 'a';
      if (!st.groups[k]) {
        st.groups[k] = B.groups(VST.universe, st.detail).map(function (g) {
          const list = g.symbols.filter(function (s) { return st.syms[s]; }), x = B.groupIndex(list.map(function (s) { return st.syms[s].r; }), st.days.length);
          return { id: g.id, name: g.name, symbols: list, syms: list.map(function (s) { return st.syms[s]; }), px: x.px, count: x.count };
        });
      }
      return st.groups[k];
    }

    // ---------- Vẽ ----------
    function paint() {
      pane.querySelectorAll('[data-q]').forEach(function (b) { const on = Number(b.dataset.q) === st.fall && st.fall === st.rise; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
      if (!st.days) return;
      st.eps = B.find(st.px, st.fall / 100, st.rise / 100);
      st.all = st.syms ? st.eps.map(function (e) { return B.episode(groups(), e, st.days.length); }) : null;
      st.aft = st.syms ? st.eps.map(function (e) { return B.after(groups(), st.px, e, st.days.length); }) : null;
      if (!st.eps.some(function (e) { return dayAt(e.low) === st.sel; })) {
        // Mặc định: đáy đã xác nhận gần nhất.
        const ok = st.eps.filter(function (e) { return e.confirmed; }), l = ok[ok.length - 1] || st.eps[st.eps.length - 1];
        st.sel = l ? dayAt(l.low) : null;
      }
      paintList(); paintIndex(); paintOne(); paintSum();
    }
    function paintList() {
      q('count').textContent = st.eps.length ? 'Các đáy dò được: ' + st.eps.length : 'Các đáy dò được';
      q('list').innerHTML = st.eps.length ? st.eps.slice().reverse().map(function (e) {
        const d = dayAt(e.low), on = d === st.sel;
        return '<button type="button" class="btm-item' + (on ? ' active' : '') + '" data-day="' + d + '" aria-pressed="' + on + '"><b>' + fd(d) + '</b><span>' + (est(e.low) ? '≈ ' : '') + pts(st.px[e.low]) + ' điểm</span>' +
          '<small><i class="down">' + F.signed(e.fall, 0) + '</i> từ đỉnh, <i class="up">' + F.signed(e.rise, 0) + '</i> sau đó' + (e.confirmed ? '' : ' <em>chưa xác nhận</em>') + (est(e.low) ? ' <em>ước tính</em>' : '') + '</small></button>';
      }).join('') : '<p class="state-msg is-empty">Không có đợt nào đạt hai mức này. Hãy hạ mức phần trăm.</p>';
    }
    function paintIndex() {
      const n = st.days.length, step = Math.max(1, Math.floor(n / 1600)), keep = {}, line = [];
      st.eps.forEach(function (e) { keep[e.low] = keep[e.peak] = 1; });
      for (let i = 0; i < n; i++) if (i % step === 0 || i === n - 1 || keep[i] || st.days[i] === st.real) line.push([st.days[i], st.px[i]]);
      q('index').innerHTML = '<div class="lab-head"><h2>VN-Index và các đáy lớn</h2><span class="dim">' + fd(st.days[0]) + ' đến ' + fd(st.days[n - 1]) + '</span></div><div class="lab-chart" data-r="ixchart"></div>' +
        '<p class="lab-note">Giảm từ ' + F.trim(st.fall, 1) + '% trở lên so với đỉnh trước, rồi tăng từ ' + F.trim(st.rise, 1) + '% trở lên. Chọn từng đáy ở danh sách.' +
          (st.corr ? ' Nét đứt, trước ' + fd(st.real) + ', là VN-Index do web ước tính từ giá các mã HOSE vì nguồn không có chỉ số thật (mức thay đổi mỗi ngày khớp chỉ số thật ' + F.dec(st.corr, 2) + ' trên 1 ở ba năm sau đó).' : '') + '</p>';
      C.lines(q('ixchart'), { series: [{ name: 'VN-Index', color: 'var(--text-dim)', w: 1.4, pts: line.filter(function (p) { return p[0] >= st.real; }) }].concat(st.corr ? [{ name: 'VN-Index ước tính', color: 'var(--text-dim)', w: 1.2, dash: '3 3', pts: line.filter(function (p) { return p[0] <= st.real; }) }] : [], [
        { name: 'Đáy', color: EARLY, w: 0.01, dots: true, noTip: true, pts: st.eps.map(function (e) { return [st.days[e.low], st.px[e.low]]; }) }]),
        log: true, xTicks: C.dayTicks, tipX: fd, yFmt: function (v) { return F.num(v); }, tipFmt: pts, h: 220, label: 'VN-Index và các đáy lớn' });
    }

    const leadText = function (r) {
      if (r.status === 'late') return 'chưa thấy đáy';
      return Math.abs(r.lead) <= P.same ? (r.lead ? 'cùng lúc' : 'cùng ngày') : (r.lead > 0 ? 'sớm ' : 'muộn ') + Math.abs(r.lead) + ' phiên';
    };
    const colorOf = function (r) { return r.lead > P.same ? EARLY : r.lead < -P.same ? LATE : SAME; };
    const names = function (l) { return l.map(function (r) { return '<b>' + esc(r.name) + '</b>'; }).join(', '); };

    // Hàng nút: cách xếp và mốc T+N, có ở cả phần một đáy lẫn phần gộp.
    function bar() {
      const btn = function (attr, id, label, on, tip) { return '<button type="button" ' + attr + '="' + id + '" class="lab-pill' + (on ? ' active' : '') + '" aria-pressed="' + on + '"' + (tip ? ' title="' + tip + '"' : '') + '>' + label + '</button>'; };
      return '<div class="btm-bar"><div class="lab-chips" role="group" aria-label="Xếp nhóm theo">' + btn('data-view', 'perf', 'Hiệu suất sau đáy', st.view === 'perf') + btn('data-view', 'order', 'Thứ tự tạo đáy', st.view === 'order') + '</div>' +
        '<div class="lab-chips" role="group" aria-label="Số phiên sau đáy">' + B.STEPS.map(function (n) { return btn('data-n', n, 'T+' + n, n === st.N, n + ' phiên sau ngày VN-Index tạo đáy'); }).join('') + '</div></div>';
    }
    const T = function () { return 'T+' + st.N; };
    const points = function (v) { return F.signed(v, 0).replace('%', ' điểm %'); };

    function curAfter() { return st.aft && st.aft.filter(function (a) { return dayAt(a.ep.low) === st.sel; })[0]; }
    function current() { return st.all && st.all.filter(function (e) { return dayAt(e.ep.low) === st.sel; })[0]; }
    function paintOne() {
      const box = q('one');
      if (!st.all) return; // còn đang tải giá các mã
      const e = current();
      q('more').innerHTML = '';
      if (!e) { box.innerHTML = ''; return; }
      const head = '<div class="lab-title"><h2>Đáy ' + fd(st.sel) + '</h2><span>VN-Index ' + (est(e.ep.low) ? 'ước tính ' : '') + pts(st.px[e.ep.low]) + ' điểm, đỉnh trước ' + fd(dayAt(e.ep.peak)) + '</span></div>' + bar();
      if (st.view === 'perf') { box.innerHTML = '<div class="panel lab-card">' + head + perfOne(e) + '</div>'; if (st.open) paintMore(e); return; }
      if (!e.enough) {
        box.innerHTML = '<div class="panel lab-card">' + head + '<p class="state-msg is-empty">Hồi đó mới có ' + (e.rows.length + e.none.length) + ' nhóm đủ mã để tính, chưa xếp thứ tự được.</p></div>';
        return;
      }
      const seen = e.rows.filter(function (r) { return r.status === 'ok'; });
      const count = function (f) { return e.rows.filter(f).length; };
      const lo = Math.max(-P.after, Math.min(-5, Math.min.apply(null, e.rows.map(function (r) { return r.lead; })))), hiRaw = Math.max.apply(null, e.rows.map(function (r) { return r.lead; })), hi = Math.max(5, Math.min(250, hiRaw));
      const gain = {}, now = B.ranking(curAfter(), st.N);
      if (now) now.rows.forEach(function (r) { gain[r.id] = r.v; });
      const X = function (lead) { return ((hi - Math.min(hi, lead)) / (hi - lo) * 100).toFixed(2) + '%'; };
      box.innerHTML = '<div class="panel lab-card">' + head +
        '<p class="lab-lead">' + story(seen) + '</p>' +
        (e.ep.confirmed ? '' : '<p class="lab-warn">Đáy này chưa xác nhận: VN-Index mới tăng ' + F.pct(e.ep.rise, 1) + ' từ đáy, chưa đủ ' + F.trim(st.rise, 1) + '%. Thứ tự còn có thể đổi.</p>') +
        (e.ep.confirmed && !e.full ? '<p class="lab-warn">Chưa đủ ' + P.after + ' phiên sau đáy, nhóm tạo đáy muộn còn có thể đổi.</p>' : '') +
        '<div class="btm-head"><p class="lab-legend"><span style="color:' + EARLY + '"><i class="dot"></i><em class="dim">Sớm hơn: ' + count(function (r) { return r.lead > P.same; }) + '</em></span><span style="color:' + SAME + '"><i class="dot"></i><em class="dim">Cùng lúc: ' + count(function (r) { return Math.abs(r.lead) <= P.same; }) + '</em></span><span style="color:' + LATE + '"><i class="dot"></i><em class="dim">Muộn hơn: ' + count(function (r) { return r.lead < -P.same; }) + '</em></span></p><button type="button" class="btn btn-sm" data-csv>Xuất CSV</button></div>' +
        '<div class="btm-rows"><div class="btm-row btm-cols"><span>#</span><span>Nhóm</span><span class="btm-axis"><i style="left:' + X(0) + '">Đáy VN-Index</i></span><span>So với VN-Index</span><span title="Tỷ lệ mã trong nhóm tạo đáy sớm hơn VN-Index quá ' + P.same + ' phiên">Mã đáy sớm</span><span title="Hiệu suất ' + st.N + ' phiên sau ngày VN-Index tạo đáy">' + T() + '</span></div>' +
        e.rows.map(function (r) {
          const tip = '<b>' + esc(r.name) + '</b><span><i>Ngày đáy</i>' + fd(dayAt(r.i)) + '</span><span><i>Giảm từ đỉnh</i>' + F.signed(r.fall, 0) + '</span>' + (r.already != null ? '<span><i>Đã hồi khi VN-Index chạm đáy</i>' + F.signed(r.already, 1) + '</span>' : '') +
            '<span><i>Số mã tính được</i>' + r.n + '</span>';
          return '<button type="button" class="btm-row' + (st.open === r.id ? ' active' : '') + '" data-g="' + esc(r.id) + '" aria-expanded="' + (st.open === r.id) + '"><span class="btm-n">' + r.rank + '</span><span class="btm-name">' + esc(r.name) + '</span>' +
            '<span class="btm-track" data-tip="' + esc(tip) + '"><u style="left:' + X(0) + '"></u><i class="' + (r.status === 'late' ? 'open' : '') + '" style="left:' + X(r.lead) + ';--c:' + colorOf(r) + '"></i></span>' +
            '<span class="btm-lead"><b>' + leadText(r) + '</b><small>' + fd(dayAt(r.i)) + '</small></span><span class="btm-ahead">' + F.pct(r.ahead, 0) + '<em> mã đáy sớm</em></span><span class="btm-gain ' + F.cls(gain[r.id]) + '">' + F.signed(gain[r.id], 0) + '</span></button>';
        }).join('') + '</div>' +
        '<p class="lab-note"><b>Mã đáy sớm</b>: phần trăm số mã trong nhóm tạo đáy trước VN-Index hơn ' + P.same + ' phiên. Các nhóm cùng ngày thì nhóm có tỷ lệ này cao hơn đứng trước. Bấm một nhóm để xem đường giá và từng mã.' +
          (e.none.length ? ' Không giảm theo: ' + e.none.map(function (r) { return esc(r.name); }).join(', ') + '.' : '') +
          (e.missing.length ? ' Chưa đủ mã để tính: ' + e.missing.map(function (id) { return esc(groups().filter(function (g) { return g.id === id; })[0].name); }).join(', ') + '.' : '') + '</p></div>';
      if (st.open) paintMore(e);
    }

    // Một đáy, xếp theo hiệu suất T+N.
    function perfOne(e) {
      const a = curAfter(), k = B.ranking(a, st.N);
      if (!k) {
        return '<p class="state-msg is-empty">' + (st.N > a.len ? 'Đáy này mới qua ' + a.len + ' phiên, chưa đủ ' + T() + '. Hãy chọn mốc ngắn hơn.' : 'Hồi đó mới có ' + a.rows.length + ' nhóm đủ mã để tính, chưa so được.') + '</p>';
      }
      const lo = Math.min(0, k.ref, k.rows[k.rows.length - 1].v), hi = Math.max(k.ref, k.rows[0].v, lo + 0.01), X = function (v) { return ((v - lo) / (hi - lo) * 100).toFixed(2); };
      const beat = k.rows.filter(function (r) { return r.ex > 0; }).length, last = k.rows.slice(-3).reverse(), say = function (l) { return l.map(function (r) { return '<b>' + esc(r.name) + '</b> (' + F.signed(r.v, 0) + ')'; }).join(', '); };
      return '<p class="lab-lead">' + st.N + ' phiên sau đáy (' + fd(dayAt(e.ep.low + st.N)) + '), VN-Index ' + (k.ref < 0 ? 'giảm ' : 'tăng ') + F.pct(Math.abs(k.ref), 0) + '. Tăng mạnh nhất là ' + say(k.rows.slice(0, 3)) + '. Yếu nhất là ' + say(last) + '.</p>' +
        (beat < k.rows.length / 4 ? '<p class="lab-note">Phần lớn nhóm kém VN-Index vì lần này chỉ số lên nhờ một số mã vốn hóa lớn, còn ở đây mọi mã trong nhóm được tính như nhau.</p>' : '') +
        (e.ep.confirmed ? '' : '<p class="lab-warn">Đáy này chưa xác nhận: VN-Index mới tăng ' + F.pct(e.ep.rise, 1) + ' từ đáy, chưa đủ ' + F.trim(st.rise, 1) + '%. Ngày đáy còn có thể đổi.</p>') +
        '<div class="btm-head"><p class="lab-legend"><span style="color:' + EARLY + '"><i class="area"></i><em class="dim">Hơn VN-Index: ' + beat + '</em></span><span style="color:' + LATE + '"><i class="area"></i><em class="dim">Kém VN-Index: ' + (k.rows.length - beat) + '</em></span></p><button type="button" class="btn btn-sm" data-csv>Xuất CSV</button></div>' +
        '<div class="btm-rows btm-perf"><div class="btm-row btm-cols"><span>#</span><span>Nhóm</span><span class="btm-axis"><i style="left:' + X(k.ref) + '%;transform:translateX(-' + X(k.ref) + '%)">VN-Index ' + F.signed(k.ref, 0) + '</i></span><span>So với VN-Index</span><span title="Tỷ lệ mã trong nhóm tăng hơn VN-Index">Mã hơn</span><span>' + T() + '</span></div>' +
        k.rows.map(function (r) {
          const x0 = Math.min(X(0), X(r.v)), w = Math.max(0.6, Math.abs(X(r.v) - X(0)));
          const tip = '<b>' + esc(r.name) + '</b>' + B.STEPS.map(function (n) { const z = a.rows.filter(function (y) { return y.id === r.id; })[0].path[n]; return '<span><i>T+' + n + '</i>' + (z == null ? 'chưa đủ' : F.signed(z, 0)) + '</span>'; }).join('') + '<span><i>Mã đứng giữa ở ' + T() + '</i>' + F.signed(r.mid, 0) + '</span><span><i>Số mã tính được</i>' + r.n + '</span>';
          return '<button type="button" class="btm-row' + (st.open === r.id ? ' active' : '') + '" data-g="' + esc(r.id) + '" aria-expanded="' + (st.open === r.id) + '"><span class="btm-n">' + r.rank + '</span><span class="btm-name">' + esc(r.name) + '</span>' +
            '<span class="btm-track btm-barrow" data-tip="' + esc(tip) + '"><i style="left:' + x0 + '%;width:' + w.toFixed(2) + '%;--c:' + (r.ex > 0 ? EARLY : LATE) + '"></i><u style="left:' + X(k.ref) + '%"></u></span>' +
            '<span class="btm-lead"><b>' + points(r.ex) + '</b></span><span class="btm-ahead">' + F.pct(r.beat, 0) + '<em> số mã hơn VN-Index</em></span><span class="btm-gain ' + F.cls(r.v) + '">' + F.signed(r.v, 0) + '</span></button>';
        }).join('') + '</div>' +
        '<p class="lab-note">Tính từ giá đóng cửa ngày VN-Index tạo đáy, chung cho mọi nhóm. Vạch đứt là VN-Index' + (est(e.ep.low) ? ' (ước tính)' : '') + '. <b>Mã hơn</b>: phần trăm số mã trong nhóm tăng hơn VN-Index; số này thấp mà nhóm vẫn đứng cao là nhờ vài mã tăng rất mạnh. ' +
          'Ngày đáy chỉ biết khi nhìn lại nên đây không phải mức lời mua được thật. Bấm một nhóm để xem đường giá và từng mã.</p>';
    }

    // Câu tóm tắt: nhóm nào trước, nhóm nào tiếp theo. Nhiều nhóm cùng ngày thì nêu nhóm có nhiều mã tạo đáy sớm nhất.
    function story(seen) {
      const days = [];
      seen.forEach(function (r) { const l = days[days.length - 1]; if (l && l[0].i === r.i) l.push(r); else days.push([r]); });
      const when = function (r) { return fd(dayAt(r.i)) + (r.lead ? ' (' + (r.lead > 0 ? 'sớm ' : 'muộn ') + Math.abs(r.lead) + ' phiên so với VN-Index)' : ' (cùng ngày VN-Index)'); };
      const say = function (l, verb) {
        if (l.length <= 3) return names(l) + ' ' + verb + ' ' + when(l[0]) + '.';
        return (l.length === seen.length ? 'Cả ' : '') + l.length + ' nhóm cùng ' + verb + ' ' + when(l[0]) + '; nhiều mã đi trước nhất là ' + l.slice(0, 3).map(function (r) { return '<b>' + esc(r.name) + '</b>' + (r.ahead == null ? '' : ' (' + F.pct(r.ahead, 0) + ' số mã)'); }).join(', ') + '.';
      };
      return say(days[0], days[0].length > 3 ? 'tạo đáy ngày' : 'tạo đáy đầu tiên, ngày') + (days[1] ? ' ' + say(days[1], days[1].length > 3 ? 'tạo đáy tiếp theo, ngày' : 'tiếp theo, ngày') : '') + (days[2] && days[2].length <= 3 ? ' ' + say(days[2], 'sau đó, ngày') : '');
    }

    // Chi tiết một nhóm: đường giá so với VN-Index, từng mã.
    function paintMore(e) {
      const g = groups().filter(function (x) { return x.id === st.open; })[0], a = curAfter(), r = e.rows.concat(e.none).filter(function (x) { return x.id === st.open; })[0], p = a.rows.filter(function (x) { return x.id === st.open; })[0];
      if (!g || !(r || p)) return;
      const low = e.ep.low, perf = st.view === 'perf', from = Math.max(0, Math.min(e.ep.peak, r ? r.i : low) - 10), z = Math.min(a.len, Math.max(120, st.N)), have = st.N <= a.len;
      // Trước đáy: chỉ số nhóm. Sau đáy: đúng danh mục chia đều đang dùng để xếp hạng.
      const line = function (px, path) { const out = []; for (let k = from; k <= low + z; k++) out.push([st.days[k], path && k > low ? 100 * (1 + path[k - low]) : px[k] / px[low] * 100]); return out; };
      const by = {}, list = g.syms.map(function (s) { const w = B.growth(s, low, a.len); return w ? { symbol: s.symbol, w: w } : null; }).filter(Boolean);
      B.symbolsAt(g.syms, e.ep, st.days.length).forEach(function (x) { by[x.symbol] = x; });
      const at = function (x, n) { return n <= a.len ? x.w[n] - 1 : null; };
      list.sort(function (x, y) { const i = by[x.symbol], j = by[y.symbol]; return perf && have ? at(y, st.N) - at(x, st.N) : (j ? j.lead : -999) - (i ? i.lead : -999); });
      const cols = [20, 60].filter(function (n) { return n !== st.N; }).concat(st.N).sort(function (x, y) { return x - y; });
      q('more').innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(g.name) + '</h2><span>' + (r ? 'đáy ' + fd(dayAt(r.i)) + ', giảm ' + F.pct(Math.abs(r.fall), 0) + ' từ đỉnh' : '') + '</span></div>' +
        '<p class="lab-legend"><span style="color:' + EARLY + '"><i></i><em class="dim">' + esc(g.name) + '</em></span><span style="color:var(--text-dim)"><i></i><em>VN-Index</em></span></p><div class="lab-chart" data-r="gchart"></div>' +
        '<p class="lab-note">Cả hai đường lấy ngày VN-Index tạo đáy làm mốc 100.</p>' +
        '<h3 class="lab-h3">' + (perf && have ? 'Mã nào tăng mạnh nhất sau ' + st.N + ' phiên' : 'Mã nào tạo đáy trước') + '</h3>' + (list.length ? '<div class="table-scroll lab-maxh"><table class="lab-table"><thead><tr><th>Mã</th>' + cols.map(function (n) { return '<th>T+' + n + '</th>'; }).join('') + '<th>Ngày đáy</th><th>So với VN-Index</th><th>Giảm từ đỉnh</th></tr></thead><tbody>' + list.map(function (x) {
          const d = by[x.symbol];
          return '<tr data-sym="' + x.symbol + '"><td><a href="dashboard.html?symbol=' + x.symbol + '">' + x.symbol + '</a></td>' + cols.map(function (n) { const v = at(x, n); return '<td class="' + F.cls(v) + '">' + (n === st.N ? '<b>' + F.signed(v, 0) + '</b>' : F.signed(v, 0)) + '</td>'; }).join('') +
            (d ? '<td>' + fd(dayAt(d.i)) + '</td><td>' + leadText(d) + '</td><td class="down">' + F.signed(d.fall, 0) + '</td>' : '<td>–</td><td>–</td><td>–</td>') + '</tr>';
        }).join('') + '</tbody></table></div>' : '<p class="state-msg is-empty">Không có mã nào đủ thanh khoản trong đợt này.</p>') + '</div>';
      C.lines(q('gchart'), { series: [{ name: 'VN-Index', color: 'var(--text-dim)', w: 1.6, pts: line(st.px) }, { name: g.name, color: EARLY, pts: line(g.px, p && p.path) }],
        vlines: [{ x: st.days[low], label: 'Đáy VN-Index' }].concat(have ? [{ x: st.days[low + st.N], label: T() }] : []), xTicks: C.dayTicks, tipX: fd, yFmt: function (v) { return F.num(v); }, tipFmt: function (v) { return F.num(v, 1); }, h: 240, label: g.name + ' và VN-Index quanh đáy' });
    }

    // Gộp nhiều đáy.
    function paintSum() {
      const box = q('sum');
      if (!st.all) { box.innerHTML = ''; return; }
      if (st.view === 'perf') { box.innerHTML = '<div class="panel lab-card">' + perfSum() + '</div>'; return; }
      const used = st.all.filter(function (e) { return e.ep.confirmed; }), s = B.summary(used), n = s.episodes.length;
      if (n < 2) { box.innerHTML = '<div class="panel lab-card"><h2>Gộp nhiều đáy</h2>' + bar() + '<p class="state-msg is-empty">Mới có ' + n + ' đáy đủ số liệu ngành. Hạ mức phần trăm để có thêm đáy mà so.</p></div>'; return; }
      const max = 60, star = s.rows.filter(function (r) { return r.lead1; });
      const agree = same(s.agree);
      box.innerHTML = '<div class="panel lab-card"><div class="lab-head"><h2>Gộp ' + n + ' đáy: nhóm nào hay đi trước</h2></div>' + bar() +
        '<p class="lab-lead">' + (star.length ? names(star) + ' hay nằm trong một phần ba nhóm tạo đáy sớm nhất.' : 'Chưa nhóm nào đi trước đều đặn đến mức khó là ngẫu nhiên.') +
          (s.agree == null ? '' : ' Thứ tự giữa các lần <b>' + agree + '</b> (' + F.dec(s.agree, 2) + '; 0 là ngẫu nhiên, 1 là y hệt).') + '</p>' +
        (n < 5 ? '<p class="lab-warn">Mới có ' + n + ' đáy, quá ít để kết luận nhóm nào hay đi trước.</p>' : '') +
        '<p class="lab-legend"><span style="color:' + EARLY + '"><i class="area" style="opacity:.6"></i><em class="dim">Sớm hơn VN-Index (số phiên)</em></span><span style="color:' + LATE + '"><i class="area" style="opacity:.6"></i><em class="dim">Muộn hơn</em></span></p>' +
        C.heat({ corner: 'Nhóm', max: max, pos: EARLY, neg: LATE,
          head: [{ label: 'Giữa', hl: true }, { label: 'Đi đầu', hl: true }].concat(s.episodes.map(function (e) { const d = fd(dayAt(e.ep.low)); return d.slice(3, 6) + d.slice(8); })),
          rows: s.rows.map(function (r) {
            return { label: r.name + (r.lead1 ? ' ★' : ''), cells: [
              { v: r.lead, text: sign(r.lead), cls: 'sum', tip: '<b>' + esc(r.name) + '</b><span><i>Trung vị</i>' + sign(r.lead) + ' phiên</span><span><i>Sớm / cùng lúc / muộn</i>' + r.early + ' / ' + r.same + ' / ' + r.late + '</span><span><i>Mã đáy sớm, trung bình</i>' + F.pct(r.ahead, 0) + '</span>' },
              { v: 0, text: r.first + '/' + r.n, tip: '<b>' + esc(r.name) + '</b><p>' + r.first + ' trong ' + r.n + ' lần nằm trong một phần ba nhóm sớm nhất. Nếu thứ tự là ngẫu nhiên, khả năng được bấy nhiêu lần trở lên là ' + F.pct(r.p, 0) + '.</p>' }
            ].concat(s.episodes.map(function (e, k) {
              const c = r.cells[k];
              if (!c) return { v: null, text: '·' };
              return { v: c.lead, text: c.status === 'late' ? '≤' + sign(c.lead) : sign(c.lead), attr: ' data-pick="' + dayAt(e.ep.low) + '" data-g="' + esc(r.id) + '"', cls: dayAt(e.ep.low) === st.sel ? 'live btm-cell' : 'btm-cell',
                tip: '<b>' + esc(r.name) + ', đáy ' + fd(dayAt(e.ep.low)) + '</b><span><i>Nhóm tạo đáy</i>' + (c.status === 'late' ? 'chưa thấy' : fd(dayAt(c.i))) + '</span><span><i>Thứ tự</i>' + c.rank + ' / ' + e.rows.length + '</span>' };
            })) };
          }) }) +
        '<p class="lab-note"><b>Giữa</b>: trung vị số phiên sớm (+) hay muộn (−) so với VN-Index. <b>Đi đầu</b>: số lần nằm trong một phần ba nhóm tạo đáy sớm nhất, trên số đáy tính được (cùng ngày thì tính theo tỷ lệ mã đáy sớm). ' +
          'Dấu ★ khi được ít nhất 5 đáy, quá nửa số lần đi đầu và khó là do may rủi (dưới 5%, đã tính việc so ' + s.rows.length + ' nhóm cùng lúc). Bấm một ô để xem đáy đó.</p></div>';
    }
    function same(v) { return v == null ? '' : v >= 0.5 ? 'khá giống nhau' : v >= 0.25 ? 'giống nhau một phần' : v >= 0.1 ? 'chỉ hơi giống nhau' : 'gần như không lặp lại'; }
    // Nhóm hay dẫn đầu nhất nhưng chưa đủ chắc: nêu số lần, nói rõ may rủi cũng ra được.
    function often(rows) {
      const k = Math.max.apply(null, rows.map(function (r) { return r.first; })), l = rows.filter(function (r) { return r.first === k; });
      return l.length > 3 ? 'Chưa nhóm nào dẫn đầu đều đặn.' : names(l) + ' vào nhóm dẫn đầu nhiều lần nhất (' + k + ' lần), nhưng so ' + rows.length + ' nhóm cùng lúc thì may rủi cũng dễ ra kết quả như vậy.';
    }
    const shortDay = function (i) { const d = fd(dayAt(i)); return d.slice(3, 6) + d.slice(8); };

    // Gộp nhiều đáy theo hiệu suất T+N. Chỉ tính đáy đã xác nhận và đã đủ N phiên.
    function perfSum() {
      const s = B.afterSummary(st.aft.filter(function (a) { return a.ep.confirmed; }), st.N), n = s.episodes.length;
      const skip = s.short.length ? ' Chưa đủ ' + st.N + ' phiên nên không tính: đáy ' + s.short.map(function (a) { return fd(dayAt(a.ep.low)); }).join(', ') + '.' : '';
      if (n < 2) return '<h2>Gộp nhiều đáy, ' + T() + '</h2>' + bar() + '<p class="state-msg is-empty">Mới có ' + n + ' đáy đủ số liệu ở mốc này.' + skip + ' Hạ mức phần trăm hoặc chọn mốc ngắn hơn.</p>';
      const star = s.rows.filter(function (r) { return r.lead1; }), max = Math.max(0.05, B.median(s.rows.map(function (r) { return Math.max.apply(null, Object.keys(r.cells).map(function (k) { return Math.abs(r.cells[k].ex); })); })));
      const top = s.rows.slice(0, 3), low = s.rows.slice(-3).reverse(), say = function (l) { return l.map(function (r) { return '<b>' + esc(r.name) + '</b> (' + points(r.ex) + ')'; }).join(', '); };
      return '<div class="lab-head"><h2>Gộp ' + n + ' đáy: nhóm nào hồi mạnh ở ' + T() + '</h2></div>' + bar() +
        '<p class="lab-lead">Thường mạnh nhất so với VN-Index là ' + say(top) + '. Thường yếu nhất là ' + say(low) + '.</p>' +
        '<p>' + (star.length ? names(star) + ' vào nhóm dẫn đầu đều đặn đến mức khó là ngẫu nhiên.' : often(s.rows)) + (s.agree == null ? '' : ' Thứ hạng giữa các đáy <b>' + same(s.agree) + '</b> (' + F.dec(s.agree, 2) + '; 0 là ngẫu nhiên, 1 là y hệt).') + '</p>' +
        (n < 5 ? '<p class="lab-warn">Mới có ' + n + ' đáy, quá ít để kết luận nhóm nào hay dẫn đầu.</p>' : '') +
        '<p class="lab-legend"><span style="color:' + EARLY + '"><i class="area" style="opacity:.6"></i><em class="dim">Hơn VN-Index</em></span><span style="color:' + LATE + '"><i class="area" style="opacity:.6"></i><em class="dim">Kém VN-Index</em></span><span><em class="dim">Số trong ô: hiệu suất ' + T() + '</em></span></p>' +
        C.heat({ corner: 'Nhóm', max: max, pos: EARLY, neg: LATE,
          head: [{ label: 'So VNI', hl: true }, { label: 'Dẫn đầu', hl: true }, { label: 'Hơn VNI', hl: true }].concat(s.episodes.map(function (e) { return shortDay(e.ep.low); })),
          rows: [{ label: 'VN-Index', cells: [{ v: 0, text: '' }, { v: 0, text: '' }, { v: 0, text: '' }].concat(s.episodes.map(function (e) { return { v: 0, text: F.signed(e.ref, 0) }; })) }].concat(s.rows.map(function (r) {
            return { label: r.name + (r.lead1 ? ' ★' : ''), cells: [
              { v: r.ex, text: F.signed(r.ex, 0), cls: 'sum', tip: '<b>' + esc(r.name) + '</b><span><i>Trung vị so với VN-Index</i>' + points(r.ex) + '</span><span><i>Hiệu suất trung vị</i>' + F.signed(r.v, 0) + '</span><span><i>Số đáy tính được</i>' + r.n + '</span>' },
              { v: 0, text: r.first + '/' + r.n, tip: '<b>' + esc(r.name) + '</b><p>' + r.first + ' trong ' + r.n + ' lần nằm trong một phần ba nhóm tăng mạnh nhất. Nếu thứ hạng là ngẫu nhiên, khả năng được bấy nhiêu lần trở lên là ' + F.pct(r.p, 0) + '.</p>' },
              { v: 0, text: r.beat + '/' + r.n, tip: '<b>' + esc(r.name) + '</b><p>Tăng hơn VN-Index ' + r.beat + ' trong ' + r.n + ' lần.</p>' }
            ].concat(s.episodes.map(function (e, k) {
              const c = r.cells[k];
              if (!c) return { v: null, text: '·' };
              return { v: c.ex, text: F.signed(c.v, 0), attr: ' data-pick="' + dayAt(e.ep.low) + '" data-g="' + esc(r.id) + '"', cls: dayAt(e.ep.low) === st.sel ? 'live btm-cell' : 'btm-cell',
                tip: '<b>' + esc(r.name) + ', đáy ' + fd(dayAt(e.ep.low)) + '</b><span><i>Hiệu suất ' + T() + '</i>' + F.signed(c.v, 0) + '</span><span><i>So với VN-Index</i>' + points(c.ex) + '</span><span><i>Thứ hạng</i>' + c.rank + ' / ' + e.rows.length + '</span><span><i>Mã hơn VN-Index</i>' + F.pct(c.beat, 0) + '</span>' };
            })) };
          })) }) +
        '<p class="lab-note"><b>So VNI</b>: trung vị phần hơn (kém) VN-Index, theo điểm %. <b>Dẫn đầu</b>: số lần nằm trong một phần ba nhóm tăng mạnh nhất. <b>Hơn VNI</b>: số lần tăng hơn VN-Index. Mẫu số là số đáy tính được.' + skip + ' ' +
          'Dấu ★ khi được ít nhất 5 đáy, quá nửa số lần dẫn đầu và khó là do may rủi (dưới 5%, đã tính việc so ' + s.rows.length + ' nhóm cùng lúc). Bấm một ô để xem đáy đó.</p>';
    }
    function sign(v) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ','); }

    function csv() {
      const e = current();
      if (!e) return;
      const c = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }, p = function (v) { return v == null ? '' : (v * 100).toFixed(1); };
      const a = curAfter(), k = B.ranking(a, st.N), perf = st.view === 'perf' && k, of = {}, head = B.STEPS.map(function (n) { return 'T+' + n + ' %'; });
      const at = function (path) { return B.STEPS.map(function (n) { return path && n <= a.len ? p(path[n]) : ''; }); };
      a.rows.forEach(function (r) { of[r.id] = r.path; });
      const rows = perf ? [['Thứ hạng ' + T(), 'Nhóm'].concat(head, ['Hơn VN-Index ở ' + T() + ' (điểm %)', 'Mã hơn VN-Index %', 'Số mã']), ['', 'VN-Index'].concat(at(a.ref), ['', '', ''])].concat(k.rows.map(function (r) { return [r.rank, r.name].concat(at(of[r.id]), [p(r.ex), p(r.beat), r.n]); }))
        : [['Thứ tự', 'Nhóm', 'Ngày đáy', 'Số phiên sớm hơn VN-Index', 'Mã đáy sớm %', 'Giảm từ đỉnh %'].concat(head, ['Số mã'])].concat(e.rows.map(function (r) { return [r.rank, r.name, r.status === 'late' ? 'chưa thấy đáy' : fd(dayAt(r.i)), r.lead, p(r.ahead), p(r.fall)].concat(at(of[r.id]), [r.n]); }));
      VST.lab.download((perf ? 'hieu-suat-sau-day-' : 'thu-tu-tao-day-') + fd(st.sel).replace(/\//g, '-') + '.csv', '\ufeff' + rows.map(function (r) { return r.map(c).join(','); }).join('\r\n'));
    }
    return {};
  }

  VST.labTools.push({ id: 'bottom', label: 'Đáy thị trường', markets: ['vn'], mount: mount });
})();
