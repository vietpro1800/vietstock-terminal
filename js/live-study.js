// Đo thử "Báo trong phiên" của một chiến lược đã lưu trên nến 15 phút khoảng 6 tháng (VST.liveStudy): nếu xem lúc 9:45, 10:30… thì chiến lược báo mã nào,
// bao nhiêu phần còn đạt khi đóng cửa, và mua ngay lúc báo có hơn đợi cuối phiên không.
//   sessions(b15, daily) → { ngày: [{ m, high, low, close, vol }] } số cộng dồn trong phiên theo phút, đã quy về giá nến ngày (đã điều chỉnh).
//   study(config, mk, b15, opts) → Promise { marks: [{ m, n, days, hold, close, kept, lost, t, early, late, nLate, half: [2 nửa thời gian] }], syms, from, to }.
//     Nến của ngày d chỉ dùng phần tới phút m (khối lượng quy đổi cả phiên như js/live-watch.js), các ngày trước là nến ngày: không nhìn trước.
//   verdict(r) → { cls, text }; load15(syms, onStep) → { mã: nến 15 phút }. Nút ở khối Chiến lược đã lưu, tab Hôm nay (js/my-strategies.js).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, DAY = 86400, VN = 7 * 3600, MARKS = [585, 630, 675, 825, 855], COST = 0.004, FWD = 5, MAX_SYMS = 150;
  const dayOf = function (t) { return Math.floor((t + VN) / DAY); }, minOf = function (t) { return Math.floor(((t + VN) % DAY) / 60); };

  function sessions(b15, daily) {
    const by = {}, out = {}, close = new Map(daily.map(function (b) { return [dayOf(b.time), b]; }));
    b15.forEach(function (b) { const d = dayOf(b.time); (by[d] = by[d] || []).push(b); });
    Object.keys(by).forEach(function (d) {
      const l = by[d], D = close.get(+d), end = l[l.length - 1]; if (!D || l.length < 8 || minOf(end.time) < 14 * 60) return;
      const k = D.close / end.close; if (!(k > 0.2 && k < 5)) return;
      let hi = 0, lo = Infinity, v = 0; const tot = l.reduce(function (a, b) { return a + b.volume; }, 0); if (!(tot > 0)) return;
      out[d] = l.map(function (b) { hi = Math.max(hi, b.high); lo = Math.min(lo, b.low); v += b.volume; return { m: minOf(b.time) + 15, high: hi * k, low: lo * k, close: b.close * k, vol: v / tot * D.volume }; });
      out[d].open = l[0].open * k;
    });
    return out;
  }
  // Số cộng dồn tới phút m: nến 15 phút gần nhất đã đóng.
  function upTo(l, m) { let r = null; for (let i = 0; i < l.length && l[i].m <= m; i++) r = l[i]; return r; }

  const mean = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
  function sum(ev, cut) {
    const days = {}; ev.forEach(function (e) { (days[e.d] = days[e.d] || []).push(e.c); });
    const dm = Object.keys(days).map(function (d) { return mean(days[d]); }), n = dm.length, a = mean(dm), sd = n > 2 ? Math.sqrt(dm.reduce(function (s, x) { return s + (x - a) * (x - a); }, 0) / (n - 1)) : 0;
    const pick = function (k, f) { return mean(ev.filter(f || Boolean).map(function (e) { return e[k]; }).filter(function (x) { return x != null; })); };
    const o = { n: ev.length, days: n, hold: ev.length ? ev.filter(function (e) { return e.ok; }).length / ev.length : null, close: pick('c'), kept: pick('c', function (e) { return e.ok; }), lost: pick('c', function (e) { return !e.ok; }),
      t: sd > 0 ? a / (sd / Math.sqrt(n)) : 0, early: pick('f'), late: pick('g', function (e) { return e.ok; }), nLate: ev.filter(function (e) { return e.ok; }).length };
    if (cut) o.half = [sum(ev.filter(function (e) { return e.d < cut; })), sum(ev.filter(function (e) { return e.d >= cut; }))];
    return o;
  }

  async function study(config, mk, b15, opts) {
    const Q = VST.quant, o = opts || {}, marks = o.marks || MARKS, conf = Q.normalizeConfig(config), sf = Q.signalFn(Q.defOf(conf)), ok = VST.myStrategies.inScope(conf), min = conf.universe === 'symbol' ? 0 : (conf.minValue || 0) * 1e9;
    const W = Math.max(150, Math.ceil(sf.lookback * 1.5)), idx = mk.index || null, idxDay = idx ? idx.map(function (b) { return dayOf(b.time); }) : [], ev = marks.map(function () { return []; }), frac = VST.config.daily.minSessionFrac;
    const idxTo = {}, before = function (d) { // VN-Index tới hết phiên trước ngày d, như lúc báo trong phiên
      if (!idx) return null; if (!idxTo[d]) { let n = idx.length; while (n > 0 && idxDay[n - 1] >= d) n--; idxTo[d] = idx.slice(Math.max(0, n - W - 20), n); } return idxTo[d];
    };
    const syms = mk.data.symbols.filter(function (s) { return b15[s] && ok(s); }); let last = Date.now(), dMin = Infinity, dMax = 0, daysAll = {};
    for (let k = 0; k < syms.length; k++) {
      const s = syms[k], D = mk.data.bars[s], ss = sessions(b15[s], D);
      for (let i = Math.max(sf.lookback, 25); i < D.length; i++) {
        const d = dayOf(D[i].time), l = ss[d]; if (!l || (min > 0 && Q.avgValue(D, i, 20) < min)) continue;
        const ix = before(d); if (conf.marketMa && VST.myStrategies.underMa(ix, conf.marketMa)) continue;
        daysAll[d] = 1; dMin = Math.min(dMin, d); dMax = Math.max(dMax, d);
        const a = Math.max(0, i - W), head = D.slice(a, i), j = i - a, on = function (bar) { const g = sf.fn(head.concat([bar]), { index: ix }); return { now: !!g.entry[j] && !g.exit[j], was: !!g.entry[j - 1] && !g.exit[j - 1] }; };
        const full = on(D[i]); if (full.was) continue; // đã báo từ phiên trước
        const fwd = i + FWD < D.length ? D[i + FWD].close : null;
        marks.forEach(function (m, q) {
          const u = upTo(l, m); if (!u) return;
          const f = Math.max(frac, VST.daily.sessionFraction(D[i].time - (D[i].time + VN) % DAY + m * 60));
          if (!on({ time: D[i].time, open: l.open, high: u.high, low: u.low, close: u.close, volume: u.vol / f }).now) return;
          ev[q].push({ d: d, ok: full.now, c: D[i].close / u.close - 1, f: fwd ? fwd / u.close - 1 - COST : null, g: fwd ? fwd / D[i].close - 1 - COST : null });
        });
        if (Date.now() - last > 40) { if (o.onStep) o.onStep(k / syms.length); await new Promise(function (r) { setTimeout(r, 0); }); last = Date.now(); }
      }
    }
    const list = Object.keys(daysAll).map(Number).sort(function (a, b) { return a - b; }), cut = list[Math.floor(list.length / 2)] || 0;
    return { marks: ev.map(function (e, q) { return Object.assign({ m: marks[q] }, sum(e, cut)); }), syms: syms.length, sessions: list.length, from: dMin, to: dMax };
  }

  // Một câu kết luận: nhìn mốc giữa buổi (10:30) và so cả năm mốc. Hai nửa thời gian phải cùng chiều mới gọi là rõ.
  function verdict(r) {
    const x = r.marks[1], pc = function (v) { return Math.round(v * 100) + '%'; };
    if (!x || x.n < 30 || x.days < 15) return { cls: 'dim', text: 'Mới có ' + (x ? x.n : 0) + ' lần báo lúc 10:30, chưa đủ để kết luận.' };
    const same = function (sg) { return x.half.every(function (h) { return h.n >= 10 && h.close * sg > 0; }); }, head = 'Báo lúc 10:30 thì ' + pc(x.hold) + ' còn đạt khi đóng cửa' + (r.marks[4] && r.marks[4].n ? ', báo lúc 14:15 thì ' + pc(r.marks[4].hold) : '') + '. ';
    if (x.t > 2 && same(1)) return { cls: 'up', text: head + 'Mua lúc 10:30 rẻ hơn giá đóng cửa một cách rõ ràng trong 6 tháng này, đợi cuối phiên thường phải mua cao hơn.' };
    if (x.t < -2 && same(-1)) return { cls: 'down', text: head + 'Mua lúc 10:30 đắt hơn giá đóng cửa một cách rõ ràng trong 6 tháng này: nên coi báo trong phiên là để theo dõi, cuối phiên còn đạt mới mua.' };
    return { cls: 'ref', text: head + 'Mua ngay hay đợi cuối phiên chưa khác nhau rõ ràng, chênh lệch nằm trong biên may rủi. Đợi thì tránh được các mã mất tín hiệu.' };
  }

  let src = null; const cache = {};
  async function load15(syms, onStep) {
    src = src || new VST.VndirectSource(); const to = Math.floor(Date.now() / 1000), from = to - 185 * DAY, todo = syms.filter(function (s) { return !cache[s]; }); let k = 0, done = 0, bad = 0;
    await Promise.all(Array.from({ length: 8 }, async function () {
      while (k < todo.length) { const s = todo[k++]; try { cache[s] = await src.getHistoryRange(s, from, to, '15'); } catch (e) { bad++; } done++; if (onStep) onStep(done, todo.length); }
    }));
    if (todo.length && bad > todo.length / 2) throw new Error('Không tải đủ nến 15 phút. Thử lại sau ít phút.');
    const out = {}; syms.forEach(function (s) { if (cache[s]) out[s] = cache[s]; }); return out;
  }
  // Mã trong phạm vi của chiến lược, thanh khoản cao trước, tối đa MAX_SYMS.
  function basket(config, mk) {
    const conf = VST.quant.normalizeConfig(config), ok = VST.myStrategies.inScope(conf), val = function (s) { const b = mk.data.bars[s]; return VST.quant.avgValue(b, b.length - 1, 20); };
    return mk.data.symbols.filter(function (s) { return ok(s) && mk.data.bars[s].length > 60; }).map(function (s) { return [s, val(s)]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, MAX_SYMS).map(function (x) { return x[0]; });
  }

  const hm = function (m) { return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const pct = function (v) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%'; }, tone = function (v) { return v > 0 ? 'up' : v < 0 ? 'down' : ''; };
  function html(r) {
    const v = verdict(r), dd = function (d) { const x = new Date(d * DAY * 1000).toISOString(); return x.slice(8, 10) + '/' + x.slice(5, 7) + '/' + x.slice(0, 4); };
    return '<p class="small"><b class="' + v.cls + '">' + v.text + '</b></p><div class="table-scroll"><table class="board bt-table"><thead><tr><th>Xem lúc</th><th class="num">Số lần báo</th><th class="num">Còn đạt cuối phiên</th><th class="num">Từ lúc báo tới đóng cửa</th><th class="num">Mã còn đạt</th><th class="num">Mã mất tín hiệu</th><th class="num">Mua ngay, giữ 5 phiên</th><th class="num">Đợi cuối phiên còn đạt mới mua, giữ 5 phiên</th></tr></thead><tbody>' +
      r.marks.map(function (x) { return '<tr><td>' + hm(x.m) + '</td><td class="num">' + x.n + '</td><td class="num">' + (x.hold == null ? '–' : Math.round(x.hold * 100) + '%') + '</td>' + ['close', 'kept', 'lost', 'early', 'late'].map(function (k) { return '<td class="num ' + tone(x[k]) + '">' + pct(x[k]) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="form-hint">Nến 15 phút ' + r.sessions + ' phiên (' + dd(r.from) + ' tới ' + dd(r.to) + '), ' + r.syms + ' mã thanh khoản nhất trong phạm vi. Chỉ tính mã mới báo trong ngày. Hai cột giữ 5 phiên đã trừ phí và thuế 0,4%; chưa tính cắt lỗ, luật bán và Lọc theo điểm của chiến lược. Sáu tháng là ngắn, chỉ để biết báo sớm đáng tin tới đâu.</p>';
  }

  VST.liveStudy = { sessions: sessions, upTo: upTo, study: study, verdict: verdict, load15: load15, basket: basket, html: html, MARKS: MARKS };
})(typeof window !== 'undefined' ? window : globalThis);
