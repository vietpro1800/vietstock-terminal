// Radar sự kiện trong phiên (thẻ "Radar" ở trang Tổng quan). Hàm thuần, không DOM, không mạng; chạy được trong Node.
// Đầu vào là từng tin giá realtime của bảng giá SSI (VST.SsiBoardFeed: price, change, vol = KL khớp lệnh cuối,
// totalVol, side 'M' mua chủ động | 'B' bán chủ động, bids/asks 3 bước giá) + mốc nền từ nến ngày (baseline).
// Chỉ thấy sự kiện khi trang đang mở trong giờ giao dịch (không có máy chủ chạy ngầm).
//
// Loại sự kiện (ngưỡng ở VST.config.overview.radar):
//   value  GTGD      giá trị giao dịch lũy kế ≥ levels × GTGD TB 20 phiên quy theo phần phiên đã qua (mỗi mức báo 1 lần/ngày)
//   speed  Tăng/Giảm tốc  giá đổi ≥ pct trong windowMs (so với giá cũ nhất trong cửa sổ)
//   active Chủ động  KL mua (hoặc bán) chủ động ≥ share tổng KL khớp trong windowMs, giá trị ≥ minValue
//   zone   Vùng cầu / Vùng cản  giá đi vào vùng [đáy 20 phiên, + atr × ATR14] / [đỉnh 20 phiên − atr × ATR14, đỉnh]
//   big    Lệnh lớn  một lần khớp có giá trị ≥ max(minValue, dailyShare × GTGD TB 20 phiên), ghi mua/bán chủ động
//   wall   Đỡ giá/Chặn giá (lệnh kê mua/bán lớn)  1 trong 3 bước giá chờ có giá trị ≥ max(minValue, dailyShare × GTGD TB) và KL ≥ ratio × trung vị
//          các bước còn lại; báo khi xuất hiện, khi bị khớp hết (đã có khớp tại/qua mức giá đó) hoặc bị rút.
// Cùng mã + cùng loại (+ hướng) chỉ báo lại sau cooldownMs (lệnh lớn: big.cooldownMs).
(function (root) {
  const VST = root.VST = root.VST || {};

  const LABELS = {
    value: 'GTGD', 'speed-up': 'Tăng tốc', 'speed-down': 'Giảm tốc', 'active-buy': 'Mua chủ động', 'active-sell': 'Bán chủ động',
    'zone-demand': 'Vùng cầu', 'zone-supply': 'Vùng cản', 'big-buy': 'Lệnh lớn', 'big-sell': 'Lệnh lớn', big: 'Lệnh lớn',
    'wall-bid': 'Đỡ giá', 'wall-ask': 'Chặn giá',
  };

  // Mốc nền của một mã từ nến ngày (tăng dần). todayKey: số ngày (giờ VN) của phiên đang giao dịch → bỏ nến hôm nay.
  // → { avgValue (đồng), avgVol, support: [lo, hi], resistance: [lo, hi], atr } hoặc null nếu < n + 1 phiên.
  function baseline(bars, cfg, todayKey) {
    const n = (cfg && cfg.baseDays) || 20;
    if (!Array.isArray(bars)) return null;
    const dayOf = (t) => Math.floor((t + 7 * 3600) / 86400);
    const done = todayKey != null ? bars.filter((b) => dayOf(b.time) < todayKey) : bars.slice();
    if (done.length < n + 1) return null;
    const last = done.slice(-n);
    const avgVol = last.reduce((a, b) => a + (b.volume || 0), 0) / n;
    const avgValue = last.reduce((a, b) => a + (b.volume || 0) * b.close * 1000, 0) / n;
    const k = Math.min(14, done.length - 1);
    let tr = 0;
    for (let i = done.length - k; i < done.length; i++) {
      const b = done[i], pc = done[i - 1].close;
      tr += Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    }
    const atr = tr / k;
    const lo = Math.min.apply(null, last.map((b) => b.low));
    const hi = Math.max.apply(null, last.map((b) => b.high));
    const z = ((cfg && cfg.zone && cfg.zone.atr) || 0.5) * atr;
    return {
      avgValue: avgValue, avgVol: avgVol, atr: atr,
      support: [lo, Math.min(lo + z, hi)], resistance: [Math.max(hi - z, lo), hi],
    };
  }

  // Tỷ lệ thời gian khớp lệnh đã qua trong ngày (0–1) theo giờ VN; sessions = [[phút bắt đầu, phút kết thúc], …].
  function fraction(ms, sessions) {
    const m = ((ms / 1000 + 7 * 3600) % 86400) / 60;
    let done = 0, total = 0;
    (sessions || []).forEach(function (s) {
      total += s[1] - s[0];
      done += Math.max(0, Math.min(m, s[1]) - s[0]);
    });
    return total > 0 ? Math.min(1, done / total) : 1;
  }

  class Radar {
    constructor(cfg) {
      this.cfg = cfg;
      this.base = {};   // mã → baseline
      this.st = {};     // mã → trạng thái realtime
      this.seq = 0;
    }

    setBaseline(symbol, b) { this.base[symbol] = b || null; }

    // Xóa trạng thái trong ngày (gọi khi sang phiên mới).
    reset() { this.st = {}; }

    // q: tin giá SSI; now: mili giây. opts.quiet: chỉ cập nhật trạng thái, không phát sự kiện (ATO/ATC, ngoài giờ).
    // → mảng sự kiện { id, time, symbol, type, kind, label, text }.
    push(q, now, opts) {
      if (!q || !(q.price > 0)) return [];
      const cfg = this.cfg, sym = q.symbol, base = this.base[sym];
      const quiet = !!(opts && opts.quiet);
      let s = this.st[sym];
      const first = !s;
      if (!s) s = this.st[sym] = { ticks: [], trades: [], lastTotal: null, lastPrice: null, walls: {}, fired: {}, valueLevel: 0, tradePrices: [] };
      const out = [];
      const emit = (kind, key, text, cooldown) => {
        if (quiet) return;
        const k = key || kind;
        const cd = cooldown != null ? cooldown : cfg.cooldownMs;
        if (s.fired[k] && now - s.fired[k] < cd) return;
        s.fired[k] = now;
        out.push({ id: ++this.seq, time: now, symbol: sym, type: kind.split('-')[0], kind: kind, label: LABELS[kind] || kind, text: text });
      };
      const price = q.price;

      // --- Khớp lệnh mới (tổng KL tăng) ---
      const total = q.totalVol > 0 ? q.totalVol : null;
      let traded = 0;
      if (total != null) {
        if (s.lastTotal != null && total > s.lastTotal) traded = total - s.lastTotal;
        if (s.lastTotal == null || total >= s.lastTotal) s.lastTotal = total;
      }
      if (traded > 0) {
        const side = q.side === 'M' ? 'buy' : q.side === 'B' ? 'sell' : '';
        s.trades.push({ t: now, vol: traded, value: traded * price * 1000, side: side });
        s.tradePrices.push({ t: now, price: price });
        const tv = q.vol > 0 ? Math.min(q.vol, traded) : traded;
        const tval = tv * price * 1000;
        const bigMin = Math.max(cfg.big.minValue, base ? base.avgValue * cfg.big.dailyShare : 0);
        if (!first && tval >= bigMin) {
          emit(side ? 'big-' + side : 'big', 'big', 'khớp ' + fmtInt(tv) + ' cp giá ' + fmtPrice(price) + ' = ' + fmtBn(tval) + ' tỷ' +
            (side === 'buy' ? ', mua chủ động' : side === 'sell' ? ', bán chủ động' : ''), cfg.big.cooldownMs);
        }
      }
      const tradeCut = now - Math.max(cfg.active.windowMs, cfg.speed.windowMs);
      while (s.trades.length && s.trades[0].t < now - cfg.active.windowMs) s.trades.shift();
      while (s.tradePrices.length > 200 || (s.tradePrices.length && s.tradePrices[0].t < tradeCut)) s.tradePrices.shift();

      // --- GTGD đột biến ---
      if (base && base.avgValue > 0 && total != null) {
        const frac = fraction(now, cfg.sessions);
        const value = total * price * 1000;
        if (frac >= cfg.value.minFraction && value >= cfg.value.minValue) {
          const ratio = value / (base.avgValue * frac);
          let lv = s.valueLevel;
          while (lv < cfg.value.levels.length && ratio >= cfg.value.levels[lv]) lv++;
          if (lv > s.valueLevel) {
            s.valueLevel = lv;
            emit('value', 'value-' + lv, 'giá trị giao dịch gấp ' + fmt1(ratio) + ' lần thường lệ (' + fmtBn(value) + ' tỷ)', 0);
          }
        }
      }

      // --- Tăng / giảm tốc ---
      s.ticks.push({ t: now, price: price });
      while (s.ticks.length && s.ticks[0].t < now - cfg.speed.windowMs) s.ticks.shift();
      if (s.ticks.length > 1) {
        const old = s.ticks[0];
        const chg = price / old.price - 1;
        const mins = Math.max(1, Math.round((now - old.t) / 60000));
        if (Math.abs(chg) >= cfg.speed.pct) {
          emit(chg > 0 ? 'speed-up' : 'speed-down', null, (chg > 0 ? 'tăng ' : 'giảm ') + fmt1(Math.abs(chg) * 100) + '% trong ' + mins + ' phút');
        }
      }

      // --- Mua / bán chủ động áp đảo ---
      if (traded > 0 && s.trades.length) {
        let buy = 0, sell = 0;
        s.trades.forEach(function (t) { if (t.side === 'buy') buy += t.value; else if (t.side === 'sell') sell += t.value; });
        const sum = buy + sell;
        const span = now - s.trades[0].t;
        if (sum >= cfg.active.minValue && span >= cfg.active.windowMs * 0.3) {
          const mins = Math.round(cfg.active.windowMs / 60000);
          if (buy / sum >= cfg.active.share) emit('active-buy', null, 'mua chủ động áp đảo ' + Math.round(buy / sum * 100) + '% trong ' + mins + ' phút (' + fmtBn(sum) + ' tỷ)');
          else if (sell / sum >= cfg.active.share) emit('active-sell', null, 'bán chủ động áp đảo ' + Math.round(sell / sum * 100) + '% trong ' + mins + ' phút (' + fmtBn(sum) + ' tỷ)');
        }
      }

      // --- Vùng cầu / cản ---
      if (base && s.lastPrice != null) {
        const inZ = (z, p) => z && p >= z[0] - 1e-9 && p <= z[1] + 1e-9;
        if (inZ(base.support, price) && !inZ(base.support, s.lastPrice) && s.lastPrice > base.support[1]) {
          emit('zone-demand', null, 'về vùng cầu ' + fmtPrice(base.support[0]) + ' – ' + fmtPrice(base.support[1]));
        }
        if (inZ(base.resistance, price) && !inZ(base.resistance, s.lastPrice) && s.lastPrice < base.resistance[0]) {
          emit('zone-supply', null, 'chạm vùng cản ' + fmtPrice(base.resistance[0]) + ' – ' + fmtPrice(base.resistance[1]));
        }
      }
      s.lastPrice = price;

      // --- Đỡ giá / Chặn giá (lệnh kê mua / bán lớn) ---
      if (Array.isArray(q.bids) && Array.isArray(q.asks)) {
        const levels = [];
        q.bids.forEach((l) => { if (l && l.price > 0 && l.vol > 0) levels.push({ side: 'bid', price: l.price, vol: l.vol }); });
        q.asks.forEach((l) => { if (l && l.price > 0 && l.vol > 0) levels.push({ side: 'ask', price: l.price, vol: l.vol }); });
        const min = Math.max(cfg.wall.minValue, base ? base.avgValue * cfg.wall.dailyShare : 0);
        const walls = {};
        levels.forEach(function (l, i) {
          const others = levels.filter((x, j) => j !== i).map((x) => x.vol).sort((a, b) => a - b);
          const med = others.length ? others[others.length >> 1] : 0;
          const value = l.vol * l.price * 1000;
          if (value >= min && (!med || l.vol >= cfg.wall.ratio * med)) {
            walls[l.side + ':' + l.price] = { side: l.side, price: l.price, vol: l.vol, value: value };
          }
        });
        const bidLo = Math.min.apply(null, levels.filter((l) => l.side === 'bid').map((l) => l.price).concat([Infinity]));
        const askHi = Math.max.apply(null, levels.filter((l) => l.side === 'ask').map((l) => l.price).concat([-Infinity]));
        Object.keys(walls).forEach(function (k) {
          if (s.walls[k] || first) return;
          const w = walls[k];
          emit('wall-' + w.side, 'wall-' + k, 'kê ' + (w.side === 'bid' ? 'mua ' : 'bán ') + fmtInt(w.vol) + ' cp giá ' +
            fmtPrice(w.price) + ' (' + fmtBn(w.value) + ' tỷ)');
        });
        Object.keys(s.walls).forEach(function (k) {
          if (walls[k] || first) return;
          const w = s.walls[k];
          const visible = w.side === 'bid' ? w.price >= bidLo : w.price <= askHi;
          const hit = s.tradePrices.some((t) => t.t >= w.seen && (w.side === 'bid' ? t.price <= w.price : t.price >= w.price)) ||
            (w.side === 'bid' ? price <= w.price : price >= w.price);
          if (!visible && !hit) return; // chỉ trôi ra ngoài 3 bước giá đang thấy
          emit('wall-' + w.side, 'wallgone-' + k, (w.side === 'bid' ? 'kê mua ' : 'kê bán ') + fmtPrice(w.price) +
            (hit ? (w.side === 'bid' ? ' đã bị đánh hết' : ' đã bị ăn hết') : ' đã bị hủy'));
        });
        Object.keys(walls).forEach(function (k) { walls[k].seen = s.walls[k] ? s.walls[k].seen : now; });
        s.walls = walls;
      }
      return out;
    }
  }

  function fmtNum(v, d) { return v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fmt1(v) { return fmtNum(v, 1); }
  function fmtBn(v) { return fmtNum(v / 1e9, v >= 1e11 ? 0 : 1); }
  function fmtInt(v) { return Math.round(v).toLocaleString('vi-VN'); }
  function fmtPrice(v) { return fmtNum(v, 2); }

  VST.radar = { Radar: Radar, baseline: baseline, fraction: fraction, LABELS: LABELS };
})(typeof window !== 'undefined' ? window : globalThis);
