// Phòng phân tích – công cụ Phân bổ tài sản: chia tiền giữa cổ phiếu, vàng, coin, tiết kiệm theo tỷ lệ; cân bằng lại bao lâu một lần thì hơn;
// hôm nay cần mua bán gì để về đúng tỷ lệ. Phép tính ở js/alloc.js (VST.alloc), lưới giá dùng js/asset-race.js.
(function () {
  'use strict';
  const VST = window.VST;
  const A = VST.alloc, R = VST.assetRace, C = VST.labChart, S = VST.season, esc = C.esc, F = VST.lab.fmt, J = VST.lab.sjc;
  const MAX = 7, SAVE = 'save';
  const SPAN = [{ id: '3', label: '3 năm' }, { id: '5', label: '5 năm' }, { id: '10', label: '10 năm' }, { id: '0', label: 'Dài nhất' }];
  const PRE = {
    vn: [['Cổ phiếu và tiết kiệm', { VNINDEX: 60, save: 40 }], ['Thêm vàng', { VNINDEX: 50, XAUSJC: 20, save: 30 }], ['Bốn kênh', { VNINDEX: 40, SPX: 20, XAUSJC: 20, save: 20 }], ['Thêm chút Bitcoin', { VNINDEX: 50, XAUSJC: 20, BTCUSD: 5, save: 25 }], ['Chỉ cổ phiếu', { VNINDEX: 100 }]],
    us: [['60/40 kinh điển', { SPX: 60, TLTUS: 40 }], ['Thêm vàng', { SPX: 50, TLTUS: 30, XAUUSD: 20 }], ['Chỉ cổ phiếu', { SPX: 100 }]],
    cr: [['Bitcoin và tiền mặt', { BTCUSD: 50, save: 50 }], ['Ba coin lớn', { BTCUSD: 50, ETHUSD: 30, BNBUSDT: 20 }], ['Coin, vàng, tiền mặt', { BTCUSD: 25, XAUUSD: 35, save: 40 }]],
    fx: [['Vàng và tiền gửi', { XAUUSD: 40, save: 60 }], ['Vàng, dầu, tiền gửi', { XAUUSD: 40, USOIL: 10, save: 50 }]],
  };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn', unit = vn ? 'đồng' : 'USD';
    const G = function (k, d) { return env.store.get('alloc.' + k, d); }, W = function (k, v) { env.store.set('alloc.' + k, v); };
    const st = { w: G('w', null), span: String(G('span', '10')), rule: G('rule', 'year'), rate: G('rate', vn ? 5.5 : 4), fee: G('fee', 0.2), have: G('have', {}), add: G('add', 0), buyOnly: !!G('buyOnly', false), token: 0 };
    // Tỷ trọng và số tiền đang có đã lưu với vàng thế giới chuyển sang vàng SJC một lần (giữ nguyên thứ tự).
    if (J.first(env, 'alloc') && st.w && typeof st.w === 'object' && st.w[J.world] != null && st.w[J.id] == null) {
      const w0 = {}; Object.keys(st.w).forEach(function (k) { w0[k === J.world ? J.id : k] = st.w[k]; }); st.w = w0;
      if (st.have[J.world] != null) { st.have[J.id] = st.have[J.world]; delete st.have[J.world]; W('have', st.have); }
    }
    const good = function (s) { return s === SAVE || !!env.norm(s) || VST.lab.isVn(s); };
    if (!st.w || typeof st.w !== 'object' || !Object.keys(st.w).filter(good).length) st.w = Object.assign({}, PRE[mk][vn ? 1 : 0][1]);
    const name = function (s) { return s === SAVE ? 'Tiết kiệm' : J.name(env, s); }, ids = function () { return Object.keys(st.w).filter(good).slice(0, MAX); };
    const color = function (s) { return s === SAVE ? 'var(--text-dim)' : 'var(--lab-c' + (ids().filter(function (x) { return x !== SAVE; }).indexOf(s) + 1) + ')'; };
    const $m = function (v) { return VST.lab.money(mk, v); };
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Phân bổ tài sản</h2><p class="form-hint">Chia tiền theo tỷ lệ rồi định kỳ kéo về đúng tỷ lệ đó: bán bớt cái đã tăng nhiều, mua thêm cái đang rẻ đi.</p>' +
      '<div class="form-field"><span>Mẫu có sẵn</span><div class="lab-chips" data-r="pre">' + PRE[mk].map(function (p, i) { return '<button type="button" class="lab-pill" data-p="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '</div></div>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Thêm mã, vàng, coin…" autocomplete="off" aria-label="Thêm tài sản"><button class="btn btn-sm" type="submit">Thêm</button></form>' +
      '<div class="lab-allocs" data-r="items"></div><div class="lab-row"><button type="button" class="btn btn-sm" data-r="addsave">+ Tiết kiệm</button><span class="lab-note" style="margin:0" data-r="sum"></span></div>' +
      '<div class="form-field"><span>Kéo về tỷ lệ</span><div data-r="rule"></div></div><div class="form-field"><span>Thử trên</span><div data-r="span"></div></div>' +
      '<div class="lab-fields"><label class="form-field"><span>Lãi tiết kiệm (%/năm)</span><input class="input" data-n="rate"></label><label class="form-field"><span>Phí mỗi lần mua bán (%)</span><input class="input" data-n="fee"></label></div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Cân bằng lại không phải lúc nào cũng lãi hơn để yên. Lợi ích chính là giữ <b>mức rủi ro</b> đúng như lúc đầu mình chọn.</li>' + (vn ? '<li><b>Vàng SJC</b> là vàng miếng trong nước, tính bằng đồng: mỗi lần mua (kể cả lần đầu) trả theo giá tiệm <b>bán ra</b>, bán bớt và tính giá trị theo giá tiệm <b>mua vào</b>. Phần chênh lệch đó thay cho ô Phí. Giá niêm yết tại TP.HCM, có từ 1/1/2016.</li><li>Vàng thế giới' : '<li>Vàng') + ', dầu, coin, cổ phiếu Mỹ tính theo USD, chưa cộng phần USD tăng giá so với đồng.</li><li>Kết quả là quá khứ, chưa trừ thuế.</li></ul></details></div><div class="lab-main fit-pane" data-r="out"></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    const out = q('out');
    env.symbolBox(pane.querySelector('form.lab-add'), function (s) { if (st.w[s] != null) return; if (ids().length >= MAX) { env.notice('Tối đa ' + MAX + ' tài sản.'); return; } st.w[s] = 10; changed(true); });
    q('pre').addEventListener('click', function (e) { const b = e.target.closest('[data-p]'); if (b) { st.w = Object.assign({}, PRE[mk][b.dataset.p][1]); changed(true); } });
    q('addsave').addEventListener('click', function () { if (st.w[SAVE] == null) { st.w[SAVE] = 20; changed(true); } });
    q('items').addEventListener('click', function (e) { const b = e.target.closest('[data-x]'); if (b && ids().length > 1) { delete st.w[b.dataset.x]; changed(true); } });
    q('items').addEventListener('input', function (e) { const r = e.target.closest('input[type="range"]'); if (r) { st.w[r.dataset.w] = Number(r.value); r.parentNode.querySelector('b').textContent = r.value + '%'; sum(); } });
    q('items').addEventListener('change', function (e) { if (e.target.matches('input[type="range"]')) { W('w', st.w); draw(); } });
    env.seg(q('rule'), A.RULES.map(function (r) { return { id: r.id, label: r.id === 'none' ? 'Để yên' : r.id === 'band' ? 'Lệch 5 điểm' : r.label }; }), st.rule, function (v) { st.rule = v; W('rule', v); draw(); });
    env.seg(q('span'), SPAN, st.span, function (v) { st.span = v; W('span', v); draw(); });
    [['rate', 0, 30], ['fee', 0, 5]].forEach(function (k) { VST.lab.bindNumber(pane.querySelector('[data-n="' + k[0] + '"]'), st[k[0]], { min: k[1], max: k[2] }, function (v) { st[k[0]] = v; W(k[0], v); draw(); }); });
    changed(true);

    function sum() {
      const s = ids().reduce(function (a, x) { return a + (st.w[x] || 0); }, 0);
      q('sum').textContent = 'Tổng ' + F.trim(s, 0) + '%' + (Math.round(s) === 100 ? '' : ', tự quy về 100%');
    }
    function changed(load2) {
      W('w', st.w);
      q('items').innerHTML = ids().map(function (x) { return '<div class="lab-alloc"><span><i class="lab-dotc" style="display:inline-block;background:' + color(x) + '"></i>' + esc(name(x)) + '</span><input type="range" min="0" max="100" step="5" value="' + st.w[x] + '" data-w="' + esc(x) + '" aria-label="Tỷ trọng ' + esc(name(x)) + '"><b>' + st.w[x] + '%</b><button type="button" data-x="' + esc(x) + '" aria-label="Bỏ ' + esc(name(x)) + '">×</button></div>'; }).join('');
      sum();
      if (load2) load();
    }

    async function load() {
      const token = ++st.token, need = ids().filter(function (x) { return x !== SAVE; });
      st.src = null;
      out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-loading">Đang tải ' + need.length + ' tài sản…</p></div>';
      env.status('Đang tải…', 'loading');
      const got = await env.data.many(need, 0);
      if (token !== st.token) return;
      const bad = need.filter(function (s) { return !got[s].bars || got[s].bars.length < 200; });
      env.notice(bad.length ? 'Không đủ dữ liệu: ' + bad.map(name).join(', ') + '. Tạm bỏ khỏi phép tính.' : '');
      env.status(bad.length ? 'Thiếu ' + bad.length + ' tài sản' : 'Sẵn sàng', bad.length ? 'error' : 'ok');
      st.src = {}; need.forEach(function (s) { if (bad.indexOf(s) < 0) st.src[s] = got[s].bars; });
      draw();
    }

    function draw() {
      if (!st.src) return;
      const list = ids().filter(function (x) { return x === SAVE || st.src[x]; }), real = list.filter(function (x) { return x !== SAVE; });
      if (!list.length) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Chưa có tài sản nào đủ dữ liệu.</p></div>'; return; }
      const today = R.dayOf({ time: Date.now() / 1000 }), y = Number(st.span), first = real.map(function (s) { return R.dayOf(st.src[s][0]); });
      const from = Math.max.apply(null, first.concat(y ? Math.floor(today - y * 365.25) : 0, 11200)), to = real.length ? Math.max.apply(null, real.map(function (s) { return R.dayOf(st.src[s][st.src[s].length - 1]); })) : today;
      const days = []; for (let d = from; d < to; d += 7) days.push(d); days.push(to);
      if (days.length < 60) { out.innerHTML = '<div class="panel lab-card"><p class="state-msg is-empty">Các tài sản này chưa có đủ một năm dữ liệu chung.</p></div>'; return; }
      const ser = list.map(function (x) { return x === SAVE ? { id: x, p: days.map(function (d) { return Math.pow(1 + st.rate / 100, (d - from) / 365.25); }) } : { id: x, p: R.atGrid(st.src[x], days), ask: x === J.id ? R.atGrid(st.src[x], days, true) : null }; });
      const w = A.norm(list.map(function (x) { return st.w[x]; })), fee = st.fee / 100;
      const all = A.RULES.map(function (r) { const s = A.simulate(ser, w, { rule: r.id, fee: fee }); return Object.assign({ r: r, s: s }, A.stats(s.curve, days, 1)); });
      const me = all.filter(function (x) { return x.r.id === st.rule; })[0], keep = all[0];
      const one = ser.map(function (x) { const pay = x.ask ? x.ask[0] : x.p[0], c = x.p.map(function (v) { return v / pay; }); return Object.assign({ id: x.id, curve: c }, A.stats(c, days, 1)); });
      const gold = ser.filter(function (x) { return x.ask; })[0];
      const core = list.indexOf(real.slice().sort(function (a, b) { return w[list.indexOf(b)] - w[list.indexOf(a)]; })[0]), big = one[core];
      const late = y && first.some(function (f) { return f > today - y * 365.25 + 10; }) ? real.filter(function (s, i) { return first[i] >= from - 7; }) : [];
      const drift = keep.s.weights, dk = drift.map(function (x, i) { return { i: i, d: x - w[i] }; }).sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); })[0];
      const best = all.slice().sort(function (a, b) { return b.cagr - a.cagr; })[0], spread = best.cagr - Math.min.apply(null, all.map(function (x) { return x.cagr; }));
      out.innerHTML = '<div class="panel lab-card"><div class="lab-title"><h2>Danh mục này lãi ' + F.signed(me.cagr, 1) + ' mỗi năm</h2><span>từ ' + S.fmtDay(from) + ', ' + F.dec(me.years, 1) + ' năm</span></div>' +
          (big && list.length > 1 ? '<p class="lab-lead">' + 'So với bỏ hết vào ' + esc(name(big.id)) + ' (' + F.signed(big.cagr, 1) + ' mỗi năm), lần sụt sâu nhất ' + (me.dd > big.dd ? 'nhẹ đi từ ' + F.pct(-big.dd, 0) + ' còn <b>' + F.pct(-me.dd, 0) + '</b>' : 'là ' + F.pct(-me.dd, 0)) + '.</p>' : '') +
          '<div class="lab-kpis"><div class="lab-kpi"><span>100 ' + (vn ? 'triệu' : 'USD') + ' thành</span><b>' + F.trim(100 * (1 + me.total), 0) + ' ' + (vn ? 'triệu' : 'USD') + '</b><small>tổng ' + F.signed(me.total, 0) + '</small></div>' +
            '<div class="lab-kpi"><span>Sụt sâu nhất</span><b class="down">' + F.signed(me.dd, 0) + '</b><small>lâu nhất ' + F.dec(me.under / 365.25, 1) + ' năm mới về đỉnh</small></div>' +
            '<div class="lab-kpi"><span>Một năm tệ nhất</span><b class="' + F.cls(me.worst && me.worst.r) + '">' + F.signed(me.worst && me.worst.r, 0) + '</b><small>' + (me.worst ? 'tới ' + S.fmtDay(me.worst.d) : '') + '</small></div>' +
            '<div class="lab-kpi"><span>Biến động mỗi năm</span><b>' + F.pct(me.vol, 0) + '</b><small>' + (big ? esc(name(big.id)) + ': ' + F.pct(big.vol, 0) : '') + '</small></div></div>' +
          (late.length ? '<p class="lab-note">Ngày bắt đầu bị lùi vì ' + late.map(function (s) { return esc(name(s)); }).join(', ') + ' chưa có giá sớm hơn.</p>' : '') +
          (gold ? '<p class="lab-note">Vàng SJC: lần đầu mua ' + J.price(gold.ask[0]) + ' (giá tiệm bán ra ngày ' + S.fmtDay(from) + '), nay bán lại ' + J.price(gold.p[gold.p.length - 1]) + ' (giá tiệm mua vào ngày ' + S.fmtDay(J.last(st.src[J.id]).day) + '). Mỗi lần cân bằng, phần vàng mua thêm cũng chịu chênh lệch mua bán.' + J.stale(st.src[J.id]) + '</p>' : '') + '</div>' +
        '<div class="panel lab-card"><div class="lab-head"><h2>Đường giá trị</h2></div><p class="lab-legend"><span style="color:var(--text)"><i></i><em class="dim">Danh mục này</em></span><span style="color:var(--text)"><i class="dash"></i><em class="dim">Mua rồi để yên</em></span>' + (list.length > 1 ? one.map(function (x) { return '<span style="color:' + color(x.id) + '"><i style="opacity:.6"></i><em class="dim">' + esc(name(x.id)) + '</em></span>'; }).join('') : '') + '</p><div class="lab-chart" data-r="cur"></div></div>' +
        (list.length > 1 ? '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Bao lâu cân bằng một lần?</h2></div><div class="table-scroll"><table class="lab-table"><thead><tr><th>Cách làm</th><th>Lãi mỗi năm</th><th>Sụt sâu nhất</th><th>Biến động</th><th>Số lần</th></tr></thead><tbody>' + all.map(function (x) {
              return '<tr' + (x === me ? ' class="hl"' : '') + '><td>' + x.r.label + '</td><td class="' + F.cls(x.cagr) + '">' + F.signed(x.cagr, 1) + '</td><td>' + F.signed(x.dd, 0) + '</td><td>' + F.pct(x.vol, 0) + '</td><td>' + x.s.n + '</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">' + (spread < 0.01 ? 'Các cách chênh nhau rất ít: chọn cách ít phải làm nhất là hợp lý.' : 'Cách lãi nhất trong đoạn này là <b>' + best.r.label.toLowerCase() + '</b>, hơn cách thấp nhất ' + F.pct(spread, 1) + ' mỗi năm.') +
              (Math.abs(dk.d) > 0.03 ? ' Nếu để yên từ đầu thì ' + esc(name(list[dk.i])) + ' từ ' + F.pct(w[dk.i], 0) + ' nay đã thành <b>' + F.pct(drift[dk.i], 0) + '</b> danh mục.' : '') + '</p></div>' +
            '<div class="panel lab-card"><div class="lab-head"><h2>Nhiều hay ít ' + esc(big ? name(big.id) : '') + '?</h2></div><div class="lab-chart" data-r="sw"></div><p class="lab-note">Mỗi chấm là một tỷ lệ từ 0% tới 100% ' + esc(big ? name(big.id) : '') + ', phần còn lại chia như trên. Càng cao càng lãi, càng sang phải càng sụt sâu.</p></div></div>' : '') +
        '<div class="panel lab-card"><div class="lab-head"><h2>Hôm nay cần mua bán gì?</h2></div><p class="lab-note" style="margin-top:0">Điền số tiền đang có ở từng nơi (' + unit + '), chỉ lưu trên máy này.' + (gold ? ' Vàng SJC điền theo giá tiệm mua vào, nay ' + J.price(gold.p[gold.p.length - 1]) + '.' : '') + '</p><div class="lab-form4">' + list.map(function (x) { return '<label class="form-field"><span>' + esc(name(x)) + '</span><input class="input" data-h="' + esc(x) + '"></label>'; }).join('') + '<label class="form-field"><span>Tiền mới bỏ thêm</span><input class="input" data-h="+"></label></div>' +
          '<label class="lab-check"><input type="checkbox" data-r="buyonly"' + (st.buyOnly ? ' checked' : '') + '><span>Chỉ mua thêm bằng tiền mới, không bán</span></label><div data-r="orders"></div></div>';
      C.lines(q('cur'), { series: (list.length > 1 ? one.map(function (x) { return { name: name(x.id), color: color(x.id), w: 1.4, faded: true, pts: x.curve.map(function (v, i) { return [days[i], v * 100]; }) }; }) : []).concat([{ name: 'Để yên', color: 'var(--text)', dash: '5 4', w: 1.6, pts: keep.s.curve.map(function (v, i) { return [days[i], v * 100]; }) }, { name: 'Danh mục', color: 'var(--text)', w: 2.8, pts: me.s.curve.map(function (v, i) { return [days[i], v * 100]; }) }]),
        log: me.total > 3 || one.some(function (x) { return x.total > 6; }), xTicks: C.dayTicks, tipX: S.fmtDay, yFmt: function (v) { return F.trim(v, 0); }, tipFmt: function (v) { return F.trim(v, 0); }, h: 300, label: 'Giá trị danh mục, bắt đầu 100' });
      if (list.length > 1) {
        const sw = A.sweep(ser, w, core, days, { rule: st.rule === 'none' ? 'year' : st.rule, fee: fee });
        C.scatter(q('sw'), { lines: [{ color: 'var(--lab-c1)', pts: sw.map(function (x) { return [-x.dd, x.cagr]; }) }], points: sw.map(function (x, i) { return { x: -x.dd, y: x.cagr, color: 'var(--lab-c1)', label: i % 2 ? '' : F.pct(x.share, 0), tip: '<b>' + F.pct(x.share, 0) + ' ' + esc(name(big.id)) + '</b><span><i>Lãi mỗi năm</i>' + F.signed(x.cagr, 1) + '</span><span><i>Sụt sâu nhất</i>' + F.signed(x.dd, 0) + '</span><span><i>Biến động</i>' + F.pct(x.vol, 0) + '</span>' }; }).concat([{ x: -me.dd, y: me.cagr, color: 'var(--lab-c4)', star: true, tip: '<b>Danh mục đang chọn</b><span><i>Lãi mỗi năm</i>' + F.signed(me.cagr, 1) + '</span><span><i>Sụt sâu nhất</i>' + F.signed(me.dd, 0) + '</span>' }]), xFmt: function (v) { return F.pct(v, 0); }, yFmt: F.axis, xLabel: 'Sụt sâu nhất', yLabel: 'Lãi mỗi năm', h: 270, label: 'Lãi và rủi ro theo tỷ lệ' });
      }
      pane.querySelectorAll('[data-h]').forEach(function (el) {
        const k = el.dataset.h;
        VST.lab.bindNumber(el, k === '+' ? st.add || null : st.have[k] || null, { min: 0, max: 1e13, d: 0, empty: true }, function (v) { if (k === '+') { st.add = v || 0; W('add', st.add); } else { st.have[k] = v || 0; W('have', st.have); } orders(); });
      });
      q('buyonly').onchange = function () { st.buyOnly = this.checked; W('buyOnly', st.buyOnly); orders(); };
      const orders = function () {
        const o = A.orders(list.map(function (x) { return st.have[x] || 0; }), w, st.add, st.buyOnly);
        q('orders').innerHTML = !o ? '<p class="state-msg is-empty">Điền ít nhất một số tiền để tính.</p>' : '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Tài sản</th><th>Đang chiếm</th><th>Mục tiêu</th><th>Việc cần làm</th><th>Sau đó</th></tr></thead><tbody>' + o.rows.map(function (r, i) {
          const small = Math.abs(r.trade) < o.total * 0.005;
          return '<tr><td>' + esc(name(list[i])) + '</td><td>' + F.pct(r.now, 0) + '</td><td>' + F.pct(r.target, 0) + '</td><td>' + (small ? '<span class="dim">giữ nguyên</span>' : '<b class="' + (r.trade > 0 ? 'up' : 'down') + '">' + (list[i] === SAVE ? (r.trade > 0 ? 'Gửi thêm ' : 'Rút ') : r.trade > 0 ? 'Mua ' : 'Bán ') + $m(Math.abs(r.trade)) + '</b>') + '</td><td>' + F.pct(r.after, 0) + '</td></tr>'; }).join('') + '</tbody></table></div><p class="lab-note">Tổng ' + $m(o.total) + '.' + (o.drift != null && o.drift < 0.05 ? ' Đang lệch chưa tới 5 điểm %, chưa cần vội.' : '') + '</p>';
      };
      orders();
    }
    return {};
  }

  VST.labTools.push({ id: 'alloc', label: 'Phân bổ tài sản', mount: mount });
})();
