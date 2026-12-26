// Dòng tiền & đòn bẩy của thị trường coin — phần tính thuần (VST.coinFlow, chạy được trong Node) và lấy số liệu (VST.CoinFlowSource).
// Bốn khối của trang Coin (vẽ ở js/coin-flow-card.js):
//   Thanh lý       OKX /public/liquidation-orders (mọi lệnh bị thanh lý trong 7 ngày của hợp đồng vĩnh cửu USDT), giá trị = số hợp đồng × cỡ hợp đồng × giá phá sản.
//   Quyền chọn     Deribit get_book_summary_by_currency (hợp đồng mở từng giá thực hiện) + chỉ số biến động kỳ vọng DVOL.
//   Tiền vào / ra  DefiLlama (tổng stablecoin đang lưu hành) + Coin Metrics community (Bitcoin nạp vào / rút khỏi các sàn, USD).
//   Chu kỳ Bitcoin Coin Metrics community (giá, MVRV, tiền thưởng thợ đào từ 2010) + mempool.space (chiều cao khối → đếm tới lần giảm nửa phần thưởng).
// Mọi nguồn miễn phí, không khóa, cho trình duyệt gọi thẳng (đã thử thật 26/12/2026 bằng tests/nguon.html?only=cr).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400000, HOUR = 3600000;
  const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'SUI', 'ADA', 'LINK', 'AVAX'];
  const HALVING = 210000, BLOCK_MS = 600000, LAST_HALVING = Date.UTC(2024, 3, 20, 0, 9); // khối 840.000

  function num(v) { if (v == null || v === '') return null; const n = Number(v); return isFinite(n) ? n : null; }
  const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

  // ---------- Thanh lý ----------

  // OKX → [{ t (ms), sym, side: 'long' | 'short' (bên bị thanh lý), px, usd }], mới nhất trước. ct = số coin mỗi hợp đồng.
  // Lệnh thanh lý là BÁN thì vị thế mua (long) bị đóng; là MUA thì vị thế bán khống (short) bị đóng.
  function parseLiq(json, sym, ct) {
    const out = [];
    ((json && json.data) || []).forEach(function (g) {
      ((g && g.details) || []).forEach(function (x) {
        const t = num(x.ts || x.time), px = num(x.bkPx), sz = num(x.sz);
        if (!(t > 0) || !(px > 0) || !(sz > 0) || !(ct > 0) || (x.side !== 'buy' && x.side !== 'sell')) return;
        out.push({ t: t, sym: sym, side: x.side === 'sell' ? 'long' : 'short', px: px, usd: sz * ct * px });
      });
    });
    return out.sort((a, b) => b.t - a.t);
  }

  // Cộng trong `hours` giờ tính tới now → { long, short, total, n, longPct, bySym: [{ sym, long, short, total }], byHour: [{ t, long, short }] (cũ → mới), big: [lệnh lớn nhất] }.
  function sumLiq(list, now, hours) {
    const from = now - hours * HOUR, h0 = Math.floor(now / HOUR) * HOUR - (hours - 1) * HOUR;
    const r = { long: 0, short: 0, total: 0, n: 0, longPct: null, bySym: [], byHour: [], big: [] }, m = {};
    for (let i = 0; i < hours; i++) r.byHour.push({ t: h0 + i * HOUR, long: 0, short: 0 });
    const keep = list.filter((x) => x.t > from && x.t <= now + 60000);
    keep.forEach(function (x) {
      r[x.side] += x.usd; r.n++;
      const s = m[x.sym] || (m[x.sym] = { sym: x.sym, long: 0, short: 0, total: 0 });
      s[x.side] += x.usd; s.total += x.usd;
      const b = r.byHour[Math.floor((x.t - h0) / HOUR)];
      if (b) b[x.side] += x.usd;
    });
    r.total = r.long + r.short;
    r.longPct = r.total > 0 ? r.long / r.total * 100 : null;
    r.bySym = Object.keys(m).map((k) => m[k]).sort((a, b) => b.total - a.total);
    r.big = keep.slice().sort((a, b) => b.usd - a.usd).slice(0, 8);
    return r;
  }

  // ---------- Quyền chọn (Deribit) ----------

  const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  // 'BTC-29JAN27-90000-C' → { exp (ms, đáo hạn 8 giờ UTC), k, call }.
  function parseInstrument(name) {
    const m = /^[A-Z]+-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:d\d+)?)-([CP])$/.exec(String(name || ''));
    if (!m || MON[m[2]] == null) return null;
    return { exp: Date.UTC(2000 + +m[3], MON[m[2]], +m[1], 8), k: +m[4].replace('d', '.'), call: m[5] === 'C' };
  }

  // Giá mà tại đó tổng tiền bên giữ quyền chọn nhận được khi đáo hạn là nhỏ nhất. strikes: { giá thực hiện: { c, p } }.
  function maxPain(strikes) {
    const ks = Object.keys(strikes).map(Number).sort((a, b) => a - b);
    let best = null, low = Infinity;
    ks.forEach(function (s) {
      let pay = 0;
      ks.forEach(function (k) { const o = strikes[k]; if (s > k) pay += o.c * (s - k); else if (s < k) pay += o.p * (k - s); });
      if (pay < low) { low = pay; best = s; }
    });
    return low === Infinity ? null : best;
  }

  // → { spot, call, put (số coin), ratio (bán / mua), usd, expiries: [{ exp, call, put, ratio, usd, pain, strikes }] } | null. Bỏ kỳ đã đáo hạn.
  function parseOptions(json, now) {
    const by = {};
    let spot = null;
    ((json && json.result) || []).forEach(function (x) {
      const i = parseInstrument(x.instrument_name), oi = num(x.open_interest);
      const s = num(x.estimated_delivery_price); if (s > 0) spot = s;
      if (!i || !(oi > 0) || i.exp <= now) return;
      const e = by[i.exp] || (by[i.exp] = { exp: i.exp, call: 0, put: 0, strikes: {} });
      const k = e.strikes[i.k] || (e.strikes[i.k] = { c: 0, p: 0 });
      if (i.call) { e.call += oi; k.c += oi; } else { e.put += oi; k.p += oi; }
    });
    const list = Object.keys(by).map((k) => by[k]).sort((a, b) => a.exp - b.exp);
    if (!list.length || !(spot > 0)) return null;
    const r = { spot: spot, call: 0, put: 0, expiries: list };
    list.forEach(function (e) {
      e.ratio = e.call > 0 ? e.put / e.call : null;
      e.usd = (e.call + e.put) * spot;
      e.pain = maxPain(e.strikes);
      r.call += e.call; r.put += e.put;
    });
    r.ratio = r.call > 0 ? r.put / r.call : null;
    r.usd = (r.call + r.put) * spot;
    return r;
  }

  // Gộp giá thực hiện quanh giá hiện tại thành tối đa n cột để vẽ → [{ k, c, p }] (giá thực hiện trong khoảng 50–170% giá hiện tại).
  function strikeBars(e, spot, n) {
    const ks = Object.keys(e.strikes).map(Number).filter((k) => k >= spot * 0.5 && k <= spot * 1.7).sort((a, b) => a - b);
    if (!ks.length) return [];
    if (ks.length <= n) return ks.map((k) => ({ k: k, c: e.strikes[k].c, p: e.strikes[k].p }));
    // Giữ các giá thực hiện có nhiều hợp đồng mở nhất, rồi xếp lại theo giá (không cộng dồn các mức khác nhau).
    return ks.map((k) => ({ k: k, c: e.strikes[k].c, p: e.strikes[k].p })).sort((a, b) => (b.c + b.p) - (a.c + a.p)).slice(0, n).sort((a, b) => a.k - b.k);
  }

  // DVOL [[t, mở, cao, thấp, đóng]] → { now, chg30, rank (% số ngày thấp hơn hiện tại), t: [], v: [], move(ngày) } | null.
  function parseDvol(json) {
    const d = ((json && json.result && json.result.data) || []).filter((x) => Array.isArray(x) && num(x[4]) > 0).sort((a, b) => a[0] - b[0]);
    if (!d.length) return null;
    const v = d.map((x) => +x[4]), now = v[v.length - 1], old = d.filter((x) => x[0] <= d[d.length - 1][0] - 30 * DAY).pop();
    return { now: now, chg30: old ? now - old[4] : null, rank: v.filter((x) => x < now).length / v.length * 100, t: d.map((x) => x[0]), v: v };
  }
  // Biên độ dao động thị trường đang chờ đợi (một độ lệch chuẩn, khoảng 68% khả năng) sau `days` ngày, theo %.
  const move = (dvol, days) => (dvol > 0 ? dvol * Math.sqrt(days / 365) : null);

  // ---------- Stablecoin ----------

  // DefiLlama /stablecoincharts/all → { d: ['YYYY-MM-DD'], v: [USD] } của `days` ngày gần nhất.
  function parseStable(json, days) {
    const out = { d: [], v: [] };
    (Array.isArray(json) ? json : []).slice(-(days || 400)).forEach(function (x) {
      const t = num(x.date), v = x.totalCirculatingUSD && num(x.totalCirculatingUSD.peggedUSD);
      if (t > 0 && v > 0) { out.d.push(dayKey(t * 1000)); out.v.push(v); }
    });
    return out;
  }
  // DefiLlama /stablecoins → n stablecoin lớn nhất neo theo USD [{ sym, name, now, week, month }].
  function parseStableList(json, n) {
    const p = (o) => (o ? num(o.peggedUSD) : null);
    return ((json && json.peggedAssets) || []).filter((x) => x.pegType === 'peggedUSD' && p(x.circulating) > 0)
      .map((x) => ({ sym: String(x.symbol || ''), name: String(x.name || ''), now: p(x.circulating), week: p(x.circulatingPrevWeek), month: p(x.circulatingPrevMonth) }))
      .sort((a, b) => b.now - a.now).slice(0, n || 6);
  }
  const change = (v, back) => (v.length > back && v[v.length - 1 - back] > 0 ? { abs: v[v.length - 1] - v[v.length - 1 - back], pct: (v[v.length - 1] / v[v.length - 1 - back] - 1) * 100 } : null);

  // ---------- Chu kỳ Bitcoin ----------

  // Coin Metrics → { d: [], price: [], mvrv: [], iss: [], fin: [], fout: [] } (cũ → mới, thiếu = null).
  function parseMetrics(json) {
    const r = { d: [], price: [], mvrv: [], iss: [], fin: [], fout: [] };
    ((json && json.data) || []).slice().sort((a, b) => (a.time < b.time ? -1 : 1)).forEach(function (x) {
      r.d.push(String(x.time).slice(0, 10));
      r.price.push(num(x.PriceUSD)); r.mvrv.push(num(x.CapMVRVCur)); r.iss.push(num(x.IssTotUSD));
      r.fin.push(num(x.FlowInExUSD)); r.fout.push(num(x.FlowOutExUSD));
    });
    return r;
  }
  function mean(a, end, n) { // trung bình n giá trị cuối tới vị trí end (thiếu quá 5% thì null)
    let s = 0, k = 0;
    for (let i = Math.max(0, end - n + 1); i <= end; i++) if (a[i] != null) { s += a[i]; k++; }
    return end + 1 >= n && k >= n * 0.95 ? s / k : null;
  }
  // Tỷ lệ % số ngày từ `since` có giá trị thấp hơn giá trị cuối.
  function rank(d, a, since) {
    const v = a.filter((x, i) => x != null && d[i] >= since);
    return v.length ? v.filter((x) => x < v[v.length - 1]).length / v.length * 100 : null;
  }
  // Các đợt giảm từ đỉnh lịch sử sâu ≥ min (0,5 = 50%): [{ peak, top, low, bottom, depth, days (đỉnh → đáy), open (chưa vượt lại đỉnh) }].
  function drawdowns(d, p, min, since) {
    const out = [];
    let pk = -1, lo = -1;
    const close = (open) => { if (pk >= 0 && lo > pk && 1 - p[lo] / p[pk] >= min && d[pk] >= since) out.push({ peak: d[pk], top: p[pk], low: d[lo], bottom: p[lo], depth: 1 - p[lo] / p[pk], days: Math.round((Date.parse(d[lo]) - Date.parse(d[pk])) / DAY), open: open }); };
    p.forEach(function (v, i) {
      if (v == null) return;
      if (pk < 0 || v > p[pk]) { close(false); pk = i; lo = i; } else if (v < p[lo]) lo = i;
    });
    close(true);
    return out;
  }
  // Tổng hợp chỉ số chu kỳ ở ngày cuối.
  function cycle(m) {
    let e = m.d.length - 1;
    while (e > 0 && (m.price[e] == null || m.mvrv[e] == null)) e--;
    if (e < 1500) return null;
    const price = m.price[e], mv = m.mvrv[e], a365 = mean(m.iss, e, 365), a200w = mean(m.price, e, 1400), dd = drawdowns(m.d.slice(0, e + 1), m.price.slice(0, e + 1), 0.5, '2011-06-01');
    let top = 0, topAt = 0;
    for (let i = 0; i <= e; i++) if (m.price[i] > top) { top = m.price[i]; topAt = i; }
    return { day: m.d[e], price: price, mvrv: mv, realized: price / mv, mvrvRank: rank(m.d.slice(0, e + 1), m.mvrv.slice(0, e + 1), '2012-01-01'),
      puell: a365 && m.iss[e] != null ? m.iss[e] / a365 : null, w200: a200w, w200x: a200w ? price / a200w : null,
      top: top, topDay: m.d[topAt], fromTop: price / top - 1, topDays: Math.round((Date.parse(m.d[e]) - Date.parse(m.d[topAt])) / DAY), dd: dd };
  }
  // Lần giảm nửa phần thưởng kế tiếp: { block, left (số khối), at (ước tính, 10 phút / khối), days, since (ngày từ lần trước), pct }.
  function halving(height, now) {
    const next = (Math.floor(height / HALVING) + 1) * HALVING, left = next - height;
    return { block: next, left: left, at: now + left * BLOCK_MS, days: left * BLOCK_MS / DAY, since: Math.floor((now - LAST_HALVING) / DAY), pct: (1 - left / HALVING) * 100, reward: 50 / Math.pow(2, Math.floor(height / HALVING)) };
  }
  // Bitcoin nạp vào trừ rút khỏi các sàn (USD), `n` ngày cuối → { d, v, s7, s30 }.
  function netflow(m, n) {
    const d = [], v = [];
    m.d.forEach((k, i) => { if (m.fin[i] != null && m.fout[i] != null) { d.push(k); v.push(m.fin[i] - m.fout[i]); } });
    const sum = (k) => (v.length >= k ? v.slice(-k).reduce((a, b) => a + b, 0) : null);
    return v.length ? { d: d.slice(-n), v: v.slice(-n), s7: sum(7), s30: sum(30) } : null;
  }

  VST.coinFlow = { COINS: COINS, parseLiq: parseLiq, sumLiq: sumLiq, parseInstrument: parseInstrument, maxPain: maxPain, parseOptions: parseOptions, strikeBars: strikeBars,
    parseDvol: parseDvol, move: move, parseStable: parseStable, parseStableList: parseStableList, change: change, parseMetrics: parseMetrics, rank: rank, drawdowns: drawdowns, cycle: cycle, halving: halving, netflow: netflow };

  // ---------- Lấy số liệu ----------

  class CoinFlowSource {
    constructor(o) {
      o = o || {};
      this.get = o.get || ((u) => VST.http.fetchJson(u));
      this.kv = o.kv || (VST.kvStore ? VST.kvStore('vst-cache', 'kv') : null);
      this.okx = 'https://www.okx.com/api/v5/public/';
      this.deribit = 'https://www.deribit.com/api/v2/public/';
      this.liq = {};   // mã → { list, from (đã đủ từ mốc này) }
      this.ct = {};    // mã → số coin mỗi hợp đồng
    }

    // Kho ngày: dùng lại tới khi quá ttl; tải lỗi mà còn bản cũ thì trả bản cũ (stale).
    async _kept(key, ttl, load) {
      const old = this.kv ? await this.kv.get(key).catch(() => null) : null;
      if (old && Date.now() - old.at < ttl) return Object.assign({ stale: false }, old);
      try {
        const r = { at: Date.now(), data: await load() };
        if (this.kv) await this.kv.set(key, r);
        return Object.assign({ stale: false }, r);
      } catch (e) { if (old) return Object.assign({}, old, { stale: true }); throw e; }
    }

    async _contract(sym) {
      if (this.ct[sym]) return this.ct[sym];
      const j = await this.get(this.okx + 'instruments?instType=SWAP&instId=' + sym + '-USDT-SWAP'), x = j && j.data && j.data[0], v = x && num(x.ctVal);
      if (!(v > 0)) throw new Error('Không có hợp đồng ' + sym);
      return (this.ct[sym] = v * (num(x.ctMult) || 1));
    }

    // Lệnh thanh lý `hours` giờ của một coin: lần đầu lật tối đa `pages` trang (100 lệnh / trang), các lần sau chỉ lấy phần mới.
    async _liqOf(sym, hours, pages) {
      const ct = await this._contract(sym), st = this.liq[sym] || (this.liq[sym] = { list: [], from: null });
      const want = Date.now() - hours * HOUR, newest = st.list.length ? st.list[0].t : 0, base = this.okx + 'liquidation-orders?instType=SWAP&state=filled&limit=100&uly=' + sym + '-USDT';
      let add = [], after = null, done = false;
      for (let i = 0; i < pages && !done; i++) {
        const l = parseLiq(await this.get(base + (after ? '&after=' + after : '')), sym, ct);
        if (!l.length) { done = true; break; }
        const last = l[l.length - 1].t;
        add = add.concat(l.filter((x) => x.t > newest && (after == null || x.t < after)));
        if (last <= Math.max(newest, want) || (after != null && last >= after)) { done = true; break; }
        after = last;
      }
      if (!done && newest) st.list = []; // khoảng trống giữa hai lần tải: bỏ phần cũ, tính lại từ phần vừa tải
      if (!done || !newest) st.from = done ? want : add[add.length - 1].t;
      st.list = add.concat(st.list).filter((x) => x.t > want).sort((a, b) => b.t - a.t);
      return st;
    }

    // → { list, from (ms, số liệu đủ từ mốc này), miss: [mã lỗi], at }.
    async liquidations(hours, pages) {
      const out = [], miss = [], q = COINS.slice();
      let from = Date.now() - hours * HOUR;
      const work = async () => { while (q.length) { const s = q.shift(); try { const r = await this._liqOf(s, hours, pages || 15); out.push.apply(out, r.list); from = Math.max(from, r.from || 0); } catch (e) { miss.push(s); } } };
      await Promise.all([work(), work(), work()]);
      if (miss.length === COINS.length) throw new VST.DataError('Chưa lấy được lệnh thanh lý từ sàn OKX.');
      return { list: out, from: from, miss: miss, at: Date.now() };
    }

    // Hợp đồng vĩnh cửu trên OKX, dùng khi không vào được Binance Futures → { map, oi, at } cùng dạng CryptoSource.funding / openInterest.
    async perps(syms) {
      const map = {}, oi = {}, one = (u) => this.get(this.okx + u).then((j) => (j && j.data && j.data[0]) || null);
      await Promise.all(syms.map(async (s) => {
        const id = s + '-USDT-SWAP', a = await Promise.all([one('funding-rate?instId=' + id), one('mark-price?instType=SWAP&instId=' + id), one('open-interest?instType=SWAP&instId=' + id).catch(() => null)]).catch(() => null);
        if (!a || !a[0] || !a[1]) return;
        const per = (num(a[0].nextFundingTime) - num(a[0].fundingTime)) / HOUR; // khoảng cách hai lần trả phí, giờ
        map[s + 'USDT'] = { rate: num(a[0].fundingRate), mark: num(a[1].markPx), index: null, nextTime: num(a[0].fundingTime), time: num(a[0].ts), hours: per > 0 && per <= 24 ? per : 8 };
        if (a[2]) oi[s + 'USDT'] = { symbol: s + 'USDT', oi: num(a[2].oiCcy) };
      }));
      if (!Object.keys(map).length) throw new VST.DataError('Không đọc được dữ liệu phái sinh từ OKX.');
      return { map: map, oi: oi, at: Date.now(), stale: false, ex: 'OKX' };
    }

    async options(cur) {
      const now = Date.now(), a = await Promise.all([this.get(this.deribit + 'get_book_summary_by_currency?currency=' + cur + '&kind=option'),
        this.get(this.deribit + 'get_volatility_index_data?currency=' + cur + '&resolution=1D&start_timestamp=' + (now - 365 * DAY) + '&end_timestamp=' + now).catch(() => null)]);
      const o = parseOptions(a[0], now);
      if (!o) throw new VST.DataError('Chưa đọc được số liệu quyền chọn từ sàn Deribit.');
      return { o: o, vol: parseDvol(a[1]), at: now };
    }

    stable() {
      return this._kept('cf.stable.v1', 6 * HOUR, async () => {
        const a = await Promise.all([this.get('https://stablecoins.llama.fi/stablecoincharts/all'), this.get('https://stablecoins.llama.fi/stablecoins?includePrices=false').catch(() => null)]);
        const s = parseStable(a[0], 400);
        if (s.v.length < 60) throw new VST.DataError('Chưa đọc được tổng lượng stablecoin.');
        return { s: s, list: parseStableList(a[1], 6) };
      });
    }

    metrics() {
      return this._kept('cf.btc.v1', 6 * HOUR, async () => {
        const m = parseMetrics(await this.get('https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=PriceUSD,CapMVRVCur,IssTotUSD,FlowInExUSD,FlowOutExUSD&frequency=1d&page_size=10000'));
        if (m.d.length < 1500) throw new VST.DataError('Chưa đọc được số liệu chuỗi khối Bitcoin.');
        return m;
      });
    }

    async height() { const h = num(await this.get('https://mempool.space/api/blocks/tip/height')); if (!(h > 800000)) throw new Error('height'); return h; }
  }
  VST.CoinFlowSource = CoinFlowSource;
})(typeof window !== 'undefined' ? window : globalThis);
