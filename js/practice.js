// Luyện đọc đồ thị – phần tập vào lệnh (VST.practice): hàm thuần, không DOM, không mạng; chạy được trong Node.
// Lấy một đoạn quá khứ của một mã, giấu tên và ngày, đi từng phiên; người tập đặt lệnh mua bán giả.
//
// Chống lộ tương lai: trang chỉ đưa cho biểu đồ kết quả của view(s) = các nến tới phiên hiện tại, thời gian đã bỏ. Giá được nhân một hệ số
// ngẫu nhiên (scale) để không đoán ra mã qua mức giá; mọi tỷ lệ % giữ nguyên.
//
// Luật khớp lệnh theo Backtest / Quant của web (VST.backtest: phí mua, phí bán, thuế bán, lô 100, T+2):
//   - đặt lệnh sau khi xem nến phiên i → khớp ở giá MỞ CỬA phiên i+1, cộng trượt giá;
//   - mở cửa ở giá trần thì không mua được, cả phiên nằm sàn thì không bán được;
//   - cổ phiếu về chiều T+2: phiên sớm nhất bán được thì khớp giá đóng cửa của phiên đó;
//   - cắt lỗ / chốt lời là mức giá, xét trong phiên: mở cửa đã vượt mức thì khớp giá mở cửa; một phiên chạm cả hai thì tính là cắt lỗ;
//     chạm cắt lỗ khi hàng chưa về thì bán ở phiên đầu tiên bán được.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const bt = () => VST.backtest;
  const KEY = 'vst.practice.v1';
  const RUN_MAX = 300;
  const TOL = 0.004; // sai số khi so với giá trần / sàn (làm tròn bước giá)

  function rng(a) {
    a = a | 0;
    return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }

  // ---------- Chọn đoạn tập ----------

  // Đoạn [start, end] (chỉ số nến người tập phải đi qua) có ít nhất `warm` nến phía trước. Bỏ đoạn: thanh khoản thấp, nhiều phiên không khớp,
  // giá nhảy bất thường (chia tách chưa điều chỉnh), giá gần như không chạy. Trả về null khi không tìm được.
  function pickWindow(bars, o) {
    o = Object.assign({ warm: 200, len: 60, minValue: 5, jump: 0.17, tail: 12, tries: 60, rnd: Math.random }, o || {});
    const n = bars.length, a = o.warm, b = n - o.len - o.tail;
    if (b < a) return null;
    for (let k = 0; k < o.tries; k++) {
      const s = a + Math.floor(o.rnd() * (b - a + 1)), e = s + o.len - 1;
      if (goodWindow(bars, s, e, o)) return { start: s, end: e };
    }
    return null;
  }
  function goodWindow(bars, s, e, o) {
    let zero = 0, val = 0, lo = Infinity, hi = 0;
    for (let i = Math.max(1, s - 120); i <= e; i++) {
      const b = bars[i];
      if (!(b.close > 0) || !(b.open > 0) || !(b.low > 0) || Math.abs(b.close / bars[i - 1].close - 1) > o.jump) return false;
      if (o.minValue > 0 && !(b.volume > 0)) zero++;
      if (i >= s - 20 && i < s) val += b.close * b.volume / 1e6;
      if (i >= s) { lo = Math.min(lo, b.low); hi = Math.max(hi, b.high); }
    }
    return zero <= 3 && (!o.minValue || val / 20 >= o.minValue) && hi / lo - 1 >= (o.minRange == null ? 0.06 : o.minRange);
  }

  // Hệ số đưa giá đóng cửa trước khi bắt đầu về một mức ngẫu nhiên 12–60 (nghìn đồng).
  function scaleFor(price, rnd) { return (12 + 48 * (rnd || Math.random)()) / price; }

  // ---------- Bài tập ----------

  // o: { bars, start, end, scale, capital, costs, band (biên độ, 0 = không có trần sàn), slip, symbol }
  function create(o) {
    const f = o.scale || 1;
    const bars = o.bars.map((b) => ({ time: b.time, open: b.open * f, high: b.high * f, low: b.low * f, close: b.close * f, volume: b.volume || 0 }));
    const costs = Object.assign({}, bt().DEFAULT_COSTS, o.costs || {});
    const s = {
      symbol: o.symbol || '', bars: bars, start: o.start, end: o.end, i: o.start - 1, scale: f,
      capital: o.capital || 1e8, costs: costs, band: o.band || 0, slip: o.slip == null ? 0.001 : o.slip,
      cash: o.capital || 1e8, pos: null, buy: null, sell: null, stop: null, target: null, due: null,
      trades: [], marks: [], equity: [], notes: [], fees: 0, done: false, held: 0,
    };
    s.equity.push(s.capital);
    return s;
  }

  // Chỉ các nến người tập được thấy, không có thời gian: { n, o, h, l, c, v } + nến bắt đầu (gốc 0 của trục).
  function view(s) {
    const n = s.i + 1, d = { n: n, start: s.start, o: new Array(n), h: new Array(n), l: new Array(n), c: new Array(n), v: new Array(n) };
    for (let k = 0; k < n; k++) { const b = s.bars[k]; d.o[k] = b.open; d.h[k] = b.high; d.l[k] = b.low; d.c[k] = b.close; d.v[k] = b.volume; }
    return d;
  }
  const last = (s) => s.bars[s.i];
  const shares = (s) => (s.pos ? s.pos.lots.reduce((a, q) => a + q.shares, 0) : 0);
  // Số cổ phiếu đã về ở phiên k.
  const settled = (s, k) => (s.pos ? s.pos.lots.reduce((a, q) => a + (k - q.index >= s.costs.settleDays ? q.shares : 0), 0) : 0);
  // Số cổ phiếu đã về trước phiên k (bán được từ giá mở cửa); phần còn lại của settled() vừa về chiều phiên k.
  const ago = (s, k) => (s.pos ? s.pos.lots.reduce((a, q) => a + (k - q.index > s.costs.settleDays || !s.costs.settleDays ? q.shares : 0), 0) : 0);
  function value(s) { return s.cash + shares(s) * last(s).close * s.costs.unit; }

  // Đặt lệnh mua cho phiên sau: { frac } phần tiền mặt, hoặc { shares }. Có thể kèm stop, target.
  function orderBuy(s, q) {
    if (s.done) return 'Bài đã xong.';
    const px = last(s).close * (1 + s.slip), max = bt().maxShares(s.cash, px, s.costs);
    const lot = s.costs.lotSize;
    let want = q.shares != null ? Math.floor(q.shares / lot) * lot : q.frac >= 1 ? max : Math.floor(max * q.frac / lot) * lot;
    if (!(want > 0)) return max > 0 ? 'Số tiền này chưa đủ mua một lô ' + lot + ' cổ phiếu.' : 'Hết tiền mặt.';
    if (want > max) want = max;
    s.buy = { shares: want, all: q.frac >= 1 };
    return null;
  }
  // Đặt lệnh bán cho phiên sau: phần số cổ phiếu đang giữ.
  function orderSell(s, frac) {
    if (s.done) return 'Bài đã xong.';
    if (!s.pos) return 'Chưa giữ cổ phiếu nào.';
    const lot = s.costs.lotSize, all = shares(s);
    if (!settled(s, s.i + 1)) return 'Cổ phiếu chưa về, sớm nhất bán được sau ' + waitOf(s) + ' phiên nữa.';
    s.sell = { shares: frac >= 1 ? all : Math.max(lot, Math.round(all * frac / lot) * lot), reason: 'manual' };
    return null;
  }
  // Số phiên nữa thì lô mua đầu tiên bán được (tính từ phiên kế tiếp = 1).
  function waitOf(s) { return s.pos ? Math.max(1, s.pos.lots[0].index + s.costs.settleDays - s.i) : 0; }
  function cancel(s) { s.buy = null; s.sell = null; }

  // Đặt mức cắt lỗ / chốt lời (null = bỏ). Cắt lỗ phải dưới, chốt lời phải trên giá hiện tại.
  function setStop(s, p) {
    const c = last(s).close;
    if (p != null && !(p > 0 && p < c)) return 'Cắt lỗ phải thấp hơn giá hiện tại.';
    if (s.pos && s.pos.stop0 == null && p != null) s.pos.stop0 = p;
    if (s.pos && s.stop != null && (p == null || p < s.stop - 1e-9) && c < s.pos.avg) s.pos.loosened++; // nới cắt lỗ khi đang lỗ
    s.stop = p;
    if (s.due === 'stop') s.due = null;
    return null;
  }
  function setTarget(s, p) {
    if (p != null && !(p > last(s).close)) return 'Chốt lời phải cao hơn giá hiện tại.';
    s.target = p;
    if (s.due === 'target') s.due = null;
    return null;
  }

  function doBuy(s, k, px, n) {
    const c = bt().buyCost(px, n, s.costs);
    s.cash -= c.total; s.fees += c.fee;
    if (!s.pos) {
      const b = s.bars;
      s.pos = { index: k, lots: [], bought: 0, cost: 0, proceeds: 0, avg: 0, entry: px, hi: px, lo: px, stop0: s.stop, adds: 0, addLoss: 0, loosened: 0, eq: s.equity[s.equity.length - 1], setup: setupAt(b, k - 1) };
    } else { s.pos.adds++; if (px < s.pos.avg) s.pos.addLoss++; }
    const p = s.pos, old = shares(s);
    p.avg = (p.avg * old + px * n) / (old + n);
    p.lots.push({ index: k, shares: n });
    p.bought += n; p.cost += c.total;
    s.marks.push({ i: k, side: 'buy', price: px, shares: n });
    s.notes.push({ i: k, kind: 'buy', text: 'Mua ' + num(n) + ' cp giá ' + price(px) });
  }

  // Bán tối đa n cổ phiếu đã về ở phiên k, vào trước bán trước.
  function doSell(s, k, px, n, reason, force) {
    let left = n, sold = 0;
    s.pos.lots.forEach(function (q) {
      if (!left || (!force && k - q.index < s.costs.settleDays)) return;
      const x = Math.min(left, q.shares);
      q.shares -= x; left -= x; sold += x;
    });
    if (!sold) return 0;
    s.pos.lots = s.pos.lots.filter((q) => q.shares > 0);
    const r = bt().sellProceeds(px, sold, s.costs);
    s.cash += r.net; s.fees += r.fee + r.tax;
    s.pos.proceeds += r.net;
    s.marks.push({ i: k, side: 'sell', price: px, shares: sold, reason: reason });
    s.notes.push({ i: k, kind: reason, text: REASON[reason] + ' ' + num(sold) + ' cp giá ' + price(px) });
    if (!s.pos.lots.length) {
      const p = s.pos, risk = p.stop0 != null && p.stop0 < p.entry ? (p.entry - p.stop0) * p.bought * s.costs.unit : null;
      s.trades.push({
        entryIndex: p.index, exitIndex: k, entry: p.entry, avg: p.avg, exit: px, shares: p.bought, cost: p.cost, pnl: p.proceeds - p.cost, pct: p.proceeds / p.cost - 1,
        sessions: k - p.index, reason: reason, stop0: p.stop0, risk: risk, r: risk ? (p.proceeds - p.cost) / risk : null,
        mfe: p.hi / p.avg - 1, mae: p.lo / p.avg - 1, adds: p.adds, addLoss: p.addLoss, loosened: p.loosened, setup: p.setup, equity: p.eq,
      });
      s.pos = null; s.stop = null; s.target = null; s.due = null; s.sell = null;
    }
    return sold;
  }

  const REASON = { manual: 'Bán', stop: 'Cắt lỗ', target: 'Chốt lời', end: 'Hết bài, bán' };

  // Đi thêm một phiên. Trả về { bar, notes: các việc xảy ra trong phiên }.
  function step(s) {
    if (s.done) return null;
    const from = s.notes.length;
    const k = ++s.i, b = s.bars[k], prev = s.bars[k - 1].close;
    const band = s.band && typeof s.band === 'object' ? (b.time >= s.band.cut ? s.band.after : s.band.before) : s.band; // mã đổi sàn: biên độ theo ngày
    const up = band ? prev * (1 + band) * (1 - TOL) : Infinity, dn = band ? prev * (1 - band) * (1 + TOL) : 0;
    const locked = !!dn && b.high <= dn; // cả phiên nằm sàn: không ai mua
    const slipS = 1 - s.slip;

    // 1) Bán ở giá mở cửa (hàng đã về từ trước) hoặc giá đóng cửa (hàng vừa về chiều nay).
    const old = ago(s, k);
    let closeSell = 0, closeReason = null;
    if (s.pos && s.due && !s.sell) s.sell = { shares: shares(s), reason: s.due };
    if (s.pos && s.sell && settled(s, k)) {
      if (locked) s.notes.push({ i: k, kind: 'warn', text: 'Nằm sàn cả phiên, không bán được' });
      else {
        const now = Math.min(s.sell.shares, old), rest = Math.min(s.sell.shares - now, settled(s, k) - old), why = s.sell.reason;
        s.sell = null;
        if (now) doSell(s, k, b.open * slipS, now, why);
        if (rest > 0) { closeSell = rest; closeReason = why; }
      }
    }
    // 2) Mua ở giá mở cửa.
    if (s.buy) {
      if (b.open >= up) s.notes.push({ i: k, kind: 'warn', text: 'Mở cửa giá trần, không mua được' });
      else {
        const px = b.open * (1 + s.slip), max = bt().maxShares(s.cash, px, s.costs), n = s.buy.all ? max : Math.min(max, s.buy.shares);
        if (n > 0) doBuy(s, k, px, n); else s.notes.push({ i: k, kind: 'warn', text: 'Giá mở cửa cao hơn dự tính, không đủ tiền mua' });
      }
      s.buy = null;
    }
    // 3) Cắt lỗ / chốt lời trong phiên.
    if (s.pos) {
      s.pos.hi = Math.max(s.pos.hi, b.high); s.pos.lo = Math.min(s.pos.lo, b.low);
      const fresh = s.pos.index === k; // vừa mua đầu phiên: vẫn theo dõi mức giá nhưng hàng chưa về
      const hitS = s.stop != null && b.low <= s.stop, hitT = s.target != null && b.high >= s.target;
      if ((hitS || hitT) && !closeSell) {
        const why = hitS ? 'stop' : 'target', lv = hitS ? s.stop : s.target;
        const ready = settled(s, k), early = ago(s, k);
        if (!ready || locked) {
          if (s.costs.settleDays || locked) {
            s.due = why;
            s.notes.push({ i: k, kind: 'warn', text: 'Chạm mức ' + (hitS ? 'cắt lỗ' : 'chốt lời') + (locked ? ' nhưng nằm sàn, chưa bán được' : ' nhưng cổ phiếu chưa về' + (fresh ? '' : ', bán khi về')) });
          }
        } else {
          const px = hitS ? Math.min(lv, b.open) : Math.max(lv, b.open);
          if (early) doSell(s, k, px * slipS, early, why);
          if (s.pos && settled(s, k)) { closeSell = settled(s, k); closeReason = why; }
          if (s.pos && !closeSell) s.due = why;
          if (s.pos && closeSell && closeSell < shares(s)) s.due = why;
        }
      }
    }
    // 4) Bán hàng vừa về chiều T+2 ở giá đóng cửa.
    if (closeSell && s.pos) doSell(s, k, b.close * slipS, closeSell, closeReason);
    if (s.pos) s.held++;
    // 5) Hết bài: bán nốt ở giá đóng cửa để so sánh công bằng.
    if (k >= s.end) {
      if (s.pos) doSell(s, k, b.close * slipS, shares(s), 'end', true);
      s.buy = s.sell = null; s.done = true;
    }
    s.equity.push(value(s));
    return { bar: b, notes: s.notes.slice(from) };
  }

  // Bỏ dở: dừng ở phiên hiện tại, bán nốt ở giá đóng cửa.
  function finish(s) {
    if (s.done) return;
    s.end = Math.max(s.start, s.i);
    if (s.i < s.start) { step(s); return; }
    if (s.pos) { doSell(s, s.i, last(s).close * (1 - s.slip), shares(s), 'end', true); s.equity[s.equity.length - 1] = s.cash; }
    s.buy = s.sell = null; s.done = true;
  }

  // ---------- Kết quả ----------

  const mean = (a, k) => { let x = 0; for (let j = k; j < a.length; j++) x += a[j]; return x / (a.length - k); };
  function smaAt(b, i, p) { if (i < p - 1) return null; let x = 0; for (let k = i - p + 1; k <= i; k++) x += b[k].close; return x / p; }
  // Bối cảnh lúc quyết định mua (theo nến đã thấy): cách MA20, MA50 đang lên hay xuống.
  function setupAt(b, i) {
    const m20 = smaAt(b, i, 20), m50 = smaAt(b, i, 50), m50p = smaAt(b, i - 10, 50), c = b[i].close;
    return { over20: m20 ? c / m20 - 1 : null, over50: m50 ? c / m50 - 1 : null, up50: m50 && m50p ? m50 > m50p : null };
  }

  function drawdown(eq) { let top = -Infinity, dd = 0; eq.forEach((v) => { top = Math.max(top, v); dd = Math.max(dd, 1 - v / top); }); return dd; }

  // Mua hết tiền ở giá mở cửa phiên đầu, giữ tới phiên cuối rồi bán (cùng phí, thuế, trượt giá).
  function holdCurve(s) {
    const px = s.bars[s.start].open * (1 + s.slip), n = bt().maxShares(s.capital, px, s.costs), c = bt().buyCost(px, n, s.costs), cash = s.capital - c.total;
    const out = [s.capital];
    for (let k = s.start; k <= s.end; k++) out.push(cash + (k === s.end ? bt().sellProceeds(s.bars[k].close * (1 - s.slip), n, s.costs).net : n * s.bars[k].close * s.costs.unit));
    return out;
  }

  function result(s) {
    const hold = holdCurve(s), t = s.trades, win = t.filter((x) => x.pnl > 0), lose = t.filter((x) => x.pnl <= 0);
    const gp = win.reduce((a, x) => a + x.pnl, 0), gl = -lose.reduce((a, x) => a + x.pnl, 0);
    const r = {
      ret: s.equity[s.equity.length - 1] / s.capital - 1, hold: hold[hold.length - 1] / s.capital - 1, holdCurve: hold, dd: drawdown(s.equity), holdDd: drawdown(hold),
      trades: t.length, wins: win.length, gp: gp / s.capital, gl: gl / s.capital, pf: gl > 0 ? gp / gl : null,
      avgWin: win.length ? win.reduce((a, x) => a + x.pct, 0) / win.length : null, avgLoss: lose.length ? lose.reduce((a, x) => a + x.pct, 0) / lose.length : null,
      exposure: s.held / (s.end - s.start + 1), fees: s.fees / s.capital, len: s.end - s.start + 1,
      from: s.bars[s.start].time, to: s.bars[s.end].time,
    };
    r.excess = r.ret - r.hold;
    r.tips = review(s, r);
    return r;
  }

  // Nhận xét theo luật cố định, chỉ từ việc đã làm và giá thật. Mỗi mục { id, good, n, text }.
  const FLAGS = {
    noStop: 'Vào lệnh không đặt cắt lỗ', bigLoss: 'Để một lệnh lỗ quá 8%', bigRisk: 'Rủi ro một lệnh quá 2% vốn', loosen: 'Nới cắt lỗ khi đang lỗ', addLoss: 'Mua thêm khi đang lỗ',
    chase: 'Mua đuổi khi giá đã xa MA20', against: 'Mua ngược xu hướng (dưới MA50 đang xuống)', early: 'Bán non', giveBack: 'Để lãi lớn thành lỗ', over: 'Vào ra quá nhiều',
  };
  const P0 = (v) => Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0).replace('.', ',') + '%';
  function review(s, r) {
    const t = s.trades, b = s.bars, out = [];
    const add = (id, good, n, text) => out.push({ id: id, good: good, n: n, text: text });
    if (!t.length) {
      add('none', r.hold <= 0, 1, r.hold <= 0 ? 'Đứng ngoài là đúng: mua và giữ đoạn này lỗ ' + P0(r.hold) + '.' : 'Không vào lệnh nào, trong khi mua và giữ đoạn này lãi ' + P0(r.hold) + '.');
      return out;
    }
    const cnt = (f) => t.filter(f), of = (l) => (t.length === 1 ? 'Lệnh này ' : l.length + '/' + t.length + ' lệnh ');
    let l = cnt((x) => x.stop0 == null);
    if (l.length) add('noStop', false, l.length, of(l) + 'không đặt cắt lỗ. Đặt trước khi mua thì biết mình có thể mất bao nhiêu.');
    else add('stop', true, t.length, 'Lệnh nào cũng có cắt lỗ.');
    l = cnt((x) => x.pct <= -0.08);
    if (l.length) add('bigLoss', false, l.length, of(l) + 'lỗ quá 8% (nặng nhất ' + P0(Math.min.apply(null, l.map((x) => x.pct))) + ').');
    l = cnt((x) => x.risk && x.risk > 0.02 * x.equity * 1.05);
    if (l.length) add('bigRisk', false, l.length, of(l) + 'chịu rủi ro hơn 2% vốn nếu chạm cắt lỗ. Mua ít lại hoặc chọn điểm mua gần cắt lỗ hơn.');
    l = cnt((x) => x.loosened);
    if (l.length) add('loosen', false, l.length, 'Hạ hoặc bỏ mức cắt lỗ khi đang lỗ ở ' + l.length + ' lệnh.');
    l = cnt((x) => x.addLoss);
    if (l.length) add('addLoss', false, l.length, 'Mua thêm khi đang lỗ ở ' + l.length + ' lệnh.');
    l = cnt((x) => x.setup.over20 != null && x.setup.over20 > 0.1);
    if (l.length) add('chase', false, l.length, of(l) + 'mua khi giá đã cao hơn MA20 quá 10%.');
    l = cnt((x) => x.setup.over50 != null && x.setup.over50 < 0 && x.setup.up50 === false);
    if (l.length) add('against', false, l.length, of(l) + 'mua khi giá dưới MA50 và MA50 đang đi xuống.');
    // Bán non: sau khi bán chủ động, trong 10 phiên giá đóng cửa còn cao hơn giá bán ≥ 5%.
    l = cnt(function (x) {
      if (x.reason !== 'manual' && x.reason !== 'target') return false;
      let m = 0;
      for (let k = x.exitIndex + 1; k <= Math.min(b.length - 1, x.exitIndex + 10); k++) m = Math.max(m, b[k].close);
      x.after = m ? m / x.exit - 1 : null;
      return x.after != null && x.after >= 0.05;
    });
    if (l.length) add('early', false, l.length, of(l) + 'bán non: trong 10 phiên sau giá còn lên thêm tới ' + P0(Math.max.apply(null, l.map((x) => x.after))) + '.');
    l = cnt((x) => x.mfe >= 0.08 && x.pct <= 0);
    if (l.length) add('giveBack', false, l.length, of(l) + 'từng lãi hơn 8% rồi đóng ở mức lỗ. Dời cắt lỗ lên theo giá sẽ giữ được một phần.');
    if (t.length > Math.max(3, r.len / 8)) add('over', false, 1, t.length + ' lệnh trong ' + r.len + ' phiên, phí và thuế ăn mất ' + P0(r.fees) + ' vốn.');
    if (r.avgWin != null && r.avgLoss != null && r.avgWin > 1.8 * -r.avgLoss) add('rr', true, 1, 'Lãi trung bình ' + P0(r.avgWin) + ', lỗ trung bình ' + P0(r.avgLoss) + ': lãi lớn hơn lỗ nhiều.');
    if (r.hold < -0.05 && r.ret > r.hold / 2) add('avoid', true, 1, 'Tránh được phần lớn đợt giảm ' + P0(r.hold) + '.');
    return out.sort((x, y) => x.good - y.good);
  }

  // ---------- Thành tích qua nhiều bài ----------

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  function cleanRuns(list) {
    return (Array.isArray(list) ? list : []).filter((x) => x && isNum(x.at) && isNum(x.ret) && isNum(x.hold) && typeof x.sym === 'string').slice(-RUN_MAX);
  }
  function pack(s, r, at) {
    const f = {};
    r.tips.forEach((x) => { if (!x.good && FLAGS[x.id]) f[x.id] = x.n; });
    return { at: at || Date.now(), sym: s.symbol, from: r.from, to: r.to, len: r.len, ret: r.ret, hold: r.hold, dd: r.dd, trades: r.trades, wins: r.wins, gp: r.gp, gl: r.gl, flags: f, mode: s.mode || '' };
  }
  // Tổng hợp nhiều bài: chênh lệch so với mua và giữ kèm kiểm định t; dưới 20 bài thì chưa kết luận.
  function stats(runs) {
    const n = runs.length;
    if (!n) return null;
    const ex = runs.map((x) => x.ret - x.hold), m = mean(ex, 0);
    const sd = n > 1 ? Math.sqrt(ex.reduce((a, x) => a + (x - m) * (x - m), 0) / (n - 1)) : 0;
    const trades = runs.reduce((a, x) => a + (x.trades || 0), 0), wins = runs.reduce((a, x) => a + (x.wins || 0), 0);
    const gp = runs.reduce((a, x) => a + (x.gp || 0), 0), gl = runs.reduce((a, x) => a + (x.gl || 0), 0);
    const flags = {};
    runs.forEach((x) => Object.keys(x.flags || {}).forEach((k) => { if (FLAGS[k]) flags[k] = (flags[k] || 0) + 1; }));
    const t = sd > 0 ? m / (sd / Math.sqrt(n)) : 0;
    return {
      n: n, ret: mean(runs.map((x) => x.ret), 0), hold: mean(runs.map((x) => x.hold), 0), excess: m, t: t, beat: ex.filter((x) => x > 0).length / n, plus: runs.filter((x) => x.ret > 0).length / n,
      dd: mean(runs.map((x) => x.dd || 0), 0), trades: trades, winRate: trades ? wins / trades : null, pf: gl > 0 ? gp / gl : null,
      flags: Object.keys(flags).map((k) => ({ id: k, label: FLAGS[k], n: flags[k] })).sort((a, b) => b.n - a.n),
      verdict: n < 20 ? 'few' : t >= 2 ? 'better' : t <= -2 ? 'worse' : 'same',
    };
  }

  const num = (v) => Math.round(v).toLocaleString('vi-VN');
  const price = (v) => v.toFixed(2).replace('.', ',');

  VST.practice = {
    KEY: KEY, FLAGS: FLAGS, REASON: REASON, rng: rng, hash: hash, pickWindow: pickWindow, goodWindow: goodWindow, scaleFor: scaleFor, create: create, view: view, value: value, shares: shares, settled: settled,
    waitOf: waitOf, orderBuy: orderBuy, orderSell: orderSell, cancel: cancel, setStop: setStop, setTarget: setTarget, step: step, finish: finish, result: result, holdCurve: holdCurve,
    cleanRuns: cleanRuns, pack: pack, stats: stats, RUN_MAX: RUN_MAX,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.practice;
})(typeof window !== 'undefined' ? window : globalThis);
