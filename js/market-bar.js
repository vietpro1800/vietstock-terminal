// Thanh trạng thái thị trường dưới cùng khung ứng dụng (index.html, #shell-ticker), kiểu thanh trạng thái của terminal:
// trạng thái phiên HOSE + đếm ngược tới giai đoạn kế tiếp (js/market-clock.js), dải chỉ số chạy chữ (VN-Index, VN30, HNX,
// UPCoM, HĐTL VN30F1M: điểm, +/-, %; nến ngày VNDirect qua VST.VndirectSource), giờ VN. Bấm chỉ số → Đồ thị kỹ thuật.
// Chỉ bắt đầu khi khung đã xác nhận đăng nhập (html bỏ class auth-checking); không gọi mạng khi tab ẩn.
(function () {
  const VST = window.VST;
  const bar = document.getElementById('shell-ticker');
  if (!bar || !VST || !VST.marketClock || !VST.VndirectSource) return;
  const C = VST.marketClock;
  const ITEMS = [
    { symbol: 'VNINDEX', name: 'VN-Index' }, { symbol: 'VN30', name: 'VN30' }, { symbol: 'HNX', name: 'HNX' },
    { symbol: 'UPCOM', name: 'UPCoM' }, { symbol: 'VN30F1M', name: 'VN30F1M' },
  ].filter((x) => !VST.exchanges || VST.exchanges.liveIndex(x.symbol)); // HNX-Index ngừng tính sau 23/12/2026
  const TF = { label: 'Ngày', resolution: 'D', days: 12 };
  const LIVE_MS = 60000, IDLE_MS = 600000;
  const source = new VST.VndirectSource({ batchSize: 5 });
  const $ = (sel) => bar.querySelector(sel);
  const state = { quotes: {}, at: 0, loading: false, phase: null };

  function start() {
    bar.hidden = false;
    $('.mt-track').addEventListener('click', function (e) {
      const a = e.target.closest('[data-sym]');
      if (a && VST.shell) VST.shell.open('dashboard', '?symbol=' + encodeURIComponent(a.dataset.sym));
    });
    renderTrack();
    tick();
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  }

  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    const p = C.phase(now);
    if (!state.phase || state.phase.id !== p.id) {
      bar.dataset.phase = p.id;
      $('.mt-phase-label').textContent = p.label;
    }
    state.phase = p;
    $('.mt-phase-next').textContent = p.next.label + ' sau ' + C.countdown(p.next.at - now);
    $('.mt-clock').textContent = C.vnTime(now);
    if (!state.loading && now - state.at >= (p.live || p.id === 'pt' ? LIVE_MS : IDLE_MS)) load();
  }

  async function load() {
    state.loading = true;
    try {
      const res = await source.getHistoryBatch(ITEMS.map((x) => x.symbol), TF);
      ITEMS.forEach(function (x) {
        const r = res[x.symbol];
        const bars = r && r.bars;
        if (!bars || bars.length < 2) return;
        const last = bars[bars.length - 1], prev = bars[bars.length - 2];
        state.quotes[x.symbol] = { close: last.close, chg: last.close - prev.close, pct: prev.close ? (last.close - prev.close) / prev.close * 100 : 0 };
      });
    } catch (e) { /* lỗi mạng: giữ số cũ, thử lại lượt sau */ }
    state.at = Date.now();
    state.loading = false;
    renderTrack();
  }

  const fmt2 = (v) => v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function itemHtml(x, i) {
    const q = state.quotes[x.symbol];
    const cls = !q ? '' : q.chg > 0.005 ? 'up' : q.chg < -0.005 ? 'down' : 'ref';
    const sign = q && q.chg > 0.005 ? '+' : '';
    const arrow = !q ? '' : cls === 'up' ? '▲' : cls === 'down' ? '▼' : '■';
    return '<button type="button" class="mt-item ' + cls + '" data-sym="' + x.symbol + '"' + (i ? ' tabindex="-1" aria-hidden="true"' : '') +
      ' title="Mở biểu đồ ' + x.name + '">' +
      '<b>' + x.name + '</b>' +
      (q ? '<span class="mt-px">' + fmt2(q.close) + '</span><span class="mt-chg">' + arrow + ' ' + sign + fmt2(q.chg) + ' (' + sign + fmt2(q.pct) + '%)</span>'
        : '<span class="mt-px dim">—</span>') +
      '</button>';
  }

  // Hai bản giống nhau nối tiếp để chạy chữ vòng tròn (CSS dịch -50%); bản thứ hai ẩn với trình đọc màn hình.
  function renderTrack() {
    const one = (i) => '<div class="mt-run">' + ITEMS.map((x) => itemHtml(x, i)).join('') + '</div>';
    $('.mt-track').innerHTML = '<div class="mt-reel">' + one(0) + one(1) + '</div>';
  }

  function ready() { return !document.documentElement.classList.contains('auth-checking'); }
  if (ready()) start();
  else {
    const mo = new MutationObserver(function () { if (ready()) { mo.disconnect(); start(); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
})();
