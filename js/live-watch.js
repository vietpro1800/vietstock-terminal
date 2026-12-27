// Báo theo chiến lược, công thức đã lưu ngay trong phiên (VST.liveWatch), chạy ở khung ứng dụng (js/shell-picks.js gọi) khi web đang mở.
//   Khoảng 3 phút một lượt, 9:20 đến 11:30 và 13:00 đến 14:30: nến các phiên đã chốt tải một lần mỗi ngày, phiên hôm nay lấy từ một lượt tin giá SSI (thiếu thì giá cả sàn VNDirect)
//   (KL quy đổi cả phiên), chạy các chiến lược có bật Báo trong phiên (js/my-strategies.js, cờ live). Mỗi mã của mỗi chiến lược báo một lần mỗi ngày,
//   tối đa CAP mã một chiến lược. Chỉ nêu mã và điểm, không nêu mức giá.
//   open(now, isTradingDay) → còn trong khung giờ quét; diff(rows, st, hm) → { st, text }; lost(rows, st, hm) → câu báo mã đã mất tín hiệu. Hàm thuần.
//   scan(holds) → câu báo ('' nếu không có gì mới); state() → { day, at, err, seen: { 'id|B|MÃ': 'HH:MM' } } đọc từ localStorage KEY.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, KEY = 'vst.quant.live.v1', VN = 7 * 3600000, DAY = 86400000, CAP = 20, GAP = 170000;
  const dayOf = function (now) { return new Date(now + VN).toISOString().slice(0, 10); };
  const hmOf = function (now) { return new Date(now + VN).toISOString().slice(11, 16); };

  function open(now, isTradingDay) {
    if (!isTradingDay(now)) return false;
    const m = Math.floor(((now + VN) % DAY) / 60000);
    return (m >= 9 * 60 + 20 && m < 11 * 60 + 30) || (m >= 13 * 60 && m < 14 * 60 + 30);
  }
  const plain = function (l) { return l.map(function (x) { return x.s + (x.score != null ? ' ' + x.score : ''); }).join(', '); };

  // Mã mới so với những gì đã báo trong ngày. rows: kết quả VST.myStrategies.evaluate.
  function diff(rows, st, hm) {
    const seen = Object.assign({}, st.seen), out = [];
    rows.forEach(function (o) {
      if (o.error) return;
      const p = [], pre = o.id + '|B|', n = Object.keys(seen).filter(function (k) { return k.indexOf(pre) === 0; }).length;
      const buy = o.blocked ? [] : o.fresh.filter(function (x) { return !seen[pre + x.s]; }), take = buy.slice(0, Math.max(0, CAP - n));
      take.forEach(function (x) { seen[pre + x.s] = hm; });
      if (take.length) p.push('báo mua ' + plain(take) + (n + buy.length > CAP ? ' (đã đủ ' + CAP + ' mã hôm nay nên thôi báo thêm, chiến lược này nên thêm điều kiện)' : ''));
      const sell = o.sell.filter(function (x) { return !seen[o.id + '|S|' + x.s]; }); sell.forEach(function (x) { seen[o.id + '|S|' + x.s] = hm; });
      if (sell.length) p.push('báo bán mã đang nắm ' + plain(sell));
      if (p.length) out.push(o.name + ' ' + p.join('; '));
    });
    return { st: Object.assign({}, st, { seen: seen }), text: out.length ? 'Trong phiên lúc ' + hm + ': ' + out.join('. ') + '. Tín hiệu có thể mất trước khi đóng cửa.' : '' };
  }
  // Mã đã báo mua trong ngày mà nay chiến lược không còn báo.
  function lost(rows, st, hm) {
    const out = [];
    rows.forEach(function (o) {
      if (o.error) return;
      const now = {}, pre = o.id + '|B|'; o.fresh.concat(o.still).forEach(function (x) { now[x.s] = 1; });
      const l = Object.keys(st.seen || {}).filter(function (k) { return k.indexOf(pre) === 0 && (o.blocked || !now[k.slice(pre.length)]); }).map(function (k) { return k.slice(pre.length); });
      if (l.length) out.push(o.name + ': ' + l.join(', '));
    });
    return out.length ? 'Đã báo mua trong phiên nhưng lúc ' + hm + ' không còn đạt: ' + out.join('. ') + '.' : '';
  }

  // Dòng giá cả sàn của VNDirect → tin giá dạng SSI, dùng khi tin SSI thiếu quá nửa rổ. Hàm thuần.
  function quoteOf(r) {
    return r && r.close > 0 && r.ref > 0 && r.vol > 0 ? { price: r.close, change: r.close - r.ref, high: r.high || r.close, low: r.low || r.close, totalVol: r.vol, floor: r.exchange } : null;
  }

  function state() {
    let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* bỏ qua */ }
    const day = dayOf(Date.now());
    return o && o.day === day && o.seen ? o : { day: day, at: 0, err: '', seen: {} };
  }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } }
  function due(now) { return now - (state().at || 0) >= GAP; }

  let base = null, opens = null, tries = 0;
  async function scan(holds) {
    const X = VST.edgeData, M = VST.myStrategies, now = Date.now(), day = dayOf(now), list = M.watchList('live');
    if (!list.length) return '';
    save(Object.assign(state(), { at: now })); // ghi trước: cửa sổ khác không quét trùng
    try {
      const need = Object.keys(holds || {}).concat(list.map(function (s) { return s.config && s.config.universe === 'symbol' ? s.config.symbol : ''; })).filter(function (s) { return s && VST.universe.info[s] && !(base && base.day === day && base.asked[s]); });
      const t0 = Math.floor((now + VN) / DAY) * 86400;
      if (!base || base.day !== day || need.length) {
        const asked = Object.assign({}, base && base.day === day ? base.asked : {}); need.forEach(function (s) { asked[s] = 1; });
        const got = await X.load({ extra: Object.keys(asked), quick: true }), bars = {};
        const cut = function (b) { return b.filter(function (x) { return x.time < t0; }); };
        Object.keys(got.bars).forEach(function (s) { const b = cut(got.bars[s]); if (b.length) bars[s] = b; });
        base = { day: day, asked: asked, bars: bars, index: got.index ? cut(got.index) : null };
        opens = null; tries = 0;
      }
      const syms = Object.keys(base.bars), q = await VST.SsiBoardFeed.snapshot(syms), traded = function (s) { return !!q[s] && q[s].totalVol > 0 && q[s].price > 0; }, nq = syms.filter(traded).length, few = nq < syms.length / 2;
      if (few || (!opens && tries++ < 5)) {
        try {
          const r = (await new VST.MarketSnapshotSource().getDay(day)).rows, o = {}; let n = 0;
          syms.forEach(function (s) { if (r[s] && r[s].open > 0) { o[s] = r[s].open; n++; } });
          if (n >= syms.length / 2) opens = o;
          if (few) syms.forEach(function (s) { const v = !traded(s) && r[s] && quoteOf(r[s]); if (v) q[s] = v; });
        } catch (e) { /* thiếu giá mở cửa thì dùng tham chiếu; thiếu cả hai nguồn thì báo lỗi bên dưới */ }
      }
      const bars = {}, ok = [], odd = [], sec = Math.floor(Date.now() / 1000), frac = VST.config.daily.minSessionFrac;
      syms.forEach(function (s) {
        const b = VST.VndirectSource.patchSsi(base.bars[s], q[s], t0); if (!b && traded(s)) odd.push(s); // giá tham chiếu lệch với nến cũ (chia tách, cổ tức)
        if (!b || b === base.bars[s]) return; // chưa khớp lệnh hôm nay
        const x = b[b.length - 1], op = opens && opens[s]; if (op >= x.low && op <= x.high) x.open = op;
        bars[s] = VST.daily.projectToday(b, sec, frac).bars; ok.push(s);
      });
      if (ok.length < 20) throw new Error('Chưa lấy được giá trong phiên.');
      const data = { symbols: ok, bars: bars }, pn = VST.edge.panel(data, X.sectorOf, { sessions: 2 }), rows = [];
      for (let i = 0; i < list.length; i++) {
        await new Promise(function (r) { setTimeout(r, 15); }); // nhường trình duyệt giữa hai chiến lược
        rows.push(M.evaluate([list[i]], { data: data, index: base.index, pn: pn, holds: holds })[0]);
      }
      const d = diff(rows, state(), hmOf(Date.now())); d.st.at = Date.now(); d.st.err = ''; d.st.n = ok.length; d.st.of = syms.length; d.st.ssi = nq; d.st.odd = odd.slice(0, 20); save(d.st);
      return d.text;
    } catch (e) { save(Object.assign(state(), { at: now, err: (e && e.message) || 'Lỗi tải giá.' })); throw e; }
  }

  VST.liveWatch = { open: open, diff: diff, lost: lost, quoteOf: quoteOf, state: state, due: due, scan: scan, CAP: CAP, KEY: KEY };
})(typeof window !== 'undefined' ? window : globalThis);
