// Gom số liệu trang Tổng quan đang có thành dữ liệu cho bản tin động (js/motion-market.js, js/motion-symbol.js). Thuần, không gọi mạng, không ước lượng: thiếu mục nào thì để trống mục đó.
//   VST.motionData.market(b, x): b = số liệu bản tin chữ (bulletinData ở js/overview-page.js); x = { now (mili giây), share (phần GTGD cả phiên thường đã khớp tới giờ này, 1 = phiên đã xong), fg: {prev, week, month}, net20 (đồng), approx (chưa có giá cả sàn, chỉ mã đang nhận giá), long (nến VN-Index dài hơn, nối vào trước để đủ phiên tính MA200) }.
//   VST.motionData.symbol(r, x): r = số liệu một mã (SymbolOverview.motionData); x = { now, share, sectors: [{ name, n, pct }], value (đồng, GTGD chốt của mã), sectorDay: kết quả VST.motionData.sectorDay }.
//   VST.motionData.sectorDay(o): nhóm ngành của mã trong phiên, o = { rows (ov.boardRows), info (VST.universe.info), symbol, sector, days ([phiên gọn VST.sectorFlow.pack] cũ → mới), date, live, share, cover (phần GTGD phiên trước của ngành đang có giá, 1 = đủ), index (nến VN-Index) }.
//     Cùng cách tính với bản tin thị trường (% bình quân theo GTGD, VST.flow.sectorAgg) và thẻ Tiền vào / ra theo ngành (mã tăng trừ mã giảm, VST.sectorFlow.pack). Thiếu số thì trả null, cảnh ngành bị bỏ.
// Giá cổ phiếu vào theo nghìn đồng (như mọi nguồn của web), ra theo đồng; tiền ra theo tỷ đồng; phần trăm ra dạng 1,23 (không phải 0,0123).
(function (root) {
  const VST = root.VST = root.VST || {};
  const VN = 7 * 3600, key = (t) => new Date((t + VN) * 1000).toISOString().slice(0, 10);
  const DAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const weekday = (d) => DAYS[new Date(d + 'T00:00:00Z').getUTCDay()];
  const ok = (v) => v != null && isFinite(v), ty = (v) => v / 1e9;
  // Giờ ghi trên bản tin khi phiên chưa xong: giờ nghỉ trưa và sau 14:45 thì đứng ở mốc cuối có khớp lệnh.
  function clock(now) {
    const t = new Date(now + VN * 1000); let m = t.getUTCHours() * 60 + t.getUTCMinutes();
    if (m > 690 && m < 780) m = 690; if (m > 885) m = 885;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  const fgOf = (a) => (a && ok(a.value) ? { value: Math.round(a.value), label: a.label, prev: ok(a.prev) ? Math.round(a.prev) : null, week: ok(a.week) ? Math.round(a.week) : null, month: ok(a.month) ? Math.round(a.month) : null } : null);

  // MA20, MA50, MA200 của 60 phiên gần nhất (trung bình cộng giá đóng cửa, như bản tin chữ và Đồ thị kỹ thuật); mã chưa đủ phiên cho đường nào thì bỏ đường đó. c, d: giá đóng cửa và ngày, phiên cuối là giá đang hiện.
  function maOf(name, d, c, dec) {
    const n = c.length, from = Math.max(0, n - 60), l = [20, 50, 200].filter((k) => n >= k).map(function (k) { const v = []; let s = 0; for (let i = 0; i < n; i++) { s += c[i]; if (i >= k) s -= c[i - k]; if (i >= from) v.push(i >= k - 1 ? s / k : null); } return { k: k, v: v }; });
    return l.length ? { name: name, dec: dec, d: d.slice(from), p: c.slice(from), l: l } : null;
  }

  function market(b, x) {
    x = x || {};
    const ix = b && b.indices && b.indices[0], bars = (b && b.bars) || [];
    if (!ix || !(ix.price > 0) || bars.length < 10) return null;
    const live = b.live ? clock(x.now || 0) : '', share = b.live ? (x.share > 0 ? x.share : 1) : 1;
    const series = bars.slice(-90).map((r) => ({ d: key(r.time), c: r.close }));
    if (series[series.length - 1].d === b.date) series[series.length - 1].c = ix.price;
    // Độ rộng chỉ tính mã HOSE, là các mã trong VN-Index (từ 28/12/2026 gồm cả mã chuyển từ HNX sang); UPCoM không tính vào.
    const h = b.breadth && b.breadth.hose, br = h ? { up: h.up || 0, down: h.down || 0, flat: h.flat || 0, ceil: h.ceil || 0, floor: h.floor || 0 } : null;
    const seen = ['hose', 'hnx', 'upcom'].reduce((a, e) => { const y = b.breadth && b.breadth[e]; return a + (y ? (y.up || 0) + (y.down || 0) + (y.flat || 0) : 0); }, 0), few = !!x.approx && seen < 600; // thanh khoản vẫn là mọi sàn
    const v = b.value || {}, im = b.impact, pts = (l) => (l || []).filter((r) => ok(r.points)).map((r) => [r.symbol, r.points]), f = b.foreign, top = (l) => (l || []).map((r) => [r.symbol, ty(r.net)]);
    const d0 = key(bars[0].time), all = (x.long || []).filter((r) => r.close > 0 && key(r.time) < d0).concat(bars), cs = all.map((r) => r.close), ds = all.map((r) => key(r.time)); if (ds[ds.length - 1] === b.date) cs[cs.length - 1] = ix.price;
    return {
      ma: maOf(ix.name, ds, cs, 2), date: b.date, weekday: weekday(b.date), live: live, approx: !!x.approx, index: { name: ix.name, price: ix.price, chg: ix.chg, pct: ix.pct * 100, high: ix.high, low: ix.low }, series: series,
      breadth: br && br.up + br.down ? br : null,
      value: v.today > 0 ? { today: ty(v.today), avg: v.avg20 > 0 && share >= 0.1 && !few ? ty(v.avg20 * share) : null } : null, // dưới 10% phiên hoặc mới nhận giá vài mã: chưa đủ để so
      sectors: (b.sectors || []).filter((s) => ok(s.pct)).map((s) => ({ name: s.sector, pct: s.pct, value: ty(s.value), n: s.n })),
      impact: im ? { up: pts(im.up), down: pts(im.down) } : null,
      foreign: f && ok(f.net) && f.buy + f.sell > 0 ? { buy: ty(f.buy), sell: ty(f.sell), net: ty(f.net), streak: f.streak || 0, net20: ok(x.net20) ? ty(x.net20) : null, top: f.top ? { buy: top(f.top.buy), sell: top(f.top.sell) } : null } : null,
      fg: b.fg ? fgOf(Object.assign({}, x.fg, b.fg)) : null,
    };
  }

  // Khối ngoại 20 phiên khớp theo ngày của nến: ngày nguồn có số mà mã không được mua bán là 0, ngày nguồn thiếu thì bỏ. Phiên đang xem mà thiếu thì không dựng cảnh.
  function foreignOf(rows, covered, date) {
    const known = new Set(covered || []), l = (rows || []).map((r) => { const d = key(r.time); return { d: d, net: ok(r.net) && !r.missing ? r.net : known.has(d) ? 0 : null }; }).filter((r) => r.net != null && r.d <= date);
    if (!l.length || l[l.length - 1].d !== date) return null;
    const days = l.slice(-20).map((r) => ty(r.net)), last = days[days.length - 1], s = Math.sign(last);
    let streak = 0; for (let i = days.length - 1; i >= 0 && s && Math.sign(days[i]) === s; i--) streak++;
    return { net: last, days: days, streak: s * streak, net20: days.reduce((a, v) => a + v, 0) };
  }
  const quarter = (p) => { const m = String(p || '').match(/(20\d\d)\D*([1-4])(?!\d)/) || String(p || '').match(/([1-4])\D+(20\d\d)/); return m ? 'quý ' + (m[1].length === 4 ? m[2] + '/' + m[1] : m[1] + '/' + m[2]) : ''; };

  function sectorDay(o) {
    const F = VST.flow, S = VST.sectorFlow, info = o.info || {}, own = (s) => info[s] && info[s].sector === o.sector;
    if (!F || !S || !o.sector || !(o.cover >= 0.9)) return null;
    const rows = (o.rows || []).filter((r) => own(r.symbol) && r.price > 0 && r.ref > 0 && r.value > 0), me = rows.find((r) => r.symbol === o.symbol), pct = (r) => (r.price / r.ref - 1) * 100;
    const g = F.sectorAgg(rows.map((r) => ({ sector: o.sector, value: r.value, pct: pct(r) })))[0];
    if (!me || !g || g.traded < 3 || !(g.value >= 1e9) || !ok(g.pct)) return null; // ngành gần như không giao dịch: số % không nói lên gì
    const p = S.pack(o.date, rows).s, side = (k) => Object.keys(p).reduce((a, s) => a + (Math.sign(p[s][0]) === k ? p[s][1] : 0), 0) / 1000, inn = side(1), out = side(-1);
    const past = (o.days || []).filter((d) => d.date < o.date && !d.live).slice(-20), share = o.live ? o.share : 1;
    const sum = past.reduce((a, d) => a + Object.keys(d.s).reduce((b, s) => b + (own(s) ? d.s[s][1] : 0), 0), 0) / 1000;
    const top = rows.slice().sort((a, b) => b.value - a.value).slice(0, 9); if (top.indexOf(me) < 0) top[top.length - 1] = me;
    const ix = o.index || [], l = ix[ix.length - 1], q = ix[ix.length - 2];
    return {
      name: o.sector, pct: g.pct, up: g.up, down: g.down, flat: g.flat, index: l && q && key(l.time) === o.date && q.close > 0 ? (l.close / q.close - 1) * 100 : null,
      value: ty(g.value), avg: past.length >= 15 && sum > 0 && share >= 0.1 ? sum / past.length * share : null, days: past.length, inn: inn, out: out, net: inn - out,
      top: top.map((r) => ({ s: r.symbol, pct: pct(r), v: ty(r.value), lim: r.ceil > 0 && r.price >= r.ceil - 1e-6 ? 'ceil' : r.floor > 0 && r.price <= r.floor + 1e-6 ? 'floor' : '' })),
    };
  }

  function symbol(r, x) {
    x = x || {};
    const raw = ((r && r.bars) || []).filter((b) => b.close > 0), q = r && r.quote;
    if (raw.length < 5 || !q || !(q.price > 0)) return null;
    const px = (v) => Math.round(v * 1000), last = raw[raw.length - 1], date = key(last.time), live = r.live ? clock(x.now || 0) : '';
    const bars = raw.slice(-60).map((b) => { const o = b.open > 0 ? b.open : b.close; return { d: key(b.time), o: px(o), h: px(Math.max(b.high || 0, o, b.close)), l: px(Math.min(b.low > 0 ? b.low : 1e9, o, b.close)), c: px(b.close), v: b.volume || 0 }; });
    const e = bars[bars.length - 1], p = px(q.price), chg = px(q.price) - px(q.prev);
    e.c = p; e.h = Math.max(e.h, p); e.l = Math.min(e.l, p); if (r.vol > 0) e.v = Math.max(e.v, r.vol);
    const sectors = (x.sectors || []).filter((s) => s.n > 0), f = r.fund || {}, pc = (v) => (ok(v) ? v * 100 : null), fo = foreignOf(r.foreign, r.foreignDays, date);
    if (fo) { fo.own = ok(r.own) ? r.own : null; }
    const fund = { quarter: quarter(f.period), pe: f.pe > 0 && f.pe < 1000 ? f.pe : null, pb: f.pb > 0 && f.pb < 1000 ? f.pb : null, roe: pc(f.roe), roeMed: pc(r.roeMed), div: pc(f.dividendYield) };
    const known = sectors.length > 1;
    const cs = raw.map((b) => px(b.close)); cs[cs.length - 1] = p;
    return {
      ma: maOf(r.symbol, raw.map((b) => key(b.time)), cs, 0), date: date, weekday: weekday(date), live: live, share: live ? x.share : 1, symbol: r.symbol, name: r.name || r.symbol, exchange: r.exchange || '', sector: r.sector || '',
      sectors: known ? sectors : [{ name: '', n: 1200, pct: null }], total: known ? sectors.reduce((a, s) => a + s.n, 0) : 1200,
      price: p, chg: chg, pct: q.prev > 0 ? (q.price / q.prev - 1) * 100 : 0, limit: r.limit || '', high: e.h, low: e.l, value: ty(x.value > 0 ? x.value : e.v * p), valueEst: !(x.value > 0),
      bars: bars, index: (r.index || []).slice(-80).map((b) => ({ d: key(b.time), c: b.close })), foreign: fo, fund: fund, rs: r.rs || null, fg: fgOf(r.fg), sectorDay: x.sectorDay || null,
    };
  }

  VST.motionData = { market: market, symbol: symbol, sectorDay: sectorDay, maOf: maOf, foreignOf: foreignOf, quarter: quarter, clock: clock, weekday: weekday };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.motionData;
})(typeof window === 'undefined' ? globalThis : window);
