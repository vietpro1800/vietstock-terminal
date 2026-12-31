// Tổng quan một mã trên trang Tổng quan (overview.html): chọn mã ở ô tìm kiếm trong thẻ lời chào → các thẻ bento
// Giá (tham chiếu/trần/sàn, KL so với TB20), Biểu đồ giá dạng đường chọn khoảng thời gian, Hiệu suất (so với VN-Index),
// Dòng tiền trong phiên (mua/bán chủ động, lệnh lớn, siêu lớn từ đầu phiên: lịch sử khớp lệnh hoặc ước tính từ nến phút + lệnh khớp realtime;
// khối ngoại mua/bán cộng dồn trong ngày từ tin SSI),
// Biên độ giá (biểu đồ trong phiên từ nến phút, 1 tháng, 52 tuần), Chỉ số cơ bản (P/E, P/B, EPS, vốn hóa, ROE…), Hội chẩn kỹ thuật (VST.consult), Khối ngoại,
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
  const INDEX_NEWS = { VNINDEX: ['VN-Index', 'VNIndex', 'VN Index'], VN30: ['VN30', 'VN30-Index'], HNX: ['HNX-Index', 'HNXIndex'], UPCOM: ['UPCoM-Index', 'UPCoM Index', 'UPCoM'] }; // báo ghi tên chỉ số khác với mã
  const SIGNAL_WINDOW = 60;            // tín hiệu trong N phiên gần nhất
  const MAX_TRADES = 6;
  const TAPE_OVERSCAN = 20;            // sổ lệnh cuộn ảo: số dòng vẽ thêm trên/dưới vùng nhìn thấy
  const VERDICT_CLASS = { 'MUA': 'buy', 'THEO DÕI': 'watch', 'BÁN': 'sell' };

  class SymbolOverview {
    // opts: { source (VndirectSource), foreign (ForeignSource), turnover (TurnoverSource), fund (FundamentalSource), news (NewsSource),
    //         strategies: [{ id, params }] (chiến lược đang bật ở trang Cảnh báo), cfg: VST.config,
    //         onStatus(kind, text), onError(msg) }
    constructor(opts) {
      this.o = opts;
      this.cfg = opts.cfg;
      this.symbol = null;
      if (VST.journalHolds) VST.journalHolds.onChange(() => { if (this.symbol) this.renderHead(); });
      this.period = '6m';
      this.token = 0;
      this.bars = null;
      this.index = null;      // nến VN-Index cùng độ dài (hiệu suất so với thị trường, chiến lược cần chỉ số)
      this.rt = null;         // tin nhắn realtime gần nhất của mã
      this.trades = [];
      this.lastLoad = 0;
      this.dirty = false;
      this.plot = null;
      this.flowCfg = this.cfg.overview.flow;
      this.flowTrades = [];   // lệnh khớp realtime có mua/bán chủ động của mã trong phiên hôm nay (lưu localStorage, còn khi tải lại trang)
      this.flowDay = null;
      this.flowBase = null;   // nền từ đầu phiên: { kind: 'ticks' | 'bars', day, trades, until } (xem ov.mergeFlow)
      this.ticks = null;      // lịch sử khớp lệnh: null = chưa thử, 'fail', { day, trades, at } (ticksBusy = đang tải)
      this.flowSaved = 0;
      this.intra = undefined; // nến phút phiên gần nhất: undefined = đang tải, null = không có, { day, bars }
      this.intraAt = 0;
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
      this.fCard = new VST.ForeignCard({ body: $('ov-s-foreignbody'), seg: $('ov-s-foreignseg'), ownBtn: $('ov-s-foreignown'), symbol: true }); // js/foreign-card.js
      this.fKept = {}; // lịch sử khối ngoại + tỷ lệ sở hữu của các mã vừa mở (10 phút)
      this._bindNote();
      if ($('ov-s-watch')) {
        $('ov-s-watch').addEventListener('click', () => this.toggleWatch());
        window.addEventListener('storage', (e) => { if (VST.watchStore && e.key === VST.watchStore.KEY) this.renderWatchBtn(); });
        window.addEventListener('vst:watch', () => this.renderWatchBtn());
      }
      this.turn = undefined; // vòng quay vốn hóa: undefined = đang tải, null = không áp dụng, { rows, shares, est, sector, error }
      this.turnCard = new VST.TurnoverCard({ body: $('ov-s-turnbody'), seg: $('ov-s-turnseg'), id: 'symbol', defaultRange: '1y' });
      // Sợ hãi & Tham lam của một mã (js/fear-greed-card.js, chế độ 'symbol'): dùng nến 5 năm đã tải, khung 5 năm / Toàn bộ tải thêm khi bấm.
      this.fgCard = VST.FearGreedCard && $('ov-s-fgbody') ? new VST.FearGreedCard({ body: $('ov-s-fgbody'), note: $('ov-s-fgnote'),
        source: opts.source, mode: 'symbol', indexSymbol: this.cfg.backtest.indexSymbol, indexLive: opts.indexLive }) : null;
      // Dải định giá kiểu Price Bands (js/pe-bands-card.js, chế độ 'symbol'): cổ phiếu và VN-Index; tự tải nến từ 2000 + lịch sử P/E, P/B.
      this.vbCard = VST.PeBandsCard && $('ov-s-vbbody') ? new VST.PeBandsCard({ body: $('ov-s-vbbody'), note: $('ov-s-vbnote'),
        source: opts.source, vals: opts.vals, fiin: opts.fiin, mode: 'symbol', indexSymbol: this.cfg.backtest.indexSymbol }) : null;
      // Mẫu hình kỹ thuật của mã (js/pattern-card.js): dùng nến 5 năm đã tải.
      this.patCard = VST.PatternCard && $('ov-s-patbody') ? new VST.PatternCard({ body: $('ov-s-patbody'), note: $('ov-s-patnote'),
        statKey: 'vst.patterns.v1.stats', scanPage: opts.canScan ? 'patterns.html' : null }) : null;
    }

    // Ghi chú riêng của mã: xem, thêm, sửa ngay trong thẻ đầu (VST.symNotes, chỉ lưu trên máy này).
    _bindNote() {
      const el = $('ov-s-note'), N = VST.symNotes;
      if (!el || !N) return;
      el.addEventListener('click', (e) => {
        const a = e.target.closest('[data-note]');
        if (!a || !this.symbol) return;
        const k = a.dataset.note;
        if (k === 'edit') { this.noteEdit = true; this.renderNote(); const t = el.querySelector('textarea'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
        else if (k === 'cancel') { this.noteEdit = false; this.renderNote(); }
        else if (k === 'save') { N.set(this.symbol, el.querySelector('textarea').value); this.noteEdit = false; this.renderNote(); }
        else if (k === 'del') { N.set(this.symbol, ''); this.noteEdit = false; this.renderNote(); }
      });
      el.addEventListener('keydown', (e) => {
        if (e.target.tagName !== 'TEXTAREA') return;
        if (e.key === 'Escape') { e.preventDefault(); this.noteEdit = false; this.renderNote(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); N.set(this.symbol, e.target.value); this.noteEdit = false; this.renderNote(); }
      });
      N.onChange(() => { if (!this.noteEdit) this.renderNote(); });
      window.addEventListener('storage', (e) => { if (e.key === 'vst.alertlog.v1' && this.symbol) this.renderNotices(); });
    }
    // Nút thêm / bỏ mã khỏi Danh mục theo dõi chung (js/watch-store.js, như Bảng giá, Đồ thị kỹ thuật).
    renderWatchBtn() {
      const b = $('ov-s-watch'), WS = VST.watchStore;
      if (!b) return;
      if (!WS || !this.symbol || !WS.isVn(this.symbol, VST.universe && VST.universe.info)) { b.hidden = true; return; }
      const l = WS.list(), on = l.indexOf(this.symbol) >= 0, full = !on && !WS.hasRoom(l);
      b.hidden = false;
      // Đang theo dõi và biết ngày thêm: kèm % giá đi từ lúc theo dõi (giá nến ngày mới nhất).
      const ref = on && WS.since && WS.sinceRef && this.bars && this.bars.length ? WS.sinceRef(WS.since()[this.symbol], this.bars) : null;
      const last = ref ? this.bars[this.bars.length - 1].close : 0, g = ref ? (last / ref.close - 1) * 100 : 0;
      const gt = ref ? (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '';
      b.textContent = on ? '★ Đang theo dõi' + (ref ? ' · ' + gt : '') : full ? 'Danh mục đã đủ ' + WS.MAX + ' mã' : '+ Theo dõi';
      b.disabled = full;
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? (ref ? 'Theo dõi từ ' + ref.label + ', giá đã đi ' + gt + '. ' : '') + 'Bấm để bỏ ' + this.symbol + ' khỏi Danh mục theo dõi' : 'Thêm ' + this.symbol + ' lên đầu Danh mục theo dõi (Bảng giá, Đồ thị kỹ thuật)';
    }
    toggleWatch() {
      const WS = VST.watchStore, s = this.symbol;
      if (!WS || !s) return;
      const l = WS.list();
      WS.save(l.indexOf(s) >= 0 ? l.filter((x) => x !== s) : WS.addFront(l, [s]).list);
      try { window.dispatchEvent(new CustomEvent('vst:watch')); } catch (e) { /* bỏ qua */ }
      this.renderWatchBtn();
    }
    // Thông báo gần đây của mã (nút chuông ở khung web, localStorage 'vst.alertlog.v1', 3 ngày): tối đa 3 dòng dưới ghi chú.
    renderNotices() {
      const note = $('ov-s-note');
      if (!note) return;
      let el = $('ov-s-notices');
      if (!el) { el = document.createElement('div'); el.id = 'ov-s-notices'; el.className = 'ov-s-notices'; note.after(el); }
      let items = [];
      try { const o = JSON.parse(localStorage.getItem('vst.alertlog.v1')) || {}; items = Array.isArray(o.items) ? o.items : []; } catch (e) { items = []; }
      const mine = items.filter((x) => x && x.sym === this.symbol).slice(0, 3), esc = VST.escapeHtml;
      el.hidden = !mine.length;
      if (!mine.length) { el.innerHTML = ''; return; }
      const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
      const when = (t) => { const d = new Date(t + 7 * 3600000).toISOString(); return (d.slice(0, 10) === today ? '' : d.slice(8, 10) + '/' + d.slice(5, 7) + ' ') + d.slice(11, 16); };
      el.innerHTML = '<b>Thông báo gần đây:</b> ' + mine.map((x) => '<span><time>' + when(x.t) + '</time> ' + esc(String(x.text || '')) + '</span>').join('');
    }
    renderNote() {
      const el = $('ov-s-note'), N = VST.symNotes;
      if (!el) return;
      if (!N || !this.symbol || this.kind() === 'index') { el.hidden = true; return; }
      el.hidden = false;
      const text = N.get(this.symbol), esc = VST.escapeHtml;
      if (this.noteEdit) {
        el.innerHTML = '<label class="sr-only" for="ov-s-note-t">Ghi chú cho ' + esc(this.symbol) + '</label><textarea id="ov-s-note-t" class="input" rows="3" maxlength="' + N.MAX_LEN + '" placeholder="Lý do theo dõi, kế hoạch mua bán, điều cần chờ…">' + esc(text) + '</textarea>' +
          '<div class="ov-s-note-acts"><button type="button" class="btn btn-sm btn-primary" data-note="save">Lưu</button><button type="button" class="btn btn-sm" data-note="cancel">Hủy</button>' +
          (text ? '<button type="button" class="btn btn-sm" data-note="del">Xóa ghi chú</button>' : '') + '<span class="dim">Chỉ lưu trên máy này · Ctrl+Enter để lưu</span></div>';
        return;
      }
      el.innerHTML = text ? '<p class="ov-s-note-text"><b>Ghi chú:</b> ' + esc(text) + ' <button type="button" class="ov-s-note-edit" data-note="edit">Sửa</button></p>'
        : '<button type="button" class="ov-s-note-edit" data-note="edit">+ Thêm ghi chú cho mã này</button>';
    }

    kind(sym) {
      sym = sym || this.symbol;
      if ((this.cfg.priceboard.allIndices || this.cfg.priceboard.indices).some((ix) => ix.symbol === sym)) return 'index';
      if (VST.backtest.isDerivative(sym, this.cfg.derivatives)) return 'deriv';
      return 'stock';
    }

    // Mở mã: xóa thẻ cũ, tải song song nến (mã + VN-Index), khối ngoại, chỉ số cơ bản, tin tức.
    open(symbol) {
      if (this.symbol) this.saveFlow(true);
      this.symbol = symbol;
      const token = ++this.token;
      this.bars = null;
      this.rt = null;
      this.trades = [];
      this.foreign = undefined;
      this.fLong = undefined; // lịch sử khối ngoại từ 2018: undefined = đang tải, 'fail', { rows, days, recs } (ForeignSource.getLong)
      this.fOwn = null;       // tỷ lệ sở hữu từng phiên: null = đang tải, 'fail', [{ date, own, limit }]
      this.fSeries = null;
      this.fCard.tip = null;
      this.fund = undefined;
      this.turn = undefined;
      this.peers = undefined;
      this.flowTrades = [];
      this.tapeList = [];
      this.fl = null;
      this.flowDay = null;
      this.flowTotal = null;
      this.flowBase = null;
      this.ticks = null;
      this.ticksBusy = false;
      this.ticksDay = null;
      this.restoreFlow(symbol);
      this.intra = undefined;
      this.intraAt = 0;
      this.lastLoad = 0;
      const link = encodeURIComponent(symbol);
      $('ov-s-chart-link').href = 'dashboard.html?symbol=' + link;
      $('ov-s-analysis-link').href = 'dashboard.html?symbol=' + link + '&tab=analysis';
      $('ov-s-consult-more').href = 'dashboard.html?symbol=' + link + '&tab=analysis';
      if ($('ov-s-report')) $('ov-s-report').hidden = this.kind(symbol) === 'deriv'; // báo cáo kỹ thuật: cổ phiếu và chỉ số
      if ($('ov-s-motion')) $('ov-s-motion').hidden = this.kind(symbol) !== 'stock' || !this.cfg.overview.motion;
      if ($('ov-s-log')) $('ov-s-log').hidden = this.kind(symbol) === 'index' || !VST.nav;
      if ($('ov-s-alert')) $('ov-s-alert').hidden = this.kind(symbol) !== 'stock' || !/^[A-Z0-9]{3}$/.test(symbol) || !(VST.symMenu && VST.symMenu.openAlert);
      this.noteEdit = false;
      this.renderNote();
      this.renderNotices();
      this.renderWatchBtn();
      this.renderAll();
      if (this.fgCard) this.fgCard.reset(symbol);
      if (this.patCard) this.patCard.reset(symbol);
      if (this.vbCard) this.vbCard.reset(symbol, this.kind(symbol));
      if (this.o.snow) this.o.snow.setSymbol(symbol); // bông tuyết điểm cơ bản (js/snowflake-view.js)
      if (this.o.cw) this.o.cw.open(symbol); // chứng quyền của mã (js/cw-card.js)
      if (this.o.insider) this.o.insider.setSymbol(this.kind(symbol) === 'stock' && /^[A-Z0-9]{3}$/.test(symbol) ? symbol : null); // lãnh đạo, cổ đông lớn mua bán (js/insider-card.js)
      this.newsView.setSymbol(symbol, this.kind() === 'deriv' ? ['phái sinh', 'VN30F', 'hợp đồng tương lai'] : this.kind() === 'index' ? INDEX_NEWS[symbol] || null : null, symbol);
      this.newsView.setVisible(true);
      this.loadBars(token);
      this.loadForeign(token);
      this.loadTurnover(token);
      this.loadFund(token);
      this.loadIntraday(token);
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
      this.renderWatchBtn();
      if (this.patCard) this.patCard.setBars(sym, this.bars);
      if (this.fgCard) this.fgCard.setSeries(sym, this.bars, this.index && this.index.bars, sym === idx);
      if (this.o.snow) this.o.snow.rerender();
      if (!this.peers || this.peers.symbol !== sym) this.loadPeers(token);
    }

    // Doanh nghiệp cùng ngành ICB cấp 2: vốn hóa (số CP ratios.json × giá đóng cửa phiên cuối đã xong), ROE, biên LN gộp…
    async loadPeers(token) {
      const sym = this.symbol;
      const U = VST.universe;
      const sec = U && U.info && U.info[sym] ? U.info[sym].sector : null;
      if (this.kind() !== 'stock' || !sec || !this.o.turnover || !this.o.turnover.snap) { this.peers = null; this.renderPeers(); return; }
      this.peers = { symbol: sym, loading: true, sector: sec };
      this.renderPeers();
      const today = VST.ForeignSource.vnToday();
      const days = (this.bars || []).map((b) => ov.dateKey(b.time)).filter((d) => d < today.date || today.closed);
      const date = days.length ? days[days.length - 1] : null;
      const syms = (U.all || []).filter((s) => U.info[s] && U.info[s].sector === sec);
      try {
        const [all, day] = await Promise.all([
          this.o.fund.getAllRatios(),
          date ? this.o.turnover.snap.getDay(date) : Promise.resolve({ rows: {} }),
        ]);
        if (token !== this.token) return;
        const prices = {};
        Object.keys(day.rows || {}).forEach((s) => { prices[s] = day.rows[s].close; });
        this.peers = Object.assign({ symbol: sym, sector: sec, date: date }, ov.peers(sym, syms, all, prices, this.cfg.overview.peersMax || 8));
      } catch (e) {
        if (token !== this.token) return;
        this.peers = { symbol: sym, sector: sec, error: messageOf(e) };
      }
      this.renderPeers();
    }

    renderPeers() {
      const el = $('ov-s-peersbody');
      if (!el) return;
      const p = this.peers;
      if (p === null) { el.innerHTML = '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai / mã chưa có ngành.</p>'; return; }
      if (!p || p.loading) { el.innerHTML = skeleton(5); return; }
      if (p.error) { el.innerHTML = '<p class="dim">Chưa tải được số liệu cùng ngành: ' + esc(p.error) + '</p>'; return; }
      if (!p.rows.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có số liệu cùng ngành.</p>'; return; }
      const sym = this.symbol;
      const head = '<p class="ov-s-sub dim">' + esc(p.sector) + (p.rank ? ' · ' + esc(sym) + ' đứng thứ ' + p.rank + '/' + p.count + ' theo vốn hóa' : '') + '</p>';
      const cell = (v) => '<td class="num">' + ratioPct(v) + '</td>';
      const de = (v) => '<td class="num">' + (v != null ? num(v, 2) : '–') + '</td>';
      el.innerHTML = head + '<div class="ov-peer-wrap"><table class="ov-peer"><thead><tr><th>Mã</th><th class="num">Vốn hóa</th><th class="num">ROE</th>' +
        '<th class="num">Biên LN gộp</th><th class="num">Nợ/VCSH</th><th class="num">Cổ tức</th></tr></thead><tbody>' +
        p.rows.map((r) => '<tr class="' + (r.symbol === sym ? 'me' : '') + '"><td><a href="overview.html?symbol=' + encodeURIComponent(r.symbol) + '" data-open="' + esc(r.symbol) + '">' + esc(r.symbol) + '</a></td>' +
          '<td class="num">' + (r.mcap != null ? money(r.mcap) : '–') + '</td>' + cell(r.roe) + cell(r.grossMargin) + de(r.debtToEquity) + cell(r.dividendYield) + '</tr>').join('') +
        '<tr class="med"><td>Trung vị ngành</td><td></td>' + cell(p.median.roe) + cell(p.median.grossMargin) + de(p.median.debtToEquity) + cell(p.median.dividendYield) + '</tr>' +
        '</tbody></table></div>';
    }

    async loadForeign(token) {
      if (this.kind() !== 'stock') { this.foreign = null; this.renderForeign(); return; }
      try {
        const r = await this.o.foreign.getHistory(this.symbol, 20);
        if (token !== this.token) return;
        this.foreign = { source: r.source, rows: r.rows, sum: ov.foreign(r.rows), backup: !!r.backup };
        if (r.backup) this.retryForeign(token); // nguồn chính đang nghẽn: số dự phòng thiếu phiên → thử lại sau
      } catch (err) {
        if (token !== this.token) return;
        this.foreign = { error: messageOf(err) };
        this.retryForeign(token);
      }
      this.fSeries = null;
      this.renderForeign();
      if (this.fLong === undefined || this.fLong === 'fail' || this.fOwn === 'fail') this.loadForeignLong(token);
      this.renderFlow(); // ngoài giờ: dòng Khối ngoại lấy số của phiên đã xong
    }

    // Lịch sử từ 30/08/2018 (hoặc ngày lên sàn) cho khung 1 năm, 5 năm, Tất cả, rồi tỷ lệ sở hữu nước ngoài từng phiên. Hai phần độc lập: phần nào lỗi thì chỉ phần đó báo.
    async loadForeignLong(token) {
      const sym = this.symbol, src = this.o.foreign;
      let k = this.fKept[sym];
      if (!k || Date.now() - k.at > 600000) k = this.fKept[sym] = { at: Date.now() };
      try {
        if (!k.long) k.long = await src.getLong(sym);
        if (token !== this.token) return;
        this.fLong = k.long; this.fSeries = null;
        this.renderForeign();
      } catch (e) {
        if (token !== this.token) return;
        this.fLong = 'fail'; this.fOwn = 'fail';
        this.renderForeign();
        this.retryForeign(token);
        return;
      }
      try {
        if (!k.own) k.own = await src.getOwnership(sym, k.long.recs);
        if (token === this.token) this.fOwn = k.own;
      } catch (e) {
        if (token !== this.token) return;
        this.fOwn = 'fail';
        this.retryForeign(token);
      }
      if (token === this.token) this.renderForeign();
    }

    // Thử lại tối đa 3 lần cho mỗi mã, cách nhau 45 giây.
    retryForeign(token) {
      if (this.foreignTry && this.foreignTry.token === token) this.foreignTry.n++;
      else this.foreignTry = { token: token, n: 1 };
      if (this.foreignTry.n > 3) return;
      clearTimeout(this.foreignTry.timer); // hai phần cùng lỗi thì chỉ hẹn một lượt
      this.foreignTry.timer = setTimeout(() => { if (token === this.token) this.loadForeign(token); }, 45000);
    }

    // Nến phút của phiên gần nhất (biểu đồ trong phiên ở thẻ Biên độ giá).
    // Vòng quay vốn hóa của mã: GTGD khớp lệnh 5 năm (TurnoverSource.getSymbol) + số cổ phiếu (ratios.json); TB ngành
    // từ giá cả sàn phiên cuối (TurnoverSource.snap, dùng chung với thẻ Độ rộng). Không lấy được GTGD → ước tính từ nến ngày.
    async loadTurnover(token) {
      if (this.kind() !== 'stock') { this.turn = null; this.renderTurnover(); return; }
      const sym = this.symbol;
      const T = VST.turnover;
      const today = VST.ForeignSource.vnToday();
      const src = this.o.turnover;
      const [rows, ratio, all] = await Promise.all([
        src.getSymbol(sym, T.addDays(today.date, -(T.range('5y').days + 40))).catch((e) => ({ error: messageOf(e) })),
        this.o.fund.getRatios(sym).catch(() => null),
        this.o.fund.getAllRatios().catch(() => null),
      ]);
      if (token !== this.token) return;
      const shares = ratio && ratio.shares > 0 ? ratio.shares : null;
      const turn = { rows: Array.isArray(rows) ? rows.filter((r) => r.date < today.date || today.closed) : null,
        fetchError: rows && rows.error, shares: shares, sector: null };
      this.turn = turn;
      this.renderTurnover();
      if (shares && this.foreign && this.foreign.rows) this.renderForeign(); // thêm tỷ lệ sở hữu NN vào dòng room
      // TB ngành ở phiên cuối có số liệu.
      const daily = this.turnDaily();
      const sec = T.sectorOf(sym, VST.universe);
      if (!daily.length || !sec || !all) return;
      try {
        const last = daily[daily.length - 1].date;
        const day = await src.snap.getDay(last);
        if (token !== this.token) return;
        const sh = {};
        Object.keys(all).forEach((k) => { if (all[k].shares > 0) sh[k] = all[k].shares; });
        const hit = T.sectorRatios(day.rows, sh, VST.universe, 0).find((x) => x.name === sec);
        if (hit) turn.sector = { name: sec, date: last, ratio: hit.ratio, n: hit.n };
      } catch (e) { /* không có TB ngành */ }
      this.renderTurnover();
    }

    // Tỷ lệ theo ngày của mã: GTGD khớp lệnh nếu tải được, không thì KL × giá từ nến ngày 5 năm (ước tính).
    turnDaily() {
      const t = this.turn;
      if (!t || !t.shares) return [];
      if (t.rows && t.rows.length) { t.est = false; return VST.turnover.symbolDaily(t.rows, t.shares); }
      if (!this.bars || !this.bars.length) return [];
      t.est = true;
      const today = VST.ForeignSource.vnToday();
      const rows = this.bars.map((b) => ({ date: ov.dateKey(b.time), close: b.close, value: (b.volume || 0) * b.close * 1000 }))
        .filter((r) => r.date < today.date || today.closed);
      return VST.turnover.symbolDaily(rows, t.shares);
    }

    renderTurnover() {
      const C = VST.TurnoverCard;
      const t = this.turn;
      if (t === null) { $('ov-s-turnbody').innerHTML = '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai.</p>'; return; }
      if (t === undefined) { this.turnCard.set({ loading: true }); return; }
      if (!t.shares) { this.turnCard.set({ error: 'Không có số cổ phiếu lưu hành của mã này để tính vốn hóa.' }); return; }
      const daily = this.turnDaily();
      const waiting = !daily.length && !(t.rows && t.rows.length) && this.bars === null; // chờ nến ngày để ước tính
      let extra = '';
      if (t.sector && daily.length) {
        const last = daily[daily.length - 1];
        const m = last.date === t.sector.date && t.sector.ratio > 0 ? last.ratio / t.sector.ratio : null;
        extra = '<dl class="ov-kv"><div><dt>TB ngành ' + esc(t.sector.name) + '</dt><dd>' + C.pct(t.sector.ratio) + '</dd></div>' +
          (m != null ? '<div><dt>Mã so với TB ngành</dt><dd class="' + (m >= VST.turnover.SPIKE ? 'ov-thot' : '') + '">gấp ' + C.num(m, 2) + ' lần</dd></div>' : '') +
          '</dl>';
      }
      this.turnCard.set({
        loading: waiting, span: 99999, daily: daily, extra: extra,
        error: daily.length ? null : t.fetchError || 'Chưa có dữ liệu giá trị giao dịch của mã này.',
        note: (t.est ? 'Giá trị giao dịch ước tính từ khối lượng × giá vì chưa tải được giá trị khớp lệnh. ' : '') +
          'Vốn hóa = giá điều chỉnh × số cổ phiếu lưu hành hiện tại, các năm cũ có thể lệch nhẹ.',
      });
    }

    async loadIntraday(token) {
      const icfg = this.cfg.overview.intraday;
      const now = Math.floor(Date.now() / 1000);
      this.intraAt = Date.now();
      try {
        const bars = await this.o.source.getHistoryRange(this.symbol, now - icfg.days * 86400, now, icfg.resolution);
        if (token !== this.token) return;
        const last = bars.length ? bars[bars.length - 1] : null;
        const list = last ? ov.sessionBars(bars, last.time) : [];
        this.intra = list.length >= 2 ? { day: ov.dateKey(last.time), bars: list } : null;
      } catch (err) {
        if (token !== this.token) return;
        this.intra = null;
      }
      this.renderRange();
      this.updateFlowBase(token);
    }

    // ---------- Dòng tiền: nền từ đầu phiên ----------

    // Ưu tiên lịch sử khớp từng lệnh (VST.TradeHistorySource, thử 1 lần mỗi mã/phiên); lỗi thì ước tính từ nến phút
    // của phiên (ov.barTrades, đến lệnh khớp realtime đầu tiên). Gọi sau mỗi lần tải nến phút.
    updateFlowBase(token) {
      if (this.kind() !== 'stock' || !this.intra) { this.renderFlow(); return; }
      const day = this.intra.day;
      const bars = this.intra.bars;
      if (this.ticks && this.ticks.day === day) {
        // Nguồn chưa phủ tới đầu phiên → phần trước lệnh đầu tiên ước tính từ nến 1 phút.
        const prev = this.bars && this.bars.length > 1 ? prevClose(this.bars, bars[0].time) : null;
        const filled = ov.fillTicks(this.ticks.trades, bars, prev);
        this.flowBase = { kind: 'ticks', day: day, trades: filled.trades, until: this.ticks.at, from: filled.from };
        // Không nhận được lệnh khớp realtime (mất kết nối SSI) → đọc lại lịch sử khớp lệnh theo chu kỳ nến phút.
        const liveN = this.flowDay === day ? this.flowTrades.filter((t) => t.time > this.ticks.at).length : 0;
        if (!liveN && isFinite(this.ticks.at) && !this.ticksBusy &&
          Date.now() / 1000 - this.ticks.at >= this.cfg.overview.intraday.refreshMs / 1000) this.loadTicks(token, day, bars);
      } else {
        const live = this.flowDay === day && this.flowTrades.length ? this.flowTrades[0].time : Infinity;
        const prev = this.bars && this.bars.length > 1 ? prevClose(this.bars, bars[0].time) : null;
        this.flowBase = { kind: 'bars', day: day, trades: ov.barTrades(bars, prev),
          until: Math.min(live, bars[bars.length - 1].time + 60) };
        if (this.o.trades && !this.ticksBusy && !(this.ticks === 'fail' && this.ticksDay === day)) this.loadTicks(token, day, bars);
      }
      this.renderFlow();
      this.renderRange();
      this.renderBook();
    }

    async loadTicks(token, day, bars) {
      this.ticksBusy = true;
      this.ticksDay = day;
      const at = Math.floor(Date.now() / 1000);
      try {
        // Ngày của lệnh khớp = ngày phiên của nến phút (trước giờ mở cửa API trả phiên trước).
        const trades = await this.o.trades.getDay(this.symbol, bars[bars.length - 1].time);
        if (token !== this.token) return;
        const own = trades.filter((t) => ov.dateKey(t.time) === day);
        if (!own.length) throw new Error('empty');
        this.ticks = { day: day, trades: own, at: ov.dateKey(at) === day ? at : Infinity };
      } catch (err) {
        if (token !== this.token) return;
        // Đã có lịch sử trước đó thì giữ; chưa có thì đánh dấu lỗi (dùng nến phút, không thử lại trong phiên này).
        if (!(this.ticks && this.ticks.day === day)) this.ticks = 'fail';
      } finally {
        if (token === this.token) this.ticksBusy = false;
      }
      if (token !== this.token) return;
      this.updateFlowBase(token);
    }

    // Lệnh khớp dùng cho thẻ Dòng tiền: nền (lịch sử / nến phút) ghép realtime cùng phiên.
    flowList() {
      const today = ov.dateKey(Math.floor(Date.now() / 1000));
      const live = this.flowDay === today ? this.flowTrades : [];
      const base = this.flowBase;
      if (!base) return live.slice();
      if (base.day !== today) return live.length ? live.slice() : base.trades.slice();
      return ov.mergeFlow(base, live);
    }

    // Lưu / khôi phục lệnh khớp realtime trong ngày (localStorage, khóa flow.storeKey): tải lại trang không mất số đã ghi.
    restoreFlow(symbol) {
      const st = readFlowStore(this.flowCfg);
      const today = ov.dateKey(Math.floor(Date.now() / 1000));
      const rec = st && st.day === today && st.symbols && st.symbols[symbol];
      if (!rec || !Array.isArray(rec)) return;
      this.flowDay = today;
      this.flowTrades = rec.filter((t) => t && t.time > 0 && t.price > 0 && t.vol > 0 && (t.side === 'M' || t.side === 'B'))
        .map((t) => ({ time: t.time, price: t.price, vol: t.vol, side: t.side }));
      // flowTotal để trống: tin đầu tiên sau khi mở lại chỉ làm mốc (KL lúc trang đóng không bị dồn vào 1 lệnh).
    }

    saveFlow(force) {
      if (!this.symbol || !this.flowDay || (!force && Date.now() - this.flowSaved < 5000)) return;
      this.flowSaved = Date.now();
      const fc = this.flowCfg;
      let st = readFlowStore(fc);
      if (!st || st.day !== this.flowDay) st = { day: this.flowDay, symbols: {}, order: [] };
      st.order = (st.order || []).filter((s) => s !== this.symbol && st.symbols[s]);
      st.order.unshift(this.symbol);
      st.order.slice(fc.storeSymbols || 8).forEach((s) => { delete st.symbols[s]; });
      st.order = st.order.slice(0, fc.storeSymbols || 8);
      st.symbols[this.symbol] = this.flowTrades.slice(-(fc.storeMax || 4000));
      try { localStorage.setItem(fc.storeKey || 'vst.overview.flow.v1', JSON.stringify(st)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ }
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
      if (this.symbol && this.fgCard) this.fgCard.tick();
      if (!this.symbol || !live || !this.lastLoad || Date.now() - this.lastLoad < refreshMs) return;
      this.lastLoad = Date.now();
      this.loadBars(this.token);
      if (Date.now() - this.intraAt >= this.cfg.overview.intraday.refreshMs) this.loadIntraday(this.token);
    }

    // Tin nhắn realtime của mã đang xem (VST.SsiBoardFeed, trang chuyển vào).
    onQuote(q) {
      if (q.symbol !== this.symbol || !(q.price > 0)) return;
      this.rt = q;
      if (this.fgCard) this.fgCard.setQuote(q);
      if (q.vol > 0) {
        const t = this.trades[0];
        if (!t || t.time !== q.time || t.price !== q.price || t.vol !== q.vol) {
          this.trades.unshift({ time: q.time, price: q.price, vol: q.vol, side: q.side });
          this.trades.length = Math.min(this.trades.length, MAX_TRADES);
        }
      }
      this.addFlow(q);
      if (this.dirty) return;
      this.dirty = true;
      requestAnimationFrame(() => {
        this.dirty = false;
        this.renderHead();
        this.renderPerf();
        this.renderRange();
        this.renderBook();
        this.renderFlow();
        if (this.foreign && this.rt && this.rt.foreign) this.renderForeign();
        if (this.fund) this.renderFund();
        if (this.o.snow) this.o.snow.rerender();
      });
    }

    // Lệnh khớp mới → cộng vào dòng tiền trong phiên (sang ngày mới thì làm lại từ đầu). KL khớp = phần tăng của tổng KL
    // giữa 2 tin (như Radar; tin đầu tiên chỉ làm mốc), không có tổng KL thì dùng KL khớp cuối của tin. Không rõ phía thì bỏ qua.
    addFlow(q) {
      const t = q.time > 0 ? q.time : Math.floor(Date.now() / 1000);
      const day = ov.dateKey(t);
      if (day !== this.flowDay) { this.flowDay = day; this.flowTrades = []; this.flowTotal = null; }
      let traded = 0;
      if (q.totalVol > 0) {
        if (this.flowTotal != null && q.totalVol > this.flowTotal) traded = q.totalVol - this.flowTotal;
        if (this.flowTotal == null || q.totalVol > this.flowTotal) this.flowTotal = q.totalVol;
      } else if (q.vol > 0) {
        traded = q.vol;
      }
      if (!(traded > 0) || (q.side !== 'M' && q.side !== 'B')) return;
      this.flowTrades.push({ time: t, price: q.price, vol: traded, side: q.side });
      // Nền nến phút có hiệu lực đến lệnh khớp realtime đầu tiên.
      if (this.flowBase && this.flowBase.kind === 'bars' && this.flowBase.day === day && this.flowTrades.length === 1) {
        this.flowBase.until = Math.min(this.flowBase.until, t);
      }
      this.saveFlow(false);
    }

    // Số liệu cho báo cáo mã 1 trang (js/symbol-report.js); chờ tối đa vài giây các phần đang tải, phần nào không có thì để trống.
    async reportData() {
      const sym = this.symbol, token = this.token;
      const ready = () => this.bars && this.foreign !== undefined && this.fund !== undefined && (!this.peers || !this.peers.loading) &&
        (!this.vbCard || !this.vbCard.loading) && (!this.o.snow || (this.o.snow.res && this.o.snow.res.forSymbol === sym));
      for (let i = 0; i < 60 && !ready() && token === this.token; i++) await new Promise((r) => setTimeout(r, 200));
      if (token !== this.token) throw new Error('Đã chuyển sang mã khác.');
      if (!this.bars || this.bars.length < 60) throw new Error('Mã ' + sym + ' chưa đủ 60 phiên giao dịch để lập báo cáo.');
      const info = VST.universe && VST.universe.info[sym];
      const q = this.quote(), ix = this.index && this.index.bars;
      const bars = this.bars.slice(), l = bars[bars.length - 1];
      // Giá realtime ghi vào nến cuối để mọi con số trong báo cáo cùng một giá.
      if (this.rt && q.price > 0 && ov.dateKey(l.time) === ov.dateKey(Math.floor(Date.now() / 1000))) {
        bars[bars.length - 1] = Object.assign({}, l, { close: q.price, high: Math.max(l.high, q.price), low: Math.min(l.low, q.price), volume: Math.max(l.volume || 0, this.rt.totalVol || 0) });
      }
      const fRows = this.foreign && this.foreign.rows ? ov.foreignDays(this.foreign.rows, this.bars, this.rt && this.rt.foreign, 20).filter((r) => !r.missing) : null;
      const good = (x) => (x && !x.error ? x : null);
      const vb = this.vbCard && this.vbCard.bars && this.vbCard.funds ? this.vbCard : null;
      const band = (m) => (vb && vb.funds[m] && vb.funds[m].length ? VST.peBands.compute(vb.bars, vb.funds[m], { span: '5Y', metric: m }) : null);
      const snow = this.o.snow && this.o.snow.res && this.o.snow.res.forSymbol === sym && !this.o.snow.res.none ? this.o.snow.res : null;
      const fr = this.fgCard && this.fgCard.res, fg = fr ? VST.fearGreed.at(fr) : null;
      return {
        rs: VST.RsRatingCard ? VST.RsRatingCard.saved(sym) : null, symbol: sym, exchange: info ? info.exchange.toUpperCase().replace('UPCOM', 'UPCoM') : '', industry: info ? info.industry : '', bars: bars, index: ix, quote: q,
        tech: VST.techReport.analyze(bars, { symbol: sym, exchange: info ? info.exchange : 'hose', index: ix, cfg: { chartBars: 180 } }),
        fund: this.fund ? ov.fundamentals(good(this.fund.ratio), good(this.fund.val), q.price) : null,
        snow: snow, ind: snow && snow.ind ? { pe: snow.ind.pe, pb: snow.ind.pb } : null, bands: { pe: band('pe'), pb: band('pb') },
        fg: fg ? { value: fg.value, label: fg.label } : null, foreign: fRows, created: Math.floor(Date.now() / 1000),
      };
    }

    // Số liệu cho bản tin động của mã (js/motion-data.js): chờ tối đa ~10 giây các phần đang tải, phần nào không có thì để trống (cảnh đó bỏ).
    async motionData() {
      const sym = this.symbol, token = this.token, own = () => this.fOwn !== null;
      const ready = () => this.bars && this.index && this.foreign !== undefined && this.fund !== undefined && (!this.peers || !this.peers.loading) && this.fLong !== undefined;
      for (let i = 0; i < 50 && !(ready() && (own() || i > 25)) && token === this.token; i++) await new Promise((r) => setTimeout(r, 200));
      if (token !== this.token) throw new Error('Đã chuyển sang mã khác.');
      if (!this.bars) throw new Error('Giá của ' + sym + ' chưa tải xong. Chờ một chút rồi bấm lại.');
      if (this.bars.length < 5) throw new Error('Mã ' + sym + ' mới có ' + this.bars.length + ' phiên giao dịch, chưa đủ để dựng bản tin.');
      const info = VST.universe && VST.universe.info[sym], q = this.quote(), l = this.bars[this.bars.length - 1], date = ov.dateKey(l.time);
      const t = VST.ForeignSource.vnToday(), good = (x) => (x && !x.error ? x : null), px = (v) => Math.round(v * 1000);
      const lim = info && q && q.prev > 0 ? VST.priceboard.priceLimits(q.prev, info.exchange) : {};
      const own1 = Array.isArray(this.fOwn) && this.fOwn.length ? this.fOwn[this.fOwn.length - 1] : null; // tỷ lệ của phiên nguồn mới nhất, cũ quá 10 ngày thì bỏ
      const fr = this.fgCard && this.fgCard.res, at = (k) => (fr ? VST.fearGreed.at(fr, k) : null), val = (x) => (x ? x.value : null), fg = at(0);
      const med = this.peers && this.peers.median;
      return {
        symbol: sym, name: (VST.companyNames && VST.companyNames.get(sym)) || sym, exchange: info ? info.exchange.toUpperCase().replace('UPCOM', 'UPCoM') : '', sector: info ? info.sector : '',
        bars: this.bars, index: this.index && this.index.bars, quote: q, live: date === t.date && !t.closed, vol: this.rt && date === t.date ? this.rt.totalVol : 0,
        limit: q && lim.ceil && px(q.price) >= px(lim.ceil) ? 'ceil' : q && lim.floor && px(q.price) <= px(lim.floor) ? 'floor' : '',
        foreign: this.foreign && this.foreign.rows && !this.foreign.backup ? ov.foreignDays(this.foreign.rows, this.bars, this.rt && this.rt.foreign, 40) : null, foreignDays: this.fLong && this.fLong.days,
        own: own1 && own1.own != null && Date.parse(date) - Date.parse(own1.date) < 10 * 864e5 ? own1.own : null,
        fund: this.fund && q ? ov.fundamentals(good(this.fund.ratio), good(this.fund.val), q.price) : null, roeMed: med && med.roe != null ? med.roe : null, rs: ((VST.RsRatingCard && VST.RsRatingCard.saved(sym)) || {}).rs || null,
        fg: fg && fg.date === date ? { value: fg.value, label: fg.label, prev: val(at(1)), week: val(at(5)), month: val(at(21)) } : null,
      };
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
      this.renderFlow();
      this.renderChart();
      this.renderPerf();
      this.renderRange();
      this.renderFund();
      this.renderConsult();
      this.renderForeign();
      this.renderTurnover();
      this.renderBook();
      this.renderSignals();
      this.renderPeers();
    }

    // Vị thế đang nắm theo Nhật ký lệnh của máy này (VST.journalHolds): số cổ phiếu, giá vốn, lãi lỗ tạm tính theo giá hiện tại.
    renderHeld(q) {
      const el = $('ov-s-held'), JH = VST.journalHolds, map = JH && JH.get(), p = map && map[this.symbol];
      if (!el) return;
      // Không nắm nhưng đã từng giao dịch mã này: số lệnh đã đóng, số lệnh lãi, tổng lãi lỗ.
      const c = map && JH.closedOf ? JH.closedOf(this.symbol) : null;
      const past = c ? 'Đã đóng ' + c.n + ' lệnh (' + c.win + ' lãi) · ' + (c.pnl > 0 ? '+' : c.pnl < 0 ? '−' : '') + (Math.abs(c.pnl) / 1e6).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' tr' : '';
      el.hidden = !p && !c;
      if (!p) {
        if (c) { el.innerHTML = '<b class="' + (c.pnl > 0 ? 'up' : c.pnl < 0 ? 'down' : 'ref') + '">' + past + '</b>'; el.title = 'Theo Nhật ký lệnh của máy này: các lệnh mua bán đã đóng hết với mã này.'; }
        return;
      }
      const m = q && q.price > 0 ? JH.mark(p, q.price) : null;
      const f = (x, d) => Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
      const sg = (x) => (x > 0 ? '+' : x < 0 ? '−' : '');
      const cl = m ? (m.pnl > 0 ? 'up' : m.pnl < 0 ? 'down' : 'ref') : '';
      el.innerHTML = (p.side < 0 ? 'Đang bán khống ' : 'Đang nắm ') + f(p.qty, 0) + ' CP · vốn ' + f(p.avgFee, 2) +
        (m ? ' · <b class="' + cl + '">' + sg(m.pnl) + f(Math.abs(m.pnl) / 1e6, 2) + ' tr (' + sg(m.pct) + f(Math.abs(m.pct) * 100, 1) + '%)</b>' : '') +
        (m && m.broke ? ' · <b class="down">thủng cắt lỗ</b>' : '');
      el.title = 'Theo Nhật ký lệnh của máy này' + (p.stop ? ', cắt lỗ ' + f(p.stop, 2) : '') + (p.target ? ', chốt lời ' + f(p.target, 2) : '') + '. Lãi lỗ đã trừ phí và thuế nếu bán hết ở giá hiện tại.' + (past ? ' Trước đó: ' + past + '.' : '');
    }

    renderHead() {
      const X = VST.exchanges;
      const sym = this.symbol;
      const kind = this.kind();
      const info = VST.universe && VST.universe.info[sym];
      $('ov-s-sym').textContent = sym;
      const cn = kind === 'stock' && VST.companyNames ? VST.companyNames.get(sym) : null;
      if (kind === 'stock' && !cn && VST.companyNames && !this.namesAsked) {
        this.namesAsked = true; // tên công ty: tải nền một lần, xong vẽ lại tiêu đề
        VST.companyNames.load().then(() => { if (this.symbol === sym && VST.companyNames.get(sym)) this.renderHead(); }).catch(() => {});
      }
      $('ov-s-info').textContent = kind === 'index' ? 'Chỉ số' : kind === 'deriv' ? 'Hợp đồng tương lai VN30'
        : info ? (cn ? cn + ' · ' : '') + info.exchange.toUpperCase() + ' · ' + info.industry : '';
      const moveNote = kind === 'index' ? (X && X.indexNote(sym)) : kind === 'stock' && X ? X.note(sym) : '';
      if (moveNote) $('ov-s-info').textContent += (kind === 'index' ? ', ' : ' · ') + moveNote;
      $('ov-s-live').hidden = !this.rt;
      const rs = kind === 'stock' && VST.RsRatingCard ? VST.RsRatingCard.saved(this.symbol) : null, rsEl = $('ov-s-rs');
      if (rsEl) { rsEl.hidden = !rs; if (rs) rsEl.innerHTML = 'RS <b class="' + (rs.rs >= 80 ? 'up' : rs.rs < 40 ? 'down' : 'ref') + '">' + rs.rs + '</b>'; }
      const q = this.quote();
      this.renderHeld(q);
      const statsEl = $('ov-s-stats');
      this.stats = this.vol = null; // mặt ô giá (js/overview-symbol-tiles.js)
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
        const base = (info && info.exchange) || (this.rt && this.rt.exchange) || 'hose';
        const ex = X ? X.of(sym, base, this.rt ? X.today() : X.dayOf(last.time)) : base; // sàn vào phiên đang hiện giá
        const lim = VST.priceboard.priceLimits(q.prev, ex);
        stats.push(['Trần', num(lim.ceil, 2), 'ceil'], ['Sàn', num(lim.floor, 2), 'floor']);
        stats.lim = lim;
      }
      stats.push(['Mở cửa', num(last.open, 2), dirClass(last.open - q.prev)], ['Cao', num(last.high, 2), dirClass(last.high - q.prev)],
        ['Thấp', num(last.low, 2), dirClass(last.low - q.prev)]);
      this.stats = stats;
      statsEl.innerHTML = stats.map((s) => '<div><dt>' + s[0] + '</dt><dd class="' + s[2] + '">' + s[1] + '</dd></div>').join('');
      const v = this.vol = ov.volume(this.bars, 20, this.rt && this.rt.totalVol);
      const value = kind === 'stock' && v.vol ? v.vol * q.price * 1000 : null;
      $('ov-s-vol').innerHTML = '<div class="ov-s-volrow"><span>Khối lượng <b>' + vol(v.vol) + '</b></span>' +
        (value ? '<span>GT ≈ <b>' + money(value) + '</b></span>' : '') +
        '<span>TB 20 phiên <b>' + vol(v.avg) + '</b></span></div>' +
        (v.ratio != null ? '<div class="ov-meter" role="meter" aria-valuemin="0" aria-valuemax="2" aria-valuenow="' + v.ratio.toFixed(2) +
          '" aria-label="Khối lượng so với trung bình 20 phiên"><i style="width:' + Math.min(100, v.ratio * 50).toFixed(1) + '%"></i></div>' +
          '<p class="ov-s-sub dim">' + num(v.ratio, 2) + '× trung bình 20 phiên' + (this.rt ? ' (KL realtime)' : ' · phiên ' + date(last.time)) +
          volEstText(last.time, v.ratio) + '</p>' : '');
    }

    // ---------- Dòng tiền ----------

    renderFlow() {
      const el = $('ov-s-flowbody');
      if (!this.symbol) return;
      if (this.kind() !== 'stock') {
        el.innerHTML = '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai.</p>';
        return;
      }
      const fc = this.flowCfg;
      const f = ov.flow(this.flowList(), fc);
      const a = f.active;
      this.fl = f; // mặt ô (js/overview-symbol-tiles.js)
      const base = this.flowBase;
      const today = ov.dateKey(Math.floor(Date.now() / 1000));
      const day = base && base.trades.length ? base.day : this.flowDay;
      const label = day && day !== today ? 'Phiên ' + dayLabel(day) : 'Trong phiên';
      f.day = day && day !== today ? day : null;
      let note;
      if (!a.count) note = this.intra === undefined || this.ticksBusy ? 'Đang tải dữ liệu từ đầu phiên…'
        : 'Chưa có lệnh khớp trong phiên (chỉ tính trong giờ giao dịch).';
      else if (base && base.kind === 'ticks' && base.day === day) note = label + ' · từ đầu phiên · ' + num(a.count, 0) + ' lệnh khớp' +
        (base.from ? '; trước ' + hhmm(base.from) + ' ước tính từ nến 1 phút, lệnh lớn/siêu lớn tính từ ' + hhmm(base.from) : '');
      else if (base && base.kind === 'bars' && base.day === day && base.trades.length) {
        const upto = isFinite(base.until) ? hhmm(base.until) : null;
        note = label + ' · từ đầu phiên' + (upto ? '; trước ' + upto + ' ước tính từ nến 1 phút, lệnh lớn/siêu lớn tính từ ' + upto
          : '; ước tính từ nến 1 phút (không tính lệnh lớn/siêu lớn)');
      } else note = label + ' · ' + num(a.count, 0) + ' lệnh khớp từ lúc mở trang';
      const fr = this.dayForeign(day);
      const top = '<div class="ov-flow-top"><div class="ov-flow-legend"><span class="up">Mua chủ động <b>' + share(a.buyPct) + '</b></span>' +
        '<span class="down"><b>' + share(a.buyPct == null ? null : 1 - a.buyPct) + '</b> Bán chủ động</span></div>' + flowBar(a.buyPct, true) +
        '<p class="ov-s-sub dim">' + note + '</p></div>';
      const row = (title, hint, g, empty) => '<div class="ov-flow-row"><div class="ov-flow-h"><span><b>' + title + '</b>' +
          (hint ? ' <small class="dim">' + hint + '</small>' : '') + '</span>' +
          (g && g.buyPct != null ? '<b class="' + dirClass(g.net) + '">' + signedMoney(g.net) + '</b>' : '') + '</div>' +
        flowBar(g && g.buyPct) +
        '<div class="ov-flow-legend"><span class="up">' + (g && g.buyPct != null ? 'Mua ' + share(g.buyPct) : '') + '</span>' +
          '<span class="' + (g && g.buyPct != null ? 'down' : 'dim') + '">' +
          (g && g.buyPct != null ? 'Bán ' + share(1 - g.buyPct) : empty) + '</span></div></div>';
      const bn = (v) => num(v / 1e9, v % 1e9 ? 1 : 0) + ' tỷ';
      el.innerHTML = top +
        row('Lệnh lớn', bn(fc.big) + ' – ' + bn(fc.huge) + '/lệnh', f.big, 'Chưa có lệnh trong phiên') +
        row('Siêu lớn', '≥ ' + bn(fc.huge) + '/lệnh', f.huge, 'Chưa có lệnh trong phiên') +
        foreignRow(fr) + flowSummary(f, fr);
    }

    // Khối ngoại của phiên đang hiện: realtime SSI trước; ngoài giờ thì số đã chốt của đúng phiên đó.
    dayForeign(day) {
      const live = this.rt && this.rt.foreign;
      if (live && (live.buyVal > 0 || live.sellVal > 0)) return live;
      const rows = this.foreign && this.foreign.rows;
      const row = rows && !this.foreign.backup && rows.find((r) => ov.dateKey(r.time) === day);
      return row && (row.buyVal > 0 || row.sellVal > 0) ? row : live;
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
      if (!this.bars.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có dữ liệu.</p>'; return; }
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
        }).join('') + '</tbody></table>' + this.riskHtml(isIndex);
    }

    // Biến động và rủi ro 1 năm (kiểu Simply Wall St): biến động tuần, năm hóa, beta, sụt giảm tối đa, so với VN-Index.
    riskHtml(isIndex) {
      const ixBars = this.index && !isIndex ? this.index.bars : null;
      const memo = this._risk;
      const r = memo && memo.bars === this.bars && memo.ix === ixBars ? memo.r : ov.risk ? ov.risk(this.bars, ixBars) : null;
      this._risk = { bars: this.bars, ix: ixBars, r: r };
      if (!r) return '';
      const v = (x) => (x == null ? '–' : num(x * 100, 1) + '%');
      const vsIx = (x) => (x == null ? '' : ' <span class="dim">(VN-Index ' + v(x) + ')</span>');
      let note = '';
      if (r.weekVol != null && r.idxWeekVol > 0) {
        const k = r.weekVol / r.idxWeekVol;
        note = k >= 1.5 ? 'Giá dao động mạnh hơn hẳn thị trường (gấp ' + num(k, 1) + ' lần biến động tuần của VN-Index).'
          : k <= 0.8 ? 'Giá ổn định hơn thị trường (biến động tuần bằng ' + num(k, 1) + ' lần VN-Index).'
            : 'Mức dao động gần với thị trường.';
      }
      return '<h3 class="ov-sub-h">Biến động và rủi ro (' + r.sessions + ' phiên)</h3>' +
        '<dl class="ov-kv">' +
        '<div><dt>Biến động tuần (độ lệch chuẩn)</dt><dd>' + v(r.weekVol) + vsIx(r.idxWeekVol) + '</dd></div>' +
        '<div><dt>Biến động năm hóa</dt><dd>' + v(r.annVol) + '</dd></div>' +
        (r.beta != null ? '<div><dt>Beta so với VN-Index</dt><dd>' + num(r.beta, 2) + '</dd></div>' : '') +
        '<div><dt>Sụt giảm tối đa từ đỉnh</dt><dd class="down">' + v(r.maxDrawdown) + vsIx(r.idxMaxDrawdown) + '</dd></div>' +
        '</dl>' + (note ? '<p class="dim ov-risk-note">' + note + '</p>' : '');
    }

    renderRange() {
      const el = $('ov-s-rangebody');
      if (!this.bars) { el.innerHTML = skeleton(3); return; }
      if (!this.bars.length) { el.innerHTML = '<p class="state-msg is-empty">Chưa có dữ liệu.</p>'; return; }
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
      el.innerHTML = (this.intra ? this.intradayChart(q) : this.intra === undefined ? '<div class="skeleton ov-sk-intra"></div>'
          : bar('Trong phiên ' + date(last.time), dayLo, dayHi, q.price)) +
        bar('1 tháng (21 phiên)', m.lo, m.hi, q.price) +
        bar('52 tuần (' + y.sessions + ' phiên)', y.lo, y.hi, q.price) +
        '<dl class="ov-kv"><div><dt>Cách đỉnh 52 tuần</dt><dd class="' + dirClass(y.fromHigh) + '">' + pct(y.fromHigh) + '</dd></div>' +
        '<div><dt>Trên đáy 52 tuần</dt><dd class="' + dirClass(y.fromLow) + '">' + pct(y.fromLow) + '</dd></div></dl>';
    }

    // Biểu đồ đường trong phiên (nến phút): trục 9:00–14:45 bỏ giờ nghỉ trưa, đường tham chiếu (TC) đứt nét,
    // chấm lệnh siêu lớn (xanh mua / đỏ bán chủ động) bắt được từ lúc mở trang. Giá realtime nối vào cuối đường.
    intradayChart(q) {
      const W = 600, H = 150, pad = 8;
      const day = this.intra.day;
      const list = this.intra.bars;
      const pts = list.map((b) => [ov.sessionPos(b.time), b.close]);
      const today = this.rt && ov.dateKey(Math.floor(Date.now() / 1000)) === day;
      if (today) pts.push([Math.max(pts[pts.length - 1][0], ov.sessionPos(Math.floor(Date.now() / 1000))), this.rt.price]);
      // Tham chiếu: realtime → giá − thay đổi; không thì đóng cửa phiên trước phiên của nến phút.
      const daily = this.bars || [];
      let ref = today ? this.rt.price - this.rt.change : null;
      if (ref == null) {
        const i = daily.findIndex((b) => ov.dateKey(b.time) === day);
        ref = i > 0 ? daily[i - 1].close : i < 0 && daily.length ? daily[daily.length - 1].close : list[0].open;
      }
      const markers = this.flowList().filter((t) => !t.est && ov.dateKey(t.time) === day && t.price * 1000 * t.vol >= this.flowCfg.huge)
        .slice(-this.flowCfg.markers);
      const vals = pts.map((p) => p[1]).concat([ref], markers.map((t) => t.price));
      let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      if (hi - lo < ref * 0.004) { const m = (hi + lo) / 2; lo = m - ref * 0.002; hi = m + ref * 0.002; }
      const x = (p) => p * W, y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (H - 2 * pad);
      const r2 = (v) => Math.round(v * 100) / 100;
      const line = 'M' + pts.map((p) => r2(x(p[0])) + ',' + r2(y(p[1]))).join('L');
      const lastP = pts[pts.length - 1];
      const chg = lastP[1] - ref;
      const cls = dirClass(chg);
      const closes = list.map((b) => b.close).concat(today ? [this.rt.price] : []);
      const dHi = Math.max.apply(null, list.map((b) => b.high).concat(closes)), dLo = Math.min.apply(null, list.map((b) => b.low).concat(closes));
      const pc = (v, max) => (v / max * 100).toFixed(2) + '%';
      const dots = markers.map((t) => '<i class="ov-intra-dot ' + (t.side === 'M' ? 'up' : 'down') + '" style="left:' +
        pc(x(ov.sessionPos(t.time)), W) + ';top:' + pc(y(t.price), H) + '" title="' + timeOf(t.time).slice(0, 5) + ' ' +
        (t.side === 'M' ? 'mua' : 'bán') + ' chủ động ' + vol(t.vol) + ' cp giá ' + num(t.price, 2) + ' = ' + money(t.price * 1000 * t.vol) + '"></i>').join('');
      const ticks = [['09:00', 0], ['10:30', 90 / 255], ['13:00', 150 / 255], ['14:45', 1]];
      return '<div class="ov-range ov-intra"><div class="ov-range-head ov-intra-head"><span>Trong phiên ' + date(list[0].time) + '</span>' +
          '<span><b class="' + cls + '">' + num(lastP[1], 2) + ' ' + pct(chg / ref) + '</b></span></div>' +
        '<div class="ov-intra-plot ' + cls + '">' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
            '<line class="tc" x1="0" x2="' + W + '" y1="' + r2(y(ref)) + '" y2="' + r2(y(ref)) + '" vector-effect="non-scaling-stroke"/>' +
            '<path class="l" d="' + line + '" vector-effect="non-scaling-stroke"/></svg>' +
          '<span class="ov-intra-tc" style="top:' + pc(y(ref), H) + '">TC</span>' + dots +
          '<i class="ov-intra-now" style="left:' + pc(x(lastP[0]), W) + ';top:' + pc(y(lastP[1]), H) + '"></i>' +
        '</div>' +
        '<div class="ov-intra-axis dim">' + ticks.map((t) => '<span style="left:' + (t[1] * 100).toFixed(2) + '%">' + t[0] + '</span>').join('') + '</div>' +
        '<div class="ov-range-ends"><span class="dim">Thấp <b class="' + dirClass(dLo - ref) + '">' + num(dLo, 2) + '</b></span>' +
          (markers.length ? '<span class="dim">' + markers.length + ' lệnh siêu lớn</span>' : '') +
          '<span class="dim">Cao <b class="' + dirClass(dHi - ref) + '">' + num(dHi, 2) + '</b></span></div></div>';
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
      // Không ghi nguồn dữ liệu; chỉ giải thích dấu * khi có số ước tính.
      el.innerHTML = '<dl class="ov-kv ov-kv-2">' + rows.map((r) => '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>').join('') + '</dl>' +
        (f.epsEstimated || f.bvpsEstimated ? '<p class="ov-s-sub dim">* suy từ giá đóng cửa và P/E, P/B</p>' : '');
    }

    // ---------- Hội chẩn ----------

    renderConsult() {
      const el = $('ov-s-consultbody');
      this.cs = null;
      if (!this.bars) { el.innerHTML = skeleton(4); return; }
      const ccfg = this.cfg.consult;
      const r = this.cs = VST.consult.analyze(this.bars, ccfg, { now: Math.floor(Date.now() / 1000) });
      if (!r) { el.innerHTML = '<p class="dim">Chưa đủ ' + VST.consult.MIN_BARS + ' phiên để phân tích.</p>'; return; }
      const sum = r.cards[r.cards.length - 1];
      el.innerHTML = '<div class="ov-cs-top"><span class="an-verdict ' + VERDICT_CLASS[r.verdict] + '">' + esc(r.verdict) + '</span>' +
        '<b class="an-score lv-' + VST.consult.level(sum.score, ccfg) + '">' + num(sum.score, 2) + '</b></div>' +
        '<p class="ov-s-sub">' + esc(sum.note) + '</p>' +
        '<ul class="ov-cs">' + r.cards.slice(0, -1).map(function (c) {
          const lv = VST.consult.level(c.score, ccfg);
          return '<li title="' + esc(c.note) + '"><span>' + esc(c.label) + '</span><span class="an-bar"><i class="lv-' + lv + '" style="width:' +
            Math.round(c.score * 100) + '%"></i></span><b class="an-score lv-' + lv + '">' + num(c.score, 2) + '</b>' +
            (c.note ? '<small class="ov-cs-note">' + esc(c.note) + '</small>' : '') + '</li>';
        }).join('') + '</ul>';
    }

    // ---------- Khối ngoại ----------

    // Vẽ bằng VST.ForeignCard bản một mã: 20 phiên | 1 năm | 5 năm | Tất cả, cột mua − bán ròng và đường % nước ngoài nắm.
    renderForeign() {
      const f = this.foreign, card = this.fCard;
      $('ov-s-foreignctl').hidden = f === null;
      if (f === null) { card.set({ idle: '<p class="dim">Không áp dụng cho chỉ số / hợp đồng tương lai.</p>' }); return; }
      if (!f) { card.set({ idle: skeleton(3) }); return; }
      const long = this.fLong && this.fLong !== 'fail' ? this.fLong : null, live = this.rt && this.rt.foreign;
      if (!this.fSeries) this.fSeries = foreignSeries(f, long);
      card.set({ days: this.fSeries, long: !!long, loading: this.fLong === undefined, error: f.error || 'Chưa có dữ liệu khối ngoại của mã này.', bars: this.bars,
        live: live ? { all: live } : null, own: this.fOwn, foot: roomLine(this.foreignRoom()),
        note: f.backup && !long ? ' · nguồn chính đang nghẽn, tạm dùng số dự phòng, tự tải lại' : '' });
    }

    // Dòng room dưới biểu đồ: tỷ lệ lấy cùng số với đường %. Nguồn ghi room còn lại bằng 0 mà đường % không nhận là hết room (vd. VCR từ 16/09/2026) thì không hiện.
    foreignRoom() {
      const f = this.foreign;
      if (!f || !f.rows || f.backup) return null;
      const r = ov.foreignRoom(f.rows, this.turn && this.turn.shares), l = this.fOwn;
      if (!r || !Array.isArray(l)) return r;
      const x = l[l.length - 1];
      if (r.left === 0 && (!x || x.date < ov.dateKey(r.time))) return null;
      if (x) { r.own = x.own; r.limit = x.limit; }
      return r;
    }

    // ---------- Sổ lệnh ----------

    // Khung giữ nguyên giữa các lần vẽ (danh sách khớp lệnh cuộn được, không bị nhảy về đầu khi có tin mới).
    renderBook() {
      const el = $('ov-s-bookbody');
      if (this.kind() !== 'stock') { el.innerHTML = '<p class="state-msg is-empty">Không có sổ lệnh cho chỉ số / hợp đồng tương lai.</p>'; return; }
      if (!el.querySelector('.ov-tape')) {
        el.innerHTML = '<div class="ov-book-top"></div><h3 class="ov-sub-h ov-tape-h">Khớp lệnh trong phiên</h3>' +
          '<div class="ov-tape"><table class="ov-book"><thead><tr><th>Giờ</th><th class="num">Giá</th><th class="num">KL</th><th>M/B</th></tr></thead>' +
          '<tbody></tbody></table></div><p class="ov-s-sub dim ov-tape-note"></p>';
        // Cuộn ảo: chỉ vẽ lại các dòng đang nhìn thấy khi cuộn (tối đa 1 lần/khung hình).
        const scroller = el.querySelector('.ov-tape');
        scroller.addEventListener('scroll', () => {
          if (this.tapeFrame) return;
          this.tapeFrame = requestAnimationFrame(() => { this.tapeFrame = 0; this.renderTapeRows(); });
        }, { passive: true });
      }
      const q = this.rt;
      const top = el.querySelector('.ov-book-top');
      const quote = this.quote();
      const ref = q ? q.price - q.change : quote ? quote.prev : null;
      const c = (p) => (p > 0 && ref ? dirClass(p - ref) : '');
      const p = (v) => (v > 0 ? num(v, 2) : '–');
      if (!q) {
        top.innerHTML = '<p class="state-msg is-empty">Chưa có dữ liệu realtime (ngoài giờ giao dịch hoặc đang kết nối bảng giá).</p>';
      } else {
        const rows = [0, 1, 2].map(function (i) {
          const b = q.bids[i] || {}, a = q.asks[i] || {};
          return '<tr><td class="num">' + (b.vol ? vol(b.vol) : '') + '</td><td class="num ' + c(b.price) + '">' + p(b.price) + '</td>' +
            '<td class="num ' + c(a.price) + '">' + p(a.price) + '</td><td class="num">' + (a.vol ? vol(a.vol) : '') + '</td></tr>';
        }).join('');
        top.innerHTML = '<table class="ov-book"><thead><tr><th class="num">KL mua</th><th class="num">Giá mua</th><th class="num">Giá bán</th>' +
          '<th class="num">KL bán</th></tr></thead><tbody>' + rows + '</tbody></table>';
      }
      const all = this.flowList();
      // Toàn bộ khớp lệnh từ đầu phiên, mới nhất trước; chỉ dòng đang nhìn thấy được vẽ (renderTapeRows).
      this.tapeList = all.slice().reverse();
      this.tapeCls = c;
      this.renderTapeRows();
      const base = this.flowBase;
      const est = base && all.some((t) => t.est);
      const estTo = base && base.kind === 'ticks' ? base.from : base && base.until;
      el.querySelector('.ov-tape-note').textContent = !all.length ? ''
        : num(all.length, 0) + (est ? ' dòng từ đầu phiên' : ' lệnh khớp từ đầu phiên') +
          (est && estTo ? ' · trước ' + hhmm(estTo) + ' gộp theo phút (ước tính, chữ nghiêng)' : '');
    }

    // Vẽ phần nhìn thấy của danh sách khớp lệnh (cuộn ảo) + 2 dòng đệm giữ đúng chiều cao cuộn.
    renderTapeRows() {
      const box = document.querySelector('#ov-s-bookbody .ov-tape');
      if (!box) return;
      const body = box.querySelector('tbody');
      const list = this.tapeList || [];
      const c = this.tapeCls || (() => '');
      if (!list.length) {
        body.innerHTML = '<tr><td colspan="4" class="dim">' + (this.intra === undefined || this.ticksBusy ? 'Đang tải…' : 'Chưa có lệnh khớp trong phiên.') + '</td></tr>';
        return;
      }
      const real = body.querySelector('tr:not(.vt-pad)');
      if (real && real.offsetHeight > 0 && !real.querySelector('[colspan]')) this.tapeRowH = real.offsetHeight;
      const w = ov.rowWindow(list.length, box.scrollTop, box.clientHeight, this.tapeRowH || 28, TAPE_OVERSCAN);
      const pad = (h) => '<tr class="vt-pad" aria-hidden="true"><td colspan="4" style="height:' + h + 'px"></td></tr>';
      let html = pad(w.padTop);
      for (let i = w.start; i < w.end; i++) {
        const t = list[i];
        html += '<tr' + (t.est ? ' class="ov-tape-est" title="Gộp cả phút (ước tính từ nến 1 phút)"' : '') + '><td class="dim">' +
          (t.est ? hhmm(t.time) : timeOf(t.time)) + '</td><td class="num ' + c(t.price) + '">' + num(t.price, 2) + '</td>' +
          '<td class="num">' + vol(t.vol) + '</td><td class="' + (t.side === 'M' ? 'up' : t.side === 'B' ? 'down' : 'dim') + '">' +
          (t.side || '') + '</td></tr>';
      }
      body.innerHTML = html + (w.padBottom > 0 ? pad(w.padBottom) : '');
    }

    // ---------- Tín hiệu ----------

    renderSignals() {
      const list = $('ov-s-signals'), note = $('ov-s-signalnote');
      this.sigs = null;
      const strategies = this.o.strategies.filter((s) => !VST.backtest.STRATEGIES[s.id].needsVn30);
      if (!strategies.length) {
        note.textContent = '';
        list.innerHTML = '<li class="ov-empty dim">Chưa bật chiến lược nào ở trang Cảnh báo.</li>';
        return;
      }
      note.textContent = SIGNAL_WINDOW + ' phiên gần nhất · ' + strategies.map((s) => VST.backtest.STRATEGIES[s.id].name).join(', ');
      if (!this.bars) { list.innerHTML = '<li class="ov-sk"><div class="skeleton ov-sk-line"></div></li>'; return; }
      const sigs = this.sigs = this.bars.length > 1 ? VST.signals.find(this.bars, strategies, SIGNAL_WINDOW, { index: this.index && this.index.bars }) : [];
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

  // Thanh mua (xanh) | bán (đỏ); pct null = chưa có dữ liệu (thanh xám).
  // Phiên đang diễn ra: KL ước tính cả phiên so với TB20 (KL đến giờ / phần KL cả phiên thường đã khớp tới giờ này,
  // VST.consult.sessionFraction theo đường VST.VOL_CURVE), để buổi sáng không đọc nhầm "0,3×" là thanh khoản yếu.
  function volEstText(barTime, ratio) {
    if (!(ratio > 0) || !VST.consult || !VST.config.consult) return '';
    const now = Math.floor(Date.now() / 1000);
    const f = VST.consult.sessionFraction(barTime, now, VST.config.consult.scan);
    return f < 1 ? ' · ước tính cả phiên ≈ ' + num(ratio / f, 2) + '×' : '';
  }

  function flowBar(pct, big) {
    const w = pct == null ? null : Math.round(pct * 1000) / 10;
    return '<div class="ov-flow-bar' + (big ? ' lg' : '') + (w == null ? ' none' : '') + '" role="img" aria-label="' +
      (w == null ? 'Chưa có dữ liệu' : 'Mua ' + num(w, 1) + '%, bán ' + num(100 - w, 1) + '%') + '">' +
      (w == null ? '' : '<i style="width:' + w + '%"></i>') + '</div>';
  }
  // Khối ngoại cộng dồn trong ngày (tin SSI, trường 48–51): giá trị mua | bán, ròng.
  // Chuỗi phiên của thẻ Khối ngoại: lịch sử dài (phiên khối ngoại không giao dịch = 0) + 20 phiên của getHistory (có phần lấp từ nguồn dự phòng). Số dự phòng chỉ dùng khi chưa có lịch sử dài.
  function foreignSeries(f, long) {
    const by = {};
    if (long) { long.days.forEach((d) => { by[d] = { time: Date.parse(d + 'T00:00:00Z') / 1000 - 7 * 3600, date: d, buyVal: 0, sellVal: 0, net: 0 }; }); long.rows.forEach((r) => { by[r.date] = r; }); }
    if (!f.backup || !long) (f.rows || []).forEach((r) => { const d = ov.dateKey(r.time); by[d] = Object.assign({ date: d }, r); });
    return Object.keys(by).sort().map((d) => by[d]);
  }
  // Dòng room khối ngoại (ov.foreignRoom) dưới các ô tổng của thẻ Khối ngoại.
  function roomLine(r) {
    if (!r) return '';
    const cp = (v) => v >= 1e9 ? num(v / 1e9, 2) + ' tỷ CP' : v >= 1e6 ? num(v / 1e6, 1) + ' triệu CP' : num(v, 0) + ' CP';
    const full = r.usedPct >= 99.9;
    return '<p class="ov-s-sub ov-room">' + (full ? '<b class="down">Hết room khối ngoại</b>' : 'Room NN còn <b>' + cp(r.left) + '</b> · đã dùng ' + num(r.usedPct, 0) + '%') +
      (r.own != null ? ' · NN nắm ' + num(r.own, 2) + '%' + (r.limit != null ? ' / tối đa ' + num(r.limit, 0) + '%' : '') : '') +
      ' <span class="dim">(phiên ' + date(r.time) + ')</span></p>';
  }

  function foreignRow(fr) {
    const has = fr && (fr.buyVal > 0 || fr.sellVal > 0);
    const p = has ? fr.buyVal / (fr.buyVal + fr.sellVal) : null;
    const net = has ? fr.buyVal - fr.sellVal : null;
    return '<div class="ov-flow-row ov-flow-fr"><div class="ov-flow-h"><span><b>Khối ngoại</b> <small class="dim">cả phiên</small></span>' +
        (has ? '<b class="' + dirClass(net) + '">' + signedMoney(net) + '</b>' : '') + '</div>' +
      flowBar(p) +
      '<div class="ov-flow-legend"><span class="up">' + (has ? 'Mua ' + money(fr.buyVal) : '') + '</span>' +
        '<span class="' + (has ? 'down' : 'dim') + '">' + (has ? 'Bán ' + money(fr.sellVal)
          : fr ? 'Chưa có giao dịch khối ngoại' : 'Chờ dữ liệu realtime') + '</span></div></div>';
  }
  function readFlowStore(fc) {
    try { return JSON.parse(localStorage.getItem((fc && fc.storeKey) || 'vst.overview.flow.v1') || 'null'); } catch (e) { return null; }
  }
  // Giá đóng cửa phiên ngay trước thời điểm t (nến ngày) = tham chiếu cho nến phút đầu phiên.
  function prevClose(bars, t) {
    const key = ov.dateKey(t);
    for (let i = bars.length - 1; i >= 0; i--) if (ov.dateKey(bars[i].time) < key) return bars[i].close;
    return null;
  }
  function hhmm(t) {
    const d = new Date((t + 7 * 3600) * 1000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }
  function dayLabel(key) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key); return m ? m[3] + '/' + m[2] : key; }
  function share(p) { return p == null ? '–' : num(p * 100, 1) + '%'; }
  // Câu tóm tắt: dòng tiền chủ động và tiền lớn (lệnh lớn + siêu lớn) trong phiên đang nghiêng về phía nào.
  function flowSummary(f, fr) {
    const parts = [];
    const big = f.big.buy + f.huge.buy, bigSell = f.big.sell + f.huge.sell;
    if (big + bigSell > 0) {
      const p = big / (big + bigSell);
      parts.push('tiền lớn trong phiên ' + (p >= 0.55 ? 'đang nghiêng về mua' : p <= 0.45 ? 'đang nghiêng về bán' : 'cân bằng mua – bán'));
    }
    const a = f.active;
    if (a.buyPct != null) parts.unshift('dòng tiền chủ động ' + (a.net >= 0 ? 'mua' : 'bán') + ' ròng ' + money(Math.abs(a.net)));
    if (fr && (fr.buyVal > 0 || fr.sellVal > 0)) {
      const n = fr.buyVal - fr.sellVal;
      parts.push('khối ngoại ' + (Math.abs(n) < 1e6 ? 'mua bán cân bằng' : (n > 0 ? 'mua' : 'bán') + ' ròng ' + money(Math.abs(n))));
    }
    if (!parts.length) return '';
    const text = parts.join('; ');
    return '<p class="ov-flow-sum">' + text.charAt(0).toUpperCase() + text.slice(1) + '.</p>';
  }

  function skeleton(n) {
    let s = '';
    for (let i = 0; i < n; i++) s += '<div class="skeleton ov-sk-line"></div>';
    return s;
  }
  function dirClass(v) { return v == null || !isFinite(v) ? '' : v > 1e-9 ? 'up' : v < -1e-9 ? 'down' : 'ref'; }
  function num(v, d) { return v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function signed(v, d) { return v == null ? '–' : ((v > 0 ? '+' : '') + num(v, d)).replace(/^[+-](?=[0.,]+$)/, ''); }
  function pct(r) { return r == null || !isFinite(r) ? '–' : ((r > 0 ? '+' : '') + num(r * 100, 2)).replace(/^[+-](?=[0.,]+$)/, '') + '%'; } // 0,00% không kèm dấu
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
