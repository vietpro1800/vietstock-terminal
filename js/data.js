// Lớp lấy dữ liệu. Mọi lệnh gọi mạng chỉ nằm trong file này.
// Muốn đổi nguồn: viết lớp mới có cùng getHistory / getHistoryBatch rồi đổi trong app.js.
window.VST = window.VST || {};

(function () {
  // Lỗi có thông điệp tiếng Việt, hiển thị thẳng cho người dùng được.
  class DataError extends Error {
    constructor(message, symbol) {
      super(message);
      this.name = 'DataError';
      this.symbol = symbol;
    }
  }

  const TIMEOUT_MS = 10000;

  class VndirectSource {
    constructor(opts) {
      this.baseUrl = 'https://dchart-api.vndirect.com.vn/dchart/history';
      this.batchSize = (opts && opts.batchSize) || 4;
    }

    // Trả về mảng nến [{time, open, high, low, close, volume}], time là Unix UTC (giây).
    // tf: một mục trong VST.config.timeframes.
    async getHistory(symbol, tf) {
      const to = Math.floor(Date.now() / 1000);
      let bars = await this._fetchBars(symbol, tf.resolution, to - tf.days * 86400, to);
      if (tf.aggregate === 'week') bars = toWeekly(bars);
      return bars;
    }

    // Nến trong khoảng [from, to] (Unix giây). Dùng cho backtest. resolution: 'D' (mặc định) hoặc số phút ('5', '15', '30').
    getHistoryRange(symbol, from, to, resolution) {
      return this._fetchBars(symbol, resolution || 'D', Math.floor(from), Math.floor(to));
    }

    async _fetchBars(symbol, resolution, from, to) {
      symbol = String(symbol || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{2,10}$/.test(symbol)) {
        throw new DataError('Mã chứng khoán không hợp lệ: "' + symbol + '".', symbol);
      }
      const url = this.baseUrl + '?resolution=' + encodeURIComponent(resolution) +
        '&symbol=' + encodeURIComponent(symbol) + '&from=' + from + '&to=' + to;

      let json;
      try {
        json = await fetchJson(url);
      } catch (e) {
        // Thử lại một lần cho lỗi mạng/timeout/5xx.
        if (e.retryable) {
          await sleep(800);
          json = await fetchJson(url).catch(function (e2) { throw toDataError(e2, symbol); });
        } else {
          throw toDataError(e, symbol);
        }
      }

      if (!json || json.s === 'no_data' || !Array.isArray(json.t) || json.t.length === 0) {
        throw new DataError('Không có dữ liệu cho mã ' + symbol + '. Kiểm tra lại mã hoặc thử khung thời gian khác.', symbol);
      }
      if (json.s && json.s !== 'ok') {
        throw new DataError('Máy chủ dữ liệu báo lỗi khi tải mã ' + symbol + '.', symbol);
      }

      const bars = [];
      for (let i = 0; i < json.t.length; i++) {
        const b = {
          time: json.t[i],
          open: +json.o[i], high: +json.h[i], low: +json.l[i], close: +json.c[i],
          volume: +(json.v && json.v[i]) || 0,
        };
        if (isFinite(b.open) && isFinite(b.close)) bars.push(b);
      }
      bars.sort(function (a, b) { return a.time - b.time; });
      return dedupe(bars);
    }

    // Tải nhiều mã, tối đa batchSize request cùng lúc (hàng đợi: xong mã nào gọi tiếp mã sau, không chờ cả nhóm).
    // Trả về { [symbol]: {bars} | {error} } — không bao giờ reject.
    // onProgress(đã xong, tổng) — tùy chọn, gọi sau mỗi mã (tối đa ~10 lần/giây).
    async getHistoryBatch(symbols, tf, onProgress) {
      const out = {};
      const total = symbols.length;
      let next = 0, done = 0, lastReport = 0;
      const worker = async () => {
        while (next < total) {
          const sym = symbols[next++];
          try {
            out[sym] = { bars: await this.getHistory(sym, tf) };
          } catch (err) {
            out[sym] = { error: err };
          }
          done++;
          const now = Date.now();
          if (onProgress && (done === total || now - lastReport > 100)) {
            lastReport = now;
            onProgress(done, total);
          }
        }
      };
      const workers = [];
      for (let k = 0; k < Math.min(this.batchSize, total); k++) workers.push(worker());
      await Promise.all(workers);
      return out;
    }
  }

  // Vàng, tiền số, ngoại hối từ API thị trường công khai của Binance (cho phép CORS, không cần khóa).
  // assets: VST.config.globalAssets. Giá trả về theo USD (không chia 1000 như cổ phiếu VN).
  class BinanceSource {
    constructor(assets, opts) {
      this.baseUrl = (opts && opts.baseUrl) || 'https://data-api.binance.vision/api/v3/klines';
      this.bySymbol = {};
      (assets || []).forEach((a) => { this.bySymbol[a.symbol] = a; });
    }

    has(symbol) { return !!this.bySymbol[symbol]; }

    async getHistory(symbol, tf) {
      const asset = this.bySymbol[symbol];
      if (!asset) throw new DataError('Không hỗ trợ mã ' + symbol + '.', symbol);
      const interval = tf.aggregate === 'week' ? '1w'
        : tf.resolution === '15' ? '15m' : tf.resolution === '60' ? '1h' : '1d';
      const end = Date.now();
      let start = end - tf.days * 86400000;
      const bars = [];
      // Mỗi lần tối đa 1000 nến → tải tiếp từ sau nến cuối cùng (vài lượt là đủ).
      for (let guard = 0; guard < 10 && start < end; guard++) {
        const url = this.baseUrl + '?symbol=' + asset.pair + '&interval=' + interval +
          '&startTime=' + start + '&endTime=' + end + '&limit=1000';
        let rows;
        try {
          rows = await fetchJson(url);
        } catch (e) {
          if (!e.retryable) throw toDataError(e, symbol);
          await sleep(800);
          rows = await fetchJson(url).catch(function (e2) { throw toDataError(e2, symbol); });
        }
        if (!Array.isArray(rows)) throw new DataError('Dữ liệu nhận về không đúng định dạng (mã ' + symbol + ').', symbol);
        rows.forEach(function (r) {
          const b = { time: Math.floor(r[0] / 1000), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] || 0 };
          if (isFinite(b.open) && isFinite(b.close)) bars.push(b);
        });
        if (rows.length < 1000) break;
        start = rows[rows.length - 1][0] + 1;
      }
      if (!bars.length) throw new DataError('Không có dữ liệu cho mã ' + symbol + '.', symbol);
      return dedupe(bars);
    }
  }

  // Chọn nguồn theo mã: tài sản thế giới → Binance, còn lại → nguồn cổ phiếu VN.
  // Cùng giao diện getHistory / getHistoryBatch nên app.js và board.js dùng như một nguồn.
  class MarketRouter {
    constructor(vnSource, globalSource) {
      this.vn = vnSource;
      this.global = globalSource;
      this.batchSize = vnSource.batchSize || 4;
    }

    _pick(symbol) { return this.global.has(symbol) ? this.global : this.vn; }

    getHistory(symbol, tf) { return this._pick(symbol).getHistory(symbol, tf); }

    getHistoryRange(symbol, from, to, resolution) {
      const src = this._pick(symbol);
      if (!src.getHistoryRange) return Promise.reject(new DataError('Không có nến phút cho mã ' + symbol + '.', symbol));
      return src.getHistoryRange(symbol, from, to, resolution);
    }

    async getHistoryBatch(symbols, tf, onProgress) {
      const out = {};
      for (let i = 0; i < symbols.length; i += this.batchSize) {
        const group = symbols.slice(i, i + this.batchSize);
        const results = await Promise.allSettled(group.map((s) => this.getHistory(s, tf)));
        results.forEach(function (r, k) {
          out[group[k]] = r.status === 'fulfilled' ? { bars: r.value } : { error: r.reason };
        });
        if (onProgress) onProgress(Math.min(i + this.batchSize, symbols.length), symbols.length);
      }
      return out;
    }
  }

  function fetchJson(url) { return fetchBody(url, 'json'); }
  function fetchText(url) { return fetchBody(url, 'text'); }

  async function fetchBody(url, as, headers) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
    let res;
    try {
      res = await fetch(url, headers ? { signal: ctrl.signal, cache: 'no-store', headers: headers } : { signal: ctrl.signal, cache: 'no-store' });
    } catch (e) {
      const err = new Error(e.name === 'AbortError' ? 'timeout' : 'network');
      err.kind = err.message;
      err.retryable = true;
      throw err;
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const err = new Error('http');
      err.kind = 'http';
      err.status = res.status;
      err.retryable = res.status >= 500 || res.status === 429;
      throw err;
    }
    try {
      return as === 'text' ? await res.text() : await res.json();
    } catch (e) {
      const err = new Error('parse');
      err.kind = 'parse';
      throw err;
    }
  }

  function toDataError(e, symbol) {
    if (e instanceof DataError) return e;
    const tag = symbol ? ' (mã ' + symbol + ')' : '';
    switch (e.kind) {
      case 'timeout':
        return new DataError('Máy chủ dữ liệu phản hồi quá chậm' + tag + '. Sẽ thử lại ở lần làm mới sau.', symbol);
      case 'network':
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return new DataError('Bạn đang mất kết nối Internet.', symbol);
        }
        return new DataError('Không kết nối được máy chủ dữ liệu' + tag + '. Có thể do mạng hoặc trình duyệt chặn truy cập.', symbol);
      case 'http':
        if (e.status === 429) return new DataError('Gọi dữ liệu quá nhiều, máy chủ tạm từ chối. Vui lòng đợi một lát.', symbol);
        return new DataError('Máy chủ dữ liệu trả lỗi (mã ' + e.status + ')' + tag + '.', symbol);
      case 'parse':
        return new DataError('Dữ liệu nhận về không đúng định dạng' + tag + '.', symbol);
      default:
        return new DataError('Lỗi không xác định khi tải dữ liệu' + tag + '.', symbol);
    }
  }

  function dedupe(bars) {
    const out = [];
    for (const b of bars) {
      if (out.length && out[out.length - 1].time === b.time) out[out.length - 1] = b;
      else out.push(b);
    }
    return out;
  }

  // Gộp nến ngày thành nến tuần (tuần bắt đầu thứ Hai, theo giờ VN).
  function toWeekly(bars) {
    const out = [];
    let cur = null;
    let curKey = null;
    for (const b of bars) {
      const d = new Date((b.time + 7 * 3600) * 1000);
      const dow = (d.getUTCDay() + 6) % 7; // 0 = thứ Hai
      const key = Math.floor(d.getTime() / 86400000) - dow;
      if (key !== curKey) {
        if (cur) out.push(cur);
        cur = Object.assign({}, b);
        curKey = key;
      } else {
        cur.high = Math.max(cur.high, b.high);
        cur.low = Math.min(cur.low, b.low);
        cur.close = b.close;
        cur.volume += b.volume;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ---------- Sổ lệnh & khớp lệnh realtime (WebSocket bảng giá SSI iBoard) ----------
  // Nguồn không chính thức: định dạng tin nhắn là chuỗi phân tách bằng "|" (vị trí trường theo
  // thư viện mã nguồn mở vnstock-js). WebSocket không bị chặn CORS như fetch.
  // Theo dõi một danh sách mã: watch(symbols, onQuote, onStatus) — gọi lại để đổi danh sách.
  //   onQuote({ symbol, exchange, price, change, pct, vol, totalVol, side: 'M'|'B'|'', time, bids, asks })
  //   price/change theo nghìn đồng; pct tự tính = change / (price − change).
  //   onStatus('connecting' | 'open' | 'closed')
  class SsiBoardFeed {
    constructor(opts) {
      this.url = (opts && opts.url) || 'wss://iboard-pushstream.ssi.com.vn/realtime';
      this.symbols = [];
      this.socket = null;
      this.retry = 0;
      this.timer = null;
      this.onQuote = null;
      this.onStatus = null;
      this.last = {};   // tin gần nhất theo mã (suy mua/bán chủ động)
    }

    watch(symbols, onQuote, onStatus) {
      const prev = this.symbols;
      this.symbols = (symbols || []).map((s) => String(s || '').toUpperCase()).filter(Boolean);
      this.onQuote = onQuote;
      this.onStatus = onStatus;
      if (this.socket && this.socket.readyState === 1) {
        const gone = prev.filter((s) => this.symbols.indexOf(s) < 0);
        const added = this.symbols.filter((s) => prev.indexOf(s) < 0);
        if (gone.length) this._send('unsub', gone);
        if (added.length) this._send('sub', added);
        if (onStatus) this._status('open');
      } else if (!this.socket && this.symbols.length) {
        this._connect();
      }
    }

    _connect() {
      clearTimeout(this.timer);
      if (typeof WebSocket === 'undefined') { this._status('closed'); return; }
      this._status('connecting');
      let ws;
      try {
        ws = new WebSocket(this.url);
      } catch (e) {
        this._status('closed');
        this._schedule();
        return;
      }
      this.socket = ws;
      ws.onopen = () => {
        this.retry = 0;
        if (this.symbols.length) this._send('sub', this.symbols);
        this._status('open');
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string' || ev.data.indexOf('|') < 0) return;
        const q = parseSsi(ev.data);
        if (!q) return;
        q.side = inferSide(this.last[q.symbol], q);
        this.last[q.symbol] = q;
        if (this.onQuote && this.symbols.indexOf(q.symbol) >= 0) this.onQuote(q);
      };
      ws.onclose = () => {
        if (this.socket !== ws) return;
        this.socket = null;
        this._status('closed');
        this._schedule();
      };
      ws.onerror = function () { /* onclose sẽ xử lý kết nối lại */ };
    }

    // Kết nối lại với thời gian chờ tăng dần (tối đa 30 giây).
    _schedule() {
      const delay = Math.min(30000, 2000 * Math.pow(2, this.retry++));
      this.timer = setTimeout(() => this._connect(), delay);
    }

    _send(type, symbols) {
      try {
        this.socket.send(JSON.stringify({
          type: type, topic: 'stockRealtimeBySymbolsAndBoards',
          variables: { symbols: symbols, boardIds: ['MAIN'] }, component: 'priceTableEquities',
        }));
      } catch (e) { /* socket vừa đóng: onclose sẽ kết nối lại */ }
    }

    _status(s) { if (this.onStatus) this.onStatus(s); }
  }

  // Sổ lệnh của dashboard: mỗi lúc chỉ theo dõi 1 mã — watch(symbol, onQuote, onStatus).
  class SsiRealtimeFeed extends SsiBoardFeed {
    watch(symbol, onQuote, onStatus) { super.watch([symbol], onQuote, onStatus); }

    // Ngừng theo dõi mã hiện tại (giữ kết nối để watch lại nhanh). Dùng khi xem tài sản không có trên SSI.
    pause() { super.watch([], null, null); }
  }

  // Giá trong tin nhắn tính theo đồng → đổi sang nghìn đồng cho khớp với biểu đồ.
  function parseSsi(str) {
    const p = str.split('|');
    const num = function (i) { const v = Number(p[i]); return isFinite(v) ? v : 0; };
    const symbol = ((p[1] || '').split('#')[1] || '').toUpperCase();
    if (!symbol) return null;
    const level = function (i) { return { price: num(i) / 1000, vol: num(i + 1) }; };
    const t = num(65);
    const price = num(42) / 1000, change = num(52) / 1000;
    const ref = price - change;
    return {
      symbol: symbol,
      exchange: (p[0] || '').toLowerCase(),
      bids: [level(2), level(4), level(6)],
      asks: [level(22), level(24), level(26)],
      price: price,
      vol: num(43),
      change: change,
      pct: ref > 0 ? (change / ref) * 100 : 0,
      totalVol: num(54),
      // Khối ngoại cộng dồn trong ngày: trường 48/49 = KL/GT mua, 50/51 = KL/GT bán (GT theo đồng; GT/KL đúng bằng giá khớp
      // trong bản ghi thật, cập nhật tách khỏi tổng KL). vnstock-js đặt tên 48/49 là totalBuy* nhưng có cả cặp bán + giá trị.
      foreign: p.length > 51 ? { buyVol: num(48), buyVal: num(49), sellVol: num(50), sellVal: num(51) } : null,
      side: '', // trường 66 của SSI luôn là "s" (đã kiểm với bản ghi thật) → SsiBoardFeed tự suy bằng inferSide
      // lastUpdated có thể là mili giây hoặc giây; không rõ thì lấy giờ máy.
      time: t > 1e12 ? t / 1000 : t > 1e9 ? t : Date.now() / 1000,
    };
  }

  // Suy phía chủ động của lệnh khớp mới (quy tắc Lee–Ready) từ tin trước của cùng mã:
  //   có lệnh khớp mới (tổng KL tăng; không có tổng KL thì giá/KL khớp đổi) →
  //   giá khớp ≥ giá bán tốt nhất trước đó → 'M' (mua chủ động); ≤ giá mua tốt nhất trước đó → 'B' (bán chủ động);
  //   nằm giữa → so với giá khớp trước: cao hơn 'M', thấp hơn 'B', bằng → giữ phía lần trước.
  //   Không có lệnh khớp mới → giữ phía lần trước. Tin đầu tiên → '' (chưa biết).
  function inferSide(prev, q) {
    if (!prev || !q || !(q.price > 0)) return '';
    const traded = q.totalVol > 0 && prev.totalVol > 0 ? q.totalVol > prev.totalVol
      : q.price !== prev.price || q.vol !== prev.vol;
    if (!traded) return prev.side || '';
    const ask = prev.asks && prev.asks[0] && prev.asks[0].price, bid = prev.bids && prev.bids[0] && prev.bids[0].price;
    if (ask > 0 && q.price >= ask) return 'M';
    if (bid > 0 && q.price <= bid) return 'B';
    if (prev.price > 0 && q.price > prev.price) return 'M';
    if (prev.price > 0 && q.price < prev.price) return 'B';
    return prev.side || '';
  }

  // ---------- Tin tức thị trường ----------
  // Tin tổng hợp mỗi ngày từ các báo tài chính (Vietstock, VnExpress, Markettimes, ĐTCK…) do dự án mã nguồn mở
  // news-crawler (dùng trong vnstock-js) thu thập; mỗi ngày một file JSON trên GitHub (cho phép CORS, không cần khóa).
  // getDays(offset, count): tin của `count` ngày, bắt đầu từ `offset` ngày trước hôm nay (giờ VN), mới nhất trước.
  //   Mỗi tin: { id, title, summary, link, source, time (Unix giây) }. Ngày chưa có file thì bỏ qua.
  // Bộ nhớ đệm dùng chung cho mọi trang trong khung ứng dụng (index.html): lưu trên cửa sổ khung (cùng nguồn gốc),
  // nên tin khung tải sẵn lúc đăng nhập (VST.preloadNews) dùng được ngay ở mọi trang con. Mở trang lẻ → bộ nhớ riêng.
  function sharedMap(name) {
    try {
      const top = window.top;
      if (top && top !== window && top.location.origin === window.location.origin) {
        return top[name] || (top[name] = new top.Map());
      }
    } catch (e) { /* khác nguồn gốc: dùng bộ nhớ riêng */ }
    if (typeof window !== 'undefined') return window[name] || (window[name] = new Map());
    return new Map();
  }

  class NewsSource {
    constructor(opts) {
      this.baseUrl = (opts && opts.baseUrl) || 'https://raw.githubusercontent.com/ttqteo/news-crawler/master/docs/news/';
      this.days = (opts && opts.cache) || (typeof window !== 'undefined' ? sharedMap('__vstNewsDays') : new Map()); // khóa ngày → Promise<tin[]>
    }

    // force: tải lại 2 ngày gần nhất (file hôm nay / hôm qua còn được bổ sung trong ngày).
    async getDays(offset, count, force) {
      const keys = [];
      const now = Date.now() + 7 * 3600000; // giờ VN
      for (let i = offset; i < offset + count; i++) {
        const d = new Date(now - i * 86400000);
        const p = (n) => String(n).padStart(2, '0');
        keys.push(p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + '-' + d.getUTCFullYear());
      }
      if (force) keys.slice(0, Math.max(0, 2 - offset)).forEach((k) => this.days.delete(k));
      const results = await Promise.allSettled(keys.map((k) => this._day(k)));
      const ok = results.filter((r) => r.status === 'fulfilled');
      if (!ok.length) throw toDataError(results[0].reason);
      const seen = new Set();
      const items = [];
      ok.forEach(function (r) {
        r.value.forEach(function (it) {
          if (seen.has(it.id)) return;
          seen.add(it.id);
          items.push(it);
        });
      });
      items.sort(function (a, b) { return b.time - a.time; });
      return items;
    }

    _day(key) {
      if (!this.days.has(key)) {
        const p = fetchJson(this.baseUrl + key + '.json').then(slimNews, function (e) {
          if (e.kind === 'http' && e.status === 404) return []; // ngày chưa có tin
          throw e;
        });
        // Lỗi mạng: không giữ trong bộ nhớ đệm để lần sau thử lại.
        p.catch(() => this.days.delete(key));
        this.days.set(key, p);
      }
      return this.days.get(key);
    }
  }

  // Tin RSS của các báo (trang Đọc báo). Báo không bật CORS nên đọc qua proxy công khai (VST.config.reader.proxies):
  // thử lần lượt, proxy nào vừa chạy được thì ưu tiên cho lần sau. Kết quả mỗi feed giữ cacheMs.
  // getFeed(url) → [{ title, link, summary, image, time }] (dạng của VST.reader.parseFeed).
  class FeedSource {
    constructor(opts) {
      this.proxies = opts.proxies;
      this.cacheMs = opts.cacheMs || 0;
      this.cache = typeof window !== 'undefined' ? sharedMap('__vstFeedCache') : new Map(); // url → { at, p } (dùng chung trong khung)
      this.best = 0;          // chỉ số proxy chạy được gần nhất
    }

    getFeed(url, force) {
      const hit = this.cache.get(url);
      if (hit && !force && Date.now() - hit.at < this.cacheMs) return hit.p;
      const p = this._load(url);
      p.catch(() => { if (this.cache.get(url) && this.cache.get(url).p === p) this.cache.delete(url); });
      this.cache.set(url, { at: Date.now(), p: p });
      return p;
    }

    async _load(url) {
      const n = this.proxies.length;
      let firstErr = null;
      for (let k = 0; k < n; k++) {
        const i = (this.best + k) % n;
        const px = this.proxies[i];
        try {
          let items;
          if (px.type === 'rss2json') {
            items = VST.reader.fromRss2Json(await fetchJson(px.url + encodeURIComponent(url)));
          } else {
            const text = await fetchText(px.url + encodeURIComponent(url));
            items = /<(rss|feed|rdf:RDF)[\s>]/i.test(text) ? VST.reader.parseFeed(text) : null;
          }
          if (!items) throw Object.assign(new Error('parse'), { kind: 'parse' });
          this.best = i;
          return items;
        } catch (e) {
          if (!firstErr) firstErr = e;
        }
      }
      throw toDataError(firstErr || {});
    }
  }

  // Chỉ giữ trường cần dùng; link phải là http(s).
  function slimNews(json) {
    const out = [];
    Object.keys(json || {}).forEach(function (k) {
      const it = json[k] || {};
      const link = String(it.link || '');
      const time = Date.parse(it.published || '');
      if (!it.title || !/^https?:\/\//i.test(link) || !isFinite(time)) return;
      out.push({
        id: String(it.item_id || link),
        title: String(it.title).trim(),
        summary: String(it.summary || '').trim().slice(0, 400),
        link: link,
        image: /^https?:\/\//i.test(it.image || '') ? String(it.image) : '',
        source: String(it.source || ''),
        time: Math.floor(time / 1000),
      });
    });
    return out;
  }

  // Giao dịch khối ngoại theo ngày của một mã.
  //   Nguồn chính: kho dữ liệu mở của vnstock-js trên GitHub (cho phép CORS) — index.json liệt kê tháng có dữ liệu,
  //   mỗi tháng một file YYYY/MM.json: { days: [{ date: 'YYYY-MM-DD', rows: [[mã, sàn, KL mua, KL bán, GT mua, GT bán], …] }] },
  //   giá trị theo đồng.
  //   Kho bỏ sót phiên (vd. mọi thứ Hai từ 11/2026) và có lúc chép trùng 2 ngày liền → ngày thiếu / trùng được bù bằng
  //   API finfo VNDirect /v4/foreigns (theo mã, hoặc theo ngày cho toàn thị trường), đơn vị quy về đồng bằng cách so với kho.
  //   Kho lỗi hẳn / không có mã: chỉ dùng VNDirect (chưa dò được đơn vị → unitUnknown, trang báo cáo tự quy đổi theo giá đóng cửa).
  // getHistory(symbol, sessions) → { source, rows: [{ time, buyVol, sellVol, buyVal, sellVal, netVol, net, unitUnknown? }] }
  //   (cũ → mới, tối đa `sessions` phiên). Cả hai nguồn đều lỗi → DataError.
  class ForeignSource {
    constructor(opts) {
      opts = opts || {};
      this.base = (opts.baseUrl || 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign').replace(/\/$/, '');
      // API finfo VNDirect (2 tên miền như FundamentalSource / MarketSnapshotSource, thử lần lượt).
      const vnd = opts.vndUrls || (opts.vndUrl ? [opts.vndUrl] : ['https://api-finfo.vndirect.com.vn/v4/foreigns', 'https://finfo-api.vndirect.com.vn/v4/foreigns']);
      this.vndUrls = vnd.slice();
      if (this.vndUrls.length === 1 && /api-finfo\.vndirect/.test(this.vndUrls[0])) this.vndUrls.push(this.vndUrls[0].replace('api-finfo.vndirect', 'finfo-api.vndirect'));
      this.vndUrl = this.vndUrls[0];
      this.calibSymbol = opts.calibSymbol || 'HPG'; // mã thanh khoản cao để dò đơn vị VNDirect so với kho
      this.daySize = opts.daySize || 3000;           // số dòng tối đa một lần gọi VNDirect theo ngày (cả thị trường)
      this.ttlMs = opts.ttlMs || 3600000;
      this.cache = {}; // url → { at, data }
    }

    async _get(url, keep) {
      const c = this.cache[url];
      if (c && (keep || Date.now() - c.at < this.ttlMs)) return c.data;
      const data = await fetchJson(url);
      this.cache[url] = { at: Date.now(), data: data };
      return data;
    }

    // Gọi VNDirect với chuỗi truy vấn qs, thử lần lượt các tên miền → JSON. Mọi tên miền lỗi → ném lỗi cuối.
    async _vnd(qs, keep) {
      let lastErr = null;
      for (const base of this.vndUrls) {
        try { return await this._get(base + '?' + qs, keep); } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error('network');
    }

    // Các ngày của kho vnstock-js (tối đa 3 tháng gần nhất), cũ → mới, đã bỏ ngày trùng (xem dupDays).
    async _githubDays(maxDays) {
      const index = await this._get(this.base + '/index.json');
      const months = ((index && index.months) || []).slice().sort();
      let days = [];
      for (let k = months.length - 1; k >= 0 && k >= months.length - 3 && days.length < maxDays; k--) {
        const isOld = k < months.length - 1; // tháng đã qua: file không đổi nữa
        const file = await this._get(this.base + '/' + months[k].replace('-', '/') + '.json', isOld);
        days = ((file && file.days) || []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ''))).concat(days);
      }
      days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const dup = ForeignSource.dupDays(days);
      const kept = days.filter((d) => !dup[d.date]);
      // from: ngày đầu của khung maxDays phiên tính cả ngày trùng đã bỏ (để bù được ngày trùng ở đầu khung).
      const win = days.slice(-(maxDays + Object.keys(dup).length));
      return { days: kept, dup: Object.keys(dup).sort(), from: win.length ? win[0].date : null };
    }

    // Kho đôi khi chép nguyên số của một phiên sang phiên kế tiếp (vd. 24/11 và 25/11/2026 giống hệt mọi mã) → không biết
    // ngày nào đúng nên bỏ cả hai, để lấy lại từ VNDirect. days cũ → mới → { 'YYYY-MM-DD': true }.
    static dupDays(days) {
      const out = {};
      let prev = null, prevKey = null;
      (days || []).forEach(function (d) {
        const key = Array.isArray(d.rows) && d.rows.length ? JSON.stringify(d.rows) : null;
        if (key && prevKey === key) { out[prev.date] = true; out[d.date] = true; }
        prev = d; prevKey = key;
      });
      return out;
    }

    // Một bản ghi VNDirect → { code, date, buyVol, sellVol, buyVal, sellVal } (đơn vị gốc của VNDirect) hoặc null.
    static parseVnd(o) {
      if (!o) return null;
      const pick = (keys) => { for (const k of keys) if (o[k] != null && o[k] !== '' && isFinite(+o[k])) return +o[k]; return null; };
      const date = String(o.tradingDate || o.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      let buyVol = pick(['buyVol', 'buyVolume', 'totalBuyVol', 'buyForeignQuantity', 'foreignBuyVol']);
      let sellVol = pick(['sellVol', 'sellVolume', 'totalSellVol', 'sellForeignQuantity', 'foreignSellVol']);
      let buyVal = pick(['buyVal', 'buyValue', 'totalBuyVal', 'buyForeignValue', 'foreignBuyVal']);
      let sellVal = pick(['sellVal', 'sellValue', 'totalSellVal', 'sellForeignValue', 'foreignSellVal']);
      const netVol = pick(['netVol', 'netVolume']), netVal = pick(['netVal', 'netValue']);
      if (buyVol == null && sellVol != null && netVol != null) buyVol = sellVol + netVol;
      if (sellVol == null && buyVol != null && netVol != null) sellVol = buyVol - netVol;
      if (buyVal == null && sellVal != null && netVal != null) buyVal = sellVal + netVal;
      if (sellVal == null && buyVal != null && netVal != null) sellVal = buyVal - netVal;
      if (buyVal == null && sellVal == null && netVal == null && buyVol == null && sellVol == null && netVol == null) return null;
      return { code: String(o.code || o.symbol || '').toUpperCase(), date: date,
        buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal, netVol: netVol, netVal: netVal };
    }

    // Hệ số quy đổi VNDirect → đơn vị của kho (đồng, cổ phiếu): trung vị tỷ lệ kho / VNDirect trên các cặp số cùng ngày,
    // làm tròn về lũy thừa của 10 (VNDirect có thể trả nghìn / triệu / tỷ đồng). Không có cặp nào → null.
    static scale(pairs) {
      const r = (pairs || []).filter((p) => p[0] > 0 && p[1] > 0).map((p) => Math.log10(p[0] / p[1])).sort((a, b) => a - b);
      if (!r.length) return null;
      const mid = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2;
      return Math.pow(10, Math.round(mid));
    }

    // Dò hệ số từ các ngày có ở cả kho (rows: dòng đã chuẩn hóa) và VNDirect (recs: parseVnd). → { vol, val } (null nếu không dò được).
    static calibrate(rows, recs) {
      const byDay = {};
      (rows || []).forEach((r) => { if (r && !r.none) byDay[r.date] = r; });
      const vol = [], val = [];
      (recs || []).forEach(function (x) {
        const g = byDay[x.date];
        if (!g) return;
        vol.push([g.buyVol, x.buyVol], [g.sellVol, x.sellVol]);
        val.push([g.buyVal, x.buyVal], [g.sellVal, x.sellVal]);
      });
      return { vol: ForeignSource.scale(vol), val: ForeignSource.scale(val) };
    }

    // Bản ghi VNDirect + hệ số → dòng cùng dạng với kho (đơn vị đồng / cổ phiếu), đánh dấu src 'vnd'.
    static vndRow(x, sc) {
      const v = (sc && sc.vol) || 1, m = (sc && sc.val) || 1;
      const buyVol = (x.buyVol || 0) * v, sellVol = (x.sellVol || 0) * v, buyVal = (x.buyVal || 0) * m, sellVal = (x.sellVal || 0) * m;
      const netVol = x.buyVol != null || x.sellVol != null ? buyVol - sellVol : (x.netVol || 0) * v;
      const net = x.buyVal != null || x.sellVal != null ? buyVal - sellVal : (x.netVal || 0) * m;
      return { time: dayTime(x.date), date: x.date, buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal,
        netVol: netVol, net: net, src: 'vnd' };
    }

    // Ngày giao dịch hiện tại theo giờ VN và đã hết phiên chưa (15:00 đóng cửa, chờ thêm để VNDirect chốt số).
    static vnToday(now) {
      const t = new Date((now != null ? now : Date.now()) + 7 * 3600000);
      return { date: t.toISOString().slice(0, 10), closed: t.getUTCHours() * 60 + t.getUTCMinutes() >= 15 * 60 + 30 };
    }

    async getHistory(symbol, sessions) {
      sessions = sessions || 10;
      symbol = String(symbol || '').trim().toUpperCase();
      let gh = [];
      try { gh = await this._fromGithub(symbol, sessions); } catch (e) { gh = []; }
      if (gh.length) {
        // Lấp ngày kho thiếu (kho bỏ sót phiên, ngày trùng đã bỏ, phiên mới chưa ghi) bằng VNDirect; VNDirect lỗi thì giữ nguyên.
        let filled = 0;
        try {
          const res = await this._fillSymbol(symbol, sessions, gh);
          gh = res.rows; filled = res.filled;
        } catch (e) { /* giữ số của kho */ }
        return { source: filled ? 'vnstock-js (GitHub) + VNDirect' : 'vnstock-js (GitHub)', rows: gh.slice(-sessions).map(strip) };
      }
      try {
        const rows = await this._fromVndirect(symbol, sessions);
        if (rows.length) return { source: 'VNDirect', rows: rows };
      } catch (e) { /* hết nguồn */ }
      throw new DataError('Không lấy được dữ liệu khối ngoại của mã ' + symbol + '.', symbol);
    }

    // Dòng của mã theo kho, cũ → mới (kèm `date`), tối đa sessions + 10 phiên để có chỗ dò hệ số; mã chưa từng có → [].
    async _fromGithub(symbol, sessions) {
      const g = await this._githubDays(sessions + 10);
      const kept = g.days.slice(-(sessions + 10));
      const out = kept.map(function (d) {
        const r = (d.rows || []).find((x) => String(x[0]).toUpperCase() === symbol);
        // Kho chỉ ghi mã có giao dịch khối ngoại → ngày có file mà không có mã = khối ngoại không mua bán (0).
        if (!r) return { time: dayTime(d.date), date: d.date, buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, netVol: 0, net: 0, none: true };
        const buyVol = +r[2] || 0, sellVol = +r[3] || 0, buyVal = +r[4] || 0, sellVal = +r[5] || 0;
        return { time: dayTime(d.date), date: d.date, buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal,
          netVol: buyVol - sellVol, net: buyVal - sellVal };
      });
      // Mã chưa từng có trong kho (sai mã / không có khối ngoại) → coi như không có dữ liệu.
      if (!out.some((r) => !r.none)) return [];
      out.from = g.from && kept.length && g.from < kept[0].date ? g.from : kept[0].date;
      return out;
    }

    async _fillSymbol(symbol, sessions, gh, now) {
      const json = await this._vnd('q=code:' + encodeURIComponent(symbol) + '&sort=tradingDate&size=' + (sessions + 15));
      const recs = ((json && json.data) || []).map(ForeignSource.parseVnd).filter((x) => x && (!x.code || x.code === symbol));
      const sc = ForeignSource.calibrate(gh, recs);
      const today = ForeignSource.vnToday(now);
      const have = {};
      gh.forEach((r) => { have[r.date] = true; });
      const first = gh.from || gh[0].date;
      let filled = 0;
      const rows = gh.slice();
      recs.forEach(function (x) {
        if (have[x.date] || x.date < first) return;
        if (x.date > today.date || (x.date === today.date && !today.closed)) return; // phiên đang chạy: để giá realtime SSI lo
        have[x.date] = true; filled++;
        rows.push(ForeignSource.vndRow(x, sc));
      });
      rows.sort((a, b) => a.time - b.time);
      return { rows: rows.slice(-sessions), filled: filled };
    }

    // Khối ngoại toàn thị trường (3 sàn HOSE/HNX/UPCoM, khớp lệnh theo kho vnstock-js): cộng mọi mã từng ngày.
    // tradingDays (tùy chọn): các ngày giao dịch 'YYYY-MM-DD' (nến VN-Index) để biết ngày nào kho thiếu; không có thì coi
    // mọi ngày thứ Hai–thứ Sáu là ngày giao dịch (ngày nghỉ lễ VNDirect trả rỗng → bỏ qua).
    // → { source, rows: [{ time, buyVol, sellVol, buyVal, sellVal, netVol, net, symbols, src? }] } cũ → mới, tối đa `sessions` phiên.
    async getMarket(sessions, tradingDays) {
      sessions = sessions || 20;
      let rows, filled = 0;
      try { rows = await this._marketRows(sessions); } catch (e) { rows = []; }
      if (rows.length) {
        try {
          const res = await this._fillMarket(sessions, rows, tradingDays);
          rows = res.rows; filled = res.filled;
        } catch (e) { /* giữ số của kho */ }
      }
      if (!rows.length) throw new DataError('Không lấy được dữ liệu khối ngoại toàn thị trường.');
      return { source: filled ? 'vnstock-js (GitHub) + VNDirect' : 'vnstock-js (GitHub)', rows: rows.map(strip) };
    }

    async _marketRows(sessions) {
      const g = await this._githubDays(sessions);
      const out = g.days.map(ForeignSource.sumDay).filter(Boolean).slice(-sessions);
      if (out.length) out.from = g.from && g.from < out[0].date ? g.from : out[0].date;
      return out;
    }

    async _fillMarket(sessions, rows, tradingDays, now) {
      const have = {};
      rows.forEach((r) => { have[r.date] = true; });
      const first = rows.from || rows[0].date;
      const today = ForeignSource.vnToday(now);
      const end = today.closed ? today.date : prevDay(today.date);
      let want = (tradingDays && tradingDays.length ? tradingDays.slice() : [first].concat(weekdays(first, end)))
        .filter((d) => d >= first && d <= end && !have[d]).sort();
      want = want.slice(-sessions);
      if (!want.length) return { rows: rows, filled: 0 };
      // Hệ số đơn vị: dò trên một mã thanh khoản cao (ít dữ liệu) so với kho.
      const calRows = await this._fromGithub(this.calibSymbol, sessions);
      const calJson = await this._vnd('q=code:' + this.calibSymbol + '&sort=tradingDate&size=' + (sessions + 15));
      const sc = ForeignSource.calibrate(calRows, ((calJson && calJson.data) || []).map(ForeignSource.parseVnd).filter(Boolean));
      const out = rows.slice();
      let filled = 0;
      for (const d of want) {
        let json;
        try { json = await this._vnd('q=tradingDate:' + d + '&size=' + this.daySize, d < today.date); } catch (e) { continue; }
        const recs = ((json && json.data) || []).map(ForeignSource.parseVnd).filter((x) => x && x.date === d);
        if (!recs.length) continue;
        const acc = { buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, netVol: 0, net: 0 };
        recs.forEach(function (x) {
          const r = ForeignSource.vndRow(x, sc);
          acc.buyVol += r.buyVol; acc.sellVol += r.sellVol; acc.buyVal += r.buyVal; acc.sellVal += r.sellVal; acc.netVol += r.netVol; acc.net += r.net;
        });
        out.push({ time: dayTime(d), date: d, buyVol: acc.buyVol, sellVol: acc.sellVol, buyVal: acc.buyVal, sellVal: acc.sellVal,
          netVol: acc.netVol, net: acc.net, symbols: recs.length, src: 'vnd' });
        filled++;
      }
      out.sort((a, b) => a.time - b.time);
      return { rows: out.slice(-sessions), filled: filled };
    }

    // Cộng một ngày của kho ({ date, rows: [mã, sàn, KL mua, KL bán, GT mua, GT bán] }) thành 1 dòng; ngày không có dòng nào → null.
    static sumDay(day) {
      if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || '')) || !Array.isArray(day.rows) || !day.rows.length) return null;
      let buyVol = 0, sellVol = 0, buyVal = 0, sellVal = 0;
      day.rows.forEach(function (r) {
        buyVol += +r[2] || 0; sellVol += +r[3] || 0; buyVal += +r[4] || 0; sellVal += +r[5] || 0;
      });
      return { time: dayTime(day.date), date: day.date, buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal,
        netVol: buyVol - sellVol, net: buyVal - sellVal, symbols: day.rows.length };
    }

    // Chỉ VNDirect (kho lỗi / không có mã): chưa có ngày chung để dò hệ số → unitUnknown, trang báo cáo tự quy đổi theo giá.
    async _fromVndirect(symbol, sessions) {
      const json = await this._vnd('q=code:' + encodeURIComponent(symbol) + '&sort=tradingDate&size=' + sessions);
      return ((json && json.data) || []).map(function (o) {
        const x = ForeignSource.parseVnd(o);
        if (!x) return null;
        let net = x.netVal;
        if (net == null && x.buyVal != null && x.sellVal != null) net = x.buyVal - x.sellVal;
        let netVol = x.netVol;
        if (netVol == null && x.buyVol != null && x.sellVol != null) netVol = x.buyVol - x.sellVol;
        if (net == null && netVol == null) return null;
        return { time: dayTime(x.date), buyVol: x.buyVol, sellVol: x.sellVol, buyVal: x.buyVal, sellVal: x.sellVal, netVol: netVol, net: net, unitUnknown: true };
      }).filter(Boolean).sort((a, b) => a.time - b.time).slice(-sessions);
    }
  }

  // Bỏ trường nội bộ `date` (giữ `src`, `none`) trước khi trả về trang.
  function strip(r) {
    const o = {};
    Object.keys(r).forEach(function (k) { if (k !== 'date') o[k] = r[k]; });
    return o;
  }
  function prevDay(date) {
    const t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() - 1);
    return t.toISOString().slice(0, 10);
  }
  // Các ngày thứ Hai–thứ Sáu trong (from, to], 'YYYY-MM-DD'.
  function weekdays(from, to) {
    const out = [];
    const t = new Date(from + 'T00:00:00Z');
    for (let i = 0; i < 400; i++) {
      t.setUTCDate(t.getUTCDate() + 1);
      const d = t.toISOString().slice(0, 10);
      if (d > to) break;
      const w = t.getUTCDay();
      if (w !== 0 && w !== 6) out.push(d);
    }
    return out;
  }

  // ---------- Chỉ số cơ bản theo mã (thẻ "Chỉ số cơ bản" ở trang Tổng quan) ----------
  // getRatios(symbol): tỷ số theo quý gần nhất từ kho dữ liệu mở vnstock-js trên GitHub (data/ratios.json, cập nhật hằng
  //   tuần, cho phép CORS): { symbol, period, roe, roa, roic, grossMargin, ebitMargin, currentRatio, quickRatio, debtToEquity,
  //   dividendYield, shares } (tỷ lệ, không phải %). Tải 1 lần (~400 KB) cho mọi mã; mã không có → null.
  // Lịch sử khớp lệnh trong ngày của một mã (thẻ Dòng tiền + sổ lệnh, để có số liệu từ đầu phiên).
  // 1) Máy chủ trung gian Supabase Edge Function `vst-ticks` (supabase/functions/vst-ticks: gọi hộ Vietcap → TCBS, chỉ người dùng
  //    đã đăng nhập + active; gửi access token phiên đăng nhập + publishable key) → { source, trades: [[giây, giá nghìn đồng, KL, 'M'|'B'|'']] }.
  // 2) API công khai TCBS gọi thẳng (thường bị trình duyệt chặn CORS): GET …/intraday/<MÃ>/his/paging?page=N&size=S&headIndex=-1
  //    → { total?, data: [{ p giá (đồng), v KL, a 'BU' | 'SD' | '', t 'HH:MM:SS' }] } mới nhất trước.
  // getDay(mã, now) → [{ time, price, vol, side }] cũ → mới. Mọi nguồn lỗi → DataError; lỗi mạng / 401 / 404 (chưa triển khai,
  // bị chặn) thì thôi thử blockMs, lỗi khác (nguồn tạm hỏng) thì retryMs.
  class TradeHistorySource {
    constructor(opts) {
      opts = opts || {};
      const sb = (VST.config && VST.config.supabase) || {};
      const tk = (VST.config && VST.config.ticks) || {};
      this.proxyUrl = opts.proxyUrl !== undefined ? opts.proxyUrl : tk.enabled === false ? null : (tk.url || (sb.url ? sb.url + '/functions/v1/vst-ticks' : null));
      this.apikey = opts.apikey || sb.publishableKey || '';
      this.token = opts.token || defaultToken;
      this.urls = opts.urls || (tk.direct === false ? [] : ['https://apipubaws.tcbs.com.vn/stock-insight/v1/intraday/']);
      this.size = opts.size || 1000;
      this.maxPages = opts.maxPages || 40;
      this.blockMs = opts.blockMs || tk.blockMs || 30 * 60000;
      this.retryMs = opts.retryMs || tk.retryMs || 2 * 60000;
      this.blockedUntil = 0;
      this.source = null; // nguồn lần gần nhất thành công ('vietcap', 'tcbs', 'tcbs-direct')
    }

    async getDay(symbol, now) {
      if (Date.now() < this.blockedUntil) throw new DataError('Không lấy được lịch sử khớp lệnh.', symbol);
      const errs = [];
      if (this.proxyUrl) {
        try {
          const r = await this._proxy(symbol);
          this.source = r.source;
          return r.trades;
        } catch (e) { errs.push(e); }
      }
      for (const base of this.urls) {
        try {
          const t = await this._load(base + encodeURIComponent(symbol) + '/his/paging', now);
          this.source = 'tcbs-direct';
          return t;
        } catch (e) { errs.push(e); }
      }
      const hard = errs.length && errs.every((e) => e.kind === 'network' || (e.kind === 'http' && [401, 403, 404].indexOf(e.status) >= 0));
      this.blockedUntil = Date.now() + (hard ? this.blockMs : this.retryMs);
      throw toDataError(errs[errs.length - 1] || {}, symbol);
    }

    async _proxy(symbol) {
      const token = await this.token();
      if (!token) { const e = new Error('http'); e.kind = 'http'; e.status = 401; throw e; }
      const json = await fetchBody(this.proxyUrl + '?symbol=' + encodeURIComponent(symbol), 'json',
        { Authorization: 'Bearer ' + token, apikey: this.apikey });
      return { source: (json && json.source) || 'proxy', trades: parseProxyTicks(json) };
    }

    async _load(url, now) {
      const self = this;
      const page = function (n) { return fetchJson(url + '?page=' + n + '&size=' + self.size + '&headIndex=-1'); };
      const first = await page(0);
      const rows = first && Array.isArray(first.data) ? first.data.slice() : null;
      if (!rows) { const e = new Error('parse'); e.kind = 'parse'; throw e; }
      const per = rows.length;
      const total = Number(first.total || first.numberOfItems) || 0;
      let pages = per ? (total > per ? Math.ceil(total / per) : (per >= this.size ? this.maxPages : 1)) : 1;
      pages = Math.min(pages, this.maxPages);
      for (let n = 1; n < pages; n++) {
        const j = await page(n);
        const d = j && Array.isArray(j.data) ? j.data : [];
        if (!d.length) break;
        rows.push.apply(rows, d);
        if (!total && d.length < per) break;
      }
      return parseTicks(rows, now);
    }
  }

  // Access token phiên đăng nhập Supabase (VST.auth.client), không có → null.
  async function defaultToken() {
    try {
      const c = VST.auth && VST.auth.client;
      if (!c) return null;
      const r = await c.auth.getSession();
      return (r && r.data && r.data.session && r.data.session.access_token) || null;
    } catch (e) { return null; }
  }

  // Hàm thuần: { trades: [[giây, giá nghìn đồng, KL, 'M'|'B'|'']] } của vst-ticks → [{ time, price, vol, side }] cũ → mới.
  function parseProxyTicks(json) {
    const rows = json && Array.isArray(json.trades) ? json.trades : null;
    if (!rows) { const e = new Error('parse'); e.kind = 'parse'; throw e; }
    const out = [];
    rows.forEach(function (r) {
      if (!Array.isArray(r)) return;
      const t = Number(r[0]), p = Number(r[1]), v = Number(r[2]);
      if (!(t > 1e9) || !(p > 0) || !(v > 0)) return;
      out.push({ time: t, price: p > 1000 ? p / 1000 : p, vol: v, side: r[3] === 'M' || r[3] === 'B' ? r[3] : '' });
    });
    return out.map(function (x, i) { return [x, i]; })
      .sort(function (a, b) { return a[0].time - b[0].time || a[1] - b[1]; })
      .map(function (x) { return x[0]; });
  }

  // Hàm thuần: dòng TCBS → [{ time (giây Unix), price (nghìn đồng), vol, side 'M'|'B'|'' }] cũ → mới, bỏ trùng theo (giờ, giá, KL, thứ tự).
  // now (giây, mặc định giờ máy) xác định ngày giao dịch theo giờ VN.
  function parseTicks(rows, now) {
    const n = now || Date.now() / 1000;
    const vn = new Date((n + 7 * 3600) * 1000);
    const day0 = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) / 1000 - 7 * 3600;
    const out = [];
    (rows || []).forEach(function (r) {
      if (!r) return;
      const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(r.t || r.time || ''));
      const price = Number(r.p != null ? r.p : r.price), vol = Number(r.v != null ? r.v : r.volume);
      if (!m || !(price > 0) || !(vol > 0)) return;
      const a = String(r.a != null ? r.a : r.side || '').toUpperCase();
      out.push({
        time: day0 + Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0),
        price: price > 1000 ? price / 1000 : price,
        vol: vol,
        side: a === 'BU' || a === 'B' || a === 'BUY' ? 'M' : a === 'SD' || a === 'S' || a === 'SELL' ? 'B' : '',
      });
    });
    // API trả mới nhất trước; sắp xếp ổn định theo giờ.
    out.reverse();
    return out.map(function (x, i) { return [x, i]; })
      .sort(function (a, b) { return a[0].time - b[0].time || a[1] - b[1]; })
      .map(function (x) { return x[0]; });
  }

  // getValuation(symbol): P/E, P/B theo giá mới nhất (file trên cố ý không có vì đổi theo giá). Thử lần lượt:
  //   API finfo VNDirect (ratios/latest, itemCode 51006 = P/E, 51012 = P/B; 2 tên miền) rồi API công khai TCBS
  //   (financialratio quý gần nhất: priceToEarning, priceToBook, earningPerShare, bookValuePerShare).
  //   → { pe, pb, eps?, bvps?, date?, source }. Mọi nguồn lỗi → DataError.
  class FundamentalSource {
    constructor(opts) {
      opts = opts || {};
      this.ratiosUrl = opts.ratiosUrl || 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/ratios.json';
      this.vndUrls = opts.vndUrls || ['https://api-finfo.vndirect.com.vn/v4/ratios/latest', 'https://finfo-api.vndirect.com.vn/v4/ratios/latest'];
      this.tcbsUrl = opts.tcbsUrl || 'https://apipubaws.tcbs.com.vn/tcanalysis/v1/finance/';
      this.ttlMs = opts.ttlMs || 3600000;
      this.ratios = null; // Promise<{ mã → dòng }>
      this.cache = {};    // mã → { at, data }
    }

    // { mã → dòng ratios.json } của mọi mã (thẻ tác động VN-Index lấy số cổ phiếu).
    async getAllRatios() {
      await this.getRatios('');
      return this.ratios;
    }

    async getRatios(symbol) {
      symbol = String(symbol || '').trim().toUpperCase();
      if (!this.ratios) {
        this.ratios = fetchJson(this.ratiosUrl).then(function (json) {
          const map = {};
          ((json && json.ratios) || []).forEach(function (r) { if (r && r.symbol) map[String(r.symbol).toUpperCase()] = r; });
          return map;
        });
        this.ratios.catch(() => { this.ratios = null; }); // lỗi thì lần sau tải lại
      }
      try {
        return (await this.ratios)[symbol] || null;
      } catch (e) {
        throw toDataError(e, symbol);
      }
    }

    async getValuation(symbol) {
      symbol = String(symbol || '').trim().toUpperCase();
      const c = this.cache[symbol];
      if (c && Date.now() - c.at < this.ttlMs) return c.data;
      let data = null;
      for (const base of this.vndUrls) {
        try {
          data = parseVndRatios(await fetchJson(base + '?filter=itemCode:51006,51012&where=code:' + encodeURIComponent(symbol) +
            '&order=reportDate'));
          if (data) { data.source = 'VNDirect'; break; }
        } catch (e) { /* thử nguồn sau */ }
      }
      if (!data) {
        try {
          data = parseTcbsRatios(await fetchJson(this.tcbsUrl + encodeURIComponent(symbol) + '/financialratio?yearly=0&isAll=false'));
          if (data) data.source = 'TCBS';
        } catch (e) { /* hết nguồn */ }
      }
      if (!data) throw new DataError('Không lấy được P/E, P/B của mã ' + symbol + '.', symbol);
      this.cache[symbol] = { at: Date.now(), data: data };
      return data;
    }
  }

  // { data: [{ itemCode, itemName?, value, reportDate }] } → { pe, pb, date } hoặc null (hàm thuần, kiểm thử trong Node).
  function parseVndRatios(json) {
    const out = { pe: null, pb: null, date: null };
    ((json && json.data) || []).forEach(function (o) {
      const v = Number(o && o.value);
      if (!isFinite(v)) return;
      const code = String(o.itemCode), name = String(o.itemName || '');
      if (code === '51006' || /^P\/E/i.test(name)) out.pe = v;
      else if (code === '51012' || /^P\/B/i.test(name)) out.pb = v;
      else return;
      if (o.reportDate && (!out.date || o.reportDate > out.date)) out.date = String(o.reportDate).slice(0, 10);
    });
    return out.pe != null || out.pb != null ? out : null;
  }

  // TCBS: mảng các quý, mới nhất trước (hoặc { data: [...] }).
  function parseTcbsRatios(json) {
    const list = Array.isArray(json) ? json : (json && json.data) || [];
    const r = list[0];
    if (!r) return null;
    const n = (k) => (r[k] != null && isFinite(+r[k]) ? +r[k] : null);
    const out = { pe: n('priceToEarning'), pb: n('priceToBook'), eps: n('earningPerShare'), bvps: n('bookValuePerShare'),
      date: r.year ? r.year + (r.quarter ? ' Q' + r.quarter : '') : null };
    return out.pe != null || out.pb != null ? out : null;
  }

  // 'YYYY-MM-DD' (ngày VN) → Unix giây lúc 0 giờ giờ VN (cùng cách lưu với nến ngày).
  function dayTime(date) {
    const p = date.split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]) / 1000 - 7 * 3600;
  }

  // ---------- Tải sẵn tin tức khi vào web (khung index.html gọi sau khi đăng nhập) ----------
  // Tin news-crawler newsDays ngày (thẻ Tin tức ở Tổng quan, tab Tin tức của Đồ thị kỹ thuật) + RSS mọi báo của trang Đọc báo
  // (VST.config.reader). Kết quả vào bộ nhớ đệm chung (sharedMap) nên các trang con mở ra là có tin ngay. Lỗi thì bỏ qua:
  // trang con tự tải lại khi mở. Làm mới: nút "Tải lại" ở trang Đọc báo.
  async function preloadNews(cfg) {
    const out = { news: 0, feeds: 0 };
    try { out.news = (await new NewsSource().getDays(0, (cfg && cfg.newsDays) || 7)).length; } catch (e) { /* bỏ qua */ }
    const rcfg = VST.config && VST.config.reader;
    if (!rcfg || (cfg && cfg.feeds === false)) return out;
    const fs = new FeedSource({ proxies: rcfg.proxies, cacheMs: rcfg.cacheMinutes * 60000 });
    const urls = [];
    rcfg.sources.forEach((src) => (src.feeds || []).forEach((f) => urls.push(f.url)));
    let next = 0;
    async function worker() {
      while (next < urls.length) {
        const u = urls[next++];
        try { await fs.getFeed(u); out.feeds++; } catch (e) { /* bỏ qua */ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(rcfg.batchSize || 4, urls.length) }, worker));
    return out;
  }

  // ---------- Giá cả sàn trong một phiên (độ rộng, tác động chỉ số ở trang Tổng quan) ----------
  // API finfo VNDirect stock_prices (cùng hệ thống với P/E, P/B ở FundamentalSource; 2 tên miền, thử lần lượt).
  // getDay(date): mọi cổ phiếu của 3 sàn trong ngày 'YYYY-MM-DD' (giờ VN), mỗi sàn một lần gọi →
  //   { date, rows: { mã → { symbol, exchange: 'hose'|'hnx'|'upcom', ref, ceil, floor, open, high, low, close, vol, value } } }
  //   giá theo nghìn đồng, value theo đồng. Ngày chưa có dữ liệu (thường là trong phiên) → rows rỗng.
  //   Sàn nào lỗi thì bỏ qua sàn đó; cả 3 lỗi → DataError.
  class MarketSnapshotSource {
    constructor(opts) {
      opts = opts || {};
      this.urls = opts.urls || ['https://api-finfo.vndirect.com.vn/v4/stock_prices', 'https://finfo-api.vndirect.com.vn/v4/stock_prices'];
      this.floors = opts.floors || ['HOSE', 'HNX', 'UPCOM'];
      this.size = opts.size || 2000;
      this.cache = {}; // ngày → { at, data } (ngày đã xong giữ lâu, ngày đang giao dịch giữ ttlMs)
      this.ttlMs = opts.ttlMs || 120000;
    }

    async getDay(date) {
      const c = this.cache[date];
      if (c && (c.final || Date.now() - c.at < this.ttlMs)) return c.data;
      const rows = {};
      let ok = 0, lastErr = null;
      for (const floor of this.floors) {
        let json = null;
        for (const base of this.urls) {
          try {
            json = await fetchJson(base + '?sort=code&size=' + this.size + '&page=1&q=floor:' + floor + '~date:' + date);
            break;
          } catch (e) { lastErr = e; }
        }
        if (!json) continue;
        ok++;
        Object.assign(rows, parseVndPrices(json, floor));
      }
      if (!ok) throw toDataError(lastErr || new Error('network'));
      const data = { date: date, rows: rows };
      this.cache[date] = { at: Date.now(), data: data, final: Object.keys(rows).length > 0 && ok === this.floors.length };
      return data;
    }
  }

  // { data: [{ code, floor, type, date, basicPrice, ceilingPrice, floorPrice, open, high, low, close, nmVolume, nmValue }] }
  // → { mã → dòng } (hàm thuần). Chỉ lấy cổ phiếu (type STOCK, không có type cũng nhận). Giá trả theo nghìn đồng; nếu
  // trung vị giá đóng cửa > 1.000 thì nguồn đang trả theo đồng → tự chia 1.000.
  function parseVndPrices(json, floor) {
    const list = ((json && json.data) || []).filter((o) => o && o.code && (!o.type || String(o.type).toUpperCase() === 'STOCK'));
    const closes = list.map((o) => +o.close || +o.basicPrice).filter((v) => v > 0).sort((a, b) => a - b);
    const k = closes.length && closes[closes.length >> 1] > 1000 ? 1000 : 1;
    const n = (v) => (v != null && isFinite(+v) && +v > 0 ? +v / k : null);
    const out = {};
    list.forEach(function (o) {
      const ex = String(o.floor || floor || '').toLowerCase();
      out[String(o.code).toUpperCase()] = {
        symbol: String(o.code).toUpperCase(),
        exchange: ex === 'hose' || ex === 'hsx' ? 'hose' : ex === 'hnx' ? 'hnx' : 'upcom',
        ref: n(o.basicPrice), ceil: n(o.ceilingPrice), floor: n(o.floorPrice),
        open: n(o.open), high: n(o.high), low: n(o.low), close: n(o.close),
        vol: +o.nmVolume || 0, value: valueDong(+o.nmValue, +o.nmVolume, n(o.close)),
      };
    });
    return out;
  }
  // GTGD theo đồng: nếu nguồn trả theo nghìn đồng (≈ KL × giá nghìn đồng) thì nhân 1.000; thiếu thì ước = KL × giá.
  function valueDong(value, vol, close) {
    const est = vol > 0 && close > 0 ? vol * close * 1000 : 0;
    if (!(value > 0)) return est;
    return est && value < est / 30 ? value * 1000 : value;
  }

  // ---------- Phiên bản web (thông báo cập nhật ở khung ứng dụng) ----------
  // Số phiên bản = giá trị ?v=YYYYMMDD gắn sau css/js trong các file HTML (đổi mỗi lần cập nhật).
  // latest(): đọc lại index.html bỏ qua bộ nhớ đệm → số phiên bản mới nhất đang có trên máy chủ (chuỗi) hoặc '' nếu lỗi.
  class VersionSource {
    constructor(opts) {
      this.url = (opts && opts.url) || 'index.html';
    }

    // Số ?v= lớn nhất trong một đoạn HTML (hàm thuần).
    static parse(html) {
      let best = '';
      const re = /\?v=(\d{6,})/g;
      let m;
      while ((m = re.exec(String(html || '')))) if (Number(m[1]) > Number(best || 0)) best = m[1];
      return best;
    }

    async latest() {
      try {
        const sep = this.url.indexOf('?') >= 0 ? '&' : '?';
        return VersionSource.parse(await fetchText(this.url + sep + '_check=' + Date.now()));
      } catch (e) {
        return ''; // mất mạng / máy chủ lỗi: lần kiểm tra sau thử lại
      }
    }
  }

  // Giờ máy chủ web (đồng hồ chuẩn VST.clock, js/clock.js): gọi HEAD tới trang cùng nguồn (GitHub Pages / máy chủ tĩnh),
  // đọc tiêu đề HTTP Date. measure() → { sent, received (giờ máy thật, ms), server (ms) }. Không có tiêu đề → lỗi.
  class ClockSource {
    constructor(opts) {
      this.url = (opts && opts.url) || 'index.html';
    }

    async measure() {
      const real = VST.clock ? VST.clock.realNow : function () { return Date.now(); };
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
      const sent = real();
      let res;
      try {
        res = await fetch(this.url + (this.url.indexOf('?') >= 0 ? '&' : '?') + '_clock=' + sent,
          { method: 'HEAD', cache: 'no-store', signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
      const received = real();
      const server = Date.parse(res.headers.get('Date') || '');
      if (!isFinite(server)) throw new DataError('Máy chủ không trả giờ.');
      return { sent: sent, received: received, server: server };
    }
  }

  VST.VersionSource = VersionSource;
  VST.ClockSource = ClockSource;
  VST.DataError = DataError;
  VST.ForeignSource = ForeignSource;
  VST.TradeHistorySource = TradeHistorySource;
  TradeHistorySource.parse = parseTicks;
  TradeHistorySource.parseProxy = parseProxyTicks;
  VST.FundamentalSource = FundamentalSource;
  VST.MarketSnapshotSource = MarketSnapshotSource;
  MarketSnapshotSource.parse = parseVndPrices;
  FundamentalSource.parseVnd = parseVndRatios;
  FundamentalSource.parseTcbs = parseTcbsRatios;
  VST.VndirectSource = VndirectSource;
  VST.BinanceSource = BinanceSource;
  VST.MarketRouter = MarketRouter;
  VST.SsiBoardFeed = SsiBoardFeed;
  SsiBoardFeed.parse = parseSsi;
  SsiBoardFeed.inferSide = inferSide;
  VST.SsiRealtimeFeed = SsiRealtimeFeed;
  VST.NewsSource = NewsSource;
  VST.preloadNews = preloadNews;
  VST.FeedSource = FeedSource;
  VST.parseSsiQuote = parseSsi;
})();
