// Bảng giá kiểu SSI iBoard: Trần/Sàn/TC, 3 bước giá mua/bán, khớp lệnh, tổng KL, cao/thấp.
// Nến ngày (TC, cao, thấp, KL) do trang đưa vào setDaily(); sổ lệnh/khớp lệnh realtime qua pushQuote()
// (dữ liệu từ VST.SsiBoardFeed trong data.js). File này không gọi mạng.
// Các hàm tính giá trần/sàn ở VST.priceboard là hàm thuần, chạy được cả trong Node (tests/priceboard.test.js).
window.VST = window.VST || {};

(function () {
  // Biên độ dao động và bước giá theo sàn. Giá tính theo nghìn đồng.
  const BANDS = { hose: 0.07, hnx: 0.10, upcom: 0.15 };

  function normExchange(ex) {
    ex = String(ex || '').toLowerCase();
    if (ex.indexOf('upcom') >= 0) return 'upcom';
    if (ex.indexOf('hnx') >= 0) return 'hnx';
    return ex.indexOf('hose') >= 0 || ex.indexOf('hsx') >= 0 ? 'hose' : null;
  }

  // Bước giá (đồng). HOSE: < 10.000 → 10; < 50.000 → 50; còn lại 100. HNX, UPCoM: 100.
  function tickSize(priceDong, exchange) {
    if (exchange !== 'hose') return 100;
    return priceDong < 10000 ? 10 : priceDong < 50000 ? 50 : 100;
  }

  // Giá trần làm tròn xuống, giá sàn làm tròn lên theo bước giá (tính bằng đồng nguyên để tránh sai số).
  function priceLimits(ref, exchange) {
    const ex = normExchange(exchange) || 'hose';
    if (!(ref > 0)) return { ceil: null, floor: null };
    const refDong = Math.round(ref * 1000);
    const band = BANDS[ex];
    const up = refDong * (1 + band), down = refDong * (1 - band);
    const tu = tickSize(up, ex), td = tickSize(down, ex);
    const ceil = Math.floor(Math.round(up * 1000) / 1000 / tu) * tu;
    const floor = Math.ceil(Math.round(down * 1000) / 1000 / td) * td;
    return { ceil: ceil / 1000, floor: Math.max(td, floor) / 1000 };
  }

  // KL đột biến: tổng KL hôm nay ≥ SPIKE lần TB20 phiên trước cùng giờ (theo đường KL trong ngày VST.VOL_CURVE).
  // Chỉ nhóm có nến ngày (rổ chỉ số, ngành, danh mục); nhóm cả sàn không có lịch sử KL nên không báo.
  const SPIKE = 2, MIN_SHARE = 0.1, MIN_VALUE = 1e9; // chỉ tô khi GTGD hôm nay ≥ 1 tỷ đồng (mã thanh khoản thấp dễ nhảy)

  // Phút trong ngày và ngày (YYYY-MM-DD) theo giờ Việt Nam.
  function vnClock(ms) {
    const d = new Date(ms + 7 * 3600000);
    return { min: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10) };
  }

  // Phần KL cả phiên đã khớp tới phút m (0 → 1). curve: [[phút, phần], …].
  function volShare(m, curve) {
    if (!curve || curve.length < 2) return m >= 885 ? 1 : null;
    if (m >= curve[curve.length - 1][0]) return 1;
    if (m <= curve[0][0]) return 0;
    for (let k = 1; k < curve.length; k++) {
      const a = curve[k - 1], b = curve[k];
      if (m <= b[0]) return a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]);
    }
    return 1;
  }

  // Tỷ lệ KL so với TB20 cùng giờ (hàm thuần). total: KL phiên; avg: TB20 phiên trước; today: phiên đang xem là hôm nay;
  // nowMs: giờ hiện tại. Trả { ratio, share } | null (chưa đủ dữ liệu, hoặc mới đầu phiên).
  function volPace(total, avg, today, nowMs, curve) {
    if (!(total > 0) || !(avg > 0)) return null;
    const share = today ? volShare(vnClock(nowMs).min, curve) : 1;
    if (share == null || share < MIN_SHARE) return null;
    return { ratio: total / (avg * share), share: share };
  }

  // TB20 giá trị giao dịch (đồng) từng mã từ các phiên gọn của thẻ dòng tiền ngành (VST.sectorFlow.pack:
  // { date, s: { mã: [%×100, GTGD triệu đồng] } }, mã GTGD < 1 triệu bị bỏ → tính 0). Chỉ các phiên trước `before`;
  // cần ≥ 15 phiên, mã có mặt ≥ 10 phiên. → { mã: đồng } (hàm thuần).
  function avgValueOf(days, before) {
    const list = (days || []).filter((d) => d && d.s && d.date < before).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-20);
    const out = {};
    if (list.length < 15) return out;
    const sum = {}, cnt = {};
    const X = VST.exchanges || null; // mã HNX nghỉ 24, 25/12/2026 để chuyển sàn: chia cho số phiên mã được giao dịch
    const off = X ? list.filter((d) => X.HALT.indexOf(d.date) >= 0).length : 0;
    list.forEach(function (d) { Object.keys(d.s).forEach(function (k) { sum[k] = (sum[k] || 0) + d.s[k][1]; cnt[k] = (cnt[k] || 0) + 1; }); });
    Object.keys(sum).forEach(function (k) { if (cnt[k] >= 10) out[k] = sum[k] / (list.length - (off && X.has(k) ? off : 0)) * 1e6; });
    return out;
  }

  // Lớp màu của một mức giá: trần (tím), sàn (xanh lam), tăng, giảm, tham chiếu.
  function priceClass(p, ref, ceil, floor) {
    if (!(p > 0) || !(ref > 0)) return '';
    const d = Math.round(p * 1000), r = Math.round(ref * 1000);
    if (ceil && d >= Math.round(ceil * 1000)) return 'ceil';
    if (floor && d <= Math.round(floor * 1000)) return 'floor';
    return d > r ? 'up' : d < r ? 'down' : 'ref';
  }

  
  // ---------- Bảng (DOM) ----------

  // group: tiêu đề nhóm cột; ext: cột chỉ hiện ở chế độ "Đầy đủ".
  const COLUMNS = [
    { k: 'sym', label: 'CK' },
    { k: 'ceil', label: 'Trần', ext: true },
    { k: 'floor', label: 'Sàn', ext: true },
    { k: 'ref', label: 'TC' },
    { k: 'b3', label: 'Giá 3', group: 'buy', ext: true }, { k: 'bv3', label: 'KL 3', group: 'buy', ext: true },
    { k: 'b2', label: 'Giá 2', group: 'buy', ext: true }, { k: 'bv2', label: 'KL 2', group: 'buy', ext: true },
    { k: 'b1', label: 'Giá 1', group: 'buy' }, { k: 'bv1', label: 'KL 1', group: 'buy' },
    { k: 'price', label: 'Giá', group: 'match' }, { k: 'vol', label: 'KL', group: 'match', ext: true },
    { k: 'chg', label: '+/-', group: 'match' }, { k: 'pct', label: '+/- (%)', group: 'match' },
    { k: 'a1', label: 'Giá 1', group: 'sell' }, { k: 'av1', label: 'KL 1', group: 'sell' },
    { k: 'a2', label: 'Giá 2', group: 'sell', ext: true }, { k: 'av2', label: 'KL 2', group: 'sell', ext: true },
    { k: 'a3', label: 'Giá 3', group: 'sell', ext: true }, { k: 'av3', label: 'KL 3', group: 'sell', ext: true },
    { k: 'total', label: 'Tổng KL' },
    { k: 'pace', label: 'KL/TB20', ext: true },
    { k: 'high', label: 'Cao', ext: true },
    { k: 'low', label: 'Thấp', ext: true },
    { k: 'fbuy', label: 'Mua', group: 'foreign', ext: true }, { k: 'fsell', label: 'Bán', group: 'foreign', ext: true },
  ];
  const GROUPS = { buy: 'Bên mua', match: 'Khớp lệnh', sell: 'Bên bán', foreign: 'ĐTNN (KL)' };
  // Cột sắp xếp được (bấm tiêu đề: giảm dần → tăng dần → bỏ sắp xếp; cột CK: A → Z → Z → A → bỏ).
  const SORTABLE = { sym: 1, ref: 1, price: 1, chg: 1, pct: 1, total: 1, pace: 1, high: 1, low: 1, fbuy: 1, fsell: 1, vol: 1 };

  // Thứ tự dòng theo cột sắp xếp (hàm thuần). rows: [{ symbol, n: { khóa → số } }]; sort: { k, dir: 1 | -1 } | null.
  // Ô chưa có số luôn xuống cuối; bằng nhau giữ thứ tự gốc.
  function sortOrder(rows, sort) {
    if (!sort || !sort.k) return rows.map((r) => r.symbol);
    const idx = rows.map((r, i) => ({ r: r, i: i }));
    idx.sort(function (a, b) {
      if (sort.k === 'sym') return sort.dir * (a.r.symbol < b.r.symbol ? -1 : a.r.symbol > b.r.symbol ? 1 : 0) || a.i - b.i;
      const x = a.r.n[sort.k], y = b.r.n[sort.k];
      const nx = x == null || !isFinite(x), ny = y == null || !isFinite(y);
      if (nx || ny) return nx && ny ? a.i - b.i : nx ? 1 : -1;
      return sort.dir * (x - y) || a.i - b.i;
    });
    return idx.map((o) => o.r.symbol);
  }

  // Giao dịch thỏa thuận cả phiên (hàm thuần). rows: { mã → dòng MarketSnapshotSource } có ptVol, ptValue (đồng), vol, value, ref.
  // exchange: 'all' | 'hose' | 'hnx' | 'upcom'. Trả { has (nguồn có trường thỏa thuận), items (mã có lệnh, GT giảm dần),
  // totals: { sàn → { vol, value, count, match (GTGD khớp lệnh), share (thỏa thuận / (khớp + thỏa thuận)) } } (có cả 'all') }.
  // Giá TB = GT / KL (nghìn đồng), so với tham chiếu %.
  // Từ nến ngày của chỉ số: { ref: giá đóng cửa phiên trước ngày day0, close: giá đóng cửa của chính ngày đó (chưa có → null) }.
  // day0 = 0 giờ VN của phiên (Unix giây).
  function dailyRef(daily, day0) {
    const key = (t) => Math.floor((t + 7 * 3600) / 86400);
    const k = key(day0);
    const out = { ref: null, close: null };
    (daily || []).forEach(function (b) {
      if (!b || !(b.close > 0)) return;
      if (key(b.time) < k) out.ref = b.close;
      else if (key(b.time) === k) out.close = b.close;
    });
    return out;
  }

  function putThrough(rows, exchange) {
    const ex = exchange || 'all';
    const totals = {};
    ['all', 'hose', 'hnx', 'upcom'].forEach((k) => { totals[k] = { vol: 0, value: 0, count: 0, match: 0, share: null }; });
    const items = [];
    let has = false;
    Object.keys(rows || {}).forEach(function (s) {
      const r = rows[s];
      if (!r) return;
      const e = normExchange(r.exchange) || 'hose';
      const add = (t) => { t.match += r.value || 0; };
      add(totals.all); add(totals[e]);
      if (r.ptVol == null) return;
      has = true;
      if (!(r.ptVol > 0) || !(r.ptValue > 0)) return;
      [totals.all, totals[e]].forEach((t) => { t.vol += r.ptVol; t.value += r.ptValue; t.count++; });
      if (ex !== 'all' && e !== ex) return;
      const avg = r.ptValue / r.ptVol / 1000;
      items.push({
        symbol: r.symbol || s, exchange: e, vol: r.ptVol, value: r.ptValue, avg: avg,
        vsRef: r.ref > 0 ? (avg / r.ref - 1) * 100 : null,
        ofVol: r.vol > 0 ? r.ptVol / r.vol : null,
      });
    });
    Object.keys(totals).forEach((k) => {
      const t = totals[k];
      t.share = t.value + t.match > 0 ? t.value / (t.value + t.match) : null;
    });
    items.sort((a, b) => b.value - a.value || (a.symbol < b.symbol ? -1 : 1));
    return { has: has, items: items, totals: totals };
  }

  // Lọc nhanh dòng trên bảng (hàm thuần): id → hàm nhận view (viewOf) trả true nếu giữ dòng.
  const QUICK = {
    spike: { label: 'KL đột biến', test: (v) => v.total[1] === 'pb-spike' },
    up3: { label: 'Tăng từ 3%', test: (v) => v.n.pct != null && v.n.pct >= 3 },
    down3: { label: 'Giảm từ 3%', test: (v) => v.n.pct != null && v.n.pct <= -3 },
    ceil: { label: 'Giá trần', test: (v) => v.price[1] === 'ceil' },
    floor: { label: 'Giá sàn', test: (v) => v.price[1] === 'floor' },
    foreign: { label: 'Khối ngoại mua > bán', test: (v) => v.n.fbuy > 0 && v.n.fbuy > (v.n.fsell || 0) },
    break20: { label: 'Vượt đỉnh 20 phiên', test: (v) => v.n.hi20 != null && v.n.price != null && v.n.price > v.n.hi20 },
    lose20: { label: 'Thủng đáy 20 phiên', test: (v) => v.n.lo20 != null && v.n.price != null && v.n.price < v.n.lo20 },
  };

  // Độ rộng của nhóm đang xem (hàm thuần). items: [{ symbol, cls ('up'|'down'|'ref'|'ceil'|'floor'|''), pct, value (đồng) }]
  // → { up, down, ref, ceil, floor, n, value, best: { symbol, pct } | null, worst: … }. Mã chưa có giá không tính.
  function breadthOf(items) {
    const out = { up: 0, down: 0, ref: 0, ceil: 0, floor: 0, n: 0, value: 0, best: null, worst: null };
    (items || []).forEach(function (x) {
      if (!x || !x.cls) return;
      out.n++;
      if (x.cls === 'ceil') { out.ceil++; out.up++; } else if (x.cls === 'floor') { out.floor++; out.down++; } else if (out[x.cls] != null) out[x.cls]++;
      if (x.value > 0) out.value += x.value;
      if (x.pct != null && isFinite(x.pct)) {
        if (!out.best || x.pct > out.best.pct) out.best = { symbol: x.symbol, pct: x.pct };
        if (!out.worst || x.pct < out.worst.pct) out.worst = { symbol: x.symbol, pct: x.pct };
      }
    });
    return out;
  }

  VST.priceboard = { QUICK: QUICK, breadthOf: breadthOf, tickSize: tickSize, priceLimits: priceLimits, priceClass: priceClass, normExchange: normExchange, sortOrder: sortOrder, putThrough: putThrough, dailyRef: dailyRef, volShare: volShare, volPace: volPace, avgValueOf: avgValueOf, SPIKE: SPIKE, MIN_VALUE: MIN_VALUE };

  class PriceTable {
    // opts: { onOpen(symbol), onPin(symbol), isPinned(symbol) }
    constructor(table, opts) {
      this.table = table;
      this.opts = opts;
      this.thead = table.createTHead();
      this.tbody = table.tBodies[0] || table.createTBody();
      this.models = {};
      this.rows = {};
      this.symbols = [];
      this.compact = false;
      this.dirty = new Set();
      this.frame = 0;
      this.sort = (opts && opts.sort) || null;
      this.sortTimer = 0;
      this.thead.addEventListener('click', (e) => {
        const th = e.target.closest('th[data-sort]');
        if (!th) return;
        const k = th.dataset.sort, cur = this.sort && this.sort.k === k ? this.sort.dir : 0;
        const first = k === 'sym' ? 1 : -1;
        this.sort = cur === 0 ? { k: k, dir: first } : cur === first ? { k: k, dir: -first } : null;
        this._renderSortHead();
        this._resort();
        if (this.opts.onSort) this.opts.onSort(this.sort);
      });
      this.tbody.addEventListener('click', (e) => {
        const pin = e.target.closest('button[data-pin]');
        if (pin) { this.opts.onPin(pin.dataset.pin); return; }
        const tr = e.target.closest('tr[data-symbol]');
        if (tr) this.opts.onOpen(tr.dataset.symbol);
      });
    }

    // Đổi danh sách mã. exchange: sàn mặc định của nhóm (khi chưa có dữ liệu realtime).
    setSymbols(symbols, exchange) {
      this.symbols = symbols.slice();
      const keep = {};
      symbols.forEach((s) => {
        keep[s] = this.models[s] || { symbol: s, exchange: null, daily: null, rt: null, hi: null, lo: null, avgVal: null };
        keep[s].defaultExchange = exchange || 'hose';
      });
      this.models = keep;
      this._build();
    }

    setCompact(on) {
      this.compact = !!on;
      this._build();
    }

    hasSymbol(s) { return !!this.models[s]; }

    // Tên công ty khi rê chuột vào mã (VST.companyNames, gọi lại khi danh sách tên tải xong).
    refreshNames() {
      if (!VST.companyNames) return;
      Object.keys(this.rows).forEach((s) => { const cn = VST.companyNames.get(s), el = this.rows[s].cells.sym.el; if (cn && el) el.title = cn; });
    }

    // TB20 giá trị giao dịch (đồng) cho nhóm cả sàn (không có nến ngày): map { mã: đồng }.
    setAvgValues(map) {
      Object.keys(this.models).forEach((s) => {
        const v = map[s] || null;
        if (this.models[s].avgVal !== v) { this.models[s].avgVal = v; this._mark(s); }
      });
    }

    // bars: nến ngày (cũ → mới). Phiên cuối được coi là phiên hiện tại, phiên trước đó cho giá tham chiếu.
    setDaily(symbol, bars) {
      const m = this.models[symbol];
      if (!m || !bars || !bars.length) return;
      const last = bars[bars.length - 1], prev = bars[bars.length - 2];
      // Mã HNX nghỉ để chuyển sàn (24–27/12/2026) và sáng 28/12 khi chưa khớp lệnh trên HOSE: chỉ hiện giá tham chiếu = giá đóng cửa 23/12
      // (28/12 kèm trần / sàn 7%), không lặp lại phiên cũ và biên độ 10% như giá hôm nay.
      const X = VST.exchanges;
      if (X && X.has(symbol) && last.time < X.CUT && X.today() > X.LAST_DAY) {
        const avg = avgVol(bars.slice(-20));
        m.daily = { ref: last.close, close: null, high: null, low: null, volume: null, date: null, avg20: avg, avgLast: avg };
        this._mark(symbol);
        return;
      }
      m.daily = {
        ref: prev ? prev.close : last.open, close: last.close,
        high: last.high, low: last.low, volume: last.volume,
        date: last.time ? vnClock(last.time * 1000).date : null,
        avg20: avgVol(bars.slice(-21, -1)), // TB20 các phiên trước phiên cuối
        avgLast: avgVol(bars.slice(-20)), // TB20 tính cả phiên cuối (khi phiên cuối là hôm qua, realtime là hôm nay)
        hi20: hiOf(bars.slice(-21, -1)), // giá cao nhất 20 phiên trước phiên cuối (lọc Vượt đỉnh 20 phiên)
        hiLast: hiOf(bars.slice(-20)),
        lo20: loOf(bars.slice(-21, -1)), // giá thấp nhất 20 phiên trước phiên cuối (gợi ý cảnh báo thủng đáy)
        loLast: loOf(bars.slice(-20)),
      };
      this._mark(symbol);
    }

    // Giá một phiên của cả sàn (VST.MarketSnapshotSource): today = phiên đang xem là hôm nay;
    // phiên trước → giá đóng cửa làm tham chiếu hôm nay, chưa có cao/thấp/KL.
    setSnap(symbol, row, today) {
      const m = this.models[symbol];
      if (!m || !row) return;
      const close = row.close || row.ref;
      if (!close) return;
      if (row.exchange) m.exchange = m.exchange || row.exchange;
      m.daily = row.halted && today ? { ref: close, close: null, high: null, low: null, volume: null, date: null } : today
        ? { ref: row.ref || close, close: close, high: row.high, low: row.low, volume: row.vol, date: vnClock(Date.now()).date }
        : { ref: close, close: close, high: null, low: null, volume: null };
      this._mark(symbol);
    }

    pushQuote(q) {
      const m = this.models[q.symbol];
      if (!m) return;
      const ex = normExchange(q.exchange);
      if (ex) m.exchange = ex;
      m.rt = q;
      if (q.price > 0) {
        m.hi = m.hi == null ? q.price : Math.max(m.hi, q.price);
        m.lo = m.lo == null ? q.price : Math.min(m.lo, q.price);
      }
      this._mark(q.symbol);
    }

    // Số liệu đang hiện của một mã (cho hộp chi tiết mã): { symbol, exchange, view: { khóa → [chữ, lớp màu] } } | null.
    detail(symbol) {
      const m = this.models[symbol];
      if (!m) return null;
      return { symbol: symbol, exchange: exchangeOf(m), view: viewOf(m) };
    }

    // Lọc nhanh (id trong QUICK, '' = bỏ lọc): ẩn dòng không khớp, tự cập nhật khi giá đổi. Trả số dòng đang hiện.
    setQuick(id) {
      this.quick = QUICK[id] ? id : '';
      Object.keys(this.rows).forEach((s) => this._applyQuick(s, viewOf(this.models[s])));
      return this.visibleCount();
    }
    visibleCount() { return Object.keys(this.rows).filter((s) => !this.rows[s].tr.hidden).length; }
    _applyQuick(s, v) {
      const r = this.rows[s];
      if (!r) return;
      const hide = !!this.quick && !QUICK[this.quick].test(v);
      if (r.tr.hidden !== hide) { r.tr.hidden = hide; if (this.opts.onQuick) this.opts.onQuick(); }
    }

    // Độ rộng của các mã đang hiện (VST.priceboard.breadthOf).
    breadth() {
      return breadthOf(this.symbols.map((s) => {
        const m = this.models[s];
        if (!m) return null;
        const v = viewOf(m), n = v.n;
        return { symbol: s, cls: v.price[1], pct: n.pct, value: n.total > 0 && n.price > 0 ? n.total * n.price * 1000 : 0 };
      }));
    }

    // Làm mới biểu tượng ghim (sau khi danh mục thay đổi).
    refreshPins() {
      Object.keys(this.rows).forEach((s) => {
        const on = this.opts.isPinned(s);
        const b = this.rows[s].pin;
        b.classList.toggle('on', on);
        b.textContent = on ? '★' : '☆';
        b.setAttribute('aria-pressed', on);
        b.setAttribute('aria-label', (on ? 'Bỏ ' : 'Thêm ') + s + (on ? ' khỏi' : ' vào') + ' danh mục của tôi');
      });
    }

    // Cuộn tới và tô sáng một dòng (ô tìm kiếm).
    highlight(symbol) {
      const r = this.rows[symbol];
      if (!r) return;
      r.tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
      r.tr.classList.remove('pb-found');
      void r.tr.offsetWidth;
      r.tr.classList.add('pb-found');
    }

    _cols() { return this.compact ? COLUMNS.filter((c) => !c.ext) : COLUMNS; }

    _build() {
      const cols = this._cols();
      // Hàng tiêu đề 1: cột đơn (gộp 2 hàng) và tiêu đề nhóm; hàng 2: cột trong nhóm.
      let top = '', sub = '';
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c.group) { top += '<th rowspan="2" class="pb-c-' + c.k + '"' + sortAttr(c) + '>' + c.label + '</th>'; continue; }
        let n = 0;
        while (cols[i + n] && cols[i + n].group === c.group) n++;
        top += '<th colspan="' + n + '" class="pb-g pb-g-' + c.group + '">' + GROUPS[c.group] + '</th>';
        for (let j = 0; j < n; j++) sub += '<th class="pb-c-' + cols[i + j].k + (j === 0 ? ' pb-gs' : '') + '"' + sortAttr(cols[i + j]) + '>' + cols[i + j].label + '</th>';
        i += n - 1;
      }
      this.thead.innerHTML = '<tr>' + top + '</tr><tr>' + sub + '</tr>';
      this._renderSortHead();

      this.rows = {};
      if (!this.symbols.length) {
        this.tbody.innerHTML = '<tr><td colspan="' + cols.length + '" class="pb-empty">Chưa có mã nào. ' +
          'Nhập mã vào ô tìm kiếm hoặc bấm ☆ ở nhóm khác để thêm vào danh mục.</td></tr>';
        return;
      }
      const frag = document.createDocumentFragment();
      this.symbols.forEach((s) => {
        const tr = document.createElement('tr');
        tr.dataset.symbol = s;
        const cells = {};
        cols.forEach((c, i) => {
          const td = document.createElement('td');
          td.className = 'pb-c-' + c.k + (c.group && (i === 0 || cols[i - 1].group !== c.group) ? ' pb-gs' : '');
          cells[c.k] = { td: td, text: null, cls: null };
          tr.appendChild(td);
        });
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'pb-pin';
        pin.dataset.pin = s;
        const name = document.createElement('span');
        name.className = 'pb-sym';
        name.textContent = s;
        const cn = VST.companyNames && VST.companyNames.get(s);
        if (cn) name.title = cn;
        // Ô phụ cạnh mã (opts.symExtra, ví dụ lãi lỗ % ở tab Đang nắm): trống thì ẩn.
        const extra = document.createElement('small');
        extra.className = 'pb-xtra';
        extra.hidden = true;
        cells.sym.td.append(pin, name, extra);
        cells.sym.el = name;
        this.rows[s] = { tr: tr, cells: cells, pin: pin, extra: extra, xtra: null };
        frag.appendChild(tr);
        this._update(s, true);
      });
      this.tbody.replaceChildren(frag);
      this.refreshPins();
      if (this.sort) this._resort();
    }

    setSort(sort) {
      this.sort = sort && SORTABLE[sort.k] && (sort.dir === 1 || sort.dir === -1) ? { k: sort.k, dir: sort.dir } : null;
      this._renderSortHead();
      this._resort();
    }

    _renderSortHead() {
      this.thead.querySelectorAll('th[data-sort]').forEach((th) => {
        const on = this.sort && this.sort.k === th.dataset.sort;
        th.classList.toggle('pb-sorted', !!on);
        th.setAttribute('aria-sort', on ? (this.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
        th.dataset.dir = on ? (this.sort.dir > 0 ? '▲' : '▼') : '';
      });
    }

    // Sắp lại dòng theo cột đang chọn (bỏ sắp xếp → về thứ tự gốc của nhóm).
    _resort() {
      clearTimeout(this.sortTimer);
      this.sortTimer = 0;
      if (!this.symbols.length || !Object.keys(this.rows).length) return;
      const order = sortOrder(this.symbols.map((s) => ({ symbol: s, n: viewOf(this.models[s]).n })), this.sort);
      const frag = document.createDocumentFragment();
      order.forEach((s) => { if (this.rows[s]) frag.appendChild(this.rows[s].tr); });
      this.tbody.appendChild(frag);
    }

    _mark(symbol) {
      this.dirty.add(symbol);
      if (!this.frame) this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.dirty.forEach((s) => this._update(s, false));
        this.dirty.clear();
        // Giá đổi khi đang sắp xếp: sắp lại tối đa 1 lần / 2 giây (như bảng giá SSI).
        if (this.sort && !this.sortTimer) this.sortTimer = setTimeout(() => this._resort(), 2000);
      });
    }

    _update(symbol, initial) {
      const r = this.rows[symbol], m = this.models[symbol];
      if (!r || !m) return;
      const v = viewOf(m);
      this._applyQuick(symbol, v);
      // KL đột biến vừa xuất hiện (không tính lần vẽ đầu): báo cho trang (opts.onSpike).
      // Chỉ tính khi dòng đã có nến ngày từ lần vẽ trước (TB20 đã biết): lúc mới mở trang, nến ngày về sau mới làm ô sáng thì không báo.
      const spike = v.total[1] === 'pb-spike';
      if (spike && !r.spike && !initial && r.ready && this.opts.onSpike) this.opts.onSpike(symbol, v);
      r.spike = spike;
      // Giá vừa chạm trần / sàn (cùng điều kiện như trên).
      const lim = v.price[1] === 'ceil' || v.price[1] === 'floor' ? v.price[1] : '';
      if (lim && lim !== r.lim && !initial && r.ready && this.opts.onLimit) this.opts.onLimit(symbol, lim, v);
      r.lim = lim;
      // Giá vừa vượt đỉnh 20 phiên (cùng điều kiện; lúc mới mở trang mà đã ở trên đỉnh thì không báo).
      const brk = QUICK.break20.test(v);
      if (brk && !r.brk && !initial && r.ready && this.opts.onBreak) this.opts.onBreak(symbol, v);
      r.brk = brk;
      // Giá vừa thủng đáy 20 phiên (đối xứng với trên, báo qua onLose).
      const lose = QUICK.lose20.test(v);
      if (lose && !r.lose && !initial && r.ready && this.opts.onLose) this.opts.onLose(symbol, v);
      r.lose = lose;
      r.ready = !!m.daily;
      if (this.opts.symExtra) {
        const x = this.opts.symExtra(symbol, v) || null, key = x ? x.text + '|' + (x.cls || '') + '|' + (x.tip || '') : '';
        if (key !== (r.xtra || '')) {
          r.xtra = key;
          r.extra.hidden = !x;
          r.extra.textContent = x ? x.text : '';
          r.extra.className = 'pb-xtra' + (x && x.cls ? ' ' + x.cls : '');
          if (x && x.tip) r.extra.title = x.tip; else r.extra.removeAttribute('title');
        }
      }
      Object.keys(r.cells).forEach((k) => {
        const cell = r.cells[k];
        const val = v[k] || ['', ''];
        const el = cell.el || cell.td;
        if (cell.text !== val[0]) {
          el.textContent = val[0];
          // Nháy nền khi giá/khối lượng thay đổi (không nháy lần vẽ đầu).
          if (!initial && cell.text) {
            cell.td.classList.remove('pb-flash');
            void cell.td.offsetWidth;
            cell.td.classList.add('pb-flash');
          }
          cell.text = val[0];
        }
        const tip = val[2] || '';
        if ((cell.tip || '') !== tip) { if (tip) cell.td.title = tip; else cell.td.removeAttribute('title'); cell.tip = tip; }
        if (cell.cls !== val[1]) {
          if (cell.cls) el.classList.remove(cell.cls);
          if (val[1]) el.classList.add(val[1]);
          cell.cls = val[1];
        }
      });
    }
  }

  // Sàn của mã vào phiên đang hiện giá: có tin realtime = hôm nay, không thì ngày của nến cuối (299 mã HNX thành HOSE từ 28/12/2026).
  function exchangeOf(m) {
    const base = m.exchange || m.defaultExchange, X = VST.exchanges;
    if (!X) return base;
    return X.of(m.symbol, base, m.rt && m.rt.price > 0 ? X.today() : (m.daily && m.daily.date) || X.today());
  }

  // Giá trị hiển thị và lớp màu của từng ô: { key: [text, class] }.
  function viewOf(m) {
    const d = m.daily, q = m.rt;
    const live = q && q.price > 0;
    // Giá tham chiếu: ưu tiên realtime (giá − thay đổi), nếu chưa khớp lệnh thì lấy từ nến ngày.
    const ref = live ? round2(q.price - q.change) : d ? d.ref : null;
    const ex = exchangeOf(m);
    const lim = priceLimits(ref, ex);
    const color = (p) => priceClass(p, ref, lim.ceil, lim.floor);
    const price = live ? q.price : d ? d.close : null;
    // Nến ngày là phiên trước (sáng sớm, chưa có nến hôm nay) thì bỏ cao/thấp/KL của nến đó.
    const dailyToday = d && !(live && Math.abs(d.close - ref) < 1e-6 && Math.abs(d.ref - ref) > 1e-6);
    const high = maxOf(dailyToday ? d.high : null, m.hi);
    const low = minOf(dailyToday ? d.low : null, m.lo);
    const total = q && q.totalVol ? q.totalVol : dailyToday ? d.volume : null;

    // KL so với TB20 cùng giờ. Nến cuối là hôm nay → TB20 các phiên trước nó; nến cuối là phiên trước mà đã có KL
    // realtime hôm nay → TB20 tính cả nến cuối; chưa có gì của hôm nay → KL nến cuối so với TB20 trước nó (cả phiên).
    const now = Date.now();
    const rtTotal = !!(q && q.totalVol);
    const barToday = !!(d && d.date && d.date === vnClock(now).date);
    const avg = !d || (!d.date && !d.avgLast) ? null : barToday ? d.avg20 : rtTotal ? d.avgLast : d.avg20;
    const valueNow = total > 0 && price > 0 ? total * price * 1000 : null;
    // Nhóm cả sàn: không có nến ngày → so GTGD hôm nay với TB20 GTGD (setAvgValues).
    const pace = avg ? volPace(total, avg, barToday || rtTotal, now, VST.VOL_CURVE)
      : m.avgVal && (barToday || rtTotal) ? volPace(valueNow, m.avgVal, true, now, VST.VOL_CURVE) : null;
    const spike = pace && pace.ratio >= SPIKE && valueNow >= MIN_VALUE;
    // Đỉnh 20 phiên trước phiên đang xem (cùng cách chọn như TB20 ở trên).
    const hi20 = !d || (!d.date && !d.hiLast) ? null : barToday ? d.hi20 : rtTotal ? d.hiLast : d.hi20;
    const lo20 = !d || (!d.date && !d.loLast) ? null : barToday ? d.lo20 : rtTotal ? d.loLast : d.lo20;

    const v = {
      sym: ['', color(price), VST.exchanges ? VST.exchanges.note(m.symbol) : ''],
      ceil: [fp(lim.ceil), 'ceil'],
      floor: [fp(lim.floor), 'floor'],
      ref: [fp(ref), 'ref'],
      total: [fv(total), spike ? 'pb-spike' : '', pace ? 'Thanh khoản gấp ' + NF1MAX.format(pace.ratio) + ' lần TB20' + (pace.share < 1 ? ' cùng giờ' : '') : ''],
      pace: [pace ? NF1.format(pace.ratio) + '×' : '', spike ? 'pb-spike' : '',
        pace ? 'Thanh khoản so với TB20 phiên trước' + (pace.share < 1 ? ' cùng giờ' : '') : ''],
      high: [fp(high), color(high)],
      low: [fp(low), color(low)],
    };
    v.sym[0] = m.symbol;
    for (let i = 0; i < 3; i++) {
      const b = q && q.bids[i], a = q && q.asks[i];
      const bc = b && b.price > 0 ? color(b.price) : '', ac = a && a.price > 0 ? color(a.price) : '';
      v['b' + (i + 1)] = [b && b.price > 0 ? fp(b.price) : b && b.vol > 0 ? 'ATO/ATC' : '', bc];
      v['bv' + (i + 1)] = [b && b.vol > 0 ? fv(b.vol) : '', bc];
      v['a' + (i + 1)] = [a && a.price > 0 ? fp(a.price) : a && a.vol > 0 ? 'ATO/ATC' : '', ac];
      v['av' + (i + 1)] = [a && a.vol > 0 ? fv(a.vol) : '', ac];
    }
    const pc = color(price);
    const chg = price != null && ref ? price - ref : null;
    v.price = [fp(price), pc];
    v.vol = [live && q.vol > 0 ? fv(q.vol) : '', pc];
    v.chg = [chg == null ? '' : (chg > 0.0005 ? '+' : '') + fp(chg), pc];
    v.pct = [chg == null ? '' : (chg > 0.0005 ? '+' : '') + fpct((chg / ref) * 100) + '%', pc];
    const f = q && q.foreign;
    v.fbuy = [f && f.buyVol > 0 ? fv(f.buyVol) : '', ''];
    v.fsell = [f && f.sellVol > 0 ? fv(f.sellVol) : '', ''];
    // Số thô cho sắp xếp.
    v.n = {
      ref: ref, price: price, chg: chg, pct: chg != null && ref ? (chg / ref) * 100 : null, total: total,
      high: high, low: low, vol: live ? q.vol : null, fbuy: f ? f.buyVol : null, fsell: f ? f.sellVol : null,
      pace: pace ? pace.ratio : null, hi20: hi20 == null ? null : hi20, lo20: lo20 == null ? null : lo20,
    };
    return v;
  }

  function sortAttr(c) { return SORTABLE[c.k] ? ' data-sort="' + c.k + '" title="Bấm để sắp xếp"' : ''; }
  function avgVol(bars) {
    const v = bars.map((b) => b.volume).filter((x) => x > 0);
    return v.length >= 10 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  function hiOf(bars) { let h = null; bars.forEach((b) => { if (b && b.high > 0 && (h == null || b.high > h)) h = b.high; }); return bars.length >= 20 ? h : null; }
  function loOf(bars) { let l = null; bars.forEach((b) => { if (b && b.low > 0 && (l == null || b.low < l)) l = b.low; }); return bars.length >= 20 ? l : null; }
  function round2(x) { return Math.round(x * 100) / 100; }
  function maxOf(a, b) { return a == null ? b : b == null ? a : Math.max(a, b); }
  function minOf(a, b) { return a == null ? b : b == null ? a : Math.min(a, b); }
  // Bộ định dạng số dựng sẵn: toLocaleString kèm tùy chọn dựng Intl.NumberFormat mới mỗi lần gọi (~50 lần chậm hơn),
  // mà bảng giá định dạng lại hàng nghìn ô mỗi giây khi có giá realtime.
  const NF2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NF1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const NF1MAX = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
  function fp(p) { return p == null || !isFinite(p) ? '' : NF2.format(p); }
  function fpct(p) { return NF2.format(p); }
  function fv(v) { return v == null || !isFinite(v) ? '' : Math.round(v).toLocaleString('vi-VN'); }

  VST.PriceTable = PriceTable;
})();
