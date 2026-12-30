// Thẻ "Khối ngoại" toàn thị trường ở Tổng quan (js/overview-page.js). Hàm tính ở js/foreign-flow.js; trang tự tải dữ liệu rồi gọi set().
// Nút khung 20 phiên | 1 năm | 5 năm | Tất cả và nút Tổng | HSX (gồm HNX) | UPCoM, nhớ ở localStorage `vst.overview.foreign.v1`; mặc định 20 phiên, Tổng.
// Mỗi cột = giá trị mua trừ bán của một phiên / tuần / tháng / quý; rê chuột, chạm hoặc phím mũi tên chọn cột → hộp mua, bán, ròng.
// Phiên không có số ghi rõ là thiếu, không tính thành 0.
window.VST = window.VST || {};

(function () {
  const STORE_KEY = 'vst.overview.foreign.v1';
  const F = VST.foreignFlow, ov = VST.overview;
  const esc = (s) => VST.escapeHtml(s);

  class ForeignCard {
    // opts: { body, seg (nút khung), exSeg (nút sàn), onRange() (đổi khung hoặc sàn) }
    constructor(opts) {
      this.o = opts;
      this.el = opts.body;
      const s = load();
      this.range = F.RANGES.some((r) => r.id === s.range) ? s.range : '20d';
      this.ex = F.EX.some((x) => x.id === s.ex) ? s.ex : 'all';
      this.data = null;
      this.cols = [];
      this.tip = null;
      this._seg(opts.seg, F.RANGES, 'range');
      this._seg(opts.exSeg, F.EX, 'ex');
      this._bind();
    }

    _seg(box, list, k) {
      box.innerHTML = list.map((r) => '<button type="button" data-v="' + r.id + '"' + (r.id === 'hsx' ? ' title="HSX gồm cả HNX (mã HNX đã chuyển sang HSX từ 28/12/2026)"' : '') +
        ' aria-pressed="' + (r.id === this[k]) + '"' + (r.id === this[k] ? ' class="active"' : '') + '>' + esc(r.label) + '</button>').join('');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (!b || b.dataset.v === this[k]) return;
        this[k] = b.dataset.v;
        save({ range: this.range, ex: this.ex });
        box.querySelectorAll('button[data-v]').forEach((x) => {
          const on = x.dataset.v === this[k];
          x.classList.toggle('active', on);
          x.setAttribute('aria-pressed', String(on));
        });
        this.tip = null;
        this.render();
      });
    }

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
      return this.memo[ex] || (this.memo[ex] = F.series(days, ex));
    }

    render() {
      const d = this.data;
      if (!d) return;
      const el = this.el, day = this.range === '20d';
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
      this.cols = rows.map((r) => ({ title: 'Phiên ' + fDate(r.time, true), missing: r.missing, live: r.live, buyVal: r.buyVal, sellVal: r.sellVal, net: r.net }));
      const n = rows.filter((r) => !r.missing).length, live = s.last.live && d.live ? d.live[this.ex] : null;
      const streak = s.streak > 1 ? 'Mua ròng ' + s.streak + ' phiên liên tiếp' : s.streak < -1 ? 'Bán ròng ' + (-s.streak) + ' phiên liên tiếp' : '';
      const lack = rows.filter((r) => r.missing).map((r) => fDate(r.time));
      this._draw([[this._last(s.last), s.last.net], ['5 phiên', s.sum5], [Math.min(20, s.sessions) + ' phiên', s.sum20]], '',
        (streak ? streak + ' · ' : '') + this._scope() + 'Giá trị mua − bán ròng ' + n + ' phiên gần nhất' +
        (live ? ', phiên ' + fDate(s.last.time) + ' tạm tính từ giá realtime ' + num(live.symbols, 0) + ' mã' : '') + (lack.length ? ' · thiếu dữ liệu ' + lack.join(', ') : ''));
    }

    _long() {
      const d = this.data, rg = F.range(this.range), near = this.rows(this.ex, 20), now = near[near.length - 1];
      const rows = now && now.live ? this._series(this.ex).filter((r) => r.time < now.time).concat(now) : this._series(this.ex);
      const s = ov.foreign(rows), bars = F.buckets(rows, this.range);
      if (!s || !bars.length) { this._empty(); return; }
      this.cols = bars.map((b) => ({ title: F.nameOf(b, rg.bucket), n: b.n, live: b.live, buyVal: b.buyVal, sellVal: b.sellVal, net: b.net }));
      const from = bars[0].from, sum = F.total(bars);
      const lack = Array.from(new Set(F.gaps(d.days, this.ex, (d.bars || []).map((b) => ov.dateKey(b.time)), from).concat(near.filter((r) => r.missing).map((r) => ov.dateKey(r.time))))).sort();
      const m = (x) => x.slice(5, 7) + '/' + x.slice(0, 4), mid = bars[bars.length >> 1];
      this._draw([[this._last(s.last), s.last.net], ['20 phiên', s.sum20], [rg.days ? rg.label : 'Từ ' + m(from), sum.net]],
        '<div class="ov-faxis dim" aria-hidden="true"><span>' + m(from) + '</span><span>' + m(mid.from) + '</span><span>' + m(bars[bars.length - 1].to) + '</span></div>',
        this._scope() + 'Mỗi cột = tổng mua − bán của 1 ' + F.UNIT[rg.bucket] + (lack.length ? ' · không đủ số ' + (lack.length <= 3 ? lack.map(vn).join(', ')
          : lack.length + ' phiên, gần nhất ' + vn(lack[lack.length - 1])) : ''));
    }

    _last(r) { return 'Phiên ' + fDate(r.time) + (r.live ? ' <small>(tạm tính)</small>' : ''); }
    _scope() { return this.ex === 'hsx' ? 'HSX gồm cả HNX · ' : ''; }

    // figs: [[nhãn (HTML), số tiền ròng]] ba ô số trên biểu đồ.
    _draw(figs, axis, note) {
      const c = this.cols, max = Math.max.apply(null, c.map((r) => Math.abs(r.net || 0)).concat([1])), w = 100 / c.length, g = c.length > 40 ? 0.1 : 0.15;
      const rects = c.map(function (r, i) {
        const x = (i * w + w * g).toFixed(3), bw = (w * (1 - 2 * g)).toFixed(3);
        if (r.missing) return '<rect class="na" data-i="' + i + '" x="' + x + '" width="' + bw + '" y="46" height="8"/>';
        const h = Math.abs(r.net) / max * 50;
        return '<rect class="' + (r.net >= 0 ? 'up' : 'down') + (r.live ? ' live' : '') + '" data-i="' + i + '" x="' + x + '" width="' + bw +
          '" y="' + (r.net >= 0 ? 50 - h : 50).toFixed(2) + '" height="' + Math.max(h, 0.5).toFixed(2) + '"/>';
      }).join('');
      this.el.innerHTML = '<dl class="ov-kv">' + figs.map((f) => '<div><dt>' + f[0] + '</dt><dd class="' + dir(f[1]) + '">' + signed(f[1]) + '</dd></div>').join('') + '</dl>' +
        '<div class="ov-fchart"><svg class="ov-fbars" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
          '<line x1="0" x2="100" y1="50" y2="50" vector-effect="non-scaling-stroke"/>' + rects + '</svg><div class="ov-ftip" role="status" hidden></div></div>' + axis +
        '<p class="ov-s-sub dim">' + esc(note) + '</p>';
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
            '<span>Ròng <b class="' + dir(r.net) + '">' + signed(r.net) + '</b></span>' + (r.n > 1 ? '<span class="dim">' + r.n + ' phiên</span>' : ''));
      tip.hidden = false;
      // Đặt hộp ngay trên cột, không tràn khỏi khung.
      const cw = tip.parentElement.clientWidth, tw = tip.offsetWidth, cx = (i + 0.5) / this.cols.length * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, cx - tw / 2)) + 'px';
    }
  }

  function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }
  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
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
