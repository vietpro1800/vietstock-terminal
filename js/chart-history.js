// Nến cũ cho Đồ thị kỹ thuật (VST.ChartHistory): mở đồ thị chỉ tải khoảng ngắn của khung (VST.config.timeframes[].days) cho nhanh,
// kéo / thu nhỏ về bên trái tới nến đầu thì tải tiếp nến cũ hơn, tới khi nguồn hết số. Không gọi mạng ở đây: hỏi qua source.getHistory
// (đoạn mới nhất) và source.getOlder (đoạn cũ hơn, js/data.js). Nến đã tải giữ trong bộ nhớ trang, dùng chung mọi ô; lượt tự làm mới 30 giây chỉ thay đoạn cuối.
(function () {
  'use strict';
  const VST = window.VST = window.VST || {};
  const DAY = 86400;
  const KEEP = 24;          // số bộ mã + khung giữ trong bộ nhớ
  const MAX_INTRA = 40000;  // trần số nến khung phút / giờ của một mã (coin có nến phút nhiều năm)
  const GAP_DAYS = 15;      // nến phút đứt quá ngần này ngày = hết đoạn liền mạch (nghỉ Tết dài nhất khoảng 10 ngày)

  // Khung nào dùng chung một bộ nến gốc (khung tùy chỉnh "2h", "3d" gộp từ khung gốc sau khi ghép).
  function tfId(tf) { return tf.aggregate || tf.resolution || 'D'; }
  function isIntra(tf) { return !tf.aggregate && !!tf.resolution && tf.resolution !== 'D'; }

  // Vị trí nến đầu tiên có time ≥ t.
  function lower(bars, t) {
    let lo = 0, hi = bars.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].time < t) lo = m + 1; else hi = m; }
    return lo;
  }

  // Ghép đoạn đang giữ (cũ, dài) với đoạn vừa tải (mới, ngắn). Nến đầu của đoạn mới có thể là tuần / tháng thiếu ngày nên lấy bản đang giữ,
  // từ nến thứ hai trở đi lấy bản mới. Trả null khi không nối được: hở giữa hai đoạn, hoặc giá đã điều chỉnh lại (cổ tức, chia tách).
  function join(held, base) {
    if (!held || !held.length) return base || [];
    if (!base || !base.length) return held;
    if (base.length < 2) {
      const i = lower(held, base[0].time);
      return i < held.length && held[i].time === base[0].time ? held.slice(0, i).concat(base) : null;
    }
    const j = lower(held, base[1].time);
    if (j >= held.length || held[j].time !== base[1].time) return null;
    const a = held[j].close, b = base[1].close;
    if (held.length > j + 1 && !(Math.abs(a - b) <= Math.abs(b) * 0.005)) return null;
    return held.slice(0, j).concat(base.slice(1));
  }

  // Bỏ phần nến phút trước chỗ đứt gần nhất: nguồn chỉ giữ liền mạch vài tháng, xa hơn còn vài ngày lẻ có giá chưa điều chỉnh.
  // next = thời điểm nến ngay sau đoạn này. Trả { bars, cut: có chỗ đứt }.
  function cutGap(bars, next, gapDays) {
    const gap = (gapDays || GAP_DAYS) * DAY;
    let t = next;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (t - bars[i].time > gap) return { bars: bars.slice(i + 1), cut: true };
      t = bars[i].time;
    }
    return { bars: bars, cut: false };
  }

  // Bỏ nến không có giao dịch thật của nguồn cũ: phiên có giá đóng cửa nhưng mở / cao / thấp = 0 (ngày trước khi lên sàn, vd. HPG 17/10 – 14/11/2007),
  // đoạn đầu chưa khớp lệnh. Sửa cao / thấp không bao hết giá mở / đóng.
  function cleanDaily(bars) {
    const out = [];
    (bars || []).forEach(function (b) {
      if (!(b.close > 0 && b.open > 0 && b.high > 0 && b.low > 0)) return;
      if (!out.length && !(b.volume > 0)) return;
      const hi = Math.max(b.high, b.open, b.close), lo = Math.min(b.low, b.open, b.close);
      out.push({ time: b.time, open: b.open, high: hi, low: lo, close: b.close, volume: b.volume > 0 ? b.volume : 0 });
    });
    return out;
  }

  function median(a) { const s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // Nối nến ngày của nguồn cũ (old, từ ngày lên sàn) vào trước nến nguồn chính (base). Hai nguồn điều chỉnh giá có thể khác nhau nên so các phiên trùng
  // sát chỗ nối: tỷ lệ phải đều, lấy tỷ lệ đó nhân vào đoạn cũ. Không đủ phiên trùng, tỷ lệ loạn, hoặc hở quá lâu thì không nối (không để bậc giá giả).
  // Trả { bars, n: số nến thêm, ratio, vol, why: lý do không nối }.
  const SPLICE = { look: 30, min: 8, spread: 0.02, near: 0.004, gapDays: 45 };
  function splice(base, old) {
    const none = function (why, more) { return Object.assign({ bars: base, n: 0, why: why }, more || {}); };
    if (!base || !base.length) return none('trống');
    const list = cleanDaily(old), dayOf = function (b) { return Math.floor(b.time / DAY); };
    const d0 = dayOf(base[0]), head = list.filter(function (b) { return dayOf(b) < d0; });
    if (!head.length) return none('không cũ hơn');
    const by = new Map(); list.forEach(function (b) { by.set(dayOf(b), b); });
    const ps = [], vs = [];
    for (let i = 0; i < base.length && ps.length < SPLICE.look; i++) {
      const o = by.get(dayOf(base[i]));
      if (!o || !(base[i].close > 0)) continue;
      ps.push(base[i].close / o.close);
      if (o.volume > 0 && base[i].volume > 0) vs.push(base[i].volume / o.volume);
    }
    if (ps.length < SPLICE.min) return none('ít phiên trùng', { common: ps.length });
    let ratio = median(ps);
    const good = ps.filter(function (r) { return Math.abs(r / ratio - 1) <= SPLICE.spread; }).length;
    if (good < ps.length * 0.8 || Math.abs(median(ps.slice(0, 5)) / ratio - 1) > SPLICE.spread) return none('tỷ lệ không đều', { ratio: ratio, common: ps.length });
    const gap = d0 - dayOf(head[head.length - 1]);
    if (gap > SPLICE.gapDays) return none('hở ' + gap + ' ngày', { ratio: ratio });
    if (Math.abs(ratio - 1) <= SPLICE.near) ratio = 1;
    let vol = vs.length >= SPLICE.min ? median(vs) : 1;
    if (Math.abs(vol - 1) <= 0.1) vol = 1;
    const off = base[0].time - d0 * DAY; // cùng giờ trong ngày với nguồn chính
    const add = head.map(function (b) {
      return { time: dayOf(b) * DAY + off, open: b.open * ratio, high: b.high * ratio, low: b.low * ratio, close: b.close * ratio, volume: Math.round(b.volume * vol) };
    });
    return { bars: add.concat(base), n: add.length, ratio: ratio, vol: vol };
  }

  class ChartHistory {
    constructor(source, opts) {
      this.source = source;
      this.max = (opts && opts.max) || MAX_INTRA;
      this.map = new Map(); // 'MÃ|khung' → { bars, more, full: đã hết vì chạm trần, wait }
    }

    _key(symbol, tf) { return symbol + '|' + tfId(tf); }

    _put(key, e) {
      this.map.delete(key);
      this.map.set(key, e);
      while (this.map.size > KEEP) this.map.delete(this.map.keys().next().value);
      return e;
    }

    // Nến mới nhất, kèm phần cũ đã tải trước đó của mã + khung này.
    async get(symbol, tf) {
      const base = await this.source.getHistory(symbol, tf);
      const key = this._key(symbol, tf), e = this.map.get(key);
      const bars = e && base.length ? join(e.bars, base) : null;
      if (bars) { e.bars = bars; return this._put(key, e).bars; }
      return this._put(key, { bars: base, more: !!this.source.getOlder && base.length > 0, capped: false, wait: null }).bars;
    }

    // Tải thêm một đoạn cũ hơn. before = thời điểm (giây) nến đầu biểu đồ đang có; phần đã giữ còn cũ hơn mốc này thì trả ngay.
    // Trả { bars: cả chuỗi, more: còn tải được nữa, capped: dừng vì chạm trần số nến }. Lỗi mạng thì báo lỗi, gọi lại được.
    async older(symbol, tf, before) {
      const key = this._key(symbol, tf);
      let e = this.map.get(key);
      if (!e) { await this.get(symbol, tf); e = this.map.get(key); }
      if (e.more && !(before != null && e.bars.length && e.bars[0].time < before)) {
        if (!e.wait) e.wait = this._step(symbol, tf, e).finally(function () { e.wait = null; });
        await e.wait;
      }
      return { bars: e.bars, more: e.more, capped: e.capped };
    }

    async _step(symbol, tf, e) {
      const first = e.bars[0].time;
      const got = await this.source.getOlder(symbol, tf, e.bars);
      const old = (got && got.bars) || [];
      let bars;
      if (got && got.full) bars = join(old, e.bars) || (old.length && old[0].time < first ? old : e.bars); // cả chuỗi tải lại một lượt
      else { const k = lower(old, e.bars[0].time); bars = k ? old.slice(0, k).concat(e.bars) : e.bars; }
      e.more = !!(got && got.more) && bars[0].time < first;
      if (isIntra(tf) && bars.length >= this.max) { if (e.more) e.capped = true; e.more = false; }
      e.bars = bars;
    }

    // Tải tới khi có nến ở mốc t (giây) hoặc nguồn hết số.
    async since(symbol, tf, t) {
      let r = { bars: await this.get(symbol, tf) };
      for (let i = 0; i < 60; i++) {
        if (!r.bars.length || r.bars[0].time <= t) break;
        r = await this.older(symbol, tf, r.bars[0].time);
        if (!r.more) break;
      }
      return r.bars;
    }
  }

  ChartHistory.join = join;
  ChartHistory.cutGap = cutGap;
  ChartHistory.cleanDaily = cleanDaily;
  ChartHistory.splice = splice;
  ChartHistory.isIntra = isIntra;
  ChartHistory.GAP_DAYS = GAP_DAYS;
  VST.ChartHistory = ChartHistory;
})();
