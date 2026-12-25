// Khám nhanh một mã, hàm thuần (VST.quickCheck): gộp vài dòng kết luận từ các công cụ của Phòng phân tích (mùa vụ, tiền lệ, giai đoạn giống nhất,
// rủi ro, vùng giá, xu hướng, định giá). Mỗi mục: { tool (id công cụ mở tiếp), title, value, cls ('up' | 'down' | ''), text }.
// Chỉ mô tả số liệu quá khứ, không đưa khuyến nghị mua bán.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};

  function ma(c, n) { if (c.length < n) return null; let s = 0; for (let i = c.length - n; i < c.length; i++) s += c[i]; return s / n; }

  // o = { bars (nến ngày toàn bộ), ppy, today (số ngày từ 1970), limit (biên độ sàn | null), px (hàm ghi giá), value: { upside, value, n } | null, hasVol }
  function run(o) {
    const F = VST.lab.fmt, bars = o.bars, n = bars.length, out = [], S = VST.season, P = VST.precedent, R = VST.riskProfile, px = o.px || String;
    if (n < 260) return out;
    const c = bars.map(function (b) { return b.close; }), last = c[n - 1];

    // Xu hướng
    const m20 = ma(c, 20), m50 = ma(c, 50), m200 = ma(c, 200), y1 = last / c[Math.max(0, n - 1 - o.ppy)] - 1;
    const above = [m20, m50, m200].filter(function (m) { return m && last > m; }).length;
    out.push({ tool: 'event', title: 'Xu hướng', value: above === 3 ? 'Tăng' : above === 0 ? 'Giảm' : 'Lẫn lộn', cls: above === 3 ? 'up' : above === 0 ? 'down' : '',
      text: 'Giá đang trên ' + above + '/3 đường trung bình 20, 50, 200 phiên. Một năm qua ' + F.signed(y1, 0) + '.' });

    // Đang xảy ra chuyện gì
    const pr = P.prep(bars), found = [];
    P.CONDITIONS.forEach(function (k) {
      if (k.state || (k.vol && !o.hasVol)) return;
      const a = P.cleanArgs(k, {});
      let at = -1;
      for (let i = n - 1; i >= n - 3 && at < 0; i--) if (k.test(pr, i, a)) at = i;
      if (at < 0) return;
      const idx = P.find(pr, [{ id: k.id }], 10).filter(function (i) { return i < n - 20; });
      if (idx.length < 5) return;
      const r = P.study(pr, idx, {}).rows.filter(function (x) { return x.h === 20; })[0];
      if (r && r.ev) found.push({ k: k, a: a, r: r, ago: n - 1 - at, i: Math.abs(r.t || 0) });
    });
    found.sort(function (a, b) { return b.i - a.i; });
    if (found.length) {
      const f = found[0], e = f.r.ev;
      out.push({ tool: 'event', title: f.ago ? 'Vừa xảy ra ' + f.ago + ' phiên trước' : 'Đang xảy ra', value: f.k.label, cls: '', cond: [{ id: f.k.id, args: f.a }],
        text: (o.vn && P.market([{ id: f.k.id, args: f.a }]) ? P.market([{ id: f.k.id, args: f.a }]).head + ' Riêng mã này ' : '') + e.n + ' lần trước, sau 20 phiên trung bình ' + F.signed(e.mean, 1) + ', tăng ' + F.pct(e.win, 0) + ' số lần (ngày bất kỳ ' + F.signed(f.r.base.mean, 1) + ').' + (f.r.sig ? '' : ' Chưa đủ khác biệt để tin chắc.') + (found.length > 1 ? ' Còn ' + (found.length - 1) + ' tình huống khác.' : '') });
    } else out.push({ tool: 'event', title: 'Đang xảy ra', value: 'Bình thường', cls: '', text: 'Ba phiên gần nhất không rơi vào tình huống đặc biệt nào (giảm sốc, quá mua, quá bán, đỉnh đáy một năm).' });

    // Mùa vụ tháng này, tháng sau
    const now = S.ymd(o.today), ser = S.toSeries(bars), tb = S.monthly(ser, o.today), ms = S.monthStats(tb, { fromYear: now.y - 9 });
    const cur = ms[now.m], nx = ms[(now.m + 1) % 12];
    if (cur && cur.n >= 3 && nx && nx.n >= 3) out.push({ tool: 'season', title: 'Mùa vụ tháng ' + (now.m + 1), value: F.signed(cur.mean, 1), cls: F.cls(cur.mean),
      text: 'Tăng ' + Math.round(cur.up * cur.n) + '/' + cur.n + ' năm gần đây. Tháng ' + ((now.m + 1) % 12 + 1) + ' trung bình ' + F.signed(nx.mean, 1) + ', tăng ' + Math.round(nx.up * nx.n) + '/' + nx.n + ' năm.' + (o.vn ? ' Mùa vụ của từng mã không báo trước được khi đo cả thị trường.' : '') });

    // Giai đoạn giống nhất
    const an = P.analog({ symbol: 'x', bars: bars }, [{ symbol: 'x', bars: bars }], { len: 60, ahead: 20, k: 8 });
    if (an) {
      const e = an.fan[20].s, v = P.validate(bars, { len: 60, ahead: 20, k: 8 }), good = v && v.hit > Math.max(v.up, 1 - v.up) + 0.05;
      out.push({ tool: 'analog', title: 'Giai đoạn giống nhất', value: Math.round(e.win * e.n) + '/' + e.n + ' lần tăng', cls: '', text: 'Sau 20 phiên, kết quả ở giữa là ' + F.signed(e.median, 1) + '. ' + (good && !o.vn ? 'Cách so hình này từng đoán khá với mã này.' : o.vn ? 'Đo cả thị trường, cách so hình chỉ đúng chiều 51%, chỉ để tham khảo.' : 'Cách so hình không đoán tốt hơn may rủi với mã này, chỉ để tham khảo.') });
    }

    // Rủi ro
    const year10 = bars.slice(-Math.round(o.ppy * 10)), v1 = R.varOf(year10, 1, 0.05), dd = R.drawdowns(bars, 0.1), open = dd.filter(function (d) { return d.open; })[0], vc = R.volCone(year10, o.ppy, [20])[0];
    if (v1) out.push({ tool: 'profile', title: 'Ngày xấu', value: F.signed(v1.var, 1), cls: 'down', text: 'Cứ 20 phiên có khoảng 1 phiên mất từ mức này.' + (vc ? ' Biến động hiện ' + (vc.rank > 0.7 ? 'cao' : vc.rank < 0.3 ? 'thấp' : 'bình thường') + ' so với chính mã.' : '') + (open ? ' Đang dưới đỉnh cũ ' + F.pct(-open.now, 0) + '.' : ' Đang sát đỉnh cũ.') });

    // Vùng giá 20 phiên
    const cn = R.cone(bars.slice(-1500), { days: 20, limit: o.limit, paths: 1500, wide: !!o.vn });
    if (cn) out.push({ tool: 'profile', title: 'Vùng giá 20 phiên tới', value: px(last * (1 + cn.q[5][20])) + ' – ' + px(last * (1 + cn.q[95][20])), cls: '', text: '90% khả năng giá nằm trong vùng này nếu không có tin bất ngờ. Giá gần nhất ' + px(last) + '.' });

    // Cắt lỗ theo biên độ
    const atr = VST.calc && VST.calc.atr(bars, 14);
    if (atr) out.push({ tool: 'risk', title: 'Biên độ mỗi ngày', value: F.pct(atr / last, 1), cls: '', text: 'Nếu mua, cắt lỗ cách 2 lần biên độ là ' + px(last - 2 * atr) + ' (' + F.signed(-2 * atr / last, 1) + '). Gần hơn dễ bị quét.' });

    // Định giá (cổ phiếu VN có số liệu)
    if (o.value) out.push({ tool: 'value', title: 'Định giá', value: F.signed(o.value.upside, 0), cls: F.cls(o.value.upside), text: 'Giá trị ước tính trung bình ' + o.value.n + ' cách so với giá hiện tại. Từng cách có thể lệch nhau nhiều, hãy mở xem khoảng giá trị.' });
    return out;
  }

  VST.quickCheck = { run: run };
})(typeof window !== 'undefined' ? window : globalThis);
