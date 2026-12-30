// Lớp lấy dữ liệu. Mọi lệnh gọi mạng chỉ nằm trong file này.
// Muốn đổi nguồn: viết lớp mới có cùng getHistory / getHistoryBatch rồi đổi trong app.js.
window.VST = window.VST || {};

(function () {
  // Lỗi có thông điệp tiếng Việt, hiển thị thẳng cho người dùng được.
  class DataError extends Error {
    // kind: 'timeout' | 'network' | 'http' | 'parse' khi lỗi do đường truyền / máy chủ (không có = nguồn trả lời nhưng không có dữ liệu).
    constructor(message, symbol, kind) {
      super(message);
      this.name = 'DataError';
      this.symbol = symbol;
      if (kind) this.kind = kind;
    }
  }

  const TIMEOUT_MS = 10000;
  const OLDEST_DAYS = 365 * 60; // "từ đầu" khi tải cả lịch sử: xa hơn mọi nguồn
  const BODY_TIMEOUT_MS = 45000;
  // Nối nến trước đoạn VNDirect có (VndirectSource.getOlder): hỏi nguồn cũ tới sau chỗ nối vài tháng (cổ phiếu 2/1/2013, chỉ số 24/8/2017).
  const DEEP_INDEX = { VNINDEX: 1, VN30: 1, HNX: 1, HNX30: 1, UPCOM: 1 };
  const DEEP_TO = Date.UTC(2013, 5, 30) / 1000, DEEP_TO_INDEX = Date.UTC(2018, 0, 31) / 1000;
  const DEEP_WAIT_MS = 5000; // VNDirect đã về mà nguồn cũ chưa trả lời thì chỉ chờ thêm ngần này

  // Bỏ nến không có thật quanh ngày 299 mã HNX chuyển sang HOSE (js/exchanges.js); trang không nạp file đó thì giữ nguyên.
  function cleanBars(symbol, bars) { return VST.exchanges ? VST.exchanges.cleanBars(symbol, bars) : bars; }

  class VndirectSource {
    constructor(opts) {
      this.baseUrl = 'https://dchart-api.vndirect.com.vn/dchart/history';
      this.batchSize = (opts && opts.batchSize) || 4;
      this.bulkUrls = (opts && opts.bulkUrls) || ['https://api-finfo.vndirect.com.vn/v4/stock_prices', 'https://finfo-api.vndirect.com.vn/v4/stock_prices'];
    }

    // Trả về mảng nến [{time, open, high, low, close, volume}], time là Unix UTC (giây).
    // tf: một mục trong VST.config.timeframes.
    async getHistory(symbol, tf) {
      // Làm tròn lên bội 30 giây: nhiều trang hỏi cùng mã cùng lúc sẽ trùng địa chỉ và dùng chung một lượt tải (fetchBody).
      const to = Math.ceil(Date.now() / 30000) * 30;
      let bars = await this._fetchBars(symbol, tf.resolution, to - tf.days * 86400, to);
      if (tf.aggregate === 'week') bars = toWeekly(bars);
      else if (tf.aggregate === 'month') bars = toMonthly(bars);
      return bars;
    }

    // Nến cũ hơn cho Đồ thị kỹ thuật (js/chart-history.js). Ngày / tuần / tháng: tải lại cả chuỗi một lượt (nguồn có từ 2/1/2013, chỉ số từ 24/8/2017)
    // để giá điều chỉnh và nến tuần / tháng khớp nhau, rồi nối phần cũ hơn từ ngày lên sàn (DeepHistorySource). Phần nối thêm lỗi thì trả phần của
    // VNDirect với more: true, lần kéo sau thử lại một lần. Nến phút: từng đoạn lùi dần, dừng ở chỗ đứt (nguồn chỉ giữ liền mạch khoảng 6 tháng).
    // Trả { bars, full: bars là cả chuỗi, more }.
    async getOlder(symbol, tf, bars) {
      if (tf.aggregate || !tf.resolution || tf.resolution === 'D') {
        const sym = String(symbol || '').trim().toUpperCase(), to = Math.ceil(Date.now() / 30000) * 30;
        const deep = this._deepBars(sym); // hỏi song song cho đỡ chờ
        const base = await this._fetchBars(sym, 'D', to - OLDEST_DAYS * 86400, to);
        const old = await Promise.race([deep, sleep(DEEP_WAIT_MS).then(function () { return null; })]);
        const g = old && old.length ? VST.ChartHistory.splice(base, old, { stock: !DEEP_INDEX[sym] }) : { bars: base };
        const agg = tf.aggregate === 'week' ? toWeekly : tf.aggregate === 'month' ? toMonthly : null;
        return { bars: agg ? agg(g.bars) : g.bars, full: true, more: old === null, est: g.est || 0 };
      }
      const first = bars[0].time;
      const step = ({ '1': 20, '5': 60, '15': 120 })[tf.resolution] || 200; // số ngày mỗi lượt
      let got;
      try { got = await this._fetchBars(symbol, tf.resolution, first - step * 86400, first - 1); } catch (e) {
        if (e instanceof DataError && !e.kind) return { bars: [], more: false }; // nguồn trả lời: không còn nến
        throw e;
      }
      const c = VST.ChartHistory.cutGap(got.filter(function (b) { return b.time < first; }), first);
      return { bars: c.bars, more: !c.cut && c.bars.length > 0 };
    }

    // Nến ngày trước đoạn VNDirect có, kèm vài tháng trùng để so giá. Mã không thuộc diện này (phái sinh, chứng quyền, quỹ): []. Lỗi: null.
    _deepBars(sym) {
      const ix = DEEP_INDEX[sym];
      if (!ix && !/^[A-Z][A-Z0-9]{2}$/.test(sym)) return Promise.resolve([]);
      this.deep = this.deep || new VST.DeepHistorySource();
      return this.deep.getDaily(sym, ix ? DEEP_TO_INDEX : DEEP_TO).catch(function () { return null; });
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
        throw new DataError('Máy chủ dữ liệu báo lỗi khi tải mã ' + symbol + '.', symbol, 'http');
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
      const out = cleanBars(symbol, dedupe(bars));
      if (!out.length) throw new DataError('Không có dữ liệu cho mã ' + symbol + ' trong khoảng thời gian này.', symbol);
      return out;
    }

    // Tải nhiều mã, tối đa batchSize request cùng lúc (hàng đợi: xong mã nào gọi tiếp mã sau, không chờ cả nhóm).
    // Trả về { [symbol]: {bars} | {error} } — không bao giờ reject.
    // onProgress(đã xong, tổng) — tùy chọn, gọi sau mỗi mã (tối đa ~10 lần/giây).
    // Lô lớn nến ngày (≥ DailyBarCache.MIN mã: Lọc mã, RRG, Bản đồ nhiệt, Cảnh báo, Quant…) dùng chung bộ nhớ DailyBarCache:
    // mã đã tải ở trang khác (hoặc lần mở web trước, ngoài giờ giao dịch) không tải lại.
    async getHistoryBatch(symbols, tf, onProgress) {
      const out = {};
      const total = symbols.length;
      let next = 0, done = 0, lastReport = 0;
      const useCache = DailyBarCache.usable(tf, total);
      const fetched = {};
      let list = symbols;
      if (useCache) {
        const now = Date.now();
        const from = Math.floor(now / 1000) - tf.days * 86400;
        const hit = await DailyBarCache.lookup(symbols, from, now);
        list = symbols.filter(function (sym) {
          if (!hit[sym]) return true;
          out[sym] = { bars: cleanBars(sym, hit[sym]) };
          return false;
        });
        done = total - list.length;
        if (onProgress && done) onProgress(done, total);
        // Trong phiên, trang không cần giá mở cửa của phiên đang chạy (tf.quick: Lọc mã, RRG, Bản đồ nhiệt): các phiên đã chốt lấy từ
        // bộ nhớ / tải theo lô, phiên hôm nay lấy từ một lượt tin giá SSI. Mã nào không khớp thì tải riêng như cũ.
        if (tf.quick && list.length >= BULK_MIN && inTrading(now)) {
          await this._quickLive(list, tf.days, from, function (sym, bars) { out[sym] = { bars: bars }; done++; },
            function () { if (onProgress) onProgress(done, total); }).catch(function () { /* tải từng mã bên dưới */ });
          list = list.filter((sym) => !out[sym]);
        }
        // Ngoài giờ giao dịch: tải theo lô vài chục mã một lệnh (nhanh gấp ~5–10 lần); mã nào thiếu thì tải riêng như cũ.
        if (list.length >= BULK_MIN && !DailyBarCache.live(now)) {
          const at = Date.now();
          await this._bulkDaily(list, tf.days, function (sym, bars) {
            done++;
            if (!bars) { out[sym] = { error: new DataError('Mã ' + sym + ' không còn giao dịch (đã hủy niêm yết).', sym) }; return; }
            out[sym] = { bars: bars };
            fetched[sym] = { at: at, from: from, bars: bars };
          }, function () { if (onProgress) onProgress(done, total); });
          list = list.filter((sym) => !out[sym]);
        }
      }
      const count = list.length;
      // Máy chủ / mạng hỏng hẳn: NET_STOP mã đầu đều lỗi đường truyền suốt NET_STOP_MS, chưa mã nào có nến → dừng, các mã còn lại nhận cùng lỗi
      // (trang lọc cả sàn khỏi chờ tải hết hơn 1.500 mã chắc chắn cũng lỗi).
      let ok = symbols.some((s) => out[s] && out[s].bars), netFail = 0, stopErr = null;
      const t0 = Date.now();
      const worker = async () => {
        while (next < count && !stopErr) {
          const sym = list[next++];
          try {
            const at = Date.now();
            out[sym] = { bars: useCache ? await this._hedged(sym, tf) : await this.getHistory(sym, tf) };
            ok = true;
            if (useCache) fetched[sym] = { at: at, from: Math.floor(at / 1000) - tf.days * 86400, bars: out[sym].bars };
          } catch (err) {
            out[sym] = { error: err };
            if (!ok && netDown(err) && ++netFail >= NET_STOP && Date.now() - t0 >= NET_STOP_MS && !stopErr) stopErr = err;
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
      for (let k = 0; k < Math.min(this.batchSize, count); k++) workers.push(worker());
      await Promise.all(workers);
      if (stopErr) {
        list.forEach((sym) => { if (!out[sym]) out[sym] = { error: stopErr }; });
        if (onProgress) onProgress(total, total);
      }
      if (useCache) DailyBarCache.store(fetched);
      return out;
    }

    // Nến ngày trong phiên = các phiên đã chốt + phiên hôm nay từ tin giá SSI. onBars(mã, nến) cho mã khớp được.
    async _quickLive(symbols, days, from, onBars, onStep) {
      const now = Date.now();
      const today = Math.floor((now + 7 * 3600000) / 86400000) * 86400; // 0 giờ hôm nay (nến ngày ghi theo ngày VN, giờ 0 UTC)
      const prevEnd = await this._fetchBars('VNINDEX', 'D', today - 20 * 86400, Math.floor(now / 1000))
        .then((l) => l.filter((b) => b.time < today)).then((l) => l[l.length - 1].time);
      const settledAt = prevEnd * 1000 + (930 - 420) * 60000; // 15:30 của phiên trước
      const quotes = this.snapshot(symbols);
      const old = await DailyBarCache.settled(symbols, from, now, settledAt);
      const need = symbols.filter((s) => !old[s]);
      const keep = {};
      if (need.length) {
        await this._bulkDaily(need, days, function (sym, bars) {
          if (!bars) return;
          old[sym] = bars;
          keep[sym] = { at: settledAt, from: from, bars: bars };
        }, onStep, today);
        DailyBarCache.store(keep);
      }
      const q = await quotes;
      Object.keys(old).forEach(function (sym) {
        const settled = cleanBars(sym, old[sym]);
        // Mã đang nghỉ chuyển sàn: tin SSI chỉ lặp lại giá phiên cũ, không phải phiên hôm nay.
        const bars = VST.exchanges && VST.exchanges.halted(sym, today) ? settled : patchSsi(settled, q[sym], today);
        if (bars) onBars(sym, bars);
      });
      onStep();
    }

    // Lô lớn: một lệnh bị treo không được bắt cả trang chờ. Quá HEDGE_MS chưa trả lời thì hỏi thêm một lần nữa, lấy bên nào xong trước.
    _hedged(symbol, tf) {
      const self = this;
      return new Promise(function (resolve, reject) {
        let pending = 1, timer = null;
        const ok = function (bars) { clearTimeout(timer); resolve(bars); };
        const fail = function (e) { if (--pending <= 0) { clearTimeout(timer); reject(e); } };
        self.getHistory(symbol, tf).then(ok, fail);
        timer = setTimeout(function () {
          pending++;
          const to = Math.floor(Date.now() / 1000) + 1;
          self._fetchBars(symbol, 'D', to - tf.days * 86400, to).then(ok, fail);
        }, HEDGE_MS);
      });
    }

    // Nến ngày nhiều mã một lệnh: API finfo stock_prices, giá điều chỉnh (adOpen…adClose) và khối lượng khớp lệnh trùng từng con số
    // với dchart (đo 240 mã × 550 ngày: chỉ lệch khối lượng lô lẻ < 100 cp ở 0,3% số nến; tests/vnd-bulk.html). onBars(mã, nến) cho mã có số
    // (nến null = mã đã hủy niêm yết: nguồn này có dòng cho mọi phiên kể cả phiên không khớp, nên phiên cuối cũ quá 10 ngày là đã nghỉ hẳn),
    // onStep() sau mỗi lô. Không ném lỗi: lô lỗi, hoặc nguồn chưa có phiên cuối (so với nến VN-Index) thì bỏ, bên gọi tải từng mã.
    // until (giây, tùy chọn): chỉ cần các phiên trước mốc này (đang trong phiên thì mốc = 0 giờ hôm nay).
    async _bulkDaily(symbols, days, onBars, onStep, until) {
      const now = Math.floor(Date.now() / 1000);
      const from = now - days * 86400;
      const n = Math.max(10, Math.min(120, Math.floor(BULK_ROWS / Math.max(1, days * 0.69))));
      const groups = [];
      const list = symbols.filter((s) => /^[A-Z0-9]{3}$/.test(s));
      for (let i = 0; i < list.length; i += n) groups.push(list.slice(i, i + n));
      if (!groups.length) return;
      const load = async (g) => {
        const size = g.length * days + 10;
        const qs = '?sort=date:asc&size=' + size + '&fields=code,date,adOpen,adHigh,adLow,adClose,nmVolume&q=code:' + g.join(',') +
          '~date:gte:' + new Date(from * 1000).toISOString().slice(0, 10);
        for (const base of this.bulkUrls) {
          try {
            const by = parseBulkDaily(await fetchJson(base + qs), from, until);
            if (by) return by;
          } catch (e) { /* tên miền kế tiếp */ }
        }
        return null;
      };
      const put = function (by) {
        if (!by) return;
        const X = VST.exchanges;
        Object.keys(by.bars).forEach(function (s) {
          const l = cleanBars(s, by.bars[s]);
          if (!l.length) return;
          const end = l[l.length - 1].time;
          // Mã HNX nghỉ 24, 25/12 để chuyển sàn: phiên cuối 23/12 là đủ, không hỏi lại từng mã.
          const waiting = X && X.has(s) && lastDay < X.CUT && end >= X.CUT - 5 * 86400;
          if (end >= lastDay || waiting) onBars(s, l);
          else if (lastDay - end > 10 * 86400) onBars(s, null);
          // Thiếu vài phiên cuối: để bên gọi hỏi dchart.
        });
        onStep();
      };
      let lastDay = 0;
      // Lô đầu + nến VN-Index: nguồn này chưa cập nhật phiên cuối thì thôi.
      const first = await Promise.all([load(groups[0]),
        this._fetchBars('VNINDEX', 'D', now - 20 * 86400, now).catch(() => null)]);
      const ix = first[1] && (until ? first[1].filter((b) => b.time < until) : first[1]);
      if (!first[0] || !ix || !ix.length || first[0].last < ix[ix.length - 1].time) return;
      lastDay = ix[ix.length - 1].time;
      put(first[0]);
      let next = 1, bad = 0;
      const worker = async () => {
        while (next < groups.length && bad < 3) {
          const by = await load(groups[next++]);
          if (by) put(by); else bad++;
        }
      };
      await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
    }
  }

  // Giờ có khớp lệnh (từ 9:16, sau khi HOSE khớp xong ATO) → 15:30 thứ Hai–Sáu giờ VN.
  function inTrading(ms) {
    const d = new Date(ms + 7 * 3600000), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return DailyBarCache.live(ms) && m >= 556;
  }

  const HEDGE_MS = 4000;    // lô lớn: chờ quá ngần này thì hỏi lại song song
  const BULK_MIN = 60;      // ít mã hơn thì tải từng mã
  const BULK_ROWS = 15000;  // số dòng tối đa một lô (~1,6 MB chữ, máy chủ trả trong ~2 giây)

  // Hàm thuần: { data: [{ code, date, adOpen, adHigh, adLow, adClose, nmVolume }] } → { bars: { mã: nến cũ → mới }, last (giây) } | null.
  function parseBulkDaily(json, from, until) {
    const rows = json && Array.isArray(json.data) ? json.data : null;
    if (!rows || !rows.length) return null;
    const bars = {};
    let last = 0;
    const times = {};
    rows.forEach(function (o) {
      const t = times[o.date] || (times[o.date] = Date.parse(o.date + 'T00:00:00Z') / 1000);
      const b = { time: t, open: +o.adOpen, high: +o.adHigh, low: +o.adLow, close: +o.adClose, volume: +o.nmVolume || 0 };
      if (!(t >= from) || (until && t >= until) || !(b.open > 0) || !(b.close > 0) || !(b.high > 0) || !(b.low > 0)) return;
      (bars[o.code] = bars[o.code] || []).push(b);
      if (t > last) last = t;
    });
    Object.keys(bars).forEach(function (s) {
      const l = bars[s];
      let sorted = true;
      for (let i = 1; i < l.length && sorted; i++) if (l[i].time <= l[i - 1].time) sorted = false;
      if (!sorted) bars[s] = dedupe(l.sort((a, b) => a.time - b.time));
    });
    return last ? { bars: bars, last: last } : null;
  }

  // ---------- Bộ nhớ nến ngày dùng chung (DailyBarCache) ----------
  // Các trang lọc tải nến ngày của ~1.550 mã, mỗi mã 1 lệnh VNDirect. Bộ nhớ này giữ kết quả cho mọi trang trong khung
  // (sharedMap) và cả lần mở web sau (IndexedDB vst-cache/kv, khóa 'dbars.v1.<MÃ>'), nên chuyển Lọc mã → RRG → Bản đồ nhiệt
  // → Cảnh báo chỉ tải một lần. Dữ liệu y hệt tải thẳng (cắt đúng từ ngày được hỏi), chỉ dùng lại khi còn "tươi":
  //   - 8:30–15:30 thứ Hai–Sáu giờ VN (giá có thể đổi): chỉ dùng trong LIVE_TTL_MS kể từ lúc tải;
  //   - ngoài giờ: tải sau 15:30 phiên gần nhất thì dùng tới 8:30 ngày làm việc kế tiếp (ngày lễ coi như ngày làm việc → chỉ tải lại sớm hơn).
  // Mã lỗi không lưu. Mảng số Float64Array (giữ đúng từng chữ số của giá).
  // Dựng bằng makeBarCache(opts) để mỗi thị trường có giờ "giá còn đổi" riêng: { min, ttl, key, mem, tz (ms), open, close (phút trong ngày theo tz) }.
  function makeBarCache(opts) {
    const MIN = opts.min;           // chỉ lô đủ lớn (thanh chỉ số, danh mục nhỏ luôn tải mới)
    const LIVE_TTL_MS = opts.ttl;
    const MAX_AGE_MS = 4 * 86400000;
    const KEY = opts.key;
    const VN = opts.tz;
    let kv = null;
    function store() { return kv || (kv = kvStore('vst-cache', 'kv')); }
    function mem() { return sharedMap(opts.mem); }

    // Giờ có thể đổi giá ngày (VN: 8:30–15:30 thứ Hai–Sáu).
    function live(ms) {
      const d = new Date(ms + VN);
      const wd = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
      return wd >= 1 && wd <= 5 && m >= opts.open && m < opts.close;
    }
    // Hàm thuần: dữ liệu tải lúc `at` còn dùng được lúc `now` không.
    function fresh(at, now) {
      if (!(at > 0) || at > now + 60000) return false;
      if (now - at < LIVE_TTL_MS) return true;
      if (now - at > MAX_AGE_MS || live(now) || live(at)) return false;
      // Không có giờ mở cửa ngày làm việc nào nằm giữa lúc tải và bây giờ.
      const dayMs = 86400000;
      for (let day = Math.floor((at + VN) / dayMs); day <= Math.floor((now + VN) / dayMs); day++) {
        const wd = new Date(day * dayMs).getUTCDay();
        const open = day * dayMs - VN + opts.open * 60000;
        if (wd >= 1 && wd <= 5 && open > at && open < now) return false;
      }
      return true;
    }
    function encode(e) {
      const n = e.bars.length;
      const r = { at: e.at, from: e.from, t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n),
        l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n) };
      e.bars.forEach(function (b, i) {
        r.t[i] = b.time; r.o[i] = b.open; r.h[i] = b.high; r.l[i] = b.low; r.c[i] = b.close; r.v[i] = b.volume;
      });
      return r;
    }
    // Nến từ ngày `from` (Unix giây) trở đi; null nếu bản lưu không phủ tới ngày đó.
    function decode(r, from) {
      if (!r || !r.t || !(r.from <= from)) return null;
      const out = [];
      for (let i = 0; i < r.t.length; i++) {
        if (r.t[i] < from) continue;
        out.push({ time: r.t[i], open: r.o[i], high: r.h[i], low: r.l[i], close: r.c[i], volume: r.v[i] });
      }
      return out.length ? out : null;
    }
    function usable(tf, n) {
      return !!tf && (tf.resolution || 'D') === 'D' && !tf.aggregate && tf.days > 0 && n >= MIN;
    }
    async function lookup(symbols, from, now) {
      const m = mem();
      const out = {};
      const missing = [];
      symbols.forEach(function (s) {
        const r = m.get(s);
        if (r && fresh(r.at, now)) { const b = decode(r, from); if (b) { out[s] = b; return; } }
        missing.push(s);
      });
      if (!missing.length) return out;
      try {
        const got = await store().getMany(missing.map((s) => KEY + s));
        missing.forEach(function (s) {
          const r = got[KEY + s];
          if (!r || !fresh(r.at, now)) return;
          const prev = m.get(s);
          if (!prev || prev.at < r.at) m.set(s, r);
          const b = decode(r, from);
          if (b) out[s] = b;
        });
      } catch (e) { /* không đọc được IndexedDB: tải mới */ }
      return out;
    }
    // Phần đã chốt của bản lưu không còn tươi: bỏ nến của ngày đang chạy lúc tải → { mã: nến }. Dùng khi có giá mới để ghép (UsSource).
    async function settled(symbols, from, now, minAt) {
      const out = {};
      const m = mem();
      let got = {};
      try { got = await store().getMany(symbols.filter((s) => !m.has(s)).map((s) => KEY + s)); } catch (e) { got = {}; }
      symbols.forEach(function (s) {
        const r = m.get(s) || got[KEY + s];
        if (!r || !(r.at > 0) || r.at > now + 60000 || now - r.at > MAX_AGE_MS || (minAt && r.at < minAt)) return;
        let b = decode(r, from);
        if (b && live(r.at)) {
          const day = Math.floor((r.at + VN) / 86400000) * 86400;
          b = b.filter((x) => x.time < day);
        }
        if (b && b.length > 1) out[s] = b;
      });
      return out;
    }
    function store_(fetched) {
      const m = mem();
      const rows = {};
      Object.keys(fetched).forEach(function (s) {
        const e = fetched[s];
        if (!e || !e.bars || !e.bars.length) return;
        const prev = m.get(s);
        // Giữ bản phủ dài hơn nếu bản cũ còn tươi (vd. RRG 550 ngày, sau đó Bản đồ nhiệt 130 ngày).
        if (prev && fresh(prev.at, e.at) && prev.from < e.from) return;
        const r = encode(e);
        m.set(s, r);
        rows[KEY + s] = r;
      });
      if (Object.keys(rows).length) store().setMany(rows);
    }
    return { MIN: MIN, LIVE_TTL_MS: LIVE_TTL_MS, live: live, fresh: fresh, encode: encode, decode: decode,
      usable: usable, lookup: lookup, settled: settled, store: store_ };
  }
  const DailyBarCache = makeBarCache({ min: 100, ttl: 4 * 60000, key: 'dbars.v1.', mem: '__vstDailyBars', tz: 7 * 3600000, open: 510, close: 930 });
  // Thị Trường Mỹ: 13:15–21:30 giờ UTC phủ cả giờ mùa hè lẫn mùa đông của New York (nguồn trễ ~15 phút).
  const UsBarCache = makeBarCache({ min: 40, ttl: 10 * 60000, key: 'usbars.v1.', mem: '__vstUsDailyBars', tz: 0, open: 795, close: 1290 });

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
      const interval = BinanceSource.interval(tf);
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

    // Nến cũ hơn bars[0]: mỗi lệnh 1000 nến ngay trước đó (nến phút gộp 3 lệnh một lượt vì mỗi lệnh 1 phút chỉ được ~17 giờ).
    async getOlder(symbol, tf, bars) {
      const asset = this.bySymbol[symbol];
      if (!asset) throw new DataError('Không hỗ trợ mã ' + symbol + '.', symbol);
      const base = this.baseUrl + '?symbol=' + asset.pair + '&interval=' + BinanceSource.interval(tf) + '&limit=1000&endTime=';
      let out = [], end = bars[0].time * 1000 - 1, more = true;
      for (let i = 0; more && i < (tf.aggregate || tf.resolution === 'D' ? 1 : 3); i++) {
        let rows;
        try { rows = await fetchJson(base + end); } catch (e) {
          if (!e.retryable) throw toDataError(e, symbol);
          await sleep(800);
          rows = await fetchJson(base + end).catch(function (e2) { throw toDataError(e2, symbol); });
        }
        if (!Array.isArray(rows)) throw new DataError('Dữ liệu nhận về không đúng định dạng (mã ' + symbol + ').', symbol, 'parse');
        more = rows.length >= 1000;
        if (!rows.length) break;
        out = rows.map(function (r) { return { time: Math.floor(r[0] / 1000), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] || 0 }; })
          .filter(function (b) { return isFinite(b.open) && isFinite(b.close); }).concat(out);
        end = rows[0][0] - 1;
      }
      return { bars: dedupe(out), more: more };
    }
  }

  BinanceSource.interval = function (tf) {
    return tf.aggregate === 'week' ? '1w' : tf.aggregate === 'month' ? '1M'
      : tf.resolution === 'D' ? '1d' : tf.resolution === '60' ? '1h'
        : ['1', '5', '15', '30'].indexOf(tf.resolution) >= 0 ? tf.resolution + 'm' : '1d';
  };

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
    getOlder(symbol, tf, bars) { return this._pick(symbol).getOlder(symbol, tf, bars); }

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

  // Nến ngày của cổ phiếu, chỉ số Việt Nam từ ngày lên sàn (REE, VN-Index từ 28/7/2000) lấy từ bảng giá VPS, nguồn không chính thức. Chỉ Đồ thị kỹ thuật
  // dùng, để nối phần trước 2013 (chỉ số: trước 24/8/2017) mà VNDirect không có: VST.ChartHistory.splice. Giá nghìn đồng, đã điều chỉnh.
  class DeepHistorySource {
    constructor(opts) { this.baseUrl = (opts && opts.baseUrl) || 'https://histdatafeed.vps.com.vn/tradingview/history'; }

    // Mọi nến ngày tới mốc `to` (Unix giây). Mã không có thì trả mảng trống; lỗi mạng thì báo lỗi.
    async getDaily(symbol, to) {
      const j = await fetchJson(this.baseUrl + '?symbol=' + encodeURIComponent(symbol) + '&resolution=1D&from=0&to=' + Math.floor(to));
      return DeepHistorySource.parse(j);
    }

    static parse(j) {
      if (!j || !Array.isArray(j.t) || !Array.isArray(j.c)) return [];
      const n = function (a, i) { const v = a && +a[i]; return isFinite(v) ? v : 0; };
      return dedupe(j.t.map(function (t, i) {
        return { time: +t, open: n(j.o, i), high: n(j.h, i), low: n(j.l, i), close: n(j.c, i), volume: n(j.v, i) };
      }).filter(function (b) { return b.time > 0; }).sort(function (a, b) { return a.time - b.time; }));
    }
  }
  VST.DeepHistorySource = DeepHistorySource;

  function fetchJson(url) { return fetchBody(url, 'json'); }
  // Dùng chung (và cho kiểm thử): inApp() = đang chạy trong app Android có HTTP gốc.
  VST.http = { fetchJson: fetchJson, fetchText: function (url) { return fetchBody(url, 'text'); }, inApp: function () { return !!nativeHttp(); } };
  function fetchText(url) { return fetchBody(url, 'text'); }

  // Gộp request trùng: cùng một địa chỉ GET (không header riêng) đang chờ thì dùng chung một lượt tải
  // (giữa các trang trong khung qua sharedMap). Bên đến sau nhận bản sao JSON (structuredClone) để không bên nào
  // sửa nhầm dữ liệu của bên kia. Xong (thành công hay lỗi) là bỏ khỏi danh sách: không giữ kết quả.
  let inflight = null;
  function inflightMap() { return inflight || (inflight = sharedMap('__vstInflight')); }
  function fetchBody(url, as, headers) {
    if (headers) return fetchOnce(url, as, headers);
    const map = inflightMap();
    const key = as + ' ' + url;
    if (map.has(key) && Date.now() - map.get(key).at < SHARE_MAX_MS) {
      return map.get(key).p.then(function (v) {
        return as === 'json' && v && typeof v === 'object' && typeof structuredClone === 'function' ? structuredClone(v) : v;
      });
    }
    return shareOne(map, key, function () { return fetchOnce(url, as); });
  }

  // Một việc đang chạy dùng chung giữa các trang trong khung: map giữ { p, at }; xong là bỏ. Trang chủ việc bị đóng / tải lại giữa
  // chừng (iframe đổi địa chỉ) thì lượt tải không bao giờ xong → báo lỗi mạng cho các trang đang chờ và bỏ khỏi map.
  const SHARE_MAX_MS = 90000;
  const owned = new Set();
  let ownedBound = false;
  function shareOne(map, key, start) {
    const c = map.get(key);
    if (c && Date.now() - c.at < SHARE_MAX_MS) return c.p;
    let stop;
    const gone = new Promise(function (resolve, reject) { stop = reject; });
    const e = { at: Date.now(), p: Promise.race([start(), gone]) };
    const rec = function () {
      const err = new Error('network');
      err.kind = 'network';
      err.retryable = true;
      stop(err);
      done();
    };
    const done = function () { owned.delete(rec); if (map.get(key) === e) map.delete(key); };
    map.set(key, e);
    owned.add(rec);
    if (!ownedBound && typeof window !== 'undefined' && window.addEventListener) {
      ownedBound = true;
      window.addEventListener('pagehide', function () { Array.from(owned).forEach(function (fn) { fn(); }); });
    }
    e.p.then(done, done);
    return e.p;
  }

  // App Android (vỏ Capacitor trong android-app/, mở web GitHub Pages): plugin HTTP gốc CapacitorHttp gọi được các nguồn
  // mà trình duyệt chặn vì CORS. Trang con trong khung dùng Capacitor của trang trên cùng (cùng nguồn).
  // Ngoài app trả null → web giữ nguyên hành vi. Trang mở từ server.url không nạp @capacitor/core nên Capacitor.Plugins
  // trống: gọi plugin qua cầu nối gốc Capacitor.nativePromise (cầu nối app tự chèn vào mọi trang HTML).
  function nativeHttp() {
    if (typeof window === 'undefined') return null;
    let C = null;
    try { C = (window.top && window.top.Capacitor) || window.Capacitor; } catch (e) { C = window.Capacitor; }
    if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return null;
    if (typeof C.nativePromise === 'function') {
      return { request: function (o) { return C.nativePromise('CapacitorHttp', 'request', o); } };
    }
    return (C.Plugins && C.Plugins.CapacitorHttp && typeof C.Plugins.CapacitorHttp.request === 'function') ? C.Plugins.CapacitorHttp : null;
  }

  // GET qua HTTP gốc của app; lỗi đổi về dạng { kind, status, retryable } như fetchOnce.
  async function fetchNative(http, url, as, headers) {
    let res;
    try {
      res = await http.request({
        url: url, method: 'GET', headers: headers || {}, responseType: as === 'text' ? 'text' : 'json',
        connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS,
      });
    } catch (e) {
      const err = new Error('network');
      err.kind = 'network';
      err.retryable = true;
      throw err;
    }
    const status = Number(res && res.status) || 0;
    if (status < 200 || status >= 300) {
      const err = new Error('http');
      err.kind = 'http';
      err.status = status;
      err.retryable = status >= 500 || status === 429;
      throw err;
    }
    const d = res.data;
    if (as === 'text') return typeof d === 'string' ? d : JSON.stringify(d);
    if (typeof d !== 'string') return d;
    try { return JSON.parse(d); } catch (e) {
      const err = new Error('parse');
      err.kind = 'parse';
      throw err;
    }
  }

  async function fetchOnce(url, as, headers) {
    const ctrl = new AbortController();
    let late = false;
    const timer = setTimeout(function () { late = true; ctrl.abort(); }, TIMEOUT_MS);
    // Phần thân (file lớn, mạng chậm) có hạn riêng: không để một lượt tải treo mãi sau khi đã nhận tiêu đề.
    let bodyTimer = null;
    let res;
    try {
      res = await fetch(url, headers ? { signal: ctrl.signal, cache: 'no-store', headers: headers } : { signal: ctrl.signal, cache: 'no-store' });
    } catch (e) {
      // Trong app: trình duyệt chặn (thường do CORS) → gọi lại bằng HTTP gốc của app.
      const http = e.name !== 'AbortError' && /^https?:/i.test(url) ? nativeHttp() : null;
      if (http) { clearTimeout(timer); return fetchNative(http, url, as, headers); }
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
      bodyTimer = setTimeout(function () { late = true; ctrl.abort(); }, BODY_TIMEOUT_MS);
      return as === 'text' ? await res.text() : await res.json();
    } catch (e) {
      const err = new Error(late ? 'timeout' : 'parse');
      err.kind = err.message;
      if (late) err.retryable = true;
      throw err;
    } finally {
      clearTimeout(bodyTimer);
    }
  }

  function toDataError(e, symbol) {
    if (e instanceof DataError) return e;
    const err = dataErrorOf(e, symbol);
    if (e && e.kind) err.kind = e.kind;
    if (e && e.status) err.status = e.status;
    return err;
  }
  // Lỗi do đường truyền / máy chủ quá tải (không phải mã không có dữ liệu): hết giờ, mất mạng, HTTP 5xx / 429.
  const NET_STOP = 30, NET_STOP_MS = 20000; // ít nhất 30 mã lỗi liên tiếp trong 20 giây: máy chủ chập chờn vài giây vẫn tải tiếp
  function netDown(e) {
    return !!e && (e.kind === 'timeout' || e.kind === 'network' || (e.kind === 'http' && (!(e.status > 0) || e.status >= 500 || e.status === 429)));
  }
  function dataErrorOf(e, symbol) {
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

  // Gộp nến ngày thành nến tháng (theo giờ VN). Thời điểm nến tháng = nến đầu tiên của tháng.
  function toMonthly(bars) {
    const out = [];
    let cur = null;
    let curKey = null;
    for (const b of bars) {
      const d = new Date((b.time + 7 * 3600) * 1000);
      const key = d.getUTCFullYear() * 12 + d.getUTCMonth();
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
        // Mã HNX đang nghỉ để chuyển sàn (sau 23/12 tới trước 28/12/2026): tin chỉ lặp lại giá phiên cũ, bỏ qua.
        if (!q || (VST.exchanges && VST.exchanges.waiting(q.symbol))) return;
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
      high: num(44) / 1000, low: num(46) / 1000, // cao, thấp trong phiên (trường 47 = giá bình quân)
      floor: (p[45] || '').toLowerCase(), // sàn: hose | hnx | upcom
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

  // Một lượt tin giá của nhiều mã: đăng ký, nhận tin đầu tiên của từng mã rồi đóng. → { mã: tin }. Xong khi đủ mã,
  // hoặc lặng SNAP_QUIET_MS sau tin mới cuối, hoặc quá SNAP_MAX_MS. Không bao giờ reject.
  function ssiSnapshot(symbols, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (typeof WebSocket === 'undefined') { resolve({}); return; }
      const got = {};
      let n = 0, quiet = null;
      const feed = new SsiBoardFeed(opts);
      const end = function () {
        clearTimeout(quiet); clearTimeout(max);
        clearTimeout(feed.timer);
        const ws = feed.socket;
        feed.socket = null; // không nối lại
        feed.onQuote = null;
        try { if (ws) ws.close(); } catch (e) { /* đã đóng */ }
        resolve(got);
      };
      const max = setTimeout(end, opts.max || SNAP_MAX_MS);
      feed.watch(symbols, function (q) {
        if (!got[q.symbol]) {
          n++;
          clearTimeout(quiet);
          quiet = setTimeout(end, opts.quiet || SNAP_QUIET_MS);
        }
        got[q.symbol] = q;
        if (n >= symbols.length) end();
      });
    });
  }
  const SNAP_QUIET_MS = 1500, SNAP_MAX_MS = 9000;

  // Hàm thuần: nối phiên hôm nay (tin giá SSI) vào nến đã chốt. null = không chắc (thiếu tin, giá tham chiếu lệch vì chia tách / cổ tức)
  // → bên gọi tải riêng mã đó. Mã chưa khớp lệnh hôm nay: trả nến cũ (nguồn dchart cũng không có nến hôm nay).
  // Tin SSI không có giá mở cửa: open = tham chiếu, nến có est: true.
  function patchSsi(bars, q, today) {
    const last = bars && bars[bars.length - 1];
    if (!last || !q || last.time >= today) return null;
    if (!(q.totalVol > 0) || !(q.price > 0)) return bars;
    const ref = q.price - q.change;
    // HOSE, HNX: tham chiếu = đóng cửa phiên trước. UPCoM: giá bình quân phiên trước, phải nằm trong biên độ phiên đó.
    const near = Math.abs(ref - last.close) <= Math.max(0.011, last.close * 0.001);
    if (!near && !(q.floor === 'upcom' && ref >= last.low - 0.101 && ref <= last.high + 0.101)) return null;
    const hi = q.high > 0 ? Math.max(q.high, q.price) : 0, lo = q.low > 0 ? Math.min(q.low, q.price) : 0;
    if (!hi || !lo) return null;
    return bars.concat([{ time: today, open: Math.min(hi, Math.max(lo, ref)), high: hi, low: lo, close: q.price, volume: q.totalVol, est: true }]);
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
      // Trong app Android: đọc thẳng feed bằng HTTP gốc trước, không cần proxy công khai.
      if (nativeHttp()) {
        try {
          const text = await fetchText(url);
          const items = /<(rss|feed|rdf:RDF)[\s>]/i.test(text) ? VST.reader.parseFeed(text) : null;
          if (items) return items;
        } catch (e) { firstErr = e; }
      }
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

  // ---------- Chứng quyền ----------
  // loadTerms(bản dán?): điều khoản mọi mã, lấy mới từ VNDirect (derivatives, đã điều chỉnh cổ tức, có mã mới niêm yết), hỏng thì lùi về bảng đã có
  //   → { terms: { mã → điều khoản }, date, by: 'vnd' | 'cache' | 'paste' | 'base', pasted: true nếu bản dán đang được dùng }. Dùng chung: trang Chứng quyền, thẻ CW, Nhật ký lệnh.
  // getFutures(): khối lượng mở và khối ngoại từng phiên của hợp đồng VN30 → { oi: { ngày: { mã: số } }, nn: { ngày: { mã: ròng } } }.
  // getList(): danh sách chứng quyền đang niêm yết của VNDirect (mã, tên, ngày niêm yết, ngày hủy; không có giá thực hiện).
  // getSsi() / getSsiFutures(): bảng giá SSI. SSI không bật CORS nên chỉ gọi được trong app Android (HTTP gốc), chỉ dùng khi VNDirect lỗi.
  const CW_TERMS = 'vst.warrants.vnd.v1', CW_PASTE = 'vst.warrants.terms.v1', CW_FRESH = 2 * 3600000;
  const CW_ISSUER = { KISVN: 'KIS', VPBS: 'VPBANKS' }; // tên VNDirect ghi khác js/warrants.js
  const vnDay = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
  const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  class WarrantSource {
    async _finfo(table, q, fields, size) {
      let err = null;
      for (const host of ['https://api-finfo.vndirect.com.vn/v4/', 'https://finfo-api.vndirect.com.vn/v4/']) {
        try {
          const j = await fetchJson(host + table + '?q=' + encodeURIComponent(q) + '&size=' + size + '&fields=' + fields);
          if (j && Array.isArray(j.data)) return j.data;
        } catch (e) { err = err || e; }
      }
      throw toDataError(err || {});
    }
    // Dòng bảng derivatives của VNDirect → { mã → điều khoản } cùng dạng với js/warrants.js.
    static parseTerms(rows) {
      return VST.warrants.parseSsi({ data: (rows || []).map((r) => ({ stockSymbol: r.code, underlyingSymbol: r.underlyingAsset, issuerName: CW_ISSUER[r.issuer] || r.issuer, coveredWarrantType: r.cwType,
        exercisePrice: r.exercisePrice, exerciseRatio: r.exerciseRatio, maturityDate: r.expiryDate, lastTradingDate: r.lastTradingDate, firstTradingDate: r.firstTradingDate })) }).terms;
    }
    // Chọn bản điều khoản. live = vừa lấy được; cached = lần lấy được trước; paste = bản người dùng dán trên máy.
    // Có live: bản dán chỉ thay số khi cùng ngày hoặc mới hơn, còn lại chỉ bù mã nguồn chưa có. Không có live: chồng các bản cũ theo ngày, bản mới nhất nằm trên.
    static pickTerms(base, live, cached, paste) {
      const W = VST.warrants, p = paste && paste.terms && paste.date ? paste : null;
      if (live) {
        const wins = !!p && p.date >= live.date;
        return { terms: !p ? live.terms : wins ? W.mergeTerms(live.terms, p.terms) : W.mergeTerms(p.terms, live.terms), date: live.date, by: 'vnd', pasted: wins };
      }
      const all = [{ by: 'base', date: base.date, terms: W.parseTerms(base.text) }];
      if (cached) all.push({ by: 'cache', date: cached.date, terms: cached.terms });
      if (p) all.push({ by: 'paste', date: p.date, terms: p.terms });
      all.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const top = all[all.length - 1];
      return { terms: all.reduce((t, x) => W.mergeTerms(t, x.terms), {}), date: top.date, by: top.by, pasted: top.by === 'paste' };
    }
    static savedTerms() { const c = readJson(CW_TERMS); return c && c.terms && c.date && c.at ? c : null; }
    // Bản có ngay trên máy, không gọi mạng.
    savedPick(paste) {
      const c = WarrantSource.savedTerms(), now = Date.now(), fresh = c && c.date === vnDay(now) && now - c.at < CW_FRESH && now >= c.at;
      return Object.assign(WarrantSource.pickTerms(VST.warrantTerms, fresh ? c : null, c, paste === undefined ? readJson(CW_PASTE) : paste), { fresh: !!fresh });
    }
    async loadTerms(paste) {
      const p = paste === undefined ? readJson(CW_PASTE) : paste, has = this.savedPick(p);
      if (has.fresh) return has;
      try {
        const now = Date.now(), day = vnDay(now);
        const terms = WarrantSource.parseTerms(await this._finfo('derivatives', 'derType:CW~lastTradingDate:gte:' + day, 'code,cwType,issuer,exercisePrice,exerciseRatio,expiryDate,lastTradingDate,firstTradingDate,underlyingAsset', 5000));
        if (Object.keys(terms).length < 100) throw new DataError('Nguồn điều khoản chứng quyền trả thiếu số liệu.');
        const live = { at: now, date: day, terms: terms };
        try { localStorage.setItem(CW_TERMS, JSON.stringify(live)); } catch (e) { /* hết chỗ lưu: lần sau lấy lại */ }
        return WarrantSource.pickTerms(VST.warrantTerms, live, null, p);
      } catch (e) { return has; }
    }
    // Khối lượng mở là 0 trong phiên = sở chưa công bố nên bỏ, không coi là bằng 0.
    static parseFutures(prices, foreign) {
      const oi = {}, nn = {}, put = (o, d, c, v) => { (o[d] = o[d] || {})[c] = v; }, ok = (r) => r && /^41I1/.test(r.code || '');
      (prices || []).forEach((r) => { const d = String(r.date || '').slice(0, 10); if (ok(r) && d && +r.openInterest > 0) put(oi, d, r.code, +r.openInterest); });
      (foreign || []).forEach((r) => { const d = String(r.tradingDate || '').slice(0, 10); if (ok(r) && d && r.netVol != null && isFinite(+r.netVol)) put(nn, d, r.code, +r.netVol); });
      return { oi: oi, nn: nn };
    }
    async getFutures() {
      const cache = sharedMap('__vstWarrants'), hit = cache.get('fu');
      if (hit && Date.now() - hit.at < 10 * 60000) return JSON.parse(hit.body);
      const day = (n) => vnDay(Date.now() - n * 86400000);
      const r = await Promise.all([this._finfo('derivative_prices', 'type:FU~date:gte:' + day(45), 'code,date,openInterest', 2000),
        this._finfo('foreigns', 'type:FU~tradingDate:gte:' + day(45), 'code,tradingDate,netVol', 2000).catch(() => [])]);
      const out = WarrantSource.parseFutures(r[0], r[1]);
      if (!Object.keys(out.oi).length) throw new DataError('Nguồn chưa có khối lượng mở.');
      cache.set('fu', { at: Date.now(), body: JSON.stringify(out) });
      return out;
    }
    getList() {
      const cache = sharedMap('__vstWarrants'), hit = cache.get('list');
      if (hit && Date.now() - hit.at < 6 * 3600000) return Promise.resolve(hit.json);
      return fetchJson('https://api-finfo.vndirect.com.vn/v4/stocks?q=' + encodeURIComponent('status:listed~type:COVERED_WARRANT') + '&size=900').then(function (json) {
        cache.set('list', { at: Date.now(), json: json });
        return json;
      });
    }
    canReadSsi() { return VST.http.inApp(); }
    getSsi() { return fetchJson('https://iboard-query.ssi.com.vn/stock/cw/hose'); }
    getSsiFutures() { return fetchJson('https://iboard-query.ssi.com.vn/stock/exchange/fu'); }
  }
  VST.WarrantSource = WarrantSource;

  // ---------- Số cổ phiếu lãnh đạo, cổ đông lớn mua bán trên HOSE (js/insider.js fill, js/insider-card.js) ----------
  // HOSE để số trong tệp PDF quét ảnh nên lấy bảng giao dịch nội bộ của Vietcap IQ qua máy chủ trung gian vst-val (?insider=, cần đăng nhập; nguồn không mở CORS).
  // get([mã], từ ngày, onStep) → { MÃ: [dòng gốc] }: mỗi lượt 30 mã, onStep(kết quả tới lúc đó) sau từng lượt; mã lỗi thì không có trong kết quả.
  // Giữ ở IndexedDB 'ins.iq.v1' = { MÃ: { at, from, rows } } 2 giờ (nguồn thêm số mỗi sáng sớm). Chưa đăng nhập → {}.
  class InsiderNumberSource {
    constructor(opts) {
      opts = opts || {}; const sb = (VST.config && VST.config.supabase) || {}, vc = (VST.config && VST.config.valHistory) || {};
      this.url = opts.url !== undefined ? opts.url : vc.enabled === false ? null : (vc.url || (sb.url ? sb.url + '/functions/v1/vst-val' : null));
      this.apikey = opts.apikey || sb.publishableKey || ''; this.token = opts.token || defaultToken; this.fetch = opts.fetch || fetchBody;
      this.kv = opts.kv || kvStore('vst-cache', 'kv'); this.ttlMs = opts.ttlMs || 2 * 3600000; this.key = 'ins.iq.v1';
    }
    async get(symbols, from, onStep) {
      const now = Date.now(), had = (await this.kv.get(this.key)) || {}, keep = {}, by = {}; let err = null;
      Object.keys(had).forEach((s) => { if (now - had[s].at < this.ttlMs) keep[s] = had[s]; });
      const todo = symbols.filter((s) => { const c = keep[s]; if (!c || c.from > from) return true; by[s] = c.rows; return false; });
      if (onStep && Object.keys(by).length) onStep(by);
      const token = todo.length && this.url ? await this.token() : null; if (!token) return by;
      for (let i = 0; i < todo.length; i += 30) {
        try {
          const j = await this.fetch(this.url + '?insider=' + todo.slice(i, i + 30).join(',') + '&from=' + from, 'json', { Authorization: 'Bearer ' + token, apikey: this.apikey });
          Object.keys((j && j.by) || {}).forEach((s) => { if (Array.isArray(j.by[s])) { by[s] = j.by[s]; keep[s] = { at: now, from: from, rows: j.by[s] }; } });
          if (onStep) onStep(by);
        } catch (e) { err = e; }
      }
      if (err && !Object.keys(by).length) throw err;
      await this.kv.set(this.key, keep); return by;
    }
  }
  VST.InsiderNumberSource = InsiderNumberSource;

  // ---------- Bản lưu giá mọi mã về máy (js/price-archive.js, trang Quản trị) ----------
  // Danh sách mọi mã từng có trên ba sàn (cả mã đã hủy niêm yết) và giá ngày từng nhóm nhỏ của VNDirect (finfo: có cả mã đã hủy, có thêm giá chưa điều chỉnh).
  // Phần trước 2013 và chỉ số: DeepHistorySource, VndirectSource như Đồ thị kỹ thuật.
  class PriceArchiveSource {
    constructor(opts) {
      opts = opts || {}; this.fetchJson = opts.fetchJson || fetchJson;
      this.vnd = opts.vnd || new VndirectSource(); this.deep = opts.deep || new DeepHistorySource();
      this.hosts = opts.hosts || ['https://api-finfo.vndirect.com.vn', 'https://finfo-api.vndirect.com.vn'];
    }
    // Tên miền thứ nhất lỗi đường truyền thì thử tên miền thứ hai; nguồn từ chối (4xx) thì báo lỗi luôn, không hỏi vòng.
    async _get(path) {
      let err = null;
      for (const h of this.hosts) {
        try { return await this.fetchJson(h + path); } catch (e) { err = e; if (e && e.kind === 'http' && e.status < 500) break; }
      }
      throw err;
    }
    // → [{ s: mã, name, ex: sàn (HOSE | HNX | UPCOM), type: STOCK | ETF, off: ngày hủy niêm yết hoặc null }]
    async list() {
      const f = '&fields=code,type,floor,status,shortName,companyName,delistedDate&size=4000&q=type:';
      const a = await this._get('/v4/stocks?' + f.slice(1) + 'STOCK'), b = await this._get('/v4/stocks?' + f.slice(1) + 'ETF');
      return PriceArchiveSource.parseList((a.data || []).concat(b.data || []));
    }
    // Giá ngày từ 2013 của vài mã → { MÃ: [{ time, open, high, low, close (điều chỉnh), volume, raw: đóng cửa chưa điều chỉnh }] }; thiếu dòng thì báo lỗi.
    async rows(list) {
      const size = list.length * 4500;
      const j = await this._get('/v4/stock_prices?sort=date:asc&size=' + size + '&fields=code,date,adOpen,adHigh,adLow,adClose,close,nmVolume&q=code:' + list.join(',') + '~date:gte:2000-01-01');
      if (!j || !Array.isArray(j.data) || (j.totalElements || 0) > j.data.length) { const e = new Error('Trả thiếu dòng'); e.kind = 'parse'; throw e; }
      return PriceArchiveSource.parseRows(j.data);
    }
    index(symbol) { return this.vnd.getHistoryRange(symbol, 0, Date.now() / 1000 + 86400); }
    old(symbol, to) { return this.deep.getDaily(symbol, to); }

    static parseList(rows) {
      const by = {};
      rows.forEach(function (o) {
        const s = String((o && o.code) || '').trim().toUpperCase(), ex = String(o.floor || '').toUpperCase();
        if (!/^[A-Z0-9]{3,10}$/.test(s) || ['HOSE', 'HNX', 'UPCOM'].indexOf(ex) < 0 || (o.type === 'STOCK' && s.length !== 3)) return;
        const off = o.status === 'delisted' ? o.delistedDate || '?' : null, had = by[s];
        if (had && (!had.off || (off && off <= had.off))) return; // một mã có thể có dòng hủy (chuyển sàn) bên cạnh dòng đang giao dịch
        by[s] = { s: s, name: shortCompany(o), ex: ex, type: o.type, off: off };
      });
      return Object.keys(by).sort().map((s) => by[s]);
    }
    static parseRows(rows) {
      const by = {};
      rows.forEach(function (o) {
        const b = { time: Date.parse(o.date + 'T00:00:00Z') / 1000, open: +o.adOpen, high: +o.adHigh, low: +o.adLow, close: +o.adClose, volume: +o.nmVolume || 0, raw: +o.close || 0 };
        if (b.time > 0 && b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0) (by[o.code] = by[o.code] || []).push(b);
      });
      Object.keys(by).forEach(function (s) { by[s] = cleanBars(s, dedupe(by[s].sort((a, b) => a.time - b.time))); });
      return by;
    }
  }
  VST.PriceArchiveSource = PriceArchiveSource;

  // ---------- Tên công ty niêm yết (ô tìm mã, tiêu đề Tổng quan mã) ----------
  // API finfo VNDirect /v4/stocks (type STOCK, đang niêm yết; 1 lệnh ~1.500 mã, 2 tên miền) → { MÃ: tên ngắn }
  // (shortName, không có thì companyName bỏ "Công ty Cổ phần"). Lưu localStorage `vst.names.v1` = { at, map }, dùng 7 ngày;
  // lỗi mạng → giữ bản cũ (hoặc rỗng). VST.companyNames.get(mã) đọc đồng bộ; load() tải khi chưa có / đã cũ.
  const NAMES_KEY = 'vst.names.v1', NAMES_TTL = 7 * 86400000;
  function shortCompany(o) {
    const sn = String((o && o.shortName) || '').trim();
    if (sn) return sn;
    return String((o && o.companyName) || '').replace(/^\s*(Công ty|Tổng Công ty|Tập đoàn)\s+(Cổ phần|CP|TNHH)\s*/i, '').trim();
  }
  function parseCompanyNames(json) {
    const map = {};
    ((json && json.data) || []).forEach(function (o) {
      const code = String((o && o.code) || '').trim().toUpperCase(), name = shortCompany(o);
      if (/^[A-Z0-9]{3}$/.test(code) && name) map[code] = name.slice(0, 80);
    });
    return map;
  }
  const companyNames = (function () {
    let mem = null, pending = null;
    function stored() {
      if (mem) return mem;
      try { const o = JSON.parse(localStorage.getItem(NAMES_KEY)); if (o && o.map && typeof o.map === 'object') mem = o; } catch (e) { /* bỏ qua */ }
      return mem;
    }
    return {
      get: function (sym) { const o = stored(); return (o && o.map[String(sym || '').toUpperCase()]) || null; },
      all: function () { const o = stored(); return (o && o.map) || {}; },
      // Chữ gõ (không phải mã) → mã có tên công ty khớp: khớp đầu tên trước, rồi tên chứa cụm từ (không dấu, từ 3 ký tự).
      // allow: { MÃ: true } giới hạn mã được chọn (không truyền = mọi mã có tên). Không khớp → null.
      find: function (text, allow) {
        const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
        const q = fold(text), names = this.all();
        if (q.length < 3) return null;
        let best = null, bestKey = null;
        Object.keys(names).forEach(function (s) {
          if (allow && !allow[s]) return;
          const n = fold(names[s]), at = n.indexOf(q);
          if (at < 0) return;
          // Hạng: khớp đầu tên < đầu một từ < giữa từ; cùng hạng thì tên ngắn hơn (khớp sát hơn), rồi A-Z.
          const key = [at === 0 ? 0 : n.indexOf(' ' + q) >= 0 ? 1 : 2, n.length, s];
          if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && s < bestKey[2])))) { best = s; bestKey = key; }
        });
        return best;
      },
      load: function () {
        const o = stored();
        if (o && Date.now() - o.at < NAMES_TTL && Object.keys(o.map).length > 500) return Promise.resolve(o.map);
        if (pending) return pending;
        const q = '?q=' + encodeURIComponent('type:STOCK~status:listed') + '&fields=code,shortName,companyName&size=3000';
        pending = (async function () {
          for (const base of ['https://api-finfo.vndirect.com.vn/v4/stocks', 'https://finfo-api.vndirect.com.vn/v4/stocks']) {
            try {
              const map = parseCompanyNames(await fetchJson(base + q));
              if (Object.keys(map).length > 500) {
                mem = { at: Date.now(), map: map };
                try { localStorage.setItem(NAMES_KEY, JSON.stringify(mem)); } catch (e) { /* đầy bộ nhớ: chỉ giữ trong phiên */ }
                return map;
              }
            } catch (e) { /* thử tên miền sau */ }
          }
          return (o && o.map) || {};
        })();
        pending.finally(function () { pending = null; });
        return pending;
      },
    };
  })();
  VST.companyNames = companyNames;

  // Quý mới nhất VNDirect đã có báo cáo của một mã: 'Q3/2026' (null nếu không có). Một lệnh nhỏ, nhớ 6 giờ. Dùng cho tab Ý kiến Jarvis (js/jarvis-view.js).
  const quarterMem = {};
  VST.latestQuarter = function (symbol) {
    const m = quarterMem[symbol];
    if (m && Date.now() - m.at < 6 * 3600000) return m.p;
    const p = (async function () {
      let err;
      for (const base of ['https://api-finfo.vndirect.com.vn/v4/financial_statements', 'https://finfo-api.vndirect.com.vn/v4/financial_statements']) {
        try {
          const j = await fetchJson(base + '?q=' + encodeURIComponent('code:' + symbol + '~reportType:QUARTER') + '&sort=fiscalDate&size=1&fields=code,fiscalDate'), d = j && j.data && j.data[0] && String(j.data[0].fiscalDate || '').slice(0, 10);
          return /^\d{4}-\d\d-\d\d$/.test(d) ? 'Q' + Math.ceil(+d.slice(5, 7) / 3) + '/' + d.slice(0, 4) : null;
        } catch (e) { err = e; }
      }
      throw err;
    })();
    quarterMem[symbol] = { at: Date.now(), p: p };
    p.catch(function () { delete quarterMem[symbol]; });
    return p;
  };
  VST.parseCompanyNames = parseCompanyNames;

  // Giao dịch khối ngoại theo ngày (một mã, hoặc cả thị trường).
  //   Nguồn chính: API finfo VNDirect /v4/foreigns (trình duyệt gọi được như stock_prices, ratios): bản ghi
  //   { code, floor, type, tradingDate, buyVol, sellVol, buyVal, sellVal, netVol, netVal, totalRoom, currentRoom }, giá trị theo đồng.
  //   Dự phòng: kho dữ liệu mở vnstock-js trên GitHub (index.json + YYYY/MM.json: { days: [{ date, rows: [[mã, sàn, KL mua, KL bán,
  //   GT mua, GT bán], …] }] }). Kho ghi số phiên D dưới ngày của phiên sau (so với VNDirect 11–12/2026), bỏ sót phiên và có lúc
  //   chép trùng → chỉ dùng khi VNDirect lỗi, hoặc để lấp phiên VNDirect toàn 0 sau khi dời đúng ngày (fillFromStore).
  // getHistory(symbol, sessions) → { source, rows: [{ time, buyVol, sellVol, buyVal, sellVal, netVol, net, src? }] }
  //   (cũ → mới, tối đa `sessions` phiên). Mọi nguồn lỗi → DataError.
  // Dòng tổng cả sàn trong bảng foreigns của VNDirect (mọi mã, gồm cả quỹ ETF, chứng quyền; khớp lệnh + thỏa thuận), cùng cách tính với file FiinProX nên nối liền được
  // với lịch sử dài trên máy chủ (ForeignHistorySource). VNINDEX = cả sàn HOSE.
  const BOARD_TOTALS = { VNINDEX: 'HOSE', HNX: 'HNX', UPCOM: 'UPCOM' };
  const boardOf = (v) => { const s = String(v || '').toUpperCase(); return s === 'HSX' ? 'HOSE' : /^(HOSE|HNX|UPCOM)$/.test(s) ? s : null; };
  function addBoard(acc, board, buy, sell) { // số từng sàn (đồng) trong acc.ex = { HOSE: [mua, bán], … }
    if (!board) return;
    const e = acc.ex || (acc.ex = {}), p = e[board] || (e[board] = [0, 0]);
    p[0] += buy; p[1] += sell;
  }
  class ForeignSource {
    constructor(opts) {
      opts = opts || {};
      this.base = (opts.baseUrl || 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign').replace(/\/$/, '');
      // API finfo VNDirect (2 tên miền như FundamentalSource / MarketSnapshotSource, thử lần lượt).
      const vnd = opts.vndUrls || (opts.vndUrl ? [opts.vndUrl] : ['https://api-finfo.vndirect.com.vn/v4/foreigns']);
      this.vndUrls = vnd.slice();
      if (this.vndUrls.length === 1 && /api-finfo\.vndirect/.test(this.vndUrls[0])) this.vndUrls.push(this.vndUrls[0].replace('api-finfo.vndirect', 'finfo-api.vndirect'));
      this.vndUrl = this.vndUrls[0];
      this.calibSymbol = opts.calibSymbol || 'HPG'; // mã dùng để ghép ngày kho vnstock-js với VNDirect
      this.pageSize = opts.pageSize || 2000;   // số dòng một trang khi lấy cả thị trường theo ngày
      this.maxPages = opts.maxPages || 5;
      this.parallel = opts.parallel || 4;      // số ngày gọi cùng lúc
      this.storeKey = opts.storeKey === undefined ? 'vst.foreign.market.v3' : opts.storeKey; // tổng theo ngày đã xong (localStorage); v1 cộng nhầm dòng chỉ số, v2 chỉ có cổ phiếu và không tách sàn, bỏ
      this.storeDays = opts.storeDays || 60;
      this.ttlMs = opts.ttlMs || 3600000;
      this.retryMs = opts.retryMs == null ? 1500 : opts.retryMs;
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
      for (let turn = 0; turn < 2; turn++) {
        for (const base of this.vndUrls) {
          try { return await this._get(base + '?' + qs, keep); } catch (e) { lastErr = e; }
        }
        // Mở trang tải hàng trăm địa chỉ VNDirect cùng lúc nên có lúc bị từ chối: nghỉ một chút rồi thử lại 1 lần.
        if (!turn) await new Promise((r) => setTimeout(r, this.retryMs));
      }
      throw lastErr || new Error('network');
    }

    // Một bản ghi VNDirect { code, floor, type, tradingDate, buyVol, sellVol, buyVal, sellVal, netVol, netVal, … } (giá trị theo
    // đồng) → { code, date, buyVol, sellVol, buyVal, sellVal, netVol, net, zero } hoặc null.
    static parseVnd(o) {
      if (!o) return null;
      const num = (k) => (o[k] != null && o[k] !== '' && isFinite(+o[k]) ? +o[k] : null);
      const date = String(o.tradingDate || o.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      let buyVol = num('buyVol'), sellVol = num('sellVol'), buyVal = num('buyVal'), sellVal = num('sellVal');
      const netVol = num('netVol'), netVal = num('netVal');
      if (buyVal == null && sellVal == null && netVal == null && buyVol == null && sellVol == null && netVol == null) return null;
      buyVol = buyVol || 0; sellVol = sellVol || 0; buyVal = buyVal || 0; sellVal = sellVal || 0;
      const nv = num('buyVol') != null || num('sellVol') != null ? buyVol - sellVol : (netVol || 0);
      const n = num('buyVal') != null || num('sellVal') != null ? buyVal - sellVal : (netVal || 0);
      const out = { code: String(o.code || '').toUpperCase(), date: date, buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal,
        netVol: nv, net: n, zero: !buyVol && !sellVol && !buyVal && !sellVal && !nv && !n };
      // Room nước ngoài (số CP được phép sở hữu / còn được mua) nếu bản ghi có: hồ sơ doanh nghiệp tính tỷ lệ sở hữu nước ngoài.
      if (num('totalRoom') != null && num('currentRoom') != null) { out.totalRoom = num('totalRoom'); out.currentRoom = num('currentRoom'); }
      return out;
    }

    // Bản ghi foreigns của một cổ phiếu (không phải chỉ số, dòng tổng sàn, chứng chỉ quỹ, phái sinh…).
    static isStock(o) {
      if (!o) return false;
      return o.type ? String(o.type).toUpperCase() === 'STOCK' : /^[A-Z0-9]{3}$/i.test(String(o.code || ''));
    }

    // Ngày giao dịch hiện tại theo giờ VN và đã hết phiên chưa (15:00 đóng cửa, chờ thêm để VNDirect chốt số).
    static vnToday(now) {
      const t = new Date((now != null ? now : Date.now()) + 7 * 3600000);
      return { date: t.toISOString().slice(0, 10), closed: t.getUTCHours() * 60 + t.getUTCMinutes() >= 15 * 60 + 30 };
    }

    // Lịch sử khối ngoại một mã: VNDirect trước (ngày đúng phiên), lỗi / không có thì kho vnstock-js.
    async getHistory(symbol, sessions, now) {
      sessions = sessions || 10;
      symbol = String(symbol || '').trim().toUpperCase();
      try {
        const rows = await this._fromVndirect(symbol, sessions, now);
        if (rows.length) return { source: 'VNDirect', rows: rows };
      } catch (e) { /* thử kho */ }
      try {
        const rows = await this._fromGithub(symbol, sessions);
        if (rows.length) return { source: 'vnstock-js (GitHub)', rows: rows, backup: true };
      } catch (e) { /* hết nguồn */ }
      throw new DataError('Không lấy được dữ liệu khối ngoại của mã ' + symbol + '.', symbol);
    }

    // VNDirect theo mã (mới nhất trước) → cũ → mới, tối đa `sessions` phiên. Dòng toàn 0 (vd. 23/11/2026 khi cả thị trường
    // không có số) coi như thiếu; phiên hôm nay chưa đóng cửa bỏ qua để giá realtime SSI lo.
    async _fromVndirect(symbol, sessions, now) {
      const recs = await this._vndSymbol(symbol, sessions + 5);
      const today = ForeignSource.vnToday(now);
      const done = (d) => d < today.date || (d === today.date && today.closed);
      const out = {};
      recs.forEach(function (x) {
        if (!x.zero && done(x.date) && !out[x.date]) {
          out[x.date] = { time: dayTime(x.date), buyVol: x.buyVol, sellVol: x.sellVol, buyVal: x.buyVal, sellVal: x.sellVal, netVol: x.netVol, net: x.net };
          if (x.totalRoom != null) { out[x.date].totalRoom = x.totalRoom; out[x.date].currentRoom = x.currentRoom; }
        }
      });
      if (!Object.keys(out).length) return [];
      // Phiên VNDirect trả toàn 0 (vd. 23/11/2026) → thử lấy số kho vnstock-js đã dời về đúng phiên.
      const holes = recs.filter((x) => x.zero && done(x.date) && !out[x.date]).map((x) => x.date);
      if (holes.length) {
        try {
          const fill = ForeignSource.fillFromStore(await this._githubRaw(sessions + 10), symbol, recs, holes);
          Object.keys(fill).forEach(function (d) {
            const r = (fill[d].rows || []).find((x) => String(x[0]).toUpperCase() === symbol);
            const buyVol = +r[2] || 0, sellVol = +r[3] || 0, buyVal = +r[4] || 0, sellVal = +r[5] || 0;
            out[d] = { time: dayTime(d), buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal, netVol: buyVol - sellVol, net: buyVal - sellVal, src: 'store' };
          });
        } catch (e) { /* để trống */ }
      }
      return Object.keys(out).sort().map((d) => out[d]).slice(-sessions);
    }

    // VNDirect theo mã → bản ghi đã chuẩn hóa (parseVnd, kể cả dòng toàn 0), đúng mã.
    async _vndSymbol(symbol, size) {
      const json = await this._vnd('q=code:' + encodeURIComponent(symbol) + '&sort=tradingDate&size=' + size);
      return ((json && json.data) || []).map(ForeignSource.parseVnd).filter((x) => x && (!x.code || x.code === symbol));
    }

    // Lịch sử dài một mã từ VNDirect (có từ 30/08/2018, mã lên sàn sau thì từ ngày lên sàn), chỉ phiên đã xong:
    //   { rows: [{ time, date, buyVal, sellVal, buyVol, sellVol, netVol, net }] (phiên có giao dịch khối ngoại), days: [mọi ngày nguồn có ghi, kể cả ngày toàn 0], recs: [{ date, totalRoom, currentRoom }] cho getOwnership }.
    async getLong(symbol, now) {
      symbol = String(symbol || '').trim().toUpperCase();
      const today = ForeignSource.vnToday(now), seen = {};
      let json;
      try {
        json = await this._vnd('q=code:' + encodeURIComponent(symbol) + '&sort=tradingDate&size=6000&fields=code,type,tradingDate,buyVol,sellVol,buyVal,sellVal,totalRoom,currentRoom');
      } catch (e) { throw toDataError(e); }
      const recs = ((json && json.data) || []).filter((o) => !o.type || ForeignSource.isStock(o)).map(ForeignSource.parseVnd)
        .filter((x) => x && (!x.code || x.code === symbol) && (x.date < today.date || (x.date === today.date && today.closed)) && !seen[x.date] && (seen[x.date] = true))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      return {
        rows: recs.filter((x) => !x.zero).map((x) => ({ time: dayTime(x.date), date: x.date, buyVol: x.buyVol, sellVol: x.sellVol, buyVal: x.buyVal, sellVal: x.sellVal, netVol: x.netVol, net: x.net })),
        days: recs.map((x) => x.date), recs: recs.map((x) => ({ date: x.date, totalRoom: x.totalRoom, currentRoom: x.currentRoom })),
      };
    }

    // Tỷ lệ sở hữu nước ngoài từng phiên → [{ date, own, limit }] % cũ → mới (cách tính, các bẫy của nguồn: js/foreign-own.js). recs lấy từ getLong.
    // Số cổ phiếu từng thời kỳ = vốn hóa / giá đóng cửa chưa điều chỉnh của vài ngày trong mỗi đoạn room không đổi, hỏi gộp theo danh sách ngày.
    async getOwnership(symbol, recs) {
      const O = VST.foreignOwn, dates = O.samples(recs), shares = {}, cap = {}, px = {};
      if (!dates.length) return [];
      const ask = async (path, qs) => {
        let err = null;
        for (const base of this.vndUrls) { try { return ((await this._get(base.replace(/\/foreigns$/, path) + '?' + qs)) || {}).data || []; } catch (e) { err = e; } }
        throw toDataError(err || new Error('network'));
      };
      const jobs = [], code = 'q=code:' + encodeURIComponent(symbol);
      for (let i = 0; i < dates.length; i += 80) {
        const d = dates.slice(i, i + 80).join(',');
        jobs.push(ask('/ratios', code + '~ratioCode:MARKETCAP~reportDate:' + d + '&size=200&fields=reportDate,value').then((l) => l.forEach((o) => { cap[String(o.reportDate).slice(0, 10)] = +o.value; })));
        jobs.push(ask('/stock_prices', code + '~date:' + d + '&size=200&fields=date,close').then((l) => l.forEach((o) => { px[String(o.date).slice(0, 10)] = +o.close; })));
      }
      await Promise.all(jobs);
      dates.forEach((d) => { if (cap[d] > 0 && px[d] > 0) shares[d] = cap[d] / (px[d] * 1000); });
      return O.build(recs, shares);
    }

    // Kho vnstock-js thường ghi số của một phiên dưới ngày của phiên kế tiếp (vd. số 09/12 nằm ở ngày 10/12). Dùng mã
    // `symbol` để ghép: ngày kho có KL mua/bán trùng một ngày VNDirect → đúng ngày đó; ngày kho không khớp ngày nào → coi là
    // phiên giao dịch ngay trước nó (theo các ngày VNDirect có bản ghi). → { 'phiên cần lấp': ngày kho } cho các phiên trong holes.
    static fillFromStore(days, symbol, recs, holes) {
      const tdays = Array.from(new Set(recs.map((x) => x.date))).sort();
      const byVol = {};
      recs.forEach((x) => { if (!x.zero) byVol[x.buyVol + '|' + x.sellVol] = x.date; });
      const want = {};
      holes.forEach((d) => { want[d] = true; });
      const out = {};
      (days || []).forEach(function (day) {
        const r = (day.rows || []).find((x) => String(x[0]).toUpperCase() === symbol);
        if (!r || !(+r[2] || +r[3])) return;
        let d = byVol[(+r[2] || 0) + '|' + (+r[3] || 0)];
        if (!d) {
          const before = tdays.filter((t) => t < day.date);
          d = before.length ? before[before.length - 1] : null;
        }
        if (d && want[d] && !out[d]) out[d] = day;
      });
      return out;
    }

    // Mọi ngày của kho (tối đa 3 tháng gần nhất), cũ → mới, chưa bỏ ngày trùng.
    async _githubRaw(maxDays) {
      const index = await this._get(this.base + '/index.json');
      const months = ((index && index.months) || []).slice().sort();
      let days = [];
      for (let k = months.length - 1; k >= 0 && k >= months.length - 3 && days.length < maxDays; k--) {
        const isOld = k < months.length - 1; // tháng đã qua: file không đổi nữa
        const file = await this._get(this.base + '/' + months[k].replace('-', '/') + '.json', isOld);
        days = ((file && file.days) || []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ''))).concat(days);
      }
      return days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    }

    // Khối ngoại toàn thị trường (HOSE/HNX/UPCoM): VNDirect theo từng ngày, cộng mọi mã.
    // tradingDays (tùy chọn): ngày giao dịch 'YYYY-MM-DD' (nến VN-Index); không có thì coi thứ Hai–thứ Sáu là ngày giao dịch
    // (ngày nghỉ VNDirect trả rỗng → bỏ). Tổng của ngày đã xong lưu localStorage để lần sau không phải tải lại.
    // VNDirect lỗi mọi ngày → dùng kho vnstock-js.
    // → { source, rows: [{ time, buyVol, sellVol, buyVal, sellVal, netVol, net, symbols, ex: { HOSE|HNX|UPCOM: [mua, bán] } }] } cũ → mới, tối đa `sessions` phiên.
    // Lịch sử nhiều năm nằm ở máy chủ của web: ForeignHistorySource; hàm này lấp phiên máy chủ chưa kịp có và là đường dự phòng.
    async getMarket(sessions, tradingDays, now) {
      sessions = sessions || 20;
      let rows = [];
      try { rows = await this._marketVnd(sessions, tradingDays, now); } catch (e) { rows = []; }
      if (rows.length) return { source: 'VNDirect', rows: rows };
      try { rows = await this._marketRows(sessions); } catch (e) { rows = []; }
      if (!rows.length) throw new DataError('Không lấy được dữ liệu khối ngoại toàn thị trường.');
      return { source: 'vnstock-js (GitHub)', rows: rows, backup: true };
    }

    async _marketVnd(sessions, tradingDays, now) {
      const today = ForeignSource.vnToday(now);
      const end = today.closed ? today.date : prevDay(today.date);
      let want = tradingDays && tradingDays.length ? tradingDays.filter((d) => d <= end)
        : weekdays(addDays(end, -Math.ceil(sessions * 1.6) - 7), end);
      want = Array.from(new Set(want)).sort().slice(-sessions);
      const saved = this._loadStore();
      const out = {};
      let ok = 0, fail = 0;
      // 1) Dòng tổng từng sàn VNDirect tính sẵn (VNINDEX / HNX / UPCOM): một lệnh cho mọi phiên.
      let agg = {};
      const lack = want.filter((d) => !saved[d]);
      if (lack.length) {
        try { agg = await this._marketTotals(lack[0], lack.length); } catch (e) { agg = {}; }
      }
      // 2) Phiên chưa có dòng tổng: cộng từng cổ phiếu của ngày đó.
      const todo = want.filter((d) => {
        const r = saved[d] || agg[d];
        if (r) { if (!r.zero) out[d] = r; ok++; return false; }
        return true;
      });
      for (let i = 0; i < todo.length; i += this.parallel) {
        const part = todo.slice(i, i + this.parallel);
        const res = await Promise.all(part.map((d) => this._marketDay(d, d < today.date).then((r) => ({ d: d, r: r }), () => ({ d: d, err: true }))));
        res.forEach(function (x) {
          if (x.err) { fail++; return; }
          ok++;
          if (x.r) out[x.d] = x.r;
        });
      }
      if (!ok && fail) throw new Error('network');
      // Phiên VNDirect không có số (toàn 0 / rỗng nhưng là ngày giao dịch theo nến VN-Index) → số kho đã dời đúng phiên,
      // ghép ngày nhờ mã calibSymbol. Không lưu vào localStorage (nguồn khác).
      const holes = tradingDays && tradingDays.length ? want.filter((d) => !out[d] && !saved[d]) : [];
      const fromStore = {};
      if (holes.length && Object.keys(out).length) {
        try {
          const recs = await this._vndSymbol(this.calibSymbol, sessions + 10);
          const fill = ForeignSource.fillFromStore(await this._githubRaw(sessions + 10), this.calibSymbol, recs,
            holes.filter((d) => recs.some((x) => x.date === d))); // chỉ phiên VNDirect có ghi (toàn 0), bỏ ngày nghỉ
          Object.keys(fill).forEach(function (d) {
            const r = ForeignSource.sumDay(fill[d]);
            if (r) fromStore[d] = { buyVol: r.buyVol, sellVol: r.sellVol, buyVal: r.buyVal, sellVal: r.sellVal, symbols: r.symbols, ex: r.ex, src: 'store' };
          });
        } catch (e) { /* để trống */ }
      }
      // Lưu tổng các ngày đã xong (không lưu hôm nay: VNDirect có thể còn chốt lại).
      const keep = {};
      Object.keys(Object.assign({}, saved, out)).sort().slice(-this.storeDays).forEach(function (d) {
        const r = out[d] || saved[d];
        if (r && d < today.date) keep[d] = r;
      });
      this._saveStore(keep);
      const all = Object.assign({}, fromStore, out);
      return Object.keys(all).sort().map(function (d) {
        const r = all[d];
        const o = { time: dayTime(d), buyVol: r.buyVol, sellVol: r.sellVol, buyVal: r.buyVal, sellVal: r.sellVal,
          netVol: r.buyVol - r.sellVol, net: r.buyVal - r.sellVal, symbols: r.symbols };
        if (r.ex) o.ex = r.ex;
        if (r.src) o.src = r.src;
        return o;
      });
    }

    // Tổng khối ngoại từng sàn từ ngày `from` → { 'YYYY-MM-DD': { buyVol, sellVol, buyVal, sellVal, symbols: 0, ex } | { zero: true } }.
    // zero = VNDirect có ghi phiên nhưng sàn HOSE toàn 0 (nguồn chưa có số) → lấp bằng kho. Ngày thiếu hẳn dòng của HOSE thì bỏ.
    async _marketTotals(from, days) {
      const json = await this._vnd('q=code:' + Object.keys(BOARD_TOTALS).join(',') + '~tradingDate:gte:' + from + '&sort=tradingDate&size=' + Math.max(100, days * 3 + 10));
      const by = {};
      ((json && json.data) || []).forEach(function (o) {
        const x = ForeignSource.parseVnd(o);
        if (!x || !BOARD_TOTALS[x.code]) return;
        (by[x.date] = by[x.date] || {})[x.code] = x;
      });
      const out = {};
      Object.keys(by).forEach(function (d) {
        if (!by[d].VNINDEX) return;
        if (by[d].VNINDEX.zero) { out[d] = { zero: true }; return; }
        const acc = { buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, symbols: 0 };
        Object.keys(by[d]).forEach(function (c) {
          const x = by[d][c];
          acc.buyVol += x.buyVol; acc.sellVol += x.sellVol; acc.buyVal += x.buyVal; acc.sellVal += x.sellVal;
          if (!x.zero) addBoard(acc, BOARD_TOTALS[c], x.buyVal, x.sellVal);
        });
        out[d] = acc;
      });
      return out;
    }

    // Một ngày, mọi cổ phiếu (đọc hết các trang) → { buyVol, sellVol, buyVal, sellVal, symbols } hoặc null (ngày nghỉ / toàn 0).
    // Chỉ type STOCK: bảng foreigns còn có dòng chỉ số (VNINDEX, VN30…), dòng tổng sàn và phái sinh, cộng vào là đếm trùng hàng chục lần.
    async _marketDay(date, keep) {
      const acc = { buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, symbols: 0 };
      let pages = 1;
      for (let p = 1; p <= pages && p <= this.maxPages; p++) {
        const json = await this._vnd('q=type:STOCK~tradingDate:' + date + '&size=' + this.pageSize + '&page=' + p, keep);
        ((json && json.data) || []).forEach(function (o) {
          const x = ForeignSource.isStock(o) ? ForeignSource.parseVnd(o) : null;
          if (!x || x.date !== date || x.zero) return;
          acc.buyVol += x.buyVol; acc.sellVol += x.sellVol; acc.buyVal += x.buyVal; acc.sellVal += x.sellVal; acc.symbols++;
          addBoard(acc, boardOf(o.floor), x.buyVal, x.sellVal);
        });
        pages = Math.max(1, +(json && json.totalPages) || 1);
      }
      return acc.symbols ? acc : null;
    }

    // Khối ngoại từng mã của một phiên (bản đồ dòng tiền theo ngành): { mã → { buyVal, sellVal, net } } (đồng).
    // Ngày nghỉ / VNDirect chưa có số → {}. Ngày đã qua giữ trong bộ nhớ đệm của lớp.
    async getDaySymbols(date) {
      const today = ForeignSource.vnToday();
      const out = {};
      let pages = 1;
      for (let p = 1; p <= pages && p <= this.maxPages; p++) {
        const json = await this._vnd('q=type:STOCK~tradingDate:' + date + '&size=' + this.pageSize + '&page=' + p, date < today.date);
        ((json && json.data) || []).forEach(function (o) {
          const x = ForeignSource.isStock(o) ? ForeignSource.parseVnd(o) : null;
          if (!x || x.date !== date || x.zero || !x.code) return;
          out[x.code] = { buyVal: x.buyVal, sellVal: x.sellVal, net: x.net };
        });
        pages = Math.max(1, +(json && json.totalPages) || 1);
      }
      return out;
    }

    _loadStore() {
      try {
        if (!this.storeKey || typeof localStorage === 'undefined') return {};
        if (this.storeKey === 'vst.foreign.market.v3' && localStorage.removeItem) ['vst.foreign.market.v1', 'vst.foreign.market.v2'].forEach((k) => localStorage.removeItem(k));
        const o = JSON.parse(localStorage.getItem(this.storeKey) || '{}');
        return o && typeof o === 'object' ? o : {};
      } catch (e) { return {}; }
    }

    _saveStore(o) {
      try { if (this.storeKey && typeof localStorage !== 'undefined') localStorage.setItem(this.storeKey, JSON.stringify(o)); } catch (e) { /* bỏ qua */ }
    }

    // ---- Dự phòng: kho dữ liệu mở vnstock-js (ngày ghi thường lệch 1 phiên so với VNDirect, bỏ sót phiên, có lúc chép trùng) ----

    // Các ngày của kho (tối đa 3 tháng gần nhất), cũ → mới, đã bỏ ngày trùng (xem dupDays).
    async _githubDays(maxDays) {
      const days = await this._githubRaw(maxDays);
      const dup = ForeignSource.dupDays(days);
      return days.filter((d) => !dup[d.date]);
    }

    // Kho có lúc chép nguyên số một phiên sang phiên kế tiếp (vd. 24/11 và 25/11/2026 giống hệt mọi mã) → không biết
    // ngày nào đúng nên bỏ cả hai. days cũ → mới → { 'YYYY-MM-DD': true }.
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

    // Phiên thật của một ngày trong kho = ngày giao dịch liền trước ngày ghi (không có VNDirect để ghép theo khối lượng).
    static storeSession(date) {
      const MC = VST.marketClock;
      let d = date;
      for (let i = 0; i < 15; i++) {
        d = prevDay(d);
        const wd = new Date(d + 'T00:00:00Z').getUTCDay();
        if (wd === 0 || wd === 6) continue;
        if (MC && MC.isTradingDay && !MC.isTradingDay(dayTime(d) * 1000 + 3600000)) continue;
        return d;
      }
      return date;
    }

    async _fromGithub(symbol, sessions) {
      const days = (await this._githubDays(sessions)).slice(-sessions);
      const out = days.map(function (d) {
        const r = (d.rows || []).find((x) => String(x[0]).toUpperCase() === symbol);
        // Kho chỉ ghi mã có giao dịch khối ngoại → ngày có file mà không có mã = khối ngoại không mua bán (0).
        const time = dayTime(ForeignSource.storeSession(d.date));
        if (!r) return { time: time, buyVol: 0, sellVol: 0, buyVal: 0, sellVal: 0, netVol: 0, net: 0, none: true };
        const buyVol = +r[2] || 0, sellVol = +r[3] || 0, buyVal = +r[4] || 0, sellVal = +r[5] || 0;
        return { time: time, buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal, netVol: buyVol - sellVol, net: buyVal - sellVal };
      });
      // Mã chưa từng có trong kho (sai mã / không có khối ngoại) → coi như không có dữ liệu.
      return out.some((r) => !r.none) ? out : [];
    }

    async _marketRows(sessions) {
      return (await this._githubDays(sessions)).map(function (d) {
        const r = ForeignSource.sumDay(d);
        if (r) r.time = dayTime(ForeignSource.storeSession(d.date));
        return r;
      }).filter(Boolean).slice(-sessions);
    }

    // Cộng một ngày của kho ({ date, rows: [mã, sàn, KL mua, KL bán, GT mua, GT bán] }) thành 1 dòng; ngày không có dòng nào → null.
    static sumDay(day) {
      if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || '')) || !Array.isArray(day.rows) || !day.rows.length) return null;
      let buyVol = 0, sellVol = 0, buyVal = 0, sellVal = 0;
      const acc = {};
      day.rows.forEach(function (r) {
        buyVol += +r[2] || 0; sellVol += +r[3] || 0; buyVal += +r[4] || 0; sellVal += +r[5] || 0;
        addBoard(acc, boardOf(r[1]), +r[4] || 0, +r[5] || 0);
      });
      const out = { time: dayTime(day.date), buyVol: buyVol, sellVol: sellVol, buyVal: buyVal, sellVal: sellVal,
        netVol: buyVol - sellVol, net: buyVal - sellVal, symbols: day.rows.length };
      if (acc.ex) out.ex = acc.ex;
      return out;
    }
  }

  // Lịch sử khối ngoại nhiều năm theo sàn, do máy chủ của web giữ (bảng foreign_flow, mục 23 supabase/schema.sql): quá khứ từ file FiinProX của quản trị,
  // sau mỗi phiên máy chủ tự thêm số VNDirect dù không ai mở web. Trình duyệt giữ bản đã tải (IndexedDB) và mỗi lần chỉ xin các phiên mới hoặc vừa sửa.
  // load() → { rows: [[ngày, HOSE mua, bán, HNX mua, bán, UPCOM mua, bán, nguồn]] (triệu đồng, cũ → mới; đọc bằng VST.foreignFlow.decode), stale? }.
  //   Máy chủ lỗi mà có bản cũ thì trả bản cũ (stale: true); chưa có gì thì ném lỗi, thẻ quay về cách lấy 20 phiên của ForeignSource.
  class ForeignHistorySource {
    constructor(opts) {
      opts = opts || {};
      const sb = (VST.config && VST.config.supabase) || {};
      this.url = opts.url || (sb.url ? sb.url + '/rest/v1/rpc/foreign_history' : null);
      this.apikey = opts.apikey || sb.publishableKey || '';
      this.token = opts.token || defaultToken;
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = opts.key || 'foreign.hist.v1';
      this.fullMs = opts.fullMs || 7 * 86400000; // một tuần tải lại cả bản một lần, phòng khi máy chủ bỏ dòng cũ
    }

    async load(now) {
      now = now != null ? now : Date.now();
      let saved = null;
      try { saved = await this.kv.get(this.key); } catch (e) { saved = null; }
      if (!saved || !Array.isArray(saved.rows) || !saved.rows.length) saved = null;
      try {
        const token = this.url ? await this.token() : null;
        if (!token) throw new DataError('Chưa đăng nhập.');
        const part = saved && saved.at && now - saved.full < this.fullMs;
        // Lùi 10 phút so với lần trước: dòng ghi cùng lúc với lượt đọc trước không bị sót.
        const r = await fetchBody(this.url + (part ? '?p_after=' + encodeURIComponent(new Date(Date.parse(saved.at) - 600000).toISOString()) : ''), 'json',
          { Authorization: 'Bearer ' + token, apikey: this.apikey });
        if (!r || !Array.isArray(r.rows)) throw new DataError('Máy chủ trả về không đúng dạng.');
        if (!part && !r.rows.length) throw new DataError('Máy chủ chưa có lịch sử khối ngoại.');
        const next = part ? { at: r.at || saved.at, full: saved.full, rows: ForeignHistorySource.mix(saved.rows, r.rows) } : { at: r.at, full: now, rows: r.rows };
        if (r.rows.length || !part) this.kv.set(this.key, next);
        return { rows: next.rows };
      } catch (e) {
        if (saved) return { rows: saved.rows, stale: true };
        throw e;
      }
    }

    // Đè các phiên mới lên bản cũ theo ngày, cũ → mới (hàm thuần).
    static mix(old, fresh) {
      const by = {};
      (old || []).concat(fresh || []).forEach((r) => { if (r && r[0]) by[r[0]] = r; });
      return Object.keys(by).sort().map((k) => by[k]);
    }
  }

  function addDays(date, n) {
    const t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function prevDay(date) { return addDays(date, -1); }
  // Các ngày thứ Hai–thứ Sáu trong (from, to], 'YYYY-MM-DD'.
  function weekdays(from, to) {
    const out = [];
    for (let d = addDays(from, 1), i = 0; d <= to && i < 400; d = addDays(d, 1), i++) {
      const w = new Date(d + 'T00:00:00Z').getUTCDay();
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
      this.shared = opts.shared || sharedMap('__vstRatios'); // file ~400 KB: mọi trang trong khung dùng chung một lượt tải
      this.cache = {};    // mã → { at, data }
    }

    // { mã → dòng ratios.json } của mọi mã (thẻ tác động VN-Index lấy số cổ phiếu).
    async getAllRatios() {
      await this.getRatios('');
      return this.ratios;
    }

    async getRatios(symbol) {
      symbol = String(symbol || '').trim().toUpperCase();
      const kept = this.shared.get(this.ratiosUrl);
      if (kept && Date.now() - kept.at < 6 * 3600000) this.ratios = Promise.resolve(kept.map);
      else if (kept) { this.ratios = null; this.shared.delete(this.ratiosUrl); }
      if (!this.ratios) {
        this.ratios = fetchJson(this.ratiosUrl).then((json) => {
          const map = {};
          ((json && json.ratios) || []).forEach(function (r) { if (r && r.symbol) map[String(r.symbol).toUpperCase()] = r; });
          this.shared.set(this.ratiosUrl, { at: Date.now(), map: map });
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

    // P/E, P/B của nhiều mã (trung vị ngành cho bông tuyết bản miễn phí): mỗi nhóm 30 mã một lệnh VNDirect
    // (where=code:A,B,C), mã đã có trong bộ nhớ thì bỏ qua. → { mã → { pe, pb, date, source } } (mã không có số thì vắng mặt).
    async getValuations(symbols) {
      const out = {};
      const need = [];
      (symbols || []).forEach((s) => {
        s = String(s || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{3,10}$/.test(s)) return;
        const c = this.cache[s];
        if (c && Date.now() - c.at < this.ttlMs) out[s] = c.data; else need.push(s);
      });
      for (let i = 0; i < need.length; i += 30) {
        const group = need.slice(i, i + 30);
        for (const base of this.vndUrls) {
          try {
            const map = parseVndRatiosMulti(await fetchJson(base + '?filter=itemCode:51006,51012&where=code:' + group.join(',') +
              '&order=reportDate&size=' + group.length * 4));
            Object.keys(map).forEach((s) => {
              if (group.indexOf(s) < 0) return;
              map[s].source = 'VNDirect';
              this.cache[s] = { at: Date.now(), data: map[s] };
              out[s] = map[s];
            });
            break;
          } catch (e) { /* thử nguồn sau */ }
        }
      }
      return out;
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

  // Như parseVndRatios nhưng nhiều mã một lần (trường code của từng dòng) → { mã → { pe, pb, date } }.
  function parseVndRatiosMulti(json) {
    const by = {};
    ((json && json.data) || []).forEach(function (o) {
      const code = o && String(o.code || '').toUpperCase();
      if (!code) return;
      (by[code] = by[code] || []).push(o);
    });
    const out = {};
    Object.keys(by).forEach(function (code) {
      const r = parseVndRatios({ data: by[code] });
      if (r) out[code] = r;
    });
    return out;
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

  // ---------- Lịch sử định giá (thẻ Dải định giá kiểu Bloomberg, js/pe-bands-card.js) ----------
  // get(mã) → { symbol, quarterly: [{ year, quarter, eps, bvps }] | null (đồng mỗi cổ phiếu, EPS 4 quý gần nhất),
  //             daily: { pe: [{ date, v }], pb: [...] } | null (bội số theo ngày), sources: [tên nguồn] }.
  // Thử lần lượt:
  //   0. Máy chủ trung gian Supabase Edge Function `vst-val` (supabase/functions/vst-val, gọi hộ Vietcap IQ; cần đăng nhập, gửi
  //      access token + publishable key như vst-ticks; VST.config.valHistory). Cổ phiếu: bội số 4 quý gần nhất cuối mỗi quý từ ~2018
  //      → EPS, BVPS, SPS, CFPS mỗi cổ phiếu (theo số CP hiện tại, `parseVietcap`); VN-Index: P/E theo ngày từ 2009, P/B từ ~2016.
  // Các nguồn dự phòng sau (kiểm 24/12/2026 trên trình duyệt: VNDirect có P/E, P/B theo ngày từ 12/2017 cho cổ phiếu, rỗng với VNINDEX;
  // TCBS tcanalysis trả 404 "Service not found" — đã đóng API công khai):
  //   1. API finfo VNDirect /v4/ratios (lịch sử theo ngày của itemCode 51006 = P/E, 51012 = P/B, cùng hệ thống ratios/latest;
  //      2 tên miền, 2 kiểu tham số); VN-Index dùng mã VNINDEX. Bội số theo ngày → số liệu mỗi cổ phiếu = giá điều chỉnh / bội số,
  //      khớp với giá đã điều chỉnh của biểu đồ.
  //   2. Cổ phiếu: API công khai TCBS financialratio isAll=true (mọi quý: earningPerShare, bookValuePerShare; EPS các kỳ cũ
  //      có thể chưa điều chỉnh theo chia tách / cổ tức bằng cổ phiếu).
  //   3. TCBS evaluation/historical-chart (P/E, P/B theo ngày 5 năm của mã và của VN-Index: indexPe, indexPb) — VN-Index đọc qua
  //      mã đại diện `indexProxy`.
  // Không nguồn nào được → DataError. Kết quả giữ chung khung (sharedMap) ttlMs; lỗi giữ 10 phút để không gọi lại liên tục.
  class ValuationHistorySource {
    constructor(opts) {
      opts = opts || {};
      this.vndUrls = opts.vndUrls || ['https://api-finfo.vndirect.com.vn/v4/ratios', 'https://finfo-api.vndirect.com.vn/v4/ratios'];
      this.tcbsUrl = opts.tcbsUrl || 'https://apipubaws.tcbs.com.vn/tcanalysis/v1/';
      this.indexSymbol = opts.indexSymbol || 'VNINDEX';
      this.indexProxy = opts.indexProxy || 'VNM';
      this.ttlMs = opts.ttlMs || 6 * 3600000;
      this.mem = opts.cache || (typeof window !== 'undefined' ? sharedMap('__vstValHist') : new Map());
      const sb = (VST.config && VST.config.supabase) || {};
      const vc = (VST.config && VST.config.valHistory) || {};
      this.proxyUrl = opts.proxyUrl !== undefined ? opts.proxyUrl : vc.enabled === false ? null : (vc.url || (sb.url ? sb.url + '/functions/v1/vst-val' : null));
      this.apikey = opts.apikey || sb.publishableKey || '';
      this.token = opts.token || defaultToken;
    }

    get(symbol) {
      symbol = String(symbol || '').trim().toUpperCase();
      const hit = this.mem.get(symbol);
      if (hit && Date.now() - hit.at < (hit.failed ? 600000 : this.ttlMs)) return hit.p;
      const entry = { at: Date.now(), failed: false };
      entry.p = this.load(symbol).catch((e) => { entry.failed = true; throw e; });
      this.mem.set(symbol, entry);
      return entry.p;
    }

    async load(symbol) {
      const isIndex = symbol === this.indexSymbol;
      const out = { symbol: symbol, quarterly: null, daily: null, sources: [] };
      if (this.proxyUrl) {
        try {
          const token = await this.token();
          if (token) {
            const r = parseVietcapVal(await fetchBody(this.proxyUrl + '?symbol=' + encodeURIComponent(symbol), 'json',
              { Authorization: 'Bearer ' + token, apikey: this.apikey }));
            if (r) { out.quarterly = r.quarterly; out.daily = r.daily; out.sources.push('Vietcap'); return out; }
          }
        } catch (e) { /* thử nguồn sau */ }
      }
      const qs = [
        '?q=code:' + encodeURIComponent(symbol) + '~itemCode:51006,51012&sort=reportDate:asc&size=10000',
        '?filter=itemCode:51006,51012&where=code:' + encodeURIComponent(symbol) + '&order=reportDate&size=10000',
      ];
      outer: for (const base of this.vndUrls) {
        for (const q of qs) {
          try {
            const d = parseVndRatioHistory(await fetchJson(base + q));
            if (d) { out.daily = d; out.sources.push('VNDirect'); break outer; }
          } catch (e) { /* thử cách gọi sau */ }
        }
      }
      if (!out.daily && !isIndex) {
        try {
          const q = parseTcbsHistory(await fetchJson(this.tcbsUrl + 'finance/' + encodeURIComponent(symbol) + '/financialratio?yearly=0&isAll=true'));
          if (q.length >= 4) { out.quarterly = q; out.sources.push('TCBS'); }
        } catch (e) { /* thử nguồn sau */ }
      }
      if (!out.quarterly && !out.daily) {
        try {
          const sym = isIndex ? this.indexProxy : symbol;
          const d = parseTcbsEvaluation(await fetchJson(this.tcbsUrl + 'evaluation/' + encodeURIComponent(sym) + '/historical-chart?period=5&tWindow=D'), isIndex);
          if (d) { out.daily = d; out.sources.push('TCBS'); }
        } catch (e) { /* hết nguồn */ }
      }
      if (!out.quarterly && !out.daily) throw new DataError('Chưa lấy được lịch sử P/E, P/B của ' + (isIndex ? 'VN-Index' : 'mã ' + symbol) + '.', symbol);
      return out;
    }
  }

  // Phản hồi vst-val (hàm thuần):
  //   { quarterly: [[năm, quý, vốn hóa (đồng), số CP, P/E, P/B, P/S, P/CF]] } → { quarterly: [{ year, quarter, eps, bvps, sps, cfps }], daily: null }
  //     số liệu mỗi cổ phiếu (đồng) = vốn hóa / bội số / số CP của quý mới nhất (quy về số cổ phiếu hiện tại như giá đã điều chỉnh
  //     theo chia tách; tổng lợi nhuận, vốn chủ… không đổi khi chia tách). Bội số trống → null; cần ≥ 4 quý.
  //   { daily: { pe: [['YYYY-MM-DD', v]], pb } } → { quarterly: null, daily: { pe: [{ date, v }], pb } } (cần ≥ 20 ngày).
  //   Khác → null.
  function parseVietcapVal(json) {
    if (!json) return null;
    if (Array.isArray(json.quarterly)) {
      const rows = json.quarterly.filter((r) => Array.isArray(r) && +r[0] > 1990 && +r[1] >= 1 && +r[1] <= 4 && +r[2] > 0 && +r[3] > 0)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (rows.length < 4) return null;
      const shares = +rows[rows.length - 1][3];
      const per = (cap, m) => (m != null && m !== '' && isFinite(+m) && +m !== 0 ? cap / +m / shares : null);
      const quarterly = rows.map((r) => ({ year: +r[0], quarter: +r[1], eps: per(+r[2], r[4]), bvps: per(+r[2], r[5]), sps: per(+r[2], r[6]), cfps: per(+r[2], r[7]) }));
      return { quarterly: quarterly, daily: null };
    }
    const d = json.daily;
    if (d) {
      const list = (a) => (Array.isArray(a) ? a : []).filter((r) => Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(String(r[0])) && +r[1] > 0)
        .map((r) => ({ date: String(r[0]), v: +r[1] }));
      const out = { pe: list(d.pe), pb: list(d.pb) };
      if (out.pe.length >= 20 || out.pb.length >= 20) return { quarterly: null, daily: out };
    }
    return null;
  }

  // TCBS financialratio (mảng quý mới nhất trước, hoặc { data }) → [{ year, quarter, eps, bvps, pe, pb }] cũ → mới (hàm thuần).
  function parseTcbsHistory(json) {
    const list = Array.isArray(json) ? json : (json && json.data) || [];
    const n = (r, k) => (r[k] != null && r[k] !== '' && isFinite(+r[k]) ? +r[k] : null);
    const out = [];
    list.forEach(function (r) {
      if (!r || !(+r.year > 1990)) return;
      const q = r.quarter == null || r.quarter === '' || +r.quarter === 5 ? null : +r.quarter;
      const row = { year: +r.year, quarter: q, eps: n(r, 'earningPerShare'), bvps: n(r, 'bookValuePerShare'), pe: n(r, 'priceToEarning'), pb: n(r, 'priceToBook') };
      if (row.eps != null || row.bvps != null) out.push(row);
    });
    out.sort((a, b) => a.year - b.year || (a.quarter || 4) - (b.quarter || 4));
    return out;
  }

  // VNDirect /v4/ratios: { data: [{ itemCode | ratioCode | itemName, value, reportDate }] } → { pe: [{ date, v }], pb } | null
  // (mỗi chỉ tiêu cần ≥ 20 ngày; hàm thuần).
  function parseVndRatioHistory(json) {
    const by = { pe: {}, pb: {} };
    ((json && json.data) || []).forEach(function (o) {
      const v = Number(o && o.value);
      const date = o && String(o.reportDate || o.date || '').slice(0, 10);
      if (!isFinite(v) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const code = String(o.itemCode || ''), name = String(o.ratioCode || o.itemName || '');
      const k = code === '51006' || /^P\/?E$|PRICE_TO_EARNINGS/i.test(name) ? 'pe' : code === '51012' || /^P\/?B$|PRICE_TO_BOOK/i.test(name) ? 'pb' : null;
      if (k) by[k][date] = v;
    });
    const list = (m) => Object.keys(m).sort().map((d) => ({ date: d, v: m[d] }));
    const out = { pe: list(by.pe), pb: list(by.pb) };
    return out.pe.length >= 20 || out.pb.length >= 20 ? out : null;
  }

  // TCBS evaluation/historical-chart: { data: [{ pe, pb, indexPe, indexPb, from: 'YYYY-MM-DD' }] } → { pe, pb } | null (hàm thuần).
  function parseTcbsEvaluation(json, useIndex) {
    const list = (json && json.data) || (Array.isArray(json) ? json : []);
    const pe = [], pb = [];
    list.forEach(function (r) {
      const date = r && String(r.from || r.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const e = Number(useIndex ? r.indexPe : r.pe), b = Number(useIndex ? r.indexPb : r.pb);
      if (r[useIndex ? 'indexPe' : 'pe'] != null && isFinite(e)) pe.push({ date: date, v: e });
      if (r[useIndex ? 'indexPb' : 'pb'] != null && isFinite(b)) pb.push({ date: date, v: b });
    });
    const sort = (a) => a.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    return pe.length >= 20 || pb.length >= 20 ? { pe: sort(pe), pb: sort(pb) } : null;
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
      // ngày → { at, data, final } dùng chung mọi trang trong khung; ngày đã chốt giữ luôn, ngày đang giao dịch giữ ttlMs.
      this.cache = opts.cache || sharedMap('__vstSnapDays');
      this.pending = sharedMap('__vstSnapPending');
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.kvKey = 'snap.v2';   // { ngày: rows } các phiên đã chốt gần nhất: mở lại web không phải tải lại
      this.kvKeep = opts.kvKeep || 3;
      this.ttlMs = opts.ttlMs || 120000;
    }

    async getDay(date) {
      const c = this.cache.get(date);
      if (c && (c.final || Date.now() - c.at < this.ttlMs)) return c.data;
      try {
        return await shareOne(this.pending, date, () => this._loadDay(date));
      } catch (e) { throw toDataError(e); }
    }

    async _loadDay(date) {
      const settled = MarketSnapshotSource.settled(date, Date.now());
      if (settled) {
        let st = null;
        try { st = await this.kv.get(this.kvKey); } catch (e) { st = null; }
        const rows = st && st[date];
        if (rows && Object.keys(rows).length) {
          const data = { date: date, rows: rows };
          this.cache.set(date, { at: Date.now(), data: data, final: true });
          return data;
        }
      }
      // 3 sàn tải cùng lúc.
      let lastErr = null;
      const parts = await Promise.all(this.floors.map(async (floor) => {
        for (const base of this.urls) {
          try {
            return parseVndPrices(await fetchJson(base + '?sort=code&size=' + this.size + '&page=1&q=floor:' + floor + '~date:' + date), floor, date);
          } catch (e) { lastErr = e; }
        }
        return null;
      }));
      if (!parts.some(Boolean)) throw toDataError(lastErr || new Error('network'));
      const rows = mergeFloors(parts);
      // Sàn HNX hết cổ phiếu sau phiên 23/12/2026: trống là đúng, miễn máy chủ có trả lời.
      const X = VST.exchanges || null;
      const some = (x) => !!x && Object.keys(x).length > 0;
      let final = settled && parts.every((x, i) => some(x) || (!!x && !!X && this.floors[i] === 'HNX' && date > X.LAST_DAY));
      if (X && X.HALT.indexOf(date) >= 0 && some(rows)) {
        try { fillHalted(rows, (await this.getDay(X.LAST_DAY)).rows); } catch (e) { final = false; }
      }
      const data = { date: date, rows: rows };
      this.cache.set(date, { at: Date.now(), data: data, final: final });
      if (final) this._keep(date, rows);
      return data;
    }

    async _keep(date, rows) {
      try {
        const st = (await this.kv.get(this.kvKey)) || {};
        st[date] = rows;
        const days = Object.keys(st).sort().slice(-this.kvKeep);
        if (days.indexOf(date) < 0) return; // phiên cũ (tải để tính nhiều phiên): không giữ
        const out = {};
        days.forEach((d) => { out[d] = st[d]; });
        await this.kv.set(this.kvKey, out);
      } catch (e) { /* không lưu được thì lần sau tải lại */ }
    }

    // Phiên đã chốt số: ngày trước hôm nay (giờ VN) hoặc hôm nay sau 16:00.
    static settled(date, now) {
      const vn = new Date(now + 7 * 3600000);
      const today = vn.toISOString().slice(0, 10);
      return date < today || (date === today && vn.getUTCHours() >= 16);
    }
  }

  // Gộp giá các sàn. Một mã nằm ở hai sàn (nguồn đổi nhãn lệch ngày chuyển sàn) → giữ dòng có khớp lệnh, không đếm hai lần.
  function mergeFloors(parts) {
    const rows = {};
    parts.filter(Boolean).forEach(function (part) {
      Object.keys(part).forEach(function (s) {
        if (!rows[s] || (part[s].vol > 0 && !(rows[s].vol > 0))) rows[s] = part[s];
      });
    });
    return rows;
  }

  // Phiên 24, 25/12/2026: 299 mã HNX nghỉ để chuyển sàn. Mỗi mã một dòng giữ giá phiên 23/12, KL 0, halted: true (kèm GTGD / KL phiên
  // cuối ở lastValue / lastVol để xếp hạng thanh khoản) → sáng 28/12 phiên trước là 25/12 mà các mã này vẫn có giá tham chiếu.
  function fillHalted(rows, prev) {
    VST.exchanges.LIST.forEach(function (s) {
      const p = prev[s];
      if (!p || !(p.close > 0)) return;
      rows[s] = { symbol: s, exchange: 'hnx', ref: p.close, ceil: null, floor: null, open: null, high: null, low: null, close: p.close, adClose: p.adClose,
        vol: 0, value: 0, ptVol: p.ptVol == null ? null : 0, ptValue: p.ptVol == null ? null : 0, halted: true, lastValue: p.value, lastVol: p.vol };
    });
    return rows;
  }

  // { data: [{ code, floor, type, date, basicPrice, ceilingPrice, floorPrice, open, high, low, close, adClose, nmVolume, nmValue, ptVolume, ptValue }] }
  // → { mã → dòng } (hàm thuần). Chỉ lấy cổ phiếu (type STOCK, không có type cũng nhận). Giá trả theo nghìn đồng; nếu
  // trung vị giá đóng cửa > 1.000 thì nguồn đang trả theo đồng → tự chia 1.000.
  function parseVndPrices(json, floor, date) {
    const list = ((json && json.data) || []).filter((o) => o && o.code && (!o.type || String(o.type).toUpperCase() === 'STOCK'));
    const closes = list.map((o) => +o.close || +o.basicPrice).filter((v) => v > 0).sort((a, b) => a - b);
    const k = closes.length && closes[closes.length >> 1] > 1000 ? 1000 : 1;
    const n = (v) => (v != null && isFinite(+v) && +v > 0 ? +v / k : null);
    const out = {};
    list.forEach(function (o) {
      const ex = String(o.floor || floor || '').toLowerCase();
      const code = String(o.code).toUpperCase();
      const base = ex === 'hose' || ex === 'hsx' ? 'hose' : ex === 'hnx' ? 'hnx' : 'upcom';
      const day = /^\d{4}-\d{2}-\d{2}/.test(String(o.date || '')) ? String(o.date).slice(0, 10) : date;
      out[code] = {
        symbol: code,
        exchange: VST.exchanges && day ? VST.exchanges.of(code, base, day) : base, // sàn vào đúng ngày đó, không theo nhãn hiện tại của nguồn
        ref: n(o.basicPrice), ceil: n(o.ceilingPrice), floor: n(o.floorPrice),
        open: n(o.open), high: n(o.high), low: n(o.low), close: n(o.close), adClose: n(o.adClose),
        vol: +o.nmVolume || 0, value: valueDong(+o.nmValue, +o.nmVolume, n(o.close)),
        // Giao dịch thỏa thuận cả phiên (ptVolume / ptValue); nguồn không có trường này → null (khác 0 = không có lệnh).
        ptVol: o.ptVolume == null ? null : +o.ptVolume || 0,
        ptValue: o.ptVolume == null ? null : valueDong(+o.ptValue, +o.ptVolume, n(o.close)),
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

  // ---------- Dòng tiền theo ngành nhiều phiên (thẻ "Tiền vào / ra theo ngành" ở Tổng quan, hàm tính ở js/sector-flow.js) ----------
  // load(['YYYY-MM-DD'], onProgress) → [phiên gọn VST.sectorFlow.pack] cũ → mới: phiên đã lưu lấy từ IndexedDB (`vst-cache`/`kv`,
  // khóa `sflow.v1` = { ngày: phiên }, giữ `keep` phiên), phiên thiếu tải giá cả sàn (MarketSnapshotSource, 3 lệnh mỗi phiên).
  class SectorFlowSource {
    constructor(opts) {
      opts = opts || {};
      this.snap = opts.snap || new MarketSnapshotSource();
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = opts.key || 'sflow.v1';
      this.keep = opts.keep || 60;
      this.parallel = opts.parallel || 3;
    }
    async load(dates, onProgress) {
      let st = null;
      try { st = await this.kv.get(this.key); } catch (e) { st = null; }
      st = st && typeof st === 'object' ? st : {};
      const miss = dates.filter((d) => !st[d]).reverse(); // phiên mới trước
      let i = 0, done = dates.length - miss.length, lastErr = null, added = false;
      const work = async () => {
        while (i < miss.length) {
          const d = miss[i++];
          try {
            const rows = (await this.snap.getDay(d)).rows;
            const p = VST.sectorFlow.pack(d, rows);
            if (Object.keys(p.s).length >= 100) { st[d] = p; added = true; }
          } catch (e) { lastErr = e; }
          done++;
          if (onProgress) onProgress(done, dates.length);
        }
      };
      await Promise.all(Array.from({ length: Math.min(this.parallel, miss.length) }, work));
      const out = dates.filter((d) => st[d]).map((d) => st[d]);
      if (!out.length) throw toDataError(lastErr || new Error('network'));
      if (added) {
        const keys = Object.keys(st).sort();
        keys.slice(0, Math.max(0, keys.length - this.keep)).forEach((k) => { delete st[k]; });
        try { await this.kv.set(this.key, st); } catch (e) { /* không lưu được thì lần sau tải lại */ }
      }
      return out;
    }
  }

  // ---------- Vòng quay vốn hóa (thẻ ở trang Tổng quan, hàm tính ở js/turnover.js) ----------
  // API finfo VNDirect (2 tên miền, thử lần lượt):
  //   getSymbol(mã, from): stock_prices theo mã từ ngày from → [{ date, close, adClose, value }] cũ → mới
  //     (giá nghìn đồng, value = GTGD khớp lệnh theo đồng).
  //   getIndex(sàn, from): vnmarket_prices của chỉ số sàn (VNINDEX / HNX / UPCOM, thử tên khác nếu rỗng) →
  //     [{ date, close (điểm), raw (GTGD đơn vị gốc của nguồn: nmValue, không có thì accumulatedVal) }] cũ → mới.
  //   anchor(date, shares, adjusted): tổng GTGD + vốn hóa theo sàn của một phiên (giá cả sàn qua MarketSnapshotSource,
  //     dùng chung bộ nhớ đệm với thẻ Độ rộng nếu truyền snap); phiên đã qua lưu localStorage `vst.turnover.anchor.v1`.
  //   getMarket(rangeId, shares, now): GTGD + điểm chỉ số 3 sàn, đổi đơn vị GTGD về đồng bằng tổng GTGD phiên mốc gần nhất,
  //     mốc vốn hóa ở phiên gần nhất và mỗi năm lùi lại trong khung → { daily, latest: { date, rows }, anchors, missing }.
  // Phiên hôm nay chỉ tính sau 15:30 giờ VN (trước đó GTGD còn đang cộng dồn).
  class TurnoverSource {
    constructor(opts) {
      opts = opts || {};
      this.priceUrls = opts.priceUrls || ['https://api-finfo.vndirect.com.vn/v4/stock_prices', 'https://finfo-api.vndirect.com.vn/v4/stock_prices'];
      this.indexUrls = opts.indexUrls || ['https://api-finfo.vndirect.com.vn/v4/vnmarket_prices', 'https://finfo-api.vndirect.com.vn/v4/vnmarket_prices'];
      this.codes = opts.codes || { hose: ['VNINDEX'], hnx: ['HNX', 'HNXINDEX'], upcom: ['UPCOM', 'UPCOMINDEX'] };
      this.snap = opts.snap || new MarketSnapshotSource();
      this.storeKey = opts.storeKey === undefined ? 'vst.turnover.anchor.v1' : opts.storeKey;
      this.size = opts.size || 2000;
      this.maxPages = opts.maxPages || 4;
      this.ttlMs = opts.ttlMs || 3600000;
      this.cache = {}; // khóa → { at, from, data }
    }

    async _get(urls, qs) {
      let lastErr = null;
      for (const base of urls) {
        try { return await fetchJson(base + '?' + qs); } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error('network');
    }

    // Đọc hết các trang (tối đa maxPages) của truy vấn q → mảng bản ghi.
    async _all(urls, q) {
      let out = [], pages = 1;
      for (let p = 1; p <= pages && p <= this.maxPages; p++) {
        const json = await this._get(urls, 'sort=date&size=' + this.size + '&page=' + p + '&q=' + q);
        out = out.concat((json && json.data) || []);
        pages = Math.max(1, +(json && json.totalPages) || 1);
      }
      return out;
    }

    // Bộ nhớ đệm theo khóa: dùng lại nếu đã tải từ ngày ≤ from và chưa quá ttlMs.
    async _cached(key, from, load) {
      const c = this.cache[key];
      if (c && c.from <= from && Date.now() - c.at < this.ttlMs) return c.data.filter((r) => r.date >= from);
      const data = await load();
      this.cache[key] = { at: Date.now(), from: from, data: data };
      return data;
    }

    async getSymbol(symbol, from) {
      symbol = String(symbol || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{2,10}$/.test(symbol)) throw new DataError('Mã chứng khoán không hợp lệ: "' + symbol + '".', symbol);
      try {
        return await this._cached('s:' + symbol, from, async () =>
          TurnoverSource.parsePrices(await this._all(this.priceUrls, 'code:' + symbol + '~date:gte:' + from)));
      } catch (e) {
        throw toDataError(e, symbol);
      }
    }

    // Bản ghi stock_prices → [{ date, close, adClose, value }] cũ → mới (hàm thuần). Giá theo nghìn đồng (tự chia 1.000 nếu
    // nguồn trả theo đồng), value = GTGD khớp lệnh theo đồng (valueDong).
    static parsePrices(list) {
      list = (list || []).filter((o) => o && /^\d{4}-\d{2}-\d{2}/.test(String(o.date || '')));
      const closes = list.map((o) => +o.close).filter((v) => v > 0).sort((a, b) => a - b);
      const k = closes.length && closes[closes.length >> 1] > 1000 ? 1000 : 1;
      const n = (v) => (v != null && isFinite(+v) && +v > 0 ? +v / k : null);
      const seen = {};
      return list.map(function (o) {
        const close = n(o.close);
        return { date: String(o.date).slice(0, 10), close: close, adClose: n(o.adClose), value: valueDong(+o.nmValue, +o.nmVolume, close) };
      }).filter((r) => r.close && !seen[r.date] && (seen[r.date] = true))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    }

    async getIndex(exchange, from) {
      return this._cached('i:' + exchange, from, async () => {
        let lastErr = null;
        for (const code of this.codes[exchange] || []) {
          try {
            const rows = TurnoverSource.parseIndex(await this._all(this.indexUrls, 'code:' + code + '~date:gte:' + from));
            if (rows.length) return rows;
          } catch (e) { lastErr = e; }
        }
        if (lastErr) throw lastErr;
        return [];
      });
    }

    // Bản ghi vnmarket_prices → [{ date, close, raw }] cũ → mới (hàm thuần). raw = GTGD khớp lệnh (nmValue), không có thì
    // accumulatedVal / totalValue, đơn vị gốc của nguồn (đổi sang đồng ở getMarket).
    static parseIndex(list) {
      const seen = {};
      return (list || []).map(function (o) {
        if (!o) return null;
        const date = String(o.date || o.tradingDate || '').slice(0, 10);
        const raw = +o.nmValue > 0 ? +o.nmValue : +o.accumulatedVal > 0 ? +o.accumulatedVal : +o.totalValue > 0 ? +o.totalValue : 0;
        return /^\d{4}-\d{2}-\d{2}$/.test(date) && +o.close > 0 ? { date: date, close: +o.close, raw: raw } : null;
      }).filter((r) => r && !seen[r.date] && (seen[r.date] = true))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    }

    // Tổng theo sàn của một phiên. done = phiên đã chốt (lưu localStorage); needRows = cần cả danh sách mã (tỷ lệ theo ngành).
    // → { date, totals, rows? } hoặc null (ngày không có dữ liệu).
    async anchor(date, shares, adjusted, done, needRows) {
      const key = date + (adjusted ? ':a' : '');
      const saved = this._loadStore();
      if (saved[key] && !needRows) return { date: date, totals: saved[key] };
      const d = await this.snap.getDay(date);
      if (!Object.keys(d.rows).length) return null;
      const totals = VST.turnover.snapshotTotals(d.rows, shares, adjusted);
      if (done) { saved[key] = totals; this._saveStore(saved); }
      return { date: date, totals: totals, rows: d.rows };
    }

    async getMarket(rangeId, shares, now) {
      const T = VST.turnover;
      const rg = T.range(rangeId);
      const today = ForeignSource.vnToday(now);
      const from = T.addDays(today.date, -(rg.days + 40));
      const X = VST.exchanges || null;
      // HNX-Index ngừng tính sau 23/12/2026: khung chỉ gồm các phiên sau đó thì không hỏi (không phải nguồn lỗi).
      const exs = ['hose', 'hnx', 'upcom'].filter((e) => !(X && e === 'hnx' && from > X.LAST_DAY));
      const res = await Promise.all(exs.map((e) => this.getIndex(e, from).then((r) => r, () => [])));
      const series = {}, missing = [];
      exs.forEach((e, i) => {
        const rows = res[i].filter((r) => (r.date < today.date || today.closed) && !(X && e === 'hnx' && r.date > X.LAST_DAY));
        if (rows.length) series[e] = rows; else missing.push(e);
      });
      if (!series.hose) throw new DataError('Không lấy được giá trị giao dịch của các sàn.');
      // Phiên mốc gần nhất: phiên cuối có dữ liệu ở HOSE (đã chốt).
      const dates = series.hose.map((r) => r.date);
      const lastDate = dates[dates.length - 1];
      const latest = await this.anchor(lastDate, shares, false, true, true);
      if (!latest) throw new DataError('Chưa có giá cả sàn phiên ' + lastDate + ' để tính vốn hóa.');
      // Khung vắt qua ngày chuyển sàn: thêm mốc phiên 23/12 (HNX còn đủ mã, HOSE chưa có 299 mã) để đổi đơn vị GTGD HNX và chia vốn hóa.
      let mark = null;
      if (X && lastDate > X.LAST_DAY && from <= X.LAST_DAY) {
        try { mark = await this.anchor(X.LAST_DAY, shares, true, true); } catch (e) { mark = null; }
      }
      // Đổi GTGD chỉ số về đồng theo tổng GTGD các mã trong phiên mốc (không có thì đoán theo độ lớn).
      exs.forEach(function (e) {
        const s = series[e];
        if (!s) return;
        const last = e === 'hnx' && mark ? mark : latest;
        const ref = s.find((r) => r.date === last.date);
        const k = (ref && T.unitFactor(ref.raw, last.totals[e].value)) || T.guessFactor(s.map((r) => r.raw));
        s.forEach((r) => { r.value = r.raw * k; });
      });
      const anchors = [{ date: lastDate, caps: capsOf(latest.totals) }];
      if (mark) anchors.push({ date: mark.date, caps: capsOf(mark.totals) });
      // Mốc mỗi năm lùi lại trong khung (giá điều chỉnh × số cổ phiếu hiện tại) để vốn hóa quá khứ không lệch theo
      // cổ phiếu mới niêm yết / phát hành thêm (điểm chỉ số không phản ánh).
      const years = Math.floor(rg.days / 365);
      for (let y = 1; y <= years; y++) {
        const target = T.addDays(lastDate, -365 * y);
        const d = dates.find((x) => x >= target);
        if (!d || d === lastDate || anchors.some((a) => a.date === d)) continue;
        try {
          const a = await this.anchor(d, shares, true, true);
          if (a) anchors.push({ date: d, caps: capsOf(a.totals) });
        } catch (e) { /* thiếu mốc thì nội suy theo mốc còn lại */ }
      }
      return { daily: T.marketDaily(series, anchors), latest: { date: lastDate, rows: latest.rows || null }, anchors: anchors, missing: missing };
    }

    _loadStore() {
      try {
        if (!this.storeKey || typeof localStorage === 'undefined') return {};
        const o = JSON.parse(localStorage.getItem(this.storeKey) || '{}');
        return o && typeof o === 'object' ? o : {};
      } catch (e) { return {}; }
    }

    _saveStore(o) {
      try {
        if (!this.storeKey || typeof localStorage === 'undefined') return;
        const keys = Object.keys(o).sort();
        const keep = {};
        keys.slice(-40).forEach((k) => { keep[k] = o[k]; });
        localStorage.setItem(this.storeKey, JSON.stringify(keep));
      } catch (e) { /* bỏ qua */ }
    }
  }
  function capsOf(t) { return { hose: t.hose.cap, hnx: t.hnx.cap, upcom: t.upcom.cap }; }

  // ---------- % mã trên đường MA (thẻ ở trang Tổng quan, hàm tính ở js/ma-breadth.js) ----------
  // Kho giá đóng cửa ngày của mọi cổ phiếu 3 sàn theo lịch phiên VN-Index, lưu IndexedDB (`vst-cache` / kv `mabreadth.v1`):
  //   { v: 1, built: 'YYYY-MM-DD' (ngày tải toàn bộ), dates: [phiên đã chốt], syms: { mã: { ex, c: [giá | null] } }, miss: { mã: ngày } }.
  //   - Lần đầu / kho cũ hơn rebuildDays ngày / thiếu nhiều phiên: tải nến ngày từng mã (dchart VNDirect, batchSize song song).
  //   - Các lần sau: mỗi phiên mới chỉ 3 lệnh gọi giá cả sàn (MarketSnapshotSource). Mã HOSE/HNX có giá tham chiếu lệch giá
  //     đóng cửa phiên trước > refDiff (chia cổ tức, tách cổ phiếu…) và mã mới niêm yết được tải lại nến riêng. UPCoM tham chiếu
  //     là giá bình quân nên không dò được → dựa vào lần tải toàn bộ mỗi tuần.
  // load(symbols [{ symbol, exchange }], { now, onProgress(xong, tổng) }) → { dates, syms, pending, built, rebuilt }
  //   pending = phiên chưa có giá cuối ngày (đang giao dịch, hoặc VNDirect chưa cập nhật) → trang tính tạm bằng giá realtime.
  class MaBreadthSource {
    constructor(opts) {
      opts = opts || {};
      this.hist = opts.hist || new VndirectSource({ batchSize: opts.batchSize || 10 });
      this.snap = opts.snap || new MarketSnapshotSource();
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = opts.key || 'mabreadth.v1';
      this.keep = opts.keep || 330;            // số phiên giữ: 200 cho MA200 + 120 phiên biểu đồ + dự phòng
      this.rebuildDays = opts.rebuildDays || 7;
      this.maxGap = opts.maxGap || 15;         // thiếu nhiều phiên hơn → tải lại toàn bộ
      this.refDiff = opts.refDiff || 0.015;
      this.busy = null;
    }

    load(symbols, opts) {
      if (!this.busy) this.busy = this._load(symbols || [], opts || {}).finally(() => { this.busy = null; });
      return this.busy;
    }

    async _load(symbols, opts) {
      const today = ForeignSource.vnToday(opts.now);
      const span = Math.ceil(this.keep * 1.5) + 30; // ngày lịch
      const to = Math.floor((opts.now != null ? opts.now : Date.now()) / 1000);
      const ix = await this.hist.getHistoryRange('VNINDEX', to - span * 86400, to);
      let cal = uniqSorted(ix.map((b) => dayKey(b.time)));
      let inProgress = null;
      if (cal.length && cal[cal.length - 1] === today.date && !today.closed) inProgress = cal.pop();
      if (!cal.length) throw new DataError('Không có lịch phiên giao dịch của VN-Index.');
      cal = cal.slice(-this.keep);

      let st = null;
      try { st = await this.kv.get(this.key); } catch (e) { st = null; }
      const lastDate = st && st.v === 1 && Array.isArray(st.dates) ? st.dates[st.dates.length - 1] : null;
      const at = lastDate ? cal.indexOf(lastDate) : -1;
      const fresh = st && at >= 0 && cal.length - 1 - at <= this.maxGap && daysBetween(st.built, today.date) < this.rebuildDays;
      if (!fresh) return this._full(symbols, cal, span, today, inProgress, opts.onProgress);

      let pending = null, changed = false;
      const refetch = {};
      for (const d of cal.slice(at + 1)) {
        let rows = null;
        try { rows = (await this.snap.getDay(d)).rows; } catch (e) { rows = null; }
        if (!rows || !Object.keys(rows).length) {
          // Chỉ phiên cuối được chờ (tính tạm); thiếu phiên giữa hoặc đang có phiên khác diễn ra → tải lại toàn bộ.
          if (d === cal[cal.length - 1] && !inProgress) { pending = d; break; }
          return this._full(symbols, cal, span, today, inProgress, opts.onProgress);
        }
        this._append(st, d, rows, refetch);
        changed = true;
      }
      // Mã cần có mà kho chưa có (danh sách mã mới hơn kho), trừ mã đã thử tải mà lỗi trong tuần này.
      st.miss = st.miss || {};
      symbols.forEach(function (o) {
        if (!st.syms[o.symbol] && !st.miss[o.symbol]) refetch[o.symbol] = o.exchange;
      });
      if (changed && st.dates.length > this.keep) {
        const cut = st.dates.length - this.keep;
        st.dates = st.dates.slice(cut);
        Object.keys(st.syms).forEach((s) => { st.syms[s].c = st.syms[s].c.slice(cut); });
      }
      const list = Object.keys(refetch);
      if (list.length) {
        const res = await this.hist.getHistoryBatch(list, { label: 'Ngày', resolution: 'D', days: span }, opts.onProgress);
        list.forEach((s) => {
          const r = res[s];
          const c = r && r.bars ? VST.maBreadth.align(st.dates, r.bars) : null;
          if (c && c.some((v) => v > 0)) {
            st.syms[s] = { ex: (st.syms[s] && st.syms[s].ex) || refetch[s], c: c };
            delete st.miss[s];
          } else if (!st.syms[s] && !(r && r.error && r.error.kind)) st.miss[s] = today.date; // lỗi mạng: lần sau thử lại
        });
        changed = true;
      }
      if (changed) await this._save(st);
      return { dates: st.dates, syms: st.syms, pending: inProgress || pending, built: st.built, rebuilt: false };
    }

    // Thêm một phiên từ giá cả sàn; ghi mã cần tải lại nến vào refetch (mã → sàn).
    _append(st, d, rows, refetch) {
      const n = st.dates.length;
      const self = this;
      Object.keys(st.syms).forEach(function (s) {
        const o = st.syms[s];
        const r = rows[s];
        let prev = null;
        for (let i = n - 1; i >= 0 && prev == null; i--) if (o.c[i] > 0) prev = o.c[i];
        if (r && r.exchange) o.ex = r.exchange;
        if (r && r.ref > 0 && prev > 0 && o.ex !== 'upcom' && Math.abs(r.ref / prev - 1) > self.refDiff) refetch[s] = o.ex;
        o.c.push(r && r.vol > 0 && r.close > 0 ? r.close : null);
      });
      Object.keys(rows).forEach(function (s) {
        if (!st.syms[s] && /^[A-Z0-9]{3}$/.test(s) && !(st.miss && st.miss[s])) refetch[s] = rows[s].exchange;
      });
      st.dates.push(d);
    }

    async _full(symbols, cal, span, today, inProgress, onProgress) {
      const list = symbols.map((o) => o.symbol);
      const res = await this.hist.getHistoryBatch(list, { label: 'Ngày', resolution: 'D', days: span }, onProgress);
      const st = { v: 1, built: today.date, dates: cal.slice(), syms: {}, miss: {} };
      let firstErr = null;
      symbols.forEach(function (o) {
        const r = res[o.symbol];
        const c = r && r.bars ? VST.maBreadth.align(cal, r.bars) : null;
        if (c && c.some((v) => v > 0)) st.syms[o.symbol] = { ex: o.exchange, c: c };
        else {
          if (!(r && r.error && r.error.kind)) st.miss[o.symbol] = today.date; // chỉ ghi mã không có dữ liệu, lỗi mạng thì lần sau thử lại
          if (r && r.error && !firstErr) firstErr = r.error;
        }
      });
      if (!Object.keys(st.syms).length) throw firstErr ? toDataError(firstErr) : new DataError('Không tải được giá các mã.');
      await this._save(st);
      return { dates: st.dates, syms: st.syms, pending: inProgress, built: st.built, rebuilt: true };
    }

    async _save(st) {
      try { await this.kv.set(this.key, st); } catch (e) { /* không lưu được thì lần sau tải lại */ }
    }
  }

  // 'YYYY-MM-DD' giờ VN của mốc Unix giây; nhớ sẵn theo ngày (gọi cho từng nến của ~1.500 mã: new Date + toISOString chậm gấp ~30 lần).
  const DAY_KEYS = {};
  function dayKey(t) { const d = Math.floor((t + 25200) / 86400); let s = DAY_KEYS[d]; if (s === undefined) s = DAY_KEYS[d] = new Date(d * 86400000).toISOString().slice(0, 10); return s; }
  function uniqSorted(a) { return a.filter((x, i) => a.indexOf(x) === i).sort(); }
  function daysBetween(a, b) {
    const x = Date.parse(a + 'T00:00:00Z'), y = Date.parse(b + 'T00:00:00Z');
    return isFinite(x) && isFinite(y) ? Math.round((y - x) / 86400000) : Infinity;
  }

  // Kho khóa – giá trị trên IndexedDB (dữ liệu lớn hơn localStorage cho phép). Không có IndexedDB (Node, chế độ riêng tư) →
  // giữ trong bộ nhớ trang.
  function kvStore(dbName, storeName) {
    const mem = {};
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (resolve, reject) {
        if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
        const r = indexedDB.open(dbName, 1);
        r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(storeName)) r.result.createObjectStore(storeName); };
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
      return dbp;
    }
    function req(mode, fn) {
      return open().then((db) => new Promise(function (resolve, reject) {
        const q = fn(db.transaction(storeName, mode).objectStore(storeName));
        q.onsuccess = function () { resolve(q.result); };
        q.onerror = function () { reject(q.error); };
      }));
    }
    return {
      get: function (k) { return req('readonly', (s) => s.get(k)).catch(() => mem[k]); },
      set: function (k, v) { mem[k] = v; return req('readwrite', (s) => s.put(v, k)).catch(() => {}); },
      // Đọc / ghi nhiều khóa trong một giao dịch (không giữ bản sao trong bộ nhớ). getMany → { khóa: giá trị } (khóa thiếu bỏ qua).
      getMany: function (keys) {
        return open().then((db) => new Promise(function (resolve) {
          const out = {};
          const tx = db.transaction(storeName, 'readonly');
          const st = tx.objectStore(storeName);
          keys.forEach(function (k) {
            const q = st.get(k);
            q.onsuccess = function () { if (q.result !== undefined) out[k] = q.result; };
          });
          tx.oncomplete = function () { resolve(out); };
          tx.onerror = tx.onabort = function () { resolve(out); };
        })).catch(() => ({}));
      },
      setMany: function (obj) {
        return open().then((db) => new Promise(function (resolve) {
          const tx = db.transaction(storeName, 'readwrite');
          const st = tx.objectStore(storeName);
          Object.keys(obj).forEach(function (k) { st.put(obj[k], k); });
          tx.oncomplete = tx.onerror = tx.onabort = function () { resolve(); };
        })).catch(() => {});
      },
    };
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

  // ---------- File FiinPro đã lưu của trang Xếp hạng cơ bản ----------
  // Supabase Storage bucket riêng tư `powerrank` (mục 12 supabase/schema.sql): admin đọc / ghi mọi thứ; tài khoản thường được bật
  // profiles.powerrank_data chỉ đọc được shared/* = bản xem đã xử lý (saveShared / loadShared), không đọc được 4 file gốc và manifest.
  // Giữ một bộ file: files/<thời điểm>-<số>.<đuôi> + manifest.json { v, savedAt, files: [{ name, path, size }] }
  // (tên file gốc nằm trong manifest vì khóa Storage không nhận chữ có dấu).
  const PR_MANIFEST = 'manifest.json';
  const PR_MAX_BYTES = 50 * 1024 * 1024;
  class PowerrankStore {
    constructor(opts) {
      opts = opts || {};
      this.client = opts.client || (VST.auth && VST.auth.client);
      this.bucket = opts.bucket || 'powerrank';
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
    }
    bucketApi() {
      if (!this.client || !this.client.storage) throw new DataError('Chưa kết nối được máy chủ lưu file.');
      return this.client.storage.from(this.bucket);
    }

    // → null (chưa có bản lưu) | { manifest, files: [File | { name, sheets }] }. onProgress(đã tải, tổng).
    // File đã đọc ở lần mở trước (keepSheets) trả luôn các trang tính `sheets` = [{ name, rows }], khỏi tải và đọc Excel lại
    // (đường dẫn trên máy chủ đổi mỗi lần nạp file nên không lẫn bản cũ). Vẫn phải đọc được manifest = còn quyền admin.
    async load(onProgress) {
      const api = this.bucketApi();
      const manifest = await this.loadManifest();
      if (!manifest) return null;
      const n = manifest.files.length;
      const kept = ((await this.kv.getMany([PR_SHEETS]))[PR_SHEETS] || {}).files || {};
      let done = 0;
      if (onProgress) onProgress(0, n);
      const files = await Promise.all(manifest.files.map(async function (e) {
        let f = null;
        if (Array.isArray(kept[e.path])) f = { name: e.name, sheets: kept[e.path] };
        else {
          const r = await api.download(e.path);
          if (r.error) throw storeError(r.error, 'đọc', e.name);
          f = new File([r.data], e.name);
        }
        if (onProgress) onProgress(++done, n);
        return f;
      }));
      return { manifest: manifest, files: files };
    }

    // Giữ các trang tính đã đọc trên máy này (IndexedDB) cho lần mở sau; chỉ giữ đúng bộ file của manifest.
    // sheets: { tên file: [{ name, rows }] }.
    keepSheets(manifest, sheets) {
      const files = {};
      ((manifest && manifest.files) || []).forEach(function (e) { if (sheets && sheets[e.name]) files[e.path] = sheets[e.name]; });
      const o = {};
      o[PR_SHEETS] = { files: files };
      return this.kv.setMany(o);
    }

    // Đăng xuất: xóa số liệu FiinPro đã giữ trên máy.
    static forget(kv) {
      const o = {};
      o[PR_SHEETS] = null;
      o[PR_SHARED] = null;
      return (kv || kvStore('vst-cache', 'kv')).setMany(o);
    }

    // → manifest bộ file đã lưu, hoặc null nếu chưa có (không tải file).
    async loadManifest() {
      const api = this.bucketApi();
      const ls = await api.list('', { limit: 100, search: PR_MANIFEST });
      if (ls.error) throw storeError(ls.error, 'đọc');
      if (!(ls.data || []).some(function (o) { return o.name === PR_MANIFEST; })) return null;
      const m = await api.download(PR_MANIFEST);
      if (m.error) throw storeError(m.error, 'đọc');
      const manifest = PowerrankStore.parseManifest(await m.data.text());
      return manifest && manifest.files.length ? manifest : null;
    }

    // Lưu bộ file `names` (thứ tự hiển thị): file có trong `fresh` (tên → File) được tải lên mới, file còn lại lấy lại
    // từ bản lưu `prev`; xong ghi manifest rồi xóa file cũ không còn dùng. → manifest mới. onProgress(đã lưu, tổng).
    async save(names, fresh, prev, onProgress) {
      const api = this.bucketApi();
      const plan = PowerrankStore.plan(prev, names, Object.keys(fresh || {}), Date.now());
      plan.uploads.forEach(function (u) {
        const f = fresh[u.name];
        if (f && f.size > PR_MAX_BYTES) throw new DataError('File ' + u.name + ' lớn hơn 50 MB, máy chủ không nhận.');
      });
      for (let i = 0; i < plan.uploads.length; i++) {
        if (onProgress) onProgress(i, plan.uploads.length);
        const u = plan.uploads[i];
        const f = fresh[u.name];
        const r = await api.upload(u.path, f, { upsert: true, contentType: f.type || 'application/octet-stream' });
        if (r.error) throw storeError(r.error, 'lưu', u.name);
        plan.manifest.files.forEach(function (e) { if (e.path === u.path) e.size = f.size || 0; });
      }
      const body = new Blob([JSON.stringify(plan.manifest)], { type: 'application/json' });
      const w = await api.upload(PR_MANIFEST, body, { upsert: true, contentType: 'application/json', cacheControl: '0' });
      if (w.error) throw storeError(w.error, 'lưu');
      if (plan.remove.length) await api.remove(plan.remove); // xóa lỗi thì chỉ còn file thừa, không ảnh hưởng bản lưu
      if (onProgress) onProgress(plan.uploads.length, plan.uploads.length);
      return plan.manifest;
    }

    // ---------- Bản xem chung cho tài khoản thường ----------
    // shared/<savedAt của bộ file>-v<số>.json.gz = { v, savedAt, kinds: { corp, bank } } (VST.powerrank.packCompanies), do trang của admin ghi.
    // Đường dẫn đổi theo bộ file nên máy người xem biết ngay bản đang giữ còn mới hay không.
    static sharedPath(savedAt) { return 'shared/' + (Number(savedAt) || 0) + '-v' + PR_SHARED_V + '.json.gz'; }

    // Hàm thuần: tên các file trong shared/ → đường dẫn bản mới nhất, hoặc null.
    static newestShared(names) {
      let best = null;
      (names || []).forEach(function (n) {
        const m = /^(\d+)-v(\d+)\.json\.gz$/.exec(n);
        if (m && (!best || Number(m[1]) > best.at || (Number(m[1]) === best.at && Number(m[2]) > best.v))) best = { at: Number(m[1]), v: Number(m[2]), path: 'shared/' + n };
      });
      return best;
    }

    // Admin: ghi bản xem của bộ file savedAt nếu chưa có, rồi xóa bản cũ. pack() → { corp, bank }, chỉ gọi khi cần ghi. → true nếu vừa ghi.
    async saveShared(savedAt, pack) {
      const api = this.bucketApi();
      const path = PowerrankStore.sharedPath(savedAt);
      const ls = await api.list('shared', { limit: 100 });
      if (ls.error) throw storeError(ls.error, 'đọc');
      const have = (ls.data || []).map(function (o) { return 'shared/' + o.name; });
      const fresh = have.indexOf(path) < 0;
      if (fresh) {
        const body = await gzip(JSON.stringify({ v: PR_SHARED_V, savedAt: savedAt, kinds: pack() }));
        const w = await api.upload(path, body, { upsert: true, contentType: 'application/gzip' });
        if (w.error) throw storeError(w.error, 'lưu');
      }
      const old = have.filter(function (p) { return p !== path && /\.json\.gz$/.test(p); });
      if (old.length) await api.remove(old);
      return fresh;
    }

    // Tài khoản thường: → { savedAt, kinds } hoặc null (chưa được bật, hoặc admin chưa có bản nào: máy chủ không cho thấy gì).
    // Luôn hỏi máy chủ trước; không thấy bản nào thì xóa luôn bản đang giữ trên máy, nên tắt quyền là lần mở sau hết xem được.
    async loadShared() {
      const api = this.bucketApi();
      const ls = await api.list('shared', { limit: 100 });
      if (ls.error) throw storeError(ls.error, 'đọc');
      const cur = PowerrankStore.newestShared((ls.data || []).map(function (o) { return o.name; }));
      if (!cur) { await PowerrankStore.forget(this.kv); return null; }
      const kept = (await this.kv.getMany([PR_SHARED]))[PR_SHARED];
      if (kept && kept.path === cur.path && kept.data) return kept.data;
      const r = await api.download(cur.path);
      if (r.error) throw storeError(r.error, 'đọc');
      let data = null;
      try { data = JSON.parse(await gunzip(r.data)); } catch (e) { /* báo ở dưới */ }
      if (!data || !data.kinds) throw new DataError('Không mở được số liệu có sẵn. Cập nhật trình duyệt lên bản mới rồi thử lại.');
      const o = {};
      o[PR_SHARED] = { path: cur.path, data: data };
      await this.kv.setMany(o);
      return data;
    }

    // Hàm thuần: kế hoạch lưu. prev = manifest cũ (hoặc null), names = tên file của bộ mới, uploadNames = tên có File mới.
    // → { manifest, uploads: [{ name, path }], remove: [đường dẫn cũ không còn dùng] }. Tên không có File mới và không có
    // trong bản cũ thì bỏ qua.
    static plan(prev, names, uploadNames, now) {
      const old = {};
      ((prev && prev.files) || []).forEach(function (e) { if (e && e.name && e.path) old[e.name] = e; });
      const up = {};
      (uploadNames || []).forEach(function (n) { up[n] = true; });
      const seen = {};
      const files = [];
      const uploads = [];
      (names || []).forEach(function (name) {
        if (!name || seen[name]) return;
        seen[name] = true;
        if (up[name]) {
          const m = /\.(xlsx|xls|csv)$/i.exec(name);
          const path = 'files/' + now + '-' + uploads.length + '.' + (m ? m[1].toLowerCase() : 'xlsx');
          uploads.push({ name: name, path: path });
          files.push({ name: name, path: path, size: 0 });
        } else if (old[name]) {
          files.push({ name: name, path: old[name].path, size: old[name].size || 0 });
        }
      });
      const used = {};
      files.forEach(function (e) { used[e.path] = true; });
      const remove = Object.keys(old).map(function (n) { return old[n].path; }).filter(function (p) { return !used[p]; });
      return { manifest: { v: 1, savedAt: now, files: files }, uploads: uploads, remove: remove };
    }

    // Bộ số liệu bông tuyết tính từ FiinPro (VST.snowflake.pack, có manifestAt = savedAt của bộ file đã dùng) — trang Xếp hạng
    // cơ bản của admin ghi; Đồ thị kỹ thuật và Tổng quan mã của admin đọc, thiếu hoặc cũ hơn bộ file thì tự dựng lại
    // (VST.snowflakeBuild.ensure, js/snowflake-build.js). Cùng bucket riêng tư, policy chỉ is_admin() (mục 12 supabase/schema.sql).
    async saveSnowflake(obj) {
      const api = this.bucketApi();
      const body = new Blob([JSON.stringify(obj)], { type: 'application/json' });
      const w = await api.upload(PR_SNOWFLAKE, body, { upsert: true, contentType: 'application/json', cacheControl: '0' });
      if (w.error) throw storeError(w.error, 'lưu');
    }
    // → object JSON đã lưu, hoặc null nếu chưa có.
    async loadSnowflake() {
      const api = this.bucketApi();
      const ls = await api.list('', { limit: 100, search: PR_SNOWFLAKE });
      if (ls.error) throw storeError(ls.error, 'đọc');
      if (!(ls.data || []).some(function (o) { return o.name === PR_SNOWFLAKE; })) return null;
      const r = await api.download(PR_SNOWFLAKE);
      if (r.error) throw storeError(r.error, 'đọc');
      try { return JSON.parse(await r.data.text()); } catch (e) { return null; }
    }

    // Hàm thuần: đọc manifest.json, sai định dạng → null.
    static parseManifest(text) {
      let j;
      try { j = JSON.parse(text); } catch (e) { return null; }
      if (!j || !Array.isArray(j.files)) return null;
      const files = j.files.filter(function (e) {
        return e && typeof e.name === 'string' && e.name && typeof e.path === 'string' && /^files\/[\w.-]+$/.test(e.path);
      }).map(function (e) { return { name: e.name, path: e.path, size: Number(e.size) || 0 }; });
      return { v: 1, savedAt: Number(j.savedAt) || 0, files: files };
    }
  }
  const PR_SNOWFLAKE = 'snowflake.json';
  const PR_SHEETS = 'pr.sheets.v1';
  const PR_SHARED = 'pr.shared.v1';
  const PR_SHARED_V = 1; // đổi cách đọc file / cách gói thì tăng: admin mở trang là ghi lại bản mới

  // Nén gzip trong trình duyệt; máy không có CompressionStream thì để nguyên chữ. gunzip nhận cả hai.
  async function gzip(text) {
    const b = new Blob([text]);
    return typeof CompressionStream === 'undefined' ? b : new Response(b.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  async function gunzip(blob) {
    const h = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    return h[0] === 0x1f && h[1] === 0x8b ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : blob.text();
  }

  // Bông tuyết bản FiinPro cho admin: đọc snowflake.json một lần, giữ chung mọi trang trong khung (sharedMap) `ttlMs`.
  // get(force) → Promise<object JSON | null>. Lỗi → null (trang dùng bản miễn phí).
  class SnowflakeSource {
    constructor(opts) {
      opts = opts || {};
      this.store = opts.store || null;
      this.ttlMs = opts.ttlMs || 10 * 60000;
      this.mem = typeof window !== 'undefined' ? sharedMap('__vstSnowflake') : new Map();
    }
    get(force) {
      const hit = this.mem.get('fiin');
      if (hit && !force && Date.now() - hit.at < this.ttlMs) return hit.p;
      const store = this.store || new PowerrankStore();
      const p = store.loadSnowflake().catch(function () { return null; });
      this.mem.set('fiin', { at: Date.now(), p: p });
      return p;
    }
    // Trang Xếp hạng cơ bản vừa lưu bản mới → các trang khác đọc lại ngay.
    put(obj) {
      const p = Promise.resolve(obj);
      this.mem.set('fiin', { at: Date.now(), p: p });
      this.mem.set('ensured', { at: Date.now(), done: true, listeners: [], p: p }); // lượt kiểm tra của snowflake-build.js
    }
  }

  function storeError(err, verb, name) {
    const msg = String((err && err.message) || '');
    const what = name ? 'file ' + name : 'bản lưu';
    if (/row-level security|unauthorized|not authorized|403/i.test(msg)) return new DataError('Tài khoản không có quyền ' + verb + ' ' + what + ' trên máy chủ.');
    if (/exceeded|too large|413|payload/i.test(msg)) return new DataError('File ' + (name || '') + ' quá lớn, máy chủ không nhận.');
    if (/fetch|network|failed to/i.test(msg)) return new DataError('Mất kết nối khi ' + verb + ' ' + what + '. Kiểm tra mạng rồi thử lại.');
    return new DataError('Không ' + verb + ' được ' + what + ' trên máy chủ.');
  }

  // ---------- Vĩ mô thế giới (trang Vĩ mô, macro.html) ----------
  // Đi qua edge function vst-macro trên Supabase (supabase/functions/vst-macro): proxy có bộ nhớ đệm, chỉ cho các nguồn công khai
  // miễn phí đã khai báo sẵn (lịch Forex Factory, FRED, BIS, IMF, World Bank, ECB/Frankfurter, Vietcombank, RSS báo). Gửi access token
  // phiên đăng nhập + publishable key như vst-ticks. Edge function lỗi → thử gọi thẳng nguồn (World Bank, IMF, Frankfurter cho phép
  // CORS) hoặc qua proxy công khai (VST.config.reader.proxies). Kết quả giữ trong bộ nhớ chung của khung và localStorage
  // (`vst.macro.cache.v2`, tối đa ~1,5 MB) theo thời hạn từng nguồn; nguồn lỗi mà còn bản cũ thì trả bản cũ (stale: true).
  // Kho dùng chung: bảng macro_store trên Supabase được lịch của máy chủ tự cập nhật (mục 11b supabase/schema.sql). pull() hỏi một lượt
  // (RPC macro_pull) xem dòng nào đổi so với bản trên máy, chỉ tải dòng đổi; còn hỏi được kho thì get() dùng luôn, không gọi từng nguồn.
  // new MacroSource({ cacheOnly: true }): chỉ đọc bản đã lưu trên máy, mới cũ gì cũng trả, không gọi mạng (vẽ ngay lúc mở trang).
  // get(src, params) → Promise<{ body (chuỗi), at (ms lúc tải), stale }>. Các hàm đọc (calendar, fred…) trả số liệu đã xử lý.
  const MACRO_TTL = { ff: 30 * 60000, fred: 3 * 3600000, bis: 12 * 3600000, imf: 12 * 3600000, wb: 12 * 3600000, vcb: 20 * 60000, ecb: 3 * 3600000, rss: 10 * 60000, pink: 12 * 3600000, usda: 12 * 3600000 };
  // Nguồn có mốc "from": mọi nơi dùng chung một bản bắt đầu từ 1/1 của (năm nay − số năm này), cần ngắn hơn thì cắt lúc đọc.
  // Phải trùng với SPAN trong supabase/functions/vst-macro/store.ts (kiểm thử so hai bên).
  const MACRO_SPAN = { fred: 12, bis: 12, ecb: 5 };
  const MACRO_ALIVE_MS = 40 * 60000; // kho không có dòng nào mới hơn mức này = lịch của máy chủ đang hỏng, quay về gọi từng nguồn
  class MacroSource {
    constructor(opts) {
      opts = opts || {};
      const sb = (VST.config && VST.config.supabase) || {};
      const mc = (VST.config && VST.config.macro) || {};
      this.url = opts.url !== undefined ? opts.url : mc.enabled === false ? null : (mc.url || (sb.url ? sb.url + '/functions/v1/vst-macro' : null));
      this.apikey = opts.apikey || sb.publishableKey || '';
      this.token = opts.token || defaultToken;
      this.proxies = opts.proxies || ((VST.config && VST.config.reader && VST.config.reader.proxies) || []).filter(function (p) { return p.type !== 'rss2json'; });
      this.storeKey = opts.storeKey === undefined ? 'vst.macro.cache.v2' : opts.storeKey;
      this.storeMax = opts.storeMax || 1500000;
      this.mem = opts.mem || (typeof window !== 'undefined' ? sharedMap('__vstMacroCache') : new Map()); // khóa → { at, p }
      this.shared = opts.shared || (typeof window !== 'undefined' ? sharedMap('__vstMacroStore') : new Map()); // 'local' → bản trên máy, 'pull' → lần hỏi kho gần nhất
      this.cacheOnly = !!opts.cacheOnly;
      this.client = opts.client || null; // thiếu thì lấy VST.auth.client lúc gọi
      this.edgeDownUntil = 0;
    }

    // Mốc bắt đầu của bản dùng chung (UTC).
    static spanFrom(src, now) {
      const y = new Date(now == null ? Date.now() : now).getUTCFullYear() - (MACRO_SPAN[src] || 0);
      return src === 'bis' ? y + '-01' : y + '-01-01';
    }

    // Lượt gọi → { key, params }: bỏ mốc from khỏi khóa khi bản dùng chung đủ dài, để sang ngày mới vẫn đúng một bản đã lưu.
    static plan(src, params, now) {
      const p = {};
      Object.keys(params || {}).forEach(function (k) { if (params[k] !== '' && params[k] != null) p[k] = String(params[k]); });
      const from = p.from;
      if (!MACRO_SPAN[src] || !from || from < MacroSource.spanFrom(src, now)) return { key: MacroSource.key(src, p), params: p };
      delete p.from;
      const key = MacroSource.key(src, p);
      p.from = MacroSource.spanFrom(src, now);
      return { key: key, params: p };
    }

    static key(src, params) {
      const p = params || {};
      return src + '?' + Object.keys(p).sort().map(function (k) { return k + '=' + p[k]; }).join('&');
    }

    // Địa chỉ gọi thẳng nguồn (không qua edge function); cors = trình duyệt đọc được không cần proxy.
    static direct(src, p) {
      switch (src) {
        case 'ff': return { url: 'https://nfs.faireconomy.media/ff_calendar_thisweek.json', cors: false };
        case 'fred': return { url: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + encodeURIComponent(p.id) + (p.from ? '&cosd=' + p.from : ''), cors: false };
        case 'bis': return { url: 'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.' + String(p.areas).replace(/ /g, '+') + '?format=csv' + (p.from ? '&startPeriod=' + p.from : ''), cors: false };
        case 'imf': return { url: 'https://www.imf.org/external/datamapper/api/v1/' + encodeURIComponent(p.ind) + '/' + String(p.c).split(',').join('/'), cors: true };
        case 'wb': return { url: 'https://api.worldbank.org/v2/country/' + p.c + '/indicator/' + encodeURIComponent(p.ind) + '?format=json&per_page=2000&mrv=' + (p.n || 15), cors: true };
        case 'vcb': return { url: 'https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx', cors: false };
        case 'ecb': return { url: 'https://api.frankfurter.dev/v1/' + (p.from ? p.from + '..' : 'latest') + '?base=USD&symbols=EUR,JPY,GBP,CAD,SEK,CHF', cors: true };
        case 'usda': return { url: 'https://agtransport.usda.gov/resource/ehs5-yac3.json?$select=date,gulf_to_japan,pnw_to_japan&$order=date&$limit=1000', cors: true };
        case 'rss': return { url: p.u, cors: false };
        default: return null;
      }
    }

    get(src, params, force) {
      const pl = MacroSource.plan(src, params);
      const key = pl.key;
      const ttl = MACRO_TTL[src] || 3600000;
      const stored = this._stored(key);
      if (this.cacheOnly) {
        return stored ? Promise.resolve({ body: stored.body, at: stored.at, stale: Date.now() - stored.at > 4 * ttl })
          : Promise.reject(new DataError('Chưa có bản lưu trên máy.'));
      }
      const hit = this.mem.get(key);
      if (hit && !force && Date.now() - hit.at < ttl && !(stored && stored.at > hit.at)) return hit.p;
      // Dòng của kho: máy chủ đang tự lấy theo lịch nên dùng luôn, kể cả khi nguồn đang lỗi và bản này đã cũ.
      if (stored && !force && (Date.now() - stored.at < ttl || (stored.ver && this.storeAlive()))) {
        const p0 = Promise.resolve({ body: stored.body, at: stored.at, stale: Date.now() - stored.at > 4 * ttl });
        this.mem.set(key, { at: stored.at, p: p0 });
        return p0;
      }
      const self = this;
      const p = this._load(src, pl.params).then(function (body) {
        const at = Date.now();
        self._store(key, body, at);
        return { body: body, at: at, stale: false };
      }, function (e) {
        const old = stored || self._stored(key);
        if (old) return { body: old.body, at: old.at, stale: true };
        throw toDataError(e);
      });
      p.catch(function () { if (self.mem.get(key) && self.mem.get(key).p === p) self.mem.delete(key); });
      this.mem.set(key, { at: Date.now(), p: p });
      return p;
    }

    // Hỏi kho dùng chung một lượt → mảng khóa vừa có nội dung mới ([] = không có gì mới), null nếu kho chưa dùng được
    // (chưa đăng nhập, không có quyền, chưa tạo bảng, mất mạng).
    async pull() {
      const c = this.client || (VST.auth && VST.auth.client);
      const last = this.shared.get('pull') || {};
      if (!c || typeof c.rpc !== 'function' || Date.now() < (last.downUntil || 0)) return null;
      const o = this._all();
      const have = {};
      Object.keys(o).forEach(function (k) { if (o[k].ver) have[k] = String(o[k].ver); });
      let r;
      try { r = await c.rpc('macro_pull', { p_have: have }); } catch (e) { r = { error: e }; }
      if (!r || r.error || !Array.isArray(r.data)) {
        const missing = r && r.error && /^(PGRST202|42883|42P01)$/.test(String(r.error.code || '')); // máy chủ chưa có hàm
        this.shared.set('pull', { at: 0, newest: 0, downUntil: missing ? Date.now() + 3600000 : 0 });
        return null;
      }
      return this._take(r.data);
    }

    // Nhận các dòng của macro_pull: [{ k: khóa, f: giờ nguồn trả lời, c: giờ nội dung đổi, e: đang lỗi, b: nội dung hoặc null }].
    _take(rows) {
      const o = this._all(), self = this, changed = [];
      let newest = 0, dirty = false;
      rows.forEach(function (x) {
        if (!x || typeof x.k !== 'string') return;
        newest = Math.max(newest, x.f || 0);
        const cur = o[x.k];
        if (x.b != null && !(cur && cur.at > x.f && cur.body !== x.b)) { // bản trên máy lấy thẳng từ nguồn sau lần lấy của kho thì giữ
          if (!cur || cur.body !== x.b) changed.push(x.k);
          o[x.k] = { at: x.f, ver: x.c, body: x.b };
          self.mem.delete(x.k);
          dirty = true;
        } else if (cur) {
          if (cur.ver !== x.c) dirty = true;
          cur.ver = x.c;
          if (x.f > cur.at) { cur.at = x.f; dirty = true; }
        }
      });
      this.shared.set('pull', { at: Date.now(), newest: newest, downUntil: 0 });
      if (dirty) this._save();
      return changed;
    }

    // Vừa hỏi được kho và lịch của máy chủ còn chạy.
    storeAlive() {
      const l = this.shared.get('pull');
      return !!l && Date.now() - l.at < 15 * 60000 && Date.now() - l.newest < MACRO_ALIVE_MS;
    }

    // Giờ lấy gần nhất của các nguồn (vd. ['ff'], ['imf', 'bis']) trong bản trên máy; 0 nếu chưa có.
    lastAt(srcs) {
      const o = this._all();
      return Object.keys(o).reduce(function (m, k) { return srcs.indexOf(k.split('?')[0]) >= 0 ? Math.max(m, o[k].at) : m; }, 0);
    }

    async _load(src, p) {
      const errs = [];
      if (this.url && Date.now() >= this.edgeDownUntil) {
        try {
          const token = await this.token();
          if (!token) { const e = new Error('http'); e.kind = 'http'; e.status = 401; throw e; }
          const qs = Object.keys(p).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(p[k]); }).join('&');
          return await fetchBody(this.url + '?src=' + src + (qs ? '&' + qs : ''), 'text', { Authorization: 'Bearer ' + token, apikey: this.apikey });
        } catch (e) {
          errs.push(e);
          // Chưa triển khai / bị chặn → thôi gọi edge function 10 phút, dùng đường dự phòng.
          if (e.kind === 'network' || (e.kind === 'http' && [401, 403, 404].indexOf(e.status) >= 0)) this.edgeDownUntil = Date.now() + 600000;
        }
      }
      const d = MacroSource.direct(src, p);
      if (d && (d.cors || nativeHttp())) { // trong app gọi thẳng được cả nguồn không bật CORS
        try { return await fetchText(d.url); } catch (e) { errs.push(e); }
      }
      if (d) {
        for (const px of this.proxies) {
          try {
            const t = await fetchText(px.url + encodeURIComponent(d.url));
            if (t && !/^\s*<!doctype html/i.test(t)) return t;
          } catch (e) { errs.push(e); }
        }
      }
      throw errs[0] || new Error('network');
    }

    // Bản trên máy: { khóa: { at, ver (changed_at của kho, 0 nếu lấy thẳng), body } }, đọc localStorage một lần rồi giữ chung các trang trong khung.
    _all() {
      let o = this.shared.get('local');
      if (o) return o;
      o = {};
      try {
        if (this.storeKey && typeof localStorage !== 'undefined') {
          const j = JSON.parse(localStorage.getItem(this.storeKey) || '{}') || {};
          Object.keys(j).forEach(function (k) { if (j[k] && typeof j[k].body === 'string' && j[k].at > 0) o[k] = j[k]; });
          localStorage.removeItem('vst.macro.cache.v1');
        }
      } catch (e) { o = {}; }
      this.shared.set('local', o);
      return o;
    }

    _stored(key) { return this._all()[key] || null; }

    _store(key, body, at) {
      const o = this._all();
      o[key] = { at: at, ver: (o[key] && o[key].ver) || 0, body: body };
      this._save();
    }

    // Ghi xuống localStorage, gom các lượt liền nhau thành một. Vượt giới hạn thì bỏ tin trước, rồi chuỗi lẻ ngoài kho, sau cùng mới tới số liệu.
    _save() {
      if (!this.storeKey || typeof localStorage === 'undefined') return;
      const self = this, shared = this.shared;
      if (Date.now() - (shared.get('saving') || 0) < 2000) return;
      const write = function () {
        shared.delete('saving');
        const o = self._all();
        const rank = function (k) { return /^rss\?/.test(k) ? 0 : o[k].ver ? 2 : 1; };
        const keys = Object.keys(o).filter(function (k) { return o[k].body.length <= self.storeMax / 3; })
          .sort(function (a, b) { return rank(a) - rank(b) || o[a].at - o[b].at; });
        let size = keys.reduce(function (n, k) { return n + o[k].body.length; }, 0);
        while (size > self.storeMax && keys.length > 1) size -= o[keys.shift()].body.length;
        const out = {};
        keys.forEach(function (k) { out[k] = o[k]; });
        try { localStorage.setItem(self.storeKey, JSON.stringify(out)); } catch (e) { /* đầy: bỏ qua */ }
      };
      if (typeof window === 'undefined' || !window.addEventListener) { write(); return; }
      shared.set('saving', Date.now());
      const once = function () { if (shared.get('saving')) write(); };
      window.addEventListener('pagehide', once, { once: true });
      setTimeout(function () { window.removeEventListener('pagehide', once); once(); }, 200);
    }

    async _json(src, params, force) {
      const r = await this.get(src, params, force);
      try { return { data: JSON.parse(r.body), at: r.at, stale: r.stale }; } catch (e) { throw new DataError('Dữ liệu nhận về không đúng định dạng.'); }
    }

    // Lịch kinh tế tuần này → { events, at, stale }.
    async calendar(force) {
      const r = await this._json('ff', { week: 'this' }, force);
      return { events: VST.macro.parseCalendar(r.data), at: r.at, stale: r.stale };
    }

    // Chuỗi FRED từ ngày from (YYYY-MM-DD) → [[ms, giá trị]].
    async fred(id, from) {
      const r = await this.get('fred', { id: id, from: from || '' });
      const s = VST.macro.parseFredCsv(r.body);
      if (!s.length) throw new DataError('Không đọc được chuỗi FRED ' + id + '.');
      const t0 = from ? Date.parse(from + 'T00:00:00Z') : NaN;
      return isFinite(t0) ? s.filter(function (p) { return p[0] >= t0; }) : s;
    }

    // Lãi suất điều hành BIS (tháng) → { 'US': [[ms, %]], … }.
    async bis(areas, from) {
      const all = VST.macro.BIS_AREAS; // luôn hỏi đủ các nước để cả web dùng chung một bản
      const ask = areas.every(function (a) { return all.indexOf(a) >= 0; }) ? all : areas;
      const r = await this.get('bis', { areas: ask.join(' '), from: from || '' });
      const o = VST.macro.parseBisCsv(r.body);
      const t0 = from ? Date.parse(from + '-01T00:00:00Z') : NaN;
      const out = {};
      areas.forEach(function (a) { if (o[a]) out[a] = isFinite(t0) ? o[a].filter(function (p) { return p[0] >= t0; }) : o[a]; });
      return out;
    }

    // IMF DataMapper (năm, có dự báo) → { USA: [[ms, giá trị]], … }.
    async imf(ind, codes) {
      const all = VST.macro.IMF_CODES;
      const ask = codes.every(function (c) { return all.indexOf(c) >= 0; }) ? all : codes;
      const r = await this._json('imf', { ind: ind, c: ask.join(',') });
      return VST.macro.parseImf(r.data, ind, codes);
    }

    // World Bank (năm) → { VNM: [[ms, giá trị]], … }.
    async wb(ind, codes, n) {
      const r = await this._json('wb', { ind: ind, c: codes.join(';'), n: n || 15 });
      return VST.macro.parseWb(r.data);
    }

    // Tỷ giá Vietcombank → { time, rates, at }.
    async vcb() {
      const r = await this.get('vcb', {});
      const v = VST.macro.parseVcb(r.body);
      if (!v.rates.USD) throw new DataError('Không đọc được tỷ giá Vietcombank.');
      v.at = r.at;
      return v;
    }

    // Tỷ giá tham chiếu ECB theo USD (Frankfurter) từ ngày from → JSON chuỗi thời gian.
    async ecb(from) {
      const j = (await this._json('ecb', { from: from || '' })).data;
      if (!from || !j || !j.rates) return j;
      const rates = {};
      Object.keys(j.rates).forEach(function (d) { if (d >= from) rates[d] = j.rates[d]; });
      return Object.assign({}, j, { rates: rates });
    }

    // Giá hàng hóa theo tháng của World Bank (Pink Sheet, máy chủ đọc file Excel) → { at, s: { mã: [[ms, giá]] } }.
    async pink() {
      const o = VST.commodity.parsePink((await this.get('pink', {})).body);
      if (!o) throw new DataError('Không đọc được bảng giá hàng hóa World Bank.');
      return o;
    }

    // Cước tàu chở ngũ cốc rời Mỹ → Nhật theo tháng (USDA) → { gulf_to_japan: [[ms, USD/tấn]], pnw_to_japan }.
    async usda() {
      const o = VST.commodity.parseUsda((await this.get('usda', {})).body);
      if (!o) throw new DataError('Không đọc được cước tàu hàng rời.');
      return o;
    }

    // Tin RSS → [{ title, link, summary, time }].
    async rss(url) {
      const r = await this.get('rss', { u: url });
      if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(r.body)) throw new DataError('Nguồn tin trả về không phải RSS.');
      return VST.reader.parseFeed(r.body);
    }
  }

  // ---------- Tiền mã hóa (trang Coin) ----------
  // Nguồn công khai, không khóa: CoinGecko (vốn hóa, xếp hạng, xu hướng; gói miễn phí ~10–30 lệnh/phút → giữ kết quả theo ttl),
  // alternative.me (chỉ số Sợ hãi & Tham lam), Binance spot data-api (giá realtime qua WebSocket), Binance USDⓈ-M (funding, OI).
  // Kết quả giữ trong bộ nhớ chung khung (sharedMap) + localStorage 'vst.crypto.cache.v1'; lỗi mà còn bản cũ thì trả bản cũ (stale: true).
  // Hàm đọc dữ liệu thuần ở VST.crypto (js/crypto.js).
  const CRYPTO_TTL = { markets: 110000, global: 110000, trending: 600000, fng: 1800000, funding: 60000, oi: 60000 };

  class CryptoSource {
    constructor(opts) {
      opts = opts || {};
      this.gecko = opts.gecko || 'https://api.coingecko.com/api/v3';
      this.fng = opts.fng || 'https://api.alternative.me/fng/';
      this.lore = opts.lore || 'https://api.coinlore.net/api'; // dự phòng khi CoinGecko từ chối
      this.spot = opts.spot || 'https://data-api.binance.vision/api/v3';
      this.futures = opts.futures || 'https://fapi.binance.com/fapi/v1';
      this.wsUrl = opts.wsUrl || 'wss://data-stream.binance.vision/ws/!miniTicker@arr';
      this.storeKey = opts.storeKey === undefined ? 'vst.crypto.cache.v1' : opts.storeKey;
      this.storeMax = opts.storeMax || 1200000;
      this.mem = typeof window !== 'undefined' ? sharedMap('__vstCryptoCache') : new Map(); // khóa → { at, p }
      this.geckoBlockUntil = 0; // CoinGecko trả 429 → thôi gọi một lúc, dùng bản cũ
    }

    // Gọi qua proxy CORS công khai của trang Đọc báo (VST.config.reader.proxies, bỏ rss2json); hết proxy thì ném lỗi gốc.
    async _viaProxy(url, err) {
      const list = ((VST.config && VST.config.reader && VST.config.reader.proxies) || []).filter(function (p) { return p.type !== 'rss2json'; });
      for (const px of list) {
        try {
          const t = await fetchText(px.url + encodeURIComponent(url));
          const j = JSON.parse(t);
          if (j && (Array.isArray(j) || typeof j === 'object') && !j.code) return j;
        } catch (e) { /* thử proxy sau */ }
      }
      throw err;
    }

    // Trả về { data, at, stale }. kind: khóa ttl; gecko: true nếu là CoinGecko (tôn trọng giới hạn lượt gọi).
    _get(key, url, kind, force, gecko) {
      const ttl = CRYPTO_TTL[kind] || 120000;
      const hit = this.mem.get(key);
      if (hit && !force && Date.now() - hit.at < ttl) return hit.p;
      const stored = this._stored(key);
      if (stored && !force && Date.now() - stored.at < ttl) {
        const p0 = Promise.resolve({ data: stored.data, at: stored.at, stale: false });
        this.mem.set(key, { at: stored.at, p: p0 });
        return p0;
      }
      const self = this;
      const load = async function () {
        if (gecko && Date.now() < self.geckoBlockUntil) {
          const e = new Error('http'); e.kind = 'http'; e.status = 429; throw e;
        }
        try {
          return await fetchJson(url);
        } catch (e) {
          if (e.kind === 'http' && e.status === 429) {
            if (gecko) self.geckoBlockUntil = Date.now() + 60000;
            throw e;
          }
          if (url.indexOf(self.futures) === 0) return self._viaProxy(url, e); // Binance Futures chặn trình duyệt → qua proxy công khai
          if (!e.retryable) throw e;
          await sleep(1200);
          return fetchJson(url);
        }
      };
      const p = load().then(function (data) {
        const at = Date.now();
        self._store(key, data, at);
        return { data: data, at: at, stale: false };
      }, function (e) {
        const old = stored || self._stored(key);
        if (old) return { data: old.data, at: old.at, stale: true };
        throw toDataError(e);
      });
      p.catch(function () { const h = self.mem.get(key); if (h && h.p === p) self.mem.delete(key); });
      this.mem.set(key, { at: Date.now(), p: p });
      return p;
    }

    _readStore() {
      try {
        if (!this.storeKey || typeof localStorage === 'undefined') return {};
        return JSON.parse(localStorage.getItem(this.storeKey) || '{}') || {};
      } catch (e) { return {}; }
    }

    _stored(key) { const o = this._readStore()[key]; return o && o.data !== undefined ? o : null; }

    _store(key, data, at) {
      if (!this.storeKey || typeof localStorage === 'undefined') return;
      let body;
      try { body = JSON.stringify(data); } catch (e) { return; }
      if (body.length > this.storeMax / 2) return;
      const o = this._readStore();
      o[key] = { at: at, data: data };
      const size = function (k) { try { return JSON.stringify(o[k]).length; } catch (e) { return 0; } };
      let keys = Object.keys(o).sort(function (a, b) { return o[a].at - o[b].at; });
      let total = keys.reduce(function (s, k) { return s + size(k); }, 0);
      while (total > this.storeMax && keys.length > 1) { total -= size(keys[0]); delete o[keys[0]]; keys = keys.slice(1); }
      try { localStorage.setItem(this.storeKey, JSON.stringify(o)); } catch (e) { /* đầy: bỏ qua */ }
    }

    // Top coin theo vốn hóa (USD) kèm đường giá 7 ngày → { rows, at, stale }.
    async markets(force, perPage) {
      const n = Math.min(250, perPage || 100);
      const url = this.gecko + '/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=' + n +
        '&page=1&sparkline=true&price_change_percentage=1h%2C24h%2C7d';
      let r = null, err = null;
      try { r = await this._get('markets:' + n, url, 'markets', force, true); } catch (e) { err = e; }
      // CoinGecko từ chối (gói miễn phí hay báo quá nhiều lượt gọi) và bản đã lưu không có hoặc quá 30 phút → CoinLore.
      if (!r || (r.stale && Date.now() - r.at > 1800000)) {
        try {
          const b = await this._get('lore:' + n, this.lore + '/tickers/?start=0&limit=' + Math.min(100, n), 'markets', force, false);
          const alt = VST.crypto.normalizeCoinlore(b.data);
          if (alt.length && !b.stale) return { rows: alt, at: b.at, stale: false, src: 'coinlore' };
        } catch (e) { /* dùng bản cũ hoặc báo lỗi CoinGecko */ }
      }
      if (!r) throw err;
      const rows = VST.crypto.normalizeMarkets(r.data);
      if (!rows.length) throw new DataError('Không đọc được danh sách coin.');
      return { rows: rows, at: r.at, stale: r.stale, src: 'coingecko' };
    }

    // Toàn thị trường (CoinGecko /global) → { cap, vol, capChg24h, btcDom, ethDom, coins, markets, at, stale }.
    async global(force) {
      let r = null, err = null;
      try { r = await this._get('global', this.gecko + '/global', 'global', force, true); } catch (e) { err = e; }
      let g = null;
      if (!r || (r.stale && Date.now() - r.at > 1800000)) {
        try {
          const b = await this._get('loreGlobal', this.lore + '/global/', 'global', force, false);
          g = VST.crypto.parseCoinloreGlobal(b.data);
          if (g) r = b;
        } catch (e) { /* dùng bản cũ hoặc báo lỗi CoinGecko */ }
      }
      if (!r) throw err;
      if (!g) g = VST.crypto.parseGlobal(r.data);
      if (!g) throw new DataError('Không đọc được số liệu toàn thị trường tiền mã hóa.');
      g.at = r.at; g.stale = r.stale;
      return g;
    }

    // Coin đang được tìm nhiều trên CoinGecko → { coins, at, stale }.
    async trending(force) {
      const r = await this._get('trending', this.gecko + '/search/trending', 'trending', force, true);
      return { coins: VST.crypto.parseTrending(r.data), at: r.at, stale: r.stale };
    }

    // Chỉ số Sợ hãi & Tham lam (alternative.me) → { list (mới nhất trước), at, stale }.
    async fearGreed(limit, force) {
      const n = limit || 30;
      const r = await this._get('fng:' + n, this.fng + '?limit=' + n + '&format=json', 'fng', force, false);
      const list = VST.crypto.parseFearGreed(r.data);
      if (!list.length) throw new DataError('Không đọc được chỉ số Sợ hãi & Tham lam.');
      return { list: list, at: r.at, stale: r.stale };
    }

    // Funding, giá đánh dấu của hợp đồng vĩnh cửu Binance USDⓈ-M → { map: { 'BTCUSDT': {...} }, at, stale }.
    // pairs (tùy chọn): chỉ giữ các cặp này. Trình duyệt có thể bị chặn (CORS) → ném DataError, trang tự ẩn khối.
    async funding(pairs, force) {
      const r = await this._get('funding', this.futures + '/premiumIndex', 'funding', force, false);
      const all = VST.crypto.parseFunding(r.data);
      const map = {};
      (pairs || Object.keys(all)).forEach(function (p) { if (all[p]) map[p] = all[p]; });
      if (!Object.keys(map).length) throw new DataError('Không đọc được dữ liệu phái sinh.');
      return { map: map, at: r.at, stale: r.stale };
    }

    // Khối lượng hợp đồng mở (OI, số coin) từng cặp → { 'BTCUSDT': { oi, time } } (cặp lỗi thì thiếu, không ném lỗi).
    async openInterest(pairs, force) {
      const self = this;
      const res = await Promise.allSettled((pairs || []).map(function (p) {
        return self._get('oi:' + p, self.futures + '/openInterest?symbol=' + encodeURIComponent(p), 'oi', force, false);
      }));
      const out = {};
      res.forEach(function (r) {
        if (r.status !== 'fulfilled') return;
        const v = VST.crypto.parseOpenInterest(r.value.data);
        if (v) out[v.symbol] = v;
      });
      return out;
    }

    // Giá realtime mọi cặp spot Binance (miniTicker, ~1 giây/lần, chỉ cặp vừa đổi). onTicks(mảng tin), onState('open'|'closed').
    // Tự nối lại (chờ 2 s → tối đa 60 s), ngắt khi tab ẩn, nối lại khi hiện. Trả về hàm dừng.
    stream(onTicks, onState) {
      if (typeof WebSocket === 'undefined') { if (onState) onState('closed'); return function () {}; }
      const url = this.wsUrl;
      let ws = null, timer = null, wait = 2000, stopped = false;
      const state = function (s) { if (onState) try { onState(s); } catch (e) { /* bỏ qua */ } };
      const connect = function () {
        clearTimeout(timer);
        if (stopped || (typeof document !== 'undefined' && document.hidden) || ws) return;
        try { ws = new WebSocket(url); } catch (e) { ws = null; schedule(); return; }
        ws.onopen = function () { wait = 2000; state('open'); };
        ws.onmessage = function (ev) {
          let data;
          try { data = JSON.parse(ev.data); } catch (e) { return; }
          if (data) onTicks(Array.isArray(data) ? data : [data]);
        };
        ws.onclose = function () { ws = null; state('closed'); schedule(); };
        ws.onerror = function () { try { ws && ws.close(); } catch (e) { /* bỏ qua */ } };
      };
      const schedule = function () {
        if (stopped || (typeof document !== 'undefined' && document.hidden)) return;
        clearTimeout(timer);
        timer = setTimeout(connect, wait);
        wait = Math.min(60000, wait * 2);
      };
      const close = function () {
        clearTimeout(timer);
        if (ws) { const w = ws; ws = null; w.onclose = null; try { w.close(); } catch (e) { /* bỏ qua */ } state('closed'); }
      };
      const onVis = function () { if (document.hidden) close(); else { wait = 2000; connect(); } };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
      connect();
      return function stop() {
        stopped = true;
        close();
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
      };
    }
  }

  VST.CryptoSource = CryptoSource;

  // ---------- Ngoại hối & vàng (trang Forex & Vàng) ----------
  // Nguồn công khai, không khóa: Coinbase (tỷ giá gần thời gian thực theo USD, có XAU), Frankfurter (tỷ giá tham chiếu ECB, lịch sử),
  // Binance spot data-api (PAXGUSDT đại diện XAU/USD: giá 24 giờ, nến ngày), PNJ (giá vàng trong nước; không bật CORS → thử qua proxy công khai).
  // Kết quả giữ trong bộ nhớ chung khung (sharedMap) + localStorage 'vst.forex.cache.v1'; lỗi mà còn bản cũ thì trả bản cũ (stale: true).
  // Hàm đọc dữ liệu thuần ở VST.forex (js/forex.js).
  const FX_TTL = { live: 50000, ecb: 3 * 3600000, gold: 50000, goldHist: 3 * 3600000, vnGold: 10 * 60000 };

  class FxSource {
    constructor(opts) {
      opts = opts || {};
      this.coinbase = opts.coinbase || 'https://api.coinbase.com/v2/exchange-rates?currency=USD';
      this.frankfurter = opts.frankfurter || 'https://api.frankfurter.dev/v1';
      this.spot = opts.spot || 'https://data-api.binance.vision/api/v3';
      this.pnj = opts.pnj || 'https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00';
      this.proxies = opts.proxies || ((VST.config && VST.config.reader && VST.config.reader.proxies) || []).filter(function (p) { return p.type !== 'rss2json'; });
      this.storeKey = opts.storeKey === undefined ? 'vst.forex.cache.v1' : opts.storeKey;
      this.storeMax = opts.storeMax || 1500000;
      this.mem = typeof window !== 'undefined' ? sharedMap('__vstFxCache') : new Map(); // khóa → { at, p }
    }

    // load(): Promise dữ liệu (đã đọc JSON). Trả về { data, at, stale }.
    _get(key, kind, load, force) {
      const ttl = FX_TTL[kind] || 120000;
      const hit = this.mem.get(key);
      if (hit && !force && Date.now() - hit.at < ttl) return hit.p;
      const stored = this._stored(key);
      if (stored && !force && Date.now() - stored.at < ttl) {
        const p0 = Promise.resolve({ data: stored.data, at: stored.at, stale: false });
        this.mem.set(key, { at: stored.at, p: p0 });
        return p0;
      }
      const self = this;
      const p = load().then(function (data) {
        const at = Date.now();
        self._store(key, data, at);
        return { data: data, at: at, stale: false };
      }, function (e) {
        const old = stored || self._stored(key);
        if (old) return { data: old.data, at: old.at, stale: true };
        throw toDataError(e);
      });
      p.catch(function () { const h = self.mem.get(key); if (h && h.p === p) self.mem.delete(key); });
      this.mem.set(key, { at: Date.now(), p: p });
      return p;
    }

    static async retry(url) {
      try { return await fetchJson(url); } catch (e) {
        if (!e.retryable) throw e;
        await sleep(1200);
        return fetchJson(url);
      }
    }

    _readStore() {
      try {
        if (!this.storeKey || typeof localStorage === 'undefined') return {};
        return JSON.parse(localStorage.getItem(this.storeKey) || '{}') || {};
      } catch (e) { return {}; }
    }

    _stored(key) { const o = this._readStore()[key]; return o && o.data !== undefined ? o : null; }

    _store(key, data, at) {
      if (!this.storeKey || typeof localStorage === 'undefined') return;
      let body;
      try { body = JSON.stringify(data); } catch (e) { return; }
      if (body.length > this.storeMax / 2) return;
      const o = this._readStore();
      o[key] = { at: at, data: data };
      const size = function (k) { try { return JSON.stringify(o[k]).length; } catch (e) { return 0; } };
      let keys = Object.keys(o).sort(function (a, b) { return o[a].at - o[b].at; });
      let total = keys.reduce(function (s, k) { return s + size(k); }, 0);
      while (total > this.storeMax && keys.length > 1) { total -= size(keys[0]); delete o[keys[0]]; keys = keys.slice(1); }
      try { localStorage.setItem(this.storeKey, JSON.stringify(o)); } catch (e) { /* đầy: bỏ qua */ }
    }

    // Tỷ giá gần thời gian thực theo USD → { rates (1 USD = r[CCY]; có XAU nếu nguồn có), at, src: 'coinbase' | 'ecb', stale }.
    // Coinbase lỗi → bản mới nhất của ECB (Frankfurter, cập nhật 1 lần/ngày).
    async live(force) {
      const self = this;
      try {
        const r = await this._get('live', 'live', function () { return FxSource.retry(self.coinbase); }, force);
        const rates = VST.forex.parseCoinbase(r.data);
        if (rates && rates.EUR > 0) return { rates: rates, at: r.at, src: 'coinbase', stale: r.stale };
      } catch (e) { /* thử ECB */ }
      const r2 = await this._get('latest', 'live', function () { return FxSource.retry(self.frankfurter + '/latest?base=USD'); }, force);
      const s = VST.forex.seriesFromEcb(r2.data);
      const rates = VST.forex.ratesAt(s, s.dates.length - 1);
      if (!rates || !(rates.EUR > 0)) throw new DataError('Không đọc được tỷ giá.');
      return { rates: rates, at: r2.at, src: 'ecb', date: s.dates[s.dates.length - 1], stale: r2.stale };
    }

    // Lịch sử tỷ giá tham chiếu ECB từ ngày from (YYYY-MM-DD) đến nay, mọi đồng, gốc USD → { series: { dates, rates }, at, stale }.
    async ecb(from, force) {
      const url = this.frankfurter + '/' + from + '..?base=USD';
      const r = await this._get('ecb:' + from, 'ecb', function () { return FxSource.retry(url); }, force);
      const s = VST.forex.seriesFromEcb(r.data);
      if (!s.dates.length) throw new DataError('Không đọc được lịch sử tỷ giá.');
      return { series: s, at: r.at, stale: r.stale };
    }

    // Giá vàng ngày (PAXGUSDT, đại diện XAU/USD) → { points: [[ms, giá đóng cửa]], at, stale }.
    async goldHistory(days, force) {
      const n = Math.max(2, Math.min(1000, days || 400));
      const url = this.spot + '/klines?symbol=PAXGUSDT&interval=1d&limit=' + n;
      const r = await this._get('goldHist:' + n, 'goldHist', function () { return FxSource.retry(url); }, force);
      const pts = VST.forex.parseKlines(r.data);
      if (!pts.length) throw new DataError('Không đọc được lịch sử giá vàng.');
      return { points: pts, at: r.at, stale: r.stale };
    }

    // Giá vàng 24 giờ (PAXGUSDT) → { price, chg, high, low, open, at, stale }.
    async goldTicker(force) {
      const url = this.spot + '/ticker/24hr?symbol=PAXGUSDT';
      const r = await this._get('goldTicker', 'gold', function () { return FxSource.retry(url); }, force);
      const t = VST.forex.parseTicker(r.data);
      if (!t) throw new DataError('Không đọc được giá vàng thế giới.');
      t.at = r.at; t.stale = r.stale;
      return t;
    }

    // Giá vàng trong nước (PNJ): gọi thẳng, lỗi (thường do CORS) thì qua proxy công khai → { items: [{ name, buy, sell }], time, at, stale }.
    // Giá thô theo đơn vị của nguồn; trang quy về VND/lượng bằng VST.forex.vnGoldRows.
    async vnGold(force) {
      const self = this;
      const load = async function () {
        const errs = [];
        try { return await fetchJson(self.pnj); } catch (e) { errs.push(e); }
        for (const px of self.proxies) {
          try {
            const t = await fetchText(px.url + encodeURIComponent(self.pnj));
            if (t && !/^\s*</.test(t)) return JSON.parse(t);
          } catch (e) { errs.push(e); }
        }
        throw errs[0] || new Error('network');
      };
      const r = await this._get('vnGold', 'vnGold', load, force);
      const p = VST.forex.parseVnGold(r.data);
      if (!p.items.length) throw new DataError('Chưa lấy được giá vàng trong nước.');
      p.at = r.at; p.stale = r.stale;
      return p;
    }
  }

  VST.FxSource = FxSource;


  // ---------- Tài sản thế giới cho Đồ thị kỹ thuật (ô tìm mã kiểu TradingView) ----------
  // Định tuyến theo VST.assets.world(mã): Binance (vàng PAXG, EUR/USD, mọi coin cặp …USDT, có nến phút),
  // ECB qua Frankfurter (cặp tiền khác, chỉ nến ngày tạo từ giá tham chiếu), FRED qua MacroSource (dầu WTI/Brent, khí, chỉ nến ngày).
  // ---------- Thị Trường Mỹ (mục Thị Trường Mỹ, Đồ thị kỹ thuật) ----------
  // Nguồn chính: edge function vst-us trên Supabase (supabase/functions/vst-us): Yahoo Finance (nến mọi khung, giá)
  // và Nasdaq (bảng mọi cổ phiếu Mỹ: giá, % ngày, KL, vốn hóa, ngành), có bộ nhớ đệm, chỉ cho tài khoản được mở mục.
  // vst-us chưa triển khai / lỗi → gọi thẳng Yahoo (trong app Android) hoặc qua proxy công khai (VST.config.reader.proxies),
  // chậm và hay bị chặn hơn. Giá Mỹ là USD; nến ngày đặt mốc 0:00 UTC của ngày giao dịch ở New York.
  // getHistory(mã nội bộ, tf) → nến; quotes([mã nội bộ]) → { mã: { price, prev, at } }; screener() → { at, rows: [{…}] }.
  const US_TTL = { chart: 60000, chartDay: 300000, quotes: 30000, screener: 180000 };
  // Lần gần nhất bảng giá Nasdaq không trả lời (ms, 0 = đang chạy); t: số → ghi, null / bỏ trống → chỉ đọc.
  function nasdaqDown(t) {
    try {
      if (t != null) localStorage.setItem('vst.us.nqdown', String(t));
      return +localStorage.getItem('vst.us.nqdown') || 0;
    } catch (e) { return 0; }
  }

  class UsSource {
    constructor(opts) {
      opts = opts || {};
      const sb = (VST.config && VST.config.supabase) || {};
      const uc = (VST.config && VST.config.us) || {};
      this.url = opts.url !== undefined ? opts.url : uc.enabled === false ? null : (uc.url || (sb.url ? sb.url + '/functions/v1/vst-us' : null));
      this.apikey = opts.apikey || sb.publishableKey || '';
      this.token = opts.token || defaultToken;
      this.proxies = opts.proxies || ((VST.config && VST.config.reader && VST.config.reader.proxies) || []).filter(function (p) { return p.type !== 'rss2json'; });
      this.mem = typeof window !== 'undefined' ? sharedMap('__vstUsCache') : new Map();
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.edgeDownUntil = 0;
      this.via = null; // đường tải lần gần nhất: 'edge' | 'direct' | 'proxy'
    }

    has(symbol) { return !!(VST.assets && VST.assets.us && VST.assets.us(symbol)); }

    _cached(key, ttl, load) {
      const hit = this.mem.get(key);
      if (hit && Date.now() - hit.at < ttl) return hit.p;
      const self = this;
      const p = load();
      p.catch(function () { if (self.mem.get(key) && self.mem.get(key).p === p) self.mem.delete(key); });
      this.mem.set(key, { at: Date.now(), p: p });
      return p;
    }

    // Gọi vst-us; lỗi mạng / 401 / 403 / 404 (chưa triển khai, chưa đăng nhập) → thôi gọi 10 phút.
    async _edge(qs) {
      if (!this.url || Date.now() < this.edgeDownUntil) { const e = new Error('http'); e.kind = 'http'; e.status = 503; e.skip = true; throw e; }
      try {
        const token = await this.token();
        if (!token) { const e = new Error('http'); e.kind = 'http'; e.status = 401; throw e; }
        const json = await fetchBody(this.url + '?' + qs, 'json', { Authorization: 'Bearer ' + token, apikey: this.apikey });
        this.via = 'edge';
        return json;
      } catch (e) {
        if (e.kind === 'network' || (e.kind === 'http' && [401, 403].indexOf(e.status) >= 0) || (e.kind === 'http' && e.status === 404 && !/s=/.test(qs))) {
          this.edgeDownUntil = Date.now() + 600000;
        }
        throw e;
      }
    }

    // Gọi thẳng nguồn (app Android) hoặc qua proxy công khai.
    async _direct(url) {
      const errs = [];
      if (nativeHttp()) {
        try { const j = await fetchJson(url); this.via = 'direct'; return j; } catch (e) { errs.push(e); }
      }
      for (const px of this.proxies) {
        try {
          const t = await fetchText(px.url + encodeURIComponent(url));
          if (t && !/^\s*</.test(t)) { this.via = 'proxy'; return JSON.parse(t); }
        } catch (e) { errs.push(e); }
      }
      throw errs[0] || Object.assign(new Error('network'), { kind: 'network' });
    }

    async getHistory(symbol, tf) {
      const a = VST.assets.us(symbol);
      if (!a) throw new DataError('Không hỗ trợ mã ' + symbol + '.', symbol);
      const p = UsSource.params(tf, Math.floor(Date.now() / 1000));
      const key = 'c|' + a.yahoo + '|' + p.interval + '|' + Math.floor(p.from / 3600);
      const self = this;
      const bars0 = await this._cached(key, p.daily ? US_TTL.chartDay : US_TTL.chart, function () { return self._chart(a, p); });
      let bars = bars0.slice();
      if (tf.aggregate === 'week') bars = toWeekly(bars);
      else if (tf.aggregate === 'month') bars = toMonthly(bars);
      return bars;
    }

    // Nến cũ hơn. Ngày / tuần / tháng: 12 năm, rồi từ 1970. Nến phút: Yahoo chỉ cho 7 ngày (1 phút), 59 ngày (5–30 phút), 720 ngày (1 giờ).
    async getOlder(symbol, tf, bars) {
      const intra = !tf.aggregate && tf.resolution && tf.resolution !== 'D';
      const now = Math.floor(Date.now() / 1000), have = (now - bars[0].time) / 86400;
      const days = intra ? 720 : have < 11 * 365 ? 12 * 365 : Math.floor(now / 86400) - 2;
      const all = await this.getHistory(symbol, { resolution: tf.resolution, aggregate: tf.aggregate, days: days });
      // Lượt 12 năm mà nguồn trả ngắn hơn hẳn: mã lên sàn sau đó, không còn gì cũ hơn.
      const more = !intra && days === 12 * 365 && all[0].time < now - (days - 200) * 86400;
      return { bars: all, full: true, more: more };
    }

    async _chart(a, p) {
      const qs = 'src=chart&s=' + encodeURIComponent(a.yahoo) + '&interval=' + p.interval + '&from=' + p.from + '&to=' + p.to;
      let data = null;
      const errs = [];
      try { data = await this._edge(qs); } catch (e) { if (!e.skip) errs.push(e); }
      if (!data || !Array.isArray(data.t)) {
        const host = ['query1', 'query2'];
        for (let i = 0; i < host.length && !(data && Array.isArray(data.t)); i++) {
          try {
            data = UsSource.parseChart(await this._direct('https://' + host[i] + '.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(a.yahoo) +
              '?period1=' + p.from + '&period2=' + p.to + '&interval=' + p.interval + '&includePrePost=false'));
          } catch (e) { errs.push(e); }
        }
      }
      if (!data || !Array.isArray(data.t)) {
        const e = errs.filter(function (x) { return x && x.kind === 'http' && x.status === 404; })[0];
        if (e) throw new DataError('Không có dữ liệu cho mã ' + a.ticker + '.', a.symbol);
        throw new DataError('Chưa tải được dữ liệu chứng khoán Mỹ (mã ' + a.ticker + '). Máy chủ dữ liệu Mỹ chưa trả lời hoặc nguồn Yahoo Finance đang chặn, thử lại sau ít phút.', a.symbol);
      }
      const bars = UsSource.toBars(data, p.daily || data.note === 'daily');
      if (!bars.length) throw new DataError('Không có dữ liệu cho mã ' + a.ticker + '.', a.symbol);
      return bars;
    }

    async getHistoryRange(symbol, from, to, resolution) {
      const days = Math.ceil((Date.now() / 1000 - from) / 86400) + 2;
      const intraday = resolution && resolution !== 'D';
      const bars = await this.getHistory(symbol, { resolution: resolution || 'D', days: Math.max(intraday ? 1 : 5, days), intraday: intraday });
      const out = bars.filter(function (b) { return b.time >= from && b.time <= to; });
      if (!out.length) throw new DataError('Không có dữ liệu cho mã ' + VST.assets.display(symbol) + ' trong khoảng đã chọn.', symbol);
      return out;
    }

    // Lô nến ngày ≥ 40 mã dùng chung bộ nhớ UsBarCache (RRG → Bản đồ nhiệt → Lọc mã, cả lần mở web sau). tf.quick = trang chỉ cần giá
    // đóng cửa: trong phiên dùng lại các phiên đã chốt trong bộ nhớ rồi nối giá mới nhất (40 mã một lệnh) thay vì tải lại từng mã.
    async getHistoryBatch(symbols, tf, onProgress, batchSize) {
      const out = {};
      const total = symbols.length;
      const useCache = UsBarCache.usable(tf, total);
      const fetched = {};
      let list = symbols, next = 0, done = 0;
      if (useCache) {
        const now = Date.now();
        const from = UsSource.params(tf, Math.floor(now / 1000)).from;
        const put = function (hit) {
          list = list.filter(function (s) { if (!hit[s]) return true; out[s] = { bars: hit[s] }; return false; });
          done = total - list.length;
          if (onProgress && done) onProgress(done, total);
        };
        put(await UsBarCache.lookup(list, from, now));
        if (tf.quick && list.length >= 20) {
          const old = await UsBarCache.settled(list, from, now);
          const have = Object.keys(old);
          if (have.length) {
            const q = await this.quotes(have).catch(() => ({}));
            const hit = {};
            have.forEach(function (s) { const b = UsSource.patchQuote(old[s], q[s]); if (b) hit[s] = b; });
            put(hit);
          }
        }
      }
      const count = list.length;
      const worker = async () => {
        while (next < count) {
          const sym = list[next++];
          const at = Date.now();
          try {
            const bars = await this.getHistory(sym, tf);
            out[sym] = { bars: bars };
            if (useCache) fetched[sym] = { at: at, from: UsSource.params(tf, Math.floor(at / 1000)).from, bars: bars };
          } catch (err) { out[sym] = { error: err }; }
          done++;
          if (onProgress) onProgress(done, total);
        }
      };
      const workers = [];
      for (let k = 0; k < Math.min(batchSize || 4, count); k++) workers.push(worker());
      await Promise.all(workers);
      if (useCache) UsBarCache.store(fetched);
      return out;
    }

    // Giá cuối và đóng cửa phiên trước của nhiều mã (tối đa 40 mã mỗi lượt gọi).
    async quotes(symbols) {
      const items = (symbols || []).map(function (s) { return VST.assets.us(s); }).filter(Boolean);
      const out = {};
      const self = this;
      const groups = [];
      for (let i = 0; i < items.length; i += 40) groups.push(items.slice(i, i + 40));
      const one = async function (group) {
        const ys = group.map(function (a) { return a.yahoo; });
        const rows = await self._cached('q|' + ys.join(','), US_TTL.quotes, function () { return self._quotes(ys); });
        const byY = {};
        rows.forEach(function (r) { byY[String(r[0]).replace(/\./g, '-')] = r; });
        group.forEach(function (a) {
          const r = byY[a.yahoo];
          if (r && r[1] > 0) out[a.symbol] = { price: r[1], prev: r[2] > 0 ? r[2] : null, at: r[3] || null };
        });
      };
      // Tối đa 4 nhóm cùng lúc; một nhóm lỗi thì các nhóm khác vẫn dùng được.
      let next = 0, lastErr = null;
      const work = async function () { while (next < groups.length) { try { await one(groups[next++]); } catch (e) { lastErr = e; } } };
      await Promise.all([work(), work(), work(), work()]);
      if (lastErr && !Object.keys(out).length) throw lastErr;
      return out;
    }

    async _quotes(ys) {
      try {
        const j = await this._edge('src=quotes&s=' + ys.map(encodeURIComponent).join(','));
        if (j && Array.isArray(j.rows)) return j.rows;
      } catch (e) { /* thử đường khác */ }
      const s = ys.map(encodeURIComponent).join(',');
      const j2 = await this._direct('https://query1.finance.yahoo.com/v7/finance/spark?symbols=' + s + '&range=5d&interval=1d')
        .catch(() => this._direct('https://query2.finance.yahoo.com/v8/finance/spark?symbols=' + s + '&range=5d&interval=1d'))
        .catch(function (e) { throw toDataError(e); });
      return UsSource.parseSpark(j2);
    }

    // Bảng mọi cổ phiếu Mỹ (Nasdaq screener). rows: [{ ticker, symbol (mã nội bộ nếu có trong danh sách), name, price, chg, pct, vol, mcap, sector, industry }].
    screener() {
      const self = this;
      const p = this._cached('screener', US_TTL.screener, async function () {
        let json = null, err = null;
        const skip = Date.now() - nasdaqDown() < 6 * 3600000; // Nasdaq chặn máy chủ của web: vừa thử trong 6 giờ thì khỏi chờ
        for (let k = 0; k < 2 && !json && !skip; k++) {
          if (k) await sleep(1500);
          try { json = await self._edge('src=screener'); } catch (e) { err = e; if (e.skip || (e.kind === 'http' && e.status < 500)) break; }
        }
        let rows = json && Array.isArray(json.rows) ? json.rows : null;
        if (!skip) nasdaqDown(rows ? 0 : err && err.kind === 'http' && err.status >= 500 && !err.skip ? Date.now() : null);
        if (!rows) {
          // Giá các mã trong danh sách (Yahoo) × số cổ phiếu trong hồ sơ SEC.
          const part = await self._screenerFromQuotes();
          if (part) return part;
          const raw = await self._direct('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=25&offset=0&download=true')
            .catch(function (e) { throw toDataError(err || e); });
          rows = UsSource.parseScreener(raw);
        }
        if (!rows || rows.length < 100) throw new DataError('Không tải được bảng giá toàn thị trường Mỹ.');
        const out = { at: (json && json.at) || Date.now(), rows: rows.map(UsSource.screenerRow) };
        const keep = {};
        out.rows.forEach(function (r) { if (r.symbol) keep[r.symbol] = [r.price, r.mcap, r.vol, r.name, r.sector, r.industry]; });
        self.kv.set('us.screener.v1', { at: out.at, rows: keep }).catch(function () { /* không lưu được cũng không sao */ });
        return out;
      });
      // Bản tạm (giá Yahoo) chỉ giữ 45 giây để sớm hỏi lại bảng Nasdaq.
      const hit = this.mem.get('screener');
      p.then(function (r) { if (r && r.partial && hit && hit.p === p) hit.at = Math.min(hit.at, Date.now() - US_TTL.screener + 45000); }, function () {});
      return p;
    }

    // Dự phòng khi bảng giá Nasdaq lỗi: → { at, rows, partial: true } hoặc null (lấy được quá ít mã).
    async _screenerFromQuotes() {
      const list = ((VST.usUniverse && VST.usUniverse.stocks) || []).map(function (r) { return r[0]; });
      if (!list.length) return null;
      let quotes = {}, old = null;
      const shares = this.secShares().catch(function () { return null; });
      try { quotes = await this.quotes(list); } catch (e) { return null; }
      try { old = await this.kv.get('us.screener.v1'); } catch (e) { old = null; }
      const rows = UsSource.rowsFromQuotes(list, quotes, old, await shares, Date.now());
      return rows.length >= list.length / 2 ? { at: Date.now(), rows: rows, partial: true, capAt: old ? old.at : null } : null;
    }

    // Số cổ phiếu (nghìn) mọi công ty nộp hồ sơ cho SEC: { 'BRK-B': n }. Giữ trên máy 3 ngày; tải lỗi thì dùng bản cũ.
    secShares() {
      const self = this;
      return this._cached('shares', 6 * 3600000, async function () {
        let old = null;
        try { old = await self.kv.get('us.shares.v1'); } catch (e) { old = null; }
        if (old && old.s && Date.now() - old.at < 3 * 86400000) return old.s;
        try {
          const j = await self._edge('src=sec&k=shares');
          if (!j || !j.s) throw new Error('shares');
          self.kv.set('us.shares.v1', { at: Date.now(), s: j.s }).catch(function () { /* không lưu được cũng không sao */ });
          return j.s;
        } catch (e) { if (old && old.s) return old.s; throw e; }
      });
    }
  }

  // Khung thời gian → tham số Yahoo: { interval, from, to (giây), daily }. Yahoo giữ nến 1 phút 7 ngày, 2–30 phút 60 ngày.
  UsSource.params = function (tf, now) {
    tf = tf || {};
    const r = tf.aggregate ? 'D' : tf.resolution || 'D';
    const map = { '1': ['1m', 7], '5': ['5m', 59], '15': ['15m', 59], '30': ['30m', 59], '60': ['60m', 720] };
    const m = map[r];
    const days = Math.max(1, tf.days || 365);
    if (m) return { interval: m[0], from: now - Math.min(days, m[1]) * 86400, to: now + 3600, daily: false };
    return { interval: '1d', from: Math.floor((now - days * 86400) / 86400) * 86400, to: now + 86400, daily: true };
  };

  // Hàm thuần: nối giá mới nhất q = { price, prev, at (giây) } vào nến ngày đã chốt. null nếu không khớp (thiếu phiên ở giữa, chia tách…)
  // → bên gọi tải lại mã đó. Nến nối chỉ có giá đóng cửa đáng tin (est: true, khối lượng 0).
  UsSource.patchQuote = function (bars, q) {
    const last = bars && bars[bars.length - 1];
    if (!last || !q || !(q.price > 0) || !(q.at > 0)) return null;
    const day = Math.floor((q.at - 5 * 3600) / 86400) * 86400; // ngày theo giờ New York (khung giờ giao dịch không vắt qua nửa đêm)
    if (day < last.time) return null;
    if (day === last.time) return Math.abs(q.price / last.close - 1) < 0.0005 ? bars : null;
    if (!(q.prev > 0) || Math.abs(q.prev / last.close - 1) > 0.0005) return null;
    let gap = 0; // số ngày làm việc nằm giữa (nghỉ lễ tối đa 1)
    for (let t = last.time + 86400; t < day; t += 86400) { const wd = new Date(t * 1000).getUTCDay(); if (wd >= 1 && wd <= 5) gap++; }
    if (gap > 1) return null;
    return bars.concat([{ time: day, open: last.close, high: Math.max(last.close, q.price), low: Math.min(last.close, q.price), close: q.price, volume: 0, est: true }]);
  };

  function usRound(x, d) {
    const v = Number(x);
    if (x == null || !isFinite(v)) return null;
    const k = Math.pow(10, d == null ? 4 : d);
    return Math.round(v * k) / k;
  }

  // Kết quả Yahoo chart v8 gốc → dạng gọn như vst-us trả: { t, o, h, l, c, v, price, prev, gmt, name }.
  UsSource.parseChart = function (json) {
    const res = json && json.chart && json.chart.result && json.chart.result[0];
    if (!res || !res.meta) return null;
    const m = res.meta;
    const ts = Array.isArray(res.timestamp) ? res.timestamp : [];
    const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
    const out = { s: m.symbol, name: m.longName || m.shortName || '', gmt: +m.gmtoffset || 0, price: usRound(m.regularMarketPrice),
      prev: usRound(m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose), t: [], o: [], h: [], l: [], c: [], v: [] };
    for (let i = 0; i < ts.length; i++) {
      const c = usRound(q.close && q.close[i]);
      if (c == null || !(c > 0)) continue;
      const o = usRound(q.open && q.open[i]);
      const oo = o != null && o > 0 ? o : c;
      const h = usRound(q.high && q.high[i]);
      const l = usRound(q.low && q.low[i]);
      out.t.push(ts[i]); out.o.push(oo);
      out.h.push(Math.max(h != null ? h : c, oo, c));
      out.l.push(Math.min(l != null && l > 0 ? l : c, oo, c));
      out.c.push(c);
      out.v.push(Math.max(0, Math.round(+(q.volume && q.volume[i]) || 0)));
    }
    return out;
  };

  // Dạng gọn → nến { time, open, high, low, close, volume }; nến ngày đặt mốc 0:00 UTC của ngày giao dịch (giờ sàn).
  UsSource.toBars = function (d, daily) {
    const out = [];
    const gmt = +d.gmt || 0;
    for (let i = 0; i < (d.t || []).length; i++) {
      let t = +d.t[i];
      if (daily) {
        const x = new Date((t + gmt) * 1000);
        t = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()) / 1000;
      }
      out.push({ time: t, open: +d.o[i], high: +d.h[i], low: +d.l[i], close: +d.c[i], volume: +d.v[i] || 0 });
    }
    return dedupe(out.sort(function (a, b) { return a.time - b.time; }));
  };

  // Yahoo spark (v7 / v8) gốc → [[mã, giá, đóng cửa trước, thời điểm]].
  UsSource.parseSpark = function (j) {
    const out = [];
    const push = function (sym, closes, ts, price, prevMeta, at) {
      const pts = [];
      for (let i = 0; i < (closes || []).length; i++) { const c = usRound(closes[i]); if (c != null && c > 0) pts.push([ts[i] || 0, c]); }
      const last = pts.length ? pts[pts.length - 1] : null;
      const p = usRound(price) != null ? usRound(price) : last ? last[1] : null;
      if (p == null) return;
      const prev = pts.length >= 2 ? pts[pts.length - 2][1] : usRound(prevMeta);
      out.push([String(sym).toUpperCase(), p, prev, +at || (last ? last[0] : null)]);
    };
    if (j && j.spark && Array.isArray(j.spark.result)) {
      j.spark.result.forEach(function (r) {
        const x = r && r.response && r.response[0];
        if (!x) return;
        const q = x.indicators && x.indicators.quote && x.indicators.quote[0];
        push(r.symbol, (q && q.close) || [], x.timestamp || [], x.meta && x.meta.regularMarketPrice, x.meta && x.meta.chartPreviousClose, x.meta && x.meta.regularMarketTime);
      });
      return out;
    }
    if (j && typeof j === 'object') {
      Object.keys(j).forEach(function (k) {
        const x = j[k];
        if (x && Array.isArray(x.close)) push(x.symbol || k, x.close, x.timestamp || [], null, x.chartPreviousClose != null ? x.chartPreviousClose : x.previousClose, null);
      });
    }
    return out;
  };

  function usNum(x) {
    if (typeof x === 'number') return isFinite(x) ? x : null;
    const s = String(x == null ? '' : x).replace(/[$,%\s]/g, '');
    if (!s || !/^[-+]?\d*\.?\d+$/.test(s)) return null;
    return +s;
  }

  // Nasdaq screener gốc → [[mã, tên, giá, thay đổi, %, KL, vốn hóa, ngành, nhóm ngành]].
  UsSource.parseScreener = function (json) {
    const rows = (json && json.data && (json.data.rows || (json.data.table && json.data.table.rows))) || [];
    const out = [];
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      const sym = String(r.symbol || '').trim().toUpperCase().replace(/[/^]/g, '.');
      const price = usNum(r.lastsale);
      if (!sym || !/^[A-Z0-9.-]{1,12}$/.test(sym) || price == null || !(price > 0)) return;
      out.push([sym, String(r.name || '').trim().slice(0, 80), price, usNum(r.netchange), usNum(r.pctchange), usNum(r.volume), usNum(r.marketCap),
        String(r.sector || '').trim(), String(r.industry || '').trim()]);
    });
    return out;
  };

  // Mã chứng chỉ (ADR) có số cổ phiếu dùng được trong hồ sơ SEC → số cổ phiếu gốc cho mỗi chứng chỉ; ADR khác thì bỏ trống.
  const ADR_RATIO = { ASML: 1, TSM: 5, ARM: 1, SAP: 1, TM: 10 };
  // Công ty ghi số cổ phiếu theo từng loại nên bảng chung của SEC không có: ghi tay từ báo cáo (nghìn cổ phiếu, ngày trong ngoặc). Sửa mỗi năm một lần.
  const SHARES_BY_HAND = {
    'BRK-B': 2124520, // 480.476 loại A × 1.500 + 1.403.805.594 loại B (28/10/2026)
    V: 1724473, // loại A (29/10/2026)
    STZ: 173411, // loại A và loại 1 (31/12/2025)
    HSY: 201692, // bình quân pha loãng quý 3/2026
    ERIE: 52301, // bình quân pha loãng quý 3/2026
    SYY: 482945, // bình quân pha loãng quý kết thúc 26/9/2026
  };

  // Giá realtime (quotes) + số cổ phiếu SEC (nghìn, theo mã Yahoo) + bảng Nasdaq lưu trước { at, rows: { mã: [giá, vốn hóa, KL, tên, ngành, nhóm] } }
  // → dòng như screenerRow. Vốn hóa = giá × số cổ phiếu (chứng chỉ ADR chia theo ADR_RATIO), không có thì suy từ bảng cũ;
  // khối lượng chỉ dùng khi bảng cũ chưa quá 36 giờ, cũ hơn là số của phiên khác.
  UsSource.rowsFromQuotes = function (list, quotes, old, shares, now) {
    const base = (old && old.rows) || {}, fresh = old && now - old.at < 36 * 3600000;
    return list.filter(function (s) { return quotes[s] && quotes[s].price > 0; }).map(function (s) {
      const q = quotes[s], b = base[s] || [];
      const a = VST.assets.us(s) || {};
      const chg = q.prev > 0 ? q.price - q.prev : null;
      const adr = /\(ADR\)/.test(a.name || ''), n = shares ? (shares[a.yahoo] || SHARES_BY_HAND[a.yahoo] || 0) / (adr ? ADR_RATIO[a.ticker] || Infinity : 1) : 0;
      return { ticker: a.ticker || s, symbol: s, name: b[3] || a.name || '', price: q.price, chg: chg, pct: chg == null ? null : chg / q.prev * 100,
        vol: (fresh && b[2]) || null, mcap: n > 0 ? n * 1000 * q.price : b[1] > 0 && b[0] > 0 ? b[1] * q.price / b[0] : null, sector: b[4] || '', industry: b[5] || '' };
    });
  };

  UsSource.screenerRow = function (r) {
    const sym = VST.assets && VST.assets.usFromTicker ? VST.assets.usFromTicker(r[0]) : null;
    return { ticker: r[0], symbol: sym, name: r[1], price: r[2], chg: r[3], pct: r[4], vol: r[5], mcap: r[6], sector: r[7], industry: r[8] };
  };

  class WorldSource {
    constructor(assets) {
      this.binance = new BinanceSource(assets || []);
      this.macro = null;
      this.us = null;
      this.listKey = 'vst.assets.crypto.v1';
    }

    has(symbol) { return !!(VST.assets && VST.assets.world(symbol)); }

    // Nến cũ hơn cho Đồ thị kỹ thuật: Mỹ và Binance theo nguồn riêng; Forex, bạc, dầu, vàng SJC chỉ có nến ngày nên tải cả chuỗi một lượt.
    async getOlder(symbol, tf, bars) {
      const a = VST.assets.world(symbol);
      if (!a) throw new DataError('Không hỗ trợ mã ' + symbol + '.', symbol);
      if (a.src === 'us') {
        if (!this.us) this.us = new UsSource();
        return this.us.getOlder(symbol, tf, bars);
      }
      if (a.src === 'binance') {
        if (!this.binance.has(symbol)) this.binance.bySymbol[symbol] = { symbol: symbol, pair: a.pair };
        return this.binance.getOlder(symbol, tf, bars);
      }
      return { bars: await this.getHistory(symbol, { resolution: 'D', aggregate: tf.aggregate, days: OLDEST_DAYS }), full: true, more: false };
    }

    async getHistory(symbol, tf) {
      const a = VST.assets.world(symbol);
      if (!a) throw new DataError('Không hỗ trợ mã ' + symbol + '.', symbol);
      if (a.src === 'us') {
        if (!this.us) this.us = new UsSource();
        return this.us.getHistory(symbol, tf);
      }
      if (a.src === 'binance') {
        if (!this.binance.has(symbol)) this.binance.bySymbol[symbol] = { symbol: symbol, pair: a.pair };
        try {
          return await this.binance.getHistory(symbol, tf);
        } catch (e) {
          if (e instanceof DataError && /mã \S+ không có|Không có dữ liệu/.test(e.message)) throw e;
          if (e && e.message && /400/.test(e.message)) throw new DataError('Binance không có cặp ' + a.pair + '.', symbol);
          throw e;
        }
      }
      if (tf.intraday || (tf.resolution && tf.resolution !== 'D')) {
        throw new DataError(a.name + ' chỉ có dữ liệu theo ngày (' + (a.src === 'ecb' ? 'tỷ giá tham chiếu ECB' : a.src === 'sjc' ? 'giá niêm yết SJC' : a.src === 'ref' ? 'tỷ giá tham chiếu' : 'FRED') +
          '). Hãy chọn khung Ngày, Tuần hoặc Tháng.', symbol);
      }
      const from = new Date(Date.now() - (tf.days || 365) * 86400000).toISOString().slice(0, 10);
      let series;
      if (a.src === 'sjc') {
        if (!this.sjc) this.sjc = new SjcGoldSource();
        const g = SjcGoldSource.toBars(await this.sjc.load()).filter(function (b) { return b.time >= Date.parse(from) / 1000; });
        if (!g.length) throw new DataError('Không có dữ liệu cho mã ' + symbol + '.', symbol);
        return tf.aggregate === 'week' ? toWeekly(g) : tf.aggregate === 'month' ? toMonthly(g) : g;
      }
      if (a.src === 'ecb' || a.src === 'ref') {
        const url = a.src === 'ref' ? 'https://api.frankfurter.dev/v2/rates?base=USD&quotes=' + a.quote + '&from=' + (from < '1991-01-01' ? '1991-01-01' : from)
          : 'https://api.frankfurter.dev/v1/' + (from < '1999-01-04' ? '1999-01-04' : from) + '..?base=' + a.base + '&symbols=' + a.quote;
        let json;
        try { json = await fetchJson(url); } catch (e) {
          if (!e.retryable) throw toDataError(e, symbol);
          await sleep(800);
          json = await fetchJson(url).catch(function (e2) { throw toDataError(e2, symbol); });
        }
        series = a.src === 'ref' ? VST.assets.refSeries(json, a.quote) : VST.assets.ecbSeries(json, a.quote);
      } else if (a.src === 'fred') {
        if (!this.macro) this.macro = new MacroSource();
        series = await this.macro.fred(a.fred, from);
      }
      let bars = VST.assets.closesToBars(series || []);
      if (!bars.length) throw new DataError('Không có dữ liệu cho mã ' + symbol + '.', symbol);
      if (tf.aggregate === 'week') bars = toWeekly(bars);
      else if (tf.aggregate === 'month') bars = toMonthly(bars);
      return bars;
    }

    // Nến ngày trong khoảng [from, to] (Unix giây) — cho Backtest / Quant / Lọc / Cảnh báo của Forex & Vàng, Crypto.
    async getHistoryRange(symbol, from, to, resolution) {
      const w = VST.assets.world(symbol);
      if (w && w.src === 'us') {
        if (!this.us) this.us = new UsSource();
        return this.us.getHistoryRange(symbol, from, to, resolution);
      }
      const days = Math.ceil((Date.now() / 1000 - from) / 86400) + 2;
      const bars = await this.getHistory(symbol, { resolution: resolution || 'D', days: Math.max(5, days) });
      const out = bars.filter(function (b) { return b.time >= from && b.time <= to; });
      if (!out.length) throw new DataError('Không có dữ liệu cho mã ' + symbol + ' trong khoảng đã chọn.', symbol);
      return out;
    }

    // Tải nhiều mã, tối đa batchSize (mặc định 4) cùng lúc. Trả { mã: {bars} | {error} }, không bao giờ reject.
    async getHistoryBatch(symbols, tf, onProgress, batchSize) {
      const out = {};
      const total = symbols.length;
      let next = 0, done = 0, lastReport = 0;
      const worker = async () => {
        while (next < total) {
          const sym = symbols[next++];
          try { out[sym] = { bars: await this.getHistory(sym, tf) }; } catch (err) { out[sym] = { error: err }; }
          done++;
          const now = Date.now();
          if (onProgress && (done === total || now - lastReport > 100)) { lastReport = now; onProgress(done, total); }
        }
      };
      const workers = [];
      for (let k = 0; k < Math.min(batchSize || 4, total); k++) workers.push(worker());
      await Promise.all(workers);
      return out;
    }

    // Mọi cặp …USDT đang giao dịch trên Binance (để ô tìm mã tìm được mọi coin). Giữ 1 ngày trong localStorage.
    async cryptoList() {
      try {
        const o = JSON.parse(localStorage.getItem(this.listKey) || 'null');
        if (o && Array.isArray(o.pairs) && Date.now() - o.at < 86400000) return o.pairs;
      } catch (e) { /* bỏ qua */ }
      const rows = await fetchJson('https://data-api.binance.vision/api/v3/ticker/price').catch(function (e) { throw toDataError(e); });
      if (!Array.isArray(rows)) throw new DataError('Dữ liệu nhận về không đúng định dạng.');
      const pairs = rows.map(function (r) { return r.symbol; }).filter(function (s) { return /USDT$/.test(s); });
      try { localStorage.setItem(this.listKey, JSON.stringify({ at: Date.now(), pairs: pairs })); } catch (e) { /* đầy: bỏ qua */ }
      return pairs;
    }
  }

  // Giá vàng miếng SJC từng ngày từ 1/1/2016 (triệu đồng/lượng, TP.HCM): file CSV công khai trên GitHub (CORS mở), tự ghi thêm mỗi tối từ lịch sử giá PNJ công bố.
  // load() → { rows: [[ngày từ 1970, mua vào, bán ra, 1 = ngày không có giá mới nên giữ giá trước]], at, stale }. Lưu IndexedDB `sjc.v1`, hỏi lại sau VST.config.sjcGold.refreshMs;
  // nguồn lỗi thì dùng bản đã lưu (stale).
  class SjcGoldSource {
    constructor(opts) {
      opts = opts || {};
      const c = (VST.config && VST.config.sjcGold) || {};
      this.url = opts.url || c.url;
      this.refreshMs = opts.refreshMs || c.refreshMs || 3 * 3600000;
      this.fetchText = opts.fetchText || fetchText;
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.mem = opts.mem || sharedMap('__vstSjc');
      this.key = 'sjc.v1';
    }

    async load() {
      const now = Date.now(), m = this.mem.get('v');
      if (m && now - m.at < this.refreshMs) return m;
      const old = m || await this.kv.get(this.key).catch(() => null);
      const good = !!(old && old.rows && old.rows.length > 100);
      if (good && now - old.at < this.refreshMs) { this.mem.set('v', old); return old; }
      try {
        const rows = SjcGoldSource.parse(await this.fetchText(this.url));
        // File ngắn đi bất thường (đang ghi dở, đổi định dạng) thì không đè lên bản đã lưu.
        if (rows.length < (good ? old.rows.length * 0.95 : 100)) throw new DataError('Dữ liệu giá vàng SJC nhận về không đúng định dạng.');
        const v = { rows: rows, at: now };
        this.mem.set('v', v);
        await this.kv.set(this.key, v).catch(() => null);
        return v;
      } catch (e) {
        if (good) return { rows: old.rows, at: old.at, stale: true };
        throw toDataError(e, 'XAUSJC');
      }
    }

    // CSV "date,time,gia_mua,gia_ban" (nghìn đồng/lượng, nhiều lần niêm yết trong ngày) → mỗi ngày lần niêm yết cuối cùng hợp lệ.
    // Bỏ dòng bán ra < mua vào hoặc chênh > 25% (lúc bảng giá mới đổi một vế) và ngày nhảy > 12% rồi về lại ngay (gõ nhầm). Không tự điền số thiếu.
    static parse(text) {
      const by = new Map();
      String(text || '').split(/\r?\n/).forEach(function (line) {
        const p = line.split(','), m = /^(\d{4})-(\d\d)-(\d\d)$/.exec((p[0] || '').trim());
        if (!m) return;
        const buy = Number(p[2]) / 1000, sell = Number(p[3]) / 1000;
        if (!(buy > 1 && sell >= buy && sell <= buy * 1.25)) return;
        by.set(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000, [buy, sell, /^00:00(:00)?$/.test((p[1] || '').trim()) ? 1 : 0]);
      });
      const rows = Array.from(by.keys()).sort(function (a, b) { return a - b; }).map(function (d) { return [d].concat(by.get(d)); });
      const far = function (a, b, k) { return Math.abs(a / b - 1) > k; };
      return rows.filter(function (r, i) {
        const a = rows[i - 1], b = rows[i + 1];
        return !(a && b && [1, 2].some(function (j) { return far(r[j], a[j], 0.12) && far(r[j], b[j], 0.12) && !far(a[j], b[j], 0.05); }));
      });
    }

    // Nến ngày: giá đóng cửa = giá mua vào (tiền nhận được khi bán vàng), ask = giá bán ra (tiền phải trả khi mua), carry = giữ giá ngày trước.
    static toBars(v) {
      const bars = VST.assets.closesToBars(v.rows.map(function (r) { return [r[0] * 86400000, r[1]]; }));
      bars.forEach(function (b, i) { b.ask = v.rows[i][2]; if (v.rows[i][3]) b.carry = true; });
      return bars;
    }
  }

  VST.SjcGoldSource = SjcGoldSource;
  VST.VersionSource = VersionSource;
  VST.WorldSource = WorldSource;
  // Kho giá đóng cửa ~330 phiên của S&P 500 và Nasdaq 100 cho các thẻ Nhiệt kế, Độ rộng, RS ở trang Thị Trường Mỹ.
  // → { dates, syms: { MÃ: { ex: 'sp500 ndx', c: [giá | null] } } } (cùng dạng kho của MaBreadthSource). Lần đầu tải nến từng mã (~540 lệnh, chỉ khi người dùng bấm);
  // sau đó lưu IndexedDB `us.close.v1`, mỗi phiên mới chỉ thêm giá đóng cửa từ quotes() (~14 lệnh). Quá 14 ngày hoặc thiếu từ 2 phiên thì tải lại cả kho.
  class UsCloseSource {
    constructor(opts) {
      opts = opts || {};
      this.src = opts.src || new UsSource();
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = 'us.close.v1';
      this.keep = 330;
      this.busy = null;
    }

    // Có kho lưu dùng được không (để tự hiện thẻ, không cần bấm).
    async has() {
      const st = await this.kv.get(this.key).catch(() => null);
      return !!(st && st.v === 1 && st.dates && st.dates.length > 100);
    }

    // list: [{ symbol, ex }]; cal: ngày các phiên đã chốt (YYYY-MM-DD, tăng dần) theo nến S&P 500.
    load(list, cal, onProgress) {
      if (!this.busy) this.busy = this._load(list, cal, onProgress).finally(() => { this.busy = null; });
      return this.busy;
    }

    async _load(list, cal, onProgress) {
      cal = cal.slice(-this.keep);
      const end = cal[cal.length - 1];
      let st = await this.kv.get(this.key).catch(() => null);
      if (st && st.v === 1 && Date.now() - st.built < 14 * 86400000) {
        const at = cal.indexOf(st.dates[st.dates.length - 1]);
        if (at === cal.length - 1) return st;
        if (at === cal.length - 2) {
          const q = await this.src.quotes(Object.keys(st.syms)).catch(() => ({}));
          const m = UsCloseSource.append(st, end, q);
          if (m) {
            if (m.redo.length) await this._bars(m.redo.map((s) => ({ symbol: s, ex: st.syms[s].ex })), m.store, null);
            await this.kv.set(this.key, m.store);
            return m.store;
          }
        }
      }
      st = { v: 1, built: Date.now(), dates: cal, syms: {} };
      const bad = await this._bars(list, st, onProgress);
      if (bad > list.length * 0.3) throw new DataError('Chỉ tải được ' + (list.length - bad) + ' trong ' + list.length + ' mã, chưa đủ để tính. Hãy thử lại sau.');
      await this.kv.set(this.key, st);
      return st;
    }

    async _bars(list, st, onProgress) {
      const ex = {};
      list.forEach((x) => { ex[x.symbol] = x.ex; });
      const res = await this.src.getHistoryBatch(list.map((x) => x.symbol), { resolution: 'D', days: 500 }, onProgress, 8);
      let bad = 0;
      Object.keys(ex).forEach(function (s) {
        const b = res[s] && res[s].bars;
        if (!b || !b.length) { bad++; return; }
        const m = {};
        b.forEach((x) => { if (x.close > 0) m[new Date(x.time * 1000).toISOString().slice(0, 10)] = x.close; });
        st.syms[s] = { ex: ex[s], c: st.dates.map((d) => m[d] || null) };
      });
      return bad;
    }
  }

  // Thêm một phiên vào kho từ giá quotes(): giá khớp cuối đúng ngày `date`, hoặc giá đóng cửa trước nếu phiên sau đã bắt đầu.
  // → { store, redo: mã có giá đóng cửa trước lệch > 1% (chia tách…) phải tải lại nến } | null khi quá ít mã có giá.
  UsCloseSource.append = function (st, date, quotes) {
    const nyDay = (s) => VST.usMarket.nyParts(s * 1000).date;
    const out = { v: 1, built: st.built, dates: st.dates.slice(1).concat(date), syms: {} }, redo = [];
    const last = st.dates[st.dates.length - 1];
    let ok = 0;
    Object.keys(st.syms).forEach(function (s) {
      const o = st.syms[s], q = quotes[s], c = o.c;
      const day = q && q.at ? nyDay(q.at) : null;
      const same = day === date, p = same ? q.price : day > date && day != null ? q.prev : null;
      if (p > 0) ok++;
      const prev = c[c.length - 1];
      if (same && prev > 0 && q.prev > 0 && Math.abs(q.prev / prev - 1) > 0.01) redo.push(s);
      out.syms[s] = { ex: o.ex, c: c.slice(1).concat(p > 0 ? p : null) };
    });
    return last < date && ok >= Object.keys(st.syms).length * 0.9 ? { store: out, redo: redo } : null;
  };

  // Kho giá đóng cửa ngày (chốt 0 giờ UTC) của các coin vốn hóa lớn cho thẻ Mùa altcoin và Độ rộng ở trang Coin. list: [{ symbol: 'ETH', chart: 'ETHUSD', ex }].
  // → { dates, syms: { ETH: { ex, c: [giá | null] } } }; coin không có trên Binance thì bỏ. Lưu IndexedDB `cr.close.v1`, dùng lại đến hết ngày UTC.
  class CoinCloseSource {
    constructor(opts) {
      opts = opts || {};
      this.src = opts.src || new WorldSource();
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = 'cr.close.v1';
      this.keep = 620;
    }

    async load(list, onProgress, now) {
      const today = new Date(now || Date.now()).toISOString().slice(0, 10);
      const old = await this.kv.get(this.key).catch(() => null);
      // Bảng xếp hạng vốn hóa đổi vài coin trong ngày: kho đủ 90% danh sách là dùng được.
      if (old && old.v === 1 && old.day === today && list.filter((x) => old.syms[x.symbol] || (old.miss || {})[x.symbol]).length >= list.length * 0.9) return old;
      const res = await this.src.getHistoryBatch(list.map((x) => x.chart), { resolution: 'D', days: this.keep }, onProgress, 6);
      const end = Date.parse(today), dates = [];
      for (let k = this.keep; k >= 1; k--) dates.push(new Date(end - k * 86400000).toISOString().slice(0, 10));
      const st = { v: 1, day: today, dates: dates, syms: {}, miss: {} };
      list.forEach(function (x) {
        const b = res[x.chart] && res[x.chart].bars, m = {};
        if (!b || !b.length) { st.miss[x.symbol] = 1; return; }
        b.forEach((q) => { if (q.close > 0) m[new Date(q.time * 1000).toISOString().slice(0, 10)] = q.close; });
        st.syms[x.symbol] = { ex: x.ex, c: dates.map((d) => m[d] || null) };
      });
      if (!st.syms.BTC || Object.keys(st.syms).length < Math.min(20, list.length)) throw new DataError('Chưa tải đủ giá coin từ Binance. Hãy thử lại sau.');
      if (old && old.v === 1 && Object.keys(st.syms).length < Object.keys(old.syms).length / 2) return old;
      await this.kv.set(this.key, st);
      return st;
    }
  }

  // Kho giá đóng cửa rất dài (từ khi niêm yết) của nhiều mã Việt Nam cho công cụ "Đáy thị trường" ở Phòng phân tích: cần giá điều chỉnh và phiên nào có khớp lệnh.
  // load(symbols, { onProgress(xong, tổng), now, last: 'YYYY-MM-DD' phiên cuối đã chốt }) → { syms: { MÃ: { d: số ngày từ 1970, c, v (1 = có khớp lệnh), to } }, missing: [mã] }.
  // Lưu từng mã ở IndexedDB `lh.v1.<MÃ>` nên đang tải dở mà đóng trang thì lần sau tải tiếp phần còn lại; các lần sau chỉ xin các phiên mới.
  // Giá điều chỉnh đổi sau mỗi lần chia cổ tức: nối phần mới bằng tỷ lệ ở phiên trùng (giá cũ nhân lại), không phải tải lại cả mã.
  class LongCloseSource {
    constructor(opts) {
      opts = opts || {};
      this.hist = opts.hist || new VndirectSource({ batchSize: 6 });
      this.fetchJson = opts.fetchJson || fetchJson;
      this.kv = opts.kv || kvStore('vst-cache', 'kv');
      this.key = 'lh.v1.';
      this.perCall = opts.perCall || 3;   // mã / lệnh khi tải cả lịch sử (~15.000 dòng)
      this.parallel = opts.parallel || 8;
      this.busy = null;
    }

    load(symbols, opts) {
      if (!this.busy) this.busy = this._load(symbols, opts || {}).finally(() => { this.busy = null; });
      return this.busy;
    }

    async _load(symbols, opts) {
      const last = Math.floor(Date.parse(opts.last + 'T00:00:00Z') / 86400000);
      const today = Math.floor(((opts.now != null ? opts.now : Date.now()) + 7 * 3600000) / 86400000);
      const got = await this.kv.getMany(symbols.map((s) => this.key + s));
      const syms = {}, missing = [], full = [], part = [];
      symbols.forEach((s) => {
        const r = got[this.key + s];
        if (r && r.none) { if (today - r.none < 7) missing.push(s); else full.push(s); return; } // nguồn không có mã này: tuần sau thử lại
        if (!r || !r.d || !r.d.length) { full.push(s); return; }
        syms[s] = r;
        if (r.to < last) part.push(s);
      });
      const jobs = [];
      for (let i = 0; i < full.length; i += this.perCall) jobs.push({ list: full.slice(i, i + this.perCall), from: null });
      // Mã chỉ thiếu vài phiên: gộp nhiều mã một lệnh, xin lùi 20 ngày để có phiên trùng.
      if (part.length) {
        const from = part.reduce((m, s) => Math.min(m, syms[s].to), Infinity) - 20;
        const n = Math.max(this.perCall, Math.min(60, Math.floor(BULK_ROWS / Math.max(1, (today - from) * 0.75))));
        for (let i = 0; i < part.length; i += n) jobs.push({ list: part.slice(i, i + n), from: from });
      }
      const total = symbols.length;
      let done = total - full.length - part.length, next = 0, bad = 0, err = null;
      if (opts.onProgress) opts.onProgress(done, total);
      const worker = async () => {
        while (next < jobs.length && bad < 4) {
          const j = jobs[next++];
          const save = {};
          let by = null;
          try { by = await this._rows(j.list, j.from, last); bad = 0; } catch (e) { by = null; err = e; }
          for (const s of j.list) {
            let r = by && by[s];
            if (!by) {
              // Lô lỗi: hỏi riêng từng mã ở nguồn nến.
              try { r = pack(await this.hist.getHistoryRange(s, j.from != null ? j.from * 86400 : LONG_FROM, (last + 1) * 86400), last); bad = 0; } catch (e) {
                err = e; r = null;
                if (e && e.kind) { bad++; if (!syms[s]) missing.push(s); continue; }
              }
            }
            const old = syms[s];
            if (old && r) r = LongCloseSource.join(old, r);
            if (r && r.d.length) { r.to = last; syms[s] = r; save[this.key + s] = r; } else if (!old) { missing.push(s); save[this.key + s] = { none: today }; } else if (by) { old.to = last; save[this.key + s] = old; }
          }
          await this.kv.setMany(save);
          done += j.list.length;
          if (opts.onProgress) opts.onProgress(done, total);
        }
      };
      await Promise.all(Array.from({ length: Math.min(this.parallel, jobs.length) }, worker));
      jobs.slice(next).forEach((j) => j.list.forEach((s) => { if (!syms[s]) missing.push(s); }));
      if (Object.keys(syms).length < symbols.length * 0.5) throw err && err.name === 'DataError' ? err : toDataError(err || new Error('Tải thiếu'), 'các ngành');
      return { syms: syms, missing: missing };
    }

    // → { MÃ: { d, c, v } }; ném lỗi khi cả hai tên miền lỗi hoặc trả thiếu dòng.
    async _rows(list, from, last) {
      const size = from == null ? list.length * 6700 : list.length * (last - from + 5);
      const qs = '?sort=date:asc&size=' + size + '&fields=code,date,adClose,nmVolume&q=code:' + list.join(',') + '~date:gte:' +
        new Date(from == null ? LONG_FROM * 1000 : from * 86400000).toISOString().slice(0, 10);
      let err = null;
      for (const base of this.hist.bulkUrls || []) {
        try {
          const rows = (await this.fetchJson(base + qs)).data;
          if (!Array.isArray(rows) || !rows.length || rows.length >= size) throw new Error('Trả thiếu dòng');
          const by = {}, days = {};
          rows.forEach(function (o) {
            const day = days[o.date] || (days[o.date] = Math.floor(Date.parse(o.date + 'T00:00:00Z') / 86400000));
            (by[o.code] = by[o.code] || []).push({ time: day * 86400, close: +o.adClose, volume: +o.nmVolume || 0 });
          });
          Object.keys(by).forEach(function (s) { by[s] = pack(by[s], last); });
          return by;
        } catch (e) { err = e; }
      }
      throw err || new Error('Không có nguồn');
    }

    // Nối phần mới (r) vào phần đã lưu (old): giá cũ nhân lại theo tỷ lệ ở phiên trùng gần nhất. Không có phiên trùng (mã nghỉ giao dịch) thì giữ phần cũ.
    static join(old, r) {
      const at = new Map();
      for (let i = Math.max(0, old.d.length - 40); i < old.d.length; i++) at.set(old.d[i], i);
      let j = -1;
      for (let i = 0; i < r.d.length; i++) if (at.has(r.d[i])) j = i;
      if (j < 0) return old;
      const i = at.get(r.d[j]), k = r.c[j] / old.c[i], n = i + 1, m = r.d.length - j - 1;
      const out = { d: new Uint16Array(n + m), c: new Float32Array(n + m), v: new Uint8Array(n + m) };
      out.d.set(old.d.subarray(0, n)); out.v.set(old.v.subarray(0, n));
      for (let q = 0; q < n; q++) out.c[q] = old.c[q] * k;
      out.d.set(r.d.subarray(j + 1), n); out.c.set(r.c.subarray(j + 1), n); out.v.set(r.v.subarray(j + 1), n);
      return out;
    }
  }
  const LONG_FROM = Date.UTC(2000, 6, 1) / 1000;
  // Nến → mảng gọn, bỏ phiên chưa chốt (sau last), giá sai, ngày trùng.
  function pack(bars, last) {
    const day = (b) => Math.floor((b.time + 7 * 3600) / 86400);
    const l = bars.filter((b) => b.close > 0 && day(b) <= last).sort((a, b) => a.time - b.time).filter((b, i, a) => !i || day(b) !== day(a[i - 1]));
    return { d: Uint16Array.from(l, day), c: Float32Array.from(l, (b) => b.close), v: Uint8Array.from(l, (b) => (b.volume > 0 ? 1 : 0)) };
  }

  VST.UsSource = UsSource;
  VST.LongCloseSource = LongCloseSource;
  VST.UsCloseSource = UsCloseSource;
  VST.CoinCloseSource = CoinCloseSource;
  VST.MacroSource = MacroSource;
  VST.PowerrankStore = PowerrankStore;
  VST.SnowflakeSource = SnowflakeSource;
  VST.ClockSource = ClockSource;
  VST.DataError = DataError;
  VST.ForeignSource = ForeignSource;
  VST.ForeignHistorySource = ForeignHistorySource;
  VST.TradeHistorySource = TradeHistorySource;
  TradeHistorySource.parse = parseTicks;
  TradeHistorySource.parseProxy = parseProxyTicks;
  VST.FundamentalSource = FundamentalSource;
  VST.MarketSnapshotSource = MarketSnapshotSource;
  VST.TurnoverSource = TurnoverSource;
  VST.MaBreadthSource = MaBreadthSource;
  VST.kvStore = kvStore;
  VST.SectorFlowSource = SectorFlowSource;
  VST.DailyBarCache = DailyBarCache;
  VST.UsBarCache = UsBarCache;
  MarketSnapshotSource.parse = parseVndPrices;
  FundamentalSource.parseVnd = parseVndRatios;
  FundamentalSource.parseVndMulti = parseVndRatiosMulti;
  FundamentalSource.parseTcbs = parseTcbsRatios;
  VST.ValuationHistorySource = ValuationHistorySource;
  ValuationHistorySource.parseTcbs = parseTcbsHistory;
  ValuationHistorySource.parseVnd = parseVndRatioHistory;
  ValuationHistorySource.parseTcbsEval = parseTcbsEvaluation;
  ValuationHistorySource.parseVietcap = parseVietcapVal;
  VST.VndirectSource = VndirectSource;
  VST.BinanceSource = BinanceSource;
  VST.MarketRouter = MarketRouter;
  VST.aggregateBars = { toWeekly: toWeekly, toMonthly: toMonthly };
  VST.SsiBoardFeed = SsiBoardFeed;
  SsiBoardFeed.parse = parseSsi;
  SsiBoardFeed.inferSide = inferSide;
  SsiBoardFeed.snapshot = ssiSnapshot;
  VndirectSource.patchSsi = patchSsi;
  VndirectSource.prototype.snapshot = function (symbols) { return ssiSnapshot(symbols); };
  VST.SsiRealtimeFeed = SsiRealtimeFeed;
  VST.NewsSource = NewsSource;
  VST.preloadNews = preloadNews;
  VST.FeedSource = FeedSource;
  VST.parseSsiQuote = parseSsi;
})();
