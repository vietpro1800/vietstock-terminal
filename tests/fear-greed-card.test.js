// Kiểm thử thẻ Sợ hãi & Tham lam chạy trong phiên (js/fear-greed-card.js) với đồng hồ và giá giả. Chạy: `node tests/fear-greed-card.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  globalThis.document = { hidden: false, activeElement: null };
  const J = (f) => require(path.join(__dirname, '../js', f));
  J('config.js'); J('consult.js'); J('fear-greed.js'); J('fear-greed-card.js');
  VST.ForeignSource = { vnToday: function (now) {
    const t = new Date((now != null ? now : Date.now()) + 7 * 3600000);
    return { date: t.toISOString().slice(0, 10), closed: t.getUTCHours() * 60 + t.getUTCMinutes() >= 930 };
  } };
  const F = VST.fearGreed;
  let clock = 0;
  Date.now = () => clock;
  const at = (s) => { clock = Date.parse(s + ':00+07:00'); };
  const results = [];
  async function test(name, fn) { try { await fn(); results.push([name]); } catch (e) { results.push([name, e.message]); } }
  function eq(a, b, m) { if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, m) { if (!c) throw new Error(m || 'điều kiện sai'); }

  const dates = [];
  for (let t = Date.parse('2026-12-24T00:00:00Z'); dates.length < 420; t -= 86400000) { const w = new Date(t).getUTCDay(); if (w && w < 6) dates.unshift(new Date(t).toISOString().slice(0, 10)); }
  let seed = 3;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let p = 1500;
  const all = dates.map((d) => { p *= 1 + (r() - 0.5) * 0.03; return { time: Date.parse(d + 'T00:00:00Z') / 1000 - 25200, close: p, volume: 5e8 + r() * 3e8 }; });
  const last = all.length - 1;
  const part = Object.assign({}, all[last], { volume: 1e8 }); // nến hôm nay lúc giữa phiên
  const syms = {};
  for (let s = 0; s < 400; s++) { let c = 10 + s / 10; syms['M' + s] = { ex: ['hose', 'hnx', 'upcom'][s % 3], c: dates.slice(90, 419).map(() => (c = c * (1 + (r() - 0.5) * 0.05))) }; }
  const store = () => ({ dates: dates.slice(90, 419), syms: syms, pending: '2026-12-24' });

  function make(opts) {
    const h = {};
    const body = { innerHTML: '', addEventListener: (k, f) => { h[k] = f; }, querySelector: () => null, contains: () => false, visible: true,
      getClientRects: function () { return this.visible ? [1] : []; } };
    const note = { textContent: '' };
    let quotes = {};
    const card = new VST.FearGreedCard(Object.assign({ body: body, note: note, source: { getHistoryRange: async () => card.feed }, quoteOf: (s) => quotes[s] || null }, opts));
    card.feed = all.slice(0, last);
    return { card: card, body: body, note: note, price: (k) => { quotes = {}; Object.keys(syms).forEach((s) => { const c = syms[s].c; quotes[s] = { price: c[c.length - 1] * k, ref: c[c.length - 1] }; }); } };
  }

  await test('trước giờ mở cửa: hiện phiên trước, không ghi đang chạy', async function () {
    at('2026-12-24T08:50');
    const x = make();
    x.card.feed = all.slice(0, last).concat(Object.assign({}, all[last], { volume: 0 }));
    await x.card.load(); x.card.setStore(store());
    eq(x.note.textContent, 'Phiên 23/12');
    eq(x.card.live, null);
  });

  await test('onResult: báo mỗi lần điểm tính lại (để bản tin viết lại cùng số với thẻ)', async function () {
    at('2026-12-24T08:50');
    const got = [];
    const x = make({ onResult: (r) => got.push(r) });
    await x.card.load(); x.card.setStore(store());
    ok(got.length >= 2, 'gọi sau khi có nến và sau khi có kho giá: ' + got.length);
    ok(got[got.length - 1] === x.card.res, 'đưa kết quả mới nhất');
  });

  await test('trong phiên: ngày hôm nay, đủ 6 thành phần, điểm đổi theo giá realtime, có giờ', async function () {
    at('2026-12-24T10:35');
    const x = make();
    await x.card.load(); x.card.setStore(store());
    eq(x.note.textContent, 'Phiên 23/12');
    x.card.setIndexLive(all.slice(last - 30, last).concat(part));
    eq(x.note.textContent, 'Đang chạy 24/12 · 10:35');
    ok(x.card.live.held, 'chưa có giá realtime → giữ số phiên trước');
    ok(/đang giữ theo phiên trước/.test(x.body.innerHTML));
    x.price(1.05); x.card.recompute();
    const up = F.at(x.card.res, 0);
    x.price(0.95); x.card.recompute();
    const dn = F.at(x.card.res, 0);
    ok(!/chưa có lệnh khớp nào/.test(x.body.innerHTML));
    const all3 = x.card.o.quoteOf; x.card.o.quoteOf = (s, d) => (syms[s].ex === 'hnx' ? null : all3(s, d)); x.card.recompute();
    ok(/chưa có lệnh khớp nào hôm nay của sàn HNX,/.test(x.body.innerHTML), 'cả sàn HNX không có giá');
    x.card.o.quoteOf = all3; x.card.recompute();
    ok(up.value > dn.value, up.value + ' > ' + dn.value);
    eq(up.date, '2026-12-24');
    eq(x.card.res.n[up.index], 6);
    eq(F.at(x.card.res, 1).date, '2026-12-23');
    ok(!x.card.live.held);
    eq(store().dates.length, 329); eq(syms.M0.c.length, 329, 'kho không bị ghi thêm');
  });

  await test('khối lượng phiên đang chạy quy ra cả phiên', async function () {
    at('2026-12-24T11:45');
    const x = make();
    await x.card.load(); x.card.setIndexLive(all.slice(last - 3, last).concat(part));
    const full = make(); full.card.feed = all.slice(0, last).concat(Object.assign({}, part, { volume: 1e8 / 0.428 }));
    await full.card.load();
    // So với tính thẳng bằng KL đã quy đổi.
    const want = F.compute({ index: all.slice(0, last).concat(Object.assign({}, part, { volume: 1e8 / 0.428 })) });
    const i = F.at(want, 0).index;
    ok(Math.abs(x.card.res.comps.volume.raw[i] - want.comps.volume.raw[i]) < 1e-9);
    eq(x.note.textContent, 'Nghỉ trưa 24/12 · tạm tính');
  });

  await test('sau 15:30: kho chưa có giá chốt thì tạm tính, có rồi thì ghi đúng phiên', async function () {
    at('2026-12-24T15:40');
    const x = make();
    x.card.feed = all;
    x.price(1.01);
    await x.card.load(); x.card.setStore(store());
    eq(x.note.textContent, 'Phiên 24/12 · tạm tính, chờ giá chốt');
    const st = store(); st.dates = st.dates.concat('2026-12-24'); st.pending = null; st.syms = {};
    Object.keys(syms).forEach((s) => { st.syms[s] = { ex: syms[s].ex, c: syms[s].c.concat(syms[s].c[328] * 1.01) }; });
    x.card.setStore(st);
    eq(x.note.textContent, 'Phiên 24/12');
    eq(x.card.live, null);
    at('2026-12-26T10:00'); // thứ Bảy
    x.card.recompute();
    eq(x.note.textContent, 'Phiên 24/12');
  });

  await test('kho giá thiếu phiên: không ghép nhầm, xin tải lại', async function () {
    at('2026-12-24T10:00');
    let asked = 0;
    const x = make({ onBehind: () => { asked++; } });
    x.price(1.01);
    await x.card.load();
    const st = store(); st.dates = st.dates.slice(0, -1); // thiếu 23/12
    x.card.setStore(st); x.card.setIndexLive(all.slice(last - 3, last).concat(part));
    ok(asked > 0);
    eq(x.note.textContent, 'Phiên 22/12');
  });

  await test('thẻ đang ẩn: để dành, hiện lại thì tính', async function () {
    at('2026-12-24T10:00');
    const x = make();
    await x.card.load(); x.card.setStore(store());
    x.body.visible = false;
    x.card.setIndexLive(all.slice(last - 3, last).concat(part));
    eq(x.note.textContent, 'Phiên 23/12');
    x.body.visible = true; x.card.tick();
    eq(x.note.textContent, 'Đang chạy 24/12 · 10:00');
  });

  await test('một mã: chạy theo tin giá SSI, hết phiên thì chốt', async function () {
    at('2026-12-24T13:30');
    const x = make({ mode: 'symbol', indexLive: () => all.slice(last - 3, last).concat(part) });
    x.card.reset('HPG');
    x.card.setSeries('HPG', all.slice(0, last).concat(part), all.slice(0, last), false);
    eq(x.note.textContent, 'Đang chạy 24/12 · 13:30');
    ok(x.card.res.comps.rel.raw[last] != null, 'VN-Index hôm nay lấy từ trang');
    const a = F.at(x.card.res, 0).value;
    x.card.setQuote({ symbol: 'HPG', price: part.close * 1.07, totalVol: 2e8 }); clearTimeout(x.card.timer); x.card.recompute();
    ok(F.at(x.card.res, 0).value > a);
    x.card.setQuote({ symbol: 'HPG', price: 1, totalVol: 1 }); clearTimeout(x.card.timer); x.card.recompute();
    eq(x.card.res.close[last], part.close, 'tin cũ hơn nến thì bỏ');
    at('2026-12-24T15:31'); x.card.tick();
    eq(x.note.textContent, 'Phiên 24/12');
  });

  await test('một mã chưa khớp lệnh hôm nay: hiện phiên gần nhất và nói rõ', async function () {
    at('2026-12-24T13:30');
    const x = make({ mode: 'symbol' });
    x.card.reset('SHS');
    x.card.setSeries('SHS', all.slice(0, last).concat(Object.assign({}, part, { volume: 0 })), all, false);
    eq(x.note.textContent, 'Phiên 23/12');
    ok(/Hôm nay mã chưa khớp lệnh/.test(x.body.innerHTML));
  });

  results.forEach((x) => console.log((x[1] ? '✗ ' : '✓ ') + x[0] + (x[1] ? ' — ' + x[1] : '')));
  const bad = results.filter((x) => x[1]).length;
  console.log((results.length - bad) + '/' + results.length + ' kiểm thử đạt');
  if (bad) process.exit(1);
})();
