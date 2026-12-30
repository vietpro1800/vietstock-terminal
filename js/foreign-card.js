// Thẻ "Khối ngoại" toàn thị trường ở Tổng quan (js/overview-page.js). Hàm tính ở js/foreign-flow.js; trang tự tải dữ liệu rồi gọi set().
// Nút khung 20 phiên | 1 năm | 5 năm | Tất cả và nút Tổng | HSX (gồm HNX) | UPCoM, nhớ ở localStorage `vst.overview.foreign.v1`; mặc định 20 phiên, Tổng.
// Mỗi cột = giá trị mua trừ bán của một phiên / tuần / tháng / quý; rê chuột, chạm hoặc phím mũi tên chọn cột → hộp mua, bán, ròng.
// Phiên không có số ghi rõ là thiếu, không tính thành 0.
// Đường % nước ngoài nắm trên trục riêng bên phải, nút ẩn / hiện (opts.ownBtn, nhớ cùng khung, mặc định hiện). Đường đứt ở chỗ nguồn không có số, không nối.
// Bản toàn thị trường: chỉ nút HSX (gồm HNX) có đường, số do web tự cộng từ từng cổ phiếu và ghi rõ như vậy; Tổng, UPCoM chưa có số tin được thì nói rõ, không mượn số HSX.
// Bản một mã (Tổng quan mã, js/overview-symbol.js, opts.symbol): không có nút sàn, số từ js/foreign-own.js, nhớ ở `vst.overview.foreignsym.v1`.
window.VST = window.VST || {};

(function () {
  const STORE_KEY = 'vst.overview.foreign.v1', SYM_KEY = 'vst.overview.foreignsym.v1';
  const F = VST.foreignFlow, ov = VST.overview;
  const esc = (s) => VST.escapeHtml(s);

  class ForeignCard {
    // opts: { body, seg (nút khung), exSeg (nút sàn) } hoặc bản một mã { body, seg, ownBtn, symbol: true }
    constructor(opts) {
      this.o = opts;
      this.el = opts.body;
      this.key = opts.symbol ? SYM_KEY : STORE_KEY;
      const s = load(this.key);
      this.range = F.RANGES.some((r) => r.id === s.range) ? s.range : '20d';
      this.ex = F.EX.some((x) => x.id === s.ex) ? s.ex : 'all';
      this.own = s.own !== false;
      this.data = null;
      this.cols = [];
      this.tip = null;
      this._seg(opts.seg, F.RANGES, 'range');
      if (opts.exSeg) this._seg(opts.exSeg, F.EX, 'ex');
      if (opts.ownBtn) this._ownBtn(opts.ownBtn);
      this._bind();
    }

    _seg(box, list, k) {
      box.innerHTML = list.map((r) => '<button type="button" data-v="' + r.id + '"' + (r.id === 'hsx' ? ' title="HSX gồm cả HNX (mã HNX đã chuyển sang HSX từ 28/12/2026)"' : '') +
        ' aria-pressed="' + (r.id === this[k]) + '"' + (r.id === this[k] ? ' class="active"' : '') + '>' + esc(r.label) + '</button>').join('');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (!b || b.dataset.v === this[k]) return;
        this[k] = b.dataset.v;
        this._save();
        box.querySelectorAll('button[data-v]').forEach((x) => {
          const on = x.dataset.v === this[k];
          x.classList.toggle('active', on);
          x.setAttribute('aria-pressed', String(on));
        });
        this.tip = null;
        this.render();
      });
    }

    _save() { save(this.key, this.o.symbol ? { range: this.range, own: this.own } : { range: this.range, ex: this.ex, own: this.own }); }

    _ownBtn(b) {
      const show = () => {
        const t = this.own ? 'Ẩn đường tỷ lệ sở hữu nước ngoài' : 'Hiện đường tỷ lệ sở hữu nước ngoài';
        b.classList.toggle('active', this.own); b.setAttribute('aria-pressed', String(this.own)); b.title = t;
      };
      show();
      b.addEventListener('click', () => { this.own = !this.own; this._save(); show(); this.render(); });
    }

    // Bản một mã: { days: [{ date, all: [mua, bán] }], long, loading, error, bars (nến của mã), live: { all } | null,
    //   own: [{ date, own, limit }] | null (đang tải) | 'fail', foot (HTML dưới biểu đồ), note (ghi thêm), idle (HTML thay cả thẻ: đang tải, không áp dụng) }
    // d: { days (phiên của VST.foreignFlow), long (đã có lịch sử dài), loading, error, bars (nến VN-Index), live: { all|hsx|upcom: { buyVal, sellVal, buyVol, sellVol, symbols } } | null }
    set(d) { this.data = d || {}; this.render(); }

    // Các phiên gần nhất theo sàn, kèm phiên thiếu số và phiên đang diễn ra: cũng là số liệu cho bản tin của trang.
    rows(ex, n) {
      const d = this.data || {};
      return ov.foreignDays(this._series(ex).slice(-n - 5), d.bars, d.live ? d.live[ex] : null, n);
    }

    // Trang vẽ lại thẻ theo giá realtime nên chuỗi nhiều năm chỉ dựng lại khi có dữ liệu mới.
    _series(ex) {
      const days = (this.data && this.data.days) || [];
      if (!this.memo || this.memo.days !== days) this.memo = { days: days };
      return this.memo[ex] || (this.memo[ex] = this.o.symbol ? days : F.series(days, ex));
    }

    render() {
      const d = this.data;
      if (!d) return;
      const el = this.el, day = this.range === '20d';
      if (d.idle) { this.cols = []; el.innerHTML = d.idle; return; }
      if (!day && !d.long) {
        this.cols = [];
        el.innerHTML = d.loading ? '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>'
          : '<p class="state-msg is-error">Chưa tải được lịch sử dài. Khung 20 phiên vẫn xem được; web tự thử lại sau.</p>';
        return;
      }
      if (day) this._day(); else this._long();
      if (this.tip != null && this.tip >= this.cols.length) this.tip = null;
      this.showTip();
    }

    _empty() {
      const d = this.data;
      this.cols = [];
      this.el.innerHTML = '<p class="dim">' + esc(d.error || 'Chưa có dữ liệu khối ngoại.') + '</p>';
    }

    _day() {
      const d = this.data, rows = this.rows(this.ex, F.range('20d').sessions), s = ov.foreign(rows);
      if (!s) { this._empty(); return; }
      this.cols = rows.map((r) => ({ from: ov.dateKey(r.time), to: ov.dateKey(r.time), title: 'Phiên ' + fDate(r.time, true), missing: r.missing, live: r.live, buyVal: r.buyVal, sellVal: r.sellVal, net: r.net }));
      const n = rows.filter((r) => !r.missing).length, live = s.last.live && d.live ? d.live[this.ex] : null;
      const streak = s.streak > 1 ? 'Mua ròng ' + s.streak + ' phiên liên tiếp' : s.streak < -1 ? 'Bán ròng ' + (-s.streak) + ' phiên liên tiếp' : '';
      const lack = rows.filter((r) => r.missing).map((r) => fDate(r.time));
      this._draw([[this._last(s.last), s.last.net], ['5 phiên', s.sum5], [Math.min(20, s.sessions) + ' phiên', s.sum20]], '',
        (streak ? streak + ' · ' : '') + this._scope() + 'Giá trị mua − bán ròng ' + n + ' phiên gần nhất' +
        (live ? (this.o.symbol ? ', phiên hôm nay cập nhật trong phiên' : ', phiên ' + fDate(s.last.time) + ' tạm tính từ giá realtime ' + num(live.symbols, 0) + ' mã') : '') + (lack.length ? ' · thiếu dữ liệu ' + lack.join(', ') : ''));
    }

    _long() {
      const d = this.data, rg = F.range(this.range), near = this.rows(this.ex, 20), now = near[near.length - 1];
      const rows = now && now.live ? this._series(this.ex).filter((r) => r.time < now.time).concat(now) : this._series(this.ex);
      const s = ov.foreign(rows), bars = F.buckets(rows, this.range);
      if (!s || !bars.length) { this._empty(); return; }
      this.cols = bars.map((b) => ({ from: b.from, to: b.to, title: F.nameOf(b, rg.bucket), n: b.n, live: b.live, buyVal: b.buyVal, sellVal: b.sellVal, net: b.net }));
      const from = bars[0].from, sum = F.total(bars);
      const lack = Array.from(new Set((this.o.symbol ? this._holes(from) : F.gaps(d.days, this.ex, (d.bars || []).map((b) => ov.dateKey(b.time)), from)).concat(near.filter((r) => r.missing).map((r) => ov.dateKey(r.time))))).sort();
      const m = (x) => x.slice(5, 7) + '/' + x.slice(0, 4), mid = bars[bars.length >> 1];
      this._draw([[this._last(s.last), s.last.net], ['20 phiên', s.sum20], [rg.days ? rg.label : 'Từ ' + m(from), sum.net]],
        '<div class="ov-faxis dim" aria-hidden="true"><span>' + m(from) + '</span><span>' + m(mid.from) + '</span><span>' + m(bars[bars.length - 1].to) + '</span></div>',
        this._scope() + 'Mỗi cột = tổng mua − bán của 1 ' + F.UNIT[rg.bucket] + (lack.length ? ' · không đủ số ' + (lack.length <= 3 ? lack.map(vn).join(', ')
          : lack.length + ' phiên, gần nhất ' + vn(lack[lack.length - 1])) : ''));
    }

    // Chuỗi % đang dùng: của mã, hoặc của HSX; cách xem không có số thì null.
    _ownList() {
      const d = this.data || {};
      if (this.o.symbol) return d.own;
      if (this.ex !== 'hsx' || !this.o.ownBtn) return null;
      this._series('hsx');
      return this.memo.own || (this.memo.own = F.ownOf(d.days));
    }

    // Phiên mã có khớp lệnh mà nguồn khối ngoại không có dòng nào (days của một mã gồm cả phiên khối ngoại không giao dịch).
    _holes(from) {
      const have = {}, l = this.data.days, z = l.length ? l[l.length - 1].date : '';
      l.forEach((r) => { have[r.date] = true; });
      return (this.data.bars || []).map((b) => ov.dateKey(b.time)).filter((k) => k >= from && k < z && !have[k]);
    }

    _last(r) { return 'Phiên ' + fDate(r.time) + (r.live ? ' <small>(tạm tính)</small>' : ''); }
    _scope() { return this.ex === 'hsx' ? 'HSX gồm cả HNX · ' : ''; }

    // Đường % sở hữu nước ngoài: mỗi cột lấy số của phiên cuối cùng có số trong cột. Trục riêng, giãn theo khoảng đang xem nên thấy rõ thay đổi nhỏ.
    // → { svg, axis (nhãn trục phải), last } hoặc null khi đang ẩn / chưa có số.
    _line() {
      const c = this.cols, l = this._ownList();
      c.forEach((r) => { r.own = null; });
      if (!Array.isArray(l) || !l.length) return null;
      let j = l.length - 1;
      for (let i = c.length - 1; i >= 0; i--) {
        while (j >= 0 && l[j].date > c[i].to) j--;
        if (j >= 0 && l[j].date >= c[i].from) c[i].own = l[j];
      }
      const v = c.filter((r) => r.own).map((r) => r.own.own);
      if (!this.own || !v.length) return null;
      let lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
      const pad = Math.max((hi - lo) * 0.12, hi * 0.002, 0.005);
      lo = Math.max(0, lo - pad); hi = Math.min(100, hi + pad);
      const y = (x) => (4 + (hi - x) / (hi - lo) * 92).toFixed(2), x = (i) => ((i + 0.5) * 100 / c.length).toFixed(3);
      let path = '', dots = '';
      c.forEach(function (r, i) {
        if (!r.own) return;
        const a = i && c[i - 1].own, z = i + 1 < c.length && c[i + 1].own;
        path += (a ? 'L' : 'M') + x(i) + ' ' + y(r.own.own);
        if (!a && !z) dots += 'M' + x(i) + ' ' + y(r.own.own) + 'h0';
      });
      const dec = hi - lo < 0.2 ? 3 : hi - lo < 2 ? 2 : 1;
      return {
        svg: '<path class="own-bg" d="' + path + '"/><path class="own" d="' + path + '"/>' + (dots ? '<path class="own-dot" d="' + dots + '"/>' : ''),
        axis: '<div class="ov-fown-ax" aria-hidden="true">' + [hi, (hi + lo) / 2, lo].map((t) => '<span style="top:' + y(t) + '%">' + num(t, dec) + '%</span>').join('') + '</div>',
      };
    }

    // figs: [[nhãn (HTML), số tiền ròng]] ba ô số trên biểu đồ.
    _draw(figs, axis, note) {
      const c = this.cols, max = Math.max.apply(null, c.map((r) => Math.abs(r.net || 0)).concat([1])), w = 100 / c.length, g = c.length > 40 ? 0.1 : 0.15;
      const line = this._line();
      const rects = c.map(function (r, i) {
        const x = (i * w + w * g).toFixed(3), bw = (w * (1 - 2 * g)).toFixed(3);
        if (r.missing) return '<rect class="na" data-i="' + i + '" x="' + x + '" width="' + bw + '" y="46" height="8"/>';
        const h = Math.abs(r.net) / max * 50;
        return '<rect class="' + (r.net >= 0 ? 'up' : 'down') + (r.live ? ' live' : '') + '" data-i="' + i + '" x="' + x + '" width="' + bw +
          '" y="' + (r.net >= 0 ? 50 - h : 50).toFixed(2) + '" height="' + Math.max(h, 0.5).toFixed(2) + '"/>';
      }).join('');
      this.el.innerHTML = '<dl class="ov-kv">' + figs.map((f) => '<div><dt>' + f[0] + '</dt><dd class="' + dir(f[1]) + '">' + signed(f[1]) + '</dd></div>').join('') + this._ownRow() + '</dl>' +
        '<div class="ov-fwrap' + (line ? ' has-own' : '') + '"><div class="ov-fchart"><svg class="ov-fbars" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
          '<line x1="0" x2="100" y1="50" y2="50" vector-effect="non-scaling-stroke"/>' + rects + (line ? line.svg : '') + '</svg><div class="ov-ftip" role="status" hidden></div>' + (line ? line.axis : '') + '</div>' + axis + '</div>' +
        (this.data.foot || '') + '<p class="ov-s-sub dim">' + esc(note + this._ownNote(line) + (this.data.note || '')) + '</p>';
    }

    // Ô số "Nước ngoài nắm": số của phiên mới nhất có số, thay đổi so với đầu khung.
    _ownRow() {
      if (!this.o.ownBtn || !this.own) return '';
      const l = this._ownList(), k = '<div class="ov-fown-row"><dt><i class="ov-fown-key" aria-hidden="true"></i>Nước ngoài nắm', none = (t) => k + '</dt><dd class="dim">' + t + '</dd></div>';
      if (!this.o.symbol && this.ex !== 'hsx') return none('xem ở nút HSX');
      if (l == null) return none('đang tải');
      if (l === 'fail') return none('chưa tải được');
      if (!l.length) return none(this.o.symbol ? 'nguồn không có số' : this.data.loading ? 'đang tải' : 'chưa tải được');
      const last = l[l.length - 1], have = this.cols.filter((c) => c.own), first = have[0], d = first && have.length > 1 ? last.own - first.own.own : null;
      return k + ' <small>(' + vn(last.date).slice(0, 5) + ')</small></dt><dd>' + pct(last.own) + (d == null ? '' : ' <small class="' + dir(Math.abs(d) < 0.005 ? 0 : d) + '">' + (d >= 0.005 ? '+' : '') + num(d, 2) + ' điểm</small>') + '</dd></div>';
    }

    _ownNote(line) {
      if (!line) return '';
      const lack = this.cols.filter((c) => !c.own && !c.live && !c.missing).length;
      return ' · đường xanh = % nước ngoài nắm' + (this.o.symbol ? '' : ' của HSX, web tự cộng từ từng cổ phiếu, có từ 30/08/2018') + ', trục bên phải' + (lack && this.o.symbol ? ' (đứt ở chỗ nguồn không có số)' : '');
    }

    _bind() {
      const box = this.el;
      // Chia đều chiều ngang biểu đồ theo số cột (cột mảnh vẫn chọn dễ trên điện thoại).
      const pick = (e) => {
        const svg = box.querySelector('.ov-fbars'), n = this.cols.length;
        if (!svg || !n) return;
        const r = svg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          if (e.type === 'pointerdown') { this.tip = null; this.showTip(); }
          return;
        }
        const i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n)));
        if (i === this.tip) return;
        this.tip = i;
        this.showTip();
      };
      box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
      box.addEventListener('pointerdown', pick);
      box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      document.addEventListener('pointerdown', (e) => {
        if (this.tip != null && !box.contains(e.target)) { this.tip = null; this.showTip(); }
      });
      box.addEventListener('keydown', (e) => {
        const n = this.cols.length;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    showTip() {
      const el = this.el, tip = el.querySelector('.ov-ftip');
      if (!tip) return;
      el.querySelectorAll('.ov-fbars rect.on').forEach((r) => r.classList.remove('on'));
      const i = this.tip, r = i == null ? null : this.cols[i];
      if (!r) { tip.hidden = true; return; }
      const rect = el.querySelector('.ov-fbars rect[data-i="' + i + '"]');
      if (rect) rect.classList.add('on');
      tip.innerHTML = '<b>' + esc(r.title) + (r.live ? ' <small>(tạm tính)</small>' : '') + '</b>' +
        (r.missing ? '<span class="dim">Thiếu dữ liệu</span>'
          : '<span>Mua <b class="up">' + money(r.buyVal) + '</b></span><span>Bán <b class="down">' + money(r.sellVal) + '</b></span>' +
            '<span>Ròng <b class="' + dir(r.net) + '">' + signed(r.net) + '</b></span>' + (r.n > 1 ? '<span class="dim">' + r.n + ' phiên</span>' : '')) +
        (this.own && Array.isArray(this._ownList()) && this._ownList().length ? '<span>NN nắm <b class="own">' + (r.own ? pct(r.own.own) : '–') + '</b></span>' : '');
      tip.hidden = false;
      // Đặt hộp ngay trên cột, không tràn khỏi khung.
      const cw = tip.parentElement.clientWidth, tw = tip.offsetWidth, cx = (i + 0.5) / this.cols.length * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, cx - tw / 2)) + 'px';
    }
  }

  function load(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; } }
  function save(key, o) { try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }
  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pct(v) { return num(v, v < 0.1 && v > 0 ? 3 : 2) + '%'; }
  function dir(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'ref'; }
  function money(v) {
    if (v == null || !isFinite(v)) return '–';
    const a = Math.abs(v);
    if (a >= 1e12) return num(v / 1e12, 2) + ' nghìn tỷ';
    if (a >= 1e9) return num(v / 1e9, a >= 1e11 ? 0 : 1) + ' tỷ';
    if (a >= 1e6) return num(v / 1e6, 0) + ' triệu';
    return num(v, 0) + ' đ';
  }
  function signed(v) { return (v > 0 ? '+' : '') + money(v); }
  function vn(d) { return d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4); }
  function fDate(t, year) { const x = vn(ov.dateKey(t)); return year ? x : x.slice(0, 5); }

  VST.ForeignCard = ForeignCard;
})();
