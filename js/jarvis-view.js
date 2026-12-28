// Tab "Ý kiến Jarvis" ở cột phải Đồ thị kỹ thuật (VST.jarvisView, chỉ tài khoản quản trị): các bài Jarvis viết cho mã đang xem, như dòng bình luận:
// bài mới nhất mở sẵn trên cùng, bài cũ xếp dưới theo ngày, thu gọn. Mỗi bài một dòng bảng jarvis_notes (mục 20 supabase/schema.sql):
//   { id, at, kind: 've' (kèm bản vẽ) | 'chat' (câu trả lời chủ web bảo lưu), view }, máy chủ ghi (supabase/functions/vst-mcp/draw.js); js/jarvis-layer.js tải về và xóa.
//   view = { at, day, close, live, ref: { day, close } phiên đã chốt gần nhất lúc viết, atr, stance: 'mua' | 'cho' | 'tranh' (chat có thể trống), lead, wrong, stop, q: 'Q3/2026', miss: [],
//            kèm bản vẽ: tech, fund, end, rank: { q, day, score, pos, of, sector, sectorPos, pe, pb, price, fair, lo, hi, up }; từ chat: ask, body }  (giá theo đơn vị đồ thị)
// Bài không tự cập nhật: trang ghi ngày viết, giá lúc viết, giá đi tới nay, mức sai đã bị qua chưa (after) và báo cũ với bài mới nhất (stale).
// Hàm thuần (kiểm thử tests/jarvis-view.test.js): clean, after, stale, html. Máy chủ MCP cũng nạp file này để dùng clean, after (đổi thì đổi REV, triển khai lại vst-mcp).
window.VST = window.VST || {};

VST.jarvisView = (function () {
  const SEEN = 'vst.jarvis.view.v1', DAY = 86400000, OLD_DAYS = 10;
  const STANCE = { mua: 'Mua', cho: 'Chờ', tranh: 'Tránh' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const vi = (v, d) => v.toLocaleString('vi-VN', { maximumFractionDigits: d == null ? 2 : d });
  const pct = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + vi(Math.abs(v), d == null ? 1 : d) + '%';
  const qn = (q) => { const m = /^Q([1-4])\/(\d{4})$/.exec(q || ''); return m ? +m[2] * 4 + +m[1] : null; };

  // Một dòng của bảng → bài đọc được, null nếu hỏng.
  function clean(row) {
    const v = row && row.view, chat = !!row && row.kind === 'chat';
    if (!v || typeof v !== 'object' || !(STANCE[v.stance] || (chat && !v.stance)) || isNaN(Date.parse(v.at)) || !(num(v.close) > 0)) return null;
    const s = (x) => (typeof x === 'string' ? x.slice(0, 8000) : ''), r = v.rank && typeof v.rank === 'object' ? v.rank : null, rank = r ? { q: s(r.q), day: s(r.day), sector: s(r.sector), sectorPos: s(r.sectorPos) } : null, ref = v.ref && num(v.ref.close) > 0 && s(v.ref.day) ? { day: s(v.ref.day), close: v.ref.close } : v.live === true ? null : { day: s(v.day), close: v.close };
    if (r) ['score', 'pos', 'of', 'pe', 'pb', 'price', 'fair', 'lo', 'hi', 'up'].forEach((k) => { rank[k] = num(r[k]); });
    return { id: s(row.id), kind: chat ? 'chat' : 've', at: v.at, day: s(v.day), close: v.close, live: v.live === true, ref: ref, atr: num(v.atr), stance: v.stance || '', lead: s(v.lead), tech: s(v.tech), fund: s(v.fund), end: s(v.end), ask: s(v.ask), body: s(v.body), wrong: s(v.wrong), stop: num(v.stop), q: s(v.q) || (rank && rank.q) || '',
      miss: Array.isArray(v.miss) ? v.miss.filter((x) => typeof x === 'string').slice(0, 5) : [], rank: rank };
  }

  // Từ lúc viết tới nay. bars: nến ngày đang có (đã điều chỉnh cổ tức, chia tách; time giây), last: giá hiện tại, vn: phiên Việt Nam (chốt 15:00).
  // → { k: hệ số quy giá lúc viết về dãy nến này, base: giá lúc viết đã quy, move: % tới nay, n: số phiên đã chốt sau đó, hit: phiên đầu tiên ĐÓNG CỬA qua mức sai { day, close } | null, known: có nến để xét }.
  function after(v, bars, last, now, vn) {
    const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10), l = bars || [], old = v.ref && l.find((b) => iso(b.time) === v.ref.day), k = old && old.close > 0 ? old.close / v.ref.close : 1, base = v.close * k;
    const today = new Date(now).toISOString().slice(0, 10), shut = vn && new Date(now).getUTCHours() >= 8, stop = v.stop ? v.stop * k : null, up = v.stop > v.close; let n = 0, hit = null;
    l.forEach((b) => {
      const d = iso(b.time); if (!(v.live ? d >= v.day : d > v.day) || !(d < today || (d === today && shut))) return;
      n++; if (stop && !hit && (up ? b.close > stop : b.close < stop)) hit = { day: d, close: b.close };
    });
    return { k: k, base: base, move: last > 0 ? (last / base - 1) * 100 : null, n: n, hit: hit, known: !!old };
  }

  // Các lý do bài mới nhất đã cũ. c = { now, last: giá hiện tại, base: giá đóng cửa ngày viết theo dãy nến đang xem (đã điều chỉnh cổ tức, chia tách), quarter: quý báo cáo mới nhất, drawnAt: lúc vẽ bản đang hiện, price(v): chữ }.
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
    if (c.drawnAt && Date.parse(c.drawnAt) - Date.parse(v.at) > 60000) out.push({ text: 'Bản vẽ đang hiện mới hơn bài này, phần kỹ thuật có thể không khớp nét vẽ.' });
    return out;
  }

  const when = (iso) => { const d = new Date(Date.parse(iso) + 7 * 3600000), p = (x) => String(x).padStart(2, '0'); return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' ngày ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
  const dm = (day) => { const p = day.split('-'); return +p[2] + '/' + +p[1] + (p[0] === String(new Date().getUTCFullYear()) ? '' : '/' + p[0]); };
  const paras = (t) => t.split('\n').filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('');
  function rankHtml(r) {
    const cell = (k, v, sub, cls) => (v == null ? '' : '<div><dt>' + k + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</dd>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>');
    const h = cell('Giá trị hợp lý', r.fair == null ? null : vi(r.fair), r.lo != null && r.hi != null ? 'các cách tính: ' + vi(r.lo) + ' đến ' + vi(r.hi) : '') + cell('So với giá', r.up == null ? null : pct(r.up), r.price == null ? '' : 'giá ' + vi(r.price), r.up > 0 ? 'up' : r.up < 0 ? 'down' : '')
      + cell('P/E', r.pe == null ? null : vi(r.pe), '') + cell('P/B', r.pb == null ? null : vi(r.pb), '') + cell('Điểm', r.score == null ? null : vi(r.score, 1) + '/100', r.pos && r.of ? 'hạng ' + r.pos + '/' + vi(r.of, 0) : '') + cell('Trong ngành', r.sectorPos ? esc(r.sectorPos) : null, esc(r.sector));
    return h ? '<dl class="jvw-rank">' + h + '</dl><p class="jvw-meta">Số Xếp hạng cơ bản lúc viết, theo báo cáo ' + esc(r.q) + '.</p>' : '';
  }
  const chip = (v) => (v.stance ? '<b class="jvw-st is-' + v.stance + '">' + STANCE[v.stance] + '</b>' : '<b class="jvw-st">Ghi chú</b>');
  const moved = (w, c, f) => (w.move == null ? '' : 'nay ' + esc(f(c.last)) + (Math.abs(w.move) < 0.05 ? ', chưa đổi' : ', ' + pct(w.move)));
  // Mức làm sai: đã bị qua chưa, theo giá đóng cửa.
  function verdict(v, w, f) {
    if (!v.stop) return '';
    const m = 'Mức ' + esc(f(v.stop * w.k));
    if (w.hit) return '<p class="jvw-hit">' + m + ' đã bị qua: ngày ' + dm(w.hit.day) + ' đóng cửa ' + esc(f(w.hit.close)) + '.</p>';
    return '<p class="jvw-meta">' + m + (w.known ? w.n ? ' chưa bị qua sau ' + w.n + ' phiên.' : ', chưa có phiên nào chốt sau khi viết.' : ', chưa xét được vì thiếu nến ngày.') + '</p>';
  }
  // Thân một bài (dưới dòng đầu).
  function body(v, w, c, f) {
    const name = esc(c.name || c.symbol); let h = '';
    if (v.kind === 'chat') h = (v.ask ? '<p class="jvw-meta">Câu hỏi: ' + esc(v.ask) + '</p>' : '') + paras(v.body);
    else h = '<h3>Kỹ thuật</h3>' + paras(v.tech) + '<h3>Cơ bản</h3>' + (c.stock ? (v.rank ? rankHtml(v.rank) : '') + (v.fund ? paras(v.fund) : '<p class="jvw-meta">Lần này Jarvis chưa viết phần cơ bản.</p>') + (v.miss.length ? '<p class="jvw-meta">Còn thiếu: ' + v.miss.map(esc).join('; ') + '</p>' : '')
      : '<p class="jvw-meta">' + name + ' không có số Xếp hạng cơ bản nên Jarvis chỉ viết phần kỹ thuật.</p>') + '<h3>Kết luận</h3>' + paras(v.end);
    if (v.wrong || v.stop) h += '<div class="jvw-wrong"><b>Quan điểm này sai khi</b>' + paras(v.wrong) + verdict(v, w, f) + '</div>';
    const id = esc(v.id); if (!v.id) return h;
    return h + (c.ask === v.id ? '<div class="jvw-del" role="alertdialog" aria-label="Xóa bài"><span>Xóa hẳn bài ' + when(v.at) + '? Không lấy lại được.</span><button type="button" data-del="' + id + '" class="is-hard">Xóa bài</button><button type="button" data-ask="">Giữ lại</button></div>' : '<div class="jvw-del"><button type="button" data-ask="' + id + '">Xóa bài này</button></div>');
  }
  // list = các bài đã clean, mới trước. c = như stale, thêm: symbol, name (tên hiển thị), stock (cổ phiếu Việt Nam), vn (phiên Việt Nam), bars (nến ngày), drawn (đã có bản vẽ), more (số bài cũ hơn chưa tải), open: { id: true } bài cũ đang mở, ask: id bài đang hỏi xóa, others: [[mã, tên]].
  function html(list, c) {
    const name = esc(c.name || c.symbol), f = c.price || ((x) => vi(x)), v = list[0], others = (c.others || []).length ? '<h3>Mã khác đã có ý kiến</h3><div class="jvw-syms">' + c.others.map((s) => '<button type="button" data-open="' + esc(s[0]) + '">' + esc(s[1]) + '</button>').join('') + '</div>' : '';
    if (!v) return '<p class="jvw-empty">' + (c.drawn ? 'Bản vẽ ' + name + ' chưa kèm ý kiến.' : 'Jarvis chưa viết ý kiến cho ' + name + '.') + ' Vào project Jarvis bên Claude, nhắn “vẽ ' + name + '”, bản vẽ và ý kiến sẽ cùng hiện ở đây. Câu trả lời nào trong chat muốn giữ thì nhắn “lưu lên web”.</p>' + others;
    const w = after(v, c.bars, c.last, c.now, c.vn), old = stale(v, Object.assign({}, c, { base: w.base })), hard = old.some((x) => x.hard);
    let h = '<div class="jvw-top">' + chip(v) + '<strong>' + name + '</strong></div><p class="jvw-lead">' + esc(v.lead) + '</p>'
      + '<p class="jvw-meta">' + (v.kind === 'chat' ? 'Lưu từ chat lúc ' : 'Viết lúc ') + when(v.at) + ', khi giá ' + esc(f(w.base)) + (v.live ? ' (đang trong phiên)' : '') + (w.move == null ? '' : '; ' + moved(w, c, f)) + '.</p>';
    if (old.length) h += '<div class="jvw-old' + (hard ? ' is-hard' : '') + '" role="note"><b>' + (hard ? 'Cần xem lại' : 'Bài đã cũ') + '</b>' + old.map((x) => '<span>' + esc(x.text) + '</span>').join('') + '<span>Nhắn Jarvis vẽ lại ' + name + ' để có bài mới.</span></div>';
    h += body(v, w, c, f);
    if (list.length > 1) {
      h += '<h3>Bài trước (' + (list.length - 1 + (c.more || 0)) + ')</h3><div class="jvw-list">' + list.slice(1).map((x) => {
        const q = after(x, c.bars, c.last, c.now, c.vn);
        return '<details data-id="' + esc(x.id) + '"' + (c.open && c.open[x.id] ? ' open' : '') + '><summary><span class="jvw-sum">' + chip(x) + '<time>' + when(x.at) + '</time>' + (x.kind === 'chat' ? '<em>từ chat</em>' : '') + '</span><span class="jvw-lead">' + esc(x.lead) + '</span>'
          + '<span class="jvw-meta">Lúc viết ' + esc(f(q.base)) + (q.move == null ? '' : ', ' + moved(q, c, f)) + (q.hit ? '. <b class="jvw-hit">Đã qua mức sai ' + esc(f(x.stop * q.k)) + ' ngày ' + dm(q.hit.day) + '</b>' : '') + '</span></summary>' + body(x, q, c, f) + '</details>';
      }).join('') + '</div>' + (c.more ? '<div class="jvw-del"><button type="button" data-more>Xem thêm bài cũ (' + c.more + ')</button></div>' : '')
        + '<p class="jvw-meta">Phần trăm so giá lúc viết với giá nay, đã điều chỉnh cổ tức và chia tách. Mức sai chỉ tính khi giá đóng cửa một phiên sau đó vượt qua, chạm trong phiên thì chưa tính.</p>';
    }
    return h + '<p class="jvw-meta">Ý kiến do Jarvis (AI) tự viết từ số liệu của web, để tham khảo. Bài không tự cập nhật.</p>' + others;
  }

  // Gắn vào tab. o = { tab, pane, symbol(), last(mã), daily(mã): nến ngày hoặc null (tự tải rồi gọi lại render), fmt(mã, giá), name(mã), stock(mã), vn(mã), open(mã) }.
  function mount(o) {
    const J = VST.jarvis, dot = o.tab.querySelector('.jvw-dot'), quarters = {}, open = {}; let visible = false, drawn = '', ask = '';
    const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || {}; } catch (e) { return {}; } };
    function render() {
      const s = o.symbol(), top = J.newest(s) /* giờ bài mới nhất, biết trước cả khi tải nội dung */, set = J.notes(s), list = set ? set.list.map(clean).filter(Boolean) : [], v = list[0], fresh = !!top && seen()[s] !== top;
      dot.hidden = !fresh || visible; o.tab.setAttribute('aria-label', 'Ý kiến Jarvis' + (dot.hidden ? '' : ', có bài mới'));
      if (!visible) return;
      if (fresh && v) { const m = seen(); m[s] = top; try { localStorage.setItem(SEEN, JSON.stringify(m)); } catch (e) { /* bỏ qua */ } }
      const row = J.row(s), stock = o.stock(s), wait = !v && (!J.ready() || (top && !set));
      const h = wait ? '<p class="jvw-meta">Đang tải ý kiến…</p>' : html(list, { now: Date.now(), last: o.last(s), bars: v ? o.daily(s) : null, quarter: quarters[s], drawnAt: row && row.v ? row.v.at : '', price: (x) => o.fmt(s, x), symbol: s, name: o.name(s), stock: stock, vn: o.vn(s), drawn: !!(row && row.v), more: set ? Math.max(0, set.total - set.list.length) : 0, open: open, ask: ask, others: J.written().filter((x) => x !== s).slice(0, 24).map((x) => [x, o.name(x)]) });
      if (h !== drawn) { const id = s + (v ? v.at : ''), same = o.pane.dataset.sym === id; o.pane.innerHTML = drawn = h; o.pane.dataset.sym = id; if (!same) o.pane.scrollTop = 0; }
      if (v && stock && quarters[s] === undefined && VST.latestQuarter) { quarters[s] = null; VST.latestQuarter(s).then((q) => { quarters[s] = q; render(); }, () => { delete quarters[s]; }); }
    }
    o.pane.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.open) o.open(d.open);
      else if (d.ask !== undefined) { ask = d.ask; render(); const x = o.pane.querySelector('.jvw-del [data-ask=""]'); if (x) x.focus(); }
      else if (d.del) { ask = ''; b.disabled = true; J.removeNote(o.symbol(), d.del).then(render); }
      else if (d.more !== undefined) { b.disabled = true; J.moreNotes(o.symbol()).then(render, () => { b.disabled = false; }); }
    });
    // Nhớ bài cũ nào đang mở để lần vẽ lại (giá đổi) không gập lại. Sự kiện toggle không nổi bọt nên nghe ở pha bắt.
    o.pane.addEventListener('toggle', (e) => { const id = e.target.dataset && e.target.dataset.id; if (!id || !e.target.isConnected) return; if (e.target.open) open[id] = true; else delete open[id]; }, true);
    o.tab.hidden = false; J.onChange(render); render();
    return { render: render, setVisible: (x) => { visible = x; ask = ''; render(); } };
  }

  return { clean: clean, after: after, stale: stale, html: html, mount: mount };
})();

if (typeof module !== 'undefined') module.exports = VST.jarvisView;
