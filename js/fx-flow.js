// Khối đặc thù của trang Forex & Vàng: phần tính thuần (VST.fxFlow, chạy được trong Node) và lấy số liệu (VST.FxFlowSource). Vẽ ở js/fx-flow-card.js.
//   Vị thế quỹ     CFTC, báo cáo COT hợp đồng tương lai Mỹ (nhóm "non-commercial" = quỹ đầu cơ lớn): số chốt thứ Ba, công bố thứ Sáu. Đồng tiền ghi theo USD,
//                  nên mua ròng yên = đặt cửa yên tăng (USD/JPY giảm). Giá đi kèm: trung bình tuần của Frankfurter.
//   Bạc, vàng/bạc  Frankfurter v2 (tỷ giá tham chiếu các ngân hàng trung ương: vàng, bạc từ 1991, bạch kim, palađi) + gold-api.com (giá bạc, vàng gần thời gian thực).
//   Biên độ ngày   tính từ lịch sử tỷ giá ECB mà trang đã tải sẵn (không hỏi thêm nguồn nào).
// Mọi nguồn miễn phí, không khóa, cho trình duyệt gọi thẳng (đã thử thật 26/12/2026).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400000, HOUR = 3600000, WEEKS = 157; // ~3 năm
  // unit: số đơn vị khi ghi giá (100 yên). px: false = không vẽ kèm giá.
  const ASSETS = [
    { id: 'XAU', code: '088691', name: 'Vàng', sub: 'ounce', unit: 1, dp: 0 }, { id: 'XAG', code: '084691', name: 'Bạc', sub: 'ounce', unit: 1, dp: 2 },
    { id: 'USD', code: '098662', name: 'Đô la Mỹ', sub: 'chỉ số DXY', unit: 1, dp: 1 }, { id: 'EUR', code: '099741', name: 'Euro', sub: 'EUR', unit: 1, dp: 3 },
    { id: 'GBP', code: '096742', name: 'Bảng Anh', sub: 'GBP', unit: 1, dp: 3 }, { id: 'JPY', code: '097741', name: 'Yên Nhật', sub: 'JPY', unit: 100, dp: 3 },
    { id: 'AUD', code: '232741', name: 'Đô la Úc', sub: 'AUD', unit: 1, dp: 3 }, { id: 'CAD', code: '090741', name: 'Đô la Canada', sub: 'CAD', unit: 1, dp: 3 },
    { id: 'CHF', code: '092741', name: 'Franc Thụy Sĩ', sub: 'CHF', unit: 1, dp: 3 }, { id: 'NZD', code: '112741', name: 'Đô la New Zealand', sub: 'NZD', unit: 1, dp: 3 },
  ];
  const METALS = [{ id: 'XAU', name: 'Vàng', dp: 0 }, { id: 'XAG', name: 'Bạc', dp: 2 }, { id: 'XPT', name: 'Bạch kim', dp: 0 }, { id: 'XPD', name: 'Palađi', dp: 0 }];

  function num(v) { if (v == null || v === '') return null; const n = Number(v); return isFinite(n) ? n : null; }
  const ms = (d) => Date.parse(d + 'T00:00:00Z');
  const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
  // % số phần tử trong mảng thấp hơn v.
  function rank(arr, v) { const a = arr.filter((x) => x != null); return a.length < 2 || v == null ? null : a.filter((x) => x < v).length / (a.length - 1) * 100; }

  // ---------- Vị thế quỹ (COT) ----------

  // CFTC → { XAU: { d: [ngày chốt], long, short, net, oi } … } cũ → mới. Dòng thiếu số bị bỏ, ngày trùng giữ dòng cuối.
  function parseCot(rows) {
    const by = {}, out = {};
    ASSETS.forEach((a) => { by[a.code] = {}; });
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      const m = by[r && r.cftc_contract_market_code], d = String((r && r.report_date_as_yyyy_mm_dd) || '').slice(0, 10);
      const l = num(r && r.noncomm_positions_long_all), s = num(r && r.noncomm_positions_short_all), oi = num(r && r.open_interest_all);
      if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(d) || l == null || s == null || !(oi > 0)) return;
      m[d] = [l, s, oi];
    });
    ASSETS.forEach(function (a) {
      const ds = Object.keys(by[a.code]).sort();
      if (ds.length < 10) return;
      const o = { d: ds, long: [], short: [], net: [], oi: [] };
      ds.forEach((d) => { const x = by[a.code][d]; o.long.push(x[0]); o.short.push(x[1]); o.net.push(x[0] - x[1]); o.oi.push(x[2]); });
      out[a.id] = o;
    });
    return out;
  }

  // Báo cáo gần nhất cách `days` ngày: dịp lễ CFTC chốt lệch ngày (có tuần hai báo cáo), nên không lấy đơn giản là dòng liền trước. Lệch quá 4 ngày → −1.
  function backIndex(ds, i, days) {
    const want = ms(ds[i]) - days * DAY;
    let best = -1, gap = 4.5 * DAY;
    for (let k = i - 1; k >= 0; k--) { const g = Math.abs(ms(ds[k]) - want); if (g < gap) { gap = g; best = k; } if (ms(ds[k]) < want - 5 * DAY) break; }
    return best;
  }

  // → { date, long, short, net, pct (net / hợp đồng mở, %), chg (đổi trong ~7 ngày), chg4 (~4 tuần), rank (cao hơn bao nhiêu % số tuần), hi, lo, flip (ngày đổi bên gần nhất), n }.
  function cotStat(o) {
    if (!o || !o.d.length) return null;
    const i = o.d.length - 1, net = o.net[i], w = backIndex(o.d, i, 7), m = backIndex(o.d, i, 28);
    let flip = null;
    for (let k = i - 1; k >= 0; k--) if ((o.net[k] >= 0) !== (net >= 0)) { flip = o.d[k + 1]; break; }
    return { date: o.d[i], long: o.long[i], short: o.short[i], net: net, pct: net / o.oi[i] * 100, longPct: o.long[i] / (o.long[i] + o.short[i]) * 100,
      chg: w < 0 ? null : net - o.net[w], chg4: m < 0 ? null : net - o.net[m], rank: rank(o.net, net), hi: Math.max.apply(null, o.net), lo: Math.min.apply(null, o.net), flip: flip, n: o.d.length };
  }

  // Frankfurter v2 (gốc USD: số đơn vị đổi được 1 USD) → { d: [ngày], r: { XAU: [USD một đơn vị] … } }; ngày thiếu → null.
  function parseRates(rows) {
    const by = {}, q = {};
    (Array.isArray(rows) ? rows : []).forEach(function (x) {
      const v = num(x && x.rate);
      if (!x || x.base !== 'USD' || !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || !(v > 0)) return;
      (by[x.date] = by[x.date] || {})[x.quote] = 1 / v; q[x.quote] = 1;
    });
    const d = Object.keys(by).sort(), r = {};
    Object.keys(q).forEach((k) => { r[k] = d.map((x) => (by[x][k] == null ? null : by[x][k])); });
    return { d: d, r: r };
  }

  // Giá trung bình tuần đặt vào từng ngày báo cáo (tuần bắt đầu thứ Hai chứa ngày đó). DXY tính bằng VST.macro.dxy.
  function priceAt(weekly, id, dates, unit) {
    const m = {};
    weekly.d.forEach(function (d, i) {
      if (id !== 'USD') { const v = weekly.r[id] && weekly.r[id][i]; if (v > 0) m[d] = v * (unit || 1); return; }
      const x = {}; ['EUR', 'JPY', 'GBP', 'CAD', 'SEK', 'CHF'].forEach((k) => { const v = weekly.r[k] && weekly.r[k][i]; if (v > 0) x[k] = 1 / v; });
      const v = VST.macro && VST.macro.dxy(x); if (v > 0) m[d] = v;
    });
    return dates.map(function (d) { const t = ms(d), mon = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY, v = m[dayKey(mon)]; return v == null ? null : v; });
  }

  // ---------- Bạc và tỷ lệ vàng / bạc ----------

  // Tuần → { d, v: [vàng / bạc] }, bỏ tuần thiếu số.
  function ratioSeries(w) {
    const o = { d: [], v: [] }, a = w.r.XAU || [], b = w.r.XAG || [];
    w.d.forEach((d, i) => { if (a[i] > 0 && b[i] > 0) { o.d.push(d); o.v.push(a[i] / b[i]); } });
    return o;
  }

  // now: tỷ lệ hiện tại. → { now, rank (so mọi tuần), rank10 (10 năm), avg, hi, hiD, lo, loD, from }.
  function ratioStat(s, now) {
    if (!s.v.length || !(now > 0)) return null;
    let hi = 0, lo = 0, sum = 0;
    s.v.forEach((v, i) => { sum += v; if (v > s.v[hi]) hi = i; if (v < s.v[lo]) lo = i; });
    const from10 = dayKey(ms(s.d[s.d.length - 1]) - 3652 * DAY);
    return { now: now, rank: rank(s.v, now), rank10: rank(s.v.filter((v, i) => s.d[i] >= from10), now), avg: sum / s.v.length, hi: s.v[hi], hiD: s.d[hi], lo: s.v[lo], loD: s.d[lo], from: s.d[0] };
  }

  // Giá và % thay đổi của một kim loại trên chuỗi ngày (bỏ thứ Bảy, Chủ nhật). live: { px, at } giá mới hơn; cuối tuần tính là của thứ Sáu.
  function metalRow(day, id, live) {
    const v = day.r[id] || [], pts = [];
    day.d.forEach((d, i) => { if (v[i] > 0 && new Date(ms(d)).getUTCDay() % 6) pts.push([d, v[i]]); });
    if (!pts.length) return null;
    const last = pts[pts.length - 1], ld = live ? new Date(live.at).getUTCDay() : 1, on = live ? ms(dayKey(live.at)) - (ld === 6 ? 1 : ld === 0 ? 2 : 0) * DAY : 0;
    const now = live ? live.px : last[1], base = Math.max(ms(last[0]), on);
    const back = (n) => { for (let i = pts.length - 1; i >= 0; i--) if (ms(pts[i][0]) <= base - n * DAY) return (now / pts[i][1] - 1) * 100; return null; };
    const yr = pts.filter((p) => ms(p[0]) >= base - 365 * DAY).map((p) => p[1]), hi = Math.max.apply(null, yr.concat(now));
    return { id: id, now: now, date: last[0], d1: back(1), w1: back(7), m1: back(30), y1: back(365), fromHi: (now / hi - 1) * 100 };
  }

  // ---------- Biên độ mỗi ngày của từng cặp ----------

  // series: chuỗi ECB của VST.forex. → [{ pair, pips, pct (trung bình |thay đổi| 20 phiên), x (so với trung bình cả năm), last (pip phiên gần nhất) }], sôi động nhất trước.
  function ranges(pairs, series, n) {
    const F = VST.forex, out = [];
    pairs.forEach(function (p) {
      const s = F.pairSeries(p, series), mv = [], pc = [];
      for (let i = 1; i < s.length; i++) { mv.push(Math.abs(s[i][1] - s[i - 1][1])); pc.push(Math.abs(s[i][1] / s[i - 1][1] - 1) * 100); }
      const k = n || 20;
      if (pc.length < k + 40) return;
      const avg = (a) => a.reduce((t, x) => t + x, 0) / a.length, yr = avg(pc.slice(-260)), now = avg(pc.slice(-k));
      if (!(yr > 0)) return;
      out.push({ pair: p, pips: avg(mv.slice(-k)) / F.pip(p), pct: now, x: now / yr, last: mv[mv.length - 1] / F.pip(p) });
    });
    return out.sort((a, b) => b.x - a.x);
  }

  VST.fxFlow = { ASSETS: ASSETS, METALS: METALS, parseCot: parseCot, backIndex: backIndex, cotStat: cotStat, parseRates: parseRates, priceAt: priceAt, ratioSeries: ratioSeries,
    ratioStat: ratioStat, metalRow: metalRow, ranges: ranges, rank: rank };

  class FxFlowSource {
    constructor(o) {
      o = o || {};
      this.get = o.get || ((u) => VST.http.fetchJson(u));
      this.kv = o.kv || (VST.kvStore ? VST.kvStore('vst-cache', 'kv') : null);
      this.frank = 'https://api.frankfurter.dev/v2/rates?base=USD&quotes=';
      this.cftc = 'https://publicreporting.cftc.gov/resource/6dca-aqww.json';
    }

    // Kho IndexedDB: dùng lại tới khi quá ttl; tải lỗi mà còn bản cũ thì trả bản cũ (stale).
    async _kept(key, ttl, load) {
      const old = this.kv ? await this.kv.get(key).catch(() => null) : null;
      if (old && Date.now() - old.at < ttl) return Object.assign({ stale: false }, old);
      try {
        const r = { at: Date.now(), data: await load() };
        if (this.kv) await this.kv.set(key, r);
        return Object.assign({ stale: false }, r);
      } catch (e) { if (old) return Object.assign({}, old, { stale: true }); throw e; }
    }

    // → { data: { cot, week (giá trung bình tuần, có thể null) } }
    cot() {
      return this._kept('fxf.cot.v1', 3 * HOUR, async () => {
        const from = dayKey(Date.now() - WEEKS * 7 * DAY), codes = ASSETS.map((a) => "'" + a.code + "'").join(',');
        const url = this.cftc + '?$select=cftc_contract_market_code,report_date_as_yyyy_mm_dd,open_interest_all,noncomm_positions_long_all,noncomm_positions_short_all&$where=' +
          encodeURIComponent('cftc_contract_market_code in(' + codes + ") AND report_date_as_yyyy_mm_dd >= '" + from + "'") + '&$order=report_date_as_yyyy_mm_dd&$limit=5000';
        const a = await Promise.all([this.get(url), this.get(this.frank + 'XAU,XAG,EUR,GBP,JPY,AUD,CAD,CHF,NZD,SEK&from=' + from + '&group=week').catch(() => null)]);
        const cot = parseCot(a[0]);
        if (!Object.keys(cot).length) throw new VST.DataError('Chưa đọc được báo cáo vị thế của CFTC.');
        return { cot: cot, week: a[1] ? parseRates(a[1]) : null };
      });
    }

    // Tỷ lệ vàng / bạc trung bình tuần từ 1991.
    ratio() {
      return this._kept('fxf.ratio.v1', 24 * HOUR, async () => {
        const s = ratioSeries(parseRates(await this.get(this.frank + 'XAU,XAG&from=1991-01-01&group=week')));
        if (s.v.length < 500) throw new VST.DataError('Chưa đọc được lịch sử giá bạc.');
        return s;
      });
    }

    // Giá ngày bốn kim loại quý trong 400 ngày.
    metals() {
      return this._kept('fxf.metals.v1', 3 * HOUR, async () => {
        const r = parseRates(await this.get(this.frank + METALS.map((m) => m.id).join(',') + '&from=' + dayKey(Date.now() - 400 * DAY)));
        if (!r.r.XAG) throw new VST.DataError('Chưa đọc được giá bạc.');
        return r;
      });
    }

    // Giá gần thời gian thực → { XAU: { px, at }, XAG: … }; lỗi → null.
    async live() {
      const one = async (id) => { const j = await this.get('https://api.gold-api.com/price/' + id), px = num(j && j.price), at = Date.parse(j && j.updatedAt); return px > 0 && Date.now() - at < 3 * DAY ? { px: px, at: at } : null; };
      const a = await Promise.all(['XAU', 'XAG'].map((k) => one(k).catch(() => null)));
      return { XAU: a[0], XAG: a[1] };
    }
  }
  VST.FxFlowSource = FxFlowSource;
})(typeof window !== 'undefined' ? window : globalThis);
