// Vẽ bàn Tiến lên và Phỏm (trang Trò chơi): bàn gỗ nghiêng, người ngồi quanh bàn, bài bay từ tay ra bàn. Vẽ bằng CSS và SVG, không dùng ảnh.
window.VST = window.VST || {};
(function () {
  const C = VST.cards, TL = VST.tienlen, PH = VST.phom;
  const esc = function (s) { return VST.escapeHtml(s); };

  function cardHtml(c, cls, attr) {
    const r = C.RANKS[C.rank(c)], s = C.SUITS[C.suit(c)];
    return '<span class="gm-card' + (C.isRed(c) ? ' red' : '') + (/^[JQK]$/.test(r) ? ' f-' + r.toLowerCase() : r === 'A' ? ' f-a' : '') + (cls ? ' ' + cls : '') + '"' + (attr || '') + ' data-c="' + c + '">' +
      '<b>' + r + '</b><u>' + s + '</u><i>' + s + '</i></span>';
  }
  const back = '<span class="gm-card back" aria-hidden="true"></span>';
  const row = function (cards, cls) { return '<span class="gm-row ' + (cls || '') + '">' + cards.map(function (c) { return cardHtml(c); }).join('') + '</span>'; };

  // ---------- Mặt người chơi: máy mang tên con giáp thì vẽ con giáp, người thì chữ cái đầu ----------
  const eye = function (x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 2) + '" fill="#1b2330"/><circle cx="' + (x + 0.7) + '" cy="' + (y - 0.7) + '" r="0.7" fill="#fff"/>'; };
  const el = function (x, y, a, b, f) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '" fill="' + f + '"/>'; };
  const pa = function (d, f, st) { return '<path d="' + d + '" fill="' + (f || 'none') + '"' + (st ? ' stroke="' + st + '" stroke-width="1.6" stroke-linecap="round"' : '') + '/>'; };
  const FACES = {
    'Tí': el(10, 12, 7.5, 7.5, '#8f97a6') + el(30, 12, 7.5, 7.5, '#8f97a6') + el(10, 12, 4.5, 4.5, '#f3b6c0') + el(30, 12, 4.5, 4.5, '#f3b6c0') + el(20, 23, 12, 11.5, '#b4bbc8') + el(20, 28, 6.5, 5, '#e4e8ef') + eye(15.5, 21) + eye(24.5, 21) + el(20, 26, 2, 1.5, '#e07a8c') + pa('M9 26l-5-1M9 28.500l-5 1M31 26l5-1M31 28.500l5 1', '', '#5d6675'),
    'Sửu': pa('M9 15C2 14 1 7 4 4c1 5 4 6 9 7zM31 15c7-1 8-8 5-11-1 5-4 6-9 7z', '#e9dfc6') + el(7.5, 18, 4, 2.6, '#4c4f5c') + el(32.5, 18, 4, 2.6, '#4c4f5c') + el(20, 20, 11, 11.5, '#5f6373') + el(20, 29, 8.5, 6, '#c9b7ae') + eye(15, 18.5) + eye(25, 18.5) + el(17, 28, 1.3, 1.7, '#5b4540') + el(23, 28, 1.3, 1.7, '#5b4540') + pa('M17 32q3 2 6 0', '', '#5b4540'),
    'Dần': el(9.5, 11, 5, 5, '#e98a24') + el(30.5, 11, 5, 5, '#e98a24') + el(9.5, 11.5, 2.5, 2.500, '#5b3410') + el(30.5, 11.5, 2.5, 2.5, '#5b3410') + el(20, 21.5, 13, 12, '#f59f37') + el(20, 27.5, 8, 5.500, '#fff3df') + pa('M20 10v5M15.500 10.500l1.500 4M24.500 10.500l-1.500 4M7.500 20l4 1M7.800 25l3.600-.6M32.500 20l-4 1M32.200 25l-3.600-.6', '', '#3a2410') + eye(14.8, 20) + eye(25.2, 20) + pa('M17.800 24.500h4.400L20 27z', '#d2556a') + pa('M20 27v1.600M20 28.600q-2 2-4 .6M20 28.600q2 2 4 .6', '', '#3a2410'),
    'Mão': pa('M8 18L7 5l9 6zM32 18l1-13-9 6z', '#d9c3a3') + pa('M9.500 13L9 8l4 3zM30.500 13l.5-5-4 3z', '#f1a9b3') + el(20, 21.5, 12.5, 11.5, '#efdfc4') + eye(15, 20.500, 2.3) + eye(25, 20.500, 2.3) + pa('M18.300 25h3.400L20 27z', '#d2556a') + pa('M20 27q-2 2.500-4 1M20 27q2 2.500 4 1M9 25l-5-1M9 27.500l-5 1M31 25l5-1M31 27.500l5 1', '', '#7a6448'),
    'Thìn': pa('M12 12L7 3l8 5zM28 12l5-9-8 5z', '#f0c14b') + el(20, 21, 12, 12, '#2fa36b') + pa('M20 8l2.500 5h-5z', '#f0c14b') + el(20, 28, 8.500, 5.500, '#8fdcae') + eye(15, 19, 2.3) + eye(25, 19, 2.3) + el(17, 26.5, 1, 1.200, '#14573a') + el(23, 26.5, 1, 1.200, '#14573a') + pa('M12 28q-6 0-8 5M28 28q6 0 8 5M16 31q4 2 8 0', '', '#f0c14b'),
    'Tỵ': el(20, 19, 11, 12, '#7fbf3f') + el(20, 25, 7, 6, '#d8f0a6') + eye(14.8, 17.5, 2.3) + eye(25.2, 17.5, 2.3) + pa('M20 29v5M20 34l-2.500 3M20 34l2.500 3', '', '#d8333f') + pa('M16 26q4 2.500 8 0M17 10h6M18 13h4', '', '#3f6b18'),
    'Ngọ': pa('M12 13L11 4l6 6zM28 13l1-9-6 6z', '#9a5f33') + el(20, 19, 9.5, 11, '#b8743f') + el(20, 29, 7, 6.500, '#e2bd97') + pa('M16 5q4-3 8 0l-1.500 11q-2.500 2-5 0z', '#4a2a14') + eye(14.300, 18.500) + eye(25.700, 18.500) + el(17.500, 28.500, 1.200, 1.600, '#6b4526') + el(22.500, 28.500, 1.200, 1.600, '#6b4526'),
    'Mùi': pa('M13 12C6 12 4 6 8 3c0 4 3 5 7 6zM27 12c7 0 9-6 5-9 0 4-3 5-7 6z', '#c9a36a') + el(7.500, 18, 4.500, 2.500, '#e4ddd0') + el(32.500, 18, 4.500, 2.500, '#e4ddd0') + el(20, 20, 10.500, 11.500, '#f6f2ea') + eye(15.300, 19) + eye(24.700, 19) + pa('M18.300 25h3.400L20 27z', '#c98a8a') + pa('M17.500 30h5L20 38z', '#d9d0bf') + pa('M20 27v1.500', '', '#8d8371'),
  };
  VST.gameFace = function (seat) {
    const nm = String(seat && seat.name || '?'), f = seat && seat.bot && FACES[nm.replace(/^Máy /, '')];
    return f ? '<svg class="gm-face" viewBox="0 0 40 40" aria-hidden="true">' + f + '</svg>' : esc(nm.charAt(0).toUpperCase());
  };

  const ic = function (d) { return '<svg class="gm-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  const ICON = {
    play: ic('M12 19V5M6 11l6-6 6 6'), discard: ic('M12 19V5M6 11l6-6 6 6'), pass: ic('M5 5l8 7-8 7zM18 5v14'), draw: ic('M12 5v14M6 13l6 6 6-6'), eat: ic('M12 5v14M6 13l6 6 6-6'),
    hint: ic('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0 0 12 3z'), sort: ic('M7 5v14M4 16l3 3 3-3M13 6h7M13 11h5M13 16h3'),
  };
  const star = '<svg class="ct-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.700 5.900 6.300.700-4.700 4.300 1.300 6.300L12 17l-5.600 3.200 1.300-6.300L3 9.600l6.300-.700z"/></svg>';
  const medal = function (r) { return '<span class="ct-medal m' + r + '">' + (r + 1) + '</span>'; };
  const drum = '<svg class="ct-drum" viewBox="0 0 200 200" aria-hidden="true"><g fill="none" stroke="currentColor"><circle cx="100" cy="100" r="96" stroke-width="2"/><circle cx="100" cy="100" r="82" stroke-width="1"/><circle cx="100" cy="100" r="66" stroke-width="7" stroke-dasharray="3 7"/><circle cx="100" cy="100" r="50" stroke-width="1.500"/><circle cx="100" cy="100" r="89" stroke-width="5" stroke-dasharray="1.500 6"/></g><path fill="currentColor" d="' +
    Array.from({ length: 24 }, function (_, k) { const a = k * Math.PI / 12, r = k % 2 ? 15 : 42; return (k ? 'L' : 'M') + (100 + r * Math.sin(a)).toFixed(1) + ' ' + (100 - r * Math.cos(a)).toFixed(1); }).join('') + 'z"/></svg>';
  const calm = function () { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  const put = function (node, html) { if (node.ctHtml === html) return false; node.ctHtml = html; node.innerHTML = html; return true; }; // giống cũ thì để yên, hiệu ứng đang chạy không bị ngắt

  // ctx: { me, game, room(), name(i), sayOf(i), send(nước đi), toast(chữ) }
  function CardTable(root, ctx) {
    const isTl = ctx.game === 'tl';
    let g = null, mine = [], sel = new Set(), acting = -1, note = '', busy = false, sending = false, byRank = false, heap = []; // busy: đang vẽ các bước; sending: đang chờ máy chủ trả lời; heap: các bộ đã đánh trong vòng này
    root.innerHTML = '<div class="ct" data-g="' + ctx.game + '"><div class="ct-table"><div class="ct-wood">' + drum + '</div><div class="ct-spot" data-pos="t"></div><div class="ct-spot" data-pos="l"></div><div class="ct-spot" data-pos="r"></div><div class="ct-mid" aria-live="polite"></div><div class="ct-spot" data-pos="b"></div><div class="ct-note" role="status"></div></div>' +
      '<div class="gm-hand" role="group" aria-label="Bài của bạn"></div><p class="gm-hint" role="status"></p><div class="gm-acts" role="group" aria-label="Hành động"></div></div>';
    const q = function (s) { return root.querySelector(s); };
    const elT = q('.ct-table'), elM = q('.ct-mid'), elH = q('.gm-hand'), elA = q('.gm-acts'), elN = q('.gm-hint'), elS = q('.ct-note');
    const seats = function () { return ctx.room().seats.length; };
    const myTurn = function () { return ctx.me >= 0 && !busy && !sending && g && !g.over && g.turn === ctx.me; };
    // Người đi sau mình ngồi bên phải, đi ngược chiều kim đồng hồ.
    const POS = { 2: ['b', 't'], 3: ['b', 'r', 'l'], 4: ['b', 'r', 't', 'l'] };
    const posOf = function (i) { const n = seats(), base = ctx.me >= 0 ? ctx.me : 0; return POS[n][(i - base + n) % n]; };
    const spot = function (i) { return q('.ct-spot[data-pos="' + posOf(i) + '"]'); };

    // ---------- Bay ----------
    const box = function (e) { return e ? e.getBoundingClientRect() : null; };
    const handOf = function (i) { return box(i === ctx.me ? elH : spot(i).querySelector('.ct-fan') || spot(i).querySelector('.gm-av')); };
    function fly(els, from, o) {
      if (calm()) return;
      Array.from(els).forEach(function (e, k) {
        const a = Array.isArray(from) ? from[k] : from;
        if (!a || !e.animate) return;
        const b = box(e);
        if (!b.width) return;
        const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2, s = Array.isArray(from) ? a.width / b.width : 0.6;
        e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ') rotate(' + (Array.isArray(from) ? 0 : -14) + 'deg)', offset: 0 }, { transform: 'none', offset: 1 }], { duration: (o && o.ms) || 360, delay: k * ((o && o.gap) || 25), easing: 'cubic-bezier(.2,.75,.3,1)', fill: 'backwards' });
      });
    }
    function ghost(html, a, b, ms) { // lá bài tạm bay từ a tới b rồi biến mất
      if (calm() || !a || !b || !elT.animate) return;
      const t = box(elT), e = document.createElement('span');
      e.className = 'ct-ghost'; e.innerHTML = html; e.style.left = a.left + a.width / 2 - t.left + 'px'; e.style.top = a.top + a.height / 2 - t.top + 'px';
      elT.appendChild(e);
      const go = function () { e.remove(); };
      const an = e.animate([{ transform: 'translate(-50%,-50%)' }, { transform: 'translate(calc(-50% + ' + (b.left + b.width / 2 - a.left - a.width / 2) + 'px), calc(-50% + ' + (b.top + b.height / 2 - a.top - a.height / 2) + 'px)) scale(.55)' }], { duration: ms || 340, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' });
      an.onfinish = go; setTimeout(go, (ms || 340) + 80);
    }
    function sweep(i) { // hết vòng: gom bài trên bàn về phía người vừa thắng vòng
      if (calm() || !elM.animate || !elM.querySelector('.gm-card')) return;
      const e = elM.cloneNode(true), a = box(elM), b = handOf(i);
      e.classList.add('ct-sweep'); e.removeAttribute('aria-live'); elT.appendChild(e);
      e.animate([{ opacity: 1, transform: 'translate(-50%,-50%)' }, { opacity: 0, transform: 'translate(calc(-50% + ' + (b.left + b.width / 2 - a.left - a.width / 2) * 0.6 + 'px), calc(-50% + ' + (b.top + b.height / 2 - a.top - a.height / 2) * 0.6 + 'px)) scale(.4)' }], { duration: 380, easing: 'ease-in', fill: 'forwards' });
      setTimeout(function () { e.remove(); }, 400);
    }

    // ---------- Người ngồi quanh bàn ----------
    function tagOf(i) {
      if (isTl) {
        const r = g.out.indexOf(i);
        if (g.cong.indexOf(i) >= 0) return '<span class="gm-tag bad">Cóng</span>';
        if (r >= 0 && !g.count[i]) return medal(r);
        if (g.passed[i]) return '<span class="gm-tag">Bỏ</span>';
      } else if (g.down[i] && !g.down[i].length) return '<span class="gm-tag bad">Móm</span>';
      return '';
    }
    function fan(i) {
      const n = g.count[i];
      if (!n || i === ctx.me) return '';
      const w = Math.min(n, 13), st = Math.min(9, 70 / w);
      return '<span class="ct-fan' + (n === 1 && !g.over ? ' one' : '') + '" title="Còn ' + n + ' lá">' + Array.from({ length: w }, function (_, k) { return '<i style="--a:' + ((k - (w - 1) / 2) * st).toFixed(1) + 'deg"></i>'; }).join('') + '<b>' + n + '</b></span>';
    }
    function front(i) { // bài ngửa trước mặt (Phỏm): phỏm đã hạ, lá đã ăn viền vàng, lá đã đánh
      if (isTl) return '';
      let h = '';
      if (g.down[i] && g.down[i].length) h += '<span class="ct-melds">' + g.down[i].map(function (m) { return row(m, 'mini'); }).join('') + '</span>';
      else if (g.eaten[i].length && i !== ctx.me) h += '<span class="ct-melds ate" title="Đã ăn">' + row(g.eaten[i], 'mini') + '</span>';
      const d = g.disc[i].filter(function (c) { return !g.last || g.last.c !== c; });
      if (d.length) h += '<span class="ct-disc" title="Đã đánh">' + row(d, 'mini') + '</span>';
      return h && '<span class="ct-front">' + h + '</span>';
    }
    function drawSeats() {
      for (let i = 0; i < seats(); i++) {
        const s = ctx.room().seats[i] || {}, on = acting >= 0 ? acting === i : g.turn === i && !g.over;
        put(spot(i), '<div class="ct-seat' + (on ? ' on' : '') + (s.away ? ' away' : '') + (isTl && g.passed[i] && !on ? ' off' : '') + '" data-p="' + i + '"><span class="gm-av">' + VST.gameFace(s) + '</span>' +
          '<span class="ct-nm"><b>' + esc(i === ctx.me ? 'Bạn' : ctx.name(i).replace(/^Máy /, '')) + '</b><small>' + star + (s.score || 0) + (s.away ? ' · máy thay' : '') + '</small></span>' + tagOf(i) + fan(i) + (ctx.sayOf ? ctx.sayOf(i) : '') + '</div>' + front(i));
      }
    }

    // ---------- Giữa bàn ----------
    const tilt = function (h) { return '<div class="ct-play old" style="--r:' + h.r + 'deg;--x:' + h.x + 'px;--y:' + h.y + 'px">' + row(h.cards) + '</div>'; };
    function drawMid() {
      let h = '';
      if (isTl) {
        if (g.table) {
          const n = (g.table.cards || []).length;
          h = heap.slice(-3).map(tilt).join('') + '<div class="ct-play" data-k="' + g.table.type + '" style="--n:' + n + '" role="img" aria-label="' + esc(ctx.name(g.table.by)) + ' đánh ' + TL.TYPE_NAMES[g.table.type] + '">' + row(g.table.cards || []) + '<span class="gm-av" data-p="' + g.table.by + '">' + VST.gameFace(ctx.room().seats[g.table.by]) + '</span></div>';
        } else if (!g.over && g.turn === ctx.me && ctx.me >= 0) h = '<p class="ct-lead">Bạn đánh trước' + (g.must >= 0 ? cardHtml(g.must) : '') + '</p>';
      } else {
        const my = myTurn() && g.phase === 'draw', can = my && g.last && PH.canEat(mine, g.eaten[ctx.me], g.last.c);
        h = '<button type="button" class="ct-stock' + (my ? ' go' : '') + '" data-k="draw"' + (my ? '' : ' disabled') + ' aria-label="Nọc còn ' + g.stock + ' lá, chạm để bốc">' + Array.from({ length: Math.min(5, Math.ceil(g.stock / 3)) || 1 }, function () { return g.stock ? back : '<span class="gm-card none"></span>'; }).join('') + '<b>' + g.stock + '</b></button>' +
          (g.last ? '<button type="button" class="ct-last' + (can ? ' go' : '') + '" data-k="eat"' + (can ? '' : ' disabled') + ' aria-label="' + C.spoken(g.last.c) + ', ' + esc(ctx.name(g.last.s)) + ' đánh">' + cardHtml(g.last.c) + '<span class="gm-av" data-p="' + g.last.s + '">' + VST.gameFace(ctx.room().seats[g.last.s]) + '</span></button>' : '<span class="ct-last"><span class="gm-card none"></span></span>');
      }
      put(elM, h);
      put(elS, note);
    }

    // ---------- Bài trên tay ----------
    // Phỏm: xếp phỏm trước, lá lẻ sau. Tiến lên: theo bậc.
    function sorted() {
      if (isTl) return { cards: C.asc(mine), cut: [] };
      if (byRank) return { cards: mine.slice().sort(PH.order), cut: [] };
      const a = g && ctx.me >= 0 && !g.down[ctx.me] ? PH.arrange(mine, g.eaten[ctx.me]) : null;
      if (!a) return { cards: mine.slice().sort(PH.order), cut: [] };
      const cut = [];
      let list = [];
      a.melds.forEach(function (m) { list = list.concat(m.slice().sort(PH.order)); cut.push(list.length); });
      return { cards: list.concat(a.rest), cut: cut, meld: list.length };
    }
    function drawHand() {
      if (ctx.me < 0) { put(elH, '<p class="gm-who">Bạn đang xem. Vào ngồi khi có chỗ của máy.</p>'); return; }
      const s = sorted(), eaten = !isTl && g ? g.eaten[ctx.me] : [], two = s.cards.length > 7;
      const all = s.cards.map(function (c, i) {
        return '<button type="button" class="gm-hc' + (sel.has(c) ? ' sel' : '') + (s.cut.indexOf(i) >= 0 ? ' gap' : '') + (i < (s.meld || 0) ? ' inmeld' : '') + (eaten.indexOf(c) >= 0 ? ' eaten' : '') +
          '" data-c="' + c + '" aria-pressed="' + sel.has(c) + '" aria-label="' + C.spoken(c) + '">' + cardHtml(c) + '</button>';
      }), half = Math.ceil(all.length / 2);
      elH.classList.toggle('two', two);
      put(elH, two ? '<div>' + all.slice(0, half).join('') + '</div><div>' + all.slice(half).join('') + '</div>' : '<div>' + all.join('') + '</div>');
    }
    const inHand = function (c) { return elH.querySelector('.gm-hc[data-c="' + c + '"]'); };
    function drawActs() {
      let h = '', hint = '';
      const btn = function (k, t, on, main) { return '<button type="button" class="btn' + (main ? ' btn-primary' : '') + '" data-k="' + k + '"' + (on ? '' : ' disabled') + '>' + ICON[k] + t + '</button>'; };
      if (ctx.me >= 0 && g && !g.over) {
        const cards = Array.from(sel);
        if (isTl) {
          if (g.count[ctx.me] > 0 && g.cong.indexOf(ctx.me) < 0) {
            const err = cards.length ? TL.checkMove(Object.assign({}, g), ctx.me, cards) : '';
            if (cards.length && err) hint = err;
            h = btn('play', 'Đánh', !busy && !sending && cards.length && !err, true) + btn('pass', 'Bỏ', myTurn() && !!g.table) + btn('hint', 'Gợi ý', myTurn());
          }
        } else if (!g.down[ctx.me]) {
          const my = myTurn();
          if (my && g.phase === 'draw') {
            const can = g.last && PH.canEat(mine, g.eaten[ctx.me], g.last.c);
            h = btn('draw', 'Bốc', true, !can) + (can ? btn('eat', 'Ăn ' + C.label(g.last.c), true, true) : '');
          } else {
            const c = cards[0], okc = my && c != null && PH.legal(mine, g.eaten[ctx.me]).indexOf(c) >= 0;
            if (my && c != null && !okc) hint = 'Lá này thuộc phỏm đã ăn, không đánh được.';
            else if (my && c == null && g.done[ctx.me] === PH.TURNS - 1) hint = 'Lượt cuối, đánh xong bài tự hạ.';
            h = btn('discard', 'Đánh', okc, true) + btn('hint', 'Gợi ý', my);
          }
          h += btn('sort', byRank ? 'Theo phỏm' : 'Theo số', true);
        }
      }
      put(elA, h);
      elN.textContent = hint;
    }
    function draw() { if (!g) return; drawSeats(); drawMid(); drawHand(); drawActs(); }

    async function send(mv) {
      if (busy || sending) return;
      sending = true; drawActs(); drawMid();
      const r = await ctx.send(mv);
      if (r && r.gone) return; // đã rời bàn trong lúc chờ
      sending = false;
      if (!r || r.err) { drawActs(); drawMid(); return; }
      sel.clear(); drawActs();
    }
    root.addEventListener('click', function (e) {
      const hc = e.target.closest('.gm-hc');
      if (hc) {
        const c = +hc.dataset.c;
        if (isTl) { if (sel.has(c)) sel.delete(c); else sel.add(c); } else { const had = sel.has(c); sel.clear(); if (!had) sel.add(c); }
        drawHand(); drawActs(); return;
      }
      const b = e.target.closest('.gm-acts button, .ct-mid button');
      if (!b) { if (sel.size && e.target.closest('.ct-table')) { sel.clear(); drawHand(); drawActs(); } return; } // chạm ra bàn: bỏ chọn
      const k = b.dataset.k;
      if (k === 'play') send({ k: 'play', c: Array.from(sel) });
      else if (k === 'discard') send({ k: 'discard', c: Array.from(sel)[0] });
      else if (k === 'pass' || k === 'draw' || k === 'eat') send({ k: k });
      else if (k === 'sort') { byRank = !byRank; drawHand(); drawActs(); }
      else if (k === 'hint') {
        const mv = isTl ? TL.hint(g, mine, ctx.me) : PH.hint(g, mine, ctx.me);
        sel = new Set(mv.k === 'pass' || mv.c == null ? [] : [].concat(mv.c));
        if (mv.k === 'pass') ctx.toast('Nên bỏ lượt, giữ bài cho vòng sau.');
        drawHand(); drawActs();
      }
    });

    // Chữ lớn hiện giữa bàn khi có chuyện đáng xem. who: ghế, big: chữ, more: thêm
    const stamp = function (kind, who, big, more) { return '<div class="ct-stamp ' + kind + '">' + (who >= 0 ? '<span class="gm-av" data-p="' + who + '">' + VST.gameFace(ctx.room().seats[who]) + '</span>' : '') + '<b>' + big + '</b>' + (more || '') + '</div>'; };
    return {
      // Trạng thái đúng sau khi vẽ hết các bước.
      sync: function (view, hand) {
        g = JSON.parse(JSON.stringify(view)); acting = -1; busy = false;
        mine = (hand || []).slice();
        sel = new Set(Array.from(sel).filter(function (c) { return mine.indexOf(c) >= 0; }));
        if (!g.table) heap = [];
        note = '';
        draw();
      },
      // Vẽ một bước. hand = bài mới nhất của mình (đã nhận từ máy chủ).
      event: function (e, hand) {
        if (!g && e.t !== 'deal') return;
        busy = true; note = '';
        const me = ctx.me, nm = e.s != null ? esc(ctx.name(e.s)) : '';
        let after = null;
        if (e.t === 'deal') {
          const n = seats(), z = function (v) { return Array.from({ length: n }, function () { return typeof v === 'function' ? v() : v; }); };
          g = isTl ? { turn: -1, table: null, passed: z(false), must: -1, count: z(13), gone: z(false), out: [], cong: [], over: false, delta: z(0) }
            : { turn: -1, phase: '', last: null, count: z(9), stock: 0, done: z(0), eaten: z(function () { return []; }), disc: z(function () { return []; }), down: z(null), rest: z(null), delta: z(0), order: [], over: false };
          if (!isTl) { if (e.l >= 0) g.count[e.l] = 10; g.stock = n * PH.TURNS - 1; }
          mine = (hand || []).slice(); sel.clear(); heap = []; elH.ctHtml = null; note = stamp('soft', -1, 'Ván ' + e.d);
          after = function () {
            const c = box(elM), from = { left: c.left + c.width / 2 - 20, top: c.top + c.height / 2 - 28, width: 40, height: 56 };
            fly(elH.querySelectorAll('.gm-hc'), from, { gap: 28, ms: 300 });
            fly(elT.querySelectorAll('.ct-fan'), from, { gap: 60, ms: 420 });
          };
        } else if (e.t === 'play') {
          const from = e.s === me ? e.c.map(function (c) { return box(inHand(c)); }) : handOf(e.s);
          if (g.table) heap.push({ cards: g.table.cards || [], r: [-9, 7, -4, 11][heap.length % 4], x: [-16, 18, 8, -10][heap.length % 4], y: [-14, -8, -20, -4][heap.length % 4] });
          acting = e.s; g.table = { type: e.k, cards: e.c, by: e.s }; g.count[e.s] -= e.c.length; g.must = -1;
          if (e.s === me) mine = C.without(mine, e.c);
          after = function () { fly(elM.querySelectorAll('.ct-play:not(.old) .gm-card'), from); };
        } else if (e.t === 'pass') { acting = e.s; g.passed[e.s] = true; }
        else if (e.t === 'chop') { note = stamp('hot', e.s, 'Chặt!', '<em>+' + e.v + '</em>'); if (elT.animate && !calm()) elT.animate([{ transform: 'none' }, { transform: 'translate(-5px,3px)' }, { transform: 'translate(5px,-3px)' }, { transform: 'none' }], { duration: 260 }); }
        else if (e.t === 'trick') { sweep(e.s); g.table = null; heap = []; g.passed = g.passed.map(function () { return false; }); acting = e.s; }
        else if (e.t === 'finish') { g.out.push(e.s); note = stamp('win', e.s, ['Nhất!', 'Nhì!', 'Ba!', 'Bét!'][e.r - 1]); }
        else if (e.t === 'cong') { g.cong.push(e.s); note = stamp('bad', e.s, 'Cóng!'); }
        else if (e.t === 'rot') note = stamp('bad', e.s, 'Thối', row(e.c, 'mini'));
        else if (e.t === 'instant') { note = stamp('win', e.s, 'Tới trắng!', '<em>' + esc(e.name) + '</em>'); g.table = { type: 'single', cards: e.c, by: e.s }; heap = []; }
        else if (e.t === 'draw') {
          const from = box(elM.querySelector('.ct-stock'));
          acting = e.s; g.count[e.s]++; g.stock = Math.max(0, g.stock - 1);
          if (e.s === me) { const had = mine; mine = (hand || mine).slice(); after = function () { fly(mine.filter(function (c) { return had.indexOf(c) < 0; }).map(inHand).filter(Boolean), from); }; } else after = function () { ghost(back, from, handOf(e.s)); };
        } else if (e.t === 'eat') {
          const from = box(elM.querySelector('.ct-last'));
          acting = e.s; g.count[e.s]++; g.eaten[e.s].push(e.c); g.disc[e.o] = C.without(g.disc[e.o], [e.c]); g.last = null;
          if (e.s === me) mine = (hand || mine).slice();
          note = stamp('hot', e.s, 'Ăn!', '<em>+' + e.v + '</em>');
          after = function () { fly([e.s === me ? inHand(e.c) : spot(e.s).querySelector('.ate [data-c="' + e.c + '"]')].filter(Boolean), from, { ms: 480 }); };
        } else if (e.t === 'discard') {
          const from = e.s === me ? [box(inHand(e.c))] : handOf(e.s), old = g.last, oldAt = box(elM.querySelector('.ct-last'));
          acting = e.s; g.count[e.s]--; g.disc[e.s].push(e.c); g.last = { c: e.c, s: e.s }; g.done[e.s]++;
          if (e.s === me) mine = C.without(mine, [e.c]);
          after = function () { fly(elM.querySelectorAll('.ct-last .gm-card'), from); if (old) fly(spot(old.s).querySelectorAll('.ct-disc [data-c="' + old.c + '"]'), oldAt); };
        } else if (e.t === 'lay') {
          const from = handOf(e.s);
          acting = e.s; g.down[e.s] = e.m; const k = [].concat.apply([], e.m); g.count[e.s] -= k.length;
          if (e.s === me) mine = C.without(mine, k);
          note = e.mom ? stamp('bad', e.s, 'Móm!') : '';
          after = function () { fly(spot(e.s).querySelectorAll('.ct-melds .gm-card'), from, { gap: 40 }); };
        } else if (e.t === 'send') {
          const from = e.s === me ? [box(inHand(e.c))] : handOf(e.s);
          (g.down[e.o] || []).some(function (m) { if (!PH.melds(m.concat(e.c)).some(function (x) { return x.length === m.length + 1; })) return false; m.push(e.c); m.sort(PH.order); return true; }); g.count[e.s]--;
          if (e.s === me) mine = C.without(mine, [e.c]);
          after = function () { fly(spot(e.o).querySelectorAll('.ct-melds [data-c="' + e.c + '"]'), from); };
        } else if (e.t === 'u') note = stamp('win', e.s, esc(e.name) + '!', e.pay >= 0 ? '<em>' + esc(ctx.name(e.pay)) + ' đền</em>' : '');
        elS.setAttribute('aria-label', note ? nm : '');
        draw();
        if (after) after();
      },
      redraw: function () { if (g) draw(); },
      // Bài lật ra khi xong ván (bảng kết quả).
      reveal: function (i, view) {
        const h = isTl ? (view.open || [])[i] : (view.rest || [])[i];
        const m = !isTl && view.down[i] ? view.down[i].map(function (x) { return row(x, 'mini'); }).join('') : '';
        return m + (h && h.length ? row(isTl ? C.asc(h) : h.slice().sort(PH.order), 'mini') : '');
      },
      detail: function (i, view) {
        if (isTl) return view.cong.indexOf(i) >= 0 ? 'cóng' : '';
        if (!view.pts) return view.order[0] === i ? view.win.toLowerCase() : '';
        return view.pts[i] < 0 ? 'móm' : view.pts[i] + ' điểm lẻ';
      },
    };
  }
  VST.CardTable = CardTable;
  VST.gameCard = cardHtml;
})();
