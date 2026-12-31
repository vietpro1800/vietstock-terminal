// Thẻ "Chứng quyền <mã>" trong Tổng quan một mã (overview.html). Chỉ hiện với cổ phiếu có chứng quyền (VST.config.warrants.unders)
// và tài khoản được mở trang Chứng quyền; chỉ tải (3 tệp JS + nến các mã CW) khi thẻ sắp vào khung nhìn.
// new VST.CwCard({ tile, title, body, source, cfg: VST.config.warrants, now (true: tải ngay, không chờ vào khung nhìn) }) → open(mã); rows = các mã đã tính
(function () {
  const VST = (window.VST = window.VST || {});
  const MAX = 6, FILES = ['js/warrants-data.js', 'js/warrants.js'];
  let loading = null;
  function version() { const m = /\?v=(\d+)/.exec((document.querySelector('script[src*="cw-card.js"]') || {}).src || ''); return m ? '?v=' + m[1] : ''; }
  function libs() {
    if (VST.warrants && VST.warrantTerms) return Promise.resolve();
    if (!loading) loading = Promise.all(FILES.map((f) => new Promise(function (ok, bad) { const s = document.createElement('script'); s.src = f + version(); s.onload = ok; s.onerror = () => bad(new Error('Không tải được tệp của thẻ chứng quyền.')); document.head.appendChild(s); }))).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  const num = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const pct = (v, d, s) => (v == null || !isFinite(v) ? '–' : (s && v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, d) + '%');
  const money = (v) => (v >= 1e9 ? num(v / 1e9, 2) + ' tỷ' : num(v / 1e6, 1) + ' tr');
  const cls = (v) => (v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref');

  class CwCard {
    constructor(o) {
      this.o = o; this.symbol = null; this.done = null; this.rows = null; this.visible = !!o.now || typeof IntersectionObserver === 'undefined';
      if (!this.visible) new IntersectionObserver((es) => { this.visible = es.some((e) => e.isIntersecting); if (this.visible) this.load(); }, { rootMargin: '200px' }).observe(o.tile);
      o.body.addEventListener('click', (e) => { const b = e.target.closest('[data-cw]'); if (b) VST.nav.open('warrants.html?cw=' + b.dataset.cw); });
    }
    open(symbol) {
      this.symbol = symbol; this.done = null; this.rows = null;
      const has = this.o.cfg.unders.indexOf(symbol) >= 0;
      this.o.tile.hidden = !has;
      if (!has) return;
      this.o.title.textContent = 'Chứng quyền ' + symbol;
      this.o.body.innerHTML = '<p class="state-msg is-loading">Đang tải chứng quyền…</p>';
      if (this.visible) this.load();
    }
    async load() {
      const sym = this.symbol; if (!sym || this.o.tile.hidden || this.done === sym) return;
      this.done = sym;
      try {
        await libs();
        const W = VST.warrants, now = Date.now(), day = (t) => Math.floor((t + 25200) / 86400);
        const got = await new VST.WarrantSource().loadTerms(), terms = got.terms;
        if (sym !== this.symbol) return;
        const list = Object.keys(terms).map((k) => terms[k]).filter((t) => t.under === sym && W.daysTo(t.last, now) >= 0);
        if (!list.length) { this.o.tile.hidden = true; return; }
        const r = await this.o.source.getHistoryBatch([sym].concat(list.map((t) => t.sym)), { label: 'Ngày', resolution: 'D', days: this.o.cfg.days });
        if (sym !== this.symbol) return;
        const u = r[sym] && r[sym].bars; if (!u) throw (r[sym] && r[sym].error) || new Error('Chưa có giá cổ phiếu.');
        const S = Math.round(u[u.length - 1].close * 1000), hv = W.histVol(u.map((b) => b.close), 60), last = day(u[u.length - 1].time);
        const rows = list.map(function (t) {
          const b = r[t.sym] && r[t.sym].bars, l = b && b[b.length - 1], p = b && b[b.length - 2], price = l ? Math.round(l.close * 100) * 10 : null, on = l && day(l.time) === last;
          return Object.assign({}, t, W.analyze(t, { price: price, S: S, sigma: hv, r: 0.045, now: now }), { chg: on && p ? l.close / p.close - 1 : 0, value: on ? l.volume * price : 0 });
        }).filter((x) => x.price != null);
        this.render(rows, u[u.length - 1].time, got);
      } catch (e) { if (sym === this.symbol) { this.done = null; this.o.body.innerHTML = '<p class="state-msg is-error">Chưa tải được chứng quyền. Kiểm tra mạng rồi mở lại mã.</p>'; } }
    }
    render(rows, time, got) {
      this.rows = rows;
      const W = VST.warrants, d = new Date((time + 25200) * 1000), dm = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
      const total = rows.reduce((a, r) => a + r.value, 0), top = rows.slice().sort((a, b) => b.value - a.value).slice(0, MAX), itm = rows.filter((r) => r.state === 'itm').length;
      this.o.body.innerHTML = '<p class="ov-s-sub dim">' + rows.length + ' mã đang niêm yết, ' + itm + ' mã trong giá, giao dịch ' + money(total) + ' phiên ' + dm + '.' + (got && got.by !== 'vnd' ? ' Chưa lấy được điều khoản mới, đang dùng bảng ngày ' + W.fmtDate(got.date) + '.' : '') + ' Các mã sôi động nhất:</p>' +
        '<div class="ov-peer-wrap"><table class="ov-peer ov-cw"><thead><tr><th>Mã</th><th>Phát hành</th><th class="num">Giá</th><th class="num">%</th><th class="num">GTGD</th><th class="num">Giá thực hiện</th><th class="num">Ngày còn</th><th class="num" title="Cổ phiếu cần tăng bao nhiêu để hòa vốn khi đáo hạn">Cần tăng</th><th class="num" title="Cổ phiếu tăng 1% thì chứng quyền tăng khoảng bấy nhiêu %">Đòn bẩy</th><th class="num" title="Biến động ngụ ý: càng thấp càng rẻ">BĐ ngụ ý</th></tr></thead><tbody>' +
        top.map((r) => '<tr data-cw="' + r.sym + '"><td><button type="button" class="ov-more" data-cw="' + r.sym + '">' + r.sym + '</button></td><td>' + r.issuer + '</td><td class="num ' + cls(r.chg) + '">' + num(r.price) + '</td><td class="num ' + cls(r.chg) + '">' + pct(r.chg, 1, true) + '</td><td class="num">' + (r.value ? money(r.value) : '0') + '</td><td class="num">' + num(r.strike) + '</td><td class="num">' + r.days + '</td><td class="num">' + pct(r.toBreakeven, 1, true) + '</td><td class="num">' + (r.effLev == null ? '–' : num(r.effLev, 1)) + '</td><td class="num">' + (r.ivWeak ? '≤ ' : '') + pct(r.iv, 0) + '</td></tr>').join('') + '</tbody></table></div>';
    }
  }
  VST.CwCard = CwCard;
})();
