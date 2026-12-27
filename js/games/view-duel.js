// Bàn chơi của Cờ vua, Cờ tướng, Cờ vây trên trang Trò chơi: bàn 3D hoặc phẳng, chạm / kéo quân, nước đi được, đồng hồ, quân bị bắt, biên bản, xem lại từng nước, âm thanh.
window.VST = window.VST || {};
(function () {
  const A = VST.duelArt, PREF = 'vst.games.duel.v1';
  const esc = function (s) { return VST.escapeHtml(s == null ? '' : s); };
  const ENG = { cv: VST.chess, ct: VST.xiangqi, vy: VST.go };
  const pref = { view: {}, sound: true, viet: false };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (e) { /* dùng mặc định */ }
  const keep = function () { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch (e) { /* chỉ không nhớ lần sau */ } };
  const WHY = { mate: 'chiếu hết', stale: 'hết nước đi mà không bị chiếu', poor: 'không còn đủ quân để chiếu hết', fifty: '50 nước không bắt quân, không đi tốt', three: 'thế cờ lặp lại ba lần', nomove: 'hết nước đi', perp: 'chiếu dai', sixty: '60 nước không bắt quân', resign: 'xin thua', time: 'hết giờ', timedraw: 'hết giờ nhưng bên kia không đủ quân chiếu hết', agree: 'hai bên đồng ý hòa', score: 'tính điểm' };
  const num = function (x) { return String(x).replace('.', ','); };
  const clockText = function (ms) { const s = Math.max(0, ms) / 1000; return s < 10 ? s.toFixed(1).replace('.', ',') : Math.floor(Math.ceil(s) / 60) + ':' + String(Math.ceil(s) % 60).padStart(2, '0'); };
  const SVG = {
    undo: '<path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -3)"/>', hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c1 1 1 1.500 1 2.500h6c0-1 0-1.500 1-2.500A6 6 0 0 0 12 3z"/>', flag: '<path d="M5 21V4M5 5h12l-3 4 3 4H5"/>', hand: '<path d="M3 12l4-4 4 2 3-2 4 4-5 6-3-1-2 1zM18 12l3-1M3 12l-1-1"/>',
    pass: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M13 9l3 3-3 3"/>', cube: '<path d="M12 3 4 7.500v9L12 21l8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', flat: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>', on: '<path d="M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>', off: '<path d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4"/>', han: '<path d="M5 6h14M12 3v3M7 10h10l-5 5zM12 15v6M8 19h8"/>',
    first: '<path d="M6 5v14M18 5l-8 7 8 7"/>', prev: '<path d="M15 5l-8 7 8 7"/>', next: '<path d="M9 5l8 7-8 7"/>', last: '<path d="M18 5v14M6 5l8 7-8 7"/>',
  };
  const ic = function (k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + SVG[k] + '</svg>'; };

  // ---------- Âm thanh tự tổng hợp ----------
  let ac = null;
  function tone(f, t0, d, v, type) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(Math.max(30, f * 0.72), t0 + d); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + d + 0.02); }
  function knock(f, q, v, t0) { const n = Math.floor(ac.sampleRate * 0.09), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 9); const s = ac.createBufferSource(), k = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; k.type = 'bandpass'; k.frequency.value = f; k.Q.value = q; g.gain.value = v; s.connect(k).connect(g).connect(ac.destination); s.start(t0); }
  function sound(k, game) {
    if (!pref.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime + 0.005;
      if (k === 'move' || k === 'take') { const go = game === 'vy'; knock(go ? 2600 : game === 'ct' ? 900 : 1300, go ? 5 : 2.2, go ? 1.3 : 1.7, t); tone(go ? 900 : game === 'ct' ? 170 : 240, t, go ? 0.05 : 0.1, go ? 0.12 : 0.3); if (k === 'take') { knock(go ? 3200 : 700, 3, 1.1, t + 0.07); tone(go ? 1200 : 130, t + 0.07, 0.09, 0.2); } }
      else if (k === 'check') { tone(660, t + 0.06, 0.12, 0.13, 'triangle'); tone(880, t + 0.17, 0.18, 0.13, 'triangle'); }
      else if (k === 'win') [523, 659, 784, 1047].forEach(function (f, i) { tone(f * 1.1, t + i * 0.12, 0.35, 0.12, 'triangle'); });
      else if (k === 'lose') [440, 370, 294].forEach(function (f, i) { tone(f, t + i * 0.18, 0.4, 0.12, 'triangle'); });
      else if (k === 'draw') [440, 440].forEach(function (f, i) { tone(f, t + i * 0.2, 0.3, 0.1, 'triangle'); });
      else if (k === 'low') tone(1000, t, 0.05, 0.08, 'square');
    } catch (e) { /* máy không phát được: chơi không tiếng */ }
  }

  // ---------- Danh sách quân theo từng nước ----------
  // Mỗi khung: { p: [{ id, t, c, x, y }], cap: [quân bị bắt của bên 0, bên 1], from, to, chk }. Quân giữ nguyên id để vẽ chuyển động.
  function Track(game, o) {
    const E = ENG[game], N = game === 'vy' ? o.bo : 0;
    const X = game === 'cv' ? function (s) { return [s & 15, 7 - (s >> 4)]; } : function (s) { return [(s & 15) - 3, 12 - (s >> 4)]; };
    let moves = [], snaps = [], pos = null, names = [];
    function first() {
      pos = E.position({ o: o, moves: [] });
      const p = [];
      if (game === 'cv') for (let s = 0; s < 128; s++) { if (!(s & 0x88) && pos.b[s]) p.push({ id: s, t: pos.b[s] & 7, c: pos.b[s] >> 3, x: X(s)[0], y: X(s)[1] }); }
      else if (game === 'ct') VST.xiangqi.SQ.forEach(function (s) { if (pos.b[s]) p.push({ id: s, t: pos.b[s] & 7, c: pos.b[s] >> 3, x: X(s)[0], y: X(s)[1] }); });
      snaps = [{ p: p, cap: [[], []], from: null, to: null, chk: null }]; moves = []; names = [];
    }
    function push(m) {
      const a = snaps[snaps.length - 1], s = { p: null, cap: [a.cap[0].slice(), a.cap[1].slice()], from: null, to: null, chk: null };
      names.push(E.kit.notate(pos, m));
      if (game === 'vy') {
        const c = pos.side; E.kit.play(pos, m);
        s.p = a.p.filter(function (q) { return pos.bd.b[pos.at(q.y * N + q.x)]; });
        if (s.p.length < a.p.length) s.cap[1 - c] = s.cap[1 - c].concat(new Array(a.p.length - s.p.length).fill(1));
        if (m < N * N) { s.p.push({ id: moves.length + 1, t: 1, c: c, x: m % N, y: m / N | 0 }); s.to = [m % N, m / N | 0]; } else s.pass = c;
      } else {
        const f = game === 'cv' ? m & 127 : m & 255, t = game === 'cv' ? m >> 7 & 127 : m >> 8, A1 = X(f), B1 = X(t), fl = game === 'cv' ? m >> 17 : 0, side = pos.side;
        const dead = fl === 1 ? [B1[0], A1[1]] : B1;
        s.p = a.p.filter(function (q) { const hit = q.c !== side && q.x === dead[0] && q.y === dead[1]; if (hit) s.cap[q.c].push(q.t); return !hit; }).map(function (q) {
          if (q.x === A1[0] && q.y === A1[1]) return Object.assign({}, q, { x: B1[0], y: B1[1], t: game === 'cv' && m >> 14 & 7 || q.t });
          if (fl === 2 && q.y === A1[1] && q.c === side && q.t === 4 && q.x === (B1[0] > A1[0] ? 7 : 0)) return Object.assign({}, q, { x: B1[0] > A1[0] ? 5 : 3 });
          return q;
        });
        s.from = A1; s.to = B1;
        E.kit.play(pos, m);
        if (pos.inCheck()) s.chk = X(pos.kq[pos.side]);
      }
      moves.push(m); snaps.push(s);
    }
    first();
    return {
      set: function (L) {
        let k = 0;
        while (k < moves.length && k < L.length && moves[k] === L[k]) k++;
        if (k < moves.length) { if (k) { const keepM = L.slice(0, k); first(); keepM.forEach(push); } else first(); }
        for (; k < L.length; k++) push(L[k]);
      },
      at: function (i) { return snaps[i]; }, names: function () { return names; }, pos: function () { return pos; }, len: function () { return moves.length; }, X: X,
    };
  }

  // Ảnh nhỏ của một quân (khay quân bị bắt, chọn quân phong cấp).
  const icons = {};
  function icon(game, t, c) {
    const k = game + t + c + (pref.viet ? 'v' : '');
    if (icons[k]) return icons[k];
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = 72;
    const sp = game === 'cv' && VST.duel3d.chessSprites();
    if (sp) x.drawImage(sp[t + 8 * c], 0, 0, 72, 72);
    else { const g = document.createElement('canvas'), f = A.flat(g, game, 9, { viet: pref.viet }); f.piece(cv, t, c); }
    return (icons[k] = cv.toDataURL());
  }

  function DuelTable(root, ctx) {
    const game = ctx.game, E = ENG[game], room = ctx.room(), o = room.view.g.o, N = game === 'vy' ? o.bo : 0, G = A.spec(game, N);
    const track = Track(game, o);
    let g = null, seat = Math.max(0, ctx.me), flip = false, look = -1, sel = null, legal = [], drag = null, ghost = null, hint = null, pending = null, busy = false, dead = false, asked = '';
    let R = null, items = new Map(), raf = 0, W = 0, H = 0, lastLen = -1, lastOver = false, checkT = 0, lowAt = 0, cellPx = 40;
    root.innerHTML = '<div class="du" data-g="' + game + '"><div class="du-main"><div class="du-who" data-w="0"></div><div class="du-board"><canvas tabindex="0" aria-label="Bàn ' + esc(E.name.toLowerCase()) + '"></canvas><div class="du-pop" hidden></div><div class="du-call" hidden></div></div><div class="du-who" data-w="1"></div></div>' +
      '<div class="du-side"><p class="du-msg" role="status"></p><div class="du-ask" hidden></div><div class="du-acts"></div><div class="du-log"><div class="du-nav"><button type="button" data-n="first" aria-label="Về đầu ván">' + ic('first') + '</button><button type="button" data-n="prev" aria-label="Nước trước">' + ic('prev') + '</button><button type="button" data-n="next" aria-label="Nước sau">' + ic('next') + '</button><button type="button" data-n="last" aria-label="Về hiện tại">' + ic('last') + '</button></div><ol></ol></div><div class="du-set"></div></div></div>';
    const q = function (s) { return root.querySelector(s); }, box = q('.du'), hold = q('.du-board');
    let canvas = q('canvas');

    // ---------- Bộ vẽ ----------
    const narrow = function () { return root.clientWidth < 600; };
    const mode = function () { return pref.view[game] || (N > 13 && narrow() ? 'flat' : '3d'); };
    function build() {
      if (R) R.destroy();
      const c = document.createElement('canvas'); c.tabIndex = 0; c.setAttribute('aria-label', canvas.getAttribute('aria-label')); canvas.replaceWith(c); canvas = c; wire();
      R = mode() === '3d' ? VST.duel3d.create(canvas, game, N, { viet: pref.viet }) : null;
      if (!R) R = A.flat(canvas, game, N, { viet: pref.viet, sprites: game === 'cv' ? VST.duel3d.chessSprites() : null });
      R.set('flip', flip); W = 0; size(); settings();
    }
    // Chọn cách xếp (bàn trên, bảng dưới / bàn trái, bảng phải) và độ nghiêng sao cho bàn to nhất mà không phải cuộn.
    function size() {
      if (dead || !R) return;
      const w = root.clientWidth, top = root.getBoundingClientRect().top + window.scrollY, h = Math.max(420, window.innerHeight) - Math.min(top, 130) - 8;
      if (!w) return;
      const three = R.kind === '3d', tilts = three ? (game === 'cv' ? [62, 58, 54, 50, 46] : [76, 72, 68, 64, 60, 56, 52]) : [90];
      const best = function (bw, bh) { let b = null; tilts.forEach(function (t) { if (three) R.set('tilt', t); const r = R.ratio(), x = Math.min(bw, bh / r); if (!b || x > b.w * 1.03) b = { w: x, r: r, t: t }; }); return b; };
      const a = best(w, h - 96 - 142), b = w > 640 ? best(w - 288, h - 96) : null, side = b && b.w >= a.w * 0.96, z = side ? b : a;
      if (three) R.set('tilt', z.t);
      box.dataset.lay = side ? 'side' : 'stack';
      const nw = Math.floor(z.w), nh = Math.floor(z.w * z.r);
      box.style.setProperty('--bw', nw + 'px');
      if (side) box.style.setProperty('--sh', nh + 92 + 'px');
      if (nw !== W || nh !== H) { W = nw; H = nh; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; R.resize(W, H); }
      const p0 = R.where(Math.floor(G.c / 2), Math.floor(G.r / 2)), p1 = R.where(Math.floor(G.c / 2) + 1, Math.floor(G.r / 2));
      cellPx = Math.abs(p1.x - p0.x);
      const rm = root.closest('.gm-room'); // bảng kết quả nằm giữa bàn cờ
      if (rm) { const a = rm.getBoundingClientRect(), b = hold.getBoundingClientRect(); rm.style.setProperty('--ox', b.left - a.left + 'px'); rm.style.setProperty('--ow', b.width + 'px'); rm.style.setProperty('--oy', b.top - a.top + H * 0.3 + 'px'); }
      draw();
    }
    const fx = function (x) { return flip ? G.c - 1 - x : x; }, fy = function (y) { return flip ? G.r - 1 - y : y; };
    const cur = function () { return look < 0 ? track.len() : look; };
    // Đưa quân tới vị trí mới: có id cũ thì trượt, mới thì hạ xuống, mất thì mờ dần.
    function stage(jump) {
      const s = track.at(cur()), now = performance.now(), seen = new Set(), ms = jump ? 0 : game === 'vy' ? 170 : 260;
      s.p.forEach(function (p) {
        seen.add(p.id);
        const it = items.get(p.id), X1 = fx(p.x), Y1 = fy(p.y);
        if (!it) { items.set(p.id, { id: p.id, t: p.t, c: p.c, x: X1, y: Y1, x0: X1, y0: Y1, x1: X1, y1: Y1, s: now, d: ms, k: jump ? '' : 'in' }); return; }
        it.c = p.c; it.k = it.k === 'out' ? '' : it.k;
        if (it.t !== p.t) { it.nt = p.t; }
        if (it.x1 !== X1 || it.y1 !== Y1 || jump) { const f = Math.hypot(X1 - it.x, Y1 - it.y); it.x0 = it.x; it.y0 = it.y; it.x1 = X1; it.y1 = Y1; it.s = now; it.d = jump ? 0 : drag && drag.id === p.id ? 90 : ms + f * 16; it.k = jump ? '' : 'go'; }
      });
      items.forEach(function (it, id) { if (!seen.has(id) && it.k !== 'out') { if (jump) items.delete(id); else { it.k = 'out'; it.s = now + (game === 'vy' ? 120 : 150); it.d = 220; } } });
      draw();
    }
    function draw() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
    function frame(t) {
      raf = 0;
      if (dead || !R || !W) return;
      let more = false;
      const P = [], s = track.at(cur()), M = [], live = look < 0, sc = live && g && g.score, dd = sc ? new Set(sc.dead) : null;
      items.forEach(function (it, id) {
        let k = it.d ? Math.max(0, Math.min(1, (t - it.s) / it.d)) : 1;
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, p = { id: id, t: it.t, c: it.c, h: 0, a: 1, s: 1 };
        if (it.k === 'out') { if (k >= 1) { items.delete(id); return; } p.x = it.x; p.y = it.y; p.a = 1 - k; p.h = k * 0.5; more = true; } else {
          it.x = it.x0 + (it.x1 - it.x0) * e; it.y = it.y0 + (it.y1 - it.y0) * e; p.x = it.x; p.y = it.y;
          if (it.k === 'in') { p.h = (1 - k) * (1 - k) * 1.2; p.a = Math.min(1, 0.35 + k); } else if (it.k === 'go') p.h = Math.sin(Math.PI * k) * (game === 'cv' ? 0.75 : 0.5);
          if (k < 1) more = true; else { it.k = ''; if (it.nt) { it.t = it.nt; it.nt = 0; p.t = it.t; more = true; } }
          if (dd && dd.has(fy(it.y1) * N + fx(it.x1))) p.a = 0.38;
        }
        if (drag && drag.id === id && drag.on) { p.x = drag.x; p.y = drag.y; p.h = 0.55; }
        else if (sel && sel.id === id) p.h = Math.max(p.h, 0.22);
        P.push(p);
      });
      const cell = G.cell;
      if (s.from) [s.from, s.to].forEach(function (z, i) { M.push(cell ? { k: 'sq', x: fx(z[0]), y: fy(z[1]), col: '#f2c230', a: 0.42 } : { k: 'corner', x: fx(z[0]), y: fy(z[1]), col: '#1469d8', a: i ? 0.95 : 0.7 }); });
      else if (s.to) M.push({ k: 'dot', x: fx(s.to[0]), y: fy(s.to[1]), col: s.p.length && s.p[s.p.length - 1].c ? '#d81e2c' : '#ff5a4d', s: 0.95, top: true });
      if (s.chk) M.push({ k: 'glow', x: fx(s.chk[0]), y: fy(s.chk[1]), col: '#ff1f1f', s: 1.35, a: 0.95 });
      if (sel) {
        M.push(cell ? { k: 'sq', x: fx(sel.x), y: fy(sel.y), col: '#2fbf71', a: 0.5 } : { k: 'corner', x: fx(sel.x), y: fy(sel.y), col: '#0d9a55' });
        sel.to.forEach(function (z) { const hit = s.p.some(function (p) { return p.x === z.x && p.y === z.y; }); M.push({ k: hit ? 'ring' : 'dot', x: fx(z.x), y: fy(z.y), col: hit ? '#e2382f' : '#14a35c', a: hit ? 0.9 : 0.85, s: cell ? 1 : 0.95 }); });
      }
      if (hint) hint.forEach(function (z, i) { M.push(cell ? { k: 'sq', x: fx(z[0]), y: fy(z[1]), col: '#3aa0ff', a: i ? 0.65 : 0.4 } : { k: hint.length > 1 ? 'corner' : 'ring', x: fx(z[0]), y: fy(z[1]), col: '#1469d8' }); });
      if (ghost) { P.push({ id: -1, t: 1, c: ghost.c, x: fx(ghost.x), y: fy(ghost.y), h: 0, a: 0.6, s: 1 }); if (ghost.aim) M.push({ k: 'line', x: fx(ghost.x), y: fy(ghost.y), col: '#1469d8', a: 0.85 }); }
      if (sc) sc.r.terr.forEach(function (c, i) { if (c && !(track.pos().bd.b[track.pos().at(i)] && !dd.has(i))) M.push({ k: 'box', x: fx(i % N), y: fy(i / N | 0), col: c === 1 ? '#111318' : '#ffffff', a: 0.92, top: true }); });
      R.draw({ pieces: P, marks: M });
      if (more) draw();
    }

    // ---------- Chạm, kéo ----------
    const myTurn = function () { return g && !g.over && !g.score && ctx.me >= 0 && g.turn === ctx.me && !pending && look < 0; };
    const mySide = function () { return g.side.indexOf(ctx.me); };
    const from = function (m) { return track.X(game === 'cv' ? m & 127 : m & 255); }, to = function (m) { return track.X(game === 'cv' ? m >> 7 & 127 : m >> 8); };
    function choose(x, y) {
      const p = track.at(track.len()).p.find(function (z) { return z.x === x && z.y === y && z.c === mySide(); });
      if (!p) return false;
      const L = legal.filter(function (m) { const f = from(m); return f[0] === x && f[1] === y; }), T = [];
      L.forEach(function (m) { const z = to(m); if (!T.some(function (u) { return u.x === z[0] && u.y === z[1]; })) T.push({ x: z[0], y: z[1] }); });
      sel = { id: p.id, x: x, y: y, to: T, L: L }; hint = null; draw();
      return true;
    }
    const drop = function () { sel = null; drag = null; pop(''); draw(); };
    function tryTo(x, y) {
      const L = sel ? sel.L.filter(function (m) { const z = to(m); return z[0] === x && z[1] === y; }) : [];
      if (!L.length) return false;
      if (L.length === 1) { play(L[0]); return true; }
      const c = mySide();
      pop('<p>Phong cấp thành</p><div>' + [5, 4, 3, 2].map(function (t) { return '<button type="button" data-m="' + L.find(function (m) { return (m >> 14 & 7) === t; }) + '" aria-label="' + ['', '', 'Mã', 'Tượng', 'Xe', 'Hậu'][t] + '"><img alt="" src="' + icon('cv', t, c) + '"></button>'; }).join('') + '</div>');
      return true;
    }
    function pop(html) { const el = q('.du-pop'); el.hidden = !html; el.innerHTML = html; }
    async function play(m) {
      // Hiện ngay nước vừa đi, máy chủ từ chối thì trả lại.
      const moves = g.moves.concat(m);
      pending = m; sel = null; ghost = null; hint = null; pop('');
      track.set(moves); stage(false); voice(moves.length); drag = null; text();
      const r = await ctx.send({ k: 'mv', m: m });
      pending = null;
      if (dead) return;
      if (r && r.err) { track.set(g.moves); lastLen = g.moves.length; stage(false); refresh(); text(); }
    }
    function voice(n) {
      const s = track.at(n), a = track.at(n - 1);
      lastLen = n;
      if (!s || !a) return;
      const take = s.cap[0].length + s.cap[1].length > a.cap[0].length + a.cap[1].length;
      if (!s.pass && s.pass !== 0) setTimeout(function () { sound(take ? 'take' : 'move', game); }, game === 'vy' ? 130 : 190);
      if (s.chk) { sound('check'); call('Chiếu!'); } else if (s.pass || s.pass === 0) call(E.kit.sides[s.pass] + ' bỏ lượt');
    }
    function call(t) { const el = q('.du-call'); el.textContent = t; el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; clearTimeout(checkT); checkT = setTimeout(function () { el.hidden = true; }, 1300); }
    const xy = function (e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const spot = function (a, b) { const p = R.pick(a, b); if (!p) return null; const f = function (z) { return z && z.x >= 0 ? { x: fx(z.x), y: fy(z.y) } : null; }; return { at: f(p), pc: p.piece ? f(p.piece) : null }; };
    function wire() {
      canvas.addEventListener('pointerdown', function (e) {
        if (e.button) return;
        canvas.focus({ preventScroll: true });
        const [a, b] = xy(e), p = spot(a, b);
        if (look >= 0) { ctx.toast('Đang xem lại. Bấm ⏭ để về hiện tại.'); return; }
        if (g && g.score) { if (p && p.at && ctx.me >= 0) ctx.send({ k: 'mark', p: p.at.y * N + p.at.x }); return; }
        if (!myTurn()) { if (g && !g.over && ctx.me >= 0 && !pending && g.turn !== ctx.me) ctx.toast(g.solo ? 'Máy đang nghĩ, chờ một chút.' : 'Chưa tới lượt bạn.'); return; }
        if (!p) { drop(); return; }
        if (game === 'vy') { drag = { go: true, x0: a, y0: b, was: ghost && p.at && ghost.x === p.at.x && ghost.y === p.at.y }; aim(p.at, e.pointerType === 'touch' ? cellPx < 30 : false); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* chạm giả lập */ } return; }
        // Đang chọn một quân: ưu tiên ô đi được, sau đó mới tới quân khác của mình.
        const can = function (z) { return z && sel && sel.to.some(function (u) { return u.x === z.x && u.y === z.y; }); };
        const goal = can(p.at) ? p.at : can(p.pc) ? p.pc : null;
        const own = function (z) { return z && track.at(track.len()).p.some(function (u) { return u.x === z.x && u.y === z.y && u.c === mySide(); }) ? z : null; };
        if (goal) { drag = { goal: goal }; return; }
        const free = function (z) { return z && legal.some(function (m) { const f = from(m); return f[0] === z.x && f[1] === z.y; }); };
        const A1 = own(p.pc), B1 = own(p.at), z = A1 && B1 && !free(A1) && free(B1) ? B1 : A1 || B1; // quân bị chạm không đi được thì lấy quân đứng ở ô đó
        if (!z) { drop(); return; }
        const again = sel && sel.x === z.x && sel.y === z.y;
        choose(z.x, z.y);
        drag = { id: sel.id, x0: a, y0: b, x: fx(z.x), y: fy(z.y), on: false, again: again };
        try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* chạm giả lập */ }
      });
      canvas.addEventListener('pointermove', function (e) {
        const [a, b] = xy(e);
        if (!drag) { if (game === 'vy' && e.pointerType === 'mouse' && myTurn()) { const p = spot(a, b); aim(p && p.at, false); } return; }
        if (drag.goal) return;
        if (drag.go) { const p = spot(a, b); if (Math.hypot(a - drag.x0, b - drag.y0) > 8) drag.was = false; aim(p && p.at, ghost && ghost.aim); return; }
        if (!drag.on && Math.hypot(a - drag.x0, b - drag.y0) < 7) return;
        drag.on = true; const f = R.free(a, b); drag.x = f.x; drag.y = f.y; draw();
      });
      const up = function (e) {
        const d = drag;
        if (!d) return;
        const [a, b] = xy(e);
        if (d.goal) { drag = null; const p = spot(a, b); if (p && [p.at, p.pc].some(function (z) { return z && z.x === d.goal.x && z.y === d.goal.y; })) tryTo(d.goal.x, d.goal.y); return; }
        if (d.go) {
          drag = null;
          if (!ghost) return;
          if (ghost.bad) { ctx.toast(ghost.bad); ghost = null; draw(); return; }
          if (!ghost.aim || d.was) place(); else { ghost.set = true; draw(); text(); }
          return;
        }
        if (!d.on) { drag = null; if (d.again) drop(); return; }
        const f = R.free(a, b), x = fx(Math.round(f.x)), y = fy(Math.round(f.y)), it = items.get(d.id);
        if (it) { it.x = d.x; it.y = d.y; it.x0 = d.x; it.y0 = d.y; }
        if (!tryTo(x, y)) { drag = null; if (it) { it.s = performance.now(); it.d = 130; it.k = 'back'; } if (x === sel.x && y === sel.y) draw(); else { sel = null; draw(); } } else if (!q('.du-pop').hidden) { drag = null; if (it) { it.x0 = it.x1; it.y0 = it.y1; } draw(); }
      };
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', function () { drag = null; if (game === 'vy') ghost = null; draw(); });
      canvas.addEventListener('pointerleave', function (e) { if (!drag && e.pointerType === 'mouse' && ghost && !ghost.set) { ghost = null; draw(); } });
      canvas.addEventListener('keydown', function (e) { const k = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[e.key]; if (k) { e.preventDefault(); nav(k); } });
    }
    // Cờ vây: quân mờ ở chỗ sắp đặt. Ô nhỏ trên màn chạm thì chạm lần hai (hoặc bấm Đặt quân) mới đặt.
    function aim(z, two) {
      if (!z) { if (ghost && !ghost.set) { ghost = null; draw(); } return; }
      if (ghost && ghost.x === z.x && ghost.y === z.y && ghost.aim === two) return;
      const m = z.y * N + z.x, ok = track.pos().check(m), full = track.pos().bd.b[track.pos().at(m)];
      ghost = full ? { x: z.x, y: z.y, c: mySide(), bad: ok, aim: false } : { x: z.x, y: z.y, c: mySide(), bad: ok === true ? '' : ok, aim: two };
      if (full && !drag) ghost = null;
      draw(); if (two) text();
    }
    function place() { if (ghost && !ghost.bad && myTurn()) play(ghost.y * N + ghost.x); }

    // ---------- Chữ và nút ----------
    const sideOf = function (i) { return g.side.indexOf(i); };
    function tray(s) { // quân của bên s đã bị bắt
      const L = track.at(cur()).cap[s];
      if (game === 'vy') return L.length ? '<span class="du-stone" data-c="' + s + '"></span><b>' + L.length + '</b>' : '';
      const V = game === 'cv' ? [0, 1, 3, 3, 5, 9, 0] : null;
      let h = L.slice().sort(function (a, b) { return game === 'cv' ? b - a : [0, 0, 2, 1, 4, 5, 3, 0][b] - [0, 0, 2, 1, 4, 5, 3, 0][a]; }).map(function (t) { return '<img alt="" src="' + icon(game, t, s) + '">'; }).join('');
      if (V) { const d = track.at(cur()).cap; const sum = function (z) { return z.reduce(function (a, t) { return a + V[t]; }, 0); }, x = sum(d[s]) - sum(d[1 - s]); if (x > 0) h += '<b>+' + x + '</b>'; }
      return h;
    }
    function whoBar(w) {
      const el = q('.du-who[data-w="' + w + '"]'), i = w ? seat : 1 - seat, s = ctx.room().seats[i] || {}, sd = sideOf(i), on = !g.over && (g.score ? !g.score.ok[i] : g.turn === i && !(pending != null && i === ctx.me) || pending != null && i !== ctx.me);
      el.className = 'du-who' + (on ? ' on' : ''); el.dataset.s = sd;
      const say = ctx.sayOf(i);
      const html = '<span class="du-pip" data-g="' + game + '" data-c="' + sd + '"></span><span class="du-name"><b>' + esc(ctx.name(i)) + '</b><small>' + E.kit.sides[sd] + (s.away ? ' · đang vắng' : s.bot ? ' · mức ' + ['', 'dễ', 'vừa', 'khó'][ctx.room().opts.level || 3] : s.score ? ' · ' + (s.score > 0 ? '+' : '') + s.score + ' điểm' : '') + '</small></span><span class="du-cap">' + tray(1 - sd) + '</span>' + say + (g.clock ? '<time class="du-clock" data-i="' + i + '"></time>' : '');
      if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
    }
    function clocks() {
      if (dead || !g || !g.clock) return;
      root.querySelectorAll('.du-clock').forEach(function (el) {
        const i = +el.dataset.i, sd = sideOf(i), run = !g.over && !g.score && !ctx.room().view.paused && g.turn === i && pending == null, left = g.clock.t[sd] - (run ? ctx.now() - g.clock.at : 0), t = clockText(left);
        if (el.textContent !== t) el.textContent = t;
        el.classList.toggle('low', left < 30000);
        if (run && i === ctx.me && left < 10000 && left > 0) { const k = Math.ceil(left / 1000); if (k !== lowAt) { lowAt = k; sound('low'); } }
      });
    }
    const again = function () { const a = ctx.room().view.again || []; return a.indexOf(ctx.me) >= 0 ? 'Chờ đối phương…' : a.length ? 'Nhận chơi ván mới' : 'Ván mới'; };
    function result() {
      if (g.win < 0) return 'Hòa: ' + WHY[g.why];
      const w = g.win === ctx.me ? 'Bạn thắng' : ctx.name(g.win) + ' thắng', r = g.score && g.score.r;
      return w + (g.why === 'score' && r ? ' ' + num(Math.abs(r.b - r.w)) + ' điểm' : ': ' + (g.why === 'resign' ? (1 - g.win === ctx.me ? 'bạn' : ctx.name(1 - g.win).toLowerCase() === 'bạn' ? 'bạn' : 'đối phương') + ' xin thua' : g.why === 'perp' ? 'bên kia chiếu dai' : WHY[g.why]));
    }
    function text() {
      if (!g || dead) return;
      whoBar(0); whoBar(1); clocks();
      const el = q('.du-msg'), s = track.at(track.len()), mine = myTurn();
      el.textContent = look >= 0 ? 'Đang xem lại nước ' + look + '/' + track.len() : g.over ? result() : g.score ? 'Đen ' + num(g.score.r.b) + ' · Trắng ' + num(g.score.r.w) : mine ? (ghost && ghost.set ? 'Chạm lại chỗ đó để đặt quân' : s.chk ? 'Bạn đang bị chiếu' : 'Tới lượt bạn') : ctx.me < 0 ? 'Bạn đang xem ván này' : g.solo ? 'Máy đang nghĩ…' : 'Chờ đối phương đi…';
      // Hỏi đáp: xin hòa, chốt điểm
      const ask = q('.du-ask'); let h = '';
      if (!g.over && ctx.me >= 0) {
        if (g.score) h = '<p>Chạm vào một đám quân để đổi sống hoặc chết. Quân mờ là quân chết.</p><div><button type="button" class="btn btn-primary" data-k="ok"' + (g.score.ok[ctx.me] && !g.solo ? ' disabled' : '') + '>' + (g.score.ok[ctx.me] && !g.solo ? 'Chờ đối phương' : 'Chốt điểm') + '</button><button type="button" class="btn" data-k="resume">Chơi tiếp</button></div>';
        else if (g.offer === 1 - ctx.me) h = '<p>' + esc(ctx.name(g.offer)) + ' xin hòa.</p><div><button type="button" class="btn btn-primary" data-k="draw">Đồng ý</button><button type="button" class="btn" data-k="nodraw">Không</button></div>';
        else if (g.offer === ctx.me) h = '<p>Đã gửi lời xin hòa.</p>';
        else if (asked === 'resign') h = '<p>Xin thua ván này?</p><div><button type="button" class="btn du-red" data-k="resign">Xin thua</button><button type="button" class="btn" data-k="no">Đánh tiếp</button></div>';
        else if (asked === 'pass') h = '<p>Bỏ lượt này? Hai bên cùng bỏ lượt thì tính điểm.</p><div><button type="button" class="btn btn-primary" data-k="pass2">Bỏ lượt</button><button type="button" class="btn" data-k="no">Đánh tiếp</button></div>';
      }
      if (ask.dataset.h !== h) { ask.dataset.h = h; ask.innerHTML = h; } ask.hidden = !h;
      const B = function (k, i, t, off) { return '<button type="button" data-k="' + k + '"' + (off ? ' disabled' : '') + '>' + ic(i) + '<span>' + t + '</span></button>'; };
      let a = '';
      if (g.over) a = ctx.me >= 0 ? '<button type="button" class="btn btn-primary" data-do="next">' + again() + '</button>' : '';
      else if (ctx.me >= 0 && !g.score) a = (ghost && ghost.set ? '<button type="button" class="btn btn-primary du-put" data-k="put">Đặt quân</button>' : '') + (g.solo ? B('undo', 'undo', 'Đi lại', g.moves.length < 1 + sideOf(ctx.me)) + B('hint', 'hint', 'Gợi ý', !mine || busy) : '') + (game === 'vy' ? B('pass', 'pass', 'Bỏ lượt', !mine) : B('draw', 'hand', 'Xin hòa', g.moves.length < 2 || g.offer >= 0)) + B('resign0', 'flag', 'Xin thua');
      const ac2 = q('.du-acts'); if (ac2.dataset.h !== a) { ac2.dataset.h = a; ac2.innerHTML = a; }
      logs();
    }
    function logs() {
      const L = track.names(), el = q('.du-log ol'), c = cur(), key = L.join() + '|' + c;
      if (el.dataset.k === key) return;
      el.dataset.k = key;
      let h = '';
      for (let i = 0; i < L.length; i += 2) h += '<li><i>' + (i / 2 + 1) + '</i>' + [i, i + 1].map(function (k) { return k < L.length ? '<button type="button" data-ply="' + (k + 1) + '"' + (k + 1 === c ? ' class="on"' : '') + '>' + esc(L[k]) + '</button>' : ''; }).join('') + '</li>';
      el.innerHTML = h;
      const on = el.querySelector('.on');
      if (on) { const p = on.parentNode; el.scrollTop = Math.max(0, p.offsetTop - el.clientHeight + p.offsetHeight + 6); el.scrollLeft = Math.max(0, p.offsetLeft - el.clientWidth + p.offsetWidth + 20); } else el.scrollTop = el.scrollLeft = 0;
      root.querySelectorAll('.du-nav button').forEach(function (b) { b.disabled = /first|prev/.test(b.dataset.n) ? c === 0 : look < 0; });
    }
    function settings() {
      const B = function (k, i, t) { return '<button type="button" data-k="' + k + '">' + ic(i) + '<span>' + t + '</span></button>'; };
      q('.du-set').innerHTML = B('view', R.kind === '3d' ? 'flat' : 'cube', R.kind === '3d' ? 'Bàn phẳng' : 'Bàn 3D') + B('sound', pref.sound ? 'on' : 'off', pref.sound ? 'Có tiếng' : 'Tắt tiếng') + (game === 'ct' ? B('viet', 'han', pref.viet ? 'Chữ Hán' : 'Chữ Việt') : '');
    }
    function nav(k) {
      const n = track.len(), c = cur();
      look = k === 'first' ? 0 : k === 'prev' ? Math.max(0, c - 1) : k === 'next' ? c + 1 : -1;
      if (look >= n) look = -1;
      sel = null; ghost = null; hint = null; pop(''); stage(false); text();
    }
    root.addEventListener('click', onClick);
    async function onClick(e) {
      if (dead) return;
      const m = e.target.closest('.du-pop [data-m]'); if (m) { play(+m.dataset.m); return; }
      const n = e.target.closest('.du-nav [data-n]'); if (n) { nav(n.dataset.n); return; }
      const p = e.target.closest('[data-ply]'); if (p) { look = +p.dataset.ply; if (look >= track.len()) look = -1; sel = null; ghost = null; hint = null; stage(false); text(); return; }
      const b = e.target.closest('[data-k]'); if (!b || !root.contains(b)) return;
      const k = b.dataset.k;
      if (k === 'view') { pref.view[game] = R.kind === '3d' ? 'flat' : '3d'; keep(); build(); stage(true); if (pref.view[game] === '3d' && R.kind !== '3d') ctx.toast('Máy này không vẽ được bàn 3D.'); }
      else if (k === 'sound') { pref.sound = !pref.sound; keep(); settings(); sound('move', game); }
      else if (k === 'viet') { pref.viet = !pref.viet; keep(); R.set('viet', pref.viet); settings(); text(); draw(); }
      else if (k === 'resign0') { asked = 'resign'; text(); }
      else if (k === 'pass') { asked = 'pass'; text(); }
      else if (k === 'no') { asked = ''; text(); }
      else if (k === 'put') place();
      else if (k === 'pass2') { asked = ''; look = -1; if (myTurn()) play(N * N); }
      else if (k === 'hint') help();
      else if (/^(undo|draw|nodraw|resign|ok|resume)$/.test(k)) { asked = ''; look = -1; sel = null; ghost = null; hint = null; b.disabled = true; await ctx.send({ k: k }); b.disabled = false; if (!dead) text(); }
    }
    async function help() {
      if (busy || !myTurn()) return;
      busy = true; text();
      const n = g.moves.length, r = await VST.duelBot.think({ game: game, moves: g.moves, o: g.o, level: 3 });
      busy = false;
      if (dead || !g || g.moves.length !== n || !myTurn()) { if (!dead) text(); return; }
      if (game === 'vy') { if (r.m === N * N) ctx.toast('Gợi ý: bỏ lượt được rồi.'); else hint = [[r.m % N, r.m / N | 0]]; } else hint = [from(r.m), to(r.m)];
      sel = null; ghost = null; draw(); text();
    }
    function refresh() {
      legal = g && !g.over && game !== 'vy' && myTurn() ? track.pos().legalMoves() : [];
    }

    const ro = new ResizeObserver(function () { size(); });
    ro.observe(root); window.addEventListener('resize', size);
    const tick = setInterval(clocks, 200);
    if (game === 'ct') A.loadFont().then(function (ok) { if (ok && !dead && R) { R.set('font'); draw(); } });
    document.fonts.load('600 20px "Be Vietnam Pro"').then(function () { if (!dead && R) { R.set('font'); draw(); } }, function () { /* giữ chữ mặc định */ });

    const api = {
      own: true,
      event: function () { /* bàn tự so nước mới ở sync */ },
      reset: function () { look = -1; asked = ''; sel = null; ghost = null; hint = null; pending = null; lastLen = -1; lastOver = false; items = new Map(); },
      redraw: function () { if (g) text(); },
      sync: function (g2) {
        const was = g, firstTime = !R || !was;
        if (pending != null && g2.moves.length <= (was ? was.moves.length : 0) && !g2.over) return; // đang chờ nước của mình được nhận
        g = g2; seat = Math.max(0, ctx.me);
        const f = g.side[1] === seat;
        if (f !== flip || firstTime) { flip = f; items = new Map(); if (R) R.set('flip', flip); }
        const n = g.moves.length, played = lastLen >= 0 && n > lastLen;
        if (n !== track.len() || played || pending == null) { if (look > n || played) look = -1; track.set(g.moves); }
        if (!R) build();
        if (sel && (played || !myTurn())) sel = null;
        if (was && was.moves.length !== n) { ghost = null; hint = null; asked = ''; pop(''); }
        stage(firstTime || lastLen < 0);
        if (played) voice(n); else lastLen = n;
        if (g.score && !(was && was.score)) call('Tính điểm');
        if (g.over && !lastOver && was) sound(g.win < 0 ? 'draw' : g.win === ctx.me || ctx.me < 0 ? 'win' : 'lose');
        lastOver = g.over;
        refresh(); text();
      },
      over: function () {
        const w = g.win, title = w < 0 ? 'Hòa' : w === ctx.me ? 'Bạn thắng!' : esc(ctx.name(w)) + ' thắng', r = g.score && g.score.r;
        const sub = g.why === 'score' && r ? 'Đen ' + num(r.b) + ' · Trắng ' + num(r.w) : result().replace(/^[^:]*: /, '');
        return '<div class="panel gm-res du-res" data-r="' + (w < 0 ? 'd' : w === ctx.me ? 'w' : 'l') + '"><h2>' + title + '</h2><p>' + esc(sub.charAt(0).toUpperCase() + sub.slice(1)) + ' · ' + g.moves.length + ' nước</p><div class="gm-btns">' + (ctx.me >= 0 ? '<button type="button" class="btn btn-primary" data-do="next">' + again() + '</button>' : '') + '<button type="button" class="btn" data-do="hideover">Xem bàn cờ</button></div></div>';
      },
      state: function () { return { g: g, look: look, sel: sel, legal: legal, kind: R && R.kind, cell: cellPx, R: R, W: W, H: H, flip: flip }; },
      destroy: function () { dead = true; cancelAnimationFrame(raf); clearInterval(tick); clearTimeout(checkT); ro.disconnect(); window.removeEventListener('resize', size); root.removeEventListener('click', onClick); if (R) R.destroy(); R = null; },
    };
    root.duel = api; // cho kiểm thử
    return api;
  }

  // Hình nhỏ ở sảnh: một góc bàn với vài quân, vẽ 2D cho nhẹ.
  function thumbs(root) {
    root.querySelectorAll('canvas.du-thumb').forEach(function (cv) {
      const go = function () { A.thumb(cv, cv.dataset.g); };
      go(); if (cv.dataset.g === 'ct') A.loadFont().then(function (ok) { if (ok) go(); });
    });
  }

  VST.DuelTable = DuelTable;
  VST.duelThumbs = thumbs;
  VST.duelRules = {
    cv: ['<b>Mục tiêu:</b> chiếu hết vua đối phương. Trắng đi trước, ván sau đổi bên.', '<b>Nước đặc biệt:</b> nhập thành, bắt tốt qua đường, phong cấp khi tốt tới hàng cuối.',
      '<b>Hòa:</b> hết nước đi mà không bị chiếu, thế cờ lặp lại ba lần, 50 nước không bắt quân và không đi tốt, không đủ quân chiếu hết, hoặc hai bên đồng ý.', '<b>Đi quân:</b> chạm quân rồi chạm ô muốn tới, hoặc kéo quân.', '<b>Đồng hồ:</b> mỗi nước được cộng 5 giây, hết giờ là thua.', '<b>Biên bản:</b> V vua, H hậu, X xe, T tượng, M mã.'],
    ct: ['<b>Mục tiêu:</b> chiếu bí tướng đối phương. Đỏ đi trước, ván sau đổi bên. Hết nước đi cũng là thua.', '<b>Cản:</b> mã bị cản chân, tượng bị cản mắt và không qua sông; pháo ăn quân phải có đúng một ngòi.', '<b>Lộ mặt tướng:</b> hai tướng không được đối mặt trên cột trống.', '<b>Lặp lại:</b> chiếu dai (thế cờ lặp ba lần mà một bên luôn chiếu) là thua; lặp kiểu khác thì hòa. 60 nước không bắt quân cũng hòa. Đuổi dai chưa xử thua như luật thi đấu.', '<b>Đồng hồ:</b> mỗi nước được cộng 5 giây, hết giờ là thua.', '<b>Biên bản:</b> P2-5 là pháo 2 bình 5, M8.7 là mã 8 tấn 7, X1/2 là xe 1 thoái 2.'],
    vy: ['<b>Mục tiêu:</b> vây được nhiều hơn. Đen đi trước, ván sau đổi bên.', '<b>Bắt quân:</b> đám quân hết khí thì bị nhấc khỏi bàn. Không được đặt quân vào chỗ tự làm mình hết khí.', '<b>Cướp:</b> không được đi lại đúng thế bàn cờ đã có trước đó.', '<b>Kết thúc:</b> hai bên cùng bỏ lượt. Máy đoán quân chết, bạn chạm vào đám quân để sửa, chưa thống nhất thì chơi tiếp.', '<b>Tính điểm:</b> quân sống trên bàn cộng đất vây kín (cách tính Trung Quốc). Trắng được bù ' + num(VST.go.KOMI) + ' điểm.', '<b>Máy đánh:</b> khá ở bàn 9, yếu dần ở bàn 13 và 19.'],
  };
})();
