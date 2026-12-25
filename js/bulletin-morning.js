// Bản tin trước phiên — hàm thuần (không DOM, không mạng), chạy được trong Node. Tóm tắt những gì xảy ra ngoài Việt Nam từ phiên trước đến giờ, câu chữ theo quy tắc cố định,
// thiếu số liệu thì bỏ mục. build(d) → { title, headline, blocks, morning: true, paras } cùng dạng VST.bulletin.build, dùng chung VST.bulletin.toText.
// d = { date (phiên sắp tới 'YYYY-MM-DD'), now (ms), vn: nến VN-Index đã chốt (càng dài càng tốt), us: { SPX, NASDAQ, DJI, VIXUS: nến ngày }, usLive (phiên Mỹ đang chạy),
//   world: { XAUUSD, BTCUSD, ETHUSD, EURUSD, USOIL: nến ngày }, y10: [[ms, %]] lợi suất Mỹ 10 năm, usd: giá bán USD Vietcombank, events: lịch VST.macro.parseCalendar, viTitle(tên) → tên tiếng Việt,
//   prev: dữ liệu bản tin phiên trước (VST.bulletin.build) | null, health: { score, label, alloc } | null }
// link(vn, spx, pct) = quá khứ VN-Index phản ứng thế nào sau khi S&P 500 thay đổi cỡ đó: mỗi phiên VN ghép với thay đổi của S&P 500 từ phiên VN trước đến trước giờ mở cửa.
window.VST = window.VST || {};

(function () {
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pc = (r, d) => (Math.abs(r) * 100 < 0.5 * Math.pow(10, -(d == null ? 2 : d)) ? '' : r > 0 ? '+' : '−') + nf(Math.abs(r) * 100, d == null ? 2 : d) + '%';
  const key = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
  const dm = (k, y) => k.slice(8, 10) + '/' + k.slice(5, 7) + (y ? '/' + k.slice(0, 4) : '');
  const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]);
  const BUCKETS = [[-Infinity, -0.015, 'giảm trên 1,5%'], [-0.015, -0.005, 'giảm 0,5 đến 1,5%'], [-0.005, 0.005, 'gần như đi ngang'], [0.005, 0.015, 'tăng 0,5 đến 1,5%'], [0.015, Infinity, 'tăng trên 1,5%']];
  const DAYS = 6; // số liệu ngoài cũ hơn 6 ngày thì không đưa vào

  function move(r) {
    const a = Math.abs(r) * 100;
    return a < 0.05 ? 'gần như đứng yên' : (r > 0 ? 'tăng' : 'giảm') + (a >= 3 ? ' rất mạnh' : a >= 1.5 ? ' mạnh' : a < 0.3 ? ' nhẹ' : '') + ' ' + nf(a, a < 10 ? 2 : 1) + '%';
  }
  // Nến cuối và thay đổi; quá cũ → null.
  function last(bars, now) {
    const n = bars ? bars.length : 0;
    if (n < 2) return null;
    const b = bars[n - 1], p = bars[n - 2];
    if (!(b.close > 0 && p.close > 0) || now / 1000 - b.time > DAYS * 86400) return null;
    return { date: key(b.time), price: b.close, pct: b.close / p.close - 1 };
  }

  function pairs(vn, spx) {
    const out = [], ud = spx.map((b) => key(b.time));
    let j = -1, base = -1;
    for (let i = 1; i < vn.length; i++) {
      const p = key(vn[i - 1].time), d = key(vn[i].time);
      while (base + 1 < ud.length && ud[base + 1] < p) base++;   // phiên Mỹ cuối trước phiên VN trước
      j = Math.max(j, base);
      while (j + 1 < ud.length && ud[j + 1] < d) j++;            // phiên Mỹ cuối trước phiên VN này
      if (base < 0 || j <= base) continue;
      const o = vn[i].open > 0 ? vn[i].open : null;
      out.push({ date: d, us: spx[j].close / spx[base].close - 1, vn: vn[i].close / vn[i - 1].close - 1, gap: o ? o / vn[i - 1].close - 1 : null });
    }
    return out;
  }
  // S&P 500 thay đổi bao nhiêu kể từ trước phiên VN gần nhất đến trước phiên date; chưa có phiên Mỹ mới → null.
  function since(vn, spx, date) {
    if (!vn || !vn.length || !spx || !spx.length) return null;
    const p = key(vn[vn.length - 1].time);
    let base = -1, j = -1;
    spx.forEach((b, i) => { const k = key(b.time); if (k < p) base = i; if (k < date) j = i; });
    return base < 0 || j <= base ? null : spx[j].close / spx[base].close - 1;
  }
  function link(vn, spx, pct) {
    if (!vn || !spx || vn.length < 250 || spx.length < 250 || pct == null) return null;
    const all = pairs(vn, spx), b = BUCKETS.find((x) => pct >= x[0] && pct < x[1]) || BUCKETS[4], l = all.filter((x) => x.us >= b[0] && x.us < b[1]);
    if (l.length < 20) return null;
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, g = l.filter((x) => x.gap != null).map((x) => x.gap);
    return { label: b[2], n: l.length, total: all.length, from: all[0].date, up: l.filter((x) => x.vn > 0).length / l.length, avg: avg(l.map((x) => x.vn)), gap: g.length >= 20 ? avg(g) : null, base: all.filter((x) => x.vn > 0).length / all.length };
  }

  // Hợp đồng VN30F tháng gần nhất đang giao dịch vào phiên date ('YYYY-MM-DD') → { name, last, left (số phiên còn lại tính cả phiên date) } khi
  // còn tối đa 5 phiên, không thì null. Cần VST.futures.
  function expiry(date) {
    const F = VST.futures;
    if (!F || !F.contracts || !F.sessionsLeft || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
    const ms = Date.parse(date + 'T02:00:00Z'), c = F.contracts(ms)[0];
    if (!c) return null;
    const left = F.sessionsLeft(c.last, ms);
    return left >= 1 && left <= 5 ? { name: c.name, last: c.last, left: left } : null;
  }

  function build(d) {
    if (!d || !d.date) return null;
    const now = d.now || Date.now(), us = d.us || {}, w = d.world || {}, blocks = [], heads = [];
    const add = (id, head, text) => { if (text) blocks.push({ id: id, head: head, text: text }); };

    // 1. Phố Wall
    const spx = last(us.SPX, now), nq = last(us.NASDAQ, now), dj = last(us.DJI, now), vix = last(us.VIXUS, now);
    let lk = null;
    if (spx) {
      let s = (d.usLive ? 'Phiên Mỹ đang diễn ra, S&P 500 tạm ' : 'Phiên ' + dm(spx.date) + ', S&P 500 ') + move(spx.pct) + ', ở ' + nf(spx.price, 2) + ' điểm';
      const o = [nq && nq.date === spx.date ? 'Nasdaq ' + move(nq.pct) : '', dj && dj.date === spx.date ? 'Dow Jones ' + move(dj.pct) : ''].filter(Boolean);
      s += (o.length ? '; ' + join(o) : '') + '.';
      if (vix && vix.date === spx.date) s += ' Chỉ số sợ hãi VIX ở ' + nf(vix.price, 1) + ' (' + pc(vix.pct, 1) + '), ' + (vix.price >= 30 ? 'mức căng thẳng cao' : vix.price >= 20 ? 'cao hơn bình thường' : vix.price >= 15 ? 'ở mức bình thường' : 'thị trường khá yên tâm') + '.';
      const mv = since(d.vn, us.SPX, d.date), stale = mv == null && d.vn && d.vn.length;
      if (stale) {
        // Không có phiên Mỹ mới: nếu là vì sàn Mỹ nghỉ lễ (lịch NYSE trong js/us-market.js) thì nói rõ.
        const hol = Object.keys((VST.usMarket && VST.usMarket.HOLIDAYS) || {}).filter((k) => k > spx.date && k < d.date).sort();
        s += hol.length ? ' Sàn Mỹ nghỉ lễ ngày ' + hol.map((k) => dm(k)).join(', ') + ' nên chưa có tin mới từ Phố Wall.'
          : ' Phiên này đã có trước phiên trong nước gần nhất, chưa có tin mới từ Phố Wall.';
      }
      add('us', 'Chứng khoán Mỹ', s);
      if (!stale) heads.push('S&P 500 ' + move(spx.pct)); // số cũ đã nói ở bản tin trước, không đưa lên tiêu đề
      lk = link(d.vn, us.SPX, mv);
    }

    // 2. Vàng, dầu, lợi suất, tỷ giá
    const au = last(w.XAUUSD, now), oil = last(w.USOIL, now), eu = last(w.EURUSD, now), m = [];
    if (au) { m.push('Vàng thế giới ' + move(au.pct) + ', quanh ' + nf(au.price, 0) + ' USD một ounce.'); if (Math.abs(au.pct) >= 0.01) heads.push('vàng ' + move(au.pct)); }
    if (oil) { m.push('Dầu WTI ' + move(oil.pct) + ', ' + nf(oil.price, 1) + ' USD một thùng (số ngày ' + dm(oil.date) + ').'); if (Math.abs(oil.pct) >= 0.025) heads.push('dầu ' + move(oil.pct)); }
    const y = (d.y10 || []).filter((x) => x && x[1] > 0), yl = y[y.length - 1], yp = y[y.length - 2];
    if (yl && yp && now - yl[0] < DAYS * 86400000) { const ch = Math.round((yl[1] - yp[1]) * 100); m.push('Lợi suất trái phiếu Mỹ 10 năm ' + nf(yl[1], 2) + '%' + (ch ? ', ' + (ch > 0 ? 'tăng ' : 'giảm ') + Math.abs(ch) + ' điểm cơ bản' : ', không đổi') + '.'); }
    if (eu && Math.abs(eu.pct) >= 0.003) m.push('Đồng USD ' + (eu.pct > 0 ? 'yếu đi' : 'mạnh lên') + ' so với euro ' + nf(Math.abs(eu.pct) * 100, 2) + '%.');
    if (d.usd > 0) m.push('Vietcombank bán USD ở ' + nf(d.usd, 0) + ' đồng.');
    add('macro', 'Hàng hóa và tiền tệ', m.join(' '));

    // 3. Tiền số
    const btc = last(w.BTCUSD, now), eth = last(w.ETHUSD, now);
    if (btc) {
      add('coin', 'Tiền số', 'Bitcoin ' + move(btc.pct) + ' so với mốc chốt ngày trước, quanh ' + nf(btc.price, 0) + ' USD' + (eth ? '; Ethereum ' + move(eth.pct) : '') + '.');
      if (Math.abs(btc.pct) >= 0.03) heads.push('Bitcoin ' + move(btc.pct));
    }

    // 4. Phiên trước của Việt Nam
    const p = d.prev, vb = d.vn && d.vn.length > 1 ? d.vn : null;
    if (p && p.indices && p.indices[0]) {
      const v = p.indices[0], f = p.foreign, x = p.value, h = [];
      h.push('Phiên ' + dm(p.date) + ', VN-Index ' + move(v.pct) + ', đóng cửa ở ' + nf(v.price, 2) + ' điểm.');
      if (x && x.today > 0) h.push('Khớp lệnh toàn thị trường ' + nf(x.today / 1e9, 0) + ' tỷ đồng' + (x.avg20 > 0 ? ', bằng ' + nf(x.today / x.avg20 * 100, 0) + '% trung bình 20 phiên' : '') + '.');
      if (f && Math.abs(f.net) >= 1e9) h.push('Khối ngoại ' + (f.net > 0 ? 'mua' : 'bán') + ' ròng ' + nf(Math.abs(f.net) / 1e9, 0) + ' tỷ đồng' + (Math.abs(f.streak) >= 3 ? ', phiên thứ ' + Math.abs(f.streak) + ' liên tiếp' : '') + '.');
      if (d.health) h.push('Nhiệt kế thị trường ' + d.health.score + '/100 (' + d.health.label.toLowerCase() + '), tỷ trọng cổ phiếu tham khảo ' + d.health.alloc + '.');
      add('prev', 'Phiên trước trong nước', h.join(' '));
    }

    // 5. Thống kê quá khứ
    if (lk) add('link', 'VN-Index thường phản ứng thế nào', 'Từ ' + dm(lk.from, true) + ' có ' + nf(lk.n, 0) + ' lần S&P 500 ' + lk.label + ' trước giờ Việt Nam mở cửa: VN-Index ' + (lk.gap != null ? 'mở cửa trung bình ' + pc(lk.gap) + ', ' : '') + 'cả phiên trung bình ' + pc(lk.avg) + ', tăng ở ' + nf(lk.up * 100, 0) + '% số lần (bình thường ' + nf(lk.base * 100, 0) + '%).' +
      (Math.abs(lk.up - lk.base) < 0.05 ? ' Chênh lệch nhỏ nên chưa nói lên nhiều điều.' : lk.up > lk.base ? ' Đây là gió thuận, không phải bảo đảm.' : ' Đây là gió ngược, nên chậm lại đầu phiên.'));

    // 6. Mốc cần theo dõi
    const t = vb && VST.bulletin ? VST.bulletin.technical(vb) : null;
    if (t) add('tech', 'Mốc VN-Index cần theo dõi', [t.support ? 'Hỗ trợ gần nhất quanh ' + nf(t.support, 0) + ' điểm' : '', t.resist ? (t.support ? 'kháng cự' : 'Kháng cự') + ' gần nhất quanh ' + nf(t.resist, 0) + ' điểm' : ''].filter(Boolean).join(', ') +
      (t.support || t.resist ? '. ' : '') + (t.ma20 ? 'Chỉ số đang ' + (t.price > t.ma20 ? 'trên' : 'dưới') + ' MA20 (' + nf(t.ma20, 0) + ')' + (t.ma50 ? ' và ' + (t.price > t.ma50 ? 'trên' : 'dưới') + ' MA50 (' + nf(t.ma50, 0) + ')' : '') + (t.rsi != null ? ', RSI ' + nf(t.rsi, 0) : '') + '.' : ''));

    // 7. Lịch 24 giờ tới
    const ev = (d.events || []).filter((e) => e.impact >= 2 && !e.holiday && e.t >= now && e.t <= now + 26 * 3600000).sort((a, b) => b.impact - a.impact || a.t - b.t).slice(0, 5).sort((a, b) => a.t - b.t);
    if (ev.length) add('cal', 'Lịch 24 giờ tới', ev.map((e) => { const z = new Date(e.t + 7 * 3600000).toISOString(); return z.slice(11, 16) + (z.slice(0, 10) !== d.date ? ' ngày ' + dm(z.slice(0, 10)) : '') + ' ' + e.cur + ' ' + (d.viTitle ? d.viTitle(e.title) : e.title) + (e.forecast ? ' (dự báo ' + e.forecast + (e.previous ? ', kỳ trước ' + e.previous : '') + ')' : e.previous ? ' (kỳ trước ' + e.previous + ')' : ''); }).join('; ') + '.');

    // 8. Đáo hạn phái sinh (VST.futures, trang có nạp js/futures.js): phiên sắp tới là ngày đáo hạn, hoặc còn tối đa 5 phiên.
    const ex = expiry(d.date);
    if (ex) add('deriv', 'Phái sinh', ex.left <= 1 ? 'Phiên ' + dm(d.date) + ' là phiên đáo hạn hợp đồng ' + ex.name + ', cần chú ý biến động giá cổ phiếu VN30 trong phiên.'
      : 'Hợp đồng ' + ex.name + ' đáo hạn ngày ' + dm(ex.last, true) + ', còn ' + ex.left + ' phiên tính cả phiên ' + dm(d.date) + '.');

    if (!blocks.some((x) => x.id === 'us' || x.id === 'macro' || x.id === 'coin')) return null;
    return { morning: true, date: d.date, live: !!d.usLive, title: 'Bản tin trước phiên ' + dm(d.date, true), headline: heads.length ? heads.slice(0, 3).join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Thị trường quốc tế ít biến động', blocks: blocks,
      paras: [['us', 'macro', 'coin'], ['prev', 'link', 'tech'], ['cal', 'deriv']], link: lk };
  }

  VST.bulletinMorning = { build: build, expiry: expiry, link: link, pairs: pairs, since: since, move: move };
})();
