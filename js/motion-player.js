// Trình xem bản tin động: phủ cả màn hình, vẽ từng khung bằng js/motion*.js ngay trên máy người xem (không tải video, không máy chủ). Tệp này và các tệp motion* chỉ nạp khi bấm "Xem bản tin".
//   VST.motionPlayer.open({ kind: 'market' | 'symbol', name, collect, audio }): collect() → Promise dữ liệu (js/motion-data.js) hoặc ném lỗi có câu tiếng Việt;
//   mp4 = false thì ẩn nút xuất tệp (mặc định theo VST.config.overview.motionExport).
//   audio = AudioContext tạo sẵn ngay trong lần bấm (trình duyệt chỉ cho phát tiếng khi có thao tác của người dùng), có thể null.
// Dọc 9:16 khi màn hình cao hơn rộng, ngang 16:9 khi ngược lại, xoay máy thì tự đổi. Chạm nửa trái / phải: cảnh trước / sau; chạm giữa: dừng / chạy; phím: cách, ← →, M, Esc.
// Nút bảng màu: bốn bộ màu (VST.motionNews.THEMES), đổi ngay tại chỗ đang xem, nhớ ở vst.motion.v1 (chung bản thị trường và từng mã). Nút tải xuống: xuất MP4 bằng js/motion-export.js, chỉ nạp khi bấm.
// Trong khung ứng dụng thì gắn vào trang ngoài cùng để phủ cả thanh trên, thanh dưới (iPhone không cho trang web tự xin toàn màn hình).
window.VST = window.VST || {};

(function () {
  const KEY = 'vst.motion.v1';
  const I = {
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/>', pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
    prev: '<path d="M5 5h2.5v14H5zM19 5.8v12.4a.8.8 0 0 1-1.25.66L8.6 12.66a.8.8 0 0 1 0-1.32l9.15-6.2A.8.8 0 0 1 19 5.8z"/>', next: '<path d="M16.5 5H19v14h-2.5zM5 5.8v12.4a.8.8 0 0 0 1.25.66l9.15-6.2a.8.8 0 0 0 0-1.32l-9.15-6.2A.8.8 0 0 0 5 5.8z"/>',
    on: '<path d="M4 9v6h4l5 4.5v-15L8 9zM16 8.2a5 5 0 0 1 0 7.6l1.2 1.3a6.8 6.8 0 0 0 0-10.2zM18.6 5.4l-1.2 1.3a7 7 0 0 1 0 10.6l1.2 1.3a8.8 8.8 0 0 0 0-13.2z"/>', off: '<path d="M4 9v6h4l5 4.5v-15L8 9zM21 9.4 19.6 8 17.5 10.1 15.4 8 14 9.4l2.1 2.1L14 13.6l1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1z"/>',
    dl: '<path d="M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v2H4z"/>',
    x: '<path d="M18.3 7.1 16.9 5.7 12 10.6 7.1 5.7 5.7 7.1l4.9 4.9-4.9 4.9 1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9z"/>', again: '<path d="M12 5V1.8L7 6l5 4.2V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/>',
  };
  const svg = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>';
  const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  let cur = null;
  const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(saved(), o))); } catch (e) { /* bỏ qua */ } };

  function hostDoc() { try { const d = window.top.document; if (d && d.body && window.top.location.origin === location.origin) return d; } catch (e) { /* khác nguồn */ } return document; }

  function open(o) {
    if (cur) cur.close();
    const doc = hostDoc(), win = doc.defaultView, back = document.activeElement;
    const el = doc.createElement('div');
    el.className = 'mvp'; el.tabIndex = -1; el.style.cssText = 'position:fixed;inset:0;z-index:2147480000;background:#01040a;color:#eef2f8';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Bản tin động ' + o.name);
    el.innerHTML = '<canvas width="2" height="2" role="img" aria-label="Bản tin động ' + VST.escapeHtml(o.name) + '" hidden></canvas><p class="mvp-msg" role="status">Đang gom số liệu…</p>' +
      '<button type="button" class="mvp-replay" data-a="again" hidden>' + svg('again') + 'Xem lại</button>' +
      '<button type="button" class="mvp-x" data-a="close" aria-label="Đóng">' + svg('x') + '</button>' +
      '<div class="mvp-bar" hidden><button type="button" data-a="prev" aria-label="Cảnh trước">' + svg('prev') + '</button><button type="button" data-a="play" aria-label="Dừng">' + svg('pause') + '</button><button type="button" data-a="next" aria-label="Cảnh sau">' + svg('next') + '</button>' +
      '<input type="range" class="mvp-seek" min="0" max="1000" value="0" aria-label="Tua"><span class="mvp-time"></span><button type="button" data-a="sound" aria-label="Tắt tiếng">' + svg('on') + '</button>' +
      '<button type="button" data-a="color" aria-label="Đổi màu" aria-expanded="false"><i class="mvp-dot"></i></button><button type="button" data-a="file" aria-label="Xuất file MP4">' + svg('dl') + '</button></div>' +
      '<div class="mvp-pal" role="radiogroup" aria-label="Màu bản tin" hidden></div><div class="mvp-exp" role="group" aria-label="Xuất file MP4" hidden></div>';
    const css = style(doc);
    doc.body.appendChild(el);
    const $ = (s) => el.querySelector(s), cv = $('canvas'), ctx = cv.getContext('2d', { alpha: false }), bar = $('.mvp-bar'), pal = $('.mvp-pal'), exp = $('.mvp-exp'), seek = $('.mvp-seek'), msg = $('.mvp-msg');
    let film = null, data = null, theme = '', job = null, t = 0, playing = false, last = 0, raf = 0, dead = false, view = { wide: false, pad: 0 }, idle = 0, dirty = true, shrink = 1, slow = 0, frames = 0, wake = null;
    const st = { fps: 0 };

    // ---------- tiếng ----------
    let muted = !!saved().muted, tap = '';
    const ac = o.audio || null; let buf = null, node = null, gain = null, t0 = 0;
    function silence() { if (!node) return; const n = node, g = gain; node = null; try { g.gain.setTargetAtTime(0, ac.currentTime, 0.02); n.stop(ac.currentTime + 0.12); } catch (e) { /* đã dừng */ } }
    function sound() {
      silence();
      if (!ac || !buf || muted || !playing || t >= film.duration - 0.05) return;
      if (ac.state !== 'running' && ac.resume) ac.resume().catch(function () {});
      node = ac.createBufferSource(); gain = ac.createGain(); node.buffer = buf; node.connect(gain); gain.connect(ac.destination);
      gain.gain.setValueAtTime(0, ac.currentTime); gain.gain.linearRampToValueAtTime(0.8, ac.currentTime + 0.12);
      node.start(0, t); t0 = ac.currentTime - t;
    }
    const drift = () => (node && ac.state === 'running' ? Math.abs(ac.currentTime - t0 - t) : 0);
    function showSound() { const b = $('[data-a="sound"]'); b.hidden = !ac; b.innerHTML = svg(muted ? 'off' : 'on'); b.setAttribute('aria-label', muted ? 'Bật tiếng' : 'Tắt tiếng'); }

    // ---------- khung hình ----------
    function size() {
      const w = el.clientWidth || win.innerWidth, h = el.clientHeight || win.innerHeight, wide = w > h * 1.05, R = wide ? 16 / 9 : 9 / 16;
      const cw = Math.min(w, h * R), ch = cw / R, px = Math.min(cw * (win.devicePixelRatio || 1), wide ? 1920 : 1080) * shrink, W = Math.max(2, Math.round(px / 2) * 2), H = Math.round(W / R);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
      view = { wide: wide, pad: !wide && (h - ch) / 2 < 50 && (w - cw) / 2 < 50 ? 54 * 1080 / cw : 0 }; // chừa chỗ nút Đóng khi hình chạm mép trên
      dirty = true;
    }
    function step(now) {
      raf = win.requestAnimationFrame(step);
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now;
      if (!film || job) return; // đang xuất tệp: nhường máy cho việc vẽ từng khung
      if (playing) {
        t += dt; dirty = true;
        if (drift() > 0.2) sound();
        // Máy vẽ không kịp thì giảm độ phân giải (hiệu ứng giữ nguyên).
        frames++; if (dt > 0.03) slow++; if (frames >= 90) { st.fps = Math.round(frames / (now - st.at) * 1000) || 0; if (slow > 45 && shrink > 0.55) { shrink *= 0.8; size(); } frames = slow = 0; st.at = now; el.dataset.fps = st.fps + ' · ' + cv.width + '×' + cv.height; }
        if (t >= film.duration) { t = film.duration; stop(true); }
      }
      if (!dirty) return;
      dirty = false; film.draw(ctx, t, view);
      if (doc.activeElement !== seek || playing) seek.value = Math.round(t / film.duration * 1000);
      $('.mvp-time').textContent = mmss(t) + ' / ' + mmss(film.duration);
      seek.setAttribute('aria-valuetext', mmss(t) + ' trên ' + mmss(film.duration));
    }
    const scene = () => { let k = 0; while (k < film.marks.length - 1 && t >= film.marks[k + 1] - 0.001) k++; return k; };
    function buttons() { const b = $('[data-a="play"]'); b.innerHTML = svg(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Dừng' : 'Chạy'); }
    function play() { if (!film) return; if (t >= film.duration - 0.02) t = 0; playing = true; frames = slow = 0; st.at = last = win.performance.now(); $('.mvp-replay').hidden = true; buttons(); sound(); nap(); keepAwake(true); }
    function stop(end) { playing = false; silence(); buttons(); show(); $('.mvp-replay').hidden = !end; keepAwake(false); }
    function go(v) { t = Math.max(0, Math.min(film.duration, v)); dirty = true; $('.mvp-replay').hidden = true; if (playing) sound(); }
    function jump(d) { const k = scene(); if (d > 0) go(k + 1 < film.marks.length ? film.marks[k + 1] : film.duration); else go(t - film.marks[k] > 1.5 ? film.marks[k] : film.marks[Math.max(0, k - 1)]); show(); if (playing) nap(); }
    // Thanh điều khiển tự ẩn khi đang chạy.
    function show() { el.classList.remove('is-idle'); clearTimeout(idle); }
    function nap() { show(); idle = setTimeout(function () { if (playing && pal.hidden && exp.hidden) el.classList.add('is-idle'); }, 2200); }
    // Giữ màn hình không tắt trong lúc xem (nếu trình duyệt hỗ trợ).
    function keepAwake(on) { try { if (on && win.navigator.wakeLock && !wake) win.navigator.wakeLock.request('screen').then(function (w) { if (dead || !(playing || job)) w.release(); else wake = w; }, function () {}); else if (!on && wake) { wake.release(); wake = null; } } catch (e) { /* bỏ qua */ } }

    // ---------- màu ----------
    const list = () => Object.keys(VST.motionNews.THEMES), T = (k) => Object.assign({}, VST.motionNews.base, VST.motionNews.THEMES[k]);
    const face = (k) => { const c = T(k); return 'background:linear-gradient(' + (c.diag ? '150deg' : '180deg') + ',' + c.bg2 + ',' + (c.bgMid || c.bg) + ' 55%,' + c.bg + ');--k:' + c.key; };
    function paint(k) { // dựng lại phim từ cùng số liệu: mốc cảnh giữ nguyên nên chạy tiếp đúng chỗ, nhạc không ngắt
      theme = VST.motionNews.theme(k); film = VST.motionNews[o.kind](JSON.parse(JSON.stringify(data))); dirty = true;
      const b = $('[data-a="color"]'), n = VST.motionNews.THEMES[theme].name; b.setAttribute('aria-label', 'Đổi màu, đang là ' + n); b.firstChild.style.cssText = face(theme);
      pal.innerHTML = list().map((q) => '<button type="button" role="radio" data-a="theme" data-k="' + q + '" aria-checked="' + (q === theme) + '"><i class="mvp-dot" style="' + face(q) + '"></i><span>' + VST.motionNews.THEMES[q].name + '</span></button>').join('');
    }
    function palette(on) { if (pal.hidden === !on) return; pal.hidden = !on; $('[data-a="color"]').setAttribute('aria-expanded', String(on)); if (on) { const c = pal.querySelector('[aria-checked="true"]'); if (c && tap !== 'touch') c.focus(); } if (playing) nap(); }

    // ---------- xuất MP4 ----------
    const EX = () => VST.motionExport, mb = (n) => (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
    let wideOut = false, url = '';
    const sheet = (title, body, btns) => { exp.innerHTML = '<h2>' + title + '</h2>' + body + '<div class="mvp-row">' + btns + '</div>'; exp.hidden = false; const f = exp.querySelector('.is-main, button'); if (f) f.focus(); };
    const btn = (a, s, main) => '<button type="button" data-a="' + a + '"' + (main ? ' class="is-main"' : '') + '>' + s + '</button>';
    function fileClose() { if (job) return; exp.hidden = true; if (url) { const u = url; url = ''; setTimeout(() => URL.revokeObjectURL(u), 60000); } if (playing) nap(); }
    async function file() {
      if (job) return;
      palette(false); if (playing) stop(); wideOut = view.wide;
      sheet('Xuất file MP4', '<p>Đang kiểm tra trình duyệt…</p>', btn('fileclose', 'Đóng'));
      let s; try { await Promise.all(['motion-mp4.js', 'motion-export.js'].map(VST.openMotion.load)); s = await EX().support(wideOut); } catch (e) { s = { ok: false, why: e.message }; }
      if (dead || exp.hidden) return;
      if (!s.ok) { sheet('Xuất file MP4', '<p>' + VST.escapeHtml(s.why) + '</p>', btn('fileclose', 'Đóng', true)); return; }
      sheet('Xuất file MP4', '<div class="mvp-dir" role="radiogroup" aria-label="Khổ hình">' + [[false, 'Dọc', '1080 × 1920'], [true, 'Ngang', '1920 × 1080']].map((q) => '<button type="button" role="radio" data-a="dir" data-w="' + (q[0] ? 1 : 0) + '" aria-checked="' + (q[0] === wideOut) + '"><b>' + q[1] + '</b><span>' + q[2] + '</span></button>').join('') + '</div>' +
        '<p>Màu ' + VST.escapeHtml(VST.motionNews.THEMES[theme].name) + ', dài ' + mmss(film.duration) + (s.audio ? ', có nhạc.' : '. Trình duyệt này không ghi được tiếng nên file sẽ không có nhạc.') + '</p><p>Giữ màn hình mở và ở lại trang này tới khi xong.</p>', btn('fileclose', 'Đóng') + btn('make', 'Xuất file', true));
    }
    async function make() {
      if (job) return;
      const me = job = { stop: false }; keepAwake(true);
      sheet('Đang xuất file MP4', '<div class="mvp-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Tiến độ"><i></i></div><p class="mvp-pct" role="status">Đang chuẩn bị…</p><p>Giữ màn hình mở và ở lại trang này tới khi xong.</p>', btn('cancel', 'Hủy'));
      const p = exp.querySelector('.mvp-prog'), q = exp.querySelector('.mvp-pct'); let shown = -1;
      try {
        const r = await EX().run({ film: film, wide: wideOut, signal: me, canvas: function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, music: () => (buf ? Promise.resolve(buf) : VST.motionMusic.render(film, o.kind === 'symbol' ? 1 : 0)),
          progress: function (v) { const k = Math.floor(v * 100); if (k === shown) return; shown = k; p.firstChild.style.width = k + '%'; p.setAttribute('aria-valuenow', k); q.textContent = k + '%'; } });
        if (dead) return;
        job = null; dirty = true;
        const name = fileName(o.kind, o.name, data.date, wideOut), f = typeof File === 'function' ? new File([r.blob], name, { type: 'video/mp4' }) : null; let share = false; try { share = !!(f && win.navigator.canShare && win.navigator.canShare({ files: [f] })); } catch (e) { /* không chia sẻ được */ }
        url = URL.createObjectURL(r.blob); acts.share = () => win.navigator.share({ files: [f] }).catch(function () {}); el.dataset.mp4 = [r.w + '×' + r.h, r.frames, r.audio ? 'có tiếng' : 'không tiếng', r.blob.size].join(' · ');
        sheet('File đã xong', '<p>' + VST.escapeHtml(name) + '<br>' + r.w + ' × ' + r.h + ', ' + mb(r.blob.size) + (r.audio ? '' : ', không có nhạc') + '</p>', btn('fileclose', 'Đóng') + (share ? btn('share', 'Chia sẻ') : '') + '<a class="is-main" download="' + VST.escapeHtml(name) + '" href="' + url + '">Lưu về máy</a>');
        const a = exp.querySelector('a'); if (a) a.focus();
      } catch (e) {
        if (dead) return;
        job = null; dirty = true; if (e.cancel) { exp.hidden = true; return; }
        console.error(e); sheet('Chưa xuất được', '<p>' + VST.escapeHtml(e.message) + '</p>', btn('fileclose', 'Đóng') + btn('make', 'Thử lại', true));
      } finally { if (!job) keepAwake(false); }
    }

    // ---------- thao tác ----------
    const acts = {
      color: () => palette(pal.hidden), theme: function (b) { save({ theme: b.dataset.k }); paint(b.dataset.k); const c = pal.querySelector('[aria-checked="true"]'); if (c) c.focus(); },
      file: file, make: make, fileclose: fileClose, cancel: function () { if (job) job.stop = true; }, dir: function (b) { wideOut = b.dataset.w === '1'; exp.querySelectorAll('[data-a="dir"]').forEach((q) => q.setAttribute('aria-checked', String(q === b))); },
      close: close, prev: () => jump(-1), next: () => jump(1), again: function () { t = 0; play(); }, play: () => (playing ? stop() : play()),
      sound: function () { muted = !muted; save({ muted: muted }); showSound(); if (muted) silence(); else sound(); },
    };
    el.addEventListener('pointerdown', function (e) { tap = e.pointerType; });
    el.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-a]');
      if (b) { if (!pal.contains(b) && b.dataset.a !== 'color') palette(false); acts[b.dataset.a](b); if (playing) nap(); return; }
      if (exp.contains(e.target) || pal.contains(e.target)) return;
      if (!exp.hidden) return;
      if (!pal.hidden) { palette(false); return; }
      if (e.target === seek || bar.contains(e.target) || !film) return;
      const r = el.getBoundingClientRect(), k = (e.clientX - r.left) / r.width;
      if (tap === 'mouse') { acts.play(); return; } // chuột: bấm vào hình = dừng / chạy
      if (k < 0.28) jump(-1); else if (k > 0.72) jump(1); else acts.play();
    });
    el.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' && playing) nap(); });
    seek.addEventListener('input', function () { if (film) { go(seek.value / 1000 * film.duration); show(); if (playing) nap(); } });
    el.addEventListener('keydown', function (e) {
      const k = e.key;
      if (k === 'Tab') { // giữ tiêu điểm trong trình xem
        const l = Array.from(el.querySelectorAll(exp.hidden ? 'button, input' : '.mvp-exp button, .mvp-exp a, .mvp-x')).filter((b) => b.offsetParent), i = l.indexOf(doc.activeElement); show(); if (playing) nap();
        if (l.length && ((e.shiftKey && i <= 0) || (!e.shiftKey && i === l.length - 1))) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
      } else if (k === 'Escape') { e.preventDefault(); if (!exp.hidden) fileClose(); else if (!pal.hidden) { palette(false); $('[data-a="color"]').focus(); } else close(); } else if (!pal.hidden && /^Arrow/.test(k)) { // mũi tên đi giữa các màu
        const l = Array.from(pal.children), i = l.findIndex((b) => b.dataset.k === theme), d = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1; e.preventDefault(); acts.theme(l[(i + d + l.length) % l.length]);
      } else if (!exp.hidden) { /* đang mở bảng xuất tệp: không dùng phím điều khiển phim */ } else if (film && (k === ' ' || k === 'k') && !(doc.activeElement && doc.activeElement.tagName === 'BUTTON')) { e.preventDefault(); acts.play(); } else if (film && k === 'ArrowRight' && doc.activeElement !== seek) { e.preventDefault(); jump(1); } else if (film && k === 'ArrowLeft' && doc.activeElement !== seek) { e.preventDefault(); jump(-1); } else if (k === 'm' || k === 'M') acts.sound();
      e.stopPropagation();
    });
    const onHide = function () { if (doc.hidden && playing) stop(); };
    doc.addEventListener('visibilitychange', onHide); win.addEventListener('resize', size); window.addEventListener('pagehide', close);

    function close() {
      if (dead) return;
      dead = true; playing = false; if (job) job.stop = true; if (url) { const u = url; setTimeout(() => URL.revokeObjectURL(u), 60000); } if (cur && cur.el === el) cur = null;
      win.cancelAnimationFrame(raf); clearTimeout(idle); silence(); keepAwake(false);
      doc.removeEventListener('visibilitychange', onHide); win.removeEventListener('resize', size); window.removeEventListener('pagehide', close);
      el.remove();
      if (ac && ac.close) setTimeout(function () { try { ac.close(); } catch (e) { /* bỏ qua */ } }, 300);
      if (back && back.focus) try { back.focus(); } catch (e) { /* bỏ qua */ }
    }
    function fail(e) {
      if (dead) return;
      const own = e && e.message && !(e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError);
      if (!own) console.error(e);
      msg.hidden = false; msg.textContent = own ? e.message : 'Không dựng được bản tin động. Thử tải lại trang rồi bấm lại.';
    }
    cur = { el: el, close: close };
    el.focus(); showSound();
    // Mọi thứ sẵn sàng (số liệu, phông chữ) mới chạy; nhạc dựng xong sau thì vào giữa chừng.
    Promise.all([o.collect(), css, fonts(doc), brand()]).then(function (r) {
      if (dead) return;
      if (!r[0]) throw new Error('Chưa đủ số liệu để dựng bản tin động. Chờ một chút rồi bấm lại.');
      VST.motionNews.setup({ canvas: function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; } });
      if (r[3]) VST.motionNews.setup({ brand: r[3] });
      data = r[0]; $('[data-a="file"]').hidden = !(o.mp4 != null ? o.mp4 : VST.config && VST.config.overview && VST.config.overview.motionExport); paint(saved().theme);
      el.dataset.scenes = film.names.join(' ');
      msg.hidden = true; cv.hidden = false; bar.hidden = false; size();
      if (ac) VST.motionMusic.render(film, o.kind === 'symbol' ? 1 : 0).then(function (b) { if (!dead) { buf = b; if (playing) sound(); } }, function () { if (!dead) $('[data-a="sound"]').hidden = true; });
      play();
    }).catch(fail);
    last = win.performance.now(); raf = win.requestAnimationFrame(step);
    return cur;
  }

  function style(doc) {
    if (doc.getElementById('mvp-css')) return Promise.resolve();
    return new Promise(function (ok) {
      const l = doc.createElement('link'); l.id = 'mvp-css'; l.rel = 'stylesheet'; l.href = new URL(VST.openMotion.base + 'css/motion.css' + VST.motionPlayer.v, document.baseURI).href;
      l.onload = ok; l.onerror = ok; setTimeout(ok, 4000); doc.head.appendChild(l);
    });
  }
  // Chữ trong phim dùng phông của web; trang chưa nạp nét 800 thì nạp thêm. Quá 3 giây thì chạy luôn bằng phông đang có.
  function fonts(doc) {
    if (!doc.fonts || !doc.fonts.load) return Promise.resolve();
    if (!doc.getElementById('mvp-font')) { const l = doc.createElement('link'); l.id = 'mvp-font'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap'; doc.head.appendChild(l); }
    const need = () => Promise.all([500, 600, 700, 800].map((w) => doc.fonts.load(w + ' 40px "Be Vietnam Pro"', 'Bản tin ĐỘNG 0123,+−% ếộữ')));
    return Promise.race([new Promise((ok) => setTimeout(ok, 3000)), new Promise(function (ok) { let n = 0; (function again() { need().then(function (r) { if (r.every((x) => x.length) || ++n > 25) ok(); else setTimeout(again, 120); }, ok); })(); })]);
  }

  // Logo trên phim: cùng nhận diện với báo cáo (VST.config.powerrank.report.brand). Ảnh không tải được thì chỉ viết tên.
  function brand() {
    const c = VST.config && VST.config.powerrank && VST.config.powerrank.report && VST.config.powerrank.report.brand, B = c || { logo: 'img/report-logo.png', name: 'VPBankS', unit: 'Market Strategy' }, r = { name: B.name || '', unit: B.unit || '', img: null, w: 0, h: 0, pts: null };
    if (!B.logo) return Promise.resolve(r);
    return new Promise(function (ok) {
      const i = new Image(), t = setTimeout(() => ok(r), 5000);
      i.onerror = function () { clearTimeout(t); ok(r); };
      i.onload = function () { clearTimeout(t); try { const w = i.naturalWidth, h = i.naturalHeight, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(i, 0, 0); r.pts = VST.motionNews.logoPts(x.getImageData(0, 0, w, h).data, w, h, 1400); r.img = i; r.w = w; r.h = h; } catch (e) { /* không đọc được điểm ảnh */ } ok(r); };
      i.src = new URL(VST.openMotion.base + B.logo, document.baseURI).href;
    });
  }
  const fileName = (kind, name, date, wide) => 'ban-tin-' + (kind === 'market' ? 'thi-truong' : String(name).replace(/[^A-Za-z0-9]/g, '')) + '-' + date + (wide ? '-ngang' : '') + '.mp4';

  VST.motionPlayer = { open: open, fileName: fileName, close: () => { if (cur) cur.close(); }, v: '' };
})();
