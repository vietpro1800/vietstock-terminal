// Khối "Kết nối Claude" ở trang Quản trị: admin tạo, đổi, tắt mã của máy chủ MCP riêng (edge function vst-mcp, mục 17 supabase/schema.sql).
// Mã thật chỉ hiện một lần ngay sau khi tạo, chỉ nằm trên màn hình: không lưu trong trình duyệt, không ghi vào console.
//   VST.mcpKey.view(info, now?)  → { state, text } (thuần, có kiểm thử); VST.mcpKey.mount(ô, client, địa chỉ hàm)
(function () {
  const VST = (window.VST = window.VST || {});
  const two = (n) => String(n).padStart(2, '0');
  function at(iso) {
    const d = new Date(iso);
    return isNaN(d) ? '' : two(d.getHours()) + ':' + two(d.getMinutes()) + ' ' + two(d.getDate()) + '/' + two(d.getMonth() + 1);
  }
  // info: undefined = máy chủ chưa có hàm; null = chưa tạo mã; dòng của mcp_key_info.
  function view(info) {
    if (info === undefined) return { state: 'none', text: 'Máy chủ chưa bật phần này.' };
    if (!info) return { state: 'off', text: 'Chưa có địa chỉ nào đang dùng.' };
    return { state: 'on', text: 'Đang bật từ ' + at(info.created_at) + (info.last_at ? ', Claude hỏi gần nhất ' + at(info.last_at) + ', hôm nay ' + (info.today_n || 0) + ' lượt' : ', Claude chưa hỏi lần nào') + '.' };
  }
  const esc = (s) => VST.escapeHtml(s);
  const field = (label, value, hint) => '<div class="mk-f"><label>' + label + (hint ? ' <span class="dim">' + hint + '</span>' : '') +
    '<input class="input" readonly value="' + esc(value) + '"></label><button type="button" class="btn btn-sm" data-copy>Sao chép</button></div>';

  function mount(el, client, url) {
    let info, key = '', busy = false, err = '';
    function draw() {
      const v = view(info);
      el.innerHTML = '<p class="mk-s' + (v.state === 'on' ? ' is-on' : '') + '"><i class="seen-dot" aria-hidden="true"></i>' + esc(v.text) + '</p>' +
        (err ? '<p class="mk-e" role="alert">' + esc(err) + '</p>' : '') +
        (key ? '<div class="mk-new" role="status"><p><b>Chỉ hiện lần này.</b> Chép vào Claude luôn; đóng trang là mất, khi đó bấm "Đổi mã" để lấy mã mới. Đừng gửi cho ai.</p>' +
          field('Địa chỉ', url) + field('Mã', key, '(dán vào ô API key khi Claude hỏi cách đăng nhập)') +
          field('Địa chỉ kèm mã', url + '/' + key, '(chỉ dùng khi Claude không có ô API key, chọn No sign-in)') + '</div>' : '') +
        (v.state === 'none' ? '' : '<div class="mk-b"><button type="button" class="btn btn-sm' + (info ? '' : ' btn-primary') + '" data-a="new"' + (busy ? ' disabled' : '') + '>' + (info ? 'Đổi mã' : 'Tạo địa chỉ') + '</button>' +
          (info ? '<button type="button" class="btn btn-sm btn-danger" data-a="off"' + (busy ? ' disabled' : '') + '>Tắt</button>' : '') + '</div>');
    }
    async function load() {
      const r = await client.rpc('mcp_key_info');
      if (r.error) { if (!/PGRST202|42883/.test(r.error.code || '')) err = VST.auth ? VST.auth.errorMessage(r.error) : 'Không tải được.'; info = undefined; }
      else info = (r.data || [])[0] || null;
      draw();
    }
    async function act(a) {
      if (busy || (a === 'new' && info && !window.confirm('Đổi mã? Claude đang dùng mã cũ sẽ không lấy được số nữa cho tới khi bạn dán mã mới.')) ||
        (a === 'off' && !window.confirm('Tắt kết nối? Claude sẽ không lấy được số từ web nữa.'))) return;
      busy = true; err = ''; draw();
      try {
        const r = await client.rpc(a === 'new' ? 'mcp_new_key' : 'mcp_key_off');
        if (r.error) throw r.error;
        key = a === 'new' ? String(r.data) : '';
      } catch (e) { err = VST.auth ? VST.auth.errorMessage(e) : 'Có lỗi, thử lại.'; }
      busy = false;
      await load();
    }
    el.addEventListener('click', async function (e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a) { act(b.dataset.a); return; }
      if (!b.hasAttribute('data-copy')) return;
      const i = b.closest('.mk-f').querySelector('input');
      let ok = false;
      try { await navigator.clipboard.writeText(i.value); ok = true; } catch (x) { i.focus(); i.select(); try { ok = document.execCommand('copy'); } catch (y) { ok = false; } }
      b.textContent = ok ? 'Đã chép' : 'Giữ vào ô để chép';
      setTimeout(function () { b.textContent = 'Sao chép'; }, 2000);
    });
    return load();
  }
  VST.mcpKey = { view: view, mount: mount };
})();
