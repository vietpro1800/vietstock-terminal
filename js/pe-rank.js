// P/E mới nhất của mọi mã (VST.peRank): mã rẻ hay đắt so với cả thị trường.
// Nguồn: API finfo VNDirect /v4/ratios (itemCode 51006 = P/E theo ngày), một lệnh cho cả thị trường, nhớ 12 giờ; ngày nghỉ thì lùi dần.
//   load() → Promise<{ MÃ: P/E }> (lỗi mạng: bản cũ hoặc {}, không ném lỗi); info(mã) → { pe, pos, med, day } | null (pos: phần mã có lãi rẻ hơn mã này, 0–1; null khi P/E âm);
//   cheap(mã) → true (rẻ hơn mức giữa) | false (đắt hơn, hoặc đang lỗ) | null (chưa có số); text(mã) câu đủ; past(t0, t1) rồi cheapOn(mã, t) = cheap ở phiên trước đây.
// Đo trên giá thật từ 2018 (tests/strategy-research.js, money=26&val=1|2|3): P/E mỗi cuối tháng, chỉ dùng số đã có trước ngày mua. Xem FACT.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const URLS = ['https://api-finfo.vndirect.com.vn/v4/ratios', 'https://finfo-api.vndirect.com.vn/v4/ratios'], KEY = 'vst.perank.v1', TTL = 12 * 3600000;
  // all60: mọi mã, hơn mức chung cùng ngày sau 60 phiên, % [2018–2021, từ 2022, số năm hơn / 10] của 20% rẻ nhất và 20% đắt nhất; top60: như trên nhưng chỉ mã từ 80 điểm.
  // poor: điểm mua đắt hơn mức giữa mà lãi quý không tăng nhanh dần; fine: các điểm mua còn lại. port: danh mục thử, % mỗi năm từ 2022 (24 lần bốc); lot: hơn kém nhau mỗi lệnh, %, [2018–2021, từ 2022].
  // Xáo nhãn 4000 lần: chênh lệch bằng thật chỉ gặp 0–1%; đổi ngưỡng từ 30 đến 70% thị trường vẫn đúng ở cả hai giai đoạn. nobank: như port nhưng bỏ ngân hàng, chênh lệch mỏng hơn.
  const FACT = { all60: { low: [3.08, 1.60, 6], high: [-3.93, -1.79, 1] }, top60: { low: [4.36, 2.14, 7], high: [-4.52, -2.36, 3] }, poor: { port: 2.8, nobank: 2.2 }, fine: { port: 10.1, nobank: 4.3 }, lot: [1.80, 2.37] };

  let mem = null, busy = null, tried = 0;
  function read() { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && o.at && o.map ? o : null; } catch (e) { return null; } }
  const iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
  async function get(day) {
    let err;
    for (const u of URLS) {
      try {
        const r = await fetch(u + '?q=' + encodeURIComponent('itemCode:51006~reportDate:' + day) + '&size=6000&fields=code,value');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(), m = {}; if (!Array.isArray(j.data)) throw new Error('dữ liệu lạ');
        j.data.forEach(function (e) { if (/^[A-Z0-9]{3}$/.test(e.code) && isFinite(e.value) && +e.value) m[e.code] = Math.round(+e.value * 100) / 100; });
        return m;
      } catch (e) { err = e; }
    }
    throw err;
  }
  function wrap(o) { o.sorted = Object.keys(o.map).map(function (s) { return o.map[s]; }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; }); return o; }
  function load() {
    const now = Date.now(); if (!mem) { const o = read(); mem = o ? wrap(o) : null; }
    if (mem && now - mem.at < TTL) return Promise.resolve(mem.map);
    if (busy) return busy;
    if (now - tried < 60000) return Promise.resolve(mem ? mem.map : {}); // vừa lỗi: một phút sau mới thử lại
    busy = (async function () {
      for (let k = 0, left = 8; k < 14 && left; k++) { // lùi qua cuối tuần, nghỉ lễ
        const t = now + 7 * 3600000 - k * 86400000, w = new Date(t).getUTCDay(); if (w === 0 || w === 6) continue;
        left--; const m = await get(iso(t)); if (Object.keys(m).length < 300) continue;
        mem = wrap({ at: now, day: iso(t), map: m });
        try { localStorage.setItem(KEY, JSON.stringify({ at: mem.at, day: mem.day, map: m })); } catch (e) { /* đầy bộ nhớ */ }
        return m;
      }
      throw new Error('thiếu số');
    })().catch(function () { tried = now; return mem ? mem.map : {}; }).then(function (m) { busy = null; return m; });
    return busy;
  }
  function info(s) {
    if (!mem || mem.map[s] == null) return null;
    const pe = mem.map[s], l = mem.sorted, med = l[l.length >> 1]; let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < pe) lo = m + 1; else hi = m; }
    return { pe: pe, pos: pe > 0 ? lo / l.length : null, med: med, day: mem.day };
  }
  const cheap = function (s) { const x = info(s); return !x ? null : x.pos != null && x.pos < 0.5; };
  // P/E rẻ hơn mức giữa ở thời điểm trước đây, theo số cuối tháng liền trước (đúng cách đã đo). past(ngày đầu, ngày cuối, giây) tải các tháng cần, nhớ lâu dài vì số cũ không đổi; lỗi mạng thì bỏ tháng đó.
  const KEY2 = 'vst.perank.past.v1'; let old = null;
  const monthOf = function (t) { const d = new Date((t + 7 * 3600) * 1000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)).toISOString().slice(0, 10); }; // ngày cuối tháng trước
  async function past(t0, t1) {
    if (!old) { try { old = JSON.parse(localStorage.getItem(KEY2)) || {}; } catch (e) { old = {}; } }
    const need = []; for (let t = t0; ; t = Math.min(t + 20 * 86400, t1)) { const m = monthOf(t); if (need.indexOf(m) < 0) need.push(m); if (t >= t1) break; }
    let fresh = false;
    await Promise.all(need.map(async function (m) {
      if (old[m]) return;
      try {
        for (let k = 0; k < 12; k++) {
          const t = Date.parse(m + 'T00:00:00Z') - k * 86400000, w = new Date(t).getUTCDay(); if (w === 0 || w === 6) continue;
          const o = await get(iso(t)); if (Object.keys(o).length < 300) continue;
          const x = wrap({ map: o }), med = x.sorted[x.sorted.length >> 1];
          old[m] = Object.keys(o).filter(function (s) { return o[s] > 0 && o[s] < med; }).join(','); fresh = true; return;
        }
      } catch (e) { /* bỏ tháng này */ }
    }));
    if (fresh) { Object.keys(old).sort().slice(0, -6).forEach(function (m) { delete old[m]; }); try { localStorage.setItem(KEY2, JSON.stringify(old)); } catch (e) { /* đầy bộ nhớ */ } }
    return need.filter(function (m) { return old[m]; }).length;
  }
  const sets = {};
  const cheapOn = function (s, t) { const m = monthOf(t), l = old && old[m]; if (!l) return null; if (!sets[m]) { sets[m] = {}; l.split(',').forEach(function (x) { sets[m][x] = 1; }); } return !!sets[m][s]; };
  const n1 = function (v) { return v.toLocaleString('vi-VN', { maximumFractionDigits: 1 }); };
  function text(s) {
    const x = info(s); if (!x) return '';
    if (x.pos == null) return 'Bốn quý gần nhất lỗ nên không có P/E.';
    return 'P/E ' + n1(x.pe) + ', ' + (x.pos < 0.5 ? 'rẻ hơn ' + Math.round((1 - x.pos) * 100) : 'đắt hơn ' + Math.round(x.pos * 100)) + '% số mã đang có lãi (mức giữa ' + n1(x.med) + ').';
  }
  // Câu số đo cho mã vừa đắt vừa không tăng nhanh dần (poor) và mã còn lại.
  const factText = 'Đo từ 2022: điểm mua đắt hơn mức giữa mà lãi quý không tăng nhanh dần thì +' + n1(FACT.poor.port) + '% mỗi năm, các điểm mua còn lại +' + n1(FACT.fine.port) + '%. Bỏ ngân hàng thì chênh lệch mỏng hơn: +' + n1(FACT.poor.nobank) + '% và +' + n1(FACT.fine.nobank) + '%.';
  VST.peRank = { load: load, info: info, cheap: cheap, past: past, cheapOn: cheapOn, text: text, factText: factText, FACT: FACT };
})(typeof window !== 'undefined' ? window : globalThis);
