// Lợi nhuận quý mới nhất đã công bố của mọi mã (VST.earnings): so cùng kỳ năm trước và so với mức tăng của quý liền trước.
// Nguồn: API finfo VNDirect /v4/financial_statements (báo cáo QUARTER; 23000 = LNST cổ đông công ty mẹ, thiếu thì 23800 = LNST), 6 lệnh cho cả thị trường, nhớ 12 giờ.
//   load() → Promise<{ MÃ: { q: 'YYYY-MM-DD', a, b, p, o } }> (a quý này, b cùng kỳ, p quý trước, o cùng kỳ quý trước; đồng). Lỗi mạng: bản cũ hoặc {}, không ném lỗi.
//   info(mã) → { kind, g, gp, a, q } | null; accOn(mã, t) như kind = 'acc' nhưng theo số đã có ở thời điểm t; poor(mã) lãi quý không tăng nhanh dần mà P/E lại đắt hơn mức giữa thị trường (js/pe-rank.js, tải kèm); best(mã) tăng nhanh dần và P/E rẻ hơn mức giữa; rank(mã) 0 tăng nhanh dần, 0,5 tăng nhanh dần nhưng đắt, 1 còn lại, 2 poor, 3 giảm trên 20%; tag(mã) nhãn HTML; text(mã) câu đủ.
// Đo trên giá thật từ 2014 (tests/strategy-research.js, money=26&earn=1|2|3), chỉ dùng số đã công bố trước ngày mua: xem FACT.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const URLS = ['https://api-finfo.vndirect.com.vn/v4/financial_statements', 'https://finfo-api.vndirect.com.vn/v4/financial_statements'], KEY = 'vst.earn.v2', TTL = 12 * 3600000;
  // port: danh mục thử chỉ mua nhóm đó, % mỗi năm [từ 2014, từ 2022] (24 lần bốc); lot: lãi TB mỗi lệnh sau phí; all20: mọi mã, hơn mức chung cùng ngày sau 20 phiên, % và số năm hơn / 13.
  // late: danh mục thử mua mã để sau có lãi quý tăng nhanh dần, từ 2022 (12 lần bốc). Xáo nhãn 4000 lần (perm=1): chênh lệch của acc bằng hoặc hơn thật ở 0,1% (trước 2022), 1,8% (từ 2022), 0% (gộp).
  const FACT = { late: -2.8, acc: { port: [22.3, 9.5], lot: [3.88, 0.89], all20: [0.46, 0.30, 11] }, rest: { port: [14.0, 3.9], lot: [2.25, -0.05] }, drop: { port: [1.0, -3.7], lot: [0.83, -0.32], all20: [-0.83, -0.33, 0] } };

  // Ngày cuối của quý cách quý vừa kết thúc k quý (now: ms, giờ VN).
  function quarter(now, k) {
    const d = new Date(now + 7 * 3600000), n = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3) - 1 - k;
    return new Date(Date.UTC(Math.floor(n / 4), (n % 4) * 3 + 3, 0)).toISOString().slice(0, 10);
  }
  // rows: { 'ngày cuối quý': { MÃ: lãi } }, qs: các quý mới → cũ (đủ 7 quý, có thể thiếu quý 3). Quý mới nhất có số, chỉ xét hai quý gần nhất.
  // skip: bỏ qua số quý mới nhất này (1 = coi như quý mới nhất chưa công bố, dùng cho accOn).
  function build(rows, qs, skip) {
    const out = {}, v = function (i, s) { const m = rows[qs[i]]; return m && m[s] != null ? m[s] : null; };
    (skip ? [1] : [1, 0]).forEach(function (i) { Object.keys(rows[qs[i]] || {}).forEach(function (s) { if (v(i + 4, s) != null) out[s] = { q: qs[i], a: v(i, s), b: v(i + 4, s), p: v(i + 1, s), o: v(i + 5, s) }; }); });
    return out;
  }
  function kindOf(x) {
    if (!x || x.a == null || x.b == null) return null;
    const g = x.b > 0 ? x.a / x.b - 1 : null, gp = x.o > 0 && x.p != null ? x.p / x.o - 1 : null;
    const kind = x.a <= 0 ? 'loss' : g == null ? 'turn' : g < -0.2 ? 'drop' : g < 0 ? 'dip' : gp != null && g > 0 && g > gp ? 'acc' : 'up';
    return { kind: kind, g: g, gp: gp, a: x.a, q: x.q };
  }

  let mem = null, busy = null;
  function read() { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && o.at && o.map && o.prev ? o : null; } catch (e) { return null; } }
  async function get(day) {
    let err;
    for (const u of URLS) {
      try {
        const r = await fetch(u + '?q=' + encodeURIComponent('reportType:QUARTER~itemCode:23000,23800~fiscalDate:' + day) + '&size=6000&fields=code,itemCode,numericValue');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(), m = {}, m2 = {}; if (!Array.isArray(j.data)) throw new Error('dữ liệu lạ');
        j.data.forEach(function (e) { if (/^[A-Z0-9]{3}$/.test(e.code) && isFinite(e.numericValue)) (+e.itemCode === 23000 ? m : m2)[e.code] = Math.round(+e.numericValue / 1e6) * 1e6; });
        return Object.assign(m2, m);
      } catch (e) { err = e; }
    }
    throw err;
  }
  function load() {
    const now = Date.now(); mem = mem || read();
    if (mem && now - mem.at < TTL) return Promise.resolve(mem.map);
    if (busy) return busy;
    const qs = [0, 1, 2, 3, 4, 5, 6].map(function (k) { return quarter(now, k); }), need = [0, 1, 2, 4, 5, 6];
    busy = Promise.all(need.map(function (k) { return get(qs[k]); })).then(function (l) {
      const rows = {}; need.forEach(function (k, i) { rows[qs[k]] = l[i]; });
      const map = build(rows, qs); if (Object.keys(map).length < 100) throw new Error('thiếu số');
      const old = {}, pv = build(rows, qs, 1); Object.keys(pv).forEach(function (s) { if (kindOf(pv[s]).kind === 'acc') old[s] = 1; });
      mem = { at: now, map: map, prev: { q: qs[1], acc: old } };
      try { localStorage.removeItem('vst.earn.v1'); localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* đầy bộ nhớ */ }
      return map;
    }).catch(function () { return mem ? mem.map : {}; }).then(function (m) { busy = null; return m; });
    return busy;
  }
  const info = function (s) { return kindOf(mem && mem.map[s]); };
  // Ở thời điểm t (giây) trước đây, lãi quý đã công bố lúc đó có đang tăng nhanh dần không: coi như báo cáo quý ra đủ sau khi hết quý 31 ngày (hạn nộp là 30 ngày). Quá cũ (trước 2 quý gần nhất) hoặc chưa có số: null.
  function accOn(s, t) {
    if (!mem) return null; const out = function (q) { return Date.parse(q + 'T00:00:00Z') / 1000 + 31 * 86400 <= t; }, x = mem.map[s];
    if (x && x.q !== mem.prev.q && out(x.q)) return kindOf(x).kind === 'acc';
    const q0 = Date.parse(mem.prev.q + 'T00:00:00Z') / 1000; return out(mem.prev.q) && t < q0 + 215 * 86400 ? !!mem.prev.acc[s] : null;
  }
  const poor = function (s) { const x = info(s); return !!x && x.kind !== 'acc' && !!VST.peRank && VST.peRank.cheap(s) === false; };
  // Tăng nhanh dần và P/E rẻ hơn mức giữa. Đo lại trên lệnh khác (nb=1: mã từ 80 điểm lúc KHÔNG báo điểm mua, 16 lần bốc): chỉ mua nhóm này +10,5% mỗi năm từ 2022, mọi mã từ 80 điểm +3,3%, mã không có điều nào 0%; ở điểm mua cũng +10,5%.
  const BEST = { nb: [10.5, 7.3, 15.3], nbAll: 3.3, nbNone: 0, buy: 10.5 };
  const best = function (s) { const x = info(s); return !!x && x.kind === 'acc' && !!VST.peRank && VST.peRank.cheap(s) === true; };
  const rank = function (s) { const x = info(s); return !x ? 1 : x.kind === 'acc' ? (VST.peRank && VST.peRank.cheap(s) === false ? 0.5 : 0) : x.kind === 'drop' ? 3 : poor(s) ? 2 : 1; };
  const n1 = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%'; };
  const pc = function (v) { return v > 9.99 ? 'hơn 10 lần' : Math.round(Math.abs(v) * 100) + '%'; };
  const qn = function (q) { return 'Quý ' + Math.ceil(+q.slice(5, 7) / 3) + '/' + q.slice(0, 4); };
  const ty = function (v) { return Math.abs(v) >= 1e9 ? Math.round(Math.abs(v) / 1e9).toLocaleString('vi-VN') + ' tỷ' : (Math.abs(v) / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tỷ'; };

  function text(s) {
    const x = info(s); if (!x) return '';
    if (x.kind === 'loss') return qn(x.q) + ' lỗ ' + ty(x.a) + '.';
    if (x.kind === 'turn') return qn(x.q) + ' lãi ' + ty(x.a) + ', cùng kỳ lỗ.';
    return qn(x.q) + ' lãi ' + ty(x.a) + ', ' + (x.g < 0 ? 'giảm ' : 'tăng ') + pc(x.g) + ' so cùng kỳ' + (x.gp == null ? '' : x.kind === 'acc' ? ', nhanh hơn quý trước (' + (x.gp < 0 ? 'giảm ' : 'tăng ') + pc(x.gp) + ')' : x.kind === 'up' ? ', chậm hơn quý trước (tăng ' + pc(x.gp) + ')' : '') + '.';
  }
  function fact(k) {
    const f = k === 'acc' ? FACT.acc : k === 'drop' ? FACT.drop : FACT.rest;
    return k === 'acc' ? 'Đo từ 2022: chỉ mua mã lãi quý tăng nhanh dần thì ' + n1(f.port[1]) + ' mỗi năm, các điểm mua còn lại ' + n1(FACT.rest.port[1]) + '; tốt hơn ở 10/13 năm.'
      : k === 'drop' ? 'Đo từ 2022: chỉ mua mã lãi quý giảm trên 20% thì ' + n1(f.port[1]) + ' mỗi năm; tính trên mọi mã, nhóm này kém mức chung cả 13/13 năm.' : '';
  }
  const bestText = 'Vừa tăng nhanh dần vừa rẻ: đo từ 2022, chỉ mua mã từ 80 điểm có cả hai thì +' + String(BEST.nb[0]).replace('.', ',') + '% mỗi năm (tùy mã mua được, ' + String(BEST.nb[1]).replace('.', ',') + ' đến ' + String(BEST.nb[2]).replace('.', ',') + '%), mọi mã từ 80 điểm +' + String(BEST.nbAll).replace('.', ',') + '%.';
  // Nhãn trong danh sách: chỉ gắn nhóm có khác biệt khi đo. late: mã thuộc nhóm để sau (VST.edge.later): lãi quý tốt cũng không cứu được nhóm này (weak=1), nên nhãn để xám.
  function tag(s, late) {
    const x = info(s), esc = VST.escapeHtml; if (!x) return '';
    if (['acc', 'drop', 'loss'].indexOf(x.kind) < 0) return poor(s) ? ' <span class="dly-tag dly-warn" title="' + esc(VST.peRank.text(s) + ' ' + text(s) + ' ' + VST.peRank.factText) + '">Không rẻ, lãi chưa tăng tốc</span>' : '';
    return ' <span class="dly-tag ' + (x.kind === 'acc' ? (late ? '' : 'dly-buy') : x.kind === 'drop' ? 'dly-warn' : '') + '" title="' + esc(text(s) + ' ' + (late && x.kind === 'acc' ? 'Nhưng mã thuộc nhóm để sau: có cả hai thì từ 2022 vẫn ' + n1(FACT.late) + ' mỗi năm.' : best(s) ? VST.peRank.text(s) + ' ' + bestText : fact(x.kind))) + '">' + (x.kind === 'acc' ? 'Lãi quý tăng nhanh dần' + (best(s) ? ', P/E rẻ' : '') : x.kind === 'drop' ? 'Lãi quý giảm ' + pc(x.g) : 'Quý gần nhất lỗ') + '</span>';
  }
  const loadAll = function () { return Promise.all([load(), VST.peRank ? VST.peRank.load() : null]).then(function (l) { return l[0]; }); };
  // Mã đang nắm công bố lãi quý giảm hoặc lỗ thì bán luôn (sellq=1, 24 lần bốc): 22,6 | 7,9% mỗi năm từ 2014 | từ 2022, so với 21,4 | 6,8% khi chỉ theo luật bán; khoảng may rủi còn rộng hơn chênh lệch này.
  const badHoldText = 'Khi chạy thử, bán luôn mã vừa công bố lãi quý giảm hoặc lỗ thì cả danh mục hơn khoảng 1 điểm % mỗi năm, mức này còn trong biên may rủi.';
  // Chờ tải tối đa ms (mặc định 4 giây) rồi đi tiếp, để danh sách mã không bị chậm theo.
  const ready = function (ms) { return Promise.race([loadAll(), new Promise(function (ok) { setTimeout(ok, ms || 4000); })]); };
  VST.earnings = { ready: ready, load: loadAll, info: info, accOn: accOn, poor: poor, best: best, bestText: bestText, BEST: BEST, rank: rank, tag: tag, text: text, fact: fact, badHoldText: badHoldText, build: build, kindOf: kindOf, quarter: quarter, FACT: FACT };
})(typeof window !== 'undefined' ? window : globalThis);
