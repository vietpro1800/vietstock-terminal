// Trình xem bản tin động: phủ cả màn hình, vẽ từng khung bằng js/motion*.js ngay trên máy người xem (không tải video, không máy chủ). Tệp này và các tệp motion* chỉ nạp khi bấm "Xem bản tin".
//   VST.motionPlayer.open({ kind: 'market' | 'symbol', name, collect, audio }): collect() → Promise dữ liệu (js/motion-data.js) hoặc ném lỗi có câu tiếng Việt;
//   audio = AudioContext tạo sẵn ngay trong lần bấm (trình duyệt chỉ cho phát tiếng khi có thao tác của người dùng), có thể null.
// Dọc 9:16 khi màn hình cao hơn rộng, ngang 16:9 khi ngược lại, xoay máy thì tự đổi. Chạm nửa trái / phải: cảnh trước / sau; chạm giữa: dừng / chạy; phím: cách, ← →, M, Esc.
// Trong khung ứng dụng thì gắn vào trang ngoài cùng để phủ cả thanh trên, thanh dưới (iPhone không cho trang web tự xin toàn màn hình).
window.VST = window.VST || {};

(function () {
  const KEY = 'vst.motion.v1';
  const I = {
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/>', pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
    prev: '<path d="M5 5h2.5v14H5zM19 5.8v12.4a.8.8 0 0 1-1.25.66L8.6 12.66a.8.8 0 0 1 0-1.32l9.15-6.2A.8.8 0 0 1 19 5.8z"/>', next: '<path d="M16.5 5H19v14h-2.5zM5 5.8v12.4a.8.8 0 0 0 1.25.66l9.15-6.2a.8.8 0 0 0 0-1.32l-9.15-6.2A.8.8 0 0 0 5 5.8z"/>',
    on: '<path d="M4 9v6h4l5 4.5v-15L8 9zM16 8.2a5 5 0 0 1 0 7.6l1.2 1.3a6.8 6.8 0 0 0 0-10.2zM18.6 5.4l-1.2 1.3a7 7 0 0 1 0 10.6l1.2 1.3a8.8 8.8 0 0 0 0-13.2z"/>', off: '<path d="M4 9v6h4l5 4.5v-15L8 9zM21 9.4 19.6 8 17.5 10.1 15.4 8 14 9.4l2.1 2.1L14 13.6l1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1z"/>',
    x: '<path d="M18.3 7.1 16.9 5.7 12 10.6 7.1 5.7 5.7 7.1l4.9 4.9-4.9 4.9 1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9z"/>', again: '<path d="M12 5V1.8L7 6l5 4.2V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/>',
  };
  const svg = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>';
  const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  let cur = null;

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
      '<input type="range" class="mvp-seek" min="0" max="1000" value="0" aria-label="Tua"><span class="mvp-time"></span><button type="button" data-a="sound" aria-label="Tắt tiếng">' + svg('on') + '</button></div>';
    const css = style(doc);
    doc.body.appendChild(el);
    const $ = (s) => el.querySelector(s), cv = $('canvas'), ctx = cv.getContext('2d', { alpha: false }), bar = $('.mvp-bar'), seek = $('.mvp-seek'), msg = $('.mvp-msg');
    let film = null, t = 0, playing = false, last = 0, raf = 0, dead = false, view = { wide: false, pad: 0 }, idle = 0, dirty = true, shrink = 1, slow = 0, frames = 0, wake = null;
    const st = { fps: 0 };

    // ---------- tiếng ----------
    let muted = false, tap = ''; try { muted = !!(JSON.parse(localStorage.getItem(KEY)) || {}).muted; } catch (e) { /* bỏ qua */ }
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
      if (!film) return;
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
    function nap() { show(); idle = setTimeout(function () { if (playing) el.classList.add('is-idle'); }, 2200); }
    // Giữ màn hình không tắt trong lúc xem (nếu trình duyệt hỗ trợ).
    function keepAwake(on) { try { if (on && win.navigator.wakeLock && !wake) win.navigator.wakeLock.request('screen').then(function (w) { if (dead || !playing) w.release(); else wake = w; }, function () {}); else if (!on && wake) { wake.release(); wake = null; } } catch (e) { /* bỏ qua */ } }

    // ---------- thao tác ----------
    const acts = {
      close: close, prev: () => jump(-1), next: () => jump(1), again: function () { t = 0; play(); }, play: () => (playing ? stop() : play()),
      sound: function () { muted = !muted; try { localStorage.setItem(KEY, JSON.stringify({ muted: muted })); } catch (e) { /* bỏ qua */ } showSound(); if (muted) silence(); else sound(); },
    };
    el.addEventListener('pointerdown', function (e) { tap = e.pointerType; });
    el.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-a]');
      if (b) { acts[b.dataset.a](); if (playing) nap(); return; }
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
        const l = Array.from(el.querySelectorAll('button, input')).filter((b) => b.offsetParent), i = l.indexOf(doc.activeElement); show(); if (playing) nap();
        if (l.length && ((e.shiftKey && i <= 0) || (!e.shiftKey && i === l.length - 1))) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
      } else if (k === 'Escape') { e.preventDefault(); close(); } else if (film && (k === ' ' || k === 'k') && !(doc.activeElement && doc.activeElement.tagName === 'BUTTON')) { e.preventDefault(); acts.play(); } else if (film && k === 'ArrowRight' && doc.activeElement !== seek) { e.preventDefault(); jump(1); } else if (film && k === 'ArrowLeft' && doc.activeElement !== seek) { e.preventDefault(); jump(-1); } else if (k === 'm' || k === 'M') acts.sound();
      e.stopPropagation();
    });
    const onHide = function () { if (doc.hidden && playing) stop(); };
    doc.addEventListener('visibilitychange', onHide); win.addEventListener('resize', size); window.addEventListener('pagehide', close);

    function close() {
      if (dead) return;
      dead = true; playing = false; if (cur && cur.el === el) cur = null;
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
    Promise.all([o.collect(), css, fonts(doc)]).then(function (r) {
      if (dead) return;
      if (!r[0]) throw new Error('Chưa đủ số liệu để dựng bản tin động. Chờ một chút rồi bấm lại.');
      VST.motionNews.setup({ canvas: function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; } });
      film = VST.motionNews[o.kind](r[0]);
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

  VST.motionPlayer = { open: open, close: () => { if (cur) cur.close(); }, v: '' };
})();
