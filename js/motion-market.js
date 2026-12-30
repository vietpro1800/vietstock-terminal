// Bản tin động "Bản tin thị trường" (js/motion.js): dải ngân hà → VN-Index → độ rộng → thanh khoản → ngành → mã kéo / ghìm → khối ngoại → Sợ hãi & Tham lam → kết.
// VST.motionNews.market(d): d từ VST.motionData.market (js/motion-data.js). Cảnh nào thiếu số liệu thì bỏ, không ước lượng.
(function (root) {
  const M = root.VST.motionNews, U = M._, { V: VW, inZone, W, H, CX, CY, C, E, cl, mix, on, sg, nf, sn, dm, dmy, tone, rgba, shade, glow, rr, poly, path, font, txt, num } = U;

  const BOTH = 'Tính cả hai sàn HSX và UPCoM'; // thanh khoản và khối ngoại; độ rộng chỉ tính VN-Index
  M.market = function (d) {
    const B = d.breadth || { up: 0, down: 0, flat: 0, ceil: 0, floor: 0 }, NS = B.up + B.down + B.flat, N = Math.max(1500, NS); // N chấm, NS mã của VN-Index đã có giá; chấm dư chỉ để dựng hình, không có mặt ở cảnh độ rộng
    const when = d.live ? 'Tạm tính ' + d.live + ', ' + dm(d.date) : 'Phiên ' + dmy(d.date);
    const kind = (i) => (i >= NS ? 'soft' : i < B.up ? (i < B.ceil ? 'ceil' : 'up') : i < B.up + B.down ? (i - B.up < B.floor ? 'floor' : 'down') : 'grey');

    // 0. Mở đầu
    const s0 = {
      id: 'intro', len: 4.0, mood: C.accent, land: { stage: [0.95, 1330, 560, CX, 815], foot: [0.95, 100, 700, 80, 1570] },
      cam: (t) => ({ pitch: mix(-1.2, -0.62, on(t, 0, 4.4, E.ss)), yaw: 0.2 + t * 0.07, zoom: mix(0.62, 1.12, on(t, 0, 4.6, E.out)) * 0.94, sy: 815, y: 0 }),
      dot: function (i, t, o, r) { U.galaxy(i, N, t + 3, o, r, mix(0.25, 1, on(t, 0, 1.7, E.out))); o.c = kind(i); if (o.c === 'grey') { o.a *= 0.75; o.r *= 0.85; } },
      scene: function (x, t, P, a) { x.globalCompositeOperation = 'lighter'; const p = P(0, 0, 0); glow(x, p.x, p.y, 420, C.soft, 0.42 * a); x.globalCompositeOperation = 'source-over'; },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, 'Bản tin', 80, 1330, { z: 'foot', s: 148, w: 800, t: t, in: 0.25, out: out });
        txt(x, 'thị trường', 80, 1480, { z: 'foot', s: 148, w: 800, t: t, in: 0.4, out: out });
        txt(x, d.weekday + ', ' + dmy(d.date), 84, 1570, { s: 54, w: 600, c: C.soft, t: t, in: 0.8, out: out });
        if (d.live) txt(x, 'Tạm tính đến ' + d.live + ', phiên đang diễn ra', 84, 1650, { s: 42, w: 500, c: C.dim, t: t, in: 1.3, out: out });
      },
    };

    // 1. VN-Index: máy quay bay dọc đường giá
    const V = d.series.map((b) => b.c), n = V.length, m = U.mapper(V, -455, 455, -250, 190);
    const headAt = (t) => (n - 1) * E.io(sg(t, 0.55, 4.0)), hi = V.indexOf(Math.max.apply(null, V));
    const at = (h) => { const i = Math.min(n - 2, Math.floor(h)), f = h - i; return { x: m.x(h), y: m.y(mix(V[i], V[i + 1], f)), v: mix(V[i], V[i + 1], f) }; };
    const per = N / n;
    const s1 = {
      id: 'index', len: 6.2, land: { stage: [0.9, 1390, 556, CX, 1225] }, mood: C[tone(d.index.chg)], show: 0.45,
      cam: function (t) { const h = at(headAt(t)), k = 1 - on(t, 3.0, 4.7, E.io); return { x: (h.x + 40) * k, y: mix(35, h.y + 60, k), zoom: mix(1, 2.0, k), yaw: -0.62 * k, pitch: 0.1 * k, sy: 1080 }; },
      dot: function (i, t, o, r) {
        const c = Math.min(n - 1, Math.floor(i / per)), row = i - Math.ceil(c * per), hd = headAt(t);
        o.x = m.x(c); o.y = m.y(V[c]) + 24 + row * 25 * Math.min(1, 17 / per); o.z = Math.sin(c * 0.22 + t * 1.7) * 12;
        const seen = cl((hd - c) / 2 + 1); o.r = 4.2; o.c = c === n - 1 ? tone(d.index.chg) : 'accent'; o.a = seen * Math.max(0.08, 0.95 - row * 0.048 * Math.min(1, 17 / per)); o.d = c / n;
        if (seen < 1) { o.y += (1 - seen) * 160; o.z += (1 - seen) * (r[0] - 0.5) * 500; }
      },
      scene: function (x, t, P, a) {
        const hd = headAt(t), pts = []; for (let i = 0; i <= Math.floor(hd); i++) pts.push(P(m.x(i), m.y(V[i]), 0)); const e = at(hd); pts.push(P(e.x, e.y, 0));
        const pp = pts.filter(Boolean), h = pp[pp.length - 1], c = C[tone(d.index.chg)];
        x.globalCompositeOperation = 'lighter'; path(x, pp, C.accent, 30 * Math.min(1.6, h.s), 0.16 * a); path(x, pp, C.accent, 13 * Math.min(1.6, h.s), 0.4 * a);
        const pul = 1 + 0.25 * Math.sin(t * 6); glow(x, h.x, h.y, 150 * pul, t > 3.9 ? c : C.soft, 0.75 * a); x.globalCompositeOperation = 'source-over';
        path(x, pp, C.core, 5.5 * Math.min(1.6, h.s), a);
        x.beginPath(); x.arc(h.x, h.y, 13, 0, 7); x.fillStyle = rgba(C.white, a); x.fill();
      },
      over: function (x, t, P, a) {
        const hd = headAt(t), q = on(hd, hi + 1, hi + 4, E.out) * a;
        if (q > 0) { const p = P(m.x(hi), m.y(V[hi]), 0); if (p) { const k = Math.min(1.25, p.s); x.globalAlpha = q; x.textAlign = 'center'; font(x, 36 * k, 700); x.fillStyle = C.text; x.fillText(nf(V[hi], 0), p.x + 30 * k, p.y - 34 * k); font(x, 30 * k, 500); x.fillStyle = C.dim; x.fillText(dm(d.series[hi].d), p.x + 30 * k, p.y - 74 * k); x.globalAlpha = 1; } }
        let last = d.series[0].d.slice(5, 7);
        d.series.forEach(function (b, i) { const mo = b.d.slice(5, 7); if (mo === last) return; last = mo; const p = P(m.x(i), 640, 0), k = on(t, 4.4 + i * 0.004, 5.0) * a; if (k > 0 && p) { x.globalAlpha = k; font(x, 34, 500); x.textAlign = 'center'; x.fillStyle = C.dim; x.fillText('T' + +mo, p.x, p.y); x.globalAlpha = 1; } });
      },
      text: function (x, t) {
        const out = this.len - 0.3, hd = headAt(t), fin = t > 4.0, c = C[tone(d.index.chg)], i = Math.round(hd);
        txt(x, d.index.name, 80, 300, { s: 60, w: 700, c: C.soft, t: t, in: 0.35, out: out });
        num(x, dm(d.series[i].d), W - 80, 300, { s: 50, w: 600, c: C.dim, al: 'right', t: t, in: 0.5, out: out });
        num(x, nf(V[i], 2), 76, 470, { s: 176, t: t, in: 0.5, out: out, c: fin ? c : null });
        txt(x, sn(d.index.chg, 2) + ' điểm (' + sn(d.index.pct, 2) + '%)', 80, 562, { s: 64, w: 700, c: c, t: t, in: 4.05, out: out });
        const pos = (d.index.price - d.index.low) / (d.index.high - d.index.low);
        if (d.index.high > d.index.low) txt(x, pos >= 0.8 ? (d.live ? 'Đang gần' : 'Đóng cửa gần') + ' mức cao nhất phiên' : pos <= 0.2 ? (d.live ? 'Đang gần' : 'Đóng cửa gần') + ' mức thấp nhất phiên' : 'Dao động ' + nf(d.index.low, 0) + ' đến ' + nf(d.index.high, 0), 80, 636, { s: 46, w: 500, t: t, in: 4.4, out: out });
      },
    };

    // 2. Độ rộng: các chấm về ba khối
    // Ô vuông co theo số mã (hai khối tăng, giảm cùng cỡ ô để so được bằng mắt) để phiên nghiêng hẳn một phía (vd. hơn 1.000 mã giảm) vẫn nằm gọn trong khung.
    const tile = (k, w, h, max) => { const s = Math.min(max, Math.sqrt(w * h / Math.max(1, k)) * 0.985); return { s: s, col: Math.max(1, Math.floor(w / s)) }; };
    const t0 = tile(Math.max(B.up, B.down), 425, 425, 31), tl = [t0, t0, tile(B.flat, 922, 476, 33)];
    const s2 = !(B.up + B.down) ? null : {
      id: 'breadth', len: 4.6, mood: C.mBreadth, land: { stage: [0.88, 1390, 556, CX, 1185] },
      cam: (t) => ({ yaw: 0.34 * Math.cos(t * 0.85) * Math.exp(-t * 0.25), pitch: 0.12 * Math.exp(-t * 0.7), zoom: mix(0.96, 1.02, on(t, 0, 5, E.ss)) }),
      dot: function (i, t, o, r) {
        const grp = i < B.up ? 0 : i < B.up + B.down ? 1 : 2, k = i - [0, B.up, B.up + B.down][grp], col = tl[grp].col, s = tl[grp].s;
        if (i >= NS) { o.a = 0; o.x = (r[0] - 0.5) * 900; o.y = 1100; return; }
        if (grp < 2) { o.x = (grp ? 58 : -458) + (k % col) * s; o.y = 170 - Math.floor(k / col) * s; o.r = 7.6 * s / 25; }
        else { o.x = -450 + (k % col) * s; o.y = 752 - Math.floor(k / col) * s; o.r = 5.2 * s / 22.5; }
        o.z = Math.sin(o.x * 0.012 + o.y * 0.01 + t * 2.4) * 16; o.c = kind(i); o.d = cl(Math.floor(k / col) / 22) * 0.9 + r[0] * 0.1; if (grp === 2) o.a = 0.9;
      },
      text: function (x, t) {
        const out = this.len - 0.3, r = B.up / Math.max(1, B.down), c = (a) => Math.round(a * on(t, 0.5, 2.0, E.out));
        txt(x, r >= 2 ? 'Sắc xanh lan rộng' : r >= 1.2 ? 'Bên mua nhỉnh hơn' : r > 0.83 ? 'Độ rộng khá cân bằng' : r > 0.5 ? 'Bên bán nhỉnh hơn' : 'Sắc đỏ chiếm ưu thế', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 });
        txt(x, 'Các mã trong VN-Index', 80, 372, { s: 42, w: 500, c: C.dim, t: t, in: 0.6, out: out, max: 920 });
        num(x, nf(c(B.up)), 80, 524, { s: 150, max: 440, c: C.up, t: t, in: 0.5, out: out }); txt(x, 'mã tăng', 84, 592, { s: 48, w: 600, c: C.up, t: t, in: 0.8, out: out });
        num(x, nf(c(B.down)), 596, 524, { s: 150, max: 440, c: C.down, t: t, in: 0.6, out: out }); txt(x, 'mã giảm', 600, 592, { s: 48, w: 600, c: C.down, t: t, in: 0.9, out: out });
        txt(x, B.ceil + ' mã trần', 84, 1206, { s: 42, w: 600, c: C.ceil, t: t, in: 1.7, out: out }); txt(x, B.floor + ' mã sàn', 600, 1206, { s: 42, w: 600, c: C.floor, t: t, in: 1.8, out: out });
        txt(x, nf(B.flat) + (d.approx ? ' mã đứng giá, tính trên ' + nf(NS) + ' mã đang nhận giá' : d.live ? ' mã đứng giá' : ' mã đứng giá hoặc không khớp lệnh'), 84, 1812, { s: 42, w: 600, max: 930, c: C.dim, t: t, in: 2.1, out: out });
      },
    };

    // 3. Thanh khoản: bình chứa, đầy = trung bình 20 phiên
    const avg = d.value && d.value.avg > 0 ? d.value.avg : null, R0 = avg ? d.value.today / avg : 0.72, TW = 640, TH = 640, ty = 70, sp = Math.sqrt(TW * TH * Math.min(1, R0) / N), cols = Math.floor(TW / sp);
    const level = (t) => Math.min(1.04, R0) * on(t, 0.5, 2.3, E.io), slosh = (t) => 46 * Math.exp(-Math.max(0, t - 0.8) * 0.75) * Math.sin(t * 4.6);
    const surf = (px, t) => slosh(t) * (px / (TW / 2)) + Math.sin(px * 0.013 + t * 3.1) * 9 + Math.sin(px * 0.027 - t * 2.2) * 5;
    const s3 = !(d.value && d.value.today > 0) ? null : {
      id: 'value', len: avg ? 4.5 : 3.6, land: { stage: [1.08, 1390, 552, CX, 1005], foot: [0.82, 100, 900, 80, 1606] }, mood: C.mValue,
      cam: (t) => ({ yaw: -0.22 * Math.cos(t * 0.7), zoom: mix(0.97, 1.03, on(t, 0, 4.7, E.ss)) }),
      dot: function (i, t, o, r) {
        const row = Math.floor(i / cols), q = row * cols / N, lv = level(t) * TH, px = -TW / 2 + sp / 2 + (i % cols) * sp + Math.sin(t * 1.3 + row * 0.4) * 5;
        o.x = px; o.y = ty + TH / 2 - 8 - q * (lv - 16) + surf(px, t) * q; o.z = (r[2] - 0.5) * 150; o.r = 3.6 + r[1] * 2; o.c = r[3] > 0.72 ? 'water' : 'accent'; o.a = 0.42 + 0.4 * q; o.d = 1 - q;
      },
      scene: function (x, t, P, a) {
        const lv = level(t) * TH, top = [], b = ty + TH / 2;
        for (let i = 0; i <= 40; i++) { const px = -TW / 2 + i / 40 * TW; top.push(P(px, b - lv + surf(px, t), 0)); }
        const g = x.createLinearGradient(0, top[20].y, 0, P(0, b, 0).y); g.addColorStop(0, rgba(C.water, 0.34 * a)); g.addColorStop(1, rgba(C.water2, 0.2 * a));
        if (lv > 20) { poly(x, top.concat([P(TW / 2, b, 0), P(-TW / 2, b, 0)]), g); path(x, top, C.waterTop, 5, 0.9 * a); }
        [[-90, 0.22], [90, 0.6]].reverse().forEach((z) => { const q = [P(-TW / 2, b - TH, z[0]), P(-TW / 2, b, z[0]), P(TW / 2, b, z[0]), P(TW / 2, b - TH, z[0])]; path(x, q, C.glass, 3, z[1] * a); });
        if (!avg) return;
        const l = P(-TW / 2, b - TH, -90), r = P(TW / 2, b - TH, -90), e = on(t, 0.8, 1.5); x.setLineDash([14, 12]); path(x, [l, { x: mix(l.x, r.x, e), y: mix(l.y, r.y, e) }], C.line, 3, 0.8 * a); x.setLineDash([]);
      },
      text: function (x, t) {
        const out = this.len - 0.3, k = (R0 - 1) * 100;
        txt(x, !avg ? 'Thanh khoản' : k < -15 ? 'Thanh khoản thấp' : k > 15 ? 'Thanh khoản cao' : 'Thanh khoản quanh trung bình', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 });
        if (avg) txt(x, (d.live ? 'Trung bình 20 phiên tới giờ này: ' : 'Trung bình 20 phiên: ') + nf(avg) + ' tỷ', CX, R0 > 0.97 ? 612 : 652, { s: 42, z: 'stage', w: 600, c: C.text, al: 'center', t: t, in: 0.9, out: out });
        const e = on(t, 0.7, 1.4) * (1 - on(t, out, out + 0.28)); inZone(x, 'stage', function () { x.globalAlpha = 1; glow(x, CX, 1090, 420, C.plate, 0.8 * e); });
        num(x, nf(d.value.today * on(t, 0.6, 2.2, E.out)), CX, 1130, { s: 190, max: 620, al: 'center', t: t, in: 0.6, out: out });
        txt(x, d.live ? 'tỷ đồng đến lúc này' : 'tỷ đồng khớp lệnh', CX, 1206, { s: 50, w: 600, al: 'center', t: t, in: 0.9, out: out });
        txt(x, BOTH, CX, avg ? 1690 : 1606, { s: 42, w: 500, c: C.dim, al: 'center', t: t, in: avg ? 2.6 : 1.2, out: out });
        if (!avg) return;
        num(x, sn(k, 0, '%'), CX, 1530, { s: 150, c: k < 0 ? C.down : C.up, al: 'center', t: t, in: 2.2, out: out, pop: 1 });
        txt(x, d.live ? 'so với cùng giờ của 20 phiên trước' : 'so với trung bình 20 phiên', CX, 1606, { s: 48, w: 500, al: 'center', t: t, in: 2.4, out: out });
      },
    };

    // 4. Ngành: dãy cột 3D, máy quay lướt từ ngành mạnh nhất tới ngành yếu nhất
    const all = (d.sectors || []).filter((s) => s.pct != null && s.value > 0), tot = all.reduce((a, s) => a + s.value, 0), sec = all.filter((s) => s.value >= tot * 0.005).sort((a, b) => b.pct - a.pct), ns = sec.length, thin = all.length - ns;
    const GX = 268, sx = (i) => (i - (ns - 1) / 2) * GX, PH = 367 / Math.max(1, Math.max.apply(null, sec.map((s) => Math.abs(s.pct)).concat(1)));
    const big = all.slice().sort((a, b) => b.value - a.value).slice(0, 2), upA = ns && sec[0].pct > 0, dnB = ns && sec[ns - 1].pct < 0; // cả thị trường cùng chiều thì đổi tiêu đề và góc nhìn
    const focus = (t) => mix(mix(0.85, 1.15, sg(t, 0.4, 3.1)), mix(ns - 2.15, ns - 1.85, sg(t, 3.6, 6.6)), E.io(sg(t, 2.75, 4.05)));
    const grow = (i, t) => { const a = 0.55 + Math.min(i, 3) * 0.16; return E.back(sg(t, a, a + 0.9)); };
    const s4 = ns < 4 ? null : {
      id: 'sector', len: 6.5, land: { stage: [0.95, 1400, 552, CX, 1010] }, mood: C.mSector, swirl: 120,
      cam: function (t) { const f = focus(t), k = E.io(sg(t, 2.75, 4.05)); return { x: sx(f), y: mix(upA ? -120 : 130, dnB ? 130 : -120, k), zoom: 1.08 - 0.3 * Math.sin(Math.PI * k), yaw: mix(0.3, -0.3, k), pitch: mix(upA ? 0.13 : -0.1, dnB ? -0.1 : 0.13, k), sy: 1010 }; },
      dot: function (i, t, o, r) { const c = 86, a = i % c, b = Math.floor(i / c); o.x = (a - c / 2 + 0.5) * 54; o.z = (b - 8) * 62; o.y = Math.sin(o.x * 0.006 + t * 2) * Math.cos(o.z * 0.008 + t) * 7; o.r = 3.6; o.c = 'soft'; o.a = 0.5; },
      scene: function (x, t, P, a, cm) {
        const l = sec.map((s, i) => ({ s: s, i: i, d: (P(sx(i), 0, 0) || { d: 9e9 }).d })).sort((p, q) => q.d - p.d);
        l.forEach(function (q) {
          const h = -q.s.pct * PH * grow(q.i, t), X = sx(q.i), w = 62, col = C[tone(q.s.pct)], v = (dx, y, dz) => P(X + dx * w, y, dz * w);
          const p = P(X, 0, 0); if (!p || p.x < VW.x0 - 300 || p.x > VW.x1 + 300) return;
          const y0 = 0, y1 = Math.abs(h) < 7 ? (q.s.pct >= 0 ? -7 : 7) : h;
          x.globalCompositeOperation = 'lighter'; glow(x, p.x, p.y, 170 * p.s, col, 0.3 * a); x.globalCompositeOperation = 'source-over';
          const side = cm.yaw - 0 > 0 ? 1 : -1; // mặt bên nhìn thấy
          const g = x.createLinearGradient(0, (v(0, y1, -1) || p).y, 0, p.y); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(shade(col, 0.4), 0.92 * a));
          const g2 = x.createLinearGradient(0, (v(0, y1, -1) || p).y, 0, p.y); g2.addColorStop(0, rgba(shade(col, 0.62), a)); g2.addColorStop(1, rgba(shade(col, 0.22), 0.92 * a));
          const vis = (P(X + side * w, 0, w) || p).x * side > (P(X + side * w, 0, -w) || p).x * side ? side : -side;
          poly(x, [v(vis, y0, -1), v(vis, y1, -1), v(vis, y1, 1), v(vis, y0, 1)], g2);
          poly(x, [v(-1, y1, -1), v(1, y1, -1), v(1, y1, 1), v(-1, y1, 1)], rgba(shade(col, 1.45), a));
          poly(x, [v(-1, y0, -1), v(1, y0, -1), v(1, y1, -1), v(-1, y1, -1)], g, rgba(C.white, 0.25 * a), 1.5);
        });
      },
      over: function (x, t, P, a) {
        sec.forEach(function (s, i) {
          const X = sx(i), y = -s.pct * PH * grow(i, t), up = s.pct >= 0, p = P(X, y, -62); if (!p) return;
          const k = (1 - 0.95 * Math.sin(Math.PI * E.io(sg(t, 2.75, 4.05)))) * cl(1.75 - Math.abs(p.x - CX) / 340) * a * cl((t - 0.8 - Math.min(i, 3) * 0.16) * 3) ; if (k <= 0.02) return;
          x.globalAlpha = k; x.textAlign = 'center';
          font(x, 34, 600); const ls = wrap(x, s.name, 275), b = up ? p.y - 34 - (ls.length - 1) * 42 : p.y + 128;
          x.fillStyle = C.text; ls.forEach((q, j) => x.fillText(q, p.x, b + j * 42));
          font(x, 66, 800); x.fillStyle = C[tone(s.pct)]; x.fillText(sn(s.pct * cl((t - 0.6) / 1.2), 2, '%'), p.x, up ? b - 46 : p.y + 78);
          x.globalAlpha = 1; x.textAlign = 'left';
        });
      },
      text: function (x, t) {
        const out = this.len - 0.3;
        txt(x, upA ? 'Ngành tăng tốt nhất' : 'Ngành giảm ít nhất', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: 2.95, max: 920 });
        txt(x, dnB ? 'Ngành giảm sâu nhất' : 'Ngành tăng ít nhất', 80, 310, { s: 78, w: 800, t: t, in: 3.5, out: out, max: 920 });
        txt(x, 'Tiền tập trung ở', 80, 1610, { s: 42, w: 500, c: C.dim, t: t, in: 1.1, out: out });
        txt(x, big.map((s) => s.name + ' ' + nf(s.value / tot * 100, 0) + '%').join(', '), 80, 1676, { s: 52, w: 700, t: t, in: 1.3, out: out, max: 920 });
        if (thin) txt(x, 'Không tính ' + thin + ' ngành giao dịch dưới 0,5% thanh khoản', 80, 1762, { s: 36, w: 500, c: C.dim, t: t, in: 1.6, out: out, max: 920 });
      },
    };

    // 5. Mã kéo (bóng bay) và mã ghìm (quả nặng); diện tích bóng = số điểm đóng góp
    const iu = ((d.impact && d.impact.up) || []).slice(0, 4), id = ((d.impact && d.impact.down) || []).slice(0, 4);
    const mx = Math.max.apply(null, iu.concat(id).map((r) => Math.abs(r[1])).concat(1e-6)), rad = (v) => Math.max(76, 176 * Math.sqrt(Math.abs(v) / mx));
    const orbs = iu.map((r, i) => ({ s: r[0], v: r[1], r: rad(r[1]), x: [-190, 215, -330, 90][i], y: [-330, -250, -60, -30][i] }))
      .concat(id.map((r, i) => ({ s: r[0], v: r[1], r: rad(r[1]), x: [-250, 20, 280, -70][i], y: [420, 520, 410, 700][i] })));
    // Bóng to nhỏ tùy phiên: đẩy nhau ra cho khỏi đè, giữ trong khung và không chạm vạch VN-Index ở giữa.
    for (let q = 0; q < 240; q++) {
      orbs.forEach(function (a, i) { orbs.forEach(function (b, j) { if (j <= i || (a.v > 0) !== (b.v > 0)) return; const dx = b.x - a.x, dy = b.y - a.y, h = Math.hypot(dx, dy) || 1, m = a.r + b.r + 16 - h; if (m > 0) { a.x -= dx / h * m / 2; a.y -= dy / h * m / 2; b.x += dx / h * m / 2; b.y += dy / h * m / 2; } }); });
      orbs.forEach(function (o) { const x = 500 - o.r; o.x = Math.max(-x, Math.min(x, o.x)); if (o.v > 0) o.y = Math.max(-545 + o.r, Math.min(110 - o.r, o.y)); else o.y = Math.max(290 + o.r, Math.min(850 - o.r, o.y)); });
    }
    const pillY = 200, area = orbs.reduce((a, o) => a + o.r * o.r, 0); let cum = 0; orbs.forEach((o) => { o.i0 = Math.round(cum / area * N); cum += o.r * o.r; o.i1 = Math.round(cum / area * N); });
    const pos = (o, t) => { const e = E.back(sg(t, 0.35, 1.5)), w = Math.sin(t * 1.5 + o.x) * 12; return { x: o.x * mix(0.5, 1, e) + Math.sin(t * 0.9 + o.y) * 9, y: mix(pillY, o.y, e) + w * (o.v > 0 ? 1 : 0.5) }; };
    const s5 = orbs.length < 4 ? null : {
      id: 'impact', len: 4.9, land: { stage: [0.73, 1390, 560, CX, 1110] }, mood: C.mImpact, swirl: 150,
      cam: (t) => ({ yaw: 0.1 * Math.sin(t * 0.8), zoom: mix(0.95, 1, on(t, 0, 3)) }),
      dot: function (i, t, o, r) {
        const b = orbs.find((q) => i < q.i1) || orbs[orbs.length - 1], k = i - b.i0, m0 = b.i1 - b.i0, p = pos(b, t), yy = 1 - 2 * (k + 0.5) / m0, rr0 = Math.sqrt(1 - yy * yy), th = k * 2.39996 + t * 0.7, R = b.r * 0.93;
        o.x = p.x + Math.cos(th) * rr0 * R; o.y = p.y + yy * R; o.z = Math.sin(th) * rr0 * R; o.r = 4.6; o.c = tone(b.v); o.a = o.z > 0 ? 0.28 : 0.6;
      },
      scene: function (x, t, P, a) {
        const c = P(0, pillY, 0);
        orbs.forEach(function (b) {
          const p = pos(b, t), q = P(p.x, p.y, 0), up = b.v > 0, col = C[tone(b.v)], e = P(p.x, p.y + (up ? b.r : -b.r), 0), s = P(b.x * 0.55, pillY + (up ? -56 : 56), 0);
          x.beginPath(); x.moveTo(s.x, s.y); x.bezierCurveTo(s.x, mix(s.y, e.y, 0.5), e.x + Math.sin(t * 2 + b.x) * 14, mix(s.y, e.y, 0.5), e.x, e.y); x.strokeStyle = rgba(col, 0.65 * a); x.lineWidth = 3; x.stroke();
          const g = x.createRadialGradient(q.x - b.r * 0.35, q.y - b.r * 0.4, b.r * 0.1, q.x, q.y, b.r); g.addColorStop(0, rgba(col, 0.62 * a)); g.addColorStop(0.7, rgba(shade(col, 0.45), 0.55 * a)); g.addColorStop(1, rgba(col, 0.75 * a));
          x.beginPath(); x.arc(q.x, q.y, b.r * q.s, 0, 7); x.fillStyle = g; x.fill();
        });
      },
      over: function (x, t, P, a) {
        orbs.forEach(function (b, i) {
          const p = pos(b, t), q = P(p.x, p.y, 0), k = on(t, 0.9 + i * 0.09, 1.5 + i * 0.09) * a, s = mix(46, 78, (b.r - 76) / 100);
          glow(x, q.x, q.y, b.r * 0.95, C.plate, 0.62 * k); x.globalAlpha = k; x.textAlign = 'center'; font(x, s, 800); x.fillStyle = C.white; x.fillText(b.s, q.x, q.y + s * 0.08); font(x, s * 0.8, 700); x.fillText(sn(b.v, 2), q.x, q.y + s * 0.95); x.globalAlpha = 1;
        });
        const c = P(0, pillY, 0); font(x, 50, 700); const w = x.measureText('VN-Index ' + sn(d.index.chg, 2) + ' điểm').width + 110; rr(x, c.x - w / 2, c.y - 56, w, 112, 56); x.fillStyle = rgba(C.panel, 0.96 * a); x.fill(); x.strokeStyle = rgba(C[tone(d.index.chg)], 0.9 * a); x.lineWidth = 3; x.stroke();
        x.globalAlpha = a; x.textAlign = 'center'; font(x, 50, 700); x.fillStyle = C.text; x.fillText('VN-Index ' + sn(d.index.chg, 2) + ' điểm', c.x, c.y + 18); x.globalAlpha = 1; x.textAlign = 'left';
      },
      text: function (x, t) { txt(x, 'Mã kéo và mã ghìm', 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: this.len - 0.3, max: 920 }); txt(x, 'Số điểm mỗi mã đóng góp vào VN-Index', 80, 378, { s: 42, w: 500, c: C.dim, t: t, in: 0.6, out: this.len - 0.3, max: 920 }); },
    };

    // 6. Khối ngoại: quả cầu và hai dòng tiền
    const fo = d.foreign || {}, hasF = fo.buy + fo.sell > 0, NG = Math.round(N * 0.6), NB = hasF ? Math.round((N - NG) * fo.buy / (fo.buy + fo.sell)) : 0, gy = -270, GR = 270;
    const s6 = !hasF ? null : {
      id: 'foreign', len: 5.6, land: { stage: [1.04, 1372, 565, CX, 830], foot: [0.82, 100, 900, 80, 1690] }, mood: fo.net > 0 ? C.mBuy : C.mSell,
      cam: (t) => ({ yaw: 0.05 * Math.sin(t), zoom: mix(0.95, 1.02, on(t, 0, 6, E.ss)) }),
      dot: function (i, t, o, r) {
        if (i < NG) { const y = 1 - 2 * (i + 0.5) / NG, q = Math.sqrt(1 - y * y), th = i * 2.39996 + t * 0.55; o.x = Math.cos(th) * q * GR; o.y = gy + y * GR; o.z = Math.sin(th) * q * GR; o.r = 4.4; o.c = 'soft'; o.a = o.z > 0 ? 0.2 : 0.85; return; }
        const buy = i < NG + NB, p = ((r[0] + t * (0.26 + r[1] * 0.1)) % 1), q = buy ? p : 1 - p, sd = buy ? -1 : 1, w = 26 + 36 * q;
        const bx = Math.pow(1 - q, 2) * 200 + 2 * q * (1 - q) * 450 + q * q * 330, by = Math.pow(1 - q, 2) * (gy + 60) + 2 * q * (1 - q) * (gy + 120) + q * q * 190;
        o.x = sd * bx + (r[2] - 0.5) * w * 2; o.y = by + (r[3] - 0.5) * 18; o.z = -60 + (r[3] - 0.5) * 90; o.r = 6; o.c = buy ? 'up' : 'down'; o.a = cl(Math.min(p, 1 - p) * 7);
      },
      scene: function (x, t, P, a) { const p = P(0, gy, 0); x.globalCompositeOperation = 'lighter'; glow(x, p.x, p.y, 430, C.globe, 0.55 * a); x.globalCompositeOperation = 'source-over'; },
      text: function (x, t) {
        const out = this.len - 0.3, up = fo.net > 0, nm = up ? 'mua ròng' : 'bán ròng', top = fo.top || { buy: [], sell: [] };
        const bal = Math.abs(fo.net) < 10; // dưới 10 tỷ coi là cân bằng, như bản tin chữ
        txt(x, bal ? 'Khối ngoại khá cân bằng' : 'Khối ngoại ' + nm, 80, 310, { s: 78, w: 800, t: t, in: 0.35, out: out, max: 920 });
        [['Mua', fo.buy, 'up', 210], ['Bán', fo.sell, 'down', 870]].forEach(function (r, i) { txt(x, r[0] + ' ' + nf(r[1]) + ' tỷ', r[3], 1216, { s: 46, w: 700, c: C[r[2]], al: 'center', t: t, in: 0.9 + i * 0.12, out: out }); });
        num(x, sn(fo.net * on(t, 0.8, 2.2, E.out), 0) + ' tỷ', CX, 1110, { s: 132, max: 500, c: C[tone(fo.net)], al: 'center', t: t, in: 0.8, out: out });
        if (!bal && Math.abs(fo.streak) > 1) txt(x, 'Phiên thứ ' + Math.abs(fo.streak) + ' liên tiếp ' + nm, CX, 1312, { s: 50, w: 600, z: 'foot', al: 'center', t: t, in: 1.7, out: out });
        [top.buy, top.sell].forEach(function (l, j) { l.slice(0, 3).forEach(function (r, i) { const px = j ? 610 : 110, a = 2.0 + i * 0.14 + j * 0.07, y = 1410 + i * 72; txt(x, r[0], px - (VW.wide ? 30 : 0), y, { s: 52, w: 800, z: 'foot', t: t, in: a, out: out }); num(x, sn(r[1], 0) + ' tỷ', px + 360, y, { s: 50, w: 700, max: 222, z: 'foot', c: C[tone(r[1])], al: 'right', t: t, in: a, out: out }); }); });
        if (fo.net20) txt(x, 'Cộng 20 phiên: ' + (fo.net20 > 0 ? 'mua' : 'bán') + ' ròng ' + nf(fo.net20) + ' tỷ', CX, 1690, { s: 46, w: 600, c: C.dim, al: 'center', t: t, in: 2.9, out: out });
        txt(x, BOTH, CX, fo.net20 ? 1762 : 1690, { s: 42, w: 500, c: C.dim, al: 'center', t: t, in: 3.0, out: out });
      },
    };

    const s7 = d.fg ? U.gauge(d.fg, N, 'Sợ hãi & Tham lam', 'Thang 0 đến 100') : null;
    const s8 = U.outro(N, 'Bản tin tự vẽ từ số liệu ' + (d.live ? 'lúc ' + d.live + ' ngày ' : 'phiên ') + dmy(d.date), 'Tạo tự động từ số liệu thị trường, chỉ để tham khảo.');
    return U.film({ dots: N, seed: 11, right: when, air: d.index.pct }, [s0, s1, U.maScene(d.ma, N, d.index.chg), s2, s3, s4, s5, s6, s7, s8].filter(Boolean));
  };
  function wrap(x, s, w) { // tối đa 2 dòng, chia cho hai dòng dài gần bằng nhau
    if (x.measureText(s).width <= w) return [s];
    const k = s.split(' '); let best = [s], bw = 1e9;
    for (let i = 1; i < k.length; i++) { const a = k.slice(0, i).join(' '), b = k.slice(i).join(' '), m = Math.max(x.measureText(a).width, x.measureText(b).width); if (m < bw) { bw = m; best = [a, b]; } }
    return best;
  }
  U.wrap = wrap;
})(typeof window === 'undefined' ? globalThis : window);
