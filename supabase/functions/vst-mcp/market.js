// Công cụ MCP: thi_truong (mọi thẻ Tổng quan thị trường, Bản đồ nhiệt, Dòng tiền, RRG, Bảng giá), ban_tin (bản tin và báo cáo web tự soạn), doc_bao (trang Đọc báo).
// Nạp sau web.js, stock.js; phép tính là các file js/ của web, cách ghép số giống js/overview-page.js, js/rrg-page.js, js/heatmap-page.js. Thêm thẻ ở web thì thêm mục vào MUC và một dòng ở
// BANG_DOI_CHIEU.md. Kiểm thử: node tests/mcp-market.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, rnd = K.rnd, bad = K.bad, ty = K.ty, str = K.str, pct = K.pct, dong = K.dong, SAN = K.SAN, HOUR = K.HOUR;
  const info = function (s) { return VST.universe.info[s] || {}; }, dk = function (t) { return VST.overview.dateKey(t); };
  const line = function (r) { return { ma: r.symbol, san: SAN[r.exchange], gia_dong: dong(r.price), thay_doi_pct: r.pct == null ? pct(r.price / r.ref - 1, 2) : pct(r.pct, 2), gtgd_ty: ty(r.value), khoi_luong: r.vol }; };

  // ---------- Số liệu ghép sẵn, giữ tới phiên sau ----------
  const board = function (now) { return K.lastDay(now).then(function (d) { return K.memo('board|' + d.date, 6 * HOUR, async function () { const rows = VST.overview.boardRows(d.rows, {}, true, VST.priceboard.priceLimits, d.date); return { date: d.date, d: d, rows: rows, by: VST.overview.breadthBy(rows) }; }); }); };
  const daily = function (now, range) { return K.lastDay(now).then(function (d) { return K.memo('turn|' + d.date + '|' + range, 6 * HOUR, async function () { return K.src.turn.getMarket(range, await K.shares(), now); }); }); };
  const adv = function (now) { return K.market(now).then(function (m) { return K.memo('adv|' + m.last, 6 * HOUR, async function () { return { m: m, cnt: VST.breadthAdv.counts(m.store) }; }); }); };
  const health = function (now) { return adv(now).then(function (x) { return K.memo('health|' + x.m.last, 6 * HOUR, async function () {
    const series = VST.breadthAdv.series(x.cnt, 'all', { hl: 250 }), timing = VST.marketTiming.run(x.m.index); return { m: x.m, series: series, timing: timing, res: VST.marketHealth.build({ index: x.m.index, series: series, timing: timing }) };
  }); }); };
  const feeling = function (now) { return K.market(now).then(function (m) { return K.memo('fg|' + m.last, 6 * HOUR, async function () { const F = VST.fearGreed, r = F.compute({ index: m.index, store: m.store }), a = F.at(r); return a && { date: a.date, value: a.value, label: a.label, full: r.n[a.index] >= r.components.length }; }); }); };
  // Khối ngoại nhiều năm theo sàn: bảng foreign_flow máy chủ web tự thêm mỗi phiên (js/foreign-flow.js); phiên bảng chưa kịp có lấy thẳng VNDirect. Bảng lỗi thì còn 20 phiên VNDirect (long: false).
  const foreignAll = function (now) { return K.lastDay(now).then(function (d) { return K.memo('mfall|' + d.date, 30 * 60000, async function () {
    const F = VST.foreignFlow, ses = d.index.map(function (b) { return dk(b.time); }); let days = [];
    try { if (M.host && M.host.rpc) days = F.decode(await M.host.rpc('foreign_history', {})); } catch (e) { days = []; }
    const have = {}, long = days.length > 0; days.forEach(function (x) { have[x.date] = true; });
    if (!long || ses.slice(-20).some(function (x) { return !have[x]; })) { try { days = F.merge(days, (await K.src.foreign.getMarket(20, ses, now)).rows); } catch (e) { if (!long) throw e; } }
    return { days: days, long: long, index: d.index, ses: ses };
  }); }); };
  const foreignDays = function (now) { return foreignAll(now).then(function (x) { return VST.overview.foreignDays(VST.foreignFlow.series(x.days, 'all').slice(-25), x.index, null, 20); }); };
  const foreignTop = function (date) { return K.memo('mftop|' + date, 3 * HOUR, async function () { const r = await K.src.foreign.getDaySymbols(date), l = Object.keys(r).map(function (s) { return { symbol: s, net: r[s].net }; }).filter(function (x) { return Math.abs(x.net) >= 1e9; }).sort(function (x, y) { return y.net - x.net; }); const sec = VST.flow.sectorAgg(Object.keys(r).map(function (s) { const u = VST.universe.info[s]; return { sector: u && u.sector, fBuy: r[s].buyVal, fSell: r[s].sellVal }; })).sort(function (x, y) { return y.net - x.net; }); return { sec: sec, buy: l.filter(function (x) { return x.net > 0; }), sell: l.filter(function (x) { return x.net < 0; }).reverse() }; }); };
  const bars = function (s, n, now) { return K.bars(s, K.addDays(K.vnNow(now).date, -n), now).then(function (l) { return K.closed(l, now); }); };
  const INDEX = ['VNINDEX', 'VN30', 'HNX', 'UPCOM'], ixName = function (s) { const x = (VST.config.priceboard.allIndices || VST.config.priceboard.indices).find(function (i) { return i.symbol === s; }); return x ? x.name.replace(/^UPCoM$/, 'UPCoM-Index') : s; };

  // ---------- Các mục ----------
  const TONE = { up: 'tích cực', down: 'tiêu cực', ref: 'trung tính' };
  async function mHealth(a, now) { return healthView(a, (await health(now)).res); }
  async function mTiming(a, now) { return timingView((await health(now)).timing, 'vnindex'); }
  // Ba bảng dưới dùng chung cho thị trường Mỹ, Coin (world.js).
  function healthView(a, r, ix) {
    const H = VST.marketHealth; if (!r) return null; const f = function (x) { return x && { so_phien: x.n, loi_suat_chi_so_tb_10_phien_sau_pct: pct(x.avg) }; };
    return { phien: r.last.date, diem: r.last.score, vung: r.zone.label, ty_trong_co_phieu_tham_khao: r.zone.alloc, goi_y: r.zone.advice, diem_5_phien_truoc: r.prev ? r.prev.score : null, tung_phan: H.PARTS.map(function (p) { const v = r.last.parts[p[0]]; return { phan: ix ? p[1].replace('VN-Index', ix) : p[1], trong_so_pct: p[2] * 100, diem: v == null ? null : rnd(v, 0), dien_giai: H.describe(p[0], r.last) }; }),
      dien_bien: r.days.slice(-K.count(a.so_phien, 20, 120)).map(function (d) { return [d.date, d.score]; }), trong_lich_su_330_phien: { khi_diem_tu_60: f(r.check.high), khi_diem_duoi_40: f(r.check.low) } };
  }
  function timingView(res, ix) {
    const T = VST.marketTiming, d = res.days, l = d[d.length - 1], st = T.stats(res), g = function (x) { return x && { so_phien: x.n, loi_suat_tb_20_phien_sau_pct: pct(x.avg, 2), ty_le_tang_pct: pct(x.win) }; };
    return { phien: K.dayOf(l.time), chi_so: ix === 'vnindex' ? 'VN-Index' : ix, diem_chi_so: rnd(l.close), trang_thai: T.STATE[l.state], goi_y: T.ADVICE[l.state], so_ngay_phan_phoi_trong_25_phien: l.dist, cac_ngay_phan_phoi: d.filter(function (x) { return x.active; }).map(function (x) { return K.dayOf(x.time); }), ngay_thu_may_cua_nhip_hoi: l.rally || null,
      doi_trang_thai_gan_day: res.events.slice(-8).reverse().map(function (e) { return { ngay: K.dayOf(e.time), diem: rnd(e.close), sang: T.STATE[e.to], vi: e.why }; }), kiem_chung: st ? { tu: K.dayOf(st.from), tang_xac_nhan: g(st.up), chiu_ap_luc: g(st.press), dieu_chinh: g(st.corr), theo_nhip: { loi_nhuan_pct: pct(st.timed.ret), sut_giam_lon_nhat_pct: pct(st.timed.dd) }, mua_va_giu: { loi_nhuan_pct: pct(st.hold.ret), sut_giam_lon_nhat_pct: pct(st.hold.dd) } } : null };
  }
  async function mBreadth(a, now) {
    const b = await board(now), t = await daily(now, '20d').catch(function () { return null; }), q = VST.overview.liquidity(b.by, t && t.daily, b.date, 20), o = {}, f = function (x, l) { return { tang: x.up, giam: x.down, dung_gia: x.flat, tran: x.ceil, san: x.floor, co_giao_dich: x.total, niem_yet: x.listed, gtgd_ty: ty(x.value), so_trung_binh_20_phien_lan: l ? rnd(l.ratio) : null }; };
    const all = { up: 0, down: 0, flat: 0, ceil: 0, floor: 0, total: 0, listed: 0, value: 0 }; Object.keys(b.by).forEach(function (e) { if (b.by[e].listed) o[SAN[e]] = f(b.by[e], q[e]); Object.keys(all).forEach(function (k) { all[k] += b.by[e][k]; }); }); o.toan_thi_truong = f(all, q.all);
    const v = b.rows.filter(function (r) { return VST.config.priceboard.groups[0].symbols.indexOf(r.symbol) >= 0; }), v30 = { tang: 0, giam: 0, dung_gia: 0 }; v.forEach(function (r) { if (r.price > 0) v30[r.price > r.ref ? 'tang' : r.price < r.ref ? 'giam' : 'dung_gia']++; }); o.VN30 = v30;
    const ix = await K.pool(INDEX, 4, function (s) { return bars(s, 30, now).catch(function () { return []; }); }); o.chi_so = INDEX.map(function (s, i) { const l = ix[i], x = VST.overview.quote(l); return x && K.dayOf(l[l.length - 1].time) === b.date ? { ten: ixName(s), diem: rnd(x.price), thay_doi: rnd(x.chg), thay_doi_pct: pct(x.pct, 2) } : null; }).filter(Boolean);
    return Object.assign({ phien: b.date }, o);
  }
  async function mAdv(a, now) {
    const x = await adv(now), ex = K.oneOf(a.san, ['tat_ca', 'hose', 'hnx', 'upcom'], 'tat_ca', 'San'), g = ex === 'tat_ca' ? 'all' : ex;
    return advView(a, x.cnt, x.m.index, g, VST.breadthAdv.NAMES[g], 'VN-Index');
  }
  function advView(a, cnt, index, g, ten, ixTen) {
    const A = VST.breadthAdv, s = A.series(cnt, g, { hl: 250 }), h = A.series(cnt, g, { hl: 20 }), i = s.dates.length - 1, ix = A.alignIndex(s.dates, index), n = K.count(a.so_phien, 20, 120);
    return { phien: s.dates[i], pham_vi: ten, tang: s.adv[i], giam: s.dec[i], duong_tang_giam: s.ad[i], mcclellan: rnd(s.mcc[i], 1), mcclellan_tong: rnd(s.sum[i], 0), ema10_ty_le_ma_tang_pct: rnd(s.thrust[i], 1), dinh_52_tuan: s.hi[i], day_52_tuan: s.lo[i], dinh_20_phien: h.hi[i], day_20_phien: h.lo[i], tren_ma20_pct: rnd(s.ma[20][i], 1), tren_ma50_pct: rnd(s.ma[50][i], 1), tren_ma200_pct: rnd(s.ma[200][i], 1),
      nhan_xet: A.reading(s, ix, ixTen).map(function (r) { return r.text + ' (' + TONE[r.tone] + ')'; }), dien_bien: { cot: ['ngày', ixTen, 'đường tăng/giảm', 'McClellan', 'đỉnh 52 tuần', 'đáy 52 tuần', '% trên MA50'], dong: s.dates.slice(-n).map(function (d, j) { const k = s.dates.length - Math.min(n, s.dates.length) + j; return [d, rnd(ix[k]), s.ad[k], rnd(s.mcc[k], 1), s.hi[k], s.lo[k], rnd(s.ma[50][k], 1)]; }) } };
  }
  async function mMa(a, now) {
    const m = await K.market(now), B = VST.maBreadth, r = await K.memo('mab|' + m.last, 6 * HOUR, async function () { return B.compute(m.store, { days: 120 }); }), i = r.dates.length - 1, o = {}, n = K.count(a.so_phien, 20, 120);
    B.groupsOf({ hose: r.hist.hose[i], hnx: r.hist.hnx[i], upcom: r.hist.upcom[i], all: r.hist.all[i] }).forEach(function (g) { const z = {}; B.PERIODS.forEach(function (p, k) { const s = B.share(r.hist[g][i], 1 << k); z['tren_ma' + p + '_pct'] = rnd(s.pct, 1); if (p === 50) { z.so_ma_tren_ma50 = s.above; z.so_ma_xet = s.total; } }); z.tren_ca_ma20_50_200_pct = rnd(B.share(r.hist[g][i], 2 | 4 | 16).pct, 1); o[B.NAMES[g]] = z; });
    return { phien: r.dates[i], theo_san: o, dien_bien_toan_thi_truong: { cot: ['ngày', '% trên MA20', '% trên MA50', '% trên MA200'], dong: r.dates.slice(-n).map(function (d, j) { const h = r.hist.all[r.dates.length - Math.min(n, r.dates.length) + j]; return [d, rnd(B.share(h, 2).pct, 1), rnd(B.share(h, 4).pct, 1), rnd(B.share(h, 16).pct, 1)]; }) } };
  }
  async function mFlow(a, now) {
    const d = await K.lastDay(now), n = K.count(a.so_phien, 10, 20), dates = d.index.slice(-20).map(function (b) { return dk(b.time); }), days = await K.memo('sfl|' + d.date, 6 * HOUR, function () { return K.src.sflow.load(dates); }), S = VST.sectorFlow, I = VST.universe.info, m = S.matrix(days, I), t = function (v) { return rnd(v / 1000, 0); };
    const st = function (sec) { const x = S.stocks(days, I, sec, n, 5), f = function (r) { return r.symbol + ' ' + (r.net > 0 ? '+' : '') + t(r.net) + ' tỷ'; }; return { hut_tien: x.in.map(f), mat_tien: x.out.map(f) }; }, sec = a.nganh ? sectorOf(a.nganh) : null;
    return { tu: days[days.length - Math.min(n, days.length)].date, den: days[days.length - 1].date, so_phien: Math.min(n, days.length), cach_doc: 'tiền vào = giá trị khớp của mã tăng, tiền ra = của mã giảm; ước theo chiều giá, không phải lệnh chủ động',
      nganh: S.table(m, n).filter(function (r) { return !sec || r.sector === sec; }).map(function (r) { return { nganh: r.sector, rong_ty: t(r.net), gtgd_ty: t(r.val), rong_tren_gtgd_pct: pct(r.ratio), ty_trong_gtgd_pct: pct(r.share), doi_ty_trong_diem_pct: r.dShare == null ? null : pct(r.dShare), so_phien_lien_tiep: S.streak(m.sectors[r.sector].net) }; }),
      ma: st(sec), dao_chieu: S.turns(m, Math.min(n, 10)).slice(0, 6).map(function (x) { return { nganh: x.sector, truoc_ty: t(x.prev), nay_ty: t(x.now) }; }), tung_phien: sec ? { cot: ['ngày', 'ròng tỷ', 'GTGD tỷ'], dong: m.dates.map(function (x, i) { return [x, t(m.sectors[sec].net[i]), t(m.sectors[sec].val[i])]; }) } : undefined };
  }
  const RANGE = { '20p': '20d', '1n': '1y', '3n': '3y', '5n': '5y' };
  async function mTurn(a, now) {
    const T = VST.turnover, rid = RANGE[a.khung] || '20d', r = await daily(now, rid), sh = await K.shares(), o = {}, exs = ['hose', 'hnx', 'upcom'];
    const z = T.buckets(r.daily, rid), x = T.summary(r.daily, z), tot = T.snapshotTotals(r.latest.rows, sh); if (!x) return null;
    o.toan_thi_truong = { gtgd_tren_von_hoa_pct: pct(x.last.ratio, 3), gtgd_ty: ty(x.last.value, 0), von_hoa_ty: ty(x.last.cap, 0), trung_binh_20_phien_pct: pct(x.avg20, 3), gap_trung_binh_lan: rnd(x.mult) };
    return Object.assign({ phien: r.latest.date }, o, { theo_san: exs.reduce(function (y, e) { const t = tot[e]; if (t && t.cap > 0) y[SAN[e]] = { gtgd_tren_von_hoa_pct: pct(t.value / t.cap, 3), gtgd_ty: ty(t.value, 0), von_hoa_ty: ty(t.cap, 0) }; return y; }, {}),
      nganh_quay_nhanh_nhat: T.sectorRatios(r.latest.rows, sh, VST.universe, 0).slice(0, 8).map(function (x) { return { nganh: x.name, gtgd_tren_von_hoa_pct: pct(x.ratio, 3) }; }), dien_bien: z.slice(-24).map(function (x) { return [x.to || x.date, pct(x.ratio, 3)]; }) });
  }
  const FKHUNG = { '20p': '20d', '1n': '1y', '5n': '5y', tat_ca: 'all' }, FSAN = [['toan_thi_truong', 'all'], ['hsx_gom_hnx', 'hsx'], ['upcom', 'upcom']];
  async function mForeign(a, now, miss) {
    const F = VST.foreignFlow, ov = VST.overview, x = await foreignAll(now), l = ov.foreignDays(F.series(x.days, 'all').slice(-25), x.index, null, 20), z = ov.foreign(l), day = dk(z.last.time), t = await foreignTop(day).catch(function () { return null; }), n = K.count(a.so_dong, 10, 30), f = function (x) { return { ma: x.symbol, rong_ty: ty(x.net) }; };
    const theo = {}; FSAN.forEach(function (s) { const r = F.series(x.days, s[1]), q = r[r.length - 1], y = ov.foreign(r); if (!y) { theo[s[0]] = null; return; } theo[s[0]] = { phien: q.date, mua_ty: ty(q.buyVal), ban_ty: ty(q.sellVal), rong_ty: ty(q.net), rong_5_phien_ty: ty(y.sum5), rong_20_phien_ty: ty(y.sum20) }; });
    const o = { phien: day, pham_vi: 'mọi mã của sàn, gồm cả quỹ ETF và chứng quyền, khớp lệnh và thỏa thuận; HSX gồm cả HNX', rong_ty: ty(z.last.net), rong_5_phien_ty: ty(z.sum5), rong_20_phien_ty: ty(z.sum20), so_phien_lien_tiep: z.streak, theo_san: theo, mua_rong_nhieu_nhat: t ? t.buy.slice(0, n).map(f) : null, ban_rong_nhieu_nhat: t ? t.sell.slice(0, n).map(f) : null, theo_nganh: t ? t.sec.map(function (x) { return { nganh: x.sector, mua_ty: ty(x.fBuy), ban_ty: ty(x.fSell), rong_ty: ty(x.net) }; }) : null, tung_phien: l.map(function (x) { return { ngay: dk(x.time), mua_ty: ty(x.buyVal, 0), ban_ty: ty(x.sellVal, 0), rong_ty: ty(x.net, 0), thieu: x.missing || undefined }; }) };
    // % nước ngoài nắm của HSX gồm HNX: web tự cộng từ từng cổ phiếu (bảng foreign_own), chỉ có cho HSX, từ 30/08/2018.
    const own = F.ownOf(x.days), oz = own[own.length - 1], ownAt = function (a, b) { for (let i = own.length - 1; i >= 0 && own[i].date >= a; i--) if (own[i].date <= b) return rnd(own[i].own); return null; };
    if (oz) { const o20 = own[own.length - 21], oy = own.filter(function (v) { return v.date < oz.date.slice(0, 4); }).pop(); o.nuoc_ngoai_nam = { san: 'HSX gồm cả HNX', ngay: oz.date, pct: rnd(oz.own), doi_20_phien_diem: o20 ? rnd(oz.own - o20.own) : null, doi_tu_dau_nam_diem: oy ? rnd(oz.own - oy.own) : null, co_tu: own[0].date, cach_tinh: 'web tự cộng: tổng số cổ phiếu nước ngoài nắm / tổng số cổ phiếu niêm yết của mọi mã; không phải số của sở hay FiinPro, có thể lệch các nguồn đó' }; }
    else miss.push('% nước ngoài nắm của cả sàn: chưa đọc được kho của web');
    // Lịch sử dài: khung 1n (cột tuần), 5n (cột tháng), tat_ca (cột quý, kèm từng năm); san = hose lấy HSX gồm HNX, upcom, tat_ca lấy tổng.
    const rid = FKHUNG[a.khung]; if (!rid || rid === '20d') { o.lich_su_dai = 'thêm khung 1n (từng tuần), 5n (từng tháng) hoặc tat_ca (từng quý, từng năm); san hose (HSX gồm HNX) hoặc upcom'; return o; }
    if (!x.long) { miss.push('Lịch sử khối ngoại nhiều năm: chưa đọc được kho của web, chỉ có 20 phiên'); return o; }
    const ex = a.san === 'upcom' ? 'upcom' : a.san === 'hose' || a.san === 'hnx' ? 'hsx' : 'all', rows = F.series(x.days, ex), rg = F.range(rid), b = F.buckets(rows, rid), s = F.total(b), lack = F.gaps(x.days, ex, x.ses, b[0].from), dong2 = function (k) { return function (c) { return [F.nameOf(c, k), c.from, c.to, c.n, ty(c.buyVal, 0), ty(c.sellVal, 0), ty(c.net, 0)].concat(ex === 'hsx' ? [ownAt(c.from, c.to)] : []); }; }, cot = ['kỳ', 'từ', 'đến', 'số phiên', 'mua tỷ', 'bán tỷ', 'ròng tỷ'].concat(ex === 'hsx' ? ['% nước ngoài nắm cuối kỳ'] : []);
    o.lich_su = { san: F.EX.find(function (e) { return e.id === ex; }).name, tu: b[0].from, den: b[b.length - 1].to, mua_ty: ty(s.buyVal, 0), ban_ty: ty(s.sellVal, 0), rong_ty: ty(s.net, 0), moi_dong_la: 'một ' + F.UNIT[rg.bucket], cot: cot, dong: b.map(dong2(rg.bucket)), tung_nam: rid === '1y' ? undefined : F.group(rows.filter(function (r) { return r.date >= b[0].from; }), 'year').map(dong2('year')),
      so_phien_khong_du_so: lack.length, cac_phien_khong_du_so_gan_nhat: lack.slice(-10), nguon: 'FiinProX tới cuối 12/2026, sau đó VNDirect; phiên Fiin thiếu số lấy VNDirect' };
    return o;
  }
  const VIEW = { dan_dau: 'top', tang_hang: 'rise', dan_truoc_gia: 'lead', yeu_nhat: 'low' };
  async function mRs(a, now) {
    const r = await K.rs(now), v = K.oneOf(a.xem, Object.keys(VIEW), 'dan_dau', 'Xem'), sec = a.nganh ? sectorOf(a.nganh) : null, ex = a.san ? K.oneOf(a.san, ['tat_ca', 'hose', 'hnx', 'upcom'], 'tat_ca', 'San') : 'tat_ca', min = K.numOf(a.gtgd_tu_ty, 5, 0, 1e5, 'GTGD');
    return { phien: r.date, xem: v, loc: { gtgd_phien_cuoi_tu_ty: min, nganh: sec, san: ex }, ma: VST.rsRating.pick(r, { view: VIEW[v], ex: ex === 'tat_ca' ? 'all' : ex, min: min * 1e9, sector: sec, max: K.count(a.so_dong, 20, 60) }).map(function (x) { return { ma: x.symbol, nganh: x.sector, rs: x.rs, doi_21_phien: x.d21, gia_dong: dong(x.price), loi_suat_21_phien_pct: pct(x.r21), loi_suat_63_phien_pct: pct(x.r63), cach_dinh_52_tuan_pct: pct(x.off), gtgd_ty: ty(x.value) }; }),
      theo_nganh: r.sectors.map(function (x) { return { nganh: x.sector, rs_trung_vi: rnd(x.rs, 0), so_ma: x.n }; }) };
  }
  function sectorOf(v) {
    const l = VST.universe.sectors.map(function (s) { return s.name; }), q = K.fold(v), x = l.find(function (n) { return K.fold(n) === q; }) || l.find(function (n) { return K.fold(n).indexOf(q) >= 0; }); if (!x) throw bad('Không có ngành "' + String(v).slice(0, 40) + '". Các ngành: ' + l.join(', ') + '.'); return x;
  }
  // Giá trị giao dịch TB 20 phiên của từng mã (tỷ đồng): bảng lọc mã tính sẵn; chưa có thì GTGD phiên cuối.
  const avgValue = function (now) { return K.lastDay(now).then(function (d) { return K.memo('av20|' + d.date, 6 * HOUR, async function () {
    const o = {}; let src = 'trung bình 20 phiên'; try { const t = await K.scanTable(await K.scanSession()); t.rows.forEach(function (r) { o[r.symbol] = r.m.value20; }); } catch (e) { /* chưa có bảng tính sẵn */ }
    if (Object.keys(o).length < 300) { src = 'phiên cuối'; Object.keys(d.rows).forEach(function (s) { o[s] = d.rows[s].value / 1e9; }); } return { v: o, src: src };
  }); }); };
  async function mRrg(a, now) {
    const m = await K.market(now), R = VST.rrg, C = VST.config.rrg, tf = K.oneOf(a.khung_rrg, ['ngay', 'tuan'], 'ngay', 'Khung RRG') === 'tuan' ? 'W' : 'D', P = C.timeframes[tf], av = await avgValue(now), min = K.numOf(a.gtgd_tu_ty, C.defaultLiquidity, 0, 1e4, 'GTGD'), D = m.store.dates, t = D.map(K.sec);
    const cl = function (s) { const c = m.store.syms[s].c, o = []; for (let i = 0; i < D.length; i++) if (c[i] > 0) o.push({ time: t[i], close: c[i] }); return o; }, ix = m.index.filter(function (b) { return K.dayOf(b.time) >= D[0]; }).map(function (b) { return { time: K.sec(K.dayOf(b.time)), close: b.close }; }), bench = R.toCloses(ix, tf);
    const mem = function (s) { return s.symbols.filter(function (x) { return m.store.syms[x] && (av.v[x] || 0) >= min; }); }, run = function (l, b) { const f = R.compute(l, b, P), z = f.length ? R.summarize(f, C.defaultTail, 0) : null; return z; }, sec = a.nganh ? sectorOf(a.nganh) : null;
    const row = function (ten, z, x) { return Object.assign({ ten: ten, vung: R.QUADRANTS[z.quadrant], rs_ratio: rnd(z.ratio), rs_momentum: rnd(z.momentum), doi_vung: z.prevQuadrant && z.prevQuadrant !== z.quadrant ? 'vừa từ ' + R.QUADRANTS[z.prevQuadrant] + ' sang' : undefined, thay_doi_gia_pct: pct(z.change), duoi: z.points.map(function (p) { return [rnd(p.ratio, 1), rnd(p.momentum, 1)]; }) }, x || {}); };
    let l; if (sec) { const s = VST.universe.sectors.find(function (x) { return x.name === sec; }); l = mem(s).sort(function (x, y) { return av.v[y] - av.v[x]; }).slice(0, K.count(a.so_dong, 30, 60)).map(function (x) { const z = run(R.toCloses(cl(x), tf), bench); return z && row(x, z); }); }
    else l = VST.universe.sectors.map(function (s) { const k = mem(s); if (!k.length) return null; const z = run(R.toCloses(R.sectorIndex(k.map(cl), ix), tf), bench); return z && row(s.name, z, { so_ma: k.length }); });
    l = l.filter(Boolean).sort(function (x, y) { return y.rs_ratio - x.rs_ratio; });
    return { phien: m.last, khung: P.label, so_voi: 'VN-Index', nganh: sec, loc_gtgd_tu_ty: min + ' (' + av.src + ')', cach_doc: 'RS-Ratio trên 100 là khỏe hơn VN-Index, RS-Momentum trên 100 là sức mạnh đang tăng; duoi = ' + C.defaultTail + ' kỳ gần nhất, cũ trước', danh_sach: l };
  }
  async function mImpact(a, now) {
    const d = await K.lastDay(now), x = await K.impact(d), t = VST.impact.top(x.list, K.count(a.so_dong, 10, 30)), f = function (r) { return { ma: r.symbol, diem: rnd(r.points, 3), thay_doi_pct: pct(r.pct, 2) }; }, out = { phien: d.date, vnindex: { thay_doi_that: rnd(x.change), tong_diem_tinh: rnd(x.total), keo_tang: t.up.map(f), keo_giam: t.down.map(f), thieu_so_co_phieu: x.missing ? (Array.isArray(x.missing) ? x.missing.length : x.missing) : 0 } };
    try {
      const g = VST.config.priceboard.groups[0].symbols, B = {}, from = K.addDays(d.date, -90), ic = VST.config.overview.impact, sh = await K.shares(); const vn = K.closed(await K.bars('VN30', from, now), now), l = await K.pool(g, 6, function (s) { return K.bars(s, from, now).catch(function () { return []; }); }); g.forEach(function (s, i) { if (l[i].length) B[s] = K.closed(l[i], now); });
      const fit = VST.impact.fitWeights(vn, B, g, { days: ic.fitDays, lambda: ic.lambda, cap: ic.cap, shares: sh }); if (fit && fit.weights) { const w = VST.impact.weighted(g.filter(function (s) { return d.rows[s]; }).map(function (s) { return { symbol: s, ref: d.rows[s].ref, price: d.rows[s].close }; }), fit.weights, vn[vn.length - 2].close), u = VST.impact.top(w.list, 8); out.vn30 = { ghi_chu: 'trọng số ước lượng từ ' + ic.fitDays + ' phiên, độ khớp R² ' + rnd(fit.r2), keo_tang: u.up.map(f), keo_giam: u.down.map(f) }; }
    } catch (e) { out.vn30 = null; } return out;
  }
  async function mHot(a, now) { const b = await board(now), n = K.count(a.so_dong, 10, 50), f = function (k) { return VST.overview.hotList(b.rows, k, n).map(line); }; return { phien: b.date, gtgd_lon_nhat: f('value'), khoi_luong_lon_nhat: f('vol'), tran: f('ceil'), san: f('floor'), tong_so_tran: b.by.hose.ceil + b.by.hnx.ceil + b.by.upcom.ceil, tong_so_san: b.by.hose.floor + b.by.hnx.floor + b.by.upcom.floor, thanh_khoan: await mLiq(b, now) }; }
  const mLiq = async function (b, now) { const t = await daily(now, '20d').catch(function () { return null; }), q = VST.overview.liquidity(b.by, t && t.daily, b.date, 20); return { gtgd_ty: ty(q.all.today, 0), trung_binh_20_phien_ty: ty(q.all.avg, 0), so_trung_binh_lan: rnd(q.all.ratio) }; };
  const PERIOD = { '1_phien': 1, '1_tuan': 5, '1_thang': 20, '3_thang': 60 };
  async function mHeat(a, now) {
    const p = K.oneOf(a.ky, Object.keys(PERIOD), '1_phien', 'Kỳ'), n = PERIOD[p], b = await board(now), sec = a.nganh ? sectorOf(a.nganh) : null, sh = await K.shares().catch(function () { return {}; }); let store = null; if (n > 1) store = (await K.market(now)).store;
    const g = K.oneOf(a.san, ['tat_ca', 'hose', 'hnx', 'upcom'], 'tat_ca', 'San'), l = b.rows.filter(function (r) { return r.price > 0 && info(r.symbol).sector && (g === 'tat_ca' || r.exchange === g) && (!sec || info(r.symbol).sector === sec); }).map(function (r) { const c = store && store.syms[r.symbol] ? store.syms[r.symbol].c : null, z = c ? c[c.length - 1 - n] : null; return { sector: sec ? info(r.symbol).industry : info(r.symbol).sector, symbol: r.symbol, pct: n === 1 ? (r.price / r.ref - 1) * 100 : z > 0 && c[c.length - 1] > 0 ? (c[c.length - 1] / z - 1) * 100 : null, size: a.o_theo === 'von_hoa' ? r.price * (sh[r.symbol] || 0) : r.value, price: r.price, value: r.value }; });
    const top = l.filter(function (r) { return r.pct != null && r.value >= 5e9; }).sort(function (x, y) { return y.pct - x.pct; }), f = function (r) { return { ma: r.symbol, thay_doi_pct: rnd(r.pct), gia_dong: dong(r.price), gtgd_ty: ty(r.value) }; }, k = K.count(a.so_dong, 10, 40);
    return { phien: b.date, ky: p, nganh: VST.heatmap.sectorStats(l).map(function (s) { return { nganh: s.sector, thay_doi_pct: rnd(s.pct), tang: s.up, giam: s.down, dung_gia: s.flat, gtgd_ty: a.o_theo === 'von_hoa' ? undefined : ty(s.size, 0), von_hoa_ty: a.o_theo === 'von_hoa' ? ty(s.size * 1000, 0) : undefined }; }), ghi_chu: '% ngành là trung bình theo ' + (a.o_theo === 'von_hoa' ? 'vốn hóa' : 'GTGD') + ' như bản đồ trên web; danh sách mã chỉ lấy GTGD từ 5 tỷ', tang_manh_nhat: top.slice(0, k).map(f), giam_manh_nhat: top.slice(-k).reverse().map(f) };
  }
  async function mTable(a, now, miss) {
    const G = VST.config.priceboard.groups, q = K.fold(a.nhom || ''), d = await K.lastDay(now); let l, name;
    if (a.ma) { l = K.symbols(a.ma); name = 'các mã đã hỏi'; } else { const g = !q ? G[0] : G.find(function (x) { return K.fold(x.id) === q || K.fold(x.name) === q; }) || G.find(function (x) { return K.fold(x.name).indexOf(q) >= 0; }); if (!g) throw bad('Không có nhóm "' + String(a.nhom).slice(0, 30) + '". Các nhóm: ' + G.map(function (x) { return x.name; }).join(', ') + '.'); l = g.symbols; name = g.name; }
    const ix = await K.bars('VNINDEX', K.addDays(K.vnNow(now).date, -15), now), run = K.running(ix, now), live = run && VST.SsiBoardFeed.snapshot ? await VST.SsiBoardFeed.snapshot(l, { max: 6000 }).catch(function () { return {}; }) : {}; if (run && Object.keys(live).length < l.length / 2) miss.push('Bảng giá: nguồn không trả giá trong phiên, số dưới đây là phiên đã chốt ' + d.date);
    return { nhom: name, phien: run && Object.keys(live).length ? K.vnNow(now).date + ' (đang chạy)' : d.date, bang: l.map(function (s) { const r = d.rows[s], v = live[s]; if (!r && !v) return { ma: s, thieu: true }; if (v) return { ma: s, gia_dong: dong(v.price), thay_doi_pct: rnd(v.pct), khoi_luong: v.totalVol, cao_dong: dong(v.high), thap_dong: dong(v.low), mua_1: v.bids && v.bids[0] ? [dong(v.bids[0].price), v.bids[0].vol] : null, ban_1: v.asks && v.asks[0] ? [dong(v.asks[0].price), v.asks[0].vol] : null, nn_rong_ty: v.foreign ? ty(v.foreign.buyVal - v.foreign.sellVal) : null };
      const lm = VST.priceboard.priceLimits(r.ref, r.exchange); return { ma: s, tran_dong: dong(r.ceil || lm.ceil), san_dong: dong(r.floor || lm.floor), tham_chieu_dong: dong(r.ref), gia_dong: dong(r.close), thay_doi_pct: pct(r.close / r.ref - 1, 2), cao_dong: dong(r.high), thap_dong: dong(r.low), khoi_luong: r.vol, gtgd_ty: ty(r.value) }; }) };
  }
  async function mPut(a, now) {
    const d = await K.lastDay(now), g = K.oneOf(a.san, ['tat_ca', 'hose', 'hnx', 'upcom'], 'tat_ca', 'San'), p = VST.priceboard.putThrough(d.rows, g === 'tat_ca' ? 'all' : g); if (!p.has) return null;
    return { phien: d.date, tong_ty: ty(p.totals.all.value), so_ma: p.totals.all.count, ty_trong_tren_toan_bo_pct: pct(p.totals.all.share), ma: p.items.slice(0, K.count(a.so_dong, 20, 60)).map(function (x) { return { ma: x.symbol, san: SAN[x.exchange], khoi_luong: x.vol, gia_tri_ty: ty(x.value), gia_trung_binh_dong: dong(x.avg), so_tham_chieu_pct: rnd(x.vsRef), tren_khop_lenh_lan: rnd(x.ofVol) }; }), ghi_chu: 'tổng cả phiên theo mã, nguồn không có từng lệnh' };
  }
  async function mInsider(a, now, miss) {
    const I = VST.insider, days = K.count(a.so_ngay, 14, 90), l = await K.numbers(await I.recent(days), 60), day = K.vnNow(now).date, n = K.count(a.so_dong, 25, 80), t = l.slice(0, n), w = K.scanned(t); if (w) miss.push('Lãnh đạo mua bán: ' + w); const by = {}; l.forEach(function (o) { const g = by[o.s] = by[o.s] || { ma: o.s, so_cong_bo: 0, dang_ky_mua_cp: 0, dang_ky_ban_cp: 0 }; g.so_cong_bo++; if (o.k === 'reg' && o.reg > 0) { if (o.side === 'buy') g.dang_ky_mua_cp += o.reg; if (o.side === 'sell') g.dang_ky_ban_cp += o.reg; } });
    return { trong: days + ' ngày gần nhất', so_cong_bo: l.length, ma_nhieu_cong_bo: Object.keys(by).map(function (s) { return by[s]; }).sort(function (x, y) { return y.so_cong_bo - x.so_cong_bo; }).slice(0, 15), danh_sach: t.map(function (o) { return K.deal(o, day); }) };
  }
  async function mEvents(a, now) {
    const E = VST.corpEvents, map = await E.load(), day = K.vnNow(now).date, n = K.count(a.so_ngay, 14, 45), up = [], wa = []; Object.keys(map).forEach(function (s) { E.next(map[s], day, n, true).forEach(function (e) { up.push({ ma: s, ngay: e.d, noi_dung: E.full(e) }); }); E.warns(map[s], day).slice(0, 1).forEach(function (e) { if (e.d >= K.addDays(day, -30)) wa.push({ ma: s, ngay: e.d, noi_dung: E.full(e) }); }); }); if (!up.length && !wa.length) return null;
    const k = K.count(a.so_dong, 60, 200), z = function (x, y) { return x.ngay < y.ngay ? -1 : x.ngay > y.ngay ? 1 : x.ma < y.ma ? -1 : 1; }; return { trong_so_ngay_toi: n, so_su_kien: up.length, sap_toi: up.sort(z).slice(0, k), bi_nhac_nho_30_ngay: wa.sort(z).reverse().slice(0, k) };
  }
  async function mNews(a, now) { const c = VST.config.overview.news, f = VST.news.matcher('VNINDEX', c.keywords), l = (await K.src.news.getDays(0, K.count(a.so_ngay, c.days, 14))).filter(function (x) { return f(x.title + ' ' + (x.summary || '')); }); return { so_tin: l.length, tin: l.slice(0, K.count(a.so_dong, 20, 60)).map(K.newsRow) }; }
  async function mBottom(a, now) { // nhóm ngành sau đáy cần giá từng mã từ 2013 nên tính sẵn trong bottoms-data.js; vị trí hiện tại tính ngay
    const ix = K.closed(await K.need(K.bars('VNINDEX', K.addDays(K.vnNow(now).date, -3700), now), 'VNINDEX'), now), m = { index: ix, last: K.dayOf(ix[ix.length - 1].time) }, B = VST.bottoms, d = M.bottoms, k = K.oneOf(a.muc_giam, ['20', '15'], '20', 'Mức giảm'), c = m.index.map(function (b) { return b.close; }), hi = Math.max.apply(null, c), last = c[c.length - 1], at = function (i) { return K.dayOf(m.index[i].time); };
    return { phien: m.last, vnindex: rnd(last), dinh_cao_nhat: { ngay: at(c.indexOf(hi)), diem: rnd(hi), dang_thap_hon_pct: pct(last / hi - 1) }, muc_coi_la_day_lon: 'giảm từ ' + k + '% rồi tăng từ ' + k + '%', cac_day: B.find(c, k / 100, k / 100).map(function (e) { return { dinh: at(e.peak), day: at(e.low), diem_day: rnd(c[e.low]), giam_pct: pct(e.fall), tang_sau_do_pct: pct(e.rise), da_xac_nhan: e.confirmed }; }),
      nganh_sau_day: d && d.sets[k] ? { tinh_den: d.at, cach_tinh: d.note, gop_cac_day: d.sets[k].gop_cac_day, tung_day: d.sets[k].tung_day.map(function (e) { const sau = {}; Object.keys(e.sau).forEach(function (t) { const o = e.sau[t].nganh_tang_pct, name = Object.keys(o), cut = function (l) { return l.reduce(function (x, s) { x[s] = o[s]; return x; }, {}); }; sau[t] = { vnindex_pct: e.sau[t].vnindex_pct, dan_dau: cut(name.slice(0, 5)), yeu_nhat: cut(name.slice(-3)) }; }); return Object.assign({}, e, { sau: sau }); }) } : null };
  }

  const MUC = {
    do_rong: ['Chỉ số, độ rộng, thanh khoản', mBreadth], nhiet_ke: ['Nhiệt kế thị trường', mHealth], nhip: ['Nhịp thị trường (ngày phân phối, bùng nổ theo đà)', mTiming], do_rong_nang_cao: ['Độ rộng nâng cao (McClellan, đỉnh đáy 52 tuần)', mAdv], ma_tren_ma: ['% mã trên đường MA', mMa], noi_bat: ['Nổi bật phiên (GTGD, KL, trần, sàn)', mHot], tac_dong: ['Tác động lên VN-Index, VN30', mImpact],
    khoi_ngoai: ['Khối ngoại toàn thị trường, HSX và UPCoM, lịch sử nhiều năm, % nước ngoài nắm của HSX', mForeign], vong_quay: ['Vòng quay vốn hóa', mTurn], dong_tien_nganh: ['Tiền vào ra theo ngành', mFlow], ban_do_nhiet: ['Bản đồ nhiệt ngành và mã', mHeat], suc_manh_gia: ['Xếp hạng RS', mRs], rrg: ['RRG ngành hoặc mã trong ngành', mRrg], bang_gia: ['Bảng giá theo nhóm hoặc danh sách mã', mTable], thoa_thuan: ['Giao dịch thỏa thuận', mPut],
    lanh_dao: ['Lãnh đạo, cổ đông lớn mua bán cả thị trường', mInsider], su_kien: ['Sự kiện doanh nghiệp sắp tới', mEvents], tin_tuc: ['Tin thị trường', mNews], day_lon: ['Đáy lớn VN-Index và ngành dẫn sau đáy', mBottom],
  };
  const names = Object.keys(MUC), DEF = ['do_rong', 'nhiet_ke', 'nhip', 'noi_bat', 'khoi_ngoai'];
  async function marketTool(a, now) {
    const ask = K.choose(a.muc, names, DEF), miss = []; if (ask.length > 8) throw bad('Mỗi lượt tối đa 8 mục cho khỏi quá thời gian máy chủ. Chia làm vài lượt. Các mục: ' + names.join(', ') + '.');
    const out = await K.parts(ask.map(function (k) { return [k, MUC[k][0], function () { return MUC[k][1](a, now, miss); }]; }), miss), t = K.vnNow(now);
    return Object.assign({ hoi_luc: t.date + ' ' + String(Math.floor(t.min / 60)).padStart(2, '0') + ':' + String(t.min % 60).padStart(2, '0') }, out, { cac_muc_khac: names.filter(function (x) { return ask.indexOf(x) < 0; }), thieu: miss, luu_y: ['Các mục cả thị trường tính trên phiên đã chốt gần nhất (xem phien của từng mục), không chạy theo giá trong phiên (trừ bang_gia). Ngành đang hút tiền, sự kiện ngay lúc này: dùng công cụ trong_phien.'], nguon: 'VNDirect; cách tính của trang Tổng quan, Bản đồ nhiệt, RRG, Bảng giá, web ThảoChi Stock' });
  }

  // ---------- Bản tin web tự soạn ----------
  async function bulletin(now, miss) { // như bulletinData() của js/overview-page.js, cho phiên đã chốt
    const soft = function (p, label) { return p.catch(function () { miss.push(label); return null; }); }, b = await board(now), ov = VST.overview, I = VST.universe.info;
    const g = await Promise.all([K.pool(INDEX, 4, function (s) { return bars(s, 700, now).catch(function () { return []; }); }), soft(daily(now, '20d'), 'thanh khoản các phiên trước'), soft(K.impact(b.d), 'tác động chỉ số'), soft(foreignDays(now), 'khối ngoại'), soft(foreignTop(b.date), 'khối ngoại theo mã'), soft(feeling(now), 'Sợ hãi & Tham lam'), soft(health(now), 'nhiệt kế')]);
    const indices = INDEX.map(function (s, i) { const l = g[0][i], q = ov.quote(l), z = l[l.length - 1]; return q && dk(z.time) === b.date ? { name: ixName(s), price: q.price, chg: q.chg, pct: q.pct, high: z.high, low: z.low } : null; }).filter(Boolean); if (!indices.length || indices[0].name !== 'VN-Index') throw new Error('thiếu nến VN-Index');
    const by = b.by, dl = ((g[1] && g[1].daily) || []).filter(function (x) { return x.date < b.date; }), tot = function (x) { return ['hose', 'hnx', 'upcom'].reduce(function (n, e) { return n + (x.ex && x.ex[e] ? +x.ex[e].value || 0 : 0); }, 0); };
    const liq = b.rows.filter(function (r) { return r.price > 0 && r.ref > 0; }).sort(function (x, y) { return y.value - x.value; }).slice(0, 100).map(function (r) { return { symbol: r.symbol, pct: r.price / r.ref - 1 }; }).sort(function (x, y) { return y.pct - x.pct; });
    const fr = g[3] && g[3].length ? g[3][g[3].length - 1] : null, h = g[6] && g[6].res && g[6].res.last.date === b.date ? g[6] : null, S = h && h.series, j = S ? S.dates.length - 1 : 0;
    return { board: b, health: h, fRows: g[3], daily: g[1] && g[1].daily, indexBars: g[0], data: { date: b.date, live: false, indices: indices, bars: g[0][0], breadth: by, value: { today: by.hose.value + by.hnx.value + by.upcom.value, prev: dl.length ? tot(dl[dl.length - 1]) : null, avg20: ov.liquidity(by, g[1] && g[1].daily, b.date, 20).all.avg }, impact: g[2] ? VST.impact.top(g[2].list, 5) : null,
      sectors: VST.flow.sectorAgg(b.rows.filter(function (r) { return I[r.symbol]; }).map(function (r) { return { sector: I[r.symbol].sector, value: r.value, pct: r.price > 0 && r.ref > 0 ? (r.price / r.ref - 1) * 100 : null }; })), foreign: fr && !fr.missing && dk(fr.time) === b.date ? { net: fr.net, buy: fr.buyVal, sell: fr.sellVal, streak: (ov.foreign(g[3]) || {}).streak || 0, top: g[4] ? { buy: g[4].buy.slice(0, 5), sell: g[4].sell.slice(0, 5) } : null } : null,
      movers: liq.length >= 50 ? { up: liq.filter(function (x) { return x.pct >= 0.02; }).slice(0, 5), down: liq.filter(function (x) { return x.pct <= -0.02; }).slice(-5).reverse() } : null, fg: g[5] && g[5].full && g[5].date === b.date ? { value: g[5].value, label: g[5].label } : null, health: h ? { score: h.res.last.score, label: h.res.zone.label, alloc: h.res.zone.alloc } : null, mcc: S ? S.mcc[j] : null, ma50: S ? S.ma[50][j] : null } };
  }
  async function week(now, offset, miss) {
    const x = await bulletin(now, miss), m = await K.market(now), sh = await K.shares().catch(function () { return null; }), ov = VST.overview;
    return VST.bulletinWeek.build(VST.bulletinWeek.collect({ indices: INDEX.map(function (s, i) { return { name: ixName(s), bars: x.indexBars[i] }; }), store: m.store, shares: sh, info: VST.universe.info, daily: x.daily, foreign: (x.fRows || []).filter(function (r) { return !r.missing; }).map(function (r) { return { date: ov.dateKey(r.time), net: r.net, buy: r.buyVal, sell: r.sellVal }; }),
      liquid: x.board.rows.filter(function (r) { return r.price > 0; }).sort(function (p, q) { return q.value - p.value; }).slice(0, 150).map(function (r) { return r.symbol; }), live: false, offset: offset }));
  }
  async function morning(now, miss) {
    const day = function (n) { return { label: 'Ngày', resolution: 'D', days: n }; }, or = function (p, label) { return p.catch(function () { miss.push(label); return null; }); }, get = async function (src, l) { const r = await Promise.all(l.map(function (s) { return or(src.getHistory(s[0], day(s[1])), s[2]); })), o = {}; l.forEach(function (s, i) { o[s[0]] = r[i]; }); return o; };
    const r = await Promise.all([get(K.src.us, [['SPX', 1900, 'S&P 500'], ['NASDAQ', 20, 'Nasdaq'], ['DJI', 20, 'Dow Jones'], ['VIXUS', 20, 'VIX']]), get(K.src.world, [['XAUUSD', 20, 'vàng'], ['BTCUSD', 20, 'Bitcoin'], ['ETHUSD', 20, 'Ethereum'], ['EURUSD', 20, 'EUR/USD'], ['USOIL', 30, 'dầu WTI']]), or(K.src.macro.fred('DGS10', K.addDays(K.vnNow(now).date, -40)), 'lợi suất Mỹ 10 năm'), or(K.src.macro.vcb(), 'tỷ giá Vietcombank'), or(K.src.macro.calendar(), 'lịch kinh tế'), or(bulletin(now, []), 'phiên trước')]);
    if (!r[0].SPX && !r[1].XAUUSD && !r[1].BTCUSD) throw bad('Chưa lấy được số liệu quốc tế để soạn bản tin trước phiên.');
    let ms = now + (K.vnNow(now).min >= 14 * 60 + 45 ? K.DAY : 0); for (let i = 0; i < 20 && !VST.marketClock.isTradingDay(ms); i++) ms += K.DAY;
    const p = r[5]; return VST.bulletinMorning.build({ us: r[0], world: r[1], y10: r[2], usd: r[3] && r[3].rates.USD ? r[3].rates.USD.sell : null, events: r[4] ? r[4].events : [], date: dk(Math.floor(ms / 1000)), now: now, prev: p ? p.data : null, vn: await bars('VNINDEX', 1900, now), usLive: VST.usMarket.session(now).state === 'open', viTitle: VST.macro.viTitle, health: p && p.data.health });
  }
  const LOAI = { phien: 'Bản tin phiên', tuan_nay: 'Bản tin tuần này', tuan_truoc: 'Bản tin tuần trước', truoc_phien: 'Bản tin trước phiên', bao_cao: 'Báo cáo thị trường 1 trang' }, KIEU = { day_du: 'full', doan_van: 'para', gach_dau_dong: 'list' };
  async function news(a, now) {
    const k = K.oneOf(a.loai, Object.keys(LOAI), 'phien', 'Loại'), miss = [], mode = KIEU[K.oneOf(a.kieu, Object.keys(KIEU), 'day_du', 'Kiểu')], out = { loai: LOAI[k] }; let b = null;
    if (k === 'phien' || k === 'bao_cao') {
      const x = await bulletin(now, miss); b = VST.bulletin.build(x.data); out.phien = x.data.date;
      if (k === 'bao_cao') { const h = x.health, rs = await K.rs(now).catch(function () { miss.push('hạng RS'); return null; }), r = VST.marketReport.build({ bul: x.data, health: h && h.res, timing: h && h.timing, rs: rs, created: Math.floor(now / 1000) }), t = h && h.timing.days[h.timing.days.length - 1], f = function (l) { return l.map(function (s) { return { ma: s.symbol, thay_doi_pct: pct(s.pct, 2) }; }); };
        Object.assign(out, { chi_so: x.data.indices.map(function (i) { return { ten: i.name, diem: rnd(i.price), thay_doi: rnd(i.chg), thay_doi_pct: pct(i.pct, 2) }; }), nhiet_ke: h ? { diem: h.res.last.score, vung: h.res.zone.label, ty_trong_co_phieu_tham_khao: h.res.zone.alloc, goi_y: h.res.zone.advice } : null, nhip_thi_truong: t ? VST.marketTiming.STATE[t.state] + ', ' + t.dist + ' ngày phân phối trong 25 phiên' : null, nganh: x.data.sectors.filter(function (s) { return s.pct != null; }).sort(function (p, q) { return q.pct - p.pct; }).map(function (s) { return { nganh: s.sector, thay_doi_pct: rnd(s.pct), gtgd_ty: ty(s.value, 0) }; }), bien_dong_manh: x.data.movers ? { tang: f(x.data.movers.up), giam: f(x.data.movers.down) } : null, khoe_nhat_theo_rs: r.rsTop.map(function (s) { return { ma: s.symbol, rs: s.rs }; }), nganh_rs_cao_nhat: r.rsSec.map(function (s) { return s.sector; }) }); }
    } else if (k === 'truoc_phien') b = await morning(now, miss); else b = await week(now, k === 'tuan_truoc' ? 1 : 0, miss);
    if (!b) throw bad('Chưa đủ số liệu để soạn ' + LOAI[k].toLowerCase() + '.');
    return Object.assign(out, { van_ban: VST.bulletin.toText(b, mode), thieu: miss.map(function (x) { return 'Bản tin: chưa lấy được ' + x + ' nên không nhắc tới'; }), luu_y: ['Văn bản do web soạn theo quy tắc cố định từ số liệu, không phải nhận định của người.'], nguon: 'VNDirect' + (k === 'truoc_phien' ? ', Yahoo Finance, Binance, FRED, Vietcombank, Forex Factory' : '') + '; bộ soạn bản tin của trang Tổng quan, web ThảoChi Stock' });
  }

  // ---------- Đọc báo ----------
  const CAT = { tat_ca: 'all', chung_khoan: 'market', doanh_nghiep: 'business', vi_mo: 'macro', tai_chinh: 'finance', bat_dong_san: 'realestate', the_gioi: 'world' };
  async function read(a, now) {
    const C = VST.config.reader, R = VST.reader, cat = CAT[K.oneOf(a.chuyen_muc, Object.keys(CAT), 'tat_ca', 'Chuyên mục')], ids = C.sources.map(function (s) { return s.id; }), want = a.bao ? K.choose(a.bao, ids, ids) : ids, miss = [], jobs = [];
    C.sources.forEach(function (s) { if (want.indexOf(s.id) < 0) return; if (s.crawler) jobs.push([s, null, s.cat]); else s.feeds.forEach(function (f) { if (cat === 'all' || f.cat === cat) jobs.push([s, f.url, f.cat]); }); });
    const dead = {}, lists = await K.pool(jobs, 6, function (j) { const p = j[1] ? K.src.feed.getFeed(j[1]) : K.src.news.getDays(0, C.crawlerDays); return p.then(function (l) { return R.tag(l, j[0], j[2]); }, function () { dead[j[0].name] = (dead[j[0].name] || 0) + 1; return []; }); }); Object.keys(dead).forEach(function (n) { miss.push(n + ': ' + dead[n] + ' mục không đọc được từ máy chủ'); });
    const names = await VST.companyNames.load().catch(function () { return {}; }), alias = function (t) { const s = t.toUpperCase(); return names[s] ? VST.news.nameKeywords(names[s]).map(K.fold) : []; }, l = R.filter(R.merge(lists), { cat: cat, q: a.tu_khoa || '', alias: alias }), n = K.count(a.so_tin, 30, 100);
    if (!l.length && Object.keys(dead).length && !lists.some(function (x) { return x.length; })) throw bad('Các báo không trả lời máy chủ lúc này.');
    return { so_tin: l.length, tin: l.slice(0, n).map(function (x) { const r = K.newsRow(x); delete r.id; return r; }), chuyen_muc: Object.keys(CAT), bao: ids, thieu: miss, luu_y: ['Chỉ có tiêu đề, tóm tắt và link do các báo phát qua RSS, không có toàn văn. Nội dung là của các báo.'], nguon: 'RSS VnEconomy, CafeF, Vietstock, Investing, Bloomberg, Reuters (qua Google Tin tức) và kho tin tổng hợp, như trang Đọc báo' };
  }

  Object.assign(K, { board: board, health: health, feeling: feeling, sectorOf: sectorOf, avgValue: avgValue, MARKET_MUC: names, healthView: healthView, timingView: timingView, advView: advView });
  const int = function (d, max) { return { type: 'integer', minimum: 1, maximum: max, description: d }; };
  M.add([{ name: 'thi_truong', title: 'Thị trường Việt Nam', run: marketTool,
    description: 'Mọi thẻ cả thị trường chứng khoán Việt Nam của web. Chọn bằng muc (nhiều mục cách nhau dấu phẩy, tối đa 8): ' + names.map(function (k) { return k + ' = ' + MUC[k][0]; }).join('; ') + '.',
    inputSchema: K.obj({ muc: str('Các mục cần lấy. Bỏ trống: ' + DEF.join(', ')), nganh: str('Tên ngành, dùng cho rrg, dong_tien_nganh, ban_do_nhiet, suc_manh_gia'), san: str('tat_ca, hose, hnx, upcom'), so_dong: int('Số dòng tối đa của danh sách', 200), so_phien: int('Số phiên của chuỗi diễn biến', 120), so_ngay: int('Số ngày của lanh_dao (14), su_kien (14), tin_tuc (3)', 90), ky: { type: 'string', enum: Object.keys(PERIOD), description: 'Kỳ của ban_do_nhiet' }, o_theo: { type: 'string', enum: ['gtgd', 'von_hoa'], description: 'ban_do_nhiet: % ngành bình quân theo GTGD hay vốn hóa' }, khung: { type: 'string', enum: Object.keys(RANGE).concat('tat_ca'), description: 'Khung của vong_quay (20p, 1n, 3n, 5n) và khoi_ngoai (20p, 1n, 5n, tat_ca = từ 2010)' },
      khung_rrg: { type: 'string', enum: ['ngay', 'tuan'], description: 'Khung của rrg' }, xem: { type: 'string', enum: Object.keys(VIEW), description: 'suc_manh_gia: dẫn đầu, tăng hạng nhanh, RS dẫn trước giá, yếu nhất' }, gtgd_tu_ty: { type: 'number', description: 'Lọc GTGD tối thiểu (tỷ đồng) cho rrg, suc_manh_gia' }, nhom: str('bang_gia: tên nhóm (VN30, Ngân hàng, Thép…)'), ma: str('bang_gia: danh sách mã, cách nhau dấu phẩy'), muc_giam: str('day_lon: mức giảm / tăng để coi là đáy lớn, 20 hoặc 15') }) },
  { name: 'ban_tin', title: 'Bản tin và báo cáo thị trường', run: news,
    description: 'Bản tin web tự soạn từ số liệu: phien (phiên gần nhất), tuan_nay, tuan_truoc, truoc_phien (thế giới đêm qua, lịch hôm nay), bao_cao (báo cáo thị trường 1 trang: nhiệt kế, nhịp, ngành, RS). Trả văn bản tiếng Việt sẵn dùng.',
    inputSchema: K.obj({ loai: { type: 'string', enum: Object.keys(LOAI), description: 'Loại bản tin, mặc định phien' }, kieu: { type: 'string', enum: Object.keys(KIEU), description: 'Cách trình bày, mặc định day_du' } }) },
  { name: 'doc_bao', title: 'Đọc báo', run: read,
    description: 'Tin mới của trang Đọc báo: VnEconomy, CafeF, Vietstock, Investing, Bloomberg, Reuters và tin tổng hợp. Lọc theo chuyên mục, báo, từ khóa (gõ mã thì tin ghi tên công ty cũng ra).',
    inputSchema: K.obj({ chuyen_muc: { type: 'string', enum: Object.keys(CAT), description: 'Chuyên mục' }, bao: str('Mã báo cách nhau dấu phẩy: vneconomy, cafef, vietstock, investing, reuters, bloomberg, crawler'), tu_khoa: str('Từ khóa hoặc mã cổ phiếu'), so_tin: int('Số tin, mặc định 30', 100) }) }]);
  // Danh sách mục, cho bảng đối chiếu (coverage.json, tests/mcp-coverage.test.js).
  M.sections = Object.assign(M.sections || {}, { thi_truong: Object.keys(MUC) });
})(typeof window !== 'undefined' ? window : globalThis);
