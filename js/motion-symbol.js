// Bản tin động một mã (js/motion.js): cả thị trường → nhóm ngành hôm nay (mức tăng giảm, tiền) → tên mã → giá → khối lượng → so VN-Index → khối ngoại → cơ bản → Sợ hãi & Tham lam → kết.
// VST.motionNews.symbol(d): d từ VST.motionData.symbol (js/motion-data.js). Cảnh nào thiếu số liệu (mã mới lên sàn, không có khối ngoại, công ty lỗ…) thì bỏ, không ước lượng.
(function (root) {
  const M = root.VST.motionNews, U = M._, { V: VW, inZone, W, H, CX, CY, C, E, cl, mix, on, sg, nf, sn, dm, dmy, tone, rgba, shade, glow, rr, poly, path, font, txt, num } = U;

  M.symbol = function (d) {
    const N = d.total, last = d.bars[d.bars.length - 1], nb = d.bars.length, up = d.limit === 'ceil' ? 'ceil' : d.limit === 'floor' ? 'floor' : tone(d.chg);
    const when = d.live ? 'Tạm tính ' + d.live + ', ' + dm(d.date) : 'Phiên ' + dmy(d.date);
    const vol = (v) => (v >= 1e6 ? nf(v / 1e6, 2) + ' triệu' : v >= 1e4 ? nf(v / 1e3, 0) + ' nghìn' : nf(v, 0));
    const ty = (v, s) => { const a = Math.abs(v), sg0 = s ? (v > 0 ? '+' : v < 0 ? '−' : '') : ''; return sg0 + (a >= 9.95 ? nf(a, 0) + ' tỷ' : a >= 1 ? nf(a, 1) + ' tỷ' : nf(a * 1000, 0) + ' triệu'); }; // v: tỷ đồng

    // 0. Từ cả thị trường bay vào đúng một chấm
    const G = [], order = d.sectors.map((s, i) => ({ i: i, n: s.n, s: s })).sort((a, b) => b.n - a.n);
    order.forEach(function (o, k) { // xếp cụm ngành không đè nhau, từ giữa ra
      const R = Math.sqrt(o.n) * 13.5 + 12; let px = 0, py = 0;
      for (let q = 0; q < 4000; q++) { const a = q * 0.35, h = q * 0.55; px = Math.cos(a) * h * 0.82; py = Math.sin(a) * h; if (G.every((g) => Math.hypot(g.x - px, g.y - py) > g.r + R + 14)) break; }
      G.push({ i: o.i, x: px, y: py, r: R, n: o.n, s: o.s });
    });
    const bb = [Math.min.apply(null, G.map((g) => g.x - g.r)), Math.max.apply(null, G.map((g) => g.x + g.r)), Math.min.apply(null, G.map((g) => g.y - g.r)), Math.max.apply(null, G.map((g) => g.y + g.r))]; G.forEach((g) => { g.x -= (bb[0] + bb[1]) / 2; g.y -= (bb[2] + bb[3]) / 2; });
    let acc = 0; G.forEach((g) => { g.a = acc; acc += g.n; });
    const own = new Int16Array(N); G.forEach((g, k) => { for (let i = 0; i < g.n; i++) own[g.a + i] = k; });
    const known = G.find((g) => g.s.name === d.sector), me = known || G[0], mi = me.a + Math.round(me.n * 0.42);
    const spot = function (i) { const g = G[own[i]], k = i - g.a, q = Math.sqrt((k + 0.5) / g.n) * (g.r - 12), a = k * 2.39996; return [g.x + Math.cos(a) * q, g.y + Math.sin(a) * q]; };
    const tgt = spot(mi), Z = [[0, 0.7, 0, 0], [1.3, 0.8, 0, 0], [2.5, 3.1, me.x, me.y], [3.1, 3.3, me.x, me.y], [4.5, 46, tgt[0], tgt[1]], [9, 60, tgt[0], tgt[1]]];
    const fly = function (t) { let k = 0; while (k < Z.length - 2 && t > Z[k + 1][0]) k++; const a = Z[k], b = Z[k + 1], p = k === 0 || k === 4 ? sg(t, a[0], b[0]) : E.io(sg(t, a[0], b[0])), z = Math.exp(mix(Math.log(a[1]), Math.log(b[1]), p)), q = (1 / z - 1 / b[1]) / (1 / a[1] - 1 / b[1]); return { z: z, x: mix(b[2], a[2], q), y: mix(b[3], a[3], q) }; };
    // Tên mã xếp bằng chấm: từng hàng ngang, mỗi nét chữ có chấm đúng ở hai mép rồi chia đều ở giữa nên viền chữ không răng cưa. Trả [x, y, độ cao 0–1] quanh tâm khung.
    let WP = null;
    const wordPts = function () {
      const w = 1000, h = 420, x = U.canvas(w, h).getContext('2d'); font(x, 100, 800); const k = Math.min(330, 100 * 900 / x.measureText(d.symbol).width);
      font(x, k, 800); x.fillStyle = C.white; x.textAlign = 'center'; x.fillText(d.symbol, w / 2, h / 2 + k * 0.36);
      const px = x.getImageData(0, 0, w, h).data, ink = (q, y) => px[(y * w + q) * 4 + 3] > 128; let y0 = h, y1 = -1;
      for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) if (ink(q, y)) { y0 = Math.min(y0, y); y1 = y; break; }
      for (let st = 4; st < 40 && y1 > y0; st += 0.2) {
        const l = [], rows = Math.max(2, Math.round((y1 - y0 - st * 0.7) / st)), e = st * 0.35;
        for (let j = 0; j <= rows; j++) { const v = mix(y0 + e, y1 - e, j / rows), y = Math.round(v); for (let q = 0; q < w; q++) { if (!ink(q, y)) continue; let z = q; while (z + 1 < w && ink(z + 1, y)) z++; const A = Math.min(q + e, (q + z) / 2), B = Math.max(z - e, (q + z) / 2), n = Math.round((B - A) / st); for (let i = 0; i <= n; i++) l.push([(n ? mix(A, B, i / n) : (A + B) / 2) - w / 2, v - h / 2, j / rows, st]); q = z; } }
        if (l.length <= N) return l;
      }
      return [[0, 0, 0, 12]];
    };
    const word = function (i, t, o, r) { // mọi chấm bay về tụ thành tên mã
      const e = E.io(sg(t, 3.2 + r[0] * 0.45, 4.1 + r[0] * 0.45)); if (e <= 0) return; if (!WP) WP = wordPts();
      const f = fly(t), w = WP[i % WP.length]; let X = (o.x - f.x) * f.z, Y = (o.y - f.y) * f.z; const m = Math.hypot(X, Y); if (m > 1500) { X *= 1500 / m; Y *= 1500 / m; }
      o.x = f.x + mix(X, w[0], e) / f.z; o.y = f.y + mix(Y, w[1], e) / f.z; o.z = 0; o.r = mix(5, Math.max(1.6, w[3] * 0.36), e) / f.z; o.a = i < WP.length ? mix(o.a, 1, e) : o.a * (1 - e); if (e >= 0.5) o.c = r[1] > w[2] * 1.3 - 0.15 ? 'key' : 'keyLo';
    };
    const sd = known && d.sectorDay ? d.sectorDay : null; // có số của ngành: cảnh đầu dừng ở cụm ngành, sang cảnh ngành rồi mới tới tên mã
    const s0 = {
      id: 'intro', len: sd ? 2.4 : 5.7, land: { stage: [0.95, 1390, 552, CX, 960] },
      cam: function (t) { const f = fly(t), k = 1 - on(t, 0.9, 3.2, E.ss); return { x: f.x, y: f.y, zoom: f.z, yaw: 0.16 * k * Math.cos(t * 0.8), pitch: -0.7 * k, sy: 960 }; },
      dot: function (i, t, o, r) {
        const g = G[own[i]], p = spot(i), e = on(t, -0.6 + own[i] * 0.03, 0.9 + own[i] * 0.03);
        o.x = mix(p[0] * 0.3, p[0], e); o.y = mix(p[1] * 0.3, p[1], e); o.z = (r[0] - 0.5) * 60 * (1 - on(t, 0.9, 3)); o.r = 4.4; o.c = g === known ? 'white' : g.s.pct == null ? 'soft' : g.s.pct > 0 ? 'up' : g.s.pct < 0 ? 'down' : 'ref';
        const f = on(t, 1.4, 2.2, E.ss); o.a = g === me ? 0.95 : mix(0.75, 0.3, f); if (sd) return; if (i === mi) o.a = t > 3.7 ? 0 : 1; word(i, t, o, r);
      },
      over: function (x, t, P, a) {
        // tên các ngành lớn lúc nhìn toàn cảnh
        const k0 = on(t, 0.5, 0.9) * (1 - on(t, 1.35, 1.7)) * a;
        if (k0 > 0) { const put = []; G.slice(0, 9).forEach(function (g) { const p = P(g.x, g.y, 0); x.globalAlpha = k0; x.textAlign = 'center'; font(x, 34, 700); const w = x.measureText(g.s.name).width; if (p.x - w / 2 < 30 || p.x + w / 2 > W - 30 || put.some((q) => Math.abs(q[0] - p.x) < (q[2] + w) / 2 + 34 && Math.abs(q[1] - p.y) < 66)) return; put.push([p.x, p.y, w]); rr(x, p.x - w / 2 - 14, p.y - 28, w + 28, 46, 14); x.fillStyle = rgba(C.plate, 0.72); x.fill(); x.fillStyle = C.text; x.fillText(g.s.name, p.x, p.y + 8); x.globalAlpha = 1; }); }
        const p = P(tgt[0], tgt[1], 0), z = on(t, 3.2, 3.5) * a; if (sd || z <= 0) return;
        const k = z * (1 - on(t, 3.7, 4.1, E.ss)); if (k > 0) { x.globalAlpha = k; x.beginPath(); x.arc(p.x, p.y, Math.min(4.6 * p.s, 46), 0, 7); x.fillStyle = C.key; x.fill(); x.globalAlpha = 1; } // đúng mã đang xem
      },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, known ? nf(N) + ' mã' : 'Bản tin ' + d.symbol, 80, 320, { s: 104, w: 800, t: t, in: 0.2, out: 1.6 }); txt(x, known ? 'cả thị trường, xếp theo ngành' : d.weekday + ', ' + dmy(d.date), 84, 394, { s: 48, w: 500, c: C.soft, t: t, in: 0.4, out: 1.6 });
        if (sd) return;
        if (known) txt(x, d.sector, 80, 320, { s: 78, w: 800, t: t, in: 1.95, out: 2.75, max: 920 }); if (known) txt(x, me.n + ' mã', 84, 394, { s: 48, w: 500, c: C.soft, t: t, in: 2.1, out: 2.75 });
        title(x, t, 4.2, out);
      },
    };
    const title = function (x, t, a, out) { txt(x, d.name || d.symbol, CX, 1330, { s: 100, w: 800, max: 940, al: 'center', t: t, in: a, out: out }); txt(x, d.exchange + (d.sector ? ', ngành ' + d.sector : ''), CX, 1410, { s: 46, w: 500, c: C.soft, al: 'center', t: t, in: a + 0.2, out: out, max: 940 }); };

    // 0b. Nhóm ngành của mã trong phiên: mỗi quả bóng một mã, diện tích theo giá trị giao dịch, màu theo tăng giảm; thanh dưới là giá trị giao dịch của mã tăng và mã giảm. Rồi quả bóng của mã đang xem sáng lên.
    const B = [], hue = (q) => (q.lim === 'ceil' ? 'ceil' : q.lim === 'floor' ? 'floor' : tone(q.pct));
    if (sd) {
      const m = Math.max.apply(null, sd.top.map((q) => q.v));
      sd.top.slice().sort((a, b) => b.v - a.v).forEach(function (q) {
        const R = Math.max(q.s === d.symbol ? 0.4 : 0.27, Math.sqrt(q.v / m)); let px = 0, py = 0; // mã nhỏ vẫn đủ chỗ ghi tên
        for (let k = 0; k < 9000; k++) { const a = k * 0.21, h = k * 0.0016; px = Math.cos(a) * h * 1.25; py = Math.sin(a) * h; if (B.every((g) => Math.hypot(g.x - px, g.y - py) > g.r + R + 0.05)) break; }
        B.push({ q: q, x: px, y: py, r: R, me: q.s === d.symbol });
      });
      const e = [Math.min.apply(null, B.map((g) => g.x - g.r)), Math.max.apply(null, B.map((g) => g.x + g.r)), Math.min.apply(null, B.map((g) => g.y - g.r)), Math.max.apply(null, B.map((g) => g.y + g.r))], k = Math.min(930 / (e[1] - e[0]), 690 / (e[3] - e[2]), 230);
      B.forEach((g) => { g.x = (g.x - (e[0] + e[1]) / 2) * k; g.y = (g.y - (e[2] + e[3]) / 2) * k; g.r *= k; });
      const area = B.reduce((a, g) => a + g.r * g.r, 0); let c = 0; B.forEach((g) => { g.a = Math.round(c / area * N); c += g.r * g.r; g.n = Math.max(1, Math.round(c / area * N) - g.a); });
    }
    const inB = (i) => { let k = B.length - 1; while (k > 0 && i < B[k].a) k--; return k; }, big = (v) => (v <= 0 ? '0' : v < 0.05 ? 'dưới 0,1 tỷ' : nf(v, v < 9.95 ? 1 : 0) + ' tỷ');
    const chg = sd && sd.avg > 0 ? (sd.value / sd.avg - 1) * 100 : null, same = chg != null && Math.abs(chg) < 0.5, lift = chg == null ? -58 : 0;
    const sS = !sd ? null : {
      id: 'sectorday', len: 7.6, swirl: 90, land: { stage: [0.98, 1400, 556, CX, 1010], foot: [0.82, 100, 900, 80, 1690] },
      cam: (t) => ({ yaw: mix(-0.34, 0.05, on(t, 0, 4.5, E.ss)), pitch: 0.1 * (1 - on(t, 0, 3.5, E.ss)), zoom: mix(0.94, 1, on(t, 0, 4, E.ss)), sy: 1010 }),
      dot: function (i, t, o, r) { const k = inB(i), g = B[k], j = i - g.a, q = Math.sqrt((j + 0.5) / g.n) * (g.r - 7), a = j * 2.39996 + t * 0.12, f = on(t, 5.9, 6.5, E.ss); o.x = g.x + Math.cos(a) * q; o.y = g.y + Math.sin(a) * q + Math.sin(t * 1.3 + k) * 4; o.z = Math.sqrt(Math.max(0, g.r * g.r - q * q)) * (r[0] > 0.5 ? -0.55 : 0.55); o.r = 4.6; o.c = g.me && f > 0.5 ? 'key' : hue(g.q); o.a = mix(0.62, g.me ? 0.95 : 0.16, f); o.d = k / B.length; },
      scene: function (x, t, P, a) { const f = on(t, 5.9, 6.5, E.ss); B.forEach(function (g, k) { const p = P(g.x, g.y + Math.sin(t * 1.3 + k) * 4, 0), R = g.r * p.s, c = C[hue(g.q)], z = a * on(t, 0.7, 1.4) * (g.me ? 1 : 1 - 0.75 * f); x.beginPath(); x.arc(p.x, p.y, R, 0, 7); x.fillStyle = rgba(c, 0.17 * z); x.fill(); x.strokeStyle = rgba(g.me && f > 0 ? C.key : c, (g.me ? mix(0.6, 1, f) : 0.6) * z); x.lineWidth = g.me ? mix(2.5, 7, f) : 2.5; x.stroke(); if (g.me && f > 0) { x.globalCompositeOperation = 'lighter'; glow(x, p.x, p.y, R * 1.9, C.key, 0.4 * f * a); x.globalCompositeOperation = 'source-over'; } }); },
      over: function (x, t, P, a) {
        const f = on(t, 5.9, 6.5, E.ss);
        B.forEach(function (g, k) {
          const e = on(t, 1.0 + k * 0.07, 1.5 + k * 0.07) * a * (g.me ? 1 : 1 - 0.75 * f); if (e <= 0) return; const p = P(g.x, g.y + Math.sin(t * 1.3 + k) * 4, 0), R = g.r * p.s; x.textAlign = 'center'; x.globalAlpha = e;
          font(x, 100, 800); const s = Math.min(76, R * 0.62, 100 * R * 1.5 / x.measureText(g.q.s).width), u = Math.max(26, s * 0.62), v = sn(g.q.pct, 2, '%'); font(x, u, 700); const vw = x.measureText(v).width; font(x, s, 800); const w = Math.max(x.measureText(g.q.s).width, vw) + 22; // nền mờ để chữ không lẫn vào chấm
          rr(x, p.x - w / 2, p.y - s * 0.86, w, s * 0.98 + u * 1.12, 12); x.fillStyle = rgba(C.plate, 0.62); x.fill(); x.fillStyle = C.white; x.fillText(g.q.s, p.x, p.y - s * 0.02); font(x, u, 700); x.fillStyle = C[hue(g.q)]; x.fillText(v, p.x, p.y + u * 0.95); x.globalAlpha = 1;
        });
      },
      text: function (x, t) {
        const out = this.len - 0.3, ex = 1 - on(t, out, out + 0.28);
        txt(x, 'Ngành ' + sd.name, 80, 300, { s: 78, w: 800, t: t, in: 0.3, out: out, max: 920 });
        num(x, sn(sd.pct * on(t, 0.7, 1.8), 2, '%'), 80, 456, { s: 138, max: 900, c: C[tone(sd.pct)], t: t, in: 0.6, out: out });
        txt(x, (sd.index == null ? '' : 'VN-Index ' + sn(sd.index, 2, '%') + '. ') + 'Ngành có ' + sd.up + ' mã tăng, ' + sd.down + ' mã giảm', 84, 526, { s: 42, w: 500, t: t, in: 1.1, out: out, max: 916 });
        // thanh chia: giá trị giao dịch của mã tăng | đứng giá | mã giảm
        const e = on(t, 2.0, 2.9, E.io), w = 920, y = 1476, tot = sd.value, g = 6;
        if (e > 0) inZone(x, 'foot', function () { let q = 80; [[sd.inn, C.up], [tot - sd.inn - sd.out, C.grey], [sd.out, C.down]].forEach(function (l) { const b = w * l[0] / tot * e; if (l[0] <= 0 || b < 1) return; const c = Math.max(4, b - g); x.globalAlpha = ex; rr(x, q, y, c, 30, Math.min(15, c / 2)); x.fillStyle = l[1]; x.fill(); q += b; }); x.globalAlpha = 1; });
        txt(x, 'Mã tăng ' + big(sd.inn), 80, 1456, { s: 40, w: 600, c: C.up, z: 'foot', t: t, in: 2.2, out: out });
        { font(x, 40, 600); const s = 'Mã giảm ' + big(sd.out); txt(x, s, 1000 - x.measureText(s).width, 1456, { s: 40, w: 600, c: C.down, z: 'foot', t: t, in: 2.3, out: out }); }
        txt(x, 'Tiền giao dịch ' + big(sd.value) + (chg == null ? '' : same ? ', ngang trung bình' : ', ' + (chg > 0 ? 'tăng ' : 'giảm ') + nf(Math.abs(chg), 0) + '%'), 80, 1590, { s: 60, w: 800, z: 'foot', c: C.white, t: t, in: 2.7, out: out, max: 920 });
        if (chg != null) txt(x, (same ? 'của ' : 'so với trung bình ') + sd.days + ' phiên trước' + (d.live ? ', cùng giờ' : ''), 80, 1648, { s: 42, w: 500, z: 'foot', c: C.dim, t: t, in: 2.9, out: out });
        txt(x, sd.net ? 'Tiền ' + (sd.net > 0 ? 'vào' : 'ra') + ' ròng ' + big(Math.abs(sd.net)) : 'Tiền vào và ra bằng nhau', 80, 1738 + lift, { s: 60, w: 800, z: 'foot', c: C[tone(sd.net)], t: t, in: 3.4, out: out, max: 920 });
        txt(x, 'giá trị giao dịch của mã tăng trừ mã giảm', 80, 1794 + lift, { s: 42, w: 500, z: 'foot', c: C.dim, t: t, in: 3.6, out: out, max: 920 });
      },
    };
    // 0c. Mọi chấm tụ thành tên mã (khi có cảnh ngành; không có thì nằm sẵn cuối cảnh đầu)
    const sN = !sd ? null : {
      id: 'name', len: 3.2, swirl: 260, land: { stage: [0.95, 1390, 552, CX, 960] }, cam: () => ({ sy: 960 }),
      dot: function (i, t, o, r) { if (!WP) WP = wordPts(); const w = WP[i % WP.length]; o.x = w[0]; o.y = w[1]; o.r = Math.max(1.6, w[3] * 0.36); o.a = i < WP.length ? 1 : 0; o.c = r[1] > w[2] * 1.3 - 0.15 ? 'key' : 'keyLo'; },
      text: function (x, t) { title(x, t, 1.1, this.len - 0.3); },
    };

    // 1. Nến giá 3D, dưới là khối lượng xếp bằng chấm
    const lo = Math.min.apply(null, d.bars.map((b) => b.l)), hi = Math.max.apply(null, d.bars.map((b) => b.h));
    const bx = (i) => mix(-450, 450, i / (nb - 1)), by = (v) => (hi > lo ? mix(270, -290, (v - lo) / (hi - lo)) : 0), headAt = (t) => (nb - 1) * E.io(sg(t, 0.35, 3.7));
    const split = function (vals) { const tot = vals.reduce((a, v) => a + Math.abs(v), 0) || 1, st = []; let c = 0; vals.forEach((v) => { st.push(Math.round(c / tot * N)); c += Math.abs(v); }); st.push(N); return st; };
    const findIn = (st, i) => { let a = 0, b = st.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (st[m] <= i) a = m; else b = m - 1; } return a; };
    const v1 = split(d.bars.map((b) => b.v)), most = (st) => { let m = 1; for (let i = 1; i < st.length; i++) m = Math.max(m, st[i] - st[i - 1]); return m; };
    const vh = Math.min(8.6, 330 / (most(v1) / 2)), cw = Math.min(14, 324 / nb); // cột khối lượng cao nhất không chạm vùng nến; ít phiên thì nến rộng hơn
    const s1 = {
      id: 'price', len: 6.0, land: { stage: [0.92, 1390, 560, CX, 1230] }, show: 0.5, burst: true,
      cam: function (t) { const h = headAt(t), k = 1 - on(t, 2.9, 4.5, E.io); return { x: (bx(h) + 20) * k, y: mix(40, 90, k), zoom: mix(1, 1.6, k), yaw: mix(0, -0.62, k), pitch: 0.1 * k, sy: mix(1080, 1130, k) }; },
      dot: function (i, t, o, r) { const c = findIn(v1, i), k = i - v1[c], s = cl((headAt(t) - c) / 2 + 1); o.x = bx(c) + (k % 2 ? 3.6 : -3.6) * cw / 5.4; o.y = 620 - Math.floor(k / 2) * vh + (1 - s) * 200; o.z = (1 - s) * (r[0] - 0.5) * 700; o.r = 3; o.c = d.bars[c].c >= d.bars[c].o ? 'up' : 'down'; const bu = 1 - on(t, 0.9, 2.0, E.ss), w = (1 - s) * bu; o.a = Math.max(0.75 * s, 0.85 * bu); if (w > 0) { o.x += w * ((r[1] - 0.5) * 760 - bx(c) + bx(headAt(t))); o.y -= w * r[2] * 260; o.z *= 0.5; } o.d = r[3] * 0.4; },
      scene: function (x, t, P, a) {
        const h = headAt(t), w = cw;
        for (let i = 0; i <= Math.min(nb - 1, Math.ceil(h)); i++) {
          const b = d.bars[i], g = E.out(cl(h - i + 1)), X = bx(i), col = C[b.c >= b.o ? 'up' : 'down'], m0 = by((b.o + b.c) / 2), y0 = mix(m0, by(Math.max(b.o, b.c)), g) - 1.2, y1 = mix(m0, by(Math.min(b.o, b.c)), g) + 1.2, p = P(X, m0, 0);
          if (!p || p.x < VW.x0 - 80 || p.x > VW.x1 + 80 || g <= 0) continue;
          path(x, [P(X, mix(m0, by(b.h), g), 0), P(X, mix(m0, by(b.l), g), 0)], col, 2.4 * p.s, 0.9 * a);
          const q = (u, y, z) => P(X + u * w, y, z * 9);
          poly(x, [q(1, y0, -1), q(1, y0, 1), q(1, y1, 1), q(1, y1, -1)], rgba(shade(col, 0.45), a)); poly(x, [q(-1, y0, -1), q(1, y0, -1), q(1, y0, 1), q(-1, y0, 1)], rgba(shade(col, 1.4), a));
          poly(x, [q(-1, y0, -1), q(1, y0, -1), q(1, y1, -1), q(-1, y1, -1)], rgba(col, a));
        }
        const j = Math.min(nb - 1, Math.round(h)), e = P(bx(h), by(d.bars[j].c), 0); if (e) { x.globalCompositeOperation = 'lighter'; glow(x, e.x, e.y, 150, C[up], 0.5 * a); x.globalCompositeOperation = 'source-over'; }
      },
      over: function (x, t, P, a) { let l = d.bars[0].d.slice(5, 7); d.bars.forEach(function (b, i) { const mo = b.d.slice(5, 7); if (mo === l) return; l = mo; const p = P(bx(i), 680, 0), k = on(t, 4.2, 4.8) * a; if (k > 0) { x.globalAlpha = k; x.textAlign = 'center'; font(x, 34, 500); x.fillStyle = C.dim; x.fillText('T' + +mo, p.x, p.y); x.globalAlpha = 1; } }); },
      text: function (x, t) {
        const out = this.len - 0.3, i = Math.round(headAt(t)), fin = t > 3.8;
        txt(x, d.symbol, 80, 300, { s: 60, w: 800, c: C.soft, t: t, in: 0.35, out: out }); num(x, dm(d.bars[i].d), W - 80, 300, { s: 50, w: 600, c: C.dim, al: 'right', t: t, in: 0.5, out: out });
        const nw = num(x, nf(d.bars[i].c), 76, 470, { s: 176, max: 760, t: t, in: 0.5, out: out, c: fin ? C[up] : null }); txt(x, 'đồng', 76 + nw + 24, 470, { s: 60, w: 600, c: C.dim, t: t, in: 0.7, out: out });
        txt(x, (d.chg ? sn(d.chg) + ' đồng (' + sn(d.pct, 2) + '%)' : 'Đứng giá') + (d.limit === 'ceil' ? ', giá trần' : d.limit === 'floor' ? ', giá sàn' : ''), 80, 562, { s: 64, w: 700, max: 920, c: C[up], t: t, in: 3.85, out: out });
        if (d.high > d.low) txt(x, 'Trong phiên: ' + nf(d.low) + ' đến ' + nf(d.high), 80, 636, { s: 46, w: 500, t: t, in: 4.2, out: out });
      },
    };

    // 2. Khối lượng 21 phiên, cột cuối là hôm nay
    const L = d.bars.slice(-21), m2 = L.length, share = d.share > 0 && d.share < 1 ? d.share : 1, V2 = L.map((b, i) => (i < m2 - 1 ? b.v * share : b.v)), v2 = split(V2); // share: phần khối lượng cả phiên thường đã khớp tới giờ này (đang trong phiên), các cột phiên trước cũng quy về cùng giờ
    const avg = L.slice(0, -1).reduce((a, b) => a + b.v, 0) / Math.max(1, m2 - 1) * share, ratio = avg > 0 ? last.v / avg : 0, dv = V2.reduce((a, v) => a + v, 0) / N, hh = Math.min(13.4, 640 / (most(v2) / 3));
    const cx2 = (c) => 440 - (m2 - 1 - c) * 44, y2 = 540, yAvg = y2 - avg / dv / 3 * hh, rise = (c, t) => E.out(sg(t, 0.4 + c * 0.045, 1.2 + c * 0.045)), pre = (m2 - 1) + ' phiên trước' + (share < 1 ? ', cùng giờ' : '');
    const s2 = m2 < 6 || !(avg > 0) || !(last.v > 0) ? null : {
      id: 'volume', len: 4.6, land: { stage: [0.98, 1390, 560, CX, 1190] },
      cam: (t) => ({ yaw: mix(0.42, -0.1, on(t, 0, 3.6, E.ss)), pitch: 0.06, zoom: mix(1.02, 0.98, on(t, 0, 4.6, E.ss)) }),
      dot: function (i, t, o, r) { const c = findIn(v2, i), k = i - v2[c], l = c === m2 - 1; o.x = cx2(c) + (k % 3 - 1) * 10.5; o.y = y2 - Math.floor(k / 3) * hh * rise(c, t); o.z = ((k * 7) % 3 - 1) * 10; o.r = l ? 5.4 : 4.6; o.c = l ? up : 'accent'; o.a = l ? 1 : 0.72; o.d = c / m2; },
      scene: function (x, t, P, a) { const k = on(t, 1.4, 2.1), y = yAvg; if (k > 0) { const A = P(-470, y, 0), B = P(470, y, 0); x.setLineDash([14, 12]); path(x, [A, { x: mix(A.x, B.x, k), y: mix(A.y, B.y, k) }], C.line, 3, 0.75 * a); x.setLineDash([]); } const q = P(cx2(m2 - 1), y2 - 320, 0); x.globalCompositeOperation = 'lighter'; glow(x, q.x, q.y, 360, C[up], 0.35 * a * on(t, 1.4, 2)); x.globalCompositeOperation = 'source-over'; },
      over: function (x, t, P, a) { const k = on(t, 1.7, 2.2) * a, y = yAvg, p = P(-452, y, 0); x.globalAlpha = k; font(x, 40, 600); x.textAlign = 'left'; const s = 'Trung bình ' + pre + ': ' + vol(avg), w = x.measureText(s).width; rr(x, p.x - 6, p.y - 84, w + 36, 62, 16); x.fillStyle = rgba(C.plate, 0.86); x.fill(); x.fillStyle = C.text; x.fillText(s, p.x + 12, p.y - 40); x.globalAlpha = 1; },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, ratio >= 1.5 ? 'Khối lượng tăng vọt' : ratio >= 1.15 ? 'Khối lượng tăng' : ratio > 0.85 ? 'Khối lượng quanh trung bình' : 'Khối lượng thấp', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 });
        num(x, nf(ratio * on(t, 0.9, 2.1), 1) + ' lần', 80, 490, { s: 150, max: 900, c: C[up], t: t, in: 0.8, out: out }); txt(x, 'trung bình ' + pre, 84, 566, { s: 48, w: 500, t: t, in: 1.2, out: out });
        txt(x, (d.live ? 'Đến ' + d.live + ': ' : 'Cả phiên: ') + vol(last.v) + ' cổ phiếu, ' + (d.valueEst ? 'khoảng ' : '') + ty(d.value) + ' đồng', 80, 1650, { s: 48, w: 600, t: t, in: 2.0, out: out, max: 920 });
      },
    };

    // 3. So với VN-Index trong 1 tháng: chấm lấp khoảng cách giữa hai đường
    const cut = (function () { const e = new Date(d.date + 'T00:00:00Z'); e.setUTCMonth(e.getUTCMonth() - 1); return e.toISOString().slice(0, 10); })();
    const at0 = d.bars.map((b) => b.d).filter((k) => k < cut).pop() || '', im = {}; (d.index || []).forEach((b) => { im[b.d] = b.c; });
    const A3 = d.bars.filter((b) => at0 && b.d >= at0), can3 = A3.length >= 8 && im[at0] > 0;
    let keep = 0; const pa = can3 ? A3.map((b) => (b.c / A3[0].c - 1) * 100) : [0, 0], pb = can3 ? A3.map((b) => { if (im[b.d] > 0) keep = im[b.d]; return (keep / im[at0] - 1) * 100; }) : [0, 0]; // phiên thiếu VN-Index: giữ mức liền trước
    const n3 = pa.length, mxv = Math.max.apply(null, pa.concat(pb)), mnv = Math.min.apply(null, pa.concat(pb).concat(mxv - 0.5));
    const x3 = (i) => mix(-450, 235, i / (n3 - 1)), y3 = (v) => mix(330, -330, (v - mnv) / (mxv - mnv)), h3 = (t) => (n3 - 1) * E.io(sg(t, 0.5, 2.8)), lead = pa[n3 - 1] - pb[n3 - 1];
    const gap3 = split(pa.map((v, i) => Math.abs(v - pb[i]) + 0.05));
    const s3 = !can3 ? null : {
      id: 'compare', len: 5.2, land: { stage: [0.98, 1370, 556, CX, 1010], foot: [0.82, 100, 900, 80, 1640] },
      cam: (t) => ({ yaw: mix(-0.55, 0, on(t, 0.2, 3.2, E.io)), zoom: mix(1.35, 1, on(t, 0.2, 3.2, E.io)), x: mix(-150, 0, on(t, 0.2, 3.2, E.io)), y: -40, sy: 1010 }),
      dot: function (i, t, o, r) { const c = findIn(gap3, i), m = gap3[c + 1] - gap3[c], k = i - gap3[c], s = cl((h3(t) - c) / 1.5 + 1), q = (k + 0.5) / m, z = pa[c] >= pb[c]; o.x = x3(c) + (r[0] - 0.5) * 30; o.y = mix(y3(pb[c]), y3(pa[c]), q); o.z = (r[1] - 0.5) * 60 + (1 - s) * 500 * (r[2] - 0.3); o.r = 4; o.c = z ? 'up' : 'down'; o.a = s * mix(0.18, 0.75, q); o.d = c / n3; },
      scene: function (x, t, P, a) {
        const h = h3(t), f = Math.floor(h), z = h - f;
        [[pb, U.tint(C[tone(pb[n3 - 1])], 0.45), C[tone(pb[n3 - 1])]], [pa, U.tint(C[tone(pa[n3 - 1])], 0.8), C[tone(pa[n3 - 1])]]].forEach(function (l) { const pts = []; for (let i = 0; i <= f; i++) pts.push(P(x3(i), y3(l[0][i]), 0)); if (f < n3 - 1) pts.push(P(x3(h), y3(mix(l[0][f], l[0][f + 1], z)), 0)); const e = pts[pts.length - 1]; x.globalCompositeOperation = 'lighter'; path(x, pts, l[2], 26, 0.25 * a); glow(x, e.x, e.y, 130, l[2], 0.7 * a); x.globalCompositeOperation = 'source-over'; path(x, pts, l[1], 7, a); x.beginPath(); x.arc(e.x, e.y, 13, 0, 7); x.fillStyle = rgba(C.white, a); x.fill(); });
      },
      over: function (x, t, P, a) {
        const h = h3(t), f = Math.floor(h), z = h - f, l = [[pa, d.symbol], [pb, 'VN-Index']].map(function (l) { const v = f < n3 - 1 ? mix(l[0][f], l[0][f + 1], z) : l[0][n3 - 1], p = P(x3(h), y3(v), 0); return { v: v, n: l[1], x: p.x + 34, y: p.y }; });
        const dy = l[1].y - l[0].y, sd = dy >= 0 ? 1 : -1; if (Math.abs(dy) < 128) { const m = (l[0].y + l[1].y) / 2; l[0].y = m - sd * 64; l[1].y = m + sd * 64; }
        l.forEach(function (q) { x.globalAlpha = on(t, 0.7, 1.2) * a; x.textAlign = 'left'; font(x, 40, 700); x.fillStyle = C.text; x.fillText(q.n, q.x, q.y - 8); font(x, 58, 800); x.fillStyle = C[tone(q.v)]; x.fillText(sn(q.v, 1, '%'), q.x, q.y + 48); x.globalAlpha = 1; });
      },
      text: function (x, t) {
        const out = this.len - 0.3, e = pa[n3 - 1], g = pb[n3 - 1];
        txt(x, e > 0 && g < 0 ? 'Đi ngược VN-Index' : lead > 0 ? 'Khỏe hơn VN-Index' : lead < 0 ? 'Yếu hơn VN-Index' : 'Ngang VN-Index', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 }); txt(x, '1 tháng, từ ' + dm(at0) + ' đến ' + dm(d.date), 84, 380, { s: 46, w: 500, c: C.dim, t: t, in: 0.6, out: out });
        if (lead) txt(x, (lead > 0 ? 'Hơn' : 'Kém') + ' VN-Index ' + nf(lead, 1) + ' điểm %', 80, 1560, { s: 62, w: 800, c: C[tone(lead)], t: t, in: 2.8, out: out, max: 920 }); if (d.rs) txt(x, 'Sức mạnh giá RS: ' + d.rs + ' trên 99', 80, 1640, { s: 50, w: 600, t: t, in: 3.1, out: out });
      },
    };

    // 4. Khối ngoại 20 phiên
    const fo = d.foreign || {}, days = (fo.days || []).slice(-20), n4 = days.length, can4 = n4 >= 5 && days.some((v) => v), v4 = split(can4 ? days : [1]), sc = Math.min(8.2, 400 / (most(v4) / 4)), x4 = (c) => 437 - (n4 - 1 - c) * 46;
    const run = Math.min(n4, Math.abs(fo.streak || 0)), nm = fo.net > 0 ? 'mua ròng' : fo.net < 0 ? 'bán ròng' : 'không mua bán ròng';
    const s4 = !can4 ? null : {
      id: 'foreign', len: 5.2, land: { stage: [0.96, 1390, 560, CX, 1190] },
      cam: (t) => ({ yaw: mix(-0.42, 0.12, on(t, 0, 4.4, E.ss)), pitch: 0.05, y: 0 }),
      dot: function (i, t, o, r) { const c = findIn(v4, i), k = i - v4[c], u = days[c] > 0, e = E.out(sg(t, 0.4 + c * 0.05, 1.3 + c * 0.05)), hot = c >= n4 - run; o.x = x4(c) + (k % 4 - 1.5) * 8.4; o.y = 230 + (u ? -1 : 1) * (12 + Math.floor(k / 4) * sc * e); o.z = ((k * 5) % 4 - 1.5) * 9; o.r = 3.7; o.c = u ? 'up' : 'down'; o.a = hot ? 1 : mix(0.8, 0.42, on(t, 1.8, 2.4)); o.d = c / n4; },
      scene: function (x, t, P, a) { const p = P(x4(n4 - run / 2), 130, 0); x.globalCompositeOperation = 'lighter'; glow(x, p.x, p.y, 380, C[tone(fo.net)], 0.28 * a * on(t, 1.8, 2.5)); x.globalCompositeOperation = 'source-over'; },
      over: function (x, t, P, a) { if (run < 2) return; const k = on(t, 1.9, 2.5), y = 450, l = P(x4(n4 - run) - 18, y, 0), r = P(x4(n4 - 1) + 18, y, 0), m = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }; path(x, [{ x: mix(m.x, l.x, k), y: mix(m.y, l.y, k) }, { x: mix(m.x, r.x, k), y: mix(m.y, r.y, k) }], C[tone(fo.net)], 5, k * a); x.globalAlpha = k * a; font(x, 48, 700); x.textAlign = 'center'; const s = run + ' phiên liên tiếp', w = x.measureText(s).width, sx = Math.min(m.x, W - 54 - w / 2); rr(x, sx - w / 2 - 16, m.y + 18, w + 32, 64, 16); x.fillStyle = rgba(C.plate, 0.8); x.fill(); x.fillStyle = C.text; x.fillText(s, sx, m.y + 64); x.globalAlpha = 1; },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, 'Khối ngoại ' + nm, 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 }); num(x, fo.net ? ty(fo.net * Math.max(1e-6, on(t, 0.8, 2.0)), true) : '0 đồng', 80, 490, { s: 150, max: 900, c: C[tone(fo.net)], t: t, in: 0.7, out: out }); txt(x, (d.live ? 'tạm tính, ' : '') + 'phiên ' + dm(d.date), 84, 566, { s: 48, w: 500, t: t, in: 1.0, out: out });
        if (fo.net20) txt(x, 'Cộng ' + n4 + ' phiên: ' + (fo.net20 > 0 ? 'mua' : 'bán') + ' ròng ' + ty(fo.net20), 80, 1640, { s: 50, w: 600, t: t, in: 2.4, out: out }); if (fo.own != null) txt(x, 'Nước ngoài đang nắm ' + (fo.own < 0.05 ? 'dưới 0,1' : nf(fo.own, 1)) + '% vốn', 80, 1714, { s: 50, w: 600, c: C.soft, t: t, in: 2.6, out: out });
      },
    };

    // 5. Cơ bản: bốn vòng chấm
    const fu = d.fund || {}, K = [fu.pe != null && ['P/E', nf(fu.pe, 1), 'lần', 'ring'], fu.pb != null && ['P/B', nf(fu.pb, 1), 'lần', 'ring'], fu.roe != null && ['ROE', (fu.roe < 0 ? '−' : '') + nf(fu.roe, 1) + '%', fu.roeMed != null ? 'ngành: ' + (fu.roeMed < 0 ? '−' : '') + nf(fu.roeMed, 1) + '%' : '', fu.roe < 0 ? 'down' : 'ring'], fu.div > 0 && ['Cổ tức', nf(fu.div, 1) + '%', 'trên thị giá', 'ring']].filter(Boolean), q5 = Math.ceil(N / Math.max(1, K.length));
    const c5 = (k) => (K.length === 2 ? [k ? 235 : -235, -20] : K.length === 3 && k === 2 ? [0, 240] : [k % 2 ? 235 : -235, k < 2 ? -270 : 240]);
    const s5 = K.length < 2 ? null : {
      id: 'fund', len: 4.9, land: { stage: [0.95, 1390, 556, CX, 1000] },
      cam: (t) => ({ zoom: mix(0.95, 1.01, on(t, 0, 5, E.ss)), yaw: 0.06 * Math.sin(t * 0.9), sy: 1010 }),
      dot: function (i, t, o, r) { const k = Math.floor(i / q5), c = c5(k), u = (i % q5) / q5 * Math.PI * 2 + t * 0.35, v = i * 2.4 + t * 1.6, tilt = 0.95 * Math.exp(-t * 1.1) + 0.12 * Math.sin(t * 1.4 + k), R = 176 + Math.cos(v) * 17, X = Math.cos(u) * R, Y = Math.sin(u) * R, Zz = Math.sin(v) * 17; o.x = c[0] + X; o.y = c[1] + Y * Math.cos(tilt) - Zz * Math.sin(tilt); o.z = Y * Math.sin(tilt) + Zz * Math.cos(tilt); o.r = 4.4; o.c = K[k][3]; o.a = o.z > 60 ? 0.4 : 0.9; o.d = k * 0.25; },
      text: function (x, t) {
        const out = this.len - 0.3; txt(x, 'Chỉ số cơ bản', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out });
        K.forEach(function (r, k) { const c = c5(k), px = CX + c[0], py = 1010 + c[1], a = 0.7 + k * 0.15; txt(x, r[0], px, py - 62, { s: 46, z: 'stage', w: 600, c: C.soft, al: 'center', t: t, in: a, out: out }); num(x, r[1], px, py + 32, { s: 74, max: 270, z: 'stage', al: 'center', t: t, in: a + 0.1, out: out }); txt(x, r[2], px, py + 86, { s: 36, max: 250, z: 'stage', w: 500, c: C.dim, al: 'center', t: t, in: a + 0.25, out: out }); });
        const note = [fu.roe != null && fu.roeMed != null ? 'ROE so với trung vị ngành' : '', fu.quarter ? 'Số ' + fu.quarter : ''].filter(Boolean).join('. ');
        if (note) txt(x, note, CX, 1580, { s: 40, w: 500, c: C.dim, al: 'center', t: t, in: 1.8, out: out, max: 940 });
      },
    };
    const s6 = d.fg ? U.gauge(d.fg, N, 'Sợ hãi & Tham lam của ' + d.symbol, 'So với lịch sử của chính ' + d.symbol + ', thang 0 đến 100') : null;
    const s7 = U.outro(N, 'Bản tin ' + d.symbol + ' tự vẽ từ số liệu ' + (d.live ? 'lúc ' + d.live + ' ngày ' : '') + dmy(d.date), 'Tạo tự động từ số liệu thị trường, chỉ để tham khảo.');
    return U.film({ dots: N, seed: 23, right: when }, [s0, sS, sN, s1, U.maScene(d.ma, N, d.chg), s2, s3, s4, s5, s6, s7].filter(Boolean));
  };
})(typeof window === 'undefined' ? globalThis : window);
