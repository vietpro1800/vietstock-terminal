// Khởi động trang Dựng Nước (dungnuoc.html): kiểm đăng nhập, cần mục quyền Trò chơi ('games'), rồi mở màn chọn trận.
VST.auth.guard().then(function (ctx) {
  const home = function () { window.location.href = VST.auth.pageUrl('index.html') + '#games'; };
  if (!VST.auth.canOpen(ctx.profile, 'games')) { window.location.replace(VST.auth.pageUrl('index.html')); return; }
  DN.start(document.getElementById('dn-root'), { back: home, ctx: ctx });
});
