// Trang Tổng quan (bento): hàm thuần, không DOM, không mạng; chạy được trong Node.
// quote(bars)      → giá cuối, giá phiên trước, thay đổi, % (tỷ lệ), thời điểm.
// withLive(q, rt)  → ghép giá realtime (VST.SsiBoardFeed: price, change) vào quote.
// movers(rows, n)  → top tăng / top giảm theo %.
// breadth(rows)    → số mã tăng / giảm / đứng giá.
// spark(values, w, h) → đường SVG (d) cho biểu đồ nhỏ, kèm vùng tô (area).
// session(ms)      → trạng thái phiên HOSE theo giờ VN: open | lunch | pre | ato | atc | closed (+ nhãn tiếng Việt).
// greeting(ms)     → lời chào theo giờ VN.
(function (root) {
  const VST = root.VST = root.VST || {};

  // bars: nến ngày tăng dần theo thời gian. null nếu chưa có dữ liệu.
  function quote(bars) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const last = bars[bars.length - 1];
    const prev = bars.length > 1 ? bars[bars.length - 2].close : null;
    const chg = prev != null ? last.close - prev : null;
    return { price: last.close, prev: prev, chg: chg, pct: prev ? chg / prev : null, time: last.time };
  }

  // rt: { price, change } theo nghìn đồng (bảng giá SSI). Giá tham chiếu = price − change.
  function withLive(q, rt) {
    if (!rt || !(rt.price > 0)) return q;
    const ref = rt.change != null && isFinite(rt.change) ? rt.price - rt.change : (q && q.prev);
    const chg = ref != null ? rt.price - ref : null;
    return Object.assign({}, q || {}, { price: rt.price, prev: ref, chg: chg, pct: ref ? chg / ref : null, live: true });
  }

  // rows: [{ symbol, q }] (q từ quote/withLive). Bỏ mã thiếu %. Cùng % thì theo mã A→Z.
  function movers(rows, n) {
    n = n || 5;
    const ok = (rows || []).filter((r) => r && r.q && r.q.pct != null && isFinite(r.q.pct));
    const by = (dir) => ok.slice().sort((a, b) => dir * (b.q.pct - a.q.pct) || (a.symbol < b.symbol ? -1 : 1));
    return {
      gainers: by(1).filter((r) => r.q.pct > 0).slice(0, n),
      losers: by(-1).filter((r) => r.q.pct < 0).slice(0, n),
    };
  }

  function breadth(rows) {
    const out = { up: 0, down: 0, flat: 0, total: 0 };
    (rows || []).forEach(function (r) {
      if (!r || !r.q || r.q.chg == null) return;
      out.total++;
      if (r.q.chg > 1e-9) out.up++;
      else if (r.q.chg < -1e-9) out.down++;
      else out.flat++;
    });
    return out;
  }

  // Đường giá thu vào khung w × h (gốc trên-trái). Trả về { line, area, last: {x, y} } hoặc null nếu < 2 điểm.
  function spark(values, w, h, pad) {
    const v = (values || []).filter((x) => x != null && isFinite(x));
    if (v.length < 2) return null;
    pad = pad == null ? 2 : pad;
    let lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    if (hi === lo) { hi += 1; lo -= 1; }
    const x = (i) => (i / (v.length - 1)) * w;
    const y = (val) => pad + (1 - (val - lo) / (hi - lo)) * (h - 2 * pad);
    const r = (n) => Math.round(n * 100) / 100;
    const pts = v.map((val, i) => r(x(i)) + ',' + r(y(val)));
    const line = 'M' + pts.join('L');
    return { line: line, area: line + 'L' + r(w) + ',' + h + 'L0,' + h + 'Z', last: { x: r(x(v.length - 1)), y: r(y(v[v.length - 1])) } };
  }

  // Giờ giao dịch HOSE (giờ VN): ATO 9:00–9:15, liên tục 9:15–11:30, nghỉ trưa 11:30–13:00, liên tục 13:00–14:30,
  // ATC 14:30–14:45. Không tính ngày lễ.
  function session(ms) {
    const d = new Date(ms + 7 * 3600 * 1000);
    const day = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    const at = (h, mm) => h * 60 + (mm || 0);
    let id = 'closed';
    if (day >= 1 && day <= 5) {
      if (m < at(9)) id = 'pre';
      else if (m < at(9, 15)) id = 'ato';
      else if (m < at(11, 30)) id = 'open';
      else if (m < at(13)) id = 'lunch';
      else if (m < at(14, 30)) id = 'open';
      else if (m < at(14, 45)) id = 'atc';
    }
    const LABEL = { pre: 'Chưa mở cửa', ato: 'Phiên mở cửa (ATO)', open: 'Đang giao dịch', lunch: 'Nghỉ trưa',
      atc: 'Phiên đóng cửa (ATC)', closed: 'Đã đóng cửa' };
    return { id: id, label: LABEL[id], live: id === 'open' || id === 'ato' || id === 'atc' };
  }

  function greeting(ms) {
    const h = new Date(ms + 7 * 3600 * 1000).getUTCHours();
    return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }

  VST.overview = { quote: quote, withLive: withLive, movers: movers, breadth: breadth, spark: spark, session: session, greeting: greeting };
})(typeof window !== 'undefined' ? window : globalThis);
