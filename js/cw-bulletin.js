// Soạn bản tin chứng quyền và phái sinh từ số liệu trên trang (VST.cwBulletin). Hàm thuần, không DOM, không mạng.
// build(d, { variant, now }) → { text, cw: { head, body: [đoạn…] }, ps: { head, body }, close }
//   d = { session: giây của nến phiên cuối, rows (VST.warrants.analyze + chg, vol, value), history: [{ day, value, vol }] GTGD cả thị trường CW mỗi phiên (cũ → mới),
//         ps: { name, bars (nến ngày VN30F1M), index (nến ngày VN30), daily (basisSeries), days, sessions, oi, oiPrev, foreign } | null }
// Văn phong theo cách chị viết: văn báo cáo, "hôm qua" thay ngày tháng, không ký hiệu định dạng, không chú thích nguồn; tiêu đề 5–6 chữ và đổi theo ngày.
// Mọi câu chỉ nói điều số liệu có; thiếu số thì bỏ câu đó.
(function (root) {
  const VST = (root.VST = root.VST || {});
  const DAY = 86400, VN = 7 * 3600;
  const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  function num(v, d) { const s = Math.abs(v).toFixed(d || 0).split('.'); return group(s[0]) + (s[1] ? ',' + s[1] : ''); }
  const pct = (v, d) => num(v * 100, d == null ? 1 : d) + '%';
  const money = (v) => (v >= 1e9 ? num(v / 1e9, v >= 1e11 ? 0 : 1) + ' tỷ đồng' : num(v / 1e6, 0) + ' triệu đồng');
  const units = (v) => (v >= 1e6 ? num(v / 1e6, 1) + ' triệu' : num(v));
  const dayOf = (t) => Math.floor((t + VN) / DAY);
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function join(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]; }

  // Cách gọi phiên: cùng ngày → hôm nay; phiên liền trước → hôm qua; qua cuối tuần / nghỉ lễ → phiên gần nhất trước đó.
  function when(session, now) {
    const d = dayOf(now / 1000) - dayOf(session), wd = new Date(dayOf(session) * DAY * 1000).getUTCDay();
    return d <= 0 ? 'hôm nay' : d === 1 ? 'hôm qua' : d <= 3 && wd === 5 ? 'cuối tuần qua' : 'gần nhất';
  }
  function pick(list, seed) { return list[((seed % list.length) + list.length) % list.length]; }

  function cwStats(d) {
    const live = d.rows.filter((r) => !r.expired), o = { up: 0, down: 0, flat: 0, value: 0, vol: 0, itm: 0, n: live.length };
    live.forEach(function (r) { o.value += r.value || 0; o.vol += r.vol || 0; if (r.state === 'itm') o.itm++; if (!(r.vol > 0)) return; if (r.chg > 1e-9) o.up++; else if (r.chg < -1e-9) o.down++; else o.flat++; });
    o.untraded = live.filter((r) => !(r.vol > 0)).length;
    const h = (d.history || []).filter((x) => x.day < dayOf(d.session));
    o.prev = h.length ? h[h.length - 1].value : null;
    o.avg = h.length >= 10 ? mean(h.slice(-20).map((x) => x.value)) : null;
    const g = {}; live.forEach((r) => { g[r.under] = g[r.under] || { key: r.under, value: 0, chg: r.underChg, up: 0, down: 0 }; const q = g[r.under]; q.value += r.value || 0; if (r.vol > 0) { if (r.chg > 1e-9) q.up++; else if (r.chg < -1e-9) q.down++; } });
    o.groups = Object.keys(g).map((k) => g[k]).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    const liquid = live.filter((r) => r.vol > 0 && r.price >= 50 && r.value >= 5e7 && r.chg != null);
    o.gain = liquid.filter((r) => r.chg > 0).sort((a, b) => b.chg - a.chg).slice(0, 3);
    o.lose = liquid.filter((r) => r.chg < 0).sort((a, b) => a.chg - b.chg).slice(0, 3);
    o.active = live.filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
    o.soon = live.filter((r) => r.tradeDays >= 0 && r.tradeDays <= 14);
    const iv = live.filter((r) => !r.ivWeak && r.iv > 0 && r.sigma > 0 && r.days >= 14);
    o.ratio = VST.warrants.median(iv.map((r) => r.iv / r.sigma)); o.iv = VST.warrants.median(iv.map((r) => r.iv));
    o.tone = o.up > o.down * 1.25 ? 1 : o.down > o.up * 1.25 ? -1 : 0;
    return o;
  }

  function cwPart(d, w, v) {
    const s = cwStats(d), out = [], flow = s.prev ? s.value / s.prev - 1 : null, hot = s.groups[0];
    const money2 = flow == null ? 0 : flow > 0.1 ? 1 : flow < -0.1 ? -1 : 0;
    const H = {
      '1,1': ['Chứng quyền tăng, tiền vào mạnh', 'Sắc xanh lan rộng, tiền vào', 'Tiền lớn kéo chứng quyền lên', 'Bên mua áp đảo rõ rệt'],
      '1,0': ['Chứng quyền nghiêng về phía tăng', 'Bên mua chiếm ưu thế nhẹ', 'Sắc xanh trở lại chứng quyền', 'Số mã tăng dần áp đảo'],
      '1,-1': ['Chứng quyền tăng, tiền dè dặt', 'Giá hồi phục, thanh khoản thấp', 'Sắc xanh thiếu dòng tiền', 'Giá tăng, người mua thận trọng'],
      '0,1': ['Tiền vào mạnh, giá trái chiều', 'Phiên sôi động, giá giằng co', 'Thanh khoản tăng, giá phân hóa', 'Tiền trở lại, giá lưỡng lự'],
      '0,0': ['Giá trái chiều, tiền đứng ngoài', 'Chứng quyền giằng co, thiếu lực', 'Chứng quyền phân hóa rõ nét', 'Hai chiều giá cân bằng'],
      '0,-1': ['Phiên trầm lắng, giá giằng co', 'Tiền thu hẹp, giá trái chiều', 'Chứng quyền phân hóa, tiền yếu', 'Nhà đầu tư chọn đứng ngoài'],
      '-1,1': ['Áp lực bán lớn, tiền tăng', 'Bán mạnh trong phiên sôi động', 'Chứng quyền giảm, tiền luân chuyển', 'Bên bán lấn át phiên lớn'],
      '-1,0': ['Sắc đỏ bao trùm chứng quyền', 'Chứng quyền còn chịu sức ép', 'Áp lực giảm lan nhiều mã', 'Bên bán vẫn giữ thế trên'],
      '-1,-1': ['Chứng quyền giảm, tiền thận trọng', 'Sắc đỏ lấn át, tiền rút', 'Thanh khoản co hẹp, giá yếu', 'Lực cầu yếu, giá lùi'],
    };
    const head = pick(H[s.tone + ',' + money2], v);
    const lead = pick(['Kết thúc phiên giao dịch ' + w + ', thị trường chứng quyền ghi nhận ', 'Khép lại phiên ' + w + ', thị trường chứng quyền có ', 'Phiên giao dịch ' + w + ' khép lại với '], v);
    let p1 = lead + num(s.up) + ' mã tăng giá, ' + num(s.down) + ' mã giảm giá và ' + num(s.flat) + ' mã đứng giá' + (/khép lại với/.test(lead) ? ' trên thị trường chứng quyền' : '') + '. ';
    p1 += 'Tổng khối lượng giao dịch đạt ' + units(s.vol) + ' đơn vị, tương ứng giá trị ' + money(s.value);
    if (flow != null) p1 += Math.abs(flow) < 0.03 ? ', gần như không đổi so với phiên liền trước' : ', ' + (flow > 0 ? 'tăng ' : 'giảm ') + pct(Math.abs(flow)) + ' so với phiên liền trước';
    if (s.avg) { const r = s.value / s.avg - 1; p1 += Math.abs(r) < 0.05 ? ' và ngang mức trung bình 20 phiên' : ' và ' + (r > 0 ? 'cao' : 'thấp') + ' hơn trung bình 20 phiên ' + pct(Math.abs(r), 0); }
    out.push(p1 + '.');
    if (hot) {
      const top = s.groups.slice(0, 3), share = top.reduce((a, x) => a + x.value, 0) / s.value;
      let p2 = 'Dòng tiền tập trung ở nhóm chứng quyền có tài sản cơ sở ' + join(top.map((x) => x.key)) + ', chiếm ' + pct(share, 0) + ' giá trị toàn thị trường. ';
      p2 += 'Các mã giao dịch nhiều nhất gồm ' + join(s.active.map((r) => r.sym + ' (' + money(r.value) + ')')) + '. ';
      if (s.gain.length) p2 += 'Ở chiều tăng, ' + join(s.gain.map((r) => r.sym + ' (+' + pct(r.chg) + ')')) + ' dẫn đầu nhóm có thanh khoản tốt';
      if (s.lose.length) p2 += (s.gain.length ? ', trong khi ' : 'Ở chiều giảm, ') + join(s.lose.map((r) => r.sym + ' (-' + pct(r.chg) + ')')) + ' giảm mạnh nhất';
      out.push(p2.replace(/\.? *$/, '') + '.');
    }
    let p3 = '';
    if (s.ratio) p3 += 'Về định giá, biến động ngụ ý trung vị ở mức ' + pct(s.iv, 0) + ', gấp ' + num(s.ratio, 1) + ' lần biến động lịch sử của cổ phiếu cơ sở' + (s.ratio > 1.3 ? ', cho thấy mặt bằng giá chứng quyền còn cao so với giá trị lý thuyết. ' : ', cho thấy mặt bằng giá chứng quyền tương đối hợp lý. ');
    p3 += 'Toàn thị trường có ' + num(s.itm) + ' trong tổng số ' + num(s.n) + ' mã đang ở trạng thái có lãi khi thực hiện quyền';
    if (s.soon.length) p3 += ', đồng thời ' + num(s.soon.length) + ' mã sẽ kết thúc giao dịch trong vòng hai tuần tới nên nhà đầu tư cần chú ý thời gian còn lại';
    out.push(p3 + '.');
    return { head: head, body: out, s: s };
  }

  function psPart(d, w, v) {
    const p = d.ps; if (!p || !p.bars || p.bars.length < 25) return null;
    const b = p.bars, n = b.length, last = b[n - 1], prev = b[n - 2], chg = last.close - prev.close, r = chg / prev.close;
    const vAvg = mean(b.slice(-21, -1).map((x) => x.volume)), vr = last.volume / prev.volume - 1;
    const ix = p.index, i0 = ix[ix.length - 1], i1 = ix[ix.length - 2], basis = last.close - i0.close, pb = prev.close - i1.close;
    const ma = (k) => mean(b.slice(-k).map((x) => x.close)), ma5 = ma(5), ma20 = ma(20);
    const hi = Math.max.apply(null, b.slice(-21, -1).map((x) => x.high)), lo = Math.min.apply(null, b.slice(-21, -1).map((x) => x.low));
    const rng = last.high - last.low, pos = rng > 0 ? (last.close - last.low) / rng : 0.5;
    const tone = r > 0.002 ? 1 : r < -0.002 ? -1 : 0, bs = basis > 1 ? 1 : basis < -1 ? -1 : 0;
    const H = {
      '1,1': ['Phe mua chiếm ưu thế rõ', 'Hợp đồng tháng gần tăng mạnh', 'Kỳ vọng tăng trở lại', 'Phái sinh tăng, basis dương'],
      '1,0': ['Phái sinh hồi phục cùng VN30', 'Phe mua dần giành lợi thế', 'Hợp đồng tương lai lấy đà', 'Lực mua quay lại phái sinh'],
      '1,-1': ['Phái sinh tăng, còn thận trọng', 'Giá hồi, basis vẫn âm', 'Phe mua chưa thật tự tin', 'Giá tăng, phòng thủ vẫn còn'],
      '0,1': ['Phái sinh giằng co, basis dương', 'Hai phe thăm dò lẫn nhau', 'Vị thế mua nhỉnh hơn', 'Giá đi ngang, kỳ vọng giữ'],
      '0,0': ['Phái sinh đi ngang chờ tin', 'Hai phe giằng co tham chiếu', 'Phái sinh cân bằng, biên hẹp', 'Chưa phe nào chiếm ưu thế'],
      '0,-1': ['Phái sinh lưỡng lự, basis âm', 'Tâm lý phòng thủ còn đó', 'Phe bán giữ lợi thế nhẹ', 'Basis âm, hai phe thăm dò'],
      '-1,1': ['Phái sinh giảm, basis còn dương', 'Giá lùi nhưng kỳ vọng còn', 'Phe mua bị thử thách', 'Giá giảm, kỳ vọng chưa mất'],
      '-1,0': ['Phái sinh yếu đi cùng VN30', 'Phe bán đẩy giá xuống thấp', 'Hợp đồng tháng gần giảm điểm', 'Lực bán lấn át phái sinh'],
      '-1,-1': ['Phe bán áp đảo, basis âm', 'Áp lực bán đè phái sinh', 'Phái sinh giảm hơn VN30', 'Phòng thủ tăng, giá lùi sâu'],
    };
    const word = (x) => (x > 0 ? 'tăng ' : 'giảm ');
    let a = 'Trên thị trường phái sinh, hợp đồng ' + p.name + ' đóng cửa phiên ' + w + ' tại ' + num(last.close, 1) + ' điểm, ' + (Math.abs(chg) < 0.05 ? 'không đổi so với phiên trước' : word(chg) + num(chg, 1) + ' điểm (' + pct(Math.abs(r), 2) + ')') +
      ', trong khi chỉ số VN30 ' + (Math.abs(i0.close - i1.close) < 0.005 ? 'đứng tại ' : word(i0.close - i1.close) + num(i0.close - i1.close, 2) + ' điểm lên '.replace('lên', i0.close >= i1.close ? 'lên' : 'xuống')) + num(i0.close, 2) + ' điểm. ';
    a += 'Chênh lệch giữa hợp đồng và chỉ số cơ sở ở mức ' + (basis >= 0 ? 'dương ' : 'âm ') + num(basis, 1) + ' điểm, ' + (basis * pb < 0 ? 'đảo chiều so với mức ' + (pb >= 0 ? 'dương ' : 'âm ') + num(pb, 1) + ' điểm của phiên trước' : Math.abs(basis) > Math.abs(pb) + 0.5 ? 'nới rộng so với mức ' + num(pb, 1) + ' điểm của phiên trước' : Math.abs(basis) < Math.abs(pb) - 0.5 ? 'thu hẹp so với mức ' + num(pb, 1) + ' điểm của phiên trước' : 'gần như không đổi so với phiên trước') + '.';
    let c = 'Khối lượng khớp lệnh đạt ' + num(last.volume) + ' hợp đồng, ' + (Math.abs(vr) < 0.02 ? 'tương đương phiên trước' : word(vr) + pct(Math.abs(vr)) + ' so với phiên trước') + (!vAvg ? '' : Math.abs(last.volume / vAvg - 1) < 0.03 ? ' và ngang mức trung bình 20 phiên' : ' và ' + (last.volume >= vAvg ? 'cao' : 'thấp') + ' hơn trung bình 20 phiên ' + pct(Math.abs(last.volume / vAvg - 1), 0)) + '. ';
    if (p.oi) c += 'Khối lượng mở cuối phiên ở mức ' + num(p.oi) + ' hợp đồng' + (p.oiPrev ? ', ' + word(p.oi - p.oiPrev) + num(p.oi - p.oiPrev) + ' hợp đồng' : '') + '. ';
    if (p.foreign) c += 'Khối ngoại ' + (p.foreign > 0 ? 'mua' : 'bán') + ' ròng ' + num(p.foreign) + ' hợp đồng tháng gần. ';
    if (p.sessions != null) c += p.sessions <= 1 ? 'Đây là ngày giao dịch cuối cùng của hợp đồng nên giá có thể biến động mạnh cuối phiên.' : 'Hợp đồng còn ' + num(p.sessions) + ' phiên giao dịch trước khi đáo hạn.';
    const above = last.close >= ma20;
    // Mốc gần nhất: MA5, MA20, đỉnh / đáy 20 phiên, cao / thấp phiên cuối.
    const lv = [ma5, ma20, hi, lo, last.high, last.low].map((x) => Math.round(x)).filter((x, i, arr) => arr.indexOf(x) === i);
    const up = lv.filter((x) => x > last.close + 2).sort((x, y) => x - y), dn = lv.filter((x) => x < last.close - 2).sort((x, y) => y - x);
    let t = 'Về kỹ thuật, giá đang nằm ' + (above ? 'trên' : 'dưới') + ' đường trung bình 20 phiên tại ' + num(ma20, 0) + ' điểm và đóng cửa ' + (pos > 0.66 ? 'gần mức cao nhất' : pos < 0.34 ? 'gần mức thấp nhất' : 'ở khoảng giữa biên độ') + ' trong phiên. ';
    if (up.length && dn.length) t += 'Vùng cản gần nhất quanh ' + num(up[0]) + ' điểm' + (up[1] ? ', xa hơn là ' + num(up[1]) + ' điểm' : '') + '; vùng hỗ trợ quanh ' + num(dn[0]) + ' điểm' + (dn[1] ? ', tiếp theo là ' + num(dn[1]) + ' điểm' : '') + '.';
    return { head: pick(H[tone + ',' + bs], v + 1), body: [a, c.trim(), t.trim()], tone: tone, basis: basis, above: above, up: up[0], dn: dn[0] };
  }

  // Đoạn kết liền mạch, nối hai thị trường với nhau.
  function closing(cw, ps, v) {
    const s = cw.s, a = s.tone > 0 ? 'thị trường chứng quyền duy trì được sắc xanh' : s.tone < 0 ? 'thị trường chứng quyền vẫn chịu áp lực điều chỉnh trên diện rộng' : 'thị trường chứng quyền tiếp tục phân hóa';
    let t = 'Tóm lại, ' + a + (s.groups.length ? ', với dòng tiền chủ yếu xoay quanh nhóm ' + join(s.groups.slice(0, 2).map((x) => x.key)) : '');
    if (ps) {
      const same = ps.tone === s.tone && s.tone !== 0;
      t += ', ' + (same ? 'cùng nhịp với diễn biến ' : 'trong khi ') + (same ? (ps.tone > 0 ? 'tích cực' : 'kém tích cực') + ' của hợp đồng tương lai VN30' : 'hợp đồng tương lai VN30 ' + (ps.tone > 0 ? 'có phiên hồi phục' : ps.tone < 0 ? 'đang suy yếu' : 'dao động trong biên độ hẹp')) + '. ';
      t += ps.basis < -1 ? 'Mức chênh lệch âm phản ánh tâm lý phòng thủ chưa được giải tỏa, ' : ps.basis > 1 ? 'Mức chênh lệch dương cho thấy kỳ vọng ngắn hạn vẫn được duy trì, ' : 'Chênh lệch sát 0 cho thấy hai phe đang ở thế cân bằng, ';
      t += ps.up && ps.dn ? 'do đó diễn biến quanh vùng ' + num(ps.dn) + ' đến ' + num(ps.up) + ' điểm của hợp đồng tháng gần sẽ quyết định xu hướng tiếp theo của cả hai thị trường. ' : 'do đó các vị thế mới nên chờ thêm tín hiệu xác nhận. ';
    } else t += '. ';
    t += pick(s.ratio > 1.3 ? ['Trong bối cảnh giá chứng quyền còn cao hơn đáng kể giá trị lý thuyết, việc ưu tiên các mã còn thời hạn dài, gần điểm hòa vốn và có thanh khoản tốt sẽ giúp hạn chế phần giá trị thời gian mất đi mỗi ngày.', 'Khi phần giá trị thời gian đang được trả khá cao, nhà đầu tư nên chọn lọc mã có kỳ hạn dài và điểm hòa vốn gần thị giá cổ phiếu, đồng thời kiểm soát tỷ trọng để giảm rủi ro.']
      : ['Nhà đầu tư nên ưu tiên các mã có thanh khoản tốt, thời hạn còn dài và chủ động quản trị tỷ trọng trước những biến động của cổ phiếu cơ sở.', 'Việc giữ tỷ trọng hợp lý và bám sát cổ phiếu cơ sở vẫn là cách tiếp cận phù hợp trong giai đoạn này.'], v);
    return t;
  }

  function build(d, opts) {
    const o = opts || {}, now = o.now || Date.now(), w = when(d.session, now), v = dayOf(d.session) + (o.variant || 0);
    const cw = cwPart(d, w, v), ps = psPart(d, w, v), close = closing(cw, ps, v);
    const text = ['CW: ' + cw.head, ''].concat(cw.body.join('\n\n')).concat(ps ? ['', 'PS: ' + ps.head, '', ps.body.join('\n\n')] : []).concat(['', close]).join('\n');
    return { text: text, cw: cw, ps: ps, close: close, when: w };
  }
  // GTGD cả thị trường CW từng phiên, từ nến ngày từng mã: { mã: [nến…] } → [{ day, value, vol }] cũ → mới.
  function history(bars) {
    const g = {};
    Object.keys(bars).forEach((s) => bars[s].forEach(function (b) { const k = dayOf(b.time), q = g[k] || (g[k] = { day: k, value: 0, vol: 0 }); q.value += b.volume * b.close * 1000; q.vol += b.volume; }));
    return Object.keys(g).map((k) => g[k]).sort((a, b) => a.day - b.day);
  }
  VST.cwBulletin = { build: build, history: history, when: when, cap: cap };
})(typeof window !== 'undefined' ? window : globalThis);
