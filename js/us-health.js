// Bốn thẻ sức khỏe thị trường Mỹ ở Tổng quan Chứng khoán Mỹ (us.html): Nhiệt kế, Nhịp thị trường, Độ rộng nâng cao, Sức mạnh giá RS.
// Dùng chung thẻ và hàm tính với trang Tổng quan Việt Nam (market-health, market-timing, breadth-adv, rs-rating), chỉ đổi thị trường.
// Nhịp thị trường: nến S&P 500 10 năm (1 lệnh, khi cuộn tới). Ba thẻ còn lại cần giá đóng cửa của mọi mã S&P 500 và Nasdaq 100 (VST.UsCloseSource):
// lần đầu người dùng bấm nút mới tải (~540 mã), sau đó có kho lưu trong trình duyệt nên tự hiện.
// new VST.UsHealth({ src: UsSource, el: { mhl, mhlNote, mtm, mtmNote, bav, bavNote, rsr, rsrNote }, values: () => { MÃ: GTGD USD }, onOpen(mã) }); .tick(); .refreshValues()
window.VST = window.VST || {};

(function () {
  const M = () => VST.usMarket;
  const GROUPS = [['all', 'Tất cả', 'S&amp;P 500 và Nasdaq 100'], ['sp500', 'S&amp;P 500'], ['ndx', 'Nasdaq 100']];
  const dayKey = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);

  // Phiên (ngày New York) đã đóng cửa chưa; giá chậm 15 phút nên tính từ 16:15.
  function isClosed(date, now) {
    const p = M().nyParts(now == null ? Date.now() : now);
    return date < p.date || (date === p.date && p.h * 60 + p.mi >= 975);
  }
  // Danh sách mã + nhóm từ VST.usUniverse: [{ symbol, ex: 'sp500 ndx' }].
  function members() {
    return ((VST.usUniverse && VST.usUniverse.stocks) || []).map((r) => ({ symbol: r[0], ex: ((r[4] & 1 ? 'sp500 ' : '') + (r[4] & 2 ? 'ndx' : '')).trim() })).filter((x) => x.ex);
  }

  class UsHealth {
    constructor(o) {
      this.o = o;
      const e = o.el, show = (s) => (VST.assets && VST.assets.display ? VST.assets.display(s) : s);
      this.closes = o.closes || new VST.UsCloseSource({ src: o.src });
      this.store = null;
      const secs = {}, info = {};
      ((VST.usUniverse && VST.usUniverse.sectors) || []).forEach((s) => { secs[s.id] = s.name; });
      ((VST.usUniverse && VST.usUniverse.stocks) || []).forEach((r) => { info[r[0]] = { sector: secs[r[3]] || '' }; });
      this.mhl = new VST.MarketHealthCard({ body: e.mhl, note: e.mhlNote, index: 'S&P 500', target: { trend: 'usp-mtm', timing: 'usp-mtm', breadth: 'usp-bav', push: 'usp-bav', highs: 'usp-bav' },
        collect: () => (this.bav.cnt && this.mtm.bars ? { index: this.mtm.bars, series: VST.breadthAdv.series(this.bav.cnt, 'all', { hl: 250 }), timing: this.mtm.res } : null) });
      this.bav = new VST.BreadthAdvCard({ body: e.bav, note: e.bavNote, source: o.src, onData: () => this.mhl.update(),
        market: { groups: GROUPS, index: { all: ['SPX', 'S&P 500'], sp500: ['SPX', 'S&P 500'], ndx: ['NDXUS', 'Nasdaq 100'] }, prefKey: 'vst.us.badv.v1' } });
      this.rsr = new VST.RsRatingCard({ body: e.rsr, note: e.rsrNote, values: o.values, onOpen: o.onOpen,
        index: () => (this.mtm.bars || []).map((b) => ({ date: dayKey(b.time), close: b.close })),
        market: { exs: GROUPS, mins: [[0, 'Mọi thanh khoản'], [1e8, 'GTGD từ 100 triệu $'], [5e8, 'GTGD từ 500 triệu $'], [2e9, 'GTGD từ 2 tỷ $']], min: 0, index: 'S&P 500', info: info, show: show,
          page: (s) => 'us.html?symbol=' + encodeURIComponent(show(s)), where: 'thuộc S&amp;P 500 và Nasdaq 100', prefKey: 'vst.us.rsr.v1', saveKey: 'vst.us.rs.v1', file: 'xep-hang-rs-my-',
          csv: { price: 'Giá (USD)', value: 'GTGD (triệu USD)', per: 1e6, show: show } } });
      this.mtm = new VST.MarketTimingCard({ body: e.mtm, note: e.mtmNote, source: o.src, onData: () => this.onIndex(),
        market: { sym: 'SPX', name: 'S&P 500', prefKey: 'vst.us.mtm.v1', rule: '', closed: (d) => isClosed(d) } });
      this.els = [e.mhl, e.bav, e.rsr];
      this.els.forEach((x) => x.addEventListener('click', (ev) => { if (ev.target.closest('button[data-us-load]')) this.load(true); }));
      this.ask('Đang kiểm tra số liệu đã lưu…', true);
      if (typeof IntersectionObserver === 'undefined' || o.now) this.start();
      else {
        const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); this.start(); } }, { rootMargin: '600px' });
        this.els.forEach((x) => io.observe(x));
        io.observe(e.mtm);
      }
    }

    start() {
      this.mtm.ready = this.mtm.visible = true;
      return this.mtm.load().then(() => { if (!this.mtm.bars) this.ask('Chưa tải được nến S&amp;P 500.'); });
    }
    tick() { this.mtm.tick(); }
    refreshValues() { this.rsr.refreshValues(); }

    // Nến S&P 500 vừa về: có lịch phiên để đối chiếu kho giá.
    async onIndex() {
      if (this.store) { if (this.cal() !== this.store.dates[this.store.dates.length - 1]) this.load(); else this.mhl.update(); return; }
      if (await this.closes.has().catch(() => false)) this.load();
      else this.ask();
    }
    cal() { const b = this.mtm.bars; return b && b.length ? dayKey(b[b.length - 1].time) : null; }

    ask(text, wait) {
      const btn = '<p class="us-ask">Ba thẻ này cần giá đóng cửa một năm của ' + members().length + ' mã S&amp;P 500 và Nasdaq 100. Chỉ tải một lần, mỗi ngày sau đó chỉ thêm phiên mới.</p><button type="button" class="btn btn-primary" data-us-load>Tải số liệu</button>';
      const note = '<p class="state-msg is-empty">Bấm Tải số liệu ở thẻ Nhiệt kế để hiện phần này.</p>';
      this.els.forEach((x, i) => { x.innerHTML = text ? '<p class="state-msg ' + (wait ? 'is-loading' : 'is-error') + '">' + text + '</p>' + (wait ? '' : '<button type="button" class="btn" data-us-load>Thử lại</button>') : i ? note : btn; });
    }

    async load() {
      if (this.loading) return;
      if (!this.mtm.bars) { this.ask('Đang tải nến S&amp;P 500…', true); this.start(); return; }
      this.loading = true;
      const had = !!this.store;
      try {
        if (!had) this.ask('Đang tải số liệu…', true);
        this.store = await this.closes.load(members(), this.mtm.bars.map((b) => dayKey(b.time)), (d, n) => {
          if (!had && (d % 5 === 0 || d === n)) this.els.forEach((x) => { const p = x.querySelector('.state-msg'); if (p) p.textContent = 'Đang tải giá đóng cửa ' + d + '/' + n + ' mã…'; });
        });
        this.bav.setStore(this.store);
        this.rsr.setStore(this.store);
      } catch (e) { if (!had) this.ask(VST.escapeHtml ? VST.escapeHtml((e && e.message) || 'Chưa tải được số liệu.') : 'Chưa tải được số liệu.'); }
      this.loading = false;
    }
  }

  VST.UsHealth = UsHealth;
  VST.usHealth = { isClosed: isClosed, members: members };
})();
