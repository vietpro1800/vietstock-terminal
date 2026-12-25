// Tab Vĩ mô → Việt Nam: hàm thuần xử lý số liệu kinh tế tháng của Việt Nam (bảng vn_macro, đọc từ biểu số liệu
// hằng tháng của Tổng cục Thống kê qua edge function vst-macro) và các phép ƯỚC TÍNH bằng công thức (không phải AI):
// làm mượt Holt có giảm dần xu hướng + khoảng sai số, ước tính CPI tháng tới theo hiệu ứng nền, kịch bản giá dầu/tỷ giá
// với tham số GIẢ ĐỊNH, nhiệt kế kinh tế. Không DOM, không mạng — kiểm thử: node tests/macro-vn.test.js.
// Quy ước chuỗi: "<chỉ tiêu>.<số đo>", kỳ "YYYY-MM"; số đo m = giá trị tháng, ytd = lũy kế từ đầu năm,
// yoy / ytd_yoy = % so cùng kỳ, mom = % so tháng trước, avg = bình quân từ đầu năm so cùng kỳ (CPI), ytd_plan = % kế hoạch năm.
(function (root) {
  const VST = root.VST = root.VST || {};

  // ---------- Kho số liệu ----------
  // rows: [{ series, period: 'YYYY-MM-DD', value }] (như trả về từ bảng vn_macro) → { s: { 'YYYY-MM': v } }.
  function toStore(rows) {
    const st = {};
    (rows || []).forEach(function (r) {
      const s = r && (r.series || r.s);
      const p = String(r && (r.period || r.p) || '').slice(0, 7);
      const v = Number(r && (r.value != null ? r.value : r.v));
      if (!s || !/^\d{4}-\d{2}$/.test(p) || !isFinite(v)) return;
      (st[s] = st[s] || {})[p] = v;
    });
    return st;
  }

  // Gộp phần mới { chuỗi: { 'YYYY-MM': giá trị } } vào kho đang có → kho mới (không sửa kho cũ).
  function mergeStore(st, add) {
    const out = Object.assign({}, st || {});
    Object.keys(add || {}).forEach(function (s) { out[s] = Object.assign({}, out[s] || {}, add[s]); });
    return out;
  }

  function mkey(y, m) { return y + '-' + (m < 10 ? '0' : '') + m; }
  function parseKey(k) { return { y: Number(k.slice(0, 4)), m: Number(k.slice(5, 7)) }; }
  function addMonths(k, n) {
    const p = parseKey(k);
    const t = p.y * 12 + (p.m - 1) + n;
    return mkey(Math.floor(t / 12), (t % 12) + 1);
  }
  function keyMs(k) { const p = parseKey(k); return Date.UTC(p.y, p.m - 1, 1); }
  function monthLabel(k) { const p = parseKey(k); return 'T' + p.m + '/' + p.y; }

  function val(st, s, k) { const x = st[s]; return x && x[k] != null ? x[k] : null; }
  function latestKey(st, s) {
    const x = st[s];
    if (!x) return null;
    const ks = Object.keys(x).sort();
    return ks.length ? ks[ks.length - 1] : null;
  }
  // Kỳ báo cáo mới nhất: tháng mới nhất có số IIP hoặc xuất khẩu.
  function lastPeriod(st) {
    const c = ['iip.total.yoy', 'xk.total.m', 'cpi.total.yoy'].map(function (s) { return latestKey(st, s); }).filter(Boolean).sort();
    return c.length ? c[c.length - 1] : null;
  }
  // Dãy tháng liên tục kết thúc ở `end`, dài n.
  function monthsBack(end, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(addMonths(end, -i));
    return out;
  }
  function seq(st, s, keys) { return keys.map(function (k) { return val(st, s, k); }); }

  // Giá trị tháng: lấy số tháng nếu có, không thì lũy kế tháng này − lũy kế tháng trước (cùng năm).
  function monthly(st, base, k) {
    const m = val(st, base + '.m', k);
    if (m != null) return m;
    const y = val(st, base + '.ytd', k);
    if (y == null) return null;
    if (parseKey(k).m === 1) return y;
    const p = val(st, base + '.ytd', addMonths(k, -1));
    return p == null ? null : y - p;
  }

  // Lũy kế theo tháng 1..12 của một năm (để so với cùng kỳ năm trước).
  function ytdCurve(st, base, year) {
    const out = [];
    for (let m = 1; m <= 12; m++) out.push(val(st, base + '.ytd', mkey(year, m)));
    return out;
  }

  // Đoạn liên tục cuối cùng không thiếu số (cho dự báo).
  function tail(values) {
    let i = values.length - 1;
    while (i >= 0 && values[i] == null) i--;
    let j = i;
    while (j >= 0 && values[j] != null) j--;
    return { from: j + 1, values: values.slice(j + 1, i + 1) };
  }

  // ---------- Dự báo: Holt có giảm dần xu hướng (damped trend) ----------
  // Chọn alpha, beta theo sai số dự báo 1 bước nhỏ nhất; khoảng 80% ≈ ±1,28·σ·√(tổng hệ số) theo số bước.
  function holt(values, h, opts) {
    opts = opts || {};
    const y = (values || []).filter(function (v) { return v != null && isFinite(v); });
    const phi = opts.phi == null ? 0.85 : opts.phi;
    if (y.length < (opts.minLen || 8) || !(h > 0)) return null;
    let best = null;
    [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].forEach(function (a) {
      [0.05, 0.1, 0.2, 0.3].forEach(function (b) {
        let l = y[0], t = y[1] - y[0], sse = 0, n = 0;
        for (let i = 1; i < y.length; i++) {
          const f = l + phi * t;
          const e = y[i] - f;
          if (i >= 2) { sse += e * e; n++; }
          const l2 = a * y[i] + (1 - a) * (l + phi * t);
          t = b * (l2 - l) + (1 - b) * phi * t;
          l = l2;
        }
        const mse = n ? sse / n : Infinity;
        if (!best || mse < best.mse) best = { a: a, b: b, mse: mse, l: l, t: t };
      });
    });
    const sigma = Math.sqrt(best.mse);
    const z = opts.z == null ? 1.2816 : opts.z;
    const fc = [], lo = [], hi = [];
    let damp = 0;
    let varSum = 0;
    for (let k = 1; k <= h; k++) {
      damp += Math.pow(phi, k);
      const f = best.l + damp * best.t;
      // Phương sai tăng theo số bước (xấp xỉ cho Holt): 1 + Σ (α + αβ·Σφ)^2.
      if (k > 1) {
        let s = 0;
        for (let j = 1; j < k; j++) s += Math.pow(phi, j);
        varSum += Math.pow(best.a + best.a * best.b * s, 2);
      }
      const w = z * sigma * Math.sqrt(1 + varSum);
      fc.push(f); lo.push(f - w); hi.push(f + w);
    }
    return { fc: fc, lo: lo, hi: hi, sigma: sigma, alpha: best.a, beta: best.b, phi: phi, n: y.length };
  }

  // Dự báo chuỗi % so cùng kỳ của một chỉ tiêu, h tháng sau kỳ cuối.
  function forecastSeries(st, s, h, opts) {
    const end = latestKey(st, s);
    if (!end) return null;
    const keys = monthsBack(end, (opts && opts.lookback) || 36);
    const t = tail(seq(st, s, keys));
    const r = holt(t.values, h, opts);
    if (!r) return null;
    const fkeys = [];
    for (let k = 1; k <= h; k++) fkeys.push(addMonths(end, k));
    return Object.assign(r, { hist: keys.slice(t.from), histValues: t.values, keys: fkeys, end: end });
  }

  // ---------- Ước tính CPI tháng tới theo hiệu ứng nền ----------
  // yoy(t+1) = (1 + yoy(t))·(1 + mom(t+1)) / (1 + mom(t−11)) − 1.
  // mom(t+1) giả định = bình quân của (a) mom cùng tháng các năm trước có số và (b) mom bình quân 3 tháng gần nhất.
  function cpiNext(st) {
    const end = latestKey(st, 'cpi.total.yoy');
    if (!end) return null;
    const next = addMonths(end, 1);
    const yoy = val(st, 'cpi.total.yoy', end);
    const base = val(st, 'cpi.total.mom', addMonths(next, -12));
    if (yoy == null || base == null) return { key: next, missing: 'mom' };
    const same = [];
    for (let y = 2; y <= 6; y++) { const v = val(st, 'cpi.total.mom', addMonths(next, -12 * y)); if (v != null) same.push(v); }
    same.unshift(base);
    const recent = seq(st, 'cpi.total.mom', monthsBack(end, 3)).filter(function (v) { return v != null; });
    const avg = function (a) { return a.reduce(function (x, v) { return x + v; }, 0) / a.length; };
    const seas = avg(same);
    const momAssumed = recent.length ? (seas + avg(recent)) / 2 : seas;
    const est = ((1 + yoy / 100) * (1 + momAssumed / 100) / (1 + base / 100) - 1) * 100;
    // Khoảng: mom thực tế thường lệch ±0,3 điểm so giả định.
    const lo = ((1 + yoy / 100) * (1 + (momAssumed - 0.3) / 100) / (1 + base / 100) - 1) * 100;
    const hi = ((1 + yoy / 100) * (1 + (momAssumed + 0.3) / 100) / (1 + base / 100) - 1) * 100;
    return { key: next, from: end, yoy: est, lo: lo, hi: hi, last: yoy, base: base, momAssumed: momAssumed, seasonal: seas, recent: recent.length ? avg(recent) : null };
  }

  // ---------- Kịch bản giá dầu / tỷ giá → CPI (tham số GIẢ ĐỊNH, người dùng chỉnh được) ----------
  const SCENARIO_DEFAULTS = {
    fuelWeight: 3.5,   // % tỷ trọng xăng dầu trực tiếp trong rổ CPI (giả định)
    oilPass: 0.7,      // tỷ lệ truyền giá dầu thế giới sang giá xăng trong nước (giả định)
    indirect: 0.3,     // tác động gián tiếp qua vận tải, sản xuất = 30% tác động trực tiếp (giả định)
    fxPass: 0.12,      // 1% VND mất giá → CPI tăng 0,12 điểm % (giả định)
  };
  function scenario(oilPct, fxPct, a) {
    a = Object.assign({}, SCENARIO_DEFAULTS, a || {});
    const oil = (Number(oilPct) || 0) * a.fuelWeight / 100 * a.oilPass * (1 + a.indirect);
    const fx = (Number(fxPct) || 0) * a.fxPass;
    return { oil: oil, fx: fx, total: oil + fx };
  }

  // ---------- Nhiệt kế kinh tế (trước gọi là đèn chu kỳ) ----------
  // Mỗi chỉ tiêu: so bình quân 3 tháng gần nhất với 3 tháng trước đó (% so cùng kỳ).
  const CYCLE = [
    { s: 'iip.total.yoy', label: 'Sản xuất công nghiệp' },
    { s: 'xk.total.yoy', label: 'Xuất khẩu' },
    { s: 'nk.total.yoy', label: 'Nhập khẩu (đầu vào sản xuất)' },
    { s: 'retail.total.yoy', label: 'Bán lẻ, dịch vụ tiêu dùng' },
    { s: 'vdt.total.ytd_yoy', label: 'Giải ngân vốn đầu tư công' },
  ];
  function trend(st, s, end) {
    const keys = monthsBack(end, 6);
    const v = seq(st, s, keys);
    const a = v.slice(3).filter(function (x) { return x != null; });
    const b = v.slice(0, 3).filter(function (x) { return x != null; });
    if (!a.length) return null;
    const avg = function (x) { return x.reduce(function (p, q) { return p + q; }, 0) / x.length; };
    const now = avg(a);
    const prev = b.length ? avg(b) : null;
    const d = prev == null ? 0 : now - prev;
    const state = now < 0 ? 'down' : d > 0.5 ? 'up' : d < -0.5 ? 'down' : 'flat';
    return { now: now, prev: prev, diff: prev == null ? null : d, state: state, last: v[5] };
  }
  function cycle(st, opts) {
    opts = opts || {};
    const end = opts.end || lastPeriod(st);
    if (!end) return null;
    const items = CYCLE.map(function (c) { return Object.assign({ s: c.s, label: c.label }, trend(st, c.s, end) || { state: null }); });
    const known = items.filter(function (x) { return x.state; });
    const score = known.reduce(function (p, x) { return p + (x.state === 'up' ? 1 : x.state === 'down' ? -1 : 0); }, 0);
    const growth = !known.length ? null : score >= 2 ? 'up' : score <= -2 ? 'down' : 'flat';
    const target = opts.cpiTarget == null ? 4.5 : opts.cpiTarget;
    const cpi = val(st, 'cpi.total.yoy', latestKey(st, 'cpi.total.yoy') || end);
    const infl = cpi == null ? null : cpi > target ? 'down' : cpi > target - 0.5 ? 'flat' : 'up';
    return { end: end, items: items, score: score, growth: growth, cpi: cpi, target: target, inflation: infl };
  }

  // ---------- Bảng tóm tắt tháng ----------
  const SUMMARY = [
    { base: 'iip.total', label: 'Chỉ số sản xuất công nghiệp (IIP)', kind: 'index' },
    { base: 'retail.total', label: 'Tổng mức bán lẻ, dịch vụ tiêu dùng', unit: 'nghìn tỷ đồng', scale: 1e-3 },
    { base: 'vdt.total', label: 'Vốn đầu tư từ ngân sách', unit: 'nghìn tỷ đồng', scale: 1e-3, plan: true },
    { base: 'xk.total', label: 'Xuất khẩu hàng hóa', unit: 'tỷ USD', scale: 1e-3 },
    { base: 'nk.total', label: 'Nhập khẩu hàng hóa', unit: 'tỷ USD', scale: 1e-3 },
    { base: 'balance', label: 'Cán cân thương mại', unit: 'tỷ USD', scale: 1e-3, derived: true },
    { base: 'kqt.total', label: 'Khách quốc tế', unit: 'nghìn lượt', scale: 1e-3 },
    { base: 'cpi.total', label: 'Chỉ số giá tiêu dùng (CPI)', kind: 'cpi' },
    { base: 'core', label: 'Lạm phát cơ bản', kind: 'cpi' },
    { base: 'fdi.real', label: 'FDI thực hiện', unit: 'tỷ USD', ytdOnly: true },
    { base: 'fdi.reg', label: 'FDI đăng ký', unit: 'tỷ USD', ytdOnly: true },
  ];
  function balance(st, k, ytd) {
    const x = ytd ? val(st, 'xk.total.ytd', k) : monthly(st, 'xk.total', k);
    const n = ytd ? val(st, 'nk.total.ytd', k) : monthly(st, 'nk.total', k);
    return x == null || n == null ? null : x - n;
  }
  // Mỗi dòng: { label, unit, m, mYoy, ytd, ytdYoy, plan } (null = chưa có số).
  function summary(st, k) {
    return SUMMARY.map(function (r) {
      const sc = r.scale || 1;
      const mul = function (v) { return v == null ? null : v * sc; };
      if (r.kind === 'index') {
        return { label: r.label, unit: '% so cùng kỳ', m: null, mYoy: val(st, r.base + '.yoy', k), ytd: null, ytdYoy: val(st, r.base + '.ytd_yoy', k), mom: val(st, r.base + '.mom', k), kind: r.kind };
      }
      if (r.kind === 'cpi') {
        return { label: r.label, unit: '%', m: val(st, r.base + '.mom', k), mYoy: val(st, r.base + '.yoy', k), ytd: val(st, r.base + '.ytd', k), ytdYoy: val(st, r.base + '.avg', k), kind: r.kind };
      }
      if (r.derived) return { label: r.label, unit: r.unit, m: mul(balance(st, k, false)), mYoy: null, ytd: mul(balance(st, k, true)), ytdYoy: null };
      return {
        label: r.label, unit: r.unit,
        m: r.ytdOnly ? null : mul(monthly(st, r.base, k)), mYoy: r.ytdOnly ? null : val(st, r.base + '.yoy', k),
        ytd: mul(val(st, r.base + '.ytd', k)), ytdYoy: val(st, r.base + '.ytd_yoy', k),
        plan: r.plan ? val(st, r.base + '.ytd_plan', k) : null,
      };
    });
  }

  // ---------- Danh mục cho biểu đồ ----------
  const CPI_GROUPS = [
    ['cpi.food', 'Hàng ăn, dịch vụ ăn uống'], ['cpi.bev', 'Đồ uống, thuốc lá'], ['cpi.cloth', 'May mặc, giày dép'],
    ['cpi.house', 'Nhà ở, điện nước, chất đốt'], ['cpi.hhold', 'Thiết bị, đồ dùng gia đình'], ['cpi.health', 'Thuốc, dịch vụ y tế'],
    ['cpi.transport', 'Giao thông'], ['cpi.telecom', 'Thông tin, truyền thông'], ['cpi.edu', 'Giáo dục'],
    ['cpi.culture', 'Văn hóa, giải trí, du lịch'], ['cpi.other', 'Hàng hóa, dịch vụ khác'],
    ['cpi.gold', 'Giá vàng'], ['cpi.usd', 'Giá đô la Mỹ'],
  ];
  const XK_ITEMS = [
    ['xk.elec', 'Điện tử, máy tính'], ['xk.phone', 'Điện thoại, linh kiện'], ['xk.mach', 'Máy móc, thiết bị'],
    ['xk.textile', 'Dệt may'], ['xk.shoes', 'Giày dép'], ['xk.wood', 'Gỗ, sản phẩm gỗ'], ['xk.seafood', 'Thủy sản'],
    ['xk.transport', 'Phương tiện vận tải'], ['xk.coffee', 'Cà phê'], ['xk.rice', 'Gạo'],
  ];
  const NK_ITEMS = [
    ['nk.elec', 'Điện tử, máy tính'], ['nk.mach', 'Máy móc, thiết bị'], ['nk.fabric', 'Vải'], ['nk.plastic', 'Chất dẻo'],
    ['nk.steel', 'Sắt thép'], ['nk.fuel', 'Xăng dầu'], ['nk.crude', 'Dầu thô'], ['nk.coal', 'Than đá'],
  ];
  const KQT_ITEMS = [
    ['kqt.cn', 'Trung Quốc'], ['kqt.kr', 'Hàn Quốc'], ['kqt.tw', 'Đài Loan'], ['kqt.us', 'Hoa Kỳ'], ['kqt.jp', 'Nhật Bản'],
    ['kqt.in', 'Ấn Độ'], ['kqt.ru', 'Nga'], ['kqt.europe', 'Châu Âu'],
  ];

  // Danh sách mục (s, nhãn) → [{ label, v, extra }] theo kỳ k, xếp giảm dần theo v, bỏ mục thiếu số.
  function ranked(st, items, meas, k, extraMeas) {
    return items.map(function (it) {
      return { s: it[0], label: it[1], v: val(st, it[0] + '.' + meas, k), extra: extraMeas ? val(st, it[0] + '.' + extraMeas, k) : null };
    }).filter(function (x) { return x.v != null; }).sort(function (a, b) { return b.v - a.v; });
  }

  // File chưa xử lý: danh sách từ src=vnlist trừ những file đã có trong vn_macro_files (ok hoặc lỗi gần đây).
  function pendingFiles(list, done, now) {
    const seen = {};
    (done || []).forEach(function (f) { seen[f.url] = f; });
    now = now || Date.now();
    // Một kỳ có thể có nhiều file (bản sửa "-1", "-thay-doi"...): đọc file tải lên sau cùng của kỳ đó.
    // File mới nhất đọc lỗi (vd bản tiếng Anh đặt tên như bản tiếng Việt) → lùi về file cũ hơn cùng kỳ chưa đọc.
    // File lỗi chỉ thử lại sau 7 ngày (có thể bộ đọc đã được sửa), và chỉ khi kỳ đó chưa có file nào đọc được.
    const byKey = {};
    (list || []).forEach(function (f) { const k = mkey(f.y, f.m); (byKey[k] = byKey[k] || []).push(f); });
    const pick = {};
    Object.keys(byKey).forEach(function (k) {
      const files = byKey[k].slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      let retry = null;
      for (let i = 0; i < files.length; i++) {
        const d = seen[files[i].url];
        if (!d) { pick[files[i].url] = true; return; }
        if (d.ok) return;
        if (!retry && now - Date.parse(d.processed_at || 0) > 7 * 86400000) retry = files[i];
      }
      if (retry) pick[retry.url] = true;
    });
    return (list || []).filter(function (f) { return pick[f.url]; });
  }

  VST.macroVn = {
    toStore: toStore, mergeStore: mergeStore, mkey: mkey, parseKey: parseKey, addMonths: addMonths, keyMs: keyMs, monthLabel: monthLabel,
    val: val, latestKey: latestKey, lastPeriod: lastPeriod, monthsBack: monthsBack, seq: seq, monthly: monthly, ytdCurve: ytdCurve,
    tail: tail, holt: holt, forecastSeries: forecastSeries, cpiNext: cpiNext, scenario: scenario, SCENARIO_DEFAULTS: SCENARIO_DEFAULTS,
    trend: trend, cycle: cycle, CYCLE: CYCLE, summary: summary, balance: balance, ranked: ranked, pendingFiles: pendingFiles,
    CPI_GROUPS: CPI_GROUPS, XK_ITEMS: XK_ITEMS, NK_ITEMS: NK_ITEMS, KQT_ITEMS: KQT_ITEMS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
