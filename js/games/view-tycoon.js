// Vẽ bàn Cờ tỷ phú chứng khoán (trang Trò chơi): lưới 8×8, 28 ô quanh viền, giữa bàn là xúc xắc và nút đi. Không dùng ảnh.
window.VST = window.VST || {};
(function () {
  const TY = VST.tycoon, B = TY.BOARD;
  const esc = function (s) { return VST.escapeHtml(s); };
  const ICON = {
    open: '<path d="M4 20V6M4 6h11l-2 3.5 2 3.5H4"/>', news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7.5 9h6M7.5 12.5h6"/>',
    fee: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', agm: '<circle cx="12" cy="8" r="3"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/>',
    flow: '<path d="M4 8h13l-4-4M20 16H7l4 4"/>', halt: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 8.5v7M14.5 8.5v7"/>',
    etf: '<path d="M12 4v16M5 8h14M5 8l-2 6h5zM19 8l-3 6h5z"/>', gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-5 0-4-5-1-4 1 .4 1 4 1 4zM12 7c5 0 4-5 1-4-1 .4-1 4-1 4z"/>',
  };
  const SPECIAL = {
    open: 'Qua hoặc dừng ở đây nhận ' + TY.SALARY + ' điểm lương.', news: 'Rút một tin: chỉ số ngành đổi, được hoặc mất điểm.', agm: 'Nhận 40% cổ tức của mọi công ty mình đang giữ.',
    flow: 'Một ngành bất kỳ được mua ròng, chỉ số +15%.', halt: 'Bị nghỉ một lượt.', etf: 'Ngành cao nhất −15%, ngành thấp nhất +25%.', gift: 'Nhận 80 điểm thưởng.',
  };
  // Ô thứ i nằm ở cột, hàng nào (1–8), đi theo chiều kim đồng hồ từ góc trên trái.
  function cell(i) {
    if (i <= 7) return [i + 1, 1];
    if (i <= 14) return [8, i - 6];
    if (i <= 21) return [22 - i, 8];
    return [1, 29 - i];
  }
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const die = function (n) { let h = ''; for (let k = 1; k <= 9; k++) h += '<i' + (PIPS[n].indexOf(k) >= 0 ? ' class="on"' : '') + '></i>'; return '<span class="ty-die" aria-label="' + n + '">' + h + '</span>'; };

  function describe(e, name) {
    const n = e.s != null ? '<b>' + esc(name(e.s)) + '</b> ' : '', co = e.i != null ? B[e.i] : null;
    switch (e.t) {
      case 'dice': return n + 'đổ ' + e.d[0] + ' + ' + e.d[1];
      case 'cash': return n + (e.v >= 0 ? 'nhận ' : 'mất ') + Math.abs(e.v) + (e.why ? ' · ' + esc(e.why) : '');
      case 'buy': return n + 'mua ' + esc(co.name) + ' giá ' + e.v;
      case 'up': return n + 'nâng ' + esc(co.name) + ' lên ' + TY.LEVELS[e.l].toLowerCase() + ', tốn ' + e.v;
      case 'sell': return n + (e.f ? 'phải bán ' : 'bán ') + esc(co.name) + ' được ' + e.v;
      case 'pay': return n + 'trả ' + e.v + (e.o >= 0 ? ' cho <b>' + esc(name(e.o)) + '</b>' : '') + ' · ' + esc(e.why);
      case 'news': return 'Tin nóng: ' + esc(TY.NEWS[e.id].s).replace('{p}', '<b>' + esc(name(e.s)) + '</b>');
      case 'idx': return (e.why ? esc(e.why) + ': ' : '') + TY.SECTORS[e.x].name + ' ' + e.from + ' → <b class="' + (e.to >= e.from ? 'up' : 'down') + '">' + e.to + '</b>';
      case 'dead': return n + 'hết điểm, rời cuộc chơi';
      case 'halt': return n + 'bị hạn chế giao dịch, nghỉ một lượt';
      case 'miss': return n + 'nghỉ lượt này';
      case 'round': return 'Phiên ' + e.r;
      default: return '';
    }
  }

  function TycoonTable(root, ctx) {
    let g = null, busy = false, sending = false, acting = -1, note = '', info = -1, log = [];
    root.innerHTML = '<div class="ty-wrap"><div class="ty-board"><div class="ty-mid"><div class="ty-top"></div><div class="ty-note" role="status"></div><div class="ty-acts"></div></div></div></div>' +
      '<div class="ty-side"><div class="ty-players"></div><div class="ty-idx" aria-label="Chỉ số ngành"></div><div class="ty-mineco"></div><ol class="ty-log" aria-label="Diễn biến"></ol></div>';
    const q = function (s) { return root.querySelector(s); };
    const board = q('.ty-board');
    B.forEach(function (b, i) {
      const el = document.createElement('button'), p = cell(i);
      el.type = 'button'; el.className = 'ty-sq k-' + b.k; el.dataset.i = i;
      el.style.gridColumn = p[0]; el.style.gridRow = p[1];
      if (b.k === 'co') el.dataset.sec = TY.SECTORS[b.sec].id;
      board.appendChild(el);
    });
    const toks = [];

    function drawBoard() {
      B.forEach(function (b, i) {
        const el = board.querySelector('.ty-sq[data-i="' + i + '"]');
        if (b.k !== 'co') {
          if (!el.firstChild) { el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[b.k] + '</svg><span>' + b.name + '</span>'; el.title = b.name; }
          return;
        }
        const o = g.own[i], v = o ? TY.feeOf(g, i) : TY.priceOf(g, i);
        el.dataset.own = o ? o.p : '';
        el.classList.toggle('full', !!o && TY.fullSector(g, i));
        el.innerHTML = '<b>' + b.code + '</b><span>' + b.name.replace('Ngân hàng', 'NH') + '</span><em>' + v + '</em><u>' + (o ? '●'.repeat(o.l) : '') + '</u>';
        el.setAttribute('aria-label', b.name + (o ? ', của ' + ctx.name(o.p) + ', cổ tức ' + v : ', giá ' + v));
      });
      const at = {};
      g.pos.forEach(function (p, s) { if (!g.dead[s]) (at[p] = at[p] || []).push(s); });
      g.pos.forEach(function (p, s) {
        let t = toks[s];
        if (!t) { t = toks[s] = document.createElement('span'); t.className = 'ty-tok'; t.dataset.p = s; t.textContent = (ctx.name(s) || '?').replace(/^Máy /, '').charAt(0).toUpperCase(); board.appendChild(t); }
        t.hidden = !!g.dead[s];
        if (g.dead[s]) return;
        const c = cell(p), k = at[p].indexOf(s), many = at[p].length > 1;
        t.style.left = ((c[0] - 1) * 12.5 + 6.25 + (many ? (k % 2 ? 2.6 : -2.6) : 0)) + '%';
        t.style.top = ((c[1] - 1) * 12.5 + 6.6 + (many && at[p].length > 2 ? (k > 1 ? 1.6 : -3.6) : 0)) + '%';
        t.classList.toggle('on', (acting >= 0 ? acting : g.turn) === s);
      });
    }
    function infoHtml(i) {
      const b = B[i];
      if (b.k !== 'co') return '<div class="ty-info"><b>' + b.name + '</b><p>' + (b.k === 'fee' ? (i === 4 ? 'Nộp 60 điểm.' : 'Nộp 20 điểm và 15 điểm cho mỗi công ty đang giữ.') : SPECIAL[b.k]) + '</p></div>';
      const o = g.own[i], fee = function (l) { return TY.feeOf({ own: Object.assign({}, g.own, { [i]: { p: o ? o.p : -1, l: l } }), idx: g.idx }, i); };
      return '<div class="ty-info"><b>' + esc(b.name) + '</b><p>' + TY.SECTORS[b.sec].name + ' · ' + (o ? 'của ' + esc(ctx.name(o.p)) + ', ' + TY.LEVELS[o.l].toLowerCase() : 'giá mua ' + TY.priceOf(g, i)) + '</p>' +
        '<p>Cổ tức: ' + [1, 2, 3].map(function (l) { return '<span' + (o && o.l === l ? ' class="cur"' : '') + '>' + fee(l) + '</span>'; }).join(' → ') + (o && TY.fullSector(g, i) ? ' (đủ ngành)' : '') + '</p>' +
        '<p>Nâng hạng: ' + TY.upCost(g, i) + (o && o.p === ctx.me ? ' · Bán lại: ' + TY.sellPrice(g, i) : '') + '</p></div>';
    }
    function drawMid() {
      const d = g.dice, turn = acting >= 0 ? acting : g.turn;
      q('.ty-top').innerHTML = '<span class="ty-round">Phiên ' + g.round + '/' + g.rounds + '</span><span class="ty-dice">' + (d ? die(d[0]) + die(d[1]) : '') + '</span>';
      const my = !busy && !sending && !g.over && g.turn === ctx.me && ctx.me >= 0, f = g.offer;
      let h = '', t = note;
      if (info >= 0) { t = infoHtml(info); h = '<button type="button" class="btn btn-sm" data-k="close">Đóng</button>'; }
      if (my && g.phase === 'roll') { if (info < 0) t = note || 'Đến lượt bạn.'; h += '<button type="button" class="btn btn-primary ty-roll" data-k="roll">Đổ xúc xắc</button>'; }
      else if (my && f) {
        const b = B[f.i];
        if (info < 0) t = (f.k === 'buy' ? 'Mua ' : 'Nâng ') + '<b>' + esc(b.name) + '</b>' + (f.k === 'up' ? ' lên ' + TY.LEVELS[g.own[f.i].l + 1].toLowerCase() : '') + '?<br><small>' + TY.SECTORS[b.sec].name + ', cổ tức ' +
          TY.feeOf({ own: Object.assign({}, g.own, { [f.i]: { p: ctx.me, l: f.k === 'buy' ? 1 : g.own[f.i].l + 1 } }), idx: g.idx }, f.i) + ' điểm mỗi lượt khách ghé</small>';
        const can = g.cash[ctx.me] >= f.v;
        h += '<button type="button" class="btn btn-primary" data-k="buy"' + (can ? '' : ' disabled') + '>' + (f.k === 'buy' ? 'Mua ' : 'Nâng ') + f.v + '</button><button type="button" class="btn" data-k="skip">Bỏ qua</button>';
        if (!can && info < 0) t += '<br><small>Chưa đủ điểm: bán bớt công ty bên dưới hoặc bỏ qua.</small>';
      } else if (!g.over && turn >= 0 && !t) t = 'Đến lượt ' + esc(ctx.name(turn)) + '.';
      q('.ty-note').innerHTML = t;
      q('.ty-acts').innerHTML = h;
    }
    function drawSide() {
      const n = g.cash.length;
      let h = '';
      for (let s = 0; s < n; s++) {
        const c = TY.holdings(g, s).length;
        h += ctx.seatHtml(s, { on: (acting >= 0 ? acting : g.turn) === s, cls: g.dead[s] ? 'dead' : '', p: s,
          tags: '<span class="ty-cash">' + g.cash[s] + '</span><small>tổng ' + TY.assets(g, s) + ' · ' + c + ' công ty</small>' + (g.halt[s] ? '<span class="gm-tag bad">Nghỉ lượt</span>' : '') + (g.dead[s] ? '<span class="gm-tag bad">Hết điểm</span>' : '') });
      }
      q('.ty-players').innerHTML = h;
      q('.ty-idx').innerHTML = TY.SECTORS.map(function (x, i) { const v = g.idx[i]; return '<span data-sec="' + x.id + '"><small>' + x.name + '</small><b class="' + (v > 100 ? 'up' : v < 100 ? 'down' : '') + '">' + v + '</b></span>'; }).join('');
      const mine = ctx.me >= 0 ? TY.holdings(g, ctx.me) : [], my = !busy && !sending && !g.over && g.turn === ctx.me;
      q('.ty-mineco').innerHTML = mine.length ? '<h3>Công ty của bạn</h3><div>' + mine.map(function (i) {
        return '<span class="ty-co" data-sec="' + TY.SECTORS[B[i].sec].id + '"><b>' + esc(B[i].name) + '</b><small>' + TY.LEVELS[g.own[i].l] + ' · cổ tức ' + TY.feeOf(g, i) + '</small>' +
          '<button type="button" class="btn btn-sm" data-sell="' + i + '"' + (my ? '' : ' disabled') + '>Bán ' + TY.sellPrice(g, i) + '</button></span>';
      }).join('') + '</div>' : '';
      q('.ty-log').innerHTML = log.slice(-12).reverse().map(function (t) { return '<li>' + t + '</li>'; }).join('');
    }
    function draw() { drawBoard(); drawMid(); drawSide(); }

    async function send(mv) {
      if (busy || sending) return;
      sending = true; info = -1; drawMid();
      const r = await ctx.send(mv);
      if (r && r.gone) return; // đã rời bàn trong lúc chờ
      sending = false;
      if (!r || r.err || !busy) draw();
    }
    let sellAsk = -1;
    root.addEventListener('click', function (e) {
      const s = e.target.closest('[data-sell]'), k = e.target.closest('[data-k]'), sq = e.target.closest('.ty-sq');
      if (s) {
        const i = +s.dataset.sell;
        if (sellAsk !== i) { sellAsk = i; s.textContent = 'Bán thật?'; setTimeout(function () { if (sellAsk === i) { sellAsk = -1; if (g && !busy) drawSide(); } }, 2500); return; }
        sellAsk = -1; send({ k: 'sell', i: i }); return;
      }
      if (k) { if (k.dataset.k === 'close') { info = -1; drawMid(); } else send({ k: k.dataset.k }); return; }
      if (sq && g) { info = info === +sq.dataset.i ? -1 : +sq.dataset.i; drawMid(); }
    });

    return {
      sync: function (view) { g = JSON.parse(JSON.stringify(view)); busy = false; acting = -1; if (g.turn === ctx.me) note = ''; draw(); },
      event: function (e) {
        if (!g) return;
        busy = true;
        if (e.t === 'deal') { log = []; note = 'Ván ' + e.d; toks.forEach(function (t) { t.remove(); }); toks.length = 0; return; }
        if (e.s != null) acting = e.s;
        TY.apply(g, e);
        const t = describe(e, ctx.name);
        if (t) { note = t; if (e.t !== 'dice') log.push(t); }
        draw();
        if (e.t === 'dice') q('.ty-dice').classList.add('roll');
        if (e.t === 'move') { const sq = board.querySelector('.ty-sq[data-i="' + e.to + '"]'); if (sq) { sq.classList.remove('hit'); void sq.offsetWidth; sq.classList.add('hit'); } }
      },
      // Ván mới: vẽ bàn trống ngay (sự kiện 'deal' không mang trạng thái).
      reset: function (view) { g = JSON.parse(JSON.stringify(view)); g.own = {}; g.cash = g.cash.map(function (_, i) { return TY.START + TY.LATER * ((i - g.first + g.n) % g.n); }); g.pos = g.pos.map(function () { return 0; }); g.halt = g.halt.map(function () { return 0; }); g.dead = g.dead.map(function () { return false; }); g.idx = g.idx.map(function () { return 100; }); g.round = 1; g.dice = null; g.offer = null; g.over = false; g.turn = g.first; g.phase = ''; draw(); },
      redraw: function () { if (g) draw(); },
      reveal: function () { return ''; },
      detail: function (i, view) { return view.dead[i] ? 'hết điểm' : 'tổng tài sản ' + view.assets[i]; },
    };
  }
  VST.TycoonTable = TycoonTable;
  VST.tycoonDescribe = describe;
})();
