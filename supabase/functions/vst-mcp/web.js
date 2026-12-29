// Cho js/data.js của web chạy được trên máy chủ (nạp sau js/data.js, data.js, more.js): các lớp tải số liệu của trang dùng nguyên, chỉ đổi đường đi của những nguồn mà trình duyệt phải nhờ
// máy chủ trung gian hoặc proxy (trang phải nhờ vì trình duyệt chặn CORS; máy chủ gọi thẳng được):
//   MacroSource        đọc kho macro_store trước (chỉ đọc), kho không có thì gọi thẳng nguồn.
//   ValuationHistory   Vietcap IQ (hàm funds của more.js), lỗi thì VNDirect như cũ.
//   TradeHistory       khớp lệnh trong ngày của Vietcap (như supabase/functions/vst-ticks), lỗi thì TCBS như cũ.
//   UsSource, FeedSource, FxSource   gọi thẳng Yahoo, RSS các báo, PNJ. Hồ sơ SEC qua M.host.sec (index.ts giữ địa chỉ liên hệ).
// Nguồn từ chối máy chủ thì báo là chưa lấy được, không đi vòng qua proxy.
// Hàm thêm vào M.kit: src (các nguồn dùng chung), slim (gọn số để trả lời), part (một mục hỏng thì ghi vào `thieu`), choose (đọc tham số muc), closes, market.
// Kiểm thử: node tests/mcp-stock.test.js, tests/mcp-market.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, HOUR = K.HOUR, MIN = K.MIN;
  const server = typeof root.document === 'undefined';
  const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' };

  if (server) {
    // data.js có sẵn chế độ "app gọi thẳng nguồn"; bật chế độ đó để khỏi đi qua proxy công khai.
    root.Capacitor = root.Capacitor || { isNativePlatform: function () { return true; }, nativePromise: function () { return Promise.reject(new Error('không có cầu nối')); } };
    const raw = root.fetch;
    // Vài nguồn từ chối yêu cầu không có User-Agent của trình duyệt.
    if (raw && !raw.vst) { root.fetch = function (u, o) { return /^https:\/\/(query[12]\.finance\.yahoo|[\w.-]*(vietstock|cafef|vneconomy|investing|bloomberg|google|pnj|okx|coinbase))\./i.test(String(u)) && !(o && o.headers) ? raw.call(root, u, Object.assign({}, o, { headers: UA })) : raw.call(root, u, o); }; root.fetch.vst = true; }

    const cfg = VST.config; if (cfg.reader) cfg.reader = Object.assign({}, cfg.reader, { proxies: [] });

    VST.MacroSource.prototype._load = async function (src, p) {
      const key = VST.MacroSource.plan(src, p).key;
      try { const s = await K.store([key]); if (s[key]) return s[key].body; } catch (e) { /* kho không có thì hỏi nguồn */ }
      const d = VST.MacroSource.direct(src, p); if (!d) throw new Error('network');
      return VST.http.fetchText(d.url);
    };

    const history = VST.ValuationHistorySource.prototype.load;
    VST.ValuationHistorySource.prototype.load = async function (s) {
      try {
        const r = await K.valuation(s);
        if (r) return { symbol: s, quarterly: r.quarterly, daily: r.daily, sources: ['Vietcap'] };
      } catch (e) { /* thử nguồn sau */ }
      return history.call(this, s);
    };

    const none = function () { const e = new Error('http'); e.kind = 'http'; e.status = 503; e.skip = true; return e; };
    // Yahoo spark chỉ nhận 20 mã mỗi lượt; UsSource.quotes hỏi 40 mã (vst-us tự chia đôi) nên ở đây cũng phải chia.
    const half = VST.UsSource.prototype._quotes;
    VST.UsSource.prototype._quotes = async function (ys) {
      const g = []; for (let i = 0; i < ys.length; i += 20) g.push(ys.slice(i, i + 20)); if (g.length < 2) return half.call(this, ys);
      const self = this, r = await Promise.allSettled(g.map(function (x) { return half.call(self, x); })), ok = r.filter(function (x) { return x.status === 'fulfilled'; }); if (!ok.length) throw r[0].reason; return ok.reduce(function (l, x) { return l.concat(x.value); }, []);
    };
    VST.UsSource.prototype._edge = async function (qs) {
      const m = /^src=sec&k=(shares|fin|ins)(?:&s=([^&]+))?/.exec(qs);
      if (!m || !M.host || !M.host.sec) throw none();
      const r = await M.host.sec(m[1], m[2] ? decodeURIComponent(m[2]) : ''); if (!r) throw none(); return r;
    };
  }

  // Khớp lệnh trong ngày: Vietcap trả mỗi trang ~100 lệnh mới nhất, lật lùi bằng truncTime tới đầu phiên (như vst-ticks).
  // since (giây): chỉ lật tới mốc này, không cần cả phiên.
  async function ticks(symbol, now, since) {
    const vn = Math.floor(now / 1000) + 7 * 3600, day0 = vn - vn % 86400 - 7 * 3600, open = Math.max(day0 + 9 * 3600, since || 0), seen = {}, out = [], t0 = Date.now();
    let cur = null;
    for (let i = 0; i < 120 && Date.now() - t0 < 12000; i++) {
      const r = await fetch('https://trading.vietcap.com.vn/api/market-watch/LEData/getAll', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', Origin: 'https://trading.vietcap.com.vn', Referer: 'https://trading.vietcap.com.vn/' }, UA), body: JSON.stringify({ symbol: symbol, limit: 1000, truncTime: cur }), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error('vietcap ' + r.status);
      const j = await r.json(), l = Array.isArray(j) ? j : (j && j.data) || []; let added = 0, old = Infinity, oldRaw = null;
      l.forEach(function (x) {
        const w = x.truncTime != null ? x.truncTime : x.time, n = +w, t = isFinite(n) ? (n > 1e12 ? Math.floor(n / 1000) : n) : Date.parse(w) / 1000, p = +(x.matchPrice != null ? x.matchPrice : x.price), v = +(x.matchVol != null ? x.matchVol : x.volume);
        if (!(t > 1e9) || !(p > 0) || !(v > 0)) return; if (t < old) { old = t; oldRaw = w; }
        const k = x.id != null ? 'i' + x.id : [t, p, v, x.accumulatedVolume].join('|'); if (seen[k]) return; seen[k] = 1; added++;
        const s = String(x.matchType || x.side || '').toUpperCase(); out.push({ time: t, price: p > 1000 ? p / 1000 : p, vol: v, side: /^(BU|B|BUY)$/.test(s) ? 'M' : /^(SD|S|SELL)$/.test(s) ? 'B' : '' });
      });
      if (!added || old <= open || oldRaw == null || oldRaw === cur) break; cur = oldRaw;
    }
    if (!out.length) throw new Error('trống');
    return out.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0].time - b[0].time || b[1] - a[1]; }).map(function (x) { return x[0]; });
  }
  if (server) VST.TradeHistorySource.prototype.getDay = async function (s, now) { const r = await ticks(s, now ? now * 1000 : Date.now()); this.source = 'vietcap'; return r; };
  // Bảng giá lúc này của nhiều mã (Vietcap), cùng dạng tin giá SSI của web (SSI không nhận kết nối từ máy chủ, đo 29/12/2026). est = giá dự kiến khớp của ATO, ATC, chưa tính vào khối lượng.
  function quoteOf(x) {
    const L = x.listingInfo || {}, m = x.matchPrice || {}, b = x.bidAsk || {}, n = function (v) { return +v || 0; }, ref = n(L.refPrice || m.referencePrice) / 1000, est = /^AT[OC]$/.test(m.session || b.session || ''), price = n(m.matchPrice) / 1000, lv = function (l) { return (Array.isArray(l) ? l : []).slice(0, 3).map(function (y) { return { price: n(y.price) / 1000, vol: n(y.volume) }; }); };
    if (!L.symbol || !(ref > 0)) return null;
    return { symbol: String(L.symbol).toUpperCase(), ref: ref, ceil: n(L.ceiling) / 1000, floorPx: n(L.floor) / 1000, price: price, vol: n(m.matchVol), high: n(m.highest) / 1000, low: n(m.lowest) / 1000, change: price > 0 ? price - ref : 0, pct: price > 0 ? (price / ref - 1) * 100 : 0, totalVol: n(m.accumulatedVolume), bids: lv(b.bidPrices), asks: lv(b.askPrices), est: est, side: '',
      foreign: { buyVol: n(m.foreignBuyVolume), buyVal: n(m.foreignBuyValue), sellVol: n(m.foreignSellVolume), sellVal: n(m.foreignSellValue) }, time: Date.parse(m.time || b.time) / 1000 || Date.now() / 1000 };
  }
  async function quotes(symbols) {
    const l = Array.from(new Set(symbols)).sort(); if (!l.length) return {};
    return K.memo('board|' + l.join(), 15000, async function () {
      const r = await fetch('https://trading.vietcap.com.vn/api/price/symbols/getList', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', Origin: 'https://trading.vietcap.com.vn', Referer: 'https://trading.vietcap.com.vn/' }, UA), body: JSON.stringify({ symbols: l }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('vietcap ' + r.status); const j = await r.json(), o = {}; (Array.isArray(j) ? j : []).forEach(function (x) { const q = quoteOf(x); if (q) o[q.symbol] = q; }); if (!Object.keys(o).length) throw new Error('trống'); return o;
    });
  }
  if (server) VST.SsiBoardFeed.snapshot = quotes;

  // ---------- Nguồn dùng chung, tạo khi cần ----------
  const VOID = { get: async function () { return null; }, set: async function () { return true; }, getMany: async function () { return {}; }, setMany: async function () { return true; } }; // máy chủ không có kho trên máy; giữ tạm bằng K.memo
  const made = {}, src = {}, make = {
    hist: function () { return new VST.VndirectSource({ batchSize: 8 }); }, snap: function () { return new VST.MarketSnapshotSource(); }, foreign: function () { return new VST.ForeignSource(); }, fund: function () { return new VST.FundamentalSource(); },
    turn: function () { return new VST.TurnoverSource({ snap: src.snap }); }, sflow: function () { return new VST.SectorFlowSource({ snap: src.snap, parallel: 5 }); }, news: function () { return new VST.NewsSource(); }, feed: function () { return new VST.FeedSource({ proxies: [], cacheMs: 10 * MIN }); },
    macro: function () { return new VST.MacroSource(); }, val: function () { return new VST.ValuationHistorySource(); }, ticks: function () { return new VST.TradeHistorySource(); }, world: function () { return new VST.WorldSource(); }, us: function () { return new VST.UsSource(); },
    crypto: function () { return new VST.CryptoSource(); }, fx: function () { return new VST.FxSource(); }, sjc: function () { return new VST.SjcGoldSource(); }, flow: function () { return new VST.CoinFlowSource({ kv: VOID }); }, fxflow: function () { return new VST.FxFlowSource({ kv: VOID }); }, usfund: function () { return new VST.UsFundSource({ us: src.us, kv: VOID }); },
    coinClose: function () { return new VST.CoinCloseSource({ kv: VOID, src: { getHistoryBatch: async function (list, tf) { const o = {}, now = Date.now(); await K.pool(list, 8, function (s) { return K.bars(s, K.addDays(K.iso(now), -tf.days - 2), now).then(function (b) { o[s] = { bars: b }; }, function (e) { o[s] = { error: e }; }); }); return o; } } }); },
  };
  Object.keys(make).forEach(function (k) { Object.defineProperty(src, k, { get: function () { return made[k] || (made[k] = make[k]()); } }); });

  // ---------- Gọn số để trả lời ----------
  // Làm tròn số, bỏ hàm / khóa rỗng, cắt mảng dài. o = { max: số phần tử giữ của mảng, tail: giữ phần cuối, drop: { khóa: 1 }, d: số chữ số có nghĩa sau dấu phẩy }.
  function slim(v, o, deep) {
    o = o || {}; deep = deep || 0;
    if (v == null || typeof v === 'function') return undefined;
    if (typeof v === 'number') { if (!isFinite(v)) return null; const a = Math.abs(v); return K.rnd(v, a >= 1e5 ? 0 : a >= 1000 ? 1 : a >= 1 ? 2 : 4); }
    if (typeof v !== 'object') return v;
    if (v instanceof Date) return v.toISOString().slice(0, 16);
    if (deep > 8) return undefined;
    if (Array.isArray(v) || ArrayBuffer.isView(v)) { const l = Array.from(v), m = o.max || 20; return (l.length > m ? (o.tail ? l.slice(-m) : l.slice(0, m)) : l).map(function (x) { const y = slim(x, o, deep + 1); return y === undefined ? null : y; }); }
    const out = {}; Object.keys(v).forEach(function (k) { if (o.drop && o.drop[k]) return; const y = slim(v[k], o, deep + 1); if (y !== undefined && !(y && typeof y === 'object' && !Array.isArray(y) && !Object.keys(y).length)) out[k] = y; });
    return out;
  }
  // Chạy nhiều mục cùng lúc; mục nào hỏng thì ghi vào `thieu`, các mục khác vẫn trả. Lỗi có .user giữ nguyên câu báo.
  async function parts(list, miss) {
    const out = {};
    await Promise.all(list.map(async function (x) {
      try { const r = await x[2](); if (r == null) miss.push(x[1] + ': nguồn chưa có số'); else out[x[0]] = r; } catch (e) { if (!e || !(e.user || e.name === 'DataError')) console.error('vst-mcp', x[0], String(e && e.message).slice(0, 160)); miss.push(x[1] + ': ' + (e && (e.user || e.name === 'DataError') ? e.message : 'lần này không lấy được từ nguồn')); }
    }));
    const o = {}; list.forEach(function (x) { if (out[x[0]] !== undefined) o[x[0]] = out[x[0]]; }); return o;
  }
  const fold = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim(); };
  // Tham số muc: 'a, b' → ['a', 'b']; trống → def; tên lạ → báo danh sách đúng.
  function choose(v, names, def) {
    const l = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,;\s]+/), u = Array.from(new Set(l.map(function (x) { return fold(x).replace(/[\s-]+/g, '_'); }).filter(Boolean)));
    if (!u.length) return def.slice(); if (u.length === 1 && u[0] === 'tat_ca') return names.slice();
    const no = u.filter(function (x) { return names.indexOf(x) < 0; }); if (no.length) throw K.bad('Không có mục "' + no[0].slice(0, 30) + '". Các mục: ' + names.join(', ') + '.');
    return u;
  }
  const oneOf = function (v, names, def, label) { const s = v == null || v === '' ? def : fold(v).replace(/[\s-]+/g, '_'); if (names.indexOf(s) < 0) throw K.bad((label || 'Tham số') + ' là một trong: ' + names.join(', ') + '.'); return s; };
  const numOf = function (v, def, lo, hi, label) { const n = v == null || v === '' ? def : +String(v).replace(',', '.'); if (n == null || !isFinite(n) || n < lo || n > hi) throw K.bad((label || 'Số') + ' phải từ ' + lo + ' đến ' + hi + '.'); return n; };

  // Giá đóng cửa 330 phiên của cả ba sàn (kho của thẻ Mã trên đường MA), giữ trong bộ nhớ tới phiên sau. → { store, index: nến VN-Index đã chốt, last }
  async function market(now) {
    const t = K.vnNow(now), index = K.closed(await K.need(K.bars('VNINDEX', K.addDays(t.date, -3700), now), 'VNINDEX'), now), last = K.dayOf(index[index.length - 1].time);
    return K.memo('mkt|' + last, 6 * HOUR, async function () {
      const dates = index.slice(-330).map(function (b) { return K.dayOf(b.time); }), c = await K.closes(dates);
      if (c.bad > c.groups * 0.05) throw new Error('thiếu ' + c.bad + ' lô giá');
      return { store: c.store, index: index, last: last };
    });
  }
  // Phiên cuối đã chốt và giá cả sàn của phiên đó.
  async function lastDay(now) {
    const index = K.closed(await K.need(K.bars('VNINDEX', K.addDays(K.vnNow(now).date, -400), now), 'VNINDEX'), now); let i = index.length - 1, d = null;
    for (; i >= index.length - 3 && i > 0; i--) { d = await src.snap.getDay(K.dayOf(index[i].time)); if (Object.keys(d.rows).length > 500) return { date: d.date, rows: d.rows, index: index.slice(0, i + 1) }; }
    throw new Error('chưa có giá cả sàn');
  }
  const shares = function () { return K.memo('shares', 6 * HOUR, async function () { const r = await src.fund.getAllRatios(), o = {}; Object.keys(r).forEach(function (s) { if (r[s].shares > 0) o[s] = r[s].shares; }); if (Object.keys(o).length < 300) throw new Error('thiếu số cổ phiếu'); return o; }); };

  Object.assign(K, { src: src, slim: slim, parts: parts, choose: choose, oneOf: oneOf, numOf: numOf, fold: fold, market: market, lastDay: lastDay, shares: shares, ticks: ticks, quoteOf: quoteOf, UA: UA });
})(typeof window !== 'undefined' ? window : globalThis);
