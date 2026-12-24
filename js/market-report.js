// Báo cáo thị trường 1 trang A4 (nút "Báo cáo thị trường" ở thẻ Bản tin, Tổng quan) — hàm thuần, chạy được trong Node. Gộp số liệu các thẻ đã tải, phần nào thiếu thì bỏ.
// build(d) với d = { bul: dữ liệu của VST.bulletin.build, health: VST.marketHealth.build | null, timing: VST.marketTiming.run | null, rs: VST.rsRating.build | null, created } → r | null.
// render(r, { logo }) → HTML dùng css/symbol-report.css (lớp thêm mr-).
window.VST = window.VST || {};

(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const sg = (v, d) => (v == null || !isFinite(v) ? '–' : (Math.abs(v) < 0.5 * Math.pow(10, -d) ? '' : v > 0 ? '+' : '−') + nf(Math.abs(v), d));
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : 'rf');
  const dmy = (k) => k.slice(8, 10) + '/' + k.slice(5, 7) + '/' + k.slice(0, 4);
  const key = (t) => new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10);
  const N = 120;

  function build(d) {
    const b = d && d.bul && VST.bulletin.build(d.bul);
    if (!b) return null;
    const r = Object.assign({}, d, { b: b, date: Date.parse(d.bul.date + 'T00:00:00Z') / 1000 });
    r.rsTop = d.rs ? VST.rsRating.pick(d.rs, { view: 'top', min: d.rs.rows.some((x) => x.value > 0) ? 5e9 : 0, max: 8 }) : [];
    r.rsSec = d.rs ? d.rs.sectors.slice(0, 4) : [];
    return r;
  }

  // Đồ thị đường VN-Index 120 phiên + MA20 / MA50, nền theo nhịp thị trường, cột khối lượng.
  function chart(r) {
    const all = r.bul.bars, bars = all.slice(-N), n = bars.length, W = 640, H = 470, VH = 72, R = 56, pw = W - R, bw = pw / n;
    const st = {};
    ((r.timing && r.timing.days) || []).forEach((x) => { st[key(x.time)] = x; });
    const sma = (k) => bars.map((b, i) => { const e = all.length - n + i + 1; if (e < k) return null; let s = 0; for (let j = e - k; j < e; j++) s += all[j].close; return s / k; });
    const a = sma(20), c = sma(50);
    let lo = Infinity, hi = -Infinity, vm = 1;
    bars.forEach((b, i) => { [b.close, a[i], c[i]].forEach((v) => { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); vm = Math.max(vm, b.volume || 0); });
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const f = (v) => v.toFixed(1), x = (i) => (i + 0.5) * bw, y = (v) => (hi - v) / (hi - lo) * (H - VH - 6) + 2;
    let s = '', from = 0;
    const state = (i) => { const q = st[key(bars[i].time)]; return q ? q.state : ''; };
    for (let i = 1; i <= n; i++) if (i === n || state(i) !== state(from)) { if (state(from)) s += '<rect class="mr-bg ' + state(from) + '" x="' + f(from * bw) + '" y="0" width="' + f((i - from) * bw) + '" height="' + H + '"/>'; from = i; }
    for (let i = 0; i < 5; i++) { const v = lo + (hi - lo) * (0.05 + i * 0.225); s += '<line class="g" x1="0" x2="' + pw + '" y1="' + f(y(v)) + '" y2="' + f(y(v)) + '"/><text x="' + (pw + 5) + '" y="' + f(y(v) + 4) + '">' + nf(v, 0) + '</text>'; }
    bars.forEach((b, i) => { const h = (b.volume || 0) / vm * VH, up = i ? b.close >= bars[i - 1].close : true; s += '<rect class="' + (up ? 'vu' : 'vd') + '" x="' + f(x(i) - bw * 0.36) + '" width="' + f(bw * 0.72) + '" y="' + f(H - h) + '" height="' + f(h) + '"/>'; });
    const path = (l) => { let p = '', on = false; l.forEach((v, i) => { if (v == null) { on = false; return; } p += (on ? 'L' : 'M') + f(x(i)) + ' ' + f(y(v)); on = true; }); return p; };
    s += '<path class="ln m20" d="' + path(a) + '"/><path class="ln m50" d="' + path(c) + '"/><path class="ln mr-ix" d="' + path(bars.map((b) => b.close)) + '"/>';
    return '<svg class="c" viewBox="0 0 ' + W + ' ' + (H + 2) + '" role="img" aria-label="VN-Index ' + n + ' phiên">' + s + '</svg>';
  }

  function bars(rows, fmt) {
    const mx = Math.max.apply(null, rows.map((x) => Math.abs(x[1])).concat([1e-9]));
    return '<div class="mr-bars">' + rows.map((x) => '<span>' + esc(x[0]) + '</span><i><b class="' + cls(x[1]) + '" style="width:' + (Math.abs(x[1]) / mx * 100).toFixed(1) + '%"></b></i><em class="' + cls(x[1]) + '">' + fmt(x[1]) + '</em>').join('') + '</div>';
  }

  function render(r, o) {
    o = o || {};
    const d = r.bul, h = r.health, z = h && h.zone, box = (t, body, extra) => '<section class="bx"><h2>' + t + (extra ? ' <small>' + extra + '</small>' : '') + '</h2>' + body + '</section>';
    const br = d.breadth, t = br ? ['hose', 'hnx', 'upcom'].reduce((a, k) => { ['up', 'down', 'flat', 'ceil', 'floor'].forEach((f) => { a[f] += br[k] ? br[k][f] : 0; }); return a; }, { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 }) : null;
    const sec = (d.sectors || []).filter((s) => s.pct != null && s.value > 0).sort((a, b) => b.pct - a.pct), secs = sec.length > 8 ? sec.slice(0, 4).concat(sec.slice(-4)) : sec;
    const im = d.impact, fo = d.foreign, top = fo && fo.top, tm = r.timing && r.timing.days[r.timing.days.length - 1];
    const cl = { hot: 'pos', warm: 'pos', cool: 'neu', cold: 'neg' };
    const fl = (l) => l.slice(0, 5).map((x) => esc(x.symbol) + ' ' + sg(x.net / 1e9, 0)).join(', ');
    const tx = r.b.blocks.filter((x) => ['index', 'breadth', 'tech'].indexOf(x.id) >= 0);
    return '<article class="srp mr">' +
      '<header class="hd"><div class="br">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>ThảoChi Stock</b><span>Báo cáo thị trường</span></div><div class="dt">' + (d.live ? 'Tạm tính trong phiên ' : 'Phiên ') + dmy(d.date) + '</div></header>' +
      '<section class="mr-ixs">' + d.indices.slice(0, 4).map((v) => '<div class="' + cls(v.chg) + '"><span>' + esc(v.name) + '</span><b>' + nf(v.price, 2) + '</b><em>' + sg(v.chg, 2) + ' (' + sg(v.pct * 100, 2) + '%)</em></div>').join('') + '</section>' +
      '<section class="tx"><div class="main ' + (z ? cl[z.id] : '') + '"><h2>' + esc(r.b.headline) + '</h2><p>' + (z ? 'Nhiệt kế thị trường ' + h.last.score + '/100, ' + z.label.toLowerCase() + '. Tỷ trọng cổ phiếu tham khảo ' + z.alloc + '. ' + z.advice + ' ' : '') +
        (tm ? VST.marketTiming.STATE[tm.state] + ' với ' + tm.dist + ' ngày phân phối trong 25 phiên.' : '') + '</p></div></section>' +
      '<div class="cols"><div class="l">' +
        box('VN-Index ' + Math.min(N, d.bars.length) + ' phiên', chart(r), '<i class="k m20"></i>MA20 <i class="k m50"></i>MA50') +
        (t && t.up + t.down ? box('Độ rộng thị trường', '<div class="mr-br"><i class="ce" style="flex:' + t.ceil + '"></i><i class="u" style="flex:' + (t.up - t.ceil) + '"></i><i class="f" style="flex:' + t.flat + '"></i><i class="d" style="flex:' + (t.down - t.floor) + '"></i><i class="fl" style="flex:' + t.floor + '"></i></div>' +
          '<p class="mr-brt"><span class="up">' + nf(t.up) + ' tăng (' + t.ceil + ' trần)</span><span class="rf">' + nf(t.flat) + ' đứng giá</span><span class="dn">' + nf(t.down) + ' giảm (' + t.floor + ' sàn)</span></p>',
          d.value && d.value.today > 0 ? 'Khớp lệnh ' + nf(d.value.today / 1e9) + ' tỷ' + (!d.live && d.value.avg20 > 0 ? ', bằng ' + nf(d.value.today / d.value.avg20 * 100) + '% TB 20 phiên' : '') : '') : '') +
        (secs.length ? box('Ngành tăng và giảm mạnh', bars(secs.map((x) => [x.sector, x.pct]), (v) => sg(v, 2) + '%')) : '') +
      '</div><div class="r">' +
        (h ? box('Nhiệt kế từng phần', VST.marketHealth.PARTS.map((p) => { const s = h.last.parts[p[0]]; return '<div class="sc mr-sc"><span>' + p[1] + '</span><i><b class="' + (s == null ? '' : cl[VST.marketHealth.zone(s).id]) + '" style="width:' + (s == null ? 0 : s.toFixed(0)) + '%"></b></i><em>' + (s == null ? '–' : nf(s)) + '</em></div>'; }).join('')) : '') +
        (im && im.up.length + im.down.length ? box('Tác động VN-Index', bars(im.up.slice(0, 5).concat(im.down.slice(0, 4)).map((x) => [x.symbol, x.points]), (v) => sg(v, 2)), 'điểm') : '') +
        (fo && fo.net != null ? box('Khối ngoại', top && top.buy.length + top.sell.length ? (top.buy.length ? '<p class="up">Mua: ' + fl(top.buy) + '</p>' : '') + (top.sell.length ? '<p class="dn">Bán: ' + fl(top.sell) + '</p>' : '') + '<p class="nt">Đơn vị tỷ đồng.</p>' : '<p class="na">Chưa có danh sách mã.</p>', '<span class="' + cls(fo.net) + '">' + (fo.net > 0 ? 'mua ròng ' : 'bán ròng ') + nf(Math.abs(fo.net) / 1e9) + ' tỷ</span>') : '') +
        (r.rsTop.length ? box('Mã khỏe nhất theo RS', '<table>' + r.rsTop.map((x) => '<tr><td><b>' + esc(x.symbol) + '</b></td><td class="n">' + x.rs + '</td><td class="n ' + cls(x.r21) + '">' + sg(x.r21 == null ? null : x.r21 * 100, 1) + '%</td><td class="ba">' + esc(x.sector) + '</td></tr>').join('') + '</table>', 'RS, % 1 tháng') : '') +
      '</div></div>' +
      '<section class="tx">' + tx.map((x) => '<div><h2>' + esc(x.head) + '</h2><p>' + esc(x.text) + '</p></div>').join('') + '</section>' +
      '<footer>Tạo tự động ngày ' + dmy(key(r.created || r.date)) + ' theo quy tắc cố định từ số liệu trên ThảoChi Stock.' + (r.rsSec.length ? ' Ngành có RS trung vị cao nhất: ' + esc(r.rsSec.map((x) => x.sector + ' (' + x.rs + ')').join(', ')) + '.' : '') + (r.timing ? ' Nền đồ thị: xanh là tăng xác nhận, vàng là chịu áp lực, đỏ là điều chỉnh.' : '') + ' Chỉ để tham khảo, không phải lời khuyên mua bán.</footer></article>';
  }

  VST.marketReport = { build: build, render: render };
})();
