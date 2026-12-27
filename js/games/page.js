// Trang Trò chơi: sảnh (chọn game, tạo phòng, vào bằng mã, bảng thành tích), phòng chờ và bàn chơi. Dùng chung cho games.html và tests/games-preview.html.
window.VST = window.VST || {};
(function () {
  const GS = VST.gameServer;
  const esc = function (s) { return VST.escapeHtml(s == null ? '' : s); };
  const GAMES = [
    { id: 'tl', name: 'Tiến lên', sub: '4 người, luật miền Nam, có chặt 2 và tới trắng', art: ['Ah', 'Ks', 'Qd'] },
    { id: 'ph', name: 'Phỏm', sub: '2–4 người, ăn bài, hạ phỏm, gửi, móm, ù', art: ['7s', '7d', '7c'], sizes: [2, 3, 4] },
    { id: 'cp', name: 'Cờ tỷ phú xuyên Việt', sub: 'Bàn 3D 40 ô: mua đất, xây nhà, khách sạn, đấu giá, đổi đất, ra đảo', sizes: [2, 3, 4], rounds: VST.estate.ROUNDS, old: 'ty' },
    { id: 'ty', name: 'Cờ tỷ phú chứng khoán', sub: '2–4 người, mua công ty, thu cổ tức', sizes: [2, 3, 4], rounds: VST.tycoon.ROUNDS }, // bản cũ, chỉ còn để chơi chung cho tới khi máy chủ có luật mới (config.games.estate)
    { id: 'cv', duel: true, name: 'Cờ vua', sub: 'Bàn 3D, đủ luật, ba mức máy', sides: ['Trắng', 'Đen'] },
    { id: 'ct', duel: true, name: 'Cờ tướng', sub: 'Quân gỗ khắc chữ Hán hoặc chữ Việt, ba mức máy', sides: ['Đỏ', 'Đen'] },
    { id: 'vy', duel: true, name: 'Cờ vây', sub: 'Bàn 9, 13 và 19 đường, tự tính điểm', sides: ['Đen', 'Trắng'], bo: [9, 13, 19] },
  ];
  const isDuel = function (r) { return !!(GS.ENGINES[r.game] || {}).duel; };
  const RULES = {
    tl: ['<b>Mục tiêu:</b> đánh hết 13 lá trước. Thứ tự: 3 thấp nhất, 2 cao nhất; cùng số thì ♠ < ♣ < ♦ < ♥.',
      '<b>Bộ:</b> lá lẻ, đôi, ba lá, sảnh từ 3 lá (không có 2), tứ quý, từ 3 đôi thông. Đè bằng bộ cùng loại, cùng số lá, lá cao nhất lớn hơn.',
      '<b>Ván đầu:</b> ai có 3♠ đi trước và phải đánh bộ có 3♠. Các ván sau người nhất đi trước.',
      '<b>Bỏ lượt:</b> đã bỏ thì chờ hết vòng, trừ 4 đôi thông được chặt bất cứ lúc nào.',
      '<b>Chặt:</b> 3 đôi thông chặt một con 2; tứ quý chặt một con 2, đôi 2, 3 đôi thông; 4 đôi thông chặt cả tứ quý. Ba con 2 không bị chặt. Bị chặt: 2 đen mất 1, 2 đỏ mất 2, 3 đôi thông mất 3, tứ quý mất 4. Chặt chồng thì người bị chặt cuối trả hết.',
      '<b>Tới trắng:</b> sảnh rồng 3 đến A, tứ quý 2, năm đôi thông, sáu đôi. Thắng ngay, mỗi người trả 4.',
      '<b>Điểm:</b> nhất +3, nhì +1, ba −1, bét −3. Cóng (chưa đánh lá nào khi có người về nhất) xếp cuối và trả thêm 2. Thối 2 ở cuối ván: đen 1, đỏ 2. Đánh 2 để về vẫn được.'],
    ph: ['<b>Mục tiêu:</b> ghép phỏm (3–4 lá cùng số, hoặc từ 3 lá liền nhau cùng chất), lá lẻ còn ít điểm nhất. A là 1 điểm, J 11, Q 12, K 13.',
      '<b>Đi bài:</b> mỗi người 9 lá, người đi đầu 10 lá và đánh trước. Đến lượt thì bốc nọc hoặc ăn lá người trước vừa đánh, rồi đánh một lá. Mỗi người đúng 4 lượt.',
      '<b>Ăn:</b> chỉ ăn khi ghép được phỏm; mỗi phỏm một lá ăn, tối đa 3 lá, không được phá phỏm đã ăn. Người bị ăn trả 1, 2, 3 điểm theo lá thứ mấy; ăn cây chốt (lượt cuối) trả 4.',
      '<b>Hạ và gửi:</b> lượt 4 đánh xong, bài tự hạ theo cách còn ít điểm nhất rồi tự gửi lá lẻ vào phỏm đã hạ trên bàn.',
      '<b>Ù:</b> có 9 lá trong phỏm thì thắng ngay, mỗi người trả 5. Ù khan: chia xong không có hai lá nào gần nhau. Cho một người ăn đủ 3 lá rồi người đó ù thì đền cả làng.',
      '<b>Điểm:</b> nhì trả 1, ba trả 2, bét trả 3, móm (không có phỏm) trả 4, đều cho người nhất. Bằng điểm thì ai hạ trước đứng trên.'],
    cp: ['<b>Mục tiêu:</b> làm chủ nhiều đất nhất và không phá sản. Chơi tới khi còn một người, hoặc hết số vòng đã chọn thì ai có tổng tài sản cao nhất thắng.',
      '<b>Đi:</b> đổ 2 xúc xắc. Qua Bắt đầu nhận ' + VST.estate.SALARY + '. Đổ đôi được đi tiếp, ba lần đôi liền thì bị ra đảo.',
      '<b>Mua đất:</b> dừng ở ô chưa có chủ thì mua, không mua thì cả bàn đấu giá. Dừng ở đất người khác thì trả tiền thuê.',
      '<b>Xây nhà:</b> đủ cả nhóm cùng màu mới xây được, xây đều các ô, đủ 4 nhà thì lên khách sạn. Đủ nhóm mà chưa xây thì tiền thuê gấp đôi.',
      '<b>Đảo hoang:</b> muốn về phải đổ được mặt 1 hoặc 6; hoặc thuê thuyền ' + VST.estate.FINE + ', hoặc dùng thẻ Thuyền về. Quá 3 lượt thì phải trả tiền thuyền.',
      '<b>Bến ga, nhà máy:</b> càng có nhiều càng thu cao. Nhà máy thu theo số chấm vừa đổ.',
      '<b>Đổi đất:</b> tới lượt mình, đề nghị đổi đất và tiền với một người, tối đa ' + VST.estate.MAX_TRADE + ' lần mỗi lượt.',
      '<b>Thiếu tiền:</b> bán nhà lấy lại nửa giá, cầm cố đất lấy nửa giá đất (đang cầm thì không thu tiền thuê). Vẫn thiếu thì phá sản, đất về tay chủ nợ.',
      '<b>Quán trà đá:</b> thuế và tiền phạt gom vào hũ, ai dừng đúng ô này được cả hũ.',
      '<b>Điểm xếp hạng:</b> 4 người +4, +1, −1, −4; 3 người +3, 0, −3; 2 người +2, −2.'],
    ty: ['<b>Mục tiêu:</b> hết số phiên đã chọn, ai có tổng tài sản (điểm đang có cộng giá trị công ty) cao nhất thì thắng. Mọi công ty đều là tên đặt ra.',
      '<b>Đi:</b> đổ 2 xúc xắc, đi theo chiều kim đồng hồ. Qua Mở cửa phiên nhận ' + VST.tycoon.SALARY + ' điểm, đổ đôi thưởng ' + VST.tycoon.DOUBLE + '.',
      '<b>Công ty:</b> dừng ở công ty chưa có chủ thì được mua; của người khác thì trả cổ tức; của mình thì được nâng hạng (Niêm yết → Vốn hóa lớn → Đầu ngành).',
      '<b>Chỉ số ngành:</b> bắt đầu 100. Tin nóng, khối ngoại, quỹ ETF làm chỉ số lên xuống; giá, cổ tức, giá bán lại đi theo chỉ số. Giữ đủ cả ngành thì cổ tức nhân ' + String(VST.tycoon.FULL).replace('.', ',') + '.',
      '<b>Thiếu điểm:</b> đến lượt mình có thể bán công ty (được 75% giá trị). Phải trả mà không đủ thì hệ thống tự bán, hết công ty vẫn thiếu thì rời cuộc chơi.',
      '<b>Điểm xếp hạng:</b> 4 người +4, +1, −1, −4; 3 người +3, 0, −3; 2 người +2, −2.'],
  };

  Object.assign(RULES, VST.duelRules);
  // o: { local, online (null = chưa bật), code (mã phòng mở sẵn) }
  function GamesPage(root, o) {
    const nets = { local: o.local, online: o.online || null };
    let net = null, id = null, me = -1, room = null, hand = null, table = null, unwatch = null, unlobby = null;
    let queue = [], running = false, lastN = 0, gen = 0, asked = 0, sayAt = 0, skew = 0;
    const PREF = 'vst.games.pref.v1', LEVELS = ['', 'Dễ', 'Vừa', 'Khó'];
    const pref = { size: { ph: 4, ty: 4, cp: 4 }, rounds: 40, level: 2, min: 10, bo: 9, side: -1 };
    try { const x = JSON.parse(localStorage.getItem(PREF) || '{}'); if (x.size) Object.assign(pref.size, x.size); if (VST.estate.ROUNDS.indexOf(x.rounds) >= 0) pref.rounds = x.rounds; if (LEVELS[x.level]) pref.level = x.level; ['min', 'bo', 'side'].forEach(function (k) { if (typeof x[k] === 'number') pref[k] = x[k]; }); } catch (e) { /* dùng mặc định */ }
    root.classList.add('gm');

    // ---------- Chữ báo ngắn ----------
    const toastEl = document.createElement('div');
    toastEl.className = 'gm-toast'; toastEl.setAttribute('role', 'status'); toastEl.hidden = true;
    let toastT = 0;
    function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.hidden = true; }, 2600); }

    // ---------- Sảnh ----------
    function art(g) {
      if (g.duel) return '<canvas class="gm-art du-thumb" data-g="' + g.id + '" aria-hidden="true"></canvas>';
      if (g.id === 'cp') return '<svg class="gm-art cp" viewBox="0 0 78 62" aria-hidden="true"><path d="M39 20 74 38 39 57 4 38z" fill="#7fc25f"/><path d="M4 38 39 57 74 38v4L39 61 4 42z" fill="#8a5a30"/><path d="M39 20 74 38l-7 3.6L32 23.7z" fill="#e23b3b"/><path d="M39 20 4 38l7 3.6 35-17.9z" fill="#f4cf2f"/><path d="M34 14h13v24l-6.500 3.400L34 38z" fill="#fff6e3"/><path d="M47 14v24l-6.500 3.400V17z" fill="#e4d5b5"/><path d="m34 14 6.500-3.500L47 14l-6.500 3.400z" fill="#3b82f6"/><path d="M35.500 19.500h3.200v3h-3.200zm0 6h3.200v3h-3.200zm0 6h3.200v3h-3.200z" fill="#7cc3ea"/><path d="M18 32h9v8l-4.500 2.300L18 40z" fill="#fff6e3"/><path d="m16.500 32.500 6-5.500 6 5.500-6 3z" fill="#e2483d"/></svg>';
      const R = { A: 11, K: 10, Q: 9, 7: 4 }, S = { s: 0, c: 1, d: 2, h: 3 };
      return '<span class="gm-art">' + g.art.map(function (x) { return VST.gameCard(R[x[0]] * 4 + S[x[1]]); }).join('') + '</span>';
    }
    function seg(k, g, list, cur, fmt) {
      return '<span class="seg gm-seg" role="group">' + list.map(function (v) { return '<button type="button" data-set="' + k + '" data-g="' + g + '" data-v="' + v + '" aria-pressed="' + (v === cur) + '" class="' + (v === cur ? 'active' : '') + '">' + fmt(v) + '</button>'; }).join('') + '</span>';
    }
    // Đế Chế Việt là trang riêng (dungnuoc.html, js/dn-*.js), ở sảnh chỉ là một ô như các game khác.
    function empire() {
      const go = function (q, t, c) { return '<a class="btn' + c + '" href="dungnuoc.html' + q + '" target="_top">' + t + '</a>'; };
      return '<article class="panel gm-game gm-dc"><span class="gm-art"><img src="' + (o.img || 'img/') + 'de-che.svg" alt="" width="62" height="62"></span><div class="gm-gt"><h2>Đế Chế Việt</h2><p>Dàn trận thời cổ: khai thác, xây làng, lên 4 đời, đánh máy hoặc chơi chung 2–4 người</p></div>' +
        '<div class="gm-opts"></div><div class="gm-btns">' + go('', 'Chơi với máy', ' btn-primary') + go('?mo=chung', 'Chơi chung', '') + go('?mo=truyen', 'Cốt truyện', ' gm-ghost') + '</div></article>';
    }
    function lobby(msg) {
      leaveView();
      root.dataset.view = 'lobby';
      root.innerHTML = '<div class="gm-lobby"><section class="gm-games">' + GAMES.filter(function (g) { return g.id !== ((VST.config.games || {}).board3d ? 'ty' : 'cp'); }).map(function (g) {
        const wait = g.old && !(VST.config.games || {}).estate; // máy chủ chưa có luật mới: chơi chung tạm dùng bản cũ
        return '<article class="panel gm-game" data-g="' + g.id + '">' + art(g) + '<div class="gm-gt"><h2>' + g.name + '</h2><p>' + g.sub + '</p></div>' +
          '<div class="gm-opts">' + (g.sizes ? seg('size', g.id, g.sizes, pref.size[g.id], function (v) { return v + ' người'; }) : '') + (g.rounds ? seg('rounds', g.id, g.rounds, pref.rounds, function (v) { return v ? v + ' vòng' : 'Tới cùng'; }) : '') + (g.duel ? (g.bo ? seg('bo', g.id, g.bo, pref.bo, function (v) { return v + '×' + v; }) : '') + '<span class="gm-lv"><small>Giờ</small>' + seg('min', g.id, [0, 5, 10, 30], pref.min, function (v) { return v ? v + "'" : 'Không'; }) + '</span><span class="gm-lv"><small>Bạn cầm</small>' + seg('side', g.id, [0, 1, -1], pref.side, function (v) { return v < 0 ? 'Ngẫu nhiên' : g.sides[v]; }) + '</span>' : '') + '<span class="gm-lv"><small>Máy</small>' + seg('level', g.id, [1, 2, 3], pref.level, function (v) { return LEVELS[v]; }) + '</span></div>' +
          '<div class="gm-btns"><button type="button" class="btn btn-primary" data-do="solo" data-g="' + g.id + '">Chơi với máy</button>' +
          (nets.online && (!g.duel || nets.online.duel) ? '<button type="button" class="btn" data-do="create" data-g="' + (wait ? g.old : g.id) + '">' + (wait ? 'Tạo phòng (bàn cũ)' : 'Tạo phòng') + '</button>' : '') +
          '<button type="button" class="btn gm-ghost" data-do="rules" data-g="' + g.id + '">Luật chơi</button></div></article>';
      }).join('') + empire() + '</section><section class="gm-lists"><div class="panel gm-online"><h2>Phòng đang mở</h2>' +
        (nets.online ? '<form class="gm-code"><input class="input" name="code" maxlength="5" placeholder="Mã phòng, ví dụ K7M2P" aria-label="Mã phòng" autocomplete="off" autocapitalize="characters"><button class="btn" type="submit">Vào phòng</button></form>' : '') +
        '<div class="gm-rooms"><p class="state-msg is-loading">Đang tải…</p></div></div>' +
        (nets.online ? '<div class="panel gm-board"><h2>Thành tích</h2><div class="gm-scores"><p class="state-msg is-loading">Đang tải…</p></div></div>' : '') + '</section></div>';
      root.appendChild(toastEl);
      if (msg) toast(msg);
      VST.duelThumbs(root);
      refresh();
      if (nets.online) { let t = 0; unlobby = nets.online.watchLobby(function () { clearTimeout(t); t = setTimeout(refresh, 400); }); }
      if (o.onLobby) o.onLobby(root);
    }
    async function refresh() {
      if (root.dataset.view !== 'lobby') return;
      const el = root.querySelector('.gm-rooms'), sc = root.querySelector('.gm-scores'), my = gen;
      const mine = (await nets.local.list()).rooms.filter(function (r) { return r.status === 'play'; });
      let on = { rooms: [], scores: [] }, err = '';
      if (nets.online) { try { on = await nets.online.list(); } catch (e) { err = 'Chưa đọc được danh sách phòng, kiểm tra mạng rồi mở lại trang.'; } }
      if (my !== gen || root.dataset.view !== 'lobby') return;
      const gname = function (r) { const g = GAMES.find(function (x) { return x.id === r.game; }); return g ? g.name : ''; };
      const line = function (r, k) {
        const uid = nets[k].user.uid, inside = r.seats.some(function (s) { return s.uid === uid; }), hum = r.seats.filter(function (s) { return !s.bot; });
        const free = r.status === 'wait' ? r.seats.length < r.opts.size : r.seats.some(function (s) { return s.bot; });
        return '<li><div><b>' + gname(r) + '</b><small>' + (k === 'local' ? 'Đang chơi dở với máy' : esc(hum.map(function (s) { return s.name; }).join(', ')) + ' · ' + (r.status === 'wait' ? r.seats.length + '/' + r.opts.size + ' người, đang chờ' : 'đang chơi')) + '</small></div>' +
          '<button type="button" class="btn btn-sm' + (inside ? ' btn-primary' : '') + '" data-do="enter" data-net="' + k + '" data-id="' + r.id + '"' + (inside || free ? '' : ' data-watch="1"') + '>' + (inside ? 'Chơi tiếp' : free ? 'Vào chơi' : 'Xem') + '</button></li>';
      };
      const rows = mine.map(function (r) { return line(r, 'local'); }).concat(on.rooms.filter(function (r) { return r.status !== 'done' && gname(r); }).map(function (r) { return line(r, 'online'); }));
      el.innerHTML = (err ? '<p class="state-msg is-error">' + err + '</p>' : '') + (rows.length ? '<ul>' + rows.join('') + '</ul>' : err ? '' : '<p class="state-msg is-empty">' + (nets.online ? 'Chưa có phòng nào. Tạo phòng rồi gửi mã cho mọi người.' : 'Chơi chung giữa các tài khoản sắp mở. Giờ bạn chơi được với máy.') + '</p>');
      if (sc) {
        const by = {};
        on.scores.forEach(function (s) { const x = by[s.user_id] = by[s.user_id] || { name: s.name, plays: 0, wins: 0, points: 0 }; x.plays += s.plays; x.wins += s.wins; x.points += s.points; x.name = s.name; });
        const list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.points - a.points; });
        sc.innerHTML = list.length ? '<table class="gm-tbl"><thead><tr><th>Người chơi</th><th>Ván</th><th>Nhất</th><th>Điểm</th></tr></thead><tbody>' + list.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td>' + x.plays + '</td><td>' + x.wins + '</td><td><b class="' + (x.points > 0 ? 'up' : x.points < 0 ? 'down' : '') + '">' + (x.points > 0 ? '+' : '') + x.points + '</b></td></tr>'; }).join('') + '</tbody></table>'
          : '<p class="state-msg is-empty">Chưa có ván nào giữa hai tài khoản trở lên.</p>';
      }
    }
    function rules(g) {
      const d = document.createElement('dialog');
      d.className = 'gm-dlg';
      d.innerHTML = '<h2>Luật ' + GAMES.find(function (x) { return x.id === g; }).name + '</h2><ul>' + RULES[g].map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul><p class="gm-who">Điểm chỉ để vui giữa các tài khoản, không đổi ra tiền.</p><button type="button" class="btn btn-primary">Đã hiểu</button>';
      d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('button')) d.close(); });
      d.addEventListener('close', function () { d.remove(); });
      root.appendChild(d);
      if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    }

    // ---------- Vào / ra phòng ----------
    function leaveView() {
      gen++;
      if (unwatch) { unwatch(); unwatch = null; }
      if (unlobby) { unlobby(); unlobby = null; }
      queue = []; running = false; if (table && table.destroy) table.destroy(); table = null; room = null; hand = null; id = null; me = -1; net = null; asked = 0; sayAt = 0;
    }
    function enter(k, r) {
      if (!r || r.err) { toast(r ? r.err : 'Chưa vào được phòng.'); return false; }
      leaveView();
      net = nets[k]; id = r.room.id;
      unwatch = net.watch(id, remote);
      room = r.room; me = r.me; hand = r.hand; lastN = room.view.seq; if (r.now) skew = r.now - Date.now();
      if (room.status === 'wait') waiting(); else { play(); syncNow(); }
      return true;
    }
    async function busyCall(btn, fn) {
      if (btn) btn.disabled = true;
      try { return await fn(); } finally { if (btn) btn.disabled = false; }
    }
    function top(extra) {
      const g = GAMES.find(function (x) { return x.id === room.game; });
      return '<div class="gm-bar"><button type="button" class="btn btn-sm" data-do="leave">← Sảnh</button><b class="gm-bn">' + g.name + '</b>' +
        (net.kind === 'online' ? '<button type="button" class="btn btn-sm gm-ghost" data-do="copy" title="Chép link vào phòng">Mã ' + esc(room.code) + '</button>' : '') + (extra || '') +
        '<button type="button" class="btn btn-sm gm-ghost" data-do="rules" data-g="' + room.game + '">Luật</button></div>';
    }
    function waiting() {
      root.dataset.view = 'wait';
      const host = net.user.uid === room.host, free = room.opts.size - room.seats.length;
      root.innerHTML = '<div class="gm-room">' + top() + '<section class="panel gm-wait"><p>Mã phòng</p><strong class="gm-bigcode">' + esc(room.code) + '</strong><button type="button" class="btn" data-do="copy">Chép link gửi mọi người</button>' +
        '<ul>' + room.seats.map(function (s) { return '<li><span class="gm-av">' + esc(s.name.charAt(0).toUpperCase()) + '</span>' + esc(s.name) + (s.uid === room.host ? ' <small>chủ phòng</small>' : '') + '</li>'; }).join('') +
        Array.from({ length: free }, function () { return '<li class="free"><span class="gm-av">+</span>' + (isDuel(room) ? 'Chờ đối thủ vào phòng' : 'Chỗ trống, máy sẽ ngồi nếu không có ai') + '</li>'; }).join('') + '</ul>' +
        (host ? '<button type="button" class="btn btn-primary" data-do="start"' + (free && isDuel(room) ? ' disabled' : '') + '>Bắt đầu' + (free && !isDuel(room) ? ' (thêm ' + free + ' máy)' : '') + '</button>' : '<p class="gm-who">Chờ chủ phòng bắt đầu…</p>') + (isDuel(room) ? '' : '<p class="gm-who">Máy ngồi thay ở mức ' + LEVELS[room.opts.level || 3].toLowerCase() + '</p>') + '</section></div>';
      root.appendChild(toastEl);
    }
    const name = function (i) { const s = room && room.seats[i]; return !s ? '' : i === me ? 'Bạn' : s.name; };
    function sayOf(i) { return room.view.say && room.view.say.s === i && Date.now() - sayAt < 4000 ? '<span class="gm-say">' + esc(GS.SAY[room.view.say.k]) + '</span>' : ''; }
    function seatHtml(i, x) {
      const s = room.seats[i] || {}, say = sayOf(i);
      return '<div class="gm-seat' + (x.on ? ' on' : '') + (s.away ? ' away' : '') + (i === me ? ' me' : '') + (x.cls ? ' ' + x.cls : '') + '" data-p="' + i + '">' +
        '<span class="gm-av">' + esc((s.name || '?').replace(/^Máy /, '').charAt(0).toUpperCase()) + (x.on ? '<svg class="gm-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/></svg>' : '') + '</span>' +
        '<span class="gm-sn"><b>' + esc(name(i)) + '</b><small>' + (s.away ? 'máy đi thay' : room.game === 'ty' ? (s.score ? 'xếp hạng ' + (s.score > 0 ? '+' : '') + s.score : '&nbsp;') : (s.score > 0 ? '+' : '') + (s.score || 0) + ' điểm') + '</small></span><span class="gm-st">' + (x.tags || '') + '</span>' + say + (x.extra ? '<div class="gm-ex">' + x.extra + '</div>' : '') + '</div>';
    }
    function play() {
      if (table && table.destroy) table.destroy();
      root.dataset.view = 'play';
      root.innerHTML = '<div class="gm-room g-' + room.game + '">' + top('<span class="gm-clock" role="timer"></span>') + '<div class="gm-away" hidden></div><div class="gm-table"></div>' +
        (net.kind === 'online' ? '<div class="gm-says" role="group" aria-label="Nói nhanh">' + GS.SAY.map(function (t, k) { return '<button type="button" data-say="' + k + '">' + t + '</button>'; }).join('') + '</div>' : '') + '<div class="gm-over" hidden></div></div>';
      root.appendChild(toastEl);
      const ctx = { flat: o.flat, sayOf: sayOf, me: me, game: room.game, room: function () { return room; }, name: name, seatHtml: seatHtml, toast: toast, now: function () { return Date.now() + skew; },
        send: async function (mv) { const my = gen, r = await net.call({ a: 'act', id: id, move: mv }); if (my !== gen) return { gone: true }; if (r.err) toast(r.err); else receive(r, true); return r; } };
      if (table && table.destroy) table.destroy();
      table = isDuel(room) ? VST.DuelTable(root.querySelector('.gm-table'), ctx) : room.game === 'cp' ? VST.EstateTable(root.querySelector('.gm-table'), ctx) : room.game === 'ty' ? VST.TycoonTable(root.querySelector('.gm-table'), ctx) : VST.CardTable(root.querySelector('.gm-table'), ctx);
    }

    // ---------- Nhận trạng thái mới ----------
    // Kết quả trả thẳng cho lệnh của mình (có bài trên tay).
    function receive(r, own) {
      if (!r || !r.room || r.room.id !== id) return;
      if (room && r.room.version < room.version) return;
      const was = room.status, meWas = me;
      if (r.now) skew = r.now - Date.now();
      room = r.room; me = r.me; if (r.hand) hand = r.hand;
      if (room.status === 'wait') { waiting(); return; }
      if (was === 'wait' || !table || meWas !== me) { play(); if (was === 'wait') lastN = 0; }
      const fresh = room.view.ev.filter(function (e) { return e.n > lastN; });
      if (fresh.length && fresh[0].n > lastN + 1) { lastN = room.view.seq; queue = []; syncNow(); return; }
      lastN = room.view.seq;
      queue = queue.concat(fresh);
      if (!running) run(); else flags();
    }
    // Phòng đổi do người khác: cần bài của mình thì hỏi lại máy chủ, không thì dùng luôn phần công khai.
    async function remote(r) {
      if (!room || r.id !== id) return;
      if (r.gone) { lobby('Phòng đã đóng.'); return; }
      if (r.version <= room.version) return;
      const uid = net.user.uid, seat = r.seats.findIndex(function (s) { return s.uid === uid; });
      const need = r.status === 'play' && seat >= 0 && r.game !== 'ty' && r.game !== 'cp' && !isDuel(r) && (seat !== me || r.view.ev.some(function (e) { return e.n > lastN && (e.t === 'deal' || e.s === me && /play|draw|eat|discard|lay|send/.test(e.t)); }) || !hand);
      if (need) {
        const my = gen, x = await net.call({ a: 'get', id: id });
        if (my !== gen) return;
        if (!x.err) receive(x);
        return;
      }
      receive({ room: r, me: seat, hand: null });
    }
    async function run() {
      const my = gen;
      running = true;
      while (queue.length) {
        const e = queue.shift();
        if (e.t === 'deal') { closeOver(); if (table.reset) table.reset(room.view.g); }
        if (/^(sit|leave|away|back)$/.test(e.t)) { sysNote(e); continue; }
        const ms = GS.stepMs(room.game, e, queue.length + 1) * (table.pace ? table.pace() : 1);
        table.event(e, hand, ms);
        await new Promise(function (ok) { setTimeout(ok, ms); });
        if (my !== gen) return;
      }
      running = false;
      syncNow();
    }
    function sysNote(e) {
      if (e.s === me && e.t !== 'away') return;
      const n = name(e.s);
      toast(e.t === 'sit' ? e.name + ' vào ngồi thay máy' : e.t === 'leave' ? (e.name || n) + ' đã rời bàn' : e.t === 'away' ? n + (e.s === me ? ' để hết giờ, máy đi thay' : ' hết giờ, máy đi thay') : n + ' đã quay lại');
    }
    function syncNow() {
      if (!table || !room.view.g) return;
      table.sync(room.view.g, hand);
      flags();
      if (room.view.g.over) openOver(); else closeOver();
    }
    function flags() {
      const el = root.querySelector('.gm-away');
      if (!el) return;
      const s = me >= 0 && room.seats[me], free = me < 0 && room.seats.some(function (x) { return x.bot; });
      el.hidden = isDuel(room) || !(s && s.away) && !free;
      if (!el.hidden) el.innerHTML = free ? '<span>Bạn đang xem ván này.</span><button type="button" class="btn btn-sm btn-primary" data-do="sit">Ngồi vào chỗ của máy</button>' : '<span>Máy đang đi thay bạn.</span><button type="button" class="btn btn-sm btn-primary" data-do="back">Tôi quay lại</button>';
      if (room.view.say && room.view.say.at !== flags.at) { flags.at = room.view.say.at; sayAt = Date.now(); if (!running) table.redraw(); setTimeout(function () { if (table && !running) table.redraw(); }, 4100); }
    }
    function openOver() {
      const el = root.querySelector('.gm-over'), g = room.view.g;
      if (el && table.over) { const k = room.view.deal + '.' + (room.view.again || []).length; if (el.dataset.k !== k) { el.dataset.k = k; el.innerHTML = table.over(); el.hidden = false; } return; }
      if (!el || !el.hidden) return;
      const ord = g.order || g.out, w = ord[0];
      el.innerHTML = '<div class="panel gm-res"><h2>' + (w === me ? 'Bạn thắng!' : esc(name(w)) + ' thắng') + (g.win ? ' · ' + esc(g.win) : '') + '</h2><ol>' + ord.map(function (i) {
        const d = g.delta[i], t = table.detail(i, g);
        return '<li class="' + (i === me ? 'me' : '') + '"><span class="gm-av" data-p="' + i + '">' + esc((room.seats[i].name || '?').replace(/^Máy /, '').charAt(0).toUpperCase()) + '</span><span class="gm-sn"><b>' + esc(name(i)) + '</b><small>' + t + '</small></span>' +
          '<b class="gm-dl ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '+' : '') + d + '</b><small class="gm-tot">tổng ' + room.seats[i].score + '</small><div class="gm-ex">' + table.reveal(i, g) + '</div></li>';
      }).join('') + '</ol><div class="gm-btns">' + (me >= 0 ? '<button type="button" class="btn btn-primary" data-do="next">Ván mới</button>' : '') + '<button type="button" class="btn" data-do="hideover">Xem bàn</button></div><p class="gm-who gm-auto"></p></div>';
      el.hidden = false;
    }
    function closeOver() { const el = root.querySelector('.gm-over'); if (el) { el.hidden = true; el.innerHTML = ''; el.dataset.k = ''; } }

    // ---------- Đồng hồ lượt ----------
    const timer = setInterval(function () {
      if (!root.isConnected) { clearInterval(timer); leaveView(); return; }
      if (!room || room.status !== 'play' || !room.deadline || document.hidden) { const c = root.querySelector('.gm-clock'); if (c) c.textContent = ''; return; }
      const left = room.deadline - Date.now(), over = room.view.g && room.view.g.over, el = root.querySelector('.gm-clock'), auto = root.querySelector('.gm-auto');
      if (el) { el.textContent = running || over || table && table.own ? '' : Math.max(0, Math.ceil(left / 1000)) + 's'; el.classList.toggle('low', left < 8000); }
      if (auto) auto.textContent = left > 0 ? 'Tự chia ván mới sau ' + Math.ceil(left / 1000) + ' giây.' : 'Đang chia bài…';
      if (me >= 0 && left < -700 - me * 700 && Date.now() - asked > 4000) {
        asked = Date.now();
        const my = gen;
        net.call({ a: 'tick', id: id }).then(function (r) { if (my === gen && !r.err && r.room.version > room.version) receive(r); });
      }
    }, 500);

    // ---------- Nút ----------
    root.addEventListener('click', async function (e) {
      const st = e.target.closest('[data-set]');
      if (st) { const v = +st.dataset.v; if (st.dataset.set === 'size') pref.size[st.dataset.g] = v; else pref[st.dataset.set] = v; try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch (x) { /* chỉ không nhớ lần sau */ } (/^(level|min|side)$/.test(st.dataset.set) ? root.querySelectorAll('[data-set="' + st.dataset.set + '"]') : st.parentNode.querySelectorAll('button')).forEach(function (b) { const on = b.dataset.v === st.dataset.v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }); return; }
      const sy = e.target.closest('[data-say]');
      if (sy) { const my = gen, r = await net.call({ a: 'say', id: id, k: +sy.dataset.say }); if (my === gen && !r.err) receive(r); return; }
      const b = e.target.closest('[data-do]');
      if (!b) return;
      const k = b.dataset.do, g = b.dataset.g;
      if (k === 'rules') rules(g);
      else if (k === 'solo') busyCall(b, async function () {
        const n = nets.local;
        for (const r of (await n.list()).rooms) await n.store.remove(r.id); // chỉ giữ một ván với máy
        const c = await n.call({ a: 'create', game: g, size: pref.size[g], rounds: pref.rounds, level: pref.level, min: pref.min, bo: pref.bo, side: pref.side });
        const r = c.err ? c : await n.call({ a: 'start', id: c.room.id });
        if (enter('local', r) && !r.err) { closeOver(); queue = room.view.ev.slice(); run(); }
      });
      else if (k === 'create') busyCall(b, async function () { enter('online', await nets.online.call({ a: 'create', game: g, size: pref.size[g], rounds: pref.rounds, level: pref.level, min: pref.min, bo: pref.bo, side: pref.side })); });
      else if (k === 'enter') busyCall(b, async function () { const n = b.dataset.net; enter(n, await nets[n].call({ a: b.dataset.watch ? 'get' : 'join', id: b.dataset.id })); });
      else if (k === 'start') busyCall(b, async function () { const my = gen, r = await net.call({ a: 'start', id: id }); if (my !== gen) return; if (r.err) toast(r.err); else receive(r); });
      else if (k === 'next') busyCall(b, async function () { const my = gen, r = await net.call({ a: 'next', id: id }); if (my !== gen) return; if (r.err) toast(r.err); else receive(r); });
      else if (k === 'sit') busyCall(b, async function () { const my = gen, r = await net.call({ a: 'join', id: id }); if (my !== gen) return; if (r.err) toast(r.err); else { receive(r); syncNow(); } });
      else if (k === 'back') busyCall(b, async function () { const my = gen, r = await net.call({ a: 'back', id: id }); if (my !== gen) return; if (r.err) toast(r.err); else { receive(r); flags(); } });
      else if (k === 'hideover') { const el = root.querySelector('.gm-over'); el.hidden = true; const x = root.querySelector('.gm-acts, .ty-acts'); if (table && table.redraw) table.redraw(); if (x) x.innerHTML = '<button type="button" class="btn btn-primary" data-do="next">Ván mới</button>'; }
      else if (k === 'copy') {
        const link = new URL('index.html', location.href).href.split('?')[0].split('#')[0] + '#games?room=' + room.code;
        try { await navigator.clipboard.writeText(link); toast('Đã chép link vào phòng.'); } catch (x) { toast('Mã phòng: ' + room.code); }
      } else if (k === 'leave') {
        const n = net, rid = id, seated = me >= 0;
        // Chơi với máy: giữ ván để chơi tiếp, không cần rời phòng.
        if ((n.kind === 'online' || room && isDuel(room)) && seated) n.call({ a: 'leave', id: rid }).then(function () { refresh(); });
        lobby(n.kind === 'online' && seated && room && room.status === 'play' && !room.view.g.over ? (isDuel(room) ? 'Đồng hồ của bạn vẫn chạy, vào lại để đánh tiếp.' : 'Máy đi thay bạn, vào lại lúc nào cũng được.') : '');
      }
    });
    root.addEventListener('submit', async function (e) {
      if (!e.target.closest('.gm-code')) return;
      e.preventDefault();
      join(e.target.querySelector('input').value);
    });
    async function join(code) {
      if (!nets.online) { toast('Chơi chung giữa các tài khoản sắp mở.'); return; }
      if (!/^[a-z0-9]{5}$/i.test(String(code).trim())) { toast('Mã phòng gồm 5 chữ hoặc số.'); return; }
      enter('online', await nets.online.call({ a: 'join', code: code }));
    }

    lobby();
    if (o.code) join(o.code);
    return { join: join, lobby: lobby, state: function () { return { room: room, me: me, hand: hand, running: running, queue: queue.length }; } };
  }

  VST.GamesPage = GamesPage;
  VST.gameRules = RULES;
})();
