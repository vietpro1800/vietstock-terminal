// Mở bản tin động khi bấm nút (trang Tổng quan): lúc này mới nạp js/motion*.js, rồi giao cho trình xem js/motion-player.js.
//   VST.openMotion({ kind: 'market' | 'symbol', name, collect }): collect() → Promise dữ liệu, gọi sau khi đã nạp đủ tệp.
window.VST = window.VST || {};

(function () {
  const FILES = ['motion.js', 'motion-data.js', 'motion-music.js', 'motion-player.js', 'motion-market.js', 'motion-symbol.js'];
  const loads = {};
  const version = () => { const m = /\?v=(\d+)/.exec((document.querySelector('script[src*="motion-open.js"]') || {}).src || ''); return '?v=' + (m ? m[1] : Date.now()); };
  function load(file) {
    if (!loads[file]) loads[file] = new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = VST.openMotion.base + 'js/' + file + version(); s.async = false; s.onload = ok;
      s.onerror = function () { loads[file] = null; no(new Error('Không nạp được bản tin động. Kiểm tra mạng rồi thử lại.')); };
      document.head.appendChild(s);
    });
    return loads[file];
  }

  VST.openMotion = async function (o) {
    // Trình duyệt chỉ cho phát tiếng nếu bộ phát được tạo ngay trong lần bấm.
    let audio = null;
    try { const A = window.AudioContext || window.webkitAudioContext; audio = A ? new A() : null; if (audio && audio.resume) audio.resume().catch(function () {}); } catch (e) { audio = null; }
    try { await Promise.all(FILES.map(load)); } catch (e) { if (audio) audio.close(); throw e; }
    VST.motionPlayer.v = version();
    return VST.motionPlayer.open(Object.assign({ audio: audio }, o));
  };
  VST.openMotion.base = '';
  VST.openMotion.load = load; // tệp chỉ cần khi xuất MP4
  // Gắn vào nút: đang nạp thì khóa nút, lỗi thì báo bằng say(câu).
  VST.openMotion.bind = function (btn, make, say) {
    if (!btn) return;
    btn.addEventListener('click', function () {
      const o = make();
      if (!o || btn.disabled) return;
      btn.disabled = true;
      VST.openMotion(o).catch((e) => say(e.message)).then(function () { btn.disabled = false; });
    });
  };
})();
