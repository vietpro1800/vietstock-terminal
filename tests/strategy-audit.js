// Soát chiến lược bằng giá thật (chỉ dùng cho tests/strategy-audit.html và tests/strategy-audit.test.js, không nạp ở trang nào của web).
// Cách đo: mỗi tín hiệu là một lệnh riêng (không giới hạn vốn) để thấy chất lượng tín hiệu, khớp như Quant: tín hiệu theo giá đóng cửa
// phiên i, mua giá mở cửa phiên i + 1 (+0,1% trượt giá, mở cửa ở trần thì bỏ), sớm nhất bán giá đóng cửa T+2, trừ phí 0,15% × 2 và thuế 0,1%.
// "hơn rổ" (alpha) = lãi của lệnh trừ mức tăng bình quân của mọi mã đủ thanh khoản trong đúng thời gian giữ, nên không bị thị trường tăng làm đẹp.
// t = tính trên trung bình từng TUẦN (nhiều lệnh cùng tuần chỉ tính một lần), |t| ≥ 2 mới coi là khác 0.
// Tham số trang: mode, from (2014-01-01), split (2022-01-01: trước = giai đoạn học, sau = kiểm chứng), minv (tỷ đồng, GTGD TB 20 phiên),
// ids (lọc chiến lược), n (số mã tối đa), json (thiết lập thêm cho daily / tomorrow / feat).
(function (root) {
  const VST = root.VST = root.VST || {};
  const bt = VST.backtest, Q = VST.quant, D = VST.daily, T = VST.tomorrow;
  const FEE_BUY = 0.0015, FEE_SELL = 0.0025, SLIP = 0.001;
  const BAND = { hose: 0.07, hnx: 0.10, upcom: 0.15 };

  const day = (t) => Math.floor(t / 86400);
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  function tstat(a) {
    if (a.length < 8) return null;
    const m = mean(a), sd = Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
    return sd > 0 ? m / sd * Math.sqrt(a.length) : null;
  }

  // Dữ liệu dùng chung: bars, cờ đủ thanh khoản từng phiên (GTGD TB 20 phiên tính đến phiên i), chỉ số rổ chia đều (mở cửa, đóng cửa).
  function prepare(bars, opts) {
    const minv = (opts.minv == null ? 5 : opts.minv) * 1e9;
    const syms = Object.keys(bars).filter((s) => bars[s].length > 80).sort();
    const S = {}, acc = new Map();
    syms.forEach((s) => {
      const b = bars[s], n = b.length, ok = new Uint8Array(n);
      const info = VST.universe && VST.universe.info && VST.universe.info[s];
      const spec = VST.exchanges && VST.exchanges.spec ? VST.exchanges.spec(s, info ? info.exchange : 'hose') : (info ? info.exchange : 'hose');
      let sum = 0, lastJump = -1e9;
      for (let i = 0; i < n; i++) {
        const v = b[i].val != null ? b[i].val : b[i].close * 1000 * b[i].volume;
        sum += v;
        if (i >= 20) { const o = b[i - 20]; sum -= o.val != null ? o.val : o.close * 1000 * o.volume; }
        if (i > 0 && Math.abs(b[i].close / b[i - 1].close - 1) > 0.25) lastJump = i;
        ok[i] = i >= 25 && sum / 20 >= minv && i - lastJump > 25 ? 1 : 0;
        if (i > 0 && ok[i - 1]) {
          const d = day(b[i].time);
          let a = acc.get(d);
          if (!a) acc.set(d, a = [0, 0, 0]);
          a[0]++; a[1] += Math.max(-0.2, Math.min(0.2, b[i].open / b[i - 1].close - 1)); a[2] += Math.max(-0.2, Math.min(0.2, b[i].close / b[i - 1].close - 1));
        }
      }
      S[s] = { bars: b, ok: ok, ex: spec, sector: info ? info.sector : '' };
    });
    const days = Array.from(acc.keys()).sort((a, b) => a - b), O = new Map(), C = new Map();
    let c = 1;
    days.forEach((d) => { const a = acc.get(d); O.set(d, c * (1 + a[1] / a[0])); c *= 1 + a[2] / a[0]; C.set(d, c); });
    return { syms: syms, S: S, O: O, C: C, days: days, index: opts.index || null };
  }

  function band(ex, time) {
    const e = ex && typeof ex === 'object' ? (time >= ex.cut ? ex.after : ex.before) : ex;
    return BAND[e] || 0.07;
  }
  const atCeil = (b, i, ex) => b[i].open >= b[i - 1].close * (1 + band(ex, b[i].time)) * 0.995;
  const locked = (b, i, ex) => b[i].close <= b[i - 1].close * (1 - band(ex, b[i].time)) * 1.005 && b[i].high - b[i].low <= b[i].close * 1e-6;

  // Một lệnh từ tín hiệu ở phiên i. ex: { exit: bool[] } theo luật bán riêng, hoặc { tp, sl, hold } thoát nhanh. null = không khớp / dữ liệu lỗi.
  function trade(P, x, i, ex) {
    const b = x.bars, k = i + 1;
    if (k + 2 >= b.length || atCeil(b, k, x.ex) || !(b[k].volume > 0)) return null;
    const px = b[k].open * (1 + SLIP);
    let m = -1, why = '';
    for (let j = k; j < b.length - 1; j++) {
      const r = b[j].close / px - 1;
      let out = false;
      if (ex.exit && ex.exit[j]) { out = true; why = 'signal'; }
      if (ex.sl && r <= -ex.sl) { out = true; why = 'stop'; }
      if (ex.tp && r >= ex.tp) { out = true; why = 'take'; }
      if (ex.hold && j - k >= ex.hold) { out = true; why = 'time'; }
      if (!out) continue;
      m = Math.max(j + 1, k + 2);
      while (m < b.length && locked(b, m, x.ex)) m++;
      break;
    }
    const open = m < 0 || m >= b.length;
    if (open) m = b.length - 1;
    for (let j = k; j <= m; j++) if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return null;
    const sell = (m - k <= 2 || open ? b[m].close : b[m].open) * (1 - SLIP);
    const ret = sell * (1 - FEE_SELL) / (px * (1 + FEE_BUY)) - 1;
    const o = P.O.get(day(b[k].time)), c = m - k <= 2 || open ? P.C.get(day(b[m].time)) : P.O.get(day(b[m].time));
    return { t: b[i].time, k: k, m: m, ret: ret, alpha: o && c ? ret - (c / o - 1) : null, hold: m - k, open: open, why: why };
  }

  // Mọi lệnh của một bộ tín hiệu trên một mã (mỗi lúc một lệnh).
  function tradesOf(P, x, sig, ex, from) {
    const out = [], b = x.bars;
    for (let i = 26; i < b.length - 3; i++) {
      if (b[i].time < from || !sig.entry[i] || (sig.exit && sig.exit[i]) || !x.ok[i]) continue;
      const tr = trade(P, x, i, ex || { exit: sig.exit });
      if (!tr) continue;
      out.push(tr);
      i = tr.m - 1;
    }
    return out;
  }

  function stats(list) {
    const c = list.filter((t) => t.alpha != null);
    if (!c.length) return { n: 0 };
    const w = new Map(), y = new Map();
    let gp = 0, gl = 0;
    c.forEach((t) => {
      const k = Math.floor((day(t.t) + 3) / 7); if (!w.has(k)) w.set(k, []); w.get(k).push(t.alpha);
      const yy = new Date(t.t * 1000).getUTCFullYear(); if (!y.has(yy)) y.set(yy, []); y.get(yy).push(t.alpha);
      if (t.ret > 0) gp += t.ret; else gl -= t.ret;
    });
    const rets = c.map((t) => t.ret).sort((a, b) => a - b);
    return { n: c.length, win: c.filter((t) => t.ret > 0).length / c.length, avg: mean(rets), med: rets[rets.length >> 1], pf: gl > 0 ? gp / gl : 9,
      alpha: mean(c.map((t) => t.alpha)), t: tstat(Array.from(w.values()).map(mean)), hold: mean(c.map((t) => t.hold)),
      years: Array.from(y.values()).filter((a) => a.length >= 5 && mean(a) > 0).length + '/' + Array.from(y.values()).filter((a) => a.length >= 5).length };
  }
  const f1 = (x, d) => (x == null || !isFinite(x) ? '-' : x.toFixed(d == null ? 1 : d));
  const pc = (x) => (x == null ? '-' : f1(x * 100, 2));
  const row = (s) => (s.n ? s.n + ' ' + Math.round(s.win * 100) + '% ' + pc(s.avg) + ' ' + f1(s.pf, 2) + ' a' + pc(s.alpha) + ' t' + f1(s.t) + ' g' + f1(s.hold, 0) + ' ' + s.years : '0');
  function split(list, cut) { return [stats(list.filter((t) => t.t < cut)), stats(list.filter((t) => t.t >= cut))]; }

  // Lãi hơn rổ sau N phiên kể từ giá mở cửa phiên sau (chưa trừ phí): đo riêng chất lượng điểm mua.
  function forward(P, x, i, N) {
    const b = x.bars, k = i + 1, m = k + N;
    if (m >= b.length || atCeil(b, k, x.ex)) return null;
    for (let j = k; j <= m; j++) if (Math.abs(b[j].close / b[j - 1].close - 1) > 0.25) return null;
    const o = P.O.get(day(b[k].time)), c = P.C.get(day(b[m].time));
    return o && c ? b[m].close / b[k].open - c / o : null;
  }

  const FAST = { tp: 0.06, sl: 0.03, hold: 3 }; // như kiểm chứng của tab Hôm nay: lãi 6% / lỗ 3% / giữ khoảng 4 phiên

  function strategySignals(P, id, x, list) {
    const st = list[id];
    return st.signals(x.bars, st._p || Object.assign(bt.STRATEGIES[id] === st ? bt.defaultParams(id) : defaults(st), (P.params || {})[id]), { index: P.index });
  }
  function defaults(st) { const o = {}; st.params.forEach((d) => { o[d.key] = d.def; }); return o; }

  // Bảng của một nhóm chiến lược: luật bán riêng (học | kiểm chứng), thoát nhanh (học | kiểm chứng), hơn rổ sau 5 / 10 / 20 phiên (kiểm chứng).
  async function strategies(P, list, ids, opts, log, tick) {
    for (const id of ids) {
      const own = [], fast = [], fw = { 5: [], 10: [], 20: [] };
      let nx = 0;
      for (const s of P.syms) {
        const x = P.S[s];
        const sig = strategySignals(P, id, x, list);
        tradesOf(P, x, sig, null, opts.from).forEach((t) => own.push(t));
        tradesOf(P, x, sig, FAST, opts.from).forEach((t) => {
          fast.push(t);
          if (t.t >= opts.cut) [5, 10, 20].forEach((N) => { const v = forward(P, x, t.k - 1, N); if (v != null) fw[N].push(v); });
        });
        if (++nx % 60 === 0) await tick();
      }
      const a = split(own, opts.cut), c = split(fast, opts.cut);
      log((list[id].no || '*') + ' ' + id + ' | ' + row(a[0]) + ' | ' + row(a[1]) + ' || ' + row(c[0]) + ' | ' + row(c[1]) + ' || ' + [5, 10, 20].map((N) => pc(mean(fw[N]))).join(' '));
      await tick();
    }
  }

  VST.audit = { prepare: prepare, trade: trade, tradesOf: tradesOf, stats: stats, split: split, forward: forward, strategies: strategies, FAST: FAST,
    mean: mean, tstat: tstat, row: row, pc: pc, f1: f1, day: day, band: band };

  // ---------- Trang ----------
  const URLS = ['https://api-finfo.vndirect.com.vn/v4/stock_prices', 'https://finfo-api.vndirect.com.vn/v4/stock_prices'];
  function db() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('vst-audit', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('b');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  async function getJson(qs) {
    let err;
    for (let k = 0; k < 4; k++) {
      try { const r = await fetch(URLS[k % 2] + qs); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
      catch (e) { err = e; await new Promise((f) => setTimeout(f, 800 * (k + 1))); }
    }
    throw err;
  }
  // Rổ: mọi mã từng có GTGD ≥ 3 tỷ ở một trong các phiên mốc (nửa năm một lần) để không chỉ lấy mã đang mạnh hôm nay.
  // Lấy từ ảnh chụp thị trường từng quý nên có cả mã đã hủy niêm yết (miễn là VNDirect còn lịch sử giá).
  async function basket(log) {
    const set = {};
    const marks = [];
    for (let y = 2014; y <= new Date().getUTCFullYear(); y++) ['03-10', '06-10', '09-10', '12-10'].forEach((d) => marks.push(y + '-' + d));
    await pool(marks.filter((d) => d < new Date().toISOString().slice(0, 10)).map((d) => async () => {
      const a = new Date(d + 'T00:00:00Z'), e = new Date(a.getTime() + 4 * 86400000).toISOString().slice(0, 10);
      const j = await getJson('?size=9000&fields=code,date,nmValue,type&q=type:STOCK~date:gte:' + d + '~date:lte:' + e);
      (j.data || []).forEach((o) => { if (+o.nmValue >= 3e9 && /^[A-Z0-9]{3}$/.test(o.code)) set[o.code] = 1; });
    }), 5);
    const all = Object.keys(set), known = all.filter((s) => VST.universe.info[s]);
    log('Mã từng đủ thanh khoản: ' + all.length + ', còn trong danh sách web: ' + known.length + '. Không còn: ' + all.filter((s) => !VST.universe.info[s]).join(' '));
    return all;
  }
  async function pool(jobs, k) { let i = 0; await Promise.all(Array.from({ length: k }, async () => { while (i < jobs.length) await jobs[i++](); })); }

  async function load(log, force) {
    const d = await db(), today = Math.floor(Date.now() / 86400000);
    const get = (k) => req(d.transaction('b').objectStore('b').get(k));
    const put = (k, v) => req(d.transaction('b', 'readwrite').objectStore('b').put(v, k));
    let meta = await get('meta');
    if (!meta || force) {
      const syms = await basket(log);
      const out = [];
      let done = 0;
      const groups = [];
      for (let i = 0; i < syms.length; i += 4) groups.push(syms.slice(i, i + 4));
      await pool(groups.map((g) => async () => {
        const j = await getJson('?sort=date:asc&size=' + g.length * 3800 + '&fields=code,date,adOpen,adHigh,adLow,adClose,nmVolume,nmValue&q=code:' + g.join(',') + '~date:gte:2013-01-01');
        const by = {};
        (j.data || []).forEach((o) => {
          if (!(+o.adOpen > 0 && +o.adClose > 0 && +o.adHigh > 0 && +o.adLow > 0)) return;
          (by[o.code] = by[o.code] || []).push([Date.parse(o.date + 'T00:00:00Z') / 1000, +o.adOpen, +o.adHigh, +o.adLow, +o.adClose, +o.nmVolume || 0, +o.nmValue || 0]);
        });
        for (const s of Object.keys(by)) {
          const l = by[s].sort((a, b) => a[0] - b[0]).filter((r, i, a) => !i || r[0] > a[i - 1][0]);
          const f = new Float64Array(l.length * 7);
          l.forEach((r, i) => f.set(r, i * 7));
          await put('s.' + s, f); out.push(s);
        }
        done += g.length;
        if (done % 80 < 4) log('Đã tải ' + done + '/' + syms.length + ' mã');
      }), 6);
      const ix = await (await fetch('https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=VNINDEX&from=1356998400&to=' + Math.floor(Date.now() / 1000))).json();
      const fi = new Float64Array(ix.t.length * 7);
      ix.t.forEach((t, i) => fi.set([Math.floor(t / 86400) * 86400, ix.o[i], ix.h[i], ix.l[i], ix.c[i], ix.v[i], 0], i * 7));
      await put('index', fi);
      meta = { day: today, syms: out.sort() };
      await put('meta', meta);
    }
    const un = (f) => { const a = new Array(f.length / 7); for (let i = 0; i < a.length; i++) { const k = i * 7; a[i] = { time: f[k], open: f[k + 1], high: f[k + 2], low: f[k + 3], close: f[k + 4], volume: f[k + 5], val: f[k + 6] }; } return a; };
    const bars = {};
    for (const s of meta.syms) { const f = await get('s.' + s); if (f) bars[s] = un(f); }
    return { bars: bars, index: un(await get('index')), day: meta.day };
  }

  async function page(out, q) {
    const lines = [];
    const log = (s) => { lines.push(s); out.textContent = lines.join('\n'); };
    const tick = () => new Promise((f) => setTimeout(f, 0));
    const t0 = Date.now();
    try {
      const mode = q.get('mode') || 'load';
      const from = Date.parse((q.get('from') || '2014-01-01') + 'T00:00:00Z') / 1000, cut = Date.parse((q.get('split') || '2022-01-01') + 'T00:00:00Z') / 1000;
      const raw = await load(log, q.get('force') === '1');
      if (q.get('n')) Object.keys(raw.bars).sort().slice(+q.get('n')).forEach((s) => { delete raw.bars[s]; });
      const P = prepare(raw.bars, { minv: q.get('minv') ? +q.get('minv') : 5, index: raw.index });
      const opts = Object.assign({ from: from, cut: cut }, q.get('json') ? JSON.parse(q.get('json')) : {});
      log('mode=' + mode + ', ' + P.syms.length + ' mã, ' + P.syms.reduce((a, s) => a + P.S[s].bars.length, 0) + ' nến, dữ liệu ' +
        new Date(P.days[0] * 86400000).toISOString().slice(0, 10) + ' → ' + new Date(P.days[P.days.length - 1] * 86400000).toISOString().slice(0, 10) + ', chỉ số từ ' +
        new Date(raw.index[0].time * 1000).toISOString().slice(0, 10));
      if (VST.audit.modes && VST.audit.modes[mode]) await VST.audit.modes[mode](P, opts, log, tick, q);
    } catch (e) { log('LỖI ' + (e && e.stack || e)); }
    log('XONG ' + Math.round((Date.now() - t0) / 1000) + ' giây');
  }
  VST.audit.page = page;

  // ---------- Các chế độ ----------
  const M = VST.audit.modes = {};
  M.load = async function (P, opts, log) {
    const by = {};
    P.syms.forEach((s) => P.S[s].bars.forEach((b, i) => { const y = new Date(b.time * 1000).getUTCFullYear(); by[y] = by[y] || [0, new Set()]; if (P.S[s].ok[i]) { by[y][0]++; by[y][1].add(s); } }));
    Object.keys(by).forEach((y) => log(y + ': ' + by[y][1].size + ' mã đủ thanh khoản, ' + by[y][0] + ' phiên × mã'));
  };
  function pickIds(list, q) {
    const want = (q.get('ids') || '').split(',').filter(Boolean);
    return Object.keys(list).filter((id) => !list[id].derivativeOnly && !list[id].intraday && (!want.length || want.indexOf(id) >= 0));
  }
  M.strat = async function (P, opts, log, tick, q) {
    P.params = opts.params; // json={"params":{"vcp":{"volMult":1.4}}}: thử tham số khác mặc định
    log('số id | luật bán riêng: học | kiểm chứng || thoát nhanh 6/3/4: học | kiểm chứng || hơn rổ sau 5 10 20 phiên (%)');
    log('mỗi ô: số lệnh, tỷ lệ thắng, lãi TB %, profit factor, a = hơn rổ %, t, g = phiên giữ, năm hơn rổ');
    await strategies(P, bt.STRATEGIES, pickIds(bt.STRATEGIES, q), opts, log, tick);
  };
  M.base = async function (P, opts, log, tick) {
    // Mốc: mua mọi mã đủ thanh khoản ở mọi phiên (thoát nhanh) — chiến lược phải hơn mốc này mới có ích.
    const all = [];
    let n = 0;
    for (const s of P.syms) {
      const x = P.S[s];
      for (let i = 26; i < x.bars.length - 3; i += 5) if (x.ok[i] && x.bars[i].time >= opts.from) { const t = trade(P, x, i, FAST); if (t) all.push(t); }
      if (++n % 50 === 0) await tick();
    }
    const a = split(all, opts.cut);
    log('mua bất kỳ: ' + row(a[0]) + ' | ' + row(a[1]));
  };
  M.port = async function (P, opts, log, tick, q) {
    const bars = {}, bands = {};
    P.syms.forEach((s) => { bars[s] = P.S[s].bars; bands[s] = VST.exchanges && VST.exchanges.band ? VST.exchanges.band(s, (VST.universe.info[s] || {}).exchange || 'hose') : 0.07; });
    const data = { symbols: P.syms, bars: bars, index: P.index, market: P.index };
    const base = { capital: 1e9, start: opts.from, maxPositions: 10, positionPct: 0.1, slippage: SLIP, maxParticipation: 0.1, bands: bands, settleAfternoon: true, minValue: 5e9, rankBy: 'momentum' };
    const yrs = (r) => Q.yearlyReturns(r.equity).map((y) => String(y.year).slice(2) + ':' + Math.round(y.ret * 100)).join(' ');
    const line = (name, r) => { const m = Q.summary(r), o = Q.sliceMetrics(r, opts.cut); log(name + ' | ' + m.trades + ' lệnh, CAGR ' + pc(m.cagr) + ', DD ' + pc(m.maxDrawdown) + ', Sh ' + f1(m.sharpe, 2) + ', PF ' + f1(m.profitFactor, 2) + ' | sau mốc: CAGR ' + pc(o.cagr) + ', DD ' + pc(o.maxDrawdown) + ', Sh ' + f1(o.sharpe, 2) + ', ' + o.trades + ' lệnh | ' + yrs(r)); };
    const ew = Q.equalWeight(data, { capital: 1e9, start: opts.from, minValue: 5e9 });
    const em = bt.metrics(ew, [], {}), eo = bt.metrics(ew.filter((e) => e.time >= opts.cut), [], {});
    log('Mua đều cả rổ: CAGR ' + pc(em.cagr) + ', DD ' + pc(em.maxDrawdown) + ', Sh ' + f1(em.sharpe, 2) + ' | sau mốc CAGR ' + pc(eo.cagr) + ', DD ' + pc(eo.maxDrawdown) + ', Sh ' + f1(eo.sharpe, 2));
    if (q.get('what') === 'lib') {
      const want = (q.get('ids') || '').split(',').filter(Boolean);
      for (const L of Q.LIBRARY.filter((l) => !want.length || want.indexOf(l.id) >= 0)) {
        await tick();
        try {
          if (L.kind === 'rules') line(L.id, Q.portfolio(data, Object.assign({}, base, { def: { mode: 'rules', rules: L.rules }, stopLoss: (L.stopLoss || 0) / 100, takeProfit: (L.takeProfit || 0) / 100, marketMa: L.marketMa || 0, marketExit: !!L.marketExit, sizing: L.sizing || 'equal', atrStop: L.atrStop || 0 })));
          else line(L.id, Q.rotation(data, Object.assign({}, base, { weights: L.weights, topN: L.topN, marketMa: L.marketMa || 0, marketExit: !!L.marketExit, rebalance: L.rebalance, absMomentum: !!L.absMomentum, stockFilter: L.stockFilter || '' })));
        } catch (e) { log(L.id + ': ' + e.message); }
      }
      return;
    }
    // Từng nhân tố của tab Xoay vòng nhân tố, đổi đầu mỗi tháng, top 10; rồi vài cách dùng Mạnh mà êm.
    if (q.get('what') === 'factor') {
      const F = Object.keys(Q.FACTORS).filter((k) => Q.FACTORS[k].history).map((k) => [k, { [k]: 100 }, {}]);
      F.push(['mặc định cũ 50 động lượng, 25 biến động thấp, 25 thanh khoản', { momentum: 50, lowvol: 25, liquidity: 25 }, {}], ['edge top 5', { edge: 100 }, { topN: 5 }], ['edge top 20', { edge: 100 }, { topN: 20 }],
        ['edge đổi hằng tuần', { edge: 100 }, { rebalance: 'week' }], ['edge bán hết khi VN-Index dưới MA200', { edge: 100 }, { marketMa: 200, marketExit: true }], ['edge 50, biến động thấp 50', { edge: 50, lowvol: 50 }, {}]);
      for (const f of F) { await tick(); try { line(f[0], Q.rotation(data, Object.assign({}, base, { weights: f[1], topN: 10 }, f[2]))); } catch (e) { log(f[0] + ': ' + e.message); } }
      return;
    }
    const ids = pickIds(bt.STRATEGIES, q);
    for (const id of ids) { await tick(); line(bt.STRATEGIES[id].no + ' ' + id, Q.portfolio(data, Object.assign({}, base, { def: { mode: 'preset', strategy: id, params: {} } }, opts.port || {}))); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
