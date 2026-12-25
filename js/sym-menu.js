// Menu chuột phải trên mã (máy tính): bấm chuột phải (hoặc phím menu trên bàn phím) vào phần tử có data-sym / data-symbol
// → menu nhỏ: Đồ thị kỹ thuật, Tổng quan mã, Phân tích hội chẩn, Thêm vào danh mục theo dõi, Đặt cảnh báo giá, Ghi lệnh, Khám nhanh, Sao chép mã.
// Giữ Shift khi bấm chuột phải để mở menu gốc của trình duyệt. Màn cảm ứng: giữ ngón tay lên mã để mở cùng menu. Trang Coin bỏ qua (mã coin cần đổi sang cặp giao dịch).
// Danh mục theo dõi: localStorage 'vst.board.v1' = { list } (chung với Đồ thị kỹ thuật, js/board.js).
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const SYM_RE = /^[A-Z0-9]{2,12}$/;
  const WL_KEY = 'vst.board.v1', WL_MAX = 100, WL_RE = /^[A-Z0-9]{2,10}$/;

  // Danh sách mục cho một mã theo thị trường của trang. watched = mã đã có trong danh mục theo dõi (hiện "Bỏ khỏi…").
  // Hàm thuần để kiểm thử.
  function items(sym, market, watched) {
    const s = String(sym || '').trim().toUpperCase();
    if (!SYM_RE.test(s) || market === 'cr') return [];
    const q = encodeURIComponent(s);
    const out = [{ id: 'chart', label: 'Mở Đồ thị kỹ thuật', url: 'dashboard.html?symbol=' + q }];
    if (market === 'us') out.push({ id: 'overview', label: 'Tổng quan mã', url: 'us.html?symbol=' + q });
    else if (market !== 'fx') {
      out.push({ id: 'overview', label: 'Tổng quan mã', url: 'overview.html?symbol=' + q });
      out.push({ id: 'analysis', label: 'Phân tích hội chẩn', url: 'dashboard.html?symbol=' + q + '&tab=analysis' });
      if (WL_RE.test(s)) out.push(watched ? { id: 'unwatch', label: 'Bỏ khỏi danh mục theo dõi' } : { id: 'watch', label: 'Thêm vào danh mục theo dõi' });
      if (/^[A-Z0-9]{3}$/.test(s)) out.push({ id: 'alert', label: 'Đặt cảnh báo giá…' });
      out.push({ id: 'journal', label: 'Ghi lệnh vào Nhật ký', url: 'journal.html?symbol=' + q });
    }
    out.push({ id: 'lab', label: 'Khám nhanh (Phòng phân tích)', url: (market === 'us' ? 'us-lab' : market === 'fx' ? 'fx-lab' : 'lab') + '.html?symbol=' + q });
    out.push({ id: 'note', label: 'Ghi chú cho ' + s + '…' });
    out.push({ id: 'copy', label: 'Sao chép mã ' + s });
    return out;
  }

  // Mã trong link nội bộ: 'dashboard.html?symbol=HPG&tab=x' → 'HPG' (chỉ trang .html cùng web). Hàm thuần.
  function hrefSymbol(href) {
    const m = /^(?:\.\/)?[a-z0-9-]+\.html\?(?:[^#]*&)?symbol=([^&#]+)/i.exec(String(href || ''));
    if (!m) return '';
    let v = '';
    try { v = decodeURIComponent(m[1]); } catch (e) { v = m[1]; }
    v = v.trim().toUpperCase();
    return SYM_RE.test(v) ? v : '';
  }

  // Thêm mã lên đầu danh mục; trả { list, msg }. Hàm thuần.
  function addWatch(list, sym) {
    const s = String(sym || '').toUpperCase();
    const cur = (Array.isArray(list) ? list : []).map((x) => String(x || '').toUpperCase()).filter((x, i, a) => WL_RE.test(x) && a.indexOf(x) === i);
    if (cur.indexOf(s) >= 0) return { list: cur, msg: s + ' đã có trong danh mục theo dõi.' };
    if (cur.length >= WL_MAX) return { list: cur, msg: 'Danh mục theo dõi tối đa ' + WL_MAX + ' mã.' };
    return { list: [s].concat(cur), msg: 'Đã thêm ' + s + ' vào danh mục theo dõi.' };
  }

  // Ghi chú theo mã (chỉ lưu trên máy): { MÃ: { text, at } }, tối đa NOTE_MAX mã, mỗi ghi chú ≤ NOTE_LEN ký tự. Hàm thuần.
  const NOTE_KEY = 'vst.symnotes.v1', NOTE_MAX = 300, NOTE_LEN = 500;
  function setNote(map, sym, text, now) {
    const out = Object.assign({}, map || {});
    const s = String(sym || '').toUpperCase();
    const t = String(text || '').replace(/\r/g, '').trim().slice(0, NOTE_LEN);
    if (!SYM_RE.test(s)) return out;
    if (!t) { delete out[s]; return out; }
    out[s] = { text: t, at: now || 0 };
    const keys = Object.keys(out);
    if (keys.length > NOTE_MAX) keys.sort((a, b) => (out[a].at || 0) - (out[b].at || 0)).slice(0, keys.length - NOTE_MAX).forEach((k) => delete out[k]);
    return out;
  }

  // Tóm tắt nến ngày cho thẻ xem nhanh: giá cuối, thay đổi so với phiên trước, % 1 tháng / 3 tháng, KL so với TB 20 phiên. Hàm thuần.
  // share (0–1, mặc định 1): phần KL cả phiên đã khớp nếu nến cuối là phiên đang chạy → KL/TB20 so cùng giờ (KL / share / TB20).
  function summary(bars, share) {
    const b = (bars || []).filter((x) => x && isFinite(x.close) && x.close > 0);
    if (!b.length) return null;
    const last = b[b.length - 1], prev = b.length > 1 ? b[b.length - 2] : null;
    const back = (n) => (b.length > n ? b[b.length - 1 - n].close : null);
    const pct = (a) => (a ? (last.close / a - 1) * 100 : null);
    const vols = b.slice(-21, -1).map((x) => x.volume || 0);
    const avg = vols.length ? vols.reduce((a, v) => a + v, 0) / vols.length : 0;
    return {
      time: last.time, close: last.close,
      chg: prev ? last.close - prev.close : null, pct: prev ? pct(prev.close) : null,
      m1: pct(back(21)), m3: pct(back(63)),
      volRatio: avg > 0 && !(share < 0.1) ? (last.volume || 0) / (share > 0 && share < 1 ? share : 1) / avg : null,
      volEst: share > 0 && share < 1,
      closes: b.slice(-63).map((x) => x.close),
    };
  }
  // Đường giá SVG (viewBox 0 0 w h). Hàm thuần.
  function spark(closes, w, h) {
    const c = (closes || []).filter((x) => isFinite(x));
    if (c.length < 2) return '';
    const lo = Math.min.apply(null, c), hi = Math.max.apply(null, c), r = hi - lo || 1;
    return c.map((v, i) => (i ? 'L' : 'M') + (i / (c.length - 1) * w).toFixed(1) + ' ' + (h - 2 - (v - lo) / r * (h - 4)).toFixed(1)).join(' ');
  }

  // Bảng (mảng hàng, mỗi hàng mảng ô chữ) → TSV (tab, xuống dòng; dán thẳng vào Excel) / CSV (dấu phẩy, ngoặc kép khi cần). Hàm thuần.
  function toTsv(rows) { return rows.map((r) => r.map((c) => String(c).replace(/[\t\n\r]+/g, ' ')).join('\t')).join('\n'); }
  function toCsv(rows) {
    return rows.map((r) => r.map((c) => { const v = String(c); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\r\n');
  }

  VST.symMenu = { items: items, addWatch: addWatch, summary: summary, spark: spark, toTsv: toTsv, toCsv: toCsv, setNote: setNote, hrefSymbol: hrefSymbol };
  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  let menu = null, back = null, toastTimer = 0;

  function market() { return (document.documentElement.getAttribute('data-market') || 'vn').toLowerCase(); }
  // Phần tử chỉ một mã: data-sym / data-symbol, hoặc link tới trang có ?symbol= (vd. dashboard.html?symbol=HPG).
  const SYM_SEL = '[data-sym], [data-symbol], a[href*="symbol="]';
  function symOf(el) {
    const v = el.getAttribute('data-sym') || el.getAttribute('data-symbol');
    if (v) return v;
    if (el.tagName === 'A') return hrefSymbol(el.getAttribute('href'));
    return '';
  }

  function toast(text) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function close(refocus) {
    if (!menu) return;
    menu.remove();
    menu = null;
    if (refocus && back && back.focus) { try { back.focus(); } catch (e) { /* bỏ qua */ } }
    back = null;
  }

  function run(it, sym) {
    close(false);
    if (it.url) {
      if (VST.nav && VST.nav.open) VST.nav.open(it.url); else window.location.href = it.url;
    } else if (it.id === 'copy') {
      const done = () => toast('Đã sao chép ' + sym + '.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(sym).then(done, () => toast('Không sao chép được.'));
      else toast('Trình duyệt không cho sao chép.');
    } else if (it.id === 'note') {
      openNote(sym);
    } else if (it.id === 'alert') {
      openAlert(sym);
    } else if (it.id === 'watch' || it.id === 'unwatch') {
      const cur = watchList();
      const r = it.id === 'watch' ? addWatch(cur, sym) : { list: cur.filter((x) => x !== sym), msg: 'Đã bỏ ' + sym + ' khỏi danh mục theo dõi.' };
      try { localStorage.setItem(WL_KEY, JSON.stringify({ list: r.list })); } catch (e) { toast('Không lưu được danh mục (bộ nhớ trình duyệt đầy).'); return; }
      // Sự kiện storage chỉ tới các trang khác: báo cho chính trang này (Bảng giá, Đồ thị kỹ thuật, ngăn nổi) để đọc lại, khỏi ghi đè mất mã.
      try { window.dispatchEvent(new CustomEvent('vst:watch')); } catch (e) { /* bỏ qua */ }
      toast(r.msg);
    }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function notes() { try { const v = JSON.parse(localStorage.getItem(NOTE_KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function noteOf(sym) { const n = notes()[sym]; return n && n.text ? n : null; }
  function openNote(sym, onSaved) {
    const old = noteOf(sym);
    const dlg = document.createElement('div');
    dlg.className = 'sym-note';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', 'Ghi chú cho ' + sym);
    dlg.innerHTML = '<form class="sym-note-box"><div class="sym-note-h"><b>Ghi chú cho ' + esc(sym) + '</b><span>Chỉ lưu trên máy này</span></div>' +
      '<textarea maxlength="' + NOTE_LEN + '" rows="5" placeholder="Vd. chờ về vùng 25–26, theo dõi KQKD quý 4…">' + esc(old ? old.text : '') + '</textarea>' +
      '<div class="sym-note-act">' + (old ? '<button type="button" class="btn btn-sm btn-danger" data-act="del">Xóa ghi chú</button>' : '') +
      '<span class="sym-note-sp"></span><button type="button" class="btn btn-sm" data-act="cancel">Hủy</button>' +
      '<button type="submit" class="btn btn-sm btn-primary">Lưu</button></div></form>';
    document.body.appendChild(dlg);
    const ta = dlg.querySelector('textarea');
    const done = () => { dlg.remove(); };
    const save = (text) => {
      const m = setNote(notes(), sym, text, Date.now());
      try { localStorage.setItem(NOTE_KEY, JSON.stringify(m)); } catch (e) { toast('Không lưu được ghi chú (bộ nhớ trình duyệt đầy).'); return; }
      cache.delete('note:' + sym);
      toast(String(text || '').trim() ? 'Đã lưu ghi chú cho ' + sym + '.' : 'Đã xóa ghi chú của ' + sym + '.');
      done();
      if (typeof onSaved === 'function') { try { onSaved(); } catch (e) { /* bỏ qua */ } }
    };
    dlg.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); save(ta.value); });
    dlg.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (e.target === dlg || (a && a.dataset.act === 'cancel')) done();
      else if (a && a.dataset.act === 'del') save('');
    });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(ta.value); }
    });
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  // Đặt cảnh báo giá cho cổ phiếu VN ngay từ menu (danh sách chung 'vst.pricealerts.v1': khung web kiểm theo giá realtime ở mọi trang,
  // xem / bật lại ở Quant → Cảnh báo). Giá theo nghìn đồng; gõ theo đồng (25400) thì tự đổi.
  const ALERT_KEY = 'vst.pricealerts.v1', ALERT_MAX = 50;
  const ALERT_OPS = [['gte', 'Giá ≥'], ['lte', 'Giá ≤'], ['pctUp', 'Tăng từ (%)'], ['pctDown', 'Giảm từ (%)']];
  function alerts() { try { const v = JSON.parse(localStorage.getItem(ALERT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  // Trang khác gọi được hộp thoại ghi chú / cảnh báo giá (vd. nút ở Tổng quan mã, hộp chi tiết Bảng giá).
  VST.symMenu.openNote = function (sym, onSaved) { openNote(String(sym || '').toUpperCase(), onSaved); };
  VST.symMenu.openAlert = function (sym) { if (/^[A-Z0-9]{3}$/.test(String(sym || '').toUpperCase())) openAlert(String(sym).toUpperCase()); };
  // Mức gợi ý cho hộp cảnh báo (cổ phiếu Việt Nam, khi trang có VST.VndirectSource): đỉnh và đáy 20 phiên trước phiên cuối.
  // Chỉ gợi ý mức còn phía trước giá đóng cửa gần nhất (đỉnh cao hơn giá, đáy thấp hơn giá), bấm để điền điều kiện và mức.
  function levels(sym, dlg, sel, inp) {
    const box = dlg.querySelector('.sym-alert-lv');
    if (!box || !VST.VndirectSource || !(VST.universe && VST.universe.info && VST.universe.info[sym])) return;
    new VST.VndirectSource({ batchSize: 1 }).getHistory(sym, { label: 'Ngày', resolution: 'D', days: 45 }).then((bars) => {
      if (!dlg.isConnected || !bars || bars.length < 21) return;
      const last = bars[bars.length - 1].close, prev = bars.slice(-21, -1);
      const hi = Math.max.apply(null, prev.map((b) => b.high)), lo = Math.min.apply(null, prev.map((b) => b.low));
      const fmt = (v) => Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
      const chips = [];
      if (hi > last) chips.push('<button type="button" class="chip" data-op="gte" data-v="' + hi + '" title="Báo khi giá vượt lên giá cao nhất 20 phiên trước">Vượt đỉnh 20 phiên ' + fmt(hi) + '</button>');
      if (lo < last) chips.push('<button type="button" class="chip" data-op="lte" data-v="' + lo + '" title="Báo khi giá thủng giá thấp nhất 20 phiên trước">Thủng đáy 20 phiên ' + fmt(lo) + '</button>');
      if (!chips.length) return;
      box.innerHTML = chips.join('');
      box.hidden = false;
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-op]');
        if (!b) return;
        sel.value = b.dataset.op; sel.dispatchEvent(new Event('change'));
        inp.value = fmt(Number(b.dataset.v)); inp.focus();
      });
    }).catch(() => {});
  }
  // Hạn của cảnh báo (VST.priceAlerts.untilAfter, như ô "Hết hạn" ở Quant → Cảnh báo).
  const UNTILS = [['', 'Không hết hạn'], ['1', 'Hết phiên hôm nay'], ['5', 'Sau 1 tuần'], ['10', 'Sau 2 tuần'], ['21', 'Sau 1 tháng']];
  const UNTIL_OK = () => !!(VST.priceAlerts && VST.priceAlerts.untilAfter);
  function openAlert(sym) {
    const mine = alerts().filter((a) => a && a.symbol === sym && !a.firedAt && !(VST.priceAlerts && VST.priceAlerts.expired && VST.priceAlerts.expired(a)));
    const dlg = document.createElement('div');
    dlg.className = 'sym-note';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', 'Cảnh báo giá ' + sym);
    const lbl = (op) => (ALERT_OPS.find((o) => o[0] === op) || [op, op])[1].replace(' (%)', '');
    const fmtV = (v) => Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    dlg.innerHTML = '<form class="sym-note-box"><div class="sym-note-h"><b>Cảnh báo giá ' + esc(sym) + '</b><span>Báo một lần khi giá khớp chạm mức</span></div>' +
      '<div class="sym-alert-row"><select class="input" aria-label="Điều kiện">' + ALERT_OPS.map((o) => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select>' +
      '<input class="input" inputmode="decimal" placeholder="Giá, nghìn đồng" aria-label="Mức"></div><div class="sym-alert-lv" hidden></div>' +
      (UNTIL_OK() ? '<label class="sym-alert-until"><span>Hết hạn</span><select class="input" aria-label="Hết hạn">' + UNTILS.map((u) => '<option value="' + u[0] + '">' + u[1] + '</option>').join('') + '</select></label>' : '') +
      (mine.length ? '<p class="sym-alert-has">Đang chờ: ' + mine.slice(0, 4).map((a) => esc(lbl(a.op) + ' ' + fmtV(a.value) + (/^pct/.test(a.op) ? '%' : ''))).join(', ') + (mine.length > 4 ? '…' : '') + '</p>' : '') +
      '<p class="sym-alert-err" role="alert"></p>' +
      '<div class="sym-note-act"><span class="sym-note-sp"></span><button type="button" class="btn btn-sm" data-act="cancel">Hủy</button>' +
      '<button type="submit" class="btn btn-sm btn-primary">Đặt cảnh báo</button></div></form>';
    document.body.appendChild(dlg);
    const sel = dlg.querySelector('select'), inp = dlg.querySelector('input'), err = dlg.querySelector('.sym-alert-err'), uSel = dlg.querySelector('.sym-alert-until select');
    const done = () => { dlg.remove(); };
    sel.addEventListener('change', () => { inp.placeholder = /^pct/.test(sel.value) ? 'Mức %, vd. 5' : 'Giá, nghìn đồng'; });
    dlg.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      let v = Number(String(inp.value).trim().replace(/\./g, '').replace(',', '.'));
      if (/^\d{1,3}\.\d{1,2}$/.test(String(inp.value).trim())) v = Number(String(inp.value).trim()); // gõ 25.4 kiểu dấu chấm thập phân
      if (!(v > 0) || !isFinite(v)) { err.textContent = 'Nhập mức lớn hơn 0.'; inp.focus(); return; }
      if (!/^pct/.test(sel.value) && v >= 1000) v = Math.round(v) / 1000; // gõ theo đồng
      const list = alerts();
      if (list.length >= ALERT_MAX) { err.textContent = 'Tối đa ' + ALERT_MAX + ' cảnh báo giá. Xóa bớt ở Quant → Cảnh báo.'; return; }
      const now = Date.now();
      const un = uSel && uSel.value && UNTIL_OK() ? VST.priceAlerts.untilAfter(+uSel.value, now) : 0;
      list.unshift(Object.assign({ id: sym + '-' + now, symbol: sym, op: sel.value, value: v, note: '', created: now, firedAt: 0, firedPrice: 0 }, un ? { until: un } : {}));
      try { localStorage.setItem(ALERT_KEY, JSON.stringify(list)); } catch (x) { err.textContent = 'Không lưu được (bộ nhớ trình duyệt đầy).'; return; }
      try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (x) { /* bỏ qua */ }
      toast('Đã đặt cảnh báo: ' + sym + ' ' + lbl(sel.value) + ' ' + fmtV(v) + (/^pct/.test(sel.value) ? '%' : '') + (un ? ', hết hạn sau ' + uSel.selectedOptions[0].textContent.replace(/^Sau /, '').replace('Hết phiên hôm nay', 'phiên hôm nay') : '') + '.');
      done();
    });
    dlg.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (e.target === dlg || (a && a.dataset.act === 'cancel')) done();
    });
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    inp.focus();
    levels(sym, dlg, sel, inp);
  }

  function watchList() {
    if (VST.watchStore) return VST.watchStore.list();
    let saved = null;
    try { const v = JSON.parse(localStorage.getItem(WL_KEY)); saved = v && Array.isArray(v.list) ? v.list : null; } catch (e) { saved = null; }
    return saved || (VST.config && VST.config.boardSymbols) || [];
  }

  function open(el, x, y) {
    const sym = String(symOf(el)).trim().toUpperCase();
    const list = items(sym, market(), watchList().indexOf(sym) >= 0);
    if (!list.length) return false;
    return showMenu(VST.assets && VST.assets.display ? VST.assets.display(sym) : sym, list, x, y, el, (it) => run(it, sym));
  }

  function showMenu(title, list, x, y, el, pick) {
    close(false);
    back = el;
    menu = document.createElement('div');
    menu.className = 'sym-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', title);
    menu.innerHTML = '<div class="sym-menu-h">' + esc(title) + '</div>' +
      list.map((it, i) => '<button type="button" role="menuitem" data-i="' + i + '" tabindex="-1">' + esc(it.label) + '</button>').join('');
    document.body.appendChild(menu);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) { const it = list[Number(b.getAttribute('data-i'))]; close(false); pick(it); }
    });
    menu.addEventListener('keydown', (e) => {
      const btns = Array.prototype.slice.call(menu.querySelectorAll('[data-i]'));
      const k = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = btns.length;
        btns[(k + (e.key === 'ArrowDown' ? 1 : n - 1) + n) % n].focus();
      } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
    });
    const first = menu.querySelector('[data-i]');
    if (first) first.focus({ preventScroll: true });
    return true;
  }

  // Chuột phải vào hàng tiêu đề của một bảng trong thẻ → sao chép cả bảng (dán vào Excel) hoặc tải CSV.
  function tableMenu(e) {
    const th = e.target.closest && e.target.closest('thead');
    const table = th && th.closest('table');
    if (!table || !table.closest('.panel, .fa-side, .pb-wrap, main') || table.closest('[data-no-copy]')) return false;
    const rows = tableRows(table);
    if (rows.length < 2) return false;
    const list = [
      { id: 'tsv', label: 'Sao chép bảng (dán vào Excel)' },
      { id: 'csv', label: 'Tải bảng thành CSV' },
    ];
    const title = 'Bảng · ' + (rows.length - 1) + ' dòng';
    return showMenu(title, list, e.clientX, e.clientY, th, (it) => {
      if (it.id === 'tsv') {
        const text = toTsv(rows);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast('Đã sao chép ' + (rows.length - 1) + ' dòng.'), () => toast('Không sao chép được.'));
        else toast('Trình duyệt không cho sao chép.');
      } else {
        const blob = new Blob(['\ufeff' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'bang-' + (document.documentElement.getAttribute('data-page') || 'du-lieu') + '_' + new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    });
  }
  function tableRows(table) {
    const out = [];
    Array.prototype.forEach.call(table.rows, (tr) => {
      if (tr.classList.contains('vt-pad') || tr.offsetParent === null) return;
      out.push(Array.prototype.map.call(tr.cells, (c) => (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim()));
    });
    return out;
  }

  document.addEventListener('contextmenu', (e) => {
    if (e.shiftKey || !fine.matches) return;
    if (e.target && e.target.closest && !e.target.closest(SYM_SEL) && tableMenu(e)) { e.preventDefault(); return; }
    const el = e.target && e.target.closest ? e.target.closest(SYM_SEL) : null;
    if (!el || el.closest('input, textarea, [contenteditable="true"]')) return;
    let x = e.clientX, y = e.clientY;
    if (!x && !y) { const r = el.getBoundingClientRect(); x = r.left + 8; y = r.bottom + 2; } // mở bằng phím menu
    if (open(el, x, y)) e.preventDefault();
  });
  // Màn cảm ứng (điện thoại, máy tính bảng): giữ ngón tay ~0,55 giây trên mã → cùng menu. Kéo đi > 10px (cuộn) hoặc nhấc tay sớm thì
  // thôi; sau khi menu mở thì bỏ cú bấm và menu gốc của trình duyệt đi kèm lần giữ đó.
  const LP_MS = 550, LP_MOVE = 10;
  let lp = null, lpFired = 0;
  const lpCancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || fine.matches || menu) return;
    const el = e.target && e.target.closest ? e.target.closest(SYM_SEL) : null;
    if (!el || el.closest('input, textarea, select, [contenteditable="true"], .sym-menu')) return;
    lpCancel();
    const x = e.clientX, y = e.clientY;
    lp = { x: x, y: y, t: setTimeout(() => { lp = null; if (el.isConnected && open(el, x + 4, y + 12)) { lpFired = Date.now(); try { if (navigator.vibrate) navigator.vibrate(15); } catch (er) { /* bỏ qua */ } } }, LP_MS) };
  }, true);
  document.addEventListener('pointermove', (e) => { if (lp && (Math.abs(e.clientX - lp.x) > LP_MOVE || Math.abs(e.clientY - lp.y) > LP_MOVE)) lpCancel(); }, true);
  ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, lpCancel, true));
  window.addEventListener('scroll', lpCancel, true);
  document.addEventListener('click', (e) => { if (lpFired && Date.now() - lpFired < 800 && !(menu && menu.contains(e.target))) { e.preventDefault(); e.stopPropagation(); lpFired = 0; } }, true);
  document.addEventListener('contextmenu', (e) => { if ((lpFired && Date.now() - lpFired < 1500) || lp) e.preventDefault(); }, true);
  // ---------- Thẻ xem nhanh khi rê chuột vào mã (cổ phiếu / chỉ số VN, máy tính) ----------
  // Giữ chuột ~0,65 giây trên phần tử có data-sym / data-symbol → thẻ nhỏ: giá cuối, thay đổi, 1T / 3T, KL so với TB20, đường giá 3 tháng.
  // Nến ngày tải bằng VST.VndirectSource (nếu trang có data.js), nhớ 5 phút. Tắt: localStorage 'vst.symPreview' = 'off' (lệnh trong ô tìm nhanh).
  // Bỏ qua: Đồ thị kỹ thuật, Bảng giá, Bản đồ nhiệt / dòng tiền (đã có chú thích riêng), phần tử có title, vùng data-no-preview.
  const PREV_KEY = 'vst.symPreview';
  const cache = new Map();
  let card = null, pvTimer = 0, pvEl = null, pvSeq = 0, pvX = 0;
  function previewOn() { try { return localStorage.getItem(PREV_KEY) !== 'off'; } catch (e) { return true; } }
  function hideCard() { clearTimeout(pvTimer); pvEl = null; pvSeq++; if (card) card.hidden = true; }
  function fmt(v, d) { return v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function signed(v, d) { return v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + fmt(v, d); }
  function cls(v) { return v == null || !isFinite(v) || Math.abs(v) < 1e-9 ? 'ref' : v > 0 ? 'up' : 'down'; }
  async function bars(sym) {
    const hit = cache.get(sym);
    if (hit && Date.now() - hit.at < 300000) return hit.p;
    const src = new VST.VndirectSource();
    const p = src.getHistory(sym, { resolution: 'D', days: 140 });
    cache.set(sym, { at: Date.now(), p: p });
    p.catch(() => cache.delete(sym));
    return p;
  }
  function placeCard(el) {
    const r = el.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 4) top = Math.max(4, r.top - h - 6);
    const left = Math.max(4, Math.min(pvX ? pvX - 24 : r.left, window.innerWidth - w - 4));
    card.style.left = Math.round(left) + 'px'; card.style.top = Math.round(top) + 'px';
  }
  // Cổ phiếu VN có nến cuối là hôm nay (giờ VN): phần KL cả phiên đã khớp theo đường KL trong ngày VST.VOL_CURVE; còn lại 1.
  function liveShare(sym, list) {
    const curve = VST.VOL_CURVE, last = list && list[list.length - 1];
    if (!curve || !last || !(VST.universe && VST.universe.info && VST.universe.info[sym])) return 1;
    const now = new Date(Date.now() + 7 * 3600000), day = (t) => new Date(t * 1000 + 7 * 3600000).toISOString().slice(0, 10);
    if (day(last.time) !== now.toISOString().slice(0, 10)) return 1;
    const m = now.getUTCHours() * 60 + now.getUTCMinutes();
    if (m >= curve[curve.length - 1][0]) return 1;
    if (m <= curve[0][0]) return 0;
    for (let k = 1; k < curve.length; k++) {
      const a = curve[k - 1], c = curve[k];
      if (m <= c[0]) return a[1] + (c[1] - a[1]) * (m - a[0]) / (c[0] - a[0]);
    }
    return 1;
  }
  // Vị thế đang nắm theo Nhật ký lệnh (trang có nạp js/journal-holds.js): một dòng trong thẻ xem nhanh.
  function heldLine(sym, price) {
    const JH = VST.journalHolds, m = JH && JH.get(), p = m && m[sym];
    if (!p) return '';
    const k = JH.mark(p, price), f = (x, dg) => fmt(x, dg);
    return '<p class="sym-pv-held">' + (p.side < 0 ? 'Đang bán khống ' : 'Đang nắm ') + f(p.qty, 0) + ' CP · vốn ' + f(p.avgFee, 2) +
      (k ? ' · <b class="' + cls(k.pnl) + '">' + signed(k.pct * 100, 1) + '%</b>' : '') + '</p>';
  }
  function renderCard(sym, sm) {
    const info = VST.universe && VST.universe.info && VST.universe.info[sym];
    const d = sm && sm.close >= 1000 ? 0 : 2;
    const path = sm ? spark(sm.closes, 200, 44) : '';
    const tone = sm ? cls(sm.closes.length > 1 ? sm.close - sm.closes[0] : 0) : 'ref';
    const cn = info && VST.companyNames ? VST.companyNames.get(sym) : null;
    card.innerHTML = '<div class="sym-pv-h"><b>' + esc(sym) + '</b>' + (info ? '<span>' + esc((cn ? cn + ' · ' : '') + String(info.exchange || '').toUpperCase() + (info.sector ? ' · ' + info.sector : '')) + '</span>' : '') + '</div>' +
      (!sm ? '<p class="state-msg is-loading">Đang tải…</p>' :
        '<div class="sym-pv-px"><b class="' + cls(sm.chg) + '">' + fmt(sm.close, d) + '</b><span class="' + cls(sm.chg) + '">' + signed(sm.chg, d) + ' (' + signed(sm.pct, 2) + '%)</span></div>' +
        (path ? '<svg class="sym-pv-sp ' + tone + '" viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true"><path d="' + path + '"/></svg>' : '') +
        '<dl class="sym-pv-st"><div><dt>1 tháng</dt><dd class="' + cls(sm.m1) + '">' + signed(sm.m1, 1) + '%</dd></div>' +
        '<div><dt>3 tháng</dt><dd class="' + cls(sm.m3) + '">' + signed(sm.m3, 1) + '%</dd></div>' +
        '<div><dt>KL/TB20</dt><dd' + (sm.volEst ? ' title="Trong phiên: so với TB20 cùng giờ"' : '') + '>' + (sm.volRatio == null ? '–' : fmt(sm.volRatio, 1) + 'x') + '</dd></div></dl>' +
        heldLine(sym, sm.close) +
        (noteOf(sym) ? '<p class="sym-pv-note">' + esc(noteOf(sym).text.slice(0, 160)) + (noteOf(sym).text.length > 160 ? '…' : '') + '</p>' : '') +
        '<p class="sym-pv-f">Phiên ' + new Date(sm.time * 1000 + 7 * 3600000).toISOString().slice(0, 10).split('-').reverse().join('/') + ' · chuột phải để mở menu</p>');
  }
  async function showCard(el) {
    const sym = String(symOf(el)).trim().toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(sym)) return;
    const my = pvSeq;
    if (!card) { card = document.createElement('div'); card.className = 'sym-pv'; card.setAttribute('role', 'tooltip'); document.body.appendChild(card); }
    renderCard(sym, null); card.hidden = false; placeCard(el);
    try {
      const list = await bars(sym);
      const sm = summary(list, liveShare(sym, list));
      if (my !== pvSeq || pvEl !== el) return;
      if (!sm) { hideCard(); return; }
      renderCard(sym, sm); placeCard(el);
    } catch (e) { if (my === pvSeq) hideCard(); }
  }
  function previewable(el) {
    if (!el || !previewOn() || !VST.VndirectSource || market() !== 'vn') return false;
    const b = document.body;
    if (!b || b.classList.contains('fa') || b.classList.contains('pbpage') || b.classList.contains('auth-page')) return false;
    if (el.closest('.hm-map, .mf-map, .ov-flow-map, [data-no-preview], .sym-menu, .palette, dialog')) return false;
    if (el.hasAttribute('title') || el.hasAttribute('data-vst-tip')) return false;
    return !!symOf(el);
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches || menu) return;
    const el = e.target && e.target.closest ? e.target.closest(SYM_SEL) : null;
    if (el === pvEl) return;
    hideCard();
    if (!previewable(el)) return;
    pvEl = el;
    pvX = e.clientX;
    const my = pvSeq;
    pvTimer = setTimeout(() => { if (my === pvSeq && pvEl === el && el.isConnected) showCard(el); }, 650);
  }, true);
  document.addEventListener('pointerout', (e) => {
    if (!pvEl) return;
    const to = e.relatedTarget;
    if (to && (pvEl.contains(to))) return;
    hideCard();
  }, true);
  document.addEventListener('pointerdown', hideCard, true);
  document.addEventListener('contextmenu', hideCard, true);
  window.addEventListener('scroll', hideCard, true);
  window.addEventListener('blur', hideCard);

  // Bảng có dòng bấm được (tr[tabindex]): mũi tên lên / xuống chuyển dòng đang chọn, Home / End về đầu / cuối.
  document.addEventListener('keydown', (e) => {
    if (menu || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    const tr = document.activeElement;
    if (!tr || tr.tagName !== 'TR' || !tr.hasAttribute('tabindex')) return;
    const k = e.key;
    if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return;
    const rows = Array.prototype.filter.call(tr.parentNode.children, (r) => r.tagName === 'TR' && r.hasAttribute('tabindex') && r.offsetParent !== null);
    const i = rows.indexOf(tr);
    const j = k === 'Home' ? 0 : k === 'End' ? rows.length - 1 : i + (k === 'ArrowDown' ? 1 : -1);
    if (i < 0 || j < 0 || j >= rows.length || j === i) return;
    e.preventDefault();
    rows[j].focus();
    if (rows[j].scrollIntoView) rows[j].scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) close(false); }, true);
  window.addEventListener('scroll', () => close(false), true);
  window.addEventListener('blur', () => close(false));
  window.addEventListener('resize', () => close(false));
})();
