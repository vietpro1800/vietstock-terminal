// Thẻ "Sợ hãi & Tham lam": đồng hồ 0–100, giá trị phiên trước / 1 tuần / 1 tháng, 6 thành phần (điểm + giá trị thô),
// biểu đồ cột 3 tháng / 6 tháng / 1 năm / 3 năm / 5 năm / toàn bộ tô màu theo vùng (rê chuột / chạm / phím mũi tên xem từng cột), mục "Cách tính".
// Hàm tính ở js/fear-greed.js (VST.fearGreed). Hai chế độ:
//   mode 'market' (Tổng quan thị trường): nến ngày VN-Index ~3 năm (1 lệnh; khung > 1 năm thì tải toàn bộ lịch sử từ 2000, 1 lệnh) +
//     bảng giá đóng cửa toàn thị trường dùng chung với thẻ Mã trên đường MA (VST.MaBreadthSource, truyền vào qua setStore — không tải thêm).
//     Kho giá cả sàn chỉ ~330 phiên → phiên cũ hơn chỉ có 3 thành phần VN-Index; biểu đồ có vạch đứt ở phiên đầu có thành phần toàn thị trường.
//   mode 'symbol' (Tổng quan một mã): nến ngày 5 năm của mã + VN-Index do SymbolOverview truyền vào qua setSeries (không tải thêm);
//     khung 5 năm / Toàn bộ thì tải lịch sử từ 2000 của mã + VN-Index (2 lệnh, chỉ khi bấm).
// Khung giữ ở localStorage opts.prefKey = { span } (0 = toàn bộ). Quá MAX_BARS phiên thì gộp cột (VST.fearGreed.buckets).
// TRONG PHIÊN (từ khi VN-Index có khối lượng tới 15:30): cột cuối là phiên đang chạy, tính lại tối đa 1 lần / LIVE_MS (10 giây) khi có giá mới;
//   VN-Index lấy nến trang tải lại mỗi phút (setIndexLive), giá cổ phiếu = realtime SSI (quoteOf) ghép vào bản sao bảng giá (F.withLive);
//   KL phiên đang chạy quy ra ước tính cả phiên theo VST.VOL_CURVE. Sau giờ đóng cửa mà kho chưa có giá chốt thì vẫn tạm tính như vậy.
// new VST.FearGreedCard({ body, note, source: VndirectSource, mode, prefKey, indexSymbol, quoteOf, onBehind, indexLive })
//   market: start() tải nến VN-Index; setIndexLive(nến VN-Index gần nhất) mỗi lần trang tải lại; setStore(bảng giá | null, lỗi) khi thẻ MA tải xong;
//     touch() khi có giá realtime mới; quoteOf(mã, ngày) → { price, ref } | null; onBehind() = bảng giá thiếu phiên, cần tải lại.
//   symbol: reset(mã) khi đổi mã; setSeries(mã, nến mã, nến VN-Index, isIndex) khi đã có nến; setQuote(tin giá SSI) khi có giá realtime;
//     indexLive() → nến VN-Index mới nhất của trang | null.
//   tick() gọi định kỳ (cả hai chế độ).
window.VST = window.VST || {};

(function () {
  const F = () => VST.fearGreed;
  const SPANS = [[60, '3T', '3 tháng (60 phiên)'], [120, '6T', '6 tháng (120 phiên)'], [250, '1N', '1 năm'],
    [750, '3N', '3 năm'], [1250, '5N', '5 năm'], [0, 'Toàn bộ', 'Toàn bộ lịch sử']];
  const INDEX_DAYS = 1100; // ngày lịch ≈ 3 năm: đủ MA125 + 250 phiên so sánh cho khung ≤ 1 năm
  const LONG_FROM = Math.floor(Date.UTC(2000, 0, 1) / 1000); // VN-Index bắt đầu 28/7/2000
  const MAX_BARS = 300;
  const LIVE_MS = 10000;    // trong phiên: tính lại tối đa 1 lần / 10 giây
  const W = 600, H = 100;

  class FearGreedCard {
    constructor(opts) {
      this.o = opts;
      this.mode = opts.mode === 'symbol' ? 'symbol' : 'market';
      this.prefKey = opts.prefKey || (this.mode === 'symbol' ? 'vst.overview.fgsym.v1' : 'vst.overview.fg.v1');
      this.body = opts.body;
      const p = loadPrefs(this.prefKey);
      this.span = SPANS.some((s) => s[0] === p.span) ? p.span : (this.mode === 'symbol' ? 250 : 120);
      this.index = null;    // nến ngày VN-Index (market: tự tải; symbol: SymbolOverview truyền vào)
      this.indexLong = false;
      this.store = null;    // bảng giá toàn thị trường
      this.storeErr = '';
      this.tail = null;     // market: nến VN-Index gần nhất do trang tải lại mỗi phút
      this.live = null;     // phiên chưa chốt đang hiện: { date, held, running, priced } | null
      this.dataAt = 0;      // lúc nhận giá mới gần nhất
      this.calcAt = 0;
      this.timer = null;
      this.sym = null;      // symbol: { symbol, bars, isIndex, long }
      this.longBusy = false;
      this.longErr = '';
      this.res = null;      // kết quả VST.fearGreed.compute / computeSymbol
      this.at = 0;
      this.loading = false;
      this.error = '';
      this.tip = null;
      this.points = null;
      this.token = 0;
      this.body.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-fgspan]');
        if (!b) return;
        this.span = +b.dataset.fgspan;
        this.tip = null;
        try { localStorage.setItem(this.prefKey, JSON.stringify({ span: this.span })); } catch (err) { /* bỏ qua */ }
        this.ensureLong();
        this.render();
      });
      this.body.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.pick(e); });
      this.body.addEventListener('pointerdown', (e) => this.pick(e));
      this.body.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.tip = null; this.showTip(); } });
      this.body.addEventListener('keydown', (e) => {
        if (!e.target.closest('.ov-fg-chart')) return;
        const n = this.points ? this.points.length : 0;
        if (!n || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const i = this.tip == null ? n - 1 : this.tip + (e.key === 'ArrowLeft' ? -1 : 1);
        this.tip = Math.max(0, Math.min(n - 1, i));
        this.showTip();
      });
    }

    // Khung đang chọn cần lịch sử dài hơn dữ liệu đang có?
    wantsLong() {
      if (this.mode === 'market') return this.span === 0 || this.span > 250;
      return this.span === 0 || this.span >= 1250; // nến 5 năm của Tổng quan mã thiếu phần khởi động (MA125, 250 phiên) cho khung 5 năm
    }

    ensureLong() {
      if (!this.wantsLong() || this.longBusy) return;
      if (this.mode === 'market') { if (!this.indexLong && !this.loading) this.load(); return; }
      if (this.sym && !this.sym.long && this.sym.bars) this.loadSymbolLong();
    }

    // ---------- Chế độ thị trường ----------
    start() { if (!this.at && !this.loading) this.load(); }

    tick() {
      // Đang có giá mới chờ tính (thẻ bị ẩn lúc hẹn giờ), hoặc vừa qua giờ chốt phiên → tính lại.
      if (this.dirty || (this.live && this.live.running && !running(this.live.date))) this.refresh();
      if (this.mode !== 'market' || this.loading) return;
      if (!this.at) { this.start(); return; }
      if (Date.now() - this.at >= (this.error ? 600000 : 3600000)) this.load();
    }

    async load() {
      if (this.loading) return;
      this.loading = true;
      const long = this.wantsLong() || this.indexLong;
      if (long) { this.longBusy = true; this.render(); }
      try {
        const to = Math.floor(Date.now() / 1000);
        const bars = await this.o.source.getHistoryRange(this.o.indexSymbol || 'VNINDEX', long ? LONG_FROM : to - INDEX_DAYS * 86400, to);
        this.index = started(bars);
        if (long) { this.indexLong = true; this.longErr = ''; }
        this.error = '';
      } catch (e) {
        const msg = (e && e.message) || 'Không tải được nến VN-Index.';
        if (long && this.index && this.index.length) this.longErr = msg; else this.error = msg;
      } finally {
        this.loading = false;
        this.longBusy = false;
        this.at = Date.now();
        this.recompute();
      }
    }

    // Nến VN-Index gần nhất của trang (tải lại mỗi phút trong phiên) → cột phiên đang chạy, không gọi mạng thêm.
    setIndexLive(bars) {
      const next = started(bars), a = this.tail && this.tail[this.tail.length - 1], b = next[next.length - 1];
      if (!b) return;
      this.tail = next;
      if (a && a.time === b.time && a.volume === b.volume && a.close === b.close) return;
      this.dataAt = Date.now();
      if (this.index) this.refresh();
    }

    // Có giá realtime mới: hẹn tính lại (chỉ khi đang hiện phiên chưa chốt).
    touch() {
      if (!this.live) return;
      this.dataAt = Date.now();
      if (this.timer) return;
      this.timer = setTimeout(() => { this.timer = null; this.refresh(); }, Math.max(0, LIVE_MS - (Date.now() - this.calcAt)));
    }

    // Tính lại; thẻ đang ẩn (tab ngầm, chế độ xem khác) thì để dành, tick() tính khi hiện lại.
    refresh() {
      if (document.hidden || (this.body.getClientRects && !this.body.getClientRects().length)) { this.dirty = true; return; }
      this.recompute();
    }

    // Bảng giá toàn thị trường của thẻ Mã trên đường MA (null + lỗi khi tải lỗi).
    setStore(store, err) {
      if (store && store.dates && store.dates.length) { this.store = store; this.storeErr = ''; }
      else if (err) this.storeErr = err;
      this.recompute();
    }

    // ---------- Chế độ một mã ----------
    reset(symbol) {
      this.token++;
      this.sym = { symbol: symbol, bars: null, recent: null, quote: null, isIndex: false, long: null };
      this.live = null;
      this.dirty = false;
      this.index = null;
      this.res = null;
      this.tip = null;
      this.longBusy = false;
      this.longErr = '';
      this.error = '';
      this.render();
    }

    // Nến ngày (5 năm) của mã và VN-Index từ SymbolOverview; bars = [] khi lỗi.
    setSeries(symbol, bars, index, isIndex) {
      if (!this.sym || this.sym.symbol !== symbol) this.reset(symbol);
      const s = this.sym;
      if (bars && bars.length) { s.recent = started(bars); s.idle = s.recent.length < bars.length; this.dataAt = Date.now(); }
      s.isIndex = !!isIndex;
      // Lần làm mới lỗi thì giữ nến cũ.
      s.bars = F().mergeBars(s.long, s.recent);
      if (index && index.length) this.index = this.index ? F().mergeBars(this.index, started(index)) : started(index);
      this.error = s.bars.length ? '' : 'Không tải được nến ngày của mã.';
      this.recompute();
      this.ensureLong();
    }

    // Tin giá realtime SSI của mã đang xem.
    setQuote(q) {
      const s = this.sym;
      if (!s || !q || q.symbol !== s.symbol || !(q.price > 0)) return;
      const now = Date.now();
      if (Math.floor((now / 60000 + 420) % 1440) < 540) return; // trước 9:00: tin còn mang giá phiên trước
      s.quote = { price: q.price, vol: +q.totalVol || 0, date: F().dateKey(now / 1000) };
      this.touch();
    }

    async loadSymbolLong() {
      const s = this.sym, token = this.token;
      if (!s || this.longBusy) return;
      this.longBusy = true;
      this.longErr = '';
      this.render();
      try {
        const to = Math.floor(Date.now() / 1000);
        const [bars, index] = await Promise.all([
          this.o.source.getHistoryRange(s.symbol, LONG_FROM, to),
          s.isIndex ? Promise.resolve(null) : this.o.source.getHistoryRange(this.o.indexSymbol || 'VNINDEX', LONG_FROM, to).catch(() => null),
        ]);
        if (token !== this.token) return;
        if (bars && bars.length >= (s.bars ? s.bars.length : 0)) {
          s.long = started(bars);
          s.bars = F().mergeBars(s.long, s.recent);
          if (index && index.length) this.index = F().mergeBars(started(index), this.index);
        }
      } catch (e) {
        if (token !== this.token) return;
        this.longErr = (e && e.message) || 'Không tải được lịch sử dài.';
      }
      this.longBusy = false;
      this.recompute();
    }

    recompute() {
      this.calcAt = Date.now();
      this.dirty = false;
      if (this.mode === 'symbol') this.computeSym(); else this.computeMarket();
      this.render();
      if (this.o.onResult) this.o.onResult(this.res); // ví dụ bản tin thị trường dùng điểm này: viết lại cho khớp thẻ
    }

    computeSym() {
      const s = this.sym;
      this.live = null;
      if (!s || !s.bars || !s.bars.length) { this.res = null; return; }
      let bars = s.bars;
      const l = bars[bars.length - 1], d = F().dateKey(l.time);
      if (running(d)) {
        this.live = { date: d, running: true };
        if (s.quote && s.quote.date === d && s.quote.vol >= (+l.volume || 0)) bars = bars.slice(0, -1).concat(Object.assign({}, l, { close: s.quote.price, volume: s.quote.vol }));
        bars = fullDayVolume(bars);
      }
      const tail = this.o.indexLive ? this.o.indexLive() : null;
      const index = this.index ? F().mergeBars(this.index, started(tail)) : null;
      this.res = F().computeSymbol({ bars: bars, index: index, symbol: s.symbol, isIndex: s.isIndex });
    }

    computeMarket() {
      this.live = null;
      if (!this.index || !this.index.length) { this.res = null; return; }
      let bars = F().mergeBars(this.index, this.tail);
      const D = bars.length, date = F().dateKey(bars[D - 1].time), prev = D > 1 ? F().dateKey(bars[D - 2].time) : null;
      const isRunning = running(date);
      let store = this.store, held = null;
      const end = store ? store.dates[store.dates.length - 1] : null;
      if (isRunning) { bars = fullDayVolume(bars); this.live = { date: date, running: true }; }
      if (end && end < date) {
        if (end === prev) {
          // Kho giá có tới phiên liền trước: ghép giá realtime của phiên này vào bản sao.
          const lv = F().withLive(store, date, this.o.quoteOf ? (s) => this.o.quoteOf(s, date) : null);
          store = lv.store;
          if (!lv.ok) held = date;
          this.live = { date: date, running: isRunning, held: !lv.ok, priced: lv.priced, silent: lv.silent };
          if (this.o.onBehind && this.store.pending !== date) this.o.onBehind(); // trang mở từ trước phiên này: thẻ MA cũng cần nhận phiên mới
        } else {
          this.live = null; // kho thiếu phiên: tạm hiện tới phiên cuối của kho, xin tải lại
          if (this.o.onBehind) this.o.onBehind();
        }
      }
      this.res = F().compute({ index: bars, store: store, held: held });
    }

    render() {
      const el = this.body, note = this.o.note;
      const r = this.res;
      const now = F().at(r, 0);
      if (!now) {
        if (note) note.textContent = '';
        if (this.error) el.innerHTML = '<p class="state-msg is-error">' + esc(this.error) + '</p>';
        else if (this.mode === 'symbol' ? this.sym && this.sym.bars : this.index) el.innerHTML = '<p class="state-msg is-empty">Chưa đủ lịch sử để tính chỉ số.</p>';
        else el.innerHTML = '<div class="skeleton ov-sk-line"></div><div class="skeleton ov-sk-line"></div>';
        return;
      }
      const live = this.live && this.live.date === now.date ? this.live : null;
      const comps = r.components;
      const total = comps.length - (r.noRel ? 1 : 0);
      if (note) note.textContent = live ? F().liveNote(now.date, Date.now(), this.dataAt) : 'Phiên ' + shortDate(now.date) + (r.partial ? ' · tạm tính' : '');
      const past = [['Phiên trước', 1], ['1 tuần trước', 5], ['1 tháng trước', 21]].map(function (p) {
        const x = F().at(r, p[1]);
        return '<div class="ov-fg-past"><span class="dim">' + p[0] + '</span>' +
          (x ? '<b class="ov-fgt-' + x.level + '">' + x.value + '</b><span class="ov-fg-plbl">' + esc(x.label) + '</span>' : '<b>—</b>') + '</div>';
      }).join('');
      const i = now.index;
      const compHtml = comps.map(function (c) {
        if (c.id === 'rel' && r.noRel) return '';
        const sc = r.comps[c.id].score[i];
        const raw = r.comps[c.id].raw[i];
        const lv = F().level(sc);
        const desc = sc == null && c.src === 'market' && !r.counts ? 'Đang chờ dữ liệu toàn thị trường' :
          sc == null && raw != null ? F().describe(c.id, raw, r, i) + ' · chưa đủ lịch sử để chấm' : F().describe(c.id, raw, r, i);
        return '<div class="ov-fg-comp" title="' + esc(c.how) + '">' +
          '<span class="ov-fg-cname">' + esc(c.name) + '</span>' +
          '<span class="ov-fg-cbar" role="img" aria-label="' + esc(c.name) + ': ' + (sc == null ? 'chưa có điểm' : Math.round(sc) + ' điểm, ' + lv.label) + '">' +
            (sc == null ? '' : '<i class="ov-fgf-' + lv.level + '" style="width:' + Math.max(2, sc).toFixed(1) + '%"></i>') + '</span>' +
          '<b class="ov-fg-cval ov-fgt-' + lv.level + '">' + (sc == null ? '–' : Math.round(sc)) + '</b>' +
          '<span class="ov-fg-cdesc dim">' + esc(desc) + (sc == null ? '' : ' · ' + esc(lv.label)) + '</span></div>';
      }).join('');

      let html = '<div class="ov-fg">' +
        '<div class="ov-fg-main"><div class="ov-fg-top">' + gauge(now) +
          '<div class="ov-fg-now"><b class="ov-fg-val ov-fgt-' + now.level + '">' + now.value + '</b>' +
          '<span class="ov-fg-lbl ov-fgt-' + now.level + '">' + esc(now.label) + '</span>' +
          '<span class="ov-fg-n dim">' + r.n[i] + '/' + total + ' thành phần</span></div></div>' +
          '<div class="ov-fg-pasts">' + past + '</div></div>' +
        '<div class="ov-fg-comps"><h3 class="ov-sub-h">Thành phần (điểm 0–100)</h3>' + compHtml + '</div>' +
        '<div class="ov-fg-hist"><div class="ov-fg-chead"><span class="ov-sub-h">Diễn biến</span>' +
          '<div class="ov-seg" role="group" aria-label="Khoảng thời gian">' + SPANS.map((s) =>
            '<button type="button" data-fgspan="' + s[0] + '" class="' + (s[0] === this.span ? 'active' : '') + '" aria-pressed="' +
            (s[0] === this.span) + '" title="' + s[2] + '">' + s[1] + '</button>').join('') + '</div></div>' +
          this.chartHtml(total) + this.chartNote() + '</div></div>';

      html += this.howHtml();

      const notes = [];
      if (this.mode === 'market') {
        if (r.partial) {
          notes.push(this.storeErr ? 'Chưa tải được giá toàn thị trường (' + this.storeErr + '), chỉ số tạm tính từ 3 thành phần VN-Index.' :
            'Đang chờ giá toàn thị trường (thẻ Mã trên đường MA), chỉ số tạm tính từ 3 thành phần VN-Index.');
        } else if (r.n[i] < total) {
          notes.push('Thành phần thiếu lịch sử không tính vào phiên đó; các phiên cũ có thể ít thành phần hơn.');
        }
      } else if (r.n[i] < total) {
        notes.push('Mã chưa đủ lịch sử cho mọi thành phần (cần khoảng 1 năm giao dịch); chỉ số tính trên các thành phần đã có điểm.');
      }
      if (live) {
        if (live.held) notes.push('Chưa nhận đủ giá realtime của các mã: 3 thành phần Đỉnh/đáy, Mã tăng/giảm, Mã trên MA50 đang giữ theo phiên trước.');
        else if (live.silent && live.silent.length) {
          notes.push('Nguồn giá chưa có lệnh khớp nào hôm nay của sàn ' + live.silent.map((e) => (e === 'upcom' ? 'UPCoM' : e.toUpperCase())).join(', ') + ', các mã sàn này đang giữ giá phiên trước.');
        }
        notes.push(live.running ? 'Điểm phiên ' + shortDate(now.date) + ' tạm tính theo giá trong phiên, còn thay đổi đến khi chốt phiên.' :
          'Điểm phiên ' + shortDate(now.date) + ' tạm tính theo giá khớp cuối, chờ giá đóng cửa chính thức của toàn thị trường.');
      }
      if (!live && this.mode === 'symbol' && this.sym.idle && new Date(Date.now() + 7 * 3600000).getUTCHours() >= 9) notes.push('Hôm nay mã chưa khớp lệnh nên đang hiện điểm của phiên gần nhất.');
      if (this.error) notes.push('Lần cập nhật gần nhất lỗi: ' + esc(this.error));
      if (notes.length) html += '<p class="ov-foot dim">' + notes.join(' ') + '</p>';
      // Vẽ lại mỗi 10 giây trong phiên: giữ mục "Cách tính" đang mở và ô đang chọn bằng bàn phím.
      const how = el.querySelector('.ov-fg-how'), open = !!(how && how.open);
      const f = document.activeElement;
      const keep = !f || !el.contains(f) ? '' : f.dataset.fgspan != null ? 'button[data-fgspan="' + f.dataset.fgspan + '"]' :
        f.classList.contains('ov-fg-chart') ? '.ov-fg-chart' : f.tagName === 'SUMMARY' ? '.ov-fg-how summary' : '';
      el.innerHTML = html;
      if (open) el.querySelector('.ov-fg-how').open = true;
      if (keep) { const k = el.querySelector(keep); if (k) k.focus({ preventScroll: true }); }
      this.showTip();
    }

    howHtml() {
      const comps = this.res.components.filter((c) => !(c.id === 'rel' && this.res.noRel));
      const common = '<p>Chỉ số tự tính theo cách của CNN Fear &amp; Greed, không phải số liệu chính thức. Mỗi thành phần được chấm 0–100 theo vị trí của giá trị hôm nay ' +
        'so với 250 phiên gần nhất' + (this.mode === 'symbol' ? ' của chính mã' : '') + ' (80 điểm nghĩa là cao hơn 80% số phiên đó), rồi lấy trung bình cộng các thành phần, tỷ trọng bằng nhau. ' +
        'Dưới 25 là sợ hãi tột độ, 25–44 sợ hãi, 45–55 trung lập, 56–75 tham lam, trên 75 tham lam tột độ.</p>' +
        '<p>Việt Nam chưa có quyền chọn nên không tính được VIX thật (biến động kỳ vọng). Thành phần Biến động dùng biến động thực tế ' +
        (this.mode === 'symbol' ? 'của mã' : 'của VN-Index') + ' trong 20 phiên, so với trung bình 50 phiên của chính nó, như CNN so VIX với đường trung bình 50 ngày; ' +
        'biến động càng cao điểm càng thấp.</p>';
      const diff = this.mode === 'symbol' ?
        '<p>Khác bản thị trường: một mã không có độ rộng thị trường, nên 3 thành phần đỉnh/đáy 52 tuần, mã tăng/giảm, % mã trên MA50 được thay bằng ' +
        'vị trí trong biên độ 52 tuần, RSI 14 và mức mạnh/yếu so với VN-Index. Điểm so với lịch sử của chính mã, nên 2 mã cùng 70 điểm chưa chắc giống nhau về mức tăng.</p>' :
        '<p>Khung 3 năm, 5 năm, Toàn bộ: VN-Index có lịch sử từ năm 2000 nên 3 thành phần VN-Index tính được cho cả giai đoạn; ' +
        '3 thành phần toàn thị trường chỉ có trong khoảng kho giá cả sàn (khoảng 330 phiên gần nhất). Các phiên trước đó tính trên 3 thành phần VN-Index, ' +
        'vạch đứt trên biểu đồ là phiên đầu tiên có thành phần toàn thị trường (đỉnh/đáy 52 tuần cần thêm 250 phiên nên có điểm muộn nhất). Khi quá nhiều phiên, mỗi cột là trung bình vài phiên liền nhau.</p>';
      return '<details class="ov-fg-how"><summary>Cách tính</summary>' + common + diff +
        '<ul>' + comps.map((c) => '<li><b>' + esc(c.name) + ':</b> ' + esc(c.how) + '</li>').join('') + '</ul>' +
        '<p>Các phiên đã kết thúc tính theo giá đóng cửa' + (this.mode === 'symbol' ? ', giá đã điều chỉnh.' : ', giá cổ phiếu đã điều chỉnh. Mã không khớp lệnh 20 phiên liền không tính.') + '</p>' +
        '<p>Trong phiên, điểm chạy theo giá mới, tính lại mỗi 10 giây khi có lệnh khớp' + (this.mode === 'symbol' ? '; VN-Index cập nhật mỗi phút. ' :
          ': VN-Index cập nhật mỗi phút, giá cổ phiếu là giá realtime của khoảng 900 mã (toàn bộ HOSE và các mã giao dịch nhiều ở sàn khác); mã chưa khớp giữ giá phiên trước. ') +
        'Khối lượng đang chạy được quy ra ước tính cả phiên theo nhịp giao dịch thường ngày, nên đầu phiên điểm có thể đổi nhiều. Hết phiên, điểm được chốt lại theo giá đóng cửa.</p></details>';
    }

    // Các phiên có chỉ số trong khung đang chọn.
    pointsOf() {
      const r = this.res, out = [];
      r.dates.forEach(function (d, i) {
        if (r.value[i] != null) out.push({ date: d, value: r.value[i], n: r.n[i], close: r.close[i] });
      });
      return this.span ? out.slice(-this.span) : out;
    }

    chartNote() {
      const all = this.pointsOf();
      const bits = [];
      if (this.longBusy) bits.push('Đang tải lịch sử dài…');
      else if (this.longErr) bits.push('Chưa tải được lịch sử dài: ' + esc(this.longErr));
      else if (this.span && all.length < this.span && all.length) bits.push('Mới có ' + all.length.toLocaleString('vi-VN') + ' phiên có chỉ số.');
      if (this.points && this.points.length && this.points[0].count > 1) bits.push('Mỗi cột là trung bình ' + Math.max.apply(null, this.points.map((p) => p.count)) + ' phiên.');
      if (this.mode === 'market' && this.divider != null) bits.push('Bên trái vạch đứt: chỉ 3 thành phần VN-Index (chưa có giá cả sàn).');
      return bits.length ? '<p class="ov-fg-cnote dim">' + bits.join(' ') + '</p>' : '';
    }

    chartHtml(total) {
      const raw = this.pointsOf();
      const pts = F().buckets(raw, MAX_BARS);
      this.points = pts;
      this.divider = null;
      const n = pts.length;
      if (!n) return '';
      // Vạch đứt: cột chứa phiên đầu có thành phần toàn thị trường (chỉ khi có cột cũ hơn).
      const mf = this.mode === 'market' && this.res.marketFrom;
      if (mf && pts[0].date < mf) {
        const k = pts.findIndex((p) => p.end >= mf);
        if (k > 0) this.divider = k;
      }
      const bw = W / n, gap = n > 120 ? 0 : Math.min(bw * 0.25, 3);
      const zones = [[0, 25, 'xf'], [25, 45, 'f'], [45, 56, 'n'], [56, 76, 'g'], [76, 100, 'xg']].map((z) =>
        '<rect class="ov-fg-zone ov-fgf-' + z[2] + '" x="0" width="' + W + '" y="' + (H - z[1]) + '" height="' + (z[1] - z[0]) + '"/>').join('');
      const bars = pts.map(function (p, i) {
        const h = Math.max(1.5, p.value);
        return '<rect class="ov-fgf-' + F().level(p.value).level + (p.n < total ? ' part' : '') + '" x="' + (i * bw + gap / 2).toFixed(2) + '" y="' + (H - h).toFixed(2) +
          '" width="' + Math.max(0.6, bw - gap).toFixed(2) + '" height="' + h.toFixed(2) + '"/>';
      }).join('');
      const grid = [25, 50, 75].map((v) => '<line class="' + (v === 50 ? 'mid' : '') + '" x1="0" x2="' + W + '" y1="' + (H - v) + '" y2="' + (H - v) + '"/>').join('');
      const div = this.divider != null ? '<line class="ov-fg-div" x1="' + (this.divider * bw).toFixed(2) + '" x2="' + (this.divider * bw).toFixed(2) + '" y1="0" y2="' + H + '"/>' : '';
      const longSpan = this.span === 0 || this.span > 250;
      return '<div class="ov-fg-chart" tabindex="0" aria-label="Diễn biến chỉ số Sợ hãi và Tham lam ' + n +
        ' cột. Rê chuột, chạm hoặc dùng phím mũi tên trái phải để xem từng cột.">' +
        '<span class="ov-ma-y" style="top:0">100</span><span class="ov-ma-y" style="top:50%">50</span><span class="ov-ma-y" style="top:100%">0</span>' +
        '<svg class="ov-fg-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<g class="ov-fg-zones">' + zones + '</g><g class="ov-fg-grid">' + grid + '</g><g class="ov-fg-bars">' + bars + '</g>' + div +
        '<line class="cur" x1="0" x2="0" y1="0" y2="' + H + '" visibility="hidden"/></svg>' +
        '<div class="ov-ftip" hidden></div></div>' +
        '<div class="ov-ma-x dim"><span>' + shortDate(pts[0].date, longSpan) + '</span><span>' + shortDate(pts[n - 1].end, longSpan) + '</span></div>';
    }

    pick(e) {
      const svg = this.body.querySelector('.ov-fg-svg');
      const n = this.points ? this.points.length : 0;
      if (!svg || !n) return;
      const box = svg.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
        if (e.type === 'pointerdown' && this.tip != null) { this.tip = null; this.showTip(); }
        return;
      }
      const i = Math.floor((e.clientX - box.left) / box.width * n);
      const j = Math.max(0, Math.min(n - 1, i));
      if (j === this.tip) return;
      this.tip = j;
      this.showTip();
    }

    showTip() {
      const chart = this.body.querySelector('.ov-fg-chart');
      if (!chart) return;
      const tip = chart.querySelector('.ov-ftip');
      const cur = chart.querySelector('line.cur');
      const pts = this.points || [];
      const i = this.tip;
      if (i == null || !pts[i]) { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); return; }
      const p = pts[i], prev = i ? pts[i - 1] : null;
      const lv = F().level(p.value);
      const cx = (i + 0.5) / pts.length * W;
      cur.setAttribute('x1', cx);
      cur.setAttribute('x2', cx);
      cur.setAttribute('visibility', 'visible');
      const diff = prev ? p.value - prev.value : null;
      const r = this.res;
      const total = r.components.length - (r.noRel ? 1 : 0);
      const label = this.mode === 'symbol' ? r.label : 'VN-Index';
      tip.innerHTML = '<b>' + (p.count > 1 ? shortDate(p.date, true) + ' – ' + shortDate(p.end, true) : 'Phiên ' + shortDate(p.date, true)) +
        (this.live && this.live.date === p.end ? ' <small>(tạm tính)</small>' : '') + '</b>' +
        '<span><b class="ov-fgt-' + lv.level + '">' + p.value + '</b> ' + esc(lv.label) + (p.count > 1 ? ' (TB ' + p.count + ' phiên)' : '') + '</span>' +
        (diff != null ? '<span>' + (diff > 0 ? '+' : '') + diff + ' so với ' + (p.count > 1 ? 'cột' : 'phiên') + ' trước</span>' : '') +
        (p.close != null ? '<span>' + esc(label) + ' ' + p.close.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</span>' : '') +
        (p.n < total ? '<span class="dim">' + p.n + '/' + total + ' thành phần</span>' : '');
      tip.hidden = false;
      const cw = chart.clientWidth, tw = tip.offsetWidth;
      const px = cx / W * cw;
      tip.style.left = Math.max(0, Math.min(cw - tw, px - tw / 2)) + 'px';
    }
  }

  // Phiên `date` là hôm nay và chưa chốt (trước 15:30 giờ VN).
  function running(date) {
    const t = VST.ForeignSource && VST.ForeignSource.vnToday ? VST.ForeignSource.vnToday() : null;
    return !!(t && !t.closed && t.date === date);
  }

  // Bỏ nến hôm nay khi phiên chưa có khối lượng (trước giờ mở cửa, đang ATO).
  function started(bars) {
    const list = bars || [], l = list[list.length - 1];
    return l && !(l.volume > 0) && running(F().dateKey(l.time)) ? list.slice(0, -1) : list;
  }

  // KL phiên đang chạy → ước tính cả phiên (KL đến giờ / phần KL thường đã khớp tới giờ này, VST.VOL_CURVE), để thành phần
  // Khối lượng tăng/giảm không coi phiên hôm nay là phiên ít khối lượng.
  function fullDayVolume(bars) {
    const l = bars[bars.length - 1], c = VST.config && VST.config.consult;
    const f = VST.consult && c ? VST.consult.sessionFraction(l.time, Math.floor(Date.now() / 1000), c.scan) : 1;
    return f < 1 && f > 0 ? bars.slice(0, -1).concat(Object.assign({}, l, { volume: (+l.volume || 0) / f })) : bars;
  }

  // Đồng hồ nửa vòng 5 vùng + kim.
  function gauge(now) {
    const cx = 100, cy = 100, R = 80;
    const pt = (v, rad) => {
      const a = Math.PI * (1 - v / 100);
      return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy - rad * Math.sin(a)).toFixed(2);
    };
    const b = F().GAUGE_BOUNDS;
    const arcs = F().LEVELS.map(function (lv, i) {
      const a = b[i] + (i ? 0.8 : 0), e = b[i + 1] - (i < 4 ? 0.8 : 0);
      return '<path class="ov-fgf-' + lv.level + '" d="M' + pt(a, R) + ' A' + R + ' ' + R + ' 0 0 1 ' + pt(e, R) + '"/>';
    }).join('');
    const tip = pt(now.value, R - 18).split(' ');
    return '<svg class="ov-fg-gauge" viewBox="0 0 200 112" role="img" aria-label="Chỉ số ' + now.value + ' – ' + esc(now.label) + '">' +
      '<g class="ov-fg-arcs">' + arcs + '</g>' +
      '<line class="ov-fg-needle" x1="' + cx + '" y1="' + cy + '" x2="' + tip[0] + '" y2="' + tip[1] + '"/>' +
      '<circle class="ov-fg-hub" cx="' + cx + '" cy="' + cy + '" r="5"/></svg>';
  }

  function loadPrefs(key) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; }
  }
  function shortDate(k, year) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + (year ? '/' + k.slice(0, 4) : '') : ''; }
  function esc(s) { return VST.escapeHtml ? VST.escapeHtml(s) : String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }

  VST.FearGreedCard = FearGreedCard;
})();
