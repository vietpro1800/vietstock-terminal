// Cờ vua: luật đủ (nhập thành, bắt tốt qua đường, phong cấp, hết nước đi, lặp ba lần, 50 nước, không đủ quân) và điểm thế cờ cho máy đánh.
// Bàn 0x88: ô = hàng * 16 + cột, hàng 0 là hàng 1 của Trắng. Quân: 1 tốt, 2 mã, 3 tượng, 4 xe, 5 hậu, 6 vua; quân Đen cộng 8.
// Nước đi là một số nguyên: từ | tới << 7 | phong << 14 | loại << 17 (loại 1 bắt qua đường, 2 nhập thành, 3 tốt đi hai ô).
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const DIR = { 2: [33, 31, 18, 14, -33, -31, -18, -14], 3: [17, 15, -17, -15], 4: [16, 1, -16, -1], 5: [17, 15, -17, -15, 16, 1, -16, -1], 6: [17, 15, -17, -15, 16, 1, -16, -1] };
  const D = [null, null].concat([2, 3, 4, 5, 6].map((t) => Int8Array.from(DIR[t])));
  const [ZA, ZB] = V.duel.hashKeys(16 * 128 + 32 + 2, 20261227);
  const ZC = 2048, ZE = 2048 + 16, ZS = 2048 + 32;
  // Quyền nhập thành mất khi quân rời hoặc bị bắt ở các ô này. 1 Trắng gần, 2 Trắng xa, 4 Đen gần, 8 Đen xa.
  const CR = new Uint8Array(128).fill(15);
  CR[4] = 12; CR[7] = 14; CR[0] = 13; CR[116] = 3; CR[119] = 11; CR[112] = 7;

  // ---------- Bảng điểm vị trí (tự đặt, đơn vị 1/100 tốt; hàng 1 → 8, cột a → d, cột e → h đối xứng) ----------
  const MG = [0, 88, 325, 342, 485, 985, 0], EG = [0, 112, 295, 318, 545, 975, 0];
  const T = {
    1: [[0, 0, 0, 0, 2, 6, 2, -16, 0, 2, 6, 4, -4, -2, 10, 24, 2, 6, 12, 30, 12, 20, 34, 42, 45, 55, 60, 66, 0, 0, 0, 0],
      [0, 0, 0, 0, 4, 2, 2, 4, 2, 2, 0, 2, 8, 6, 0, -2, 22, 20, 12, 6, 50, 46, 38, 32, 92, 88, 80, 76, 0, 0, 0, 0]],
    2: [[-60, -22, -26, -18, -24, -18, 0, 4, -14, 4, 12, 16, -6, 8, 18, 24, 0, 14, 28, 34, -6, 22, 36, 42, -20, -8, 20, 24, -90, -40, -24, -14],
      [-40, -28, -18, -12, -24, -10, -4, 2, -14, -2, 8, 16, -8, 6, 18, 26, -6, 8, 20, 28, -14, 0, 12, 18, -26, -14, -4, 4, -54, -34, -20, -14]],
    3: [[-12, -6, -16, -12, 8, 18, 8, 6, 4, 14, 14, 12, 0, 8, 14, 24, -4, 10, 18, 28, -2, 14, 20, 18, -18, 2, -4, -4, -24, -12, -22, -18],
      [-16, -10, -10, -6, -10, -6, 0, 4, -6, 2, 10, 12, -4, 4, 12, 16, -2, 6, 12, 16, 0, 4, 8, 8, -8, -2, 2, 2, -14, -10, -8, -6]],
    4: [[-8, -4, 8, 16, -28, -8, -4, 2, -24, -8, -4, 0, -20, -8, -4, 4, -12, 0, 10, 14, 0, 12, 18, 22, 22, 26, 34, 40, 16, 20, 18, 22],
      [-4, 0, 2, 2, -6, -4, 0, 0, -2, 0, 0, 0, 4, 6, 6, 4, 8, 8, 8, 6, 10, 10, 8, 8, 14, 14, 12, 10, 14, 14, 14, 12]],
    5: [[-8, -10, -4, 6, -14, -2, 8, 6, -6, 2, 2, 0, -6, -4, -2, -4, -10, -6, 0, 0, -2, 0, 10, 14, -8, -18, 6, 6, 0, 8, 14, 16],
      [-30, -26, -22, -14, -22, -18, -10, -4, -12, 0, 8, 10, -4, 12, 20, 28, 2, 16, 26, 36, -4, 8, 24, 34, -6, 12, 22, 30, -6, 8, 14, 18]],
    6: [[24, 40, 12, -8, 16, 12, -14, -28, -16, -18, -30, -40, -34, -34, -44, -54, -44, -44, -54, -64, -50, -50, -60, -70, -60, -60, -68, -76, -66, -66, -74, -80],
      [-52, -34, -22, -20, -28, -12, 0, 6, -16, 0, 12, 20, -12, 6, 22, 30, -4, 16, 28, 34, 2, 22, 30, 32, -10, 14, 18, 20, -50, -24, -14, -12]],
  };
  const PM = new Int16Array(16 * 128), PE = new Int16Array(16 * 128); // cộng cả giá quân, dương cho Trắng, âm cho Đen
  for (let t = 1; t <= 6; t++) for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const i = r * 4 + (f < 4 ? f : 7 - f), w = r * 16 + f, b = (7 - r) * 16 + f;
    PM[t * 128 + w] = MG[t] + T[t][0][i]; PE[t * 128 + w] = EG[t] + T[t][1][i];
    PM[(t + 8) * 128 + b] = -PM[t * 128 + w]; PE[(t + 8) * 128 + b] = -PE[t * 128 + w];
  }
  const PH = [0, 0, 1, 1, 2, 4, 0], PASS_M = [0, 0, 4, 10, 24, 48, 80, 0], PASS_E = [0, 8, 14, 30, 56, 100, 160, 0];
  const VAL = [0, 100, 325, 335, 500, 975, 20000];
  const MOB_M = [0, 0, 4, 4, 2, 1, 0], MOB_E = [0, 0, 3, 4, 4, 3, 0], MOB_0 = [0, 0, 4, 6, 6, 12, 0], ATT = [0, 0, 9, 8, 12, 16, 0];

  function Pos() {
    this.b = new Uint8Array(128); this.kq = [4, 116]; this.side = 0; this.cr = 15; this.ep = -1; this.half = 0;
    this.h1 = 0; this.h2 = 0; this.mg = 0; this.eg = 0; this.ph = 0; this.big = [0, 0];
    this.st = []; this.sp = 0; this.ply = 0;
    const back = [R, N, B, Q, K, B, N, R];
    for (let f = 0; f < 8; f++) { this.put(f, back[f]); this.put(16 + f, P); this.put(96 + f, P + 8); this.put(112 + f, back[f] + 8); }
    this.h1 ^= ZA[ZC + 15]; this.h2 ^= ZB[ZC + 15];
  }
  const X = Pos.prototype;
  X.put = function (sq, p) {
    const i = p * 128 + sq, t = p & 7;
    this.b[sq] = p; this.h1 ^= ZA[i]; this.h2 ^= ZB[i]; this.mg += PM[i]; this.eg += PE[i]; this.ph += PH[t];
    if (t > 1 && t < 6) this.big[p >> 3]++;
    if (t === K) this.kq[p >> 3] = sq;
  };
  X.del = function (sq) {
    const p = this.b[sq], i = p * 128 + sq, t = p & 7;
    this.b[sq] = 0; this.h1 ^= ZA[i]; this.h2 ^= ZB[i]; this.mg -= PM[i]; this.eg -= PE[i]; this.ph -= PH[t];
    if (t > 1 && t < 6) this.big[p >> 3]--;
  };
  X.fromFen = function (fen) {
    const [bd, s, c, e, h] = fen.split(' ');
    this.b.fill(0); this.h1 = this.h2 = this.mg = this.eg = this.ph = 0; this.big = [0, 0]; this.sp = 0;
    bd.split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1; this.put((7 - i) * 16 + f, t + (ch === ch.toLowerCase() ? 8 : 0)); f++; } } });
    this.side = s === 'b' ? 1 : 0;
    this.cr = (/K/.test(c) ? 1 : 0) | (/Q/.test(c) ? 2 : 0) | (/k/.test(c) ? 4 : 0) | (/q/.test(c) ? 8 : 0);
    this.ep = e && e !== '-' ? (e.charCodeAt(1) - 49) * 16 + e.charCodeAt(0) - 97 : -1; this.half = +h || 0;
    this.h1 ^= ZA[ZC + this.cr]; this.h2 ^= ZB[ZC + this.cr];
    if (this.side) { this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS]; }
    if (this.ep >= 0) { this.h1 ^= ZA[ZE + (this.ep & 7)]; this.h2 ^= ZB[ZE + (this.ep & 7)]; }
    return this;
  };
  // Ô sq có bị bên by tấn công không.
  X.hit = function (sq, by) {
    const b = this.b, c = by << 3, up = by ? 16 : -16;
    let t = sq + up - 1; if (!(t & 0x88) && b[t] === (P | c)) return true;
    t = sq + up + 1; if (!(t & 0x88) && b[t] === (P | c)) return true;
    let d = D[N]; for (let i = 0; i < 8; i++) { t = sq + d[i]; if (!(t & 0x88) && b[t] === (N | c)) return true; }
    d = D[K]; for (let i = 0; i < 8; i++) {
      t = sq + d[i];
      if (t & 0x88) continue;
      if (b[t] === (K | c)) return true;
      while (!(t & 0x88) && !b[t]) t += d[i];
      if (t & 0x88) continue;
      const p = b[t];
      if (p === (Q | c) || p === ((i < 4 ? B : R) | c)) return true;
    }
    return false;
  };
  X.inCheck = function () { return this.hit(this.kq[this.side], 1 - this.side); };
  // Sinh nước (chưa loại nước hở vua). caps: chỉ nước bắt quân và phong hậu.
  X.gen = function (L, caps) {
    const b = this.b, s = this.side, c = s << 3, up = s ? -16 : 16, r2 = s ? 6 : 1, r7 = s ? 1 : 6;
    let n = 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p || (p & 8) !== c) continue;
      const t = p & 7;
      if (t === P) {
        const pro = (sq >> 4) === r7;
        for (let k = -1; k <= 1; k += 2) {
          const to = sq + up + k;
          if (to & 0x88) continue;
          if (b[to] && (b[to] & 8) !== c) {
            if (pro) { L[n++] = sq | to << 7 | Q << 14; L[n++] = sq | to << 7 | N << 14; if (!caps) { L[n++] = sq | to << 7 | R << 14; L[n++] = sq | to << 7 | B << 14; } } else L[n++] = sq | to << 7;
          } else if (to === this.ep && !b[to]) L[n++] = sq | to << 7 | 1 << 17;
        }
        const to = sq + up;
        if (!b[to]) {
          if (pro) { L[n++] = sq | to << 7 | Q << 14; if (!caps) { L[n++] = sq | to << 7 | N << 14; L[n++] = sq | to << 7 | R << 14; L[n++] = sq | to << 7 | B << 14; } } else if (!caps) {
            L[n++] = sq | to << 7;
            if ((sq >> 4) === r2 && !b[to + up]) L[n++] = sq | (to + up) << 7 | 3 << 17;
          }
        }
        continue;
      }
      const d = D[t], slide = t !== N && t !== K;
      for (let i = 0; i < d.length; i++) {
        let to = sq + d[i];
        while (!(to & 0x88)) {
          const x = b[to];
          if (x) { if ((x & 8) !== c) L[n++] = sq | to << 7; break; }
          if (!caps) L[n++] = sq | to << 7;
          if (!slide) break;
          to += d[i];
        }
      }
      if (t === K && !caps && this.cr & (s ? 12 : 3)) {
        const h = s ? 112 : 0;
        if (this.cr & (s ? 4 : 1) && !b[h + 5] && !b[h + 6] && !this.hit(h + 4, 1 - s) && !this.hit(h + 5, 1 - s)) L[n++] = h + 4 | (h + 6) << 7 | 2 << 17;
        if (this.cr & (s ? 8 : 2) && !b[h + 3] && !b[h + 2] && !b[h + 1] && !this.hit(h + 4, 1 - s) && !this.hit(h + 3, 1 - s)) L[n++] = h + 4 | (h + 2) << 7 | 2 << 17;
      }
    }
    return n;
  };
  X.save = function (m, cap) {
    const e = this.st[this.sp] || (this.st[this.sp] = { m: 0, cap: 0, cr: 0, ep: 0, half: 0, h1: 0, h2: 0 });
    e.m = m; e.cap = cap; e.cr = this.cr; e.ep = this.ep; e.half = this.half; e.h1 = this.h1; e.h2 = this.h2;
    this.sp++;
  };
  // Đi nước m. Trả false (và hoàn lại) nếu để vua mình bị chiếu.
  X.make = function (m) {
    const a = m & 127, to = m >> 7 & 127, pr = m >> 14 & 7, fl = m >> 17, s = this.side, p = this.b[a];
    const cs = fl === 1 ? to + (s ? 16 : -16) : to, cap = this.b[cs];
    this.save(m, cap);
    if (this.ep >= 0) { this.h1 ^= ZA[ZE + (this.ep & 7)]; this.h2 ^= ZB[ZE + (this.ep & 7)]; this.ep = -1; }
    if (cap) this.del(cs);
    this.del(a); this.put(to, pr ? pr | s << 3 : p);
    if (fl === 2) { const k = to > a; this.del(k ? a + 3 : a - 4); this.put(k ? a + 1 : a - 1, R | s << 3); }
    const cr = this.cr & CR[a] & CR[to];
    if (cr !== this.cr) { this.h1 ^= ZA[ZC + this.cr] ^ ZA[ZC + cr]; this.h2 ^= ZB[ZC + this.cr] ^ ZB[ZC + cr]; this.cr = cr; }
    // Chỉ ghi ô qua đường khi có tốt đối phương bắt được, để so thế cờ lặp lại cho đúng.
    if (fl === 3) {
      const o = P | (1 - s) << 3;
      if (!(to + 1 & 0x88) && this.b[to + 1] === o || !(to - 1 & 0x88) && this.b[to - 1] === o) { this.ep = (a + to) >> 1; this.h1 ^= ZA[ZE + (this.ep & 7)]; this.h2 ^= ZB[ZE + (this.ep & 7)]; }
    }
    this.half = cap || (p & 7) === P ? 0 : this.half + 1;
    this.side = 1 - s; this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS];
    if (this.hit(this.kq[s], 1 - s)) { this.unmake(); return false; }
    return true;
  };
  X.unmake = function () {
    const e = this.st[--this.sp], m = e.m, a = m & 127, to = m >> 7 & 127, fl = m >> 17, s = 1 - this.side;
    this.side = s;
    if (m) {
      const p = m >> 14 & 7 ? P | s << 3 : this.b[to];
      this.del(to); this.put(a, p);
      if (fl === 2) { const k = to > a; this.del(k ? a + 1 : a - 1); this.put(k ? a + 3 : a - 4, R | s << 3); }
      if (e.cap) this.put(fl === 1 ? to + (s ? 16 : -16) : to, e.cap);
    }
    this.cr = e.cr; this.ep = e.ep; this.half = e.half; this.h1 = e.h1; this.h2 = e.h2;
  };
  X.makeNull = function () {
    this.save(0, 0);
    if (this.ep >= 0) { this.h1 ^= ZA[ZE + (this.ep & 7)]; this.h2 ^= ZB[ZE + (this.ep & 7)]; this.ep = -1; }
    this.half = 0; this.side = 1 - this.side; this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS];
  };
  // Số lần thế hiện tại đã gặp trước đó.
  X.seen = function () {
    let n = 0;
    for (let i = this.sp - 2, k = this.half; k >= 2 && i >= 0; i -= 2, k -= 2) if (this.st[i].h1 === this.h1 && this.st[i].h2 === this.h2) n++;
    return n;
  };
  // Máy tính: lặp lại một lần hoặc đủ 50 nước coi là hòa. null = chưa.
  X.drawn = function () { return this.half >= 100 || this.half >= 4 && this.seen() > 0 || this.ph <= 1 && this.poor() ? 0 : null; };
  X.moveScore = function (m) { // > 0: bắt quân / phong hậu, xếp quân đắt bị quân rẻ bắt lên trước
    const v = m >> 17 === 1 ? P : this.b[m >> 7 & 127] & 7, pr = m >> 14 & 7;
    return v ? VAL[v] * 8 - VAL[this.b[m & 127] & 7] / 8 + 2000 + (pr === Q ? 4000 : 0) : pr === Q ? 5000 : 0;
  };
  X.gain = function (m) { return VAL[m >> 17 === 1 ? P : this.b[m >> 7 & 127] & 7] + (m >> 14 & 7 ? 800 : 0); };
  X.badCap = function (m) { const a = VAL[this.b[m & 127] & 7], v = VAL[this.b[m >> 7 & 127] & 7]; return !(m >> 14) && a > v + 60 && this.hit(m >> 7 & 127, 1 - this.side); };
  X.noMove = false; // hết nước đi mà không bị chiếu là hòa
  X.heavy = function () { return this.big[this.side] > 0; };
  X.key = function (m) { return (this.b[m & 127] << 7) | (m >> 7 & 127); }; // chỉ số bảng nước hay
  X.keys = 2048;

  const PF = [new Uint8Array(10), new Uint8Array(10)], LO = [new Uint8Array(10), new Uint8Array(10)], HI = [new Uint8Array(10), new Uint8Array(10)];
  const KZ = new Uint8Array(128);
  X.evaluate = function () {
    const b = this.b;
    let mg = this.mg, eg = this.eg;
    for (let s = 0; s < 2; s++) { PF[s].fill(0); LO[s].fill(9); HI[s].fill(0); }
    for (let r = 1; r < 7; r++) for (let f = 0; f < 8; f++) {
      const p = b[r * 16 + f];
      if ((p & 7) === P) { const s = p >> 3; PF[s][f + 1]++; if (r < LO[s][f + 1]) LO[s][f + 1] = r; if (r > HI[s][f + 1]) HI[s][f + 1] = r; }
    }
    let bw = 0, bb = 0;
    const att = [0, 0], cnt = [0, 0], kw = this.kq[0], kb = this.kq[1];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p) continue;
      const t = p & 7, s = p >> 3, g = s ? -1 : 1, f = (sq & 7) + 1, r = sq >> 4;
      if (t === P) {
        let m = 0, e = 0;
        const A = PF[s];
        if (A[f] > 1 && (s ? LO[s][f] !== r : HI[s][f] !== r)) { m -= 9; e -= 20; }
        if (!A[f - 1] && !A[f + 1]) { m -= 11; e -= 14; }
        const o = 1 - s;
        // Tốt thông: phía trước không còn tốt đối phương ở cột này và hai cột bên.
        const free = s ? LO[o][f] >= r && LO[o][f - 1] >= r && LO[o][f + 1] >= r : HI[o][f] <= r && HI[o][f - 1] <= r && HI[o][f + 1] <= r;
        if (free) {
          const q = s ? 7 - r : r, fr = sq + (s ? -16 : 16);
          m += PASS_M[q]; e += PASS_E[q];
          if (b[fr]) e -= PASS_E[q] >> 1;
          const back = s ? 16 : -16;
          if (!(sq + back - 1 & 0x88) && b[sq + back - 1] === p || !(sq + back + 1 & 0x88) && b[sq + back + 1] === p) { m += 8; e += 14; }
          // Cờ tàn: vua mình gần, vua địch xa ô phía trước là tốt.
          const mk = s ? kb : kw, ok = s ? kw : kb;
          if (q > 3) e += 5 * (Math.max(Math.abs((ok >> 4) - (fr >> 4)), Math.abs((ok & 7) - (fr & 7))) - Math.max(Math.abs((mk >> 4) - (fr >> 4)), Math.abs((mk & 7) - (fr & 7))));
        }
        mg += g * m; eg += g * e;
        continue;
      }
      if (t === K) continue;
      if (t === B) { if (s) bb++; else bw++; }
      const d = D[t], own = p & 8, ok = s ? kw : kb;
      let n = 0, z = 0;
      for (let i = 0; i < d.length; i++) {
        let to = sq + d[i];
        while (!(to & 0x88)) {
          const x = b[to], dr = (to >> 4) - (ok >> 4), df = (to & 7) - (ok & 7);
          if (dr >= -1 && dr <= 1 && df >= -1 && df <= 1) z++;
          if (x) { if ((x & 8) !== own) n++; break; }
          n++;
          if (t === N) break;
          to += d[i];
        }
      }
      let m = MOB_M[t] * (n - MOB_0[t]), e = MOB_E[t] * (n - MOB_0[t]);
      if (z) { cnt[s]++; att[s] += ATT[t] + (z - 1) * 3; }
      if (t === R) {
        if (!PF[s][f]) { if (!PF[1 - s][f]) { m += 26; e += 10; } else { m += 12; e += 6; } }
        if (r === (s ? 1 : 6)) { m += 10; e += 18; }
      } else if (t === N) {
        // Mã đứng ở ô được tốt giữ, tốt địch không đuổi được.
        const bk = s ? 16 : -16, pw = P | own;
        if ((s ? r < 5 : r > 2) && (!(sq + bk - 1 & 0x88) && b[sq + bk - 1] === pw || !(sq + bk + 1 & 0x88) && b[sq + bk + 1] === pw)) { m += 14; e += 6; }
      }
      mg += g * m; eg += g * e;
    }
    if (bw > 1) { mg += 26; eg += 46; } if (bb > 1) { mg -= 26; eg -= 46; }
    // An toàn vua: tốt che trước mặt, số quân địch nhắm vào quanh vua.
    for (let s = 0; s < 2; s++) {
      const kq = this.kq[s], f = (kq & 7) + 1, g = s ? -1 : 1;
      let m = 0;
      if (f !== 4 && f !== 5) for (let k = Math.max(1, f - 1); k <= Math.min(8, f + 1); k++) {
        const r = s ? 7 - HI[s][k] : LO[s][k];
        m -= !PF[s][k] ? 20 : r === 1 ? 0 : r === 2 ? 6 : 14;
        if (!PF[1 - s][k]) m -= 10;
      } else if (this.ph > 14) m -= 18;
      const c = cnt[1 - s];
      if (c > 1) m -= Math.min(420, att[1 - s] * (c + 1) >> 1);
      mg += g * m;
    }
    const ph = this.ph > 24 ? 24 : this.ph;
    let v = (mg * ph + eg * (24 - ph)) / 24;
    // Chỉ còn vua: đẩy vua địch ra rìa, vua mình lại gần.
    if (ph <= 12 && Math.abs(eg) > 350) {
      const s = eg > 0 ? 0 : 1, lo = this.kq[1 - s], wi = this.kq[s];
      if (!this.big[1 - s]) {
        const r = lo >> 4, f = lo & 7, edge = Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4);
        const dist = Math.abs(r - (wi >> 4)) + Math.abs(f - (wi & 7));
        v += (s ? -1 : 1) * (edge * 14 + (14 - dist) * 6);
      }
    }
    // Tàn cuộc hòa: hơn một quân nhẹ mà không còn tốt.
    if (ph <= 2 && v) { const s = v > 0 ? 0 : 1; let n = 0; for (let f = 1; f < 9; f++) n += PF[s][f]; if (!n && this.big[s] < 2 && ph <= 1) v = v / 16; }
    if (this.half > 60) v = v * (110 - this.half) / 50;
    v = Math.round(v);
    return (this.side ? -v : v) + 10;
  };
  // Không đủ quân để chiếu hết: vua với vua, thêm một mã hoặc một tượng, hoặc các tượng cùng màu ô.
  X.poor = function () {
    let n = 0, bs = 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const t = this.b[sq] & 7;
      if (!t || t === K) continue;
      if (t === P || t === R || t === Q) return false;
      n++;
      if (t === B) bs |= (sq >> 4) + sq & 1 ? 1 : 2; else bs |= 4;
    }
    return n <= 1 || bs === 1 || bs === 2;
  };
  X.legalMoves = function () {
    const L = [], n = this.gen(L, false), r = [];
    for (let i = 0; i < n; i++) if (this.make(L[i])) { this.unmake(); r.push(L[i]); }
    return r;
  };

  // ---------- Luật cho phòng chơi ----------
  const SYM = ['', '', 'M', 'T', 'X', 'H', 'V'];
  const sqName = (s) => String.fromCharCode(97 + (s & 7)) + ((s >> 4) + 1);
  // Ký hiệu nước đi theo chữ Việt: V vua, H hậu, X xe, T tượng, M mã.
  function notate(p, m) {
    const a = m & 127, to = m >> 7 & 127, pr = m >> 14 & 7, fl = m >> 17, t = p.b[a] & 7, cap = p.b[to] || fl === 1;
    let s;
    if (fl === 2) s = to > a ? 'O-O' : 'O-O-O';
    else if (t === P) s = (cap ? sqName(a)[0] + 'x' : '') + sqName(to) + (pr ? '=' + SYM[pr] : '');
    else {
      const same = p.legalMoves().filter((x) => x !== m && (x >> 7 & 127) === to && p.b[x & 127] === p.b[a]).map((x) => x & 127);
      s = SYM[t] + (same.length ? (same.every((x) => (x & 7) !== (a & 7)) ? sqName(a)[0] : same.every((x) => x >> 4 !== a >> 4) ? sqName(a)[1] : sqName(a)) : '') + (cap ? 'x' : '') + sqName(to);
    }
    p.make(m);
    if (p.inCheck()) s += p.legalMoves().length ? '+' : '#';
    p.unmake();
    return s;
  }
  const kit = {
    id: 'cv', name: 'Cờ vua', sides: ['Trắng', 'Đen'],
    options: () => ({}),
    start: () => new Pos(),
    legal: (p, m) => p.legalMoves().indexOf(m) >= 0,
    play: (p, m) => { p.make(m); },
    status: (p) => {
      if (!p.legalMoves().length) return p.inCheck() ? { win: 1 - p.side, why: 'mate' } : { win: -1, why: 'stale' };
      if (p.poor()) return { win: -1, why: 'poor' };
      if (p.half >= 100) return { win: -1, why: 'fifty' };
      if (p.seen() >= 2) return { win: -1, why: 'three' };
      return null;
    },
    // Hết giờ mà đối phương chỉ còn vua, hoặc vua với một quân nhẹ, thì hòa.
    canWin: (p, s) => { let n = 0; for (let sq = 0; sq < 120; sq++) if (!(sq & 0x88)) { const x = p.b[sq]; if (x && x >> 3 === s) { const t = x & 7; if (t === P || t >= R && t < K) return true; if (t !== K) n++; } } return n > 1; },
    notate: notate,
  };
  V.chess = V.duel.make(kit);
  Object.assign(V.chess, { Pos: Pos, sqName: sqName, VAL: VAL });
})();
