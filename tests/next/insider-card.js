// Thẻ "Lãnh đạo, cổ đông lớn mua bán" (Tổng quan thị trường và Tổng quan một mã, lớp CSS ins-, css/market-plus.css). Đọc số ở js/insider.js.
//   new VST.InsiderCard({ body, note, price: (mã) => giá nghìn đồng | null, onOpen(mã) }).start()        cả thị trường, 30 / 90 ngày, lọc theo việc, sàn, mã
//   Số cổ phiếu của HOSE điền thêm từ VST.InsiderNumberSource (Vietcap) sau khi đã hiện danh sách; công bố nguồn này chưa có thì vẫn ghi thiếu, kèm link gốc.
//   new VST.InsiderCard({ body, note, tile, mode: 'symbol', price }).setSymbol('HPG' | null)             một mã: công bố gần đây + ai đang nắm bao nhiêu
// Chỉ tải khi thẻ sắp vào khung nhìn; tự hỏi lại mỗi 15 phút khi trang đang mở. Bấm một dòng → xem đủ chi tiết và đường dẫn công bố gốc.
// Lựa chọn lưu 'vst.insider.v1' = { days, act, ex, by }. Chỉ nêu sự việc, không kết luận mua bán.
window.VST = window.VST || {};

(function () {
  const KEY = 'vst.insider.v1', PAGE = 60, REFRESH = 15 * 60000;
  const I = () => VST.insider, esc = (s) => VST.escapeHtml(String(s == null ? '' : s));
  const nf = (v, d) => (+v).toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const qty = (v) => nf(Math.round(v)), short = (v) => (v >= 1e9 ? nf(v / 1e9, 2) + ' tỷ' : v >= 1e6 ? nf(v / 1e6, 1) + ' triệu' : nf(Math.round(v)));
  const pc = (v) => (v == null || !isFinite(v) ? '' : (v > 0 && v < 0.01 ? 'dưới 0,01' : (+(+v).toFixed(2)).toLocaleString('vi-VN')) + '%');
  const money = (v) => (!(v > 0) ? '0 đồng' : v >= 1e12 ? nf(v / 1e12, 1) + ' nghìn tỷ' : v >= 1e9 ? nf(v / 1e9, v >= 1e10 ? 0 : 1) + ' tỷ' : nf(Math.max(1, v / 1e6)) + ' triệu');
  const dm = (d, y) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + (y ? '/' + d.slice(0, 4) : '') : '');
  const dy = (d) => (d ? dm(d) + '/' + d.slice(2, 4) : ''), dl = (d) => (d.slice(0, 4) === I().today().slice(0, 4) ? dm(d) : dy(d)); // năm hai chữ số; dòng trong năm nay bỏ năm
  const span = (o) => (o.f && o.z && o.f !== o.z ? dm(o.f, o.f.slice(0, 4) !== o.z.slice(0, 4)) + ' đến ' + dm(o.z, true) : dm(o.z || o.f, true));
  const seg = (k, list, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-set="' + k + '" data-v="' + x[0] + '" class="' + (String(x[0]) === String(cur) ? 'active' : '') + '" aria-pressed="' + (String(x[0]) === String(cur)) + '">' + x[1] + '</button>').join('') + '</div>';
  const DAYS = [[30, '30 ngày'], [90, '90 ngày']], EX = [['', '3 sàn'], ['HOSE', 'HOSE'], ['HNX', 'HNX'], ['UPCoM', 'UPCoM']], BY = [['d', 'Mới nhất'], ['v', 'Giá trị lớn']];
  const ACT = [['', 'Tất cả'], ['reg', 'Đăng ký'], ['done', 'Đã giao dịch'], ['own', 'Cổ đông lớn']];
  const PHASE = { wait: 'chưa tới ngày', on: 'đang trong đợt', end: 'đã hết đợt' };
  const cls = (o) => (o.side === 'buy' ? 'up' : o.side === 'sell' ? 'down' : '');

  // Lượng cổ phiếu chính của một công bố: đăng ký thì lượng đăng ký, còn lại lượng đã giao dịch.
  const main = (o) => (o.side === 'both' ? Math.max(o.nb || 0, o.ns || 0) : o.k === 'reg' ? o.reg : o.did != null ? o.did : o.reg);
  function what(o) {
    const s = o.side === 'buy' ? 'mua' : o.side === 'sell' ? 'bán' : '', n = main(o);
    if (o.side === 'both') return (o.k === 'reg' ? 'Đăng ký mua ' : 'Đã mua ') + short(o.nb || 0) + ', bán ' + short(o.ns || 0);
    if (o.turn === 'in') return 'Thành cổ đông lớn' + (s && n ? ', ' + s + ' ' + short(n) : '');
    if (o.turn === 'out') return 'Không còn là cổ đông lớn' + (s && n ? ', ' + s + ' ' + short(n) : '');
    if (o.kind === 'co') return (o.k === 'reg' ? 'Công ty đăng ký ' : 'Công ty đã ') + (s === 'bán' ? 'bán cổ phiếu quỹ' : 'mua lại cổ phiếu') + (n ? ' ' + short(n) : '');
    if (o.need) return o.k === 'reg' ? 'Đăng ký giao dịch' : o.k === 'own' ? 'Thay đổi sở hữu' : 'Báo cáo kết quả';
    if (o.k !== 'reg' && n === 0) return 'Không ' + (s || 'giao dịch') + ' được cổ phiếu nào';
    return (o.k === 'reg' ? 'Đăng ký ' : 'Đã ') + s + ' ' + short(n);
  }
  function whoRole(o) {
    if (o.via) return (o.rel ? o.rel + ' của ' : 'Liên quan tới ') + o.via + (o.viaRole ? ', ' + o.viaRole : '');
    return o.role || (o.kind === 'big' ? 'Cổ đông lớn' : o.kind === 'rel' ? (o.org ? 'Tổ chức liên quan người nội bộ' : 'Người liên quan người nội bộ') : o.kind === 'co' ? 'Chính công ty' : o.kind === 'fund' ? 'Chứng chỉ quỹ' : 'Người nội bộ');
  }

  class InsiderCard {
    constructor(o) {
      this.o = o; this.sym = null; this.rows = null; this.more = PAGE; this.open = {}; this.at = 0; this.q = ''; this.by = {}; this.wait = 0;
      this.num = o.numbers || (VST.InsiderNumberSource ? new VST.InsiderNumberSource() : null);
      let p = {}; try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* bỏ qua */ }
      const ok = (l, v, d) => (l.some((x) => x[0] === v) ? v : d);
      this.p = { days: ok(DAYS, p.days, 30), act: ok(ACT, p.act, ''), ex: ok(EX, p.ex, ''), by: ok(BY, p.by, 'd') };
      this.near = !!o.now || typeof IntersectionObserver === 'undefined'; // o.now: tải ngay, thẻ nằm trong ô thu gọn
      if (!this.near) { const io = new IntersectionObserver((es) => { if (!es.some((e) => e.isIntersecting)) return; io.disconnect(); this.near = true; this.load(); }, { rootMargin: '400px' }); io.observe(o.body); }
      o.body.addEventListener('click', (e) => this.click(e));
      o.body.addEventListener('input', (e) => { if (e.target.dataset.q == null) return; this.q = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9); this.more = PAGE; this.list(true); });
      o.body.addEventListener('toggle', (e) => { const d = e.target; if (!d.dataset || !d.dataset.id) return; this.open[d.dataset.id] = d.open; if (d.open) this.detail(d); }, true);
      setInterval(() => this.tick(), 60000);
      document.addEventListener('visibilitychange', () => this.tick());
    }
    get symbol() { return this.o.mode === 'symbol'; }
    start(now) { this.ready = true; if (now) this.near = true; this.load(); } // now: tải ngay, không chờ vào khung nhìn
    setSymbol(s) { this.sym = s || null; this.rows = null; this.err = null; this.wait = 0; this.holders = null; this.more = PAGE; this.open = {}; this.o.note.textContent = ''; if (this.o.tile) this.o.tile.hidden = !s; this.ready = !!s; if (s) { this.draw(); this.load(); } }
    tick() { if (this.ready && this.near && !document.hidden && !this.busy && Date.now() - this.at > (this.err ? 120000 : REFRESH)) this.load(); }

    async load() {
      if (!this.ready || !this.near) return;
      const key = this.symbol ? this.sym : this.p.days; if (this.busy === key) return;
      this.busy = key; this.at = Date.now(); if (!this.rows) this.draw();
      try {
        const same = () => key === (this.symbol ? this.sym : this.p.days);
        if (this.symbol) {
          const [n, h, ev] = await Promise.all([I().symbol(key), I().holders(key).catch(() => null), I().splits(key).catch(() => null)]);
          if (!same()) return; this.raw = h; this.ev = ev; this.put(n);
        } else { const n = await I().recent(key); if (!same()) return; this.put(n); }
        this.err = null; this.draw(); this.numbers(same);
      } catch (e) { if (this.rows) console.error('insider', e); if (key === (this.symbol ? this.sym : this.p.days)) { this.err = e; if (!this.rows) this.draw(); } } finally { if (this.busy === key) this.busy = null; }
    }

    // Danh sách đang hiện = công bố + số của HOSE đã có (this.by, giữ qua các lần tải lại nên không nhấp nháy).
    put(base) { this.base = base; this.rows = I().fill(base, this.by); if (this.symbol) this.holders = this.raw && this.ev ? I().mergeHolders(this.raw, this.rows, this.ev) : null; }
    async numbers(same) {
      const base = this.base, l = this.num ? I().lacking(base) : []; if (!l.length) return;
      const d = base.filter((o) => o.need).reduce((m, o) => (o.d < m ? o.d : m), base[0].d), live = () => same() && this.base === base;
      const step = (by) => { Object.assign(this.by, by); if (live()) { this.put(base); this.draw(); } };
      if (!l.every((s) => this.by[s])) { this.wait = 1; this.draw(); }
      try { await this.num.get(l, I().add(d, -5), step); } catch (e) { console.error('insider số', e); }
      if (live()) { this.wait = 0; this.draw(); }
    }

    val(o) { const n = main(o), px = this.o.price ? this.o.price(o.s) : null; return n > 0 && px > 0 && o.kind !== 'fund' ? n * px * 1000 : null; }
    click(e) {
      const b = e.target.closest('button[data-set]'), m = e.target.closest('button[data-more]'), a = e.target.closest('a[data-open]');
      if (b) {
        const k = b.dataset.set, v = k === 'days' ? +b.dataset.v : b.dataset.v; if (this.p[k] === v) return; this.p[k] = v; this.more = PAGE;
        try { localStorage.setItem(KEY, JSON.stringify(this.p)); } catch (x) { /* bỏ qua */ }
        if (k === 'days') { this.rows = null; this.draw(); this.load(); } else { this.draw(); const l = this.o.body.querySelector('.ins-list'); if (l) l.scrollTop = 0; }
        const n = this.o.body.querySelector('button[data-set="' + k + '"][data-v="' + v + '"]'); if (n) n.focus({ preventScroll: true });
      } else if (m) { this.more += PAGE; this.list(); }
      else if (a && this.o.onOpen && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); this.o.onOpen(a.dataset.open); }
    }

    // Chi tiết một dòng (mở mới vẽ). Công bố thiếu số: hỏi thêm người đó đang nắm bao nhiêu.
    detail(d) {
      const o = (this.rows || []).filter((x) => x.id === d.dataset.id)[0], el = d.querySelector('.ins-more'); if (!o || !el) return;
      const kv = [], add = (k, v) => { if (v) kv.push('<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'); }, sd = o.side === 'sell' ? 'bán' : o.side === 'buy' ? 'mua' : 'giao dịch', own = (q, p) => (q == null ? '' : qty(q) + ' CP' + (p != null ? ' (' + pc(p) + ')' : ''));
      if (o.side !== 'both') { add('Đăng ký ' + sd, o.reg != null ? qty(o.reg) + ' CP' : ''); add('Đã ' + sd, o.did != null && o.k !== 'reg' ? qty(o.did) + ' CP' + (o.reg > 0 ? ' (' + pc(o.did / o.reg * 100) + ' lượng đăng ký)' : '') : ''); }
      else { add('Mua', qty(o.nb || 0) + ' CP'); add('Bán', qty(o.ns || 0) + ' CP'); }
      add('Nắm trước đó', own(o.a, o.ap)); add('Còn nắm sau đó', own(o.b, o.bp));
      add(o.k === 'reg' ? 'Dự kiến giao dịch' : 'Ngày giao dịch', o.f || o.z ? span(o) : ''); add('Cách giao dịch', esc(o.how || '')); add('Lý do họ ghi', esc(o.why || ''));
      const v = this.val(o); add('Giá trị ước tính', v ? 'khoảng ' + money(v) + ' theo giá gần nhất' : '');
      el.innerHTML = (kv.length ? '<dl class="ins-kv">' + kv.join('') + '</dl>' : '') +
        (o.need ? '<p>' + (o.x === 'HOSE' ? 'HOSE để số cổ phiếu trong tệp PDF quét ảnh. Web lấy số từ bảng của Vietcap, thường có sau khoảng một phiên, và chưa thấy công bố này ở đó. Mở công bố gốc để xem số.' : 'Công bố này không ghi số trong phần chữ. Mở công bố gốc để xem.') + '</p>' : '') +
        (o.odd ? '<p>Số trước, số đã giao dịch và số sau trong công bố không khớp nhau, nên xem lại công bố gốc.</p>' : '') + '<p class="ins-hold" hidden></p>' +
        '<p class="ins-src">' + (this.symbol ? '' : '<a href="overview.html?symbol=' + esc(o.s) + '" data-open="' + esc(o.s) + '">Xem mã ' + esc(o.s) + '</a> · ') + esc(o.title) + (o.src === 'iq' ? ' · Số cổ phiếu lấy từ bảng của Vietcap.' : '') + (o.url ? ' <a href="' + esc(o.url) + '" target="_blank" rel="noopener">Mở công bố gốc trên ' + esc(o.x === 'HOSE' ? 'HOSE' : 'HNX') + '</a>' : '') + '</p>';
      if (!o.need || !o.who || o.kind === 'co' || o.kind === 'fund') return;
      Promise.all([I().holders(o.s), I().splits(o.s).catch(() => [])]).then((r) => {
        const names = o.who.split(/\s*[,;]\s*/).filter(Boolean), l = I().mergeHolders(r[0], [], r[1]), hit = [o.who].concat(names.length > 1 ? names : []).map((n) => I().holderOf(l, n)).filter(Boolean), p = el.querySelector('.ins-hold');
        if (!p || !hit.length) return; p.hidden = false;
        p.innerHTML = 'Số cổ phần VNDirect đang ghi: ' + hit.slice(0, 5).map((h) => '<b>' + esc(h.n) + '</b> (' + esc(h.r) + ') ' + qty(h.q) + ' CP' + (h.p != null ? ', ' + pc(h.p) : '') + (h.est ? ', ước tính sau chia cổ phiếu' : '') + ', ghi ngày ' + dm(h.d, true)).join('; ') + '. Số này có thể chưa gồm lần giao dịch trong công bố.';
      }).catch(() => {});
    }

    row(o) {
      const v = this.val(o), ph = I().phase(o), role = whoRole(o);
      return '<li><details data-id="' + esc(o.id) + '"' + (this.open[o.id] ? ' open' : '') + '><summary>' +
        '<span class="ins-d">' + dl(o.d) + '</span>' + (this.symbol ? '' : '<b class="ins-s">' + esc(o.s) + '<small class="dim">' + esc(o.x) + '</small></b>') +
        '<span class="ins-w"><b>' + esc(o.who || (o.kind === 'co' ? 'Công ty' : 'Chưa ghi tên')) + '</b><small class="dim">' + esc(role) + '</small></span>' +
        '<span class="ins-a"><b class="' + cls(o) + '">' + esc(what(o)) + '</b><small class="dim">' + (o.need ? (this.wait ? 'đang lấy số…' : 'chưa có số') : [v ? '≈ ' + money(v) : '', o.b != null ? 'còn ' + short(o.b) + (o.bp != null ? ' (' + pc(o.bp) + ')' : '') : '', PHASE[ph] ? PHASE[ph] + (ph !== 'end' ? ' ' + dm(o.f) + '–' + dm(o.z) : '') : ''].filter(Boolean).join(' · ')) + (o.issue ? (o.need ? ' · ' : ' · ') + 'phát hành, quyền mua' : '') + (o.fix ? ' · đính chính' : '') + '</small></span>' +
        '</summary><div class="ins-more"></div></details></li>';
    }
    filtered() {
      let l = this.rows || [];
      if (this.symbol) return l;
      const p = this.p; l = l.filter((o) => (!p.act || o.k === p.act) && (!p.ex || o.x === p.ex) && (!this.q || o.s.indexOf(this.q) === 0));
      return p.by === 'v' ? l.slice().sort((a, b) => (this.val(b) || 0) - (this.val(a) || 0)) : l;
    }
    list(top) {
      const el = this.o.body.querySelector('.ins-list'); if (!el) return;
      const l = this.filtered();
      el.innerHTML = l.length ? '<ul>' + l.slice(0, this.more).map((o) => this.row(o)).join('') + '</ul>' + (l.length > this.more ? '<button type="button" class="btn btn-sm" data-more>Xem thêm ' + Math.min(PAGE, l.length - this.more) + ' công bố</button>' : '')
        : '<p class="state-msg is-empty">' + (this.symbol ? 'Chưa thấy công bố nào của lãnh đạo hay cổ đông lớn ở mã này.' : 'Không có công bố nào khớp bộ lọc.') + '</p>';
      if (top) el.scrollTop = 0;
      el.querySelectorAll('details[open]').forEach((d) => this.detail(d));
      const c = this.o.body.querySelector('.ins-n'); if (c) c.textContent = l.length + ' công bố';
    }

    // Câu tóm tắt: cộng giá trị ước tính theo giá gần nhất, chỉ những công bố có số.
    lead() {
      const R = this.rows, from = I().add(I().today(), -(this.symbol ? 365 : this.p.days)), a = { reg: { buy: 0, sell: 0 }, done: { buy: 0, sell: 0 } }, z = I().sum(R, from);
      if (this.symbol) {
        const part = (w, n, q) => (n ? w + ' ' + short(q) + ' CP (' + n + ' lần)' : ''), l = [part('đã mua', z.nBuy, z.buy), part('đã bán', z.nSell, z.sell)].filter(Boolean);
        const on = R.filter((o) => { const p = I().phase(o); return p === 'on' || p === 'wait'; }), run = on.map((o) => esc(o.who || 'một người') + (o.need ? '' : ' ' + (o.side === 'buy' ? 'mua' : 'bán') + ' ' + short(o.reg || 0)) + ' tới ' + dm(o.z)).slice(0, 3);
        const done = l.length ? 'lãnh đạo, người liên quan và cổ đông lớn ' + l.join(', ') + '.' + (z.need ? ' Còn ' + z.need + ' công bố chưa có số, nên tổng này còn thiếu.' : '')
          : 'có ' + z.n + ' công bố' + (z.need === z.n ? ', đều chưa có số.' : z.need ? ', trong đó ' + z.need + ' chưa có số.' : '.');
        return (z.n ? 'Một năm qua ' + done : 'Một năm qua không có công bố mua bán nào của lãnh đạo hay cổ đông lớn.') + (run.length ? ' Đang mở đợt đăng ký: ' + run.join('; ') + '.' : '');
      }
      R.forEach((o) => { if (o.need || o.issue || o.fix || o.kind === 'co' || o.side === 'both' || !o.side) return; const v = this.val(o); if (v) a[o.k === 'reg' ? 'reg' : 'done'][o.side] += v; });
      const h = R.filter((o) => o.need && o.x === 'HOSE').length, t = {}; R.forEach((o) => { t[o.s] = 1; });
      return R.length + ' công bố ở ' + Object.keys(t).length + ' mã. Ở những công bố có số: đăng ký mua khoảng <b class="up">' + money(a.reg.buy) + '</b>, đăng ký bán <b class="down">' + money(a.reg.sell) + '</b>; đã mua <b class="up">' + money(a.done.buy) + '</b>, đã bán <b class="down">' + money(a.done.sell) + '</b>.' + (h ? (this.wait ? ' Đang lấy số của ' + h + ' công bố trên HOSE…' : ' Chưa gồm ' + h + ' công bố trên HOSE chưa có số; số của HOSE thường có sau khoảng một phiên.') : '');
    }
    holdHtml() {
      const h = this.holders; if (!h) return this.raw === undefined ? '' : '<p class="state-msg is-empty">Chưa lấy được danh sách cổ đông của mã này.</p>';
      if (!h.length) return '<p class="state-msg is-empty">Chưa có danh sách cổ đông của mã này.</p>';
      return '<div class="cr-table-wrap"><table class="cr-table cf-table"><thead><tr><th class="cr-left">Người nắm</th><th class="cr-num">Cổ phiếu, tỷ lệ</th><th class="cr-num">Ngày ghi</th></tr></thead><tbody>' + h.slice(0, 40).map((x) => '<tr><td class="cr-left cf-nm"><b>' + esc(x.n) + '</b><br><small class="dim">' + esc(x.r || '') + '</small></td><td class="cr-num">' + (x.est ? '≈ ' : '') + qty(x.q) + '<br><small class="dim">' + (x.p != null ? pc(x.p) : '—') + '</small></td><td class="cr-num">' + dy(x.d) + '</td></tr>').join('') + '</tbody></table></div>';
    }

    draw() {
      const b = this.o.body, p = this.p;
      if (!this.rows) { b.innerHTML = this.err ? '<p class="state-msg is-error">Chưa tải được công bố của ba sàn, web sẽ thử lại sau ít phút.</p>' : '<p class="state-msg is-loading">Đang tải công bố của ba sàn…</p>'; return; }
      this.o.note.textContent = this.rows.length ? 'Mới nhất ' + dm(this.rows[0].d, true) : '';
      const old = b.querySelector('.ins-list'), y = old ? old.scrollTop : 0, foc = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.q != null && b.contains(document.activeElement);
      b.innerHTML = '<p class="cf-lead">' + this.lead() + '</p>' +
        (this.symbol ? '<div class="ins-two"><div><h3 class="cr-sub">Công bố mua bán</h3><div class="ins-list" tabindex="0" aria-label="Công bố mua bán"></div></div><div><h3 class="cr-sub">Ai đang nắm nhiều</h3><div class="ins-holders">' + this.holdHtml() + '</div></div></div>'
          : '<div class="ins-ctl">' + seg('days', DAYS, p.days, 'Khoảng thời gian') + seg('act', ACT, p.act, 'Loại công bố') + seg('ex', EX, p.ex, 'Sàn') + seg('by', BY, p.by, 'Xếp theo') + '<input class="input" data-q type="search" maxlength="9" placeholder="Lọc mã" aria-label="Lọc theo mã" autocapitalize="characters" spellcheck="false" value="' + esc(this.q) + '"><span class="ins-n dim" aria-live="polite"></span></div><div class="ins-list" tabindex="0" aria-label="Danh sách công bố"></div>') +
        '<p class="cr-note dim">Từ công bố trên HOSE, HNX, UPCoM do VNDirect gom lại, lên web trong ngày; số cổ phiếu của HOSE lấy từ bảng của Vietcap, chậm khoảng một phiên. Bấm một dòng để xem chi tiết và mở công bố gốc. Giá trị là ước tính theo giá gần nhất. ' + (this.symbol ? 'Dấu ≈ là số web quy đổi theo các lần chia cổ phiếu sau ngày ghi. ' : '') + 'Đăng ký chưa chắc giao dịch hết, và họ bán có thể vì việc riêng, nên đây là thông tin để tham khảo, không phải lời khuyên mua bán.</p>';
      this.list(); const l = b.querySelector('.ins-list'); if (l && y) l.scrollTop = y;
      if (foc) { const q = b.querySelector('[data-q]'); if (q) { q.focus({ preventScroll: true }); q.setSelectionRange(q.value.length, q.value.length); } }
    }
    refresh() { if (this.rows && !this.symbol && !this.priced && this.rows.some((o) => this.val(o))) { this.priced = true; this.draw(); } } // vẽ lại một lần khi có giá cả sàn
  }
  InsiderCard.what = what; // câu ngắn của một công bố, dùng ở mặt ô Tổng quan
  VST.InsiderCard = InsiderCard;
  VST.insiderText = { what: what, whoRole: whoRole };
})();
