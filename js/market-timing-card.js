// Thẻ "Nhịp thị trường" (Tổng quan thị trường): trạng thái VN-Index kiểu O'Neil (js/market-timing.js), số ngày phân phối trong 25 phiên, biểu đồ chỉ số tô nền
// theo trạng thái + dấu ngày phân phối / ngày bùng nổ, lịch sử đổi trạng thái và hiệu quả trong quá khứ. Nến VN-Index ~10 năm (1 lệnh, khi thẻ sắp vào khung nhìn).
// new VST.MarketTimingCard({ body, note, source, market }).start(); .tick(). market = { sym, name, prefKey, closed(nến) → phiên đã chốt } cho thị trường khác VN-Index. Khung thời gian lưu `vst.overview.mtm.v1` = { span }.
window.VST = window.VST || {};

(function () {
  const PREF_KEY = 'vst.overview.mtm.v1';
  const SPANS = [[120, '6 tháng'], [250, '1 năm'], [750, '3 năm']];
  const YEARS = 10, W = 1000, H = 230, VH = 52;
  const T = () => VST.marketTiming;
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pc = (v, d) => (v == null ? '–' : (Math.abs(v) * 100 < 0.5 * Math.pow(10, -(d == null ? 1 : d)) ? '' : v > 0 ? '+' : '−') + nf(Math.abs(v) * 100, d == null ? 1 : d) + '%');
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));
  function dm(t, y) { const d = new Date((t + 7 * 3600) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (y ? '/' + d.getUTCFullYear() : ''); }

  class MarketTimingCard {
    constructor(o) {
      this.o = o;
      this.m = Object.assign({ sym: 'VNINDEX', name: 'VN-Index', prefKey: PREF_KEY, rule: 'chỉnh cho VN-Index' }, o.market);
      let p = {};
      try { p = JSON.parse(localStorage.getItem(this.m.prefKey)) || {}; } catch (e) { /* bỏ qua */ }
      this.span = SPANS.some((x) => x[0] === p.span) ? p.span : 250;
      this.at = 0;
      this.visible = typeof IntersectionObserver === 'undefined';
      if (!this.visible) {
        const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); this.visible = true; this.load(); } }, { rootMargin: '400px' });
        io.observe(o.body);
      }
      const b = o.body;
      b.addEventListener('click', (e) => {
        const s = e.target.closest('button[data-span]');
        if (!s) return;
        this.span = +s.dataset.span;
        try { localStorage.setItem(this.m.prefKey, JSON.stringify({ span: this.span })); } catch (err) { /* bỏ qua */ }
        this.render();
        const a = b.querySelector('button[data-span="' + this.span + '"]');
        if (a) a.focus({ preventScroll: true });
      });
      b.addEventListener('pointermove', (e) => this.pick(e));
      b.addEventListener('pointerdown', (e) => this.pick(e));
      b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.show(null); });
      b.addEventListener('keydown', (e) => {
        if (!e.target.classList.contains('mtm-plot') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const n = this.view.length;
        this.show(Math.max(0, Math.min(n - 1, (this.cur == null ? n - 1 : this.cur) + (e.key === 'ArrowLeft' ? -1 : 1))));
      });
    }

    start(now) { this.ready = true; if (now) this.visible = true; this.load(); }
    tick() { if (this.ready && this.visible && !this.busy && Date.now() - this.at >= (this.error ? 300000 : 3600000)) this.load(); }

    async load() {
      if (!this.ready || !this.visible || this.busy) return;
      this.busy = true;
      try {
        const bars = await this.o.source.getHistory(this.m.sym, { label: 'Ngày', resolution: 'D', days: 365 * YEARS });
        this.setBars(bars);
        this.error = '';
      } catch (e) {
        this.error = (e && e.message) || 'Không tải được lịch sử ' + this.m.name + '.';
        if (!this.res) this.o.body.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>';
      }
      this.busy = false;
      this.at = Date.now();
    }

    setBars(bars) {
      // Chỉ phiên đã đóng cửa: khối lượng trong phiên chưa đủ để so với phiên trước.
      const t = !this.m.closed && VST.ForeignSource ? VST.ForeignSource.vnToday() : null;
      const l = (bars || []).filter((b) => (this.m.closed ? this.m.closed(dayKey(b.time)) : !t || t.closed || dayKey(b.time) < t.date));
      if (l.length < 120) { this.o.body.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử ' + this.m.name + '.</p>'; return; }
      this.bars = l;
      this.res = T().run(l);
      this.st = T().stats(this.res);
      if (this.o.onData) this.o.onData();
      this.render();
    }

    // Trạng thái mới nhất cho thẻ khác: { state, label, dist, since }.
    last() {
      if (!this.res) return null;
      const d = this.res.days[this.res.days.length - 1], e = this.res.events[this.res.events.length - 1];
      return { state: d.state, label: T().STATE[d.state], dist: d.dist, date: dayKey(d.time), since: e ? e.time : null };
    }

    render() {
      const R = this.res;
      if (!R) return;
      const d = R.days, n = d.length, z = d[n - 1], ev = R.events, last = ev[ev.length - 1];
      this.o.note.textContent = 'Phiên ' + dm(z.time);
      this.view = d.slice(-this.span);
      const wk = d.slice(-25);
      const seg = '<div class="ov-seg" role="group" aria-label="Khoảng thời gian">' + SPANS.map((x) => '<button type="button" data-span="' + x[0] + '" class="' + (x[0] === this.span ? 'active' : '') + '" aria-pressed="' + (x[0] === this.span) + '">' + x[1] + '</button>').join('') + '</div>';
      const why = last ? ' từ ' + dm(last.time, true) + ' (' + last.why.charAt(0).toLowerCase() + last.why.slice(1) + ')' : '';
      const S = this.st, row = (k, name) => { const g = S[k]; return '<tr><th><i class="mtm-d ' + k + '"></i>' + name + '</th><td>' + nf(g.n, 0) + '</td><td class="' + cls(g.avg) + '">' + pc(g.avg) + '</td><td>' + (g.win == null ? '–' : nf(g.win * 100, 0) + '%') + '</td></tr>'; };
      this.o.body.innerHTML = '<div class="mtm-top"><div class="mtm-now ' + z.state + '"><b>' + T().STATE[z.state] + '</b><span>' + esc(why.trim()) + '</span><p>' + T().ADVICE[z.state] + (z.rally >= 1 ? ' Đang là ngày ' + z.rally + ' của nhịp hồi' + (z.rally < T().PARAMS.day ? ', từ ngày 4 mới xét bùng nổ theo đà.' : ', chờ phiên tăng từ 1,2% với khối lượng cao hơn phiên trước.') : '') + '</p></div>' +
        '<div class="mtm-dist"><span>Ngày phân phối trong 25 phiên</span><b class="' + (z.dist >= 5 ? 'down' : z.dist >= 3 ? 'ref' : 'up') + '">' + z.dist + '</b><div class="mtm-dots" role="img" aria-label="' + z.dist + ' ngày phân phối còn hiệu lực trong 25 phiên gần nhất">' +
          wk.map((x) => '<i class="' + (x.active ? 'on' : x.ftd ? 'ftd' : '') + '" title="' + dm(x.time) + ': ' + pc(x.chg, 2) + (x.dd ? (x.active ? ', ngày phân phối' : ', ngày phân phối đã hết hiệu lực') : x.ftd ? ', ngày bùng nổ theo đà' : '') + '"></i>').join('') + '</div><small class="dim">Từ 5 ngày trở lên là áp lực bán lớn</small></div></div>' +
        '<div class="mtm-ch"><p class="mtm-val" aria-live="off"></p>' + seg + '</div>' +
        '<div class="mtm-plot" tabindex="0" aria-label="' + this.m.name + ' theo trạng thái thị trường. Rê chuột, chạm hoặc dùng phím mũi tên để xem từng phiên.">' + this.svg() + '<i class="mtm-cur" hidden></i></div>' +
        '<div class="bav-x dim"><span>' + dm(this.view[0].time, true) + '</span><span>' + dm(z.time, true) + '</span></div>' +
        '<p class="mtm-key dim"><i class="mtm-d up"></i> tăng xác nhận <i class="mtm-d press"></i> chịu áp lực <i class="mtm-d corr"></i> điều chỉnh · ▲ ngày bùng nổ theo đà · chấm đỏ: ngày phân phối</p>' +
        '<div class="mtm-two"><div><h3 class="ov-sub-h">Các lần đổi trạng thái gần đây</h3><ul class="mtm-ev">' + ev.slice(-6).reverse().map((x) => '<li><i class="mtm-d ' + x.to + '"></i><span>' + dm(x.time, true) + '</span><b>' + T().STATE[x.to] + '</b><small class="dim">' + esc(x.why) + '' + ', ' + this.m.name + ' ' + nf(x.close, 2) + '</small></li>').join('') + '</ul></div>' +
        (S ? '<div><h3 class="ov-sub-h">Kiểm chứng quá khứ từ ' + dm(S.from, true) + '</h3><table class="mtm-t"><thead><tr><th>Trạng thái</th><th>Số phiên</th><th>20 phiên sau</th><th>Tỷ lệ tăng</th></tr></thead><tbody>' + row('up', 'Tăng xác nhận') + row('press', 'Chịu áp lực') + row('corr', 'Điều chỉnh') + '</tbody></table>' +
          '<p class="mtm-res">Theo nhịp (100% / 50% / 0% cổ phiếu): <b class="' + cls(S.timed.ret) + '">' + pc(S.timed.ret, 0) + '</b>, sụt giảm sâu nhất <b>' + pc(S.timed.dd, 0) + '</b>. Mua và giữ: <b class="' + cls(S.hold.ret) + '">' + pc(S.hold.ret, 0) + '</b>, sụt giảm sâu nhất <b>' + pc(S.hold.dd, 0) + '</b>.' +
          (S.timed.ret < S.hold.ret ? ' Cách này kiếm ít hơn mua và giữ' + (S.timed.dd > S.hold.dd ? ' nhưng sụt giảm nhẹ hơn' : '') + '.' : '') + '</p></div>' : '') + '</div>' +
        '<p class="ov-foot dim">Quy tắc của William O\'Neil' + (this.m.rule ? ' ' + this.m.rule : '') + ', chưa tính phí giao dịch và cổ tức. Kết quả quá khứ không bảo đảm cho tương lai.' + (this.error ? ' Lần cập nhật gần nhất lỗi: ' + esc(this.error) : '') + '</p>';
      this.show(null);
    }

    svg() {
      const v = this.view, n = v.length, bw = W / n;
      let lo = Infinity, hi = -Infinity, vm = 1;
      v.forEach((d) => { lo = Math.min(lo, d.close, d.ma50 || d.close); hi = Math.max(hi, d.close, d.ma50 || d.close); vm = Math.max(vm, d.vol); });
      const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
      const y = (p) => (hi - p) / (hi - lo) * (H - VH - 6), x = (i) => (i + 0.5) * bw, f = (q) => q.toFixed(1);
      this.y = y;
      let s = '', a = 0;
      for (let i = 1; i <= n; i++) if (i === n || v[i].state !== v[a].state) { s += '<rect class="bg ' + v[a].state + '" x="' + f(a * bw) + '" y="0" width="' + f((i - a) * bw) + '" height="' + H + '"/>'; a = i; }
      v.forEach((d, i) => { const h = d.vol / vm * VH; s += '<rect class="v' + (d.dd ? ' dd' : '') + '" x="' + f(i * bw + bw * 0.12) + '" y="' + f(H - h) + '" width="' + f(bw * 0.76) + '" height="' + f(h) + '"/>'; });
      const path = (k) => { let p = '', on = false; v.forEach((d, i) => { if (d[k] == null) { on = false; return; } p += (on ? 'L' : 'M') + f(x(i)) + ' ' + f(y(d[k])); on = true; }); return p; };
      s += '<path class="ma" d="' + path('ma50') + '"/><path class="ln" d="' + path('close') + '"/>';
      // Dấu vẽ bằng HTML để không méo theo khung co giãn.
      const mk = v.map((d, i) => (d.ftd || (d.dd && n <= 250) ? '<i class="' + (d.ftd ? 'mf' : 'md') + '" style="left:' + ((i + 0.5) / n * 100).toFixed(2) + '%;top:' + (y(d.close) / H * 100).toFixed(2) + '%">' + (d.ftd ? '▲' : '') + '</i>' : '')).join('');
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + s + '</svg>' + mk;
    }

    pick(e) {
      const p = e.target.closest && e.target.closest('.mtm-plot');
      if (!p || !this.view) return;
      const r = p.getBoundingClientRect();
      this.show(Math.max(0, Math.min(this.view.length - 1, Math.floor((e.clientX - r.left) / r.width * this.view.length))));
    }
    show(i) {
      this.cur = i;
      const el = this.o.body.querySelector('.mtm-val'), c = this.o.body.querySelector('.mtm-cur');
      if (!el || !this.view) return;
      const n = this.view.length, d = this.view[i == null ? n - 1 : i];
      el.innerHTML = '<span class="dim">' + dm(d.time, true) + '</span> ' + this.m.name + ' <b>' + nf(d.close, 2) + '</b> <span class="' + cls(d.chg) + '">' + pc(d.chg, 2) + '</span> · ' + T().STATE[d.state] + ' · ' + d.dist + ' ngày phân phối' + (d.ftd ? ' · <b class="up">bùng nổ theo đà</b>' : d.dd ? ' · <b class="down">phân phối</b>' : '');
      c.hidden = i == null;
      if (i != null) c.style.left = ((i + 0.5) / n * 100) + '%';
    }
  }
  // 'YYYY-MM-DD' giờ VN của mốc Unix giây; nhớ sẵn theo ngày (gọi cho từng nến của ~1.500 mã: new Date + toISOString chậm gấp ~30 lần).
  const DAY_KEYS = {};
  function dayKey(t) { const d = Math.floor((t + 25200) / 86400); let s = DAY_KEYS[d]; if (s === undefined) s = DAY_KEYS[d] = new Date(d * 86400000).toISOString().slice(0, 10); return s; }

  VST.MarketTimingCard = MarketTimingCard;
})();
