// Phòng phân tích – công cụ Tối ưu danh mục: đường biên hiệu quả Markowitz, 6 cách chia tỷ trọng, số cổ phiếu theo lô, kiểm chứng
// ngoài mẫu và giả lập Monte Carlo. Phép tính ở js/portfolio-opt.js (VST.folio), khớp phiên ở js/correl.js.
(function () {
  'use strict';
  const VST = window.VST;
  const P = VST.folio, R = VST.correl, S = VST.season, C = VST.labChart, esc = C.esc, F = VST.lab.fmt;
  const MAX = 15;
  const YEARS = [{ id: '1', label: '1 năm' }, { id: '2', label: '2 năm' }, { id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }];
  const MEANS = [{ id: 'shrink', label: 'Thận trọng', title: 'Kéo lợi suất từng mã về mức chung để bớt ảo do may rủi' },
    { id: 'hist', label: 'Như quá khứ', title: 'Lấy nguyên lợi suất trung bình trong khoảng đã chọn' }, { id: 'capm', label: 'Theo beta', title: 'Lãi suất an toàn + beta × phần bù rủi ro 7%' }];
  const MC = { sharpe: 'var(--lab-c2)', minvar: 'var(--lab-c3)', parity: 'var(--lab-c4)', hrp: 'var(--lab-c5)', maxdiv: 'var(--lab-c7)', equal: 'var(--text-dim)' };
  const PRESET = {
    vn: [['Đa ngành', ['VCB', 'FPT', 'HPG', 'MWG', 'GAS', 'VNM', 'SSI', 'GMD']], ['Ngân hàng', ['VCB', 'BID', 'CTG', 'TCB', 'MBB', 'ACB', 'VPB', 'STB']],
      ['Cổ phiếu + vàng + coin', ['VNINDEX', 'FPT', 'VCB', 'XAUUSD', 'BTCUSD']], ['Phòng thủ', ['VNM', 'REE', 'GAS', 'PNJ', 'SAB', 'DCM', 'BVH']]],
    fx: [['Vàng, dầu, tiền tệ', ['XAUUSD', 'USOIL', 'EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD']]],
    cr: [['Top 8', ['BTCUSD', 'ETHUSD', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'LINKUSDT', 'TRXUSDT']], ['Coin + vàng', ['BTCUSD', 'ETHUSD', 'XAUUSD']]],
    us: [['7 cổ phiếu lớn', ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA']], ['ETF nhiều loại tài sản', ['SPY', 'QQQ', 'GLD', 'TLTUS', 'EEM', 'XLE']]],
  };

  // Rổ mẫu kèm "★ Danh mục theo dõi" (cổ phiếu VN trong danh mục chung, tối đa MAX mã) khi có từ 2 mã.
  function presetsOf(mk) {
    const out = PRESET[mk].slice();
    if (mk !== 'vn' || !VST.watchStore) return out;
    const info = VST.universe && VST.universe.info;
    const mine = VST.watchStore.list().filter(function (x) { return info ? !!info[x] : /^[A-Z0-9]{3}$/.test(x); });
    if (mine.length >= 2) out.push(['★ Danh mục theo dõi', mine.slice(0, MAX)]);
    // Mã đang nắm theo Nhật ký lệnh (js/journal-holds.js), từ 2 mã.
    const m = VST.journalHolds && VST.journalHolds.get();
    const held = m ? Object.keys(m).filter(function (x) { return m[x].side > 0 && (info ? !!info[x] : /^[A-Z0-9]{3}$/.test(x)); }) : [];
    if (held.length >= 2) out.push(['● Mã đang nắm', held.slice(0, MAX)]);
    const bk = VST.pickLine ? VST.pickLine.basket(MAX) : []; if (bk.length) out.push(['Đang nắm + điểm mua', bk]); // danh sách Hôm nay gần nhất
    return out;
  }

  function mount(pane, env) {
    let presets = presetsOf(env.mk);
    const vn = env.mk === 'vn', $m = function (v) { return VST.lab.money(env.mk, v); };
    const G = function (k, d) { return env.store.get('folio.' + k, d); }, W = function (k, v) { env.store.set('folio.' + k, v); };
    const st = { items: G('items', null), years: String(G('years', '3')), mean: G('mean', 'shrink'), rf: G('rf', vn ? 5 : 4), hi: G('hi', 40), lo: G('lo', 0), cap: G('cap', vn ? 100e6 : 10000), pick: G('pick', 'parity'),
      mcY: G('mcY', 5), mcM: G('mcM', 0), mcT: G('mcT', null), cut: G('cut', 0), token: 0, res: null };
    if (!Array.isArray(st.items) || !(st.items = st.items.filter(function (x) { return !!env.norm(x) || VST.lab.isVn(x); })).length) st.items = PRESET[env.mk][0][1].slice();
    if (!P.METHODS.some(function (m) { return m.id === st.pick; })) st.pick = 'parity';

    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Tối ưu danh mục</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Thêm mã…" autocomplete="off" aria-label="Thêm mã"><button class="btn btn-sm" type="submit">Thêm</button></form>' +
      '<div class="lab-chips" data-r="items"></div>' +
      '<div class="form-field"><span>Rổ mẫu</span><div class="lab-chips" data-r="presets">' + presets.map(function (p, i) { return '<button type="button" class="lab-pill" data-p="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '</div></div>' +
      '<div class="form-field"><span>Dữ liệu quá khứ dùng để tính</span><div data-r="years"></div></div>' +
      '<div class="form-field"><span>Lợi suất kỳ vọng</span><div data-r="mean"></div></div>' +
      '<div class="form-row"><label class="form-field"><span>Tối đa mỗi mã (%)</span><input class="input" data-n="hi"></label><label class="form-field"><span>Tối thiểu mỗi mã (%)</span><input class="input" data-n="lo"></label></div>' +
      '<div class="form-row"><label class="form-field"><span>Lãi suất an toàn (%/năm)</span><input class="input" data-n="rf"></label><label class="form-field"><span>Vốn (' + (vn ? 'đồng' : 'USD') + ')</span><input class="input" data-n="cap"></label></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul>' +
        '<li><b>Đường biên hiệu quả</b>: với mỗi mức rủi ro, đây là cách chia cho lợi suất kỳ vọng cao nhất.</li>' +
        '<li><b>Sharpe</b>: phần lợi suất vượt lãi suất an toàn chia cho biến động. Trên 1 là tốt.</li>' +
        '<li>Danh mục "Sharpe cao nhất" thường đẹp trên quá khứ rồi kém đi sau đó, nên xem phần <b>Kiểm chứng</b>: ở đó mỗi quý chỉ được dùng số liệu trước ngày cơ cấu.</li>' +
        '<li>"Rủi ro cân bằng" và "Phân tầng" không cần đoán lợi suất nên thường bền hơn.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const n = function (r) { return pane.querySelector('[data-n="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) {
      if (st.items.indexOf(s) >= 0) return;
      if (st.items.length >= MAX) { env.notice('Tối đa ' + MAX + ' mã.'); return; }
      st.items.push(s); changed();
    });
    q('items').addEventListener('click', function (e) { const b = e.target.closest('[data-x]'); if (b) { st.items = st.items.filter(function (x) { return x !== b.dataset.x; }); changed(); } });
    // Nhật ký lệnh tải sau: thêm rổ "Mã đang nắm" khi tải xong hoặc khi sổ đổi.
    if (VST.journalHolds) VST.journalHolds.onChange(function () {
      presets = presetsOf(env.mk);
      q('presets').innerHTML = presets.map(function (p, i) { return '<button type="button" class="lab-pill" data-p="' + i + '">' + esc(p[0]) + '</button>'; }).join('');
    });
    q('presets').addEventListener('click', function (e) { const b = e.target.closest('[data-p]'); if (b) { st.items = presets[b.dataset.p][1].slice(); changed(); } });
    env.seg(q('years'), YEARS, st.years, function (v) { st.years = v; W('years', v); load(); });
    env.seg(q('mean'), MEANS.filter(function (m) { return m.id !== 'capm' || env.benchmark; }), st.mean, function (v) { st.mean = v; W('mean', v); compute(); });
    [['hi', { min: 5, max: 100 }], ['lo', { min: 0, max: 50 }], ['rf', { min: 0, max: 30 }], ['cap', { min: vn ? 1e6 : 10, max: 1e13, d: 0 }]].forEach(function (x) {
      VST.lab.bindNumber(n(x[0]), st[x[0]], x[1], function (v) { st[x[0]] = v; W(x[0], v); if (x[0] === 'cap') { drawWeights(); drawMc(); } else compute(); });
    });
    changed();

    function changed() {
      W('items', st.items);
      q('items').innerHTML = st.items.map(function (x) { return '<span class="lab-chip">' + esc(env.nameOf(x)) + '<button type="button" data-x="' + esc(x) + '" aria-label="Bỏ ' + esc(env.nameOf(x)) + '">×</button></span>'; }).join('');
      load();
    }

    async function load() {
      const token = ++st.token;
      st.res = null;
      if (st.items.length < 2) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Thêm ít nhất 2 mã để chia tỷ trọng.</p></div>'; return; }
      const need = st.items.slice();
      if (env.benchmark && need.indexOf(env.benchmark) < 0) need.push(env.benchmark);
      out.innerHTML = '<div class="panel lab-card"><div class="lab-load"><span>Đang tải giá ' + need.length + ' mã…</span><div class="lab-prog"><i></i></div></div></div>';
      env.status('Đang tải…', 'loading');
      const bar = out.querySelector('.lab-prog i');
      const got = await env.data.many(need, Number(st.years) + 0.02, function (d, t) { if (token === st.token) bar.style.width = Math.round(d / t * 100) + '%'; });
      if (token !== st.token) return;
      const bad = st.items.filter(function (s) { return !got[s].bars; });
      env.notice(bad.length ? 'Không tải được: ' + bad.map(env.nameOf).join(', ') + '. Đang tính với các mã còn lại.' : '');
      env.status(bad.length ? 'Thiếu ' + bad.length + ' mã' : 'Đã tải ' + need.length + ' mã', bad.length ? 'error' : 'ok');
      st.syms = st.items.filter(function (s) { return got[s].bars; });
      st.samples = {}; st.price = {};
      st.syms.forEach(function (s) { st.samples[s] = R.sample(got[s].bars, 'D'); st.price[s] = got[s].bars[got[s].bars.length - 1].close * (vn && !env.data.isWorld(s) ? 1000 : 1); });
      st.bench = env.benchmark && got[env.benchmark].bars ? R.sample(got[env.benchmark].bars, 'D') : null;
      compute();
    }

    function compute() {
      if (!st.samples) return;
      const syms = st.syms;
      const withB = st.bench && syms.indexOf(env.benchmark) < 0;
      const all = Object.assign({}, st.samples);
      if (withB) all.__b = st.bench;
      const a = syms.length >= 2 ? R.align(all, syms.concat(withB ? ['__b'] : [])) : { days: [] };
      if (a.days.length < 60) {
        const short = syms.slice().sort(function (x, y) { return st.samples[x].length - st.samples[y].length; })[0];
        out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Các mã này chỉ có ' + a.days.length + ' phiên chung, chưa đủ để tính.' + (short ? ' Mã có ít dữ liệu nhất là ' + esc(env.nameOf(short)) + ', hãy thử bỏ ra.' : '') + '</p></div>';
        return;
      }
      const bret = st.bench ? (withB ? a.ret.__b : a.ret[env.benchmark]) : null;
      const est = P.estimate(a.ret, syms, { ppy: env.ppy, rf: st.rf / 100, mean: st.mean, bench: bret });
      const B = P.bounds(syms.length, st.lo / 100, st.hi / 100);
      const front = P.frontier(est, B);
      const sets = P.METHODS.map(function (m) {
        const w = m.id === 'sharpe' ? P.maxSharpe(est, B, front) : m.fn(est, B);
        const r = P.series(a.ret, syms, w);
        return Object.assign({ id: m.id, label: m.label, desc: m.desc, w: w, r: r, hist: P.summary(r, env.ppy, st.rf / 100), risk: P.riskShare(est, w), div: P.diversification(est, w) }, P.perf(est, w));
      });
      st.res = { syms: syms, a: a, est: est, B: B, front: front, sets: sets, cloud: P.cloud(est, B, 2200), bret: bret };
      render();
    }

    function cur() { return st.res.sets.filter(function (x) { return x.id === st.pick; })[0]; }

    function render() {
      const r = st.res;
      const from = S.fmtDay(r.a.days[0]), to = S.fmtDay(r.a.days[r.a.days.length - 1]);
      const wantDays = Number(st.years) * env.ppy;
      const short = r.a.days.length < wantDays * 0.85 ? r.syms.slice().sort(function (x, y) { return st.samples[x].length - st.samples[y].length; })[0] : null;
      out.innerHTML =
        '<div class="panel lab-card"><div class="lab-title"><h2>Chọn cách chia</h2><span>' + from + ' – ' + to + ' · ' + r.a.days.length + ' phiên chung</span></div>' +
          '<div class="lab-cards" data-r="methods">' + r.sets.map(function (m) {
            return '<button type="button" class="lab-opt" data-m="' + m.id + '"><b><i style="background:' + MC[m.id] + '"></i>' + esc(m.label) + '</b><small>' + esc(m.desc) + '</small>' +
              '<span><em>Kỳ vọng</em>' + F.signed(m.ret, 1) + '/năm</span><span><em>Biến động</em>' + F.pct(m.vol, 1) + '</span><span><em>Sharpe</em>' + F.dec(m.sharpe, 2) + '</span><span><em>Sụt giảm sâu nhất</em>' + F.signed(m.hist.maxDD, 0) + '</span></button>';
          }).join('') + '</div>' +
          (short ? '<p class="lab-note">Chỉ dùng được ' + r.a.days.length + ' phiên vì <b>' + esc(env.nameOf(short)) + '</b> có ít lịch sử nhất.</p>' : '') + '</div>' +
        '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Đường biên hiệu quả</h2></div><p class="lab-legend"><span style="color:var(--lab-c1)"><i></i><em class="dim">Đường biên</em></span><span style="color:var(--lab-c1)"><i class="dot" style="opacity:.4"></i><em class="dim">2.200 danh mục ngẫu nhiên</em></span><span class="dim">★ danh mục đang chọn</span></p><div class="lab-chart" data-r="front"></div></div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Tỷ trọng và phần rủi ro</h2></div><div data-r="weights"></div></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Mua bao nhiêu với ' + esc($m(st.cap)) + '</h2></div><div data-r="lots"></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Kiểm chứng: nếu làm theo từ trước</h2></div><div data-r="wf"><p class="state-msg is-loading">Đang tính…</p></div></div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Giả lập tương lai (Monte Carlo)</h2></div><div data-r="mc"></div></div>';
      q('methods').addEventListener('click', function (e) { const b = e.target.closest('[data-m]'); if (b) { st.pick = b.dataset.m; W('pick', st.pick); paintPick(); } });
      mcForm();
      paintPick();
      const token = st.token, res = r;
      setTimeout(function () { if (st.token === token && st.res === res) drawWf(); }, 60);
    }

    function paintPick() {
      q('methods').querySelectorAll('[data-m]').forEach(function (b) { const on = b.dataset.m === st.pick; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
      drawFront(); drawWeights(); drawMc();
    }

    function drawFront() {
      const r = st.res, e = r.est;
      const wTip = function (w) { return w.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return o.x >= 0.005; }).sort(function (a, b) { return b.x - a.x; }).slice(0, 7).map(function (o) { return '<span><i>' + esc(env.nameOf(r.syms[o.i])) + '</i>' + F.pct(o.x, 0) + '</span>'; }).join(''); };
      const head = function (t, p) { return '<b>' + esc(t) + '</b><span><i>Kỳ vọng</i>' + F.signed(p.ret, 1) + '</span><span><i>Biến động</i>' + F.pct(p.vol, 1) + '</span>' + (p.sharpe != null ? '<span><i>Sharpe</i>' + F.dec(p.sharpe, 2) + '</span>' : ''); };
      const best = r.sets[0];
      const cml = [[0, e.rf], [best.vol * 1.6, e.rf + best.sharpe * best.vol * 1.6]];
      C.scatter(q('front'), {
        cloud: { pts: r.cloud.map(function (p) { return [p.vol, p.ret]; }), color: 'var(--lab-c1)', size: 3, op: 0.22 },
        lines: [{ pts: cml, color: 'var(--text-dim)', dash: '4 4', w: 1, noFit: true }, { pts: r.front.map(function (p) { return [p.vol, p.ret]; }), color: 'var(--lab-c1)', w: 2.5 }],
        points: r.syms.map(function (s, i) { return { x: e.vol[i], y: e.mu[i], r: 4, color: 'var(--text-dim)', label: env.nameOf(s), tip: head(env.nameOf(s), { ret: e.mu[i], vol: e.vol[i], sharpe: (e.mu[i] - e.rf) / e.vol[i] }) }; })
          .concat(r.sets.map(function (m) { return { x: m.vol, y: m.ret, r: 6, star: m.id === st.pick, color: MC[m.id], id: m.id, tip: head(m.label, m) + wTip(m.w) }; })),
        xFmt: function (v) { return F.pct(v, 0); }, yFmt: F.axis, xLabel: 'Biến động mỗi năm', yLabel: 'Lợi suất kỳ vọng mỗi năm', h: 360, label: 'Đường biên hiệu quả',
        onPick: function (p) { if (p.id) { st.pick = p.id; W('pick', p.id); paintPick(); } },
      });
    }

    function drawWeights() {
      if (!st.res) return;
      const r = st.res, m = cur();
      const idx = r.syms.map(function (s, i) { return i; }).sort(function (a, b) { return m.w[b] - m.w[a]; });
      const max = Math.max.apply(null, m.w.concat(m.risk));
      q('weights').innerHTML = '<p class="lab-legend"><span style="color:' + MC[m.id] + '"><i class="area" style="opacity:1"></i><em class="dim">Tỷ trọng vốn</em></span><span style="color:var(--lab-c8)"><i class="area" style="opacity:1"></i><em class="dim">Phần rủi ro gánh</em></span></p>' +
        '<div class="lab-dbars">' + idx.map(function (i) {
          const row = function (v, c) { return '<span class="lab-hb-t"><i style="width:' + Math.max(0, v / max * 100).toFixed(1) + '%;background:' + c + '"></i></span><b>' + F.pct(v, 1) + '</b>'; };
          return '<div class="lab-db"><span class="lab-hb-l">' + esc(env.nameOf(r.syms[i])) + '</span><div>' + row(m.w[i], MC[m.id]) + row(m.risk[i], 'var(--lab-c8)') + '</div></div>';
        }).join('') + '</div><p class="lab-note">Mã nào có phần rủi ro lớn hơn hẳn tỷ trọng vốn là mã đang quyết định dao động của cả danh mục.</p>';
      // Số lượng mua theo lô
      const lot = vn ? 100 : env.mk === 'us' ? 1 : 0.0001;
      const pr = r.syms.map(function (s) { return st.price[s]; });
      if (env.mk === 'fx' || r.syms.some(function (s) { return vn && (env.data.isWorld(s) || VST.lab.INDEX_NAME[s]); })) {
        q('lots').innerHTML = '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Mã</th><th>Tỷ trọng</th><th>Số tiền</th></tr></thead><tbody>' + idx.filter(function (i) { return m.w[i] > 0.0005; }).map(function (i) {
          return '<tr><td>' + esc(env.nameOf(r.syms[i])) + '</td><td>' + F.pct(m.w[i], 1) + '</td><td>' + $m(m.w[i] * st.cap) + '</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">Rổ có chỉ số, vàng, tiền tệ hoặc coin nên chỉ tính số tiền, không quy ra số lượng.</p>';
        return;
      }
      const l = P.lots(m.w, pr, st.cap, lot);
      const none = idx.filter(function (i) { return m.w[i] > 0.005 && !l.qty[i]; });
      q('lots').innerHTML = '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Mã</th><th>Tỷ trọng mong muốn</th><th>Giá gần nhất</th><th>Số lượng</th><th>Số tiền</th><th>Tỷ trọng thực</th></tr></thead><tbody>' +
        idx.filter(function (i) { return m.w[i] > 0.0005; }).map(function (i) {
          return '<tr><td>' + esc(env.nameOf(r.syms[i])) + '</td><td>' + F.pct(m.w[i], 1) + '</td><td>' + (vn ? F.num(pr[i], 0) : F.trim(pr[i], pr[i] < 1 ? 5 : 2)) + '</td><td><b>' + F.trim(l.qty[i], 4) + '</b></td><td>' + $m(l.value[i]) + '</td><td>' + F.pct(l.value[i] / st.cap, 1) + '</td></tr>';
        }).join('') + '</tbody></table></div><p class="lab-note">Còn dư <b>' + $m(l.cash) + '</b> do phải mua ' + (vn ? 'theo lô 100 cổ phiếu' : 'theo đơn vị nhỏ nhất') + '.' +
        (none.length ? ' Vốn chưa đủ mua một lô <b>' + none.map(function (i) { return esc(env.nameOf(r.syms[i])); }).join(', ') + '</b>.' : '') + '</p>';
    }

    function drawWf() {
      const r = st.res, box = q('wf');
      const T = r.a.days.length;
      const look = Math.min(250, Math.floor(T * 0.4)), step = Math.round(env.ppy / 4);
      const wf = T >= 200 ? P.walkForward(r.a.ret, r.syms, { look: look, step: step, ppy: env.ppy, lo: r.B.lo, hi: r.B.hi, rf: st.rf / 100, mean: st.mean, bench: r.bret, fee: vn ? 0.002 : 0.001 }) : null;
      if (!wf) { box.innerHTML = '<p class="state-msg is-empty">Cần ít nhất khoảng 200 phiên chung để kiểm chứng. Hãy chọn khoảng dữ liệu dài hơn.</p>'; return; }
      const days = r.a.days.slice(look);
      const rows = wf.slice();
      if (r.bret) rows.push({ id: 'bench', label: env.nameOf(env.benchmark), stats: P.summary(r.bret.slice(look), env.ppy, st.rf / 100), turnover: 0 });
      const col = function (id) { return id === 'bench' ? 'var(--text)' : MC[id]; };
      const byS = rows.slice().sort(function (a, b) { return b.stats.sharpe - a.stats.sharpe; });
      const win = byS[0], sh = rows.filter(function (x) { return x.id === 'sharpe'; })[0], eq = rows.filter(function (x) { return x.id === 'equal'; })[0];
      box.innerHTML = '<p class="lab-lead">Trong ' + days.length + ' phiên kiểm chứng, tỷ số lợi suất trên rủi ro tốt nhất là <b>' + esc(win.label) + '</b> (Sharpe ' + F.dec(win.stats.sharpe, 2) + ', lãi ' + F.signed(win.stats.cagr, 1) + '/năm). ' +
        '"Sharpe cao nhất" ' + (sh.stats.sharpe >= eq.stats.sharpe ? 'hơn' : 'kém') + ' chia đều (' + F.dec(sh.stats.sharpe, 2) + ' so với ' + F.dec(eq.stats.sharpe, 2) + ').</p>' +
        '<p class="lab-legend" style="margin-top:8px">' + rows.map(function (x) { return '<span style="color:' + col(x.id) + '"><i' + (x.id === 'bench' ? ' class="dash"' : '') + '></i><em class="dim">' + esc(x.label) + '</em></span>'; }).join('') + '</p><div class="lab-chart" data-r="wfc"></div>' +
        '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Cách chia</th><th>Lãi mỗi năm</th><th>Biến động</th><th>Sharpe</th><th>Sụt giảm sâu nhất</th><th>Thay danh mục mỗi năm</th></tr></thead><tbody>' + byS.map(function (x) {
          return '<tr' + (x.id === st.pick ? ' class="hl"' : '') + '><td>' + esc(x.label) + '</td><td class="' + F.cls(x.stats.cagr) + '">' + F.signed(x.stats.cagr, 1) + '</td><td>' + F.pct(x.stats.vol, 1) + '</td><td>' + F.dec(x.stats.sharpe, 2) + '</td><td>' + F.signed(x.stats.maxDD, 1) + '</td><td>' + (x.id === 'bench' ? '–' : F.pct(x.turnover, 0)) + '</td></tr>';
        }).join('') + '</tbody></table></div><p class="lab-note">Cứ ' + step + ' phiên cơ cấu một lần, mỗi lần chỉ dùng ' + look + ' phiên trước đó, đã trừ phí ' + (vn ? '0,2%' : '0,1%') + ' giá trị mua bán. Danh sách mã là do bạn chọn ở hiện tại nên kết quả vẫn thiên về các mã đã sống tốt.</p>';
      C.lines(q('wfc'), { series: rows.map(function (x) { return { name: x.label, color: col(x.id), dash: x.id === 'bench' ? '5 4' : null, w: x.id === st.pick ? 3 : 1.8, pts: x.stats.curve.slice(1).map(function (v, i) { return [days[i], v - 1]; }) }; }),
        xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 1); }, zero: true, h: 280, label: 'Kiểm chứng các cách chia' });
    }

    function mcForm() {
      q('mc').innerHTML = '<div class="lab-form4"><label class="form-field"><span>Số năm</span><input class="input" data-n="mcY"></label><label class="form-field"><span>Nộp thêm mỗi tháng</span><input class="input" data-n="mcM"></label>' +
        '<label class="form-field"><span>Mục tiêu (để trống nếu không có)</span><input class="input" data-n="mcT"></label><label class="form-field"><span>Trừ bớt lợi suất cho thận trọng (%/năm)</span><input class="input" data-n="cut"></label></div><div data-r="mcout"></div>';
      [['mcY', { min: 1, max: 30, d: 0 }], ['mcM', { min: 0, max: 1e12, d: 0 }], ['mcT', { min: 0, max: 1e14, d: 0, empty: true }], ['cut', { min: 0, max: 50 }]].forEach(function (x) {
        VST.lab.bindNumber(n(x[0]), st[x[0]], x[1], function (v) { st[x[0]] = v; W(x[0], v); drawMc(); });
      });
    }
    function drawMc() {
      if (!st.res || !q('mcout')) return;
      const m = cur();
      const s = P.simulate(m.r, { start: st.cap, monthly: st.mcM, years: st.mcY, ppy: env.ppy, paths: 2000, haircut: st.cut / 100, target: st.mcT || null });
      const L = s.t.length - 1, end = function (k) { return s.q[k][L]; };
      q('mcout').innerHTML = '<div class="lab-kpis" style="margin-top:var(--sp-3)"><div class="lab-kpi"><span>Kết quả giữa (50%)</span><b>' + $m(end(50)) + '</b><small>đã bỏ vào ' + $m(s.invested[L]) + '</small></div>' +
        '<div class="lab-kpi"><span>Xấu (5% tệ nhất)</span><b class="' + F.cls(end(5) - s.invested[L]) + '">' + $m(end(5)) + '</b><small>tốt (5% cao nhất): ' + $m(end(95)) + '</small></div>' +
        '<div class="lab-kpi"><span>Khả năng lỗ vốn</span><b>' + F.pct(s.pLoss, 0) + '</b><small>sau ' + st.mcY + ' năm</small></div>' +
        (s.pTarget != null ? '<div class="lab-kpi"><span>Khả năng đạt ' + $m(st.mcT) + '</span><b>' + F.pct(s.pTarget, 0) + '</b><small>sau ' + st.mcY + ' năm</small></div>'
          : '<div class="lab-kpi"><span>Sụt giảm sâu nhất thường gặp</span><b class="down">' + F.signed(s.dd, 0) + '</b><small>5% xấu nhất: ' + F.signed(s.dd5, 0) + '</small></div>') + '</div>' +
        '<p class="lab-legend" style="margin-top:10px"><span style="color:var(--lab-c1)"><i></i><em class="dim">Kết quả giữa</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">50% và 90% trường hợp</em></span><span class="dim"><i class="dash"></i>Tiền đã bỏ vào</span></p><div class="lab-chart" data-r="mcc"></div>' +
        '<p class="lab-note">2.000 kịch bản ghép từ các đoạn 20 phiên liên tiếp trong quá khứ của danh mục <b>' + esc(m.label) + '</b> (lãi ' + F.signed(m.hist.cagr, 1) + '/năm trong giai đoạn đó). Nếu giai đoạn đã chọn tăng mạnh bất thường thì kết quả này lạc quan quá mức: hãy dùng ô "Trừ bớt lợi suất".</p>';
      const band = function (a, b, op) { return { color: 'var(--lab-c1)', op: op, pts: s.t.map(function (t, i) { return [t, s.q[a][i], s.q[b][i]]; }) }; };
      C.lines(q('mcc'), { bands: [band(5, 95, 0.14), band(25, 75, 0.2)],
        series: [{ name: 'Kết quả giữa', color: 'var(--lab-c1)', w: 2.5, pts: s.t.map(function (t, i) { return [t, s.q[50][i]]; }) }, { name: 'Tiền đã bỏ vào', color: 'var(--text-dim)', dash: '5 4', w: 1.5, pts: s.t.map(function (t, i) { return [t, s.invested[i]]; }) }],
        hlines: st.mcT ? [{ y: st.mcT, label: 'Mục tiêu', color: 'var(--ref)' }] : [], padL: 68, yFmt: function (v) { return vn ? (Math.abs(v) >= 1e9 ? F.trim(v / 1e9, 1) + ' tỷ' : F.trim(v / 1e6, 0) + ' tr') : F.trim(v, 0); }, tipFmt: $m,
        xTicks: function (a, b, k) { const y = Math.max(1, Math.ceil(st.mcY / k)), o = []; for (let i = 0; i <= st.mcY; i += y) o.push({ x: i * 12, label: i ? i + ' năm' : 'Nay' }); return o; },
        tipX: function (t) { return t === 0 ? 'Hôm nay' : 'Sau ' + (t >= 12 ? Math.floor(t / 12) + ' năm ' : '') + (t % 12 ? t % 12 + ' tháng' : ''); },
        tipMore: function (t) { const i = s.t.indexOf(t); return '<span><i>90% trường hợp</i>' + $m(s.q[5][i]) + ' – ' + $m(s.q[95][i]) + '</span>'; }, h: 280, label: 'Giả lập Monte Carlo' });
    }
    return {};
  }

  VST.labTools.push({ id: 'folio', label: 'Tối ưu danh mục', mount: mount });
})();
