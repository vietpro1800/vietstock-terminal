// Khởi động trang Trò chơi (games.html). Chơi online bật khi VST.config.games.online = true (bảng game_* và hàm vst-games đã có trên Supabase).
VST.auth.guard().then(function (ctx) {
  const $ = function (id) { return document.getElementById(id); };
  VST.auth.mountUserBar($('user-bar'), ctx.profile, 'games');
  $('status-dot').className = 'dot ok';
  $('status-text').textContent = 'Sẵn sàng';
  const cfg = VST.config.games || {};
  const p = ctx.profile, name = p.display_name || String(p.email || '').split('@')[0] || 'Bạn';
  const codeOf = function (q) { return (new URLSearchParams(q || '').get('room') || '').toUpperCase(); };
  const page = VST.GamesPage($('gm-root'), {
    local: VST.gameNet.local(),
    online: cfg.online && VST.auth.client ? VST.gameNet.online(VST.auth.client, { uid: ctx.user.id, name: name }) : null,
    code: codeOf(location.search),
  });
  VST.pageNav = function (q) { const c = codeOf(q); if (c) page.join(c); };
});
