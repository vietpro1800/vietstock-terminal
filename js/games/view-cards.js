// Vẽ bàn Tiến lên và Phỏm (trang Trò chơi). Bài vẽ bằng CSS, không dùng ảnh.
window.VST = window.VST || {};
(function () {
  const C = VST.cards, TL = VST.tienlen, PH = VST.phom;
  const esc = function (s) { return VST.escapeHtml(s); };

  function cardHtml(c, cls, attr) {
    return '<span class="gm-card' + (C.isRed(c) ? ' red' : '') + (cls ? ' ' + cls : '') + '"' + (attr || '') + ' data-c="' + c + '">' +
      '<b>' + C.RANKS[C.rank(c)] + '</b><i>' + C.SUITS[C.suit(c)] + '</i></span>';
  }
  const back = '<span class="gm-card back" aria-hidden="true"></span>';
  const row = function (cards, cls) { return '<span class="gm-row ' + (cls || '') + '">' + cards.map(function (c) { return cardHtml(c); }).join('') + '</span>'; };

  // ctx: { me, game, room(), name(i), seatHtml(i, thêm), send(nước đi), hint() , toast(chữ) }
  function CardTable(root, ctx) {
    const isTl = ctx.game === 'tl';
    let g = null, mine = [], sel = new Set(), acting = -1, note = '', busy = false, sending = false, byRank = false; // busy: đang vẽ các bước; sending: đang chờ máy chủ trả lời
    root.innerHTML = '<div class="gm-felt"><div class="gm-opps"></div><div class="gm-mid" aria-live="polite"></div><div class="gm-mine"></div></div>' +
      '<div class="gm-hand" role="group" aria-label="Bài của bạn"></div><p class="gm-hint" role="status"></p><div class="gm-acts" role="group" aria-label="Hành động"></div>';
    const q = function (s) { return root.querySelector(s); };
    const elO = q('.gm-opps'), elM = q('.gm-mid'), elMe = q('.gm-mine'), elH = q('.gm-hand'), elA = q('.gm-acts'), elN = q('.gm-hint');
    const seats = function () { return ctx.room().seats.length; };
    const myTurn = function () { return ctx.me >= 0 && !busy && !sending && g && !g.over && g.turn === ctx.me; };

    function status(i) {
      if (!g) return '';
      if (isTl) {
        const r = g.out.indexOf(i);
        if (g.cong.indexOf(i) >= 0) return '<span class="gm-tag bad">Cóng</span>';
        if (r >= 0 && !g.count[i]) return '<span class="gm-tag good">' + ['Nhất', 'Nhì', 'Ba', 'Bét'][r] + '</span>';
        if (g.passed[i]) return '<span class="gm-tag">Bỏ lượt</span>';
      } else if (g.down[i]) return '<span class="gm-tag ' + (g.down[i].length ? 'good">Đã hạ' : 'bad">Móm') + '</span>';
      return '';
    }
    function extra(i) {
      if (isTl) return '';
      let h = '';
      if (g.down[i] && g.down[i].length) h += '<span class="gm-melds">' + g.down[i].map(function (m) { return row(m, 'mini'); }).join('') + '</span>';
      else if (g.eaten[i].length) h += '<span class="gm-melds"><small>Ăn</small>' + row(g.eaten[i], 'mini') + '</span>';
      if (g.disc[i].length) h += '<span class="gm-disc"><small>Đánh</small>' + row(g.disc[i], 'mini') + '</span>';
      return h;
    }
    function drawSeats() {
      const n = seats(), base = ctx.me >= 0 ? ctx.me : 0, list = [];
      for (let k = ctx.me >= 0 ? 1 : 0; k < n; k++) list.push((base + k) % n);
      const box = function (i, me) {
        const cnt = g ? g.count[i] : 0;
        const badge = '<span class="gm-cnt' + (cnt === 1 && !g.over ? ' one' : '') + '" title="Số lá còn lại">' + cnt + ' lá</span>';
        return ctx.seatHtml(i, { on: acting >= 0 ? acting === i : !!g && g.turn === i, tags: (me ? '' : badge) + status(i), extra: g ? extra(i) : '' });
      };
      elO.innerHTML = list.map(function (i) { return box(i); }).join('');
      elO.dataset.n = list.length;
      elMe.innerHTML = ctx.me >= 0 ? box(ctx.me, true) : '';
    }
    function drawMid() {
      let h = '';
      if (g && isTl) {
        if (g.table) h = '<div class="gm-play" data-k="' + g.table.type + '">' + row(g.table.cards || [], 'big') + '</div><p class="gm-who">' + esc(ctx.name(g.table.by)) + ' · ' + TL.TYPE_NAMES[g.table.type] + '</p>';
        else if (!g.over) h = '<p class="gm-who big">' + (g.turn === ctx.me ? 'Bạn cầm cái, đánh bộ nào cũng được' + (g.must >= 0 ? ' (phải có ' + C.label(g.must) + ')' : '') : esc(ctx.name(Math.max(0, g.turn))) + ' cầm cái') + '</p>';
      } else if (g) {
        h = '<div class="gm-stock"><span class="gm-pile">' + back + '<small>Nọc ' + g.stock + '</small></span>' +
          (g.last ? '<span class="gm-pile">' + cardHtml(g.last.c, 'big') + '<small>' + esc(ctx.name(g.last.s)) + ' đánh</small></span>' : '') + '</div>';
      }
      elM.innerHTML = h + (note ? '<p class="gm-note">' + note + '</p>' : '');
    }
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
      if (ctx.me < 0) { elH.innerHTML = '<p class="gm-who">Bạn đang xem. Vào ngồi khi có chỗ của máy.</p>'; return; }
      const s = sorted(), eaten = !isTl && g ? g.eaten[ctx.me] : [];
      const two = s.cards.length > 7;
      const cell = function (c, i) {
        return '<button type="button" class="gm-hc' + (sel.has(c) ? ' sel' : '') + (s.cut.indexOf(i) >= 0 ? ' gap' : '') + (i < (s.meld || 0) ? ' inmeld' : '') + (eaten.indexOf(c) >= 0 ? ' eaten' : '') +
          '" data-c="' + c + '" aria-pressed="' + sel.has(c) + '" aria-label="' + C.spoken(c) + '">' + cardHtml(c) + '</button>';
      };
      const all = s.cards.map(cell), half = Math.ceil(all.length / 2);
      elH.classList.toggle('two', two);
      elH.innerHTML = two ? '<div>' + all.slice(0, half).join('') + '</div><div>' + all.slice(half).join('') + '</div>' : '<div>' + all.join('') + '</div>';
    }
    function drawActs() {
      let h = '', hint = '';
      const btn = function (k, t, on, main) { return '<button type="button" class="btn' + (main ? ' btn-primary' : '') + '" data-k="' + k + '"' + (on ? '' : ' disabled') + '>' + t + '</button>'; };
      if (ctx.me >= 0 && g && !g.over) {
        const cards = Array.from(sel);
        if (isTl) {
          const live = g.count[ctx.me] > 0 && g.cong.indexOf(ctx.me) < 0;
          if (live) {
            const err = cards.length ? TL.checkMove(Object.assign({}, g), ctx.me, cards) : '';
            if (cards.length && err) hint = err;
            h = btn('play', 'Đánh', !busy && !sending && cards.length && !err, true) + btn('pass', 'Bỏ lượt', myTurn() && !!g.table) + btn('hint', 'Gợi ý', myTurn()) + (cards.length ? btn('clear', 'Bỏ chọn', true) : '');
          }
        } else if (!g.down[ctx.me]) {
          const my = myTurn();
          if (my && g.phase === 'draw') {
            const can = g.last && PH.canEat(mine, g.eaten[ctx.me], g.last.c);
            h = btn('draw', 'Bốc bài', true, !can) + (can ? btn('eat', 'Ăn ' + C.label(g.last.c), true, true) : '');
          } else {
            const c = cards[0], okc = my && c != null && PH.legal(mine, g.eaten[ctx.me]).indexOf(c) >= 0;
            if (my && c != null && !okc) hint = 'Lá này thuộc phỏm đã ăn, không đánh được.';
            else if (my && c == null) hint = g.done[ctx.me] === PH.TURNS - 1 ? 'Lượt cuối: chọn một lá để đánh, bài tự hạ và gửi.' : 'Chọn một lá để đánh.';
            h = btn('discard', c != null ? 'Đánh ' + C.label(c) : 'Đánh', okc, true) + btn('hint', 'Gợi ý', my);
          }
          h += btn('sort', byRank ? 'Xếp theo phỏm' : 'Xếp theo số', true);
        }
      }
      elA.innerHTML = h;
      elN.textContent = hint;
    }
    function draw() { drawSeats(); drawMid(); drawHand(); drawActs(); }

    async function send(mv) {
      if (busy || sending) return;
      sending = true; drawActs();
      const r = await ctx.send(mv);
      if (r && r.gone) return; // đã rời bàn trong lúc chờ
      sending = false;
      if (!r || r.err) { drawActs(); return; }
      sel.clear(); drawActs();
    }
    root.addEventListener('click', function (e) {
      const hc = e.target.closest('.gm-hc');
      if (hc) {
        const c = +hc.dataset.c;
        if (isTl) { if (sel.has(c)) sel.delete(c); else sel.add(c); } else { const had = sel.has(c); sel.clear(); if (!had) sel.add(c); }
        drawHand(); drawActs(); return;
      }
      const b = e.target.closest('.gm-acts button');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'play') send({ k: 'play', c: Array.from(sel) });
      else if (k === 'discard') send({ k: 'discard', c: Array.from(sel)[0] });
      else if (k === 'pass' || k === 'draw' || k === 'eat') send({ k: k });
      else if (k === 'clear') { sel.clear(); drawHand(); drawActs(); }
      else if (k === 'sort') { byRank = !byRank; drawHand(); drawActs(); }
      else if (k === 'hint') {
        const mv = isTl ? TL.hint(g, mine, ctx.me) : PH.hint(g, mine, ctx.me);
        sel = new Set(mv.k === 'pass' || mv.c == null ? [] : [].concat(mv.c));
        if (mv.k === 'pass') ctx.toast('Nên bỏ lượt, giữ bài cho vòng sau.');
        drawHand(); drawActs();
      }
    });

    return {
      // Trạng thái đúng sau khi vẽ hết các bước.
      sync: function (view, hand) {
        g = JSON.parse(JSON.stringify(view)); acting = -1; busy = false;
        mine = (hand || []).slice();
        sel = new Set(Array.from(sel).filter(function (c) { return mine.indexOf(c) >= 0; }));
        if (!note.sticky) note = '';
        draw();
      },
      // Vẽ một bước. hand = bài mới nhất của mình (đã nhận từ máy chủ).
      event: function (e, hand) {
        if (!g) return;
        busy = true; note = '';
        const nm = e.s != null ? esc(ctx.name(e.s)) : '';
        if (e.t === 'deal') {
          const n = seats(), z = function (v) { return Array.from({ length: n }, function () { return typeof v === 'function' ? v() : v; }); };
          g = isTl ? { turn: -1, table: null, passed: z(false), must: -1, count: z(13), gone: z(false), out: [], cong: [], over: false, delta: z(0) }
            : { turn: -1, phase: '', last: null, count: z(9), stock: 0, done: z(0), eaten: z(function () { return []; }), disc: z(function () { return []; }), down: z(null), rest: z(null), delta: z(0), order: [], over: false };
          if (!isTl) { if (e.l >= 0) g.count[e.l] = 10; g.stock = n * PH.TURNS - 1; }
          mine = (hand || []).slice(); sel.clear(); note = 'Ván ' + e.d;
        } else if (e.t === 'play') {
          acting = e.s; g.table = { type: e.k, cards: e.c, by: e.s }; g.count[e.s] -= e.c.length; g.must = -1;
          if (e.s === ctx.me) mine = C.without(mine, e.c);
        } else if (e.t === 'pass') { acting = e.s; g.passed[e.s] = true; }
        else if (e.t === 'chop') note = nm + ' chặt ' + esc(ctx.name(e.o)) + '! (' + e.v + ' điểm)';
        else if (e.t === 'trick') { g.table = null; g.passed = g.passed.map(function () { return false; }); acting = e.s; }
        else if (e.t === 'finish') { g.out.push(e.s); note = nm + ' về ' + ['nhất', 'nhì', 'ba', 'bét'][e.r - 1] + '!'; }
        else if (e.t === 'cong') { g.cong.push(e.s); note = nm + ' bị cóng'; }
        else if (e.t === 'rot') note = nm + ' thối ' + e.c.map(C.label).join(' ');
        else if (e.t === 'instant') { note = nm + ' tới trắng: ' + e.name + '!'; g.table = { type: 'single', cards: e.c, by: e.s }; }
        else if (e.t === 'draw') { acting = e.s; g.count[e.s]++; g.stock = Math.max(0, g.stock - 1); if (e.s === ctx.me) mine = (hand || mine).slice(); }
        else if (e.t === 'eat') {
          acting = e.s; g.count[e.s]++; g.eaten[e.s].push(e.c); g.disc[e.o] = C.without(g.disc[e.o], [e.c]); g.last = null;
          if (e.s === ctx.me) mine = (hand || mine).slice();
          note = nm + ' ăn ' + C.label(e.c) + ' của ' + esc(ctx.name(e.o)) + ' (+' + e.v + ')';
        } else if (e.t === 'discard') { acting = e.s; g.count[e.s]--; g.disc[e.s].push(e.c); g.last = { c: e.c, s: e.s }; g.done[e.s]++; if (e.s === ctx.me) mine = C.without(mine, [e.c]); }
        else if (e.t === 'lay') { acting = e.s; g.down[e.s] = e.m; const k = [].concat.apply([], e.m); g.count[e.s] -= k.length; if (e.s === ctx.me) mine = C.without(mine, k); note = nm + (e.mom ? ' móm' : ' hạ phỏm'); }
        else if (e.t === 'send') { (g.down[e.o] || []).some(function (m) { if (!PH.melds(m.concat(e.c)).some(function (x) { return x.length === m.length + 1; })) return false; m.push(e.c); m.sort(PH.order); return true; }); g.count[e.s]--; if (e.s === ctx.me) mine = C.without(mine, [e.c]); note = nm + ' gửi ' + C.label(e.c); }
        else if (e.t === 'u') note = nm + ' ' + esc(e.name.toLowerCase()) + '!' + (e.pay >= 0 ? ' ' + esc(ctx.name(e.pay)) + ' phải đền.' : '');
        draw();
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
