// Ô tìm nhanh (Ctrl+K hoặc "/"): hàm thuần xếp kết quả, không DOM. Giao diện nằm ở js/shell.js.
// search(query, src) với src = { pages: [{ id, label, desc? }], symbols: [mã], derivatives: [mã], popular: [mã], max }:
//   - Ô trống: các trang theo thứ tự.
//   - Gõ mã (chữ/số): mã khớp đầu → mỗi mã 2 lệnh "Đồ thị kỹ thuật" và "Phân tích mã"; thứ tự: mã khớp đúng,
//     mã phổ biến (popular: VN30, danh mục theo dõi…), mã ngắn hơn, A→Z.
//   - Gõ chữ: trang có nhãn/mô tả chứa từ khóa (không dấu, không phân biệt hoa thường).
//   - Gõ tên công ty (src.names: { MÃ: tên }, từ 2 ký tự): tối đa 4 mã khớp tên, gợi ý là tên công ty.
// Mỗi kết quả: { kind: 'page' | 'symbol' | 'cmd', id, label, hint, url | cmd } — 'cmd' = lệnh của khung (src.commands), gõ ">" để chỉ tìm lệnh.
// — url là đường dẫn trang con (VST.nav.open / VST.shell.open).
(function (root) {
  const VST = root.VST = root.VST || {};

  // Bỏ dấu tiếng Việt, đ → d, chữ thường.
  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  }

  // Từ người dùng hay gõ mà nhãn / mô tả trang không có (không dấu). Khớp ngang khớp đầu một từ của nhãn.
  const PAGE_WORDS = {
    overview: 'nhiet ke thi truong vnindex',
    heatmap: 'khoi ngoai nuoc ngoai',
    quant: 'loc ma hom nay mua gi ngay mai',
    warrants: 'cw chung quyen phai sinh vn30f',
    paper: 'giai dau thi dau',
    reader: 'tin tuc tin bao news',
    macro: 'lai suat cpi fed gdp',
    forex: 'ty gia usd vang xau',
    crypto: 'bitcoin btc eth tien so crypto',
    us: 'sp500 s&p nasdaq dow',
    temple: 'tu vi xin xam',
  };
  function pageScore(p, q) {
    const label = fold(p.label), desc = fold(p.desc), id = fold(p.id), words = PAGE_WORDS[p.id] || '';
    if (label.indexOf(q) === 0 || id.indexOf(q) === 0) return 3;
    if (label.split(/\s+/).some((w) => w.indexOf(q) === 0)) return 2;
    if (words && (words.split(/\s+/).some((w) => w.indexOf(q) === 0) || (q.indexOf(' ') > 0 && words.indexOf(q) >= 0))) return 2;
    if (label.indexOf(q) >= 0 || desc.indexOf(q) >= 0) return 1;
    return 0;
  }

  // Lệnh (src.commands: [{ id, label, hint, words }]): khớp nhãn / từ khóa không dấu. Gõ ">" đứng đầu = chỉ tìm lệnh.
  function cmdScore(c, q) {
    const label = fold(c.label), words = fold(c.words);
    if (label.indexOf(q) === 0) return 3;
    if (label.split(/\s+/).some((w) => w.indexOf(q) === 0) || words.split(/\s+/).some((w) => w.indexOf(q) === 0)) return 2;
    if (label.indexOf(q) >= 0 || words.indexOf(q) >= 0) return 1;
    return 0;
  }
  function cmdItem(c) { return { kind: 'cmd', id: c.id, label: c.label, hint: c.hint || 'Lệnh', cmd: c.id }; }
  function matchCommands(list, q) {
    return list.map((c, i) => ({ c: c, i: i, s: q ? cmdScore(c, q) : 1 })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i - b.i).map((x) => cmdItem(x.c));
  }

  function search(query, src) {
    src = src || {};
    const max = src.max || 8;
    const pages = src.pages || [];
    const commands = src.commands || [];
    const raw = String(query || '').trim();
    if (raw.charAt(0) === '>') return matchCommands(commands, fold(raw.slice(1))).slice(0, Math.max(max, 12));
    const q = fold(query);
    const pageItem = (p) => ({ kind: 'page', id: p.id, label: p.label, hint: p.desc || 'Mở trang', url: p.id + '.html' });
    if (!q) {
      // Ô trống: mục mở gần đây (src.recent, tối đa 4) rồi các trang còn lại.
      const rec = (src.recent || []).filter((r) => r && r.url && r.label).slice(0, 4)
        .map((r) => ({ kind: r.kind === 'symbol' ? 'symbol' : 'page', id: r.id, label: r.label, hint: r.hint || '', url: r.url, recent: true }));
      const used = {};
      rec.forEach((r) => { if (r.kind === 'page') used[r.id] = true; });
      return rec.concat(pages.filter((p) => !used[p.id]).map(pageItem)).slice(0, max);
    }

    const out = [];
    const code = q.toUpperCase().replace(/\s+/g, '');
    if (/^[A-Z0-9]{1,10}$/.test(code)) {
      const all = (src.derivatives || []).concat(src.symbols || []);
      const seen = {};
      const hits = all.filter(function (s) {
        if (seen[s] || s.indexOf(code) !== 0) return false;
        seen[s] = true;
        return true;
      });
      const pop = {};
      (src.popular || []).forEach((s) => { pop[s] = true; });
      const rank = (s) => (s === code ? 0 : pop[s] ? 1 : 2);
      hits.sort((a, b) => rank(a) - rank(b) || a.length - b.length || (a < b ? -1 : 1));
      hits.slice(0, 3).forEach(function (s, i) {
        out.push({ kind: 'symbol', id: s, label: s, hint: 'Đồ thị kỹ thuật', url: 'dashboard.html?symbol=' + encodeURIComponent(s) });
        if (i === 0) out.push({ kind: 'symbol', id: s, label: s, hint: 'Phân tích mã', url: 'dashboard.html?symbol=' + encodeURIComponent(s) + '&tab=analysis' });
      });
    }
    // Tên công ty (src.names: { MÃ: tên }): từ 2 ký tự, khớp đầu một từ của tên (không dấu) hoặc chứa cụm từ 3 ký tự trở lên.
    if (q.length >= 2 && src.names) {
      const have = {};
      out.forEach((x) => { if (x.kind === 'symbol') have[x.id] = true; });
      const pop = {};
      (src.popular || []).forEach((s) => { pop[s] = true; });
      const hits = [];
      Object.keys(src.names).forEach(function (sym) {
        if (have[sym]) return;
        const n = fold(src.names[sym]);
        const sc = n.indexOf(q) === 0 ? 3 : n.split(/[\s,.()\-]+/).some((w) => w.indexOf(q) === 0) ? 2 : q.length >= 3 && n.indexOf(q) >= 0 ? 1 : 0;
        if (sc) hits.push({ sym: sym, s: sc + (pop[sym] ? 0.5 : 0) });
      });
      hits.sort((a, b) => b.s - a.s || (a.sym < b.sym ? -1 : 1));
      hits.slice(0, 4).forEach(function (h) {
        out.push({ kind: 'symbol', id: h.sym, label: h.sym, hint: src.names[h.sym], url: 'dashboard.html?symbol=' + encodeURIComponent(h.sym) });
      });
    }
    // Mã thị trường khác (src.world(chữ gõ) → [{ symbol, name }]): AAPL, BTC, EURUSD, vàng… mở ở Đồ thị kỹ thuật (xem được mọi thị trường).
    if (q.length >= 2 && typeof src.world === 'function') {
      const have = {};
      out.forEach((x) => { if (x.kind === 'symbol') have[x.id] = true; });
      (src.world(raw) || []).filter((a) => a && a.symbol && !have[a.symbol]).slice(0, out.length ? 2 : 3).forEach(function (a) {
        out.push({ kind: 'symbol', id: a.symbol, label: a.symbol, hint: a.name || 'Đồ thị kỹ thuật', url: 'dashboard.html?symbol=' + encodeURIComponent(a.symbol) });
      });
    }
    const pageHits = pages.map((p) => ({ p: p, s: pageScore(p, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    // Lệnh có nhãn bắt đầu bằng đúng từ khóa (gõ "cảnh báo giá" → lệnh "Cảnh báo giá") đứng trước các trang chỉ khớp phần mô tả.
    const cmdHits = q.length >= 2 ? commands.map((c, i) => ({ c: c, i: i, s: cmdScore(c, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i) : [];
    const strongCmd = cmdHits.filter((x) => x.s === 3);
    pageHits.filter((x) => x.s >= 2).forEach((x) => out.push(pageItem(x.p)));
    strongCmd.forEach((x) => out.push(cmdItem(x.c)));
    pageHits.filter((x) => x.s < 2).forEach((x) => out.push(pageItem(x.p)));
    // Ghi chú theo mã (src.notes: { MÃ: { text } }): khớp nội dung ghi chú, từ 2 ký tự.
    if (q.length >= 2 && src.notes) {
      Object.keys(src.notes).forEach(function (sym) {
        const n = src.notes[sym];
        if (!n || !n.text || fold(n.text).indexOf(q) < 0) return;
        if (out.some((x) => x.kind === 'symbol' && x.id === sym)) return;
        out.push({ kind: 'note', id: sym, label: sym, hint: n.text.replace(/\s+/g, ' ').slice(0, 80), url: 'dashboard.html?symbol=' + encodeURIComponent(sym) });
      });
    }
    // Các lệnh còn lại (gõ từ ≥ 2 ký tự) xếp sau mã / trang.
    cmdHits.filter((x) => x.s !== 3).forEach((x) => out.push(cmdItem(x.c)));
    return out.slice(0, max);
  }

  // Thêm một kết quả vào danh sách gần đây (mới nhất đầu, bỏ trùng theo url, tối đa 8). Hàm thuần.
  function remember(list, it) {
    if (!it || !it.url || it.kind === 'cmd') return (list || []).slice(0, 8);
    const note = it.kind === 'note';
    const item = { kind: note ? 'symbol' : it.kind, id: it.id, label: it.label, hint: note ? 'Đồ thị kỹ thuật' : it.hint, url: it.url };
    return [item].concat((list || []).filter((x) => x && x.url !== it.url)).slice(0, 8);
  }

  VST.palette = { search: search, fold: fold, remember: remember };
})(typeof window !== 'undefined' ? window : globalThis);
