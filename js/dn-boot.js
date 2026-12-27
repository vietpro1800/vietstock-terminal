// Khởi động trang Đế Chế Việt (tên cũ Dựng Nước, dungnuoc.html): kiểm đăng nhập, cần mục quyền Trò chơi ('games'), rồi mở màn chọn trận.
VST.auth.guard().then(function (ctx) {
  const home = function () { window.location.href = VST.auth.pageUrl('index.html') + '#games'; };
  if (!VST.auth.canOpen(ctx.profile, 'games')) { window.location.replace(VST.auth.pageUrl('index.html')); return; }
  const p = ctx.profile, name = p.display_name || String(p.email || '').split('@')[0] || 'Bạn', cfg = { back: home, ctx: ctx };
  if (VST.auth.client) { // chơi mạng: kênh Realtime theo mã phòng để bắt tay rồi nối thẳng, không ghi gì vào bảng
    cfg.me = { uid: ctx.user.id, name: name };
    cfg.bus = function (code, st) { return DN.mesh(DN.Net.supaBus(VST.auth.client, code, st), { ledger: new DN.Ledger(ctx.user.id, window.localStorage) }); };
    cfg.link = function (code) { return location.origin + location.pathname + '?room=' + code; };
    cfg.net = function (host, o) { DN.lobby(host, cfg, o); };
  }
  if (VST.seen) VST.seen.start(VST.auth.client, 'dungnuoc'); // lần online gần nhất, xem ở trang Quản trị
  const root = document.getElementById('dn-root'), room = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  if (room && cfg.net) { history.replaceState(null, '', location.pathname); DN.lobby(root, cfg, DN.loadOpt(), room); } else { // ?mo=chung | truyen: ô ở sảnh Trò chơi mở thẳng phòng chung hoặc cốt truyện
    const mo = new URLSearchParams(location.search).get('mo'); if (mo) history.replaceState(null, '', location.pathname);
    if (mo === 'chung' && cfg.net) cfg.net(root, DN.loadOpt()); else if (mo === 'truyen' && DN.tales) { root.classList.add('dn'); DN.tales(root, cfg); } else DN.start(root, cfg);
  }
});
