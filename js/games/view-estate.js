// Bàn chơi Cờ tỷ phú xuyên Việt (trang Trò chơi): hàng người chơi, sân khấu 3D (board3d.js), khung hỏi đáp, thẻ đất, đổi đất. Luật ở estate.js.
window.VST = window.VST || {};
(function () {
  const ES = VST.estate, B = ES.BOARD, G = ES.GROUPS;
  const esc = function (s) { return VST.escapeHtml(s); };
  const money = function (v) { return Math.round(v).toLocaleString('vi-VN'); };
  const FAST = 'vst.games.fast.v1';
  const HNAME = ['Đất trống', '1 nhà', '2 nhà', '3 nhà', '4 nhà', 'Khách sạn'];
  const ICON = {
    house: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12 12 4l9 8M6 10v10h12V10"/></svg>',
    swap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h9"/></svg>',
    fast: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 6 7 6-7 6zM13 6l7 6-7 6z"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  };
  const TIP = {
    start: 'Đi qua hoặc dừng ở đây nhận ' + ES.SALARY + '.', isle: 'Ghé thăm thì không sao. Bị ra đảo thì phải đổ được mặt 1 hoặc 6 mới về; hoặc trả ' + ES.FINE + ' thuê thuyền, hoặc dùng thẻ Thuyền về. Quá 3 lượt thì phải trả tiền thuyền.',
    rest: 'Thuế và tiền phạt gom vào hũ ở đây. Ai dừng đúng ô này thì được cả hũ.', goisle: 'Dừng ở đây là bị đưa thẳng ra Đảo hoang, không nhận tiền qua Bắt đầu.',
    chance: 'Rút một thẻ Cơ hội.', luck: 'Rút một thẻ Khí vận.', tax: 'Nộp tiền vào hũ ở quán trà đá.',
  };
  const colorOf = function (i) { const b = B[i]; return b.k === 'land' ? G[b.g].color : b.k === 'go' ? '#4b5a6b' : '#1f8f8a'; };
  const names = function (l) { return l.map(function (i) { return B[i].name; }).join(', '); };

  function describe(e, name) {
    const n = e.s != null && e.s >= 0 ? '<b>' + esc(name(e.s)) + '</b> ' : '', at = e.i != null ? B[e.i].name : '';
    switch (e.t) {
      case 'dice': return n + 'đổ ' + e.d[0] + ' + ' + e.d[1];
      case 'move': return n + (e.k < 0 ? 'lùi về ' : 'tới ') + '<b>' + B[e.to].name + '</b>';
      case 'cash': return n + 'nhận ' + money(e.v) + (e.w ? ' · ' + esc(e.w) : '');
      case 'pot': return n + 'được cả hũ trà đá: ' + money(e.v);
      case 'pay': return n + 'trả ' + money(e.v) + (e.o >= 0 ? ' cho <b>' + esc(name(e.o)) + '</b>' : '') + (e.w ? ' · ' + esc(e.w) : '');
      case 'buy': return n + 'mua <b>' + at + '</b> giá ' + money(e.v);
      case 'build': return n + (e.h === 5 ? 'dựng khách sạn ở <b>' : 'xây nhà thứ ' + e.h + ' ở <b>') + at + '</b>';
      case 'raze': return n + 'bán bớt nhà ở ' + at + ', thu ' + money(e.v);
      case 'mort': return n + 'cầm cố ' + at + ', nhận ' + money(e.v);
      case 'lift': return n + 'chuộc lại ' + at + ', trả ' + money(e.v);
      case 'card': return n + 'rút thẻ ' + (e.c === 'chance' ? 'Cơ hội' : 'Khí vận') + ': ' + esc(ES.CARDS[e.c][e.id].s);
      case 'jail': return n + 'bị đưa ra Đảo hoang' + (e.w ? ' · ' + esc(e.w) : '');
      case 'stay': return n + 'chưa đổ được 1 hoặc 6, ở lại đảo' + (e.l ? ' (còn ' + e.l + ' lần thử)' : '');
      case 'free': return n + (e.w === 'dice' ? 'đổ ra 1 hoặc 6, được về đất liền!' : e.w === 'key' ? 'dùng thẻ Thuyền về, rời đảo' : 'thuê thuyền về đất liền');
      case 'owe': return n + 'thiếu tiền trả ' + money(e.v);
      case 'auc': return 'Đấu giá <b>' + at + '</b>, từ ' + money(e.v);
      case 'bid': return n + 'trả ' + money(e.v) + ' cho ' + at;
      case 'fold': return n + 'thôi đấu giá';
      case 'won': return n + 'thắng đấu giá <b>' + at + '</b>';
      case 'unsold': return 'Không ai mua ' + at;
      case 'ask': return n + 'muốn đổi với <b>' + esc(name(e.o)) + '</b>: đưa ' + side(e.gl, e.gc) + ', lấy ' + side(e.wl, e.wc);
      case 'deal2': return n + (e.y ? 'đồng ý đổi với <b>' + esc(name(e.o)) + '</b>' : 'từ chối đổi đất');
      case 'dead': return n + 'phá sản' + (e.o >= 0 ? ', tài sản về tay <b>' + esc(name(e.o)) + '</b>' : '');
      case 'again': return n + 'đổ đôi, được đi tiếp';
      default: return '';
    }
  }
  const side = function (l, c) { return [l.length ? names(l) : '', c ? money(c) : ''].filter(Boolean).join(' và ') || 'không gì'; };

  function EstateTable(root, ctx) {
    let g = null, busy = false, sending = false, acting = -1, note = '', log = [], open = -1, sheet = '', board = null, gone = false, cardT = 0;
    let trade = null, fast = false, askBust = false;
    try { fast = localStorage.getItem(FAST) === '1'; } catch (e) { /* mặc định */ }
    root.innerHTML = '<div class="cp"><div class="cp-players"></div><div class="cp-stage"><div class="cp-3d"><p class="cp-load">Đang dựng bàn cờ…</p></div>' +
      '<div class="cp-pill"></div><div class="cp-tools"><button type="button" data-k="fast" aria-pressed="false" title="Máy đi nhanh gấp đôi">' + ICON.fast + '</button><button type="button" data-k="cam" title="Về toàn cảnh">' + ICON.eye + '</button></div><div class="cp-card" hidden></div></div>' +
      '<div class="cp-dock"><div class="cp-note" role="status"></div><div class="cp-acts ty-acts"></div><div class="cp-more"><button type="button" class="btn btn-sm" data-k="mine">' + ICON.house + 'Đất của bạn</button><button type="button" class="btn btn-sm" data-k="trade">' + ICON.swap + 'Đổi đất</button><button type="button" class="btn btn-sm cp-logbtn" data-k="log">' + ICON.list + 'Diễn biến</button></div><div class="cp-live"><ol class="cp-log" tabindex="0" aria-label="Diễn biến"></ol></div></div><div class="cp-sheet" hidden></div></div>';
    const q = function (s) { return root.querySelector(s); }, wrap = q('.cp');

    // Khung chơi vừa khít phần màn hình còn lại, không phải cuộn trang.
    function size() { if (gone) return; const top = wrap.getBoundingClientRect().top + (window.scrollY || 0), says = root.parentNode && root.parentNode.querySelector('.gm-says'); wrap.style.height = Math.max(520, window.innerHeight - top - 8 - (says ? 50 : 0)) + 'px'; if (board) board.resize(); }
    window.addEventListener('resize', size); size(); setTimeout(size, 60);

    VST.estateBoard(q('.cp-3d'), { onTile: tapTile, flat: ctx.flat, onLost: function () { ctx.toast('Bàn 3D bị ngắt, tải lại trang để dựng lại.'); } }).then(function (b) {
      if (gone) { b.destroy(); return; }
      board = b; const l = q('.cp-load'); if (l) l.remove();
      size(); if (g) paintBoard();
    });

    const my = function () { return ctx.me >= 0 && g && !g.over && !busy && !sending && g.who === ctx.me; };
    const alone = function () { return { mine: my(), turn: acting >= 0 ? acting : g.who }; };
    function paintBoard() { if (board && g) board.set(g, alone()); }

    function drawPlayers() {
      const cur = acting >= 0 ? acting : g.who, r = ctx.room(), el = q('.cp-players');
      el.dataset.n = g.n;
      el.innerHTML = g.cash.map(function (c, s) {
        const seat = r.seats[s] || {}, h = ES.holdings(g, s), full = [];
        const dots = G.map(function (x, k) { const n = h.filter(function (i) { return B[i].g === k; }).length; if (n && n === ES.GROUP[k].length) full.push(k); return n ? '<i style="--c:' + x.color + '" class="' + (n === ES.GROUP[k].length ? 'full' : '') + '">' + n + '</i>' : ''; }).join('');
        const go = h.filter(function (i) { return B[i].k === 'go'; }).length, say = ctx.sayOf ? ctx.sayOf(s) : '';
        return '<button type="button" class="cp-pl' + (cur === s ? ' on' : '') + (g.dead[s] ? ' dead' : '') + (seat.away ? ' away' : '') + '" data-p="' + s + '" data-who="' + s + '"><span class="gm-av">' + esc((seat.name || '?').replace(/^Máy /, '').charAt(0).toUpperCase()) + '</span>' +
          '<span class="cp-pn">' + esc(ctx.name(s)).replace(/^Máy /, '<i>Máy </i>') + '</span><b class="cp-money">' + (g.dead[s] ? 'Phá sản' : money(c)) + '</b><span class="cp-dots">' + dots + (go ? '<i style="--c:#4b5a6b">' + go + '</i>' : '') + (g.jail[s] ? '<em>Trên đảo</em>' : '') + (seat.away ? '<em>Máy đi thay</em>' : '') + '</span>' + say + '</button>';
      }).join('');
    }
    // Dòng mới nhất ở trên cùng. Khung có sẵn dưới các nút; màn quá hẹp mới ẩn đi và dùng nút Diễn biến.
    function logHtml() { return log.length ? log.slice(-80).reverse().map(function (x) { return '<li' + (x.s >= 0 ? ' data-p="' + x.s + '"' : '') + '>' + x.t + '</li>'; }).join('') : '<li>Chưa có gì xảy ra.</li>'; }
    function drawLog() {
      const el = q('.cp-live .cp-log'), top = el.scrollTop, was = el.scrollHeight;
      el.innerHTML = logHtml();
      el.scrollTop = top > 6 ? top + el.scrollHeight - was : 0; // đang đọc dòng cũ thì giữ nguyên chỗ
    }
    function drawPill() { q('.cp-pill').innerHTML = '<span>Vòng ' + g.round + (g.rounds ? '/' + g.rounds : '') + '</span>' + (g.pot ? '<span class="pot">Hũ trà đá ' + money(g.pot) + '</span>' : ''); q('[data-k="fast"]').setAttribute('aria-pressed', fast); }

    // ---------- Thẻ đất ----------
    function deed(i, extra) {
      const b = B[i], w = g.own[i];
      if (!b.price) return '<div class="cp-deed plain"><header style="--c:' + (b.k === 'chance' ? '#7c5cf0' : b.k === 'luck' ? '#12a594' : b.k === 'tax' ? '#c0392b' : b.k === 'rest' ? '#2d8a4e' : '#2f6fb3') + '"><b>' + b.name + '</b></header><p>' + (b.k === 'tax' ? 'Nộp ' + b.v + '. ' : '') + TIP[b.k] + (b.k === 'rest' ? ' Hũ đang có ' + money(g.pot) + '.' : '') + '</p></div>';
      const own = w ? w.p : -1, full = w && ES.fullGroup(g, i, w.p);
      let rows = '';
      if (b.k === 'land') rows = HNAME.map(function (n, h) { return '<tr class="' + (w && w.h === h && !w.m ? 'cur' : '') + '"><td>' + houses(h) + n + (h === 0 && full ? ' (đủ nhóm, gấp đôi)' : '') + '</td><td>' + money(ES.landRent(i, h, full)) + '</td></tr>'; }).join('');
      else if (b.k === 'go') rows = [1, 2, 3, 4].map(function (n) { return '<tr class="' + (w && !w.m && ES.countOf(g, i, w.p) === n ? 'cur' : '') + '"><td>Có ' + n + ' bến ga</td><td>' + ES.GO_RENT[n] + '</td></tr>'; }).join('');
      else rows = [1, 2].map(function (n) { return '<tr class="' + (w && !w.m && ES.countOf(g, i, w.p) === n ? 'cur' : '') + '"><td>Có ' + n + ' nhà máy</td><td>' + ES.POWER_X[n] + ' × số chấm</td></tr>'; }).join('');
      let acts = '';
      if (own === ctx.me && ctx.me >= 0) {
        const on = my() && !g.auc && !g.trade;
        acts = '<div class="cp-da">' + (b.k === 'land' ? act2('build', i, 'Xây ' + (w.h === 4 ? 'khách sạn' : 'nhà') + ' −' + ES.houseCost(i), on && !g.debts.length && g.phase !== 'buy') + (w.h ? act2('raze', i, 'Bán nhà +' + ES.houseCost(i) / 2, on) : '') : '') + (w.m ? act2('lift', i, 'Chuộc −' + ES.liftOf(i), on && !g.debts.length) : act2('mort', i, 'Cầm cố +' + ES.mortOf(i), on)) + '</div>' + (on && b.k === 'land' && ES.whyNot(g, ctx.me, 'build', i) ? '<p class="cp-why">' + ES.whyNot(g, ctx.me, 'build', i) + '</p>' : '');
      }
      return '<div class="cp-deed"><header style="--c:' + colorOf(i) + '"' + (b.g === 5 ? ' class="dark"' : '') + '><small>' + (b.k === 'land' ? G[b.g].name : b.k === 'go' ? 'Bến ga' : 'Nhà máy') + '</small><b>' + b.name + '</b></header>' +
        '<p class="cp-own">' + (own >= 0 ? '<span class="gm-av" data-p="' + own + '">' + esc((ctx.room().seats[own].name || '?').replace(/^Máy /, '').charAt(0).toUpperCase()) + '</span>' + (own === ctx.me ? 'Của bạn' : 'Của ' + esc(ctx.name(own))) + (w.m ? ', đang cầm cố nên không thu tiền' : '') : 'Chưa có chủ · giá <b>' + money(b.price) + '</b>') + '</p>' +
        '<table><tbody>' + rows + '</tbody></table>' + (b.k === 'land' ? '<p class="cp-why">Mỗi nhà ' + ES.houseCost(i) + ' · cầm cố được ' + ES.mortOf(i) + '</p>' : '') + acts + (extra || '') + '</div>';
    }
    const houses = function (h) { return '<span class="cp-hs">' + (h === 5 ? '<i class="hotel"></i>' : '<i></i>'.repeat(h)) + '</span>'; };
    const act2 = function (k, i, t, on) { return '<button type="button" class="btn btn-sm" data-m="' + k + '" data-i="' + i + '"' + (on && !ES.whyNot(g, ctx.me, k, i) ? '' : ' disabled') + '>' + t + '</button>'; };
    function tapTile(i) { if (!g) return; if (i < 0 || i === open) { closeCard(); return; } open = i; showCard(); }
    function showCard() { const el = q('.cp-card'); if (open < 0) { el.hidden = true; return; } el.className = 'cp-card'; el.hidden = false; el.innerHTML = '<button type="button" class="cp-x" data-k="close" aria-label="Đóng">×</button>' + deed(open); }
    function closeCard() { open = -1; clearTimeout(cardT); const el = q('.cp-card'); el.hidden = true; el.innerHTML = ''; }
    function flip(e, ms) { // thẻ Cơ hội / Khí vận lật lên
      const el = q('.cp-card'), c = ES.CARDS[e.c][e.id], v = c.cash ? (c.cash > 0 ? '+' : '−') + Math.abs(c.cash) : c.each ? (c.each > 0 ? '+' : '−') + Math.abs(c.each) + ' mỗi người' : '';
      open = -1; el.hidden = false; el.className = 'cp-card flip ' + e.c;
      el.innerHTML = '<div class="cp-luck"><small>' + (e.c === 'chance' ? 'Cơ hội' : 'Khí vận') + ' · ' + esc(ctx.name(e.s)) + '</small><strong>' + (e.c === 'chance' ? '?' : '★') + '</strong><p>' + esc(c.s) + '</p>' + (v ? '<b>' + v + '</b>' : '') + '</div>';
      clearTimeout(cardT); cardT = setTimeout(function () { if (el.classList.contains('flip')) closeCard(); }, ms);
    }

    // ---------- Khung hỏi đáp ----------
    const btn = function (k, t, cls, off, v) { return '<button type="button" class="btn ' + (cls || '') + '" data-a="' + k + '"' + (v != null ? ' data-v="' + v + '"' : '') + (off ? ' disabled' : '') + '>' + t + '</button>'; };
    function drawDock() {
      let t = note, h = '';
      const me = ctx.me, on = my(), cash = me >= 0 ? g.cash[me] : 0;
      if (on) {
        if (g.debts.length) {
          const d = g.debts[0];
          t = 'Bạn cần trả <b>' + money(d.v) + '</b>' + (d.to >= 0 ? ' cho ' + esc(ctx.name(d.to)) : '') + ', còn thiếu <b class="down">' + money(d.v - cash) + '</b>. Bán nhà hoặc cầm cố đất để có tiền.';
          h = btn('auto', 'Tự bán giúp tôi', 'btn-primary') + '<button type="button" class="btn" data-k="mine">Tự chọn</button>' + btn('bust', askBust ? 'Phá sản thật?' : 'Phá sản');
        } else if (g.trade) {
          const x = g.trade;
          t = '<b>' + esc(ctx.name(x.f)) + '</b> muốn đổi với bạn' + swapHtml(x.gl, x.gc, x.wl, x.wc, 'Bạn nhận', 'Bạn đưa');
          h = btn('yes', 'Đồng ý', 'btn-primary', !!ES.tradeErr(g, x)) + btn('no', 'Từ chối');
        } else if (g.auc) {
          const a = g.auc, from = a.bid || a.min - 10;
          t = 'Đấu giá ' + tag(a.i) + ' ' + (a.bid ? 'đang <b>' + money(a.bid) + '</b> của ' + esc(ctx.name(a.by)) : 'từ <b>' + money(a.min) + '</b>') + '<br><small>Giá gốc ' + money(B[a.i].price) + ', bạn có ' + money(cash) + '</small>';
          h = [10, 50, 100].map(function (d, k) { return btn('bid', 'Trả ' + money(from + d), k ? '' : 'btn-primary', from + d > cash, from + d); }).join('') + btn('pass', 'Thôi');
        } else if (g.phase === 'buy') {
          const f = g.offer, own = ES.countOf(g, f.i, me), all = ES.mates(f.i).length;
          t = 'Mua ' + tag(f.i) + '?<br><small>Khách trả ' + (B[f.i].k === 'land' ? money(ES.landRent(f.i, 0)) + ', khách sạn ' + money(ES.landRent(f.i, 5)) : B[f.i].k === 'go' ? ES.GO_RENT[own + 1] : ES.POWER_X[own + 1] + ' × số chấm') + ' · nhóm này bạn có ' + own + '/' + all + '</small>' + (cash < f.v ? '<br><small class="down">Chưa đủ tiền: cầm cố bớt đất hoặc để đấu giá.</small>' : '');
          h = btn('buy', 'Mua ' + money(f.v), 'btn-primary', cash < f.v) + btn('skip', 'Để đấu giá');
        } else if (g.phase === 'end') {
          t = 'Bạn có thể xây nhà hoặc chuộc đất trước khi hết lượt.';
          h = btn('end', 'Xong lượt', 'btn-primary') + quick();
        } else if (g.jail[me]) {
          t = 'Bạn đang ở <b>Đảo hoang</b>. Đổ ra mặt <b>1</b> hoặc <b>6</b> thì được về.<br><small>Lần thử ' + g.jail[me] + '/3</small>';
          h = btn('roll', 'Đổ xúc xắc', 'btn-primary cp-roll') + btn('bail', 'Thuê thuyền ' + ES.FINE, '', cash < ES.FINE) + (g.keys[me] ? btn('key', 'Dùng thẻ Thuyền về') : '');
        } else {
          t = (note && note !== 'x' ? '<small>' + note + '</small><br>' : '') + 'Đến lượt bạn.';
          h = btn('roll', 'Đổ xúc xắc', 'btn-primary cp-roll') + quick();
        }
      } else if (g.over) h = '';
      else if (!t) { const w = g.who; t = w >= 0 ? 'Đến lượt ' + esc(ctx.name(w)) + '.' : ''; }
      q('.cp-note').innerHTML = '<div>' + t + '</div>'; q('.cp-acts').innerHTML = h;
      q('.cp-more').hidden = ctx.me < 0;
      q('[data-k="trade"]').disabled = !(on && !g.debts.length && !g.trade && !g.auc && g.phase !== 'buy' && g.tn < ES.MAX_TRADE);
    }
    const tag = function (i) { return '<button type="button" class="cp-tag" data-tile="' + i + '" style="--c:' + colorOf(i) + '">' + B[i].name + '</button>'; };
    const swapHtml = function (a, ac, b, bc, x, y) { const f = function (l, c) { return l.map(tag).join('') + (c ? '<b class="cp-c">' + money(c) + '</b>' : '') || '<span>không gì</span>'; }; return '<div class="cp-swap"><div><small>' + x + '</small>' + f(a, ac) + '</div><div><small>' + y + '</small>' + f(b, bc) + '</div></div>'; };
    // Nút xây nhanh: ô thấp nhất của nhóm đủ màu.
    function quick() {
      const c = ES.holdings(g, ctx.me).filter(function (i) { return !ES.whyNot(g, ctx.me, 'build', i); }), seen = {};
      return c.filter(function (i) { const k = B[i].g; if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 2).map(function (i) { return '<button type="button" class="btn cp-build" data-m="build" data-i="' + i + '" style="--c:' + colorOf(i) + '">+ ' + (g.own[i].h === 4 ? 'Khách sạn' : 'Nhà') + ' ' + B[i].name + ' ' + ES.houseCost(i) + '</button>'; }).join('');
    }

    // ---------- Bảng trượt: đất của bạn, đổi đất, diễn biến ----------
    function drawSheet() {
      const el = q('.cp-sheet');
      el.hidden = !sheet;
      if (!sheet) { el.innerHTML = ''; return; }
      const keep = el.firstChild && el.dataset.s === sheet ? el.querySelector('.cp-sb').scrollTop : 0;
      let t = '', h = '';
      if (sheet === 'log') { t = 'Diễn biến'; h = '<ol class="cp-log">' + logHtml() + '</ol>'; }
      if (sheet.indexOf('own') === 0) {
        const s = +sheet.slice(3), list = ES.holdings(g, s);
        t = s === ctx.me ? 'Đất của bạn' : 'Đất của ' + esc(ctx.name(s));
        h = '<p class="cp-sum">Tiền <b>' + money(g.cash[s]) + '</b> · tổng tài sản <b>' + money(ES.assets(g, s)) + '</b>' + (g.keys[s] ? ' · ' + g.keys[s] + ' thẻ Thuyền về' : '') + '</p>' + (list.length ? '<div class="cp-own-list">' + list.map(function (i) {
          const w = g.own[i], full = ES.fullGroup(g, i, s);
          return '<div class="cp-ol" style="--c:' + colorOf(i) + '"><button type="button" class="cp-on" data-tile="' + i + '"><b>' + B[i].name + '</b><small>' + (w.m ? 'đang cầm cố' : houses(w.h) + (B[i].k === 'power' ? ES.POWER_X[ES.countOf(g, i, s)] + ' × số chấm' : 'thu ' + money(ES.rentOf(g, i)))) + (full ? ' · đủ nhóm' : B[i].k === 'land' ? ' · ' + ES.countOf(g, i, s) + '/' + ES.mates(i).length : '') + '</small></button>' + (s === ctx.me ? '<span>' + (full ? act2('build', i, '+' + (w.h === 4 ? 'KS' : 'Nhà') + ' ' + ES.houseCost(i), canManage(true)) : '') + (w.h ? act2('raze', i, 'Bán nhà', canManage()) : '') + (w.h ? '' : w.m ? act2('lift', i, 'Chuộc ' + ES.liftOf(i), canManage(true)) : act2('mort', i, 'Cầm ' + ES.mortOf(i), canManage())) + '</span>' : '') + '</div>';
        }).join('') + '</div>' : '<p class="state-msg is-empty">Chưa có ô nào.</p>');
      }
      if (sheet === 'trade') {
        t = 'Đề nghị đổi đất';
        const others = g.cash.map(function (_, s) { return s; }).filter(function (s) { return s !== ctx.me && !g.dead[s]; });
        if (!trade || others.indexOf(trade.t) < 0) trade = { t: others[0], gl: [], wl: [], gc: 0, wc: 0 };
        const pick = function (s, l, k) { const c = ES.holdings(g, s).filter(function (i) { return !ES.built(g, i); }); return c.length ? c.map(function (i) { return '<button type="button" class="cp-tag' + (l.indexOf(i) >= 0 ? ' sel' : '') + '" data-pick="' + k + '" data-i="' + i + '" style="--c:' + colorOf(i) + '">' + B[i].name + (g.own[i].m ? ' (cầm)' : '') + '</button>'; }).join('') : '<small>Không có ô nào đổi được.</small>'; };
        const cash = function (k, s) { return '<div class="cp-cash"><small>Thêm tiền</small><button type="button" class="btn btn-sm" data-cash="' + k + '" data-d="-50">−50</button><output>' + money(trade[k]) + '</output><button type="button" class="btn btn-sm" data-cash="' + k + '" data-d="10">+10</button><button type="button" class="btn btn-sm" data-cash="' + k + '" data-d="50"' + (trade[k] >= g.cash[s] ? ' disabled' : '') + '>+50</button><button type="button" class="btn btn-sm" data-cash="' + k + '" data-d="200">+200</button></div>'; };
        const why = ES.tradeErr(g, { f: ctx.me, t: trade.t, gl: trade.gl, gc: trade.gc, wl: trade.wl, wc: trade.wc });
        h = '<div class="seg gm-seg cp-with">' + others.map(function (s) { return '<button type="button" data-with="' + s + '" class="' + (s === trade.t ? 'active' : '') + '">' + esc(ctx.name(s)) + '</button>'; }).join('') + '</div><div class="cp-two"><section><h3>Bạn đưa</h3><div>' + pick(ctx.me, trade.gl, 'gl') + '</div>' + cash('gc', ctx.me) + '</section><section><h3>Bạn lấy</h3><div>' + pick(trade.t, trade.wl, 'wl') + '</div>' + cash('wc', trade.t) + '</section></div>' +
          '<p class="cp-why">' + (why || 'Mỗi lượt đề nghị được ' + ES.MAX_TRADE + ' lần, còn ' + (ES.MAX_TRADE - g.tn) + '.') + '</p><button type="button" class="btn btn-primary" data-a="trade"' + (why || !my() ? ' disabled' : '') + '>Gửi lời đề nghị</button>';
      }
      el.dataset.s = sheet;
      el.innerHTML = '<div class="cp-sp"><header><b>' + t + '</b><button type="button" class="cp-x" data-k="shut" aria-label="Đóng">×</button></header><div class="cp-sb">' + h + '</div></div>';
      el.querySelector('.cp-sb').scrollTop = keep;
    }
    const canManage = function (pay) { return my() && !g.trade && !g.auc && !(pay && g.debts.length); };
    function draw() { drawPlayers(); drawPill(); drawDock(); if (open >= 0) showCard(); if (sheet && sheet !== 'trade' || sheet === 'trade' && !busy) drawSheet(); }

    async function send(mv) {
      if (busy || sending) return;
      sending = true; askBust = false; drawDock();
      const r = await ctx.send(mv);
      if (r && r.gone) return;
      sending = false;
      if (!r || r.err || !busy) { draw(); paintBoard(); }
    }
    root.addEventListener('click', function (e) {
      const t = e.target, f = function (s) { return t.closest(s); };
      let b;
      if (!g) return;
      if ((b = f('[data-m]'))) { send({ k: b.dataset.m, i: +b.dataset.i }); return; }
      if ((b = f('[data-pick]'))) { const l = trade[b.dataset.pick], i = +b.dataset.i, k = l.indexOf(i); if (k >= 0) l.splice(k, 1); else l.push(i); drawSheet(); return; }
      if ((b = f('[data-cash]'))) { const k = b.dataset.cash, s = k === 'gc' ? ctx.me : trade.t; trade[k] = Math.max(0, Math.min(g.cash[s], trade[k] + +b.dataset.d)); if (trade[k]) trade[k === 'gc' ? 'wc' : 'gc'] = 0; drawSheet(); return; }
      if ((b = f('[data-with]'))) { trade = { t: +b.dataset.with, gl: trade.gl, wl: [], gc: trade.gc, wc: 0 }; drawSheet(); return; }
      if ((b = f('[data-tile]'))) { const i = +b.dataset.tile; sheet = ''; drawSheet(); open = i; showCard(); if (board) board.focusTile(i); return; }
      if ((b = f('[data-who]'))) { sheet = sheet === 'own' + b.dataset.who ? '' : 'own' + b.dataset.who; drawSheet(); return; }
      if ((b = f('[data-a]'))) {
        const k = b.dataset.a;
        if (k === 'bust' && !askBust) { askBust = true; drawDock(); return; }
        if (k === 'trade') { const x = trade; sheet = ''; trade = null; drawSheet(); send({ k: 'trade', t: x.t, gl: x.gl, gc: x.gc, wl: x.wl, wc: x.wc }); return; }
        closeCard(); send(k === 'bid' ? { k: k, v: +b.dataset.v } : { k: k }); return;
      }
      if ((b = f('[data-k]'))) {
        const k = b.dataset.k;
        if (k === 'close') closeCard();
        else if (k === 'shut') { sheet = ''; drawSheet(); } else if (k === 'cam') { if (board) board.reset(); } else if (k === 'fast') { fast = !fast; try { localStorage.setItem(FAST, fast ? '1' : '0'); } catch (x) { /* chỉ không nhớ */ } drawPill(); ctx.toast(fast ? 'Máy đi nhanh gấp đôi.' : 'Tốc độ thường.'); } else { const n = k === 'mine' ? 'own' + ctx.me : k; sheet = sheet === n ? '' : n; if (sheet) closeCard(); drawSheet(); }
        return;
      }
      if (t.classList.contains('cp-sheet')) { sheet = ''; drawSheet(); }
    });

    return {
      sync: function (view) {
        g = JSON.parse(JSON.stringify(view)); busy = false; acting = -1;
        if (!log.length) { (ctx.room().view.ev || []).forEach(function (e) { const t = /^(deal|dice)$/.test(e.t) ? '' : describe(e, ctx.name); if (t) log.push({ t: t, s: e.s }); }); drawLog(); } // vào lại ván dở
        if (g.who === ctx.me && g.phase === 'buy' && !g.auc && !g.trade && open < 0) { /* thẻ đất đang hỏi mua nằm trong khung dưới, không che bàn */ }
        draw(); paintBoard(); if (board && !my()) board.home(); else if (board && g.phase === 'roll') board.home();
      },
      event: function (e, _h, ms) {
        if (!g) return;
        busy = true; ms = ms || 600;
        if (e.t === 'deal') { log = []; drawLog(); note = ''; sheet = ''; closeCard(); draw(); return; }
        if (e.s != null && e.s >= 0) acting = e.s;
        ES.apply(g, e);
        if (e.t === 'auc') g.auc = { i: e.i, bid: 0, min: e.v, by: -1, in: e.in };
        if (e.t === 'bid' && g.auc) { g.auc.bid = e.v; g.auc.by = e.s; }
        if (e.t === 'won' || e.t === 'unsold') g.auc = null;
        const t = describe(e, ctx.name);
        if (t) { note = t; if (e.t !== 'dice') { log.push({ t: t, s: e.s }); if (log.length > 120) log.shift(); drawLog(); } }
        if (e.t === 'round') { drawPill(); return; }
        if (e.t === 'card') flip(e, ms);
        draw();
        if (board) board.play(e, g, ms);
      },
      reset: function (view) {
        const n = view.n, z = function (v) { return Array.from({ length: n }, function () { return v; }); };
        g = Object.assign(JSON.parse(JSON.stringify(view)), { cash: z(ES.START), pos: z(0), jail: z(0), keys: z(0), dead: z(false), own: {}, offer: null, auc: null, trade: null, debts: [], dice: null, pot: 0, round: 1, over: false, turn: view.first, who: view.first, phase: '' });
        busy = true; draw(); if (board) { board.reset(); paintBoard(); }
      },
      redraw: function () { if (g) drawPlayers(); },
      pace: function () { return fast ? 0.5 : 1; },
      reveal: function () { return ''; },
      detail: function (i, view) { return view.dead[i] ? 'phá sản' : 'tổng tài sản ' + money(view.assets[i]); },
      destroy: function () { gone = true; window.removeEventListener('resize', size); clearTimeout(cardT); if (board) board.destroy(); board = null; },
      board: function () { return board; },
    };
  }
  VST.EstateTable = EstateTable;
  VST.estateDescribe = describe;
})();
