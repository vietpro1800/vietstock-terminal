// Thẻ "% mã trên đường MA" (Tổng quan thị trường): nút chọn MA10/20/50/100/200 (chọn nhiều = mã nằm trên tất cả đường đã chọn),
// tỷ lệ từng sàn HOSE/HNX/UPCoM + 3 sàn, bảng tỷ lệ từng đường, biểu đồ diễn biến 20/60/120 phiên (rê chuột / chạm / phím mũi tên).
// Hàm tính ở js/ma-breadth.js, dữ liệu VST.MaBreadthSource (js/data.js). Lựa chọn lưu localStorage `vst.overview.ma.v1` = { sel, span }.
// new VST.MaBreadthCard({ body, sel, note, source, symbols: () => [{ symbol, exchange }], priceOf: (mã) => giá realtime | null,
//   onData: (bảng giá | null, lỗi) => … — thẻ Sợ hãi & Tham lam dùng lại bảng giá, không tải thêm })
//   start()  tải lần đầu; tick() gọi định kỳ (tự tải lại khi tới hạn); render() vẽ lại (giá realtime mới).
window.VST = window.VST || {};

(function () {
  const M = () => VST.maBreadth;
  const PREF_KEY = 'vst.overview.ma.v1';
  const SPANS = [[20, '20 phiên'], [60, '60 phiên'], [120, '120 phiên']];
  const LINES = ['hose', 'hnx', 'upcom'];
  const W = 600, H = 160;

  class MaBreadthCard {
    constructor(opts) {
      this.o = opts;
      this.body = opts.body;
      const p = loadPrefs();
      this.sel = M().cleanSel(p.sel);
      this.span = SPANS.some((s) => s[0] === p.span) ? p.span : 60;
      this.data = null;     // kết quả VST.maBreadth.compute
      this.pending = null;  // phiên tính tạm bằng giá realtime
      this.at = 0;
      this.loading = false;
      this.progress = null; // [xong, tổng] khi đang tải nến từng mã
      this.error = '';
      this.tip = null;      // chỉ số điểm đang chọn trên biểu đồ
      this.liveAt = 0;
      this.liveRes = null;
      this.renderSel();
      opts.sel.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-i]');
        if (!b) return;
        const bit = 1 << +b.dataset.i;
        const next = this.sel ^ bit;
        if (!next) return; // luôn giữ ít nhất một đường
        this.sel = next;
        this.savePrefs();
        this.renderSel();
        this.render();
      });
      this.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-span]');
        if (!b) return;
        this.span = +b.dataset.span;
        this.tip = null;
        this.savePrefs();
        this.render();
      });
      this.body.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.pick(e); });
      this.body.addEventListener('pointerdown', (e) => this.pick(e));
      this.body.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      this.body.addEventListener('keydown', (e) => {
        if (!e.target.closest('.ov-ma-chart')) return;
        const n = this.points ? this.points.length : 0;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    start() { if (!this.at && !this.loading) this.load(); }

    // Phiên đang tính tạm: thử lại sau 10 phút (giá cuối ngày VNDirect có muộn); bình thường 1 giờ.
    tick() {
      if (this.loading) return;
      if (!this.at) { this.start(); return; }
      const wait = this.pending || this.error ? 600000 : 3600000;
      if (Date.now() - this.at >= wait) this.load();
    }

    async load() {
      if (this.loading) return;
      this.loading = true;
      this.error = '';
      try {
        const syms = this.o.symbols();
        const r = await this.o.source.load(syms, {
          onProgress: (done, total) => { this.progress = [done, total]; this.render(); },
        });
        this.data = M().compute(r, { days: SPANS[SPANS.length - 1][0] });
        this.pending = r.pending;
        this.liveRes = null;
        if (this.o.onData) this.o.onData(r, '');
      } catch (e) {
        this.error = (e && e.message) || 'Không tải được dữ liệu.';
        if (this.o.onData) this.o.onData(null, this.error);
      } finally {
        this.loading = false;
        this.progress = null;
        this.at = Date.now();
        this.render();
      }
    }

    savePrefs() {
      try { localStorage.setItem(PREF_KEY, JSON.stringify({ sel: this.sel, span: this.span })); } catch (e) { /* bỏ qua */ }
    }

    renderSel() {
      const sel = this.sel;
      this.o.sel.innerHTML = M().PERIODS.map((p, i) =>
        '<button type="button" data-i="' + i + '" aria-pressed="' + (sel & (1 << i) ? 'true' : 'false') + '">MA' + p + '</button>').join('');
    }

    // Phiên tính tạm (tối đa 1 lần / 2 giây).
    liveDay() {
      if (!this.pending || !this.data) return null;
      if (!this.liveRes || Date.now() - this.liveAt > 2000) {
        this.liveRes = M().live(this.data.thr, this.o.priceOf, { date: this.pending });
        this.liveAt = Date.now();
      }
      return this.liveRes;
    }

    // Các điểm của khung đang chọn: [{ date, live, hist: { sàn: bảng đếm }, stale }].
    pointsOf() {
      const d = this.data;
      const pts = d.dates.map((date, j) => ({
        date: date, live: false,
        hist: { hose: d.hist.hose[j], hnx: d.hist.hnx[j], upcom: d.hist.upcom[j], all: d.hist.all[j] },
        stale: { hose: d.stale.hose[j], hnx: d.stale.hnx[j], upcom: d.stale.upcom[j], all: d.stale.all[j] },
      }));
      const lv = this.liveDay();
      if (lv) pts.push({ date: this.pending, live: true, hist: lv.hist, stale: lv.stale });
      return pts.slice(-this.span);
    }

    render() {
      const el = this.body, note = this.o.note;
      if (!this.data) {
        note.textContent = '';
        if (this.error) el.innerHTML = '<p class="ov-err state-msg is-error">' + esc(this.error) + '</p>';
        else if (this.progress) {
          el.innerHTML = '<p class="state-msg is-loading">Đang tải lịch sử giá toàn thị trường: ' + fmtInt(this.progress[0]) + '/' + fmtInt(this.progress[1]) +
            ' mã. Lần sau chỉ cập nhật phiên mới.</p><div class="ov-breadth-bar"><i class="bg-up" style="width:' +
            (this.progress[0] / Math.max(1, this.progress[1]) * 100).toFixed(1) + '%"></i></div>';
        } else el.innerHTML = '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>';
        return;
      }
      const B = M();
      const sel = this.sel;
      const pts = this.pointsOf();
      this.points = pts;
      const last = pts[pts.length - 1];
      note.textContent = last ? (last.live ? 'Tạm tính ' : 'Phiên ') + shortDate(last.date) + (last.live ? ' · realtime' : '') : '';
      const desc = B.describe(sel);
      const multi = B.selList(sel).length > 1;
      const groups = last ? B.groupsOf(last.hist) : B.GROUPS;
      const lined = LINES.filter((g) => groups.indexOf(g) >= 0 || pts.some((p) => B.share(p.hist[g], 1).total > 0));
      let html = '<p class="ov-ma-lead">Tỷ lệ mã có giá đóng cửa trên ' + (multi ? 'cả ' : '') + '<b>' + esc(desc) + '</b></p>';
      html += '<div class="ov-ma-rows">' + groups.map(function (g) {
        const s = B.share(last.hist[g], sel);
        return '<div class="ov-ma-row' + (g === 'all' ? ' ov-ma-all' : '') + '">' +
          '<span class="ov-ma-ex">' + B.NAMES[g] + '</span>' +
          '<span class="ov-ma-bar" role="img" aria-label="' + B.NAMES[g] + ': ' + fmtPct(s.pct) + '"><i class="' + tone(s.pct) +
            '" style="width:' + (s.pct || 0).toFixed(1) + '%"></i></span>' +
          '<b class="ov-ma-pct ' + tone(s.pct) + '">' + fmtPct(s.pct) + '</b>' +
          '<span class="ov-ma-n dim">' + fmtInt(s.above) + '/' + fmtInt(s.total) + '</span></div>';
      }).join('') + '</div>';

      // Bảng tỷ lệ từng đường (cột đã chọn tô nổi).
      html += '<table class="ov-ma-tab"><thead><tr><th>Từng đường</th>' + B.PERIODS.map((p, i) =>
        '<th class="num' + (sel & (1 << i) ? ' on' : '') + '">MA' + p + '</th>').join('') + '</tr></thead><tbody>' +
        groups.map(function (g) {
          return '<tr><th>' + B.NAMES[g] + '</th>' + B.PERIODS.map(function (p, i) {
            const s = B.share(last.hist[g], 1 << i);
            return '<td class="num ' + tone(s.pct) + (sel & (1 << i) ? ' on' : '') + '" title="' + fmtInt(s.above) + '/' + fmtInt(s.total) +
              ' mã">' + fmtPct(s.pct, 0) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table>';

      // Biểu đồ diễn biến.
      html += '<div class="ov-ma-chead"><span class="ov-sub-h">Diễn biến ' + (multi ? 'trên cả ' : 'trên ') + esc(desc) + '</span>' +
        '<div class="ov-seg" role="group" aria-label="Số phiên">' + SPANS.map((s) =>
          '<button type="button" data-span="' + s[0] + '" class="' + (s[0] === this.span ? 'active' : '') + '" aria-pressed="' +
          (s[0] === this.span) + '">' + s[1] + '</button>').join('') + '</div></div>';
      html += this.chartHtml(pts);
      html += '<div class="ov-ma-legend">' + lined.map((g) => '<span class="l-' + g + '"><i></i>' + B.NAMES[g] + '</span>').join('') + '</div>';

      // Ghi chú mẫu tính.
      const need = B.selList(sel).pop();
      const short = LINES.map((g) => ({ g: g, n: B.share(last.hist[g], sel).short })).filter((x) => x.n);
      const stale = LINES.map((g) => ({ g: g, n: last.stale[g] })).filter((x) => x.n);
      html += '<p class="ov-foot dim">Giá đóng cửa ngày (đã điều chỉnh), so với đường trung bình giản đơn. Mẫu = mã đủ ' + need +
        ' phiên cho MA' + need + '.' +
        (short.length ? ' Chưa đủ phiên, không tính: ' + short.map((x) => B.NAMES[x.g] + ' ' + fmtInt(x.n)).join(', ') + ' mã.' : '') +
        (stale.length ? ' Bỏ mã không khớp lệnh ' + B.STALE + ' phiên liền: ' + stale.map((x) => B.NAMES[x.g] + ' ' + fmtInt(x.n)).join(', ') + ' mã.' : '') +
        (VST.exchanges && lined.indexOf('hnx') >= 0 && last.date > VST.exchanges.LAST_DAY
          ? (last.date < VST.exchanges.DAY ? ' HNX: các mã nghỉ giao dịch 24 và 25/12 để chuyển sang HOSE, giữ giá phiên 23/12.'
            : ' Các mã HNX chuyển sang HOSE từ 28/12/2026 nên đường HNX dừng ở đó.') : '') +
        (last.live ? ' Phiên ' + shortDate(last.date) + ' tính tạm theo giá realtime; mã chưa khớp giữ giá phiên trước.' : '') +
        (this.error ? ' Lần cập nhật gần nhất lỗi: ' + esc(this.error) : '') + '</p>';
      el.innerHTML = html;
      this.showTip();
    }

    chartHtml(pts) {
      const B = M();
      const n = pts.length;
      const x = (i) => (n < 2 ? W / 2 : i / (n - 1) * W);
      const y = (v) => H - v / 100 * H;
      const lines = LINES.map((g) => {
        let d = '', pen = false;
        pts.forEach(function (p, i) {
          const v = B.share(p.hist[g], this.sel).pct;
          if (v == null) { pen = false; return; }
          d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
          pen = true;
        }, this);
        return '<path class="l-' + g + '" d="' + d + '"/>';
      }).join('');
      const grid = [25, 50, 75].map((v) => '<line class="' + (v === 50 ? 'mid' : '') + '" x1="0" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>').join('');
      const live = pts.length && pts[n - 1].live ? '<line class="live" x1="' + x(n - 1) + '" x2="' + x(n - 1) + '" y1="0" y2="' + H + '"/>' : '';
      return '<div class="ov-ma-chart" tabindex="0" aria-label="Diễn biến tỷ lệ mã trên đường MA. Rê chuột, chạm hoặc dùng phím mũi tên trái phải để xem từng phiên.">' +
        '<span class="ov-ma-y" style="top:0">100%</span><span class="ov-ma-y" style="top:50%">50%</span><span class="ov-ma-y" style="top:100%">0%</span>' +
        '<svg class="ov-ma-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + grid + live + lines +
        '<line class="cur" x1="0" x2="0" y1="0" y2="' + H + '" visibility="hidden"/></svg>' +
        '<div class="ov-ftip" hidden></div></div>' +
        '<div class="ov-ma-x dim"><span>' + (n ? shortDate(pts[0].date) : '') + '</span><span>' + (n ? shortDate(pts[n - 1].date) : '') + '</span></div>';
    }

    pick(e) {
      const svg = this.body.querySelector('.ov-ma-svg');
      const n = this.points ? this.points.length : 0;
      if (!svg || !n) return;
      const box = svg.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
        if (e.type === 'pointerdown' && this.tip != null) { this.tip = null; this.showTip(); }
        return;
      }
      const i = n < 2 ? 0 : Math.round((e.clientX - box.left) / box.width * (n - 1));
      if (i === this.tip) return;
      this.tip = Math.max(0, Math.min(n - 1, i));
      this.showTip();
    }

    showTip() {
      const chart = this.body.querySelector('.ov-ma-chart');
      if (!chart) return;
      const tip = chart.querySelector('.ov-ftip');
      const cur = chart.querySelector('line.cur');
      const pts = this.points || [];
      const i = this.tip;
      if (i == null || !pts[i]) { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); return; }
      const B = M();
      const p = pts[i];
      const cx = pts.length < 2 ? W / 2 : i / (pts.length - 1) * W;
      cur.setAttribute('x1', cx);
      cur.setAttribute('x2', cx);
      cur.setAttribute('visibility', 'visible');
      tip.innerHTML = '<b>Phiên ' + shortDate(p.date, true) + (p.live ? ' <small>(tạm tính)</small>' : '') + '</b>' +
        B.groupsOf(p.hist).map((g) => {
          const s = B.share(p.hist[g], this.sel);
          return '<span>' + B.NAMES[g] + ' <b class="' + tone(s.pct) + '">' + fmtPct(s.pct) + '</b></span>';
        }).join('');
      tip.hidden = false;
      const cw = chart.clientWidth, tw = tip.offsetWidth;
      const px = cx / W * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, px - tw / 2)) + 'px';
    }
  }

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; }
  }
  function tone(v) { return v == null ? '' : v >= 60 ? 'up' : v < 40 ? 'down' : 'ref'; }
  function fmtPct(v, d) {
    if (v == null) return '–';
    d = d == null ? 1 : d;
    return v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
  }
  function fmtInt(v) { return v == null ? '–' : Math.round(v).toLocaleString('vi-VN'); }
  function shortDate(k, year) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (year ? '/' + k.slice(0, 4) : '') : ''; }
  function esc(s) { return VST.escapeHtml ? VST.escapeHtml(s) : String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }

  VST.MaBreadthCard = MaBreadthCard;
})();
