// Phòng phân tích – công cụ Định giá: 6 cách định giá một cổ phiếu, khoảng giá trị so với giá hiện tại, DCF từng năm, giá đang đòi hỏi tăng trưởng
// bao nhiêu, lịch sử P/E. Phép tính ở js/calc.js (VST.calc). Cổ phiếu VN tự điền từ VST.ValuationHistorySource + VST.FundamentalSource;
// cổ phiếu Mỹ chỉ tự điền giá, các số còn lại nhập tay.
(function () {
  'use strict';
  const VST = window.VST;
  const K = VST.calc, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt;
  const COLOR = { dcf: 'var(--lab-c1)', pe: 'var(--lab-c2)', pb: 'var(--lab-c3)', graham: 'var(--lab-c4)', gg: 'var(--lab-c5)', ddm: 'var(--lab-c7)' };
  const FIELDS = [
    ['eps', 'EPS 12 tháng', 'đ'], ['bvps', 'Giá trị sổ sách/cp', 'đ'], ['dps', 'Cổ tức tiền mặt/cp', 'đ'], ['roe', 'ROE', '%'],
    ['g', 'Tăng trưởng mấy năm tới', '%'], ['gL', 'Tăng trưởng dài hạn', '%'], ['r', 'Lợi suất đòi hỏi', '%'], ['pe', 'P/E mục tiêu', 'x'],
    ['y', 'Lãi suất trái phiếu DN', '%'], ['mos', 'Biên an toàn', '%'],
  ];
  const TIP = {
    eps: 'Lợi nhuận sau thuế trên mỗi cổ phiếu của 4 quý gần nhất', bvps: 'Vốn chủ sở hữu chia cho số cổ phiếu', dps: 'Tổng cổ tức tiền mặt một năm trên mỗi cổ phiếu',
    roe: 'Lợi nhuận trên vốn chủ sở hữu, tự lấy trung vị 3 năm', g: 'Tăng trưởng EPS trung bình mỗi năm trong giai đoạn đầu', gL: 'Sau giai đoạn đầu, tăng trưởng giảm dần về mức này',
    r: 'Lợi suất tối thiểu mỗi năm bạn muốn có khi giữ cổ phiếu này', pe: 'Tự lấy trung vị P/E của chính mã trong 5 năm', y: 'Dùng cho công thức Graham có tăng trưởng', mos: 'Mua thấp hơn giá trị ước tính bao nhiêu để phòng khi tính sai',
  };
  const isPct = { roe: 1, g: 1, gL: 1, r: 1, y: 1, mos: 1 };
  const LIM = { eps: [-1e6, 1e7], bvps: [0, 1e7], dps: [0, 1e6], roe: [-50, 100], g: [-30, 60], gL: [0, 8], r: [4, 40], pe: [1, 100], y: [1, 30], mos: [0, 80] };

  function mount(pane, env) {
    const vn = env.mk === 'vn';
    const st = { sym: env.querySymbol() || env.store.get('value.sym', vn ? 'HPG' : 'AAPL'), n: String(env.store.get('value.n', 5)), use: env.store.get('value.use', ['dcf', 'pe', 'pb', 'graham', 'gg', 'ddm']), token: 0, auto: {}, edit: {}, set: {}, price: null };
    if (vn ? !VST.lab.isVn(st.sym) || VST.lab.INDEX_NAME[st.sym] : !((VST.assets.world(st.sym) || {}).kind === 'stock')) st.sym = vn ? 'HPG' : 'AAPL';
    const $m = function (v) { return v == null || !isFinite(v) ? '–' : vn ? F.num(Math.round(v / 10) * 10, 0) + ' đ' : F.trim(v, 2) + ' USD'; };
    const hist = VST.ValuationHistorySource && vn ? new VST.ValuationHistorySource() : null;
    const fund = VST.FundamentalSource && vn ? new VST.FundamentalSource() : null;

    // Mã rẻ hay đắt so với cả thị trường, kèm số đo trên giá thật (js/pe-rank.js, chỉ VN).
    function peNote() {
      const P = vn && VST.peRank, t = P ? P.text(st.sym) : ''; if (!t) return '';
      const a = P.FACT.all60, s = function (x) { return (x < 0 ? '−' : '+') + F.dec(Math.abs(x), 1) + '%'; };
      return '<p class="lab-note">So với thị trường: ' + esc(t) + ' Đo từ 2022, sau 60 phiên: một phần năm mã rẻ nhất ' + s(a.low[1]) + ' so với mức chung, một phần năm đắt nhất ' + s(a.high[1]) + '.</p>';
    }

    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Định giá cổ phiếu</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã cổ phiếu"><button class="btn btn-sm" type="submit">Xem</button></form>' +
      '<div class="lab-chips" data-r="quick">' + (vn ? ['HPG', 'FPT', 'VCB', 'MWG', 'VNM', 'GAS', 'SSI'] : ['AAPL', 'MSFT', 'KO', 'JPM', 'NVDA']).map(function (s) { return '<button type="button" class="lab-pill" data-s="' + s + '">' + s + '</button>'; }).join('') + '</div>' +
      '<div class="form-field"><span>Giai đoạn tăng trưởng đầu</span><div data-r="n"></div></div>' +
      '<div class="lab-fields">' + FIELDS.map(function (f) {
        return '<label class="form-field" title="' + esc(TIP[f[0]]) + '"><span>' + f[1] + ' (' + (f[2] === 'đ' && !vn ? 'USD' : f[2]) + ')</span><input class="input" data-n="' + f[0] + '"></label>';
      }).join('') + '</div><p class="form-hint" data-r="src"></p><button type="button" class="btn btn-sm" data-r="reset">Dùng lại số tự động</button>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Không cách nào cho ra "giá đúng". Hãy nhìn <b>khoảng</b> mà nhiều cách cùng chỉ tới.</li>' +
        '<li><b>Lợi suất đòi hỏi</b> và <b>tăng trưởng</b> ảnh hưởng mạnh nhất, đổi 1 điểm là giá trị đổi rất nhiều. Xem bảng độ nhạy.</li>' +
        '<li>Cổ phiếu chu kỳ (thép, dầu khí, chứng khoán): EPS đang ở đỉnh thì P/E trông rẻ giả, nên dùng EPS trung bình cả chu kỳ.</li>' +
        '<li>Ngân hàng: xem P/B theo ROE là chính.</li></ul></details></div>' +
      '<div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    q('quick').addEventListener('click', function (e) { const b = e.target.closest('[data-s]'); if (b) pick(b.dataset.s); });
    env.seg(q('n'), [{ id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }], st.n, function (v) { st.n = v; env.store.set('value.n', v); render(); });
    FIELDS.forEach(function (f) {
      const k = f[0], inp = pane.querySelector('[data-n="' + k + '"]');
      st.set[k] = VST.lab.bindNumber(inp, null, { min: LIM[k][0], max: LIM[k][1], d: isPct[k] ? 1 : vn && k !== 'pe' ? 0 : 2, empty: true }, function (v) {
        if (v == null) { delete st.edit[k]; st.set[k](show(k, st.auto[k])); } else st.edit[k] = isPct[k] ? v / 100 : v;
        saveEdit(); mark(); render();
      });
    });
    q('reset').addEventListener('click', function () { st.edit = {}; saveEdit(); fill(); render(); });
    out.addEventListener('click', function (e) {
      const m = e.target.closest('[data-use]');
      if (!m) return;
      const id = m.dataset.use;
      st.use = st.use.indexOf(id) >= 0 ? st.use.filter(function (x) { return x !== id; }) : st.use.concat(id);
      env.store.set('value.use', st.use);
      render();
    });
    pick(st.sym);

    function show(k, v) { return v == null || !isFinite(v) ? null : isPct[k] ? v * 100 : v; }
    function val(k) { return st.edit[k] != null ? st.edit[k] : st.auto[k]; }
    // Số nhập tay nhớ theo mã, tối đa 30 mã gần nhất.
    function saveEdit() {
      const all = env.store.get('value.edit', {});
      delete all[st.sym];
      if (Object.keys(st.edit).length) all[st.sym] = st.edit;
      const ks = Object.keys(all);
      ks.slice(0, Math.max(0, ks.length - 30)).forEach(function (k) { delete all[k]; });
      env.store.set('value.edit', all);
    }
    function mark() { FIELDS.forEach(function (f) { pane.querySelector('[data-n="' + f[0] + '"]').classList.toggle('lab-edited', st.edit[f[0]] != null); }); q('reset').hidden = !Object.keys(st.edit).length; }
    function fill() { FIELDS.forEach(function (f) { st.set[f[0]](show(f[0], val(f[0]))); }); mark(); }

    async function pick(sym) {
      const w = VST.assets && VST.assets.world(sym);
      if (VST.lab.INDEX_NAME[sym] || (w && w.type !== 'us') || (w && w.kind && w.kind !== 'stock')) { env.notice('Định giá chỉ áp dụng cho cổ phiếu, không dùng cho chỉ số, quỹ, vàng, tiền tệ hay coin.'); return; }
      env.notice('');
      const token = ++st.token;
      st.sym = sym; st.edit = Object.assign({}, env.store.get('value.edit', {})[sym]); st.auto = { gL: vn ? 0.04 : 0.03, r: vn ? 0.13 : 0.09, y: vn ? 0.08 : 0.05, mos: 0.25, g: vn ? 0.08 : 0.06 };
      st.price = null; st.pe = null; st.rows = null; st.srcText = '';
      env.store.set('value.sym', sym);
      q('quick').querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('active', b.dataset.s === sym); });
      fill();
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải số liệu ' + esc(env.nameOf(sym)) + '…</p></div>';
      env.status('Đang tải…', 'loading');
      const none = function () { return null; };
      let priceErr = null;
      const got = await Promise.all([env.data.load(sym, 6).catch(function (e) { priceErr = e; return null; }), hist ? hist.get(sym).catch(none) : null, fund ? fund.getRatios(sym).catch(none) : null, vn && VST.peRank ? Promise.race([VST.peRank.load(), new Promise(function (ok) { setTimeout(ok, 3000); })]) : null]);
      if (token !== st.token) return;
      const bars = got[0], h = got[1], rt = got[2], scale = vn ? 1000 : 1;
      if (bars && bars.length) st.price = bars[bars.length - 1].close * scale;
      st.bars = bars;
      const a = st.auto;
      const fh = h && h.quarterly ? K.fromHistory(h.quarterly) : null;
      if (fh) {
        st.rows = h.quarterly;
        a.eps = fh.eps; a.bvps = fh.bvps; a.roe = fh.roe; a.g = fh.g; st.fh = fh;
        st.srcText = 'Số liệu đến ' + fh.period + '.';
        st.pe = bars ? K.peSeries(bars.filter(function (b) { return b.time > Date.now() / 1000 - 5 * 365.25 * 86400; }), h.quarterly, scale, 45) : null;
      } else if (fund && st.price) {
        const v = await fund.getValuation(sym).catch(none);
        if (token !== st.token) return;
        if (v) { a.eps = v.eps || (v.pe > 0 ? st.price / v.pe : null); a.bvps = v.bvps || (v.pb > 0 ? st.price / v.pb : null); st.srcText = 'EPS, giá trị sổ sách suy từ P/E, P/B ngày ' + (v.date || 'gần nhất') + '; chưa có lịch sử nên tăng trưởng là số mặc định.'; }
        st.fh = null;
      } else st.fh = null;
      if (!fh && h && h.daily) st.pe = K.peDaily(h.daily.pe, Date.now() / 1000 - 5 * 365.25 * 86400); // không có số theo quý: dùng P/E từng ngày
      if (rt) { if (a.roe == null && rt.roe > 0) a.roe = rt.roe; if (rt.dividendYield > 0 && st.price) a.dps = rt.dividendYield * st.price; }
      if (a.roe == null && a.eps > 0 && a.bvps > 0) a.roe = a.eps / a.bvps;
      if (a.roe > 0) a.g = Math.max(0, Math.min(a.g, a.roe * 0.9));
      a.pe = st.pe ? Math.min(30, st.pe.median) : a.eps > 0 && st.price ? Math.min(20, Math.max(6, st.price / a.eps)) : null;
      if (!vn) st.srcText = 'Cổ phiếu Mỹ: hãy nhập EPS, giá trị sổ sách và cổ tức từ báo cáo của công ty.';
      else if (!st.srcText) st.srcText = 'Không lấy được EPS, giá trị sổ sách của mã này. Bạn có thể nhập tay.';
      env.status(st.price ? 'Đã tải ' + env.nameOf(sym) : 'Thiếu giá', st.price ? 'ok' : 'error');
      if (priceErr) env.notice(env.errorText(priceErr));
      fill();
      render();
    }

    function params() {
      const p = { price: st.price, n: Number(st.n) };
      FIELDS.forEach(function (f) { p[f[0]] = val(f[0]); });
      if (st.pe) { p.peLo = st.pe.p25; p.peHi = st.pe.p75; }
      return p;
    }

    function render() {
      q('src').textContent = st.srcText || '';
      const p = params();
      const list = K.valueAll(p), b = K.blend(list, st.use, st.price, p.mos);
      if (!b && !list.some(function (m) { return m.value; })) {
        out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(env.nameOf(st.sym)) + '</h2></div><p class="state-msg is-empty">' + (p.eps != null && p.eps <= 0 ? 'Công ty đang lỗ (EPS âm) nên các cách theo lợi nhuận không dùng được. Hãy nhập EPS của một năm bình thường để ước tính.' : 'Cần ít nhất EPS hoặc giá trị sổ sách. Hãy nhập ở cột bên trái.') + '</p></div>';
        return;
      }
      const o = { eps: p.eps, g: p.g, gL: p.gL, r: p.r, roe: p.roe, n: p.n };
      const d = K.dcf(o), imp = st.price ? K.impliedGrowth(st.price, o) : null;
      const word = !b || b.upside == null ? '' : b.upside > p.mos ? 'rẻ, đã có biên an toàn' : b.upside > 0.05 ? 'hơi rẻ, chưa đủ biên an toàn' : b.upside > -0.1 ? 'quanh giá trị ước tính' : 'đắt hơn giá trị ước tính';
      out.innerHTML =
        '<div class="panel lab-card"><div class="lab-title"><h2>' + esc(env.nameOf(st.sym)) + '</h2><span>' + (b ? b.n + ' cách đang tính vào trung bình' : 'Chưa chọn cách nào') + '</span></div><div class="lab-kpis">' +
          '<div class="lab-kpi"><span>Giá gần nhất</span><b>' + $m(st.price) + '</b><small>' + (p.eps > 0 && st.price ? 'P/E ' + F.dec(st.price / p.eps, 1) : '') + (p.bvps > 0 && st.price ? ' · P/B ' + F.dec(st.price / p.bvps, 2) : '') + '</small></div>' +
          '<div class="lab-kpi"><span>Giá trị ước tính</span><b>' + $m(b && b.value) + '</b><small>' + (b ? 'từ ' + $m(b.lo) + ' đến ' + $m(b.hi) : '–') + '</small></div>' +
          '<div class="lab-kpi"><span>So với giá</span><b class="' + F.cls(b && b.upside) + '">' + F.signed(b && b.upside, 0) + '</b><small>' + word + '</small></div>' +
          '<div class="lab-kpi"><span>Giá mua an toàn</span><b>' + $m(b && b.buy) + '</b><small>thấp hơn ước tính ' + F.pct(p.mos, 0) + '</small></div></div>' +
          (b && b.spread > 0.8 ? '<p class="lab-note">Các cách cho kết quả lệch nhau nhiều, nên coi con số trung bình là rất thô và bỏ chọn cách không hợp với công ty này.</p>' : '') + '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Khoảng giá trị theo từng cách</h2></div>' + field(list, b) +
          '<p class="lab-note">Vạch trong thanh là kết quả với số đang nhập. Hai đầu thanh là khi tăng trưởng lệch 3 điểm và lợi suất đòi hỏi lệch 1 điểm (P/E: khoảng P/E thường gặp). Bấm tên cách để bỏ hoặc đưa vào trung bình.</p></div>' +
        '<div class="lab-grid2">' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Giá hiện tại đang đòi hỏi gì?</h2></div>' + implied(imp, p) + '</div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>P/E của chính mã trong 5 năm</h2></div>' + (st.pe ? '<p class="lab-lead">P/E hiện tại <b>' + F.dec(st.pe.last, 1) + '</b>, cao hơn ' + F.pct(st.pe.rank, 0) + ' số phiên. Mức giữa là ' + F.dec(st.pe.median, 1) + '.</p><div class="lab-chart" data-r="pe"></div>' : '<p class="state-msg is-empty">Chưa có lịch sử EPS theo quý của mã này.</p>') + peNote() + '</div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Độ nhạy của chiết khấu dòng tiền</h2></div>' + sens(o, p) + '</div>' +
          '<div class="panel lab-card"><div class="lab-head"><h2>Lợi nhuận mỗi cổ phiếu</h2></div>' + (st.rows ? '<div class="lab-chart" data-r="eps"></div>' + growthNote() : '<p class="state-msg is-empty">Chưa có lịch sử EPS theo quý của mã này.</p>') + '</div>' +
        '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Chiết khấu dòng tiền từng năm</h2></div>' + dcfTable(d) + '</div>';
      if (st.pe) C.lines(q('pe'), { bands: [{ color: 'var(--lab-c1)', op: 0.14, pts: [[st.pe.pts[0][0], st.pe.p25, st.pe.p75], [st.pe.pts[st.pe.pts.length - 1][0], st.pe.p25, st.pe.p75]] }],
        series: [{ name: 'P/E', color: 'var(--lab-c1)', pts: st.pe.pts }], hlines: [{ y: st.pe.median, label: 'mức giữa', color: 'var(--text-dim)' }], xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: function (v) { return F.trim(v, 1); }, tipFmt: function (v) { return F.dec(v, 1); }, h: 210, label: 'Lịch sử P/E' });
      if (st.rows) C.bars(q('eps'), { items: st.rows.slice(-32).map(function (x) { return { label: x.quarter === 4 || !x.quarter ? String(x.year) : '', v: x.eps, color: x.eps >= 0 ? 'var(--lab-c1)' : 'var(--down)', tip: '<b>4 quý đến quý ' + (x.quarter || 4) + '/' + x.year + '</b><span><i>EPS</i>' + $m(x.eps) + '</span>' + (x.bvps > 0 ? '<span><i>ROE</i>' + F.pct(x.eps / x.bvps, 1) + '</span>' : '') }; }),
        values: false, labelMin: 1, fmt: function (v) { return F.trim(v, 0); }, h: 210, label: 'EPS 4 quý gần nhất theo thời gian' });
    }

    function field(list, b) {
      const good = list.filter(function (m) { return m.value; });
      let max = Math.max.apply(null, good.map(function (m) { return Math.min(m.hi, m.value * 2.2); }).concat(st.price || 0)) * 1.08;
      const X = function (v) { return Math.max(0, Math.min(100, v / max * 100)); };
      const line = st.price ? '<i class="lab-ff-px" style="left:' + X(st.price).toFixed(1) + '%"></i>' : '';
      return '<div class="lab-ff">' + list.map(function (m) {
        const on = st.use.indexOf(m.id) >= 0 && m.value;
        const head = '<button type="button" class="lab-ff-l" data-use="' + m.id + '" aria-pressed="' + !!on + '" title="' + esc(m.desc) + '"' + (m.value ? '' : ' disabled') + '><i class="lab-tick"></i>' + esc(m.label) + '</button>';
        if (!m.value) return '<div class="lab-ff-row off">' + head + '<span class="lab-ff-why">' + esc(m.why) + '</span></div>';
        const cut = m.hi > max;
        return '<div class="lab-ff-row' + (on ? '' : ' off') + '">' + head + '<div class="lab-ff-t">' + line + '<span style="left:' + X(m.lo).toFixed(1) + '%;width:' + Math.max(0.8, X(m.hi) - X(m.lo)).toFixed(1) + '%;background:' + COLOR[m.id] + '" title="' + esc($m(m.lo) + ' – ' + $m(m.hi)) + '"' + (cut ? ' class="cut"' : '') + '></span><u style="left:' + X(m.value).toFixed(1) + '%"></u></div><b>' + $m(m.value) + '</b></div>';
      }).join('') + (b ? '<div class="lab-ff-row sum"><span class="lab-ff-l">Trung bình</span><div class="lab-ff-t">' + line + '<u class="big" style="left:' + X(b.value).toFixed(1) + '%"></u></div><b>' + $m(b.value) + '</b></div>' : '') +
        (st.price ? '<p class="lab-legend" style="margin-top:6px"><span><i class="lab-ff-key"></i>Giá gần nhất ' + $m(st.price) + '</span></p>' : '') + '</div>';
    }

    function implied(imp, p) {
      if (!(p.eps > 0) || !st.price) return '<p class="state-msg is-empty">Cần giá và EPS dương.</p>';
      if (!imp) return '<p class="lab-lead">ROE (' + F.pct(p.roe, 1) + ') không cao hơn lợi suất đòi hỏi (' + F.pct(p.r, 1) + '), nên công ty càng lớn cũng không làm cổ phiếu đáng giá hơn.</p><p class="lab-note">Với mức đòi hỏi này, giá trị chỉ khoảng EPS chia lợi suất: ' + $m(p.eps / p.r) + '.</p>';
      const past = st.fh && st.fh.gEps;
      const cmp = past ? 'EPS ' + past.y + ' năm qua ' + (past.g >= 0 ? 'tăng ' : 'giảm ') + F.pct(Math.abs(past.g), 1) + ' mỗi năm.' : '';
      if (imp.out === 'low') return '<p class="lab-lead">Giá thấp đến mức kể cả lợi nhuận <b>giảm 30% mỗi năm</b> trong ' + p.n + ' năm vẫn được tính vào giá.</p><p class="lab-note">' + cmp + ' Thường là thị trường nghi ngờ con số EPS hiện tại, hãy kiểm tra lãi bất thường.</p>';
      if (imp.out === 'high') return '<p class="lab-lead">Ngay cả khi lợi nhuận tăng <b>60% mỗi năm</b> trong ' + p.n + ' năm vẫn chưa đủ cho mức giá này.</p><p class="lab-note">' + cmp + '</p>';
      const diff = past ? imp.g - past.g : null;
      return '<p class="lab-big ' + (imp.g > 0.2 ? 'down' : '') + '">' + F.signed(imp.g, 1) + '<small>mỗi năm trong ' + p.n + ' năm</small></p><p class="lab-lead">Đó là tốc độ tăng lợi nhuận cần có để người mua giá này nhận được ' + F.pct(p.r, 0) + ' mỗi năm.</p>' +
        '<p class="lab-note">' + cmp + (diff == null ? '' : diff > 0.03 ? ' Thị trường đang kỳ vọng cao hơn quá khứ.' : diff < -0.03 ? ' Thị trường đang kỳ vọng thấp hơn quá khứ.' : ' Gần bằng quá khứ.') + '</p>';
    }

    function sens(o, p) {
      if (!K.dcf(o)) return '<p class="state-msg is-empty">Cần EPS dương và lợi suất đòi hỏi lớn hơn tăng trưởng dài hạn.</p>';
      const gs = [-0.06, -0.03, 0, 0.03, 0.06].map(function (x) { return o.g + x; }), rs = [-0.02, -0.01, 0, 0.01, 0.02].map(function (x) { return o.r + x; }).filter(function (r) { return r > o.gL + 0.01; });
      const m = K.sensitivity(o, gs, rs);
      return '<div class="lab-heat-wrap"><table class="lab-heat"><thead><tr><th>Tăng trưởng</th>' + rs.map(function (r) { return '<th' + (Math.abs(r - o.r) < 1e-9 ? ' class="hl"' : '') + '>' + F.pct(r, 1) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        m.map(function (row, i) { return '<tr><th' + (i === 2 ? ' class="hl"' : '') + '>' + F.signed(gs[i], 1) + '</th>' + row.map(function (v, j) { const up = st.price ? v / st.price - 1 : 0; return '<td style="' + C.cellStyle(up, 0.8) + '"' + (i === 2 && Math.abs(rs[j] - o.r) < 1e-9 ? ' class="sel"' : '') + ' title="' + F.signed(up, 0) + ' so với giá">' + (vn ? F.num(Math.round(v / 100) * 100, 0) : F.trim(v, 1)) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div><p class="lab-note">Hàng ngang là lợi suất đòi hỏi. Xanh là cao hơn giá gần nhất, đỏ là thấp hơn.</p>';
    }

    function growthNote() {
      const h = st.fh; if (!h) return '';
      return '<p class="lab-note">' + (h.gEps ? 'EPS ' + h.gEps.y + ' năm qua: <b>' + F.signed(h.gEps.g, 1) + '</b> mỗi năm. ' : 'EPS không so được với các năm trước (có năm lỗ). ') + (h.gBv ? 'Giá trị sổ sách: <b>' + F.signed(h.gBv.g, 1) + '</b> mỗi năm. ' : '') + 'Tăng trưởng tự điền lấy số thấp hơn trong hai số này, tối đa 20%.</p>';
    }

    function dcfTable(d) {
      if (!d) return '<p class="state-msg is-empty">Cần EPS dương, ROE dương và lợi suất đòi hỏi lớn hơn tăng trưởng dài hạn.</p>';
      return '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Năm</th><th>Tăng trưởng</th><th>EPS</th><th>Giữ lại để lớn thêm</th><th>Tiền cho cổ đông</th><th>Quy về hôm nay</th></tr></thead><tbody>' + d.rows.map(function (r) {
        return '<tr><td>' + r.year + '</td><td>' + F.signed(r.g, 1) + '</td><td>' + $m(r.eps) + '</td><td>' + F.pct(r.keep, 0) + '</td><td>' + $m(r.cf) + '</td><td>' + $m(r.pv) + '</td></tr>'; }).join('') +
        '<tr><td>Các năm sau đó</td><td></td><td></td><td></td><td>' + $m(d.tv) + '</td><td>' + $m(d.pvTv) + '</td></tr><tr class="hl"><td><b>Tổng</b></td><td></td><td></td><td></td><td></td><td><b>' + $m(d.value) + '</b></td></tr></tbody></table></div>' +
        '<p class="lab-note">' + F.pct(d.tvShare, 0) + ' giá trị nằm ở các năm xa, tức là phần khó đoán nhất. Muốn lớn nhanh thì công ty phải giữ lại nhiều lợi nhuận hơn (tăng trưởng chia ROE); về dài hạn coi như lợi thế mất dần, vốn mới chỉ sinh lời bằng lợi suất đòi hỏi.</p>';
    }
    return {};
  }

  VST.labTools.push({ id: 'value', label: 'Định giá', markets: ['vn', 'us'], mount: mount });
})();
