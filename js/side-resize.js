// Kéo ranh giới giữa biểu đồ và cột bên phải của Đồ thị kỹ thuật (như TradingView). VST.sideResize
// Chỉ từ 900px; màn hẹp hơn giữ bố cục cũ. Độ rộng cột nhớ trên trình duyệt này (vst.chart.sidew, px); chưa kéo = bố cục mặc định 3/4 – 1/4.
// CSS (.fa-layout.side-sized) tự kẹp độ rộng đã nhớ theo cửa sổ hiện tại, nên thu nhỏ cửa sổ rồi mở lại vẫn về đúng cỡ đã chọn.
window.VST = window.VST || {};
(function () {
  'use strict';

  const KEY = 'vst.chart.sidew';
  const MIN_SIDE = 300;  // cột phải hẹp nhất (gồm dải biểu tượng 46px); trùng số trong css/style.css
  const MIN_MAIN = 420;  // biểu đồ hẹp nhất; trùng số trong css/style.css
  const NARROW = 560;    // biểu đồ hẹp hơn mức này thì thanh công cụ gom nút phụ vào "Thêm"
  const STEP = 16;       // mỗi lần bấm mũi tên

  // Độ rộng cột phải hợp lệ trong khung rộng `total`.
  function clamp(w, total) {
    const max = Math.max(MIN_SIDE, Math.round(total) - MIN_MAIN);
    return Math.max(MIN_SIDE, Math.min(max, Math.round(w)));
  }

  // Số đã lưu → px, sai hoặc chưa có → 0 (bố cục mặc định).
  function parse(s) {
    const v = Math.round(Number(s));
    return s && isFinite(v) && v >= MIN_SIDE && v <= 6000 ? v : 0;
  }

  // layout: .fa-layout, side: .fa-side; onResize: vẽ lại biểu đồ (gọi tối đa 1 lần mỗi khung hình khi đang kéo).
  function bind(layout, side, onResize) {
    if (!layout || !side) return null;
    const bar = document.createElement('div');
    bar.className = 'fa-side-grip';
    bar.tabIndex = 0;
    bar.setAttribute('role', 'separator');
    bar.setAttribute('aria-orientation', 'vertical');
    bar.setAttribute('aria-label', 'Đổi độ rộng cột bên phải');
    bar.title = 'Kéo để đổi độ rộng biểu đồ và cột bên phải · nhấn đúp để về mặc định';
    side.appendChild(bar);

    let raf = 0;
    function redraw() {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; onResize(); });
    }
    function put(w) {
      layout.classList.toggle('side-sized', !!w);
      if (w) layout.style.setProperty('--side-w', w + 'px');
      else layout.style.removeProperty('--side-w');
      narrow();
      redraw();
    }
    function narrow() {
      const w = total();
      layout.classList.toggle('main-narrow', layout.classList.contains('side-sized') && !layout.classList.contains('side-collapsed') &&
        w >= 900 && w - widthNow() < NARROW);
    }
    function save(w) {
      try { if (w) localStorage.setItem(KEY, String(w)); else localStorage.removeItem(KEY); } catch (e) { /* bỏ qua: chế độ ẩn danh */ }
    }
    const widthNow = () => side.getBoundingClientRect().width;
    const total = () => layout.getBoundingClientRect().width;

    let saved = 0;
    try { saved = parse(localStorage.getItem(KEY)); } catch (e) { saved = 0; }
    if (saved) put(saved);

    window.addEventListener('resize', narrow);

    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      const id = e.pointerId, x0 = e.clientX, w0 = widthNow();
      let w = 0; // chưa nhích thì không đổi gì (để nhấn đúp không ghi đè)
      bar.setPointerCapture(id);
      layout.classList.add('side-drag');
      function move(ev) {
        if (ev.pointerId !== id || (!w && Math.abs(ev.clientX - x0) < 2)) return;
        const n = clamp(w0 + x0 - ev.clientX, total());
        if (n !== w) { w = n; put(w); }
      }
      function up(ev) {
        if (ev.pointerId !== id) return;
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        layout.classList.remove('side-drag');
        if (w) save(w);
      }
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });
    function reset() { put(0); save(0); }
    bar.addEventListener('dblclick', function (e) { e.preventDefault(); reset(); });
    bar.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Home' || e.key === 'Enter') reset();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const w = clamp(widthNow() + (e.key === 'ArrowLeft' ? STEP : -STEP), total());
        put(w); save(w);
      } else return;
      e.preventDefault();
      e.stopPropagation(); // không để biểu đồ cuộn theo phím mũi tên
    });
    return { reset, narrow };
  }

  VST.sideResize = { KEY, MIN_SIDE, MIN_MAIN, clamp, parse, bind };
})();
