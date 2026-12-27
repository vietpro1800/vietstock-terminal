// Báo điểm mua ở mọi trang của khung ứng dụng (index.html), không cần mở tab Hôm nay. Mỗi ngày giao dịch tối đa hai lần:
//   'pre'  14:15 đến 14:40: điểm mua đang có trước phiên ATC (giá còn đổi tới hết phiên), mã đang nắm chạm luật bán;
//   (chiến lược đã lưu có bật Báo trong phiên thì báo thêm trong giờ khớp lệnh, xem liveScan)
//   'post' từ 15:10: điểm mua theo giá đóng cửa, cho phiên sau, và mã đang nắm chạm luật bán.
// Cùng rổ mã, điểm, luật với tab Hôm nay (VST.edgeData, VST.edge); chỉ nêu mã và điểm, không nêu mức giá. Các file tính điểm chỉ nạp lúc cần.
// Báo qua VST.shellAlerts.notify (trong khung + nút chuông + thông báo hệ thống nếu đã cho phép). Tắt ở Tùy chỉnh hiển thị ('vst.picksNotify' = 'off').
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {}, VN = 7 * 3600000, DAY = 86400000;
  const KEY = 'vst.picks.notified.v1', OFF = 'vst.picksNotify';

  // Lượt báo của thời điểm now (ms): { id: 'pre' | 'post', key: 'YYYY-MM-DD|id' } hoặc null. Hàm thuần.
  function slot(now, isTradingDay) {
    if (!isTradingDay(now)) return null;
    const m = Math.floor(((now + VN) % DAY) / 60000), day = new Date(now + VN).toISOString().slice(0, 10);
    const id = m >= 14 * 60 + 15 && m < 14 * 60 + 40 ? 'pre' : m >= 15 * 60 + 10 ? 'post' : null;
    return id && { id: id, key: day + '|' + id };
  }
  // Câu báo. buys: [{ symbol, score, prio }] (mã VST.edge.later thì vào phần 'để sau'), sells: [{ symbol, why }], hm: 'HH:MM'. Không có gì thì []. Hàm thuần.
  function texts(id, buys, sells, hm) {
    const out = [], name = function (x) { return x.symbol + ' ' + x.score + (x.good ? ' (lãi quý tăng nhanh dần)' : ''); };
    const l = buys.slice(0, 10), low = function (x) { return VST.edge && VST.edge.later(x); }, tr = function (x) { return !low(x) && x.trial; }, mid = function (x) { return !low(x) && !x.trial && x.mid; }, a = l.filter(function (x) { return !low(x) && !x.trial && !x.mid; }), d = l.filter(tr), c = l.filter(mid), b = l.filter(low);
    if (l.length) out.push((id === 'pre' ? 'Điểm mua lúc ' + hm + ': ' : 'Điểm mua cho phiên sau: ') + [a.length ? a.map(name).join(', ') : '', c.length ? 'xếp sau: ' + c.map(name).join(', ') : '', d.length ? 'đang thử: ' + d.map(function (x) { return x.symbol + ' ' + x.score; }).join(', ') : '', b.length ? 'để sau: ' + b.map(name).join(', ') : ''].filter(Boolean).join('; ') + (id === 'pre' ? '. Giá còn đổi tới hết phiên: mã đang trên đỉnh lúc này thì khoảng 6 trên 7 lần giữ được.' : '.'));
    if (sells.length) out.push('Mã đang nắm chạm luật bán: ' + sells.map(function (x) { return x.symbol + ' (' + x.why + ')'; }).join(', ') + '.');
    return out;
  }
  // Mã đang nắm chạm luật bán. holds: { mã: { side, avgFee } }, last: Map(mã → dòng điểm), bars: { mã: nến }. Hàm thuần.
  function sellList(E, holds, last, bars) {
    const out = [];
    Object.keys(holds || {}).forEach(function (s) {
      const p = holds[s], b = bars[s], r = last.get(s); if (!p || !(p.side > 0) || !(p.avgFee > 0) || !b || !b.length) return;
      const x = E.sellCheck(r ? r.score : null, E.holdPnl(p, b).pnl); if (x.sell) out.push({ symbol: s, why: x.why });
    });
    return out;
  }
  VST.shellPicks = { slot: slot, texts: texts, sellList: sellList };
  if (typeof document === 'undefined' || !document.getElementById('shell-frames') || !VST.shellAlerts || !VST.shellAlerts.notify) return;

  const VER = ((document.currentScript && /[?&](v=\w+(?:&r=\w+)?)/.exec(document.currentScript.src)) || [])[1] || '';
  const FILES = [['indicators', 'indicators'], ['edge', 'edge'], ['backtest', 'backtest'], ['daily', 'daily'], ['edge-data', 'edgeData']];
  function need(f) {
    if (VST[f[1]]) return Promise.resolve();
    return new Promise(function (ok, no) { const s = document.createElement('script'); s.src = 'js/' + f[0] + '.js' + (VER ? '?' + VER : ''); s.onload = ok; s.onerror = function () { no(new Error(f[0])); }; document.head.appendChild(s); });
  }
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function mark(key, v) {
    const o = read(), keep = {}; Object.keys(o).sort().slice(-6).forEach(function (k) { keep[k] = o[k]; });
    if (v) keep[key] = v; else delete keep[key];
    try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (e) { /* bỏ qua */ }
  }
  // Chiến lược đã lưu có bật Báo mỗi ngày (js/my-strategies.js, bản chép trong localStorage). Lỗi ở đây không chặn câu báo điểm mua.
  const F2 = [['formula', 'formula'], ['quant', 'quant'], ['my-strategies', 'myStrategies'], ['live-watch', 'liveWatch']];
  function anyWatch(live) { try { const t = localStorage.getItem('vst.quant.watch.v1') || '{}'; return t.length > 2 && (!live || /"live":\s*true/.test(t)); } catch (e) { return false; } }
  async function mine(sl, m, holds) {
    if (!anyWatch()) return [];
    for (let i = 0; i < F2.length; i++) await need(F2[i]);
    const M = VST.myStrategies, mk = { data: m.data, index: m.index, pn: m.pn, holds: holds }, hm = new Date(Date.now() + VN).toISOString().slice(11, 16), L = VST.liveWatch;
    return [M.notice(M.evaluate(M.watchList('day'), mk), sl.id === 'pre' ? hm : ''), sl.id === 'pre' && Object.keys(L.state().seen).length ? L.lost(M.evaluate(M.watchList('live'), mk), L.state(), hm) : ''].filter(Boolean);
  }
  // Báo trong phiên: chiến lược có cờ live, khoảng 3 phút một lượt (js/live-watch.js). Lỗi mạng thì lượt sau thử lại.
  let scanning = false;
  async function liveScan() {
    if (scanning || busy || !allowed() || !anyWatch(true)) return;
    scanning = true;
    try {
      await need(F2[3]);
      const L = VST.liveWatch;
      if (!L.open(Date.now(), VST.marketClock.isTradingDay) || !L.due(Date.now())) return;
      const fs = FILES.concat(F2); for (let i = 0; i < fs.length; i++) await need(fs[i]);
      const JH = VST.journalHolds, t = await L.scan((JH && JH.get()) || {});
      if (t) VST.shellAlerts.notify(t, null, 'quant?tab=daily');
    } catch (e) { /* ghi ở L.state().err, tab Hôm nay nêu */ } finally { scanning = false; }
  }
  // Coin vừa đạt công thức tự viết (js/coin-watch.js), khoảng 10 phút một lượt, cả ngày lẫn cuối tuần.
  const F3 = [['indicators', 'indicators'], ['backtest', 'backtest'], ['formula', 'formula'], ['crypto', 'crypto'], ['crypto-scan', 'cryptoScan'], ['coin-watch', 'coinWatch']];
  let coining = false;
  async function coinScan() {
    let on = false; try { on = /"on":\s*true/.test(localStorage.getItem('vst.crypto.fmwatch.v1') || '') && localStorage.getItem(OFF) !== 'off'; } catch (e) { /* bỏ qua */ }
    if (coining || !on || !VST.shell || !VST.shell.can || !VST.shell.can('cr-quant')) return;
    coining = true;
    try {
      for (let i = 0; i < F3.length; i++) await need(F3[i]);
      if (!VST.coinWatch.due(Date.now())) return;
      const t = await VST.coinWatch.scan(); if (t) VST.shellAlerts.notify(t, null, 'cr-quant?tab=scan');
    } catch (e) { /* ghi ở VST.coinWatch.state().err, tab Lọc coin nêu */ } finally { coining = false; }
  }
  function allowed() {
    if (!VST.marketClock || !VST.shell || !VST.shell.can || !VST.shell.can('quant')) return false;
    try { return localStorage.getItem(OFF) !== 'off'; } catch (e) { return true; }
  }
  let busy = false; const fails = {};
  async function run(sl) {
    for (let i = 0; i < FILES.length; i++) await need(FILES[i]);
    try { await need(['pe-rank', 'peRank']); } catch (e) { /* thiếu P/E thì chỉ xếp theo lợi nhuận quý */ }
    try { await need(['earnings', 'earnings']); await VST.earnings.ready(8000); } catch (e) { /* thiếu lợi nhuận quý thì xếp theo điểm */ }
    const JH = VST.journalHolds, holds = (JH && JH.get()) || {}, D = VST.daily, E = VST.edge, X = VST.edgeData;
    const m = await X.market(Object.keys(holds).filter(function (s) { return VST.universe.info[s]; }));
    const pk = E.picks(m.pn, m.data, { max: 10, rank: VST.earnings ? VST.earnings.rank : null, ceil: function (r, b) { const q = D.metricsAt(b, r.i, X.exchangeOf(r.symbol)); return !!q && q.nearCeil; } });
    // Dữ liệu chưa có nến của phiên hôm nay (nguồn chậm): để lượt sau thử lại.
    const day = new Date(pk.t * 1000 + VN).toISOString().slice(0, 10); if (day !== sl.key.slice(0, 10)) throw new Error('chưa có phiên hôm nay');
    const buy = pk.buy.map(function (r) { return { symbol: r.symbol, score: r.score, prio: r.prio, trial: E.trial(r), good: !!VST.earnings && !E.later(r) && VST.earnings.rank(r.symbol) < 1, mid: !!VST.earnings && VST.earnings.rank(r.symbol) >= 2 }; });
    texts(sl.id, buy, sellList(E, holds, E.latest(m.pn, m.data, function () { return true; }), m.bars), new Date(Date.now() + VN).toISOString().slice(11, 16)).forEach(function (t) { VST.shellAlerts.notify(t, null, 'quant?tab=daily'); });
    try { (await mine(sl, m, holds)).forEach(function (t) { VST.shellAlerts.notify(t, null, 'quant?tab=daily'); }); } catch (e) { /* thử lại ở lượt báo sau */ }
  }
  function tick() {
    if (busy || !allowed()) return;
    const sl = slot(Date.now(), VST.marketClock.isTradingDay);
    if (!sl || read()[sl.key] || fails[sl.key] >= 3) return;
    busy = true; mark(sl.key, Date.now()); // đánh dấu trước: cửa sổ khác đang mở web không báo trùng
    run(sl).catch(function () { fails[sl.key] = (fails[sl.key] || 0) + 1; mark(sl.key, 0); }).then(function () { busy = false; });
  }
  setTimeout(function () { tick(); setInterval(tick, 120000); }, 45000);
  setTimeout(function () { liveScan(); setInterval(liveScan, 60000); }, 20000);
  setTimeout(function () { coinScan(); setInterval(coinScan, 60000); }, 25000);
})(typeof window !== 'undefined' ? window : globalThis);
