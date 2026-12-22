// Thẻ "Vòng quay vốn hóa" (giá trị khớp lệnh / vốn hóa) dùng chung cho Tổng quan thị trường (js/overview-page.js) và
// Tổng quan mã (js/overview-symbol.js). Hàm tính ở js/turnover.js; trang tự tải dữ liệu rồi gọi set().
// Nút khung 20 phiên | 1 năm | 3 năm | 5 năm (lưu localStorage `vst.turnover.v1` theo từng thẻ), số chính = tỷ lệ phiên cuối
// so với TB 20 phiên, biểu đồ cột có đường TB của khung (nét đứt) và cột ≥ 1,5 lần TB tô đậm; rê chuột / chạm / phím mũi
// tên chọn cột → hộp ngày, GTGD, vốn hóa, tỷ lệ (giống thẻ Khối ngoại).
window.VST = window.VST || {};

(function () {
  const STORE_KEY = 'vst.turnover.v1';
  const esc = (s) => VST.escapeHtml(s);

  class TurnoverCard {
    // opts: { body (phần tử nội dung), seg (phần tử chứa nút khung), id ('market' | 'symbol': khóa lưu khung đang chọn),
    //         defaultRange, onRange(id) (đổi khung: trang tải thêm dữ liệu nếu cần) }
    constructor(opts) {
      this.o = opts;
      this.el = opts.body;
      this.range = loadRange(opts.id) || opts.defaultRange || '20d';
      this.data = { loading: true };
      this.bars = null;
      this.tip = null;
      opts.seg.innerHTML = VST.turnover.RANGES.map((r) =>
        '<button type="button" data-r="' + r.id + '" aria-pressed="' + (r.id === this.range) + '"' +
        (r.id === this.range ? ' class="active"' : '') + '>' + esc(r.label) + '</button>').join('');
      opts.seg.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-r]');
        if (!b || b.dataset.r === this.range) return;
        this.range = b.dataset.r;
        saveRange(opts.id, this.range);
        opts.seg.querySelectorAll('button[data-r]').forEach((x) => {
          const on = x.dataset.r === this.range;
          x.classList.toggle('active', on);
          x.setAttribute('aria-pressed', String(on));
        });
        this.tip = null;
        this.render();
        if (opts.onRange) opts.onRange(this.range);
      });
      this._bind();
    }

    // d: { loading, error, daily: [{ date, value, cap, ratio }], span (số ngày lịch mà daily phủ: khung dài hơn đang tải
    //      thì hiện khung chờ), extra (HTML thêm dưới biểu đồ), note (chú thích cuối thẻ) }
    set(d) {
      this.data = d || {};
      this.render();
    }

    render() {
      const T = VST.turnover;
      const d = this.data || {};
      const el = this.el;
      this.bars = null;
      const daily = d.daily || [];
      const rg = T.range(this.range);
      const bars = T.buckets(daily, this.range);
      // Khung dài chưa đủ dữ liệu (đang tải thêm) → giữ khung chờ thay vì vẽ vài cột.
      if (!bars.length || (d.loading && rg.days > (d.span || 0))) {
        el.innerHTML = d.error && !d.loading ? '<p class="state-msg is-error">' + esc(d.error) + '</p>'
          : '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>';
        return;
      }
      const s = T.summary(daily, bars);
      this.bars = bars;
      this.avg = s.avg;
      const max = Math.max.apply(null, bars.map((b) => b.ratio).concat([s.avg * 1.2 || 0, 1e-9]));
      const w = 100 / bars.length;
      const gap = bars.length > 40 ? 0.1 : 0.15;
      const hot = {};
      s.hot.forEach((i) => { hot[i] = true; });
      const rects = bars.map(function (b, i) {
        const h = b.ratio / max * 96;
        return '<rect class="' + (hot[i] ? 'hot' : 'bar') + '" data-i="' + i + '" x="' + (i * w + w * gap).toFixed(3) + '" width="' + (w * (1 - 2 * gap)).toFixed(3) +
          '" y="' + (100 - h).toFixed(2) + '" height="' + Math.max(h, 0.5).toFixed(2) + '"/>';
      }).join('');
      const avgY = (100 - s.avg / max * 96).toFixed(2);
      const unit = rg.bucket === 'day' ? 'phiên' : rg.bucket === 'week' ? 'tuần' : 'tháng';
      el.innerHTML = '<dl class="ov-kv">' +
        '<div><dt>Phiên ' + fDate(s.last.date) + '</dt><dd>' + pct(s.last.ratio) + '</dd></div>' +
        '<div><dt>TB 20 phiên trước</dt><dd>' + pct(s.avg20) + '</dd></div>' +
        '<div><dt>So với TB 20 phiên</dt><dd class="' + (s.mult >= T.SPIKE ? 'ov-thot' : '') + '">' +
          (s.mult != null ? 'gấp ' + num(s.mult, 2) + ' lần' : '–') + '</dd></div></dl>' +
        '<div class="ov-fchart ov-tchart">' +
          '<svg class="ov-tbars" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + rects +
            '<line class="avg" x1="0" x2="100" y1="' + avgY + '" y2="' + avgY + '" vector-effect="non-scaling-stroke"/></svg>' +
          '<div class="ov-ftip" role="status" hidden></div></div>' +
        '<p class="ov-s-sub dim">Mỗi cột = ' + unit + (rg.bucket === 'day' ? '' : ' (TB các phiên)') + ' · nét đứt = TB khung ' + pct(s.avg) +
          (s.hot.length ? ' · cột đậm ≥ ' + num(T.SPIKE, 1) + ' lần TB' : '') + '</p>' +
        (d.extra || '') +
        (d.note ? '<p class="ov-s-sub dim">' + esc(d.note) + '</p>' : '');
      if (this.tip != null && this.tip >= bars.length) this.tip = null;
      this.showTip();
    }

    _bind() {
      const box = this.el;
      const pick = (e) => {
        const svg = box.querySelector('.ov-tbars');
        const rows = this.bars;
        if (!svg || !rows || !rows.length) return;
        const r = svg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          if (e.type === 'pointerdown') { this.tip = null; this.showTip(); }
          return;
        }
        const i = Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - r.left) / r.width * rows.length)));
        if (i === this.tip) return;
        this.tip = i;
        this.showTip();
      };
      box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pick(e); });
      box.addEventListener('pointerdown', pick);
      box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      document.addEventListener('pointerdown', (e) => {
        if (this.tip != null && !box.contains(e.target)) { this.tip = null; this.showTip(); }
      });
      box.addEventListener('keydown', (e) => {
        const n = this.bars ? this.bars.length : 0;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    showTip() {
      const el = this.el;
      const tip = el.querySelector('.ov-ftip');
      if (!tip) return;
      el.querySelectorAll('.ov-tbars rect.on').forEach((r) => r.classList.remove('on'));
      const rows = this.bars || [];
      const i = this.tip;
      if (i == null || !rows[i]) { tip.hidden = true; return; }
      const b = rows[i];
      const rect = el.querySelector('.ov-tbars rect[data-i="' + i + '"]');
      if (rect) rect.classList.add('on');
      const rg = VST.turnover.range(this.range);
      const title = rg.bucket === 'day' ? 'Phiên ' + fDate(b.from, true)
        : rg.bucket === 'week' ? 'Tuần ' + fDate(b.from) + ' – ' + fDate(b.to, true)
        : 'Tháng ' + b.key.slice(5, 7) + '/' + b.key.slice(0, 4);
      const avg = this.avg;
      tip.innerHTML = '<b>' + title + '</b>' +
        '<span>' + (b.n > 1 ? 'GTGD TB/phiên' : 'GTGD') + ' <b>' + money(b.value) + '</b></span>' +
        '<span>Vốn hóa' + (b.n > 1 ? ' TB' : '') + ' <b>' + money(b.cap) + '</b></span>' +
        '<span>Tỷ lệ <b>' + pct(b.ratio) + '</b></span>' +
        (avg > 0 ? '<span>So với TB khung <b>' + num(b.ratio / avg, 2) + ' lần</b></span>' : '') +
        (b.n > 1 ? '<span class="dim">' + b.n + ' phiên</span>' : '');
      tip.hidden = false;
      const chart = tip.parentNode;
      const cw = chart.clientWidth, tw = tip.offsetWidth;
      const cx = (i + 0.5) / rows.length * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, cx - tw / 2)) + 'px';
    }
  }

  function loadRange(id) {
    try {
      const o = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      const r = o && o[id];
      return VST.turnover.RANGES.some((x) => x.id === r) ? r : null;
    } catch (e) { return null; }
  }
  function saveRange(id, r) {
    try {
      const o = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
      o[id] = r;
      localStorage.setItem(STORE_KEY, JSON.stringify(o));
    } catch (e) { /* bỏ qua */ }
  }

  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // Tỷ lệ → % (2 chữ số thập phân; dưới 0,1% thì 3 chữ số).
  function pct(v) { return v == null || !isFinite(v) ? '–' : num(v * 100, Math.abs(v) < 0.001 ? 3 : 2) + '%'; }
  function money(v) {
    if (v == null || !isFinite(v)) return '–';
    const a = Math.abs(v);
    if (a >= 1e15) return num(v / 1e15, 2) + ' triệu tỷ';
    if (a >= 1e12) return num(v / 1e12, 2) + ' nghìn tỷ';
    if (a >= 1e9) return num(v / 1e9, a >= 1e11 ? 0 : 1) + ' tỷ';
    if (a >= 1e6) return num(v / 1e6, 0) + ' triệu';
    return num(v, 0) + ' đ';
  }
  function fDate(date, year) { return date.slice(8, 10) + '/' + date.slice(5, 7) + (year ? '/' + date.slice(0, 4) : ''); }

  TurnoverCard.pct = pct;
  TurnoverCard.money = money;
  TurnoverCard.fDate = fDate;
  TurnoverCard.num = num;
  VST.TurnoverCard = TurnoverCard;
})();
