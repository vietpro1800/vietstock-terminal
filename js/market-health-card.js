// Thẻ "Nhiệt kế thị trường" (Tổng quan thị trường, ngay trên Bản tin): điểm 0–100, tỷ trọng cổ phiếu tham khảo, 5 phần (bấm để tới thẻ chi tiết), diễn biến điểm so với VN-Index.
// Hàm tính js/market-health.js; số liệu lấy từ thẻ Độ rộng nâng cao (cnt) và Nhịp thị trường (res), không gọi mạng riêng.
// new VST.MarketHealthCard({ body, note, collect: () => { index, series, timing } | null, target: { trend: id thẻ… }, onGo(id thẻ) thay cho cuộn trang tới thẻ }); .update() khi số liệu đổi.
window.VST = window.VST || {};

(function () {
  const N = 120;
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));
  const dm = (k, y) => k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '');
  const H = () => VST.marketHealth;

  class MarketHealthCard {
    constructor(o) {
      this.o = o;
      this.ix = o.index || 'VN-Index'; // tên chỉ số (thị trường khác truyền vào)
      o.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-go]');
        if (b && this.o.onGo) { this.o.onGo(b.dataset.go); return; }
        const t = b && document.getElementById(b.dataset.go);
        if (t) t.closest('section').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      });
      const pick = (e) => {
        const p = e.target.closest && e.target.closest('.mhl-plot');
        if (!p || !this.view) return;
        const r = p.getBoundingClientRect();
        this.show(Math.max(0, Math.min(this.view.length - 1, Math.floor((e.clientX - r.left) / r.width * this.view.length))));
      };
      o.body.addEventListener('pointermove', pick);
      o.body.addEventListener('pointerdown', pick);
      o.body.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.show(null); });
      o.body.addEventListener('keydown', (e) => {
        if (!e.target.classList.contains('mhl-plot') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const n = this.view.length;
        this.show(Math.max(0, Math.min(n - 1, (this.cur == null ? n - 1 : this.cur) + (e.key === 'ArrowLeft' ? -1 : 1))));
      });
    }

    update() {
      const d = this.o.collect();
      // Thẻ nguồn báo lỗi (chưa có bảng giá cả sàn): báo luôn, không quay "đang gom" mãi. Có kết quả cũ thì giữ.
      if (d && d.error) { if (!this.res) this.o.body.innerHTML = '<p class="state-msg is-error">' + esc(d.error) + '</p>'; return; }
      const r = d && H().build(d);
      if (!r) return;
      this.res = r;
      this.render();
    }

    render() {
      const r = this.res, z = r.zone, v = r.last, ch = r.prev ? v.score - r.prev.score : null;
      this.o.note.textContent = 'Phiên ' + dm(v.date);
      this.view = r.days.slice(-N);
      const c = r.check, pc = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x) * 100, 1) + '%';
      const chk = [c.high ? 'điểm từ 60 trở lên thì 10 phiên sau ' + this.ix + ' trung bình ' + pc(c.high.avg) : '', c.low ? 'điểm dưới 40 thì ' + (c.high ? '' : '10 phiên sau ' + this.ix + ' trung bình ') + pc(c.low.avg) : ''].filter(Boolean).join(', ');
      this.o.body.innerHTML = '<div class="mhl"><div class="mhl-now z-' + z.id + '">' + tube(v.score) + '<div><p class="mhl-sc"><b>' + v.score + '</b><span>/100</span></p><p class="mhl-lb">' + z.label + '</p>' +
          (ch == null ? '' : '<p class="mhl-ch dim">' + (Math.abs(ch) < 2 ? 'Gần như không đổi so với 5 phiên trước' : (ch > 0 ? 'Tăng ' : 'Giảm ') + Math.abs(ch) + ' điểm so với 5 phiên trước') + '</p>') +
          '<p class="mhl-al">Tỷ trọng cổ phiếu tham khảo <b>' + z.alloc + '</b></p><p class="mhl-ad">' + z.advice + '</p></div></div>' +
        '<ul class="mhl-parts">' + H().PARTS.map((p) => { const s = v.parts[p[0]], g = this.o.target && this.o.target[p[0]]; return '<li><button type="button"' + (g ? ' data-go="' + g + '" title="Xem thẻ chi tiết"' : ' disabled') + '><span class="mhl-n">' + p[1].replace('VN-Index', this.ix) + ' <small class="dim">' + nf(p[2] * 100) + '%</small></span>' +
          '<b class="' + (s == null ? '' : 'z-' + H().zone(s).id) + '">' + (s == null ? '–' : nf(s)) + '</b><span class="mhl-bar"><i class="' + (s == null ? '' : 'z-' + H().zone(s).id) + '" style="width:' + (s == null ? 0 : s.toFixed(0)) + '%"></i></span><small class="dim">' + esc(s == null ? 'Chưa có số liệu' : H().describe(p[0], v)) + '</small></button></li>'; }).join('') + '</ul>' +
        '<div class="mhl-hist"><p class="mhl-val" aria-live="off"></p><div class="mhl-plot" tabindex="0" aria-label="Điểm nhiệt kế ' + this.view.length + ' phiên gần nhất. Rê chuột, chạm hoặc dùng phím mũi tên để xem từng phiên.">' + this.svg() + '<i class="mhl-cur" hidden></i></div>' +
          '<div class="bav-x dim"><span>' + dm(this.view[0].date, true) + '</span><span>cột: điểm · đường: ' + this.ix + '</span><span>' + dm(v.date, true) + '</span></div></div></div>' +
        '<p class="ov-foot dim">Gộp 5 phần theo trọng số cố định, mỗi phần chấm 0 đến 100.' + (chk ? ' Trong ' + c.n + ' phiên gần đây: ' + chk + ' (mẫu ngắn, chỉ để tham khảo).' : '') + ' Không phải lời khuyên mua bán.</p>';
      this.show(null);
    }

    svg() {
      const v = this.view, n = v.length, W = 600, Hh = 150, bw = W / n;
      const lo = Math.min.apply(null, v.map((d) => d.close)), hi = Math.max.apply(null, v.map((d) => d.close)), f = (x) => x.toFixed(1);
      return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="' + W + '" y1="' + Hh * 0.5 + '" y2="' + Hh * 0.5 + '"/>' +
        v.map((d, i) => '<rect class="z-' + H().zone(d.score).id + '" x="' + f(i * bw + bw * 0.1) + '" width="' + f(bw * 0.8) + '" y="' + f(Hh - d.score / 100 * Hh) + '" height="' + f(d.score / 100 * Hh) + '"/>').join('') +
        '<path d="' + v.map((d, i) => (i ? 'L' : 'M') + f((i + 0.5) * bw) + ' ' + f(8 + (hi - d.close) / Math.max(1e-9, hi - lo) * (Hh - 16))).join('') + '"/></svg>';
    }

    show(i) {
      this.cur = i;
      const el = this.o.body.querySelector('.mhl-val'), c = this.o.body.querySelector('.mhl-cur');
      if (!el || !this.view) return;
      const n = this.view.length, d = this.view[i == null ? n - 1 : i], z = H().zone(d.score);
      el.innerHTML = '<span class="dim">' + dm(d.date, true) + '</span> <b class="z-' + z.id + '">' + d.score + ' điểm, ' + z.label.toLowerCase() + '</b> · ' + this.ix + ' <b>' + nf(d.close, 2) + '</b>';
      c.hidden = i == null;
      if (i != null) c.style.left = ((i + 0.5) / n * 100) + '%';
    }
  }

  // Ống nhiệt kế.
  function tube(s) {
    const h = 104 * s / 100;
    return '<svg class="mhl-tube" viewBox="0 0 44 150" aria-hidden="true"><rect class="g" x="14" y="6" width="16" height="122" rx="8"/><circle class="g" cx="22" cy="130" r="16"/><circle class="f" cx="22" cy="130" r="11.5"/><rect class="f" x="18" y="' + (122 - h).toFixed(1) + '" width="8" height="' + (h + 6).toFixed(1) + '" rx="4"/>' +
      [30, 50, 70].map((t) => '<line x1="32" x2="38" y1="' + (122 - 1.04 * t) + '" y2="' + (122 - 1.04 * t) + '"/>').join('') + '</svg>';
  }

  VST.MarketHealthCard = MarketHealthCard;
})();
