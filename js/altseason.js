// Mùa altcoin — hàm thuần, chạy được trong Node. Nguồn: kho giá đóng cửa ngày của các coin vốn hóa lớn (VST.CoinCloseSource trong data.js):
//   store = { dates: ['YYYY-MM-DD' theo UTC], syms: { BTC: { ex, c: [giá | null] }, … } }.
// Chỉ số mỗi ngày = % altcoin (bỏ Bitcoin, stablecoin, token gói) có lợi suất `n` ngày cao hơn Bitcoin; ngày có dưới 15 coin đủ giá thì bỏ trống.
//   ≥ 75 Mùa altcoin, ≤ 25 Mùa Bitcoin, ở giữa là chưa rõ. Danh sách coin là top hiện tại nên lịch sử có thiên lệch sống sót.
// basket = rổ altcoin chia đều vốn (đổi tỷ trọng mỗi ngày) so với Bitcoin, mốc 100 ở ngày đầu khung.
// compute(store, { n, days }) → { n, dates, value: [], count: [], basket: [], now, week, month, zone, rows: [{ symbol, r, d (điểm hơn Bitcoin), r7, r30, r90, r365 }], btc: { r7, r30, r90, r365 } } | null
window.VST = window.VST || {};

(function () {
  const ZONES = [[75, 'alt', 'Mùa altcoin', 'Phần lớn altcoin đang tăng mạnh hơn Bitcoin.'], [50, 'lean', 'Nghiêng về altcoin', 'Hơn nửa số altcoin mạnh hơn Bitcoin, chưa đủ rộng để gọi là mùa altcoin.'],
    [25, 'mid', 'Nghiêng về Bitcoin', 'Phần lớn altcoin đang yếu hơn Bitcoin.'], [0, 'btc', 'Mùa Bitcoin', 'Tiền tập trung ở Bitcoin, rất ít altcoin theo kịp.']];
  const MIN = 15;
  const ret = (c, i, k) => (i - k >= 0 && c[i] > 0 && c[i - k] > 0 ? c[i] / c[i - k] - 1 : null);

  function zone(v) { const z = v > 25 ? ZONES.find((x) => v >= x[0]) : ZONES[3]; return { id: z[1], label: z[2], text: z[3] }; }

  function compute(store, o) {
    o = o || {};
    const n = o.n || 90, D = store && store.dates ? store.dates.length : 0, B = store && store.syms && store.syms.BTC;
    if (!B || D < n + 5) return null;
    const alts = Object.keys(store.syms).filter((s) => s !== 'BTC'), from = Math.max(n, D - (o.days || 365));
    const value = [], count = [], basket = [];
    let idx = 100;
    for (let i = from; i < D; i++) {
      const b = ret(B.c, i, n);
      let up = 0, m = 0, s = 0, k = 0;
      alts.forEach(function (a) {
        const c = store.syms[a].c, r = ret(c, i, n), d = ret(c, i, 1);
        if (r != null) { m++; if (b != null && r > b) up++; }
        if (d != null) { s += d; k++; }
      });
      value.push(b != null && m >= MIN ? up / m * 100 : null);
      count.push(m);
      const bd = ret(B.c, i, 1);
      if (i > from && k && bd != null) idx *= (1 + s / k) / (1 + bd);
      basket.push(idx);
    }
    const e = D - 1, L = value.length - 1, at = (k) => (L - k >= 0 ? value[L - k] : null);
    if (value[L] == null) return null;
    const all = (c) => ({ r7: ret(c, e, 7), r30: ret(c, e, 30), r90: ret(c, e, 90), r365: ret(c, e, 365) }), base = ret(B.c, e, n);
    const rows = alts.map((a) => { const c = store.syms[a].c, r = ret(c, e, n); return Object.assign({ symbol: a, r: r, d: r == null ? null : r - base }, all(c)); }).filter((x) => x.d != null).sort((x, y) => y.d - x.d);
    return { n: n, dates: store.dates.slice(from), value: value, count: count, basket: basket, now: value[L], week: at(7), month: at(30), zone: zone(value[L]), rows: rows, btc: Object.assign({ r: base }, all(B.c)) };
  }

  // Các đợt mùa altcoin / mùa Bitcoin trong lịch sử đang có: [{ id, from, to, days }] (bỏ đợt dưới 5 ngày).
  function spells(res) {
    const out = [];
    let cur = null;
    res.value.forEach(function (v, i) {
      const id = v == null ? null : v >= 75 ? 'alt' : v <= 25 ? 'btc' : null;
      if (cur && cur.id === id) { cur.to = res.dates[i]; cur.days++; return; }
      if (cur && cur.days >= 5) out.push(cur);
      cur = id ? { id: id, from: res.dates[i], to: res.dates[i], days: 1 } : null;
    });
    if (cur && cur.days >= 5) out.push(cur);
    return out;
  }

  VST.altseason = { compute: compute, zone: zone, spells: spells, MIN: MIN };
})();
