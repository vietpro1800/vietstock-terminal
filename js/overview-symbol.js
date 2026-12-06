// Tổng quan một mã trên trang Tổng quan (overview.html): chọn mã ở ô tìm kiếm trong thẻ lời chào → các thẻ bento
// Giá (tham chiếu/trần/sàn, KL so với TB20), Biểu đồ giá dạng đường chọn khoảng thời gian, Hiệu suất (so với VN-Index),
// Biên độ giá (ngày, 52 tuần), Chỉ số cơ bản (P/E, P/B, EPS, vốn hóa, ROE…), Hội chẩn kỹ thuật (VST.consult), Khối ngoại,
// Sổ lệnh 3 bước giá + khớp lệnh gần nhất (realtime SSI do trang chuyển vào qua onQuote), Tín hiệu chiến lược, Tin tức.
// Hàm tính thuần ở js/overview.js; mọi lệnh gọi mạng qua các lớp trong js/data.js. Không đụng tới thẻ thị trường.
window.VST = window.VST || {};

(function () {
  const ov = VST.overview;
  const esc = (s) => VST.escapeHtml(s);
  const $ = (id) => document.getElementById(id);
  const HISTORY_DAYS = 365 * 5 + 20;   // đủ cho kỳ 5 năm
  const PLOT_W = 600, PLOT_H = 200, VOL_H = 40;
  const PLOT_PERIODS = [['1m', '1T'], ['3m', '3T'], ['6m', '6T'], ['ytd', 'YTD'], ['1y', '1N'], ['3y', '3N'], ['5y', '5N']];
  const SIGNAL_WINDOW = 60;            // tín hiệu trong N phiên gần nhất
  const MAX_TRADES = 6;
  const VERDICT_CLASS = { 'MUA': 'buy', 'THEO DÕI': 'watch', 'BÁN': 'sell' };

  class SymbolOverview {
    // opts: { source (VndirectSource), foreign (ForeignSource), fund (FundamentalSource), news (NewsSource),
    //         strategies: [{ id, params }] (chiến lược đang bật ở trang Cảnh báo), cfg: VST.config,
    //         onStatus(kind, text), onError(msg) }
    constructor(opts) {
      this.o = opts;
      this.cfg = opts.cfg;
      this.symbol = null;
      this.period = '6m';
      this.token = 0;
      this.bars = null;
      this.index = null;      // nến VN-Index cùng độ dài (hiệu suất so với thị trường, chiến lược cần chỉ số)
      this.rt = null;         // tin nhắn realtime gần nhất của mã
      this.trades = [];
      this.lastLoad = 0;
      this.dirty = false;
      this.plot = null;
      this.newsView = new VST.StockNews($('ov-s-newsbody'), opts.news);
      $('ov-s-periods').innerHTML = PLOT_PERIODS.map((p) =>
        '<button type="button" data-p="' + p[0] + '">' + p[1] + '</button>').join('');
      $('ov-s-periods').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-p]');
        if (!b || b.dataset.p === this.period) return;
        this.period = b.dataset.p;
        this.renderChart();
      });
      this._bindPlot();
    }

    kind(sym) {
      sym = sym || this.symbol;
      if (this.cfg.priceboard.indices.some((ix) => ix.symbol === sym)) return 'index';
      if (VST.backtest.isDerivative(sym, this.cfg.derivatives)) return 'deriv';
      return 'stock';
    }

    // Mở mã: xóa thẻ cũ, tải song song nến (mã + VN-Index), khối ngoại, chỉ số cơ bản, tin tức.
    open(symbol) {
      this.symbol = symbol;
      const token = ++this.token;
      this.bars = null;
      this.rt = null;
      this.trades = [];
      this.foreign = undefined;
      this.fund = undefined;
      this.lastLoad = 0;
      const link = encodeURIComponent(symbol);
      $('ov-s-chart-link').href = 'dashboard.html?symbol=' + link;
      $('ov-s-analysis-link').href = 'dashboard.html?symbol=' + link + '&tab=analysis';
      $('ov-s-consult-more').href = 'dashboard.html?symbol=' + link + '&tab=analysis';
      this.renderAll();
      this.newsView.setSymbol(symbol, this.kind() === 'deriv' ? ['phái sinh', 'VN30F', 'hợp đồng tương lai'] : null, symbol);
      this.newsView.setVisible(true);
      this.loadBars(token);
      this.loadForeign(token);
      this.loadFund(token);
    }

    async loadBars(token) {
      const tf = { label: 'Ngày', resolution: 'D', days: HISTORY_DAYS };
      const sym = this.symbol;
      const idx = this.cfg.backtest.indexSymbol;
      this.o.onStatus('loading', 'Đang tải ' + sym + '…');
      try {
        const [bars, index] = await Promise.all([
          this.o.source.getHistory(sym, tf),
          this.index && Date.now() - this.index.at < 600000 ? Promise.resolve(this.index.bars)
            : this.o.source.getHistory(idx, tf).catch(() => null),
        ]);
        if (token !== this.token) return;
        this.bars = bars;
        if (index) this.index = { at: Date.now(), bars: index };
        this.lastLoad = Date.now();
        this.o.onStatus('ok', sym + ' · cập nhật ' + clock(this.lastLoad));
      } catch (err) {
        if (token !== this.token) return;
        this.bars = [];
        this.o.onError(messageOf(err));
        this.o.onStatus('error', 'Lỗi tải ' + sym);
      }
      this.renderAll();
    }

    async loadForeign(token) {
      if (this.kind() !== 'stock') { this.foreign = null; this.renderForeign(); return; }
      try {
        const r = await this.o.foreign.getHistory(this.symbol, 20);
        if (token !== this.token) return;
        this.foreign = { source: r.source, rows: r.rows, sum: ov.foreign(r.rows) };
      } catch (err) {
        if (token !== this.token) return;
        this.foreign = { error: messageOf(err) };
      }
      this.renderForeign();
    }

    async loadFund(token) {
      if (this.kind() !== 'stock') { this.fund = null; this.renderFund(); return; }
      const sym = this.symbol;
      const [ratio, val] = await Promise.all([
        this.o.fund.getRatios(sym).catch((e) => ({ error: messageOf(e) })),
        this.o.fund.getValuation(sym).catch((e) => ({ error: messageOf(e) })),
      ]);
      if (token !== this.token) return;
      this.fund = { ratio: ratio, val: val };
      this.renderFund();
    }

    // Gọi định kỳ (trang Tổng quan): trong phiên giao dịch làm mới nến mỗi refreshMs.
    tick(live, refreshMs) {
      if (!this.symbol || !live || !this.lastLoad || Date.now() - this.lastLoad < refreshMs) return;
      this.lastLoad = Date.now();
      this.loadBars(this.token);
    }

    // Tin nhắn realtime của mã đang xem (VST.SsiBoardFeed, trang chuyển vào).
    onQuote(q) {
      if (q.symbol !== this.symbol || !(q.price > 0)) return;
      this.rt = q;
      if (q.vol > 0) {
        const t = this.trades[0];
        if (!t || t.time !== q.time || t.price !== q.price || t.vol !== q.vol) {
          this.trades.unshift({ time: q.time, price: q.price, vol: q.vol, side: q.side });
          this.trades.length = Math.min(this.trades.length, MAX_TRADES);
        }
      }
      if (this.dirty) return;
      this.dirty = true;
      requestAnimationFrame(() => {
        this.dirty = false;
        this.renderHead();
        this.renderPerf();
        this.renderRange();
        this.renderBook();
        if (this.fund) this.renderFund();
      });
    }

    // ---------- Giá ----------

    // Giá hiện tại + giá tham chiếu (realtime nếu có, không thì 2 phiên cuối).
    quote() {
      if (!this.bars || !this.bars.length) return null;
      const q = ov.quote(this.bars);
      return ov.withLive(q, this.rt) || null;
    }

    renderAll() {
      this.renderHead();
      this.renderChart();
      this.renderPerf();
      this.renderRange();
      this.renderFund();
      this.renderConsult();
      this.renderForeign();
      this.renderBook();
      this.renderSignals();
    }

    renderHead() {
      const sym = this.symbol;
      const kind = this.kind();
      const info = VST.universe && VST.universe.info[sym];
      $('ov-s-sym').textContent = sym;
      $('ov-s-info').textContent = kind === 'index' ? 'Chỉ số' : kind === 'deriv' ? 'Hợp đồng tương lai VN30'
        : info ? info.exchange.toUpperCase() + ' · ' + info.industry : '';
      $('ov-s-live').hidden = !this.rt;
      const q = this.quote();
      const statsEl = $('ov-s-stats');
      if (!q) {
        $('ov-s-price').textContent = this.bars ? '–' : '…';
        $('ov-s-chg').textContent = '';
        $('ov-s-price').className = 'ov-s-price';
        statsEl.innerHTML = this.bars ? '' : skeleton(2);
        $('ov-s-vol').innerHTML = '';
        return;
      }
      const cls = dirClass(q.chg);
      $('ov-s-price').textContent = num(q.price, 2);
      $('ov-s-price').className = 'ov-s-price ' + cls;
      $('ov-s-chg').className = 'ov-s-chg ' + cls;
      $('ov-s-chg').textContent = signed(q.chg, 2) + ' (' + pct(q.pct) + ')';
      const last = this.bars[this.bars.length - 1];
      const stats = [['Tham chiếu', num(q.prev, 2), 'ref']];
      if (kind === 'stock') {
        const ex = (info && info.exchange) || (this.rt && this.rt.exchange) || 'hose';
        const lim = VST.priceboard.priceLimits(q.prev, ex);
        stats.push(['Trần', num(lim.ceil, 2), 'ceil'], ['Sàn', num(lim.floor, 2), 'floor']);
      }
      stats.push(['Mở cửa', num(last.open, 2), dirClass(last.open - q.prev)], ['Cao', num(last.high, 2), dirClass(last.high - q.prev)],
        ['Thấp', num(last.low, 2), dirClass(last.low - q.prev)]);
      statsEl.innerHTML = stats.map((s) => '<div><dt>' + s[0] + '</dt><dd class="' + s[2] + '">' + s[1] + '</dd></div>').join('');
      const v = ov.volume(this.bars, 20, this.rt && this.rt.totalVol);
      const value = kind === 'stock' && v.vol ? v.vol * q.price * 1000 : null;
      $('ov-s-vol').innerHTML = '<div class="ov-s-volrow"><span>Khối lượng <b>' + vol(v.vol) + '</b></span>' +
        (value ? '<span>GT ≈ <b>' + money(value) + '</b></span>' : '') +
        '<span>TB 20 phiên <b>' + vol(v.avg) + '</b></span></div>' +
        (v.ratio != null ? '<div class="ov-meter" role="meter" aria-valuemin="0" aria-valuemax="2" aria-valuenow="' + v.ratio.toFixed(2) +
          '" aria-label="Khối lượng so với trung bình 20 phiên"><i style="width:' + Math.min(100, v.ratio * 50).toFixed(1) + '%"></i></div>' +
          '<p class="ov-s-sub dim">' + num(v.ratio, 2) + '× trung bình 20 phiên' + (this.rt ? ' (KL realtime)' : ' · phiên ' + date(last.time)) + '</p>' : '');
    }

    // ---------- Biểu đồ đường ----------

    renderChart() {
      document.querySelectorAll('#ov-s-periods button').forEach((b) => {
        b.classList.toggle('active', b.dataset.p === this.period);
        b.setAttribute('aria-pressed', b.dataset.p === this.period);
      });
      const el = $('ov-s-plot');
      if (!this.bars) { el.innerHTML = '<div class="skeleton ov-sk-plot"></div>'; this.plot = null; return; }
      const list = ov.periodBars(this.bars, this.period);
      if (list.length < 2) { el.innerHTML = '<p class="dim">Chưa đủ dữ liệu để vẽ.</p>'; this.plot = null; return; }
      const closes = list.map((b) => b.close);
      let lo = Infinity, hi = -Infinity, loI = 0, hiI = 0;
      closes.forEach((c, i) => { if (c < lo) { lo = c; loI = i; } if (c > hi) { hi = c; hiI = i; } });
      const span = hi - lo || 1, pad = 10;
      const n = list.length;
      const x = (i) => (i / (n - 1)) * PLOT_W;
      const y = (v) => pad + (1 - (v - lo) / span) * (PLOT_H - 2 * pad);
      const r2 = (v) => Math.round(v * 100) / 100;
      const line = 'M' + closes.map((c, i) => r2(x(i)) + ',' + r2(y(c))).join('L');
      const area = line + 'L' + PLOT_W + ',' + PLOT_H + 'L0,' + PLOT_H + 'Z';
      const maxVol = Math.max.apply(null, list.map((b) => b.volume || 0)) || 1;
      const bw = PLOT_W / n;
      const vols = list.map((b, i) => '<rect class="' + (i && b.close < list[i - 1].close ? 'down' : 'up') + '" x="' + r2(i * bw) +
        '" y="' + r2(VOL_H - (b.volume || 0) / maxVol * VOL_H) + '" width="' + r2(Math.max(bw * 0.7, 0.6)) + '" height="' +
        r2((b.volume || 0) / maxVol * VOL_H) + '"/>').join('');
      const chg = closes[n - 1] / closes[0] - 1;
      const cls = dirClass(chg);
      const px = (i) => Math.min(94, Math.max(6, x(i) / PLOT_W * 100)).toFixed(2) + '%'; // nhãn không tràn mép
      const py = (v) => (y(v) / PLOT_H * 100).toFixed(2) + '%';
      const label = PLOT_PERIODS.find((p) => p[0] === this.period);
      const per = ov.PERIODS.find((p) => p.key === this.period);
      this.plot = { list: list, x: x, y: y };
      el.innerHTML =
        '<p class="ov-plot-sum"><span class="' + cls + '">' + (per ? per.label : label[1]) + ': <b>' + pct(chg) + '</b></span>' +
          '<span class="dim">Cao ' + num(hi, 2) + ' · Thấp ' + num(lo, 2) + '</span></p>' +
        '<div class="ov-plot ' + cls + '">' +
          '<svg class="ov-plot-svg" viewBox="0 0 ' + PLOT_W + ' ' + PLOT_H + '" preserveAspectRatio="none" aria-hidden="true">' +
            '<line class="base" x1="0" x2="' + PLOT_W + '" y1="' + r2(y(closes[0])) + '" y2="' + r2(y(closes[0])) + '" vector-effect="non-scaling-stroke"/>' +
            '<path class="a" d="' + area + '"/><path class="l" d="' + line + '" vector-effect="non-scaling-stroke"/></svg>' +
          '<span class="ov-plot-mark hi" style="left:' + px(hiI) + ';top:' + py(hi) + '">' + num(hi, 2) + '</span>' +
          '<span class="ov-plot-mark lo" style="left:' + px(loI) + ';top:' + py(lo) + '">' + num(lo, 2) + '</span>' +
          '<span class="ov-plot-last" style="top:' + py(closes[n - 1]) + '">' + num(closes[n - 1], 2) + '</span>' +
          '<i class="ov-plot-cursor" hidden></i><i class="ov-plot-dot" hidden></i><div class="ov-plot-tip" hidden></div>' +
        '</div>' +
        '<svg class="ov-plot-vol" viewBox="0 0 ' + PLOT_W + ' ' + VOL_H + '" preserveAspectRatio="none" aria-hidden="true">' + vols + '</svg>' +
        '<div class="ov-plot-axis dim"><span>' + date(list[0].time, true) + '</span><span>' + date(list[n >> 1].time, true) +
          '</span><span>' + date(list[n - 1].time, true) + '</span></div>';
    }

    // Di chuột / chạm trên biểu đồ: đường dọc + chấm + ngày, giá, % so với đầu kỳ.
    _bindPlot() {
      const el = $('ov-s-plot');
      const move = (e) => {
        const p = this.plot;
        const box = el.querySelector('.ov-plot');
        if (!p || !box) return;
        const rect = box.getBoundingClientRect();
        const rel = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        const i = Math.round(rel * (p.list.length - 1));
        const b = p.list[i];
        const left = (p.x(i) / PLOT_W * 100) + '%', top = (p.y(b.close) / PLOT_H * 100) + '%';
        const cur = box.querySelector('.ov-plot-cursor'), dot = box.querySelector('.ov-plot-dot'), tip = box.querySelector('.ov-plot-tip');
        cur.hidden = dot.hidden = tip.hidden = false;
        cur.style.left = left; dot.style.left = left; dot.style.top = top;
        const c = b.close / p.list[0].close - 1;
        tip.innerHTML = '<b>' + date(b.time, true) + '</b> ' + num(b.close, 2) + ' <span class="' + dirClass(c) + '">' + pct(c) + '</span>' +
          '<br><span class="dim">KL ' + vol(b.volume) + '</span>';
        tip.classList.toggle('left', rel > 0.6);
        tip.style.left = left;
      };
      const leave = () => {
        el.querySelectorAll('.ov-plot-cursor, .ov-plot-dot, .ov-plot-tip').forEach((n) => { n.hidden = true; });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerdown', move);
      el.addEventListener('pointerleave', leave);
    }

    // ---------- Hiệu suất, biên độ ----------

    renderPerf() {
      const el = $('ov-s-perfbody');
      if (!this.bars) { el.innerHTML = skeleton(4); return; }
      if (!this.bars.length) { el.innerHTML = '<p class="dim">Chưa có dữ liệu.</p>'; return; }
      const q = this.quote();
      const mine = ov.perf(this.bars, q && q.price);
      const isIndex = this.symbol === this.cfg.backtest.indexSymbol;
      const ix = this.index && !isIndex ? ov.perf(this.index.bars) : null;
      const max = Math.max.apply(null, mine.map((p) => Math.abs(p.pct || 0)).concat([0.0001]));
      el.innerHTML = '<table class="ov-perf"><thead><tr><th>Kỳ</th><th class="num">' + esc(this.symbol) + '</th><th></th>' +
        (ix ? '<th class="num">VN-Index</th>' : '') + '</tr></thead><tbody>' +
        mine.map(function (p, k) {
          const w = p.pct == null ? 0 : Math.abs(p.pct) / max * 100;
          const rel = ix && p.pct != null && ix[k].pct != null ? p.pct - ix[k].pct : null;
          return '<tr><td>' + esc(p.label) + '</td><td class="num ' + dirClass(p.pct) + '">' + pct(p.pct) + '</td>' +
            '<td class="ov-perf-bar"><i class="' + (p.pct < 0 ? 'down' : 'up') + '" style="width:' + w.toFixed(1) + '%"></i></td>' +
            (ix ? '<td class="num dim" title="' + (rel == null ? '' : 'Chênh lệch ' + pct(rel)) + '">' + pct(ix[k].pct) + '</td>' : '') + '</tr>';
        }).join('') + '</tbody></table>';
    }

    renderRange() {
      const el = $('ov-s-rangebody');
      if (!this.bars) { el.innerHTML = skeleton(3); return; }
      if (!this.bars.length) { el.innerHTML = '<p class="dim">Chưa có dữ liệu.</p>'; return; }
      const q = this.quote();
      const last = this.bars[this.bars.length - 1];
      const dayLo = Math.min(last.low, q.price), dayHi = Math.max(last.high, q.price);
      const y = ov.range52(this.bars, q.price, 250);
      const m = ov.range52(this.bars, q.price, 21);
      const bar = (title, lo, hi, price) => {
        const pos = hi > lo ? (price - lo) / (hi - lo) * 100 : 50;
        return '<div class="ov-range"><div class="ov-range-head"><span>' + title + '</span></div>' +
          '<div class="ov-range-track"><i style="left:' + pos.toFixed(1) + '%"></i></div>' +
          '<div class="ov-range-ends"><span class="down">' + num(lo, 2) + '</span><span class="up">' + num(hi, 2) + '</span></div></div>';
      };
      el.innerHTML = bar('Trong phiên ' + date(last.time), dayLo, dayHi, q.price) +
        bar('1 tháng (21 phiên)', m.lo, m.hi, q.price) +
        bar('52 tuần (' + y.sessions + ' phiên)', y.lo, y.hi, q.price) +
        '<dl class="ov-kv"><div><dt>Cách đỉnh 52 tuần</dt><dd class="' + dirClass(y.fromHigh) + '">' + pct(y.fromHigh) + '</dd></div>' +
        '<div><dt>Trên đáy 52 tuần</dt><dd class="' + dirClass(y.fromLow) + '">' + pct(y.fromLow) + '</dd></div></dl>';
    }

    // ---------- Chỉ số cơ bản ----------

    renderFund() {
      const el = $('ov-s-fundbody');
      if (this.fund === null) { el.innerHTML = '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai.</p>'; return; }
      if (!this.fund) { el.innerHTML = skeleton(4); return; }
      const ratio = this.fund.ratio && !this.fund.ratio.error ? this.fund.ratio : null;
      const val = this.fund.val && !this.fund.val.error ? this.fund.val : null;
      const q = this.quote();
      const f = ov.fundamentals(ratio, val, q && q.price);
      const rows = [
        ['P/E', f.pe != null ? num(f.pe, 2) : '–'],
        ['P/B', f.pb != null ? num(f.pb, 2) : '–'],
        ['EPS 4 quý' + (f.epsEstimated ? ' *' : ''), f.eps != null ? num(Math.round(f.eps), 0) + ' đ' : '–'],
        ['Giá trị sổ sách/CP' + (f.bvpsEstimated ? ' *' : ''), f.bvps != null ? num(Math.round(f.bvps), 0) + ' đ' : '–'],
        ['Vốn hóa', f.mcap != null ? money(f.mcap) : '–'],
        ['KL cổ phiếu', f.shares != null ? vol(f.shares) : '–'],
        ['ROE', ratioPct(f.roe)], ['ROA', ratioPct(f.roa)],
        ['Biên LN gộp', ratioPct(f.grossMargin)], ['Biên EBIT', ratioPct(f.ebitMargin)],
        ['Nợ / VCSH', f.debtToEquity != null ? num(f.debtToEquity, 2) + ' lần' : '–'],
        ['Tỷ suất cổ tức', ratioPct(f.dividendYield)],
      ];
      const notes = [];
      if (val) notes.push('P/E, P/B: ' + esc(val.source) + (val.date ? ' (' + esc(fmtIsoDate(val.date)) + ')' : ''));
      else notes.push('Chưa lấy được P/E, P/B' + (this.fund.val && this.fund.val.error ? ' — ' + esc(this.fund.val.error) : '') + '.');
      if (ratio) notes.push('Tỷ số tài chính quý ' + esc(ratio.period) + ' (vnstock-js)');
      else notes.push(this.fund.ratio && this.fund.ratio.error ? esc(this.fund.ratio.error) : 'Chưa có tỷ số tài chính của mã này.');
      if (f.epsEstimated || f.bvpsEstimated) notes.push('* suy từ giá đóng cửa và P/E, P/B');
      el.innerHTML = '<dl class="ov-kv ov-kv-2">' + rows.map((r) => '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>').join('') + '</dl>' +
        '<p class="ov-s-sub dim">' + notes.join(' · ') + '</p>';
    }

    // ---------- Hội chẩn ----------

    renderConsult() {
      const el = $('ov-s-consultbody');
      if (!this.bars) { el.innerHTML = skeleton(4); return; }
      const ccfg = this.cfg.consult;
      const r = VST.consult.analyze(this.bars, ccfg, { now: Math.floor(Date.now() / 1000) });
      if (!r) { el.innerHTML = '<p class="dim">Chưa đủ ' + VST.consult.MIN_BARS + ' phiên để phân tích.</p>'; return; }
      const sum = r.cards[r.cards.length - 1];
      el.innerHTML = '<div class="ov-cs-top"><span class="an-verdict ' + VERDICT_CLASS[r.verdict] + '">' + esc(r.verdict) + '</span>' +
        '<b class="an-score lv-' + VST.consult.level(sum.score, ccfg) + '">' + num(sum.score, 2) + '</b></div>' +
        '<p class="ov-s-sub">' + esc(sum.note) + '</p>' +
        '<ul class="ov-cs">' + r.cards.slice(0, -1).map(function (c) {
          const lv = VST.consult.level(c.score, ccfg);
          return '<li title="' + esc(c.note) + '"><span>' + esc(c.label) + '</span><span class="an-bar"><i class="lv-' + lv + '" style="width:' +
            Math.round(c.score * 100) + '%"></i></span><b class="an-score lv-' + lv + '">' + num(c.score, 2) + '</b></li>';
        }).join('') + '</ul>';
    }

    // ---------- Khối ngoại ----------

    renderForeign() {
      const el = $('ov-s-foreignbody');
      if (this.foreign === null) { el.innerHTML = '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai.</p>'; return; }
      if (!this.foreign) { el.innerHTML = skeleton(3); return; }
      if (this.foreign.error || !this.foreign.sum) {
        el.innerHTML = '<p class="dim">' + esc(this.foreign.error || 'Chưa có dữ liệu khối ngoại của mã này.') + '</p>';
        return;
      }
      const s = this.foreign.sum;
      const rows = this.foreign.rows.filter((r) => r.net != null);
      const max = Math.max.apply(null, rows.map((r) => Math.abs(r.net)).concat([1]));
      const w = 100 / rows.length;
      const bars = rows.map(function (r, i) {
        const h = Math.abs(r.net) / max * 50;
        return '<rect class="' + (r.net >= 0 ? 'up' : 'down') + '" x="' + (i * w + w * 0.15).toFixed(2) + '" width="' + (w * 0.7).toFixed(2) +
          '" y="' + (r.net >= 0 ? 50 - h : 50).toFixed(2) + '" height="' + Math.max(h, 0.5).toFixed(2) + '"><title>' + date(r.time) + ': ' +
          signedMoney(r.net) + '</title></rect>';
      }).join('');
      const streak = s.streak > 1 ? 'Mua ròng ' + s.streak + ' phiên liên tiếp' : s.streak < -1 ? 'Bán ròng ' + (-s.streak) + ' phiên liên tiếp' : '';
      el.innerHTML = '<dl class="ov-kv">' +
        '<div><dt>Phiên ' + date(s.last.time) + '</dt><dd class="' + dirClass(s.last.net) + '">' + signedMoney(s.last.net) + '</dd></div>' +
        '<div><dt>5 phiên</dt><dd class="' + dirClass(s.sum5) + '">' + signedMoney(s.sum5) + '</dd></div>' +
        '<div><dt>' + s.sessions + ' phiên</dt><dd class="' + dirClass(s.sum20) + '">' + signedMoney(s.sum20) + '</dd></div></dl>' +
        '<svg class="ov-fbars" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Giá trị mua bán ròng của khối ngoại ' +
          s.sessions + ' phiên gần nhất"><line x1="0" x2="100" y1="50" y2="50" vector-effect="non-scaling-stroke"/>' + bars + '</svg>' +
        '<p class="ov-s-sub dim">' + (streak ? esc(streak) + ' · ' : '') + 'Giá trị ròng (mua − bán) · nguồn ' + esc(this.foreign.source) + '</p>';
    }

    // ---------- Sổ lệnh ----------

    renderBook() {
      const el = $('ov-s-bookbody');
      if (this.kind() !== 'stock') { el.innerHTML = '<p class="dim">Không có sổ lệnh cho chỉ số / hợp đồng tương lai.</p>'; return; }
      const q = this.rt;
      if (!q) {
        el.innerHTML = '<p class="dim">Chưa có dữ liệu realtime (ngoài giờ giao dịch hoặc đang kết nối bảng giá).</p>';
        return;
      }
      const ref = q.price - q.change;
      const c = (p) => (p > 0 ? dirClass(p - ref) : '');
      const p = (v) => (v > 0 ? num(v, 2) : '–');
      const rows = [0, 1, 2].map(function (i) {
        const b = q.bids[i] || {}, a = q.asks[i] || {};
        return '<tr><td class="num">' + (b.vol ? vol(b.vol) : '') + '</td><td class="num ' + c(b.price) + '">' + p(b.price) + '</td>' +
          '<td class="num ' + c(a.price) + '">' + p(a.price) + '</td><td class="num">' + (a.vol ? vol(a.vol) : '') + '</td></tr>';
      }).join('');
      el.innerHTML = '<table class="ov-book"><thead><tr><th class="num">KL mua</th><th class="num">Giá mua</th><th class="num">Giá bán</th>' +
        '<th class="num">KL bán</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<h3 class="ov-sub-h">Khớp lệnh gần nhất</h3>' +
        (this.trades.length ? '<table class="ov-book"><tbody>' + this.trades.map((t) =>
          '<tr><td class="dim">' + timeOf(t.time) + '</td><td class="num ' + c(t.price) + '">' + num(t.price, 2) + '</td>' +
          '<td class="num">' + vol(t.vol) + '</td><td class="' + (t.side === 'M' ? 'up' : t.side === 'B' ? 'down' : 'dim') + '">' +
          (t.side || '') + '</td></tr>').join('') + '</tbody></table>'
          : '<p class="dim ov-s-sub">Chưa có lệnh khớp mới kể từ khi mở trang.</p>');
    }

    // ---------- Tín hiệu ----------

    renderSignals() {
      const list = $('ov-s-signals'), note = $('ov-s-signalnote');
      const strategies = this.o.strategies.filter((s) => !VST.backtest.STRATEGIES[s.id].needsVn30);
      if (!strategies.length) {
        note.textContent = '';
        list.innerHTML = '<li class="ov-empty dim">Chưa bật chiến lược nào ở trang Cảnh báo.</li>';
        return;
      }
      note.textContent = SIGNAL_WINDOW + ' phiên gần nhất · ' + strategies.map((s) => VST.backtest.STRATEGIES[s.id].name).join(', ');
      if (!this.bars) { list.innerHTML = '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>'; return; }
      const sigs = this.bars.length > 1 ? VST.signals.find(this.bars, strategies, SIGNAL_WINDOW, { index: this.index && this.index.bars }) : [];
      const q = this.quote();
      list.innerHTML = sigs.length ? sigs.slice(0, 8).map((sig) => {
        const st = VST.backtest.STRATEGIES[sig.strategy];
        const buy = sig.side === 'buy';
        const ev = VST.signals.evaluate(sig, this.bars, q && q.price);
        return '<li><div class="ov-row">' +
          '<span class="ov-badge ' + (buy ? 'buy' : 'sell') + '">' + (buy ? 'Mua' : 'Bán') + '</span>' +
          '<span class="ov-sig-name">' + esc(st ? st.name : sig.strategy) + '</span>' +
          '<span class="ov-sig-date dim">' + date(sig.time) + '</span>' +
          '<span class="ov-pct ' + dirClass(ev.pnl) + '" title="Lãi/lỗ nếu làm theo tín hiệu">' + pct(ev.pnl) + '</span></div></li>';
      }).join('') : '<li class="ov-empty dim">Không có tín hiệu trong ' + SIGNAL_WINDOW + ' phiên gần nhất.</li>';
    }
  }

  // ---------- Tiện ích ----------

  function skeleton(n) {
    let s = '';
    for (let i = 0; i < n; i++) s += '<div class="skeleton ov-sk-line"></div>';
    return s;
  }
  function dirClass(v) { return v == null || !isFinite(v) ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref'; }
  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function signed(v, d) { return v == null ? '–' : (v > 0 ? '+' : '') + num(v, d); }
  function pct(r) { return r == null || !isFinite(r) ? '–' : (r > 0 ? '+' : '') + num(r * 100, 2) + '%'; }
  function ratioPct(r) { return r == null ? '–' : num(r * 100, 1) + '%'; }
  // Khối lượng: 1,23 tr / 45,6 N.
  function vol(v) {
    if (v == null || !isFinite(v)) return '–';
    if (v >= 1e9) return num(v / 1e9, 2) + ' tỷ';
    if (v >= 1e6) return num(v / 1e6, 2) + ' tr';
    if (v >= 1e4) return num(v / 1e3, 1) + ' N';
    return num(v, 0);
  }
  // Giá trị theo đồng: 1.234 tỷ / 12,3 nghìn tỷ.
  function money(v) {
    if (v == null || !isFinite(v)) return '–';
    const a = Math.abs(v);
    if (a >= 1e12) return num(v / 1e12, 2) + ' nghìn tỷ';
    if (a >= 1e9) return num(v / 1e9, a >= 1e11 ? 0 : 1) + ' tỷ';
    if (a >= 1e6) return num(v / 1e6, 0) + ' triệu';
    return num(v, 0) + ' đ';
  }
  function signedMoney(v) { return (v > 0 ? '+' : '') + money(v); }
  function date(t, year) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (year ? '/' + String(d.getUTCFullYear()).slice(2) : '');
  }
  function fmtIsoDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : s;
  }
  function timeOf(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
  }
  function clock(ms) { return timeOf(ms / 1000).slice(0, 5); }
  function messageOf(err) {
    return err && err.name === 'DataError' ? err.message : 'Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.';
  }

  VST.SymbolOverview = SymbolOverview;
})();
