// Trang đăng nhập / đăng ký / quên mật khẩu, và màn hình chờ duyệt / bị khóa.
(function () {
  const auth = VST.auth;
  const client = auth.client;
  const $ = (sel) => document.querySelector(sel);
  const MIN_PASSWORD = 8;

  // Video nền: người dùng bật "giảm chuyển động" thì dừng ở ảnh đầu.
  const hzVideo = $('#hz-video');
  if (hzVideo && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    hzVideo.removeAttribute('autoplay');
    hzVideo.pause();
  }
  // Đặt video sao cho viền mặt trời mọc (ở ~16% chiều cao khung 16:9, video phủ kín theo chiều ngang, căn mép trên) nằm
  // ngay dưới tiêu đề: màn rộng cách đáy tiêu đề ~110px; màn hẹp ở giữa khe tiêu đề – thẻ đăng nhập.
  // Màn rộng nhưng thấp (laptop 14" ~730px): thu nhỏ tiêu đề và thẻ đăng nhập theo chiều cao (CSS zoom) để chúng không che
  // hết Trái Đất. Thẻ không nhỏ hơn 0,8 để ô nhập/nút vẫn cao ~40px.
  let headZoom = 1;
  function fitHero() {
    const w = window.innerWidth, h = window.innerHeight, root = document.documentElement.style;
    headZoom = w >= 1000 ? Math.min(1, Math.max(0.62, h / 1050)) : 1;
    const cardZoom = w >= 1000 ? Math.min(1, Math.max(0.8, h / 1000)) : 1;
    root.setProperty('--hz-head', headZoom.toFixed(3));
    root.setProperty('--hz-card', cardZoom.toFixed(3));
  }
  function placeVideo() {
    if (!hzVideo) return;
    fitHero();
    const w = window.innerWidth, h = window.innerHeight;
    const head = $('.hero-head').getBoundingClientRect(), card = $('.auth-card').getBoundingClientRect();
    const sy = window.scrollY;
    const target = w >= 1000 ? head.bottom + sy + 110 * headZoom : (head.bottom + card.top) / 2 + sy + 24;
    let top = h * 0.3;
    for (let i = 0; i < 6; i++) {
      const scale = Math.max(w / 1920, (h - top) / 1080);
      top = Math.min(h * 0.7, Math.max(0, target - 0.16 * 1080 * scale));
    }
    hzVideo.style.top = Math.round(top) + 'px';
    hzVideo.style.height = Math.round(h - top) + 'px';
  }
  // Bầu trời sao tĩnh (không chuyển động): vẽ một lần theo devicePixelRatio cho nét, vẽ lại khi đổi kích thước.
  // Vị trí sao theo tỷ lệ màn hình + bộ sinh số ngẫu nhiên có hạt giống cố định → lần tải nào cũng cùng một bầu trời.
  const starCanvas = $('#hz-stars');
  function drawStars() {
    if (!starCanvas || !starCanvas.getContext) return;
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 3);
    starCanvas.width = Math.round(w * dpr);
    starCanvas.height = Math.round(h * dpr);
    const ctx = starCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let seed = 20260117;
    const rnd = function () {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const tints = ['255,255,255', '255,255,255', '214,228,255', '255,236,210'];
    const count = Math.round(w * h / 2300);
    for (let i = 0; i < count; i++) {
      const x = rnd() * w, y = rnd() * h, k = rnd(), tint = tints[Math.floor(rnd() * tints.length)];
      let r, a;
      if (k < 0.82) { r = 0.35 + rnd() * 0.4; a = 0.35 + rnd() * 0.45; }
      else if (k < 0.97) { r = 0.75 + rnd() * 0.4; a = 0.7 + rnd() * 0.3; }
      else { r = 1.1 + rnd() * 0.5; a = 1; }
      if (r > 1) {
        // Sao sáng: quầng mờ quanh tâm.
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
        g.addColorStop(0, 'rgba(' + tint + ',' + (a * 0.35) + ')');
        g.addColorStop(1, 'rgba(' + tint + ',0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(' + tint + ',' + a + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawStars();
  placeVideo();
  window.addEventListener('resize', function () { placeVideo(); drawStars(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeVideo);

  // Lỗi đi kèm link trong email (ví dụ link hết hạn) nằm ở phần # của URL.
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const linkError = hashParams.get('error_code') || hashParams.get('error');

  document.querySelectorAll('[data-goto]').forEach(function (btn) {
    btn.addEventListener('click', function () { hideMsg(); show(btn.dataset.goto); });
  });
  document.querySelectorAll('[data-action="signout"]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      try { await client.auth.signOut({ scope: 'local' }); } catch (e) { /* bỏ qua */ }
      hideMsg();
      show('login');
    });
  });
  document.querySelectorAll('[data-action="recheck"]').forEach(function (btn) {
    btn.addEventListener('click', function () { route(true); });
  });

  auth.enhancePasswordFields();
  $('#login-form').addEventListener('submit', onLogin);
  $('#signup-form').addEventListener('submit', onSignup);
  $('#forgot-form').addEventListener('submit', onForgot);

  if (!client) {
    show('login');
    showMsg('Không tải được thư viện đăng nhập. Kiểm tra kết nối Internet rồi tải lại trang.', 'error');
    return;
  }

  if (linkError) {
    history.replaceState(null, '', window.location.pathname);
    showMsg(auth.errorMessage({ code: hashParams.get('error_code'), message: hashParams.get('error_description') || '' }), 'error');
  }
  route(false);

  // Xem phiên hiện tại và đưa người dùng đến đúng chỗ.
  async function route(manual) {
    let session;
    try {
      const s = await client.auth.getSession();
      session = s.data && s.data.session;
    } catch (e) {
      show('login');
      showMsg(auth.errorMessage(e), 'error');
      return;
    }
    if (!session) { show('login'); return; }

    let profile;
    try {
      profile = await auth.getProfile(session.user.id);
    } catch (e) {
      show('login');
      showMsg(auth.errorMessage(e), 'error');
      return;
    }

    if (profile && profile.status === 'active') {
      window.location.replace(auth.pageUrl('index.html'));
      return;
    }
    document.querySelectorAll('.js-email').forEach(function (el) { el.textContent = session.user.email; });
    if (profile && profile.status === 'locked') { hideMsg(); show('locked'); return; }
    show('pending');
    if (manual) showMsg('Tài khoản vẫn đang chờ duyệt.', 'info');
    else if (!linkError) hideMsg();
  }

  async function onLogin(e) {
    e.preventDefault();
    const f = e.target;
    const email = f.email.value.trim();
    const password = f.password.value;
    if (!email || !password) return showMsg('Vui lòng nhập email và mật khẩu.', 'error');
    await busy(f, async function () {
      const res = await client.auth.signInWithPassword({ email: email, password: password });
      if (res.error) return showMsg(auth.errorMessage(res.error), 'error');
      f.password.value = '';
      hideMsg();
      await route(false);
    });
  }

  async function onSignup(e) {
    e.preventDefault();
    const f = e.target;
    const email = f.email.value.trim();
    const password = f.password.value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return showMsg('Địa chỉ email không hợp lệ.', 'error');
    if (password.length < MIN_PASSWORD) return showMsg('Mật khẩu cần ít nhất ' + MIN_PASSWORD + ' ký tự.', 'error');
    if (password !== f.password2.value) return showMsg('Hai mật khẩu không khớp.', 'error');
    await busy(f, async function () {
      const res = await client.auth.signUp({
        email: email,
        password: password,
        options: { emailRedirectTo: auth.pageUrl('login.html') },
      });
      if (res.error) return showMsg(auth.errorMessage(res.error), 'error');
      f.reset();
      hideMsg();
      if (res.data && res.data.session) {
        // Supabase đang tắt xác nhận email: vào thẳng màn chờ duyệt.
        await route(false);
      } else {
        $('#check-email-addr').textContent = email;
        show('check-email');
      }
    });
  }

  async function onForgot(e) {
    e.preventDefault();
    const f = e.target;
    const email = f.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return showMsg('Địa chỉ email không hợp lệ.', 'error');
    await busy(f, async function () {
      const res = await client.auth.resetPasswordForEmail(email, { redirectTo: auth.pageUrl('reset-password.html') });
      if (res.error) return showMsg(auth.errorMessage(res.error), 'error');
      showMsg('Nếu email này đã đăng ký, bạn sẽ nhận được link đặt lại mật khẩu trong vài phút. Xem cả thư mục Spam/Quảng cáo.', 'success');
    });
  }

  // ---------- Tiện ích giao diện ----------

  function show(view) {
    document.querySelectorAll('[data-view]').forEach(function (el) { el.hidden = el.dataset.view !== view; });
    const first = document.querySelector('[data-view="' + view + '"] input');
    if (first && window.innerWidth >= 600) first.focus();
  }

  function showMsg(text, kind) {
    const el = $('#msg');
    el.textContent = text;
    el.className = 'auth-msg ' + (kind || 'info');
    el.hidden = false;
  }

  function hideMsg() { $('#msg').hidden = true; }

  // Báo Caps Lock đang bật dưới ô mật khẩu (tránh gõ sai mật khẩu mà không biết).
  document.querySelectorAll('input[name="password"], input[name="password2"]').forEach(function (input) {
    const label = input.closest('.field');
    if (!label) return;
    const note = document.createElement('p');
    note.className = 'field-caps';
    note.setAttribute('role', 'status');
    note.textContent = 'Caps Lock đang bật';
    note.hidden = true;
    label.insertAdjacentElement('afterend', note);
    function check(e) {
      if (e && typeof e.getModifierState === 'function') note.hidden = !e.getModifierState('CapsLock');
    }
    input.addEventListener('keydown', check);
    input.addEventListener('keyup', check);
    input.addEventListener('blur', function () { note.hidden = true; });
  });

  async function busy(form, fn) {
    const btn = form.querySelector('button[type="submit"]');
    const label = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-busy');
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Đang xử lý…';
    try {
      await fn();
    } catch (err) {
      showMsg(auth.errorMessage(err), 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-busy');
      btn.textContent = label;
    }
  }
})();
