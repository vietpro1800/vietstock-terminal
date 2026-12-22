// Thẻ "Mùa altcoin" (trang Coin): chỉ số 0–100, diễn biến một năm, rổ altcoin so với Bitcoin, coin mạnh / yếu hơn Bitcoin nhất. Hàm tính js/altseason.js.
// new VST.AltseasonCard({ body, note, name(mã) → tên, onOpen(mã) }).setStore(store, lỗi). Kỳ so sánh (30 | 90 ngày) và khung lưu `vst.crypto.alt.v1`.
window.VST = window.VST || {};

(function () {
  const KEY = 'vst.crypto.alt.v1', NS = [[90, '90 ngày'], [30, '30 ngày']], W = 1000, H = 220, SHOW = 8;
  const A = () => VST.altseason, esc = (s) => VST.escapeHtml(s);
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const pc = (v, d) => (v == null ? '–' : (v >= 0.0005 ? '+' : v <= -0.0005 ? '−' : '') + nf(Math.abs(v) * 100, d == null ? 1 : d) + '%');
  const cls = (v) => (v == null ? 'dim' : v > 0 ? 'up' : v < 0 ? 'down' : 'ref');
  const dm = (k, y) => k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '');

  class AltseasonCard {
    constructor(o) {
      this.o = o;
      let p = {};
      try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
      this.n = p.n === 30 ? 30 : 90;
      this.all = false;
      const b = o.body;
      b.addEventListener('click', (e) => {
        const s = e.target.closest('button[data-n]'), r = e.target.closest('button[data-coin]');
        if (s) { this.n = +s.dataset.n; try { localStorage.setItem(KEY, JSON.stringify({ n: this.n })); } catch (err) { /* bỏ qua */ } this.render(); const x = b.querySelector('button[data-n="' + this.n + '"]'); if (x) x.focus({ preventScroll: true }); }
        if (e.target.closest('button[data-all]')) { this.all = !this.all; this.render(); }
        if (r && o.onOpen) o.onOpen(r.dataset.coin);
      });
      const pick = (e) => {
        const p2 = e.target.closest && e.target.closest('.als-plot');
        if (!p2 || !this.res) return;
        const q = p2.getBoundingClientRect(), n = this.res.dates.length;
        this.show(Math.max(0, Math.min(n - 1, Math.round((e.clientX - q.left) / q.width * (n - 1)))));
      };
      b.addEventListener('pointermove', pick);
      b.addEventListener('pointerdown', pick);
      b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.show(null); });
      b.addEventListener('keydown', (e) => {
        if (!e.target.classList.contains('als-plot') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const n = this.res.dates.length;
        this.show(Math.max(0, Math.min(n - 1, (this.cur == null ? n - 1 : this.cur) + (e.key === 'ArrowLeft' ? -1 : 1))));
      });
    }

    setStore(store, err) {
      if (store) this.store = store;
      else if (!this.store) { this.o.body.innerHTML = '<p class="state-msg is-error">' + esc(err || 'Chưa tải được giá coin.') + '</p>'; return; }
      this.render();
    }

    render() {
      const r = this.res = A().compute(this.store, { n: this.n, days: 365 });
      if (!r) { this.o.body.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử giá để tính.</p>'; return; }
      const L = r.dates.length - 1, z = r.zone, sp = A().spells(r), last = sp.slice(-4).reverse();
      this.o.note.textContent = 'Ngày ' + dm(r.dates[L]) + ' · ' + r.count[L] + ' altcoin';
      const cmp = (v, name) => (v == null ? '' : '<li><span class="dim">' + name + '</span><b class="t-' + A().zone(v).id + '">' + nf(v) + '</b></li>');
      const half = Math.min(this.all ? 100 : SHOW, Math.ceil(r.rows.length / 2)), mx = Math.max.apply(null, r.rows.map((x) => Math.abs(x.d)).concat([0.01]));
      const row = (x) => '<li><button type="button" data-coin="' + esc(x.symbol) + '"><b>' + esc(x.symbol) + '</b><span class="als-nm dim">' + esc(this.o.name ? this.o.name(x.symbol) : '') + '</span><i class="als-b ' + cls(x.d) + '"><b style="width:' + Math.max(2, Math.abs(x.d) / mx * 100).toFixed(0) + '%"></b></i><span class="als-v ' + cls(x.r) + '">' + pc(x.r) + '</span><span class="als-v ' + cls(x.d) + '">' + (x.d > 0 ? '+' : '−') + nf(Math.abs(x.d) * 100, 1) + '</span></button></li>';
      const head = '<div class="als-lh dim"><span>Coin</span><span>% ' + this.n + ' ngày</span><span>Hơn BTC (điểm %)</span></div>';
      const bk = r.basket[L] - 100;
      this.o.body.innerHTML = '<div class="als-top"><div class="als-now t-' + z.id + '"><p class="als-sc"><b>' + nf(r.now) + '</b><span>/100</span></p><p class="als-lb">' + z.label + '</p><p class="als-tx">' + z.text + '</p></div>' +
          '<div class="als-mid"><div class="als-bar" role="img" aria-label="Chỉ số mùa altcoin ' + nf(r.now) + ' trên 100"><i style="left:' + r.now.toFixed(1) + '%"></i></div><p class="als-ax dim"><span>Mùa Bitcoin</span><span>25</span><span>75</span><span>Mùa altcoin</span></p>' +
          '<ul class="als-cmp">' + cmp(r.week, 'Tuần trước') + cmp(r.month, 'Tháng trước') + '<li><span class="dim">Bitcoin ' + this.n + ' ngày</span><b class="' + cls(r.btc.r) + '">' + pc(r.btc.r) + '</b></li><li><span class="dim">Rổ altcoin so Bitcoin, 1 năm</span><b class="' + cls(bk) + '">' + pc(bk / 100) + '</b></li></ul></div></div>' +
        '<div class="als-ch"><p class="als-val" aria-live="off"></p><div class="ov-seg" role="group" aria-label="Kỳ so sánh với Bitcoin">' + NS.map((x) => '<button type="button" data-n="' + x[0] + '" class="' + (x[0] === this.n ? 'active' : '') + '" aria-pressed="' + (x[0] === this.n) + '">' + x[1] + '</button>').join('') + '</div></div>' +
        '<div class="als-plot" tabindex="0" aria-label="Chỉ số mùa altcoin một năm. Rê chuột, chạm hoặc dùng phím mũi tên để xem từng ngày.">' + this.svg() + '<i class="als-cur" hidden></i></div><div class="als-x dim"><span>' + dm(r.dates[0], true) + '</span><span>đường xanh: chỉ số · đường xám: rổ altcoin / Bitcoin</span><span>' + dm(r.dates[L], true) + '</span></div>' +
        (last.length ? '<p class="als-sp dim">Các đợt gần đây: ' + last.map((x) => (x.id === 'alt' ? 'mùa altcoin' : 'mùa Bitcoin') + ' ' + dm(x.from) + ' đến ' + dm(x.to) + ' (' + x.days + ' ngày)').join('; ') + '.</p>' : '') +
        '<div class="als-two"><div><h3 class="ov-sub-h">Mạnh hơn Bitcoin nhất</h3>' + head + '<ul>' + r.rows.slice(0, half).map(row).join('') + '</ul></div><div><h3 class="ov-sub-h">Yếu hơn Bitcoin nhất</h3>' + head + '<ul>' + r.rows.slice(-half).reverse().map(row).join('') + '</ul></div></div>' +
        (r.rows.length > SHOW * 2 ? '<button type="button" class="btn btn-sm" data-all>' + (this.all ? 'Thu gọn' : 'Xem tất cả ' + r.rows.length + ' coin') + '</button>' : '') +
        '<p class="als-ft dim">Chỉ số là tỷ lệ altcoin trong nhóm vốn hóa lớn tăng mạnh hơn Bitcoin trong ' + this.n + ' ngày. Từ 75 gọi là mùa altcoin, từ 25 trở xuống là mùa Bitcoin. Tính trên danh sách coin lớn hiện nay nên quá khứ có thể đẹp hơn thực tế. Không phải lời khuyên mua bán.</p>';
      this.show(null);
    }

    svg() {
      const r = this.res, n = r.dates.length, x = (i) => i / (n - 1) * W, y = (v) => H - 6 - v / 100 * (H - 12), f = (v) => v.toFixed(1);
      const lo = Math.min.apply(null, r.basket), hi = Math.max.apply(null, r.basket), yb = (v) => 10 + (hi - v) / Math.max(1e-9, hi - lo) * (H - 20);
      let d = '', pen = false;
      r.value.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + f(x(i)) + ' ' + f(y(v)); pen = true; });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><rect class="za" x="0" width="' + W + '" y="0" height="' + f(y(75)) + '"/><rect class="zb" x="0" width="' + W + '" y="' + f(y(25)) + '" height="' + f(H - y(25)) + '"/>' +
        '<path class="bk" d="' + r.basket.map((v, i) => (i ? 'L' : 'M') + f(x(i)) + ' ' + f(yb(v))).join('') + '"/><path class="ln" d="' + d + '"/></svg><span class="als-lv" style="top:' + f(y(75) / H * 100) + '%">75</span><span class="als-lv" style="top:' + f(y(25) / H * 100) + '%">25</span>';
    }

    show(i) {
      this.cur = i;
      const el = this.o.body.querySelector('.als-val'), c = this.o.body.querySelector('.als-cur'), r = this.res;
      if (!el || !r) return;
      const n = r.dates.length, k = i == null ? n - 1 : i, v = r.value[k];
      el.innerHTML = '<span class="dim">' + dm(r.dates[k], true) + '</span> ' + (v == null ? 'chưa đủ số liệu' : '<b class="t-' + A().zone(v).id + '">' + nf(v) + ', ' + A().zone(v).label.toLowerCase() + '</b>') + ' · rổ altcoin / Bitcoin <b>' + nf(r.basket[k], 1) + '</b>';
      c.hidden = i == null;
      if (i != null) c.style.left = (i / (n - 1) * 100) + '%';
    }
  }

  VST.AltseasonCard = AltseasonCard;
})();
