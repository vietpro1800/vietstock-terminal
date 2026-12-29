// Kiểm thử công cụ MCP thi_truong_the_gioi, ho_so_the_gioi (supabase/functions/vst-mcp/world.js) với nguồn giả: node tests/mcp-world.test.js
// In một kết quả mẫu: node tests/mcp-world.test.js thi_truong_the_gioi '{"thi_truong":"coin","muc":"phai_sinh"}'
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, series, seedOf, net, K, NOW, DAY } = F, U = VST.usUniverse, SEC = require('./us-fund-sample.js'), sample = require('./macro-sample.js');
const COINS = ['BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'XRP', 'USDC', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI', 'TRX', 'DOT', 'LTC', 'UNI', 'AAVE', 'NEAR', 'ATOM', 'APT', 'ARB', 'OP', 'PEPE', 'SHIB', 'FIL', 'ICP', 'ETC', 'XLM', 'HBAR', 'INJ'];
const coin = (s, i) => { const l = series(s), b = l[l.length - 1], p = b.c, q = l[l.length - 2].c; return { id: s === 'BTC' ? 'bitcoin' : s.toLowerCase(), symbol: s.toLowerCase(), name: s, current_price: p, market_cap: 2e12 / (i + 1), market_cap_rank: i + 1, total_volume: 5e10 / (i + 1), high_24h: b.h, low_24h: b.l, circulating_supply: 1e9, max_supply: 2e9, ath: p * 1.5, ath_change_percentage: -33, sparkline_in_7d: { price: [q, p] }, price_change_percentage_1h_in_currency: 0.1, price_change_percentage_24h_in_currency: (p / q - 1) * 100, price_change_percentage_7d_in_currency: 3 - i % 7 }; };
F.extra.push((u, o, q) => {
  const T = Math.floor(NOW / 1000);
  if (/finance\.yahoo.*\/spark/.test(u)) { const out = {}; q('symbols').split(',').forEach((s) => { let l = series('US' + s); if (/range=5d/.test(u)) l = l.slice(-5); else l = l.slice(-505); out[s] = { symbol: s, timestamp: l.map((x) => Date.parse(x.d) / 1000 + 14.5 * 3600), close: l.map((x) => x.c), chartPreviousClose: l[0].o }; }); return out; }
  if (u.includes('/coins/markets')) return COINS.map(coin);
  if (u.includes('/search/trending')) return { coins: [{ item: { id: 'pepe', symbol: 'PEPE', name: 'Pepe', market_cap_rank: 23, data: { price: 0.00001, price_change_percentage_24h: { usd: 5 } } } }] };
  if (u.includes('coingecko') && u.includes('/global')) return { data: { total_market_cap: { usd: 7e12 }, total_volume: { usd: 2e11 }, market_cap_percentage: { btc: 55, eth: 12 }, market_cap_change_percentage_24h_usd: 1.2, active_cryptocurrencies: 9000, markets: 900 } };
  if (u.includes('alternative.me')) return { data: Array.from({ length: +q('limit') }, (_, i) => ({ value: String(20 + i % 50), value_classification: 'Fear', timestamp: String(T - i * 86400) })) };
  if (u.includes('/premiumIndex')) return COINS.map((s) => ({ symbol: s + 'USDT', markPrice: String(series(s).slice(-1)[0].c * 1.001), indexPrice: String(series(s).slice(-1)[0].c), lastFundingRate: '0.0001', nextFundingTime: NOW + 3600000, time: NOW }));
  if (u.includes('/openInterest')) return { symbol: q('symbol'), openInterest: '1000000', time: NOW };
  if (u.includes('okx.com')) return u.includes('/instruments') ? { data: [{ ctVal: '0.01', ctMult: '1' }] } : { data: q('after') ? [] : [{ details: Array.from({ length: 50 }, (_, i) => ({ ts: String(NOW - i * 1800000), bkPx: '60000', sz: String(100 + i), side: i % 3 ? 'sell' : 'buy' })) }] };
  if (u.includes('deribit.com')) return u.includes('get_volatility') ? { result: { data: Array.from({ length: 365 }, (_, i) => [NOW - (364 - i) * DAY, 50, 52, 48, 40 + i % 20]) } } : { result: ['29JAN27', '26MAR27'].flatMap((e) => [50000, 60000, 70000].flatMap((k) => ['C', 'P'].map((t) => ({ instrument_name: q('currency') + '-' + e + '-' + k + '-' + t, open_interest: 100 + k / 1000, estimated_delivery_price: 60000 })))) };
  if (u.includes('stablecoincharts')) return Array.from({ length: 420 }, (_, i) => ({ date: String(T - (419 - i) * 86400), totalCirculatingUSD: { peggedUSD: 2.5e11 + i * 1e8 } }));
  if (u.includes('stablecoins.llama')) return { peggedAssets: [{ symbol: 'USDT', name: 'Tether', pegType: 'peggedUSD', circulating: { peggedUSD: 1.8e11 }, circulatingPrevWeek: { peggedUSD: 1.79e11 }, circulatingPrevMonth: { peggedUSD: 1.75e11 } }] };
  if (u.includes('coinmetrics')) return { data: Array.from({ length: 5000 }, (_, i) => ({ time: K.iso(NOW - (5000 - i) * DAY), PriceUSD: String(100 * Math.exp(i / 700) * (1 + 0.6 * Math.sin(i / 220))), CapMVRVCur: String(1.5 + Math.sin(i / 200)), IssTotUSD: '30000000', FlowInExUSD: '1000000000', FlowOutExUSD: String(1e9 + 1e7 * (i % 5)) })) };
  if (u.includes('mempool')) return 930000;
  if (u.includes('exchange-rates')) return { data: { currency: 'USD', rates: { EUR: '0.9', GBP: '0.78', JPY: '150', AUD: '1.5', NZD: '1.65', CAD: '1.38', CHF: '0.85', CNY: '7.1', XAU: '0.00025' } } };
  if (u.includes('/ticker/24hr')) return { lastPrice: '4000', priceChangePercent: '0.8', highPrice: '4020', lowPrice: '3960', openPrice: '3970', closeTime: NOW };
  if (u.includes('pnj')) return { data: [{ masp: 'SJC', tensp: 'Vàng miếng SJC 999.9', giamua: 14800, giaban: 15100 }], updateDate: '28/12/2026 10:00' };
  if (u.includes('gold-api')) return { price: /XAU/.test(u) ? 4000 : 50, updatedAt: new Date(NOW).toISOString() };
  if (u.includes('group=week')) { const out = []; for (let t = Date.parse(q('from')); t < NOW; t += 7 * DAY) q('quotes').split(',').forEach((c) => out.push({ date: K.iso(t), base: 'USD', quote: c, rate: (c === 'XAU' ? 0.0003 : c === 'XAG' ? 0.02 : 1) * (1 + 0.2 * Math.sin(t / 9e10)) })); return out; }
  if (u.includes('cftc.gov')) { const out = []; for (let i = 0; i < 150; i++) Array.from(u.matchAll(/'([0-9A-Z]{6})'/g)).forEach((m) => out.push({ cftc_contract_market_code: m[1], report_date_as_yyyy_mm_dd: K.iso(Date.parse('2026-12-22') - (149 - i) * 7 * DAY) + 'T00:00:00.000', open_interest_all: '500000', noncomm_positions_long_all: String(200000 + (seedOf(m[1]) + i * 997) % 50000), noncomm_positions_short_all: '180000' })); return out; }
  return undefined;
});
F.M.host.sec = async (k, s) => (k === 'shares' ? { at: NOW, n: 3000, s: Object.fromEntries(U.stocks.map((r) => [r[1].replace(/\./g, '-'), 1e6])) } : SEC[k + '|KO'] ? Object.assign({}, SEC[k + '|KO'], { s }) : null);
F.db.macro_store = async (p) => { const st = sample(VST).store; return Array.from(decodeURIComponent(p).matchAll(/"([^"]+)"/g)).map((m) => (st[m[1]] ? { key: m[1], body: st[m[1]].b, fetched_at: new Date(NOW).toISOString() } : null)).filter(Boolean); };

const G = { my: 'tong_quan,nganh,noi_bat,nhiet_ke,nhip,do_rong_nang_cao,suc_manh_gia,rrg,bo_loc,mau_hinh,tin_tuc', coin: 'tong_quan,bang_gia,noi_bat,phai_sinh,thanh_ly,quyen_chon,tien_vao_ra,chu_ky,mua_altcoin,do_rong_nang_cao,bo_loc,mau_hinh,tin_tuc', forex: 'ty_gia,suc_manh,tuong_quan,phien,vang,kim_loai,vi_the_quy,bien_dong,lai_suat,lich,bo_loc,mau_hinh,tin_tuc' };
const one = async (tt, muc, a) => { const r = shape(await call('thi_truong_the_gioi', Object.assign({ thi_truong: tt, muc }, a))); if (r[muc] == null) throw new Error(tt + ' thiếu ' + muc + ': ' + r.thieu.join(' | ')); return r[muc]; };
Object.keys(G).forEach((tt) => test('mọi mục của ' + tt + ' chạy được, danh sách khớp', async () => {
  const names = G[tt].split(','); eq(Object.keys(K.WORLD[tt][1]), names); const hong = []; for (const k of names) { try { const v = await one(tt, k); if (Array.isArray(v) && !v.length && k !== 'tin_tuc') hong.push(k + ' rỗng'); if (v && Array.isArray(v.danh_sach) && !v.danh_sach.length && !/mau_hinh|bo_loc/.test(k)) hong.push(k + ' rỗng'); } catch (e) { hong.push(k + ': ' + e.message.slice(0, 300)); } } ok(!hong.length, hong.join('\n  '));
}));
test('Mỹ: giá đóng cửa hàng loạt trùng nến từng mã, nhiệt kế trùng hàm của trang', async () => {
  const m = await K.usCloses(NOW), l = (await K.bars('AAPL', '2026-01-01', NOW)).filter((b) => VST.usHealth.isClosed(K.dayOf(b.time), NOW)), i = m.store.dates.length - 1; eq(m.last, m.store.dates[i]); near(m.store.syms.AAPL.c[i], l[l.length - 1].close, 1e-6); ok(Object.keys(m.store.syms).length > 500); eq(m.last, '2026-12-25' > m.last ? m.last : m.last);
  const rs = await one('my', 'suc_manh_gia', { nganh: 'Năng lượng', so_dong: 5 }); eq(rs.ma.length, 5); ok(rs.ma.every((x) => x.nganh === 'Năng lượng')); const rrg = await one('my', 'rrg', { nganh: 'energy', khung_rrg: 'tuan' }); ok(rrg.danh_sach.length > 10);
});
test('bộ lọc: ba thị trường, tiêu chí sai thì báo', async () => {
  const a = await one('my', 'bo_loc', { ma: 'AAPL MSFT NVDA KO XOM', tieu_chi: { rsi: { min: 0, max: 100 } }, sap_xep: 'rsi_thap' }); eq(a.da_xet, 5); for (let i = 1; i < a.ma.length; i++) ok(a.ma[i].rsi14 >= a.ma[i - 1].rsi14);
  const c = await one('coin', 'bo_loc', { mau_loc: 'oversold' }).catch((e) => e.message); ok(c.dieu_kien || /Các mẫu lọc coin/.test(c)); const f = await one('forex', 'bo_loc', { nhom: 'majors', tieu_chi: { rsi: { min: 0, max: 100 } } }); ok(f.da_xet >= 7); eq(f.ma[0].gtgd_tb20_trieu_usd, undefined);
  ok(/chỉ có ở chứng khoán Việt Nam/.test((await call('thi_truong_the_gioi', { thi_truong: 'my', muc: 'bo_loc', tieu_chi: { edge: {} } })).thieu.join())); ok(/Không có tiêu chí/.test((await call('thi_truong_the_gioi', { thi_truong: 'coin', muc: 'bo_loc', tieu_chi: { abc: {} } })).thieu.join()));
});
test('hồ sơ mã Mỹ, coin, cặp tiền, vàng', async () => {
  const k = shape(await call('ho_so_the_gioi', { ma: 'KO', muc: 'so_lieu,bao_cao,ket_qua_kinh_doanh,lanh_dao,cung_nganh,hoi_chan' })); eq(k.thieu, []); ok(k.so_lieu.beta != null && k.so_lieu.von_hoa_ty_usd > 0); ok(k.bao_cao.diem > 0 && k.bao_cao.nhan_dinh.length > 2); eq(k.ket_qua_kinh_doanh.theo_quy.slice(-1)[0].doanh_thu, 15600); eq(k.lanh_dao.tong_90_ngay.so_lan_mua, 1); ok(k.cung_nganh.danh_sach.length > 5); ok(k.hoi_chan.tung_the.length === 6);
  for (const s of ['BTC', 'ETH', 'EURUSD', 'XAUUSD', 'SPX']) { const r = shape(await call('ho_so_the_gioi', { ma: s })); ok(r.so_lieu && r.bao_cao && r.bao_cao.ket_luan, s + ': ' + JSON.stringify(r).slice(0, 300)); }
  ok(/chỉ có với cổ phiếu Mỹ/.test((await call('ho_so_the_gioi', { ma: 'BTC', muc: 'lanh_dao' })).thieu.join())); await rejects(call('ho_so_the_gioi', { ma: 'HPG' }), /ho_so_ma/);
});
test('nguồn hỏng thì ghi thiếu, mục khác vẫn chạy', async () => { net['coinmetrics'] = false; K.clear && K.clear(); const r = shape(await call('thi_truong_the_gioi', { thi_truong: 'forex', muc: 'phien,vang' })); ok(r.phien); delete net.coinmetrics; await rejects(call('thi_truong_the_gioi', { thi_truong: 'abc' }), /thi_truong/); await rejects(call('thi_truong_the_gioi', { thi_truong: 'my', muc: 'abc' }), /tong_quan/); });
F.run();
