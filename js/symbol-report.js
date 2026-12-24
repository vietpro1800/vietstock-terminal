// Báo cáo mã 1 trang (nút "Báo cáo 1 trang" ở Tổng quan một mã) — hàm thuần (không DOM, không mạng), chạy được trong Node.
// build(d) gom số liệu đã có ở Tổng quan mã → điểm 4 nhóm + kết luận theo quy tắc cố định (không gọi mô hình AI); render(r) → HTML một tờ A4
// (kiểu ở css/symbol-report.css). Phần thiếu số liệu thì ghi "chưa có số liệu" và không tính vào điểm, không đoán.
//
// d = { symbol, name, exchange, industry, bars (nến ngày cũ → mới), index (nến VN-Index), quote: { price, chg, pct },
//   tech: kết quả VST.techReport.analyze, fund: ov.fundamentals(...), snow: VST.snowflake.score(...) | null, peers: { median, rank, count, sector } | null,
//   ind: { pe, pb } trung vị ngành | null, bands: { pe, pb: VST.peBands.compute(...) } , fg: { value, label, comps: [{ name, score }] } | null,
//   foreign: [{ time, net }] (đồng), risk: ov.risk(...), created (Unix giây) }
//
// Điểm từng nhóm 0–100, điểm chung = trung bình có trọng số WEIGHTS của các nhóm có số liệu:
//   Kỹ thuật 40%: trạng thái xu hướng (60%), động lượng MACD + RSI (20%), sức mạnh so VN-Index 60 phiên (20%).
//   Cơ bản 25%: tỷ lệ mục đạt của Bông tuyết (cần ≥ 8 mục có số liệu).
//   Định giá 20%: vị trí P/E, P/B so với trung bình ± σ của chính mã, và so trung vị ngành (rẻ hơn = điểm cao).
//   Dòng tiền 15%: khối ngoại ròng 20 phiên so GTGD, khối lượng phiên tăng trừ phiên giảm 20 phiên.
window.VST = window.VST || {};

(function () {
  const WEIGHTS = { tech: 0.4, fund: 0.25, value: 0.2, flow: 0.15 };
  const NAMES = { tech: 'Kỹ thuật', fund: 'Cơ bản', value: 'Định giá', flow: 'Dòng tiền' };
  const STATE = { up: 90, pullback: 65, recover: 65, side: 50, rebound: 38, down: 12 };
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const ok = (v) => v != null && isFinite(v);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d) => (ok(v) ? v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
  const sg = (v, d) => (ok(v) ? (v >= 0.5 * Math.pow(10, -d) ? '+' : v <= -0.5 * Math.pow(10, -d) ? '−' : '') + nf(Math.abs(v), d) : '–');
  const pc = (v, d) => (ok(v) ? sg(v * 100, d == null ? 1 : d) + '%' : '–');
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
  let DEC = 2; // số chữ số lẻ của giá; js/world-report.js đổi theo tài sản rồi trả lại 2
  const px = (v) => nf(v, DEC);
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  function money(v) {
    if (!ok(v)) return '–';
    const a = Math.abs(v) / 1e9;
    return a >= 1000 ? nf(a / 1000, a >= 100000 ? 0 : 1) + ' nghìn tỷ' : nf(a, a < 10 ? 1 : 0) + ' tỷ';
  }
  function avg(list) { const l = list.filter(ok); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; }
  // Cơ sở của mốc giá, gọn: 'Trần nền 10, 20 và 120 phiên (21/12)' → 'Đỉnh 120 phiên (21/12)'.
  function basis(s) { return s.split(';')[0].replace(/ — .*/, '').replace(/^(Trần|Đáy) nền (?:.*[ ,])?(\d+) phiên/, (m, a, b) => (a === 'Trần' ? 'Đỉnh ' : 'Đáy ') + b + ' phiên'); }
  function date(t, y) { const d = new Date((t + 7 * 3600) * 1000), p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + (y ? '/' + d.getUTCFullYear() : ''); }
  function ret(bars, k) { const n = bars.length; return n > k ? bars[n - 1].close / bars[n - 1 - k].close - 1 : null; }

  function scoreTech(d) {
    const t = d.tech;
    if (!t) return null;
    const st = STATE[t.state.id] != null ? STATE[t.state.id] : 50;
    const i = t.ind || {};
    let mo = 50;
    if (ok(i.hist)) mo += i.hist > 0 ? 25 : -25;
    if (ok(i.hist) && ok(i.histPrev)) mo += i.hist > i.histPrev ? 10 : -10;
    if (ok(t.rsi)) mo += t.rsi >= 75 || t.rsi <= 25 ? -10 : t.rsi >= 50 ? 10 : -5;
    const a = ret(d.bars, 60), b = d.index && d.index.length ? ret(d.index, 60) : null;
    const rel = ok(a) && ok(b) ? clamp(50 + (a - b) * 200) : null;
    return { score: Math.round(rel == null ? st * 0.75 + clamp(mo) * 0.25 : st * 0.6 + clamp(mo) * 0.2 + rel * 0.2), rel: ok(a) && ok(b) ? a - b : null };
  }
  function scoreFund(d) {
    const s = d.snow;
    return s && s.known >= 8 ? { score: Math.round(s.total / s.known * 100) } : null;
  }
  function scoreValue(d) {
    const out = [];
    ['pe', 'pb'].forEach(function (k) {
      const b = d.bands && d.bands[k];
      if (b && b.enough && ok(b.current) && b.sd > 0) out.push(clamp(50 - (b.current - b.mean) / b.sd * 25));
      const cur = d.fund && d.fund[k], m = d.ind && d.ind[k];
      if (cur > 0 && m > 0) out.push(clamp(50 + (1 - cur / m) * 80));
    });
    const s = avg(out);
    return s == null ? null : { score: Math.round(s) };
  }
  function scoreFlow(d) {
    const out = [], b = d.bars.slice(-21);
    let up = 0, dn = 0;
    for (let i = 1; i < b.length; i++) { if (b[i].close > b[i - 1].close) up += b[i].volume || 0; else if (b[i].close < b[i - 1].close) dn += b[i].volume || 0; }
    if (up + dn > 0) out.push(clamp(50 + (up - dn) / (up + dn) * 60));
    const f = (d.foreign || []).filter((x) => ok(x.net)).slice(-20);
    let net = null;
    if (f.length >= 5) {
      net = f.reduce((s, x) => s + x.net, 0);
      const val = d.bars.slice(-20).reduce((s, x) => s + (x.volume || 0) * x.close * 1000, 0);
      if (val > 0) out.push(clamp(50 + net / val * 400));
    }
    const s = avg(out);
    return s == null ? null : { score: Math.round(s), net: net, n: f.length, upShare: up + dn > 0 ? up / (up + dn) : null };
  }

  function grade(s) { return s >= 65 ? { id: 'pos', label: 'TÍCH CỰC' } : s >= 45 ? { id: 'neu', label: 'TRUNG LẬP' } : { id: 'neg', label: 'THẬN TRỌNG' }; }

  function build(d) {
    if (!d || !d.bars || d.bars.length < 60 || !d.tech) return null;
    const g = { tech: scoreTech(d), fund: scoreFund(d), value: scoreValue(d), flow: scoreFlow(d) };
    let w = 0, s = 0;
    Object.keys(WEIGHTS).forEach((k) => { if (g[k]) { w += WEIGHTS[k]; s += WEIGHTS[k] * g[k].score; } });
    const total = Math.round(s / w);
    let v = grade(total);
    // Kỹ thuật yếu thì không xếp Tích cực dù điểm chung cao.
    if (v.id === 'pos' && g.tech.score < 50) v = { id: 'neu', label: 'TRUNG LẬP', capped: true };
    const r = Object.assign({}, d, { groups: g, total: total, verdict: v, missing: Object.keys(WEIGHTS).filter((k) => !g[k]).map((k) => NAMES[k]) });
    r.perf = [['1 tuần', 5], ['1 tháng', 21], ['3 tháng', 63], ['6 tháng', 126], ['1 năm', 250]].map((p) => ({ label: p[0], sym: ret(d.bars, p[1]), ix: d.index && d.index.length ? ret(d.index, p[1]) : null }));
    r.text = texts(r);
    return r;
  }

  // 4 đoạn: kỹ thuật, cơ bản + định giá, dòng tiền + tâm lý, kết luận.
  function texts(r) {
    const t = r.tech, out = [];
    const ma = [['MA20', t.ma20], ['MA50', t.ma50], ['MA200', t.ma200]].filter((x) => ok(x[1]));
    const on = ma.filter((x) => t.close > x[1]).map((x) => x[0]), un = ma.filter((x) => t.close <= x[1]).map((x) => x[0]);
    const plain = ma.length === 3 && ((t.state.id === 'up' && !un.length) || (t.state.id === 'down' && !on.length)); // trạng thái đã nói đủ
    let a = r.symbol + ' đang trong trạng thái ' + t.state.label.toLowerCase() + ' (' + t.state.sub + ')';
    if (!plain) a += (on.length ? ', giá trên ' + on.join(', ') : '') + (un.length ? (on.length ? ' nhưng dưới ' : ', giá dưới ') + un.join(', ') : '');
    a += '.';
    a += ' RSI ' + nf(t.rsi, 0) + ' (' + t.rsiZone + ')' + (ok(t.ind.hist) ? ', MACD ' + (t.ind.hist > 0 ? 'trên' : 'dưới') + ' đường tín hiệu' : '') + '.';
    if (ok(r.groups.tech.rel)) a += ' 60 phiên qua mã ' + (r.groups.tech.rel >= 0 ? 'mạnh hơn' : 'yếu hơn') + ' VN-Index ' + nf(Math.abs(r.groups.tech.rel) * 100, 1) + ' điểm %.';
    if (r.rs) a += ' Hạng sức mạnh giá RS ' + r.rs.rs + ', mạnh hơn khoảng ' + r.rs.rs + '% số mã trên thị trường.';
    out.push({ head: 'Kỹ thuật', text: a });
    const b = [];
    if (r.snow && r.snow.known) {
      const ax = r.snow.axes.filter((x) => x.known >= 2);
      const best = ax.slice().sort((x, y) => y.score / y.known - x.score / x.known)[0], worst = ax.slice().sort((x, y) => x.score / x.known - y.score / y.known)[0];
      b.push('Bông tuyết đạt ' + r.snow.total + '/' + r.snow.known + ' mục có số liệu' + (best && worst && best !== worst ? ', mạnh nhất ở ' + lower(best.full) + ', yếu nhất ở ' + lower(worst.full) : '') + '.');
    }
    ['pe', 'pb'].forEach(function (k) {
      const n = k === 'pe' ? 'P/E' : 'P/B', x = r.bands && r.bands[k], cur = r.fund && r.fund[k], m = r.ind && r.ind[k];
      const now = x && x.enough && ok(x.current) ? x.current : cur;
      if (!ok(now)) return;
      let s = n + ' ' + nf(now, 1) + ' lần';
      const c = [];
      if (x && x.enough && x.sd > 0 && ok(x.current)) { const z = (x.current - x.mean) / x.sd; c.push((z > 1 ? 'cao hơn hẳn' : z > 0.25 ? 'cao hơn' : z < -1 ? 'thấp hơn hẳn' : z < -0.25 ? 'thấp hơn' : 'quanh') + ' trung bình 5 năm (' + nf(x.mean, 1) + ')'); }
      if (cur > 0 && m > 0) c.push((cur > m * 1.05 ? 'cao hơn' : cur < m * 0.95 ? 'thấp hơn' : 'ngang') + ' trung vị ngành (' + nf(m, 1) + ')');
      b.push(s + (c.length ? ', ' + c.join(', ') : '') + '.');
    });
    if (b.length) out.push({ head: 'Cơ bản và định giá', text: b.join(' ') });
    const c = [], f = r.groups.flow;
    if (f && ok(f.net)) c.push('Khối ngoại ' + (f.net >= 0 ? 'mua ròng ' : 'bán ròng ') + money(f.net) + ' đồng trong ' + f.n + ' phiên.');
    if (f && ok(f.upShare)) c.push('Khối lượng ở các phiên tăng chiếm ' + nf(f.upShare * 100, 0) + '% trong 20 phiên' + (f.upShare >= 0.6 ? ', lực mua áp đảo' : f.upShare <= 0.4 ? ', lực bán áp đảo' : '') + '.');
    if (r.fg && ok(r.fg.value)) c.push('Chỉ số Sợ hãi & Tham lam của mã ở ' + nf(r.fg.value, 0) + ' (' + r.fg.label.toLowerCase() + ').');
    if (c.length) out.push({ head: 'Dòng tiền và tâm lý', text: c.join(' ') });
    out.push({ head: 'Kết luận', text: conclusion(r, NAMES), main: true });
    return out;
  }
  function conclusion(r, names) {
    const t = r.tech, p = t.plan;
    const k = Object.keys(names).filter((x) => r.groups[x]), so = k.slice().sort((x, y) => r.groups[y].score - r.groups[x].score);
    let z = 'Điểm chung ' + r.total + '/100, xếp loại ' + r.verdict.label.toLowerCase() + (r.verdict.capped ? ' vì phần kỹ thuật còn yếu' : '') + '.';
    if (so.length > 1) z += ' Phần mạnh nhất là ' + names[so[0]].toLowerCase() + ' (' + r.groups[so[0]].score + '), phần yếu nhất là ' + names[so[so.length - 1]].toLowerCase() + ' (' + r.groups[so[so.length - 1]].score + ').';
    const res = t.kc1;
    if (r.verdict.id === 'neg') z += ' Ưu tiên đứng ngoài' + (res ? ', xem lại khi giá đóng cửa vượt ' + px(res.p) + (r.hasVol === false ? '' : ' với khối lượng cao hơn trung bình 20 phiên') : '') + '.';
    else z += (r.verdict.id === 'pos' ? ' Có thể canh mua khi giá lùi về ' : ' Chưa vội mua đuổi, vùng quan sát là ') + px(p.buyLo) + ' đến ' + px(p.buyHi) + ', cắt lỗ dưới ' + px(p.stop) + ', mục tiêu gần ' + px(p.t1) + '.' + (p.rrPull && p.rrPull < 1.5 ? ' Tỷ lệ lời/lỗ mới ' + nf(p.rrPull, 1) + ' lần nên chờ giá sát mép dưới của vùng.' : p.rrPull ? ' Tỷ lệ lời/lỗ ' + nf(p.rrPull, 1) + ' lần.' : '') + ' Đóng cửa dưới mức cắt lỗ thì nhận định này không còn đúng.';
    return z;
  }

  // ---------- Hình vẽ ----------
  function chart(r) {
    const c = r.tech.chart, bars = c.bars, n = bars.length, W = 640, H = 610, VH = 90, R = Math.max(52, 8 + 8 * px(Math.max.apply(null, bars.map((b) => b.high))).length); // cột giá đủ rộng cho giá nhiều chữ số
    const lines = [['m20', c.ma20], ['m50', c.ma50], ['m200', c.ma200]];
    let lo = Infinity, hi = -Infinity, vm = 1;
    bars.forEach((b) => { lo = Math.min(lo, b.low); hi = Math.max(hi, b.high); vm = Math.max(vm, b.volume || 0); });
    lines.forEach((l) => l[1].forEach((v) => { if (ok(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
    const pad = (hi - lo) * 0.05; lo -= pad; hi += pad;
    const pw = W - R, bw = pw / n, x = (i) => (i + 0.5) * bw, y = (v) => (hi - v) / (hi - lo) * (H - VH - 6) + 2;
    const f = (v) => v.toFixed(1);
    let s = '';
    for (let i = 0; i <= 6; i++) { const v = lo + (hi - lo) * (0.03 + i * 0.156); s += '<line class="g" x1="0" x2="' + pw + '" y1="' + f(y(v)) + '" y2="' + f(y(v)) + '"/><text x="' + (pw + 5) + '" y="' + f(y(v) + 3) + '">' + px(v) + '</text>'; }
    let mth = -1;
    bars.forEach(function (b, i) {
      const up = b.close >= b.open, k = up ? 'u' : 'd';
      const dt = new Date((b.time + 7 * 3600) * 1000), m = dt.getUTCMonth();
      if (m !== mth) { if (mth >= 0 && x(i) < pw - 24) s += '<line class="g" x1="' + f(x(i)) + '" x2="' + f(x(i)) + '" y1="0" y2="' + H + '"/><text class="m" x="' + f(x(i) + 2) + '" y="' + (H + 11) + '">T' + (m + 1) + '</text>'; mth = m; }
      s += '<path class="w' + k + '" d="M' + f(x(i)) + ' ' + f(y(b.high)) + 'V' + f(y(b.low)) + '"/><rect class="' + k + '" x="' + f(x(i) - bw * 0.35) + '" width="' + f(Math.max(0.6, bw * 0.7)) + '" y="' + f(Math.min(y(b.open), y(b.close))) + '" height="' + f(Math.max(0.7, Math.abs(y(b.open) - y(b.close)))) + '"/>';
      const vh = (b.volume || 0) / vm * VH;
      s += '<rect class="v' + k + '" x="' + f(x(i) - bw * 0.35) + '" width="' + f(Math.max(0.6, bw * 0.7)) + '" y="' + f(H - vh) + '" height="' + f(vh) + '"/>';
    });
    lines.forEach(function (l) {
      let d = '', pen = false;
      l[1].forEach((v, i) => { if (!ok(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + f(x(i)) + ' ' + f(y(v)); pen = true; });
      s += '<path class="ln ' + l[0] + '" d="' + d + '"/>';
    });
    const lv = (q, k, name) => { if (q && q.p > lo && q.p < hi) s += '<line class="lv ' + k + '" x1="0" x2="' + pw + '" y1="' + f(y(q.p)) + '" y2="' + f(y(q.p)) + '"/><text class="lt ' + k + '" x="4" y="' + f(y(q.p) + (k === 'r' ? -4 : 12)) + '">' + name + ' ' + px(q.p) + '</text>'; };
    lv(r.tech.kc1, 'r', 'Kháng cự'); lv(r.tech.supP && r.tech.supP[0], 's', 'Hỗ trợ');
    const cy = Math.max(8, Math.min(H - 4, y(r.tech.close)));
    s += '<rect class="tag" x="' + pw + '" y="' + f(cy - 7) + '" width="' + R + '" height="14"/><text class="tagt" x="' + (pw + 5) + '" y="' + f(cy + 3.5) + '">' + px(r.tech.close) + '</text>';
    return '<svg class="c" viewBox="0 0 ' + W + ' ' + (H + 14) + '" role="img" aria-label="Đồ thị giá ' + n + ' phiên của ' + esc(r.symbol) + '">' + s + '</svg>';
  }
  function gauge(v, size) {
    const a = Math.PI * (1 - v / 100), R = 40, p = (t, q) => (50 + q * Math.cos(t)).toFixed(1) + ' ' + (48 - q * Math.sin(t)).toFixed(1);
    const seg = [[0, 45, 'n'], [45, 65, 'm'], [65, 100, 'p']].map((z) => '<path class="ga ' + z[2] + '" d="M' + p(Math.PI * (1 - z[0] / 100), R) + 'A' + R + ' ' + R + ' 0 0 1 ' + p(Math.PI * (1 - z[1] / 100), R) + '"/>').join('');
    return '<svg class="gau" viewBox="0 0 100 56" width="' + size + '" aria-hidden="true">' + seg + '<path class="nd" d="M50 48L' + p(a, 32) + '"/><circle cx="50" cy="48" r="3.4"/></svg>';
  }
  // Thanh vị trí bội số trong dải TB ± 2σ của chính mã.
  function bandBar(name, b, ind) {
    if (!b || !b.enough || !ok(b.current) || !(b.sd > 0)) return '';
    const pos = (v) => Math.max(1, Math.min(99, 50 + (v - b.mean) / b.sd * 25));
    return '<div class="bb"><b>' + name + '</b><span class="bt"><i class="mid"></i>' + (ind > 0 ? '<i class="in" style="left:' + pos(ind).toFixed(1) + '%"></i>' : '') +
      '<i class="now" style="left:' + pos(b.current).toFixed(1) + '%"></i></span><span class="bv">' + nf(b.current, 1) + '</span><small>TB ' + nf(b.mean, 1) + (ind > 0 ? ' · ngành ' + nf(ind, 1) : '') + '</small></div>';
  }
  function foreignBars(list) {
    const f = (list || []).filter((x) => ok(x.net)).slice(-20);
    if (f.length < 3) return '<p class="na">Chưa có số liệu khối ngoại.</p>';
    const mx = Math.max.apply(null, f.map((x) => Math.abs(x.net)).concat([1])), w = 240 / f.length;
    return '<svg class="fb" viewBox="0 0 240 60" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="240" y1="30" y2="30"/>' + f.map((x, i) => {
      const h = Math.abs(x.net) / mx * 28;
      return '<rect class="' + (x.net >= 0 ? 'u' : 'd') + '" x="' + (i * w + w * 0.15).toFixed(1) + '" width="' + (w * 0.7).toFixed(1) + '" y="' + (x.net >= 0 ? 30 - h : 30).toFixed(1) + '" height="' + Math.max(0.5, h).toFixed(1) + '"/>';
    }).join('') + '</svg><p class="ax"><span>' + date(f[0].time) + '</span><span>' + date(f[f.length - 1].time) + '</span></p>';
  }

  // logo: địa chỉ tuyệt đối của biểu tượng web.
  function render(r, o) {
    o = o || {};
    const t = r.tech, f = r.fund || {}, p = t.plan, q = r.quote || {};
    const li = (a, b, c) => '<div><dt>' + a + '</dt><dd class="' + (c || '') + '">' + b + '</dd></div>';
    const w52 = t.win[250] || t.win[252];
    const score = (k) => { const g = r.groups[k]; return '<div class="sc"><span>' + NAMES[k] + '</span><i><b class="' + (g ? grade(g.score).id : '') + '" style="width:' + (g ? g.score : 0) + '%"></b></i><em>' + (g ? g.score : '–') + '</em></div>'; };
    const lvl = (l, name) => (l || []).filter((x) => !x.lim).slice(0, 3).map((x, i) => '<tr><td>' + name + ' ' + (i + 1) + '</td><td class="n">' + px(x.p) + '</td><td class="n ' + cls(x.d) + '">' + pc(x.d) + '</td><td class="ba">' + esc(basis(x.basis)) + '</td></tr>').join('');
    const i = t.ind || {};
    const sig = (name, v, good, txt) => '<tr><td>' + name + '</td><td class="n">' + v + '</td><td class="sig ' + (good == null ? '' : good ? 'up' : 'dn') + '">' + txt + '</td></tr>';
    const maS = (n, v) => (ok(v) ? sig(n, px(v), t.close > v, t.close > v ? 'Giá trên' : 'Giá dưới') : '');
    return '<article class="srp">' +
      '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Báo cáo mã một trang</span></div><div class="dt">Dữ liệu phiên ' + date(t.date, true) + '</div></header>' +
      '<section class="top"><div class="id"><h1>' + esc(r.symbol) + '</h1><p>' + esc([r.name, r.exchange, r.industry].filter(Boolean).join(' · ')) + '</p></div>' +
        '<div class="pr ' + cls(q.chg) + '"><b>' + px(q.price) + '</b><span>' + sg(q.chg, 2) + ' (' + pc(q.pct, 2) + ')</span></div>' +
        '<div class="vd ' + r.verdict.id + '">' + gauge(r.total, 92) + '<div><b>' + r.verdict.label + '</b><span>' + r.total + '/100 điểm</span></div></div></section>' +
      '<dl class="kv">' + li('Vốn hóa', money(f.mcap)) + li('P/E', nf(f.pe, 1)) + li('P/B', nf(f.pb, 1)) + li('EPS (đ)', ok(f.eps) ? nf(Math.round(f.eps), 0) : '–') + li('ROE', ok(f.roe) ? nf(f.roe * 100, 1) + '%' : '–') +
        li('Cổ tức', ok(f.dividendYield) ? nf(f.dividendYield * 100, 1) + '%' : '–') + li('GTGD TB 20', money(t.avgValue20)) + li('52 tuần', px(w52.lo) + ' – ' + px(w52.hi)) + '</dl>' +
      '<div class="cols"><div class="l">' +
        '<section class="bx"><h2>Đồ thị ' + t.chart.bars.length + ' phiên <small><i class="k m20"></i>MA20 <i class="k m50"></i>MA50 <i class="k m200"></i>MA200</small></h2>' + chart(r) + '</section>' +
        '<div class="two"><section class="bx"><h2>Chỉ báo</h2><table>' + maS('MA20', t.ma20) + maS('MA50', t.ma50) + maS('MA200', t.ma200) +
          sig('RSI 14', nf(t.rsi, 0), t.rsi >= 70 || t.rsi <= 30 ? null : t.rsi >= 50, esc(t.rsiZone.charAt(0).toUpperCase() + t.rsiZone.slice(1))) +
          (ok(i.hist) ? sig('MACD', nf(i.macd, 2), i.hist > 0, i.hist > 0 ? 'Trên tín hiệu' : 'Dưới tín hiệu') : '') +
          (ok(i.adx) ? sig('ADX 14', nf(i.adx, 0), i.adx < 20 ? null : i.pdi > i.mdi, i.adx < 20 ? 'Xu hướng yếu' : i.pdi > i.mdi ? 'Bên mua mạnh' : 'Bên bán mạnh') : '') +
          (r.rs ? sig('Sức mạnh RS', nf(r.rs.rs, 0), r.rs.rs >= 60 ? true : r.rs.rs < 40 ? false : null, r.rs.rs >= 80 ? 'Rất mạnh' : r.rs.rs >= 60 ? 'Mạnh' : r.rs.rs >= 40 ? 'Trung bình' : 'Yếu') : '') +
          (ok(t.volRatio) ? sig('KL / TB 20', nf(t.volRatio, 1) + ' lần', t.volRatio >= 1.2 ? t.chg1 >= 0 : null, t.volRatio >= 1.2 ? 'Sôi động' : t.volRatio <= 0.7 ? 'Trầm lắng' : 'Bình thường') : '') + '</table></section>' +
        '<section class="bx"><h2>Mốc giá</h2><table>' + lvl(t.res, 'Kháng cự') + lvl(t.sup, 'Hỗ trợ') + '</table>' +
          '<dl class="pl">' + li('Vùng mua', px(p.buyLo) + ' – ' + px(p.buyHi)) + li('Cắt lỗ', px(p.stop), 'dn') + li('Mục tiêu', px(p.t1) + ' – ' + px(p.t2), 'up') + '</dl></section></div>' +
      '</div><div class="r">' +
        '<section class="bx"><h2>Điểm từng phần</h2>' + Object.keys(WEIGHTS).map(score).join('') + '</section>' +
        '<section class="bx"><h2>Bông tuyết cơ bản' + (r.snow ? ' <small>' + r.snow.total + '/' + r.snow.known + ' mục đạt</small>' : '') + '</h2>' + (r.snow && r.snow.known && VST.snowflake ? '<div class="sf">' + VST.snowflake.svg(r.snow) + '</div>' : '<p class="na">Chưa có số liệu cơ bản.</p>') + '</section>' +
        '<section class="bx"><h2>Định giá so lịch sử 5 năm</h2>' + (bandBar('P/E', r.bands && r.bands.pe, r.ind && r.ind.pe) + bandBar('P/B', r.bands && r.bands.pb, r.ind && r.ind.pb) || '<p class="na">Chưa có lịch sử định giá.</p>') +
          '<p class="nt">Giữa thanh là trung bình 5 năm, hai đầu là ± 2 độ lệch chuẩn. Vạch xám là trung vị ngành.</p></section>' +
        '<section class="bx"><h2>Khối ngoại 20 phiên' + (r.groups.flow && ok(r.groups.flow.net) ? ' <small class="' + cls(r.groups.flow.net) + '">' + (r.groups.flow.net > 0 ? '+' : '−') + money(r.groups.flow.net) + '</small>' : '') + '</h2>' + foreignBars(r.foreign) + '</section>' +
        '<section class="bx"><h2>Sợ hãi &amp; Tham lam' + (r.fg && ok(r.fg.value) ? ' <small>' + nf(r.fg.value, 0) + ' · ' + esc(r.fg.label) + '</small>' : '') + '</h2>' + (r.fg && ok(r.fg.value) ? '<div class="fg"><i style="left:' + r.fg.value + '%"></i></div>' : '<p class="na">Chưa đủ lịch sử giá.</p>') + '</section>' +
        '<section class="bx"><h2>Hiệu suất</h2><table class="pf"><tr><th></th>' + r.perf.map((x) => '<th>' + x.label + '</th>').join('') + '</tr><tr><td>' + esc(r.symbol) + '</td>' + r.perf.map((x) => '<td class="' + cls(x.sym) + '">' + pc(x.sym) + '</td>').join('') +
          '</tr><tr><td>VN-Index</td>' + r.perf.map((x) => '<td class="' + cls(x.ix) + '">' + pc(x.ix) + '</td>').join('') + '</tr></table></section>' +
      '</div></div>' +
      '<section class="tx">' + r.text.map((x) => '<div class="' + (x.main ? 'main ' + r.verdict.id : '') + '"><h2>' + x.head + '</h2><p>' + esc(x.text) + '</p></div>').join('') + '</section>' +
      '<footer>Tạo tự động ngày ' + date(r.created || t.created, true) + ' theo quy tắc cố định: kỹ thuật 40%, cơ bản 25%, định giá 20%, dòng tiền 15%' + (r.missing.length ? '; phần ' + r.missing.join(', ').toLowerCase() + ' chưa có số liệu nên không tính' : '') + '. Giá theo nghìn đồng. Chỉ để tham khảo, không phải lời khuyên mua bán.</footer></article>';
  }

  VST.symbolReport = { build: build, render: render, WEIGHTS: WEIGHTS, grade: grade, scoreTech: scoreTech,
    _: { basis: basis, chart: chart, gauge: gauge, conclusion: conclusion, ret: ret, nf: nf, sg: sg, pc: pc, px: (v) => px(v), cls: cls, esc: esc, ok: ok, clamp: clamp, avg: avg, date: date, dec: (n) => { DEC = n; } } };
})();
