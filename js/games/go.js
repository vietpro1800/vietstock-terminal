// Cờ vây: luật (bắt quân, cấm tự sát, cướp và lặp lại toàn bàn, bỏ lượt, tính điểm theo diện tích kiểu Trung Quốc, bù điểm cho Trắng) và lối đánh thử nhanh
// để ước lượng quân sống chết. Bàn 9, 13, 19. Nước đi: hàng * N + cột tính từ góc trên trái; N * N là bỏ lượt.
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  const SIZES = [9, 13, 19], KOMI = 7.5;
  const EMPTY = 0, BLACK = 1, WHITE = 2, WALL = 3;
  const PASS = -1;

  // Bàn cờ nhanh: chuỗi quân nối vòng, đếm "khí giả" (đếm lặp) để biết chuỗi còn đúng một khí hay không.
  function Board(N) {
    const W = this.W = N + 2, A = W * W;
    this.N = N; this.A = A;
    this.b = new Uint8Array(A).fill(WALL);
    this.ch = new Int16Array(A); this.nx = new Int16Array(A); this.sz = new Int16Array(A);
    this.lc = new Int16Array(A); this.ls = new Int32Array(A); this.lq = new Int32Array(A);
    this.em = new Int16Array(N * N); this.ei = new Int16Array(A); this.en = 0;
    this.ko = 0; this.last = 0; this.last2 = 0; this.cap = new Int32Array(3); this.got = 0;
    for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) { const p = y * W + x; this.b[p] = EMPTY; this.ei[p] = this.en; this.em[this.en++] = p; }
    this.d4 = [1, -1, W, -W]; this.dd = [W + 1, W - 1, -W + 1, -W - 1];
  }
  const X = Board.prototype;
  X.copy = function (o) {
    this.b.set(o.b); this.ch.set(o.ch); this.nx.set(o.nx); this.sz.set(o.sz); this.lc.set(o.lc); this.ls.set(o.ls); this.lq.set(o.lq);
    this.em.set(o.em); this.ei.set(o.ei); this.en = o.en; this.ko = o.ko; this.last = o.last; this.last2 = o.last2; this.cap.set(o.cap); this.got = o.got;
    return this;
  };
  X.atari = function (r) { return this.lc[r] * this.lq[r] === this.ls[r] * this.ls[r]; }; // r: gốc chuỗi có khí
  X.lib1 = function (r) { return this.ls[r] / this.lc[r]; }; // khí duy nhất của chuỗi đang bị vây
  X.legal = function (p, c) {
    const b = this.b, W = this.W;
    if (b[p] !== EMPTY || p === this.ko) return false;
    if (b[p + 1] === EMPTY || b[p - 1] === EMPTY || b[p + W] === EMPTY || b[p - W] === EMPTY) return true;
    for (let i = 0; i < 4; i++) {
      const q = p + this.d4[i], x = b[q];
      if (x === WALL) continue;
      if (this.atari(this.ch[q]) ? x !== c : x === c) return true;
    }
    return false;
  };
  X.play = function (p, c) {
    this.last2 = this.last; this.last = p; this.got = 0;
    if (p === PASS) { this.ko = 0; return; }
    const b = this.b, ch = this.ch, nx = this.nx, sz = this.sz, lc = this.lc, ls = this.ls, lq = this.lq, d4 = this.d4;
    // bỏ p khỏi danh sách ô trống
    const k = this.ei[p], e = this.em[--this.en]; this.em[k] = e; this.ei[e] = k;
    b[p] = c; ch[p] = p; nx[p] = p; sz[p] = 1; lc[p] = 0; ls[p] = 0; lq[p] = 0;
    for (let i = 0; i < 4; i++) {
      const q = p + d4[i], x = b[q];
      if (x === EMPTY) { lc[p]++; ls[p] += q; lq[p] += q * q; } else if (x !== WALL) { const r = ch[q]; lc[r]--; ls[r] -= p; lq[r] -= p * p; }
    }
    let root = p, gotAt = 0;
    for (let i = 0; i < 4; i++) {
      const q = p + d4[i];
      if (b[q] !== c) continue;
      let a = ch[q];
      if (a === root) continue;
      let big = root;
      if (sz[a] > sz[big]) { const t = a; a = big; big = t; }
      let s = a;
      do { ch[s] = big; s = nx[s]; } while (s !== a);
      const t = nx[a]; nx[a] = nx[big]; nx[big] = t;
      sz[big] += sz[a]; lc[big] += lc[a]; ls[big] += ls[a]; lq[big] += lq[a];
      root = big;
    }
    for (let i = 0; i < 4; i++) {
      const q = p + d4[i];
      if (b[q] === 3 - c && lc[ch[q]] === 0) { this.got += sz[ch[q]]; gotAt = q; this.remove(ch[q]); }
    }
    this.cap[c] += this.got;
    this.ko = this.got === 1 && sz[root] === 1 && lc[root] === 1 ? gotAt : 0;
  };
  X.remove = function (r) {
    const b = this.b, d4 = this.d4;
    let s = r;
    do {
      const t = this.nx[s];
      b[s] = EMPTY; this.ei[s] = this.en; this.em[this.en++] = s;
      s = t;
    } while (s !== r);
    do {
      for (let i = 0; i < 4; i++) { const q = s + d4[i]; if (b[q] === BLACK || b[q] === WHITE) { const g = this.ch[q]; this.lc[g]++; this.ls[g] += s; this.lq[g] += s * s; } }
      s = this.nx[s];
    } while (s !== r);
  };
  // Ô p là mắt của bên c: lấp vào là tự hại mình.
  X.eye = function (p, c) {
    const b = this.b;
    for (let i = 0; i < 4; i++) { const x = b[p + this.d4[i]]; if (x !== c && x !== WALL) return false; }
    let bad = 0, wall = 0;
    for (let i = 0; i < 4; i++) { const x = b[p + this.dd[i]]; if (x === WALL) wall = 1; else if (x === 3 - c) bad++; }
    return bad + wall < 2;
  };
  X.group = function (p) { const r = []; let s = p; do { r.push(s); s = this.nx[s]; } while (s !== p); return r; };
  // Các khí thật của chuỗi gốc r, dừng khi đủ max.
  X.libs = function (r, max) {
    const L = [];
    let s = r;
    do { for (let i = 0; i < 4; i++) { const q = s + this.d4[i]; if (this.b[q] === EMPTY && L.indexOf(q) < 0) { L.push(q); if (L.length >= max) return L; } } s = this.nx[s]; } while (s !== r);
    return L;
  };

  // ---------- Hình 3×3 quanh nước vừa đi (hane, cắt, bám, ép biên) ----------
  // Ký hiệu: X quân mình, O quân địch, . trống, # biên, ? gì cũng được, x không phải X, o không phải O.
  const SHAPES = ['XOX...???', 'XO....?.?', 'XO?X..x.?', '.O.X.....', 'XO?O.o?o?', 'XO?O.X???', '?X?O.OooO'.slice(0, 9), 'OX?o.O???', 'X.?O.?###', 'OX?X.O###', '?X?x.O###', '?XOx.x###', '?OXX.O###', '?o?XO?xxx'.slice(0, 0)].filter((s) => s.length === 9);
  const PAT = [null, new Uint8Array(65536), new Uint8Array(65536)];
  (function () {
    const rot = (s) => [6, 3, 0, 7, 4, 1, 8, 5, 2].map((i) => s[i]).join(''), flip = (s) => [2, 1, 0, 5, 4, 3, 8, 7, 6].map((i) => s[i]).join('');
    const swap = (s) => s.replace(/[XOxo]/g, (c) => ({ X: 'O', O: 'X', x: 'o', o: 'x' })[c]);
    const ok = { X: [1], O: [2], '.': [0], '#': [3], '?': [0, 1, 2, 3], x: [0, 2, 3], o: [0, 1, 3] };
    const all = new Set();
    SHAPES.forEach((s) => { for (let k = 0; k < 4; k++) { s = rot(s); [s, flip(s)].forEach((t) => { all.add(t); all.add(swap(t)); }); } });
    all.forEach((s) => {
      const cells = [0, 1, 2, 3, 5, 6, 7, 8].map((i) => ok[s[i]]);
      (function go(i, code) { if (i === 8) { PAT[1][code] = 1; return; } cells[i].forEach((v) => go(i + 1, code | v << 2 * i)); })(0, 0);
    });
    for (let c = 0; c < 65536; c++) { let r = 0; for (let i = 0; i < 8; i++) { const v = c >> 2 * i & 3; r |= (v === 1 ? 2 : v === 2 ? 1 : v) << 2 * i; } PAT[2][r] = PAT[1][c]; }
  })();
  X.shape = function (p, c) {
    const b = this.b, W = this.W;
    return PAT[c][b[p - W - 1] | b[p - W] << 2 | b[p - W + 1] << 4 | b[p - 1] << 6 | b[p + 1] << 8 | b[p + W - 1] << 10 | b[p + W] << 12 | b[p + W + 1] << 14];
  };

  // ---------- Đánh thử tới hết bàn ----------
  let seed = 0x2F6E2B1;
  const rnd = (n) => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) * n / 4294967296) | 0; };
  const setSeed = (s) => { seed = (s | 0) || 1; };
  const cand = new Int16Array(64);
  // Nước tự đưa chuỗi từ 2 quân trở lên vào thế còn một khí mà không bắt được gì.
  X.selfAtari = function (p, c) {
    const b = this.b, W = this.W;
    let free = 0, one = 0, size = 1;
    for (let i = 0; i < 4; i++) {
      const q = p + this.d4[i], x = b[q];
      if (x === EMPTY) { free++; one = q; } else if (x === WALL) continue;
      else { const r = this.ch[q]; if (x === c) { if (!this.atari(r)) { if (this.lc[r] > 7) return false; size += this.sz[r]; } else size += this.sz[r]; } else if (this.atari(r)) return false; }
    }
    if (free > 1) return false;
    const L = free ? [one] : [];
    for (let i = 0; i < 4; i++) {
      const q = p + this.d4[i];
      if (b[q] !== c) continue;
      let s = q;
      do { for (let j = 0; j < 4; j++) { const t = s + this.d4[j]; if (b[t] === EMPTY && t !== p && L.indexOf(t) < 0) { L.push(t); if (L.length > 1) return false; } } s = this.nx[s]; } while (s !== q);
    }
    return size > 1 || W < 0;
  };
  // Nước cứu chuỗi mình đang còn một khí: chạy ra, hoặc bắt quân đang vây.
  X.escape = function (r, c, n) {
    const p = this.lib1(r);
    if (this.legal(p, c)) {
      // chạy ra phải được ít nhất 2 khí
      let f = 0;
      for (let i = 0; i < 4; i++) { const q = p + this.d4[i], x = this.b[q]; if (x === EMPTY) f++; else if (x === c && this.ch[q] !== r && !this.atari(this.ch[q])) f += 2; else if (x === 3 - c && this.atari(this.ch[q])) f += 2; }
      if (f > 1) cand[n++] = p;
    }
    let s = r, k = 0;
    do {
      for (let i = 0; i < 4 && n < 60; i++) { const q = s + this.d4[i]; if (this.b[q] === 3 - c && this.atari(this.ch[q])) { const t = this.lib1(this.ch[q]); if (this.legal(t, c)) cand[n++] = t; } }
      s = this.nx[s];
    } while (s !== r && ++k < 12);
    return n;
  };
  X.policy = function (c) {
    const last = this.last, b = this.b;
    if (last > 0) {
      let n = 0;
      // bắt quân vừa tự vào thế còn một khí
      if (b[last] === 3 - c && this.atari(this.ch[last])) { const p = this.lib1(this.ch[last]); if (this.legal(p, c)) return p; }
      for (let i = 0; i < 4; i++) { const q = last + this.d4[i]; if (b[q] === c && this.atari(this.ch[q])) n = this.escape(this.ch[q], c, n); }
      if (n && rnd(10)) return cand[rnd(n)];
      n = 0;
      for (let k = 0; k < 2; k++) {
        const z = k ? this.last2 : last;
        if (z <= 0) break;
        for (let i = 0; i < 8; i++) { const p = z + (i < 4 ? this.d4[i] : this.dd[i - 4]); if (b[p] === EMPTY && this.shape(p, c) && this.legal(p, c)) cand[n++] = p; }
        while (n) { const i = rnd(n), p = cand[i]; if (rnd(20) && !this.selfAtari(p, c)) return p; cand[i] = cand[--n]; }
      }
    }
    const en = this.en, st = en ? rnd(en) : 0;
    for (let i = 0; i < en; i++) {
      const p = this.em[(st + i) % en];
      if (!this.legal(p, c) || this.eye(p, c)) continue;
      if (this.selfAtari(p, c) && rnd(8)) continue;
      return p;
    }
    return PASS;
  };
  // Đánh thử từ thế hiện tại (sửa tại chỗ). seen(p, c, i): gọi cho mỗi nước (để cộng RAVE). Trả màu đi nước kế.
  X.run = function (c, log, n) {
    let pass = 0;
    const max = this.N * this.N * 2 + 40;
    for (let k = 0; k < max && pass < 2; k++) {
      const p = this.policy(c);
      this.play(p, c);
      if (p === PASS) pass++; else { pass = 0; if (log && log[p] === 0) { log[p] = c; } }
      c = 3 - c;
    }
    return n;
  };
  // Hiệu số diện tích Đen trừ Trắng sau khi đánh thử hết bàn; own (nếu có) cộng +1 Đen, -1 Trắng từng ô.
  X.area = function (own) {
    const b = this.b, W = this.W, N = this.N;
    let d = 0;
    for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) {
      const p = y * W + x;
      let v = b[p];
      if (v === EMPTY) { let bl = 0, wh = 0; for (let i = 0; i < 4; i++) { const q = b[p + this.d4[i]]; if (q === BLACK) bl = 1; else if (q === WHITE) wh = 1; } v = bl && !wh ? BLACK : wh && !bl ? WHITE : 0; }
      const s = v === BLACK ? 1 : v === WHITE ? -1 : 0;
      d += s; if (own) own[p] += s;
    }
    return d;
  };

  // ---------- Luật cho phòng chơi ----------
  function Pos(o) {
    const N = SIZES.indexOf(+o.bo) >= 0 ? +o.bo : 9;
    this.N = N; this.komi = o.komi == null ? KOMI : o.komi;
    this.bd = new Board(N); this.side = 0; this.passes = 0; this.n = 0;
    const z = V.duel.hashKeys((N + 2) * (N + 2) * 3, 4711); this.za = z[0]; this.zb = z[1];
    this.keys = new Set(['0,0']);
  }
  Pos.prototype.at = function (m) { return ((m / this.N | 0) + 1) * (this.N + 2) + m % this.N + 1; };
  Pos.prototype.mv = function (p) { return p === PASS ? this.N * this.N : ((p / (this.N + 2) | 0) - 1) * this.N + p % (this.N + 2) - 1; };
  Pos.prototype.key = function (bd) { let a = 0, b = 0; const A = bd.A; for (let p = 0; p < A; p++) { const c = bd.b[p]; if (c === 1 || c === 2) { a ^= this.za[p * 3 + c]; b ^= this.zb[p * 3 + c]; } } return a + ',' + b; };
  let tmp = {};
  // Lý do không đi được, hoặc true.
  Pos.prototype.check = function (m) {
    const N = this.N;
    if (m === N * N) return true;
    if (!(m >= 0 && m < N * N)) return 'Nước đi không hợp lệ.';
    const p = this.at(m), c = this.side + 1, bd = this.bd;
    if (bd.b[p] !== EMPTY) return 'Chỗ này đã có quân.';
    if (p === bd.ko) return 'Cướp: phải đi chỗ khác một nước rồi mới được bắt lại.';
    if (!bd.legal(p, c)) return 'Không được tự sát: đặt vào đây quân của bạn hết khí.';
    const t = (tmp[N] || (tmp[N] = new Board(N))).copy(bd);
    t.play(p, c);
    if (t.got && this.keys.has(this.key(t))) return 'Không được đi lại đúng thế bàn cờ đã có trước đó.';
    return true;
  };
  Pos.prototype.play = function (m) {
    const p = m === this.N * this.N ? PASS : this.at(m);
    this.bd.play(p, this.side + 1);
    if (p === PASS) this.passes++; else { this.passes = 0; this.keys.add(this.key(this.bd)); }
    this.side = 1 - this.side; this.n++;
  };
  // Ước lượng quân chết: đánh thử n ván tới hết bàn, chuỗi nào phần lớn không sống nổi thì coi là chết.
  function owner(pos, n) {
    const own = new Int32Array(pos.bd.A), t = new Board(pos.N);
    for (let i = 0; i < n; i++) { t.copy(pos.bd); t.last = t.last2 = 0; t.run(pos.side + 1); t.area(own); }
    return own;
  }
  function dead(pos, rng) {
    setSeed(Math.floor(rng() * 2147483647) + 1);
    const n = pos.N > 13 ? 120 : 240, own = owner(pos, n), bd = pos.bd, out = [], did = new Set();
    for (let m = 0; m < pos.N * pos.N; m++) {
      const p = pos.at(m), c = bd.b[p];
      if (!c || did.has(bd.ch[p])) continue;
      did.add(bd.ch[p]);
      const g = bd.group(p), v = g.reduce((a, q) => a + own[q], 0) / g.length / n * (c === BLACK ? 1 : -1);
      if (v < -0.2) g.forEach((q) => out.push(pos.mv(q)));
    }
    return out;
  }
  // Tính điểm diện tích: quân sống + đất vây kín. terr: chủ của từng ô (1 Đen, 2 Trắng, 0 chung).
  function score(pos, deadList) {
    const N = pos.N, g = new Uint8Array(N * N), dd = new Set(deadList), terr = new Array(N * N).fill(0), seen = new Uint8Array(N * N);
    for (let m = 0; m < N * N; m++) g[m] = dd.has(m) ? 0 : pos.bd.b[pos.at(m)];
    const nb = (m) => { const x = m % N, r = []; if (x) r.push(m - 1); if (x < N - 1) r.push(m + 1); if (m >= N) r.push(m - N); if (m < N * N - N) r.push(m + N); return r; };
    for (let m = 0; m < N * N; m++) {
      if (g[m]) { terr[m] = g[m]; continue; }
      if (seen[m]) continue;
      const q = [m]; let t = 0; seen[m] = 1;
      for (let i = 0; i < q.length; i++) nb(q[i]).forEach((x) => { if (g[x]) t |= g[x]; else if (!seen[x]) { seen[x] = 1; q.push(x); } });
      if (t === 1 || t === 2) q.forEach((x) => { terr[x] = t; });
    }
    let b = 0, w = 0;
    terr.forEach((t) => { if (t === 1) b++; else if (t === 2) w++; });
    return { b: b, w: w + pos.komi, terr: terr, win: b > w + pos.komi ? 0 : 1, why: 'score' };
  }
  const COLS = 'ABCDEFGHJKLMNOPQRST';
  const kit = {
    id: 'vy', name: 'Cờ vây', sides: ['Đen', 'Trắng'],
    options: (a) => ({ bo: SIZES.indexOf(+a.bo) >= 0 ? +a.bo : 9, komi: KOMI }),
    start: (o) => new Pos(o),
    legal: (p, m) => p.check(m),
    play: (p, m) => p.play(m),
    status: () => null,
    phase: (p) => p.passes >= 2,
    dead: dead, score: score,
    group: (p, m) => (m >= 0 && m < p.N * p.N && p.bd.b[p.at(m)] ? p.bd.group(p.at(m)).map((q) => p.mv(q)) : []),
    notate: (p, m) => (m === p.N * p.N ? 'Bỏ lượt' : COLS[m % p.N] + (p.N - (m / p.N | 0))),
  };
  V.go = V.duel.make(kit);
  Object.assign(V.go, { Board: Board, Pos: Pos, SIZES: SIZES, KOMI: KOMI, PASS: PASS, owner: owner, setSeed: setSeed, rnd: rnd, COLS: COLS });
})();
