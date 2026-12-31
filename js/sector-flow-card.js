// Thẻ "Tiền vào / ra theo ngành" (Tổng quan thị trường): thanh ròng từng ngành cho 1 / 5 / 10 / 20 phiên + lưới ngành × phiên (màu theo
// ròng / GTGD); bấm một ngành → cột ròng từng phiên và các mã kéo tiền vào / ra nhiều nhất. Hàm tính ở js/sector-flow.js,
// dữ liệu VST.SectorFlowSource (js/data.js, giá cả sàn từng phiên, lưu IndexedDB). Lựa chọn lưu `vst.overview.sfl.v1` = { k }.
// new VST.SectorFlowCard({ body, note, source, dates: () => ['YYYY-MM-DD'] (phiên giao dịch cũ → mới, chỉ phiên đã đóng cửa),
//   today: () => { date, rows } | null (phiên đang xem từ ov.boardRows), onOpen(mã) }).start(); .tick(); .refresh()
// Chỉ tải khi thẻ sắp vào khung nhìn.
window.VST = window.VST || {};

(function () {
  const PREF_KEY = 'vst.overview.sfl.v1';
  const KS = [[1, '1 phiên'], [5, '5 phiên'], [10, '10 phiên'], [20, '20 phiên']];
  const N = 20;
  const F = () => VST.sectorFlow;
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));

  class SectorFlowCard {
    constructor(o) {
      this.o = o;
      let p = {};
      try { p = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { /* bỏ qua */ }
      this.k = KS.some((x) => x[0] === p.k) ? p.k : 5;
      this.sector = null;
      this.days = [];
      this.at = 0;
      this.key = '';
      this.loading = false;
      this.visible = typeof IntersectionObserver === 'undefined';
      this.error = '';
      if (!this.visible) {
        const io = new IntersectionObserver((es) => {
          if (!es.some((e) => e.isIntersecting)) return;
          io.disconnect();
          this.visible = true;
          this.load();
        }, { rootMargin: '400px' });
        io.observe(o.body);
      }
      o.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-k]');
        if (b) {
          this.k = +b.dataset.k;
          try { localStorage.setItem(PREF_KEY, JSON.stringify({ k: this.k })); } catch (err) { /* bỏ qua */ }
          this.render();
          return;
        }
        const s = e.target.closest('[data-sec]');
        if (s) { this.sector = this.sector === s.dataset.sec ? null : s.dataset.sec; this.render(); return; }
        const a = e.target.closest('a[data-open]');
        if (a && this.o.onOpen && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); this.o.onOpen(a.dataset.open); }
      });
    }

    // now = true: tải ngay, không chờ thẻ vào khung nhìn (thẻ nằm trong lưới ô của Tổng quan).
    start(now) { this.ready = true; if (now) this.visible = true; this.load(); }

    tick() {
      if (!this.ready || !this.visible || this.loading) return;
      if (Date.now() - this.at >= (this.error ? 300000 : 3600000)) this.load();
      else if (this.days.length && Date.now() - (this.drawn || 0) > 60000) this.render(); // phiên đang diễn ra
    }

    async load() {
      if (!this.ready || !this.visible || this.loading) return;
      const dates = this.o.dates().slice(-N);
      if (!dates.length) return;
      this.loading = true;
      this.error = '';
      if (!this.days.length) this.o.body.innerHTML = '<p class="state-msg is-loading">Đang tải giá cả sàn ' + dates.length + ' phiên…</p>';
      try {
        this.days = await this.o.source.load(dates, (d, t) => {
          if (!this.days.length) this.o.body.innerHTML = '<p class="state-msg is-loading">Đang tải giá cả sàn: ' + d + '/' + t + ' phiên. Lần sau chỉ tải phiên mới.</p>';
        });
      } catch (e) {
        this.error = (e && e.message) || 'Không tải được giá cả sàn các phiên trước.';
      }
      this.at = Date.now();
      this.loading = false;
      this.render();
      if (this.o.onData) this.o.onData(this.list());
    }

    // Phiên cũ + phiên đang xem (nếu chưa có trong kho).
    list() {
      let l = this.days.slice();
      const t = this.o.today ? this.o.today() : null;
      if (t && t.date && (!l.length || t.date > l[l.length - 1].date)) {
        const p = F().pack(t.date, t.rows, true);
        if (Object.keys(p.s).length >= 50) l = l.concat(p).slice(-N);
      }
      return l;
    }

    refresh() { if (this.days.length && Date.now() - (this.drawn || 0) > 30000) this.render(); }

    render() {
      const el = this.o.body;
      const days = this.list();
      if (!days.length) {
        if (this.error) el.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>';
        return;
      }
      this.drawn = Date.now();
      const info = VST.universe.info;
      const m = F().matrix(days, info);
      const n = days.length, k = Math.min(this.k, n);
      const rows = F().table(m, k);
      if (this.sector && !m.sectors[this.sector]) this.sector = null;
      const last = days[n - 1];
      this.o.note.textContent = (k > 1 ? dm(days[n - k].date) + ' – ' : 'Phiên ') + dm(last.date) + (last.live ? ' · tạm tính' : '');
      const max = Math.max.apply(null, rows.map((r) => Math.abs(r.net)).concat([1]));
      const tot = F().sum(m.total.net, n - k, n), tv = F().sum(m.total.val, n - k, n);
      const top = rows.filter((r) => r.net > 0).slice(0, 3), bot = rows.filter((r) => r.net < 0).slice(-3).reverse();
      const names = (a) => a.map((r) => esc(r.sector)).join(', ');
      const turn = F().turns(m, 5).slice(0, 3);
      el.innerHTML =
        '<div class="sfl-top"><div class="ov-seg" role="group" aria-label="Số phiên cộng dồn">' + KS.map((x) => '<button type="button" data-k="' + x[0] + '" class="' +
          (x[0] === this.k ? 'active' : '') + '" aria-pressed="' + (x[0] === this.k) + '">' + x[1] + '</button>').join('') + '</div>' +
          '<p class="sfl-sum">Ròng toàn thị trường <b class="' + cls(tot) + '">' + ty(tot) + '</b> trên ' + ty(tv, true) + ' khớp lệnh. ' +
          (top.length ? 'Tiền vào mạnh nhất: <b>' + names(top) + '</b>. ' : '') + (bot.length ? 'Tiền ra mạnh nhất: <b>' + names(bot) + '</b>.' : '') +
          (turn.length ? ' Vừa đảo chiều trong 5 phiên: ' + turn.map((t) => '<b class="' + cls(t.now) + '">' + esc(t.sector) + (t.now > 0 ? ' (ra → vào)' : ' (vào → ra)') + '</b>').join(', ') + '.' : '') + '</p></div>' +
        '<div class="sfl-main">' +
          '<div class="sfl-bars" role="list">' + rows.map((r) => {
            const w = (Math.abs(r.net) / max * 50).toFixed(1);
            return '<button type="button" class="sfl-row' + (r.sector === this.sector ? ' on' : '') + '" data-sec="' + esc(r.sector) + '" aria-pressed="' + (r.sector === this.sector) + '" title="' +
              esc(r.sector) + ': GTGD ' + ty(r.val, true) + ', tỷ trọng ' + pc(r.share) + '"><span class="sfl-name">' + esc(r.sector) + '</span>' +
              '<span class="sfl-bar"><i class="' + cls(r.net) + '" style="' + (r.net >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w + '%"></i></span>' +
              '<b class="sfl-net ' + cls(r.net) + '">' + ty(r.net) + '</b><span class="sfl-share dim">' + pc(r.share) + (r.dShare != null && Math.abs(r.dShare) >= 0.005 ? ' <i class="' + cls(r.dShare) + '">' + (r.dShare > 0 ? '▲' : '▼') + '</i>' : '') + '</span></button>';
          }).join('') + '</div>' +
          '<div class="sfl-side">' + (this.sector ? this.detail(days, m) : this.heat(m, rows)) + '</div>' +
        '</div>' +
        '<p class="ov-foot dim">Tiền vào = giá trị khớp lệnh của các mã tăng giá, tiền ra = của các mã giảm giá, mã đứng giá không tính. Đây là ước lượng theo chiều giá, không phải mua bán chủ động. Cột % là tỷ trọng thanh khoản của ngành, mũi tên so với các phiên trước đó.' +
        (this.error ? ' Lần cập nhật gần nhất lỗi: ' + esc(this.error) : '') + '</p>';
    }

    heat(m, rows) {
      const n = m.dates.length;
      const step = n > 10 ? 5 : 2;
      return '<h3 class="ov-sub-h">Luân chuyển ' + n + ' phiên</h3><div class="sfl-heatwrap"><table class="sfl-heat" aria-hidden="true"><thead><tr><th></th>' +
        m.dates.map((d, i) => '<th>' + ((n - 1 - i) % step === 0 ? dm(d) : '') + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map((r) => '<tr data-sec="' + esc(r.sector) + '"><th>' + esc(r.sector) + '</th>' + m.dates.map((d, i) => {
          const g = m.sectors[r.sector];
          return '<td class="hm-' + F().bucket(g.net[i], g.val[i]) + '" title="' + esc(r.sector) + ' ' + dm(d) + ': ròng ' + ty(g.net[i]) + ' / ' + ty(g.val[i], true) + '"></td>';
        }).join('') + '</tr>').join('') + '</tbody></table></div>' +
        '<p class="sfl-key dim"><i class="hm-d5"></i><i class="hm-d3"></i><i class="hm-d1"></i> ra &nbsp; vào <i class="hm-u1"></i><i class="hm-u3"></i><i class="hm-u5"></i> · đậm hơn = nghiêng hẳn về một phía. Bấm một ngành để xem mã.</p>';
    }

    detail(days, m) {
      const sec = this.sector, g = m.sectors[sec], n = m.dates.length;
      const max = Math.max.apply(null, g.net.map(Math.abs).concat([1]));
      const st = F().streak(g.net);
      const s = F().stocks(days, VST.universe.info, sec, this.k, 6);
      const li = (r) => '<li><a href="overview.html?symbol=' + encodeURIComponent(r.symbol) + '" data-open="' + esc(r.symbol) + '"><b>' + esc(r.symbol) + '</b><span class="' + cls(r.pct) + '">' +
        (r.pct > 0 ? '+' : '') + pc(r.pct, 1) + '</span><span class="' + cls(r.net) + '">' + ty(r.net) + '</span></a></li>';
      return '<div class="sfl-dh"><h3 class="ov-sub-h">' + esc(sec) + '</h3><button type="button" class="btn btn-sm" data-sec="' + esc(sec) + '">Mọi ngành</button></div>' +
        '<p class="ov-s-sub dim">' + (Math.abs(st) > 1 ? (st > 0 ? 'Tiền vào ' : 'Tiền ra ') + Math.abs(st) + ' phiên liên tiếp. ' : '') + 'Ròng từng phiên, ' + n + ' phiên gần nhất.</p>' +
        '<div class="sfl-cols" role="img" aria-label="Dòng tiền ròng từng phiên của ngành ' + esc(sec) + '">' + g.net.map((v, i) =>
          '<span title="' + dm(m.dates[i]) + ': ' + ty(v) + '"><i class="' + cls(v) + '" style="' + (v >= 0 ? 'bottom:50%' : 'top:50%') + ';height:' + (Math.abs(v) / max * 50).toFixed(1) + '%"></i></span>').join('') + '</div>' +
        '<div class="ov-ma-x dim sfl-x"><span>' + dm(m.dates[0]) + '</span><span>' + dm(m.dates[n - 1]) + '</span></div>' +
        '<div class="sfl-lists"><div><h4>Hút tiền (' + Math.min(this.k, n) + ' phiên)</h4><ul>' + (s.in.map(li).join('') || '<li class="dim">Không có mã</li>') + '</ul></div>' +
        '<div><h4>Mất tiền (' + Math.min(this.k, n) + ' phiên)</h4><ul>' + (s.out.map(li).join('') || '<li class="dim">Không có mã</li>') + '</ul></div></div>';
    }
  }

  function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  // Triệu đồng → chữ tỷ / nghìn tỷ.
  function ty(v, plain) {
    const a = Math.abs(v) / 1000;
    const t = a >= 10000 ? (a / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' nghìn tỷ' : a.toLocaleString('vi-VN', { maximumFractionDigits: a < 10 ? 1 : 0 }) + ' tỷ';
    return (plain ? '' : v > 0 ? '+' : v < 0 ? '−' : '') + t;
  }
  function pc(v, d) { return (v * 100).toLocaleString('vi-VN', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) + '%'; }
  function dm(k) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) : ''; }

  VST.SectorFlowCard = SectorFlowCard;
})();
