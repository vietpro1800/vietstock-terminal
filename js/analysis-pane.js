// Khung "Phân tích" ở cột phải Đồ thị kỹ thuật (dashboard.html): hội chẩn 6 vai trò cho mã đang xem.
// Điểm tính bằng hàm thuần VST.consult.analyze (js/consult.js) trên nến ngày (cấu hình VST.config.consult),
// bất kể khung thời gian đang xem trên biểu đồ. Chỉ tải dữ liệu khi khung đang mở; kết quả mỗi mã giữ trong
// bộ nhớ, tự tính lại khi quá refreshMs. Không có hiệu ứng con nhện.
window.VST = window.VST || {};

(function () {
  const VERDICT_CLASS = { 'MUA': 'buy', 'THEO DÕI': 'watch', 'BÁN': 'sell' };

  class StockAnalysis {
    // source: lớp dữ liệu có getHistory(symbol, tf) (dashboard dùng VST.MarketRouter).
    // opts.decimals(symbol): số chữ số thập phân của giá (mặc định 2).
    constructor(rootEl, source, opts) {
      this.root = rootEl;
      this.source = source;
      this.cfg = VST.config.consult;
      this.refreshMs = (opts && opts.refreshMs) || VST.config.refreshMs || 30000;
      this.decimals = (opts && opts.decimals) || function () { return 2; };
      this.symbol = null;
      this.visible = false;
      this.cache = {};   // mã → { at, bars, r, error }
      this.token = 0;
      this.loading = false;
      // Nút "Ghi lệnh mua" ở thẻ Rủi ro: mở Nhật ký lệnh với giá hiện tại và cắt lỗ gợi ý.
      rootEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-an-log]');
        if (!b || !VST.nav) return;
        VST.nav.open('journal.html?symbol=' + encodeURIComponent(b.dataset.anLog) + '&side=B&price=' + b.dataset.price + '&stop=' + b.dataset.stop);
      });
    }

    setVisible(v) {
      this.visible = v;
      if (v) this.refresh();
    }

    setSymbol(symbol) {
      this.symbol = symbol;
      this.render();
      if (this.visible) this.refresh();
    }

    // Tải lại nếu đang mở và kết quả của mã hiện tại đã cũ (hoặc chưa có).
    async refresh(force) {
      const symbol = this.symbol;
      if (!this.visible || !symbol) return;
      const c = this.cache[symbol];
      if (!force && c && Date.now() - c.at < this.refreshMs) { this.render(); return; }
      if (!force && this.loading && this.loadingSymbol === symbol) return; // đang tải đúng mã này
      const token = ++this.token;
      this.loading = true;
      this.loadingSymbol = symbol;
      this.render();
      let entry;
      try {
        const bars = await this.source.getHistory(symbol, { label: 'Ngày', resolution: 'D', days: this.cfg.days });
        entry = { at: Date.now(), bars: bars, r: VST.consult.analyze(bars, this.cfg, { now: Math.floor(Date.now() / 1000) }) };
      } catch (err) {
        entry = {
          at: Date.now(),
          error: err && err.name === 'DataError' ? err.message : 'Không phân tích được mã này. Vui lòng thử lại.',
        };
        if (c && c.r) entry = Object.assign({}, c, { at: Date.now(), error: entry.error }); // giữ kết quả cũ, báo lỗi
      }
      if (token !== this.token) return;
      this.loading = false;
      this.cache[symbol] = entry;
      this.render();
    }

    render() {
      const esc = VST.escapeHtml;
      const symbol = this.symbol;
      const c = symbol ? this.cache[symbol] : null;
      if (!symbol) { this.root.innerHTML = ''; return; }
      if (!c || (!c.r && !c.error)) {
        if (c && c.bars && !c.r) {
          this.root.innerHTML = '<p class="dim">Mã ' + esc(symbol) + ' chưa đủ ' + VST.consult.MIN_BARS +
            ' phiên giao dịch để phân tích.</p>';
          return;
        }
        this.root.innerHTML = '<p class="loading">Đang phân tích ' + esc(symbol) + '…</p>';
        return;
      }
      if (!c.r) {
        this.root.innerHTML = '<p class="an-err">' + esc(c.error) + '</p>';
        return;
      }
      const r = c.r;
      const bars = c.bars;
      const d = this.decimals(symbol);
      const prev = bars[bars.length - 2].close;
      const chg = r.price - prev;
      const cls = chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref';
      const sign = chg > 0 ? '+' : '';
      const cfg = this.cfg;
      this.root.innerHTML =
        '<div class="an-head">' +
          '<div class="an-title"><b class="an-sym">' + esc(symbol) + '</b>' +
            '<span class="an-price ' + cls + '">' + fmtNum(r.price, d) + ' ' + sign + fmtNum(chg, d) +
              ' (' + sign + fmtNum(chg / prev * 100, 2) + '%)</span></div>' +
          '<span class="an-verdict ' + VERDICT_CLASS[r.verdict] + '">' + esc(r.verdict) + '</span>' +
        '</div>' +
        '<p class="an-date dim">Nến ngày · phiên ' + fmtDate(r.time) + (this.loading ? ' · đang cập nhật…' : '') + '</p>' +
        (c.error ? '<p class="an-err">' + esc(c.error) + '</p>' : '') +
        '<div class="an-grid">' + r.cards.map(function (card) {
          const lv = VST.consult.level(card.score, cfg);
          const summary = card.id === 'summary';
          return '<article class="an-card' + (summary ? ' an-summary' : '') + '">' +
            '<header><h3>' + esc(card.label) + '</h3><b class="an-score lv-' + lv + '">' + fmtNum(card.score, 2) + '</b></header>' +
            '<div class="an-bar" role="meter" aria-valuemin="0" aria-valuemax="1" aria-valuenow="' + card.score +
              '" aria-label="Điểm ' + esc(card.label) + '"><i class="lv-' + lv + '" style="width:' + Math.round(card.score * 100) + '%"></i></div>' +
            (summary ? '<p class="an-verdict-line ' + VERDICT_CLASS[card.verdict] + '">' + esc(card.verdict) + '</p>' : '') +
            '<p class="an-note">' + esc(card.note) + '</p>' + logBtn(symbol, card, r.price) +
            '</article>';
        }).join('') + '</div>' +
        '<p class="an-foot dim">Điểm 0–1 từ nến ngày VNDirect (chưa điều chỉnh chia tách/cổ tức). RỦI RO: điểm cao = rủi ro thấp. ' +
          'BÁN khi kỹ thuật yếu và giá dưới MA50, hoặc rủi ro cao; MUA khi qua ngưỡng lọc KỸ THUẬT, RỦI RO và điểm tổng hợp đủ cao; ' +
          'còn lại THEO DÕI. Trong phiên, KL hôm nay được ước tính cả phiên nên điểm có thể thay đổi. Chỉ để tham khảo, không phải khuyến nghị đầu tư.</p>';
    }
  }

  // Chỉ cổ phiếu VN (Nhật ký lệnh ghi theo nghìn đồng như giá ở đây) và khi trang có VST.nav (trong khung).
  function logBtn(symbol, card, price) {
    const st = card.id === 'risk' && card.detail && card.detail.stop;
    if (!st || !(st < price) || !VST.nav || !/^[A-Z0-9]{3}$/.test(symbol) || (VST.universe && VST.universe.info && !VST.universe.info[symbol])) return '';
    const r2 = (v) => Math.round(v * 100) / 100;
    return '<button type="button" class="btn btn-sm an-log" data-an-log="' + VST.escapeHtml(symbol) + '" data-price="' + r2(price) + '" data-stop="' + r2(st) + '" title="Mở Nhật ký lệnh, điền sẵn giá hiện tại và cắt lỗ gợi ý">Ghi lệnh mua, cắt lỗ ' + fmtNum(st, 2) + '</button>';
  }
  function fmtNum(v, d) {
    return v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtDate(t) {
    const dt = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(dt.getUTCDate()) + '/' + p(dt.getUTCMonth() + 1) + '/' + dt.getUTCFullYear();
  }

  VST.StockAnalysis = StockAnalysis;
})();
