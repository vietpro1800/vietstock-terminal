// Tỷ lệ nước ngoài nắm của cả sàn (đường % ở thẻ Khối ngoại toàn thị trường, nút HSX): cộng từ từng cổ phiếu, không phải số của sở. VST.ownMarket, chạy ở vst-own (Deno, index.ts) và Node (tests/own-market.test.js).
// Tỷ lệ = tổng số CP nước ngoài nắm / tổng số CP niêm yết của mọi cổ phiếu trên sàn ở phiên đó, sàn lấy theo ngày. Số từng mã và các bẫy của nguồn: js/foreign-own.js.
// Mã nguồn ngừng ghi (room bằng 0 ở mã không cho mua thêm: GVR, TRA, PET…, khoảng 90 mã HOSE cuối 2026) giữ tỷ lệ biết gần nhất, số CP theo lúc đó; coi là 0 thì cả sàn thấp hơn thật khoảng 0,5 điểm.
// Mã chưa bao giờ có số thì để ngoài cả tử lẫn mẫu.
//
//   history(mã[], ngày cuối) → { r: { sàn: [[ngày, CP nước ngoài nắm, CP niêm yết, số mã]] }, s: { mã: [room tối đa, nắm, niêm yết] (tình trạng ở ngày cuối) }, bad: [mã lỗi] }: cả lịch sử của một nhóm mã, dùng khi nạp lần đầu
//   step(tình trạng phiên trước, dòng foreigns của phiên, { mã: số CP niêm yết theo vốn hóa / giá }) → { r: { sàn: [nắm, niêm yết, số mã] }, s }: thêm một phiên
//   daily(ngày, tình trạng) → như step, tự lấy nguồn; nguồn chưa đủ → { wait }
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const HOSTS = ['https://api-finfo.vndirect.com.vn/v4/', 'https://finfo-api.vndirect.com.vn/v4/'], EX = ['HOSE', 'HNX'];
  async function rowsOf(path) {
    let err;
    for (const h of HOSTS) {
      try {
        const r = await fetch(h + path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); if (!j || !Array.isArray(j.data)) throw new Error('dữ liệu lạ');
        return j.data;
      } catch (e) { err = e; }
    }
    throw err;
  }
  const day = function (v) { return String(v || '').slice(0, 10); }, enc = encodeURIComponent;

  // Số CP theo vốn hóa / giá đóng cửa chưa điều chỉnh ở các ngày hỏi → { ngày: số }
  async function sharesAt(sym, dates) {
    const cap = {}, px = {}, out = {};
    for (let i = 0; i < dates.length; i += 80) {
      const d = dates.slice(i, i + 80).join(',');
      const got = await Promise.all([rowsOf('ratios?size=200&fields=reportDate,value&q=' + enc('code:' + sym + '~ratioCode:MARKETCAP~reportDate:' + d)), rowsOf('stock_prices?size=200&fields=date,close&q=' + enc('code:' + sym + '~date:' + d))]);
      got[0].forEach(function (o) { cap[day(o.reportDate)] = +o.value; }); got[1].forEach(function (o) { px[day(o.date)] = +o.close; });
    }
    dates.forEach(function (d) { if (cap[d] > 0 && px[d] > 0) out[d] = cap[d] / (px[d] * 1000); });
    return out;
  }

  // recs: [{ date, ex, totalRoom, currentRoom }] cũ → mới; own: VST.foreignOwn.build(...); raw: { ngày: số CP } → [{ date, ex, held, shares }] mọi ngày kể từ khi có cách tính.
  function fill(recs, own, raw) {
    if (!own.length) return [];
    const by = {}, H = {}, days = Object.keys(raw || {}).sort();
    own.forEach(function (x) { by[x.date] = x; }); VST.foreignOwn.held(recs).forEach(function (x) { H[x.date] = x; });
    const rawAt = function (d, after) { let v = null; for (let i = 0; i < days.length && days[i] <= d; i++) if (days[i] > after) v = raw[days[i]]; return v; };
    let pct = own[0].own, n = null, sure = ''; // sure = phiên gần nhất biết chắc số CP
    return recs.map(function (r) {
      const o = by[r.date], h = H[r.date], v = rawAt(r.date, sure);
      if (o) {
        const k = o.limit > 0 && h.total > 0 ? h.total / o.limit * 100 : o.own > 0 ? h.held / o.own * 100 : 0;
        pct = o.own; if (k > 0) { n = k; sure = r.date; } else if (v) n = v;
        return n ? { date: r.date, ex: r.ex, held: h.held, shares: n } : null;
      }
      if (v && (!n || Math.abs(v / n - 1) > 0.03)) n = v; // trong quãng trống: chia tách, phát hành vẫn theo vốn hóa
      return n ? { date: r.date, ex: r.ex, held: pct / 100 * n, shares: n } : null;
    }).filter(Boolean);
  }
  // Ngày cần hỏi thêm số CP cho các quãng trống: ngày đầu mỗi quý có ngày trống.
  function gapDays(recs, own) {
    const have = {}, q = {}; own.forEach(function (x) { have[x.date] = true; });
    recs.forEach(function (r) { const k = r.date.slice(0, 4) + 'q' + ((+r.date.slice(5, 7) - 1) / 3 | 0); if (!have[r.date] && !q[k]) q[k] = r.date; });
    return Object.keys(q).sort().map(function (k) { return q[k]; });
  }

  async function one(sym, to) {
    const O = VST.foreignOwn, seen = {}, num = function (v) { return v == null || v === '' || !isFinite(+v) ? null : +v; };
    const recs = (await rowsOf('foreigns?sort=tradingDate&size=6000&fields=code,floor,type,tradingDate,buyVol,sellVol,totalRoom,currentRoom&q=' + enc('code:' + sym + '~tradingDate:lte:' + to)))
      .map(function (o) { return { date: day(o.tradingDate), ex: o.floor, type: o.type, totalRoom: num(o.totalRoom), currentRoom: num(o.currentRoom), netVol: (+o.buyVol || 0) - (+o.sellVol || 0) }; })
      .filter(function (r) { return r.type === 'STOCK' && r.date && r.date <= to && !seen[r.date] && (seen[r.date] = true); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    const ask = O.samples(recs); if (!ask.length) return [];
    const own = O.build(recs, await sharesAt(sym, ask)), gap = gapDays(recs, own);
    return own.length ? { recs: recs, l: fill(recs, own, gap.length ? await sharesAt(sym, gap) : {}) } : [];
  }

  async function history(syms, to) {
    const sum = {}, s = {}, bad = [], none = [], list = syms.slice(); EX.forEach(function (e) { sum[e] = {}; });
    await Promise.all([1, 2, 3].map(async function () {
      while (list.length) {
        const sym = list.shift(); let x;
        try { x = await one(sym, to); } catch (e) { bad.push(sym); continue; }
        if (!x.l || !x.l.length) { none.push(sym); continue; }
        x.l.forEach(function (o) { const m = sum[o.ex]; if (!m) return; const v = m[o.date] || (m[o.date] = [0, 0, 0]); v[0] += o.held; v[1] += o.shares; v[2]++; });
        const z = x.l[x.l.length - 1], t = VST.foreignOwn.held(x.recs).filter(function (o) { return o.held != null; }).pop();
        s[sym] = [t && t.total || 0, Math.round(z.held), Math.round(z.shares), z.date];
      }
    }));
    const r = {}; EX.forEach(function (e) { r[e] = Object.keys(sum[e]).sort().map(function (d) { const v = sum[e][d]; return [d, Math.round(v[0]), Math.round(v[1]), v[2]]; }); });
    return { r: r, s: s, bad: bad, none: none };
  }

  const std = function (t, n) { const cap = t / n * 100, x = [20, 30, 49, 100].find(function (k) { return cap > k * 1.0005 && cap < k * 1.08; }); return x ? t / x * 100 : n; };
  function step(state, rows, shares) {
    const O = VST.foreignOwn, s = {}, r = {}; EX.forEach(function (e) { r[e] = [0, 0, 0]; });
    Object.keys(state || {}).forEach(function (k) { s[k] = state[k].slice(0, 3); });
    (rows || []).forEach(function (o) {
      const m = r[o.floor], k = o.code, p = (state || {})[k], T = +o.totalRoom || 0, raw = shares[k] > 0 ? shares[k] : 0; if (!m) return;
      const was = p ? [p[0] > 0 ? { date: '1', totalRoom: p[0], currentRoom: p[0] - p[1] } : { date: '1', totalRoom: 0, currentRoom: -p[1] }] : [];
      const x = O.held(was.concat({ date: '2', totalRoom: T, currentRoom: +o.currentRoom || 0 })).pop(), pct = p && p[2] > 0 ? p[1] / p[2] : null;
      let n = p ? p[2] : 0, t = T > 0 ? T : p ? p[0] : 0, h = x.held;
      if (T > 0 ? !p || Math.abs(T / (p[0] || 1) - 1) > 0.001 : raw && (!n || Math.abs(raw / n - 1) > 0.03)) n = raw || n; // room đổi hoặc mã mới: lấy lại số CP
      if (T > 0 && n && T > n) n = T;
      if (T > 0 && n) n = std(T, n);
      if (!n) return;
      // Nhảy quá 6 điểm trong một phiên mà room không đổi: chờ phiên sau xác nhận (phiên sau vẫn thế thì nhận).
      const q = h == null ? null : h / n, odd = p && q != null && p[0] === T && Math.abs(q - pct) > 0.06, twice = odd && p[3] != null && Math.abs(q - p[3]) < 0.02;
      if (q == null || q > 1.00001 || (odd && !twice)) { if (pct == null) return; h = pct * n; t = p[0] || t; }
      s[k] = [t, Math.round(h), Math.round(n)]; if (odd && !twice) s[k].push(+q.toFixed(4));
      m[0] += h; m[1] += n; m[2]++;
    });
    EX.forEach(function (e) { r[e] = [Math.round(r[e][0]), Math.round(r[e][1]), r[e][2]]; });
    return { r: r, s: s };
  }

  async function daily(d, state) {
    const got = await Promise.all([rowsOf('foreigns?size=3000&fields=code,floor,totalRoom,currentRoom&q=' + enc('type:STOCK~floor:HOSE,HNX~tradingDate:' + d)), rowsOf('ratios?size=3000&fields=code,value&q=' + enc('ratioCode:MARKETCAP~reportDate:' + d)), rowsOf('stock_prices?size=3000&fields=code,close&q=' + enc('type:STOCK~date:' + d))]);
    const px = {}, sh = {}; got[2].forEach(function (o) { px[o.code] = +o.close; }); got[1].forEach(function (o) { if (+o.value > 0 && px[o.code] > 0) sh[o.code] = +o.value / (px[o.code] * 1000); });
    const live = got[0].filter(function (o) { return +o.totalRoom > 0 && +o.currentRoom > 0; }).length;
    if (got[0].length < 300 || live < 200 || Object.keys(sh).length < 300) return { wait: 'nguồn chưa đủ số phiên ' + d + ' (' + [got[0].length, live, Object.keys(sh).length].join('/') + ')' };
    return step(state, got[0], sh);
  }

  VST.ownMarket = { history: history, step: step, daily: daily, fill: fill, gapDays: gapDays };
})(typeof window !== 'undefined' ? window : globalThis);
