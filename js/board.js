// Danh mục theo dõi (cột phải Đồ thị kỹ thuật, kiểu watchlist TradingView: Mã, Giá, +/-, %), dựa trên nến ngày gần nhất.
window.VST = window.VST || {};

(function () {
  // Chỉ cần vài phiên gần nhất để tính giá, thay đổi và khối lượng.
  const BOARD_TF = { label: 'Ngày', resolution: 'D', days: 15 };

  class PriceBoard {
    // opts.onRemove(mã): bấm × ở dòng (danh mục sửa được). Không truyền thì không hiện nút ×.
    constructor(tbody, source, onSelect, opts) {
      this.tbody = tbody;
      this.source = source;
      this.onSelect = onSelect;
      this.onRemove = (opts && opts.onRemove) || null;
      this.active = null;
      this.decimals = (opts && opts.decimals) || null;
      // Sắp xếp theo cột như watchlist TradingView: opts.head = <thead>; chạm tiêu đề: giảm dần → tăng dần → thứ tự danh mục.
      this.sort = watchlist.cleanSort(opts && opts.sort);
      this.onSortChange = (opts && opts.onSortChange) || null;
      this.head = (opts && opts.head) || null;
      this._sortTimer = null;
      if (this.head) {
        this.head.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-sort]');
          if (!b) return;
          this.setSort(watchlist.nextSort(this.sort, b.dataset.sort));
          if (this.onSortChange) this.onSortChange(this.sort);
        });
        this._renderHead();
      }
      tbody.addEventListener('click', (e) => {
        const del = e.target.closest('.wl-del');
        if (del && this.onRemove) { e.stopPropagation(); this.onRemove(del.dataset.symbol); return; }
        const tr = e.target.closest('tr[data-symbol]');
        if (tr) this.onSelect(tr.dataset.symbol);
      });
    }

    // Trả về danh sách lỗi (nếu có) để app hiển thị thông báo.
    async refresh(symbols) {
      const token = this._token = (this._token || 0) + 1;
      const res = await this.source.getHistoryBatch(symbols, BOARD_TF);
      if (token !== this._token) return []; // danh mục đã đổi trong lúc tải: lượt mới sẽ vẽ
      const rows = [];
      const errors = [];
      const del = !!this.onRemove;
      symbols.forEach((sym, i) => {
        const r = res[sym];
        if (!r || r.error) { const err = (r && r.error) || new Error('Không có dữ liệu'); errors.push(err); rows.push(errorRow(sym, err, del, i)); return; }
        rows.push(dataRow(sym, r.bars, del, i));
      });
      this.tbody.innerHTML = rows.length ? rows.join('')
        : '<tr><td colspan="' + (del ? 5 : 4) + '" class="dim center">Danh mục trống. Thêm mã ở ô phía trên.</td></tr>';
      this.setActive(this.active);
      this._resort();
      return errors;
    }

    setSort(sort) {
      this.sort = watchlist.cleanSort(sort);
      this._renderHead();
      this._resort();
    }

    _renderHead() {
      if (!this.head) return;
      this.head.querySelectorAll('button[data-sort]').forEach((b) => {
        const on = this.sort.key === b.dataset.sort;
        const th = b.closest('th');
        b.querySelector('.wl-arrow').textContent = on ? (this.sort.dir > 0 ? '▲' : '▼') : '';
        if (th) th.setAttribute('aria-sort', on ? (this.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
      });
    }

    // Xếp lại các dòng đang có theo cột đã chọn (không tải lại); không chọn cột = đúng thứ tự danh mục đã lưu.
    _resort() {
      const trs = Array.from(this.tbody.querySelectorAll('tr[data-symbol]'));
      if (trs.length < 2) return;
      const rows = trs.map((tr, i) => ({
        symbol: tr.dataset.symbol, i: Number(tr.dataset.i != null ? tr.dataset.i : i),
        price: tr.dataset.px != null ? Number(tr.dataset.px) : null,
        chg: tr.dataset.chg != null ? Number(tr.dataset.chg) : null,
        pct: tr.dataset.pct != null ? Number(tr.dataset.pct) : null,
      }));
      const order = watchlist.sortRows(rows, this.sort);
      const same = order.every((r, k) => r.symbol === trs[k].dataset.symbol);
      if (same) return;
      const by = {};
      trs.forEach((tr) => { by[tr.dataset.symbol] = tr; });
      order.forEach((r) => this.tbody.appendChild(by[r.symbol]));
    }

    // Giá khớp realtime (tin SSI đã đọc: price, change, pct) → cập nhật dòng của mã, không tải lại cả bảng.
    pushQuote(q) {
      if (!q || !(q.price > 0)) return;
      const tr = this.tbody.querySelector('tr[data-symbol="' + q.symbol + '"]');
      if (!tr) return;
      const tds = tr.querySelectorAll('td.num');
      if (tds.length < 3) return;
      const cls = limitCls(q.symbol, q.price, q.price - q.change, q.change > 0 ? 'up' : q.change < 0 ? 'down' : 'ref');
      const sign = q.change > 0 ? '+' : '';
      const vals = [VST.fmtPrice(q.price), sign + VST.fmtPrice(q.change), sign + VST.fmtPct(q.pct) + '%'];
      const prev = Number(tr.dataset.px);
      tds.forEach((td, i) => { if (i < 3) { td.className = 'num ' + cls; td.textContent = vals[i]; } });
      // Nháy màu ô giá khi giá khớp đổi: xanh lá = lên, đỏ = xuống.
      if (prev > 0 && q.price !== prev) { void tds[0].offsetWidth; tds[0].classList.add(q.price > prev ? 'px-flash-up' : 'px-flash-down'); }
      tr.dataset.px = q.price;
      tr.dataset.chg = q.change;
      tr.dataset.pct = q.pct;
      // Giá đổi liên tục: xếp lại tối đa 1 lần / 2 giây để dòng không nhảy liên tục.
      if (this.sort.key && this.sort.key !== 'symbol' && !this._sortTimer) {
        this._sortTimer = setTimeout(() => { this._sortTimer = null; this._resort(); }, 2000);
      }
    }

    setActive(symbol) {
      this.active = symbol;
      this.tbody.querySelectorAll('tr').forEach((tr) => {
        tr.classList.toggle('active', tr.dataset.symbol === symbol);
      });
    }
  }

  function delCell(sym, del) {
    return del ? '<td class="wl-x"><button type="button" class="wl-del" data-symbol="' + sym + '" title="Bỏ ' + sym +
      ' khỏi danh mục" aria-label="Bỏ ' + sym + ' khỏi danh mục">×</button></td>' : '';
  }

  // Mã hiển thị (cổ phiếu Mỹ lưu nội bộ khác mã gốc, ví dụ CATUS = CAT).
  // Tên công ty khi rê chuột vào mã (VST.companyNames, cổ phiếu VN).
  // Kèm "Theo dõi từ dd/mm, giá +x%" khi biết ngày thêm mã vào danh mục (VST.watchStore.since / sinceRef, js/watch-store.js).
  function nameTip(sym, bars) {
    // Danh mục chỉ tải 15 phiên: thêm lâu hơn thì chỉ ghi ngày, không có %.
    const WS = VST.watchStore, t = WS && WS.since ? WS.since()[sym] : 0, ref = t > 0 && WS.sinceRef && bars && bars.length ? WS.sinceRef(t, bars) : null;
    const g = ref ? bars[bars.length - 1].close / ref.close - 1 : 0, d0 = new Date((t || 0) + 7 * 3600000);
    const st = ref ? 'Theo dõi từ ' + ref.label + ', giá ' + (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'
      : t > 0 ? 'Theo dõi từ ' + String(d0.getUTCDate()).padStart(2, '0') + '/' + String(d0.getUTCMonth() + 1).padStart(2, '0') + '/' + d0.getUTCFullYear() : '';
    const cn = VST.companyNames && VST.companyNames.get(sym), n = [cn, st].filter(Boolean).join('\n');
    return n ? ' title="' + String(n).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) + '"' : '';
  }
  function shownSym(sym) { return VST.assets && VST.assets.display ? VST.assets.display(sym) : sym; }

  // Màu trần (tím) / sàn (xanh lam) như bảng giá cho cổ phiếu VN (sàn lấy từ VST.universe, giá trần/sàn VST.priceboard);
  // trang không nạp priceboard.js hoặc mã không phải cổ phiếu VN → màu tăng / giảm thường.
  function limitCls(sym, price, ref, fallback, time) {
    const pb = VST.priceboard, info = VST.universe && VST.universe.info && VST.universe.info[sym];
    if (!pb || !info || !(price > 0) || !(ref > 0)) return fallback;
    const lim = pb.priceLimits(ref, VST.exchanges ? VST.exchanges.of(sym, info.exchange, time) : info.exchange); // sàn vào ngày của nến
    return pb.priceClass(price, ref, lim.ceil, lim.floor) || fallback;
  }

  // Mã đang nắm theo Nhật ký lệnh (VST.journalHolds, chỉ trang có nạp): chấm nhỏ cạnh mã, rê chuột xem giá vốn, lãi lỗ tạm tính.
  function heldMark(sym, price) {
    const JH = VST.journalHolds, map = JH && JH.get(), p = map && map[sym];
    if (!p) return '';
    const f = (x, d) => Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    const m = JH.mark(p, price);
    const pnl = m ? ' · lãi lỗ tạm tính ' + (m.pnl > 0 ? '+' : m.pnl < 0 ? '−' : '') + f(Math.abs(m.pnl) / 1e6, 2) + ' tr (' + (m.pct > 0 ? '+' : m.pct < 0 ? '−' : '') + f(Math.abs(m.pct) * 100, 1) + '%)' : '';
    const tip = (p.side < 0 ? 'Đang bán khống ' : 'Đang nắm ') + f(p.qty, 0) + ' CP · giá vốn ' + f(p.avgFee, 2) + pnl + ' (Nhật ký lệnh)';
    return ' <i class="wl-held ' + (m && m.pnl < 0 ? 'down' : 'up') + '" title="' + tip + '" aria-label="' + tip + '">●</i>';
  }

  function dataRow(sym, bars, del, i) {
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    const chg = prev ? last.close - prev.close : 0;
    const pct = prev && prev.close ? (chg / prev.close) * 100 : 0;
    const cls = limitCls(sym, last.close, prev && prev.close, chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref', last.time);
    const sign = chg > 0 ? '+' : '';
    return '<tr data-symbol="' + sym + '" data-i="' + (i || 0) + '" data-px="' + last.close + '" data-chg="' + chg + '" data-pct="' + pct + '">' +
      '<td class="sym"' + nameTip(sym, bars) + '>' + shownSym(sym) + heldMark(sym, last.close) + '</td>' +
      '<td class="num ' + cls + '">' + VST.fmtPrice(last.close) + '</td>' +
      '<td class="num ' + cls + '">' + sign + VST.fmtPrice(chg) + '</td>' +
      '<td class="num ' + cls + '">' + sign + VST.fmtPct(pct) + '%</td>' +
      delCell(sym, del) + '</tr>';
  }

  function errorRow(sym, err, del, i) {
    return '<tr data-symbol="' + sym + '" data-i="' + (i || 0) + '" title="' + escapeAttr(err.message) + '">' +
      '<td class="sym">' + shownSym(sym) + '</td>' +
      '<td class="num dim" colspan="3">Lỗi tải dữ liệu</td>' +
      delCell(sym, del) + '</tr>';
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  // Danh mục theo dõi sửa được (hàm thuần, kiểm thử tests/board.test.js). Lưu localStorage KEY; chưa lưu = mặc định.
  const WL_MAX = 100;
  const WL_RE = /^[A-Z0-9]{2,10}$/;
  const watchlist = {
    KEY: 'vst.board.v1',
    MAX: WL_MAX,
    clean: function (list, defaults) {
      if (!Array.isArray(list)) return (defaults || []).slice();
      const out = [];
      list.forEach(function (s) {
        const v = String(s || '').trim().toUpperCase();
        if (WL_RE.test(v) && out.indexOf(v) < 0 && out.length < WL_MAX) out.push(v);
      });
      return out;
    },
    // Trả { list, error }: thêm lên đầu danh mục như TradingView (mã mới dễ thấy).
    add: function (list, sym) {
      const v = String(sym || '').trim().toUpperCase();
      if (!WL_RE.test(v)) return { list: list, error: 'Mã không hợp lệ.' };
      if (list.indexOf(v) >= 0) return { list: list, error: v + ' đã có trong danh mục.' };
      if (list.length >= WL_MAX) return { list: list, error: 'Danh mục tối đa ' + WL_MAX + ' mã.' };
      return { list: [v].concat(list), error: null };
    },
    remove: function (list, sym) { return list.filter(function (s) { return s !== sym; }); },
    // Dán cả danh sách vào ô thêm mã: tách như VST.watchStore.split (js/watch-store.js).
    splitInput: function (text, isCode) { return VST.watchStore ? VST.watchStore.split(text, isCode) : null; },
    copyText: function (list) { return (Array.isArray(list) ? list : []).join(', '); },
    SORT_KEY: 'vst.board.sort.v1',
    SORT_COLS: ['symbol', 'price', 'chg', 'pct'],
    cleanSort: function (s) {
      const key = s && watchlist.SORT_COLS.indexOf(s.key) >= 0 ? s.key : '';
      return { key: key, dir: key && s.dir > 0 ? 1 : -1 };
    },
    // Chạm cùng cột: giảm dần → tăng dần → bỏ sắp xếp (Mã: tăng dần → giảm dần → bỏ). Cột khác: bắt đầu lại.
    nextSort: function (cur, key) {
      const c = watchlist.cleanSort(cur);
      const first = key === 'symbol' ? 1 : -1;
      if (c.key !== key) return { key: key, dir: first };
      if (c.dir === first) return { key: key, dir: -first };
      return { key: '', dir: -1 };
    },
    // rows: [{ symbol, i (thứ tự danh mục), price, chg, pct }]; dòng thiếu số liệu xuống cuối.
    sortRows: function (rows, sort) {
      const c = watchlist.cleanSort(sort);
      const out = rows.slice();
      out.sort(function (a, b) {
        if (!c.key) return a.i - b.i;
        if (c.key === 'symbol') return c.dir * String(a.symbol).localeCompare(String(b.symbol)) || a.i - b.i;
        const x = a[c.key], y = b[c.key];
        const nx = x == null || !isFinite(x), ny = y == null || !isFinite(y);
        if (nx || ny) return (nx ? 1 : 0) - (ny ? 1 : 0) || a.i - b.i;
        return c.dir * (x - y) || a.i - b.i;
      });
      return out;
    },
    // Thêm nhiều mã (vd. kết quả Lọc mã) lên đầu theo thứ tự đưa vào, bỏ mã đã có / không hợp lệ, dừng khi đủ MAX.
    // Trả { list, added: [mã đã thêm], skipped: số mã đã có sẵn, full: số mã không thêm được vì đầy }.
    addMany: function (list, syms) {
      const base = Array.isArray(list) ? list.slice() : [];
      const added = [];
      let skipped = 0, full = 0;
      (syms || []).forEach(function (s) {
        const v = String(s || '').trim().toUpperCase();
        if (!WL_RE.test(v) || added.indexOf(v) >= 0) return;
        if (base.indexOf(v) >= 0) { skipped++; return; }
        if (base.length + added.length >= WL_MAX) { full++; return; }
        added.push(v);
      });
      return { list: added.concat(base), added: added, skipped: skipped, full: full };
    },
  };

  VST.PriceBoard = PriceBoard;
  VST.watchlist = watchlist;
})();
