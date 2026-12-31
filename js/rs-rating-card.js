// Thẻ "Sức mạnh giá RS" (Tổng quan thị trường): bảng xếp hạng RS 1–99 (Dẫn đầu / Tăng hạng nhanh / RS dẫn trước giá / Yếu nhất) và bảng sức khỏe ngành.
// Hàm tính js/rs-rating.js, dùng lại kho giá của thẻ Mã trên đường MA (setStore), không gọi mạng thêm. Lựa chọn lưu `vst.overview.rsr.v1` = { view, ex, min }.
// Hạng RS mới nhất lưu `vst.rs.v1` = { date, r: { MÃ: RS } } để trang khác (Tổng quan một mã, báo cáo) đọc lại bằng VST.RsRatingCard.saved(mã).
// market = { exs, mins, min, index, info, page(mã) → địa chỉ, show(mã), where, prefKey, saveKey, csv } cho thị trường khác (Thị Trường Mỹ).
// new VST.RsRatingCard({ body, note, values: () => { MÃ: GTGD phiên (đồng) }, index: () => [{ date, close }] VN-Index, onOpen(mã) }).setStore(store, lỗi)
window.VST = window.VST || {};

(function () {
  const PREF_KEY = 'vst.overview.rsr.v1', SAVE_KEY = 'vst.rs.v1', PAGE = 15;
  const VIEWS = [['top', 'Dẫn đầu'], ['rise', 'Tăng hạng nhanh'], ['lead', 'RS dẫn trước giá'], ['low', 'Yếu nhất'], ['sector', 'Theo ngành']];
  const EXS = [['all', 'Tất cả']].concat(VST.exchanges ? VST.exchanges.list() : [['hose', 'HOSE'], ['hnx', 'HNX'], ['upcom', 'UPCoM']]);
  const MINS = [[0, 'Mọi thanh khoản'], [1e9, 'GTGD từ 1 tỷ'], [5e9, 'GTGD từ 5 tỷ'], [2e10, 'GTGD từ 20 tỷ']];
  const HINT = { top: 'Mã mạnh hơn phần lớn thị trường trong 3 đến 12 tháng.', rise: 'Mã tăng ít nhất 10 bậc RS trong một tháng và đang từ 50 trở lên.',
    lead: 'Tỷ số giá / VN-Index lập đỉnh 52 tuần trong khi giá còn thấp hơn đỉnh trên 3%: mã khỏe hơn thị trường trước khi bứt phá.', low: 'Mã yếu hơn phần lớn thị trường.', sector: 'Bấm một ngành để xem các mã của ngành.' };
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pc = (v) => (v == null ? '–' : Math.abs(v) < 0.0005 ? '0,0%' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, 1) + '%');
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'dim');
  const lv = (v) => (v >= 80 ? 5 : v >= 60 ? 4 : v >= 40 ? 3 : v >= 20 ? 2 : 1);

  class RsRatingCard {
    constructor(o) {
      this.o = o;
      const m = this.m = Object.assign({ exs: EXS, mins: MINS, min: 5e9, index: 'VN-Index', info: null, page: (s) => 'overview.html?symbol=' + encodeURIComponent(s), show: (s) => s, where: 'toàn thị trường', prefKey: PREF_KEY, saveKey: SAVE_KEY, file: 'xep-hang-rs-', csv: null }, o.market);
      let p = {};
      try { p = JSON.parse(localStorage.getItem(m.prefKey)) || {}; } catch (e) { /* bỏ qua */ }
      const ok = (l, v, d) => (l.some((x) => x[0] === v) ? v : d);
      this.view = ok(VIEWS, p.view, 'top');
      this.ex = ok(m.exs, p.ex, 'all'); // 'hnx' đã lưu sau ngày chuyển sàn → tất cả
      this.min = ok(m.mins, p.min, m.min);
      this.sector = null;
      this.max = PAGE;
      this.res = null;
      o.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]'), a = e.target.closest('[data-open]'), s = e.target.closest('[data-sec]');
        if (b) return this.act(b);
        if (a) { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && this.o.onOpen) { e.preventDefault(); this.o.onOpen(a.dataset.open); } return; }
        if (s) { this.sector = s.dataset.sec; this.view = 'top'; this.max = PAGE; this.render(); }
      });
      o.body.addEventListener('change', (e) => { if (e.target.matches('select[data-min]')) { this.min = +e.target.value; this.max = PAGE; this.save(); this.render(); this.focus('select[data-min]'); } });
    }

    act(b) {
      const d = b.dataset;
      if (d.act === 'view') { this.view = d.v; this.sector = null; this.max = PAGE; this.save(); }
      if (d.act === 'ex') { this.ex = d.v; this.max = PAGE; this.save(); }
      if (d.act === 'more') this.max += 30;
      if (d.act === 'all') { this.sector = null; this.view = 'sector'; }
      if (d.act === 'csv') return this.csv();
      this.render();
      this.focus('button[data-act="' + d.act + '"]' + (d.v ? '[data-v="' + d.v + '"]' : ''));
    }
    focus(q) { const x = this.o.body.querySelector(q); if (x) x.focus({ preventScroll: true }); }
    save() { try { localStorage.setItem(this.m.prefKey, JSON.stringify({ view: this.view, ex: this.ex, min: this.min })); } catch (e) { /* bỏ qua */ } }

    setStore(store, err) {
      if (!store) { if (!this.res) this.o.body.innerHTML = '<p class="state-msg is-error">' + esc(err || 'Chưa có lịch sử giá.') + '</p>'; return; }
      this.hasVal = false; // hạng mới: chờ GTGD của đúng phiên (refreshValues) rồi mới lọc thanh khoản
      this.res = VST.rsRating.build(store, { info: this.m.info || VST.universe.info, value: this.o.values(), index: this.o.index() });
      if (!this.res) { this.o.body.innerHTML = '<p class="state-msg is-empty">Lịch sử giá chưa đủ để xếp hạng.</p>'; return; }
      const r = {};
      this.res.rows.forEach((x) => { r[x.symbol] = x.rs; });
      try { localStorage.setItem(this.m.saveKey, JSON.stringify({ date: this.res.date, r: r })); } catch (e) { /* đầy bộ nhớ: bỏ qua */ }
      this.render();
    }
    // GTGD phiên có sau khi thẻ đã vẽ.
    refreshValues() {
      if (!this.res) return;
      const v = this.o.values();
      if (!Object.keys(v).length) return;
      const first = !this.hasVal;
      this.res.rows.forEach((x) => { x.value = v[x.symbol] || 0; });
      this.hasVal = true;
      if (first) this.render();
    }

    rows(max) { return VST.rsRating.pick(this.res, { view: this.view, ex: this.ex, min: this.hasVal ? this.min : 0, sector: this.sector, max: max }); }

    csv() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([VST.rsRating.toCsv(this.rows(), this.res.date, this.m.csv)], { type: 'text/csv;charset=utf-8' }));
      a.download = this.m.file + this.res.date + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }

    render() {
      const r = this.res;
      if (!r) return;
      if (!this.hasVal && r.rows.some((x) => x.value > 0)) this.hasVal = true;
      this.o.note.textContent = 'Phiên ' + r.date.slice(8, 10) + '/' + r.date.slice(5, 7) + ' · ' + nf(r.n, 0) + ' mã';
      const seg = (l, act, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + l.map((x) => '<button type="button" data-act="' + act + '" data-v="' + x[0] + '" class="' + (x[0] === cur ? 'active' : '') +
        '" aria-pressed="' + (x[0] === cur) + '">' + x[1] + '</button>').join('') + '</div>';
      const sec = this.view === 'sector';
      this.o.body.innerHTML = '<div class="rsr-ctrl">' + seg(VIEWS, 'view', this.view, 'Kiểu xem') + (sec ? '' : seg(this.m.exs, 'ex', this.ex, 'Sàn') +
        '<select class="input rsr-min" data-min aria-label="Lọc thanh khoản">' + this.m.mins.map((x) => '<option value="' + x[0] + '"' + (x[0] === this.min ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select>' +
        '<button type="button" class="btn btn-sm" data-act="csv">Xuất CSV</button>') + '</div>' +
        (this.sector ? '<p class="rsr-sec"><b>' + esc(this.sector) + '</b><button type="button" class="btn btn-sm" data-act="all">Mọi ngành</button></p>' : '<p class="rsr-hint dim">' + HINT[this.view].replace('VN-Index', this.m.index) + '</p>') +
        (sec ? this.secTable() : this.table()) +
        '<p class="ov-foot dim">RS 1 đến 99 là thứ hạng lợi suất 3, 6, 9, 12 tháng (3 tháng gần nhất tính gấp đôi) trong ' + nf(r.n, 0) + ' mã ' + this.m.where + ', 99 là mạnh nhất. Giá đóng cửa điều chỉnh, tính lại sau mỗi phiên. RS cao không có nghĩa là giá còn rẻ.</p>';
    }

    table() {
      const all = this.rows(), l = all.slice(0, this.max);
      if (!l.length) return '<p class="state-msg is-empty">Không có mã nào hợp điều kiện. Thử hạ mức thanh khoản hoặc chọn ' + this.m.exs[0][1] + '.</p>';
      const c = (v) => '<td class="' + cls(v) + '">' + pc(v) + '</td>', d = (v) => '<td class="' + cls(v) + '">' + (v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v)) + '</td>';
      return '<div class="rsr-wrap"><table class="rsr-t"><thead><tr><th>Mã</th><th>RS</th><th title="Số bậc RS thay đổi sau 5 phiên">1 tuần</th><th title="Số bậc RS thay đổi sau 21 phiên">1 tháng</th><th>Giá</th><th>% 1T</th><th>% 3T</th><th>% 6T</th><th>% 1N</th><th title="Giá so với đỉnh 52 tuần">So đỉnh</th><th class="l">3 tháng</th><th class="l">Ngành</th></tr></thead><tbody>' +
        l.map((x) => '<tr><td><a href="' + esc(this.m.page(x.symbol)) + '" data-open="' + esc(x.symbol) + '" data-sym="' + esc(x.symbol) + '"><b>' + esc(this.m.show(x.symbol)) + '</b></a>' + (x.rsHigh ? '<i class="rsr-hi" title="Tỷ số giá / ' + this.m.index + ' ở đỉnh 52 tuần">●</i>' : '') + '</td>' +
          '<td><span class="rsr-b l' + lv(x.rs) + '">' + x.rs + '</span></td>' + d(x.d5) + d(x.d21) + '<td>' + nf(x.price, 2) + '</td>' + c(x.r21) + c(x.r63) + c(x.r126) + c(x.r250) + c(x.off) + '<td class="l">' + spark(x.spark) + '</td><td class="l rsr-s">' + esc(x.sector) + '</td></tr>').join('') +
        '</tbody></table></div>' + (all.length > l.length ? '<button type="button" class="btn btn-sm rsr-more" data-act="more">Xem thêm (còn ' + (all.length - l.length) + ' mã)</button>' : '');
    }

    secTable() {
      const l = this.res.sectors;
      if (!l.length) return '<p class="state-msg is-empty">Chưa đủ số liệu theo ngành.</p>';
      const dm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7), n = l[0].dates.length;
      return '<div class="rsr-wrap"><table class="rsr-t rsr-sect"><thead><tr><th>Ngành</th><th>RS trung vị</th><th title="Tỷ lệ mã có RS từ 80">RS ≥ 80</th><th>Trên MA50</th><th title="Thay đổi điểm % sau 20 phiên">20 phiên</th><th title="Số mã ở đỉnh 52 tuần">Đỉnh mới</th>' +
        l[0].dates.map((x, i) => '<th class="h">' + ((n - 1 - i) % 3 === 0 ? dm(x) : '') + '</th>').join('') + '<th class="l">Mã khỏe nhất</th></tr></thead><tbody>' +
        l.map((s) => '<tr data-sec="' + esc(s.sector) + '"><td><button type="button" class="rsr-sb" data-sec="' + esc(s.sector) + '">' + esc(s.sector) + '</button></td><td><span class="rsr-b l' + lv(s.rs) + '">' + s.rs + '</span></td><td>' + s.strong + '%</td><td>' + (s.ma50 == null ? '–' : s.ma50 + '%') + '</td>' +
          '<td class="' + cls(s.d20) + '">' + (s.d20 == null ? '–' : (s.d20 > 0 ? '+' : s.d20 < 0 ? '−' : '') + Math.abs(s.d20)) + '</td><td>' + s.highs + '</td>' +
          s.hist.map((v, i) => '<td class="h' + (v == null ? '' : ' m' + Math.min(9, Math.floor(v / 10))) + '" title="' + dm(s.dates[i]) + ': ' + (v == null ? 'chưa có' : v + '% mã trên MA50') + '"></td>').join('') +
          '<td class="l">' + s.top.map((x) => '<a href="' + esc(this.m.page(x)) + '" data-open="' + esc(x) + '" data-sym="' + esc(x) + '">' + esc(this.m.show(x)) + '</a>').join(' ') + '</td></tr>').join('') +
        '</tbody></table></div><p class="rsr-key dim">Ô màu: % mã trên MA50 mỗi 5 phiên, <i class="m0"></i> 0% đến <i class="m4"></i> 50% đến <i class="m9"></i> 100%.</p>';
    }

    static saved(sym, key) { // → { rs, date } | null (cũ hơn 10 ngày thì bỏ)
      try {
        const v = JSON.parse(localStorage.getItem(key || SAVE_KEY));
        return v && v.r && v.r[sym] != null && Date.now() - Date.parse(v.date) < 10 * 86400000 ? { rs: v.r[sym], date: v.date } : null;
      } catch (e) { return null; }
    }
  }

  function spark(a) {
    const l = a.filter((v) => v > 0), lo = Math.min.apply(null, l), hi = Math.max.apply(null, l), k = hi > lo ? 18 / (hi - lo) : 0;
    return '<svg class="rsr-sp ' + (l[l.length - 1] >= l[0] ? 'up' : 'down') + '" viewBox="0 0 70 20" aria-hidden="true"><path d="' + l.map((v, i) => (i ? 'L' : 'M') + (i / Math.max(1, l.length - 1) * 69 + 0.5).toFixed(1) + ' ' + (19 - (v - lo) * k).toFixed(1)).join('') + '"/></svg>';
  }

  VST.RsRatingCard = RsRatingCard;
})();
