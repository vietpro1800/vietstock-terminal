// Tab Nhật ký lệnh của Danh mục giả lập (paper.html?tab=journal; trang journal.html riêng đã gộp vào đây, chỉ còn chuyển hướng): sổ lệnh thật do người dùng tự ghi. Phép tính ở js/journal.js, journal-review.js, journal-io.js (VST.journal).
// Dữ liệu chỉ nằm ở localStorage vst.journal.v1 của trình duyệt này; không đụng Supabase, không nối tài khoản chứng khoán.
// Trước mỗi lần nhập / khôi phục / xóa hết, sổ cũ được giữ ở vst.journal.bak.v1 để hoàn tác một bước.
// Mở thẳng: paper.html?tab=journal&sec=stats, paper.html?tab=journal&symbol=HPG&side=S&price=27.5 (điền sẵn mã, chiều, giá vào ô ghi lệnh).
// js/contest-page.js (setTab) gọi VST.journalPage(search) lần đầu mở tab, sau khi trang đã xác nhận đăng nhập → { nav(search), show(bật) }.
VST.journalPage = function (search) {
  const J = VST.journal, LC = VST.labChart, esc = VST.escapeHtml;
  const $ = (id) => document.getElementById(id);
  const VIEW_KEY = 'vst.journal.view.v1';
  const TABS = ['book', 'stats', 'errors', 'days', 'io'];
  const LISTS = { open: 'Đang nắm', closed: 'Đã đóng', fills: 'Mọi dòng' };
  const PERIODS = [['all', 'Tất cả'], ['month', 'Tháng này'], ['3m', '3 tháng'], ['12m', '12 tháng'], ['ytd', 'Năm nay']];
  const STEP = 120, AUTO_BARS = 40;

  const view = read(VIEW_KEY) || {};
  const pick = (v, list, def) => (list.indexOf(v) >= 0 ? v : def);
  const q = new URLSearchParams(search || '');
  let shown = true; // tab Nhật ký lệnh đang mở (đang ở tab khác thì ngừng theo dõi giá)
  const state = {
    peak: {}, // mã → { from (ngày mua đầu), ext (giá đóng cửa cao nhất / thấp nhất từ đó) } cho nút cắt lỗ theo đỉnh
    tab: pick(q.get('sec'), TABS, 'book'),
    list: pick(view.list, Object.keys(LISTS), 'open'),
    period: pick(view.period, PERIODS.map((p) => p[0]), 'all'),
    by: pick(view.by, Object.keys(J.GROUPS), 'setup'),
    find: '', more: STEP, openRow: null,
    sort: { open: cleanSort(view.sortOpen), closed: cleanSort(view.sortClosed) }, // bấm tiêu đề cột ở Đang nắm / Đã đóng
    book: null, built: null, saveErr: false,
    price: {}, priceAt: 0, priceErr: false,
    bars: {}, barsFor: '', barsBusy: null, barsErr: '',
    side: 'B', edit: null, okWarn: '', imp: null,
  };
  load();

  // ---------- Lưu, đọc ----------
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function load() { state.book = J.clean(read(J.KEY)); rebuild(); }
  function rebuild() { state.built = J.build(state.book.fills, state.book.settings); }
  function save() { state.saveErr = !write(J.KEY, state.book); rebuild(); return !state.saveErr; }
  function saveView() { write(VIEW_KEY, { list: state.list, period: state.period, by: state.by, sortOpen: state.sort.open, sortClosed: state.sort.closed }); }
  // Sắp xếp bảng Đang nắm / Đã đóng: { key, dir } (key '' = thứ tự mặc định). Chạm cùng cột: giảm dần → tăng dần → mặc định (Mã: tăng → giảm).
  function cleanSort(s) { return s && typeof s.key === 'string' && /^[a-zA-Z]{0,8}$/.test(s.key) ? { key: s.key, dir: s.dir > 0 ? 1 : -1 } : { key: '', dir: -1 }; }
  function nextSort(cur, key) {
    const first = key === 'sym' ? 1 : -1;
    if (cur.key !== key) return { key: key, dir: first };
    if (cur.dir === first) return { key: key, dir: -first };
    return { key: '', dir: -1 };
  }
  function sortList(list, sort, get) {
    if (!sort.key || !get[sort.key]) return list;
    const g = get[sort.key];
    return list.map((x, i) => ({ x: x, i: i, v: g(x) })).sort((a, b) => {
      const na = a.v == null || a.v === '' || (typeof a.v === 'number' && !isFinite(a.v)), nb = b.v == null || b.v === '' || (typeof b.v === 'number' && !isFinite(b.v));
      if (na || nb) return (na ? 1 : 0) - (nb ? 1 : 0) || a.i - b.i;
      return (typeof a.v === 'string' ? sort.dir * a.v.localeCompare(b.v) : sort.dir * (a.v - b.v)) || a.i - b.i;
    }).map((o) => o.x);
  }
  function th(list, key, label, num, title) {
    const s = state.sort[list], on = s.key === key;
    return '<th' + (num ? ' class="num"' : '') + ' data-sort="' + key + '" data-list="' + list + '" aria-sort="' + (on ? (s.dir > 0 ? 'ascending' : 'descending') : 'none') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + label + (on ? (s.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
  }
  function keepBackup(why) { return write(J.BAK_KEY, { why: why, at: Date.now(), book: state.book }); }
  const today = () => J.dayOf(Date.now());

  // ---------- Định dạng ----------
  const num = (x, d) => (x == null || !isFinite(x) ? '—' : x.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 2 : d }).replace('-', '−').replace(/^−(0(,0+)?)$/, '$1'));
  const pct = (x, d) => (x == null || !isFinite(x) ? '—' : num(x * 100, d == null ? 1 : d) + '%');
  const sg = (x, f) => { if (x == null || !isFinite(x)) return '—'; const t = f(x); return x > 0 && /[1-9]/.test(t) ? '+' + t : t; };
  const pfText = (x) => (x === Infinity ? 'chưa lỗ' : x > 20 ? 'trên 20' : num(x));
  const cls = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : 'dim');
  function money(x) { // gọn: 12,5 triệu, 1,25 tỷ
    if (x == null || !isFinite(x)) return '—';
    const a = Math.abs(x);
    return a >= 1e9 ? num(x / 1e9, 2) + ' tỷ' : a >= 1e6 ? num(x / 1e6, a >= 1e8 ? 0 : 1) + ' tr' : num(Math.round(x), 0) + ' đ';
  }
  const full = (x) => num(Math.round(x), 0) + ' đ';
  const isDeriv = (sym) => J.kindOf(sym) === 'deriv';
  const px = (p, sym) => (p == null ? '—' : isDeriv(sym) ? num(p, 1) : num(p, 2));
  const pxFull = (p, sym) => (isDeriv(sym) ? num(p, 1) + ' điểm' : num(p * 1000, 1) + ' đ');
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const word = (p) => (p.kind === 'deriv' ? 'hợp đồng' : p.kind === 'cw' ? 'chứng quyền' : 'cổ phiếu');
  const day = J.fmtDay;
  const empty = (text) => '<p class="state-msg is-empty">' + text + '</p>';

  // ---------- Form ghi lệnh ----------
  const FIELDS = ['sym', 'date', 'price', 'qty', 'stop', 'target', 'setup', 'reason', 'exit', 'note', 'fee'];
  // Ô mã nhận cả tên công ty ("hoa phat" → HPG, VST.companyNames) khi chữ gõ không phải mã đã biết.
  function symOf(text) {
    const t = String(text || '').trim(), up = t.toUpperCase(), info = VST.universe && VST.universe.info;
    if (!t || !info || info[up] || !VST.companyNames || /^[A-Z0-9]{3,9}$/.test(up) && J.kindOf(up) !== 'stock') return t;
    return VST.companyNames.find(t, info) || t;
  }
  function sideNow() { return state.side === 'O' ? $('jn-other').value : state.side; }
  function raw() {
    const side = sideNow(), out = { side: side, mood: moodNow() };
    FIELDS.forEach((k) => { out[k] = $('jn-' + k).value; });
    out.sym = symOf(out.sym);
    if (side !== 'S') out.exit = '';
    if (side === 'S') out.reason = '';
    if (side === 'D' || side === 'X') { out.stop = out.target = ''; }
    if (side !== 'B' && side !== 'S') { out.setup = out.reason = out.mood = out.fee = ''; }
    if (state.edit) {
      const f = state.book.fills.find((x) => x.id === state.edit);
      if (f) { out.id = f.id; out.at = f.at; if (side === 'S' && f.reason) out.reason = f.reason; }
    }
    return out;
  }
  function moodNow() { const b = $('jn-mood').querySelector('.active'); return b ? b.dataset.v : ''; }
  function setMood(v) { $('jn-mood').querySelectorAll('button').forEach((b) => { const on = b.dataset.v === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }); }
  function setSide(v) {
    state.side = v;
    $('jn-side').querySelectorAll('button').forEach((b) => { b.classList.toggle('active', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
    layoutForm();
  }
  // Ô Mã đang trống: nút chọn nhanh. Bán, dời mức, cổ tức → mã đang nắm; mua → mã giao dịch gần đây chưa nắm (tối đa 8). Có giá gần nhất thì điền sẵn giá.
  function quickSyms(s) {
    const box = $('jn-qsym');
    if (!box) return;
    let list = [];
    if (!state.edit && !$('jn-sym').value.trim()) {
      const held = state.built.open.map((p) => p.sym);
      if (s === 'B') { const seen = {}; list = state.book.fills.slice().reverse().map((f) => f.sym).filter((x) => held.indexOf(x) < 0 && !seen[x] && (seen[x] = 1)); }
      else list = held;
    }
    list = list.slice(0, 8);
    box.hidden = !list.length;
    box.innerHTML = list.length ? '<span class="dim">' + (s === 'B' ? 'Mã gần đây:' : 'Đang nắm:') + '</span>' + list.map((x) => '<button type="button" class="chip" data-qsym="' + esc(x) + '">' + esc(x) + '</button>').join('') : '';
  }
  function layoutForm() {
    const s = sideNow(), trade = s === 'B' || s === 'S', der = isDeriv($('jn-sym').value.trim().toUpperCase());
    const show = (id, on) => { $(id).hidden = !on; };
    show('jn-f-other', state.side === 'O');
    show('jn-f-price', trade || s === 'D');
    show('jn-f-qty', trade || s === 'X');
    show('jn-f-levels', s === 'B' || s === 'M' || (s === 'S' && der));
    show('jn-f-exit', s === 'S');
    show('jn-f-setup', s === 'B' || (s === 'S' && der));
    show('jn-f-reason', s === 'B' || (s === 'S' && der));
    show('jn-f-mood', trade);
    show('jn-f-fee', trade);
    $('jn-l-price').textContent = s === 'D' ? 'Cổ tức mỗi cổ phiếu (đồng)' : der ? 'Giá khớp (điểm)' : 'Giá khớp (nghìn đồng)';
    $('jn-price').placeholder = s === 'D' ? '1.000' : der ? '1.850,5' : '25,4';
    $('jn-l-qty').textContent = s === 'X' ? 'Số cổ phiếu nhận thêm' : der ? 'Số hợp đồng' : 'Số lượng';
    $('jn-qty').placeholder = der ? '1' : '1.000';
    $('jn-l-mood').textContent = s === 'S' ? 'Cảm xúc khi bán' : 'Cảm xúc khi mua';
    const what = { B: 'lệnh mua', S: 'lệnh bán', M: 'dời mức', D: 'cổ tức', X: 'cổ phiếu thưởng' }[s];
    $('jn-form-title').textContent = state.edit ? 'Sửa ' + what : 'Ghi lệnh';
    $('jn-save').textContent = state.edit ? 'Lưu sửa' : 'Ghi ' + what;
    $('jn-cancel').hidden = !state.edit;
    quickSyms(s);
    preview();
  }
  // Vị thế đang giữ của mã tới ngày đang gõ (bỏ dòng đang sửa).
  function heldNow(r) {
    const sym = r.sym.trim().toUpperCase(), date = J.parseDate(r.date);
    if (!sym || !date) return null;
    const rest = state.book.fills.filter((f) => f.sym === sym && f.id !== r.id && f.date <= date);
    return J.build(rest, state.book.settings).open[0] || null;
  }
  function hint(id, html) { $(id).innerHTML = html || ''; $(id).hidden = !html; }
  function preview() {
    const r = raw(), sym = r.sym.trim().toUpperCase(), s = r.side, der = isDeriv(sym), held = sym.length >= 3 ? heldNow(r) : null;
    const price = J.parsePrice(r.price, { deriv: der, cw: J.kindOf(sym) === 'cw', dong: s === 'D' }), qty = Math.round(J.parseNum(r.qty) || 0);
    hint('jn-held', held ? 'Đang ' + (held.side > 0 ? 'giữ ' : 'bán khống ') + '<b>' + num(held.qty, 0) + '</b> ' + esc(sym) + ', giá vốn ' + pxFull(held.avgFee, sym) + (held.stop ? ', cắt lỗ ' + pxFull(held.stop, sym) : '') + '.'
      : (s === 'S' && !der || s === 'M' || s === 'D' || s === 'X') && sym.length >= 3 && r.date ? 'Trong sổ chưa giữ ' + esc(sym) + ' vào ngày này.' : '');
    $('jn-part').hidden = !(s === 'S' && held && held.side > 0);
    let sum = '', risk = '';
    if (s === 'D' && price && held) sum = 'Nhận khoảng <b>' + full(price * held.costs.unit * held.qty * (1 - J.DIV_TAX)) + '</b> sau thuế ' + pct(J.DIV_TAX, 0) + '.';
    if ((s === 'B' || s === 'S') && price) {
      const c = J.costsOf(sym, state.book.settings), fee = J.parseNum(r.fee);
      const ch = qty > 0 ? (fee != null && fee >= 0 ? fee : (function (x) { return x.fee + x.tax; })(J.chargeOf(s, price, qty, c))) : 0;
      sum = pxFull(price, sym) + (qty > 0 ? ' × ' + num(qty, 0) + ' = <b>' + money(price * c.unit * qty) + '</b>, phí' + (s === 'S' && !der ? ' và thuế ' : ' ') + full(ch) : '');
      if (s === 'S' && held && held.side > 0 && qty > 0 && qty <= held.qty) {
        const pnl = c.unit * price * qty - ch - (held.cost + held.feeIn) * qty / held.qty;
        sum += '. Lãi lỗ của lần bán này: <b class="' + cls(pnl) + '">' + sg(pnl, full) + '</b>';
      }
      const dir = s === 'B' ? 1 : der && !(held && held.side > 0) ? -1 : 0;
      const st = J.parsePrice(r.stop, { deriv: der, cw: J.kindOf(sym) === 'cw' }), tg = J.parsePrice(r.target, { deriv: der, cw: J.kindOf(sym) === 'cw' });
      if (dir && st && dir * (price - st) > 0) {
        const lose = Math.abs(price - st) * c.unit * qty, cap = state.book.settings.capital;
        risk = 'Chạm cắt lỗ mất ' + (qty > 0 ? '<b>' + money(lose) + '</b> (' : '') + pct(Math.abs(price - st) / price) + (qty > 0 ? ')' : '') + (cap && qty > 0 ? ', bằng ' + pct(lose / cap, 2) + ' vốn' : '');
        if (tg && dir * (tg - price) > 0) risk += '. Lời dự kiến gấp <b>' + num(Math.abs(tg - price) / Math.abs(price - st), 1) + '</b> lần lỗ';
        risk += '.';
        // Khối lượng gợi ý theo rủi ro: chạm cắt lỗ mất 1% / 2% vốn, không quá tỷ trọng tối đa một mã (J.RULES.sizePct), tròn lô.
        if (s === 'B' || dir < 0) {
          if (cap) {
            const lot = c.lotSize || c.lot || 1, per = Math.abs(price - st) * c.unit;
            const maxQ = der ? Infinity : Math.floor(cap * J.RULES.sizePct / (price * c.unit) / lot) * lot;
            const size = (rp) => Math.max(0, Math.min(Math.floor(cap * rp / per / lot) * lot, maxQ));
            const opts = [0.01, J.RULES.riskPct].map((rp) => ({ rp: rp, q: size(rp) })).filter((o, i, a) => o.q > 0 && (i === 0 || o.q !== a[0].q));
            if (opts.length) risk += ' Khối lượng gợi ý: ' + opts.map((o) => '<button type="button" class="jn-link" data-act="fill-qty" data-q="' + o.q + '">' + num(o.q, 0) + '</button> (' +
              (!der && o.q === maxQ ? 'tối đa ' + pct(J.RULES.sizePct, 0) + ' vốn cho một mã, chạm cắt lỗ mất ' + pct(o.q * per / cap, 1) : 'chạm cắt lỗ mất ' + pct(o.rp, 0)) + ' vốn)').join(', ') + '.';
          } else risk += ' <button type="button" class="jn-link" data-act="go-set">Khai vốn</button> để có khối lượng gợi ý theo mức rủi ro.';
        }
      }
    }
    // Cắt lỗ / chốt lời của vị thế đang nắm được khung web theo dõi realtime (js/shell-alerts.js): nói rõ để khỏi đặt cảnh báo trùng.
    if ((s === 'B' || s === 'M' || (s === 'S' && der)) && (J.parsePrice(r.stop, { deriv: der, cw: J.kindOf(sym) === 'cw' }) || J.parsePrice(r.target, { deriv: der, cw: J.kindOf(sym) === 'cw' })))
      risk += (risk ? ' ' : '') + '<span class="dim">Web tự báo (kèm âm báo) khi giá khớp chạm cắt lỗ hoặc chốt lời này, lúc web đang mở ở bất kỳ trang nào.</span>';
    // Đang ghi lệnh mua mà tháng này đã chạm hoặc gần chạm giới hạn lỗ tự đặt (J.monthGuard): nhắc ngay ở ô ghi lệnh.
    if (s === 'B' && !state.edit) {
      const g = J.monthGuard(state.built.events, state.book.settings, today());
      if (g && g.level) risk = '<span class="' + (g.level === 'stop' ? 'down' : 'ref') + '">' + (g.level === 'stop' ? 'Tháng này đã chạm giới hạn lỗ ' + num(g.pct, 1) + '% vốn bạn đặt.' : 'Tháng này đã dùng ' + pct(g.used, 0) + ' giới hạn lỗ, còn ' + money(g.limit + g.pnl) + '.') + '</span>' + (risk ? ' ' + risk : '');
    }
    quickLevels(s, sym, price, der, held);
    hint('jn-sum', sum);
    hint('jn-risk', risk);
  }
  // Nút điền nhanh cắt lỗ / chốt lời theo % so với giá khớp (mua; bán khống phái sinh thì ngược chiều), làm tròn theo bước giá.
  const STOP_PCTS = [3, 5, 7], TARGET_PCTS = [6, 10, 15];
  function tickOf(sym, p, der) {
    if (der) return 0.1;
    if (J.kindOf(sym) === 'cw') return 0.01;
    const info = VST.universe && VST.universe.info && VST.universe.info[sym], ex = info ? info.exchange : 'hose';
    if (ex !== 'hose') return 0.1;
    return p < 10 ? 0.01 : p < 50 ? 0.05 : 0.1;
  }
  // Giá đóng cửa cao nhất (thấp nhất với bán khống) từ ngày mua đầu tiên của vị thế đang nắm, cho nút "Đỉnh −5%".
  async function loadPeak(sym, held) {
    state.peak[sym] = { busy: true };
    let ext = 0;
    try {
      const days = Math.ceil((Date.now() - J.dayMs(held.openDate)) / 86400000) + 5;
      const bars = await new VST.VndirectSource({ batchSize: 1 }).getHistory(sym, { label: 'Ngày', resolution: 'D', days: days });
      const from = J.dayMs(held.openDate) / 1000 - 12 * 3600; // nến ngày có thể đóng mốc 0 giờ VN (17 giờ UTC hôm trước)
      (bars || []).filter((x) => x.time >= from).forEach((x) => { ext = !ext ? x.close : held.side > 0 ? Math.max(ext, x.close) : Math.min(ext, x.close); });
    } catch (e) { /* bỏ qua */ }
    state.peak[sym] = { from: held.openDate, ext: ext };
    if (ext > 0 && sideNow() === 'M' && $('jn-sym').value.trim().toUpperCase() === sym) preview();
  }
  function quickLevels(s, sym, price, der, held) {
    const el = $('jn-quick-lv'), dir = s === 'B' ? 1 : s === 'S' && der ? -1 : 0;
    if (!el) return;
    // Dời mức của vị thế đang nắm: cắt lỗ về hòa vốn (giá vốn gồm phí) hoặc dưới giá hiện tại 3% / 5% (giữ lãi khi giá đã lên).
    if (s === 'M' && held) {
      const now = state.price[sym], d = held.side, t = tickOf(sym, now || held.avgFee, der), round = (v) => Math.round(Math.round(v / t) * t * 100) / 100;
      const b = (v, label, tip) => '<button type="button" class="jn-chip" data-lv="stop" data-v="' + v + '" title="' + esc(tip) + ' ' + J.priceText(v, sym) + '">' + label + '</button>';
      let h = '<span>Cắt lỗ</span>' + b(round(held.avgFee), 'Về giá vốn', 'Cắt lỗ tại giá vốn');
      if (now > 0) [3, 5].forEach((pc) => { h += b(round(now * (1 - d * pc / 100)), (d > 0 ? 'Giá nay −' : 'Giá nay +') + pc + '%', 'Cắt lỗ cách giá hiện tại ' + pc + '%'); });
      // Cắt lỗ động theo đỉnh (đáy với bán khống) giá đóng cửa từ ngày mua: giữ phần lãi đã có khi giá quay đầu.
      const pk = state.peak[sym];
      if (pk && pk.from === held.openDate && pk.ext > 0) [5, 8].forEach((pc) => { h += b(round(pk.ext * (1 - d * pc / 100)), (d > 0 ? 'Đỉnh −' : 'Đáy +') + pc + '%', (d > 0 ? 'Thấp hơn ' : 'Cao hơn ') + pc + '% so với giá đóng cửa ' + (d > 0 ? 'cao' : 'thấp') + ' nhất từ ngày mua (' + J.priceText(pk.ext, sym) + '), cắt lỗ tại'); });
      else if (!pk && !der) loadPeak(sym, held);
      el.innerHTML = h;
      el.hidden = false;
      return;
    }
    if (!dir || !(price > 0)) { el.hidden = true; el.innerHTML = ''; return; }
    const t = tickOf(sym, price, der), round = (v) => Math.round(Math.round(v / t) * t * 100) / 100;
    const btn = (field, pc) => {
      const v = round(price * (1 + (field === 'stop' ? -1 : 1) * dir * pc / 100));
      return '<button type="button" class="jn-chip" data-lv="' + field + '" data-v="' + v + '" title="' + (field === 'stop' ? 'Cắt lỗ' : 'Chốt lời') + ' ' + J.priceText(v, sym) + '">' + (field === 'stop' ? '−' : '+') + pc + '%</button>';
    };
    el.innerHTML = '<span>Cắt lỗ</span>' + STOP_PCTS.map((pc) => btn('stop', pc)).join('') + '<span>Chốt lời</span>' + TARGET_PCTS.map((pc) => btn('target', pc)).join('');
    el.hidden = false;
  }
  function showErrors(e) {
    ['sym', 'date', 'price', 'qty', 'stop', 'target', 'fee'].forEach((k) => { $('jn-e-' + k).textContent = (e && e[k]) || ''; $('jn-' + k).setAttribute('aria-invalid', e && e[k] ? 'true' : 'false'); });
    if (e && e.fee) $('jn-extra').open = true;
    const first = e && ['sym', 'date', 'price', 'qty', 'stop', 'target', 'fee'].find((k) => e[k]);
    if (first) $('jn-' + first).focus();
  }
  function fillLists() {
    const held = state.built.open.map((p) => p.sym), seen = {};
    // Gợi ý: mã đang nắm giữ, mã đã giao dịch, mã trong Danh mục theo dõi chung, rồi toàn bộ mã.
    const watch = VST.watchStore ? VST.watchStore.vnOnly(VST.watchStore.list(), VST.universe && VST.universe.info) : [];
    const syms = held.concat(state.book.fills.map((f) => f.sym).reverse(), watch, VST.universe ? VST.universe.all : []).filter((s) => !seen[s] && (seen[s] = 1));
    const names = VST.companyNames ? VST.companyNames.all() : {};
    $('jn-syms').innerHTML = syms.map((s) => '<option value="' + esc(s) + '"' + (names[s] ? ' label="' + esc(names[s]) + '"' : '') + '>').join('');
    $('jn-setups').innerHTML = J.setupList(state.book).map((s) => '<option value="' + esc(s) + '">').join('');
  }
  function clearForm(keep) {
    state.edit = null; state.okWarn = '';
    FIELDS.forEach((k) => { if (k !== 'date' || !keep) $('jn-' + k).value = ''; });
    if (!$('jn-date').value) $('jn-date').value = today();
    setMood(''); showErrors(null); hint('jn-warns', '');
    $('jn-extra').open = false;
  }
  // Mở form với dữ liệu điền sẵn (o: side, sym, qty, stop, target…; o.edit = id dòng đang sửa).
  function openForm(o, focus) {
    clearForm();
    const f = o.edit ? state.book.fills.find((x) => x.id === o.edit) : null, s = (f || o).side || 'B', v = f || o;
    if (f) state.edit = f.id;
    if (s === 'M' || s === 'D' || s === 'X') $('jn-other').value = s;
    const show = (p) => J.priceText(p, v.sym);
    $('jn-sym').value = v.sym || '';
    $('jn-date').value = v.date || today();
    $('jn-price').value = v.price == null ? '' : s === 'D' ? num(v.price * 1000, 2) : show(v.price);
    $('jn-qty').value = v.qty ? num(v.qty, 0) : '';
    $('jn-stop').value = show(v.stop); $('jn-target').value = show(v.target);
    $('jn-setup').value = v.setup || ''; $('jn-reason').value = v.reason || ''; $('jn-exit').value = v.exit || ''; $('jn-note').value = v.note || '';
    $('jn-fee').value = v.fee == null ? '' : num(v.fee, 0);
    $('jn-extra').open = !!(v.note || v.fee != null);
    setMood(v.mood || '');
    setSide(s === 'B' || s === 'S' ? s : 'O');
    hint('jn-done', '');
    drawer(true);
    const t = $(focus || (v.sym ? (s === 'M' ? 'jn-stop' : 'jn-price') : 'jn-sym'));
    if (t && !f) t.focus({ preventScroll: true });
    $('jn-form').scrollTop = 0;
  }
  function drawer(on) { $('jn').classList.toggle('form-open', on); document.documentElement.classList.toggle('jn-lock', on && innerWidth < 1200); }
  function submit(e) {
    e.preventDefault();
    if (!state.edit && state.book.fills.length >= J.MAX_FILLS) { hint('jn-warns', 'Sổ đã đầy ' + num(J.MAX_FILLS, 0) + ' dòng. Hãy tải file sao lưu rồi xóa bớt dòng cũ.'); return; }
    const r = J.check(raw(), state.book, today());
    showErrors(r.errors);
    if (!r.fill) { hint('jn-warns', ''); return; }
    const w = r.warns.join('\n');
    if (w && state.okWarn !== w) { // cảnh báo: hiện một lần, bấm lại là ghi
      state.okWarn = w;
      hint('jn-warns', r.warns.map((x) => '<p>' + esc(x) + '</p>').join('') + '<p>Nếu đúng rồi thì bấm nút lần nữa để ghi.</p>');
      return;
    }
    const f = r.fill, was = state.edit;
    if (was) state.book.fills = state.book.fills.map((x) => (x.id === was ? f : x)); else state.book.fills.push(f);
    save();
    const text = (was ? 'Đã sửa: ' : 'Đã ghi: ') + describe(f);
    clearForm(true); setSide('B');
    hint('jn-done', esc(text));
    drawer(false);
    if (innerWidth < 1200) toast(text);
    if (!was && state.tab === 'book' && state.list === 'closed' && f.side === 'B') state.list = 'open';
    refresh();
    loadPrices();
  }
  function describe(f) {
    const n = J.SIDES[f.side];
    if (f.side === 'M') return n + ' ' + f.sym + (f.stop ? ', cắt lỗ ' + px(f.stop, f.sym) : '') + (f.target ? ', chốt lời ' + px(f.target, f.sym) : '');
    if (f.side === 'D') return n + ' ' + f.sym + ' ' + num(f.price * 1000, 0) + ' đ mỗi cổ phiếu';
    if (f.side === 'X') return n + ' ' + f.sym + ' ' + num(f.qty, 0);
    return n + ' ' + num(f.qty, 0) + ' ' + f.sym + ' giá ' + px(f.price, f.sym);
  }

  // ---------- Thông báo nổi, hoàn tác ----------
  let toastTimer = 0;
  function toast(text, undo) {
    const t = $('jn-toast');
    t.innerHTML = '<span>' + esc(text) + '</span>' + (undo ? '<button type="button" class="btn btn-sm">Hoàn tác</button>' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 9000 : 3500);
    if (undo) t.querySelector('button').onclick = () => { t.hidden = true; undo(); };
  }
  function removeFill(id) {
    const f = state.book.fills.find((x) => x.id === id);
    if (!f) return;
    state.book.fills = state.book.fills.filter((x) => x.id !== id);
    if (state.edit === id) { clearForm(); setSide('B'); }
    save(); refresh();
    toast('Đã xóa: ' + describe(f), () => { if (!state.book.fills.some((x) => x.id === f.id)) state.book.fills.push(f); save(); refresh(); });
  }

  // ---------- Vẽ chung ----------
  function refresh() { fillLists(); preview(); render(); }
  function render() {
    $('jn').dataset.tab = state.tab;
    $('jn-tabs').querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === state.tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    const n = state.book.fills.length, s = state.book.settings;
    VST.ppStatus.set('journal', state.saveErr ? 'error' : 'ok', state.saveErr ? 'Chưa lưu được' : n ? num(n, 0) + ' dòng trong sổ' : 'Sổ trống');
    const since = n - (s.backupN || 0), old = s.backupAt ? Math.floor((Date.now() - s.backupAt) / 86400000) : null;
    const alert = state.saveErr ? 'Trình duyệt không cho lưu, các dòng vừa ghi sẽ mất khi đóng trang. <button type="button" class="jn-link" data-act="backup">Tải file sao lưu ngay</button>'
      : n >= 10 && (old == null || (since >= 10 && old >= 7)) ? (old == null ? 'Sổ có ' + n + ' dòng mà chưa sao lưu lần nào' : 'Có thêm ' + since + ' dòng từ lần sao lưu ' + old + ' ngày trước') + '. Xóa dữ liệu trình duyệt là mất sổ. <button type="button" class="jn-link" data-act="backup">Tải file sao lưu</button>' : '';
    hint('jn-alert', alert);
    $('jn-alert').classList.toggle('err', state.saveErr);
    ({ book: renderBook, stats: renderStats, errors: renderErrors, days: renderDays, io: renderIo })[state.tab]();
  }
  function setTab(t, keep) {
    if (TABS.indexOf(t) < 0) return;
    state.tab = t;
    render();
    if (!keep) $('jn-body').scrollTop = 0;
    if (t === 'errors') loadBars(true);
  }
  const seg = (id, list, cur, label) => '<div id="' + id + '" class="seg jn-seg" role="group" aria-label="' + label + '">' + list.map((x) => '<button type="button" data-v="' + x[0] + '" class="' + (x[0] === cur ? 'active' : '') + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + (x[2] != null ? ' <span class="count">' + x[2] + '</span>' : '') + '</button>').join('') + '</div>';
  const symCell = (s) => '<b class="jn-sym" data-sym="' + esc(s) + '">' + esc(s) + '</b>';

  // ---------- Sổ lệnh ----------
  function renderBook() {
    const B = state.built, fills = state.book.fills;
    if (!fills.length) {
      $('jn-body').innerHTML = '<div class="jn-start"><h3>Sổ đang trống</h3><p>Ghi lệnh mua đầu tiên ở ô Ghi lệnh. Khi bán thì ghi thêm một dòng bán, trang tự ghép với dòng mua, trừ phí và thuế rồi tính lãi lỗ.</p>' +
        '<div class="jn-row"><button type="button" class="btn btn-primary jn-only-m" data-act="new">Ghi lệnh đầu tiên</button><button type="button" class="btn" data-act="go-io">Nhập từ file CSV, Excel</button></div>' +
        '<p class="dim">Có thể nhập sao kê của công ty chứng khoán, hoặc file Xuất CSV của Danh mục giả lập và Quant.</p></div>';
      return;
    }
    const lists = [['open', LISTS.open, B.open.length], ['closed', LISTS.closed, B.trades.length], ['fills', LISTS.fills, fills.length]];
    let h = '<div class="jn-bar">' + seg('jn-list', lists, state.list, 'Danh sách') + '<input id="jn-find" class="input jn-find" type="search" placeholder="Lọc theo mã, chiến lược" aria-label="Lọc theo mã, chiến lược" value="' + esc(state.find) + '"></div>';
    h += guardHtml() + dayNudge();
    if (B.issues.length) h += '<div class="jn-issues"><b>' + B.issues.length + ' dòng chưa khớp được</b><ul>' + B.issues.slice(0, 8).map((x) => '<li>' + esc(x.text) + ' <button type="button" class="jn-link" data-edit="' + esc(String(x.id).replace(/-2$/, '')) + '">Sửa</button></li>').join('') + (B.issues.length > 8 ? '<li>và ' + (B.issues.length - 8) + ' dòng khác</li>' : '') + '</ul></div>';
    $('jn-body').innerHTML = h + '<div id="jn-list-body"></div>';
    renderList();
  }
  // Đã quen ghi chú phiên (có ít nhất một ghi chú) mà ngày giao dịch hôm nay chưa ghi: sau 15:00 nhắc một dòng nhỏ.
  function dayNudge() {
    const days = state.book.days || {}, td = today(), h = new Date(Date.now() + 7 * 3600000).getUTCHours();
    if (!Object.keys(days).length || days[td] || h < 15 || !J.isTradingDay(td)) return '';
    return '<p class="jn-nudge">Hôm nay chưa có ghi chú phiên. <button type="button" class="jn-link" data-act="day-open" data-day="' + td + '">Viết ghi chú</button></p>';
  }
  // Nhắc giới hạn lỗ tháng (Thiết lập ở tab Nhập, xuất): từ 70% giới hạn thì nhắc, chạm giới hạn thì khuyên tạm dừng mở lệnh mới.
  function guardHtml() {
    const g = J.monthGuard(state.built.events, state.book.settings, today());
    if (!g || !g.level) return '';
    const mo = 'Tháng ' + (+g.month.slice(5)) + '/' + g.month.slice(0, 4);
    return '<div class="jn-guard ' + (g.level === 'stop' ? 'is-stop' : 'is-warn') + '" role="status"><b>' + (g.level === 'stop' ? mo + ' đã chạm giới hạn lỗ bạn đặt' : mo + ' đã dùng ' + pct(g.used, 0) + ' giới hạn lỗ') + '</b> ' +
      'Đã chốt lỗ ' + money(-g.pnl) + ', giới hạn ' + num(g.pct, 1) + '% vốn là ' + money(g.limit) + '. ' +
      (g.level === 'stop' ? 'Bạn nên tạm dừng mở lệnh mới tới tháng sau và xem lại tab Lỗi hay gặp.' : 'Còn ' + money(g.limit + g.pnl) + ' trước khi chạm giới hạn.') +
      ' <button type="button" class="jn-link" data-act="go-set">Sửa giới hạn</button></div>';
  }
  function renderList() {
    const el = $('jn-list-body');
    if (el) el.innerHTML = { open: openHtml, closed: closedHtml, fills: fillsHtml }[state.list]();
  }
  const match = (x) => { const f = J.plain(state.find).trim(); return !f || J.plain(x.sym).indexOf(f) >= 0 || J.plain(x.setup || '').indexOf(f) >= 0 || J.plain(x.reason || '').indexOf(f) >= 0; };
  const none = () => empty('Không có dòng nào khớp chữ đang lọc.');

  const acts = (p) => '<button type="button" class="btn btn-sm" data-do="' + (p.side > 0 ? 'S' : 'B') + '" data-s="' + p.sym + '">' + (p.side > 0 ? 'Bán' : 'Đóng') + '</button><button type="button" class="btn btn-sm" data-do="' + (p.side > 0 ? 'B' : 'S') + '" data-s="' + p.sym + '">Thêm</button><button type="button" class="btn btn-sm" data-do="M" data-s="' + p.sym + '">Dời mức</button>';
  // Tỷ trọng các vị thế đang nắm theo giá trị hiện tại (thiếu giá thì theo giá vốn), theo mã và theo ngành; nhắc khi dồn vốn.
  // Có vốn khai: một mã trên 30% vốn (như giới hạn ở gợi ý khối lượng) hoặc một ngành trên 50% vốn. Không khai vốn: một ngành từ 60% danh mục (từ 3 mã).
  function allocHtml(rows, cap) {
    const info = VST.universe && VST.universe.info;
    const items = rows.map((r) => {
      const p = r.p, v = r.m ? r.m.price * p.qty * p.costs.unit : p.cost;
      const sec = p.kind === 'deriv' ? 'Phái sinh' : p.kind === 'cw' ? 'Chứng quyền' : info && info[p.sym] ? info[p.sym].sector : 'Khác';
      return { sym: p.sym, v: Math.max(0, v), sec: sec };
    }).sort((a, b) => b.v - a.v);
    const tot = items.reduce((s, x) => s + x.v, 0);
    if (!(tot > 0)) return '';
    const base = cap > 0 ? Math.max(cap, tot) : tot, w = (v) => v / base;
    const bySec = {};
    items.forEach((x) => { bySec[x.sec] = (bySec[x.sec] || 0) + x.v; });
    const secs = Object.keys(bySec).sort((a, b) => bySec[b] - bySec[a]);
    const col = (i) => 'var(--jn-c' + (i % 8 + 1) + ')';
    let bar = items.map((x, i) => '<i style="width:' + (w(x.v) * 100).toFixed(2) + '%;background:' + col(i) + '" title="' + esc(x.sym + ' ' + pct(w(x.v), 1)) + '"></i>').join('');
    const cash = cap > 0 ? Math.max(0, cap - tot) : 0;
    if (cash > 0) bar += '<i class="jn-al-cash" style="width:' + (cash / base * 100).toFixed(2) + '%" title="' + esc('Còn lại ' + pct(cash / base, 1)) + '"></i>';
    const warn = [];
    if (cap > 0) {
      items.filter((x) => w(x.v) > 0.3).forEach((x) => warn.push(x.sym + ' chiếm ' + pct(w(x.v), 0) + ' vốn, trên mức 30%.'));
      secs.filter((s) => w(bySec[s]) > 0.5).forEach((s) => warn.push('Ngành ' + s + ' chiếm ' + pct(w(bySec[s]), 0) + ' vốn, các mã cùng ngành thường lên xuống cùng nhau.'));
    } else if (items.length >= 3 && bySec[secs[0]] / tot >= 0.6) warn.push('Ngành ' + secs[0] + ' chiếm ' + pct(bySec[secs[0]] / tot, 0) + ' danh mục, các mã cùng ngành thường lên xuống cùng nhau.');
    return '<section class="jn-alloc"><h3>Tỷ trọng ' + (cap > 0 ? 'trên vốn đã khai' : 'trong danh mục') + '</h3><div class="jn-al-bar" role="img" aria-label="Tỷ trọng từng mã">' + bar + '</div>' +
      '<p class="jn-al-leg">' + items.map((x, i) => '<span><i style="background:' + col(i) + '"></i>' + esc(x.sym) + ' ' + pct(w(x.v), 0) + '</span>').join('') + (cash > 0 ? '<span><i class="jn-al-cash"></i>Tiền còn lại ' + pct(cash / base, 0) + '</span>' : '') + '</p>' +
      '<p class="jn-al-sec">Theo ngành: ' + secs.map((s) => esc(s) + ' ' + pct(w(bySec[s]), 0)).join(' · ') + '</p>' +
      (warn.length ? '<ul class="jn-al-warn">' + warn.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
      (cap > 0 ? '' : '<p class="jn-hint"><button type="button" class="jn-link" data-act="go-set">Khai vốn</button> để xem tỷ trọng trên tổng vốn và phần tiền còn lại.</p>') + '</section>';
  }
  // Chứng quyền đang nắm: ngày giao dịch cuối theo bảng điều khoản của trang Chứng quyền (js/warrants-data.js + bản người dùng cập nhật
  // 'vst.warrants.terms.v1'), nạp khi sổ có chứng quyền đang mở. → { last, left (số phiên còn lại tính cả hôm nay) } | null.
  function cwInfo(sym) {
    const t = state.cwTerms && state.cwTerms[sym];
    if (!t || !t.last) return null;
    const td = today();
    return { last: t.last, left: t.last >= td ? J.sessions(td, t.last) + (J.isTradingDay(td) ? 1 : 0) : 0 };
  }
  function loadCw() {
    if (state.cwTerms || state.cwLoading) return;
    state.cwLoading = true;
    const me = document.querySelector('script[src*="journal-page.js"]'), v = me && me.src.indexOf('?') > 0 ? me.src.slice(me.src.indexOf('?')) : '';
    const add = (src) => new Promise((ok, fail) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = fail; document.head.appendChild(el); });
    (VST.warrants ? Promise.resolve() : add('js/warrants.js' + v)).then(() => (VST.warrantTerms ? null : add('js/warrants-data.js' + v))).then(function () {
      const W = VST.warrants;
      let t = W.parseTerms(VST.warrantTerms.text);
      try { const c = JSON.parse(localStorage.getItem('vst.warrants.terms.v1') || 'null'); if (c && c.terms && W.mergeTerms) t = W.mergeTerms(t, c.terms); } catch (e) { /* bỏ qua */ }
      state.cwTerms = t;
      if (state.tab === 'book' && state.list === 'open') renderList();
    }).catch(function () { state.cwTerms = {}; });
  }
  function cwTag(sym) {
    const c = cwInfo(sym);
    if (!c) return '';
    return '<small class="jn-cwx' + (c.left <= 5 ? ' down' : '') + '" title="Ngày giao dịch cuối của chứng quyền theo bảng điều khoản ở trang Chứng quyền">' + (c.left > 0 ? 'GD cuối ' + day(c.last).slice(0, 5) + ', còn ' + c.left + ' phiên' : 'đã qua ngày GD cuối ' + day(c.last).slice(0, 5)) + '</small>';
  }
  function openHtml() {
    const all = state.built.open, rows = sortList(all.filter(match).map((p) => ({ p: p, m: J.mark(p, state.price[p.sym]) })), state.sort.open,
      { sym: (r) => r.p.sym, pnl: (r) => r.m && r.m.pnl, pct: (r) => r.m && r.m.pct, R: (r) => r.m && r.m.R, sess: (r) => r.p.openDate ? -J.dayMs(r.p.openDate) : null, value: (r) => r.p.cost });
    if (!all.length) return empty('Không nắm vị thế nào.');
    if (!rows.length) return none();
    if (all.some((p) => p.kind === 'cw')) loadCw();
    const known = rows.filter((r) => r.m), cost = rows.reduce((s, r) => s + r.p.cost + r.p.feeIn, 0), pnl = known.reduce((s, r) => s + r.m.pnl, 0);
    const base = known.reduce((s, r) => s + r.p.cost * r.p.costs.margin, 0);
    const risk = rows.reduce((s, r) => s + (r.p.stop ? Math.max(0, r.p.side * (r.p.avg - r.p.stop) * r.p.costs.unit * r.p.qty) : 0), 0), cap = state.book.settings.capital, bare = rows.filter((r) => !r.p.stop).length;
    const kpi = (l, v, s, c) => '<div class="jn-kpi"><span>' + l + '</span><b class="' + (c || '') + '">' + v + '</b><small>' + (s || '') + '</small></div>';
    // Phiên này (theo thay đổi giá realtime so với tham chiếu): phần đã nắm từ trước hôm nay; phần mua trong ngày không tính.
    let day = 0, dayN = 0;
    const tdy = today();
    rows.forEach((r) => {
      const c = state.chg && state.chg[r.p.sym], old = (r.p.lots || []).reduce((a, l) => a + (l.date < tdy ? l.qty : 0), 0);
      if (c == null || !old || r.p.kind === 'deriv') return;
      day += (r.p.side < 0 ? -1 : 1) * old * c * ((r.p.costs && r.p.costs.unit) || 1000); dayN++;
    });
    let h = '<div class="jn-kpis">' + kpi('Vốn đang nằm trong lệnh', money(cost), cap ? pct(cost / cap, 0) + ' vốn đã khai' : rows.length + ' mã') +
      kpi('Lãi lỗ tạm tính', known.length ? sg(pnl, money) : '—', (known.length ? sg(base ? pnl / base : 0, pct) + (known.length < rows.length ? ', thiếu giá ' + (rows.length - known.length) + ' mã' : ', đã trừ phí thuế khi bán') : state.priceErr ? 'chưa tải được giá' : 'đang tải giá') +
        (dayN ? '<br><span title="Phần đã nắm từ trước hôm nay nhân với thay đổi giá so với tham chiếu (giá realtime); phần mua trong ngày không tính">phiên này <b class="' + cls(day) + '">' + sg(day, money) + '</b></span>' : ''), known.length ? cls(pnl) : '') +
      kpi('Mất nếu mọi lệnh chạm cắt lỗ', money(risk), (cap ? pct(risk / cap) + ' vốn' : 'so với giá vốn') + (bare ? ', ' + bare + ' mã chưa đặt cắt lỗ' : '')) + '</div>';
    h += '<div class="table-scroll jn-wide-only"><table class="board jn-table"><thead><tr>' + th('open', 'sym', 'Mã') + th('open', 'value', 'Số lượng', 1, 'Xếp theo giá vốn của vị thế') + '<th class="num">Giá vốn</th><th class="num">Giá nay</th>' + th('open', 'pnl', 'Lãi lỗ', 1) + th('open', 'pct', '%', 1) + th('open', 'R', 'R', 1, 'Lãi lỗ chia cho số tiền chấp nhận mất lúc vào lệnh') + '<th class="num">Cắt lỗ</th><th class="num">Chốt lời</th>' + th('open', 'sess', 'Phiên', 1, 'Số phiên từ ngày mua đầu tiên') + '<th>Chiến lược</th><th></th></tr></thead><tbody>';
    const td = today();
    let cards = '';
    rows.forEach((r) => {
      const p = r.p, m = r.m, ready = p.lots.reduce((s, l) => s + (J.sessions(l.date, td) >= (p.costs.settleDays || 0) ? l.qty : 0), 0);
      h += '<tr class="' + (m && m.broke ? 'jn-broke' : '') + '"><td>' + symCell(p.sym) + (p.side < 0 ? ' <span class="jn-tag">Bán khống</span>' : '') + (p.kind === 'cw' ? cwTag(p.sym) : '') + '</td><td class="num">' + num(p.qty, 0) + (ready < p.qty && p.kind !== 'deriv' ? '<small title="Còn lại đang chờ về T+2">bán được ' + num(ready, 0) + '</small>' : '') + '</td>' +
        '<td class="num" title="Gồm phí mua">' + px(p.avgFee, p.sym) + '</td><td class="num">' + (m ? px(m.price, p.sym) : '—') + '</td>' +
        '<td class="num ' + (m ? cls(m.pnl) : '') + '">' + (m ? sg(m.pnl, money) : '—') + (p.realized ? '<small title="Đã chốt một phần">đã chốt ' + sg(p.realized, money) + '</small>' : '') + '</td><td class="num ' + (m ? cls(m.pnl) : '') + '">' + (m ? sg(m.pct, pct) : '—') + '</td><td class="num">' + (m && m.R != null ? sg(m.R, (x) => num(x, 1)) : '—') + '</td>' +
        '<td class="num">' + (p.stop ? px(p.stop, p.sym) + (m ? '<small class="' + (m.broke ? 'down' : '') + '">' + (m.broke ? 'đã thủng' : 'còn ' + pct(m.toStop)) + '</small>' : '') : '<button type="button" class="jn-link" data-do="M" data-s="' + p.sym + '">Đặt</button>') + '</td>' +
        '<td class="num">' + (p.target ? px(p.target, p.sym) + (m ? '<small>' + (m.toTarget > 0 ? 'còn ' + pct(m.toTarget) : 'đã đạt') + '</small>' : '') : '—') + '</td><td class="num">' + J.sessions(p.openDate, td) + '</td><td class="jn-wrap">' + esc(cut(p.setup || '', 40)) + '</td>' +
        '<td class="jn-do">' + acts(p) + '</td></tr>';
      const lv = (l, v, d) => '<div><span>' + l + '</span><b>' + (v ? px(v, p.sym) : '—') + '</b>' + (v && m ? '<small class="' + (d <= 0 && l === 'Cắt lỗ' ? 'down' : '') + '">' + (d > 0 ? 'còn ' + pct(d) : l === 'Cắt lỗ' ? 'đã thủng' : 'đã đạt') + '</small>' : '') + '</div>';
      cards += '<article class="jn-pos' + (m && m.broke ? ' broke' : '') + '"><header>' + symCell(p.sym) + (p.side < 0 ? ' <span class="jn-tag">Bán khống</span>' : '') + '<span class="' + (m ? cls(m.pnl) : '') + '">' + (m ? sg(m.pnl, money) + ' (' + sg(m.pct, pct) + ')' : '—') + '</span></header>' +
        '<p>' + num(p.qty, 0) + (ready < p.qty && p.kind !== 'deriv' ? ' (bán được ' + num(ready, 0) + ')' : '') + ', ' + J.sessions(p.openDate, td) + ' phiên' + (p.setup ? ', ' + esc(cut(p.setup, 40)) : '') + (p.kind === 'cw' ? ' ' + cwTag(p.sym) : '') + '</p>' +
        '<div class="jn-lv"><div><span>Giá vốn</span><b>' + px(p.avgFee, p.sym) + '</b></div><div><span>Giá nay</span><b>' + (m ? px(m.price, p.sym) : '—') + '</b></div>' + lv('Cắt lỗ', p.stop, m && m.toStop) + lv('Chốt lời', p.target, m && m.toTarget) + '</div><div class="jn-row">' + acts(p) + '</div></article>';
    });
    // Điện thoại không có tiêu đề cột: chọn cách xếp bằng ô chọn (cùng trạng thái với bảng).
    const so = state.sort.open, opt = (k, d, l) => '<option value="' + k + ':' + d + '"' + (so.key === k && (k === '' || so.dir === d) ? ' selected' : '') + '>' + l + '</option>';
    const sel = rows.length > 1 ? '<label class="jn-sortsel">Xếp theo <select class="input" data-sortsel="open">' + opt('', -1, 'Mặc định') + opt('pnl', -1, 'Lãi lỗ, cao trước') + opt('pnl', 1, 'Lãi lỗ, thấp trước') +
      opt('pct', -1, '%, cao trước') + opt('pct', 1, '%, thấp trước') + opt('sess', -1, 'Giữ lâu nhất') + opt('sym', 1, 'Mã A → Z') + '</select></label>' : '';
    h += '</tbody></table></div>' + sel + '<div class="jn-cards">' + cards + '</div>';
    if (rows.length >= 2) h += allocHtml(rows, cap);
    // Các mã đang nắm: xem chung trên Bảng giá (tab Đang nắm, giá realtime), hoặc thêm cả vào Danh mục theo dõi chung.
    h += '<div class="jn-row jn-open-acts"><button type="button" class="btn btn-sm" data-act="open-board">Xem trên Bảng giá</button>' +
      (VST.watchStore ? '<button type="button" class="btn btn-sm" data-act="open-watch">Thêm các mã này vào Danh mục theo dõi</button>' : '') + '<span id="jn-open-msg" class="dim" role="status"></span></div>';
    return h + '<p class="jn-hint">' + (state.priceAt ? 'Giá lúc ' + new Date(state.priceAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) + '. ' : '') + 'Giá cổ phiếu ghi theo nghìn đồng.</p>';
  }
  function closedHtml() {
    const all = state.built.trades;
    if (!all.length) return empty('Chưa có lệnh nào đóng hết. Bán hết số cổ phiếu của một mã thì lệnh chuyển sang đây.');
    const rows = sortList(all.filter(match).reverse(), state.sort.closed,
      { sym: (t) => t.sym, in: (t) => J.dayMs(t.openDate), out: (t) => J.dayMs(t.closeDate), sess: (t) => t.sess, pnl: (t) => t.pnl, pct: (t) => t.pct, R: (t) => t.R });
    if (!rows.length) return none();
    let h = '<div class="table-scroll"><table class="board jn-table jn-click"><thead><tr>' + th('closed', 'sym', 'Mã') + th('closed', 'in', 'Vào') + th('closed', 'out', 'Ra') + th('closed', 'sess', 'Phiên', 1) + '<th class="num">Số lượng</th><th class="num">Giá vào</th><th class="num">Giá ra</th>' + th('closed', 'pnl', 'Lãi lỗ', 1) + th('closed', 'pct', '%', 1) + th('closed', 'R', 'R', 1, 'Lãi lỗ chia cho số tiền chấp nhận mất lúc vào lệnh') + '<th>Chiến lược</th><th>Lý do bán</th></tr></thead><tbody>';
    rows.slice(0, state.more).forEach((t) => {
      const on = state.openRow === t.id;
      h += '<tr data-row="' + esc(t.id) + '" tabindex="0" aria-expanded="' + on + '"><td>' + symCell(t.sym) + (t.side < 0 ? ' <span class="jn-tag">Bán khống</span>' : '') + '</td><td>' + day(t.openDate) + '</td><td>' + day(t.closeDate) + '</td><td class="num">' + t.sess + '</td><td class="num">' + num(t.qty, 0) + '</td><td class="num">' + px(t.avgIn, t.sym) + '</td><td class="num">' + px(t.avgOut, t.sym) + '</td>' +
        '<td class="num ' + cls(t.pnl) + '">' + sg(t.pnl, money) + '</td><td class="num ' + cls(t.pnl) + '">' + sg(t.pct, pct) + '</td><td class="num">' + (t.R == null ? '—' : sg(t.R, (x) => num(x, 1))) + '</td><td class="jn-wrap">' + esc(cut(t.setup || '', 40)) + '</td><td class="jn-wrap">' + esc(J.labelOf(J.EXITS, t.exit)) + '</td></tr>';
      if (on) h += '<tr class="jn-detail"><td colspan="12">' + tradeDetail(t) + '</td></tr>';
    });
    return h + '</tbody></table></div>' + moreBtn(rows.length) + '<p class="jn-hint">Bấm một dòng để xem lý do, từng lần khớp và sửa.</p>';
  }
  // Diễn biến sau khi thoát lệnh: giá đi tiếp bao nhiêu trong vài phiên sau đó và tới phiên gần nhất (so với giá bán).
  function afterText(t, c) {
    const s = t.side > 0, mv = (x) => (x > 0 ? (s ? 'cao hơn' : 'thấp hơn') + ' giá ' + (s ? 'bán ' : 'mua lại ') + pct(x) : (s ? 'không vượt giá bán' : 'không xuống dưới giá mua lại'));
    return c.afterN + ' phiên sau đó giá có lúc ' + mv(c.after) + (c.nowN > c.afterN && c.now != null ? '; đến phiên gần nhất ' + (c.now >= 0 ? (s ? 'cao hơn ' : 'thấp hơn ') : (s ? 'thấp hơn ' : 'cao hơn ')) + pct(Math.abs(c.now)) : '') + (c.adj ? ' (ước theo giá đã điều chỉnh)' : '') + '.';
  }
  // Mở chi tiết một lệnh đã đóng mà chưa có nến của mã đó: tải riêng mã đó (từ ngày mua sớm nhất của mã, như loadBars).
  async function loadOne(sym) {
    if (state.bars[sym] || isDeriv(sym) || state.barsOne || state.barsBusy) return;
    const first = state.built.trades.filter((t) => t.sym === sym).reduce((a, t) => (t.openDate < a ? t.openDate : a), today());
    state.barsOne = sym;
    renderList();
    try {
      const days = Math.ceil((Date.now() - J.dayMs(first)) / 86400000) + 60;
      const res = await new VST.VndirectSource({ batchSize: 1 }).getHistoryBatch([sym], { label: 'Ngày', resolution: 'D', days: days });
      if (res[sym] && res[sym].bars && res[sym].bars.length) state.bars[sym] = res[sym].bars;
    } catch (e) { /* để trống */ }
    state.barsOne = null;
    if (state.tab === 'book' && state.list === 'closed') renderList();
  }
  function tradeDetail(t) {
    const line = (l, v) => (v ? '<div><dt>' + l + '</dt><dd>' + v + '</dd></div>' : '');
    const by = {}; state.book.fills.forEach((f) => { by[f.id] = f; });
    const c = state.bars[t.sym] ? J.context(t, state.bars[t.sym]) : null;
    return '<dl class="jn-dl">' + line('Lý do vào', esc(t.reason)) + line('Cảm xúc', esc([J.labelOf(J.MOODS, t.mood), t.moodOut && 'lúc bán: ' + J.labelOf(J.MOODS, t.moodOut).toLowerCase()].filter(Boolean).join(', '))) +
      line('Kế hoạch', t.stop0 ? 'cắt lỗ ' + px(t.stop0, t.sym) + (t.target0 ? ', chốt lời ' + px(t.target0, t.sym) : '') + (t.rr ? ', lời gấp ' + num(t.rr, 1) + ' lần lỗ' : '') : 'không đặt cắt lỗ') +
      line('Phí và thuế', full(t.fees + t.tax)) + line('Cổ tức', t.div ? full(t.div) : '') + line('Lãi lỗ', '<b class="' + cls(t.pnl) + '">' + sg(t.pnl, full) + '</b>') +
      line('Sau khi bán', c && c.afterN ? afterText(t, c) : state.barsOne === t.sym ? 'đang tải giá…' : '') +
      line('Trong lúc nắm', c ? 'có lúc lãi ' + pct(Math.max(0, c.mfe)) + ', có lúc lỗ ' + pct(Math.max(0, -c.mae)) + (c.adj ? ' (ước theo giá đã điều chỉnh)' : '') : '') + line('Ghi chú', t.notes.map((n) => esc(day(n.date) + ': ' + n.text)).join('<br>')) + '</dl>' +
      '<ul class="jn-legs">' + t.fills.filter((id, i, a) => a.indexOf(id) === i && by[id]).map((id) => '<li><span>' + day(by[id].date) + '</span><span>' + esc(describe(by[id])) + '</span><button type="button" class="jn-link" data-edit="' + esc(id) + '">Sửa</button></li>').join('') + '</ul>' +
      '<button type="button" class="btn btn-sm" data-chart="' + esc(t.sym) + '">Mở Đồ thị kỹ thuật</button>';
  }
  function fillsHtml() {
    const rows = state.book.fills.filter(match).sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
    if (!rows.length) return none();
    return '<div class="table-scroll"><table class="board jn-table"><thead><tr><th>Mã</th><th>Ngày</th><th>Loại</th><th class="num">Giá</th><th class="num">Số lượng</th><th class="num">Cắt lỗ</th><th class="num">Chốt lời</th><th>Chiến lược, lý do</th><th></th></tr></thead><tbody>' +
      rows.slice(0, state.more).map((f) => '<tr><td>' + symCell(f.sym) + '</td><td>' + day(f.date) + '</td><td><span class="jn-tag ' + (f.side === 'B' ? 'up' : f.side === 'S' ? 'down' : '') + '">' + J.SIDES[f.side] + '</span></td><td class="num">' + (f.side === 'D' ? num(f.price * 1000, 0) + ' đ' : px(f.price, f.sym)) + '</td><td class="num">' + (f.qty ? num(f.qty, 0) : '—') + '</td><td class="num">' + px(f.stop, f.sym) + '</td><td class="num">' + px(f.target, f.sym) + '</td>' +
        '<td class="jn-wrap">' + esc(cut([f.setup, f.reason || J.labelOf(J.EXITS, f.exit), f.note].filter(Boolean).join('. '), 90)) + '</td><td class="jn-do"><button type="button" class="btn btn-sm" data-edit="' + esc(f.id) + '">Sửa</button><button type="button" class="btn btn-sm btn-danger" data-del="' + esc(f.id) + '">Xóa</button></td></tr>').join('') +
      '</tbody></table></div>' + moreBtn(rows.length);
  }
  const moreBtn = (n) => (n > state.more ? '<button type="button" class="btn jn-more" data-act="more">Xem thêm ' + Math.min(STEP, n - state.more) + ' dòng</button>' : '');

  // ---------- Thống kê ----------
  function periodFrom() {
    const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
    if (state.period === 'ytd') return y + '-01-01';
    if (state.period === 'month') return t.slice(0, 8) + '01';
    if (state.period === 'all') return '';
    const d = new Date(Date.UTC(y, m - 1 - (state.period === '3m' ? 3 : 12), +t.slice(8, 10)));
    return d.toISOString().slice(0, 10);
  }
  function scope() {
    const from = periodFrom();
    return { trades: state.built.trades.filter((t) => t.closeDate >= from), events: state.built.events.filter((e) => e.date >= from) };
  }
  function renderStats() {
    const box = $('jn-body'), D = scope(), s = J.stats(D.trades), set = state.book.settings;
    let h = '<div class="jn-bar">' + seg('jn-period', PERIODS, state.period, 'Thời gian') + '<span class="dim jn-note-r">Tính theo ngày đóng lệnh, sau phí và thuế</span>' +
      (VST.symbolReportView && (D.trades.length || state.built.open.length) ? '<button type="button" class="btn btn-sm" data-act="report" title="Báo cáo 1 trang: lãi lỗ, từng tháng, lệnh lãi lỗ lớn nhất, chiến lược, vị thế đang nắm; in hoặc lưu PDF">Báo cáo PDF</button>' : '') + '</div>';
    if (!D.events.length) {
      box.innerHTML = h + empty(state.built.events.length ? 'Khoảng thời gian này chưa chốt lệnh nào.' : 'Chưa có lệnh nào chốt lãi lỗ. Ghi ít nhất một lệnh mua và một lệnh bán thì có thống kê.');
      return;
    }
    const c = J.curve(D.events, set.capital), k = (l, v, sub, cl, tip) => '<div class="jn-kpi"' + (tip ? ' title="' + esc(tip) + '"' : '') + '><span>' + l + '</span><b class="' + (cl || '') + '">' + v + '</b><small>' + (sub || '') + '</small></div>';
    const R = (x) => sg(x, (v) => num(v, 2)) + ' R';
    h += '<div class="jn-kpis">' + k('Lãi lỗ đã chốt', sg(c.total, money), (set.capital ? sg(c.total / set.capital, pct) + ' vốn, ' : '') + s.n + ' lệnh đã đóng', cls(c.total), 'Gồm cả phần bán bớt của lệnh đang nắm và cổ tức');
    if (s.n) h += k('Tỷ lệ thắng', pct(s.winRate, 0), s.wins + ' thắng, ' + s.losses + ' thua' + (s.even ? ', ' + s.even + ' hòa' : '')) +
      k('Lãi TB và lỗ TB', (s.avgWinPct == null ? '—' : '+' + pct(s.avgWinPct)) + ' / ' + (s.avgLossPct == null ? '—' : '−' + pct(s.avgLossPct)), s.payoff ? 'lãi bằng ' + num(s.payoff) + ' lần lỗ' : 'chưa đủ cả lệnh lãi lẫn lỗ') +
      k('Kỳ vọng mỗi lệnh', sg(s.expect, money), sg(s.expectPct, pct) + ' mỗi lệnh', cls(s.expect), 'Trung bình một lệnh mang về bao nhiêu') +
      k('Hệ số lợi nhuận', pfText(s.pf), 'tổng lãi chia tổng lỗ', '', 'Trên 1 là có lãi') +
      k('Bội số R trung bình', s.nR ? R(s.avgR) : '—', s.nR ? s.nR + ' lệnh có cắt lỗ' : 'cần ghi giá cắt lỗ', s.nR ? cls(s.avgR) : '', 'Lãi lỗ chia cho số tiền chấp nhận mất lúc vào lệnh') +
      k('Chuỗi thua dài nhất', s.maxLoss + ' lệnh', s.streak < -1 ? 'đang thua ' + -s.streak + ' lệnh liền' : s.streak > 1 ? 'đang thắng ' + s.streak + ' lệnh liền' : 'thắng dài nhất ' + s.maxWin + ' lệnh') +
      k('Sụt giảm lớn nhất', c.dd.value ? '−' + money(c.dd.value) : '0 đ', c.dd.value ? (c.dd.pct != null ? pct(c.dd.pct) + ' tài khoản, ' : '') + 'tới ' + day(c.dd.to) : 'chưa sụt giảm', c.dd.value ? 'down' : '', 'Từ mức lãi cộng dồn cao nhất xuống mức thấp nhất sau đó, chỉ tính lệnh đã chốt') +
      k('Giữ lệnh (trung vị)', num(s.hold, 0) + ' phiên', 'lãi ' + num(s.holdWin, 0) + ', lỗ ' + num(s.holdLoss, 0) + ' phiên');
    h += '</div>';
    const rd = J.reading(s, { curve: c });
    if (rd.length) h += '<div class="jn-read"><h3>Đọc nhanh</h3><ul>' + rd.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    h += '<div class="jn-charts"><section class="jn-wide"><h3>Lãi lỗ cộng dồn' + (set.capital ? ' so với VN-Index' : '') + '</h3><div id="jn-c1" class="lab-chart"></div>' +
      (set.capital ? '<p class="jn-hint" id="jn-ix-note">Đường đứt nét: lãi lỗ nếu để cả số vốn đã khai vào VN-Index từ ngày mua đầu tiên. Đường liền chỉ tính phần đã chốt.</p>'
        : '<p class="jn-hint"><button type="button" class="jn-link" data-act="go-set">Khai vốn</button> để so lãi lỗ với VN-Index cùng số vốn.</p>') + '</section><section><h3>Lãi lỗ từng tháng</h3><div id="jn-c2" class="lab-chart"></div></section>' +
      '<section><h3>' + (s.nR >= 5 ? 'Phân bố bội số R' : 'Phân bố lãi lỗ mỗi lệnh') + '</h3><div id="jn-c3" class="lab-chart"></div></section></div>';
    h += calHtml(D.events);
    if (s.n) h += '<section class="jn-groups"><h3>So từng nhóm lệnh</h3><div class="jn-pills" id="jn-by" role="group" aria-label="Chia nhóm theo">' + Object.keys(J.GROUPS).map((g) => '<button type="button" data-v="' + g + '" class="' + (g === state.by ? 'active' : '') + '" aria-pressed="' + (g === state.by) + '">' + J.GROUPS[g].label + '</button>').join('') + '</div><div id="jn-gt"></div></section>';
    box.innerHTML = h;
    drawCharts(D, s, c);
    if (s.n) renderGroups(D.trades);
  }
  // VN-Index ngày (so lãi lỗ cộng dồn với để cả vốn vào chỉ số): tải một lần khi có vốn khai và có đường lãi lỗ.
  async function loadIx(from) {
    if (state.ixBusy || (state.ix && state.ix.from <= from)) return;
    state.ixBusy = true;
    try {
      const days = Math.ceil((Date.now() - from) / 86400000) + 10;
      const bars = await new VST.VndirectSource({ batchSize: 1 }).getHistory('VNINDEX', { label: 'Ngày', resolution: 'D', days: days });
      state.ix = bars && bars.length ? { from: from, bars: bars } : { from: from, bars: [], err: true };
    } catch (e) { state.ix = { from: from, bars: [], err: true }; }
    state.ixBusy = false;
    if (state.tab === 'stats') { const y = $('jn-body').scrollTop; render(); $('jn-body').scrollTop = y; }
  }
  function ixSeries(t0, cap) {
    const bars = state.ix && state.ix.bars;
    if (!bars || !bars.length || !(cap > 0)) return null;
    const ms = (b) => b.time * 1000;
    let k = 0; // phiên làm mốc: phiên cuối không sau ngày bắt đầu (giờ nến lệch múi giờ tối đa 1 ngày)
    bars.forEach((b, i) => { if (ms(b) <= t0 + 86400000) k = i; });
    const base = bars[k].close;
    if (!(base > 0)) return null;
    const pts = bars.slice(k).map((b) => [ms(b), cap * (b.close / base - 1)]);
    return pts.length > 1 ? { name: 'VN-Index', color: 'var(--text-dim)', pts: pts, w: 1.5, dash: '5 4' } : null;
  }
  function drawCharts(D, s, c) {
    const T = (d) => J.dayMs(d), pts = c.pts.map((p) => [T(p.date), p.total]);
    // Đường bắt đầu từ 0 ở ngày mua đầu tiên của các lệnh đang xét (để so với VN-Index cùng mốc), không có thì trước ngày chốt đầu một ngày.
    const firstOpen = (D.trades || []).reduce((a, t) => (t.openDate && (!a || t.openDate < a) ? t.openDate : a), '');
    pts.unshift([firstOpen && T(firstOpen) < pts[0][0] ? T(firstOpen) : pts[0][0] - 86400000, 0]);
    const cap = state.book.settings.capital, series = [{ name: 'Đã chốt', color: 'var(--accent)', pts: pts, w: 2 }];
    if (cap > 0) {
      const ix = ixSeries(pts[0][0], cap);
      if (ix) { pts.push([Math.max(pts[pts.length - 1][0], ix.pts[ix.pts.length - 1][0]), c.total]); series.push(ix); }
      else if (!state.ix || state.ix.from > pts[0][0]) loadIx(pts[0][0]);
      const note = $('jn-ix-note');
      if (note && state.ix && state.ix.err) note.textContent = 'Không tải được VN-Index để so sánh.';
      else if (note && ix) {
        const last = ix.pts[ix.pts.length - 1][1];
        note.innerHTML += ' Đến nay: đã chốt <b class="' + cls(c.total) + '">' + sg(c.total, money) + '</b>, VN-Index cùng vốn <b class="' + cls(last) + '">' + sg(last, money) + '</b>.';
      }
    }
    LC.lines($('jn-c1'), { h: 230, zero: true, padL: 62, label: 'Lãi lỗ cộng dồn', series: series, endLabels: series.length > 1, xFmt: (x) => { const d = new Date(x).toISOString(); return d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4); },
      tipX: (x) => day(new Date(x).toISOString().slice(0, 10)), yFmt: money });
    const m = J.monthly(D.events).slice(-24);
    LC.bars($('jn-c2'), { h: 210, fmt: money, values: false, label: 'Lãi lỗ từng tháng', items: m.map((x) => ({ label: x.month.slice(5) + '/' + x.month.slice(2, 4), v: x.pnl, tip: '<b>Tháng ' + x.month.slice(5) + '/' + x.month.slice(0, 4) + '</b><span><i>Lãi lỗ</i>' + sg(x.pnl, full) + '</span><span><i>Lần bán</i>' + x.n + '</span>' })), labelMin: 40 });
    const useR = s.nR >= 5, v = D.trades.map((t) => (useR ? t.R : t.pct * 100)).filter((x) => x != null);
    LC.hist($('jn-c3'), { h: 210, bins: v.length ? LC.binOf(v.concat(0), 12).map((b) => (b.x0 <= 0 && b.x1 > 0 ? Object.assign(b, { n: b.n - 1 }) : b)) : [], fmt: (x) => num(x, 1) + (useR ? ' R' : '%'), unit: 'Số lệnh', label: 'Phân bố kết quả', marks: s.n >= 5 ? [{ x: useR ? s.avgR : s.expectPct * 100, label: 'trung bình', color: 'var(--ref)' }] : [] });
  }
  // Lịch lãi lỗ theo ngày chốt, 3 tháng gần nhất có lệnh chốt (thứ Hai đến thứ Sáu, cột cuối là tổng tuần). Màu đậm theo cỡ lãi lỗ so với ngày lớn nhất.
  function calHtml(events) {
    const cal = J.calendar(events, 3).reverse();
    state.calDays = {};
    if (!cal.length) return '';
    let max = 0;
    cal.forEach((m) => m.weeks.forEach((w) => w.days.forEach((d) => { if (d && d.n) max = Math.max(max, Math.abs(d.pnl)); })));
    const td = today(), mini = (x) => { const v = Math.abs(x); return v >= 1e9 ? num(x / 1e9, 1) + ' tỷ' : v >= 1e6 ? num(x / 1e6, v >= 1e8 ? 0 : 1) + 'tr' : num(x / 1e3, 0) + 'k'; };
    const cell = (d) => {
      if (!d) return '<span class="jn-cal-d jn-cal-x"></span>';
      const dd = +d.date.slice(8, 10), future = d.date > td;
      const note = (state.book.days || {})[d.date] ? ' jn-cal-n' : '';
      if (!d.n) return note ? '<button type="button" class="jn-cal-d' + note + (d.date === td ? ' jn-cal-t' : '') + '" data-act="day-open" data-day="' + d.date + '" title="' + esc(day(d.date) + ': có ghi chú phiên, bấm để xem') + '"><i>' + dd + '</i></button>'
        : '<span class="jn-cal-d' + (future ? ' jn-cal-f' : '') + (d.date === td ? ' jn-cal-t' : '') + '"><i>' + dd + '</i></span>';
      const a = max ? Math.round(18 + 62 * Math.abs(d.pnl) / max) : 40;
      state.calDays[d.date] = d;
      return '<button type="button" class="jn-cal-d jn-cal-on ' + (d.pnl > 0 ? 'up' : d.pnl < 0 ? 'down' : '') + note + (d.date === td ? ' jn-cal-t' : '') + '" data-act="cal-day" data-day="' + d.date + '" aria-pressed="false" style="--a:' + a + '%" title="' + esc(day(d.date) + ': ' + sg(d.pnl, money) + ', ' + d.n + ' lần chốt (' + d.syms.join(', ') + '). Bấm để xem từng lệnh') + '"><i>' + dd + '</i><b>' + sg(d.pnl, mini) + '</b></button>';
    };
    return '<section class="jn-cal"><h3>Lịch lãi lỗ theo ngày chốt</h3><div class="jn-cal-ms">' + cal.map((m) =>
      '<div class="jn-cal-m"><div class="jn-cal-h"><b>Tháng ' + (+m.month.slice(5)) + '/' + m.month.slice(0, 4) + '</b><span class="' + cls(m.pnl) + '">' + sg(m.pnl, money) + '</span></div>' +
      '<div class="jn-cal-g"><span class="jn-cal-wd">T2</span><span class="jn-cal-wd">T3</span><span class="jn-cal-wd">T4</span><span class="jn-cal-wd">T5</span><span class="jn-cal-wd">T6</span><span class="jn-cal-wd">Tuần</span>' +
      m.weeks.map((w) => w.days.map(cell).join('') + '<span class="jn-cal-w ' + (w.n ? cls(w.pnl) : 'dim') + '">' + (w.n ? sg(w.pnl, mini) : '·') + '</span>').join('') + '</div></div>').join('') +
      '</div><div id="jn-cal-out" class="jn-cal-out" aria-live="polite" hidden></div><p class="jn-hint">Ô màu là ngày có chốt lãi lỗ (gồm bán bớt và cổ tức), màu càng đậm số tiền càng lớn, bấm vào ô để xem từng lệnh. Chốt vào cuối tuần được tính vào thứ Sáu.</p></section>';
  }
  // Danh sách các lần chốt của một ngày trên lịch (bấm lại ô đó thì ẩn).
  function calDay(b) {
    const out = $('jn-cal-out'), d = state.calDays && state.calDays[b.dataset.day];
    if (!out || !d) return;
    const again = b.getAttribute('aria-pressed') === 'true';
    document.querySelectorAll('.jn-cal-on[aria-pressed="true"]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    if (again) { out.hidden = true; return; }
    b.setAttribute('aria-pressed', 'true');
    const kind = (e) => { if (e.div) return 'cổ tức'; const t = state.built.trades.find((x) => x.id === e.id); return t && t.closeDate === e.date ? 'chốt hết' : 'bán bớt'; };
    out.innerHTML = '<div class="jn-cal-oh"><b>' + day(d.date) + '</b><span class="' + cls(d.pnl) + '">' + sg(d.pnl, money) + '</span></div><ul>' +
      d.list.slice().sort((x, y) => x.pnl - y.pnl).map((e) => '<li>' + symCell(e.sym) + ' <span class="dim">' + kind(e) + (e.date !== d.date ? ', ngày ' + day(e.date) : '') + '</span><b class="' + cls(e.pnl) + '">' + sg(e.pnl, money) + '</b></li>').join('') + '</ul>' +
      ((state.book.days || {})[d.date] ? '<p class="jn-cal-note"><b>Ghi chú phiên:</b> ' + esc((state.book.days || {})[d.date]) + '</p>' : '') +
      '<button type="button" class="jn-link" data-act="day-open" data-day="' + d.date + '">' + ((state.book.days || {})[d.date] ? 'Sửa ghi chú' : 'Viết ghi chú phiên này') + '</button>';
    out.hidden = false;
  }
  function renderGroups(trades) {
    const g = J.groups(trades, state.by), max = Math.max.apply(null, g.map((x) => Math.abs(x.net))) || 1;
    $('jn-gt').innerHTML = '<div class="table-scroll"><table class="board jn-table"><thead><tr><th>' + J.GROUPS[state.by].label + '</th><th class="num">Số lệnh</th><th class="num">Thắng</th><th class="num">TB mỗi lệnh</th><th class="num" title="Tổng lãi chia tổng lỗ">Hệ số LN</th><th class="num">R TB</th><th class="num">Tổng lãi lỗ</th><th class="jn-barcol"></th></tr></thead><tbody>' +
      g.map((x) => '<tr class="' + (x.n < 5 ? 'jn-few' : '') + '"><td class="jn-wrap">' + (state.by === 'sym' ? symCell(x.key) : esc(x.key)) + (x.n < 5 ? '<small>ít lệnh</small>' : '') + '</td><td class="num">' + x.n + '</td><td class="num">' + pct(x.winRate, 0) + '</td><td class="num ' + cls(x.expectPct) + '">' + sg(x.expectPct, pct) + '</td><td class="num">' + pfText(x.pf) + '</td><td class="num">' + (x.nR ? sg(x.avgR, (v) => num(v)) : '—') + '</td><td class="num ' + cls(x.net) + '">' + sg(x.net, money) + '</td><td class="jn-barcol"><i class="' + cls(x.net) + '" style="width:' + Math.round(Math.abs(x.net) / max * 100) + '%"></i></td></tr>').join('') +
      '</tbody></table></div><p class="jn-hint">Nhóm dưới 5 lệnh để mờ vì kết quả còn do may rủi, chưa nên rút ra điều gì.</p>';
  }

  // ---------- Ghi chú phiên ----------
  // Mỗi ngày một ghi chú (state.book.days, lưu cùng sổ, có trong file sao lưu). Bên cạnh là kết quả ngày đó theo sổ: số lần chốt và lãi lỗ,
  // số dòng mua bán đã ghi. Chữ đang gõ giữ ở state.dayDraft để trang vẽ lại (giá mới, trang khác sửa sổ) không làm mất.
  function dayFacts(date) {
    const ev = state.built.events.filter((e) => e.date === date), fills = state.book.fills.filter((f) => f.date === date && (f.side === 'B' || f.side === 'S'));
    const pnl = ev.reduce((a, e) => a + e.pnl, 0), syms = [...new Set(ev.map((e) => e.sym))];
    return { n: ev.length, pnl: pnl, syms: syms, buys: fills.filter((f) => f.side === 'B').length, sells: fills.filter((f) => f.side === 'S').length };
  }
  function dayLabel(date) { return J.WEEKDAYS[new Date(J.dayMs(date)).getUTCDay()] + ', ' + day(date); }
  function renderDays() {
    const box = $('jn-body'), days = state.book.days || {}, td = today();
    const date = state.dayDate && state.dayDate <= td ? state.dayDate : td;
    state.dayDate = date;
    const txt = state.dayDraft && state.dayDraft.date === date ? state.dayDraft.text : days[date] || '', f = dayFacts(date);
    const fact = (f.n ? 'Chốt ' + f.n + ' lần (' + f.syms.map(esc).join(', ') + '): <b class="' + cls(f.pnl) + '">' + sg(f.pnl, money) + '</b>' : 'Không chốt lệnh nào') +
      (f.buys || f.sells ? ' · ghi ' + (f.buys ? f.buys + ' dòng mua' : '') + (f.buys && f.sells ? ', ' : '') + (f.sells ? f.sells + ' dòng bán' : '') : '');
    const keys = Object.keys(days).sort().reverse();
    box.innerHTML = '<section class="jn-days"><div class="jn-days-ed"><div class="jn-days-h"><label class="jn-days-d"><span>Ngày</span><input id="jn-day-date" class="input" type="date" max="' + td + '" value="' + date + '"></label>' +
      '<p class="jn-days-f">' + esc(dayLabel(date)) + ' · ' + fact + '</p></div>' +
      '<label class="sr-only" for="jn-day-text">Ghi chú phiên ' + day(date) + '</label><textarea id="jn-day-text" class="input" rows="6" maxlength="' + J.DAY_LEN + '" placeholder="Thị trường hôm nay thế nào? Lệnh nào làm đúng kế hoạch, lệnh nào chưa? Phiên sau cần chú ý gì?">' + esc(txt) + '</textarea>' +
      '<div class="jn-row"><button type="button" class="btn btn-primary" data-act="day-save">Lưu ghi chú</button>' + (days[date] ? '<button type="button" class="btn" data-act="day-del">Xóa</button>' : '') +
      '<span id="jn-day-msg" class="dim" role="status"></span></div>' +
      '<p class="jn-hint">Ghi chú lưu cùng sổ trên trình duyệt này và có trong file sao lưu. Ngày có ghi chú hiện chấm nhỏ trên Lịch lãi lỗ ở tab Thống kê. Ctrl + Enter để lưu.</p></div>' +
      (keys.length ? '<div class="jn-days-list"><h3>Các ghi chú (' + keys.length + ')</h3><ul>' + keys.slice(0, 120).map((k) => {
        const g = dayFacts(k);
        return '<li><button type="button" class="jn-days-it' + (k === date ? ' on' : '') + '" data-act="day-open" data-day="' + k + '"><span class="jn-days-ih"><b>' + esc(dayLabel(k)) + '</b>' + (g.n ? '<i class="' + cls(g.pnl) + '">' + sg(g.pnl, money) + '</i>' : '') + '</span>' +
          '<span class="jn-days-ip">' + esc(days[k].length > 220 ? days[k].slice(0, 220) + '…' : days[k]) + '</span></button></li>';
      }).join('') + '</ul></div>' : '') + '</section>';
    const ta = $('jn-day-text');
    ta.addEventListener('input', () => { state.dayDraft = { date: state.dayDate, text: ta.value }; });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ACTS['day-save'](); } });
    $('jn-day-date').addEventListener('change', (e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { keepDraft(); state.dayDate = v; renderDays(); } });
  }
  // Đổi ngày khi chữ đang gõ chưa lưu: lưu luôn để khỏi mất.
  function keepDraft() {
    const d = state.dayDraft;
    if (d && d.text.trim() !== ((state.book.days || {})[d.date] || '')) { state.book = J.setDay(state.book, d.date, d.text); save(); }
    state.dayDraft = null;
  }
  function daySave(del) {
    const date = state.dayDate || today(), ta = $('jn-day-text'), t = del ? '' : (ta ? ta.value : '');
    if (del && !window.confirm('Xóa ghi chú ngày ' + day(date) + '?')) return;
    state.book = J.setDay(state.book, date, t);
    state.dayDraft = null;
    const ok = save();
    renderDays();
    const m = $('jn-day-msg');
    if (m) m.textContent = !ok ? 'Trình duyệt không cho lưu.' : del ? 'Đã xóa.' : t.trim() ? 'Đã lưu.' : 'Ghi chú trống nên đã bỏ ngày này.';
  }

  // ---------- Lỗi hay gặp ----------
  function renderErrors() {
    const box = $('jn-body'), D = scope(), set = state.book.settings;
    let h = '<div class="jn-bar">' + seg('jn-period', PERIODS, state.period, 'Thời gian') + '<span class="dim jn-note-r">Xét ' + D.trades.length + ' lệnh đã đóng theo quy tắc cố định</span></div>';
    if (!D.trades.length) { box.innerHTML = h + empty('Chưa có lệnh nào đóng hết trong khoảng này nên chưa có gì để xét.'); return; }
    const list = J.mistakes(D.trades, { capital: set.capital, bars: state.bars });
    const often = list.filter((x) => x.level === 'often'), few = D.trades.length < J.RULES.minBase;
    h += '<p class="jn-lead">' + (few ? 'Mới có ' + D.trades.length + ' lệnh, cần ít nhất ' + J.RULES.minBase + ' lệnh mỗi quy tắc mới kết luận. Dưới đây chỉ là số đếm.' : often.length ? 'Hay gặp nhất: ' + often.slice(0, 3).map((x) => '<b>' + esc(x.title.toLowerCase()) + '</b> (' + x.n + '/' + x.base + ' lệnh)').join(', ') + '.' : 'Không có lỗi nào lặp lại từ ' + pct(J.RULES.often, 0) + ' số lệnh trở lên.') + '</p>';
    if (state.barsBusy) h += '<p class="state-msg is-loading" id="jn-bars">Đang tải giá quá khứ của ' + state.barsBusy + ' mã…</p>';
    else if (state.barsErr) h += '<p class="state-msg is-error">' + esc(state.barsErr) + ' <button type="button" class="jn-link" data-act="bars">Thử lại</button></p>';
    const LV = { often: 'Hay gặp', some: 'Thỉnh thoảng', few: 'Chưa đủ lệnh', none: 'Không gặp', off: 'Chưa xét được' };
    h += '<div class="jn-errs">' + list.map((x) => {
      let meta;
      if (x.need === 'capital') meta = 'Cần khai số vốn. <button type="button" class="jn-link" data-act="go-set">Khai vốn</button>';
      else if (x.need === 'bars') meta = 'Cần giá quá khứ của các mã. ' + (state.barsBusy ? 'Đang tải…' : '<button type="button" class="jn-link" data-act="bars">Tải giá</button>');
      else meta = (x.base ? '<b>' + x.n + '</b> trong ' + x.base + ' lệnh xét được' + (x.level === 'few' ? ', cần ít nhất ' + J.RULES.minBase + ' lệnh' : ' (' + pct(x.rate, 0) + ')') : 'Chưa có lệnh nào xét được') +
        (x.cost ? '. Mất thêm khoảng <b class="down">' + money(x.cost) + '</b> so với bán đúng mức' : '') +
        (x.compare && x.level !== 'few' ? '. Các lệnh này trung bình ' + sg(x.compare.hit, pct) + ', lệnh còn lại ' + sg(x.compare.rest, pct) + (x.compare.hit >= x.compare.rest ? ', nên trong sổ này chưa thấy chúng kém hơn' : '') : '');
      return '<article class="jn-err-card ' + x.level + '"><header><h3>' + esc(x.title) + '</h3><span class="jn-badge">' + LV[x.level] + '</span></header>' + (x.need ? '' : '<div class="jn-meter"><i style="width:' + Math.round((x.rate || 0) * 100) + '%"></i></div>') + '<p>' + meta + '.</p>' +
        '<p class="dim">Quy tắc: ' + esc(x.rule) + '</p>' + (x.level === 'often' || x.level === 'some' ? '<p><b>Cách sửa:</b> ' + esc(x.fix) + '</p>' : '') +
        (x.hits.length ? '<details><summary>Xem ' + x.hits.length + ' lệnh</summary><ul class="jn-hits">' + x.hits.slice(0, 40).map((q2) => '<li><button type="button" class="jn-link" data-trade="' + esc(q2.trade.id) + '">' + esc(q2.trade.sym) + '</button><span>' + day(q2.trade.openDate) + '</span><span>' + esc(q2.text) + '</span><span class="' + cls(q2.trade.pnl) + '">' + sg(q2.trade.pct, pct) + '</span></li>').join('') + '</ul></details>' : '') + '</article>';
    }).join('') + '</div><p class="jn-hint">Đây là phép đếm theo quy tắc, không phải lời khuyên mua bán. Một lần phạm quy tắc chưa chắc đã sai.</p>';
    box.innerHTML = h;
  }
  // Giá quá khứ của các mã đã giao dịch (xét mua đuổi, bán sớm, để lãi thành lỗ). auto: tự tải khi ít mã.
  async function loadBars(auto) {
    const tr = state.built.trades, syms = Array.from(new Set(tr.map((t) => t.sym))).filter((s) => !isDeriv(s)), need = syms.filter((s) => !state.bars[s]);
    if (!need.length || state.barsBusy || (auto && (need.length > AUTO_BARS || state.barsErr))) return;
    const first = tr.reduce((a, t) => (t.openDate < a ? t.openDate : a), today());
    state.barsBusy = need.length; state.barsErr = '';
    if (state.tab === 'errors') render();
    let got = 0;
    try {
      const days = Math.ceil((Date.now() - J.dayMs(first)) / 86400000) + 60;
      const res = await new VST.VndirectSource({ batchSize: 6 }).getHistoryBatch(need, { label: 'Ngày', resolution: 'D', days: days }, (d) => { const el = $('jn-bars'); if (el) el.textContent = 'Đang tải giá quá khứ: ' + d + '/' + need.length + ' mã'; });
      need.forEach((s) => { const r = res[s]; if (r && r.bars && r.bars.length) { state.bars[s] = r.bars; got++; } });
    } catch (e) { /* báo bên dưới */ }
    state.barsBusy = null;
    if (got < need.length) state.barsErr = got ? 'Không tải được giá của ' + (need.length - got) + ' mã, các mã này chưa được xét ở ba quy tắc về giá.' : 'Không tải được giá quá khứ.';
    if (state.tab === 'errors') { const y = $('jn-body').scrollTop; render(); $('jn-body').scrollTop = y; }
  }

  // ---------- Nhập, xuất ----------
  function renderIo() {
    const s = state.book.settings, n = state.book.fills.length, bak = read(J.BAK_KEY);
    const n2 = (x) => num(x, 3);
    $('jn-body').innerHTML = '<div class="jn-io">' +
      '<section class="jn-card jn-where"><h3>Sổ này nằm ở đâu</h3><p>Mọi dòng chỉ lưu trong trình duyệt này, trên máy này. Trang không gửi sổ lên máy chủ, không nối với tài khoản chứng khoán, và máy khác hoặc trình duyệt khác sẽ không thấy sổ.</p><p>Xóa dữ liệu trình duyệt là mất sổ, nên hãy tải file sao lưu đều đặn.</p></section>' +
      '<section class="jn-card"><h3>Sao lưu và khôi phục</h3><p>' + (s.backupAt ? 'Lần sao lưu gần nhất: ' + day(J.dayOf(s.backupAt)) + ', ' + num(s.backupN || 0, 0) + ' dòng.' : 'Chưa sao lưu lần nào.') + ' File sao lưu giữ đủ sổ, chiến lược và thiết lập, dùng để chuyển sang máy khác.</p>' +
      '<div class="jn-row"><button type="button" class="btn btn-primary" data-act="backup"' + (n ? '' : ' disabled') + '>Tải file sao lưu</button><label class="btn jn-file">Khôi phục từ file<input id="jn-restore" type="file" accept=".json,application/json"></label></div><div id="jn-restore-out" aria-live="polite"></div></section>' +
      '<section class="jn-card jn-imp"><h3>Nhập CSV, Excel</h3><p>Nhận file CSV của trang này, sao kê khớp lệnh (CSV hoặc Excel .xlsx, .xls) có các cột Ngày, Mã, Mua/Bán, Khối lượng, Giá, và file Xuất CSV của Danh mục giả lập hoặc Quant. Có thể chép bảng rồi dán vào ô dưới.</p>' +
      '<div class="jn-row"><label class="btn jn-file">Chọn file CSV, Excel<input id="jn-csv" type="file" accept=".csv,.txt,.xlsx,.xls,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"></label></div><textarea id="jn-paste" class="input jn-area" rows="3" placeholder="Hoặc dán bảng vào đây, gồm cả hàng tiêu đề" aria-label="Dán bảng lệnh"></textarea><div id="jn-imp-out" aria-live="polite"></div></section>' +
      '<section class="jn-card" id="jn-set-card"><h3>Phí, thuế và vốn</h3><p>Áp cho cổ phiếu và chứng quyền. Dòng nào ghi phí riêng thì dùng phí đó. Phái sinh dùng mức phí chung của web.</p><form id="jn-set" class="jn-set" novalidate>' +
      [['buyFee', 'Phí mua (%)'], ['sellFee', 'Phí bán (%)'], ['sellTax', 'Thuế bán (%)']].map((x) => '<label class="form-field"><span>' + x[1] + '</span><input class="input" name="' + x[0] + '" inputmode="decimal" value="' + n2(s[x[0]]) + '"></label>').join('') +
      '<label class="form-field jn-cap"><span>Vốn ban đầu (đồng, có thể bỏ trống)</span><input class="input" name="capital" inputmode="numeric" placeholder="200.000.000" value="' + (s.capital ? num(s.capital, 0) : '') + '"></label>' +
      '<label class="form-field jn-cap"><span>Giới hạn lỗ mỗi tháng (% vốn, có thể bỏ trống)</span><input class="input" name="lossMonth" inputmode="decimal" placeholder="5" value="' + (s.lossMonth ? num(s.lossMonth, 1) : '') + '"></label><button type="submit" class="btn">Lưu thiết lập</button></form><p class="jn-hint">Khai vốn thì trang tính thêm sụt giảm theo % và lỗi vào lệnh quá lớn.</p></section>' +
      '<section class="jn-card"><h3>Xuất CSV</h3><p>Mở được bằng Excel và Google Sheets.</p><div class="jn-row"><button type="button" class="btn" data-act="csv"' + (n ? '' : ' disabled') + '>Từng dòng trong sổ</button><button type="button" class="btn" data-act="csv-trades"' + (state.built.trades.length ? '' : ' disabled') + '>Lệnh đã đóng, kèm lãi lỗ</button></div></section>' +
      '<section class="jn-card"><h3>Xóa và hoàn tác</h3>' + (bak && bak.book ? '<p>Đang giữ bản trước lần ' + esc(bak.why || 'thay đổi') + ' ngày ' + day(J.dayOf(bak.at || Date.now())) + ' (' + (bak.book.fills || []).length + ' dòng).</p>' : '<p>Trước mỗi lần nhập, khôi phục hoặc xóa hết, trang giữ lại bản cũ để hoàn tác một bước.</p>') +
      '<div class="jn-row">' + (bak && bak.book ? '<button type="button" class="btn" data-act="undo-bak">Quay về bản đó</button>' : '') + '<button type="button" class="btn btn-danger" data-act="wipe"' + (n ? '' : ' disabled') + '>Xóa hết sổ</button></div></section></div>';
    if (state.imp) renderImport();
  }
  function download(name, text, type) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function doBackup() {
    download('nhat-ky-lenh-' + today() + '.json', J.backup(state.book), 'application/json');
    state.book.settings.backupAt = Date.now(); state.book.settings.backupN = state.book.fills.length;
    save(); render();
    toast('Đã tạo file sao lưu ' + num(state.book.fills.length, 0) + ' dòng');
  }
  function readFile(input, done) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    if (f.size > 8e6) { done(null, 'File quá lớn (trên 8 MB).'); return; }
    f.arrayBuffer().then((b) => {
      const u = new Uint8Array(b);
      // File Excel (.xlsx là zip "PK", .xls là OLE D0 CF 11 E0): đọc bằng SheetJS, đổi trang tính nhiều dòng nhất thành bảng cách tab.
      if ((u[0] === 0x50 && u[1] === 0x4b) || (u[0] === 0xd0 && u[1] === 0xcf && u[2] === 0x11 && u[3] === 0xe0)) {
        if (input.id === 'jn-restore') { done(null, 'Đây là file Excel, không phải file sao lưu .json.'); return; }
        loadXlsx().then(() => done(xlsxText(window.XLSX.read(u, { type: 'array' }))), (err) => done(null, err.message + ' Hoặc lưu file thành CSV, hay chép bảng rồi dán vào ô bên dưới.'));
        return;
      }
      done(J.decodeBytes(u)); // UTF-8, UTF-16 hoặc Windows-1258 (CSV lưu từ Excel tiếng Việt)
    }).catch(() => done(null, 'Không đọc được file này.'));
  }
  // Thư viện đọc Excel (SheetJS, cùng bản trang Xếp hạng cơ bản dùng) chỉ nạp khi chọn file Excel lần đầu.
  let xlsxPromise = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (xlsxPromise) return xlsxPromise;
    xlsxPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = VST.config.powerrank.xlsxUrl;
      s.async = true;
      s.onload = () => (window.XLSX ? resolve() : reject(new Error('Thư viện đọc Excel nạp không đúng.')));
      s.onerror = () => { xlsxPromise = null; s.remove(); reject(new Error('Không tải được thư viện đọc Excel, kiểm tra mạng rồi thử lại.')); };
      document.head.appendChild(s);
    });
    return xlsxPromise;
  }
  // Sổ Excel → chữ cách tab (J.parseCsv đọc được): trang tính nhiều dòng nhất, ô số giữ số gốc, ô ngày là số ngày của Excel.
  function xlsxText(wb) {
    let best = [];
    wb.SheetNames.forEach((name) => {
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
      if (rows.length > best.length) best = rows;
    });
    return best.map((r) => r.map((c) => String(c == null ? '' : c).replace(/[\t\r\n]+/g, ' ').trim()).join('\t')).join('\n');
  }
  function previewImport(text) {
    state.imp = J.parseCsv(text, state.book.fills, Date.now());
    renderImport();
  }
  function renderImport() {
    const out = $('jn-imp-out'), r = state.imp;
    if (!out) return;
    if (!r) { out.innerHTML = ''; return; }
    if (r.error) { out.innerHTML = '<p class="state-msg is-error">' + esc(r.error) + '</p>'; return; }
    const room = J.MAX_FILLS - state.book.fills.length, fills = r.fills.slice(0, Math.max(0, room));
    const bad = r.bad.length ? '<details class="jn-bad"><summary>' + r.bad.length + ' dòng không đọc được, sẽ bỏ qua</summary><ul>' + r.bad.slice(0, 30).map((b) => '<li>Dòng ' + b.row + ', ' + esc(b.text) + '</li>').join('') + '</ul></details>' : '';
    const skip = r.skipped ? ', bỏ ' + r.skipped + ' lệnh hủy hoặc chưa khớp' : '';
    if (!fills.length) { out.innerHTML = '<p class="state-msg is-empty">Không có dòng mới' + (r.dup ? ', ' + r.dup + ' dòng đã có trong sổ' : '') + skip + '.</p>' + bad; return; }
    const B = J.build(state.book.fills.concat(fills), state.book.settings), extra = B.issues.length - state.built.issues.length;
    out.innerHTML = '<p class="jn-lead">Đọc được <b>' + num(fills.length, 0) + '</b> dòng mới của ' + new Set(fills.map((f) => f.sym)).size + ' mã' + (r.dup ? ', bỏ ' + r.dup + ' dòng đã có trong sổ' : '') + skip + (r.fills.length > fills.length ? ', vượt giới hạn nên bỏ ' + (r.fills.length - fills.length) + ' dòng' : '') + '.' + (extra > 0 ? ' Có ' + extra + ' dòng bán chưa thấy dòng mua, vẫn nhập nhưng chưa tính lãi lỗ.' : '') + '</p>' +
      '<div class="table-scroll jn-prev"><table class="board jn-table"><thead><tr><th>Mã</th><th>Ngày</th><th>Loại</th><th class="num">Giá</th><th class="num">Số lượng</th></tr></thead><tbody>' + fills.slice(0, 8).map((f) => '<tr><td>' + symCell(f.sym) + '</td><td>' + day(f.date) + '</td><td>' + J.SIDES[f.side] + '</td><td class="num">' + px(f.price, f.sym) + '</td><td class="num">' + (f.qty ? num(f.qty, 0) : '—') + '</td></tr>').join('') + '</tbody></table></div>' + bad +
      '<div class="jn-row"><button type="button" class="btn btn-primary" data-act="imp-ok">Thêm ' + num(fills.length, 0) + ' dòng vào sổ</button><button type="button" class="btn" data-act="imp-no">Bỏ</button></div>';
  }
  function replaceBook(book, why, text) {
    if (state.book.fills.length && !keepBackup(why)) { toast('Trình duyệt hết chỗ lưu nên chưa giữ được bản cũ. Hãy tải file sao lưu trước.'); return false; }
    state.book = book; state.openRow = null; state.imp = null;
    clearForm(); setSide('B');
    save(); refresh(); loadPrices();
    toast(text);
    return true;
  }
  let restoring = null;
  const ACTS = {
    new: () => openForm({ side: 'B' }),
    more: () => { state.more += STEP; renderList(); },
    backup: doBackup,
    csv: () => download('nhat-ky-lenh-tung-dong-' + today() + '.csv', J.toCsv(state.book.fills), 'text/csv;charset=utf-8'),
    'csv-trades': () => download('nhat-ky-lenh-da-dong-' + today() + '.csv', J.tradesCsv(state.built.trades), 'text/csv;charset=utf-8'),
    'go-io': () => setTab('io'),
    'open-board': () => VST.nav.open('priceboard.html?group=held'),
    'open-watch': () => {
      const WS = VST.watchStore, syms = state.built.open.map((p) => p.sym).filter((s) => /^[A-Z0-9]{3}$/.test(s));
      if (!WS || !syms.length) return;
      const r = WS.addFront(WS.list(), syms);
      WS.save(r.list);
      const el = $('jn-open-msg');
      if (el) el.textContent = r.added.length ? 'Đã thêm ' + r.added.join(', ') + '.' + (r.full ? ' ' + r.full + ' mã chưa thêm được vì danh mục đã đủ ' + WS.MAX + ' mã.' : '') : 'Các mã này đã có trong Danh mục theo dõi.';
    },
    'fill-qty': (btn) => { $('jn-qty').value = num(+btn.dataset.q, 0); state.okWarn = ''; preview(); },
    report: () => {
      const per = (PERIODS.find((x) => x[0] === state.period) || PERIODS[0])[1];
      VST.symbolReportView.open('giao dịch (' + per.toLowerCase() + ')', async function () {
        const D = scope(), s = J.stats(D.trades), set = state.book.settings, c = J.curve(D.events, set.capital);
        return { period: per, capital: set.capital, stats: s, curve: c, monthly: J.monthly(D.events), groups: s.n ? J.groups(D.trades, 'setup') : [], trades: D.trades,
          open: state.built.open.map((p) => ({ p: p, m: J.mark(p, state.price[p.sym]) })), reading: D.events.length ? J.reading(s, { curve: c }) : [],
          notes: Object.keys(state.book.days || {}).filter((k) => k >= periodFrom()).sort().reverse().map((k) => ({ date: k, text: state.book.days[k] })), created: Math.floor(Date.now() / 1000) };
      }, { script: 'journal-report.js', api: 'journalReport', file: 'GiaoDich', empty: 'Chưa có lệnh nào đã chốt hay đang nắm để lập báo cáo.' });
    },
    'cal-day': calDay,
    'day-save': () => daySave(false),
    'day-del': () => daySave(true),
    'day-open': (b) => { keepDraft(); state.dayDate = b.dataset.day; if (state.tab !== 'days') setTab('days'); else { renderDays(); $('jn-body').scrollTop = 0; } },
    'go-set': (b) => { const lm = !!(b && b.closest('.jn-guard')); setTab('io'); const c = $('jn-set-card'); c.scrollIntoView({ block: 'center' }); c.querySelector(lm ? '[name="lossMonth"]' : '[name="capital"]').focus({ preventScroll: true }); },
    bars: () => { state.barsErr = ''; loadBars(false); },
    'imp-ok': () => { const f = state.imp.fills.slice(0, J.MAX_FILLS - state.book.fills.length); replaceBook(Object.assign({}, state.book, { fills: state.book.fills.concat(f) }), 'nhập CSV', 'Đã thêm ' + num(f.length, 0) + ' dòng vào sổ'); },
    'imp-no': () => { state.imp = null; $('jn-paste').value = ''; renderImport(); },
    'res-ok': () => { if (restoring) replaceBook(restoring, 'khôi phục', 'Đã khôi phục ' + num(restoring.fills.length, 0) + ' dòng'); restoring = null; },
    'res-no': () => { restoring = null; $('jn-restore-out').innerHTML = ''; },
    'undo-bak': () => { const b = read(J.BAK_KEY); if (b && b.book) replaceBook(J.clean(b.book), 'quay về bản cũ', 'Đã quay về bản trước đó'); },
    wipe: (btn) => {
      if (btn.dataset.sure) { replaceBook(J.clean({ setups: state.book.setups, settings: Object.assign({}, state.book.settings, { backupAt: 0, backupN: 0 }) }), 'xóa hết', 'Đã xóa sổ. Có thể quay về bản cũ ở mục Xóa và hoàn tác'); return; }
      btn.dataset.sure = '1'; btn.textContent = 'Bấm lần nữa để xóa ' + num(state.book.fills.length, 0) + ' dòng';
      setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Xóa hết sổ'; } }, 5000);
    },
  };

  // ---------- Giá hiện tại ----------
  let feed = null, paintTimer = 0;
  async function loadPrices() {
    const syms = state.built.open.map((p) => p.sym);
    watch();
    if (!syms.length) return;
    const src = new VST.VndirectSource({ batchSize: 6 });
    let ok = 0;
    try {
      const res = await src.getHistoryBatch(syms, { label: 'Ngày', resolution: 'D', days: 14 });
      syms.forEach((s) => { const b = res[s] && res[s].bars; if (b && b.length) { state.price[s] = b[b.length - 1].close; ok++; } });
    } catch (e) { /* để trống giá */ }
    state.priceErr = !ok;
    if (ok) state.priceAt = Date.now();
    paintPrices();
  }
  function paintPrices() { if (state.tab === 'book' && state.list === 'open' && $('jn-list-body')) { const el = document.activeElement; if (!(el && $('jn-list-body').contains(el))) renderList(); } }
  function watch() {
    if (!VST.SsiBoardFeed) return;
    const syms = document.hidden || !shown ? [] : state.built.open.filter((p) => p.kind !== 'deriv').map((p) => p.sym);
    if (!syms.length && !feed) return;
    feed = feed || new VST.SsiBoardFeed();
    feed.watch(syms, (x) => {
      if (x.change != null && isFinite(x.change)) (state.chg = state.chg || {})[x.symbol] = x.change;
      if (!(x.price > 0) || state.price[x.symbol] === x.price) return;
      state.price[x.symbol] = x.price; state.priceAt = Date.now();
      if (!paintTimer) paintTimer = setTimeout(() => { paintTimer = 0; paintPrices(); }, 2000);
    });
  }

  // ---------- Sự kiện ----------
  $('jn-mood').innerHTML = J.MOODS.map((m) => '<button type="button" data-v="' + m.id + '" aria-pressed="false">' + m.label + '</button>').join('');
  $('jn-exit').innerHTML = '<option value="">Chọn lý do</option>' + J.EXITS.map((x) => '<option value="' + x.id + '">' + x.label + '</option>').join('');
  $('jn-date').max = today();
  $('jn-side').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.okWarn = ''; setSide(b.dataset.v); } });
  $('jn-other').addEventListener('change', layoutForm);
  $('jn-mood').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMood(b.classList.contains('active') ? '' : b.dataset.v); });
  $('jn-quick-lv').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lv]');
    if (!b) return;
    const sym = $('jn-sym').value.trim().toUpperCase();
    $(b.dataset.lv === 'stop' ? 'jn-stop' : 'jn-target').value = J.priceText(+b.dataset.v, sym);
    preview();
  });
  $('jn-part').addEventListener('click', (e) => {
    const b = e.target.closest('button'), held = b && heldNow(raw());
    if (!held) return;
    const part = +b.dataset.part, lot = held.costs.lotSize || held.costs.lot || 1;
    $('jn-qty').value = num(part === 1 ? held.qty : Math.max(1, Math.round(held.qty * part / lot) * lot || Math.round(held.qty * part)), 0);
    preview();
  });
  $('jn-form').addEventListener('input', (e) => { state.okWarn = ''; hint('jn-warns', ''); hint('jn-done', ''); const er = e.target.id && $('jn-e-' + e.target.id.slice(3)); if (er) { er.textContent = ''; e.target.removeAttribute('aria-invalid'); } if (e.target.id === 'jn-sym') layoutForm(); else preview(); });
  $('jn-form').addEventListener('submit', submit);
  document.addEventListener('change', (e) => {
    const s = e.target.closest && e.target.closest('[data-sortsel]');
    if (!s || !$('jn').contains(s)) return;
    const v = s.value.split(':'); state.sort[s.dataset.sortsel] = cleanSort({ key: v[0], dir: +v[1] }); saveView(); renderList();
  });
  $('jn-qsym').addEventListener('click', (e) => {
    const b = e.target.closest('[data-qsym]');
    if (!b) return;
    const inp = $('jn-sym');
    inp.value = b.dataset.qsym;
    const pr = state.price[b.dataset.qsym]; // giá gần nhất đã tải (mã đang nắm): điền sẵn, sửa lại nếu khớp giá khác
    if (pr > 0 && !$('jn-price').value.trim() && (sideNow() === 'B' || sideNow() === 'S')) $('jn-price').value = J.priceText(pr, b.dataset.qsym);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    const t = $(sideNow() === 'M' ? 'jn-stop' : 'jn-price'); if (t && !t.closest('[hidden]')) t.focus();
  });
  $('jn-cancel').addEventListener('click', () => { clearForm(); setSide('B'); drawer(false); });
  $('jn-form-close').addEventListener('click', () => drawer(false));
  $('jn-new').addEventListener('click', () => { if (state.edit || !$('jn-sym').value) openForm({ side: 'B' }); else drawer(true); });
  $('jn-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('jn').classList.contains('form-open')) drawer(false); });
  document.addEventListener('click', (e) => {
    const sh = e.target.closest && e.target.closest('th[data-sort][data-list]');
    if (sh && $('jn').contains(sh)) { const l = sh.dataset.list; state.sort[l] = nextSort(state.sort[l], sh.dataset.sort); saveView(); renderList(); return; }
    const t = e.target.closest && e.target.closest('[data-act], [data-do], [data-edit], [data-del], [data-chart], [data-trade]');
    if (!t || !$('jn').contains(t)) return;
    const d = t.dataset;
    if (d.act) ACTS[d.act](t);
    else if (d.edit) openForm({ edit: d.edit });
    else if (d.del) removeFill(d.del);
    else if (d.chart) VST.nav.open('dashboard.html?symbol=' + encodeURIComponent(d.chart));
    else if (d.trade) { state.list = 'closed'; state.find = ''; state.openRow = d.trade; state.more = Infinity; setTab('book', true); const r = $('jn-body').querySelector('[aria-expanded="true"]'); if (r) r.scrollIntoView({ block: 'center' }); }
    else if (d.do) {
      const p = state.built.open.find((x) => x.sym === d.s);
      if (!p) return;
      const close = (d.do === 'S') === (p.side > 0) && d.do !== 'M';
      openForm({ side: d.do, sym: p.sym, qty: close ? p.qty : null, price: d.do === 'M' ? null : state.price[p.sym], stop: d.do === 'M' ? p.stop : null, target: d.do === 'M' ? p.target : null, setup: !close && d.do !== 'M' ? p.setup : '' });
    }
  });
  const body = $('jn-body');
  body.addEventListener('click', (e) => {
    const b = e.target.closest('.jn-seg button, #jn-by button');
    if (b) {
      const g = b.parentElement.id, v = b.dataset.v;
      if (g === 'jn-list') { state.list = v; state.more = STEP; state.openRow = null; }
      if (g === 'jn-period') state.period = v;
      if (g === 'jn-by') state.by = v;
      saveView();
      if (g === 'jn-by') { b.parentElement.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); }); renderGroups(scope().trades); } else render();
      return;
    }
    const row = e.target.closest('tr[data-row]');
    if (row && !e.target.closest('button')) toggleRow(row);
  });
  body.addEventListener('keydown', (e) => { const row = (e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-row]') ? e.target : null; if (row) { e.preventDefault(); toggleRow(row); } });
  function toggleRow(row) {
    const id = row.dataset.row;
    state.openRow = state.openRow === id ? null : id;
    renderList();
    const tr = state.openRow && state.list === 'closed' ? state.built.trades.filter((x) => x.id === state.openRow)[0] : null;
    if (tr && !state.bars[tr.sym]) loadOne(tr.sym);
    const again = Array.from(body.querySelectorAll('tr[data-row]')).find((r) => r.dataset.row === id);
    if (again) again.focus({ preventScroll: true });
  }
  body.addEventListener('input', (e) => {
    if (e.target.id === 'jn-find') { state.find = e.target.value; state.more = STEP; renderList(); }
    if (e.target.id === 'jn-paste') { const v = e.target.value; if (v.trim()) previewImport(v); else { state.imp = null; renderImport(); } }
  });
  body.addEventListener('change', (e) => {
    if (e.target.id === 'jn-csv') readFile(e.target, (text, err) => { if (err) { state.imp = { error: err }; renderImport(); } else previewImport(text); });
    if (e.target.id === 'jn-restore') readFile(e.target, (text, err) => {
      const r = err ? { error: err } : J.restore(text), out = $('jn-restore-out');
      if (r.error) { restoring = null; out.innerHTML = '<p class="state-msg is-error">' + esc(r.error) + '</p>'; return; }
      restoring = r.state;
      out.innerHTML = '<p class="jn-lead">File có <b>' + num(r.state.fills.length, 0) + '</b> dòng' + (r.at ? ', lưu ngày ' + esc(day(r.at)) : '') + (r.lost > 0 ? ', ' + r.lost + ' dòng hỏng sẽ bỏ' : '') + '. Khôi phục sẽ thay toàn bộ ' + num(state.book.fills.length, 0) + ' dòng đang có.</p><div class="jn-row"><button type="button" class="btn btn-primary" data-act="res-ok">Thay bằng file này</button><button type="button" class="btn" data-act="res-no">Bỏ</button></div>';
    });
  });
  body.addEventListener('submit', (e) => {
    if (e.target.id !== 'jn-set') return;
    e.preventDefault();
    const v = {}; ['buyFee', 'sellFee', 'sellTax', 'capital', 'lossMonth'].forEach((k) => { v[k] = e.target.elements[k].value; });
    const lm = J.parseNum(v.lossMonth);
    if (v.lossMonth.trim() && !(lm >= 0 && lm <= 50)) { e.target.elements.lossMonth.focus(); toast('Giới hạn lỗ tính theo % vốn, từ 0 tới 50'); return; }
    if (!lm) v.lossMonth = 0;
    const bad = ['buyFee', 'sellFee', 'sellTax'].find((k) => { const x = J.parseNum(v[k]); return x == null || x < 0 || x > 5; });
    if (bad) { e.target.elements[bad].focus(); toast('Phí và thuế tính theo %, từ 0 tới 5'); return; }
    state.book.settings = J.cleanSettings(Object.assign({}, state.book.settings, v));
    save(); refresh(); toast('Đã lưu, lãi lỗ được tính lại');
  });
  window.addEventListener('storage', (e) => { if (e.key === J.KEY) { load(); if (state.edit && !state.book.fills.some((f) => f.id === state.edit)) { clearForm(); setSide('B'); } refresh(); } });
  function wake() { if (document.hidden || !shown) watch(); else { $('jn-date').max = today(); if (Date.now() - state.priceAt > 60000) loadPrices(); else watch(); } }
  document.addEventListener('visibilitychange', wake);
  // Sang tab khác của trang: đóng ngăn ghi lệnh (chữ đang gõ vẫn giữ), ngừng theo dõi giá; quay lại thì làm tiếp.
  function show(on) {
    if (shown === on) return;
    shown = on;
    if (!on) drawer(false);
    wake();
  }
  function nav(search) {
    const p = new URLSearchParams(search), sym = (p.get('symbol') || '').toUpperCase();
    if (p.get('sec')) setTab(p.get('sec'));
    if (p.get('report') && VST.symbolReportView && (state.built.trades.length || state.built.open.length)) { setTab('stats'); ACTS.report(); return; }
    const price = Number(p.get('price')), stop = Number(p.get('stop')), target = Number(p.get('target')), ok = (v) => v > 0 && v < 1e7;
    const qty = Math.round(Number(p.get('qty')));
    if (/^[A-Z0-9]{3,12}$/.test(sym)) openForm({ sym: sym, side: p.get('side') === 'S' ? 'S' : 'B', price: ok(price) ? price : null, stop: ok(stop) ? stop : null, target: ok(target) ? target : null, qty: qty > 0 && qty < 1e7 ? qty : null });
  }

  clearForm(); setSide('B'); fillLists(); render(); loadPrices();
  if (VST.companyNames) VST.companyNames.load().then(fillLists).catch(() => {}); // gợi ý ô mã có tên công ty
  if (state.tab === 'errors') loadBars(true);
  if (q.get('symbol') || q.get('report')) { q.delete('sec'); nav('?' + q.toString()); }
  return { nav: nav, show: show };
};
