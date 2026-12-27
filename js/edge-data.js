// Tải dữ liệu cho VST.edge (điểm mua đã đo trên giá thật), dùng chung cho tab Hôm nay, Mua gì ngày mai (Quant VN) và công cụ
// "Kiểm trước khi mua" (Phòng phân tích). VST.edgeData:
//   candidates(onProgress) → [mã] rổ mã thanh khoản (ảnh chụp thị trường, lưu 'vst.daily.syms.v1' đến phiên chốt kế tiếp)
//   load({ onProgress, extra, quick }) (quick: trong phiên lấy nến hôm nay từ một lượt tin SSI, giá mở cửa tạm = tham chiếu) → { now, bars: { mã: nến ngày thô }, index: nến VN-Index | null }
//   market(extra, onProgress) → cả rổ đã chấm điểm 61 phiên cuối, giữ 5 phút (Kiểm trước khi mua, tab Cảnh báo)
//   sectorOf(mã), exchangeOf(mã) (mã đổi sàn trả { cut, before, after })
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400, SYMS_KEY = 'vst.daily.syms.v1', V = 3; // V: đổi khi cách chọn rổ mã đổi
  const cfg = function () { return VST.config.daily; };
  let source = null, snap = null;

  function sectorOf(s) { const u = VST.universe.info[s]; return (u && u.sector) || ''; }
  function exchangeOf(s) { const u = VST.universe.info[s], e = (u && u.exchange) || 'hose'; return VST.exchanges ? VST.exchanges.spec(s, e) : e; }
  function isoDay(t) { return new Date((t + 7 * 3600) * 1000).toISOString().slice(0, 10); }

  // Còn dùng được đến khi có phiên chốt (15:00 ngày thường) sau lúc lưu, tối đa 4 ngày.
  function fresh(at, nowMs) {
    if (!(at > 0) || nowMs - at > 4 * DAY * 1000) return false;
    const VN = 7 * 3600000, dayMs = DAY * 1000;
    for (let d = Math.floor((at + VN) / dayMs); d <= Math.floor((nowMs + VN) / dayMs); d++) {
      const wd = new Date(d * dayMs).getUTCDay();
      const close = d * dayMs - VN + 15 * 3600000;
      if (wd >= 1 && wd <= 5 && close > at && close <= nowMs) return false;
    }
    return true;
  }
  function stored() {
    try { const r = JSON.parse(localStorage.getItem(SYMS_KEY) || 'null'); return r && r.v === V && Array.isArray(r.list) && r.list.length && fresh(r.at, Date.now()) ? r.list : null; } catch (e) { return null; }
  }

  // Mã có GTGD phiên đã chốt gần nhất từ prefilterValue. Phiên hôm nay chưa chốt thì GTGD còn thiếu nên lấy phiên trước đó.
  async function candidates(onProgress) {
    const have = stored();
    if (have) return have;
    if (onProgress) onProgress('Đang lấy danh sách mã thanh khoản…', 0);
    snap = snap || new VST.MarketSnapshotSource();
    const now = Math.floor(Date.now() / 1000), info = VST.universe.info;
    let list = null, sure = false;
    for (let k = Math.floor(((now + 7 * 3600) % DAY) / 60) >= 15 * 60 ? 0 : 1; k < 9 && !list; k++) {
      let res;
      try { res = await snap.getDay(isoDay(now - k * DAY)); } catch (e) { break; }
      const l = Object.keys(res.rows).map(function (s) { return res.rows[s]; })
        .filter(function (r) { return (r.halted ? r.lastValue : r.value) >= cfg().prefilterValue && info[r.symbol]; }).map(function (r) { return r.symbol; }); // mã HNX nghỉ chuyển sàn: GTGD phiên 23/12
      if (l.length >= 50) { list = l; sure = true; }
    }
    if (!list) list = VST.universe.all.filter(function (s) { return info[s].exchange !== 'upcom'; });
    if (sure) { try { localStorage.setItem(SYMS_KEY, JSON.stringify({ v: V, at: Date.now(), list: list })); } catch (e) { /* đầy bộ nhớ */ } }
    return list;
  }

  async function load(opts) {
    const o = opts || {}, say = o.onProgress || function () {}, IDX = VST.config.backtest.indexSymbol;
    source = source || new VST.VndirectSource({ batchSize: cfg().batchSize });
    const list = (await candidates(say)).slice();
    (o.extra || []).concat(IDX).forEach(function (s) { if (list.indexOf(s) < 0) list.push(s); });
    say('Đang tải giá…', 0);
    const res = await source.getHistoryBatch(list, { label: 'Ngày', resolution: 'D', days: cfg().days, quick: !!o.quick }, function (done, total) { say('Tải giá: ' + done + '/' + total + ' mã', done / total); });
    const bars = {};
    list.forEach(function (s) { if (res[s] && res[s].bars && res[s].bars.length) bars[s] = res[s].bars; });
    const index = bars[IDX] || null;
    delete bars[IDX];
    if (Object.keys(bars).length < 20) throw new Error('Không tải đủ dữ liệu giá. Thử lại sau ít phút.');
    return { now: Math.floor(Date.now() / 1000), bars: bars, index: index };
  }

  // Tải (hoặc dùng lại trong 5 phút) cả rổ rồi chấm 61 phiên cuối bằng VST.edge. extra: mã cần có mặt.
  // → { at, asked, bars (nến đã quy đổi phiên đang chạy), index, live, data, pn (VST.edge.panel) }
  const TTL = 5 * 60000, SESS = 61;
  let cache = null, loading = null;
  async function market(extra, onProgress) {
    const say = onProgress || function () {}, need = (extra || []).filter(function (s) { return VST.universe.info[s] && !(cache && (cache.bars[s] || cache.asked[s])); });
    if (cache && Date.now() - cache.at < TTL && !need.length) return cache;
    if (loading) { await loading.catch(function () {}); return market(extra, onProgress); }
    loading = (async function () {
      const asked = Object.assign({}, cache && cache.asked); need.forEach(function (s) { asked[s] = 1; });
      const got = await load({ onProgress: say, extra: Object.keys(asked) });
      const bars = {}, symbols = Object.keys(got.bars); let live = false;
      symbols.forEach(function (s) { const p = VST.daily.projectToday(got.bars[s], got.now, cfg().minSessionFrac); bars[s] = p.bars; if (p.live) live = true; });
      const data = { symbols: symbols, bars: bars };
      say('Đang chấm điểm…', 1);
      await new Promise(function (r) { setTimeout(r, 20); });
      cache = { at: Date.now(), asked: asked, bars: bars, index: got.index && live ? got.index.slice(0, -1) : got.index, live: live, data: data, pn: VST.edge.panel(data, sectorOf, { sessions: SESS }) };
    })();
    try { await loading; } finally { loading = null; }
    return cache;
  }

  VST.edgeData = { market: market, candidates: candidates, load: load, sectorOf: sectorOf, exchangeOf: exchangeOf, fresh: fresh };
})(typeof window !== 'undefined' ? window : globalThis);
