// Ảnh bản tin thị trường (PNG 1080 × ~1500, vẽ bằng canvas): đầu trang tên web + ngày, 4 ô chỉ số, thanh độ rộng, thanh khoản, mã tác động,
// ngành tăng / giảm, khối ngoại, đoạn nhận định. VST.bulletinImage.render(d, b) → Promise<Blob>; draw(ctx, d, b) vẽ và trả chiều cao.
// d, b: xem js/bulletin.js. Bảng màu riêng cố định (nền xanh than) để ảnh chia sẻ luôn giống nhau dù web đang ở giao diện nào.
window.VST = window.VST || {};

(function () {
  const W = 1080, M = 48, G = 24;
  const C = { bg: '#07101a', card: '#0f1c2b', line: '#22344b', text: '#eef2f8', dim: '#93a1b8', up: '#22c55e', down: '#ef4444', ref: '#eab308', ceil: '#d946ef', floor: '#22d3ee', accent: '#4f8cff' };
  const FONT = '"Be Vietnam Pro", "Segoe UI", Roboto, Arial, sans-serif';
  const nf = (v, d) => v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d, u) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d) + (u || '');
  const col = (v) => (v > 0 ? C.up : v < 0 ? C.down : C.ref);

  function font(x, size, weight) { x.font = (weight || 400) + ' ' + size + 'px ' + FONT; }
  function text(x, s, px, py, o) {
    o = o || {};
    font(x, o.size || 24, o.weight);
    x.fillStyle = o.color || C.text;
    x.textAlign = o.align || 'left';
    x.textBaseline = 'alphabetic';
    if (o.max) { let t = s; while (t.length > 2 && x.measureText(t).width > o.max) t = t.slice(0, -2) + '…'; s = t; }
    x.fillText(s, px, py);
  }
  function rect(x, a, b, w, h, r, fill) {
    x.beginPath();
    r = Math.min(r, w / 2, h / 2);
    x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r);
    x.closePath();
    x.fillStyle = fill;
    x.fill();
  }
  function wrap(x, s, max) {
    const out = [];
    let line = '';
    s.split(' ').forEach(function (w) {
      const t = line ? line + ' ' + w : w;
      if (line && x.measureText(t).width > max) { out.push(line); line = w; } else line = t;
    });
    if (line) out.push(line);
    return out;
  }

  function draw(x, d, b, logo) {
    const cw = W - 2 * M;
    x.fillStyle = C.bg;
    x.fillRect(0, 0, W, 4000);
    const gr = x.createRadialGradient(120, 0, 0, 120, 0, 620);
    gr.addColorStop(0, 'rgba(79,140,255,0.28)');
    gr.addColorStop(1, 'rgba(79,140,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, W, 620);
    // Đầu trang
    if (logo) x.drawImage(logo, M, 44, 56, 56);
    text(x, 'ThảoChi Stock', M + (logo ? 72 : 0), 84, { size: 30, weight: 700 });
    text(x, b.title.replace(/^Bản tin thị trường /, '').replace(/^Bản tin tuần/, 'Tuần').replace(/^phiên/, 'Phiên').replace(/^trong/, 'Trong'), W - M, 84, { size: 24, color: C.dim, align: 'right' });
    text(x, d.week ? 'BẢN TIN TUẦN' : 'BẢN TIN THỊ TRƯỜNG', M, 168, { size: 52, weight: 800 });
    let y = 200;
    font(x, 27, 600);
    wrap(x, b.own || b.headline + '.', cw).forEach((l) => { y += 36; text(x, l, M, y, { size: 27, weight: 600, color: '#c9d6ea' }); });
    y += 32;
    // Chỉ số
    const ix = d.indices.filter((i) => i && i.price > 0).slice(0, 4), iw = (cw - G * (ix.length - 1)) / ix.length;
    ix.forEach(function (v, i) {
      const a = M + i * (iw + G);
      rect(x, a, y, iw, 142, 16, C.card);
      rect(x, a, y, iw, 5, 2, col(v.chg));
      text(x, v.name, a + 20, y + 40, { size: 21, color: C.dim, weight: 600, max: iw - 32 });
      text(x, nf(v.price, 2), a + 20, y + 84, { size: 34, weight: 700, color: col(v.chg) });
      text(x, sg(v.chg, 2) + ' (' + sg(v.pct * 100, 2) + '%)', a + 20, y + 118, { size: 20, weight: 600, color: col(v.chg), max: iw - 32 });
    });
    y += 142 + G;
    // Độ rộng + thanh khoản
    if (d.breadth) {
      const t = ['hose', 'hnx', 'upcom'].reduce((s, k) => { const o = d.breadth[k]; ['up', 'down', 'flat', 'ceil', 'floor'].forEach((f) => { s[f] += o ? o[f] : 0; }); return s; }, { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 });
      const n = t.up + t.down + t.flat;
      if (n) {
        rect(x, M, y, cw, 150, 16, C.card);
        text(x, d.week ? 'Độ rộng cả tuần' : 'Độ rộng thị trường', M + 20, y + 40, { size: 22, weight: 700 });
        const v = d.value;
        if (v && v.today > 0) text(x, d.week ? 'Bình quân ' + nf(v.today / 1e9, 0) + ' tỷ mỗi phiên' + (v.prev > 0 ? ' (' + sg((v.today / v.prev - 1) * 100, 0, '%') + ' so tuần trước)' : '') : 'Khớp lệnh ' + (d.live ? '≈ ' : '') + nf(v.today / 1e9, 0) + ' tỷ' + (!d.live && v.avg20 > 0 ? ', bằng ' + nf(v.today / v.avg20 * 100, 0) + '% TB 20 phiên' : ''), W - M - 20, y + 40, { size: 21, color: C.dim, align: 'right' });
        let a = M + 20;
        const bw = cw - 40;
        [[t.ceil, C.ceil], [t.up - t.ceil, C.up], [t.flat, C.ref], [t.down - t.floor, C.down], [t.floor, C.floor]].forEach(function (p) {
          const w = p[0] / n * bw;
          x.fillStyle = p[1];
          x.fillRect(a, y + 62, w, 24);
          a += w;
        });
        text(x, '▲ ' + nf(t.up, 0) + ' tăng' + (d.week ? '' : ' (' + t.ceil + ' trần)'), M + 20, y + 124, { size: 22, weight: 600, color: C.up });
        text(x, '■ ' + nf(t.flat, 0) + ' đứng giá', W / 2, y + 124, { size: 22, weight: 600, color: C.ref, align: 'center' });
        text(x, '▼ ' + nf(t.down, 0) + ' giảm' + (d.week ? '' : ' (' + t.floor + ' sàn)'), W - M - 20, y + 124, { size: 22, weight: 600, color: C.down, align: 'right' });
        y += 150 + G;
      }
    }
    // Hai cột: thanh ngang giá trị
    const half = (cw - G) / 2;
    const bars = function (a, title, rows, fmt) {
      rows = rows.filter(Boolean);
      const h = 60 + 7 * 40 + 12;
      rect(x, a, y, half, h, 16, C.card);
      text(x, title, a + 20, y + 40, { size: 22, weight: 700 });
      const mx = Math.max.apply(null, rows.map((r) => Math.abs(r[1])).concat([1e-9]));
      rows.slice(0, 7).forEach(function (r, i) {
        const yy = y + 62 + i * 40;
        text(x, r[0], a + 20, yy + 26, { size: 20, weight: 600, max: 200 });
        rect(x, a + 230, yy + 9, Math.max(3, Math.abs(r[1]) / mx * (half - 380)), 20, 4, col(r[1]));
        text(x, fmt(r[1]), a + half - 20, yy + 26, { size: 20, weight: 600, color: col(r[1]), align: 'right' });
      });
      if (!rows.length) text(x, 'Chưa có số liệu', a + 20, y + 90, { size: 20, color: C.dim });
      return h;
    };
    const im = d.impact || { up: [], down: [] };
    const sec = (d.sectors || []).filter((s) => s.pct != null && s.value > 0).sort((p, q) => q.pct - p.pct);
    const secs = sec.length > 7 ? sec.slice(0, 4).concat(sec.slice(-3)) : sec;
    const h1 = bars(M, 'Tác động VN-Index (điểm)', im.up.slice(0, 4).concat(im.down.slice(0, 3)).map((r) => [r.symbol, r.points]), (v) => sg(v, 2));
    bars(M + half + G, 'Ngành tăng / giảm mạnh', secs.map((r) => [r.sector, r.pct]), (v) => sg(v, 2, '%'));
    y += h1 + G;
    const f = d.foreign;
    if (f && f.net != null) {
      const top = f.top || { buy: [], sell: [] };
      rect(x, M, y, cw, d.week ? 64 : 150, 16, C.card);
      text(x, d.week ? 'Khối ngoại cả tuần' : 'Khối ngoại', M + 20, y + 40, { size: 22, weight: 700 });
      text(x, (f.net > 0 ? 'Mua ròng ' : 'Bán ròng ') + nf(Math.abs(f.net) / 1e9, 0) + ' tỷ' + (d.live ? ' (tạm tính)' : ''), W - M - 20, y + 40, { size: 24, weight: 700, color: col(f.net), align: 'right' });
      const l = (a) => a.slice(0, 5).map((r) => r.symbol + ' ' + sg(r.net / 1e9, 0)).join('   ');
      if (top.buy.length) text(x, 'Mua:  ' + l(top.buy) + ' tỷ', M + 20, y + 84, { size: 21, color: C.up, max: cw - 40 });
      if (top.sell.length) text(x, 'Bán:  ' + l(top.sell) + ' tỷ', M + 20, y + 122, { size: 21, color: C.down, max: cw - 40 });
      y += (d.week ? 64 : 150) + G;
    }
    // Nhận định
    const g = b.blocks.filter((t) => (d.week ? ['tech', 'plan'] : ['tech', 'mood']).indexOf(t.id) >= 0).map((t) => t.text).join(' ');
    if (g) {
      font(x, 23, 400);
      const ls = wrap(x, g, cw - 40);
      const h = 58 + ls.length * 34 + 16;
      rect(x, M, y, cw, h, 16, C.card);
      text(x, d.week ? 'Kỹ thuật và chiến lược' : 'Góc nhìn kỹ thuật', M + 20, y + 40, { size: 22, weight: 700 });
      ls.forEach((t, i) => text(x, t, M + 20, y + 78 + i * 34, { size: 23, color: '#d7dfec' }));
      y += h + G;
    }
    text(x, 'Số liệu tự động từ ThảoChi Stock, chỉ để tham khảo.', M, y + 22, { size: 18, color: C.dim });
    return y + 56;
  }

  function loadLogo() {
    return new Promise(function (ok) {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => ok(null);
      im.src = (VST.bulletinImage.logo || 'img/icon-192.png');
    });
  }

  async function render(d, b) {
    try { await Promise.all([600, 700, 800, 400].map((w) => document.fonts.load(w + ' 24px "Be Vietnam Pro"', 'Bản tin ăâđêôơư'))); } catch (e) { /* dùng phông máy */ }
    const logo = await loadLogo();
    const k = 2; // nét trên màn hình mật độ cao
    const c = document.createElement('canvas');
    c.width = W * k; c.height = 2200 * k;
    let x = c.getContext('2d');
    x.scale(k, k);
    const h = Math.ceil(draw(x, d, b, logo));
    const o = document.createElement('canvas');
    o.width = W * k; o.height = h * k;
    o.getContext('2d').drawImage(c, 0, 0);
    return new Promise((ok, no) => o.toBlob((r) => (r ? ok(r) : no(new Error('toBlob'))), 'image/png'));
  }

  VST.bulletinImage = { render: render, draw: draw, wrap: wrap };
})();
