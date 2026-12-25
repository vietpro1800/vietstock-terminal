// Khung chi tiết mã + sổ lệnh (kiểu khung chi tiết mã của TradingView): giá lớn, khối lượng phiên so với KL trung bình 20 phiên,
// 3 bước giá mua/bán, danh sách khớp lệnh, tổng khối lượng mua/bán chủ động.
// Nhận dữ liệu từ VST.SsiRealtimeFeed (data.js); file này chỉ lo hiển thị. Lịch sử khớp lệnh từ đầu phiên do app.js chuyển vào
// setHistory (lịch sử khớp lệnh hoặc ước tính theo phút từ nến 1 phút, ghép bằng VST.overview.tape như Tổng quan một mã).
window.VST = window.VST || {};

(function () {
  const OVERSCAN = 20;      // danh sách khớp lệnh cuộn ảo: số dòng vẽ thêm trên/dưới vùng nhìn thấy
  const esc = function (s) { return VST.escapeHtml(s); };

  const STATUS = {
    connecting: ['loading', 'Đang kết nối realtime…'],
    open: ['ok', 'Realtime'],
    closed: ['error', 'Mất kết nối realtime, đang thử lại…'],
  };

  class OrderBook {
    constructor(root) {
      this.root = root;
      root.innerHTML =
        '<div class="ob-head">' +
          '<div class="ob-title"><b class="ob-sym">—</b>' +
            '<span class="ob-live"><i class="dot"></i><span class="ob-live-text">Đang kết nối realtime…</span></span></div>' +
          '<div class="ob-price"><b class="ob-last">—</b><span class="ob-chg"></span></div>' +
        '</div>' +
        '<p class="ob-mynote" hidden></p>' +
        '<div class="ob-vol" hidden>' +
          '<div class="ob-vol-row"><span>Khối lượng</span><span>KL TB 20 phiên</span></div>' +
          '<div class="ob-vol-row"><b class="ob-vol-now">—</b><b class="ob-vol-avg">—</b></div>' +
          '<div class="ob-vol-bar" aria-hidden="true"><i class="ob-vol-fill"></i></div>' +
        '</div>' +
        '<table class="ob-book">' +
          '<thead><tr><th class="num">KL mua</th><th class="num">Giá mua</th><th class="num">Giá bán</th><th class="num">KL bán</th></tr></thead>' +
          '<tbody class="ob-levels"></tbody>' +
        '</table>' +
        '<div class="ob-sub">Khớp lệnh</div>' +
        '<div class="ob-trades-scroll">' +
          '<table class="ob-trades">' +
            '<thead><tr><th>Thời gian</th><th class="num">Giá</th><th class="num">+/-</th><th class="num">KL</th><th class="num">M/B</th></tr></thead>' +
            '<tbody class="ob-trade-rows"></tbody>' +
          '</table>' +
        '</div>' +
        '<dl class="ob-sum">' +
          '<div><dt>Tổng KL khớp</dt><dd class="ob-total">—</dd></div>' +
          '<div><dt>KL mua chủ động</dt><dd class="ob-buy up">—</dd></div>' +
          '<div><dt>KL bán chủ động</dt><dd class="ob-sell down">—</dd></div>' +
        '</dl>' +
        '<p class="ob-note"></p>';
      this.q = (sel) => root.querySelector(sel);
      this.frame = 0;
      // Cuộn ảo: chỉ vẽ lại các dòng khớp lệnh đang nhìn thấy khi cuộn (tối đa 1 lần/khung hình).
      this.scrollFrame = 0;
      this.q('.ob-trades-scroll').addEventListener('scroll', () => {
        if (this.scrollFrame) return;
        this.scrollFrame = requestAnimationFrame(() => { this.scrollFrame = 0; this._renderTrades(); });
      }, { passive: true });
      // Ghi chú riêng của mã (localStorage 'vst.symnotes.v1', sửa ở Tổng quan mã — js/sym-notes.js).
      this.q('.ob-mynote').addEventListener('click', (e) => {
        if (e.target.closest('[data-note-edit]') && this.symbol && VST.nav) VST.nav.open('overview.html?symbol=' + encodeURIComponent(this.symbol));
      });
      window.addEventListener('storage', (e) => { if (e.key === 'vst.symnotes.v1') this._renderNote(); });
      this.reset(null);
    }

    _renderNote() {
      const el = this.q('.ob-mynote');
      let t = '';
      try { const o = JSON.parse(localStorage.getItem('vst.symnotes.v1')) || {}; t = this.symbol && o[this.symbol] && o[this.symbol].text ? String(o[this.symbol].text) : ''; } catch (e) { t = ''; }
      el.hidden = !t;
      el.innerHTML = t ? '<b>Ghi chú:</b> ' + esc(t) + (VST.nav ? ' <button type="button" class="ob-note-edit" data-note-edit>Sửa</button>' : '') : '';
    }

    // Đổi mã: xóa sổ lệnh cũ. decimals: số chữ số thập phân của giá (mặc định 2).
    reset(symbol, decimals) {
      this.symbol = symbol;
      this.decimals = decimals == null ? 2 : decimals;
      this.root.classList.remove('ob-off');
      this.quote = null;
      this.trades = [];
      this.lastTotal = null;
      this.buy = 0;
      this.sell = 0;
      this.fallback = null;
      this.history = null;
      this._renderNote();
      this._render();
    }

    // Nền từ đầu phiên: { kind: 'ticks' | 'bars', day, trades: [{ time, price, vol, side, est? }] cũ → mới, until (giây) }.
    setHistory(symbol, base) {
      if (symbol !== this.symbol) return;
      this.history = base;
      this._render();
    }

    // Nến ngày của mã đang xem: hiện giá tham khảo trong lúc chờ (hoặc khi không có) realtime.
    setFallback(symbol, bars) {
      if (symbol !== this.symbol || !bars || bars.length < 2) return;
      const last = bars[bars.length - 1], prev = bars[bars.length - 2];
      // KL trung bình 20 phiên trước phiên gần nhất (so sánh như "Avg. volume" của TradingView).
      const past = bars.slice(-21, -1).map((b) => b.volume || 0);
      const avgVol = past.length ? past.reduce((a, v) => a + v, 0) / past.length : null;
      this.fallback = { price: last.close, change: last.close - prev.close, totalVol: last.volume, avgVol: avgVol };
      this._render();
    }

    // Mã không có trên bảng giá SSI (vàng, tiền số, ngoại hối): chỉ hiện giá, ẩn sổ lệnh/khớp lệnh.
    setUnavailable(text) {
      this.root.classList.add('ob-off');
      this.q('.ob-live .dot').className = 'dot';
      this.q('.ob-live-text').textContent = text;
    }

    setStatus(s) {
      const st = STATUS[s] || STATUS.closed;
      this.q('.ob-live .dot').className = 'dot ' + st[0];
      this.q('.ob-live-text').textContent = st[1];
    }

    push(q) {
      if (q.symbol !== this.symbol) return;
      // Tổng KL tăng = có lệnh khớp mới.
      if (q.vol > 0 && q.price > 0 && (this.lastTotal == null || q.totalVol > this.lastTotal)) {
        const vol = this.lastTotal != null && q.totalVol > this.lastTotal ? q.totalVol - this.lastTotal : q.vol;
        const t = q.time > 0 ? q.time : Math.floor(Date.now() / 1000);
        // Giữ toàn bộ lệnh realtime trong phiên (cũ → mới, không giới hạn số lệnh) để danh sách và KL chủ động không bị hở;
        // sang ngày mới (trang mở qua đêm) thì làm lại từ đầu như Tổng quan một mã.
        const last = this.trades[this.trades.length - 1];
        if (last && VST.overview.dateKey(last.time) !== VST.overview.dateKey(t)) this.trades = [];
        this.trades.push({ time: t, price: q.price, vol: vol, side: q.side });
      }
      if (q.totalVol) this.lastTotal = q.totalVol;
      this.quote = q;
      if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this._render(); });
    }

    _render() {
      const q = this.quote;
      const fb = this.fallback;
      this.q('.ob-sym').textContent = this.symbol || '—';

      const price = q && q.price > 0 ? q.price : fb ? fb.price : null;
      const change = q && q.price > 0 ? q.change : fb ? fb.change : 0;
      const ref = price != null ? price - change : null;
      const cls = colorOf(price, ref);
      const last = this.q('.ob-last');
      const fp = (v) => VST.fmtPrice(v, this.decimals);
      last.textContent = price != null ? fp(price) : '—';
      last.className = 'ob-last ' + cls;
      // Nháy màu khi giá khớp đổi (cùng mã): xanh lá = lên, đỏ = xuống.
      if (price != null && this._flashSym === this.symbol && this._flashPx != null && price !== this._flashPx) {
        void last.offsetWidth;
        last.classList.add(price > this._flashPx ? 'px-flash-up' : 'px-flash-down');
      }
      this._flashSym = this.symbol;
      this._flashPx = price;
      const chg = this.q('.ob-chg');
      chg.className = 'ob-chg ' + cls;
      chg.textContent = price != null
        ? sign(change) + fp(change) + ' / ' + sign(change) + VST.fmtPct(ref ? (change / ref) * 100 : 0) + '%'
        : '';

      // 3 bước giá: thanh nền dài theo khối lượng.
      const levels = [0, 1, 2].map(function (i) {
        return { bid: q ? q.bids[i] : null, ask: q ? q.asks[i] : null };
      });
      const maxVol = Math.max(1, ...levels.map((l) => Math.max(l.bid ? l.bid.vol : 0, l.ask ? l.ask.vol : 0)));
      const cell = function (lv, side) {
        if (!lv || !(lv.price > 0)) return '<td class="num dim">—</td><td class="num"></td>';
        const w = Math.round((lv.vol / maxVol) * 100);
        const c = colorOf(lv.price, ref);
        const volTd = '<td class="num">' + fmtVol(lv.vol) + '</td>';
        const priceTd = '<td class="num ob-lv ' + c + '"><span class="ob-bar ob-bar-' + side + '" style="width:' + w + '%"></span>' +
          '<b>' + VST.fmtPrice(lv.price) + '</b></td>';
        return side === 'bid' ? volTd + priceTd : priceTd + volTd;
      };
      this.q('.ob-levels').innerHTML = levels.map(function (l) {
        return '<tr>' + cell(l.bid, 'bid') + cell(l.ask, 'ask') + '</tr>';
      }).join('');

      // Khớp lệnh: nền từ đầu phiên (lịch sử / theo phút) + realtime, mới nhất trước. KL chủ động cộng trên toàn bộ danh sách.
      const live = this.trades; // cũ → mới
      // Nến phút có hiệu lực đến lệnh khớp realtime đầu tiên (như Tổng quan một mã).
      const h = this.history && this.history.kind === 'bars' && live.length
        ? Object.assign({}, this.history, { until: Math.min(this.history.until, live[0].time) }) : this.history;
      const all = h ? VST.overview.mergeFlow(h, live) : live;
      this.buy = 0; this.sell = 0;
      all.forEach((t) => { if (t.side === 'M') this.buy += t.vol; else if (t.side === 'B') this.sell += t.vol; });
      // Toàn bộ khớp lệnh từ đầu phiên, mới nhất trước; chỉ dòng đang nhìn thấy được vẽ (_renderTrades).
      this.tradeList = all.slice().reverse();
      this.tradeRef = ref;
      this._renderTrades();
      const est = h && all.some((t) => t.est);
      const estTo = h && (h.kind === 'ticks' ? h.from : h.until);
      this.q('.ob-note').textContent = !all.length ? ''
        : (h ? 'Từ đầu phiên' : 'Từ lúc mở trang') + (est && estTo ? '; trước ' + fmtClock(estTo).slice(0, 5) +
          ' gộp theo phút, phía mua/bán ước tính (chữ nghiêng)' : '') + ' · ' + fmtVol(all.length) + ' dòng.';

      const total = q && q.totalVol ? q.totalVol : fb ? fb.totalVol : null;
      this.q('.ob-total').textContent = total != null ? fmtVol(total) : '—';
      // Khối lượng phiên so với KL trung bình: cả thanh = số lớn hơn, phần tô = KL phiên (vượt TB thì tô kín, class over).
      const avg = fb && fb.avgVol > 0 ? fb.avgVol : null;
      this.q('.ob-vol').hidden = avg == null || total == null;
      if (avg != null && total != null) {
        this.q('.ob-vol-now').textContent = VST.fmtVolume(total);
        this.q('.ob-vol-avg').textContent = VST.fmtVolume(avg);
        const fill = this.q('.ob-vol-fill');
        fill.style.width = Math.round((total / Math.max(total, avg)) * 100) + '%';
        fill.classList.toggle('over', total > avg);
      }
      this.q('.ob-buy').textContent = all.length ? fmtVol(this.buy) : '—';
      this.q('.ob-sell').textContent = all.length ? fmtVol(this.sell) : '—';
    }
  }

  // Vẽ phần nhìn thấy của danh sách khớp lệnh (cuộn ảo) + 2 dòng đệm giữ đúng chiều cao cuộn.
  OrderBook.prototype._renderTrades = function () {
    const box = this.q('.ob-trades-scroll');
    const body = this.q('.ob-trade-rows');
    const list = this.tradeList || [];
    const ref = this.tradeRef;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="5" class="dim center">Chưa có lệnh khớp (ngoài giờ giao dịch hoặc đang chờ dữ liệu).</td></tr>';
      return;
    }
    const real = body.querySelector('tr:not(.vt-pad)');
    if (real && real.offsetHeight > 0 && !real.querySelector('[colspan]')) this.rowH = real.offsetHeight;
    const w = VST.overview.rowWindow(list.length, box.scrollTop, box.clientHeight, this.rowH || 31, OVERSCAN);
    const pad = (hgt) => '<tr class="vt-pad" aria-hidden="true"><td colspan="5" style="height:' + hgt + 'px"></td></tr>';
    let html = pad(w.padTop);
    for (let i = w.start; i < w.end; i++) {
      const t = list[i];
      const c = colorOf(t.price, ref);
      const chg = ref != null ? t.price - ref : null;
      html += '<tr' + (t.est ? ' class="ob-est" title="Gộp cả phút (ước tính từ nến 1 phút)"' : '') + '><td>' +
        (t.est ? fmtClock(t.time).slice(0, 5) : fmtClock(t.time)) + '</td>' +
        '<td class="num ' + c + '">' + VST.fmtPrice(t.price) + '</td>' +
        '<td class="num ' + c + '">' + (chg != null ? sign(chg) + VST.fmtPrice(chg) : '') + '</td>' +
        '<td class="num">' + fmtVol(t.vol) + '</td>' +
        '<td class="num ' + (t.side === 'M' ? 'up' : t.side === 'B' ? 'down' : 'dim') + '">' + (esc(t.side) || '—') + '</td></tr>';
    }
    body.innerHTML = html + (w.padBottom > 0 ? pad(w.padBottom) : '');
  };

  function colorOf(price, ref) {
    if (price == null || ref == null) return '';
    const d = Math.round((price - ref) * 1e6); // đủ nhỏ cho tỷ giá 4 chữ số thập phân
    return d > 0 ? 'up' : d < 0 ? 'down' : 'ref';
  }
  function sign(v) { return v > 0.0005 ? '+' : ''; }
  function fmtVol(v) { return Math.round(v).toLocaleString('vi-VN'); }
  function fmtClock(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
  }

  VST.OrderBook = OrderBook;
})();
