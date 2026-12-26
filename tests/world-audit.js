// Đo chiến lược Quant của Coin, Forex & Vàng, Thị Trường Mỹ bằng giá thật (chỉ dùng cho tests/world-audit.html, không nạp ở trang nào của web).
// Khớp như Quant của ba mục này: tín hiệu theo giá đóng cửa phiên i, khớp giá mở cửa phiên i + 1, trừ phí và trượt giá mỗi chiều, không T+2.
// Hai cách nhìn, cùng trừ phí:
//   Từng lệnh   lãi của lệnh trừ mức đổi của "cả rổ" (mọi mã đủ thanh khoản, chia đều) trong đúng thời gian giữ; t gom theo tuần.
//   Cả danh mục mỗi mã đủ thanh khoản một phần bằng nhau, có tín hiệu thì nắm, hết tín hiệu thì cầm tiền → lãi mỗi năm, sụt sâu nhất, so với nắm nguyên cả rổ.
//               tm = t của (lãi tuần − tỷ lệ nắm trung bình × lãi tuần của rổ): đo riêng việc chọn lúc vào ra, không được cộng điểm nhờ thị trường tăng hay nhờ cầm tiền lúc giảm.
// Thanh khoản xét tại đúng thời điểm đó nên coin đã bị hủy niêm yết vẫn có mặt.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, bt = VST.backtest, DAY = 86400;
  const day = (t) => Math.floor(t / DAY), mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  function tstat(a) { if (a.length < 12) return null; const m = mean(a), sd = Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); return sd > 1e-9 ? m / sd * Math.sqrt(a.length) : null; }

  // items: { mã: [{ time, open, high, low, close, volume, val }] }. o: { minv (GTGD TB 20 phiên), jump (đổi quá mức này trong 1 phiên = dữ liệu lỗi / đổi mệnh giá), cap (kẹp mức đổi 1 phiên khi tính rổ) }.
  function prepare(items, o) {
    const S = {}, acc = new Map(), syms = Object.keys(items).filter((s) => items[s].length > 80).sort();
    syms.forEach((s) => {
      const b = items[s], n = b.length, ok = new Uint8Array(n); let sum = 0, bad = -1e9;
      for (let i = 0; i < n; i++) {
        sum += b[i].val || 0; if (i >= 20) sum -= b[i - 20].val || 0;
        if (i > 0) { const r = b[i].close / b[i - 1].close; if (r > 1 + o.jump || r < 1 / (1 + o.jump)) bad = i; }
        ok[i] = i >= 60 && (!o.minv || sum / 20 >= o.minv) && i - bad > 30 ? 1 : 0;
        if (i > 0 && ok[i - 1]) { const d = day(b[i].time), r = b[i].close / b[i - 1].close - 1, g = b[i].open / b[i - 1].close - 1; let a = acc.get(d); if (!a) acc.set(d, a = [0, 0, 0]); a[0]++; a[1] += Math.min(o.cap, r); a[2] += Math.min(o.cap, g); }
      }
      S[s] = { b: b, ok: ok };
    });
    const days = Array.from(acc.keys()).sort((a, b) => a - b), at = new Map(), R = new Float64Array(days.length), N = new Float64Array(days.length), O = new Float64Array(days.length), C = new Float64Array(days.length);
    let c = 1;
    days.forEach((d, k) => { const a = acc.get(d); at.set(d, k); N[k] = a[0]; R[k] = a[1] / a[0]; O[k] = c * (1 + a[2] / a[0]); c *= 1 + R[k]; C[k] = c; });
    return { syms: syms, S: S, days: days, at: at, R: R, N: N, O: O, C: C, o: o };
  }

  // Chạy một chiến lược trên mọi mã. cost: phí + trượt giá mỗi chiều; dir 'long' | 'both'. → { trades: [{ t, ret, alpha, hold }], P: lãi ngày cộng dồn mọi mã, E: số mã đang nắm }.
  // x (tùy chọn, cho mẫu "Chiến lược nổi tiếng"): { sig (nến → { entry, exit }), sl, tp (tỷ lệ, xét theo giá đóng cửa), atrK, gate (ngày → được mua mới), gateExit (hết điều kiện đó thì bán) }.
  function runAll(P, id, cost, dir, params, more) {
    const X = more || {};
    const st = X.sig ? { signals: X.sig } : bt.STRATEGIES[id], par = X.sig ? {} : Object.assign(bt.defaultParams(id), params || {}), trades = [], PR = new Float64Array(P.days.length), E = new Float64Array(P.days.length);
    P.syms.forEach((s) => {
      const x = P.S[s], b = x.b, n = b.length; let sig;
      try { sig = st.signals(b, par, {}); } catch (e) { return; }
      let pos = 0, k = 0, px = 0, atr0 = 0; const atr = X.atrK ? VST.indicators.atr(b.map((v) => v.high), b.map((v) => v.low), b.map((v) => v.close), 20) : null;
      const close = (m, last) => { // đóng ở giá mở cửa phiên m (last: tính tạm theo đóng cửa phiên m)
        const xp = last ? b[m].close : b[m].open, ret = pos * (xp / px - 1) - 2 * cost, a = P.at.get(day(b[k].time)), z = P.at.get(day(b[m].time));
        let fake = false; for (let q = k + 1; q <= m; q++) if (b[q].close / b[q - 1].close > 1 + P.o.jump) fake = true; // đổi mệnh giá: bỏ lệnh
        if (a != null && z != null && !fake) trades.push({ t: b[k].time, ret: ret, alpha: ret - pos * ((last ? P.C[z] : P.O[z]) / P.O[a] - 1), hold: m - k });
        pos = 0;
      };
      for (let i = 60; i < n - 1; i++) {
        // tín hiệu ở phiên i → khớp ở mở cửa phiên i + 1
        const j = i + 1, d = P.at.get(day(b[j].time)); let want = null;
        if (pos > 0 && sig.exit[i]) want = dir === 'both' && x.ok[i] ? -1 : 0;
        else if (pos < 0 && sig.entry[i]) want = x.ok[i] ? 1 : 0;
        else if (pos > 0 && more && ((X.sl && b[i].close < px * (1 - X.sl)) || (X.tp && b[i].close > px * (1 + X.tp)) || (X.atrK && atr0 && b[i].close < px - X.atrK * atr0) || (X.gateExit && !X.gate(day(b[i].time))))) want = 0;
        else if (!pos && x.ok[i] && sig.entry[i] && (!X.gate || X.gate(day(b[i].time)))) want = 1;
        else if (!pos && x.ok[i] && dir === 'both' && sig.exit[i]) want = -1;
        if (pos && !x.ok[i] && want == null) want = 0; // hết thanh khoản / dữ liệu nhảy: đóng
        let r = 0;
        const gap = b[j].open / b[i].close - 1, intra = b[j].close / b[j].open - 1;
        if (want == null) { if (pos) r = pos * (b[j].close / b[i].close - 1); } else {
          if (pos) { r += pos * gap - cost; close(j); }
          if (want) { pos = want; k = j; px = b[j].open; if (atr) atr0 = atr[i] || 0; r += pos * intra - cost; }
        }
        if (d != null) { PR[d] += Math.max(-1, Math.min(P.o.cap, r)); if (pos) E[d] += pos; }
      }
      if (pos) close(n - 1, true);
    });
    return { trades: trades, P: PR, E: E };
  }

  // Xoay vòng nhân tố: cuối mỗi kỳ (tháng | tuần) xếp mọi mã đủ thanh khoản theo một nhân tố, mở cửa phiên sau nắm đều topN mã. index: { mã, n } chỉ nắm khi giá mã đó trên trung bình n phiên.
  // Mã ngừng giao dịch giữa kỳ: giữ giá đóng cửa cuối, bán ở lần đổi sau. → { P: lãi ngày } nắm một danh mục (không chia cho số mã).
  function runFactor(P, key, cost, o) {
    const n = P.days.length, PR = new Float64Array(n), idx = {}, per = (d) => { const g = new Date(d * DAY * 1000); return o.week ? Math.floor((d + 3) / 7) : g.getUTCFullYear() * 12 + g.getUTCMonth(); };
    P.syms.forEach((s) => { const m = new Map(); P.S[s].b.forEach((b, i) => m.set(day(b.time), i)); idx[s] = m; });
    let hold = {}, cash = 1, want = null, turn = 0, times = 0; const total = () => Object.keys(hold).reduce((a, s) => a + hold[s], cash);
    for (let k = 1; k < n; k++) {
      const d = P.days[k], v0 = total(), bar = (s) => { const i = idx[s].get(d); return i > 0 ? i : null; };
      const move = (r) => (r > 1 + P.o.jump || r < 1 / (1 + P.o.jump) ? 1 : r);
      const open = {}; Object.keys(hold).forEach((s) => { const i = bar(s); if (i == null) return; const b = P.S[s].b; hold[s] *= move(b[i].open / b[i - 1].close); open[s] = 1; });
      if (want) {
        const v = total(), next = {}, live = want.filter((s) => bar(s) != null), w = live.length ? v / Math.max(live.length, o.full ? 1 : o.top) : 0; let t = 0;
        live.forEach((s) => { next[s] = w; }); new Set(Object.keys(hold).concat(live)).forEach((s) => { t += Math.abs((next[s] || 0) - (hold[s] || 0)); });
        hold = next; cash = v - w * live.length - t * cost; turn += t / v; times++; live.forEach((s) => { open[s] = 1; }); want = null;
      }
      Object.keys(hold).forEach((s) => { const i = bar(s); if (i != null) hold[s] *= move(P.S[s].b[i].close / P.S[s].b[i].open); });
      PR[k] = v0 > 0 ? total() / v0 - 1 : 0;
      if (k + 1 < n && per(P.days[k + 1]) !== per(d)) {
        const rows = []; P.syms.forEach((s) => { const i = idx[s].get(d); if (i == null || !P.S[s].ok[i]) return; const x = VST.quant.priceFactors(P.S[s].b, i)[key]; if (x != null && isFinite(x)) rows.push([s, x]); });
        const bm = o.index && P.S[o.index]; let on = true; if (bm) { const i = idx[o.index].get(d); if (i != null && i >= o.ma) { let q = 0; for (let j = i - o.ma + 1; j <= i; j++) q += bm.b[j].close; on = bm.b[i].close > q / o.ma; } }
        want = !on ? [] : rows.length >= (P.o.minN || 1) ? rows.sort((a, b) => b[1] - a[1]).slice(0, o.top).map((x) => x[0]) : null;
      }
    }
    return { P: PR, turn: times ? turn / times : 0 };
  }
  // So danh mục xoay vòng với cả rổ: lãi mỗi năm, sụt sâu nhất, t của lãi tuần hơn rổ, số năm hơn.
  function statFactor(P, r, from, to) {
    let e = 1, h = 1, pe = 1, dd = 0, first = null, last = null, k = 0; const wk = new Map(), yr = new Map();
    P.days.forEach((d, i) => {
      if (d * DAY < from || d * DAY >= to || !(P.N[i] >= (P.o.minN || 1))) return; const s = r.P[i], b = P.R[i]; if (first == null) first = d; last = d; k++;
      e *= 1 + s; h *= 1 + b; pe = Math.max(pe, e); dd = Math.max(dd, 1 - e / pe);
      const q = Math.floor((d + 3) / 7); wk.set(q, (wk.get(q) || 0) + s - b); const g = new Date(d * DAY * 1000).getUTCFullYear(), v = yr.get(g) || yr.set(g, [1, 1]).get(g); v[0] *= 1 + s; v[1] *= 1 + b;
    });
    if (k < 30) return null; const y = (last - first) / 365.25;
    return { cagr: Math.pow(Math.max(e, 1e-9), 1 / y) - 1, base: Math.pow(h, 1 / y) - 1, dd: dd, t: tstat(Array.from(wk.values())), beat: Array.from(yr.values()).filter((v) => v[0] > v[1]).length, yrs: yr.size };
  }

  // Thống kê trong [từ, tới) (giây).
  function stat(P, r, from, to) {
    const T = r.trades.filter((x) => x.t >= from && x.t < to), w = new Map(), y = new Map(), out = { n: T.length };
    T.forEach((x) => { const k = Math.floor((day(x.t) + 3) / 7); (w.get(k) || w.set(k, []).get(k)).push(x.alpha); const g = new Date(x.t * 1000).getUTCFullYear(); (y.get(g) || y.set(g, []).get(g)).push(x.alpha); });
    out.win = T.length ? T.filter((x) => x.ret > 0).length / T.length : null; out.avg = mean(T.map((x) => x.ret)); out.alpha = mean(T.map((x) => x.alpha)); out.t = tstat(Array.from(w.values()).map(mean)); out.hold = mean(T.map((x) => x.hold));
    const ys = Array.from(y.values()).filter((a) => a.length >= 5); out.years = ys.filter((a) => mean(a) > 0).length; out.of = ys.length;
    let e = 1, h = 1, pe = 1, ph = 1, dd = 0, hd = 0, ex = 0, k = 0, first = null, last = null; const wk = new Map(), yr = new Map();
    P.days.forEach((d, i) => {
      if (d * DAY < from || d * DAY >= to || !(P.N[i] >= (P.o.minN || 1))) return;
      const s = r.P[i] / P.N[i], b = P.R[i]; if (first == null) first = d; last = d; k++; ex += r.E[i] / P.N[i];
      e *= 1 + s; h *= 1 + b; pe = Math.max(pe, e); ph = Math.max(ph, h); dd = Math.max(dd, 1 - e / pe); hd = Math.max(hd, 1 - h / ph);
      const q = Math.floor((d + 3) / 7), a = wk.get(q) || wk.set(q, [0, 0]).get(q); a[0] += s; a[1] += b;
      const g = new Date(d * DAY * 1000).getUTCFullYear(), v = yr.get(g) || yr.set(g, [1, 1]).get(g); v[0] *= 1 + s; v[1] *= 1 + b;
    });
    if (k < 30) return out;
    const yrs = (last - first) / 365.25; ex /= k;
    out.cagr = Math.pow(Math.max(e, 1e-9), 1 / yrs) - 1; out.hold1 = Math.pow(h, 1 / yrs) - 1; out.dd = dd; out.hdd = hd; out.ex = ex; out.tm = tstat(Array.from(wk.values()).map((a) => a[0] - ex * a[1]));
    out.beat = Array.from(yr.values()).filter((v) => v[0] > v[1]).length; out.yrs = yr.size;
    return out;
  }
  const f = (x, d) => (x == null || !isFinite(x) ? '-' : x.toFixed(d == null ? 1 : d)), p = (x, d) => (x == null ? '-' : f(x * 100, d));
  // n thắng% lãiTB% hơnrổ% t năm | danh mục: lãi/năm sụt nắm% tm số năm hơn
  const line = (s) => (s.n ? [s.n, p(s.win, 0), p(s.avg, 2), p(s.alpha, 2), f(s.t), s.years + '/' + s.of, 'g' + f(s.hold, 0), '|', p(s.cagr), p(s.dd, 0), p(s.ex, 0), f(s.tm), s.beat + '/' + s.yrs].join(' ') : '0');
  // Dòng để chép vào js/world-facts.js: [số lệnh, thắng %, lãi TB %, hơn rổ %, t, lãi danh mục %/năm, tm] × 2 giai đoạn.
  const z = (x, d) => (x == null || !isFinite(x) ? 'null' : String(+x.toFixed(d))), raw = (s) => (s.n ? [s.n, z(s.win * 100, 0), z(s.avg * 100, 2), z(s.alpha * 100, 2), z(s.t, 1), z(s.cagr * 100, 1), z(s.tm, 1)].join(', ') : '0');
  const base = (s) => 'rổ ' + p(s.hold1) + '%/năm, sụt ' + p(s.hdd, 0) + '%';

  // ---------- Nguồn giá ----------
  const get = async (u, k) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.status === 429 || r.status === 418) { await new Promise((ok) => setTimeout(ok, 20000)); continue; } if (!r.ok) throw new Error(r.status); return k === 'text' ? r.text() : r.json(); } catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); } } throw new Error('quá tải'); };
  const pool = async (list, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); } })); };
  const kv = VST.kvStore ? VST.kvStore('vst-audit', 'kv') : null;
  const kept = async (key, load) => { const o = kv ? await kv.get(key).catch(() => null) : null; if (o) return o; const v = await load(); if (kv) await kv.set(key, v).catch(() => {}); return v; };

  // Mọi cặp USDT từng niêm yết trên Binance (kể cả đã hủy), nến ngày từ 2017. Bỏ stablecoin, tiền pháp định, vàng, token đòn bẩy.
  const NOT = /^(USDC|BUSD|TUSD|FDUSD|USDP|PAX|DAI|USDS|USDSB|UST|USTC|SUSD|EUR|EURI|AEUR|GBP|AUD|BRL|TRY|RUB|UAH|NGN|BIDR|IDRT|BVND|PAXG|XAUT|WBTC|WBETH|BETH|BNSOL|USD1|USDE|XUSD|RLUSD|BFUSD|U|KGST)$|(UP|DOWN|BULL|BEAR)$/;
  async function coins(q, tick) {
    const one = q.get('syms') && q.get('syms').split(','), H = 'https://data-api.binance.vision/api/v3/', info = one ? { symbols: [] } : await get(H + 'exchangeInfo?permissions=SPOT').catch(() => get(H + 'exchangeInfo'));
    const L = one ? one.map((s) => ({ symbol: s, baseAsset: s.replace(/USDT$/, ''), status: 'TRADING' })) : info.symbols.filter((x) => x.quoteAsset === 'USDT' && (!NOT.test(x.baseAsset) || /^(JUP|SYRUP)$/.test(x.baseAsset))), out = {}; let done = 0, dead = 0;
    await pool(L, 14, async (x) => {
      try {
        const rows = await kept('cn2.' + x.symbol, async () => { const a = []; let t = 0; for (let g = 0; g < 6; g++) { const j = await get(H + 'klines?symbol=' + x.symbol + '&interval=1d&limit=1000&startTime=' + t); a.push.apply(a, j.map((k) => [k[0] / 1000, +k[1], +k[2], +k[3], +k[4], +k[5], Math.round(+k[7])])); if (j.length < 1000) break; t = j[j.length - 1][0] + 1; } return a; });
        const b = rows.filter((k) => k[4] > 0 && k[0] < Date.now() / 1000 - 86400).map((k) => ({ time: k[0], open: k[1], high: k[2], low: k[3], close: k[4], volume: k[5], val: k[6] }));
        if (b.length > 80) { out[x.baseAsset] = b; if (x.status !== 'TRADING') dead++; }
      } catch (e) { /* bỏ mã lỗi */ }
      if (++done % 40 === 0) tick(done + '/' + L.length);
    });
    return { items: out, note: Object.keys(out).length + ' coin, ' + dead + ' đã ngừng giao dịch' };
  }
  async function fx(q) {
    const F = VST.forex, P = (q.get('pairs') ? q.get('pairs').split(',') : F.GROUPS.filter((g) => g.id === 'major' || g.id === 'cross').flatMap((g) => g.pairs)), cc = [...new Set(P.flatMap((p) => [p.slice(0, 3), p.slice(3)]))].filter((c) => c !== 'EUR');
    const j = await get('https://api.frankfurter.dev/v1/1999-01-04..?base=EUR&symbols=' + cc.join(',')), out = {}, ds = Object.keys(j.rates).sort();
    P.forEach((p) => { const v = (d, c) => (c === 'EUR' ? 1 : j.rates[d][c]); const s = ds.map((d) => [Date.parse(d + 'T00:00:00Z'), v(d, p.slice(3)) / v(d, p.slice(0, 3))]).filter((x) => x[1] > 0); out[p] = VST.assets.closesToBars(s); });
    return { items: out, note: P.length + ' cặp, giá ECB ' + ds[0] + ' → ' + ds[ds.length - 1] };
  }
  async function gold(q) {
    const m = q.get('metal') || 'XAU', out = {}, r = await get('https://api.frankfurter.dev/v2/rates?base=USD&quotes=' + m + '&from=1991-01-01');
    m.split(',').forEach((k) => { out[k] = VST.assets.closesToBars(VST.assets.refSeries(r, k)); });
    return { items: out, note: m + ' giá tham chiếu từ 1991, ' + out[m.split(',')[0]].length + ' phiên' };
  }
  // S&P 500, 2013 → 02/2018: bộ "S&P 500 stock data" (Kaggle camnugent/sandp500, giấy phép CC0), bản chép công khai trong kho dữ liệu mẫu của Plotly.
  async function us() {
    const t = await get('https://raw.githubusercontent.com/plotly/datasets/master/all_stocks_5yr.csv', 'text'), out = {};
    t.split('\n').slice(1).forEach((l) => { const c = l.trim().split(','); if (c.length < 7 || !(+c[4] > 0)) return; (out[c[6]] = out[c[6]] || []).push({ time: Date.parse(c[0].slice(0, 10) + 'T00:00:00Z') / 1000, open: +c[1] || +c[4], high: +c[2] || +c[4], low: +c[3] || +c[4], close: +c[4], volume: +c[5], val: +c[5] * +c[4] }); });
    Object.keys(out).forEach((k) => out[k].sort((a, b) => a.time - b.time));
    return { items: out, note: Object.keys(out).length + ' mã S&P 500' };
  }

  const MODE = {
    coin: { load: coins, minv: 5e6, jump: 4, cap: 1, cost: 0.0015, split: '2022-01-01', minN: 8, vol: true },
    fx: { load: fx, minv: 0, jump: 0.5, cap: 0.5, cost: 0.00015, split: '2013-01-01', minN: 5, vol: false },
    gold: { load: gold, minv: 0, jump: 0.5, cap: 0.5, cost: 0.0002, split: '2010-01-01', minN: 1, vol: false },
    paxg: { load: (q, tick) => { q.set('syms', q.get('syms') || 'PAXGUSDT'); return coins(q, tick); }, minv: 0, jump: 0.5, cap: 0.5, cost: 0.0002, split: '2023-07-01', minN: 1, vol: true }, // vàng có nến thật (PAXG trên Binance, từ 08/2020); cũng dùng cho một coin riêng: &syms=BTCUSDT&cost=0.0015
    us: { load: us, minv: 0, jump: 0.8, cap: 0.5, cost: 0.0005, split: '2015-08-01', minN: 50, vol: true },
  };
  async function page(el, q) {
    const m = MODE[q.get('mode')] || MODE.coin, out = [], log = (s) => { out.push(s); el.textContent = out.join('\n'); }, tick = (s) => { el.textContent = out.join('\n') + '\n… ' + s; }, num = (k, d) => (q.get(k) == null ? d : +q.get(k)), wait = () => new Promise((ok) => setTimeout(ok, 0));
    const D = await m.load(q, tick), cost = num('cost', m.cost), dir = q.get('dir') || 'long';
    if (q.get('lag')) Object.keys(D.items).forEach((k) => { D.items[k].forEach((b) => { b.open = b.close; }); }); // khớp muộn: giá đóng cửa phiên sau
    const P = prepare(D.items, { minv: num('minv', m.minv), jump: m.jump, cap: m.cap, minN: num('minN', m.minN) }), cut = Date.parse(q.get('split') || m.split) / 1000, from = Date.parse(q.get('from') || '1990-01-01') / 1000;
    log(D.note + ' · ' + dir + ' · phí+trượt ' + cost * 100 + '%/chiều · cắt ' + (q.get('split') || m.split));
    if (q.get('what') === 'lib') { // mẫu quy tắc của tab Chiến lược nổi tiếng, kèm cắt lỗ / chốt lời / lọc thị trường của mẫu. Mốc: Bitcoin (coin) hoặc cả rổ (Mỹ); Forex không có.
      const Q = VST.quant, m0 = q.get('index') && P.S[q.get('index')], idx = m0 ? m0.b : q.get('index') === 'basket' ? P.days.map((d, i) => ({ time: d * DAY, open: P.C[i], high: P.C[i], low: P.C[i], close: P.C[i], volume: 0 })) : null;
      const up = (n) => { const o = new Map(); let sum = 0; idx.forEach((b, i) => { sum += b.close; if (i >= n) sum -= idx[i - n].close; o.set(day(b.time), i >= n - 1 && b.close > sum / n); }); return (d) => o.get(d) !== false; };
      log(D.note + ' · mốc ' + (q.get('index') || 'không') + ' — [lệnh, thắng, lãi TB, hơn rổ, t, %/năm, tm] × 2');
      for (const it of Q.LIBRARY.filter((x) => x.kind === 'rules')) {
        const fn = Q.signalFn({ mode: 'rules', rules: it.rules }); if (fn.needsIndex && !idx) { log(it.id + ': cần chỉ số'); continue; }
        const r = runAll(P, null, cost, 'long', null, { sig: (b) => fn.fn(b, { index: idx }), sl: (it.stopLoss || 0) / 100, tp: (it.takeProfit || 0) / 100, atrK: it.atrStop || 0, gate: it.marketMa && idx ? up(it.marketMa) : null, gateExit: !!(it.marketExit && idx) }), a = stat(P, r, from, cut), b = stat(P, r, cut, 1e11);
        log(it.id + ': [' + raw(a) + ', ' + raw(b) + '], sụt ' + z(a.dd * 100, 0) + ' ' + z(b.dd * 100, 0)); await wait();
      }
      log('XONG'); return;
    }
    if (q.get('what') === 'factor') {
      const cell = (s) => (s ? [z(s.cagr * 100, 1), z(s.dd * 100, 0), z(s.t, 1), s.beat + '/' + s.yrs].join(' ') + ' (rổ ' + z(s.base * 100, 1) + ')' : '-');
      log('nhân tố · kỳ · top · lọc: lãi/năm sụt t năm hơn (rổ) ‖ giai đoạn sau · vòng quay mỗi kỳ');
      for (const key of (q.get('ids') || 'momentum,trend,lowvol,liquidity,near52').split(',')) for (const wkly of q.get('week') ? [true] : q.get('month') ? [false] : [false, true]) for (const top of (q.get('top') || '10').split(',')) for (const ma of q.get('index') ? [0, 200] : [0]) {
        const r = runFactor(P, key, cost, { week: wkly, top: +top, index: ma ? q.get('index') : null, ma: ma }); log(key + ' ' + (wkly ? 'tuần' : 'tháng') + ' ' + top + (ma ? ' MA200' : '') + ': ' + cell(statFactor(P, r, from, cut)) + ' ‖ ' + cell(statFactor(P, r, cut, 1e11)) + ' · ' + z(r.turn * 100, 0) + '%'); await wait();
      }
      log('XONG'); return;
    }
    log('n thắng% lãiTB hơnrổ t năm giữ | danh mục %/năm sụt nắm% tm năm hơn');
    const ids = q.get('ids') ? q.get('ids').split(',') : VST.assetQuant.strategies(m.vol), res = {};
    for (const id of ids) {
      const r = runAll(P, id, cost, dir), a = stat(P, r, from, cut), b = stat(P, r, cut, 1e11);
      if (!res.base) { res.base = 1; log('TRƯỚC ' + base(a) + ' ‖ SAU ' + base(b) + ' · ' + new Date(P.days[0] * DAY * 1000).toISOString().slice(0, 10) + ' → ' + new Date(P.days[P.days.length - 1] * DAY * 1000).toISOString().slice(0, 10) + ', số mã cuối ' + P.N[P.N.length - 1]); }
      log(q.get('full') ? id + ': ' + line(a) + ' ‖ ' + line(b) : id + ': [' + raw(a) + ', ' + raw(b) + '],'); await wait();
    }
    log('XONG');
  }

  VST.worldAudit = { page: page, NOT: NOT, prepare: prepare, runAll: runAll, runFactor: runFactor, statFactor: statFactor, stat: stat, line: line, base: base, tstat: tstat };
})(typeof window !== 'undefined' ? window : globalThis);
