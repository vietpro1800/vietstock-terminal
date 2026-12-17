// Kiểm thử chỉ số Sợ hãi & Tham lam (js/fear-greed.js, hàm thuần). Chạy: `node tests/fear-greed.test.js`.
(function () {
  const path = require('path');
  globalThis.window = globalThis;
  require(path.join(__dirname, '../js/fear-greed.js'));
  const F = VST.fearGreed;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }
  function near(a, b, eps, msg) { if (Math.abs(a - b) > (eps || 1e-9)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); }
  function same(a, b, msg) { eq(JSON.stringify(a), JSON.stringify(b), msg); }

  // Phiên thứ Hai–thứ Sáu.
  function sessions(from, n) {
    const out = [];
    for (let t = Date.parse(from + 'T00:00:00Z'); out.length < n; t += 86400000) {
      const w = new Date(t).getUTCDay();
      if (w !== 0 && w !== 6) out.push(new Date(t).toISOString().slice(0, 10));
    }
    return out;
  }
  // Nến dchart: thời điểm 00:00 giờ VN = 17:00 UTC hôm trước.
  const unix = (d) => Date.parse(d + 'T00:00:00Z') / 1000 - 7 * 3600;
  function rng(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
  function walk(n, seed, start, vol) {
    const r = rng(seed), out = [];
    let p = start || 20;
    for (let i = 0; i < n; i++) { p = Math.max(1, Math.round(p * (1 + (r() - 0.5) * (vol || 0.06)) * 100) / 100); out.push(p); }
    return out;
  }
  function indexBars(dates, seed) {
    const c = walk(dates.length, seed, 1200, 0.03), r = rng(seed + 7);
    return dates.map((d, i) => ({ time: unix(d), open: c[i], high: c[i], low: c[i], close: c[i], volume: Math.round(5e8 + r() * 5e8) }));
  }
  function makeStore(dates, nSym, seed) {
    const syms = {};
    for (let s = 0; s < nSym; s++) {
      const c = walk(dates.length, seed + s * 13, 10 + s, 0.08);
      const r = rng(seed + s * 31);
      // Mã niêm yết muộn, có phiên không khớp, có đợt ngừng khớp dài.
      const begin = s % 5 === 0 ? 40 + s : 0;
      syms['M' + s] = { ex: ['HOSE', 'HNX', 'UPCOM'][s % 3], c: c.map((v, i) => {
        if (i < begin) return null;
        if (s % 7 === 3 && i >= 150 && i < 175) return null;
        return r() < 0.1 ? null : v;
      }) };
    }
    return { dates: dates, syms: syms };
  }

  // Đếm theo định nghĩa, cách chậm, để đối chiếu marketCounts.
  function brute(store, o) {
    o = Object.assign({}, F.DEFAULTS, o);
    const D = store.dates.length, L = o.hiLoLen - 1, K = o.breadthMa;
    const z = () => new Array(D).fill(0);
    const out = { adv: z(), dec: z(), hi: z(), lo: z(), hiLoN: z(), up50: z(), n50: z() };
    Object.values(store.syms).forEach(function (s) {
      const c = s.c;
      const start = c.findIndex((v) => v > 0);
      if (start < 0) return;
      const car = [];
      let last = 0, run = 0;
      for (let i = 0; i < D; i++) {
        if (i < start) { car.push(0); continue; }
        if (c[i] > 0) { last = c[i]; run = 0; } else run++;
        car.push(last);
        if (run >= o.stale) continue;
        const n = i - start + 1;
        if (c[i] > 0 && i > start) {
          if (car[i] > car[i - 1]) out.adv[i]++;
          else if (car[i] < car[i - 1]) out.dec[i]++;
        }
        if (n >= K) {
          out.n50[i]++;
          let sum = 0;
          for (let j = i - K + 1; j <= i; j++) sum += car[j];
          if (car[i] > sum / K * (1 + 1e-9)) out.up50[i]++;
        }
        if (n > L) {
          out.hiLoN[i]++;
          if (c[i] > 0) {
            let mx = -Infinity, mn = Infinity;
            for (let j = i - L; j < i; j++) { mx = Math.max(mx, car[j]); mn = Math.min(mn, car[j]); }
            if (car[i] > mx) out.hi[i]++;
            else if (car[i] < mn) out.lo[i]++;
          }
        }
      }
    });
    return out;
  }

  test('level: ngưỡng 5 mức như CNN', function () {
    eq(F.level(0).level, 'xf'); eq(F.level(24).level, 'xf'); eq(F.level(25).level, 'f');
    eq(F.level(44).level, 'f'); eq(F.level(45).level, 'n'); eq(F.level(55).level, 'n');
    eq(F.level(56).level, 'g'); eq(F.level(75).level, 'g'); eq(F.level(76).level, 'xg'); eq(F.level(100).level, 'xg');
    eq(F.level(null).level, ''); eq(F.level(76).label, 'Tham lam tột độ');
    eq(F.GAUGE_BOUNDS.length, F.LEVELS.length + 1);
  });

  test('pctRank: phân vị có tính nửa số bằng, bỏ null', function () {
    eq(F.pctRank([1, 2, 3, 4], 3), 62.5);
    eq(F.pctRank([1, null, 2], 5), 100);
    eq(F.pctRank([1, 2], 0), 0);
    eq(F.pctRank([null], 1), null);
  });

  test('scoreSeries: cần minHist giá trị, cửa sổ trượt, đảo chiều', function () {
    const raw = [];
    for (let i = 0; i < 40; i++) raw.push(i);
    const o = { window: 10, minHist: 5 };
    const s = F.scoreSeries(raw, o, false);
    eq(s[3], null);
    eq(s[4], 90);           // 4 giá trị nhỏ hơn + nửa chính nó / 5
    eq(s[39], 95);          // luôn là cao nhất trong 10 phiên gần nhất
    eq(F.scoreSeries(raw, o, true)[39], 5);
  });

  test('indexRaw: đà so MA125, biến động năm hóa, khối lượng tăng/giảm', function () {
    const dates = sessions('2025-01-01', 200);
    const bars = indexBars(dates, 3);
    const r = F.indexRaw(bars);
    eq(r.dates.length, 200);
    eq(r.dates[0], '2025-01-01');
    eq(r.raw.momentum[123], null);
    let s = 0;
    for (let j = 75; j <= 199; j++) s += bars[j].close;
    near(r.raw.momentum[199], (bars[199].close / (s / 125) - 1) * 100, 1e-9, 'momentum');
    const ret = [];
    for (let j = 180; j <= 199; j++) ret.push(Math.log(bars[j].close / bars[j - 1].close));
    const rms = Math.sqrt(ret.reduce((a, b) => a + b * b, 0) / 20); // không trừ trung bình: giảm đều mỗi phiên vẫn là biến động lớn
    near(r.vix[199], rms * Math.sqrt(252) * 100, 1e-6, 'vix');
    ok(r.raw.vol[199] != null && r.raw.vol[68] == null, 'vol cần 20 + 50 phiên');
    let up = 0, tot = 0;
    for (let j = 180; j <= 199; j++) {
      tot += bars[j].volume;
      if (bars[j].close > bars[j - 1].close) up += bars[j].volume; else if (bars[j].close < bars[j - 1].close) up -= bars[j].volume;
    }
    near(r.raw.volume[199], up / tot * 100, 1e-9, 'volume');
    // Không có khối lượng → thành phần khối lượng rỗng.
    const nov = F.indexRaw(bars.map((b) => Object.assign({}, b, { volume: 0 })));
    ok(nov.raw.volume.every((v) => v == null), 'không có KL thì không chấm');
  });

  test('marketCounts khớp cách đếm chậm (tăng/giảm, đỉnh/đáy 52 tuần, trên MA50)', function () {
    const dates = sessions('2025-03-03', 330);
    const store = makeStore(dates, 24, 11);
    const fast = F.marketCounts(store), slow = brute(store);
    ['adv', 'dec', 'hi', 'lo', 'hiLoN', 'up50', 'n50'].forEach((k) => same(fast[k], slow[k], k));
    ok(fast.hi.some((v) => v > 0) && fast.lo.some((v) => v > 0), 'có lượt lập đỉnh và đáy');
    // Cửa sổ ngắn hơn cũng khớp.
    const o = { hiLoLen: 30, breadthMa: 10, stale: 5 };
    const f2 = F.marketCounts(store, o), s2 = brute(store, o);
    ['adv', 'dec', 'hi', 'lo', 'hiLoN', 'up50', 'n50'].forEach((k) => same(f2[k], s2[k], k + ' (cửa sổ ngắn)'));
  });

  test('compute: không dùng dữ liệu tương lai', function () {
    const dates = sessions('2025-03-03', 330);
    const idx = indexBars(sessions('2024-06-03', 560), 5);
    const store = makeStore(dates, 20, 21);
    const full = F.compute({ index: idx, store: store }, { hiLoLen: 60 });
    const cut = 300;
    const d = dates[cut - 1];
    const part = F.compute({
      index: idx.filter((b) => F.dateKey(b.time) <= d),
      store: { dates: dates.slice(0, cut), syms: Object.fromEntries(Object.entries(store.syms).map(([k, v]) => [k, { ex: v.ex, c: v.c.slice(0, cut) }])) },
    }, { hiLoLen: 60 });
    eq(part.dates[part.dates.length - 1], d);
    ok(part.dates.length < full.dates.length);
    for (let i = 0; i < part.dates.length; i++) {
      const fi = full.dates.indexOf(part.dates[i]);
      eq(fi, i, 'cùng lịch phiên ' + part.dates[i]);
      eq(part.value[i], full.value[fi], 'chỉ số phiên ' + part.dates[i]);
      F.COMPONENTS.forEach((c) => eq(part.comps[c.id].score[i], full.comps[c.id].score[fi], c.id + ' phiên ' + part.dates[i]));
    }
    const last = full.dates.length - 1;
    eq(full.dates[last], dates[329], 'lịch dừng ở phiên cuối của bảng giá');
    ok(full.value[last] != null && full.n[last] === 6, 'phiên cuối đủ 6 thành phần');
    eq(full.partial, false);
    // Lịch = hợp lịch VN-Index và bảng giá: phiên trước bảng giá chỉ có 3 thành phần VN-Index, marketFrom = phiên đầu đủ 6.
    const first = full.dates.indexOf(dates[0]);
    ok(first > 100, 'lịch có các phiên VN-Index trước bảng giá');
    for (let i = 0; i < first; i++) ok(full.n[i] <= 3, 'phiên ' + full.dates[i] + ' chỉ có thành phần VN-Index');
    ok(full.marketFrom && full.marketFrom >= dates[0], 'marketFrom nằm trong bảng giá');
    const mf = full.dates.indexOf(full.marketFrom);
    eq(full.n[mf] >= 4, true);
    for (let i = 0; i < mf; i++) ok(full.n[i] <= 3, 'trước marketFrom chỉ có thành phần VN-Index');
  });

  test('compute: chỉ số = trung bình làm tròn các điểm thành phần, cần ≥ 3', function () {
    const dates = sessions('2025-03-03', 330);
    const res = F.compute({ index: indexBars(sessions('2024-06-03', 560), 9), store: makeStore(dates, 15, 4) });
    let checked = 0;
    res.dates.forEach(function (d, i) {
      const sc = F.COMPONENTS.map((c) => res.comps[c.id].score[i]).filter((v) => v != null);
      eq(res.n[i], sc.length);
      eq(res.value[i], sc.length >= 3 ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null, d);
      if (res.value[i] != null) { ok(res.value[i] >= 0 && res.value[i] <= 100); checked++; }
    });
    ok(checked > 200, 'đa số phiên có chỉ số');
  });

  test('compute: chưa có bảng giá → tạm tính từ 3 thành phần VN-Index', function () {
    const idx = indexBars(sessions('2024-06-03', 400), 2);
    const res = F.compute({ index: idx, store: null });
    eq(res.partial, true);
    eq(res.dates.length, 400);
    const last = res.dates.length - 1;
    eq(res.n[last], 3);
    eq(res.comps.ma50.score[last], null);
    const a = F.at(res, 0);
    eq(a.index, last);
    eq(a.level, F.level(res.value[last]).level);
    eq(F.at(res, 5).date, res.dates[last - 5]);
    eq(F.at(null, 0), null);
  });

  test('describe: câu mô tả tiếng Việt', function () {
    ok(F.describe('momentum', 3.21).indexOf('cao hơn MA125') > 0);
    ok(F.describe('momentum', -2).indexOf('thấp hơn') > 0);
    eq(F.describe('ma50', null), 'Chưa đủ dữ liệu');
    ok(F.describe('ma50', 41.25).indexOf('% mã trên MA50') > 0);
  });


  test('rsi: Wilder, đúng như cách tính chậm', function () {
    const c = walk(120, 77, 30, 0.08);
    const got = F.rsi(c, 14);
    for (let i = 0; i < 14; i++) eq(got[i], null);
    let g = 0, l = 0;
    for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0); }
    g /= 14; l /= 14;
    for (let i = 14; i < c.length; i++) {
      if (i > 14) { const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
      near(got[i], 100 - 100 / (1 + g / l), 1e-9, 'RSI phiên ' + i);
    }
    eq(F.rsi([5, 5, 5, 5], 2)[3], 50);
    eq(F.rsi([1, 2, 3, 4], 2)[3], 100);
  });

  test('computeSymbol: 6 thành phần của một mã, công thức, trung bình', function () {
    const dates = sessions('2023-01-02', 700);
    const idx = indexBars(dates, 11);
    const st = indexBars(dates, 23).map((b) => Object.assign({}, b, { close: Math.round(b.close / 40 * 100) / 100 }));
    const res = F.computeSymbol({ bars: st, index: idx, symbol: 'HPG' });
    eq(res.label, 'HPG');
    eq(res.components, F.SYMBOL_COMPONENTS);
    eq(res.partial, false);
    eq(res.dates.length, 700);
    const i = 650, close = st.map((b) => b.close), ic = idx.map((b) => b.close);
    const win = close.slice(i - 249, i + 1);
    const hi = Math.max.apply(null, win), lo = Math.min.apply(null, win);
    near(res.comps.range52.raw[i], (close[i] - lo) / (hi - lo) * 100, 1e-9, 'vị trí 52 tuần');
    eq(res.comps.range52.raw[248], null);
    near(res.comps.rel.raw[i], (close[i] / close[i - 20] - ic[i] / ic[i - 20]) * 100, 1e-9, 'so với VN-Index');
    near(res.comps.rsi.raw[i], F.rsi(close, 14)[i], 1e-12);
    let full = 0;
    res.dates.forEach(function (d, k) {
      const sc = F.SYMBOL_COMPONENTS.map((c) => res.comps[c.id].score[k]).filter((v) => v != null);
      eq(res.n[k], sc.length);
      eq(res.value[k], sc.length >= 3 ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null, d);
      if (sc.length === 6) full++;
    });
    ok(full > 350, 'đa số phiên cuối đủ 6 thành phần');
    ok(F.describe('range52', 72.4, res, i).indexOf('72% biên độ 52 tuần') > 0);
    ok(F.describe('rel', -3.25, res, i).indexOf('Yếu hơn VN-Index 3,3') === 0 || F.describe('rel', -3.25, res, i).indexOf('Yếu hơn VN-Index 3,2') === 0);
    ok(F.describe('momentum', 2, res, i).indexOf('HPG cao hơn MA125') === 0);
  });

  test('computeSymbol: không dùng dữ liệu tương lai; mã là VN-Index bỏ thành phần so sánh', function () {
    const dates = sessions('2023-01-02', 600);
    const idx = indexBars(dates, 5);
    const st = indexBars(dates, 9);
    const full = F.computeSymbol({ bars: st, index: idx, symbol: 'FPT', exchange: 'hose' });
    const cut = 520;
    const part = F.computeSymbol({ bars: st.slice(0, cut), index: idx.slice(0, cut), symbol: 'FPT', exchange: 'hose' });
    for (let i = 0; i < cut; i++) {
      eq(part.value[i], full.value[i], 'phiên ' + i);
      eq(part.streak[i], full.streak[i], 'khóa phiên ' + i);
      F.SYMBOL_COMPONENTS.forEach((c) => eq(part.comps[c.id].score[i], full.comps[c.id].score[i], c.id + ' phiên ' + i));
    }
    const self = F.computeSymbol({ bars: idx, index: idx, symbol: 'VNINDEX', isIndex: true });
    ok(self.comps.rel.raw.every((v) => v == null), 'không so VN-Index với chính nó');
    eq(self.noRel, true);
    eq(self.n[599], 5);
    const noIdx = F.computeSymbol({ bars: st, index: null, symbol: 'FPT' });
    eq(noIdx.n[599], 5);
  });

  // Mã bình thường 300 phiên rồi khóa sàn (hoặc trần) `k` phiên liền, khớp rất ít (như DCL tháng 12/2026).
  function lockedBars(dates, n, k, dir, band) {
    const r = rng(41), out = [];
    let p = 30;
    for (let i = 0; i < n; i++) {
      const lock = i >= n - k;
      const ref = p;
      p = lock ? Math.round(ref * (1 + dir * band) * 100) / 100 : Math.round(ref * (1 + (r() - 0.5) * 0.04) * 100) / 100;
      const v = lock ? 200 + Math.round(r() * 500) : 500000 + Math.round(r() * 500000);
      out.push({ time: unix(dates[i]), open: lock ? p : ref, high: lock ? p : Math.max(ref, p) * 1.005, low: lock ? p : Math.min(ref, p) * 0.995, close: p, volume: v });
    }
    return out;
  }

  test('locks: nhận phiên khóa sàn / trần theo biên độ sàn', function () {
    const c = [10, 9.3, 8.65, 8.7, 9.3, 9.0];
    const h = [10, 9.6, 8.65, 8.8, 9.3, 9.5];
    const l = [10, 9.3, 8.65, 8.6, 9.0, 9.0];
    same(F.locks(c, h, l, 0.07, F.DEFAULTS), [0, -1, -1, 0, 1, 0]);
    same(F.locks(c, h, l, null, F.DEFAULTS), [0, 0, 0, 0, 0, 0], 'không biết sàn → không nhận');
    same(F.locks(c, h, l, 0.10, F.DEFAULTS), [0, 0, 0, 0, 0, 0], 'HNX biên độ 10%');
    same(F.locks([10, 9.3], [10, 9.6], [10, 9.2], 0.07, F.DEFAULTS), [0, 0], 'đóng cửa trên giá thấp nhất → không phải khóa');
  });

  test('computeSymbol: giảm sàn liên tiếp → chỉ số giảm dần về 0, không nhích lên', function () {
    const dates = sessions('2025-01-01', 320);
    const idx = indexBars(dates, 3);
    const bars = lockedBars(dates, 320, 15, -1, 0.07);
    const res = F.computeSymbol({ bars: bars, index: idx, symbol: 'DCL', exchange: 'hose' });
    const v = res.value.slice(305);
    eq(res.streak[319], -15);
    eq(res.streak[304], 0);
    for (let j = 1; j < v.length; j++) ok(v[j] <= v[j - 1], 'không tăng lên khi tiếp tục giảm sàn: ' + v.join(', '));
    ok(v[0] <= 20, 'phiên khóa sàn đầu ≤ 20');
    eq(v[v.length - 1], 0);
    // Không có giới hạn (chỉ nhờ các thành phần) cũng phải ở mức sợ hãi tột độ sau vài phiên.
    const free = F.computeSymbol({ bars: bars, index: idx, symbol: 'DCL', exchange: 'hose' }, { lockCap: 100, lockStep: 0 });
    ok(free.value.slice(310).every((x) => x <= 10), 'thành phần đã phản ánh: ' + free.value.slice(310).join(', '));
    ok(free.comps.volume.raw[319] < -40, 'phiên khóa sàn tính KL bình thường');
    eq(free.comps.range52.score[319], 0, 'nằm ở đáy 52 tuần = 0 điểm, không nhích lên vì bằng nhau');
    ok(res.vix[319] > 100, 'biến động lớn dù giảm đều mỗi phiên');
    // Không biết sàn → không giới hạn; thông tin khóa rỗng.
    const unk = F.computeSymbol({ bars: bars, index: idx, symbol: 'DCL' });
    ok(unk.streak.every((x) => x === 0));
    ok(F.describe('volume', -50, res, 319).indexOf('phiên khóa sàn/trần') > 0);
  });

  test('computeSymbol: tăng trần liên tiếp → chỉ số lên tham lam tột độ', function () {
    const dates = sessions('2025-01-01', 320);
    const idx = indexBars(dates, 3);
    const bars = lockedBars(dates, 320, 8, 1, 0.15);
    const res = F.computeSymbol({ bars: bars, index: idx, symbol: 'ABC', exchange: 'upcom' });
    eq(res.streak[319], 8);
    const v = res.value.slice(312);
    for (let j = 1; j < v.length; j++) ok(v[j] >= v[j - 1], 'không giảm khi tiếp tục tăng trần: ' + v.join(', '));
    ok(v[0] >= 80 && v[v.length - 1] === 100, v.join(', '));
  });

  test('buckets: gộp cột khi quá nhiều phiên, nhóm cuối kết thúc ở phiên mới nhất', function () {
    const pts = sessions('2020-01-01', 1003).map((d, i) => ({ date: d, value: i % 100, n: i === 2 ? 3 : 6, close: i }));
    const same3 = F.buckets(pts.slice(0, 3), 10);
    eq(same3.length, 3);
    eq(same3[2].end, pts[2].date);
    eq(same3[0].count, 1);
    const b = F.buckets(pts, 400);
    eq(b.length, Math.ceil(1003 / 3));
    eq(b[b.length - 1].end, pts[1002].date);
    eq(b[b.length - 1].close, 1002);
    eq(b[b.length - 1].count, 3);
    eq(b[0].count, 1); // 1003 = 334 × 3 + 1
    eq(b.reduce((a, x) => a + x.count, 0), 1003);
    const g = b.find((x) => x.date <= pts[2].date && x.end >= pts[2].date);
    eq(g.n, 3);
    const one = b[b.length - 1];
    eq(one.value, Math.round((pts[1000].value + pts[1001].value + pts[1002].value) / 3));
    same(F.buckets([], 10), []);
  });

  const fail = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✓ ' : '✗ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log((results.length - fail.length) + '/' + results.length + ' kiểm thử đạt');
  if (fail.length) process.exit(1);
})();
