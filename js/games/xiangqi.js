// Cờ tướng: luật đủ (cản mã, cản tượng, qua sông, lộ mặt tướng, hết nước đi là thua, chiếu dai là thua, lặp lại thì hòa) và điểm thế cờ cho máy đánh.
// Bàn trong mảng 256 ô: ô = (hàng + 3) * 16 + cột + 3; hàng 0 là hàng cuối của Đỏ, cột 0 ở bên trái Đỏ.
// Quân: 1 tướng, 2 sĩ, 3 tượng, 4 mã, 5 xe, 6 pháo, 7 tốt; quân Đen cộng 8. Nước đi: từ | tới << 8.
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, S = 7;
  const IN = new Uint8Array(256), PAL = new Uint8Array(256), HOME = [new Uint8Array(256), new Uint8Array(256)];
  const SQ = [];
  for (let r = 0; r < 10; r++) for (let f = 0; f < 9; f++) {
    const q = (r + 3) * 16 + f + 3;
    IN[q] = 1; SQ.push(q);
    if (f > 2 && f < 6 && (r < 3 || r > 6)) PAL[q] = 1;
    HOME[r < 5 ? 0 : 1][q] = 1;
  }
  const ORT = [16, 1, -16, -1], DIA = [17, 15, -17, -15];
  const HD = [33, 31, -33, -31, 18, -14, 14, -18], HL = [16, 16, -16, -16, 1, 1, -1, -1]; // mã: nước nhảy và chân bị cản
  // Ngược lại: mã đứng ở sq - HD[i] nhảy tới sq thì chân nằm ở sq - HD[i] + HL[i].
  const [ZA, ZB] = V.duel.hashKeys(16 * 256 + 1, 9091);
  const ZS = 4096;

  // ---------- Điểm quân và vị trí (tự đặt, 1/100 tốt; hàng 0 → 9 nhìn từ bên mình, cột 0 → 4, đối xứng) ----------
  const BASE = [0, 0, 190, 195, 415, 930, 440, 90];
  const T = {
    1: [[0, 0, 0, 0, 8], [0, 0, 0, -20, -12], [0, 0, 0, -34, -30]],
    2: [[0, 0, 0, 2, 0], [0, 0, 0, 0, 10], [0, 0, 0, -4, 0]],
    3: [[0, 0, 4, 0, 0], [0], [-6, 0, 0, 0, 14], [0], [0, 0, -2, 0, 0]],
    4: [[-14, -26, -8, -4, -10], [-6, 2, 6, 6, -34], [4, 4, 20, 12, 10], [4, 14, 10, 18, 16], [6, 24, 22, 28, 26], [10, 26, 26, 32, 32], [14, 34, 30, 40, 30], [14, 30, 44, 36, 36], [10, 44, 32, 30, 14], [6, 10, 14, 10, 4]],
    5: [[-16, 10, 6, 18, 0], [4, 10, 8, 20, 0], [-2, 10, 6, 18, 14], [6, 14, 8, 20, 16], [12, 20, 18, 26, 26], [14, 22, 20, 28, 28], [16, 22, 20, 30, 32], [14, 20, 18, 28, 30], [20, 26, 24, 34, 44], [18, 22, 20, 26, 28]],
    6: [[2, 2, 6, 10, 12], [2, 6, 10, 12, 12], [6, 4, 12, 10, 22], [2, 0, 8, 4, 12], [0, 0, 6, 4, 14], [0, 2, 4, 6, 16], [2, 8, 6, 12, 20], [6, 8, 4, 0, 6], [6, 6, 4, -10, -14], [18, 18, 8, -14, -18]],
    7: [[0], [0], [0], [-2, 0, 6, 0, 6], [2, 0, 12, 0, 14], [44, 56, 66, 76, 80], [60, 80, 98, 112, 116], [66, 92, 118, 140, 146], [66, 96, 128, 156, 160], [6, 10, 14, 24, 28]],
  };
  const PT = new Int16Array(16 * 256);
  for (let t = 1; t <= 7; t++) for (let r = 0; r < 10; r++) for (let f = 0; f < 9; f++) {
    const v = BASE[t] + ((T[t][r] || [])[f < 5 ? f : 8 - f] || 0);
    PT[t * 256 + (r + 3) * 16 + f + 3] = v; PT[(t + 8) * 256 + (12 - r) * 16 + f + 3] = -v;
  }
  const VAL = [0, 20000, 190, 195, 415, 930, 440, 110];
  const START = 'rheakaehr/9/1c5c1/s1s1s1s1s/9/9/S1S1S1S1S/1C5C1/9/RHEAKAEHR';

  function Pos(fen) {
    this.b = new Uint8Array(256); this.kq = [0, 0]; this.side = 0; this.h1 = 0; this.h2 = 0; this.sc = 0; this.half = 0;
    this.big = [0, 0]; this.adv = [0, 0]; this.st = []; this.sp = 0;
    (fen || START).split(' ')[0].split('/').forEach((row, i) => {
      let f = 0;
      for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { this.put((12 - i) * 16 + f + 3, 'kaehrcs'.indexOf(ch.toLowerCase()) + 1 + (ch === ch.toLowerCase() ? 8 : 0)); f++; } }
    });
    if (/ b/.test(fen || '')) { this.side = 1; this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS]; }
  }
  const X = Pos.prototype;
  X.put = function (q, p) {
    const i = p * 256 + q, t = p & 7;
    this.b[q] = p; this.h1 ^= ZA[i]; this.h2 ^= ZB[i]; this.sc += PT[i];
    if (t === K) this.kq[p >> 3] = q; else if (t > 3 && t < 7) this.big[p >> 3]++; else if (t < 4) this.adv[p >> 3]++;
  };
  X.del = function (q) {
    const p = this.b[q], i = p * 256 + q, t = p & 7;
    this.b[q] = 0; this.h1 ^= ZA[i]; this.h2 ^= ZB[i]; this.sc -= PT[i];
    if (t > 3 && t < 7) this.big[p >> 3]--; else if (t > 1 && t < 4) this.adv[p >> 3]--;
  };
  // Tướng bên s có bị chiếu không (kể cả hai tướng đối mặt).
  X.checked = function (s) {
    const b = this.b, k = this.kq[s], c = (1 - s) << 3;
    for (let i = 0; i < 4; i++) {
      const d = ORT[i];
      let q = k + d;
      while (IN[q] && !b[q]) q += d;
      if (!IN[q]) continue;
      if (b[q] === (R | c) || b[q] === (K | c)) return true;
      q += d;
      while (IN[q] && !b[q]) q += d;
      if (IN[q] && b[q] === (C | c)) return true;
    }
    for (let i = 0; i < 8; i++) { const q = k - HD[i]; if (b[q] === (H | c) && !b[q + HL[i]]) return true; }
    const p = S | c;
    return b[k + 1] === p || b[k - 1] === p || b[k + (s ? -16 : 16)] === p;
  };
  X.inCheck = function () { return this.checked(this.side); };
  // Ô k có quân bên by ăn tới được không (để biết quân ở đó có được giữ).
  X.hit = function (k, by) {
    const b = this.b, c = by << 3;
    for (let i = 0; i < 4; i++) {
      const d = ORT[i];
      let q = k + d;
      while (IN[q] && !b[q]) q += d;
      if (IN[q]) {
        if (b[q] === (R | c) || q === k + d && b[q] === (K | c) && PAL[k]) return true;
        q += d;
        while (IN[q] && !b[q]) q += d;
        if (IN[q] && b[q] === (C | c)) return true;
      }
      const a = k + DIA[i], e = a + DIA[i];
      if (b[a] === (A | c) && PAL[k]) return true;
      if (b[e] === (E | c) && !b[a] && HOME[by][k]) return true;
    }
    for (let i = 0; i < 8; i++) { const q = k - HD[i]; if (b[q] === (H | c) && !b[q + HL[i]]) return true; }
    const p = S | c, bk = k + (by ? 16 : -16);
    return b[bk] === p || !HOME[by][k] && (b[k + 1] === p || b[k - 1] === p);
  };
  X.badCap = function (m) { const a = VAL[this.b[m & 255] & 7], v = VAL[this.b[m >> 8] & 7]; return a > v + 60 && this.hit(m >> 8, 1 - this.side); };
  X.noMove = true; // hết nước đi là thua
  X.gen = function (L, caps) {
    const b = this.b, s = this.side, c = s << 3;
    let n = 0;
    for (let i = 0; i < 90; i++) {
      const q = SQ[i], p = b[q];
      if (!p || (p & 8) !== c) continue;
      const t = p & 7;
      if (t === R || t === C) {
        for (let j = 0; j < 4; j++) {
          const d = ORT[j];
          let x = q + d;
          while (IN[x] && !b[x]) { if (!caps) L[n++] = q | x << 8; x += d; }
          if (!IN[x]) continue;
          if (t === C) { x += d; while (IN[x] && !b[x]) x += d; if (!IN[x]) continue; }
          if ((b[x] & 8) !== c) L[n++] = q | x << 8;
        }
      } else if (t === H) {
        for (let j = 0; j < 8; j++) {
          const x = q + HD[j];
          if (IN[x] && !b[q + HL[j]] && (b[x] ? (b[x] & 8) !== c : !caps)) L[n++] = q | x << 8;
        }
      } else if (t === S) {
        const up = s ? -16 : 16;
        let x = q + up;
        if (IN[x] && (b[x] ? (b[x] & 8) !== c : !caps)) L[n++] = q | x << 8;
        if (!HOME[s][q]) for (let j = -1; j < 2; j += 2) { x = q + j; if (IN[x] && (b[x] ? (b[x] & 8) !== c : !caps)) L[n++] = q | x << 8; }
      } else {
        const D = t === K ? ORT : DIA;
        for (let j = 0; j < 4; j++) {
          const x = q + D[j] * (t === E ? 2 : 1);
          if (t === E ? !HOME[s][x] || b[q + D[j]] : !PAL[x]) continue;
          if (b[x] ? (b[x] & 8) !== c : !caps) L[n++] = q | x << 8;
        }
      }
    }
    return n;
  };
  X.save = function (m, cap) {
    const e = this.st[this.sp] || (this.st[this.sp] = { m: 0, cap: 0, half: 0, h1: 0, h2: 0, ck: 0 });
    e.m = m; e.cap = cap; e.half = this.half; e.h1 = this.h1; e.h2 = this.h2; e.ck = -1;
    this.sp++;
  };
  X.make = function (m) {
    const a = m & 255, to = m >> 8, s = this.side, p = this.b[a], cap = this.b[to];
    this.save(m, cap);
    if (cap) this.del(to);
    this.del(a); this.put(to, p);
    this.half = cap ? 0 : this.half + 1;
    this.side = 1 - s; this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS];
    if (this.checked(s)) { this.unmake(); return false; }
    this.st[this.sp - 1].ck = this.checked(1 - s) ? 1 : 0; // nước này có chiếu không: cần cho luật chiếu dai
    return true;
  };
  X.unmake = function () {
    const e = this.st[--this.sp], a = e.m & 255, to = e.m >> 8;
    this.side = 1 - this.side;
    if (e.m) { const p = this.b[to]; this.del(to); this.put(a, p); if (e.cap) this.put(to, e.cap); }
    this.half = e.half; this.h1 = e.h1; this.h2 = e.h2;
  };
  X.makeNull = function () { this.save(0, 0); this.st[this.sp - 1].ck = 0; this.half = 0; this.side = 1 - this.side; this.h1 ^= ZA[ZS]; this.h2 ^= ZB[ZS]; };
  // Thế hiện tại đã gặp trước đó mấy lần, và trong vòng lặp gần nhất bên nào chiếu liên tục.
  X.seen = function () {
    let n = 0, mine = true, yours = true, at = -1;
    for (let i = this.sp - 1, k = this.half; k > 0 && i >= 0; i--, k--) {
      const e = this.st[i];
      if (at < 0) { if ((this.sp - 1 - i) % 2) { if (!e.ck) mine = false; } else if (!e.ck) yours = false; } // nước vừa đi là của đối phương
      if ((this.sp - i) % 2 === 0 && e.h1 === this.h1 && e.h2 === this.h2) { n++; if (at < 0) at = i; }
    }
    return { n: n, perp: n ? (yours && !mine ? 1 - this.side : mine && !yours ? this.side : -1) : -1 };
  };
  // Máy tính: bên chiếu dai coi như thua, lặp thường hoặc 60 nước không bắt quân coi là hòa. null = chưa.
  X.drawn = function () {
    if (this.half >= 120) return 0;
    if (this.half < 4) return null;
    const e = this.st, h1 = this.h1, h2 = this.h2;
    for (let i = this.sp - 4, k = this.half - 4; k >= 0 && i >= 0; i -= 2, k -= 2) if (e[i].h1 === h1 && e[i].h2 === h2) { const r = this.seen(); return r.perp < 0 ? 0 : r.perp === this.side ? -20000 : 20000; }
    return null;
  };
  X.moveScore = function (m) { const v = this.b[m >> 8] & 7; return v ? VAL[v] * 8 - VAL[this.b[m & 255] & 7] / 8 + 4000 : 0; };
  X.gain = function (m) { return VAL[this.b[m >> 8] & 7]; };
  X.heavy = function () { return this.big[this.side] > 0; };
  X.key = function (m) { return this.b[m & 255] << 8 | m >> 8; };
  X.keys = 4096;

  X.evaluate = function () {
    const b = this.b;
    let v = this.sc;
    const att = [0, 0], num = [0, 0];
    for (let i = 0; i < 90; i++) {
      const q = SQ[i], p = b[q];
      if (!p) continue;
      const t = p & 7;
      if (t < 4 || t === S) continue;
      const s = p >> 3, g = s ? -1 : 1, ok = this.kq[1 - s], enemyHalf = !HOME[s][q];
      let m = 0;
      if (t === H) {
        let n = 0, near = 0;
        for (let j = 0; j < 8; j++) { const x = q + HD[j]; if (IN[x] && !b[q + HL[j]]) { n++; if (PAL[x] && !HOME[s][x]) near++; } }
        m = (n - 4) * 6 + (n < 2 ? -18 : 0);
        if (near) { att[s] += 8 + near * 5; num[s]++; }
      } else if (t === R) {
        let n = 0, near = 0;
        for (let j = 0; j < 4; j++) { const d = ORT[j]; let x = q + d; while (IN[x] && !b[x]) { n++; if (PAL[x] && !HOME[s][x]) near++; x += d; } if (IN[x] && PAL[x] && !HOME[s][x]) near++; }
        m = (n - 8) * 3;
        if (near) { att[s] += 10 + near * 4; num[s]++; }
      } else {
        // Pháo: ngòi giữa pháo và tướng địch. Pháo trống giữa (không ngòi) rất mạnh, một ngòi là ghim quân đó.
        if ((q & 15) === (ok & 15) || q >> 4 === ok >> 4) {
          const d = (q & 15) === (ok & 15) ? (ok > q ? 16 : -16) : ok > q ? 1 : -1;
          let n = 0;
          for (let x = q + d; x !== ok; x += d) if (b[x]) n++;
          if (d === 16 || d === -16) { if (n === 0) { m += 70; att[s] += 26; num[s]++; } else if (n === 2) { m += 16; att[s] += 8; } } else if (n === 2) m += 8;
        }
        // Càng ít sĩ tượng thì pháo khó có ngòi, mã xe mạnh lên.
        m -= (4 - this.adv[s]) * 4;
        if (enemyHalf) { att[s] += 6; num[s]++; }
      }
      v += g * m;
    }
    for (let s = 0; s < 2; s++) {
      const lost = 4 - this.adv[1 - s];
      v += (s ? -1 : 1) * Math.min(400, att[s] * (num[s] > 1 ? num[s] : 0.5) * (2 + lost) / 5);
    }
    if (this.half > 60) v = v * (130 - this.half) / 70;
    v = Math.round(v);
    return (this.side ? -v : v) + 8;
  };
  X.legalMoves = function () {
    const L = [], n = this.gen(L, false), r = [];
    for (let i = 0; i < n; i++) if (this.make(L[i])) { this.unmake(); r.push(L[i]); }
    return r;
  };

  // ---------- Luật cho phòng chơi ----------
  const SYM = ['', 'Tg', 'S', 'T', 'M', 'X', 'P', 'C'], NAMES = ['', 'Tướng', 'Sĩ', 'Tượng', 'Mã', 'Xe', 'Pháo', 'Chốt'];
  // Biên bản kiểu Việt Nam: P2-5 (pháo 2 bình 5), M8.7 (mã 8 tấn 7), X1/2 (xe 1 thoái 2). Cột đếm từ phải sang trái của mỗi bên.
  function notate(p, m) {
    const a = m & 255, to = m >> 8, x = p.b[a], t = x & 7, s = x >> 3;
    const col = (q) => { const f = (q & 15) - 3; return s ? f + 1 : 9 - f; }, fw = ((to >> 4) - (a >> 4)) * (s ? -1 : 1);
    const same = SQ.filter((q) => q !== a && p.b[q] === x && (q & 15) === (a & 15));
    let who = SYM[t] + col(a);
    if (same.length && t > 3) { const front = same.every((q) => ((a >> 4) - (q >> 4)) * (s ? -1 : 1) > 0), rear = same.every((q) => ((a >> 4) - (q >> 4)) * (s ? -1 : 1) < 0); who = SYM[t] + (front ? 't' : rear ? 's' : 'g') + (t === S ? col(a) : ''); }
    return who + (fw === 0 ? '-' : fw > 0 ? '.' : '/') + (fw === 0 || t === H || t === A || t === E ? col(to) : Math.abs(fw));
  }
  const kit = {
    id: 'ct', name: 'Cờ tướng', sides: ['Đỏ', 'Đen'],
    options: () => ({}),
    start: () => new Pos(),
    legal: (p, m) => p.legalMoves().indexOf(m) >= 0,
    play: (p, m) => { p.make(m); },
    status: (p) => {
      if (!p.legalMoves().length) return { win: 1 - p.side, why: p.inCheck() ? 'mate' : 'nomove' };
      const r = p.seen();
      if (r.n >= 2) return r.perp < 0 ? { win: -1, why: 'three' } : { win: 1 - r.perp, why: 'perp' };
      if (p.half >= 120) return { win: -1, why: 'sixty' };
      if (!p.big[0] && !p.big[1] && !SQ.some((q) => (p.b[q] & 7) === S)) return { win: -1, why: 'poor' };
      return null;
    },
    canWin: (p, s) => p.big[s] > 0 || SQ.some((q) => p.b[q] === (S | s << 3)),
    notate: notate,
  };
  V.xiangqi = V.duel.make(kit);
  Object.assign(V.xiangqi, { Pos: Pos, SQ: SQ, NAMES: NAMES, VAL: VAL });
})();
