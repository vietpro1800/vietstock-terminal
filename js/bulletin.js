// Bản tin thị trường tự động (thẻ ở Tổng quan thị trường) — hàm thuần (không DOM, không mạng), chạy được trong Node.
// Câu chữ sinh từ số liệu theo quy tắc cố định (không gọi mô hình AI). Đoạn nào thiếu số liệu thì bỏ, không đoán.
//
// build(d) với d = {
//   date: 'YYYY-MM-DD', live: true khi phiên đang diễn ra,
//   indices: [{ name, price, chg, pct (tỷ lệ), high, low }] (VN-Index đứng đầu),
//   bars: nến ngày VN-Index cũ → mới (gồm phiên đang xem) cho phần kỹ thuật,
//   breadth: ov.breadthBy(rows), value: { today, prev, avg20 } (đồng, khớp lệnh 3 sàn; thiếu → null),
//   impact: { up: [{ symbol, points }], down: [...] }, sectors: [{ sector, pct (%), value }] (VST.flow.sectorAgg),
//   foreign: { net, buy, sell, top: { buy: [{ symbol, net }], sell: [...] } } (đồng),
//   movers: { up: [{ symbol, pct }], down: [...] } (mã thanh khoản tốt tăng / giảm mạnh nhất),
//   fg: { value, label } | null, mcc: số | null, ma50: % | null }
// → { title, headline, blocks: [{ id, head, text }], levels: { support, resist } }. toText(b, mode) → chữ thuần để sao chép (không có ký hiệu định dạng).
window.VST = window.VST || {};

(function () {
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pts = (v) => nf(Math.abs(v), 2);
  const pc = (r, d) => (Math.abs(r) * 100 < 0.5 * Math.pow(10, -(d == null ? 2 : d)) ? '' : r > 0 ? '+' : '−') + nf(Math.abs(r) * 100, d == null ? 2 : d) + '%';
  const dm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7);
  const dmy = (k) => dm(k) + '/' + k.slice(0, 4);
  function ty(v) {
    const a = Math.abs(v) / 1e9;
    return nf(a, a < 10 ? 1 : 0) + ' tỷ đồng';
  }
  function join(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1]; }

  // Từ chỉ mức thay đổi của chỉ số (theo %).
  function move(p) {
    const a = Math.abs(p) * 100;
    if (a < 0.05) return 'gần như đi ngang';
    const w = p > 0 ? 'tăng' : 'giảm';
    return a < 0.3 ? w + ' nhẹ' : a >= 1.5 ? w + ' mạnh' : w;
  }

  function sma(c, k, back) {
    const e = c.length - (back || 0);
    if (e < k) return null;
    let s = 0;
    for (let i = e - k; i < e; i++) s += c[i];
    return s / k;
  }
  function rsi(c, k) {
    if (c.length <= k) return null;
    let g = 0, l = 0;
    for (let i = 1; i <= k; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
    g /= k; l /= k;
    for (let i = k + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (k - 1) + Math.max(d, 0)) / k; l = (l * (k - 1) + Math.max(-d, 0)) / k; }
    return l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }

  // Phần kỹ thuật từ nến ngày VN-Index: MA, RSI, chuỗi phiên, vùng hỗ trợ / cản gần nhất (đỉnh / đáy xoay 3 phiên hai bên, MA20, MA50).
  function technical(bars) {
    if (!bars || bars.length < 25) return null;
    const c = bars.map((b) => b.close), n = c.length, p = c[n - 1];
    const ma20 = sma(c, 20), ma50 = sma(c, 50), ma200 = sma(c, 200);
    let streak = 0;
    for (let i = n - 1; i > 0; i--) { const s = Math.sign(c[i] - c[i - 1]); if (!s || (streak && s !== Math.sign(streak))) break; streak += s; }
    const lv = [];
    for (let i = Math.max(3, n - 120); i < n - 3; i++) {
      const w = bars.slice(i - 3, i + 4);
      if (bars[i].high >= Math.max.apply(null, w.map((b) => b.high))) lv.push(bars[i].high);
      if (bars[i].low <= Math.min.apply(null, w.map((b) => b.low))) lv.push(bars[i].low);
    }
    [ma20, ma50].forEach((m) => { if (m) lv.push(m); });
    const gap = p * 0.003;
    const sup = lv.filter((x) => x < p - gap).sort((a, b) => b - a)[0] || null;
    const res = lv.filter((x) => x > p + gap).sort((a, b) => a - b)[0] || null;
    const hi = Math.max.apply(null, bars.slice(-250).map((b) => b.high));
    return { price: p, ma20: ma20, ma50: ma50, ma200: ma200, rsi: rsi(c, 14), streak: streak, support: sup, resist: res, high: hi, sessions: Math.min(250, n) };
  }

  function indexBlock(d) {
    const v = d.indices[0];
    let s = (d.live ? 'Tính đến thời điểm hiện tại, ' : 'Kết phiên ' + dm(d.date) + ', ') + v.name + ' ' + move(v.pct);
    if (Math.abs(v.pct) >= 0.0005) s += ' ' + pts(v.chg) + ' điểm (' + pc(v.pct) + '), ' + (v.chg > 0 ? 'lên ' : 'xuống ') + nf(v.price, 2) + ' điểm';
    else s += ' ở ' + nf(v.price, 2) + ' điểm (' + pc(v.pct) + ')';
    s += '.';
    if (v.high > v.low && v.low > 0) {
      const pos = (v.price - v.low) / (v.high - v.low), amp = (v.high - v.low) / v.low;
      s += ' Chỉ số dao động trong khoảng ' + nf(v.low, 2) + ' đến ' + nf(v.high, 2) + ' điểm' +
        (amp >= 0.004 ? (pos >= 0.8 ? (d.live ? ', đang ở sát mức cao nhất phiên' : ', đóng cửa gần mức cao nhất phiên') : pos <= 0.2 ? (d.live ? ', đang ở sát mức thấp nhất phiên' : ', đóng cửa gần mức thấp nhất phiên') : '') : '') + '.';
    }
    const rest = d.indices.slice(1).filter((x) => x && x.price > 0 && x.pct != null);
    // Đã có chữ "tăng / giảm" thì % không kèm dấu (tránh "giảm −0,34%", "tăng +1,83%").
    if (rest.length) s += ' ' + join(rest.map((x) => x.name + ' ' + move(x.pct) + ' ' + (Math.abs(x.pct) >= 0.0005 ? pc(x.pct).replace(/^[+−]/, '') + ' ' : '') + (Math.abs(x.pct) >= 0.0005 ? (x.chg > 0 ? 'lên ' : 'xuống ') : 'ở ') + nf(x.price, 2))) + ' điểm.';
    return s;
  }

  function breadthBlock(d) {
    const b = d.breadth;
    if (!b) return '';
    const t = ['hose', 'hnx', 'upcom'].reduce((a, k) => { const x = b[k]; ['up', 'down', 'flat', 'ceil', 'floor'].forEach((f) => { a[f] += x ? x[f] : 0; }); return a; }, { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 });
    if (!(t.up + t.down)) return '';
    const r = t.up / Math.max(1, t.down);
    const who = r >= 2 ? 'nghiêng hẳn về bên mua' : r >= 1.2 ? 'nghiêng về bên mua' : r > 0.83 ? 'khá cân bằng' : r > 0.5 ? 'nghiêng về bên bán' : 'nghiêng hẳn về bên bán';
    let s = 'Độ rộng ' + who + ' với ' + nf(t.up, 0) + ' mã tăng (' + nf(t.ceil, 0) + ' mã trần), ' + nf(t.down, 0) + ' mã giảm (' + nf(t.floor, 0) + ' mã sàn) và ' + nf(t.flat, 0) + ' mã đứng giá trên toàn thị trường.';
    const up = d.indices[0].pct;
    if (up > 0.001 && r < 0.83) s += ' Chỉ số tăng trong khi số mã giảm nhiều hơn, đà tăng dựa vào nhóm vốn hóa lớn.';
    else if (up < -0.001 && r > 1.2) s += ' Chỉ số giảm nhưng số mã tăng vẫn nhiều hơn, áp lực chủ yếu đến từ nhóm vốn hóa lớn.';
    return s;
  }

  function valueBlock(d) {
    const v = d.value;
    if (!v || !(v.today > 0)) return '';
    let s = 'Giá trị khớp lệnh toàn thị trường ' + (d.live ? 'đến lúc này đạt khoảng ' : 'đạt ') + ty(v.today);
    if (d.live) return s + '.';
    const cmp = (x, name) => {
      const k = v.today / x - 1;
      return Math.abs(k) < 0.02 ? 'tương đương ' + name : (k > 0 ? 'cao hơn ' : 'thấp hơn ') + nf(Math.abs(k) * 100, 0) + '% so với ' + name;
    };
    const a = [];
    if (v.prev > 0) a.push(cmp(v.prev, 'phiên trước'));
    if (v.avg20 > 0) a.push(cmp(v.avg20, 'trung bình 20 phiên'));
    if (a.length) s += ', ' + join(a);
    s += '.';
    const p = d.indices[0].pct, k = v.avg20 > 0 ? v.today / v.avg20 : v.prev > 0 ? v.today / v.prev : null;
    if (k != null) {
      if (p > 0.003 && k >= 1.15) s += ' Dòng tiền ủng hộ nhịp tăng.';
      else if (p > 0.003 && k <= 0.85) s += ' Thanh khoản thấp cho thấy bên mua chưa thật sự quyết liệt.';
      else if (p < -0.003 && k >= 1.15) s += ' Thanh khoản tăng ở phiên giảm cho thấy áp lực bán chủ động.';
      else if (p < -0.003 && k <= 0.85) s += ' Bên bán không quá mạnh khi thanh khoản thấp.';
    }
    return s;
  }

  function impactBlock(d) {
    const im = d.impact;
    if (!im || !(im.up.length || im.down.length)) return '';
    const f = (a) => join(a.slice(0, 4).map((x) => x.symbol + ' (' + (x.points > 0 ? '+' : '−') + nf(Math.abs(x.points), 2) + ')'));
    const s = [];
    if (im.up.length) s.push('Nhóm nâng đỡ VN-Index nhiều nhất gồm ' + f(im.up) + ' điểm');
    if (im.down.length) s.push((s.length ? 'chiều ngược lại, ' : 'Lực cản lớn nhất đến từ ') + f(im.down) + (s.length ? ' điểm lấy đi nhiều điểm nhất' : ' điểm'));
    return s.join('; ') + '.';
  }

  function sectorBlock(d) {
    const l = (d.sectors || []).filter((x) => x.pct != null && x.value > 0);
    const tot = l.reduce((a, x) => a + x.value, 0);
    const big = l.filter((x) => x.value >= tot * 0.005).sort((a, b) => b.pct - a.pct);
    if (big.length < 4) return '';
    const f = (x) => x.sector + ' (' + pc(x.pct / 100) + ')';
    const up = big.filter((x) => x.pct > 0.05).slice(0, 3), dn = big.filter((x) => x.pct < -0.05).slice(-3).reverse();
    const s = [];
    if (up.length) s.push('Các ngành tăng tốt nhất là ' + join(up.map(f)));
    if (dn.length) s.push((s.length ? 'các ngành giảm sâu nhất là ' : 'Các ngành giảm sâu nhất là ') + join(dn.map(f)));
    const v = l.slice().sort((a, b) => b.value - a.value).slice(0, 2);
    return (s.length ? s.join('; ') + '. ' : '') + 'Dòng tiền tập trung ở ' + join(v.map((x) => x.sector + ' (' + nf(x.value / tot * 100, 0) + '% thanh khoản)')) + '.';
  }

  function moversBlock(d) {
    const m = d.movers;
    if (!m) return '';
    const f = (a) => join(a.slice(0, 5).map((x) => x.symbol + ' (' + pc(x.pct, 1) + ')'));
    const s = [];
    if (m.up && m.up.length) s.push('Trong nhóm thanh khoản cao, tăng mạnh có ' + f(m.up));
    if (m.down && m.down.length) s.push((s.length ? 'giảm mạnh có ' : 'Trong nhóm thanh khoản cao, giảm mạnh có ') + f(m.down));
    return s.length ? s.join('; ') + '.' : '';
  }

  function foreignBlock(d) {
    const f = d.foreign;
    if (!f || f.net == null || !(f.buy > 0 || f.sell > 0)) return '';
    const g = (a) => join(a.slice(0, 3).map((x) => x.symbol + ' (' + ty(x.net) + ')'));
    let s = 'Khối ngoại ' + (Math.abs(f.net) < 1e10 ? 'giao dịch cân bằng' : (f.net > 0 ? 'mua ròng ' : 'bán ròng ') + ty(f.net)) + (d.live ? ' (tạm tính)' : '') + ' trên toàn thị trường';
    if (f.streak && Math.abs(f.streak) >= 3 && Math.sign(f.streak) === Math.sign(f.net)) s += ', phiên thứ ' + Math.abs(f.streak) + ' liên tiếp ' + (f.net > 0 ? 'mua ròng' : 'bán ròng');
    s += '.';
    const t = f.top;
    if (t && t.buy.length) s += ' Mua ròng nhiều nhất: ' + g(t.buy) + '.';
    if (t && t.sell.length) s += ' Bán ròng nhiều nhất: ' + g(t.sell) + '.';
    return s;
  }

  function techBlock(d, t) {
    if (!t) return '';
    const above = [], below = [];
    [['MA20', t.ma20], ['MA50', t.ma50], ['MA200', t.ma200]].forEach((x) => { if (x[1]) (t.price > x[1] ? above : below).push(x[0]); });
    let s = 'Về kỹ thuật, VN-Index ' + (!below.length ? 'nằm trên cả ' + join(above) + ', xu hướng tăng còn nguyên' : !above.length ? 'nằm dưới cả ' + join(below) + ', xu hướng còn yếu' :
      'nằm trên ' + join(above) + ' nhưng dưới ' + join(below)) + '.';
    if (Math.abs(t.streak) >= 3) s += ' Đây là phiên ' + (t.streak > 0 ? 'tăng' : 'giảm') + ' thứ ' + Math.abs(t.streak) + ' liên tiếp.';
    if (t.rsi != null) s += ' RSI 14 ở ' + nf(t.rsi, 0) + (t.rsi >= 70 ? ', vùng quá mua' : t.rsi <= 30 ? ', vùng quá bán' : '') + '.';
    const l = [];
    if (t.support) l.push('hỗ trợ gần quanh ' + nf(t.support, 0) + ' điểm');
    if (t.resist) l.push('vùng cản gần quanh ' + nf(t.resist, 0) + ' điểm');
    if (l.length) { const x = join(l); s += ' ' + x.charAt(0).toUpperCase() + x.slice(1) + '.'; }
    if (!t.resist && t.price >= t.high * 0.995) s += ' Chỉ số đang ở vùng cao nhất ' + t.sessions + ' phiên.';
    return s;
  }

  function moodBlock(d) {
    const s = [];
    if (d.health) s.push('Nhiệt kế thị trường ở ' + d.health.score + ' trên 100 (' + d.health.label.toLowerCase() + ')');
    if (d.fg && d.fg.value != null) s.push('chỉ số Sợ hãi & Tham lam ở ' + nf(d.fg.value, 0) + ' điểm (' + d.fg.label.toLowerCase() + ')');
    if (d.ma50 != null) s.push(nf(d.ma50, 0) + '% số mã nằm trên MA50');
    if (d.mcc != null) s.push('dao động McClellan ' + (d.mcc >= 0 ? 'dương' : 'âm') + ' (' + (d.mcc > 0 ? '+' : d.mcc < 0 ? '−' : '') + nf(Math.abs(d.mcc), 0) + ')');
    if (!s.length) return '';
    const x = join(s);
    return x.charAt(0).toUpperCase() + x.slice(1) + '.';
  }

  // Câu mở đầu ngắn gọn.
  function headline(d) {
    const v = d.indices[0], b = d.breadth, k = d.value && d.value.avg20 > 0 && !d.live ? d.value.today / d.value.avg20 : null;
    let s = v.name + ' ' + move(v.pct) + (Math.abs(v.pct) >= 0.0005 ? ' ' + pts(v.chg) + ' điểm' : '');
    const bits = [];
    if (b) {
      const u = b.hose.up + b.hnx.up + b.upcom.up, n = b.hose.down + b.hnx.down + b.upcom.down;
      if (u + n) bits.push(u > n * 1.5 ? 'sắc xanh lan rộng' : n > u * 1.5 ? 'sắc đỏ chiếm ưu thế' : 'thị trường phân hóa');
    }
    if (k != null) bits.push(k >= 1.15 ? 'thanh khoản tăng' : k <= 0.85 ? 'thanh khoản thấp' : 'thanh khoản quanh mức trung bình');
    if (d.foreign && d.foreign.net != null && Math.abs(d.foreign.net) >= 1e10) bits.push('khối ngoại ' + (d.foreign.net > 0 ? 'mua ròng' : 'bán ròng'));
    return s + (bits.length ? ', ' + bits.join(', ') : '');
  }

  function build(d) {
    if (!d || !d.indices || !d.indices[0] || !(d.indices[0].price > 0) || d.indices[0].pct == null) return null;
    const t = technical(d.bars);
    const blocks = [
      ['index', 'Diễn biến chỉ số', indexBlock(d)],
      ['breadth', 'Độ rộng và thanh khoản', [breadthBlock(d), valueBlock(d)].filter(Boolean).join(' ')],
      ['impact', 'Mã dẫn dắt', [impactBlock(d), moversBlock(d)].filter(Boolean).join(' ')],
      ['sector', 'Nhóm ngành', sectorBlock(d)],
      ['foreign', 'Khối ngoại', foreignBlock(d)],
      ['tech', 'Góc nhìn kỹ thuật', techBlock(d, t)],
      ['mood', 'Tâm lý thị trường', moodBlock(d)],
    ].filter((x) => x[2]).map((x) => ({ id: x[0], head: x[1], text: x[2] }));
    return { date: d.date, live: !!d.live, title: 'Bản tin thị trường ' + (d.live ? 'trong phiên ' : 'phiên ') + dmy(d.date), headline: headline(d), blocks: blocks,
      levels: t ? { support: t.support, resist: t.resist } : null };
  }

  // mode: 'full' (tiêu đề từng mục + đoạn văn) | 'para' (2 đoạn liền mạch) | 'list' (gạch đầu dòng ngắn).
  function toText(b, mode) {
    if (!b) return '';
    const g = (ids) => b.blocks.filter((x) => ids.indexOf(x.id) >= 0).map((x) => x.text).join(' ');
    if (mode === 'para' && b.paras) return [b.title].concat(b.paras.map(g)).filter(Boolean).join('\n\n'); // bản tin trước phiên
    if (mode === 'para' && b.week) return [b.title, g(['index', 'breadth', 'sector', 'foreign']), g(['tech', 'plan'])].filter(Boolean).join('\n\n'); // đánh giá tuần + chiến lược
    if (mode === 'para') return [b.title, g(['index', 'breadth', 'impact']), g(['sector', 'foreign']), g(['tech', 'mood'])].filter(Boolean).join('\n\n');
    if (mode === 'list') {
      return b.title + '\n' + b.headline + '.\n\n' + b.blocks.map((x) => '- ' + x.head + ': ' + x.text.split(/(?<=\.)\s+(?=[A-ZĐÀ-Ỹ])/)[0]).join('\n');
    }
    return b.title + '\n' + b.headline + '.\n\n' + b.blocks.map((x) => x.head + '\n' + x.text).join('\n\n');
  }

  VST.bulletin = { build: build, toText: toText, technical: technical, move: move };
})();
