// Tính sẵn cả thị trường một lần sau mỗi phiên (VST.dailyJob): lọc mã, điểm mua Quant, mẫu hình. Dùng nguyên các file js/ của web, không viết lại phép tính.
// Máy chủ miễn phí chỉ cho mỗi lượt gọi khoảng 2 giây tính toán, nên việc được chia nhỏ: mỗi lượt làm MỘT phần rồi ghi vào bảng daily_scan (mục 18 supabase/schema.sql).
//   step({ day, parts: [phần đã có], ds, tam }) → { rows: { phần: chữ }, note } | { wait: lý do } | { done: true }
// Các phần của một phiên:
//   ds      danh sách mã của phiên, chia nhóm (nhóm mã sôi động có quét mẫu hình), số lượng từng sàn
//   tam     lợi nhuận quý, P/E và các lần báo mẫu hình (dùng cho tkmau, thu), dùng tạm trong lúc tính (xong thì máy chủ xóa)
//   c0…cN   chỉ số lọc mã (VST.scan.metrics) từng nhóm: { f: [tên cột], r: [[mã, …]], x: [mã không đủ số] }
//   m0…mK   mẫu hình (VST.patterns) của nhóm mã sôi động: { r: [[mã, …]] }
//   quant   điểm Mạnh mà êm, điểm mua của tab Hôm nay và Mua gì ngày mai
//   diem    bảng điểm phiên cuối (đủ đặc điểm), điểm 61 phiên của từng mã, sổ điểm mua 60 phiên, lãi quý và P/E: để vst-mcp chạy Kiểm trước khi mua (js/pre-buy.js) mà không phải tải cả rổ
//   tkmau   thống kê từng mẫu hình trên cả nhóm mã sôi động (VST.patterns.Market, tab Mẫu nào hiệu quả)
//   thu     chạy thử danh mục mua theo mẫu hình (VST.patternSim, tab Chạy thử) với thiết lập mặc định của trang
//   kcw     các lần mua chứng quyền trong ~400 ngày để kiểm chứng "mua kiểu nào thì có lãi" (VST.cwStudy, tab Kiểm chứng của trang Chứng quyền & Phái sinh)
//   diem, tkmau, thu, kcw là phần phụ: mỗi phần thử tối đa 2 lần (dấu <tên>x1, <tên>x2 ghi trước khi chạy), vẫn hỏng thì bỏ qua để các phần chính không bị kẹt.
//   xong    tóm tắt; có phần này thì vst-mcp mới đọc phiên đó
// Chỉ đọc nguồn công khai VNDirect. Chạy được ở Deno (index.ts) và Node (tests/daily-job.test.js).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const HOSTS = ['https://api-finfo.vndirect.com.vn/v4/', 'https://finfo-api.vndirect.com.vn/v4/'];
  const VN = 7 * 3600000, DAY = 86400000;
  const HOT = 70, COLD = 260;      // số mã mỗi nhóm: có quét mẫu hình | chỉ tính chỉ số
  const HOT_VALUE = 1e9;           // GTGD phiên từ mức này mới quét mẫu hình
  const DAYS = 420, KEEP = 10, SESSIONS = 40, MAX_BUY = 30, HIST = 61;
  const FIELDS = ['price', 'chg1', 'c5', 'c20', 'c60', 'c120', 'ma20', 'ma50', 'ma200', 'rsi', 'macd', 'signal', 'hist', 'macdCrossAgo', 'vol', 'avgVol20', 'volRatio', 'value20', 'high52', 'low52', 'fromHigh52', 'ph20', 'ph50', 'earn', 'earnG', 'pe', 'pePos', 'edgeNext'];

  // ---------- Nguồn ----------
  async function rowsOf(path) {
    let err;
    for (const h of HOSTS) {
      try {
        const r = await fetch(h + path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); if (!j || !Array.isArray(j.data)) throw new Error('dữ liệu lạ');
        return j.data;
      } catch (e) { err = e; }
    }
    throw err;
  }
  // Nến ngày đã điều chỉnh của nhiều mã, cùng cách đọc với VndirectSource._bulkDaily (js/data.js). Mỗi lệnh khoảng 12.000 dòng, đọc lần lượt cho nhẹ bộ nhớ.
  async function bars(list, day) {
    const from = new Date(Date.parse(day + 'T00:00:00Z') - DAYS * DAY).toISOString().slice(0, 10), t0 = Date.parse(from + 'T00:00:00Z') / 1000, out = {}, n = 40, groups = [];
    for (let i = 0; i < list.length; i += n) groups.push(list.slice(i, i + n));
    let next = 0; const times = {};
    await Promise.all([1, 2, 3].map(async function () {
      while (next < groups.length) {
        const g = groups[next++];
        const rows = await rowsOf('stock_prices?sort=date:asc&size=' + (g.length * 310) + '&fields=code,date,adOpen,adHigh,adLow,adClose,nmVolume&q=' + encodeURIComponent('code:' + g.join(',') + '~date:gte:' + from + '~date:lte:' + day));
        rows.forEach(function (o) {
          const t = times[o.date] || (times[o.date] = Date.parse(o.date + 'T00:00:00Z') / 1000), b = { time: t, open: +o.adOpen, high: +o.adHigh, low: +o.adLow, close: +o.adClose, volume: +o.nmVolume || 0 };
          if (t >= t0 && b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0) (out[o.code] = out[o.code] || []).push(b);
        });
      }
    }));
    const X = VST.exchanges;
    Object.keys(out).forEach(function (s) { out[s] = X && X.cleanBars ? X.cleanBars(s, out[s]) : out[s]; if (!out[s] || !out[s].length) delete out[s]; });
    return out;
  }

  // ---------- Tiện ích ----------
  const sig = function (v) { return v == null || typeof v !== 'number' ? (v === undefined ? null : v) : !isFinite(v) ? null : v === 0 ? 0 : +v.toPrecision(6); };
  const rnd = function (v, d) { const k = Math.pow(10, d); return v == null || !isFinite(v) ? null : Math.round(v * k) / k; };
  const sectorOf = function (s) { const u = VST.universe.info[s]; return (u && u.sector) || ''; };
  const exchangeOf = function (s) { const u = VST.universe.info[s], e = (u && u.exchange) || 'hose'; return VST.exchanges ? VST.exchanges.spec(s, e) : e; };
  const lastDay = function (b) { return new Date(b[b.length - 1].time * 1000).toISOString().slice(0, 10); };

  // js/earnings.js và js/pe-rank.js giữ số trong localStorage; ở đây là một kho nhỏ trong bộ nhớ, ghi ra phần `tam` để lượt sau dùng lại, khỏi tải lại.
  const mem = {};
  root.localStorage = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
  const KEYS = ['vst.earn.v2', 'vst.perank.v1'];
  async function facts(tam) {
    if (tam) { const o = JSON.parse(tam); KEYS.forEach(function (k) { if (o[k] && !mem[k]) mem[k] = o[k]; }); }
    await VST.earnings.load();
  }

  // GTGD theo đồng, như valueDong của js/data.js: nguồn có lúc trả theo nghìn đồng, thiếu thì KL × giá.
  const dong = function (v, vol, close) { const c = close > 1000 ? close / 1000 : close, est = vol > 0 && c > 0 ? vol * c * 1000 : 0; return !(v > 0) ? est : est && v < est / 30 ? v * 1000 : v; };

  // ---------- Các phần ----------
  // Danh sách mã có trong phiên. Nguồn chưa có đủ phiên này thì trả { wait } (ngày nghỉ, hoặc chưa cập nhật).
  async function list(day) {
    const floors = await Promise.all(['HOSE', 'HNX', 'UPCOM'].map(function (f) { return rowsOf('stock_prices?sort=code&size=2000&fields=code,type,close,nmVolume,nmValue&q=' + encodeURIComponent('floor:' + f + '~date:' + day)); }));
    const val = {}, san = {};
    floors.forEach(function (rows, i) {
      const l = rows.filter(function (o) { return o && o.code && (!o.type || String(o.type).toUpperCase() === 'STOCK'); }); san[['HOSE', 'HNX', 'UPCOM'][i]] = l.length;
      l.forEach(function (o) { if (VST.universe.info[o.code]) val[o.code] = Math.max(val[o.code] || 0, dong(+o.nmValue, +o.nmVolume, +o.close)); });
    });
    const all = Object.keys(val).sort(function (a, b) { return val[b] - val[a] || (a < b ? -1 : 1); });
    if (all.length < 1000 || san.HOSE < 300 || val[all[0]] < 1e9) return { wait: 'nguồn chưa có đủ phiên ' + day };
    const hot = all.filter(function (s) { return val[s] >= HOT_VALUE; }), cold = all.slice(hot.length), groups = [];
    for (let i = 0; i < hot.length; i += HOT) groups.push(hot.slice(i, i + HOT));
    const m = groups.length;
    for (let i = 0; i < cold.length; i += COLD) groups.push(cold.slice(i, i + COLD));
    return { ds: { day: day, san: san, m: m, groups: groups, basket: all.filter(function (s) { return val[s] >= VST.config.daily.prefilterValue; }) } };
  }

  function metricRow(s, b) {
    const m = VST.scan.metrics(b); if (!m) return null;
    const x = VST.earnings.info(s), v = VST.peRank.info(s);
    const o = { price: m.price, chg1: m.chg1, c5: m.chg[5], c20: m.chg[20], c60: m.chg[60], c120: m.chg[120], ma20: m.ma[20], ma50: m.ma[50], ma200: m.ma[200], rsi: m.rsi, macd: m.macd, signal: m.signal, hist: m.hist, macdCrossAgo: m.macdCrossAgo, vol: m.vol, avgVol20: m.avgVol20, volRatio: m.volRatio, value20: m.value20,
      high52: m.high52, low52: m.low52, fromHigh52: m.fromHigh52, ph20: m.prevHigh[20], ph50: m.prevHigh[50], earn: x ? x.kind : null, earnG: x && x.kind !== 'loss' ? x.g : null, pe: v ? v.pe : null, pePos: v ? v.pos : null, edgeNext: VST.earnings.rank(s) >= 2 ? 1 : 0 };
    return [s].concat(FIELDS.map(function (k) { return sig(o[k]); }));
  }
  // Mẫu hình của một mã: [mã, GTGD TB20 tỷ, [[mẫu, đang hình thành, ngày báo, bao nhiêu phiên trước, hình dạng, khối lượng, xu hướng, trạng thái, mức phá vỡ, cắt lỗ, mục tiêu, % từ lúc báo, % tới mức phá vỡ, điểm tin cậy]]]
  function patternRow(s, b) {
    const P = VST.patterns, c = VST.config.patterns.vn, r = P.scan(b, { minPct: c.minPct, year: 250 }); if (!r.ctx) return null;
    const hits = r.events.filter(function (e) { return e.i >= r.n - KEEP; }).concat(r.forming).map(function (e) {
      const h = P.pack(r, e), q = P.confidence(h, null, c.scale);
      return [h.id, h.forming ? 1 : 0, new Date(h.t * 1000).toISOString().slice(0, 10), h.ago, rnd(h.shape, 0), rnd(h.vol, 0), rnd(h.trend, 0), h.state, sig(h.geo.level == null ? null : h.geo.level), sig(h.stop), sig(h.target), h.since == null ? null : rnd(h.since * 100, 1), h.dist == null ? null : rnd(h.dist * 100, 1), q.score];
    });
    const old = r.events.map(function (e) { return [ids().at[e.id], e.i - r.n, e.dir, rnd(e.shape, 1), e.vol == null ? null : rnd(e.vol, 1), e.trend == null ? null : rnd(e.trend, 1), sig(e.stop), sig(e.target)]; });
    return { row: hits.length ? [s, rnd(r.ctx.value20 / 1e6, 1), hits] : null, old: old };
  }
  const ids = function () { if (!ids.at) { ids.list = VST.patterns.LIST.map(function (p) { return p.id; }); ids.at = {}; ids.list.forEach(function (k, i) { ids.at[k] = i; }); } return ids; };
  async function chunk(ds, k, tam) {
    const got = await Promise.all([bars(ds.groups[k], ds.day), facts(tam)]), by = got[0], bad = [], r = [], m = [], old = {};
    if (Object.keys(by).length < ds.groups[k].length * 0.5) throw new Error('nhóm ' + k + ' thiếu giá');
    ds.groups[k].forEach(function (s) {
      const b = by[s], x = b && lastDay(b) === ds.day ? metricRow(s, b) : null; if (!x) { bad.push(s); return; } r.push(x);
      if (k < ds.m) { const p = patternRow(s, b); if (p) { if (p.row) m.push(p.row); old[s] = p.old; } }
    });
    const rows = {}; rows['c' + k] = JSON.stringify({ f: FIELDS, r: r, x: bad }); if (k < ds.m) { rows['m' + k] = JSON.stringify({ r: m }); const t = JSON.parse(tam || '{}'); t.ev = Object.assign(t.ev || {}, old); rows.tam = JSON.stringify(t); }
    return { rows: rows, note: r.length + ' mã' };
  }

  // Cùng cách làm với tab Hôm nay (js/daily-page.js) và Mua gì ngày mai (js/tomorrow-page.js).
  async function quant(ds, tam) {
    const E = VST.edge, T = VST.tomorrow, D = VST.daily, X = VST.earnings, cfg = VST.config.daily;
    const by = (await Promise.all([bars(ds.basket, ds.day), facts(tam)]))[0], syms = Object.keys(by), data = { symbols: syms, bars: by };
    if (syms.length < ds.basket.length * 0.8) throw new Error('rổ Quant thiếu giá: ' + syms.length + '/' + ds.basket.length);
    const pn = E.panel(data, sectorOf, { sessions: SESSIONS }), at = E.latest(pn, data);
    const pk = E.picks(pn, data, { rank: X.rank, max: MAX_BUY, maxWatch: 30, maxChase: 15, ceil: function (r, b) { const m = D.metricsAt(b, r.i, exchangeOf(r.symbol)); return !!m && m.nearCeil; } });
    const why = function (r) { return E.prioWhy(r); };
    const row = function (r, tier) {
      const b = by[r.symbol], o = { s: r.symbol, k: r.kind, d: r.score, u: r.prio, sau: E.later(r) ? 1 : 0, hang: X.rank(r.symbol), g: b[r.i].close, tg: rnd((b[r.i].close / b[r.i - 1].close - 1) * 100, 2), kl: rnd(r.f.vr1, 2), ly: E.reasons(r), vi: why(r), lai: X.text(r.symbol) || undefined, pe: VST.peRank.text(r.symbol) || undefined, tran: r.stuck ? 1 : undefined };
      if (tier === 'buy' && r.kind !== 'cheap') { const st = E.story(pn, data, r.symbol); if (st) o.st = [st.gap, st.run, st.g == null ? null : rnd(st.g * 100, 1), E.storyKind(st)]; }
      return o;
    };
    const tm = T.pick(data, sectorOf, exchangeOf, { perGroup: VST.config.tomorrow.perGroup, rank: X.rank, edge: at });
    const rows = []; at.forEach(function (r, s) { rows.push([s, r.score, r.kind, r.prio, E.later(r) ? 1 : 0].concat(E.PARTS.map(function (p) { return r.parts[p.id]; }))); });
    const kinds = {}; Object.keys(E.KINDS).forEach(function (k) { const f = E.FACTS[k]; kinds[k] = { ten: E.KINDS[k].label, mo_ta: E.KINDS[k].desc, do: f ? [f.a[1], f.b[1], f.years] : undefined }; });
    return { rows: { quant: JSON.stringify({ t: new Date(pk.t * 1000).toISOString().slice(0, 10), scanned: pk.scanned, basket: syms.length, parts: E.PARTS.map(function (p) { return p.label; }), sell: { diem: E.SELL.score, lo: rnd(E.SELL.loss * 100, 1) }, kinds: kinds, rows: rows,
      buy: pk.buy.map(function (r) { return row(r, 'buy'); }), buyTotal: pk.buyTotal, watch: pk.watch.map(function (r) { return row(r, 'watch'); }), watchTotal: pk.watchTotal, chase: pk.chase.map(function (r) { return row(r, 'chase'); }), chaseTotal: pk.chaseTotal,
      mai: tm.groups.map(function (g) { const f = E.FACTS[g.id]; return { id: g.id, ten: g.label, mo_ta: g.desc, tong: g.total, bo: g.weak || 0, do: f ? [f.a[1], f.b[1], f.years] : undefined, ma: g.picks.map(function (p) { return { s: p.symbol, d: p.score, u: p.prio, g: p.price, tg: rnd(p.change * 100, 2), ly: p.reasons, moc: sig(p.level), them: p.also && p.also.length ? p.also : undefined }; }) }; }) }) }, note: pk.buyTotal + ' điểm mua' };
  }

  // Bảng điểm cho Kiểm trước khi mua (js/pre-buy.js) và sổ điểm mua (renderLedger, renderCheck của js/daily-page.js), cùng cách làm với hai nơi đó.
  async function score(ds, tam) {
    const E = VST.edge, X = VST.exchanges, U = VST.universe.info, cfg = VST.config.daily, H = cfg.checkHold, N = cfg.checkSessions;
    const by = (await Promise.all([bars(ds.basket, ds.day), facts(tam)]))[0], data = { symbols: Object.keys(by), bars: by };
    if (data.symbols.length < ds.basket.length * 0.8) throw new Error('rổ Quant thiếu giá: ' + data.symbols.length + '/' + ds.basket.length);
    const pn = E.panel(data, sectorOf, { sessions: N + H + 1 }), n = pn.days.length, last = pn.at.get(pn.days[n - 1]), days = pn.days.slice(-HIST), rows = {}, hist = {}, time = {};
    let keys = null; const p4 = function (v) { return v == null || !isFinite(v) ? null : +v.toPrecision(5); };
    last.forEach(function (r, s) { keys = keys || Object.keys(r.f); rows[s] = [r.score, r.prev, r.kind, r.prio, E.PARTS.map(function (p) { return r.parts[p.id]; }), keys.map(function (k) { return p4(r.f[k]); }), r.prioParts ? r.prioParts.map(function (v) { return rnd(v, 3); }) : null]; });
    days.forEach(function (d, i) { pn.at.get(d).forEach(function (r, s) { time[d] = r.time; const h = hist[s] || (hist[s] = [[], {}]); while (h[0].length < i) h[0].push(null); h[0][i] = r.score; if (r.kind) h[1][i] = r.kind; }); });
    const t0 = time[days[0]], t1 = time[days[days.length - 1]];
    const past = VST.peRank.past ? await VST.peRank.past(t0, t1).catch(function () { return 0; }) : 0, cheap = {};
    if (past && E.markCheap(pn)) days.slice(0, -1).forEach(function (d, i) { pn.at.get(d).forEach(function (r, s) { if (r.kind === 'cheap') (cheap[s] = cheap[s] || []).push(i); }); });
    const led = E.ledger(pn, data, { sessions: N, top: cfg.maxPicks, ceil: function (s, g, t) { return g >= X.bandAt(X.band(s, (U[s] && U[s].exchange) || 'hose'), t) - 0.005; } });
    const rc = E.recent(pn, data, H, function (r) { return E.isBuy(r.kind) ? (E.trial(r) ? [r.kind] : [r.kind, 'buy']) : r.kind ? [r.kind] : []; }), rec = {};
    Object.keys(rc).forEach(function (k) { const x = rc[k]; rec[k] = [x.n, rnd(x.ex * 100, 2), rnd(x.raw * 100, 2), rnd(x.win * 100, 0)]; });
    const ea = JSON.parse(mem[KEYS[0]] || '{}'), pe = JSON.parse(mem[KEYS[1]] || '{}');
    return { rows: { diem: JSON.stringify({ days: days, times: days.map(function (d) { return time[d]; }), keys: keys, rows: rows, hist: hist, cheap: cheap, past: past, N: N, H: H, recent: rec, facts: { earn: ea, pe: pe },
      led: led.map(function (x) { return [x.symbol, x.kind, x.late ? 1 : 0, x.trial ? 1 : 0, x.t, x.open ? 1 : 0, x.soon ? 1 : 0, x.why, x.outT, x.days, rnd(x.ret * 100, 2), x.mkt == null ? null : rnd(x.mkt * 100, 2), x.score]; }) }) }, note: led.length + ' lần mua thử' };
  }

  // Dựng lại kho của bộ quét mẫu hình (VST.patterns.session) từ các lần báo đã tìm ở từng nhóm, khỏi quét lại.
  async function pool(ds, tam) {
    const P = VST.patterns, c = VST.config.patterns.vn, ev = JSON.parse(tam || '{}').ev || {}, list = [].concat.apply([], ds.groups.slice(0, ds.m)).filter(function (s) { return ev[s]; }), by = await bars(list, ds.day), out = [];
    list.forEach(function (s) {
      const b = by[s]; if (!b || lastDay(b) !== ds.day) return; const d = P.prepare(b, { minPct: c.minPct, year: 250 }), val = new Float64Array(d.n); let x = 0;
      for (let i = 0; i < d.n; i++) { x += d.c[i] * d.v[i]; if (i >= 20) x -= d.c[i - 20] * d.v[i - 20]; val[i] = x / Math.min(i + 1, 20); }
      out.push({ s: s, d: d, val: val, events: ev[s].map(function (e) { return { id: ids().list[e[0]], i: e[1] + d.n, dir: e[2], shape: e[3], vol: e[4], trend: e[5], stop: e[6], target: e[7] }; }).filter(function (e) { return e.i >= 0; }) });
    });
    if (out.length < list.length * 0.8) throw new Error('mẫu hình thiếu giá: ' + out.length + '/' + list.length);
    return out;
  }
  async function stats(ds, tam) {
    const P = VST.patterns, c = VST.config.patterns.vn, items = await pool(ds, tam), mk = P.Market({ minValue: c.statMin * 1e6, cuts: c.cuts.map(function (x) { return x * 1e6; }) });
    items.forEach(mk.add); return { rows: { tkmau: JSON.stringify(P.slim(mk.result())) }, note: items.length + ' mã' };
  }
  // Thiết lập mặc định của tab Chạy thử (js/pattern-sim-view.js): vốn 1 tỷ, tối đa 8 mã, giữ 20 phiên, bán theo cắt lỗ và mục tiêu của mẫu, điểm từ 50, GTGD từ 10 tỷ.
  async function trial(ds, tam) {
    const S = VST.patternSim, P = VST.patterns, items = (await pool(ds, tam)).map(function (x) { return Object.assign(x, { events: x.events.filter(function (e) { return e.dir > 0; }) }); }), from = new Date(Date.parse(ds.day + 'T00:00:00Z') - (DAYS + 90) * DAY).toISOString().slice(0, 10);
    const ix = (await rowsOf('vnmarket_prices?sort=date:asc&size=600&fields=code,date,close&q=' + encodeURIComponent('code:VNINDEX~date:gte:' + from + '~date:lte:' + ds.day))).filter(function (o) { return +o.close > 0; }), up = P.LIST.filter(function (p) { return p.dir > 0; }).map(function (p) { return p.id; });
    const cfg = { capital: 1e9, unit: 1000, lot: 100, maxPos: 8, hold: 20, exit: 'plan', fee: 0.0015, tax: 0.001, slip: 0.001, settle: 2, minValue: 1e7, minScore: 50, trend: false, ppy: 250, index: ix.length > 60 ? { t: ix.map(function (o) { return Date.parse(o.date + 'T00:00:00Z') / 1000; }), c: ix.map(function (o) { return +o.close; }) } : null };
    const runs = [['auto', 'Tự chọn: mẫu từng hơn thị trường tính tới ngày mua', null]].concat(P.PRESETS.filter(function (x) { return x.dir > 0 && x.ids; }).map(function (x) { return [x.id, x.label, x.ids]; })).map(function (x) {
      const c = Object.assign({}, cfg, { ids: x[2] || up, adaptive: x[0] === 'auto' }), r = S.run(items, c), m = r.metrics; if (!m) return null; const c2 = c.adaptive ? Object.assign({}, c, { picks: r.chosen }) : c, lk = S.luck(items, c2, m.total, 20);
      return { id: x[0], ten: x[1], tu: r.days[0], m: m, luck: lk && lk.beat, kieu: S.variants(items, c2), thang: S.monthly(r.days, r.equity, cfg.capital), chon: c.adaptive && r.chosen.length ? r.chosen[r.chosen.length - 1].ids : undefined,
        lenh: r.trades.slice(-12).map(function (t) { return [t.s, t.id, t.t0, t.t1, rnd(t.ret * 100, 1), t.why]; }), mo: r.open.map(function (t) { return [t.s, t.id, t.t0, rnd(t.ret * 100, 1), t.held]; }) };
    }).filter(Boolean);
    return { rows: { thu: JSON.stringify({ cfg: Object.assign({}, cfg, { index: !!cfg.index }), ma: items.length, runs: runs }) }, note: runs.length + ' bộ luật' };
  }

  // Tab Kiểm chứng của trang Chứng quyền & Phái sinh (js/cw-study-view.js): cả thị trường CW ~400 ngày, đã trừ phí, thuế, không cắt lỗ. Chỉ giữ lần mua ở mã khớp trung bình từ 50 triệu một phiên (mặc định của trang).
  // r = 'ngày,mã,nhóm của 9 yếu tố,lãi sau 3,5,10,20 phiên (phần nghìn)' cách nhau dấu ;. t = mã có khớp ở phiên cuối.
  const CWMIN = 5e7;
  async function warrants(ds) {
    const C = VST.cwStudy, W = VST.warrants, cfg = VST.config.warrants, from = new Date(Date.parse(ds.day + 'T00:00:00Z') - cfg.studyDays * DAY).toISOString().slice(0, 10), enc = encodeURIComponent, sec = function (d) { return Date.parse(d + 'T00:00:00Z') / 1000; };
    const l = await rowsOf('derivatives?size=5000&fields=code,cwType,issuer,exercisePrice,exerciseRatio,expiryDate,lastTradingDate,firstTradingDate,underlyingAsset&q=' + enc('derType:CW~lastTradingDate:gte:' + ds.day));
    const map = W.parseSsi({ data: l.map(function (r) { return { stockSymbol: r.code, underlyingSymbol: r.underlyingAsset, issuerName: r.issuer, coveredWarrantType: r.cwType, exercisePrice: r.exercisePrice, exerciseRatio: r.exerciseRatio, maturityDate: r.expiryDate, lastTradingDate: r.lastTradingDate, firstTradingDate: r.firstTradingDate }; }) }).terms;
    const terms = Object.keys(map).map(function (k) { return map[k]; }).filter(function (t) { return t.type !== 'P' && !(t.first && t.first > ds.day); }), us = Array.from(new Set(terms.map(function (t) { return t.under; }))), known = {}; terms.forEach(function (t) { known[t.sym] = 1; });
    if (terms.length < 50) throw new Error('thiếu điều khoản chứng quyền: ' + terms.length);
    const cut = []; for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(ds.day + 'T00:00:00Z'); t += 50 * DAY) cut.push([new Date(t).toISOString().slice(0, 10), new Date(Math.min(t + 49 * DAY, Date.parse(ds.day + 'T00:00:00Z'))).toISOString().slice(0, 10)]);
    const cw = {}, under = {}; let next = 0;
    await Promise.all([1, 2, 3].map(async function () { while (next < cut.length) { const c = cut[next++]; (await rowsOf('derivative_prices?size=20000&fields=code,date,open,close,nmVolume&q=' + enc('type:CW~date:gte:' + c[0] + '~date:lte:' + c[1]))).forEach(function (o) { if (known[o.code] && +o.close > 0) (cw[o.code] = cw[o.code] || []).push({ time: sec(o.date), open: +o.open || 0, close: +o.close, volume: +o.nmVolume || 0 }); }); } }));
    const ub = await rowsOf('stock_prices?size=' + us.length * 400 + '&fields=code,date,adOpen,adClose&q=' + enc('code:' + us.join(',') + '~date:gte:' + new Date(Date.parse(from + 'T00:00:00Z') - 130 * DAY).toISOString().slice(0, 10) + '~date:lte:' + ds.day));
    ub.forEach(function (o) { if (+o.adClose > 0) (under[o.code] = under[o.code] || []).push({ time: sec(o.date), open: +o.adOpen, close: +o.adClose, volume: 1 }); });
    const asc = function (a, b) { return a.time - b.time; }; [cw, under].forEach(function (m) { Object.keys(m).forEach(function (k) { m[k].sort(asc); }); });
    if (!Object.keys(cw).some(function (k) { return cw[k].some(function (b) { return b.open > 0; }); })) throw new Error('nguồn không có giá mở cửa chứng quyền');
    const set = C.build({ terms: terms, bars: cw, under: under }, { rate: cfg.rate }), R = C.HOLDS.map(function (h) { return C.returns(set, { hold: h, stop: 0, fee: cfg.fee, tax: cfg.tax, minValue: CWMIN }); });
    const G = C.FACTORS.map(function (f) { const o = {}; f.groups.forEach(function (g, i) { o[g[0]] = i; }); return [f.id, o]; }), code = function (x) { return G.map(function (g) { const i = g[1][x.g[g[0]]]; return i == null ? '-' : i; }).join(''); };
    const days = Array.from(new Set(set.rows.map(function (x) { return x.day; }))).sort(function (a, b) { return a - b; }), di = {}, syms = [], si = {}, out = []; days.forEach(function (d, i) { di[d] = i; });
    set.rows.forEach(function (x, i) { const r = R.map(function (q) { return q[i] == null ? '' : Math.round(q[i] * 1000); }); if (r[0] === '') return; if (si[x.sym] == null) { si[x.sym] = syms.length; syms.push(x.sym); } out.push(di[x.day] + ',' + si[x.sym] + ',' + code(x) + ',' + r.join(',')); });
    return { rows: { kcw: JSON.stringify({ day: ds.day, from: from, min: CWMIN, count: set.count, holds: C.HOLDS, days: days, syms: syms, r: out.join(';'), t: C.today(set, {}, CWMIN).map(function (x) { return [x.sym, code(x), x.price, Math.round(x.avgValue / 1e5) / 10, x.days]; }) }) }, note: out.length + ' lần mua, ' + set.count + ' mã' };
  }

  function finish(ds, parts) {
    const P = VST.patterns, mau = {}; P.LIST.forEach(function (p) { mau[p.id] = [p.label, p.group, p.dir]; });
    return { rows: { xong: JSON.stringify({ day: ds.day, san: ds.san, ma: ds.groups.reduce(function (n, g) { return n + g.length; }, 0), c: ds.groups.length, m: ds.m, hot: ds.groups.slice(0, ds.m).reduce(function (n, g) { return n + g.length; }, 0), mau: mau, nhom: P.GROUPS.map(function (g) { return [g.id, g.label]; }), phan: parts.length }) }, note: 'đủ' };
  }

  // Phần tiếp theo còn thiếu (tên) | null khi đã xong.
  function next(parts, ds) {
    const has = function (p) { return parts.indexOf(p) >= 0; };
    const want = function (p) { return !has(p) && !has(p + 'x2'); };
    if (has('xong')) return null; if (!has('ds') || !ds) return 'ds';
    if (!has('quant')) return 'quant'; if (want('diem')) return 'diem';
    for (let k = 0; k < ds.groups.length; k++) if (!has('c' + k)) return 'c' + k;
    if (want('tkmau')) return 'tkmau'; if (want('thu')) return 'thu'; if (want('kcw')) return 'kcw';
    return 'xong';
  }
  // Dấu cần ghi trước khi chạy một phần phụ → { tên: '1' } | null.
  function mark(parts, p) { return ['diem', 'tkmau', 'thu', 'kcw'].indexOf(p) < 0 ? null : JSON.parse('{"' + p + (parts.indexOf(p + 'x1') < 0 ? 'x1' : 'x2') + '":"1"}'); }
  async function step(st) {
    const parts = st.parts || [], ds = st.ds ? JSON.parse(st.ds) : null, p = next(parts, ds);
    if (!p) return { done: true };
    if (p === 'ds') {
      const l = await list(st.day); if (l.wait) return l;
      KEYS.forEach(function (k) { delete mem[k]; }); await facts(null);
      const tam = {}; KEYS.forEach(function (k) { if (mem[k]) tam[k] = mem[k]; });
      return { part: p, rows: { ds: JSON.stringify(l.ds), tam: JSON.stringify(tam) }, note: l.ds.groups.length + ' nhóm' };
    }
    const r = p === 'quant' ? await quant(ds, st.tam) : p === 'diem' ? await score(ds, st.tam) : p === 'tkmau' ? await stats(ds, st.tam) : p === 'thu' ? await trial(ds, st.tam) : p === 'kcw' ? await warrants(ds) : p === 'xong' ? finish(ds, parts) : await chunk(ds, +p.slice(1), st.tam);
    return Object.assign({ part: p }, r);
  }
  // Phiên cần tính ở thời điểm now (ms): ngày hôm nay giờ VN, từ 16:05 thứ Hai đến thứ Sáu; ngoài ra null.
  function due(now) {
    const d = new Date(now + VN), w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return w >= 1 && w <= 5 && m >= 965 ? d.toISOString().slice(0, 10) : null;
  }
  VST.dailyJob = { step: step, next: next, mark: mark, due: due, FIELDS: FIELDS, list: list, bars: bars };
})(typeof window !== 'undefined' ? window : globalThis);
