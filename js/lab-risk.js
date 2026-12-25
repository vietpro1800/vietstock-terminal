// Phòng phân tích – công cụ Vị thế & rủi ro: mua bao nhiêu theo số tiền chịu lỗ được, các mức cắt lỗ gợi ý, giả lập chuỗi lệnh + Kelly,
// giá vốn khi mua thêm, vay ký quỹ. Phép tính ở js/calc.js (VST.calc). Giá cổ phiếu VN hiển thị theo đồng.
(function () {
  'use strict';
  const VST = window.VST;
  const K = VST.calc, C = VST.labChart, esc = C.esc, F = VST.lab.fmt;
  const LIMIT = { hose: 0.07, hnx: 0.1, upcom: 0.15 };
  const FEE = { vn: 0.15, us: 0.05, fx: 0.01, cr: 0.1 };

  function mount(pane, env) {
    const mk = env.mk, vn = mk === 'vn', lever = mk === 'fx' || mk === 'cr';
    const $m = function (v) { return VST.lab.money(mk, v); };
    const G = function (k, d) { return env.store.get('risk.' + k, d); }, W = function (k, v) { env.store.set('risk.' + k, v); };
    const st = { sym: env.querySymbol() || G('sym', vn ? 'HPG' : env.defaultSymbol), cap: G('cap', vn ? 100e6 : 10000), risk: G('risk', 1), max: G('max', vn ? 25 : 100), fee: G('fee', FEE[mk]), lev: G('lev', 1), side: String(G('side', 1)),
      p: G('p', 45), b: G('b', 2), n: G('n', 100), aq: G('aq', null), ap: G('ap', null), bp: G('bp', null), bq: G('bq', null), loan: G('loan', 100), rate: G('rate', 13), call: G('call', 35), force: G('force', 30), days: G('days', 60),
      entry: null, stop: null, target: null, bars: null, mult: 1, token: 0, set: {} };

    const num = function (k, label) { return '<label class="form-field"><span>' + label + '</span><input class="input" data-n="' + k + '"></label>'; };
    pane.innerHTML = '<div class="panel lab-side fit-pane"><h2>Vào lệnh bao nhiêu?</h2>' +
      '<form class="lab-add"><input class="input" type="text" placeholder="Gõ mã hoặc tên…" autocomplete="off" aria-label="Mã"><button class="btn btn-sm" type="submit">Lấy giá</button></form>' +
      '<p class="form-hint" data-r="symline"></p>' +
      (vn ? '' : '<div class="form-field"><span>Chiều</span><div data-r="side"></div></div>') +
      '<div class="lab-fields">' + num('cap', 'Vốn (' + (vn ? 'đồng' : 'USD') + ')') + num('risk', 'Chịu lỗ mỗi lệnh (% vốn)') +
        num('entry', 'Giá vào' + (vn ? ' (đồng)' : '')) + num('stop', 'Giá cắt lỗ') + num('target', 'Giá chốt lời') + num('max', 'Tối đa mỗi mã (% vốn)') + num('fee', 'Phí mỗi chiều (%)') + (lever ? num('lev', 'Đòn bẩy (lần)') : '') + '</div>' +
      '<details class="lab-details"><summary>Cách đọc</summary><ul><li>Chọn trước <b>số tiền chấp nhận mất</b> nếu sai, rồi mới tính ra số lượng. Cắt lỗ càng xa thì mua càng ít.</li>' +
        '<li>Phần lớn người giao dịch lâu năm chỉ để mỗi lệnh mất 0,5 đến 2% vốn.</li><li><b>Lãi / lỗ</b> (R) là số tiền lãi khi đúng chia cho số tiền mất khi sai, đã trừ phí' + (vn ? ' và thuế bán 0,1%' : '') + '.</li>' +
        (vn ? '<li>Cổ phiếu Việt Nam mua xong phải 2 phiên sau mới bán được, nên cắt lỗ có thể không khớp đúng giá đã đặt.</li>' : '') + '</ul></details></div>' +
      '<div class="lab-main fit-pane"><div class="panel lab-card" data-r="pos"></div><div class="panel lab-card"><div class="lab-head"><h2>Các mức cắt lỗ thường dùng</h2></div><div data-r="stops"></div></div>' +
      '<div class="panel lab-card"><div class="lab-head"><h2>Nếu đánh nhiều lệnh như vậy</h2></div><div class="lab-form4">' + num('p', 'Tỷ lệ thắng (%)') + num('b', 'Lãi / lỗ mỗi lệnh (R)') + num('n', 'Số lệnh') + '<button type="button" class="btn btn-sm" data-r="useR">Lấy R của lệnh trên</button></div><div data-r="sim"></div></div>' +
      '<div class="lab-grid2"><div class="panel lab-card"><div class="lab-head"><h2>Mua thêm thì giá vốn bao nhiêu?</h2></div><div class="lab-fields">' + num('aq', 'Đang giữ (số lượng)') + num('ap', 'Giá vốn hiện tại') + num('bq', 'Mua thêm (số lượng)') + num('bp', 'Giá mua thêm') + '</div><div data-r="avg"></div></div>' +
      '<div class="panel lab-card"><div class="lab-head"><h2>' + (vn || mk === 'us' ? 'Vay ký quỹ' : 'Đòn bẩy và giá cháy tài khoản') + '</h2></div>' +
        (lever ? '' : '<div class="lab-fields">' + num('loan', 'Vay thêm (% vốn tự có)') + num('rate', 'Lãi vay (%/năm)') + num('call', 'Ngưỡng gọi bổ sung (%)') + num('force', 'Ngưỡng bán giải chấp (%)') + num('days', 'Giữ trong (ngày)') + '</div>') + '<div data-r="margin"></div></div></div></div>';
    const q = function (r) { return pane.querySelector('[data-r="' + r + '"]'); };
    env.symbolBox(pane.querySelector('form.lab-add'), pick);
    if (!vn) env.seg(q('side'), [{ id: '1', label: 'Mua' }, { id: '-1', label: 'Bán khống' }], st.side, function (v) { st.side = v; W('side', Number(v)); suggest(); });
    // Giá VN: gõ 25,4 hiểu là 25.400 đồng.
    const vnPrice = function (v) { return vn && v != null && v > 0 && v < 1000 ? Math.round(v * 1000) : v; };
    const PR = { entry: 1, stop: 1, target: 1, ap: 1, bp: 1 };
    [['cap', { min: vn ? 1e5 : 1, max: 1e13, d: 0 }], ['risk', { min: 0.05, max: 100 }], ['max', { min: 1, max: 100 }], ['fee', { min: 0, max: 5, d: 3 }], ['lev', { min: 1, max: 500, d: 0 }],
      ['entry', { min: 0, max: 1e9, d: vn ? 0 : 8, empty: true }], ['stop', { min: 0, max: 1e9, d: vn ? 0 : 8, empty: true }], ['target', { min: 0, max: 1e9, d: vn ? 0 : 8, empty: true }],
      ['p', { min: 1, max: 99, d: 1 }], ['b', { min: 0.1, max: 50 }], ['n', { min: 10, max: 500, d: 0 }], ['aq', { min: 0, max: 1e12, d: 6, empty: true }], ['ap', { min: 0, max: 1e9, d: vn ? 0 : 8, empty: true }], ['bq', { min: 0, max: 1e12, d: 6, empty: true }], ['bp', { min: 0, max: 1e9, d: vn ? 0 : 8, empty: true }],
      ['loan', { min: 0, max: 400 }], ['rate', { min: 0, max: 60 }], ['call', { min: 5, max: 90 }], ['force', { min: 5, max: 90 }], ['days', { min: 1, max: 3650, d: 0 }]].forEach(function (x) {
      const inp = pane.querySelector('[data-n="' + x[0] + '"]');
      if (!inp) return;
      const set = st.set[x[0]] = VST.lab.bindNumber(inp, st[x[0]], x[1], function (v) {
        if (PR[x[0]]) { const w = vnPrice(v); if (w !== v) { v = w; set(v); } }
        st[x[0]] = v;
        if (!{ entry: 1, stop: 1, target: 1 }[x[0]]) W(x[0], v);
        if (x[0] === 'entry') suggest(true); else render();
      });
    });
    q('stops').addEventListener('click', function (e) { const b = e.target.closest('[data-stop]'); if (!b) return; st.stop = Number(b.dataset.stop); st.set.stop(st.stop); fixTarget(); render(); });
    q('useR').addEventListener('click', function () { const p = calc(); if (p && p.r) { st.b = Math.round(p.r * 100) / 100; W('b', st.b); st.set.b(st.b); drawSim(); } });
    pick(st.sym);

    // Bước giá HOSE; ngoài VN giữ 5 chữ số có nghĩa.
    function round(v) {
      if (!(v > 0)) return v;
      if (vn) { const t = v < 10000 ? 10 : v < 50000 ? 50 : 100; return Math.round(v / t) * t; }
      return Number(v.toPrecision(v > 1000 ? 6 : 5));
    }
    const px = function (v) { return v == null || !isFinite(v) ? '–' : vn ? F.num(v, 0) : F.trim(v, v < 1 ? 6 : v < 100 ? 4 : 2); };

    async function pick(sym) {
      const token = ++st.token;
      if (vn && (VST.lab.INDEX_NAME[sym] || env.data.isWorld(sym))) { env.notice('Công cụ này tính cho cổ phiếu. Vàng, tiền tệ, coin có trang riêng ở thị trường tương ứng.'); if (!st.bars) sym = 'HPG'; else return; }
      env.notice(''); st.sym = sym; W('sym', sym);
      q('symline').textContent = 'Đang lấy giá ' + env.nameOf(sym) + '…';
      env.status('Đang tải…', 'loading');
      let bars = null, err = null;
      try { bars = await env.data.load(sym, 1); } catch (e) { err = e; }
      st.mult = 1; st.multNote = '';
      if (mk === 'fx') {
        const quote = sym.slice(3);
        if (/^USD/.test(sym) && bars && bars.length) st.mult = 1 / bars[bars.length - 1].close;
        else if (/^[A-Z]{6}$/.test(sym) && quote !== 'USD') {
          try {
            const inv = !!VST.assets.world('USD' + quote), b = await env.data.load(inv ? 'USD' + quote : quote + 'USD', 1), c = b[b.length - 1].close;
            st.mult = inv ? 1 / c : c;
          } catch (e) { st.multNote = 'Chưa quy đổi được ' + quote + ' sang USD nên số lượng chỉ là ước tính.'; }
        }
      }
      if (token !== st.token) return;
      const k = vn ? 1000 : 1;
      st.bars = bars && bars.length ? bars.map(function (b) { return { time: b.time, high: b.high * k, low: b.low * k, close: b.close * k }; }) : null;
      env.status(st.bars ? 'Đã tải ' + env.nameOf(sym) : 'Thiếu giá', st.bars ? 'ok' : 'error');
      if (err) env.notice(env.errorText(err) + ' Bạn vẫn có thể tự nhập giá.');
      const ex = vn && VST.universe && VST.universe.info[sym];
      st.limit = ex ? LIMIT[VST.exchanges && st.bars ? VST.exchanges.next(sym, ex.exchange, st.bars[st.bars.length - 1].time) : ex.exchange] || 0.07 : null; // biên độ các phiên tới
      if (st.bars) { st.entry = round(st.bars[st.bars.length - 1].close); st.set.entry(st.entry); }
      const a = K.atr(st.bars, 14);
      q('symline').innerHTML = '<b>' + esc(env.nameOf(sym)) + '</b> giá gần nhất ' + px(st.entry) + (a ? ', biên độ trung bình mỗi ngày ' + F.pct(a / st.entry, 1) : '') + '.';
      suggest();
    }

    // Mức cắt lỗ mặc định = 2 lần ATR, chốt lời = 2 lần khoảng cắt lỗ.
    function suggest(keep) {
      const s = Number(st.side);
      if (st.entry > 0 && !(keep && st.stop > 0 && (st.entry - st.stop) * s > 0)) {
        const a = K.atr(st.bars, 14);
        st.stop = round(st.entry - s * (a ? 2 * a : st.entry * 0.07));
        st.set.stop(st.stop);
        st.target = null;
      }
      fixTarget(); render();
    }
    function fixTarget() {
      const s = Number(st.side);
      if (st.entry > 0 && st.stop > 0 && !(st.target > 0 && (st.target - st.entry) * s > 0)) { st.target = round(st.entry + (st.entry - st.stop) * 2.2); st.set.target(st.target); }
    }
    function lot() { return vn ? 100 : mk === 'us' ? 1 : mk === 'fx' ? (/^[A-Z]{6}$/.test(st.sym) && st.sym !== 'XAUUSD' ? 1000 : 0.01) : st.entry > 100 ? 0.0001 : st.entry > 1 ? 0.01 : 1; }
    function calc(over) {
      return K.position(Object.assign({ capital: st.cap, risk: st.risk / 100, entry: st.entry, stop: st.stop, target: st.target, side: Number(st.side), feeBuy: st.fee / 100, feeSell: st.fee / 100, tax: vn ? 0.001 : 0, lot: lot(), maxWeight: st.max / 100, leverage: lever ? st.lev : 1, mult: st.mult }, over));
    }

    function render() { drawPos(); drawStops(); drawSim(); drawAvg(); drawMargin(); }

    function qtyText(n) {
      if (mk === 'fx' && /^[A-Z]{6}$/.test(st.sym)) return st.sym === 'XAUUSD' ? F.trim(n / 100, 2) + ' lô' : F.trim(n / 100000, 2) + ' lô';
      return F.trim(n, 4) + (vn || mk === 'us' ? ' cp' : '');
    }

    function drawPos() {
      const p = calc(), box = q('pos');
      if (!p) { box.innerHTML = '<p class="state-msg is-empty">Nhập giá vào và giá cắt lỗ để tính.</p>'; return; }
      if (p.error) { box.innerHTML = '<p class="state-msg is-error">' + esc(p.error) + '</p>'; return; }
      const zero = p.qty <= 0;
      const warn = [];
      if (zero) warn.push(['bad', 'Với mức chịu lỗ và giới hạn mỗi mã này, vốn chưa đủ cho ' + (vn ? 'một lô 100 cổ phiếu' : 'khối lượng nhỏ nhất') + '. Cần khoảng <b>' + $m(p.minCapital) + '</b>, hoặc nới giới hạn, hoặc cắt lỗ gần hơn.']);
      else if (p.limited === 'cash') warn.push(['', 'Số lượng đang bị chặn bởi giới hạn ' + F.trim(st.max, 1) + '% vốn mỗi mã, nên nếu sai chỉ mất ' + F.pct(p.lossPct, 2) + ' vốn.']);
      if (p.r != null && p.r < 1.5) warn.push(['bad', 'Lãi chỉ gấp ' + F.dec(p.r, 1) + ' lần lỗ: phải thắng hơn ' + F.pct(p.winNeed, 0) + ' số lệnh mới hòa.']);
      if (vn && !zero && st.limit) {
        const g = K.floorGap(st.entry, st.limit, 2, p.weight);
        warn.push([g.pct < p.stopPct - 0.02 ? 'bad' : '', 'Nếu 2 phiên đầu đều giảm sàn trước khi cổ phiếu về tài khoản: giá còn <b>' + px(round(g.price)) + '</b>, mất <b>' + F.pct(-g.capital, 1) + '</b> vốn thay vì ' + F.pct(p.lossPct, 1) + '.']);
      }
      if (vn && VST.edge && VST.edge.takeText && st.target > 0 && p.targetPct != null && p.targetPct < 0.2) warn.push(['', 'Giá chốt lời đang cách ' + F.signed(p.targetPct, 1) + '. Nếu mua theo điểm mua ở Quant: ' + esc(VST.edge.takeText.charAt(0).toLowerCase() + VST.edge.takeText.slice(1))]);
      if (vn && VST.edge && VST.edge.slotsText && !zero && p.weight > 0.25) warn.push(['bad', 'Lệnh này chiếm ' + F.pct(p.weight, 0) + ' vốn. ' + esc(VST.edge.slotsText)]);
      if (p.liq != null) { const near = Number(st.side) === 1 ? p.liq >= st.stop : p.liq <= st.stop; warn.push([near ? 'bad' : '', 'Giá cháy ước tính <b>' + px(p.liq) + '</b> (' + F.signed(p.liq / st.entry - 1, 1) + ')' + (near ? ', tới trước cả giá cắt lỗ. Hãy giảm đòn bẩy.' : ', xa hơn giá cắt lỗ.')]); }
      if (st.multNote) warn.push(['', esc(st.multNote)]);
      if (mk === 'cr' || mk === 'fx') warn.push(['', mk === 'cr' ? 'Chưa tính phí funding khi giữ hợp đồng qua nhiều ngày.' : 'Chưa tính phí qua đêm và chênh lệch giá mua bán của sàn.']);
      box.innerHTML = '<div class="lab-title"><h2>' + esc(env.nameOf(st.sym)) + '</h2><span>' + (Number(st.side) === 1 ? 'Mua' : 'Bán khống') + ' ở ' + px(st.entry) + '</span></div><div class="lab-kpis">' +
        '<div class="lab-kpi"><span>Khối lượng nên vào</span><b>' + qtyText(p.qty) + '</b><small>' + $m(p.value) + ', bằng ' + F.pct(p.weight, 0) + ' vốn</small></div>' +
        '<div class="lab-kpi"><span>Mất nếu cắt lỗ</span><b class="down">' + $m(p.loss) + '</b><small>' + F.pct(p.lossPct, 2) + ' vốn, giá đi ' + F.signed(p.stopPct, 1) + '</small></div>' +
        '<div class="lab-kpi"><span>Được nếu chốt lời</span><b class="up">' + $m(p.gain) + '</b><small>' + (p.targetPct != null ? 'giá đi ' + F.signed(p.targetPct, 1) : 'chưa có giá chốt') + '</small></div>' +
        '<div class="lab-kpi"><span>Lãi / lỗ</span><b>' + (p.r != null ? F.dec(p.r, 2) + ' R' : '–') + '</b><small>' + (p.winNeed != null ? 'cần thắng trên ' + F.pct(p.winNeed, 0) : '') + '</small></div></div>' + ladder(p) +
        warn.map(function (w) { return '<p class="lab-warn ' + w[0] + '">' + w[1] + '</p>'; }).join('');
    }

    function ladder(p) {
      const t = st.target > 0 && p.r != null ? st.target : st.entry + (st.entry - st.stop);
      const lo = Math.min(st.stop, t), hi = Math.max(st.stop, t), X = function (v) { return ((v - lo) / (hi - lo) * 100).toFixed(2) + '%'; };
      const up = Number(st.side) === 1;
      // Giá vào sát Cắt lỗ / Chốt lời (dưới 22% chiều dài thang) → nhãn Giá vào nâng lên một tầng để không đè nhãn kia (màn hẹp, CSS).
      const pos = function (v) { return (v - lo) / (hi - lo); };
      const near = Math.abs(pos(st.entry) - pos(st.stop)) < 0.22 || (st.target > 0 && p.r != null && Math.abs(pos(st.entry) - pos(t)) < 0.22);
      const seg = function (a, b, c) { const x = Math.min(a, b), y = Math.max(a, b); return '<div class="bar ' + c + (up ? '' : ' rev') + '" style="left:' + X(x) + ';width:' + ((y - x) / (hi - lo) * 100).toFixed(2) + '%"></div>'; };
      const mark = function (v, label, pos, edge) { return '<i class="' + pos + ' ' + (edge || '') + '" style="left:' + X(v) + '"><span>' + label + '<br><b>' + px(v) + '</b></span></i>'; };
      return '<div class="lab-ladder" role="img" aria-label="Cắt lỗ ' + px(st.stop) + ', vào ' + px(st.entry) + ', chốt lời ' + px(t) + '">' + seg(st.stop, st.entry, 'loss') + seg(st.entry, t, 'win') +
        mark(st.stop, 'Cắt lỗ', 'top', up ? 'first' : 'last') + mark(st.entry, 'Giá vào', 'top', near ? 'hi' : '') + mark(round(p.breakeven), 'Hòa vốn', 'bot') + (st.target > 0 && p.r != null ? mark(t, 'Chốt lời', 'top', up ? 'last' : 'first') : '') + '</div>';
    }

    function drawStops() {
      const box = q('stops'), l = st.bars && st.entry > 0 ? K.stopLevels(st.bars, st.entry, Number(st.side)) : [];
      if (!l.length) { box.innerHTML = '<p class="state-msg is-empty">Cần nến ngày của mã để gợi ý mức cắt lỗ.</p>'; return; }
      l.forEach(function (x) { x.price = round(x.price); });
      l.sort(function (a, b) { return Math.abs(a.price - st.entry) - Math.abs(b.price - st.entry); });
      box.innerHTML = '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Cách đặt</th><th>Giá cắt lỗ</th><th>Cách giá vào</th><th>Khối lượng</th><th>Số tiền</th><th></th></tr></thead><tbody>' + l.map(function (x) {
        const p = calc({ stop: x.price });
        return '<tr' + (x.price === st.stop ? ' class="hl"' : '') + '><td>' + esc(x.label) + '</td><td>' + px(x.price) + '</td><td>' + F.signed(x.price / st.entry - 1, 1) + '</td><td>' + (p && !p.error ? qtyText(p.qty) : '–') + '</td><td>' + (p && !p.error ? $m(p.value) : '–') + '</td><td><button type="button" class="btn btn-sm" data-stop="' + x.price + '">Dùng</button></td></tr>';
      }).join('') + '</tbody></table></div><p class="lab-note">Số tiền chịu lỗ như nhau ở mọi dòng: cắt lỗ xa hơn thì mua ít hơn. Cắt lỗ gần hơn một lần biên độ trung bình ngày rất dễ bị quét khi giá chỉ dao động bình thường.</p>';
    }

    function drawSim() {
      const p = st.p / 100, k = K.kelly(p, st.b), ex = K.expectancy(p, st.b), risk = st.risk / 100;
      const s = K.simulateTrades({ p: p, b: st.b, risk: risk, n: st.n, paths: 2000, ddLimit: 0.3 });
      const L = st.n, pts = function (x) { return s.q[x].map(function (v, i) { return [i, v - 1]; }); };
      const band = function (a, b, op) { return { color: 'var(--lab-c1)', op: op, pts: s.q[a].map(function (v, i) { return [i, v - 1, s.q[b][i] - 1]; }) }; };
      const streak = [5, 7, 10].map(function (x) { return x + ' lệnh: ' + F.pct(K.streakProb(p, x, L), 0); }).join(', ');
      const levels = [0.5, 1, 2, 3, 5, 10];
      q('sim').innerHTML = '<div class="lab-kpis" style="margin-top:var(--sp-3)"><div class="lab-kpi"><span>Lợi thế mỗi lệnh</span><b class="' + F.cls(ex) + '">' + (ex > 0 ? '+' : '') + F.dec(ex, 2) + ' R</b><small>' + (ex > 0 ? 'về lâu dài có lãi' : 'càng đánh càng mất') + '</small></div>' +
        '<div class="lab-kpi"><span>Kết quả giữa sau ' + L + ' lệnh</span><b class="' + F.cls(s.q[50][L] - 1) + '">' + F.signed(s.q[50][L] - 1, 0) + '</b><small>5% xấu nhất: ' + F.signed(s.q[5][L] - 1, 0) + '</small></div>' +
        '<div class="lab-kpi"><span>Sụt giảm thường gặp</span><b class="down">−' + F.pct(s.ddMed, 0) + '</b><small>cần lãi ' + F.pct(1 / (1 - s.ddMed) - 1, 0) + ' để về lại</small></div>' +
        '<div class="lab-kpi"><span>Kelly tối đa</span><b>' + (k > 0 ? F.pct(k, 1) : '0%') + '</b><small>' + (k > 0 ? 'nên dùng một phần tư: ' + F.pct(k / 4, 1) : 'không nên vào lệnh') + '</small></div></div>' +
        '<p class="lab-legend" style="margin-top:10px"><span style="color:var(--lab-c1)"><i></i><em class="dim">Kết quả giữa</em></span><span style="color:var(--lab-c1)"><i class="area"></i><em class="dim">50% và 90% trường hợp</em></span></p><div class="lab-chart" data-r="simc"></div>' +
        '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Chịu lỗ mỗi lệnh</th><th>Kết quả giữa</th><th>5% xấu nhất</th><th>Sụt giảm thường gặp</th><th>Khả năng mất trên 30% vốn</th></tr></thead><tbody>' + levels.map(function (x) {
          const y = K.simulateTrades({ p: p, b: st.b, risk: x / 100, n: L, paths: 1000, ddLimit: 0.3 });
          return '<tr' + (x === st.risk ? ' class="hl"' : '') + '><td>' + F.trim(x, 1) + '%</td><td class="' + F.cls(y.q[50][L] - 1) + '">' + F.signed(y.q[50][L] - 1, 0) + '</td><td class="' + F.cls(y.q[5][L] - 1) + '">' + F.signed(y.q[5][L] - 1, 0) + '</td><td>−' + F.pct(y.ddMed, 0) + '</td><td>' + F.pct(y.pDd, 0) + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="lab-note">Xác suất gặp ít nhất một chuỗi thua liên tiếp trong ' + L + ' lệnh: ' + streak + '. Giả lập coi các lệnh độc lập và tỷ lệ thắng không đổi, thực tế thị trường xấu thường thua dồn dập hơn.</p>';
      C.lines(q('simc'), { bands: [band(5, 95, 0.14), band(25, 75, 0.2)], series: [{ name: 'Kết quả giữa', color: 'var(--lab-c1)', w: 2.5, pts: pts(50) }], zero: true, yFmt: F.axis, tipFmt: function (v) { return F.signed(v, 0); }, xFmt: function (v) { return F.trim(v, 0); }, tipX: function (v) { return 'Sau ' + v + ' lệnh'; },
        tipMore: function (i) { return '<span><i>90% trường hợp</i>' + F.signed(s.q[5][i] - 1, 0) + ' … ' + F.signed(s.q[95][i] - 1, 0) + '</span>'; }, h: 230, label: 'Giả lập chuỗi lệnh' });
    }

    function drawAvg() {
      const box = q('avg');
      if (!(st.aq > 0) || !(st.ap > 0) || !(st.bp > 0)) { box.innerHTML = '<p class="lab-note">Nhập số lượng đang giữ, giá vốn và giá định mua thêm. Để trống ô "Mua thêm" thì trang chỉ ra cần mua bao nhiêu để kéo giá vốn xuống từng mức.</p>'; return; }
      let h = '';
      if (st.bq > 0) {
        const a = K.average(st.aq, st.ap, st.bq, st.bp);
        h = '<p class="lab-big" style="margin-top:12px">' + px(a.avg) + '<small>giá vốn mới, ' + F.signed(a.avg / st.ap - 1, 1) + '</small></p><p class="lab-lead">Bỏ thêm <b>' + $m(a.cost) + '</b>, tổng cộng giữ ' + F.trim(a.qty, 6) + '. Từ giá mua thêm phải tăng <b>' + F.signed(a.avg / st.bp - 1, 1) + '</b> mới hòa vốn (trước đó là ' + F.signed(st.ap / st.bp - 1, 1) + ').</p>';
      }
      const rows = [0.25, 0.5, 0.75].map(function (f) { const t = st.ap + (st.bp - st.ap) * f, n = K.needQty(st.aq, st.ap, st.bp, t); return n ? '<tr><td>' + px(vn ? Math.round(t) : t) + '</td><td>' + F.trim(vn ? Math.ceil(n / 100) * 100 : n, 6) + '</td><td>' + $m(n * st.bp) + '</td><td>' + F.dec(n / st.aq, 1) + ' lần</td></tr>' : ''; }).join('');
      box.innerHTML = h + '<div class="table-scroll" style="margin-top:10px"><table class="lab-table"><thead><tr><th>Muốn giá vốn về</th><th>Mua thêm</th><th>Tốn</th><th>So với đang giữ</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        (st.bp < st.ap ? '<p class="lab-warn">Mua thêm khi đang lỗ làm số tiền chịu rủi ro lớn lên. Chỉ nên làm nếu đã định trước, có điểm cắt lỗ cho cả vị thế.' + (vn && VST.edge && VST.edge.pyrText ? ' Với điểm mua ở Quant: ' + esc(VST.edge.pyrText.charAt(0).toLowerCase() + VST.edge.pyrText.slice(1)) : '') + '</p>' : '');
    }

    function drawMargin() {
      const box = q('margin');
      if (lever) {
        const s = Number(st.side);
        if (!(st.entry > 0)) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="table-scroll"><table class="lab-table"><thead><tr><th>Đòn bẩy</th><th>Giá cháy</th><th>Giá đi ngược</th><th>So với biên độ ngày</th></tr></thead><tbody>' + (mk === 'cr' ? [2, 3, 5, 10, 20, 50] : [10, 20, 50, 100, 200]).map(function (l) {
          const q2 = K.liquidation(st.entry, l, s, mk === 'cr' ? 0.005 : 0), a = K.atr(st.bars, 14);
          return '<tr' + (l === st.lev ? ' class="hl"' : '') + '><td>' + l + ' lần</td><td>' + px(q2) + '</td><td>' + F.signed(q2 / st.entry - 1, 1) + '</td><td>' + (a ? F.dec(Math.abs(q2 - st.entry) / a, 1) + ' ngày bình thường' : '–') + '</td></tr>'; }).join('') +
          '</tbody></table></div><p class="lab-note">Tính cho trường hợp chỉ đặt đúng số ký quỹ tối thiểu của vị thế' + (mk === 'cr' ? ', mức duy trì 0,5%' : '') + '. Sàn thật có thể đóng lệnh sớm hơn.</p>';
        return;
      }
      const m = K.margin(st.cap, st.cap * st.loan / 100, st.call / 100, st.force / 100, st.rate / 100, st.days);
      box.innerHTML = '<div class="lab-kpis" style="margin-top:12px;grid-template-columns:repeat(2,minmax(0,1fr))"><div class="lab-kpi"><span>Bị gọi bổ sung khi giảm</span><b class="down">' + F.signed(m.dropCall, 1) + '</b><small>tài sản ròng còn ' + F.trim(st.call, 1) + '%</small></div>' +
        '<div class="lab-kpi"><span>Bị bán giải chấp khi giảm</span><b class="down">' + F.signed(m.dropForce, 1) + '</b><small>lúc đó mất ' + F.pct(m.dropForce == null ? null : Math.min(1, -m.dropForce * m.lever), 0) + ' vốn tự có</small></div>' +
        '<div class="lab-kpi"><span>Tiền lãi vay</span><b>' + $m(m.interest) + '</b><small>sau ' + st.days + ' ngày</small></div><div class="lab-kpi"><span>Phải tăng để bù lãi vay</span><b>' + F.signed(m.hurdle, 1) + '</b><small>chưa kể phí mua bán</small></div></div>' +
        '<p class="lab-note">Tổng mua ' + $m(m.value) + ', đòn bẩy ' + F.dec(m.lever, 1) + ' lần: giá đi 10% thì vốn tự có đi ' + F.pct(0.1 * m.lever, 0) + '. Ngưỡng của mỗi công ty chứng khoán khác nhau, hãy sửa theo hợp đồng của bạn.</p>';
    }
    return {};
  }

  VST.labTools.push({ id: 'risk', label: 'Vị thế & rủi ro', mount: mount });
})();
