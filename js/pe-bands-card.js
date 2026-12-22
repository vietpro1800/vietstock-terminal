// Thẻ "Dải định giá" kiểu Bloomberg Price Bands (LTM P/E bands): bảng P/E, P/B, P/CF, P/S (hiện tại, trung bình, σ, TB ± σ,
// số liệu mỗi cổ phiếu, giá tại TB / TB ± σ) + biểu đồ giá thực tế và 5 dải = số liệu 4 quý gần nhất × (TB + kσ), k = 2 … −2,
// nút khung 3T / 6T / 1N / 3N / 5N / 10N / Toàn bộ. Chạm một dòng bảng → vẽ dải theo chỉ tiêu đó. Hàm tính ở js/pe-bands.js.
// Hai chế độ:
//   mode 'market' (Tổng quan thị trường): VN-Index. start() tải nến ngày từ năm 2000 (1 lệnh) + lịch sử P/E, P/B; tick() gọi định kỳ.
//   mode 'symbol' (Tổng quan một mã): reset(mã, loại) khi đổi mã (loại 'stock', hoặc 'index' chỉ VN-Index); tự tải nến từ 2000 + lịch sử.
// Dữ liệu: opts.source (VndirectSource) cho nến, opts.vals (VST.ValuationHistorySource) cho lịch sử P/E, P/B / EPS, BVPS, SPS, CFPS (máy chủ vst-val gọi Vietcap);
// admin (opts.fiin = VST.SnowflakeSource) thêm số liệu mỗi cổ phiếu từ bộ file FiinPro đã lưu (đủ 4 chỉ tiêu, cổ phiếu có trong file).
// Lựa chọn khung / chỉ tiêu lưu localStorage opts.prefKey = { span, metric }.
window.VST = window.VST || {};

(function () {
  const B = () => VST.peBands;
  const LONG_FROM = Math.floor(Date.UTC(2000, 0, 1) / 1000);
  const W = 600, H = 240;
  const MAX_POINTS = 900;
  const REFRESH_MS = 3600000;

  class PeBandsCard {
    constructor(opts) {
      this.o = opts;
      this.mode = opts.mode === 'symbol' ? 'symbol' : 'market';
      this.prefKey = opts.prefKey || (this.mode === 'symbol' ? 'vst.overview.pbsym.v1' : 'vst.overview.pb.v1');
      this.indexSymbol = opts.indexSymbol || 'VNINDEX';
      this.body = opts.body;
      const p = loadPrefs(this.prefKey);
      this.span = B().span(p.span) ? p.span : '10Y';
      this.metric = B().metric(p.metric) ? p.metric : 'pe';
      this.sym = this.mode === 'market' ? this.indexSymbol : null;
      this.na = false;
      this.bars = null;
      this.funds = null;     // { pe, pb, pcf, ps } chuỗi số liệu mỗi cổ phiếu
      this.fundSrc = {};     // chỉ tiêu → 'free' | 'fiin'
      this.valErr = '';
      this.error = '';
      this.loading = false;
      this.at = 0;
      this.token = 0;
      this.res = null;
      this.pts = null;
      this.tip = null;
      this.body.addEventListener('click', (e) => {
        const s = e.target.closest('button[data-vbspan]');
        const m = e.target.closest('button[data-vbmetric]');
        if (s) this.span = s.dataset.vbspan;
        else if (m && !m.disabled) this.metric = m.dataset.vbmetric;
        else return;
        this.tip = null;
        try { localStorage.setItem(this.prefKey, JSON.stringify({ span: this.span, metric: this.metric })); } catch (err) { /* bỏ qua */ }
        this.render();
      });
      this.body.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.pick(e); });
      this.body.addEventListener('pointerdown', (e) => this.pick(e));
      this.body.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      this.body.addEventListener('keydown', (e) => {
        if (!e.target.closest('.ov-vb-chart')) return;
        const n = this.pts ? this.pts.length : 0;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    isIndex() { return this.sym === this.indexSymbol; }

    // ---------- Thị trường ----------
    start() { if (!this.at && !this.loading) this.load(); }
    tick() {
      if (this.mode !== 'market' || this.loading) return;
      if (!this.at) { this.start(); return; }
      if (Date.now() - this.at >= (this.error ? 600000 : REFRESH_MS)) this.load();
    }

    // ---------- Một mã ----------
    reset(symbol, kind) {
      this.token++;
      this.sym = symbol;
      this.na = !(kind === 'stock' || symbol === this.indexSymbol);
      this.bars = null;
      this.funds = null;
      this.free = null;
      this.fiin = null;
      this.fundSrc = {};
      this.valErr = '';
      this.error = '';
      this.res = null;
      this.tip = null;
      this.loading = false;
      this.render();
      if (!this.na) this.load();
    }

    async load() {
      const sym = this.sym, token = this.token;
      if (!sym || this.loading) return;
      this.loading = true;
      const now = Date.now(), to = Math.floor(now / 1000);
      const lag = ((VST.config && VST.config.powerrank && VST.config.powerrank.report) || {}).histLagDays || 45;
      // Bộ FiinPro của admin có thể phải dựng lại (lâu): vẽ ngay với nguồn miễn phí, có số liệu FiinPro thì vẽ lại.
      const fiinP = this.fiinOf(sym);
      const out = await Promise.allSettled([
        this.o.source.getHistoryRange(sym, LONG_FROM, to),
        this.o.vals ? this.o.vals.get(sym) : Promise.reject(new Error('Chưa có nguồn lịch sử định giá.')),
      ]);
      if (token !== this.token) return;
      this.loading = false;
      this.at = Date.now();
      if (out[0].status !== 'fulfilled' || !out[0].value || !out[0].value.length) {
        this.error = (out[0].reason && out[0].reason.message) || 'Không tải được nến ngày.';
        this.render();
        return;
      }
      this.error = '';
      this.bars = out[0].value.filter((b) => b && b.close > 0);
      this.free = {};
      if (out[1].status === 'fulfilled') {
        const v = out[1].value;
        this.valErr = '';
        if (v.quarterly) {
          this.free.pe = B().fromQuarterly(v.quarterly, 'eps', { lag: lag, scale: 1 / 1000 });
          this.free.pb = B().fromQuarterly(v.quarterly, 'bvps', { lag: lag, scale: 1 / 1000 });
          this.free.ps = B().fromQuarterly(v.quarterly, 'sps', { lag: lag, scale: 1 / 1000 });
          this.free.pcf = B().fromQuarterly(v.quarterly, 'cfps', { lag: lag, scale: 1 / 1000 });
        } else if (v.daily) {
          this.free.pe = B().fromRatios(this.bars, v.daily.pe);
          this.free.pb = B().fromRatios(this.bars, v.daily.pb);
        }
      } else {
        this.valErr = (out[1].reason && out[1].reason.message) || 'Chưa lấy được lịch sử P/E, P/B.';
      }
      this.fiin = this.fiin || {};
      this.merge();
      this.render();
      const vh = await fiinP;
      if (token !== this.token || !vh) return;
      this.fiin = {};
      B().METRICS.forEach((m) => { this.fiin[m.id] = B().fromFiin(vh, m.id, { lag: lag }); });
      this.merge();
      this.render();
    }

    // Mỗi chỉ tiêu lấy chuỗi có lịch sử dài hơn (bằng nhau thì nguồn miễn phí).
    merge() {
      const free = this.free || {}, fiin = this.fiin || {};
      this.funds = {};
      this.fundSrc = {};
      B().METRICS.forEach((m) => {
        const a = free[m.id] || [], b = fiin[m.id] || [];
        const pick = !b.length ? 'free' : !a.length ? 'fiin' : b[0].t < a[0].t ? 'fiin' : 'free';
        const s = pick === 'free' ? a : b;
        if (s.length) { this.funds[m.id] = s; this.fundSrc[m.id] = pick; }
      });
    }

    // Admin: số liệu mỗi cổ phiếu từ gói FiinPro (snowflake.json, VST.snowflakeBuild) → [[kỳ, eps, bvps, cfps, sps]] | null.
    async fiinOf(sym) {
      if (!this.o.fiin || this.isIndex()) return null;
      try {
        const raw = VST.snowflakeBuild ? await VST.snowflakeBuild.ensure({ source: this.o.fiin }) : await this.o.fiin.get();
        const items = raw && raw.items;
        return items && items[sym] && Array.isArray(items[sym].vh) ? items[sym].vh : null;
      } catch (e) { return null; }
    }

    // ---------- Vẽ ----------
    render() {
      const el = this.body, note = this.o.note;
      if (note) note.textContent = '';
      if (this.na) { el.innerHTML = '<p class="state-msg is-empty">Dải định giá chỉ có cho cổ phiếu và VN-Index.</p>'; return; }
      if (this.error) { el.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>'; return; }
      if (!this.bars || !this.funds) {
        el.innerHTML = '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>';
        return;
      }
      const ids = Object.keys(this.funds);
      if (!ids.length) {
        el.innerHTML = '<p class="state-msg is-error">' + esc(this.valErr || 'Chưa có lịch sử P/E, P/B.') + '</p>';
        return;
      }
      if (!this.funds[this.metric]) this.metric = ids[0];
      // Chỉ tiêu không có số liệu (VN-Index không có P/CF, P/S; ngân hàng thường thiếu P/S, P/CF) thì bỏ khỏi bảng;
      // còn chỉ tiêu có số liệu nhưng khung đang chọn chưa đủ lịch sử thì vẫn hiện để biết lý do.
      const rows = B().table(this.bars, this.funds, this.span).filter((x) => !x.missing || x.short);
      const m = B().metric(this.metric);
      const r = B().compute(this.bars, this.funds[this.metric], { span: this.span, metric: this.metric });
      this.res = r;
      if (note && r) note.textContent = 'Đến ' + shortDate(B().dateKey(r.to), true);

      let html = '<div class="ov-vb">' +
        '<div class="ov-vb-ctrl"><div class="ov-seg" role="group" aria-label="Khoảng thời gian">' + B().SPANS.map((s) =>
          '<button type="button" data-vbspan="' + s.id + '" class="' + (s.id === this.span ? 'active' : '') + '" aria-pressed="' +
          (s.id === this.span) + '" title="' + s.title + '">' + s.label + '</button>').join('') + '</div></div>' +
        this.tableHtml(rows) + this.legendHtml(r, m) + this.chartHtml(r, m) + this.noteHtml(r, m) + this.howHtml() + '</div>';
      el.innerHTML = html;
      this.showTip();
    }

    tableHtml(rows) {
      const idx = this.isIndex();
      const head = ['Chỉ số', 'Hiện tại', 'TB', 'Độ lệch (σ)', 'TB + σ', 'TB − σ', 'Mỗi cổ phiếu', 'Giá @ TB', 'Giá @ TB + σ', 'Giá @ TB − σ'];
      const body = rows.map((r) => {
        const sel = r.id === this.metric;
        const btn = '<button type="button" data-vbmetric="' + r.id + '" class="ov-vb-mbtn' + (sel ? ' active' : '') + '" aria-pressed="' + sel + '"' +
          (r.missing ? ' disabled' : '') + ' title="' + esc(r.missing ? (r.short ? 'Chưa đủ lịch sử trong khung này' : 'Chưa có số liệu') : 'Vẽ dải theo ' + r.label) + '">' +
          esc(r.label) + '</button>';
        if (r.missing) return '<tr class="is-missing"><th scope="row">' + btn + '</th><td colspan="9" class="dim">' +
          'Chưa đủ lịch sử trong khung này</td></tr>';
        return '<tr class="' + (sel ? 'is-sel' : '') + '"><th scope="row">' + btn + '</th>' +
          '<td><b>' + fmtX(r.current) + '</b></td><td>' + fmtX(r.mean) + '</td><td>' + fmtX(r.sd) + '</td><td>' + fmtX(r.plus) + '</td><td>' + fmtX(r.minus) + '</td>' +
          '<td>' + fmtFund(r.fund, idx) + ' <span class="dim">' + esc(r.fundLabel) + '</span></td>' +
          '<td>' + fmtPx(r.pxMean, idx) + '</td><td>' + fmtPx(r.pxPlus, idx) + '</td><td>' + fmtPx(r.pxMinus, idx) + '</td></tr>';
      }).join('');
      return '<div class="ov-vb-tblwrap"><table class="ov-vb-tbl"><thead><tr>' + head.map((h) => '<th scope="col">' + h + '</th>').join('') +
        '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    legendHtml(r, m) {
      if (!r || !r.enough) return '';
      const idx = this.isIndex();
      const items = ['<span class="ov-vb-lg l-price"><i></i>Giá = <b>' + fmtPx(r.price, idx) + '</b> (thực tế) @ ' + m.label + ' ' + fmtX(r.current) + 'x</span>']
        .concat(r.levels.map((L) => '<span class="ov-vb-lg l-' + L.id + '"><i></i>Giá = <b>' + fmtPx(L.px, idx) + '</b> @ ' + m.label + ' ' + fmtX(L.mult) + 'x' +
          ' <span class="dim">(' + esc(L.label) + ')</span></span>'));
      return '<div class="ov-vb-legend">' + items.join('') + '</div>';
    }

    chartHtml(r, m) {
      this.pts = null;
      if (!r || !r.enough) return '<p class="state-msg is-empty">Chưa đủ lịch sử ' + esc(m.label) + ' trong khung này để tính trung bình và độ lệch chuẩn.</p>';
      const pts = B().downsample(r.points, MAX_POINTS);
      this.pts = pts;
      const n = pts.length;
      let lo = Infinity, hi = -Infinity;
      pts.forEach((p) => {
        if (p.close < lo) lo = p.close;
        if (p.close > hi) hi = p.close;
        if (p.fund != null) [2, 1, 0, -1, -2].forEach((k) => { const v = B().bandAt(r, p, k); if (v == null) return; if (v < lo) lo = v; if (v > hi) hi = v; });
      });
      const pad = (hi - lo) * 0.05 || 1;
      lo = Math.max(0, lo - pad); hi += pad;
      this.yr = [lo, hi];
      const X = (i) => (n > 1 ? i / (n - 1) * W : W / 2);
      const Y = (v) => H - (v - lo) / (hi - lo) * H;
      const path = (fn) => {
        let d = '', on = false;
        pts.forEach((p, i) => {
          const v = fn(p);
          if (v == null || !isFinite(v)) { on = false; return; }
          d += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1);
          on = true;
        });
        return d;
      };
      const bands = r.levels.map((L) => '<path class="b-' + L.id + '" d="' + path((p) => B().bandAt(r, p, L.k)) + '"/>').join('');
      const price = '<path class="b-price" d="' + path((p) => p.close) + '"/>';
      const ticks = [0, 1, 2, 3].map((k) => {
        const v = hi - (hi - lo) * k / 3;
        return '<span class="ov-vb-y" style="top:' + (k / 3 * 100).toFixed(2) + '%">' + fmtAxis(v, this.isIndex()) + '</span>';
      }).join('');
      const grid = [1, 2].map((k) => '<line x1="0" x2="' + W + '" y1="' + (H * k / 3).toFixed(1) + '" y2="' + (H * k / 3).toFixed(1) + '"/>').join('');
      const long = r.to - r.from > 400 * 86400;
      const mid = pts[Math.floor((n - 1) / 2)];
      return '<div class="ov-vb-chart" tabindex="0" aria-label="Biểu đồ giá và 5 dải ' + esc(m.label) + '. Rê chuột, chạm hoặc dùng phím mũi tên trái phải để xem từng phiên.">' +
        ticks + '<svg class="ov-vb-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<g class="ov-vb-grid">' + grid + '</g><g class="ov-vb-lines">' + bands + price + '</g>' +
        '<line class="cur" x1="0" x2="0" y1="0" y2="' + H + '" visibility="hidden"/></svg><div class="ov-ftip" hidden></div></div>' +
        '<div class="ov-vb-x dim"><span>' + shortDate(pts[0].date, long) + '</span><span>' + shortDate(mid.date, long) + '</span><span>' +
        shortDate(pts[n - 1].date, long) + '</span></div>';
    }

    noteHtml(r, m) {
      const bits = ['Dải tính theo số liệu 4 quý gần nhất (không có dự phóng 12 tháng tới).'];
      const f = this.funds[this.metric];
      if (r && f && f.length) {
        const sp = B().span(this.span);
        const first = f[0].t;
        if (sp.months && first > B().monthsBack(r.to, sp.months)) bits.push('Lịch sử ' + m.label + ' mới có từ ' + shortDate(B().dateKey(first), true) + '.');
      }
      if (this.valErr && Object.keys(this.funds).length) bits.push(esc(this.valErr));
      return '<p class="ov-foot dim">' + bits.join(' ') + '</p>';
    }

    howHtml() {
      return '<details class="ov-fg-how"><summary>Cách tính</summary>' +
        '<p>Giống biểu đồ Price Bands của Bloomberg (bản 4 quý gần nhất). Mỗi phiên, bội số = giá đóng cửa chia số liệu mỗi cổ phiếu của 4 quý gần nhất ' +
        '(P/E = giá / lợi nhuận, P/B = giá / giá trị sổ sách cuối quý, P/CF = giá / dòng tiền từ hoạt động kinh doanh, P/S = giá / doanh thu). ' +
        'Chỉ tiêu nào không có số liệu thì không hiện: VN-Index chỉ có P/E, P/B; nhiều ngân hàng không có P/S, P/CF. Số liệu một quý chỉ được dùng sau ngày kết thúc quý khoảng 45 ngày, ' +
        'coi như ngày công bố, nên các dải đi bậc theo quý.</p>' +
        '<p>Trong khung đang chọn, lấy trung bình (TB) và độ lệch chuẩn (σ) của bội số. 5 dải = số liệu mỗi cổ phiếu × (TB + 2σ, TB + σ, TB, TB − σ, TB − 2σ). ' +
        'Giá trong chú thích = số liệu hiện tại × từng mức bội số, tức mức giá nếu thị trường định giá lại về mức đó. Phiên lỗ (số liệu âm) hoặc bội số quá cao ' +
        '(P/E trên 100, P/B trên 20) không tính vào trung bình.</p>' +
        '<p>Không có dải "12 tháng tới" vì cần lợi nhuận dự phóng của các công ty chứng khoán, chưa có nguồn miễn phí. Giá trên biểu đồ đã điều chỉnh theo cổ tức, chia tách. ' +
        'Số liệu mỗi cổ phiếu quy về số cổ phiếu hiện tại cho khớp giá đã điều chỉnh; trả cổ tức tiền mặt vẫn có thể làm bội số các năm cũ lệch đôi chút.</p>' +
        '<p>Lịch sử bội số của cổ phiếu có từ khoảng năm 2018; của VN-Index: P/E từ 2009, P/B từ khoảng 2016. Khung dài hơn lịch sử chỉ tính phần đã có.</p></details>';
    }

    pick(e) {
      const svg = this.body.querySelector('.ov-vb-svg');
      const n = this.pts ? this.pts.length : 0;
      if (!svg || !n) return;
      const box = svg.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
        if (e.type === 'pointerdown' && this.tip != null) { this.tip = null; this.showTip(); }
        return;
      }
      const j = Math.max(0, Math.min(n - 1, Math.round((e.clientX - box.left) / box.width * (n - 1))));
      if (j === this.tip) return;
      this.tip = j;
      this.showTip();
    }

    showTip() {
      const chart = this.body.querySelector('.ov-vb-chart');
      if (!chart) return;
      const tip = chart.querySelector('.ov-ftip'), cur = chart.querySelector('line.cur');
      const pts = this.pts || [], i = this.tip, r = this.res;
      if (i == null || !pts[i] || !r) { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); return; }
      const p = pts[i], idx = this.isIndex(), m = B().metric(this.metric);
      const cx = pts.length > 1 ? i / (pts.length - 1) * W : W / 2;
      cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); cur.setAttribute('visibility', 'visible');
      tip.innerHTML = '<b>Phiên ' + shortDate(p.date, true) + '</b>' +
        '<span>Giá <b>' + fmtPx(p.close, idx) + '</b></span>' +
        '<span>' + esc(m.label) + ' <b>' + (p.mult != null ? fmtX(p.mult) + 'x' : '—') + '</b></span>' +
        '<span>' + esc(m.fund) + ' ' + (p.fund != null ? fmtFund(p.fund, idx) : '—') + '</span>' +
        (p.fund != null ? r.levels.map((L) => '<span class="l-' + L.id + '">' + esc(L.label) + ' ' + fmtPx(B().bandAt(r, p, L.k), idx) + '</span>').join('') : '');
      tip.hidden = false;
      const cw = chart.clientWidth, tw = tip.offsetWidth;
      const px = cx / W * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, px - tw / 2)) + 'px';
    }
  }

  function loadPrefs(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
  function num(v, d) {
    return v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtX(v) { return num(v, 1); }
  // Giá: cổ phiếu nghìn đồng, chỉ số điểm (2 chữ số lẻ).
  function fmtPx(v, idx) { return num(v, 2); }
  // Số liệu mỗi cổ phiếu: cổ phiếu theo đồng (nguồn tính bằng nghìn đồng), chỉ số theo điểm.
  function fmtFund(v, idx) { return v == null ? '—' : idx ? num(v, 2) : num(v * 1000, 0) + ' đ'; }
  function fmtAxis(v, idx) { return num(v, Math.abs(v) >= 100 ? 0 : idx ? 1 : 2); }
  function shortDate(k, year) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (year ? '/' + k.slice(0, 4) : '') : ''; }
  function esc(s) { return VST.escapeHtml ? VST.escapeHtml(s) : String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }

  VST.PeBandsCard = PeBandsCard;
})();
