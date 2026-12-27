// Khởi động trang Dựng Nước (dungnuoc.html): kiểm đăng nhập, cần mục quyền Trò chơi ('games'), rồi mở màn chọn trận.
VST.auth.guard().then(function (ctx) {
  const home = function () { window.location.href = VST.auth.pageUrl('index.html') + '#games'; };
  if (!VST.auth.canOpen(ctx.profile, 'games')) { window.location.replace(VST.auth.pageUrl('index.html')); return; }
  const p = ctx.profile, name = p.display_name || String(p.email || '').split('@')[0] || 'Bạn', cfg = { back: home, ctx: ctx };
  if (VST.auth.client) { // chơi mạng: kênh Realtime theo mã phòng, không ghi gì vào bảng
    cfg.me = { uid: ctx.user.id, name: name };
    cfg.bus = function (code, st) { return DN.Net.supaBus(VST.auth.client, code, st); };
    cfg.link = function (code) { return location.origin + location.pathname + '?room=' + code; };
    cfg.net = function (host, o) { DN.lobby(host, cfg, o); };
  }
  const root = document.getElementById('dn-root'), room = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  if (room && cfg.net) { history.replaceState(null, '', location.pathname); DN.lobby(root, cfg, DN.loadOpt(), room); } else DN.start(root, cfg);
});
