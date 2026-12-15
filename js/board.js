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
      symbols.forEach((sym) => {
        const r = res[sym];
        if (!r || r.error) { const err = (r && r.error) || new Error('Không có dữ liệu'); errors.push(err); rows.push(errorRow(sym, err, del)); return; }
        rows.push(dataRow(sym, r.bars, del));
      });
      this.tbody.innerHTML = rows.length ? rows.join('')
        : '<tr><td colspan="' + (del ? 5 : 4) + '" class="dim center">Danh mục trống. Thêm mã ở ô phía trên.</td></tr>';
      this.setActive(this.active);
      return errors;
    }

    // Giá khớp realtime (tin SSI đã đọc: price, change, pct) → cập nhật dòng của mã, không tải lại cả bảng.
    pushQuote(q) {
      if (!q || !(q.price > 0)) return;
      const tr = this.tbody.querySelector('tr[data-symbol="' + q.symbol + '"]');
      if (!tr) return;
      const tds = tr.querySelectorAll('td.num');
      if (tds.length < 3) return;
      const cls = q.change > 0 ? 'up' : q.change < 0 ? 'down' : 'ref';
      const sign = q.change > 0 ? '+' : '';
      const vals = [VST.fmtPrice(q.price), sign + VST.fmtPrice(q.change), sign + VST.fmtPct(q.pct) + '%'];
      const prev = Number(tr.dataset.px);
      tds.forEach((td, i) => { if (i < 3) { td.className = 'num ' + cls; td.textContent = vals[i]; } });
      // Nháy màu ô giá khi giá khớp đổi: xanh lá = lên, đỏ = xuống.
      if (prev > 0 && q.price !== prev) { void tds[0].offsetWidth; tds[0].classList.add(q.price > prev ? 'px-flash-up' : 'px-flash-down'); }
      tr.dataset.px = q.price;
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

  function dataRow(sym, bars, del) {
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    const chg = prev ? last.close - prev.close : 0;
    const pct = prev && prev.close ? (chg / prev.close) * 100 : 0;
    const cls = chg > 0 ? 'up' : chg < 0 ? 'down' : 'ref';
    const sign = chg > 0 ? '+' : '';
    return '<tr data-symbol="' + sym + '">' +
      '<td class="sym">' + sym + '</td>' +
      '<td class="num ' + cls + '">' + VST.fmtPrice(last.close) + '</td>' +
      '<td class="num ' + cls + '">' + sign + VST.fmtPrice(chg) + '</td>' +
      '<td class="num ' + cls + '">' + sign + VST.fmtPct(pct) + '%</td>' +
      delCell(sym, del) + '</tr>';
  }

  function errorRow(sym, err, del) {
    return '<tr data-symbol="' + sym + '" title="' + escapeAttr(err.message) + '">' +
      '<td class="sym">' + sym + '</td>' +
      '<td class="num dim" colspan="3">Lỗi tải dữ liệu</td>' +
      delCell(sym, del) + '</tr>';
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  // Danh mục theo dõi sửa được (hàm thuần, kiểm thử tests/board.test.js). Lưu localStorage KEY; chưa lưu = mặc định.
  const WL_MAX = 50;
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
