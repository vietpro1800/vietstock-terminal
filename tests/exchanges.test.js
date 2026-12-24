// Kiểm thử js/exchanges.js và mọi chỗ dùng sàn theo ngày: 299 mã HNX sang HOSE từ 28/12/2026 (phiên cuối trên HNX 23/12, nghỉ 24 và 25/12).
// Mỗi mục xét cả trước, trong ngày nghỉ và sau ngày chuyển. Chạy: `node tests/exchanges.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  const load = (f) => require(path.join(__dirname, '../js/' + f + '.js'));
  const realNow = Date.now;
  const at = (s) => { const ms = Date.parse(s + '+07:00'); Date.now = () => ms; };
  at('2026-12-23T10:00:00');
  ['config', 'exchanges', 'universe', 'data', 'indicators', 'backtest', 'priceboard', 'overview', 'turnover', 'ma-breadth', 'breadth-adv', 'fear-greed', 'rs-rating', 'quant', 'daily', 'tomorrow'].forEach(load);
  const VST = globalThis.VST, X = VST.exchanges, U = VST.universe;
  let pass = 0, fail = 0;
  async function test(name, fn) {
    try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + ' — ' + e.message); }
  }
  function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  const ok = (v, msg) => { if (!v) throw new Error(msg || 'sai'); };
  const sec = (d) => Date.parse(d + 'T00:00:00Z') / 1000;
  const bar = (d, c, v, o) => ({ time: sec(d), open: o || c, high: Math.max(c, o || c), low: Math.min(c, o || c), close: c, volume: v == null ? 1e6 : v });

  await test('danh sách 299 mã khớp đúng các mã sàn HNX trong js/universe.js', function () {
    eq(X.LIST.length, 299); eq(new Set(X.LIST).size, 299);
    eq(U.all.filter((s) => U.info[s].exchange === 'hnx').sort(), X.LIST.slice().sort());
  });

  await test('sàn, biên độ theo ngày: 23/12 HNX 10%, 28/12 HOSE 7%; mã khác giữ nguyên', function () {
    eq(['2026-12-23', '2026-12-25', '2026-12-27', '2026-12-28'].map((d) => X.of('SHS', 'hnx', d)), ['hnx', 'hnx', 'hnx', 'hose']);
    eq(X.of('SHS', 'hose', '2026-12-23'), 'hnx', 'nguồn đổi nhãn sớm');
    eq(X.of('SHS', 'hnx', '2027-01-05'), 'hose', 'nguồn đổi nhãn muộn');
    eq([X.of('HPG', 'hose', '2026-12-28'), X.of('ACV', 'UPCOM', '2026-12-28'), X.of('SDA', 'hnx', '2026-12-28')], ['hose', 'upcom', 'upcom']);
    const b = X.band('SHS', 'hose');
    eq([X.bandAt(b, sec('2020-03-11')), X.bandAt(b, sec('2026-12-23')), X.bandAt(b, sec('2026-12-28')), X.band('HPG', 'hose')], [0.1, 0.1, 0.07, 0.07]);
    eq([X.next('SHS', 'hnx', '2026-12-22'), X.next('SHS', 'hnx', '2026-12-23'), X.next('SHS', 'hnx', '2026-12-26')], ['hnx', 'hose', 'hose']);
    eq(X.dayOf(Date.parse('2026-12-28T09:15:00+07:00') / 1000), '2026-12-28', 'nến phút');
  });

  await test('trần sàn phiên đầu 28/12 theo tham chiếu 23/12: 7% và bước giá HOSE', function () {
    const L = (d) => VST.priceboard.priceLimits(20.3, X.of('SHS', 'hnx', d));
    eq(L('2026-12-23'), { ceil: 22.3, floor: 18.3 });
    eq(L('2026-12-28'), { ceil: 21.7, floor: 18.9 });
    eq(VST.priceboard.priceLimits(5.03, 'hose'), { ceil: 5.38, floor: 4.68 }, 'dưới 10.000 đồng bước 10 đồng');
  });

  await test('danh sách sàn, chỉ số, rổ và lựa chọn đã lưu', function () {
    eq(X.list('2026-12-24').map((e) => e[0]), ['hose', 'hnx', 'upcom']);
    eq(X.list('2026-12-28').map((e) => e[0]), ['hose', 'upcom']);
    eq([X.clean('hnx', '2026-12-27'), X.clean('hnx', '2026-12-28')], ['hnx', 'hose']);
    eq([X.liveIndex('HNX', '2026-12-23'), X.liveIndex('HNX', '2026-12-24'), X.liveIndex('HNX30', '2026-12-28'), X.liveIndex('UPCOM', '2026-12-28')], [true, false, false, true]);
    const cfg = JSON.parse(JSON.stringify(VST.config)), ids = (l) => l.map((x) => x.symbol || x.id);
    X.applyConfig(cfg, '2026-12-23');
    ok(ids(cfg.priceboard.indices).indexOf('HNX') >= 0 && ids(cfg.priceboard.groups).indexOf('HNX30') >= 0);
    X.applyConfig(cfg, '2026-12-24');
    ok(ids(cfg.priceboard.indices).indexOf('HNX') < 0 && ids(cfg.priceboard.groups).indexOf('HNX30') >= 0, '24/12');
    X.applyConfig(cfg, '2026-12-28');
    ok(ids(cfg.priceboard.groups).indexOf('HNX30') < 0 && ids(cfg.priceboard.allIndices).indexOf('HNX') >= 0, '28/12');
    ['signals', 'heatmap', 'flow'].forEach((k) => ok(!cfg[k].scopes.some((s) => /^hnx/.test(s.id)) && cfg[k].scopes.length > 0, k));
  });

  await test('nến: bỏ phiên nghỉ KL 0, HNX-Index dừng ở 23/12, mã khác không đổi', function () {
    const l = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28'].map((d, i) => bar(d, 20, i === 1 || i === 2 ? 0 : 5));
    eq(X.cleanBars('SHS', l).map((b) => b.time), [sec('2026-12-23'), sec('2026-12-28')]);
    eq(X.cleanBars('HNX', l).length, 1);
    ok(X.cleanBars('HPG', l) === l);
  });

  const json = (o) => ({ ok: true, status: 200, json: () => Promise.resolve(o), text: () => Promise.resolve(JSON.stringify(o)) });
  const row = (c, f, p, v) => ({ code: c, type: 'STOCK', floor: f, basicPrice: p, close: p, nmVolume: v, nmValue: v * p * 1000 });
  const snapOf = (table) => {
    globalThis.fetch = async (u) => { const m = /floor:(\w+)~date:([\d-]+)/.exec(decodeURIComponent(String(u))); return json({ data: ((table[m[2]] || {})[m[1]] || []) }); };
    const m = {};
    return new VST.MarketSnapshotSource({ cache: new Map(), kv: { get: async (k) => m[k], set: async (k, v) => { m[k] = v; } } });
  };

  await test('giá cả sàn: 24/12 giữ giá 23/12 (nghỉ), 28/12 vào HOSE, nguồn ghi hai sàn không đếm hai lần', async function () {
    at('2026-12-28T17:00:00');
    const s = snapOf({
      '2026-12-23': { HOSE: [row('HPG', 'HOSE', 25, 10)], HNX: [row('SHS', 'HNX', 20, 7)], UPCOM: [row('ACV', 'UPCOM', 90, 3)] },
      '2026-12-24': { HOSE: [row('HPG', 'HOSE', 26, 10)], HNX: [], UPCOM: [row('ACV', 'UPCOM', 91, 3)] },
      '2026-12-28': { HOSE: [row('HPG', 'HOSE', 26, 10), row('SHS', 'HOSE', 21, 9)], HNX: [row('SHS', 'HNX', 20, 0)], UPCOM: [row('ACV', 'UPCOM', 91, 3)] },
    });
    const d24 = (await s.getDay('2026-12-24')).rows, d28 = (await s.getDay('2026-12-28')).rows, d23 = (await s.getDay('2026-12-23')).rows;
    eq([d23.SHS.exchange, d23.SHS.halted], ['hnx', undefined]);
    eq([d24.SHS.close, d24.SHS.vol, d24.SHS.halted, d24.SHS.exchange, d24.SHS.lastVol], [20, 0, true, 'hnx', 7]);
    eq([d28.SHS.exchange, d28.SHS.close, Object.keys(d28).length], ['hose', 21, 3]);
    eq([s.cache.get('2026-12-24').final, s.cache.get('2026-12-28').final], [true, true]);
  });

  await test('Độ rộng: ngày nghỉ không tính là đứng giá, từ 28/12 đếm ở HOSE với trần 7%', function () {
    const ov = VST.overview, lim = (r, e) => VST.priceboard.priceLimits(r, e);
    const snap = { SHS: { symbol: 'SHS', exchange: 'hnx', ref: 20, close: 20, vol: 0, value: 0, halted: true }, HPG: { symbol: 'HPG', exchange: 'hose', ref: 25, close: 26, vol: 5, value: 9 } };
    const a = ov.breadthBy(ov.boardRows(snap, {}, true, lim, '2026-12-24'));
    eq([a.hnx.listed, a.hnx.total, a.hnx.flat, a.hose.up], [1, 0, 0, 1]);
    const live = { SHS: { symbol: 'SHS', price: 21.4, value: 5, volume: 3 }, HPG: { symbol: 'HPG', price: 26, value: 5, volume: 3 } };
    const b = ov.breadthBy(ov.boardRows(snap, live, false, lim, '2026-12-28'));
    eq([b.hnx.listed, b.hose.total, b.hose.up, b.hose.ceil], [0, 2, 1, 1]);
  });

  await test('Thanh khoản, vòng quay: HOSE từ 28/12 so với tổng HOSE + HNX cũ, vốn hóa không mất không nhân đôi', function () {
    const day = (date, h, n) => ({ date: date, ex: { hose: { value: h }, hnx: { value: n }, upcom: { value: 1 } } });
    const q = VST.overview.liquidity({ hose: { value: 110 }, upcom: { value: 1 } }, [day('2026-12-22', 100, 10), day('2026-12-23', 100, 10)], '2026-12-28');
    eq([q.hose.ratio, q.all.ratio, q.hnx.n], [1, 1, 0]);
    const p = (d, c, v) => ({ date: d, close: c, value: v });
    const T = VST.turnover.marketDaily({
      hose: [p('2026-12-23', 100, 10), p('2026-12-24', 100, 10), p('2026-12-28', 100, 12)],
      hnx: [p('2026-12-23', 50, 2)],
      upcom: [p('2026-12-23', 10, 1), p('2026-12-24', 10, 1), p('2026-12-28', 10, 1)],
    }, [{ date: '2026-12-23', caps: { hose: 1000, hnx: 100, upcom: 200 } }, { date: '2026-12-28', caps: { hose: 1100, upcom: 200 } }]);
    eq(T.map((x) => [x.date, Math.round(x.cap), x.value]), [['2026-12-23', 1300, 13], ['2026-12-24', 1300, 11], ['2026-12-28', 1300, 13]]);
  });

  // Kho giá đóng cửa 70 phiên tới 28/12 (bỏ cuối tuần): SHS nghỉ 24, 25/12.
  const dates = [];
  for (let t = sec('2026-12-28'); dates.length < 70; t -= 86400) { const w = new Date(t * 1000).getUTCDay(); if (w && w < 6) dates.unshift(new Date(t * 1000).toISOString().slice(0, 10)); }
  const up = dates.map((d, i) => 10 + i * 0.1);
  const store = { dates: dates, syms: { HPG: { ex: 'hose', c: up.slice() }, ACV: { ex: 'upcom', c: up.slice() }, SHS: { ex: 'hnx', c: up.map((v, i) => (X.HALT.indexOf(dates[i]) >= 0 ? null : v)) } } };

  await test('% mã trên MA: mỗi phiên đúng sàn, tổng luôn đủ 3 mã, HNX hết dòng từ 28/12', function () {
    const M = VST.maBreadth, r = M.compute(store, { days: 5 });
    const n = (g) => r.hist[g].map((h) => { const s = M.share(h, 1); return s.total + s.short; });
    eq(r.dates ? r.dates.slice(-5) : dates.slice(-5), ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28']);
    eq(n('hose'), [1, 1, 1, 1, 2]); eq(n('hnx'), [1, 1, 1, 1, 0]); eq(n('all'), [3, 3, 3, 3, 3]);
    eq(r.stale.all, [0, 0, 0, 0, 0]);
    const day = (k) => Object.assign.apply(null, [{}].concat(['hose', 'hnx', 'upcom', 'all'].map((g) => ({ [g]: r.hist[g][k] }))));
    eq(M.groupsOf(day(4)), ['hose', 'upcom', 'all']); eq(M.groupsOf(day(2)).length, 4);
  });

  await test('Độ rộng nâng cao, Sợ hãi & Tham lam: phiên nghỉ không cộng tăng giảm, 28/12 so với 23/12', function () {
    const c = VST.breadthAdv.counts(store).by, k = dates.length, last = (g, f) => Array.from(c[g][f]).slice(-4);
    eq(last('hnx', 'adv'), [1, 0, 0, 0]); eq(last('hose', 'adv'), [1, 1, 1, 2]); eq(last('all', 'adv'), [3, 2, 2, 3]);
    const f = VST.fearGreed.marketCounts(store);
    eq(f.adv.slice(-4), [3, 2, 2, 3]); eq(f.dec.slice(-4), [0, 0, 0, 0]); ok(k === 70);
  });

  await test('Sức mạnh giá RS: phiên nghỉ giữ giá 23/12 nên mã không bị loại, kho gốc không đổi', function () {
    const st = X.fillStore(store), i = dates.indexOf('2026-12-24');
    eq([st.syms.SHS.c[i], st.syms.SHS.ex, store.syms.SHS.c[i], store.syms.SHS.ex], [up[i - 1], 'hose', null, 'hnx']);
  });

  await test('Quant: trần theo đúng ngày (tăng 9% ở HNX chưa trần, 28/12 thì trần ở HOSE)', function () {
    const Q = VST.quant, b = [bar('2026-12-22', 20), bar('2026-12-23', 21.8, 1, 21.8), bar('2026-12-28', 23.3, 1, 23.3)];
    const spec = X.band('SHS', 'hose'), f = Q.atCeiling || (Q._ && Q._.atCeiling);
    if (f) eq([f(b, 1, spec), f(b, 2, spec), f(b, 1, 0.07)], [false, true, true]);
    const D = VST.daily.metricsAt, bars = [];
    for (let i = 60; i > 0; i--) bars.push(bar(new Date((sec('2026-12-23') - i * 86400) * 1000).toISOString().slice(0, 10), 10, 1e6));
    const buy = (spec2) => { const l = bars.concat([{ time: sec('2026-12-23'), open: 10, high: 10.7, low: 10, close: 10.68, volume: 4e6 }]); return D(l, l.length - 1, spec2); };
    const old = buy(X.spec('SHS', 'hose')), hose = buy('hose');
    ok(JSON.stringify(old) !== JSON.stringify(hose), 'tăng 6,8% ở HNX (10%) khác HOSE sát trần');
  });

  await test('Mua gì ngày mai: 24, 25/12 vẫn xét mã nghỉ chuyển sàn, mã khác thiếu phiên cuối thì bỏ', function () {
    const mk = (end) => { const out = []; for (let i = 90; i >= 0; i--) out.push(bar(new Date((sec(end) - i * 86400) * 1000).toISOString().slice(0, 10), 10, 1e6)); return out; };
    const r = VST.tomorrow.pick({ symbols: ['HPG', 'SHS', 'VCB'], bars: { HPG: mk('2026-12-24'), SHS: mk('2026-12-23'), VCB: mk('2026-12-23') } }, () => '', (s) => X.spec(s, 'hose'));
    eq(r.scanned, 2);
  });

  await test('ghi chú mã: trước, trong, sau và hết sau 30 ngày', function () {
    ok(/28\/12/.test(X.note('SHS', '2026-12-23')) && /Nghỉ/.test(X.note('SHS', '2026-12-25')) && /Chuyển từ HNX/.test(X.note('SHS', '2026-12-28')));
    eq([X.note('SHS', '2027-02-10'), X.note('HPG', '2026-12-25')], ['', '']);
  });

  Date.now = realNow;
  console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
  if (fail) process.exit(1);
})();
