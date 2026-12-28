// Tab "Ý kiến Jarvis" ở cột phải Đồ thị kỹ thuật (VST.jarvisView, chỉ tài khoản quản trị): bài kỹ thuật + cơ bản Jarvis viết kèm bản vẽ,
// gửi cùng ve_do_thi (supabase/functions/vst-mcp/draw.js), nằm ở layer.view của bảng jarvis_layers; js/jarvis-layer.js tải về và báo khi có bản mới.
//   view = { at, day, close, live, atr, stance: 'mua' | 'cho' | 'tranh', lead, tech, fund, end, wrong, stop, q: 'Q3/2026', miss: [],
//            rank: { q, day, score, pos, of, sector, sectorPos, pe, pb, price, fair, lo, hi, up } }  (giá theo đơn vị đồ thị; rank do máy chủ lấy từ Xếp hạng cơ bản lúc viết)
// Bài không tự cập nhật: trang ghi ngày viết, giá lúc viết và báo cũ (stale) khi giá đi xa, qua mức làm hỏng quan điểm, có báo cáo quý mới, quá lâu, hoặc bản vẽ mới hơn bài.
// Hàm thuần (kiểm thử tests/jarvis-view.test.js): clean, stale, html.
window.VST = window.VST || {};

VST.jarvisView = (function () {
  const SEEN = 'vst.jarvis.view.v1', DAY = 86400000, OLD_DAYS = 10;
  const STANCE = { mua: 'Mua', cho: 'Chờ', tranh: 'Tránh' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const vi = (v, d) => v.toLocaleString('vi-VN', { maximumFractionDigits: d == null ? 2 : d });
  const pct = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + vi(Math.abs(v), d == null ? 1 : d) + '%';
  const qn = (q) => { const m = /^Q([1-4])\/(\d{4})$/.exec(q || ''); return m ? +m[2] * 4 + +m[1] : null; };

  // layer của bảng → bài đọc được, null nếu bản vẽ chưa có bài.
  function clean(layer) {
    const v = layer && layer.view;
    if (!v || typeof v !== 'object' || !STANCE[v.stance] || isNaN(Date.parse(v.at)) || !(num(v.close) > 0)) return null;
    const s = (x) => (typeof x === 'string' ? x.slice(0, 4000) : ''), r = v.rank && typeof v.rank === 'object' ? v.rank : null, rank = r ? { q: s(r.q), day: s(r.day), sector: s(r.sector), sectorPos: s(r.sectorPos) } : null;
    if (r) ['score', 'pos', 'of', 'pe', 'pb', 'price', 'fair', 'lo', 'hi', 'up'].forEach((k) => { rank[k] = num(r[k]); });
    return { at: v.at, day: s(v.day), close: v.close, live: v.live === true, atr: num(v.atr), stance: v.stance, lead: s(v.lead), tech: s(v.tech), fund: s(v.fund), end: s(v.end), wrong: s(v.wrong), stop: num(v.stop), q: s(v.q) || (rank && rank.q) || '',
      miss: Array.isArray(v.miss) ? v.miss.filter((x) => typeof x === 'string').slice(0, 5) : [], rank: rank, drawnAt: typeof layer.at === 'string' ? layer.at : v.at };
  }

  // Các lý do bài đã cũ. c = { now, last: giá hiện tại, base: giá đóng cửa ngày viết theo dãy nến đang xem (đã điều chỉnh cổ tức, chia tách), quarter: quý báo cáo mới nhất, price(v): chữ }.
  function stale(v, c) {
    const out = [], f = c.price || ((x) => vi(x)), k = c.base > 0 ? c.base / v.close : 1, base = v.close * k, move = c.last > 0 ? c.last / base - 1 : null;
    if (v.stop && move != null) {
      const stop = v.stop * k, up = v.stop > v.close;
      if (up ? c.last > stop : c.last < stop) out.push({ hard: true, text: 'Giá đang ' + (up ? 'trên ' : 'dưới ') + f(stop) + ', mức Jarvis nêu là làm sai quan điểm này.' });
    }
    // Xa = đi hơn 3 lần biên độ ngày thường (ATR 14) và hơn 5%.
    if (move != null && Math.abs(move) >= Math.max(0.05, 3 * (v.atr || 0))) out.push({ text: 'Giá đã ' + (move > 0 ? 'tăng ' : 'giảm ') + vi(Math.abs(move) * 100, 1) + '% so với lúc viết.' });
    if (qn(c.quarter) && qn(v.q) && qn(c.quarter) > qn(v.q)) out.push({ text: 'Đã có báo cáo ' + c.quarter + ', bài này viết theo số ' + v.q + '.' });
    const d = Math.floor((c.now - Date.parse(v.at)) / DAY); if (d >= OLD_DAYS) out.push({ text: 'Bài viết cách đây ' + d + ' ngày.' });
    if (Date.parse(v.drawnAt) - Date.parse(v.at) > 60000) out.push({ text: 'Bản vẽ đang hiện mới hơn bài này, phần kỹ thuật có thể không khớp nét vẽ.' });
    return out;
  }

  const when = (iso) => { const d = new Date(Date.parse(iso) + 7 * 3600000), p = (x) => String(x).padStart(2, '0'); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' ngày ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
  const paras = (t) => t.split('\n').filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('');
  function rankHtml(r) {
    const cell = (k, v, sub, cls) => (v == null ? '' : '<div><dt>' + k + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</dd>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>');
    const h = cell('Giá trị hợp lý', r.fair == null ? null : vi(r.fair), r.lo != null && r.hi != null ? 'các cách tính: ' + vi(r.lo) + ' đến ' + vi(r.hi) : '') + cell('So với giá', r.up == null ? null : pct(r.up), r.price == null ? '' : 'giá ' + vi(r.price), r.up > 0 ? 'up' : r.up < 0 ? 'down' : '')
      + cell('P/E', r.pe == null ? null : vi(r.pe), '') + cell('P/B', r.pb == null ? null : vi(r.pb), '') + cell('Điểm', r.score == null ? null : vi(r.score, 1) + '/100', r.pos && r.of ? 'hạng ' + r.pos + '/' + vi(r.of, 0) : '') + cell('Trong ngành', r.sectorPos ? esc(r.sectorPos) : null, esc(r.sector));
    return h ? '<dl class="jvw-rank">' + h + '</dl><p class="jvw-meta">Số Xếp hạng cơ bản lúc viết, theo báo cáo ' + esc(r.q) + '.</p>' : '';
  }
  // c = như stale, thêm: symbol, name (tên hiển thị), stock (cổ phiếu Việt Nam), others: [mã đã có bài].
  function html(v, c) {
    const name = esc(c.name || c.symbol), f = c.price || ((x) => vi(x)), others = (c.others || []).length ? '<h3>Mã khác đã có ý kiến</h3><div class="jvw-syms">' + c.others.map((s) => '<button type="button" data-open="' + esc(s[0]) + '">' + esc(s[1]) + '</button>').join('') + '</div>' : '';
    if (!v) return '<p class="jvw-empty">' + (c.drawn ? 'Bản vẽ ' + name + ' chưa kèm ý kiến.' : 'Jarvis chưa viết ý kiến cho ' + name + '.') + ' Vào project Jarvis bên Claude, nhắn “vẽ ' + name + '”, bản vẽ và ý kiến sẽ cùng hiện ở đây.</p>' + others;
    const w = stale(v, c), hard = w.some((x) => x.hard), base = c.base > 0 ? c.base : v.close, move = c.last > 0 ? (c.last / base - 1) * 100 : null;
    let h = '<div class="jvw-top"><b class="jvw-st is-' + v.stance + '">' + STANCE[v.stance] + '</b><strong>' + name + '</strong></div><p class="jvw-lead">' + esc(v.lead) + '</p>'
      + '<p class="jvw-meta">Viết lúc ' + when(v.at) + ', khi giá ' + esc(f(v.close)) + (v.live ? ' (đang trong phiên)' : '') + (move == null ? '' : '. Giá nay ' + esc(f(c.last)) + (Math.abs(move) < 0.05 ? ', chưa đổi' : ', ' + pct(move))) + '.</p>';
    if (w.length) h += '<div class="jvw-old' + (hard ? ' is-hard' : '') + '" role="note"><b>' + (hard ? 'Cần xem lại' : 'Bài đã cũ') + '</b>' + w.map((x) => '<span>' + esc(x.text) + '</span>').join('') + '<span>Nhắn Jarvis vẽ lại ' + name + ' để có bài mới.</span></div>';
    h += '<h3>Kỹ thuật</h3>' + paras(v.tech);
    h += '<h3>Cơ bản</h3>' + (c.stock ? (v.rank ? rankHtml(v.rank) : '') + (v.fund ? paras(v.fund) : '<p class="jvw-meta">Lần này Jarvis chưa viết phần cơ bản.</p>') + (v.miss.length ? '<p class="jvw-meta">Còn thiếu: ' + v.miss.map(esc).join('; ') + '</p>' : '')
      : '<p class="jvw-meta">' + name + ' không có số Xếp hạng cơ bản nên Jarvis chỉ viết phần kỹ thuật.</p>');
    h += '<h3>Kết luận</h3>' + paras(v.end) + '<div class="jvw-wrong"><b>Quan điểm này sai khi</b>' + paras(v.wrong) + '</div>';
    return h + '<p class="jvw-meta">Ý kiến do Jarvis (AI) tự viết từ số liệu của web, để tham khảo. Bài không tự cập nhật.</p>' + others;
  }

  // Gắn vào tab. o = { tab, pane, symbol(), price(mã) → { last, base }, fmt(mã, giá), name(mã), stock(mã), open(mã), show(): mở tab này }.
  function mount(o) {
    const J = VST.jarvis, dot = o.tab.querySelector('.jvw-dot'), quarters = {}; let visible = false, drawn = '';
    const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || {}; } catch (e) { return {}; } };
    function render() {
      const s = o.symbol(), row = J.row(s), v = clean(row && row.layer), fresh = !!v && seen()[s] !== v.at;
      dot.hidden = !fresh || visible; o.tab.setAttribute('aria-label', 'Ý kiến Jarvis' + (dot.hidden ? '' : ', có bài mới'));
      if (!visible) return;
      if (fresh) { const m = seen(); m[s] = v.at; try { localStorage.setItem(SEEN, JSON.stringify(m)); } catch (e) { /* bỏ qua */ } }
      const p = o.price(s, v && v.day) || {}, stock = o.stock(s);
      const h = !v && !J.ready() ? '<p class="jvw-meta">Đang tải ý kiến…</p>' : html(v, { now: Date.now(), last: p.last, base: v && v.live ? null : p.base /* viết giữa phiên: giá đóng cửa ngày đó không phải giá lúc viết */, quarter: quarters[s], price: (x) => o.fmt(s, x), symbol: s, name: o.name(s), stock: stock, drawn: !!(row && row.v), others: J.written().filter((x) => x !== s).slice(0, 24).map((x) => [x, o.name(x)]) });
      if (h !== drawn) { const same = o.pane.dataset.sym === s + (v ? v.at : ''); o.pane.innerHTML = drawn = h; o.pane.dataset.sym = s + (v ? v.at : ''); if (!same) o.pane.scrollTop = 0; }
      if (v && stock && quarters[s] === undefined && VST.latestQuarter) { quarters[s] = null; VST.latestQuarter(s).then((q) => { quarters[s] = q; render(); }, () => { delete quarters[s]; }); }
    }
    o.pane.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) o.open(b.dataset.open); });
    o.tab.hidden = false; J.onChange(render); render();
    return { render: render, setVisible: (x) => { visible = x; render(); } };
  }

  return { clean: clean, stale: stale, html: html, mount: mount };
})();

if (typeof module !== 'undefined') module.exports = VST.jarvisView;
