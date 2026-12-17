// Thẻ "Sợ hãi & Tham lam" (Tổng quan thị trường): đồng hồ 0–100, giá trị phiên trước / 1 tuần / 1 tháng, 6 thành phần (điểm + giá trị thô),
// biểu đồ cột 60 / 120 / 250 phiên tô màu theo vùng (rê chuột / chạm / phím mũi tên xem từng phiên), mục "Cách tính".
// Hàm tính ở js/fear-greed.js (VST.fearGreed). Dữ liệu: nến ngày VN-Index ~3 năm (1 lệnh) + bảng giá đóng cửa toàn thị trường dùng chung
// với thẻ Mã trên đường MA (VST.MaBreadthSource, truyền vào qua setStore — không tải thêm). Lựa chọn khung lưu `vst.overview.fg.v1` = { span }.
// new VST.FearGreedCard({ body, note, source: VndirectSource })
//   start() tải nến VN-Index; setStore(bảng giá | null, lỗi) khi thẻ MA tải xong; tick() gọi định kỳ; render() vẽ lại.
window.VST = window.VST || {};

(function () {
  const F = () => VST.fearGreed;
  const PREF_KEY = 'vst.overview.fg.v1';
  const SPANS = [[60, '60 phiên'], [120, '120 phiên'], [250, '1 năm']];
  const INDEX_DAYS = 1100; // ngày lịch ≈ 3 năm: đủ MA125 + 250 phiên so sánh
  const W = 600, H = 100;

  class FearGreedCard {
    constructor(opts) {
      this.o = opts;
      this.body = opts.body;
      const p = loadPrefs();
      this.span = SPANS.some((s) => s[0] === p.span) ? p.span : 120;
      this.index = null;    // nến ngày VN-Index (đã bỏ phiên đang diễn ra)
      this.store = null;    // bảng giá toàn thị trường
      this.storeErr = '';
      this.storeDone = false;
      this.res = null;      // kết quả VST.fearGreed.compute
      this.at = 0;
      this.loading = false;
      this.error = '';
      this.tip = null;
      this.points = null;
      this.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-fgspan]');
        if (!b) return;
        this.span = +b.dataset.fgspan;
        this.tip = null;
        try { localStorage.setItem(PREF_KEY, JSON.stringify({ span: this.span })); } catch (err) { /* bỏ qua */ }
        this.render();
      });
      this.body.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.pick(e); });
      this.body.addEventListener('pointerdown', (e) => this.pick(e));
      this.body.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      this.body.addEventListener('keydown', (e) => {
        if (!e.target.closest('.ov-fg-chart')) return;
        const n = this.points ? this.points.length : 0;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    start() { if (!this.at && !this.loading) this.load(); }

    tick() {
      if (this.loading) return;
      if (!this.at) { this.start(); return; }
      if (Date.now() - this.at >= (this.error ? 600000 : 3600000)) this.load();
    }

    async load() {
      if (this.loading) return;
      this.loading = true;
      try {
        const now = Date.now();
        const to = Math.floor(now / 1000);
        let bars = await this.o.source.getHistoryRange('VNINDEX', to - INDEX_DAYS * 86400, to);
        const today = VST.ForeignSource ? VST.ForeignSource.vnToday(now) : null;
        if (today && !today.closed && bars.length && F().dateKey(bars[bars.length - 1].time) === today.date) bars = bars.slice(0, -1);
        this.index = bars;
        this.error = '';
      } catch (e) {
        this.error = (e && e.message) || 'Không tải được nến VN-Index.';
      } finally {
        this.loading = false;
        this.at = Date.now();
        this.recompute();
      }
    }

    // Bảng giá toàn thị trường của thẻ Mã trên đường MA (null + lỗi khi tải lỗi).
    setStore(store, err) {
      this.storeDone = true;
      if (store && store.dates && store.dates.length) { this.store = store; this.storeErr = ''; }
      else if (err) this.storeErr = err;
      this.recompute();
    }

    recompute() {
      this.res = this.index && this.index.length ? F().compute({ index: this.index, store: this.store }) : null;
      this.render();
    }

    render() {
      const el = this.body, note = this.o.note;
      const r = this.res;
      const now = F().at(r, 0);
      if (!now) {
        note.textContent = '';
        if (this.error) el.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>';
        else if (this.index) el.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử để tính chỉ số.</p>';
        else el.innerHTML = '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>';
        return;
      }
      note.textContent = 'Phiên ' + shortDate(now.date) + (r.partial ? ' · tạm tính' : '');
      const past = [['Phiên trước', 1], ['1 tuần trước', 5], ['1 tháng trước', 21]].map(function (p) {
        const x = F().at(r, p[1]);
        return '<div class="ov-fg-past"><span class="dim">' + p[0] + '</span>' +
          (x ? '<b class="ov-fgt-' + x.level + '">' + x.value + '</b><span class="ov-fg-plbl">' + esc(x.label) + '</span>' : '<b>—</b>') + '</div>';
      }).join('');
      const i = now.index;
      const comps = F().COMPONENTS.map(function (c) {
        const sc = r.comps[c.id].score[i];
        const raw = r.comps[c.id].raw[i];
        const lv = F().level(sc);
        const desc = sc == null && c.src === 'market' && !r.counts ? 'Đang chờ dữ liệu toàn thị trường' :
          sc == null && raw != null ? F().describe(c.id, raw, r, i) + ' · chưa đủ lịch sử để chấm' : F().describe(c.id, raw, r, i);
        return '<div class="ov-fg-comp" title="' + esc(c.how) + '">' +
          '<span class="ov-fg-cname">' + esc(c.name) + '</span>' +
          '<span class="ov-fg-cbar" role="img" aria-label="' + esc(c.name) + ': ' + (sc == null ? 'chưa có điểm' : Math.round(sc) + ' điểm, ' + lv.label) + '">' +
            (sc == null ? '' : '<i class="ov-fgf-' + lv.level + '" style="width:' + Math.max(2, sc).toFixed(1) + '%"></i>') + '</span>' +
          '<b class="ov-fg-cval ov-fgt-' + lv.level + '">' + (sc == null ? '–' : Math.round(sc)) + '</b>' +
          '<span class="ov-fg-cdesc dim">' + esc(desc) + (sc == null ? '' : ' · ' + esc(lv.label)) + '</span></div>';
      }).join('');

      let html = '<div class="ov-fg">' +
        '<div class="ov-fg-main"><div class="ov-fg-top">' + gauge(now) +
          '<div class="ov-fg-now"><b class="ov-fg-val ov-fgt-' + now.level + '">' + now.value + '</b>' +
          '<span class="ov-fg-lbl ov-fgt-' + now.level + '">' + esc(now.label) + '</span>' +
          '<span class="ov-fg-n dim">' + r.n[i] + '/' + F().COMPONENTS.length + ' thành phần</span></div></div>' +
          '<div class="ov-fg-pasts">' + past + '</div></div>' +
        '<div class="ov-fg-comps"><h3 class="ov-sub-h">Thành phần (điểm 0–100)</h3>' + comps + '</div>' +
        '<div class="ov-fg-hist"><div class="ov-fg-chead"><span class="ov-sub-h">Diễn biến</span>' +
          '<div class="ov-seg" role="group" aria-label="Số phiên">' + SPANS.map((s) =>
            '<button type="button" data-fgspan="' + s[0] + '" class="' + (s[0] === this.span ? 'active' : '') + '" aria-pressed="' +
            (s[0] === this.span) + '">' + s[1] + '</button>').join('') + '</div></div>' +
          this.chartHtml() + '</div></div>';

      html += '<details class="ov-fg-how"><summary>Cách tính</summary>' +
        '<p>Chỉ số tự tính theo cách của CNN Fear &amp; Greed, không phải số liệu chính thức. Mỗi thành phần được chấm 0–100 theo vị trí của giá trị hôm nay ' +
        'so với 250 phiên gần nhất (80 điểm nghĩa là cao hơn 80% số phiên đó), rồi lấy trung bình cộng các thành phần, tỷ trọng bằng nhau. ' +
        'Dưới 25 là sợ hãi tột độ, 25–44 sợ hãi, 45–55 trung lập, 56–75 tham lam, trên 75 tham lam tột độ.</p>' +
        '<p>Việt Nam chưa có quyền chọn chỉ số nên không tính được VIX thật (biến động kỳ vọng). Thành phần Biến động dùng biến động thực tế của VN-Index ' +
        'trong 20 phiên, so với trung bình 50 phiên của chính nó, như CNN so VIX với đường trung bình 50 ngày; biến động càng cao điểm càng thấp.</p>' +
        '<ul>' + F().COMPONENTS.map((c) => '<li><b>' + esc(c.name) + ':</b> ' + esc(c.how) + '</li>').join('') + '</ul>' +
        '<p>Tính theo giá đóng cửa các phiên đã kết thúc, giá cổ phiếu đã điều chỉnh. Mã không khớp lệnh 20 phiên liền không tính.</p></details>';

      const notes = [];
      if (r.partial) {
        notes.push(this.storeErr ? 'Chưa tải được giá toàn thị trường (' + this.storeErr + '), chỉ số tạm tính từ 3 thành phần VN-Index.' :
          'Đang chờ giá toàn thị trường (thẻ Mã trên đường MA), chỉ số tạm tính từ 3 thành phần VN-Index.');
      } else if (r.n[i] < F().COMPONENTS.length) {
        notes.push('Thành phần thiếu lịch sử không tính vào phiên đó; các phiên cũ có thể ít thành phần hơn.');
      }
      if (this.error) notes.push('Lần cập nhật VN-Index gần nhất lỗi: ' + esc(this.error));
      if (notes.length) html += '<p class="ov-foot dim">' + notes.join(' ') + '</p>';
      el.innerHTML = html;
      this.showTip();
    }

    // Các phiên có chỉ số trong khung đang chọn.
    pointsOf() {
      const r = this.res, out = [];
      r.dates.forEach(function (d, i) {
        if (r.value[i] != null) out.push({ date: d, value: r.value[i], n: r.n[i], close: r.close[i] });
      });
      return out.slice(-this.span);
    }

    chartHtml() {
      const pts = this.pointsOf();
      this.points = pts;
      const n = pts.length;
      if (!n) return '';
      const bw = W / n, gap = n > 120 ? 0 : Math.min(bw * 0.25, 3);
      const zones = [[0, 25, 'xf'], [25, 45, 'f'], [45, 56, 'n'], [56, 76, 'g'], [76, 100, 'xg']].map((z) =>
        '<rect class="ov-fg-zone ov-fgf-' + z[2] + '" x="0" width="' + W + '" y="' + (H - z[1]) + '" height="' + (z[1] - z[0]) + '"/>').join('');
      const bars = pts.map(function (p, i) {
        const h = Math.max(1.5, p.value);
        return '<rect class="ov-fgf-' + F().level(p.value).level + '" x="' + (i * bw + gap / 2).toFixed(2) + '" y="' + (H - h).toFixed(2) +
          '" width="' + Math.max(0.6, bw - gap).toFixed(2) + '" height="' + h.toFixed(2) + '"/>';
      }).join('');
      const grid = [25, 50, 75].map((v) => '<line class="' + (v === 50 ? 'mid' : '') + '" x1="0" x2="' + W + '" y1="' + (H - v) + '" y2="' + (H - v) + '"/>').join('');
      return '<div class="ov-fg-chart" tabindex="0" aria-label="Diễn biến chỉ số Sợ hãi và Tham lam ' + n +
        ' phiên. Rê chuột, chạm hoặc dùng phím mũi tên trái phải để xem từng phiên.">' +
        '<span class="ov-ma-y" style="top:0">100</span><span class="ov-ma-y" style="top:50%">50</span><span class="ov-ma-y" style="top:100%">0</span>' +
        '<svg class="ov-fg-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<g class="ov-fg-zones">' + zones + '</g><g class="ov-fg-grid">' + grid + '</g><g class="ov-fg-bars">' + bars + '</g>' +
        '<line class="cur" x1="0" x2="0" y1="0" y2="' + H + '" visibility="hidden"/></svg>' +
        '<div class="ov-ftip" hidden></div></div>' +
        '<div class="ov-ma-x dim"><span>' + shortDate(pts[0].date) + '</span><span>' + shortDate(pts[n - 1].date) + '</span></div>';
    }

    pick(e) {
      const svg = this.body.querySelector('.ov-fg-svg');
      const n = this.points ? this.points.length : 0;
      if (!svg || !n) return;
      const box = svg.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
        if (e.type === 'pointerdown' && this.tip != null) { this.tip = null; this.showTip(); }
        return;
      }
      const i = Math.floor((e.clientX - box.left) / box.width * n);
      const j = Math.max(0, Math.min(n - 1, i));
      if (j === this.tip) return;
      this.tip = j;
      this.showTip();
    }

    showTip() {
      const chart = this.body.querySelector('.ov-fg-chart');
      if (!chart) return;
      const tip = chart.querySelector('.ov-ftip');
      const cur = chart.querySelector('line.cur');
      const pts = this.points || [];
      const i = this.tip;
      if (i == null || !pts[i]) { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); return; }
      const p = pts[i], prev = i ? pts[i - 1] : null;
      const lv = F().level(p.value);
      const cx = (i + 0.5) / pts.length * W;
      cur.setAttribute('x1', cx);
      cur.setAttribute('x2', cx);
      cur.setAttribute('visibility', 'visible');
      const diff = prev ? p.value - prev.value : null;
      tip.innerHTML = '<b>Phiên ' + shortDate(p.date, true) + '</b>' +
        '<span><b class="ov-fgt-' + lv.level + '">' + p.value + '</b> ' + esc(lv.label) + '</span>' +
        (diff != null ? '<span>' + (diff > 0 ? '+' : '') + diff + ' so với phiên trước</span>' : '') +
        (p.close != null ? '<span>VN-Index ' + p.close.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</span>' : '') +
        (p.n < F().COMPONENTS.length ? '<span class="dim">' + p.n + '/' + F().COMPONENTS.length + ' thành phần</span>' : '');
      tip.hidden = false;
      const cw = chart.clientWidth, tw = tip.offsetWidth;
      const px = cx / W * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, px - tw / 2)) + 'px';
    }
  }

  // Đồng hồ nửa vòng 5 vùng + kim.
  function gauge(now) {
    const cx = 100, cy = 100, R = 80;
    const pt = (v, rad) => {
      const a = Math.PI * (1 - v / 100);
      return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy - rad * Math.sin(a)).toFixed(2);
    };
    const b = F().GAUGE_BOUNDS;
    const arcs = F().LEVELS.map(function (lv, i) {
      const a = b[i] + (i ? 0.8 : 0), e = b[i + 1] - (i < 4 ? 0.8 : 0);
      return '<path class="ov-fgf-' + lv.level + '" d="M' + pt(a, R) + ' A' + R + ' ' + R + ' 0 0 1 ' + pt(e, R) + '"/>';
    }).join('');
    const tip = pt(now.value, R - 18).split(' ');
    return '<svg class="ov-fg-gauge" viewBox="0 0 200 112" role="img" aria-label="Chỉ số ' + now.value + ' – ' + esc(now.label) + '">' +
      '<g class="ov-fg-arcs">' + arcs + '</g>' +
      '<line class="ov-fg-needle" x1="' + cx + '" y1="' + cy + '" x2="' + tip[0] + '" y2="' + tip[1] + '"/>' +
      '<circle class="ov-fg-hub" cx="' + cx + '" cy="' + cy + '" r="5"/></svg>';
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; }
  }
  function shortDate(k, year) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (year ? '/' + k.slice(0, 4) : '') : ''; }
  function esc(s) { return VST.escapeHtml ? VST.escapeHtml(s) : String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }

  VST.FearGreedCard = FearGreedCard;
})();
