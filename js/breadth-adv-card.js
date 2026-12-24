// Thẻ "Độ rộng nâng cao" (Tổng quan thị trường): 6 biểu đồ cùng trục thời gian — đường tăng/giảm (A/D) so với chỉ số, dao động McClellan,
// chỉ số tổng McClellan, đỉnh / đáy mới, % mã trên MA20/50/200, tỷ lệ mã tăng EMA10 (Zweig). Rê chuột / chạm / phím mũi tên ở một biểu đồ
// thì cả 6 cùng hiện số liệu của phiên đó. Hàm tính ở js/breadth-adv.js. Lựa chọn lưu localStorage `vst.overview.badv.v1` = { group, span, hl }.
// new VST.BreadthAdvCard({ body, note, source: VndirectSource, priceOf: (mã) => giá hôm nay | null })
//   setStore(bảng giá của MaBreadthSource | null, lỗi)  — dùng lại bảng giá của thẻ Mã trên đường MA, không tải thêm
//   market: { groups: [[id, tên]], index: { id nhóm: [mã, tên] }, prefKey, spans: [[số phiên, tên]], year (tên khung 250 phiên) } cho thị trường khác (Chứng khoán Mỹ); mặc định 3 sàn Việt Nam.
//   tick()  gọi định kỳ: phiên đang diễn ra thì tính lại tối đa 1 lần / phút.
window.VST = window.VST || {};

(function () {
  const PREF_KEY = 'vst.overview.badv.v1';
  const SPANS = [[60, '3 tháng'], [120, '6 tháng'], [250, '1 năm']];
  const INDEX = { all: ['VNINDEX', 'VN-Index'], hose: ['VNINDEX', 'VN-Index'], hnx: ['HNX', 'HNX-Index'], upcom: ['UPCOM', 'UPCoM-Index'] };
  const W = 600, H = 150, PAD = 6;
  const LIVE_MS = 60000;
  const B = () => VST.breadthAdv;
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));

  class BreadthAdvCard {
    constructor(o) {
      this.o = o;
      this.m = Object.assign({ groups: B().GROUPS.filter((g) => g !== 'hnx' || !VST.exchanges || !VST.exchanges.switched()).map((g) => [g, B().NAMES[g], g === 'all' ? 'toàn thị trường' : B().NAMES[g]]), index: INDEX, prefKey: PREF_KEY, spans: SPANS, year: '52 tuần', stale: 'không khớp lệnh 20 phiên liền' }, o.market);
      const p = loadPrefs(this.m.prefKey);
      this.group = this.m.groups.some((g) => g[0] === p.group) ? p.group : 'all';
      this.span = this.m.spans.some((s) => s[0] === p.span) ? p.span : this.m.spans[1][0];
      this.hl = B().HL.indexOf(p.hl) >= 0 ? p.hl : 250;
      this.store = null;
      this.cnt = null;
      this.cntAt = 0;
      this.error = '';
      this.ix = {}; // mã chỉ số → nến ngày
      this.tip = null;
      const el = o.body;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-k]');
        if (!b) return;
        const k = b.dataset.k, v = b.dataset.v;
        if (k === 'group') this.group = v; else if (k === 'span') this.span = +v; else if (k === 'hl') this.hl = +v;
        this.tip = null;
        try { localStorage.setItem(this.m.prefKey, JSON.stringify({ group: this.group, span: this.span, hl: this.hl })); } catch (err) { /* bỏ qua */ }
        this.render();
        this.loadIndex();
      });
      el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.pick(e); });
      el.addEventListener('pointerdown', (e) => this.pick(e));
      el.addEventListener('pointerleave', () => { if (this.tip != null) { this.tip = null; this.show(); } });
      el.addEventListener('keydown', (e) => {
        if (!e.target.closest('.bav-plot') || !this.view || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const n = this.view.n;
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.show();
      });
    }

    setStore(store, err) {
      if (store && store.dates && store.dates.length) { this.store = store; this.cnt = null; this.error = ''; } else if (!this.store) this.error = err || '';
      this.render();
      this.loadIndex();
    }

    tick() {
      if (this.store && this.store.pending && Date.now() - this.cntAt >= LIVE_MS) { this.cnt = null; this.render(); }
    }

    async loadIndex() {
      const s = this.m.index[this.group][0];
      if (this.ix[s] || !this.store) return;
      this.ix[s] = [];
      try {
        this.ix[s] = await this.o.source.getHistory(s, { label: 'Ngày', resolution: 'D', days: 520 });
      } catch (e) { delete this.ix[s]; return; } // thiếu đường chỉ số: vẫn vẽ các biểu đồ khác
      this.render();
    }

    render() {
      const el = this.o.body;
      if (!this.store) {
        if (this.error) el.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>';
        return;
      }
      if (!this.cnt) {
        const st = this.store.pending && this.o.priceOf ? B().withLive(this.store, this.store.pending, this.o.priceOf) : this.store;
        this.live = !!st.live;
        this.cnt = B().counts(st, this.o.market ? this.m.groups.map((g) => g[0]) : undefined);
        if (this.o.onData) setTimeout(this.o.onData, 0); // thẻ Nhiệt kế thị trường dùng lại
        this.cntAt = Date.now();
      }
      const s = B().series(this.cnt, this.group, { hl: this.hl });
      const [ixSym, ixName] = this.m.index[this.group];
      const ixBars = this.ix[ixSym];
      const ix = ixBars && ixBars.length ? B().alignIndex(s.dates, ixBars) : null;
      const D = s.dates.length, n = Math.min(D, this.span), from = D - n;
      const cut = (a) => a.slice(from);
      const v = this.view = { n: n, from: from, dates: cut(s.dates), ix: ix && cut(ix), ixName: ixName, ad: cut(s.ad), adv: cut(s.adv), dec: cut(s.dec),
        flat: cut(s.flat), mcc: cut(s.mcc), sum: cut(s.sum), hi: cut(s.hi), lo: cut(s.lo), thrust: cut(s.thrust), m20: cut(s.ma[20]), m50: cut(s.ma[50]),
        m200: cut(s.ma[200]), th: B().thrusts(s.thrust).map((i) => i - from).filter((i) => i >= 0) };
      const i = D - 1;
      this.o.note.textContent = (this.live ? 'Tạm tính ' : 'Phiên ') + dm(s.dates[i]) + (this.live ? ' · realtime' : '');
      const seg = (k, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) =>
        '<button type="button" data-k="' + k + '" data-v="' + x[0] + '" class="' + (x[0] === cur ? 'active' : '') + '" aria-pressed="' + (x[0] === cur) + '">' + x[1] + '</button>').join('') + '</div>';
      const tile = (name, val, cls, sub) => '<div class="bav-kpi"><span>' + name + '</span><b class="' + (cls || '') + '">' + val + '</b><small>' + (sub || '&nbsp;') + '</small></div>';
      const sg = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : 'ref');
      const ad5 = i >= 5 ? s.ad[i] - s.ad[i - 5] : null;
      const read = B().reading(s, ix, ixName, this.m.year);
      el.innerHTML =
        '<div class="bav-ctrl">' + seg('group', this.m.groups, this.group, 'Nhóm mã') +
          seg('span', this.m.spans, this.span, 'Khoảng thời gian') + '</div>' +
        '<div class="bav-kpis">' +
          tile('Tăng / giảm', '<span class="up">' + int(s.adv[i]) + '</span> / <span class="down">' + int(s.dec[i]) + '</span>', '', int(s.flat[i]) + ' mã đứng giá') +
          tile('Đường tăng/giảm 5 phiên', ad5 == null ? '–' : signed(ad5, 0), ad5 == null ? '' : sg(ad5), 'cộng dồn tăng − giảm') +
          tile('McClellan', signed(s.mcc[i], 1), sg(s.mcc[i]), s.mcc[i - 1] != null ? 'phiên trước ' + signed(s.mcc[i - 1], 1) : '') +
          tile('Đỉnh / đáy ' + (this.hl === 250 ? this.m.year : '20 phiên'), '<span class="up">' + int(s.hi[i]) + '</span> / <span class="down">' + int(s.lo[i]) + '</span>', '', 'theo giá đóng cửa') +
          tile('Trên MA20 / 50 / 200', [20, 50, 200].map((k) => pc(s.ma[k][i], 0)).join(' / '), '', '% số mã') +
        '</div>' +
        (read.length ? '<ul class="bav-read">' + read.map((r) => '<li class="' + r.tone + '">' + esc(r.text) + '</li>').join('') + '</ul>' : '') +
        '<div class="bav-grid">' +
          this.box('ad', 'Đường tăng/giảm và ' + ixName, lineSvg([v.ix && { a: v.ix, cls: 'l-dim', own: true }, { a: v.ad, cls: 'l-a' }])) +
          this.box('mcc', 'Dao động McClellan', barSvg(v.mcc, [70, -70])) +
          this.box('sum', 'Chỉ số tổng McClellan', lineSvg([{ a: v.sum, cls: 'l-a', area: true }], { zero: true })) +
          this.box('hl', 'Đỉnh / đáy mới', twoBarSvg(v.hi, v.lo), seg('hl', [[250, this.m.year], [20, '20 phiên']], this.hl, 'Số phiên so đỉnh đáy')) +
          this.box('ma', '% mã trên đường MA', lineSvg([{ a: v.m20, cls: 'l-20' }, { a: v.m50, cls: 'l-50' }, { a: v.m200, cls: 'l-200' }], { min: 0, max: 100, levels: [20, 50, 80] })) +
          this.box('zw', 'Tỷ lệ mã tăng, TB 10 phiên', lineSvg([{ a: v.thrust, cls: 'l-a' }], { min: 20, max: 80, levels: [40, 61.5], marks: v.th })) +
        '</div>' +
        '<details class="bav-how"><summary>Cách đọc</summary><ul>' +
          '<li><b>Đường tăng/giảm:</b> cộng dồn số mã tăng trừ số mã giảm. Đi cùng chiều chỉ số là xu hướng được nhiều mã ủng hộ; chỉ số lên mà đường này đi xuống là tăng nhờ ít mã lớn.</li>' +
          '<li><b>Dao động McClellan:</b> EMA19 trừ EMA39 của (tăng − giảm) / (tăng + giảm) × 1000. Trên 0 là phe mua chiếm ưu thế, quá ±70 thường là vùng quá mua hoặc quá bán ngắn hạn.</li>' +
          '<li><b>Chỉ số tổng:</b> cộng dồn dao động McClellan, cho biết xu hướng độ rộng trung hạn. Mốc 0 là phiên đầu có số liệu nên hãy nhìn hướng đi, không nhìn con số tuyệt đối.</li>' +
          '<li><b>Tỷ lệ mã tăng, TB 10 phiên:</b> đi từ dưới 40% lên trên 61,5% trong 10 phiên là tín hiệu Zweig Breadth Thrust (chấm xanh), hiếm gặp và thường mở đầu nhịp tăng mạnh.</li></ul></details>' +
        '<p class="ov-foot dim">Tính từ giá đóng cửa điều chỉnh của ' + int(s.listed) + ' mã ' + ((g) => g[2] || g[1])(this.m.groups.find((g) => g[0] === this.group)) + '; bỏ mã ' + this.m.stale + '.' +
          (this.group === 'hnx' && VST.exchanges && s.dates[i] > VST.exchanges.LAST_DAY ? ' Các mã HNX nghỉ giao dịch từ 24/12, sang HOSE từ 28/12.' : '') +
          (this.live ? ' Phiên ' + dm(s.dates[i]) + ' tạm tính theo giá realtime.' : '') + '</p>';
      this.show();
    }

    // Số liệu 3 sàn của phiên cuối cho bản tin: { mcc, ma50 } hoặc null khi không phải phiên `date`.
    last(date) {
      if (!this.cnt || this.cnt.dates[this.cnt.dates.length - 1] !== date) return null;
      const s = B().series(this.cnt, 'all', {}), i = s.dates.length - 1;
      return { mcc: s.mcc[i], ma50: s.ma[50][i] };
    }

    box(id, title, svg, extra) {
      return '<section class="bav-box" data-id="' + id + '"><div class="bav-bh"><h3>' + esc(title) + '</h3>' + (extra || '') + '</div>' +
        '<p class="bav-val" aria-live="off"></p>' +
        '<div class="bav-plot" tabindex="0" aria-label="' + esc(title) + '. Rê chuột, chạm hoặc dùng phím mũi tên trái phải để xem từng phiên.">' + svg + '<i class="bav-cur" hidden></i></div>' +
        '<div class="bav-x dim"><span>' + dm(this.view.dates[0], true) + '</span><span>' + dm(this.view.dates[this.view.n - 1], true) + '</span></div></section>';
    }

    pick(e) {
      const plot = e.target.closest && e.target.closest('.bav-plot');
      if (!plot || !this.view) return;
      const r = plot.getBoundingClientRect(), n = this.view.n;
      const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left) / r.width * (n - 1))));
      if (i === this.tip) return;
      this.tip = i;
      this.show();
    }

    show() {
      const v = this.view;
      if (!v) return;
      const i = this.tip == null ? v.n - 1 : this.tip;
      const left = (v.n < 2 ? 0 : i / (v.n - 1) * 100) + '%';
      const day = '<span class="dim">' + dm(v.dates[i]) + '</span> ';
      const c = (x, d) => '<b class="' + (x > 0 ? 'up' : x < 0 ? 'down' : '') + '">' + signed(x, d) + '</b>';
      const txt = {
        ad: 'A/D <b class="t-a">' + signed(v.ad[i], 0) + '</b>' + (v.ix ? ' · ' + v.ixName + ' <b>' + num(v.ix[i], 2) + '</b>' : '') +
          ' · <span class="up">▲' + int(v.adv[i]) + '</span> <span class="down">▼' + int(v.dec[i]) + '</span>',
        mcc: c(v.mcc[i], 1), sum: c(v.sum[i], 0),
        hl: '<span class="up">Đỉnh <b>' + int(v.hi[i]) + '</b></span> · <span class="down">Đáy <b>' + int(v.lo[i]) + '</b></span>',
        ma: '<span class="t-20">MA20 <b>' + pc(v.m20[i], 1) + '</b></span> · <span class="t-50">MA50 <b>' + pc(v.m50[i], 1) + '</b></span> · <span class="t-200">MA200 <b>' + pc(v.m200[i], 1) + '</b></span>',
        zw: '<b class="t-a">' + pc(v.thrust[i], 1) + '</b>',
      };
      Array.prototype.forEach.call(this.o.body.querySelectorAll('.bav-box'), (b) => {
        b.querySelector('.bav-val').innerHTML = day + txt[b.dataset.id];
        const cur = b.querySelector('.bav-cur');
        cur.hidden = this.tip == null;
        cur.style.left = left;
      });
    }
  }

  // ---------- SVG (khung 600 × 150 co giãn, nét không co) ----------
  const open = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">';
  function range(a) {
    let lo = Infinity, hi = -Infinity;
    a.forEach((x) => { if (x == null) return; if (x < lo) lo = x; if (x > hi) hi = x; });
    return lo === Infinity ? null : [lo, hi > lo ? hi : lo + 1];
  }
  function ys(lo, hi) { return (v) => (PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD)).toFixed(1); }
  const hl = (y, cls) => '<line class="' + (cls || 'g') + '" x1="0" x2="' + W + '" y1="' + y + '" y2="' + y + '"/>';
  const lvlText = (v, y) => '<span class="bav-lv" style="top:' + (y / H * 100).toFixed(1) + '%">' + num(v, v % 1 ? 1 : 0) + '</span>';

  function lineSvg(list, o) {
    o = o || {};
    list = list.filter(Boolean);
    const shared = list.filter((x) => !x.own);
    let rg = range([].concat.apply([], shared.map((x) => x.a)));
    if (!rg) return '<p class="state-msg is-empty">Chưa đủ số phiên</p>';
    if (o.zero) rg = [Math.min(rg[0], 0), Math.max(rg[1], 0)];
    if (o.min != null) rg = [Math.min(o.min, rg[0]), Math.max(o.max, rg[1])];
    const y = ys(rg[0], rg[1]);
    let s = '', labels = '';
    (o.levels || (o.zero ? [0] : [])).forEach((v) => { s += hl(y(v)); if (o.levels) labels += lvlText(v, y(v)); });
    list.forEach(function (l) {
      const r = l.own ? range(l.a) : null;
      if (l.own && !r) return;
      const f = l.own ? ys(r[0], r[1]) : y;
      const n = l.a.length;
      let d = '', pen = false, first = 0, lastI = 0;
      l.a.forEach(function (v, i) {
        if (v == null) { if (!l.own) pen = false; return; }
        if (!d) first = i;
        lastI = i;
        d += (pen ? 'L' : 'M') + (n < 2 ? 0 : i / (n - 1) * W).toFixed(1) + ' ' + f(v);
        pen = true;
      });
      if (l.area && d) s += '<path class="ar" d="' + d + 'L' + (lastI / (n - 1) * W).toFixed(1) + ' ' + y(0) + 'L' + (first / (n - 1) * W).toFixed(1) + ' ' + y(0) + 'Z"/>';
      s += '<path class="ln ' + l.cls + '" d="' + d + '"/>';
    });
    const n0 = list[0].a.length;
    const dots = (o.marks || []).map((i) => '<i class="bav-dot" style="left:' + (i / (n0 - 1) * 100).toFixed(2) + '%;top:' + (y(shared[0].a[i]) / H * 100).toFixed(1) + '%"></i>').join('');
    return open + s + '</svg>' + labels + dots;
  }
  function barSvg(a, levels) {
    const rg = range(a);
    if (!rg) return '<p class="state-msg is-empty">Chưa đủ số phiên</p>';
    const m = Math.max(Math.abs(rg[0]), Math.abs(rg[1]), 80);
    const y = ys(-m, m), y0 = +y(0), bw = W / a.length;
    let s = levels.map((v) => hl(y(v))).join('') + hl(y0, 'z');
    a.forEach(function (v, i) {
      if (v == null) return;
      const t = +y(v);
      s += '<rect class="' + (v >= 0 ? 'up' : 'down') + '" x="' + (i * bw + bw * 0.12).toFixed(2) + '" width="' + (bw * 0.76).toFixed(2) + '" y="' + Math.min(t, y0).toFixed(1) + '" height="' + Math.max(0.6, Math.abs(t - y0)).toFixed(1) + '"/>';
    });
    return open + s + '</svg>' + levels.map((v) => lvlText(v, y(v))).join('');
  }
  function twoBarSvg(up, dn) {
    const m = Math.max(1, Math.max.apply(null, up.concat(dn).map((x) => x || 0)));
    if (!up.some((x) => x != null)) return '<p class="state-msg is-empty">Chưa đủ số phiên để so đỉnh, đáy</p>';
    const y = ys(-m, m), y0 = +y(0), bw = W / up.length;
    let s = hl(y0, 'z');
    const r = (cls, v, i, y1, y2) => (v > 0 ? '<rect class="' + cls + '" x="' + (i * bw + bw * 0.12).toFixed(2) + '" width="' + (bw * 0.76).toFixed(2) + '" y="' + y1.toFixed(1) + '" height="' + Math.max(0.6, y2 - y1).toFixed(1) + '"/>' : '');
    up.forEach((v, i) => { s += r('up', v, i, +y(v || 0), y0) + r('down', dn[i], i, y0, +y(-(dn[i] || 0))); });
    return open + s + '</svg>';
  }

  function loadPrefs(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function int(v) { return num(v, 0); }
  function signed(v, d) { return v == null ? '–' : (v > 0 ? '+' : '') + num(v, d); }
  function pc(v, d) { return v == null ? '–' : num(v, d) + '%'; }
  function dm(k, y) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '') : ''; }

  VST.BreadthAdvCard = BreadthAdvCard;
})();
