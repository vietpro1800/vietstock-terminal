/* Đế Chế Việt (tên cũ Dựng Nước) — phòng chờ chơi mạng: mở phòng, vào phòng bằng mã, chọn dân tộc và đội, vào trận, vào lại khi rớt.
   DN.lobby(host, cfg, o, code): cfg.me = { uid, name }, cfg.bus(code, trạng thái) → đường truyền (dn-net.js), o = lựa chọn trận đang lưu. */
(function (root) {
  'use strict';
  const DN = root.DN, D = DN.data, M = DN.map, el = DN.el, esc = DN.esc, KEY = 'vst.dn.room';
  const last = { get: () => { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); return r && Date.now() - r.at < 3 * 3600000 ? r.code : ''; } catch (e) { return ''; } }, set: (c) => { try { if (c) localStorage.setItem(KEY, JSON.stringify({ code: c, at: Date.now() })); else localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } } };

  function lobby(host, cfg, o, code) {
    let N = null, G = null, C = '', note = '', dead = false; host.innerHTML = ''; host.classList.add('dn'); const scr = el('<div class="dn-scr"></div>'); host.appendChild(scr);
    const leave = () => { dead = true; if (N) N.close(); DN.start(host, cfg); };
    const cut = () => { if (N) N.close(); N = null; C = ''; };
    const card = (h) => { const t = scr.scrollTop; scr.innerHTML = '<div class="dn-card">' + h + '</div>'; scr.scrollTop = t; };
    const say = (t) => { note = t; home(); };

    function home() { const old = last.get(); card('<div style="display:flex;gap:10px;align-items:start"><div><h1>Chơi với người khác</h1><p>2 tới 4 người, thêm máy cho đủ bàn cũng được. Mỗi người mở web bằng tài khoản của mình.</p></div><span class="dn-sp"></span><button type="button" class="dn-tb" data-a="back">Quay lại</button></div>' + (note ? '<p class="dn-warn">' + esc(note) + '</p>' : '') + (old ? '<div class="dn-go"><button type="button" class="dn-big" data-a="again">Vào lại phòng ' + esc(old) + '</button></div>' : '') + '<div class="dn-row"><div><h2>Mở phòng mới</h2><p>Bạn nhận một mã 6 chữ, gửi cho người chơi cùng.</p><div class="dn-go"><button type="button" class="dn-big' + (old ? ' alt' : '') + '" data-a="new">Mở phòng</button></div></div><div><h2>Vào phòng có sẵn</h2><p>Nhập mã người mở phòng gửi cho bạn.</p><form class="dn-go"><input class="dn-inp" maxlength="6" autocomplete="off" autocapitalize="characters" aria-label="Mã phòng" placeholder="MÃ"><button class="dn-big alt">Vào phòng</button></form></div></div>'); note = ''; }
    function wait(t) { card('<h1>' + esc(t) + '</h1><div class="dn-go"><button type="button" class="dn-big alt" data-a="cut">Thôi</button></div>'); }

    function open(c) {
      C = c; const n = N = new DN.Net(cfg.bus(c, (st) => { if (N === n && !N.w && (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') && N.phase === 'join') { cut(); say('Không nối được tới máy chủ, kiểm tra mạng rồi thử lại.'); } }), cfg.me, { on: (t, a) => { if (N === n && !dead) event(t, a); } }); return n;
    }
    const make = () => { const n = open(DN.Net.code()); const mm = DN.myMap(o.type); n.map = mm ? mm.map : null; n.create({ type: o.type, mn: mm ? mm.n : '', size: o.size, start: o.start, age: o.age, pop: o.pop, relics: o.relics, reveal: o.reveal, speed: o.speed > 2 ? 2 : o.speed }, o.civ); };
    const join = (c) => { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 6) { say('Mã phòng gồm 6 chữ hoặc số.'); return; } wait('Đang vào phòng ' + c + '…'); open(c).join(o.civ); };

    function event(t, a) {
      if (t === 'room') { if (!N.w) room(a); } else if (t === 'none') { last.set(''); cut(); say('Không thấy phòng này, hỏi lại mã hoặc nhờ bạn mở phòng mới.'); } else if (t === 'full') { cut(); say('Phòng đã đủ người hoặc trận đã bắt đầu.'); } else if (t === 'kick') { N = null; last.set(''); say('Bạn không còn ở trong phòng này.'); } else if (t === 'gone') { N = null; say('Người mở phòng đã rời đi, phòng đã đóng.'); }
      else if (t === 'start') begin(a); else if (t === 'say') heard(a); else if (t === 'stop') solo(); else if (t === 'quota') { if (G) G.toast('Sắp hết phần tin tháng này dành cho game', 'bad'); } else if (t === 'net') { if (!G) { return; } if (a === 'direct') return; if (a === 'relay') G.toast('Có máy không nối thẳng được, trận đi qua máy chủ'); else if (a === 'slow') G.netMsg('Đang chờ mạng…'); else { G.netMsg(''); if (a === 'host') G.toast('Bạn đang giữ nhịp trận đấu'); } }
      else if (t === 'resync' && G) G.toast('Đã đồng bộ lại trận đấu');
    }
    const colorOf = (u) => { const s = N && N.room && N.room.seats.find((q) => q.uid === u); return s ? D.COLORS[s.color].c : ''; };
    const heard = (m) => { if (!G) return; if (m.sys) G.toast(m.m); else G.chat(m.name + ':', m.m, colorOf(m.u)); };

    // Hết phần tin của tháng: mỗi người chơi tiếp trận này một mình, máy cầm quân của những người kia.
    function solo() { if (!N || !N.w) return; const n = N, w = n.w, me = n.seat, cam = G ? [G.view.cam.x, G.view.cam.y, G.view.cam.z] : null; N = null; last.set(''); if (G) G.close(true); n.close(true); w.pl.forEach((p, i) => { if (i && i !== me && !p.ai && !p.dead) { p.ai = 3; p.hum = 1; p.A = null; } }); G = DN.play(host, w, me, { speed: n.speed, cfg: cfg, cam: cam }); if (G) G.toast('Game đã dùng hết phần tin tháng này. Bạn chơi tiếp một mình, máy cầm quân những người kia', 'bad'); }

    // Vào trận, hoặc thay trận bằng ảnh mới khi đồng bộ lại (giữ góc nhìn, nhóm quân, quân đang chọn).
    function begin(w) {
      const old = G, keep = old && !old.closed ? { cam: [old.view.cam.x, old.view.cam.y, old.view.cam.z], g: old.groups, sel: old.sel.map((e) => e.i), page: old.page } : null; if (keep) old.close(true); last.set(C);
      const n = N, net = { tick: () => n.step(), send: (c) => n.cmd(c), close: () => { last.set(''); n.close(); }, lag: () => n.lag(), buf: () => (n.relay() ? 4 : 2) * n.tt + 1, say: (t) => n.say(t) };
      G = DN.play(host, w, n.seat, { speed: n.speed, net: net, cfg: cfg, cam: keep && keep.cam, debug: cfg.debug }); if (!G) return; if (keep) { G.groups = keep.g; G.page = keep.page; G.select(keep.sel.map((i) => w.E[i]).filter(Boolean), true); }
      if (n.phase === 'load') { G.netMsg('Đang chờ mọi người vào trận…'); const iv = setInterval(() => { if (n.phase !== 'load' || n.closed) { clearInterval(iv); G.netMsg(''); } }, 200); }
    }

    function link() { const b = N.bus, others = N.room.seats.filter((s) => s.uid && s.uid !== cfg.me.uid); if (!b.all || !others.length) return ''; const k = others.filter((s) => b.up(s.cid)).length, u = b.led ? Math.round(b.led.total() / DN.CAP * 100) : 0; return '<p style="margin-top:10px">' + (k === others.length ? 'Các máy đã nối thẳng với nhau, trận đấu không tốn hạn mức của web.' : 'Đang nối thẳng ' + k + '/' + others.length + ' máy. Không nối được thì trận vẫn chạy qua máy chủ, tốn hạn mức hơn.') + (u >= 1 ? ' Tháng này game đã dùng khoảng ' + u + '% phần được dành.' : '') + '</p>'; }
    function room(R) {
      const me = N.mySeat(), H = N.host, op = R.opt, why = N.canGo(); const seg = (k, L) => '<div class="dn-seg">' + L.map((q) => '<button type="button" class="dn-opt' + (String(op[k]) === String(q[0]) ? ' on' : '') + '"' + (H ? ' data-k="' + k + '" data-v="' + q[0] + '"' : ' disabled') + '>' + (q[2] || '') + '<b>' + esc(q[1]) + '</b></button>').join('') + '</div>';
      const civ = (v) => '<option value="">Ngẫu nhiên</option>' + Object.keys(D.C).map((k) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(D.C[k].n) + '</option>').join(''); if (scr.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') { room.late = R; return; }
      card('<div style="display:flex;gap:10px;align-items:start"><div><h1>Phòng chờ</h1><p>Gửi mã này cho người chơi cùng, họ vào Đế Chế Việt rồi chọn Chơi với người khác.</p></div><span class="dn-sp"></span><button type="button" class="dn-tb" data-a="cut">Rời phòng</button></div><div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center"><span class="dn-code">' + esc(C) + '</span><button type="button" class="dn-tb" data-a="copy">Chép mã</button>' + (navigator.share && cfg.link ? '<button type="button" class="dn-tb" data-a="share">Gửi link</button>' : '') + '</div><h2>Người chơi</h2>' +
        R.seats.map((s, i) => { const mine = i === me, can = mine || (H && !s.uid); return '<div class="dn-pl"><i style="background:' + D.COLORS[s.color].c + '"></i><b>' + (s.uid ? esc(s.name) + (mine ? ' (bạn)' : s.cid === R.host ? ' (mở phòng)' : '') : H ? '<select data-i="' + i + '" data-p="ai">' + [1, 2, 3, 4, 5].map((l) => '<option value="' + l + '"' + (l === s.ai ? ' selected' : '') + '>Máy ' + DN.AINAME[l].toLowerCase() + '</option>').join('') + '</select>' : 'Máy ' + DN.AINAME[s.ai].toLowerCase()) + '</b><select data-i="' + i + '" data-p="civ"' + (can ? '' : ' disabled') + '>' + civ(s.civ) + '</select><select data-i="' + i + '" data-p="team"' + (can ? '' : ' disabled') + '>' + [1, 2, 3, 4].map((t) => '<option value="' + t + '"' + (t === s.team ? ' selected' : '') + '>Đội ' + t + '</option>').join('') + '</select>' + (H && !mine ? '<button type="button" class="dn-tb" data-x="' + i + '" aria-label="Bỏ khỏi phòng">×</button>' : '<span></span>') + '</div>'; }).join('') +
        (H && R.seats.length < 4 ? '<button type="button" class="dn-tb" data-a="ai">+ Thêm máy</button>' : '') + '<div class="dn-go">' + (H ? '<button type="button" class="dn-big" data-a="go"' + (why ? ' disabled style="opacity:.45"' : '') + '>Vào trận</button>' : '<p>Chờ người mở phòng bấm Vào trận.</p>') + '</div>' + (H && why ? '<p class="dn-warn">' + esc(why) + '.</p>' : '') +
        link() + '<h2>Bản đồ</h2>' + seg('type', Object.keys(M.TYPES).map((k) => [k, M.TYPES[k].n, DN.mapThumb(k)]).concat(H ? (DN.myMaps || []).map((q) => ['my:' + q.id, q.n]) : /^my:/.test(op.type) ? [[op.type, op.mn || 'Bản đồ tự vẽ']] : [])) + '<div class="dn-row"><div><h2>Cỡ bản đồ</h2>' + seg('size', Object.keys(M.SIZES).map((k) => [k, M.SIZES[k].n])) + '<h2>Tài nguyên ban đầu</h2>' + seg('start', [['low', 'Ít'], ['std', 'Thường'], ['high', 'Nhiều'], ['max', 'Rất nhiều']]) + '<h2>Bắt đầu từ</h2>' + seg('age', [1, 2, 3, 4].map((a) => [a, D.AGES[a].short])) + '</div><div><h2>Tốc độ</h2>' + seg('speed', [[1, 'Chậm'], [1.5, 'Thường'], [2, 'Nhanh']]) + '<h2>Số dân tối đa</h2>' + seg('pop', [[50, '50'], [75, '75'], [100, '100'], [150, '150']]) + '<h2>Thắng bằng kỳ quan, di vật, phế tích</h2>' + seg('relics', [[1, 'Có'], [0, 'Chỉ đánh sạch']]) + '</div></div>');
    }
    scr.addEventListener('change', (e) => { const t = e.target; t.blur(); if (!N || t.dataset.i == null) return; const v = t.dataset.p === 'civ' ? t.value : Number(t.value), d = {}; d[t.dataset.p] = v; N.setSeat(Number(t.dataset.i), d); if (N.mySeat() === Number(t.dataset.i) && t.dataset.p === 'civ' && v) { o.civ = v; DN.saveOpt(o); } if (N && N.room) room(N.room); });
    scr.addEventListener('focusout', () => { if (room.late && N && !N.w) { room.late = null; setTimeout(() => { if (N && N.room && !N.w) room(N.room); }, 0); } });
    scr.addEventListener('submit', (e) => { e.preventDefault(); join(scr.querySelector('.dn-inp').value); });
    scr.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; DN.sound.start(); DN.sound.play('click'); const a = b.dataset.a;
      if (b.dataset.k) { const k = b.dataset.k, v = b.dataset.v, d = {}; d[k] = ['age', 'pop', 'relics', 'speed'].indexOf(k) >= 0 ? Number(v) : v; if (k === 'type') { const mm = DN.myMap(v); N.map = mm ? mm.map : null; d.mn = mm ? mm.n : ''; } N.setOpt(d); if (N.room) room(N.room); return; } if (b.dataset.x) { N.drop(Number(b.dataset.x)); return; }
      if (a === 'back') leave(); else if (a === 'new') make(); else if (a === 'again') join(last.get()); else if (a === 'cut') { cut(); home(); } else if (a === 'ai') N.addAI(3); else if (a === 'go') { card('<h1>Đang dựng bản đồ…</h1>'); const n = N; setTimeout(() => n.go(), 30); } else if (a === 'copy') { const done = () => { b.textContent = 'Đã chép'; }; if (navigator.clipboard) navigator.clipboard.writeText(C).then(done).catch(() => {}); } else if (a === 'share') navigator.share({ title: 'Đế Chế Việt', text: 'Vào chơi Đế Chế Việt cùng mình, mã phòng ' + C, url: cfg.link(C) }).catch(() => {});
    });
    const iv = setInterval(() => { if (dead || (N && N.w) || !scr.isConnected) { clearInterval(iv); return; } if (!N || !N.room || N.phase !== 'lobby') return; const t = link() + N.canGo(); if (t !== room.lk) { room.lk = t; room(N.room); } }, 1500);
    home(); if (code) join(code); return { join: join, make: make, get net() { return N; }, get game() { return G; } };
  }
  DN.lobby = lobby;
})(typeof self !== 'undefined' ? self : globalThis);
