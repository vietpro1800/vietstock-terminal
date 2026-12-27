/* Đế Chế Việt (tên cũ Dựng Nước) — số ngẫu nhiên có hạt giống và bản đồ ngẫu nhiên. Chỉ dùng số nguyên (không sin/cos/Math.random) để mọi máy ra cùng một bản đồ. */
(function (root) {
  'use strict';
  const G = { grass: 0, dry: 1, sand: 2, forest: 3, shallow: 4, water: 5, deep: 6 };

  /* Bộ sinh số: trạng thái nằm trong o.r (một số nguyên 32 bit) để lưu / nối lại trận được. */
  function rnd(o, n) {
    o.r = (o.r + 0x6D2B79F5) | 0;
    let t = o.r;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) % n;
  }
  function hash2(x, y, s) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) & 1023;
  }
  // Nhiễu mượt 0..1023, ô lưới cạnh c.
  function noise(x, y, c, s) {
    const gx = Math.floor(x / c), gy = Math.floor(y / c), fx = x - gx * c, fy = y - gy * c;
    const a = hash2(gx, gy, s), b = hash2(gx + 1, gy, s), d = hash2(gx, gy + 1, s), e = hash2(gx + 1, gy + 1, s);
    // làm mượt bậc 3 bằng số nguyên
    const sm = (f) => Math.floor((f * f * (3 * c - 2 * f) * 1024) / (c * c * c));
    const u = sm(fx), v = sm(fy);
    const p = a * (1024 - u) + b * u, q = d * (1024 - u) + e * u;
    return Math.floor((Math.floor(p / 1024) * (1024 - v) + Math.floor(q / 1024) * v) / 1024);
  }
  function fbm(x, y, c, s) { return Math.floor((noise(x, y, c, s) * 4 + noise(x, y, Math.max(2, c >> 1), s + 7) * 2 + noise(x, y, Math.max(2, c >> 2), s + 13)) / 7); }

  // cos/sin × 1000 cho 32 hướng.
  const COS = [1000, 981, 924, 831, 707, 556, 383, 195, 0, -195, -383, -556, -707, -831, -924, -981, -1000, -981, -924, -831, -707, -556, -383, -195, 0, 195, 383, 556, 707, 831, 924, 981];
  const cosT = (i) => COS[((i % 32) + 32) % 32], sinT = (i) => COS[(((i - 8) % 32) + 32) % 32];

  const TYPES = {
    plain: { n: 'Đồng bằng', d: 'Đất liền, vài hồ nhỏ. Hợp đánh nhanh.' },
    coast: { n: 'Ven biển', d: 'Biển một phía, có cá và thuyền.' },
    river: { n: 'Sông lớn', d: 'Con sông chia đôi, qua lại bằng khúc nước cạn.' },
    lake: { n: 'Hồ giữa', d: 'Hồ lớn ở giữa, ai giữ hồ người đó no.' },
    dry: { n: 'Đất khô', d: 'Ít cây, nhiều vàng đá, đất trống dễ đánh.' },
    island: { n: 'Quần đảo', d: 'Mỗi người một đảo, phải có thuyền.' },
  };
  const SIZES = { S: { n: 'Nhỏ', v: 80 }, M: { n: 'Vừa', v: 104 }, L: { n: 'Lớn', v: 128 }, X: { n: 'Rất lớn', v: 152 } };

  /* opt: { seed, type, size (số ô), players (số), teams: [đội của từng người] } → { size, terr, objs, animals, starts, relics, ruins } */
  function generate(opt) {
    const N = opt.size, np = opt.players, seed = opt.seed | 0, o = { r: seed ^ 0x5bd1e995 };
    const type = TYPES[opt.type] ? opt.type : 'plain';
    const terr = new Uint8Array(N * N), used = new Uint8Array(N * N); // used: 1 có vật, 2 giữ trống
    const at = (x, y) => y * N + x, inb = (x, y, m) => x >= m && y >= m && x < N - m && y < N - m;
    const C = N >> 1, s1 = rnd(o, 100000), s2 = rnd(o, 100000), s3 = rnd(o, 100000);
    const isl = type === 'island';

    // Chỗ xuất phát: chia đều quanh tâm, đồng đội cạnh nhau.
    const order = []; for (let i = 0; i < np; i++) order.push(i);
    const teams = opt.teams || order;
    order.sort((a, b) => (teams[a] - teams[b]) || (a - b));
    const starts = new Array(np), rot = rnd(o, 32), rad = Math.floor(N * (isl ? 33 : 35) / 100);
    order.forEach((p, i) => {
      const a = rot + Math.floor((i * 32) / np);
      // kéo vòng tròn ra gần góc để tận dụng bản đồ vuông
      const cx = cosT(a), sy = sinT(a), m = Math.max(Math.abs(cx), Math.abs(sy));
      const k = Math.floor(rad * (1000 + Math.floor((1000 - m) * 6 / 10)) / 1000);
      const sx = C + Math.floor(cx * k / 1000), yy = C + Math.floor(sy * k / 1000);
      starts[p] = { x: Math.max(13, Math.min(N - 14, sx)), y: Math.max(13, Math.min(N - 14, yy)) };
    });
    const d2s = (x, y) => { let b = 1e9; for (const s of starts) { const d = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y); if (d < b) b = d; } return b; };

    // Hướng biển / sông: chọn hướng xa các chỗ xuất phát nhất.
    let dir = rnd(o, 32);
    if (type === 'coast' || type === 'river') {
      let best = -1e9; const off = rnd(o, 32);
      for (let i = 0; i < 32; i++) {
        const a = (i + off) % 32; let v = 1e9;
        starts.forEach((s) => {
          const pr = (s.x - C) * cosT(a) + (s.y - C) * sinT(a);
          v = Math.min(v, type === 'coast' ? -pr : Math.abs(pr));
        });
        if (v > best) { best = v; dir = a; }
      }
    }
    const cx = cosT(dir), cy = sinT(dir);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n1 = fbm(x, y, 18, s1), i = at(x, y), ds = d2s(x, y);
      let t = G.grass;
      const n2 = fbm(x + 300, y, 22, s2);
      if (type === 'dry' ? n2 > 330 : n2 > 610) t = G.dry;
      let w = false;
      if (type === 'plain' || type === 'dry') w = n1 < (type === 'dry' ? 215 : 265) && ds > 260;
      else if (type === 'coast') w = Math.floor(((x - C) * cx + (y - C) * cy) / 1000) + Math.floor((n1 - 512) / 60) > Math.floor(N * 26 / 100);
      else if (type === 'river') {
        const pr = Math.floor(((x - C) * cx + (y - C) * cy) / 1000) + Math.floor((noise(x, y, 26, s3) - 512) / 60), al = Math.floor((-(x - C) * cy + (y - C) * cx) / 1000);
        if (Math.abs(pr) <= 4) { w = true; const m = ((al % 30) + 30) % 30; if (m < 7) { w = false; t = G.shallow; } }
      } else if (type === 'lake') {
        const d = (x - C) * (x - C) + (y - C) * (y - C), rr = Math.floor(N * 19 / 100) + Math.floor((n1 - 512) / 70); w = d < rr * rr;
      } else if (isl) {
        w = true;
        const rr = Math.floor(N * (np > 3 ? 19 : np > 2 ? 22 : 25) / 100) + Math.floor((n1 - 512) / 50);
        if (ds < rr * rr) w = false;
        const dc = (x - C) * (x - C) + (y - C) * (y - C), rc = Math.floor(N * 8 / 100) + Math.floor((n1 - 512) / 80);
        if (dc < rc * rc) w = false;
        if (x < 3 || y < 3 || x > N - 4 || y > N - 4) w = true;
      }
      if (w && ds > 140) t = G.water;
      terr[i] = t;
    }
    // Bỏ các vũng quá nhỏ, làm mượt bờ.
    for (let pass = 0; pass < 2; pass++) {
      const cp = terr.slice();
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cp[at(x + dx, y + dy)] === G.water) c++;
        const i = at(x, y);
        if (cp[i] === G.water && c < 5) terr[i] = G.grass; else if (cp[i] < 4 && c > 5) terr[i] = G.water;
      }
    }
    const isW = (x, y) => { const t = terr[at(x, y)]; return t === G.water || t === G.deep; };
    const finishShore = () => {
      const cp = terr.slice();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = at(x, y), t = cp[i]; let nw = 0, nl = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const u = cp[at(a, b)]; if (u >= 5) { if (Math.abs(dx) < 2 && Math.abs(dy) < 2) nw++; } else nl++;
        }
        if (t < 4 && nw) terr[i] = G.sand; else if (t >= 5) terr[i] = nl ? G.water : G.deep;
      }
    };

    const objs = [], animals = [];
    const canLand = (x, y) => inb(x, y, 2) && terr[at(x, y)] < 4 && !used[at(x, y)];
    const put = (t, x, y) => { used[at(x, y)] = 1; objs.push({ t: t, x: x, y: y }); };
    // Cụm n vật loại t quanh (x, y), mọc lan ra ô kề.
    const clump = (t, x, y, n, okFn) => {
      const list = [[x, y]]; let k = 0, guard = 0; const ok = okFn || canLand;
      if (!ok(x, y)) return 0;
      while (list.length && k < n && guard++ < n * 30) {
        const q = rnd(o, list.length), c = list[q]; list.splice(q, 1);
        if (!ok(c[0], c[1])) continue;
        put(t, c[0], c[1]); k++;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach((d) => list.push([c[0] + d[0], c[1] + d[1]]));
      }
      return k;
    };
    // Tìm một điểm cách s từ r1 tới r2 ô mà quanh đó trống.
    const spot = (s, r1, r2, room) => {
      for (let tr = 0; tr < 90; tr++) {
        const a = rnd(o, 32), r = r1 + rnd(o, r2 - r1 + 1), x = s.x + Math.floor(cosT(a) * r / 1000), y = s.y + Math.floor(sinT(a) * r / 1000);
        if (!inb(x, y, 4)) continue;
        let ok = true;
        for (let dy = -room; dy <= room && ok; dy++) for (let dx = -room; dx <= room; dx++) if (!canLand(x + dx, y + dy)) { ok = false; break; }
        if (ok) return { x: x, y: y };
      }
      return null;
    };
    finishShore();
    // Giữ trống quanh nhà chính.
    starts.forEach((s) => { for (let dy = -4; dy <= 5; dy++) for (let dx = -4; dx <= 5; dx++) if (inb(s.x + dx, s.y + dy, 0)) { used[at(s.x + dx, s.y + dy)] = 2; if (terr[at(s.x + dx, s.y + dy)] > 3) terr[at(s.x + dx, s.y + dy)] = G.grass; } });

    starts.forEach((s) => {
      const near = (t, n, r1, r2, room) => { for (let e = 0; e < 4; e++) { const p = spot(s, r1 + e, r2 + e * 3, Math.max(0, room - (e > 1 ? 1 : 0))); if (p) { clump(t, p.x, p.y, n); return p; } } return null; };
      near('berry', 7, 7, 8, 1); near('gold', 7, 9, 12, 1); near('stone', 6, 9, 12, 1);
      near('tree', 26, 8, 10, 2); near('tree', 32, 10, 14, 2); near('tree', 30, 11, 15, 2);
      const dp = spot(s, 11, 15, 1); if (dp) for (let i = 0; i < 5; i++) animals.push({ t: 'deer', x: dp.x + (i % 3) - 1, y: dp.y + (i > 2 ? 1 : 0) });
      if (!isl) { const e = spot(s, 16, 20, 1); if (e) { const t = rnd(o, 2) ? 'welep' : 'buff'; animals.push({ t: t, x: e.x, y: e.y }); animals.push({ t: t, x: e.x + 1, y: e.y }); } }
      if (isl) { near('gold', 5, 12, 16, 1); near('berry', 5, 9, 13, 1); near('tree', 40, 12, 17, 2); near('tree', 40, 13, 18, 1); }
    });

    // Rừng, mỏ, thú ở phần còn lại.
    const forest = type === 'dry' ? 700 : isl ? 560 : 590;
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
      if (!canLand(x, y) || terr[at(x, y)] === G.sand) continue;
      if (d2s(x, y) < 170) continue;
      const n = fbm(x + 900, y + 400, 12, s3);
      if (n > forest || (n > forest - 60 && rnd(o, 5) === 0) || rnd(o, 90) === 0) { put('tree', x, y); if (n > forest) terr[at(x, y)] = G.forest; }
    }
    objs.forEach((q) => { if (q.t === 'tree') { let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (used[at(q.x + dx, q.y + dy)] === 1) c++; if (c > 4 && terr[at(q.x, q.y)] < 2) terr[at(q.x, q.y)] = G.forest; } });
    const anyLand = (room, dmin) => {
      for (let tr = 0; tr < 200; tr++) {
        const x = 5 + rnd(o, N - 10), y = 5 + rnd(o, N - 10); if (d2s(x, y) < dmin * dmin) continue;
        let ok = true; for (let dy = -room; dy <= room && ok; dy++) for (let dx = -room; dx <= room; dx++) if (!canLand(x + dx, y + dy)) { ok = false; break; }
        if (ok) return { x: x, y: y };
      } return null;
    };
    const area = Math.floor(N * N / 1000);
    const many = (n, fn) => { for (let i = 0; i < n; i++) fn(); };
    many(Math.floor(area * (type === 'dry' ? 90 : 60) / 100), () => { const p = anyLand(1, 18); if (p) clump('gold', p.x, p.y, 5 + rnd(o, 3)); });
    many(Math.floor(area * 50 / 100), () => { const p = anyLand(1, 18); if (p) clump('stone', p.x, p.y, 5 + rnd(o, 3)); });
    many(Math.floor(area * 35 / 100), () => { const p = anyLand(1, 16); if (p) clump('berry', p.x, p.y, 5); });
    many(Math.floor(area * 55 / 100), () => { const p = anyLand(1, 18); if (p) many(4, () => animals.push({ t: 'deer', x: p.x + rnd(o, 3) - 1, y: p.y + rnd(o, 3) - 1 })); });
    many(Math.floor(area * 25 / 100), () => { const p = anyLand(1, 20); if (p) many(2, () => animals.push({ t: rnd(o, 2) ? 'welep' : 'buff', x: p.x + rnd(o, 2), y: p.y + rnd(o, 2) })); });
    many(Math.floor(area * 30 / 100), () => { const p = anyLand(1, 20); if (p) animals.push({ t: 'tiger', x: p.x, y: p.y }); });
    // Cá, cá sấu.
    let shoreN = 0, waterN = 0;
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
      const i = at(x, y); if (!isW(x, y) || used[i]) continue; waterN++;
      const land = [[1, 0], [-1, 0], [0, 1], [0, -1]].some((d) => terr[at(x + d[0], y + d[1])] < 4);
      if (land && rnd(o, 11) === 0) { put('sfish', x, y); shoreN++; if (rnd(o, 6) === 0) for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (canLand(x + d[0], y + d[1]) && d2s(x, y) > 330) { animals.push({ t: 'croc', x: x + d[0], y: y + d[1] }); break; } } else if (!land && rnd(o, 70) === 0) put('dfish', x, y);
    }

    // Đường bộ nối các nhà: nếu cây hay nước chắn hết thì mở lối (trừ quần đảo).
    if (!isl) {
      const block = () => { const b = new Uint8Array(N * N); for (let i = 0; i < b.length; i++) b[i] = terr[i] > 4 ? 1 : 0; objs.forEach((q) => { if (q.t[1] !== 'f' || q.t === 'berry') b[at(q.x, q.y)] = q.t === 'sfish' || q.t === 'dfish' ? 1 : 1; }); return b; };
      const reach = (b, s) => { const seen = new Uint8Array(N * N), q = [at(s.x, s.y)]; seen[q[0]] = 1; for (let h = 0; h < q.length; h++) { const i = q[h], x = i % N, y = (i - x) / N; if (x > 0 && !seen[i - 1] && !b[i - 1]) { seen[i - 1] = 1; q.push(i - 1); } if (x < N - 1 && !seen[i + 1] && !b[i + 1]) { seen[i + 1] = 1; q.push(i + 1); } if (y > 0 && !seen[i - N] && !b[i - N]) { seen[i - N] = 1; q.push(i - N); } if (y < N - 1 && !seen[i + N] && !b[i + N]) { seen[i + N] = 1; q.push(i + N); } } return seen; };
      for (let p = 1; p < np; p++) {
        const seen = reach(block(), starts[0]); if (seen[at(starts[p].x, starts[p].y)]) continue;
        const a = starts[0], b = starts[p], n = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), kill = {};
        for (let i = 0; i <= n; i++) {
          const x = a.x + Math.round((b.x - a.x) * i / n), y = a.y + Math.round((b.y - a.y) * i / n);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inb(x + dx, y + dy, 0)) { const j = at(x + dx, y + dy); kill[j] = 1; if (terr[j] > 4) terr[j] = G.shallow; }
        }
        for (let i = objs.length - 1; i >= 0; i--) if (kill[at(objs[i].x, objs[i].y)] && (objs[i].t === 'tree' || objs[i].t[1] === 'f')) { used[at(objs[i].x, objs[i].y)] = 0; objs.splice(i, 1); }
      }
    }
    const relics = [], ruins = [];
    many(opt.relics === 0 ? 0 : 4 + (np > 2 ? 1 : 0), () => { const p = anyLand(1, isl ? 10 : 22) || anyLand(1, 14); if (p) { used[at(p.x, p.y)] = 2; relics.push({ x: p.x, y: p.y }); } });
    many(opt.ruins === 0 ? 0 : 3 + (np > 2 ? 1 : 0), () => { const p = anyLand(2, isl ? 10 : 22) || anyLand(1, 14); if (p) { for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) used[at(p.x + dx, p.y + dy)] = 2; ruins.push({ x: p.x, y: p.y }); } });
    return { size: N, terr: terr, objs: objs, animals: animals.filter((a) => inb(a.x, a.y, 1) && terr[at(a.x, a.y)] < 5 && used[at(a.x, a.y)] !== 1), starts: starts, relics: relics, ruins: ruins, water: waterN, type: type };
  }
  // Bản đồ tự vẽ (dn-editor.js) và bản đồ dựng sẵn: { v, n (tên), size, terr (nén [giá trị, số ô…]), objs [loại, x, y…], animals, starts [[x, y]…], relics, ruins, put [[loại, người, x, y]…] }.
  const pack = (a) => { const o = []; let i = 0; while (i < a.length) { let j = i; while (j < a.length && a[j] === a[i]) j++; o.push(a[i], j - i); i = j; } return o; };
  const flat = (L) => { const o = []; L.forEach((q) => o.push(q.t, q.x, q.y)); return o; }, tri = (a) => { const o = []; for (let i = 0; i + 2 < (a || []).length; i += 3) o.push({ t: a[i], x: a[i + 1], y: a[i + 2] }); return o; };
  function toMap(m, n) { return { v: 1, n: n || '', size: m.size, terr: pack(m.terr), objs: flat(m.objs), animals: flat(m.animals), starts: m.starts.map((s) => (s ? [s.x, s.y] : null)), relics: m.relics.map((r) => [r.x, r.y]), ruins: m.ruins.map((r) => [r.x, r.y]), put: m.put || [] }; }
  function fromMap(q) {
    const N = Math.max(48, Math.min(168, q.size | 0)), terr = new Uint8Array(N * N); let k = 0; for (let i = 0; i + 1 < q.terr.length; i += 2) for (let c = 0; c < q.terr[i + 1] && k < N * N; c++) terr[k++] = Math.max(0, Math.min(6, q.terr[i] | 0));
    const used = new Uint8Array(N * N), inb = (x, y) => x >= 1 && y >= 1 && x < N - 1 && y < N - 1, W = { tree: 0, berry: 0, stone: 0, gold: 0, sfish: 1, dfish: 1 }; let water = 0; for (let i = 0; i < N * N; i++) if (terr[i] > 4) water++;
    const starts = q.starts.map((s) => (s ? { x: s[0] | 0, y: s[1] | 0 } : null)); starts.forEach((s) => { if (s) for (let j = -2; j <= 3; j++) for (let i = -2; i <= 2; i++) if (inb(s.x + i, s.y + j)) { used[(s.y + j) * N + s.x + i] = 1; if (terr[(s.y + j) * N + s.x + i] > 3) terr[(s.y + j) * N + s.x + i] = 0; } });
    const objs = tri(q.objs).filter((o) => { if (W[o.t] === undefined || !inb(o.x, o.y)) return false; const i = o.y * N + o.x; if (used[i] || (terr[i] > 4 ? 1 : 0) !== W[o.t] || (terr[i] === 4 && !W[o.t])) return false; used[i] = 1; return true; });
    const land = (a) => inb(a[0], a[1]) && terr[a[1] * N + a[0]] < 5 && !used[a[1] * N + a[0]]; const xy = (a) => ({ x: a[0], y: a[1] });
    return { size: N, terr: terr, objs: objs, animals: tri(q.animals).filter((a) => ['deer', 'welep', 'buff', 'tiger', 'croc'].indexOf(a.t) >= 0 && land([a.x, a.y])), starts: starts, relics: (q.relics || []).filter(land).map(xy), ruins: (q.ruins || []).filter((a) => land(a) && land([a[0] + 1, a[1]]) && land([a[0], a[1] + 1]) && land([a[0] + 1, a[1] + 1])).map(xy), put: q.put || [], water: water, type: 'custom' };
  }
  const api = { generate, toMap, fromMap, rnd, noise, fbm, hash2, TYPES, SIZES, G, cosT, sinT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.map = api;
})(typeof self !== 'undefined' ? self : globalThis);
