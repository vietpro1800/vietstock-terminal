// Thẻ "Dòng tiền theo ngành" ở Tổng quan thị trường: ô ngành nhỏ (diện tích = GTGD phiên, màu = % thay đổi bình quân theo GTGD)
// + khối ngoại ròng theo ngành (3 ngành mua ròng, 3 ngành bán ròng nhiều nhất), nút mở trang Bản đồ dòng tiền (heatmap.html).
// Số liệu lấy từ trang Tổng quan: dòng giá cả sàn (ov.boardRows: giá cả sàn VNDirect + realtime SSI) và tin realtime (khối ngoại cộng dồn);
// phiên đã xong (không có realtime) thì khối ngoại từng mã tải bằng ForeignSource.getDaySymbols (1 lần mỗi phiên).
// new VST.FlowCard({ body, note, link, canOpen }).render(rows, live, board)
(function (root) {
  const VST = root.VST = root.VST || {};

  class FlowCard {
    constructor(opts) {
      this.body = opts.body;
      this.note = opts.note;
      this.canOpen = opts.canOpen !== false;
      this.foreign = opts.foreign || (VST.ForeignSource ? new VST.ForeignSource() : null);
      this.fday = null;     // { date, rows }
      this.fLoading = null;
      this.key = '';
      if (this.body && typeof ResizeObserver !== 'undefined') {
        let w = 0;
        new ResizeObserver(() => {
          const nw = this.body.clientWidth;
          if (nw !== w && this.agg) { w = nw; this._draw(this.agg); }
        }).observe(this.body);
      }
      if (this.body) {
        this.body.addEventListener('click', (e) => {
          if (!this.canOpen) return;
          const t = e.target.closest('[data-sec], [data-open]');
          if (t && VST.nav) VST.nav.open('heatmap.html');
        });
      }
    }

    // rows: [{ symbol, ref, price, value (đồng) }] — live: { mã → { foreign } } — board: { date, sameDay }.
    render(rows, live, board) {
      if (!this.body || !VST.flow || !VST.universe) return;
      const uni = VST.universe, F = VST.flow;
      live = live || {};
      let anyLive = false;
      const items = [];
      (rows || []).forEach((r) => {
        const info = uni.info[r.symbol];
        if (!info) return;
        const it = { sym: r.symbol, sector: info.sector, value: r.value > 0 ? r.value : 0,
          pct: r.price > 0 && r.ref > 0 ? (r.price / r.ref - 1) * 100 : null };
        const q = live[r.symbol];
        if (q && q.foreign) { anyLive = true; it.fBuy = q.foreign.buyVal || 0; it.fSell = q.foreign.sellVal || 0; }
        items.push(it);
      });
      // Phiên đã xong: khối ngoại từng mã của phiên đó.
      if (!anyLive && board && board.sameDay && board.date) {
        if (this.fday && this.fday.date === board.date) {
          items.forEach((it) => {
            const f = this.fday.rows[it.sym];
            it.fBuy = f ? f.buyVal : 0; it.fSell = f ? f.sellVal : 0;
          });
        } else this._loadForeign(board.date, rows, live, board);
      }
      const agg = F.sectorAgg(items).filter((g) => g.value > 0);
      if (this.note) this.note.textContent = anyLive ? 'Realtime' : board && board.sameDay && board.date ? 'Phiên ' + board.date.slice(8, 10) + '/' + board.date.slice(5, 7) : 'Chờ giá realtime';
      if (!agg.length) {
        if (!this.body.querySelector('.ov-flow')) this.body.innerHTML = '<p class="state-msg is-empty">Chưa có giao dịch trong phiên.</p>';
        return;
      }
      this.agg = agg;
      this._draw(agg);
    }

    _loadForeign(date, rows, live, board) {
      if (!this.foreign || this.fLoading === date) return;
      this.fLoading = date;
      this.foreign.getDaySymbols(date).then((f) => {
        this.fday = { date: date, rows: f || {} };
        this.render(rows, live, board);
      }, () => { this.fday = { date: date, rows: {} }; });
    }

    _draw(agg) {
      const esc = VST.escapeHtml || ((s) => String(s));
      const F = VST.flow;
      const steps = (VST.config && VST.config.flow && VST.config.flow.steps) || [0.5, 1, 2, 3];
      let wrap = this.body.querySelector('.ov-flow');
      if (!wrap) {
        this.body.innerHTML = '<div class="ov-flow"><div class="ov-flow-map" aria-label="Ô ngành theo giá trị giao dịch"></div>' +
          '<div class="ov-flow-side"></div></div>';
        wrap = this.body.querySelector('.ov-flow');
      }
      const map = wrap.querySelector('.ov-flow-map');
      const W = map.clientWidth || 600, H = map.clientHeight || 220;
      const rects = VST.heatmap.squarify(agg.map((g) => g.value), 0, 0, W, H);
      const px = (n) => Math.round(n * 10) / 10 + 'px';
      map.innerHTML = agg.map(function (g, k) {
        const r = rects[k];
        const show = r.w >= 54 && r.h >= 28;
        return '<div class="mf-tile hm-' + F.bucket(g.pct, steps) + '" data-sec="' + esc(g.sector) + '" title="' + esc(g.sector) + ': ' +
          fmtPct(g.pct) + ' · GTGD ' + fmtTy(g.value) + '" style="left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h) + '">' +
          (show ? '<b class="mf-name">' + esc(g.sector) + '</b><span class="mf-pct">' + fmtPct(g.pct) + '</span>' : '') + '</div>';
      }).join('');

      const withF = agg.filter((g) => g.hasForeign && (g.fBuy || g.fSell));
      const side = wrap.querySelector('.ov-flow-side');
      let html = '';
      if (withF.length) {
        const sorted = withF.slice().sort((a, b) => b.net - a.net);
        const buy = sorted.filter((g) => g.net > 0).slice(0, 3);
        const sell = sorted.filter((g) => g.net < 0).reverse().slice(0, 3);
        const max = Math.max.apply(null, buy.concat(sell).map((g) => Math.abs(g.net)).concat([1]));
        const row = (g) => '<div class="mf-frow"><span class="mf-fname">' + esc(g.sector) + '</span>' +
          '<span class="mf-fbar"><i class="' + (g.net >= 0 ? 'buy' : 'sell') + '" style="' + (g.net >= 0 ? 'left:50%' : 'right:50%') +
          ';width:' + Math.max(1, Math.abs(g.net) / max * 50).toFixed(1) + '%"></i></span>' +
          '<b class="mf-fval ' + (g.net >= 0 ? 'up' : 'down') + '">' + signTy(g.net) + '</b></div>';
        html += '<h3 class="ov-flow-h">Khối ngoại mua ròng</h3>' + (buy.length ? buy.map(row).join('') : '<p class="dim">Không có ngành mua ròng</p>');
        html += '<h3 class="ov-flow-h">Khối ngoại bán ròng</h3>' + (sell.length ? sell.map(row).join('') : '<p class="dim">Không có ngành bán ròng</p>');
      } else {
        html += '<p class="state-msg is-empty">Chưa có số liệu khối ngoại theo ngành.</p>';
      }
      if (this.canOpen) html += '<div class="ov-flow-foot"><button type="button" class="btn btn-sm" data-open>Mở bản đồ dòng tiền</button></div>';
      side.innerHTML = html;
    }
  }

  function fmtPct(p) {
    if (p == null || !isFinite(p)) return '–';
    return ((p > 0 ? '+' : '') + p.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })).replace(/^[+-](?=[0.,]+$)/, '') + '%';
  }
  function fmtTy(v) {
    const t = (v || 0) / 1e9;
    return t.toLocaleString('vi-VN', { maximumFractionDigits: Math.abs(t) < 10 ? 1 : 0 }) + ' tỷ';
  }
  function signTy(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + fmtTy(Math.abs(v)); }

  VST.FlowCard = FlowCard;
})(typeof window !== 'undefined' ? window : globalThis);
