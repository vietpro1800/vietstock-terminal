/* Đế Chế Việt (tên cũ Dựng Nước) — cốt truyện 8 màn, lời kể tự viết, mượn không khí truyền thuyết dân gian (cậu bé làng Gióng, nước dâng, thành ốc, nỏ thần).
   Mỗi màn: cfg (trận), init(w) dựng thêm quân, goals [{ t: lời, ok(w, c) → [đã có, cần] hoặc true/false }], tick(w, c, H) chạy mỗi giây, lose(w).
   Trạng thái nằm ở w.opt.ms nên lưu / mở lại được. Chỉ chơi một mình, nên không cần tất định giữa các máy. */
(function (root) {
  'use strict';
  const req = typeof require === 'function';
  const D = req ? require('./dn-data.js') : root.DN.data, X = req ? require('./dn-sim.js') : root.DN.sim, M = req ? require('./dn-map.js') : root.DN.map, P = req ? require('./dn-path.js') : root.DN.path;
  const S = X.S, MIN = 60 * X.TPS;
  const me = (w) => w.pl[1], nu = (w, p, t) => w.U.reduce((n, u) => n + (u.p === p && (!t || (typeof t === 'string' ? u.t === t : t(u))) ? 1 : 0), 0), nb = (w, p, t) => w.B.reduce((n, b) => n + (b.p === p && b.ok && (!t || b.t === t) ? 1 : 0), 0);
  const mil = (u) => u.t !== 'vil' && u.t !== 'relic' && u.t !== 'fish' && u.t !== 'trade', home = (w, p) => { const b = w.B.find((q) => q.p === p && q.t === 'tc') || w.B.find((q) => q.p === p); return b ? [b.x + 1, b.y + 1] : w.pl[p].home; };
  // Ô đất đi bộ được tới chỗ (hx, hy), cách tâm r1 tới r2 ô, theo hướng d (0..31).
  function land(w, hx, hy, d, r1, r2) { const c = P.nearest(w.P, hx, hy, 0, 0, 0, 6), k = c < 0 ? 0 : P.compAt(w.P, c, 0, 0); for (let r = r2; r >= r1; r--) for (let a = 0; a < 8; a++) { const q = d + (a & 1 ? 1 : -1) * ((a + 1) >> 1), x = hx + Math.trunc(M.cosT(q) * r / 1000), y = hy + Math.trunc(M.sinT(q) * r / 1000); if (x < 2 || y < 2 || x > w.N - 3 || y > w.N - 3) continue; const i = y * w.N + x; if (!w.occ[i] && w.terr[i] < 5 && P.compAt(w.P, i, 0, 0) === k) return [x, y]; } return null; }
  function drop(w, p, list, x, y) { const L = []; list.forEach((q) => { for (let i = 0; i < q[1]; i++) { const c = P.nearest(w.P, x + (L.length % 4), y + (L.length >> 2), 0, 0, 0, 6); if (c >= 0) L.push(X.spawn(w, q[0], p, (c % w.N) * S + 512, Math.floor(c / w.N) * S + 512)); } }); return L; }
  // Đợt giặc: hiện ra ở rìa rồi kéo thẳng tới nhà người chơi.
  function wave(w, p, list, d) { const h = home(w, 1), c = land(w, h[0], h[1], d, 18, 40); if (!c) return []; const L = drop(w, p, list, c[0], c[1]); L.forEach((u) => { u.raid = 1; }); X.apply(w, { p: p, k: 'amove', ids: L.map((u) => u.i), x: h[0] * S + 512, y: h[1] * S + 512 }); return L; }
  function push(w, p) { if (w.t % 100) return; const h = home(w, 1), L = w.U.filter((u) => u.p === p && u.raid && u.o.k === 'idle'); if (L.length) X.apply(w, { p: p, k: 'amove', ids: L.map((u) => u.i), x: h[0] * S + 512, y: h[1] * S + 512 }); }
  const by = (c, a) => a[c.lv - 1]; // lấy số theo độ khó 1..3
  const YOU = (civ) => ({ name: 'Bạn', civ: civ, team: 1, color: 1, ai: 0 }), FOE = (name, civ, ai, color) => ({ name: name, civ: civ, team: 2, color: color || 2, ai: ai || 0 });
  const gone = (w) => !w.U.some((u) => u.p === 1 && u.t !== 'relic' && u.t !== 'fish') && !nb(w, 1, 'tc');
  const G = { tc: 'Giữ Nhà Chính, đừng để dân chết hết.' };

  const MIS = [
    { id: 'lua', n: 'Bếp lửa đầu tiên', civ: 'vanlang', cfg: { seed: 4101, type: 'plain', size: 80, start: 'low', age: 1, players: [YOU('vanlang')] },
      intro: ['Mùa lũ rút, Già Lạc dắt ba người trẻ xuống bãi đất ven rừng. Đất còn ướt, mà cỏ đã xanh.', '"Muốn thành làng thì phải có cái ăn trước, có mái nhà sau," Già nói rồi cắm cây gậy xuống đất. "Cắm ở đây."'],
      goals: [{ t: 'Hái 120 lương thực: chạm một người dân, rồi chạm bụi quả', ok: (w) => [Math.floor(me(w).k.f), 120] }, { t: 'Xây 2 Nhà Sàn: chọn dân, bấm Nhà Sàn, chạm chỗ đất trống rồi bấm Xây', ok: (w) => [nb(w, 1, 'house'), 2] }, { t: 'Có 8 dân: chạm Nhà Chính rồi bấm Dân', ok: (w) => [nu(w, 1, 'vil'), 8] }, { t: 'Xây Kho Thóc cạnh bụi quả', ok: (w) => [nb(w, 1, 'granary'), 1] }],
      say: [[4, 'Già Lạc', 'Cho cả ba người ra bụi quả đi. Bụng no rồi mới tính chuyện nhà cửa.'], [70, 'Già Lạc', 'Có gỗ thì dựng nhà sàn. Hết chỗ ngủ là không ai tới ở thêm đâu.']],
      win: 'Tối hôm ấy khói bếp bay lên từ ba mái nhà. Già Lạc đếm lại từng người, rồi gọi chỗ này là làng.' },

    { id: 'cop', n: 'Bóng cọp bên rừng', civ: 'vanlang', cfg: { seed: 4202, type: 'plain', size: 80, start: 'std', age: 1, players: [YOU('vanlang')] },
      intro: ['Đêm nào cũng có tiếng gầm ở bìa rừng. Sáng ra, vết chân to bằng miệng bát quanh chuồng gà.', '"Dân cầm rìu đi đốn củi thì được, đi đuổi cọp thì không," Già Lạc bảo. "Làng cần lính."'],
      init: (w, c) => { const h = w.pl[1].home; [3, 11, 19, 27].slice(0, by(c, [3, 4, 4])).forEach((d) => { const q = land(w, h[0], h[1], d, 14, 22); if (q) drop(w, 0, [['tiger', by(c, [1, 1, 2])]], q[0], q[1]).forEach((u) => { u.prey = 1; }); }); c.n = nu(w, 0, (u) => u.prey); },
      goals: [{ t: 'Xây Trại Lính', ok: (w) => [nb(w, 1, 'barracks'), 1] }, { t: 'Luyện 4 Lính Chùy', ok: (w, c) => { c.cl = Math.max(c.cl || 0, nu(w, 1, 'club')); return [c.cl, 4]; } }, { t: 'Hạ bầy cọp quanh làng: chọn lính, chạm vào cọp', ok: (w, c) => [c.n - nu(w, 0, (u) => u.prey), c.n] }],
      say: [[5, 'Già Lạc', 'Đi thành nhóm nghe con. Một người gặp cọp thì chạy, bốn người gặp cọp thì cọp chạy.']], win: 'Bốn tấm da cọp phơi trước sân. Từ đó trẻ con làng được ra suối chơi một mình.' },

    { id: 'da', n: 'Hòn đá mài', civ: 'vanlang', cfg: { seed: 4303, type: 'river', size: 80, start: 'std', age: 1, players: [YOU('vanlang'), FOE('Người bên kia sông', 'hung')], nobase2: 1 },
      intro: ['Cô Mị nhặt được hòn đá lạ ở lòng suối, mài một buổi thì sắc hơn mọi lưỡi rìu trong làng.', 'Người bên kia sông cũng nghe tin. Họ không sang để xin.'],
      goals: [{ t: 'Lên Thời Đá Mới: có đủ 2 công trình rồi bấm lên đời ở Nhà Chính', ok: (w) => [me(w).age, 2] }, { t: 'Xây Chợ', ok: (w) => [nb(w, 1, 'market'), 1] }, { t: 'Có 2 Ruộng Lúa', ok: (w) => [nb(w, 1, 'farm'), 2] }, { t: 'Đẩy lui 3 toán cướp', ok: (w, c) => [c.wv >= 3 ? 3 - (nu(w, 2) ? 1 : 0) : Math.max(0, (c.wv || 0) - (nu(w, 2) ? 1 : 0)), 3] }],
      say: [[6, 'Cô Mị', 'Đá này mài làm rìu thì chặt cây nhanh, mà làm giáo thì chẳng ai dám sang sông.']],
      tick: (w, c, H) => { const at = [5, 8, 11]; c.wv = c.wv || 0; if (c.wv < 3 && w.t >= at[c.wv] * MIN) { wave(w, 2, [['club', by(c, [2, 3, 4]) + c.wv], ['sling', by(c, [0, 1, 2])]], 6 + c.wv * 5); c.wv++; H.say('Cô Mị', c.wv === 1 ? 'Có người lạ lội qua khúc cạn! Gọi lính ra!' : 'Họ lại sang, lần này đông hơn!'); } push(w, 2); },
      win: 'Toán cuối cùng bỏ lại cả giáo mà chạy. Cô Mị nhặt lên xem, cười: "Lưỡi này cùn."' },

    { id: 'giong', n: 'Đứa trẻ làng Gióng', civ: 'vanlang', cfg: { seed: 4404, type: 'plain', size: 80, start: 'high', age: 2, players: [YOU('vanlang'), FOE('Giặc phương Bắc', 'thuong')], nobase2: 1 },
      intro: ['Giặc phương Bắc kéo xuống, đông như lá rừng. Sứ giả chạy khắp các làng gọi người.', 'Ở làng Gióng có đứa trẻ lên ba chưa biết nói. Nghe tiếng sứ giả, nó ngồi dậy đòi một con ngựa sắt.'],
      goals: [{ t: 'Giữ làng cho tới khi ngựa sắt rèn xong (12 phút)', ok: (w) => [Math.min(12, Math.floor(w.t / MIN)), 12] }, { t: 'Đánh tan toán giặc cuối cùng', ok: (w, c) => (c.hero ? !nu(w, 2) : false) }],
      say: [[5, 'Sứ giả', 'Lò rèn cần mười hai phút. Xin giữ làng tới lúc đó!'], [300, 'Bà mẹ', 'Cả làng góp gạo cho thằng bé. Ăn ba nong cơm rồi mà nó vẫn chưa no.'], [540, 'Sứ giả', 'Ngựa sắt đã có hình. Gắng thêm chút nữa!']],
      tick: (w, c, H) => { const n = c.wv || 0; if (!c.hero && w.t >= (2.5 + n * 1.5) * MIN && n < 6) { c.wv = n + 1; const k = by(c, [0.4, 0.7, 0.95]); wave(w, 2, [['club', Math.ceil((3 + n) * k)], ['bow', Math.floor(n * k)], ['scout', n > 2 ? Math.floor((n - 1) * k) : 0]], 22 + (n % 3) * 3); H.say('', 'Đợt giặc thứ ' + c.wv + ' đang tới từ phía Bắc.'); }
        if (!c.hero && w.t >= 12 * MIN) { c.hero = 1; const h = home(w, 1), L = drop(w, 1, [['cav', 5]], h[0] + 1, h[1] + 4); if (L[0]) { L[0].hp = 700; L[0].hero = 'Người Cưỡi Ngựa Sắt'; } wave(w, 2, [['club', by(c, [6, 9, 14])], ['bow', by(c, [2, 4, 8])], ['scout', by(c, [2, 3, 6])]], 24); H.say('Đứa trẻ', 'Mẹ ơi, con đi đánh giặc. Xong con về trời.'); } push(w, 2); },
      win: 'Người ta kể rằng ngựa sắt bay lên từ đỉnh núi, để lại những bụi tre cháy vàng dọc đường. Còn làng thì vẫn ở đó.' },

    { id: 'nuoc', n: 'Nước dâng', civ: 'champa', cfg: { seed: 4505, type: 'island', size: 80, start: 'high', age: 2, players: [YOU('champa'), FOE('Chúa Nước', 'phunam', 2, 7)], ai2: [1, 1, 2] },
      intro: ['Chúa Nước đòi cưới con gái già làng, không được thì dâng nước lên từng ngày. Đất liền chỉ còn là những hòn đảo.', '"Nước lên bao nhiêu thì mình đóng thuyền cao bấy nhiêu," người thợ mộc nói.'],
      goals: [{ t: 'Xây Bến Thuyền sát bờ nước', ok: (w) => [nb(w, 1, 'dock'), 1] }, { t: 'Có 3 thuyền cá để nuôi làng', ok: (w, c) => { c.fi = Math.max(c.fi || 0, nu(w, 1, 'fish')); return [c.fi, 3]; } }, { t: 'Đổ quân sang đảo và phá Nhà Chính của Chúa Nước', ok: (w) => !w.B.some((b) => b.p === 2 && b.t === 'tc') }],
      say: [[5, 'Thợ mộc', 'Thuyền chở quân luyện ở bến. Cho lính lên thuyền rồi bấm Đổ quân sang bờ bên kia.']], win: 'Nước rút trong một đêm. Mỗi năm nó lại lên một lần cho đỡ tức, nên làng nào cũng giữ sẵn thuyền.' },

    { id: 'oc', n: 'Thành Ốc', civ: 'aulac', cfg: { seed: 4606, type: 'plain', size: 104, start: 'max', age: 3, players: [YOU('aulac'), FOE('Quân Nam chinh', 'thuong', 0)], nobase2: 1 },
      intro: ['Tường xây ban ngày thì ban đêm đổ. Rùa Vàng nổi lên giữa sông bảo: đừng xây thẳng, hãy xây cuộn tròn như vỏ ốc.', 'Tin báo về: quân Nam chinh đã qua đèo, mang theo máy bắn đá.'],
      init: (w) => { const pl = w.pl[1]; pl.tech.wall1 = 1; pl.tech.watch = 1; }, goals: [{ t: 'Xây 30 ô tường: chọn dân, bấm Quân sự, rồi Tường, rồi kéo thành đường', ok: (w, c) => { c.wl = Math.max(c.wl || 0, nb(w, 1, 'wall')); return [c.wl, 30]; } }, { t: 'Xây 4 chòi canh', ok: (w, c) => { c.tw = Math.max(c.tw || 0, nb(w, 1, 'tower')); return [c.tw, 4]; } }, { t: 'Giữ thành qua 6 đợt đánh', ok: (w, c) => [Math.max(0, (c.wv || 0) - (nu(w, 2) ? 1 : 0)), 6] }],
      say: [[5, 'Rùa Vàng', 'Ba vòng tường thì giặc đi mỏi chân. Chòi canh đặt sau tường, đừng đặt trước.']],
      tick: (w, c, H) => { const n = c.wv || 0; if (n < 6 && w.t >= (6 + n * by(c, [3, 2.8, 2.5])) * MIN) { c.wv = n + 1; const k = by(c, [0.5, 0.75, 1.15]); wave(w, 2, [['club', Math.ceil(5 * k)], ['sword', Math.ceil((2 + n * 2) * k)], ['bow', Math.ceil((2 + n) * k)], ['stone', n > 1 ? Math.ceil((n - 1) * 0.7 * k) : 0]], (n * 11) % 32); H.say('Lính gác', 'Đợt thứ ' + c.wv + ' tới dưới chân thành!'); } push(w, 2); },
      win: 'Sáu đợt đánh, sáu lần lui. Người sau đứng trên gò đất cong cong ấy vẫn chỉ cho nhau: đây là miệng ốc.' },

    { id: 'no', n: 'Nỏ thần thất lạc', civ: 'aulac', cfg: { seed: 4707, type: 'lake', size: 104, start: 'low', age: 3, nobase: 1, relics: 1, players: [YOU('aulac'), FOE('Kẻ trộm nỏ', 'thuong')], nobase2: 1 },
      intro: ['Nỏ thần bị tráo. Lẫy nỏ, dây nỏ và cánh nỏ mỗi thứ giấu một nơi, có lính canh.', 'Không có làng, không có kho, chỉ có mấy chục người tin cẩn. Mất người nào là mất hẳn người ấy.'],
      init: (w, c) => { const h = w.pl[1].home; drop(w, 1, [['sword', 8], ['bow', 8], ['scout', 2], ['priest', 2], ['cav', by(c, [6, 4, 2])]], h[0], h[1]); w.U.filter((u) => u.t === 'relic').forEach((r, i) => { drop(w, 2, [['sword', by(c, [1, 2, 3])], ['bow', by(c, [2, 3, 4])], ['club', 2 + (i % 2)]], Math.floor(r.x / S) + 1, Math.floor(r.y / S) + 1).forEach((u) => { u.sc = 1; }); }); c.n = nu(w, 0, 'relic') + nu(w, 2, 'relic') + nu(w, 1, 'relic'); },
      goals: [{ t: 'Tìm và giữ đủ các mảnh nỏ (di vật): đưa quân tới sát bên, đừng để giặc lại gần', ok: (w, c) => [nu(w, 1, 'relic'), c.n] }],
      say: [[5, 'Cao Lỗ', 'Thầy tế chữa thương được, cứ để họ đi giữa hàng. Trinh kỵ đi trước dò đường.']], lose: (w) => !w.U.some((u) => u.p === 1 && u.t !== 'relic' && u.t !== 'priest'), loseT: 'Đội tìm nỏ không còn ai.',
      win: 'Lắp lại đủ ba mảnh, dây nỏ rung lên một tiếng. Cao Lỗ gói nó vào vải, dặn: "Từ nay ai hỏi thì bảo là mất rồi."' },

    { id: 'coi', n: 'Một cõi', civ: 'aulac', cfg: { seed: 4808, type: 'coast', size: 128, start: 'high', age: 2, relics: 0, wonder: 1, players: [YOU('aulac'), FOE('Đại tướng quân', 'thuong', 3, 2), FOE('Thủy sư', 'phunam', 2, 6), { name: 'Làng Gióng', civ: 'vanlang', team: 1, color: 4, ai: 3 }], ai2: [2, 3, 4], ai3: [1, 2, 3] },
      intro: ['Hai đạo quân cùng tới, một đạo theo đường núi, một đạo theo đường biển. Làng Gióng ở phía sau hứa giữ một mặt.', 'Già Lạc giờ không còn đi được nữa. Người ta cáng Già lên chỗ cao nhất để nhìn.'],
      goals: [{ t: 'Đánh bại cả hai đạo quân', ok: (w) => [(w.pl[2].dead ? 1 : 0) + (w.pl[3].dead ? 1 : 0), 2] }, { t: 'Hoặc xây xong Kỳ Quan', or: 1, ok: (w) => [nb(w, 1, 'wonder'), 1] }],
      say: [[5, 'Già Lạc', 'Làng Gióng đánh cùng mình đó con. Muốn góp của cho họ thì ra Chợ, bấm Cống nạp.']], judge: 1,
      win: 'Khói tan. Già Lạc xin nắm đất ở chỗ cây gậy ngày xưa, bóp nhẹ trong tay. "Cắm ở đây là đúng rồi," Già nói.' }];

  const get = (id) => MIS.find((m) => m.id === id);
  function create(id, lv) {
    const m = get(id), c = JSON.parse(JSON.stringify(m.cfg)); lv = lv || 2; if (c.ai2) c.players[1].ai = c.ai2[lv - 1]; if (c.ai3) c.players[2].ai = c.ai3[lv - 1]; if (c.relics == null) c.relics = 0; c.ruins = 0; if (c.wonder == null) c.wonder = 0; c.popMax = 100; c.cheat = 1; c.script = 1; c.mis = id; c.ms = { lv: lv, said: 0, done: [] };
    if (c.nobase2) { const g = M.toMap(M.generate({ seed: c.seed, type: c.type, size: c.size, players: c.players.length, teams: c.players.map((p) => p.team), relics: c.relics, ruins: 0 })); for (let i = 1; i < g.starts.length; i++) g.starts[i] = null; c.map = g; }
    const w = X.create(c); w.pl.forEach((p) => { if (p.i && p.i > 1 && p.team !== 1 && !p.ai) p.res = { f: 0, w: 0, s: 0, g: 0 }; }); if (m.init) m.init(w, w.opt.ms); w.ev.length = 0; return w;
  }
  const val = (r) => (Array.isArray(r) ? r[0] >= r[1] : !!r);
  /* Mỗi giây một lần sau X.step. H: { say(ai, lời), goal(i) }. Đặt w.over khi xong màn. */
  function tick(w, H) {
    const m = get(w.opt.mis); if (!m || w.over || w.t % X.TPS) return; const c = w.opt.ms, s = w.t / X.TPS;
    while (c.said < (m.say || []).length && s >= m.say[c.said][0]) { const q = m.say[c.said++]; H.say(q[1], q[2]); }
    if (m.tick) m.tick(w, c, H);
    let all = 1, alt = 0; m.goals.forEach((g, i) => { const ok = val(g.ok(w, c)); if (ok && !c.done[i]) { c.done[i] = 1; H.goal(i); } else if (!ok && c.done[i] && !g.keep) c.done[i] = 0; if (g.or) alt = alt || ok; else if (!ok) all = 0; });
    if (all || alt) { w.over = { team: 1, why: 'mis', t: w.t }; w.ev.push(['over', 1, 'mis']); return; }
    if (m.judge) for (let p = 2; p < w.pl.length; p++) if (!w.pl[p].dead && !nu(w, p, (u) => u.t !== 'fish' && u.t !== 'trade') && !w.B.some((b) => b.p === p && ['house', 'farm', 'wall', 'gate', 'tower'].indexOf(b.t) < 0)) { w.pl[p].dead = w.t; w.ev.push(['out', p, 'conq']); }
    if (m.lose ? m.lose(w, c) : gone(w)) { w.over = { team: 2, why: 'mis', t: w.t }; w.ev.push(['over', 2, 'mis']); }
  }
  const goals = (w) => { const m = get(w.opt.mis), c = w.opt.ms; return m.goals.map((g) => { const r = g.ok(w, c); return { t: g.t, ok: val(r), n: Array.isArray(r) && r[1] > 1 ? Math.min(r[0], r[1]) + '/' + r[1] : '' }; }); };
  const api = { MIS, get, create, tick, goals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.story = api;
})(typeof self !== 'undefined' ? self : globalThis);
